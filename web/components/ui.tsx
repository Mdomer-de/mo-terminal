"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { BetaMethod, DataIssue } from "@/lib/types";
import { usePortfolio, type Resource } from "@/lib/store";

/** After this long, a load is probably a cold start of the free-tier API host. */
const SLOW_LOAD_MS = 6000;

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`skeleton rounded-sm ${className}`} />;
}

export function PanelSkeleton() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setSlow(true), SLOW_LOAD_MS);
    return () => clearTimeout(id);
  }, []);
  return (
    <div className="flex h-full flex-col gap-2 p-2" aria-busy="true" aria-label="Loading">
      {slow && (
        <div role="status" className="border border-amber-dim bg-amber/5 px-2 py-1 text-amber">
          Waking the risk engine… free hosting sleeps when idle. This can take 30–60 seconds the
          first time.
        </div>
      )}
      <div className="grid grid-cols-4 gap-2">
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton key={i} className="h-10" />
        ))}
      </div>
      <Skeleton className="min-h-24 flex-1" />
      <Skeleton className="h-24" />
    </div>
  );
}

export function ErrorBox({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div className="flex h-full items-center justify-center p-4">
      <div className="max-w-md border border-down/40 bg-down/5 p-3 text-xs">
        <div className="mb-1 font-semibold text-down">ERROR</div>
        <div className="text-fg">{message}</div>
        {retry && (
          <button
            onClick={retry}
            className="mt-2 border border-line-strong px-2 py-0.5 text-amber hover:bg-panel-2"
          >
            RETRY
          </button>
        )}
      </div>
    </div>
  );
}

/** Render a resource: skeleton while loading, error box on failure, children when ready. */
export function Load<T>({
  resource,
  children,
}: {
  resource: Resource<T>;
  children: (data: T) => ReactNode;
}) {
  if (resource.status === "loading") return <PanelSkeleton />;
  if (resource.status === "error")
    return <ErrorBox message={resource.error} retry={resource.retry} />;
  return <>{children(resource.data)}</>;
}

export function Kpi({
  label,
  value,
  className = "text-fg",
  sub,
  title,
}: {
  label: string;
  value: string;
  className?: string;
  sub?: string;
  title?: string;
}) {
  return (
    <div className="min-w-0 border-r border-line px-2 py-1 last:border-r-0" title={title}>
      <div className="truncate text-[10px] uppercase tracking-wider text-muted">{label}</div>
      <div className={`truncate text-[15px] font-medium leading-5 ${className}`}>{value}</div>
      {sub && <div className="truncate text-[10px] text-dim">{sub}</div>}
    </div>
  );
}

export function KpiStrip({ children }: { children: ReactNode }) {
  return (
    <div className="grid grid-cols-3 border-b border-line bg-panel-2 sm:grid-cols-4 xl:grid-cols-8">
      {children}
    </div>
  );
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex items-center justify-between border-b border-line px-2 py-1 text-[10px] uppercase tracking-wider text-amber">
      <span>{children}</span>
      {right && <span className="normal-case tracking-normal text-muted">{right}</span>}
    </div>
  );
}

const SEVERITY: Record<DataIssue["severity"], string> = {
  error: "text-down",
  warning: "text-amber",
  info: "text-muted",
};

export function IssueList({ issues }: { issues: DataIssue[] }) {
  if (issues.length === 0)
    return <div className="px-2 py-1 text-muted">No data quality issues.</div>;
  return (
    <ul className="divide-y divide-line">
      {issues.map((i, k) => (
        <li key={k} className="flex gap-2 px-2 py-1">
          <span className={`w-14 shrink-0 uppercase ${SEVERITY[i.severity]}`}>{i.severity}</span>
          <span className="w-28 shrink-0 truncate text-fg">{i.ticker}</span>
          <span className="text-muted">{i.message}</span>
        </li>
      ))}
    </ul>
  );
}

export function SubjectNote({ ticker, report }: { ticker?: string; report: { start: string; end: string; observations: number; benchmark: string } }) {
  return (
    <span>
      {ticker ?? "PORTFOLIO"} · {report.start} → {report.end} · {report.observations} trading days · vs{" "}
      {report.benchmark} · EUR
    </span>
  );
}

export const BETA_METHODS: { id: BetaMethod; label: string; title: string }[] = [
  { id: "daily", label: "DAILY", title: "OLS on daily returns. Biased towards zero when markets close at different times." },
  { id: "weekly", label: "WEEKLY", title: "OLS on Friday-to-Friday returns. Default: removes most of the closing-time bias." },
  { id: "dimson", label: "DIMSON", title: "Daily returns with one lead and one lag of the benchmark (Dimson 1979)." },
];

export const betaMethodLabel = (m: BetaMethod) => BETA_METHODS.find((b) => b.id === m)?.label.toLowerCase() ?? m;

/** Switches the estimator for beta, benchmark correlation, tracking error and the correlation matrix. */
export function BetaMethodToggle() {
  const { settings, update } = usePortfolio();
  if (!settings) return null;
  return (
    <span role="radiogroup" aria-label="Beta method" className="inline-flex border border-line-strong">
      {BETA_METHODS.map((m) => {
        const on = settings.betaMethod === m.id;
        return (
          <button
            key={m.id}
            role="radio"
            aria-checked={on}
            title={m.title}
            onClick={() => update({ betaMethod: m.id })}
            className={`px-1.5 text-[10px] leading-4 ${on ? "bg-amber text-black" : "text-muted hover:text-amber"}`}
          >
            {m.label}
          </button>
        );
      })}
    </span>
  );
}
