"use client";

import { useMemo } from "react";
import { base, CHART, EChart, timeAxis, valueAxis } from "@/components/charts/EChart";
import { Figure, Figures, Heading, HoldingBars } from "@/components/figures";
import { IssueList, SectionTitle, TickerLink, Tooltip, useDefinition, useHighlightClass } from "@/components/ui";
import { eur, eurCompact, num, pct, tone } from "@/lib/format";
import { benchmarkName, sentenceCase } from "@/lib/portfolio";
import type { HoldingOutcome, ReplayOutcome } from "@/lib/quant/stress";
import { usePortfolio } from "@/lib/store";
import type { StressPath, StressReplay, StressReplays } from "@/lib/types";
import { Basis, LeftOutNote, Tile, useVar99, WIDE_ONLY, type StressProps } from "./shared";

const estimateNote = (p: StressPath) => `No prices in this crisis. Estimated from the ${p.stand_in}, scaled by a beta of ${num(p.beta)}.`;
/** The world index of 2007 to 2009 is a price index (engine/scenarios/stand_ins.py). */
const WITHOUT_DIVIDENDS = "World share index";
const endOf = (growth: readonly number[]) => growth[growth.length - 1] - 1;

/** The three crises side by side. Their small charts share one height scale, so the deepest
 *  fall looks deepest. */
export function CrisisTiles({
  data,
  outcomes,
  notional,
  selected,
  onSelect,
}: {
  data: StressReplays;
  outcomes: readonly (ReplayOutcome | null)[];
  notional: number;
  selected: number;
  onSelect: (id: string) => void;
}) {
  const lines = data.replays.map((r, i) => ({ own: outcomes[i]?.path, market: r.benchmark?.growth }));
  const all = lines.flatMap((l) => [...(l.own ?? []), ...(l.market ?? [])]);
  const high = all.reduce((a, b) => Math.max(a, b), 1);
  const low = all.reduce((a, b) => Math.min(a, b), 1);
  return data.replays.map((r, i) => (
    <Tile
      key={r.id}
      name={r.name}
      title={r.description}
      total={outcomes[i]?.total_return ?? null}
      notional={notional}
      beside={r.benchmark ? `${benchmarkName(data.benchmark)} ${pct(endOf(r.benchmark.growth), 1, true)}` : undefined}
      selected={i === selected}
      onSelect={() => onSelect(r.id)}
    >
      <Sparkline {...lines[i]} high={high} low={low} />
    </Tile>
  ));
}

function Sparkline({ own, market, high, low }: { own?: readonly number[]; market?: readonly number[]; high: number; low: number }) {
  const y = (v: number) => (((high - v) / (high - low || 1)) * 100).toFixed(2);
  const points = (values: readonly number[]) => values.map((v, i) => `${((i / (values.length - 1)) * 100).toFixed(2)},${y(v)}`).join(" ");
  const stroke = { fill: "none", vectorEffect: "non-scaling-stroke" } as const;
  return (
    <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="mt-2 h-14 w-full overflow-visible lg:h-[4.5rem]">
      <line x1="0" x2="100" y1={y(1)} y2={y(1)} stroke={CHART.neutral} strokeDasharray="2 4" {...stroke} />
      {market && <polyline points={points(market)} stroke={CHART.dim} strokeWidth="1.5" strokeDasharray="4 3" {...stroke} />}
      {own && <polyline points={points(own)} stroke={CHART.ink} strokeWidth="2" {...stroke} />}
    </svg>
  );
}

function ReplayChart({ replay, outcome, subject, benchmark }: { replay: StressReplay; outcome: ReplayOutcome; subject: string; benchmark: string }) {
  const option = useMemo(() => {
    const line = (name: string, growth: number[], color: string, style: object) => ({
      name,
      type: "line",
      data: growth.map((v) => v - 1),
      showSymbol: false,
      lineStyle: { color, ...style },
      itemStyle: { color },
    });
    return {
      ...base,
      legend: { ...base.legend, data: [subject, ...(replay.benchmark ? [benchmark] : [])] },
      xAxis: timeAxis(replay.dates),
      yAxis: valueAxis((v: number) => `${(v * 100).toFixed(0)}%`),
      tooltip: { ...base.tooltip, valueFormatter: (v: number) => pct(v, 1, true) },
      series: [
        line(subject, outcome.path, CHART.ink, { width: 1.5 }),
        ...(replay.benchmark ? [line(benchmark, replay.benchmark.growth, CHART.benchmark, { width: 1, type: "dashed" })] : []),
      ],
    };
  }, [replay, outcome, subject, benchmark]);
  return <EChart option={option} />;
}

function HoldingRow({ h, total, notional }: { h: HoldingOutcome; total: number; notional: number }) {
  return (
    <tr className={useHighlightClass(h.path.ticker)}>
      <td><TickerLink ticker={h.path.ticker} code="STRS" /></td>
      <td>{pct(h.weight, 1)}</td>
      <td className={tone(h.total_return)}>{pct(h.total_return, 1, true)}</td>
      <td className={`${WIDE_ONLY} ${tone(h.contribution)}`}>{eur(h.contribution * notional)}</td>
      <td>{total < 0 ? pct(h.contribution / total, 1) : "—"}</td>
      <td className="text-muted">
        {h.path.kind === "actual" ? "ACTUAL" : <Tooltip text={estimateNote(h.path)}>ESTIMATED</Tooltip>}
      </td>
    </tr>
  );
}

function HoldingsTable({ outcome, notional }: { outcome: ReplayOutcome; notional: number }) {
  const definition = useDefinition("shareOfLoss");
  const rows = [...outcome.holdings].sort((a, b) => a.contribution - b.contribution);
  return (
    <div className="overflow-x-auto">
      <table className="dtable" aria-label="Result per holding">
        <thead>
          <tr>
            <th>Ticker</th><th>Weight</th><th>Return</th><th className={WIDE_ONLY}>P&L €</th>
            <th>{definition ? <Tooltip text={definition}>Share of loss</Tooltip> : "Share of loss"}</th>
            <th>Prices</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((h) => (
            <HoldingRow key={h.path.ticker} h={h} total={outcome.total_return} notional={notional} />
          ))}
        </tbody>
        <tfoot>
          <tr className="font-medium">
            <td>Total</td>
            <td>{pct(1, 1)}</td>
            <td className={tone(outcome.total_return)}>{pct(outcome.total_return, 1, true)}</td>
            <td className={`${WIDE_ONLY} ${tone(outcome.total_return)}`}>{eur(outcome.total_return * notional)}</td>
            <td>{outcome.total_return < 0 ? pct(1, 1) : "—"}</td>
            <td />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/** One past crisis: what the portfolio, or one security, would have gone through from the US
 *  market's peak to its low. */
export function CrisisReplay({ ticker, weightsName, nameOf, replay, benchmark, outcome }: Omit<StressProps, "weights"> & { replay: StressReplay; benchmark: string; outcome: ReplayOutcome | null }) {
  const { settings } = usePortfolio();
  const varOf = useVar99(ticker);
  const notional = settings?.notionalEur ?? 0;
  if (!outcome)
    return (
      <>
        <p className="flex-1 bg-panel p-3 text-sm">Nothing here can be replayed for this crisis: no prices, and no share index to estimate from.</p>
        <Notes replay={replay} />
      </>
    );

  const var99 = varOf(Object.fromEntries(outcome.holdings.map((h) => [h.path.ticker, h.weight])));
  const estimated = outcome.holdings.filter((h) => h.path.kind === "estimated");
  const market = replay.benchmark;
  const rows = [...outcome.holdings]
    .sort((a, b) => a.contribution - b.contribution)
    .map((h) => ({ ticker: h.path.ticker, name: nameOf(h.path.ticker), amount: h.contribution * notional, estimated: h.path.kind === "estimated" }));
  return (
    <>
      <LeftOutNote share={outcome.left_out_share} />
      <div className="grid shrink-0 grow grid-cols-1 gap-px lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <section aria-label={`${replay.name}, day by day`} className="flex flex-col gap-3 bg-panel p-3">
          <Heading means={replay.description}>{replay.name}, day by day</Heading>
          <Figures label="Key figures">
            <Figure label="Worst point" value={pct(outcome.worst_return, 1, true)} sub={outcome.worst_date} tone={tone(outcome.worst_return)} term="worstPoint" />
            <Figure label="Worst day" value={pct(outcome.worst_day_return, 1, true)} sub={outcome.worst_day_date} tone={tone(outcome.worst_day_return)} />
            <Figure label="Worst day / VaR" value={var99 ? `${num(-outcome.worst_day_return / var99, 1)}×` : "—"} sub={`VaR 99% ${pct(var99)}`} term="worstDayVsVar" />
            {market && <Figure label={sentenceCase(benchmarkName(benchmark))} value={pct(endOf(market.growth), 1, true)} sub={market.kind === "estimated" ? "estimated" : "same days"} tone={tone(endOf(market.growth))} />}
          </Figures>
          {market?.stand_in === WITHOUT_DIVIDENDS && (
            <p className="text-xs text-dim">The world index used here leaves out dividends. With them, its loss would be about 1 to 2 points smaller.</p>
          )}
          <div className="min-h-60 flex-1" role="img" aria-label={`Change since the peak: ${ticker ?? "this portfolio"} ${pct(outcome.total_return, 1, true)}`}>
            <ReplayChart replay={replay} outcome={outcome} subject={ticker ? nameOf(ticker) : "This portfolio"} benchmark={sentenceCase(benchmarkName(benchmark))} />
          </div>
          <Basis term="replayBasis">{`bought ${replay.dates[0]}, held to ${replay.dates[replay.dates.length - 1]} · ${weightsName} · ${eurCompact(notional)} notional`}</Basis>
        </section>
        <section className="bg-panel p-3">
          <Heading>Who lost the most</Heading>
          <HoldingBars label="Loss by holding" rows={rows} />
          {estimated.length > 0 && (
            <p className="mt-2 text-xs text-dim">
              * No prices that far back, so estimated from a share index. That is {pct(outcome.estimated_share, 0)} of what is tested here.
            </p>
          )}
        </section>
      </div>
      <section className="mt-px shrink-0 bg-panel">
        <SectionTitle>Every holding</SectionTitle>
        <HoldingsTable outcome={outcome} notional={notional} />
      </section>
      <Notes replay={replay} />
    </>
  );
}

function Notes({ replay }: { replay: StressReplay }) {
  if (replay.issues.length === 0) return null;
  return (
    <section className="mt-px shrink-0 bg-panel">
      <SectionTitle>Data notes</SectionTitle>
      <IssueList issues={replay.issues} />
    </section>
  );
}
