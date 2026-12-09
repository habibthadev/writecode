import type { FileTreeNode, ProjectFile } from "@/types";

/** Segment-aware comparator: folders sort before files at every level. */
function comparePaths(a: ProjectFile, b: ProjectFile): number {
  const aParts = a.path.split("/");
  const bParts = b.path.split("/");
  const len = Math.min(aParts.length, bParts.length);
  for (let i = 0; i < len; i++) {
    const aSeg = aParts[i]!;
    const bSeg = bParts[i]!;
    if (aSeg === bSeg) continue;
    const aIsFolder = i < aParts.length - 1 || a.type === "folder";
    const bIsFolder = i < bParts.length - 1 || b.type === "folder";
    if (aIsFolder !== bIsFolder) return aIsFolder ? -1 : 1;
    return aSeg.localeCompare(bSeg);
  }
  // One path is a prefix of the other: the shorter (folder) comes first.
  return aParts.length - bParts.length;
}

export function buildTree(files: ProjectFile[]): FileTreeNode[] {
  const root: FileTreeNode[] = [];
  const map = new Map<string, FileTreeNode>();

  const sorted = [...files].sort(comparePaths);

  for (const file of sorted) {
    const parts = file.path.split("/");
    let currentPath = "";
    let siblings = root;

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i]!;
      currentPath = currentPath ? `${currentPath}/${part}` : part;
      const isLast = i === parts.length - 1;

      let node = map.get(currentPath);
      if (!node) {
        node = {
          id: isLast ? file.id : `${currentPath}-folder`,
          path: currentPath,
          name: part,
          type: isLast ? file.type : "folder",
          language: isLast ? file.language : null,
          children: [],
          depth: i,
        };
        map.set(currentPath, node);
        siblings.push(node);
      } else if (isLast && file.type === "folder") {
        // Upgrade an implicit folder node with its explicit record.
        node.type = "folder";
        node.id = file.id;
      }
      siblings = node.children;
    }
  }

  return root;
}
