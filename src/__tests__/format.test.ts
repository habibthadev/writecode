import { describe, it, expect } from "vitest";
import { formatCode } from "@/lib/format";

describe("formatCode", () => {
  it("formats JavaScript with Prettier", async () => {
    const out = await formatCode("const x=1;console.log( x )", "javascript");
    expect(out).toBe("const x = 1;\nconsole.log(x);\n");
  });

  it("formats CSS via the postcss plugin", async () => {
    const out = await formatCode("body{color:red;margin:0}", "css");
    expect(out).toContain("body {");
    expect(out).toContain("color: red;");
    expect(out).toContain("margin: 0;");
  });

  it("formats HTML", async () => {
    const out = await formatCode("<div><p>hi</p></div>", "html");
    expect(out).toContain("<div>");
    expect(out).toContain("<p>hi</p>");
  });

  it("returns the original content for unparseable input", async () => {
    const bad = "const = ;";
    expect(await formatCode(bad, "javascript")).toBe(bad);
  });

  it("returns the original content for unknown languages", async () => {
    expect(await formatCode("  hi  ", null)).toBe("  hi  ");
    expect(await formatCode("", "javascript")).toBe("");
  });
});
