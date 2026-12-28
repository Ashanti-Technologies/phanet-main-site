"use server";

import { log } from "@/lib/logger";
import { revalidatePath } from "next/cache";
import { Prisma } from "@/app/generated/prisma/client";
import { prisma } from "@/lib/database";
import { requirePermission, scopeOf } from "@/lib/auth-guard";
import { getMessagingService } from "@/lib/messaging";
import { renderTemplate } from "@/lib/messaging/utils";
import { logAudit } from "@/lib/audit";
import { renderSystemEmail, systemTemplateProblem } from "@/lib/messaging/system-templates";
import { emailBodyHtml, memberVars, segmentWhere } from "@/lib/messaging/compose";
import {
  batchCreateSchema,
  templateCreateSchema,
  templateUpdateSchema,
  type BatchCreateInput,
  type SegmentInput,
  type TemplateCreateInput,
  type TemplateUpdateInput,
} from "@/lib/schemas/message.schema";

// ------------------------------ Templates ------------------------------

export async function listTemplates() {
  await requirePermission("read", "MessageTemplate");
  return prisma.messageTemplate.findMany({
    orderBy: { name: "asc" },
    include: {
      _count: { select: { batches: true } },
      batches: { orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true } },
    },
  });
}

export async function createTemplate(input: TemplateCreateInput) {
  const session = await requirePermission("create", "MessageTemplate");
  const data = templateCreateSchema.parse(input);
  const problem = systemTemplateProblem(null, data);
  if (problem) throw new Error(problem);
  const tpl = await prisma.messageTemplate.create({
    data: {
      name: data.name,
      channel: data.channel,
      subject: data.subject ?? null,
      body: data.body,
      variables: data.variables,
    },
  });
  await logAudit({
    action: "messageTemplate.create",
    subject: "MessageTemplate",
    subjectId: tpl.id,
    actorId: session.user.id,
  });
  revalidatePath("/admin/messages/templates");
  return { success: true, data: tpl };
}

export async function updateTemplate(input: TemplateUpdateInput) {
  const session = await requirePermission("update", "MessageTemplate");
  const data = templateUpdateSchema.parse(input);
  const saved = await prisma.messageTemplate.findUnique({ where: { id: data.id }, select: { name: true } });
  const problem = systemTemplateProblem(saved?.name ?? null, data);
  if (problem) throw new Error(problem);
  const tpl = await prisma.messageTemplate.update({
    where: { id: data.id },
    data: {
      name: data.name,
      channel: data.channel,
      subject: data.subject ?? null,
      body: data.body,
      variables: data.variables,
    },
  });
  await logAudit({
    action: "messageTemplate.update",
    subject: "MessageTemplate",
    subjectId: tpl.id,
    actorId: session.user.id,
  });
  revalidatePath("/admin/messages/templates");
  return { success: true, data: tpl };
}

export async function deleteTemplate(id: string) {
  const session = await requirePermission("delete", "MessageTemplate");
  const saved = await prisma.messageTemplate.findUnique({ where: { id }, select: { name: true } });
  const problem = systemTemplateProblem(saved?.name ?? null, null);
  if (problem) throw new Error(problem);
  await prisma.messageTemplate.delete({ where: { id } });
  await logAudit({
    action: "messageTemplate.delete",
    subject: "MessageTemplate",
    subjectId: id,
    actorId: session.user.id,
  });
  revalidatePath("/admin/messages/templates");
  return { success: true };
}

// ------------------------------ Segments ------------------------------

/** How many members a segment reaches, and a few names to check it against. */
export async function resolveSegment(segment: SegmentInput, channel: "EMAIL" | "SMS") {
  await requirePermission("send", "Message");
  const where = segmentWhere(segment, channel);
  const [count, sample] = await Promise.all([
    prisma.member.count({ where }),
    prisma.member.findMany({
      where,
      take: 5,
      orderBy: { fullName: "asc" },
      select: {
        id: true,
        fullName: true,
        preferredName: true,
        units: { select: { unit: { select: { name: true } } }, take: 1 },
      },
    }),
  ]);
  return {
    count,
    // Names only: the compose screen doesn't need anyone's address.
    sample: sample.map((m) => ({
      id: m.id,
      fullName: m.fullName,
      preferredName: m.preferredName,
      unitName: m.units[0]?.unit.name ?? "",
    })),
  };
}

/** A composed email exactly as it will arrive: branded shell, variables filled in. */
export async function previewEmail(input: { subject: string; body: string; vars: Record<string, string> }) {
  await requirePermission("send", "Message");
  const mail = await renderSystemEmail(
    { subject: input.subject.slice(0, 200), body: emailBodyHtml(input.body.slice(0, 10_000)) },
    { vars: input.vars },
  );
  return { subject: mail.subject, html: mail.body };
}

// ------------------------------ Sent ------------------------------

const AUTOMATIC: Prisma.MessageBatchWhereInput = {
  OR: [
    { segmentJson: { path: ["type"], equals: "automatic" } },
    { segmentJson: { path: ["type"], equals: "birthday-cron" } },
  ],
};

export type BatchListQuery = {
  q?: string;
  page?: number;
  pageSize?: number;
  sort?: { id: string; desc: boolean } | null;
  channel?: string[];
  status?: string[];
  /** "Automatic" (sent by the site) and/or "Manual" (composed by an admin). */
  type?: string[];
  from: Date;
  /** Inclusive day. */
  to: Date;
};

/** One page of sends in a date range, with who sent each and the period's totals. */
export async function listBatches(query: BatchListQuery) {
  await requirePermission("read", "MessageBatch");
  const { page = 1, pageSize = 25 } = query;
  const end = new Date(query.to);
  end.setUTCDate(end.getUTCDate() + 1);
  const period: Prisma.MessageBatchWhereInput = { createdAt: { gte: query.from, lt: end } };

  const pick = <T extends string>(values: string[] | undefined, allowed: readonly T[]) =>
    (values ?? []).filter((v): v is T => (allowed as readonly string[]).includes(v));
  const channel = pick(query.channel, ["EMAIL", "SMS"] as const);
  const status = pick(query.status, ["QUEUED", "SENDING", "SENT", "PARTIAL", "FAILED"] as const);
  const type = pick(query.type, ["Automatic", "Manual"] as const);

  const where: Prisma.MessageBatchWhereInput = {
    AND: [
      period,
      query.q ? { name: { contains: query.q, mode: "insensitive" } } : {},
      channel.length ? { channel: { in: channel } } : {},
      status.length ? { status: { in: status } } : {},
      type.length === 1 ? (type[0] === "Automatic" ? AUTOMATIC : { NOT: AUTOMATIC }) : {},
    ],
  };

  const dir = query.sort?.desc === false ? "asc" : "desc";
  const orderBy: Prisma.MessageBatchOrderByWithRelationInput =
    query.sort?.id === "name" ? { name: query.sort.desc ? "desc" : "asc" } : { createdAt: dir };

  const [rows, total, totals] = await Promise.all([
    prisma.messageBatch.findMany({ where, orderBy, skip: (page - 1) * pageSize, take: pageSize }),
    prisma.messageBatch.count({ where }),
    prisma.messageBatch.aggregate({ where: period, _sum: { successes: true, failures: true }, _count: { _all: true } }),
  ]);

  const senders = await senderNames(rows.map((r) => r.createdById));
  return {
    items: rows.map((r) => ({
      id: r.id,
      name: r.name,
      channel: r.channel,
      status: r.status,
      recipients: r.recipients,
      successes: r.successes,
      failures: r.failures,
      automatic: isAutomatic(r.segmentJson),
      sentBy: senders.get(r.createdById) ?? null,
      sentAt: (r.finishedAt ?? r.createdAt).toISOString(),
    })),
    total,
    period: {
      sends: totals._count._all,
      successes: totals._sum.successes ?? 0,
      failures: totals._sum.failures ?? 0,
    },
  };
}

function isAutomatic(segmentJson: Prisma.JsonValue) {
  const type = segmentJson && typeof segmentJson === "object" && !Array.isArray(segmentJson) ? segmentJson.type : null;
  return type === "automatic" || type === "birthday-cron";
}

/** `createdById` is a plain id ("system" for crons), not a relation. */
async function senderNames(ids: string[]) {
  const real = [...new Set(ids)].filter((id) => id !== "system");
  const users = real.length
    ? await prisma.user.findMany({ where: { id: { in: real } }, select: { id: true, name: true } })
    : [];
  return new Map(users.map((u) => [u.id, u.name]));
}

/** Who a send was aimed at, in words, from the filters saved with it. */
async function audienceOf(segmentJson: Prisma.JsonValue): Promise<string> {
  if (isAutomatic(segmentJson)) return "Sent by the site automatically";
  const seg = (segmentJson && typeof segmentJson === "object" && !Array.isArray(segmentJson) ? segmentJson : {}) as Record<
    string,
    unknown
  >;
  const id = (k: string) => (typeof seg[k] === "string" && seg[k] ? (seg[k] as string) : null);
  const [unit, tag] = await Promise.all([
    id("unitId") ? prisma.churchUnitOption.findUnique({ where: { id: id("unitId")! }, select: { name: true } }) : null,
    id("tagId") ? prisma.tag.findUnique({ where: { id: id("tagId")! }, select: { label: true } }) : null,
  ]);
  const parts = [
    id("unitId") && `Unit: ${unit?.name ?? "removed"}`,
    id("tagId") && `Tag: ${tag?.label ?? "removed"}`,
    id("status") && `Status: ${id("status")!.replace(/_/g, " ").toLowerCase()}`,
    id("ageBucket") && `Age: ${id("ageBucket")!.replace("under", "under ").replace("plus", "+")}`,
    seg.respectPreferences === false && "opt-outs included",
  ].filter(Boolean);
  return parts.length ? parts.join(", ") : "Everyone except inactive, transferred and deceased members";
}

export type BatchLogQuery = { q?: string; page?: number; pageSize?: number; status?: string[] };

/**
 * One send: its totals by delivery status, why any failed, and one page of
 * recipients. Addresses are only returned to admins who may see every
 * member's contact details; everyone else gets names.
 */
export async function getBatch(id: string, query: BatchLogQuery = {}) {
  await requirePermission("read", "MessageBatch");
  const batch = await prisma.messageBatch.findUnique({
    where: { id },
    include: { template: { select: { id: true, name: true } } },
  });
  if (!batch) return null;

  const { page = 1, pageSize = 25 } = query;
  const canSeeAddresses = (await scopeOf("read", "MemberContact")) === "all";
  const statuses = (query.status ?? []).filter((s): s is "QUEUED" | "SENT" | "DELIVERED" | "FAILED" | "BOUNCED" =>
    ["QUEUED", "SENT", "DELIVERED", "FAILED", "BOUNCED"].includes(s),
  );

  // Search by name always; by address only when addresses are visible.
  let search: Prisma.MessageLogWhereInput = {};
  if (query.q) {
    const named = await prisma.member.findMany({
      where: {
        OR: [
          { fullName: { contains: query.q, mode: "insensitive" } },
          { preferredName: { contains: query.q, mode: "insensitive" } },
        ],
      },
      select: { id: true },
      take: 500,
    });
    search = {
      OR: [
        { memberId: { in: named.map((m) => m.id) } },
        ...(canSeeAddresses ? [{ recipient: { contains: query.q, mode: "insensitive" as const } }] : []),
      ],
    };
  }
  const where: Prisma.MessageLogWhereInput = {
    AND: [{ batchId: id }, search, statuses.length ? { status: { in: statuses } } : {}],
  };

  const [logs, total, byStatus, byError, senders, audience] = await Promise.all([
    prisma.messageLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.messageLog.count({ where }),
    prisma.messageLog.groupBy({ by: ["status"], where: { batchId: id }, _count: { _all: true } }),
    prisma.messageLog.groupBy({
      by: ["error"],
      where: { batchId: id, error: { not: null } },
      _count: { _all: true },
      orderBy: { _count: { error: "desc" } },
      take: 5,
    }),
    senderNames([batch.createdById]),
    audienceOf(batch.segmentJson),
  ]);

  const memberIds = logs.flatMap((l) => (l.memberId ? [l.memberId] : []));
  const members = memberIds.length
    ? await prisma.member.findMany({
        where: { id: { in: memberIds } },
        select: { id: true, fullName: true, preferredName: true },
      })
    : [];
  const nameOf = new Map(members.map((m) => [m.id, m.preferredName || m.fullName]));

  const counts = { QUEUED: 0, SENT: 0, DELIVERED: 0, FAILED: 0, BOUNCED: 0 };
  for (const g of byStatus) counts[g.status] = g._count._all;

  // Provider errors can quote the number or address they were sent to.
  const mask = (error: string) => error.replace(/\S+@\S+/g, "…").replace(/\+?\d[\d\s-]{6,}\d/g, "…");
  const safe = (error: string | null) => (canSeeAddresses || !error ? error : mask(error));
  const errors = new Map<string, number>();
  for (const e of byError) {
    const text = mask(e.error ?? "");
    errors.set(text, (errors.get(text) ?? 0) + e._count._all);
  }

  return {
    batch,
    automatic: isAutomatic(batch.segmentJson),
    sentBy: senders.get(batch.createdById) ?? null,
    audience,
    counts,
    errors: [...errors].map(([error, count]) => ({ error, count })),
    canSeeAddresses,
    logs: logs.map((l) => ({
      id: l.id,
      memberId: l.memberId,
      memberName: l.memberId ? (nameOf.get(l.memberId) ?? null) : null,
      recipient: canSeeAddresses ? l.recipient : "",
      status: l.status,
      provider: l.provider,
      error: safe(l.error),
      sentAt: l.sentAt?.toISOString() ?? null,
    })),
    total,
  };
}

export type SendBatchResult = { success: true; id: string } | { success: false; error: string };

/**
 * Create a batch, resolve the segment, render per-recipient bodies, and send.
 * Runs synchronously — for very large segments break into multiple batches.
 * Emails go out in the branded shell, with each member's values escaped.
 */
export async function sendBatch(input: BatchCreateInput): Promise<SendBatchResult> {
  const session = await requirePermission("send", "Message");
  const parsed = batchCreateSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Check the message and try again." };
  }
  const data = parsed.data;

  const where = segmentWhere(data.segment, data.channel);
  const recipients = await prisma.member.findMany({
    where,
    select: {
      id: true,
      fullName: true,
      preferredName: true,
      email: true,
      phone: true,
      units: {
        select: { unit: { select: { name: true } } },
        take: 1,
      },
    },
  });

  if (recipients.length === 0) {
    return { success: false, error: "Nobody in this audience can be reached on this channel." };
  }

  const batch = await prisma.messageBatch.create({
    data: {
      name: data.name,
      channel: data.channel,
      templateId: data.templateId || null,
      subject: data.subject ?? null,
      body: data.body,
      segmentJson: data.segment as unknown as Prisma.InputJsonValue,
      recipients: recipients.length,
      status: "SENDING",
      startedAt: new Date(),
      createdById: session.user.id,
    },
  });

  const service = getMessagingService(data.channel);
  const email =
    data.channel === "EMAIL" ? { subject: data.subject ?? undefined, body: emailBodyHtml(data.body) } : null;

  // Render and dispatch in chunks.
  const CHUNK = 50;
  let successes = 0;
  let failures = 0;

  for (let i = 0; i < recipients.length; i += CHUNK) {
    const slice = recipients.slice(i, i + CHUNK);
    const sendOne = async (m: (typeof recipients)[number]) => {
      const to = data.channel === "EMAIL" ? m.email : m.phone;
      if (!to) {
        await prisma.messageLog.create({
          data: {
            batchId: batch.id,
            memberId: m.id,
            channel: data.channel,
            recipient: "",
            status: "FAILED",
            error: "No recipient address",
          },
        });
        failures += 1;
        return;
      }
      const vars = memberVars({ ...m, unitName: m.units[0]?.unit.name });
      const message = email
        ? await renderSystemEmail(email, { vars }).then((mail) => ({ to, ...mail }))
        : { to, body: renderTemplate(data.body, vars) };
      const res = await service.send(message);
      await prisma.messageLog.create({
        data: {
          batchId: batch.id,
          memberId: m.id,
          channel: data.channel,
          recipient: to,
          status: res.ok ? "SENT" : "FAILED",
          provider: res.provider ?? service.provider,
          providerRef: res.providerRef,
          error: res.error,
          sentAt: res.ok ? new Date() : undefined,
        },
      });
      if (res.ok) successes += 1;
      else failures += 1;
    };
    // One person failing must not abort the batch: a retry would message everyone already reached.
    await Promise.all(
      slice.map((m) =>
        sendOne(m).catch((err) => {
          failures += 1;
          log.error("messages", "send to one recipient failed", { batchId: batch.id, memberId: m.id, err });
        }),
      ),
    );
  }

  const status: "SENT" | "PARTIAL" | "FAILED" =
    failures === 0 ? "SENT" : successes === 0 ? "FAILED" : "PARTIAL";

  await prisma.messageBatch.update({
    where: { id: batch.id },
    data: {
      status,
      successes,
      failures,
      finishedAt: new Date(),
    },
  });

  await logAudit({
    action: "message.send_batch",
    subject: "MessageBatch",
    subjectId: batch.id,
    meta: {
      channel: data.channel,
      recipients: recipients.length,
      successes,
      failures,
    },
    actorId: session.user.id,
  });

  revalidatePath("/admin/messages/batches");
  return { success: true, id: batch.id };
}
