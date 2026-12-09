import { describe, it, expect } from "vitest";
import {
  join,
  dirname,
  basename,
  extname,
  languageFromPath,
  renamePath,
  addChildPath,
  normalizePath,
  validateFileName,
  replacePathPrefix,
  isPathInside,
} from "@/lib/path-utils";

describe("join", () => {
  it("joins path segments", () => {
    expect(join("a", "b", "c")).toBe("a/b/c");
  });

  it("handles empty segments", () => {
    expect(join("a", "", "b")).toBe("a/b");
  });

  it("removes trailing slash", () => {
    expect(join("a", "b/")).toBe("a/b");
  });

  it("resolves dot segments lexically", () => {
    expect(join("a/b", "../c")).toBe("a/c");
    expect(join("a", "./b")).toBe("a/b");
  });

  it("clamps ../ at the root", () => {
    expect(join("a", "../../b")).toBe("b");
  });
});

describe("normalizePath", () => {
  it("collapses duplicate slashes and strips leading slash", () => {
    expect(normalizePath("//a///b/")).toBe("a/b");
    expect(normalizePath("")).toBe("");
    expect(normalizePath("/")).toBe("");
  });
});

describe("dirname", () => {
  it("returns parent directory", () => {
    expect(dirname("a/b/c.html")).toBe("a/b");
  });

  it("returns empty for root file", () => {
    expect(dirname("index.html")).toBe("");
  });
});

describe("basename", () => {
  it("returns the filename", () => {
    expect(basename("a/b/c.html")).toBe("c.html");
  });

  it("returns the name for root file", () => {
    expect(basename("index.html")).toBe("index.html");
  });
});

describe("extname", () => {
  it("returns extension", () => {
    expect(extname("style.css")).toBe(".css");
  });

  it("returns empty for no extension", () => {
    expect(extname("Makefile")).toBe("");
  });

  it("returns empty for dotfiles", () => {
    expect(extname(".gitignore")).toBe("");
    expect(extname("a/.hidden")).toBe("");
  });

  it("returns empty for trailing dot", () => {
    expect(extname("file.")).toBe("");
  });

  it("uses the last dot", () => {
    expect(extname("archive.tar.gz")).toBe(".gz");
  });
});

describe("languageFromPath", () => {
  it("detects html", () => {
    expect(languageFromPath("index.html")).toBe("html");
    expect(languageFromPath("page.htm")).toBe("html");
  });

  it("detects css", () => {
    expect(languageFromPath("styles/main.css")).toBe("css");
  });

  it("detects javascript", () => {
    expect(languageFromPath("script.js")).toBe("javascript");
    expect(languageFromPath("app.mjs")).toBe("javascript");
    expect(languageFromPath("app.cjs")).toBe("javascript");
  });

  it("detects json", () => {
    expect(languageFromPath("data.json")).toBe("json");
  });

  it("detects markdown", () => {
    expect(languageFromPath("README.md")).toBe("markdown");
  });

  it("is case-insensitive on the extension", () => {
    expect(languageFromPath("STYLE.CSS")).toBe("css");
    expect(languageFromPath("Index.HTML")).toBe("html");
  });

  it("returns null for unknown", () => {
    expect(languageFromPath("file.txt")).toBeNull();
  });
});

describe("renamePath", () => {
  it("renames the last segment", () => {
    expect(renamePath("a/b/old.js", "new.js")).toBe("a/b/new.js");
  });

  it("renames root file", () => {
    expect(renamePath("old.js", "new.js")).toBe("new.js");
  });
});

describe("addChildPath", () => {
  it("adds child to parent", () => {
    expect(addChildPath("src", "components")).toBe("src/components");
  });

  it("handles root parent", () => {
    expect(addChildPath("", "file.js")).toBe("file.js");
  });
});

describe("validateFileName", () => {
  it("accepts normal names", () => {
    expect(validateFileName("index.html")).toBeNull();
    expect(validateFileName("my folder")).toBeNull();
    expect(validateFileName(".gitignore")).toBeNull();
  });

  it("rejects empty and reserved names", () => {
    expect(validateFileName("")).not.toBeNull();
    expect(validateFileName(".")).not.toBeNull();
    expect(validateFileName("..")).not.toBeNull();
  });

  it("rejects path separators", () => {
    expect(validateFileName("a/b")).not.toBeNull();
    expect(validateFileName("a\\b")).not.toBeNull();
    expect(validateFileName("../evil")).not.toBeNull();
  });

  it("rejects surrounding whitespace", () => {
    expect(validateFileName(" file.js")).not.toBeNull();
    expect(validateFileName("file.js ")).not.toBeNull();
  });
});

describe("isPathInside / replacePathPrefix", () => {
  it("detects containment segment-wise", () => {
    expect(isPathInside("src/a.js", "src")).toBe(true);
    expect(isPathInside("src", "src")).toBe(true);
    expect(isPathInside("src-old/a.js", "src")).toBe(false);
  });

  it("replaces prefixes", () => {
    expect(replacePathPrefix("src/a/b.js", "src", "lib")).toBe("lib/a/b.js");
    expect(replacePathPrefix("src", "src", "lib")).toBe("lib");
    expect(replacePathPrefix("other.js", "src", "lib")).toBe("other.js");
  });
});
