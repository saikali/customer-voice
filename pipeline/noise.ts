/**
 * Deterministic noise rules, applied at intake. Cheap, explainable, and they
 * keep obvious junk away from the LLM. Off-topic messages are harder to spot
 * with rules, so those are left to the extraction step.
 */
import type { Conversation } from "@/lib/schemas";

/** Phrases that only appear in machine-sent email, in the languages of the dataset. */
const AUTOMATED_PATTERNS: readonly RegExp[] = [
  /\b(i am|i.m) out of (the )?office\b/i,
  /automated message/i,
  /do not reply/i,
  /delivery status notification/i,
  /unsubscribe \|/i,
  /^invitation:/i,
  /your password was changed/i,
  /\bje suis absent\b/i,
  /\bik ben afwezig\b/i,
  /\bnicht im büro\b/i,
  /\bfuera de la oficina\b/i,
];

const MIN_CUSTOMER_WORDS = 3;

type Messages = Conversation["messages"];

export function detectNoise(messages: Messages): Conversation["noise"] {
  const fromCustomer = messages.filter((m) => m.role !== "staff");
  const text = fromCustomer
    .map((m) => m.text)
    .join(" ")
    .trim();

  // A single automated message with no human follow-up.
  if (fromCustomer.length === 1 && AUTOMATED_PATTERNS.some((p) => p.test(text))) {
    return { is_noise: true, reason: "automated" };
  }
  const words = text.split(/\s+/).filter((w) => /\p{L}/u.test(w));
  if (words.length < MIN_CUSTOMER_WORDS) {
    return { is_noise: true, reason: "empty" };
  }
  return { is_noise: false, reason: null };
}
