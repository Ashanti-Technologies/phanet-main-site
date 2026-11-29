"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Pencil } from "lucide-react";
import type {
  MessageBatch,
  MessageLog,
  MessageTemplate,
} from "@/app/generated/prisma/client";
import { Badge } from "@/app/components/ui/badge";
import { Button } from "@/app/components/ui/button";
import { TemplateSheet } from "../templates/_components/template-sheet";
import { StatusBadge, humanize } from "@/app/admin/_components/status-badge";
import { DataTable } from "@/app/components/data-table/data-table";
import { DataTableColumnHeader } from "@/app/components/data-table/data-table-column-header";
import {
  columnHelper,
  facetFilterFn,
} from "@/app/components/data-table/features";
import type { FacetOption } from "@/app/components/data-table/data-table-faceted-filter";

const options = (values: string[]): FacetOption[] =>
  values.map((value) => ({ value, label: value }));

const CHANNELS = options(["EMAIL", "SMS"]);
const statusOptions = (values: string[]): FacetOption[] =>
  values.map((value) => ({ value, label: humanize(value) }));

// ---------------------------------------------------------------- Templates

/** A saved template, or an automatic message (which may not have a saved row yet). */
export type TemplateRow = {
  /** Stable across saves: the system name for automatic messages, else the template id. */
  id: string;
  /** Saved MessageTemplate id, if any. */
  templateId?: string;
  name: string;
  /** Automatic messages: the fixed MessageTemplate name. */
  systemName?: string;
  description?: string;
  channel: MessageTemplate["channel"];
  subject: string;
  body: string;
  variables: string[];
  type: "Automatic" | "Custom";
  status?: "Set up" | "Not set up";
  system?: { variables: string[]; required: boolean };
  /** Full email HTML as sent (automatic emails, branded shell); else the body is previewed bare. */
  previewHtml?: string;
};

const tpl = columnHelper<TemplateRow>();
// Controls inside a clickable row must not also open the sheet in view mode.
const stop = (e: React.MouseEvent) => e.stopPropagation();

function templateColumns(onEdit: (id: string) => void) {
  return tpl.columns([
    tpl.accessor("name", {
      header: ({ column }) => <DataTableColumnHeader column={column} title="Name" />,
      enableHiding: false,
      cell: ({ row }) => (
        <div className="min-w-48 max-w-md space-y-0.5 whitespace-normal">
          <p className="text-sm font-medium">{row.original.name}</p>
          {row.original.description && (
            <p className="line-clamp-2 text-xs text-muted-foreground">{row.original.description}</p>
          )}
        </div>
      ),
    }),
    tpl.accessor("type", {
      header: ({ column }) => <DataTableColumnHeader column={column} title="Type" />,
      filterFn: facetFilterFn,
      cell: ({ row }) => (
        <Badge variant={row.original.type === "Automatic" ? "default" : "outline"}>{row.original.type}</Badge>
      ),
    }),
    tpl.accessor((t) => t.status ?? "", {
      id: "status",
      header: ({ column }) => <DataTableColumnHeader column={column} title="Wording" />,
      filterFn: facetFilterFn,
      cell: ({ getValue }) => <span className="text-xs text-muted-foreground">{getValue() || "—"}</span>,
    }),
    tpl.accessor("channel", {
      header: ({ column }) => <DataTableColumnHeader column={column} title="Channel" />,
      filterFn: facetFilterFn,
      cell: ({ row }) => <Badge variant="outline">{row.original.channel}</Badge>,
    }),
    tpl.accessor((t) => t.subject || t.body, {
      id: "preview",
      header: "Subject / preview",
      enableSorting: false,
      cell: ({ getValue }) => (
        <div className="max-w-sm truncate text-xs text-muted-foreground">{getValue() || "—"}</div>
      ),
    }),
    tpl.display({
      id: "actions",
      header: () => <span className="sr-only">Actions</span>,
      cell: ({ row }) => (
        <div className="flex justify-end" onClick={stop}>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Edit ${row.original.name}`}
            onClick={() => onEdit(row.original.id)}
          >
            <Pencil className="h-4 w-4" />
          </Button>
        </div>
      ),
      enableSorting: false,
      enableHiding: false,
    }),
  ]);
}

export function TemplatesTable({ templates }: { templates: TemplateRow[] }) {
  // By id, so the sheet follows the row through refreshes (e.g. after first save).
  const [selected, setSelected] = useState<{ id: string; editing: boolean } | null>(null);
  const columns = useMemo(() => templateColumns((id) => setSelected({ id, editing: true })), []);
  return (
    <>
      <DataTable
        columns={columns}
        data={templates}
        onRowClick={(r) => setSelected({ id: r.id, editing: false })}
        searchPlaceholder="Search templates…"
        emptyMessage="No templates yet."
        filters={[
          { id: "type", title: "Type", options: options(["Automatic", "Custom"]) },
          { id: "channel", title: "Channel", options: CHANNELS },
        ]}
      />
      <TemplateSheet
        row={templates.find((t) => t.id === selected?.id) ?? null}
        editing={!!selected?.editing}
        onEdit={(editing) => setSelected((s) => s && { ...s, editing })}
        onClose={() => setSelected(null)}
      />
    </>
  );
}

// ------------------------------------------------------------------ Batches

const batch = columnHelper<MessageBatch>();

const batchColumns = batch.columns([
  batch.accessor("name", {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Name" />,
    enableHiding: false,
    cell: ({ row }) => (
      <Link
        href={`/admin/messages/batches/${row.original.id}`}
        className="text-sm font-medium hover:underline"
      >
        {row.original.name}
      </Link>
    ),
  }),
  batch.accessor("channel", {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Channel" />,
    filterFn: facetFilterFn,
    cell: ({ row }) => <Badge variant="outline">{row.original.channel}</Badge>,
  }),
  batch.accessor("recipients", {
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Recipients" />
    ),
    cell: ({ row }) => (
      <span className="text-sm tabular-nums">
        {row.original.successes} / {row.original.recipients}
      </span>
    ),
  }),
  batch.accessor("status", {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Status" />,
    filterFn: facetFilterFn,
    cell: ({ row }) => (
      <StatusBadge status={row.original.status} />
    ),
  }),
  batch.accessor((b) => b.finishedAt ?? b.createdAt, {
    id: "sent",
    header: ({ column }) => <DataTableColumnHeader column={column} title="Sent" />,
    cell: ({ getValue }) => (
      <span className="text-xs text-muted-foreground tabular-nums">
        {getValue().toLocaleString()}
      </span>
    ),
  }),
]);

export function BatchesTable({ batches }: { batches: MessageBatch[] }) {
  return (
    <DataTable
      columns={batchColumns}
      data={batches}
      searchPlaceholder="Search batches…"
      emptyMessage="No batches sent yet."
      filters={[
        { id: "channel", title: "Channel", options: CHANNELS },
        { id: "status", title: "Status", options: statusOptions(["QUEUED", "SENDING", "SENT", "PARTIAL", "FAILED"]) },
      ]}
    />
  );
}

// ------------------------------------------------------- Per-recipient logs

const log = columnHelper<MessageLog>();

const logColumns = log.columns([
  log.accessor("recipient", {
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Recipient" />
    ),
    enableHiding: false,
    cell: ({ row }) => <span className="text-sm">{row.original.recipient}</span>,
  }),
  log.accessor("status", {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Status" />,
    filterFn: facetFilterFn,
    cell: ({ row }) => (
      <StatusBadge status={row.original.status} />
    ),
  }),
  log.accessor((l) => l.providerRef ?? "", {
    id: "providerRef",
    header: "Provider ref",
    enableSorting: false,
    cell: ({ row }) => (
      <span className="text-xs text-muted-foreground font-mono">
        {row.original.providerRef ?? "—"}
      </span>
    ),
  }),
  log.accessor((l) => l.error ?? "", {
    id: "error",
    header: "Error",
    enableSorting: false,
    cell: ({ getValue }) => (
      <div className="text-xs text-destructive max-w-md truncate">
        {getValue()}
      </div>
    ),
  }),
]);

export function MessageLogsTable({ logs }: { logs: MessageLog[] }) {
  return (
    <DataTable
      columns={logColumns}
      data={logs}
      searchPlaceholder="Search recipients…"
      emptyMessage="No recipients."
      filters={[
        {
          id: "status",
          title: "Status",
          options: statusOptions(["QUEUED", "SENT", "DELIVERED", "FAILED", "BOUNCED"]),
        },
      ]}
    />
  );
}
