"use client";

import type { ReactNode } from "react";
import { PortfolioProvider } from "@/lib/store";

/** State shared by every page (holdings, settings, data cache), kept across navigation. */
export function Providers({ children }: { children: ReactNode }) {
  return <PortfolioProvider>{children}</PortfolioProvider>;
}
