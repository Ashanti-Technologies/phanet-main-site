import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { getExpense } from "@/actions/finance";
import { can, requirePermission } from "@/lib/auth-guard";
import { formatDate, formatMoney } from "@/lib/format";
import { Panel } from "@/app/admin/_components/analytics/panel";
import { StatusBadge } from "@/app/admin/_components/status-badge";
import { METHOD_LABELS } from "../../_components/labels";
import { VoidButton } from "../../_components/void-button";
import { ExpenseActions } from "../_components/expense-actions";

export default async function ExpenseDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("read", "Expense");
  const { id } = await params;
  const [e, canEdit, canApprove] = await Promise.all([
    getExpense(id),
    can("update", "Expense"),
    can("approve", "Expense"),
  ]);
  if (!e) notFound();
  const status = e.voidedAt ? "VOIDED" : e.status;

  // Only what is known: a pending request has no method, approver or paid date yet.
  const details = (
    [
      ["Date", formatDate(e.incurredAt)],
      ["Category", e.category.name],
      ["Paid from fund", e.fund?.name ?? "General"],
      ["Church unit", e.churchUnit?.name ?? "Whole ministry"],
      ["Method", e.method && METHOD_LABELS[e.method]],
      ["Reference", e.reference],
    ] satisfies [string, string | null | undefined][]
  ).filter((row): row is [string, string] => !!row[1]);

  const history = [
    { step: "Recorded", at: e.createdAt, note: e.recordedBy.name },
    { step: "Approved", at: e.approvedAt, note: e.approvedBy?.name },
    { step: "Paid", at: e.paidAt, note: null },
    { step: "Voided", at: e.voidedAt, note: e.voidReason },
  ].flatMap((h) => (h.at ? [{ ...h, at: h.at }] : []));

  const waitingFor =
    status === "PENDING" ? "Waiting for approval." : status === "APPROVED" ? "Approved, not paid yet." : null;

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Link href="/admin/finance/expenses" className="text-sm text-muted-foreground hover:text-foreground">
          ← Expenses
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-3xl font-semibold tracking-tight break-words">{e.payee}</h1>
              <StatusBadge status={status} />
            </div>
            <p className="text-sm text-muted-foreground">{e.description}</p>
          </div>
          <p
            className={`font-mono text-3xl font-semibold tabular-nums tracking-tight ${e.voidedAt ? "text-muted-foreground line-through" : ""}`}
          >
            {formatMoney(e.amount)}
          </p>
        </div>
      </div>

      {canEdit && !e.voidedAt && (
        <div className="flex flex-wrap items-center gap-2">
          {canApprove && <ExpenseActions id={e.id} status={e.status} />}
          <VoidButton id={e.id} kind="expense" />
        </div>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <Panel title="Details">
            <dl className="divide-y text-sm">
              {details.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 py-2 first:pt-0 last:pb-0">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="text-right">{v}</dd>
                </div>
              ))}
            </dl>
          </Panel>
          <Panel title="History">
            <ol className="space-y-2 text-sm">
              {history.map(({ step, at, note }) => (
                <li key={step} className="flex flex-wrap justify-between gap-x-4">
                  <span>
                    <span className="font-medium">{step}</span>
                    {note && <span className="text-muted-foreground"> · {note}</span>}
                  </span>
                  <span className="tabular-nums text-muted-foreground">{formatDate(at)}</span>
                </li>
              ))}
            </ol>
            {waitingFor && <p className="mt-3 border-t pt-3 text-sm text-muted-foreground">{waitingFor}</p>}
          </Panel>
        </div>
        <Panel title="Receipt">
          {e.receiptUrl ? (
            <a href={e.receiptUrl} target="_blank" rel="noreferrer" className="block space-y-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- receipts may be any Cloudinary asset */}
              <img src={e.receiptUrl} alt={`Receipt from ${e.payee}`} className="max-h-96 rounded-md border object-contain" />
              <span className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
                Open original <ExternalLink className="h-3.5 w-3.5" />
              </span>
            </a>
          ) : (
            <p className="text-sm text-muted-foreground">
              No receipt was attached when this was recorded. One can&apos;t be added afterwards yet.
            </p>
          )}
        </Panel>
      </div>
    </div>
  );
}
