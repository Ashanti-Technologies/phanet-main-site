"use client";

import { useEffect, useState } from "react";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/app/components/ui/combobox";

export type MemberOption = { id: string; fullName: string; phone?: string | null; hint?: string | null };

/** Async member search on the shared Base UI combobox. */
export function MemberPicker<T extends MemberOption>({
  value,
  onChange,
  search,
  placeholder = "Search by name or phone",
}: {
  value: T | null;
  onChange: (member: T | null) => void;
  /** Server action returning matches for a query of 2+ characters. */
  search: (q: string) => Promise<T[]>;
  placeholder?: string;
}) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<T[]>(value ? [value] : []);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2 || q === value?.fullName) return;
    let stale = false;
    const t = setTimeout(async () => {
      const res = await search(q);
      if (!stale) setHits(res);
    }, 250);
    return () => {
      stale = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- search is a stable server action
  }, [query, value?.fullName]);

  return (
    <Combobox<T>
      items={hits}
      value={value}
      filter={null}
      itemToStringLabel={(m) => m.fullName}
      isItemEqualToValue={(a, b) => a.id === b.id}
      onInputValueChange={setQuery}
      onValueChange={(m) => onChange(m ?? null)}
    >
      <ComboboxInput className="w-full" placeholder={placeholder} showClear={!!value} />
      <ComboboxContent>
        <ComboboxEmpty>
          {query.trim().length < 2 ? "Type at least 2 characters" : "No members found"}
        </ComboboxEmpty>
        <ComboboxList>
          {(m: T) => (
            <ComboboxItem key={m.id} value={m}>
              <span>{m.fullName}</span>
              {(m.hint ?? m.phone) && (
                <span className="text-xs text-muted-foreground">{m.hint ?? m.phone}</span>
              )}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
