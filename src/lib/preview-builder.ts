import { extname, normalizePath } from "./path-utils";
import type { ProjectFile } from "@/types";

/**
 * Builds a self-contained preview document from project files.
 *
 * - Stylesheets linked from the entry HTML are inlined as <style> blocks,
 *   with local @imports expanded recursively and url() assets rewritten.
 * - Classic scripts are inlined. Module scripts (type="module" or content
 *   using import/export) become data: URLs whose relative imports are
 *   rewritten to data: URLs of the target files, so nested module graphs
 *   resolve without blob-URL bookkeeping or an importmap.
 * - fetch()/XHR references to project files are rewritten to data: URLs,
 *   images/icons referenced by the HTML/CSS become data: URLs, and links
 *   to other HTML pages in the project become self-contained data: pages.
 *
 * The result is a pure string: no object URLs are created, so nothing leaks.
 */

const JS_EXTS = new Set([".js", ".mjs"]);
const ASSET_EXTS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".ico",
  ".bmp",
  ".avif",
  ".svg",
  ".mp4",
  ".webm",
  ".ogg",
  ".mp3",
  ".wav",
]);

const MIME_BY_EXT: Record<string, string> = {
  ".html": "text/html",
  ".htm": "text/html",
  ".css": "text/css",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".json": "application/json",
  ".md": "text/markdown",
  ".txt": "text/plain",
  ".xml": "application/xml",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".bmp": "image/bmp",
  ".avif": "image/avif",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".ogg": "audio/ogg",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
};

function isExternalRef(ref: string): boolean {
  return (
    ref.startsWith("http://") ||
    ref.startsWith("https://") ||
    ref.startsWith("//") ||
    ref.startsWith("data:") ||
    ref.startsWith("blob:") ||
    ref.startsWith("mailto:") ||
    ref.startsWith("tel:") ||
    ref.startsWith("#")
  );
}

/** Resolve `ref` relative to the directory of `fromPath`, clamped to the root. */
function resolveRef(fromPath: string, ref: string): string {
  let clean = ref.split(/[?#]/)[0] ?? "";
  try {
    clean = decodeURIComponent(clean);
  } catch {
    // keep the raw value when it is not valid percent-encoding
  }
  if (clean.startsWith("/")) return normalizePath(clean);
  const dir = fromPath.includes("/") ? fromPath.slice(0, fromPath.lastIndexOf("/")) : "";
  return normalizePath(dir ? `${dir}/${clean}` : clean);
}

function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

const MODULE_SYNTAX = /(^|\n)[ \t]*(import|export)[\s*{'"(]/;

function escapeCloseTag(content: string, tag: string): string {
  return content.replace(new RegExp(`</${tag}`, "gi"), `<\\/${tag}`);
}

interface Attr {
  name: string;
  value: string | null;
}

function parseAttrs(attrText: string): Attr[] {
  const attrs: Attr[] = [];
  const re = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(attrText)) !== null) {
    attrs.push({ name: m[1]!, value: m[2] ?? m[3] ?? m[4] ?? null });
  }
  return attrs;
}

function getAttr(attrs: Attr[], name: string): string | null {
  return attrs.find((a) => a.name.toLowerCase() === name)?.value ?? null;
}

function setAttr(attrs: Attr[], name: string, value: string): Attr[] {
  const existing = attrs.find((a) => a.name.toLowerCase() === name);
  if (existing) existing.value = value;
  else attrs.push({ name, value });
  return attrs;
}

function renderAttrs(attrs: Attr[]): string {
  if (attrs.length === 0) return "";
  return (
    " " +
    attrs
      .map((a) =>
        a.value === null ? a.name : `${a.name}="${a.value.replace(/"/g, "&quot;")}"`,
      )
      .join(" ")
  );
}

class PreviewBuilder {
  private filesByPath = new Map<string, ProjectFile>();
  private moduleUrlCache = new Map<string, string>();
  private pageUrlCache = new Map<string, string>();

  constructor(files: ProjectFile[]) {
    for (const file of files) {
      if (file.type === "file") this.filesByPath.set(normalizePath(file.path), file);
    }
  }

  private find(path: string): ProjectFile | undefined {
    return this.filesByPath.get(normalizePath(path));
  }

  /** Data URL for a file's content (passthrough when already a data URL). */
  private dataUrlFor(file: ProjectFile): string {
    if (file.content.startsWith("data:")) return file.content;
    const ext = extname(file.path).toLowerCase();
    const mime = MIME_BY_EXT[ext] ?? "application/octet-stream";
    const charset =
      mime.startsWith("text/") || mime === "application/json" ? ";charset=utf-8" : "";
    return `data:${mime}${charset};base64,${toBase64(file.content)}`;
  }

  /** Data URL for image/media assets referenced from HTML/CSS, if resolvable. */
  private assetUrlForRef(ref: string, fromPath: string): string | null {
    if (isExternalRef(ref)) return null;
    const target = resolveRef(fromPath, ref);
    if (!ASSET_EXTS.has(extname(target).toLowerCase())) return null;
    const file = this.find(target);
    return file ? this.dataUrlFor(file) : null;
  }

  /** JS source with imports/fetch/worker references rewritten recursively. */
  private moduleContentFor(path: string, stack: Set<string>): string | null {
    const normalized = normalizePath(path);
    if (stack.has(normalized)) return null; // import cycle — leave specifier as-is
    const file = this.filesByPath.get(normalized);
    if (!file) return null;

    stack.add(normalized);
    const rewritten = this.rewriteModuleImports(file.content, normalized, stack);
    stack.delete(normalized);
    return rewritten;
  }

  /** Fully resolved (imports rewritten) data: URL for a JS module file. */
  private moduleUrlFor(path: string, stack: Set<string>): string | null {
    const normalized = normalizePath(path);
    const cached = this.moduleUrlCache.get(normalized);
    if (cached) return cached;
    const rewritten = this.moduleContentFor(normalized, stack);
    if (rewritten === null) return null;
    const url = `data:text/javascript;base64,${toBase64(rewritten)}`;
    this.moduleUrlCache.set(normalized, url);
    return url;
  }

  /** Blob-creator expression that loads a project file as a Worker at runtime. */
  private workerBlobExpr(
    spec: string,
    fromPath: string,
    stack: Set<string>,
  ): string | null {
    if (isExternalRef(spec)) return null;
    const target = resolveRef(fromPath, spec);
    if (!JS_EXTS.has(extname(target).toLowerCase())) return null;
    const content = this.moduleContentFor(target, stack);
    if (content === null) return null;
    return `URL.createObjectURL(new Blob([Uint8Array.from(atob("${toBase64(content)}"), (c) => c.charCodeAt(0))], { type: "text/javascript" }))`;
  }

  private rewriteSpecifier(spec: string, fromPath: string, stack: Set<string>): string {
    if (isExternalRef(spec)) return spec;
    const target = resolveRef(fromPath, spec);
    if (!JS_EXTS.has(extname(target).toLowerCase())) return spec;
    return this.moduleUrlFor(target, stack) ?? spec;
  }

  /** Rewrite fetch()/XHR/Worker references to project files. */
  private rewriteFetchRefs(
    content: string,
    fromPath: string,
    stack: Set<string>,
  ): string {
    const toData = (spec: string): string => {
      if (isExternalRef(spec)) return spec;
      const file = this.find(resolveRef(fromPath, spec));
      return file ? this.dataUrlFor(file) : spec;
    };
    let out = content.replace(
      /(\bfetch\s*\(\s*)(["'])([^"']+)\2/g,
      (_m, prefix: string, quote: string, spec: string) =>
        `${prefix}${quote}${toData(spec)}${quote}`,
    );
    out = out.replace(
      /(\bopen\s*\(\s*["'](?:GET|POST|PUT|DELETE|HEAD|PATCH)["']\s*,\s*)(["'])([^"']+)\2/gi,
      (_m, prefix: string, quote: string, spec: string) =>
        `${prefix}${quote}${toData(spec)}${quote}`,
    );
    out = out.replace(
      /(\bnew\s+Worker\s*\(\s*)(["'])([^"']+)\2/g,
      (match, prefix: string, _quote: string, spec: string) => {
        const expr = this.workerBlobExpr(spec, fromPath, stack);
        return expr ? `${prefix}${expr}` : match;
      },
    );
    return out;
  }

  private rewriteModuleImports(
    content: string,
    fromPath: string,
    stack: Set<string>,
  ): string {
    // import/export ... from "spec"
    let out = content.replace(
      /(\bfrom\s*)(["'])([^"']+)\2/g,
      (_match, prefix: string, quote: string, spec: string) =>
        `${prefix}${quote}${this.rewriteSpecifier(spec, fromPath, stack)}${quote}`,
    );
    // import "spec"  /  import("spec")
    out = out.replace(
      /(\bimport\s*(?:\(\s*)?)(["'])([^"']+)\2/g,
      (_match, prefix: string, quote: string, spec: string) =>
        `${prefix}${quote}${this.rewriteSpecifier(spec, fromPath, stack)}${quote}`,
    );
    return this.rewriteFetchRefs(out, fromPath, stack);
  }

  /** Rewrite CSS url(...) asset references to data: URLs. */
  private rewriteCssUrls(css: string, fromPath: string): string {
    return css.replace(
      /url\((["']?)([^"')]+)\1\)/gi,
      (match, _quote: string, ref: string) => {
        const url = this.assetUrlForRef(ref.trim(), fromPath);
        return url ? `url("${url}")` : match;
      },
    );
  }

  /** Expand local @imports in CSS text (cycle-safe), then rewrite url()s. */
  private expandCss(css: string, basePath: string, stack: Set<string>): string {
    const expanded = css.replace(
      /@import\s+(?:url\(["']?([^"')]+)["']?\)|["']([^"']+)["'])([^;]*);?/gi,
      (
        match: string,
        url1: string | undefined,
        url2: string | undefined,
        media: string,
      ) => {
        const ref = (url1 ?? url2 ?? "").trim();
        if (!ref || isExternalRef(ref)) return match;
        const target = resolveRef(basePath, ref);
        if (!extname(target).toLowerCase().endsWith(".css") || stack.has(target))
          return match;
        const targetFile = this.find(target);
        if (!targetFile) return match;
        stack.add(target);
        const inner = this.expandCss(targetFile.content, target, stack);
        stack.delete(target);
        const mediaQuery = media.trim();
        return mediaQuery ? `@media ${mediaQuery} {\n${inner}\n}` : inner;
      },
    );
    return this.rewriteCssUrls(expanded, basePath);
  }

  private inlineCss(path: string): string {
    const normalized = normalizePath(path);
    const file = this.filesByPath.get(normalized);
    if (!file) return "";
    return this.expandCss(file.content, normalized, new Set([normalized]));
  }

  /** Self-contained data: URL page for another HTML file in the project. */
  private pageUrlFor(path: string, stack: Set<string>): string | null {
    const normalized = normalizePath(path);
    const cached = this.pageUrlCache.get(normalized);
    if (cached) return cached;
    if (stack.has(normalized)) return null;
    if (!this.find(normalized)) return null;
    stack.add(normalized);
    const page = injectConsoleCapture(this.buildInternal(normalized, stack));
    stack.delete(normalized);
    const url = `data:text/html;base64,${toBase64(page)}`;
    this.pageUrlCache.set(normalized, url);
    return url;
  }

  build(entryPath: string): string {
    return this.buildInternal(entryPath, new Set());
  }

  private buildInternal(entryPath: string, pageStack: Set<string>): string {
    const entry = this.find(entryPath);
    if (!entry) {
      throw new Error(`Entry file "${entryPath}" not found in project files`);
    }
    const fromPath = normalizePath(entry.path);
    const stack = new Set(pageStack);
    stack.add(fromPath);
    let html = entry.content;

    html = html.replace(/<link\b([^>]*)>/gi, (tag, attrText: string) => {
      const attrs = parseAttrs(attrText);
      const rel = (getAttr(attrs, "rel") ?? "").toLowerCase();
      const href = getAttr(attrs, "href");
      if (!href || isExternalRef(href)) return tag;
      if (rel.split(/\s+/).includes("stylesheet")) {
        const target = resolveRef(fromPath, href);
        if (extname(target).toLowerCase() === ".css" && this.find(target)) {
          const css = escapeCloseTag(this.inlineCss(target), "style");
          const media = getAttr(attrs, "media");
          return media
            ? `<style media="${media.replace(/"/g, "&quot;")}">${css}</style>`
            : `<style>${css}</style>`;
        }
        return tag;
      }
      if (rel.split(/\s+/).includes("icon")) {
        const url = this.assetUrlForRef(href, fromPath);
        if (url) return `<link${renderAttrs(setAttr(attrs, "href", url))}>`;
      }
      return tag;
    });

    // Images and media sources.
    html = html.replace(
      /<(img|source)\b([^>]*)>/gi,
      (tag, _name: string, attrText: string) => {
        const attrs = parseAttrs(attrText);
        const src = getAttr(attrs, "src");
        if (!src) return tag;
        const url = this.assetUrlForRef(src, fromPath);
        return url ? `<${_name}${renderAttrs(setAttr(attrs, "src", url))}>` : tag;
      },
    );

    // Links to other pages in the project become self-contained pages.
    html = html.replace(/<a\b([^>]*)>/gi, (tag, attrText: string) => {
      const attrs = parseAttrs(attrText);
      const href = getAttr(attrs, "href");
      if (!href || isExternalRef(href)) return tag;
      const target = resolveRef(fromPath, href);
      const ext = extname(target).toLowerCase();
      if (ext !== ".html" && ext !== ".htm") return tag;
      if (!this.find(target)) return tag;
      const url = this.pageUrlFor(target, stack);
      return url ? `<a${renderAttrs(setAttr(attrs, "href", url))}>` : tag;
    });

    // Existing <style> blocks: expand @imports and rewrite url() assets.
    html = html.replace(
      /<style\b([^>]*)>([\s\S]*?)<\/style\s*>/gi,
      (tag, attrText: string, inner: string) => {
        const expanded = this.expandCss(inner, fromPath, new Set([fromPath]));
        return expanded === inner ? tag : `<style${attrText}>${expanded}</style>`;
      },
    );

    html = html.replace(
      /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi,
      (tag, attrText: string, inner: string) => {
        const attrs = parseAttrs(attrText);
        const src = getAttr(attrs, "src");
        const type = (getAttr(attrs, "type") ?? "").toLowerCase();

        if (src) {
          if (isExternalRef(src)) return tag;
          const target = resolveRef(fromPath, src);
          if (!JS_EXTS.has(extname(target).toLowerCase())) return tag;
          const targetFile = this.find(target);
          if (!targetFile) return tag;

          const isModule = type === "module" || MODULE_SYNTAX.test(targetFile.content);
          if (isModule) {
            const url = this.moduleUrlFor(target, new Set());
            if (!url) return tag;
            const kept = attrs.filter((a) => {
              const n = a.name.toLowerCase();
              return n !== "src" && n !== "defer" && n !== "async" && n !== "type";
            });
            kept.push({ name: "type", value: "module" }, { name: "src", value: url });
            return `<script${renderAttrs(kept)}></script>`;
          }

          // defer/async only apply to external scripts — inlining would lose
          // the timing semantics, so keep those as (data:) external scripts.
          const hasTimingAttr = attrs.some((a) => {
            const n = a.name.toLowerCase();
            return n === "defer" || n === "async";
          });
          if (hasTimingAttr) {
            const rewritten = this.rewriteModuleImports(
              targetFile.content,
              target,
              new Set(),
            );
            const url = `data:text/javascript;base64,${toBase64(rewritten)}`;
            const kept = setAttr(attrs, "src", url);
            return `<script${renderAttrs(kept)}></script>`;
          }

          const kept = attrs.filter((a) => a.name.toLowerCase() !== "src");
          const body = escapeCloseTag(
            this.rewriteFetchRefs(targetFile.content, target, new Set()),
            "script",
          );
          return `<script${renderAttrs(kept)}>${body}</script>`;
        }

        if (type === "module") {
          return `<script${attrText}>${this.rewriteModuleImports(inner, fromPath, new Set())}</script>`;
        }
        return tag;
      },
    );

    return html;
  }
}

export function buildPreviewDocument(files: ProjectFile[], entryPath: string): string {
  return new PreviewBuilder(files).build(entryPath);
}

const CONSOLE_CAPTURE_JS = `(function(){var w=window,p=w.parent;var o={log:w.console.log,warn:w.console.warn,error:w.console.error,info:w.console.info,debug:w.console.debug};['log','warn','error','info','debug'].forEach(function(m){w.console[m]=function(){o[m].apply(w.console,arguments);try{p.postMessage({type:'__preview_console__',method:m,args:Array.prototype.map.call(arguments,function(a){try{return typeof a==='object'&&a!==null?JSON.stringify(a,null,2):String(a)}catch(e){return Object.prototype.toString.call(a)}})},'*')}catch(e){}};});function ser(r){try{return r instanceof Error?r.message:String(r)}catch(e){return 'Unknown error'}}w.addEventListener('error',function(e){p.postMessage({type:'__preview_console__',method:'error',args:[e.message||'Script error']},'*');});w.addEventListener('unhandledrejection',function(e){p.postMessage({type:'__preview_console__',method:'error',args:['Unhandled rejection: '+ser(e.reason)]},'*');});})();`;

/** Inject the console/error capture shim into a preview document. */
export function injectConsoleCapture(html: string): string {
  const tag = `<script>${CONSOLE_CAPTURE_JS}</script>`;
  const headEnd = html.search(/<\/head>/i);
  if (headEnd !== -1) return html.slice(0, headEnd) + tag + html.slice(headEnd);
  const bodyStart = html.search(/<body/i);
  if (bodyStart !== -1) return html.slice(0, bodyStart) + tag + html.slice(bodyStart);
  return tag + html;
}
