/**
 * A small, read-only MCP server over the prototype's data. Run it locally and
 * connect your AI assistant to it (see README). Not hosted anywhere.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadDataset } from "@/lib/data";
import { createTools, SERVER_INSTRUCTIONS } from "./tools";

export function createServer(): McpServer {
  const server = new McpServer(
    { name: "customer-voice-prototype", version: "0.1.0" },
    { instructions: SERVER_INSTRUCTIONS },
  );
  const tools = createTools(loadDataset());
  for (const [name, tool] of Object.entries(tools)) {
    server.registerTool(
      name,
      {
        description: tool.description,
        inputSchema: tool.input.shape,
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      async (args: unknown) => {
        // Parse again here so defaults and caps apply whatever the client sends.
        const parsed = tool.input.parse(args ?? {});
        const result = (tool.run as (a: typeof parsed) => unknown)(parsed);
        return { content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }] };
      },
    );
  }
  return server;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await createServer().connect(new StdioServerTransport());
}
