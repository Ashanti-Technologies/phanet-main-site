import type { AttendeeRow } from "@/lib/event-registration";
import { toAnalyticsRow } from "@/lib/event-analytics";
import type { RegistrationField } from "@/lib/schemas/event-registration.schema";
import type { RegistrationProgress } from "@/lib/registration-drafts";
import { AnalyticsDashboard, type CompareProps } from "./analytics-dashboard";

/** Server side of the Analytics tab: slims rows (no contact details) and shapes the form funnel. */
export function AnalyticsPanel({
  rows,
  fields,
  showFees,
  progress,
  eventDate,
  live,
  beds,
  compare,
}: {
  rows: AttendeeRow[];
  fields: RegistrationField[];
  showFees: boolean;
  progress: RegistrationProgress;
  eventDate: Date;
  live: boolean;
  beds: { used: number; total: number } | null;
  compare: CompareProps;
}) {
  const { funnel } = progress;
  const hasDetailsStep = fields.some((f) => f.scope === "booking");
  const stages = [
    ...funnel.steps
      .filter((s) => s.step !== "DETAILS" || hasDetailsStep)
      .map((s, i) => ({ id: s.step, label: i === 0 ? "Started" : s.label, value: s.count })),
    { id: "BOOKED", label: "Booked", value: funnel.completed },
  ];
  const note =
    funnel.reminded > 0
      ? `${funnel.completedAfterReminder} of ${funnel.reminded} reminded finished afterwards. Not filtered.`
      : null;

  return (
    <AnalyticsDashboard
      rows={rows.map((r) => toAnalyticsRow(r, fields))}
      fields={fields}
      showFees={showFees}
      funnel={{ stages, note }}
      eventDate={eventDate.toISOString()}
      live={live}
      beds={beds}
      compare={compare}
    />
  );
}
