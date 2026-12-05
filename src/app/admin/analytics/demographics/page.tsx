import Link from "next/link";
import { requirePermission } from "@/lib/auth-guard";
import { getDemographicsReport, getGeographyReport } from "@/lib/reports";
import { KpiCard } from "@/app/admin/_components/kpi-card";
import { Donut, HBar, TimeBars } from "@/app/admin/_components/analytics/charts";
import { Panel } from "@/app/admin/_components/analytics/panel";
import { topN } from "@/lib/event-analytics";
import { ReportHeader } from "../_components/report-shell";

const tuples = (rows: { label: string; value: number }[]): [string, number][] =>
  rows.map((r) => [r.label, r.value]);
const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : "—");

export default async function DemographicsPage() {
  await requirePermission("read", "Report");
  const [report, geo] = await Promise.all([getDemographicsReport(), getGeographyReport()]);

  const ageKnown = report.ageBuckets.filter((b) => b.label !== "Not given");
  const known = ageKnown.reduce((s, b) => s + b.value, 0);
  const youth = report.ageBuckets.filter((b) => b.label === "Under 18" || b.label === "18-29").reduce((s, b) => s + b.value, 0);
  const genderKnown = report.genderSplit.filter((g) => g.label !== "Not given").reduce((s, g) => s + g.value, 0);
  const guests = report.heardFrom.reduce((s, h) => s + h.value, 0);

  return (
    <div className="space-y-6">
      <ReportHeader
        title="Demographics"
        description="Age, gender, units, where members live and how new guests heard about us."
        exportHref="/admin/analytics/demographics/export"
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard title="Members" value={report.totalMembers.toLocaleString()} deltaLabel="Everyone but deceased" />
        <KpiCard title="Under 30" value={pct(youth, known)} deltaLabel={`of the ${known.toLocaleString()} with a birth date`} />
        <KpiCard
          title="Birth date recorded"
          value={pct(known, report.totalMembers)}
          deltaLabel={`gender recorded for ${pct(genderKnown, report.totalMembers)}`}
        />
        <KpiCard title="Guest sign-ups" value={guests.toLocaleString()} deltaLabel="From the New Here page" />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel title="Age brackets">
          <TimeBars
            labels={report.ageBuckets.map((b) => b.label)}
            values={report.ageBuckets.map((b) => b.value)}
            label="Members per age bracket"
            unit="members"
          />
        </Panel>
        <Panel title="Gender">
          <Donut counts={tuples(report.genderSplit)} label="Members by gender" />
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Units" description="Members can belong to more than one unit.">
          <HBar counts={topN(tuples(report.unitDistribution), 12)} label="Members per unit" unit="members" />
        </Panel>
        <Panel
          title="Top countries"
          action={
            <Link href="/admin/analytics/geography" className="text-xs underline underline-offset-4">
              Open map
            </Link>
          }
        >
          <HBar
            counts={topN(
              geo.countries.map((c): [string, number] => [c.name, c.count]).concat(geo.unknown ? [["Not given", geo.unknown]] : []),
              8,
            )}
            label="Members per country"
            unit="members"
          />
        </Panel>
      </div>

      <Panel title="How new guests heard about PHANET">
        {report.heardFrom.length ? (
          <HBar counts={tuples(report.heardFrom)} label="Guests by how they heard" unit="guests" />
        ) : (
          <p className="py-10 text-center text-sm text-muted-foreground">
            No guest sign-ups yet. They come from the New Here page.
          </p>
        )}
      </Panel>
    </div>
  );
}
