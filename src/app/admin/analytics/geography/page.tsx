import Link from "next/link";
import { can, requirePermission } from "@/lib/auth-guard";
import { getGeographyReport } from "@/lib/reports";
import { KpiCard } from "@/app/admin/_components/kpi-card";
import { ReportHeader } from "../_components/report-shell";
import { MemberMap } from "./_components/member-map";

/** Countries are "abroad" relative to this one. */
const HOME = "GH";

const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : "0%");

export default async function GeographyPage() {
  await requirePermission("read", "Report");
  const [report, canSeeMembers] = await Promise.all([getGeographyReport(), can("read", "Member")]);

  const located = report.total - report.unknown;
  const home = report.countries.find((c) => c.code === HOME);
  const abroad = located - (home?.count ?? 0);
  const withRegion = report.regions.reduce((s, r) => s + r.count, 0);
  const topRegion = report.regions.find((r) => r.countryCode === HOME) ?? report.regions[0];

  return (
    <div className="space-y-6">
      <ReportHeader
        title="Geography"
        description="Where our members live. Click a country to zoom in; Ghana breaks down by region."
        exportHref="/admin/analytics/geography/export"
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          title="Countries reached"
          value={report.countries.length.toLocaleString()}
          deltaLabel={`${located.toLocaleString()} members with a country`}
        />
        <KpiCard title="Outside Ghana" value={pct(abroad, located)} deltaLabel={`${abroad.toLocaleString()} members abroad`} />
        <KpiCard
          title="Top region"
          value={topRegion?.name ?? "—"}
          deltaLabel={topRegion ? `${topRegion.count.toLocaleString()} members` : "No regions recorded yet"}
        />
        <KpiCard
          title="Region recorded"
          value={pct(withRegion, report.total)}
          deltaLabel={`${report.unknown.toLocaleString()} without a country, ${(located - withRegion).toLocaleString()} without a region`}
        />
      </div>

      <MemberMap report={report} canSeeMembers={canSeeMembers} />

      {report.unknown > 0 && canSeeMembers && (
        <p className="text-sm text-muted-foreground">
          {report.unknown.toLocaleString()} member{report.unknown === 1 ? " has" : "s have"} no country recorded.{" "}
          <Link href="/admin/members?countryId=none" className="underline underline-offset-4">
            Review them
          </Link>
        </p>
      )}
    </div>
  );
}
