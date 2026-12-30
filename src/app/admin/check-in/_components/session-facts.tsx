"use client";

import { useState, useTransition } from "react";
import { Pencil, Play } from "lucide-react";
import { markStarted, setHeadcount } from "@/actions/check-in";
import { clock, isPastStart } from "@/lib/check-in-window";
import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import { Label } from "@/app/components/ui/label";

type Props = { serviceId: string; /** ISO planned start */ date: string; startedAt: string | null; headcount: number | null; onSaved: () => Promise<void> };

/** When the session really started, and how many people are in the room (checked in or not). */
export function SessionFacts({ serviceId, date, startedAt, headcount, onSaved }: Props) {
  const [editingTime, setEditingTime] = useState(false);
  const [time, setTime] = useState("");
  const [editingCount, setEditingCount] = useState(false);
  const [count, setCount] = useState("");
  // The number they were shown when they started typing; a newer one isn't replaced unseen.
  const [replacing, setReplacing] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function run(action: () => Promise<string | null>) {
    setMessage(null);
    startTransition(async () => {
      try {
        setMessage(await action());
        await onSaved();
      } catch {
        setMessage("No connection, so that's not saved yet. Try again in a moment.");
      }
    });
  }

  const start = (correctTo?: string) =>
    run(async () => {
      const res = await markStarted(serviceId, correctTo);
      if (!res) return null;
      if (!res.success) return res.error;
      setEditingTime(false);
      return null;
    });

  const saveCount = () =>
    run(async () => {
      const res = await setHeadcount({ serviceId, count: Number(count), replacing });
      if (!res) return null;
      if (!res.success) return res.error;
      if (res.data.conflict) {
        setReplacing(res.data.headcount);
        setEditingCount(true); // keep their number on screen once the refresh brings the other one in
        return `Someone else just entered ${res.data.headcount ?? "nothing"}. Press Save again to replace it with ${count}.`;
      }
      setEditingCount(false);
      return null;
    });

  return (
    <div className="space-y-3 rounded-xl border p-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <p className="text-sm font-medium">Session start</p>
          {editingTime ? (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                start(time);
              }}
            >
              <Input type="time" aria-label="Time it started" value={time} onChange={(e) => setTime(e.target.value)} required className="h-11 w-32" />
              <Button type="submit" className="h-11" disabled={pending}>
                Save
              </Button>
            </form>
          ) : startedAt ? (
            <button
              type="button"
              className="flex min-h-11 items-center gap-2 text-left"
              onClick={() => {
                setTime(clock(startedAt));
                setEditingTime(true);
              }}
            >
              <span>
                Started at <span className="font-mono font-semibold tabular-nums">{clock(startedAt)}</span>
              </span>
              <Pencil className="h-3.5 w-3.5 text-muted-foreground" aria-label="Correct the time" />
            </button>
          ) : (
            <Button variant="outline" className="h-11 w-full" disabled={pending} onClick={() => (isPastStart(date, new Date()) ? setEditingTime(true) : start())}>
              <Play className="mr-1.5 h-4 w-4" />
              {isPastStart(date, new Date()) ? "Enter when it started" : "Session has started"}
            </Button>
          )}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="headcount">Headcount</Label>
          {headcount !== null && !editingCount ? (
            <button
              type="button"
              className="flex min-h-11 items-center gap-2 text-left"
              onClick={() => {
                setCount(String(headcount));
                setReplacing(headcount);
                setEditingCount(true);
              }}
            >
              <span>
                <span className="font-mono font-semibold tabular-nums">{headcount}</span> in the room
              </span>
              <Pencil className="h-3.5 w-3.5 text-muted-foreground" aria-label="Change the headcount" />
            </button>
          ) : (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                saveCount();
              }}
            >
              <Input
                id="headcount"
                type="number"
                inputMode="numeric"
                min={0}
                step={1}
                value={count}
                onChange={(e) => setCount(e.target.value)}
                required
                className="h-11"
              />
              <Button type="submit" className="h-11" disabled={pending}>
                Save
              </Button>
            </form>
          )}
        </div>
      </div>
      {message ? (
        <p role="alert" className="text-sm text-destructive">{message}</p>
      ) : (
        headcount === null && (
          <p className="text-xs text-muted-foreground">
            Count everyone in the room about 30 minutes in, babies included, checked in or not. One person gives the total.
          </p>
        )
      )}
    </div>
  );
}
