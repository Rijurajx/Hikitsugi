import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { clientNames, clients } from "../packages/cli/integrations.ts";

const root = process.cwd();
const cli = path.resolve("packages/cli/dist/main.js");
const home = fs.realpathSync(
  fs.mkdtempSync(path.join(os.tmpdir(), "hikitsugi-clients-")),
);
const cwd = path.join(home, "project");
fs.mkdirSync(cwd);
const options = {
  cwd,
  env: { ...process.env, HOME: home },
  encoding: "utf8" as const,
};
const command = (...args: string[]) =>
  execFileSync(process.execPath, [cli, ...args], options);
const read = (file: string) => fs.readFileSync(path.join(cwd, file), "utf8");

// Read each file the way its client does, not the way we wrote it.
function entry(name: (typeof clientNames)[number]): string[] {
  const body = read(clients[name].file);
  if (name === "codex") {
    assert.match(body, /^\[mcp_servers\.hikitsugi\]$/m);
    const value = (key: string) =>
      JSON.parse(body.match(new RegExp("^" + key + " = (.+)$", "m"))![1]);
    return [value("command"), ...value("args")];
  }
  const config = JSON.parse(body);
  if (name === "opencode") {
    assert.equal(config.mcp.hikitsugi.type, "local");
    return config.mcp.hikitsugi.command;
  }
  const server = (name === "zed" ? config.context_servers : config.mcpServers)
    .hikitsugi;
  if (name === "claude") {
    assert.equal(server.type, "stdio");
    assert.deepEqual(server.tools, ["*"]);
  }
  return [server.command, ...server.args];
}
async function call(
  name: (typeof clientNames)[number],
  tool: string,
  args: Record<string, unknown>,
) {
  const [program, ...rest] = entry(name);
  const client = new Client({ name, version: "1" });
  // Start elsewhere. Clients do not promise to launch servers in the project.
  await client.connect(
    new StdioClientTransport({
      command: program,
      args: rest,
      cwd: home,
      env: { HOME: home },
    }),
  );
  try {
    const response = await client.callTool({ name: tool, arguments: args });
    const text = (response.content as { text: string }[])[0].text;
    assert(!response.isError, text);
    return JSON.parse(text);
  } finally {
    await client.close();
  }
}
try {
  execFileSync("git", ["init", "-b", "main"], options);
  const manual = command("init", "--manual");
  assert.match(manual, /"mcpServers"/);
  assert.match(manual, /Cursor \(--cursor\)/);
  assert.deepEqual(fs.readdirSync(cwd).sort(), [".git", ".hikitsugi"]);

  command("init", "--copilot");
  assert(fs.existsSync(path.join(cwd, ".mcp.json")));
  command("init", "--all", "--instructions");
  for (const name of clientNames) {
    const { file } = clients[name];
    assert.equal(
      execFileSync("git", ["check-ignore", file], options).trim(),
      file,
    );
  }

  // Every client writes, then every client sees the work of all the others.
  await Promise.all(
    clientNames.map((name) =>
      call(name, "save_checkpoint", {
        task: "Shared task",
        progress: "Reported through " + name,
        next_step: "Continue elsewhere",
        idempotency_key: name,
      }),
    ),
  );
  const handovers = await Promise.all(
    clientNames.map((name) => call(name, "get_handover", {})),
  );
  for (const handover of handovers) {
    assert.equal(handover.goal, "Shared task");
    assert.deepEqual(
      handover.records.map((r: { summary: string }) => r.summary).sort(),
      clientNames.map((name) => "Reported through " + name).sort(),
    );
  }

  const rejected = (...args: string[]) => {
    const result = spawnSync(process.execPath, [cli, "init", ...args], options);
    assert.equal(result.status, 1);
    return result.stderr;
  };
  assert.match(rejected("--unknown"), /--manual for any other MCP client/);
  assert.match(rejected("--cursor", "--hooks"), /Hooks need --claude/);
  assert.match(rejected("--manual", "--cursor"), /alone/);

  // Existing settings survive setup and removal.
  const settings = path.join(cwd, ".gemini/settings.json");
  fs.writeFileSync(settings, '{"theme":"Default"}');
  assert.match(command("init", "--gemini"), /Manual merge/);
  command("uninstall", "--apply");
  assert.equal(read(".gemini/settings.json"), '{"theme":"Default"}');
  for (const name of clientNames)
    if (name !== "gemini")
      assert(!fs.existsSync(path.join(cwd, clients[name].file)), name);
  console.log("Shared one task through", clientNames.join(", "));
} finally {
  process.chdir(root);
  fs.rmSync(home, { recursive: true, force: true });
}
