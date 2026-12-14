"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { UNCATEGORIZED, filterInsights, periodFor, type ExploreData, type PeriodId, type Range } from "@/lib/explore";
import { PeriodPicker } from "./Controls";

const DAY = 24 * 60 * 60 * 1000;

/** Groups of areas, by the job they do for the customer. */
const GROUPS = [
  { title: "Build the outreach", areas: ["prospect-database", "sequences", "messaging"] },
  { title: "Infrastructure and account", areas: ["outbound-channels", "integrations", "billing-account"] },
];

export function OverviewExplorer({ data }: { data: ExploreData }) {
  const [periodId, setPeriodId] = useState<PeriodId>("30d");
  const [custom, setCustom] = useState<Range>({ from: data.asOf - 29 * DAY, to: data.asOf + DAY });
  const period = useMemo(() => periodFor(data, periodId, custom), [data, periodId, custom]);
  const inPeriod = filterInsights(data.insights, { range: period.current });
  const topicName = (id: string) => data.topics.find((t) => t.id === id)?.name ?? id;

  return (
    <>
      <div className="filterbar" data-tour="filters" style={{ marginTop: "var(--space-5)" }}>
        <PeriodPicker
          value={periodId}
          onChange={setPeriodId}
          custom={custom}
          onCustom={setCustom}
          bounds={{ from: data.start, to: data.asOf + DAY }}
        />
        <span className="small muted">{period.label}, by conversation date</span>
      </div>
      {GROUPS.map((g) => (
        <section key={g.title} aria-label={g.title}>
          <p className="eyebrow">{g.title}</p>
          <div className="grid grid-3" data-tour="areas">
            {g.areas.map((id) => {
              const n = data.areas.findIndex((a) => a.id === id) + 1;
              const area = data.areas[n - 1];
              if (!area) return null;
              const items = inPeriod.filter((i) => i.area === id);
              const top = [...Map.groupBy(items, (i) => i.topics[0] ?? "")]
                .filter(([topicId]) => topicId !== UNCATEGORIZED)
                .map(([topicId, xs]) => ({ topicId, count: new Set(xs.map((x) => x.conversationId)).size }))
                .sort((a, b) => b.count - a.count)
                .slice(0, 3);
              const conversations = new Set(items.map((i) => i.conversationId)).size;
              return (
                <Link
                  key={id}
                  href={`/areas/${id}/`}
                  className="card card-link area-card"
                  style={{ borderTopColor: `var(--area-${n})` }}
                >
                  <div className="row" style={{ justifyContent: "space-between" }}>
                    <h3 style={{ margin: 0 }}>
                      <span className="dot" style={{ background: `var(--area-${n})` }} aria-hidden="true" /> {area.name}
                    </h3>
                    <span className="small muted">{items.length} insights</span>
                  </div>
                  <p className="eyebrow">Top topics</p>
                  {top.length === 0 ? (
                    <p className="small muted">No insights in this period.</p>
                  ) : (
                    <ul className="toplist">
                      {top.map((t) => (
                        <li key={t.topicId}>
                          <span>{topicName(t.topicId)}</span>
                          <span className="muted num">
                            {t.count} · {Math.round((t.count / Math.max(1, conversations)) * 100)}%
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </Link>
              );
            })}
          </div>
        </section>
      ))}
      <p className="small muted footnote">
        Counts are conversations; the share is of the area&apos;s conversations in the period.
      </p>
    </>
  );
}
