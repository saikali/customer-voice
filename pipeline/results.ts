/**
 * Turns a checked model answer into gold insights and a log record. Shared by
 * the API runner (extract.ts) and the agent runner (agent-run.ts), so both
 * produce exactly the same files.
 */
import { InsightSchema, type Conversation, type ExtractionRecord, type Insight } from "@/lib/schemas";
import type { ExtractedInsight, ExtractionOutput } from "./self-check";

export interface Answer {
  /** The answer kept: the retry if there was one, otherwise the first. */
  output: ExtractionOutput;
  /** Insights from that answer that passed the self-check. */
  valid: ExtractedInsight[];
  firstViolations: string[];
  model: string;
  promptVersion: string;
  usage: { input: number; output: number };
}

export function toResult(conversation: Conversation, a: Answer): { record: ExtractionRecord; insights: Insight[] } {
  const insights = a.valid.map((x, i): Insight =>
    InsightSchema.parse({
      id: `${conversation.id}#${i + 1}`,
      conversation_id: conversation.id,
      source: conversation.source,
      account_id: conversation.account_id,
      occurred_at: conversation.started_at,
      quote: x.quote,
      summary: x.summary,
      product_area: x.product_area,
      topics: x.topics,
      sentiment: x.sentiment,
      severity: x.severity,
      flags: x.flags,
      prompt_version: a.promptVersion,
      model: a.model,
    }),
  );
  const record: ExtractionRecord = {
    conversation_id: conversation.id,
    content_hash: conversation.content_hash,
    prompt_version: a.promptVersion,
    status: a.output.is_noise || insights.length === 0 ? "no_insights" : "extracted",
    model: a.model,
    insight_count: insights.length,
    first_try_violations: a.firstViolations,
    retried: a.firstViolations.length > 0,
    dropped: a.output.insights.length - insights.length,
    input_tokens: a.usage.input,
    output_tokens: a.usage.output,
    error: null,
  };
  return { record, insights };
}

/** Records for conversations the model never sees. */
export function skipped(c: Conversation, status: "skipped_noise" | "skipped_open"): ExtractionRecord {
  return {
    conversation_id: c.id,
    status,
    content_hash: c.content_hash,
    prompt_version: null,
    model: null,
    insight_count: 0,
    first_try_violations: [],
    retried: false,
    dropped: 0,
    input_tokens: 0,
    output_tokens: 0,
    error: null,
  };
}

/** Insights sorted by date, and the log sorted by conversation, as written to gold. */
export const sortInsights = (insights: Insight[]) =>
  insights.sort((a, b) => a.occurred_at.localeCompare(b.occurred_at) || a.id.localeCompare(b.id));
export const sortLog = (log: Iterable<ExtractionRecord>) =>
  [...log].sort((a, b) => a.conversation_id.localeCompare(b.conversation_id));
