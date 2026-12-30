import type { Metadata } from "next";
import { ChatReplay } from "@/components/ChatReplay";
import { PageHeader } from "@/components/PageHeader";
import { PlainMarkdown } from "@/components/PlainMarkdown";
import { loadRecordings } from "@/lib/data";

export const metadata: Metadata = { title: "Ask the data" };

const TOOLS = [
  ["about_dataset", "What the data covers and the rules behind every number"],
  ["list_areas_and_topics", "The fixed lists, with ids to use in other tools"],
  ["top_priorities", "Topics ranked by priority score inside an area"],
  ["what_changed", "New, rising, falling and gone topics, with monthly counts"],
  ["find_insights", "Quotes filtered by area, topic, flag, text or date, with the account behind each"],
  ["accounts_at_risk", "Accounts with churn signals, current customers and those already gone"],
  ["get_conversation", "One source conversation in full, to check a quote in context"],
] as const;

export default function AskPage() {
  const recordings = loadRecordings();

  return (
    <>
      <PageHeader eyebrow="In your AI assistant" title="Ask the data">
        Have a question the dashboard doesn&apos;t answer? Ask it in Claude. The data is available as a read-only
        connector (MCP), with the same rules as the dashboard. Below, Claude answers three real questions through it.
        The answers were recorded, so nothing here runs live.
      </PageHeader>

      <ChatReplay recordings={recordings} />

      {/* The same answers as plain text, for screen readers and anyone who prefers to read. */}
      <section className="visually-hidden" aria-label="Recorded answers as text">
        {recordings.map((r, n) => (
          <article key={n}>
            <h2>{r.question}</h2>
            <PlainMarkdown text={r.answer} />
          </article>
        ))}
      </section>

      <p className="eyebrow section-label">Try it yourself</p>
      <div className="card-grid">
        <div className="card">
          <h3>Connect it to Claude</h3>
          <ol className="numbered small">
            <li>Clone the repository.</li>
            <li>
              Run <code>npm install</code>.
            </li>
            <li>Add the connector to Claude Desktop or Claude Code.</li>
          </ol>
          <p className="small muted" style={{ marginTop: "var(--space-3)" }}>
            The README in the repository has the exact steps.
          </p>
        </div>
        <div className="card">
          <h3>Why a connector</h3>
          <p>
            A product manager can ask in plain language, in the assistant they already use. The connector applies the
            same rules as the dashboard, so both give the same numbers. It can only read.
          </p>
        </div>
      </div>

      <details className="card small" style={{ marginTop: "var(--space-4)" }}>
        <summary>The seven tools Claude can call (all read-only)</summary>
        <p className="muted">
          Defaults and limits are set in the tools, so an assistant can&apos;t pull the whole dataset.
        </p>
        <div className="table-wrap">
          <table className="tools">
            <caption className="visually-hidden">MCP tools</caption>
            <thead>
              <tr>
                <th scope="col">Tool</th>
                <th scope="col">What it returns</th>
              </tr>
            </thead>
            <tbody>
              {TOOLS.map(([name, what]) => (
                <tr key={name}>
                  <th scope="row">
                    <code>{name}</code>
                  </th>
                  <td>{what}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}
