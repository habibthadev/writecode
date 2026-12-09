import { EditorView } from "@codemirror/view";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags } from "@lezer/highlight";
import type { Extension } from "@codemirror/state";

interface VesperPalette {
  background: string;
  foreground: string;
  activeLine: string;
  gutterFg: string;
  selection: string;
  cursor: string;
  matchingBracket: string;
  panelBg: string;
  border: string;
  scrollbarThumb: string;
  scrollbarThumbHover: string;
  syntax: {
    keyword: string;
    string: string;
    number: string;
    comment: string;
    variable: string;
    functionName: string;
    typeName: string;
    tag: string;
    attr: string;
    constant: string;
    operator: string;
    bracket: string;
  };
}

function vesperTheme(dark: boolean, p: VesperPalette): Extension[] {
  return [
    EditorView.theme(
      {
        "&": { backgroundColor: p.background, color: p.foreground },
        ".cm-content": { caretColor: p.cursor },
        ".cm-cursor, .cm-dropCursor": {
          borderLeftColor: p.cursor,
          borderLeftWidth: "2px",
        },
        "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection":
          {
            backgroundColor: p.selection,
          },
        ".cm-activeLine": { backgroundColor: p.activeLine },
        ".cm-activeLineGutter": { backgroundColor: p.activeLine },
        ".cm-gutters": {
          backgroundColor: p.background,
          color: p.gutterFg,
          border: "none",
          borderRight: `1px solid ${p.border}`,
        },
        ".cm-lineNumbers .cm-gutterElement": {
          padding: "0 12px 0 8px",
          fontSize: "11px",
        },
        ".cm-foldPlaceholder": {
          backgroundColor: "transparent",
          border: "none",
          color: p.gutterFg,
        },
        ".cm-tooltip": {
          backgroundColor: p.panelBg,
          border: `1px solid ${p.border}`,
          color: p.foreground,
        },
        ".cm-tooltip-autocomplete": {
          "& > ul > li": { padding: "4px 8px" },
          "& > ul > li[aria-selected]": { backgroundColor: p.selection },
        },
        ".cm-matchingBracket, .cm-nonmatchingBracket": {
          backgroundColor: p.matchingBracket,
          outline: "none",
        },
        ".cm-searchMatch": { backgroundColor: p.selection },
        "&.cm-focused": { outline: "none" },
        "::-webkit-scrollbar": { width: "6px", height: "6px" },
        "::-webkit-scrollbar-thumb": {
          background: p.scrollbarThumb,
          borderRadius: "3px",
        },
        "::-webkit-scrollbar-thumb:hover": { background: p.scrollbarThumbHover },
        "::-webkit-scrollbar-track": { background: "transparent" },
      },
      { dark },
    ),
    syntaxHighlighting(
      HighlightStyle.define([
        { tag: tags.keyword, color: p.syntax.keyword, fontWeight: "500" },
        { tag: tags.string, color: p.syntax.string },
        { tag: tags.number, color: p.syntax.number },
        { tag: tags.comment, color: p.syntax.comment, fontStyle: "italic" },
        { tag: tags.variableName, color: p.syntax.variable },
        { tag: tags.function(tags.variableName), color: p.syntax.functionName },
        { tag: tags.typeName, color: p.syntax.typeName },
        { tag: tags.tagName, color: p.syntax.tag },
        { tag: tags.attributeName, color: p.syntax.attr },
        { tag: tags.attributeValue, color: p.syntax.string },
        { tag: tags.constant(tags.variableName), color: p.syntax.constant },
        { tag: tags.operator, color: p.syntax.operator },
        { tag: tags.bracket, color: p.syntax.bracket },
        { tag: tags.meta, color: p.syntax.comment },
        { tag: tags.propertyName, color: p.syntax.functionName },
        { tag: tags.labelName, color: p.syntax.variable },
        { tag: tags.modifier, color: p.syntax.keyword },
        { tag: tags.regexp, color: p.syntax.string },
        { tag: tags.link, color: p.syntax.string, textDecoration: "underline" },
        { tag: tags.url, color: p.syntax.comment, textDecoration: "underline" },
      ]),
    ),
  ];
}

/** Vesper Dark — editor theme used when the UI is in dark mode. */
export const VESPER_DARK: Extension[] = vesperTheme(true, {
  background: "#101010",
  foreground: "#e0e0e0",
  activeLine: "#1a1a1a",
  gutterFg: "#555555",
  selection: "#2a2a2a",
  cursor: "#ff8c00",
  matchingBracket: "#333333",
  panelBg: "#1a1a1a",
  border: "#222222",
  scrollbarThumb: "#333333",
  scrollbarThumbHover: "#555555",
  syntax: {
    keyword: "#ff8c00",
    string: "#98c379",
    number: "#d19a66",
    comment: "#636d83",
    variable: "#e0e0e0",
    functionName: "#61afef",
    typeName: "#e5c07b",
    tag: "#e06c75",
    attr: "#56b6c2",
    constant: "#d19a66",
    operator: "#e0e0e0",
    bracket: "#e0e0e0",
  },
});

/** Vesper Light — editor theme used when the UI is in light mode. */
export const VESPER_LIGHT: Extension[] = vesperTheme(false, {
  background: "#f7f7f4",
  foreground: "#33332e",
  activeLine: "#efefe8",
  gutterFg: "#9a9a92",
  selection: "#e0e0d2",
  cursor: "#d97706",
  matchingBracket: "#e7e7da",
  panelBg: "#ffffff",
  border: "#e2e2d9",
  scrollbarThumb: "#c9c9bd",
  scrollbarThumbHover: "#a8a897",
  syntax: {
    keyword: "#c2410c",
    string: "#4d7c0f",
    number: "#b45309",
    comment: "#8a8f98",
    variable: "#33332e",
    functionName: "#2563eb",
    typeName: "#a16207",
    tag: "#dc2626",
    attr: "#0891b2",
    constant: "#9333ea",
    operator: "#33332e",
    bracket: "#33332e",
  },
});
