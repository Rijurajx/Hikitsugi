import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createInterface } from "node:readline/promises";
import { git, hash, optionalGit } from "../core/index.ts";
import { run } from "./service.ts";
const config = ".kiro/settings/mcp.json";
const receipt = ".continuum/kiro";
function rejectLink(file: string) {
  if (fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink())
    throw Error("Refusing symlink " + file);
}
export async function setup(cmd: string, flags: string[]) {
  const dry = flags.includes("--dry-run");
  const root = process.cwd();
  const args = [fs.realpathSync(process.argv[1]), "mcp", "--root", root];
  const snippet = JSON.stringify(
    { mcpServers: { continuum: { command: process.execPath, args } } },
    null,
    2,
  );
  for (const file of [".kiro", ".kiro/settings", config]) rejectLink(file);
  const owned =
    fs.existsSync(receipt) &&
    fs.existsSync(config) &&
    hash(fs.readFileSync(config, "utf8")) ===
      fs.readFileSync(receipt, "utf8") &&
    !git("ls-files", "--", config);
  if (git("ls-files", "--", ".continuum"))
    throw Error("Private files tracked. Untrack .continuum before setup.");
  if (cmd === "uninstall") {
    console.log(
      owned ? "Remove " + config : "Preserve unowned or edited configuration",
      flags.includes("--erase")
        ? "Erase all .continuum branches with --apply --erase --confirm"
        : "Memory retained. Use --apply to remove integration.",
    );
    if (dry || !flags.includes("--apply")) return;
    if (owned) {
      fs.unlinkSync(config);
      fs.unlinkSync(receipt);
    }
    if (flags.includes("--erase") && flags.includes("--confirm"))
      fs.rmSync(".continuum", { recursive: true, force: true });
    return;
  }
  const clients = [".kiro", ".codex"].filter((name) =>
    fs.existsSync(path.join(os.homedir(), name)),
  );
  console.log(
    "Local Blackboard and SQLite in .continuum/ · Git info/exclude · detected home folders:",
    clients.join(", ") || "none",
    "\nManual Kiro configuration or --kiro to create " +
      config +
      " if absent:\n" +
      snippet,
  );
  let install = flags.includes("--kiro");
  if (!dry && !flags.length && process.stdin.isTTY) {
    const prompt = createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    install =
      (
        await prompt.question("Create Kiro config? [y/N, default manual] ")
      ).toLowerCase() === "y";
    prompt.close();
  }
  if (dry) return;
  const exclude = git("rev-parse", "--git-path", "info/exclude");
  rejectLink(path.dirname(exclude));
  rejectLink(exclude);
  fs.mkdirSync(path.dirname(exclude), { recursive: true });
  for (const pattern of [
    "/.continuum/",
    ...(install && !fs.existsSync(config) ? ["/" + config] : []),
  ]) {
    if (
      !fs.existsSync(exclude) ||
      !fs.readFileSync(exclude, "utf8").split("\n").includes(pattern)
    )
      fs.appendFileSync(exclude, "\n" + pattern + "\n");
  }
  if (!optionalGit("check-ignore", "--", ".continuum/ready"))
    throw Error("Git exclusion failed. Check .gitignore overrides.");
  fs.mkdirSync(".continuum", { recursive: true });
  fs.writeFileSync(".continuum/ready", "1");
  await run("status");
  if (install && !owned) {
    if (
      fs.existsSync(config) ||
      git("ls-files", "--", config) ||
      !optionalGit("check-ignore", "--", config)
    )
      console.log("Use manual merge. Existing configuration preserved.");
    else {
      fs.mkdirSync(path.dirname(config), { recursive: true });
      fs.writeFileSync(config, snippet, { flag: "wx" });
      fs.writeFileSync(receipt, hash(snippet));
    }
  }
  console.log("Blackboard connected. Run continuum status.");
}
