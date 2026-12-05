"use client";

import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Download, Plus } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { DataTable } from "@/app/components/data-table/data-table";
import { DataTableColumnHeader } from "@/app/components/data-table/data-table-column-header";
import { columnHelper, facetFilterFn } from "@/app/components/data-table/features";
import { householdSearchText, SIZE_LABELS, type HouseholdRow } from "@/lib/households";
import { HouseholdSheet, MemberAvatar, fmtDate } from "./household-sheet";

const col = columnHelper<HouseholdRow>();

const list = (values: string[]) =>
  values.length ? (
    <span className="line-clamp-2 max-w-48 text-sm" title={values.join(", ")}>
      {values.join(", ")}
    </span>
  ) : (
    <span className="text-muted-foreground">—</span>
  );

const columns = col.columns([
  // The accessor is the search text (name, address, member names); sorting by it is by name.
  col.accessor((r) => householdSearchText(r), {
    id: "name",
    header: ({ column }) => <DataTableColumnHeader column={column} title="Household" />,
    cell: ({ row }) => (
      <div className="min-w-0">
        <p className="font-medium">{row.original.name}</p>
        {row.original.addressLine && (
          <p className="truncate text-xs text-muted-foreground">{row.original.addressLine}</p>
        )}
      </div>
    ),
    enableHiding: false,
  }),
  col.accessor("size", {
    header: "Members",
    cell: ({ row }) => {
      const { members, memberCount } = row.original;
      return (
        <div className="flex items-center gap-2">
          {memberCount > 0 && (
            <div className="flex -space-x-2">
              {members.slice(0, 4).map((m) => (
                <MemberAvatar key={m.id} member={m} className="h-7 w-7 ring-2 ring-background" />
              ))}
            </div>
          )}
          <span className="text-xs text-muted-foreground tabular-nums">
            {memberCount === 0 ? "Empty" : `${memberCount} member${memberCount === 1 ? "" : "s"}`}
          </span>
        </div>
      );
    },
    filterFn: facetFilterFn,
    enableSorting: false,
  }),
  col.accessor("city", {
    header: ({ column }) => <DataTableColumnHeader column={column} title="City" />,
    cell: ({ getValue }) => getValue() || <span className="text-muted-foreground">—</span>,
    filterFn: facetFilterFn,
  }),
  col.accessor("region", {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Region" />,
    cell: ({ getValue }) => getValue() || <span className="text-muted-foreground">—</span>,
    filterFn: facetFilterFn,
  }),
  col.accessor("statuses", {
    header: "Statuses",
    cell: ({ getValue }) => list(getValue()),
    filterFn: facetFilterFn,
    enableSorting: false,
  }),
  col.accessor("units", {
    header: "Units",
    cell: ({ getValue }) => list(getValue()),
    filterFn: facetFilterFn,
    enableSorting: false,
  }),
  col.accessor("createdAt", {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Created" />,
    cell: ({ getValue }) => <span className="text-xs text-muted-foreground tabular-nums">{fmtDate(getValue())}</span>,
  }),
  col.accessor("updatedAt", {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Updated" />,
    cell: ({ getValue }) => <span className="text-xs text-muted-foreground tabular-nums">{fmtDate(getValue())}</span>,
  }),
]);

const options = (values: (string | null)[]) =>
  [...new Set(values.filter((v): v is string => !!v))].sort().map((v) => ({ value: v, label: v }));

export function HouseholdsTable({
  rows,
  canCreate,
  canEdit,
  canDelete,
  canAssign,
  canExport,
}: {
  rows: HouseholdRow[];
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canAssign: boolean;
  canExport: boolean;
}) {
  const params = useSearchParams();
  // By id (or "new"), so the sheet follows the row through refreshes.
  // ?open=<id> deep-links from a member's page.
  const [selectedId, setSelectedId] = useState<string | null>(() => params.get("open"));
  const filters = useMemo(
    () => [
      { id: "size", title: "Size", options: SIZE_LABELS.map((v) => ({ value: v, label: v })) },
      { id: "city", title: "City", options: options(rows.map((r) => r.city)) },
      { id: "region", title: "Region", options: options(rows.map((r) => r.region)) },
      { id: "statuses", title: "Status", options: options(rows.flatMap((r) => r.statuses)) },
      { id: "units", title: "Unit", options: options(rows.flatMap((r) => r.units)) },
    ],
    [rows],
  );

  return (
    <>
      {(canCreate || canExport) && (
        <div className="flex justify-end gap-2">
          {canExport && (
            <Button asChild variant="outline" size="sm">
              {/* Carries the table's search and filters, so the CSV matches the screen. */}
              <a href={`/admin/members/households/export?${params}`}>
                <Download className="mr-2 h-4 w-4" /> Export CSV
              </a>
            </Button>
          )}
          {canCreate && (
            <Button size="sm" onClick={() => setSelectedId("new")}>
              <Plus className="mr-2 h-4 w-4" /> New household
            </Button>
          )}
        </div>
      )}
      <DataTable
        columns={columns}
        data={rows}
        filters={filters}
        onRowClick={(r) => setSelectedId(r.id)}
        searchPlaceholder="Search households and members…"
        emptyMessage="No households yet."
      />
      <HouseholdSheet
        selectedId={selectedId}
        row={rows.find((r) => r.id === selectedId) ?? null}
        onSelect={setSelectedId}
        canEdit={canEdit}
        canDelete={canDelete}
        canAssign={canAssign}
      />
    </>
  );
}
