"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CommandBar, type CommandBarHandle } from "@/components/CommandBar";
import { Panel } from "@/components/Panel";
import { StatusBar } from "@/components/StatusBar";
import type { PanelCommand } from "@/lib/commands";
import { PortfolioProvider, useHolidays, usePortfolio, useRiskReport } from "@/lib/store";
import { AUTHOR, METHODOLOGY_URL, REPO_URL } from "@/lib/project";

const DEFAULT_PANELS: PanelCommand[] = [{ code: "RISK" }, { code: "VAR" }, { code: "ROLL" }, { code: "CORR" }];
const LAYOUTS = [4, 2, 1] as const;
const EXTRA_TICKERS = ["IWDA.AS", "^GDAXI", "^STOXX50E", "^GSPC", "BMW.DE", "BAS.DE", "AMZN", "GOOGL", "META"];

function Clock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  if (!now) return <span className="w-40" />;
  return (
    <span className="text-muted">
      {now.toISOString().slice(0, 10)} <span className="text-fg">{now.toTimeString().slice(0, 8)}</span>
    </span>
  );
}

function Workspace() {
  const { settings, loadError, resetToDemo } = usePortfolio();
  const [panels, setPanels] = useState<PanelCommand[]>(DEFAULT_PANELS);
  const [active, setActive] = useState(0);
  const [layout, setLayout] = useState<(typeof LAYOUTS)[number]>(4);
  const [maximised, setMaximised] = useState<number | null>(null);
  const bar = useRef<CommandBarHandle>(null);
  const portfolioReport = useRiskReport();
  const holidays = useHolidays();

  const tickers = useMemo(
    () => [...new Set([...(settings?.holdings.map((h) => h.ticker) ?? []), ...EXTRA_TICKERS])].sort(),
    [settings],
  );

  const visible = maximised !== null ? [maximised] : Array.from({ length: layout }, (_, i) => i);

  const run = useCallback(
    (cmd: PanelCommand) => setPanels((p) => p.map((x, i) => (i === active ? cmd : x))),
    [active],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey) return;
      if (/^[1-4]$/.test(e.key)) {
        e.preventDefault();
        const i = Number(e.key) - 1;
        setActive(i);
        if (i >= layout) setLayout(4);
        if (maximised !== null) setMaximised(i);
        bar.current?.focus();
      } else if (e.key === "Enter") {
        e.preventDefault();
        setMaximised((m) => (m === null ? active : null));
      } else if (e.key.toLowerCase() === "l") {
        e.preventDefault();
        setMaximised(null);
        setLayout((l) => {
          const next = LAYOUTS[(LAYOUTS.indexOf(l) + 1) % LAYOUTS.length];
          if (active >= next) setActive(0);
          return next;
        });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, layout, maximised]);

  const grid =
    visible.length === 4
      ? "grid-cols-1 lg:grid-cols-2 lg:grid-rows-[minmax(380px,1fr)_minmax(380px,1fr)]"
      : visible.length === 2
        ? "grid-cols-1 lg:grid-cols-2 lg:grid-rows-[minmax(380px,1fr)]"
        : "grid-cols-1 grid-rows-[minmax(380px,1fr)]";

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-7 shrink-0 items-center gap-3 overflow-hidden whitespace-nowrap border-b border-line bg-bg px-2">
        <span className="shrink-0 font-semibold tracking-widest text-amber">M-O</span>
        <span className="text-muted">TERMINAL</span>
        <span className="hidden text-dim sm:inline">portfolio risk &amp; analytics</span>
        <span className="hidden text-dim md:inline">
          · {settings ? `${settings.holdings.length} holdings · ${settings.lookbackYears}Y · vs ${settings.benchmark} · €${(settings.notionalEur / 1e6).toFixed(2)}M` : "loading portfolio…"}
        </span>
        <span className="ml-auto flex items-center gap-3">
          <button onClick={() => run({ code: "PF" })} className="text-muted hover:text-amber">PF</button>
          <button onClick={() => run({ code: "HELP" })} className="text-muted hover:text-amber">HELP</button>
          <button onClick={() => { setMaximised(null); setLayout((l) => LAYOUTS[(LAYOUTS.indexOf(l) + 1) % LAYOUTS.length]); }} className="hidden text-muted hover:text-amber lg:inline" title="Alt+L">
            LAYOUT {layout}
          </button>
          <Clock />
        </span>
      </header>
      <CommandBar ref={bar} activePanel={active} tickers={tickers} onRun={run} />
      {loadError && !settings ? (
        <div className="flex flex-1 items-center justify-center">
          <div className="max-w-md border border-down/40 p-4">
            <div className="mb-1 font-semibold text-down">RISK ENGINE UNREACHABLE</div>
            <div className="mb-2 text-muted">{loadError}</div>
            <button onClick={() => void resetToDemo()} className="border border-line-strong px-2 text-amber">RETRY</button>
          </div>
        </div>
      ) : (
        <main className={`grid min-h-0 flex-1 gap-px overflow-auto bg-line p-px ${grid}`}>
          {visible.map((i) => (
            <div key={i} className="min-h-[420px] lg:min-h-0 flex">
              <div className="flex min-w-0 flex-1 flex-col [&>section]:flex-1">
                <Panel
                  index={i}
                  command={panels[i]}
                  active={i === active}
                  maximised={maximised === i}
                  onFocus={() => setActive(i)}
                  onToggleMax={() => setMaximised((m) => (m === i ? null : i))}
                />
              </div>
            </div>
          ))}
        </main>
      )}
      <StatusBar report={portfolioReport.status === "ready" ? portfolioReport.data : null} holidays={holidays} />
      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 border-t border-line bg-bg px-2 py-0.5 text-[10px] leading-4 text-dim">
        <span>Educational tool. Not investment advice.</span>
        <span>
          Built by {AUTHOR} · Built with Claude Code ·{" "}
          <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="text-muted hover:text-amber">
            GitHub
          </a>{" "}
          ·{" "}
          <a href={METHODOLOGY_URL} target="_blank" rel="noopener noreferrer" className="text-muted hover:text-amber">
            Methodology
          </a>
        </span>
      </footer>
    </div>
  );
}

export function Terminal() {
  return (
    <PortfolioProvider>
      <Workspace />
    </PortfolioProvider>
  );
}
