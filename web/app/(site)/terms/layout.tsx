import { TermsShell } from "@/components/site/Terms";

export default function TermsLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <TermsShell>{children}</TermsShell>;
}
