"use client";

import Link from "next/link";
import { Download } from "lucide-react";
import { DataTable } from "@/app/components/data-table/data-table";
import { DataTableColumnHeader } from "@/app/components/data-table/data-table-column-header";
import { columnHelper } from "@/app/components/data-table/features";
import { Button } from "@/app/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/app/components/ui/dropdown-menu";
import { formatMoney } from "@/lib/format";

export type GiverRow = {
  id: string;
  fullName: string;
  household: { id: string; name: string } | null;
  gifts: number;
  total: number;
};

const col = columnHelper<GiverRow & { year: number }>();

const columns = col.columns([
  col.accessor("fullName", {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Member" />,
    enableHiding: false,
    cell: ({ row }) => (
      <Link href={`/admin/members/${row.original.id}`} className="text-sm font-medium hover:underline">
        {row.original.fullName}
      </Link>
    ),
  }),
  col.accessor((r) => r.household?.name ?? "", {
    id: "household",
    header: "Household",
    cell: ({ row }) => <span className="text-sm text-muted-foreground">{row.original.household?.name ?? "—"}</span>,
  }),
  col.accessor("gifts", {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Gifts" className="justify-end" />,
    cell: ({ row }) => <div className="text-right text-sm tabular-nums">{row.original.gifts.toLocaleString("en-GB")}</div>,
  }),
  col.accessor("total", {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Total" className="justify-end" />,
    cell: ({ row }) => <div className="text-right font-mono text-sm tabular-nums">{formatMoney(row.original.total)}</div>,
  }),
  col.display({
    id: "download",
    header: () => <span className="sr-only">Download</span>,
    cell: ({ row }) => {
      const { id, household, year, fullName } = row.original;
      const base = `/admin/finance/statements/download?year=${year}`;
      if (!household) {
        return (
          <div className="flex justify-end">
            <Button asChild size="sm" variant="outline">
              <a href={`${base}&memberId=${id}`} aria-label={`Download ${fullName}'s statement`}>
                <Download className="mr-1.5 h-4 w-4" /> Statement
              </a>
            </Button>
          </div>
        );
      }
      return (
        <div className="flex justify-end">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" variant="outline" aria-label={`Download a statement for ${fullName}`}>
                <Download className="mr-1.5 h-4 w-4" /> Statement
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem asChild>
                <a href={`${base}&memberId=${id}`}>{fullName} only</a>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <a href={`${base}&householdId=${household.id}`}>Whole household: {household.name}</a>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      );
    },
  }),
]);

export function GiversTable({ rows, year }: { rows: GiverRow[]; year: number }) {
  return (
    <DataTable
      columns={columns}
      data={rows.map((r) => ({ ...r, year }))}
      searchPlaceholder="Search members…"
      emptyMessage={`No gifts are linked to a member in ${year}, so there are no statements to make.`}
    />
  );
}
