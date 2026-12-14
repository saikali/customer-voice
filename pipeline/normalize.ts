/**
 * Bronze to silver: turns each source's raw export into one common
 * conversation shape, and flags noise. Run with `npm run normalize`.
 */
import { createHash } from "node:crypto";
import { z } from "zod";
import { AccountSchema, ConversationSchema, type Conversation } from "@/lib/schemas";
import {
  InternalThreadSchema,
  SalesCallSchema,
  SupportTicketSchema,
  type InternalThread,
  type SalesCall,
  type SupportTicket,
} from "./bronze";
import { readJson, writeJson } from "./io";
import { detectNoise } from "./noise";
import { PATHS } from "./paths";

const decodeHtml = (html: string): string =>
  html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .trim();

const hashMessages = (messages: Conversation["messages"]): string =>
  createHash("sha256").update(JSON.stringify(messages)).digest("hex").slice(0, 16);

function finish(base: Omit<Conversation, "noise" | "content_hash">): Conversation {
  return ConversationSchema.parse({
    ...base,
    noise: detectNoise(base.messages),
    content_hash: hashMessages(base.messages),
  });
}

export function fromTicket(t: SupportTicket, languageOf: (accountId: string | null) => string): Conversation {
  return finish({
    id: t.id,
    source: "support_ticket",
    source_id: t.id,
    account_id: t.contact.account_id,
    language: languageOf(t.contact.account_id),
    started_at: new Date(t.created_at * 1000).toISOString(),
    status: t.state,
    title: "Support ticket",
    messages: t.conversation_parts
      .filter((p) => p.author.type !== "bot")
      .map((p) => ({
        role: p.author.type === "user" ? "customer" : "staff",
        author: p.author.name,
        text: decodeHtml(p.body),
      })),
  });
}

export function fromCall(c: SalesCall): Conversation {
  const internal = new Set(c.participants.filter((p) => p.side === "internal").map((p) => p.name));
  return finish({
    id: c.call_id,
    source: "sales_call",
    source_id: c.call_id,
    account_id: c.account_id,
    language: c.language,
    started_at: new Date(c.started_at).toISOString(),
    status: "closed",
    title: c.title,
    messages: c.transcript.map((line) => ({
      role: internal.has(line.speaker) ? "staff" : "customer",
      author: line.speaker,
      text: line.text,
    })),
  });
}

export function fromThread(th: InternalThread, languageOf: (accountId: string | null) => string): Conversation {
  return finish({
    id: `slack_${th.thread_ts.replace(".", "_")}`,
    source: "internal_discussion",
    source_id: th.thread_ts,
    account_id: th.linked_account_id,
    language: languageOf(th.linked_account_id),
    started_at: new Date(Number(th.thread_ts) * 1000).toISOString(),
    status: "closed",
    title: `Team chat ${th.channel}`,
    messages: th.messages.map((m) => ({ role: "internal", author: m.user_name, text: m.text })),
  });
}

function main(): void {
  const accounts = readJson(PATHS.reference.accounts, z.array(AccountSchema));
  const languageById = new Map(accounts.map((a) => [a.id, a.language]));
  const languageOf = (id: string | null) => (id ? (languageById.get(id) ?? "unknown") : "unknown");

  const conversations = [
    ...readJson(PATHS.bronze.supportTickets, z.array(SupportTicketSchema)).map((t) => fromTicket(t, languageOf)),
    ...readJson(PATHS.bronze.salesCalls, z.array(SalesCallSchema)).map(fromCall),
    ...readJson(PATHS.bronze.internalDiscussions, z.array(InternalThreadSchema)).map((th) =>
      fromThread(th, languageOf),
    ),
  ].sort((a, b) => a.started_at.localeCompare(b.started_at) || a.id.localeCompare(b.id));

  writeJson(PATHS.silver.conversations, conversations);
  const noise = conversations.filter((c) => c.noise.is_noise).length;
  const open = conversations.filter((c) => c.status === "open").length;
  console.log(`silver: ${conversations.length} conversations (${noise} flagged as noise, ${open} open)`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
