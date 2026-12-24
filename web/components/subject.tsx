"use client";

// What a page looks at: the whole portfolio, or one security named in the address.

import { useRouter, useSearchParams } from "next/navigation";
import { isTicker, terminalLink, TICKER_PARAM } from "@/lib/commands";
import { info } from "@/lib/portfolio";
import { useDatasetWith, usePortfolio } from "@/lib/store";

/** The security named in the address; anything that cannot be a ticker is ignored. */
export function useTickerParam(): string | undefined {
  const text = (useSearchParams().get(TICKER_PARAM) ?? "").trim().toUpperCase();
  return isTicker(text) ? text : undefined;
}

/** Company and fund names where they are known, otherwise the ticker. */
export function useNames(ticker?: string): (t: string) => string {
  const dataset = useDatasetWith(ticker);
  const securities = dataset.status === "ready" ? dataset.data.securities : undefined;
  return (t) => info(securities, t).name;
}

/** The whole portfolio or one of its holdings; a security from outside stays in the list. */
export function SubjectPicker({ code, text, label, ticker, nameOf }: { code: string; text: string; label: string; ticker?: string; nameOf: (t: string) => string }) {
  const { settings } = usePortfolio();
  const router = useRouter();
  const held = (settings?.holdings ?? []).map((h) => h.ticker.toUpperCase());
  const tickers = ticker && !held.includes(ticker) ? [...held, ticker] : held;
  return (
    <label className="flex items-center gap-2 text-xs text-muted">
      {text}
      <select
        aria-label={label}
        value={ticker ?? ""}
        onChange={(e) => router.replace(terminalLink({ code, ticker: e.target.value || undefined }), { scroll: false })}
        className="h-8 max-w-56 border border-line-strong bg-bg px-2 text-sm text-fg outline-none focus:border-amber"
      >
        <option value="">The whole portfolio</option>
        {tickers.map((t) => (
          <option key={t} value={t}>
            {nameOf(t)}
          </option>
        ))}
      </select>
    </label>
  );
}
