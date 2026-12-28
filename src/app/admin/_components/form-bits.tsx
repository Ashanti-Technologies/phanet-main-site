"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/app/components/ui/select";

// Radix Select can't hold "" as an item value, so "none" uses a sentinel.
const NONE = "__none";

export function OptionSelect({
  value,
  onChange,
  options,
  placeholder,
  none,
  disabled,
  ariaLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  placeholder: string;
  /** Label for an explicit "nothing selected" option. */
  none?: string;
  disabled?: boolean;
  /** Names the control when it has no Field around it (e.g. in a table row). */
  ariaLabel?: string;
}) {
  return (
    <Select
      value={value || (none ? NONE : undefined)}
      onValueChange={(v) => onChange(v === NONE ? "" : v)}
      disabled={disabled}
    >
      <SelectTrigger className="w-full" aria-label={ariaLabel}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {none && <SelectItem value={NONE}>{none}</SelectItem>}
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * The admin form field: a small label above one control. The label wraps the
 * control, so it names it for screen readers without an id on either side.
 * Put a single control inside; extra buttons belong outside the Field.
 */
export function Field({
  label,
  required,
  hint,
  className,
  children,
}: {
  label: string;
  required?: boolean;
  hint?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={`block space-y-1.5 ${className ?? ""}`}>
      <span className="block text-xs font-medium leading-none">
        {label}
        {required && (
          <span className="text-destructive" aria-hidden>
            {" "}
            *
          </span>
        )}
      </span>
      {children}
      {hint && <span className="block text-xs font-normal text-muted-foreground">{hint}</span>}
    </label>
  );
}

export function ErrorBox({ error }: { error: string | null | undefined }) {
  if (!error) return null;
  return (
    <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
      {error}
    </div>
  );
}

/** The admin empty state: one sentence on why it is empty and what fills it. */
export function EmptyBox({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-md border border-dashed p-8 text-center text-sm text-muted-foreground">
      {children}
    </div>
  );
}

/**
 * What to show when a server action throws: the first Zod issue, the action's
 * own message, or `fallback` when Next hid the message (it does in production).
 */
export function errorText(err: unknown, fallback: string): string {
  const message = err instanceof Error ? err.message : "";
  if (!message || message.includes("Server Components render")) return fallback;
  if (!message.startsWith("[")) return message;
  try {
    return (JSON.parse(message) as { message?: string }[])[0]?.message ?? fallback;
  } catch {
    return fallback;
  }
}
