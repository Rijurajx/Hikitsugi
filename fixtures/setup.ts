import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { hash } from "../packages/core/index.ts";

const cli = path.resolve("packages/cli/dist/hikitsugi.js");
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "hikitsugi-setup-"));
const options = {
  cwd,
  env: { ...process.env, HOME: cwd },
  encoding: "utf8",
} as const;
const hikitsugi = (...args: string[]) =>
  execFileSync(process.execPath, [cli, ...args], options);
const read = (file: string) => fs.readFileSync(path.join(cwd, file), "utf8");
const write = (file: string, body: string) =>
  fs.writeFileSync(path.join(cwd, file), body);
// Pretend an earlier version wrote this file.
const older = (file: string, name: string, body: string) => {
  write(file, body);
  write(".hikitsugi/" + name, hash(body));
};
try {
  execFileSync("git", ["init", "-qb", "main"], options);
  const init = () => hikitsugi("init", "--codex", "--cursor", "--instructions");
  init();
  const codex = read(".codex/config.toml");
  const agents = read("AGENTS.md");

  // Files left as they were written follow an upgrade, even once committed.
  older("AGENTS.md", "instructions", "## Hikitsugi handovers\n\nOld text\n");
  execFileSync("git", ["add", "AGENTS.md"], options);
  older(
    ".codex/config.toml",
    "codex",
    codex.replaceAll(process.execPath, "/moved/bin/node"),
  );
  let status = JSON.parse(hikitsugi("status", "--json"));
  assert.equal(status.health.state, "Needs attention");
  assert.match(status.health.attention[0].what, /\.codex\/config\.toml/);
  hikitsugi("init", "--codex", "--instructions", "--dry-run");
  assert.match(read(".codex/config.toml"), /\/moved\/bin\/node/);
  init();
  assert.equal(read(".codex/config.toml"), codex);
  assert.equal(read("AGENTS.md"), agents);
  status = JSON.parse(hikitsugi("status", "--json"));
  assert.equal(status.health.state, "No active task");

  // A file the user changed is theirs.
  const edited = agents + "\nUse tabs.\n";
  write("AGENTS.md", edited);
  init();
  assert.equal(read("AGENTS.md"), edited);

  const old = spawnSync(
    process.execPath,
    [
      "--import",
      'data:text/javascript,Object.defineProperty(process.versions,"node",{value:"22.12.0"})',
      cli,
      "status",
    ],
    options,
  );
  assert.equal(old.status, 1);
  assert.match(old.stderr, /needs Node 24\.15/);
  console.log("Setup refresh, diagnosis and runtime checks passed");
} finally {
  fs.rmSync(cwd, { recursive: true, force: true });
}
