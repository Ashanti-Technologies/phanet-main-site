import Link from "next/link";
import { Plus } from "lucide-react";
import { listExpenseCategories, listExpenses } from "@/actions/finance";
import { can, requirePermission } from "@/lib/auth-guard";
import { serializePrisma } from "@/lib/serializers/serializePrisma";
import { Button } from "@/app/components/ui/button";
import { Card, CardContent } from "@/app/components/ui/card";
import { DateRangePicker } from "@/app/admin/_components/date-range-picker";
import { Stat } from "@/app/admin/_components/stat";
import { formatMoney } from "@/lib/format";
import { parseFinanceRange, type FinanceSearchParams } from "../_components/range";
import { ExpensesTable } from "./_components/expenses-table";

export default async function ExpensesPage({ searchParams }: { searchParams: FinanceSearchParams }) {
  await requirePermission("read", "Expense");
  const canEdit = await can("create", "Expense");
  const range = parseFinanceRange(await searchParams);
  const [rows, categories] = await Promise.all([
    listExpenses({ ...range, includeVoided: true }),
    listExpenseCategories(),
  ]);
  // Integer pesewas, like the rest of the ledger math.
  const total = (list: typeof rows) => list.reduce((sum, r) => sum + Math.round(Number(r.amount) * 100), 0) / 100;
  const live = rows.filter((r) => !r.voidedAt);
  const paid = live.filter((r) => r.status === "PAID");
  const approved = live.filter((r) => r.status === "APPROVED");
  const pending = live.filter((r) => r.status === "PENDING");
  const noReceipt = paid.filter((r) => !r.receiptUrl);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 basis-80">
          <h1 className="text-3xl font-semibold tracking-tight">Expenses</h1>
          <p className="text-sm text-muted-foreground">
            Spending in the chosen period. A request is approved, then paid; only paid expenses count as spent.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <DateRangePicker />
          {canEdit && (
            <Button asChild size="sm">
              <Link href="/admin/finance/expenses/new">
                <Plus className="mr-1.5 h-4 w-4" /> Record expense
              </Link>
            </Button>
          )}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Paid" value={formatMoney(total(paid))} />
        <Stat label="Approved, not yet paid" value={formatMoney(total(approved))} tone={approved.length ? "warning" : undefined} />
        <Stat label="Waiting for approval" value={pending.length.toLocaleString("en-GB")} tone={pending.length ? "warning" : undefined} />
        <Stat label="Paid without a receipt" value={noReceipt.length.toLocaleString("en-GB")} tone={noReceipt.length ? "warning" : undefined} />
      </div>
      {rows.length === 2000 && (
        <p role="status" className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          Showing the newest 2,000 expenses, so these totals are incomplete. Choose a shorter period to see everything.
        </p>
      )}
      <Card>
        <CardContent>
          <ExpensesTable rows={serializePrisma(rows)} categories={categories.map((c) => c.name)} />
        </CardContent>
      </Card>
    </div>
  );
}
