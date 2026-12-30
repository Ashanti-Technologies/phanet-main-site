"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { getPersonCheckIns, setCheckInTime, undoCheckIn } from "@/actions/check-in";
import type { PersonCheckIn } from "@/lib/check-in";
import { clock, dayLabel } from "@/lib/check-in-window";
import { Button } from "@/app/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/app/components/ui/dialog";
import { Input } from "@/app/components/ui/input";

const NO_CONNECTION = "No connection, so nothing changed. Try again in a moment.";

/** One person's arrival and every session so far: correct a time, add a missed check-in or remove one. */
export function EditAttendance({
  eventId,
  person,
  onClose,
}: {
  eventId: string;
  person: { id: string; name: string };
  onClose: (changed: boolean) => void;
}) {
  const [items, setItems] = useState<PersonCheckIn[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [changed, setChanged] = useState(false);

  useEffect(() => {
    let open = true;
    getPersonCheckIns(eventId, person.id)
      .then((res) => {
        if (!open || !res) return;
        if (res.success) setItems(res.data);
        else setError(res.error);
      })
      .catch(() => open && setError("No connection. Close this and try again in a moment."));
    return () => {
      open = false;
    };
  }, [eventId, person.id]);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose(changed)}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{person.name}</DialogTitle>
          <DialogDescription>Change when they came, add a check-in that was missed, or remove one.</DialogDescription>
        </DialogHeader>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {!items ? (
          !error && <Loader2 className="mx-auto my-6 h-5 w-5 animate-spin text-muted-foreground" aria-label="Loading" />
        ) : (
          <ul className="divide-y">
            {items.map((item) => (
              <Line
                key={item.serviceId}
                item={item}
                memberId={person.id}
                onSaved={(at) => {
                  setChanged(true);
                  setItems((all) => all!.map((i) => (i.serviceId === item.serviceId ? { ...i, at } : i)));
                }}
              />
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Line({ item, memberId, onSaved }: { item: PersonCheckIn; memberId: string; onSaved: (at: string | null) => void }) {
  const [time, setTime] = useState<string | null>(null); // null = not editing
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => ReturnType<typeof undoCheckIn>, at: string | null) {
    setBusy(true);
    setError(null);
    try {
      const res = await action();
      if (res && !res.success) setError(res.error);
      else if (res) {
        setTime(null);
        onSaved(at);
      }
    } catch {
      setError(NO_CONNECTION);
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="space-y-2 py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium">{item.title}</p>
          <p className="text-sm text-muted-foreground">
            {item.at ? `Checked in ${dayLabel(item.at)}, ${clock(item.at)}` : "No check-in recorded"}
          </p>
        </div>
        {time === null && (
          <Button
            variant="outline"
            className="h-11"
            aria-label={`${item.at ? "Edit" : "Add"} ${item.title}`}
            onClick={() => setTime((item.at ?? item.startsAt ?? new Date().toISOString()).slice(0, 16))}
          >
            {item.at ? "Edit" : "Add"}
          </Button>
        )}
      </div>
      {time !== null && (
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => setCheckInTime(item.serviceId, memberId, time), `${time}:00.000Z`);
          }}
        >
          <Input
            type="datetime-local"
            aria-label={`When they came to ${item.title}`}
            value={time}
            onChange={(e) => setTime(e.target.value)}
            required
            className="h-11 w-full"
          />
          <Button type="submit" className="h-11 flex-1" disabled={busy}>
            Save
          </Button>
          <Button type="button" variant="ghost" className="h-11" disabled={busy} onClick={() => setTime(null)}>
            Cancel
          </Button>
          {item.at && (
            <Button
              type="button"
              variant="destructive"
              className="h-11"
              disabled={busy}
              onClick={() => run(() => undoCheckIn(item.serviceId, memberId), null)}
            >
              Remove
            </Button>
          )}
        </form>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </li>
  );
}
