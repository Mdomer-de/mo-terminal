"use client";

import { useMemo } from "react";
import { base, CHART, EChart, timeAxis, valueAxis } from "@/components/charts/EChart";
import { Kpi, KpiStrip, Load, SectionTitle, SubjectNote } from "@/components/ui";
import { num, pct } from "@/lib/format";
import { useRiskReport } from "@/lib/store";
import type { RiskReport } from "@/lib/types";

const last = (xs: (number | null)[]) => [...xs].reverse().find((x) => x != null) ?? null;

function RollingCharts({ report }: { report: RiskReport }) {
  const option = useMemo(() => {
    const { dates, series } = report.timeseries;
    const s = report.settings;
    const pctFmt = (v: number) => `${(v * 100).toFixed(0)}%`;
    return {
      ...base,
      axisPointer: { link: [{ xAxisIndex: "all" }] },
      legend: {
        ...base.legend,
        data: [`Vol ${s.rolling_vol_window}d`, `EWMA λ=${s.ewma_lambda}`, `VaR95 ${s.rolling_var_window}d`, `Beta ${s.rolling_beta_window}d`],
      },
      grid: [
        { left: 48, right: 16, top: 24, height: "38%" },
        { left: 48, right: 16, top: "52%", height: "18%" },
        { left: 48, right: 16, top: "76%", bottom: 24 },
      ],
      xAxis: [0, 1, 2].map((i) => ({ ...timeAxis(dates), gridIndex: i, axisLabel: { ...timeAxis(dates).axisLabel, show: i === 2 } })),
      yAxis: [
        { ...valueAxis(pctFmt), gridIndex: 0 },
        { ...valueAxis((v: number) => `${(v * 100).toFixed(1)}%`), gridIndex: 1 },
        { ...valueAxis((v: number) => v.toFixed(1)), gridIndex: 2 },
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
  return <EChart option={option} />;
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
            <KpiStrip>
              <Kpi label="Full-period vol" value={pct(r.kpis.annualized_volatility, 1)} />
              <Kpi label={`Vol ${r.settings.rolling_vol_window}d`} value={pct(vol, 1)} />
              <Kpi label="EWMA vol" value={pct(ewma, 1)} className={ewma != null && ewma > r.kpis.annualized_volatility ? "text-amber" : "text-fg"} sub={ewma != null && ewma > r.kpis.annualized_volatility ? "above long-run" : "below long-run"} />
              <Kpi label="Vol min" value={pct(Math.min(...(s.rolling_vol.filter((x) => x != null) as number[])), 1)} />
              <Kpi label="Vol max" value={pct(Math.max(...(s.rolling_vol.filter((x) => x != null) as number[])), 1)} />
              <Kpi label={`VaR95 ${r.settings.rolling_var_window}d`} value={pct(last(s.rolling_var_95))} />
              <Kpi label={`Beta ${r.settings.rolling_beta_window}d`} value={num(last(s.rolling_beta))} />
              <Kpi label="Full-period beta" value={num(r.kpis.beta)} />
            </KpiStrip>
            <SectionTitle right={<SubjectNote ticker={ticker} report={r} />}>Rolling volatility · rolling VaR · rolling beta</SectionTitle>
            <div className="min-h-48 flex-1">
              <RollingCharts report={r} />
            </div>
          </div>
        );
      }}
    </Load>
  );
}
