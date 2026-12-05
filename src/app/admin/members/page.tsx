import Link from "next/link";
import { listMembers } from "@/actions/members";
import { getHouseholdById } from "@/actions/households";
import { getChurchUnits } from "@/actions/church-units";
import { listTags } from "@/actions/tags";
import { can } from "@/lib/auth-guard";
import { prisma } from "@/lib/database";
import { Button } from "@/app/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
} from "@/app/components/ui/card";
import { Plus, Upload, X } from "lucide-react";
import { Badge } from "@/app/components/ui/badge";
import { MembersTable } from "./_components/members-table";
import {
  parseTableQuery,
  type TableSearchParams,
} from "@/app/components/data-table/search-params";

export default async function MembersPage({
  searchParams,
}: {
  searchParams: Promise<TableSearchParams>;
}) {
  const sp = await searchParams;
  const param = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const householdId = param("householdId");
  const countryId = param("countryId");
  const regionId = param("regionId");
  const query = parseTableQuery(sp, [
    "status",
    "units",
    "tags",
    "age",
  ]);
  const filter = {
    q: query.q,
    householdId: householdId || undefined,
    countryId: countryId || undefined,
    regionId: regionId || undefined,
    ...query.filters,
    sort: query.sort,
    page: query.page,
    pageSize: query.pageSize,
  };

  const [data, units, tags, household, country, region, canImport, canCreate] = await Promise.all([
    listMembers(filter),
    getChurchUnits(true),
    listTags(),
    householdId ? getHouseholdById(householdId) : null,
    countryId && countryId !== "none"
      ? prisma.country.findUnique({ where: { id: countryId }, select: { name: true } })
      : null,
    regionId ? prisma.region.findUnique({ where: { id: regionId }, select: { name: true } }) : null,
    can("import", "Member"),
    can("create", "Member"),
  ]);

  // Scope chips (set by links from households and the Analytics map); each
  // one's ✕ keeps the rest of the URL.
  const without = (key: string) => {
    const rest = new URLSearchParams(
      Object.entries(sp).flatMap(([k, v]) => (k === key || typeof v !== "string" ? [] : [[k, v]])),
    ).toString();
    return `/admin/members${rest ? `?${rest}` : ""}`;
  };
  const chips = [
    householdId && { key: "householdId", label: `Household: ${household?.name ?? "Unknown"}` },
    countryId && {
      key: "countryId",
      label: countryId === "none" ? "No country recorded" : `Country: ${country?.name ?? "Unknown"}`,
    },
    regionId && { key: "regionId", label: `Region: ${region?.name ?? "Unknown"}` },
  ].filter((c): c is { key: string; label: string } => Boolean(c));

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Members</h1>
          <p className="text-sm text-muted-foreground">
            {data.total.toLocaleString()} member{data.total === 1 ? "" : "s"} in
            the directory.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {canImport && (
            <Button asChild variant="outline" size="sm">
              <Link href="/admin/members/import">
                <Upload className="h-4 w-4 mr-1.5" /> Import
              </Link>
            </Button>
          )}
          {canCreate && (
            <Button asChild size="sm">
              <Link href="/admin/members/new">
                <Plus className="h-4 w-4 mr-1.5" /> New member
              </Link>
            </Button>
          )}
        </div>
      </div>

      <Card>
        {chips.length > 0 && (
          <CardHeader className="flex flex-wrap gap-2 pb-4">
            {chips.map((chip) => (
              <Badge key={chip.key} variant="secondary" className="w-fit gap-1.5">
                {chip.label}
                <Link href={without(chip.key)} aria-label={`Remove filter: ${chip.label}`}>
                  <X className="h-3 w-3" />
                </Link>
              </Badge>
            ))}
          </CardHeader>
        )}
        <CardContent>
          <MembersTable
            items={data.items}
            total={data.total}
            units={units}
            tags={tags}
          />
        </CardContent>
      </Card>
    </div>
  );
}
