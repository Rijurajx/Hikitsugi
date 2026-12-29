import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { pointer, type Cause, type Row } from "./health.ts";

export function git(...args: string[]) {
  return execFileSync(
    "git",
    ["--no-optional-locks", "-c", "core.fsmonitor=false", ...args],
    { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 5000 },
  ).trim();
}
export function optionalGit(...args: string[]) {
  try {
    return git(...args);
  } catch {
    return "";
  }
}
// One Git process answers for every path. Exit 1 means none are ignored.
function ignoredPaths(files: string[]) {
  if (!files.length) return new Set<string>();
  const result = spawnSync(
    "git",
    ["--no-optional-locks", "check-ignore", "--no-index", "-z", "--stdin"],
    { input: files.join("\0") + "\0", encoding: "utf8", timeout: 5000 },
  );
  if (result.status !== 0 && result.status !== 1)
    throw Error("Git could not check ignored paths");
  return new Set(result.stdout.split("\0").filter(Boolean));
}
export const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export function context() {
  const commit = optionalGit("rev-parse", "--verify", "HEAD");
  const branch =
    optionalGit("symbolic-ref", "-q", "HEAD") || "detached/" + commit;
  return {
    branch,
    commit,
    dir: path.resolve(".hikitsugi", hash(branch)),
    changes: git("status", "--porcelain", "-uno")
      .split("\n")
      .filter(Boolean)
      .slice(0, 30)
      .map(cleanPath),
  };
}
export function clean(s: string) {
  return s
    .replace(/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*/gi, "[private]")
    .replace(
      /(?:password|api[_-]?key|token|secret|authorization)\s*["']?\s*[:=].*|(?:sk-|ghp_|github_pat_|AKIA)[\w-]{8,}|[\w.+-]+@[\w.-]+\.\w+|\/(?:Users|home)\/\S+|https?:\/\/\S+|[\w+/=-]{40,}/gi,
      "[redacted]",
    )
    .replace(/[\x00-\x08\x0b-\x1f\x7f]/g, "");
}
// Repo paths and branch names are not prose. Slashes, long words and names such
// as task-queue-worker.ts are ordinary here, so match only credential shapes.
export function cleanPath(s: string) {
  return s
    .replace(
      /(?:password|api[_-]?key|token|secret|authorization)\s*["']?\s*[:=].*|(?<![a-z0-9])(?:sk-|ghp_|github_pat_|AKIA)[\w-]{8,}|[\w.+-]+@[a-z][\w-]*(?:\.[\w-]+)*\.[a-z]{2,}|(?=[a-z+=]*\d)[a-z0-9+=]{40,}/gi,
      "[redacted]",
    )
    .replace(/[\x00-\x1f\x7f]/g, "");
}
export type Ref = { path: string; key?: string; fingerprint?: string };
export type Item = {
  baseline?: Baseline;
  id: string;
  kind: string;
  summary: string;
  task?: string;
  next_step?: string;
  blockers?: string;
  rationale?: string;
  conditions?: string;
  links: string[];
  conflicts_with?: string[];
  evidence: Ref[];
  time: string;
  commit: string;
  source: string;
  state: string;
  reason?: string;
  verified?: string;
};
type FileChange = "created" | "modified" | "deleted";
type Baseline = { files: (Ref & { change?: FileChange })[]; partial: boolean };

// Compare working files against the checkpoint's commit, even after new commits.
// Omissions set partial. Their names go only to the optional callback.
export function snapshot(
  commit: string,
  onSkip?: (file: string) => void,
): Baseline {
  const files: Baseline["files"] = [];
  let partial = false;
  const skip = (file: string) => {
    partial = true;
    onSkip?.(file);
  };
  try {
    if (commit && !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(commit))
      throw Error("Invalid base");
    const tracked = commit
      ? git(
          "diff",
          "--no-ext-diff",
          "--no-textconv",
          "--no-renames",
          "--name-status",
          "-z",
          commit,
          "--",
        )
      : git("ls-files", "--cached", "-z");
    const untracked = git("ls-files", "--others", "--exclude-standard", "-z");
    const paths = new Map<string, FileChange>();
    const entries = tracked.split("\0");
    if (commit) {
      for (let i = 0; i + 1 < entries.length; i += 2) {
        paths.set(
          entries[i + 1],
          entries[i] === "A"
            ? "created"
            : entries[i] === "D"
              ? "deleted"
              : "modified",
        );
      }
    } else for (const file of entries) if (file) paths.set(file, "created");
    for (const file of untracked.split("\0"))
      if (file) paths.set(file, paths.has(file) ? "modified" : "created");
    const eligible = [...paths.keys()]
      .filter((file) => file.length <= 180 && eligiblePath(file))
      .slice(0, 100);
    const candidates = new Set(eligible);
    const ignored = ignoredPaths(eligible);
    for (const [file, change] of paths) {
      if (!candidates.has(file) || files.length >= 30) {
        skip(file);
        continue;
      }
      try {
        const ref = inspect({ path: file }, ignored);
        if (ref.fingerprint || !fs.lstatSync(file, { throwIfNoEntry: false }))
          files.push({ ...ref, change: ref.fingerprint ? change : "deleted" });
        else skip(file);
      } catch {
        skip(file);
      }
    }
  } catch {
    partial = true;
  }
  return { files, partial };
}

function changedPaths(old: Baseline | undefined, current: Baseline) {
  const fingerprints = (refs: Ref[]) =>
    new Map(refs.map((r) => [r.path, r.fingerprint ?? "missing"]));
  const before = fingerprints(old?.files ?? []);
  const after = fingerprints(current.files);
  return [...new Set([...before.keys(), ...after.keys()])].filter(
    (file) => before.get(file) !== after.get(file),
  );
}

// Size and modification time reveal another edit without reading the file.
function fileStamp(file: string) {
  try {
    const stat = fs.lstatSync(file, { bigint: true });
    return [file, String(stat.size), String(stat.mtimeNs)];
  } catch {
    return [file];
  }
}

export type AutomaticCheckpoint = {
  savedAt: string;
  commit: string;
  files: string[];
  partial: boolean;
  summary: string;
  changes: { path: string; kind: FileChange | "restored" }[];
  previousCommit?: string;
};

// Keep file observations separate from claims about what an agent accomplished.
// The caller holds the branch write lock, so multiple connected clients deduplicate.
export function autosave(db: DatabaseSync, ctx: ReturnType<typeof context>) {
  const previous = db.prepare("SELECT body FROM autosave WHERE id=1").get();
  const last:
    | {
        commit: string;
        baseline: Baseline;
        skipped?: string;
        checkpoint?: AutomaticCheckpoint;
      }
    | undefined = previous && JSON.parse(String(previous.body));
  const omitted: string[] = [];
  const baseline = snapshot(ctx.commit, (file) => omitted.push(file));
  // Keep one combined digest, never the names or contents of skipped files.
  const skipped = omitted.length
    ? hash(JSON.stringify(omitted.sort().map(fileStamp)))
    : undefined;
  const moved = last && last.commit !== ctx.commit;
  if (
    last &&
    !moved &&
    last.skipped === skipped &&
    JSON.stringify(last.baseline) === JSON.stringify(baseline)
  )
    return last.checkpoint;
  // Include files committed between observations, even with a clean working tree.
  const comparison = moved ? snapshot(last.commit) : baseline;
  const paths = moved
    ? comparison.files.map((ref) => ref.path)
    : changedPaths(last?.baseline, comparison);
  const files = [
    ...new Set([...paths, ...baseline.files.map((ref) => ref.path)]),
  ];
  const partial = !!(
    baseline.partial ||
    comparison.partial ||
    last?.baseline.partial ||
    files.length > 30
  );
  const checkpoint: AutomaticCheckpoint | undefined =
    files.length || moved || partial
      ? {
          savedAt: new Date().toISOString(),
          commit: ctx.commit,
          files: files.slice(0, 30),
          changes: files.slice(0, 30).map((file) => ({
            path: file,
            kind:
              baseline.files.find((r) => r.path === file)?.change ??
              comparison.files.find((r) => r.path === file)?.change ??
              "restored",
          })),
          previousCommit: moved ? last.commit : undefined,
          partial,
          summary: moved
            ? "HEAD changed. Review the commit and verify results."
            : partial && !files.length
              ? "Scan incomplete. Inspect the working tree."
              : "Working files changed. Inspect the diff and verify results.",
        }
      : undefined;
  const live = context();
  if (live.branch !== ctx.branch || live.commit !== ctx.commit)
    throw Error("Checkout changed during automatic checkpoint. Retry.");
  db.prepare("INSERT OR REPLACE INTO autosave(id,body) VALUES(1,?)").run(
    JSON.stringify({ commit: ctx.commit, baseline, skipped, checkpoint }),
  );
  return checkpoint;
}

function recovery(checkpoint: Item) {
  const current = snapshot(checkpoint.commit);
  const old = checkpoint.baseline;
  const paths = changedPaths(old, current);
  return {
    checkpoint: checkpoint.id,
    savedAt: checkpoint.time,
    files: paths.slice(0, 30),
    partial: !old || old.partial || current.partial || paths.length > 30,
    guidance: !old
      ? "Older checkpoint. Inspect current changes and verify progress."
      : paths.length || old.partial || current.partial
        ? "Inspect possible work since the checkpoint. Test outcomes are unknown."
        : "",
  };
}
function eligiblePath(file: string) {
  return !(
    cleanPath(file) !== file ||
    !/^(?! )[\p{L}\p{M}\p{N}_ ./()[\]{}@+$~,-]+$/u.test(file) ||
    file
      .split("/")
      .some(
        (p) =>
          !p ||
          p.startsWith(".") ||
          /^(node_modules|dist|build|vendor|coverage|target)$/i.test(p),
      ) ||
    /secret(?!ar)|password|credential|token(?!i[sz])|\.pem|\.key|id_rsa/i.test(
      file,
    )
  );
}
// A plain key names one top-level entry. A JSON Pointer such as
// /dependencies/redis reaches further. An exact top-level match always wins.
function lookup(value: unknown, key: string) {
  const own = (target: unknown, name: string) =>
    !!target &&
    typeof target === "object" &&
    (!Array.isArray(target) || /^(0|[1-9]\d*)$/.test(name)) &&
    Object.hasOwn(target, name);
  const steps = own(value, key) || !key.startsWith("/") ? [key] : pointer(key);
  for (const step of steps) {
    if (!own(value, step)) throw Error("Missing key");
    value = (value as Record<string, unknown>)[step];
  }
  return value;
}
export function inspect(
  { path: file, key }: Ref,
  ignored = ignoredPaths([file]),
): Ref {
  if (
    !eligiblePath(file) ||
    (key !== undefined &&
      (!key ||
        (key.startsWith("/") ? cleanPath : clean)(key) !== key ||
        /secret|password|token|credential/i.test(key))) ||
    ignored.has(file)
  )
    throw Error("Unsafe or ignored evidence path");
  try {
    const stat = fs.lstatSync(file);
    if (
      !stat.isFile() ||
      fs.realpathSync(file) !== path.resolve(file) ||
      stat.size > 262144
    )
      throw Error();
    const body = fs.readFileSync(file, "utf8");
    if (body.includes("\0")) throw Error();
    let value = body;
    if (key) {
      value = JSON.stringify(lookup(JSON.parse(body), key));
    }
    return { path: file, key, fingerprint: hash(value) };
  } catch {
    return { path: file, key };
  }
}
// Fingerprints are one-way. These few values are common enough to name.
const literals = new Map(["true", "false", "null"].map((v) => [hash(v), v]));

// Files that appeared since a commit, grouped by content. A long list proves
// nothing about any one file, so it is left empty.
function arrivals(commit: string) {
  const found = new Map<string, string[]>();
  if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(commit)) return found;
  const added = optionalGit(
    ...["diff", "--no-ext-diff", "--no-textconv", "--no-renames"],
    ...["--name-only", "--diff-filter=A", "-z", commit, "--"],
  );
  const untracked = optionalGit(
    ...["ls-files", "--others", "--exclude-standard", "-z"],
  );
  const files = [...new Set((added + "\0" + untracked).split("\0"))].filter(
    (file) => file && eligiblePath(file),
  );
  if (files.length > 100) return found;
  const ignored = ignoredPaths(files);
  for (const file of files) {
    if (ignored.has(file)) continue;
    const { fingerprint } = inspect({ path: file }, ignored);
    if (fingerprint && fingerprint !== hash(""))
      found.set(fingerprint, [...(found.get(fingerprint) ?? []), file]);
  }
  return found;
}

// These reports make claims that a later change could disprove.
const claims = ["failure", "decision", "constraint", "fix"];

export function evaluate(items: Item[]): Row[] {
  const paths = [
    ...new Set(items.flatMap((item) => item.evidence.map((ref) => ref.path))),
  ].filter(eligiblePath);
  const ignored = ignoredPaths(paths);
  const checks = new Map<string, string | undefined>();
  const records = new Map(items.map((item) => [item.id, item]));
  const added = new Map<string, ReturnType<typeof arrivals>>();
  // Follow a whole file to a new path only when one new file has its exact
  // content. Anything less certain still asks for a review.
  const destination = (ref: Ref, commit: string) => {
    if (ref.key || !ref.fingerprint || fs.existsSync(ref.path)) return;
    if (!added.has(commit)) added.set(commit, arrivals(commit));
    const matches = added.get(commit)!.get(ref.fingerprint) ?? [];
    return matches.length === 1 ? matches[0] : undefined;
  };
  return items.map((item) => {
    let warning =
      item.state === "suspect"
        ? item.id + " review requested: " + item.reason
        : "";
    let cause: Cause | undefined = warning
      ? { change: "review", trail: [item.id] }
      : undefined;
    // A checkpoint linking to an earlier one continues it. The earlier report
    // is history, so its files may move on, but its own prerequisites still count.
    const queue = [{ id: item.id, trail: [item.id], depth: 1, history: false }],
      seen = new Set<string>();
    let cited = !!item.evidence.length;
    const moved: { from: string; to: string }[] = [];
    while (queue.length && !warning) {
      const { id, trail, depth, history } = queue.shift()!;
      if (seen.has(id + history)) continue;
      seen.add(id + history);
      const record = records.get(id);
      const usable =
        record?.state === "active" ||
        (history && ["archived", "superseded"].includes(record?.state ?? ""));
      if (!record || !usable || depth > 16) {
        warning = trail.join(" → ") + " unavailable or inactive";
        cause = {
          change: record?.state === "suspect" ? "review" : "inactive",
          trail,
        };
        break;
      }
      for (const ref of history ? [] : record.evidence) {
        cited = true;
        const key = JSON.stringify([ref.path, ref.key]);
        if (!checks.has(key)) {
          try {
            checks.set(key, inspect(ref, ignored).fingerprint);
          } catch {
            checks.set(key, undefined);
          }
        }
        const live = checks.get(key);
        const to = live ? undefined : destination(ref, record.commit);
        if (to) {
          if (record === item) moved.push({ from: ref.path, to });
          continue;
        }
        if (!live || live !== ref.fingerprint) {
          warning =
            [...trail, ref.path + (ref.key ? "#" + ref.key : "")].join(" → ") +
            (live ? " changed" : " unavailable") +
            ". Retest before relying on this.";
          cause = {
            change: live ? "changed" : "missing",
            trail,
            path: ref.path,
            key: ref.key,
            before: literals.get(ref.fingerprint ?? ""),
            now: literals.get(live ?? ""),
          };
          break;
        }
      }
      for (const link of record.links) {
        const continues =
          record.kind === "checkpoint" &&
          records.get(link)?.kind === "checkpoint";
        queue.push({
          id: link,
          trail: [...trail, link],
          depth: continues ? depth : depth + 1,
          history: continues,
        });
      }
    }
    return {
      ...item,
      state: item.state === "active" && warning ? "suspect" : item.state,
      warning: ["active", "suspect"].includes(item.state) ? warning : "",
      cause: ["active", "suspect"].includes(item.state) ? cause : undefined,
      ...(moved.length ? { moved } : {}),
      ...(!warning &&
      !cited &&
      !item.verified &&
      item.state === "active" &&
      claims.includes(item.kind)
        ? { unsupported: true }
        : {}),
    };
  });
}
function open(file: string) {
  const db = new DatabaseSync(file);
  try {
    db.exec(
      "PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; BEGIN IMMEDIATE; CREATE TABLE IF NOT EXISTS records(id TEXT PRIMARY KEY, body TEXT NOT NULL); CREATE TABLE IF NOT EXISTS reviews(id TEXT REFERENCES records(id), body TEXT NOT NULL); CREATE TABLE IF NOT EXISTS autosave(id INTEGER PRIMARY KEY CHECK(id=1),body TEXT NOT NULL); CREATE TABLE IF NOT EXISTS activity(id TEXT PRIMARY KEY,body TEXT NOT NULL); PRAGMA user_version=3",
    );
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
export function index(dir: string) {
  const file = path.join(dir, "index.sqlite");
  try {
    return open(file);
  } catch (error) {
    // Only SQLITE_CORRUPT and SQLITE_NOTADB mean the file itself is damaged.
    const code = Number((error as { errcode?: number }).errcode) & 0xff;
    if (code !== 11 && code !== 26) throw error;
    // Blackboard still holds the reports. Set the damaged index aside.
    const suffix = ".damaged-" + Date.now();
    for (const end of ["", "-wal", "-shm"])
      if (fs.existsSync(file + end))
        fs.renameSync(file + end, file + suffix + end);
    return open(file);
  }
}
type Reviewed = { items: Item[]; rows: Row[] };
// Apply local reviews and explicit conflicts, then check current evidence.
export function assemble(db: DatabaseSync, items: Item[]): Reviewed {
  const byId = new Map(items.map((item) => [item.id, item]));
  for (const row of db
    .prepare("SELECT body FROM reviews ORDER BY rowid")
    .all()) {
    const update = JSON.parse(String(row.body));
    const item = byId.get(update.id);
    if (item) Object.assign(item, update);
  }
  const visible = items.filter((i) => i.state !== "deleted");
  const disputes = new Map<string, Item>();
  for (const item of visible)
    for (const id of item.conflicts_with ?? []) {
      const other = byId.get(id);
      if (item.state === "active" && !disputes.has(id)) disputes.set(id, item);
      if (other?.state === "active" && !disputes.has(item.id))
        disputes.set(item.id, other);
    }
  const rows = evaluate(
    visible.map((item) => {
      const other = disputes.get(item.id);
      return other && item.state === "active"
        ? {
            ...item,
            state: "suspect",
            reason: "Conflicting report: " + other.summary,
          }
        : item;
    }),
  );
  return { items: visible, rows: markHistory(rows) };
}
export function cached(db: DatabaseSync): Item[] {
  return db
    .prepare("SELECT body FROM records ORDER BY rowid")
    .all()
    .map((row) => JSON.parse(String(row.body)));
}
// Branch folders are named by hash, so find them through known branch names.
export function branchNames() {
  const names = new Set(
    optionalGit("for-each-ref", "--format=%(refname)", "refs/heads").split(
      "\n",
    ),
  );
  for (const entry of fs.readdirSync(".hikitsugi", { withFileTypes: true })) {
    const file = path.join(".hikitsugi", entry.name, "branch");
    if (entry.isDirectory() && fs.existsSync(file))
      names.add(fs.readFileSync(file, "utf8"));
  }
  return [...names].filter((name) => name.startsWith("refs/heads/"));
}
export function openBranch(branch: string) {
  const file = path.resolve(".hikitsugi", hash(branch), "index.sqlite");
  return fs.existsSync(file)
    ? new DatabaseSync(file, { readOnly: true })
    : undefined;
}
export function search(
  db: DatabaseSync,
  rows: Row[],
  query: string,
  limit: number,
) {
  const newest = rows.slice().reverse();
  const words = query.match(/[\p{L}\p{N}]+/gu);
  if (
    words?.length &&
    db
      .prepare("SELECT sqlite_compileoption_used('ENABLE_FTS5') AS enabled")
      .get()?.enabled
  ) {
    db.exec(
      "CREATE VIRTUAL TABLE IF NOT EXISTS lookup USING fts5(id UNINDEXED, content); DELETE FROM lookup",
    );
    const insert = db.prepare("INSERT INTO lookup VALUES (?,?)");
    for (const row of newest) insert.run(row.id, JSON.stringify(row));
    const ids = db
      .prepare(
        "SELECT id FROM lookup WHERE lookup MATCH ? ORDER BY rank,rowid LIMIT ?",
      )
      .all(words.map((word) => '"' + word + '"*').join(" AND "), limit);
    return ids.map(({ id }) => newest.find((row) => row.id === id));
  }
  return newest
    .filter((row) =>
      JSON.stringify(row).toLowerCase().includes(query.toLowerCase()),
    )
    .slice(0, limit);
}
// Only the newest checkpoint of a task speaks for it. Earlier ones are history.
export function markHistory(rows: Row[]): Row[] {
  const latest = new Map(
    rows
      .filter(
        (r) =>
          r.kind === "checkpoint" && ["active", "suspect"].includes(r.state),
      )
      .map((r) => [r.task, r.id]),
  );
  return rows.map((r) =>
    r.kind === "checkpoint" && latest.has(r.task) && latest.get(r.task) !== r.id
      ? { ...r, history: true }
      : r,
  );
}
export function brief(
  rows: Row[],
  task = "",
  files: string[] = [],
  budget = 4000,
) {
  const score = (r: Row) =>
    Number(r.task === task) * 20 +
    Number(r.evidence.some((e) => files.includes(e.path))) * 10 +
    Number(r.state === "active") * 4 +
    Number(!!r.evidence.length) -
    Number(!!r.history) * 40;
  const live = rows.filter((r) => ["active", "suspect"].includes(r.state));
  const ranked = live.slice().reverse();
  ranked.sort((a, b) => score(b) - score(a));
  const goal = live
    .filter((r) => r.kind === "checkpoint" && (!task || r.task === task))
    .at(-1);
  const verified = rows
    .filter(
      (r) => r.state === "active" && r.verified && (!task || r.task === task),
    )
    .sort((a, b) => a.verified!.localeCompare(b.verified!))
    .at(-1);
  const warnings = ranked.filter((r) => r.warning && !r.history);
  const result = {
    recovery: goal ? recovery(goal) : undefined,
    lastVerified: verified?.reason,
    goal: goal?.task,
    progress: goal?.summary,
    next: goal?.next_step,
    blockers: goal?.blockers,
    checkpointState: goal?.state,
    tasks: [...new Set(ranked.map((r) => r.task).filter(Boolean))].slice(0, 20),
    // Long projects can hold hundreds. The health summary groups them by cause.
    warnings: warnings.slice(0, 20).map((r) => r.warning),
    warningCount: warnings.length,
    records: [] as Row[],
    omitted: [] as string[],
    omittedCount: 0,
    budget,
  };
  let size = JSON.stringify(result).length;
  for (const record of ranked) {
    // The warning text and links already carry what cause and history say.
    const r = { ...record, baseline: undefined, cause: undefined };
    const length = JSON.stringify(r).length;
    if (size + length > budget * 4) {
      result.omittedCount++;
      if (result.omitted.length < 20) result.omitted.push(r.id);
    } else {
      size += length;
      result.records.push(r);
    }
  }
  return result;
}
