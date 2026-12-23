"use client";

import { eur, eurCompact, pct } from "@/lib/format";
import type { CrisisAnswer } from "@/lib/site/answers";
import { longDate } from "@/lib/site/example";
import { benchmarkValue, marketName, type Facts } from "@/lib/site/facts";
import { Chart, line, type Point } from "./Chart";

const minus = (s: string): string => s.replace("-", "−");
const capital = (s: string): string => s[0].toUpperCase() + s.slice(1);

/** Portfolio and benchmark since the first day, with the amount put in as the base line. */
export function GrowthLines({ f }: { f: Facts }) {
  const { history, dates, invested_eur: put } = f.positions;
  const market = benchmarkValue(f);
  const name = capital(marketName(f.ds));
  const [now, then] = [history[history.length - 1], market[market.length - 1]];
  const [lo, hi] = [Math.min(...history, ...market), Math.max(...history, ...market)];
  const years = [...new Set(dates.map((d) => d.slice(0, 4)))].slice(1);
  return (
    <>
      <p className="key">
        <span className="ink">This portfolio, {eurCompact(now)}</span>
        <span className="dashed">
          {name}, {eurCompact(then)}
        </span>
      </p>
      <Chart label={`${eur(put)} grew to ${eur(now)} in this portfolio and to ${eur(then)} in ${marketName(f.ds)}.`}>
        {(W, H) => {
          const x = (i: number) => (i / (dates.length - 1 || 1)) * W;
          const y = (v: number) => 12 + (1 - (v - lo) / (hi - lo || 1)) * (H - 44);
          const points = (xs: number[]): Point[] => xs.map((v, i) => [x(i), y(v)]);
          return (
            <>
              {years.map((year) => {
                const at = x(dates.findIndex((d) => d.startsWith(year)));
                return (
                  <g key={year}>
                    <path className="gridline" d={`M${at} 0V${H - 22}`} />
                    {at < W - 40 && (
                      <text className="soft" x={at + 5} y={H - 5}>
                        {year}
                      </text>
                    )}
                  </g>
                );
              })}
              <path className="base" d={`M0 ${y(put)}H${W}`} />
              <text className="soft" x={W} y={y(put) + 18} textAnchor="end">
                {eurCompact(put)} put in
              </text>
              <path className="line market" d={line(points(market))} />
              <path className="line own" d={line(points(history))} />
            </>
          );
        }}
      </Chart>
    </>
  );
}

/** How often each size of daily gain or loss happened; the days beyond VaR in red. */
export function DayHistogram({ f, limit }: { f: Facts; limit: number }) {
  const { edges, counts } = f.report.histogram;
  const beyond = f.returns.portfolio.filter((r) => r < -limit).length;
  const [lo, hi] = [edges[0], edges[edges.length - 1]];
  const most = Math.max(...counts);
  return (
    <Chart label={`Daily gains and losses on ${f.returns.portfolio.length} days. ${beyond} days lost more than ${eur(limit * f.amount)}.`}>
      {(W, H) => {
        const x = (v: number) => ((v - lo) / (hi - lo || 1)) * W;
        const y = (c: number) => H - 28 - (c / most) * (H - 60);
        const at = x(-limit);
        const start = at > 130;
        // Round amounts for the axis: as many as fit without touching.
        const step = [0.005, 0.01, 0.02, 0.025, 0.05, 0.1, 0.2].find((s) => (s / (hi - lo)) * W > 66) ?? 0.5;
        const ticks = Array.from({ length: 41 }, (_, i) => (i - 20) * step).filter((v) => x(v) > 34 && x(v) < W - 34);
        return (
          <>
            {counts.map((c, i) => (
              <rect key={i} className={edges[i + 1] <= -limit + 1e-12 ? "loss" : "calm"} x={x(edges[i]) + 0.5} y={y(c)} width={Math.max(1, W / counts.length - 1)} height={H - 28 - y(c)} />
            ))}
            <path className="limit" d={`M${at} 16V${H - 28}`} />
            <text x={start ? at - 10 : at + 10} y={28} textAnchor={start ? "end" : "start"} className="loss strong">
              {beyond} worse days
            </text>
            {ticks.map((v) => (
              <text key={v} className="soft" x={x(v)} y={H - 6} textAnchor="middle">
                {v === 0 ? "€0" : `${v < 0 ? "−" : "+"}${eurCompact(Math.abs(v) * f.amount).replace(/\.0+(?=\D|$)/, "")}`}
              </text>
            ))}
          </>
        );
      }}
    </Chart>
  );
}

/** How far the portfolio was below its earlier high on each day. */
export function FallArea({ f }: { f: Facts }) {
  const depth = f.report.timeseries.series.drawdown.map((v) => v ?? 0);
  const { dates } = f.report.timeseries;
  const low = depth.reduce((a, v, i) => (v < depth[a] ? i : a), 0);
  const label = `${minus(pct(depth[low], 1))} in ${longDate(dates[low]).split(" ").slice(1).join(" ")}`;
  return (
    <Chart label={`How far the portfolio was below its earlier high. The deepest point: ${label}.`}>
      {(W, H) => {
        const x = (i: number) => (i / (dates.length - 1 || 1)) * W;
        const y = (v: number) => 22 + (v / (depth[low] || -1)) * (H - 46);
        return (
          <>
            <path className="fall" d={`${line(depth.map((v, i) => [x(i), y(v)]))}L${W} ${y(0)}L0 ${y(0)}Z`} />
            <path className="base" d={`M0 ${y(0)}H${W}`} />
            <text className="soft" x={0} y={14}>
              At its highest so far
            </text>
            {depth[low] < 0 && (
              <text className="loss strong" x={Math.max(80, Math.min(W - 80, x(low)))} y={y(depth[low]) + 18} textAnchor="middle">
                {label}
              </text>
            )}
          </>
        );
      }}
    </Chart>
  );
}

/** The portfolio and the market day by day through a crisis. */
export function CrisisPath({ answer, market, dates }: { answer: CrisisAnswer; market: number[] | null; dates: string[] }) {
  const own = answer.outcome.path;
  const all = [...own, ...(market ?? [])];
  const [lo, hi] = [Math.min(...all), Math.max(...all, 1)];
  const share = (v: number) => `${v < 0 ? "−" : "+"}${pct(Math.abs(v), 1)}`;
  return (
    <>
      <p className="key">
        <span className="red">This portfolio, {share(answer.outcome.total_return)}</span>
        {answer.market !== null && <span className="dashed">World stock market, {share(answer.market)}</span>}
      </p>
      <Chart label={`From ${longDate(dates[0])} to ${longDate(dates[dates.length - 1])}: this portfolio ${share(answer.outcome.total_return)}${answer.market === null ? "" : `, the world stock market ${share(answer.market)}`}.`}>
        {(W, H) => {
          const x = (i: number) => (i / (dates.length - 1 || 1)) * W;
          const y = (v: number) => 20 + ((hi - v) / (hi - lo || 1)) * (H - 48);
          const points = (xs: number[]): Point[] => xs.map((v, i) => [x(i), y(v)]);
          return (
            <>
              <path className="fall faint" d={`${line(points(own))}L${W} ${y(1)}L0 ${y(1)}Z`} />
              <path className="base" d={`M0 ${y(1)}H${W}`} />
              <text className="soft" x={W} y={y(1) - 6} textAnchor="end">
                What you started with
              </text>
              {market && <path className="line market" d={line(points(market))} />}
              <path className="line red" d={line(points(own))} />
              <text className="soft" x={0} y={H - 4}>
                {longDate(dates[0])}
              </text>
              <text className="soft" x={W} y={H - 4} textAnchor="end">
                {longDate(dates[dates.length - 1])}
              </text>
            </>
          );
        }}
      </Chart>
    </>
  );
}

/** The last four weeks of gains and losses against the VaR line. */
export function RecentDays({ f }: { f: Facts }) {
  const days = f.returns.portfolio.slice(-20);
  const limit = f.report.kpis.var_95;
  const beyond = days.filter((r) => r < -limit).length;
  const [lo, hi] = [Math.min(...days, -limit), Math.max(...days, 0)];
  const count = beyond === 0 ? "None" : beyond === 1 ? "One" : String(beyond);
  return (
    <Chart label={`Gain or loss on each of the last ${days.length} trading days. ${count} lost more than ${eur(limit * f.amount)}.`}>
      {(W, H) => {
        const y = (v: number) => 6 + ((hi - v) / (hi - lo || 1)) * (H - 30);
        const w = W / days.length;
        return (
          <>
            {days.map((r, i) => (
              <rect key={i} className={r < -limit ? "loss" : "calm"} x={i * w + 1.5} y={Math.min(y(0), y(r))} width={w - 3} height={Math.max(1, Math.abs(y(r) - y(0)))} />
            ))}
            <path className="limit" d={`M0 ${y(-limit)}H${W}`} />
            <text className="soft" x={0} y={H - 4}>
              Last {days.length} trading days, line at −{eur(limit * f.amount)}
            </text>
          </>
        );
      }}
    </Chart>
  );
}
