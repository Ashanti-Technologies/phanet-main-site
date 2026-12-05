// Household table rows, shared by the admin table (browser) and its CSV export
// (server), so both search and filter the same way. Keep this file pure.
import type { TableQuery } from "@/app/components/data-table/search-params";
import { humanize } from "@/app/admin/_components/status-badge";

export type HouseholdMember = {
  id: string;
  fullName: string;
  preferredName: string | null;
  photoUrl: string | null;
  status: string;
  dob: Date | null;
  email: string | null;
  phone: string | null;
  whatsapp: string | null;
  /** Contact fields were blanked (no members.contact for this member). */
  contactHidden: boolean;
  units: string[];
};

export type HouseholdRow = ReturnType<typeof householdRow>;

export const SIZE_LABELS = ["Empty", "1 member", "2–4 members", "5+ members"] as const;

export function sizeLabel(count: number) {
  return SIZE_LABELS[count === 0 ? 0 : count === 1 ? 1 : count < 5 ? 2 : 3];
}

export function householdRow(h: {
  id: string;
  name: string;
  addressLine: string | null;
  city: string | null;
  region: string | null;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
  members: HouseholdMember[];
}) {
  const uniq = (xs: string[]) => [...new Set(xs)].sort();
  return {
    ...h,
    memberCount: h.members.length,
    size: sizeLabel(h.members.length),
    statuses: uniq(h.members.map((m) => humanize(m.status))),
    units: uniq(h.members.flatMap((m) => m.units)),
  };
}

/** Facet filters; each id is also the table column it filters. */
export const HOUSEHOLD_FILTERS = ["size", "city", "region", "statuses", "units"] as const;

/** What the search box matches: name, address and member names. */
export function householdSearchText(r: Pick<HouseholdRow, "name" | "addressLine" | "members">) {
  return [r.name, r.addressLine, ...r.members.map((m) => m.preferredName ?? m.fullName)]
    .filter(Boolean)
    .join(" · ");
}

/** Server-side twin of the table's search + facet filters (for the export). */
export function matchesHouseholdQuery(r: HouseholdRow, query: TableQuery) {
  const q = query.q.toLowerCase();
  const text = [householdSearchText(r), r.city, r.region, r.size].join(" ").toLowerCase();
  if (q && !text.includes(q)) return false;
  return HOUSEHOLD_FILTERS.every((id) => {
    const selected = query.filters[id] ?? [];
    if (!selected.length) return true;
    const value = r[id];
    return Array.isArray(value)
      ? value.some((v) => selected.includes(v))
      : selected.includes(String(value));
  });
}
