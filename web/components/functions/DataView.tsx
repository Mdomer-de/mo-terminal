"use client";

import { useMemo, useState } from "react";
import { base, CHART, EChart, timeAxis, valueAxis } from "@/components/charts/EChart";
import { DayChange, IssueList, Kpi, KpiStrip, Load, SectionTitle, Segmented, TickerLink, useHighlightClass } from "@/components/ui";
import { num, pct, price, tone } from "@/lib/format";
import { moveNote } from "@/lib/moves";
import { averageEstr } from "@/lib/quant/report";
import { LOOKBACKS } from "@/lib/settings";
import { usePortfolioDataset, useRiskReport, useSecurity } from "@/lib/store";
import type { HoldingRisk, Security } from "@/lib/types";

function PriceChart({ sec, eurView }: { sec: Security; eurView: boolean }) {
  const option = useMemo(() => {
    // One currency per chart: two price scales on one plot invite false comparisons.
    const [currency, close] = eurView ? ["EUR", sec.close_eur] : [sec.currency, sec.close];
    return {
      ...base,
      legend: { show: false },
      xAxis: timeAxis(sec.dates),
      yAxis: valueAxis(),
      dataZoom: [{ type: "inside" }],
      tooltip: { ...base.tooltip, valueFormatter: (v: number) => `${v.toFixed(2)} ${currency}` },
      series: [
        { name: `Close (${currency})`, type: "line", data: close, showSymbol: false, lineStyle: { width: 1.5, color: CHART.ink }, itemStyle: { color: CHART.ink } },
      ],
    };
  }, [sec, eurView]);
  return <EChart option={option} />;
}

function SecurityData({ ticker }: { ticker: string }) {
  const resource = useSecurity(ticker);
  const [eurView, setEurView] = useState(false);
  return (
    <Load resource={resource}>
      {(s) => (
        <div className="flex h-full flex-col">
          <KpiStrip showBasis={false}>
            <Kpi label={`Last (${s.currency})`} value={price(s.last_price)} />
            <Kpi label="Last (EUR)" value={price(s.last_price_eur)} />
            {s.last_move?.sessions === 0 ? (
              <Kpi label="1D" value="—" className="text-muted" sub={`no price since ${s.last_move.price_date}`} />
            ) : (
              <Kpi label={`${s.last_move?.sessions ?? 1}D`} value={pct(s.day_change, 2, true)} className={tone(s.day_change)} sub={moveNote(s.last_move) ? "prices missing in between" : undefined} />
            )}
            <Kpi label="Period return" value={pct(s.period_return, 1, true)} className={tone(s.period_return)} sub="in EUR" />
            <Kpi label="52W high" value={price(s.high_52w)} />
            <Kpi label="52W low" value={price(s.low_52w)} />
            <Kpi label="Volatility" value={pct(s.annualized_volatility, 1)} sub="annualised, EUR" />
            <Kpi label="Beta" value={num(s.beta)} sub={s.source === "live" ? "LIVE data" : "SNAPSHOT data"} />
          </KpiStrip>
          <SectionTitle
            right={
              <span className="flex items-center gap-2">
                {s.currency !== "EUR" && (
                  <Segmented
                    label="Price currency"
                    options={[
                      { id: "local", label: s.currency },
                      { id: "eur", label: "EUR" },
                    ]}
                    value={eurView ? "eur" : "local"}
                    onChange={(v) => setEurView(v === "eur")}
                  />
                )}
                <span>
                  {s.dates[0]} → {s.dates[s.dates.length - 1]}, scroll to zoom
                </span>
              </span>
            }
          >
            {s.ticker} price history
          </SectionTitle>
          <div className="min-h-32 flex-1">
            <PriceChart sec={s} eurView={eurView && s.currency !== "EUR"} />
          </div>
          <SectionTitle>Data quality</SectionTitle>
          <div className="max-h-28 overflow-auto">
            <IssueList issues={s.issues} />
          </div>
        </div>
      )}
    </Load>
  );
}

function PortfolioData() {
  const resource = useRiskReport();
  return (
    <Load resource={resource}>
      {(r) => (
        <div className="flex h-full flex-col overflow-auto">
          <KpiStrip showBasis={false}>
            <Kpi label="Source" value={r.data_source} className={r.data_source === "LIVE" ? "text-up" : "text-fg"} />
            <Kpi label="Window" value={`${r.start}`} sub={`to ${r.end}`} />
            <Kpi label="Observations" value={String(r.observations)} sub="common trading days" />
            <Kpi label="Base ccy" value={r.base_currency} sub="daily FX conversion" />
            <Kpi label="Benchmark" value={r.benchmark} />
            <Kpi label="Holdings" value={String(r.holdings.length)} />
            <Kpi label="Errors" value={String(r.issues.filter((i) => i.severity === "error").length)} className={r.issues.some((i) => i.severity === "error") ? "text-down" : "text-fg"} />
            <Kpi label="Warnings" value={String(r.issues.filter((i) => i.severity === "warning").length)} />
          </KpiStrip>
          <SectionTitle right="type DATA <TICKER> for one security">Holdings data</SectionTitle>
          <table className="dtable">
            <thead>
              <tr><th>Ticker</th><th>Ccy</th><th>FX</th><th>Last (EUR)</th><th>1D</th><th>Source</th></tr>
            </thead>
            <tbody>
              {r.holdings.map((h) => (
                <HoldingDataRow key={h.ticker} h={h} />
              ))}
            </tbody>
          </table>
          <SectionTitle>Risk-free rate</SectionTitle>
          <RiskFreeData />
          <SectionTitle>Data quality log</SectionTitle>
          <IssueList issues={r.issues} />
        </div>
      )}
    </Load>
  );
}

/** €STR behind the Sharpe and Sortino ratios: latest value, averages and where it came from. */
function RiskFreeData() {
  const dataset = usePortfolioDataset();
  if (dataset.status !== "ready") return null;
  const ds = dataset.data;
  const rf = ds.risk_free;
  if (!rf) return <div className="px-2 py-1 text-muted">€STR is not in this dataset, so Sharpe and Sortino use 0% unless you set a rate.</div>;
  return (
    <div className="px-2 py-1 text-muted" data-testid="risk-free">
      {rf.name} <span className="num text-fg">{pct(rf.rates[rf.rates.length - 1], 3)}</span> on {rf.last_date} · average{" "}
      {LOOKBACKS.filter((y) => averageEstr(ds, y) != null).map((y) => (
        <span key={y}>
          {y}Y <span className="num text-fg">{pct(averageEstr(ds, y), 2)}</span>{" "}
        </span>
      ))}
      · European Central Bank, {rf.series}
      {rf.source === "saved" && " · saved copy, the ECB has not answered yet"}
    </div>
  );
}

function HoldingDataRow({ h }: { h: HoldingRisk }) {
  return (
    <tr className={useHighlightClass(h.ticker)}>
      <td><TickerLink ticker={h.ticker} /></td>
      <td>{h.currency}</td>
      <td className="text-muted">{h.currency === "EUR" ? "—" : `EUR${h.currency.toUpperCase()}=X`}</td>
      <td>{price(h.last_price_eur)}</td>
      <td><DayChange value={h.day_change} move={h.last_move} /></td>
      <td className={h.source === "live" ? "text-fg" : "text-muted"}>{h.source}</td>
    </tr>
  );
}

export function DataView({ ticker }: { ticker?: string }) {
  return ticker ? <SecurityData ticker={ticker} /> : <PortfolioData />;
}
