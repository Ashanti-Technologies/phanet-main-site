// Self-check for event analytics math. Run: pnpm tsx scripts/event-analytics-check.ts
import assert from "node:assert/strict";
import {
  alignCurve,
  applyFilters,
  countBy,
  feeTotals,
  kpis,
  paymentCounts,
  signupSeries,
  toSignupCurve,
  topN,
  type AnalyticsRow,
} from "../src/lib/event-analytics";

const row = (over: Partial<AnalyticsRow>): AnalyticsRow => ({
  id: Math.random().toString(36),
  registrationId: "b1",
  name: "Ama",
  attendance: "In person",
  lifeStage: "Not set",
  ageGroup: "Adult",
  gender: "Female",
  country: "Ghana",
  region: "Ashanti",
  memberStatus: "Member",
  relationship: "Registrant",
  tierName: "",
  payment: { state: "free", amountDue: 0, amountPaid: 0, balance: 0 },
  registeredAt: "2026-11-01T09:00:00.000Z",
  checkedInAt: null,
  personAnswers: {},
  bookingAnswers: {},
  ...over,
});

// Blanks sort last even when they're the biggest group.
const rows = [
  row({}),
  row({}),
  row({}),
  row({ lifeStage: "SHS student", registrationId: "b2" }),
  row({ lifeStage: "Tertiary student", registrationId: "b3", attendance: "Online" }),
];
assert.deepEqual(countBy(rows, "lifeStage"), [
  ["SHS student", 1],
  ["Tertiary student", 1],
  ["Not set", 3],
]);
assert.deepEqual(countBy(rows, "tierName").map(([k]) => k), ["No price"]);

// Filters match blank labels and combine with AND.
assert.equal(applyFilters(rows, { lifeStage: ["Not set"] }).length, 3);
assert.equal(applyFilters(rows, { lifeStage: ["SHS student", "Tertiary student"], attendance: ["Online"] }).length, 1);
assert.equal(applyFilters(rows, { lifeStage: [] }).length, 5);

// Top N folds the tail, keeps blanks last.
assert.deepEqual(
  topN([["A", 5], ["B", 4], ["C", 3], ["D", 2], ["Not given", 9]], 2),
  [["A", 5], ["B", 4], ["2 more", 5], ["Not given", 9]],
);

// Daily series: zero-filled, running total, runs to today when before the event.
const s = signupSeries(
  [row({ registeredAt: "2026-11-01T23:30:00Z" }), row({ registeredAt: "2026-11-03T01:00:00Z" }), row({ registeredAt: "2026-11-03T10:00:00Z" })],
  { now: new Date("2026-11-05T12:00:00Z"), eventDate: new Date("2026-12-20T00:00:00Z") },
);
assert.deepEqual(s.days, ["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05"]);
assert.deepEqual(s.daily, [1, 0, 2, 0, 0]);
assert.deepEqual(s.cumulative, [1, 1, 3, 3, 3]);
// …and stops at the event day once it has passed.
const past = signupSeries([row({ registeredAt: "2026-11-01T09:00:00Z" })], {
  now: new Date("2027-01-10T00:00:00Z"),
  eventDate: new Date("2026-11-03T00:00:00Z"),
});
assert.equal(past.days.at(-1), "2026-11-03");
assert.deepEqual(signupSeries([], { now: new Date(), eventDate: new Date() }).days, []);

// Last edition lines up by days before the event.
const curve = toSignupCurve(
  [
    { at: new Date("2025-12-10T08:00:00Z"), people: 2 }, // 10 days before
    { at: new Date("2025-12-18T08:00:00Z"), people: 3 }, // 2 days before
  ],
  new Date("2025-12-20T00:00:00Z"),
);
assert.deepEqual(
  alignCurve(curve, ["2026-12-05", "2026-12-10", "2026-12-17", "2026-12-18"], new Date("2026-12-20T00:00:00Z")),
  [0, 2, 2, 5],
);

// Money and payment states count bookings once, not per person.
const paid = { state: "paid", amountDue: 100.1, amountPaid: 100.1, balance: 0 };
const part = { state: "partial", amountDue: 200, amountPaid: 50, balance: 150 };
const money = [row({ registrationId: "x", payment: paid }), row({ registrationId: "x", payment: paid }), row({ registrationId: "y", payment: part })];
assert.deepEqual(feeTotals(money), { expected: 300.1, collected: 150.1, charged: 2, paidBookings: 1 });
assert.deepEqual(paymentCounts(money), [["Paid", 1], ["Part paid", 1]]);

// KPIs: week-on-week, party size, category coverage.
const k = kpis(
  [
    row({ registeredAt: "2026-11-09T00:00:00Z", registrationId: "a" }),
    row({ registeredAt: "2026-11-09T00:00:00Z", registrationId: "a", lifeStage: "SHS student" }),
    row({ registeredAt: "2026-11-02T00:00:00Z", registrationId: "b", attendance: "Online" }),
  ],
  new Date("2026-11-10T00:00:00Z"),
);
assert.equal(k.people, 3);
assert.equal(k.bookings, 2);
assert.equal(k.perBooking, 1.5);
assert.equal(k.last7, 2);
assert.equal(k.prev7, 1);
assert.equal(k.weekDelta, 100);
assert.equal(k.online, 1);
assert.equal(k.categoryKnown, 1);

console.log("✓ event analytics checks passed");
