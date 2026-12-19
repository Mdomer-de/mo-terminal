"use client";

import { useMemo } from "react";
import { base, CHART, EChart, timeAxis, valueAxis } from "@/components/charts/EChart";
import { IssueList, Kpi, KpiStrip, Load, SectionTitle, TickerLink, useHighlightClass } from "@/components/ui";
import { num, pct, price, tone } from "@/lib/format";
import { useRiskReport, useSecurity } from "@/lib/store";
import type { HoldingRisk, Security } from "@/lib/types";

function PriceChart({ sec }: { sec: Security }) {
  const option = useMemo(() => {
    const local = `Close (${sec.currency})`;
    const showEur = sec.currency !== "EUR";
    return {
      ...base,
      legend: { ...base.legend, data: showEur ? [local, "Close (EUR)"] : [local] },
      grid: { ...base.grid, right: showEur ? 56 : 16 },
      xAxis: timeAxis(sec.dates),
      yAxis: showEur ? [valueAxis(), { ...valueAxis(), splitLine: { show: false } }] : [valueAxis()],
      dataZoom: [{ type: "inside" }],
      series: [
        { name: local, type: "line", data: sec.close, showSymbol: false, lineStyle: { width: 1.3, color: CHART.amber }, itemStyle: { color: CHART.amber }, areaStyle: { color: "rgba(255,168,40,0.06)" } },
        ...(showEur
          ? [{ name: "Close (EUR)", type: "line", yAxisIndex: 1, data: sec.close_eur, showSymbol: false, lineStyle: { width: 1, color: CHART.info }, itemStyle: { color: CHART.info } }]
          : []),
      ],
    };
  }, [sec]);
  return <EChart option={option} />;
}

function SecurityData({ ticker }: { ticker: string }) {
  const resource = useSecurity(ticker);
  return (
    <Load resource={resource}>
      {(s) => (
        <div className="flex h-full flex-col">
          <KpiStrip showBasis={false}>
            <Kpi label={`Last (${s.currency})`} value={price(s.last_price)} className="text-amber" />
            <Kpi label="Last (EUR)" value={price(s.last_price_eur)} />
            <Kpi label="1D" value={pct(s.day_change, 2, true)} className={tone(s.day_change)} />
            <Kpi label="Period return" value={pct(s.period_return, 1, true)} className={tone(s.period_return)} sub="in EUR" />
            <Kpi label="52W high" value={price(s.high_52w)} />
            <Kpi label="52W low" value={price(s.low_52w)} />
            <Kpi label="Volatility" value={pct(s.annualized_volatility, 1)} sub="annualised, EUR" />
            <Kpi label="Beta" value={num(s.beta)} sub={s.source === "live" ? "LIVE data" : "SNAPSHOT data"} />
          </KpiStrip>
          <SectionTitle right={`${s.dates[0]} → ${s.dates[s.dates.length - 1]} · scroll to zoom`}>{s.ticker} price history</SectionTitle>
          <div className="min-h-32 flex-1">
            <PriceChart sec={s} />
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
            <Kpi label="Source" value={r.data_source} className={r.data_source === "LIVE" ? "text-up" : "text-amber"} />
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
          <SectionTitle>Data quality log</SectionTitle>
          <IssueList issues={r.issues} />
        </div>
      )}
    </Load>
  );
}

function HoldingDataRow({ h }: { h: HoldingRisk }) {
  return (
    <tr className={useHighlightClass(h.ticker)}>
      <td><TickerLink ticker={h.ticker} /></td>
      <td>{h.currency}</td>
      <td className="text-muted">{h.currency === "EUR" ? "—" : `EUR${h.currency.toUpperCase()}=X`}</td>
      <td>{price(h.last_price_eur)}</td>
      <td className={tone(h.day_change)}>{pct(h.day_change, 2, true)}</td>
      <td className={h.source === "live" ? "text-fg" : "text-amber"}>{h.source.toUpperCase()}</td>
    </tr>
  );
}

export function DataView({ ticker }: { ticker?: string }) {
  return ticker ? <SecurityData ticker={ticker} /> : <PortfolioData />;
}
