import Link from "next/link";
import type { Dataset } from "@/lib/data";
import type { Insight } from "@/lib/schemas";
import { areaName, formatDate, insightAnchor, SOURCE_LABEL, topicDescription, topicName } from "@/lib/view";
import { InsightBadges } from "./Badges";

/** One insight: the quote first, then where it comes from and how it was filed. */
export function InsightItem({
  d,
  insight,
  showTopics = true,
  linkToConversation = true,
}: {
  d: Dataset;
  insight: Insight;
  showTopics?: boolean;
  linkToConversation?: boolean;
}) {
  const account = d.accounts.find((a) => a.id === insight.account_id);
  return (
    <article className="insight">
      <p className="quote">{insight.quote}</p>
      {insight.summary !== insight.quote && <p className="small muted">{insight.summary}</p>}
      <p className="small muted" style={{ marginBottom: "var(--space-2)" }}>
        {SOURCE_LABEL[insight.source]}, {formatDate(insight.occurred_at)}
        {account &&
          `, ${account.name} (${account.segment.replace("_", "-")}, ${account.lifecycle_stage.replace("_", " ")})`}
        {linkToConversation && (
          <>
            {" · "}
            <Link href={`/conversations/${insight.conversation_id}/#${insightAnchor(insight.id)}`}>
              Read the conversation
            </Link>
          </>
        )}
      </p>
      <div className="row small">
        <InsightBadges insight={insight} />
        {showTopics && (
          <span className="muted">
            {areaName(d, insight.product_area)} ·{" "}
            {insight.topics.map((t, i) => (
              <span key={t}>
                {i > 0 && ", "}
                <span className="term" title={topicDescription(d, t)}>
                  {topicName(d, t)}
                </span>
                {i === 0 && insight.topics.length > 1 && " (primary)"}
              </span>
            ))}
          </span>
        )}
      </div>
    </article>
  );
}
