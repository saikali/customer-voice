"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { SITE } from "@/lib/site";
import { ThemeToggle } from "./ThemeToggle";
import { startTour } from "./Tour";

interface Props {
  company: { name: string; subtitle: string };
  areas: { id: string; name: string }[];
  freshness: { dataUpTo: string; prompt: string };
}

/** Small line icons, drawn on a 16px grid so they stay crisp. */
const ICON = {
  overview: <path d="M2.5 7.5 8 3l5.5 4.5V13H10V9.5H6V13H2.5z" />,
  health: <path d="M1.5 8.5h3l2-4 3 7 2-3h3" />,
  ask: <path d="M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z" />,
} as const;

function Icon({ name }: { name: keyof typeof ICON }) {
  return (
    <svg className="side-icon" viewBox="0 0 16 16" aria-hidden="true">
      {ICON[name]}
    </svg>
  );
}

const EXACT_MATCH = new Set(["/"]);

/** A side note rather than part of the dashboard, so it sits apart, above the footer. */
const ORIGINAL = { href: "/system/", label: "How it worked at Sortlist" };

/** Left navigation: the dashboard pages, then a link to how the original system worked. */
export function Sidebar({ company, areas, freshness }: Props) {
  const path = usePathname();
  // Small screens only: the product areas fold behind a button. The open list belongs to one page, so it closes on navigation.
  const [areasOpenOn, setAreasOpenOn] = useState<string | null>(null);
  const areasOpen = areasOpenOn === path;
  const openArea = areas.findIndex((a) => path.startsWith(`/areas/${a.id}/`));

  // The overview matches exactly, so it isn't highlighted on every page.
  const current = (href: string) => (EXACT_MATCH.has(href) ? path === href : path.startsWith(href)) || undefined;
  const link = (href: string, label: ReactNode, lead?: ReactNode) => (
    <Link href={href} aria-current={current(href) && "page"} className="side-link">
      {lead}
      {label}
    </Link>
  );
  const dot = (n: number) => <span className="dot" style={{ background: `var(--area-${n})` }} aria-hidden="true" />;

  return (
    <aside className="sidebar">
      <Link href="/" className="side-brand">
        <span className="side-brand-name">
          <span aria-hidden="true">{SITE.icon}</span> {SITE.name}
        </span>
        <span className="side-brand-sub">
          {company.name}
          <br />
          {company.subtitle.toLowerCase()}
        </span>
      </Link>
      <nav aria-label="Main" className="side-nav">
        {link("/", "Overview", <Icon name="overview" />)}
        {link("/health/", "CX health", <Icon name="health" />)}
        {link(
          "/ask/",
          <>
            Ask the data <span className="tag">MCP</span>
          </>,
          <Icon name="ask" />,
        )}
        <p className="side-heading">Product areas</p>
        <button
          type="button"
          className="side-areas-toggle"
          aria-expanded={areasOpen}
          aria-controls="side-areas"
          data-current={openArea >= 0 || undefined}
          onClick={() => setAreasOpenOn(areasOpen ? null : path)}
        >
          {openArea >= 0 && dot(openArea + 1)}
          {areas[openArea]?.name ?? "Product areas"}
          <svg className="side-areas-chevron" viewBox="0 0 10 6" aria-hidden="true">
            <path d="M1 1l4 4 4-4" />
          </svg>
        </button>
        <div className="side-areas" id="side-areas" data-open={areasOpen || undefined}>
          {areas.map((a, i) => (
            <span key={a.id}>{link(`/areas/${a.id}/`, a.name, dot(i + 1))}</span>
          ))}
        </div>
      </nav>
      <Link href={ORIGINAL.href} aria-current={current(ORIGINAL.href) && "page"} className="side-callout">
        <span className="side-callout-eyebrow">The original system</span>
        <span className="side-callout-text">{ORIGINAL.label} →</span>
      </Link>
      <div className="side-footer">
        <p className="side-meta">Data: saved snapshot · prompt {freshness.prompt}</p>
        <p className="side-meta" title="A fixed snapshot. The original refreshed every night.">
          <span className="dot" style={{ background: "var(--status-good)" }} aria-hidden="true" /> Up to{" "}
          {freshness.dataUpTo}
        </p>
        <div className="side-actions">
          <button type="button" className="button button-small" onClick={startTour}>
            Tour
          </button>
          <ThemeToggle />
        </div>
      </div>
    </aside>
  );
}
