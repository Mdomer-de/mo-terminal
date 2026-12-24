"use client";

import { useMemo, type CSSProperties } from "react";
import { MissingNumbers } from "@/components/site/MissingNumbers";
import { inceptionOf } from "@/lib/quant/positions";
import { DEFAULTS } from "@/lib/settings";
import { holdingGroups, longDate } from "@/lib/site/example";
import { useSnapshot } from "@/lib/store";

const share = (w: number) => `${Math.round(w * 100)}%`;

/** The example's holdings as blocks: height is the share within the group, width the group's. */
export function HoldingsMap() {
  const snapshot = useSnapshot();
  const dataset = snapshot.status === "ready" ? snapshot.data.dataset : null;
  const groups = useMemo(() => (dataset ? holdingGroups(dataset, DEFAULTS.investedEur) : null), [dataset]);

  if (snapshot.status === "error") return <MissingNumbers retry={snapshot.retry} />;
  if (!groups || !dataset)
    return (
      <div className="map waiting" role="status">
        Loading the holdings…
      </div>
    );
  return (
    <>
      <div className="map">
        {groups.map((g) => (
          <section key={g.key} className={`group ${g.key}`} style={{ flexGrow: g.weight * 100 }}>
            <h2>{`${g.title}, ${share(g.weight)}`}</h2>
            <ul>
              {g.blocks.map((b) => (
                <li key={b.ticker} style={{ flexGrow: b.weight * 100, "--share": b.weight } as CSSProperties}>
                  <b>
                    {b.name}
                    <em>{share(b.weight)}</em>
                  </b>
                  <span>{b.note}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <p className="basis">Growth since {longDate(inceptionOf(dataset))}, with dividends. Nothing was bought or sold since then.</p>
    </>
  );
}
