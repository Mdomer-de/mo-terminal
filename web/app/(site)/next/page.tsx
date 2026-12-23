import { siteMetadata } from "@/lib/site/pages";

export const metadata = siteMetadata("/next");

/** The open roadmap items (CLAUDE.md), as the questions they will answer. */
const QUESTIONS: [string, string][] = [
  ["What does each number mean?", "Plain answers, and every term explained step by step."],
  ["What is really driving the returns?", "Factor models: separate the market’s part from the stock picking."],
  ["Is there a better mix?", "Portfolio construction: compare today’s shares with calculated ones."],
  ["Would my strategy have worked?", "Backtesting: run a rule through the past, costs included."],
  ["Can I take the results with me?", "Reporting: the whole risk picture as a PDF."],
  ["What does today’s news mean for it?", "Intelligence: news sentiment and a daily briefing written by AI."],
];

export default function Next() {
  return (
    <div className="wrap">
      <div className="head">
        <h1>What it will answer next</h1>
        <p>The terminal keeps growing. These questions come next, in this order.</p>
      </div>
      <ol className="soon">
        {QUESTIONS.map(([question, how]) => (
          <li key={question}>
            <b>{question}</b>
            <span>{how}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
