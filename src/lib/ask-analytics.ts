/**
 * Filter-and-group over in-memory records for Ask (src/lib/admin-ask.ts).
 * Each record ("fact") has named dimension values: a string, or a list when
 * one record has several (a member in two chapters, ticked checkboxes).
 * "" means not given. Pure, so scripts/ask-check.ts can test it.
 * ponytail: callers load every record into memory; fine to ~50k rows, move
 * the grouping into SQL if the directory grows past that.
 */

export type Fact = {
  values: Record<string, string | string[]>;
  numbers?: Record<string, number>;
  /** What a listed row shows besides dimension values (names, never contacts). */
  item?: Record<string, unknown>;
};

export type AnalyzeArgs = {
  filters?: Record<string, unknown>;
  groupBy?: unknown;
  sum?: unknown;
  list?: unknown;
  show?: unknown;
};

export const NOT_GIVEN = "Not given";
export const ANY = "(any)";
const MAX_GROUPS = 60;
const MAX_LIST = 100;

const norm = (s: string) => s.trim().toLowerCase();
const valuesOf = (f: Fact, dim: string): string[] => {
  const v = f.values[dim];
  const list = Array.isArray(v) ? v : [v ?? ""];
  return list.length ? list.map((x) => x || NOT_GIVEN) : [NOT_GIVEN];
};
const strings = (v: unknown): string[] =>
  (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]).map(String).filter(Boolean);

/** Time-like dimensions read in order; everything else most-first. */
const timeLike = (dim: string) => /(Date|Week|Month|Year)$/.test(dim);

function matches(f: Fact, dim: string, wanted: string[]) {
  const have = valuesOf(f, dim).map(norm);
  return wanted.some((w) =>
    norm(w) === norm(ANY) ? have.some((h) => h !== norm(NOT_GIVEN)) : have.includes(norm(w)),
  );
}

function topValues(facts: Fact[], dim: string, n = 30) {
  const counts = new Map<string, number>();
  for (const f of facts) for (const v of valuesOf(f, dim)) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, n).map(([v]) => v);
}

export function analyze(facts: Fact[], dims: readonly string[], args: AnalyzeArgs) {
  const known = new Set(dims);
  const filters = Object.entries(args.filters ?? {}).map(([dim, v]) => [dim, strings(v)] as const);
  const groupBy = strings(args.groupBy).slice(0, 2);
  const show = strings(args.show);
  const sum = typeof args.sum === "string" && args.sum ? args.sum : null;

  const unknown = [...filters.map(([d]) => d), ...groupBy, ...show].filter((d) => !known.has(d));
  if (unknown.length) return { error: `Unknown dimension(s): ${unknown.join(", ")}`, dimensions: dims };
  if (sum && !facts.some((f) => f.numbers && sum in f.numbers)) {
    const numeric = [...new Set(facts.flatMap((f) => Object.keys(f.numbers ?? {})))];
    return { error: `Can't sum "${sum}".`, summable: numeric };
  }

  // Say which filter values exist nowhere, with the real options, so the model can retry.
  const unmatchedFilters: Record<string, { unmatched: string[]; available: string[] }> = {};
  for (const [dim, wanted] of filters) {
    const missing = wanted.filter((w) => norm(w) !== norm(ANY) && !facts.some((f) => matches(f, dim, [w])));
    if (missing.length) unmatchedFilters[dim] = { unmatched: missing, available: topValues(facts, dim) };
  }

  const rows = facts.filter((f) => filters.every(([dim, wanted]) => !wanted.length || matches(f, dim, wanted)));
  const total = (list: Fact[]) => (sum ? round(list.reduce((s, f) => s + (f.numbers?.[sum] ?? 0), 0)) : undefined);

  let groups: Record<string, unknown>[] | undefined;
  let groupsTruncated: boolean | undefined;
  if (groupBy.length) {
    const buckets = new Map<string, { key: string[]; facts: Fact[] }>();
    for (const f of rows) {
      const combos = groupBy.reduce<string[][]>(
        (acc, dim) => acc.flatMap((c) => valuesOf(f, dim).map((v) => [...c, v])),
        [[]],
      );
      for (const key of combos) {
        const id = JSON.stringify(key);
        const b = buckets.get(id) ?? { key, facts: [] };
        b.facts.push(f);
        buckets.set(id, b);
      }
    }
    const sorted = [...buckets.values()].sort((a, b) =>
      timeLike(groupBy[0]) ? a.key[0].localeCompare(b.key[0]) || b.facts.length - a.facts.length : b.facts.length - a.facts.length,
    );
    groupsTruncated = sorted.length > MAX_GROUPS || undefined;
    groups = sorted.slice(0, MAX_GROUPS).map((b) => ({
      ...Object.fromEntries(groupBy.map((d, i) => [d, b.key[i]])),
      count: b.facts.length,
      percent: rows.length ? round((b.facts.length / rows.length) * 100) : 0,
      ...(sum && { [`sum_${sum}`]: total(b.facts) }),
    }));
  }

  const wantList = args.list === true || args.list === "true";
  const listDims = [...new Set([...filters.map(([d]) => d), ...groupBy, ...show])];
  return {
    matched: rows.length,
    outOf: facts.length,
    ...(sum && { [`sum_${sum}`]: total(rows) }),
    ...(groups && { groups, groupsTruncated }),
    ...(Object.keys(unmatchedFilters).length && { unmatchedFilters }),
    ...(wantList && {
      list: rows.slice(0, MAX_LIST).map((f) => ({
        ...f.item,
        ...Object.fromEntries(listDims.map((d) => [d, valuesOf(f, d).join(", ")])),
      })),
      listTruncated: rows.length > MAX_LIST || undefined,
    }),
  };
}

const round = (n: number) => Math.round(n * 100) / 100;

/** Monday of the week, as YYYY-MM-DD. */
export function weekOf(d: Date) {
  const day = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
}
