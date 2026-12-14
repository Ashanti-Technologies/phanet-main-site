"use server";

import { prisma } from "@/lib/database";
import { requirePermission } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";
import {
  churchUnitCreateSchema,
  churchUnitUpdateSchema,
  type ChurchUnitCreateInput,
  type ChurchUnitUpdateInput,
} from "@/lib/schemas";
import { revalidatePath } from "next/cache";

/**
 * Get all church unit options (Public)
 */
export async function getChurchUnits(activeOnly = true) {
  return prisma.churchUnitOption.findMany({
    where: activeOnly ? { isActive: true } : {},
    orderBy: { order: "asc" },
  });
}

/**
 * Create a new church unit option (Admin only)
 */
export async function createChurchUnit(data: ChurchUnitCreateInput) {
  await requirePermission("create", "ChurchUnit");

  const validated = churchUnitCreateSchema.parse(data);

  // Get max order
  const maxOrder = await prisma.churchUnitOption.aggregate({
    _max: { order: true },
  });

  const churchUnit = await prisma.churchUnitOption.create({
    data: {
      name: validated.name,
      isActive: validated.isActive,
      kind: validated.kind,
      order: validated.order ?? (maxOrder._max.order ?? 0) + 1,
    },
  });

  await logAudit({ action: "church_unit.create", subject: "ChurchUnit", subjectId: churchUnit.id, meta: { name: churchUnit.name, kind: churchUnit.kind } });
  revalidatePath("/admin/settings/church-units");

  return { success: true, churchUnit };
}

/**
 * Update a church unit option (Admin only)
 */
export async function updateChurchUnit(data: ChurchUnitUpdateInput) {
  await requirePermission("update", "ChurchUnit");

  const validated = churchUnitUpdateSchema.parse(data);
  const { id, ...updateData } = validated;

  const churchUnit = await prisma.churchUnitOption.update({
    where: { id },
    data: {
      ...(updateData.name && { name: updateData.name }),
      ...(typeof updateData.isActive === "boolean" && {
        isActive: updateData.isActive,
      }),
      ...(typeof updateData.order === "number" && { order: updateData.order }),
      ...(updateData.kind && { kind: updateData.kind }),
    },
  });

  await logAudit({ action: "church_unit.update", subject: "ChurchUnit", subjectId: id, meta: updateData });
  revalidatePath("/admin/settings/church-units");
  revalidatePath("/new-here"); // chapter list on the guest form

  return { success: true, churchUnit };
}

/**
 * Delete a church unit option (Admin only)
 */
export async function deleteChurchUnit(id: string) {
  await requirePermission("delete", "ChurchUnit");

  const deleted = await prisma.churchUnitOption.delete({
    where: { id },
  });
  await logAudit({ action: "church_unit.delete", subject: "ChurchUnit", subjectId: id, meta: { name: deleted.name } });

  revalidatePath("/admin/settings/church-units");

  return { success: true };
}

/**
 * Reorder church unit options (Admin only)
 */
export async function reorderChurchUnits(orderedIds: string[]) {
  await requirePermission("update", "ChurchUnit");

  await prisma.$transaction(
    orderedIds.map((id, index) =>
      prisma.churchUnitOption.update({
        where: { id },
        data: { order: index },
      })
    )
  );
  await logAudit({ action: "church_unit.reorder", subject: "ChurchUnit", meta: { orderedIds } });

  revalidatePath("/admin/settings/church-units");

  return { success: true };
}
