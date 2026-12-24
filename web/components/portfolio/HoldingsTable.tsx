"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { DayChange, SectionTitle, Tooltip, useDefinition } from "@/components/ui";
import { terminalLink } from "@/lib/commands";
import { eur, num, pct, price, tone } from "@/lib/format";
import { drift, firstDirectionDesc, groupKey, info, sortPositions, type SortKey, type SortState } from "@/lib/portfolio";
import type { PortfolioPositions } from "@/lib/quant/positions";
import type { LastMove, SecurityInfo } from "@/lib/types";
import type { AllocationFilter } from "./Allocation";

interface Column {
  key: SortKey;
  label: string;
  /** Tailwind classes hiding the column on narrow screens. */
  hide?: string;
  numeric?: boolean;
  title?: string;
}

const COLUMNS: Column[] = [
  { key: "ticker", label: "Ticker" },
  { key: "name", label: "Name", hide: "hidden md:table-cell" },
  { key: "sector", label: "Sector", hide: "hidden xl:table-cell" },
  { key: "currency", label: "Ccy", hide: "hidden lg:table-cell", title: "Trading currency; values are converted to EUR daily" },
  { key: "shares", label: "Shares", numeric: true, hide: "hidden xl:table-cell", title: "Fractional shares, including reinvested dividends" },
  { key: "price_eur", label: "Price €", numeric: true, hide: "hidden lg:table-cell", title: "Latest close in EUR (dividend-adjusted)" },
  { key: "value_eur", label: "Value €", numeric: true },
  { key: "weight", label: "Weight", numeric: true, title: "Share of today's value (drifted)" },
  { key: "target_weight", label: "Target", numeric: true, hide: "hidden sm:table-cell", title: "Weight at inception" },
  { key: "drift", label: "Drift", numeric: true, hide: "hidden md:table-cell" },
  { key: "pnl_eur", label: "P&L €", numeric: true, hide: "hidden sm:table-cell", title: "Profit or loss since inception" },
  { key: "pnl_pct", label: "P&L %", numeric: true },
  { key: "day_change_pct", label: "Today", numeric: true, hide: "hidden md:table-cell", title: "Change on the latest trading day" },
];

/** Every position with drifted and target weights side by side. A row opens the ticker's
 *  market data in the terminal. Sorted by value until a header is clicked. */
export function HoldingsTable({
  data,
  securities,
  moves,
  filter,
  onClearFilter,
}: {
  data: PortfolioPositions;
  securities?: Record<string, SecurityInfo>;
  /** What each holding's latest change covers. */
  moves?: Record<string, LastMove>;
  filter: AllocationFilter | null;
  onClearFilter: () => void;
}) {
  const router = useRouter();
  const [sort, setSort] = useState<SortState>({ key: "value_eur", desc: true });
  const driftDefinition = useDefinition("drift");
  const rows = useMemo(() => {
    const kept = filter ? data.positions.filter((p) => filter.keys.includes(groupKey(p, filter.dim, securities))) : data.positions;
    return sortPositions(kept, sort, securities);
  }, [data, filter, sort, securities]);
  const shown = rows.reduce(
    (t, p) => ({ value: t.value + p.value_eur, pnl: t.pnl + p.pnl_eur, cost: t.cost + p.cost_eur, weight: t.weight + p.weight, target: t.target + p.target_weight }),
    { value: 0, pnl: 0, cost: 0, weight: 0, target: 0 },
  );

  const onSort = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: firstDirectionDesc(key) }));

  return (
    <section className="flex min-h-0 flex-col bg-panel" aria-label="Holdings">
      <SectionTitle
        right={
          filter ? (
            <button type="button" onClick={onClearFilter} className="num border border-line-strong bg-raised px-1.5 text-2xs text-fg hover:border-amber" title="Show every holding">
              {filter.label} ×
            </button>
          ) : (
            `${data.positions.length} holdings · click a row for its market data`
          )
        }
      >
        Holdings
      </SectionTitle>
      <div className="min-h-0 overflow-auto">
        <table className="dtable w-full">
          <thead className="sticky top-0 z-10 bg-panel">
            <tr>
              {COLUMNS.map((c) => {
                const on = sort.key === c.key;
                const label = c.key === "drift" && driftDefinition ? <Tooltip text={driftDefinition}>{c.label}</Tooltip> : c.label;
                return (
                  <th key={c.key} scope="col" aria-sort={on ? (sort.desc ? "descending" : "ascending") : "none"} className={`${c.numeric ? "" : "!text-left"} ${c.hide ?? ""}`}>
                    <button type="button" onClick={() => onSort(c.key)} title={c.title} className={`whitespace-nowrap ${on ? "text-fg" : "text-muted hover:text-fg"}`}>
                      {label}
                      <span className="ml-0.5 inline-block w-2 text-dim" aria-hidden>
                        {on ? (sort.desc ? "↓" : "↑") : ""}
                      </span>
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => {
              const meta = info(securities, p.ticker);
              const href = terminalLink({ code: "DATA", ticker: p.ticker });
              const d = drift(p);
              return (
                <tr key={p.ticker} onClick={() => router.push(href)} className="cursor-pointer hover:bg-raised">
                  <td>
                    <Link href={href} onClick={(e) => e.stopPropagation()} className="num text-fg decoration-amber underline-offset-2 hover:underline" title={`DATA ${p.ticker} in the terminal`}>
                      {p.ticker}
                    </Link>
                  </td>
                  <td className="!text-left hidden max-w-48 truncate text-muted md:table-cell">{meta.name}</td>
                  <td className="!text-left hidden text-muted xl:table-cell">{meta.sector}</td>
                  <td className="!text-left hidden text-muted lg:table-cell">{p.currency}</td>
                  <td className="hidden text-right xl:table-cell">{num(p.shares, 2)}</td>
                  <td className="hidden text-right lg:table-cell">{price(p.price_eur)}</td>
                  <td className="text-right">{eur(p.value_eur)}</td>
                  <td className="text-right">{pct(p.weight, 1)}</td>
                  <td className="hidden text-right text-muted sm:table-cell">{pct(p.target_weight, 1)}</td>
                  <td className="hidden text-right md:table-cell">{`${d > 0 ? "+" : ""}${(d * 100).toFixed(1)}pp`}</td>
                  <td className={`hidden text-right sm:table-cell ${tone(p.pnl_eur)}`}>{eur(p.pnl_eur)}</td>
                  <td className={`text-right ${tone(p.pnl_pct)}`}>{pct(p.pnl_pct, 1, true)}</td>
                  <td className="hidden text-right md:table-cell"><DayChange value={p.day_change_pct} move={moves?.[p.ticker]} /></td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t border-line-strong font-medium">
              <td>{filter ? "Shown" : "Total"}</td>
              <td className="hidden md:table-cell" />
              <td className="hidden xl:table-cell" />
              <td className="hidden lg:table-cell" />
              <td className="hidden xl:table-cell" />
              <td className="hidden lg:table-cell" />
              <td className="text-right">{eur(shown.value)}</td>
              <td className="text-right">{pct(shown.weight, 1)}</td>
              <td className="hidden text-right text-muted sm:table-cell">{pct(shown.target, 1)}</td>
              <td className="hidden md:table-cell" />
              <td className={`hidden text-right sm:table-cell ${tone(shown.pnl)}`}>{eur(shown.pnl)}</td>
              <td className={`text-right ${tone(shown.pnl)}`}>{pct(shown.cost > 0 ? shown.pnl / shown.cost : null, 1, true)}</td>
              <td className="hidden md:table-cell" />
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
