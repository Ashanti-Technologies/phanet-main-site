"use client";

import { useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { DateRange } from "react-day-picker";
import { format } from "date-fns";
import { AnimateIcon } from "@animate-ui/react/icons";
import { CalendarIcon } from "@/app/components/animate-ui/icons/calendar";
import { ChevronDownIcon } from "@/app/components/animate-ui/icons/chevron-down";
import { Calendar } from "@/app/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/app/components/ui/popover";
import { Button } from "@/app/components/ui/button";
import { cn } from "@/lib/utils";

type Preset = {
  label: string;
  days: number;
};

const PRESETS: Preset[] = [
  { label: "Last 7 days", days: 7 },
  { label: "Last 30 days", days: 30 },
  { label: "Last 90 days", days: 90 },
  { label: "Last 12 months", days: 365 },
];

function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function presetMatches(from: Date, to: Date, days: number): boolean {
  const expectedFrom = new Date();
  expectedFrom.setHours(0, 0, 0, 0);
  expectedFrom.setDate(expectedFrom.getDate() - days);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return (
    Math.abs(from.getTime() - expectedFrom.getTime()) < 86_400_000 &&
    Math.abs(to.getTime() - today.getTime()) < 86_400_000
  );
}

export function DateRangePicker() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  const fromParam = searchParams.get("from");
  const toParam = searchParams.get("to");
  const range: DateRange | undefined =
    fromParam && toParam
      ? { from: new Date(fromParam), to: new Date(toParam) }
      : undefined;

  // Resolve label
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const defaultFrom = new Date(today);
  defaultFrom.setDate(today.getDate() - 30);

  const activeFrom = range?.from ?? defaultFrom;
  const activeTo = range?.to ?? today;

  const matchingPreset = PRESETS.find((p) =>
    presetMatches(activeFrom, activeTo, p.days),
  );

  const label = matchingPreset
    ? matchingPreset.label
    : `${format(activeFrom, "MMM d")} – ${format(activeTo, "MMM d, yyyy")}`;

  function applyRange(from: Date, to: Date) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("from", isoDay(from));
    params.set("to", isoDay(to));
    params.delete("page"); // a table on page 3 of the old range has no page 3 here
    startTransition(() => {
      router.push(`?${params.toString()}`);
    });
  }

  function applyPreset(p: Preset) {
    const to = new Date();
    to.setHours(0, 0, 0, 0);
    const from = new Date(to);
    from.setDate(to.getDate() - p.days);
    applyRange(from, to);
    setOpen(false);
  }

  function handleRangeChange(r: DateRange | undefined) {
    if (r?.from && r?.to) {
      applyRange(r.from, r.to);
      setOpen(false);
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <AnimateIcon animateOnHover asChild>
          <Button
            variant="outline"
            size="sm"
            className={cn("h-9 gap-2 font-normal", pending && "opacity-60")}
          >
            <CalendarIcon className="h-3.5 w-3.5" />
            <span>{label}</span>
            <ChevronDownIcon className="h-3.5 w-3.5 text-muted-foreground" />
          </Button>
        </AnimateIcon>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-auto p-0 overflow-hidden">
        <div className="flex flex-col sm:flex-row">
          {/* Presets column */}
          <div className="border-b sm:border-b-0 sm:border-r border-border p-2 sm:w-44">
            <p className="px-2 py-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground/70">
              Presets
            </p>
            <div className="flex flex-col gap-0.5">
              {PRESETS.map((p) => {
                const active = matchingPreset?.days === p.days;
                return (
                  <button
                    key={p.days}
                    type="button"
                    onClick={() => applyPreset(p)}
                    className={cn(
                      "rounded-md px-2 py-1.5 text-left text-sm transition-colors",
                      active
                        ? "bg-accent text-accent-foreground"
                        : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
                    )}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Calendar column */}
          <div>
            <Calendar
              mode="range"
              numberOfMonths={1}
              defaultMonth={activeFrom}
              selected={range ?? { from: activeFrom, to: activeTo }}
              onSelect={handleRangeChange}
              disabled={{ after: new Date() }}
            />
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
