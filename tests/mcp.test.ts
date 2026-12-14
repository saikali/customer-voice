import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { beforeAll, describe, expect, it } from "vitest";
import { createServer } from "../mcp/server";
import { LIMITS } from "../mcp/tools";

let client: Client;

const call = async (name: string, args: Record<string, unknown> = {}) => {
  const result = await client.callTool({ name, arguments: args });
  const first = (result.content as { type: string; text: string }[])[0];
  return JSON.parse(first?.text ?? "null");
};

beforeAll(async () => {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await createServer().connect(serverSide);
  client = new Client({ name: "test", version: "0" });
  await client.connect(clientSide);
});

describe("MCP server", () => {
  it("exposes only read-only tools and a guide text", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      "about_dataset",
      "accounts_at_risk",
      "find_insights",
      "get_conversation",
      "list_areas_and_topics",
      "top_priorities",
      "what_changed",
    ]);
    expect(tools.every((t) => t.annotations?.readOnlyHint)).toBe(true);
    expect(client.getInstructions()).toContain("primary topic");
  });

  it("applies the default list size and caps larger requests", async () => {
    expect((await call("find_insights")).returned).toBe(LIMITS.insights.default);
    await expect(client.callTool({ name: "find_insights", arguments: { limit: 500 } })).resolves.toMatchObject({
      isError: true,
    });
  });

  it("rejects unknown ids with a pointer to the right tool", async () => {
    expect((await call("top_priorities", { area_id: "nope" })).error).toContain("list_areas_and_topics");
  });

  it("returns quotes that exist in the cited conversation", async () => {
    const { insights } = await call("find_insights", { topic_id: "emails-in-spam", limit: 3 });
    for (const insight of insights) {
      const conversation = await call("get_conversation", { conversation_id: insight.conversation_id });
      const text = conversation.messages.map((m: { text: string }) => m.text).join("\n");
      expect(text.replace(/\s+/g, " ")).toContain(insight.quote.replace(/\s+/g, " "));
    }
  });

  it("names the accounts behind churn signals and keeps those already gone apart", async () => {
    const result = await call("accounts_at_risk", { limit: 25 });
    const current = result.still_customers.accounts;
    const gone = result.already_gone.accounts;
    expect(current.length + gone.length).toBe(result.accounts_with_signal);
    expect(
      current.every((r: { account: { lifecycle_stage: string } }) => r.account.lifecycle_stage !== "churned"),
    ).toBe(true);
    expect(gone.every((r: { account: { lifecycle_stage: string } }) => r.account.lifecycle_stage === "churned")).toBe(
      true,
    );
    for (const row of [...current, ...gone]) expect(row.account.name).toBeTruthy();
  });
});
