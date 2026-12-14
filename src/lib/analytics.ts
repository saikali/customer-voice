/**
 * Every number the app and the MCP server show comes from these functions,
 * so the dashboard and the AI assistant always agree.
 *
 * Shared rules:
 * - Dates are when the conversation happened, never when it was processed.
 * - Counts are distinct conversations, not insights: one chatty customer
 *   repeating a complaint counts once per conversation.
 * - Rankings use each insight's primary (first) topic only, so multi-topic
 *   insights don't inflate counts.
 */
import type { Dataset } from "./data";
import type { Flag, Insight } from "./schemas";

const DAY = 24 * 60 * 60 * 1000;

/** The analysis date: the latest conversation in the data. */
export function asOfDate(d: Dataset): Date {
  const latest = d.conversations.reduce((max, c) => (c.started_at > max ? c.started_at : max), "");
  return new Date(latest);
}

const primaryTopic = (i: Insight): string => i.topics[0] as string;
const distinctConversations = (insights: readonly Insight[]): number =>
  new Set(insights.map((i) => i.conversation_id)).size;

// ---------------------------------------------------------------------------
// Priority score
// ---------------------------------------------------------------------------

/** How much one insight weighs. Exported so the UI and README can show the exact rule. */
export const PRIORITY_RULES = {
  windowDays: 90,
  severity: { low: 1, medium: 2, high: 3 },
  /** Prospects rarely raise a problem on a sales call unless it blocks the deal. */
  salesCallMultiplier: 2,
  churnMultiplier: 3,
} as const;

export function insightWeight(i: Insight): number {
  return (
    PRIORITY_RULES.severity[i.severity] *
    (i.source === "sales_call" ? PRIORITY_RULES.salesCallMultiplier : 1) *
    (i.flags.churn_signal ? PRIORITY_RULES.churnMultiplier : 1)
  );
}

/**
 * score = sum of insight weights x ln(1 + distinct conversations).
 * The sum rewards volume and seriousness; the log adds breadth, so a topic raised
 * in many conversations beats the same weight piled into one.
 */
export function priorityScore(weights: readonly number[], conversations: number): number {
  return weights.reduce((sum, w) => sum + w, 0) * Math.log(1 + conversations);
}

export interface TopicPriority {
  topicId: string;
  areaId: string;
  score: number;
  conversations: number;
  insights: number;
  totalWeight: number;
  highSeverity: number;
  churnSignals: number;
  fromSalesCalls: number;
  bugs: number;
  featureRequests: number;
}

/**
 * Ranks topics inside one product area over the last 90 days.
 * See priorityScore for the formula.
 */
export function topicPriorities(d: Dataset, areaId: string): TopicPriority[] {
  const since = asOfDate(d).getTime() - PRIORITY_RULES.windowDays * DAY;
  const inArea = d.insights.filter((i) => i.product_area === areaId && Date.parse(i.occurred_at) >= since);
  const byTopic = Map.groupBy(inArea, primaryTopic);
  // "uncategorized" is a review queue for new topics, not something to fix, so it is never ranked.
  byTopic.delete("uncategorized");
  return [...byTopic.entries()]
    .map(([topicId, items]) => {
      const conversations = distinctConversations(items);
      const weights = items.map(insightWeight);
      return {
        topicId,
        areaId,
        score: Math.round(priorityScore(weights, conversations) * 10) / 10,
        conversations,
        insights: items.length,
        totalWeight: weights.reduce((sum, w) => sum + w, 0),
        highSeverity: items.filter((i) => i.severity === "high").length,
        churnSignals: items.filter((i) => i.flags.churn_signal).length,
        fromSalesCalls: items.filter((i) => i.source === "sales_call").length,
        bugs: items.filter((i) => i.flags.bug).length,
        featureRequests: items.filter((i) => i.flags.feature_request).length,
      };
    })
    .sort((a, b) => b.score - a.score || b.conversations - a.conversations || a.topicId.localeCompare(b.topicId));
}

// ---------------------------------------------------------------------------
// Trends and what changed
// ---------------------------------------------------------------------------

/** Month keys (YYYY-MM) covering the data. */
export function months(d: Dataset): string[] {
  const keys = new Set(d.conversations.map((c) => c.started_at.slice(0, 7)));
  return [...keys].sort();
}

/** Distinct conversations per month for a topic (primary topic only), optionally in one area. */
export function monthlyTrend(d: Dataset, topicId: string, areaId?: string): { month: string; conversations: number }[] {
  const items = d.insights.filter((i) => primaryTopic(i) === topicId && (!areaId || i.product_area === areaId));
  const byMonth = Map.groupBy(items, (i) => i.occurred_at.slice(0, 7));
  return months(d).map((month) => ({ month, conversations: distinctConversations(byMonth.get(month) ?? []) }));
}

export type Change = "new" | "rising" | "falling" | "gone";

export interface TopicChange {
  topicId: string;
  change: Change;
  /** Distinct conversations in the last three months. */
  recent: number;
  /** Distinct conversations in the three months before. */
  previous: number;
  /** What `previous` would be at today's overall volume, so a busier quarter doesn't look like a trend. */
  expected: number;
  firstSeen: string;
}

/** The windows "what changed" compares, and the thresholds it uses. */
export const CHANGE_RULES = {
  windowDays: 90, // the last three months against the three before
  newWithinDays: 120, // first seen in roughly the last four months
  minConversations: 4, // ignore topics too small to call a trend
  /** A change must be at least this many "standard deviations" from expected (Poisson approximation). */
  minDeviation: 2,
} as const;

/**
 * Classifies topics as new, rising, falling or gone, comparing the last three
 * months with the three before. The previous count is first scaled to the
 * recent window's overall volume; a change only counts when it is larger than
 * normal week-to-week noise would explain.
 */
export function whatChanged(d: Dataset): TopicChange[] {
  const asOf = asOfDate(d).getTime();
  const recentStart = asOf - CHANGE_RULES.windowDays * DAY;
  const previousStart = recentStart - CHANGE_RULES.windowDays * DAY;
  const inWindow = (iso: string, from: number, to: number) => Date.parse(iso) >= from && Date.parse(iso) < to;
  const volume = (from: number, to: number) => d.conversations.filter((c) => inWindow(c.started_at, from, to)).length;
  const scale = volume(recentStart, asOf + DAY) / Math.max(1, volume(previousStart, recentStart));

  const changes: TopicChange[] = [];
  for (const [topicId, items] of Map.groupBy(d.insights, primaryTopic)) {
    if (topicId === "uncategorized") continue;
    const recent = distinctConversations(items.filter((i) => inWindow(i.occurred_at, recentStart, asOf + DAY)));
    const previous = distinctConversations(items.filter((i) => inWindow(i.occurred_at, previousStart, recentStart)));
    const expected = previous * scale;
    const deviation = (recent - expected) / Math.sqrt(Math.max(expected, 1));
    const firstSeen = items.reduce(
      (min, i) => (i.occurred_at < min ? i.occurred_at : min),
      items[0]?.occurred_at ?? "",
    );
    const isNew = Date.parse(firstSeen) >= asOf - CHANGE_RULES.newWithinDays * DAY;

    let change: Change | null = null;
    if (isNew && recent + previous >= CHANGE_RULES.minConversations) change = "new";
    else if (recent === 0 && previous >= CHANGE_RULES.minConversations) change = "gone";
    else if (recent >= CHANGE_RULES.minConversations && deviation >= CHANGE_RULES.minDeviation) change = "rising";
    else if (previous >= CHANGE_RULES.minConversations && deviation <= -CHANGE_RULES.minDeviation) change = "falling";
    if (change) {
      changes.push({
        topicId,
        change,
        recent,
        previous,
        expected: Math.round(expected * 10) / 10,
        firstSeen: firstSeen.slice(0, 10),
      });
    }
  }
  const order: Record<Change, number> = { new: 0, rising: 1, falling: 2, gone: 3 };
  return changes.sort((a, b) => order[a.change] - order[b.change] || b.recent - a.recent);
}

// ---------------------------------------------------------------------------
// Lookups
// ---------------------------------------------------------------------------

export interface InsightFilter {
  areaId?: string;
  topicId?: string;
  /** Match any of the insight's topics, not just the primary one. */
  anyTopic?: boolean;
  flag?: Flag;
  text?: string;
  since?: string;
}

/** Insights matching a filter, newest first. */
export function findInsights(d: Dataset, f: InsightFilter): Insight[] {
  const text = f.text?.toLowerCase();
  return d.insights
    .filter((i) => !f.areaId || i.product_area === f.areaId)
    .filter((i) => !f.topicId || (f.anyTopic ? i.topics.includes(f.topicId) : primaryTopic(i) === f.topicId))
    .filter((i) => !f.flag || i.flags[f.flag])
    .filter((i) => !f.since || i.occurred_at >= f.since)
    .filter((i) => !text || i.quote.toLowerCase().includes(text) || i.summary.toLowerCase().includes(text))
    .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at) || a.id.localeCompare(b.id));
}

export function areaSummary(d: Dataset, areaId: string) {
  const items = d.insights.filter((i) => i.product_area === areaId);
  return {
    conversations: distinctConversations(items),
    insights: items.length,
    churnSignals: items.filter((i) => i.flags.churn_signal).length,
    bugs: items.filter((i) => i.flags.bug).length,
    featureRequests: items.filter((i) => i.flags.feature_request).length,
  };
}

/** Pipeline coverage: how many conversations reached each stage. */
export function coverage(d: Dataset) {
  const count = (status: string) => d.log.filter((r) => r.status === status).length;
  return {
    conversations: d.conversations.length,
    extracted: count("extracted"),
    noInsights: count("no_insights"),
    skippedNoise: count("skipped_noise"),
    skippedOpen: count("skipped_open"),
    failed: count("failed"),
    insights: d.insights.length,
    retried: d.log.filter((r) => r.retried).length,
    promptVersions: [...new Set(d.insights.map((i) => i.prompt_version))],
  };
}
