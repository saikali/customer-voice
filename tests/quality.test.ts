import { describe, expect, it } from "vitest";
import type { Insight } from "@/lib/schemas";
import { matchInsights, quoteOverlap, scoreQuality } from "../pipeline/quality";

const extracted = (quote: string, overrides: Partial<Insight> = {}): Insight => ({
  id: `c1#${quote.length}`,
  conversation_id: "c1",
  source: "support_ticket",
  account_id: null,
  occurred_at: "2026-09-01T10:00:00.000Z",
  quote,
  summary: "",
  product_area: "billing-account",
  topics: ["unexpected-invoice"],
  sentiment: "negative",
  severity: "medium",
  flags: { bug: false, feature_request: false, churn_signal: false },
  prompt_version: "test",
  model: "test",
  ...overrides,
});

const expected = (quote: string) => ({
  quote,
  product_area: "billing-account",
  topics: ["unexpected-invoice"],
  sentiment: "negative",
  severity: "medium",
  flags: [] as string[],
});

describe("quote matching", () => {
  it("matches a shorter or longer span of the same quote", () => {
    expect(quoteOverlap("the invoice doubled this month", "Also the invoice doubled this month, why?")).toBe(1);
    expect(quoteOverlap("the invoice doubled", "my emails go to spam")).toBe(0);
  });

  it("pairs each expected insight at most once, best overlap first", () => {
    const result = matchInsights(
      [expected("the invoice doubled this month")],
      [extracted("invoice doubled"), extracted("the invoice doubled this month")],
    );
    expect(result.pairs).toHaveLength(1);
    expect(result.pairs[0]?.extracted.quote).toBe("the invoice doubled this month");
    expect(result.extra).toHaveLength(1);
  });
});

describe("quality score", () => {
  const groundTruth = [
    {
      source: "support_ticket" as const,
      source_id: "1",
      is_noise: false,
      expected_insights: [expected("the invoice doubled"), expected("I want to cancel")],
    },
    { source: "support_ticket" as const, source_id: "2", is_noise: true, expected_insights: [] },
  ];
  const idFor = (_: string, sourceId: string) => (sourceId === "1" ? "c1" : "c2");

  it("scores recall, precision and fields on matched pairs only", () => {
    const report = scoreQuality(groundTruth, [extracted("the invoice doubled", { severity: "high" })], idFor);
    expect(report.scores.recall).toBe(0.5);
    expect(report.scores.precision).toBe(1);
    expect(report.scores.severity).toBe(0);
    expect(report.scores.product_area).toBe(1);
    expect(report.scores.noise).toBe(1);
    expect(report.misses.map((m) => m.kind)).toEqual(["missed"]);
  });

  it("counts insights on a noise conversation as a miss", () => {
    const report = scoreQuality(groundTruth, [extracted("auto reply", { conversation_id: "c2" })], idFor);
    expect(report.scores.noise).toBe(0);
  });
});
