"use client";

import { BarChart, BarChartLegend, BarChartPlot, BarChartTooltip } from "@/app/components/charts/bar-chart";
import { formatMoney } from "@/lib/format";

const compact = new Intl.NumberFormat("en-GB", { notation: "compact", maximumFractionDigits: 1 });

/** Income received and expenses paid, side by side per month. */
export function FinanceTrendChart({
  data,
}: {
  data: { label: string; income: number; expense: number }[];
}) {
  return (
    <BarChart
      label="Income and expenses by month"
      categories={data.map((d) => d.label)}
      series={[
        { id: "income", name: "Income", color: "var(--chart-1)", values: data.map((d) => d.income) },
        { id: "expense", name: "Expenses paid", color: "var(--chart-3)", values: data.map((d) => d.expense) },
      ]}
      formatValue={formatMoney}
      formatTick={(v) => compact.format(v)}
    >
      <BarChartPlot height={260} />
      <BarChartTooltip className="rounded-xl px-3" />
      <BarChartLegend />
    </BarChart>
  );
}
