import { can } from "@/lib/auth-guard";
import { getAdminPrayerRequests, type PrayerStatus } from "@/actions/prayer-requests";
import { Card, CardContent } from "@/app/components/ui/card";
import { parseTableQuery, type TableSearchParams } from "@/app/components/data-table/search-params";
import { FilterTabs } from "@/app/admin/_components/filter-tabs";
import { PrayerRequestsTable } from "./_components/prayer-requests-list";

const TABS: { value: PrayerStatus; label: string }[] = [
  { value: "NEW", label: "New" },
  { value: "IN_PRAYER", label: "In prayer" },
  { value: "PRAYED", label: "Prayed" },
  { value: "ARCHIVED", label: "Archived" },
];

export default async function AdminPrayerRequestsPage({ searchParams }: { searchParams: Promise<TableSearchParams> }) {
  const sp = await searchParams;
  const status = TABS.find((t) => t.value === sp.status)?.value ?? "NEW";
  const query = parseTableQuery(sp);
  const [{ items, total, counts }, canUpdate] = await Promise.all([
    getAdminPrayerRequests({ status, q: query.q, page: query.page, pageSize: query.pageSize }),
    can("update", "PrayerRequest"),
  ]);

  const href = (s: PrayerStatus) => {
    const q = new URLSearchParams();
    if (s !== "NEW") q.set("status", s);
    if (query.q) q.set("q", query.q);
    const str = q.toString();
    return `/admin/prayer-requests${str ? `?${str}` : ""}`;
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Prayer requests</h1>
        <p className="text-sm text-muted-foreground">
          {counts.NEW.toLocaleString("en-GB")} new, {counts.IN_PRAYER.toLocaleString("en-GB")} being prayed for. Requests come
          from the website and from Elim.
        </p>
      </div>

      <FilterTabs
        label="Request status"
        value={status}
        tabs={TABS.map((t) => ({ ...t, href: href(t.value), count: counts[t.value] }))}
      />

      <Card>
        <CardContent>
          <PrayerRequestsTable
            items={items.map((p) => ({
              id: p.id,
              content: p.content,
              name: p.name,
              email: p.email,
              phone: p.phone,
              status: p.status,
              adminNote: p.adminNote,
              createdAt: p.createdAt.toISOString(),
            }))}
            total={total}
            canUpdate={canUpdate}
          />
        </CardContent>
      </Card>
    </div>
  );
}
