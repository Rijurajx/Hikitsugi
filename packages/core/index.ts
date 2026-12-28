import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";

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
    let candidates = 0;
    for (const [file, change] of paths) {
      if (
        file.length > 180 ||
        !eligiblePath(file) ||
        files.length >= 30 ||
        ++candidates > 100
      ) {
        skip(file);
        continue;
      }
      try {
        const ref = inspect({ path: file });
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
export function inspect({ path: file, key }: Ref): Ref {
  if (
    !eligiblePath(file) ||
    (key !== undefined &&
      (!key ||
        clean(key) !== key ||
        /secret|password|token|credential/i.test(key))) ||
    optionalGit("check-ignore", "--no-index", "--", file)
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
      const obj = JSON.parse(body);
      if (!obj || !Object.hasOwn(obj, key)) throw Error();
      value = JSON.stringify(obj[key]);
    }
    return { path: file, key, fingerprint: hash(value) };
  } catch {
    return { path: file, key };
  }
}
export function evaluate(items: Item[]) {
  const checks = new Map<string, string | undefined>();
  const records = new Map(items.map((item) => [item.id, item]));
  return items.map((item) => {
    let warning =
      item.state === "suspect"
        ? item.id + " review requested: " + item.reason
        : "";
    // A checkpoint linking to an earlier one continues it. The earlier report
    // is history, so its files may move on, but its own prerequisites still count.
    const queue = [{ id: item.id, trail: [item.id], depth: 1, history: false }],
      seen = new Set<string>();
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
        break;
      }
      for (const ref of history ? [] : record.evidence) {
        const key = JSON.stringify([ref.path, ref.key]);
        if (!checks.has(key)) {
          try {
            checks.set(key, inspect(ref).fingerprint);
          } catch {
            checks.set(key, undefined);
          }
        }
        const live = checks.get(key);
        if (!live || live !== ref.fingerprint) {
          warning =
            [...trail, ref.path + (ref.key ? "#" + ref.key : "")].join(" → ") +
            (live ? " changed" : " unavailable") +
            ". Retest before relying on this.";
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
    };
  });
}
export function index(dir: string) {
  const db = new DatabaseSync(path.join(dir, "index.sqlite"));
  db.exec(
    "PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; BEGIN IMMEDIATE; CREATE TABLE IF NOT EXISTS records(id TEXT PRIMARY KEY, body TEXT NOT NULL); CREATE TABLE IF NOT EXISTS reviews(id TEXT REFERENCES records(id), body TEXT NOT NULL); CREATE TABLE IF NOT EXISTS autosave(id INTEGER PRIMARY KEY CHECK(id=1),body TEXT NOT NULL); CREATE TABLE IF NOT EXISTS activity(id TEXT PRIMARY KEY,body TEXT NOT NULL); PRAGMA user_version=3",
  );
  return db;
}
export function search(
  db: DatabaseSync,
  rows: ReturnType<typeof evaluate>,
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
export function brief(
  rows: ReturnType<typeof evaluate>,
  task = "",
  files: string[] = [],
  budget = 4000,
) {
  const score = (r: (typeof rows)[number]) =>
    Number(r.task === task) * 20 +
    Number(r.evidence.some((e) => files.includes(e.path))) * 10 +
    Number(r.state === "active") * 4 +
    Number(!!r.evidence.length);
  const ranked = rows
    .filter((r) => ["active", "suspect"].includes(r.state))
    .reverse()
    .sort((a, b) => score(b) - score(a));
  const checkpoints = rows.filter(
    (r) => r.kind === "checkpoint" && ["active", "suspect"].includes(r.state),
  );
  const goal = checkpoints.filter((r) => !task || r.task === task).at(-1);
  const verified = rows
    .filter(
      (r) => r.state === "active" && r.verified && (!task || r.task === task),
    )
    .sort((a, b) => a.verified!.localeCompare(b.verified!))
    .at(-1);
  const result = {
    recovery: goal ? recovery(goal) : undefined,
    lastVerified: verified?.reason,
    goal: goal?.task,
    progress: goal?.summary,
    next: goal?.next_step,
    blockers: goal?.blockers,
    checkpointState: goal?.state,
    tasks: [...new Set(ranked.map((r) => r.task).filter(Boolean))],
    warnings: ranked.filter((r) => r.warning).map((r) => r.warning),
    records: [] as typeof rows,
    omitted: [] as string[],
    budget,
  };
  for (const record of ranked) {
    const r = { ...record, baseline: undefined };
    if (JSON.stringify(result).length + JSON.stringify(r).length > budget * 4)
      result.omitted.push(r.id);
    else result.records.push(r);
  }
  return result;
}
