import { Answers } from "@/components/site/Answers";
import { EXAMPLE_START } from "@/lib/site/example";
import { siteMetadata } from "@/lib/site/pages";

export const metadata = siteMetadata("/answers");

export default function AnswersPage() {
  return (
    <div className="wrap">
      <div className="head">
        <h1>Eight questions every portfolio manager has to answer</h1>
        <p>One example portfolio: €1,000,000 in twelve holdings. Growth since {EXAMPLE_START}, bad days and falls over three years.</p>
      </div>
      <Answers />
    </div>
  );
}
