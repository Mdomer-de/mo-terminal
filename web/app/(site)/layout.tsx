import type { Viewport } from "next";
import { SiteFoot } from "@/components/site/SiteFoot";
import { SiteHeader } from "@/components/site/SiteHeader";
import "./site.css";

export const viewport: Viewport = {
  themeColor: "#ffffff",
};

/** The website around the terminal: white, scrolling, in plain language. */
export default function SiteLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="site">
      <SiteHeader />
      <main>{children}</main>
      <SiteFoot />
    </div>
  );
}
