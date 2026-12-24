import { AUTHOR, CONTACT_EMAIL, LINKEDIN_URL, REPO_URL } from "@/lib/project";
import { siteMetadata } from "@/lib/site/pages";

export const metadata = siteMetadata("/why");

// Mo's own words. The one place where other companies' products are named (CLAUDE.md).
const STORY = [
  "I wanted to practise with the tools professionals use. Then I found out what terminals like Bloomberg or Aladdin cost. They are made for big firms, and far too expensive for someone who just wants to learn. So I thought: let’s just build one.",
  "I researched how they do it: the core ideas behind a terminal and the finance methods inside it. Then I decided to build mine with Claude Code.",
  "It was also a challenge to myself. I wanted to learn what a good portfolio looks like, and to see how good a terminal I could build.",
];

const READERS: [string, string][] = [
  ["Students", "See what the risk formulas in a textbook say about a real portfolio."],
  ["People preparing for finance interviews", "Practise explaining risk with real numbers."],
  ["Curious investors", "Load your own holdings and learn how they behave together."],
];

export default function Why() {
  return (
    <div className="wrap story">
      <div>
        <h1>Why I built this</h1>
        {STORY.map((text) => (
          <p key={text}>{text}</p>
        ))}
        <p className="signature">
          {AUTHOR}. Designed and directed by me, built with Claude Code.{" "}
          <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
            See the source code
          </a>
        </p>
      </div>
      <div>
        <h2>Who it’s for</h2>
        <ul>
          {READERS.map(([who, what]) => (
            <li key={who}>
              <b>{who}</b>
              {what}
            </li>
          ))}
        </ul>
      </div>
      <section id="contact" className="contact" aria-labelledby="contact-title">
        <div>
          <h2 id="contact-title">Contact</h2>
          <p>Questions, feedback or a role in finance? I’m happy to walk you through how it works.</p>
        </div>
        <address>
          <a href={LINKEDIN_URL} target="_blank" rel="noopener noreferrer">
            LinkedIn
          </a>
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
        </address>
      </section>
    </div>
  );
}
