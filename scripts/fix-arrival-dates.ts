// One-off: move impossible arrival dates (e.g. 30 Nov for a camp starting 30 Dec) to the date people meant.
// Also puts the allowed range on the event's arrival question. The old date is kept in the booking's
// answers (ARRIVAL_WAS_ID) so the "missing details" reminder can tell them; it goes when they next save.
// Dry run by default:
//   pnpm tsx scripts/fix-arrival-dates.ts <event-slug> [--apply]
import assert from "node:assert/strict";
import {
  ARRIVAL_DATE_ID,
  arrivalRange,
  eventDayOptions,
  parseRegistrationFields,
  withEventDayOptions,
} from "../src/lib/schemas/event-registration.schema";

const apply = process.argv.includes("--apply");
const slug = process.argv.slice(2).find((a) => !a.startsWith("--"));

/** The date they meant, or null when it's already fine / can't be worked out. */
function correctedArrival(value: string, firstCampDay: string | undefined, start: Date, end: Date): string | null {
  const { minDate, maxDate } = arrivalRange(start, end);
  const inRange = (d: string) => d >= minDate && d <= maxDate;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || inRange(value)) return null;
  // Same day number in the event's first month, then its last.
  for (const d of [start, end]) {
    const candidate = `${d.toISOString().slice(0, 7)}-${value.slice(8)}`;
    if (inRange(candidate)) return candidate;
  }
  const i = firstCampDay ? eventDayOptions("days", start, end).indexOf(firstCampDay) : -1;
  return i < 0 ? null : new Date(start.getTime() + i * 86_400_000).toISOString().slice(0, 10);
}

// Self-check; runs before touching anything.
const camp = [new Date("2026-12-30T00:00:00Z"), new Date("2027-01-03T00:00:00Z")] as const;
const cases: [string, string | undefined, string | null][] = [
  ["2026-11-29", undefined, "2026-12-29"],
  ["2026-11-30", undefined, "2026-12-30"],
  ["2026-12-01", "Day 3 · Fri 1 Jan", "2027-01-01"],
  ["2026-01-01", "Day 3 · Fri 1 Jan", "2027-01-01"],
  ["2026-10-19", "Day 1 · Wed 30 Dec", "2026-12-30"],
  ["2026-10-19", undefined, null],
  ["2026-12-27", undefined, null], // early arrival: allowed
  ["2026-12-31", undefined, null],
  ["2027-01-03", undefined, null],
];
for (const [value, day, want] of cases) assert.equal(correctedArrival(value, day, ...camp), want, value);
console.log("date rule: ok");

async function main() {
  if (!slug) return console.log("Give an event slug to look at its bookings.");
  const { prisma } = await import("../src/lib/database");
  const { ARRIVAL_WAS_ID } = await import("../src/lib/missing-details");
  try {
    const event = await prisma.event.findUniqueOrThrow({
      where: { slug },
      select: { id: true, title: true, date: true, endDate: true, registrationFields: true },
    });
    const end = event.endDate ?? event.date;
    const { minDate, maxDate } = arrivalRange(event.date, end);
    console.log(`${event.title}: arrival allowed ${minDate} to ${maxDate}`);

    const regs = await prisma.eventRegistration.findMany({
      where: { eventId: event.id },
      orderBy: { createdAt: "asc" },
      select: { id: true, answers: true, updatedAt: true, registrant: { select: { fullName: true } } },
    });
    const updates = regs.flatMap((r) => {
      const answers = (r.answers ?? {}) as Record<string, unknown>;
      const from = answers[ARRIVAL_DATE_ID];
      if (typeof from !== "string") return [];
      const days = answers.camp_days;
      const firstDay = Array.isArray(days) ? String(days[0]) : undefined;
      const to = correctedArrival(from, firstDay, event.date, end);
      if (!to) {
        if (from < minDate || from > maxDate) console.log(`  LEFT ALONE ${from}  ${r.registrant.fullName}`);
        return [];
      }
      console.log(`  ${from} → ${to}  ${r.registrant.fullName}${firstDay ? `  (first camp day: ${firstDay})` : ""}`);
      return [{ ...r, answers: { ...answers, [ARRIVAL_DATE_ID]: to, [ARRIVAL_WAS_ID]: from } }];
    });
    console.log(`${updates.length} booking(s) to correct`);
    if (!apply) return console.log("Dry run. Re-run with --apply to write.");

    const fields = withEventDayOptions(parseRegistrationFields(event.registrationFields), event.date, event.endDate);
    await prisma.$transaction(
      async (tx) => {
        if (fields.length) await tx.event.update({ where: { id: event.id }, data: { registrationFields: fields } });
        for (const u of updates) {
          // Skipped if they edited it since we read it.
          const { count } = await tx.eventRegistration.updateMany({
            where: { id: u.id, updatedAt: u.updatedAt },
            data: { answers: u.answers as object },
          });
          if (!count) console.log(`  skipped (just edited): ${u.registrant.fullName}`);
        }
      },
      { timeout: 120_000, maxWait: 15_000 },
    );
    console.log("Done.");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
