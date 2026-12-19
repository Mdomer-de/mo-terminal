import { describe, expect, it } from "vitest";
import { pairStats } from "../pair";

// Reference values from numpy (np.corrcoef, np.polyfit) and pandas (Series.rolling(4).corr).
const a = [0.01, -0.02, 0.015, 0.003, -0.007, 0.012, -0.004, 0.009];
const b = [0.008, -0.015, 0.01, 0.001, -0.009, 0.007, 0.002, 0.006];
const close = (x: number | null, y: number | null) =>
  x == null || y == null ? expect(x).toBe(y) : expect(Math.abs(x - y)).toBeLessThanOrEqual(1e-12 * Math.max(1, Math.abs(y)));

describe("pair statistics", () => {
  const s = pairStats(a, b, 4);

  it("matches numpy for correlation and the fitted line", () => {
    close(s.correlation, 0.9587047031001293);
    close(s.beta, 1.2849315068493146);
    close(s.alpha, 0.0006438356164383557);
    close(s.rSquared, 0.9587047031001293 ** 2);
  });

  it("matches pandas rolling correlation, null until the window is full", () => {
    const ref = [null, null, null, 0.9972485854335083, 0.9899960041896614, 0.9960440801238071, 0.8303244740234768, 0.8617556258600878];
    s.rolling.forEach((x, i) => close(x, ref[i]));
    close(s.rollingMin, 0.8303244740234768);
    close(s.rollingMax, 0.9972485854335083);
  });

  it("rejects series of different lengths", () => {
    expect(() => pairStats(a, b.slice(1))).toThrow();
  });
});
