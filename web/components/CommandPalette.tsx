"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { commandText, FUNCTIONS, type PanelCommand } from "@/lib/commands";

export interface PaletteAction {
  id: string;
  label: string;
  hint: string;
  run: () => void;
}

const TICKER_CODES = ["DATA", "RISK", "VAR", "DD", "ROLL"] as const;
const MAX_RESULTS = 12;

/** Every item matches when all typed words appear in its label or hint (any order). */
const matches = (text: string, words: string[]) => words.every((w) => text.includes(w));

export function CommandPalette({
  open,
  onClose,
  tickers,
  onRun,
  actions,
}: {
  open: boolean;
  onClose: () => void;
  tickers: string[];
  onRun: (cmd: PanelCommand) => void;
  actions: PaletteAction[];
}) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  const all = useMemo<PaletteAction[]>(() => {
    const run = (cmd: PanelCommand): PaletteAction => ({
      id: commandText(cmd),
      label: commandText(cmd),
      hint: cmd.ticker ? `${FUNCTIONS.find((f) => f.code === cmd.code)?.title} · ${cmd.ticker}` : FUNCTIONS.find((f) => f.code === cmd.code)?.title ?? "",
      run: () => onRun(cmd),
    });
    const functions = FUNCTIONS.filter((f) => f.available && !f.pair).map((f) => run({ code: f.code }));
    const perTicker = tickers.flatMap((t) => TICKER_CODES.map((code) => run({ code, ticker: t })));
    return [...functions, ...actions, ...perTicker];
  }, [tickers, actions, onRun]);

  const words = query.trim().toUpperCase().split(/\s+/).filter(Boolean);
  const results = (words.length ? all.filter((a) => matches(`${a.label} ${a.hint}`.toUpperCase(), words)) : all).slice(0, MAX_RESULTS);

  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- start each opening empty
    setQuery("");
    setSelected(0);
    input.current?.focus();
  }, [open]);

  if (!open) return null;

  const choose = (a: PaletteAction | undefined) => {
    if (!a) return;
    onClose();
    a.run();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelected((s) => Math.min(s + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelected((s) => Math.max(s - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      choose(results[selected]);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-start justify-center bg-black/60 pt-[12vh]" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        onMouseDown={(e) => e.stopPropagation()}
        className="w-[560px] max-w-[calc(100vw-2rem)] border border-line-strong bg-raised shadow-2xl"
      >
        <div className="flex items-center gap-2 border-b border-line px-2">
          <span className="text-amber">⌘</span>
          <input
            ref={input}
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-results"
            aria-activedescendant={results[selected] ? `palette-${selected}` : undefined}
            aria-label="Search functions, tickers and settings"
            placeholder="Functions, tickers, settings…  e.g. var sap · lookback 5 · layout"
            spellCheck={false}
            autoComplete="off"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelected(0);
            }}
            onKeyDown={onKeyDown}
            className="num h-10 min-w-0 flex-1 bg-transparent text-sm text-fg caret-amber outline-none placeholder:font-sans placeholder:text-dim focus-visible:outline-none"
          />
          <span className="text-2xs text-dim">Esc</span>
        </div>
        <ul id="palette-results" role="listbox" aria-label="Results" className="max-h-[50vh] overflow-auto py-1">
          {results.length === 0 && <li className="px-3 py-2 text-muted">No match.</li>}
          {results.map((a, i) => (
            <li
              key={a.id}
              id={`palette-${i}`}
              role="option"
              aria-selected={i === selected}
              onMouseEnter={() => setSelected(i)}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(a);
              }}
              className={`flex cursor-pointer justify-between gap-4 px-3 py-1 ${i === selected ? "bg-panel-2 text-amber shadow-[inset_2px_0_0_var(--amber)]" : ""}`}
            >
              <span className="num font-medium">{a.label}</span>
              <span className="truncate font-sans text-muted">{a.hint}</span>
            </li>
          ))}
        </ul>
        <div className="border-t border-line px-3 py-1 text-2xs text-dim">↑ ↓ to move · Enter to run in the active panel · Esc to close</div>
      </div>
    </div>
  );
}
