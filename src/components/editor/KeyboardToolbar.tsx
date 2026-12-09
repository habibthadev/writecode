import { Icon } from "@iconify/react";

const keyBtn =
  "inline-flex items-center justify-center rounded-md border border-border/50 bg-surface-elevated text-[12px] font-semibold leading-none text-center text-foreground shadow-[0_1px_1px_rgba(0,0,0,0.04)] active:bg-surface-hover active:scale-95 transition-all duration-75 select-none cursor-pointer";
const actBtn =
  "inline-flex items-center justify-center rounded-md border border-border/40 bg-surface text-[11px] font-semibold leading-none text-center text-foreground shadow-[0_1px_1px_rgba(0,0,0,0.04)] hover:bg-surface-hover active:scale-95 transition-all duration-75 select-none cursor-pointer";

/** A key definition: [label, textToInsert], or null for a separator. */
type KeyDef = readonly [label: string, insert: string] | null;

const ROW_ONE: KeyDef[] = [
  ["Tab", "\t"],
  ["Spc", " "],
  ["↵", "\n"],
  null,
  ["(", "("],
  [")", ")"],
  ["{", "{"],
  ["}", "}"],
  ["[", "["],
  ["]", "]"],
  ["<", "<"],
  [">", ">"],
  null,
  [",", ","],
  [".", "."],
  [";", ";"],
  [":", ":"],
  ["'", "'"],
  ['"', '"'],
  ["`", "`"],
  ["~", "~"],
];

const ROW_TWO_SYMBOLS: KeyDef[] = [
  ["=", "="],
  ["+", "+"],
  ["-", "-"],
  ["*", "*"],
  ["/", "/"],
  ["\\", "\\"],
  ["!", "!"],
  ["?", "?"],
  ["^", "^"],
  ["|", "|"],
  null,
  ["#", "#"],
  ["@", "@"],
  ["$", "$"],
  ["%", "%"],
  ["&", "&"],
  ["_", "_"],
];

function KeyRow({
  defs,
  onInsertText,
}: {
  defs: KeyDef[];
  onInsertText: (t: string) => void;
}) {
  return (
    <>
      {defs.map((def, i) =>
        def === null ? (
          <span key={i} className="mx-1.5 h-5 w-px shrink-0 bg-border/20" />
        ) : (
          <button
            key={i}
            type="button"
            onClick={() => onInsertText(def[1])}
            className={`${keyBtn} h-8 min-w-[30px] px-2.5`}
          >
            {def[0]}
          </button>
        ),
      )}
    </>
  );
}

interface Props {
  onInsertText: (text: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  onShortcutsOpen: () => void;
}

export function KeyboardToolbar({
  onInsertText,
  onUndo,
  onRedo,
  onShortcutsOpen,
}: Props) {
  return (
    <div className="border-t border-border bg-surface animate-fade-in">
      <div className="flex items-center gap-1.5 overflow-x-auto px-2.5 py-1.5 scrollbar-none">
        <KeyRow defs={ROW_ONE} onInsertText={onInsertText} />
      </div>
      <div className="flex items-center gap-1.5 overflow-x-auto border-t border-border/20 px-2.5 py-1.5 scrollbar-none">
        <button type="button" onClick={onUndo} className={`${actBtn} h-8 gap-1.5 px-3`}>
          <Icon icon="solar:undo-left-linear" className="h-3.5 w-3.5" />
          Undo
        </button>
        <button type="button" onClick={onRedo} className={`${actBtn} h-8 gap-1.5 px-3`}>
          <Icon icon="solar:undo-right-linear" className="h-3.5 w-3.5" />
          Redo
        </button>
        <span className="mx-1.5 h-5 w-px shrink-0 bg-border/20" />
        <KeyRow defs={ROW_TWO_SYMBOLS} onInsertText={onInsertText} />
        <span className="mx-1.5 h-5 w-px shrink-0 bg-border/20" />
        <button
          type="button"
          onClick={() => onInsertText("    ")}
          className={`${actBtn} h-8 px-3`}
        >
          Spc×4
        </button>
        <button
          type="button"
          onClick={onShortcutsOpen}
          aria-label="Keyboard shortcuts"
          className={`${actBtn} h-8 w-8 items-center justify-center p-0`}
        >
          <Icon icon="solar:keyboard-linear" className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
