"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { define, type Term } from "@/lib/glossary";
import { LOOKBACKS, usePortfolio, type Resource } from "@/lib/store";
import type { BetaMethod, DataIssue, LookbackYears } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";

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

// ---------------------------------------------------------------------------------------
// Tooltips: hover or keyboard focus shows a one-line definition from the glossary
// ---------------------------------------------------------------------------------------

/** Shows `text` beside `children` on hover and on keyboard focus (fixed position, so a
 *  panel's scroll area never clips it). */
export function Tooltip({ text, children, className = "" }: { text: string; children: ReactNode; className?: string }) {
  const id = useId();
  const ref = useRef<HTMLSpanElement>(null);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const show = () => {
    const r = ref.current?.getBoundingClientRect();
    if (r) setAt({ x: Math.min(r.left, window.innerWidth - 300), y: r.bottom + 4 });
  };
  const hide = () => setAt(null);
  return (
    <span
      ref={ref}
      tabIndex={0}
      aria-describedby={at ? id : undefined}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      onKeyDown={(e) => e.key === "Escape" && hide()}
      className={`cursor-help outline-none focus-visible:text-amber ${className}`}
    >
      {children}
      {at && (
        <span
          id={id}
          role="tooltip"
          style={{ left: Math.max(4, at.x), top: at.y }}
          className="pointer-events-none fixed z-50 block w-72 whitespace-normal border border-line-strong bg-[#12151a] px-2 py-1 text-[11px] normal-case leading-4 tracking-normal text-fg shadow-xl"
        >
          {text}
        </span>
      )}
    </span>
  );
}

/** Glossary definition for `term`, filled in with the current settings. */
export function useDefinition(term: Term | undefined): string | undefined {
  const { settings } = usePortfolio();
  if (!term || !settings) return undefined;
  return define(term, {
    lookbackYears: settings.lookbackYears,
    betaMethod: settings.betaMethod,
    benchmark: settings.benchmark,
    riskFreeAnnual: settings.riskFreeAnnual,
  });
}

export function Kpi({
  label,
  value,
  className = "text-fg",
  sub,
  term,
}: {
  label: string;
  value: string;
  className?: string;
  sub?: string;
  /** Glossary entry shown as a tooltip on the label. */
  term?: Term;
}) {
  const definition = useDefinition(term);
  return (
    <div className="min-w-0 border-r border-line px-2 py-1 last:border-r-0">
      <div className="truncate text-[10px] uppercase tracking-wider text-muted">
        {definition ? <Tooltip text={definition}>{label}</Tooltip> : label}
      </div>
      <div className={`truncate text-[15px] font-medium leading-5 ${className}`}>{value}</div>
      {sub && <div className="truncate text-[10px] text-dim">{sub}</div>}
    </div>
  );
}

/** What every headline number on a risk page is based on, e.g. "3Y · constant weights · €1.00M". */
export function useBasis(ticker?: string): string | null {
  const { settings } = usePortfolio();
  if (!settings) return null;
  const notional = `€${(settings.notionalEur / 1e6).toFixed(2)}M notional`;
  return `${settings.lookbackYears}Y · ${ticker ? `${ticker} only` : "constant weights"} · ${notional}`;
}

export function KpiStrip({ children, ticker, showBasis = true }: { children: ReactNode; ticker?: string; showBasis?: boolean }) {
  const computed = useBasis(ticker);
  const basis = showBasis ? computed : null;
  const definition = useDefinition("basis");
  return (
    <div className="border-b border-line bg-panel-2">
      <div className="grid grid-cols-3 sm:grid-cols-4 xl:grid-cols-8">{children}</div>
      {basis && (
        <div className="border-t border-line px-2 text-right text-[10px] leading-4 text-dim" data-testid="basis">
          {definition ? <Tooltip text={definition}>{basis}</Tooltip> : basis}
        </div>
      )}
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

// ---------------------------------------------------------------------------------------
// Segmented control: a row of chips, one selected (an accessible radio group)
// ---------------------------------------------------------------------------------------

export interface SegmentOption<T> {
  id: T;
  label: string;
  title?: string;
}

export function Segmented<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step || e.altKey) return;
    e.preventDefault();
    const next = (i + step + options.length) % options.length;
    onChange(options[next].id);
    refs.current[next]?.focus();
  };
  return (
    <span role="radiogroup" aria-label={label} className="inline-flex border border-line-strong">
      {options.map((o, i) => {
        const on = o.id === value;
        return (
          <button
            key={String(o.id)}
            ref={(el) => {
              refs.current[i] = el;
            }}
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            title={o.title}
            onClick={() => onChange(o.id)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={`px-1.5 text-[10px] leading-4 outline-none focus-visible:ring-1 focus-visible:ring-amber ${on ? "bg-amber text-black" : "text-muted hover:text-amber"}`}
          >
            {o.label}
          </button>
        );
      })}
    </span>
  );
}

/** Switches the estimator for beta, benchmark correlation, tracking error and the correlation matrix. */
export function BetaMethodToggle() {
  const { settings, update } = usePortfolio();
  if (!settings) return null;
  return (
    <Segmented label="Beta method" options={BETA_METHODS} value={settings.betaMethod} onChange={(betaMethod) => update({ betaMethod })} />
  );
}

const LOOKBACK_OPTIONS: SegmentOption<LookbackYears>[] = LOOKBACKS.map((y) => ({
  id: y,
  label: `${y}Y`,
  title: `Risk lookback: ${y} year${y > 1 ? "s" : ""} of daily history`,
}));

/** The global risk lookback (1Y / 3Y / 5Y), recomputed in the browser. */
export function LookbackToggle() {
  const { settings, update } = usePortfolio();
  if (!settings) return null;
  return (
    <Segmented label="Lookback" options={LOOKBACK_OPTIONS} value={settings.lookbackYears} onChange={(lookbackYears) => update({ lookbackYears })} />
  );
}

// ---------------------------------------------------------------------------------------
// Linking
// ---------------------------------------------------------------------------------------

/** A ticker that opens a view of it in the next panel and highlights it in every panel. */
export function TickerLink({ ticker, code = "DATA", className = "" }: { ticker: string; code?: string; className?: string }) {
  const { openInNext, highlight, setHighlight } = useWorkspace();
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        openInNext({ code, ticker });
      }}
      onMouseEnter={() => setHighlight(ticker)}
      onMouseLeave={() => setHighlight(null)}
      onFocus={() => setHighlight(ticker)}
      onBlur={() => setHighlight(null)}
      title={`${code} ${ticker} in the next panel`}
      className={`text-amber underline-offset-2 outline-none hover:underline focus-visible:underline ${highlight === ticker ? "underline" : ""} ${className}`}
    >
      {ticker}
    </button>
  );
}

/** Row class for a table row of `ticker` while it is highlighted somewhere else. */
export function useHighlightClass(ticker: string): string {
  const { highlight } = useWorkspace();
  return highlight === ticker ? "bg-amber/10" : "";
}
