import type { ReactNode } from "react";

/** The question a part of the page answers. */
export function Part({ title, means, id, children }: { title: string; means: string; id?: string; children?: ReactNode }) {
  return (
    <div id={id} className="flex shrink-0 flex-wrap items-baseline gap-x-4 gap-y-1 bg-bg px-3 pt-4 pb-3">
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="text-sm text-muted">{means}</p>
      {children && <div className="ml-auto self-center">{children}</div>}
    </div>
  );
}
