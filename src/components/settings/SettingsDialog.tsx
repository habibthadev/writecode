import { Icon } from "@iconify/react";
import { useSettingsStore } from "@/stores/settingsStore";
import type { CursorBlinking, CursorStyle, UiTheme } from "@/types";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";

const FONT_OPTIONS = [
  { value: "JetBrains Mono", label: "JetBrains Mono" },
  { value: "Fira Code", label: "Fira Code" },
  { value: "Source Code Pro", label: "Source Code Pro" },
  { value: "Cousine", label: "Cousine" },
  { value: "Ubuntu Mono", label: "Ubuntu Mono" },
  { value: "Menlo", label: "Menlo" },
  { value: "Monaco", label: "Monaco" },
];

const TAB_SIZE_OPTIONS = [
  { value: 2, label: "2 spaces" },
  { value: 4, label: "4 spaces" },
  { value: 8, label: "8 spaces" },
];

const CURSOR_STYLE_OPTIONS = [
  { value: "line", label: "Line" },
  { value: "block", label: "Block" },
  { value: "underline", label: "Underline" },
];

const CURSOR_BLINK_OPTIONS = [
  { value: "blink", label: "Blink" },
  { value: "smooth", label: "Smooth" },
  { value: "phase", label: "Phase" },
  { value: "solid", label: "Solid (off)" },
];

const AUTO_SAVE_DELAY_OPTIONS = [
  { value: 500, label: "0.5 seconds" },
  { value: 1000, label: "1 second" },
  { value: 2000, label: "2 seconds" },
  { value: 5000, label: "5 seconds" },
];

function SettingsSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground/50">
        {title}
      </h2>
      <div className="flex flex-col gap-3 rounded-xl border border-border/70 bg-surface-elevated p-4 sm:p-5">
        {children}
      </div>
    </section>
  );
}

function SettingRow({
  label,
  description,
  children,
}: {
  label: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="flex flex-col gap-0.5 min-w-0 shrink-0">
        <span className="text-sm font-medium text-foreground">{label}</span>
        {description && (
          <span className="text-xs text-muted-foreground truncate">{description}</span>
        )}
      </div>
      {children}
    </div>
  );
}

function ToggleSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`
        relative h-5 w-9 shrink-0 rounded-full transition-colors duration-150 cursor-pointer
        focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background
        ${checked ? "bg-foreground" : "bg-border"}
      `}
    >
      <span
        className={`
          absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-background shadow-sm
          transition-transform duration-150
          ${checked ? "translate-x-4" : "translate-x-0"}
        `}
      />
    </button>
  );
}

function RangeSlider({
  value,
  min,
  max,
  step,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="flex items-center gap-3">
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="
          w-24 sm:w-32 h-1.5 appearance-none cursor-pointer
          rounded-full bg-border
          accent-foreground
          [&::-webkit-slider-thumb]:appearance-none
          [&::-webkit-slider-thumb]:h-4
          [&::-webkit-slider-thumb]:w-4
          [&::-webkit-slider-thumb]:rounded-full
          [&::-webkit-slider-thumb]:bg-foreground
          [&::-webkit-slider-thumb]:shadow-sm
          [&::-webkit-slider-thumb]:cursor-pointer
          [&::-moz-range-thumb]:h-4
          [&::-moz-range-thumb]:w-4
          [&::-moz-range-thumb]:rounded-full
          [&::-moz-range-thumb]:bg-foreground
          [&::-moz-range-thumb]:border-none
          [&::-moz-range-thumb]:cursor-pointer
        "
      />
      <span className="min-w-[28px] text-right text-sm font-medium tabular-nums text-foreground">
        {value}
      </span>
    </div>
  );
}

function OptionSelect({
  label,
  description,
  value,
  options,
  onChange,
  widthClass = "w-[140px] sm:w-[160px]",
}: {
  label: string;
  description: string;
  value: string;
  options: { value: string | number; label: string }[];
  onChange: (v: string) => void;
  widthClass?: string;
}) {
  return (
    <SettingRow label={label} description={description}>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className={widthClass}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((opt) => (
            <SelectItem key={String(opt.value)} value={String(opt.value)}>
              {opt.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </SettingRow>
  );
}

interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function SettingsDialog({ open, onOpenChange }: SettingsDialogProps) {
  const s = useSettingsStore();

  const editingToggles: {
    label: string;
    description: string;
    checked: boolean;
    onChange: (v: boolean) => void;
  }[] = [
    {
      label: "Line Wrapping",
      description: "Wrap long lines to fit viewport",
      checked: s.lineWrapping,
      onChange: s.setLineWrapping,
    },
    {
      label: "Indent Guides",
      description: "Show vertical indentation guides",
      checked: s.indentGuides,
      onChange: s.setIndentGuides,
    },
    {
      label: "Format on Save",
      description: "Run Prettier when saving with Ctrl+S",
      checked: s.formatOnSave,
      onChange: s.setFormatOnSave,
    },
  ];

  const displayToggles: typeof editingToggles = [
    {
      label: "Line Numbers",
      description: "Show line numbers in the gutter",
      checked: s.showLineNumbers,
      onChange: s.setShowLineNumbers,
    },
    {
      label: "Highlight Active Line",
      description: "Highlight the current line",
      checked: s.highlightActiveLine,
      onChange: s.setHighlightActiveLine,
    },
    {
      label: "Bracket Matching",
      description: "Highlight matching brackets",
      checked: s.bracketMatching,
      onChange: s.setBracketMatching,
    },
    {
      label: "Code Folding",
      description: "Collapse code sections",
      checked: s.codeFolding,
      onChange: s.setCodeFolding,
    },
  ];

  const toggleRows = (toggles: typeof editingToggles) =>
    toggles.map((t) => (
      <SettingRow key={t.label} label={t.label} description={t.description}>
        <ToggleSwitch checked={t.checked} onChange={t.onChange} label={t.label} />
      </SettingRow>
    ));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92dvh] flex-col overflow-hidden p-0 sm:max-w-lg">
        <DialogHeader className="shrink-0 border-b border-border/60 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-foreground text-background shrink-0">
              <Icon icon="solar:settings-linear" className="w-3.5 h-3.5" />
            </div>
            <DialogTitle>Settings</DialogTitle>
          </div>
          <DialogDescription className="sr-only">
            Application settings: theme, editor and editing preferences.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-6 overflow-y-auto px-5 py-4">
          <SettingsSection title="Appearance">
            <SettingRow
              label="App Theme"
              description="Switch between light and dark mode"
            >
              <div className="flex items-center rounded-lg border border-border bg-background p-0.5">
                {(
                  [
                    { value: "light", label: "Light", icon: "solar:sun-linear" },
                    { value: "dark", label: "Dark", icon: "solar:moon-linear" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={s.uiTheme === opt.value}
                    onClick={() => s.setUiTheme(opt.value as UiTheme)}
                    className={`
                      flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium
                      transition-colors duration-100 cursor-pointer
                      focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring
                      ${
                        s.uiTheme === opt.value
                          ? "bg-foreground text-background shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      }
                    `}
                  >
                    <Icon icon={opt.icon} className="w-3.5 h-3.5" />
                    {opt.label}
                  </button>
                ))}
              </div>
            </SettingRow>
          </SettingsSection>

          <SettingsSection title="Typography">
            <OptionSelect
              label="Font Family"
              description="Monospace font for the editor"
              value={s.fontFamily}
              options={FONT_OPTIONS}
              onChange={s.setFontFamily}
            />
            <SettingRow label="Font Size" description="Editor text size in pixels">
              <RangeSlider
                value={s.fontSize}
                min={10}
                max={24}
                step={1}
                onChange={s.setFontSize}
              />
            </SettingRow>
          </SettingsSection>

          <SettingsSection title="Editing">
            <OptionSelect
              label="Tab Size"
              description="Spaces per indentation level"
              value={String(s.tabSize)}
              options={TAB_SIZE_OPTIONS}
              onChange={(v) => s.setTabSize(Number(v))}
              widthClass="w-[130px]"
            />
            {toggleRows(editingToggles)}
            <SettingRow
              label="Auto Save"
              description="Save automatically after you stop typing"
            >
              <ToggleSwitch
                checked={s.autoSave}
                onChange={s.setAutoSave}
                label="Auto Save"
              />
            </SettingRow>
            {s.autoSave && (
              <OptionSelect
                label="Auto-save Delay"
                description="Pause before saving edits"
                value={String(s.autoSaveDelay)}
                options={AUTO_SAVE_DELAY_OPTIONS}
                onChange={(v) => s.setAutoSaveDelay(Number(v))}
                widthClass="w-[130px]"
              />
            )}
          </SettingsSection>

          <SettingsSection title="Cursor">
            <OptionSelect
              label="Cursor Style"
              description="Shape of the editing cursor"
              value={s.cursorStyle}
              options={CURSOR_STYLE_OPTIONS}
              onChange={(v) => s.setCursorStyle(v as CursorStyle)}
              widthClass="w-[130px]"
            />
            <OptionSelect
              label="Cursor Blinking"
              description="Cursor animation style"
              value={s.cursorBlinking}
              options={CURSOR_BLINK_OPTIONS}
              onChange={(v) => s.setCursorBlinking(v as CursorBlinking)}
              widthClass="w-[130px]"
            />
          </SettingsSection>

          <SettingsSection title="Display">{toggleRows(displayToggles)}</SettingsSection>

          <section className="flex flex-col gap-3">
            <h2 className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground/50">
              About
            </h2>
            <div className="flex flex-col gap-3 rounded-xl border border-border/70 bg-surface-elevated p-4 sm:p-5 text-xs text-muted-foreground">
              <div className="flex items-center justify-between">
                <span>WriteCode</span>
                <span className="font-medium text-foreground">2.0.0</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Engine</span>
                <span className="font-medium text-foreground">CodeMirror 6</span>
              </div>
              <div className="flex items-center justify-between">
                <span>UI Framework</span>
                <span className="font-medium text-foreground">React + Tailwind v4</span>
              </div>
            </div>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
