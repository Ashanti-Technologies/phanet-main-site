import { notFound } from "next/navigation";
import { prisma } from "@/lib/database";
import { requirePermission } from "@/lib/auth-guard";
import { ensureArrival, loadDesk } from "@/lib/check-in";
import { clock, dayLabel, openSessions } from "@/lib/check-in-window";
import { CheckInDesk } from "../_components/check-in-desk";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ eventId: string }>; searchParams: Promise<{ session?: string }> };

export default async function CheckInDeskPage({ params, searchParams }: Props) {
  await requirePermission("create", "Attendance");
  const [{ eventId }, { session: requested }] = await Promise.all([params, searchParams]);
  const event = await prisma.event.findUnique({
    where: { id: eventId },
    select: {
      id: true,
      title: true,
      date: true,
      sessions: {
        where: { isArrival: false },
        orderBy: { date: "asc" },
        select: { id: true, title: true, date: true, endsAt: true },
      },
    },
  });
  if (!event) notFound();
  const arrival = await ensureArrival(event);

  // The session people are coming to now (the latest, if they overlap), else arrival.
  const current = event.sessions.some((s) => s.id === requested) || requested === arrival
    ? requested!
    : (openSessions(event.sessions, new Date()).at(-1)?.id ?? arrival);
  const desk = await loadDesk(current);
  if (!desk) notFound();

  return (
    <CheckInDesk
      eventId={event.id}
      eventTitle={event.title}
      arrivalId={arrival}
      eventDate={event.date.toISOString()}
      sessions={event.sessions.map((s) => ({
        id: s.id,
        date: s.date.toISOString(),
        endsAt: s.endsAt?.toISOString() ?? null,
        title: s.title,
        label: `${dayLabel(s.date)}, ${clock(s.date)} · ${s.title}`,
      }))}
      initialSession={current}
      initialDesk={desk}
    />
  );
}
