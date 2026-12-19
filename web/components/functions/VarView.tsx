"use client";

import { useMemo } from "react";
import { base, CHART, EChart } from "@/components/charts/EChart";
import { Kpi, KpiStrip, Load, SectionTitle, SubjectNote } from "@/components/ui";
import { eur, eurCompact, num, pct } from "@/lib/format";
import { useRiskReport } from "@/lib/store";
import type { RiskReport } from "@/lib/types";

function Distribution({ report }: { report: RiskReport }) {
  const option = useMemo(() => {
    const { edges, counts, normal_density } = report.histogram;
    const mids = counts.map((_, i) => (edges[i] + edges[i + 1]) / 2);
    const labels = mids.map((m) => `${(m * 100).toFixed(2)}%`);
    const nearest = (x: number) =>
      labels[mids.reduce((best, m, i) => (Math.abs(m - x) < Math.abs(mids[best] - x) ? i : best), 0)];
    const v95 = -report.kpis.var_95;
    const v99 = -report.kpis.var_99;
    return {
      ...base,
      grid: { ...base.grid, left: 40 },
      legend: { ...base.legend, data: ["Daily returns", "Normal fit"] },
      xAxis: { type: "category", data: labels, axisLabel: { color: CHART.muted, fontSize: 10, interval: 9 }, axisLine: { lineStyle: { color: CHART.line } }, axisTick: { show: false } },
      yAxis: { type: "value", axisLabel: { color: CHART.muted, fontSize: 10 }, splitLine: { lineStyle: { color: "#171a1f" } } },
      series: [
        {
          name: "Daily returns",
          type: "bar",
          barCategoryGap: "8%",
          data: counts.map((c, i) => ({ value: c, itemStyle: { color: mids[i] <= v95 ? CHART.down : mids[i] < 0 ? "#8a5a12" : "#3a4048" } })),
          markLine: {
            symbol: "none",
            label: { color: CHART.fg, fontSize: 10, formatter: "{b}" },
            lineStyle: { type: "dashed" },
            data: [
              { name: `VaR95 ${pct(report.kpis.var_95)}`, xAxis: nearest(v95), lineStyle: { color: CHART.amber }, label: { position: "insideEndTop", color: CHART.amber } },
              { name: `VaR99 ${pct(report.kpis.var_99)}`, xAxis: nearest(v99), lineStyle: { color: CHART.down }, label: { position: "insideEndBottom", color: CHART.down } },
            ],
          },
        },
        { name: "Normal fit", type: "line", data: normal_density, showSymbol: false, smooth: true, lineStyle: { color: CHART.info, width: 1 }, itemStyle: { color: CHART.info } },
      ],
    };
  }, [report]);
  return <EChart option={option} />;
}

const ZONE: Record<string, string> = { green: "text-up", yellow: "text-amber", red: "text-down" };

export function VarView({ ticker }: { ticker?: string }) {
  const resource = useRiskReport(ticker);
  return (
    <Load resource={resource}>
      {(r) => (
        <div className="flex h-full flex-col">
          <KpiStrip>
            <Kpi label="Notional" value={eurCompact(r.settings.notional_eur)} sub="base EUR" />
            <Kpi label="VaR 95% 1d" value={eur(r.kpis.var_95 * r.settings.notional_eur)} sub={pct(r.kpis.var_95)} />
            <Kpi label="VaR 99% 1d" value={eur(r.kpis.var_99 * r.settings.notional_eur)} sub={pct(r.kpis.var_99)} />
            <Kpi label="CVaR 95% 1d" value={eur(r.kpis.cvar_95 * r.settings.notional_eur)} sub={pct(r.kpis.cvar_95)} />
            <Kpi label="Skewness" value={num(r.kpis.skewness)} sub={r.kpis.skewness < 0 ? "left tail heavier" : "right tail heavier"} />
            <Kpi label="Excess kurt." value={num(r.kpis.excess_kurtosis)} sub={r.kpis.excess_kurtosis > 0 ? "fat tails" : "thin tails"} />
            <Kpi label="MC sims" value={r.settings.mc_simulations.toLocaleString("en-US")} sub={`Student-t ${r.settings.mc_dof} df`} />
            <Kpi label="Horizon" value="1D / 10D" sub="√t scaling" />
          </KpiStrip>
          <SectionTitle right={<SubjectNote ticker={ticker} report={r} />}>Daily return distribution</SectionTitle>
          <div className="min-h-32 flex-1">
            <Distribution report={r} />
          </div>
          <SectionTitle right="loss as % of portfolio value">VaR / CVaR by method</SectionTitle>
          <div className="overflow-auto">
            <table className="dtable">
              <thead>
                <tr><th>Method</th><th>Conf.</th><th>VaR 1D</th><th>CVaR 1D</th><th>VaR 10D</th><th>VaR 1D €</th><th>CVaR 1D €</th></tr>
              </thead>
              <tbody>
                {r.var_table.map((v) => (
                  <tr key={`${v.method}-${v.confidence}`}>
                    <td>{v.method}</td>
                    <td className="text-muted">{pct(v.confidence, 0)}</td>
                    {v.pending ? (
                      <td colSpan={5} className="text-muted" aria-busy="true">
                        <span className="skeleton inline-block h-2 w-10 align-middle" /> computing{" "}
                        {r.settings.mc_simulations.toLocaleString("en-US")} scenarios on the engine…
                      </td>
                    ) : (
                      <>
                        <td className="text-amber">{pct(v.var_1d)}</td>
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
                <SectionTitle right={`rolling ${r.settings.rolling_var_window}-day historical VaR`}>Backtest (Kupiec POF · Basel traffic light)</SectionTitle>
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
      )}
    </Load>
  );
}
