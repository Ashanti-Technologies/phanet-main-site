// Event check-in. Arrival and every session are `Service` rows linked to the event, and one
// person at one of them is one `Attendance` row, so staff, self check-in and people without a
// booking all go through saveCheckIns(). Arrival times are read from there, never from
// EventAttendee.checkedInAt (kept only for events from before this existed).
// Self-check: scripts/check-in-flow-check.ts (local test database).
import { randomInt } from "node:crypto";
import { Prisma, type AgeGroup, type AttendanceMethod } from "@/app/generated/prisma/client";
import { prisma } from "@/lib/database";
import { MAX_LATE_MS, clock, dayLabel, sessionWindow } from "@/lib/check-in-window";
import { maskName } from "@/lib/event-registration";

export const arrivalId = (eventId: string) => `arrival_${eventId}`;

/** Unpaid bookings can still come in; payment is the registration desk's business. */
export const BOOKED = { in: ["CONFIRMED", "PENDING_PAYMENT"] } satisfies Prisma.EnumEventRegistrationStatusFilter;

/**
 * The event's arrival row, made on first use with any earlier check-ins copied in.
 * The fixed id means two people opening check-in together can't make two.
 */
export async function ensureArrival(event: { id: string; date: Date }) {
  const id = arrivalId(event.id);
  if (await prisma.service.findUnique({ where: { id }, select: { id: true } })) return id;
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.service.createMany({
      data: [{ id, eventId: event.id, title: "Arrival", date: event.date, isArrival: true }],
      skipDuplicates: true,
    });
    if (!count) return;
    const earlier = await tx.eventAttendee.findMany({
      where: { eventId: event.id, checkedInAt: { not: null } },
      select: { memberId: true, checkedInAt: true },
    });
    await tx.attendance.createMany({
      data: earlier.map((a) => ({ serviceId: id, memberId: a.memberId, checkedInAt: a.checkedInAt! })),
      skipDuplicates: true,
    });
  });
  return id;
}

export type CheckInItem = {
  memberId: string;
  /** How long ago they were checked in (ms). An age, not a time, so a phone with a wrong clock can't skew it. */
  ago?: number;
  ageGroup?: AgeGroup | null;
};

/**
 * Check people in. One row per person: the earliest time wins whoever saves first, so a tap made
 * offline still counts when it arrives late. Skips (never throws for) people who no longer exist
 * and taps older than MAX_LATE_MS, or one bad entry would block a phone's whole unsaved list.
 */
export async function saveCheckIns(
  serviceId: string,
  items: CheckInItem[],
  by: { method: AttendanceMethod; userId: string | null },
) {
  const now = Date.now();
  const exists = new Set(
    (await prisma.member.findMany({ where: { id: { in: items.map((i) => i.memberId) } }, select: { id: true } })).map((m) => m.id),
  );
  const valid = items.filter((i) => exists.has(i.memberId) && (i.ago ?? 0) <= MAX_LATE_MS);
  const rows = valid.map((i) => ({
    serviceId,
    memberId: i.memberId,
    ageGroup: i.ageGroup ?? null,
    checkedInAt: new Date(now - Math.max(0, i.ago ?? 0)),
    method: by.method,
    checkedInById: by.userId,
  }));
  const { count } = await prisma.attendance.createMany({ data: rows, skipDuplicates: true });
  if (count < rows.length) {
    // Someone was already in: move their time back if this tap came first.
    await Promise.all(
      rows.map(({ checkedInAt, method, checkedInById, memberId }) =>
        prisma.attendance.updateMany({
          where: { serviceId, memberId, checkedInAt: { gt: checkedInAt } },
          data: { checkedInAt, method, checkedInById },
        }),
      ),
    );
  }
  const saved = valid.map((i) => i.memberId);
  return { saved, skipped: items.map((i) => i.memberId).filter((id) => !saved.includes(id)) };
}

/** Tag people who came without a booking with the event, like registering does (member-list filters). */
export async function tagUnbooked(event: { id: string; title: string }, memberIds: string[]) {
  const booked = await prisma.eventAttendee.findMany({
    where: { eventId: event.id, memberId: { in: memberIds } },
    select: { memberId: true },
  });
  const unbooked = memberIds.filter((id) => !booked.some((b) => b.memberId === id));
  if (!unbooked.length) return;
  const tag = await prisma.tag.upsert({
    where: { label: event.title },
    create: { label: event.title },
    update: {},
    select: { id: true },
  });
  await prisma.memberTag.createMany({ data: unbooked.map((memberId) => ({ memberId, tagId: tag.id })), skipDuplicates: true });
}

const last3 = (phone: string | null) => (phone ?? "").replace(/\D/g, "").slice(-3);

/** Rows in the check-in screen's list; the Attendance tab has everyone. */
const LISTED = 100;

/**
 * Everything the check-in screen shows for one session: everyone booked, everyone already seen at
 * this event without a booking, and who is checked in. No payments, and only the last 3 phone digits.
 * `list` is the latest check-ins across the whole event, or for just the session in `listFor`.
 */
export async function loadDesk(serviceId: string, listFor: string | null = null) {
  const service = await prisma.service.findUnique({
    where: { id: serviceId },
    select: { id: true, eventId: true, isArrival: true, startedAt: true, headcount: true },
  });
  if (!service?.eventId) return null;
  const { eventId } = service;
  const member = { select: { id: true, fullName: true, preferredName: true, phone: true } } as const;
  const listed = { service: { eventId, ...(listFor ? { id: listFor } : {}) } };
  const [attendees, unbooked, checks, list, listTotal] = await Promise.all([
    prisma.eventAttendee.findMany({
      where: { eventId, registration: { status: BOOKED } },
      select: { registrationId: true, ageGroup: true, attendance: true, member },
    }),
    prisma.member.findMany({
      where: {
        attendance: { some: { service: { eventId } } },
        eventAttendances: { none: { eventId, registration: { status: BOOKED } } },
      },
      select: member.select,
    }),
    prisma.attendance.findMany({
      where: { serviceId },
      select: { memberId: true, checkedInAt: true, method: true, checkedInById: true },
    }),
    prisma.attendance.findMany({
      where: listed,
      orderBy: { checkedInAt: "desc" },
      take: LISTED,
      select: { memberId: true, serviceId: true, checkedInAt: true, method: true, checkedInById: true, member: { select: { fullName: true } } },
    }),
    prisma.attendance.count({ where: listed }),
  ]);
  const staff = await prisma.user.findMany({
    where: { id: { in: [...new Set([...checks, ...list].flatMap((c) => c.checkedInById ?? []))] } },
    select: { id: true, name: true },
  });
  const names = new Map(staff.map((u) => [u.id, u.name]));
  const seen = (c: Pick<(typeof checks)[number], "memberId" | "checkedInAt" | "method" | "checkedInById">) => ({
    memberId: c.memberId,
    at: c.checkedInAt.toISOString(),
    by: c.method === "SELF" ? "themselves" : (names.get(c.checkedInById ?? "") ?? "staff"),
  });
  const person = (m: (typeof unbooked)[number]) => ({
    id: m.id,
    name: m.fullName,
    knownAs: m.preferredName && m.preferredName !== m.fullName ? m.preferredName : "",
    phoneEnd: last3(m.phone),
  });
  return {
    startedAt: service.startedAt?.toISOString() ?? null,
    headcount: service.headcount,
    people: [
      ...attendees.map((a) => ({
        ...person(a.member),
        booking: a.registrationId as string | null,
        ageGroup: a.ageGroup as string | null,
        online: a.attendance === "ONLINE",
      })),
      ...unbooked.map((m) => ({ ...person(m), booking: null, ageGroup: null, online: false })),
    ].sort((a, b) => a.name.localeCompare(b.name)),
    checks: checks.map(seen),
    listFor,
    list: list.map((c) => ({ ...seen(c), serviceId: c.serviceId, name: c.member.fullName })),
    listTotal,
  };
}

export type Desk = NonNullable<Awaited<ReturnType<typeof loadDesk>>>;

/** One person's arrival and every session that has opened, checked in or not, for correcting them. */
export async function personCheckIns(eventId: string, memberId: string) {
  const sessions = await prisma.service.findMany({
    where: { eventId },
    orderBy: [{ isArrival: "desc" }, { date: "asc" }],
    select: {
      id: true,
      title: true,
      isArrival: true,
      date: true,
      endsAt: true,
      attendance: { where: { memberId }, select: { checkedInAt: true } },
    },
  });
  const now = new Date();
  const real = sessions.filter((s) => !s.isArrival);
  return sessions
    .filter((s) => s.isArrival || s.attendance.length || sessionWindow(s, real).opens <= now)
    .map((s) => ({
      serviceId: s.id,
      title: s.isArrival ? "Arrival" : `${dayLabel(s.date)}, ${clock(s.date)} · ${s.title}`,
      /** What to suggest when adding one; arrival has no set time */
      startsAt: s.isArrival || s.date > now ? null : s.date.toISOString(),
      at: (s.attendance[0]?.checkedInAt.toISOString() ?? null) as string | null,
    }));
}

export type PersonCheckIn = Awaited<ReturnType<typeof personCheckIns>>[number];

/**
 * Who someone at the self check-in page may check in: everyone on the bookings that carry their
 * phone number (last 9 digits) or login, plus themselves if they came earlier without a booking.
 * Names are cut short ("Ama M."): anyone with the link and a number can see them.
 */
export async function findPeople(eventId: string, who: { phone: string } | { userId: string }) {
  let bookings: { id: string }[];
  let unbooked: { id: string }[];
  if ("userId" in who) {
    const mine = { member: { userId: who.userId } };
    [bookings, unbooked] = await Promise.all([
      prisma.eventRegistration.findMany({
        where: { eventId, status: BOOKED, OR: [{ registrant: { userId: who.userId } }, { attendees: { some: mine } }] },
        select: { id: true },
      }),
      prisma.member.findMany({
        where: { userId: who.userId, attendance: { some: { service: { eventId } } } },
        select: { id: true },
      }),
    ]);
  } else {
    const digits = who.phone.replace(/\D/g, "");
    if (digits.length < 9) return [];
    const end = digits.slice(-9);
    const matches = Prisma.sql`right(regexp_replace(m.phone, '[^0-9]', '', 'g'), 9) = ${end}`;
    [bookings, unbooked] = await Promise.all([
      prisma.$queryRaw<{ id: string }[]>`
        select distinct r.id from event_registration r
        left join event_attendee a on a."registrationId" = r.id
        join member m on m.id = r."registrantId" or m.id = a."memberId"
        where r."eventId" = ${eventId} and r.status in ('CONFIRMED', 'PENDING_PAYMENT') and ${matches}`,
      prisma.$queryRaw<{ id: string }[]>`
        select distinct m.id from member m
        join attendance t on t."memberId" = m.id
        join service s on s.id = t."serviceId"
        where s."eventId" = ${eventId} and ${matches}`,
    ]);
  }
  const people = await prisma.member.findMany({
    where: {
      OR: [
        { eventAttendances: { some: { eventId, registrationId: { in: bookings.map((b) => b.id) } } } },
        { id: { in: unbooked.map((m) => m.id) } },
      ],
    },
    orderBy: { fullName: "asc" },
    select: { id: true, fullName: true },
  });
  return people.map((p) => ({ id: p.id, name: maskName(p.fullName) }));
}

/** No look-alike characters (0/O, 1/I/L): people type this from a poster. */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const newCheckInCode = () => Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

/** The published event behind a self check-in link, or null. */
export async function eventByCode(code: string) {
  const checkInCode = String(code).trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(checkInCode)) return null;
  return prisma.event.findFirst({
    where: { checkInCode, status: "PUBLISHED" },
    select: {
      id: true,
      title: true,
      date: true,
      endDate: true,
      sessions: {
        where: { isArrival: false },
        orderBy: { date: "asc" },
        select: { id: true, title: true, date: true, endsAt: true },
      },
    },
  });
}
