/**
 * The raw shapes of each source, as landed by a sync tool. Only the fields
 * the normalize step reads are declared; anything else passes through.
 */
import { z } from "zod";

export const SupportTicketSchema = z.object({
  id: z.string(),
  state: z.enum(["open", "closed"]),
  created_at: z.number(),
  contact: z.object({ name: z.string(), account_id: z.string().nullable() }),
  conversation_parts: z.array(
    z.object({
      author: z.object({ type: z.enum(["user", "admin", "bot"]), name: z.string() }),
      body: z.string(),
    }),
  ),
});

export const SalesCallSchema = z.object({
  call_id: z.string(),
  title: z.string(),
  account_id: z.string(),
  started_at: z.string(),
  language: z.string(),
  participants: z.array(z.object({ name: z.string(), side: z.enum(["internal", "external"]) })),
  transcript: z.array(z.object({ speaker: z.string(), text: z.string() })),
});

export const InternalThreadSchema = z.object({
  channel: z.string(),
  thread_ts: z.string(),
  linked_account_id: z.string().nullable(),
  messages: z.array(z.object({ user_name: z.string(), text: z.string() })),
});

export type SupportTicket = z.infer<typeof SupportTicketSchema>;
export type SalesCall = z.infer<typeof SalesCallSchema>;
export type InternalThread = z.infer<typeof InternalThreadSchema>;
