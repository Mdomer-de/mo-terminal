import type {
  BetaMethod,
  Dataset,
  DatasetRequest,
  Holding,
  LookbackYears,
  MonteCarlo,
  Security,
  StressReplays,
  StressSensitivities,
  FactorModel,
  WhatIf,
  WhatIfRequest,
} from "./types";
import { trackEngineRequest } from "./engine";

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(
  /\/$/,
  "",
);

const ENGINE_UPDATING = "The risk engine is being updated. Retrying automatically…";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** First pydantic validation message, e.g. "CSV is 120 KB; the maximum is 100 KB." */
function validationMessage(errors: unknown[]): string {
  const first = errors[0] as { msg?: unknown } | undefined;
  const msg = typeof first?.msg === "string" ? first.msg.replace(/^Value error, /, "") : "";
  return msg ? `Invalid input: ${msg}` : "Invalid input: check tickers and weights.";
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  return trackEngineRequest(() => send<T>(path, init));
}

async function send<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...init?.headers },
    });
  } catch {
    throw new ApiError("Risk engine unreachable. Reconnecting automatically…", 0);
  }
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { detail?: unknown };
      if (typeof body.detail === "string") detail = body.detail;
      else if (Array.isArray(body.detail)) detail = validationMessage(body.detail);
    } catch {
      /* keep default message */
    }
    // A missing endpoint means the engine is still deploying an older version (the web app
    // deploys faster than the API); the store retries this automatically.
    if (res.status === 404 && detail === "Not Found") detail = ENGINE_UPDATING;
    throw new ApiError(detail, res.status);
  }
  return (await res.json()) as T;
}

export const api = {
  demoPortfolio: () => request<{ holdings: Holding[] }>("/api/portfolio/demo"),
  parseCsv: (csv: string) =>
    request<{ holdings: Holding[] }>("/api/portfolio/parse", {
      method: "POST",
      body: JSON.stringify({ csv }),
    }),
  dataset: (body: DatasetRequest) =>
    request<Dataset>("/api/dataset", { method: "POST", body: JSON.stringify(body) }),
  monteCarlo: (body: DatasetRequest & { lookback_years: LookbackYears }) =>
    request<MonteCarlo>("/api/mc", { method: "POST", body: JSON.stringify(body) }),
  whatIf: (body: WhatIfRequest) =>
    request<WhatIf>("/api/whatif", { method: "POST", body: JSON.stringify(body) }),
  stressReplays: (body: DatasetRequest) =>
    request<StressReplays>("/api/stress/replays", { method: "POST", body: JSON.stringify(body) }),
  stressSensitivities: (body: Pick<DatasetRequest, "holdings">) =>
    request<StressSensitivities>("/api/stress/sensitivities", { method: "POST", body: JSON.stringify(body) }),
  factors: (body: Pick<DatasetRequest, "holdings">) => request<FactorModel>("/api/factors", { method: "POST", body: JSON.stringify(body) }),
  security: (ticker: string, lookbackYears: number, benchmark: string, betaMethod: BetaMethod) =>
    request<Security>(
      `/api/security/${encodeURIComponent(ticker)}?lookback_years=${lookbackYears}&benchmark=${encodeURIComponent(benchmark)}&beta_method=${betaMethod}`,
    ),
};
