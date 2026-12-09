import { useMemo, useRef, useEffect, useState, useCallback } from "react";
import { Icon } from "@iconify/react";
import { buildPreviewDocument, injectConsoleCapture } from "@/lib/preview-builder";
import { useWorkspaceStore } from "@/stores/workspaceStore";
import { useFullscreen } from "@/lib/useFullscreen";
import type { ProjectFile } from "@/types";

interface PreviewPaneProps {
  entryFile: string;
}

type DevToolTab = "console" | "elements" | "source";

interface ConsoleEntry {
  id: number;
  method: string;
  args: string[];
  timestamp: number;
}

const MAX_CONSOLE_ENTRIES = 500;
const PREVIEW_DEBOUNCE_MS = 350;
const DEFAULT_DEVTOOLS_HEIGHT = 192;
const MAX_SOURCE_LINES = 2000;

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString("en-US", {
    hour12: false,
    minute: "2-digit",
    second: "2-digit",
  });
}

/* ─── HTML Elements Tree (DevTools-style) ─────────── */

interface TreeNode {
  id: number;
  tag: string;
  attrs: { name: string; value: string }[];
  children: TreeNode[];
  text: string | null;
  isVoid: boolean;
  isComment: boolean;
}

const VOID_ELEMENTS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
]);

function parseDom(node: Node, idCounter: { v: number }): TreeNode | null {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent?.trim();
    if (!text) return null;
    return {
      id: idCounter.v++,
      tag: "",
      attrs: [],
      children: [],
      text,
      isVoid: false,
      isComment: false,
    };
  }
  if (node.nodeType === Node.COMMENT_NODE) {
    return {
      id: idCounter.v++,
      tag: "",
      attrs: [],
      children: [],
      text: node.textContent || "",
      isVoid: false,
      isComment: true,
    };
  }
  if (node.nodeType === Node.ELEMENT_NODE) {
    const el = node as Element;
    const tag = el.tagName.toLowerCase();
    const children: TreeNode[] = [];
    for (const child of el.childNodes) {
      const tn = parseDom(child, idCounter);
      if (tn) children.push(tn);
    }
    const attrs: { name: string; value: string }[] = [];
    for (const attr of el.attributes) attrs.push({ name: attr.name, value: attr.value });
    return {
      id: idCounter.v++,
      tag,
      attrs,
      children,
      text: null,
      isVoid: VOID_ELEMENTS.has(tag),
      isComment: false,
    };
  }
  return null;
}

function buildTree(html: string): TreeNode[] {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const roots: TreeNode[] = [];
  const idCounter = { v: 0 };
  for (const child of doc.childNodes) {
    const tn = parseDom(child, idCounter);
    if (tn) roots.push(tn);
  }
  return roots;
}

function quotedValue(value: string): string {
  return value.includes('"') ? `'${value}'` : `"${value}"`;
}

function ElementsNode({
  node,
  expanded,
  toggle,
}: {
  node: TreeNode;
  expanded: Set<number>;
  toggle: (id: number) => void;
}) {
  const rowClass = "flex items-baseline gap-0.5 rounded px-1 py-px hover:bg-white/[0.04]";

  if (node.isComment) {
    return (
      <div className={rowClass}>
        <span className="text-muted-foreground/50 italic break-all">{`<!--${node.text ?? ""}-->`}</span>
      </div>
    );
  }

  if (node.text !== null) {
    return (
      <div className={rowClass}>
        <span className="text-foreground/80 break-all whitespace-pre-wrap">
          {node.text}
        </span>
      </div>
    );
  }

  const isExpanded = expanded.has(node.id);
  const hasChildren = node.children.length > 0;

  const opener = (
    <>
      <span className="text-muted-foreground">{"<"}</span>
      <span className="text-sky-300">{node.tag}</span>
      {node.attrs.map((a) => (
        <span key={a.name} className="contents">
          <span className="text-orange-300/90">{a.name}</span>
          {a.value && (
            <>
              <span className="text-muted-foreground">=</span>
              <span className="text-emerald-300/80 break-all">
                {quotedValue(a.value)}
              </span>
            </>
          )}
        </span>
      ))}
      <span className="text-muted-foreground">{">"}</span>
    </>
  );

  const closer = (
    <>
      <span className="text-muted-foreground">{"</"}</span>
      <span className="text-sky-300">{node.tag}</span>
      <span className="text-muted-foreground">{">"}</span>
    </>
  );

  return (
    <div>
      <button
        type="button"
        onClick={() => hasChildren && toggle(node.id)}
        className={`${rowClass} w-full text-left cursor-default ${hasChildren ? "cursor-pointer" : ""}`}
      >
        {hasChildren ? (
          <Icon
            icon="solar:alt-arrow-right-linear"
            className={`w-3 h-3 shrink-0 self-center text-muted-foreground/70 transition-transform duration-100 ${
              isExpanded ? "rotate-90" : ""
            }`}
          />
        ) : (
          <span className="w-3 shrink-0" />
        )}
        <span className="flex flex-wrap items-baseline gap-x-1 min-w-0">{opener}</span>
        {hasChildren && !isExpanded && (
          <span className="flex items-baseline gap-0.5">
            <span className="text-muted-foreground">{"…"}</span>
            {closer}
          </span>
        )}
      </button>
      {hasChildren && isExpanded && (
        <>
          <div className="ml-[13px] border-l border-white/[0.07] pl-1.5">
            {node.children.map((child) => (
              <ElementsNode
                key={child.id}
                node={child}
                expanded={expanded}
                toggle={toggle}
              />
            ))}
          </div>
          <div className={rowClass}>
            <span className="w-3 shrink-0" />
            <span className="flex items-baseline gap-0.5">{closer}</span>
          </div>
        </>
      )}
    </div>
  );
}

function ElementsTree({ html }: { html: string }) {
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const tree = useMemo(() => buildTree(html), [html]);

  const toggle = useCallback((id: number) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  useEffect(() => {
    setExpanded(new Set());
  }, [html]);

  if (tree.length === 0) {
    return (
      <div className="flex items-center justify-center h-full text-muted-foreground/40 text-[11px]">
        No elements
      </div>
    );
  }

  return (
    <div className="p-1 font-mono text-[11px] leading-relaxed text-foreground/90">
      {tree.map((n) => (
        <ElementsNode key={n.id} node={n} expanded={expanded} toggle={toggle} />
      ))}
    </div>
  );
}

/* ─── Source viewer (line-numbered) ───────────────── */

function SourceViewer({ content }: { content: string }) {
  const lines = useMemo(() => content.split("\n"), [content]);
  const visible = lines.slice(0, MAX_SOURCE_LINES);

  return (
    <div className="font-mono text-[11px] leading-[1.5] text-foreground/85">
      {visible.map((line, i) => (
        <div key={i} className="flex hover:bg-white/[0.03]">
          <span className="w-11 shrink-0 select-none pr-3 text-right text-muted-foreground/35 border-r border-border/40 mr-3">
            {i + 1}
          </span>
          <span className="whitespace-pre pr-4">{line || " "}</span>
        </div>
      ))}
      {lines.length > MAX_SOURCE_LINES && (
        <div className="px-3 py-1 text-muted-foreground/60">
          …and {lines.length - MAX_SOURCE_LINES} more lines
        </div>
      )}
    </div>
  );
}

/* ─── console level icon ──────────────────────────── */

function ConsoleLevelIcon({ method }: { method: string }) {
  switch (method) {
    case "error":
      return (
        <Icon
          icon="solar:danger-circle-linear"
          className="mt-px h-3.5 w-3.5 shrink-0 text-red-400"
          aria-label="error"
        />
      );
    case "warn":
      return (
        <Icon
          icon="solar:danger-linear"
          className="mt-px h-3.5 w-3.5 shrink-0 text-amber-400"
          aria-label="warning"
        />
      );
    case "info":
      return (
        <Icon
          icon="solar:info-circle-linear"
          className="mt-px h-3.5 w-3.5 shrink-0 text-sky-400"
          aria-label="info"
        />
      );
    case "debug":
      return (
        <Icon
          icon="solar:bug-linear"
          className="mt-px h-3.5 w-3.5 shrink-0 text-violet-400"
          aria-label="debug"
        />
      );
    default:
      return (
        <span className="mt-px w-3.5 shrink-0 text-center text-muted-foreground/50">
          ›
        </span>
      );
  }
}

/* ─── PreviewPane ─────────────────────────────────── */

const headerIconButton =
  "flex h-6 w-6 items-center justify-center rounded text-muted-foreground transition-colors duration-100 hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40";

export function PreviewPane({ entryFile }: PreviewPaneProps) {
  const files = useWorkspaceStore((s) => s.files);
  const drafts = useWorkspaceStore((s) => s.drafts);

  const paneRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const consoleEndRef = useRef<HTMLDivElement>(null);
  const docUrlRef = useRef<string | null>(null);
  const pendingRevokeRef = useRef<Set<string>>(new Set());
  const { isFullscreen, toggle: toggleFullscreen } = useFullscreen();

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showDevTools, setShowDevTools] = useState(false);
  const [devToolTab, setDevToolTab] = useState<DevToolTab>("console");
  const [consoleEntries, setConsoleEntries] = useState<ConsoleEntry[]>([]);
  const [consoleFilter, setConsoleFilter] = useState("");
  const [devtoolsHeight, setDevtoolsHeight] = useState(DEFAULT_DEVTOOLS_HEIGHT);
  const [sourceCopied, setSourceCopied] = useState(false);
  const nextId = useRef(0);

  // Effective files = saved files with unsaved drafts overlaid, so the
  // preview always reflects what is currently typed.
  const effectiveFiles = useMemo<ProjectFile[]>(() => {
    if (Object.keys(drafts).length === 0) return files;
    return files.map((f) =>
      drafts[f.id] !== undefined ? { ...f, content: drafts[f.id]! } : f,
    );
  }, [files, drafts]);

  // Debounce rebuilds so typing doesn't rebuild/reload the preview per keystroke.
  const [debouncedFiles, setDebouncedFiles] = useState(effectiveFiles);
  useEffect(() => {
    if (effectiveFiles === debouncedFiles) return;
    const timer = setTimeout(
      () => setDebouncedFiles(effectiveFiles),
      PREVIEW_DEBOUNCE_MS,
    );
    return () => clearTimeout(timer);
  }, [effectiveFiles, debouncedFiles]);

  const entryContent = useMemo(
    () =>
      debouncedFiles.find((f) => f.path === entryFile && f.type === "file")?.content ??
      null,
    [debouncedFiles, entryFile],
  );

  const { html: documentStr, error } = useMemo(() => {
    try {
      return {
        html: injectConsoleCapture(buildPreviewDocument(debouncedFiles, entryFile)),
        error: null as string | null,
      };
    } catch (err) {
      return {
        html: null as string | null,
        error: err instanceof Error ? err.message : "Failed to build preview",
      };
    }
  }, [debouncedFiles, entryFile]);

  const applyDocument = useCallback((doc: string) => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    if (docUrlRef.current) pendingRevokeRef.current.add(docUrlRef.current);
    const url = URL.createObjectURL(new Blob([doc], { type: "text/html" }));
    docUrlRef.current = url;
    iframe.src = url;
  }, []);

  useEffect(() => {
    if (!documentStr) return;
    applyDocument(documentStr);
    setConsoleEntries([]);
    nextId.current = 0;
  }, [documentStr, applyDocument]);

  // Revoke superseded document URLs once the iframe has loaded the new one.
  const handleIframeLoad = useCallback(() => {
    setIsRefreshing(false);
    for (const url of pendingRevokeRef.current) {
      if (url !== docUrlRef.current) URL.revokeObjectURL(url);
    }
    pendingRevokeRef.current.clear();
  }, []);

  useEffect(() => {
    const docUrl = docUrlRef;
    const pending = pendingRevokeRef.current;
    return () => {
      if (docUrl.current) URL.revokeObjectURL(docUrl.current);
      for (const url of pending) URL.revokeObjectURL(url);
      pending.clear();
      docUrl.current = null;
    };
  }, []);

  useEffect(() => {
    const handler = (event: MessageEvent) => {
      if (event.data?.type !== "__preview_console__") return;
      // Only accept console messages from our own preview iframe.
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) return;
      const entry: ConsoleEntry = {
        id: nextId.current++,
        method: typeof event.data.method === "string" ? event.data.method : "log",
        args: Array.isArray(event.data.args) ? event.data.args.map(String) : [],
        timestamp: Date.now(),
      };
      setConsoleEntries((prev) => [...prev.slice(-(MAX_CONSOLE_ENTRIES - 1)), entry]);
    };
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, []);

  useEffect(() => {
    consoleEndRef.current?.scrollIntoView({ behavior: "auto" });
  }, [consoleEntries, consoleFilter]);

  const handleRefresh = useCallback(() => {
    if (!documentStr) return;
    setIsRefreshing(true);
    setConsoleEntries([]);
    nextId.current = 0;
    applyDocument(documentStr);
  }, [documentStr, applyDocument]);

  const handleOpenInNewTab = useCallback(() => {
    if (!documentStr) return;
    const url = URL.createObjectURL(new Blob([documentStr], { type: "text/html" }));
    window.open(url, "_blank", "noopener");
    // Keep the URL alive long enough for the new tab to load from it.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }, [documentStr]);

  const startDevtoolsResize = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      const startY = e.clientY;
      const startH = devtoolsHeight;
      const onMove = (move: MouseEvent) => {
        setDevtoolsHeight(Math.min(560, Math.max(96, startH + (startY - move.clientY))));
      };
      const onUp = () => {
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
      };
      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    },
    [devtoolsHeight],
  );

  const handleCopySource = useCallback(async () => {
    if (!entryContent) return;
    try {
      await navigator.clipboard.writeText(entryContent);
      setSourceCopied(true);
      setTimeout(() => setSourceCopied(false), 1500);
    } catch {
      // clipboard unavailable
    }
  }, [entryContent]);

  const filteredEntries = useMemo(() => {
    const needle = consoleFilter.trim().toLowerCase();
    if (!needle) return consoleEntries;
    return consoleEntries.filter(
      (entry) =>
        entry.method.includes(needle) ||
        entry.args.join(" ").toLowerCase().includes(needle),
    );
  }, [consoleEntries, consoleFilter]);

  const devToolTabs: { key: DevToolTab; label: string }[] = [
    { key: "console", label: "Console" },
    { key: "elements", label: "Elements" },
    { key: "source", label: "Source" },
  ];

  return (
    <div
      ref={paneRef}
      className="flex h-full flex-col bg-background [&:fullscreen]:bg-background"
    >
      <div className="flex items-center justify-between border-b border-border bg-surface px-3 py-1.5 shrink-0">
        <div className="flex items-center gap-2">
          <Icon icon="solar:eye-linear" className="w-3.5 h-3.5 text-muted-foreground" />
          <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            Preview
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setShowDevTools((v) => !v)}
            title="Toggle dev tools"
            aria-label="Toggle dev tools"
            aria-pressed={showDevTools}
            className={`${headerIconButton} ${showDevTools ? "bg-surface-hover text-foreground" : ""}`}
          >
            <Icon icon="solar:command-linear" className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleOpenInNewTab}
            title="Open preview in new tab"
            aria-label="Open preview in new tab"
            disabled={!documentStr}
            className={headerIconButton}
          >
            <Icon icon="solar:exit-linear" className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void toggleFullscreen(paneRef.current)}
            title={isFullscreen ? "Exit fullscreen" : "Fullscreen preview"}
            aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen preview"}
            className={headerIconButton}
          >
            {isFullscreen ? (
              <Icon icon="solar:minimize-linear" className="w-3.5 h-3.5" />
            ) : (
              <Icon icon="solar:maximize-linear" className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={handleRefresh}
            title="Refresh preview"
            aria-label="Refresh preview"
            disabled={!documentStr}
            className={headerIconButton}
          >
            <Icon
              icon="solar:refresh-linear"
              className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`}
            />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-hidden bg-white relative min-h-0">
        {error ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center animate-fade-in">
            <p className="text-sm font-medium text-destructive">{error}</p>
            <p className="text-xs text-muted-foreground max-w-[260px]">
              Check the entry file in the explorer, or rename it back to continue.
            </p>
          </div>
        ) : (
          // allow-same-origin: local-first playground running the user's own
          // code — storage APIs (localStorage/IndexedDB) must work in preview.
          <iframe
            ref={iframeRef}
            onLoad={handleIframeLoad}
            className="h-full w-full border-none"
            title="Preview"
            sandbox="allow-scripts allow-modals allow-same-origin allow-popups"
          />
        )}
      </div>

      {showDevTools && (
        <div className="flex flex-col border-t border-border bg-surface shrink-0">
          <div
            role="separator"
            aria-orientation="horizontal"
            aria-label="Resize dev tools"
            onMouseDown={startDevtoolsResize}
            onDoubleClick={() => setDevtoolsHeight(DEFAULT_DEVTOOLS_HEIGHT)}
            className="h-1.5 shrink-0 cursor-ns-resize bg-transparent transition-colors hover:bg-ring/40 touch-none"
          />
          <div className="flex items-center justify-between gap-2 border-b border-border px-2">
            <div className="flex" role="tablist" aria-label="Dev tools">
              {devToolTabs.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={devToolTab === tab.key}
                  onClick={() => setDevToolTab(tab.key)}
                  className={`
                    px-2.5 py-1.5 text-[11px] font-medium leading-none
                    border-b-2 transition-colors duration-100 cursor-pointer
                    focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring
                    ${
                      devToolTab === tab.key
                        ? "border-sky-400 text-foreground"
                        : "border-transparent text-muted-foreground hover:text-foreground"
                    }
                  `}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1">
              {devToolTab === "console" && (
                <>
                  <div className="relative">
                    <Icon
                      icon="solar:magnifer-bold-duotone"
                      className="pointer-events-none absolute left-1.5 top-1/2 h-3 w-3 -translate-y-1/2 text-muted-foreground/60"
                    />
                    <input
                      value={consoleFilter}
                      onChange={(e) => setConsoleFilter(e.target.value)}
                      placeholder="Filter"
                      aria-label="Filter console messages"
                      className="h-6 w-28 rounded border border-border bg-background pl-5 pr-1.5 text-[11px] text-foreground placeholder:text-muted-foreground/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-36"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setConsoleEntries([])}
                    title="Clear console"
                    aria-label="Clear console"
                    disabled={consoleEntries.length === 0}
                    className={`${headerIconButton} h-6 w-6`}
                  >
                    <Icon icon="solar:trash-bin-trash-linear" className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
              {devToolTab === "source" && entryContent && (
                <button
                  type="button"
                  onClick={() => void handleCopySource()}
                  title="Copy source"
                  aria-label="Copy source"
                  className={`${headerIconButton} h-6 w-6`}
                >
                  {sourceCopied ? (
                    <Icon
                      icon="solar:check-linear"
                      className="w-3.5 h-3.5 text-emerald-400"
                    />
                  ) : (
                    <Icon icon="solar:copy-linear" className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowDevTools(false)}
                title="Close dev tools"
                aria-label="Close dev tools"
                className={`${headerIconButton} h-6 w-6`}
              >
                <Icon icon="solar:close-linear" className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div
            className="overflow-y-auto bg-background"
            style={{ height: devtoolsHeight }}
          >
            {devToolTab === "console" &&
              (filteredEntries.length === 0 ? (
                <div className="flex h-full items-center justify-center text-muted-foreground/40 text-[11px]">
                  {consoleEntries.length === 0
                    ? "No console output"
                    : "No messages match the filter"}
                </div>
              ) : (
                <div className="flex flex-col py-0.5 font-mono text-[11px]">
                  {filteredEntries.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex items-start gap-2 border-b border-border/30 px-2 py-[3px] hover:bg-white/[0.03]"
                    >
                      <ConsoleLevelIcon method={entry.method} />
                      <span className="min-w-0 flex-1 break-words whitespace-pre-wrap leading-snug text-foreground/90">
                        {entry.args.join(" ")}
                      </span>
                      <span className="shrink-0 pt-px text-[9px] tabular-nums text-muted-foreground/40">
                        {formatTime(entry.timestamp)}
                      </span>
                    </div>
                  ))}
                  <div ref={consoleEndRef} />
                </div>
              ))}
            {devToolTab === "elements" &&
              (entryContent ? (
                <ElementsTree html={entryContent} />
              ) : (
                <div className="flex h-full items-center justify-center text-muted-foreground/40 text-[11px]">
                  No entry file
                </div>
              ))}
            {devToolTab === "source" &&
              (entryContent ? (
                <SourceViewer content={entryContent} />
              ) : (
                <div className="flex h-full items-center justify-center text-muted-foreground/40 text-[11px]">
                  {error ?? "No entry file"}
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
