"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { lookupForSelfCheckIn, selfCheckIn } from "@/actions/self-check-in";
import { cn } from "@/lib/utils";
import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import { Label } from "@/app/components/ui/label";
import { Checkbox } from "@/app/components/animate-ui/components/radix/checkbox";
import { SuccessScreen } from "@/app/components/success-celebration";

type Person = { id: string; name: string };
type Props = {
  code: string;
  place: "arrive" | "hall";
  eventTitle: string;
  /** Open now; more than one when sessions run side by side */
  sessions: { id: string; title: string }[];
  /** The signed-in person's booking; empty = ask for a phone number */
  mine: Person[];
};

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

export function SelfCheckIn({ code, place, eventTitle, sessions, mine }: Props) {
  // Everyone usually arrives together; at a session, each person who's there is ticked.
  const preselect = (people: Person[]) => (place === "arrive" || people.length === 1 ? people.map((p) => p.id) : []);
  const [people, setPeople] = useState(mine);
  const [ticked, setTicked] = useState<string[]>(() => preselect(mine));
  const [phone, setPhone] = useState("");
  // Sent back on save to look the same people up again; undefined = use the login.
  const [usedPhone, setUsedPhone] = useState<string | undefined>(undefined);
  const [sessionId, setSessionId] = useState(sessions.length === 1 ? sessions[0].id : "");
  const [done, setDone] = useState<{ count: number; session: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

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
      const res = await lookupForSelfCheckIn({ code, place, phone });
      if (!res.success) return setError(res.error);
      setPeople(res.data);
      setTicked(preselect(res.data));
      setUsedPhone(phone);
    });

  const save = () =>
    run(async () => {
      const res = await selfCheckIn({ code, place, phone: usedPhone, serviceId: sessionId, memberIds: ticked });
      if (!res.success) return setError(res.error);
      setDone(res.data);
    });

  function startAgain() {
    setPeople([]);
    setTicked([]);
    setPhone("");
    setUsedPhone(undefined);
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
          {done.count === 1 ? "1 person" : `${done.count} people`} checked in to {done.session ?? eventTitle}.
        </p>
      </SuccessScreen>
    );
  }

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-widest text-primary">{eventTitle}</p>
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
            <Label htmlFor="phone">Phone number on your booking</Label>
            <Input
              id="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              required
              minLength={9}
              placeholder="024 123 4567"
              className="h-12 text-base"
            />
          </div>
          <Problem>{error}</Problem>
          <Button type="submit" size="lg" className="h-12 w-full" disabled={pending}>
            {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Find my booking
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
            <legend className="mb-2 text-sm font-medium">{people.length === 1 ? "Is this you?" : "Who is here?"}</legend>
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
          <Problem>{error}</Problem>
          <div className="space-y-2">
            <Button type="submit" size="lg" className="h-12 w-full" disabled={pending || !ticked.length || !sessionId}>
              {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {ticked.length > 1 ? `Check in ${ticked.length} people` : "Check in"}
            </Button>
            <Button type="button" variant="ghost" size="lg" className="h-12 w-full" disabled={pending} onClick={startAgain}>
              {usedPhone === undefined ? "Use a phone number instead" : "Use a different number"}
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
