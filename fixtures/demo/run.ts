import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";
import { format } from "prettier";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import {
  context,
  evaluate,
  git,
  inspect,
  clean,
} from "../../packages/core/index.ts";
import { run } from "../../packages/cli/service.ts";
import { createRequire } from "node:module";
const root = process.cwd();
const cli = path.resolve("packages/cli/dist/main.js");
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "hikitsugi-"));
process.chdir(cwd);
process.env.HOME = cwd;
git("init", "-b", "main");
const config = (worker: boolean, port = 80) =>
  fs.writeFileSync("config.json", JSON.stringify({ worker, port }));
config(false);
fs.writeFileSync(
  "worker.cjs",
  "require('node:assert')(require('./config.json').worker, 'Worker disabled')",
);
git("add", ".");
git(
  "-c",
  "user.name=Demo",
  "-c",
  "user.email=demo@example.org",
  "commit",
  "-m",
  "fixture",
);
const command = (...args: string[]) =>
  execFileSync(process.execPath, [cli, ...args], { encoding: "utf8" });
command("init");
// The writer only negotiates MCP. Inspect SQLite independently before any
// handover read could perform a catch-up scan.
git("switch", "-c", "automatic");
const idle = await session();
const second = await session();
const autoIndex = path.join(context().dir, "index.sqlite");
function observed() {
  const db = new DatabaseSync(autoIndex, { readOnly: true });
  try {
    const rows = db.prepare("SELECT body FROM autosave").all();
    assert.equal(rows.length, 1);
    return JSON.parse(String(rows[0].body)).checkpoint;
  } finally {
    db.close();
  }
}
fs.writeFileSync(".gitignore", "ignored.txt\n");
fs.writeFileSync("ignored.txt", "private");
fs.writeFileSync(".env", "SECRET=never");
fs.writeFileSync("draft.ts", "// work in progress");
const deadline = Date.now() + 20000;
while (!observed()?.files.length && Date.now() < deadline) await delay(250);
const automatic = observed();
assert.deepEqual(automatic.files, ["draft.ts"]);
assert(automatic.partial);
await idle.interrupt();
await second.interrupt();
const receiver = await session();
const received = await receiver.call("get_handover");
assert.deepEqual(received.automatic, automatic);
assert.equal(received.goal, undefined);
assert.deepEqual(received.records, []);
fs.writeFileSync("draft.ts", "// changed again");
await receiver.interrupt();
const caughtUp = JSON.parse(command("status", "--json")).automatic;
assert.notEqual(caughtUp.savedAt, automatic.savedAt);
assert.deepEqual(caughtUp.files, ["draft.ts"]);
git("add", "draft.ts");
git(
  "-c",
  "user.name=Demo",
  "-c",
  "user.email=demo@example.org",
  "commit",
  "-m",
  "save draft",
);
const committed = JSON.parse(command("status", "--json")).automatic;
assert.match(committed.summary, /HEAD/);
assert.deepEqual(committed.files, ["draft.ts"]);
for (const file of [".gitignore", "ignored.txt", ".env"]) fs.unlinkSync(file);
git("switch", "main");
assert.equal(JSON.parse(command("status", "--json")).automatic, undefined);
// Terminate the real CLI at both sides of the upstream append. Only the
// disposable process gets this preload, and the Blackboard server is real.
git("switch", "-c", "interrupted");
const prior = "preexisting.txt";
fs.writeFileSync(prior, "existing edit");
fs.writeFileSync(".gitignore", "ignored.txt\n");
const journal = path.join(context().dir, "pending.json");
for (const phase of ["before", "after"]) {
  const hook = path.join(cwd, ".hikitsugi", "interrupt.mjs");
  fs.writeFileSync(
    hook,
    `
    import fs from "node:fs"
    const rename=fs.renameSync, unlink=fs.unlinkSync
    const pending=${JSON.stringify(journal)}
    fs.renameSync=(from,to)=>{
      rename(from,to)
      if(to===pending&&"${phase}"==="before")process.kill(process.pid,"SIGKILL")
    }
    fs.unlinkSync=file=>{
      if(file===pending&&"${phase}"==="after")process.kill(process.pid,"SIGKILL")
      return unlink(file)
    }
  `,
  );
  const killed = spawnSync(process.execPath, [
    "--import",
    hook,
    cli,
    "start",
    "Interrupted " + phase,
    "--next",
    "Check retries",
  ]);
  assert.equal(killed.signal, "SIGKILL", String(killed.stderr));
  assert(fs.existsSync(journal));
  const status = JSON.parse(command("status", "--json"));
  assert.equal(status.goal, "Interrupted " + phase);
  assert.equal(status.timeline.length, phase === "before" ? 1 : 2);
  assert.equal(status.next, "Check retries");
  assert(!fs.existsSync(journal));
  assert.deepEqual(status.recovery.files, []);
}
fs.writeFileSync("jobs.ts", "// unfinished");
fs.writeFileSync("ignored.txt", "ignored");
fs.writeFileSync(".env", "SECRET=never");
config(true);
git("add", "config.json");
git(
  "-c",
  "user.name=Demo",
  "-c",
  "user.email=demo@example.org",
  "commit",
  "-m",
  "partial change",
);
const resumed = await session();
const restored = await resumed.call("get_handover");
assert.deepEqual(restored.recovery.files.sort(), ["config.json", "jobs.ts"]);
assert.match(restored.recovery.guidance, /unknown/);
assert.equal(restored.goal, "Interrupted after");
assert.equal(restored.warnings.length, 0);
fs.writeFileSync(prior, "another edit");
assert((await resumed.call("get_handover")).recovery.files.includes(prior));
await resumed.call("save_checkpoint", {
  task: restored.goal,
  progress: "Partial change inspected",
  next_step: "Run tests",
  idempotency_key: "resume",
});
assert.deepEqual((await resumed.call("get_handover")).recovery.files, []);
fs.writeFileSync("jobs.ts", "// later edit, no final save");
await resumed.interrupt();
const successor = await session();
const interrupted = await successor.call("get_handover", { budget: 200 });
assert.equal(interrupted.progress, "Partial change inspected");
assert.deepEqual(interrupted.recovery.files, ["jobs.ts"]);
assert.equal(interrupted.next, "Run tests");
await successor.close();
for (const file of [prior, "jobs.ts", "ignored.txt", ".env", ".gitignore"])
  fs.unlinkSync(file);
git("switch", "main");
assert.equal(JSON.parse(command("status", "--json")).timeline.length, 0);
async function session(file = cli, dir = cwd) {
  const client = new Client({ name: "fixture", version: "1" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: file === cli ? [cli, "mcp"] : [file],
    cwd: dir,
    env: {
      HOME: cwd,
      BLACKBOARD_MCP_OUTPUT: "json",
      CLAUDE_PROJECT_DIR: dir,
    },
  });
  await client.connect(transport);
  const tools = await client.listTools();
  assert(tools.tools.length >= 6);
  if (file === cli) {
    assert.equal(
      tools.tools.find((tool) => tool.name === "get_handover")?.annotations
        ?.readOnlyHint,
      true,
    );
    assert.equal(
      tools.tools.find((tool) => tool.name === "save_checkpoint")?.annotations
        ?.readOnlyHint,
      false,
    );
  }
  return {
    async interrupt() {
      const pid = transport.pid;
      assert(pid);
      const stopped = new Promise<void>((resolve) => {
        client.onclose = () => resolve();
      });
      process.kill(pid, "SIGKILL");
      await stopped;
    },
    close: () => client.close(),
    async call(name: string, args: Record<string, unknown> = {}) {
      const response = await client.callTool({ name, arguments: args });
      const result = (response.content as { text: string }[])[0].text;
      assert(!response.isError, result);
      return JSON.parse(result);
    },
  };
}
const test = () => spawnSync(process.execPath, ["worker.cjs"]).status;
assert.equal(test(), 1);
const a = await session();
const evidence = [{ path: "config.json", key: "worker" }];
const failure = {
  kind: "failure",
  summary: "Worker test failed with worker disabled",
  evidence,
  idempotency_key: "failure",
};
const failed = await a.call("record_memory", failure);
assert((await a.call("record_memory", failure)).duplicate);
const queue = await a.call("record_memory", {
  kind: "decision",
  summary: "Use a queue for background jobs",
  links: [failed.id],
  idempotency_key: "queue",
});
const logs = await a.call("record_memory", {
  kind: "decision",
  summary: "Keep JSON logs",
  idempotency_key: "logs",
});
const checkpoint = {
  task: "Deliver background jobs",
  progress: "Queue selected after worker test failed",
  next_step: "Test queue retries",
  links: [queue.id],
  idempotency_key: "checkpoint",
};
await a.call("save_checkpoint", checkpoint);
const dir = context().dir;
const direct = await session(
  createRequire(cli).resolve("@iqidis/blackboard-mcp"),
  dir,
);
const { blackboards } = await direct.call("bb_list");
const { entries } = await direct.call("bb_get_state", {
  blackboard_id: blackboards[0].blackboard_id,
});
assert.equal(JSON.parse(entries.at(-1).content).summary, checkpoint.progress);
await direct.close();
await a.close();
fs.unlinkSync(path.join(dir, "index.sqlite"));
const b = await session();
assert.equal(
  (await b.call("search_memory", { query: "worker" })).records.length,
  2,
);
assert.equal(
  (await b.call("explain_memory", { id: failed.id })).record.kind,
  "failure",
);
const before = await b.call("get_handover");
assert.equal(before.goal, checkpoint.task);
assert.equal(before.records.length, 4);
config(false, 81);
assert.equal((await b.call("get_handover")).warnings.length, 0);
config(true, 81);
git("add", "config.json");
const samples = [];
for (const [method, get] of Object.entries({
  repository: () => fs.readFileSync("config.json", "utf8"),
  summary: () => JSON.stringify(checkpoint),
  hikitsugi: async () => JSON.stringify(await b.call("get_handover")),
})) {
  const start = performance.now();
  const body = await get();
  samples.push({
    method,
    ms: +(performance.now() - start).toFixed(2),
    bytes: Buffer.byteLength(body),
    decisions: ["queue", "json logs"].filter((k) =>
      body.toLowerCase().includes(k),
    ).length,
    stale: body.includes("worker changed"),
  });
}
const after = await b.call("get_handover");
assert.equal(after.health.state, "Ready with warnings");
assert.equal(after.warnings.length, 3);
assert.equal(
  after.records.find((r: { summary: string }) => r.summary === "Keep JSON logs")
    .state,
  "active",
);
assert.equal(test(), 0);
await run("review", {
  id: failed.id,
  action: "invalidated",
  reason: "Worker test passed with worker enabled",
});
await b.close();
const restart = JSON.parse(command("status", "--json"));
assert.equal(restart.timeline[0].state, "invalidated");
assert.equal(
  evaluate([{ ...restart.timeline[1], state: "active", links: [queue.id] }])[0]
    .state,
  "active",
);
git("switch", "-c", "other");
assert.equal(JSON.parse(command("status", "--json")).timeline.length, 0);
git("switch", "main");
fs.unlinkSync("config.json");
assert(evaluate(before.records).some((r) => r.warning.includes("unavailable")));
fs.writeFileSync(".gitignore", "ignored.txt");
fs.writeFileSync("ignored.txt", "private");
fs.symlinkSync("worker.cjs", "link");
assert.throws(() => inspect({ path: "ignored.txt" }));
assert.throws(() => inspect({ path: "../worker.cjs" }));
assert(!inspect({ path: "link" }).fingerprint);
assert.equal(clean("password=PLANTED_SECRET"), "[redacted]");
assert.equal(clean("user@example.org"), "[redacted]");
const secret = {
  kind: "preference",
  summary: "token=PLANTED_SECRET",
  idempotency_key: "secret",
};
await run("record_memory", secret);
assert(!command("export").includes("PLANTED_SECRET"));
const conflict = await run("record_memory", {
  kind: "decision",
  summary: "Avoid queue",
  conflicts_with: [queue.id],
  idempotency_key: "counter",
});
assert("id" in conflict);
assert(command("status").includes("Conflicting report"));
const backup = path.join(cwd, "backup");
fs.cpSync(dir, backup, { recursive: true });
await run("review", {
  id: conflict.id,
  action: "archived",
  reason: "withdrawn",
});
fs.rmSync(dir, { recursive: true });
fs.cpSync(backup, dir, { recursive: true });
assert(command("status").includes("Conflicting report"));
const writers = await Promise.all([session(), session()]);
try {
  await Promise.all(
    writers.map((client, i) =>
      client.call("record_memory", {
        kind: "task",
        summary: "Concurrent " + i,
        idempotency_key: "parallel" + i,
      }),
    ),
  );
  assert.equal(
    (await writers[0].call("search_memory", { query: "Concurrent" })).records
      .length,
    2,
  );
} finally {
  await Promise.all(writers.map((client) => client.close()));
}
const handover = {
  goal: before.goal,
  progress: before.progress,
  next: before.next,
  records: before.records.map((row: (typeof restart.timeline)[number]) => ({
    id: row.id,
    summary: row.summary,
    evidence: row.evidence,
    links: row.links,
    state: row.state,
  })),
};
// The website shows these stages as the product words them.
type Handover = {
  health: { state: string; attention: { records?: string[] }[] };
};
const stage = ({ health }: Handover, rows: typeof restart.timeline) => ({
  state: health.state,
  attention: health.attention.filter((item) => item.records?.length),
  notes: [failed.id, queue.id, logs.id].map((id) => {
    const { summary, state } = rows.find((r: { id: string }) => r.id === id);
    return { summary, state };
  }),
});
const stages = {
  before: stage(before, before.records),
  changed: stage(after, after.records),
  reviewed: stage(restart, restart.timeline),
};
assert.equal(stages.changed.attention.length, 1);
const output = {
  handover,
  stages,
  samples,
  environment: [os.platform(), os.arch(), os.cpus()[0].model, process.version],
  goal: before.goal,
  next: before.next,
  progress: before.progress,
  warnings: after.warnings,
  review: restart.timeline[0].reason,
};
console.log(output.samples);
// Timings vary between runs. Anything else that moves means the website is
// showing an older product, so CI stops until the new recording is committed.
const recorded = path.join(root, "fixtures/demo/results.json");
const lasting = (value: object) =>
  JSON.stringify({ ...value, samples: undefined, environment: undefined });
if (
  lasting(JSON.parse(fs.readFileSync(recorded, "utf8"))) !== lasting(output)
) {
  console.log("The recorded demo was out of date and has been rewritten.");
  assert(!process.env.CI, "Commit fixtures/demo/results.json from pnpm demo");
}
fs.writeFileSync(
  recorded,
  await format(JSON.stringify(output), { parser: "json" }),
);
process.chdir(root);
fs.rmSync(cwd, { recursive: true, force: true });
