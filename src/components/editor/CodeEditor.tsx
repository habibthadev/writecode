import { useMemo, useEffect, useRef, forwardRef, useImperativeHandle } from "react";
import {
  EditorView,
  keymap,
  placeholder,
  lineNumbers,
  highlightActiveLine,
  drawSelection,
  Decoration,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type ViewUpdate,
} from "@codemirror/view";
import { EditorState, Compartment, Transaction } from "@codemirror/state";
import {
  defaultKeymap,
  indentWithTab,
  history,
  historyKeymap,
  undo,
  redo,
  toggleComment,
  deleteLine,
} from "@codemirror/commands";
import { search, searchKeymap } from "@codemirror/search";
import {
  syntaxHighlighting,
  defaultHighlightStyle,
  bracketMatching,
  foldGutter,
  foldKeymap,
} from "@codemirror/language";
import { html } from "@codemirror/lang-html";
import { css } from "@codemirror/lang-css";
import { javascript } from "@codemirror/lang-javascript";
import { json } from "@codemirror/lang-json";
import { markdown } from "@codemirror/lang-markdown";
import { autocompletion, closeBrackets } from "@codemirror/autocomplete";
import { VESPER_DARK, VESPER_LIGHT } from "@/themes/vesper";
import { useSettingsStore } from "@/stores/settingsStore";
import type { ProjectFile, CursorStyle, CursorBlinking } from "@/types";

export interface CodeEditorHandle {
  replaceAll: (text: string) => void;
  undo: () => void;
  redo: () => void;
  insertText: (text: string) => void;
  focus: () => void;
  hasFocus: () => boolean;
}

export interface CursorPosition {
  line: number;
  col: number;
  lines: number;
}

interface CodeEditorProps {
  value: string;
  language: ProjectFile["language"];
  fontSize: number;
  fontFamily: string;
  tabSize: number;
  lineWrapping: boolean;
  cursorStyle: CursorStyle;
  cursorBlinking: CursorBlinking;
  showLineNumbers: boolean;
  highlightActiveLineEnabled: boolean;
  bracketMatchingEnabled: boolean;
  indentGuidesEnabled: boolean;
  codeFolding: boolean;
  onChange: (value: string) => void;
  onCursorChange?: (pos: CursorPosition) => void;
  onSave?: () => void;
  onFocusChange?: (focused: boolean) => void;
}

const themeComp = new Compartment();
const fontSizeComp = new Compartment();
const fontFamilyComp = new Compartment();
const tabSizeComp = new Compartment();
const lineWrappingComp = new Compartment();
const cursorStyleComp = new Compartment();
const cursorBlinkComp = new Compartment();
const lineNumbersComp = new Compartment();
const highlightActiveLineComp = new Compartment();
const bracketMatchingComp = new Compartment();
const indentGuidesComp = new Compartment();
const foldGutterComp = new Compartment();

const BLINK_RATES: Record<CursorBlinking, number> = {
  blink: 1200,
  smooth: 2000,
  phase: 1200,
  solid: 0,
};

function fontStack(family: string): string {
  return `"${family}", "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
}

function fontSizeTheme(fontSize: number) {
  return EditorView.theme({
    "&": { fontSize: `${fontSize}px` },
    ".cm-content": { fontSize: `${fontSize}px` },
  });
}

function fontFamilyTheme(fontFamily: string) {
  const stack = fontStack(fontFamily);
  return EditorView.theme({
    "&": { fontFamily: stack },
    ".cm-content": { fontFamily: stack },
    ".cm-gutters": { fontFamily: stack },
    ".cm-tooltip": { fontFamily: stack },
  });
}

function cursorStyleTheme(style: CursorStyle) {
  return EditorView.theme({
    ".cm-cursor, .cm-dropCursor": {
      borderLeftColor: "var(--cursor-color, currentColor)",
      borderLeftWidth: style === "line" ? "1.5px" : "0 !important",
    },
    ".cm-cursor-secondary": {
      borderLeftColor: "var(--cursor-color, currentColor)",
      borderLeftWidth: "0.5px",
    },
    ...(style === "block"
      ? {
          ".cm-cursor": {
            width: "1ch",
            backgroundColor: "var(--cursor-color, currentColor)",
            opacity: "0.3",
          },
        }
      : {}),
    ...(style === "underline"
      ? {
          ".cm-cursor": {
            borderBottom: "1.5px solid var(--cursor-color, currentColor)",
          },
        }
      : {}),
  });
}

/* ─── indent guides ───────────────────────────────────
   Replaces the last space of each indent level with a dotted-border
   widget so guides align to character cells. */
class IndentGuideWidget extends WidgetType {
  constructor(private level: number) {
    super();
  }
  override eq(other: IndentGuideWidget): boolean {
    return other.level === this.level;
  }
  override toDOM(): HTMLElement {
    const span = document.createElement("span");
    span.className = "cm-indent-guide";
    span.textContent = " ";
    return span;
  }
  override ignoreEvent(): boolean {
    return true;
  }
}

function indentGuideExtension(tabSize: number) {
  const plugin = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = this.build(view);
      }
      update(update: ViewUpdate) {
        if (update.docChanged || update.viewportChanged) {
          this.decorations = this.build(update.view);
        }
      }
      build(view: EditorView): DecorationSet {
        const decs = [];
        const state = view.state;
        for (const range of view.visibleRanges) {
          let pos = range.from;
          while (pos <= range.to) {
            const line = state.doc.lineAt(pos);
            const text = line.text;
            let col = 0;
            for (let i = 0; i < text.length; i++) {
              const ch = text[i]!;
              if (ch === " ") col += 1;
              else if (ch === "\t") col += tabSize - (col % tabSize);
              else break;
              if (col % tabSize === 0) {
                decs.push(
                  Decoration.replace({
                    widget: new IndentGuideWidget(col / tabSize),
                  }).range(line.from + i, line.from + i + 1),
                );
              }
            }
            pos = line.to + 1;
          }
        }
        return Decoration.set(decs, true);
      }
    },
    { decorations: (v) => v.decorations },
  );
  return [
    plugin,
    EditorView.theme({
      ".cm-indent-guide": {
        borderLeft: "1px dotted var(--indent-guide, rgba(140,140,140,0.35))",
      },
    }),
  ];
}

/* ─── editor ────────────────────────────────────────── */

export const CodeEditor = forwardRef<CodeEditorHandle, CodeEditorProps>(
  function CodeEditor(props, ref) {
    const {
      value,
      language,
      fontSize,
      fontFamily,
      tabSize,
      lineWrapping,
      cursorStyle,
      cursorBlinking,
      showLineNumbers,
      highlightActiveLineEnabled,
      bracketMatchingEnabled,
      indentGuidesEnabled,
      codeFolding,
      onChange,
      onCursorChange,
      onSave,
      onFocusChange,
    } = props;

    const containerRef = useRef<HTMLDivElement>(null);
    const viewRef = useRef<EditorView | null>(null);
    const onChangeRef = useRef(onChange);
    const onCursorChangeRef = useRef(onCursorChange);
    const onSaveRef = useRef(onSave);
    const onFocusChangeRef = useRef(onFocusChange);
    onChangeRef.current = onChange;
    onCursorChangeRef.current = onCursorChange;
    onSaveRef.current = onSave;
    onFocusChangeRef.current = onFocusChange;
    const suppressedValueRef = useRef<string | null>(null);

    useImperativeHandle(ref, () => ({
      replaceAll: (text: string) => {
        const view = viewRef.current;
        if (!view) return;
        const head = view.state.selection.main.head;
        view.dispatch({
          changes: { from: 0, to: view.state.doc.length, insert: text },
          selection: { anchor: Math.min(head, text.length) },
        });
      },
      undo: () => {
        const view = viewRef.current;
        if (view) undo(view);
      },
      redo: () => {
        const view = viewRef.current;
        if (view) redo(view);
      },
      insertText: (text: string) => {
        const view = viewRef.current;
        if (!view) return;
        view.dispatch(view.state.replaceSelection(text));
        view.focus();
      },
      focus: () => viewRef.current?.focus(),
      hasFocus: () => viewRef.current?.hasFocus ?? false,
    }));

    const langExtension = useMemo(() => {
      switch (language) {
        case "html":
          return html();
        case "css":
          return css();
        case "javascript":
          return javascript();
        case "json":
          return json();
        case "markdown":
          return markdown();
        default:
          return [];
      }
    }, [language]);

    const uiTheme = useSettingsStore((s) => s.uiTheme);
    const themeExtension = useMemo(
      () => (uiTheme === "light" ? VESPER_LIGHT : VESPER_DARK),
      [uiTheme],
    );
    const cursorTheme = useMemo(() => cursorStyleTheme(cursorStyle), [cursorStyle]);

    // The editor view is created once (the parent remounts this component per
    // file via `key`). Later prop changes are applied through compartments.
    useEffect(() => {
      if (!containerRef.current) return;

      const updateListener = EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          const doc = update.state.doc.toString();
          if (suppressedValueRef.current === doc) {
            suppressedValueRef.current = null;
          } else {
            onChangeRef.current(doc);
          }
        }
        if (update.docChanged || update.selectionSet) {
          const head = update.state.selection.main.head;
          const lineObj = update.state.doc.lineAt(head);
          onCursorChangeRef.current?.({
            line: lineObj.number,
            col: head - lineObj.from + 1,
            lines: update.state.doc.lines,
          });
        }
        if (update.focusChanged) {
          onFocusChangeRef.current?.(update.view.hasFocus);
        }
      });

      const customKeys = keymap.of([
        { key: "Mod-s", run: () => (onSaveRef.current?.(), true), preventDefault: true },
        { key: "Mod-/", run: toggleComment },
        { key: "Mod-d", run: deleteLine, preventDefault: true },
      ]);

      const state = EditorState.create({
        doc: value,
        extensions: [
          keymap.of([
            ...defaultKeymap,
            ...historyKeymap,
            ...searchKeymap,
            ...foldKeymap,
            indentWithTab,
          ]),
          customKeys,
          history(),
          search({ top: true }),
          langExtension,
          themeComp.of(themeExtension),
          fontSizeComp.of(fontSizeTheme(fontSize)),
          fontFamilyComp.of(fontFamilyTheme(fontFamily)),
          tabSizeComp.of(EditorState.tabSize.of(tabSize)),
          lineWrappingComp.of(lineWrapping ? EditorView.lineWrapping : []),
          cursorStyleComp.of(cursorTheme),
          cursorBlinkComp.of(
            drawSelection({ cursorBlinkRate: BLINK_RATES[cursorBlinking] }),
          ),
          syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
          autocompletion(),
          closeBrackets(),
          lineNumbersComp.of(showLineNumbers ? lineNumbers() : []),
          bracketMatchingComp.of(bracketMatchingEnabled ? bracketMatching() : []),
          highlightActiveLineComp.of(
            highlightActiveLineEnabled ? highlightActiveLine() : [],
          ),
          indentGuidesComp.of(indentGuidesEnabled ? indentGuideExtension(tabSize) : []),
          foldGutterComp.of(codeFolding ? foldGutter() : []),
          placeholder("Start coding\u2026"),
          EditorView.contentAttributes.of({
            "aria-label": "Code editor",
            spellcheck: "false",
          }),
          updateListener,
        ],
      });

      const view = new EditorView({ state, parent: containerRef.current });
      viewRef.current = view;

      return () => {
        view.destroy();
        viewRef.current = null;
      };
      // Initial prop values only; updates flow through compartments below.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Apply all settings changes in a single dispatch.
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      view.dispatch({
        effects: [
          themeComp.reconfigure(themeExtension),
          fontSizeComp.reconfigure(fontSizeTheme(fontSize)),
          fontFamilyComp.reconfigure(fontFamilyTheme(fontFamily)),
          tabSizeComp.reconfigure(EditorState.tabSize.of(tabSize)),
          lineWrappingComp.reconfigure(lineWrapping ? EditorView.lineWrapping : []),
          cursorStyleComp.reconfigure(cursorTheme),
          cursorBlinkComp.reconfigure(
            drawSelection({ cursorBlinkRate: BLINK_RATES[cursorBlinking] }),
          ),
          lineNumbersComp.reconfigure(showLineNumbers ? lineNumbers() : []),
          highlightActiveLineComp.reconfigure(
            highlightActiveLineEnabled ? highlightActiveLine() : [],
          ),
          bracketMatchingComp.reconfigure(
            bracketMatchingEnabled ? bracketMatching() : [],
          ),
          indentGuidesComp.reconfigure(
            indentGuidesEnabled ? indentGuideExtension(tabSize) : [],
          ),
          foldGutterComp.reconfigure(codeFolding ? foldGutter() : []),
        ],
      });
    }, [
      themeExtension,
      fontSize,
      fontFamily,
      tabSize,
      lineWrapping,
      cursorTheme,
      cursorBlinking,
      showLineNumbers,
      highlightActiveLineEnabled,
      bracketMatchingEnabled,
      indentGuidesEnabled,
      codeFolding,
    ]);

    // Sync external value changes (restored drafts, reloads) without
    // firing onChange or polluting undo history.
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      const current = view.state.doc.toString();
      if (current !== value) {
        suppressedValueRef.current = value;
        view.dispatch({
          changes: { from: 0, to: current.length, insert: value },
          annotations: Transaction.addToHistory.of(false),
        });
      }
    }, [value]);

    return (
      <div
        ref={containerRef}
        className="h-full [&_.cm-editor]:h-full [&_.cm-editor]:w-full [&_.cm-scroller]:font-mono [&_.cm-line]:leading-relaxed"
      />
    );
  },
);
