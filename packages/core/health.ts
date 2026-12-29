import type { AutomaticCheckpoint, Item } from "./index.ts";
import type { activity } from "./activity.ts";

// Pure rules with no file or Git access, so the dashboard can share them.
export type Cause = {
  change: "changed" | "missing" | "inactive" | "review";
  // From the flagged record down to the one whose evidence or state changed.
  trail: string[];
  path?: string;
  key?: string;
  before?: string;
  now?: string;
};
export type Row = Item & {
  warning: string;
  cause?: Cause;
  history?: boolean;
  // A claim with nothing behind it that a later change could be checked against.
  unsupported?: boolean;
  // Cited files that now live elsewhere with the same content.
  moved?: { from: string; to: string }[];
};
export type Attention = {
  what: string;
  why: string;
  action: string;
  affects?: string[];
  records?: string[];
  blocking?: boolean;
};
export type Other = { branch: string; task?: string; savedAt?: string };
export type Facts = {
  goal?: string;
  progress?: string;
  next?: string;
  blockers?: string;
  recovery?: {
    savedAt: string;
    files: string[];
    partial: boolean;
    guidance?: string;
  };
  automatic?: AutomaticCheckpoint;
  activity?: ReturnType<typeof activity>;
  rows: Row[];
  otherBranches?: Other[];
  notices?: Attention[];
};

// The dashboard and website name states the same way.
export const states: Record<string, string> = {
  active: "Active",
  suspect: "Needs review",
  invalidated: "Disproved",
  superseded: "Replaced",
  archived: "Archived",
};
// The steps of a JSON Pointer, such as /dependencies/redis.
export const pointer = (key: string) =>
  key
    .slice(1)
    .split("/")
    .map((step) => step.replaceAll("~1", "/").replaceAll("~0", "~"));
export const cite = ({ path, key }: { path?: string; key?: string }) =>
  key
    ? (key.startsWith("/") ? pointer(key).join(" › ") : key) + " in " + path
    : path;
const quote = (text: string) => "“" + text + "”";
const plural = (n: number, word: string) =>
  n + " " + word + (n === 1 ? "" : "s");

function changeText({ change, path, key, before, now }: Cause) {
  const name = cite({ path, key });
  if (change === "missing") return name + " is missing or unreadable";
  return (
    name + " changed" + (before && now ? " from " + before + " to " + now : "")
  );
}

// One changed file can flag many records. Report the change once and list them.
export function staleness(rows: Row[]): Attention[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    if (row.state !== "suspect" || row.history || !row.cause) continue;
    const { change, path, key, trail } = row.cause;
    const root: string = path
      ? JSON.stringify([change, path, key])
      : change + (trail.at(-1) ?? "");
    groups.set(root, [...(groups.get(root) ?? []), row]);
  }
  return [...groups.values()].map((group) => {
    const cause = group[0].cause!;
    const source = byId.get(cause.trail.at(-1)!);
    const direct = new Set(group.map((row) => row.cause!.trail.at(-1)!));
    const basis = [...direct].flatMap((id) => byId.get(id)?.summary ?? []);
    const affected = group.filter((row) => !direct.has(row.id));
    const records = group.map((row) => row.id);
    const affects = affected.map((row) => row.summary);
    if (cause.change === "review")
      return {
        what: quote(source?.summary ?? cause.trail.at(-1)!) + " is in question",
        why: source?.reason ?? "A review was requested.",
        action: "Decide which report is right, then confirm or retire it.",
        affects,
        records,
        blocking: true,
      };
    if (cause.change === "inactive")
      return {
        what: source
          ? quote(source.summary) + " is no longer active"
          : "An earlier record is unavailable",
        why:
          source?.reason ?? "Records that build on it have lost their basis.",
        action: "Check whether the records that build on it still hold.",
        affects,
        records,
      };
    return {
      what: changeText(cause),
      why:
        "Recorded against the earlier version: " +
        basis.slice(0, 3).map(quote).join(", ") +
        (basis.length > 3 ? " and " + (basis.length - 3) + " more" : ""),
      action: "Retest, then confirm or retire what depended on it.",
      affects,
      records,
    };
  });
}

export function health(facts: Facts) {
  const { activity, automatic, recovery, rows } = facts;
  const attention: Attention[] = [...(facts.notices ?? [])];
  const objective = facts.goal ?? activity?.goal;
  const others = facts.otherBranches ?? [];
  // Setup writes AGENTS.md itself, so on its own it is not unfinished work.
  const work = !!automatic?.files.some((file) => file !== "AGENTS.md");
  const check = activity?.checks[0];
  const failing = activity?.checks.find((c) => c.outcome === "failed");
  const outdated = activity?.checks.find((c) => c.stale);
  let gaps = 0;
  const gap = (item: Attention) => {
    gaps++;
    attention.push(item);
  };
  if (!recovery && others.length)
    attention.push({
      what:
        "Work was saved on " + others.map((other) => other.branch).join(", "),
      why: "Memory is kept per branch, and this branch has no checkpoint.",
      action:
        "Ask your agent to load the handover from branch " + others[0].branch,
    });
  if (!objective && work)
    gap({
      what: "Files changed with no recorded goal",
      why: "The next agent can see what changed but not why.",
      action: 'Run hikitsugi start "Your task" or ask the agent to save one.',
    });
  else if (objective && !recovery)
    gap({
      what: "No checkpoint has been saved",
      why: "The next agent gets the goal, files and checks, but no notes.",
      action: "Ask the agent to save a checkpoint before it stops.",
    });
  if (facts.blockers)
    attention.push({
      what: "Blocked: " + facts.blockers,
      why: "The last agent reported this blocker.",
      action: "Resolve it before continuing the next step.",
    });
  if (failing)
    attention.push({
      what: failing.command + " failed",
      why: failing.stale
        ? "Files changed since then, so the result may be out of date."
        : "This was the last recorded result.",
      action: "Rerun it and fix what fails.",
    });
  else if (outdated)
    attention.push({
      what: outdated.command + " ran before the latest changes",
      why: "Its result may no longer hold.",
      action: "Rerun it.",
    });
  if (recovery?.files.length)
    attention.push({
      what:
        plural(recovery.files.length, "file") +
        " changed since the last checkpoint",
      why: "Nobody has reported what these edits do.",
      action: "Read the diff, then save a checkpoint.",
    });
  if (recovery?.partial || automatic?.partial)
    attention.push({
      what: "Some changed files were not compared",
      why: "Hidden, ignored, large, sensitive or numerous files are skipped.",
      action: "Run git status to see everything.",
    });
  attention.push(...staleness(rows));
  attention.sort((a, b) => Number(!!b.blocking) - Number(!!a.blocking));
  const state = attention.some((item) => item.blocking)
    ? "Needs attention"
    : !objective && !work && !recovery
      ? "No active task"
      : gaps
        ? "Incomplete"
        : attention.length
          ? "Ready with warnings"
          : "Ready";
  return {
    state,
    objective: objective ?? null,
    lastCheckpoint: recovery?.savedAt ?? null,
    lastCheck: check ? check.command + " · " + check.label : null,
    next: facts.next ?? activity?.suggestion ?? null,
    attention: attention.slice(0, 8).map((item) => ({
      ...item,
      affects: item.affects?.slice(0, 5),
      records: item.records?.slice(0, 10),
    })),
    more: Math.max(0, attention.length - 8),
  };
}
export type Health = ReturnType<typeof health>;

export function ago(time: string, now = Date.now()) {
  const minutes = Math.max(0, Math.round((now - Date.parse(time)) / 60000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return plural(minutes, "minute") + " ago";
  if (minutes < 60 * 36)
    return plural(Math.round(minutes / 60), "hour") + " ago";
  return plural(Math.round(minutes / 1440), "day") + " ago";
}

// Plain text for the terminal, the copied handover and exports.
export function report(facts: Facts & { health: Health }, times = ago) {
  const { health, automatic, activity } = facts;
  const lines = ["Handover: " + health.state, ""];
  const field = (name: string, value?: string | null | false) => {
    if (value) lines.push(name.padEnd(17) + value);
  };
  field("Goal", health.objective);
  if (activity?.goal && activity.goal !== health.objective)
    field("Latest request", activity.goal);
  field("Progress", facts.progress);
  field(
    "Last checkpoint",
    health.lastCheckpoint
      ? times(health.lastCheckpoint)
      : health.objective && "None",
  );
  for (const check of activity?.checks ?? [])
    field("Check", check.command + " · " + check.label);
  field("Next step", health.next);
  if (automatic?.changes.length) {
    if (lines.at(-1)) lines.push("");
    lines.push("Changed files, seen " + times(automatic.savedAt));
    for (const file of automatic.changes)
      lines.push("  " + file.kind + " " + file.path);
  }
  if (health.attention.length) {
    if (lines.at(-1)) lines.push("");
    lines.push("Check first");
  }
  health.attention.forEach((item, i) => {
    lines.push(i + 1 + ". " + item.what, "   " + item.why);
    for (const text of item.affects ?? []) lines.push("   Affects: " + text);
    lines.push("   Do: " + item.action);
  });
  if (health.more) lines.push("And " + health.more + " more.");
  return lines.join("\n");
}
