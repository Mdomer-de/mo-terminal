"use client";

import { useEffect, useState } from "react";
import { LookbackToggle } from "@/components/ui";
import { useEngineActivity } from "@/lib/engine";
import { marketSessions, type Holidays } from "@/lib/marketClock";
import type { RiskReport } from "@/lib/types";

const VERSION = process.env.NEXT_PUBLIC_APP_VERSION;
const WAKING_AFTER_S = 3; // a request slower than this is the free-tier engine spinning up

function useNow(intervalMs: number): Date | null {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const id = setInterval(tick, intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

function EngineStatus({ saved }: { saved: boolean }) {
  const { state, since } = useEngineActivity();
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (since == null) return;
    const tick = () => setElapsed(Math.max(0, Math.round((performance.now() - since) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => {
      clearInterval(id);
      setElapsed(0);
    };
  }, [since]);
  const [label, cls] =
    state === "busy"
      ? elapsed >= WAKING_AFTER_S
        ? [saved ? "◌ UPDATING IN BACKGROUND" : `◌ WAKING ENGINE… ${elapsed}s`, saved ? "text-muted" : "text-fg"]
        : ["● WORKING", "text-fg"]
      : state === "online"
        ? ["● ONLINE", "text-up"]
        : state === "offline"
          ? ["● OFFLINE", "text-down"]
          : ["○ STANDBY", "text-muted"];
  return (
    <span title="The risk engine sleeps when idle; the terminal wakes it only for live data and custom portfolios.">
      <span className="text-dim">ENGINE </span>
      <span className={cls} role="status">
        {label}
      </span>
    </span>
  );
}

const fmtStamp = (iso: string) => {
  const d = new Date(iso);
  return `${d.toISOString().slice(0, 10)} ${d.toISOString().slice(11, 16)} UTC`;
};

export function StatusBar({
  report,
  holidays,
}: {
  report: Pick<RiskReport, "data_source" | "as_of"> | null;
  holidays?: Holidays;
}) {
  const now = useNow(30_000);
  const sessions = now ? marketSessions(now, holidays) : [];
  const anyOpen = sessions.some((s) => s.open);
  const source = report?.data_source ?? "—";
  const sourceClass = source === "LIVE" ? "text-up" : source === "—" ? "text-muted" : "text-fg";

  return (
    <footer data-testid="status-bar" className="num flex h-6 shrink-0 items-center gap-4 overflow-x-auto whitespace-nowrap border-t border-line bg-panel-2 px-2 text-2xs">
      <EngineStatus saved={source === "SNAPSHOT"} />
      <span className="flex items-center gap-1">
        <span className="hidden text-dim sm:inline">LOOKBACK</span>
        <LookbackToggle />
      </span>
      <span>
        <span className="text-dim">DATA </span>
        <span className={sourceClass}>{source}</span>
        {report && (
          <span className="hidden text-muted md:inline">
            {" "}
            · {now && !anyOpen && source !== "LIVE" ? "markets closed · " : ""}as of {fmtStamp(report.as_of)}
          </span>
        )}
      </span>
      {sessions.map((m) => (
        <span key={m.code} className="hidden lg:inline">
          <span className="text-dim">{m.code} </span>
          <span className={m.open ? "text-up" : "text-muted"}>{m.open ? "OPEN" : m.holiday ? "HOLIDAY" : "CLOSED"}</span>
          <span className="hidden text-dim 2xl:inline"> {m.localTime}</span>
        </span>
      ))}
      <span className="ml-auto hidden text-dim sm:inline">
        M-O TERMINAL <span className="text-muted">v{VERSION}</span>
      </span>
    </footer>
  );
}
