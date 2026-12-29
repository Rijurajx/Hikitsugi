import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import path from "node:path";
import type { Item } from "../core/index.ts";

// Blackboard rewrites its whole state file on each save and Hikitsugi rereads it.
// fixtures/bench measures what that costs as a board grows.
export const LIMIT = 5000;

export async function connect(dir: string, known: () => Item[]) {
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
    // Upstream skips a state file it cannot parse, which looks like an empty
    // board. Set it aside and restore the reports from the local index.
    const store = path.join(dir, ".blackboard");
    const damaged =
      !boards.length &&
      fs.existsSync(store) &&
      fs
        .readdirSync(store)
        .some((id) => fs.existsSync(path.join(store, id, "state.json")));
    const restore = damaged ? known() : [];
    if (damaged) fs.renameSync(store, store + ".damaged-" + Date.now());
    const { blackboard_id } =
      boards[0] ?? (await call("bb_create", { task: "Hikitsugi v1" }));
    if (!/^[a-f0-9]{8}$/.test(blackboard_id) || boards.length > 1)
      throw Error("Unexpected Blackboard directory");
    async function read(): Promise<Item[]> {
      const { entries } = await call("bb_get_state", {
        blackboard_id,
        max_entries: LIMIT + 1,
      });
      if (entries.length > LIMIT)
        throw Error("Board exceeds " + LIMIT + " records");
      unreadable = 0;
      return entries.flatMap((e: { content: string }) => {
        try {
          const item = JSON.parse(e.content);
          if (
            typeof item.id === "string" &&
            Array.isArray(item.links) &&
            Array.isArray(item.evidence)
          )
            return [item];
        } catch {
          // Count it below. One bad entry must not hide the others.
        }
        unreadable++;
        return [];
      });
    }
    let unreadable = 0;
    if (restore.length)
      await call("bb_add_entries", {
        blackboard_id,
        entries: restore.map((item) => ({
          type: "observation",
          content: JSON.stringify(item),
        })),
      });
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
      unreadable: () => unreadable,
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
