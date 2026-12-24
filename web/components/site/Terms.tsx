"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId, useMemo, useState, type ReactNode } from "react";
import { eur } from "@/lib/format";
import { historicalCvar, historicalVar } from "@/lib/quant/risk";
import { exampleFacts, type Facts } from "@/lib/site/facts";
import { findTerms, groupOf, TERM_GROUPS, TERMS, VAR_DEMO, type Term } from "@/lib/site/terms";
import { useSnapshot } from "@/lib/store";
import { Chart } from "./Chart";
import { MissingNumbers } from "./MissingNumbers";
import { SideNav } from "./SideNav";

const at = (topic: string) => `/terms/${topic}`;
const LINKS = [{ href: "/terms", label: "All terms" }, { href: at(VAR_DEMO), label: "Value at Risk, step by step" }, ...TERM_GROUPS.map((g) => ({ href: at(g.id), label: g.title }))];

/** The example portfolio's numbers; null while loading or when they are missing. */
export function useExampleFacts(): { facts: Facts | null; retry: (() => void) | null } {
  const snapshot = useSnapshot();
  const data = snapshot.status === "ready" ? snapshot.data : null;
  const facts = useMemo(() => (data ? exampleFacts(data) : null), [data]);
  return { facts, retry: snapshot.status === "error" ? snapshot.retry : null };
}

/** Heading, search and groups around every page of terms. */
export function TermsShell({ children }: { children: ReactNode }) {
  const topic = usePathname().split("/")[2];
  const [query, setQuery] = useState("");
  const clear = () => setQuery("");
  const searching = query.trim() !== "";
  const found = searching ? findTerms(query) : [];
  const group = topic && topic !== VAR_DEMO ? groupOf(topic)?.id : topic;
  return (
    <>
      <div className="band">
        <div className="wrap">
          <h1>The terminal’s terms, in plain words</h1>
          <div>
            <label htmlFor="find">Find a term</label>
            <input id="find" type="search" placeholder="Try VaR, beta or Sharpe" autoComplete="off" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
        </div>
      </div>
      <div className="split wrap">
        <SideNav label="Groups of terms" links={LINKS} current={searching ? "" : group ? at(group) : "/terms"} onChoose={clear} />
        <div className="content">
          {searching ? (
            <div role="status">
              {found.length ? <TermLinks terms={found} onChoose={clear} /> : <p>No term matches “{query.trim()}”. Try a shorter word, or clear the search to see all {TERMS.length}.</p>}
            </div>
          ) : (
            children
          )}
        </div>
      </div>
    </>
  );
}

function TermLinks({ terms, onChoose }: { terms: readonly Term[]; onChoose?: () => void }) {
  return (
    <ul className="names">
      {terms.map((t) => (
        <li key={t.id}>
          <Link href={at(t.id)} onClick={onChoose}>
            {t.name}
          </Link>
          <span>{t.plain}</span>
        </li>
      ))}
    </ul>
  );
}

/** Every term with its everyday meaning, group by group. */
export function TermIndex() {
  return (
    <div className="index">
      {TERM_GROUPS.map((g) => (
        <section key={g.id}>
          <h2>{g.title}</h2>
          <TermLinks terms={g.terms} />
        </section>
      ))}
    </div>
  );
}

/** One group of terms; the term of the address is open. */
export function TermGroupView({ topic }: { topic: string }) {
  const { facts, retry } = useExampleFacts();
  const group = groupOf(topic);
  const name = useId(); // terms of one group close each other
  if (!group) return null;
  return (
    <section>
      <h2>{group.title}</h2>
      {retry && <MissingNumbers retry={retry} />}
      {group.terms.map((t, i) => (
        <TermEntry key={t.id} term={t} facts={facts} group={name} open={t.id === topic || (topic === group.id && i === 0)} />
      ))}
    </section>
  );
}

function TermEntry({ term, facts, group, open }: { term: Term; facts: Facts | null; group: string; open: boolean }) {
  const example = facts && term.worked(facts);
  return (
    <details className="term" id={term.id} name={group} open={open}>
      <summary>
        <span>
          <b>{term.name}</b>
          {term.plain}
        </span>
        <strong>{example?.value}</strong>
      </summary>
      <div className="entry">
        <div>
          <h3>What it means</h3>
          <p>{term.means}</p>
          {example?.note && <p>{example.note}</p>}
          <h3>Watch out</h3>
          <p>{term.watch}</p>
          <p className="code">
            In the terminal, type <kbd>{term.code}</kbd>
          </p>
        </div>
        {example && (
          <div>
            <h3>How it’s calculated</h3>
            <ol>
              {example.steps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
            {example.formula && <p className="formula">{example.formula}</p>}
            {term.id === "var" && <Link href={at(VAR_DEMO)}>Try it step by step</Link>}
          </div>
        )}
      </div>
    </details>
  );
}

const SURE = { min: 90, max: 99, start: 95 };

/** Value at Risk by hand: all days in a row from worst to best, and a slider that walks in. */
export function VarDemo() {
  const { facts, retry } = useExampleFacts();
  const [sure, setSure] = useState(SURE.start);
  const days = useMemo(() => (facts ? [...facts.returns.portfolio].sort((a, b) => a - b) : null), [facts]);
  const amount = facts?.amount ?? 0;
  const limit = days ? historicalVar(days, sure / 100) : 0;
  const average = days ? historicalCvar(days, sure / 100) : 0;
  return (
    <section className="demo">
      <h2>Value at Risk, step by step</h2>
      <ol className="walk">
        <li>
          <b>1. Look back</b>
          Take every trading day of the last three years and what €1,000,000 gained or lost on it.
        </li>
        <li>
          <b>2. Line them up</b>
          Put the days in order, from the worst to the best.
        </li>
        <li>
          <b>3. Walk in from the worst</b>
          Pass the worst {100 - sure}% of days. The loss where you stop is the Value at Risk.
        </li>
      </ol>
      {retry ? <MissingNumbers retry={retry} /> : <div className="lineup">{days && <LineUp days={days} limit={limit} amount={amount} />}</div>}
      <div className="dial">
        <div>
          <label htmlFor="sure">How sure do you want to be? {sure}%</label>
          <input id="sure" type="range" min={SURE.min} max={SURE.max} value={sure} disabled={!days} onChange={(e) => setSure(Number(e.target.value))} />
        </div>
        <output htmlFor="sure">
          {days && (
            <>
              On {sure} days out of 100 you would lose less than <b>{eur(limit * amount)}</b>. On the days beyond that line, the average loss was <b>{eur(average * amount)}</b>. That second number is called{" "}
              <Link href={at("cvar")}>CVaR</Link>.
            </>
          )}
        </output>
      </div>
    </section>
  );
}

function LineUp({ days, limit, amount }: { days: number[]; limit: number; amount: number }) {
  const tail = days.filter((r) => r <= -limit).length;
  const [lo, hi] = [days[0], days[days.length - 1]];
  return (
    <Chart label={`All ${days.length} daily gains and losses in order from worst to best. The ${tail} worst days lost ${eur(limit * amount)} or more.`}>
      {(W, H) => {
        const step = W / days.length;
        const y = (v: number) => 24 + ((hi - v) / (hi - lo || 1)) * (H - 34);
        const block = (from: number, to: number) => `M${from * step} ${y(0)}${days.slice(from, to).map((r, i) => `V${y(r)}H${(from + i + 1) * step}`).join("")}V${y(0)}Z`;
        const x = tail * step;
        return (
          <>
            <path className="calm" d={block(tail, days.length)} />
            <path className="loss" d={block(0, tail)} />
            <path className="axis" d={`M0 ${y(0)}H${W}`} />
            <path className="axis" d={`M${x} ${y(0) - 34}V${Math.min(H, y(-limit) + 40)}`} />
            <text className="loss strong" x={x + 10} y={y(0) - 18}>
              {tail} worst days
            </text>
            <text className="strong large" x={x + 10} y={Math.min(H - 4, y(-limit) + 38)}>
              VaR {eur(limit * amount)}
            </text>
            <text className="soft" x={W} y={14} textAnchor="end">
              Best day +{eur(hi * amount)}
            </text>
          </>
        );
      }}
    </Chart>
  );
}
