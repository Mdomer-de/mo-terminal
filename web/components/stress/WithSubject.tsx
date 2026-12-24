"use client";

import { useRouter } from "next/navigation";
import { Suspense, useMemo, useState, type ReactNode } from "react";
import { SubjectPicker, useNames, useTickerParam } from "@/components/subject";
import { Load, PanelSkeleton } from "@/components/ui";
import { useWeights, WeightsSwitch, type WeightChoice } from "@/components/weights";
import { terminalLink } from "@/lib/commands";
import { WorkspaceContext, type WorkspaceLinks } from "@/lib/workspace";
import type { StressProps } from "./shared";

interface Props {
  /** Function code of the page, for the address of one security. */
  code: string;
  /** Before the list of holdings, on screen and for screen readers. */
  text: string;
  label: string;
  children: (subject: StressProps) => ReactNode;
}

/** The row above the Stress test and the News page: the whole portfolio or one security, at the
 *  target weights or today's. */
export function WithSubject(props: Props) {
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <Chosen {...props} />
    </Suspense>
  );
}

function Chosen({ code, text, label, children }: Props) {
  const ticker = useTickerParam();
  const router = useRouter();
  const [choice, setChoice] = useState<WeightChoice>("target");
  const [highlight, setHighlight] = useState<string | null>(null);
  const weights = useWeights(choice, ticker);
  const nameOf = useNames(ticker);
  const links = useMemo<WorkspaceLinks>(() => ({ openInNext: (cmd) => router.push(terminalLink(cmd)), highlight, setHighlight }), [router, highlight]);

  return (
    <WorkspaceContext.Provider value={links}>
      <div className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-2 border-b border-line bg-panel px-3 py-2">
        <SubjectPicker code={code} text={text} label={label} ticker={ticker} nameOf={nameOf} />
        {!ticker && <WeightsSwitch value={choice} onChange={setChoice} />}
      </div>
      <Load resource={weights}>
        {(w) => <>{children({ ticker, weights: w, nameOf, weightsName: ticker ? `${ticker} only` : choice === "today" ? "today's weights" : "target weights" })}</>}
      </Load>
    </WorkspaceContext.Provider>
  );
}
