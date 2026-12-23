"use client";

import { pct } from "@/lib/format";
import { varAtWeights, type Weights } from "@/lib/quant/stress";
import { useDatasetWith, usePortfolio } from "@/lib/store";

export interface StressProps {
  ticker?: string;
  weights: Weights;
  /** Which weights these are, for the line under the headline figures. */
  weightsName: string;
}

/** Hidden on a phone, so that the label of an estimate always fits. */
export const WIDE_ONLY = "hidden @min-[480px]/panel:table-cell";

const VAR_CONFIDENCE = 0.99;

/** 1-day VaR 99% of exactly the holdings in a stress result, so that the two can be compared. */
export function useVar99(ticker?: string): (weights: Weights) => number | null {
  const { settings } = usePortfolio();
  const dataset = useDatasetWith(ticker);
  return (weights) => {
    if (dataset.status !== "ready" || !settings) return null;
    try {
      return varAtWeights(dataset.data, settings.lookbackYears, weights, VAR_CONFIDENCE);
    } catch {
      return null; // no usable history for this lookback: the ratio shows a dash
    }
  };
}

export function LeftOutNote({ share }: { share: number }) {
  if (share <= 0) return null;
  return (
    <div role="status" className="border-b border-line bg-raised px-2 py-1 text-fg">
      {pct(share, 1)} of the portfolio has no usable prices here and is left out. The other holdings are scaled up to 100%.
    </div>
  );
}
