import type { Metadata } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans, IBM_Plex_Sans_Condensed } from "next/font/google";
import "./globals.css";

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const plexSans = IBM_Plex_Sans({
  variable: "--font-plex-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

/** Headlines of the website; the terminal does not use it, so it is not preloaded there. */
const plexCondensed = IBM_Plex_Sans_Condensed({
  variable: "--font-plex-condensed",
  subsets: ["latin"],
  weight: "600",
  preload: false,
});

export const metadata: Metadata = {
  title: "M-O Terminal",
  description:
    "Open-source portfolio risk and analytics terminal. Educational tool. Not investment advice.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${plexMono.variable} ${plexSans.variable} ${plexCondensed.variable} h-full antialiased`}>
      <body>{children}</body>
    </html>
  );
}
