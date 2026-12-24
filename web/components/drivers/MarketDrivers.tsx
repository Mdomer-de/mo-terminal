"use client";

import { useEffect, useMemo, useRef } from "react";
import { Heading } from "@/components/figures";
import { SubjectPicker, useNames, useTickerParam } from "@/components/subject";
import { ErrorBox, IssueList, Load, SectionTitle } from "@/components/ui";
import { useWeights, type WeightChoice } from "@/components/weights";
import { pct } from "@/lib/format";
import type { Term } from "@/lib/glossary";
import { info } from "@/lib/portfolio";
import { splitByDriver, type DriverSplit } from "@/lib/quant/drivers";
import type { Weights } from "@/lib/quant/report";
import { useDatasetWith, useFactors, useIsExample } from "@/lib/store";
import type { Driver, FactorModel, Region } from "@/lib/types";
import { Defined } from "./HoldingRisk";
import { Part } from "./Part";

/** Plain name first, then what it means with its academic code. */
const FORCES: Record<Driver, { name: string; short: string; means: string }> = {
  market: { name: "The market", short: "Market", means: "Shares as a whole" },
  value: { name: "Value or growth", short: "Value", means: "Cheap against expensive firms (HML)" },
  size: { name: "Company size", short: "Size", means: "Small against large firms (SMB)" },
  profitability: { name: "Profitability", short: "Profit", means: "High against low profits (RMW)" },
  investment: { name: "Investment", short: "Invest.", means: "Cautious against fast growth (CMA)" },
  momentum: { name: "Momentum", short: "Mom.", means: "Recent winners against losers (MOM)" },
  rates: { name: "Interest rates", short: "Rates", means: "US 10-year government bond yield" },
  dollar: { name: "The dollar", short: "Dollar", means: "Against the euro" },
};
const ORDER: readonly Driver[] = ["market", "value", "size", "profitability", "investment", "momentum", "rates", "dollar"];
/** Shown one by one in the return split; the other three are usually tiny. */
const RETURN_ROWS: readonly Driver[] = ["market", "dollar", "value", "size", "momentum"];
const OTHERS = ORDER.filter((d) => !RETURN_ROWS.includes(d));
const REGIONS: Record<Region, string> = { us: "US", europe: "Europe", world: "World" };
/** A link with a smaller t-statistic could just as well be zero. */
const CLEAR_T = 2;

/** A percentage that never reads "-0.0%". */
const share = (v: number, signed = false) => pct(v, 1, signed).replace(/^[+-](0\.0%)$/, "$1");
const amount = (v: number) => v.toFixed(2).replace(/^-(0\.00)$/, "$1");

/** Second half of the page: the common forces behind the portfolio or one security. */
export function MarketDrivers({ choice }: { choice: WeightChoice }) {
  const ticker = useTickerParam();
  const factors = useFactors(ticker);
  const weights = useWeights(choice, ticker);
  const nameOf = useNames(ticker);
  const section = useRef<HTMLElement>(null);
  const arrived = useRef(ticker); // FCTR SAP.DE asks for this half of the page
  const ready = factors.status !== "loading" && weights.status !== "loading";
  useEffect(() => {
    if (ready && arrived.current) section.current?.scrollIntoView({ block: "start" });
    if (ready) arrived.current = undefined;
  }, [ready]);
  return (
    <section ref={section} aria-label="What drives it?" data-testid="market-drivers" className="flex shrink-0 flex-col gap-px pt-px">
      <Part title="What drives it?" means="Every share follows a few common forces. What is left comes from the companies themselves.">
        <SubjectPicker code="FCTR" text="Look at" label="What to look at" ticker={ticker} nameOf={nameOf} />
      </Part>
      <div className="min-h-64">
        <Load resource={factors}>{(model) => <Load resource={weights}>{(w) => <Forces model={model} weights={w} ticker={ticker} nameOf={nameOf} />}</Load>}</Load>
      </div>
    </section>
  );
}

function Forces({ model, weights, ticker, nameOf }: { model: FactorModel; weights: Weights; ticker?: string; nameOf: (t: string) => string }) {
  const split = useMemo(() => splitByDriver(model, weights), [model, weights]);
  const held = model.holdings.filter((h) => (weights[h.ticker] ?? 0) > 0);
  const issues = model.issues.filter((i) => i.ticker in weights);
  if (!split) return <ErrorBox message={issues[0] ? `${issues[0].ticker}: ${issues[0].message}.` : "These prices do not move enough to measure what drives them."} />;
  return (
    <div className="flex flex-col gap-px">
      <div className="grid grid-cols-1 gap-px lg:grid-cols-2">
        <RiskSplit split={split} model={model} ticker={ticker} nameOf={nameOf} />
        <ReturnSplit split={split} />
      </div>
      <LinksTable model={{ ...model, holdings: held }} nameOf={nameOf} />
      {issues.length > 0 && (
        <section className="bg-panel">
          <SectionTitle>Data notes</SectionTitle>
          <IssueList issues={issues} />
        </section>
      )}
    </div>
  );
}

interface Row {
  key: string;
  name: string;
  means: string;
  value: number;
  term: Term;
  total?: boolean;
}

/** Bars from a shared zero line, to the left when negative. `good` colours gains and losses. */
function Bars({ label, rows, good = false }: { label: string; rows: readonly Row[]; good?: boolean }) {
  const low = Math.min(0, ...rows.map((r) => r.value));
  const scale = 100 / (Math.max(...rows.map((r) => r.value), 0) - low || 1);
  const zero = -low * scale;
  return (
    <ul aria-label={label} className="mt-3">
      {rows.map((r) => (
        <li
          key={r.key}
          className={`grid min-h-9 grid-cols-[9rem_minmax(0,1fr)_3.75rem] items-center gap-3 py-0.5 text-sm sm:grid-cols-[15.5rem_minmax(0,1fr)_3.75rem] ${r.total ? "mt-1 border-t border-line-strong pt-1 font-semibold" : ""}`}
        >
          <span>
            <Defined term={r.term}>{r.name}</Defined>
            {r.means && <span className="block text-xs leading-tight font-normal text-dim">{r.means}</span>}
          </span>
          <span aria-hidden className="relative h-3.5">
            <i className="absolute -inset-y-2.5 w-px bg-line-strong" style={{ left: `${zero}%` }} />
            <i
              className={`absolute h-full min-w-0.5 ${good ? (r.value < 0 ? "bg-down" : "bg-up") : "bg-info"}`}
              style={{ left: `${zero + Math.min(0, r.value) * scale}%`, width: `${Math.abs(r.value) * scale}%` }}
            />
          </span>
          <span className="num text-right">{share(r.value, good)}</span>
        </li>
      ))}
    </ul>
  );
}

function RiskSplit({ split, model, ticker, nameOf }: { split: DriverSplit; model: FactorModel; ticker?: string; nameOf: (t: string) => string }) {
  const dataset = useDatasetWith(ticker);
  const kind = ticker && dataset.status === "ready" ? info(dataset.data.securities, ticker).asset_class : "";
  const own = !ticker ? "Single companies" : kind === "Equity" ? "The company itself" : kind.includes("ETF") ? "The fund itself" : "The security itself";
  const forces = ORDER.map<Row>((d) => ({ key: d, name: FORCES[d].name, means: FORCES[d].means, value: split.risk[d], term: "driverShare" }));
  return (
    <section className="bg-panel p-3">
      <Heading
        means={`${pct(1 - split.own_risk, 0)} of ${ticker ? `the ups and downs of ${nameOf(ticker)}` : "the ups and downs"} come from common forces, ${pct(split.own_risk, 0)} from ${own.toLowerCase()}.`}
      >
        Where the risk comes from
      </Heading>
      <Bars label="Share of the risk by force" rows={[...forces, { key: "own", name: own, means: "What no common force explains", value: split.own_risk, term: "ownRisk" }]} />
      <p className="mt-3 text-xs text-dim" data-testid="drivers-basis">
        Measured on {model.weeks} weeks from {model.start} to {model.end}, the latest published factor data, whatever the lookback above.
        {ORDER.some((d) => split.risk[d] < -0.0005) && " A minus means the force worked against the others and lowered the risk."}
      </p>
    </section>
  );
}

function ReturnSplit({ split }: { split: DriverSplit }) {
  const example = useIsExample();
  const low = split.unexplained - split.margin;
  const high = split.unexplained + split.margin;
  const rows: Row[] = [
    { key: "cash", name: "Interest on cash", means: "What you would get without risk (€STR)", value: split.cash, term: "driverReturn" },
    ...RETURN_ROWS.map<Row>((d) => ({ key: d, name: FORCES[d].name, means: FORCES[d].means, value: split.returns[d], term: "driverReturn" })),
    { key: "others", name: "The other three forces", means: "Profitability, investment, interest rates", value: OTHERS.reduce((sum, d) => sum + split.returns[d], 0), term: "driverReturn" },
    { key: "unexplained", name: "Not explained", means: "Luck, hindsight or skill", value: split.unexplained, term: "unexplained" },
    { key: "total", name: "Return per year", means: "", value: split.total_return, term: "driverReturn", total: true },
  ];
  return (
    <section className="bg-panel p-3">
      <Heading means="Average per year over the same weeks. It describes the past, it does not predict.">Where the return came from</Heading>
      <Bars label="Return by force" rows={rows} good />
      <div role="note" className="mt-3 border-l-2 border-amber bg-raised px-3 py-2 text-sm">
        <strong className="block font-semibold">This is not a measure of skill.</strong>
        {example ? "The example's shares were picked knowing they had done well." : "A list put together today mostly holds what has already done well."} The unexplained part is also uncertain: anywhere from{" "}
        {share(low, true)} to {share(high, true)} a year{low < 0 && high > 0 ? ", so it could be nothing at all" : ""}.
      </div>
    </section>
  );
}

function LinksTable({ model, nameOf }: { model: FactorModel; nameOf: (t: string) => string }) {
  return (
    <section className="min-w-0 bg-panel p-3">
      <Heading means="1.00 means it moves one to one. For interest rates: percent per one point more. Grey numbers are too uncertain to rely on.">How strongly each holding follows each force</Heading>
      <div className="relative mt-2 overflow-x-auto">
        <table className="dtable change links" aria-label="Links to each force">
          <thead>
            <tr>
              <th>Holding</th>
              {ORDER.map((d) => (
                <th key={d} title={`${FORCES[d].name}: ${FORCES[d].means}`}>
                  <Defined term="driverLink">{FORCES[d].short}</Defined>
                </th>
              ))}
              <th>
                <Defined term="driversExplain">Explained</Defined>
              </th>
              <th>
                <Defined term="homeRegion">Region</Defined>
              </th>
            </tr>
          </thead>
          <tbody>
            {model.holdings.map((h) => (
              <tr key={h.ticker} title={h.ticker}>
                <td>{nameOf(h.ticker)}</td>
                {ORDER.map((d) => {
                  const k = model.drivers.indexOf(d);
                  const clear = Math.abs(h.t_stats[k]) >= CLEAR_T;
                  return (
                    <td key={d} className={clear ? "" : "text-dim"} title={clear ? undefined : "Too uncertain to rely on"}>
                      {amount(h.links[k] * (d === "rates" ? 100 : 1))}
                      {!clear && <span className="sr-only"> (uncertain)</span>}
                    </td>
                  );
                })}
                <td>{pct(h.r_squared, 0)}</td>
                <td>{REGIONS[h.region]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-dim">
        The market and the five styles: Fama-French five factors and momentum (Kenneth R. French Data Library), taken from each holding&apos;s home region. US shares are measured in dollars, so the exchange rate shows up
        under the dollar.
      </p>
    </section>
  );
}
