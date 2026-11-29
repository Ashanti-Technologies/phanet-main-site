import { createHmac, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { log } from "@/lib/logger";

/**
 * WhatsApp Cloud API webhook (Meta app → WhatsApp → Configuration).
 * GET  = Meta's subscribe handshake, checked against WHATSAPP_VERIFY_TOKEN.
 * POST = incoming messages / delivery statuses, signed with WHATSAPP_APP_SECRET.
 */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const token = process.env.WHATSAPP_VERIFY_TOKEN;
  if (token && p.get("hub.mode") === "subscribe" && p.get("hub.verify_token") === token) {
    return new Response(p.get("hub.challenge") ?? "", { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

export async function POST(req: NextRequest) {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret) return new Response("Not configured", { status: 503 });

  const raw = await req.text();
  const expected = Buffer.from(`sha256=${createHmac("sha256", secret).update(raw).digest("hex")}`);
  const got = Buffer.from(req.headers.get("x-hub-signature-256") ?? "");
  if (got.length !== expected.length || !timingSafeEqual(got, expected)) {
    log.warn("whatsapp", "webhook rejected");
    return new Response("Invalid signature", { status: 401 });
  }

  // ponytail: log only — no WhatsApp sending exists yet, so there's no MessageLog
  // row to update. Wire statuses/replies in when the WhatsApp channel is built.
  for (const entry of JSON.parse(raw).entry ?? []) {
    for (const change of entry.changes ?? []) {
      const v = change.value ?? {};
      log.info("whatsapp", "webhook", {
        field: change.field,
        messages: v.messages?.length ?? 0,
        statuses: v.statuses?.map((s: { id: string; status: string }) => `${s.id}:${s.status}`),
      });
    }
  }
  return new Response("ok");
}
