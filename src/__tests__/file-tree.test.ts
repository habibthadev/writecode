import { describe, it, expect } from "vitest";
import { buildTree } from "@/lib/file-tree";
import type { ProjectFile } from "@/types";

function makeFile(path: string, type: "file" | "folder" = "file"): ProjectFile {
  return {
    id: `id-${path}`,
    projectId: "p1",
    path,
    type,
    content: "",
    language: type === "folder" ? null : "javascript",
    createdAt: 0,
    updatedAt: 0,
  };
}

describe("buildTree", () => {
  it("nests files under implicit folders", () => {
    const tree = buildTree([makeFile("src/app.js"), makeFile("index.html")]);
    expect(tree.map((n) => n.name)).toEqual(["src", "index.html"]);
    expect(tree[0]!.children.map((n) => n.name)).toEqual(["app.js"]);
    expect(tree[0]!.children[0]!.depth).toBe(1);
  });

  it("sorts folders before files at every level", () => {
    const tree = buildTree([
      makeFile("a.txt"),
      makeFile("z-dir/inner.js"),
      makeFile("b.txt"),
    ]);
    expect(tree.map((n) => n.name)).toEqual(["z-dir", "a.txt", "b.txt"]);

    const nested = buildTree([
      makeFile("src/zeta.js"),
      makeFile("src/components/app.js"),
      makeFile("src/alpha.js"),
    ]);
    const src = nested[0]!;
    expect(src.children.map((n) => n.name)).toEqual([
      "components",
      "alpha.js",
      "zeta.js",
    ]);
  });

  it("upgrades implicit folders with explicit folder records", () => {
    const tree = buildTree([makeFile("src/app.js"), makeFile("src", "folder")]);
    expect(tree).toHaveLength(1);
    expect(tree[0]!.type).toBe("folder");
    expect(tree[0]!.id).toBe("id-src");
    expect(tree[0]!.children).toHaveLength(1);
  });

  it("handles deep paths and empty input", () => {
    expect(buildTree([])).toEqual([]);
    const tree = buildTree([makeFile("a/b/c/d.js")]);
    const a = tree[0]!;
    expect(a.children[0]!.children[0]!.children[0]!.name).toBe("d.js");
  });
});
