"use client";

import { useMemo, useState } from "react";
import { PageSwitch, SiteFooter } from "@/components/Chrome";
import { CHART, EChart, base, timeAxis, valueAxis } from "@/components/charts/EChart";
import { StatusBar } from "@/components/StatusBar";
import { ErrorBox, Kpi, KpiStrip, PanelSkeleton, SectionTitle } from "@/components/ui";
import { eur, eurCompact, pct, tone } from "@/lib/format";
import { todayNote } from "@/lib/moves";
import { axisEur, info } from "@/lib/portfolio";
import { annualise, daysBetween } from "@/lib/quant/positions";
import { useHolidays, usePortfolio, usePositions, useRiskReport, type PortfolioState } from "@/lib/store";
import { Allocation, type AllocationFilter } from "./Allocation";
import { HoldingsEditor } from "./HoldingsEditor";
import { HoldingsTable } from "./HoldingsTable";
import { WhatIfPanel } from "./WhatIfPanel";

/** The Portfolio page (PORT): what a buy-and-hold investor owns today, and what-if plans. */
export function PortfolioPage() {
  const state = usePositions();
  const report = useRiskReport();
  const holidays = useHolidays();
  const { settings } = usePortfolio();

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-8 shrink-0 items-center gap-3 overflow-hidden whitespace-nowrap border-b border-line bg-bg px-3">
        <span className="num shrink-0 font-semibold tracking-wider text-fg">M-O</span>
        <PageSwitch />
        <span className="hidden text-dim lg:inline">Positions, P&amp;L and what-if plans</span>
        {settings && (
          <span className="num hidden text-dim xl:inline">
            {settings.holdings.length} holdings · vs {settings.benchmark} · {eurCompact(settings.investedEur)} invested
          </span>
        )}
        <a href="#holdings" className="num ml-auto text-2xs text-muted hover:text-fg" title="Edit holdings (PF)">
          EDIT HOLDINGS
        </a>
      </header>
      <main className="min-h-0 flex-1 overflow-auto bg-line">
        {state.status === "loading" ? (
          <div className="h-96 bg-panel">
            <PanelSkeleton />
          </div>
        ) : state.status === "error" ? (
          <div className="bg-panel">
            <ErrorBox message={state.error} retry={state.retry} />
          </div>
        ) : (
          <Body state={state.data} />
        )}
        <div id="holdings" className="mt-px scroll-mt-2 bg-panel">
          <HoldingsEditor />
        </div>
      </main>
      <StatusBar report={report.status === "ready" ? report.data : null} holidays={holidays} />
      <SiteFooter />
    </div>
  );
}

function Body({ state }: { state: PortfolioState }) {
  const { dataset, positions: p } = state;
  const [filter, setFilter] = useState<AllocationFilter | null>(null);
  const securities = dataset.securities;

  // Benchmark bought with the same amount on the same day, for a like-for-like line.
  const bench = useMemo(() => {
    const px = dataset.prices[dataset.benchmark];
    if (!px?.length) return null;
    const values = px.map((v) => (p.invested_eur * v) / px[0]);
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
  const note = todayNote(dataset.tickers, dataset.last_moves);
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
        {note && (
          <div className="border-b border-line px-2 py-1 text-xs text-muted" role="note">
            {note}
          </div>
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
      {/* Keyed by the latest close: the default dates follow when live data replaces the snapshot. */}
      <WhatIfPanel key={p.as_of} firstDate={p.inception} latest={p.as_of} />
    </div>
  );
}
