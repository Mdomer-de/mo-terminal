// The website's pages in reading order: the menu, the "Next" link and the page titles.

import type { Metadata } from "next";
import { TERMINAL_PATH } from "@/lib/commands";
import { QUESTIONS } from "./answers";

interface SitePage {
  href: string;
  label: string;
  title: string;
  description: string;
}

const LEGAL = "Educational tool. Not investment advice.";

export const SITE_PAGES: readonly SitePage[] = [
  {
    href: "/",
    label: "Home",
    title: "M-O Terminal: see a portfolio the way its manager does",
    description: "An analysis of one example portfolio of nine companies and three funds. Free to use and made for learning. The code is public on GitHub. Not investment advice.",
  },
  {
    href: "/answers",
    label: "What it answers",
    title: "What it answers · M-O Terminal",
    description: `Eight questions every portfolio manager has to answer, for one example portfolio of twelve holdings. ${LEGAL}`,
  },
  {
    href: "/holdings",
    label: "What’s inside",
    title: "What’s inside · M-O Terminal",
    description: `The twelve holdings of the example portfolio, sized by their share today. ${LEGAL}`,
  },
  {
    href: "/terms",
    label: "Terms explained",
    title: "Terms explained · M-O Terminal",
    description: `Value at Risk, Sharpe ratio, beta and every other term of the terminal: what it means and how it is calculated. ${LEGAL}`,
  },
  {
    href: "/terminal",
    label: "Terminal",
    title: "The terminal, explained · M-O Terminal",
    description: `What each part of the terminal shows, in everyday words, with a way into the full dashboard. ${LEGAL}`,
  },
  {
    href: "/why",
    label: "Why it exists",
    title: "Why it exists · M-O Terminal",
    description: `Why Mohammed Omer Khan built his own portfolio terminal, and who it is for. ${LEGAL}`,
  },
  {
    href: "/how-it-works",
    label: "How it works",
    title: "How it works · M-O Terminal",
    description: `Where the data comes from, how it becomes an answer, and how Mohammed Omer Khan built the terminal. ${LEGAL}`,
  },
  {
    href: "/next",
    label: "What’s next",
    title: "What’s next · M-O Terminal",
    description: `The questions M-O Terminal will answer next, in order. ${LEGAL}`,
  },
];

export const TERMINAL_PAGE = "/terminal";
export const DASHBOARD = { href: TERMINAL_PATH, label: "Open the dashboard" } as const;

/** Is `href` the page of this address, or the page it belongs to? */
export const inPage = (path: string, href: string): boolean => path === href || (href !== "/" && path.startsWith(`${href}/`));

/** Where the "Next" link leads: through the terminal's questions one by one, then page by page;
 *  the last page leads into the dashboard. */
export function onward(path: string): { href: string; label: string } {
  if (inPage(path, TERMINAL_PAGE)) {
    const next = QUESTIONS[QUESTIONS.findIndex((q) => path === `${TERMINAL_PAGE}/${q.id}`) + 1];
    if (next) return { href: `${TERMINAL_PAGE}/${next.id}`, label: next.question };
  }
  const next = SITE_PAGES[SITE_PAGES.findIndex((p) => inPage(path, p.href)) + 1];
  return next ? { href: next.href, label: next.label } : { href: TERMINAL_PATH, label: "Dashboard" };
}

export function describePage(title: string, description: string): Metadata {
  return { title, description, openGraph: { title, description, type: "website", siteName: "M-O Terminal" } };
}

export function siteMetadata(href: string): Metadata {
  const { title, description } = SITE_PAGES.find((p) => p.href === href) ?? SITE_PAGES[0];
  return describePage(title, description);
}
