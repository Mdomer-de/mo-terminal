// Wording for price changes that do not cover exactly one trading day (engine/data/gaps.py).

import type { LastMove } from "./types";

/** Why a change is not a one-day move; null for a normal one (or when the data predates the check). */
export function moveNote(move?: LastMove): string | null {
  if (!move || move.sessions === 1) return null;
  if (move.sessions === 0) return `No price since ${move.price_date}, so the latest daily change is unknown.`;
  return `Covers ${move.sessions} trading days: the data source had no prices in between.`;
}

/** One line for the portfolio's "Today" figure: which holdings distort it, or null. */
export function todayNote(tickers: string[], moves: Record<string, LastMove> = {}): string | null {
  const groups = new Map<string, string[]>();
  for (const t of tickers) {
    const move = moves[t];
    if (!move || move.sessions === 1) continue;
    const what = move.sessions === 0 ? `no price since ${move.price_date}` : `change covers ${move.sessions} trading days`;
    groups.set(what, [...(groups.get(what) ?? []), t]);
  }
  if (groups.size === 0) return null;
  const parts = [...groups].map(([what, names]) => `${names.join(", ")} (${what})`);
  return `Today is not a clean one-day change: ${parts.join("; ")}.`;
}
