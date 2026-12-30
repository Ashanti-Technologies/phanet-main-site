"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/database";
import { requirePermission } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";
import {
  ensureArrival,
  loadDesk,
  newCheckInCode,
  personCheckIns,
  saveCheckIns,
  tagUnbooked,
  type Desk,
  type PersonCheckIn,
} from "@/lib/check-in";
import { correctedTime, startedTime } from "@/lib/check-in-window";
import { findMemberByContact } from "@/lib/event-registration";
import {
  checkInPeopleSchema,
  eventSessionSchema,
  headcountSchema,
  walkInSchema,
  type CheckInPeopleInput,
  type EventSessionInput,
  type WalkInInput,
} from "@/lib/schemas/check-in.schema";

// Event check-in for staff. `create Attendance` (services.checkin) is all the check-in
// screen needs; the timetable and link need `update Service` (services.manage).

type Result<T = undefined> = { success: true; data: T } | { success: false; error: string };
const fail = (error: string) => ({ success: false as const, error });
const GONE = "This session no longer exists. Pick another one.";

/** The session, if it belongs to an event (ordinary services have their own screen). */
const eventSession = (serviceId: string) =>
  prisma.service.findFirst({
    where: { id: String(serviceId), eventId: { not: null } },
    select: { id: true, date: true, isArrival: true, startedAt: true, headcount: true, event: { select: { id: true, title: true, date: true } } },
  });

/** Polled by the check-in screen, so several people checking in stay in step. */
export async function getDesk(serviceId: string, listFor: string | null = null): Promise<Result<Desk>> {
  await requirePermission("create", "Attendance");
  const desk = await loadDesk(String(serviceId), listFor === null ? null : String(listFor));
  return desk ? { success: true, data: desk } : fail(GONE);
}

export async function checkInPeople(input: CheckInPeopleInput): Promise<Result<{ saved: string[]; skipped: string[] }>> {
  const session = await requirePermission("create", "Attendance");
  const parsed = checkInPeopleSchema.safeParse(input);
  if (!parsed.success) return fail("Those check-ins couldn't be read.");
  const service = await eventSession(parsed.data.serviceId);
  if (!service) return fail(GONE);
  const result = await saveCheckIns(service.id, parsed.data.people, { method: "MANUAL", userId: session.user.id });
  await tagUnbooked(service.event!, result.saved);
  return { success: true, data: result };
}

export async function undoCheckIn(serviceId: string, memberId: string): Promise<Result> {
  // Whoever can check in can fix their own mistakes.
  const session = await requirePermission("create", "Attendance");
  const service = await eventSession(serviceId);
  if (!service) return fail(GONE);
  const where = { serviceId: service.id, memberId: String(memberId) };
  const before = await prisma.attendance.findFirst({ where, select: { checkedInAt: true } });
  await prisma.attendance.deleteMany({ where });
  await logAudit({
    action: "attendance.delete",
    subject: "Attendance",
    actorId: session.user.id,
    meta: { ...where, from: before?.checkedInAt.toISOString() ?? null },
  });
  return { success: true, data: undefined };
}

/** One person's arrival and sessions so far, for the edit dialog. */
export async function getPersonCheckIns(eventId: string, memberId: string): Promise<Result<PersonCheckIn[]>> {
  await requirePermission("create", "Attendance");
  return { success: true, data: await personCheckIns(String(eventId), String(memberId)) };
}

/**
 * Correct when someone was checked in (e.g. they came the day before), or add a check-in that was
 * missed. Typed by staff, so it replaces the saved time either way (saveCheckIns only moves it earlier).
 */
export async function setCheckInTime(serviceId: string, memberId: string, time: string): Promise<Result> {
  // Whoever can check in can fix their own mistakes.
  const session = await requirePermission("create", "Attendance");
  const service = await eventSession(serviceId);
  if (!service) return fail(GONE);
  const at = correctedTime(String(time), service.event!.date, new Date());
  if (!at) return fail("Enter a time that has already passed, no more than two weeks before the event.");
  const key = { serviceId: service.id, memberId: String(memberId) };
  const [member, before] = await Promise.all([
    prisma.member.findUnique({ where: { id: key.memberId }, select: { id: true } }),
    prisma.attendance.findUnique({ where: { memberId_serviceId: key }, select: { checkedInAt: true } }),
  ]);
  if (!member) return fail("They're no longer in our records.");
  await prisma.attendance.upsert({
    where: { memberId_serviceId: key },
    create: { ...key, checkedInAt: at, method: "MANUAL", checkedInById: session.user.id },
    update: { checkedInAt: at },
  });
  await tagUnbooked(service.event!, [key.memberId]);
  await logAudit({
    action: "attendance.update",
    subject: "Attendance",
    actorId: session.user.id,
    meta: { ...key, from: before?.checkedInAt.toISOString() ?? null, to: at.toISOString() },
  });
  return { success: true, data: undefined };
}

/** Someone at the door who isn't registered. They become a visitor in our records, with no booking or fee. */
export async function addWalkIn(
  input: WalkInInput,
): Promise<Result<{ match: { id: string; name: string } } | { memberId: string }>> {
  const session = await requirePermission("create", "Attendance");
  const parsed = walkInSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check their details");
  const data = parsed.data;
  const service = await eventSession(data.serviceId);
  if (!service) return fail(GONE);

  if (data.phone && !data.isNew) {
    const match = await findMemberByContact(data.phone);
    if (match) return { success: true, data: { match: { id: match.id, name: match.fullName } } };
  }
  const member = await prisma.member.create({
    data: {
      fullName: data.fullName,
      phone: data.phone || null,
      gender: data.gender,
      notifyBySms: data.messagesOk,
      notifyByEmail: data.messagesOk,
      // status defaults to VISITOR: turning up never grants membership
    },
    select: { id: true },
  });
  await saveCheckIns(service.id, [{ memberId: member.id, ago: data.ago, ageGroup: data.ageGroup }], {
    method: "MANUAL",
    userId: session.user.id,
  });
  await tagUnbooked(service.event!, [member.id]);
  await logAudit({
    action: "member.create",
    subject: "Member",
    subjectId: member.id,
    actorId: session.user.id,
    meta: { addedAt: "check-in", eventId: service.event!.id },
  });
  return { success: true, data: { memberId: member.id } };
}

/** People counted in the room. Two people counting can't silently replace each other's number. */
export async function setHeadcount(input: {
  serviceId: string;
  count: number;
  replacing: number | null;
}): Promise<Result<{ headcount: number | null; conflict: boolean }>> {
  const session = await requirePermission("create", "Attendance");
  const parsed = headcountSchema.safeParse(input);
  if (!parsed.success) return fail("Enter a whole number.");
  const { serviceId, count, replacing } = parsed.data;
  const { count: updated } = await prisma.service.updateMany({
    where: { id: serviceId, eventId: { not: null }, isArrival: false, headcount: replacing },
    data: { headcount: count },
  });
  if (!updated) {
    const now = await eventSession(serviceId);
    return now ? { success: true, data: { headcount: now.headcount, conflict: true } } : fail(GONE);
  }
  await logAudit({
    action: "service.headcount",
    subject: "Service",
    subjectId: serviceId,
    actorId: session.user.id,
    meta: { count, replaced: replacing },
  });
  return { success: true, data: { headcount: count, conflict: false } };
}

/** "Session started": the first tap counts. Pass a time ("18:20") to correct it. */
export async function markStarted(serviceId: string, correctTo?: string): Promise<Result<{ startedAt: string }>> {
  const session = await requirePermission("create", "Attendance");
  const target = await eventSession(serviceId);
  if (!target) return fail(GONE);
  const at = correctTo === undefined ? new Date() : startedTime(String(correctTo), target.date, new Date());
  if (!at) return fail("Enter a time like 18:20.");
  await prisma.service.updateMany({
    where: {
      id: String(serviceId),
      eventId: { not: null },
      isArrival: false,
      ...(correctTo === undefined ? { startedAt: null } : {}),
    },
    data: { startedAt: at },
  });
  const service = await eventSession(serviceId);
  if (!service?.startedAt) return fail(GONE);
  await logAudit({
    action: "service.started",
    subject: "Service",
    subjectId: service.id,
    actorId: session.user.id,
    meta: { startedAt: service.startedAt.toISOString() },
  });
  return { success: true, data: { startedAt: service.startedAt.toISOString() } };
}

// ------------------------------ Set-up ------------------------------

export async function saveEventSession(input: EventSessionInput): Promise<Result> {
  const session = await requirePermission("update", "Service");
  const parsed = eventSessionSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the session's details");
  const { id, eventId, ...data } = parsed.data;
  const event = await prisma.event.findUnique({ where: { id: eventId }, select: { id: true, location: true } });
  if (!event) return fail("Event not found.");
  let savedId = id;
  if (id) {
    const { count } = await prisma.service.updateMany({ where: { id, eventId, isArrival: false }, data });
    if (!count) return fail(GONE);
  } else {
    savedId = (await prisma.service.create({ data: { ...data, eventId, location: event.location }, select: { id: true } })).id;
  }
  await logAudit({
    action: id ? "service.update" : "service.create",
    subject: "Service",
    subjectId: savedId,
    actorId: session.user.id,
    meta: { eventId },
  });
  revalidatePath(`/admin/content/events/${eventId}`);
  return { success: true, data: undefined };
}

/** Turn on self check-in, or replace its link (posters with the old one stop working). */
export async function resetCheckInCode(eventId: string): Promise<Result<{ code: string }>> {
  const session = await requirePermission("update", "Service");
  const event = await prisma.event.findUnique({ where: { id: String(eventId) }, select: { id: true, date: true } });
  if (!event) return fail("Event not found.");
  await ensureArrival(event);
  const code = newCheckInCode();
  await prisma.event.update({ where: { id: event.id }, data: { checkInCode: code } });
  await logAudit({ action: "event.check_in_link", subject: "Event", subjectId: event.id, actorId: session.user.id });
  revalidatePath(`/admin/content/events/${event.id}`);
  return { success: true, data: { code } };
}
