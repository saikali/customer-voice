import type { ReactNode } from "react";

export interface Total {
  value: ReactNode;
  label: string;
}

/** A card of headline numbers under one eyebrow, as on the Overview. */
export function TotalsCard({ title, totals, tour }: { title: string; totals: readonly Total[]; tour?: string }) {
  return (
    <div className="card" data-tour={tour}>
      <p className="eyebrow" style={{ marginTop: 0 }}>
        {title}
      </p>
      <div className="totals">
        {totals.map((t) => (
          <div key={t.label}>
            <span className="stat-value">{t.value}</span>
            <span className="stat-label">{t.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
