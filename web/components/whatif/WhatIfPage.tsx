"use client";

import { useMemo, useState } from "react";
import { base, CHART, EChart, timeAxis, valueAxis, type ChartSize } from "@/components/charts/EChart";
import { Figure, Figures, Heading, HoldingBars } from "@/components/figures";
import { PageFrame } from "@/components/PageFrame";
import { ErrorBox, IssueList, Load, PanelSkeleton, SectionTitle } from "@/components/ui";
import { eur, pct, tone } from "@/lib/format";
import { axisEur, benchmarkName, earliestStart, info, parseAmount, sentenceCase, validateWhatIf, type WhatIfForm } from "@/lib/portfolio";
import { inceptionOf } from "@/lib/quant/positions";
import type { Plan } from "@/lib/quant/whatif";
import { laterStart } from "@/lib/site/example";
import { usePortfolioDataset, useWhatIf } from "@/lib/store";
import type { Dataset, WhatIf } from "@/lib/types";

const EXAMPLES = [
  { label: "Both", title: "€10,000 at the start and €500 every month", lumpSum: "10000", monthly: "500" },
  { label: "Monthly only", title: "€500 every month", lumpSum: "0", monthly: "500" },
  { label: "All at once", title: "€40,000 on the first day", lumpSum: "40000", monthly: "0" },
  { label: "Start small", title: "€1,000 at the start and €100 every month", lumpSum: "1000", monthly: "100" },
] as const;

const field = "num h-10 w-full border border-line-strong bg-bg px-2 text-base text-fg outline-none focus:border-amber";

/** What-if (WHIF): a lump sum, a monthly savings plan (Sparplan) or both into the portfolio over
 *  a past period, against the same payments into the benchmark. */
export function WhatIfPage() {
  const dataset = usePortfolioDataset();
  return (
    <PageFrame title="What-if" means="Change how you invest: a sum at the start, a monthly savings plan, or both.">
      <Load resource={dataset}>{(ds) => <WhatIfPlan ds={ds} />}</Load>
    </PageFrame>
  );
}

function WhatIfPlan({ ds }: { ds: Dataset }) {
  const latest = ds.dates[ds.dates.length - 1];
  // Dates left alone follow the data when live prices replace the saved ones.
  const [dates, setDates] = useState<{ start?: string; end?: string }>({});
  const [amounts, setAmounts] = useState<Pick<WhatIfForm, "lumpSum" | "monthly">>({ lumpSum: EXAMPLES[0].lumpSum, monthly: EXAMPLES[0].monthly });
  const usual = [inceptionOf(ds), earliestStart(latest)].sort()[1];
  const start = dates.start ?? usual;
  const later = start === usual ? laterStart(ds) : null;
  const end = dates.end ?? latest;
  const { lumpSum, monthly } = amounts;
  const problem = validateWhatIf({ start, end, lumpSum, monthly }, latest);
  const plan = useMemo<Plan | null>(
    () => (problem ? null : { start, end, lump_sum_eur: parseAmount(lumpSum), monthly_eur: parseAmount(monthly) }),
    [problem, start, end, lumpSum, monthly],
  );
  const result = useWhatIf(plan);

  return (
    <div className="grid flex-1 grid-cols-1 gap-px lg:grid-cols-[17rem_minmax(0,1fr)]">
      <form onSubmit={(e) => e.preventDefault()} noValidate aria-label="Savings plan" className="bg-panel p-3">
        <Heading>Your plan</Heading>
        <div className="mt-3 grid grid-cols-2 gap-3 text-xs text-muted sm:grid-cols-4 lg:grid-cols-1">
          <label className="grid gap-1">
            Start
            <input type="date" className={field} min={earliestStart(latest)} max={latest} value={start} onChange={(e) => setDates((d) => ({ ...d, start: e.target.value }))} />
          </label>
          <label className="grid gap-1">
            End
            <input type="date" className={field} min={earliestStart(latest)} max={latest} value={end} onChange={(e) => setDates((d) => ({ ...d, end: e.target.value }))} />
          </label>
          <label className="grid gap-1">
            At the start (€)
            <input className={`${field} text-right`} inputMode="decimal" autoComplete="off" value={lumpSum} onChange={(e) => setAmounts((a) => ({ ...a, lumpSum: e.target.value }))} />
          </label>
          <label className="grid gap-1">
            Every month (€)
            <input className={`${field} text-right`} inputMode="decimal" autoComplete="off" value={monthly} onChange={(e) => setAmounts((a) => ({ ...a, monthly: e.target.value }))} />
          </label>
        </div>
        {later && <p className="mt-3 text-xs text-muted">{later}</p>}
        {problem && (
          <p role="alert" className="mt-3 text-sm text-down">
            {problem}
          </p>
        )}
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Examples">
          {EXAMPLES.map((x) => {
            const on = x.lumpSum === lumpSum && x.monthly === monthly;
            return (
              <button
                key={x.label}
                type="button"
                title={x.title}
                aria-pressed={on}
                onClick={() => setAmounts({ lumpSum: x.lumpSum, monthly: x.monthly })}
                className={`min-h-9 border px-3 text-xs ${on ? "border-amber text-amber" : "border-line-strong text-fg hover:border-muted"}`}
              >
                {x.label}
              </button>
            );
          })}
        </div>
        <p className="mt-4 max-w-prose text-xs text-dim">
          Buys the holdings at their target weights: the first sum at the first close, the monthly amount at the close of each month&apos;s first trading day.
          Never sells or rebalances. No costs or taxes. It shows the past, not what comes next.
        </p>
      </form>
      <div className="flex min-w-0 flex-col">
        {!result ? (
          <p className="flex-1 bg-panel p-3 text-sm text-muted">Correct the plan to see its result.</p>
        ) : result.status === "loading" ? (
          <div className="min-h-96 flex-1 bg-panel">
            <PanelSkeleton />
          </div>
        ) : result.status === "error" ? (
          <div className="flex-1 bg-panel">
            <ErrorBox message={result.error} retry={result.retry} />
          </div>
        ) : (
          <WhatIfResult r={result.data} ds={ds} />
        )}
      </div>
    </div>
  );
}

function WhatIfResult({ r, ds }: { r: WhatIf; ds: Dataset }) {
  const p = r.portfolio;
  const b = r.benchmark_outcome;
  const market = benchmarkName(r.benchmark);
  const ahead = p.final_value_eur - b.final_value_eur;
  const notable = r.issues.filter((i) => i.severity !== "info"); // bridged holidays are routine
  const plan = [r.lump_sum_eur > 0 && `${eur(r.lump_sum_eur)} at the start`, r.monthly_eur > 0 && `${eur(r.monthly_eur)} × ${r.instalments} months`].filter(Boolean).join(" + ");
  const returnTerm = r.monthly_eur === 0 ? "cagr" : "xirr";

  const chart = useMemo(() => {
    const line = (name: string, data: number[], color: string, lineStyle: object, extra: object = {}) => ({
      name,
      type: "line",
      data,
      showSymbol: false,
      lineStyle: { color, ...lineStyle },
      itemStyle: { color },
      endLabel: { show: true, formatter: "{a}", color, fontSize: 12, distance: 6 },
      labelLayout: { moveOverlap: "shiftY" },
      ...extra,
    });
    return ({ width }: ChartSize) => ({
      ...base,
      grid: { ...base.grid, left: width < 500 ? 44 : 56, right: 112, top: 12 }, // room for the names at the line ends
      legend: { show: false },
      tooltip: { ...base.tooltip, valueFormatter: (v: number) => eur(v) },
      xAxis: timeAxis(r.dates),
      yAxis: { ...valueAxis(axisEur), scale: false }, // from €0: paid in and value compare by height
      series: [
        line("This portfolio", p.values, CHART.ink, { width: 2 }),
        line(sentenceCase(market), b.values, CHART.benchmark, { width: 1.5, type: "dashed" }),
        line("Paid in", r.contributed, CHART.series[0], { width: 1.5 }, { step: "end" }),
      ],
    });
  }, [r, p, b, market]);

  const rows = useMemo(
    () => [...r.contributions].sort((x, y) => y.profit_eur - x.profit_eur).map((c) => ({ ticker: c.ticker, name: info(ds.securities, c.ticker).name, amount: c.profit_eur })),
    [r, ds],
  );

  return (
    <div className="flex flex-1 flex-col gap-px" data-testid="whatif-result">
      <div className="bg-panel p-3">
        <Figures label="Result" large>
          <Figure large label="Paid in" value={eur(r.contributed_eur)} />
          <Figure large label={r.end === ds.dates[ds.dates.length - 1] ? "Worth today" : "Worth at the end"} value={eur(p.final_value_eur)} />
          <Figure large label="Profit" value={`${p.profit_eur > 0 ? "+" : ""}${eur(p.profit_eur)}`} tone={tone(p.profit_eur)} />
          <Figure large label="Return per year" value={pct(p.money_weighted_return, 1, true)} term={returnTerm} />
          <Figure large label={`Same plan in ${market}`} value={eur(b.final_value_eur)} sub={`${pct(b.money_weighted_return, 1, true)} per year`} />
        </Figures>
      </div>
      <div className="grid flex-1 grid-cols-1 gap-px xl:grid-cols-[minmax(0,1fr)_24rem]">
        <section className="flex flex-col bg-panel p-3">
          <Heading means={`${r.start} to ${r.end}, ${plan}`}>
            {Math.abs(ahead) < 1 ? `The same as ${market}` : `${eur(Math.abs(ahead))} ${ahead > 0 ? "more" : "less"} than the same plan in ${market}`}
          </Heading>
          <div
            className="mt-2 min-h-72 flex-1"
            role="img"
            aria-label={`Value over time. At the end: this portfolio ${eur(p.final_value_eur)}, ${market} ${eur(b.final_value_eur)}, paid in ${eur(r.contributed_eur)}`}
          >
            <EChart option={chart} />
          </div>
        </section>
        <section className="flex flex-col gap-5 bg-panel p-3">
          <div>
            <Heading>Profit by holding</Heading>
            <HoldingBars label="Profit by holding" rows={rows} />
          </div>
          <div>
            <Heading>How rough was the ride?</Heading>
            <div className="mt-2">
              <Figures label="Risk of the plan">
                <Figure label="Deepest fall" value={pct(p.max_drawdown, 1)} tone={tone(p.max_drawdown)} term="maxDrawdown" />
                <Figure label="Worst month" value={pct(p.worst_month, 1, true)} sub={p.worst_month_label} tone={tone(p.worst_month)} term="worstMonth" />
                <Figure label="Time-weighted return" value={pct(p.time_weighted_return, 1, true)} sub="per year" term="twr" />
              </Figures>
            </div>
          </div>
        </section>
      </div>
      {notable.length > 0 && (
        <section className="bg-panel">
          <SectionTitle>Data notes</SectionTitle>
          <IssueList issues={notable} />
        </section>
      )}
    </div>
  );
}
