"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { cancelRecurringGift, type RecurringGiftRow } from "@/actions/finance";
import { DataTable } from "@/app/components/data-table/data-table";
import { DataTableColumnHeader } from "@/app/components/data-table/data-table-column-header";
import { columnHelper, facetFilterFn } from "@/app/components/data-table/features";
import { Button } from "@/app/components/ui/button";
import { ConfirmAction } from "@/app/admin/_components/confirm-action";
import { StatusBadge, TONE_TEXT, humanize } from "@/app/admin/_components/status-badge";
import { formatDate, formatMoney } from "@/lib/format";

const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

function CancelButton({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  return (
    <ConfirmAction
      trigger={
        <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" aria-label={`Stop ${name}'s monthly gift`}>
          Stop
        </Button>
      }
      title={`Stop ${name}'s monthly gift?`}
      description={
        <p>Their card won&apos;t be charged again. Gifts already received stay in Income. They can start a new one from the Give page.</p>
      }
      confirmLabel="Stop monthly gift"
      destructive
      onConfirm={async () => {
        const res = await cancelRecurringGift(id);
        router.refresh();
        return res;
      }}
    />
  );
}

const col = columnHelper<RecurringGiftRow & { canEdit: boolean }>();

const columns = col.columns([
  col.accessor((r) => r.member?.fullName ?? r.donorName, {
    id: "giver",
    header: ({ column }) => <DataTableColumnHeader column={column} title="Giver" />,
    enableHiding: false,
    cell: ({ row }) => {
      const r = row.original;
      return (
        <div className="text-sm">
          {r.member ? (
            <Link href={`/admin/members/${r.member.id}`} className="font-medium hover:underline">
              {r.member.fullName}
            </Link>
          ) : (
            <span className="font-medium">{r.donorName}</span>
          )}
          {r.email && <p className="text-xs text-muted-foreground">{r.email}</p>}
        </div>
      );
    },
  }),
  col.accessor((r) => r.fund.name, {
    id: "fund",
    header: "Fund",
    cell: ({ row }) => <span className="text-sm">{row.original.fund.name}</span>,
  }),
  col.accessor((r) => r.cardLabel ?? "", {
    id: "card",
    header: "Card",
    cell: ({ row }) => <span className="text-sm text-muted-foreground">{row.original.cardLabel ?? "—"}</span>,
  }),
  col.accessor("createdAt", {
    id: "since",
    header: ({ column }) => <DataTableColumnHeader column={column} title="Since" />,
    cell: ({ row }) => <span className="whitespace-nowrap text-sm tabular-nums">{formatDate(row.original.createdAt)}</span>,
  }),
  col.accessor((r) => r.nextChargeAt ?? "", {
    id: "nextCharge",
    meta: { label: "Next charge" },
    header: ({ column }) => <DataTableColumnHeader column={column} title="Next charge" />,
    cell: ({ row }) => (
      <div className="text-sm">
        <p className="whitespace-nowrap tabular-nums">{row.original.nextChargeAt ? formatDate(row.original.nextChargeAt) : "—"}</p>
        <p className="text-xs text-muted-foreground">on the {ordinal(row.original.dayOfMonth)} each month</p>
      </div>
    ),
  }),
  col.accessor("amount", {
    meta: { label: "Monthly" },
    header: ({ column }) => <DataTableColumnHeader column={column} title="Monthly" className="justify-end" />,
    cell: ({ row }) => <div className="text-right font-mono text-sm tabular-nums">{formatMoney(row.original.amount)}</div>,
  }),
  col.accessor("status", {
    header: "Status",
    filterFn: facetFilterFn,
    cell: ({ row }) => (
      <div className="space-y-0.5">
        <StatusBadge status={row.original.status} />
        {row.original.failedAttempts > 0 && (
          <p className={`text-xs ${TONE_TEXT.warning}`}>
            {row.original.failedAttempts} declined {row.original.failedAttempts === 1 ? "charge" : "charges"}
          </p>
        )}
      </div>
    ),
  }),
  col.display({
    id: "actions",
    header: () => <span className="sr-only">Actions</span>,
    cell: ({ row }) =>
      row.original.canEdit && (row.original.status === "ACTIVE" || row.original.status === "PAUSED") ? (
        <div className="text-right">
          <CancelButton id={row.original.id} name={row.original.member?.fullName ?? row.original.donorName} />
        </div>
      ) : null,
  }),
]);

export function MonthlyTable({ rows, canEdit }: { rows: RecurringGiftRow[]; canEdit: boolean }) {
  return (
    <DataTable
      columns={columns}
      data={rows.map((r) => ({ ...r, canEdit }))}
      searchPlaceholder="Search givers…"
      emptyMessage="Nobody gives monthly yet. Givers set this up themselves on the Give page, by card."
      filters={[
        {
          id: "status",
          title: "Status",
          options: ["ACTIVE", "PAUSED", "CANCELLED"].map((s) => ({ value: s, label: humanize(s) })),
        },
      ]}
    />
  );
}
