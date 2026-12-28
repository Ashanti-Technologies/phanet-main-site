import Link from "next/link";
import { Plus } from "lucide-react";
import { listFunds, listIncome } from "@/actions/finance";
import { can, requirePermission } from "@/lib/auth-guard";
import { serializePrisma } from "@/lib/serializers/serializePrisma";
import { Button } from "@/app/components/ui/button";
import { Card, CardContent } from "@/app/components/ui/card";
import { DateRangePicker } from "@/app/admin/_components/date-range-picker";
import { Stat } from "@/app/admin/_components/stat";
import { formatMoney } from "@/lib/format";
import { parseFinanceRange, type FinanceSearchParams } from "../_components/range";
import { IncomeTable } from "./_components/income-table";

export default async function IncomePage({ searchParams }: { searchParams: FinanceSearchParams }) {
  await requirePermission("read", "Income");
  const range = parseFinanceRange(await searchParams);
  const [rows, funds, canCreate, canVoid] = await Promise.all([
    listIncome({ ...range, includeVoided: true }),
    listFunds(),
    can("create", "Income"),
    can("update", "Income"),
  ]);
  // Integer pesewas, like the rest of the ledger math.
  const total = (list: typeof rows) => list.reduce((sum, r) => sum + Math.round(Number(r.amount) * 100), 0) / 100;
  const live = rows.filter((r) => !r.voidedAt);
  const voided = rows.filter((r) => r.voidedAt);
  const unlinked = live.filter((r) => !r.memberId);
  const capped = rows.length === 2000;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 basis-80">
          <h1 className="text-3xl font-semibold tracking-tight">Income</h1>
          <p className="text-sm text-muted-foreground">
            Every gift received in the chosen period: cash, MoMo, bank and online. Mistakes are voided, never deleted.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <DateRangePicker />
          {canCreate && (
            <Button asChild size="sm">
              <Link href="/admin/finance/income/new">
                <Plus className="mr-1.5 h-4 w-4" /> Record income
              </Link>
            </Button>
          )}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Received" value={formatMoney(total(live))} tone="success" />
        <Stat label="Entries" value={live.length.toLocaleString("en-GB")} />
        <Stat label="Not linked to a member" value={formatMoney(total(unlinked))} />
        <Stat label="Voided" value={voided.length.toLocaleString("en-GB")} tone={voided.length ? "danger" : undefined} />
      </div>
      {capped && (
        <p role="status" className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          Showing the newest 2,000 entries, so these totals are incomplete. Choose a shorter period to see everything.
        </p>
      )}
      <Card>
        <CardContent>
          <IncomeTable rows={serializePrisma(rows)} funds={funds.map((f) => f.name)} canEdit={canVoid} />
        </CardContent>
      </Card>
    </div>
  );
}
