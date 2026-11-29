/** Self-check for the WhatsApp helpers: pnpm tsx scripts/whatsapp-check.ts */
import assert from "node:assert";
import { createHmac } from "node:crypto";
import { toWhatsAppFormatting, verifyWhatsAppSignature } from "@/lib/messaging/providers/whatsapp";
import { inboundText, optKeyword } from "@/lib/whatsapp-bot";
import { chaptersForRegion } from "@/lib/whatsapp-tools";
import { hasWhatsAppConsent, toWaId } from "@/lib/whatsapp-consent";

const body = '{"entry":[]}';
const sig = `sha256=${createHmac("sha256", "s3cret").update(body).digest("hex")}`;
assert.ok(verifyWhatsAppSignature(body, sig, "s3cret"), "valid signature passes");
assert.ok(!verifyWhatsAppSignature(body, sig, "other"), "wrong secret fails");
assert.ok(!verifyWhatsAppSignature(body + " ", sig, "s3cret"), "tampered body fails");
assert.ok(!verifyWhatsAppSignature(body, null, "s3cret"), "missing header fails");

assert.equal(optKeyword("stop"), "STOP");
assert.equal(optKeyword(" Stop! "), "STOP");
assert.equal(optKeyword("START"), "START");
assert.equal(optKeyword("stop worrying"), null, "only the bare keyword opts out");

assert.equal(inboundText({ id: "1", from: "233", type: "text", text: { body: " hi " } }), "hi");
assert.equal(inboundText({ id: "1", from: "233", type: "button", button: { text: "Yes" } }), "Yes");
assert.equal(inboundText({ id: "1", from: "233", type: "image" }), null);

assert.equal(toWhatsAppFormatting("**Elim Hour** is at 9pm"), "*Elim Hour* is at 9pm");
assert.equal(toWhatsAppFormatting("## Events\nSee [our events](https://x.com/events)"), "*Events*\nSee our events: https://x.com/events");

const ch = ["Ashanti Chapter", "Central North Chapter", "Central South Chapter", "Bono Chapter", "North East Chapter", "Northern Chapter"];
assert.deepEqual(chaptersForRegion("Ashanti", ch), ["Ashanti Chapter"]);
assert.deepEqual(chaptersForRegion("Central", ch), ["Central North Chapter", "Central South Chapter"]);
assert.deepEqual(chaptersForRegion("Bono East", ch), ["Bono Chapter"]);
assert.deepEqual(chaptersForRegion("North East", ch), ["North East Chapter"], "North East isn't Northern");
assert.deepEqual(chaptersForRegion("Upper East", ch), []);

assert.equal(toWaId("024 123 4567"), "233241234567");
assert.equal(toWaId("+233241234567"), "233241234567");
assert.equal(toWaId("+44 7700 900123"), "447700900123", "foreign numbers need a +");
assert.equal(toWaId("12"), null);
const d = new Date();
assert.ok(hasWhatsAppConsent({ optedInAt: d, optedOutAt: null }));
assert.ok(!hasWhatsAppConsent({ optedInAt: d, optedOutAt: d }), "STOP wins");
assert.ok(!hasWhatsAppConsent(null));

console.log("whatsapp-check: ok");
