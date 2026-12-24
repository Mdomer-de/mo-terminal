"use client";

import { Suspense, useMemo, useState } from "react";
import { PageFrame } from "@/components/PageFrame";
import { ErrorBox, IssueList, Load, LookbackToggle, PanelSkeleton, SectionTitle, Segmented } from "@/components/ui";
import { useWeights, WeightsSwitch, type WeightChoice } from "@/components/weights";
import { info } from "@/lib/portfolio";
import { riskContributions, type RiskContributions } from "@/lib/quant/contribution";
import type { Weights } from "@/lib/quant/report";
import { usePortfolio, usePortfolioDataset } from "@/lib/store";
import type { Dataset } from "@/lib/types";
import { ChangeTable, DriverTiles, ShareBars, type DriverRow, type Measure } from "./HoldingRisk";
import { MarketDrivers } from "./MarketDrivers";
import { Part } from "./Part";

type Confidence = 95 | 99;
const CONFIDENCES = [
  { id: 95, label: "95%", title: "A bad day: 1 in 20" },
  { id: 99, label: "99%", title: "A very bad day: 1 in 100" },
] as const;

/** Risk drivers (FCTR): which holding the portfolio's risk comes from, and which market forces. */
export function RiskDriversPage() {
  const dataset = usePortfolioDataset();
  const [choice, setChoice] = useState<WeightChoice>("target");
  const [confidence, setConfidence] = useState<Confidence>(95);
  const weights = useWeights(choice);
  return (
    <PageFrame title="Risk drivers" means="What really moves this portfolio: which holding, and which force behind it.">
      <div className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-2 border-b border-line bg-panel px-3 py-2">
        <WeightsSwitch value={choice} onChange={setChoice} />
        <span className="flex items-center gap-2 text-xs text-muted">
          Lookback <LookbackToggle />
        </span>
        <span className="flex items-center gap-2 text-xs text-muted">
          Confidence <Segmented label="Confidence" options={CONFIDENCES} value={confidence} onChange={setConfidence} />
        </span>
      </div>
      <Load resource={dataset}>
        {(ds) => <Load resource={weights}>{(w) => <Drivers ds={ds} weights={w} today={choice === "today"} confidence={confidence} />}</Load>}
      </Load>
      <Suspense fallback={<PanelSkeleton />}>
        <MarketDrivers choice={choice} />
      </Suspense>
    </PageFrame>
  );
}

function Drivers({ ds, weights, today, confidence }: { ds: Dataset; weights: Weights; today: boolean; confidence: Confidence }) {
  const { settings } = usePortfolio();
  const [measure, setMeasure] = useState<Measure>("ordinary");
  const years = settings?.lookbackYears ?? 3;
  const result = useMemo<RiskContributions | string>(() => {
    try {
      return riskContributions(ds, years, weights, confidence / 100);
    } catch (e) {
      return e instanceof Error ? e.message : "The risk could not be calculated.";
    }
  }, [ds, years, weights, confidence]);
  const rows = useMemo<DriverRow[]>(
    () =>
      typeof result === "string"
        ? []
        : result.holdings
            .filter((h) => h.weight > 0)
            .map((h) => ({ ...h, name: info(ds.securities, h.ticker).name, share: measure === "ordinary" ? h.risk_share : h.tail_share }))
            .sort((a, b) => b.share - a.share),
    [result, ds, measure],
  );

  if (typeof result === "string") return <ErrorBox message={result} />;
  if (!rows.length || !Number.isFinite(result.var) || !rows.every((r) => Number.isFinite(r.share)))
    return <ErrorBox message="These prices do not move enough to measure a risk. Add a holding or choose a longer lookback." />;

  const window = ds.windows.find((w) => w.years === years);
  const missing = (settings?.holdings ?? []).filter((h) => h.weight > 0 && !ds.tickers.includes(h.ticker.toUpperCase())).map((h) => h.ticker.toUpperCase());
  const notable = (window?.issues ?? []).filter((i) => i.severity !== "info" && ds.tickers.includes(i.ticker)); // bridged holidays are routine
  const amount = settings?.notionalEur ?? 0;
  return (
    <div className="flex shrink-0 flex-col gap-px" data-testid="risk-drivers">
      {missing.length > 0 && (
        <p role="status" className="bg-raised px-3 py-2 text-sm">
          Left out, no usable prices: {missing.join(", ")}. The other holdings are scaled up to 100%.
        </p>
      )}
      <DriverTiles rows={rows} />
      <Part title="Who adds the risk?" means="Each holding's part of the ups and downs, and of the loss on a bad day." />
      <div className="grid grid-cols-1 gap-px lg:grid-cols-2">
        <ShareBars rows={rows} measure={measure} onMeasure={setMeasure} result={result} />
        <ChangeTable rows={rows} result={result} amount={amount} today={today} />
      </div>
      <p className="bg-panel px-3 py-2 text-xs text-dim" data-testid="basis">
        Daily returns in EUR from {window?.start} to {ds.end}, {today ? "at today's weights" : "at the target weights"}. It describes the past: when holdings start to move together differently, the shares change.
      </p>
      {notable.length > 0 && (
        <section className="bg-panel">
          <SectionTitle>Data notes</SectionTitle>
          <IssueList issues={notable} />
        </section>
      )}
    </div>
  );
}
