# WriteCode

A fast, private, in-browser code editor for HTML/CSS/JS with a live preview.
No account and no server: projects are stored locally in your browser
(IndexedDB) and never leave your device unless you export them.

## Features

- **Projects** — create, duplicate, delete, import/export (JSON)
- **File explorer** — create/rename/delete files and folders (right-click or
  the toolbar), with cascading renames/deletes
- **Editor** — CodeMirror 6 with syntax highlighting for HTML, CSS,
  JavaScript, JSON and Markdown; 8 color themes, find & replace, go-to-line,
  code folding, indent guides, and full undo/redo history
- **Live preview** — linked CSS/JS is inlined, module imports are resolved,
  and the preview runs sandboxed with a built-in console/elements/source
  devtools panel. The preview updates as you type (debounced).
- **Settings** — UI theme, editor theme, fonts, tab size, cursor style,
  line numbers, wrapping, and auto-save (with configurable delay). Edits are
  also crash-recovered: unsaved drafts are restored after a reload.
- **Mobile-friendly** — touch keyboard toolbar appears on touch devices;
  editor state is preserved when switching between Files/Editor/Preview.

## Keyboard shortcuts

`Ctrl/⌘+S` save · `Ctrl/⌘+F` find · `Ctrl/⌘+H` replace · `Ctrl/⌘+G` go to
line · `Ctrl/⌘+/` toggle comment · `Ctrl/⌘+D` delete line · `Alt+↑/↓` move
line · `Ctrl/⌘+Z` / `Ctrl/⌘+Shift+Z` undo/redo.

## Development

```bash
pnpm install
pnpm dev        # start the dev server
pnpm build      # production build (typecheck + bundle)
pnpm preview    # preview the production build
pnpm test       # unit/integration tests (Vitest)
pnpm run lint   # ESLint
pnpm run typecheck
pnpm run format:fix
```

## Stack

React 18 · TypeScript · Vite 6 · Tailwind CSS v4 · CodeMirror 6 · Dexie
(IndexedDB) · Zustand · Radix UI · React Router.

## Deployment

The app is a static SPA (`dist/` output) and ships with a `vercel.json` for
SPA routing. Any static host works — just make sure unknown paths fall back
to `index.html`.
