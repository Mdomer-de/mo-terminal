"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { SectionTitle } from "@/components/ui";
import { api } from "@/lib/api";
import { pct } from "@/lib/format";
import { LOOKBACKS, parseRiskFree, toLookback, type PortfolioSettings } from "@/lib/settings";
import { usePortfolio } from "@/lib/store";
import type { Holding } from "@/lib/types";

// Mirror the engine's limits so users get instant feedback (the API enforces them too).
const MAX_HOLDINGS = 50;
const MAX_CSV_BYTES = 100 * 1024;

const DEFAULT_MANUAL_RATE = 0.02; // starting value when switching from €STR to a manual rate

const input =
  "w-full border border-line bg-bg px-1.5 py-0.5 text-fg outline-none focus:border-amber";

/** Draft editor: changes apply only on APPLY, so every view recomputes once. */
export function HoldingsEditor() {
  const { settings, update, resetToDemo } = usePortfolio();
  if (!settings) return <div className="p-3 text-muted">Loading portfolio…</div>;
  return (
    <PortfolioEditor
      key={JSON.stringify(settings)}
      initial={settings.holdings}
      initialSettings={settings}
      onApply={update}
      onReset={resetToDemo}
    />
  );
}

function PortfolioEditor({
  initial,
  initialSettings,
  onApply,
  onReset,
}: {
  initial: Holding[];
  initialSettings: PortfolioSettings;
  onApply: ReturnType<typeof usePortfolio>["update"];
  onReset: () => Promise<void>;
}) {
  const [rows, setRows] = useState(initial.map((h) => ({ ticker: h.ticker, weight: (h.weight * 100).toFixed(2) })));
  const [lookback, setLookback] = useState(initialSettings.lookbackYears);
  const [benchmark, setBenchmark] = useState(initialSettings.benchmark);
  const [notional, setNotional] = useState(String(initialSettings.notionalEur));
  const [manualRf, setManualRf] = useState(initialSettings.riskFreeManual != null);
  const [rf, setRf] = useState(((initialSettings.riskFreeManual ?? DEFAULT_MANUAL_RATE) * 100).toFixed(2));
  const [invested, setInvested] = useState(String(initialSettings.investedEur));
  const [message, setMessage] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const total = rows.reduce((s, r) => s + (Number(r.weight) || 0), 0);

  const apply = () => {
    const holdings = rows
      .filter((r) => r.ticker.trim() && Number(r.weight) > 0)
      .map((r) => ({ ticker: r.ticker.trim().toUpperCase(), weight: Number(r.weight) / total }));
    const n = Number(notional);
    if (holdings.length === 0) return setMessage({ kind: "err", text: "Add at least one holding with a positive weight." });
    if (holdings.length > MAX_HOLDINGS) return setMessage({ kind: "err", text: `At most ${MAX_HOLDINGS} holdings per portfolio.` });
    if (!(n > 0)) return setMessage({ kind: "err", text: "Notional must be a positive number." });
    const inv = Number(invested);
    if (!(inv > 0) || inv > 1e12) return setMessage({ kind: "err", text: "Amount invested must be a positive number up to €1 trillion." });
    const rate = manualRf ? parseRiskFree(rf) : null;
    if (typeof rate === "string") return setMessage({ kind: "err", text: rate });
    onApply({
      holdings,
      lookbackYears: lookback,
      benchmark: benchmark.trim().toUpperCase() || "IWDA.AS",
      notionalEur: n,
      riskFreeManual: rate,
      investedEur: inv,
    });
  };

  const onUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > MAX_CSV_BYTES) {
      return setMessage({ kind: "err", text: `${file.name} is ${Math.ceil(file.size / 1024)} KB; the maximum is 100 KB.` });
    }
    try {
      const { holdings } = await api.parseCsv(await file.text());
      setRows(holdings.map((h) => ({ ticker: h.ticker, weight: (h.weight * 100).toFixed(2) })));
      setMessage({ kind: "ok", text: `Loaded ${holdings.length} holdings from ${file.name}. Press APPLY.` });
    } catch (err) {
      setMessage({ kind: "err", text: err instanceof Error ? err.message : "Could not read CSV" });
    }
  };

  return (
    <div className="flex h-full max-w-5xl flex-col overflow-auto">
      <SectionTitle right={`${rows.length} rows · total ${total.toFixed(2)}% (normalised on apply)`}>Edit holdings</SectionTitle>
      <div className="grid grid-cols-[1fr_96px_28px] gap-x-2 gap-y-1 p-2">
        <div className="text-2xs text-muted">Ticker</div>
        <div className="text-right text-2xs text-muted">Weight %</div>
        <div />
        {rows.map((r, i) => (
          <div key={i} className="contents">
            <input
              aria-label={`Ticker ${i + 1}`}
              className={input}
              value={r.ticker}
              onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, ticker: e.target.value.toUpperCase() } : x)))}
            />
            <input
              aria-label={`Weight ${i + 1}`}
              className={`${input} text-right`}
              inputMode="decimal"
              value={r.weight}
              onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, weight: e.target.value } : x)))}
            />
            <button aria-label={`Remove ${r.ticker}`} className="text-dim hover:text-down" onClick={() => setRows(rows.filter((_, j) => j !== i))}>
              ×
            </button>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2 px-2 pb-2">
        <Btn onClick={() => setRows([...rows, { ticker: "", weight: "0" }])} disabled={rows.length >= MAX_HOLDINGS}>+ ADD</Btn>
        <Btn onClick={() => fileRef.current?.click()}>UPLOAD CSV</Btn>
        <Btn onClick={() => setRows(rows.map((r) => ({ ...r, weight: (100 / rows.length).toFixed(2) })))}>EQUAL WEIGHT</Btn>
        <Btn onClick={() => void onReset()}>RESET DEMO</Btn>
        <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={onUpload} />
      </div>
      <SectionTitle>Analysis settings</SectionTitle>
      <div className="grid grid-cols-2 gap-2 p-2 sm:grid-cols-5">
        <label className="flex flex-col gap-1">
          <span className="text-2xs text-muted">Lookback</span>
          <select className={input} value={lookback} onChange={(e) => setLookback(toLookback(Number(e.target.value)))}>
            {LOOKBACKS.map((y) => (
              <option key={y} value={y}>{y} year{y > 1 ? "s" : ""}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-2xs text-muted">Benchmark</span>
          <input className={input} value={benchmark} onChange={(e) => setBenchmark(e.target.value.toUpperCase())} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-2xs text-muted">Risk notional (EUR)</span>
          <input className={`${input} text-right`} inputMode="numeric" value={notional} onChange={(e) => setNotional(e.target.value)} />
        </label>
        <div className="flex flex-col gap-1">
          <label className="flex flex-col gap-1">
            <span className="text-2xs text-muted">Risk-free rate</span>
            <select className={input} value={manualRf ? "manual" : "estr"} onChange={(e) => setManualRf(e.target.value === "manual")}>
              <option value="estr">€STR average (auto)</option>
              <option value="manual">Manual</option>
            </select>
          </label>
          {manualRf && (
            <input aria-label="Manual risk-free rate, % a year" className={`${input} text-right`} inputMode="decimal" value={rf} onChange={(e) => setRf(e.target.value)} />
          )}
        </div>
        <label className="flex flex-col gap-1">
          <span className="text-2xs text-muted">Invested at inception (EUR)</span>
          <input className={`${input} text-right`} inputMode="numeric" value={invested} onChange={(e) => setInvested(e.target.value)} />
        </label>
      </div>
      <div className="flex items-center gap-3 px-2 pb-2">
        <button onClick={apply} className="bg-fg px-3 py-1 font-medium text-bg hover:bg-muted">
          APPLY
        </button>
        {message && <span className={message.kind === "ok" ? "text-fg" : "text-down"}>{message.text}</span>}
      </div>
      <div className="px-2 pb-2 text-2xs text-dim">
        CSV format: <span className="text-muted">ticker,weight</span> — weights as fractions or percentages. Tickers with their exchange
        suffix (SAP.DE, AAPL, IWDA.AS). Current weights: {initial.map((h) => `${h.ticker} ${pct(h.weight, 0)}`).join(" · ")}
      </div>
    </div>
  );
}

function Btn({ children, onClick, disabled }: { children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled} className="border border-line-strong px-2 py-0.5 text-fg hover:bg-raised disabled:cursor-not-allowed disabled:opacity-40">
      {children}
    </button>
  );
}
