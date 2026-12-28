"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/database";
import { requirePermission } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";
import {
  prayerRequestUpdateSchema,
  type PrayerRequestUpdateInput,
} from "@/lib/schemas";

export type PrayerStatus = "NEW" | "IN_PRAYER" | "PRAYED" | "ARCHIVED";

/** One page of one status tab, plus the count behind every tab. */
export async function getAdminPrayerRequests({
  status = "NEW",
  q = "",
  page = 1,
  pageSize = 25,
}: { status?: PrayerStatus; q?: string; page?: number; pageSize?: number } = {}) {
  await requirePermission("read", "PrayerRequest");
  const search = q
    ? {
        OR: [
          { content: { contains: q, mode: "insensitive" as const } },
          { name: { contains: q, mode: "insensitive" as const } },
          { email: { contains: q, mode: "insensitive" as const } },
          { phone: { contains: q } },
        ],
      }
    : {};
  const where = { status, ...search };
  const [items, total, groups] = await Promise.all([
    prisma.prayerRequest.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.prayerRequest.count({ where }),
    prisma.prayerRequest.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);
  const counts: Record<PrayerStatus, number> = { NEW: 0, IN_PRAYER: 0, PRAYED: 0, ARCHIVED: 0 };
  for (const g of groups) counts[g.status] = g._count._all;
  return { items, total, counts };
}

export async function updatePrayerRequest(input: PrayerRequestUpdateInput) {
  await requirePermission("update", "PrayerRequest");
  const data = prayerRequestUpdateSchema.parse(input);
  const now = new Date();

  const prayer = await prisma.prayerRequest.update({
    where: { id: data.id },
    data: {
      status: data.status,
      // Left out = keep the note (status buttons don't send one).
      adminNote: data.adminNote === undefined ? undefined : data.adminNote || null,
      prayedAt: data.status === "PRAYED" ? now : undefined,
      archivedAt: data.status === "ARCHIVED" ? now : undefined,
    },
  });
  await logAudit({
    action: "prayer_request.update",
    subject: "PrayerRequest",
    subjectId: prayer.id,
    meta: { status: prayer.status, noteChanged: data.adminNote !== undefined },
  });

  revalidatePath("/admin/prayer-requests");
  return { success: true, data: prayer };
}

export async function deletePrayerRequest(id: string) {
  await requirePermission("delete", "PrayerRequest");
  const prayer = await prisma.prayerRequest.delete({ where: { id } });
  await logAudit({ action: "prayer_request.delete", subject: "PrayerRequest", subjectId: id });
  revalidatePath("/admin/prayer-requests");
  return { success: true, data: prayer };
}
