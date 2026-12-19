"use client";

import { useMemo, useState, type FormEvent } from "react";
import { CHART, EChart, base, timeAxis, valueAxis } from "@/components/charts/EChart";
import { ErrorBox, IssueList, Kpi, KpiStrip, PanelSkeleton, SectionTitle } from "@/components/ui";
import { eur, eurCompact, pct, tone } from "@/lib/format";
import { axisEur, earliestStart, validateWhatIf, type WhatIfForm } from "@/lib/portfolio";
import { usePortfolio, useWhatIf } from "@/lib/store";
import type { WhatIf, WhatIfRequest } from "@/lib/types";

const input = "num w-full border border-line bg-bg px-1.5 py-0.5 text-fg outline-none focus:border-amber";

/** Lump sum and/or a monthly savings plan (Sparplan) into today's holdings over a past
 *  period, against the same payments into the benchmark. Runs on the engine. */
export function WhatIfPanel({ firstDate, latest }: { firstDate: string; latest: string }) {
  const { settings } = usePortfolio();
  const [form, setForm] = useState<WhatIfForm>({ start: firstDate, end: latest, lumpSum: "10000", monthly: "500" });
  const [body, setBody] = useState<WhatIfRequest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const result = useWhatIf(body);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    const problem = validateWhatIf(form, latest);
    setError(problem);
    if (problem) return;
    setBody({
      holdings: settings.holdings,
      benchmark: settings.benchmark,
      start: form.start,
      end: form.end,
      lump_sum_eur: Number(form.lumpSum) || 0,
      monthly_eur: Number(form.monthly) || 0,
    });
  };
  const field = (key: keyof WhatIfForm) => ({
    value: form[key],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value })),
  });

  return (
    <section className="flex flex-col bg-panel" aria-label="What-if simulator">
      <SectionTitle right="runs on the engine · up to 10 years · same payments into the benchmark">What-if: lump sum and monthly savings plan</SectionTitle>
      <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr]">
        <form onSubmit={submit} noValidate className="flex flex-col gap-2 border-line p-2 lg:border-r" aria-label="Savings plan">
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-2xs text-muted">Start</span>
              <input type="date" className={input} min={earliestStart(latest)} max={latest} required {...field("start")} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-2xs text-muted">End</span>
              <input type="date" className={input} min={earliestStart(latest)} max={latest} required {...field("end")} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-2xs text-muted">Lump sum at start (€)</span>
              <input className={`${input} text-right`} inputMode="decimal" {...field("lumpSum")} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-2xs text-muted">Every month (€)</span>
              <input className={`${input} text-right`} inputMode="decimal" {...field("monthly")} />
            </label>
          </div>
          <button type="submit" className="self-start bg-fg px-3 py-1 font-medium text-bg hover:bg-muted">
            Run simulation
          </button>
          {error && (
            <p role="alert" className="text-down">
              {error}
            </p>
          )}
          <p className="text-2xs leading-relaxed text-dim">
            Buys today&apos;s holdings at their target weights: the lump sum at the first close, the monthly amount at the close of
            each month&apos;s first trading day. No rebalancing, costs or taxes. Prices before a holding&apos;s first listing are not
            available, so the plan then starts later.
          </p>
        </form>
        <div className="min-w-0">
          {!result ? (
            <p className="p-3 text-muted">Set the plan and run it to compare it with the benchmark.</p>
          ) : result.status === "loading" ? (
            <div className="h-80">
              <PanelSkeleton />
            </div>
          ) : result.status === "error" ? (
            <ErrorBox message={result.error} retry={result.retry} />
          ) : (
            <WhatIfResult r={result.data} />
          )}
        </div>
      </div>
    </section>
  );
}

function WhatIfResult({ r }: { r: WhatIf }) {
  const p = r.portfolio;
  const b = r.benchmark_outcome;
  const lumpOnly = r.monthly_eur === 0;
  const notable = r.issues.filter((i) => i.severity !== "info");
  const plan = [
    r.lump_sum_eur > 0 ? `${eur(r.lump_sum_eur)} at start` : null,
    r.monthly_eur > 0 ? `${eur(r.monthly_eur)} × ${r.instalments} months` : null,
  ]
    .filter(Boolean)
    .join(" + ");

  const chart = useMemo(
    () => ({
      ...base,
      grid: { ...base.grid, left: 60, right: 36 },
      legend: { ...base.legend, data: ["Portfolio", r.benchmark, "Paid in"] },
      tooltip: { ...base.tooltip, valueFormatter: (v: number) => eur(v) },
      xAxis: timeAxis(r.dates),
      yAxis: valueAxis(axisEur),
      series: [
        { name: "Portfolio", type: "line", data: p.values, showSymbol: false, lineStyle: { width: 2, color: CHART.ink }, itemStyle: { color: CHART.ink } },
        { name: r.benchmark, type: "line", data: b.values, showSymbol: false, lineStyle: { width: 1.5, color: CHART.benchmark, type: "dashed" }, itemStyle: { color: CHART.benchmark } },
        { name: "Paid in", type: "line", step: "end", data: r.contributed, showSymbol: false, lineStyle: { width: 1, color: CHART.series[0] }, itemStyle: { color: CHART.series[0] } },
      ],
    }),
    [r, p, b],
  );

  const byProfit = useMemo(() => [...r.contributions].sort((x, y) => x.profit_eur - y.profit_eur), [r]);
  const bars = useMemo(
    () => ({
      ...base,
      grid: { left: 64, right: 56, top: 4, bottom: 4, containLabel: false },
      tooltip: { ...base.tooltip, trigger: "item", valueFormatter: (v: number) => eur(v) },
      xAxis: { type: "value", show: false },
      yAxis: { type: "category", data: byProfit.map((c) => c.ticker), axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: CHART.fg, fontSize: 11 } },
      series: [
        {
          type: "bar",
          barMaxWidth: 12,
          data: byProfit.map((c) => ({ value: c.profit_eur, itemStyle: { color: c.profit_eur >= 0 ? CHART.up : CHART.down, borderRadius: 2 } })),
          label: { show: true, position: "right", color: CHART.muted, fontSize: 11, formatter: (x: { value: number }) => eurCompact(x.value) },
        },
      ],
    }),
    [byProfit],
  );

  return (
    <div className="flex flex-col" data-testid="whatif-result">
      <KpiStrip basis={`${r.start} → ${r.end} · ${plan} · buy-and-hold · no costs or taxes`} basisTerm={lumpOnly ? "cagr" : "xirr"}>
        <Kpi label="Paid in" value={eurCompact(r.contributed_eur)} />
        <Kpi label="Final value" value={eurCompact(p.final_value_eur)} />
        <Kpi label="Profit" value={eurCompact(p.profit_eur)} className={tone(p.profit_eur)} />
        <Kpi label={lumpOnly ? "CAGR" : "XIRR p.a."} value={pct(p.money_weighted_return, 2)} className={tone(p.money_weighted_return)} term={lumpOnly ? "cagr" : "xirr"} />
        <Kpi label="Time-weighted p.a." value={pct(p.time_weighted_return, 2)} term="twr" />
        <Kpi label="Max drawdown" value={pct(p.max_drawdown, 1)} className="text-down" term="maxDrawdown" />
        <Kpi label="Worst month" value={pct(p.worst_month, 1)} sub={p.worst_month_label} className={tone(p.worst_month)} term="worstMonth" />
        <Kpi label={`${r.benchmark} same plan`} value={eurCompact(b.final_value_eur)} sub={`${lumpOnly ? "CAGR" : "XIRR"} ${pct(b.money_weighted_return, 2)}`} />
      </KpiStrip>
      {/* Bridged holidays (info) are routine; warnings and errors change the result. */}
      {notable.length > 0 && <IssueList issues={notable} />}
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_280px]">
        <div className="h-72 min-w-0 p-1" role="img" aria-label={`Account value: portfolio ${eur(p.final_value_eur)}, ${r.benchmark} ${eur(b.final_value_eur)}, paid in ${eur(r.contributed_eur)}`}>
          <EChart option={chart} />
        </div>
        <div className="flex min-w-0 flex-col border-line xl:border-l">
          <div className="px-2 pt-1 text-2xs text-muted">Profit by holding</div>
          <div style={{ height: byProfit.length * 20 + 12 }}>
            <EChart option={bars} />
          </div>
        </div>
      </div>
    </div>
  );
}
