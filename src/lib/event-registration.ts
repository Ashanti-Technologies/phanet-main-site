import type { Prisma } from "@/app/generated/prisma/client";
import { LIFE_STAGE_LABELS } from "@/lib/life-stage";
import { toSignupCurve } from "@/lib/event-analytics";
import { prisma } from "@/lib/database";
import type { Answers } from "@/lib/schemas/event-registration.schema";
import { balanceMinor, paymentState } from "@/lib/event-fees";

/** Attendees who need a bed: in person, and not infants (they share with a parent; unknown age counts). */
export const takesBed = {
  attendance: "IN_PERSON",
  OR: [{ ageGroup: null }, { ageGroup: { not: "INFANT" } }],
} satisfies Prisma.EventAttendeeWhereInput;

/**
 * Tag the people on confirmed bookings with the event (member-list filters).
 * Pending (unpaid online) bookings are tagged only once they're confirmed.
 * All registrationIds must belong to the same event.
 */
export async function tagRegistrationAttendees(tx: Prisma.TransactionClient, registrationIds: string[]) {
  if (registrationIds.length === 0) return;
  const rows = await tx.eventAttendee.findMany({
    where: { registrationId: { in: registrationIds } },
    select: { memberId: true, event: { select: { title: true } } },
  });
  if (rows.length === 0) return;
  const label = rows[0].event.title;
  const tag = await tx.tag.upsert({ where: { label }, create: { label }, update: {}, select: { id: true } });
  await tx.memberTag.createMany({
    data: rows.map((r) => ({ memberId: r.memberId, tagId: tag.id })),
    skipDuplicates: true,
  });
}

/**
 * People a member may add to a booking by id: their household plus anyone
 * they've booked before. Guests have no household, so without the second
 * part they'd be re-created as new people every event.
 */
export async function getKnownPeople(member: { id: string; householdId: string | null }) {
  const [household, past] = await Promise.all([
    member.householdId
      ? prisma.member.findMany({
          where: { householdId: member.householdId, id: { not: member.id } },
          select: { id: true, fullName: true },
        })
      : [],
    prisma.eventAttendee.findMany({
      where: { registration: { registrantId: member.id }, memberId: { not: member.id } },
      orderBy: { createdAt: "desc" },
      distinct: ["memberId"],
      select: { relationship: true, member: { select: { id: true, fullName: true } } },
    }),
  ]);
  const people = new Map<string, { id: string; fullName: string; relationship: "SPOUSE" | "CHILD" | "RELATIVE" | "GUEST" }>();
  for (const h of household) people.set(h.id, { ...h, relationship: "CHILD" });
  for (const p of past) {
    // SELF can't occur (memberId ≠ registrant), but keep the type honest
    const relationship = p.relationship === "SELF" ? "GUEST" : p.relationship;
    people.set(p.member.id, { ...p.member, relationship });
  }
  return [...people.values()].sort((a, b) => a.fullName.localeCompare(b.fullName));
}

/** Open = switched on, published, and before the closing time (or event start). */
export function isRegistrationOpen(event: {
  status: string;
  registrationEnabled: boolean;
  registrationClosesAt: Date | null;
  date: Date;
}) {
  if (!event.registrationEnabled || event.status !== "PUBLISHED") return false;
  return Date.now() < (event.registrationClosesAt ?? event.date).getTime();
}

/**
 * Find one person by exact email, or by phone (last 9 digits, so
 * 0244 123 456 and +233 24 412 3456 match). Never a name search: members
 * must not be able to browse other people's details.
 */
export async function findMemberByContact(contact: string) {
  const c = contact.trim();
  if (c.includes("@")) {
    return prisma.member.findFirst({
      where: { email: { equals: c, mode: "insensitive" } },
      orderBy: { createdAt: "asc" },
      select: { id: true, fullName: true },
    });
  }
  const digits = c.replace(/\D/g, "");
  if (digits.length < 9) return null;
  const rows = await prisma.$queryRaw<{ id: string; fullName: string }[]>`
    SELECT id, "fullName" FROM member
    WHERE phone IS NOT NULL
      AND right(regexp_replace(phone, '[^0-9]', '', 'g'), 9) = ${digits.slice(-9)}
    ORDER BY "createdAt" ASC
    LIMIT 1`;
  return rows[0] ?? null;
}

/** "Kwame Asante Mensah" → "Kwame M." — enough to confirm, not to harvest. */
export function maskName(fullName: string) {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length < 2) return parts[0] ?? "";
  return `${parts[0]} ${parts[parts.length - 1][0]}.`;
}

export const AGE_LABELS: Record<string, string> = {
  ADULT: "Adult",
  TEEN: "Teen",
  CHILD: "Child",
  INFANT: "Infant",
};
export const REL_LABELS: Record<string, string> = {
  SELF: "Registrant",
  SPOUSE: "Spouse",
  CHILD: "Child",
  RELATIVE: "Relative",
  GUEST: "Guest",
};

/** Flat, one-row-per-person view of an event's registrations (admin). */
export async function getEventAttendeeRows(eventId: string) {
  // Arrivals live in attendance (src/lib/check-in.ts); the column is only for events from before that.
  const arrival = await prisma.service.findFirst({
    where: { eventId, isArrival: true },
    select: { attendance: { select: { memberId: true, checkedInAt: true } } },
  });
  const arrivedAt = arrival && new Map(arrival.attendance.map((a) => [a.memberId, a.checkedInAt]));
  const attendees = await prisma.eventAttendee.findMany({
    where: { eventId, registration: { status: "CONFIRMED" } },
    orderBy: [{ registration: { createdAt: "asc" } }, { createdAt: "asc" }],
    include: {
      member: {
        select: {
          fullName: true,
          phone: true,
          email: true,
          gender: true,
          status: true,
          phanetProfile: { select: { lifeStage: true } },
        },
      },
      room: { select: { name: true, roomType: { select: { name: true } } } },
      country: { select: { name: true } },
      region: { select: { name: true } },
      registration: {
        include: { registrant: { select: { fullName: true, phone: true, email: true, userId: true } } },
      },
    },
  });

  return attendees.map((a) => {
    const r = a.registration;
    const checkedInAt = arrivedAt ? (arrivedAt.get(a.memberId) ?? null) : a.checkedInAt;
    return {
      id: a.id,
      memberId: a.memberId,
      eventId: a.eventId,
      registrationId: r.id,
      name: a.member.fullName,
      phone: a.member.phone ?? "",
      email: a.member.email ?? "",
      gender: a.member.gender ?? "",
      memberStatus: a.member.status,
      relationship: REL_LABELS[a.relationship] ?? a.relationship,
      bookedBy: r.registrant.fullName,
      bookedByContact: r.registrant.phone || r.registrant.email || "",
      /** Login of the person who booked, for "edit on their behalf". */
      bookedByUserId: r.registrant.userId,
      ageGroup: a.ageGroup ? AGE_LABELS[a.ageGroup] : "",
      // From the profile (current value), "Not set" so admins can filter the blanks.
      lifeStage: a.member.phanetProfile?.lifeStage ? LIFE_STAGE_LABELS[a.member.phanetProfile.lifeStage] : "Not set",
      attendance: a.attendance === "ONLINE" ? "Online" : "In person",
      country: a.country?.name ?? "",
      region: a.region?.name ?? "",
      city: a.city ?? "",
      room: a.room ? `${a.room.roomType.name} · ${a.room.name}` : "",
      checkedIn: !!checkedInAt,
      checkedInAt,
      tierName: a.tierName ?? "",
      amount: a.amount?.toNumber() ?? null,
      // Payment is per booking; repeated on each of its people.
      payment: {
        state: paymentState(r.amountDue, r.amountPaid),
        amountDue: r.amountDue.toNumber(),
        amountPaid: r.amountPaid.toNumber(),
        balance: balanceMinor(r.amountDue, r.amountPaid) / 100,
      },
      registeredAt: r.createdAt,
      personAnswers: (a.answers ?? {}) as Answers,
      bookingAnswers: (r.answers ?? {}) as Answers,
    };
  });
}

export type AttendeeRow = Awaited<ReturnType<typeof getEventAttendeeRows>>[number];

export { feeTotals } from "@/lib/event-analytics";

/** Online bookings still waiting on Paystack (not in the attendee list until paid). */
export async function getPendingPaymentBookings(eventId: string) {
  const rows = await prisma.eventRegistration.findMany({
    where: { eventId, status: "PENDING_PAYMENT" },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      amountDue: true,
      createdAt: true,
      registrant: { select: { fullName: true, phone: true, email: true } },
      _count: { select: { attendees: true } },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    bookedBy: r.registrant.fullName,
    contact: r.registrant.phone || r.registrant.email || "",
    people: r._count.attendees,
    amountDue: r.amountDue.toNumber(),
    createdAt: r.createdAt,
  }));
}

export type PendingBooking = Awaited<ReturnType<typeof getPendingPaymentBookings>>[number];

/** Rooms (grouped by type, with usage) and bookings for room allocation. */
export async function getEventRooms(eventId: string) {
  const [roomTypes, registrations] = await Promise.all([
    prisma.eventRoomType.findMany({
      where: { eventId },
      orderBy: { createdAt: "asc" },
      include: {
        rooms: { include: { _count: { select: { attendees: { where: takesBed } } } } },
      },
    }),
    prisma.eventRegistration.findMany({
      where: { eventId, status: "CONFIRMED" },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        registrant: { select: { fullName: true } },
        attendees: {
          // Online people don't need a room.
          where: { attendance: "IN_PERSON" },
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            relationship: true,
            ageGroup: true,
            roomId: true,
            member: { select: { fullName: true, gender: true } },
          },
        },
      },
    }),
  ]);

  const rooms = roomTypes.flatMap((t) =>
    t.rooms
      // natural sort so "Room 2" comes before "Room 10"
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
      .map((r) => ({
        id: r.id,
        name: r.name,
        typeId: t.id,
        typeName: t.name,
        beds: r.beds,
        gender: r.gender,
        used: r._count.attendees,
      })),
  );

  return {
    rooms,
    roomTypes: roomTypes.map((t) => ({
      id: t.id,
      name: t.name,
      description: t.description,
      rooms: rooms.filter((r) => r.typeId === t.id),
    })),
    bookings: registrations.filter((r) => r.attendees.length > 0).map((r) => ({
      id: r.id,
      registrant: r.registrant.fullName,
      attendees: r.attendees.map((a) => ({
        id: a.id,
        name: a.member.fullName,
        gender: a.member.gender,
        ageGroup: a.ageGroup,
        relationship: a.relationship,
        roomId: a.roomId,
      })),
    })),
  };
}

export type EventRooms = Awaited<ReturnType<typeof getEventRooms>>;

/**
 * Earlier events with confirmed bookings, newest first, to compare sign-ups
 * against. The default is the latest one in the same category.
 */
export async function getCompareCandidates(event: { id: string; date: Date; category: string }) {
  const events = await prisma.event.findMany({
    where: { id: { not: event.id }, date: { lt: event.date }, registrations: { some: { status: "CONFIRMED" } } },
    orderBy: { date: "desc" },
    take: 20,
    select: { id: true, title: true, date: true, category: true },
  });
  return { events, defaultId: events.find((e) => e.category === event.category)?.id ?? null };
}

/** An event's confirmed sign-ups as people per day before its event day. */
export async function getSignupCurve(eventId: string) {
  const event = await prisma.event.findUnique({
    where: { id: eventId },
    select: {
      title: true,
      date: true,
      registrations: {
        where: { status: "CONFIRMED" },
        select: { createdAt: true, _count: { select: { attendees: true } } },
      },
    },
  });
  if (!event) return null;
  return {
    title: event.title,
    date: event.date,
    curve: toSignupCurve(
      event.registrations.map((r) => ({ at: r.createdAt, people: r._count.attendees })),
      event.date,
    ),
  };
}
