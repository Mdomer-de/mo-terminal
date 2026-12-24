// The web snapshot: built nightly at 22:15 Berlin and served at /data/snapshot.json. When that
// is unavailable (local runs, preview deployments, before the first nightly run) the terminal
// uses the committed fallback built from frozen prices. Either way the demo portfolio, any mix of its
// holdings and each one alone open instantly, without waiting for the API.

import type { Dataset, Snapshot } from "./types";

export const SNAPSHOT_URL = "/data/snapshot.json";
export const FALLBACK_URL = "/data/snapshot.fallback.json";
/** A nightly snapshot older than this (weekend plus a holiday) is treated as stale. */
export const MAX_SNAPSHOT_AGE_DAYS = 4;
const DAY_MS = 86_400_000;

function isSnapshot(x: unknown): x is Snapshot {
  const s = x as Partial<Snapshot> | null;
  return (
    !!s &&
    s.schema === 1 &&
    Array.isArray(s.demo?.holdings) &&
    s.demo.holdings.length > 0 &&
    Array.isArray(s.dataset?.dates) &&
    Array.isArray(s.monte_carlo)
  );
}

async function fetchSnapshot(url: string): Promise<Snapshot | null> {
  try {
    const res = await fetch(url, { cache: "no-cache" });
    if (!res.ok) return null;
    const body: unknown = await res.json();
    return isSnapshot(body) ? body : null;
  } catch {
    return null;
  }
}

let pending: Promise<Snapshot> | null = null;

/** Load the snapshot once per page: nightly first, then the committed fallback. */
export function loadSnapshot(): Promise<Snapshot> {
  pending ??= (async () => {
    const snap = (await fetchSnapshot(SNAPSHOT_URL)) ?? (await fetchSnapshot(FALLBACK_URL));
    if (!snap) {
      pending = null; // allow a retry
      throw new Error("Snapshot unavailable");
    }
    // Numbers computed from it are labelled SNAPSHOT, not the source it was built from.
    return { ...snap, dataset: { ...snap.dataset, data_source: "SNAPSHOT" } };
  })();
  return pending;
}

/** Stale = the committed fallback, or a nightly snapshot whose last price is days old. */
export function isStale(snap: Snapshot, now: Date): boolean {
  if (snap.kind === "fallback") return true;
  return now.getTime() - Date.parse(snap.dataset.end) > MAX_SNAPSHOT_AGE_DAYS * DAY_MS;
}

/** Same holdings and benchmark as the snapshot's demo portfolio (weights to 1e-9). */
export function isDemoPortfolio(
  snap: Snapshot,
  holdings: readonly { ticker: string; weight: number }[],
  benchmark: string,
): boolean {
  const demo = snap.demo.holdings;
  const total = holdings.reduce((s, h) => s + h.weight, 0);
  return (
    benchmark.toUpperCase() === snap.demo.benchmark &&
    holdings.length === demo.length &&
    holdings.every((h, i) => h.ticker.toUpperCase() === demo[i].ticker && Math.abs(h.weight / total - demo[i].weight) < 1e-9)
  );
}

const cutouts = new WeakMap<Snapshot, Map<string, Dataset | null>>();
const MAX_CUTOUTS = 24;

/** The dataset for `holdings` out of the saved prices, exactly as the engine would build it, so
 *  nobody waits for the engine to see an example holding or the example with other weights.
 *  Null when a price is missing: then only the engine can answer. Same list, same object. */
export function savedDataset(
  snap: Snapshot,
  holdings: readonly { ticker: string; weight: number }[],
  benchmark: string,
): Dataset | null {
  if (isDemoPortfolio(snap, holdings, benchmark)) return snap.dataset;
  let known = cutouts.get(snap);
  if (!known) cutouts.set(snap, (known = new Map()));
  const key = JSON.stringify([holdings.map((h) => [h.ticker, h.weight]), benchmark]);
  let ds = known.get(key);
  if (ds === undefined) {
    if (known.size >= MAX_CUTOUTS) known.delete(known.keys().next().value as string);
    known.set(key, (ds = cutOut(snap.dataset, holdings, benchmark.toUpperCase())));
  }
  return ds;
}

function cutOut(all: Dataset, holdings: readonly { ticker: string; weight: number }[], benchmark: string): Dataset | null {
  const tickers = holdings.map((h) => h.ticker.toUpperCase());
  const columns = [...new Set([...tickers, benchmark])];
  if (new Set(tickers).size !== tickers.length || !holdings.every((h) => h.weight > 0)) return null;
  if (!tickers.length || !columns.every((c) => all.prices[c])) return null;
  if (all.holding_period?.limited_by.length) return null; // another list could reach further back

  // The engine only has days on which one of these markets traded. On any other day the saved
  // prices are all carried forward unchanged.
  const kept = all.dates.flatMap((_, i) => (i === 0 || columns.some((c) => all.prices[c][i] !== all.prices[c][i - 1]) ? [i] : []));
  const dates = kept.map((i) => all.dates[i]);
  const from = (day: string) => dates.find((d) => d >= day) ?? day;
  const pick = <T,>(record: Record<string, T>, keys: string[]) => Object.fromEntries(keys.filter((k) => k in record).map((k) => [k, record[k]]));
  const about = <T extends { ticker: string }>(notes: T[]) => notes.filter((n) => n.ticker === "PORTFOLIO" || columns.includes(n.ticker));
  const total = holdings.reduce((s, h) => s + h.weight, 0);

  return {
    ...all,
    benchmark,
    tickers,
    weights: Object.fromEntries(holdings.map((h, i) => [tickers[i], h.weight / total])),
    currencies: pick(all.currencies, tickers),
    sources: pick(all.sources, columns),
    dates,
    prices: Object.fromEntries(columns.map((c) => [c, kept.map((i) => all.prices[c][i])])),
    last_moves: all.last_moves && pick(all.last_moves, columns),
    windows: all.windows.map((w) => ({ ...w, start: from(w.start), issues: about(w.issues) })),
    issues: all.issues && about(all.issues),
    holding_period: all.holding_period && { ...all.holding_period, start: from(all.holding_period.start) },
    securities: all.securities && pick(all.securities, tickers),
    risk_free: all.risk_free && { ...all.risk_free, rates: kept.map((i) => all.risk_free!.rates[i]) },
  };
}
