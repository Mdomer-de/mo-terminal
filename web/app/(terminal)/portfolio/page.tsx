import type { Metadata } from "next";
import { PortfolioPage } from "@/components/portfolio/PortfolioPage";

export const metadata: Metadata = {
  title: "Portfolio · M-O Terminal",
  description: "Positions, P&L, allocation and a what-if savings-plan simulator. Educational tool. Not investment advice.",
};

export default function Portfolio() {
  return <PortfolioPage />;
}
