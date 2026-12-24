import { Answers } from "@/components/site/Answers";
import { EXAMPLE_START } from "@/lib/site/example";
import { siteMetadata } from "@/lib/site/pages";

export const metadata = siteMetadata("/answers");

export default function AnswersPage() {
  return (
    <div className="wrap">
      <div className="head">
        <h1>Six questions every portfolio manager has to answer</h1>
        <p>The answers are about one example portfolio: €1,000,000 spread across twelve holdings. Growth starts on {EXAMPLE_START}. Bad days and falls cover the last three years.</p>
      </div>
      <Answers />
    </div>
  );
}
