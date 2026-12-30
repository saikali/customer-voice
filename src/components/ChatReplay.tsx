"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { McpRecording } from "@/lib/schemas";
import { formatDate } from "@/lib/view";
import { PlainMarkdown } from "./PlainMarkdown";

/**
 * Plays back a recorded conversation with Claude as if it were happening now:
 * the question is typed, Claude thinks, calls the MCP tools one by one, then
 * streams its answer. Everything shown comes from the recording; only the
 * timing is invented. With reduced motion, the final state shows at once.
 */

/** Plain-language label for each tool, used in the thinking line and the tool rows. */
const TOOL_LABEL: Record<string, string> = {
  about_dataset: "check what the data covers",
  list_areas_and_topics: "look up the product areas and topics",
  top_priorities: "rank the topics by priority",
  what_changed: "see what changed over the last three months",
  find_insights: "pull quotes that back it up",
  accounts_at_risk: "list the accounts showing churn signals",
  get_conversation: "read a source conversation in full",
};

const TYPE_MS = 900;
const THINK_MS = 1500;
const TOOL_MS = 850;
const TOOL_RUNNING_MS = 550;
const WORD_MS = 26;

interface Timeline {
  sent: number;
  toolsStart: number;
  answerStart: number;
  end: number;
  words: string[];
}

function timeline(r: McpRecording): Timeline {
  const words = r.answer.trim().split(/(\s+)/);
  const sent = TYPE_MS;
  const toolsStart = sent + THINK_MS;
  const answerStart = toolsStart + r.steps.length * TOOL_MS + 300;
  return { sent, toolsStart, answerStart, end: answerStart + Math.ceil(words.length / 2) * WORD_MS, words };
}

/** "I'll look up X, rank Y, then pull Z." from the tools Claude actually called. */
function plan(r: McpRecording): string {
  const phrases = [...new Set(r.steps.map((s) => TOOL_LABEL[s.tool] ?? `call ${s.tool}`))];
  if (phrases.length === 1) return `I'll ${phrases[0]} before answering.`;
  return `I'll ${phrases.slice(0, -1).join(", ")}, then ${phrases.at(-1)}.`;
}

/** Closes a dangling ** so a half-streamed answer never shows raw asterisks. */
function balanced(text: string): string {
  return (text.match(/\*\*/g)?.length ?? 0) % 2 === 1 ? `${text}**` : text;
}

function inputSummary(input: Record<string, unknown>): string {
  const parts = Object.entries(input).map(([k, v]) => `${k}: ${String(v)}`);
  return parts.length ? parts.join(" · ") : "no filters";
}

export function ChatReplay({ recordings }: { recordings: readonly McpRecording[] }) {
  const [active, setActive] = useState(0);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);

  const recording = recordings[active];
  const tl = useMemo(() => (recording ? timeline(recording) : null), [recording]);
  const t = startedAt === null ? -1 : now - startedAt;
  // Not "t >= 0": the first frame after a click can carry a timestamp slightly
  // before the click, which would read as "not started" and stop the clock.
  const playing = tl !== null && startedAt !== null && t < tl.end;

  const play = (index: number) => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const at = performance.now();
    setActive(index);
    setNow(at);
    setStartedAt(reduced ? at - 1e9 : at);
  };
  const skip = () => setStartedAt(performance.now() - 1e9);

  // Start the first question when the chat scrolls into view.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          observer.disconnect();
          setStartedAt((s) => {
            if (s !== null) return s;
            const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            const at = performance.now();
            setNow(at);
            return reduced ? at - 1e9 : at;
          });
        }
      },
      { threshold: 0.4 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Animation clock: only runs while a replay is playing.
  useEffect(() => {
    if (!playing) return;
    // performance.now(), not the frame timestamp, so the clock never runs behind startedAt.
    let frame = requestAnimationFrame(function tick() {
      setNow(performance.now());
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  // Keep the newest line in view, like a real chat.
  useEffect(() => {
    const el = body.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [t]);

  if (!recording || !tl) return null;

  const typed =
    t < 0 ? "" : t < tl.sent ? recording.question.slice(0, Math.ceil((t / TYPE_MS) * recording.question.length)) : "";
  const thinking = t >= tl.sent;
  const thinkingDone = t >= tl.toolsStart;
  const planText = plan(recording);
  const planShown = thinkingDone
    ? planText
    : planText.slice(0, Math.ceil(((t - tl.sent) / THINK_MS) * planText.length));
  const toolsShown = Math.max(0, Math.min(recording.steps.length, Math.ceil((t - tl.toolsStart) / TOOL_MS)));
  const wordsShown = t >= tl.end ? tl.words.length : Math.max(0, Math.floor((t - tl.answerStart) / WORD_MS) * 2);
  const answer = balanced(tl.words.slice(0, wordsShown).join(""));
  const done = t >= tl.end;

  return (
    <div className="chat" ref={root}>
      <div className="chat-head">
        <span className="chat-avatar" aria-hidden="true">
          ✳
        </span>
        <span className="chat-title">Claude</span>
        <span className="chat-connector">
          <span className="chat-dot" aria-hidden="true" /> Outbound Studio feedback · MCP, read-only
        </span>
      </div>

      <div className="chat-body" ref={body} aria-hidden="true">
        {!thinking && (
          <p className="chat-empty">
            {t < 0 ? "Pick a question below to watch Claude answer it." : "Typing the question…"}
          </p>
        )}
        {thinking && (
          <>
            <div className="chat-msg chat-user">{recording.question}</div>

            <div className="chat-assistant">
              <div className={`chat-thinking ${thinkingDone ? "" : "is-live"}`}>
                <span className="chat-thinking-label">{thinkingDone ? "Thought for a few seconds" : "Thinking…"}</span>
                <span className="chat-thinking-text">{planShown}</span>
              </div>

              {recording.steps.slice(0, toolsShown).map((s, i) => {
                const running = i === toolsShown - 1 && t - tl.toolsStart - i * TOOL_MS < TOOL_RUNNING_MS;
                return (
                  <details key={i} className="chat-tool">
                    <summary>
                      <span className={`chat-tool-icon ${running ? "is-running" : ""}`} aria-hidden="true">
                        {running ? "" : "✓"}
                      </span>
                      <span>
                        {running ? "Calling" : "Called"} <code>{s.tool}</code>
                        <span className="muted"> · {TOOL_LABEL[s.tool] ?? "tool call"}</span>
                      </span>
                      <span className="chat-tool-input">{inputSummary(s.input)}</span>
                    </summary>
                    <pre>{s.output_preview}</pre>
                  </details>
                );
              })}

              {wordsShown > 0 && (
                <div className={`chat-answer answer ${done ? "" : "is-streaming"}`}>
                  <PlainMarkdown text={answer} />
                </div>
              )}
              {done && (
                <p className="chat-meta">
                  {recording.steps.length} tool {recording.steps.length === 1 ? "call" : "calls"} · recorded{" "}
                  {formatDate(recording.recorded_on)} · {recording.model}
                </p>
              )}
            </div>
          </>
        )}
      </div>

      <div className="chat-suggest" role="group" aria-label="Recorded questions">
        {recordings.map((r, i) => (
          <button
            key={i}
            type="button"
            className="chat-chip"
            aria-pressed={i === active && t >= 0}
            onClick={() => play(i)}
          >
            {r.question}
          </button>
        ))}
      </div>

      <div className="chat-input">
        <span className={typed ? "" : "muted"}>{typed || "Recorded replay"}</span>
        {playing ? (
          <button type="button" className="chat-send" onClick={skip}>
            Skip to answer
          </button>
        ) : (
          <button type="button" className="chat-send" onClick={() => play(active)} disabled={t < 0}>
            Replay
          </button>
        )}
      </div>
    </div>
  );
}
