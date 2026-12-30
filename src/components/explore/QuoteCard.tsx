import Link from "next/link";
import { formatDay, type ExploreInsight } from "@/lib/explore";
import { insightAnchor, SOURCE_LABEL } from "@/lib/view";

const SEVERITY_TONE = { low: "badge-neutral", medium: "badge-warning", high: "badge-critical" } as const;

/** One quote with where it came from, how it was filed, and a link to the conversation. */
export function QuoteCard({ insight: i, topicName }: { insight: ExploreInsight; topicName?: string }) {
  return (
    <article className="quote-card">
      <p className="quote">{i.quote}</p>
      {i.summary && i.summary !== i.quote && <p className="small muted">{i.summary}</p>}
      <p className="small muted quote-meta">
        {i.account ?? "Internal"} · {SOURCE_LABEL[i.source]} · {formatDay(i.at)}
        {topicName && ` · ${topicName}`}
      </p>
      <div className="row small quote-foot">
        <span
          className={`badge ${i.sentiment === "negative" ? "badge-critical" : i.sentiment === "positive" ? "badge-good" : "badge-neutral"}`}
        >
          {i.sentiment}
        </span>
        <span className={`badge ${SEVERITY_TONE[i.severity]}`}>{i.severity}</span>
        {i.churn && <span className="badge badge-critical">churn</span>}
        {i.bug && <span className="badge badge-warning">bug</span>}
        {i.featureRequest && <span className="badge badge-info">feature request</span>}
        <Link href={`/conversations/${i.conversationId}/#${insightAnchor(i.id)}`} className="quote-open">
          Open conversation →
        </Link>
      </div>
    </article>
  );
}
