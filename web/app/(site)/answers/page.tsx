import { Answers } from "@/components/site/Answers";
import { siteMetadata } from "@/lib/site/pages";

export const metadata = siteMetadata("/answers");

export default function AnswersPage() {
  return (
    <div className="wrap">
      <div className="head">
        <h1>Seven questions every portfolio manager has to answer</h1>
        <p>The answers are about one example portfolio: €1,000,000 spread across twelve holdings. Growth covers five years, bad days and falls the last three.</p>
      </div>
      <Answers />
    </div>
  );
}
