// Pure helpers for the Portfolio and What-if pages: allocation groups, table sorting and
// savings-plan inputs. Kept free of React so they are unit-tested directly.

import type { Position } from "@/lib/quant/positions";
import { DEFAULTS } from "@/lib/settings";
import type { SecurityInfo } from "@/lib/types";

export const UNCLASSIFIED = "Unclassified";

/** Chart axis label in EUR: €2.4M, €900K, €45K, €800. */
export function axisEur(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e6) return `€${+(v / 1e6).toFixed(2)}M`;
  if (a >= 1e3) return `€${+(v / 1e3).toFixed(1)}K`;
  return `€${Math.round(v)}`;
}

export type AllocationDim = "holding" | "sector" | "country" | "currency" | "asset_class";

export const ALLOCATION_DIMS: { id: AllocationDim; label: string }[] = [
  { id: "holding", label: "HOLDING" },
  { id: "sector", label: "SECTOR" },
  { id: "country", label: "COUNTRY" },
  { id: "currency", label: "CCY" },
  { id: "asset_class", label: "ASSET CLASS" },
];

/** Colour slots for named slices (the validated chart series); the rest fold into "Other". */
export const NAMED_SLICES = 5;
export const OTHER = "Other";

export interface AllocationGroup {
  key: string;
  value: number;
  weight: number;
  tickers: string[];
}

export const info = (securities: Record<string, SecurityInfo> | undefined, ticker: string): SecurityInfo =>
  securities?.[ticker] ?? { name: ticker, sector: UNCLASSIFIED, country: UNCLASSIFIED, asset_class: UNCLASSIFIED };

export function groupKey(p: Position, dim: AllocationDim, securities?: Record<string, SecurityInfo>): string {
  if (dim === "holding") return p.ticker;
  if (dim === "currency") return p.currency;
  return info(securities, p.ticker)[dim];
}

/** Value by group, largest first (ties by name, so the order never flickers). */
export function groupAllocation(positions: Position[], dim: AllocationDim, securities?: Record<string, SecurityInfo>): AllocationGroup[] {
  const total = positions.reduce((s, p) => s + p.value_eur, 0);
  const groups = new Map<string, AllocationGroup>();
  for (const p of positions) {
    const key = groupKey(p, dim, securities);
    const g = groups.get(key) ?? { key, value: 0, weight: 0, tickers: [] };
    g.value += p.value_eur;
    g.tickers.push(p.ticker);
    groups.set(key, g);
  }
  return [...groups.values()]
    .map((g) => ({ ...g, weight: g.value / total }))
    .sort((a, b) => b.value - a.value || a.key.localeCompare(b.key));
}

/** The donut's slices: up to NAMED_SLICES coloured groups, then one grey "Other". */
export function slices(groups: AllocationGroup[]): AllocationGroup[] {
  if (groups.length <= NAMED_SLICES) return groups;
  const rest = groups.slice(NAMED_SLICES);
  return [
    ...groups.slice(0, NAMED_SLICES),
    {
      key: OTHER,
      value: rest.reduce((s, g) => s + g.value, 0),
      weight: rest.reduce((s, g) => s + g.weight, 0),
      tickers: rest.flatMap((g) => g.tickers),
    },
  ];
}

// --- Holdings table ---------------------------------------------------------------------

export type SortKey =
  | "ticker"
  | "name"
  | "sector"
  | "currency"
  | "shares"
  | "price_eur"
  | "value_eur"
  | "weight"
  | "target_weight"
  | "drift"
  | "pnl_eur"
  | "pnl_pct"
  | "day_change_pct";

export interface SortState {
  key: SortKey;
  desc: boolean;
}

export const drift = (p: Position) => p.weight - p.target_weight;

function sortValue(p: Position, key: SortKey, securities?: Record<string, SecurityInfo>): number | string {
  switch (key) {
    case "name":
      return info(securities, p.ticker).name;
    case "sector":
      return info(securities, p.ticker).sector;
    case "drift":
      return drift(p);
    default:
      return p[key];
  }
}

export function sortPositions(positions: Position[], sort: SortState, securities?: Record<string, SecurityInfo>): Position[] {
  const dir = sort.desc ? -1 : 1;
  return [...positions].sort((a, b) => {
    const x = sortValue(a, sort.key, securities);
    const y = sortValue(b, sort.key, securities);
    const c = typeof x === "string" && typeof y === "string" ? x.localeCompare(y) : (x as number) - (y as number);
    return c * dir || a.ticker.localeCompare(b.ticker);
  });
}

/** Text columns sort A→Z first; numbers largest first. */
export const firstDirectionDesc = (key: SortKey) => !["ticker", "name", "sector", "currency"].includes(key);

// --- What-if inputs ---------------------------------------------------------------------

export const WHATIF_MAX_YEARS = 10;

export interface WhatIfForm {
  start: string;
  end: string;
  lumpSum: string;
  monthly: string;
}

/** An amount as people type it: "10,000" and "10.000" are both ten thousand, "99,50" is 99.5.
 *  Empty counts as zero; NaN when it is not an amount. */
export function parseAmount(text: string): number {
  const t = text.replace(/[\s€]/g, "");
  if (t === "") return 0;
  if (/^-?\d{1,3}(,\d{3})+$/.test(t) || /^-?\d{1,3}(\.\d{3})+$/.test(t)) return Number(t.replace(/[.,]/g, ""));
  return /^-?\d+([.,]\d*)?$/.test(t) ? Number(t.replace(",", ".")) : NaN;
}

/** Earliest start the engine accepts: ten years before `latest` (ISO dates). */
export function earliestStart(latest: string): string {
  const d = new Date(`${latest}T00:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() - WHATIF_MAX_YEARS);
  return d.toISOString().slice(0, 10);
}

/** First problem with the inputs, in plain words, or null when the plan can run. */
export function validateWhatIf(f: WhatIfForm, latest: string): string | null {
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  if (!iso.test(f.start) || Number.isNaN(Date.parse(f.start))) return "Choose a start date.";
  if (!iso.test(f.end) || Number.isNaN(Date.parse(f.end))) return "Choose an end date.";
  if (f.end > latest) return `The end date must be on or before ${latest}, the latest close.`;
  if (f.start >= f.end) return "The start date must be before the end date.";
  if (f.start < earliestStart(f.end)) return `The period can be at most ${WHATIF_MAX_YEARS} years.`;
  const lump = parseAmount(f.lumpSum);
  const monthly = parseAmount(f.monthly);
  if (!Number.isFinite(lump) || lump < 0) return "The lump sum must be zero or a positive amount.";
  if (!Number.isFinite(monthly) || monthly < 0) return "The monthly amount must be zero or a positive amount.";
  if (lump === 0 && monthly === 0) return "Enter a lump sum, a monthly amount, or both.";
  if (lump > 1e9) return "The lump sum can be at most €1 billion.";
  if (monthly > 1e7) return "The monthly amount can be at most €10 million.";
  return null;
}

/** The benchmark in everyday words, or its ticker when the visitor chose another one. */
export const benchmarkName = (ticker: string): string => (ticker === DEFAULTS.benchmark ? "world stocks" : ticker);
export const sentenceCase = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
