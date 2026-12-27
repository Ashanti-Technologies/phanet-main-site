import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { prisma } from "@/lib/database";
import { requirePermission } from "@/lib/auth-guard";
import { eventTiming, formatEventDate } from "@/lib/events";

export const dynamic = "force-dynamic";

/** Straight to the event that's on; a list only when there's a choice. */
export default async function CheckInEventsPage() {
  await requirePermission("create", "Attendance");
  const recent = new Date(new Date().getTime() - 2 * 86_400_000);
  const events = await prisma.event.findMany({
    where: {
      status: "PUBLISHED",
      AND: [
        { OR: [{ registrationEnabled: true }, { sessions: { some: {} } }] },
        { OR: [{ endDate: { gte: recent } }, { endDate: null, date: { gte: recent } }] },
      ],
    },
    orderBy: { date: "asc" },
    take: 20,
    select: { id: true, title: true, date: true, endDate: true, location: true },
  });
  if (events.length === 1) redirect(`/admin/check-in/${events[0].id}`);

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-semibold tracking-tight">Check-in</h1>
      {events.length === 0 ? (
        <p className="rounded-xl border border-dashed px-5 py-10 text-center text-sm text-muted-foreground">
          No events to check people in to right now. Events with registration show up here once they&apos;re published.
        </p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {events.map((e) => (
            <li key={e.id}>
              <Link href={`/admin/check-in/${e.id}`} className="flex items-center gap-4 px-4 py-4 hover:bg-muted/40">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{e.title}</p>
                  <p className="truncate text-sm text-muted-foreground">
                    {formatEventDate(e.date.toISOString(), e.endDate?.toISOString())} · {eventTiming(e.date, e.endDate).label}
                  </p>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
