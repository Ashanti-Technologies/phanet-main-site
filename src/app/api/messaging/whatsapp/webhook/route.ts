import { after, type NextRequest } from "next/server";
import { log } from "@/lib/logger";
import { verifyWhatsAppSignature } from "@/lib/messaging/providers/whatsapp";
import { handleInbound, type InboundMessage } from "@/lib/whatsapp-bot";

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

type WebhookValue = {
  contacts?: { wa_id: string; profile?: { name?: string } }[];
  messages?: InboundMessage[];
  statuses?: { id: string; status: string; errors?: { code: number; title: string }[] }[];
};

export async function POST(req: NextRequest) {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret) return new Response("Not configured", { status: 503 });

  const raw = await req.text();
  if (!verifyWhatsAppSignature(raw, req.headers.get("x-hub-signature-256"), secret)) {
    log.warn("whatsapp", "webhook rejected");
    return new Response("Invalid signature", { status: 401 });
  }

  const body = JSON.parse(raw) as { entry?: { changes?: { field: string; value: WebhookValue }[] }[] };
  for (const entry of body.entry ?? []) {
    for (const { field, value } of entry.changes ?? []) {
      if (field !== "messages") continue;
      for (const m of value.messages ?? []) {
        const name = value.contacts?.find((c) => c.wa_id === m.from)?.profile?.name;
        // Answer Meta now; Elim can take a few seconds and Meta retries slow webhooks.
        after(() => handleInbound(m, name));
      }
      // ponytail: statuses only logged until WhatsApp sends go through MessageLog (broadcast phase).
      for (const s of value.statuses ?? []) {
        if (s.status === "failed") log.warn("whatsapp", "message failed", { wamid: s.id, errors: s.errors });
      }
    }
  }
  return new Response("ok");
}
