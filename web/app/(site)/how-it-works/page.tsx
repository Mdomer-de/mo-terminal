import Link from "next/link";
import { AUTHOR, BUILD_LOG_URL, METHODOLOGY_URL, REPO_URL } from "@/lib/project";
import { siteMetadata } from "@/lib/site/pages";

export const metadata = siteMetadata("/how-it-works");

type Stop = [name: string, what: string];

const DATA: readonly Stop[] = [
  ["Collect", "Daily share prices and exchange rates come from Yahoo Finance, the euro interest rate from the European Central Bank, and market forces from the Kenneth R. French Data Library."],
  ["Clean", "Everything is converted to euros. Missing prices are found with each exchange’s calendar and flagged, never hidden."],
  ["Calculate", "A risk engine written in Python works out risk, stress tests and savings plans."],
  ["Save", "Every weekday evening, after the US market closes, the numbers are saved, so the site opens at once."],
];

// In Mo's voice, like the page "Why it exists".
const BUILD: readonly Stop[] = [
  ["Decide", "I choose the question, the finance method and what you get to see."],
  ["Design", "A new page starts as a clickable mockup. I change it until it is clear."],
  ["Build", "Claude Code writes all the code, following my decisions."],
  ["Test", "More than 700 automatic tests check every change. Nothing goes live without my OK."],
];

function Line({ id, title, stops }: { id: string; title: string; stops: readonly Stop[] }) {
  return (
    <section className={`line-${id}`} aria-labelledby={`line-${id}`}>
      <h2 id={`line-${id}`}>{title}</h2>
      <ol>
        {stops.map(([name, what]) => (
          <li key={name}>
            <b>{name}</b>
            {what}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** The project as a transit map: the data's line and the building line meet at the terminal. */
export default function HowItWorks() {
  return (
    <section id="how" className="how wrap" aria-labelledby="how-title">
      <h1 id="how-title">How it works</h1>
      <p>Two lines lead to this site: the way of the data, and the way I built it.</p>
      <div className="route">
        <Line id="data" title="From a price to an answer" stops={DATA} />
        <Line id="build" title="From an idea to a release" stops={BUILD} />
        <div className="arrive">
          <i aria-hidden />
          <b>M-O Terminal</b>
          <span>Change something, and your browser recalculates it on the spot.</span>
          <Link href="/panels">See what each panel shows</Link>
        </div>
      </div>
      <div className="proof">
        <p>
          Designed and directed by <b>{AUTHOR}</b>. <Link href="/why">Why I built it</Link>
        </p>
        <ul>
          {[
            [REPO_URL, "Source code"],
            [METHODOLOGY_URL, "Every formula"],
            [BUILD_LOG_URL, "Every decision"],
          ].map(([href, label]) => (
            <li key={label}>
              <a href={href} target="_blank" rel="noopener noreferrer">
                {label}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
