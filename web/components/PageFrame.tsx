"use client";

import type { ReactNode } from "react";
import { SiteFooter, TopRow } from "@/components/Chrome";
import { StatusBar } from "@/components/StatusBar";
import { useHolidays, useRiskReport } from "@/lib/store";

/** A terminal page of its own: the top row, what the page is for in one sentence, its content
 *  (which scrolls) and the status bar. */
export function PageFrame({ title, means, aside, children }: { title: string; means: string; aside?: ReactNode; children: ReactNode }) {
  const report = useRiskReport();
  const holidays = useHolidays();
  return (
    <div className="flex h-full flex-col">
      <TopRow />
      <main className="@container/panel flex min-h-0 flex-1 flex-col overflow-auto bg-line">
        <div className="flex shrink-0 flex-wrap items-baseline gap-x-4 gap-y-1 border-b border-line bg-bg px-3 py-3">
          <h1 className="text-lg font-semibold">{title}</h1>
          <p className="text-sm text-muted">{means}</p>
          {aside && <div className="ml-auto self-center">{aside}</div>}
        </div>
        {children}
      </main>
      <StatusBar report={report.status === "ready" ? report.data : null} holidays={holidays} />
      <SiteFooter />
    </div>
  );
}
