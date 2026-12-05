import { requirePermission } from "@/lib/auth-guard";
import { getGeographyReport, toCsv } from "@/lib/reports";

export async function GET() {
  await requirePermission("export", "Report");
  const report = await getGeographyReport();
  const country = new Map(report.countries.map((c) => [c.code, c.name]));
  const csv = toCsv([
    ...report.countries.map((c) => ({ level: "country", country: c.name, region: "", town: "", members: c.count })),
    ...report.regions.map((r) => ({
      level: "region",
      country: country.get(r.countryCode) ?? r.countryCode,
      region: r.name,
      town: "",
      members: r.count,
    })),
    ...report.cities.map((t) => ({
      level: "town",
      country: country.get(t.countryCode) ?? t.countryCode,
      region: "",
      town: t.name,
      members: t.count,
    })),
    { level: "unknown", country: "", region: "", town: "", members: report.unknown },
  ]);
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="geography-report.csv"',
    },
  });
}
