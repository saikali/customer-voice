import { describe, expect, it } from "vitest";
import { findInsights, insightWeight, PRIORITY_RULES, topicPriorities, whatChanged } from "@/lib/analytics";
import { loadDataset } from "@/lib/data";
import type { Insight } from "@/lib/schemas";

const d = loadDataset();

describe("priority score", () => {
  it("weighs severity, sales calls and churn signals as documented", () => {
    const base = d.insights[0] as Insight;
    const low = { ...base, severity: "low" as const, source: "support_ticket" as const };
    const flags = { ...base.flags, churn_signal: false };
    expect(insightWeight({ ...low, flags })).toBe(PRIORITY_RULES.severity.low);
    expect(insightWeight({ ...low, flags, source: "sales_call" })).toBe(
      PRIORITY_RULES.severity.low * PRIORITY_RULES.salesCallMultiplier,
    );
    expect(insightWeight({ ...low, flags: { ...flags, churn_signal: true } })).toBe(
      PRIORITY_RULES.severity.low * PRIORITY_RULES.churnMultiplier,
    );
  });

  it("ranks topics inside an area, highest score first, counting conversations once", () => {
    for (const area of d.areas) {
      const rows = topicPriorities(d, area.id);
      rows.slice(1).forEach((row, i) => expect(row.score).toBeLessThanOrEqual((rows[i] as { score: number }).score));
      for (const row of rows) expect(row.conversations).toBeLessThanOrEqual(row.insights);
    }
  });
});

describe("what changed", () => {
  it("only reports topics with enough conversations", () => {
    for (const c of whatChanged(d)) expect(c.recent + c.previous).toBeGreaterThanOrEqual(4);
  });
});

describe("find insights", () => {
  it("filters by primary topic unless asked for any topic", () => {
    const primary = findInsights(d, { topicId: "emails-in-spam" });
    const any = findInsights(d, { topicId: "emails-in-spam", anyTopic: true });
    expect(primary.every((i) => i.topics[0] === "emails-in-spam")).toBe(true);
    expect(any.length).toBeGreaterThanOrEqual(primary.length);
  });

  it("returns newest first", () => {
    const dates = findInsights(d, {}).map((i) => i.occurred_at);
    expect(dates).toEqual([...dates].sort().reverse());
  });
});
