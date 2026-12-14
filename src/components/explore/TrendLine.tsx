import { formatDay, type TrendPoint } from "@/lib/explore";

/**
 * Conversations over time for one topic: a 2px line with a light fill.
 * The numbers are also in a hidden table and in the summary sentence beside it.
 */
export function TrendLine({ points, bucketDays, label }: { points: TrendPoint[]; bucketDays: number; label: string }) {
  const width = 480;
  const height = 150;
  const pad = { top: 12, right: 8, bottom: 22, left: 24 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const max = Math.max(1, ...points.map((p) => p.conversations));
  const x = (i: number) => pad.left + (points.length <= 1 ? plotW / 2 : (i / (points.length - 1)) * plotW);
  const y = (v: number) => pad.top + plotH - (v / max) * plotH;
  const line = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.conversations).toFixed(1)}`)
    .join(" ");
  const area = points.length ? `${line} L${x(points.length - 1)},${pad.top + plotH} L${x(0)},${pad.top + plotH} Z` : "";
  const ticks = [0, Math.floor((points.length - 1) / 2), points.length - 1].filter((v, i, a) => a.indexOf(v) === i);
  const unit = bucketDays === 1 ? "day" : "week";

  return (
    <figure className="chart" style={{ margin: 0 }}>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${label}, conversations per ${unit}`}>
        <line className="axis" x1={pad.left} x2={width - pad.right} y1={pad.top + plotH} y2={pad.top + plotH} />
        <text x={pad.left - 6} y={pad.top + 4} textAnchor="end">
          {max}
        </text>
        <text x={pad.left - 6} y={pad.top + plotH} textAnchor="end">
          0
        </text>
        <path d={area} className="trend-fill" />
        <path d={line} className="trend-line" />
        {points.map((p, i) => (
          <circle key={p.at} cx={x(i)} cy={y(p.conversations)} r={6} className="trend-hit">
            <title>{`${bucketDays === 1 ? "" : "Week of "}${formatDay(p.at)}: ${p.conversations} conversation${p.conversations === 1 ? "" : "s"}`}</title>
          </circle>
        ))}
        {ticks.map((i) => {
          const p = points[i];
          return p ? (
            <text
              key={i}
              x={x(i)}
              y={height - 4}
              textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"}
            >
              {formatDay(p.at).slice(0, -5)}
            </text>
          ) : null;
        })}
      </svg>
      <figcaption className="visually-hidden">
        <table>
          <caption>
            {label}, conversations per {unit}
          </caption>
          <tbody>
            {points.map((p) => (
              <tr key={p.at}>
                <th scope="row">{formatDay(p.at)}</th>
                <td>{p.conversations}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </figcaption>
    </figure>
  );
}
