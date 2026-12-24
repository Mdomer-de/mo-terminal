import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { QuestionPane } from "@/components/site/Questions";
import { QUESTIONS } from "@/lib/site/answers";
import { describePage } from "@/lib/site/pages";

interface Props {
  params: Promise<{ question: string }>;
}

export const generateStaticParams = () => QUESTIONS.map((q) => ({ question: q.id }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { question } = await params;
  const q = QUESTIONS.find((x) => x.id === question);
  return describePage(`${q?.question ?? "What it answers"} · M-O Terminal`, `${q?.question ?? ""} Answered in plain words for an example portfolio. Educational tool. Not investment advice.`.trim());
}

export default async function QuestionPage({ params }: Props) {
  const { question } = await params;
  const q = QUESTIONS.find((x) => x.id === question);
  if (!q) notFound();
  return <QuestionPane id={q.id} />;
}
