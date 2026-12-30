/**
 * The original system as one drawn diagram: sources on the left, then the
 * bronze, silver and gold layers as tinted columns, then the three ways people
 * read the result. Labels are kept to a few words; the page explains the rest.
 *
 * Drawn in SVG units on a fixed canvas. Colours come from CSS classes so the
 * diagram follows light and dark mode.
 */

const W = 1200;
const H = 520;

type Kind = "plain" | "ai" | "code" | "muted" | "out";

function Box({
  x,
  y,
  w,
  h,
  title,
  sub,
  kind = "plain",
  tip,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
  sub?: string;
  kind?: Kind;
  /** Shown as a native tooltip on hover. */
  tip?: string;
}) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  return (
    <g className={`ad-box ad-${kind}`}>
      {tip && <title>{tip}</title>}
      <rect x={x} y={y} width={w} height={h} rx={8} />
      <text x={cx} y={sub ? cy - 4 : cy + 4} className="ad-title" textAnchor="middle">
        {title}
      </text>
      {sub && (
        <text x={cx} y={cy + 13} className="ad-sub" textAnchor="middle">
          {sub}
        </text>
      )}
    </g>
  );
}

function Layer({ x, w, name, note, kind }: { x: number; w: number; name: string; note: string; kind: string }) {
  return (
    <g className={`ad-layer ad-layer-${kind}`}>
      <rect x={x} y={24} width={w} height={H - 40} rx={14} />
      <text x={x + 16} y={52} className="ad-layer-name">
        {name}
      </text>
      <text x={x + 16} y={70} className="ad-layer-note">
        {note}
      </text>
    </g>
  );
}

/** A straight or elbowed connector with an arrowhead, and an optional label. */
function Link({
  d,
  label,
  below,
  lx,
  ly,
  dashed,
}: {
  d: string;
  label?: string;
  /** A second label under the line. */
  below?: string;
  lx?: number;
  ly?: number;
  dashed?: boolean;
}) {
  return (
    <g className={`ad-link${dashed ? " ad-dashed" : ""}`}>
      <path d={d} markerEnd="url(#ad-arrow)" />
      {label && (
        <text x={lx} y={ly} className="ad-label" textAnchor="middle">
          {label}
        </text>
      )}
      {below && ly !== undefined && (
        <text x={lx} y={ly + 26} className="ad-label" textAnchor="middle">
          {below}
        </text>
      )}
    </g>
  );
}

/** The same system read top to bottom, for screens where the drawing would be too small to read. */
const FLOW = [
  { kind: "plain", name: "Sources", lines: ["Sales calls, support chats, team chat"], next: "synced nightly" },
  { kind: "bronze", name: "Bronze", lines: ["Warehouse with raw copies"], next: "nightly ingest" },
  { kind: "silver", name: "Silver", lines: ["Conversations in one format, noise set aside"], next: "each one" },
  {
    kind: "ai",
    name: "Extraction",
    lines: [
      "AI agent extracts and files, with a versioned prompt that is tested before it goes live",
      "Topic list matched first, new topics reviewed weekly",
      "Rules check in code sends mistakes back to the agent",
    ],
    next: "pass",
  },
  { kind: "gold", name: "Gold", lines: ["Insights, each with an exact quote and a topic"], next: "read by" },
  {
    kind: "use",
    name: "Use",
    lines: ["Dashboard: what to fix first", "Claude, through an MCP connector", "API for other tools"],
  },
] as const;

function Flow() {
  return (
    <ol className="ad-flow">
      {FLOW.map((step) => (
        <li key={step.name} className={`ad-flow-${step.kind}`}>
          <div className="ad-flow-box">
            <strong>{step.name}</strong>
            {step.lines.map((l) => (
              <span key={l}>{l}</span>
            ))}
          </div>
          {"next" in step && <span className="ad-flow-next">↓ {step.next}</span>}
        </li>
      ))}
    </ol>
  );
}

export function ArchitectureDiagram() {
  return (
    <figure className="ad">
      <Flow />
      <div className="ad-scroll">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-labelledby="ad-title ad-desc"
          className="ad-svg"
          preserveAspectRatio="xMidYMid meet"
        >
          <title id="ad-title">Architecture of the original system</title>
          <desc id="ad-desc">
            Sales calls, support chats and team chat are copied each night into raw warehouse tables (bronze). A nightly
            ingest turns them into one conversation table and sets noise aside (silver). For each conversation, an AI
            agent follows a versioned prompt and matches the fixed topic list first. A code rules check sends mistakes
            back until it passes. Only when no topic fits does it propose one, which a person reviews weekly. What
            passes is saved as insights with exact quotes (gold), read by the dashboard, Claude through an MCP
            connector, and an API.
          </desc>
          <defs>
            <marker id="ad-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
              <path d="M0 0L10 5L0 10z" className="ad-arrowhead" />
            </marker>
          </defs>

          {/* Layers */}
          <Layer x={170} w={150} name="BRONZE" note="raw copies" kind="bronze" />
          <Layer x={360} w={160} name="SILVER" note="clean and shared" kind="silver" />
          <Layer x={850} w={170} name="GOLD" note="insights" kind="gold" />

          {/* Sources */}
          <text x={0} y={52} className="ad-col">
            SOURCES
          </text>
          <Box x={0} y={172} w={140} h={46} title="Sales calls" />
          <Box x={0} y={232} w={140} h={46} title="Support chats" />
          <Box x={0} y={292} w={140} h={46} title="Team chat" />
          <Link d="M140 195 C160 195 165 245 183 250" />
          <Link d="M140 255 L183 255" />
          <Link d="M140 315 C160 315 165 265 183 260" />

          {/* Bronze */}
          <Box x={185} y={215} w={120} h={80} title="Warehouse" sub="synced nightly" />

          {/* Bronze to silver */}
          <Link d="M305 255 L373 255" label="nightly" below="ingest" lx={340} ly={246} />

          {/* Silver */}
          <Box x={375} y={205} w={130} h={100} title="Conversations" sub="one format" kind="code" />
          <Link d="M440 305 L440 368" dashed />
          <Box x={385} y={370} w={110} h={42} title="Noise set aside" kind="muted" />

          {/* Extraction, between silver and gold */}
          <text x={565} y={52} className="ad-col ad-col-ai">
            EXTRACTION
          </text>
          <text x={565} y={70} className="ad-layer-note">
            AI, checked by code
          </text>
          <Link d="M505 255 L563 255" label="each one" lx={534} ly={246} />
          <Box x={565} y={100} w={249} h={48} title="Versioned prompt" sub="tested before it goes live" kind="muted" />
          <Link d="M620 148 L620 198" dashed />
          <Box x={565} y={200} w={110} h={110} title="AI agent" sub="extracts and files" kind="ai" />
          <Box
            x={710}
            y={215}
            w={104}
            h={80}
            title="Rules check"
            sub="code"
            kind="code"
            tip="Churn needs explicit intent to leave. A bug can't be positive. High severity needs a bug or churn. Bug and feature request can't both be true. Products and topics must come from the fixed lists. Low confidence is sent back."
          />
          <Link d="M675 235 L708 235" />
          <Link d="M710 275 L677 275" label="fix" lx={693} ly={292} />
          <Link d="M595 368 L595 312" dashed />
          <Link d="M645 310 L645 366" dashed label="new topic?" lx={690} ly={342} />
          <Box
            x={565}
            y={370}
            w={249}
            h={46}
            title="Topic list"
            sub="matched first · new ones reviewed weekly"
            kind="muted"
          />

          {/* Extraction to gold */}
          <Link d="M814 255 L863 255" label="pass" lx={838} ly={246} />

          {/* Gold */}
          <Box x={865} y={215} w={140} h={80} title="Insights" sub="exact quote · topic" kind="out" />

          {/* Read side, centred on the insights */}
          <text x={1050} y={52} className="ad-col ad-col-use">
            USE
          </text>
          <Box x={1050} y={146} w={150} h={52} title="Dashboard" sub="what to fix first" />
          <Box x={1050} y={229} w={150} h={52} title="Claude" sub="MCP connector" />
          <Box x={1050} y={312} w={150} h={52} title="API" sub="other tools" />
          <Link d="M1005 245 C1028 245 1025 172 1048 172" />
          <Link d="M1005 255 L1048 255" />
          <Link d="M1005 265 C1028 265 1025 338 1048 338" />
        </svg>
      </div>
    </figure>
  );
}
