"use client";

import { useMemo, useState } from "react";
import { base, CHART, EChart, timeAxis, valueAxis } from "@/components/charts/EChart";
import { IssueList, Kpi, KpiStrip, Load, SectionTitle, TickerLink, Tooltip, useDefinition, useHighlightClass } from "@/components/ui";
import { eur, eurCompact, num, pct, tone } from "@/lib/format";
import { daysBetween } from "@/lib/quant/positions";
import { replayOutcome, type HoldingOutcome, type ReplayOutcome } from "@/lib/quant/stress";
import { usePortfolio, useStress } from "@/lib/store";
import type { StressPath, StressReplay } from "@/lib/types";
import { LeftOutNote, useVar99, WIDE_ONLY, type StressProps } from "./shared";

const estimateNote = (p: StressPath) => `No prices in this crisis. Estimated from the ${p.stand_in}, scaled by a beta of ${num(p.beta)}.`;

function CrisisTile({
  replay,
  outcome,
  notional,
  selected,
  onSelect,
}: {
  replay: StressReplay;
  outcome: ReplayOutcome | null;
  notional: number;
  selected: boolean;
  onSelect: () => void;
}) {
  const bench = replay.benchmark?.growth;
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      title={`${replay.name}: ${replay.description}`}
      className={`min-w-0 bg-panel-2 px-2 py-1 text-left hover:bg-raised ${selected ? "shadow-[inset_0_-2px_0_var(--amber)]" : ""}`}
    >
      <span className={`block truncate text-2xs ${selected ? "text-amber" : "text-muted"}`}>{replay.name}</span>
      <span className={`num block truncate text-lg font-medium ${tone(outcome?.total_return)}`}>{pct(outcome?.total_return, 1, true)}</span>
      <span className="num block truncate text-2xs text-fg">{eurCompact(outcome ? outcome.total_return * notional : null)}</span>
      <span className="num block truncate text-2xs text-dim">bench. {pct(bench ? bench[bench.length - 1] - 1 : null, 1, true)}</span>
    </button>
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
    <div className="shrink-0 overflow-x-auto">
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

/** Replays of past crises: what the portfolio, or one security, would have lost from the US
 *  market's peak to its low. */
export function CrisisReplays({ ticker, weights, weightsName }: StressProps) {
  const { settings } = usePortfolio();
  const [crisisId, setCrisisId] = useState<string | null>(null);
  const replays = useStress(ticker);
  const varOf = useVar99(ticker);
  const notional = settings?.notionalEur ?? 0;
  return (
    <Load resource={replays}>
      {(data) => {
        const outcomes = data.replays.map((r) => replayOutcome(r, weights));
        const at = Math.max(0, data.replays.findIndex((r) => r.id === crisisId));
        const replay = data.replays[at];
        const outcome = outcomes[at];
        const var99 = outcome && varOf(Object.fromEntries(outcome.holdings.map((h) => [h.path.ticker, h.weight])));
        const bench = replay.benchmark;
        const estimated = outcome?.holdings.filter((h) => h.path.kind === "estimated").length ?? 0;
        return (
          <>
            <div role="group" aria-label="Crisis" className="grid shrink-0 grid-cols-3 gap-px border-b border-line bg-line">
              {data.replays.map((r, i) => (
                <CrisisTile key={r.id} replay={r} outcome={outcomes[i]} notional={notional} selected={i === at} onSelect={() => setCrisisId(r.id)} />
              ))}
            </div>
            {outcome ? (
              <>
                <KpiStrip basis={`bought ${replay.dates[0]}, held · ${weightsName} · ${eurCompact(notional)} notional`} basisTerm="replayBasis">
                  <Kpi label="Return" value={pct(outcome.total_return, 1, true)} className={tone(outcome.total_return)} sub="US peak to low" />
                  <Kpi label="P&L" value={eur(outcome.total_return * notional)} className={tone(outcome.total_return)} sub={`on ${eurCompact(notional)}`} />
                  <Kpi label="Worst point" value={pct(outcome.worst_return, 1, true)} className={tone(outcome.worst_return)} sub={outcome.worst_date} term="worstPoint" />
                  <Kpi label="Worst day" value={pct(outcome.worst_day_return, 1, true)} className={tone(outcome.worst_day_return)} sub={outcome.worst_day_date} />
                  <Kpi label="Worst day / VaR" value={var99 ? `${num(-outcome.worst_day_return / var99, 1)}×` : "—"} sub={`VaR ${pct(var99)}`} term="worstDayVsVar" />
                  <Kpi label="Benchmark" value={pct(bench ? bench.growth[bench.growth.length - 1] - 1 : null, 1, true)} className={tone(bench ? bench.growth[bench.growth.length - 1] - 1 : null)} sub={`${data.benchmark}${bench?.kind === "estimated" ? " · estimated" : ""}`} />
                  <Kpi label="Estimated" value={pct(outcome.estimated_share, 0)} sub={`${estimated} of ${outcome.holdings.length} holdings`} term="estimatedShare" />
                  <Kpi label="Length" value={`${daysBetween(replay.dates[0], replay.dates[replay.dates.length - 1])}d`} sub={`to ${replay.dates[replay.dates.length - 1]}`} />
                </KpiStrip>
                <LeftOutNote share={outcome.left_out_share} />
                <SectionTitle right={<span className="hidden truncate @min-[760px]/panel:inline">{replay.description}</span>}>Change since the peak, in EUR</SectionTitle>
                <div className="min-h-40 flex-1">
                  <ReplayChart replay={replay} outcome={outcome} subject={ticker ?? "Portfolio"} benchmark={data.benchmark} />
                </div>
                <HoldingsTable outcome={outcome} notional={notional} />
              </>
            ) : (
              <div className="p-3 text-fg">Nothing here can be replayed for this crisis: no prices, and no share index to estimate from.</div>
            )}
            {replay.issues.length > 0 && (
              <div className="shrink-0">
                <SectionTitle>Data notes</SectionTitle>
                <IssueList issues={replay.issues} />
              </div>
            )}
          </>
        );
      }}
    </Load>
  );
}
