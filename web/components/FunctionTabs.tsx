"use client";

import { FUNCTION_MAP, TABS } from "@/lib/commands";

/** Clickable function tabs for the active panel, with F1 … F7 shortcuts. */
export function FunctionTabs({ current, onSelect }: { current: string; onSelect: (code: string) => void }) {
  return (
    <nav aria-label="Functions" className="flex h-7 shrink-0 items-stretch overflow-x-auto border-b border-line bg-bg px-1">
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
            className={`num flex shrink-0 items-center gap-1.5 px-2.5 ${on ? "text-amber shadow-[inset_0_-2px_0_var(--amber)]" : soon ? "text-dim hover:text-muted" : "text-muted hover:text-fg"}`}
          >
            <span className="hidden text-2xs text-dim sm:inline">F{i + 1}</span>
            <span className="font-medium">{code}</span>
            {soon && <span className="text-2xs">{fn?.version}</span>}
          </button>
        );
      })}
    </nav>
  );
}
