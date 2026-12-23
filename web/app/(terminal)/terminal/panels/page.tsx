import type { Metadata } from "next";
import { Terminal } from "@/components/Terminal";

export const metadata: Metadata = {
  title: "Dashboard · M-O Terminal",
  description:
    "Open-source portfolio risk and analytics terminal. Educational tool. Not investment advice.",
};

export default function Panels() {
  return <Terminal />;
}
