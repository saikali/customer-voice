"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  filterInsights,
  formatDay,
  periodFor,
  topicTrend,
  type ExploreData,
  type Period,
  type PeriodId,
  type SourceFilter,
  type TopicRow,
} from "@/lib/explore";
import { SOURCE_LABEL } from "@/lib/view";
import { Segmented } from "./Controls";
import { QuoteCard } from "./QuoteCard";
import { TrendLine } from "./TrendLine";

/** Long lists of quotes start folded, so the conversations below stay reachable. */
const QUOTES_SHOWN = 5;

const SEVERITY_RANK = { high: 3, medium: 2, low: 1 } as const;

const TREND_PERIODS = [
  { id: "7d", label: "7d" },
  { id: "14d", label: "14d" },
  { id: "30d", label: "30d" },
  { id: "90d", label: "90d" },
  { id: "all", label: "All" },
] as const satisfies readonly { id: PeriodId; label: string }[];

/** Stacked share bar with a legend that carries the counts, so color is never the only cue. */
function ShareBar({ title, parts }: { title: string; parts: { label: string; count: number; tone: string }[] }) {
  const total = parts.reduce((s, p) => s + p.count, 0) || 1;
  return (
    <div>
      <p className="eyebrow">{title}</p>
      <div className="sharebar" aria-hidden="true">
        {parts.map((p) =>
          p.count > 0 ? (
            <span key={p.label} style={{ width: `${(p.count / total) * 100}%`, background: p.tone }} />
          ) : null,
        )}
      </div>
      <p className="small legend">
        {parts.map((p) => (
          <span key={p.label}>
            <span className="swatch" style={{ background: p.tone }} aria-hidden="true" /> {p.label} {p.count}
          </span>
        ))}
      </p>
    </div>
  );
}

interface Props {
  data: ExploreData;
  areaId: string;
  row: TopicRow;
  rank: number;
  period: Period;
  sources: SourceFilter;
  onClose: () => void;
}

/** Side panel for one topic in one area: what, how bad, since when, and the quotes. */
export function TopicDrawer({ data, areaId, row, rank, period, sources, onClose }: Props) {
  const [trendPeriod, setTrendPeriod] = useState<PeriodId>("90d");
  const [allQuotes, setAllQuotes] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const topic = data.topics.find((t) => t.id === row.topicId);
  const area = data.areas.find((a) => a.id === areaId);
  const areaIndex = data.areas.findIndex((a) => a.id === areaId) + 1;

  useEffect(() => {
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // The page behind stays put while the panel scrolls.
  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = before;
    };
  }, []);

  const items = filterInsights(data.insights, { areaId, sources, range: period.current }).filter(
    (i) => i.topics[0] === row.topicId,
  );
  const conversations = [...new Map(items.toSorted((a, b) => b.at - a.at).map((i) => [i.conversationId, i])).values()];
  const count = (f: (i: (typeof items)[number]) => boolean) => items.filter(f).length;
  const trendRange = periodFor(data, trendPeriod);
  const trend = topicTrend(data, row.topicId, areaId, trendRange.current);
  const trendNow = trend.points.reduce((s, p) => s + p.conversations, 0);
  const priorTrend = trendRange.prior ? topicTrend(data, row.topicId, areaId, trendRange.prior) : null;
  const trendBefore = priorTrend?.points.reduce((s, p) => s + p.conversations, 0) ?? null;
  const peak = trend.points.reduce(
    (best, p) => (p.conversations > (best?.conversations ?? 0) ? p : best),
    trend.points[0],
  );

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <div
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="drawer-title"
        tabIndex={-1}
        ref={panel}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawer-head">
          <h2 id="drawer-title" style={{ margin: 0 }}>
            {rank > 0 && <span className="muted">#{rank}</span>} {topic?.name ?? row.topicId}
          </h2>
          <button type="button" className="button" onClick={onClose} aria-label="Close">
            Close
          </button>
        </div>
        <p className="small muted">
          <span className="chip">
            <span className="dot" style={{ background: `var(--area-${areaIndex})` }} aria-hidden="true" /> {area?.name}
          </span>{" "}
          · {row.insights} insights · {row.conversations} conversations · {period.label}
        </p>
        <p className="small">{topic?.description}</p>

        <div className="row">
          <span className="badge badge-critical">{Math.round(row.churnShare * 100)}% churn signals</span>
          <span className="badge badge-warning">{count((i) => i.bug)} bugs</span>
          <span className="badge badge-info">{count((i) => i.featureRequest)} feature requests</span>
        </div>
        {row.alsoIn.length > 0 && (
          <p className="small" style={{ marginTop: "var(--space-2)" }}>
            Also in:{" "}
            {row.alsoIn.map((id) => {
              const n = data.areas.findIndex((a) => a.id === id) + 1;
              return (
                <Link key={id} href={`/areas/${id}/?topic=${row.topicId}`} className="chip chip-link">
                  <span className="dot" style={{ background: `var(--area-${n})` }} aria-hidden="true" />{" "}
                  {data.areas[n - 1]?.name} →
                </Link>
              );
            })}
          </p>
        )}

        <div className="card grid-2">
          <ShareBar
            title="Sentiment"
            parts={[
              { label: "negative", count: count((i) => i.sentiment === "negative"), tone: "var(--status-critical)" },
              {
                label: "neutral",
                count: count((i) => i.sentiment === "neutral" || i.sentiment === "mixed"),
                tone: "var(--text-secondary)",
              },
              { label: "positive", count: count((i) => i.sentiment === "positive"), tone: "var(--status-good)" },
            ]}
          />
          <ShareBar
            title="Severity"
            parts={[
              { label: "high", count: count((i) => i.severity === "high"), tone: "var(--status-critical)" },
              { label: "medium", count: count((i) => i.severity === "medium"), tone: "var(--status-warning)" },
              { label: "low", count: count((i) => i.severity === "low"), tone: "var(--text-secondary)" },
            ]}
          />
        </div>

        <h3>Trend over time</h3>
        <div className="card">
          <div className="row" style={{ marginBottom: "var(--space-3)" }}>
            <span className="filter-label">Period</span>
            <Segmented
              label="Trend period"
              options={TREND_PERIODS}
              value={trendPeriod as (typeof TREND_PERIODS)[number]["id"]}
              onChange={setTrendPeriod}
            />
          </div>
          <TrendLine points={trend.points} bucketDays={trend.bucketDays} label={`Conversations about ${topic?.name}`} />
          <p className="small" style={{ marginBottom: 0 }}>
            {trendNow} conversation{trendNow === 1 ? "" : "s"} {trendRange.label}
            {trendBefore !== null && `, against ${trendBefore} in the ${trendRange.label.replace("last", "previous")}`}.
            {peak &&
              peak.conversations > 0 &&
              ` Peak: ${trend.bucketDays === 1 ? "" : "week of "}${formatDay(peak.at)}, ${peak.conversations}.`}
          </p>
        </div>

        <h3>Quotes ({items.length})</h3>
        <p className="small muted">Most severe first.</p>
        <div className="stack">
          {items
            .toSorted((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] || b.at - a.at)
            .slice(0, allQuotes ? undefined : QUOTES_SHOWN)
            .map((i) => (
              <QuoteCard key={i.id} insight={i} />
            ))}
        </div>
        {!allQuotes && items.length > QUOTES_SHOWN && (
          <button
            type="button"
            className="button"
            style={{ marginTop: "var(--space-3)" }}
            onClick={() => setAllQuotes(true)}
          >
            Show all {items.length} quotes
          </button>
        )}

        <h3>Conversations ({conversations.length})</h3>
        <div className="table-wrap">
          <table className="compact">
            <caption className="visually-hidden">Source conversations for this topic</caption>
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Source</th>
                <th scope="col">Account</th>
                <th scope="col">
                  <span className="visually-hidden">Link</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {conversations.map((i) => (
                <tr key={i.conversationId}>
                  <td style={{ whiteSpace: "nowrap" }}>{formatDay(i.at)}</td>
                  <td>{SOURCE_LABEL[i.source]}</td>
                  <td>{i.account ?? "Internal"}</td>
                  <td className="num">
                    <Link href={`/conversations/${i.conversationId}/`}>Open</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
