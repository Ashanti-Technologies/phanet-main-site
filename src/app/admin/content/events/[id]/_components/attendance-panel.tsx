import type { Event } from "@/app/generated/prisma/client";
import { loadAttendance } from "@/lib/attendance-data";
import { realSessions } from "@/lib/attendance-analytics";
import { AttendanceDashboard } from "./attendance-dashboard";
import { AttendanceSetup } from "./attendance-setup";

/** Server side of the Attendance tab. Each part shows only with its own permission. */
export async function AttendancePanel({
  event,
  canView,
  canCheckIn,
  canSetUp,
  canExport,
}: {
  event: Event;
  canView: boolean;
  canCheckIn: boolean;
  canSetUp: boolean;
  canExport: boolean;
}) {
  const { people, sessions, checks } = await loadAttendance(event);
  const first = Date.parse(event.date.toISOString().slice(0, 10));
  const last = Date.parse((event.endDate ?? event.date).toISOString().slice(0, 10));
  const days = Array.from({ length: Math.min(31, (last - first) / 86_400_000 + 1) }, (_, i) =>
    new Date(first + i * 86_400_000).toISOString().slice(0, 10),
  );
  return (
    <div className="space-y-8">
      <AttendanceSetup
        eventId={event.id}
        days={days}
        sessions={realSessions(sessions)}
        code={canSetUp ? event.checkInCode : null}
        published={event.status === "PUBLISHED"}
        canCheckIn={canCheckIn}
        canSetUp={canSetUp}
      />
      {canView && (
        <AttendanceDashboard
          people={people}
          sessions={sessions}
          checks={checks}
          exportHref={canExport && checks.length ? `/admin/content/events/${event.id}/attendance/export` : null}
        />
      )}
    </div>
  );
}
