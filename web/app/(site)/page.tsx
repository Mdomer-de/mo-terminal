import Link from "next/link";
import { GrowthChart } from "@/components/site/GrowthChart";
import { HowItWorks } from "@/components/site/HowItWorks";
import { EXAMPLE_SCOPE } from "@/lib/site/example";
import { siteMetadata, TERMINAL_PAGE } from "@/lib/site/pages";

export const metadata = siteMetadata("/");

export default function Home() {
  return (
    <>
      <div className="home">
        <div className="lead wrap">
          <h1>See a portfolio the way its manager does</h1>
          <div>
            <p>
              <b>{`An analysis of one example portfolio: ${EXAMPLE_SCOPE}.`}</b> M-O Terminal answers the questions professionals ask about it, in
              plain language. Free to use and made for learning. The code is public on GitHub.
            </p>
            <div className="acts">
              <Link className="btn" href={TERMINAL_PAGE}>
                Open the terminal
              </Link>
              <Link className="quiet" href="/holdings">
                See the 12 holdings
              </Link>
            </div>
          </div>
        </div>
        <GrowthChart />
      </div>
      <HowItWorks />
    </>
  );
}
