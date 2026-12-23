"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { OPEN_TERMINAL, SITE_PAGES } from "@/lib/site/pages";

/** Logo and menu. On a narrow screen the links fold behind a button. */
export function SiteHeader() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const close = () => setOpen(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header className="masthead">
      <div className="nav wrap">
        <Link className="logo" href="/" aria-current={path === "/" ? "page" : undefined} onClick={close}>
          M-O Terminal
        </Link>
        <button ref={button} type="button" className="menu" aria-expanded={open} aria-controls="site-links" onClick={() => setOpen((o) => !o)}>
          Menu
        </button>
        <nav id="site-links" aria-label="Main" className={open ? "links open" : "links"}>
          {SITE_PAGES.slice(1).map((p) => (
            <Link key={p.href} href={p.href} aria-current={path === p.href ? "page" : undefined} onClick={close}>
              {p.label}
            </Link>
          ))}
          <Link className="btn" href={OPEN_TERMINAL.href}>
            {OPEN_TERMINAL.label}
          </Link>
        </nav>
      </div>
    </header>
  );
}
