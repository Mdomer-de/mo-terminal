"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { PageFrame } from "@/components/PageFrame";
import { ErrorBox, Load, PanelSkeleton, Segmented, Tooltip, useDefinition } from "@/components/ui";
import { isTicker, terminalLink, TICKER_PARAM } from "@/lib/commands";
import { info } from "@/lib/portfolio";
import type { Weights } from "@/lib/quant/report";
import { replayOutcome, shockOutcome } from "@/lib/quant/stress";
import { formOf, parseShock, PRESETS } from "@/lib/shock";
import { useDatasetWith, usePortfolio, usePositions, useSensitivities, useStress, type Resource } from "@/lib/store";
import { WorkspaceContext, type WorkspaceLinks } from "@/lib/workspace";
import { CrisisReplay, CrisisTiles } from "./CrisisReplays";
import { CustomShock } from "./CustomShock";
import { Tile, type StressProps } from "./shared";

type WeightChoice = "target" | "today";
const WEIGHT_CHOICES = [
  { id: "target", label: "TARGET", title: "The target weights every risk page uses" },
  { id: "today", label: "TODAY'S HOLDINGS", title: "The weights your holdings have drifted to (Portfolio page)" },
] as const;

/** The fourth tile: a crash set by the visitor. */
const OWN = "own";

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

/** Stress test (STRS): past crises replayed on the portfolio or one security, or a crash of the
 *  visitor's own. */
export function StressPage() {
  return (
    <PageFrame title="Stress test" means="Change what the market does: a past crisis, or a crash you set yourself.">
      <Suspense fallback={<PanelSkeleton />}>
        <StressTest />
      </Suspense>
    </PageFrame>
  );
}

/** The security named in the address; anything that cannot be a ticker is ignored. */
function useTickerParam(): string | undefined {
  const text = (useSearchParams().get(TICKER_PARAM) ?? "").trim().toUpperCase();
  return isTicker(text) ? text : undefined;
}

function StressTest() {
  const ticker = useTickerParam();
  const router = useRouter();
  const [choice, setChoice] = useState<WeightChoice>("target");
  const [highlight, setHighlight] = useState<string | null>(null);
  const weights = useStressWeights(choice, ticker);
  const weightsNote = useDefinition("replayWeights");
  const names = useNames(ticker);
  const links = useMemo<WorkspaceLinks>(() => ({ openInNext: (cmd) => router.push(terminalLink(cmd)), highlight, setHighlight }), [router, highlight]);

  return (
    <WorkspaceContext.Provider value={links}>
      <div className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-2 border-b border-line bg-panel px-3 py-2">
        <SubjectPicker ticker={ticker} nameOf={names} />
        {!ticker && (
          <span className="flex items-center gap-2 text-xs text-muted">
            {weightsNote ? <Tooltip text={weightsNote}>Weights</Tooltip> : "Weights"}
            <Segmented label="Weights" options={WEIGHT_CHOICES} value={choice} onChange={setChoice} />
          </span>
        )}
      </div>
      <Load resource={weights}>
        {(w) => (
          <Tests ticker={ticker} weights={w} nameOf={names} weightsName={ticker ? `${ticker} only` : choice === "today" ? "today's weights" : "target weights"} />
        )}
      </Load>
    </WorkspaceContext.Provider>
  );
}

/** Company and fund names where they are known, otherwise the ticker. */
function useNames(ticker?: string): (t: string) => string {
  const dataset = useDatasetWith(ticker);
  const securities = dataset.status === "ready" ? dataset.data.securities : undefined;
  return (t) => info(securities, t).name;
}

/** The whole portfolio or one of its holdings; a security from outside stays in the list. */
function SubjectPicker({ ticker, nameOf }: { ticker?: string; nameOf: (t: string) => string }) {
  const { settings } = usePortfolio();
  const router = useRouter();
  const held = (settings?.holdings ?? []).map((h) => h.ticker.toUpperCase());
  const tickers = ticker && !held.includes(ticker) ? [...held, ticker] : held;
  return (
    <label className="flex items-center gap-2 text-xs text-muted">
      Test
      <select
        aria-label="What to test"
        value={ticker ?? ""}
        onChange={(e) => router.replace(terminalLink({ code: "STRS", ticker: e.target.value || undefined }), { scroll: false })}
        className="h-8 max-w-56 border border-line-strong bg-bg px-2 text-sm text-fg outline-none focus:border-amber"
      >
        <option value="">The whole portfolio</option>
        {tickers.map((t) => (
          <option key={t} value={t}>
            {nameOf(t)}
          </option>
        ))}
      </select>
    </label>
  );
}

function Tests({ ticker, weights, weightsName, nameOf }: StressProps) {
  const { settings } = usePortfolio();
  const [picked, setPicked] = useState<string | null>(null);
  const [form, setForm] = useState(formOf(PRESETS[0].shock)); // kept while a past crisis is open
  const replays = useStress(ticker);
  const links = useSensitivities(ticker);
  const notional = settings?.notionalEur ?? 0;

  const outcomes = useMemo(() => (replays.status === "ready" ? replays.data.replays.map((r) => replayOutcome(r, weights)) : []), [replays, weights]);
  const { shock } = parseShock(form);
  const own = links.status === "ready" && shock ? shockOutcome(links.data.holdings, shock, weights) : null;
  const crises = replays.status === "ready" ? replays.data.replays : [];
  const at = Math.max(0, crises.findIndex((r) => r.id === picked));

  return (
    <>
      <div role="group" aria-label="Crash" className="grid shrink-0 grid-cols-2 gap-px border-b border-line lg:grid-cols-4">
        {replays.status === "ready" ? (
          <CrisisTiles data={replays.data} outcomes={outcomes} notional={notional} selected={picked === OWN ? -1 : at} onSelect={setPicked} />
        ) : (
          <div className="col-span-2 bg-panel lg:col-span-3">{replays.status === "loading" ? <PanelSkeleton /> : <ErrorBox message={replays.error} retry={replays.retry} />}</div>
        )}
        <Tile
          name="Your own crash"
          total={own?.total_return ?? null}
          notional={notional}
          selected={picked === OWN}
          onSelect={() => setPicked(OWN)}
        >
          <span className="mt-2 block text-xs text-muted">Set your own moves for shares, interest rates and the dollar.</span>
        </Tile>
      </div>
      {picked === OWN ? (
        <CustomShock ticker={ticker} weights={weights} weightsName={weightsName} nameOf={nameOf} form={form} onForm={setForm} />
      ) : (
        replays.status === "ready" && <CrisisReplay ticker={ticker} weightsName={weightsName} nameOf={nameOf} replay={crises[at]} benchmark={replays.data.benchmark} outcome={outcomes[at]} />
      )}
    </>
  );
}
