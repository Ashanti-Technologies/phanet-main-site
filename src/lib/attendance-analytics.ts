// Pure analytics over event check-ins (the event's Attendance tab). No Prisma: the client
// re-slices it when filters change. Days and hours are UTC, which is Ghana time.
// Check-ins only show who checked in, so anything that would read "didn't check in" as "wasn't
// there" needs a headcount beside it, and is held back unless coverage is high.
// Self-check: pnpm tsx scripts/attendance-check.ts
import { dimValue, type Dimension } from "@/lib/event-analytics";
import { ARRIVAL_DATE_ID, eventDayOptions, fieldAnswer, type Answers, type RegistrationField } from "@/lib/schemas/event-registration.schema";

const MIN = 60_000;
const DAY = 86_400_000;
/** Below this share of the headcount, person-by-person patterns would mislead. */
export const GOOD_COVERAGE = 0.9;
/** Saved this long after the tap = entered later (paper, no signal). Its own time still counts. */
const LATE_ENTRY_MS = 10 * MIN;

/** One person booked in or seen at the event. No name or contact: this goes to the browser. */
export type AttendancePerson = {
  id: string;
  walkIn: boolean;
  online: boolean;
  lifeStage: string;
  ageGroup: string;
  gender: string;
  memberStatus: string;
  relationship: string;
  /** ISO days they said they'd come; null = never answered */
  days: string[] | null;
  /** ISO day they said they'd arrive */
  saidArrival: string | null;
};

export type AttendanceSession = {
  id: string;
  title: string;
  isArrival: boolean;
  date: string;
  endsAt: string | null;
  startedAt: string | null;
  headcount: number | null;
};

export type Check = { serviceId: string; personId: string; at: string; self: boolean; savedAt: string };

export const isoDay = (d: string | Date) => new Date(d).toISOString().slice(0, 10);
const time = (d: string) => new Date(d).getTime();

/** What a booking says about when they'd come, from the form's days question and arrival date. */
export function plannedDays(
  row: { personAnswers: Answers; bookingAnswers: Answers },
  fields: RegistrationField[],
  event: { date: Date; endDate: Date | null },
): Pick<AttendancePerson, "days" | "saidArrival"> {
  const field = fields.find((f) => f.type === "days");
  const answer = field ? fieldAnswer(row, field) : undefined;
  const options = eventDayOptions("days", event.date, event.endDate);
  const days = Array.isArray(answer)
    ? answer.flatMap((o) => {
        const i = options.indexOf(o);
        return i < 0 ? [] : [isoDay(new Date(event.date.getTime() + i * DAY))];
      })
    : [];
  const arrival = row.personAnswers[ARRIVAL_DATE_ID] ?? row.bookingAnswers[ARRIVAL_DATE_ID];
  return {
    days: days.length ? days : null,
    saidArrival: typeof arrival === "string" && /^\d{4}-\d{2}-\d{2}$/.test(arrival) ? arrival : null,
  };
}

/** Sessions only, in order. */
export const realSessions = (sessions: AttendanceSession[]) =>
  sessions.filter((s) => !s.isArrival).sort((a, b) => time(a.date) - time(b.date));

export function headline(people: AttendancePerson[], checks: Check[]) {
  const seen = new Set(checks.map((c) => c.personId));
  const expected = people.filter((p) => !p.walkIn && !p.online);
  return {
    expected: expected.length,
    seen: expected.filter((p) => seen.has(p.id)).length,
    walkIns: people.filter((p) => p.walkIn && seen.has(p.id)).length,
    /** Booked to follow online, but came */
    onlineCame: people.filter((p) => p.online && seen.has(p.id)).length,
  };
}

/** Arrivals per hour of each day: { "2026-12-30": [["14:00", 12], …] }, zero-filled between the first and last hour. */
export function arrivalsByDay(arrivals: Check[]): { day: string; total: number; hours: [string, number][] }[] {
  const days = new Map<string, number[]>();
  for (const c of arrivals) {
    const d = isoDay(c.at);
    days.set(d, [...(days.get(d) ?? []), new Date(c.at).getUTCHours()]);
  }
  return [...days].sort(([a], [b]) => a.localeCompare(b)).map(([day, hours]) => {
    const from = Math.min(...hours);
    const to = Math.max(...hours);
    return {
      day,
      total: hours.length,
      hours: Array.from({ length: to - from + 1 }, (_, i): [string, number] => [
        `${String(from + i).padStart(2, "0")}:00`,
        hours.filter((h) => h === from + i).length,
      ]),
    };
  });
}

/** Did they arrive on the day they said? Registered people only. */
export function saidVsArrived(people: AttendancePerson[], arrivals: Check[]): [string, number][] {
  const at = new Map(arrivals.map((c) => [c.personId, isoDay(c.at)]));
  const n = { early: 0, same: 0, late: 0, blank: 0 };
  for (const p of people) {
    const day = at.get(p.id);
    if (!day || p.walkIn) continue;
    if (!p.saidArrival) n.blank++;
    else n[day < p.saidArrival ? "early" : day > p.saidArrival ? "late" : "same"]++;
  }
  return ([
    ["Earlier than they said", n.early],
    ["The day they said", n.same],
    ["Later than they said", n.late],
    ["Not given", n.blank],
  ] as [string, number][]).filter(([, v]) => v > 0);
}

/** Checked in ÷ headcount. Null without a headcount. Can pass 1 when people come after the count. */
export const coverage = (checkedIn: number, headcount: number | null) => (headcount ? checkedIn / headcount : null);

export function sessionRow(s: AttendanceSession, people: AttendancePerson[], checks: Check[]) {
  const who = new Map(people.map((p) => [p.id, p]));
  const mine = checks.filter((c) => c.serviceId === s.id && who.has(c.personId));
  return {
    ...s,
    checkedIn: mine.length,
    self: mine.filter((c) => c.self).length,
    walkIns: mine.filter((c) => who.get(c.personId)!.walkIn).length,
    enteredLater: mine.filter((c) => time(c.savedAt) - time(c.at) > LATE_ENTRY_MS).length,
    coverage: coverage(mine.length, s.headcount),
    /** Minutes the session itself started after the plan (negative = early) */
    startDelay: s.startedAt ? Math.round((time(s.startedAt) - time(s.date)) / MIN) : null,
  };
}

const BIN = 15;
const FROM = -60;
const TO = 90;
/**
 * Check-ins per 15 minutes around the real start (the planned one if nobody tapped "Session
 * started"). The first and last bars also hold everyone earlier or later.
 */
export function arrivalCurve(s: AttendanceSession, checks: Check[]): [string, number][] {
  const start = time(s.startedAt ?? s.date);
  const bins = Array.from({ length: (TO - FROM) / BIN }, () => 0);
  for (const c of checks) {
    if (c.serviceId !== s.id) continue;
    const i = Math.floor(((time(c.at) - start) / MIN - FROM) / BIN);
    bins[Math.min(bins.length - 1, Math.max(0, i))]++;
  }
  return bins.map((n, i) => {
    const m = FROM + i * BIN;
    return [m === 0 ? "Start" : m < 0 ? `${-m} min before` : `${m} min after`, n];
  });
}

/** Of the people who said they'd be there that day, how many checked in to this session. */
export function saidTheydCome(s: AttendanceSession, people: AttendancePerson[], checks: Check[]) {
  const day = isoDay(s.date);
  const seen = new Set(checks.filter((c) => c.serviceId === s.id).map((c) => c.personId));
  const registered = people.filter((p) => !p.walkIn && !p.online);
  const said = registered.filter((p) => p.days?.includes(day));
  return {
    said: said.length,
    seen: said.filter((p) => seen.has(p.id)).length,
    noAnswer: registered.filter((p) => !p.days).length,
  };
}

/** Share of registered in-person people seen at least once, per group. */
export function seenBy(people: AttendancePerson[], checks: Check[], d: Dimension) {
  const seen = new Set(checks.map((c) => c.personId));
  const groups = new Map<string, { of: number; seen: number }>();
  for (const p of people) {
    if (p.walkIn || p.online) continue;
    const g = groups.get(dimValue(p, d)) ?? { of: 0, seen: 0 };
    g.of++;
    if (seen.has(p.id)) g.seen++;
    groups.set(dimValue(p, d), g);
  }
  return [...groups].map(([label, g]) => ({ label, ...g })).sort((a, b) => b.of - a.of);
}

/**
 * Following individuals from session to session: only honest when nearly everyone in the room
 * checked in, otherwise people who skipped the desk look like people who left. `rows` must be
 * unfiltered, because headcounts are.
 */
export function returning(rows: ReturnType<typeof sessionRow>[], checks: Check[]) {
  const good = (r?: (typeof rows)[number]) => !!r && (r.coverage ?? 0) >= GOOD_COVERAGE;
  const at = (id: string) => new Set(checks.filter((c) => c.serviceId === id).map((c) => c.personId));
  return rows.flatMap((r, i) => {
    const before = rows[i - 1];
    if (!good(r) || !good(before)) return [];
    const now = at(r.id);
    const previous = [...at(before.id)];
    if (!previous.length) return [];
    return [{ id: r.id, title: r.title, date: r.date, previous: previous.length, back: previous.filter((p) => now.has(p)).length }];
  });
}

/** People by the day of their last session, or null unless every counted-on session has good coverage. */
export function lastDaySeen(rows: ReturnType<typeof sessionRow>[], checks: Check[]): [string, number][] | null {
  const held = rows.filter((r) => r.checkedIn > 0);
  if (!held.length || held.some((r) => (r.coverage ?? 0) < GOOD_COVERAGE)) return null;
  const day = new Map(held.map((r) => [r.id, isoDay(r.date)]));
  const last = new Map<string, string>();
  for (const c of checks) {
    const d = day.get(c.serviceId);
    if (d && d > (last.get(c.personId) ?? "")) last.set(c.personId, d);
  }
  const counts = new Map<string, number>();
  for (const d of last.values()) counts.set(d, (counts.get(d) ?? 0) + 1);
  return [...counts].sort(([a], [b]) => a.localeCompare(b));
}
