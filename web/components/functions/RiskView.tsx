"use client";

import { useMemo } from "react";
import { base, CHART, EChart, timeAxis, timeGroup, valueAxis } from "@/components/charts/EChart";
import { BetaMethodToggle, betaMethodLabel, DayChange, Kpi, KpiStrip, Load, SectionTitle, SubjectNote, TickerLink, useHighlightClass } from "@/components/ui";
import { eur, num, pct, price, tone } from "@/lib/format";
import { useRiskReport } from "@/lib/store";
import type { HoldingRisk, RiskReport } from "@/lib/types";

function PerformanceChart({ report, ticker }: { report: RiskReport; ticker?: string }) {
  const option = useMemo(() => {
    const { dates, series } = report.timeseries;
    return {
      ...base,
      legend: { ...base.legend, data: ["Portfolio", report.benchmark] },
      xAxis: timeAxis(dates),
      yAxis: valueAxis((v: number) => v.toFixed(0)),
      series: [
        { name: "Portfolio", type: "line", data: series.portfolio, showSymbol: false, lineStyle: { width: 1.5, color: CHART.ink }, itemStyle: { color: CHART.ink } },
        { name: report.benchmark, type: "line", data: series.benchmark, showSymbol: false, lineStyle: { width: 1, color: CHART.benchmark, type: "dashed" }, itemStyle: { color: CHART.benchmark } },
      ],
      tooltip: { ...base.tooltip, valueFormatter: (v: number) => v?.toFixed(2) },
    };
  }, [report]);
  return <EChart option={option} group={timeGroup(ticker)} />;
}

function HoldingRow({ h }: { h: HoldingRisk }) {
  return (
    <tr className={useHighlightClass(h.ticker)}>
      <td><TickerLink ticker={h.ticker} /></td>
      <td>{pct(h.weight, 1)}</td>
      <td className="text-muted">{h.currency}</td>
      <td>{price(h.last_price_eur)}</td>
      <td><DayChange value={h.day_change} move={h.last_move} /></td>
      <td className={tone(h.period_return)}>{pct(h.period_return, 1, true)}</td>
      <td>{pct(h.annualized_volatility, 1)}</td>
      <td>{num(h.beta)}</td>
      <td>{pct(h.var_95)}</td>
      <td className="text-dim">{h.source === "live" ? "LIVE" : "SNAP"}</td>
    </tr>
  );
}

/** The rate Sharpe and Sortino use, e.g. "€STR 2.9%" (or "rf 2.0%" when set by hand). */
const riskFreeLabel = (s: RiskReport["settings"]) => `${s.risk_free_source === "estr" ? "€STR" : "rf"} ${pct(s.risk_free_annual, 1)}`;

export function RiskView({ ticker }: { ticker?: string }) {
  const resource = useRiskReport(ticker);
  return (
    <Load resource={resource}>
      {(r) => {
        const k = r.kpis;
        const var99 = r.var_table.find((v) => v.method === "Historical" && v.confidence === 0.99);
        return (
          <div className="flex h-full flex-col">
            <KpiStrip ticker={ticker}>
              <Kpi label="Return (ann.)" value={pct(k.annualized_return, 1, true)} className={tone(k.annualized_return)} sub={`total ${pct(k.total_return, 1, true)}`} term="return" />
              <Kpi label="Volatility" value={pct(k.annualized_volatility, 1)} sub={`EWMA ${pct(k.ewma_volatility, 1)}`} term="volatility" />
              <Kpi label={`Beta · ${betaMethodLabel(r.settings.beta_method)}`} value={num(k.beta)} sub={`daily ${num(k.beta_by_method?.daily)} · Dimson ${num(k.beta_by_method?.dimson)}`} term="beta" />
              <Kpi label="VaR 95% 1d" value={pct(k.var_95)} sub={eur(k.var_95 * r.settings.notional_eur)} term="var" />
              <Kpi label="VaR 99% 1d" value={pct(k.var_99)} sub={eur(var99?.var_1d_eur)} term="var" />
              <Kpi label="CVaR 95% 1d" value={pct(k.cvar_95)} sub="expected shortfall" term="cvar" />
              <Kpi label="Max Drawdown" value={pct(k.max_drawdown, 1)} className="text-down" sub={`now ${pct(k.current_drawdown, 1)}`} term="maxDrawdown" />
              <Kpi label="Sharpe" value={num(k.sharpe)} sub={`Sortino ${num(k.sortino)} · ${riskFreeLabel(r.settings)}`} term="sharpe" riskFree={{ annual: r.settings.risk_free_annual, source: r.settings.risk_free_source ?? "manual", start: r.start, end: r.end }} />
            </KpiStrip>
            <SectionTitle right={<SubjectNote ticker={ticker} report={r} />}>Cumulative performance (rebased 100, EUR)</SectionTitle>
            <div className="min-h-32 flex-1">
              <PerformanceChart report={r} ticker={ticker} />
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
                    <HoldingRow key={h.ticker} h={h} />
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
