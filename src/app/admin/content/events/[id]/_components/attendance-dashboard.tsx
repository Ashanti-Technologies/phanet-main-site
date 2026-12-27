"use client";

import { useMemo, useState } from "react";
import { Download, X } from "lucide-react";
import {
  arrivalCurve,
  arrivalsByDay,
  GOOD_COVERAGE,
  headline,
  lastDaySeen,
  realSessions,
  returning,
  saidTheydCome,
  saidVsArrived,
  seenBy,
  sessionRow,
  type AttendancePerson,
  type AttendanceSession,
  type Check,
} from "@/lib/attendance-analytics";
import { clock, dayLabel } from "@/lib/check-in-window";
import { applyFilters, countBy, DIMENSIONS, type Dimension, type Filters } from "@/lib/event-analytics";
import { Button } from "@/app/components/ui/button";
import { Progress } from "@/app/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/app/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/app/components/ui/table";
import { DataTableFacetedFilter } from "@/app/components/data-table/data-table-faceted-filter";
import { KpiCard } from "@/app/admin/_components/kpi-card";
import { HBar, TimeBars, TrendLine } from "@/app/admin/_components/analytics/charts";
import { Panel, Section } from "@/app/admin/_components/analytics/panel";

type Props = {
  people: AttendancePerson[];
  sessions: AttendanceSession[];
  checks: Check[];
  exportHref: string | null;
};

const FILTERS: Dimension[] = ["lifeStage", "ageGroup", "gender", "memberStatus", "relationship"];
const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : "–");
const label = (s: { date: string; title: string }) => `${dayLabel(s.date)}, ${clock(s.date)} · ${s.title}`;

/** How people took part: arrivals, sessions and who came. Headcounts are never filtered: they have no names. */
export function AttendanceDashboard({ people: all, sessions, checks: allChecks, exportHref }: Props) {
  const [filters, setFilters] = useState<Filters>({});
  const [day, setDay] = useState<string | null>(null);
  const [curveOf, setCurveOf] = useState<string | null>(null);
  const [groupBy, setGroupBy] = useState<Dimension>("lifeStage");

  const people = useMemo(() => applyFilters(all, filters), [all, filters]);
  const checks = useMemo(() => {
    const ids = new Set(people.map((p) => p.id));
    return allChecks.filter((c) => ids.has(c.personId));
  }, [people, allChecks]);
  const filtered = people.length !== all.length;

  const arrival = sessions.find((s) => s.isArrival);
  const arrivals = checks.filter((c) => c.serviceId === arrival?.id);
  const k = headline(people, checks);
  const rows = realSessions(sessions).map((s) => sessionRow(s, people, checks));
  const held = rows.filter((r) => r.checkedIn > 0 || r.headcount !== null);
  // Coverage compares check-ins with a whole-room count, so it always uses everyone.
  const everyone = realSessions(sessions).map((s) => sessionRow(s, all, allChecks));
  const coverageOf = new Map(everyone.map((r) => [r.id, r.coverage]));

  if (!allChecks.length && !held.length) {
    return (
      <p className="rounded-xl border border-dashed px-5 py-10 text-center text-sm text-muted-foreground">
        Attendance shows up here once people start checking in.
      </p>
    );
  }

  const days = arrivalsByDay(arrivals);
  const shownDay = days.find((d) => d.day === day) ?? days[0];
  const curveSession = held.find((r) => r.id === curveOf) ?? held.at(-1);
  const counted = held.filter((r) => r.headcount !== null);
  const back = returning(everyone, allChecks);
  const last = lastDaySeen(everyone, allChecks);
  const groups = seenBy(people, checks, groupBy);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((d) => (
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
        {exportHref && (
          <Button asChild variant="outline" size="sm" className="ml-auto h-8">
            <a href={exportHref}>
              <Download className="mr-1.5 h-3.5 w-3.5" />
              Export (CSV)
            </a>
          </Button>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard title="Booked people seen" value={k.seen.toLocaleString()} deltaLabel={`${pct(k.seen, k.expected)} of ${k.expected} booked in person`} />
        <KpiCard title="No check-in recorded" value={(k.expected - k.seen).toLocaleString()} deltaLabel="They may have come without checking in" />
        <KpiCard
          title="Came without a booking"
          value={k.walkIns.toLocaleString()}
          deltaLabel={k.onlineCame ? `Plus ${k.onlineCame} booked to follow online` : "Added at the door"}
        />
        <KpiCard
          title="Average in the room"
          value={counted.length ? Math.round(counted.reduce((s, r) => s + r.headcount!, 0) / counted.length).toLocaleString() : "–"}
          deltaLabel={counted.length ? `Headcounts from ${counted.length} of ${held.length} sessions` : "No headcounts yet"}
        />
      </div>

      <Section title="Arrivals" description="When people reached the event. Ghana time.">
        <div className="grid gap-4 md:grid-cols-3">
          <Panel
            title="Arrivals by hour"
            description={shownDay ? `${shownDay.total} on ${dayLabel(shownDay.day)}, ${arrivals.length} in all` : undefined}
            className="md:col-span-2"
            action={
              days.length > 1 && (
                <Select value={shownDay.day} onValueChange={setDay}>
                  <SelectTrigger size="sm" aria-label="Day" className="w-36">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent align="end">
                    {days.map((d) => (
                      <SelectItem key={d.day} value={d.day}>
                        {dayLabel(d.day)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )
            }
          >
            <TimeBars
              label="Arrivals by hour"
              unit="arrivals"
              labels={shownDay?.hours.map(([h]) => h) ?? []}
              values={shownDay?.hours.map(([, n]) => n) ?? []}
            />
          </Panel>
          <Panel title="Did they come when they said?" description="Compared with the arrival date on their booking.">
            <HBar label="Arrival day compared with booking" counts={saidVsArrived(people, arrivals)} />
          </Panel>
        </div>
      </Section>

      {held.length > 0 && (
        <Section
          title="Sessions"
          description={`Covered is check-ins as a share of the headcount. Below ${GOOD_COVERAGE * 100}%, treat patterns about individuals with care.`}
        >
          <div className="overflow-x-auto rounded-xl border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Session</TableHead>
                  <TableHead className="text-right">In the room</TableHead>
                  <TableHead className="text-right">Checked in</TableHead>
                  <TableHead className="text-right">Covered</TableHead>
                  <TableHead>Started</TableHead>
                  <TableHead className="text-right">Said they&apos;d come</TableHead>
                  <TableHead className="text-right">By themselves</TableHead>
                  <TableHead className="text-right">No booking</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="tabular-nums">
                {held.map((r) => {
                  const said = saidTheydCome(r, people, checks);
                  const covered = coverageOf.get(r.id) ?? null;
                  return (
                    <TableRow key={r.id}>
                      <TableCell>
                        <p className="font-medium">{r.title}</p>
                        <p className="text-xs text-muted-foreground">
                          {dayLabel(r.date)}, {clock(r.date)}
                        </p>
                      </TableCell>
                      <TableCell className="text-right">{r.headcount ?? "Not counted"}</TableCell>
                      <TableCell className="text-right">
                        {r.checkedIn}
                        {r.enteredLater > 0 && <p className="text-xs text-muted-foreground">{r.enteredLater} entered later</p>}
                      </TableCell>
                      <TableCell className={`text-right ${covered !== null && covered < GOOD_COVERAGE ? "text-amber-600 dark:text-amber-400" : ""}`}>
                        {covered === null ? "–" : `${Math.round(covered * 100)}%`}
                      </TableCell>
                      <TableCell>
                        {r.startedAt ? (
                          <>
                            {clock(r.startedAt)}
                            <p className="text-xs text-muted-foreground">
                              {r.startDelay! > 0 ? `${r.startDelay} min late` : r.startDelay! < 0 ? `${-r.startDelay!} min early` : "On time"}
                            </p>
                          </>
                        ) : (
                          <span className="text-muted-foreground">Not recorded</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        {said.said ? `${said.seen} of ${said.said}` : "–"}
                        {said.noAnswer > 0 && <p className="text-xs text-muted-foreground">{said.noAnswer} didn&apos;t say</p>}
                      </TableCell>
                      <TableCell className="text-right">{pct(r.self, r.checkedIn)}</TableCell>
                      <TableCell className="text-right">{r.walkIns}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {curveSession && (
              <Panel
                title="When people came in"
                description={`Around ${curveSession.startedAt ? "the time it really started" : "the planned start"}. A queue at the desk makes people look later than they were.`}
                action={
                  held.length > 1 && (
                    <Select value={curveSession.id} onValueChange={setCurveOf}>
                      <SelectTrigger size="sm" aria-label="Session" className="w-44">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent align="end">
                        {held.map((r) => (
                          <SelectItem key={r.id} value={r.id}>
                            {label(r)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )
                }
              >
                <TimeBars
                  label="Check-ins around the start"
                  unit="check-ins"
                  labels={arrivalCurve(curveSession, checks).map(([l]) => l)}
                  values={arrivalCurve(curveSession, checks).map(([, n]) => n)}
                />
              </Panel>
            )}
            <Panel title="People in the room" description="Headcounts, session by session. Not filtered.">
              {counted.length > 1 ? (
                <TrendLine label="Headcount per session" unit="people" labels={counted.map((r) => `${dayLabel(r.date).split(" ").slice(0, 2).join(" ")}, ${clock(r.date)}`)} values={counted.map((r) => r.headcount!)} />
              ) : (
                <p className="py-10 text-center text-sm text-muted-foreground">Shows once two sessions have a headcount.</p>
              )}
            </Panel>
          </div>
        </Section>
      )}

      <Section title="Who came" description="Booked people seen at least once, as a share of their group.">
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel
            title={`By ${DIMENSIONS[groupBy].title.toLowerCase()}`}
            action={
              <Select value={groupBy} onValueChange={(v) => setGroupBy(v as Dimension)}>
                <SelectTrigger size="sm" aria-label="Group by" className="w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent align="end">
                  {FILTERS.map((d) => (
                    <SelectItem key={d} value={d}>
                      {DIMENSIONS[d].title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            }
          >
            <ul className="space-y-3">
              {groups.map((g) => (
                <li key={g.label} className="space-y-1">
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="truncate">{g.label}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      {g.seen} of {g.of} · {pct(g.seen, g.of)}
                    </span>
                  </div>
                  <Progress value={(g.seen / g.of) * 100} aria-label={g.label} />
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title="Staying and coming back" description="Not filtered.">
            {back.length || last ? (
              <div className="space-y-6">
                {back.length > 0 && (
                  <ul className="divide-y text-sm">
                    {back.map((r) => (
                      <li key={r.id} className="flex justify-between gap-3 py-2">
                        <span className="min-w-0 truncate">{label(r)}</span>
                        <span className="shrink-0 tabular-nums">
                          {pct(r.back, r.previous)} back from the session before
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {last && (
                  <div className="space-y-2">
                    <p className="text-sm font-medium">Last day people were seen</p>
                    <HBar label="Last day seen" counts={last.map(([d, n]) => [dayLabel(d), n])} />
                  </div>
                )}
              </div>
            ) : (
              <p className="py-8 text-center text-sm text-muted-foreground">
                Shown once at least {GOOD_COVERAGE * 100}% of the room checks in at two sessions in a row. With fewer, people who
                skipped the desk would look like people who left.
              </p>
            )}
          </Panel>
        </div>
      </Section>
    </div>
  );
}
