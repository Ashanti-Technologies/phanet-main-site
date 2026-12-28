// Self-check for bulk-message helpers: pnpm tsx scripts/messages-check.ts
import assert from "node:assert/strict";
import { emailBodyHtml, memberVars, segmentWhere, smsSegments } from "../src/lib/messaging/compose";

const base = { q: null, unitId: null, tagId: null, ageBucket: null, respectPreferences: true } as const;

// "All" never reaches members who have died, moved on or gone inactive.
assert.deepEqual(segmentWhere({ ...base, status: null }, "SMS").status, {
  notIn: ["DECEASED", "TRANSFERRED", "INACTIVE"],
});
// Picking a status on purpose still works.
assert.equal(segmentWhere({ ...base, status: "INACTIVE" }, "SMS").status, "INACTIVE");
// Opt-outs are respected per channel, and only people with an address are picked.
const email = segmentWhere({ ...base, status: null }, "EMAIL");
assert.deepEqual(email.email, { not: null });
assert.equal(email.notifyByEmail, true);
assert.equal(segmentWhere({ ...base, status: null, respectPreferences: false }, "SMS").notifyBySms, undefined);

// SMS billing.
assert.deepEqual(smsSegments(""), { length: 0, segments: 0, unicode: false });
assert.equal(smsSegments("a".repeat(160)).segments, 1);
assert.equal(smsSegments("a".repeat(161)).segments, 2);
assert.equal(smsSegments("a".repeat(306)).segments, 2);
assert.equal(smsSegments("a".repeat(307)).segments, 3);
assert.equal(smsSegments("€").length, 2);
assert.deepEqual(smsSegments("Ɛyɛ"), { length: 3, segments: 1, unicode: true });
assert.equal(smsSegments("ɛ".repeat(71)).segments, 2);

// Email bodies: typed text keeps its line breaks and is escaped; HTML passes through.
assert.equal(emailBodyHtml("Hi {{firstName}},\nSee you <soon>\n\nPastor"), "<p>Hi {{firstName}},<br>See you &lt;soon&gt;</p><p>Pastor</p>");
assert.equal(emailBodyHtml("<p>Hello</p>"), "<p>Hello</p>");
assert.equal(emailBodyHtml("Hi,\n\n<b>Bring a friend</b>\nand a Bible"), "<p>Hi,</p><p><b>Bring a friend</b><br>and a Bible</p>");

assert.equal(memberVars({ fullName: "Ama Mensah", preferredName: null }).firstName, "Ama");

console.log("messages-check: ok");
