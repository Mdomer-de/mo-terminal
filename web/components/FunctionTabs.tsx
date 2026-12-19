"use client";

import { FUNCTION_MAP, TABS } from "@/lib/commands";

/** Clickable function tabs for the active panel, with F1 … F7 shortcuts. */
export function FunctionTabs({ current, onSelect }: { current: string; onSelect: (code: string) => void }) {
  return (
    <nav aria-label="Functions" className="flex h-6 shrink-0 items-stretch gap-px overflow-x-auto border-b border-line bg-bg px-1 text-[11px]">
      {TABS.map((code, i) => {
        const fn = FUNCTION_MAP.get(code);
        const on = current === code;
        const soon = fn?.available === false;
        return (
          <button
            key={code}
            onClick={() => onSelect(code)}
            aria-current={on ? "page" : undefined}
            title={`${fn?.title}${soon ? ` · arrives in ${fn?.version}` : ""} (F${i + 1})`}
            className={`flex shrink-0 items-center gap-1 px-2 ${on ? "border-b border-amber text-amber" : soon ? "text-dim hover:text-muted" : "text-muted hover:text-fg"}`}
          >
            <span className="text-[9px] text-dim">F{i + 1}</span>
            <span className="font-medium">{code}</span>
            {soon && <span className="text-[9px]">{fn?.version}</span>}
          </button>
        );
      })}
    </nav>
  );
}
