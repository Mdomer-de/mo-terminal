"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { Status } from "@/lib/types";

export function StatusBar({ dataSource }: { dataSource: string | null }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [online, setOnline] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    const poll = () =>
      api
        .status()
        .then((s) => {
          if (cancelled) return;
          setStatus(s);
          setOnline(true);
        })
        .catch(() => !cancelled && setOnline(false));
    void poll();
    const id = setInterval(poll, 30_000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [dataSource]); // re-poll as soon as a new report lands so LAST UPD is fresh

  const source = dataSource ?? status?.data_mode ?? "—";
  const sourceClass = source === "LIVE" ? "text-up" : source === "—" ? "text-muted" : "text-amber";
  const updated = status?.last_update ? new Date(status.last_update).toISOString().slice(11, 19) + " UTC" : "—";

  return (
    <footer className="flex h-6 shrink-0 items-center gap-4 overflow-x-auto whitespace-nowrap border-t border-line bg-panel-2 px-2 text-[11px]">
      <span>
        <span className="text-muted">ENGINE </span>
        <span className={online ? "text-up" : online === false ? "text-down" : "text-muted"}>
          {online ? "● ONLINE" : online === false ? "● OFFLINE" : "○ …"}
        </span>
      </span>
      <span>
        <span className="text-muted">DATA </span>
        <span className={sourceClass}>{source}</span>
        <span className="text-dim"> · yfinance{source !== "LIVE" ? " / offline snapshot" : ""}</span>
      </span>
      <span>
        <span className="text-muted">LAST UPD </span>
        {updated}
      </span>
      {status?.markets.map((m) => (
        <span key={m.code}>
          <span className="text-muted">{m.code} </span>
          <span className={m.is_open ? "text-up" : "text-muted"}>{m.is_open ? "OPEN" : "CLOSED"}</span>
          <span className="text-dim"> {m.local_time}</span>
        </span>
      ))}
      <span className="ml-auto text-muted">
        M-O TERMINAL <span className="text-amber">v{status?.version ?? "0.1.0"}</span>
      </span>
    </footer>
  );
}
