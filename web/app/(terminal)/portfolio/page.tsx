import type { Metadata } from "next";
import { PortfolioPage } from "@/components/portfolio/PortfolioPage";

export const metadata: Metadata = {
  title: "Portfolio · M-O Terminal",
  description: "Positions, P&L and allocation. Educational tool. Not investment advice.",
};

export default function Portfolio() {
  return <PortfolioPage />;
}
