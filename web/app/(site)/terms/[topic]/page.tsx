import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TermGroupView, VarDemo } from "@/components/site/Terms";
import { describePage } from "@/lib/site/pages";
import { groupOf, TERM_GROUPS, TERMS, VAR_DEMO } from "@/lib/site/terms";

interface Props {
  params: Promise<{ topic: string }>;
}

/** Every group, every term and the VaR demonstration has an address of its own. */
export const generateStaticParams = () => [VAR_DEMO, ...TERM_GROUPS.map((g) => g.id), ...TERMS.map((t) => t.id)].map((topic) => ({ topic }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { topic } = await params;
  const term = TERMS.find((t) => t.id === topic);
  if (term) return describePage(`${term.name} explained · M-O Terminal`, `${term.plain}. ${term.means} Not investment advice.`);
  const title = topic === VAR_DEMO ? "Value at Risk, step by step" : (groupOf(topic)?.title ?? "Terms");
  return describePage(`${title} · M-O Terminal`, `${title}: portfolio terms in plain words, worked out with a real example. Not investment advice.`);
}

export default async function TopicPage({ params }: Props) {
  const { topic } = await params;
  if (topic === VAR_DEMO) return <VarDemo />;
  if (!groupOf(topic)) notFound();
  return <TermGroupView topic={topic} />;
}
