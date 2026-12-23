import type { Viewport } from "next";
import { Providers } from "@/components/Providers";

export const viewport: Viewport = {
  themeColor: "#0a0c0f",
};

/** The terminal and the Portfolio page: dark, exactly one screen high, panels scroll inside. */
export default function TerminalLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="h-dvh overflow-hidden">
      <Providers>{children}</Providers>
    </div>
  );
}
