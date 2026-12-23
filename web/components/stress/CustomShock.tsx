"use client";

import { useMemo, type ReactNode } from "react";
import { base, CHART, EChart, valueAxis } from "@/components/charts/EChart";
import { IssueList, Kpi, KpiStrip, Load, PanelSkeleton, SectionTitle, TickerLink, Tooltip, useDefinition, useHighlightClass } from "@/components/ui";
import { eur, eurCompact, num, pct, tone } from "@/lib/format";
import type { Term } from "@/lib/glossary";
import { FACTORS, modelCheck, shockOutcome, type HoldingShock, type ModelCheck, type ShockOutcome } from "@/lib/quant/stress";
import { crisisPresets, formOf, parseShock, PRESETS, SHOCK_FIELDS, type ShockForm } from "@/lib/shock";
import { usePortfolio, useSensitivities, useStress } from "@/lib/store";
import type { CrisisMove, Factor, Sensitivity } from "@/lib/types";
import { LeftOutNote, useVar99, WIDE_ONLY, type StressProps } from "./shared";

/** Short names for tiles, columns and the chart, so that they fit on a phone. */
const MARKETS: Record<Factor, string> = { us: "US", europe: "Europe", rates: "Rates", dollar: "Dollar" };

/** Columns that need more than a quarter of a small screen. */
const EXTRA_WIDE_ONLY = "hidden @min-[640px]/panel:table-cell";
/** Largest movers in the chart; the table lists every holding. */
const CHART_HOLDINGS = 12;

const points = (v: number, digits = 1) => `${v > 0 ? "+" : ""}${v.toFixed(digits)} pts`;

function Defined({ term, children }: { term: Term; children: ReactNode }) {
  const definition = useDefinition(term);
  return definition ? <Tooltip text={definition}>{children}</Tooltip> : <>{children}</>;
}

/** The four inputs and the ready-made examples. */
function ShockControls({ form, onForm, crises, problem }: { form: ShockForm; onForm: (f: ShockForm) => void; crises: readonly CrisisMove[]; problem: string | null }) {
  const current = JSON.stringify(form);
  return (
    <div role="group" aria-label="Shock" className="flex shrink-0 flex-col gap-2 border-b border-line p-2">
      <div className="grid grid-cols-2 gap-2 @min-[480px]/panel:grid-cols-4">
        {FACTORS.map((f) => {
          const { label, unit, min, max, hint } = SHOCK_FIELDS[f];
          return (
            <label key={f} className="flex min-w-0 flex-col gap-1" title={`${hint}. From ${min} to ${max} ${unit}.`}>
              <span className="truncate text-2xs text-muted">
                {label} ({unit})
              </span>
              <input
                aria-label={label}
                value={form[f]}
                onChange={(e) => onForm({ ...form, [f]: e.target.value })}
                className="num w-full border border-line bg-bg px-1.5 py-0.5 text-right text-fg outline-none focus:border-amber"
              />
            </label>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-1">
        {[...PRESETS, ...crisisPresets(crises)].map((p) => {
          const filled = formOf(p.shock);
          const on = JSON.stringify(filled) === current;
          return (
            <button
              key={p.id}
              type="button"
              title={p.title}
              aria-pressed={on}
              onClick={() => onForm(filled)}
              className={`border border-line-strong px-1.5 text-2xs ${on ? "bg-raised text-amber" : "text-muted hover:text-fg"}`}
            >
              {p.label}
            </button>
          );
        })}
      </div>
      {problem && (
        <p role="alert" className="text-down">
          {problem}
        </p>
      )}
    </div>
  );
}

function ShockChart({ outcome, notional }: { outcome: ShockOutcome; notional: number }) {
  const holdings = useMemo(
    () => [...outcome.holdings].sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution)).slice(0, CHART_HOLDINGS).sort((a, b) => a.contribution - b.contribution),
    [outcome],
  );
  const option = useMemo(
    () => ({
      ...base,
      grid: { left: 64, right: 16, top: 24, bottom: 20 },
      legend: { ...base.legend, itemHeight: 8, itemWidth: 8, data: FACTORS.map((f) => MARKETS[f]) },
      tooltip: { ...base.tooltip, axisPointer: { type: "shadow" }, valueFormatter: (v: number) => eur(v) },
      xAxis: { ...valueAxis((v: number) => eurCompact(v)), scale: false, splitNumber: 4 },
      yAxis: {
        type: "category",
        inverse: true,
        data: holdings.map((h) => h.link.ticker),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: CHART.fg, fontSize: 11, interval: 0 },
      },
      series: FACTORS.map((f, i) => ({
        name: MARKETS[f],
        type: "bar",
        stack: "shock",
        barMaxWidth: 12,
        itemStyle: { color: CHART.series[i], borderColor: CHART.panel, borderWidth: 1 },
        data: holdings.map((h) => h.by_factor[f] * notional),
      })),
    }),
    [holdings, notional],
  );
  return (
    <div className="shrink-0" style={{ height: 52 + 18 * holdings.length }}>
      <EChart option={option} />
    </div>
  );
}

function linkText(link: Sensitivity, f: Factor): string {
  if (link[f] === 0) return "—";
  return f === "rates" ? pct(Math.expm1(link.rates), 1, true) : num(link[f]);
}

function HoldingRow({ h, notional }: { h: HoldingShock; notional: number }) {
  const { link } = h;
  return (
    <tr className={useHighlightClass(link.ticker)}>
      <td><TickerLink ticker={link.ticker} code="STRS" /></td>
      <td>{pct(h.weight, 1)}</td>
      <td className={tone(h.total_return)}>{pct(h.total_return, 1, true)}</td>
      <td className={`${WIDE_ONLY} ${tone(h.contribution)}`}>{eur(h.contribution * notional)}</td>
      {FACTORS.map((f) => (
        <td key={f} className={EXTRA_WIDE_ONLY}>{linkText(link, f)}</td>
      ))}
      <td className={EXTRA_WIDE_ONLY}>{pct(link.r_squared, 0)}</td>
      <td className="text-muted">
        {link.kind === "measured" ? "MEASURED" : <Tooltip text={`Less than a year of prices, so it reacts like the ${link.stand_in}.`}>ESTIMATED</Tooltip>}
      </td>
    </tr>
  );
}

function HoldingsTable({ outcome, notional }: { outcome: ShockOutcome; notional: number }) {
  const rows = [...outcome.holdings].sort((a, b) => a.contribution - b.contribution);
  return (
    <div className="shrink-0 overflow-x-auto">
      <table className="dtable" aria-label="Result per holding">
        <thead>
          <tr>
            <th>Ticker</th><th>Weight</th><th>Return</th><th className={WIDE_ONLY}>P&L €</th>
            {FACTORS.map((f) => (
              <th key={f} className={EXTRA_WIDE_ONLY}><Defined term="links">{MARKETS[f]}</Defined></th>
            ))}
            <th className={EXTRA_WIDE_ONLY}><Defined term="explained">Explained</Defined></th>
            <th>Basis</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((h) => (
            <HoldingRow key={h.link.ticker} h={h} notional={notional} />
          ))}
        </tbody>
        <tfoot>
          <tr className="font-medium">
            <td>Total</td>
            <td>{pct(1, 1)}</td>
            <td className={tone(outcome.total_return)}>{pct(outcome.total_return, 1, true)}</td>
            <td className={`${WIDE_ONLY} ${tone(outcome.total_return)}`}>{eur(outcome.total_return * notional)}</td>
            {FACTORS.map((f) => (
              <td key={f} className={EXTRA_WIDE_ONLY} />
            ))}
            <td className={EXTRA_WIDE_ONLY} />
            <td />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function CheckTable({ checks }: { checks: ModelCheck[] }) {
  return (
    <div className="shrink-0 overflow-x-auto">
      <table className="dtable" aria-label="Model check">
        <thead>
          <tr>
            <th>Crisis</th>
            {FACTORS.map((f) => (
              <th key={f} className={EXTRA_WIDE_ONLY}>{MARKETS[f]}</th>
            ))}
            <th>Model</th><th>Replay</th><th>Gap</th>
          </tr>
        </thead>
        <tbody>
          {checks.map(({ move, model, actual }) => (
            <tr key={move.id}>
              <td>{move.name}</td>
              {FACTORS.map((f) => (
                <td key={f} className={`${EXTRA_WIDE_ONLY} text-muted`}>{f === "rates" ? points(move.rates) : pct(move[f], 1, true)}</td>
              ))}
              <td className={tone(model)}>{pct(model, 1, true)}</td>
              <td className={tone(actual)}>{pct(actual, 1, true)}</td>
              <td>{model === null || actual === null ? "—" : points((model - actual) * 100)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface CustomShockProps extends StressProps {
  form: ShockForm;
  onForm: (form: ShockForm) => void;
}

/** A sudden market move of the user's own: what it would do to the portfolio or one security. */
export function CustomShock({ ticker, weights, weightsName, form, onForm }: CustomShockProps) {
  const { settings } = usePortfolio();
  const links = useSensitivities(ticker);
  const replays = useStress(ticker);
  const varOf = useVar99(ticker);
  const { shock, problem } = parseShock(form);
  const notional = settings?.notionalEur ?? 0;
  return (
    <Load resource={links}>
      {(data) => {
        const outcome = shock && shockOutcome(data.holdings, shock, weights);
        const var99 = outcome && varOf(Object.fromEntries(outcome.holdings.map((h) => [h.link.ticker, h.weight])));
        const estimated = outcome?.holdings.filter((h) => h.link.kind === "estimated").length ?? 0;
        return (
          <>
            <ShockControls form={form} onForm={onForm} crises={data.crises} problem={problem} />
            {outcome && (
              <>
                <KpiStrip basis={`sudden move · ${weightsName} · links from ${data.start} to ${data.end} · ${eurCompact(notional)} notional`} basisTerm="shockBasis">
                  <Kpi label="Return" value={pct(outcome.total_return, 1, true)} className={tone(outcome.total_return)} sub="all markets" />
                  <Kpi label="P&L" value={eur(outcome.total_return * notional)} className={tone(outcome.total_return)} sub={`on ${eurCompact(notional)}`} />
                  {FACTORS.map((f) => (
                    <Kpi
                      key={f}
                      label={`${MARKETS[f]} effect`}
                      value={pct(outcome.by_factor[f], 1, true)}
                      className={tone(outcome.by_factor[f])}
                      sub={eurCompact(outcome.by_factor[f] * notional)}
                    />
                  ))}
                  <Kpi label="Loss / VaR" value={var99 && outcome.total_return < 0 ? `${num(-outcome.total_return / var99, 1)}×` : "—"} sub={`VaR ${pct(var99)}`} term="shockVsVar" />
                  <Kpi label="Estimated" value={pct(outcome.estimated_share, 0)} sub={`${estimated} of ${outcome.holdings.length} holdings`} term="borrowedShare" />
                </KpiStrip>
                <LeftOutNote share={outcome.left_out_share} />
                <SectionTitle right={outcome.holdings.length > CHART_HOLDINGS ? `the ${CHART_HOLDINGS} largest moves` : undefined}>P&L per holding, split by market, in EUR</SectionTitle>
                <ShockChart outcome={outcome} notional={notional} />
                <HoldingsTable outcome={outcome} notional={notional} />
              </>
            )}
            {shock && !outcome && <div className="p-3 text-fg">Nothing here can be shocked: no holding has enough prices to measure its links.</div>}
            <SectionTitle right={<Defined term="modelCheck">How to read this</Defined>}>Model check: past crises</SectionTitle>
            {replays.status === "ready" ? (
              <CheckTable checks={modelCheck(data, replays.data, weights)} />
            ) : replays.status === "error" ? (
              <div className="px-2 py-1 text-muted">{replays.error}</div>
            ) : (
              <div className="h-24 shrink-0"><PanelSkeleton /></div>
            )}
            {data.issues.length > 0 && (
              <div className="shrink-0">
                <SectionTitle>Data notes</SectionTitle>
                <IssueList issues={data.issues} />
              </div>
            )}
          </>
        );
      }}
    </Load>
  );
}
