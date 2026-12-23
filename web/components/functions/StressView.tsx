"use client";

import { useMemo, useState } from "react";
import { base, CHART, EChart, timeAxis, valueAxis } from "@/components/charts/EChart";
import { IssueList, Kpi, KpiStrip, Load, SectionTitle, Segmented, TickerLink, Tooltip, useDefinition, useHighlightClass } from "@/components/ui";
import { eur, eurCompact, num, pct, tone } from "@/lib/format";
import { daysBetween } from "@/lib/quant/positions";
import { replayOutcome, varAtWeights, type HoldingOutcome, type ReplayOutcome, type Weights } from "@/lib/quant/stress";
import { useDatasetWith, usePortfolio, usePositions, useStress, type Resource } from "@/lib/store";
import type { StressPath, StressReplay } from "@/lib/types";

const VAR_CONFIDENCE = 0.99;

type WeightChoice = "target" | "today";
const WEIGHT_CHOICES = [
  { id: "target", label: "TARGET", title: "The target weights every risk page uses" },
  { id: "today", label: "TODAY'S HOLDINGS", title: "The weights your holdings have drifted to (Portfolio page)" },
] as const;

/** First-day weights of the replay: one ticker, the target weights or today's drifted ones. */
function useReplayWeights(choice: WeightChoice, ticker?: string): Resource<Weights> {
  const { settings } = usePortfolio();
  const positions = usePositions();
  return useMemo<Resource<Weights>>(() => {
    if (ticker) return { status: "ready", data: { [ticker]: 1 } };
    if (choice === "today") {
      if (positions.status !== "ready") return positions;
      return { status: "ready", data: Object.fromEntries(positions.data.positions.positions.map((p) => [p.ticker, p.weight])) };
    }
    if (!settings) return { status: "loading" };
    return { status: "ready", data: Object.fromEntries(settings.holdings.map((h) => [h.ticker.toUpperCase(), h.weight])) };
  }, [choice, ticker, positions, settings]);
}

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

/** Hidden on a phone, so that the ACTUAL / ESTIMATED label always fits. */
const WIDE_ONLY = "hidden @min-[480px]/panel:table-cell";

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
export function StressView({ ticker }: { ticker?: string }) {
  const { settings } = usePortfolio();
  const [choice, setChoice] = useState<WeightChoice>("target");
  const [crisisId, setCrisisId] = useState<string | null>(null);
  const replays = useStress(ticker);
  const weights = useReplayWeights(choice, ticker);
  const dataset = useDatasetWith(ticker);
  const weightsNote = useDefinition("replayWeights");

  /** 1-day VaR of exactly the holdings in the replay, so that the two can be compared. */
  const varOf = (outcome: ReplayOutcome): number | null => {
    if (dataset.status !== "ready" || !settings) return null;
    const replayed = Object.fromEntries(outcome.holdings.map((h) => [h.path.ticker, h.weight]));
    try {
      return varAtWeights(dataset.data, settings.lookbackYears, replayed, VAR_CONFIDENCE);
    } catch {
      return null; // no usable history for this lookback: the ratio shows a dash
    }
  };

  const notional = settings?.notionalEur ?? 0;
  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <SectionTitle
        right={
          ticker ? undefined : (
            <span className="flex items-center gap-2">
              {weightsNote && <Tooltip text={weightsNote}>Weights</Tooltip>}
              <Segmented label="Weights" options={WEIGHT_CHOICES} value={choice} onChange={setChoice} />
            </span>
          )
        }
      >
        Crisis replays{ticker ? ` · ${ticker}` : ""}
      </SectionTitle>
      <Load resource={replays}>
        {(data) => (
          <Load resource={weights}>
            {(w) => {
              const outcomes = data.replays.map((r) => replayOutcome(r, w));
              const at = Math.max(0, data.replays.findIndex((r) => r.id === crisisId));
              const replay = data.replays[at];
              const outcome = outcomes[at];
              const var99 = outcome && varOf(outcome);
              const bench = replay.benchmark;
              const estimated = outcome?.holdings.filter((h) => h.path.kind === "estimated").length ?? 0;
              const basis = ticker ? `${ticker} only` : choice === "today" ? "today's weights" : "target weights";
              return (
                <>
                  <div role="group" aria-label="Crisis" className="grid shrink-0 grid-cols-3 gap-px border-b border-line bg-line">
                    {data.replays.map((r, i) => (
                      <CrisisTile key={r.id} replay={r} outcome={outcomes[i]} notional={notional} selected={i === at} onSelect={() => setCrisisId(r.id)} />
                    ))}
                  </div>
                  {outcome ? (
                    <>
                      <KpiStrip basis={`bought ${replay.dates[0]}, held · ${basis} · ${eurCompact(notional)} notional`} basisTerm="replayBasis">
                        <Kpi label="Return" value={pct(outcome.total_return, 1, true)} className={tone(outcome.total_return)} sub="US peak to low" />
                        <Kpi label="P&L" value={eur(outcome.total_return * notional)} className={tone(outcome.total_return)} sub={`on ${eurCompact(notional)}`} />
                        <Kpi label="Worst point" value={pct(outcome.worst_return, 1, true)} className={tone(outcome.worst_return)} sub={outcome.worst_date} term="worstPoint" />
                        <Kpi label="Worst day" value={pct(outcome.worst_day_return, 1, true)} className={tone(outcome.worst_day_return)} sub={outcome.worst_day_date} />
                        <Kpi label="Worst day / VaR" value={var99 ? `${num(-outcome.worst_day_return / var99, 1)}×` : "—"} sub={`VaR ${pct(var99)}`} term="worstDayVsVar" />
                        <Kpi label="Benchmark" value={pct(bench ? bench.growth[bench.growth.length - 1] - 1 : null, 1, true)} className={tone(bench ? bench.growth[bench.growth.length - 1] - 1 : null)} sub={`${data.benchmark}${bench?.kind === "estimated" ? " · estimated" : ""}`} />
                        <Kpi label="Estimated" value={pct(outcome.estimated_share, 0)} sub={`${estimated} of ${outcome.holdings.length} holdings`} term="estimatedShare" />
                        <Kpi label="Length" value={`${daysBetween(replay.dates[0], replay.dates[replay.dates.length - 1])}d`} sub={`to ${replay.dates[replay.dates.length - 1]}`} />
                      </KpiStrip>
                      {outcome.left_out_share > 0 && (
                        <div role="status" className="border-b border-line bg-raised px-2 py-1 text-fg">
                          {pct(outcome.left_out_share, 1)} of the portfolio has no usable prices here and is left out. The other holdings are scaled up to 100%.
                        </div>
                      )}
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
        )}
      </Load>
    </div>
  );
}
