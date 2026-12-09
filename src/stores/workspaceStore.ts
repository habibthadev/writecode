import { create } from "zustand";
import type { Project, ProjectFile, OpenTab } from "@/types";
import { getProject, getProjectFiles, updateFile } from "@/db";
import { useSettingsStore } from "./settingsStore";
import { logger } from "@/lib/logger";

const persistTimers = new Map<string, ReturnType<typeof setTimeout>>();

function backupKey(projectId: string): string {
  return `writecode-drafts:${projectId}`;
}

function readBackup(projectId: string): Record<string, string> {
  try {
    const raw = localStorage.getItem(backupKey(projectId));
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed !== null && typeof parsed === "object"
      ? (parsed as Record<string, string>)
      : {};
  } catch {
    return {};
  }
}

function writeBackup(projectId: string | null, drafts: Record<string, string>) {
  if (!projectId) return;
  try {
    if (Object.keys(drafts).length === 0) localStorage.removeItem(backupKey(projectId));
    else localStorage.setItem(backupKey(projectId), JSON.stringify(drafts));
  } catch {
    // best-effort crash recovery only
  }
}

/** Reconcile open tabs with a fresh file list: drop deleted files, sync paths. */
function reconcileTabs(tabs: OpenTab[], files: ProjectFile[]): OpenTab[] {
  const byId = new Map(files.map((f) => [f.id, f]));
  return tabs
    .filter((t) => byId.has(t.fileId))
    .map((t) => {
      const f = byId.get(t.fileId)!;
      return { fileId: t.fileId, path: f.path, language: f.language };
    });
}

function pickActive(tabs: OpenTab[], activeFileId: string | null): string | null {
  if (activeFileId && tabs.some((t) => t.fileId === activeFileId)) return activeFileId;
  return tabs[tabs.length - 1]?.fileId ?? null;
}

interface WorkspaceStore {
  project: Project | null;
  projectId: string | null;
  files: ProjectFile[];
  tabs: OpenTab[];
  activeFileId: string | null;
  /** Unsaved editor contents keyed by file id; absent = clean/saved. */
  drafts: Record<string, string>;
  loading: boolean;
  error: string | null;

  loadProject: (projectId: string) => Promise<Project | null>;
  refresh: () => Promise<void>;
  openFile: (fileId: string, path: string, language: ProjectFile["language"]) => void;
  closeTab: (fileId: string) => void;
  setActiveFile: (fileId: string | null) => void;
  setDraft: (fileId: string, content: string) => void;
  flushDraft: (fileId: string) => Promise<void>;
  flushAllDrafts: () => Promise<void>;
  backupDraftsNow: () => void;
  addFile: (file: ProjectFile) => void;
  removeFiles: (fileIds: string[]) => void;
}

export const useWorkspaceStore = create<WorkspaceStore>((set, get) => {
  const schedulePersist = (fileId: string) => {
    const settings = useSettingsStore.getState();
    if (!settings.autoSave) return;
    const existing = persistTimers.get(fileId);
    if (existing) clearTimeout(existing);
    persistTimers.set(
      fileId,
      setTimeout(() => {
        persistTimers.delete(fileId);
        void get().flushDraft(fileId);
      }, settings.autoSaveDelay),
    );
  };

  const cancelPersist = (fileId: string) => {
    const timer = persistTimers.get(fileId);
    if (timer) {
      clearTimeout(timer);
      persistTimers.delete(fileId);
    }
  };

  return {
    project: null,
    projectId: null,
    files: [],
    tabs: [],
    activeFileId: null,
    drafts: {},
    loading: false,
    error: null,

    loadProject: async (projectId) => {
      const switching = get().projectId !== projectId;
      set({
        loading: true,
        error: null,
        ...(switching
          ? { project: null, files: [], tabs: [], activeFileId: null, drafts: {} }
          : {}),
      });
      try {
        const [project, files] = await Promise.all([
          getProject(projectId),
          getProjectFiles(projectId),
        ]);
        if (!project) {
          set({ project: null, projectId: null, files: [], loading: false });
          return null;
        }

        // Restore crash-recovery drafts that differ from the saved content.
        const backup = readBackup(projectId);
        const drafts: Record<string, string> = restoreDrafts(files, backup);

        const tabs = reconcileTabs(switching ? [] : get().tabs, files);
        set({
          project,
          projectId,
          files,
          tabs,
          activeFileId: pickActive(tabs, switching ? null : get().activeFileId),
          drafts,
          loading: false,
        });
        return project;
      } catch (error) {
        logger.error("Failed to load project", error);
        set({ loading: false, error: "Could not load this project." });
        return null;
      }
    },

    refresh: async () => {
      const { projectId } = get();
      if (!projectId) return;
      try {
        const [project, files] = await Promise.all([
          getProject(projectId),
          getProjectFiles(projectId),
        ]);
        const tabs = reconcileTabs(get().tabs, files);
        const surviving = new Set(files.map((f) => f.id));
        const drafts = Object.fromEntries(
          Object.entries(get().drafts).filter(([id]) => surviving.has(id)),
        );
        set({
          project: project ?? get().project,
          files,
          tabs,
          activeFileId: pickActive(tabs, get().activeFileId),
          drafts,
          error: null,
        });
        writeBackup(projectId, drafts);
      } catch (error) {
        logger.error("Failed to refresh project files", error);
        set({ error: "Could not refresh project files." });
      }
    },

    openFile: (fileId, _path, _language) => {
      const { files, tabs } = get();
      const file = files.find((f) => f.id === fileId);
      if (!file || file.type !== "file") return;
      if (tabs.some((t) => t.fileId === fileId)) {
        set({ activeFileId: fileId });
        return;
      }
      set({
        tabs: [...tabs, { fileId, path: file.path, language: file.language }],
        activeFileId: fileId,
      });
    },

    closeTab: (fileId) => {
      void get().flushDraft(fileId);
      const { tabs, activeFileId } = get();
      const idx = tabs.findIndex((t) => t.fileId === fileId);
      const newTabs = tabs.filter((t) => t.fileId !== fileId);
      let newActive = activeFileId;
      if (activeFileId === fileId) {
        newActive = newTabs[Math.min(idx, newTabs.length - 1)]?.fileId ?? null;
      }
      set({ tabs: newTabs, activeFileId: newActive });
    },

    setActiveFile: (fileId) => set({ activeFileId: fileId }),

    setDraft: (fileId, content) => {
      const { files, drafts, projectId } = get();
      const saved = files.find((f) => f.id === fileId);
      if (!saved) return;
      if (saved.content === content) {
        if (drafts[fileId] !== undefined) {
          cancelPersist(fileId);
          const next = { ...drafts };
          delete next[fileId];
          set({ drafts: next });
          writeBackup(projectId, next);
        }
        return;
      }
      set({ drafts: { ...drafts, [fileId]: content } });
      schedulePersist(fileId);
    },

    flushDraft: async (fileId) => {
      cancelPersist(fileId);
      const { drafts, files, projectId } = get();
      const content = drafts[fileId];
      const saved = files.find((f) => f.id === fileId);
      if (content === undefined || !saved || saved.content === content) return;
      try {
        await updateFile(fileId, { content });
      } catch (error) {
        logger.error("Failed to save file", error);
        return; // keep the draft; a later flush/blur will retry
      }
      const nextDrafts = { ...get().drafts };
      delete nextDrafts[fileId];
      set({
        drafts: nextDrafts,
        files: get().files.map((f) =>
          f.id === fileId ? { ...f, content, updatedAt: Date.now() } : f,
        ),
      });
      writeBackup(projectId, nextDrafts);
    },

    flushAllDrafts: async () => {
      await Promise.all(Object.keys(get().drafts).map((id) => get().flushDraft(id)));
    },

    backupDraftsNow: () => {
      writeBackup(get().projectId, get().drafts);
    },

    addFile: (file) => {
      const { files } = get();
      if (files.some((f) => f.id === file.id)) return;
      set({ files: [...files, file] });
    },

    removeFiles: (fileIds) => {
      const doomed = new Set(fileIds);
      for (const id of doomed) cancelPersist(id);
      const { files, tabs, activeFileId, drafts, projectId } = get();
      const newTabs = tabs.filter((t) => !doomed.has(t.fileId));
      const nextDrafts = Object.fromEntries(
        Object.entries(drafts).filter(([id]) => !doomed.has(id)),
      );
      set({
        files: files.filter((f) => !doomed.has(f.id)),
        tabs: newTabs,
        activeFileId: pickActive(newTabs, activeFileId),
        drafts: nextDrafts,
      });
      writeBackup(projectId, nextDrafts);
    },
  };
});

function restoreDrafts(
  files: ProjectFile[],
  backup: Record<string, string>,
): Record<string, string> {
  const drafts: Record<string, string> = {};
  for (const f of files) {
    const stashed = backup[f.id];
    if (f.type === "file" && typeof stashed === "string" && stashed !== f.content) {
      drafts[f.id] = stashed;
    }
  }
  return drafts;
}
