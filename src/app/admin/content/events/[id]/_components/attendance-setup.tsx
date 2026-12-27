"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Loader2, Monitor, Pencil, Plus, Printer, Trash2, UserCheck } from "lucide-react";
import { deleteService } from "@/actions/attendance";
import { resetCheckInCode, saveEventSession } from "@/actions/check-in";
import { clock, dayLabel } from "@/lib/check-in-window";
import type { AttendanceSession } from "@/lib/attendance-analytics";
import { ConfirmDelete } from "@/app/components/confirm-delete";
import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import { Label } from "@/app/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/app/components/ui/select";
import { Panel } from "@/app/admin/_components/analytics/panel";
import { CopyLinkButton } from "./event-actions";

type Props = {
  eventId: string;
  /** ISO days of the event */
  days: string[];
  sessions: AttendanceSession[];
  code: string | null;
  published: boolean;
  canCheckIn: boolean;
  canSetUp: boolean;
};

const DAY = 86_400_000;

export function AttendanceSetup({ eventId, days, sessions, code, published, canCheckIn, canSetUp }: Props) {
  return (
    <div className="space-y-4">
      {canCheckIn && (
        <Button asChild>
          <Link href={`/admin/check-in/${eventId}`}>
            <UserCheck className="mr-2 h-4 w-4" />
            Open check-in
          </Link>
        </Button>
      )}
      {canSetUp && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Timetable eventId={eventId} days={days} sessions={sessions} />
          <SelfCheckInLinks eventId={eventId} code={code} published={published} />
        </div>
      )}
    </div>
  );
}

function Timetable({ eventId, days, sessions }: Pick<Props, "eventId" | "days" | "sessions">) {
  const [editing, setEditing] = useState<AttendanceSession | null>(null);
  const sessionDays = [...new Set(sessions.map((s) => s.date.slice(0, 10)))];
  return (
    <Panel title="Timetable" description="Each session people check in to. Times are Ghana time.">
      <div className="space-y-5">
        {sessions.length === 0 && (
          <p className="text-sm text-muted-foreground">No sessions yet. Arrival works without any.</p>
        )}
        {sessionDays.map((day) => (
          <div key={day}>
            <h3 className="text-xs font-semibold text-muted-foreground">{dayLabel(day)}</h3>
            <ul className="divide-y">
              {sessions.filter((s) => s.date.startsWith(day)).map((s) => (
                <li key={s.id} className="flex items-center gap-2 py-1.5">
                  <span className="w-28 shrink-0 font-mono text-sm tabular-nums">
                    {clock(s.date)}
                    {s.endsAt && `–${clock(s.endsAt)}`}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{s.title}</span>
                  <Button variant="ghost" size="icon" aria-label={`Edit ${s.title}`} onClick={() => setEditing(s)}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <ConfirmDelete
                    trigger={
                      <Button variant="ghost" size="icon" aria-label={`Delete ${s.title}`}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    }
                    title={`Delete ${s.title}?`}
                    description={`${dayLabel(s.date)}, ${clock(s.date)}. Only possible while no one has checked in to it.`}
                    confirmLabel="Delete session"
                    onConfirm={() => deleteService(s.id)}
                  />
                </li>
              ))}
            </ul>
          </div>
        ))}
        <SessionForm key={editing?.id ?? "new"} eventId={eventId} days={days} session={editing} onDone={() => setEditing(null)} />
      </div>
    </Panel>
  );
}

function SessionForm({
  eventId,
  days,
  session,
  onDone,
}: {
  eventId: string;
  days: string[];
  session: AttendanceSession | null;
  onDone: () => void;
}) {
  const [day, setDay] = useState(session?.date.slice(0, 10) ?? days[0]);
  const [title, setTitle] = useState(session?.title ?? "");
  const [from, setFrom] = useState(session ? clock(session.date) : "");
  const [to, setTo] = useState(session?.endsAt ? clock(session.endsAt) : "");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const pastMidnight = !!from && !!to && to <= from;

  function save() {
    setError(null);
    const start = new Date(`${day}T${from}:00Z`);
    const end = new Date(`${day}T${to}:00Z`);
    startTransition(async () => {
      try {
        const res = await saveEventSession({
          id: session?.id,
          eventId,
          title,
          date: start.toISOString(),
          endsAt: new Date(end.getTime() + (pastMidnight ? DAY : 0)).toISOString(),
        });
        if (!res) return;
        if (!res.success) return setError(res.error);
        // Ready for the next one that day.
        setTitle("");
        setFrom(to);
        setTo("");
        onDone();
      } catch {
        setError("Couldn't save it. Try again.");
      }
    });
  }

  return (
    <form
      className="space-y-3 border-t pt-4"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="session-title">{session ? "Change session" : "New session"}</Label>
          <Input id="session-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Morning session" required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="session-day">Day</Label>
          <Select value={day} onValueChange={setDay}>
            <SelectTrigger id="session-day" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(days.includes(day) ? days : [day, ...days]).map((d) => (
                <SelectItem key={d} value={d}>
                  {dayLabel(d)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="session-from">Starts</Label>
          <Input id="session-from" type="time" value={from} onChange={(e) => setFrom(e.target.value)} required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="session-to">Ends</Label>
          <Input id="session-to" type="time" value={to} onChange={(e) => setTo(e.target.value)} required />
        </div>
      </div>
      {pastMidnight && <p className="text-xs text-muted-foreground">Ends after midnight, on the next day.</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : !session && <Plus className="mr-1.5 h-4 w-4" />}
          {session ? "Save changes" : "Add session"}
        </Button>
        {session && (
          <Button type="button" size="sm" variant="ghost" onClick={onDone}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

function SelfCheckInLinks({ eventId, code, published }: Pick<Props, "eventId" | "code" | "published">) {
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const reset = () =>
    startTransition(async () => {
      setError(null);
      try {
        const res = await resetCheckInCode(eventId);
        if (res && !res.success) setError(res.error);
        setAsking(false);
      } catch {
        setError("Couldn't do that. Try again.");
      }
    });

  return (
    <Panel title="Self check-in" description="People scan a poster and check themselves in with their phone number or login.">
      <div className="space-y-5">
        {!code ? (
          <Button onClick={reset} disabled={pending}>
            {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Turn on self check-in
          </Button>
        ) : (
          <>
            {!published && <p className="text-sm text-destructive">The links start working once this event is published.</p>}
            {(
              [
                ["gate", "At the gate", "Records when people arrive.", `/check-in/${code}/arrive`],
                ["hall", "In the hall", "Records the session on now. Put it on the screen too, so people who stayed in their seats can scan.", `/check-in/${code}`],
              ] as const
            ).map(([place, title, hint, path]) => (
              <div key={place} className="space-y-2">
                <div>
                  <p className="text-sm font-medium">{title}</p>
                  <p className="text-sm text-muted-foreground">{hint}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button asChild variant="outline" size="sm">
                    <a href={`/check-in-poster/${code}?for=${place}`} target="_blank" rel="noopener noreferrer">
                      {place === "gate" ? <Printer className="mr-1.5 h-3.5 w-3.5" /> : <Monitor className="mr-1.5 h-3.5 w-3.5" />}
                      {place === "gate" ? "Poster" : "Poster or screen"}
                    </a>
                  </Button>
                  <CopyLinkButton path={path} />
                </div>
              </div>
            ))}
            <div className="border-t pt-4 text-sm">
              {asking ? (
                <div className="space-y-2">
                  <p>Posters already printed will stop working. Make new links?</p>
                  <div className="flex gap-2">
                    <Button size="sm" variant="destructive" disabled={pending} onClick={reset}>
                      Make new links
                    </Button>
                    <Button size="sm" variant="ghost" disabled={pending} onClick={() => setAsking(false)}>
                      Keep these
                    </Button>
                  </div>
                </div>
              ) : (
                <Button size="sm" variant="ghost" onClick={() => setAsking(true)}>
                  Replace links
                </Button>
              )}
            </div>
          </>
        )}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </div>
    </Panel>
  );
}
