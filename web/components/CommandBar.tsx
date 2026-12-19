"use client";

import { forwardRef, useImperativeHandle, useRef, useState, type KeyboardEvent } from "react";
import { parseCommand, suggestions, type PanelCommand } from "@/lib/commands";

export interface CommandBarHandle {
  focus: () => void;
}

export const CommandBar = forwardRef<
  CommandBarHandle,
  { activePanel: number; tickers: string[]; onRun: (cmd: PanelCommand) => void }
>(function CommandBar({ activePanel, tickers, onRun }, ref) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState(-1);
  const [history, setHistory] = useState<string[]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);

  useImperativeHandle(ref, () => ({ focus: () => inputRef.current?.focus() }), []);

  const items = value.trim() ? suggestions(value, tickers) : [];
  const open = items.length > 0 && !(items.length === 1 && items[0].value === value.trim().toUpperCase());

  const run = (text: string) => {
    if (!text.trim()) return;
    const result = parseCommand(text);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    const canonical = [result.command.code, result.command.ticker].filter(Boolean).join(" ");
    setHistory((h) => [canonical, ...h.filter((x) => x !== canonical)].slice(0, 50));
    setHistoryIdx(-1);
    setValue("");
    setSelected(-1);
    setError(null);
    onRun(result.command);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.altKey) return; // panel shortcuts are handled globally
    if (e.key === "Enter") {
      e.preventDefault();
      run(open && selected >= 0 ? items[selected].value : value);
    } else if (e.key === "Tab") {
      if (open) {
        e.preventDefault();
        const pick = items[Math.max(selected, 0)].value;
        const fnOnly = !pick.includes(" ");
        setValue(fnOnly ? `${pick} ` : pick);
        setSelected(-1);
      }
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (open) setSelected((s) => (s + 1) % items.length);
      else if (historyIdx > 0) {
        setHistoryIdx(historyIdx - 1);
        setValue(history[historyIdx - 1]);
      } else {
        setHistoryIdx(-1);
        setValue("");
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (open && selected > 0) setSelected(selected - 1);
      else if (history.length && historyIdx < history.length - 1) {
        setHistoryIdx(historyIdx + 1);
        setValue(history[historyIdx + 1]);
        setSelected(-1);
      }
    } else if (e.key === "Escape") {
      setValue("");
      setError(null);
      setSelected(-1);
    }
  };

  return (
    <div className="num relative z-20 flex h-10 shrink-0 items-center gap-2 border-b border-line bg-panel px-3">
      <span className="border border-amber px-1.5 text-xs font-semibold text-amber" title="Commands run in the active panel">
        P{activePanel + 1}
      </span>
      <span className="text-sm font-semibold text-amber" aria-hidden>
        &gt;
      </span>
      <input
        ref={inputRef}
        autoFocus
        spellCheck={false}
        autoComplete="off"
        aria-label="Command"
        role="combobox"
        aria-expanded={open}
        aria-controls="command-suggestions"
        placeholder="Type a function, e.g. VAR SAP.DE, then Enter   ·   HELP lists them all"
        value={value}
        onChange={(e) => {
          setValue(e.target.value.toUpperCase());
          setSelected(-1);
          setError(null);
        }}
        onKeyDown={onKeyDown}
        onBlur={() => setTimeout(() => {
          // keep the command bar focused unless the user is working in a form field
          const el = document.activeElement;
          if (!el || el === document.body) inputRef.current?.focus();
        }, 0)}
        className="h-full min-w-0 flex-1 bg-transparent text-sm font-medium tracking-wide text-fg caret-amber outline-none placeholder:text-dim focus-visible:outline-none"
      />
      <button onClick={() => run(value)} className="border border-line-strong px-2 py-0.5 text-xs text-muted hover:border-amber hover:text-amber" aria-label="Go">
        &lt;GO&gt;
      </button>
      {error && (
        <div role="alert" className="absolute left-0 right-0 top-10 border-b border-l-2 border-line-strong border-l-down bg-raised px-3 py-1.5 font-sans text-fg">
          {error}
        </div>
      )}
      {open && !error && (
        <ul id="command-suggestions" role="listbox" className="absolute left-16 top-10 w-96 max-w-[calc(100vw-4rem)] border border-line-strong bg-raised shadow-xl">
          {items.map((s, i) => (
            <li
              key={s.value}
              role="option"
              aria-selected={i === selected}
              onMouseDown={(e) => {
                e.preventDefault();
                run(s.value);
              }}
              className={`flex cursor-pointer justify-between gap-3 border-l-2 px-2 py-1 ${i === selected ? "border-amber bg-panel-2 text-amber" : "border-transparent hover:bg-panel-2"}`}
            >
              <span className="font-medium">{s.label}</span>
              <span className="truncate font-sans text-muted">{s.hint}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
});
