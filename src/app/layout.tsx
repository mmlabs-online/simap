import type { Metadata } from "next";
import { headers } from "next/headers";
import { Be_Vietnam_Pro, Fraunces } from "next/font/google";
import { iconFontHref } from "@/lib/icons";
import { SEASON_INIT_SCRIPT } from "@/lib/season";
import { SIDEBAR_INIT_SCRIPT } from "@/lib/sidebar";
import { THEME_INIT_SCRIPT } from "@/lib/theme";
import { shellCopy } from "@/ui/copy/shell";
import { SeasonEffects } from "@/ui/shell/SeasonEffects";
import "./globals.css";

// App font: Be Vietnam Pro replaces DM Sans (D102), which lacks most Vietnamese letters (ơ, ư, ạ, ệ ...). It is not a
// variable font, so the weights the UI uses are listed.
const appSans = Be_Vietnam_Pro({
  subsets: ["latin", "latin-ext", "vietnamese"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-app-sans",
  display: "swap",
});

// Sign-in headline font (D85, SIL OFL 1.1); preload off so other routes do not fetch it.
const serif = Fraunces({
  subsets: ["latin"],
  style: ["italic"],
  display: "swap",
  preload: false,
  variable: "--font-serif",
});

export const metadata: Metadata = {
  title: shellCopy.brand,
  appleWebApp: { capable: true, title: shellCopy.brand },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Reading the request header makes every page render per request, so the nonce reaches Next's own scripts.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="en" className={`${appSans.variable} ${serif.variable}`} suppressHydrationWarning>
      <head>
        {/* Sets data-theme before first paint (no flash). */}
        <script
          nonce={nonce}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }}
        />
        {/* Sets data-season and the effect attributes (data-season-snow, data-season-cursor) from the device cache of the last used org before first paint (SHL-04, SHL-06). */}
        <script
          nonce={nonce}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: SEASON_INIT_SCRIPT }}
        />
        {/* Sets data-nav from the stored sidebar choice before first paint; no choice leaves the CSS width default. */}
        <script
          nonce={nonce}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: SIDEBAR_INIT_SCRIPT }}
        />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* Icon font is global on purpose: the root layout loads it for every route. */}
        <link rel="stylesheet" href={iconFontHref()} />
      </head>
      <body>
        {children}
        <SeasonEffects />
      </body>
    </html>
  );
}
