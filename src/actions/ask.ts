"use server";

import { revalidatePath } from "next/cache";
import { askAdmin, type AskResult } from "@/lib/admin-ask";
import { assertNotPreviewing, getAbilityContext, requirePermission, requireSuperAdmin } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";
import { prisma } from "@/lib/database";
import { track } from "@/lib/posthog-server";
import { askHistorySchema } from "@/lib/schemas/ask.schema";
import { createLinkCode } from "@/lib/whatsapp-admin";

/** Ask a data question. Read-only; tools follow the admin's own access (or the previewed user's). */
export async function askData(history: unknown): Promise<AskResult | { error: string }> {
  await requirePermission("access", "AdminPanel");
  const parsed = askHistorySchema.safeParse(history);
  if (!parsed.success) return { error: "Please type a question." };
  const ctx = await getAbilityContext();
  const result = await askAdmin(ctx, parsed.data, "web");
  track("admin_ask", ctx.userId, { channel: "web", sources: result.sources });
  return result;
}

/** One-time code the admin sends from their phone to link it. */
export async function startWhatsAppLink(): Promise<{ code: string }> {
  const session = await requirePermission("access", "AdminPanel");
  await assertNotPreviewing();
  return { code: await createLinkCode(session.user.id) };
}

export async function unlinkWhatsApp() {
  const session = await requirePermission("access", "AdminPanel");
  await assertNotPreviewing();
  await prisma.whatsAppContact.updateMany({ where: { userId: session.user.id }, data: { userId: null, linkedAt: null } });
  revalidatePath("/admin/ask");
}

/** Super Admins: cut off another admin's WhatsApp access to Ask. */
export async function revokeWhatsAppLink(waId: string) {
  await requireSuperAdmin();
  await assertNotPreviewing();
  const contact = await prisma.whatsAppContact.findUnique({ where: { waId }, select: { userId: true } });
  if (!contact?.userId) return;
  await prisma.whatsAppContact.update({ where: { waId }, data: { userId: null, linkedAt: null } });
  await logAudit({ action: "whatsapp_link.revoke", subject: "User", subjectId: contact.userId });
  revalidatePath("/admin/ask");
}
