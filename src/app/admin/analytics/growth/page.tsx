import { requirePermission } from "@/lib/auth-guard";
import { getGrowthReport } from "@/lib/reports";
import { KpiCard } from "@/app/admin/_components/kpi-card";
import { TrendLine } from "@/app/admin/_components/analytics/charts";
import { Panel } from "@/app/admin/_components/analytics/panel";
import { ReportHeader } from "../_components/report-shell";

const monthLabel = (key: string) =>
  new Date(`${key}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" });

export default async function GrowthPage() {
  await requirePermission("read", "Report");
  const report = await getGrowthReport();

  const values = report.monthly.map((m) => m.value);
  const [prev = 0, current = 0] = values.slice(-2);
  const series = values.map((y, i) => ({ x: String(i), y }));

  return (
    <div className="space-y-6">
      <ReportHeader
        title="Growth"
        description="New members added over the last 12 months."
        exportHref="/admin/analytics/growth/export"
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard
          title="New this month"
          value={current.toLocaleString()}
          delta={prev ? ((current - prev) / prev) * 100 : current ? 100 : 0}
          deltaLabel={`vs. ${prev.toLocaleString()} last month`}
          series={series}
        />
        <KpiCard
          title="New in 12 months"
          value={report.totalNew.toLocaleString()}
          deltaLabel={`about ${Math.round(report.totalNew / 12).toLocaleString()} a month`}
          series={series}
          positiveColor="var(--chart-3)"
        />
        <KpiCard
          title="Still active"
          value={report.totalNew ? `${Math.round((report.activeNew / report.totalNew) * 100)}%` : "—"}
          deltaLabel={`${report.activeNew.toLocaleString()} of them are regulars or members`}
        />
      </div>
      <Panel title="New members per month">
        <TrendLine
          labels={report.monthly.map((m) => monthLabel(m.label))}
          values={values}
          label="New members per month"
          unit="new members"
        />
      </Panel>
    </div>
  );
}
