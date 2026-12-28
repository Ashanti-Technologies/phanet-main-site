"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Pencil } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { TemplateSheet } from "../templates/_components/template-sheet";
import { StatusBadge, TONE_TEXT, humanize } from "@/app/admin/_components/status-badge";
import { DataTable } from "@/app/components/data-table/data-table";
import { DataTableColumnHeader } from "@/app/components/data-table/data-table-column-header";
import {
  columnHelper,
  facetFilterFn,
} from "@/app/components/data-table/features";
import type { FacetOption } from "@/app/components/data-table/data-table-faceted-filter";
import { formatDate, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { CHANNEL_LABEL } from "./message-preview";

type Channel = "EMAIL" | "SMS";

const options = (values: string[]): FacetOption[] =>
  values.map((value) => ({ value, label: value }));
const statusOptions = (values: string[]): FacetOption[] =>
  values.map((value) => ({ value, label: humanize(value) }));
const CHANNELS: FacetOption[] = [
  { value: "EMAIL", label: CHANNEL_LABEL.EMAIL },
  { value: "SMS", label: CHANNEL_LABEL.SMS },
];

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
  channel: Channel;
  subject: string;
  body: string;
  variables: string[];
  type: "Automatic" | "Custom";
  status?: "Set up" | "Not set up";
  system?: { variables: string[]; required: boolean };
  /** Email as it is sent (branded shell), variables left visible. */
  previewHtml?: string;
  /** ISO time of the latest send that used it. */
  lastSent?: string | null;
  uses: number;
};

const NEW_TEMPLATE: TemplateRow = {
  id: "__new",
  name: "New template",
  description: "A message you can start from in Compose.",
  channel: "EMAIL",
  subject: "",
  body: "",
  variables: [],
  type: "Custom",
  uses: 0,
};

const tpl = columnHelper<TemplateRow>();
// Controls inside a clickable row must not also open the sheet in view mode.
const stop = (e: React.MouseEvent) => e.stopPropagation();

function templateColumns(onEdit: ((id: string) => void) | null) {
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
      cell: ({ row }) => <span className="text-sm">{row.original.type}</span>,
    }),
    tpl.accessor((t) => t.status ?? "", {
      id: "status",
      meta: { label: "Wording" },
      header: ({ column }) => <DataTableColumnHeader column={column} title="Wording" />,
      filterFn: facetFilterFn,
      cell: ({ getValue }) =>
        getValue() === "Not set up" ? (
          <StatusBadge status="NOT_SET_UP" label="Not set up, not sending" tone="warning" />
        ) : (
          <span className="text-sm text-muted-foreground">{getValue() || "—"}</span>
        ),
    }),
    tpl.accessor("channel", {
      header: ({ column }) => <DataTableColumnHeader column={column} title="Channel" />,
      filterFn: facetFilterFn,
      cell: ({ row }) => <span className="text-sm">{CHANNEL_LABEL[row.original.channel]}</span>,
    }),
    tpl.accessor((t) => t.subject || t.body, {
      id: "preview",
      meta: { label: "Opening" },
      header: "Opening",
      enableSorting: false,
      cell: ({ getValue }) => (
        <div className="max-w-xs truncate text-xs text-muted-foreground">{getValue() || "—"}</div>
      ),
    }),
    tpl.accessor((t) => t.lastSent ?? "", {
      id: "lastSent",
      meta: { label: "Last sent" },
      header: ({ column }) => <DataTableColumnHeader column={column} title="Last sent" />,
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-sm text-muted-foreground">
          {row.original.lastSent ? formatDate(row.original.lastSent) : "Never"}
        </span>
      ),
    }),
    tpl.accessor("uses", {
      meta: { label: "Sends" },
      header: ({ column }) => <DataTableColumnHeader column={column} title="Sends" className="justify-end" />,
      cell: ({ getValue }) => (
        <div className="text-right font-mono text-sm tabular-nums">{getValue().toLocaleString("en-GB")}</div>
      ),
    }),
    ...(onEdit
      ? [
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
        ]
      : []),
  ]);
}

export function TemplatesTable({
  templates,
  canCreate,
  canEdit,
}: {
  templates: TemplateRow[];
  canCreate: boolean;
  canEdit: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  // "New template" in the page header is a link to ?new=1; the sheet lives here.
  const creating = canCreate && params.get("new") === "1";
  // By id, so the sheet follows the row through refreshes (e.g. after first save).
  const [selected, setSelected] = useState<{ id: string; editing: boolean } | null>(null);
  const columns = useMemo(
    () => templateColumns(canEdit ? (id) => setSelected({ id, editing: true }) : null),
    [canEdit],
  );

  function close() {
    setSelected(null);
    if (creating) router.replace(pathname, { scroll: false });
  }

  return (
    <>
      <DataTable
        columns={columns}
        data={templates}
        hiddenColumns={["preview"]}
        onRowClick={(r) => setSelected({ id: r.id, editing: false })}
        searchPlaceholder="Search templates…"
        emptyMessage="No templates."
        filters={[
          { id: "type", title: "Type", options: options(["Automatic", "Custom"]) },
          { id: "status", title: "Wording", options: options(["Set up", "Not set up"]) },
          { id: "channel", title: "Channel", options: CHANNELS },
        ]}
      />
      <TemplateSheet
        row={creating ? NEW_TEMPLATE : (templates.find((t) => t.id === selected?.id) ?? null)}
        isNew={creating}
        canEdit={canEdit}
        editing={creating || !!selected?.editing}
        onEdit={(editing) => (creating ? close() : setSelected((s) => s && { ...s, editing }))}
        onClose={close}
      />
    </>
  );
}

// --------------------------------------------------------------------- Sent

export type SentRow = {
  id: string;
  name: string;
  channel: Channel;
  status: string;
  recipients: number;
  successes: number;
  failures: number;
  automatic: boolean;
  sentBy: string | null;
  sentAt: string;
};

const sent = columnHelper<SentRow>();

// Server-side table: only `name` and `sent` sort (see listBatches).
const sentColumns = sent.columns([
  sent.accessor("name", {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Message" />,
    enableHiding: false,
    cell: ({ row }) => (
      <Link href={`/admin/messages/batches/${row.original.id}`} className="text-sm font-medium hover:underline">
        {row.original.name}
      </Link>
    ),
  }),
  sent.accessor("channel", {
    header: "Channel",
    enableSorting: false,
    cell: ({ row }) => <span className="text-sm">{CHANNEL_LABEL[row.original.channel]}</span>,
  }),
  sent.accessor("successes", {
    id: "result",
    meta: { label: "Result" },
    header: "Result",
    enableSorting: false,
    cell: ({ row }) => (
      <span className="whitespace-nowrap font-mono text-sm tabular-nums">
        {row.original.successes.toLocaleString("en-GB")} sent
        {row.original.failures > 0 && (
          <span className={TONE_TEXT.danger}> · {row.original.failures.toLocaleString("en-GB")} failed</span>
        )}
      </span>
    ),
  }),
  sent.accessor("status", {
    header: "Status",
    enableSorting: false,
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  }),
  sent.accessor((b) => b.sentBy ?? "", {
    id: "sentBy",
    meta: { label: "Sent by" },
    header: "Sent by",
    enableSorting: false,
    cell: ({ row }) => (
      <span className={cn("text-sm", !row.original.sentBy && "text-muted-foreground")}>
        {row.original.sentBy ?? (row.original.automatic ? "The site" : "—")}
        {row.original.automatic && row.original.sentBy && <span className="text-muted-foreground"> (automatic)</span>}
      </span>
    ),
  }),
  sent.accessor("sentAt", {
    id: "sent",
    header: ({ column }) => <DataTableColumnHeader column={column} title="Sent" />,
    cell: ({ getValue }) => (
      <span className="whitespace-nowrap text-sm tabular-nums text-muted-foreground">{formatDateTime(getValue())}</span>
    ),
  }),
]);

export function SentTable({ items, total }: { items: SentRow[]; total: number }) {
  return (
    <DataTable
      columns={sentColumns}
      data={items}
      rowCount={total}
      searchPlaceholder="Search by name…"
      emptyMessage="Nothing was sent in this period. Widen the dates, or send something from Compose."
      filters={[
        { id: "type", title: "Type", options: options(["Manual", "Automatic"]) },
        { id: "channel", title: "Channel", options: CHANNELS },
        { id: "status", title: "Status", options: statusOptions(["SENDING", "SENT", "PARTIAL", "FAILED"]) },
      ]}
    />
  );
}

// --------------------------------------------------------------- Recipients

export type RecipientRow = {
  id: string;
  memberId: string | null;
  memberName: string | null;
  /** Blank when the viewer may not see contact details. */
  recipient: string;
  status: string;
  provider: string | null;
  error: string | null;
  sentAt: string | null;
};

const rcpt = columnHelper<RecipientRow>();

const recipientColumns = (canSeeMembers: boolean) =>
  rcpt.columns([
    rcpt.accessor((l) => l.memberName ?? l.recipient, {
      id: "recipient",
      header: "Recipient",
      enableSorting: false,
      enableHiding: false,
      cell: ({ row }) => {
        const l = row.original;
        const name = l.memberName ?? (l.recipient ? null : "Not a member");
        return (
          <div className="space-y-0.5">
            {name &&
              (l.memberId && canSeeMembers ? (
                <Link href={`/admin/members/${l.memberId}`} className="text-sm font-medium hover:underline">
                  {name}
                </Link>
              ) : (
                <p className="text-sm font-medium">{name}</p>
              ))}
            {l.recipient && <p className={cn("text-sm", name && "text-xs text-muted-foreground")}>{l.recipient}</p>}
          </div>
        );
      },
    }),
    rcpt.accessor("status", {
      header: "Status",
      enableSorting: false,
      cell: ({ row }) => <StatusBadge status={row.original.status} />,
    }),
    rcpt.accessor((l) => l.provider ?? "", {
      id: "provider",
      meta: { label: "Sent through" },
      header: "Sent through",
      enableSorting: false,
      cell: ({ getValue }) => <span className="text-sm capitalize text-muted-foreground">{getValue() || "—"}</span>,
    }),
    rcpt.accessor((l) => l.sentAt ?? "", {
      id: "sentAt",
      meta: { label: "Sent" },
      header: "Sent",
      enableSorting: false,
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-sm tabular-nums text-muted-foreground">
          {row.original.sentAt ? formatDateTime(row.original.sentAt) : "—"}
        </span>
      ),
    }),
    rcpt.accessor((l) => l.error ?? "", {
      id: "error",
      meta: { label: "Problem" },
      header: "Problem",
      enableSorting: false,
      cell: ({ getValue }) => (
        <div className="max-w-md whitespace-normal break-words text-sm text-destructive">{getValue()}</div>
      ),
    }),
  ]);

export function RecipientsTable({
  logs,
  total,
  canSeeMembers,
  canSeeAddresses,
}: {
  logs: RecipientRow[];
  total: number;
  canSeeMembers: boolean;
  canSeeAddresses: boolean;
}) {
  const columns = useMemo(() => recipientColumns(canSeeMembers), [canSeeMembers]);
  return (
    <DataTable
      columns={columns}
      data={logs}
      rowCount={total}
      searchPlaceholder={canSeeAddresses ? "Search name or address…" : "Search by name…"}
      emptyMessage="No recipients recorded for this send."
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
