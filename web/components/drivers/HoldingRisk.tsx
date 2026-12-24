"use client";

import type { ReactNode } from "react";
import { Heading } from "@/components/figures";
import { Segmented, Tooltip, useDefinition } from "@/components/ui";
import { eur, pct } from "@/lib/format";
import type { Term } from "@/lib/glossary";
import { ADD_STEP, type HoldingContribution, type RiskContributions } from "@/lib/quant/contribution";

/** The ups and downs of all days, or the losses of the worst days only. */
export type Measure = "ordinary" | "worst";
const MEASURES = [
  { id: "ordinary", label: "ORDINARY DAYS", title: "Each holding's part of the portfolio's ups and downs" },
  { id: "worst", label: "THE WORST DAYS", title: "Each holding's part of the loss on the worst days" },
] as const;

export interface DriverRow extends HoldingContribution {
  name: string;
  /** Part of the risk by the chosen measure. */
  share: number;
}

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

function Tile({ title, value, children }: { title: string; value: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={title} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 bg-panel p-3 sm:block">
      <h2 className="col-span-2 text-xs text-muted">{title}</h2>
      <p className="num order-2 text-lg font-medium sm:text-2xl">{value}</p>
      <p className="text-sm">{children}</p>
    </div>
  );
}

/** The three findings to take away. `rows` come largest first. */
export function DriverTiles({ rows }: { rows: readonly DriverRow[] }) {
  const [first] = rows;
  const dense = rows.reduce((a, b) => (b.share / b.weight > a.share / a.weight ? b : a));
  const top = rows.slice(0, 3);
  return (
    <div className="grid shrink-0 grid-cols-1 gap-px sm:grid-cols-3">
      <Tile title="Biggest source of risk" value={pct(first.share, 0)}>
        {first.name}, with {pct(first.weight, 0)} of the money
      </Tile>
      <Tile title="Most risk for its size" value={`${(dense.share / dense.weight).toFixed(1)}×`}>
        {dense.name}: {pct(dense.weight, 0)} of the money, {pct(dense.share, 0)} of the risk
      </Tile>
      <Tile title={rows.length > 3 ? "The three largest together" : "All holdings together"} value={pct(sum(top.map((r) => r.share)), 0)}>
        {top.map((r) => r.name).join(", ")}: {pct(sum(top.map((r) => r.weight)), 0)} of the money
      </Tile>
    </div>
  );
}

/** Money and risk side by side, for every holding on one scale. */
export function ShareBars({ rows, measure, onMeasure, result }: { rows: readonly DriverRow[]; measure: Measure; onMeasure: (m: Measure) => void; result: RiskContributions }) {
  const low = Math.min(0, ...rows.map((r) => r.share));
  const scale = 100 / (Math.max(...rows.flatMap((r) => [r.share, r.weight])) - low);
  const zero = -low * scale;
  const bar = (v: number) => ({ marginLeft: `${zero + Math.min(0, v) * scale}%`, width: `${Math.abs(v) * scale}%` });
  return (
    <section className="bg-panel p-3">
      <Heading means="A holding adds more risk than money if it moves a lot, and together with the rest.">Share of the money and share of the risk</Heading>
      <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-muted">
        <span className="flex items-center gap-2">
          Risk on <Segmented label="Risk on" options={MEASURES} value={measure} onChange={onMeasure} />
        </span>
        <span className="flex items-center gap-4">
          <span className="flex items-center gap-1.5">
            <i aria-hidden className="h-1.5 w-3 bg-dim" />
            Money
          </span>
          <span className="flex items-center gap-1.5">
            <i aria-hidden className="h-2.5 w-3 bg-info" />
            <Defined term={measure === "ordinary" ? "riskShare" : "tailShare"}>Risk</Defined>
          </span>
        </span>
      </div>
      <ul aria-label="Share of the risk by holding" className="mt-2">
        {rows.map((r) => (
          <li
            key={r.ticker}
            title={`${r.ticker}: ${pct(r.weight, 1)} of the money, ${pct(r.share, 1)} of the risk`}
            className="grid min-h-8 grid-cols-[8rem_minmax(0,1fr)_3.5rem] items-center gap-3 text-sm sm:grid-cols-[11rem_minmax(0,1fr)_3.5rem]"
          >
            <span className="truncate">{r.name}</span>
            <span aria-hidden className="grid gap-0.5">
              <i className="h-1.5 min-w-px bg-dim" style={bar(r.weight)} />
              <i className="h-2.5 min-w-px bg-info" style={bar(r.share)} />
            </span>
            <span className="num text-right">
              <span className="sr-only">{pct(r.weight, 1)} of the money, risk </span>
              {pct(r.share, 1)}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-dim">
        {measure === "ordinary"
          ? "Each holding's part of the portfolio's ups and downs. All parts add up to 100%."
          : `Each holding's part of the loss on the ${result.tail_days} worst days, on average ${pct(result.cvar, 2)} a day. All parts add up to 100%.`}
        {low < 0 && " A minus means the holding worked against the others and lowered the risk."}
      </p>
    </section>
  );
}

export function Defined({ term, children }: { term: Term; children: string }) {
  const definition = useDefinition(term);
  return definition ? <Tooltip text={definition}>{children}</Tooltip> : children;
}

const change = (v: number) => (v > 0 ? "+" : "") + eur(v);

/** Every holding's part of the VaR in EUR, and what buying more or selling it would change. */
export function ChangeTable({ rows, result, amount, today }: { rows: readonly DriverRow[]; result: RiskContributions; amount: number; today: boolean }) {
  return (
    <section className="flex min-w-0 flex-col bg-panel p-3">
      <Heading means={`Loss on a bad day (1-day VaR, ${pct(result.confidence, 0)}) for ${eur(amount)}.`}>What a change would do</Heading>
      <div className="mt-2 overflow-x-auto">
        <table className="dtable change" aria-label="VaR per holding">
          <thead>
            <tr>
              <th>Holding</th>
              <th>
                <Defined term="componentVar">Its part</Defined>
                <small>of the VaR</small>
              </th>
              <th>
                <Defined term="marginalVar">{`${eur(ADD_STEP * amount)} more`}</Defined>
                <small>changes VaR by</small>
              </th>
              <th>
                <Defined term="varIfSold">Sell it all</Defined>
                <small>changes VaR by</small>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.ticker} title={r.ticker}>
                <td>{r.name}</td>
                <td>{eur(r.var * amount)}</td>
                <td>{change(r.var_if_added * amount)}</td>
                <td>{change(r.var_if_sold * amount)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td>Total</td>
              <td>{eur(result.var * amount)}</td>
              <td />
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="mt-3 text-xs text-dim">
        {today ? "The parts add up to the parametric VaR at today's weights." : "The parts add up to the parametric VaR in the VAR panel."} Buying more means new money. Selling means turning it into cash.
      </p>
    </section>
  );
}
