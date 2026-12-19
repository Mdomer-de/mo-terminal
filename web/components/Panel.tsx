"use client";

import { useState, type ReactNode } from "react";
import { AboutView } from "@/components/functions/AboutView";
import { ComingSoonView } from "@/components/functions/ComingSoonView";
import { CorrelationView } from "@/components/functions/CorrelationView";
import { DataView } from "@/components/functions/DataView";
import { DrawdownView } from "@/components/functions/DrawdownView";
import { HelpView } from "@/components/functions/HelpView";
import { PairView } from "@/components/functions/PairView";
import Link from "next/link";
import { RiskView } from "@/components/functions/RiskView";
import { RollingView } from "@/components/functions/RollingView";
import { VarView } from "@/components/functions/VarView";
import { FUNCTION_MAP, pageFor, type PanelCommand } from "@/lib/commands";

/** A function that now lives on a page of its own (a panel restored from an older layout). */
function OnItsOwnPage({ code }: { code: string }) {
  const fn = FUNCTION_MAP.get(code);
  return (
    <div className="p-3 text-muted">
      {fn?.title} is on the Portfolio page.{" "}
      <Link href={pageFor({ code }) ?? "/portfolio"} className="text-fg underline decoration-amber underline-offset-2">
        Open it
      </Link>
    </div>
  );
}

/** Drag data type for reordering panels. */
const DRAG_TYPE = "application/x-mo-panel";

function render({ code, ticker, ticker2 }: PanelCommand): ReactNode {
  if (FUNCTION_MAP.get(code)?.available === false) return <ComingSoonView code={code} />;
  switch (code) {
    case "RISK":
      return <RiskView ticker={ticker} />;
    case "VAR":
      return <VarView ticker={ticker} />;
    case "DD":
      return <DrawdownView ticker={ticker} />;
    case "ROLL":
      return <RollingView ticker={ticker} />;
    case "CORR":
      return <CorrelationView />;
    case "DATA":
      return <DataView ticker={ticker} />;
    case "PAIR":
      return <PairView ticker={ticker} ticker2={ticker2} />;
    case "PF":
    case "PORT":
      return <OnItsOwnPage code={code} />;
    case "ABOUT":
      return <AboutView />;
    default:
      return <HelpView />;
  }
}

export function Panel({
  index,
  command,
  active,
  maximised,
  canGoBack,
  onFocus,
  onToggleMax,
  onBack,
  onMove,
}: {
  index: number;
  command: PanelCommand;
  active: boolean;
  maximised: boolean;
  canGoBack: boolean;
  onFocus: () => void;
  onToggleMax: () => void;
  onBack: () => void;
  /** Move the panel dragged from `from` to this panel's position. */
  onMove: (from: number) => void;
}) {
  const fn = FUNCTION_MAP.get(command.code);
  const [dropTarget, setDropTarget] = useState(false);
  return (
    <section
      onMouseDown={onFocus}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
        e.preventDefault();
        setDropTarget(true);
      }}
      onDragLeave={() => setDropTarget(false)}
      onDrop={(e) => {
        setDropTarget(false);
        const from = Number(e.dataTransfer.getData(DRAG_TYPE));
        if (Number.isInteger(from) && from !== index) onMove(from);
      }}
      aria-label={`Panel ${index + 1}: ${fn?.title ?? command.code}`}
      data-testid={`panel-${index + 1}`}
      className={`flex min-h-0 min-w-0 flex-col border bg-panel ${dropTarget ? "border-amber" : "border-transparent"}`}
    >
      <header
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData(DRAG_TYPE, String(index));
          e.dataTransfer.effectAllowed = "move";
        }}
        title="Drag to move this panel (or Alt+Shift+← / →)"
        className={`flex h-7 shrink-0 cursor-grab items-center gap-2 border-b border-line bg-panel-2 px-2 active:cursor-grabbing ${active ? "shadow-[inset_0_2px_0_var(--amber)]" : ""}`}
      >
        {canGoBack && (
          <button onClick={onBack} title="Back (Alt+B)" aria-label="Back to the previous view" className="px-0.5 text-sm text-muted hover:text-fg">
            ‹
          </button>
        )}
        <span className="num text-dim">{index + 1}</span>
        <span className={`num font-semibold ${active ? "text-amber" : "text-fg"}`}>{command.code}</span>
        {command.ticker && <span className="num text-fg">{command.ticker}</span>}
        {command.ticker2 && <span className="num text-fg">{command.ticker2}</span>}
        <span className="truncate text-muted">{fn?.title}</span>
        <button
          onClick={onToggleMax}
          title={maximised ? "Restore (Alt+Enter)" : "Maximise (Alt+Enter)"}
          aria-label={maximised ? "Restore panel" : "Maximise panel"}
          className="ml-auto px-1 text-muted hover:text-fg"
        >
          {maximised ? "▣" : "□"}
        </button>
      </header>
      <div className="@container/panel min-h-0 flex-1 overflow-hidden">{render(command)}</div>
    </section>
  );
}
