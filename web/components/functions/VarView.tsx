"use client";

import { useMemo, useState } from "react";
import { base, CHART, EChart } from "@/components/charts/EChart";
import { Kpi, KpiStrip, Load, SectionTitle, Segmented, SubjectNote, Tooltip, useDefinition, type SegmentOption } from "@/components/ui";
import { eur, eurCompact, num, pct } from "@/lib/format";
import { useRiskReport } from "@/lib/store";
import type { RiskReport, VarRow } from "@/lib/types";

type Method = "HIST" | "PARAM" | "CF" | "MC";
type Horizon = "1D" | "10D";

const METHODS: SegmentOption<Method>[] = [
  { id: "HIST", label: "HIST", title: "Historical simulation: the empirical quantile of past daily returns" },
  { id: "PARAM", label: "PARAM", title: "Parametric: normal distribution with the sample mean and volatility" },
  { id: "CF", label: "CF", title: "Cornish-Fisher: normal quantile adjusted for skewness and kurtosis" },
  { id: "MC", label: "MC", title: "Monte Carlo: 50,000 Student-t scenarios on the engine" },
];
const METHOD_PREFIX: Record<Method, string> = { HIST: "Historical", PARAM: "Parametric", CF: "Cornish-Fisher", MC: "Monte Carlo" };
const CONFIDENCES: SegmentOption<number>[] = [
  { id: 0.95, label: "95%" },
  { id: 0.99, label: "99%" },
];
const HORIZONS: SegmentOption<Horizon>[] = [
  { id: "1D", label: "1D" },
  { id: "10D", label: "10D", title: "Ten trading days, scaled by √10 (assumes independent days)" },
];

const rowOf = (r: RiskReport, m: Method, c: number) =>
  r.var_table.find((v) => v.method.startsWith(METHOD_PREFIX[m]) && v.confidence === c);
const isSelected = (v: VarRow, m: Method, c: number) => v.method.startsWith(METHOD_PREFIX[m]) && v.confidence === c;

function Distribution({ report, selected }: { report: RiskReport; selected: VarRow | undefined }) {
  const option = useMemo(() => {
    const { edges, counts, normal_density } = report.histogram;
    const mids = counts.map((_, i) => (edges[i] + edges[i + 1]) / 2);
    const labels = mids.map((m) => `${(m * 100).toFixed(2)}%`);
    const nearest = (x: number) =>
      labels[mids.reduce((best, m, i) => (Math.abs(m - x) < Math.abs(mids[best] - x) ? i : best), 0)];
    const v95 = -report.kpis.var_95;
    const v99 = -report.kpis.var_99;
    const sel = selected && selected.var_1d != null && !selected.method.startsWith("Historical") ? selected : null;
    const histSelected = selected?.method.startsWith("Historical") ? selected.confidence : null;
    const marker = (on: boolean) => ({ lineStyle: { color: on ? CHART.amber : CHART.muted }, label: { color: on ? CHART.amber : CHART.muted } });
    return {
      ...base,
      grid: { ...base.grid, left: 40 },
      legend: { ...base.legend, data: ["Daily returns", "Normal fit"] },
      // Bars are day counts; the normal fit is scaled to the same count axis.
      tooltip: { ...base.tooltip, valueFormatter: (v: number) => (Number.isInteger(v) ? `${v} days` : v.toFixed(1)) },
      xAxis: { type: "category", data: labels, axisLabel: { color: CHART.muted, fontSize: 11, interval: 9 }, axisLine: { lineStyle: { color: CHART.line } }, axisTick: { show: false } },
      yAxis: { type: "value", axisLabel: { color: CHART.muted, fontSize: 11 }, splitLine: { lineStyle: { color: CHART.grid } } },
      series: [
        {
          name: "Daily returns",
          type: "bar",
          barCategoryGap: "8%",
          data: counts.map((c, i) => ({ value: c, itemStyle: { color: mids[i] <= v95 ? CHART.down : CHART.neutral } })),
          markLine: {
            symbol: "none",
            label: { color: CHART.fg, fontSize: 11, formatter: "{b}" },
            lineStyle: { type: "dashed" },
            data: [
              // Amber marks the VaR the chips select; the historical references stay grey.
              { name: `VaR95 ${pct(report.kpis.var_95)}`, xAxis: nearest(v95), ...marker(histSelected === 0.95), label: { position: "insideEndTop", ...marker(histSelected === 0.95).label } },
              { name: `VaR99 ${pct(report.kpis.var_99)}`, xAxis: nearest(v99), ...marker(histSelected === 0.99), label: { position: "insideEndBottom", ...marker(histSelected === 0.99).label } },
              ...(sel && sel.var_1d != null
                ? [{ name: `${sel.method.split(" ")[0]} ${pct(sel.confidence, 0)} ${pct(sel.var_1d)}`, xAxis: nearest(-sel.var_1d), lineStyle: { color: CHART.amber }, label: { position: "insideEndTop", color: CHART.amber } }]
                : []),
            ],
          },
        },
        { name: "Normal fit", type: "line", data: normal_density, showSymbol: false, smooth: true, lineStyle: { color: CHART.series[0], width: 1.5 }, itemStyle: { color: CHART.series[0] } },
      ],
    };
  }, [report, selected]);
  return <EChart option={option} />;
}

const ZONE: Record<string, string> = { green: "text-up", yellow: "text-amber", red: "text-down" };

function SelectedVar({ row, method, horizon, notional }: { row: VarRow | undefined; method: Method; horizon: Horizon; notional: number }) {
  const label = `${method} ${row ? pct(row.confidence, 0) : ""} ${horizon}`;
  if (!row || row.pending) return <Kpi label={`VaR · ${label}`} value="computing…" sub="on the engine" term="var" />;
  const scale = horizon === "10D" ? Math.sqrt(10) : 1;
  const v = row.var_1d != null ? row.var_1d * scale : null;
  return <Kpi label={`VaR · ${label}`} value={eur(v != null ? v * notional : null)} sub={pct(v)} selected term="var" />;
}

function SelectedCvar({ row, horizon, notional }: { row: VarRow | undefined; horizon: Horizon; notional: number }) {
  const scale = horizon === "10D" ? Math.sqrt(10) : 1;
  const c = row?.cvar_1d != null ? row.cvar_1d * scale : null;
  const sub = row?.pending ? "computing…" : c == null ? "not defined for this method" : pct(c);
  return <Kpi label={`CVaR · ${horizon}`} value={c == null ? "—" : eur(c * notional)} sub={sub} term="cvar" />;
}

export function VarView({ ticker }: { ticker?: string }) {
  const resource = useRiskReport(ticker);
  const [method, setMethod] = useState<Method>("HIST");
  const [confidence, setConfidence] = useState(0.95);
  const [horizon, setHorizon] = useState<Horizon>("1D");
  const kupiec = useDefinition("kupiec");
  return (
    <Load resource={resource}>
      {(r) => {
        const row = rowOf(r, method, confidence);
        const notional = r.settings.notional_eur;
        return (
        <div className="flex h-full flex-col">
          <KpiStrip ticker={ticker}>
            <Kpi label="Notional" value={eurCompact(notional)} sub="base EUR" />
            <SelectedVar row={row} method={method} horizon={horizon} notional={notional} />
            <SelectedCvar row={row} horizon={horizon} notional={notional} />
            <Kpi label="VaR 95% 1d" value={eur(r.kpis.var_95 * notional)} sub={`historical ${pct(r.kpis.var_95)}`} term="var" />
            <Kpi label="VaR 99% 1d" value={eur(r.kpis.var_99 * notional)} sub={`historical ${pct(r.kpis.var_99)}`} term="var" />
            <Kpi label="Skewness" value={num(r.kpis.skewness)} sub={r.kpis.skewness < 0 ? "left tail heavier" : "right tail heavier"} term="skewness" />
            <Kpi label="Excess kurt." value={num(r.kpis.excess_kurtosis)} sub={r.kpis.excess_kurtosis > 0 ? "fat tails" : "thin tails"} term="kurtosis" />
            <Kpi label="MC sims" value={r.settings.mc_simulations.toLocaleString("en-US")} sub={`Student-t ${r.settings.mc_dof} df`} />
          </KpiStrip>
          <div className="flex flex-wrap items-center gap-2 border-b border-line px-2 py-1" data-testid="var-chips">
            <Segmented label="VaR method" options={METHODS} value={method} onChange={setMethod} />
            <Segmented label="Confidence" options={CONFIDENCES} value={confidence} onChange={setConfidence} />
            <Segmented label="Horizon" options={HORIZONS} value={horizon} onChange={setHorizon} />
          </div>
          <SectionTitle right={<SubjectNote ticker={ticker} report={r} />}>Daily return distribution</SectionTitle>
          <div className="min-h-32 flex-1">
            <Distribution report={r} selected={row} />
          </div>
          <SectionTitle right="loss as % of portfolio value">VaR / CVaR by method</SectionTitle>
          <div className="overflow-auto">
            <table className="dtable">
              <thead>
                <tr><th>Method</th><th>Conf.</th><th>VaR 1D</th><th>CVaR 1D</th><th>VaR 10D</th><th>VaR 1D €</th><th>CVaR 1D €</th></tr>
              </thead>
              <tbody>
                {r.var_table.map((v) => (
                  <tr key={`${v.method}-${v.confidence}`} aria-selected={isSelected(v, method, confidence)} className={isSelected(v, method, confidence) ? "bg-amber/10" : ""}>
                    <td>{v.method}</td>
                    <td className="text-muted">{pct(v.confidence, 0)}</td>
                    {v.pending ? (
                      <td colSpan={5} className="text-muted" aria-busy="true">
                        <span className="skeleton inline-block h-2 w-10 align-middle" /> computing{" "}
                        {r.settings.mc_simulations.toLocaleString("en-US")} scenarios on the engine…
                      </td>
                    ) : (
                      <>
                        <td className="text-fg">{pct(v.var_1d)}</td>
                        <td>{pct(v.cvar_1d)}</td>
                        <td>{pct(v.var_10d)}</td>
                        <td>{eur(v.var_1d_eur)}</td>
                        <td>{eur(v.cvar_1d_eur)}</td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            {r.backtests.length > 0 && (
              <>
                <SectionTitle right={`rolling ${r.settings.rolling_var_window}-day historical VaR`}>
                  {kupiec ? <Tooltip text={kupiec}>Backtest (Kupiec POF · Basel traffic light)</Tooltip> : "Backtest (Kupiec POF · Basel traffic light)"}
                </SectionTitle>
                <table className="dtable">
                  <thead>
                    <tr><th>Conf.</th><th>Trading days</th><th>Exceptions</th><th>Expected</th><th>p-value</th><th>Zone</th></tr>
                  </thead>
                  <tbody>
                    {r.backtests.map((b) => (
                      <tr key={b.confidence}>
                        <td>{pct(b.confidence, 0)}</td>
                        <td>{b.observations}</td>
                        <td>{b.exceptions}</td>
                        <td>{num(b.expected, 1)}</td>
                        <td>{num(b.p_value, 3)}</td>
                        <td className={`uppercase ${ZONE[b.zone]}`}>{b.zone}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </div>
        </div>
        );
      }}
    </Load>
  );
}
