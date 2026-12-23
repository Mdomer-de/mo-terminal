"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PageSwitch, SiteFooter } from "@/components/Chrome";
import { CommandBar, type CommandBarHandle } from "@/components/CommandBar";
import { CommandPalette, type PaletteAction } from "@/components/CommandPalette";
import { FunctionTabs } from "@/components/FunctionTabs";
import { Panel } from "@/components/Panel";
import { StatusBar } from "@/components/StatusBar";
import { BETA_METHODS } from "@/components/ui";
import { FUNCTION_MAP, GO_PARAM, pageFor, parseCommand, TABS, TERMINAL_PATH, type PanelCommand } from "@/lib/commands";
import { back, current, DEFAULT_LAYOUT, LAYOUT_KEY, LAYOUTS, move, nextPanel, parseLayout, show, type LayoutState } from "@/lib/layout";
import { LOOKBACKS } from "@/lib/settings";
import { useHolidays, usePortfolio, useRiskReport } from "@/lib/store";
import { WorkspaceContext, type WorkspaceLinks } from "@/lib/workspace";

const VERSION = process.env.NEXT_PUBLIC_APP_VERSION;

/** How many panels fit side by side: 4 on desktop, 2 on a tablet, 1 on a phone. */
function useMaxPanels(): number {
  const [max, setMax] = useState(4);
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1280px)");
    const tablet = window.matchMedia("(min-width: 768px)");
    const update = () => setMax(desktop.matches ? 4 : tablet.matches ? 2 : 1);
    update();
    desktop.addEventListener("change", update);
    tablet.addEventListener("change", update);
    return () => {
      desktop.removeEventListener("change", update);
      tablet.removeEventListener("change", update);
    };
  }, []);
  return max;
}

/** Shown only until the portfolio and snapshot are ready, never longer. */
function Boot() {
  return (
    <div className="flex flex-1 items-center justify-center bg-panel" role="status" aria-live="polite">
      <div className="num px-4">
        <div className="text-2xl font-semibold text-fg">
          M-O Terminal<span className="cursor-blink text-amber">▍</span>
        </div>
        <div className="mt-2 font-sans text-xs text-muted">v{VERSION} · loading the latest market snapshot</div>
      </div>
    </div>
  );
}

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
    <span className="num hidden text-muted sm:inline">
      {now.toISOString().slice(0, 10)} <span className="text-fg">{now.toTimeString().slice(0, 8)}</span>
    </span>
  );
}

/** Runs the command of a link such as ?go=DATA%20SAP.DE (from the Portfolio page) once the
 *  saved layout is back, then tidies the address so a reload does not run it again. Running
 *  it twice is harmless: showing the current command again changes nothing. */
function LinkedCommand({ onCommand }: { onCommand: (cmd: PanelCommand) => void }) {
  const params = useSearchParams();
  const router = useRouter();
  const go = params.get(GO_PARAM);
  useEffect(() => {
    if (!go) return;
    const parsed = parseCommand(go);
    if (parsed.ok && !pageFor(parsed.command)) onCommand(parsed.command);
    router.replace(TERMINAL_PATH, { scroll: false });
  }, [go, onCommand, router]);
  return null;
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
  const maxPanels = useMaxPanels();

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

  // A narrow screen shows the active panel (or its pair) of the saved layout; the layout itself is kept.
  const shown = Math.min(size, maxPanels);
  const first = shown === size ? 0 : shown === 1 ? active : active - (active % 2);
  const visible = maximised !== null ? [maximised] : Array.from({ length: shown }, (_, i) => first + i);

  const router = useRouter();
  const run = useCallback(
    (cmd: PanelCommand) => {
      const page = pageFor(cmd);
      if (page) router.push(page);
      else setLayout((s) => show(s, s.active, cmd));
    },
    [router],
  );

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
    (code: string) => {
      const page = pageFor({ code });
      if (page) return router.push(page);
      setLayout((s) => {
        const ticker = current(s, s.active).ticker;
        const fn = FUNCTION_MAP.get(code);
        const keep = ticker && fn?.available && fn.acceptsTicker && !fn.pair;
        return show(s, s.active, keep ? { code, ticker } : { code });
      });
    },
    [router],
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
      ...BETA_METHODS.map((m) => ({ id: `beta-${m.id}`, label: `BETA ${m.label.toUpperCase()}`, hint: "Beta and correlation estimator", run: () => update({ betaMethod: m.id }) })),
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
      ? "grid-cols-2 grid-rows-[minmax(320px,1fr)_minmax(320px,1fr)]"
      : visible.length === 2
        ? "grid-cols-2 grid-rows-[minmax(360px,1fr)]"
        : "grid-cols-1 grid-rows-[minmax(440px,1fr)]";

  return (
    <WorkspaceContext.Provider value={links}>
      <div className="flex h-full flex-col">
        <header className="flex h-8 shrink-0 items-center gap-3 overflow-hidden whitespace-nowrap border-b border-line bg-bg px-3">
          <span className="num shrink-0 font-semibold tracking-wider text-fg">M-O</span>
          <PageSwitch />
          <span className="hidden text-dim lg:inline">Portfolio risk and analytics</span>
          {settings && (
            <span className="num hidden text-dim xl:inline">
              {settings.holdings.length} holdings · {settings.lookbackYears}Y · vs {settings.benchmark} · €{(settings.notionalEur / 1e6).toFixed(2)}M
            </span>
          )}
          <span className="num ml-auto flex items-center gap-4 text-2xs">
            <button onClick={() => run({ code: "PF" })} className="text-muted hover:text-fg" title="Edit holdings">PF</button>
            <button onClick={() => run({ code: "HELP" })} className="text-muted hover:text-fg">HELP</button>
            <button onClick={() => setPaletteOpen(true)} className="text-muted hover:text-fg" title="Command palette (Ctrl+K)">
              ⌘K
            </button>
            <button onClick={cycleLayout} className="hidden text-muted hover:text-fg xl:inline" title="Alt+L">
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
            <div className="max-w-md border border-line-strong border-l-2 border-l-down bg-panel-2 p-4">
              <div className="mb-1 font-medium text-down">The risk engine is unreachable</div>
              <div className="mb-2 text-muted">{loadError}</div>
              <button onClick={() => void resetToDemo()} className="border border-line-strong px-2 py-0.5 text-fg hover:bg-raised">
                Try again
              </button>
            </div>
          </div>
        ) : !settings ? (
          <Boot />
        ) : (
          <main className={`grid min-h-0 flex-1 gap-px overflow-auto bg-line p-px ${grid}`}>
            {visible.map((i) => (
              <div key={i} className="flex min-h-0">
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
        <SiteFooter />
        {restored && (
          <Suspense fallback={null}>
            <LinkedCommand onCommand={run} />
          </Suspense>
        )}
      </div>
    </WorkspaceContext.Provider>
  );
}

export function Terminal() {
  return <Workspace />;
}
