"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { pct, tone } from "@/lib/format";
import { define, type GlossaryContext, type Term } from "@/lib/glossary";
import { moveNote } from "@/lib/moves";
import { LOOKBACKS } from "@/lib/settings";
import { usePortfolio, type Resource } from "@/lib/store";
import type { BetaMethod, DataIssue, LastMove, LookbackYears } from "@/lib/types";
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
        <div role="status" className="border border-line-strong bg-raised px-2 py-1 text-fg">
          Waking the risk engine. Free hosting sleeps when idle, so the first request can take
          30–60 seconds.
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
      <div className="max-w-md border border-line-strong border-l-2 border-l-down bg-panel-2 p-3">
        <div className="mb-1 font-medium text-down">This view could not load</div>
        <div className="text-fg">{message}</div>
        {retry && (
          <button onClick={retry} className="mt-2 border border-line-strong px-2 py-0.5 text-fg hover:bg-raised">
            Try again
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
      className={`cursor-help decoration-dim decoration-dotted underline-offset-2 hover:underline focus-visible:underline ${className}`}
    >
      {children}
      {at && (
        <span
          id={id}
          role="tooltip"
          style={{ left: Math.max(4, at.x), top: at.y }}
          className="pointer-events-none fixed z-50 block w-72 whitespace-normal border border-line-strong bg-raised px-2 py-1.5 font-sans text-xs font-normal normal-case tracking-normal text-fg shadow-xl"
        >
          {text}
        </span>
      )}
    </span>
  );
}

/** Glossary definition for `term`, filled in with the current settings. */
export function useDefinition(term: Term | undefined, riskFree?: GlossaryContext["riskFree"]): string | undefined {
  const { settings } = usePortfolio();
  if (!term || !settings) return undefined;
  return define(term, {
    lookbackYears: settings.lookbackYears,
    betaMethod: settings.betaMethod,
    benchmark: settings.benchmark,
    riskFree,
  });
}

/** A placeholder, not a figure: the first real value after it is not a change. */
const PLACEHOLDER = /^[—–-]?$/;

/** Returns the flash class after `value` changes from one figure to another. */
export function useFlashOnChange(value: string): string {
  const previous = useRef(value);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (previous.current === value) return;
    const wasFigure = !PLACEHOLDER.test(previous.current.trim());
    previous.current = value;
    if (wasFigure) setTick((t) => t + 1); // restart the CSS animation
  }, [value]);
  // Alternating two identical animations restarts the flash on every change.
  return tick === 0 ? "" : tick % 2 ? "value-flash" : "value-flash-2";
}

export function Kpi({
  label,
  value,
  className = "text-fg",
  sub,
  term,
  riskFree,
  selected = false,
}: {
  label: string;
  value: string;
  className?: string;
  sub?: string;
  /** The figure the chips currently select: shown in amber. */
  selected?: boolean;
  /** Glossary entry shown as a tooltip on the label. */
  term?: Term;
  /** The rate behind this figure, named in its tooltip (Sharpe and Sortino). */
  riskFree?: GlossaryContext["riskFree"];
}) {
  const definition = useDefinition(term, riskFree);
  const flash = useFlashOnChange(value);
  return (
    <div className="min-w-0 bg-panel-2 px-2 py-1" data-selected={selected || undefined}>
      <div className="truncate text-2xs text-muted">
        {definition ? <Tooltip text={definition}>{label}</Tooltip> : label}
      </div>
      {/* 14px figures in a quarter panel, 20px once the panel is wide (maximised or 2-up). */}
      <div className={`num truncate text-sm font-medium @min-[1000px]:text-lg ${flash} ${selected ? "text-amber" : className}`}>{value}</div>
      {sub && <div className="truncate text-2xs text-dim">{sub}</div>}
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

export function KpiStrip({
  children,
  ticker,
  showBasis = true,
  basis: own,
  basisTerm = "basis",
}: {
  children: ReactNode;
  ticker?: string;
  showBasis?: boolean;
  /** A basis of the page's own (e.g. the Portfolio page's buy-and-hold) instead of the risk pages'. */
  basis?: string;
  basisTerm?: Term;
}) {
  const computed = useBasis(ticker);
  const basis = own ?? (showBasis ? computed : null);
  const definition = useDefinition(basisTerm);
  return (
    <div className="@container border-b border-line bg-line">
      {/* Columns follow the panel's own width, not the window's: a quarter panel gets 2–4. */}
      <div className="grid grid-cols-2 gap-px @min-[320px]:grid-cols-4 @min-[600px]:grid-cols-8">{children}</div>
      {basis && (
        <div className="mt-px bg-panel-2 px-2 text-right text-2xs text-dim" data-testid="basis">
          {definition ? <Tooltip text={definition}>{basis}</Tooltip> : basis}
        </div>
      )}
    </div>
  );
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex min-h-7 items-center justify-between gap-3 border-b border-line px-2 py-1">
      <span className="truncate text-xs font-medium text-fg">{children}</span>
      {right && <span className="flex min-w-0 shrink items-center truncate text-2xs text-muted">{right}</span>}
    </div>
  );
}

/** A latest price change. One that covers several trading days says so ("+4.14% 4D"); one that
 *  is unknown because prices are missing shows a dash instead of a misleading 0%. */
export function DayChange({ value, move }: { value: number; move?: LastMove }) {
  const change = <span className={tone(value)}>{pct(value, 2, true)}</span>;
  const note = moveNote(move);
  if (!move || !note) return change;
  return (
    <Tooltip text={note}>
      {move.sessions === 0 ? (
        <span className="text-muted">—</span>
      ) : (
        <>
          {change} <span className="text-2xs text-muted">{move.sessions}D</span>
        </>
      )}
    </Tooltip>
  );
}

const SEVERITY: Record<DataIssue["severity"], string> = {
  error: "text-down",
  warning: "text-fg",
  info: "text-muted",
};

export function IssueList({ issues }: { issues: DataIssue[] }) {
  if (issues.length === 0)
    return <div className="px-2 py-1 text-muted">No data quality issues.</div>;
  return (
    <ul className="divide-y divide-line">
      {issues.map((i, k) => (
        <li key={k} className="flex gap-2 px-2 py-1">
          <span className={`w-14 shrink-0 ${SEVERITY[i.severity]}`}>{i.severity}</span>
          <span className="num w-28 shrink-0 truncate text-fg">{i.ticker}</span>
          <span className="text-muted">{i.message}</span>
        </li>
      ))}
    </ul>
  );
}

export function SubjectNote({ ticker, report }: { ticker?: string; report: { start: string; end: string; observations: number; benchmark: string } }) {
  return (
    <span className="hidden truncate @min-[760px]/panel:inline" title={`${ticker ?? "Portfolio"}, ${report.start} to ${report.end}, ${report.observations} trading days, vs ${report.benchmark}, in EUR`}>
      {ticker ?? "Portfolio"} · {report.start} → {report.end} · {report.observations} trading days · vs {report.benchmark}
    </span>
  );
}

export const BETA_METHODS: { id: BetaMethod; label: string; title: string }[] = [
  { id: "daily", label: "Daily", title: "OLS on daily returns. Biased towards zero when markets close at different times." },
  { id: "weekly", label: "Weekly", title: "OLS on Friday-to-Friday returns. Default: removes most of the closing-time bias." },
  { id: "dimson", label: "Dimson", title: "Daily returns with one lead and one lag of the benchmark (Dimson 1979)." },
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
    <span role="radiogroup" aria-label={label} className="inline-flex shrink-0 border border-line-strong">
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
            className={`num px-1.5 text-2xs ${on ? "bg-raised text-amber shadow-[inset_0_-1px_0_var(--amber)]" : "text-muted hover:text-fg"}`}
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

/** A ticker that opens a view of it (in the next panel, or on its page) and is highlighted everywhere. */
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
      title={`Open ${code} ${ticker}`}
      className={`num text-fg decoration-amber underline-offset-2 hover:underline ${highlight === ticker ? "underline" : ""} ${className}`}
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
