import { useCallback, useMemo, useRef, useState, type DragEvent } from "react";
import { Icon } from "@iconify/react";
import { getFileIcon, getFileIconClass } from "@/lib/file-icons";
import { createFile, deleteFile, duplicateFile, renameFile, setEntryFile } from "@/db";
import { useWorkspaceStore } from "@/stores/workspaceStore";
import { buildTree } from "@/lib/file-tree";
import {
  addChildPath,
  basename,
  dirname,
  isPathInside,
  join,
  languageFromPath,
  renamePath,
  validateFileName,
} from "@/lib/path-utils";
import {
  collectDroppedFiles,
  filesToImportItems,
  importItemsToProject,
} from "@/lib/import-files";
import type { FileTreeNode, ProjectFile } from "@/types";
import { Button } from "@/components/ui/button";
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

interface FileTreeProps {
  projectId: string;
  onFileOpen?: () => void;
}

function formatSize(content: string): string {
  const bytes = new TextEncoder().encode(content).length;
  if (bytes < 1024) return `${bytes}B`;
  return `${(bytes / 1024).toFixed(1)}KB`;
}

function parentFolderOf(node: FileTreeNode): string {
  return node.type === "folder" ? node.path : dirname(node.path);
}

interface Notice {
  kind: "error" | "success";
  text: string;
}

interface TreeNodeProps {
  node: FileTreeNode;
  activeFileId: string | null;
  sizesById: Map<string, string>;
  draggingPath: string | null;
  dropTargetFolder: string | null;
  onSelect: (fileId: string, path: string, language: ProjectFile["language"]) => void;
  collapsed: Set<string>;
  toggleCollapse: (path: string) => void;
  onNewFileIn: (parentFolder: string) => void;
  onNewFolderIn: (parentFolder: string) => void;
  onImportFilesIn: (parentFolder: string) => void;
  onImportFolderIn: (parentFolder: string) => void;
  onMoveTo: (node: FileTreeNode) => void;
  entryFile: string | null;
  onSetEntry: (node: FileTreeNode) => void;
  onDuplicate: (node: FileTreeNode) => void;
  onDownload: (node: FileTreeNode) => void;
  onCopyPath: (node: FileTreeNode) => void;
  onRename: (node: FileTreeNode) => void;
  onDelete: (node: FileTreeNode) => void;
  onNodeDragStart: (node: FileTreeNode, e: DragEvent) => void;
  onNodeDragOver: (node: FileTreeNode, e: DragEvent) => void;
  onNodeDragLeave: (node: FileTreeNode, e: DragEvent) => void;
  onNodeDrop: (node: FileTreeNode, e: DragEvent) => void;
  onNodeDragEnd: () => void;
}

function TreeNode(props: TreeNodeProps) {
  const {
    node,
    activeFileId,
    sizesById,
    draggingPath,
    dropTargetFolder,
    onSelect,
    collapsed,
    toggleCollapse,
    onNewFileIn,
    onNewFolderIn,
    onImportFilesIn,
    onImportFolderIn,
    onMoveTo,
    entryFile,
    onSetEntry,
    onDuplicate,
    onDownload,
    onCopyPath,
    onRename,
    onDelete,
    onNodeDragStart,
    onNodeDragOver,
    onNodeDragLeave,
    onNodeDrop,
    onNodeDragEnd,
  } = props;

  const isFolder = node.type === "folder";
  const isCollapsed = collapsed.has(node.path);
  const isActive = node.id === activeFileId;
  const fileSize = sizesById.get(node.id);
  const isEntry = !isFolder && entryFile === node.path;
  const isDragging = draggingPath === node.path;
  const isDropTarget =
    draggingPath !== null &&
    draggingPath !== node.path &&
    dropTargetFolder === parentFolderOf(node);

  const handleClick = () => {
    if (isFolder) toggleCollapse(node.path);
    else onSelect(node.id, node.path, node.language);
  };

  return (
    <div>
      <ContextMenu>
        <ContextMenuTrigger>
          <button
            type="button"
            draggable
            onClick={handleClick}
            onDragStart={(e) => onNodeDragStart(node, e)}
            onDragOver={(e) => onNodeDragOver(node, e)}
            onDragLeave={(e) => onNodeDragLeave(node, e)}
            onDrop={(e) => onNodeDrop(node, e)}
            onDragEnd={onNodeDragEnd}
            aria-expanded={isFolder ? !isCollapsed : undefined}
            title={node.path}
            className={`
              group flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 mx-1 text-sm
              transition-colors duration-100 cursor-pointer select-none text-left
              focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring
              ${
                isActive
                  ? "bg-accent text-accent-foreground font-medium"
                  : "text-muted-foreground hover:bg-surface-hover hover:text-foreground"
              }
              ${isDragging ? "opacity-40" : ""}
              ${isDropTarget ? "ring-2 ring-ring bg-accent/60 text-accent-foreground" : ""}
            `}
            style={{ paddingLeft: node.depth * 16 + 8 }}
          >
            {isFolder && (
              <span className="shrink-0 text-muted-foreground/60">
                {isCollapsed ? (
                  <Icon icon="solar:alt-arrow-right-linear" className="w-3 h-3" />
                ) : (
                  <Icon icon="solar:alt-arrow-down-linear" className="w-3 h-3" />
                )}
              </span>
            )}
            {isFolder ? (
              isCollapsed ? (
                <Icon
                  icon="solar:folder-bold"
                  className="w-3.5 h-3.5 shrink-0 text-amber-400"
                />
              ) : (
                <Icon
                  icon="solar:folder-open-bold"
                  className="w-3.5 h-3.5 shrink-0 text-amber-400"
                />
              )
            ) : (
              <Icon
                icon={getFileIcon(node.language)}
                className={`w-4 h-4 shrink-0 ${getFileIconClass(node.language)}`}
              />
            )}
            <span className="truncate flex-1 min-w-0">{node.name}</span>
            {isEntry && (
              <span className="shrink-0 rounded bg-accent px-1 py-px text-[9px] font-semibold uppercase tracking-wide text-accent-foreground">
                entry
              </span>
            )}
            {fileSize && !isFolder && (
              <span className="text-[10px] text-muted-foreground/40 group-hover:text-muted-foreground/60 shrink-0">
                {fileSize}
              </span>
            )}
          </button>
        </ContextMenuTrigger>
        <ContextMenuContent>
          <ContextMenuItem onSelect={() => onNewFileIn(parentFolderOf(node))}>
            <Icon icon="solar:add-linear" className="w-3.5 h-3.5" /> New File
          </ContextMenuItem>
          <ContextMenuItem onSelect={() => onNewFolderIn(parentFolderOf(node))}>
            <Icon icon="solar:add-folder-linear" className="w-3.5 h-3.5" /> New Folder
          </ContextMenuItem>
          <ContextMenuItem onSelect={() => onImportFilesIn(parentFolderOf(node))}>
            <Icon icon="solar:upload-linear" className="w-3.5 h-3.5" /> Import Files…
          </ContextMenuItem>
          <ContextMenuItem onSelect={() => onImportFolderIn(parentFolderOf(node))}>
            <Icon icon="solar:folder-with-files-linear" className="w-3.5 h-3.5" /> Import
            Folder…
          </ContextMenuItem>
          <ContextMenuItem onSelect={() => onMoveTo(node)}>
            <Icon icon="solar:folder-symlink-linear" className="w-3.5 h-3.5" /> Move to…
          </ContextMenuItem>
          {!isFolder && node.language === "html" && !isEntry && (
            <ContextMenuItem onSelect={() => onSetEntry(node)}>
              <Icon icon="solar:flag-linear" className="w-3.5 h-3.5" /> Set as Entry Point
            </ContextMenuItem>
          )}
          {!isFolder && (
            <>
              <ContextMenuItem onSelect={() => onDuplicate(node)}>
                <Icon icon="solar:copy-plus-linear" className="w-3.5 h-3.5" /> Duplicate
              </ContextMenuItem>
              <ContextMenuItem onSelect={() => onDownload(node)}>
                <Icon icon="solar:download-linear" className="w-3.5 h-3.5" /> Download
              </ContextMenuItem>
            </>
          )}
          <ContextMenuItem onSelect={() => onCopyPath(node)}>
            <Icon icon="solar:link-linear" className="w-3.5 h-3.5" /> Copy Path
          </ContextMenuItem>
          <ContextMenuItem onSelect={() => onRename(node)}>
            <Icon icon="solar:pen-linear" className="w-3.5 h-3.5" /> Rename
          </ContextMenuItem>
          <ContextMenuItem variant="destructive" onSelect={() => onDelete(node)}>
            <Icon icon="solar:trash-bin-trash-linear" className="w-3.5 h-3.5" />{" "}
            {isFolder ? "Delete Folder" : "Delete"}
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
      {isFolder && !isCollapsed && (
        <div>
          {node.children.map((child) => (
            <TreeNode key={child.path} {...props} node={child} />
          ))}
        </div>
      )}
    </div>
  );
}

interface NameDialogState {
  kind: "file" | "folder";
  parent: string;
}

export function FileTree({ projectId, onFileOpen }: FileTreeProps) {
  const files = useWorkspaceStore((s) => s.files);
  const entryFile = useWorkspaceStore((s) => s.project?.entryFile ?? null);
  const activeFileId = useWorkspaceStore((s) => s.activeFileId);
  const openFile = useWorkspaceStore((s) => s.openFile);
  const addFile = useWorkspaceStore((s) => s.addFile);
  const removeFiles = useWorkspaceStore((s) => s.removeFiles);
  const refresh = useWorkspaceStore((s) => s.refresh);
  const flushDraft = useWorkspaceStore((s) => s.flushDraft);

  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [nameDialog, setNameDialog] = useState<NameDialogState | null>(null);
  const [nameValue, setNameValue] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [renameNode, setRenameNode] = useState<FileTreeNode | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renameError, setRenameError] = useState<string | null>(null);

  const [deleteNode, setDeleteNode] = useState<FileTreeNode | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [moveNode, setMoveNode] = useState<FileTreeNode | null>(null);
  const [moveTarget, setMoveTarget] = useState("");
  const [moveBusy, setMoveBusy] = useState(false);

  const [notice, setNotice] = useState<Notice | null>(null);
  const [importing, setImporting] = useState(false);
  const [osDragOver, setOsDragOver] = useState(false);
  const osDragCounterRef = useRef(0);
  const importTargetRef = useRef("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [folderInputEl, setFolderInputEl] = useState<HTMLInputElement | null>(null);

  const [draggingPath, setDraggingPath] = useState<string | null>(null);
  const [dropTargetFolder, setDropTargetFolder] = useState<string | null>(null);
  const dragNodeRef = useRef<FileTreeNode | null>(null);

  const tree = useMemo(() => buildTree(files), [files]);
  const filesById = useMemo(() => new Map(files.map((f) => [f.id, f])), [files]);
  const sizesById = useMemo(() => {
    const map = new Map<string, string>();
    for (const f of files) if (f.type === "file") map.set(f.id, formatSize(f.content));
    return map;
  }, [files]);

  const folderOptions = useMemo(() => {
    const folders = new Set<string>();
    for (const f of files) {
      const parts = f.path.split("/");
      for (let i = 1; i < parts.length; i++) folders.add(parts.slice(0, i).join("/"));
      if (f.type === "folder") folders.add(f.path);
    }
    return ["", ...[...folders].sort((a, b) => a.localeCompare(b))];
  }, [files]);

  const toggleCollapse = useCallback((path: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }, []);

  const handleSelect = useCallback(
    (fileId: string, path: string, language: ProjectFile["language"]) => {
      const file = filesById.get(fileId);
      if (!file || file.type === "folder") return;
      openFile(fileId, path, language);
      onFileOpen?.();
    },
    [filesById, openFile, onFileOpen],
  );

  const errText = (err: unknown, fallback: string) =>
    err instanceof Error ? err.message : fallback;

  /* ── import ─────────────────────────────────────── */

  const runImport = useCallback(
    async (picked: File[], mode: "files" | "folder" | "drop") => {
      if (picked.length === 0) return;
      setImporting(true);
      setNotice(null);
      try {
        const { items, skipped } = await filesToImportItems(
          picked,
          importTargetRef.current,
        );
        const result = await importItemsToProject(projectId, items, skipped);
        await refresh();
        const createdFiles = result.created.filter((f) => f.type === "file");
        const allSkipped = result.skipped;
        if (createdFiles.length > 0) {
          setNotice({
            kind: "success",
            text: `Imported ${createdFiles.length} file${createdFiles.length === 1 ? "" : "s"}${
              allSkipped.length > 0
                ? `, skipped ${allSkipped.length} (${allSkipped[0]!.path}: ${allSkipped[0]!.reason})`
                : ""
            }.`,
          });
          if (mode === "files" && createdFiles[0]) {
            openFile(createdFiles[0].id, createdFiles[0].path, createdFiles[0].language);
            onFileOpen?.();
          }
        } else {
          setNotice({
            kind: "error",
            text: allSkipped[0]
              ? `Nothing imported — ${allSkipped[0].path}: ${allSkipped[0].reason}`
              : "Nothing to import.",
          });
        }
      } catch (err) {
        setNotice({ kind: "error", text: errText(err, "Import failed.") });
      } finally {
        setImporting(false);
      }
    },
    [projectId, refresh, openFile, onFileOpen],
  );

  const pickFiles = useCallback(
    (parent: string, kind: "files" | "folder") => {
      importTargetRef.current = parent;
      if (kind === "files") fileInputRef.current?.click();
      else folderInputEl?.click();
    },
    [folderInputEl],
  );

  const handlePicked = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>, mode: "files" | "folder") => {
      const picked = Array.from(e.currentTarget.files ?? []);
      e.currentTarget.value = "";
      void runImport(picked, mode);
    },
    [runImport],
  );

  /* ── move (drag & dialog share this) ────────────── */

  const resolveRealFolderId = useCallback(
    async (node: FileTreeNode): Promise<string> => {
      const byId = filesById.get(node.id);
      if (byId && byId.type === "folder") return byId.id;
      const byPath = files.find((f) => f.type === "folder" && f.path === node.path);
      if (byPath) return byPath.id;
      const created = await createFile(projectId, node.path, "folder", null, "");
      addFile(created);
      return created.id;
    },
    [files, filesById, projectId, addFile],
  );

  const moveNodeTo = useCallback(
    async (node: FileTreeNode, destFolder: string): Promise<boolean> => {
      const target = addChildPath(destFolder, basename(node.path));
      if (target === node.path) return true;
      if (node.type === "folder" && isPathInside(destFolder, node.path)) {
        setNotice({ kind: "error", text: "You can't move a folder into itself." });
        return false;
      }
      try {
        const id = node.type === "folder" ? await resolveRealFolderId(node) : node.id;
        if (node.type === "file") await flushDraft(id);
        const language = node.type === "file" ? languageFromPath(target) : node.language;
        await renameFile(id, target, language);
        await refresh();
        return true;
      } catch (err) {
        setNotice({ kind: "error", text: errText(err, "Could not move it.") });
        return false;
      }
    },
    [resolveRealFolderId, flushDraft, refresh],
  );

  /* ── internal drag & drop ───────────────────────── */

  const clearDrag = useCallback(() => {
    dragNodeRef.current = null;
    setDraggingPath(null);
    setDropTargetFolder(null);
  }, []);

  const handleNodeDragStart = useCallback((node: FileTreeNode, e: DragEvent) => {
    dragNodeRef.current = node;
    setDraggingPath(node.path);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", node.path);
  }, []);

  const handleNodeDragOver = useCallback((node: FileTreeNode, e: DragEvent) => {
    if (!dragNodeRef.current || dragNodeRef.current.path === node.path) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    const target = parentFolderOf(node);
    setDropTargetFolder((prev) => (prev === target ? prev : target));
  }, []);

  const handleNodeDragLeave = useCallback(
    (node: FileTreeNode, e: DragEvent) => {
      const target = parentFolderOf(node);
      if (
        dropTargetFolder === target &&
        !e.currentTarget.contains(e.relatedTarget as Node | null)
      ) {
        setDropTargetFolder(null);
      }
    },
    [dropTargetFolder],
  );

  const handleNodeDrop = useCallback(
    (node: FileTreeNode, e: DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const dragged = dragNodeRef.current;
      clearDrag();
      if (dragged && dragged.path !== node.path) {
        void moveNodeTo(dragged, parentFolderOf(node));
      }
    },
    [clearDrag, moveNodeTo],
  );

  /* ── OS file drop ───────────────────────────────── */

  const handleContainerDragEnter = useCallback((e: DragEvent) => {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    osDragCounterRef.current += 1;
    setOsDragOver(true);
  }, []);

  const handleContainerDragOver = useCallback((e: DragEvent) => {
    if (e.dataTransfer.types.includes("Files")) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
    } else if (dragNodeRef.current) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      setDropTargetFolder((prev) => (prev === "" ? prev : ""));
    }
  }, []);

  const handleContainerDragLeave = useCallback((e: DragEvent) => {
    if (!e.dataTransfer.types.includes("Files")) return;
    osDragCounterRef.current -= 1;
    if (osDragCounterRef.current <= 0) {
      osDragCounterRef.current = 0;
      setOsDragOver(false);
    }
  }, []);

  const handleContainerDrop = useCallback(
    async (e: DragEvent) => {
      e.preventDefault();
      osDragCounterRef.current = 0;
      setOsDragOver(false);
      importTargetRef.current = "";
      if (dragNodeRef.current) {
        const dragged = dragNodeRef.current;
        clearDrag();
        await moveNodeTo(dragged, "");
        return;
      }
      if (e.dataTransfer.files.length > 0 || e.dataTransfer.types.includes("Files")) {
        const picked = await collectDroppedFiles(e.dataTransfer);
        await runImport(picked, "drop");
      }
    },
    [clearDrag, moveNodeTo, runImport],
  );

  /* ── create / rename / delete ───────────────────── */

  const openNameDialog = useCallback((kind: "file" | "folder", parent: string) => {
    setNameDialog({ kind, parent });
    setNameValue("");
    setNameError(null);
    setBusy(false);
  }, []);

  const closeNameDialog = useCallback(() => {
    if (busy) return;
    setNameDialog(null);
    setNameValue("");
    setNameError(null);
  }, [busy]);

  const handleCreateNamed = useCallback(async () => {
    if (!nameDialog) return;
    const name = nameValue.trim();
    const validationError = validateFileName(name);
    if (validationError) {
      setNameError(validationError);
      return;
    }
    const path = join(nameDialog.parent, name);
    setBusy(true);
    setNameError(null);
    try {
      if (nameDialog.kind === "file") {
        const file = await createFile(projectId, path, "file", languageFromPath(path));
        addFile(file);
        openFile(file.id, file.path, file.language);
        onFileOpen?.();
      } else {
        const folder = await createFile(projectId, path, "folder", null, "");
        addFile(folder);
      }
      setNameDialog(null);
      setNameValue("");
    } catch (err) {
      setNameError(errText(err, "Could not create it. Please retry."));
    } finally {
      setBusy(false);
    }
  }, [nameDialog, nameValue, projectId, addFile, openFile, onFileOpen]);

  const openRename = useCallback((node: FileTreeNode) => {
    setRenameNode(node);
    setRenameValue(node.name);
    setRenameError(null);
    setBusy(false);
  }, []);

  const handleRename = useCallback(async () => {
    if (!renameNode) return;
    const name = renameValue.trim();
    const validationError = validateFileName(name);
    if (validationError) {
      setRenameError(validationError);
      return;
    }
    const newPath = renamePath(renameNode.path, name);
    if (newPath === renameNode.path) {
      setRenameNode(null);
      return;
    }
    setBusy(true);
    setRenameError(null);
    try {
      const id =
        renameNode.type === "folder"
          ? await resolveRealFolderId(renameNode)
          : renameNode.id;
      if (renameNode.type === "file") await flushDraft(id);
      const newLanguage =
        renameNode.type === "file" ? languageFromPath(newPath) : renameNode.language;
      await renameFile(id, newPath, newLanguage);
      await refresh();
      setRenameNode(null);
      setRenameValue("");
    } catch (err) {
      setRenameError(errText(err, "Could not rename it. Please retry."));
    } finally {
      setBusy(false);
    }
  }, [renameNode, renameValue, resolveRealFolderId, flushDraft, refresh]);

  const handleDelete = useCallback(async () => {
    if (!deleteNode) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      const id =
        deleteNode.type === "folder"
          ? await resolveRealFolderId(deleteNode)
          : deleteNode.id;
      await flushDraft(id);
      const deletedIds = await deleteFile(id);
      removeFiles(deletedIds);
      await refresh();
      setDeleteNode(null);
    } catch {
      setDeleteError("Could not delete it. Please retry.");
    } finally {
      setDeleteBusy(false);
    }
  }, [deleteNode, resolveRealFolderId, flushDraft, removeFiles, refresh]);

  /* ── duplicate / download / copy path ───────────── */

  const handleSetEntry = useCallback(
    async (node: FileTreeNode) => {
      try {
        await setEntryFile(projectId, node.path);
        await refresh();
        setNotice({ kind: "success", text: `${node.path} is now the entry point.` });
      } catch (err) {
        setNotice({
          kind: "error",
          text: errText(err, "Could not set the entry point."),
        });
      }
    },
    [projectId, refresh],
  );

  const handleDuplicate = useCallback(
    async (node: FileTreeNode) => {
      try {
        const copy = await duplicateFile(node.id);
        if (copy) {
          addFile(copy);
          setNotice({ kind: "success", text: `Created ${copy.path}` });
        }
      } catch (err) {
        setNotice({ kind: "error", text: errText(err, "Could not duplicate it.") });
      }
    },
    [addFile],
  );

  const handleDownload = useCallback(
    (node: FileTreeNode) => {
      const file = filesById.get(node.id);
      if (!file) return;
      const a = document.createElement("a");
      a.download = basename(file.path);
      if (file.content.startsWith("data:")) {
        a.href = file.content;
      } else {
        const url = URL.createObjectURL(new Blob([file.content], { type: "text/plain" }));
        a.href = url;
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      document.body.appendChild(a);
      a.click();
      a.remove();
    },
    [filesById],
  );

  const handleCopyPath = useCallback(async (node: FileTreeNode) => {
    try {
      await navigator.clipboard.writeText(node.path);
      setNotice({ kind: "success", text: `Copied ${node.path}` });
    } catch {
      setNotice({ kind: "error", text: node.path });
    }
  }, []);

  const openMoveDialog = useCallback((node: FileTreeNode) => {
    setMoveNode(node);
    setMoveTarget(parentFolderOf(node));
    setMoveBusy(false);
  }, []);

  const handleMoveConfirm = useCallback(async () => {
    if (!moveNode) return;
    setMoveBusy(true);
    const ok = await moveNodeTo(moveNode, moveTarget);
    setMoveBusy(false);
    if (ok) setMoveNode(null);
  }, [moveNode, moveTarget, moveNodeTo]);

  const renderNode = useCallback(
    (node: FileTreeNode) => (
      <TreeNode
        key={node.path}
        node={node}
        activeFileId={activeFileId}
        sizesById={sizesById}
        draggingPath={draggingPath}
        dropTargetFolder={dropTargetFolder}
        onSelect={handleSelect}
        collapsed={collapsed}
        toggleCollapse={toggleCollapse}
        onNewFileIn={(parent) => openNameDialog("file", parent)}
        onNewFolderIn={(parent) => openNameDialog("folder", parent)}
        onImportFilesIn={(parent) => pickFiles(parent, "files")}
        onImportFolderIn={(parent) => pickFiles(parent, "folder")}
        onMoveTo={openMoveDialog}
        entryFile={entryFile}
        onSetEntry={(n) => void handleSetEntry(n)}
        onDuplicate={(n) => void handleDuplicate(n)}
        onDownload={handleDownload}
        onCopyPath={(n) => void handleCopyPath(n)}
        onRename={openRename}
        onDelete={(n) => {
          setDeleteError(null);
          setDeleteNode(n);
        }}
        onNodeDragStart={handleNodeDragStart}
        onNodeDragOver={handleNodeDragOver}
        onNodeDragLeave={handleNodeDragLeave}
        onNodeDrop={handleNodeDrop}
        onNodeDragEnd={clearDrag}
      />
    ),
    [
      activeFileId,
      entryFile,
      sizesById,
      draggingPath,
      dropTargetFolder,
      handleSelect,
      collapsed,
      toggleCollapse,
      openNameDialog,
      pickFiles,
      openMoveDialog,
      handleDuplicate,
      handleSetEntry,
      handleDownload,
      handleCopyPath,
      openRename,
      handleNodeDragStart,
      handleNodeDragOver,
      handleNodeDragLeave,
      handleNodeDrop,
      clearDrag,
    ],
  );

  const headerButton =
    "flex h-6 w-6 items-center justify-center rounded text-muted-foreground/70 transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40";

  return (
    <div
      className="relative flex h-full flex-col bg-background md:border-r md:border-border"
      onDragEnter={handleContainerDragEnter}
      onDragOver={handleContainerDragOver}
      onDragLeave={handleContainerDragLeave}
      onDrop={(e) => void handleContainerDrop(e)}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        hidden
        aria-hidden="true"
        tabIndex={-1}
        onChange={(e) => handlePicked(e, "files")}
      />
      <input
        ref={(el) => {
          setFolderInputEl(el);
          el?.setAttribute("webkitdirectory", "");
        }}
        type="file"
        hidden
        aria-hidden="true"
        tabIndex={-1}
        onChange={(e) => handlePicked(e, "folder")}
      />

      <div className="flex items-center justify-between border-b border-border px-3 py-2">
        <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          Files
        </span>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => openNameDialog("file", "")}
            className={headerButton}
            title="New file"
            aria-label="New file"
          >
            <Icon icon="solar:document-add-linear" className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => openNameDialog("folder", "")}
            className={headerButton}
            title="New folder"
            aria-label="New folder"
          >
            <Icon icon="solar:add-folder-linear" className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => pickFiles("", "files")}
            disabled={importing}
            className={headerButton}
            title="Import files"
            aria-label="Import files"
          >
            {importing ? (
              <Icon icon="solar:loader-linear" className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Icon icon="solar:upload-linear" className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => pickFiles("", "folder")}
            disabled={importing}
            className={headerButton}
            title="Import folder"
            aria-label="Import folder"
          >
            <Icon icon="solar:folder-with-files-linear" className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {notice && (
        <div
          role={notice.kind === "error" ? "alert" : "status"}
          className={`flex items-start justify-between gap-2 border-b px-3 py-2 text-[11px] ${
            notice.kind === "error"
              ? "border-destructive/30 bg-destructive/10 text-destructive"
              : "border-border bg-surface text-muted-foreground"
          }`}
        >
          <span className="min-w-0 break-words">{notice.text}</span>
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => setNotice(null)}
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Icon icon="solar:close-linear" className="w-3 h-3" />
          </button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto py-1">
        {tree.length === 0 ? (
          <div className="flex flex-col items-center gap-2.5 px-4 pt-12 text-center">
            <div className="rounded-lg border border-border/50 bg-surface p-3">
              <Icon
                icon="solar:document-linear"
                className="w-5 h-5 text-muted-foreground/30"
              />
            </div>
            <p className="text-xs text-muted-foreground">No files yet</p>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => openNameDialog("file", "")}
                className="gap-1.5 h-7 text-xs"
              >
                <Icon icon="solar:add-linear" className="w-3 h-3" />
                Create file
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => pickFiles("", "files")}
                disabled={importing}
                className="gap-1.5 h-7 text-xs"
              >
                <Icon icon="solar:import-linear" className="w-3 h-3" />
                Import
              </Button>
            </div>
            <p className="text-[10px] text-muted-foreground/60">
              Drag &amp; drop files or folders here to import them.
            </p>
          </div>
        ) : (
          tree.map(renderNode)
        )}
      </div>

      {osDragOver && (
        <div className="pointer-events-none absolute inset-2 z-20 flex items-center justify-center rounded-lg border-2 border-dashed border-ring bg-background/85">
          <span className="text-sm font-medium text-foreground">Drop to import</span>
        </div>
      )}

      <PromptDialog
        open={nameDialog !== null}
        onOpenChange={(open) => {
          if (!open) closeNameDialog();
        }}
        title={nameDialog?.kind === "folder" ? "New Folder" : "New File"}
        description={`Create in ${nameDialog?.parent || "root"}.`}
        label={nameDialog?.kind === "folder" ? "Folder name" : "File name"}
        placeholder={nameDialog?.kind === "folder" ? "folder name" : "filename.ext"}
        value={nameValue}
        onValueChange={(v) => {
          setNameValue(v);
          setNameError(null);
        }}
        error={nameError}
        busy={busy}
        busyLabel="Creating…"
        submitLabel="Create"
        onSubmit={() => void handleCreateNamed()}
      />

      <PromptDialog
        open={renameNode !== null}
        onOpenChange={(open) => {
          if (!open) {
            setRenameNode(null);
            setRenameValue("");
            setRenameError(null);
          }
        }}
        title="Rename"
        description={
          renameNode ? `Enter a new name for "${renameNode.name}".` : undefined
        }
        label="New name"
        value={renameValue}
        onValueChange={(v) => {
          setRenameValue(v);
          setRenameError(null);
        }}
        error={renameError}
        busy={busy}
        busyLabel="Renaming…"
        submitLabel="Rename"
        onSubmit={() => void handleRename()}
      />

      <Dialog
        open={moveNode !== null}
        onOpenChange={(open) => !open && !moveBusy && setMoveNode(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Move {moveNode?.type === "folder" ? "Folder" : "File"}
            </DialogTitle>
            <DialogDescription>
              Choose a destination folder for &ldquo;{moveNode?.name}&rdquo;.
            </DialogDescription>
          </DialogHeader>
          <div
            className="max-h-56 overflow-y-auto rounded-lg border border-border p-1"
            role="radiogroup"
            aria-label="Destination folder"
          >
            {folderOptions.map((folder) => (
              <label
                key={folder || "__root__"}
                className={`flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-surface-hover ${
                  moveTarget === folder
                    ? "bg-accent text-accent-foreground font-medium"
                    : "text-muted-foreground"
                }`}
              >
                <input
                  type="radio"
                  name="move-target"
                  className="accent-foreground"
                  checked={moveTarget === folder}
                  onChange={() => setMoveTarget(folder)}
                />
                <Icon
                  icon="solar:folder-bold"
                  className="w-3.5 h-3.5 shrink-0 text-amber-400"
                />
                <span className="truncate">{folder || "(project root)"}</span>
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              disabled={moveBusy}
              onClick={() => setMoveNode(null)}
            >
              Cancel
            </Button>
            <Button onClick={() => void handleMoveConfirm()} disabled={moveBusy}>
              {moveBusy ? "Moving…" : "Move here"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={deleteNode !== null}
        onOpenChange={(open) => !open && !deleteBusy && setDeleteNode(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Delete {deleteNode?.type === "folder" ? "Folder" : "File"}
            </DialogTitle>
            <DialogDescription>
              Delete &ldquo;{deleteNode?.name}&rdquo;?
              {deleteNode?.type === "folder" && " Contents will also be deleted."}
            </DialogDescription>
          </DialogHeader>
          {deleteError && (
            <p role="alert" className="text-xs text-destructive">
              {deleteError}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              disabled={deleteBusy}
              onClick={() => {
                setDeleteNode(null);
                setDeleteError(null);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={deleteBusy}
              onClick={() => void handleDelete()}
            >
              {deleteBusy ? "Deleting…" : "Delete"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
