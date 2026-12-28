import Link from "next/link";
import { Download, Plus } from "lucide-react";
import { can, requirePermission } from "@/lib/auth-guard";
import { getFinanceSummary } from "@/lib/reports";
import { listBudgets } from "@/actions/finance";
import { formatMoney } from "@/lib/format";
import { Button } from "@/app/components/ui/button";
import { Progress } from "@/app/components/ui/progress";
import { KpiCard } from "@/app/admin/_components/kpi-card";
import { Panel } from "@/app/admin/_components/analytics/panel";
import { DateRangePicker } from "@/app/admin/_components/date-range-picker";
import { FinanceTrendChart } from "./_components/trend-chart";
import { BudgetProgress } from "./_components/budget-progress";
import { METHOD_LABELS } from "./_components/labels";
import { parseFinanceRange, rangeQuery, type FinanceSearchParams } from "./_components/range";

const DAY = 86_400_000;

const monthLabel = (key: string) =>
  new Date(`${key}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" });

/** The last 12 calendar months, oldest first, as `yyyy-mm` keys. */
function lastTwelveMonths(today: Date) {
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - (11 - i), 1));
    return d.toISOString().slice(0, 7);
  });
}

function Breakdown({ title, rows, empty }: { title: string; rows: { label: string; value: number }[]; empty: string }) {
  const total = rows.reduce((s, r) => s + r.value, 0);
  return (
    <Panel title={title}>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="space-y-3">
          {rows.map((r) => {
            const share = total ? Math.round((r.value / total) * 100) : 0;
            return (
              <li key={r.label} className="space-y-1">
                <div className="flex justify-between gap-4 text-sm">
                  <span>{r.label}</span>
                  <span className="font-mono tabular-nums">{formatMoney(r.value)}</span>
                </div>
                <Progress value={share} aria-label={`${r.label}: ${share}%`} className="h-1.5 bg-muted" />
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

export default async function FinanceOverviewPage({ searchParams }: { searchParams: FinanceSearchParams }) {
  await requirePermission("read", "Income");
  const range = parseFinanceRange(await searchParams);
  const days = Math.round((range.to.getTime() - range.from.getTime()) / DAY) + 1;
  const priorTo = new Date(range.from.getTime() - DAY);
  const priorFrom = new Date(priorTo.getTime() - (days - 1) * DAY);

  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const months = lastTwelveMonths(today);

  const [s, prior, year, budgets, canIncome, canExpense, canExport] = await Promise.all([
    getFinanceSummary(range.from, range.to),
    getFinanceSummary(priorFrom, priorTo),
    getFinanceSummary(new Date(`${months[0]}-01T00:00:00Z`), today),
    listBudgets(range),
    can("create", "Income"),
    can("create", "Expense"),
    can("export", "Income"),
  ]);

  const byMonth = new Map(year.monthly.map((m) => [m.label, m]));
  const trend = months.map((key) => ({
    label: monthLabel(key),
    income: byMonth.get(key)?.income ?? 0,
    expense: byMonth.get(key)?.expense ?? 0,
  }));
  const before = (value: number) => `${formatMoney(value)} in the period before`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 basis-80">
          <h1 className="text-3xl font-semibold tracking-tight">Finance</h1>
          <p className="text-sm text-muted-foreground">
            Money received and paid out in the chosen period. Expenses count once they are paid.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <DateRangePicker />
          {canExport && (
            <Button asChild variant="outline" size="sm">
              <Link href={`/admin/finance/export?${rangeQuery(range)}`}>
                <Download className="mr-1.5 h-4 w-4" /> Export CSV
              </Link>
            </Button>
          )}
          {canExpense && (
            <Button asChild variant="outline" size="sm">
              <Link href="/admin/finance/expenses/new">
                <Plus className="mr-1.5 h-4 w-4" /> Record expense
              </Link>
            </Button>
          )}
          {canIncome && (
            <Button asChild size="sm">
              <Link href="/admin/finance/income/new">
                <Plus className="mr-1.5 h-4 w-4" /> Record income
              </Link>
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          title="Income"
          value={formatMoney(s.incomeTotal)}
          delta={prior.incomeTotal > 0 ? ((s.incomeTotal - prior.incomeTotal) / prior.incomeTotal) * 100 : undefined}
          deltaLabel={before(prior.incomeTotal)}
        />
        <KpiCard title="Expenses paid" value={formatMoney(s.expenseTotal)} deltaLabel={before(prior.expenseTotal)} />
        <KpiCard title="Net" value={formatMoney(s.net)} deltaLabel={before(prior.net)} />
        <Link
          href={`/admin/finance/expenses?${rangeQuery(range)}&status=PENDING,APPROVED`}
          className="rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring [&>*]:h-full [&>*]:transition-colors hover:[&>*]:bg-muted/40"
        >
          <KpiCard
            title="Awaiting payment"
            value={formatMoney(s.awaitingPayment)}
            deltaLabel={s.awaitingPayment ? "Open the expenses waiting" : "Nothing waiting"}
          />
        </Link>
      </div>

      <Panel title="Income and expenses, last 12 months" description="Always the last 12 months, whatever period is chosen above.">
        {trend.some((m) => m.income || m.expense) ? (
          <FinanceTrendChart data={trend} />
        ) : (
          <p className="py-10 text-center text-sm text-muted-foreground">
            Nothing recorded in the last 12 months. Record income or an expense to start the chart.
          </p>
        )}
      </Panel>

      {budgets.length > 0 && (
        <Panel
          title="Budgets in this period"
          action={
            <Link href="/admin/finance/budgets" className="text-sm text-primary hover:underline">
              All budgets
            </Link>
          }
        >
          <div className="grid gap-6 md:grid-cols-2">
            {budgets.map((b) => (
              <BudgetProgress key={b.id} b={b} />
            ))}
          </div>
        </Panel>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Breakdown title="Income by fund" rows={s.byFund} empty="No income in this period." />
        <Breakdown
          title="Income by method"
          rows={s.byMethod.map((r) => ({ ...r, label: METHOD_LABELS[r.label as keyof typeof METHOD_LABELS] ?? r.label }))}
          empty="No income in this period."
        />
        <Breakdown title="Expenses by category" rows={s.byCategory} empty="No expenses paid in this period." />
      </div>
    </div>
  );
}
