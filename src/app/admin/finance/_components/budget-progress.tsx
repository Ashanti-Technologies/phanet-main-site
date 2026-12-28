import Link from "next/link";
import type { BudgetWithActuals } from "@/actions/finance";
import { Progress } from "@/app/components/ui/progress";
import { formatDate, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

/** One budget: scope, period and a spent-vs-budget bar. The name opens its expenses. */
export function BudgetProgress({ b, actions }: { b: BudgetWithActuals; actions?: React.ReactNode }) {
  const over = b.spent > b.budget;
  const expenses = `/admin/finance/expenses?from=${b.periodStart}&to=${b.periodEnd}&status=PAID${
    b.category ? `&category=${encodeURIComponent(b.category)}` : ""
  }${b.churchUnit ? `&unit=${encodeURIComponent(b.churchUnit)}` : ""}`;
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <Link href={expenses} className="text-sm font-medium hover:underline">
            {b.name}
          </Link>
          <p className="text-xs text-muted-foreground">
            {[b.category ?? "All categories", b.churchUnit ?? "Whole ministry"].join(" · ")} · {formatDate(b.periodStart)} to{" "}
            {formatDate(b.periodEnd)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <p className="text-sm tabular-nums">
            <span className={cn("font-mono", over && "text-destructive")}>{formatMoney(b.spent)}</span>
            <span className="text-muted-foreground"> of {formatMoney(b.budget)}</span>
          </p>
          {actions}
        </div>
      </div>
      <Progress
        value={Math.min(b.pct, 100)}
        aria-label={`${b.name}: ${b.pct}% spent`}
        className={cn(
          "bg-muted",
          over
            ? "[&>[data-slot=progress-indicator]]:bg-destructive"
            : b.pct >= 85 && "[&>[data-slot=progress-indicator]]:bg-amber-500",
        )}
      />
      <p className={cn("text-xs", over ? "text-destructive" : "text-muted-foreground")}>
        {over ? `${formatMoney(-b.remaining)} over budget` : `${formatMoney(b.remaining)} left, ${b.pct}% spent`}
      </p>
    </div>
  );
}
