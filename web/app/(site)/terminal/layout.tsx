import { Providers } from "@/components/Providers";
import { TerminalShell } from "@/components/site/TerminalPages";

/** The terminal in plain language; follows the visitor's own list like the dashboard does. */
export default function TerminalPagesLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <Providers>
      <TerminalShell>{children}</TerminalShell>
    </Providers>
  );
}
