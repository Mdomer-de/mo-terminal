"use client";

import type { ReactNode } from "react";
import { Tooltip, useDefinition } from "@/components/ui";
import { eur, pct, tone } from "@/lib/format";
import type { Term } from "@/lib/glossary";
import type { Weights } from "@/lib/quant/report";
import { varAtWeights } from "@/lib/quant/stress";
import { useDatasetWith, usePortfolio } from "@/lib/store";

export interface StressProps {
  ticker?: string;
  weights: Weights;
  /** Which weights these are, for the line under the headline figures. */
  weightsName: string;
  /** Company or fund name of a ticker. */
  nameOf: (ticker: string) => string;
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
    <div role="status" className="bg-raised px-3 py-2 text-sm text-fg">
      {pct(share, 1)} of the portfolio has no usable prices here and is left out. The other holdings are scaled up to 100%.
    </div>
  );
}

/** What the figures above it are based on. */
export function Basis({ term, children }: { term: Term; children: string }) {
  const definition = useDefinition(term);
  return (
    <p className="text-xs text-dim" data-testid="basis">
      {definition ? <Tooltip text={definition}>{children}</Tooltip> : children}
    </p>
  );
}

/** One crash to choose: what the portfolio loses, in percent and EUR. */
export function Tile({
  name,
  total,
  notional,
  beside,
  title,
  selected,
  onSelect,
  children,
}: {
  name: string;
  total: number | null;
  notional: number;
  /** What the benchmark did, after the amount. */
  beside?: string;
  title?: string;
  selected: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      title={title}
      className={`flex min-w-0 flex-col p-3 text-left ${selected ? "bg-raised shadow-[inset_0_3px_0_var(--amber)]" : "bg-panel hover:bg-raised"}`}
    >
      <span className="text-sm font-semibold">{name}</span>
      <span className={`num text-2xl font-medium ${tone(total)}`}>{pct(total, 1, true)}</span>
      <span className="text-xs text-muted">
        <span className="num text-fg">{eur(total === null ? null : total * notional)}</span>
        {beside && `, ${beside}`}
      </span>
      {children}
    </button>
  );
}
