import { Suspense, lazy, useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { Icon } from "@iconify/react";
import { useProjectStore } from "@/stores/projectStore";
import {
  createProject,
  deleteProject,
  duplicateProject,
  exportProjectAsJson,
  getProjectFiles,
  importProjectFromJson,
} from "@/db";
import { validateFileName } from "@/lib/path-utils";
import { newProjectSchema } from "@/lib/schemas";
import { Button } from "@/components/ui/button";
const SettingsDialog = lazy(() =>
  import("@/components/settings/SettingsDialog").then((m) => ({
    default: m.SettingsDialog,
  })),
);
import { PromptDialog } from "@/components/ui/prompt-dialog";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  ContextMenu,
  ContextMenuTrigger,
  ContextMenuContent,
  ContextMenuItem,
} from "@/components/ui/context-menu";

function formatTime(ts: number): string {
  const diff = Date.now() - ts;
  if (diff < 60000) return "just now";
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
  if (diff < 604800000) return `${Math.floor(diff / 86400000)}d ago`;
  return new Date(ts).toLocaleDateString();
}

function errMessage(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

export function DashboardPage() {
  const navigate = useNavigate();
  const projects = useProjectStore((s) => s.projects);
  const loading = useProjectStore((s) => s.loading);
  const loadError = useProjectStore((s) => s.error);
  const loadProjects = useProjectStore((s) => s.loadProjects);

  const [showCreate, setShowCreate] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showDelete, setShowDelete] = useState<string | null>(null);
  const [projectName, setProjectName] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  const openCreate = useCallback(() => {
    setProjectName("");
    setCreateError(null);
    setShowCreate(true);
  }, []);

  const closeCreate = useCallback(() => {
    if (busy) return;
    setShowCreate(false);
    setProjectName("");
    setCreateError(null);
  }, [busy]);

  const handleCreate = useCallback(async () => {
    const parsed = newProjectSchema.safeParse({ name: projectName });
    if (!parsed.success) {
      setCreateError(parsed.error.issues[0]?.message ?? "Enter a project name.");
      return;
    }
    const nameError = validateFileName(parsed.data.name);
    if (nameError && /[/\\]/.test(parsed.data.name)) {
      setCreateError("Project name must not contain / or \\.");
      return;
    }
    setBusy(true);
    setCreateError(null);
    try {
      const project = await createProject(parsed.data.name);
      setShowCreate(false);
      setProjectName("");
      navigate(`/project/${project.id}`);
    } catch (err) {
      setCreateError(errMessage(err, "Could not create the project."));
    } finally {
      setBusy(false);
    }
  }, [projectName, navigate]);

  const handleDelete = useCallback(async () => {
    if (!showDelete) return;
    setBusy(true);
    try {
      await deleteProject(showDelete);
      setShowDelete(null);
      await loadProjects();
    } catch (err) {
      setBannerError(errMessage(err, "Could not delete the project."));
    } finally {
      setBusy(false);
    }
  }, [showDelete, loadProjects]);

  const handleDuplicate = useCallback(
    async (id: string) => {
      try {
        await duplicateProject(id);
        await loadProjects();
      } catch (err) {
        setBannerError(errMessage(err, "Could not duplicate the project."));
      }
    },
    [loadProjects],
  );

  const handleExport = useCallback(async (id: string, name: string) => {
    try {
      const json = await exportProjectAsJson(id);
      if (!json) return;
      const slug =
        name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "") || id.slice(0, 8);
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `writecode-${slug}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setBannerError(errMessage(err, "Could not export the project."));
    }
  }, []);

  const handleExportZip = useCallback(async (id: string, name: string) => {
    try {
      const [JSZip, files] = await Promise.all([
        import("jszip").then((m) => m.default),
        getProjectFiles(id),
      ]);
      const zip = new JSZip();
      for (const file of files) {
        if (file.type === "folder") {
          zip.folder(file.path);
        } else if (file.content.startsWith("data:")) {
          const comma = file.content.indexOf(",");
          zip.file(file.path, file.content.slice(comma + 1), { base64: true });
        } else {
          zip.file(file.path, file.content);
        }
      }
      const blob = await zip.generateAsync({ type: "blob" });
      const slug =
        name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "") || id.slice(0, 8);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `writecode-${slug}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setBannerError(errMessage(err, "Could not download the ZIP."));
    }
  }, []);

  const handleImport = useCallback(async () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json,.json";
    input.onchange = async () => {
      const file = input.files?.[0];
      input.remove();
      if (!file) return;
      setBannerError(null);
      try {
        await importProjectFromJson(await file.text());
        await loadProjects();
      } catch (err) {
        setBannerError(errMessage(err, "Could not import that file."));
      }
    };
    input.click();
  }, [loadProjects]);

  const openProject = useCallback((id: string) => navigate(`/project/${id}`), [navigate]);

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center bg-background">
        <div className="flex items-center gap-3 text-sm text-muted-foreground animate-fade-in">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-border border-t-foreground" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-hidden bg-background">
      <header className="flex items-center justify-between border-b border-border bg-surface px-4 py-3 shrink-0 sm:px-6">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-foreground text-background shrink-0">
            <Icon icon="solar:code-square-linear" className="w-3.5 h-3.5" />
          </div>
          <h1 className="text-sm font-semibold tracking-tight text-foreground sm:text-base">
            WriteCode
          </h1>
        </div>
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowSettings(true)}
            className="gap-1 h-8 w-8 p-0 sm:px-2 mr-4"
          >
            <Icon icon="solar:settings-linear" className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Settings</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void handleImport()}
            className="gap-1 h-8 px-2 sm:px-3"
          >
            <Icon icon="solar:upload-linear" className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Import</span>
          </Button>
          <Button size="sm" onClick={openCreate} className="gap-1 h-8 px-2 sm:px-3">
            <Icon icon="solar:add-linear" className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">New</span>
          </Button>
        </div>
      </header>

      {(bannerError || loadError) && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 border-b border-destructive/30 bg-destructive/10 px-4 py-2.5 text-xs text-destructive sm:px-6"
        >
          <span>{bannerError ?? loadError}</span>
          <div className="flex items-center gap-2 shrink-0">
            {loadError && !bannerError && (
              <Button
                variant="outline"
                size="sm"
                className="h-6 text-xs"
                onClick={() => void loadProjects()}
              >
                Retry
              </Button>
            )}
            <button
              type="button"
              aria-label="Dismiss"
              onClick={() => setBannerError(null)}
              className="flex h-6 w-6 items-center justify-center rounded hover:bg-destructive/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Icon icon="solar:close-linear" className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}

      <main className="flex-1 overflow-auto p-4 sm:p-6">
        {projects.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-4 text-center py-20 px-6">
            <div className="rounded-2xl border border-border/60 bg-surface p-5">
              <Icon
                icon="solar:code-square-linear"
                className="w-8 h-8 text-muted-foreground/40"
              />
            </div>
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-foreground">No projects yet</h2>
              <p className="text-xs text-muted-foreground max-w-[220px]">
                Create your first project to start coding.
              </p>
            </div>
            <Button onClick={openCreate} className="gap-1.5 mt-1">
              <Icon icon="solar:add-linear" className="w-3.5 h-3.5" />
              Create project
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
            {projects.map((project) => (
              <ContextMenu key={project.id}>
                <ContextMenuTrigger>
                  <div
                    role="button"
                    tabIndex={0}
                    aria-label={`Open ${project.name}`}
                    className="group flex flex-col gap-3 rounded-xl border border-border/70 bg-surface-elevated p-4 cursor-pointer transition-all duration-150 hover:border-border hover:bg-surface-hover active:scale-[0.98] sm:p-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={() => openProject(project.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        openProject(project.id);
                      }
                    }}
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-background text-foreground shrink-0 border border-border/60">
                        <Icon icon="solar:document-text-linear" className="w-3.5 h-3.5" />
                      </div>
                      <span className="text-sm font-semibold text-foreground truncate">
                        {project.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-muted-foreground/60 pl-[42px]">
                      <span className="flex items-center gap-1">
                        <Icon icon="solar:document-linear" className="w-2.5 h-2.5" />
                        {project.fileCount}
                      </span>
                      <span>{formatTime(project.updatedAt)}</span>
                    </div>
                  </div>
                </ContextMenuTrigger>
                <ContextMenuContent>
                  <ContextMenuItem onSelect={() => openProject(project.id)}>
                    <Icon icon="solar:code-square-linear" className="w-3 h-3" /> Open
                  </ContextMenuItem>
                  <ContextMenuItem onSelect={() => void handleDuplicate(project.id)}>
                    <Icon icon="solar:copy-linear" className="w-3 h-3" /> Duplicate
                  </ContextMenuItem>
                  <ContextMenuItem
                    onSelect={() => void handleExport(project.id, project.name)}
                  >
                    <Icon icon="solar:download-linear" className="w-3 h-3" /> Export JSON
                  </ContextMenuItem>
                  <ContextMenuItem
                    onSelect={() => void handleExportZip(project.id, project.name)}
                  >
                    <Icon icon="solar:file-zip-linear" className="w-3 h-3" /> Download ZIP
                  </ContextMenuItem>
                  <ContextMenuItem
                    variant="destructive"
                    onSelect={() => setShowDelete(project.id)}
                  >
                    <Icon icon="solar:trash-bin-trash-linear" className="w-3 h-3" />{" "}
                    Delete
                  </ContextMenuItem>
                </ContextMenuContent>
              </ContextMenu>
            ))}
          </div>
        )}
      </main>

      <PromptDialog
        open={showCreate}
        onOpenChange={(open) => (open ? setShowCreate(true) : closeCreate())}
        title="New Project"
        description="Give your project a name."
        label="Project name"
        placeholder="My Project"
        value={projectName}
        onValueChange={(v) => {
          setProjectName(v);
          setCreateError(null);
        }}
        error={createError}
        busy={busy}
        busyLabel="Creating…"
        submitLabel="Create"
        onSubmit={() => void handleCreate()}
      />

      {showSettings && (
        <Suspense fallback={null}>
          <SettingsDialog open={showSettings} onOpenChange={setShowSettings} />
        </Suspense>
      )}

      <Dialog
        open={showDelete !== null}
        onOpenChange={(open) => !open && !busy && setShowDelete(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Project</DialogTitle>
            <DialogDescription>
              This will permanently delete the project and all its files.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setShowDelete(null)} disabled={busy}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => void handleDelete()}
              disabled={busy}
            >
              {busy ? "Deleting…" : "Delete"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
