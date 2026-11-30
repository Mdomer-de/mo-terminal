"use client";

import { useMemo } from "react";
import { base, CHART, EChart, timeAxis, valueAxis } from "@/components/charts/EChart";
import { BetaMethodToggle, betaMethodLabel, Kpi, KpiStrip, Load, SectionTitle, SubjectNote } from "@/components/ui";
import { eur, num, pct, price, tone } from "@/lib/format";
import { useRiskReport } from "@/lib/store";
import type { RiskReport } from "@/lib/types";

function PerformanceChart({ report }: { report: RiskReport }) {
  const option = useMemo(() => {
    const { dates, series } = report.timeseries;
    return {
      ...base,
      legend: { ...base.legend, data: ["Portfolio", report.benchmark] },
      xAxis: timeAxis(dates),
      yAxis: valueAxis((v: number) => v.toFixed(0)),
      series: [
        { name: "Portfolio", type: "line", data: series.portfolio, showSymbol: false, lineStyle: { width: 1.5, color: CHART.amber }, itemStyle: { color: CHART.amber } },
        { name: report.benchmark, type: "line", data: series.benchmark, showSymbol: false, lineStyle: { width: 1, color: CHART.info }, itemStyle: { color: CHART.info } },
      ],
      tooltip: { ...base.tooltip, valueFormatter: (v: number) => v?.toFixed(2) },
    };
  }, [report]);
  return <EChart option={option} />;
}

export function RiskView({ ticker }: { ticker?: string }) {
  const resource = useRiskReport(ticker);
  return (
    <Load resource={resource}>
      {(r) => {
        const k = r.kpis;
        const var99 = r.var_table.find((v) => v.method === "Historical" && v.confidence === 0.99);
        return (
          <div className="flex h-full flex-col">
            <KpiStrip>
              <Kpi label="Return (ann.)" value={pct(k.annualized_return, 1, true)} className={tone(k.annualized_return)} sub={`total ${pct(k.total_return, 1, true)}`} />
              <Kpi label="Volatility" value={pct(k.annualized_volatility, 1)} sub={`EWMA ${pct(k.ewma_volatility, 1)}`} title="Annualised standard deviation of daily returns; EWMA uses lambda 0.94" />
              <Kpi label={`Beta · ${betaMethodLabel(r.settings.beta_method)}`} value={num(k.beta)} sub={`corr ${num(k.correlation_to_benchmark)}`} title={`Sensitivity to ${r.benchmark}. Daily ${num(k.beta_by_method?.daily)} · weekly ${num(k.beta_by_method?.weekly)} · Dimson ${num(k.beta_by_method?.dimson)}`} />
              <Kpi label="VaR 95% 1d" value={pct(k.var_95)} sub={eur(k.var_95 * r.settings.notional_eur)} title="Historical simulation" />
              <Kpi label="VaR 99% 1d" value={pct(k.var_99)} sub={eur(var99?.var_1d_eur)} title="Historical simulation" />
              <Kpi label="CVaR 95% 1d" value={pct(k.cvar_95)} sub="expected shortfall" />
              <Kpi label="Max Drawdown" value={pct(k.max_drawdown, 1)} className="text-down" sub={`now ${pct(k.current_drawdown, 1)}`} />
              <Kpi label="Sharpe" value={num(k.sharpe)} sub={`Sortino ${num(k.sortino)}`} title={`Risk-free rate ${pct(r.settings.risk_free_annual, 1)}`} />
            </KpiStrip>
            <SectionTitle right={<SubjectNote ticker={ticker} report={r} />}>Cumulative performance (rebased 100, EUR)</SectionTitle>
            <div className="min-h-32 flex-1">
              <PerformanceChart report={r} />
            </div>
            <SectionTitle right={<span className="flex items-center gap-2"><BetaMethodToggle /><span>{r.holdings.length} positions · {r.data_source}</span></span>}>Holdings risk</SectionTitle>
            <div className="max-h-[42%] overflow-auto">
              <table className="dtable">
                <thead>
                  <tr>
                    <th>Ticker</th><th>Weight</th><th>Ccy</th><th>Last (EUR)</th><th>1D</th><th>Period</th><th>Vol</th><th>Beta</th><th>VaR95</th><th>Src</th>
                  </tr>
                </thead>
                <tbody>
                  {r.holdings.map((h) => (
                    <tr key={h.ticker}>
                      <td className="text-amber">{h.ticker}</td>
                      <td>{pct(h.weight, 1)}</td>
                      <td className="text-muted">{h.currency}</td>
                      <td>{price(h.last_price_eur)}</td>
                      <td className={tone(h.day_change)}>{pct(h.day_change, 2, true)}</td>
                      <td className={tone(h.period_return)}>{pct(h.period_return, 1, true)}</td>
                      <td>{pct(h.annualized_volatility, 1)}</td>
                      <td>{num(h.beta)}</td>
                      <td>{pct(h.var_95)}</td>
                      <td className="text-dim">{h.source === "live" ? "LIVE" : "SNAP"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      }}
    </Load>
  );
}
