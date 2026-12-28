"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus } from "lucide-react";
import { saveExpenseCategory, saveFund } from "@/actions/finance";
import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import { Switch } from "@/app/components/animate-ui/components/radix/switch";
import { ErrorBox, errorText } from "@/app/admin/_components/form-bits";
import { formatMoney } from "@/lib/format";

type Item = { id: string; name: string; isActive: boolean; total: number };

/** Rename / activate / add for funds and expense categories (same shape). Read-only without `canEdit`. */
export function NameList({ kind, items, canEdit }: { kind: "fund" | "category"; items: Item[]; canEdit: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [newName, setNewName] = useState("");
  const save = kind === "fund" ? saveFund : saveExpenseCategory;

  function run(input: { id?: string; name: string; isActive: boolean }, after?: () => void) {
    setError(null);
    startTransition(async () => {
      try {
        await save(input);
        after?.();
        router.refresh();
      } catch (err) {
        setError(errorText(err, "That didn't save. Try again."));
      }
    });
  }

  return (
    <div className="space-y-2">
      {items.length === 0 && (
        <p className="py-2 text-sm text-muted-foreground">
          {kind === "fund" ? "No funds yet. Income can't be recorded without one." : "No categories yet. Expenses can't be recorded without one."}
        </p>
      )}
      {items.map((item) => {
        const draft = drafts[item.id] ?? item.name;
        const dirty = draft.trim() !== item.name && draft.trim().length > 0;
        return (
          <div key={item.id} className="flex items-center gap-3">
            {canEdit ? (
              <Input
                value={draft}
                onChange={(e) => setDrafts((d) => ({ ...d, [item.id]: e.target.value }))}
                className={item.isActive ? "" : "text-muted-foreground"}
                aria-label={`Name of ${item.name}`}
              />
            ) : (
              <p className={`flex-1 text-sm ${item.isActive ? "" : "text-muted-foreground"}`}>
                {item.name}
                {!item.isActive && " (not in use)"}
              </p>
            )}
            {dirty && (
              <Button
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={() => run({ ...item, name: draft }, () => setDrafts(({ [item.id]: _, ...rest }) => rest))}
              >
                Save
              </Button>
            )}
            <span className="hidden w-32 shrink-0 text-right font-mono text-sm tabular-nums text-muted-foreground sm:block">
              {formatMoney(item.total)}
            </span>
            {canEdit && (
              <Switch
                checked={item.isActive}
                disabled={pending}
                onCheckedChange={(isActive) => run({ id: item.id, name: item.name, isActive })}
                aria-label={`${item.name} in use`}
              />
            )}
          </div>
        );
      })}
      {canEdit && (
        <form
          className="flex items-center gap-2 border-t pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (newName.trim()) run({ name: newName, isActive: true }, () => setNewName(""));
          }}
        >
          <Input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder={kind === "fund" ? "Building fund" : "Transport"}
            aria-label={kind === "fund" ? "New fund name" : "New category name"}
          />
          <Button type="submit" size="sm" disabled={pending || !newName.trim()}>
            {pending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Plus className="mr-1.5 h-4 w-4" />}
            Add
          </Button>
        </form>
      )}
      <ErrorBox error={error} />
    </div>
  );
}
