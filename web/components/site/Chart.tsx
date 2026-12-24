"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { pct } from "@/lib/format";

/** An SVG drawn at its real size in pixels, so text and lines never stretch. */
export function Chart({ label, className = "chart", children }: { label: string; className?: string; children: (width: number, height: number) => ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<[number, number] | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([e]) => setSize([e.contentRect.width, e.contentRect.height]));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div className={className} ref={box}>
      {size && size[0] > 0 && (
        <svg role="img" aria-label={label} viewBox={`0 0 ${size[0]} ${size[1]}`}>
          {children(...size)}
        </svg>
      )}
    </div>
  );
}

export type Point = readonly [number, number];
export const line = (points: readonly Point[]): string => points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");

export interface Bar {
  key: string;
  label: string;
  /** Length, as a part of the full width. */
  part: number;
  text: string;
  tone?: "ink" | "soft";
}

/** Horizontal bars with their label in front and their figure behind. */
export function Bars({ bars }: { bars: readonly Bar[] }) {
  return (
    <ul className="bars">
      {bars.map((b) => (
        <li key={b.key}>
          <span>{b.label}</span>
          <i className={b.tone} style={{ width: `${Math.max(0.6, Math.min(1, b.part) * 100)}%` }} />
          <span>{b.text}</span>
        </li>
      ))}
    </ul>
  );
}

/** Parts of a whole that can be negative: those are drawn in grey. */
export function PartBars({ parts, digits = 0 }: { parts: readonly { key: string; label: string; value: number }[]; digits?: number }) {
  const longest = Math.max(...parts.map((p) => Math.abs(p.value)), 1e-9);
  return <Bars bars={parts.map((p) => ({ key: p.key, label: p.label, part: Math.abs(p.value) / longest, text: pct(p.value, digits).replace("-", "−"), tone: p.value < 0 ? "soft" : undefined }))} />;
}

/** Each holding's part of the money above its part of the risk. */
export function MoneyRiskBars({ parts }: { parts: readonly { ticker: string; name: string; money: number; risk: number }[] }) {
  const longest = Math.max(...parts.flatMap((p) => [p.money, p.risk]));
  const width = (v: number) => ({ width: `${Math.max(0.6, (Math.max(v, 0) / longest) * 100)}%` });
  return (
    <>
      <p className="key">
        <span className="money">Money</span>
        <span className="risk">Risk</span>
      </p>
      <ul className="bars twin">
        {parts.map((p) => (
          <li key={p.ticker}>
            <span>{p.name}</span>
            <span>
              <i className="soft" style={width(p.money)} />
              <i style={width(p.risk)} />
            </span>
            <span>
              {pct(p.money, 0)}, risk {pct(p.risk, 0).replace("-", "−")}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
