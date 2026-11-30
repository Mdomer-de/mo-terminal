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
import type { BetaMethod, Holding, RiskReport, RiskRequest, Security } from "./types";

// ---------------------------------------------------------------------------------------
// Portfolio settings (persisted per browser)
// ---------------------------------------------------------------------------------------

export interface PortfolioSettings {
  holdings: Holding[];
  lookbackYears: number;
  benchmark: string;
  notionalEur: number;
  riskFreeAnnual: number;
  betaMethod: BetaMethod;
}

const STORAGE_KEY = "mo-terminal.portfolio.v1";

const DEFAULTS: Omit<PortfolioSettings, "holdings"> = {
  lookbackYears: 3,
  benchmark: "IWDA.AS",
  notionalEur: 1_000_000,
  riskFreeAnnual: 0,
  betaMethod: "weekly",
};

interface PortfolioContextValue {
  settings: PortfolioSettings | null;
  update: (patch: Partial<PortfolioSettings>) => void;
  resetToDemo: () => Promise<void>;
  loadError: string | null;
}

const PortfolioContext = createContext<PortfolioContextValue | null>(null);

function readStored(): PortfolioSettings | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PortfolioSettings;
    return Array.isArray(parsed.holdings) && parsed.holdings.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function PortfolioProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<PortfolioSettings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const resetToDemo = useCallback(async () => {
    try {
      const { holdings } = await api.demoPortfolio();
      setSettings({ ...DEFAULTS, holdings });
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Could not load demo portfolio");
    }
  }, []);

  useEffect(() => {
    const stored = readStored();
    if (stored) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrate from browser storage once
      setSettings({ ...DEFAULTS, ...stored });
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
    if (!settings) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      /* storage unavailable (private mode): settings stay in memory */
    }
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

/** Transient failures retried automatically: engine unreachable (0) and rate-limited (429). */
const RETRY_MS: Record<number, number> = { 0: 5000, 429: 20_000 };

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

/** Risk report for the portfolio, or for a single ticker when `ticker` is given. */
export function useRiskReport(ticker?: string): Resource<RiskReport> {
  const { settings } = usePortfolio();
  const body: RiskRequest | null = settings
    ? {
        holdings: ticker ? [{ ticker, weight: 1 }] : settings.holdings,
        lookback_years: settings.lookbackYears,
        benchmark: settings.benchmark,
        notional_eur: settings.notionalEur,
        risk_free_annual: settings.riskFreeAnnual,
        beta_method: settings.betaMethod,
      }
    : null;
  const key = body ? `risk:${JSON.stringify(body)}` : null;
  return useResource(key, () => api.risk(body as RiskRequest));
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
