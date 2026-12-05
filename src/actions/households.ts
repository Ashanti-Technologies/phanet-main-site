"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/database";
import { requirePermission, requireOrgWide, scopeOf } from "@/lib/auth-guard";
import {
  householdCreateSchema,
  householdUpdateSchema,
  type HouseholdCreateInput,
  type HouseholdUpdateInput,
} from "@/lib/schemas/member.schema";
import { logAudit } from "@/lib/audit";
import { redactContact } from "@/lib/member-contact";
import { householdRow } from "@/lib/households";

/** Table rows; member contact fields are blanked without members.contact. */
export async function listHouseholds() {
  await requirePermission("read", "Household");
  const [households, contactScope] = await Promise.all([
    prisma.household.findMany({
      orderBy: { name: "asc" },
      include: {
        members: {
          orderBy: { fullName: "asc" },
          select: {
            id: true,
            fullName: true,
            preferredName: true,
            photoUrl: true,
            status: true,
            dob: true,
            email: true,
            phone: true,
            whatsapp: true,
            addressLine: true,
            user: { select: { id: true, email: true } },
            units: { select: { unitId: true, unit: { select: { name: true } } } },
          },
        },
      },
    }),
    scopeOf("read", "MemberContact"),
  ]);
  return households.map((h) =>
    householdRow({
      ...h,
      members: h.members.map((m) => {
        const { user, addressLine, ...rest } = redactContact(m, contactScope);
        return { ...rest, units: m.units.map((u) => u.unit.name) };
      }),
    }),
  );
}

/** Members to add to a household (same gate as assigning one). */
export async function searchMembersForHousehold(q: string) {
  await requireOrgWide("update", "Member");
  const trimmed = q.trim();
  if (trimmed.length < 2) return [];
  // Phone/email search only for those who may see them (no probing).
  const contactAll = (await scopeOf("read", "MemberContact")) === "all";
  const members = await prisma.member.findMany({
    where: {
      OR: [
        { fullName: { contains: trimmed, mode: "insensitive" } },
        { preferredName: { contains: trimmed, mode: "insensitive" } },
        ...(contactAll
          ? [
              { phone: { contains: trimmed } },
              { email: { contains: trimmed, mode: "insensitive" as const } },
            ]
          : []),
      ],
    },
    take: 15,
    orderBy: { fullName: "asc" },
    select: { id: true, fullName: true, householdId: true, household: { select: { name: true } } },
  });
  return members.map((m) => ({
    id: m.id,
    fullName: m.fullName,
    householdId: m.householdId,
    hint: m.household ? `In ${m.household.name}` : null,
  }));
}

export async function getHouseholdById(id: string) {
  await requirePermission("read", "Household");
  return prisma.household.findUnique({
    where: { id },
    include: {
      members: {
        orderBy: { fullName: "asc" },
        select: { id: true, fullName: true, photoUrl: true, status: true },
      },
    },
  });
}

export async function createHousehold(input: HouseholdCreateInput) {
  const session = await requirePermission("create", "Household");
  const data = householdCreateSchema.parse(input);
  const household = await prisma.household.create({ data });
  await logAudit({
    action: "household.create",
    subject: "Household",
    subjectId: household.id,
    actorId: session.user.id,
  });
  revalidatePath("/admin/members/households");
  return { success: true, data: household };
}

export async function updateHousehold(input: HouseholdUpdateInput) {
  const session = await requirePermission("update", "Household");
  const data = householdUpdateSchema.parse(input);
  const household = await prisma.household.update({
    where: { id: data.id },
    data: {
      name: data.name,
      addressLine: data.addressLine,
      city: data.city,
      region: data.region,
      notes: data.notes,
    },
  });
  await logAudit({
    action: "household.update",
    subject: "Household",
    subjectId: household.id,
    actorId: session.user.id,
  });
  revalidatePath("/admin/members/households");
  return { success: true, data: household };
}

export async function deleteHousehold(id: string) {
  const session = await requirePermission("delete", "Household");
  await prisma.household.delete({ where: { id } });
  await logAudit({
    action: "household.delete",
    subject: "Household",
    subjectId: id,
    actorId: session.user.id,
  });
  revalidatePath("/admin/members/households");
  return { success: true };
}

export async function assignMemberToHousehold(memberId: string, householdId: string | null) {
  const session = await requireOrgWide("update", "Member");
  const member = await prisma.member.update({
    where: { id: memberId },
    data: { householdId },
  });
  await logAudit({
    action: "member.assign_household",
    subject: "Member",
    subjectId: memberId,
    actorId: session.user.id,
    meta: { householdId },
  });
  revalidatePath("/admin/members/households");
  revalidatePath(`/admin/members/${memberId}`);
  return { success: true, data: member };
}
