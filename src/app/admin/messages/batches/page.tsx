import Link from "next/link";
import { Send } from "lucide-react";
import { listBatches } from "@/actions/messages";
import { can } from "@/lib/auth-guard";
import { Button } from "@/app/components/ui/button";
import { Card, CardContent } from "@/app/components/ui/card";
import { parseTableQuery, type TableSearchParams } from "@/app/components/data-table/search-params";
import { DateRangePicker } from "@/app/admin/_components/date-range-picker";
import { Stat } from "@/app/admin/_components/stat";
import { parseFinanceRange } from "@/app/admin/finance/_components/range";
import { SentTable } from "../_components/message-tables";

export default async function SentPage({ searchParams }: { searchParams: Promise<TableSearchParams> }) {
  const sp = await searchParams;
  const query = parseTableQuery(sp, ["type", "channel", "status"]);
  const range = parseFinanceRange(sp);
  const [{ items, total, period }, canSend] = await Promise.all([
    listBatches({
      q: query.q,
      page: query.page,
      pageSize: query.pageSize,
      sort: query.sort,
      ...query.filters,
      ...range,
    }),
    can("send", "Message"),
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 basis-80">
          <h1 className="text-3xl font-semibold tracking-tight">Sent</h1>
          <p className="text-sm text-muted-foreground">
            Every email and text that went out: the ones you compose and the ones the site sends by itself.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <DateRangePicker />
          {canSend && (
            <Button asChild size="sm">
              <Link href="/admin/messages/compose">
                <Send className="mr-1.5 h-4 w-4" /> Compose
              </Link>
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Sends in this period" value={period.sends.toLocaleString("en-GB")} />
        <Stat label="Messages sent" value={period.successes.toLocaleString("en-GB")} />
        <Stat
          label="Messages failed"
          value={period.failures.toLocaleString("en-GB")}
          tone={period.failures ? "danger" : undefined}
        />
      </div>

      <Card>
        <CardContent>
          <SentTable items={items} total={total} />
        </CardContent>
      </Card>
    </div>
  );
}
