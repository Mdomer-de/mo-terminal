"use client";

import type { ReactNode } from "react";
import { AboutView } from "@/components/functions/AboutView";
import { CorrelationView } from "@/components/functions/CorrelationView";
import { DataView } from "@/components/functions/DataView";
import { DrawdownView } from "@/components/functions/DrawdownView";
import { HelpView } from "@/components/functions/HelpView";
import { PortfolioView } from "@/components/functions/PortfolioView";
import { RiskView } from "@/components/functions/RiskView";
import { RollingView } from "@/components/functions/RollingView";
import { VarView } from "@/components/functions/VarView";
import { FUNCTION_MAP, type PanelCommand } from "@/lib/commands";

function render({ code, ticker }: PanelCommand): ReactNode {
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
    case "PF":
      return <PortfolioView />;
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
  onFocus,
  onToggleMax,
}: {
  index: number;
  command: PanelCommand;
  active: boolean;
  maximised: boolean;
  onFocus: () => void;
  onToggleMax: () => void;
}) {
  const fn = FUNCTION_MAP.get(command.code);
  return (
    <section
      onMouseDown={onFocus}
      aria-label={`Panel ${index + 1}: ${fn?.title ?? command.code}`}
      data-testid={`panel-${index + 1}`}
      className={`flex min-h-0 min-w-0 flex-col border bg-panel ${active ? "border-amber-dim" : "border-line"}`}
    >
      <header className={`flex h-6 shrink-0 items-center gap-2 px-2 ${active ? "bg-amber text-black" : "bg-panel-2 text-muted"}`}>
        <span className="font-semibold">{index + 1}</span>
        <span className="font-semibold">{command.code}</span>
        {command.ticker && <span>{command.ticker}</span>}
        <span className={`truncate ${active ? "text-black/70" : "text-dim"}`}>{fn?.title}</span>
        <button
          onClick={onToggleMax}
          title={maximised ? "Restore (Alt+Enter)" : "Maximise (Alt+Enter)"}
          aria-label={maximised ? "Restore panel" : "Maximise panel"}
          className="ml-auto px-1 hover:opacity-70"
        >
          {maximised ? "▣" : "□"}
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-hidden">{render(command)}</div>
    </section>
  );
}
