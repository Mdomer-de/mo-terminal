"use client";

import Link from "next/link";
import { eurCompact, pct } from "@/lib/format";
import { addsRisk, crisis, drivesIt, newsBars, pairBars, QUESTIONS, sectors, shortAnswer, type QuestionId } from "@/lib/site/answers";
import { benchmarkValue, type Facts } from "@/lib/site/facts";
import { ANSWERS_PAGE } from "@/lib/site/pages";
import { Bars, MoneyRiskBars, PartBars } from "./Chart";
import { CrisisPath, FallArea, RecentDays } from "./charts";
import { MissingNumbers } from "./MissingNumbers";
import { useExampleFacts } from "./Terms";

/** The nine questions with a short answer each, for the example portfolio. */
export function Answers() {
  const { facts, retry } = useExampleFacts();
  return (
    <>
      {retry && <MissingNumbers retry={retry} />}
      <div className="questions">
        {QUESTIONS.map((q) => (
          <article key={q.id}>
            <h2>{q.question}</h2>
            <p>{facts ? shortAnswer(q.id, facts) : " "}</p>
            <div className="picture">{facts && <Picture id={q.id} f={facts} />}</div>
            <p className="go">
              <Link href={`${ANSWERS_PAGE}/${q.id}`}>See the full answer</Link>
              <Link href={`/terms/${q.term}`}>How it’s calculated</Link>
            </p>
          </article>
        ))}
      </div>
    </>
  );
}

function Picture({ id, f }: { id: QuestionId; f: Facts }) {
  switch (id) {
    case "growing": {
      const put = f.positions.invested_eur;
      const market = benchmarkValue(f).at(-1) ?? put;
      const own = f.positions.value_eur;
      const most = Math.max(put, market, own);
      return (
        <Bars
          bars={[
            { key: "put", label: "Put in", part: put / most, text: eurCompact(put), tone: "soft" },
            { key: "market", label: "World stocks", part: market / most, text: eurCompact(market), tone: "ink" },
            { key: "own", label: "This portfolio", part: own / most, text: eurCompact(own) },
          ]}
        />
      );
    }
    case "bad-day":
      return <RecentDays f={f} />;
    case "falls":
      return <FallArea f={f} />;
    case "2008": {
      const replay = f.stress?.replays.find((r) => r.id === "gfc-2008");
      const answer = replay && crisis(f, replay);
      return answer ? <CrisisPath own={answer.outcome.path} total={answer.outcome.total_return} market={replay.benchmark?.growth ?? null} marketTotal={answer.market} dates={replay.dates} /> : null;
    }
    case "news": {
      const stories = newsBars(f, 3);
      const most = Math.max(...stories.map((s) => Math.abs(s.value)));
      return <Bars bars={stories.map(({ story, value }) => ({ key: story.id, label: story.short, part: Math.abs(value) / most, text: pct(value, 1, true).replace("-", "−"), tone: value < 0 ? undefined : "soft" }))} />;
    }
    case "together":
      return (
        <ul className="pairs">
          {pairBars(f).map((b) => (
            <li key={b.label}>
              <span>{b.label}</span>
              <span>{b.text}</span>
              <i className={b.value < 0 ? "soft" : undefined} style={{ width: `${Math.max(1, Math.abs(b.value) * 100)}%` }} />
            </li>
          ))}
        </ul>
      );
    case "inside": {
      const parts = sectors(f).slice(0, 3);
      return <Bars bars={parts.map((s) => ({ key: s.name, label: s.name, part: s.weight / parts[0].weight, text: pct(s.weight, 0) }))} />;
    }
    case "adds-risk":
      return <MoneyRiskBars parts={addsRisk(f, false).parts.slice(0, 3)} />;
    case "drives-it": {
      const answer = f.factors && drivesIt(f.factors, f.ds.weights, "risk");
      return answer ? <PartBars parts={answer.parts} /> : null;
    }
  }
}
