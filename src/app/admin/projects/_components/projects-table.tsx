"use client";

import Link from "next/link";
import type { AdminProjectRow } from "@/actions/projects";
import { FUNDING_LABELS } from "@/app/admin/finance/_components/labels";
import { DataTable } from "@/app/components/data-table/data-table";
import { DataTableColumnHeader } from "@/app/components/data-table/data-table-column-header";
import { columnHelper, facetFilterFn } from "@/app/components/data-table/features";
import { Progress } from "@/app/components/ui/progress";
import { StatusBadge, humanize } from "@/app/admin/_components/status-badge";
import { formatDate, formatMoney } from "@/lib/format";


const col = columnHelper<AdminProjectRow>();

const columns = col.columns([
  col.accessor("title", {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Project" />,
    enableHiding: false,
    cell: ({ row }) => (
      <div className="max-w-80 whitespace-normal text-sm">
        <Link href={`/admin/projects/${row.original.id}`} className="font-medium hover:underline">
          {row.original.title}
        </Link>
        <p className="text-xs text-muted-foreground">{FUNDING_LABELS[row.original.fundingMode]}</p>
      </div>
    ),
  }),
  col.accessor("status", {
    header: "Status",
    filterFn: facetFilterFn,
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  }),
  col.accessor("raised", {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Raised" />,
    cell: ({ row }) => {
      const { raised, targetAmount, title } = row.original;
      const pct = targetAmount > 0 ? Math.round((raised / targetAmount) * 100) : 0;
      return (
        <div className="min-w-52 space-y-1">
          <p className="text-sm tabular-nums">
            <span className="font-mono">{formatMoney(raised)}</span>
            <span className="text-muted-foreground">
              {" "}
              of {formatMoney(targetAmount)} · {pct}%
            </span>
          </p>
          <Progress value={Math.min(pct, 100)} aria-label={`${title}: ${pct}% of target raised`} className="h-1.5 bg-muted" />
        </div>
      );
    },
  }),
  col.accessor("pledges", {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Pledges" className="justify-end" />,
    cell: ({ row }) => <div className="text-right text-sm tabular-nums">{row.original.pledges.toLocaleString("en-GB")}</div>,
  }),
  col.accessor("pendingAmount", {
    meta: { label: "Pledged, not confirmed" },
    header: ({ column }) => <DataTableColumnHeader column={column} title="Pledged, not confirmed" className="justify-end" />,
    cell: ({ row }) => (
      <div className="text-right font-mono text-sm tabular-nums">
        {row.original.pendingAmount ? formatMoney(row.original.pendingAmount) : <span className="text-muted-foreground">—</span>}
      </div>
    ),
  }),
  col.accessor("updatedAt", {
    meta: { label: "Updated" },
    header: ({ column }) => <DataTableColumnHeader column={column} title="Updated" />,
    cell: ({ row }) => <span className="whitespace-nowrap text-sm tabular-nums text-muted-foreground">{formatDate(row.original.updatedAt)}</span>,
  }),
]);

export function ProjectsTable({ projects }: { projects: AdminProjectRow[] }) {
  return (
    <DataTable
      columns={columns}
      data={projects}
      searchPlaceholder="Search projects…"
      filters={[
        {
          id: "status",
          title: "Status",
          options: ["ACTIVE", "FULFILLED", "DISABLED"].map((s) => ({ value: s, label: humanize(s) })),
        },
      ]}
    />
  );
}
