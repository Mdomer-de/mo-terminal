"use client";

import { useEffect, useRef } from "react";
import { BarChart, HeatmapChart, LineChart, ScatterChart } from "echarts/charts";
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
import { CanvasRenderer } from "echarts/renderers";

registerCharts([
  LineChart,
  BarChart,
  HeatmapChart,
  ScatterChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  DataZoomComponent,
  MarkLineComponent,
  MarkAreaComponent,
  VisualMapComponent,
  CanvasRenderer,
]);

export const CHART = {
  amber: "#ffa828",
  fg: "#d6d9de",
  muted: "#7c838e",
  dim: "#4b515b",
  line: "#20242b",
  up: "#2fd17c",
  down: "#ff5552",
  info: "#6aa9ff",
  violet: "#b48cff",
  font: "IBM Plex Mono, ui-monospace, monospace",
};

/** Shared axis/tooltip styling so every chart reads as part of one terminal. */
export const base = {
  backgroundColor: "transparent",
  animation: false,
  textStyle: { fontFamily: CHART.font, color: CHART.muted, fontSize: 10 },
  grid: { left: 48, right: 16, top: 24, bottom: 24, containLabel: false },
  tooltip: {
    trigger: "axis",
    backgroundColor: "#12151a",
    borderColor: "#2d323b",
    textStyle: { color: CHART.fg, fontFamily: CHART.font, fontSize: 11 },
    axisPointer: { lineStyle: { color: CHART.dim }, crossStyle: { color: CHART.dim } },
  },
  legend: {
    top: 0,
    right: 8,
    itemWidth: 12,
    itemHeight: 2,
    textStyle: { color: CHART.muted, fontSize: 10 },
  },
};

export const timeAxis = (dates: string[]) => ({
  type: "category" as const,
  data: dates,
  boundaryGap: false,
  axisLine: { lineStyle: { color: CHART.line } },
  axisTick: { show: false },
  axisLabel: { color: CHART.muted, fontSize: 10, hideOverlap: true },
  splitLine: { show: false },
});

export const valueAxis = (format?: (v: number) => string) => ({
  type: "value" as const,
  scale: true,
  axisLine: { show: false },
  axisLabel: { color: CHART.muted, fontSize: 10, formatter: format },
  splitLine: { lineStyle: { color: "#171a1f" } },
});

export interface ChartSize {
  width: number;
  height: number;
}

/** A static option, or one built from the chart's current size (re-applied on resize). */
export type ChartOption = EChartsCoreOption | ((size: ChartSize) => EChartsCoreOption);

function applyOption(instance: ECharts, el: HTMLElement, option: ChartOption) {
  const resolved =
    typeof option === "function" ? option({ width: el.clientWidth, height: el.clientHeight }) : option;
  instance.setOption(resolved, { notMerge: true });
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
