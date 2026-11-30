"use client";

import { useEffect, useRef } from "react";
import { BarChart, HeatmapChart, LineChart } from "echarts/charts";
import {
  DataZoomComponent,
  GridComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  TooltipComponent,
  VisualMapComponent,
} from "echarts/components";
import { init, use as registerCharts, type ECharts, type EChartsCoreOption } from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";

registerCharts([
  LineChart,
  BarChart,
  HeatmapChart,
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

export function EChart({ option, className }: { option: EChartsCoreOption; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const chart = useRef<ECharts | null>(null);

  useEffect(() => {
    if (!ref.current) return;
    const instance = init(ref.current, undefined, { renderer: "canvas" });
    chart.current = instance;
    const observer = new ResizeObserver(() => instance.resize());
    observer.observe(ref.current);
    return () => {
      observer.disconnect();
      instance.dispose();
      chart.current = null;
    };
  }, []);

  useEffect(() => {
    chart.current?.setOption(option, { notMerge: true });
  }, [option]);

  return <div ref={ref} className={className ?? "h-full w-full"} />;
}
