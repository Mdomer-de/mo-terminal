import type { Metadata } from "next";
import { RiskDriversPage } from "@/components/drivers/RiskDriversPage";

export const metadata: Metadata = {
  title: "Risk drivers · M-O Terminal",
  description: "Which holding adds the most risk to the portfolio, and what buying more or selling it would change. Educational tool. Not investment advice.",
};

export default function RiskDrivers() {
  return <RiskDriversPage />;
}
