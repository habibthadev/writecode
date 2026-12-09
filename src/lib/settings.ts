import type { AppSettings, CursorBlinking, CursorStyle, UiTheme } from "@/types";

export const DEFAULT_SETTINGS: AppSettings = {
  uiTheme: "dark",
  fontSize: 14,
  fontFamily: "JetBrains Mono",
  tabSize: 2,
  lineWrapping: false,
  cursorStyle: "line",
  cursorBlinking: "blink",
  showLineNumbers: true,
  highlightActiveLine: true,
  bracketMatching: true,
  autoSave: true,
  autoSaveDelay: 1000,
  formatOnSave: true,
  indentGuides: false,
  codeFolding: true,
};

const UI_THEMES: UiTheme[] = ["light", "dark"];
const CURSOR_STYLES: CursorStyle[] = ["line", "block", "underline"];
const CURSOR_BLINKS: CursorBlinking[] = ["blink", "smooth", "phase", "solid"];

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

function asBool(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function asEnum<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

/** Coerce arbitrary parsed JSON into a valid AppSettings, falling back per-field. */
export function normalizeSettings(input: unknown, fallbackTheme: UiTheme): AppSettings {
  const src: Record<string, unknown> =
    input !== null && typeof input === "object" ? (input as Record<string, unknown>) : {};
  const d = DEFAULT_SETTINGS;

  const fontFamily =
    typeof src.fontFamily === "string" &&
    src.fontFamily.trim().length > 0 &&
    src.fontFamily.length <= 100
      ? src.fontFamily.trim()
      : d.fontFamily;

  return {
    uiTheme: asEnum(src.uiTheme, UI_THEMES, fallbackTheme),
    fontSize: clampInt(src.fontSize, d.fontSize, 8, 32),
    fontFamily,
    tabSize: clampInt(src.tabSize, d.tabSize, 1, 8),
    lineWrapping: asBool(src.lineWrapping, d.lineWrapping),
    cursorStyle: asEnum(src.cursorStyle, CURSOR_STYLES, d.cursorStyle),
    cursorBlinking: asEnum(src.cursorBlinking, CURSOR_BLINKS, d.cursorBlinking),
    showLineNumbers: asBool(src.showLineNumbers, d.showLineNumbers),
    highlightActiveLine: asBool(src.highlightActiveLine, d.highlightActiveLine),
    bracketMatching: asBool(src.bracketMatching, d.bracketMatching),
    autoSave: asBool(src.autoSave, d.autoSave),
    autoSaveDelay: clampInt(src.autoSaveDelay, d.autoSaveDelay, 250, 10000),
    formatOnSave: asBool(src.formatOnSave, d.formatOnSave),
    indentGuides: asBool(src.indentGuides, d.indentGuides),
    codeFolding: asBool(src.codeFolding, d.codeFolding),
  };
}
