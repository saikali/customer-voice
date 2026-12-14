/**
 * Records the "Ask in your AI assistant" examples shown in the app: Claude
 * answers three questions using the real MCP server (in process, same tools a
 * visitor would run locally). Run once with `npm run record-mcp`.
 *
 * `npm run record-mcp -- --import <dir>` builds the same file from an agent
 * run instead: for question n, `q<n>.calls.jsonl` (written by `npm run mcp:call`
 * with MCP_CALL_LOG set) and `q<n>.answer.md`.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import Anthropic from "@anthropic-ai/sdk";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "../mcp/server";
import { McpRecordingSchema, type McpRecording } from "@/lib/schemas";
import { writeJson } from "./io";
import { PATHS } from "./paths";

const MODEL = "claude-opus-5-5";
const MAX_TURNS = 8;
const PREVIEW_CHARS = 1200;

export const QUESTIONS = [
  "What should we fix first in outbound channels, and why?",
  "What changed in customer feedback over the last three months?",
  "Which customers are signalling they might leave, and what are they saying? Quote them.",
] as const;

const SYSTEM = `You are a product analyst's assistant with access to a customer-feedback MCP server.
Answer in plain language, in at most 150 words, with short bullets where they help.
Ground every claim in tool results, quote customers verbatim, and cite conversation ids in brackets.`;

/** Long tool answers are shortened for display. */
const preview = (text: string) => (text.length > PREVIEW_CHARS ? `${text.slice(0, PREVIEW_CHARS)}\n…` : text);

/** Builds the recordings from an agent run's call logs and answers. */
function importRun(dir: string, model: string): McpRecording[] {
  return QUESTIONS.map((question, i) => {
    const calls = readFileSync(join(dir, `q${i + 1}.calls.jsonl`), "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as { tool: string; input: Record<string, unknown>; output: string });
    return McpRecordingSchema.parse({
      question,
      model,
      recorded_on: new Date().toISOString().slice(0, 10),
      steps: calls.map((c) => ({ tool: c.tool, input: c.input, output_preview: preview(c.output) })),
      answer: readFileSync(join(dir, `q${i + 1}.answer.md`), "utf8").trim(),
    });
  });
}

async function connect(): Promise<{ client: Client; instructions: string }> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await createServer().connect(serverSide);
  const client = new Client({ name: "recorder", version: "0.1.0" });
  await client.connect(clientSide);
  return { client, instructions: client.getInstructions() ?? "" };
}

async function record(
  anthropic: Anthropic,
  mcp: Client,
  instructions: string,
  question: string,
): Promise<McpRecording> {
  const { tools } = await mcp.listTools();
  const apiTools: Anthropic.Beta.BetaTool[] = tools.map((t) => ({
    name: t.name,
    description: t.description ?? "",
    input_schema: t.inputSchema as Anthropic.Beta.BetaTool.InputSchema,
  }));
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: question }];
  const steps: McpRecording["steps"] = [];

  for (let turn = 0; turn < MAX_TURNS; turn++) {
    const response = await anthropic.beta.messages.create({
      model: MODEL,
      max_tokens: 16_000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium" },
      system: `${SYSTEM}\n\nServer guide:\n${instructions}`,
      tools: apiTools,
      messages,
    });
    if (response.stop_reason === "refusal") throw new Error(`Declined: ${question}`);
    // Hand the assistant turn back unchanged, thinking blocks included.
    messages.push({ role: "assistant", content: response.content });

    const calls = response.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    if (calls.length === 0) {
      const answer = response.content
        .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
        .map((b) => b.text)
        .join("\n")
        .trim();
      return McpRecordingSchema.parse({
        question,
        model: response.model,
        recorded_on: new Date().toISOString().slice(0, 10),
        steps,
        answer,
      });
    }

    const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
    for (const call of calls) {
      const result = await mcp.callTool({ name: call.name, arguments: call.input as Record<string, unknown> });
      const text = (result.content as { type: string; text?: string }[]).map((c) => c.text ?? "").join("\n");
      steps.push({
        tool: call.name,
        input: call.input as Record<string, unknown>,
        output_preview: preview(text),
      });
      results.push({ type: "tool_result", tool_use_id: call.id, content: text, is_error: Boolean(result.isError) });
    }
    messages.push({ role: "user", content: results });
  }
  throw new Error(`No answer after ${MAX_TURNS} turns: ${question}`);
}

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { import: { type: "string" }, model: { type: "string", default: MODEL } } });
  if (values.import) {
    const recordings = importRun(values.import, values.model ?? MODEL);
    writeJson(PATHS.gold.mcpRecordings, recordings);
    console.log(`Imported ${recordings.length} recordings from ${values.import}`);
    return;
  }
  const anthropic = new Anthropic();
  const { client, instructions } = await connect();
  const recordings: McpRecording[] = [];
  for (const question of QUESTIONS) {
    console.log(`Asking: ${question}`);
    const r = await record(anthropic, client, instructions, question);
    console.log(`  ${r.steps.length} tool call(s): ${r.steps.map((s) => s.tool).join(", ")}`);
    recordings.push(r);
  }
  writeJson(PATHS.gold.mcpRecordings, recordings);
  await client.close();
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
