"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Wallet } from "lucide-react";
import { updateCommitmentFinance } from "@/actions/commitments";
import { DataTable } from "@/app/components/data-table/data-table";
import { DataTableColumnHeader } from "@/app/components/data-table/data-table-column-header";
import { columnHelper } from "@/app/components/data-table/features";
import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/app/components/ui/sheet";
import { Textarea } from "@/app/components/ui/textarea";
import { ErrorBox, Field, OptionSelect, errorText } from "@/app/admin/_components/form-bits";
import { StatusBadge } from "@/app/admin/_components/status-badge";
import { formatDate, formatMoney } from "@/lib/format";

type Status = "PENDING" | "CONFIRMED" | "CANCELLED";

// Shape after serializePrisma (Decimal → number, Date → ISO string).
export type PledgeRow = {
  id: string;
  fullName: string;
  isAnonymous: boolean;
  email: string;
  phone: string | null;
  whatsapp: string | null;
  country: string;
  churchUnit: string | null;
  amountCommitted: number;
  confirmedAmount: number | null;
  confirmedAt: string | null;
  paymentNote: string | null;
  internalNote: string | null;
  status: Status;
  createdAt: string;
};

const STATUS_OPTIONS: { value: Status; label: string }[] = [
  { value: "PENDING", label: "Pending" },
  { value: "CONFIRMED", label: "Confirmed" },
  { value: "CANCELLED", label: "Cancelled" },
];

/** Received so far. A pledge confirmed by hand, with no payment recorded, counts in full (as on the public page). */
const paid = (p: PledgeRow) => p.confirmedAmount ?? (p.status === "CONFIRMED" ? p.amountCommitted : 0);
const balance = (p: PledgeRow) => Math.max(Math.round((p.amountCommitted - paid(p)) * 100) / 100, 0);
const recordHref = (id: string) => `/admin/finance/income/new?commitmentId=${id}`;

const col = columnHelper<PledgeRow>();
const money = (value: number, muted = false) => (
  <div className={`text-right font-mono text-sm tabular-nums ${muted ? "text-muted-foreground" : ""}`}>{formatMoney(value)}</div>
);

function PledgeSheet({
  pledge,
  canEdit,
  canRecord,
  onClose,
}: {
  pledge: PledgeRow;
  canEdit: boolean;
  canRecord: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState(pledge.status);
  const [paymentNote, setPaymentNote] = useState(pledge.paymentNote ?? "");
  const [internalNote, setInternalNote] = useState(pledge.internalNote ?? "");

  function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      try {
        // Amount and date received belong to the ledger (Record payment), so they aren't sent.
        // Status goes only when changed here: this page may be older than the last payment.
        await updateCommitmentFinance({
          id: pledge.id,
          status: status === pledge.status ? undefined : status,
          paymentNote,
          internalNote,
        });
        router.refresh();
        onClose();
      } catch (err) {
        setError(errorText(err, "That didn't save. Try again."));
      }
    });
  }

  const facts = [
    ["Pledged", formatMoney(pledge.amountCommitted)],
    ["Paid", formatMoney(paid(pledge))],
    ["Balance", pledge.status === "CANCELLED" ? null : formatMoney(balance(pledge))],
    ["Last payment", pledge.confirmedAt && formatDate(pledge.confirmedAt)],
    ["Email", pledge.email],
    ["Phone", pledge.phone],
    ["WhatsApp", pledge.whatsapp],
    ["Country", pledge.country],
    ["Church unit", pledge.churchUnit],
    ["Shown on the thank-you wall", pledge.isAnonymous ? "No, asked to stay anonymous" : "Yes, once confirmed"],
  ].filter((f): f is [string, string] => !!f[1]);

  return (
    <>
      <SheetHeader className="border-b pr-10">
        <SheetTitle>{pledge.fullName}</SheetTitle>
        <SheetDescription>Pledged on {formatDate(pledge.createdAt)}.</SheetDescription>
        <div className="pt-1">
          <StatusBadge status={pledge.status} />
        </div>
      </SheetHeader>
      <div className="flex-1 space-y-6 overflow-y-auto p-4">
        <dl className="divide-y text-sm">
          {facts.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 py-2 first:pt-0">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="text-right break-words">{v}</dd>
            </div>
          ))}
        </dl>
        {canRecord && pledge.status !== "CANCELLED" && (
          <Button asChild size="sm" variant="outline">
            <Link href={recordHref(pledge.id)}>
              <Wallet className="mr-1.5 h-4 w-4" /> Record payment
            </Link>
          </Button>
        )}
        {canEdit ? (
          <form onSubmit={save} className="space-y-4 border-t pt-4">
            <Field
              label="Status"
              hint="Recording a payment confirms a pledge by itself. Confirming one here, with no payment recorded, counts the full pledged amount as raised."
            >
              <OptionSelect value={status} onChange={(x) => setStatus(x as Status)} options={STATUS_OPTIONS} placeholder="Status" />
            </Field>
            <Field label="Payment note" hint="How they intend to pay, or how they paid.">
              <Input value={paymentNote} onChange={(e) => setPaymentNote(e.target.value)} />
            </Field>
            <Field label="Internal note" hint="Seen by admins only.">
              <Textarea value={internalNote} onChange={(e) => setInternalNote(e.target.value)} rows={3} />
            </Field>
            <ErrorBox error={error} />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Save
              </Button>
            </div>
          </form>
        ) : (
          (pledge.paymentNote || pledge.internalNote) && (
            <div className="space-y-2 border-t pt-4 text-sm">
              {pledge.paymentNote && <p>{pledge.paymentNote}</p>}
              {pledge.internalNote && <p className="text-muted-foreground">{pledge.internalNote}</p>}
            </div>
          )
        )}
      </div>
    </>
  );
}

export function PledgesTable({
  pledges,
  total,
  canEdit,
  canRecord,
}: {
  pledges: PledgeRow[];
  total: number;
  canEdit: boolean;
  canRecord: boolean;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = pledges.find((p) => p.id === openId) ?? null;

  // Server-side table: only name, pledged amount and date sort (see getCommitmentsByProject).
  const columns = useMemo(
    () =>
      col.columns([
        col.accessor("fullName", {
          id: "name",
          header: ({ column }) => <DataTableColumnHeader column={column} title="Name" />,
          enableHiding: false,
          cell: ({ row }) => {
            const p = row.original;
            const where = [p.churchUnit, p.country].filter(Boolean).join(" · ");
            return (
              <div className="max-w-72 whitespace-normal text-sm">
                <p>
                  <button type="button" className="text-left font-medium hover:underline" onClick={() => setOpenId(p.id)}>
                    {p.fullName}
                  </button>
                  {p.isAnonymous && <span className="ml-2 text-xs text-muted-foreground">Anonymous</span>}
                </p>
                {(p.email || where) && (
                  <p className="text-xs text-muted-foreground">{[p.email, where].filter(Boolean).join(" · ")}</p>
                )}
              </div>
            );
          },
        }),
        col.accessor("amountCommitted", {
          id: "amount",
          meta: { label: "Pledged" },
          header: ({ column }) => <DataTableColumnHeader column={column} title="Pledged" className="justify-end" />,
          cell: ({ row }) => money(row.original.amountCommitted),
        }),
        col.display({
          id: "paid",
          header: () => <div className="text-right">Paid</div>,
          cell: ({ row }) => money(paid(row.original), paid(row.original) === 0),
        }),
        col.display({
          id: "balance",
          header: () => <div className="text-right">Balance</div>,
          cell: ({ row }) =>
            row.original.status === "CANCELLED" ? (
              <div className="text-right text-sm text-muted-foreground">—</div>
            ) : (
              money(balance(row.original), balance(row.original) === 0)
            ),
        }),
        col.accessor("status", {
          header: "Status",
          enableSorting: false,
          cell: ({ row }) => <StatusBadge status={row.original.status} />,
        }),
        col.accessor("createdAt", {
          id: "date",
          meta: { label: "Pledged on" },
          header: ({ column }) => <DataTableColumnHeader column={column} title="Pledged on" />,
          cell: ({ row }) => (
            <span className="whitespace-nowrap text-sm tabular-nums text-muted-foreground">{formatDate(row.original.createdAt)}</span>
          ),
        }),
        col.display({
          id: "actions",
          header: () => <span className="sr-only">Actions</span>,
          cell: ({ row }) =>
            canRecord && row.original.status !== "CANCELLED" && balance(row.original) > 0 ? (
              <div className="text-right">
                <Button asChild size="sm" variant="outline">
                  <Link href={recordHref(row.original.id)}>Record payment</Link>
                </Button>
              </div>
            ) : null,
        }),
      ]),
    [canRecord],
  );

  return (
    <>
      <DataTable
        columns={columns}
        data={pledges}
        rowCount={total}
        searchPlaceholder="Search by name…"
        emptyMessage="No pledges yet. They arrive from the project's public page."
        filters={[{ id: "status", title: "Status", options: STATUS_OPTIONS }]}
      />
      <Sheet open={!!open} onOpenChange={(next) => !next && setOpenId(null)}>
        <SheetContent className="w-full gap-0 sm:max-w-md">
          {open && (
            <PledgeSheet key={open.id} pledge={open} canEdit={canEdit} canRecord={canRecord} onClose={() => setOpenId(null)} />
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
