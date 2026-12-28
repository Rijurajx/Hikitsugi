import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import path from "node:path";
import type { Item } from "../core/index.ts";

export async function connect(dir: string) {
  const client = new Client({ name: "hikitsugi", version: "1" });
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
      boards[0] ?? (await call("bb_create", { task: "Hikitsugi v1" }));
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
    // The caller holds the branch's SQLite write lock throughout this exchange.
    const pending = path.join(dir, "pending.json");
    async function publish(item: Item) {
      await call("bb_add_entries", {
        blackboard_id,
        entries: [{ type: "observation", content: JSON.stringify(item) }],
      });
      const items = await read();
      if (!items.some((r) => r.id === item.id))
        throw Error("Checkpoint unconfirmed");
      return items;
    }
    return {
      async read() {
        let items = await read();
        if (fs.existsSync(pending)) {
          const item: Item = JSON.parse(fs.readFileSync(pending, "utf8"));
          if (!items.some((r) => r.id === item.id)) items = await publish(item);
          fs.unlinkSync(pending);
        }
        return items;
      },
      close: () => client.close(),
      async append(item: Item) {
        fs.writeFileSync(pending + ".tmp", JSON.stringify(item), {
          flush: true,
          mode: 0o600,
        });
        fs.renameSync(pending + ".tmp", pending);
        await publish(item);
        fs.unlinkSync(pending);
      },
    };
  } catch (error) {
    await client.close();
    throw error;
  }
}
