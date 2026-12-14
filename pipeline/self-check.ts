/**
 * The extraction's self-check: fixed rules every insight must pass. Runs in
 * code, after the model answers. If a rule is broken, the model gets one more
 * try with the list of problems; insights that still break a rule are dropped.
 *
 * Rules that need judgment (is this really a churn signal?) stay in the prompt.
 * Rules that can be checked mechanically live here, where they can't be ignored.
 */
import { z } from "zod";
import { FLAGS, SENTIMENTS, SEVERITIES, type Conversation } from "@/lib/schemas";

/** What the model must return. Kept simple so it works as a structured-output schema. */
export const ExtractionOutputSchema = z.object({
  is_noise: z.boolean(),
  noise_reason: z.string().nullable(),
  insights: z.array(
    z.object({
      quote: z.string(),
      summary: z.string(),
      product_area: z.string(),
      topics: z.array(z.string()),
      sentiment: z.enum(SENTIMENTS),
      severity: z.enum(SEVERITIES),
      flags: z.object(
        Object.fromEntries(FLAGS.map((f) => [f, z.boolean()])) as Record<(typeof FLAGS)[number], z.ZodBoolean>,
      ),
    }),
  ),
});
export type ExtractionOutput = z.infer<typeof ExtractionOutputSchema>;
export type ExtractedInsight = ExtractionOutput["insights"][number];

export interface CheckResult {
  valid: ExtractedInsight[];
  violations: string[];
}

/** Collapses whitespace so a quote that differs only in line breaks still counts as verbatim. */
const squash = (text: string): string => text.replace(/\s+/g, " ").trim();

export function selfCheck(
  output: ExtractionOutput,
  conversation: Conversation,
  areaIds: ReadonlySet<string>,
  topicIds: ReadonlySet<string>,
): CheckResult {
  const violations: string[] = [];
  const valid: ExtractedInsight[] = [];
  const voice = conversation.messages.filter((m) => m.role !== "staff").map((m) => squash(m.text));
  const staff = conversation.messages.filter((m) => m.role === "staff").map((m) => squash(m.text));
  const seenQuotes = new Set<string>();

  if (output.is_noise && output.insights.length > 0) {
    violations.push("Marked as noise but returned insights. Noise must have no insights.");
  }

  output.insights.forEach((insight, i) => {
    const problems: string[] = [];
    const quote = squash(insight.quote);
    if (quote.length === 0) problems.push("quote is empty");
    else if (!voice.some((text) => text.includes(quote))) {
      problems.push(
        staff.some((text) => text.includes(quote))
          ? "quote comes from our staff, not the customer"
          : "quote is not verbatim text from a customer or colleague message",
      );
    }
    if (seenQuotes.has(quote)) problems.push("same quote used twice");
    seenQuotes.add(quote);
    if (!areaIds.has(insight.product_area)) problems.push(`unknown product area "${insight.product_area}"`);
    if (insight.topics.length < 1 || insight.topics.length > 2) problems.push("needs 1 or 2 topics");
    if (new Set(insight.topics).size !== insight.topics.length) problems.push("repeats a topic");
    for (const t of insight.topics) if (!topicIds.has(t)) problems.push(`unknown topic "${t}"`);
    if (insight.flags.churn_signal && insight.severity !== "high")
      problems.push("a churn signal must be high severity");
    if (insight.flags.bug && insight.sentiment === "positive") problems.push("praise can't be a bug");
    if (insight.topics.includes("uncategorized") && insight.topics.length > 1) {
      problems.push("uncategorized must be the only topic");
    }
    if (problems.length > 0)
      violations.push(`Insight ${i + 1} ("${insight.quote.slice(0, 60)}"): ${problems.join("; ")}`);
    else valid.push(insight);
  });

  return { valid, violations };
}
