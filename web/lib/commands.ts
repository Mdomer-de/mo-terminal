export interface FunctionCode {
  code: string;
  title: string;
  description: string;
  version: string;
  available: boolean;
  acceptsTicker: boolean;
}

export const FUNCTIONS: FunctionCode[] = [
  { code: "RISK", title: "Risk Overview", description: "KPI strip, performance vs. benchmark, holdings risk", version: "v0.1", available: true, acceptsTicker: true },
  { code: "VAR", title: "Value at Risk", description: "Historical, parametric, Cornish-Fisher & Monte Carlo VaR/CVaR, backtest", version: "v0.1", available: true, acceptsTicker: true },
  { code: "DD", title: "Drawdown", description: "Underwater curve, max drawdown, recovery", version: "v0.1", available: true, acceptsTicker: true },
  { code: "ROLL", title: "Rolling Metrics", description: "Rolling & EWMA volatility, rolling beta, rolling VaR", version: "v0.1", available: true, acceptsTicker: true },
  { code: "CORR", title: "Correlation", description: "Correlation heatmap and diversification", version: "v0.1", available: true, acceptsTicker: false },
  { code: "DATA", title: "Market Data", description: "Holdings data & quality; with a ticker: price history in local ccy and EUR", version: "v0.1", available: true, acceptsTicker: true },
  { code: "PF", title: "Portfolio", description: "Edit holdings, upload CSV, set lookback, benchmark, notional", version: "v0.1", available: true, acceptsTicker: false },
  { code: "HELP", title: "Help", description: "All function codes and keyboard shortcuts", version: "v0.1", available: true, acceptsTicker: false },
  { code: "ABOUT", title: "About", description: "Who built M-O Terminal, source code, methodology, license", version: "v0.1", available: true, acceptsTicker: false },
  { code: "PORT", title: "Portfolio", description: "Allocation, P&L, what-if simulator with Sparplan", version: "v0.2.4", available: false, acceptsTicker: false },
  { code: "STRS", title: "Stress Testing", description: "Historical replays & custom shocks", version: "v0.3", available: false, acceptsTicker: true },
  { code: "FCTR", title: "Factor Models", description: "Fama-French 5 + momentum, risk decomposition", version: "v0.4", available: false, acceptsTicker: true },
  { code: "OPT", title: "Portfolio Construction", description: "Min-variance, max-Sharpe, risk parity, Black-Litterman", version: "v0.5", available: false, acceptsTicker: false },
  { code: "BTST", title: "Backtesting", description: "Rebalancing strategies with costs", version: "v0.6", available: false, acceptsTicker: false },
  { code: "RPT", title: "Reporting", description: "One-click PDF risk report", version: "v0.7", available: false, acceptsTicker: false },
  { code: "INTL", title: "Intelligence", description: "Sentiment, regimes, AI risk briefing", version: "v0.8", available: false, acceptsTicker: false },
];

export const FUNCTION_MAP = new Map(FUNCTIONS.map((f) => [f.code, f]));

export interface PanelCommand {
  code: string;
  ticker?: string;
}

export type ParseResult = { ok: true; command: PanelCommand } | { ok: false; error: string };

export function parseCommand(input: string): ParseResult {
  const parts = input.trim().toUpperCase().split(/\s+/).filter(Boolean);
  if (parts[parts.length - 1] === "GO" || parts[parts.length - 1] === "<GO>") parts.pop();
  if (parts.length === 0) return { ok: false, error: "Type a function code, e.g. RISK <GO>" };

  // Accept both "RISK SAP.DE" and "SAP.DE RISK"
  let [code, ticker] = parts;
  if (!FUNCTION_MAP.has(code) && ticker && FUNCTION_MAP.has(ticker)) [code, ticker] = [ticker, code];
  // A bare ticker opens its market data view
  if (!FUNCTION_MAP.has(code) && parts.length === 1 && /^[A-Z0-9^][A-Z0-9.\-=^]{0,19}$/.test(code)) {
    return { ok: true, command: { code: "DATA", ticker: code } };
  }
  const fn = FUNCTION_MAP.get(code);
  if (!fn) return { ok: false, error: `Unknown function '${code}'. Type HELP <GO>.` };
  if (!fn.available) return { ok: false, error: `${fn.code} (${fn.title}) arrives in ${fn.version}.` };
  if (ticker && !fn.acceptsTicker) return { ok: false, error: `${fn.code} does not take a ticker.` };
  return { ok: true, command: ticker ? { code, ticker } : { code } };
}

export function suggestions(input: string, tickers: string[]): { value: string; label: string; hint: string }[] {
  const raw = input.trimStart().toUpperCase();
  const [first, second] = raw.split(/\s+/);
  if (raw.includes(" ")) {
    const fn = FUNCTION_MAP.get(first);
    if (!fn?.acceptsTicker) return [];
    return tickers
      .filter((t) => t.startsWith(second ?? ""))
      .slice(0, 8)
      .map((t) => ({ value: `${fn.code} ${t}`, label: t, hint: `${fn.code} for ${t}` }));
  }
  const codes = FUNCTIONS.filter((f) => f.code.startsWith(first ?? "")).map((f) => ({
    value: f.code,
    label: f.code,
    hint: f.available ? f.title : `${f.title} · ${f.version}`,
  }));
  const tick = first
    ? tickers.filter((t) => t.startsWith(first)).slice(0, 4).map((t) => ({ value: `DATA ${t}`, label: t, hint: "Market data" }))
    : [];
  return [...codes, ...tick].slice(0, 10);
}
