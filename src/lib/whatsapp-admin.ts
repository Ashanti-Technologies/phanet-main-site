import { randomBytes } from "node:crypto";
import { askAdmin } from "@/lib/admin-ask";
import { logAudit } from "@/lib/audit";
import { prisma } from "@/lib/database";
import { loadGrants } from "@/lib/rbac/access";
import { toWhatsAppFormatting } from "@/lib/messaging/providers/whatsapp";
import { track } from "@/lib/posthog-server";

/**
 * Admin questions over WhatsApp. An admin links their number from Ask on the
 * admin site (signed in, 2FA rules applied) by sending us a one-time code from
 * that phone. WhatsApp vouches for the sender's number, so after that, "/ask …"
 * from the number runs with that admin's current grants (re-read every time,
 * so removing their access takes effect at once). Links expire after
 * LINK_DAYS; the admin can unlink and a Super Admin can revoke from Ask.
 */

const LINK_PREFIX = "whatsapp-link:";
const LINK_TTL_MS = 15 * 60 * 1000;
/** A linked number stops working this many days after linking. */
export const LINK_DAYS = 30;

export const linkExpiresAt = (linkedAt: Date) => new Date(linkedAt.getTime() + LINK_DAYS * 86_400_000);

/** Contacts whose admin link is still live. */
export const liveLinkWhere = () => ({
  userId: { not: null },
  linkedAt: { gt: new Date(Date.now() - LINK_DAYS * 86_400_000) },
});
// No 0/O/1/I: easy to read off a screen.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export const LINK_PATTERN = /^LINK\s+([A-Z0-9]{8})$/i;
export const ASK_PATTERN = /^\/ask\b/i;

/** What we store instead of an admin answer, so data never sits in the chat log. */
export const ADMIN_ANSWER_PLACEHOLDER = "[Admin data answer, not stored]";

/** A fresh one-time code for `userId` (replaces any earlier one). */
export async function createLinkCode(userId: string): Promise<string> {
  const bytes = randomBytes(8);
  const code = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
  await prisma.verification.deleteMany({ where: { identifier: { startsWith: LINK_PREFIX }, value: userId } });
  await prisma.verification.create({
    data: {
      id: randomBytes(16).toString("hex"),
      identifier: LINK_PREFIX + code,
      value: userId,
      expiresAt: new Date(Date.now() + LINK_TTL_MS),
    },
  });
  return code;
}

/** Handle "LINK <code>" from `waId`. Returns the reply. */
export async function linkFromWhatsApp(waId: string, text: string): Promise<string> {
  const code = LINK_PATTERN.exec(text)?.[1]?.toUpperCase();
  const row = code
    ? await prisma.verification.findFirst({ where: { identifier: LINK_PREFIX + code, expiresAt: { gt: new Date() } } })
    : null;
  if (!row) return "That link code isn't valid or has expired. Get a new one from Ask in the PHANET admin site.";
  await prisma.verification.delete({ where: { id: row.id } });
  if ((await loadGrants(row.value)).length === 0) return "This account doesn't have admin access.";

  await prisma.$transaction([
    // One number per admin: drop any earlier link first (userId is unique).
    prisma.whatsAppContact.updateMany({ where: { userId: row.value }, data: { userId: null, linkedAt: null } }),
    prisma.whatsAppContact.update({ where: { waId }, data: { userId: row.value, linkedAt: new Date() } }),
  ]);
  await logAudit({ actorId: row.value, action: "whatsapp_link.create", subject: "User", subjectId: row.value });
  return `✅ Linked for ${LINK_DAYS} days. Start a message with */ask* to look up PHANET data, e.g. _/ask how many people registered for the next camp?_\n\nAnswers are read-only and follow your admin access. Unlink any time from Ask on the admin site.`;
}

/** Handle "/ask …" from a contact. Returns the reply. */
export async function askFromWhatsApp(
  contact: { waId: string; userId: string | null; linkedAt: Date | null },
  text: string,
): Promise<string> {
  if (!contact.userId) {
    return "Admin questions only work from a linked number. Open Ask in the PHANET admin site and choose \"Use on WhatsApp\".";
  }
  if (!contact.linkedAt || linkExpiresAt(contact.linkedAt) < new Date()) {
    await prisma.whatsAppContact.update({ where: { waId: contact.waId }, data: { userId: null, linkedAt: null } });
    return `Your WhatsApp link has expired (links last ${LINK_DAYS} days). Link again from Ask in the PHANET admin site.`;
  }
  const grants = await loadGrants(contact.userId);
  if (grants.length === 0) return "Your admin access has ended, so I can't look that up.";

  const question = text.replace(ASK_PATTERN, "").trim();
  if (!question) return "What would you like to know? E.g. _/ask how many new guests this month?_";

  // Each /ask stands alone: answers aren't stored, so there's no history to use.
  const { answer, sources } = await askAdmin({ userId: contact.userId, grants }, [{ role: "user", content: question }], "whatsapp");
  track("admin_ask", contact.userId, { channel: "whatsapp", sources });
  return toWhatsAppFormatting(answer);
}
