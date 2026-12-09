import { describe, it, expect } from "vitest";
import {
  createProject,
  createFile,
  renameFile,
  deleteFile,
  duplicateProject,
  exportProjectAsJson,
  importProjectFromJson,
  getProject,
  getProjectFiles,
  getProjectFileCount,
  duplicateFile,
} from "@/db";

describe("db project lifecycle", () => {
  it("creates a project with the template files", async () => {
    const project = await createProject("Demo");
    const files = await getProjectFiles(project.id);
    expect(files.map((f) => f.path).sort()).toEqual([
      "index.html",
      "script.js",
      "style.css",
    ]);
    expect(project.entryFile).toBe("index.html");
  });

  it("duplicateProject copies files exactly (no template extras) and keeps the entry file", async () => {
    const project = await createProject("Original");
    await createFile(
      project.id,
      "src/utils.js",
      "file",
      "javascript",
      "export const a = 1;",
    );
    const index = (await getProjectFiles(project.id)).find(
      (f) => f.path === "index.html",
    )!;
    await renameFile(index.id, "home.html", "html");

    const copy = await duplicateProject(project.id);
    expect(copy).toBeDefined();
    expect(copy!.name).toBe("Original (copy)");
    expect(copy!.entryFile).toBe("home.html");

    const originalPaths = (await getProjectFiles(project.id)).map((f) => f.path).sort();
    const copyFiles = await getProjectFiles(copy!.id);
    expect(copyFiles.map((f) => f.path).sort()).toEqual(originalPaths);
    expect(copyFiles.find((f) => f.path === "src/utils.js")!.content).toBe(
      "export const a = 1;",
    );
  });

  it("rejects creating a file at an existing path", async () => {
    const project = await createProject("Dupes");
    await expect(createFile(project.id, "index.html", "file", "html")).rejects.toThrow(
      /already exists/,
    );
  });

  it("duplicateFile creates a (copy) next to the original", async () => {
    const project = await createProject("DupFile");
    const files = await getProjectFiles(project.id);
    const script = files.find((f) => f.path === "script.js")!;
    const copy = await duplicateFile(script.id);
    expect(copy!.path).toBe("script (copy).js");
    expect(copy!.content).toBe(script.content);
    const copy2 = await duplicateFile(script.id);
    expect(copy2!.path).toBe("script (copy 2).js");
  });

  it("counts only files, not folders", async () => {
    const project = await createProject("Counts");
    await createFile(project.id, "src", "folder", null);
    expect(await getProjectFileCount(project.id)).toBe(3);
  });
});

describe("db rename/delete cascades", () => {
  it("renaming a folder rewrites descendant paths", async () => {
    const project = await createProject("Rename");
    const folder = await createFile(project.id, "src", "folder", null);
    await createFile(project.id, "src/app.js", "file", "javascript", "x");
    await createFile(project.id, "src/deep/nested.css", "file", "css", "y");

    await renameFile(folder.id, "lib", null);

    const paths = (await getProjectFiles(project.id)).map((f) => f.path).sort();
    expect(paths).toContain("lib");
    expect(paths).toContain("lib/app.js");
    expect(paths).toContain("lib/deep/nested.css");
    expect(paths).not.toContain("src");
  });

  it("renaming the entry file updates project.entryFile", async () => {
    const project = await createProject("Entry");
    const files = await getProjectFiles(project.id);
    const index = files.find((f) => f.path === "index.html")!;

    await renameFile(index.id, "home.html", "html");

    expect((await getProject(project.id))!.entryFile).toBe("home.html");
  });

  it("rejects renaming onto an existing path", async () => {
    const project = await createProject("Clash");
    const files = await getProjectFiles(project.id);
    const script = files.find((f) => f.path === "script.js")!;
    await expect(renameFile(script.id, "index.html", "html")).rejects.toThrow(
      /already exists/,
    );
  });

  it("deleting a folder deletes descendants and returns all ids", async () => {
    const project = await createProject("Delete");
    const folder = await createFile(project.id, "tmp", "folder", null);
    await createFile(project.id, "tmp/a.js", "file", "javascript", "x");
    await createFile(project.id, "tmp/b.js", "file", "javascript", "y");

    const deleted = await deleteFile(folder.id);
    expect(deleted).toHaveLength(3);

    const paths = (await getProjectFiles(project.id)).map((f) => f.path);
    expect(paths.some((p) => p.startsWith("tmp"))).toBe(false);
  });

  it("deleting the entry file falls back to another HTML file", async () => {
    const project = await createProject("Fallback");
    await createFile(project.id, "other.html", "file", "html", "<p>hi</p>");
    const files = await getProjectFiles(project.id);
    const index = files.find((f) => f.path === "index.html")!;

    await deleteFile(index.id);

    expect((await getProject(project.id))!.entryFile).toBe("other.html");
  });
});

describe("db import/export", () => {
  it("round-trips a project through JSON export/import", async () => {
    const project = await createProject("RoundTrip");
    await createFile(project.id, "notes.md", "file", "markdown", "# hi");

    const json = await exportProjectAsJson(project.id);
    expect(json).toBeDefined();
    const imported = await importProjectFromJson(json!);
    expect(imported.id).not.toBe(project.id);

    const paths = (await getProjectFiles(imported.id)).map((f) => f.path).sort();
    expect(paths).toEqual(["index.html", "notes.md", "script.js", "style.css"]);
  });

  it("rejects invalid JSON and non-export payloads", async () => {
    await expect(importProjectFromJson("not json")).rejects.toThrow(/not valid JSON/);
    await expect(importProjectFromJson('{"hello":1}')).rejects.toThrow(/not a valid/);
  });

  it("rejects imports with duplicate paths", async () => {
    const project = await createProject("DupImport");
    const json = await exportProjectAsJson(project.id);
    const payload = JSON.parse(json!);
    payload.files.push({ ...payload.files[0] });
    await expect(importProjectFromJson(JSON.stringify(payload))).rejects.toThrow(
      /Duplicate path/,
    );
  });
});

describe("import pipeline", () => {
  it("importItemsToProject creates files/folders and skips duplicates", async () => {
    const { importItemsToProject } = await import("./../lib/import-files");
    const project = await createProject("ImportTest");
    const result = await importItemsToProject(project.id, [
      { path: "assets", kind: "folder", content: "" },
      { path: "assets/hello.txt", kind: "text", content: "hi" },
      { path: "index.html", kind: "text", content: "dup" },
    ]);
    const paths = (await getProjectFiles(project.id)).map((f) => f.path);
    expect(paths).toContain("assets/hello.txt");
    expect(result.created.some((f) => f.path === "assets/hello.txt")).toBe(true);
    expect(result.skipped.some((s) => s.path === "index.html")).toBe(true);
    // original index.html untouched
    expect(paths.filter((p) => p === "index.html")).toHaveLength(1);
  });

  it("filesToImportItems reads text files and flags unsupported ones", async () => {
    const { filesToImportItems } = await import("./../lib/import-files");
    const text = new File(["body{}"], "main.css", { type: "text/css" });
    const binary = new File(["xyz"], "archive.zip", { type: "application/zip" });
    const { items, skipped } = await filesToImportItems([text, binary], "src");
    expect(items.some((i) => i.path === "src/main.css" && i.content === "body{}")).toBe(
      true,
    );
    expect(skipped.some((s) => s.path === "src/archive.zip")).toBe(true);
    expect(items.some((i) => i.path === "src" && i.kind === "folder")).toBe(true);
  });
});
