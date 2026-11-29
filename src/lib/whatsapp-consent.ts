import { prisma } from "@/lib/database";
import { normalizeGhanaPhone } from "@/lib/messaging/utils";

/**
 * WhatsApp consent is per number (whatsapp_contact), whichever form gave it.
 * Only messages *we* start need it; replying to someone who wrote in doesn't.
 */

/** Digits-only wa_id for a typed phone number (local numbers are taken as Ghanaian). */
export function toWaId(phone: string | null | undefined): string | null {
  const digits = normalizeGhanaPhone(phone)?.replace(/\D/g, "");
  return digits && digits.length >= 8 ? digits : null;
}

export function hasWhatsAppConsent(c: { optedInAt: Date | null; optedOutAt: Date | null } | null | undefined): boolean {
  return Boolean(c?.optedInAt && !c.optedOutAt);
}

/** Record a yes (tick / START) or a no (untick / STOP). No-op for numbers we can't parse. */
export async function setWhatsAppConsent(phone: string | null | undefined, agreed: boolean, name?: string | null) {
  const waId = toWaId(phone);
  if (!waId) return;
  const now = new Date();
  await prisma.whatsAppContact.upsert({
    where: { waId },
    create: { waId, name: name ?? null, ...(agreed ? { optedInAt: now } : { optedOutAt: now }) },
    update: agreed ? { optedInAt: now, optedOutAt: null } : { optedOutAt: now },
  });
}

/**
 * Set consent from a settings toggle, only when it actually changed, so saving
 * an unrelated field doesn't move the consent date. `undefined` = untouched.
 */
export async function syncWhatsAppConsent(phone: string | null | undefined, wanted: boolean | undefined, name?: string | null) {
  const waId = toWaId(phone);
  if (wanted === undefined || !waId) return;
  const contact = await prisma.whatsAppContact.findUnique({ where: { waId } });
  if (hasWhatsAppConsent(contact) !== wanted) await setWhatsAppConsent(phone, wanted, name);
}

/** The wa_ids among `phones` that have agreed to WhatsApp messages. */
export async function consentedWaIds(phones: (string | null | undefined)[]): Promise<Set<string>> {
  const ids = [...new Set(phones.map(toWaId).filter((id): id is string => !!id))];
  if (!ids.length) return new Set();
  const rows = await prisma.whatsAppContact.findMany({
    where: { waId: { in: ids }, optedInAt: { not: null }, optedOutAt: null },
    select: { waId: true },
  });
  return new Set(rows.map((r) => r.waId));
}
