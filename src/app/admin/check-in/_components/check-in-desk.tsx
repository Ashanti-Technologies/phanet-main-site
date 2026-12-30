"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, CloudOff, Loader2, Pencil, Search, UserPlus, Users } from "lucide-react";
import { searchMembersForCheckIn } from "@/actions/attendance";
import { checkInPeople, getDesk } from "@/actions/check-in";
import type { Desk } from "@/lib/check-in";
import { clock, correctedTime, dayLabel, isEarly, sessionEnd } from "@/lib/check-in-window";
import { cn } from "@/lib/utils";
import { Badge } from "@/app/components/ui/badge";
import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import { Label } from "@/app/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/app/components/ui/select";
import { Switch } from "@/app/components/animate-ui/components/radix/switch";
import { TONE_TEXT } from "@/app/admin/_components/status-badge";
import { AddPerson } from "./add-person";
import { EarlyCheckIn } from "./early-check-in";
import { EditAttendance } from "./edit-attendance";
import { SessionFacts } from "./session-facts";
import { addTaps, removeTaps, unsaved, useUnsaved, type Tap } from "./unsaved";

type Person = Desk["people"][number];
type Props = {
  eventId: string;
  eventTitle: string;
  arrivalId: string;
  /** ISO start of the event */
  eventDate: string;
  sessions: { id: string; label: string; title: string; date: string; endsAt: string | null }[];
  initialSession: string;
  initialDesk: Desk;
};

const REFRESH_MS = 20_000;
const ALL = "all";
/** "Tue 29 Dec, 16:30", or only the time when it's today. */
const when = (at: string) => `${dayLabel(at) === dayLabel(new Date()) ? "" : `${dayLabel(at)}, `}${clock(at)}`;
/** Matching bookings drawn at once; typing more narrows it. */
const SHOWN = 30;
const AGE: Record<string, string> = { TEEN: "Teen", CHILD: "Child", INFANT: "Infant" };

/** Every word they typed starts or sits in the name; 3+ digits match the end of the phone number. */
function matcher(q: string) {
  const digits = q.replace(/\D/g, "");
  if (digits.length >= 3 && !/[a-z]/i.test(q)) return (p: Person) => p.phoneEnd === digits.slice(-3);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return (p: Person) => {
    const name = `${p.name} ${p.knownAs}`.toLowerCase();
    return words.every((w) => name.includes(w));
  };
}

/**
 * The door. The whole list is held here, so searching works without a signal; taps are kept on the
 * phone until saved. Talks to the server only through actions: router.refresh() without a
 * connection would replace the page with the browser's offline screen.
 */
export function CheckInDesk({ eventId, eventTitle, arrivalId, eventDate, sessions, initialSession, initialDesk }: Props) {
  const [sessionId, setSessionId] = useState(initialSession);
  const [desk, setDesk] = useState<Desk | null>(initialDesk);
  const [q, setQ] = useState("");
  const [offline, setOffline] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  /** Suggested time for a session that's over, so entering it later doesn't record today. */
  const pastStart = (id: string) => {
    const s = sessions.find((x) => x.id === id);
    if (!s) return null;
    const over = sessionEnd({ date: new Date(s.date), endsAt: s.endsAt ? new Date(s.endsAt) : null }) < new Date();
    return over ? s.date.slice(0, 16) : null;
  };
  const [paper, setPaper] = useState(() => !!pastStart(initialSession));
  const [paperTime, setPaperTime] = useState(() => pastStart(initialSession) ?? "");
  /** Which check-ins the list shows: everyone's, or one session's. */
  const [filter, setFilter] = useState(ALL);
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [adding, setAdding] = useState(false);
  /** What to do if they say yes to checking in early; asked once per session. */
  const [early, setEarly] = useState<{ go: () => void } | null>(null);
  const earlyOk = useRef(new Set<string>());
  const queue = useUnsaved();
  const viewing = useRef(sessionId);
  const listing = useRef(ALL);
  const saving = useRef(false);
  const searchBox = useRef<HTMLInputElement>(null);
  const isArrival = sessionId === arrivalId;

  const refresh = useCallback(async () => {
    const id = viewing.current;
    const list = listing.current;
    try {
      const res = await getDesk(id, list === ALL ? null : list);
      setOffline(false);
      if (viewing.current !== id || listing.current !== list) return; // they switched meanwhile
      if (res?.success) setDesk(res.data);
      else if (res) setNotice(res.error);
    } catch {
      setOffline(true);
    }
  }, []);

  /** Send everything unsaved, a session at a time. */
  const flush = useCallback(async () => {
    if (saving.current) return;
    saving.current = true;
    try {
      while (unsaved().length) {
        const { serviceId } = unsaved()[0];
        const batch = unsaved().filter((t) => t.serviceId === serviceId).slice(0, 100);
        const res = await checkInPeople({
          serviceId,
          people: batch.map((t) => ({ memberId: t.memberId, ago: Math.max(0, Date.now() - t.at) })),
        });
        if (!res) break; // signed out: the page is on its way to sign-in, the taps stay
        const lost = res.success ? batch.filter((t) => res.data.skipped.includes(t.memberId)) : batch;
        if (lost.length) {
          setNotice(
            `Couldn't check in ${lost.map((t) => t.name).join(", ")}${res.success ? " (more than a week ago, or no longer in our records)" : `: ${res.error}`}`,
          );
        }
        setOffline(false);
        if (viewing.current === serviceId) await refresh();
        removeTaps(batch);
      }
    } catch {
      setOffline(true);
    } finally {
      saving.current = false;
    }
  }, [refresh]);

  useEffect(() => {
    const tick = () => {
      if (document.visibilityState !== "visible") return;
      if (unsaved().length) void flush();
      else void refresh();
    };
    if (unsaved().length) void flush(); // left over from before a reload or sign-in
    const id = setInterval(tick, REFRESH_MS);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("online", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("online", tick);
    };
  }, [flush, refresh]);

  function switchTo(id: string) {
    viewing.current = id;
    setSessionId(id);
    setDesk(null);
    setNotice(null);
    setPaper(!!pastStart(id));
    setPaperTime(pastStart(id) ?? "");
    window.history.replaceState(null, "", `${window.location.pathname}?session=${id}`);
    void refresh();
  }

  function showOnly(id: string) {
    listing.current = id;
    setFilter(id);
    void refresh();
  }

  const paperAt = paper ? correctedTime(paperTime, new Date(eventDate), new Date()) : null;
  const needsTime = paper && !paperAt;

  const session = sessions.find((s) => s.id === sessionId);
  const starts = session?.date ?? eventDate;

  /** Runs `go`, first asking if the event or session hasn't started. Works without a signal. */
  function unlessEarly(go: () => void) {
    if (!earlyOk.current.has(sessionId) && isEarly({ date: starts, isArrival }, new Date())) setEarly({ go });
    else go();
  }

  function checkIn(people: { id: string; name: string }[]) {
    if (needsTime) return setNotice("Enter when they came first, at the bottom of this page. It must have already passed.");
    unlessEarly(() => {
      setNotice(null);
      const at = paperAt?.getTime() ?? Date.now();
      addTaps(people.map((p) => ({ serviceId: sessionId, memberId: p.id, name: p.name, at })));
      void flush();
    });
  }

  const checks = useMemo(() => new Map(desk?.checks.map((c) => [c.memberId, c])), [desk]);
  const waiting = useMemo(
    () => new Map(queue.filter((t) => t.serviceId === sessionId).map((t) => [t.memberId, t])),
    [queue, sessionId],
  );
  const isIn = (id: string) => checks.has(id) || waiting.has(id);

  // One group per booking, so a family comes up together whoever's name was typed.
  const query = q.trim();
  const groups = useMemo(() => {
    if (!desk || query.length < 2) return [];
    const matches = matcher(query);
    const keys = new Set(desk.people.filter(matches).map((p) => p.booking ?? p.id));
    const found = new Map<string, Person[]>();
    for (const p of desk.people) {
      const key = p.booking ?? p.id;
      if (keys.has(key)) found.set(key, [...(found.get(key) ?? []), p]);
    }
    // The person they typed first, then the family.
    return [...found.values()].map((g) => [...g].sort((a, b) => Number(matches(b)) - Number(matches(a))));
  }, [desk, query]);

  const booked = desk?.people.filter((p) => p.booking && !p.online).length ?? 0;
  const total = checks.size + [...waiting.keys()].filter((id) => !checks.has(id)).length;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Check-in</h1>
        <p className="text-sm text-muted-foreground">{eventTitle}</p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="session">Checking in to</Label>
        <Select value={sessionId} onValueChange={switchTo}>
          <SelectTrigger id="session" className="h-12 w-full text-base">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={arrivalId}>Arrival</SelectItem>
            {sessions.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                {s.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex items-center justify-between gap-3 text-sm">
        <p aria-live="polite">
          <span className="font-mono text-lg font-semibold tabular-nums">{total}</span>{" "}
          <span className="text-muted-foreground">
            checked in {isArrival ? "on arrival" : `to ${session?.title}`}
            {isArrival && booked > 0 ? ` · ${booked} booked to come in person` : ""}
          </span>
        </p>
        {(queue.length > 0 || offline) && (
          <Button variant="outline" size="sm" onClick={() => (queue.length ? flush() : refresh())}>
            {offline ? <CloudOff className={cn("mr-1.5 h-4 w-4", TONE_TEXT.warning)} /> : <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
            {offline ? (queue.length ? `${queue.length} not saved. Retry` : "No connection. Retry") : `Saving ${queue.length}`}
          </Button>
        )}
      </div>

      {notice && (
        <div role="alert" className="flex items-start justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
          <p>{notice}</p>
          <button type="button" className="shrink-0 font-medium underline underline-offset-4" onClick={() => setNotice(null)}>
            OK
          </button>
        </div>
      )}

      <div className="sticky top-14 z-20 -mx-4 bg-background/95 px-4 py-2 backdrop-blur sm:-mx-6 sm:px-6">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            ref={searchBox}
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Name, or last 3 digits of phone"
            aria-label="Search people"
            autoComplete="off"
            className="h-12 pl-10 text-base"
          />
        </div>
      </div>

      {/* Out of the way while someone is being looked up. */}
      {!isArrival && desk && query.length < 2 && (
        <SessionFacts key={sessionId} serviceId={sessionId} date={starts} startedAt={desk.startedAt} headcount={desk.headcount} onSaved={refresh} />
      )}

      {!desk ? (
        <p className="py-10 text-center text-sm text-muted-foreground">
          {offline ? "No connection. This list will load once you're back online." : "Loading…"}
        </p>
      ) : (
        <>
          {paper && (
            <p className="text-sm font-medium">
              {paperAt
                ? `Check-ins will be recorded as ${dayLabel(paperAt)}, ${clock(paperAt)}. You can change this at the bottom of the page.`
                : "Enter when they came at the bottom of the page."}
            </p>
          )}
          {query.length < 2 && (
            <CheckInList
              desk={desk}
              filter={filter}
              options={[{ id: arrivalId, label: "Arrival" }, ...sessions]}
              onFilter={showOnly}
              onEdit={setEditing}
            />
          )}
          <ul className="space-y-3">
            {groups.slice(0, SHOWN).map((group) => {
              const left = group.filter((p) => !isIn(p.id) && !p.online);
              return (
                <li key={group[0].booking ?? group[0].id} className="overflow-hidden rounded-xl border bg-card">
                  <ul className="divide-y">
                    {group.map((p) => (
                      <PersonRow
                        key={p.id}
                        person={p}
                        check={checks.get(p.id)}
                        tap={waiting.get(p.id)}
                        offline={offline}
                        onCheckIn={() => checkIn([p])}
                        onEdit={() => setEditing({ id: p.id, name: p.name })}
                      />
                    ))}
                  </ul>
                  {/* Arrival only: at a session, ticking the whole family would mark people who stayed in their rooms. */}
                  {isArrival && left.length > 1 && (
                    <button
                      type="button"
                      onClick={() => checkIn(left)}
                      className="flex min-h-12 w-full items-center justify-center gap-2 border-t bg-muted/40 px-4 text-sm font-medium hover:bg-muted"
                    >
                      <Users className="h-4 w-4" aria-hidden />
                      {left.length === group.length ? `Check in all ${left.length}` : `Check in the other ${left.length}`}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {groups.length > SHOWN && (
            <p className="text-center text-sm text-muted-foreground">{groups.length - SHOWN} more. Type more of the name.</p>
          )}
          {query.length >= 2 && (
            <NotListed
              key={query}
              query={query}
              serviceId={sessionId}
              listed={desk.people}
              none={groups.length === 0}
              isIn={isIn}
              onPick={(p) => checkIn([p])}
              onAdd={() => unlessEarly(() => setAdding(true))}
            />
          )}
        </>
      )}

      <div className="space-y-3 rounded-xl border p-4">
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor="paper" className="flex-col items-start gap-0.5">
            They came earlier
            <span className="text-xs font-normal text-muted-foreground">
              For paper sheets and past sessions. Uses the time you enter instead of now.
            </span>
          </Label>
          <Switch id="paper" checked={paper} onCheckedChange={(v) => {
              setPaper(v === true);
              if (v === true && !paperTime) setPaperTime(new Date().toISOString().slice(0, 16));
            }} />
        </div>
        {paper && (
          <div className="space-y-1.5">
            <Label htmlFor="paper-time">Time they came</Label>
            <Input id="paper-time" type="datetime-local" value={paperTime} onChange={(e) => setPaperTime(e.target.value)} className="h-11" />
          </div>
        )}
      </div>

      <EarlyCheckIn
        open={!!early}
        title={session?.title ?? eventTitle}
        starts={session ? `${dayLabel(starts)}, ${clock(starts)}` : dayLabel(starts)}
        note="You won't be asked again for this one until you reload the page."
        onCancel={() => setEarly(null)}
        onConfirm={() => {
          earlyOk.current.add(sessionId);
          early?.go();
          setEarly(null);
        }}
      />

      {editing && (
        <EditAttendance
          eventId={eventId}
          person={editing}
          onClose={(changed) => {
            setEditing(null);
            if (changed) void refresh();
          }}
        />
      )}

      {adding && (
        <AddPerson
          serviceId={sessionId}
          initialName={/\d/.test(query) ? "" : query}
          initialPhone={query.replace(/\D/g, "").length >= 9 ? query : ""}
          at={paperAt?.getTime() ?? null}
          onClose={() => setAdding(false)}
          onMatch={(p) => checkIn([p])}
          onDone={() => {
            setAdding(false);
            setQ("");
            void refresh();
            searchBox.current?.focus();
          }}
        />
      )}
    </div>
  );
}

/** Who's been checked in, across the event or for one session. */
function CheckInList({
  desk,
  filter,
  options,
  onFilter,
  onEdit,
}: {
  desk: Desk;
  filter: string;
  options: { id: string; label: string }[];
  onFilter: (id: string) => void;
  onEdit: (person: { id: string; name: string }) => void;
}) {
  const loaded = (desk.listFor ?? ALL) === filter;
  const labels = new Map(options.map((o) => [o.id, o.label]));
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-medium">
          Checked in{loaded && <span className="font-normal text-muted-foreground"> · {desk.listTotal}</span>}
        </h2>
        <Select value={filter} onValueChange={onFilter}>
          <SelectTrigger aria-label="Show check-ins for" className="h-11 w-full sm:w-72">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Arrival and all sessions</SelectItem>
            {options.map((o) => (
              <SelectItem key={o.id} value={o.id}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {!loaded ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Loading…</p>
      ) : desk.list.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">No check-ins yet. Search for a name to check them in.</p>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {desk.list.map((c) => (
            <li key={`${c.serviceId}|${c.memberId}`} className="flex min-h-16 items-center gap-3 px-4 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{c.name}</p>
                <p className="text-sm text-muted-foreground">
                  {when(c.at)} · by {c.by}
                </p>
                {filter === ALL && <p className="truncate text-sm text-muted-foreground">{labels.get(c.serviceId) ?? "Another session"}</p>}
              </div>
              <EditButton name={c.name} onClick={() => onEdit({ id: c.memberId, name: c.name })} />
            </li>
          ))}
        </ul>
      )}
      {loaded && desk.listTotal > desk.list.length && (
        <p className="text-center text-sm text-muted-foreground">
          Showing the latest {desk.list.length}. Search for a name to find anyone else.
        </p>
      )}
    </section>
  );
}

const EditButton = ({ name, onClick }: { name: string; onClick: () => void }) => (
  <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label={`Edit check-ins for ${name}`} onClick={onClick}>
    <Pencil className="h-4 w-4" aria-hidden />
  </Button>
);

function PersonRow({
  person,
  check,
  tap,
  offline,
  onCheckIn,
  onEdit,
}: {
  person: Person;
  check?: Desk["checks"][number];
  tap?: Tap;
  offline: boolean;
  onCheckIn: () => void;
  onEdit: () => void;
}) {
  const tags = [
    person.knownAs && `“${person.knownAs}”`,
    person.ageGroup && AGE[person.ageGroup],
    person.phoneEnd && `phone …${person.phoneEnd}`,
    !person.booking && "No booking",
  ].filter(Boolean);
  return (
    <li className="flex min-h-16 items-center gap-2 px-4 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{person.name}</p>
        <p className="truncate text-sm text-muted-foreground">{check ? `${when(check.at)} · by ${check.by}` : tags.join(" · ")}</p>
      </div>
      {person.online && !check && <Badge variant="outline">Booked online</Badge>}
      {check ? (
        <span className={cn("flex items-center gap-1.5 px-2 text-sm font-medium", TONE_TEXT.success)}>
          <Check className="h-5 w-5" aria-hidden /> In
        </span>
      ) : tap ? (
        <span className={cn("px-2 text-sm font-medium", offline ? TONE_TEXT.warning : "text-muted-foreground")}>
          {offline ? "Not saved yet" : "Saving…"}
        </span>
      ) : (
        <Button className="h-11 px-4" onClick={onCheckIn} aria-label={`Check in ${person.name}`}>
          Check in
        </Button>
      )}
      <EditButton name={person.name} onClick={onEdit} />
    </li>
  );
}

type Hit = Awaited<ReturnType<typeof searchMembersForCheckIn>>["items"][number];

/** For people without a booking: look through all members first (no duplicates), then add them. */
function NotListed({
  query,
  serviceId,
  listed,
  none,
  isIn,
  onPick,
  onAdd,
}: {
  query: string;
  serviceId: string;
  listed: Person[];
  none: boolean;
  isIn: (id: string) => boolean;
  onPick: (p: { id: string; name: string }) => void;
  onAdd: () => void;
}) {
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");

  async function search() {
    setState("busy");
    try {
      const known = new Set(listed.map((p) => p.id));
      setHits((await searchMembersForCheckIn(serviceId, query)).items.filter((m) => !known.has(m.id)));
      setState("idle");
    } catch {
      setState("failed");
    }
  }

  return (
    <div className="space-y-3 rounded-xl border border-dashed p-4">
      <p className="text-sm text-muted-foreground">
        {none ? `No one called “${query}” has booked.` : "Not the person you're looking for?"}
      </p>
      {hits && hits.length > 0 && (
        <ul className="divide-y rounded-lg border bg-card">
          {hits.map((m) => (
            <li key={m.id} className="flex min-h-14 items-center gap-3 px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{m.fullName}</p>
                <p className="truncate text-sm text-muted-foreground">
                  {[m.phone && `phone ${m.phone}`, m.units[0]?.unit.name].filter(Boolean).join(" · ") || "In our records"}
                </p>
              </div>
              {isIn(m.id) ? (
                <span className={cn("px-2 text-sm font-medium", TONE_TEXT.success)}>In</span>
              ) : (
                <Button className="h-11" onClick={() => onPick({ id: m.id, name: m.fullName })} aria-label={`Check in ${m.fullName}`}>
                  Check in
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {hits?.length === 0 && <p className="text-sm">No one else in our records matches.</p>}
      {state === "failed" && <p className="text-sm text-destructive">No connection. Try again in a moment.</p>}
      <div className="flex flex-wrap gap-2">
        {!hits && (
          <Button variant="outline" className="h-11" disabled={state === "busy"} onClick={search}>
            {state === "busy" ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Search className="mr-1.5 h-4 w-4" />}
            Search all members
          </Button>
        )}
        <Button variant="outline" className="h-11" onClick={onAdd}>
          <UserPlus className="mr-1.5 h-4 w-4" />
          Add a new person
        </Button>
      </div>
    </div>
  );
}
