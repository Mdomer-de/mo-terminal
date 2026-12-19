import path from "node:path";
import { defineConfig } from "vitest/config";

// Unit tests for the browser risk maths; the cross-check data comes from the Python engine.
export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname) } },
  test: { include: ["lib/**/__tests__/*.test.ts"], environment: "node" },
});
