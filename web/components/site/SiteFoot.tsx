"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { longDate } from "@/lib/site/example";
import { onward } from "@/lib/site/pages";
import { useSnapshot } from "@/lib/store";

/** Disclaimer, the date of the prices on the page (once they are there) and the way on. */
export function SiteFoot() {
  const next = onward(usePathname());
  const snapshot = useSnapshot();
  return (
    <footer className="foot">
      <div className="wrap">
        <p>
          <span>Educational tool. Not investment advice.</span> Past results don’t predict the future. Not affiliated with any company named here.
          {snapshot.status === "ready" && <span> Prices as of {longDate(snapshot.data.dataset.end)}.</span>}
        </p>
        <Link className="onward" href={next.href}>
          Next: {next.label}
        </Link>
      </div>
    </footer>
  );
}
