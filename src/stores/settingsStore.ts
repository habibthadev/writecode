import { create } from "zustand";
import type { AppSettings, CursorStyle, CursorBlinking, UiTheme } from "@/types";
import { DEFAULT_SETTINGS, normalizeSettings } from "@/lib/settings";

const STORAGE_KEY = "writecode-settings";

function systemTheme(): UiTheme {
  return typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function loadSettings(): AppSettings {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) return normalizeSettings(JSON.parse(stored), systemTheme());
  } catch {
    // corrupted/unavailable storage — fall through to defaults
  }
  return { ...DEFAULT_SETTINGS, uiTheme: systemTheme() };
}

function applyUiTheme(theme: UiTheme) {
  const root = document.documentElement;
  root.classList.remove("dark", "light");
  root.classList.add(theme);
  root.style.colorScheme = theme;
}

function pickSettings(s: AppSettings): AppSettings {
  return {
    uiTheme: s.uiTheme,
    fontSize: s.fontSize,
    fontFamily: s.fontFamily,
    tabSize: s.tabSize,
    lineWrapping: s.lineWrapping,
    cursorStyle: s.cursorStyle,
    cursorBlinking: s.cursorBlinking,
    showLineNumbers: s.showLineNumbers,
    highlightActiveLine: s.highlightActiveLine,
    bracketMatching: s.bracketMatching,
    autoSave: s.autoSave,
    autoSaveDelay: s.autoSaveDelay,
    formatOnSave: s.formatOnSave,
    indentGuides: s.indentGuides,
    codeFolding: s.codeFolding,
  };
}

interface SettingsStore extends AppSettings {
  setUiTheme: (theme: UiTheme) => void;
  setFontSize: (size: number) => void;
  setFontFamily: (family: string) => void;
  setTabSize: (size: number) => void;
  setLineWrapping: (wrap: boolean) => void;
  setCursorStyle: (style: CursorStyle) => void;
  setCursorBlinking: (blink: CursorBlinking) => void;
  setShowLineNumbers: (show: boolean) => void;
  setHighlightActiveLine: (highlight: boolean) => void;
  setBracketMatching: (match: boolean) => void;
  setAutoSave: (save: boolean) => void;
  setAutoSaveDelay: (delay: number) => void;
  setFormatOnSave: (format: boolean) => void;
  setIndentGuides: (guides: boolean) => void;
  setCodeFolding: (fold: boolean) => void;
}

export const useSettingsStore = create<SettingsStore>((set, get) => {
  const update = (patch: Partial<AppSettings>) => {
    set(patch);
    if (patch.uiTheme) applyUiTheme(patch.uiTheme);
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(pickSettings({ ...get(), ...patch })),
      );
    } catch {
      // storage unavailable (private mode/quota) — settings still apply in-memory
    }
  };

  return {
    ...loadSettings(),
    setUiTheme: (uiTheme) => update({ uiTheme }),
    setFontSize: (fontSize) => update({ fontSize }),
    setFontFamily: (fontFamily) => update({ fontFamily }),
    setTabSize: (tabSize) => update({ tabSize }),
    setLineWrapping: (lineWrapping) => update({ lineWrapping }),
    setCursorStyle: (cursorStyle) => update({ cursorStyle }),
    setCursorBlinking: (cursorBlinking) => update({ cursorBlinking }),
    setShowLineNumbers: (showLineNumbers) => update({ showLineNumbers }),
    setHighlightActiveLine: (highlightActiveLine) => update({ highlightActiveLine }),
    setBracketMatching: (bracketMatching) => update({ bracketMatching }),
    setAutoSave: (autoSave) => update({ autoSave }),
    setAutoSaveDelay: (autoSaveDelay) => update({ autoSaveDelay }),
    setFormatOnSave: (formatOnSave) => update({ formatOnSave }),
    setIndentGuides: (indentGuides) => update({ indentGuides }),
    setCodeFolding: (codeFolding) => update({ codeFolding }),
  };
});
