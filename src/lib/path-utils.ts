type Language = "html" | "css" | "javascript" | "json" | "markdown" | null;

/** Lexically normalize a `/`-separated path: collapse duplicate slashes and
 *  resolve `.` / `..` segments, clamping at the project root. */
export function normalizePath(path: string): string {
  const out: string[] = [];
  for (const seg of path.split("/")) {
    if (seg === "" || seg === ".") continue;
    if (seg === "..") {
      out.pop();
      continue;
    }
    out.push(seg);
  }
  return out.join("/");
}

export function join(...segments: string[]): string {
  return normalizePath(segments.filter(Boolean).join("/"));
}

export function dirname(path: string): string {
  const parts = path.split("/");
  if (parts.length <= 1) return "";
  parts.pop();
  return parts.join("/") || "";
}

export function basename(path: string): string {
  const parts = path.split("/");
  return parts[parts.length - 1] ?? "";
}

export function extname(path: string): string {
  const base = basename(path);
  const dotIdx = base.lastIndexOf(".");
  // Dotfiles (".gitignore") and trailing dots ("file.") have no extension.
  if (dotIdx <= 0 || dotIdx === base.length - 1) return "";
  return base.slice(dotIdx);
}

export function languageFromPath(path: string): Language {
  const ext = extname(path).toLowerCase();
  switch (ext) {
    case ".html":
    case ".htm":
      return "html";
    case ".css":
      return "css";
    case ".js":
    case ".mjs":
    case ".cjs":
      return "javascript";
    case ".json":
      return "json";
    case ".md":
      return "markdown";
    default:
      return null;
  }
}

export function renamePath(oldPath: string, newName: string): string {
  const parts = oldPath.split("/");
  parts[parts.length - 1] = newName;
  return parts.join("/");
}

export function addChildPath(parent: string, childName: string): string {
  return parent ? `${parent}/${childName}` : childName;
}

export function isPathInside(path: string, ancestor: string): boolean {
  return path === ancestor || path.startsWith(`${ancestor}/`);
}

export function replacePathPrefix(
  path: string,
  oldPrefix: string,
  newPrefix: string,
): string {
  if (path === oldPrefix) return newPrefix;
  if (path.startsWith(`${oldPrefix}/`)) return newPrefix + path.slice(oldPrefix.length);
  return path;
}

/** Validate a single file/folder name segment. Returns an error message or null. */
export function validateFileName(name: string): string | null {
  if (!name) return "Name is required.";
  if (name !== name.trim()) return "Name must not have leading or trailing spaces.";
  if (name === "." || name === "..") return "That name is reserved.";
  if (/[/\\]/.test(name)) return "Name must not contain path separators (/ or \\).";
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(name)) return "Name contains invalid characters.";
  if (name.length > 255) return "Name is too long (max 255 characters).";
  return null;
}
