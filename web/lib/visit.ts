// What a visitor changes is kept while the browser tab is open: across pages and refreshes, gone
// once the tab is closed. Every new visit starts with the example. The browser's session storage
// does exactly that. It is not removed altogether because the terminal and the website each load
// the portfolio on their own and must show the same one.

export const PORTFOLIO_KEY = "mo-terminal.portfolio.v1";
export const LAYOUT_KEY = "mo-terminal.layout.v1";

/** What this visit saved under `key`; null if nothing, or if storage is blocked. */
export function readVisit(key: string): string | null {
  try {
    // Before v0.4.4 changes stayed for good, in local storage: returning visitors start fresh too.
    for (const old of [PORTFOLIO_KEY, LAYOUT_KEY]) window.localStorage.removeItem(old);
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

export function saveVisit(key: string, value: unknown): void {
  try {
    window.sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage blocked: the change lasts until the next page */
  }
}
