import { SectionTitle } from "@/components/ui";
import { FUNCTIONS } from "@/lib/commands";

const KEYS: [string, string][] = [
  ["<CODE> [TICKER] Enter", "Run a function in the active panel (Enter = <GO>)"],
  ["Tab", "Accept autocomplete suggestion"],
  ["↑ / ↓", "Move through suggestions, or command history"],
  ["Alt+1 … Alt+4", "Make panel 1–4 active"],
  ["Alt+Enter", "Maximise / restore the active panel"],
  ["Alt+L", "Cycle layout: 4 panels → 2 → 1"],
  ["Esc", "Clear the command line"],
  ["TICKER Enter", "A bare ticker opens DATA for it"],
];

export function HelpView() {
  return (
    <div className="h-full overflow-auto">
      <SectionTitle right="M-O Terminal · v0.1">Function codes</SectionTitle>
      <table className="dtable">
        <thead>
          <tr><th>Code</th><th className="!text-left">Function</th><th className="!text-left">Description</th><th>Ticker</th><th>Status</th></tr>
        </thead>
        <tbody>
          {FUNCTIONS.map((f) => (
            <tr key={f.code} className={f.available ? "" : "text-dim"}>
              <td className={f.available ? "text-amber" : ""}>{f.code}</td>
              <td className="!text-left">{f.title}</td>
              <td className="!text-left whitespace-normal">{f.description}</td>
              <td>{f.acceptsTicker ? "yes" : "—"}</td>
              <td>{f.available ? "LIVE" : f.version}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <SectionTitle>Keyboard</SectionTitle>
      <table className="dtable">
        <tbody>
          {KEYS.map(([k, d]) => (
            <tr key={k}>
              <td className="text-amber">{k}</td>
              <td className="!text-left">{d}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="p-2 text-[10px] text-dim">
        Examples: <span className="text-muted">RISK</span> · <span className="text-muted">VAR SAP.DE</span> ·{" "}
        <span className="text-muted">DD NVDA</span> · <span className="text-muted">DATA AAPL</span> · <span className="text-muted">PF</span>
      </div>
    </div>
  );
}
