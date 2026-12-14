/**
 * The quality check: compares the extracted insights with the hand-labelled
 * ground truth (25 conversations) and writes a score. Run with `npm run quality`.
 *
 * Matching: an extracted insight matches an expected one when their quotes
 * overlap enough (the model may pick a slightly shorter or longer span).
 * Each matched pair is then scored field by field.
 */
import { existsSync } from "node:fs";
import { z } from "zod";
import {
  ConversationSchema,
  InsightSchema,
  QualityHistorySchema,
  QualityReportSchema,
  type Insight,
  type QualityReport,
} from "@/lib/schemas";
import { readJson, writeJson } from "./io";
import { PATHS } from "./paths";

export const GroundTruthSchema = z.array(
  z.object({
    source: z.enum(["support_ticket", "sales_call", "internal_discussion"]),
    source_id: z.string(),
    is_noise: z.boolean(),
    expected_insights: z.array(
      z.object({
        quote: z.string(),
        product_area: z.string(),
        topics: z.array(z.string()),
        sentiment: z.string(),
        severity: z.string(),
        flags: z.array(z.string()),
      }),
    ),
  }),
);
type Expected = z.infer<typeof GroundTruthSchema>[number]["expected_insights"][number];

/** Below this share of shared words, two quotes are about different things. */
const MATCH_THRESHOLD = 0.5;

const words = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? [];

/** Share of the shorter quote's words that also appear in the other quote. */
export function quoteOverlap(a: string, b: string): number {
  const wa = words(a);
  const wb = new Set(words(b));
  if (wa.length === 0 || wb.size === 0) return 0;
  const shared = wa.filter((w) => wb.has(w)).length;
  return shared / Math.min(wa.length, wb.size);
}

/** 1 when both quotes have the same number of words, closer to 0 the more they differ. */
const lengthFit = (a: string, b: string): number => {
  const [la, lb] = [words(a).length, words(b).length];
  return Math.min(la, lb) / Math.max(la, lb, 1);
};

/** Pairs expected and extracted insights, best overlap first, each used at most once. */
export function matchInsights(expected: readonly Expected[], extracted: readonly Insight[]) {
  const candidates = expected
    .flatMap((e, i) =>
      extracted.map((x, j) => ({ i, j, score: quoteOverlap(e.quote, x.quote), fit: lengthFit(e.quote, x.quote) })),
    )
    .filter((c) => c.score >= MATCH_THRESHOLD)
    // On equal overlap, prefer the quote closest in length, so a fragment doesn't beat the full sentence.
    .sort((a, b) => b.score - a.score || b.fit - a.fit);
  const usedE = new Set<number>();
  const usedX = new Set<number>();
  const pairs: { expected: Expected; extracted: Insight }[] = [];
  for (const c of candidates) {
    if (usedE.has(c.i) || usedX.has(c.j)) continue;
    usedE.add(c.i);
    usedX.add(c.j);
    pairs.push({ expected: expected[c.i] as Expected, extracted: extracted[c.j] as Insight });
  }
  return {
    pairs,
    missed: expected.filter((_, i) => !usedE.has(i)),
    extra: extracted.filter((_, j) => !usedX.has(j)),
  };
}

const share = (hits: number, total: number): number => (total === 0 ? 1 : Math.round((hits / total) * 1000) / 1000);

export function scoreQuality(
  groundTruth: z.infer<typeof GroundTruthSchema>,
  insights: readonly Insight[],
  conversationIdFor: (source: string, sourceId: string) => string,
): QualityReport {
  const misses: QualityReport["misses"] = [];
  let expectedCount = 0;
  let extractedCount = 0;
  const pairs: { expected: Expected; extracted: Insight }[] = [];
  let noiseTotal = 0;
  let noiseRight = 0;

  for (const entry of groundTruth) {
    const id = conversationIdFor(entry.source, entry.source_id);
    const found = insights.filter((i) => i.conversation_id === id);
    if (entry.is_noise) {
      noiseTotal++;
      if (found.length === 0) noiseRight++;
      else
        misses.push({ conversation_id: id, kind: "extra", detail: `noise, but ${found.length} insight(s) extracted` });
      continue;
    }
    expectedCount += entry.expected_insights.length;
    extractedCount += found.length;
    const result = matchInsights(entry.expected_insights, found);
    pairs.push(...result.pairs);
    for (const m of result.missed) misses.push({ conversation_id: id, kind: "missed", detail: `"${m.quote}"` });
    for (const x of result.extra) misses.push({ conversation_id: id, kind: "extra", detail: `"${x.quote}"` });
    for (const p of result.pairs) {
      const diffs: string[] = [];
      if (p.expected.product_area !== p.extracted.product_area)
        diffs.push(`area ${p.extracted.product_area} (expected ${p.expected.product_area})`);
      if (p.expected.topics[0] !== p.extracted.topics[0])
        diffs.push(`topic ${p.extracted.topics[0]} (expected ${p.expected.topics[0]})`);
      if (diffs.length > 0)
        misses.push({ conversation_id: id, kind: "mismatch", detail: `"${p.extracted.quote}": ${diffs.join(", ")}` });
    }
  }

  const fieldScore = (same: (p: (typeof pairs)[number]) => boolean) => share(pairs.filter(same).length, pairs.length);
  const flagsMatch = (p: (typeof pairs)[number]) =>
    (["bug", "feature_request", "churn_signal"] as const).every(
      (f) => p.extracted.flags[f] === p.expected.flags.includes(f),
    );
  const scores = {
    recall: share(pairs.length, expectedCount),
    precision: share(pairs.length, extractedCount),
    product_area: fieldScore((p) => p.expected.product_area === p.extracted.product_area),
    primary_topic: fieldScore((p) => p.expected.topics[0] === p.extracted.topics[0]),
    sentiment: fieldScore((p) => p.expected.sentiment === p.extracted.sentiment),
    severity: fieldScore((p) => p.expected.severity === p.extracted.severity),
    flags: fieldScore(flagsMatch),
    noise: share(noiseRight, noiseTotal),
  };
  const values = Object.values(scores);
  const overall = Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 1000) / 1000;
  const first = insights[0];

  return QualityReportSchema.parse({
    prompt_version: first?.prompt_version ?? "none",
    model: first?.model ?? "none",
    conversations: groundTruth.length,
    expected_insights: expectedCount,
    extracted_insights: extractedCount,
    matched: pairs.length,
    scores: { overall, ...scores },
    misses,
  });
}

function main(): void {
  const groundTruth = readJson(PATHS.reference.groundTruth, GroundTruthSchema);
  const insights = readJson(PATHS.gold.insights, z.array(InsightSchema));
  const conversations = readJson(PATHS.silver.conversations, z.array(ConversationSchema));
  const idBySource = new Map(conversations.map((c) => [`${c.source}:${c.source_id}`, c.id]));
  const conversationIdFor = (source: string, sourceId: string) => {
    const id = idBySource.get(`${source}:${sourceId}`);
    if (!id) throw new Error(`Ground truth names an unknown conversation: ${source} ${sourceId}`);
    return id;
  };

  const report = scoreQuality(groundTruth, insights, conversationIdFor);
  writeJson(PATHS.gold.quality, report);
  const pct = (n: number) => `${Math.round(n * 100)}%`;
  console.log(`Quality on ${report.conversations} hand-labelled conversations (${report.prompt_version}):`);
  for (const [name, value] of Object.entries(report.scores)) console.log(`  ${name.padEnd(14)} ${pct(value)}`);

  // Keep one line per prompt version, and check the gate: a new version must score at least as well.
  const history = existsSync(PATHS.gold.qualityHistory)
    ? readJson(PATHS.gold.qualityHistory, QualityHistorySchema)
    : [];
  const others = history.filter((h) => h.prompt_version !== report.prompt_version);
  const best = others.reduce<(typeof others)[number] | undefined>(
    (top, h) => (!top || h.scores.overall > top.scores.overall ? h : top),
    undefined,
  );
  const { prompt_version, model, scores, matched, expected_insights } = report;
  const entry = {
    prompt_version,
    model,
    scores,
    matched,
    expected_insights,
    scored_on: new Date().toISOString().slice(0, 10),
  };
  writeJson(
    PATHS.gold.qualityHistory,
    [...others, entry].sort((a, b) => a.prompt_version.localeCompare(b.prompt_version)),
  );
  if (best) {
    const passes = scores.overall >= best.scores.overall;
    console.log(
      `\nGate: ${pct(scores.overall)} against ${pct(best.scores.overall)} for ${best.prompt_version}. ` +
        (passes ? "Passes: this version can replace it." : "Fails: keep the previous version's insights."),
    );
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main();
