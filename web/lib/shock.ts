// The custom-shock form: what the user types (percent and points) to a shock and back,
// plus the ready-made examples.

import { FACTORS } from "./quant/stress";
import type { CrisisMove, Factor, Shock } from "./types";

export type ShockForm = Record<Factor, string>;

export interface ShockField {
  label: string;
  unit: "%" | "points";
  /** Inclusive limits, in the unit shown. */
  min: number;
  max: number;
  hint: string;
}

export const SHOCK_FIELDS: Record<Factor, ShockField> = {
  us: { label: "US shares", unit: "%", min: -90, max: 100, hint: "Move of the US large-cap share index" },
  europe: { label: "European shares", unit: "%", min: -90, max: 100, hint: "Move of the euro-area share index" },
  rates: { label: "Interest rates", unit: "points", min: -5, max: 5, hint: "Move of the US 10-year government bond yield, in percentage points" },
  dollar: { label: "Dollar", unit: "%", min: -50, max: 50, hint: "Move of the dollar against the euro. Minus = the dollar falls, so US holdings lose in EUR" },
};

const scale = (f: Factor) => (SHOCK_FIELDS[f].unit === "%" ? 100 : 1);

export interface Preset {
  id: string;
  label: string;
  title: string;
  shock: Shock;
}

export const PRESETS: readonly Preset[] = [
  { id: "shares", label: "Share crash", title: "US and European shares fall by 30%", shock: { us: -0.3, europe: -0.3, rates: 0, dollar: 0 } },
  { id: "rates", label: "Rate shock", title: "Interest rates rise by 2 points", shock: { us: 0, europe: 0, rates: 2, dollar: 0 } },
  { id: "dollar", label: "Dollar slump", title: "The dollar loses 15% against the euro", shock: { us: 0, europe: 0, rates: 0, dollar: -0.15 } },
  { id: "stagflation", label: "Stagflation", title: "Shares fall by 20% while interest rates rise by 2 points", shock: { us: -0.2, europe: -0.2, rates: 2, dollar: 0 } },
];

/** The real market moves of the past crises, e.g. "2008-sized". */
export const crisisPresets = (crises: readonly CrisisMove[]): Preset[] =>
  crises.map(({ id, name, us, europe, rates, dollar }) => ({
    id,
    label: `${name.match(/COVID|\d{4}/)?.[0] ?? name}-sized`,
    title: `The real market moves of the ${name}`,
    shock: { us, europe, rates, dollar },
  }));

export const formOf = (shock: Shock): ShockForm =>
  Object.fromEntries(
    FACTORS.map((f) => [f, String(Number((shock[f] * scale(f)).toFixed(f === "rates" ? 2 : 1)))]),
  ) as ShockForm;

/** An empty or half-typed field ("-") counts as no move. */
export function parseShock(form: ShockForm): { shock: Shock; problem: null } | { shock: null; problem: string } {
  const shock = {} as Shock;
  for (const f of FACTORS) {
    const { label, unit, min, max } = SHOCK_FIELDS[f];
    const text = form[f].trim().replace("−", "-").replace(",", ".");
    const value = /^[+-]?$/.test(text) ? 0 : Number(text);
    if (!Number.isFinite(value)) return { shock: null, problem: `${label}: enter a number.` };
    if (value < min || value > max) return { shock: null, problem: `${label}: between ${min} and ${max} ${unit}.` };
    shock[f] = value / scale(f);
  }
  return { shock, problem: null };
}
