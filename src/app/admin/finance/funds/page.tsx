import { listExpenseCategories, listFunds } from "@/actions/finance";
import { can, requirePermission } from "@/lib/auth-guard";
import { getFinanceSummary } from "@/lib/reports";
import { Panel } from "@/app/admin/_components/analytics/panel";
import { NameList } from "./_components/name-list";

export default async function FundsPage() {
  await requirePermission("read", "Fund");
  const today = new Date();
  const year = today.getUTCFullYear();
  const [funds, categories, summary, canEditFunds, canEditCategories] = await Promise.all([
    listFunds(),
    listExpenseCategories(),
    getFinanceSummary(new Date(Date.UTC(year, 0, 1)), today),
    can("update", "Fund"),
    can("update", "ExpenseCategory"),
  ]);
  const received = new Map(summary.byFund.map((r) => [r.label, r.value]));
  const spent = new Map(summary.byCategory.map((r) => [r.label, r.value]));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Funds & categories</h1>
        <p className="text-sm text-muted-foreground">
          Funds are where giving goes; categories are what money is spent on. Switch one off to stop using it: entries
          already recorded keep their label.
        </p>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Funds" description={`With income received in ${year}.`}>
          <NameList
            kind="fund"
            canEdit={canEditFunds}
            items={funds.map(({ id, name, isActive }) => ({ id, name, isActive, total: received.get(name) ?? 0 }))}
          />
        </Panel>
        <Panel title="Expense categories" description={`With expenses paid in ${year}.`}>
          <NameList
            kind="category"
            canEdit={canEditCategories}
            items={categories.map(({ id, name, isActive }) => ({ id, name, isActive, total: spent.get(name) ?? 0 }))}
          />
        </Panel>
      </div>
    </div>
  );
}
