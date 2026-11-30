"use server";

import { revalidatePath } from "next/cache";
import { assertNotPreviewing, requirePermission, requireSuperAdmin } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";
import { prisma } from "@/lib/database";
import { createLinkCode, endAskSession } from "@/lib/whatsapp-admin";

/** One-time code the admin sends from their phone to link it. */
export async function startWhatsAppLink(): Promise<{ code: string }> {
  const session = await requirePermission("access", "AdminPanel");
  await assertNotPreviewing();
  return { code: await createLinkCode(session.user.id) };
}

export async function unlinkWhatsApp() {
  const session = await requirePermission("access", "AdminPanel");
  await assertNotPreviewing();
  const linked = await prisma.whatsAppContact.findUnique({ where: { userId: session.user.id }, select: { waId: true } });
  if (!linked) return;
  await prisma.whatsAppContact.update({ where: { waId: linked.waId }, data: { userId: null, linkedAt: null } });
  await endAskSession(linked.waId);
  revalidatePath("/admin/settings");
}

/** Super Admins: cut off another admin's WhatsApp access to Ask. */
export async function revokeWhatsAppLink(waId: string) {
  await requireSuperAdmin();
  await assertNotPreviewing();
  const contact = await prisma.whatsAppContact.findUnique({ where: { waId }, select: { userId: true } });
  if (!contact?.userId) return;
  await prisma.whatsAppContact.update({ where: { waId }, data: { userId: null, linkedAt: null } });
  await endAskSession(waId);
  await logAudit({ action: "whatsapp_link.revoke", subject: "User", subjectId: contact.userId });
  revalidatePath("/admin/users/whatsapp");
}
