"use client";

import { useMemo, useState } from "react";
import { Figure, Figures, Heading, HoldingBars } from "@/components/figures";
import { PageFrame } from "@/components/PageFrame";
import { PathChart, Sparkline } from "@/components/stress/PathChart";
import { Basis, LeftOutNote, Tile, type StressProps } from "@/components/stress/shared";
import { WithSubject } from "@/components/stress/WithSubject";
import { Load } from "@/components/ui";
import { eurCompact, pct, tone } from "@/lib/format";
import { EARLIEST_STORY, STORIES, type Story } from "@/lib/news";
import { benchmarkName, sentenceCase } from "@/lib/portfolio";
import { storyFrom, type StoryOutcome } from "@/lib/quant/news";
import { longDate } from "@/lib/site/example";
import { useDatasetsSince, usePortfolio } from "@/lib/store";
import type { Dataset } from "@/lib/types";

/** News (NEWS): what the portfolio or one security did during big news stories. */
export function NewsPage() {
  return (
    <PageFrame title="News" means="How this portfolio did during six big news stories.">
      <WithSubject code="NEWS" text="Look at" label="What to look at">
        {(subject) => <Stories {...subject} />}
      </WithSubject>
    </PageFrame>
  );
}

function Stories(subject: StressProps) {
  const datasets = useDatasetsSince(EARLIEST_STORY, subject.ticker);
  return <Load resource={datasets}>{(d) => <Chosen {...subject} datasets={d} />}</Load>;
}

function Chosen({ datasets, ...subject }: StressProps & { datasets: readonly Dataset[] }) {
  const { settings } = usePortfolio();
  const [picked, setPicked] = useState(STORIES[0].id);
  const { weights } = subject;
  const outcomes = useMemo(() => STORIES.map((s) => storyFrom(datasets, s, weights)), [datasets, weights]);
  const notional = settings?.notionalEur ?? 0;
  const world = benchmarkName(datasets[0].benchmark);
  const at = STORIES.findIndex((s) => s.id === picked);
  const all = outcomes.flatMap((o) => (o ? [...o.chart.own, ...(o.chart.market ?? [])] : []));
  const [high, low] = [Math.max(1, ...all), Math.min(1, ...all)];

  return (
    <>
      <div role="group" aria-label="Story" className="grid shrink-0 grid-cols-2 gap-px border-b border-line sm:grid-cols-3 xl:grid-cols-6">
        {STORIES.map((s, i) => {
          const o = outcomes[i];
          return (
            <Tile
              key={s.id}
              name={s.name}
              title={s.text}
              total={o?.period.total_return ?? null}
              notional={notional}
              beside={o?.market ? `${world} ${pct(o.market.total_return, 1, true)}` : undefined}
              selected={i === at}
              onSelect={() => setPicked(s.id)}
            >
              <Sparkline own={o?.chart.own} market={o?.chart.market ?? undefined} high={high} low={low} />
            </Tile>
          );
        })}
      </div>
      <StoryDetail {...subject} story={STORIES[at]} outcome={outcomes[at]} notional={notional} world={world} />
    </>
  );
}

const days = (n: number) => `${n} trading ${n === 1 ? "day" : "days"}`;

function StoryDetail({ ticker, weightsName, nameOf, story, outcome: o, notional, world }: Omit<StressProps, "weights"> & { story: Story; outcome: StoryOutcome | null; notional: number; world: string }) {
  return (
    <>
      {o && <LeftOutNote share={o.period.left_out_share} />}
      <div className="grid shrink-0 grow grid-cols-1 gap-px lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <section aria-label={story.name} className="flex flex-col gap-3 bg-panel p-3">
          <div>
            <h2 className="text-sm font-semibold">{story.name}</h2>
            <p className="max-w-3xl text-sm text-muted">{story.text}</p>
          </div>
          {o ? (
            <Result o={o} notional={notional} world={world} weightsName={weightsName} subject={ticker ? nameOf(ticker) : "This portfolio"} />
          ) : (
            <p className="flex-1 text-sm">No prices are available for these days, so nothing can be shown for this story.</p>
          )}
        </section>
        <div className="flex flex-col gap-px">
          {o && <HoldingResults o={o} notional={notional} nameOf={nameOf} />}
          <KeyDates story={story} o={o} />
        </div>
      </div>
    </>
  );
}

function Result({ o, notional, world, weightsName, subject }: { o: StoryOutcome; notional: number; world: string; weightsName: string; subject: string }) {
  const { period, market } = o;
  const beside = (v: number | undefined) => (v === undefined ? "" : `, ${world} ${pct(v, 1, true)}`);
  const marks = useMemo(() => o.marks.flatMap((m) => (m.shown ? [{ date: m.shown, label: String(m.number) }] : [])), [o]);
  const band = useMemo(() => [o.bought, o.end] as const, [o]);
  return (
    <>
      <Figures label="Key figures">
        <Figure label={o.one_day ? "That day" : "First trading day"} value={pct(o.first_day_return, 1, true)} sub={`${longDate(o.first_day)}${beside(market?.first_day_return)}`} tone={tone(o.first_day_return)} />
        {!o.one_day && (
          <>
            <Figure label="Full period" value={pct(period.total_return, 1, true)} sub={`to ${longDate(o.end)}${beside(market?.total_return)}`} tone={tone(period.total_return)} />
            {period.worst_return < 0 && <Figure label="Lowest in the period" value={pct(period.worst_return, 1, true)} sub={longDate(period.worst_date)} tone={tone(period.worst_return)} term="newsLowest" />}
          </>
        )}
        <Figure
          label={o.gain ? "Gain gone again" : "Back above the start"}
          value={o.turned ? longDate(o.turned) : "Not yet"}
          sub={o.turned_after ? `${days(o.turned_after)} later` : undefined}
          term={o.gain ? "gainGone" : "backAbove"}
        />
      </Figures>
      <div className="min-h-64 flex-1" role="img" aria-label={`Change since ${longDate(o.bought)}: ${subject} ${pct(period.total_return, 1, true)} by ${longDate(o.end)}`}>
        <PathChart dates={o.chart.dates} own={o.chart.own} market={o.chart.market} subject={subject} benchmark={sentenceCase(world)} marks={marks} band={band} />
      </div>
      <Basis term="newsBasis">{`bought ${o.bought}, held to ${o.end} (shaded) · ${weightsName} · ${eurCompact(notional)} notional`}</Basis>
      <p className="text-xs text-dim">
        Other news happened in the same weeks, so this shows what happened during the story, not what it caused. European prices close before US prices, so both can react to the same news on different days.
      </p>
    </>
  );
}

function HoldingResults({ o, notional, nameOf }: { o: StoryOutcome; notional: number; nameOf: (t: string) => string }) {
  const rows = [...o.period.holdings]
    .sort((a, b) => (o.gain ? b.contribution - a.contribution : a.contribution - b.contribution))
    .map((h) => ({ ticker: h.path.ticker, name: nameOf(h.path.ticker), amount: h.contribution * notional, move: h.total_return }));
  return (
    <section className="bg-panel p-3">
      <Heading means="In euros, with each holding’s own move beside it.">{o.gain ? "Who gained the most" : "Who lost the most"}</Heading>
      <HoldingBars label={o.gain ? "Gain by holding" : "Loss by holding"} rows={rows} />
    </section>
  );
}

const WEEKDAY = new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" });

function KeyDates({ story, o }: { story: Story; o: StoryOutcome | null }) {
  return (
    <section className="flex-1 bg-panel p-3">
      <Heading>Key dates</Heading>
      <ol aria-label="Key dates" className="mt-2 flex flex-col gap-2 text-xs">
        {story.dates.map((d, i) => {
          const shown = o?.marks[i].shown;
          return (
            <li key={d.date} className="grid grid-cols-[1rem_minmax(0,1fr)] gap-2">
              <span className="num text-muted">{i + 1}</span>
              <span>
                <span className="font-medium">{longDate(d.date)}.</span> {d.text}.
                {shown && shown !== d.date && (
                  <span className="text-dim">
                    {" "}
                    A {WEEKDAY.format(new Date(d.date))}, so marked on {longDate(shown)}.
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ol>
      <h3 className="mt-4 text-xs font-semibold">Sources</h3>
      <ul aria-label="Sources" className="mt-1 flex flex-col gap-1 text-xs">
        {story.sources.map((s) => (
          <li key={s.url}>
            <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-muted underline underline-offset-2 hover:text-fg">
              {s.label}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
