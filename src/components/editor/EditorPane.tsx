import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@iconify/react";
import { useShallow } from "zustand/react/shallow";
import { useWorkspaceStore } from "@/stores/workspaceStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { CodeEditor, type CodeEditorHandle, type CursorPosition } from "./CodeEditor";
import { KeyboardShortcutsDialog } from "./KeyboardShortcutsDialog";
import { KeyboardToolbar } from "./KeyboardToolbar";
import { getFileIcon, getFileIconClass } from "@/lib/file-icons";
import { formatCode } from "@/lib/format";
import { useFullscreen } from "@/lib/useFullscreen";

const LANGUAGE_LABELS: Record<string, string> = {
  html: "HTML",
  css: "CSS",
  javascript: "JavaScript",
  json: "JSON",
  markdown: "Markdown",
};

export function EditorPane() {
  const tabs = useWorkspaceStore((s) => s.tabs);
  const activeFileId = useWorkspaceStore((s) => s.activeFileId);
  const files = useWorkspaceStore((s) => s.files);
  const drafts = useWorkspaceStore((s) => s.drafts);
  const setActiveFile = useWorkspaceStore((s) => s.setActiveFile);
  const closeTab = useWorkspaceStore((s) => s.closeTab);
  const setDraft = useWorkspaceStore((s) => s.setDraft);
  const flushDraft = useWorkspaceStore((s) => s.flushDraft);

  const settings = useSettingsStore(
    useShallow((s) => ({
      fontSize: s.fontSize,
      fontFamily: s.fontFamily,
      tabSize: s.tabSize,
      lineWrapping: s.lineWrapping,
      cursorStyle: s.cursorStyle,
      cursorBlinking: s.cursorBlinking,
      showLineNumbers: s.showLineNumbers,
      highlightActiveLine: s.highlightActiveLine,
      bracketMatching: s.bracketMatching,
      indentGuides: s.indentGuides,
      codeFolding: s.codeFolding,
    })),
  );

  const editorRef = useRef<CodeEditorHandle>(null);
  const paneRef = useRef<HTMLDivElement>(null);
  const { isFullscreen, toggle: toggleFullscreen } = useFullscreen();
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [cursor, setCursor] = useState<CursorPosition>({ line: 1, col: 1, lines: 1 });

  const filesById = useMemo(() => new Map(files.map((f) => [f.id, f])), [files]);
  const activeFile = activeFileId ? filesById.get(activeFileId) : undefined;
  const activeValue = activeFile ? (drafts[activeFile.id] ?? activeFile.content) : "";

  const isDirty = useCallback(
    (fileId: string) => {
      const draft = drafts[fileId];
      const saved = filesById.get(fileId);
      return draft !== undefined && saved !== undefined && draft !== saved.content;
    },
    [drafts, filesById],
  );

  const handleContentChange = useCallback(
    (content: string) => {
      if (activeFileId) setDraft(activeFileId, content);
    },
    [activeFileId, setDraft],
  );

  const [formatting, setFormatting] = useState(false);

  // Format the active draft with Prettier (re-reading the draft if the user
  // kept typing while formatting was in flight). Returns when stable.
  const formatActiveFile = useCallback(async () => {
    const id = activeFileId;
    if (!id || formatting) return;
    const file = filesById.get(id);
    if (!file) return;
    setFormatting(true);
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        const state = useWorkspaceStore.getState();
        const snapshot = state.drafts[id] ?? file.content;
        const formatted = await formatCode(snapshot, file.language);
        const latest = useWorkspaceStore.getState().drafts[id] ?? file.content;
        if (latest !== snapshot) continue; // typed during format — retry on latest
        if (formatted !== snapshot) editorRef.current?.replaceAll(formatted);
        break;
      }
    } finally {
      setFormatting(false);
    }
  }, [activeFileId, filesById, formatting]);

  const handleSave = useCallback(async () => {
    if (!activeFileId) return;
    if (useSettingsStore.getState().formatOnSave) await formatActiveFile();
    await flushDraft(activeFileId);
  }, [activeFileId, flushDraft, formatActiveFile]);

  const handleFocusChange = useCallback(
    (focused: boolean) => {
      if (!focused && activeFileId) void flushDraft(activeFileId);
    },
    [activeFileId, flushDraft],
  );

  const handleCursorChange = useCallback((pos: CursorPosition) => {
    setCursor((prev) =>
      prev.line === pos.line && prev.col === pos.col && prev.lines === pos.lines
        ? prev
        : pos,
    );
  }, []);

  // Persist the previous file's draft when switching tabs, and reset the
  // status-bar cursor for the newly opened file.
  const prevActiveIdRef = useRef<string | null>(null);
  useEffect(() => {
    const prev = prevActiveIdRef.current;
    if (prev && prev !== activeFileId) void flushDraft(prev);
    prevActiveIdRef.current = activeFileId;
    const file = activeFileId ? filesById.get(activeFileId) : undefined;
    setCursor({
      line: 1,
      col: 1,
      lines: file ? (drafts[file.id] ?? file.content).split("\n").length : 1,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeFileId, flushDraft]);

  // Never lose edits on unmount (panel switches on mobile, route changes).
  useEffect(() => {
    const flushAll = useWorkspaceStore.getState().flushAllDrafts;
    return () => {
      void flushAll();
    };
  }, []);

  const formatButton = (
    <button
      type="button"
      onClick={() => void formatActiveFile()}
      disabled={formatting}
      title="Format document (Prettier)"
      aria-label="Format document"
      className="flex h-5 w-5 items-center justify-center rounded text-muted-foreground transition-colors duration-100 hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
    >
      <Icon
        icon="solar:magic-stick-linear"
        className={`w-2.5 h-2.5 ${formatting ? "animate-pulse" : ""}`}
      />
    </button>
  );

  const fullscreenButton = (
    <button
      type="button"
      onClick={() => void toggleFullscreen(paneRef.current)}
      title={isFullscreen ? "Exit fullscreen" : "Fullscreen editor"}
      aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen editor"}
      className="flex h-5 w-5 items-center justify-center rounded text-muted-foreground transition-colors duration-100 hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {isFullscreen ? (
        <Icon icon="solar:minimize-linear" className="w-2.5 h-2.5" />
      ) : (
        <Icon icon="solar:maximize-linear" className="w-2.5 h-2.5" />
      )}
    </button>
  );

  const shortcutsButton = (
    <button
      type="button"
      onClick={() => setShortcutsOpen(true)}
      title="Keyboard shortcuts"
      aria-label="Keyboard shortcuts"
      className="flex h-5 w-5 items-center justify-center rounded text-muted-foreground transition-colors duration-100 hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Icon icon="solar:keyboard-linear" className="w-2.5 h-2.5" />
    </button>
  );

  if (tabs.length === 0) {
    return (
      <div ref={paneRef} className="flex h-full flex-col bg-background">
        <div className="flex items-center justify-end gap-1 border-b border-border bg-surface px-3 py-2 shrink-0">
          {formatButton}
          {formatButton}
          {fullscreenButton}
          {shortcutsButton}
        </div>
        <div className="flex flex-1 items-center justify-center bg-background">
          <div className="flex flex-col items-center gap-4 text-center max-w-[240px]">
            <div className="rounded-xl border border-border/60 bg-surface p-4">
              <Icon
                icon="solar:folder-with-files-linear"
                className="w-7 h-7 text-muted-foreground/40"
              />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-medium text-foreground">No file open</p>
              <p className="text-xs text-muted-foreground">
                Select a file from the explorer to start editing
              </p>
            </div>
          </div>
        </div>
        <KeyboardShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
      </div>
    );
  }

  const activeDirty = activeFile ? isDirty(activeFile.id) : false;

  return (
    <div
      ref={paneRef}
      className="flex h-full flex-col bg-background [&:fullscreen]:bg-background"
    >
      <div
        role="tablist"
        aria-label="Open files"
        className="flex overflow-x-auto border-b border-border bg-surface scrollbar-none shrink-0"
      >
        {tabs.map((tab) => {
          const isActive = tab.fileId === activeFileId;
          const dirty = isDirty(tab.fileId);
          const fileName = tab.path.split("/").pop();
          return (
            <div
              key={tab.fileId}
              role="tab"
              aria-selected={isActive}
              title={tab.path}
              onClick={() => setActiveFile(tab.fileId)}
              className={`
                group relative flex items-center gap-1.5 whitespace-nowrap px-3 py-2.5
                text-xs border-r border-border transition-colors duration-100 shrink-0
                cursor-pointer select-none
                sm:gap-2 sm:px-4
                ${
                  isActive
                    ? "bg-background text-foreground"
                    : "text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                }
              `}
            >
              <Icon
                icon={getFileIcon(tab.language)}
                className={`w-3.5 h-3.5 shrink-0 ${getFileIconClass(tab.language)}`}
              />
              <span className="truncate max-w-[80px] sm:max-w-[120px]">{fileName}</span>
              <span className="relative flex h-4 w-4 shrink-0 items-center justify-center">
                {dirty && (
                  <span className="absolute h-1.5 w-1.5 rounded-full bg-current text-muted-foreground group-hover:opacity-0" />
                )}
                <button
                  type="button"
                  aria-label={`Close ${fileName}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    closeTab(tab.fileId);
                  }}
                  className={`
                    absolute inset-0 flex items-center justify-center rounded-sm
                    opacity-0 transition-opacity duration-100
                    hover:bg-surface-hover group-hover:opacity-100 focus-visible:opacity-100
                    focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring
                    ${isActive && !dirty ? "opacity-50" : ""}
                  `}
                >
                  <Icon icon="solar:close-linear" className="w-2.5 h-2.5" />
                </button>
              </span>
              {isActive && (
                <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-foreground" />
              )}
            </div>
          );
        })}
        <div className="flex items-center gap-1 px-2 ml-auto">
          {fullscreenButton}
          {shortcutsButton}
        </div>
      </div>

      <div className="flex-1 overflow-hidden">
        {activeFile && (
          <CodeEditor
            ref={editorRef}
            key={activeFile.id}
            value={activeValue}
            language={activeFile.language}
            fontSize={settings.fontSize}
            fontFamily={settings.fontFamily}
            tabSize={settings.tabSize}
            lineWrapping={settings.lineWrapping}
            cursorStyle={settings.cursorStyle}
            cursorBlinking={settings.cursorBlinking}
            showLineNumbers={settings.showLineNumbers}
            highlightActiveLineEnabled={settings.highlightActiveLine}
            bracketMatchingEnabled={settings.bracketMatching}
            indentGuidesEnabled={settings.indentGuides}
            codeFolding={settings.codeFolding}
            onChange={handleContentChange}
            onCursorChange={handleCursorChange}
            onSave={handleSave}
            onFocusChange={handleFocusChange}
          />
        )}
      </div>

      <div className="flex items-center justify-between border-t border-border bg-surface px-3 py-1 shrink-0 text-[10px] text-muted-foreground/70">
        <div className="flex items-center gap-3 min-w-0">
          <span className="truncate">{activeFile?.path ?? "—"}</span>
          <span className="shrink-0">Spaces: {settings.tabSize}</span>
          <span className={activeDirty ? "text-foreground shrink-0" : "shrink-0"}>
            {activeFile ? (activeDirty ? "Unsaved changes" : "Saved") : "—"}
          </span>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span>
            {activeFile
              ? activeFile.language
                ? (LANGUAGE_LABELS[activeFile.language] ?? activeFile.language)
                : "Plain Text"
              : "—"}
          </span>
          <span className="tabular-nums">
            Ln {cursor.line}, Col {cursor.col}
          </span>
        </div>
      </div>

      {/* Touch keyboards only — hidden on devices with a physical keyboard. */}
      <div className="hidden [@media(pointer:coarse)]:block shrink-0">
        <KeyboardToolbar
          onInsertText={(text) => editorRef.current?.insertText(text)}
          onUndo={() => editorRef.current?.undo()}
          onRedo={() => editorRef.current?.redo()}
          onShortcutsOpen={() => setShortcutsOpen(true)}
        />
      </div>

      <KeyboardShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
    </div>
  );
}
