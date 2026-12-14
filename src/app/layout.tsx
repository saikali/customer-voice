import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Banner } from "@/components/Banner";
import { Sidebar } from "@/components/Sidebar";
import { themeScript } from "@/components/ThemeToggle";
import { Tour } from "@/components/Tour";
import { loadDataset } from "@/lib/data";
import { SITE } from "@/lib/site";
import { formatDate } from "@/lib/view";
import { asOfDate } from "@/lib/analytics";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: SITE.title, template: `%s · ${SITE.title}` },
  description:
    "A prototype rebuild of a customer-intelligence system: sales calls, support tickets and team chat turned into ranked, quotable insights. Fictional data.",
  robots: { index: true, follow: true },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  const d = loadDataset();
  const freshness = {
    dataUpTo: formatDate(asOfDate(d).toISOString()),
    prompt: d.quality.prompt_version.replace("extract-insights.", ""),
  };
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <Banner />
        <div className="shell">
          <Sidebar company={d.company} areas={d.areas} freshness={freshness} />
          <main id="main" className="page">
            {children}
          </main>
        </div>
        <Tour />
      </body>
    </html>
  );
}
