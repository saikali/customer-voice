/**
 * The numbers behind the interactive views (period, source and text filters).
 * Pure functions over a slim copy of the data, so they run in the browser on
 * the saved results: the site stays static and never calls an AI.
 *
 * Same rules as analytics.ts: dates are conversation dates, counts are
 * distinct conversations, rankings use the primary topic only.
 */
import type { Dataset } from "./data";
import { insightWeight, priorityScore } from "./analytics";
import type { Insight, Source } from "./schemas";

const DAY = 24 * 60 * 60 * 1000;

// ---------------------------------------------------------------------------
// Slim data for the browser
// ---------------------------------------------------------------------------

export interface ExploreInsight {
  id: string;
  conversationId: string;
  source: Source;
  account: string | null;
  /** Conversation date, ms since epoch. */
  at: number;
  quote: string;
  summary: string;
  area: string;
  topics: string[];
  sentiment: Insight["sentiment"];
  severity: Insight["severity"];
  bug: boolean;
  featureRequest: boolean;
  churn: boolean;
  /** Pre-computed priority weight of this one insight. */
  weight: number;
}

export interface ExploreData {
  /** End of the data (the latest conversation), ms. Periods count back from here. */
  asOf: number;
  /** Start of the data (the first conversation), ms. */
  start: number;
  areas: { id: string; name: string; description: string }[];
  topics: { id: string; name: string; description: string }[];
  insights: ExploreInsight[];
  totals: { conversations: number; insights: number; sources: number; accounts: number };
  promptVersion: string;
}

/** Server side: turns the dataset into what the browser needs, nothing more. */
export function toExploreData(d: Dataset): ExploreData {
  const accounts = new Map(d.accounts.map((a) => [a.id, a.name]));
  const times = d.conversations.map((c) => Date.parse(c.started_at));
  return {
    asOf: Math.max(...times),
    start: Math.min(...times),
    areas: d.areas,
    topics: d.topics,
    insights: d.insights.map((i) => ({
      id: i.id,
      conversationId: i.conversation_id,
      source: i.source,
      account: i.account_id ? (accounts.get(i.account_id) ?? null) : null,
      at: Date.parse(i.occurred_at),
      quote: i.quote,
      summary: i.summary,
      area: i.product_area,
      topics: i.topics,
      sentiment: i.sentiment,
      severity: i.severity,
      bug: i.flags.bug,
      featureRequest: i.flags.feature_request,
      churn: i.flags.churn_signal,
      weight: insightWeight(i),
    })),
    totals: {
      conversations: d.conversations.length,
      insights: d.insights.length,
      sources: new Set(d.conversations.map((c) => c.source)).size,
      accounts: d.accounts.length,
    },
    promptVersion: d.insights[0]?.prompt_version ?? "",
  };
}

// ---------------------------------------------------------------------------
// Periods
// ---------------------------------------------------------------------------

export const PERIODS = [
  { id: "7d", label: "7d", days: 7 },
  { id: "14d", label: "14d", days: 14 },
  { id: "30d", label: "30d", days: 30 },
  { id: "90d", label: "90d", days: 90 },
  { id: "all", label: "All", days: null },
] as const;
export type PeriodId = (typeof PERIODS)[number]["id"] | "custom";

/** A time range in ms, start inclusive, end exclusive. */
export interface Range {
  from: number;
  to: number;
}

export interface Period {
  current: Range;
  /** The same length just before, for "vs prior". Null for "All". */
  prior: Range | null;
  label: string;
}

const endOfDay = (t: number) => Math.floor(t / DAY) * DAY + DAY;

export function periodFor(data: ExploreData, id: PeriodId, custom?: Range): Period {
  if (id === "custom" && custom) {
    const length = custom.to - custom.from;
    return {
      current: custom,
      prior: { from: custom.from - length, to: custom.from },
      label: `${formatDay(custom.from)} to ${formatDay(custom.to - DAY)}`,
    };
  }
  const preset = PERIODS.find((p) => p.id === id) ?? PERIODS[2];
  const to = endOfDay(data.asOf);
  if (preset.days === null) return { current: { from: 0, to }, prior: null, label: "all time" };
  const from = to - preset.days * DAY;
  return {
    current: { from, to },
    prior: { from: from - preset.days * DAY, to: from },
    label: `last ${preset.days} days`,
  };
}

export const inRange = (t: number, r: Range) => t >= r.from && t < r.to;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const formatDay = (t: number) => {
  const d = new Date(t);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};
export const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10);

// ---------------------------------------------------------------------------
// Filters
// ---------------------------------------------------------------------------

/** The sources a view is limited to. Empty means every source. */
export type SourceFilter = readonly Source[];

export interface Filter {
  areaId?: string;
  /** Sources to keep. Empty or missing means every source. */
  sources?: SourceFilter;
  range?: Range;
}

export function filterInsights(insights: readonly ExploreInsight[], f: Filter): ExploreInsight[] {
  return insights.filter(
    (i) =>
      (!f.areaId || i.area === f.areaId) &&
      (!f.sources || f.sources.length === 0 || f.sources.includes(i.source)) &&
      (!f.range || inRange(i.at, f.range)),
  );
}

const conversations = (items: readonly ExploreInsight[]) => new Set(items.map((i) => i.conversationId)).size;
const primary = (i: ExploreInsight) => i.topics[0] as string;

// ---------------------------------------------------------------------------
// The ranked topic table
// ---------------------------------------------------------------------------

export interface TopicRow {
  topicId: string;
  /** Priority score, scaled so the top topic in the view is 100. */
  score: number;
  /** The unscaled score, from priorityScore. */
  rawScore: number;
  conversations: number;
  insights: number;
  negativeShare: number;
  churnShare: number;
  /** Conversations in the prior period of the same length, or null for "All". */
  previous: number | null;
  /** Other areas where this topic is the primary topic in the same period. */
  alsoIn: string[];
  /** No conversation about this topic in this area before the period. */
  isNew: boolean;
}

/** Feedback no topic fits. Kept visible, but never ranked or called a trend: it is a review queue for new topics. */
export const UNCATEGORIZED = "uncategorized";

export function topicTable(data: ExploreData, areaId: string, period: Period, sources: SourceFilter): TopicRow[] {
  const current = filterInsights(data.insights, { areaId, sources, range: period.current });
  const prior = period.prior ? filterInsights(data.insights, { areaId, sources, range: period.prior }) : null;
  const before = filterInsights(data.insights, { areaId, sources, range: { from: 0, to: period.current.from } });
  const elsewhere = filterInsights(data.insights, { sources, range: period.current }).filter((i) => i.area !== areaId);

  const rows = [...Map.groupBy(current, primary)].map(([topicId, items]): TopicRow => {
    const conv = conversations(items);
    return {
      topicId,
      score: 0,
      rawScore: priorityScore(
        items.map((i) => i.weight),
        conv,
      ),
      conversations: conv,
      insights: items.length,
      negativeShare: items.filter((i) => i.sentiment === "negative").length / items.length,
      churnShare: items.filter((i) => i.churn).length / items.length,
      previous: prior ? conversations(prior.filter((i) => primary(i) === topicId)) : null,
      alsoIn: [...new Set(elsewhere.filter((i) => primary(i) === topicId).map((i) => i.area))],
      isNew: period.prior !== null && !before.some((i) => primary(i) === topicId),
    };
  });
  const top = Math.max(0, ...rows.filter((r) => r.topicId !== UNCATEGORIZED).map((r) => r.rawScore));
  for (const r of rows) r.score = top > 0 ? Math.min(100, Math.round((r.rawScore / top) * 100)) : 0;
  const last = (r: TopicRow) => (r.topicId === UNCATEGORIZED ? 1 : 0);
  return rows.sort((a, b) => last(a) - last(b) || b.rawScore - a.rawScore || b.conversations - a.conversations);
}

// ---------------------------------------------------------------------------
// Worsening, improving, new, resolved
// ---------------------------------------------------------------------------

export interface Movement {
  topicId: string;
  current: number;
  previous: number;
}

export interface Movements {
  worsening: Movement[];
  improving: Movement[];
  new: Movement[];
  resolved: Movement[];
}

/** The smallest number of conversations that counts as a movement, so one ticket doesn't make a trend. */
export const MIN_MOVEMENT = 2;

export function movements(data: ExploreData, areaId: string, period: Period, sources: SourceFilter): Movements {
  const empty: Movements = { worsening: [], improving: [], new: [], resolved: [] };
  if (!period.prior) return empty;
  const count = (range: Range) => {
    const items = filterInsights(data.insights, { areaId, sources, range });
    return new Map([...Map.groupBy(items, primary)].map(([t, xs]) => [t, conversations(xs)]));
  };
  const now = count(period.current);
  const before = count(period.prior);
  const earlier = count({ from: 0, to: period.current.from });
  const topics = new Set([...now.keys(), ...before.keys()]);
  const result = empty;
  topics.delete(UNCATEGORIZED);
  for (const topicId of topics) {
    const current = now.get(topicId) ?? 0;
    const previous = before.get(topicId) ?? 0;
    const m = { topicId, current, previous };
    if (current > 0 && !earlier.has(topicId)) result.new.push(m);
    else if (current === 0 && previous >= MIN_MOVEMENT) result.resolved.push(m);
    else if (current > previous && current >= MIN_MOVEMENT) result.worsening.push(m);
    else if (current < previous && previous >= MIN_MOVEMENT) result.improving.push(m);
  }
  const change = (m: Movement) => Math.abs(m.current - m.previous);
  result.worsening.sort((a, b) => change(b) - change(a));
  result.improving.sort((a, b) => change(b) - change(a));
  result.new.sort((a, b) => b.current - a.current);
  result.resolved.sort((a, b) => b.previous - a.previous);
  return result;
}

/** "+33%" style change, or null when there is nothing to compare with. */
export function percentChange(current: number, previous: number | null): number | null {
  if (previous === null || previous === 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

// ---------------------------------------------------------------------------
// Trend for one topic
// ---------------------------------------------------------------------------

export interface TrendPoint {
  /** Bucket start, ms. */
  at: number;
  conversations: number;
}

/** Daily buckets for a month or less, weekly beyond, so sparse data stays readable. */
export function topicTrend(
  data: ExploreData,
  topicId: string,
  areaId: string | undefined,
  range: Range,
): { points: TrendPoint[]; bucketDays: number } {
  const from = Math.max(range.from, Math.floor(data.start / DAY) * DAY);
  const days = Math.round((range.to - from) / DAY);
  const bucketDays = days <= 31 ? 1 : 7;
  const items = filterInsights(data.insights, { areaId, range: { from, to: range.to } }).filter(
    (i) => primary(i) === topicId,
  );
  const points: TrendPoint[] = [];
  for (let t = from; t < range.to; t += bucketDays * DAY) {
    const end = Math.min(t + bucketDays * DAY, range.to);
    points.push({ at: t, conversations: conversations(items.filter((i) => i.at >= t && i.at < end)) });
  }
  return { points, bucketDays };
}

// ---------------------------------------------------------------------------
// CX health: negative share and coverage per quarter
// ---------------------------------------------------------------------------

export interface Quarter {
  id: string;
  label: string;
  range: Range;
}

/** Calendar quarters that hold data, newest first. "to date" when the data ends inside it. */
export function quarters(data: ExploreData): Quarter[] {
  const result: Quarter[] = [];
  const first = new Date(data.start);
  let y = first.getUTCFullYear();
  let q = Math.floor(first.getUTCMonth() / 3);
  while (Date.UTC(y, q * 3, 1) <= data.asOf) {
    const from = Date.UTC(y, q * 3, 1);
    const to = Date.UTC(y, q * 3 + 3, 1);
    // "Partial" only while the quarter is still running.
    const partial = to > endOfDay(data.asOf);
    result.push({ id: `${y}-Q${q + 1}`, label: `Q${q + 1} ${y}${partial ? " (partial)" : ""}`, range: { from, to } });
    q = (q + 1) % 4;
    if (q === 0) y++;
  }
  return result.reverse();
}

/** Sentiment counts customers only: team chat is colleagues talking, so it is left out. */
export const CUSTOMER_SOURCES: SourceFilter = ["sales_call", "support_ticket"];
/** The CX health targets for one quarter. Sentiment: at most this share negative. Coverage: at least this share of accounts. */
export interface KpiTargets {
  sentiment: number;
  coverage: number;
}

/**
 * Targets tighten as the programme matures: lenient while it starts up, stricter once it runs.
 * A quarter with no entry keeps the targets of the last quarter before it.
 */
export const KPI_TARGETS: Readonly<Record<string, KpiTargets>> = {
  "2026-Q2": { sentiment: 0.8, coverage: 0.5 },
  "2026-Q3": { sentiment: 0.75, coverage: 0.5 },
  "2026-Q4": { sentiment: 0.7, coverage: 0.75 },
};

export function targetsFor(quarterId: string): KpiTargets {
  const ids = Object.keys(KPI_TARGETS).sort();
  // Ids like "2026-Q3" sort in time order as plain strings.
  const id = ids.filter((k) => k <= quarterId).at(-1) ?? ids[0];
  return KPI_TARGETS[id as string] as KpiTargets;
}

/** Under this many insights, an area's sentiment is a trend to watch, not a number to act on. */
export const TREND_ONLY_BELOW = 30;

/**
 * The range a quarter's KPIs use: the quarter itself once it is over, the last
 * 90 days while it is still running, so an early-quarter reading isn't based on a few weeks.
 */
export function kpiRange(data: ExploreData, quarter: Quarter): { range: Range; trailing: boolean } {
  const end = endOfDay(data.asOf);
  if (quarter.range.to <= end) return { range: quarter.range, trailing: false };
  return { range: { from: end - 90 * DAY, to: end }, trailing: true };
}

export const negativeShare = (items: readonly ExploreInsight[]) =>
  items.length ? items.filter((i) => i.sentiment === "negative").length / items.length : 0;

/** Negative share over the 90 days ending on each day of a range, one point per day. */
export function rollingNegativeShare(data: ExploreData, range: Range): { at: number; share: number }[] {
  const points: { at: number; share: number }[] = [];
  const end = Math.min(range.to, endOfDay(data.asOf));
  for (let t = range.from + DAY; t <= end; t += DAY) {
    points.push({
      at: t - DAY,
      share: negativeShare(
        filterInsights(data.insights, { sources: CUSTOMER_SOURCES, range: { from: t - 90 * DAY, to: t } }),
      ),
    });
  }
  return points;
}

/** Share of accounts we heard from at least once in the range. */
export function accountCoverage(data: ExploreData, range: Range): { accounts: number; share: number } {
  const accounts = new Set(
    filterInsights(data.insights, { range })
      .map((i) => i.account)
      .filter(Boolean),
  ).size;
  return { accounts, share: data.totals.accounts ? accounts / data.totals.accounts : 0 };
}

/** Coverage over the 90 days ending on each day of a range, one point per day. */
export function rollingCoverage(data: ExploreData, range: Range): { at: number; share: number }[] {
  const points: { at: number; share: number }[] = [];
  const end = Math.min(range.to, endOfDay(data.asOf));
  for (let t = range.from + DAY; t <= end; t += DAY) {
    points.push({ at: t - DAY, share: accountCoverage(data, { from: t - 90 * DAY, to: t }).share });
  }
  return points;
}
