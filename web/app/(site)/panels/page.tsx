import Link from "next/link";
import { terminalLink } from "@/lib/commands";
import { ANSWERS_PAGE, siteMetadata } from "@/lib/site/pages";
import type { QuestionId } from "@/lib/site/answers";

export const metadata = siteMetadata("/panels");

/** What each part of the terminal shows, with a way to read about it first. */
const PANELS: readonly { code: string; name: string; shows: string; read?: QuestionId }[] = [
  { code: "RISK", name: "Overview", shows: "The whole picture on one screen: growth, risk and every holding." },
  { code: "PORT", name: "Portfolio", shows: "What it is worth today, profit and loss, and where the money sits.", read: "inside" },
  { code: "WHIF", name: "What-if", shows: "A lump sum or a monthly savings plan to try out on past prices." },
  { code: "VAR", name: "Bad days", shows: "How bad a day can get, by four methods, and how often the estimate was right.", read: "bad-day" },
  { code: "DD", name: "Falls", shows: "How far it fell from its highs, and how long it took to come back.", read: "falls" },
  { code: "ROLL", name: "Risk over time", shows: "Whether the ride is getting rougher or calmer." },
  { code: "CORR", name: "Moving together", shows: "Which holdings rise and fall together.", read: "together" },
  { code: "STRS", name: "Crises", shows: "2008, COVID and 2022 replayed, or a crash you set yourself.", read: "2008" },
  { code: "NEWS", name: "News", shows: "Six big news stories, and what the portfolio did during each.", read: "news" },
  { code: "FCTR", name: "Risk drivers", shows: "Which holding adds the most risk, and which market forces move it.", read: "adds-risk" },
  { code: "DATA", name: "Prices", shows: "Where every price comes from, and what is missing." },
];

export default function PanelsPage() {
  return (
    <div className="wrap">
      <div className="head">
        <h1>What each panel shows</h1>
        <p>The terminal is the full working tool: panels full of numbers on a dark screen. Choose a name to open it, or type its code there and press Enter.</p>
      </div>
      <ul className="panels">
        {PANELS.map((p) => (
          <li key={p.code}>
            <Link href={terminalLink({ code: p.code })}>{p.name}</Link>
            <span>{p.shows}</span>
            {p.read ? <Link href={`${ANSWERS_PAGE}/${p.read}`}>Explain it first</Link> : <span />}
            <kbd>{p.code}</kbd>
          </li>
        ))}
      </ul>
    </div>
  );
}
