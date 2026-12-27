// Self-check for missing booking details. No database needed for these rules.
// Run: pnpm tsx scripts/missing-details-check.ts
import assert from "node:assert/strict";
import { ARRIVAL_WAS_ID, bookingDetails, itemsHtml, itemsShort, needsReminder } from "../src/lib/missing-details";
import { DEFAULT_REGISTRATION_FIELDS, withEventDayOptions, type RegistrationField } from "../src/lib/schemas/event-registration.schema";

const fields = withEventDayOptions(
  [
    ...DEFAULT_REGISTRATION_FIELDS,
    { id: "camp_days", label: "Which days will you be at camp?", type: "days", required: true, scope: "booking", summary: true, inPersonOnly: true, options: [] },
  ] as RegistrationField[],
  new Date("2026-12-30T00:00:00Z"),
  new Date("2027-01-03T00:00:00Z"),
);
const DAY1 = ["Day 1 · Wed 30 Dec"];
const person = (o: Record<string, unknown> = {}, m: Record<string, unknown> = {}) => ({
  relationship: "SELF", attendance: "IN_PERSON", ageGroup: "ADULT", countryId: "gh", answers: {}, ...o,
  member: { fullName: "Ama Mensah", gender: "FEMALE", phanetProfile: { lifeStage: "OTHER" }, ...m },
});
const full = { arrival_date: "2026-12-30", camp_days: DAY1 };
const details = (answers: unknown, ...attendees: ReturnType<typeof person>[]) => bookingDetails({ answers, attendees }, fields);
const labels = (items: ReturnType<typeof details>) => items.map((i) => i.label);

// Complete booking: nothing to say (optional questions aren't chased).
assert.deepEqual(details(full, person()), []);
assert.equal(needsReminder([], null), false);

// Blank and out-of-range required answers.
assert.deepEqual(labels(details({ arrival_date: "2026-12-30" }, person())), ["Which days will you be at camp?"]);
assert.deepEqual(labels(details({ ...full, arrival_date: "2026-11-30" }, person())), ["Arrival date"]);
// Following online: no travel or camp-day questions.
assert.deepEqual(details({}, person({ attendance: "ONLINE" })), []);

// People: category missing, with and without a profile row.
const kofi = person({ relationship: "CHILD" }, { fullName: "Kofi <b>Mensah", phanetProfile: null });
const noCat = person({}, { phanetProfile: { lifeStage: null } });
assert.equal(itemsShort(details(full, person(), kofi)), "Category (Kofi)");
assert.equal(itemsShort(details(full, noCat, kofi)), "Category (2 people)");
assert.equal(itemsShort(details(full, noCat)), "Category");
assert.match(itemsHtml(details(full, kofi)), /Category<\/strong> for Kofi &lt;b&gt;Mensah/);

// Guests answer camp days themselves, falling back to the booking's.
assert.deepEqual(details(full, person(), person({ relationship: "GUEST" })), []);
assert.deepEqual(details({ arrival_date: "2026-12-30" }, person({ relationship: "GUEST", answers: { camp_days: DAY1 } })).filter((i) => i.who), []);

// Gender: their own profile page, or staff for someone else (then no message).
assert.match(itemsHtml(details(full, person({}, { gender: null }))), /me\/profile\/edit/);
const staffOnly = details(full, person({ relationship: "CHILD" }, { gender: null }));
assert.equal(staffOnly.length, 1);
assert.equal(needsReminder(staffOnly, null), false);

// Corrected date: told once, not again.
const corrected = details({ ...full, [ARRIVAL_WAS_ID]: "2026-11-30" }, person());
assert.equal(itemsShort(corrected), "Arrival date (now Wed 30 Dec)");
assert.match(itemsHtml(corrected), /changed Mon 30 Nov to Wed 30 Dec/);
assert.equal(needsReminder(corrected, null), true);
assert.equal(needsReminder(corrected, new Date()), false);
assert.equal(needsReminder(details({ ...full, [ARRIVAL_WAS_ID]: "2026-11-30" }, noCat), new Date()), true);

console.log("missing details: ok");
process.exit(0); // importing the lib opens a DB pool
