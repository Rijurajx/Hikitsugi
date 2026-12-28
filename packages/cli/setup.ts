import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createInterface } from "node:readline/promises";
import { git, hash, optionalGit } from "../core/index.ts";
import { run } from "./service.ts";
import {
  names,
  snippets,
  state,
  targets,
  type Target,
} from "./integrations.ts";

async function choose(flags: string[]) {
  let options = flags.filter((flag) => flag !== "--dry-run");
  if (!flags.length && process.stdin.isTTY) {
    const prompt = createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    try {
      const choice = await prompt.question(
        "Create missing project files [kiro / codex / both / manual]. Add + for AGENTS.md, e.g. both+ (default manual): ",
      );
      const value = choice.trim().toLowerCase() || "manual";
      options = [
        "--" + value.replace(/\+$/, ""),
        ...(value.endsWith("+") ? ["--instructions"] : []),
      ];
    } finally {
      prompt.close();
    }
  }
  if (
    options.some(
      (flag) =>
        ![
          "--manual",
          "--both",
          "--codex",
          "--kiro",
          "--hooks",
          "--instructions",
        ].includes(flag),
    ) ||
    (options.includes("--manual") && options.length > 1) ||
    (options.includes("--hooks") &&
      !options.some((flag) => ["--both", "--codex", "--kiro"].includes(flag)))
  )
    throw Error(
      "Choose --kiro, --codex or --both with optional --instructions and --hooks, or use --manual alone.",
    );
  if (options.includes("--hooks") && process.platform === "win32")
    throw Error("Command hooks require a POSIX shell.");
  return names.filter((name) => {
    if (name === "instructions") return options.includes("--instructions");
    if (name.endsWith("Hooks") && !options.includes("--hooks")) return false;
    return (
      options.includes("--both") ||
      options.includes("--" + name.replace(/Hooks$/, ""))
    );
  });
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
  const clients = [".kiro", ".codex"].filter((name) =>
    fs.existsSync(path.join(os.homedir(), name)),
  );
  console.log(
    "Local Blackboard and SQLite in .hikitsugi/ · Git info/exclude · detected home folders:",
    clients.join(", ") || "none",
  );
  const content = snippets();
  console.log(
    "Kiro →",
    targets.kiro,
    "· Codex →",
    targets.codex,
    "· Optional instructions → AGENTS.md (visible to Git)",
  );
  const selected = await choose(flags);
  const create: Target[] = [];
  if (flags.includes("--hooks"))
    console.log(
      "Local hooks capture short task objectives and recognized test/build exit codes. Review and trust hooks inside the client.",
    );
  for (const name of selected.length
    ? selected
    : names.filter((n) => !n.endsWith("Hooks"))) {
    const file = targets[name];
    const current = state(name);
    if (
      current === "managed" &&
      fs.readFileSync(file, "utf8") === content[name]
    ) {
      console.log("Already configured:", file);
      continue;
    }
    const missing =
      ["absent", "missing"].includes(current) && !git("ls-files", "--", file);
    const install = selected.includes(name) && missing;
    if (install) create.push(name);
    console.log(
      install
        ? "Create"
        : selected.includes(name)
          ? "Preserve existing path. Manual merge for"
          : "Manual setup for",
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
  if (selected.includes("codex"))
    console.log(
      "Codex loads project configuration in trusted checkouts. Check for an older global hikitsugi entry.",
    );
  console.log(
    "Blackboard connected. Restart configured clients and ask “Use Hikitsugi to continue where we left off.” Run hikitsugi status to inspect setup.",
  );
}
