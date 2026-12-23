"use client";

import { useMemo, type ReactNode } from "react";
import { base, CHART, EChart, valueAxis } from "@/components/charts/EChart";
import { Figure, Figures, Heading, HoldingBars } from "@/components/figures";
import { IssueList, Load, PanelSkeleton, SectionTitle, TickerLink, Tooltip, useDefinition, useHighlightClass } from "@/components/ui";
import { eur, eurCompact, num, pct, tone } from "@/lib/format";
import type { Term } from "@/lib/glossary";
import { FACTORS, modelCheck, shockOutcome, type HoldingShock, type ModelCheck, type ShockOutcome } from "@/lib/quant/stress";
import { crisisPresets, formOf, parseShock, PRESETS, SHOCK_FIELDS, type ShockForm } from "@/lib/shock";
import { usePortfolio, useSensitivities, useStress } from "@/lib/store";
import type { CrisisMove, Factor, Sensitivity } from "@/lib/types";
import { Basis, LeftOutNote, useVar99, WIDE_ONLY, type StressProps } from "./shared";

/** Short names for tiles, columns and the chart, so that they fit on a phone. */
const MARKETS: Record<Factor, string> = { us: "US", europe: "Europe", rates: "Rates", dollar: "Dollar" };

/** The same markets inside a sentence. */
const SOURCES: Record<Factor, string> = { us: "US shares", europe: "European shares", rates: "interest rates", dollar: "the dollar" };

/** Columns that a phone has no room for. */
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
    <div role="group" aria-label="Shock" className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3 @min-[640px]/panel:grid-cols-4">
        {FACTORS.map((f) => {
          const { label, unit, min, max, hint } = SHOCK_FIELDS[f];
          return (
            <label key={f} className="flex min-w-0 flex-col gap-1" title={`${hint}. From ${min} to ${max} ${unit}.`}>
              <span className="truncate text-xs text-muted">
                {label} ({unit})
              </span>
              <input
                aria-label={label}
                value={form[f]}
                onChange={(e) => onForm({ ...form, [f]: e.target.value })}
                className="num h-10 w-full border border-line-strong bg-bg px-2 text-right text-base text-fg outline-none focus:border-amber"
              />
            </label>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-2">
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
              className={`min-h-9 border px-3 text-xs ${on ? "border-amber text-amber" : "border-line-strong text-fg hover:border-muted"}`}
            >
              {p.label}
            </button>
          );
        })}
      </div>
      {problem && (
        <p role="alert" className="text-sm text-down">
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
    <div style={{ height: 52 + 18 * holdings.length }}>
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
    <div className="overflow-x-auto">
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
    <div className="overflow-x-auto">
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
export function CustomShock({ ticker, weights, weightsName, nameOf, form, onForm }: CustomShockProps) {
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
        const loss = outcome && outcome.total_return < 0;
        const rows = [...(outcome?.holdings ?? [])]
          .sort((a, b) => a.contribution - b.contribution)
          .map((h) => ({ ticker: h.link.ticker, name: nameOf(h.link.ticker), amount: h.contribution * notional, estimated: h.link.kind === "estimated" }));
        return (
          <>
            {outcome && <LeftOutNote share={outcome.left_out_share} />}
            <div className="grid shrink-0 grow grid-cols-1 gap-px lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
              <section aria-label="Your own crash" className="flex flex-col gap-4 bg-panel p-3">
                <Heading means="What would happen if these markets moved at once?">Your own crash</Heading>
                <ShockControls form={form} onForm={onForm} crises={data.crises} problem={problem} />
                {outcome && (
                  <>
                    <Figures label="Where the result comes from">
                      {FACTORS.map((f) => (
                        <Figure key={f} label={`From ${SOURCES[f]}`} value={eur(outcome.by_factor[f] * notional)} sub={pct(outcome.by_factor[f], 1, true)} tone={tone(Math.round(outcome.by_factor[f] * notional))} />
                      ))}
                      <Figure label="In total" value={eur(outcome.total_return * notional)} sub={pct(outcome.total_return, 1, true)} tone={tone(outcome.total_return)} />
                      <Figure label="Loss / VaR" value={var99 && loss ? `${num(-outcome.total_return / var99, 1)}×` : "—"} sub={`VaR 99% ${pct(var99)}`} term="shockVsVar" />
                    </Figures>
                    <div>
                      <h3 className="text-xs font-medium">Each holding, split by market</h3>
                      <ShockChart outcome={outcome} notional={notional} />
                    </div>
                    <Basis term="shockBasis">{`sudden move · ${weightsName} · links from ${data.start} to ${data.end} · ${eurCompact(notional)} notional`}</Basis>
                  </>
                )}
                {shock && !outcome && <p className="text-sm">Nothing here can be shocked: no holding has enough prices to measure its links.</p>}
              </section>
              <section className="@container/panel flex flex-col gap-5 bg-panel p-3">
                {outcome && (
                  <div>
                    <Heading>{loss ? "Who loses the most" : "Result by holding"}</Heading>
                    <HoldingBars label="Result by holding" rows={rows} />
                    {outcome.estimated_share > 0 && (
                      <p className="mt-2 text-xs text-dim">
                        * Too few prices, so it reacts like its home share index. That is {pct(outcome.estimated_share, 0)} of what is tested here.
                      </p>
                    )}
                  </div>
                )}
                <div>
                  <h2 className="text-sm font-semibold"><Defined term="modelCheck">Would it have got past crises right?</Defined></h2>
                  {replays.status === "ready" ? (
                    <CheckTable checks={modelCheck(data, replays.data, weights)} />
                  ) : replays.status === "error" ? (
                    <p className="mt-2 text-muted">{replays.error}</p>
                  ) : (
                    <div className="h-24"><PanelSkeleton /></div>
                  )}
                </div>
              </section>
            </div>
            {outcome && (
              <section className="mt-px shrink-0 bg-panel">
                <SectionTitle>Every holding</SectionTitle>
                <HoldingsTable outcome={outcome} notional={notional} />
              </section>
            )}
            {data.issues.length > 0 && (
              <section className="mt-px shrink-0 bg-panel">
                <SectionTitle>Data notes</SectionTitle>
                <IssueList issues={data.issues} />
              </section>
            )}
          </>
        );
      }}
    </Load>
  );
}
