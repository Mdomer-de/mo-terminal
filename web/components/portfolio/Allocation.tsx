"use client";

import { useMemo, useState } from "react";
import { CHART, EChart } from "@/components/charts/EChart";
import { Segmented, SectionTitle } from "@/components/ui";
import { eur, eurCompact, pct } from "@/lib/format";
import { ALLOCATION_DIMS, groupAllocation, info, OTHER, slices, type AllocationDim, type AllocationGroup } from "@/lib/portfolio";
import type { Position } from "@/lib/quant/positions";
import type { SecurityInfo } from "@/lib/types";

/** Rows of the holdings table the allocation currently selects. */
export interface AllocationFilter {
  dim: AllocationDim;
  keys: string[];
  label: string;
}

const DIM_NAMES: Record<AllocationDim, string> = {
  holding: "Holding",
  sector: "Sector",
  country: "Country",
  currency: "Currency",
  asset_class: "Asset class",
};

/** Donut of today's (drifted) value by holding, sector, country, currency or asset class.
 *  Clicking a slice or a legend row filters the holdings table; clicking it again clears it. */
export function Allocation({
  positions,
  securities,
  total,
  filter,
  onFilter,
}: {
  positions: Position[];
  securities?: Record<string, SecurityInfo>;
  total: number;
  filter: AllocationFilter | null;
  onFilter: (f: AllocationFilter | null) => void;
}) {
  const [dim, setDim] = useState<AllocationDim>("sector");
  const groups = useMemo(() => groupAllocation(positions, dim, securities), [positions, dim, securities]);
  const shown = useMemo(() => slices(groups), [groups]);
  const colour = useMemo(() => {
    const named = new Map(shown.filter((g) => g.key !== OTHER).map((g, i) => [g.key, CHART.series[i]]));
    return (key: string) => named.get(key) ?? CHART.neutral;
  }, [shown]);
  const folded = useMemo(() => groups.slice(shown.length - 1).map((g) => g.key), [groups, shown]);

  const active = filter?.dim === dim ? new Set(filter.keys) : null;
  const toggle = (g: AllocationGroup) => {
    const keys = g.key === OTHER ? folded : [g.key];
    const same = active && keys.length === active.size && keys.every((k) => active.has(k));
    onFilter(same ? null : { dim, keys, label: `${DIM_NAMES[dim]}: ${g.key === OTHER ? `Other (${keys.length})` : g.key}` });
  };
  const isOn = (g: AllocationGroup) => !active || (g.key === OTHER ? folded : [g.key]).some((k) => active.has(k));

  const option = useMemo(
    () => ({
      tooltip: {
        trigger: "item",
        backgroundColor: CHART.raised,
        borderColor: CHART.line,
        textStyle: { color: CHART.fg, fontSize: 11 },
        formatter: (p: { name: string; value: number; percent: number }) => `${p.name}<br/>${eur(p.value)} · ${p.percent.toFixed(1)}%`,
      },
      series: [
        {
          type: "pie",
          radius: ["58%", "82%"],
          avoidLabelOverlap: false,
          label: { show: false },
          labelLine: { show: false },
          itemStyle: { borderColor: CHART.panel, borderWidth: 2 },
          emphasis: { scale: true, scaleSize: 3, label: { show: false } },
          data: shown.map((g) => ({
            name: g.key,
            value: g.value,
            itemStyle: { color: colour(g.key), opacity: isOn(g) ? 1 : 0.3 },
          })),
        },
      ],
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- isOn follows `active`
    [shown, colour, filter, dim],
  );

  return (
    <section className="flex min-h-0 flex-col bg-panel" aria-label="Allocation">
      <SectionTitle right={<Segmented label="Allocation by" options={ALLOCATION_DIMS} value={dim} onChange={setDim} />}>Allocation</SectionTitle>
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-2 p-2 sm:grid-cols-[minmax(180px,240px)_1fr]">
        <div className="relative h-[220px]">
          <EChart
            option={option}
            onClick={(p) => {
              const name = (p.data as { name?: string } | undefined)?.name;
              const g = shown.find((x) => x.key === name);
              if (g) toggle(g);
            }}
          />
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="num text-lg font-medium text-fg">{eurCompact(total)}</span>
            <span className="text-2xs text-muted">value today</span>
          </div>
        </div>
        <ul className="min-h-0 overflow-auto" aria-label={`Allocation by ${DIM_NAMES[dim].toLowerCase()}`}>
          {groups.map((g) => {
            const on = active?.has(g.key) ?? false;
            const label = dim === "holding" ? info(securities, g.key).name : null;
            return (
              <li key={g.key}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(g)}
                  className={`grid w-full grid-cols-[10px_1fr_auto_52px] min-h-6 items-center gap-2 px-1.5 py-0.5 text-left hover:bg-raised ${on ? "bg-raised shadow-[inset_2px_0_0_var(--amber)]" : ""}`}
                >
                  <span className="h-2.5 w-2.5" style={{ background: colour(g.key) }} aria-hidden />
                  <span className="truncate">
                    <span className={dim === "holding" ? "num text-fg" : "text-fg"}>{g.key}</span>
                    {label && label !== g.key && <span className="ml-1.5 text-dim">{label}</span>}
                  </span>
                  <span className="num text-muted">{eurCompact(g.value)}</span>
                  <span className="num text-right text-fg">{pct(g.weight, 1)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
