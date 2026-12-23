import { TerminalStart } from "@/components/site/TerminalPages";
import { siteMetadata } from "@/lib/site/pages";

export const metadata = siteMetadata("/terminal");

export default function TerminalPage() {
  return <TerminalStart />;
}
