"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { MissingNumbers } from "@/components/site/MissingNumbers";
import { eur, eurCompact } from "@/lib/format";
import { DEFAULTS } from "@/lib/settings";
import { EXAMPLE_START, fallLabel, growth, growthSummary, valueSentence, type Growth } from "@/lib/site/example";
import { useSnapshot } from "@/lib/store";

const NARROW = 700;

interface Size {
  width: number;
  height: number;
}

/** The example portfolio since its start as an amber hill, with a slider through time. */
export function GrowthChart() {
  const snapshot = useSnapshot();
  const dataset = snapshot.status === "ready" ? snapshot.data.dataset : null;
  const g = useMemo(() => (dataset ? growth(dataset, DEFAULTS.investedEur) : null), [dataset]);
  const [picked, setPicked] = useState<number | null>(null);
  const [size, setSize] = useState<Size | null>(null);
  const hill = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = hill.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const last = g ? g.dates.length - 1 : 0;
  const day = Math.min(picked ?? last, last);
  const narrow = !!size && size.width < NARROW;

  return (
    <div className="hill" ref={hill}>
      {g && size && <Hill g={g} day={day} size={size} narrow={narrow} />}
      {snapshot.status === "error" ? (
        <MissingNumbers retry={snapshot.retry} />
      ) : (
        <div className="scrub wrap">
          <output htmlFor="day" aria-live="off">
            {g ? valueSentence(g, day) : `Loading prices since ${EXAMPLE_START}…`}
            {g && narrow && day > 0 && ` In world stocks: ${eur(g.benchmark[day])}.`}
          </output>
          <input
            id="day"
            type="range"
            aria-label="Move through time"
            aria-valuetext={g ? valueSentence(g, day) : undefined}
            min={0}
            max={last}
            value={day}
            disabled={!g}
            onChange={(e) => setPicked(Number(e.target.value))}
          />
        </div>
      )}
    </div>
  );
}

const path = (points: [number, number][]) => points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");

function Hill({ g, day, size: { width: W, height: H }, narrow }: { g: Growth; day: number; size: Size; narrow: boolean }) {
  const last = g.dates.length - 1;
  const geometry = useMemo(() => {
    const [top, bottom] = narrow ? [70, 184] : [54, 124]; // room for the labels and the slider
    const all = [...g.value, ...g.benchmark];
    const low = Math.min(...all);
    const high = Math.max(...all);
    const y = (v: number) => top + (1 - (v - low) / (high - low || 1)) * (H - top - bottom);
    const x = (i: number) => (i / (last || 1)) * W;
    const value = g.value.map((v, i): [number, number] => [x(i), y(v)]);
    const market = g.benchmark.map((v, i): [number, number] => [x(i), y(v)]);
    /** Height of the lines over a stretch, so a label can stay clear of both. */
    const span = (from: number, to: number, lines: [number, number][][]) =>
      lines.flatMap((line) => line.filter(([px]) => px >= from && px <= to).map(([, py]) => py));
    return { value, market, span };
  }, [g, H, W, last, narrow]);
  const { value, market, span } = geometry;

  const font = narrow ? 15 : 17;
  const [px, py] = value[day];
  const low = g.fall ? value[g.dates.indexOf(g.fall.trough)] : null;
  const label = g.fall ? fallLabel(g.fall) : null;
  // The label sits above both lines, on the side of its marker with more room.
  const side = low && low[0] > W * 0.6 ? -1 : 1;
  const labelWidth = font * 10;
  const clear = low ? Math.max(font * 2 + 6, Math.min(...span(Math.min(low[0], low[0] + side * labelWidth), Math.max(low[0], low[0] + side * labelWidth), [value, market])) - 14) : 0;
  // World stocks are named under their line, where the hill is widest.
  const marketY = Math.min(H - (narrow ? 184 : 124) + 22, Math.max(...span(W - 300, W, [market])) + 28);

  return (
    <svg role="img" aria-label={growthSummary(g)} viewBox={`0 0 ${W} ${H}`}>
      <path className="area" d={`${path(value)}L${W} ${H}L0 ${H}Z`} />
      <path className="market" d={path(market)} />
      {low && label && (
        <>
          <path className="marker" d={`M${low[0]} ${low[1] - 6}V${clear - font - 8}`} />
          <text x={low[0] + side * 9} y={clear - font - 2} textAnchor={side < 0 ? "end" : "start"} fontSize={font} fontWeight={600}>
            {label[0]}
          </text>
          <text x={low[0] + side * 9} y={clear} textAnchor={side < 0 ? "end" : "start"} fontSize={font}>
            {label[1]}
          </text>
        </>
      )}
      {!narrow && (
        <text x={W - 20} y={marketY} textAnchor="end" fontSize={font} fontWeight={500}>
          World stock market {eurCompact(g.benchmark[last])}
        </text>
      )}
      {day < last && <path className="marker" d={`M${px} ${py}V${H}`} opacity={0.6} />}
      <circle cx={Math.max(9, Math.min(px, W - 9))} cy={py} r={8} />
    </svg>
  );
}
