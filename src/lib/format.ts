import type * as Prettier from "prettier";
import type { ProjectFile } from "@/types";

type Parser = "html" | "css" | "babel" | "json" | "markdown";

const PARSER_BY_LANGUAGE: Record<string, Parser> = {
  html: "html",
  css: "css",
  javascript: "babel",
  json: "json",
  markdown: "markdown",
};

/**
 * Format code with Prettier. Prettier (and its parsers) are loaded lazily on
 * first use so they never weigh down the initial bundle. Returns the
 * original content untouched for unknown languages or unparseable input.
 */
export async function formatCode(
  content: string,
  language: ProjectFile["language"],
): Promise<string> {
  if (!content.trim() || !language) return content;
  const parser = PARSER_BY_LANGUAGE[language];
  if (!parser) return content;

  try {
    const [prettier, plugins] = await Promise.all([
      import("prettier/standalone"),
      loadPlugins(parser),
    ]);
    return await prettier.format(content, {
      parser,
      plugins,
      semi: true,
      singleQuote: false,
      trailingComma: "all",
      printWidth: 90,
      tabWidth: 2,
      useTabs: false,
    });
  } catch {
    return content;
  }
}

async function loadPlugins(parser: Parser): Promise<Prettier.Plugin[]> {
  const grab = async (loader: () => Promise<{ default: unknown }>) =>
    (await loader()).default as Prettier.Plugin;

  switch (parser) {
    case "babel":
    case "json":
      // The estree plugin provides the JS AST printer standalone requires.
      return [
        await grab(() => import("prettier/plugins/babel")),
        await grab(() => import("prettier/plugins/estree")),
      ];
    case "html":
      return [await grab(() => import("prettier/plugins/html"))];
    case "css":
      // The postcss plugin provides the css/less/scss parsers.
      return [await grab(() => import("prettier/plugins/postcss"))];
    case "markdown":
      return [await grab(() => import("prettier/plugins/markdown"))];
  }
}
