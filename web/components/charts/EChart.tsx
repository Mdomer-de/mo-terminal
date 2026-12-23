"use client";

import { useEffect, useRef } from "react";
import { BarChart, HeatmapChart, LineChart, PieChart, ScatterChart } from "echarts/charts";
import {
  DataZoomComponent,
  GridComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  TooltipComponent,
  VisualMapComponent,
} from "echarts/components";
import { connect, init, use as registerCharts, type ECharts, type EChartsCoreOption } from "echarts/core";
import { LabelLayout } from "echarts/features";
import { CanvasRenderer } from "echarts/renderers";

registerCharts([
  LineChart,
  BarChart,
  HeatmapChart,
  ScatterChart,
  PieChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  DataZoomComponent,
  MarkLineComponent,
  MarkAreaComponent,
  VisualMapComponent,
  LabelLayout,
  CanvasRenderer,
]);

/**
 * Chart colours, matching the tokens in app/globals.css.
 * - The subject (portfolio or security) is drawn in ink, the benchmark in grey, dashed.
 * - Other series take `series` slots in this fixed order (checked for colour-blind
 *   separation on the panel colour): blue, magenta, violet, aqua, orange.
 * - Red is for losses only; amber only marks the selected item.
 */
export const CHART = {
  ink: "#e6e8eb",
  benchmark: "#9aa1ab",
  series: ["#338ced", "#e24d8b", "#9887ef", "#00a888", "#d9782d"] as const,
  amber: "#ffb000",
  fg: "#e6e8eb",
  muted: "#9aa1ab",
  dim: "#868d97",
  line: "#2a313a",
  grid: "#1c2128",
  panel: "#101318",
  raised: "#181c23",
  neutral: "#3a424d",
  up: "#3dd68c",
  down: "#ff5c5c",
  /** Replaced at runtime with the loaded Plex Mono family (see applyOption). */
  font: "ui-monospace, monospace",
};

/** Shared axis/tooltip styling so every chart reads as part of one terminal. */
export const base = {
  backgroundColor: "transparent",
  animation: false,
  textStyle: { fontFamily: CHART.font, color: CHART.muted, fontSize: 11 },
  grid: { left: 48, right: 16, top: 28, bottom: 24, containLabel: false },
  tooltip: {
    trigger: "axis",
    backgroundColor: CHART.raised,
    borderColor: CHART.line,
    padding: [6, 8],
    textStyle: { color: CHART.fg, fontFamily: CHART.font, fontSize: 11 },
    axisPointer: { lineStyle: { color: CHART.dim }, crossStyle: { color: CHART.dim } },
  },
  legend: {
    top: 0,
    right: 8,
    itemWidth: 12,
    itemHeight: 2,
    itemGap: 12,
    textStyle: { color: CHART.muted, fontSize: 11 },
  },
};

export const timeAxis = (dates: string[]) => ({
  type: "category" as const,
  data: dates,
  boundaryGap: false,
  axisLine: { lineStyle: { color: CHART.line } },
  axisTick: { show: false },
  axisLabel: { color: CHART.muted, fontSize: 11, hideOverlap: true },
  splitLine: { show: false },
});

export const valueAxis = (format?: (v: number) => string) => ({
  type: "value" as const,
  scale: true,
  axisLine: { show: false },
  axisLabel: { color: CHART.muted, fontSize: 11, formatter: format },
  splitLine: { lineStyle: { color: CHART.grid } },
});

export interface ChartSize {
  width: number;
  height: number;
}

/** A static option, or one built from the chart's current size (re-applied on resize). */
export type ChartOption = EChartsCoreOption | ((size: ChartSize) => EChartsCoreOption);

/** The font family next/font registered for Plex Mono (its real name is generated). */
let monoFamily: string | null = null;
function chartFont(): string {
  if (monoFamily === null) {
    const loaded = getComputedStyle(document.documentElement).getPropertyValue("--font-plex-mono").trim();
    monoFamily = loaded ? `${loaded}, ${CHART.font}` : CHART.font;
  }
  return monoFamily;
}

type WithText = { textStyle?: Record<string, unknown>; tooltip?: { textStyle?: Record<string, unknown> } };

function applyOption(instance: ECharts, el: HTMLElement, option: ChartOption) {
  const resolved = (
    typeof option === "function" ? option({ width: el.clientWidth, height: el.clientHeight }) : option
  ) as EChartsCoreOption & WithText;
  const font = chartFont();
  const themed = {
    ...resolved,
    textStyle: { ...resolved.textStyle, fontFamily: font },
    ...(resolved.tooltip && { tooltip: { ...resolved.tooltip, textStyle: { ...resolved.tooltip.textStyle, fontFamily: font } } }),
  };
  instance.setOption(themed, { notMerge: true });
}

/** Charts that share a time axis: the crosshair moves across all of them together. */
export const timeGroup = (subject: string | undefined) => `time:${subject ?? "portfolio"}`;

export function EChart({
  option,
  className,
  group,
  onClick,
}: {
  option: ChartOption;
  className?: string;
  /** Charts in the same group share their crosshair and tooltip (same dates required). */
  group?: string;
  onClick?: (params: { data?: unknown; value?: unknown; seriesType?: string }) => void;
}) {
  const clickRef = useRef(onClick);
  useEffect(() => {
    clickRef.current = onClick;
  }, [onClick]);
  const ref = useRef<HTMLDivElement>(null);
  const chart = useRef<ECharts | null>(null);
  const latest = useRef(option);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const instance = init(el, undefined, { renderer: "canvas" });
    chart.current = instance;
    instance.on("click", (p) => clickRef.current?.(p as Parameters<NonNullable<typeof onClick>>[0]));
    const observer = new ResizeObserver(() => {
      if (typeof latest.current === "function") applyOption(instance, el, latest.current);
      instance.resize();
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      instance.dispose();
      chart.current = null;
    };
  }, []);

  useEffect(() => {
    const instance = chart.current;
    if (!instance || !group) return;
    instance.group = group;
    connect(group);
    return () => {
      instance.group = "";
    };
  }, [group]);

  useEffect(() => {
    latest.current = option;
    if (chart.current && ref.current) applyOption(chart.current, ref.current, option);
  }, [option]);

  return <div ref={ref} className={className ?? "h-full w-full"} />;
}
