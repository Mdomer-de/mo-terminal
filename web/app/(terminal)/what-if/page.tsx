import type { Metadata } from "next";
import { WhatIfPage } from "@/components/whatif/WhatIfPage";

export const metadata: Metadata = {
  title: "What-if · M-O Terminal",
  description: "Try a lump sum, a monthly savings plan or both on past prices. Educational tool. Not investment advice.",
};

export default function WhatIf() {
  return <WhatIfPage />;
}
