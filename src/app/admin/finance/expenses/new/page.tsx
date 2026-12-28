import Link from "next/link";
import { listExpenseCategories, listFunds } from "@/actions/finance";
import { getChurchUnits } from "@/actions/church-units";
import { can, requirePermission } from "@/lib/auth-guard";
import { Card, CardContent } from "@/app/components/ui/card";
import { ExpenseForm } from "../_components/expense-form";

export default async function NewExpensePage() {
  await requirePermission("create", "Expense");
  const [categories, funds, units, canApprove] = await Promise.all([
    listExpenseCategories(),
    listFunds(),
    getChurchUnits(),
    can("approve", "Expense"),
  ]);
  const opts = (rows: { id: string; name: string; isActive: boolean }[]) =>
    rows.filter((r) => r.isActive).map((r) => ({ value: r.id, label: r.name }));

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Link href="/admin/finance/expenses" className="text-sm text-muted-foreground hover:text-foreground">
          ← Expenses
        </Link>
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Record expense</h1>
          <p className="text-sm text-muted-foreground">
            Attach the receipt now: it can&apos;t be added later.{" "}
            {canApprove
              ? "Leave the status pending if someone else still has to approve it."
              : "It is saved as pending until someone approves it."}
          </p>
        </div>
      </div>
      <Card className="max-w-3xl">
        <CardContent>
          <ExpenseForm
            categories={opts(categories)}
            funds={opts(funds)}
            units={opts(units)}
            canApprove={canApprove}
          />
        </CardContent>
      </Card>
    </div>
  );
}
