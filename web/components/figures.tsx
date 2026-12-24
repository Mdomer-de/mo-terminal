"use client";

// The larger figures and bars of the pages where you try something (What-if, Stress test).

import type { ReactNode } from "react";
import { Tooltip, useDefinition, useFlashOnChange } from "@/components/ui";
import { eur, pct, tone } from "@/lib/format";
import type { Term } from "@/lib/glossary";

export function Figures({ children, label, large = false }: { children: ReactNode; label?: string; large?: boolean }) {
  return (
    <dl aria-label={label} className={`flex flex-wrap gap-y-3 ${large ? "gap-x-8 lg:gap-x-12" : "gap-x-8"}`}>
      {children}
    </dl>
  );
}

export function Figure({ label, value, sub, tone = "text-fg", term, large = false }: { label: string; value: string; sub?: string; tone?: string; term?: Term; large?: boolean }) {
  const definition = useDefinition(term);
  const flash = useFlashOnChange(value);
  return (
    <div>
      <dt className="text-xs text-muted">{definition ? <Tooltip text={definition}>{label}</Tooltip> : label}</dt>
      <dd className={`num font-medium ${large ? "text-lg lg:text-2xl" : "text-lg"} ${tone} ${flash}`}>{value}</dd>
      {sub && <dd className="text-xs text-dim">{sub}</dd>}
    </div>
  );
}

/** A heading with an optional line that explains it. */
export function Heading({ children, means }: { children: ReactNode; means?: string }) {
  return (
    <div>
      <h2 className="text-sm font-semibold">{children}</h2>
      {means && <p className="text-xs text-muted">{means}</p>}
    </div>
  );
}

export interface HoldingAmount {
  ticker: string;
  name: string;
  /** Gain or loss in EUR. */
  amount: number;
  /** The holding's own move, shown beside the amount. */
  move?: number;
  /** Not based on this holding's own prices. */
  estimated?: boolean;
}

/** Gain or loss per holding, in the order given. Lengths share one scale. */
export function HoldingBars({ label, rows }: { label: string; rows: readonly HoldingAmount[] }) {
  const longest = Math.max(...rows.map((r) => Math.abs(r.amount)), 1e-9);
  const columns = rows.some((r) => r.move !== undefined)
    ? "grid-cols-[7.5rem_minmax(0,1fr)_4.5rem_3.75rem] sm:grid-cols-[11rem_minmax(0,1fr)_5rem_4rem]"
    : "grid-cols-[9rem_minmax(0,1fr)_5rem] sm:grid-cols-[11rem_minmax(0,1fr)_5rem]";
  return (
    <ul aria-label={label} className="mt-2">
      {rows.map((r) => (
        <li key={r.ticker} title={r.ticker} className={`grid h-6 items-center gap-3 text-xs ${columns}`}>
          <span className="truncate">
            {r.name}
            {r.estimated && " *"}
          </span>
          <span aria-hidden className={`h-3 min-w-px ${r.amount < 0 ? "bg-down" : "bg-up"}`} style={{ width: `${(Math.abs(r.amount) / longest) * 100}%` }} />
          <span className="num text-right">{eur(r.amount)}</span>
          {r.move !== undefined && <span className={`num text-right ${tone(r.move)}`}>{pct(r.move, 1, true)}</span>}
        </li>
      ))}
    </ul>
  );
}
