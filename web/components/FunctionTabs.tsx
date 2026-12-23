"use client";

import type { ReactNode } from "react";
import { FUNCTION_MAP, TABS } from "@/lib/commands";

/** Clickable function tabs for the active panel, with F1 … F5 shortcuts, and the dashboard's tools. */
export function FunctionTabs({ current, onSelect, children }: { current: string; onSelect: (code: string) => void; children?: ReactNode }) {
  return (
    <div className="flex h-7 shrink-0 items-stretch justify-between gap-3 border-b border-line bg-bg px-1">
    <nav aria-label="Functions" className="flex min-w-0 items-stretch overflow-x-auto">
      {TABS.map((code, i) => {
        const fn = FUNCTION_MAP.get(code);
        const on = current === code;
        return (
          <button
            key={code}
            onClick={() => onSelect(code)}
            aria-current={on ? "page" : undefined}
            title={`${fn?.title} (F${i + 1})`}
            className={`num flex shrink-0 items-center gap-1.5 px-2.5 ${on ? "text-amber shadow-[inset_0_-2px_0_var(--amber)]" : "text-muted hover:text-fg"}`}
          >
            <span className="hidden text-2xs text-dim sm:inline">F{i + 1}</span>
            <span className="font-medium">{code}</span>
          </button>
        );
      })}
    </nav>
    <span className="num flex shrink-0 items-center gap-3 px-2 text-2xs">{children}</span>
    </div>
  );
}
