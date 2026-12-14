/**
 * Loads a versioned prompt file and renders the request for one conversation.
 * The prompt lives in prompts/ so it can change without a code change, and
 * every insight records the version that produced it.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Conversation, ProductArea, Topic } from "@/lib/schemas";
import { PATHS } from "./paths";

export interface PromptFile {
  version: string;
  model: string;
  effort: "low" | "medium" | "high";
  /** The system prompt with the reference lists filled in. */
  system: string;
}

/** Reads `prompts/<name>.md`: a small key/value header between `---` lines, then the prompt text. */
export function loadPrompt(name: string, areas: readonly ProductArea[], topics: readonly Topic[]): PromptFile {
  const raw = readFileSync(join(PATHS.prompts, `${name}.md`), "utf8");
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(raw);
  if (!match) throw new Error(`Prompt ${name} has no header`);
  const header = Object.fromEntries(
    (match[1] ?? "").split("\n").map((line) => {
      const i = line.indexOf(":");
      return [line.slice(0, i).trim(), line.slice(i + 1).trim()];
    }),
  );
  const { version, model, effort } = header;
  if (!version || !model || !effort) throw new Error(`Prompt ${name} needs version, model and effort`);
  if (effort !== "low" && effort !== "medium" && effort !== "high") throw new Error(`Bad effort "${effort}"`);

  const list = (items: readonly { id: string; name: string; description: string }[]) =>
    items.map((i) => `- \`${i.id}\` (${i.name}): ${i.description}`).join("\n");
  const system = (match[2] ?? "").replace("{{PRODUCT_AREAS}}", list(areas)).replace("{{TOPICS}}", list(topics)).trim();
  return { version, model, effort, system };
}

const SOURCE_LABEL: Record<Conversation["source"], string> = {
  support_ticket: "Support ticket",
  sales_call: "Sales or account call (transcript excerpt)",
  internal_discussion: "Internal team-chat thread",
};

const ROLE_LABEL: Record<Conversation["messages"][number]["role"], string> = {
  customer: "CUSTOMER",
  staff: "OUR STAFF",
  internal: "COLLEAGUE",
};

/** The user message: the conversation as plain text, one message per block. */
export function renderConversation(c: Conversation): string {
  const lines = c.messages.map((m, i) => `[${i + 1}] ${ROLE_LABEL[m.role]} (${m.author}):\n${m.text}`);
  return [`Source: ${SOURCE_LABEL[c.source]}`, `Language: ${c.language}`, "", ...lines].join("\n");
}
