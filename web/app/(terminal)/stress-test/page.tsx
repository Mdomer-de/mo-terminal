import type { Metadata } from "next";
import { StressPage } from "@/components/stress/StressPage";

export const metadata: Metadata = {
  title: "Stress test · M-O Terminal",
  description: "What 2008, the COVID crash, the 2022 rate shock or a crash of your own would do to the portfolio. Educational tool. Not investment advice.",
};

export default function StressTest() {
  return <StressPage />;
}
