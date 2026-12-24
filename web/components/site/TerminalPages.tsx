"use client";

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { terminalLink } from "@/lib/commands";
import { pct } from "@/lib/format";
import { buildPositions } from "@/lib/quant/positions";
import { sliceLookback } from "@/lib/quant/report";
import {
  addsRisk,
  alike,
  badDay,
  crisis,
  crisisButton,
  crisisQuestion,
  drivesIt,
  falls,
  growing,
  inside,
  period,
  QUESTIONS,
  together,
  togetherWith,
  type Answer,
  type QuestionId,
} from "@/lib/site/answers";
import { EXAMPLE_SCOPE, HINDSIGHT, holdingName, laterStart, longDate } from "@/lib/site/example";
import { marketName, type Facts } from "@/lib/site/facts";
import { DASHBOARD, TERMINAL_PAGE } from "@/lib/site/pages";
import { isDemoPortfolio } from "@/lib/snapshot";
import { useFactors, usePortfolio, usePortfolioDataset, useRiskReport, useSinceLaunch, useSnapshot, useStress, type Resource } from "@/lib/store";
import { Bars, MoneyRiskBars, PartBars } from "./Chart";
import { CrisisPath, DayHistogram, FallArea, GrowthLines } from "./charts";
import { MissingNumbers } from "./MissingNumbers";
import { SideNav } from "./SideNav";

const LINKS = [{ href: TERMINAL_PAGE, label: "Start here" }, ...QUESTIONS.map((q) => ({ href: `${TERMINAL_PAGE}/${q.id}`, label: q.question }))];

const questionOf = (id: QuestionId) => QUESTIONS.find((q) => q.id === id) ?? QUESTIONS[0];

/** The visitor's portfolio (the example unless they loaded their own) with its reports. */
function useFacts(): Resource<Facts> {
  const { settings, loadError, resetToDemo } = usePortfolio();
  const dataset = usePortfolioDataset();
  const report = useRiskReport();
  return useMemo<Resource<Facts>>(() => {
    if (!settings && loadError) return { status: "error", error: loadError, retry: () => void resetToDemo() };
    const failed = [dataset, report].find((r) => r.status === "error");
    if (failed) return failed as Extract<Resource<Facts>, { status: "error" }>;
    if (!settings || dataset.status !== "ready" || report.status !== "ready") return { status: "loading" };
    try {
      return {
        status: "ready",
        data: {
          ds: dataset.data,
          report: report.data,
          positions: buildPositions(dataset.data, settings.investedEur),
          returns: sliceLookback(dataset.data, settings.lookbackYears),
          years: settings.lookbackYears,
          amount: settings.notionalEur,
        },
      };
    } catch (e) {
      return { status: "error", error: e instanceof Error ? e.message : "The numbers could not be calculated.", retry: () => {} };
    }
  }, [settings, loadError, resetToDemo, dataset, report]);
}

/** Null until it is known whose portfolio is shown. */
function useOwnList(): boolean | null {
  const { settings } = usePortfolio();
  const snapshot = useSnapshot();
  if (!settings || snapshot.status === "loading") return null;
  return snapshot.status !== "ready" || !isDemoPortfolio(snapshot.data, settings.holdings, snapshot.data.demo.benchmark);
}

/** Whose numbers these are and from when, then the questions beside the answer. */
export function TerminalShell({ children }: { children: ReactNode }) {
  const own = useOwnList();
  const { settings, resetToDemo } = usePortfolio();
  const dataset = usePortfolioDataset();
  const left = dataset.status === "ready" && settings ? settings.holdings.filter((h) => h.weight > 0 && !dataset.data.tickers.includes(h.ticker.toUpperCase())) : [];
  return (
    <>
      <div className="scope">
        <div className="wrap">
          {own ? (
            <p>
              Analysis of your own list: {settings?.holdings.length} {settings?.holdings.length === 1 ? "holding" : "holdings"}.{" "}
              <button type="button" onClick={() => void resetToDemo()}>
                Back to the example
              </button>
            </p>
          ) : (
            <p>
              Analysis of one example portfolio: {EXAMPLE_SCOPE}. <Link href="/holdings">See all 12 holdings</Link>
            </p>
          )}
          <p>
            {left.length > 0 && `Left out, no usable prices: ${left.map((h) => h.ticker).join(", ")}. `}
            {dataset.status === "ready" && `Prices as of ${longDate(dataset.data.end)}.`}
          </p>
        </div>
      </div>
      <div className="split wrap">
        <SideNav label="Terminal" links={LINKS} />
        <div className="content">{children}</div>
      </div>
    </>
  );
}

/** What each part of the dashboard shows, with a way to read about it first. */
const PANELS: readonly { code: string; name: string; shows: string; read?: QuestionId }[] = [
  { code: "RISK", name: "Overview", shows: "The whole picture on one screen: growth, risk and every holding." },
  { code: "PORT", name: "Portfolio", shows: "What it is worth today, profit and loss, and where the money sits.", read: "inside" },
  { code: "WHIF", name: "What-if", shows: "A lump sum or a monthly savings plan to try out on past prices." },
  { code: "VAR", name: "Bad days", shows: "How bad a day can get, by four methods, and how often the estimate was right.", read: "bad-day" },
  { code: "DD", name: "Falls", shows: "How far it fell from its highs, and how long it took to come back.", read: "falls" },
  { code: "ROLL", name: "Risk over time", shows: "Whether the ride is getting rougher or calmer." },
  { code: "CORR", name: "Moving together", shows: "Which holdings rise and fall together.", read: "together" },
  { code: "STRS", name: "Crises", shows: "2008, COVID and 2022 replayed, or a crash you set yourself.", read: "2008" },
  { code: "FCTR", name: "Risk drivers", shows: "Which holding adds the most risk, and which market forces move it.", read: "adds-risk" },
  { code: "DATA", name: "Prices", shows: "Where every price comes from, and what is missing." },
];

export function TerminalStart() {
  return (
    <div className="start">
      <h1>The terminal, explained</h1>
      <p className="means">
        Start with the questions: each one explains a number in everyday words. Then open the dashboard. It is the full working tool, with all panels on one dark screen.
      </p>
      <Link className="btn" href={DASHBOARD.href}>
        {DASHBOARD.label}
      </Link>
      <h2>What each panel shows</h2>
      <ul className="panels">
        {PANELS.map((p) => (
          <li key={p.code}>
            <Link href={terminalLink({ code: p.code })}>{p.name}</Link>
            <span>{p.shows}</span>
            {p.read ? <Link href={`${TERMINAL_PAGE}/${p.read}`}>Explain it first</Link> : <span />}
            <kbd>{p.code}</kbd>
          </li>
        ))}
      </ul>
      <p className="tip">In the dashboard you can also type the code on the right and press Enter.</p>
    </div>
  );
}

export function QuestionPane({ id }: { id: QuestionId }) {
  const facts = useFacts();
  const own = useOwnList();
  const question = questionOf(id);
  if (facts.status !== "ready")
    return (
      <div className="pane">
        <h1>{question.question}</h1>
        {facts.status === "error" ? (
          <MissingNumbers retry={facts.retry} />
        ) : (
          <p className="means" role="status">
            {own ? "Fetching the prices of your list. The first time can take up to a minute." : "Loading the prices…"}
          </p>
        )}
      </div>
    );
  const f = facts.data;
  switch (id) {
    case "growing":
      return (
        <Pane id={id} answer={growing(f)}>
          <GrowthLines f={f} />
          <LaterStart f={f} />
          <Launch f={f} />
        </Pane>
      );
    case "bad-day":
      return <BadDay f={f} />;
    case "falls":
      return (
        <Pane id={id} answer={falls(f)}>
          <FallArea f={f} />
        </Pane>
      );
    case "2008":
      return <Crisis f={f} />;
    case "together":
      return <Together f={f} />;
    case "adds-risk":
      return <AddsRisk f={f} />;
    case "drives-it":
      return <DrivesIt f={f} />;
    case "inside":
      return (
        <Pane id={id} answer={inside(f)}>
          <Bars
            bars={[...f.positions.positions]
              .sort((a, b) => b.weight - a.weight)
              .map((x, _, all) => ({ key: x.ticker, label: holdingName(f.ds, x.ticker), part: x.weight / all[0].weight, text: `${pct(x.weight, 0)}, was ${pct(x.target_weight, 0)}` }))}
          />
          <LaterStart f={f} />
        </Pane>
      );
  }
}

/** Why the results of an own list start later than the example's. */
function LaterStart({ f }: { f: Facts }) {
  const note = laterStart(f.ds);
  return note && <p className="basis">{note}</p>;
}

/** The example's result since its holdings were fixed, whether or not it is ahead. */
function Launch({ f }: { f: Facts }) {
  const launch = useSinceLaunch(f.ds);
  if (!launch) return null;
  const change = (v: number) => pct(v, 1, true).replace("-", "−");
  return (
    <section className="launch" aria-label="Since launch">
      <h2>Since launch, {longDate(launch.start)}</h2>
      <p>
        This portfolio <b>{change(launch.total_return)}</b>, {marketName(f.ds)} <b>{change(launch.benchmark_return)}</b>.
      </p>
      <p className="soft">{HINDSIGHT}</p>
    </section>
  );
}

function Pane({ id, title, answer, controls, children }: { id: QuestionId; title?: string; answer: Answer; controls?: ReactNode; children?: ReactNode }) {
  const q = questionOf(id);
  return (
    <div className="pane">
      <h1>{title ?? q.question}</h1>
      <p className="big">{answer.big}</p>
      <p className="means">{answer.means}</p>
      {controls}
      {children}
      <div className="learn">
        <p>
          <b>{q.hint[0]}</b>
          {q.hint[1]} {answer.more}
        </p>
        <p>
          <b>What managers call it</b>
          {q.called}.
          <br />
          <Link href={`/terms/${q.term}`}>How it’s calculated</Link>
          <Link href={terminalLink({ code: q.code })}>Open it in the dashboard</Link>
        </p>
      </div>
    </div>
  );
}

function Choice<T extends string | number>({ label, options, value, choose }: { label: string; options: readonly (readonly [T, string])[]; value: T; choose: (v: T) => void }) {
  return (
    <div className="tools" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => choose(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}

function BadDay({ f }: { f: Facts }) {
  const [confidence, setConfidence] = useState<0.95 | 0.99>(0.95);
  return (
    <Pane
      id="bad-day"
      answer={badDay(f, confidence)}
      controls={
        <Choice
          label="How rare a bad day"
          options={[
            [0.95, "1 bad day in 20"],
            [0.99, "1 bad day in 100"],
          ]}
          value={confidence}
          choose={setConfidence}
        />
      }
    >
      <DayHistogram f={f} limit={confidence === 0.95 ? f.report.kpis.var_95 : f.report.kpis.var_99} />
      <p className="basis">Every trading day of the last {period(f.years)}.</p>
    </Pane>
  );
}

function Crisis({ f }: { f: Facts }) {
  const stress = useStress();
  const [chosen, setChosen] = useState<string | null>(null);
  const question = questionOf("2008");
  if (stress.status !== "ready")
    return (
      <div className="pane">
        <h1>{question.question}</h1>
        {stress.status === "error" ? (
          <MissingNumbers retry={stress.retry} />
        ) : (
          <p className="means" role="status">
            Replaying the crises for your list. The first time can take up to a minute.
          </p>
        )}
      </div>
    );
  const { replays } = stress.data;
  const replay = replays.find((r) => r.id === chosen) ?? replays[0];
  const answer = replay && crisis(f, replay);
  const controls = <Choice label="Crisis" options={replays.map((r) => [r.id, crisisButton(r)] as const)} value={replay?.id ?? ""} choose={setChosen} />;
  if (!answer) return <Pane id="2008" title={replay && crisisQuestion(replay)} answer={{ big: "No answer", means: "None of these holdings has prices for that crisis." }} controls={controls} />;
  return (
    <Pane id="2008" title={crisisQuestion(replay)} answer={answer} controls={controls}>
      <CrisisPath answer={answer} market={replay.benchmark?.growth ?? null} dates={replay.dates} />
      {answer.estimated && <p className="basis">{answer.estimated}</p>}
    </Pane>
  );
}

function AddsRisk({ f }: { f: Facts }) {
  const [shares, setShares] = useState<"start" | "today">("start");
  const answer = addsRisk(f, shares === "today");
  return (
    <Pane
      id="adds-risk"
      answer={answer}
      controls={
        <Choice
          label="Which mix"
          options={[
            ["start", "Mix at the start"],
            ["today", "Mix today"],
          ]}
          value={shares}
          choose={setShares}
        />
      }
    >
      <MoneyRiskBars parts={answer.parts} />
      <p className="basis">Every trading day of the last {period(f.years)}.</p>
    </Pane>
  );
}

function DrivesIt({ f }: { f: Facts }) {
  const factors = useFactors();
  const [what, setWhat] = useState<"risk" | "return">("risk");
  if (factors.status !== "ready")
    return (
      <div className="pane">
        <h1>{questionOf("drives-it").question}</h1>
        {factors.status === "error" ? (
          <MissingNumbers retry={factors.retry} />
        ) : (
          <p className="means" role="status">
            Measuring what moves your list. The first time can take up to a minute.
          </p>
        )}
      </div>
    );
  const answer = drivesIt(factors.data, f.ds.weights, what);
  if (!answer) return <Pane id="drives-it" answer={{ big: "No answer", means: "None of these holdings has the year of prices this needs." }} />;
  return (
    <Pane
      id="drives-it"
      answer={answer}
      controls={
        <Choice
          label="What to explain"
          options={[
            ["risk", "The ups and downs"],
            ["return", "The return"],
          ]}
          value={what}
          choose={setWhat}
        />
      }
    >
      <PartBars parts={answer.parts} digits={what === "risk" ? 0 : 1} />
      <p className="basis">{answer.basis}</p>
    </Pane>
  );
}

function Together({ f }: { f: Facts }) {
  const { labels } = f.report.correlation;
  const [chosen, setChosen] = useState<string | null>(null);
  const ticker = chosen && labels.includes(chosen) ? chosen : labels[0];
  return (
    <Pane
      id="together"
      answer={together(f, ticker)}
      controls={
        <div className="tools">
          <label htmlFor="who">Compare</label>
          <select id="who" value={ticker} onChange={(e) => setChosen(e.target.value)}>
            {labels.map((t) => (
              <option key={t} value={t}>
                {holdingName(f.ds, t)}
              </option>
            ))}
          </select>
        </div>
      }
    >
      <Bars bars={togetherWith(f, ticker).map((x) => ({ key: x.ticker, label: x.name, part: Math.abs(x.value), text: alike(x.value), tone: x.value < 0 ? "soft" : undefined }))} />
    </Pane>
  );
}
