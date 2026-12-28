import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { cleanPath, git, inspect, snapshot } from "../packages/core/index.ts";
import { run } from "../packages/cli/service.ts";

const root = process.cwd();
const cli = path.resolve("packages/cli/dist/main.js");
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "continuum-paths-"));
process.chdir(cwd);
process.env.HOME = cwd;
const write = (file: string, body = "synthetic") => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, body);
};
const commit = () => {
  git("add", "-A");
  git(
    "-c",
    "user.name=Demo",
    "-c",
    "user.email=demo@example.org",
    "commit",
    "-m",
    "fixture",
  );
  return git("rev-parse", "HEAD");
};
try {
  git("init", "-b", "main");
  write(".gitignore", "app/[[]private]/\n");
  write("base.ts");
  write("large.txt", "x".repeat(262145));
  let base = commit();
  assert.deepEqual(snapshot(base), { files: [], partial: false });

  const deep = "packages/dashboard/src/components/settings/panels/General.tsx";
  const captured = [
    deep,
    "app/[id]/page.tsx",
    "app/(shop)/[...slug]/page.tsx",
    "app/@modal/page.tsx",
    "app/home/page.tsx",
    "routes/+page.svelte",
    "routes/$post.tsx",
    "src/tokenizer.ts",
    "src/secretary.ts",
    "src/task-queue-worker.ts",
    "src/BackgroundJobRetryHandlingConfigurationPanel.tsx",
    "assets/icon@2x.svg",
    "docs/résumé.md",
  ];
  for (const file of captured) write(file);
  const seen = snapshot(base);
  assert.deepEqual(
    seen.files.map((ref) => ref.path).sort(),
    captured.slice().sort(),
  );
  assert(seen.files.every((ref) => ref.fingerprint));
  assert.equal(seen.partial, false);

  // Git must treat brackets literally when checking ignore rules.
  write("app/[private]/page.tsx");
  assert.throws(() => inspect({ path: "app/[private]/page.tsx" }));
  assert.equal(snapshot(base).partial, false);
  base = commit();

  // Every omission is reported, and excluded names never enter the snapshot.
  const skipped = [
    ".env",
    ".github/workflows/ci.yml",
    "build/out.js",
    "api-token.json",
    "authtoken.json",
    "tokens.json",
    "client_secret.json",
    "passwords.txt",
    "credentials.json",
    "server.pem",
    "server.key",
    "id_rsa",
    "sk-abcdefgh12345678.txt",
    "ghp_abcdefgh12345678.txt",
    "user@example.org.txt",
    "a1".repeat(20) + ".txt",
    "src/line\nbreak.ts",
    "src/`command`.ts",
    "long/" + "name/".repeat(40) + "file.ts",
  ];
  for (const file of skipped) {
    write(file);
    assert.deepEqual(snapshot(base), { files: [], partial: true }, file);
    fs.rmSync(file);
    assert.deepEqual(snapshot(base), { files: [], partial: false }, file);
  }
  write("image.bin", "a\0b");
  assert.deepEqual(snapshot(base), { files: [], partial: true });
  fs.rmSync("image.bin");
  fs.symlinkSync("base.ts", "link.ts");
  assert.deepEqual(snapshot(base), { files: [], partial: true });
  fs.rmSync("link.ts");
  fs.appendFileSync("large.txt", "x");
  assert.deepEqual(snapshot(base), { files: [], partial: true });
  fs.rmSync("large.txt");
  assert.deepEqual(snapshot(base), {
    files: [{ path: "large.txt", key: undefined, change: "deleted" }],
    partial: false,
  });
  git("restore", "large.txt");
  for (const file of ["../base.ts", "/etc/hosts", "app//page.tsx", ":/base.ts"])
    assert.throws(() => inspect({ path: file }), file);

  assert.equal(cleanPath("token=PLANTED_VALUE"), "[redacted]");
  assert(!cleanPath("fix/ghp_abcdefgh12345678").includes("abcdefgh"));

  // Follow a skipped file, a deep path and a long branch through the service.
  const branch = "feature/background-job-retry-handling";
  git("switch", "-c", branch);
  execFileSync(process.execPath, [cli, "init", "--manual"]);
  write(deep, "edited");
  write(".env", "synthetic");
  await run("record_memory", {
    kind: "decision",
    summary: "Panel layout",
    evidence: [{ path: deep }],
    idempotency_key: "panel",
  });
  await run("record_memory", {
    kind: "decision",
    summary: "Newer unrelated",
    idempotency_key: "unrelated",
  });
  const handover = await run("get_handover", { files: [deep] });
  assert("automatic" in handover && "records" in handover);
  assert.deepEqual(handover.automatic?.files, [deep]);
  assert.equal(handover.automatic?.partial, true);
  assert("branch" in handover && "changes" in handover);
  assert.equal(handover.branch, "refs/heads/" + branch);
  assert(handover.changes.some((line) => line.endsWith(deep)));
  assert.equal(handover.records[0]?.summary, "Panel layout");

  // A recorded pass goes stale when any changed file is edited, even one the
  // checkpoint leaves out by name, size or count.
  for (let i = 10; i < 41; i++) write("bulk/" + i + ".ts");
  fs.appendFileSync("large.txt", "x");
  const stale = async () => {
    const status = await run("status");
    assert("activity" in status && status.activity);
    return status.activity.checks[0].stale;
  };
  const edits: [string, () => void][] = [
    ["sensitive name, same size", () => write(".env", "SYNTHETIC")],
    ["over the size limit", () => fs.appendFileSync("large.txt", "x")],
    ["over the file limit", () => write("bulk/40.ts", "edited")],
    ["new skipped file", () => write("api-token.json")],
    ["deleted skipped file", () => fs.rmSync("api-token.json")],
  ];
  const missed: string[] = [];
  for (const [name, edit] of edits) {
    await run("hook", {
      client: "codex",
      command: "node --test",
      code: 0,
      scope: "fixture",
    });
    assert.equal(await stale(), false, name);
    edit();
    if (!(await stale())) missed.push(name);
  }
  assert.deepEqual(missed, []);
  write("api-token.json", "PLANTED_VALUE");
  await run("save_checkpoint", {
    task: "Private names",
    progress: "Skipped files present",
    next_step: "Inspect storage",
    idempotency_key: "private",
  });
  for (const file of fs.readdirSync(".continuum", {
    recursive: true,
    encoding: "utf8",
  })) {
    const target = path.join(".continuum", file);
    if (fs.statSync(target).isFile())
      assert(
        !/api-token|large\.txt|\.env|PLANTED_VALUE/.test(
          fs.readFileSync(target, "latin1"),
        ),
        file,
      );
  }
  console.log("Path capture, partial reporting and stale checks passed");
} finally {
  process.chdir(root);
  fs.rmSync(cwd, { recursive: true, force: true });
}
