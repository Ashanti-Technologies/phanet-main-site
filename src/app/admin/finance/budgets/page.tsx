import { listBudgets, listExpenseCategories } from "@/actions/finance";
import { getChurchUnits } from "@/actions/church-units";
import { can, requirePermission } from "@/lib/auth-guard";
import { Card, CardContent } from "@/app/components/ui/card";
import { Section } from "@/app/admin/_components/analytics/panel";
import { EmptyBox } from "@/app/admin/_components/form-bits";
import { Stat } from "@/app/admin/_components/stat";
import { formatMoney } from "@/lib/format";
import { BudgetDialog } from "./_components/budget-dialog";
import { BudgetList } from "./_components/budget-list";

export default async function BudgetsPage() {
  await requirePermission("read", "Budget");
  const [budgets, categories, units, canCreate, canEdit] = await Promise.all([
    listBudgets(),
    listExpenseCategories(),
    getChurchUnits(),
    can("create", "Budget"),
    can("update", "Budget"),
  ]);
  const options = {
    categories: categories.filter((c) => c.isActive).map((c) => ({ value: c.id, label: c.name })),
    units: units.map((u) => ({ value: u.id, label: u.name })),
  };

  const today = new Date().toISOString().slice(0, 10);
  const current = budgets.filter((b) => b.periodStart <= today && b.periodEnd >= today);
  const upcoming = budgets.filter((b) => b.periodStart > today);
  const ended = budgets.filter((b) => b.periodEnd < today);
  const planned = current.reduce((s, b) => s + Math.round(b.budget * 100), 0) / 100;
  const over = current.filter((b) => b.spent > b.budget).length;
  const groups = [
    { title: "Current", description: "Periods that include today.", list: current },
    { title: "Upcoming", description: "Not started yet.", list: upcoming },
    { title: "Ended", description: "Past periods, kept for reference.", list: ended },
  ].filter((g) => g.list.length > 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 basis-80">
          <h1 className="text-3xl font-semibold tracking-tight">Budgets</h1>
          <p className="text-sm text-muted-foreground">
            A budget is a planned amount for a category or church unit over a period. Spend is counted from paid expenses.
          </p>
        </div>
        {canCreate && <BudgetDialog options={options} />}
      </div>
      {budgets.length === 0 ? (
        <EmptyBox>No budgets yet. Add one to see paid expenses measured against a plan.</EmptyBox>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            {/* No "spent" total: one expense can count against several overlapping budgets. */}
            <Stat label="Current budgets" value={current.length.toLocaleString("en-GB")} />
            <Stat label="Planned across them" value={formatMoney(planned)} />
            <Stat label="Over budget" value={over.toLocaleString("en-GB")} tone={over ? "danger" : undefined} />
          </div>
          {groups.map((g) => (
            <Section key={g.title} title={g.title} description={g.description}>
              <Card>
                <CardContent>
                  <BudgetList budgets={g.list} options={options} canEdit={canEdit} />
                </CardContent>
              </Card>
            </Section>
          ))}
        </>
      )}
    </div>
  );
}
