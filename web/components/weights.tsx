"use client";

// Which weights a page works with: the target weights of the risk pages, or the ones the
// holdings have drifted to since the first day.

import { useMemo } from "react";
import { Segmented, Tooltip, useDefinition } from "@/components/ui";
import type { Weights } from "@/lib/quant/report";
import { usePortfolio, usePositions, type Resource } from "@/lib/store";

export type WeightChoice = "target" | "today";
const WEIGHT_CHOICES = [
  { id: "target", label: "TARGET", title: "The target weights every risk page uses" },
  { id: "today", label: "TODAY'S HOLDINGS", title: "The weights your holdings have drifted to (Portfolio page)" },
] as const;

export function WeightsSwitch({ value, onChange }: { value: WeightChoice; onChange: (choice: WeightChoice) => void }) {
  const note = useDefinition("weightChoice");
  return (
    <span className="flex items-center gap-2 text-xs text-muted">
      {note ? <Tooltip text={note}>Weights</Tooltip> : "Weights"}
      <Segmented label="Weights" options={WEIGHT_CHOICES} value={value} onChange={onChange} />
    </span>
  );
}

/** One ticker alone, the target weights or today's drifted ones. */
export function useWeights(choice: WeightChoice, ticker?: string): Resource<Weights> {
  const { settings } = usePortfolio();
  const positions = usePositions();
  return useMemo<Resource<Weights>>(() => {
    if (ticker) return { status: "ready", data: { [ticker]: 1 } };
    if (choice === "today") {
      if (positions.status !== "ready") return positions;
      return { status: "ready", data: Object.fromEntries(positions.data.positions.positions.map((p) => [p.ticker, p.weight])) };
    }
    if (!settings) return { status: "loading" };
    return { status: "ready", data: Object.fromEntries(settings.holdings.map((h) => [h.ticker.toUpperCase(), h.weight])) };
  }, [choice, ticker, positions, settings]);
}
