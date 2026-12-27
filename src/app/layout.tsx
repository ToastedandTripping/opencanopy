import type { Metadata, Viewport } from "next";
import { Literata, Public_Sans } from "next/font/google";
import Script from "next/script";
import { resolveBuildId } from "@/lib/build-id";
import { R2_PUBLIC_BASE } from "@/lib/r2-config";
import "./globals.css";

const literata = Literata({
  variable: "--font-display",
  subsets: ["latin"],
  display: "fallback",
  axes: ["opsz"],
});

const publicSans = Public_Sans({
  variable: "--font-body",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://opencanopy.ca"),
  title: "OpenCanopy | Conservation Mapping for BC",
  description:
    "A public map of British Columbia's forests, built from the Province's open data. Search a town or a valley to see forest age, old growth, logging since 1950, wildfire and parks.",
  openGraph: {
    title: "OpenCanopy | Conservation Mapping for BC",
    description:
      "A public map of British Columbia's forests, built from the Province's open data. Search a town or a valley to see forest age, old growth, logging since 1950, wildfire and parks.",
    type: "website",
    locale: "en_CA",
    siteName: "OpenCanopy",
  },
  twitter: {
    card: "summary_large_image",
    title: "OpenCanopy",
    description:
      "A public map of BC's forests from the Province's open data, with old growth, logging, fire and parks.",
  },
  robots: {
    index: true,
    follow: true,
  },
  other: {
    "oc-build": resolveBuildId(process.env.COMMIT_REF, process.env.NETLIFY_LOCAL),
  },
};

// Viewport is exported separately per Next 16 API.
// E (P2 a11y relay, WCAG 1.4.4/1.4.10): maximumScale: 1 previously applied
// app-wide, blocking pinch-zoom on the text landing page and privacy
// page -- content someone with low vision genuinely needs to zoom. It's
// still intentional for the full-screen MAP experience (prevents iOS
// auto-zoom disrupting pan/gesture handling there), so it's re-specified
// in src/app/map/layout.tsx, scoped to the map route segment only.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${literata.variable} ${publicSans.variable} h-full antialiased dark`}
    >
      <head>
        <link
          rel="preconnect"
          href={R2_PUBLIC_BASE}
          crossOrigin="anonymous"
        />
        <link
          rel="preconnect"
          href="https://api.maptiler.com"
          crossOrigin="anonymous"
        />
      </head>
      <body className="h-full bg-[#0a0a0c] text-white">{children}</body>
      <Script
        src="/tracker.js"
        data-site-id="opencanopy"
        data-endpoint="https://ssc-ops.netlify.app/.netlify/functions/track"
        strategy="afterInteractive"
      />
    </html>
  );
}
