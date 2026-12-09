import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import {
  Panel,
  PanelGroup,
  PanelResizeHandle,
  type ImperativePanelHandle,
} from "react-resizable-panels";
import { Icon } from "@iconify/react";
import { SettingsDialog } from "@/components/settings/SettingsDialog";
import { useWorkspaceStore } from "@/stores/workspaceStore";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { useFullscreen } from "@/lib/useFullscreen";
import { FileTree } from "./FileTree";
import { EditorPane } from "../editor/EditorPane";
import { PreviewPane } from "../preview/PreviewPane";
import { Button } from "@/components/ui/button";

type MobilePanel = "files" | "editor" | "preview";

const MOBILE_TABS: { key: MobilePanel; icon: string; label: string }[] = [
  { key: "files", icon: "solar:folder-with-files-linear", label: "Files" },
  { key: "editor", icon: "solar:code-linear", label: "Editor" },
  { key: "preview", icon: "solar:eye-linear", label: "Preview" },
];

const SIDEBAR_KEY = "writecode-sidebar-open";

function loadSidebarOpen(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_KEY) !== "closed";
  } catch {
    return true;
  }
}

export function WorkspacePage() {
  const { projectId } = useParams<{ projectId: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const { isFullscreen, toggle: toggleFullscreen } = useFullscreen();

  const project = useWorkspaceStore((s) => s.project);
  const loading = useWorkspaceStore((s) => s.loading);
  const error = useWorkspaceStore((s) => s.error);
  const loadProject = useWorkspaceStore((s) => s.loadProject);

  const [sidebarOpen, setSidebarOpen] = useState<boolean>(loadSidebarOpen);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const filePanelRef = useRef<ImperativePanelHandle>(null);

  // Sync the collapsible file panel with sidebarOpen (toggle button / Ctrl+B).
  useEffect(() => {
    const panel = filePanelRef.current;
    if (!panel) return;
    if (sidebarOpen && panel.isCollapsed()) panel.expand();
    else if (!sidebarOpen && !panel.isCollapsed()) panel.collapse();
  }, [sidebarOpen]);

  const toggleSidebar = useCallback(() => {
    setSidebarOpen((open) => {
      const next = !open;
      try {
        localStorage.setItem(SIDEBAR_KEY, next ? "open" : "closed");
      } catch {
        // best-effort persistence
      }
      return next;
    });
  }, []);

  // Ctrl/Cmd+B toggles the file sidebar (desktop).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "b") {
        e.preventDefault();
        toggleSidebar();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggleSidebar]);

  const goHome = useCallback(async () => {
    await useWorkspaceStore.getState().flushAllDrafts();
    navigate("/");
  }, [navigate]);

  // Capture the initial ?file= once; later param changes (panel switches)
  // must not re-trigger file opening.
  const initialFileParamRef = useRef<string | null>(searchParams.get("file"));

  useEffect(() => {
    if (!projectId) {
      navigate("/", { replace: true });
      return;
    }
    let cancelled = false;
    void (async () => {
      const loaded = await loadProject(projectId);
      if (cancelled) return;
      if (!loaded) {
        navigate("/", { replace: true });
        return;
      }
      const state = useWorkspaceStore.getState();
      const fileParam = initialFileParamRef.current;
      const target = fileParam
        ? state.files.find(
            (f) => f.type === "file" && (f.path === fileParam || f.id === fileParam),
          )
        : undefined;
      const entry = state.files.find(
        (f) => f.type === "file" && f.path === loaded.entryFile,
      );
      const first = state.files.find((f) => f.type === "file");
      const initial = target ?? entry ?? first;
      if (initial) state.openFile(initial.id, initial.path, initial.language);
    })();
    return () => {
      cancelled = true;
    };
  }, [projectId, loadProject, navigate]);

  // Stash unsaved drafts right before the page goes away so a reload or
  // browser close never loses edits (restored on next load).
  useEffect(() => {
    const stash = () => useWorkspaceStore.getState().backupDraftsNow();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") stash();
    };
    window.addEventListener("beforeunload", stash);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("beforeunload", stash);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  const panelParam = searchParams.get("panel");
  const mobilePanel: MobilePanel =
    panelParam === "files" || panelParam === "preview" ? panelParam : "editor";

  const handleMobilePanelChange = useCallback(
    (panel: MobilePanel) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set("panel", panel);
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  if (error && !project) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 bg-background px-6 text-center">
        <p className="text-sm font-medium text-destructive">{error}</p>
        <Button variant="outline" onClick={() => navigate("/", { replace: true })}>
          Back to dashboard
        </Button>
      </div>
    );
  }

  if (!project || loading) {
    return (
      <div className="flex h-full items-center justify-center bg-background">
        <div className="flex items-center gap-3 text-sm text-muted-foreground animate-fade-in">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-border border-t-foreground" />
        </div>
      </div>
    );
  }

  const topBarButton =
    "gap-1.5 h-7 px-2 text-xs focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <div className="flex h-full flex-col overflow-hidden animate-fade-in">
      <header className="flex h-10 shrink-0 items-center gap-1 border-b border-border bg-surface px-2 sm:px-3">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => void goHome()}
          className={topBarButton}
          aria-label="Back to dashboard"
        >
          <Icon icon="solar:house-linear" className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Home</span>
        </Button>
        {isDesktop && (
          <Button
            variant="ghost"
            size="sm"
            onClick={toggleSidebar}
            className={`${topBarButton} ${sidebarOpen ? "" : "bg-surface-hover"}`}
            aria-pressed={sidebarOpen}
            aria-label={
              sidebarOpen ? "Hide file sidebar (Ctrl+B)" : "Show file sidebar (Ctrl+B)"
            }
            title={sidebarOpen ? "Hide sidebar (Ctrl+B)" : "Show sidebar (Ctrl+B)"}
          >
            <Icon icon="solar:sidebar-code-linear" className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Files</span>
          </Button>
        )}
        <span className="min-w-0 truncate px-2 text-xs font-medium text-foreground sm:text-sm">
          {project.name}
        </span>
        <div className="flex-1" />
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setSettingsOpen(true)}
          className={topBarButton}
          aria-label="Open settings"
          title="Settings"
        >
          <Icon icon="solar:settings-linear" className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Settings</span>
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => void toggleFullscreen()}
          className={topBarButton}
          aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
          title={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
        >
          {isFullscreen ? (
            <Icon icon="solar:minimize-linear" className="w-3.5 h-3.5" />
          ) : (
            <Icon icon="solar:maximize-linear" className="w-3.5 h-3.5" />
          )}
          <span className="hidden sm:inline">{isFullscreen ? "Exit" : "Fullscreen"}</span>
        </Button>
      </header>

      {isDesktop ? (
        <div className="flex flex-1 overflow-hidden">
          <PanelGroup direction="horizontal" autoSaveId="writecode-workspace-panels">
            <Panel
              ref={filePanelRef}
              defaultSize={20}
              minSize={15}
              maxSize={30}
              collapsible
              collapsedSize={0}
              onCollapse={() => {
                const panel = filePanelRef.current;
                if (!panel) return;
                const collapsed = panel.isCollapsed();
                if (collapsed === sidebarOpen) {
                  setSidebarOpen(!collapsed);
                  try {
                    localStorage.setItem(SIDEBAR_KEY, collapsed ? "closed" : "open");
                  } catch {
                    // best-effort persistence
                  }
                }
              }}
            >
              <FileTree projectId={project.id} />
            </Panel>
            <PanelResizeHandle className="resize-handle" />
            <Panel defaultSize={45} minSize={30}>
              <EditorPane />
            </Panel>
            <PanelResizeHandle className="resize-handle" />
            <Panel defaultSize={35} minSize={20}>
              <PreviewPane entryFile={project.entryFile} />
            </Panel>
          </PanelGroup>
        </div>
      ) : (
        <div className="flex flex-col flex-1 overflow-hidden">
          <div className="flex-1 overflow-hidden relative">
            {/* All panels stay mounted (hidden) so editor/preview state survives tab switches. */}
            <div className={mobilePanel === "files" ? "h-full" : "hidden h-full"}>
              <FileTree
                projectId={project.id}
                onFileOpen={() => handleMobilePanelChange("editor")}
              />
            </div>
            <div className={mobilePanel === "editor" ? "h-full" : "hidden h-full"}>
              <EditorPane />
            </div>
            <div className={mobilePanel === "preview" ? "h-full" : "hidden h-full"}>
              <PreviewPane entryFile={project.entryFile} />
            </div>
          </div>

          <nav
            className="flex border-t border-border bg-surface shrink-0"
            aria-label="Workspace panels"
          >
            {MOBILE_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => handleMobilePanelChange(tab.key)}
                aria-pressed={mobilePanel === tab.key}
                className={`
                  flex flex-1 flex-col items-center gap-1 py-2.5 text-[10px] font-medium
                  transition-colors duration-100
                  focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring
                  ${mobilePanel === tab.key ? "text-foreground" : "text-muted-foreground"}
                `}
              >
                <Icon icon={tab.icon} className="w-4 h-4" />
                {tab.label}
                {mobilePanel === tab.key && (
                  <span className="h-0.5 w-3 rounded-full bg-foreground" />
                )}
              </button>
            ))}
          </nav>
        </div>
      )}
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
    </div>
  );
}
