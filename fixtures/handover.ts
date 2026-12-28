import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { git } from "../packages/core/index.ts";
import { run } from "../packages/cli/service.ts";

// Follows a live handover from Claude Code to the Kiro app on 28 December 2026.
// One agent leaves a job half done, and the next one edits the same file.
const root = process.cwd();
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "hikitsugi-handover-"));
process.chdir(cwd);
process.env.HOME = cwd;
const config = (maxAttempts: number) =>
  fs.writeFileSync("config.json", JSON.stringify({ maxAttempts }));
async function save(name: "record_memory" | "save_checkpoint", args: object) {
  const result = await run(name, args);
  assert("id" in result && typeof result.id === "string");
  return result.id;
}
async function records() {
  const status = await run("status");
  assert("timeline" in status);
  return new Map(status.timeline.map((row) => [row.id, row]));
}
const review = (id: string, action: string) =>
  run("review", { id, action, reason: "Fixture review" });
try {
  git("init", "-b", "main");
  config(3);
  fs.writeFileSync("queue.js", "// no retries");
  fs.writeFileSync(".git/info/exclude", "/.hikitsugi/\n");
  fs.mkdirSync(".hikitsugi");
  fs.writeFileSync(".hikitsugi/ready", "1");

  const decision = await save("record_memory", {
    kind: "decision",
    summary: "maxAttempts counts every attempt",
    evidence: [{ path: "config.json", key: "maxAttempts" }],
    idempotency_key: "decision",
  });
  fs.writeFileSync("queue.js", "// retries");
  const first = await save("save_checkpoint", {
    task: "Implement queue retries",
    progress: "Retry loop added",
    next_step: "Add the delay",
    evidence: [{ path: "queue.js" }],
    links: [decision],
    idempotency_key: "first",
  });
  fs.writeFileSync("queue.js", "// retries and delay");
  const second = await save("save_checkpoint", {
    task: "Implement queue retries",
    progress: "Delay added and tests pass",
    next_step: "Review the diff",
    evidence: [{ path: "queue.js" }],
    links: [first],
    idempotency_key: "second",
  });

  // The older report is out of date. The new one is not.
  let rows = await records();
  assert.match(rows.get(first)!.warning, /queue\.js changed/);
  assert.equal(rows.get(second)!.warning, "");
  assert.equal(rows.get(second)!.state, "active");

  // Other records still depend on what an old checkpoint reported.
  const dependent = await save("record_memory", {
    kind: "decision",
    summary: "Relies on the first report",
    links: [first],
    idempotency_key: "dependent",
  });
  rows = await records();
  assert.match(rows.get(dependent)!.warning, /queue\.js changed/);

  // Being reached as history must not hide a direct dependency.
  const mixed = await save("save_checkpoint", {
    task: "Mixed links",
    progress: "Continues and depends",
    next_step: "Check",
    links: [first, dependent],
    idempotency_key: "mixed",
  });
  assert.match((await records()).get(mixed)!.warning, /queue\.js changed/);

  // A changed decision still reaches every checkpoint built on it.
  config(5);
  rows = await records();
  assert.equal(
    rows.get(second)!.warning,
    [second, first, decision, "config.json#maxAttempts"].join(" → ") +
      " changed. Retest before relying on this.",
  );
  config(3);

  // Tidying away finished history is fine. Disproving it is not.
  await review(first, "archived");
  assert.equal((await records()).get(second)!.warning, "");
  await review(first, "invalidated");
  assert.match((await records()).get(second)!.warning, /inactive/);
  await review(first, "active");
  await review(first, "request_review");
  assert.match((await records()).get(second)!.warning, /inactive/);
  await review(first, "active");

  // Long tasks stay clean, and their oldest decision still matters.
  let last = second;
  for (let i = 0; i < 20; i++) {
    fs.writeFileSync("queue.js", "// step " + i);
    last = await save("save_checkpoint", {
      task: "Implement queue retries",
      progress: "Step " + i,
      next_step: "Continue",
      evidence: [{ path: "queue.js" }],
      links: [last],
      idempotency_key: "step" + i,
    });
  }
  assert.equal((await records()).get(last)!.warning, "");
  config(5);
  assert.match((await records()).get(last)!.warning, /maxAttempts changed/);
  console.log("Continued checkpoints keep real warnings and drop false ones");
} finally {
  process.chdir(root);
  fs.rmSync(cwd, { recursive: true, force: true });
}
