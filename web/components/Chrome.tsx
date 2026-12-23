"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { TERMINAL_PATH } from "@/lib/commands";
import { AUTHOR, METHODOLOGY_URL, REPO_URL } from "@/lib/project";

const PAGES = [
  { href: "/", label: "HOME", title: "The M-O Terminal website" },
  { href: TERMINAL_PATH, label: "DASHBOARD", title: "Risk dashboard: panels, function codes and the command bar" },
  { href: "/portfolio", label: "PORTFOLIO", title: "Positions, P&L, allocation and the what-if simulator (PORT)" },
] as const;

/** Switch between the website, the dashboard and the Portfolio page; the current page is marked in amber. */
export function PageSwitch() {
  const path = usePathname();
  return (
    <nav aria-label="Pages" className="num flex shrink-0 items-stretch self-stretch text-2xs">
      {PAGES.map((p) => {
        const on = path === p.href;
        return (
          <Link
            key={p.href}
            href={p.href}
            title={p.title}
            aria-current={on ? "page" : undefined}
            className={`flex items-center px-2 font-medium ${on ? "text-amber shadow-[inset_0_-2px_0_var(--amber)]" : "text-muted hover:text-fg"}`}
          >
            {p.label}
          </Link>
        );
      })}
    </nav>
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
        </a>
      </span>
    </footer>
  );
}
