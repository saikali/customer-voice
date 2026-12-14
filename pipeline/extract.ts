/**
 * Silver to gold: sends each closed, non-noise conversation to Claude and
 * stores the insights it finds. Run with `npm run extract`.
 *
 * - Runs by hand, once. The app only reads the saved output: no live LLM calls.
 * - Resumable: a conversation already extracted with the same prompt version
 *   and content is skipped, so a crash or a new conversation costs little.
 * - Options: `--limit N` to try a few conversations first, `--dry-run` to print
 *   the request without calling the API, `--prompt <name>` to pick a prompt file.
 */
import { existsSync } from "node:fs";
import { parseArgs } from "node:util";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import {
  ConversationSchema,
  ExtractionRecordSchema,
  InsightSchema,
  type Conversation,
  type ExtractionRecord,
  type Insight,
} from "@/lib/schemas";
import { readJson, writeJson } from "./io";
import { PATHS } from "./paths";
import { loadPrompt, renderConversation, type PromptFile } from "./prompt";
import { loadReference } from "./reference";
import { skipped, sortInsights, sortLog, toResult } from "./results";
import { ExtractionOutputSchema, selfCheck } from "./self-check";

const DEFAULT_PROMPT = "extract-insights.v2";
const CONCURRENCY = 4;
const MAX_TOKENS = 16_000;
/** USD per million tokens for the default model, as published in late 2026. Used only for the cost estimate. */
const PRICE_PER_MTOK = { input: 4, output: 20 };

const client = new Anthropic();

interface CallResult {
  output: z.infer<typeof ExtractionOutputSchema>;
  content: Anthropic.Beta.BetaContentBlock[];
  inputTokens: number;
  outputTokens: number;
  model: string;
}

async function callModel(prompt: PromptFile, messages: Anthropic.Beta.BetaMessageParam[]): Promise<CallResult> {
  const response = await client.beta.messages.parse({
    model: prompt.model,
    max_tokens: MAX_TOKENS,
    // If the model declines, the API retries on a fallback model in the same call.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: prompt.effort, format: betaZodOutputFormat(ExtractionOutputSchema) },
    system: prompt.system,
    messages,
  });
  if (response.stop_reason === "refusal") throw new Error("The model declined this conversation");
  if (response.stop_reason === "max_tokens") throw new Error("The answer was cut off at max_tokens");
  if (!response.parsed_output) throw new Error("The answer did not match the output schema");
  return {
    output: response.parsed_output,
    content: response.content,
    inputTokens: response.usage.input_tokens,
    outputTokens: response.usage.output_tokens,
    model: response.model,
  };
}

/** One conversation: ask, self-check, retry once with the problems if needed, keep what passes. */
async function extractOne(
  conversation: Conversation,
  prompt: PromptFile,
  reference: ReturnType<typeof loadReference>,
): Promise<{ record: ExtractionRecord; insights: Insight[] }> {
  const base = {
    conversation_id: conversation.id,
    content_hash: conversation.content_hash,
    prompt_version: prompt.version,
  };
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: renderConversation(conversation) }];

  try {
    const first = await callModel(prompt, messages);
    let usage = { input: first.inputTokens, output: first.outputTokens };
    let check = selfCheck(first.output, conversation, reference.areaIds, reference.topicIds);
    let output = first.output;
    const firstViolations = check.violations;

    if (check.violations.length > 0) {
      // Hand the answer back unchanged (thinking blocks included) and ask for a corrected one.
      messages.push({ role: "assistant", content: first.content });
      messages.push({
        role: "user",
        content: `Your answer broke these rules:\n- ${check.violations.join("\n- ")}\n\nReturn the full corrected answer.`,
      });
      const second = await callModel(prompt, messages);
      usage = { input: usage.input + second.inputTokens, output: usage.output + second.outputTokens };
      output = second.output;
      check = selfCheck(second.output, conversation, reference.areaIds, reference.topicIds);
    }

    return toResult(conversation, {
      output,
      valid: check.valid,
      firstViolations,
      model: first.model,
      promptVersion: prompt.version,
      usage,
    });
  } catch (error) {
    const message = error instanceof Anthropic.APIError ? `API ${error.status}: ${error.message}` : String(error);
    return {
      record: {
        ...base,
        status: "failed",
        model: null,
        insight_count: 0,
        first_try_violations: [],
        retried: false,
        dropped: 0,
        input_tokens: 0,
        output_tokens: 0,
        error: message,
      },
      insights: [],
    };
  }
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      limit: { type: "string" },
      "dry-run": { type: "boolean", default: false },
      prompt: { type: "string", default: DEFAULT_PROMPT },
    },
  });
  const reference = loadReference();
  const prompt = loadPrompt(values.prompt ?? DEFAULT_PROMPT, reference.areas, reference.topics);
  const conversations = readJson(PATHS.silver.conversations, z.array(ConversationSchema));

  const log = new Map<string, ExtractionRecord>(
    existsSync(PATHS.gold.extractionLog)
      ? readJson(PATHS.gold.extractionLog, z.array(ExtractionRecordSchema)).map((r) => [r.conversation_id, r])
      : [],
  );
  let insights: Insight[] = existsSync(PATHS.gold.insights)
    ? readJson(PATHS.gold.insights, z.array(InsightSchema))
    : [];

  const isDone = (c: Conversation) => {
    const r = log.get(c.id);
    return (
      r !== undefined &&
      r.status !== "failed" &&
      r.prompt_version === prompt.version &&
      r.content_hash === c.content_hash
    );
  };

  for (const c of conversations) {
    if (c.noise.is_noise) log.set(c.id, skipped(c, "skipped_noise"));
    else if (c.status === "open") log.set(c.id, skipped(c, "skipped_open"));
  }
  const todo = conversations.filter((c) => !c.noise.is_noise && c.status === "closed" && !isDone(c));
  const batch = values.limit ? todo.slice(0, Number(values.limit)) : todo;

  if (values["dry-run"]) {
    console.log(`Prompt ${prompt.version}, model ${prompt.model}, effort ${prompt.effort}`);
    console.log(`${batch.length} conversation(s) to extract. First request:\n`);
    console.log(
      `--- system ---\n${prompt.system}\n\n--- user ---\n${batch[0] ? renderConversation(batch[0]) : "(none)"}`,
    );
    return;
  }

  const save = () => {
    writeJson(PATHS.gold.insights, sortInsights(insights));
    writeJson(PATHS.gold.extractionLog, sortLog(log.values()));
  };

  console.log(`Extracting ${batch.length} conversation(s) with ${prompt.version} on ${prompt.model}...`);
  let done = 0;
  const queue = [...batch];
  const worker = async () => {
    for (let c = queue.shift(); c; c = queue.shift()) {
      const result = await extractOne(c, prompt, reference);
      insights = insights.filter((i) => i.conversation_id !== c.id).concat(result.insights);
      log.set(c.id, result.record);
      done++;
      const r = result.record;
      console.log(
        `[${done}/${batch.length}] ${c.id}: ${r.status}, ${r.insight_count} insight(s)${r.retried ? ", retried" : ""}${r.error ? `, ${r.error}` : ""}`,
      );
      if (done % 10 === 0) save();
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  save();

  const records = [...log.values()];
  const tokens = records.reduce((t, r) => ({ in: t.in + r.input_tokens, out: t.out + r.output_tokens }), {
    in: 0,
    out: 0,
  });
  const cost = (tokens.in * PRICE_PER_MTOK.input + tokens.out * PRICE_PER_MTOK.output) / 1_000_000;
  const failed = records.filter((r) => r.status === "failed").length;
  console.log(
    `\nDone. ${insights.length} insights in gold. ${failed} failed. ` +
      `Tokens so far: ${tokens.in} in, ${tokens.out} out (about $${cost.toFixed(2)}).`,
  );
  if (failed > 0) {
    console.log("Run `npm run extract` again to retry the failed ones.");
    process.exitCode = 1;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
