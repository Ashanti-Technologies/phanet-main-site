/** Self-check for the automatic-message guards: pnpm tsx scripts/system-templates-check.ts */
import assert from "node:assert";
import { systemTemplateProblem as p } from "@/lib/messaging/system-templates";

assert.ok(p("event_reminder_sms", null), "required can't be deleted");
assert.ok(p("event_reminder_sms", { name: "x", channel: "SMS" }), "required can't be renamed");
assert.ok(p("event_reminder_sms", { name: "event_reminder_sms", channel: "EMAIL" }), "required keeps its channel");
assert.ok(p(null, { name: "event_reminder_sms", channel: "EMAIL" }), "create with wrong channel");
assert.equal(p("event_reminder_sms", { name: "event_reminder_sms", channel: "SMS" }), null, "editing wording is fine");
assert.equal(p(null, { name: "event_reminder_sms", channel: "SMS" }), null, "setting it up is fine");
assert.equal(p("birthday_default", null), null, "birthday can be deleted (turns it off)");
assert.ok(p("birthday_default", { name: "bday", channel: "EMAIL" }), "birthday can't be renamed");
assert.equal(p("birthday_default", { name: "birthday_default", channel: "SMS" }), null, "birthday may switch channel");
assert.equal(p("my_template", null), null, "custom templates unaffected");
console.log("✓ system template guards");
