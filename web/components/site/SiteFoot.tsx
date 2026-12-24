"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CONTACT_PATH } from "@/lib/project";
import { longDate } from "@/lib/site/example";
import { isQuestion, onward } from "@/lib/site/pages";
import { useSnapshot } from "@/lib/store";

/** Disclaimer, the date of the prices on the page (once they are there) and the way on. The
 *  questions state their own date: they may show newer prices or another portfolio. */
export function SiteFoot() {
  const path = usePathname();
  const next = onward(path);
  const snapshot = useSnapshot();
  return (
    <footer className="foot">
      <div className="wrap">
        <p>
          <span>Educational tool. Not investment advice.</span> Past results don’t predict the future. Not affiliated with any company named here.
          {snapshot.status === "ready" && !isQuestion(path) && <span> Prices as of {longDate(snapshot.data.dataset.end)}.</span>}
        </p>
        <nav aria-label="Footer">
          {/* A plain link: the browser then moves the keyboard to the section as well. */}
          <a href={CONTACT_PATH}>Contact</a>
          <Link className="onward" href={next.href}>
            Next: {next.label}
          </Link>
        </nav>
      </div>
    </footer>
  );
}
