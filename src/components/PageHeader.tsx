import type { ReactNode } from "react";

/** The header every page opens with: an optional eyebrow, the title and one line on what the page answers. */
export function PageHeader({ eyebrow, title, children }: { eyebrow?: string; title: string; children?: ReactNode }) {
  return (
    <header className="page-header">
      {eyebrow && <p className="eyebrow">{eyebrow}</p>}
      <h1>{title}</h1>
      {children && <p className="subtitle">{children}</p>}
    </header>
  );
}
