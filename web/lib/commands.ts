export interface FunctionCode {
  code: string;
  title: string;
  description: string;
  version: string;
  available: boolean;
  acceptsTicker: boolean;
  /** Needs two tickers, e.g. PAIR SAP.DE SIE.DE. */
  pair?: boolean;
  /** Opens a page of its own instead of a panel view. */
  page?: string;
}

/** The page a command opens, if it is not a panel view. */
export function pageFor(c: PanelCommand): string | undefined {
  const page = FUNCTION_MAP.get(c.code)?.page;
  return page && c.ticker ? `${page}?${TICKER_PARAM}=${encodeURIComponent(c.ticker)}` : page;
}

/** Address of the full terminal: command bar, codes and panels. */
export const TERMINAL_PATH = "/terminal";

/** Query parameter that runs a command when the terminal opens, e.g. ?go=DATA%20SAP.DE.
 *  Links from before v0.3.2 (/?go=…) are redirected here (next.config.ts). */
export const GO_PARAM = "go";
/** Query parameter that limits a page to one security, e.g. /stress-test?ticker=SAP.DE. */
export const TICKER_PARAM = "ticker";
export const terminalLink = (c: PanelCommand) => pageFor(c) ?? `${TERMINAL_PATH}?${GO_PARAM}=${encodeURIComponent(commandText(c))}`;

export const FUNCTIONS: FunctionCode[] = [
  { code: "RISK", title: "Risk Overview", description: "KPI strip, performance vs. benchmark, holdings risk", version: "v0.1", available: true, acceptsTicker: true },
  { code: "VAR", title: "Value at Risk", description: "Historical, parametric, Cornish-Fisher & Monte Carlo VaR/CVaR, backtest", version: "v0.1", available: true, acceptsTicker: true },
  { code: "DD", title: "Drawdown", description: "Underwater curve, max drawdown, recovery", version: "v0.1", available: true, acceptsTicker: true },
  { code: "ROLL", title: "Rolling Metrics", description: "Rolling & EWMA volatility, rolling beta, rolling VaR", version: "v0.1", available: true, acceptsTicker: true },
  { code: "CORR", title: "Correlation", description: "Correlation heatmap and diversification", version: "v0.1", available: true, acceptsTicker: false },
  { code: "PAIR", title: "Pair Analysis", description: "Two holdings: rolling correlation and return scatter with a fitted line", version: "v0.2.3", available: true, acceptsTicker: true, pair: true },
  { code: "DATA", title: "Market Data", description: "Holdings data & quality; with a ticker: price history in local ccy and EUR", version: "v0.1", available: true, acceptsTicker: true },
  { code: "PF", title: "Holdings Editor", description: "Edit holdings, upload CSV, set lookback, benchmark, notional (on the Portfolio page)", version: "v0.1", available: true, acceptsTicker: false, page: "/portfolio#holdings" },
  { code: "HELP", title: "Help", description: "All function codes and keyboard shortcuts", version: "v0.1", available: true, acceptsTicker: false },
  { code: "ABOUT", title: "About", description: "Who built M-O Terminal, source code, methodology, licence", version: "v0.1", available: true, acceptsTicker: false },
  { code: "PORT", title: "Portfolio", description: "Positions, P&L and allocation (a page of its own)", version: "v0.2.5", available: true, acceptsTicker: false, page: "/portfolio" },
  { code: "WHIF", title: "What-if", description: "A lump sum, a monthly savings plan or both, against world stocks (a page of its own)", version: "v0.3.3", available: true, acceptsTicker: false, page: "/what-if" },
  { code: "STRS", title: "Stress Testing", description: "Your portfolio in the 2008 crisis, the COVID crash, the 2022 rate shock, or a crash of your own (a page of its own)", version: "v0.3.0", available: true, acceptsTicker: true, page: "/stress-test" },
  { code: "NEWS", title: "News", description: "What the portfolio or one security did during six big news stories (a page of its own)", version: "v0.5.0", available: true, acceptsTicker: true, page: "/news" },
  { code: "FCTR", title: "Risk Drivers", description: "Which holding adds the most risk, and which market forces move the portfolio or one security (a page of its own)", version: "v0.4.0", available: true, acceptsTicker: true, page: "/risk-drivers" },
  { code: "OPT", title: "Portfolio Construction", description: "Min-variance, max-Sharpe, risk parity, Black-Litterman", version: "v0.6", available: false, acceptsTicker: false },
  { code: "BTST", title: "Backtesting", description: "Rebalancing strategies with costs", version: "v0.7", available: false, acceptsTicker: false },
  { code: "RPT", title: "Reporting", description: "One-click PDF risk report", version: "v0.8", available: false, acceptsTicker: false },
  { code: "INTL", title: "Intelligence", description: "Sentiment, regimes, AI risk briefing", version: "v0.9", available: false, acceptsTicker: false },
];

export const FUNCTION_MAP = new Map(FUNCTIONS.map((f) => [f.code, f]));

export interface PanelCommand {
  code: string;
  ticker?: string;
  /** Second ticker, for PAIR. */
  ticker2?: string;
}

/** Function tabs under the command bar, with their F-key shortcuts (F1 … F5). */
export const TABS = ["RISK", "VAR", "DD", "ROLL", "CORR"] as const;

export const commandText = (c: PanelCommand) => [c.code, c.ticker, c.ticker2].filter(Boolean).join(" ");

const TICKER_RE = /^[A-Z0-9^][A-Z0-9.\-=^]{0,19}$/;
export const isTicker = (text: string): boolean => TICKER_RE.test(text);

export type ParseResult = { ok: true; command: PanelCommand } | { ok: false; error: string };

export function parseCommand(input: string): ParseResult {
  const parts = input.trim().toUpperCase().split(/\s+/).filter(Boolean);
  if (parts[parts.length - 1] === "GO" || parts[parts.length - 1] === "<GO>") parts.pop();
  if (parts.length === 0) return { ok: false, error: "Type a function code, e.g. RISK <GO>" };

  // Accept both "RISK SAP.DE" and "SAP.DE RISK"
  let [code, ticker] = parts;
  const ticker2 = parts[2];
  if (!FUNCTION_MAP.has(code) && ticker && FUNCTION_MAP.has(ticker)) [code, ticker] = [ticker, code];
  // A bare ticker opens its market data view
  if (!FUNCTION_MAP.has(code) && parts.length === 1 && isTicker(code)) {
    return { ok: true, command: { code: "DATA", ticker: code } };
  }
  const fn = FUNCTION_MAP.get(code);
  if (!fn) return { ok: false, error: `Unknown function '${code}'. Type HELP <GO>.` };
  if (!fn.available) return { ok: false, error: `${fn.code} (${fn.title}) arrives in ${fn.version}.` };
  if (fn.pair) {
    if (!ticker || !ticker2) return { ok: false, error: `${fn.code} needs two tickers, e.g. ${fn.code} SAP.DE SIE.DE` };
    if (ticker === ticker2) return { ok: false, error: `${fn.code} needs two different tickers.` };
    return { ok: true, command: { code, ticker, ticker2 } };
  }
  if (ticker2) return { ok: false, error: `${fn.code} takes at most one ticker.` };
  if (ticker && !fn.acceptsTicker) return { ok: false, error: `${fn.code} does not take a ticker.` };
  return { ok: true, command: ticker ? { code, ticker } : { code } };
}

export function suggestions(input: string, tickers: string[]): { value: string; label: string; hint: string }[] {
  const raw = input.trimStart().toUpperCase();
  const [first, second] = raw.split(/\s+/);
  if (raw.includes(" ")) {
    const fn = FUNCTION_MAP.get(first);
    if (!fn?.acceptsTicker) return [];
    const third = raw.split(/\s+/)[2];
    if (fn.pair && third !== undefined) {
      return tickers
        .filter((t) => t !== second && t.startsWith(third))
        .slice(0, 8)
        .map((t) => ({ value: `${fn.code} ${second} ${t}`, label: t, hint: `${second} vs ${t}` }));
    }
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
