// Pure analytics over an event's confirmed registrations. No Prisma: the client
// dashboard imports it to re-slice everything when filters change.
// Days and hours bucket in UTC, which is Ghana time (GMT, no daylight saving).
// Self-check: pnpm tsx scripts/event-analytics-check.ts
import {
  answerText,
  fieldAnswer,
  type Answers,
  type RegistrationField,
} from "@/lib/schemas/event-registration.schema";

type Payment = { state: string; amountDue: number; amountPaid: number; balance: number };

/** One person on a confirmed booking, without contact details (safe to send to the browser). */
export type AnalyticsRow = {
  id: string;
  registrationId: string;
  name: string;
  attendance: string;
  lifeStage: string;
  ageGroup: string;
  gender: string;
  country: string;
  region: string;
  memberStatus: string;
  relationship: string;
  tierName: string;
  payment: Payment;
  registeredAt: string;
  checkedInAt: string | null;
  personAnswers: Answers;
  bookingAnswers: Answers;
};

/** The charted / filterable dimensions, with the label blanks get. */
export const DIMENSIONS = {
  attendance: { title: "Attending", empty: "Not given" },
  lifeStage: { title: "Category", empty: "Not set" },
  ageGroup: { title: "Age group", empty: "Not given" },
  gender: { title: "Gender", empty: "Not given" },
  country: { title: "Country", empty: "Not given" },
  region: { title: "Region", empty: "Not given" },
  memberStatus: { title: "Member status", empty: "Not given" },
  relationship: { title: "Relationship", empty: "Not given" },
  tierName: { title: "Price", empty: "No price" },
} as const;
export type Dimension = keyof typeof DIMENSIONS;
export type Filters = Partial<Record<Dimension, string[]>>;

const BLANKS = new Set<string>(["Not set", "Not given", "No price"]);
export const isBlank = (label: string) => BLANKS.has(label);

export const titleCase = (v: string) => (v ? v.charAt(0) + v.slice(1).toLowerCase().replaceAll("_", " ") : "");

/** Server-side projection: drops contact fields and answers the dashboard never shows. */
export function toAnalyticsRow(
  r: Omit<AnalyticsRow, "registeredAt" | "checkedInAt" | "gender" | "memberStatus"> & {
    gender: string;
    memberStatus: string;
    registeredAt: Date;
    checkedInAt: Date | null;
  },
  fields: RegistrationField[],
): AnalyticsRow {
  const summary = fields.filter((f) => f.summary);
  const keep = (a: Answers) =>
    Object.fromEntries(summary.flatMap((f) => (a[f.id] === undefined ? [] : [[f.id, a[f.id]]])));
  return {
    id: r.id,
    registrationId: r.registrationId,
    name: r.name,
    attendance: r.attendance,
    lifeStage: r.lifeStage,
    ageGroup: r.ageGroup,
    gender: titleCase(r.gender),
    country: r.country,
    region: r.region,
    memberStatus: titleCase(r.memberStatus),
    relationship: r.relationship,
    tierName: r.tierName,
    payment: r.payment,
    registeredAt: r.registeredAt.toISOString(),
    checkedInAt: r.checkedInAt?.toISOString() ?? null,
    personAnswers: keep(r.personAnswers),
    bookingAnswers: keep(r.bookingAnswers),
  };
}

/** Anything carrying some of the dimensions: a registration, or a person seen at the event. */
type HasDims = Partial<Record<Dimension, string>>;

export const dimValue = (r: HasDims, d: Dimension) => r[d] || DIMENSIONS[d].empty;

export function applyFilters<T extends HasDims>(rows: T[], filters: Filters): T[] {
  const active = (Object.entries(filters) as [Dimension, string[]][]).filter(([, v]) => v.length);
  if (!active.length) return rows;
  return rows.filter((r) => active.every(([d, values]) => values.includes(dimValue(r, d))));
}

/** Count rows by a key, most common first, blanks ("Not set", …) always last. */
export function tally<T>(rows: T[], key: (r: T) => string, emptyLabel = "Not given"): [string, number][] {
  const counts = new Map<string, number>();
  for (const r of rows) {
    const k = key(r) || emptyLabel;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return [...counts.entries()].sort(
    (a, b) => Number(isBlank(a[0])) - Number(isBlank(b[0])) || b[1] - a[1],
  );
}

export const countBy = (rows: HasDims[], d: Dimension) => tally(rows, (r) => r[d] ?? "", DIMENSIONS[d].empty);

/** The top `n` answers, the rest folded into "N more", blanks kept (last). */
export function topN(counts: [string, number][], n: number): [string, number][] {
  const real = counts.filter(([k]) => !isBlank(k));
  if (real.length <= n) return counts;
  const rest = real.slice(n).reduce((s, [, c]) => s + c, 0);
  return [...real.slice(0, n), [`${real.length - n} more`, rest], ...counts.filter(([k]) => isBlank(k))];
}

/** Money across confirmed bookings (rows repeat per person, so dedupe by booking). Pesewa-safe. */
export function feeTotals(rows: { registrationId: string; payment: Omit<Payment, "state"> }[]) {
  const byBooking = new Map(rows.map((r) => [r.registrationId, r.payment]));
  let due = 0;
  let paid = 0;
  let paidBookings = 0;
  let charged = 0;
  for (const p of byBooking.values()) {
    due += Math.round(p.amountDue * 100);
    paid += Math.round(p.amountPaid * 100);
    if (p.amountDue > 0) charged++;
    if (p.amountDue > 0 && p.balance === 0) paidBookings++;
  }
  return { expected: due / 100, collected: paid / 100, charged, paidBookings };
}

const PAYMENT_LABELS: Record<string, string> = {
  paid: "Paid",
  overpaid: "Paid",
  partial: "Part paid",
  unpaid: "Unpaid",
  free: "Free",
};
/** Bookings (not people) by payment state. */
export const paymentCounts = (rows: AnalyticsRow[]) =>
  tally([...new Map(rows.map((r) => [r.registrationId, r.payment.state])).values()], (s) => PAYMENT_LABELS[s] ?? s);

const DAY = 86_400_000;
const dayKey = (d: Date | string) => new Date(d).toISOString().slice(0, 10);
const dayStart = (d: Date | string) => Date.parse(dayKey(d));

/**
 * People per sign-up day, zero-filled from the first sign-up to today (or the
 * event day, if earlier), plus the running total.
 */
export function signupSeries(rows: AnalyticsRow[], { now, eventDate }: { now: Date; eventDate: Date }) {
  if (!rows.length) return { days: [] as string[], daily: [] as number[], cumulative: [] as number[] };
  const perDay = new Map<number, number>();
  for (const r of rows) perDay.set(dayStart(r.registeredAt), (perDay.get(dayStart(r.registeredAt)) ?? 0) + 1);
  const first = Math.min(...perDay.keys());
  const last = Math.max(Math.max(...perDay.keys()), Math.min(dayStart(now), dayStart(eventDate)));
  // ponytail: capped at ~13 months of days; bucket by week if registration ever runs longer.
  const start = Math.max(first, last - 400 * DAY);
  const days: string[] = [];
  const daily: number[] = [];
  const cumulative: number[] = [];
  let total = [...perDay].filter(([d]) => d < start).reduce((s, [, n]) => s + n, 0);
  for (let d = start; d <= last; d += DAY) {
    const n = perDay.get(d) ?? 0;
    total += n;
    days.push(dayKey(new Date(d)));
    daily.push(n);
    cumulative.push(total);
  }
  return { days, daily, cumulative };
}

/** Another event's sign-ups: people per day, keyed by whole days before its event day. */
export type SignupCurve = { daysBefore: number; people: number }[];

export function toSignupCurve(signups: { at: Date; people: number }[], eventDate: Date): SignupCurve {
  const byDay = new Map<number, number>();
  for (const s of signups) {
    const before = Math.round((dayStart(eventDate) - dayStart(s.at)) / DAY);
    byDay.set(before, (byDay.get(before) ?? 0) + s.people);
  }
  return [...byDay].map(([daysBefore, people]) => ({ daysBefore, people }));
}

/** That curve's running total on each of this event's days, matched by days before the event. */
export function alignCurve(curve: SignupCurve, days: string[], eventDate: Date) {
  return days.map((day) => {
    const before = Math.round((dayStart(eventDate) - Date.parse(day)) / DAY);
    return curve.filter((c) => c.daysBefore >= before).reduce((s, c) => s + c.people, 0);
  });
}

/** Headline numbers. "Last 7 days" compares with the 7 days before that. */
export function kpis(rows: AnalyticsRow[], now: Date) {
  const bookings = new Set(rows.map((r) => r.registrationId)).size;
  const ago = (r: AnalyticsRow) => now.getTime() - Date.parse(r.registeredAt);
  const last7 = rows.filter((r) => ago(r) < 7 * DAY).length;
  const prev7 = rows.filter((r) => ago(r) >= 7 * DAY && ago(r) < 14 * DAY).length;
  const inPerson = rows.filter((r) => r.attendance !== "Online").length;
  return {
    people: rows.length,
    bookings,
    perBooking: bookings ? rows.length / bookings : 0,
    last7,
    prev7,
    weekDelta: prev7 ? ((last7 - prev7) / prev7) * 100 : last7 ? 100 : 0,
    inPerson,
    online: rows.length - inPerson,
    categoryKnown: rows.filter((r) => r.lifeStage && !isBlank(r.lifeStage)).length,
    checkedIn: rows.filter((r) => r.checkedInAt).length,
  };
}

/** Check-ins per hour of the day ("08:00"), across all event days. */
export function checkinsByHour(rows: AnalyticsRow[]): [string, number][] {
  const hours = new Map<number, number>();
  for (const r of rows) {
    if (!r.checkedInAt) continue;
    const h = new Date(r.checkedInAt).getUTCHours();
    hours.set(h, (hours.get(h) ?? 0) + 1);
  }
  if (!hours.size) return [];
  const from = Math.min(...hours.keys());
  const to = Math.max(...hours.keys());
  const out: [string, number][] = [];
  for (let h = from; h <= to; h++) out.push([`${String(h).padStart(2, "0")}:00`, hours.get(h) ?? 0]);
  return out;
}

export const TEXT_TYPES: RegistrationField["type"][] = ["text", "textarea", "phone"];

/** People per answer to a form question. Each ticked option counts once; dates sort by day. */
export function answerCounts(rows: AnalyticsRow[], f: RegistrationField): [string, number][] {
  if (f.type === "checkboxes" || f.type === "days" || f.type === "nights") {
    const counts = f.options.map((o): [string, number] => [
      o,
      rows.filter((r) => (fieldAnswer(r, f) as string[] | undefined)?.includes(o)).length,
    ]);
    // Days/nights read best in calendar order, with empty days showing as 0.
    if (f.type !== "checkboxes") return counts;
    return counts.filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  }
  if (f.type === "date") {
    return tally(rows, (r) => answerText(fieldAnswer(r, f)))
      .sort((a, b) => Number(isBlank(a[0])) - Number(isBlank(b[0])) || a[0].localeCompare(b[0]))
      .map(([d, n]) => [/^\d{4}-/.test(d) ? fmtDay(d) : d, n]);
  }
  if (f.type === "location") {
    // Where people come from, by region (the town list is in the CSV).
    return tally(rows, (r) => {
      const v = fieldAnswer(r, f);
      return Array.isArray(v) ? answerText([v[1] || "Region not given", v[2]]) : "";
    });
  }
  return tally(rows, (r) => answerText(fieldAnswer(r, f)));
}

const fmtDay = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
