/**
 * Self-check for Ask (src/lib/admin-ask.ts): each admin is offered only the
 * read-only tools their access covers. Run: pnpm tsx scripts/ask-check.ts
 */
import assert from "node:assert/strict";
import { toolsFor } from "@/lib/admin-ask";
import { analyze, weekOf, type Fact } from "@/lib/ask-analytics";
import { ASK_PATTERN, DONE_PATTERN, LINK_DAYS, LINK_PATTERN, linkExpiresAt } from "@/lib/whatsapp-admin";
import { ALL } from "@/lib/rbac";

const names = (permissions: string[], unitId: string | null = null) =>
  toolsFor({ userId: "u", grants: permissions.length ? [{ permissions, unitId }] : [] })
    .map((t) => t.name)
    .sort();

assert.deepEqual(names([]), [], "no grants, no tools");
assert.equal(names([ALL]).length, 7, "Super Admin gets every tool");
assert.deepEqual(names(["events.view"]), ["event_analyze", "event_registrations", "list_events"]);
assert.deepEqual(names(["content.view"]), [], "seeing events on the site isn't seeing registrations");
assert.deepEqual(names(["finance.view"]), ["giving_summary"]);
assert.deepEqual(names(["finance.view"], "unit1"), [], "finance is org-wide only");
assert.deepEqual(names(["events.view"], "unit1"), [], "registrations are org-wide only");
assert.deepEqual(names(["members.view"], "unit1"), ["member_analyze"], "members narrow to the unit");
assert.deepEqual(names(["care.view"], "unit1"), ["guest_stats"], "guests narrow to the unit");
assert.deepEqual(names(["services.view"]), ["service_attendance"]);

assert.ok(ASK_PATTERN.test("/ask how many?") && ASK_PATTERN.test("/ASK x"));
assert.ok(!ASK_PATTERN.test("ask the pastor") && !ASK_PATTERN.test("/asking"));
assert.ok(LINK_PATTERN.test("link ABCD2345") && !LINK_PATTERN.test("link me to the camp"));
assert.ok(DONE_PATTERN.test("/done") && DONE_PATTERN.test("/Elim") && !DONE_PATTERN.test("done") && !DONE_PATTERN.test("/done with that"));

// analyze(): filters, multi-valued dims, cross-tabs, sums, lists
const facts: Fact[] = [
  { values: { gender: "Female", region: "Ashanti", food: ["Vegetarian"], notes: "" }, numbers: { fee: 100 }, item: { name: "Ama" } },
  { values: { gender: "Female", region: "Greater Accra", food: ["Vegetarian", "Halal"], notes: "Late" }, numbers: { fee: 50 }, item: { name: "Efua" } },
  { values: { gender: "Male", region: "Ashanti", food: [], notes: "" }, numbers: { fee: 100 }, item: { name: "Kofi" } },
];
const dims = ["gender", "region", "food", "notes"];
const ok = <T,>(r: T) => r as Extract<T, { matched: number }> & { groups?: Record<string, unknown>[]; list?: Record<string, unknown>[] };

assert.equal(ok(analyze(facts, dims, {})).matched, 3);
assert.equal(ok(analyze(facts, dims, { filters: { gender: ["female"] } })).matched, 2, "filters are case-insensitive");
assert.equal(ok(analyze(facts, dims, { filters: { food: "Halal" } })).matched, 1, "multi-valued match, single string ok");
assert.equal(ok(analyze(facts, dims, { filters: { notes: ["(any)"] } })).matched, 1, "(any) = answered");
assert.equal(ok(analyze(facts, dims, { filters: { food: ["Not given"] } })).matched, 1, "empty list = not given");
const byFood = ok(analyze(facts, dims, { groupBy: ["food"] })).groups!;
assert.deepEqual(byFood[0], { food: "Vegetarian", count: 2, percent: 66.67 }, "a person counts in each of their values");
const cross = ok(analyze(facts, dims, { groupBy: ["region", "gender"], sum: "fee" })).groups!;
assert.deepEqual(cross[0], { region: "Ashanti", gender: "Female", count: 1, percent: 33.33, sum_fee: 100 });
assert.equal(cross.length, 3);
const listed = ok(analyze(facts, dims, { filters: { region: ["Ashanti"] }, list: true, show: ["food"] })).list!;
assert.deepEqual(listed[1], { name: "Kofi", region: "Ashanti", food: "Not given" });
const miss = analyze(facts, dims, { filters: { region: ["Kumasi"] } }) as { matched: number; unmatchedFilters: Record<string, { available: string[] }> };
assert.equal(miss.matched, 0);
assert.deepEqual(miss.unmatchedFilters.region.available.sort(), ["Ashanti", "Greater Accra"], "unmatched filters offer real values");
assert.ok("error" in analyze(facts, dims, { groupBy: ["phone"] }), "unknown dimensions are rejected");
assert.ok("error" in analyze(facts, dims, { sum: "notes" }), "only numbers can be summed");
assert.equal(weekOf(new Date("2026-11-29T10:00:00Z")), "2026-11-23", "weeks start Monday");

const linked = new Date("2026-01-01T00:00:00Z");
assert.equal(linkExpiresAt(linked).getTime() - linked.getTime(), LINK_DAYS * 86_400_000);

console.log("✓ ask checks passed");
