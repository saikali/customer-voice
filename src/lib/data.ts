/**
 * Loads the saved pipeline outputs. Used at build time by the app and at
 * runtime by the MCP server, so both read the exact same files.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import {
  AccountSchema,
  ConversationSchema,
  ExtractionRecordSchema,
  InsightSchema,
  McpRecordingSchema,
  type McpRecording,
  ProductAreaSchema,
  QualityHistorySchema,
  QualityReportSchema,
  TopicSchema,
} from "./schemas";

const DATA_DIR = process.env.CX_DATA_DIR ?? join(process.cwd(), "data");

const load = <T extends z.ZodTypeAny>(path: string, schema: T): z.infer<T> =>
  schema.parse(JSON.parse(readFileSync(join(DATA_DIR, path), "utf8")));

export const CompanySchema = z.object({ name: z.string(), subtitle: z.string(), one_liner: z.string() });

export interface Dataset {
  company: z.infer<typeof CompanySchema>;
  areas: z.infer<typeof ProductAreaSchema>[];
  topics: z.infer<typeof TopicSchema>[];
  accounts: z.infer<typeof AccountSchema>[];
  conversations: z.infer<typeof ConversationSchema>[];
  insights: z.infer<typeof InsightSchema>[];
  log: z.infer<typeof ExtractionRecordSchema>[];
  quality: z.infer<typeof QualityReportSchema>;
  /** Every prompt version scored so far, oldest first. */
  qualityHistory: z.infer<typeof QualityHistorySchema>;
}

let cached: Dataset | null = null;

export function loadDataset(): Dataset {
  cached ??= {
    company: load("reference/company.json", CompanySchema),
    areas: load("reference/product_areas.json", z.array(ProductAreaSchema)),
    topics: load("reference/topics.json", z.array(TopicSchema)),
    accounts: load("reference/accounts.json", z.array(AccountSchema)),
    conversations: load("silver/conversations.json", z.array(ConversationSchema)),
    insights: load("gold/insights.json", z.array(InsightSchema)),
    log: load("gold/extraction_log.json", z.array(ExtractionRecordSchema)),
    quality: load("gold/quality.json", QualityReportSchema),
    qualityHistory: load("gold/quality_history.json", QualityHistorySchema),
  };
  return cached;
}

/**
 * The recorded "ask your AI assistant" examples. Loaded separately from the
 * dataset because they are produced last, by running Claude against the MCP
 * server, which itself reads the dataset.
 */
export function loadRecordings(): McpRecording[] {
  return load("gold/mcp_recordings.json", z.array(McpRecordingSchema));
}
