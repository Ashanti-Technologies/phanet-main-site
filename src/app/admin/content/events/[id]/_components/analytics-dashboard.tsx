"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import {
  alignCurve,
  answerCounts,
  applyFilters,
  countBy,
  DIMENSIONS,
  feeTotals,
  isBlank,
  kpis,
  paymentCounts,
  signupSeries,
  checkinsByHour,
  TEXT_TYPES,
  topN,
  type AnalyticsRow,
  type Dimension,
  type Filters,
  type SignupCurve,
} from "@/lib/event-analytics";
import { answerText, fieldAnswer, type RegistrationField } from "@/lib/schemas/event-registration.schema";
import { formatMoney } from "@/lib/format";
import type { FunnelStage } from "@/app/components/charts/funnel-chart";
import { Button } from "@/app/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/app/components/ui/select";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/app/components/animate-ui/components/radix/accordion";
import { DataTableFacetedFilter } from "@/app/components/data-table/data-table-faceted-filter";
import { KpiCard } from "@/app/admin/_components/kpi-card";
import { Donut, FormFunnel, Gauge, HBar, SignupsChart, TimeBars } from "@/app/admin/_components/analytics/charts";
import { Panel, Section } from "@/app/admin/_components/analytics/panel";

export type CompareProps = {
  options: { id: string; title: string; date: string }[];
  selectedId: string | null;
  curve: SignupCurve | null;
  eventDate: string | null;
};

type Props = {
  rows: AnalyticsRow[];
  fields: RegistrationField[];
  showFees: boolean;
  funnel: { stages: FunnelStage[]; note: string | null };
  eventDate: string;
  live: boolean;
  beds: { used: number; total: number } | null;
  compare: CompareProps;
};

const CHOICE_TYPES = new Set<RegistrationField["type"]>(["select", "checkbox", "checkboxes", "days", "nights", "date", "location", "number"]);

/** Who's coming, how sign-ups are going, money and the live check-in, all re-sliced by the filter bar. */
export function AnalyticsDashboard({ rows: all, fields, showFees, funnel, eventDate, live, beds, compare }: Props) {
  const router = useRouter();
  const [filters, setFilters] = useState<Filters>({});
  const [now] = useState(() => new Date());
  const rows = useMemo(() => applyFilters(all, filters), [all, filters]);
  const filtered = rows.length !== all.length;
  const toggle = (d: Dimension) => (value: string) => {
    if (/^\d+ more$/.test(value)) return;
    setFilters((f) => {
      const cur = f[d] ?? [];
      return { ...f, [d]: cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value] };
    });
  };

  const event = useMemo(() => new Date(eventDate), [eventDate]);
  const k = kpis(rows, now);
  const series = useMemo(() => signupSeries(rows, { now, eventDate: event }), [rows, now, event]);
  const compareValues = useMemo(
    () =>
      compare.curve && compare.eventDate ? alignCurve(compare.curve, series.days, new Date(compare.eventDate)) : null,
    [compare.curve, compare.eventDate, series.days],
  );
  const compareTitle = compare.options.find((o) => o.id === compare.selectedId)?.title ?? null;
  const trend = (subset: AnalyticsRow[]) => ({
    delta: kpis(subset, now).weekDelta,
    series: signupSeries(subset, { now, eventDate: event })
      .daily.slice(-30)
      .map((y, x) => ({ x: String(x), y })),
  });
  const visitors = rows.filter((r) => r.memberStatus === "Visitor");
  const money = feeTotals(rows);
  const hasOnline = all.some((r) => r.attendance === "Online");
  const showLive = live || all.some((r) => r.checkedInAt);
  const summary = fields.filter((f) => f.summary);
  const charted = summary.filter((f) => CHOICE_TYPES.has(f.type));
  const listed = summary
    .filter((f) => TEXT_TYPES.includes(f.type))
    .map((f) => ({ f, answered: rows.filter((r) => answerText(fieldAnswer(r, f))) }))
    .filter((x) => x.answered.length);

  const filterDims: Dimension[] = [
    ...(hasOnline ? (["attendance"] as const) : []),
    "lifeStage",
    "ageGroup",
    "gender",
    "country",
    "memberStatus",
    ...(showFees ? (["tierName"] as const) : []),
  ];

  if (!all.length && !funnel.stages[0]?.value) {
    return (
      <p className="rounded-xl border border-dashed px-5 py-10 text-center text-sm text-muted-foreground">
        Numbers show up here once people start registering.
      </p>
    );
  }

  return (
    <div className="space-y-8">
      {/* Filter bar */}
      <div className="flex flex-wrap items-center gap-2">
        {filterDims.map((d) => (
          <DataTableFacetedFilter
            key={d}
            title={DIMENSIONS[d].title}
            options={countBy(all, d).map(([value]) => ({ label: value, value }))}
            selected={filters[d] ?? []}
            onChange={(values) => setFilters((f) => ({ ...f, [d]: values }))}
            facets={new Map(countBy(applyFilters(all, { ...filters, [d]: [] }), d))}
          />
        ))}
        {filtered && (
          <Button variant="ghost" size="sm" className="h-8" onClick={() => setFilters({})}>
            Reset
            <X />
          </Button>
        )}
        <p className="ml-auto text-sm text-muted-foreground tabular-nums">
          {filtered ? `Showing ${rows.length} of ${all.length} people` : `${all.length} people`}
        </p>
      </div>

      {filtered && !rows.length ? (
        <p className="rounded-xl border border-dashed px-5 py-10 text-center text-sm text-muted-foreground">
          No one matches these filters.
        </p>
      ) : (
        <>
          {/* Headline numbers */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard title="People" value={k.people.toLocaleString()} deltaLabel={`${k.last7} new in the last 7 days`} {...trend(rows)} />
            <KpiCard
              title="Bookings"
              value={k.bookings.toLocaleString()}
              deltaLabel={`${k.perBooking.toFixed(1)} people per booking`}
              {...trend([...new Map(rows.map((r) => [r.registrationId, r])).values()])}
            />
            <KpiCard
              title="First-timers"
              value={visitors.length.toLocaleString()}
              deltaLabel={`${pct(visitors.length, k.people)} of people are visitors`}
              positiveColor="var(--chart-3)"
              {...trend(visitors)}
            />
            {showFees ? (
              <KpiCard
                title="Fees collected"
                value={formatMoney(money.collected)}
                deltaLabel={`${pct(money.collected, money.expected)} of ${formatMoney(money.expected)}`}
                positiveColor="var(--chart-2)"
                {...trend(rows.filter((r) => r.payment.balance === 0 && r.payment.amountDue > 0))}
              />
            ) : (
              <KpiCard
                title="Category known"
                value={pct(k.categoryKnown, k.people)}
                deltaLabel={`${k.people - k.categoryKnown} people without a category`}
                positiveColor="var(--chart-2)"
                {...trend(rows.filter((r) => !isBlank(r.lifeStage)))}
              />
            )}
          </div>

          {/* Trend + form progress */}
          <div className="grid gap-4">
            <Panel
              title="Sign-ups over time"
              description={
                compareValues
                  ? `Compared by days before the event. ${compareTitle} shows all its registrants.`
                  : "People registered, by the day they booked."
              }
              action={
                compare.options.length > 0 && (
                  <Select
                    value={compare.selectedId ?? "none"}
                    onValueChange={(id) => {
                      const q = new URLSearchParams(window.location.search);
                      q.set("tab", "analytics");
                      q.set("compare", id);
                      router.push(`?${q}`, { scroll: false });
                    }}
                  >
                    <SelectTrigger size="sm" className="w-52">
                      <SelectValue placeholder="Compare with…" />
                    </SelectTrigger>
                    <SelectContent align="end">
                      <SelectItem value="none">No comparison</SelectItem>
                      {compare.options.map((o) => (
                        <SelectItem key={o.id} value={o.id}>
                          {o.title} · {new Date(o.date).getUTCFullYear()}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )
              }
            >
              <SignupsChart
                days={series.days}
                daily={series.daily}
                cumulative={series.cumulative}
                compare={compareValues && compareTitle ? { title: compareTitle, values: compareValues } : null}
              />
            </Panel>
            <Panel
              title="Registration progress"
              description={funnel.note ?? "Furthest step reached by everyone who started the form. Not filtered."}
            >
              <FormFunnel stages={funnel.stages} />
            </Panel>
          </div>

          <Section title="Who's coming" description="Click a slice to filter the whole page.">
            <div className="grid gap-4 md:grid-cols-3">
              {(["lifeStage", "ageGroup", "gender"] as const).map((d) => (
                <Panel key={d} title={DIMENSIONS[d].title}>
                  <Donut
                    label={DIMENSIONS[d].title}
                    counts={countBy(rows, d)}
                    selected={filters[d]}
                    onSelect={toggle(d)}
                  />
                </Panel>
              ))}
            </div>
          </Section>

          <Section title="First-timers and families" description="Visitors are people who aren't members yet.">
            <div className="grid gap-4 md:grid-cols-2">
              <Panel title="Member status">
                <HBar label="Member status" counts={countBy(rows, "memberStatus")} />
              </Panel>
              <Panel title="Who they came with" description="Relationship to the person who booked.">
                <HBar label="Relationship" counts={countBy(rows, "relationship")} />
              </Panel>
            </div>
          </Section>

          <Section title="Where they're coming from" description="Towns are in the CSV export.">
            <div className="grid gap-4 md:grid-cols-2">
              <Panel title="Countries">
                <HBar label="Countries" counts={topN(countBy(rows, "country"), 8)} />
              </Panel>
              <Panel title="Regions">
                <HBar label="Regions" counts={topN(countBy(rows, "region"), 8)} />
              </Panel>
            </div>
          </Section>

          {showFees && (
            <Section title="Money" description="Payment is per booking, so bookings count once.">
              <div className="grid gap-4 md:grid-cols-3">
                <Panel title="Collected" description={`${formatMoney(money.collected)} of ${formatMoney(money.expected)}`}>
                  <Gauge value={money.collected} total={money.expected} caption="collected" />
                </Panel>
                <Panel title="Bookings by payment">
                  <Donut label="Bookings by payment" counts={paymentCounts(rows)} />
                </Panel>
                <Panel title="Prices">
                  <HBar label="Prices" counts={countBy(rows, "tierName")} />
                </Panel>
              </div>
            </Section>
          )}

          {showLive && (
            <Section title="At the event" description="Check-in times are Ghana time.">
              <div className="grid gap-4 md:grid-cols-3">
                <Panel title="Checked in" description={`${k.checkedIn} of ${k.inPerson} attending in person`}>
                  <Gauge value={k.checkedIn} total={k.inPerson} caption="checked in" />
                </Panel>
                {beds && (
                  <Panel title="Beds filled" description={`${beds.used} of ${beds.total} beds. Not filtered.`}>
                    <Gauge value={beds.used} total={beds.total} caption="beds filled" />
                  </Panel>
                )}
                <Panel title="Check-ins by hour" className={beds ? "" : "md:col-span-2"}>
                  {(() => {
                    const hours = checkinsByHour(rows);
                    return (
                      <TimeBars
                        label="Check-ins by hour"
                        unit="check-ins"
                        labels={hours.map(([h]) => h)}
                        values={hours.map(([, n]) => n)}
                      />
                    );
                  })()}
                </Panel>
              </div>
            </Section>
          )}

          {(charted.length > 0 || listed.length > 0) && (
            <Section title="Form answers" description="Questions marked “show in summary” on the form.">
              {charted.length > 0 && (
                <div className="grid gap-4 md:grid-cols-2">
                  {charted.map((f) => (
                    <Panel key={f.id} title={f.label}>
                      <HBar label={f.label} counts={answerCounts(rows, f)} />
                    </Panel>
                  ))}
                </div>
              )}
              {listed.length > 0 && (
                <Accordion type="multiple" className="rounded-xl border bg-card px-5">
                  {listed.map(({ f, answered }) => (
                    <AccordionItem key={f.id} value={f.id}>
                      <AccordionTrigger className="hover:no-underline">
                        <span>
                          {f.label}{" "}
                          <span className="font-mono text-xs tabular-nums text-muted-foreground">{answered.length}</span>
                        </span>
                      </AccordionTrigger>
                      <AccordionContent>
                        <ul className="grid gap-x-8 gap-y-1.5 sm:grid-cols-2">
                          {answered.map((r) => (
                            <li key={r.id}>
                              <span className="font-medium">{r.name}</span>
                              <span className="text-muted-foreground"> — {answerText(fieldAnswer(r, f))}</span>
                            </li>
                          ))}
                        </ul>
                      </AccordionContent>
                    </AccordionItem>
                  ))}
                </Accordion>
              )}
            </Section>
          )}
        </>
      )}
    </div>
  );
}

const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : "0%");
