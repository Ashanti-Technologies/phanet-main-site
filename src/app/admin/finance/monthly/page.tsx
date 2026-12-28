import { listRecurringGifts } from "@/actions/finance";
import { can, requirePermission } from "@/lib/auth-guard";
import { formatMoney } from "@/lib/format";
import { Card, CardContent } from "@/app/components/ui/card";
import { Stat } from "@/app/admin/_components/stat";
import { MonthlyTable } from "./_components/monthly-table";

export default async function MonthlyGiftsPage() {
  await requirePermission("read", "Income");
  const [rows, canEdit] = await Promise.all([listRecurringGifts(), can("update", "Income")]);
  const active = rows.filter((r) => r.status === "ACTIVE");
  const paused = rows.filter((r) => r.status === "PAUSED").length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Monthly gifts</h1>
        <p className="text-sm text-muted-foreground">
          Card gifts the site charges every month. Each charge lands in Income like any other gift; a gift pauses after repeated declines.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Active givers" value={active.length.toLocaleString("en-GB")} />
        <Stat label="Expected each month" value={formatMoney(active.reduce((s, r) => s + Math.round(r.amount * 100), 0) / 100)} />
        <Stat label="Paused, card declined" value={paused.toLocaleString("en-GB")} tone={paused ? "warning" : undefined} />
      </div>
      <Card>
        <CardContent>
          <MonthlyTable rows={rows} canEdit={canEdit} />
        </CardContent>
      </Card>
    </div>
  );
}
