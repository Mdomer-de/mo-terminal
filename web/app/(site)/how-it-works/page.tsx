import { HowItWorks } from "@/components/site/HowItWorks";
import { siteMetadata } from "@/lib/site/pages";

export const metadata = siteMetadata("/how-it-works");

export default function HowItWorksPage() {
  return <HowItWorks title="h1" />;
}
