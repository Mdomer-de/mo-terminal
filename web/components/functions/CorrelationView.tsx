"use client";

import { useMemo } from "react";
import { base, CHART, EChart } from "@/components/charts/EChart";
import { BetaMethodToggle, betaMethodLabel, Kpi, KpiStrip, Load, SectionTitle, SubjectNote } from "@/components/ui";
import { num } from "@/lib/format";
import { useRiskReport } from "@/lib/store";
import type { RiskReport } from "@/lib/types";

function Heatmap({ report }: { report: RiskReport }) {
  const option = useMemo(() => {
    const { labels, matrix } = report.correlation;
    const data = matrix.flatMap((row, i) => row.map((v, j) => [j, i, Number(v.toFixed(2))]));
    return {
      ...base,
      tooltip: {
        ...base.tooltip,
        trigger: "item",
        formatter: (p: { value: [number, number, number] }) =>
          `${labels[p.value[1]]} × ${labels[p.value[0]]}<br/><b>${p.value[2].toFixed(2)}</b>`,
      },
      grid: { left: 64, right: 56, top: 8, bottom: 56 },
      xAxis: { type: "category", data: labels, axisLabel: { color: CHART.muted, fontSize: 10, rotate: 45, interval: 0 }, axisLine: { show: false }, axisTick: { show: false }, splitArea: { show: false } },
      yAxis: { type: "category", data: labels, inverse: true, axisLabel: { color: CHART.muted, fontSize: 10, interval: 0 }, axisLine: { show: false }, axisTick: { show: false } },
      visualMap: {
        min: -1, max: 1, calculable: false, orient: "vertical", right: 4, top: "middle", itemHeight: 140, itemWidth: 10,
        textStyle: { color: CHART.muted, fontSize: 10 },
        // Diverging scale: negative = blue, zero = neutral, positive = amber (no red/green: those mean up/down)
        inRange: { color: ["#2f6fd1", "#1b2a40", "#15181d", "#4a3212", "#ffa828"] },
      },
      series: [
        {
          type: "heatmap",
          data,
          label: { show: labels.length <= 14, color: "#e8eaed", fontSize: 9, formatter: (p: { value: number[] }) => p.value[2].toFixed(2) },
          itemStyle: { borderColor: "#07080a", borderWidth: 1 },
          emphasis: { itemStyle: { borderColor: CHART.amber, borderWidth: 1 } },
        },
      ],
    };
  }, [report]);
  return <EChart option={option} />;
}

export function CorrelationView() {
  const resource = useRiskReport();
  return (
    <Load resource={resource}>
      {(r) => {
        const { labels, matrix } = r.correlation;
        let hi = { v: -2, a: "", b: "" };
        let lo = { v: 2, a: "", b: "" };
        matrix.forEach((row, i) =>
          row.forEach((v, j) => {
            if (j <= i) return;
            if (v > hi.v) hi = { v, a: labels[i], b: labels[j] };
            if (v < lo.v) lo = { v, a: labels[i], b: labels[j] };
          }),
        );
        return (
          <div className="flex h-full flex-col">
            <KpiStrip>
              <Kpi label="Avg pairwise corr" value={num(r.kpis.average_correlation)} />
              <Kpi label="Divers. ratio" value={num(r.kpis.diversification_ratio)} sub="weighted vol / portfolio vol" />
              <Kpi label="Highest corr" value={num(hi.v)} sub={`${hi.a} / ${hi.b}`} />
              <Kpi label="Lowest corr" value={num(lo.v)} sub={`${lo.a} / ${lo.b}`} />
              <Kpi label="Corr to bench." value={num(r.kpis.correlation_to_benchmark)} sub={r.benchmark} />
              <Kpi label="Tracking err." value={`${((r.kpis.tracking_error ?? 0) * 100).toFixed(1)}%`} sub="annualised" />
              <Kpi label="Holdings" value={String(labels.length)} />
              <Kpi label="Method" value={betaMethodLabel(r.settings.beta_method)} sub={r.settings.beta_method === "weekly" ? "weekly EUR returns" : r.settings.beta_method === "dimson" ? "daily, ±1-day lead/lag" : "daily EUR returns"} />
            </KpiStrip>
            <SectionTitle right={<span className="flex items-center gap-2"><BetaMethodToggle /><SubjectNote report={r} /></span>}>Correlation matrix</SectionTitle>
            <div className="min-h-48 flex-1">
              <Heatmap report={r} />
            </div>
          </div>
        );
      }}
    </Load>
  );
}
