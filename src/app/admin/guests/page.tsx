import { can } from "@/lib/auth-guard";
import { getGuestChapters, getGuests, type GuestFilter } from "@/actions/guests";
import { listTaskAssignableUsers } from "@/actions/pastoral";
import { Stat } from "@/app/admin/_components/stat";
import { FilterTabs } from "@/app/admin/_components/filter-tabs";
import { ChapterFilter } from "./_components/chapter-filter";
import { GuestsList } from "./_components/guests-list";

const FILTERS: { key: GuestFilter; label: string }[] = [
  { key: "new", label: "Waiting" },
  { key: "active", label: "In progress" },
  { key: "done", label: "Done" },
  { key: "all", label: "All" },
];

const EMPTY: Record<GuestFilter, string> = {
  new: "Nobody is waiting. New sign-ups from the New Here page land here.",
  active: "No welcomes in progress. Guests move here once someone takes them.",
  done: "No finished welcomes yet.",
  all: "No guests yet. They arrive from the New Here page.",
};

export default async function AdminGuestsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; unit?: string }>;
}) {
  const sp = await searchParams;
  const filter = FILTERS.find((f) => f.key === sp.status)?.key ?? "new";
  const unit = sp.unit || undefined;

  const [{ guests, stats, counts }, chapters, users, canSeeMembers, canUpdate] = await Promise.all([
    getGuests({ filter, unit }),
    getGuestChapters(),
    (await can("read", "User")) ? listTaskAssignableUsers() : Promise.resolve([]),
    can("read", "Member"),
    can("update", "Guest"),
  ]);

  const href = (next: { status?: string; unit?: string }) => {
    const q = new URLSearchParams();
    const status = next.status ?? filter;
    const u = "unit" in next ? next.unit : unit;
    if (status !== "new") q.set("status", status);
    if (u) q.set("unit", u);
    const s = q.toString();
    return `/admin/guests${s ? `?${s}` : ""}`;
  };

  const tabCounts: Record<GuestFilter, number | undefined> = {
    new: counts.new,
    active: counts.active,
    done: counts.done,
    all: undefined,
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">New guests</h1>
        <p className="text-sm text-muted-foreground">
          People who planned a first Elim Hour on the New Here page. Take a guest to put their welcome on your task list.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Waiting now" value={stats.waiting} tone={stats.waiting ? "warning" : undefined} />
        <Stat label="Signed up, 90 days" value={stats.total} />
        <Stat label="Welcomed, 90 days" value={stats.welcomed} />
        <Stat label="Now attending, 90 days" value={stats.stayed} tone={stats.stayed ? "success" : undefined} />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <FilterTabs
          label="Follow-up status"
          value={filter}
          tabs={FILTERS.map((f) => ({ value: f.key, label: f.label, href: href({ status: f.key }), count: tabCounts[f.key] }))}
        />
        <ChapterFilter
          value={unit ?? ""}
          options={[{ id: "", name: "All chapters" }, { id: "national", name: "National (no chapter)" }, ...chapters].map((c) => ({
            id: c.id,
            name: c.name,
            href: href({ unit: c.id || undefined }),
          }))}
        />
      </div>

      <GuestsList
        guests={guests}
        chapters={chapters}
        users={users}
        canSeeMembers={canSeeMembers}
        canUpdate={canUpdate}
        empty={EMPTY[filter]}
      />
    </div>
  );
}
