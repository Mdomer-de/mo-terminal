// Mirrors api/schemas.py. Keep in sync with the FastAPI response models.

export type Severity = "info" | "warning" | "error";

/** Estimator for beta, benchmark correlation and tracking error (see METHODOLOGY.md). */
export type BetaMethod = "daily" | "weekly" | "dimson";

export interface Holding {
  ticker: string;
  weight: number;
}

export interface DataIssue {
  ticker: string;
  severity: Severity;
  message: string;
}

export interface Kpis {
  total_return: number;
  annualized_return: number;
  annualized_volatility: number;
  ewma_volatility: number;
  beta: number | null;
  /** Portfolio beta under every estimator. Optional: an engine older than the web app omits it. */
  beta_by_method?: Record<BetaMethod, number | null>;
  correlation_to_benchmark: number | null;
  tracking_error: number | null;
  sharpe: number | null;
  sortino: number | null;
  max_drawdown: number;
  current_drawdown: number;
  var_95: number;
  cvar_95: number;
  var_99: number;
  diversification_ratio: number | null;
  average_correlation: number | null;
  skewness: number;
  excess_kurtosis: number;
}

export interface VarRow {
  method: string;
  confidence: number;
  var_1d: number;
  cvar_1d: number | null;
  var_10d: number;
  var_1d_eur: number;
  cvar_1d_eur: number | null;
}

export interface Backtest {
  confidence: number;
  observations: number;
  exceptions: number;
  expected: number;
  p_value: number;
  zone: "green" | "yellow" | "red";
}

export interface HoldingRisk {
  ticker: string;
  weight: number;
  currency: string;
  source: string;
  last_price_eur: number;
  day_change: number;
  period_return: number;
  annualized_volatility: number;
  beta: number | null;
  var_95: number;
}

export interface RiskReport {
  as_of: string;
  start: string;
  end: string;
  observations: number;
  benchmark: string;
  base_currency: string;
  data_source: string;
  settings: {
    notional_eur: number;
    risk_free_annual: number;
    ewma_lambda: number;
    mc_simulations: number;
    mc_dof: number;
    rolling_vol_window: number;
    rolling_beta_window: number;
    rolling_var_window: number;
    beta_method: BetaMethod;
  };
  kpis: Kpis;
  var_table: VarRow[];
  backtests: Backtest[];
  holdings: HoldingRisk[];
  drawdown: {
    max_drawdown: number;
    peak_date: string | null;
    trough_date: string | null;
    recovery_date: string | null;
    duration_days: number | null;
    current_drawdown: number;
  };
  histogram: { edges: number[]; counts: number[]; normal_density: number[] };
  correlation: { labels: string[]; matrix: number[][] };
  timeseries: { dates: string[]; series: Record<string, (number | null)[]> };
  issues: DataIssue[];
}

export interface Security {
  ticker: string;
  currency: string;
  source: string;
  last_price: number;
  last_price_eur: number;
  day_change: number;
  high_52w: number;
  low_52w: number;
  period_return: number;
  annualized_volatility: number;
  beta: number | null;
  dates: string[];
  close: number[];
  close_eur: number[];
  issues: DataIssue[];
}

export interface Status {
  version: string;
  data_mode: string;
  last_update: string | null;
  markets: { code: string; is_open: boolean; local_time: string }[];
}

export interface RiskRequest {
  holdings: Holding[];
  lookback_years: number;
  benchmark: string;
  notional_eur: number;
  risk_free_annual: number;
  beta_method: BetaMethod;
}
