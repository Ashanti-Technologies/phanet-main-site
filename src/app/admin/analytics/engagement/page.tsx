import { requirePermission } from "@/lib/auth-guard";
import { getEngagementReport } from "@/lib/reports";
import { KpiCard } from "@/app/admin/_components/kpi-card";
import { TimeBars } from "@/app/admin/_components/analytics/charts";
import { Panel } from "@/app/admin/_components/analytics/panel";
import { ReportHeader } from "../_components/report-shell";

const shortDate = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });

export default async function EngagementPage() {
  await requirePermission("read", "Report");
  const report = await getEngagementReport();

  const recent = report.serviceAttendance.slice(-12);
  const values = report.serviceAttendance.map((s) => s.value);
  const [prev = 0, last = 0] = values.slice(-2);

  return (
    <div className="space-y-6">
      <ReportHeader
        title="Engagement"
        description="Attendance at recent services and how many people keep coming back."
        exportHref="/admin/analytics/engagement/export"
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          title="Average attendance"
          value={Math.round(report.averageAttendance).toLocaleString()}
          delta={prev ? ((last - prev) / prev) * 100 : 0}
          deltaLabel={`last service: ${last.toLocaleString()}`}
          series={values.map((y, i) => ({ x: String(i), y }))}
        />
        {report.retention.map((r) => (
          <KpiCard
            key={r.label}
            title={`${r.label} retention`}
            value={`${r.value}%`}
            deltaLabel={`of people from the ${r.label} before came back`}
          />
        ))}
      </div>
      <Panel title="Attendance by service" description="Last 12 services, oldest first.">
        <TimeBars
          labels={recent.map((s) => `${shortDate(s.date)} · ${s.label}`)}
          values={recent.map((s) => s.value)}
          label="Check-ins per service"
          unit="check-ins"
        />
      </Panel>
    </div>
  );
}
