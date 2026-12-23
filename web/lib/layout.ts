// Workspace layout: four panels, each with a history of views (for BACK), the active panel and
// the grid size. Pure functions, saved per browser under a versioned key.

import { FUNCTION_MAP, pageFor, type PanelCommand } from "./commands";

export const LAYOUTS = [4, 2, 1] as const;
export type LayoutSize = (typeof LAYOUTS)[number];
export const PANEL_COUNT = 4;
const HISTORY_LIMIT = 20;
export const LAYOUT_KEY = "mo-terminal.layout.v1";

export interface LayoutState {
  /** One history stack per panel; the last entry is what the panel shows. */
  panels: PanelCommand[][];
  active: number;
  size: LayoutSize;
}

export const DEFAULT_LAYOUT: LayoutState = {
  panels: [[{ code: "RISK" }], [{ code: "VAR" }], [{ code: "ROLL" }], [{ code: "CORR" }]],
  active: 0,
  size: 4,
};

export const current = (s: LayoutState, i: number): PanelCommand => s.panels[i][s.panels[i].length - 1];

const same = (a: PanelCommand, b: PanelCommand) => a.code === b.code && a.ticker === b.ticker && a.ticker2 === b.ticker2;

/** Show `cmd` in panel `i`, remembering the previous view for BACK. */
export function show(s: LayoutState, i: number, cmd: PanelCommand): LayoutState {
  if (same(current(s, i), cmd)) return s;
  const panels = s.panels.map((stack, k) => (k === i ? [...stack, cmd].slice(-HISTORY_LIMIT) : stack));
  return { ...s, panels };
}

export function back(s: LayoutState, i: number): LayoutState {
  if (s.panels[i].length < 2) return s;
  return { ...s, panels: s.panels.map((stack, k) => (k === i ? stack.slice(0, -1) : stack)) };
}

/** Move panel `from` to position `to`; the others shift, and the moved panel stays active. */
export function move(s: LayoutState, from: number, to: number): LayoutState {
  if (from === to || to < 0 || to >= s.panels.length) return s;
  const panels = [...s.panels];
  const [moved] = panels.splice(from, 1);
  panels.splice(to, 0, moved);
  return { ...s, panels, active: to };
}

/** The panel that "open in next panel" targets: the one after the active panel among those
 *  visible, or the active panel itself when only one is visible. */
export const nextPanel = (s: LayoutState, visible: number): number => (visible <= 1 ? s.active : (s.active + 1) % visible);

const validCommand = (c: unknown): c is PanelCommand =>
  typeof c === "object" && c !== null && typeof (c as PanelCommand).code === "string" && FUNCTION_MAP.has((c as PanelCommand).code);

/** Drops views that have moved to a page of their own; a panel left empty shows its default. */
const onlyPanelViews = (s: LayoutState): LayoutState => ({
  ...s,
  panels: s.panels.map((stack, i) => {
    const views = stack.filter((c) => !pageFor(c));
    return views.length > 0 ? views : DEFAULT_LAYOUT.panels[i];
  }),
});

/** Parse a saved layout; anything malformed falls back to the default. */
export function parseLayout(raw: string | null): LayoutState {
  if (!raw) return DEFAULT_LAYOUT;
  try {
    const p = JSON.parse(raw) as Partial<LayoutState>;
    const ok =
      Array.isArray(p.panels) &&
      p.panels.length === PANEL_COUNT &&
      p.panels.every((stack) => Array.isArray(stack) && stack.length > 0 && stack.every(validCommand)) &&
      LAYOUTS.includes(p.size as LayoutSize) &&
      Number.isInteger(p.active) &&
      (p.active as number) >= 0 &&
      (p.active as number) < PANEL_COUNT;
    return ok ? onlyPanelViews(p as LayoutState) : DEFAULT_LAYOUT;
  } catch {
    return DEFAULT_LAYOUT;
  }
}
