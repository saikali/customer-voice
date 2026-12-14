/**
 * Data contracts for the silver and gold layers, shared by the pipeline,
 * the app and the MCP server. Bronze shapes live in pipeline/bronze.ts,
 * because only the normalize step reads them.
 */
import { z } from "zod";

export const SOURCES = ["support_ticket", "sales_call", "internal_discussion"] as const;
export const SourceSchema = z.enum(SOURCES);
export type Source = z.infer<typeof SourceSchema>;

export const SENTIMENTS = ["negative", "mixed", "neutral", "positive"] as const;
export const SEVERITIES = ["low", "medium", "high"] as const;
export const FLAGS = ["bug", "feature_request", "churn_signal"] as const;
export type Flag = (typeof FLAGS)[number];

// ---------------------------------------------------------------------------
// Reference lists
// ---------------------------------------------------------------------------

export const ProductAreaSchema = z.object({ id: z.string(), name: z.string(), description: z.string() });
export const TopicSchema = z.object({ id: z.string(), name: z.string(), description: z.string() });
export type ProductArea = z.infer<typeof ProductAreaSchema>;
export type Topic = z.infer<typeof TopicSchema>;

export const AccountSchema = z.object({
  id: z.string(),
  name: z.string(),
  domain: z.string(),
  plan: z.string(),
  seats: z.number().int().positive(),
  customer_since: z.string().date(),
  segment: z.enum(["startup", "smb", "mid_market"]),
  size_band: z.string(),
  country: z.string(),
  language: z.string(),
  lifecycle_stage: z.enum(["trial", "active", "at_risk", "churned"]),
});
export type Account = z.infer<typeof AccountSchema>;

// ---------------------------------------------------------------------------
// Silver: one common shape for every conversation, whatever its source
// ---------------------------------------------------------------------------

export const SpeakerRoleSchema = z.enum(["customer", "staff", "internal"]);

export const ConversationSchema = z.object({
  /** Stable id across runs, prefixed by source: tk_, call_ or slack_. */
  id: z.string(),
  source: SourceSchema,
  /** The id in the source system, to trace back to bronze. */
  source_id: z.string(),
  account_id: z.string().nullable(),
  language: z.string(),
  /** When the conversation happened. All trends use this date, never the processing date. */
  started_at: z.string().datetime(),
  /** Open tickets are not extracted until they close. Calls and threads are always closed. */
  status: z.enum(["open", "closed"]),
  title: z.string(),
  messages: z.array(
    z.object({
      role: SpeakerRoleSchema,
      author: z.string(),
      text: z.string(),
    }),
  ),
  /** Set by deterministic rules at intake. Noise is kept in silver but never sent to the LLM. */
  noise: z.object({ is_noise: z.boolean(), reason: z.string().nullable() }),
  /** Hash of the messages, so a changed conversation is re-extracted and an unchanged one is not. */
  content_hash: z.string(),
});
export type Conversation = z.infer<typeof ConversationSchema>;

// ---------------------------------------------------------------------------
// Gold: insights, one per distinct signal
// ---------------------------------------------------------------------------

export const InsightSchema = z.object({
  id: z.string(),
  conversation_id: z.string(),
  source: SourceSchema,
  account_id: z.string().nullable(),
  /** Copied from the conversation's start date, never the extraction date. */
  occurred_at: z.string().datetime(),
  /** Verbatim text from the customer (or the colleague relaying them). */
  quote: z.string(),
  /** One English sentence, so non-English quotes are readable too. */
  summary: z.string(),
  product_area: z.string(),
  /** 1 or 2 topics, ordered. The first is the primary topic and the only one used for rankings. */
  topics: z.array(z.string()).min(1).max(2),
  sentiment: z.enum(SENTIMENTS),
  severity: z.enum(SEVERITIES),
  flags: z.object({ bug: z.boolean(), feature_request: z.boolean(), churn_signal: z.boolean() }),
  prompt_version: z.string(),
  model: z.string(),
});
export type Insight = z.infer<typeof InsightSchema>;

export const ExtractionStatusSchema = z.enum(["extracted", "no_insights", "skipped_noise", "skipped_open", "failed"]);

/** One line per conversation in the extraction log. */
export const ExtractionRecordSchema = z.object({
  conversation_id: z.string(),
  status: ExtractionStatusSchema,
  content_hash: z.string(),
  prompt_version: z.string().nullable(),
  model: z.string().nullable(),
  insight_count: z.number().int(),
  /** Rule violations found by the self-check on the first answer, if any. */
  first_try_violations: z.array(z.string()),
  /** True if the model needed a second try to pass the self-check. */
  retried: z.boolean(),
  /** Insights dropped because they still broke a rule after the retry. */
  dropped: z.number().int(),
  input_tokens: z.number().int(),
  output_tokens: z.number().int(),
  error: z.string().nullable(),
});
export type ExtractionRecord = z.infer<typeof ExtractionRecordSchema>;

export const QualityReportSchema = z.object({
  prompt_version: z.string(),
  model: z.string(),
  conversations: z.number().int(),
  expected_insights: z.number().int(),
  extracted_insights: z.number().int(),
  matched: z.number().int(),
  scores: z.object({
    overall: z.number(),
    recall: z.number(),
    precision: z.number(),
    product_area: z.number(),
    primary_topic: z.number(),
    sentiment: z.number(),
    severity: z.number(),
    flags: z.number(),
    noise: z.number(),
  }),
  misses: z.array(
    z.object({
      conversation_id: z.string(),
      kind: z.enum(["missed", "extra", "mismatch"]),
      detail: z.string(),
    }),
  ),
});
export type QualityReport = z.infer<typeof QualityReportSchema>;

/** One line per prompt version ever scored, so versions can be compared. */
export const QualityHistorySchema = z.array(
  QualityReportSchema.pick({
    prompt_version: true,
    model: true,
    scores: true,
    matched: true,
    expected_insights: true,
  }).extend({
    scored_on: z.string().date(),
  }),
);
export type QualityHistory = z.infer<typeof QualityHistorySchema>;

/** One recorded "ask your AI assistant" example: real tool calls against the MCP server, saved for the app. */
export const McpRecordingSchema = z.object({
  question: z.string(),
  model: z.string(),
  recorded_on: z.string().date(),
  steps: z.array(
    z.object({
      tool: z.string(),
      input: z.record(z.string(), z.unknown()),
      /** The tool's JSON answer, shortened for display when long. */
      output_preview: z.string(),
    }),
  ),
  answer: z.string(),
});
export type McpRecording = z.infer<typeof McpRecordingSchema>;
