import path from "node:path";
import { defineConfig } from "@playwright/test";

// Smoke tests run the real API (offline snapshot mode, deterministic) and the Next.js app.
const root = path.resolve(__dirname, "..");
// Specs live in ../tests/web (repo convention); let them resolve packages from web/node_modules.
process.env.NODE_PATH = path.join(__dirname, "node_modules");
// eslint-disable-next-line @typescript-eslint/no-require-imports
(require("node:module") as { Module: { _initPaths: () => void } }).Module._initPaths();
const python = `"${path.join(root, ".venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python")}"`;

export default defineConfig({
  testDir: "../tests/web",
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  use: {
    baseURL: "http://localhost:3100",
    channel: process.env.PW_CHANNEL ?? (process.platform === "win32" ? "msedge" : "chromium"),
    viewport: { width: 1600, height: 950 },
  },
  webServer: [
    {
      command: `${python} -m uvicorn api.main:app --port 8100`,
      cwd: root,
      // The whole suite shares one client IP; the production limit (30/min) is covered by pytest.
      env: { MO_DATA_MODE: "snapshot", MO_CORS_ALLOW_LOCALHOST: "1", MO_RATE_LIMIT: "1000/minute" },
      url: "http://localhost:8100/api/health",
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: "npx next build && npx next start --port 3100",
      env: { NEXT_PUBLIC_API_URL: "http://localhost:8100" },
      url: "http://localhost:3100",
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
