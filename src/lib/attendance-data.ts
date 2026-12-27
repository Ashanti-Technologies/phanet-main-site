// Loads an event's check-ins for the Attendance tab and its CSV. The maths is in attendance-analytics.ts.
import { prisma } from "@/lib/database";
import { BOOKED } from "@/lib/check-in";
import { plannedDays, type AttendancePerson, type AttendanceSession, type Check } from "@/lib/attendance-analytics";
import { titleCase } from "@/lib/event-analytics";
import { AGE_LABELS, REL_LABELS } from "@/lib/event-registration";
import { LIFE_STAGE_LABELS } from "@/lib/life-stage";
import { parseRegistrationFields, type Answers } from "@/lib/schemas/event-registration.schema";

const member = {
  select: { id: true, fullName: true, gender: true, status: true, phanetProfile: { select: { lifeStage: true } } },
} as const;

/** Names come back separately: only the CSV needs them, the browser doesn't. */
export async function loadAttendance(event: { id: string; date: Date; endDate: Date | null; registrationFields: unknown }) {
  const eventId = event.id;
  const [sessions, attendees, unbooked, checks] = await Promise.all([
    prisma.service.findMany({
      where: { eventId },
      orderBy: { date: "asc" },
      select: { id: true, title: true, isArrival: true, date: true, endsAt: true, startedAt: true, headcount: true },
    }),
    prisma.eventAttendee.findMany({
      where: { eventId, registration: { status: BOOKED } },
      select: { ageGroup: true, attendance: true, relationship: true, answers: true, member, registration: { select: { answers: true } } },
    }),
    prisma.member.findMany({
      where: {
        attendance: { some: { service: { eventId } } },
        eventAttendances: { none: { eventId, registration: { status: BOOKED } } },
      },
      select: {
        ...member.select,
        attendance: { where: { service: { eventId }, ageGroup: { not: null } }, take: 1, select: { ageGroup: true } },
      },
    }),
    prisma.attendance.findMany({
      where: { service: { eventId } },
      select: { serviceId: true, memberId: true, checkedInAt: true, createdAt: true, method: true },
    }),
  ]);

  const fields = parseRegistrationFields(event.registrationFields);
  const about = (m: Omit<(typeof unbooked)[number], "attendance">, ageGroup: string | null | undefined) => ({
    id: m.id,
    lifeStage: m.phanetProfile?.lifeStage ? LIFE_STAGE_LABELS[m.phanetProfile.lifeStage] : "",
    ageGroup: ageGroup ? AGE_LABELS[ageGroup] : "",
    gender: titleCase(m.gender ?? ""),
    memberStatus: titleCase(m.status),
  });
  const people: AttendancePerson[] = [
    ...attendees.map((a) => ({
      ...about(a.member, a.ageGroup),
      walkIn: false,
      online: a.attendance === "ONLINE",
      relationship: REL_LABELS[a.relationship] ?? a.relationship,
      ...plannedDays(
        { personAnswers: (a.answers ?? {}) as Answers, bookingAnswers: (a.registration.answers ?? {}) as Answers },
        fields,
        event,
      ),
    })),
    ...unbooked.map((m) => ({
      ...about(m, m.attendance[0]?.ageGroup),
      walkIn: true,
      online: false,
      relationship: "No booking",
      days: null,
      saidArrival: null,
    })),
  ];
  return {
    people,
    names: new Map([...attendees.map((a) => a.member), ...unbooked].map((m) => [m.id, m.fullName])),
    sessions: sessions.map(
      (s): AttendanceSession => ({
        ...s,
        date: s.date.toISOString(),
        endsAt: s.endsAt?.toISOString() ?? null,
        startedAt: s.startedAt?.toISOString() ?? null,
      }),
    ),
    checks: checks.map(
      (c): Check => ({
        serviceId: c.serviceId,
        personId: c.memberId,
        at: c.checkedInAt.toISOString(),
        savedAt: c.createdAt.toISOString(),
        self: c.method === "SELF",
      }),
    ),
  };
}
