"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { lookupForSelfCheckIn, selfCheckIn } from "@/actions/self-check-in";
import { arrivalDays, dayLabel } from "@/lib/check-in-window";
import { cn } from "@/lib/utils";
import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import { Label } from "@/app/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/app/components/ui/select";
import { Checkbox } from "@/app/components/animate-ui/components/radix/checkbox";
import { SuccessScreen } from "@/app/components/success-celebration";

type Person = { id: string; name: string };
type Props = {
  code: string;
  place: "arrive" | "hall";
  event: { title: string; date: Date; endDate: Date | null };
  /** The server's time, so a phone with a wrong clock or zone still suggests the right one */
  now: string;
  /** Open now; more than one when sessions run side by side */
  sessions: { id: string; title: string }[];
  /** The signed-in person's booking; empty = ask for a name or phone number */
  mine: Person[];
};

const isName = (search: string | undefined) => /\p{L}/u.test(search ?? "");
const NO_CONNECTION = "No connection, so you're not checked in yet. Try again, or see the check-in desk.";

export function CheckAgainButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button variant="outline" size="lg" className="h-12 w-full" disabled={pending} onClick={() => startTransition(() => router.refresh())}>
      {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
      Check again
    </Button>
  );
}

export function SelfCheckIn({ code, place, event, now: loadedAt, sessions, mine }: Props) {
  // A booking usually arrives together; at a session, or in a list of names, they tick who's here.
  const preselect = (people: Person[], byName = false) =>
    people.length === 1 || (place === "arrive" && !byName) ? people.map((p) => p.id) : [];
  const [people, setPeople] = useState(mine);
  const [ticked, setTicked] = useState<string[]>(() => preselect(mine));
  const [search, setSearch] = useState("");
  // Sent back on save to look the same people up again; undefined = use the login.
  const [usedSearch, setUsedSearch] = useState<string | undefined>(undefined);
  const [sessionId, setSessionId] = useState(sessions.length === 1 ? sessions[0].id : "");
  const [now, setNow] = useState(loadedAt);
  // null = they haven't changed it, so it's now
  const [arrived, setArrived] = useState<{ day: string; time: string } | null>(null);
  const today = now.slice(0, 10);
  const { day, time } = arrived ?? { day: today, time: now.slice(11, 16) };
  const [done, setDone] = useState<{ count: number; session: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const opened = Date.now();
    const timer = setInterval(() => setNow(new Date(new Date(loadedAt).getTime() + Date.now() - opened).toISOString()), 15_000);
    return () => clearInterval(timer);
  }, [loadedAt]);

  function run(action: () => Promise<void>) {
    setError(null);
    startTransition(async () => {
      try {
        await action();
      } catch {
        setError(NO_CONNECTION);
      }
    });
  }

  const find = () =>
    run(async () => {
      const res = await lookupForSelfCheckIn({ code, place, search });
      if (!res.success) return setError(res.error);
      setPeople(res.data);
      setTicked(preselect(res.data, isName(search)));
      setUsedSearch(search);
    });

  const save = () =>
    run(async () => {
      const res = await selfCheckIn({
        code,
        place,
        search: usedSearch,
        serviceId: sessionId,
        memberIds: ticked,
        arrivedAt: place === "arrive" && arrived ? `${day}T${time}` : undefined,
      });
      if (!res.success) return setError(res.error);
      setDone(res.data);
    });

  function startAgain() {
    setPeople([]);
    setTicked([]);
    setSearch("");
    setUsedSearch(undefined);
    setArrived(null);
    setDone(null);
    setError(null);
  }

  if (done) {
    return (
      <SuccessScreen
        title={place === "arrive" ? "Welcome!" : "You're checked in"}
        actions={
          <Button variant="outline" size="lg" className="h-12 w-full" onClick={startAgain}>
            Check in someone else
          </Button>
        }
      >
        <p>
          {done.count === 1 ? "1 person" : `${done.count} people`} checked in to {done.session ?? event.title}.
        </p>
      </SuccessScreen>
    );
  }

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-widest text-primary">{event.title}</p>
        <h1 className="font-serif text-3xl font-semibold leading-tight tracking-tight">
          {place === "arrive" ? "You've arrived" : sessions.length === 1 ? sessions[0].title : "Check in"}
        </h1>
      </header>

      {people.length === 0 ? (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            find();
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="search">Your name or phone number</Label>
            <Input
              id="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              required
              maxLength={120}
              autoComplete="off"
              autoCapitalize="words"
              className="h-12 text-base"
            />
          </div>
          <Problem>{error}</Problem>
          <Button type="submit" size="lg" className="h-12 w-full" disabled={pending}>
            {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Search
          </Button>
        </form>
      ) : (
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          {sessions.length > 1 && (
            <fieldset className="space-y-2">
              <legend className="mb-2 text-sm font-medium">Which session?</legend>
              {sessions.map((s) => (
                <label
                  key={s.id}
                  className={cn(
                    "flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border bg-card px-4",
                    sessionId === s.id && "border-primary ring-1 ring-primary",
                  )}
                >
                  <input
                    type="radio"
                    name="session"
                    className="h-5 w-5 accent-[var(--primary)]"
                    checked={sessionId === s.id}
                    onChange={() => setSessionId(s.id)}
                  />
                  <span className="font-medium">{s.title}</span>
                </label>
              ))}
            </fieldset>
          )}
          <fieldset>
            <legend className="mb-2 text-sm font-medium">{people.length === 1 ? "Is this you?" : isName(usedSearch) ? "Select your name" : "Who is here?"}</legend>
            <ul className="divide-y rounded-xl border bg-card">
              {people.map((p) => (
                <li key={p.id}>
                  <Label className="min-h-14 cursor-pointer gap-3 px-4 text-base">
                    <Checkbox
                      size="lg"
                      checked={ticked.includes(p.id)}
                      onCheckedChange={(v) => setTicked((t) => (v === true ? [...t, p.id] : t.filter((id) => id !== p.id)))}
                    />
                    {p.name}
                  </Label>
                </li>
              ))}
            </ul>
          </fieldset>
          {place === "arrive" && (
            <fieldset>
              <legend className="mb-2 text-sm font-medium">{ticked.length > 1 ? "When did you all arrive?" : "When did you arrive?"}</legend>
              <div className="grid grid-cols-2 gap-3">
                <Select value={day} onValueChange={(d) => setArrived({ day: d, time: arrived?.time ?? (d === today ? time : "") })}>
                  <SelectTrigger aria-label="Day you arrived" className="bg-card text-base">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {arrivalDays(event, new Date(now)).map((d) => (
                      <SelectItem key={d} value={d} className="min-h-11 text-base">
                        {dayLabel(d)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input
                  type="time"
                  aria-label="Time you arrived"
                  value={time}
                  max={day === today ? now.slice(11, 16) : undefined}
                  onChange={(e) => setArrived({ day, time: e.target.value })}
                  required
                  className="h-12 bg-card text-base"
                />
              </div>
            </fieldset>
          )}
          <Problem>{error}</Problem>
          <div className="space-y-2">
            <Button type="submit" size="lg" className="h-12 w-full" disabled={pending || !ticked.length || !sessionId}>
              {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {ticked.length > 1 ? `Check in ${ticked.length} people` : "Check in"}
            </Button>
            <Button type="button" variant="ghost" size="lg" className="h-12 w-full" disabled={pending} onClick={startAgain}>
              {usedSearch === undefined ? "Use a name or phone number instead" : "Search again"}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

function Problem({ children }: { children: React.ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
      {children}
    </p>
  );
}
