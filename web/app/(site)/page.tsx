import Link from "next/link";
import { GrowthChart } from "@/components/site/GrowthChart";
import { EXAMPLE_SCOPE } from "@/lib/site/example";
import { OPEN_TERMINAL, siteMetadata } from "@/lib/site/pages";

export const metadata = siteMetadata("/");

export default function Home() {
  return (
    <div className="home">
      <div className="lead wrap">
        <h1>See a portfolio the way its manager does</h1>
        <div>
          <p>
            <b>{`An analysis of one example portfolio: ${EXAMPLE_SCOPE}.`}</b> M-O Terminal measures what professionals measure: growth, risk and
            what a crisis would do. Free, open source and made for learning.
          </p>
          <div className="acts">
            <Link className="btn" href={OPEN_TERMINAL.href}>
              {OPEN_TERMINAL.label}
            </Link>
            <Link className="quiet" href="/holdings">
              See the 12 holdings
            </Link>
          </div>
        </div>
      </div>
      <GrowthChart />
    </div>
  );
}
