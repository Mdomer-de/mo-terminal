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
  /** null while the Monte Carlo row is still being computed on the server. */
  var_1d: number | null;
  cvar_1d: number | null;
  var_10d: number | null;
  var_1d_eur: number | null;
  cvar_1d_eur: number | null;
  pending?: boolean;
}

export interface Backtest {
  confidence: number;
  observations: number;
  exceptions: number;
  expected: number;
  p_value: number;
  zone: "green" | "yellow" | "red";
}

/** What a latest price change covers: normally one trading day. */
export interface LastMove {
  /** Latest day with a real price. */
  price_date: string;
  /** Trading days covered: above 1 when the source had no prices in between, 0 when prices
   *  are missing since `price_date`. */
  sessions: number;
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
  /** Absent with snapshots built before v0.2.7. */
  last_move?: LastMove;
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
    /** Set by the browser: where the rate came from ("missing" = no €STR history, 0% used). */
    risk_free_source?: RiskFreeSource;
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
  last_move?: LastMove;
  issues: DataIssue[];
}

/** Lookback windows offered everywhere (years). */
export type LookbackYears = 1 | 3 | 5;

export interface LookbackWindow {
  years: LookbackYears;
  /** First price date; returns start the next trading day. */
  start: string;
  issues: DataIssue[];
}

/** Name and classification of a holding; tickers outside the curated table are "Unclassified". */
export interface SecurityInfo {
  name: string;
  sector: string;
  country: string;
  asset_class: string;
}

export type RiskFreeSource = "estr" | "manual" | "missing";

/** Annual €STR (decimal) on every dataset date, for the risk-free rate in Sharpe and Sortino. */
export interface RiskFree {
  name: string;
  /** ECB Data Portal series key. */
  series: string;
  /** "saved": the engine used its bundled copy because the ECB had not answered yet. */
  source: "ecb" | "saved";
  last_date: string;
  rates: number[];
}

/** The fixed dates behind the buy-and-hold results, set by the engine (engine/milestones.py). */
export interface HoldingPeriod {
  /** `intended_start`, or the first later day with prices for every holding. */
  start: string;
  intended_start: string;
  /** Tickers whose shorter history forces the later start. */
  limited_by: string[];
  /** The example's holdings were fixed on this day. */
  launch: string;
}

/** Clean EUR closes over the whole history (POST /api/dataset): the browser computes the rest. */
export interface Dataset {
  as_of: string;
  end: string;
  /** Last complete trading day: risk figures stop here. Absent before v0.4.4. */
  risk_end?: string;
  benchmark: string;
  base_currency: string;
  data_source: string;
  tickers: string[];
  weights: Record<string, number>;
  currencies: Record<string, string>;
  sources: Record<string, string>;
  dates: string[];
  prices: Record<string, number[]>;
  /** Absent in snapshots built before v0.2.7: every move then counts as one day. */
  last_moves?: Record<string, LastMove>;
  windows: LookbackWindow[];
  /** Notes over the whole history. Absent, like `holding_period`, before v0.3.5. */
  issues?: DataIssue[];
  holding_period?: HoldingPeriod;
  /** Absent in snapshots built before v0.2.5: holdings then show as "Unclassified". */
  securities?: Record<string, SecurityInfo>;
  /** Absent in snapshots built before v0.2.6; null when no rate history covers the dataset. */
  risk_free?: RiskFree | null;
}

/** One investment path of the what-if simulator (the portfolio or the benchmark). */
export interface WhatIfOutcome {
  final_value_eur: number;
  profit_eur: number;
  money_weighted_return: number;
  time_weighted_return: number;
  max_drawdown: number;
  worst_month: number;
  worst_month_label: string;
  values: number[];
}

export interface WhatIfRequest extends DatasetRequest {
  start: string;
  end?: string | null;
  lump_sum_eur: number;
  monthly_eur: number;
}

/** Lump sum and/or monthly savings plan, simulated on the engine (POST /api/whatif). */
export interface WhatIf {
  start: string;
  end: string;
  benchmark: string;
  lump_sum_eur: number;
  monthly_eur: number;
  instalments: number;
  contributed_eur: number;
  dates: string[];
  contributed: number[];
  portfolio: WhatIfOutcome;
  benchmark_outcome: WhatIfOutcome;
  contributions: { ticker: string; invested_eur: number; value_eur: number; profit_eur: number }[];
  issues: DataIssue[];
}

/** One holding's (or the benchmark's) path through a past crisis, in EUR. */
export interface StressPath {
  ticker: string;
  kind: "actual" | "estimated";
  /** Name of the index behind an estimate. */
  stand_in: string | null;
  beta: number | null;
  /** Value of EUR 1 on every date of the replay, first = 1. */
  growth: number[];
}

export interface StressReplay {
  id: string;
  name: string;
  description: string;
  dates: string[];
  holdings: StressPath[];
  benchmark: StressPath | null;
  issues: DataIssue[];
}

/** Past crises per holding (POST /api/stress/replays): the browser applies the weights. */
export interface StressReplays {
  benchmark: string;
  replays: StressReplay[];
}

export type Factor = "us" | "europe" | "rates" | "dollar";

/** Sudden moves: fractions for shares and the dollar, percentage points for rates. */
export type Shock = Record<Factor, number>;

/** How a holding reacts to each market. 0 = no statistically clear link. */
export interface Sensitivity extends Shock {
  ticker: string;
  kind: "measured" | "estimated";
  /** Name of the index behind an estimate. */
  stand_in: string | null;
  /** Share of the holding's weekly moves that the links explain. */
  r_squared: number;
  weeks: number;
}

/** What the four markets really did in a past crisis. */
export interface CrisisMove extends Shock {
  id: string;
  name: string;
}

/** Links per holding (POST /api/stress/sensitivities): the browser applies shock and weights. */
export interface StressSensitivities {
  start: string;
  end: string;
  holdings: Sensitivity[];
  crises: CrisisMove[];
  issues: DataIssue[];
}

export type Driver = "market" | "value" | "size" | "profitability" | "investment" | "momentum" | "rates" | "dollar";
export type Region = "us" | "europe" | "world";

/** One holding's links to the market drivers; the lists follow the order of FactorModel.drivers. */
export interface FactorExposure {
  ticker: string;
  /** Whose factors it is measured against. */
  region: Region;
  /** Return per 1 of the driver; interest rates: per percentage point. */
  links: number[];
  /** Below 2 in size: too uncertain to rely on. */
  t_stats: number[];
  /** Each driver's part of the return, a year. */
  returns: number[];
  /** Share of the holding's weekly moves that the drivers explain. */
  r_squared: number;
  /** Rest of the return, a year. */
  unexplained: number;
}

/** Market drivers (POST /api/factors): the browser applies the weights. Only results: the factor
 *  data itself may not be passed on. */
export interface FactorModel {
  drivers: Driver[];
  start: string;
  /** Last week the factor data covers. */
  end: string;
  weeks: number;
  /** Average €STR, a year. */
  cash: number;
  t_critical: number;
  holdings: FactorExposure[];
  /** Drivers x holdings, weekly. */
  driver_cov: Partial<Record<Region, number[][]>>;
  /** Holdings x holdings, weekly. */
  return_cov: number[][];
  /** Uncertainty of the unexplained returns, a year. */
  unexplained_cov: number[][];
  issues: DataIssue[];
}

export interface MonteCarloEstimate {
  confidence: number;
  var_1d: number;
  cvar_1d: number;
}

/** Monte Carlo VaR/CVaR (POST /api/mc): the one VaR method computed on the server. */
export interface MonteCarlo {
  lookback_years: LookbackYears;
  simulations: number;
  distribution: string;
  dof: number;
  estimates: MonteCarloEstimate[];
}

export interface DatasetRequest {
  holdings: Holding[];
  benchmark: string;
}

/** Nightly web snapshot (/data/snapshot.json, or the committed fallback): the demo portfolio's
 *  dataset, Monte Carlo VaR per lookback, crisis replays, links to the markets,
 *  market drivers and upcoming exchange holidays. */
export interface Snapshot {
  schema: 1;
  kind: "nightly" | "fallback";
  version: string;
  as_of: string;
  demo: { holdings: Holding[]; benchmark: string };
  dataset: Dataset;
  monte_carlo: MonteCarlo[];
  /** Absent in snapshots built before v0.3.0. */
  stress?: StressReplays;
  sensitivities?: StressSensitivities;
  /** Absent before v0.4.2, null when they could not be measured. */
  factors?: FactorModel | null;
  holidays: Partial<Record<"XETRA" | "NYSE", string[]>>;
}
