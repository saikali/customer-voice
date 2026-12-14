/** File locations for every layer. One place, so nothing hard-codes a path twice. */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const data = (...parts: string[]) => join(ROOT, "data", ...parts);

export const PATHS = {
  reference: {
    company: data("reference", "company.json"),
    productAreas: data("reference", "product_areas.json"),
    topics: data("reference", "topics.json"),
    accounts: data("reference", "accounts.json"),
    groundTruth: data("reference", "ground_truth.json"),
  },
  bronze: {
    supportTickets: data("bronze", "support_tickets.json"),
    salesCalls: data("bronze", "sales_calls.json"),
    internalDiscussions: data("bronze", "internal_discussions.json"),
  },
  silver: { conversations: data("silver", "conversations.json") },
  gold: {
    insights: data("gold", "insights.json"),
    extractionLog: data("gold", "extraction_log.json"),
    quality: data("gold", "quality.json"),
    qualityHistory: data("gold", "quality_history.json"),
    mcpRecordings: data("gold", "mcp_recordings.json"),
  },
  prompts: join(ROOT, "prompts"),
} as const;
