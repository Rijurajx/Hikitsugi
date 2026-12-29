import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "hikitsugi-pack-"));
const pkg = path.resolve("packages/cli");
process.chdir(cwd);
process.env.HOME = cwd;
process.env.npm_config_prefix = cwd;
const exec = (cmd: string, ...args: string[]) =>
  execFileSync(cmd, args, { encoding: "utf8" });
const file = exec("npm", "pack", pkg).trim();
exec("npm", "install", "--global", "./" + file);
const cli = path.join(cwd, "bin/hikitsugi");
// Everything listed here becomes public when the package is published.
const contents = exec("tar", "-tzf", file).trim().split("\n");
const ui =
  /^package\/dist\/ui\/(index\.html|assets\/(index-[\w-]+\.(js|css)|(mark|paper)-[\w-]+\.svg|playfair-[\w-]+\.woff2))$/;
assert.deepEqual(contents.filter((name) => !ui.test(name)).sort(), [
  "package/LICENSE",
  "package/NOTICE",
  "package/README.md",
  "package/dist/hikitsugi.js",
  "package/dist/main.js",
  "package/package.json",
]);
assert.equal(contents.length, 12);
for (const name of contents)
  assert.doesNotMatch(exec("tar", "-xzOf", file, name), /\/(Users|home)\/\w/);
assert.equal(
  fs.readFileSync(path.join(pkg, "LICENSE"), "utf8"),
  fs.readFileSync(path.join(pkg, "../../LICENSE"), "utf8"),
);
fs.mkdirSync("project");
process.chdir("project");
exec("git", "init", "-b", "main");
exec(cli, "--help");
const preview = exec(cli, "init", "--both", "--instructions", "--dry-run");
assert.match(preview, /mcp_servers\.hikitsugi/);
assert.match(preview, /save_checkpoint/);
assert(!fs.existsSync(".codex"));
assert(!fs.existsSync(".kiro"));
assert(!fs.existsSync("AGENTS.md"));
assert(!fs.existsSync(".hikitsugi"));
exec(cli, "init", "--manual");
assert(!fs.existsSync(".codex"));
exec(cli, "init", "--kiro");
assert(!fs.existsSync(".codex"));
exec(cli, "init", "--both", "--instructions");
const codex = ".codex/config.toml";
const kiro = ".kiro/settings/mcp.json";
const read = (file: string) => fs.readFileSync(file, "utf8");
const server = JSON.parse(read(kiro)).mcpServers.hikitsugi;
assert.equal(server.args.at(-1), process.cwd());
assert(read(codex).includes("args = " + JSON.stringify(server.args)));
assert(read("AGENTS.md").includes("get_handover"));
assert.match(read("AGENTS.md"), /save a checkpoint before you finish or stop/);
assert.match(read("AGENTS.md"), /Run tests as a separate command/);
assert.equal(
  exec("git", "check-ignore", codex, kiro).trim(),
  codex + "\n" + kiro,
);
const excludes = read(".git/info/exclude");
exec(cli, "init", "--both", "--instructions");
assert.equal(read(".git/info/exclude"), excludes);
assert.match(exec(cli, "status"), /codex managed/);
exec(cli, "uninstall");
assert(fs.existsSync(codex));
fs.appendFileSync(codex, "# user setting\n");
const edited = read(codex);
exec(cli, "init", "--codex");
assert.match(exec(cli, "status"), /codex edited/);
assert.equal(JSON.parse(exec(cli, "status", "--json")).blackboard, "connected");
exec(cli, "export", "--out", "report.json");
assert.throws(() => exec(cli, "export", "--out", "report.json"));
exec(cli, "uninstall", "--apply");
assert(!fs.existsSync(".kiro/settings/mcp.json"));
assert(!fs.existsSync("AGENTS.md"));
assert.equal(read(codex), edited);
exec(cli, "start", "Package smoke test", "--next", "Inspect changes");
fs.writeFileSync("draft.ts", "// interrupted");
assert.equal(JSON.parse(exec(cli, "status", "--json")).recovery.partial, false);
fs.mkdirSync(".cache");
for (let i = 0; i < 120; i++) fs.writeFileSync(".cache/" + i, "ignored");
const status = JSON.parse(exec(cli, "status", "--json"));
assert.equal(status.goal, "Package smoke test");
assert(status.recovery.files.includes("draft.ts"));
assert(status.automatic.files.includes("draft.ts"));
assert(!exec(cli, "export").includes("draft.ts"));
assert.equal(status.recovery.partial, true);
assert(fs.existsSync(".hikitsugi/ready"));
fs.writeFileSync("AGENTS.md", "User rules");
exec(cli, "init", "--instructions");
exec(cli, "uninstall", "--apply");
assert.equal(read("AGENTS.md"), "User rules");
fs.unlinkSync(codex);
exec(cli, "init", "--codex");
exec(cli, "uninstall", "--apply");
assert(!fs.existsSync(codex));
fs.writeFileSync(".kiro/settings/mcp.json", "{broken");
exec(cli, "init", "--kiro");
assert.equal(fs.readFileSync(".kiro/settings/mcp.json", "utf8"), "{broken");
console.log("Isolated installation passed", file);
process.chdir(os.tmpdir());
fs.rmSync(cwd, { recursive: true, force: true });
