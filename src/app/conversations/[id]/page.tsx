import { PageHeader } from "@/components/PageHeader";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { InsightItem } from "@/components/InsightItem";
import { loadDataset } from "@/lib/data";
import { formatDate, insightAnchor, SOURCE_LABEL } from "@/lib/view";

type Params = { params: Promise<{ id: string }> };

export function generateStaticParams() {
  return loadDataset().conversations.map((c) => ({ id: c.id }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { id } = await params;
  const c = loadDataset().conversations.find((x) => x.id === id);
  return { title: c ? c.title : "Conversation", robots: { index: false } };
}

const ROLE_LABEL = { customer: "Customer", staff: "Outbound Studio team", internal: "Colleague" } as const;

/** Wraps each quote found in the text in <mark>, so readers see exactly what was extracted. */
function highlight(text: string, quotes: string[]): ReactNode[] {
  const found = quotes
    .map((q) => ({ q, at: text.indexOf(q) }))
    .filter((m) => m.at >= 0)
    .sort((a, b) => a.at - b.at);
  const parts: ReactNode[] = [];
  let pos = 0;
  for (const { q, at } of found) {
    if (at < pos) continue; // overlapping quotes: keep the first
    parts.push(text.slice(pos, at), <mark key={at}>{q}</mark>);
    pos = at + q.length;
  }
  parts.push(text.slice(pos));
  return parts;
}

export default async function ConversationPage({ params }: Params) {
  const { id } = await params;
  const d = loadDataset();
  const c = d.conversations.find((x) => x.id === id);
  if (!c) notFound();

  const insights = d.insights.filter((i) => i.conversation_id === c.id);
  const record = d.log.find((r) => r.conversation_id === c.id);
  const account = d.accounts.find((a) => a.id === c.account_id);
  const quotes = insights.map((i) => i.quote);

  let outcome: string;
  if (c.noise.is_noise)
    outcome = `Filtered out as noise before extraction (${c.noise.reason ?? "no reason recorded"}).`;
  else if (c.status === "open") outcome = "Still open. Tickets are only read once they close.";
  else if (insights.length === 0) outcome = "Read by the pipeline. No customer feedback found.";
  else
    outcome = `${insights.length} insight${insights.length === 1 ? "" : "s"} extracted. Quotes are highlighted below.`;

  return (
    <>
      <p className="small">
        <Link href="/">Overview</Link> / Conversation
      </p>
      <PageHeader eyebrow="Source conversation" title={c.title}>
        {SOURCE_LABEL[c.source]}, {formatDate(c.started_at)}, in {c.language.toUpperCase()}
        {account &&
          ` · ${account.name}, ${account.plan} plan, ${account.segment.replace("_", "-")}, ${account.lifecycle_stage.replace("_", " ")}`}
      </PageHeader>
      <p>{outcome}</p>
      {record?.retried && (
        <p className="small muted">
          The first answer broke a rule in the self-check, so the model was asked to fix it.
        </p>
      )}

      <div className="conversation-layout">
        <section aria-labelledby="messages">
          <h2 id="messages">Conversation</h2>
          <ol className="stack" style={{ listStyle: "none", padding: 0, margin: 0 }}>
            {c.messages.map((m, n) => (
              <li key={n} className={`message message-${m.role}`}>
                <div className="message-author">
                  {m.author} · {ROLE_LABEL[m.role]}
                </div>
                <div style={{ whiteSpace: "pre-wrap" }}>{highlight(m.text, quotes)}</div>
              </li>
            ))}
          </ol>
        </section>
        {insights.length > 0 && (
          <section aria-labelledby="insights">
            <h2 id="insights">Insights</h2>
            <div className="stack">
              {insights.map((i) => (
                <div key={i.id} id={insightAnchor(i.id)} className="anchor-target">
                  <InsightItem d={d} insight={i} linkToConversation={false} />
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </>
  );
}
