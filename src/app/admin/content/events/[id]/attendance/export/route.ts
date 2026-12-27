import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";
import { prisma } from "@/lib/database";
import { loadAttendance } from "@/lib/attendance-data";
import { realSessions } from "@/lib/attendance-analytics";
import { clock, dayLabel } from "@/lib/check-in-window";
import { toCsv } from "@/lib/reports";

/** One row per person, one column per session with the time they checked in (Ghana time). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requirePermission("export", "EventRegistration");
  const { id } = await params;
  const event = await prisma.event.findUnique({
    where: { id },
    select: { id: true, slug: true, date: true, endDate: true, registrationFields: true },
  });
  if (!event) notFound();

  const { people, names, sessions, checks } = await loadAttendance(event);
  const at = new Map(checks.map((c) => [`${c.serviceId}|${c.personId}`, c.at]));
  const arrival = sessions.find((s) => s.isArrival);
  const held = realSessions(sessions);
  const csv = toCsv(
    people
      .map((p) => ({ ...p, name: names.get(p.id) ?? "" }))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((p) => {
        const arrived = arrival && at.get(`${arrival.id}|${p.id}`);
        const times = held.map((s) => at.get(`${s.id}|${p.id}`));
        return {
          Name: p.name,
          Booking: p.walkIn ? "No booking" : p.online ? "Online" : "In person",
          Relationship: p.walkIn ? "" : p.relationship,
          Gender: p.gender,
          "Age group": p.ageGroup,
          Category: p.lifeStage,
          "Member status": p.memberStatus,
          "Said they'd arrive": p.saidArrival ? dayLabel(p.saidArrival) : "",
          "Said they'd come on": p.days?.map(dayLabel).join("; ") ?? "",
          Arrived: arrived ? `${dayLabel(arrived)} ${clock(arrived)}` : "",
          "Sessions checked in to": times.filter(Boolean).length,
          // The date and time keep columns apart when every day has a "Morning session".
          ...Object.fromEntries(held.map((s, i) => [`${dayLabel(s.date)} ${clock(s.date)} ${s.title}`, times[i] ? clock(times[i]!) : ""])),
        };
      }),
  );
  await logAudit({ action: "event_attendance.export", subject: "Event", subjectId: event.id, actorId: session.user.id });

  return new Response(csv || "No one yet\n", {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${event.slug}-attendance.csv"`,
    },
  });
}
