import { Providers } from "@/components/Providers";
import { QuestionShell } from "@/components/site/Questions";

/** One question in full; follows the visitor's own list like the terminal does. */
export default function QuestionLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <Providers>
      <QuestionShell>{children}</QuestionShell>
    </Providers>
  );
}
