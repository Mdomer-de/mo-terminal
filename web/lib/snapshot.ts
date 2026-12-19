// The web snapshot: built nightly at 22:15 Berlin and served at /data/snapshot.json. When that
// is unavailable (local runs, preview deployments, before the first nightly run) the terminal
// uses the committed fallback built from frozen prices. Either way the demo portfolio opens
// instantly, without waking the API.

import type { Snapshot } from "./types";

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
