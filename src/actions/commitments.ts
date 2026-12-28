"use server";

import { log } from "@/lib/logger";
import { prisma } from "@/lib/database";
import {
  requireAdmin,
  requireAuth,
  requirePermission,
  getSessionOrNull,
  scopeOf,
} from "@/lib/auth-guard";
import {
  commitmentCreateSchema,
  commitmentStatusUpdateSchema,
  commitmentFiltersSchema,
  manualFinanceUpdateSchema,
  type CommitmentCreateInput,
  type CommitmentStatusUpdateInput,
  type ManualFinanceUpdateInput,
} from "@/lib/schemas";
import { revalidatePath } from "next/cache";
import { logAudit } from "@/lib/audit";
import { Prisma } from "@/app/generated/prisma/client";
import { sendAdminNotification, sendDonorConfirmation } from "@/lib/email";
import { getPostHogClient } from "@/lib/posthog-server";

export type CommitmentWithRelations = Prisma.CommitmentGetPayload<{
  include: {
    project: true;
    user: true;
  };
}>;

/**
 * Create a new commitment (Authenticated users only)
 */
export async function createCommitment(data: CommitmentCreateInput) {
  const session = await requireAuth();

  const validated = commitmentCreateSchema.parse(data);

  // Check if project exists and is active
  const project = await prisma.project.findUnique({
    where: { id: validated.projectId },
  });

  if (!project || project.status !== "ACTIVE") {
    throw new Error("Project not found or not accepting contributions");
  }

  // For single sponsor mode, check if already has a confirmed commitment
  if (project.fundingMode === "SINGLE_SPONSOR") {
    const existingCommitment = await prisma.commitment.findFirst({
      where: {
        projectId: validated.projectId,
        status: "CONFIRMED",
      },
    });

    if (existingCommitment) {
      throw new Error("This project already has a sponsor");
    }
  }

  const commitment = await prisma.commitment.create({
    data: {
      projectId: validated.projectId,
      userId: session.user.id,
      fullName: validated.fullName,
      email: validated.email,
      phone: validated.phone || null,
      whatsapp: validated.whatsapp || null,
      address: validated.address || null,
      country: validated.country,
      churchUnit: validated.churchUnit || null,
      amountCommitted: new Prisma.Decimal(validated.amountCommitted),
      isAnonymous: validated.isAnonymous,
      status: "PENDING",
    },
    include: {
      project: true,
    },
  });

  await logAudit({ action: "commitment.create", subject: "Commitment", subjectId: commitment.id, actorId: session.user.id, meta: { projectId: commitment.projectId, amount: validated.amountCommitted } });

  // Send notification emails
  try {
    await sendAdminNotification(commitment);
    await sendDonorConfirmation(commitment);
  } catch (error) {
    log.error("commitments", "notification emails failed", { commitmentId: commitment.id, err: error });
  }

  // Track server-side commitment creation
  const posthog = getPostHogClient();
  posthog.capture({
    distinctId: session.user.id,
    event: "commitment_created",
    properties: {
      commitment_id: commitment.id,
      project_id: commitment.projectId,
      project_title: commitment.project.title,
      amount: Number(commitment.amountCommitted),
      country: commitment.country,
      is_anonymous: commitment.isAnonymous,
      has_church_unit: !!commitment.churchUnit,
      funding_mode: commitment.project.fundingMode,
    },
  });
  posthog.identify({
    distinctId: session.user.id,
    properties: {
      email: session.user.email,
      name: session.user.name,
    },
  });

  revalidatePath(`/projects/${validated.projectId}`);
  revalidatePath("/admin/projects");

  return { success: true, commitment };
}

/**
 * Get commitments by project (Admin only)
 */
export async function getCommitmentsByProject(
  projectId: string,
  input: Record<string, unknown> = {}
) {
  await requireAdmin();
  await requirePermission("read", "Commitment");
  const filters = commitmentFiltersSchema.parse(input);

  const where: Prisma.CommitmentWhereInput = { projectId };

  if (filters.status.length) {
    where.status = { in: filters.status };
  }

  // Contact details need their own permission (see CLAUDE.md, Access control).
  const canSeeContact = (await scopeOf("read", "MemberContact")) === "all";

  if (filters.search) {
    where.OR = [
      { fullName: { contains: filters.search, mode: "insensitive" } },
      // Searching by an address you can't see would still confirm it exists.
      ...(canSeeContact ? [{ email: { contains: filters.search, mode: "insensitive" as const } }] : []),
    ];
  }

  const { page, limit } = filters;
  const skip = (page - 1) * limit;
  const dir = filters.sort?.desc ? "desc" : "asc";
  const orderBy: Prisma.CommitmentOrderByWithRelationInput =
    filters.sort?.id === "name"
      ? { fullName: dir }
      : filters.sort?.id === "amount"
        ? { amountCommitted: dir }
        : { createdAt: filters.sort ? dir : "desc" };

  const [rows, total] = await Promise.all([
    prisma.commitment.findMany({ where, orderBy, skip, take: limit }),
    prisma.commitment.count({ where }),
  ]);
  const commitments = canSeeContact
    ? rows
    : rows.map((c) => ({ ...c, email: "", phone: null, whatsapp: null, address: null }));

  return {
    commitments,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

/** Pledge counts and pledged amounts for one project, by status (Admin only). */
export async function getPledgeTotals(projectId: string) {
  await requirePermission("read", "Commitment");
  const groups = await prisma.commitment.groupBy({
    by: ["status"],
    where: { projectId },
    _count: true,
    _sum: { amountCommitted: true },
  });
  const of = (status: "PENDING" | "CONFIRMED" | "CANCELLED") => {
    const g = groups.find((x) => x.status === status);
    return { count: g?._count ?? 0, amount: g?._sum.amountCommitted?.toNumber() ?? 0 };
  };
  return { pending: of("PENDING"), confirmed: of("CONFIRMED"), cancelled: of("CANCELLED") };
}

/**
 * Get commitments for current user
 */
export async function getMyCommitments() {
  const session = await getSessionOrNull();

  if (!session?.user) {
    return [];
  }

  return prisma.commitment.findMany({
    where: { userId: session.user.id },
    include: {
      project: {
        select: { id: true, title: true, status: true },
      },
    },
    orderBy: { createdAt: "desc" },
  });
}

/**
 * Update commitment status (Admin only)
 */
export async function updateCommitmentStatus(
  data: CommitmentStatusUpdateInput
) {
  await requireAdmin();
  await requirePermission("update", "Commitment");

  const validated = commitmentStatusUpdateSchema.parse(data);

  const before = await prisma.commitment.findUnique({ where: { id: validated.id }, select: { status: true } });
  const commitment = await prisma.commitment.update({
    where: { id: validated.id },
    data: { status: validated.status },
    include: {
      project: true,
    },
  });
  await logAudit({ action: "commitment.status", subject: "Commitment", subjectId: commitment.id, meta: { from: before?.status, to: validated.status } });

  revalidatePath(`/projects/${commitment.projectId}`);
  revalidatePath(`/admin/projects/${commitment.projectId}`);

  return { success: true, commitment };
}

/**
 * Get public thank-you wall data (non-anonymous confirmed commitments)
 */
export async function getThankYouWallData(projectId?: string) {
  const where: Prisma.CommitmentWhereInput = {
    status: "CONFIRMED",
    isAnonymous: false,
  };

  if (projectId) {
    where.projectId = projectId;
  }

  return prisma.commitment.findMany({
    where,
    select: {
      id: true,
      fullName: true,
      country: true,
      churchUnit: true,
      amountCommitted: true,
      createdAt: true,
      project: {
        select: { id: true, title: true },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
}

/**
 * Export commitments to Excel format data (Admin only)
 */
export async function getCommitmentsForExport(projectId: string) {
  await requireAdmin();
  await requirePermission("export", "Commitment");

  const commitments = await prisma.commitment.findMany({
    where: { projectId },
    orderBy: { createdAt: "desc" },
  });
  await logAudit({ action: "commitment.export", subject: "Commitment", meta: { projectId, rows: commitments.length } });
  // Contact columns are left out without contact access (see CLAUDE.md, Access control).
  const canSeeContact = (await scopeOf("read", "MemberContact")) === "all";

  return commitments.map((c) => ({
    "Full Name": c.fullName,
    ...(canSeeContact ? { Email: c.email, Phone: c.phone || "", WhatsApp: c.whatsapp || "" } : {}),
    Country: c.country,
    "Church Unit": c.churchUnit || "",
    Amount: Number(c.amountCommitted),
    Anonymous: c.isAnonymous ? "Yes" : "No",
    Status: c.status,
    "Confirmed Amount": c.confirmedAmount ? Number(c.confirmedAmount) : "",
    "Confirmed Date": c.confirmedAt ? c.confirmedAt.toISOString() : "",
    "Payment Note": c.paymentNote || "",
    "Internal Note": c.internalNote || "",
    Date: c.createdAt.toISOString(),
  }));
}

/**
 * Update manual finance/admin fields for a commitment (Admin only)
 */
export async function updateCommitmentFinance(data: ManualFinanceUpdateInput) {
  await requireAdmin();
  await requirePermission("update", "Commitment");

  const validated = manualFinanceUpdateSchema.parse(data);

  const before = await prisma.commitment.findUnique({
    where: { id: validated.id },
    select: { status: true, confirmedAmount: true },
  });
  const commitment = await prisma.commitment.update({
    where: { id: validated.id },
    // undefined = leave alone. A page opened before a payment came in must not undo what the ledger synced.
    data: {
      status: validated.status,
      confirmedAmount:
        validated.confirmedAmount == null ? validated.confirmedAmount : new Prisma.Decimal(validated.confirmedAmount),
      confirmedAt: validated.confirmedAt,
      paymentNote: validated.paymentNote === undefined ? undefined : validated.paymentNote || null,
      internalNote: validated.internalNote === undefined ? undefined : validated.internalNote || null,
    },
    include: { project: true },
  });
  await logAudit({
    action: "commitment.finance",
    subject: "Commitment",
    subjectId: commitment.id,
    meta: {
      status: { from: before?.status, to: commitment.status },
      confirmedAmount: {
        from: before?.confirmedAmount?.toString() ?? null,
        to: commitment.confirmedAmount?.toString() ?? null,
      },
    },
  });

  revalidatePath(`/projects/${commitment.projectId}`);
  revalidatePath(`/admin/projects/${commitment.projectId}`);
  revalidatePath("/admin");

  return { success: true, commitment };
}
