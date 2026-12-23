import Link from "next/link";
import { HoldingsMap } from "@/components/site/HoldingsMap";
import { siteMetadata } from "@/lib/site/pages";

export const metadata = siteMetadata("/holdings");

export default function Holdings() {
  return (
    <div className="wrap">
      <div className="head">
        <h1>One portfolio, twelve holdings</h1>
        <p>
          Everything here is about these nine companies and three funds, not the whole stock market. The bigger the block, the bigger its share
          today. Want to look at others? <Link href="/portfolio#holdings">Load your own list of up to 50 in the terminal.</Link>
        </p>
      </div>
      <HoldingsMap />
    </div>
  );
}
