"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { api, ApiError } from "./api";
import { anyMarketOpen } from "./marketClock";
import { buildPositions, sinceLaunch, type PortfolioPositions, type SinceLaunch } from "./quant/positions";
import { buildRiskReport } from "./quant/report";
import { covers, simulate, type Plan } from "./quant/whatif";
import { isDemoPortfolio, isStale, loadSnapshot, savedDataset } from "./snapshot";
import { DEFAULTS, restoreSettings, type PortfolioSettings } from "./settings";
import type {
  Dataset,
  DatasetRequest,
  Holding,
  LookbackYears,
  MonteCarlo,
  RiskReport,
  Security,
  Snapshot,
  StressReplays,
  StressSensitivities,
  FactorModel,
  WhatIf,
  WhatIfRequest,
} from "./types";
import { PORTFOLIO_KEY, readVisit, saveVisit } from "./visit";

// ---------------------------------------------------------------------------------------
// Portfolio settings (kept while the browser tab is open)
// ---------------------------------------------------------------------------------------

interface PortfolioContextValue {
  settings: PortfolioSettings | null;
  update: (patch: Partial<PortfolioSettings>) => void;
  resetToDemo: () => Promise<void>;
  loadError: string | null;
}

const PortfolioContext = createContext<PortfolioContextValue | null>(null);

export function PortfolioProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<PortfolioSettings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const resetToDemo = useCallback(async () => {
    try {
      // The snapshot carries the demo portfolio, so a first visit never waits for the engine.
      const holdings = await loadSnapshot()
        .then((snap) => snap.demo.holdings)
        .catch(async () => (await api.demoPortfolio()).holdings);
      setSettings({ ...DEFAULTS, holdings });
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Could not load demo portfolio");
    }
  }, []);

  useEffect(() => {
    const stored = restoreSettings(readVisit(PORTFOLIO_KEY));
    if (stored) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrate from browser storage once
      setSettings(stored);
    } else {
      void resetToDemo();
    }
  }, [resetToDemo]);

  // While the engine is unreachable, keep trying in the background so the
  // terminal recovers by itself as soon as the API comes back.
  useEffect(() => {
    if (!loadError || settings) return;
    const id = setInterval(() => void resetToDemo(), 5000);
    return () => clearInterval(id);
  }, [loadError, settings, resetToDemo]);

  useEffect(() => {
    if (settings) saveVisit(PORTFOLIO_KEY, settings);
  }, [settings]);

  const update = useCallback(
    (patch: Partial<PortfolioSettings>) => setSettings((s) => (s ? { ...s, ...patch } : s)),
    [],
  );

  const value = useMemo(
    () => ({ settings, update, resetToDemo, loadError }),
    [settings, update, resetToDemo, loadError],
  );
  return <PortfolioContext.Provider value={value}>{children}</PortfolioContext.Provider>;
}

export function usePortfolio(): PortfolioContextValue {
  const ctx = useContext(PortfolioContext);
  if (!ctx) throw new Error("usePortfolio must be used inside PortfolioProvider");
  return ctx;
}

// ---------------------------------------------------------------------------------------
// Request cache: one in-flight/settled request per key, shared across panels
// ---------------------------------------------------------------------------------------

type Entry<T> =
  | { state: "loading"; promise: Promise<unknown> }
  | { state: "ready"; data: T; at: number }
  | { state: "error"; error: string; at: number; retryMs: number | null };

const cache = new Map<string, Entry<unknown>>();
const listeners = new Set<() => void>();
const TTL_MS = 10 * 60 * 1000;

function notify() {
  listeners.forEach((l) => l());
}

function load<T>(key: string, fetcher: () => Promise<T>) {
  const existing = cache.get(key);
  if (existing && (existing.state === "loading" || Date.now() - existing.at < TTL_MS)) return;
  const promise = fetcher()
    .then((data) => cache.set(key, { state: "ready", data, at: Date.now() }))
    .catch((e: unknown) =>
      cache.set(key, {
        state: "error",
        error: e instanceof Error ? e.message : "Request failed",
        at: Date.now(),
        retryMs: e instanceof ApiError ? RETRY_MS[e.status] ?? null : null,
      }),
    )
    .finally(notify);
  cache.set(key, { state: "loading", promise });
  notify();
}

/** Transient failures retried automatically: engine unreachable (0), endpoint not deployed
 *  yet (404, during a release) and rate-limited (429). */
const RETRY_MS: Record<number, number> = { 0: 5000, 404: 15_000, 429: 20_000 };

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export type Resource<T> =
  | { status: "loading" }
  | { status: "ready"; data: T }
  | { status: "error"; error: string; retry: () => void };

function useResource<T>(key: string | null, fetcher: () => Promise<T>): Resource<T> {
  const entry = useSyncExternalStore(
    subscribe,
    () => (key ? cache.get(key) : undefined),
    () => undefined,
  ) as Entry<T> | undefined;

  useEffect(() => {
    if (key) load(key, fetcher);
    // fetcher identity is derived from key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // Engine unreachable or rate-limited: retry quietly. Real errors (bad ticker etc.) stay put.
  const retryMs = entry?.state === "error" ? entry.retryMs : null;
  useEffect(() => {
    if (!key || retryMs == null) return;
    const id = setTimeout(() => {
      cache.delete(key);
      load(key, fetcher);
    }, retryMs);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, retryMs, entry]);

  if (!key || !entry || entry.state === "loading") return { status: "loading" };
  if (entry.state === "error")
    return {
      status: "error",
      error: entry.error,
      retry: () => {
        cache.delete(key);
        load(key, fetcher);
      },
    };
  return { status: "ready", data: entry.data };
}

// ---------------------------------------------------------------------------------------
// Risk reports: computed in the browser from one dataset download
// ---------------------------------------------------------------------------------------

/** Clean EUR prices over the whole history of a portfolio: fetched once, then every lookback,
 *  method, notional and risk-free setting is computed locally. */
function useDataset(body: DatasetRequest | null): Resource<Dataset> {
  const key = body ? `dataset:${JSON.stringify(body)}` : null;
  return useResource(key, () => api.dataset(body as DatasetRequest));
}

/** The nightly snapshot (or the committed fallback): loaded once per page. */
export function useSnapshot(): Resource<Snapshot> {
  return useResource("snapshot", loadSnapshot);
}

/** Upcoming exchange holidays from the snapshot (undefined until it has loaded). */
export function useHolidays(): Snapshot["holidays"] | undefined {
  const snapshot = useSnapshot();
  return snapshot.status === "ready" ? snapshot.data.holidays : undefined;
}

const MINUTE_MS = 60_000;

/** Does the browser need live data? Yes while XETRA or NYSE is in session or when the
 *  snapshot is out of date; re-checked every minute. Null until the page has mounted. */
function useLiveDataWanted(snap: Snapshot | null): boolean | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const id = setInterval(tick, MINUTE_MS);
    return () => clearInterval(id);
  }, []);
  return useMemo(() => {
    if (now == null) return null;
    const at = new Date(now);
    return anyMarketOpen(at, snap?.holidays) || (!!snap && isStale(snap, at));
  }, [now, snap]);
}

/** Monte Carlo VaR: the one heavy job left on the server, requested once the data is in. */
function useMonteCarlo(body: DatasetRequest | null, years: LookbackYears): Resource<MonteCarlo> {
  const key = body ? `mc:${JSON.stringify({ ...body, lookback_years: years })}` : null;
  return useResource(key, () => api.monteCarlo({ ...(body as DatasetRequest), lookback_years: years }));
}

/** Name of the performance measure around each browser recompute (read by the speed test). */
export const RECOMPUTE_MEASURE = "mo:recompute";
const REPORT_CACHE_SIZE = 24;
const reportCache = new WeakMap<Dataset, Map<string, RiskReport>>();

function deriveReport(
  ds: Dataset,
  settings: PortfolioSettings,
  mc: MonteCarlo | null,
  mcPending: boolean,
): RiskReport {
  const s = {
    lookbackYears: settings.lookbackYears,
    betaMethod: settings.betaMethod,
    notionalEur: settings.notionalEur,
    riskFreeAnnual: settings.riskFreeManual,
  };
  const key = JSON.stringify([s, mc ? "mc" : mcPending ? "pending" : "none"]);
  let byKey = reportCache.get(ds);
  if (!byKey) reportCache.set(ds, (byKey = new Map()));
  const hit = byKey.get(key);
  if (hit) return hit;
  performance.mark(`${RECOMPUTE_MEASURE}:start`);
  const report = buildRiskReport(ds, s, mc, mcPending);
  performance.measure(RECOMPUTE_MEASURE, `${RECOMPUTE_MEASURE}:start`);
  byKey.set(key, report);
  if (byKey.size > REPORT_CACHE_SIZE) byKey.delete(byKey.keys().next().value as string);
  return report;
}

interface Source {
  dataset: Resource<Dataset>;
  mc: Resource<MonteCarlo>;
}

/** The data behind a report: the saved prices for the demo portfolio, any mix of its holdings or one
 *  of them, until live data is in (if it is needed at all); otherwise the engine's dataset. */
function useSource(ticker?: string): Source {
  const { settings } = usePortfolio();
  const holdingsKey = settings ? JSON.stringify(ticker ? [{ ticker, weight: 1 }] : settings.holdings) : null;
  const body = useMemo<DatasetRequest | null>(
    () => (holdingsKey && settings ? { holdings: JSON.parse(holdingsKey) as Holding[], benchmark: settings.benchmark } : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- body identity follows its content
    [holdingsKey, settings?.benchmark],
  );
  const years = settings?.lookbackYears ?? DEFAULTS.lookbackYears;

  // Live data is fetched only while a market is open, the snapshot is out of date or a price is
  // not in it.
  const snapshot = useSnapshot();
  const snap = snapshot.status === "ready" ? snapshot.data : null;
  const liveWanted = useLiveDataWanted(snap);
  const settled = snapshot.status !== "loading" && liveWanted != null;
  const saved = useMemo(() => (snap && body ? savedDataset(snap, body.holdings, body.benchmark) : null), [snap, body]);
  const demo = !!saved && saved === snap?.dataset;
  const wantLive = settled && (!saved || !!liveWanted);

  const live = useDataset(wantLive ? body : null);
  const liveReady = live.status === "ready";
  // Monte Carlo is saved for the demo portfolio only: for other mixes that one number follows.
  const liveMc = useMonteCarlo(liveReady || (saved && !demo) ? body : null, years);

  return useMemo<Source>(() => {
    const snapMc = demo && !liveReady ? snap?.monte_carlo.find((m) => m.lookback_years === years) : undefined;
    return {
      dataset: saved && !liveReady ? { status: "ready", data: saved } : live,
      mc: snapMc ? { status: "ready", data: snapMc } : liveMc,
    };
  }, [saved, demo, liveReady, snap, years, live, liveMc]);
}

/** The portfolio's dataset (snapshot or live), for views that compute their own
 *  statistics, such as PAIR. */
export function usePortfolioDataset(): Resource<Dataset> {
  return useSource().dataset;
}

/** Dataset that holds `ticker`: the portfolio's when it is one of its holdings (no extra
 *  download), otherwise one of its own. */
export function useDatasetWith(ticker?: string): Resource<Dataset> {
  const { settings } = usePortfolio();
  const held = !ticker || !!settings?.holdings.some((h) => h.ticker.toUpperCase() === ticker);
  return useSource(held ? undefined : ticker).dataset;
}

/** Datasets that together reach back to `since`. A holding with a short history makes every price
 *  of the portfolio start late; the datasets without such holdings follow, most holdings first. */
export function useDatasetsSince(since: string, ticker?: string): Resource<readonly Dataset[]> {
  const { settings } = usePortfolio();
  const dataset = useDatasetWith(ticker);
  const young = dataset.status === "ready" && !ticker ? withoutYoungest(dataset.data, since, settings?.holdings ?? []) : null;
  const key = young && settings ? JSON.stringify({ holdings: young, benchmark: settings.benchmark } satisfies DatasetRequest) : null;
  const older = useResource(key ? `since:${since}:${key}` : null, () => datasetsSince(since, JSON.parse(key as string) as DatasetRequest));
  return useMemo<Resource<readonly Dataset[]>>(() => {
    if (dataset.status !== "ready") return dataset;
    if (key && older.status === "loading") return { status: "loading" };
    return { status: "ready", data: [dataset.data, ...(older.status === "ready" ? older.data : [])] };
  }, [dataset, key, older]);
}

/** The holdings left when those that force a start after `since` are dropped; null if none is. */
function withoutYoungest(ds: Dataset, since: string, holdings: readonly Holding[]): Holding[] | null {
  const late = ds.holding_period?.limited_by ?? [];
  if (ds.dates[0] <= since) return null;
  const rest = holdings.filter((h) => h.weight > 0 && !late.includes(h.ticker.toUpperCase()));
  return rest.length > 0 && rest.length < holdings.length ? rest : null;
}

async function datasetsSince(since: string, body: DatasetRequest): Promise<Dataset[]> {
  const ds = await api.dataset(body);
  const rest = withoutYoungest(ds, since, body.holdings);
  return rest ? [ds, ...(await datasetsSince(since, { ...body, holdings: rest }).catch(() => []))] : [ds];
}

/** Risk report for the portfolio, or for a single ticker when `ticker` is given. */
export function useRiskReport(ticker?: string): Resource<RiskReport> {
  const { settings } = usePortfolio();
  const { dataset, mc } = useSource(ticker);

  return useMemo<Resource<RiskReport>>(() => {
    if (dataset.status !== "ready" || !settings) return dataset.status === "error" ? dataset : { status: "loading" };
    try {
      const mcData = mc.status === "ready" ? mc.data : null;
      return { status: "ready", data: deriveReport(dataset.data, settings, mcData, mc.status === "loading") };
    } catch (e) {
      return { status: "error", error: e instanceof Error ? e.message : "Could not compute the report", retry: () => {} };
    }
  }, [dataset, mc, settings]);
}

export function useSecurity(ticker: string): Resource<Security> {
  const { settings } = usePortfolio();
  const key = settings
    ? `sec:${ticker}:${settings.lookbackYears}:${settings.benchmark}:${settings.betaMethod}`
    : null;
  return useResource(key, () =>
    api.security(
      ticker,
      settings?.lookbackYears ?? DEFAULTS.lookbackYears,
      settings?.benchmark ?? DEFAULTS.benchmark,
      settings?.betaMethod ?? DEFAULTS.betaMethod,
    ),
  );
}

// ---------------------------------------------------------------------------------------
// Portfolio page: buy-and-hold positions
// ---------------------------------------------------------------------------------------

export interface PortfolioState {
  dataset: Dataset;
  positions: PortfolioPositions;
}

const positionsCache = new WeakMap<Dataset, Map<number, PortfolioPositions>>();

/** The example's results since launch; null for any other portfolio, and before there are any. */
export function useSinceLaunch(ds: Dataset | null): SinceLaunch | null {
  const { settings } = usePortfolio();
  const snapshot = useSnapshot();
  return useMemo(() => {
    if (!ds || !settings || snapshot.status !== "ready" || !isDemoPortfolio(snapshot.data, settings.holdings, settings.benchmark)) return null;
    return ds.tickers.length === settings.holdings.length ? sinceLaunch(ds) : null; // not with a holding left out
  }, [ds, settings, snapshot]);
}

/** Positions bought at inception with `settings.investedEur`, valued on the latest close. */
export function usePositions(): Resource<PortfolioState> {
  const { settings } = usePortfolio();
  const dataset = useSource().dataset;
  return useMemo<Resource<PortfolioState>>(() => {
    if (dataset.status !== "ready" || !settings) return dataset.status === "error" ? dataset : { status: "loading" };
    try {
      let byAmount = positionsCache.get(dataset.data);
      if (!byAmount) positionsCache.set(dataset.data, (byAmount = new Map()));
      let positions = byAmount.get(settings.investedEur);
      if (!positions) byAmount.set(settings.investedEur, (positions = buildPositions(dataset.data, settings.investedEur)));
      return { status: "ready", data: { dataset: dataset.data, positions } };
    } catch (e) {
      return { status: "error", error: e instanceof Error ? e.message : "Could not value the portfolio", retry: () => {} };
    }
  }, [dataset, settings]);
}

// ---------------------------------------------------------------------------------------
// Stress testing: each holding's path through past crises, and its links to the markets
// ---------------------------------------------------------------------------------------

/** Some holdings' replays out of a portfolio's. */
function onlyTickers(all: StressReplays, tickers: readonly string[]): StressReplays {
  const keep = new Set([...tickers, all.benchmark]);
  return {
    ...all,
    replays: all.replays.map((r) => ({
      ...r,
      holdings: r.holdings.filter((h) => tickers.includes(h.ticker)),
      issues: r.issues.filter((i) => keep.has(i.ticker)),
    })),
  };
}

const stressedTickers = (settings: PortfolioSettings | null, ticker?: string): string[] =>
  ticker ? [ticker] : (settings?.holdings ?? []).filter((h) => h.weight > 0).map((h) => h.ticker.toUpperCase());

/** Crisis replays for the portfolio or one ticker. Past crises do not change, so any mix of demo
 *  holdings always uses the snapshot. Otherwise the engine gets the tickers only: weights stay
 *  in the browser, and changing them needs no new request. */
export function useStress(ticker?: string): Resource<StressReplays> {
  const { settings } = usePortfolio();
  const snapshot = useSnapshot();
  const all = snapshot.status === "ready" ? snapshot.data.stress : undefined;
  const id = stressedTickers(settings, ticker).join(",");
  const sameBenchmark = settings?.benchmark.toUpperCase() === all?.benchmark;
  const saved = useMemo(() => {
    const tickers = id.split(",");
    const complete = all && sameBenchmark && all.replays.every((r) => tickers.every((t) => r.holdings.some((h) => h.ticker === t)));
    return complete ? onlyTickers(all, tickers) : null;
  }, [all, id, sameBenchmark]);

  const wanted = settings && !saved && snapshot.status !== "loading";
  const tickers = id.split(",");
  const key = wanted ? `stress:${JSON.stringify([tickers, settings.benchmark])}` : null;
  const live = useResource(key, () =>
    api.stressReplays({ holdings: tickers.map((t) => ({ ticker: t, weight: 1 })), benchmark: settings?.benchmark ?? DEFAULTS.benchmark }),
  );
  return useMemo<Resource<StressReplays>>(
    () => (saved ? { status: "ready", data: saved } : live),
    [saved, live],
  );
}

/** Links to shares, rates and the dollar for the portfolio or one ticker. They do not depend on
 *  weights or benchmark, so the snapshot serves any mix of demo holdings. */
export function useSensitivities(ticker?: string): Resource<StressSensitivities> {
  const { settings } = usePortfolio();
  const snapshot = useSnapshot();
  const links = snapshot.status === "ready" ? snapshot.data.sensitivities : undefined;
  const id = stressedTickers(settings, ticker).join(",");
  const saved = useMemo(() => {
    const tickers = id.split(",");
    if (!links || !tickers.every((t) => links.holdings.some((h) => h.ticker === t))) return null;
    return {
      ...links,
      holdings: links.holdings.filter((h) => tickers.includes(h.ticker)),
      issues: links.issues.filter((i) => tickers.includes(i.ticker)),
    };
  }, [links, id]);

  const wanted = id !== "" && !saved && snapshot.status !== "loading";
  const live = useResource(wanted ? `links:${id}` : null, () =>
    api.stressSensitivities({ holdings: id.split(",").map((t) => ({ ticker: t, weight: 1 })) }),
  );
  return useMemo<Resource<StressSensitivities>>(() => (saved ? { status: "ready", data: saved } : live), [saved, live]);
}

/** Whether the portfolio on screen is the example everyone starts with. */
export function useIsExample(): boolean {
  const { settings } = usePortfolio();
  const snapshot = useSnapshot();
  return !!settings && snapshot.status === "ready" && isDemoPortfolio(snapshot.data, settings.holdings, settings.benchmark);
}

/** Market drivers of the portfolio or of one ticker. They do not depend on weights or benchmark, so
 *  the snapshot serves any mix of demo holdings. */
export function useFactors(ticker?: string): Resource<FactorModel> {
  const { settings } = usePortfolio();
  const snapshot = useSnapshot();
  const model = snapshot.status === "ready" ? snapshot.data.factors : undefined;
  const id = stressedTickers(settings, ticker).join(",");
  const saved = useMemo(() => (model && id.split(",").every((t) => model.holdings.some((h) => h.ticker === t)) ? model : null), [model, id]);

  const wanted = id !== "" && !saved && snapshot.status !== "loading";
  const live = useResource(wanted ? `factors:${id}` : null, () => api.factors({ holdings: id.split(",").map((t) => ({ ticker: t, weight: 1 })) }));
  return useMemo<Resource<FactorModel>>(() => (saved ? { status: "ready", data: saved } : live), [saved, live]);
}

/** Wait for a pause in typing before asking the engine. */
const TYPING_PAUSE_MS = 700;

function useAfterPause<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return settled;
}

/** A savings plan's result; null without a plan. Computed in the browser while its dates lie
 *  within the loaded history, so it follows every keystroke. Older plans run on the engine,
 *  which has up to ten years of prices. */
export function useWhatIf(plan: Plan | null): Resource<WhatIf> | null {
  const { settings } = usePortfolio();
  const dataset = useSource().dataset;
  const local = useMemo<Resource<WhatIf> | null>(() => {
    if (!plan || dataset.status !== "ready") return dataset.status === "ready" ? null : dataset;
    if (!covers(dataset.data, plan.start, plan.end)) return null;
    try {
      return { status: "ready", data: simulate(dataset.data, plan) };
    } catch (e) {
      return { status: "error", error: e instanceof Error ? e.message : "Could not run this plan", retry: () => {} };
    }
  }, [plan, dataset]);

  const body = plan && !local && settings ? JSON.stringify({ holdings: settings.holdings, benchmark: settings.benchmark, ...plan } satisfies WhatIfRequest) : null;
  const settled = useAfterPause(body, TYPING_PAUSE_MS);
  const asked = body === settled ? body : null;
  const remote = useResource(asked ? `whatif:${asked}` : null, () => api.whatIf(JSON.parse(asked as string) as WhatIfRequest));
  return plan ? local ?? remote : null;
}
