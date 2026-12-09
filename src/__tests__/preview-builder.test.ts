import { describe, it, expect } from "vitest";
import { buildPreviewDocument } from "@/lib/preview-builder";
import type { ProjectFile } from "@/types";

function makeFile(
  path: string,
  content: string,
  language: ProjectFile["language"],
  type: "file" | "folder" = "file",
): ProjectFile {
  return {
    id: `test-${path}`,
    projectId: "test-project",
    path,
    content,
    language,
    type,
    createdAt: 0,
    updatedAt: 0,
  };
}

function decodeDataUrl(url: string): string {
  const payload = url.slice(url.indexOf(",") + 1);
  return decodeURIComponent(
    Array.from(atob(payload))
      .map((c) => `%${c.charCodeAt(0).toString(16).padStart(2, "0")}`)
      .join(""),
  );
}

describe("buildPreviewDocument", () => {
  it("throws when entry file is missing", () => {
    expect(() => buildPreviewDocument([], "index.html")).toThrow(
      'Entry file "index.html" not found',
    );
  });

  it("returns the entry HTML as-is when there are no linked assets", () => {
    const files = [makeFile("index.html", "<h1>Hello</h1>", "html")];
    expect(buildPreviewDocument(files, "index.html")).toBe("<h1>Hello</h1>");
  });

  it("inlines CSS links as style blocks", () => {
    const files = [
      makeFile(
        "index.html",
        '<html><head><link rel="stylesheet" href="style.css"></head><body></body></html>',
        "html",
      ),
      makeFile("style.css", "body { color: red; }", "css"),
    ];

    const result = buildPreviewDocument(files, "index.html");
    expect(result).toContain("<style>");
    expect(result).toContain("color: red");
    expect(result).not.toContain('href="style.css"');
  });

  it("works regardless of attribute order and quote style", () => {
    const files = [
      makeFile("index.html", "<link href='style.css' rel='stylesheet'>", "html"),
      makeFile("style.css", "p { margin: 0; }", "css"),
    ];
    const result = buildPreviewDocument(files, "index.html");
    expect(result).toContain("margin: 0");
    expect(result).not.toContain("href=");
  });

  it("expands local CSS @imports", () => {
    const files = [
      makeFile("index.html", '<link rel="stylesheet" href="style.css">', "html"),
      makeFile("style.css", '@import "reset.css";\nbody { color: red; }', "css"),
      makeFile("reset.css", "* { box-sizing: border-box; }", "css"),
    ];
    const result = buildPreviewDocument(files, "index.html");
    expect(result).toContain("box-sizing: border-box");
    expect(result).toContain("color: red");
    expect(result).not.toContain("@import");
  });

  it("inlines classic scripts without adding type=module", () => {
    const files = [
      makeFile("index.html", '<script src="app.js"></script>', "html"),
      makeFile("app.js", 'console.log("hello")', "javascript"),
    ];

    const result = buildPreviewDocument(files, "index.html");
    expect(result).toContain('console.log("hello")');
    expect(result).not.toContain("src=");
    expect(result).not.toContain("module");
  });

  it("keeps defer scripts external (data URL) so timing semantics survive", () => {
    const files = [
      makeFile("index.html", '<script defer src="app.js"></script>', "html"),
      makeFile("app.js", 'console.log("test")', "javascript"),
    ];

    const result = buildPreviewDocument(files, "index.html");
    expect(result).toContain("defer");
    expect(result).toContain('src="data:text/javascript;base64,');
    expect(result).not.toContain('>console.log("test")</script>');
  });

  it("rewrites new Worker() references to blob creators", () => {
    const files = [
      makeFile("index.html", '<script src="app.js"></script>', "html"),
      makeFile("app.js", 'const w = new Worker("./worker.js");', "javascript"),
      makeFile("worker.js", 'postMessage("hi");', "javascript"),
    ];
    const result = buildPreviewDocument(files, "index.html");
    expect(result).toContain('URL.createObjectURL(new Blob([Uint8Array.from(atob("');
    expect(result).not.toContain('new Worker("./worker.js")');
  });

  it("converts module scripts to data URLs with rewritten imports", () => {
    const files = [
      makeFile("index.html", '<script type="module" src="main.js"></script>', "html"),
      makeFile(
        "main.js",
        'import { x } from "./utils.js";\nconsole.log(x)',
        "javascript",
      ),
      makeFile("utils.js", "export const x = 1", "javascript"),
    ];

    const result = buildPreviewDocument(files, "index.html");
    expect(result).toContain('type="module"');
    const match = result.match(/src="(data:[^"]+)"/);
    expect(match).not.toBeNull();
    const decoded = decodeDataUrl(match![1]!);
    expect(decoded).toContain('from "data:text/javascript;base64,');
    expect(decoded).not.toContain("./utils.js");
  });

  it("detects import/export syntax in classic script tags and treats them as modules", () => {
    const files = [
      makeFile("index.html", '<script src="app.js"></script>', "html"),
      makeFile("app.js", 'import "./dep.js";\nconsole.log(1)', "javascript"),
      makeFile("dep.js", "globalThis.dep = true;", "javascript"),
    ];
    const result = buildPreviewDocument(files, "index.html");
    expect(result).toContain('type="module"');
    expect(result).toContain('src="data:text/javascript;base64,');
  });

  it("rewrites imports inside inline module scripts", () => {
    const files = [
      makeFile(
        "index.html",
        '<script type="module">import { x } from "./u.js";</script>',
        "html",
      ),
      makeFile("u.js", "export const x = 1", "javascript"),
    ];
    const result = buildPreviewDocument(files, "index.html");
    expect(result).toContain("data:text/javascript;base64,");
    expect(result).not.toContain('"./u.js"');
  });

  it("resolves assets relative to a nested entry file", () => {
    const files = [
      makeFile(
        "pages/index.html",
        '<link rel="stylesheet" href="../style.css"><script src="./app.js"></script>',
        "html",
      ),
      makeFile("style.css", "body { color: blue; }", "css"),
      makeFile("pages/app.js", 'console.log("nested")', "javascript"),
    ];
    const result = buildPreviewDocument(files, "pages/index.html");
    expect(result).toContain("color: blue");
    expect(result).toContain('console.log("nested")');
  });

  it("handles nested folder CSS paths", () => {
    const files = [
      makeFile("index.html", '<link rel="stylesheet" href="styles/main.css">', "html"),
      makeFile("styles/main.css", "body { color: blue; }", "css"),
    ];
    const result = buildPreviewDocument(files, "index.html");
    expect(result).toContain("color: blue");
  });

  it("leaves external assets untouched", () => {
    const html =
      '<link rel="stylesheet" href="https://cdn.example.com/a.css"><script src="https://cdn.example.com/a.js"></script>';
    const files = [makeFile("index.html", html, "html")];
    expect(buildPreviewDocument(files, "index.html")).toBe(html);
  });

  it("escapes </script> inside inlined JS", () => {
    const files = [
      makeFile("index.html", '<script src="app.js"></script>', "html"),
      makeFile("app.js", 'const s = "</script>";', "javascript"),
    ];
    const result = buildPreviewDocument(files, "index.html");
    expect(result).toContain("<\\/script>");
    expect(result.match(/<\/script>/g)).toHaveLength(1);
  });

  it("matches CSS files case-insensitively by extension", () => {
    const files = [
      makeFile("index.html", '<link rel="stylesheet" href="STYLE.CSS">', "html"),
      makeFile("STYLE.CSS", "body { color: green; }", "css"),
    ];
    const result = buildPreviewDocument(files, "index.html");
    expect(result).toContain("color: green");
  });

  it("supports markdown files (no special handling needed)", () => {
    const files = [
      makeFile("index.html", "<h1>Hello</h1>", "html"),
      makeFile("README.md", "# Documentation", "markdown"),
    ];

    const result = buildPreviewDocument(files, "index.html");
    expect(result).toBe("<h1>Hello</h1>");
  });
});

describe("buildPreviewDocument assets & navigation", () => {
  it("rewrites img src to stored data URLs", () => {
    const files = [
      makeFile("index.html", '<img src="pic.png" alt="p">', "html"),
      makeFile("pic.png", "data:image/png;base64,iVBORw0KGgo=", null),
    ];
    const result = buildPreviewDocument(files, "index.html");
    expect(result).toContain('src="data:image/png;base64,iVBORw0KGgo="');
    expect(result).not.toContain('src="pic.png"');
  });

  it("encodes text SVG files as data URLs for img tags", () => {
    const files = [
      makeFile("index.html", '<img src="logo.svg">', "html"),
      makeFile("logo.svg", '<svg xmlns="http://www.w3.org/2000/svg"></svg>', null),
    ];
    const result = buildPreviewDocument(files, "index.html");
    expect(result).toContain('src="data:image/svg+xml');
    expect(result).not.toContain('src="logo.svg"');
  });

  it("rewrites CSS url() image references", () => {
    const files = [
      makeFile("index.html", '<link rel="stylesheet" href="style.css">', "html"),
      makeFile("style.css", 'body { background: url("bg.png"); }', "css"),
      makeFile("bg.png", "data:image/png;base64,AAAA", null),
    ];
    const result = buildPreviewDocument(files, "index.html");
    expect(result).toContain("data:image/png;base64,AAAA");
    expect(result).not.toContain('url("bg.png")');
  });

  it("rewrites fetch() calls in classic scripts to data URLs", () => {
    const files = [
      makeFile("index.html", '<script src="app.js"></script>', "html"),
      makeFile("app.js", 'fetch("./data.json").then(r => r.json())', "javascript"),
      makeFile("data.json", '{"ok":true}', "json"),
    ];
    const result = buildPreviewDocument(files, "index.html");
    expect(result).toContain("data:application/json");
    expect(result).not.toContain('fetch("./data.json")');
  });

  it("turns links to sibling pages into self-contained data pages", () => {
    const files = [
      makeFile("index.html", '<a href="about.html">About</a>', "html"),
      makeFile("about.html", "<h1>About page</h1>", "html"),
    ];
    const result = buildPreviewDocument(files, "index.html");
    const match = result.match(/href="(data:text\/html;base64,[^"]+)"/);
    expect(match).not.toBeNull();
    const decoded = decodeDataUrl(match![1]!);
    expect(decoded).toContain("<h1>About page</h1>");
  });

  it("resolves percent-encoded asset paths", () => {
    const files = [
      makeFile("index.html", '<link rel="stylesheet" href="my%20style.css">', "html"),
      makeFile("my style.css", "body { color: purple; }", "css"),
    ];
    const result = buildPreviewDocument(files, "index.html");
    expect(result).toContain("color: purple");
  });
});
