"use client";

import { useMemo } from "react";
import { Badge } from "@/app/components/ui/badge";
import { DataTable } from "@/app/components/data-table/data-table";
import { DataTableColumnHeader } from "@/app/components/data-table/data-table-column-header";
import { columnHelper, facetFilterFn } from "@/app/components/data-table/features";

export type AuditRow = {
  id: string;
  createdAt: Date;
  actor: string;
  action: string;
  subject: string;
  subjectId: string | null;
  /** Pretty-printed JSON, or "" — kept as a string so search covers it. */
  meta: string;
};

const col = columnHelper<AuditRow>();

const columns = col.columns([
  col.accessor("createdAt", {
    header: ({ column }) => <DataTableColumnHeader column={column} title="When" />,
    cell: ({ getValue }) => (
      <span className="whitespace-nowrap text-xs text-muted-foreground tabular-nums">{getValue().toLocaleString()}</span>
    ),
  }),
  col.accessor("actor", {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Who" />,
    cell: ({ getValue }) => <span className="text-sm">{getValue()}</span>,
  }),
  col.accessor("action", {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Action" />,
    cell: ({ getValue }) => <code className="text-xs">{getValue()}</code>,
  }),
  col.accessor("subject", {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Subject" />,
    filterFn: facetFilterFn,
    cell: ({ getValue }) => <Badge variant="outline">{getValue()}</Badge>,
  }),
  col.accessor((r) => r.subjectId ?? "", {
    id: "subjectId",
    header: "Record",
    enableSorting: false,
    cell: ({ getValue }) => <span className="font-mono text-[11px] text-muted-foreground">{getValue()}</span>,
  }),
  col.accessor("meta", {
    header: "Details",
    enableSorting: false,
    cell: ({ getValue }) =>
      getValue() ? (
        <details>
          <summary className="cursor-pointer text-xs text-muted-foreground">Show</summary>
          <pre className="mt-1 max-w-md overflow-x-auto rounded bg-muted p-2 text-[11px]">{getValue()}</pre>
        </details>
      ) : null,
  }),
]);

export function AuditTable({ rows }: { rows: AuditRow[] }) {
  const subjects = useMemo(
    () => [...new Set(rows.map((r) => r.subject))].sort().map((value) => ({ value, label: value })),
    [rows],
  );
  return (
    <DataTable
      columns={columns}
      data={rows}
      searchPlaceholder="Search people, actions, ids, details…"
      emptyMessage="Nothing logged in this window."
      filters={[{ id: "subject", title: "Subject", options: subjects }]}
    />
  );
}
