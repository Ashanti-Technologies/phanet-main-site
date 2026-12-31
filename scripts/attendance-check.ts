// Self-check for check-in windows and attendance analytics. Run: pnpm tsx scripts/attendance-check.ts
import assert from "node:assert/strict";
import { arrivalDays, arrivalOpen, arrivedTime, correctedTime, isEarly, lastTimeAt, nextSession, openSessions, selfOpenSessions, startedTime } from "../src/lib/check-in-window";
import {
  arrivalCurve, arrivalsByDay, headline, lastDaySeen, plannedDays, returning, saidTheydCome, saidVsArrived, seenBy, sessionRow,
  type AttendancePerson, type AttendanceSession, type Check,
} from "../src/lib/attendance-analytics";
import type { RegistrationField } from "../src/lib/schemas/event-registration.schema";

const d = (s: string) => new Date(`${s}:00Z`);
const s = (id: string, from: string, to: string | null) => ({ id, date: d(from), endsAt: to ? d(to) : null });
const open = (all: ReturnType<typeof s>[], at: string) => openSessions(all, d(at)).map((x) => x.id);

// ---- windows
const day = [
  s("a", "2026-12-31T09:00", "2026-12-31T11:00"),
  s("b", "2026-12-31T11:00", "2026-12-31T13:00"), // back to back
  s("teens", "2026-12-31T16:00", "2026-12-31T18:00"),
  s("adults", "2026-12-31T16:00", "2026-12-31T18:00"), // side by side
  s("crossover", "2026-12-31T21:00", "2027-01-01T01:30"), // past midnight
  s("noend", "2027-01-01T10:00", null),
];
assert.deepEqual(open(day, "2026-12-31T07:59"), []);
assert.deepEqual(open(day, "2026-12-31T08:00"), ["a"]);
assert.deepEqual(open(day, "2026-12-31T10:59"), ["a"]); // b waits for a to end
assert.deepEqual(open(day, "2026-12-31T11:00"), ["b"]);
assert.deepEqual(open(day, "2026-12-31T13:00"), []);
assert.deepEqual(open(day, "2026-12-31T15:30"), ["teens", "adults"]);
assert.deepEqual(open(day, "2027-01-01T00:45"), ["crossover"]);
assert.deepEqual(open(day, "2027-01-01T01:30"), []);
assert.deepEqual(open(day, "2027-01-01T12:59"), ["noend"]);
assert.deepEqual(open(day, "2027-01-01T13:00"), []);
// Self check-in waits for the start; before it only staff can check people in.
const selfOpen = (at: string) => selfOpenSessions(day, d(at)).map((x) => x.id);
assert.deepEqual(selfOpen("2026-12-31T08:59"), []);
assert.deepEqual(selfOpen("2026-12-31T09:00"), ["a"]);
assert.deepEqual(selfOpen("2026-12-31T11:00"), ["b"]);
assert.deepEqual(selfOpen("2026-12-31T15:59"), []);
assert.deepEqual(selfOpen("2026-12-31T16:00"), ["teens", "adults"]);
assert.deepEqual(selfOpen("2027-01-01T01:30"), []);
assert.equal(nextSession(day, d("2026-12-31T13:30"))?.id, "teens");
assert.equal(nextSession(day, d("2026-12-31T08:30"))?.id, "a"); // staff are in already, self isn't
assert.equal(nextSession(day, d("2027-01-02T00:00")), null);

const camp = { date: d("2026-12-30T12:00"), endDate: d("2027-01-03T00:00") };
assert.equal(arrivalOpen(camp, d("2026-12-29T23:59")), false);
assert.equal(arrivalOpen(camp, d("2026-12-30T00:00")), true);
assert.equal(arrivalOpen(camp, d("2027-01-03T23:59")), true);
assert.equal(arrivalOpen(camp, d("2027-01-04T00:00")), false);

// Staff are asked before checking in ahead of time.
assert.equal(isEarly({ date: d("2026-12-30T09:00"), isArrival: true }, d("2026-12-29T23:59")), true);
assert.equal(isEarly({ date: d("2026-12-30T09:00"), isArrival: true }, d("2026-12-30T00:00")), false); // any time that day
assert.equal(isEarly({ date: "2026-12-30T15:00:00.000Z", isArrival: false }, d("2026-12-30T13:59")), true);
assert.equal(isEarly({ date: "2026-12-30T15:00:00.000Z", isArrival: false }, d("2026-12-30T14:00")), false); // an hour before

assert.equal(lastTimeAt("21:40", d("2027-01-01T00:20"))?.toISOString(), "2026-12-31T21:40:00.000Z");
assert.equal(lastTimeAt("00:10", d("2027-01-01T00:20"))?.toISOString(), "2027-01-01T00:10:00.000Z");
assert.equal(lastTimeAt("9:5", d("2027-01-01T00:20")), null);

// A session's real start, typed two days later, lands on the session's own day.
assert.equal(startedTime("15:20", d("2026-12-30T15:00"), d("2027-01-01T18:00"))?.toISOString(), "2026-12-30T15:20:00.000Z");
assert.equal(startedTime("14:50", d("2026-12-30T15:00"), d("2027-01-01T18:00"))?.toISOString(), "2026-12-30T14:50:00.000Z");
assert.equal(startedTime("00:10", d("2026-12-31T21:30"), d("2027-01-02T09:00"))?.toISOString(), "2027-01-01T00:10:00.000Z");

// Correcting a check-in: the day before is fine, the future and typos aren't.
const fix = (v: string) => correctedTime(v, camp.date, d("2026-12-30T08:00"))?.toISOString() ?? null;
assert.equal(fix("2026-12-29T16:30"), "2026-12-29T16:30:00.000Z");
assert.equal(fix("2026-12-30T08:00"), "2026-12-30T08:00:00.000Z");
assert.equal(fix("2026-12-30T08:01"), null);
assert.equal(fix("2025-12-29T16:30"), null);
assert.equal(fix("2026-12-32T16:30"), null);
assert.equal(fix("16:30"), null);

// Saying when you arrived: the day before camp up to today, and never past the last day.
const campDays = ["2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"];
assert.deepEqual(arrivalDays(camp, d("2026-12-30T20:00")), campDays.slice(0, 2));
assert.deepEqual(arrivalDays(camp, d("2027-01-03T23:59")), campDays);
assert.deepEqual(arrivalDays(camp, d("2027-01-09T10:00")), campDays);
const arrived = (v: string) => arrivedTime(v, camp, d("2026-12-30T20:00"))?.toISOString() ?? null;
assert.equal(arrived("2026-12-29T16:30"), "2026-12-29T16:30:00.000Z");
assert.equal(arrived("2026-12-30T20:00"), "2026-12-30T20:00:00.000Z");
for (const bad of ["2026-12-28T23:59", "2026-12-30T20:01", "2026-12-31T09:00", "2026-12-29T", "2026-12-29T25:00", ""]) assert.equal(arrived(bad), null, bad);

// ---- analytics
const person = (id: string, over: Partial<AttendancePerson> = {}): AttendancePerson => ({
  id, walkIn: false, online: false, lifeStage: "", ageGroup: "Adult", gender: "Female", memberStatus: "Member",
  relationship: "Registrant", days: ["2026-12-30", "2026-12-31"], saidArrival: "2026-12-30", ...over,
});
const people = [
  person("p1"),
  person("p2", { ageGroup: "Teen", days: ["2026-12-31"], saidArrival: "2026-12-31" }),
  person("p3", { days: null, saidArrival: null }),
  person("p4"), // never seen
  person("on", { online: true }),
  person("w", { walkIn: true, days: null, saidArrival: null, relationship: "Walk-in" }),
];
const session = (id: string, date: string, over: Partial<AttendanceSession> = {}): AttendanceSession => ({
  id, title: id, isArrival: false, date: d(date).toISOString(), endsAt: null, startedAt: null, headcount: null, ...over,
});
const check = (serviceId: string, personId: string, at: string, over: Partial<Check> = {}): Check => ({
  serviceId, personId, at: d(at).toISOString(), savedAt: d(at).toISOString(), self: false, ...over,
});
const arrivals = [
  check("arr", "p1", "2026-12-30T14:10"), check("arr", "p2", "2026-12-30T16:00"), check("arr", "p3", "2026-12-31T09:00"), check("arr", "w", "2026-12-30T14:50"),
];
const one = session("s1", "2026-12-30T18:00", { startedAt: d("2026-12-30T18:40").toISOString(), headcount: 3 });
const two = session("s2", "2026-12-31T18:00", { headcount: 3 });
const checks = [
  ...arrivals,
  check("s1", "p1", "2026-12-30T18:35", { savedAt: d("2026-12-30T19:30").toISOString() }),
  check("s1", "p3", "2026-12-30T18:45", { self: true }),
  check("s1", "w", "2026-12-30T16:00"),
  check("s2", "p1", "2026-12-31T18:00"), check("s2", "p2", "2026-12-31T21:00"), check("s2", "on", "2026-12-31T18:05"),
];

assert.deepEqual(headline(people, checks), { expected: 4, seen: 3, walkIns: 1, onlineCame: 1 });
assert.deepEqual(arrivalsByDay(arrivals), [
  { day: "2026-12-30", total: 3, hours: [["14:00", 2], ["15:00", 0], ["16:00", 1]] },
  { day: "2026-12-31", total: 1, hours: [["09:00", 1]] },
]);
assert.deepEqual(saidVsArrived(people, arrivals), [["Earlier than they said", 1], ["The day they said", 1], ["Not given", 1]]);

const rows = [one, two].map((x) => sessionRow(x, people, checks));
assert.equal(rows[0].checkedIn, 3);
assert.deepEqual([rows[0].self, rows[0].walkIns, rows[0].enteredLater, rows[0].startDelay, rows[0].coverage], [1, 1, 1, 40, 1]);
assert.equal(rows[1].startDelay, null);
assert.equal(sessionRow({ ...one, headcount: null }, people, checks).coverage, null);
assert.equal(sessionRow({ ...one, headcount: 0 }, people, checks).coverage, null);

// Curve follows the real start (18:40), and the ends collect everyone earlier or later.
const curve = Object.fromEntries(arrivalCurve(one, checks));
assert.deepEqual([curve["60 min before"], curve["15 min before"], curve["Start"]], [1, 1, 1]);
assert.equal(Object.fromEntries(arrivalCurve(two, checks))["75 min after"], 1);

// Walk-ins and online registrants never enter the rate.
assert.deepEqual(saidTheydCome(two, people, checks), { said: 3, seen: 2, noAnswer: 1 });
assert.deepEqual(seenBy(people, checks, "ageGroup"), [{ label: "Adult", of: 3, seen: 2 }, { label: "Teen", of: 1, seen: 1 }]);

// Returning / last day: only with 90% coverage on both sides.
assert.deepEqual(returning(rows, checks).map((r) => [r.previous, r.back]), [[3, 1]]);
const patchy = [rows[0], sessionRow({ ...two, headcount: 10 }, people, checks)];
assert.deepEqual(returning(patchy, checks), []);
assert.equal(lastDaySeen(patchy, checks), null);
assert.deepEqual(lastDaySeen(rows, checks), [["2026-12-30", 2], ["2026-12-31", 3]]);

const fields = [{ id: "camp_days", type: "days", options: [] }] as unknown as RegistrationField[];
assert.deepEqual(
  plannedDays({ personAnswers: {}, bookingAnswers: { camp_days: ["Day 2 · Thu 31 Dec", "Day 5 · Sun 3 Jan"], arrival_date: "2026-12-31" } }, fields, camp),
  { days: ["2026-12-31", "2027-01-03"], saidArrival: "2026-12-31" },
);
assert.deepEqual(plannedDays({ personAnswers: {}, bookingAnswers: {} }, fields, camp), { days: null, saidArrival: null });

console.log("✓ attendance checks passed");
