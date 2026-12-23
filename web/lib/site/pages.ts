// The website's pages in reading order: the menu, the "Next" link and the page titles.

import type { Metadata } from "next";
import { TERMINAL_PATH } from "@/lib/commands";

interface SitePage {
  href: string;
  label: string;
  title: string;
  description: string;
}

export const SITE_PAGES: readonly SitePage[] = [
  {
    href: "/",
    label: "Home",
    title: "M-O Terminal: see a portfolio the way its manager does",
    description: "An analysis of one example portfolio of nine companies and three funds. Free, open source and made for learning. Not investment advice.",
  },
  {
    href: "/holdings",
    label: "What’s inside",
    title: "What’s inside · M-O Terminal",
    description: "The twelve holdings of the example portfolio, sized by their share today. Educational tool. Not investment advice.",
  },
  {
    href: "/why",
    label: "Why it exists",
    title: "Why it exists · M-O Terminal",
    description: "Why Mohammed Omer Khan built his own portfolio terminal, and who it is for. Educational tool. Not investment advice.",
  },
  {
    href: "/next",
    label: "What’s next",
    title: "What’s next · M-O Terminal",
    description: "The questions M-O Terminal will answer next, in order. Educational tool. Not investment advice.",
  },
];

export const OPEN_TERMINAL = { href: TERMINAL_PATH, label: "Open the terminal" } as const;

/** Where the "Next" link of a page leads; the last page leads into the terminal. */
export function onward(path: string): { href: string; label: string } {
  const next = SITE_PAGES[SITE_PAGES.findIndex((p) => p.href === path) + 1];
  return next ? { href: next.href, label: next.label } : { href: TERMINAL_PATH, label: "Terminal" };
}

export function siteMetadata(href: string): Metadata {
  const { title, description } = SITE_PAGES.find((p) => p.href === href) ?? SITE_PAGES[0];
  return { title, description, openGraph: { title, description, type: "website", siteName: "M-O Terminal" } };
}
