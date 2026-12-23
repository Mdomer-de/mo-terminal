"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

export interface SideLink {
  href: string;
  label: string;
}

/** Links beside the page; on a narrow screen a row that scrolls sideways to the current one. */
export function SideNav({ label, links, current, onChoose }: { label: string; links: readonly SideLink[]; current?: string; onChoose?: () => void }) {
  const path = usePathname();
  const active = current ?? path;
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const on = nav.current?.querySelector<HTMLElement>("[aria-current]");
    if (nav.current && on) nav.current.scrollLeft = on.offsetLeft - 20;
  }, [active]);
  return (
    <nav className="side" aria-label={label} ref={nav}>
      {links.map((l) => (
        <Link key={l.href} href={l.href} aria-current={l.href === active ? (active === path ? "page" : "true") : undefined} onClick={onChoose}>
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
