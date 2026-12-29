import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { format } from "prettier";
import { context, hash } from "../../packages/core/index.ts";
import { LIMIT } from "../../packages/cli/board.ts";
import { run } from "../../packages/cli/service.ts";
import {
  behaviours,
  detect,
  detections,
  repository,
  save,
} from "./scenarios.ts";

// node fixtures/bench/run.ts           run everything and rewrite results.json
// node fixtures/bench/run.ts --check   scenarios only, for CI
const root = process.cwd();
const cli = path.resolve("packages/cli/dist/main.js");
const results = path.resolve("fixtures/bench/results.json");
const total = detections.length + behaviours.length;

async function scenario(i: number) {
  const cwd = repository();
  const start = performance.now();
  const spent = () => Math.round(performance.now() - start);
  try {
    if (i < detections.length) {
      const item = detections[i];
      const wanted = item.facts.filter((f) => f.review).map((f) => f.name);
      const names = new Set(item.facts.map((f) => f.name));
      const found = await detect(item);
      const flagged = found.flagged.filter((name) => names.has(name));
      const correct =
        JSON.stringify(flagged.slice().sort()) ===
        JSON.stringify(wanted.slice().sort());
      return {
        category: item.category,
        title: item.title,
        setup: item.setup,
        expected: wanted.length ? "Review: " + wanted.join(", ") : "No review",
        actual: flagged.length ? "Review: " + flagged.join(", ") : "No review",
        outcome: correct ? "pass" : "miss",
        note: item.note,
        ms: spent(),
        score: { records: names.size, wanted, flagged, git: found.git },
      };
    }
    const { check, ...item } = behaviours[i - detections.length];
    try {
      await check();
      return { ...item, actual: "As expected", outcome: "pass", ms: spent() };
    } catch (error) {
      const actual = (error as Error).message.slice(0, 400);
      return { ...item, actual, outcome: "fail", ms: spent() };
    }
  } finally {
    process.chdir(root);
    fs.rmSync(cwd, { recursive: true, force: true });
  }
}
type Result = Awaited<ReturnType<typeof scenario>>;

// Each shard is a process, because a scenario changes the working directory.
const shard = process.argv.indexOf("--shard");
if (shard > 0) {
  const [index, count] = process.argv[shard + 1].split("/").map(Number);
  for (let i = index; i < total; i += count)
    console.log(JSON.stringify([i, await scenario(i)]));
  process.exit();
}
const count = Math.min(6, Math.max(2, os.availableParallelism() - 2));
const scenarios: Result[] = [];
await Promise.all(
  Array.from({ length: count }, async (_, i) => {
    const child = spawn(
      process.execPath,
      [import.meta.filename, "--shard", i + "/" + count],
      { stdio: ["ignore", "pipe", "inherit"] },
    );
    let output = "";
    for await (const chunk of child.stdout) output += chunk;
    for (const line of output.trim().split("\n")) {
      const [at, result] = JSON.parse(line);
      scenarios[at] = result;
    }
  }),
);
assert.equal(scenarios.filter(Boolean).length, total, "A shard stopped early");
for (const item of scenarios)
  if (item.outcome !== "pass")
    console.log(item.outcome.toUpperCase(), item.title, "·", item.actual);

// Known misses carry a note that explains them. Anything else is a regression.
const broken = scenarios.filter(
  (item) =>
    item.outcome === "fail" ||
    (item.outcome === "miss") !== !!("note" in item && item.note),
);
assert.deepEqual(
  broken.map((item) => item.title),
  [],
  "Unexpected results",
);
console.log(
  scenarios.filter((item) => item.outcome === "pass").length +
    " of " +
    total +
    " scenarios match their labels",
);
if (process.argv.includes("--check")) process.exit();

function tally(pick: (score: NonNullable<Score>) => string[]) {
  const sum = { right: 0, wrong: 0, missed: 0, quiet: 0 };
  for (const item of scenarios) {
    if (!("score" in item) || !item.score) continue;
    const flagged = pick(item.score);
    const { wanted, records } = item.score;
    const right = flagged.filter((name) => wanted.includes(name)).length;
    sum.right += right;
    sum.wrong += flagged.length - right;
    sum.missed += wanted.length - right;
    sum.quiet += records - flagged.length - (wanted.length - right);
  }
  return sum;
}
type Score = Extract<Result, { score: unknown }>["score"];
const detection = [
  { method: "Notes alone", ...tally(() => []) },
  { method: "Notes and a Git diff", ...tally((score) => score.git) },
  { method: "Hikitsugi", ...tally((score) => score.flagged) },
];

const at = (values: number[], share: number) => {
  const sorted = values.slice().sort((a, b) => a - b);
  return +sorted[Math.ceil(sorted.length * share) - 1].toFixed(1);
};
async function time(samples: number, task: (i: number) => unknown) {
  const values = [];
  for (let i = 0; i < samples; i++) {
    const start = performance.now();
    await task(i);
    values.push(performance.now() - start);
  }
  return { samples, p50: at(values, 0.5), p95: at(values, 0.95) };
}

// A deterministic project history: failures and settings cite files, decisions
// build on earlier records, and every tenth record is a checkpoint.
function history(size: number) {
  let seed = 7;
  const random = (n: number) =>
    (seed = (seed * 48271) % 2147483647) % Math.max(1, n);
  const { commit } = context();
  const items: { id: string; kind: string; summary: string }[] = [];
  for (let i = 0; i < size; i++) {
    const kind =
      i % 10 === 9 ? "checkpoint" : i % 3 === 0 ? "failure" : "decision";
    const cites = kind !== "decision";
    items.push({
      id: hash("history" + i).slice(0, 20),
      kind,
      summary: `Record ${i} explains one choice about module ${i % 60} in the project`,
      ...(kind === "checkpoint"
        ? { next_step: "Continue module " + (i % 60) }
        : {}),
      task: "Module " + (i % 60),
      links: i && !cites ? [items[i - 1 - random(Math.min(i, 8))].id] : [],
      conflicts_with: [],
      evidence: cites
        ? [
            {
              path: `src/module${i % 60}.json`,
              key: "version",
              fingerprint: hash("1"),
            },
          ]
        : [],
      time: new Date(Date.UTC(2026, 0, 1) + i * 6e5).toISOString(),
      commit,
      source: "agent report",
      state: "active",
    } as (typeof items)[number]);
  }
  return items;
}
async function measure(size: number) {
  const cwd = repository();
  for (let i = 0; i < 60; i++)
    fs.writeFileSync(`src/module${i}.json`, JSON.stringify({ version: 1 }));
  await save("record_memory", { kind: "fix", summary: "Template" });
  // Fill the board in the upstream file format. Saving one by one would take
  // hours at the largest size and is measured separately below.
  const file = fs.globSync(
    path.join(context().dir, ".blackboard/*/state.json"),
  )[0];
  const state = JSON.parse(fs.readFileSync(file, "utf8"));
  const [template] = state.entries;
  state.entries = history(size).map((item, i) => ({
    ...template,
    id: "e" + (i + 1),
    content: JSON.stringify(item),
  }));
  fs.writeFileSync(file, JSON.stringify(state, null, 2));
  const client = new Client({ name: "bench", version: "1" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [cli, "mcp"],
    cwd,
    env: { HOME: cwd },
  });
  await client.connect(transport);
  const call = async (name: string, args: object = {}) => {
    const response = await client.callTool({ name, arguments: { ...args } });
    const { text } = (response.content as { text: string }[])[0];
    assert(!response.isError, text);
    return text;
  };
  try {
    let body = await call("get_handover");
    assert.equal(JSON.parse(body).warningCount, 0);
    const handover = await time(20, async () => {
      body = await call("get_handover");
    });
    fs.writeFileSync("src/module6.json", JSON.stringify({ version: 2 }));
    const flagged = JSON.parse(await call("get_handover"));
    assert(flagged.warningCount > 0);
    const saving = await time(size >= LIMIT ? 0 : 5, (i) =>
      call("save_checkpoint", {
        task: "Measure",
        progress: "Sample " + i,
        next_step: "Continue",
        idempotency_key: "sample" + i,
      }),
    ).catch(() => null);
    const rss = Number(
      execFileSync("ps", ["-o", "rss=", "-p", String(transport.pid)], {
        encoding: "utf8",
      }),
    );
    const stored = fs
      .readdirSync(context().dir, { recursive: true, encoding: "utf8" })
      .map((name) => fs.statSync(path.join(context().dir, name)))
      .filter((stat) => stat.isFile())
      .reduce((sum, stat) => sum + stat.size, 0);
    return {
      records: size,
      handover,
      saving,
      responseKB: +(Buffer.byteLength(body) / 1024).toFixed(1),
      everythingKB: +(
        Buffer.byteLength(JSON.stringify(history(size))) / 1024
      ).toFixed(1),
      flagged: flagged.warningCount,
      storedMB: +(stored / 1048576).toFixed(2),
      memoryMB: Math.round(rss / 1024),
    };
  } finally {
    await client.close();
    process.chdir(root);
    fs.rmSync(cwd, { recursive: true, force: true });
  }
}
const cwd = repository();
for (let i = 0; i < 30; i++)
  fs.writeFileSync(`src/edit${i}.ts`, "export {};\n");
await save("save_checkpoint", {
  task: "Measure",
  progress: "Ready",
  next_step: "Continue",
});
const cold = await time(20, () =>
  execFileSync(process.execPath, [cli, "status", "--json"]),
);
const autosave = await time(20, () => run("autosave"));
process.chdir(root);
fs.rmSync(cwd, { recursive: true, force: true });
const scale = [];
for (const size of [100, 1000, LIMIT - 10]) scale.push(await measure(size));

const version = (name: string) =>
  JSON.parse(fs.readFileSync(name, "utf8")).version;
const output = {
  measuredAt: new Date().toISOString().slice(0, 10),
  environment: {
    hikitsugi: version("packages/cli/package.json"),
    blackboard: JSON.parse(fs.readFileSync("packages/cli/package.json", "utf8"))
      .dependencies["@iqidis/blackboard-mcp"],
    node: process.version,
    system: os.platform() + " " + os.arch(),
    processor: os.cpus()[0].model,
    memoryGB: Math.round(os.totalmem() / 2 ** 30),
  },
  detection,
  latency: { cold, autosave },
  scale,
  scenarios,
};
console.table(detection);
console.table(
  scale.map((s) => ({ ...s, handover: s.handover.p50, saving: s.saving?.p50 })),
);
console.log({ cold, autosave });
fs.writeFileSync(
  results,
  await format(JSON.stringify(output), { parser: "json" }),
);
