import { describe, expect, it } from "vitest";
import { priorityScore } from "@/lib/analytics";
import { loadDataset } from "@/lib/data";
import {
  CUSTOMER_SOURCES,
  filterInsights,
  kpiRange,
  quarters,
  targetsFor,
  topicTable,
  toExploreData,
  periodFor,
  UNCATEGORIZED,
} from "@/lib/explore";

const data = toExploreData(loadDataset());

describe("priorityScore", () => {
  it("sums the weights and multiplies by ln(1 + conversations)", () => {
    expect(priorityScore([3, 2], 2)).toBeCloseTo(5 * Math.log(3));
    expect(priorityScore([], 0)).toBe(0);
  });
});

describe("source filter", () => {
  it("keeps every source when empty, and only the listed ones otherwise", () => {
    expect(filterInsights(data.insights, { sources: [] })).toHaveLength(data.insights.length);
    const customers = filterInsights(data.insights, { sources: CUSTOMER_SOURCES });
    expect(customers.every((i) => CUSTOMER_SOURCES.includes(i.source))).toBe(true);
  });
});

describe("topic table", () => {
  it("scales the top ranked topic to 100", () => {
    const area = data.areas[0]?.id ?? "";
    const rows = topicTable(data, area, periodFor(data, "all"), []).filter((r) => r.topicId !== UNCATEGORIZED);
    if (rows.length) expect(rows[0]?.score).toBe(100);
  });
});

describe("kpiRange", () => {
  it("uses the last 90 days while a quarter is running, the quarter itself once it is over", () => {
    for (const q of quarters(data)) {
      const { range, trailing } = kpiRange(data, q);
      if (trailing) expect(range.to - range.from).toBe(90 * 24 * 60 * 60 * 1000);
      else expect(range).toEqual(q.range);
    }
  });
});

describe("targetsFor", () => {
  it("returns each quarter's own targets", () => {
    expect(targetsFor("2026-Q2")).toEqual({ sentiment: 0.8, coverage: 0.5 });
    expect(targetsFor("2026-Q4")).toEqual({ sentiment: 0.7, coverage: 0.75 });
  });

  it("keeps the last known targets for a later quarter, and the first for an earlier one", () => {
    expect(targetsFor("2027-Q1")).toEqual(targetsFor("2026-Q4"));
    expect(targetsFor("2026-Q1")).toEqual(targetsFor("2026-Q2"));
  });
});
