"use client";

import { useMemo } from "react";
import { base, CHART, EChart, type ChartSize, timeAxis, timeGroup, valueAxis } from "@/components/charts/EChart";
import { BetaMethodToggle, betaMethodLabel, Kpi, KpiStrip, Load, SectionTitle, SubjectNote } from "@/components/ui";
import { num, pct } from "@/lib/format";
import { useRiskReport } from "@/lib/store";
import type { RiskReport } from "@/lib/types";

const last = (xs: (number | null)[]) => [...xs].reverse().find((x) => x != null) ?? null;

function RollingCharts({ report, ticker }: { report: RiskReport; ticker?: string }) {
  const option = useMemo(() => (size: ChartSize) => {
    const { dates, series } = report.timeseries;
    // Narrow panels are also short (the KPI strip wraps): give the VaR and beta sub-charts
    // more of the height so their axis labels have room.
    const compact = size.width < 800 || size.height < 360;
    const s = report.settings;
    const pctFmt = (v: number) => `${(v * 100).toFixed(0)}%`;
    // The VaR and beta sub-charts are short: cap them at ~3 labels and drop any that collide.
    const subAxis = (format: (v: number) => string, gridIndex: number) => {
      const axis = valueAxis(format);
      return { ...axis, gridIndex, splitNumber: 2, axisLabel: { ...axis.axisLabel, hideOverlap: true } };
    };
    return {
      ...base,
      axisPointer: { link: [{ xAxisIndex: "all" }] },
      legend: {
        ...base.legend,
        data: [`Vol ${s.rolling_vol_window}d`, `EWMA λ=${s.ewma_lambda}`, `VaR95 ${s.rolling_var_window}d`, `Beta ${s.rolling_beta_window}d`],
      },
      grid: compact
        ? [
            { left: 48, right: 16, top: 24, height: "30%" },
            { left: 48, right: 16, top: "45%", height: "20%" },
            { left: 48, right: 16, top: "74%", bottom: 24 },
          ]
        : [
            { left: 48, right: 16, top: 24, height: "38%" },
            { left: 48, right: 16, top: "52%", height: "18%" },
            { left: 48, right: 16, top: "76%", bottom: 24 },
          ],
      xAxis: [0, 1, 2].map((i) => ({ ...timeAxis(dates), gridIndex: i, axisLabel: { ...timeAxis(dates).axisLabel, show: i === 2 } })),
      yAxis: [
        { ...valueAxis(pctFmt), gridIndex: 0 },
        subAxis((v: number) => `${(v * 100).toFixed(1)}%`, 1),
        subAxis((v: number) => v.toFixed(1), 2),
      ],
      tooltip: { ...base.tooltip, valueFormatter: (v: number) => (v == null ? "—" : Math.abs(v) < 5 ? v.toFixed(4) : v.toFixed(2)) },
      series: [
        { name: `Vol ${s.rolling_vol_window}d`, type: "line", data: series.rolling_vol, showSymbol: false, xAxisIndex: 0, yAxisIndex: 0, lineStyle: { width: 1.2, color: CHART.amber }, itemStyle: { color: CHART.amber } },
        { name: `EWMA λ=${s.ewma_lambda}`, type: "line", data: series.ewma_vol, showSymbol: false, xAxisIndex: 0, yAxisIndex: 0, lineStyle: { width: 1, color: CHART.info }, itemStyle: { color: CHART.info } },
        { name: `VaR95 ${s.rolling_var_window}d`, type: "line", data: series.rolling_var_95, showSymbol: false, xAxisIndex: 1, yAxisIndex: 1, lineStyle: { width: 1, color: CHART.down }, itemStyle: { color: CHART.down } },
        {
          name: `Beta ${s.rolling_beta_window}d`, type: "line", data: series.rolling_beta, showSymbol: false, xAxisIndex: 2, yAxisIndex: 2,
          lineStyle: { width: 1, color: CHART.violet }, itemStyle: { color: CHART.violet },
          markLine: { symbol: "none", silent: true, label: { show: false }, lineStyle: { color: CHART.dim, type: "dashed" }, data: [{ yAxis: 1 }] },
        },
      ],
    };
  }, [report]);
  return <EChart option={option} group={timeGroup(ticker)} />;
}

export function RollingView({ ticker }: { ticker?: string }) {
  const resource = useRiskReport(ticker);
  return (
    <Load resource={resource}>
      {(r) => {
        const s = r.timeseries.series;
        const vol = last(s.rolling_vol);
        const ewma = last(s.ewma_vol);
        return (
          <div className="flex h-full flex-col">
            <KpiStrip ticker={ticker}>
              <Kpi label="Full-period vol" value={pct(r.kpis.annualized_volatility, 1)} term="volatility" />
              <Kpi label={`Vol ${r.settings.rolling_vol_window}d`} value={pct(vol, 1)} />
              <Kpi term="ewma" label="EWMA vol" value={pct(ewma, 1)} className={ewma != null && ewma > r.kpis.annualized_volatility ? "text-amber" : "text-fg"} sub={ewma != null && ewma > r.kpis.annualized_volatility ? "above long-run" : "below long-run"} />
              <Kpi label="Vol min" value={pct(Math.min(...(s.rolling_vol.filter((x) => x != null) as number[])), 1)} />
              <Kpi label="Vol max" value={pct(Math.max(...(s.rolling_vol.filter((x) => x != null) as number[])), 1)} />
              <Kpi label={`VaR95 ${r.settings.rolling_var_window}d`} value={pct(last(s.rolling_var_95))} />
              <Kpi label={`Beta ${r.settings.rolling_beta_window}d`} value={num(last(s.rolling_beta))} />
              <Kpi term="beta" label="Full-period beta" value={num(r.kpis.beta)} sub={betaMethodLabel(r.settings.beta_method)} />
            </KpiStrip>
            <SectionTitle right={<span className="flex items-center gap-2"><BetaMethodToggle /><SubjectNote ticker={ticker} report={r} /></span>}>Rolling volatility · rolling VaR · rolling beta</SectionTitle>
            <div className="min-h-48 flex-1">
              <RollingCharts report={r} ticker={ticker} />
            </div>
          </div>
        );
      }}
    </Load>
  );
}
