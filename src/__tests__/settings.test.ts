import { describe, it, expect } from "vitest";
import { normalizeSettings, DEFAULT_SETTINGS } from "@/lib/settings";

describe("normalizeSettings", () => {
  it("falls back to defaults for non-object input, honoring the fallback theme", () => {
    const out = normalizeSettings(null, "light");
    expect(out.uiTheme).toBe("light");
    expect(out.fontSize).toBe(DEFAULT_SETTINGS.fontSize);
    expect(normalizeSettings("junk", "dark").uiTheme).toBe("dark");
    expect(normalizeSettings(undefined, "light").uiTheme).toBe("light");
  });

  it("keeps valid values", () => {
    const out = normalizeSettings(
      {
        uiTheme: "light",
        fontSize: 18,
        tabSize: 4,
        autoSave: false,
        cursorStyle: "block",
      },
      "dark",
    );
    expect(out.uiTheme).toBe("light");
    expect(out.fontSize).toBe(18);
    expect(out.tabSize).toBe(4);
    expect(out.autoSave).toBe(false);
    expect(out.cursorStyle).toBe("block");
  });

  it("clamps out-of-range numbers", () => {
    const out = normalizeSettings(
      { fontSize: 999, tabSize: 0, autoSaveDelay: 1 },
      "dark",
    );
    expect(out.fontSize).toBe(32);
    expect(out.tabSize).toBe(1);
    expect(out.autoSaveDelay).toBe(250);
  });

  it("repairs wrong-typed and invalid enum values", () => {
    const out = normalizeSettings(
      {
        uiTheme: "purple",
        fontSize: "big",
        cursorStyle: "sparkle",
        cursorBlinking: 42,
        showLineNumbers: "yes",
        fontFamily: "",
      },
      "dark",
    );
    expect(out.uiTheme).toBe("dark");
    expect(out.fontSize).toBe(DEFAULT_SETTINGS.fontSize);
    expect(out.cursorStyle).toBe(DEFAULT_SETTINGS.cursorStyle);
    expect(out.cursorBlinking).toBe(DEFAULT_SETTINGS.cursorBlinking);
    expect(out.showLineNumbers).toBe(DEFAULT_SETTINGS.showLineNumbers);
    expect(out.fontFamily).toBe(DEFAULT_SETTINGS.fontFamily);
  });
});
