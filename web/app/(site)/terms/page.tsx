import { TermIndex } from "@/components/site/Terms";
import { siteMetadata } from "@/lib/site/pages";

export const metadata = siteMetadata("/terms");

export default function TermsPage() {
  return <TermIndex />;
}
