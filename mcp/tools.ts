/**
 * The MCP server's tools, as plain functions over the dataset. Kept separate
 * from the transport so they can be tested directly and reused by the script
 * that records example answers.
 *
 * Guardrails live here, in code, not in the assistant's good will:
 * - read-only: there is no tool that writes anything;
 * - noise and open tickets never appear (they have no insights);
 * - every list has a default size and a hard cap;
 * - dates are always conversation dates.
 */
import { z } from "zod";
import {
  areaSummary,
  asOfDate,
  CHANGE_RULES,
  coverage,
  findInsights,
  monthlyTrend,
  PRIORITY_RULES,
  topicPriorities,
  whatChanged,
} from "@/lib/analytics";
import type { Dataset } from "@/lib/data";
import { FLAGS, type Account, type Insight } from "@/lib/schemas";

export const LIMITS = {
  priorities: { default: 5, max: 10 },
  insights: { default: 10, max: 25 },
  accounts: { default: 10, max: 25 },
} as const;

/** Shown to the assistant when it connects: how to read the data, and which defaults apply. */
export const SERVER_INSTRUCTIONS = `This server gives read-only access to customer feedback for Outbound Studio, a fictional sales outreach tool. All data is synthetic.

How to read it:
- An insight is one piece of customer feedback, with the account it came from, a verbatim quote, a product area, 1 or 2 topics (the first is the primary topic), sentiment, severity and flags (bug, feature request, churn signal).
- Counts are distinct conversations, not insights. Rankings and trends use the primary topic only.
- Dates are when the conversation happened. Noise (auto-replies, empty chats) and open tickets are excluded.
- The priority score ranks topics inside one product area. It is a hypothesis, not a revenue estimate: say so when you use it.
- "uncategorized" holds feedback no topic fits yet. It is never ranked.
- Negative feedback is normal: people mostly get in touch when something is wrong. Compare over time, not with zero. Under 10 conversations, a topic is an anecdote, not a trend.

How to answer:
- Start with about_dataset if you need the period or coverage.
- For "which customers might leave", use accounts_at_risk: it names the accounts and separates current customers from those already gone.
- Use ids from list_areas_and_topics; don't guess them.
- Back claims with quotes from find_insights, and cite the conversation id so people can check.
- Quotes may be in French, Dutch, German or Spanish; each insight has an English summary.`;

const areaId = z.string().describe("Product area id, from list_areas_and_topics");
const topicId = z.string().describe("Topic id, from list_areas_and_topics");

/** The account fields an assistant needs to name a customer and judge the stakes. */
const presentAccount = (a: Account) => ({
  name: a.name,
  domain: a.domain,
  plan: a.plan,
  seats: a.seats,
  segment: a.segment,
  lifecycle_stage: a.lifecycle_stage,
  customer_since: a.customer_since,
});

export function createTools(d: Dataset) {
  const accounts = new Map(d.accounts.map((a) => [a.id, a]));

  /** Insight as the assistant sees it: everything needed to quote, cite and name the customer, nothing internal. */
  const present = (i: Insight) => {
    const account = i.account_id ? accounts.get(i.account_id) : undefined;
    return {
      conversation_id: i.conversation_id,
      date: i.occurred_at.slice(0, 10),
      source: i.source,
      account: account ? { name: account.name, plan: account.plan, lifecycle_stage: account.lifecycle_stage } : null,
      quote: i.quote,
      summary: i.summary,
      product_area: i.product_area,
      topics: i.topics,
      sentiment: i.sentiment,
      severity: i.severity,
      flags: FLAGS.filter((f) => i.flags[f]),
    };
  };

  const knownArea = (id: string | undefined) => !id || d.areas.some((a) => a.id === id);
  const knownTopic = (id: string | undefined) => !id || d.topics.some((t) => t.id === id);
  const unknown = (kind: string, id: string) => ({
    error: `Unknown ${kind} "${id}". Call list_areas_and_topics for valid ids.`,
  });

  return {
    about_dataset: {
      description: "What the data is, the period it covers, how much was processed, and the rules behind every number.",
      input: z.object({}),
      run: () => {
        const c = coverage(d);
        return {
          company: `${d.company.name}: ${d.company.subtitle}. ${d.company.one_liner}`,
          fictional: true,
          period: { from: d.conversations[0]?.started_at.slice(0, 10), to: asOfDate(d).toISOString().slice(0, 10) },
          coverage: c,
          quality_check_score: d.quality.scores.overall,
          rules: {
            counts: "distinct conversations",
            rankings_and_trends: "primary topic only",
            dates: "conversation date, never processing date",
            excluded: "noise and open tickets",
            priority_score: PRIORITY_RULES,
            what_changed: CHANGE_RULES,
          },
        };
      },
    },

    list_areas_and_topics: {
      description: "The product areas and topics, with ids and one-line descriptions. Use these ids in other tools.",
      input: z.object({}),
      run: () => ({
        product_areas: d.areas.map((a) => ({ ...a, ...areaSummary(d, a.id) })),
        topics: d.topics,
      }),
    },

    top_priorities: {
      description: `Topics ranked by priority score inside one product area, over the last ${PRIORITY_RULES.windowDays} days. Without an area, returns the top topics of every area. The score is a hypothesis: severity, sales-call origin and churn signals weigh more, and topics raised in many conversations rank higher.`,
      input: z.object({
        area_id: areaId.optional(),
        limit: z.number().int().min(1).max(LIMITS.priorities.max).default(LIMITS.priorities.default),
      }),
      run: ({ area_id, limit }: { area_id?: string; limit: number }) => {
        if (!knownArea(area_id)) return unknown("product area", area_id as string);
        const areas = area_id ? [area_id] : d.areas.map((a) => a.id);
        return {
          window_days: PRIORITY_RULES.windowDays,
          caveat: "Ranks topics inside one product area. Not comparable across areas, and not a revenue estimate.",
          areas: areas.map((id) => ({ area_id: id, topics: topicPriorities(d, id).slice(0, limit) })),
        };
      },
    },

    what_changed: {
      description:
        "Topics that are new, rising, falling or gone: the last three months against the three before, adjusted for overall volume. Includes a monthly trend for each.",
      input: z.object({}),
      run: () => ({
        rules: CHANGE_RULES,
        changes: whatChanged(d).map((c) => ({ ...c, monthly: monthlyTrend(d, c.topicId) })),
      }),
    },

    find_insights: {
      description: `Insights with their verbatim quotes, newest first. Filter by area, topic, flag, text or start date. Returns ${LIMITS.insights.default} by default, ${LIMITS.insights.max} at most, plus the total count.`,
      input: z.object({
        area_id: areaId.optional(),
        topic_id: topicId.optional(),
        any_topic: z.boolean().default(false).describe("Match secondary topics too, not just the primary one"),
        flag: z.enum(FLAGS).optional(),
        text: z.string().optional().describe("Words to look for in the quote or summary"),
        since: z.string().date().optional().describe("Only conversations on or after this date (YYYY-MM-DD)"),
        limit: z.number().int().min(1).max(LIMITS.insights.max).default(LIMITS.insights.default),
      }),
      run: (args: {
        area_id?: string;
        topic_id?: string;
        any_topic: boolean;
        flag?: (typeof FLAGS)[number];
        text?: string;
        since?: string;
        limit: number;
      }) => {
        if (!knownArea(args.area_id)) return unknown("product area", args.area_id as string);
        if (!knownTopic(args.topic_id)) return unknown("topic", args.topic_id as string);
        const all = findInsights(d, {
          areaId: args.area_id,
          topicId: args.topic_id,
          anyTopic: args.any_topic,
          flag: args.flag,
          text: args.text,
          since: args.since,
        });
        return {
          total: all.length,
          distinct_conversations: new Set(all.map((i) => i.conversation_id)).size,
          returned: Math.min(all.length, args.limit),
          insights: all.slice(0, args.limit).map(present),
        };
      },
    },

    accounts_at_risk: {
      description: `Accounts with churn signals (a customer said they might cancel, are cancelling or have left), most signals first. Each comes with plan, seats, lifecycle stage, the topics behind the signals and the latest quote. Current customers and accounts already gone are listed apart. ${LIMITS.accounts.default} per list by default, ${LIMITS.accounts.max} at most.`,
      input: z.object({
        since: z.string().date().optional().describe("Only signals on or after this date (YYYY-MM-DD)"),
        limit: z.number().int().min(1).max(LIMITS.accounts.max).default(LIMITS.accounts.default),
      }),
      run: ({ since, limit }: { since?: string; limit: number }) => {
        const signals = findInsights(d, { flag: "churn_signal", since });
        const byAccount = new Map<string, Insight[]>();
        let unlinked = 0;
        for (const i of signals) {
          if (!i.account_id || !accounts.has(i.account_id)) unlinked++;
          else byAccount.set(i.account_id, [...(byAccount.get(i.account_id) ?? []), i]);
        }
        const rows = [...byAccount].map(([id, list]) => {
          const account = accounts.get(id) as Account;
          const latest = list.reduce((x, y) => (y.occurred_at > x.occurred_at ? y : x));
          const topics = new Map<string, number>();
          for (const i of list) if (i.topics[0]) topics.set(i.topics[0], (topics.get(i.topics[0]) ?? 0) + 1);
          return {
            account: presentAccount(account),
            conversations_with_signal: new Set(list.map((i) => i.conversation_id)).size,
            last_signal: latest.occurred_at.slice(0, 10),
            topics: [...topics].sort((x, y) => y[1] - x[1]).map(([topic]) => topic),
            latest_quote: { conversation_id: latest.conversation_id, quote: latest.quote, summary: latest.summary },
          };
        });
        rows.sort(
          (x, y) =>
            y.conversations_with_signal - x.conversations_with_signal || y.last_signal.localeCompare(x.last_signal),
        );
        const gone = rows.filter((r) => r.account.lifecycle_stage === "churned");
        const current = rows.filter((r) => r.account.lifecycle_stage !== "churned");
        return {
          accounts_with_signal: rows.length,
          still_customers: { total: current.length, accounts: current.slice(0, limit) },
          already_gone: { total: gone.length, accounts: gone.slice(0, limit) },
          signals_without_account: unlinked,
        };
      },
    },

    get_conversation: {
      description: "One source conversation in full, with its insights. Use it to check a quote in context.",
      input: z.object({ conversation_id: z.string() }),
      run: ({ conversation_id }: { conversation_id: string }) => {
        const c = d.conversations.find((x) => x.id === conversation_id);
        if (!c) return { error: `No conversation "${conversation_id}".` };
        const account = d.accounts.find((a) => a.id === c.account_id);
        return {
          id: c.id,
          source: c.source,
          title: c.title,
          date: c.started_at.slice(0, 10),
          language: c.language,
          account: account ? presentAccount(account) : null,
          messages: c.messages.map((m) => ({ role: m.role, text: m.text })),
          insights: d.insights.filter((i) => i.conversation_id === c.id).map(present),
        };
      },
    },
  };
}

export type Tools = ReturnType<typeof createTools>;
