// When event sessions accept check-ins, and small time helpers. Pure, so the
// check-in screens can import it. Times are Ghana time, which is UTC all year.
// Self-check: pnpm tsx scripts/attendance-check.ts
const MIN = 60_000;
const DAY = 86_400_000;

/** Staff check-in for a session opens this long before it starts; self check-in waits for the start. */
export const OPENS_BEFORE_MIN = 60;
/** Sessions saved without an end time are treated as this long. */
const DEFAULT_LENGTH_MIN = 180;
/** A saved tap may be this old (weak signal, paper sheets typed up after a few days of camp). */
export const MAX_LATE_MS = 7 * DAY;

export type SessionTimes = { id: string; date: Date; endsAt: Date | null };

export const sessionEnd = (s: Pick<SessionTimes, "date" | "endsAt">) =>
  s.endsAt ?? new Date(s.date.getTime() + DEFAULT_LENGTH_MIN * MIN);

/**
 * Opens an hour before the start, or when the previous session ends if that's
 * later (so someone in the 9am session isn't counted for the 11am one). Closes at its end.
 */
export function sessionWindow(s: SessionTimes, all: SessionTimes[]) {
  const start = s.date.getTime();
  const previousEnds = all
    .filter((o) => o.id !== s.id)
    .map((o) => sessionEnd(o).getTime())
    .filter((end) => end <= start);
  return {
    opens: new Date(Math.max(start - OPENS_BEFORE_MIN * MIN, ...previousEnds)),
    closes: sessionEnd(s),
  };
}

/** Sessions staff can check people in to now, earliest first. More than one = they run side by side. */
export function openSessions<T extends SessionTimes>(all: T[], now: Date): T[] {
  return all
    .filter((s) => {
      const w = sessionWindow(s, all);
      return w.opens <= now && now < w.closes;
    })
    .sort((a, b) => a.date.getTime() - b.date.getTime());
}

/**
 * Sessions people can check themselves in to now: only from the planned start, so anyone checked in
 * before it was seen by staff (early birds are rewarded, and the link works from anywhere).
 */
export const selfOpenSessions = <T extends SessionTimes>(all: T[], now: Date): T[] =>
  openSessions(all, now).filter((s) => s.date <= now);

/** The next session to start, which is when its self check-in opens. */
export const nextSession = <T extends SessionTimes>(all: T[], now: Date): T | null =>
  all.filter((s) => s.date > now).sort((a, b) => a.date.getTime() - b.date.getTime())[0] ?? null;

const dayStart = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());

/** Self check-in for arrival: from the first camp day to the end of the last. */
export function arrivalOpen(event: { date: Date; endDate: Date | null }, now: Date) {
  return now.getTime() >= dayStart(event.date) && now.getTime() < dayStart(event.endDate ?? event.date) + DAY;
}

/**
 * Staff may check in at any time, but are asked first when it's too soon: before the event's first
 * day for arrival, or more than an hour before a session.
 */
export function isEarly(s: { date: Date | string; isArrival: boolean }, now: Date) {
  const start = new Date(s.date);
  return now.getTime() < (s.isArrival ? dayStart(start) : start.getTime() - OPENS_BEFORE_MIN * MIN);
}

/** "21:40" → the last time the clock said that. Null when it isn't a time. */
export function lastTimeAt(hhmm: string, now: Date): Date | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm);
  if (!m) return null;
  const t = dayStart(now) + Number(m[1]) * 60 * MIN + Number(m[2]) * MIN;
  return new Date(t > now.getTime() ? t - DAY : t);
}

/** Check-ins can be corrected back to this long before the event's first day (helpers come early). */
const EARLIEST_BEFORE_MS = 14 * DAY;

/**
 * A corrected check-in time typed as "2026-12-29T16:30", in Ghana time whatever the device's zone.
 * Null when it isn't a time, is in the future, or is so long before the event it must be a typo.
 */
export function correctedTime(value: string, eventDate: Date, now: Date): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const at = new Date(`${value}:00Z`);
  const t = at.getTime();
  return t <= now.getTime() && t >= dayStart(eventDate) - EARLIEST_BEFORE_MS ? at : null;
}

/** People may say they arrived from the day before the event's first day (many travel in early). */
const arriveFrom = (eventDate: Date) => dayStart(eventDate) - DAY;

/** The days someone can say they arrived on, as "2026-12-29": up to today, never past the last day. */
export function arrivalDays(event: { date: Date; endDate: Date | null }, now: Date): string[] {
  const from = arriveFrom(event.date);
  const to = Math.min(dayStart(event.endDate ?? event.date), dayStart(now));
  return Array.from({ length: Math.max(0, (to - from) / DAY + 1) }, (_, i) => new Date(from + i * DAY).toISOString().slice(0, 10));
}

/** When someone says they arrived ("2026-12-29T16:30"). Null when it's in the future or not on one of those days. */
export function arrivedTime(value: string, event: { date: Date; endDate: Date | null }, now: Date): Date | null {
  return arrivalDays(event, now).includes(value.slice(0, 10)) ? correctedTime(value, event.date, now) : null;
}

/** "Session started" typed for a session: that session's day, even when it's entered days later. */
export const startedTime = (hhmm: string, sessionDate: Date, now: Date) =>
  lastTimeAt(hhmm, new Date(Math.min(now.getTime(), sessionDate.getTime() + DAY / 2)));

/** Too long after a session to be marking its start as "now". */
export const isPastStart = (sessionDate: Date | string, now: Date) =>
  now.getTime() > new Date(sessionDate).getTime() + DAY / 2;

const fmt = (o: Intl.DateTimeFormatOptions) => (d: Date | string) =>
  new Date(d).toLocaleString("en-GB", { ...o, timeZone: "UTC" });
/** "18:05" */
export const clock = fmt({ hour: "2-digit", minute: "2-digit" });
/** "Wed 30 Dec" */
export const dayLabel = fmt({ weekday: "short", day: "numeric", month: "short" });
