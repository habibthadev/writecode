import { createFile } from "@/db";
import { extname, join, languageFromPath, normalizePath } from "@/lib/path-utils";
import type { ProjectFile } from "@/types";

const MAX_IMPORT_FILE_BYTES = 2_000_000;

const TEXT_EXTS = new Set([
  ".html",
  ".htm",
  ".css",
  ".js",
  ".mjs",
  ".cjs",
  ".json",
  ".md",
  ".txt",
  ".xml",
  ".svg",
  ".csv",
  ".ts",
  ".tsx",
  ".jsx",
]);

const DATA_URL_EXTS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".ico",
  ".bmp",
  ".avif",
  ".mp4",
  ".webm",
  ".ogg",
  ".mp3",
  ".wav",
  ".woff",
  ".woff2",
  ".ttf",
  ".otf",
]);

interface ImportItem {
  /** Project-relative destination path (already includes the target folder). */
  path: string;
  kind: "text" | "data" | "folder";
  content: string;
}

interface ImportResult {
  created: ProjectFile[];
  skipped: { path: string; reason: string }[];
}

function isSkippedPath(relPath: string): boolean {
  const segments = relPath.split("/");
  return segments.includes(".git") || segments[segments.length - 1] === ".DS_Store";
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("Could not read file"));
    reader.readAsDataURL(file);
  });
}

async function readAsText(file: File): Promise<string> {
  if (typeof file.text === "function") return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("Could not read file"));
    reader.readAsText(file);
  });
}

/**
 * Convert picked/dropped files into import items under `targetFolder`.
 * Uses webkitRelativePath for folder uploads, falling back to the file name.
 * Binary files are stored as data URLs; unsupported or oversized files are
 * reported in `skipped`.
 */
export async function filesToImportItems(
  files: File[],
  targetFolder: string,
): Promise<{ items: ImportItem[]; skipped: ImportResult["skipped"] }> {
  const items: ImportItem[] = [];
  const skipped: ImportResult["skipped"] = [];
  const folderPaths = new Set<string>();

  for (const file of files) {
    const rel =
      (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    const relPath = normalizePath(rel);
    if (!relPath || isSkippedPath(relPath)) continue;

    const destPath = join(targetFolder, relPath);
    const ext = extname(relPath).toLowerCase();

    // Record every parent folder so empty/project folders are preserved.
    const segments = destPath.split("/");
    for (let i = 1; i < segments.length; i++) {
      folderPaths.add(segments.slice(0, i).join("/"));
    }

    if (file.size > MAX_IMPORT_FILE_BYTES) {
      skipped.push({ path: destPath, reason: "larger than 2 MB" });
      continue;
    }
    try {
      if (TEXT_EXTS.has(ext)) {
        items.push({ path: destPath, kind: "text", content: await readAsText(file) });
      } else if (DATA_URL_EXTS.has(ext) || file.type.startsWith("image/")) {
        items.push({ path: destPath, kind: "data", content: await readAsDataUrl(file) });
      } else if (file.type.startsWith("text/") || file.type === "application/json") {
        items.push({ path: destPath, kind: "text", content: await readAsText(file) });
      } else {
        skipped.push({ path: destPath, reason: "unsupported file type" });
      }
    } catch {
      skipped.push({ path: destPath, reason: "could not be read" });
    }
  }

  const folders: ImportItem[] = [...folderPaths].map((path) => ({
    path,
    kind: "folder",
    content: "",
  }));
  return { items: [...folders, ...items], skipped };
}

interface FsEntry {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  file: (success: (f: File) => void, error?: (e: unknown) => void) => void;
  createReader: () => {
    readEntries: (success: (e: FsEntry[]) => void, error?: (e: unknown) => void) => void;
  };
}

async function entryToFile(
  entry: FsEntry,
  prefix: string,
  out: { path: string; file: File }[],
) {
  const path = prefix ? `${prefix}/${entry.name}` : entry.name;
  if (entry.isFile) {
    const file = await new Promise<File>((resolve, reject) => {
      entry.file(resolve, reject);
    });
    out.push({ path, file });
    return;
  }
  if (entry.isDirectory) {
    const reader = entry.createReader();
    for (;;) {
      const entries = await new Promise<FsEntry[]>((resolve, reject) => {
        reader.readEntries(resolve, reject);
      });
      if (entries.length === 0) break;
      for (const child of entries) await entryToFile(child, path, out);
    }
  }
}

/** Collect files from a drag-and-drop payload, expanding dropped folders. */
export async function collectDroppedFiles(transfer: DataTransfer): Promise<File[]> {
  const entries: { path: string; file: File }[] = [];
  const items = Array.from(transfer.items).filter((i) => i.kind === "file");
  const supportsEntries = items.some(
    (i) =>
      typeof (i as DataTransferItem & { webkitGetAsEntry?: unknown }).webkitGetAsEntry ===
      "function",
  );

  if (supportsEntries) {
    for (const item of items) {
      const entry = (
        item as DataTransferItem & { webkitGetAsEntry: () => FsEntry | null }
      ).webkitGetAsEntry() as unknown as FsEntry | null;
      if (entry) await entryToFile(entry, "", entries);
    }
  } else {
    for (const file of Array.from(transfer.files))
      entries.push({ path: file.name, file });
  }

  return entries.map(({ path, file }) => {
    Object.defineProperty(file, "webkitRelativePath", {
      value: path,
      configurable: true,
    });
    return file;
  });
}

/** Create all import items in the project; duplicates/oversized are skipped. */
export async function importItemsToProject(
  projectId: string,
  items: ImportItem[],
  preSkipped: ImportResult["skipped"] = [],
): Promise<ImportResult> {
  const created: ProjectFile[] = [];
  const skipped: ImportResult["skipped"] = [...preSkipped];

  // Folders first so files land inside existing folder records.
  const ordered = [...items].sort((a, b) => {
    if (a.kind === b.kind) return a.path.localeCompare(b.path);
    return a.kind === "folder" ? -1 : 1;
  });

  for (const item of ordered) {
    try {
      const file = await createFile(
        projectId,
        item.path,
        item.kind === "folder" ? "folder" : "file",
        item.kind === "folder" ? null : languageFromPath(item.path),
        item.content,
      );
      created.push(file);
    } catch (err) {
      const message = err instanceof Error ? err.message : "could not be created";
      if (item.kind === "folder" && /already exists/.test(message)) continue;
      skipped.push({ path: item.path, reason: message });
    }
  }

  return { created, skipped };
}
