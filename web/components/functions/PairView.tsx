"use client";

import { useMemo } from "react";
import { base, CHART, EChart, timeAxis, timeGroup, valueAxis } from "@/components/charts/EChart";
import { betaMethodLabel, ErrorBox, Kpi, KpiStrip, Load, SectionTitle, TickerLink } from "@/components/ui";
import { num, pct } from "@/lib/format";
import { PAIR_ROLLING_WINDOW, pairStats, type PairStats } from "@/lib/quant/pair";
import { sliceLookback } from "@/lib/quant/report";
import { usePortfolio, usePortfolioDataset, useRiskReport } from "@/lib/store";
import type { Dataset, LookbackYears } from "@/lib/types";

interface PairData {
  dates: string[];
  a: number[];
  b: number[];
  stats: PairStats;
}

function pairData(ds: Dataset, years: LookbackYears, ta: string, tb: string): PairData | string {
  const missing = [ta, tb].filter((t) => !ds.tickers.includes(t));
  if (missing.length) return `PAIR compares two holdings of the portfolio; ${missing.join(" and ")} ${missing.length > 1 ? "are" : "is"} not one.`;
  const lb = sliceLookback(ds, years);
  const a = lb.assets[lb.tickers.indexOf(ta)];
  const b = lb.assets[lb.tickers.indexOf(tb)];
  return { dates: lb.dates, a, b, stats: pairStats(a, b) };
}

function RollingChart({ d }: { d: PairData }) {
  const option = useMemo(
    () => ({
      ...base,
      grid: { ...base.grid, top: 12 },
      xAxis: timeAxis(d.dates),
      yAxis: { ...valueAxis((v: number) => v.toFixed(1)), min: -1, max: 1, scale: false },
      tooltip: { ...base.tooltip, valueFormatter: (v: number) => (v == null ? "—" : v.toFixed(3)) },
      series: [
        {
          name: `Correlation ${PAIR_ROLLING_WINDOW}d`,
          type: "line",
          data: d.stats.rolling,
          showSymbol: false,
          lineStyle: { width: 1.5, color: CHART.series[0] },
          itemStyle: { color: CHART.series[0] },
          markLine: {
            symbol: "none",
            silent: true,
            label: { color: CHART.muted, fontSize: 11, position: "insideStartTop", formatter: "full period {c}" },
            lineStyle: { color: CHART.dim, type: "dashed" },
            data: [{ yAxis: Number(d.stats.correlation.toFixed(2)) }],
          },
        },
      ],
    }),
    [d],
  );
  return <EChart option={option} group={timeGroup(undefined)} />;
}

function ScatterChart({ d, ta, tb }: { d: PairData; ta: string; tb: string }) {
  const option = useMemo(() => {
    const pts = d.b.map((x, i) => [x, d.a[i]]);
    const xs = d.b.reduce((m, x) => [Math.min(m[0], x), Math.max(m[1], x)], [Infinity, -Infinity]);
    const fit = xs.map((x) => [x, d.stats.alpha + d.stats.beta * x]);
    const pctAxis = (name: string) => ({
      ...valueAxis((v: number) => `${(v * 100).toFixed(0)}%`),
      name,
      nameTextStyle: { color: CHART.muted, fontSize: 11 },
    });
    return {
      ...base,
      grid: { left: 52, right: 16, top: 20, bottom: 36 },
      xAxis: { ...pctAxis(tb), nameLocation: "middle", nameGap: 22 },
      yAxis: { ...pctAxis(ta), nameLocation: "end", splitNumber: 3 },
      tooltip: {
        ...base.tooltip,
        trigger: "item",
        formatter: (p: { dataIndex: number; seriesIndex: number }) =>
          p.seriesIndex === 0
            ? `${d.dates[p.dataIndex]}<br/>${tb} ${pct(d.b[p.dataIndex], 2, true)} · ${ta} ${pct(d.a[p.dataIndex], 2, true)}`
            : `fitted: ${ta} = ${num(d.stats.beta)} × ${tb}`,
      },
      series: [
        { type: "scatter", data: pts, symbolSize: 4, itemStyle: { color: CHART.series[0], opacity: 0.5 } },
        { type: "line", data: fit, showSymbol: false, lineStyle: { color: CHART.ink, width: 1.5 } },
      ],
    };
  }, [d, ta, tb]);
  return <EChart option={option} />;
}

export function PairView({ ticker, ticker2 }: { ticker?: string; ticker2?: string }) {
  const resource = usePortfolioDataset();
  const report = useRiskReport();
  const { settings } = usePortfolio();
  // The correlation matrix uses the selected beta method (weekly by default), so show its
  // figure next to the daily one: the two differ when the markets close at different times.
  const matrixCorr = (() => {
    if (report.status !== "ready" || !ticker || !ticker2) return null;
    const { labels, matrix } = report.data.correlation;
    const i = labels.indexOf(ticker);
    const j = labels.indexOf(ticker2);
    return i >= 0 && j >= 0 ? matrix[i][j] : null;
  })();
  if (!ticker || !ticker2) return <ErrorBox message="PAIR needs two tickers, e.g. PAIR SAP.DE SIE.DE" />;
  return (
    <Load resource={resource}>
      {(ds) => {
        const d = pairData(ds, settings?.lookbackYears ?? 3, ticker, ticker2);
        if (typeof d === "string") return <ErrorBox message={d} />;
        const s = d.stats;
        return (
          <div className="flex h-full flex-col">
            <KpiStrip showBasis={false}>
              <Kpi label="Correlation" value={num(s.correlation)} sub="daily EUR returns" term="pairCorrelation" />
              <Kpi label={`Corr ${PAIR_ROLLING_WINDOW}d now`} value={num(s.rolling[s.rolling.length - 1])} />
              <Kpi label={`Corr ${PAIR_ROLLING_WINDOW}d min`} value={num(s.rollingMin)} />
              <Kpi label={`Corr ${PAIR_ROLLING_WINDOW}d max`} value={num(s.rollingMax)} />
              <Kpi label="Slope" value={num(s.beta)} sub={`${ticker} per 1 × ${ticker2}`} term="pairBeta" />
              <Kpi label="R²" value={pct(s.rSquared, 0)} sub="variance explained" term="rSquared" />
              <Kpi label={`Corr · ${betaMethodLabel(settings?.betaMethod ?? "weekly")}`} value={num(matrixCorr)} sub="as in the CORR matrix" />
              <Kpi label="Days" value={String(s.observations)} sub={`${settings?.lookbackYears ?? 3}Y lookback`} />
            </KpiStrip>
            <SectionTitle right={<span className="flex gap-2"><TickerLink ticker={ticker} /><span>vs</span><TickerLink ticker={ticker2} /></span>}>
              Rolling {PAIR_ROLLING_WINDOW}-day correlation
            </SectionTitle>
            <div className="min-h-28 flex-1">
              <RollingChart d={d} />
            </div>
            <SectionTitle right="each dot is one trading day">Daily returns · fitted line</SectionTitle>
            <div className="min-h-40 flex-1">
              <ScatterChart d={d} ta={ticker} tb={ticker2} />
            </div>
          </div>
        );
      }}
    </Load>
  );
}
