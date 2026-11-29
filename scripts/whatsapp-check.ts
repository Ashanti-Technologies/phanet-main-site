/** Self-check for the WhatsApp helpers: pnpm tsx scripts/whatsapp-check.ts */
import assert from "node:assert";
import { createHmac } from "node:crypto";
import { toWhatsAppFormatting, verifyWhatsAppSignature } from "@/lib/messaging/providers/whatsapp";
import { inboundText, optKeyword } from "@/lib/whatsapp-bot";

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

console.log("whatsapp-check: ok");
