"use client";

// The lines of the Stress test and the News page: the portfolio against the benchmark, both
// starting at 1.

import { useMemo } from "react";
import { base, CHART, EChart, timeAxis, valueAxis } from "@/components/charts/EChart";
import { pct } from "@/lib/format";

/** Small lines for a tile. Tiles side by side share one height scale (`high`, `low`), so the
 *  deepest fall looks deepest. */
export function Sparkline({ own, market, high, low }: { own?: readonly number[]; market?: readonly number[]; high: number; low: number }) {
  const y = (v: number) => (((high - v) / (high - low || 1)) * 100).toFixed(2);
  const points = (values: readonly number[]) => values.map((v, i) => `${((i / (values.length - 1)) * 100).toFixed(2)},${y(v)}`).join(" ");
  const stroke = { fill: "none", vectorEffect: "non-scaling-stroke" } as const;
  return (
    <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="mt-2 h-14 w-full overflow-visible lg:h-[4.5rem]">
      <line x1="0" x2="100" y1={y(1)} y2={y(1)} stroke={CHART.neutral} strokeDasharray="2 4" {...stroke} />
      {market && <polyline points={points(market)} stroke={CHART.dim} strokeWidth="1.5" strokeDasharray="4 3" {...stroke} />}
      {own && <polyline points={points(own)} stroke={CHART.ink} strokeWidth="2" {...stroke} />}
    </svg>
  );
}

export interface ChartMark {
  date: string;
  label: string;
}

export function PathChart({
  dates,
  own,
  market,
  subject,
  benchmark,
  marks,
  band,
}: {
  dates: string[];
  own: number[];
  market?: number[] | null;
  subject: string;
  benchmark: string;
  /** Days with a numbered line. */
  marks?: readonly ChartMark[];
  /** First and last day of a shaded stretch. */
  band?: readonly [string, string];
}) {
  const option = useMemo(() => {
    const line = (name: string, growth: number[], color: string, style: object, extra?: object) => ({
      name,
      type: "line",
      data: growth.map((v) => v - 1),
      showSymbol: false,
      lineStyle: { color, ...style },
      itemStyle: { color },
      ...extra,
    });
    const notes = {
      ...(marks && {
        markLine: {
          symbol: "none",
          silent: true,
          lineStyle: { color: CHART.muted, type: "dotted" },
          // Every second number stands higher, so that neighbouring days stay readable.
          data: marks.map((m, i) => ({ xAxis: m.date, label: { formatter: m.label, color: CHART.fg, fontSize: 12, distance: i % 2 ? 14 : 2 } })),
        },
      }),
      ...(band && { markArea: { silent: true, itemStyle: { color: CHART.raised }, data: [[{ xAxis: band[0] }, { xAxis: band[1] }]] } }),
    };
    return {
      ...base,
      ...(marks && { grid: { ...base.grid, top: 54 } }),
      legend: { ...base.legend, data: [subject, ...(market ? [benchmark] : [])] },
      xAxis: timeAxis(dates),
      yAxis: valueAxis((v: number) => `${(v * 100).toFixed(0)}%`),
      tooltip: { ...base.tooltip, valueFormatter: (v: number) => pct(v, 1, true) },
      series: [
        line(subject, own, CHART.ink, { width: 1.5 }, notes),
        ...(market ? [line(benchmark, market, CHART.benchmark, { width: 1, type: "dashed" })] : []),
      ],
    };
  }, [dates, own, market, subject, benchmark, marks, band]);
  return <EChart option={option} />;
}
