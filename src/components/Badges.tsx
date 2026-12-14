import type { Insight } from "@/lib/schemas";

/** Badges always carry a word, so meaning never depends on color alone. */

const SEVERITY_TONE = { low: "badge-neutral", medium: "badge-warning", high: "badge-critical" } as const;

export function InsightBadges({ insight }: { insight: Insight }) {
  return (
    <span className="row" style={{ display: "inline-flex" }}>
      <span className={`badge ${SEVERITY_TONE[insight.severity]}`}>{insight.severity} severity</span>
      <span className="badge badge-neutral">{insight.sentiment}</span>
      {insight.flags.churn_signal && <span className="badge badge-critical">Churn signal</span>}
      {insight.flags.bug && <span className="badge badge-warning">Bug</span>}
      {insight.flags.feature_request && <span className="badge badge-info">Feature request</span>}
    </span>
  );
}
