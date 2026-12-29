import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createInterface } from "node:readline/promises";
import { git, hash, optionalGit } from "../core/index.ts";
import { run } from "./service.ts";
import {
  clientNames,
  clients,
  genericSnippet,
  hookClients,
  names,
  snippets,
  state,
  targets,
  type Client,
  type Target,
} from "./integrations.ts";

const aliases: Record<string, readonly Client[]> = {
  ...Object.fromEntries(clientNames.map((name) => [name, [name]])),
  copilot: ["claude"],
  both: ["kiro", "codex"],
  all: clientNames,
};
const extras = ["manual", "hooks", "instructions"];

async function choose(flags: string[], detected: readonly Client[]) {
  let options = flags
    .filter((flag) => flag !== "--dry-run")
    .map((flag) => flag.replace(/^--/, ""));
  if (!flags.length && process.stdin.isTTY) {
    const prompt = createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    try {
      const choice = await prompt.question(
        (detected.length
          ? "Found " +
            detected.map((name) => clients[name].label).join(", ") +
            ". Press Enter to set them up, or name the agents you use: "
          : "Which agents do you use? ") +
          [...clientNames, "copilot", "all", "manual"].join(", ") +
          "\nSeparate names with commas. Add + for a shared AGENTS.md: ",
      );
      const value = choice.trim().toLowerCase();
      options = value
        .replace(/\+/g, " ")
        .split(/[\s,]+/)
        .filter(Boolean);
      if (value.includes("+")) options.push("instructions");
      if (!options.length)
        options = detected.length ? [...detected, "instructions"] : ["manual"];
      const hooked = hookClients.filter((name) =>
        options.some((option) => aliases[option]?.includes(name)),
      );
      if (hooked.length && process.platform !== "win32") {
        const answer = await prompt.question(
          "Also remember each task's goal and test results? This adds local hooks for " +
            hooked.join(", ") +
            ". Nothing leaves this computer. [y/N] ",
        );
        if (/^y(es)?$/i.test(answer.trim())) options.push("hooks");
      }
    } finally {
      prompt.close();
    }
  }
  const unknown = options.filter(
    (name) => !Object.hasOwn(aliases, name) && !extras.includes(name),
  );
  if (unknown.length)
    throw Error(
      "Unknown option " +
        unknown.join(", ") +
        ". Choose --" +
        [...clientNames, "copilot", "all"].join(", --") +
        " with optional --instructions and --hooks. Use --manual for any other MCP client.",
    );
  if (options.includes("manual") && options.length > 1)
    throw Error("Use --manual alone.");
  const selected = new Set<Target>(
    options.flatMap((name) => aliases[name] ?? []),
  );
  if (options.includes("hooks")) {
    const hooked = hookClients.filter((name) => selected.has(name));
    if (!hooked.length)
      throw Error("Hooks need --" + hookClients.join(", --") + " or --all.");
    if (process.platform === "win32")
      throw Error("Command hooks require a POSIX shell.");
    for (const name of hooked) selected.add(`${name}Hooks`);
  }
  if (options.includes("instructions")) selected.add("instructions");
  return names.filter((name) => selected.has(name));
}

function uninstall(flags: string[]) {
  const apply = flags.includes("--apply") && !flags.includes("--dry-run");
  for (const name of names) {
    const file = targets[name];
    const ownership = state(name);
    if (ownership === "absent") continue;
    console.log(
      ownership === "managed" ? "Remove" : "Preserve (" + ownership + ")",
      file,
    );
    if (apply && ownership === "managed") {
      fs.unlinkSync(file);
      fs.unlinkSync(".hikitsugi/" + name);
    }
  }
  if (!apply) console.log("Preview only. Use --apply to remove managed files.");
  if (apply && flags.includes("--erase") && flags.includes("--confirm")) {
    fs.rmSync(".hikitsugi", { recursive: true, force: true });
    console.log("Removed .hikitsugi for all branches.");
  } else
    console.log("Memory retained. Erasure requires --apply --erase --confirm.");
}

function exclude(files: string[]) {
  const file = git("rev-parse", "--git-path", "info/exclude");
  for (const p of [path.dirname(file), file]) {
    if (fs.lstatSync(p, { throwIfNoEntry: false })?.isSymbolicLink())
      throw Error("Refusing symlink " + p);
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const lines = fs.existsSync(file)
    ? fs.readFileSync(file, "utf8").split(/\r?\n/)
    : [];
  const additions = files
    .map((f) => "/" + f)
    .filter((pattern) => !lines.includes(pattern));
  if (additions.length)
    fs.appendFileSync(file, "\n" + additions.join("\n") + "\n");
  if (!optionalGit("check-ignore", "--", ".hikitsugi/ready"))
    throw Error("Git exclusion failed. Check .gitignore overrides.");
}

export async function setup(cmd: string, flags: string[]) {
  if (git("ls-files", "--", ".hikitsugi"))
    throw Error("Private files tracked. Untrack .hikitsugi before setup.");
  if (cmd === "uninstall") return uninstall(flags);
  const homes: Record<Client, string> = {
    claude: ".claude",
    codex: ".codex",
    cursor: ".cursor",
    gemini: ".gemini",
    kiro: ".kiro",
    opencode: ".config/opencode",
    roo: ".roo",
    zed: ".config/zed",
  };
  const detected = clientNames.filter((name) =>
    fs.existsSync(path.join(os.homedir(), homes[name])),
  );
  console.log(
    "Local Blackboard and SQLite in .hikitsugi/ · Git info/exclude · detected agents:",
    detected.join(", ") || "none",
  );
  const content = snippets();
  const selected = await choose(flags, detected);
  const create: Target[] = [];
  const update: Target[] = [];
  if (flags.includes("--hooks"))
    console.log(
      "Local hooks capture short task objectives and recognized test/build exit codes. Review and trust hooks inside the client.",
    );
  if (!clientNames.some((name) => selected.includes(name)))
    console.log(
      "Manual setup for any MCP client that starts local servers. The outer key varies by client.\n" +
        genericSnippet() +
        "\nProject files can be created for " +
        clientNames
          .map((name) => clients[name].label + " (--" + name + ")")
          .join(", ") +
        ".",
    );
  for (const name of selected) {
    const file = targets[name];
    const current = state(name);
    // The file is exactly what an earlier version wrote, so nothing is lost.
    const ours =
      current === "managed" ||
      (current === "tracked" && name === "instructions");
    if (ours) {
      if (fs.readFileSync(file, "utf8") === content[name])
        console.log("Already configured:", file);
      else {
        update.push(name);
        console.log("Update", file, "\n" + content[name]);
      }
      continue;
    }
    const missing =
      ["absent", "missing"].includes(current) && !git("ls-files", "--", file);
    if (missing) create.push(name);
    console.log(
      missing ? "Create" : "Preserve existing path. Manual merge for",
      file,
      "\n" + content[name],
    );
  }
  if (flags.includes("--dry-run")) return;
  exclude([
    ".hikitsugi/",
    ...create.filter((n) => n !== "instructions").map((n) => targets[n]),
  ]);
  fs.mkdirSync(".hikitsugi", { recursive: true });
  fs.writeFileSync(".hikitsugi/ready", "1");
  await run("status");
  for (const name of create) {
    const file = targets[name];
    if (name !== "instructions" && !optionalGit("check-ignore", "--", file)) {
      console.log(
        "Skipped",
        file,
        "because Git exclusion failed. Check .gitignore.",
      );
      continue;
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content[name], { flag: "wx" });
    fs.writeFileSync(".hikitsugi/" + name, hash(content[name]));
  }
  for (const name of update) {
    fs.writeFileSync(targets[name], content[name]);
    fs.writeFileSync(".hikitsugi/" + name, hash(content[name]));
  }
  if (
    selected.includes("claude") &&
    fs.existsSync("CLAUDE.md") &&
    !fs.readFileSync("CLAUDE.md", "utf8").includes("@AGENTS.md")
  )
    console.log(
      "Claude Code skips AGENTS.md when CLAUDE.md exists. Add a line with @AGENTS.md to CLAUDE.md.",
    );
  if (selected.includes("claude"))
    console.log(
      "Claude Code asks you to approve project servers the first time you open the checkout.",
    );
  if (selected.includes("codex"))
    console.log(
      "Codex loads project configuration in trusted checkouts. Check for an older global hikitsugi entry.",
    );
  console.log(
    "Blackboard connected. Restart configured clients and ask “Use Hikitsugi to continue where we left off.” Run hikitsugi status to inspect setup.",
  );
}
