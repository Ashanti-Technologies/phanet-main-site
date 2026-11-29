import { createHmac, timingSafeEqual } from "node:crypto";
import type { SendResult } from "../types";
import { retryableError, retryableStatus } from "../utils";

/**
 * WhatsApp Cloud API (Meta). Env: WHATSAPP_ACCESS_TOKEN (System User token),
 * WHATSAPP_PHONE_NUMBER_ID. Free-form text only reaches people who messaged us
 * in the last 24h; anything else needs an approved template.
 */
const GRAPH_URL = "https://graph.facebook.com/v24.0";
/** WhatsApp's text message limit. */
const MAX_TEXT = 4096;

export function whatsappConfigured(): boolean {
  return Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
}

/** Send a free-form text to a wa_id / E.164 number (inside the 24h window). */
export async function sendWhatsAppText(to: string, body: string): Promise<SendResult> {
  const recipient = to.replace(/\D/g, "");
  if (!whatsappConfigured()) {
    return { ok: false, retryable: true, recipient, provider: "whatsapp", error: "WhatsApp is not configured" };
  }
  try {
    const res = await fetch(`${GRAPH_URL}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: recipient,
        type: "text",
        text: { body: body.slice(0, MAX_TEXT), preview_url: true },
      }),
      signal: AbortSignal.timeout(15_000),
    });
    const json = (await res.json().catch(() => null)) as {
      messages?: { id: string }[];
      error?: { message?: string; code?: number };
    } | null;
    if (!res.ok) {
      return {
        ok: false,
        retryable: retryableStatus(res.status),
        recipient,
        provider: "whatsapp",
        error: `WhatsApp ${res.status}: ${json?.error?.message ?? "unknown error"} (${json?.error?.code ?? "-"})`,
      };
    }
    return { ok: true, recipient, provider: "whatsapp", providerRef: json?.messages?.[0]?.id };
  } catch (err) {
    return { ok: false, retryable: retryableError(err), recipient, provider: "whatsapp", error: String(err) };
  }
}

/**
 * Blue ticks + "typing…" on their message. Meta clears the indicator when we
 * reply, or after 25s. Best-effort: a failure here must not block the reply.
 */
export async function showTyping(wamid: string): Promise<void> {
  if (!whatsappConfigured()) return;
  await fetch(`${GRAPH_URL}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      status: "read",
      message_id: wamid,
      typing_indicator: { type: "text" },
    }),
    signal: AbortSignal.timeout(5_000),
  }).catch(() => {});
}

/** Meta signs webhook bodies with the app secret: X-Hub-Signature-256 = "sha256=<hex>". */
export function verifyWhatsAppSignature(rawBody: string, header: string | null, appSecret: string): boolean {
  const expected = Buffer.from(`sha256=${createHmac("sha256", appSecret).update(rawBody).digest("hex")}`);
  const got = Buffer.from(header ?? "");
  return got.length === expected.length && timingSafeEqual(got, expected);
}

/** WhatsApp uses *bold*, not markdown's **bold**, and has no headings. */
export function toWhatsAppFormatting(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, "*$1*")
    .replace(/^#{1,6}\s+(.+)$/gm, "*$1*")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, "$1: $2")
    .trim();
}
