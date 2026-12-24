import { afterEach, describe, expect, it, vi } from "vitest";
import { LAYOUT_KEY, PORTFOLIO_KEY, readVisit, saveVisit } from "../visit";

const storage = (start: Record<string, string> = {}) => {
  const items = new Map(Object.entries(start));
  return {
    items,
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => void items.set(k, v),
    removeItem: (k: string) => void items.delete(k),
  };
};

afterEach(() => vi.unstubAllGlobals());

describe("a visit", () => {
  it("keeps changes in the tab and deletes what older versions kept for good", () => {
    const localStorage = storage({ [PORTFOLIO_KEY]: "old list", [LAYOUT_KEY]: "old panels", other: "not ours" });
    const sessionStorage = storage();
    vi.stubGlobal("window", { localStorage, sessionStorage });
    expect(readVisit(PORTFOLIO_KEY)).toBeNull();
    expect([...localStorage.items]).toEqual([["other", "not ours"]]);
    saveVisit(PORTFOLIO_KEY, { a: 1 });
    expect(readVisit(PORTFOLIO_KEY)).toBe('{"a":1}');
    expect(localStorage.items.has(PORTFOLIO_KEY)).toBe(false);
  });

  it("works without storage", () => {
    vi.stubGlobal("window", {
      get localStorage(): never {
        throw new Error("blocked");
      },
      get sessionStorage(): never {
        throw new Error("blocked");
      },
    });
    expect(readVisit(LAYOUT_KEY)).toBeNull();
    expect(() => saveVisit(LAYOUT_KEY, {})).not.toThrow();
  });
});
