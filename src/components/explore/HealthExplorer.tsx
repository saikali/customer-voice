"use client";

import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import {
  accountCoverage,
  CUSTOMER_SOURCES,
  filterInsights,
  formatDay,
  kpiRange,
  negativeShare,
  quarters,
  rollingCoverage,
  rollingNegativeShare,
  targetsFor,
  TREND_ONLY_BELOW,
  type ExploreData,
} from "@/lib/explore";
import { Info } from "./Controls";

const pct = (v: number) => `${Math.round(v * 100)}%`;
/** Shares are judged at the precision they are shown, so "70%" never reads as missing a 70% target. */
const shown = (v: number) => Math.round(v * 100);
const pts = (v: number) => `${v > 0 ? "↑" : v < 0 ? "↓" : "·"} ${Math.abs(Math.round(v * 100))} pts`;

/** Two customer-intelligence KPIs per quarter: how negative feedback is, and how many accounts we hear from. */
export function HealthExplorer({ data }: { data: ExploreData }) {
  const list = quarters(data);
  const [quarterId, setQuarterId] = useState(list[0]?.id ?? "");
  const index = list.findIndex((q) => q.id === quarterId);
  const quarter = list[index];
  const previous = list[index + 1];
  if (!quarter) return null;

  const { range, trailing } = kpiRange(data, quarter);
  const targets = targetsFor(quarter.id);
  const priorRange = trailing ? { from: range.from - (range.to - range.from), to: range.from } : previous?.range;
  const priorLabel = trailing ? "the 90 days before" : previous?.label;
  const windowLabel = trailing ? "last 90 days, quarter still running" : quarter.label;

  const items = filterInsights(data.insights, { sources: CUSTOMER_SOURCES, range });
  const before = priorRange ? filterInsights(data.insights, { sources: CUSTOMER_SOURCES, range: priorRange }) : [];
  const sentiment = negativeShare(items);
  const sentimentOk = shown(sentiment) <= shown(targets.sentiment);

  const coverage = accountCoverage(data, range);
  const coverageBefore = priorRange ? accountCoverage(data, priorRange) : null;
  const coverageOk = shown(coverage.share) >= shown(targets.coverage);

  return (
    <>
      <PageHeader title="CX health">
        How customers feel, and how many of them we hear from, quarter by quarter.
      </PageHeader>

      <div className="filterbar">
        <label className="filter-label" htmlFor="quarter">
          Quarter
        </label>
        {/* A dropdown, not toggles: the list grows by one every quarter. Newest first. */}
        <select id="quarter" className="input select" value={quarterId} onChange={(e) => setQuarterId(e.target.value)}>
          {list.map((q) => (
            <option key={q.id} value={q.id}>
              {q.label}
            </option>
          ))}
        </select>
        <span className="small muted">Measured over: {windowLabel}</span>
      </div>

      <p className="eyebrow section-label">Customer intelligence</p>
      <div className="health-grid">
        <section className="card kpi" aria-labelledby="sentiment">
          <p id="sentiment" className="eyebrow" style={{ marginTop: 0 }}>
            Customer sentiment{" "}
            <Info text="Share of customer insights classified as negative, from sales calls and support tickets. Team chat is left out because it is colleagues talking. Lower is better. Negative is normal: people mostly get in touch when something is wrong, so compare over time, not with zero." />
          </p>
          <p className="kpi-headline">
            <span className={`kpi-value ${sentimentOk ? "text-good" : "text-critical"}`}>{pct(sentiment)}</span>
            <span className="small muted">
              negative · target ≤ {pct(targets.sentiment)} · {items.length} insights
              {priorLabel && before.length > 0 && ` · ${pts(sentiment - negativeShare(before))} vs ${priorLabel}`}
            </span>
          </p>
          <KpiLine
            points={rollingNegativeShare(data, quarter.range)}
            target={targets.sentiment}
            ok={sentimentOk}
            label="Rolling 90-day negative share"
          />
          <table className="compact by-area">
            <caption className="visually-hidden">Negative share per product area</caption>
            <thead>
              <tr>
                <th scope="col">Product area</th>
                <th scope="col" className="num">
                  Negative
                </th>
                <th scope="col" className="num">
                  Insights
                </th>
                <th scope="col" className="num">
                  Change
                </th>
              </tr>
            </thead>
            <tbody>
              {data.areas.map((a, n) => {
                const now = items.filter((i) => i.area === a.id);
                const then = before.filter((i) => i.area === a.id);
                const diff = negativeShare(now) - negativeShare(then);
                return (
                  <tr key={a.id}>
                    <th scope="row">
                      <span className="dot" style={{ background: `var(--area-${n + 1})` }} aria-hidden="true" />{" "}
                      {a.name}
                    </th>
                    <td className="num">{pct(negativeShare(now))}</td>
                    <td className="num muted">
                      {now.length}
                      {now.length < TREND_ONLY_BELOW && (
                        <span className="trend-mark">
                          <span aria-hidden="true">*</span>
                          <span className="visually-hidden">, trend only</span>
                        </span>
                      )}
                    </td>
                    <td className={`num ${diff > 0 ? "text-critical" : diff < 0 ? "text-good" : "muted"}`}>
                      {priorLabel && then.length > 0 ? pts(diff) : ""}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="small muted" style={{ margin: "var(--space-3) 0 0" }}>
            * Under {TREND_ONLY_BELOW} insights: a trend to watch, not a number to act on.
          </p>
        </section>

        <section className="card kpi" aria-labelledby="coverage">
          <p id="coverage" className="eyebrow" style={{ marginTop: 0 }}>
            Coverage{" "}
            <Info text="Share of customer accounts we captured at least one insight from. Low coverage means the numbers speak for a few loud customers. In a real setup the denominator would be active accounts from the CRM." />
          </p>
          <p className="kpi-headline">
            <span className={`kpi-value ${coverageOk ? "text-good" : "text-critical"}`}>{pct(coverage.share)}</span>
            <span className="small muted">
              of {data.totals.accounts} accounts · target ≥ {pct(targets.coverage)} · {coverage.accounts} heard from
              {priorLabel && coverageBefore && ` · ${pts(coverage.share - coverageBefore.share)} vs ${priorLabel}`}
            </span>
          </p>
          <KpiLine
            points={rollingCoverage(data, quarter.range)}
            target={targets.coverage}
            ok={coverageOk}
            label="Rolling 90-day coverage"
          />
          <p className="small muted" style={{ marginBottom: 0 }}>
            Each point covers the 90 days ending that day, so the line doesn&apos;t restart with each quarter.
          </p>
        </section>
      </div>
    </>
  );
}

/** A KPI trend with its target as a dashed line. Green when the KPI meets its target, red when it doesn't. */
function KpiLine({
  points,
  target,
  ok,
  label,
}: {
  points: { at: number; share: number }[];
  target: number;
  ok: boolean;
  label: string;
}) {
  const width = 480;
  const height = 130;
  const pad = { top: 8, right: 8, bottom: 20, left: 34 };
  const values = points.map((p) => p.share);
  const min = Math.max(0, Math.floor((Math.min(...values, target, 1) - 0.05) * 20) / 20);
  const max = Math.min(1, Math.ceil((Math.max(...values, target, 0) + 0.05) * 20) / 20);
  const x = (i: number) =>
    pad.left + (points.length <= 1 ? 0 : (i / (points.length - 1)) * (width - pad.left - pad.right));
  const y = (v: number) => pad.top + (1 - (v - min) / (max - min || 1)) * (height - pad.top - pad.bottom);
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.share).toFixed(1)}`).join(" ");
  const base = height - pad.bottom;
  const area = points.length ? `${line} L${x(points.length - 1).toFixed(1)},${base} L${x(0).toFixed(1)},${base} Z` : "";
  const first = points[0];
  const last = points.at(-1);
  const tone = ok ? "kpi-good" : "kpi-bad";
  return (
    <figure className={`chart kpi-chart ${tone}`} style={{ margin: "var(--space-3) 0" }}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={
          first && last
            ? `${label}: ${pct(first.share)} on ${formatDay(first.at)}, ${pct(last.share)} on ${formatDay(last.at)}. Target ${pct(target)}.`
            : "No data"
        }
      >
        <line className="axis" x1={pad.left} x2={width - pad.right} y1={base} y2={base} />
        {/* Axis ends are hidden when the target label would sit on top of them. */}
        {Math.abs(y(target) - pad.top) > 12 && (
          <text x={pad.left - 6} y={pad.top + 4} textAnchor="end">
            {pct(max)}
          </text>
        )}
        {Math.abs(y(target) - base) > 12 && (
          <text x={pad.left - 6} y={base} textAnchor="end">
            {pct(min)}
          </text>
        )}
        <path d={area} className="kpi-fill" />
        <line className="target-line" x1={pad.left} x2={width - pad.right} y1={y(target)} y2={y(target)} />
        <text x={pad.left - 6} y={y(target) + 4} textAnchor="end" className="target-label">
          {pct(target)}
        </text>
        <path d={line} className="kpi-stroke" />
        {last && <circle cx={x(points.length - 1)} cy={y(last.share)} r={3} className="kpi-dot" />}
        {first && (
          <text x={pad.left} y={height - 4}>
            {formatDay(first.at).slice(0, -5)}
          </text>
        )}
        {last && (
          <text x={width - pad.right} y={height - 4} textAnchor="end">
            {formatDay(last.at).slice(0, -5)}
          </text>
        )}
      </svg>
    </figure>
  );
}
