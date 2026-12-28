import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { context, git } from "../packages/core/index.ts";
import { run } from "../packages/cli/service.ts";

const root = process.cwd();
const cli = path.resolve("packages/cli/dist/main.js");
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "hikitsugi's hook test-"));
process.chdir(cwd);
process.env.HOME = cwd;
const command = (...args: string[]) =>
  execFileSync(process.execPath, [cli, ...args], { encoding: "utf8" });
const codex = ".codex/hooks.json",
  kiro = ".kiro/hooks/hikitsugi.json",
  claude = ".claude/settings.local.json";
const read = (file: string) => JSON.parse(fs.readFileSync(file, "utf8"));
const status = () => JSON.parse(command("status", "--json"));
try {
  git("init", "-b", "main");
  fs.writeFileSync("queue.test.cjs", "require('node:assert')(false)");
  git("add", "queue.test.cjs");
  git(
    "-c",
    "user.name=Demo",
    "-c",
    "user.email=demo@example.org",
    "commit",
    "-m",
    "before",
  );
  command("init", "--both");
  assert(!fs.existsSync(codex) && !fs.existsSync(kiro));
  command("init", "--both", "--hooks", "--dry-run");
  assert(!fs.existsSync(codex) && !fs.existsSync(kiro));
  command("init", "--both", "--claude", "--hooks");
  assert(git("check-ignore", codex, kiro, claude).includes(claude));
  function send(client: string, event: string, data: object) {
    const script =
      client !== "kiro"
        ? read(client === "codex" ? codex : claude).hooks[event][0].hooks[0]
            .command
        : read(kiro).hooks.find(
            (entry: { trigger: string }) => entry.trigger === event,
          ).action.command;
    const input = JSON.stringify({ hook_event_name: event, cwd, ...data });
    const output = execFileSync("/bin/sh", ["-c", script], {
      input,
      encoding: "utf8",
    });
    assert.equal(output, "");
  }
  send("kiro", "UserPromptSubmit", {
    prompt: "Implement queue retries. SECRET=PLANTED_VALUE",
  });
  send("codex", "UserPromptSubmit", { prompt: "Fix password=PLANTED_VALUE" });
  send("codex", "UserPromptSubmit", { prompt: "Continue where we left off" });
  const test = () =>
    spawnSync(process.execPath, ["--test", "--test-reporter=spec"], {
      encoding: "utf8",
    });
  const failing = test();
  assert.equal(failing.status, 1);
  const check = {
    tool_name: "Bash",
    tool_input: { command: "node --test" },
    tool_use_id: "first",
    tool_response: { exit_code: failing.status, stdout: "PLANTED_VALUE" },
  };
  send("codex", "PostToolUse", check);
  send("codex", "PostToolUse", check);
  send("codex", "PostToolUse", {
    ...check,
    tool_use_id: "unsafe",
    tool_input: { command: "node --test; touch injected" },
  });
  assert(!fs.existsSync("injected"));
  const failed = status().activity;
  assert.equal(failed.goal, "Implement queue retries");
  assert.equal(failed.checks[0].code, 1);
  assert.match(failed.suggestion, /Investigate/);
  fs.writeFileSync("queue.test.cjs", "require('node:assert')(true)");
  assert(status().activity.checks[0].stale);
  const passing = test();
  assert.equal(passing.status, 0);
  send("kiro", "PostToolUse", {
    ...check,
    tool_name: "execute_bash",
    tool_use_id: "second",
    tool_input: { command: "node --test", cwd },
    tool_response: `Output:\n${passing.stdout}\n\nExit Code: 0`,
    tool_response_details: {
      success: true,
      result: { exit_code: passing.status },
    },
  });
  const result = await run("get_handover");
  assert("activity" in result && result.activity);
  assert.equal(result.activity.checks[0].code, 0);
  assert(result.activity.checks[0].previousFailure);
  assert(!result.activity.checks[0].stale);
  assert.equal(result.automatic?.changes[0].kind, "modified");
  const db = new DatabaseSync(path.join(context().dir, "index.sqlite"), {
    readOnly: true,
  });
  const rows = db.prepare("SELECT body FROM activity").all();
  assert.equal(rows.length, 3);
  assert(!JSON.stringify(rows).includes("PLANTED_VALUE"));
  db.close();
  assert(!command("export").includes("Implement queue retries"));
  send("kiro", "PostToolUse", {
    tool_name: "shell",
    tool_input: { command: "pnpm test" },
    tool_response: { success: true, result: ["PLANTED_VALUE"] },
  });
  assert.equal(status().activity.checks[0].code, null);
  send("kiro", "PostToolUse", {
    tool_name: "execute_bash",
    tool_input: { command: "node --test", cwd: path.dirname(cwd) },
    tool_response_details: { result: { exit_code: 1 } },
  });
  assert.equal(status().activity.checks[0].command, "pnpm test");
  send("kiro", "PostToolUse", {
    tool_name: "execute_bash",
    tool_input: { command: "node --test", cwd },
    tool_response: "Output:\nExit Code: 0",
    tool_response_details: { success: false, result: { exit_code: 1 } },
  });
  assert.equal(status().activity.checks[0].code, 1);
  function shellOutput(tool_use_id: string, tool_response: string) {
    send("codex", "PostToolUse", { ...check, tool_use_id, tool_response });
    return status().activity.checks[0];
  }
  const failure = shellOutput("spec-failed", failing.stdout);
  assert.equal(failure.outcome, "failed");
  assert.equal(failure.code, null);
  const success = shellOutput("spec-passed", passing.stdout);
  assert.equal(success.label, "Passed after failure · test report");
  assert.equal(success.code, null);
  assert.equal(
    shellOutput("truncated", passing.stdout.split("duration_ms")[0]).outcome,
    "unknown",
  );
  assert.equal(
    shellOutput("ambiguous", failing.stdout + passing.stdout).outcome,
    "unknown",
  );
  assert.equal(
    shellOutput("text", "Exit code: 0\\nnot a test report").outcome,
    "unknown",
  );
  // Claude Code reports success and failure through separate events.
  const bash = (event: string, tool_use_id: string, data: object) => {
    send("claude", event, {
      tool_name: "Bash",
      tool_input: { command: "npm test" },
      tool_use_id,
      ...data,
    });
    return status().activity.checks[0];
  };
  const broken = bash("PostToolUseFailure", "c1", {
    error: "Exit code 2\nPLANTED_VALUE",
    is_interrupt: false,
  });
  assert.deepEqual([broken.client, broken.code], ["claude", 2]);
  const output = { stdout: "PLANTED_VALUE", stderr: "", interrupted: false };
  const repaired = bash("PostToolUse", "c2", { tool_response: output });
  assert.equal(repaired.label, "Passed after failure · exit 0");
  for (const [id, event, data] of [
    [
      "c3",
      "PostToolUse",
      { tool_response: { ...output, backgroundTaskId: "b1" } },
    ],
    ["c4", "PostToolUse", { tool_response: { ...output, interrupted: true } }],
    [
      "c5",
      "PostToolUseFailure",
      { error: "Exit code 137", is_interrupt: true },
    ],
    ["c6", "PostToolUseFailure", { error: "Shell did not start" }],
  ] as const)
    assert.equal(bash(event, id, data).outcome, "unknown", id);
  send("claude", "UserPromptSubmit", { prompt: "Fix the retry limit" });
  assert.equal(status().activity.source, "claude");
  assert.equal(status().activity.goal, "Fix the retry limit");
  fs.unlinkSync("queue.test.cjs");
  assert.equal(status().automatic.changes[0].kind, "deleted");
  git("switch", "-c", "other");
  send("codex", "PostToolUse", {
    tool_name: "Bash",
    tool_input: { command: "git switch -c other" },
    tool_response: { exit_code: 0 },
  });
  const other = status().activity;
  assert(other.switchedAt);
  assert(!other.goal && !other.checks.length);
  fs.appendFileSync(codex, "\n");
  command("uninstall", "--apply");
  assert(fs.existsSync(codex) && !fs.existsSync(kiro));
  console.log(
    "Hook adapters, failed and recovered tests, privacy, branch isolation and uninstall passed",
  );
} finally {
  process.chdir(root);
  fs.rmSync(cwd, { recursive: true, force: true });
}
