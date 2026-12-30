"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const STEPS = [
  {
    title: "Conversations in, insights out",
    body: "This prototype reads sales calls, support tickets and team chat from a fictional company, Outbound Studio. AI turns every piece of customer feedback into an insight: the exact quote, a product area and a topic.",
  },
  {
    title: "What to fix first",
    body: "Pick a product area in the menu. Its topics are ranked by a priority score you can open and check, and you see what got worse, got better, appeared or went away in the period you choose. Click a topic to read the quotes behind it.",
  },
  {
    title: "Health and questions",
    body: "CX health tracks sentiment and coverage by quarter, against a target. Ask the data shows how to question the same insights from Claude, through an MCP connector.",
  },
  {
    title: "Check the work",
    body: "Every quote links to its source conversation. 'How it worked', in the bar at the top, shows the original system as a diagram.",
  },
];

const SEEN_KEY = "tour-seen";
const EVENT = "start-tour";

/** Opens the tour from anywhere (the sidebar button). */
export const startTour = () => window.dispatchEvent(new Event(EVENT));

/** A short introduction for first-time visitors. Skippable, shown once, reopened from the sidebar. */
export function Tour() {
  const [step, setStep] = useState<number | null>(null);
  const dialog = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const open = () => setStep(0);
    window.addEventListener(EVENT, open);
    // First visit: open the tour the same way the sidebar button does.
    if (!localStorage.getItem(SEEN_KEY)) startTour();
    return () => window.removeEventListener(EVENT, open);
  }, []);

  const close = useCallback(() => {
    localStorage.setItem(SEEN_KEY, "1");
    setStep(null);
  }, []);

  useEffect(() => {
    if (step === null) return;
    dialog.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, close]);

  if (step === null) return null;
  const current = STEPS[step];
  if (!current) return null;
  const last = step === STEPS.length - 1;

  return (
    <div className="tour-backdrop" onClick={close}>
      <div
        className="tour"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        tabIndex={-1}
        ref={dialog}
        onClick={(e) => e.stopPropagation()}
      >
        <p className="tour-steps">
          Step {step + 1} of {STEPS.length}
        </p>
        <h2 id="tour-title" style={{ marginTop: 0 }}>
          {current.title}
        </h2>
        <p>{current.body}</p>
        <div className="row" style={{ justifyContent: "space-between", marginTop: "var(--space-4)" }}>
          {last ? (
            <span />
          ) : (
            <button type="button" className="button" onClick={close}>
              Skip tour
            </button>
          )}
          <button type="button" className="button button-primary" onClick={() => (last ? close() : setStep(step + 1))}>
            {last ? "Start exploring" : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
}
