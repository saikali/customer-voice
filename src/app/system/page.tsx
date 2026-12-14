import type { Metadata } from "next";
import { ArchitectureDiagram } from "@/components/ArchitectureDiagram";
import { PageHeader } from "@/components/PageHeader";

export const metadata: Metadata = { title: "How it worked" };

const LAYERS = [
  ["bronze", "Bronze", "Untouched copies, so any later step can run again."],
  ["silver", "Silver", "One shape for calls, chats and threads, with noise set aside."],
  ["gold", "Gold", "One row per piece of feedback, with the exact quote."],
] as const;

export default function HowItWorksPage() {
  return (
    <>
      <PageHeader eyebrow="The original system" title="How it worked">
        Every night, every customer conversation was read, filed and checked. Nobody tagged anything by hand.
      </PageHeader>

      <ArchitectureDiagram />

      <ul className="layer-legend">
        {LAYERS.map(([kind, name, body]) => (
          <li key={kind} className={`layer-legend-${kind}`}>
            <strong>{name}</strong> {body}
          </li>
        ))}
      </ul>

      <p className="small muted">
        This prototype runs the same logic once, on fictional data, with Claude. The original ran nightly on a cloud
        warehouse.
      </p>
    </>
  );
}
