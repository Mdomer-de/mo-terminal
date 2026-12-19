"use client";

import { useMemo } from "react";
import { base, CHART, EChart, timeAxis, timeGroup, valueAxis } from "@/components/charts/EChart";
import { Kpi, KpiStrip, Load, SectionTitle, SubjectNote } from "@/components/ui";
import { pct } from "@/lib/format";
import { useRiskReport } from "@/lib/store";

export function DrawdownView({ ticker }: { ticker?: string }) {
  const resource = useRiskReport(ticker);
  const report = resource.status === "ready" ? resource.data : null;
  const option = useMemo(() => {
    if (!report) return {};
    const { dates, series } = report.timeseries;
    const d = report.drawdown;
    return {
      ...base,
      legend: { ...base.legend, data: ["Portfolio", report.benchmark] },
      xAxis: timeAxis(dates),
      yAxis: { ...valueAxis((v: number) => `${(v * 100).toFixed(0)}%`), max: 0 },
      tooltip: { ...base.tooltip, valueFormatter: (v: number) => pct(v, 2) },
      series: [
        {
          name: "Portfolio",
          type: "line",
          data: series.drawdown,
          showSymbol: false,
          lineStyle: { width: 1.2, color: CHART.down },
          itemStyle: { color: CHART.down },
          areaStyle: { color: "rgba(255,85,82,0.18)" },
          markArea:
            d.peak_date && d.trough_date
              ? {
                  silent: true,
                  itemStyle: { color: "rgba(255,168,40,0.07)" },
                  data: [[{ xAxis: d.peak_date }, { xAxis: d.recovery_date ?? dates[dates.length - 1] }]],
                }
              : undefined,
        },
        { name: report.benchmark, type: "line", data: series.benchmark_drawdown, showSymbol: false, lineStyle: { width: 1, color: CHART.info, opacity: 0.8 }, itemStyle: { color: CHART.info } },
      ],
    };
  }, [report]);

  return (
    <Load resource={resource}>
      {(r) => {
        const d = r.drawdown;
        return (
          <div className="flex h-full flex-col">
            <KpiStrip ticker={ticker}>
              <Kpi label="Max drawdown" value={pct(d.max_drawdown, 1)} className="text-down" term="maxDrawdown" />
              <Kpi label="Current DD" value={pct(d.current_drawdown, 1)} className={d.current_drawdown < 0 ? "text-down" : "text-fg"} />
              <Kpi label="Peak" value={d.peak_date ?? "start"} />
              <Kpi label="Trough" value={d.trough_date ?? "—"} />
              <Kpi label="Recovered" value={d.recovery_date ?? "not yet"} className={d.recovery_date ? "text-fg" : "text-amber"} />
              <Kpi label="Duration" value={d.duration_days != null ? `${d.duration_days}d` : "open"} sub="peak → recovery, calendar" />
              <Kpi label="Calmar" value={d.max_drawdown < 0 ? (r.kpis.annualized_return / -d.max_drawdown).toFixed(2) : "—"} sub="ann. return / |MDD|" term="calmar" />
              <Kpi label="Bench. MDD" value={pct(Math.min(...(r.timeseries.series.benchmark_drawdown.filter((x) => x != null) as number[])), 1)} className="text-down" sub={r.benchmark} />
            </KpiStrip>
            <SectionTitle right={<SubjectNote ticker={ticker} report={r} />}>Underwater curve (shaded: worst episode)</SectionTitle>
            <div className="min-h-32 flex-1">
              <EChart option={option} group={timeGroup(ticker)} />
            </div>
          </div>
        );
      }}
    </Load>
  );
}
