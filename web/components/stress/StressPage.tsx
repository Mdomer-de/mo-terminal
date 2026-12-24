"use client";

import { useMemo, useState } from "react";
import { PageFrame } from "@/components/PageFrame";
import { ErrorBox, PanelSkeleton } from "@/components/ui";
import { replayOutcome, shockOutcome } from "@/lib/quant/stress";
import { formOf, parseShock, PRESETS } from "@/lib/shock";
import { usePortfolio, useSensitivities, useStress } from "@/lib/store";
import { CrisisReplay, CrisisTiles } from "./CrisisReplays";
import { CustomShock } from "./CustomShock";
import { Tile, type StressProps } from "./shared";
import { WithSubject } from "./WithSubject";

/** The fourth tile: a crash set by the visitor. */
const OWN = "own";

/** Stress test (STRS): past crises replayed on the portfolio or one security, or a crash of the
 *  visitor's own. */
export function StressPage() {
  return (
    <PageFrame title="Stress test" means="Change what the market does: a past crisis, or a crash you set yourself.">
      <WithSubject code="STRS" text="Test" label="What to test">
        {(subject) => <Tests {...subject} />}
      </WithSubject>
    </PageFrame>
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
