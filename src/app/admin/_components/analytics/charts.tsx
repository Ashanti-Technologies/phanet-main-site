"use client";

// Brand-coloured wrappers over beUI charts (donut, bar, line, funnel) and the
// shadcn radial gauge (Recharts), shared by Analytics and the event Analytics tab.
import { useState } from "react";
import { Label, PolarGrid, PolarRadiusAxis, RadialBar, RadialBarChart } from "recharts";
import { BarChart, BarChartPlot, BarChartTooltip } from "@/app/components/charts/bar-chart";
import {
  DonutChart,
  DonutChartCenter,
  DonutChartLegend,
  DonutChartPlot,
} from "@/app/components/charts/donut-chart";
import { FunnelChart, FunnelChartPlot, FunnelChartSummary, type FunnelStage } from "@/app/components/charts/funnel-chart";
import { LineChart, LineChartLegend, LineChartPlot, LineChartTooltip } from "@/app/components/charts/line-chart";
import { ChartContainer, type ChartConfig } from "@/app/components/ui/chart";
import { Tabs, TabsList, TabsTrigger } from "@/app/components/animate-ui/components/animate/tabs";
import { isBlank } from "@/lib/event-analytics";

const PALETTE = ["var(--chart-1)", "var(--chart-3)", "var(--chart-2)", "var(--chart-4)", "var(--chart-5)"];
/** Blanks ("Not set", …) read as missing data, not as a category. */
const BLANK = "color-mix(in oklch, var(--muted-foreground) 35%, transparent)";
/** beUI's tooltip surface is a one-line pill; these tooltips have several lines. */
const TIP = "rounded-xl px-3";
const int = (n: number) => n.toLocaleString("en-GH", { maximumFractionDigits: 0 });

function Empty({ children = "No answers yet." }: { children?: string }) {
  return <p className="py-10 text-center text-sm text-muted-foreground">{children}</p>;
}

/** Share of people per answer. Clicking a slice or legend row toggles it as a filter. */
export function Donut({
  counts,
  label,
  selected,
  onSelect,
}: {
  counts: [string, number][];
  label: string;
  selected?: string[];
  onSelect?: (value: string) => void;
}) {
  if (!counts.some(([, n]) => n > 0)) return <Empty />;
  let i = 0;
  const segments = counts.map(([name, value]) => ({
    id: name,
    name,
    value,
    color: isBlank(name) ? BLANK : PALETTE[i++ % PALETTE.length],
  }));
  return (
    <DonutChart
      segments={segments}
      label={label}
      thickness={18}
      formatValue={int}
      onSelect={onSelect}
      selectedId={selected?.length === 1 ? selected[0] : null}
    >
      <div className="space-y-4">
        <DonutChartPlot className="mx-auto max-w-44">
          <DonutChartCenter totalLabel="people" />
        </DonutChartPlot>
        <DonutChartLegend />
      </div>
    </DonutChart>
  );
}

/** Horizontal bars, one per answer; blanks in grey. */
export function HBar({ counts, label, unit = "people" }: { counts: [string, number][]; label: string; unit?: string }) {
  if (!counts.length) return <Empty />;
  const categories = counts.map(([k]) => k);
  return (
    <BarChart
      label={label}
      orientation="horizontal"
      layout="stacked"
      categories={categories}
      series={[
        { id: "answers", name: unit, color: "var(--chart-1)", values: counts.map(([k, n]) => (isBlank(k) ? null : n)) },
        { id: "blank", name: unit, color: BLANK, values: counts.map(([k, n]) => (isBlank(k) ? n : null)) },
      ]}
      formatValue={int}
      formatTick={int}
    >
      <BarChartPlot labelWidth={132} />
      <BarChartTooltip className={TIP} />
    </BarChart>
  );
}

/** Vertical bars over a time axis (per day / per hour). */
export function TimeBars({ labels, values, label, unit }: { labels: string[]; values: number[]; label: string; unit: string }) {
  if (!values.some((v) => v > 0)) return <Empty>Nothing yet.</Empty>;
  return (
    <BarChart
      label={label}
      categories={labels}
      series={[{ id: "n", name: unit, color: "var(--chart-1)", values }]}
      formatValue={int}
      formatTick={int}
    >
      <BarChartPlot height={240} />
      <BarChartTooltip className={TIP} />
    </BarChart>
  );
}

/** One series over time as a filled line. */
export function TrendLine({ labels, values, label, unit }: { labels: string[]; values: number[]; label: string; unit: string }) {
  if (!values.some((v) => v > 0)) return <Empty>Nothing yet.</Empty>;
  return (
    <LineChart
      label={label}
      variant="area"
      categories={labels}
      series={[{ id: "n", name: unit, color: "var(--chart-1)", values }]}
      formatValue={int}
      formatTick={int}
    >
      <LineChartPlot height={240} />
      <LineChartTooltip className={TIP} />
    </LineChart>
  );
}

const shortDay = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** Sign-ups by day: running total (with the comparison event) or people per day. */
export function SignupsChart({
  days,
  daily,
  cumulative,
  compare,
}: {
  days: string[];
  daily: number[];
  cumulative: number[];
  compare: { title: string; values: number[] } | null;
}) {
  const [mode, setMode] = useState<"total" | "daily">("total");
  if (!days.length) return <Empty>No sign-ups yet.</Empty>;
  const labels = days.map(shortDay);
  return (
    <div className="space-y-4">
      <Tabs value={mode} onValueChange={(v) => setMode(v as "total" | "daily")}>
        <TabsList>
          <TabsTrigger value="total">Running total</TabsTrigger>
          <TabsTrigger value="daily">Per day</TabsTrigger>
        </TabsList>
      </Tabs>
      {mode === "total" ? (
        <LineChart
          label="Running total of people registered"
          variant="area"
          categories={labels}
          series={[
            { id: "this", name: "This event", color: "var(--chart-1)", values: cumulative },
            ...(compare ? [{ id: "compare", name: compare.title, color: "var(--chart-3)", values: compare.values }] : []),
          ]}
          formatValue={int}
          formatTick={int}
        >
          <LineChartPlot height={240} />
          <LineChartTooltip className={TIP} />
          {compare && <LineChartLegend />}
        </LineChart>
      ) : (
        <TimeBars labels={labels} values={daily} label="People registered per day" unit="people" />
      )}
    </div>
  );
}

export function FormFunnel({ stages }: { stages: FunnelStage[] }) {
  if (!stages[0]?.value) return <Empty>No one has started the form yet.</Empty>;
  return (
    <FunnelChart
      // One hue, lighter at each step, so stages stay tellable apart and match the legend.
      stages={stages.map((s, i) => ({
        ...s,
        color: `color-mix(in oklch, var(--chart-1) ${Math.round(100 - (i * 55) / Math.max(1, stages.length - 1))}%, var(--card))`,
      }))}
      direction="horizontal"
      unit="people"
      label="Registration form progress"
      formatValue={int}
    >
      <FunnelChartPlot />
      <FunnelChartSummary />
    </FunnelChart>
  );
}

const gaugeConfig = { value: { label: "Done", color: "var(--chart-1)" } } satisfies ChartConfig;

/** shadcn radial gauge: share done, with the count underneath. */
export function Gauge({ value, total, caption }: { value: number; total: number; caption: string }) {
  if (!total) return <Empty>Nothing to measure yet.</Empty>;
  const share = Math.min(1, value / total);
  return (
    <ChartContainer config={gaugeConfig} className="mx-auto aspect-square max-h-52">
      <RadialBarChart
        data={[{ value: share * 100, fill: "var(--color-value)" }]}
        startAngle={90}
        endAngle={90 - share * 360}
        innerRadius={72}
        outerRadius={100}
      >
        <PolarGrid
          gridType="circle"
          radialLines={false}
          stroke="none"
          className="first:fill-muted last:fill-card"
          polarRadius={[78, 66]}
        />
        <RadialBar dataKey="value" background cornerRadius={10} isAnimationActive={false} />
        <PolarRadiusAxis tick={false} tickLine={false} axisLine={false}>
          <Label
            content={({ viewBox }) =>
              viewBox && "cx" in viewBox && "cy" in viewBox ? (
                <text x={viewBox.cx} y={viewBox.cy} textAnchor="middle" dominantBaseline="middle">
                  <tspan x={viewBox.cx} y={viewBox.cy} className="fill-foreground font-mono text-3xl font-semibold">
                    {Math.round(share * 100)}%
                  </tspan>
                  <tspan x={viewBox.cx} y={(viewBox.cy ?? 0) + 24} className="fill-muted-foreground text-xs">
                    {caption}
                  </tspan>
                </text>
              ) : null
            }
          />
        </PolarRadiusAxis>
      </RadialBarChart>
    </ChartContainer>
  );
}
