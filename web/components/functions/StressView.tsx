"use client";

import { useMemo, useState } from "react";
import { CrisisReplays } from "@/components/stress/CrisisReplays";
import { CustomShock } from "@/components/stress/CustomShock";
import { Load, Segmented, Tooltip, useDefinition } from "@/components/ui";
import type { Weights } from "@/lib/quant/stress";
import { formOf, PRESETS } from "@/lib/shock";
import { usePortfolio, usePositions, type Resource } from "@/lib/store";

type Mode = "replays" | "custom";
const MODES = [
  { id: "replays", label: "REPLAYS", title: "Three past crises, day by day" },
  { id: "custom", label: "CUSTOM", title: "A sudden market move of your own" },
] as const;

type WeightChoice = "target" | "today";
const WEIGHT_CHOICES = [
  { id: "target", label: "TARGET", title: "The target weights every risk page uses" },
  { id: "today", label: "TODAY'S HOLDINGS", title: "The weights your holdings have drifted to (Portfolio page)" },
] as const;

/** Weights under stress: one ticker, the target weights or today's drifted ones. */
function useStressWeights(choice: WeightChoice, ticker?: string): Resource<Weights> {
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

/** Stress testing: replays of past crises, or a market shock of the user's own. */
export function StressView({ ticker }: { ticker?: string }) {
  const [mode, setMode] = useState<Mode>("replays");
  const [choice, setChoice] = useState<WeightChoice>("target");
  const [form, setForm] = useState(formOf(PRESETS[0].shock)); // kept while the replays are open
  const weights = useStressWeights(choice, ticker);
  const weightsNote = useDefinition("replayWeights");
  const weightsName = ticker ? `${ticker} only` : choice === "today" ? "today's weights" : "target weights";

  return (
    <div className="flex h-full flex-col overflow-y-auto overflow-x-hidden">
      <div className="flex min-h-7 shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-line px-2 py-1">
        <span className="flex items-center gap-2 text-xs font-medium text-fg">
          <Segmented label="Stress test" options={MODES} value={mode} onChange={setMode} />
          <span className="hidden @min-[480px]/panel:inline">{mode === "replays" ? "Crisis replays" : "Custom shock"}</span>
          {ticker && <span className="num">{ticker}</span>}
        </span>
        {!ticker && (
          <span className="flex items-center gap-2 text-2xs text-muted">
            {weightsNote && (
              <span className="hidden @min-[480px]/panel:inline">
                <Tooltip text={weightsNote}>Weights</Tooltip>
              </span>
            )}
            <Segmented label="Weights" options={WEIGHT_CHOICES} value={choice} onChange={setChoice} />
          </span>
        )}
      </div>
      <Load resource={weights}>
        {(w) =>
          mode === "replays" ? (
            <CrisisReplays ticker={ticker} weights={w} weightsName={weightsName} />
          ) : (
            <CustomShock ticker={ticker} weights={w} weightsName={weightsName} form={form} onForm={setForm} />
          )
        }
      </Load>
    </div>
  );
}
