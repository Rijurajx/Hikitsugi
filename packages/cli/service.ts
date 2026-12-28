import fs from "node:fs";
import { z } from "zod/v4";
import {
  git,
  optionalGit,
  brief,
  clean,
  cleanPath,
  context,
  evaluate,
  hash,
  index,
  inspect,
  search,
  snapshot,
  autosave,
  type Item,
} from "../core/index.ts";
import { activity, observe, type Observation } from "../core/activity.ts";
import { connect } from "./board.ts";
import { integrationStatus } from "./integrations.ts";
const text = z.string().trim().min(1).max(500).transform(clean);
const id = z.string().regex(/^[0-9a-f]{20}$/);
const evidence = z
  .array(
    z.object({ path: z.string().max(180), key: z.string().max(80).optional() }),
  )
  .max(8)
  .default([]);
const common = {
  task: text.optional(),
  evidence,
  links: z.array(id).max(8).default([]),
  idempotency_key: z.string().min(1).max(200),
  conflicts_with: z.array(id).max(8).default([]),
};
export const schemas = {
  save_checkpoint: z.object({
    ...common,
    task: text,
    progress: text,
    next_step: text,
    blockers: text.optional(),
  }),
  record_memory: z.object({
    ...common,
    kind: z.enum([
      "failure",
      "decision",
      "constraint",
      "fix",
      "preference",
      "task",
    ]),
    summary: text,
    rationale: text.optional(),
    conditions: text.optional(),
  }),
  get_handover: z.object({
    task: text.optional(),
    files: z
      .array(z.string().trim().min(1).max(500).transform(cleanPath))
      .max(20)
      .optional(),
    budget: z.number().int().min(200).max(12000).optional(),
  }),
  search_memory: z.object({
    query: text,
    limit: z.number().int().min(1).max(20).default(5),
  }),
  explain_memory: z.object({ id }),
  review_memory: z.object({
    id,
    action: z.enum(["request_review"]),
    reason: text,
  }),
};
export const review = z.object({
  id,
  action: z.enum([
    "active",
    "invalidated",
    "archived",
    "superseded",
    "deleted",
    "request_review",
  ]),
  reason: text,
});
type Tool =
  keyof typeof schemas | "status" | "review" | "start" | "autosave" | "hook";
let pending = Promise.resolve();
export function run(name: Tool, args: unknown = {}) {
  const result = pending.then(() => execute(name, args));
  pending = result.then(
    () => {},
    () => {},
  );
  return result;
}

export function monitorChanges() {
  let busy = false;
  let reported = false;
  async function capture() {
    if (busy) return;
    busy = true;
    try {
      await run("autosave");
      reported = false;
    } catch {
      if (!reported)
        console.error(
          "Automatic checkpoint unavailable. Check continuum status. Retrying.",
        );
      reported = true;
    } finally {
      busy = false;
    }
  }
  void capture();
  const timer = setInterval(capture, 5000);
  timer.unref();
  return () => {
    clearInterval(timer);
    void capture();
  };
}
export function guard(dir: string) {
  if (fs.lstatSync(dir, { throwIfNoEntry: false })?.isSymbolicLink())
    throw Error("Refusing linked storage");
  if (fs.existsSync(dir))
    for (const e of fs.readdirSync(dir, {
      withFileTypes: true,
      recursive: true,
    }))
      if (e.isSymbolicLink()) throw Error("Refusing linked storage");
}
async function execute(name: Tool, args: unknown) {
  guard(".continuum");
  if (
    git("ls-files", "--", ".continuum") ||
    !optionalGit("check-ignore", "--", ".continuum/ready")
  )
    throw Error("Private directory exposed. Check Git excludes and run init.");
  if (!fs.existsSync(".continuum/ready"))
    throw Error("Run continuum init first");
  const ctx = context();
  fs.mkdirSync(ctx.dir, { recursive: true, mode: 0o700 });
  const db = index(ctx.dir);
  try {
    if (name === "hook") {
      observe(db, ctx, args as Observation);
      return { captured: true };
    }
    if (name === "autosave") return { automatic: autosave(db, ctx) };
    const board = await connect(ctx.dir);
    try {
      const items = await board.read();
      const upsert = db.prepare("INSERT OR REPLACE INTO records VALUES(?,?)");
      for (const item of items) upsert.run(item.id, JSON.stringify(item));
      for (const row of db
        .prepare("SELECT body FROM reviews ORDER BY rowid")
        .all()) {
        const update = JSON.parse(String(row.body));
        const item = items.find((i) => i.id === update.id);
        if (item) Object.assign(item, update);
      }
      const visible = items.filter((i) => i.state !== "deleted");
      const rows = evaluate(
        visible.map((item) => {
          const conflict = visible.find(
            (other) =>
              other.state === "active" &&
              ((other.conflicts_with || []).includes(item.id) ||
                (item.conflicts_with || []).includes(other.id)),
          );
          return conflict && item.state === "active"
            ? {
                ...item,
                state: "suspect",
                reason: "Conflicting report " + conflict.id,
              }
            : item;
        }),
      );
      const synced = new Date().toISOString();
      if (context().branch !== ctx.branch)
        throw Error("Branch changed. Retry.");
      if (name === "status" || name === "get_handover") {
        const automatic = autosave(db, ctx);
        const observed = activity(db, automatic?.savedAt ?? ctx.commit);
        if (name === "status")
          return {
            schema: 1,
            branch: cleanPath(ctx.branch),
            commit: ctx.commit,
            changes: ctx.changes,
            synced,
            blackboard: "connected",
            integration: integrationStatus(),
            automatic,
            activity: observed,
            ...brief(rows),
            timeline: rows,
          };

        const { task, files, budget } = schemas.get_handover.parse(args);
        return {
          ...brief(rows, task, files, budget),
          automatic,
          activity: task && task !== observed?.goal ? undefined : observed,
          changes: ctx.changes,
          branch: cleanPath(ctx.branch),
          synced,
        };
      }
      if (name === "search_memory") {
        const { query, limit } = schemas.search_memory.parse(args);
        return { records: search(db, rows, query, limit) };
      }
      if (
        name === "save_checkpoint" ||
        name === "record_memory" ||
        name === "start"
      ) {
        const data =
          schemas[name === "start" ? "save_checkpoint" : name].parse(args);
        const id = hash(data.idempotency_key).slice(0, 20);
        const previous = items.find((r) => r.id === id);
        if (previous) return { id, duplicate: true };
        if (
          items.length >= 500 ||
          [...data.links, ...data.conflicts_with].some(
            (link) => !visible.some((i) => i.id === link),
          )
        )
          throw Error("Board full or unknown dependency");
        const { idempotency_key, ...fields } = data;
        const detail =
          "progress" in fields
            ? { kind: "checkpoint", summary: fields.progress }
            : fields;
        const item: Item = {
          ...fields,
          ...detail,
          id: hash(idempotency_key).slice(0, 20),
          time: synced,
          commit: ctx.commit,
          source: name === "start" ? "user task" : "agent report",
          ...("progress" in fields ? { baseline: snapshot(ctx.commit) } : {}),
          state: "active",
          evidence: data.evidence.map(inspect),
        };
        if (context().branch !== ctx.branch)
          throw Error("Branch changed. Retry.");
        await board.append(item);
        upsert.run(id, JSON.stringify(item));
        return { id, synced };
      }
      const { id } = schemas.explain_memory.parse(args);
      const item = visible.find((r) => r.id === id);
      if (!item) throw Error("Unknown memory");
      if (name === "explain_memory")
        return {
          record: rows.find((r) => r.id === id),
          history: db
            .prepare("SELECT body FROM reviews WHERE id=?")
            .all(id)
            .slice(-10),
        };
      const { action, reason } = (
        name === "review" ? review : schemas.review_memory
      ).parse(args);
      if (action === "request_review" && item.state !== "active")
        throw Error("Only active reports can be flagged");
      const update =
        action === "request_review"
          ? { id, reason, state: "suspect" }
          : {
              id,
              reason,
              state: action,
              ...(action === "active"
                ? { verified: synced, evidence: item.evidence.map(inspect) }
                : {}),
            };
      db.prepare("INSERT INTO reviews VALUES(?,?)").run(
        id,
        JSON.stringify(update),
      );
      return update;
    } finally {
      await board.close();
    }
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  } finally {
    if (db.isTransaction) db.exec("COMMIT");
    db.close();
  }
}
