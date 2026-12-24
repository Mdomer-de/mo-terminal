"use client";

import { useMemo, useState } from "react";
import { CHART, EChart, base, timeAxis, valueAxis } from "@/components/charts/EChart";
import { PageFrame } from "@/components/PageFrame";
import { Kpi, KpiStrip, Load, SectionTitle } from "@/components/ui";
import { eur, eurCompact, pct, tone } from "@/lib/format";
import { todayNote } from "@/lib/moves";
import { axisEur, info } from "@/lib/portfolio";
import { annualise, benchmarkHistory, daysBetween } from "@/lib/quant/positions";
import { HINDSIGHT, laterStart, longDate } from "@/lib/site/example";
import { usePositions, useSinceLaunch, type PortfolioState } from "@/lib/store";
import { Allocation, type AllocationFilter } from "./Allocation";
import { HoldingsEditor } from "./HoldingsEditor";
import { HoldingsTable } from "./HoldingsTable";

/** The Portfolio page (PORT): what a buy-and-hold investor owns today and how it has done. */
export function PortfolioPage() {
  const state = usePositions();
  return (
    <PageFrame
      title="Portfolio"
      means="What you own and how it is doing."
      aside={
        <a href="#holdings" className="text-sm text-fg underline decoration-amber underline-offset-4" title="Edit holdings (PF)">
          Edit holdings
        </a>
      }
    >
      <Load resource={state}>{(data) => <Body state={data} />}</Load>
      <div id="holdings" className="mt-px scroll-mt-2 bg-panel">
        <HoldingsEditor />
      </div>
    </PageFrame>
  );
}

function Body({ state }: { state: PortfolioState }) {
  const { dataset, positions: p } = state;
  const [filter, setFilter] = useState<AllocationFilter | null>(null);
  const securities = dataset.securities;

  // Benchmark bought with the same amount on the same day, for a like-for-like line.
  const bench = useMemo(() => {
    const values = benchmarkHistory(dataset, p);
    if (!values.length) return null;
    const last = values[values.length - 1];
    return { values, cagr: annualise(last / p.invested_eur, daysBetween(p.inception, p.as_of)), last };
  }, [dataset, p]);

  const chart = useMemo(
    () => ({
      ...base,
      grid: { ...base.grid, left: 60, right: 36 },
      legend: { ...base.legend, data: ["Portfolio", dataset.benchmark] },
      tooltip: { ...base.tooltip, valueFormatter: (v: number) => eur(v) },
      xAxis: timeAxis(p.dates),
      yAxis: valueAxis(axisEur),
      series: [
        {
          name: "Portfolio",
          type: "line",
          data: p.history,
          showSymbol: false,
          lineStyle: { width: 2, color: CHART.ink },
          itemStyle: { color: CHART.ink },
          markLine: {
            silent: true,
            symbol: "none",
            lineStyle: { color: CHART.dim, type: "dotted" },
            label: { color: CHART.muted, fontSize: 11, formatter: "Invested", position: "insideStartTop" },
            data: [{ yAxis: p.invested_eur }],
          },
        },
        ...(bench
          ? [{ name: dataset.benchmark, type: "line", data: bench.values, showSymbol: false, lineStyle: { width: 1.5, color: CHART.benchmark, type: "dashed" }, itemStyle: { color: CHART.benchmark } }]
          : []),
      ],
    }),
    [p, bench, dataset.benchmark],
  );

  const best = p.positions.find((x) => x.ticker === p.best);
  const worst = p.positions.find((x) => x.ticker === p.worst);
  const notes = [laterStart(dataset), todayNote(dataset.tickers, dataset.last_moves)].filter((n) => n !== null);
  const launch = useSinceLaunch(dataset);
  const basis = `since ${p.inception} · buy-and-hold · ${eurCompact(p.invested_eur)} invested · valued ${p.as_of}`;

  return (
    <div className="grid grid-cols-1 gap-px">
      <div className="bg-panel">
        <KpiStrip basis={basis} basisTerm="portfolioBasis">
          <Kpi label="Value" value={eurCompact(p.value_eur)} />
          <Kpi label="P&L" value={eurCompact(p.pnl_eur)} className={tone(p.pnl_eur)} />
          <Kpi label="P&L %" value={pct(p.pnl_pct, 1, true)} className={tone(p.pnl_pct)} />
          <Kpi label="Today" value={eurCompact(p.day_change_eur)} sub={pct(p.day_change_pct, 2, true)} className={tone(p.day_change_eur)} />
          <Kpi label="CAGR" value={pct(p.cagr, 2)} className={tone(p.cagr)} term="cagr" />
          <Kpi label={`${dataset.benchmark} CAGR`} value={pct(bench?.cagr, 2)} sub="same amount, same day" />
          <Kpi label="Best" value={p.best} sub={`${pct(best?.pnl_pct, 0, true)} · ${info(securities, p.best).name}`} />
          <Kpi label="Worst" value={p.worst} sub={`${pct(worst?.pnl_pct, 0, true)} · ${info(securities, p.worst).name}`} />
        </KpiStrip>
        {notes.map((note) => (
          <div key={note} className="border-b border-line px-2 py-1 text-xs text-muted" role="note">
            {note}
          </div>
        ))}
        {launch && (
          <section aria-label="Since launch" className="flex flex-wrap items-baseline gap-x-6 gap-y-1 border-b border-line px-2 py-2 text-xs text-muted">
            <h2 className="text-sm text-fg">Since launch, {longDate(launch.start)}</h2>
            <p>
              Portfolio <b className={`num text-sm ${tone(launch.total_return)}`}>{pct(launch.total_return, 1, true)}</b>
            </p>
            <p>
              {dataset.benchmark} <b className={`num text-sm ${tone(launch.benchmark_return)}`}>{pct(launch.benchmark_return, 1, true)}</b>
            </p>
            <p className="max-w-prose">{HINDSIGHT}</p>
          </section>
        )}
      </div>
      <div className="grid grid-cols-1 gap-px xl:grid-cols-[3fr_2fr]">
        <section className="flex flex-col bg-panel" aria-label="Value since inception">
          <SectionTitle right={`${p.inception} → ${p.as_of}`}>Value since inception</SectionTitle>
          <div className="h-72 p-1" role="img" aria-label={`Portfolio value ${eur(p.value_eur)} from ${eur(p.invested_eur)} invested on ${p.inception}`}>
            <EChart option={chart} />
          </div>
        </section>
        <Allocation positions={p.positions} securities={securities} total={p.value_eur} filter={filter} onFilter={setFilter} />
      </div>
      <HoldingsTable data={p} securities={securities} moves={dataset.last_moves} filter={filter} onClearFilter={() => setFilter(null)} />
    </div>
  );
}
