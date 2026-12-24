import { SectionTitle } from "@/components/ui";
import { FUNCTIONS } from "@/lib/commands";
import { AUTHOR, BUILD_LOG_URL, LICENSE_URL, METHODOLOGY_URL, REPO_URL } from "@/lib/project";

const LINKS: [string, string, string][] = [
  ["Source code", REPO_URL, "Engine, API, terminal and tests: public on GitHub"],
  ["Methodology", METHODOLOGY_URL, "Every model: formula, assumptions, limitations, references"],
  ["Build log", BUILD_LOG_URL, "Session-by-session record of design decisions"],
  ["Licence", LICENSE_URL, "All rights reserved"],
];

export function AboutView() {
  const live = FUNCTIONS.filter((f) => f.available).length;
  return (
    <div className="h-full overflow-auto">
      <SectionTitle right={`v${process.env.NEXT_PUBLIC_APP_VERSION}`}>About M-O Terminal</SectionTitle>
      <div className="space-y-2 p-2 leading-relaxed">
        <p>
          A portfolio risk and analytics terminal. Everything is computed in EUR with daily exchange rates. {live} function codes are live;
          HELP lists them, and those still to come.
        </p>
        <p>
          Built by <span className="text-fg">{AUTHOR}</span>, who designed and directs it: the vision, the finance
          logic, the product decisions and the quality bar. <span className="text-fg">Built with Claude Code</span>,
          which wrote the implementation.
        </p>
      </div>
      <SectionTitle>Links</SectionTitle>
      <table className="dtable">
        <tbody>
          {LINKS.map(([label, href, note]) => (
            <tr key={label}>
              <td className="!text-left">
                <a href={href} target="_blank" rel="noopener noreferrer" className="text-fg underline decoration-dim underline-offset-2 hover:decoration-fg">
                  {label}
                </a>
              </td>
              <td className="!text-left whitespace-normal text-muted">{note}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="p-2 text-2xs text-dim">
        Not affiliated with any company or platform. Data may be delayed or incomplete.
      </div>
    </div>
  );
}
