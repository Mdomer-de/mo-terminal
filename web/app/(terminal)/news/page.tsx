import type { Metadata } from "next";
import { NewsPage } from "@/components/news/NewsPage";

export const metadata: Metadata = {
  title: "News · M-O Terminal",
  description: "What the portfolio did during six big news stories, from the August 2024 crash to Nvidia’s November crisis. Educational tool. Not investment advice.",
};

export default function News() {
  return <NewsPage />;
}
