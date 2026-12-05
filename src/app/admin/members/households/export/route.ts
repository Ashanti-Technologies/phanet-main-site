import type { NextRequest } from "next/server";
import { listHouseholds } from "@/actions/households";
import { requireOrgWide } from "@/lib/auth-guard";
import { HOUSEHOLD_FILTERS, matchesHouseholdQuery } from "@/lib/households";
import { parseTableQuery } from "@/app/components/data-table/search-params";
import { toCsv } from "@/lib/reports";

/** The households table as CSV, with the same search and filters as on screen. */
export async function GET(req: NextRequest) {
  await requireOrgWide("export", "Member");
  const query = parseTableQuery(req.nextUrl.searchParams, HOUSEHOLD_FILTERS);
  const rows = (await listHouseholds()).filter((r) => matchesHouseholdQuery(r, query));
  const day = (d: Date) => d.toISOString().slice(0, 10);
  // No member contact fields here: members.export doesn't include members.contact.
  const csv = toCsv(
    rows.map((r) => ({
      household: r.name,
      address: r.addressLine,
      city: r.city,
      region: r.region,
      member_count: r.memberCount,
      members: r.members.map((m) => m.fullName).join("; "),
      statuses: r.statuses.join("; "),
      units: r.units.join("; "),
      notes: r.notes,
      created: day(r.createdAt),
      updated: day(r.updatedAt),
    })),
  );
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="households-${day(new Date())}.csv"`,
    },
  });
}
