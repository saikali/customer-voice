import { describe, expect, it } from "vitest";
import type { Conversation } from "@/lib/schemas";
import { selfCheck, type ExtractedInsight } from "../pipeline/self-check";

const conversation: Conversation = {
  id: "tk_test",
  source: "support_ticket",
  source_id: "1",
  account_id: null,
  language: "en",
  started_at: "2026-09-01T10:00:00.000Z",
  status: "closed",
  title: "Test",
  messages: [
    { role: "customer", author: "Ana", text: "Our emails go to spam since Monday.\nAlso the invoice doubled." },
    { role: "staff", author: "Support", text: "Sorry about that, we are looking into it." },
  ],
  noise: { is_noise: false, reason: null },
  content_hash: "x",
};
const areas = new Set(["outbound-channels", "billing-account"]);
const topics = new Set(["emails-in-spam", "unexpected-invoice", "uncategorized"]);

const insight = (overrides: Partial<ExtractedInsight>): ExtractedInsight => ({
  quote: "Our emails go to spam since Monday.",
  summary: "Emails go to spam.",
  product_area: "outbound-channels",
  topics: ["emails-in-spam"],
  sentiment: "negative",
  severity: "high",
  flags: { bug: false, feature_request: false, churn_signal: false },
  ...overrides,
});

const check = (insights: ExtractedInsight[], is_noise = false) =>
  selfCheck({ is_noise, noise_reason: null, insights }, conversation, areas, topics);

describe("self-check", () => {
  it("accepts a verbatim customer quote with known labels", () => {
    expect(check([insight({})]).violations).toEqual([]);
  });

  it("ignores whitespace differences in quotes", () => {
    expect(check([insight({ quote: "Our emails go to spam since   Monday." })]).violations).toEqual([]);
  });

  it("rejects paraphrased quotes and quotes from our own staff", () => {
    expect(check([insight({ quote: "Emails are going to spam." })]).violations[0]).toContain("not verbatim");
    expect(check([insight({ quote: "we are looking into it" })]).violations[0]).toContain("from our staff");
  });

  it("rejects unknown labels and a mixed uncategorized topic", () => {
    const { violations, valid } = check([
      insight({ product_area: "nope" }),
      insight({ quote: "Also the invoice doubled.", topics: ["unexpected-invoice", "uncategorized"] }),
    ]);
    expect(violations).toHaveLength(2);
    expect(valid).toHaveLength(0);
  });

  it("allows two topics at most", () => {
    expect(check([insight({ topics: ["emails-in-spam", "unexpected-invoice"] })]).violations).toEqual([]);
    expect(
      check([insight({ topics: ["emails-in-spam", "unexpected-invoice", "slow-pages"] })]).violations[0],
    ).toContain("1 or 2 topics");
  });

  it("rejects incoherent combinations", () => {
    const churn = { bug: false, feature_request: false, churn_signal: true };
    expect(check([insight({ severity: "medium", flags: churn })]).violations[0]).toContain("churn signal");
    const bug = { bug: true, feature_request: false, churn_signal: false };
    expect(check([insight({ sentiment: "positive", flags: bug })]).violations[0]).toContain("praise");
  });

  it("rejects the same quote twice and insights on noise", () => {
    expect(check([insight({}), insight({})]).violations[0]).toContain("same quote");
    expect(check([insight({})], true).violations[0]).toContain("noise");
  });
});
