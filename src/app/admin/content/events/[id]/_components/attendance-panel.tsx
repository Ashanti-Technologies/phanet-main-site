import Link from "next/link";
import { Download, UserCheck } from "lucide-react";
import type { Event } from "@/app/generated/prisma/client";
import { ensureArrival } from "@/lib/check-in";
import { loadAttendance } from "@/lib/attendance-data";
import { realSessions } from "@/lib/attendance-analytics";
import { clock, dayLabel } from "@/lib/check-in-window";
import { Button } from "@/app/components/ui/button";
import { TabsContent } from "@/app/components/animate-ui/components/animate/tabs";
import { AttendanceDashboard } from "./attendance-dashboard";
import { AttendanceSetup } from "./attendance-setup";
import { CheckedInTable, NotCheckedInTable, type AttendanceRow } from "./attendance-tables";
import { TabViews } from "./tab-views";

/** Server side of the Attendance tab. Each part shows only with its own permission. */
export async function AttendancePanel({
  event,
  canView,
  canSeePeople,
  canCheckIn,
  canSetUp,
  canExport,
}: {
  event: Event;
  canView: boolean;
  /** May see who registered (events.view): needed to list who hasn't checked in. */
  canSeePeople: boolean;
  canCheckIn: boolean;
  canSetUp: boolean;
  canExport: boolean;
}) {
  if (canCheckIn) await ensureArrival(event); // so an arrival can be added from here
  const { people, names, sessions, checks } = await loadAttendance(event);
  const first = Date.parse(event.date.toISOString().slice(0, 10));
  const last = Date.parse((event.endDate ?? event.date).toISOString().slice(0, 10));
  const days = Array.from({ length: Math.min(31, (last - first) / 86_400_000 + 1) }, (_, i) =>
    new Date(first + i * 86_400_000).toISOString().slice(0, 10),
  );

  const arrivalId = sessions.find((s) => s.isArrival)?.id;
  const held = realSessions(sessions);
  const at = new Map(checks.map((c) => [`${c.serviceId}|${c.personId}`, c.at]));
  const seen = new Set(checks.map((c) => c.personId));
  const label = (s: (typeof held)[number]) => `${dayLabel(s.date)}, ${clock(s.date)} · ${s.title}`;
  const editIn = canCheckIn ? event.id : null;
  const rows = people
    .map(
      (p): AttendanceRow => ({
        id: p.id,
        name: names.get(p.id) ?? "",
        booking: p.walkIn ? "No booking" : p.online ? "Online" : "In person",
        ageGroup: p.ageGroup,
        arrivedAt: at.get(`${arrivalId}|${p.id}`) ?? null,
        sessions: held
          .filter((s) => at.has(`${s.id}|${p.id}`))
          .map(label),
        saidArrival: p.saidArrival,
      }),
    )
    .sort((a, b) => a.name.localeCompare(b.name));
  const checkedIn = rows.filter((r) => seen.has(r.id));
  const notYet = rows.filter((r) => !seen.has(r.id) && r.booking === "In person");

  const showNotYet = canView && canSeePeople;
  const views = [
    ...(canView ? [{ value: "checked-in", label: "Checked in", count: checkedIn.length }] : []),
    ...(showNotYet ? [{ value: "not-yet", label: "No check-in yet", count: notYet.length }] : []),
    ...(canSetUp ? [{ value: "setup", label: "Timetable & links" }] : []),
    ...(canView ? [{ value: "attendance-analytics", label: "Analytics" }] : []),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-end gap-2">
        {canView && canExport && checks.length > 0 && (
          <Button asChild variant="outline">
            <a href={`/admin/content/events/${event.id}/attendance/export`}>
              <Download className="mr-1.5 h-3.5 w-3.5" />
              Export CSV
            </a>
          </Button>
        )}
        {canCheckIn && (
          <Button asChild>
            <Link href={`/admin/check-in/${event.id}`}>
              <UserCheck className="mr-2 h-4 w-4" />
              Open check-in
            </Link>
          </Button>
        )}
      </div>

      {views.length > 0 && (
        <TabViews tab="attendance" views={views}>
          {canView && (
            <TabsContent value="checked-in">
              <CheckedInTable rows={checkedIn} sessions={held.map(label)} editIn={editIn} />
            </TabsContent>
          )}
          {showNotYet && (
            <TabsContent value="not-yet" className="space-y-3">
              <p className="max-w-prose text-sm text-muted-foreground">
                Booked to come in person, with no check-in recorded. They may have come without checking in.
              </p>
              <NotCheckedInTable rows={notYet} editIn={editIn} />
            </TabsContent>
          )}
          {canSetUp && (
            <TabsContent value="setup">
              <AttendanceSetup
                eventId={event.id}
                days={days}
                sessions={held}
                code={event.checkInCode}
                published={event.status === "PUBLISHED"}
              />
            </TabsContent>
          )}
          {canView && (
            <TabsContent value="attendance-analytics">
              <AttendanceDashboard people={people} sessions={sessions} checks={checks} />
            </TabsContent>
          )}
        </TabViews>
      )}
    </div>
  );
}
