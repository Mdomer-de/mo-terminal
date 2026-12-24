import Link from "next/link";
import { GrowthChart } from "@/components/site/GrowthChart";
import { EXAMPLE_SCOPE } from "@/lib/site/example";
import { ANSWERS_PAGE, siteMetadata } from "@/lib/site/pages";

export const metadata = siteMetadata("/");

export default function Home() {
  return (
    <div className="home">
      <div className="lead wrap">
        <h1>See a portfolio the way its manager does</h1>
        <div>
          <p>
            <b>{`An analysis of one example portfolio: ${EXAMPLE_SCOPE}.`}</b> M-O Terminal answers the questions professionals ask about it, in
            plain language. Free to use and made for learning. The code is public on GitHub.
          </p>
          <div className="acts">
            <Link className="btn" href={ANSWERS_PAGE}>
              See the answers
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
