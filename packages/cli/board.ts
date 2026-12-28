import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fileURLToPath } from "node:url";
import type { Item } from "../core/index.ts";

export async function connect(dir: string) {
  const client = new Client({ name: "continuum", version: "1" });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [fileURLToPath(import.meta.resolve("@iqidis/blackboard-mcp"))],
      cwd: dir,
      env: { CLAUDE_PROJECT_DIR: dir, BLACKBOARD_MCP_OUTPUT: "json" },
    }),
  );
  async function call(name: string, args: Record<string, unknown> = {}) {
    const response = await client.callTool({ name, arguments: args });
    const data = JSON.parse((response.content as { text: string }[])[0].text);
    if (data.error || response.isError)
      throw Error("Blackboard rejected " + name);
    return data;
  }
  try {
    const boards = (await call("bb_list")).blackboards;
    const { blackboard_id } =
      boards[0] ?? (await call("bb_create", { task: "Continuum v1" }));
    if (!/^[a-f0-9]{8}$/.test(blackboard_id) || boards.length > 1)
      throw Error("Unexpected Blackboard directory");
    async function read(): Promise<Item[]> {
      const { entries } = await call("bb_get_state", {
        blackboard_id,
        max_entries: 501,
      });
      if (entries.length > 500) throw Error("Board exceeds 500 records");
      return entries.map((e: { content: string }) => JSON.parse(e.content));
    }
    return {
      read,
      close: () => client.close(),
      async append(item: Item) {
        await call("bb_add_entries", {
          blackboard_id,
          entries: [{ type: "observation", content: JSON.stringify(item) }],
        });
        if (!(await read()).some((r) => r.id === item.id))
          throw Error("Checkpoint unconfirmed");
      },
    };
  } catch (error) {
    await client.close();
    throw error;
  }
}
