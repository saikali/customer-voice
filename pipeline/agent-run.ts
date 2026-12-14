/**
 * Runs the extraction through AI agents (for example Claude Code sub-agents)
 * instead of the API. Same prompt, same self-check, same output files as
 * `npm run extract`; only the way the model is called differs.
 *
 *   npm run agent-run -- export [--prompt extract-insights.v2] [--size 20]   writes the prompt and batches
 *   (agents answer each batch into answers-NN.json, never seeing the answer key)
 *   npm run agent-run -- import               self-checks the answers and writes gold
 *
 * If an answer breaks a rule, `import` writes retry.md with the problems.
 * An agent answers it into answers-retry.json, and `import` runs again.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { z } from "zod";
import { ConversationSchema, type Conversation, type ExtractionRecord, type Insight } from "@/lib/schemas";
import { readJson, writeJson } from "./io";
import { PATHS, ROOT } from "./paths";
import { loadPrompt, renderConversation } from "./prompt";
import { loadReference } from "./reference";
import { skipped, sortInsights, sortLog, toResult } from "./results";
import { ExtractionOutputSchema, selfCheck } from "./self-check";

const DEFAULT_PROMPT = "extract-insights.v2";
/** One folder per prompt version, so every run's raw answers are kept. */
const dirFor = (promptName: string) => join(ROOT, "data", "agent-run", promptName);
const AnswersSchema = z.record(z.string(), ExtractionOutputSchema);

const ANSWER_FORMAT = `Answer with one JSON object: each key is a conversation id, each value is
{ "is_noise": boolean, "noise_reason": string | null, "insights": [ { "quote", "summary", "product_area",
"topics", "sentiment", "severity", "flags": { "bug", "feature_request", "churn_signal" } } ] }`;

function block(c: Conversation): string {
  return `## Conversation ${c.id}\n\n\`\`\`text\n${renderConversation(c)}\n\`\`\``;
}

function exportBatches(promptName: string, size: number): void {
  const dir = dirFor(promptName);
  const reference = loadReference();
  const prompt = loadPrompt(promptName, reference.areas, reference.topics);
  const todo = readJson(PATHS.silver.conversations, z.array(ConversationSchema)).filter(
    (c) => !c.noise.is_noise && c.status === "closed",
  );
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "prompt.md"),
    `<!-- ${prompt.version} -->\n\n${prompt.system}\n\n## Answer format\n\n${ANSWER_FORMAT}\n`,
  );
  for (let i = 0; i * size < todo.length; i++) {
    const n = String(i + 1).padStart(2, "0");
    const batch = todo.slice(i * size, (i + 1) * size);
    writeFileSync(join(dir, `batch-${n}.md`), `# Batch ${n}\n\n${batch.map(block).join("\n\n")}\n`);
  }
  console.log(`Wrote prompt.md and ${Math.ceil(todo.length / size)} batches of up to ${size} to ${dir}`);
}

function importAnswers(promptName: string, model: string): void {
  const dir = dirFor(promptName);
  const reference = loadReference();
  const prompt = loadPrompt(promptName, reference.areas, reference.topics);
  const conversations = readJson(PATHS.silver.conversations, z.array(ConversationSchema));
  const read = (file: string) => AnswersSchema.parse(JSON.parse(readFileSync(join(dir, file), "utf8")));
  const first = Object.assign(
    {},
    ...readdirSync(dir)
      .filter((f) => /^answers-\d+\.json$/.test(f))
      .map(read),
  );
  const retry = existsSync(join(dir, "answers-retry.json")) ? read("answers-retry.json") : {};

  const log: ExtractionRecord[] = [];
  const insights: Insight[] = [];
  const needRetry: { c: Conversation; violations: string[] }[] = [];
  const missing: string[] = [];

  for (const c of conversations) {
    if (c.noise.is_noise) log.push(skipped(c, "skipped_noise"));
    else if (c.status === "open") log.push(skipped(c, "skipped_open"));
    else if (!first[c.id]) missing.push(c.id);
    else {
      const firstCheck = selfCheck(first[c.id], c, reference.areaIds, reference.topicIds);
      const second = retry[c.id];
      if (firstCheck.violations.length > 0 && !second) needRetry.push({ c, violations: firstCheck.violations });
      const output = firstCheck.violations.length > 0 && second ? second : first[c.id];
      const check = output === first[c.id] ? firstCheck : selfCheck(output, c, reference.areaIds, reference.topicIds);
      const result = toResult(c, {
        output,
        valid: check.valid,
        firstViolations: firstCheck.violations,
        model,
        promptVersion: prompt.version,
        usage: { input: 0, output: 0 }, // agents don't report tokens per conversation
      });
      log.push(result.record);
      insights.push(...result.insights);
    }
  }

  if (missing.length > 0) throw new Error(`No answer for ${missing.length} conversation(s): ${missing.join(", ")}`);
  if (needRetry.length > 0) {
    const text = needRetry
      .map(
        ({ c, violations }) =>
          `${block(c)}\n\nYour first answer:\n\n\`\`\`json\n${JSON.stringify(first[c.id], null, 2)}\n\`\`\`\n\nIt broke these rules:\n- ${violations.join("\n- ")}`,
      )
      .join("\n\n");
    writeFileSync(
      join(dir, "retry.md"),
      `# Retry\n\nReturn the full corrected answer for each conversation.\n\n${text}\n`,
    );
    console.log(
      `${needRetry.length} answer(s) broke a rule. Answer retry.md into answers-retry.json, then import again.`,
    );
    process.exitCode = 1;
    return;
  }
  writeJson(PATHS.gold.insights, sortInsights(insights));
  writeJson(PATHS.gold.extractionLog, sortLog(log));
  console.log(`Imported ${insights.length} insights from ${log.filter((r) => r.model).length} conversations.`);
}

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    prompt: { type: "string", default: DEFAULT_PROMPT },
    size: { type: "string", default: "20" },
    model: { type: "string", default: "claude-opus-5-5" },
  },
});
const promptName = values.prompt ?? DEFAULT_PROMPT;
if (positionals[0] === "export") exportBatches(promptName, Number(values.size));
else if (positionals[0] === "import") importAnswers(promptName, values.model ?? "claude-opus-5-5");
else console.log("Usage: npm run agent-run -- export|import [--prompt name] [--size 20] [--model id]");
