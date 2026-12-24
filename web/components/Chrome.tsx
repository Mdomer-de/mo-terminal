"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { TERMINAL_PATH } from "@/lib/commands";
import { AUTHOR, CONTACT_PATH, METHODOLOGY_URL, REPO_URL } from "@/lib/project";

const PAGES = [
  { href: "/", label: "HOME", short: "HOME", title: "The M-O Terminal website" },
  { href: TERMINAL_PATH, label: "TERMINAL", short: "TERMINAL", title: "The terminal: panels, function codes and the command bar" },
  { href: "/portfolio", label: "PORTFOLIO", short: "PORT", title: "What you own and how it is doing (PORT)" },
  { href: "/what-if", label: "WHAT-IF", short: "WHAT-IF", title: "Change how you invest: a lump sum, a savings plan or both (WHIF)" },
  { href: "/stress-test", label: "STRESS TEST", short: "STRESS", title: "Change what the market does: a past crisis or a crash of your own (STRS)" },
  { href: "/news", label: "NEWS", short: "NEWS", title: "What the portfolio did during big news stories (NEWS)" },
  { href: "/risk-drivers", label: "RISK DRIVERS", short: "DRIVERS", title: "Which holding adds the most risk, and which market forces move it (FCTR)" },
] as const;

/** Switch between the website and the terminal's pages; the current page is marked in amber. */
function PageSwitch() {
  const path = usePathname();
  return (
    <nav aria-label="Pages" className="num flex shrink-0 items-stretch text-xs md:text-sm">
      {PAGES.map((p) => {
        const on = path === p.href;
        return (
          <Link
            key={p.href}
            href={p.href}
            title={p.title}
            aria-label={p.label}
            aria-current={on ? "page" : undefined}
            className={`flex items-center px-1 font-medium min-[400px]:px-1.5 md:px-3 ${on ? "text-amber shadow-[inset_0_-2px_0_var(--amber)]" : "text-muted hover:text-fg"}`}
          >
            <span className="md:hidden">{p.short}</span>
            <span className="hidden md:inline">{p.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

/** The top row, the same on every terminal page. Shorter names fit all seven pages across a phone. */
export function TopRow({ children }: { children?: ReactNode }) {
  return (
    <header className="flex h-11 shrink-0 items-stretch gap-2 overflow-x-auto overflow-y-hidden whitespace-nowrap border-b border-line bg-bg sm:px-3">
      <span className="num hidden shrink-0 self-center text-sm font-semibold tracking-wider text-fg sm:inline">M-O</span>
      <PageSwitch />
      {children && <span className="num ml-auto hidden items-center gap-4 pl-4 text-2xs text-dim lg:flex">{children}</span>}
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 border-t border-line bg-bg px-3 py-1 text-2xs text-dim">
      <span>Educational tool. Not investment advice.</span>
      <span>
        Built by {AUTHOR} · Built with Claude Code ·{" "}
        <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="text-muted underline underline-offset-2 hover:text-fg">
          GitHub
        </a>{" "}
        ·{" "}
        <a href={METHODOLOGY_URL} target="_blank" rel="noopener noreferrer" className="text-muted underline underline-offset-2 hover:text-fg">
          Methodology
        </a>{" "}
        ·{" "}
        <Link href={CONTACT_PATH} className="text-muted underline underline-offset-2 hover:text-fg">
          Contact
        </Link>
      </span>
    </footer>
  );
}
