import type { NextConfig } from "next";
import { version } from "./package.json";

const nextConfig: NextConfig = {
  devIndicators: false,
  // App version for the status bar while the engine's /api/status is still loading.
  env: { NEXT_PUBLIC_APP_VERSION: version },
  cacheComponents: true,
  partialPrefetching: true,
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
