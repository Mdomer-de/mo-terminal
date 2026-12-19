"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CommandBar, type CommandBarHandle } from "@/components/CommandBar";
import { CommandPalette, type PaletteAction } from "@/components/CommandPalette";
import { FunctionTabs } from "@/components/FunctionTabs";
import { Panel } from "@/components/Panel";
import { StatusBar } from "@/components/StatusBar";
import { BETA_METHODS } from "@/components/ui";
import { FUNCTION_MAP, TABS, type PanelCommand } from "@/lib/commands";
import { back, current, DEFAULT_LAYOUT, LAYOUT_KEY, LAYOUTS, move, nextPanel, parseLayout, show, type LayoutState } from "@/lib/layout";
import { LOOKBACKS, PortfolioProvider, useHolidays, usePortfolio, useRiskReport } from "@/lib/store";
import { AUTHOR, METHODOLOGY_URL, REPO_URL } from "@/lib/project";
import { WorkspaceContext, type WorkspaceLinks } from "@/lib/workspace";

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
  const { settings, update, loadError, resetToDemo } = usePortfolio();
  const [layout, setLayout] = useState<LayoutState>(DEFAULT_LAYOUT);
  const [maximised, setMaximised] = useState<number | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [highlight, setHighlight] = useState<string | null>(null);
  const bar = useRef<CommandBarHandle>(null);
  const portfolioReport = useRiskReport();
  const holidays = useHolidays();
  const { active, size } = layout;

  // Restore the saved layout once, then save every change (private mode: memory only).
  // Saving waits for the restore, so the default layout never overwrites a saved one.
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem(LAYOUT_KEY);
    } catch {
      /* storage unavailable */
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrate from browser storage once
    setLayout(parseLayout(saved));
    setRestored(true);
  }, []);
  useEffect(() => {
    if (!restored) return;
    try {
      window.localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout));
    } catch {
      /* storage unavailable */
    }
  }, [layout, restored]);

  const tickers = useMemo(
    () => [...new Set([...(settings?.holdings.map((h) => h.ticker) ?? []), ...EXTRA_TICKERS])].sort(),
    [settings],
  );

  const visible = maximised !== null ? [maximised] : Array.from({ length: size }, (_, i) => i);

  const run = useCallback((cmd: PanelCommand) => setLayout((s) => show(s, s.active, cmd)), []);
  const setActive = useCallback((i: number) => setLayout((s) => (s.active === i ? s : { ...s, active: i })), []);
  const cycleLayout = useCallback(() => {
    setMaximised(null);
    setLayout((s) => {
      const next = LAYOUTS[(LAYOUTS.indexOf(s.size) + 1) % LAYOUTS.length];
      return { ...s, size: next, active: s.active >= next ? 0 : s.active };
    });
  }, []);

  /** A tab keeps the active panel's ticker when the new function accepts one. */
  const selectTab = useCallback(
    (code: string) =>
      setLayout((s) => {
        const ticker = current(s, s.active).ticker;
        const fn = FUNCTION_MAP.get(code);
        const keep = ticker && fn?.available && fn.acceptsTicker && !fn.pair;
        return show(s, s.active, keep ? { code, ticker } : { code });
      }),
    [],
  );

  const links = useMemo<WorkspaceLinks>(
    () => ({
      openInNext: (cmd) =>
        setLayout((s) => {
          const target = nextPanel(s, maximised !== null ? 1 : s.size);
          return { ...show(s, target, cmd), active: target };
        }),
      highlight,
      setHighlight,
    }),
    [highlight, maximised],
  );

  const actions = useMemo<PaletteAction[]>(
    () => [
      ...LOOKBACKS.map((y) => ({ id: `lookback-${y}`, label: `LOOKBACK ${y}Y`, hint: `Risk lookback: ${y} year${y > 1 ? "s" : ""}`, run: () => update({ lookbackYears: y }) })),
      ...BETA_METHODS.map((m) => ({ id: `beta-${m.id}`, label: `BETA ${m.label}`, hint: "Beta and correlation estimator", run: () => update({ betaMethod: m.id }) })),
      ...LAYOUTS.map((n) => ({
        id: `layout-${n}`,
        label: `LAYOUT ${n}`,
        hint: `${n} panel${n > 1 ? "s" : ""}`,
        run: () => {
          setMaximised(null);
          setLayout((s) => ({ ...s, size: n, active: s.active >= n ? 0 : s.active }));
        },
      })),
    ],
    [update],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Ctrl/Cmd+K: command palette
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
        return;
      }
      // F1 … F7: function tabs
      const f = /^F([1-9])$/.exec(e.key);
      if (f && !e.altKey && !e.ctrlKey && !e.metaKey && Number(f[1]) <= TABS.length) {
        e.preventDefault();
        selectTab(TABS[Number(f[1]) - 1]);
        return;
      }
      if (!e.altKey) return;
      if (e.shiftKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        e.preventDefault();
        const step = e.key === "ArrowLeft" ? -1 : 1;
        setLayout((s) => move(s, s.active, (s.active + step + s.size) % s.size));
      } else if (/^[1-4]$/.test(e.key)) {
        e.preventDefault();
        const i = Number(e.key) - 1;
        setLayout((s) => ({ ...s, active: i, size: i >= s.size ? 4 : s.size }));
        if (maximised !== null) setMaximised(i);
        bar.current?.focus();
      } else if (e.key === "Enter") {
        e.preventDefault();
        setMaximised((m) => (m === null ? active : null));
      } else if (e.key.toLowerCase() === "l") {
        e.preventDefault();
        cycleLayout();
      } else if (e.key.toLowerCase() === "b") {
        e.preventDefault();
        setLayout((s) => back(s, s.active));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, maximised, selectTab, cycleLayout]);

  const grid =
    visible.length === 4
      ? "grid-cols-1 lg:grid-cols-2 lg:grid-rows-[minmax(380px,1fr)_minmax(380px,1fr)]"
      : visible.length === 2
        ? "grid-cols-1 lg:grid-cols-2 lg:grid-rows-[minmax(380px,1fr)]"
        : "grid-cols-1 grid-rows-[minmax(380px,1fr)]";

  return (
    <WorkspaceContext.Provider value={links}>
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
            <button onClick={() => setPaletteOpen(true)} className="text-muted hover:text-amber" title="Command palette (Ctrl+K)">
              ⌘K
            </button>
            <button onClick={cycleLayout} className="hidden text-muted hover:text-amber lg:inline" title="Alt+L">
              LAYOUT {size}
            </button>
            <Clock />
          </span>
        </header>
        <CommandBar ref={bar} activePanel={active} tickers={tickers} onRun={run} />
        <FunctionTabs current={current(layout, active).code} onSelect={selectTab} />
        <CommandPalette
          open={paletteOpen}
          onClose={() => {
            setPaletteOpen(false);
            bar.current?.focus();
          }}
          tickers={tickers}
          onRun={run}
          actions={actions}
        />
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
                    command={current(layout, i)}
                    active={i === active}
                    maximised={maximised === i}
                    canGoBack={layout.panels[i].length > 1}
                    onFocus={() => setActive(i)}
                    onToggleMax={() => setMaximised((m) => (m === i ? null : i))}
                    onBack={() => setLayout((s) => back(s, i))}
                    onMove={(from) => setLayout((s) => move(s, from, i))}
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
    </WorkspaceContext.Provider>
  );
}

export function Terminal() {
  return (
    <PortfolioProvider>
      <Workspace />
    </PortfolioProvider>
  );
}
