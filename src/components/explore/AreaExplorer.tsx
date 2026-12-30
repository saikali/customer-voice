"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import {
  filterInsights,
  movements,
  percentChange,
  periodFor,
  topicTable,
  UNCATEGORIZED,
  type ExploreData,
  type Movement,
  type PeriodId,
  type Range,
  type TopicRow,
} from "@/lib/explore";
import { PageHeader } from "@/components/PageHeader";
import type { Source } from "@/lib/schemas";
import { SOURCE_LABEL } from "@/lib/view";
import { Info, MultiToggle, PeriodPicker, Segmented } from "./Controls";
import { QuoteCard } from "./QuoteCard";
import { TopicDrawer } from "./TopicDrawer";
import { useUrlSync } from "./useUrlSync";

const DAY = 24 * 60 * 60 * 1000;
type SortKey = "score" | "conversations" | "negativeShare" | "churnShare" | "change";

/** Shorter than SOURCE_LABEL, so the four buttons fit on one line on a phone. */
const SOURCE_SHORT = {
  support_ticket: "Tickets",
  sales_call: "Calls",
  internal_discussion: "Team chat",
} as const satisfies Record<Source, string>;
const SOURCES = (Object.keys(SOURCE_LABEL) as Source[]).map((id) => ({ id, label: SOURCE_SHORT[id] }));
const PERIOD_IDS: readonly PeriodId[] = ["7d", "14d", "30d", "90d", "all", "custom"];
const SORT_KEYS: readonly SortKey[] = ["score", "conversations", "negativeShare", "churnShare", "change"];
const DEFAULT_PERIOD: PeriodId = "30d";

/** Reads one value from the URL, or the default when it is missing or unknown. */
function fromUrl<T extends string>(params: URLSearchParams, name: string, allowed: readonly T[], fallback: T): T {
  const v = params.get(name);
  return allowed.includes(v as T) ? (v as T) : fallback;
}
const isoDate = (t: number) => new Date(t).toISOString().slice(0, 10);

const pct = (v: number) => `${Math.round(v * 100)}%`;

export function AreaExplorer({ data, areaId }: { data: ExploreData; areaId: string }) {
  const params = useSearchParams();
  const [periodId, setPeriodId] = useState<PeriodId>(() => fromUrl(params, "period", PERIOD_IDS, DEFAULT_PERIOD));
  const [custom, setCustom] = useState<Range>(() => {
    const from = Date.parse(params.get("from") ?? "");
    const to = Date.parse(params.get("to") ?? "");
    return from && to && from < to ? { from, to: to + DAY } : { from: data.asOf - 29 * DAY, to: data.asOf + DAY };
  });
  const [sources, setSources] = useState<Source[]>(() =>
    (params.get("sources") ?? "").split(",").filter((v): v is Source => v in SOURCE_LABEL),
  );
  const [view, setView] = useState<"topics" | "quotes">(() => fromUrl(params, "view", ["topics", "quotes"], "topics"));
  const [search, setSearch] = useState(() => params.get("q") ?? "");
  const [sort, setSort] = useState<SortKey>(() => fromUrl(params, "sort", SORT_KEYS, "score"));
  const [openTopic, setOpenTopic] = useState<string | null>(params.get("topic"));

  useUrlSync({
    period: periodId === DEFAULT_PERIOD ? null : periodId,
    from: periodId === "custom" ? isoDate(custom.from) : null,
    to: periodId === "custom" ? isoDate(custom.to - DAY) : null,
    sources: sources.join(","),
    view: view === "topics" ? null : view,
    q: search,
    sort: sort === "score" ? null : sort,
    topic: openTopic,
  });

  const area = data.areas.find((a) => a.id === areaId);
  const period = useMemo(() => periodFor(data, periodId, custom), [data, periodId, custom]);
  const rows = useMemo(() => topicTable(data, areaId, period, sources), [data, areaId, period, sources]);
  const moves = useMemo(() => movements(data, areaId, period, sources), [data, areaId, period, sources]);
  const items = filterInsights(data.insights, { areaId, sources, range: period.current });
  const conversationCount = new Set(items.map((i) => i.conversationId)).size;
  const topicName = (id: string) => data.topics.find((t) => t.id === id)?.name ?? id;
  const close = useCallback(() => setOpenTopic(null), []);

  const q = search.trim().toLowerCase();
  const sortValue = (r: TopicRow): number =>
    sort === "change" ? (r.previous === null ? 0 : r.conversations - r.previous) : r[sort];
  const review = rows.find((r) => r.topicId === UNCATEGORIZED);
  const shown = rows
    .filter((r) => r.topicId !== UNCATEGORIZED)
    .filter((r) => !q || topicName(r.topicId).toLowerCase().includes(q))
    .toSorted((a, b) => sortValue(b) - sortValue(a) || b.score - a.score);
  const quotes = items
    .filter((i) => !q || `${i.quote} ${i.summary} ${topicName(i.topics[0] ?? "")}`.toLowerCase().includes(q))
    .toSorted((a, b) => b.at - a.at);
  const openRow = rows.find((r) => r.topicId === openTopic);

  const header = (key: SortKey, label: string, info: string) => (
    <th scope="col" className="num" aria-sort={sort === key ? "descending" : "none"}>
      <button type="button" className="sort" onClick={() => setSort(key)}>
        {label} {sort === key && <span aria-hidden="true">↓</span>}
      </button>{" "}
      <Info text={info} />
    </th>
  );

  return (
    <>
      <PageHeader eyebrow="Product area" title={area?.name ?? ""}>
        {items.length} insights · {conversationCount} conversations ·{" "}
        {pct(items.length ? items.filter((i) => i.churn).length / items.length : 0)} churn share · {period.label} (by
        conversation date)
      </PageHeader>

      <div className="filterbar" data-tour="filters">
        <PeriodPicker
          value={periodId}
          onChange={setPeriodId}
          custom={custom}
          onCustom={setCustom}
          bounds={{ from: data.start, to: data.asOf + DAY }}
        />
        <MultiToggle label="Sources" allLabel="All sources" options={SOURCES} value={sources} onChange={setSources} />
        <span className="filterbar-end row">
          <Segmented
            label="Show"
            options={[
              { id: "topics", label: "Topics" },
              { id: "quotes", label: "Quotes" },
            ]}
            value={view}
            onChange={setView}
          />
          <label className="visually-hidden" htmlFor="search">
            {view === "topics" ? "Filter topics" : "Search quotes"}
          </label>
          <input
            id="search"
            type="search"
            className="input"
            placeholder={view === "topics" ? "Filter topics…" : "Search quotes…"}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </span>
      </div>

      {period.prior ? (
        <div className="moves" data-tour="moves">
          <MoveCard kind="worsening" items={moves.worsening} topicName={topicName} onOpen={setOpenTopic} />
          <MoveCard kind="improving" items={moves.improving} topicName={topicName} onOpen={setOpenTopic} />
          <MoveCard kind="new" items={moves.new} topicName={topicName} onOpen={setOpenTopic} />
          <MoveCard kind="resolved" items={moves.resolved} topicName={topicName} onOpen={setOpenTopic} />
        </div>
      ) : (
        <p className="small muted">Pick a period to compare it with the one before.</p>
      )}

      {view === "topics" ? (
        <div className="table-wrap">
          <table className="ranked">
            <caption className="visually-hidden">
              Topics in {area?.name}, {period.label}, sorted by {sort}
            </caption>
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">Topic</th>
                {header(
                  "score",
                  "Score",
                  "Priority score, top topic = 100. Sum of its insights' weights (severity 1 to 3, x2 from a sales call, x3 for a churn signal) times ln(1 + conversations). A hypothesis to argue with, not a verdict.",
                )}
                {header("conversations", "Conv", "Distinct conversations where this is the main topic.")}
                {header("negativeShare", "Neg %", "Share of its insights with negative sentiment.")}
                {header("churnShare", "Churn %", "Share of its insights where the customer talks about leaving.")}
                {period.prior &&
                  header("change", `Δ vs prior`, `Conversations against the previous period of the same length.`)}
              </tr>
            </thead>
            <tbody>
              {shown.map((r, n) => {
                const change = percentChange(r.conversations, r.previous);
                return (
                  <tr key={r.topicId} className="clickable" onClick={() => setOpenTopic(r.topicId)}>
                    <td className="muted">{n + 1}</td>
                    <th scope="row">
                      <div className="topic-cell">
                        <button type="button" className="link-button" onClick={() => setOpenTopic(r.topicId)}>
                          {topicName(r.topicId)}
                        </button>
                        {(r.alsoIn.length > 0 || r.isNew) && (
                          <span className="topic-tags">
                            {r.alsoIn.length > 0 && (
                              <span
                                className="tag"
                                title={`Also the main topic in ${r.alsoIn.length} other area(s) this period`}
                              >
                                +{r.alsoIn.length} {r.alsoIn.length === 1 ? "area" : "areas"}
                              </span>
                            )}
                            {r.isNew && <span className="tag tag-new">new</span>}
                          </span>
                        )}
                      </div>
                    </th>
                    <td className="num">
                      <div className="scorebar">
                        <span className="scorebar-value">{r.score}</span>
                        <span className="scorebar-track" aria-hidden="true">
                          <span className="scorebar-fill" style={{ width: `${r.score}%` }} />
                        </span>
                      </div>
                    </td>
                    <td className="num" data-label="Conv">
                      {r.conversations}
                    </td>
                    <td className={`num ${r.negativeShare >= 0.5 ? "text-critical" : ""}`} data-label="Neg">
                      {pct(r.negativeShare)}
                    </td>
                    <td className={`num ${r.churnShare > 0 ? "text-critical" : ""}`} data-label="Churn">
                      {pct(r.churnShare)}
                    </td>
                    {period.prior && (
                      <td className="num" data-label="Vs prior">
                        <Delta current={r.conversations} previous={r.previous ?? 0} change={change} isNew={r.isNew} />
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
          {shown.length === 0 && (
            <p className="small muted" style={{ padding: "var(--space-3)" }}>
              No topics match.
            </p>
          )}
          {review && (
            <p className="small muted table-note">
              {review.insights} {review.insights === 1 ? "insight fits" : "insights fit"} no topic yet and{" "}
              {review.insights === 1 ? "is" : "are"} left out of the ranking. In the original system they waited for a
              person to review them as proposed new topics.{" "}
              <button type="button" className="link-button" onClick={() => setOpenTopic(UNCATEGORIZED)}>
                See them
              </button>
            </p>
          )}
        </div>
      ) : (
        <div className="stack">
          <p className="small muted">{quotes.length} quotes, newest first.</p>
          {quotes.map((i) => (
            <QuoteCard key={i.id} insight={i} topicName={topicName(i.topics[0] ?? "")} />
          ))}
        </div>
      )}

      <details className="card small" style={{ marginTop: "var(--space-4)" }}>
        <summary>How the score works, and what it can&apos;t tell you</summary>
        <p>
          Each insight weighs 1, 2 or 3 by severity, twice as much from a sales call (prospects rarely raise a problem
          unless it blocks the deal), and three times as much when the customer says they may leave. Score = sum of the
          weights × ln(1 + conversations), so a topic raised in many conversations beats the same weight in one. Only
          each insight&apos;s main topic counts. The top topic in the view is shown as 100.
        </p>
        <ul>
          <li>The score is a hypothesis to argue with, not a verdict. The weights are a starting point.</li>
          <li>It ranks topics inside one area and one period. Scores are not comparable across areas.</li>
          <li>It counts what customers say, not revenue at stake or the effort to fix.</li>
          <li>Quiet customers don&apos;t show up. Silence is not satisfaction.</li>
          <li>Under 10 conversations, a topic is an anecdote to read, not a trend to act on.</li>
        </ul>
      </details>

      {openRow && (
        <TopicDrawer
          data={data}
          areaId={areaId}
          row={openRow}
          rank={shown.indexOf(openRow) + 1}
          period={period}
          sources={sources}
          onClose={close}
        />
      )}
    </>
  );
}

function Delta({
  current,
  previous,
  change,
  isNew,
}: {
  current: number;
  previous: number;
  change: number | null;
  isNew: boolean;
}) {
  const diff = current - previous;
  if (isNew) return <span className="text-new">+{current}</span>;
  if (change === null) return <span className="muted">+{diff}</span>;
  if (diff === 0) return <span className="muted">0</span>;
  return (
    <span className={diff > 0 ? "text-critical" : "text-good"}>
      <span className="delta-share">
        <span aria-hidden="true">{diff > 0 ? "↑" : "↓"}</span> {Math.abs(change)}%{" "}
      </span>
      <span className="delta-count">
        {diff > 0 ? "+" : ""}
        {diff}
      </span>
    </span>
  );
}

const MOVE = {
  worsening: {
    title: "Worsening",
    icon: "↑",
    tone: "critical",
    info: "More conversations than in the previous period (at least 2).",
  },
  improving: { title: "Improving", icon: "↓", tone: "good", info: "Fewer conversations than in the previous period." },
  new: { title: "New", icon: "✦", tone: "new", info: "First conversations about this topic in this area." },
  resolved: {
    title: "Resolved",
    icon: "✓",
    tone: "neutral",
    info: "Mentioned before, no conversations in this period.",
  },
} as const;

function MoveCard({
  kind,
  items,
  topicName,
  onOpen,
}: {
  kind: keyof typeof MOVE;
  items: Movement[];
  topicName: (id: string) => string;
  onOpen: (id: string) => void;
}) {
  const [index, setIndex] = useState(0);
  const m = MOVE[kind];
  const item = items[Math.min(index, items.length - 1)];
  const change = item ? percentChange(item.current, item.previous) : null;
  return (
    <section className={`move move-${m.tone}${item ? "" : " move-empty"}`} aria-label={m.title}>
      <div className="move-head">
        <p className="eyebrow" style={{ margin: 0 }}>
          {m.title} <span aria-hidden="true">{m.icon}</span> <Info text={m.info} />
        </p>
        {items.length > 1 && (
          <span className="row small muted">
            {Math.min(index, items.length - 1) + 1}/{items.length}
            <button
              type="button"
              className="icon-button"
              aria-label="Previous"
              onClick={() => setIndex((index - 1 + items.length) % items.length)}
            >
              ‹
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label="Next"
              onClick={() => setIndex((index + 1) % items.length)}
            >
              ›
            </button>
          </span>
        )}
      </div>
      {item ? (
        <>
          <button type="button" className={`move-title text-${m.tone}`} onClick={() => onOpen(item.topicId)}>
            {(kind === "worsening" || kind === "improving") && change !== null
              ? `${m.icon} ${Math.abs(change)}% · `
              : ""}
            {topicName(item.topicId)}
          </button>
          <p className="small muted" style={{ margin: 0 }}>
            {kind === "new"
              ? `${item.current} conversation${item.current === 1 ? "" : "s"} · first time this period`
              : kind === "resolved"
                ? `had ${item.previous} conversations · 0 this period`
                : `${item.current - item.previous > 0 ? "+" : ""}${item.current - item.previous} conv · ${item.current} this period`}
          </p>
        </>
      ) : (
        <p className="small muted move-none">Nothing this period.</p>
      )}
    </section>
  );
}
