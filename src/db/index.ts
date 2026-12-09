import Dexie, { type Table } from "dexie";
import { projectSchema, projectFileSchema, exportProjectSchema } from "@/lib/schemas";
import { isPathInside, normalizePath, replacePathPrefix } from "@/lib/path-utils";
import type { Project, ProjectFile } from "@/types";

function newId(): string {
  return crypto.randomUUID();
}

class WriteCodeDB extends Dexie {
  projects!: Table<Project, string>;
  files!: Table<ProjectFile, string>;

  constructor() {
    super("writecode");
    this.version(1).stores({
      projects: "id, name, createdAt, updatedAt",
      files: "id, projectId, path, [projectId+path]",
    });
    // v2: enforce unique paths per project. The upgrade drops duplicate rows
    // created before uniqueness was enforced, keeping the first of each path.
    this.version(2)
      .stores({
        projects: "id, name, createdAt, updatedAt",
        files: "id, projectId, path, &[projectId+path]",
      })
      .upgrade(async (tx) => {
        const seen = new Set<string>();
        const dupIds: string[] = [];
        for (const file of await tx.table<ProjectFile, string>("files").toArray()) {
          const key = `${file.projectId}\u0000${file.path}`;
          if (seen.has(key)) dupIds.push(file.id);
          else seen.add(key);
        }
        if (dupIds.length > 0)
          await tx.table<ProjectFile, string>("files").bulkDelete(dupIds);
      });
  }
}

export const db = new WriteCodeDB();

const INDEX_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>My Project</title>
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <h1>Hello, WriteCode!</h1>
  <script src="script.js"></script>
</body>
</html>
`;

const STYLE_CSS = `* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

body {
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: 100vh;
  background: #111113;
  color: #ededef;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
}

h1 {
  font-size: 2rem;
  font-weight: 600;
  letter-spacing: -0.03em;
  padding: 2rem;
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.03);
  text-align: center;
}
`;

const SCRIPT_JS = `console.log("Hello from WriteCode!");

document.addEventListener("DOMContentLoaded", () => {
  const h1 = document.querySelector("h1");
  if (h1) {
    h1.addEventListener("click", () => {
      h1.textContent = "Clicked!";
    });
  }
});
`;

function templateFiles(projectId: string, now: number): ProjectFile[] {
  const base = { projectId, createdAt: now, updatedAt: now };
  return [
    {
      ...base,
      id: newId(),
      path: "index.html",
      type: "file",
      content: INDEX_HTML,
      language: "html",
    },
    {
      ...base,
      id: newId(),
      path: "style.css",
      type: "file",
      content: STYLE_CSS,
      language: "css",
    },
    {
      ...base,
      id: newId(),
      path: "script.js",
      type: "file",
      content: SCRIPT_JS,
      language: "javascript",
    },
  ];
}

export async function createProject(name: string): Promise<Project> {
  const now = Date.now();
  const project = projectSchema.parse({
    id: newId(),
    name: name.trim(),
    entryFile: "index.html",
    createdAt: now,
    updatedAt: now,
  });
  const files = templateFiles(project.id, now).map((f) => projectFileSchema.parse(f));

  await db.transaction("rw", db.projects, db.files, async () => {
    await db.projects.add(project);
    await db.files.bulkAdd(files);
  });

  return project;
}

export async function deleteProject(id: string): Promise<void> {
  await db.transaction("rw", db.projects, db.files, async () => {
    await db.files.where("projectId").equals(id).delete();
    await db.projects.delete(id);
  });
}

export async function getProject(id: string): Promise<Project | undefined> {
  return db.projects.get(id);
}

export async function getAllProjects(): Promise<Project[]> {
  return db.projects.orderBy("updatedAt").reverse().toArray();
}

export async function getProjectFileCount(projectId: string): Promise<number> {
  return db.files
    .where("projectId")
    .equals(projectId)
    .and((f) => f.type === "file")
    .count();
}

export async function getProjectFiles(projectId: string): Promise<ProjectFile[]> {
  return db.files.where("projectId").equals(projectId).toArray();
}

export async function createFile(
  projectId: string,
  path: string,
  type: "file" | "folder",
  language: ProjectFile["language"],
  content = "",
): Promise<ProjectFile> {
  const now = Date.now();
  const file = projectFileSchema.parse({
    id: newId(),
    projectId,
    path: normalizePath(path),
    type,
    content,
    language,
    createdAt: now,
    updatedAt: now,
  });

  await db.transaction("rw", db.files, async () => {
    const existing = await db.files
      .where("[projectId+path]")
      .equals([projectId, file.path])
      .first();
    if (existing) throw new Error(`"${file.path}" already exists in this project.`);
    await db.files.add(file);
  });

  return file;
}

export async function updateFile(
  id: string,
  updates: Partial<ProjectFile>,
): Promise<void> {
  const parsed = projectFileSchema.partial().parse(updates);
  delete parsed.id;
  delete parsed.projectId;
  delete parsed.createdAt;
  await db.files.update(id, { ...parsed, updatedAt: Date.now() });
}

/** Pick a sensible new entry file after the previous one was renamed/deleted. */
function pickEntryFile(files: ProjectFile[], fallback: string): string {
  const html = files.find((f) => f.type === "file" && f.language === "html");
  if (html) return html.path;
  const any = files.find((f) => f.type === "file");
  return any ? any.path : fallback;
}

/**
 * Rename a file or folder, cascading the new prefix to all descendants and
 * keeping the project entry file pointing at the renamed file.
 */
export async function renameFile(
  fileId: string,
  newPath: string,
  newLanguage: ProjectFile["language"],
): Promise<void> {
  const targetPath = normalizePath(newPath);
  const file = await db.files.get(fileId);
  if (!file) throw new Error("File no longer exists.");
  if (file.path === targetPath) return;

  await db.transaction("rw", db.projects, db.files, async () => {
    const siblings = await db.files.where("projectId").equals(file.projectId).toArray();
    const collision = siblings.find(
      (f) =>
        f.id !== fileId && (f.path === targetPath || f.path.startsWith(`${targetPath}/`)),
    );
    if (collision) throw new Error(`"${targetPath}" already exists in this project.`);

    const now = Date.now();
    const updated: ProjectFile[] = [];
    for (const f of siblings) {
      if (!isPathInside(f.path, file.path)) continue;
      updated.push({
        ...f,
        path: replacePathPrefix(f.path, file.path, targetPath),
        language: f.id === fileId && f.type === "file" ? newLanguage : f.language,
        updatedAt: now,
      });
    }
    await db.files.bulkPut(updated);

    const project = await db.projects.get(file.projectId);
    if (project && isPathInside(project.entryFile, file.path)) {
      await db.projects.update(project.id, {
        entryFile: replacePathPrefix(project.entryFile, file.path, targetPath),
        updatedAt: now,
      });
    }
  });
}

/**
 * Delete a file or folder (with all descendants). Returns the deleted ids
 * and repairs the project entry file if it pointed at a deleted file.
 */
export async function deleteFile(fileId: string): Promise<string[]> {
  const file = await db.files.get(fileId);
  if (!file) return [];

  const all = await db.files.where("projectId").equals(file.projectId).toArray();
  const doomed =
    file.type === "folder" ? all.filter((f) => isPathInside(f.path, file.path)) : [file];
  const ids = doomed.map((f) => f.id);
  const doomedPaths = new Set(doomed.map((f) => f.path));

  await db.transaction("rw", db.projects, db.files, async () => {
    await db.files.bulkDelete(ids);
    const project = await db.projects.get(file.projectId);
    if (project && doomedPaths.has(project.entryFile)) {
      const remaining = all.filter((f) => !doomedPaths.has(f.path));
      await db.projects.update(project.id, {
        entryFile: pickEntryFile(remaining, project.entryFile),
        updatedAt: Date.now(),
      });
    }
  });

  return ids;
}

/** Duplicate a single file next to the original ("name (copy).ext"). */
export async function duplicateFile(fileId: string): Promise<ProjectFile | undefined> {
  const file = await db.files.get(fileId);
  if (!file || file.type !== "file") return undefined;

  const dir = file.path.includes("/")
    ? file.path.slice(0, file.path.lastIndexOf("/"))
    : "";
  const name = file.path.slice(dir ? dir.length + 1 : 0);
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";

  const siblings = await getProjectFiles(file.projectId);
  const taken = new Set(siblings.map((f) => f.path));
  let candidate = `${stem} (copy)${ext}`;
  let n = 2;
  while (taken.has(dir ? `${dir}/${candidate}` : candidate)) {
    candidate = `${stem} (copy ${n})${ext}`;
    n += 1;
  }
  const path = dir ? `${dir}/${candidate}` : candidate;
  return createFile(file.projectId, path, "file", file.language, file.content);
}

export async function setEntryFile(projectId: string, entryFile: string): Promise<void> {
  await db.projects.update(projectId, { entryFile, updatedAt: Date.now() });
}

export async function duplicateProject(projectId: string): Promise<Project | undefined> {
  const project = await getProject(projectId);
  if (!project) return undefined;
  const files = await getProjectFiles(projectId);

  const now = Date.now();
  const copy: Project = {
    ...project,
    id: newId(),
    name: `${project.name} (copy)`,
    createdAt: now,
    updatedAt: now,
  };
  const copiedFiles = files.map((f) =>
    projectFileSchema.parse({
      ...f,
      id: newId(),
      projectId: copy.id,
      createdAt: now,
      updatedAt: now,
    }),
  );

  await db.transaction("rw", db.projects, db.files, async () => {
    await db.projects.add(copy);
    if (copiedFiles.length > 0) await db.files.bulkAdd(copiedFiles);
  });

  return copy;
}

export async function exportProjectAsJson(
  projectId: string,
): Promise<string | undefined> {
  const project = await getProject(projectId);
  if (!project) return undefined;

  const files = await getProjectFiles(projectId);

  return JSON.stringify({ version: 1, exportedAt: Date.now(), project, files }, null, 2);
}

export async function importProjectFromJson(json: string): Promise<Project> {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new Error("That file is not valid JSON.");
  }

  const validated = exportProjectSchema.safeParse(raw);
  if (!validated.success) {
    throw new Error("That file is not a valid WriteCode export.");
  }
  const { project: projectData, files } = validated.data;

  const seen = new Set<string>();
  for (const f of files) {
    if (seen.has(f.path))
      throw new Error(`Duplicate path "${f.path}" in the import file.`);
    seen.add(f.path);
  }

  const now = Date.now();
  const entryExists = files.some(
    (f) => f.type === "file" && f.path === projectData.entryFile,
  );
  const project: Project = {
    id: newId(),
    name: projectData.name,
    entryFile: entryExists
      ? projectData.entryFile
      : pickEntryFile(files, projectData.entryFile),
    createdAt: now,
    updatedAt: now,
  };
  const newFiles = files.map((f) =>
    projectFileSchema.parse({
      ...f,
      id: newId(),
      projectId: project.id,
      createdAt: now,
      updatedAt: now,
    }),
  );

  await db.transaction("rw", db.projects, db.files, async () => {
    await db.projects.add(project);
    if (newFiles.length > 0) await db.files.bulkAdd(newFiles);
  });

  return project;
}
