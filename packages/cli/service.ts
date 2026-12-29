import fs from "node:fs";
import path from "node:path";
import { z } from "zod/v4";
import {
  git,
  optionalGit,
  assemble,
  branchNames,
  brief,
  cached,
  clean,
  cleanPath,
  context,
  evaluate,
  hash,
  index,
  inspect,
  openBranch,
  search,
  snapshot,
  autosave,
  type Item,
} from "../core/index.ts";
import { activity, observe, type Observation } from "../core/activity.ts";
import {
  cite,
  health,
  type Attention,
  type Facts,
  type Other,
  type Row,
} from "../core/health.ts";
import { connect, LIMIT } from "./board.ts";
import { integrationProblems, integrationStatus } from "./integrations.ts";
const text = z.string().trim().min(1).max(500).transform(clean);
const id = z.string().regex(/^[0-9a-f]{20}$/);
const evidence = z
  .array(
    z.object({
      path: z.string().max(180),
      key: z.string().max(200).optional(),
    }),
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
    branch: z.string().trim().min(1).max(250).optional(),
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
          "Automatic checkpoint unavailable. Check hikitsugi status. Retrying.",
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
const full =
  "Continue on a new Git branch. It can load the notes from this one by name.";
const reinstall = "Run npm install --global hikitsugi, then hikitsugi status.";
const nearlyFull = LIMIT * 0.9;
const normal = (text = "") => text.toLowerCase().replace(/\s+/g, " ").trim();
function sameFinding(a: Item, b: Item, evidence = true) {
  const parts = (item: Item) =>
    JSON.stringify([
      item.kind,
      normal(item.summary),
      normal(item.rationale),
      normal(item.conditions),
      item.task ?? "",
      item.links,
      item.conflicts_with ?? [],
      evidence &&
        item.evidence.map((ref) => [ref.path, ref.key, ref.fingerprint]),
    ]);
  return b.kind !== "checkpoint" && parts(a) === parts(b);
}
// Tell the agent now, while it still knows what the note was based on.
function advice(item: Item, supported: boolean) {
  const unread = item.evidence.filter((ref) => !ref.fingerprint);
  if (unread.length)
    return (
      "Could not read " +
      unread.map(cite).join(", ") +
      ", so this note is flagged for review. Check the path and key. Nested JSON keys look like /dependencies/redis. Save the same text again with readable evidence to fix it."
    );
  if (supported) return undefined;
  const text = [item.summary, item.rationale, item.conditions].join(" ");
  const named = new Set(text.match(/[\w@][\w@./-]*\.[a-z]\w*/gi));
  const files = [...named].slice(0, 20).filter((file) => {
    try {
      return !!inspect({ path: file }).fingerprint;
    } catch {
      return false;
    }
  });
  return (
    "This note cites nothing, so no later change can flag it. If it depends on a file or JSON key, save the same text again with evidence." +
    (files.length ? " It mentions " + files.slice(0, 5).join(", ") + "." : "")
  );
}
function readBranch(branch: string): Row[] {
  const known = branchNames().includes(branch) && openBranch(branch);
  if (!known) throw Error("No memory found for branch " + cleanPath(branch));
  try {
    return assemble(known, cached(known)).rows;
  } finally {
    known.close();
  }
}
// Memory stays with its branch. Point to work saved elsewhere, newest first.
function others(current: string): Other[] {
  const found: Other[] = [];
  for (const branch of branchNames()) {
    if (branch === current) continue;
    let db;
    try {
      db = openBranch(branch);
      const last = db
        ?.prepare(
          "SELECT body FROM records WHERE json_extract(body,'$.kind')='checkpoint' ORDER BY json_extract(body,'$.time') DESC LIMIT 1",
        )
        .get();
      if (!last) continue;
      const { task, time } = JSON.parse(String(last.body));
      found.push({
        branch: cleanPath(branch.replace("refs/heads/", "")),
        task,
        savedAt: time,
      });
    } catch {
      // A damaged neighbour must not block this branch.
    } finally {
      db?.close();
    }
  }
  return found.sort((a, b) => b.savedAt!.localeCompare(a.savedAt!)).slice(0, 5);
}
function storageNotices(dir: string): Attention[] {
  const damaged = fs
    .readdirSync(dir)
    .filter((file) => file.includes("index.sqlite.damaged-"));
  return damaged.length
    ? [
        {
          what: "The local index was damaged and has been rebuilt",
          why: "Saved notes were recovered. Your earlier reviews were not.",
          action:
            "Review old records again, then delete the .damaged files in .hikitsugi.",
        },
      ]
    : [];
}
async function execute(name: Tool, args: unknown) {
  guard(".hikitsugi");
  if (
    git("ls-files", "--", ".hikitsugi") ||
    !optionalGit("check-ignore", "--", ".hikitsugi/ready")
  )
    throw Error("Private directory exposed. Check Git excludes and run init.");
  if (!fs.existsSync(".hikitsugi/ready"))
    throw Error("Run hikitsugi init first");
  const ctx = context();
  fs.mkdirSync(ctx.dir, { recursive: true, mode: 0o700 });
  const db = index(ctx.dir);
  try {
    if (name === "hook") {
      observe(db, ctx, args as Observation);
      return { captured: true };
    }
    if (name === "autosave") return { automatic: autosave(db, ctx) };
    fs.writeFileSync(path.join(ctx.dir, "branch"), ctx.branch);
    const reading = [
      "status",
      "get_handover",
      "search_memory",
      "explain_memory",
    ].includes(name);
    const notices: Attention[] = [];
    // Reads fall back to the local index, so a broken install hides nothing.
    const board = await connect(ctx.dir, () => cached(db)).catch((error) => {
      if (reading) return undefined;
      throw Error(
        "Blackboard could not start, so nothing was saved. " + reinstall,
        { cause: error },
      );
    });
    try {
      const items = board ? await board.read() : cached(db);
      if (!board)
        notices.push({
          what: "Blackboard could not start",
          why: "This is the last local copy, and new notes cannot be saved.",
          action: reinstall,
          blocking: true,
        });
      if (board?.unreadable())
        notices.push({
          what: board.unreadable() + " saved record(s) could not be read",
          why: "The stored text is damaged. Every other record is intact.",
          action: "Save the missing notes again if they still matter.",
        });
      if (items.length >= nearlyFull)
        notices.push({
          what: `This branch holds ${items.length} of ${LIMIT} records`,
          why: "New notes are refused once it is full. Existing notes stay readable.",
          action: full,
        });
      const upsert = db.prepare("INSERT OR REPLACE INTO records VALUES(?,?)");
      const existing = new Map(
        db
          .prepare("SELECT id,body FROM records")
          .all()
          .map((row) => [row.id, row.body]),
      );
      for (const item of items) {
        const body = JSON.stringify(item);
        if (existing.get(item.id) !== body) upsert.run(item.id, body);
      }
      const { items: visible, rows } = assemble(db, items);
      const synced = new Date().toISOString();
      if (context().branch !== ctx.branch)
        throw Error("Branch changed. Retry.");
      if (name === "status" || name === "get_handover") {
        const automatic = autosave(db, ctx);
        const observed = activity(db, automatic?.savedAt ?? ctx.commit);
        const { task, files, budget, branch } =
          name === "status"
            ? ({} as z.infer<typeof schemas.get_handover>)
            : schemas.get_handover.parse(args);
        const wanted =
          branch && "refs/heads/" + branch.replace(/^refs\/heads\//, "");
        const elsewhere = wanted && wanted !== ctx.branch;
        const source = elsewhere ? readBranch(wanted) : rows;
        const summary = brief(source, task, files, budget);
        const facts: Facts = {
          ...summary,
          automatic,
          activity:
            (task && task !== observed?.goal) || elsewhere
              ? undefined
              : observed,
          rows: source,
          otherBranches: summary.recovery ? [] : others(ctx.branch),
          notices: [
            ...notices,
            ...storageNotices(ctx.dir),
            ...(name === "status" ? integrationProblems() : []),
          ],
        };
        const shared = {
          health: health(facts),
          ...summary,
          automatic,
          activity: facts.activity,
          changes: ctx.changes,
          branch: cleanPath(ctx.branch),
          ...(facts.otherBranches?.length
            ? { otherBranches: facts.otherBranches }
            : {}),
          ...(elsewhere ? { loadedFrom: cleanPath(wanted) } : {}),
          synced,
        };
        if (name === "get_handover") return shared;
        return {
          schema: 1,
          commit: ctx.commit,
          blackboard: board ? "connected" : "unavailable",
          integration: integrationStatus(),
          ...shared,
          timeline: rows,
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
          [...data.links, ...data.conflicts_with].some(
            (link) => !visible.some((i) => i.id === link),
          )
        )
          throw Error("Unknown record in links or conflicts_with");
        if (items.length >= LIMIT)
          throw Error(
            "This branch has reached " +
              LIMIT +
              " records. Nothing was saved. " +
              full,
          );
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
          evidence: data.evidence.map((ref) => inspect(ref)),
        };
        // Agents often repeat a finding under a new key. Keep the first report
        // while it is still current. Checkpoints always record a new moment.
        const same = rows.find(
          (row) => row.state === "active" && sameFinding(row, item),
        );
        if (same) return { id: same.id, duplicate: true };
        // The same text with evidence completes a note that had none to check.
        const bare = visible.find(
          (old) =>
            old.state === "active" &&
            sameFinding(old, item, false) &&
            !old.evidence.some((ref) => ref.fingerprint),
        );
        if (bare && item.evidence.some((ref) => ref.fingerprint)) {
          const update = { id: bare.id, evidence: item.evidence };
          db.prepare("INSERT INTO reviews VALUES(?,?)").run(
            bare.id,
            JSON.stringify(update),
          );
          const problem = advice(item, true);
          return {
            id: bare.id,
            evidence: "added",
            ...(problem ? { advice: problem } : {}),
          };
        }
        if (context().branch !== ctx.branch)
          throw Error("Branch changed. Retry.");
        await board!.append(item);
        upsert.run(id, JSON.stringify(item));
        const supported =
          !!item.evidence.length ||
          !evaluate([...visible, item]).at(-1)?.unsupported;
        const problem = advice(item, supported);
        return { id, synced, ...(problem ? { advice: problem } : {}) };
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
                ? {
                    verified: synced,
                    // Confirming accepts today's files. A moved file keeps
                    // its new path, and one that is gone is no longer cited.
                    evidence: item.evidence
                      .map((ref) => {
                        const move = rows
                          .find((row) => row.id === id)
                          ?.moved?.find(({ from }) => from === ref.path);
                        return inspect({ ...ref, path: move?.to ?? ref.path });
                      })
                      .filter((ref) => ref.fingerprint),
                  }
                : {}),
            };
      db.prepare("INSERT INTO reviews VALUES(?,?)").run(
        id,
        JSON.stringify(update),
      );
      return update;
    } finally {
      await board?.close();
    }
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  } finally {
    if (db.isTransaction) db.exec("COMMIT");
    db.close();
  }
}
