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
    dir: path.resolve(".continuum", hash(branch)),
    changes: git("status", "--porcelain", "-uno")
      .split("\n")
      .filter(Boolean)
      .slice(0, 30)
      .map(clean),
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
export type Ref = { path: string; key?: string; fingerprint?: string };
export type Item = {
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
export function inspect({ path: file, key }: Ref): Ref {
  if (
    clean(file) !== file ||
    (key !== undefined &&
      (!key ||
        clean(key) !== key ||
        /secret|password|token|credential/i.test(key)))
  )
    throw Error("Unsafe evidence reference");
  if (
    !/^[\w/-][\w./ -]*$/.test(file) ||
    file
      .split("/")
      .some(
        (p) =>
          !p ||
          p.startsWith(".") ||
          /^(node_modules|dist|build|vendor|coverage|target)$/i.test(p),
      ) ||
    /secret|password|credential|token|\.pem|\.key|id_rsa/i.test(file) ||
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
    const queue = [{ id: item.id, trail: [item.id] }],
      seen = new Set<string>();
    while (queue.length && !warning) {
      const { id, trail } = queue.shift()!;
      if (seen.has(id)) continue;
      seen.add(id);
      const record = records.get(id);
      if (!record || record.state !== "active" || trail.length > 16) {
        warning = trail.join(" → ") + " unavailable or inactive";
        break;
      }
      for (const ref of record.evidence) {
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
      for (const link of record.links)
        queue.push({ id: link, trail: [...trail, link] });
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
    "PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; BEGIN IMMEDIATE; CREATE TABLE IF NOT EXISTS records(id TEXT PRIMARY KEY, body TEXT NOT NULL); CREATE TABLE IF NOT EXISTS reviews(id TEXT REFERENCES records(id), body TEXT NOT NULL); PRAGMA user_version=1",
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
  for (const r of ranked) {
    if (JSON.stringify(result).length + JSON.stringify(r).length > budget * 4)
      result.omitted.push(r.id);
    else result.records.push(r);
  }
  return result;
}
