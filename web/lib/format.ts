const DASH = "—";

const ok = (v: number | null | undefined): v is number =>
  v !== null && v !== undefined && Number.isFinite(v);

export const pct = (v: number | null | undefined, digits = 2, signed = false): string => {
  if (!ok(v)) return DASH;
  const s = `${(v * 100).toFixed(digits)}%`;
  return signed && v > 0 ? `+${s}` : s;
};

export const num = (v: number | null | undefined, digits = 2): string =>
  ok(v) ? v.toFixed(digits) : DASH;

export const eur = (v: number | null | undefined, digits = 0): string => {
  if (!ok(v)) return DASH;
  const amount = Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return `${v < 0 && /[1-9]/.test(amount) ? "-" : ""}€${amount}`;
};

/** Compact EUR for KPI tiles: €1.25M, €830K. */
export const eurCompact = (v: number | null | undefined): string => {
  if (!ok(v)) return DASH;
  const a = Math.abs(v);
  const sign = v < 0 ? "-" : "";
  if (a >= 1e9) return `${sign}€${(a / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${sign}€${(a / 1e6).toFixed(2)}M`;
  if (a >= 1e4) return `${sign}€${(a / 1e3).toFixed(1)}K`;
  return eur(v);
};

export const price = (v: number | null | undefined): string =>
  ok(v) ? v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : DASH;

/** Tailwind class for an up/down number (green/red are reserved for direction only). */
export const tone = (v: number | null | undefined): string =>
  !ok(v) || v === 0 ? "text-fg" : v > 0 ? "text-up" : "text-down";
