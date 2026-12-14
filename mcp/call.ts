/**
 * A tiny command-line MCP client: calls one tool on the server over the real
 * MCP protocol (in process) and prints the answer. Handy to try the tools
 * without an AI assistant, and used to record the agent-run examples.
 *
 *   npm run mcp:call -- list
 *   npm run mcp:call -- top_priorities '{"area_id":"outbound-channels"}'
 *
 * Set MCP_CALL_LOG=<file> to append each call and its answer to a JSON-lines log.
 */
import { appendFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "./server";

const [tool, rawInput = "{}"] = process.argv.slice(2);
const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
await createServer().connect(serverSide);
const client = new Client({ name: "cli", version: "0.1.0" });
await client.connect(clientSide);

if (!tool || tool === "list") {
  const { tools } = await client.listTools();
  console.log(`${client.getInstructions() ?? ""}\n`);
  for (const t of tools) console.log(`${t.name}: ${t.description}\n  input: ${JSON.stringify(t.inputSchema)}\n`);
} else {
  const input = JSON.parse(rawInput) as Record<string, unknown>;
  const result = await client.callTool({ name: tool, arguments: input });
  const text = (result.content as { type: string; text?: string }[]).map((c) => c.text ?? "").join("\n");
  console.log(text);
  if (process.env.MCP_CALL_LOG)
    appendFileSync(process.env.MCP_CALL_LOG, `${JSON.stringify({ tool, input, output: text })}\n`);
}
await client.close();
