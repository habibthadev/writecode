const FILE_ICON_COLORS: Record<string, string> = {
  html: "text-orange-500",
  css: "text-sky-500",
  javascript: "text-amber-400",
  json: "text-emerald-500",
  markdown: "text-violet-400",
};

export function getFileIcon(_language: string | null): string {
  return "solar:document-linear";
}

export function getFileIconClass(language: string | null): string {
  if (language && FILE_ICON_COLORS[language]) return FILE_ICON_COLORS[language]!;
  return "text-muted-foreground";
}
