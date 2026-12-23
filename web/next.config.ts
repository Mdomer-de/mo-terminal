import type { NextConfig } from "next";
import { readFileSync } from "node:fs";
import path from "node:path";

// Read by absolute path: the config may be loaded from the repo root (`next dev web`).
const { version } = JSON.parse(readFileSync(path.join(__dirname, "package.json"), "utf-8")) as { version: string };

const nextConfig: NextConfig = {
  devIndicators: false,
  // App version for the status bar (the terminal no longer polls the engine for it).
  env: { NEXT_PUBLIC_APP_VERSION: version },
  cacheComponents: true,
  partialPrefetching: true,
  // The dashboard lived at / until v0.3.2: its old links (/?go=VAR) keep working. Temporary, so
  // browsers do not remember it.
  redirects: async () => [
    { source: "/", has: [{ type: "query", key: "go" }], destination: "/terminal/panels", permanent: false },
  ],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
