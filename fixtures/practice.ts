import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

// Create the small project used in the video and live tests. Two of its three
// tests fail. It never touches an existing folder, so make a new one per run.
const dir = path.resolve(process.argv[2] ?? "");
if (!process.argv[2] || fs.existsSync(dir)) {
  console.error("Usage: node fixtures/practice.ts <new folder>");
  process.exit(1);
}
const files = {
  "README.md":
    "# Job queue\n\nA small queue that runs background jobs. Settings live in `config.json`.\n\nRun the tests with `node --test`.\n",
  "config.json": '{ "maxAttempts": 3, "baseDelayMs": 100 }\n',
  "queue.js": `const config = require("./config.json");

// Runs a job once. Failed jobs are lost.
async function runJob(job) {
  return await job();
}

// How long to wait before the next attempt, in milliseconds.
function delayBefore(attempt) {
  return 0;
}

module.exports = { runJob, delayBefore, config };
`,
  "queue.test.js": `const test = require("node:test");
const assert = require("node:assert/strict");
const { runJob, delayBefore, config } = require("./queue.js");

test("returns the result of a job", async () => {
  assert.equal(await runJob(async () => "sent"), "sent");
});

test("retries a failed job up to maxAttempts", async () => {
  let calls = 0;
  const flaky = async () => {
    calls++;
    if (calls < config.maxAttempts) throw new Error("Network down");
    return "sent";
  };
  assert.equal(await runJob(flaky), "sent");
  assert.equal(calls, config.maxAttempts);

  let failures = 0;
  const broken = async () => {
    failures++;
    throw new Error("Always down");
  };
  await assert.rejects(runJob(broken), /Always down/);
  assert.equal(failures, config.maxAttempts);
});

test("doubles the delay before each retry", () => {
  assert.equal(delayBefore(2), config.baseDelayMs);
  assert.equal(delayBefore(3), config.baseDelayMs * 2);
  assert.equal(delayBefore(4), config.baseDelayMs * 4);
});
`,
};
fs.mkdirSync(dir, { recursive: true });
for (const [name, body] of Object.entries(files))
  fs.writeFileSync(path.join(dir, name), body);
const git = (...args: string[]) =>
  execFileSync("git", args, { cwd: dir, stdio: "ignore" });
git("init", "-b", "main");
git("add", ".");
git(
  ...["-c", "user.name=Practice", "-c", "user.email=practice@example.org"],
  ...["commit", "-m", "Add a job queue with two failing tests"],
);
console.log(
  `Created ${dir}\n\nNext, run these inside it.\n  hikitsugi init --claude --kiro --hooks --instructions\n  node --test`,
);
