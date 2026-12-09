import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { FieldGroup, Field, FieldLabel } from "@/components/ui/field";

interface PromptDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  label: string;
  placeholder?: string;
  value: string;
  onValueChange: (value: string) => void;
  error: string | null;
  busy: boolean;
  busyLabel: string;
  submitLabel: string;
  onSubmit: () => void;
}

/** Single-input modal used for create/rename prompts across the app. */
export function PromptDialog({
  open,
  onOpenChange,
  title,
  description,
  label,
  placeholder,
  value,
  onValueChange,
  error,
  busy,
  busyLabel,
  submitLabel,
  onSubmit,
}: PromptDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && !busy && onOpenChange(false)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <FieldGroup>
          <Field>
            <FieldLabel>{label}</FieldLabel>
            <Input
              autoFocus
              placeholder={placeholder}
              value={value}
              onChange={(e) => onValueChange(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && onSubmit()}
            />
          </Field>
        </FieldGroup>
        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={onSubmit} disabled={!value.trim() || busy}>
            {busy ? busyLabel : submitLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
