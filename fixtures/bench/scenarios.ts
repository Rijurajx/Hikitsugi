import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { context, git } from "../../packages/core/index.ts";
import { LIMIT } from "../../packages/cli/board.ts";
import { run } from "../../packages/cli/service.ts";

// Every scenario runs the real service and the real Blackboard server in its
// own disposable repository. Labels say which records a careful reviewer would
// want to recheck, including cases where Hikitsugi is expected to be wrong.
type Fact = {
  name: string;
  path?: string;
  key?: string;
  on?: string[];
  review: boolean;
};
export type Detection = {
  category: string;
  title: string;
  setup: string;
  facts: Fact[];
  change: (ids: Record<string, string>) => unknown;
  note?: string;
};
export type Behaviour = {
  category: string;
  title: string;
  setup: string;
  expected: string;
  check: () => Promise<unknown>;
};

const write = (file: string, body: unknown) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(
    file,
    typeof body === "string" ? body : JSON.stringify(body, null, 2),
  );
};
const config = (values: object = {}) =>
  write("config.json", { worker: false, port: 80, retries: 3, ...values });
const packages = (redis: string, lodash = "4.0.0") =>
  write("package.json", { name: "demo", dependencies: { redis, lodash } });
const commit = (message = "change") => {
  git("add", ".");
  git(
    "-c",
    "user.name=Fixture",
    "-c",
    "user.email=fixture@example.org",
    "commit",
    "-qm",
    message,
  );
};
export function repository() {
  const cwd = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "hikitsugi-bench-")),
  );
  process.chdir(cwd);
  process.env.HOME = cwd;
  git("init", "-b", "main");
  config();
  packages("4.0.0");
  write("src/queue.ts", "export const queue = 1;\n");
  write("src/auth.ts", "export const auth = 1;\n");
  commit("fixture");
  fs.appendFileSync(".git/info/exclude", "\n/.hikitsugi/\n");
  fs.mkdirSync(".hikitsugi");
  fs.writeFileSync(".hikitsugi/ready", "1");
  return cwd;
}
let keys = 0;
export async function save(
  name: "record_memory" | "save_checkpoint",
  args: object,
) {
  const result = await run(name, { idempotency_key: "k" + ++keys, ...args });
  assert("id" in result && typeof result.id === "string");
  return result.id;
}
const checkpoint = (task: string, extra: object = {}) =>
  save("save_checkpoint", {
    task,
    progress: task + " started",
    next_step: "Continue " + task,
    ...extra,
  });
export async function status() {
  const result = await run("status");
  assert("timeline" in result);
  return result;
}
export async function handover(args: object = {}) {
  const result = await run("get_handover", args);
  assert("health" in result && "records" in result);
  return result;
}
const review = (id: string, action: string) =>
  run("review", { id, action, reason: "Checked by the fixture" });
const board = () =>
  fs.globSync(path.join(context().dir, ".blackboard/*/state.json"))[0];

const queue = (review = true): Fact[] => [
  { name: "Workers are disabled", path: "config.json", key: "worker", review },
  { name: "Use an external queue", on: ["Workers are disabled"], review },
  {
    name: "Keep the server on port 80",
    path: "config.json",
    key: "port",
    review: false,
  },
  { name: "Write logs as JSON", review: false },
];
const file = (review: boolean): Fact[] => [
  { name: "Queue module has no retries", path: "src/queue.ts", review },
  { name: "Auth stays synchronous", path: "src/auth.ts", review: false },
  { name: "Write logs as JSON", review: false },
];

const redis = (review: boolean): Fact[] => [
  {
    name: "Redis 4 lacks streams support",
    path: "package.json",
    key: "/dependencies/redis",
    review,
  },
  {
    name: "Package name stays demo",
    path: "package.json",
    key: "name",
    review: false,
  },
];

export const detections: Detection[] = [
  {
    category: "Invalidation",
    title: "A setting changes",
    setup: "A failure cites config.json worker, and a decision builds on it.",
    facts: queue(),
    change: () => config({ worker: true }),
  },
  {
    category: "Invalidation",
    title: "Another setting in the same file changes",
    setup: "Records cite worker and port. Only retries changes.",
    facts: queue(false),
    change: () => config({ retries: 9 }),
  },
  {
    category: "Invalidation",
    title: "The file is reformatted",
    setup: "Records cite single JSON keys. Only whitespace changes.",
    facts: queue(false),
    change: () =>
      write("config.json", '{"retries":3,"port":80,"worker":false}'),
  },
  {
    category: "Invalidation",
    title: "A dependency version changes",
    setup: "A decision cites the dependencies in package.json.",
    facts: [
      {
        name: "Redis 4 lacks streams support",
        path: "package.json",
        key: "dependencies",
        review: true,
      },
      {
        name: "Package name stays demo",
        path: "package.json",
        key: "name",
        review: false,
      },
      { name: "Write logs as JSON", review: false },
    ],
    change: () => packages("5.0.0"),
  },
  {
    category: "Invalidation",
    title: "An unrelated dependency changes",
    setup: "The decision is about redis. Only lodash changes.",
    facts: [
      {
        name: "Redis 4 lacks streams support",
        path: "package.json",
        key: "dependencies",
        review: false,
      },
      { name: "Write logs as JSON", review: false },
    ],
    change: () => packages("4.0.0", "4.1.0"),
    note: "The note cites every dependency. Citing /dependencies/redis avoids this.",
  },
  {
    category: "Invalidation",
    title: "An unrelated dependency changes, with precise evidence",
    setup: "The decision cites /dependencies/redis. Only lodash changes.",
    facts: redis(false),
    change: () => packages("4.0.0", "4.1.0"),
  },
  {
    category: "Invalidation",
    title: "One cited dependency changes",
    setup: "The decision cites /dependencies/redis, which is upgraded.",
    facts: redis(true),
    change: () => packages("5.0.0"),
  },
  {
    category: "Invalidation",
    title: "One cited dependency is removed",
    setup: "The decision cites /dependencies/redis, which is dropped.",
    facts: redis(true),
    change: () =>
      write("package.json", {
        name: "demo",
        dependencies: { lodash: "4.0.0" },
      }),
  },
  {
    category: "Invalidation",
    title: "A cited file is deleted",
    setup: "A record cites src/queue.ts.",
    facts: file(true),
    change: () => fs.unlinkSync("src/queue.ts"),
  },
  {
    category: "Invalidation",
    title: "A cited file is renamed without edits",
    setup: "A record cites src/queue.ts, which moves unchanged.",
    facts: file(false),
    change: () => fs.renameSync("src/queue.ts", "src/jobs.ts"),
  },
  {
    category: "Invalidation",
    title: "A renamed file is edited later",
    setup:
      "A record cites src/queue.ts, which moves, is committed and changes.",
    facts: file(true),
    change: async () => {
      fs.renameSync("src/queue.ts", "src/jobs.ts");
      commit();
      await status();
      write("src/jobs.ts", "export const queue = 2;\n");
    },
  },
  {
    category: "Invalidation",
    title: "A cited file is split into two identical copies",
    setup: "A record cites src/queue.ts. It is replaced by two exact copies.",
    facts: file(false),
    change: () => {
      fs.copyFileSync("src/queue.ts", "src/jobs.ts");
      fs.renameSync("src/queue.ts", "src/tasks.ts");
    },
    note: "The advice still holds, but it is unclear which copy it is about. Hikitsugi asks for a review.",
  },
  {
    category: "Invalidation",
    title: "A cited file moves and changes",
    setup: "A record cites src/queue.ts, which moves and gains retries.",
    facts: file(true),
    change: () => {
      fs.unlinkSync("src/queue.ts");
      write("lib/queue.ts", "export const queue = 2;\n");
    },
  },
  {
    category: "Invalidation",
    title: "Only a comment changes in a cited file",
    setup: "A record cites the whole of src/queue.ts.",
    facts: file(false),
    change: () =>
      write("src/queue.ts", "// Job queue\nexport const queue = 1;\n"),
    note: "Whole-file evidence cannot tell a comment from code.",
  },
  {
    category: "Invalidation",
    title: "A change four links away",
    setup: "Each decision builds on the one before.",
    facts: [
      {
        name: "Workers are disabled",
        path: "config.json",
        key: "worker",
        review: true,
      },
      {
        name: "Use an external queue",
        on: ["Workers are disabled"],
        review: true,
      },
      {
        name: "Run Redis in production",
        on: ["Use an external queue"],
        review: true,
      },
      {
        name: "Budget for a Redis host",
        on: ["Run Redis in production"],
        review: true,
      },
      { name: "Write logs as JSON", review: false },
    ],
    change: () => config({ worker: true }),
  },
  {
    category: "Invalidation",
    title: "Two causes change together",
    setup: "Separate decisions cite a setting and a source file.",
    facts: [
      ...queue(),
      {
        name: "Queue module has no retries",
        path: "src/queue.ts",
        review: true,
      },
      { name: "Auth stays synchronous", path: "src/auth.ts", review: false },
    ],
    change: () => {
      config({ worker: true });
      write("src/queue.ts", "export const queue = 2;\n");
    },
  },
  {
    category: "Invalidation",
    title: "A change is reverted",
    setup: "worker is enabled and then disabled again.",
    facts: queue(false),
    change: async () => {
      config({ worker: true });
      await status();
      config();
    },
  },
  {
    category: "Invalidation",
    title: "The agent cited nothing",
    setup: "The worker decision was saved without evidence.",
    facts: [
      { name: "Workers are disabled", review: true },
      {
        name: "Use an external queue",
        on: ["Workers are disabled"],
        review: true,
      },
      {
        name: "Keep the server on port 80",
        path: "config.json",
        key: "port",
        review: false,
      },
    ],
    change: () => config({ worker: true }),
    note: "Hikitsugi can only follow evidence and links an agent recorded.",
  },
  {
    category: "Git",
    title: "The change is staged",
    setup: "worker is enabled and staged.",
    facts: queue(),
    change: () => {
      config({ worker: true });
      git("add", ".");
    },
  },
  {
    category: "Git",
    title: "The change is committed",
    setup: "worker is enabled and committed.",
    facts: queue(),
    change: () => {
      config({ worker: true });
      commit();
    },
  },
  {
    category: "Review",
    title: "A rejected approach works again",
    setup: "The user invalidates the failure a decision was built on.",
    facts: [
      {
        name: "Use an external queue",
        on: ["Workers are disabled"],
        review: true,
      },
      { name: "Write logs as JSON", review: false },
    ],
    change: (ids) => review(ids["Workers are disabled"], "invalidated"),
  },
];

const others = async (task: string, count: number) => {
  for (let i = 0; i < count; i++)
    await save("record_memory", {
      kind: "decision",
      task,
      summary: `${task} choice ${i}`,
    });
};

export const behaviours: Behaviour[] = [
  {
    category: "Continuity",
    title: "A session ends with nothing saved",
    setup: "Hooks saw a goal and a failing test. One file changed.",
    expected: "The goal, file and failure are returned, marked Incomplete.",
    check: async () => {
      await run("hook", { client: "claude", goal: "Add retries" });
      write("src/queue.ts", "export const queue = 2;\n");
      await run("hook", {
        client: "claude",
        command: "node --test",
        code: 1,
        scope: "root",
      });
      const { health, automatic, activity } = await handover();
      assert.equal(health.state, "Incomplete");
      assert.equal(health.objective, "Add retries");
      assert.deepEqual(automatic?.files, ["src/queue.ts"]);
      assert.equal(activity?.checks[0].outcome, "failed");
    },
  },
  {
    category: "Continuity",
    title: "A complete handover",
    setup: "A checkpoint is saved, a test passes and nothing changes after.",
    expected: "Ready, with no warnings, even though the work is uncommitted.",
    check: async () => {
      write("src/queue.ts", "export const queue = 2;\n");
      await run("hook", {
        client: "kiro",
        command: "node --test",
        code: 0,
        scope: "root",
      });
      await checkpoint("Add retries", { evidence: [{ path: "src/queue.ts" }] });
      const { health, next } = await handover();
      assert.equal(health.state, "Ready", JSON.stringify(health.attention));
      assert.equal(next, "Continue Add retries");
    },
  },
  {
    category: "Continuity",
    title: "Edits after the last checkpoint",
    setup: "A checkpoint is saved, then another file changes.",
    expected: "The new file is listed as unreported work.",
    check: async () => {
      await checkpoint("Add retries");
      write("src/auth.ts", "export const auth = 2;\n");
      const { health, recovery } = await handover();
      assert.deepEqual(recovery?.files, ["src/auth.ts"]);
      assert.equal(health.state, "Ready with warnings");
    },
  },
  {
    category: "Continuity",
    title: "A blocker is reported",
    setup: "The last checkpoint names a blocker.",
    expected: "The blocker is in the list of things to check.",
    check: async () => {
      await checkpoint("Add retries", { blockers: "Staging is down" });
      const { health } = await handover();
      assert(health.attention.some((a) => a.what.includes("Staging is down")));
    },
  },
  {
    category: "Continuity",
    title: "Two agents disagree",
    setup: "One decision is recorded as conflicting with another.",
    expected: "Both are held for review and the state is Needs attention.",
    check: async () => {
      await checkpoint("Background jobs");
      const a = await save("record_memory", {
        kind: "decision",
        summary: "Use a queue",
      });
      await save("record_memory", {
        kind: "decision",
        summary: "Avoid a queue",
        conflicts_with: [a],
      });
      const { health } = await handover();
      assert.equal(health.state, "Needs attention");
    },
  },
  {
    category: "Continuity",
    title: "A long task with many checkpoints",
    setup: "Twenty checkpoints cite a file that changes each time.",
    expected: "Only the latest speaks for the task, so nothing is flagged.",
    check: async () => {
      let last: string[] = [];
      for (let i = 0; i < 20; i++) {
        write("src/queue.ts", `export const queue = ${i + 2};\n`);
        last = [
          await checkpoint("Add retries", {
            progress: "Step " + i,
            evidence: [{ path: "src/queue.ts" }],
            links: last,
          }),
        ];
      }
      const { warnings, health } = await handover();
      assert.deepEqual(warnings, []);
      assert.equal(health.state, "Ready");
    },
  },
  {
    category: "Retrieval",
    title: "One task among many",
    setup: "Forty decisions belong to four other tasks.",
    expected: "Every record of the requested task comes first.",
    check: async () => {
      for (const task of ["Login", "Search", "Billing", "Email"])
        await others(task, 10);
      await others("Retries", 5);
      await checkpoint("Retries");
      const { records } = await handover({ task: "Retries" });
      assert.equal(
        records.slice(0, 6).filter((r) => r.task === "Retries").length,
        6,
      );
    },
  },
  {
    category: "Retrieval",
    title: "A repeated finding",
    setup: "Three agents record the same failure under different keys.",
    expected: "One record is kept, and it is recorded again once it changes.",
    check: async () => {
      const failure = {
        kind: "failure",
        summary: "Worker test fails",
        evidence: [{ path: "config.json", key: "worker" }],
      };
      const first = await save("record_memory", failure);
      assert.equal(
        await save("record_memory", {
          ...failure,
          summary: "worker  test fails",
        }),
        first,
      );
      assert.equal(await save("record_memory", failure), first);
      assert.equal((await status()).timeline.length, 1);
      config({ worker: true });
      assert.notEqual(await save("record_memory", failure), first);
    },
  },
  {
    category: "Evidence",
    title: "A decision saved with no evidence",
    setup: "An agent records a decision about src/queue.ts and cites nothing.",
    expected:
      "The agent is told at once, and the handover marks it as unsupported.",
    check: async () => {
      const note = {
        kind: "decision",
        summary: "Retries belong in src/queue.ts",
        idempotency_key: "bare",
      };
      const first = await run("record_memory", note);
      assert("advice" in first && first.advice?.includes("src/queue.ts"));
      const marked = async () => (await handover()).records[0].unsupported;
      assert.equal(await marked(), true);
      const again = await run("record_memory", {
        ...note,
        evidence: [{ path: "src/queue.ts" }],
        idempotency_key: "cited",
      });
      assert("id" in first && "id" in again && again.id === first.id);
      assert.equal(await marked(), undefined);
      write("src/queue.ts", "export const queue = 2;\n");
      assert.equal((await handover()).warnings.length, 1);
    },
  },
  {
    category: "Evidence",
    title: "A mistyped key",
    setup: "An agent cites a config.json key that does not exist.",
    expected: "The agent is told which key could not be read, and can fix it.",
    check: async () => {
      const note = { kind: "failure", summary: "Workers are disabled" };
      const wrong = await run("record_memory", {
        ...note,
        evidence: [{ path: "config.json", key: "wroker" }],
        idempotency_key: "typo",
      });
      assert("advice" in wrong && wrong.advice?.includes("wroker"));
      await save("record_memory", {
        ...note,
        evidence: [{ path: "config.json", key: "worker" }],
      });
      const { timeline } = await status();
      assert.deepEqual(
        timeline.map((row) => row.state),
        ["active"],
      );
    },
  },
  {
    category: "Evidence",
    title: "Nested keys with awkward names",
    setup: "Records cite keys with dots and slashes, a list item and null.",
    expected: "Each is read exactly, and only the changed one is flagged.",
    check: async () => {
      const body = (item: number) => ({
        "a.b": { "c/d": 1, "~e": null, list: [1, item] },
        "/a.b/list/1": "exact names win",
      });
      write("odd.json", body(2));
      const cite = async (key: string) =>
        save("record_memory", {
          kind: "constraint",
          summary: "Uses " + key,
          evidence: [{ path: "odd.json", key }],
        });
      for (const key of ["/a.b/c~1d", "/a.b/~0e", "/a.b/list/0"])
        await cite(key);
      const changed = await cite("/a.b/list");
      await cite("/a.b/list/1");
      const missing = await cite("/a.b/list/length");
      write("odd.json", body(3));
      const { timeline } = await status();
      assert.deepEqual(
        timeline.filter((r) => r.state === "suspect").map((r) => r.id),
        [changed, missing],
      );
    },
  },
  {
    category: "Review",
    title: "Confirming a note whose file is gone",
    setup: "The user confirms a flagged note after its file was deleted.",
    expected: "The note is accepted and stays accepted.",
    check: async () => {
      const id = await save("record_memory", {
        kind: "decision",
        summary: "Keep queues out of the web process",
        evidence: [{ path: "src/queue.ts" }],
      });
      fs.unlinkSync("src/queue.ts");
      assert.equal((await status()).timeline[0].state, "suspect");
      await review(id, "active");
      assert.equal((await status()).timeline[0].state, "active");
    },
  },
  {
    category: "Reliability",
    title: "A branch that is almost full",
    setup: "A branch holds 4,999 of 5,000 records.",
    expected:
      "The handover says so. One more note fits, then saving stops and reading still works.",
    check: async () => {
      await checkpoint("Add retries");
      const file = board();
      const state = JSON.parse(fs.readFileSync(file, "utf8"));
      const [entry] = state.entries;
      const item = JSON.parse(entry.content);
      for (let i = 1; i < LIMIT - 1; i++)
        state.entries.push({
          ...entry,
          id: "f" + i,
          content: JSON.stringify({
            ...item,
            id: String(i).padStart(20, "0"),
            kind: "task",
            baseline: undefined,
          }),
        });
      fs.writeFileSync(file, JSON.stringify(state));
      const { health } = await handover();
      assert(health.attention.some((a) => a.what.includes("4999 of 5000")));
      await checkpoint("Last one");
      await assert.rejects(checkpoint("Too many"), /new Git branch/);
      assert.equal((await handover()).goal, "Last one");
    },
  },
  {
    category: "Git",
    title: "A new branch",
    setup: "Work is saved on main, then a new branch is created.",
    expected: "The branch starts empty and points to the work on main.",
    check: async () => {
      await checkpoint("Add retries");
      git("switch", "-qc", "feature");
      const { otherBranches, records, health } = await handover();
      assert.deepEqual(records, []);
      assert.equal(otherBranches?.[0].branch, "main");
      assert.match(health.attention[0].action, /main/);
    },
  },
  {
    category: "Git",
    title: "Loading another branch",
    setup: "The setting behind a decision on main differs on this branch.",
    expected: "The records load, checked against this branch's files.",
    check: async () => {
      await save("record_memory", {
        kind: "decision",
        summary: "Use a queue",
        evidence: [{ path: "config.json", key: "worker" }],
      });
      await checkpoint("Background jobs");
      git("switch", "-qc", "feature");
      config({ worker: true });
      commit();
      const { goal, warnings, loadedFrom } = await handover({ branch: "main" });
      assert.equal(goal, "Background jobs");
      assert.equal(loadedFrom, "refs/heads/main");
      assert.equal(warnings.length, 1);
      assert.equal((await status()).timeline.length, 0);
    },
  },
  {
    category: "Git",
    title: "A merged and deleted branch",
    setup: "A feature branch is merged into main and removed.",
    expected: "Its memory can still be loaded by name.",
    check: async () => {
      git("switch", "-qc", "feature");
      await checkpoint("Add retries");
      write("src/queue.ts", "export const queue = 2;\n");
      commit();
      git("switch", "-q", "main");
      git("merge", "-q", "--ff-only", "feature");
      git("branch", "-d", "feature");
      assert.equal((await handover()).otherBranches?.[0].branch, "feature");
      assert.equal((await handover({ branch: "feature" })).goal, "Add retries");
    },
  },
  {
    category: "Git",
    title: "Detached HEAD",
    setup: "An old commit is checked out directly.",
    expected: "Its memory stays separate from main.",
    check: async () => {
      await checkpoint("Add retries");
      git("switch", "-q", "--detach");
      assert.equal((await status()).timeline.length, 0);
      git("switch", "-q", "main");
      assert.equal((await status()).timeline.length, 1);
    },
  },
  {
    category: "Git",
    title: "A second worktree",
    setup: "Another worktree is opened from the same repository.",
    expected: "It refuses to run until it has its own setup.",
    check: async () => {
      await checkpoint("Add retries");
      const here = process.cwd();
      git("worktree", "add", "-q", "-b", "other", here + "-tree");
      try {
        process.chdir(here + "-tree");
        await assert.rejects(run("status"), /init first/);
      } finally {
        process.chdir(here);
        git("worktree", "remove", "--force", here + "-tree");
      }
    },
  },
  {
    category: "Reliability",
    title: "The local index is damaged",
    setup: "index.sqlite is overwritten with text.",
    expected: "Records return from Blackboard and lost reviews are reported.",
    check: async () => {
      await checkpoint("Add retries");
      const file = path.join(context().dir, "index.sqlite");
      for (const end of ["-wal", "-shm"])
        fs.rmSync(file + end, { force: true });
      fs.writeFileSync(file, "not a database ".repeat(500));
      const { goal, health } = await handover();
      assert.equal(goal, "Add retries");
      assert(health.attention.some((a) => a.what.includes("rebuilt")));
    },
  },
  {
    category: "Reliability",
    title: "The Blackboard file is damaged",
    setup: "state.json is cut in half.",
    expected: "Records return from the local index and saving still works.",
    check: async () => {
      await checkpoint("Add retries");
      const file = board();
      fs.writeFileSync(file, fs.readFileSync(file, "utf8").slice(0, 200));
      assert.equal((await handover()).goal, "Add retries");
      await checkpoint("Add delay");
      assert.equal((await status()).timeline.length, 2);
    },
  },
  {
    category: "Reliability",
    title: "One record is unreadable",
    setup: "One of three stored entries is cut short.",
    expected: "The other two load and the damage is reported.",
    check: async () => {
      for (const name of ["One", "Two", "Three"]) await checkpoint(name);
      const file = board();
      const state = JSON.parse(fs.readFileSync(file, "utf8"));
      state.entries[1].content = state.entries[1].content.slice(0, 40);
      fs.writeFileSync(file, JSON.stringify(state));
      const { timeline, health } = await status();
      assert.equal(timeline.length, 2);
      assert(
        health.attention.some((a) => a.what.includes("could not be read")),
      );
    },
  },
  {
    category: "Reliability",
    title: "Blackboard cannot start",
    setup: "The upstream server fails to launch.",
    expected:
      "Reads use the local copy, and saving fails with a clear message.",
    check: async () => {
      await checkpoint("Add retries");
      const node = process.execPath;
      process.execPath = "/missing/node";
      try {
        const { goal, health } = await handover();
        assert.equal(goal, "Add retries");
        assert.equal(health.state, "Needs attention");
        await assert.rejects(checkpoint("Lost"), /nothing was saved/);
      } finally {
        process.execPath = node;
      }
      assert.equal((await status()).timeline.length, 1);
    },
  },
  {
    category: "Reliability",
    title: "More changed files than are compared",
    setup: "Forty new files are added.",
    expected: "The list is marked partial instead of looking complete.",
    check: async () => {
      for (let i = 0; i < 40; i++) write(`src/new${i}.ts`, "export {};\n");
      const { automatic, health } = await handover();
      assert.equal(automatic?.partial, true);
      assert(health.attention.some((a) => a.what.includes("not compared")));
    },
  },
  {
    category: "Reliability",
    title: "A secret in a report",
    setup: "An agent saves a password and an API key in its notes.",
    expected: "Neither is stored in any file.",
    check: async () => {
      await checkpoint("Add retries", {
        progress: "Set password=PLANTED_SECRET",
      });
      await save("record_memory", {
        kind: "fix",
        summary: "Used sk-PLANTEDSECRET123",
      });
      for (const name of fs.readdirSync(".hikitsugi", {
        recursive: true,
        encoding: "utf8",
      })) {
        const target = path.join(".hikitsugi", name);
        if (fs.statSync(target).isFile())
          assert(
            !/PLANTED_?SECRET/.test(fs.readFileSync(target, "latin1")),
            name,
          );
      }
    },
  },
];

// The strongest simple alternative: notes that name their files, plus a Git
// diff since each note was written. It flags notes whose own file changed.
export function gitCheck(
  facts: { name: string; path?: string }[],
  base: string,
) {
  const changed = new Set(
    (
      git("diff", "--name-only", "--no-renames", base) +
      "\n" +
      git("ls-files", "--others", "--exclude-standard")
    ).split("\n"),
  );
  return facts.filter((f) => f.path && changed.has(f.path)).map((f) => f.name);
}

export async function detect({ facts, change }: Detection) {
  const ids: Record<string, string> = {};
  const base = context().commit;
  // The retired failure is not scored, because its state is the user's choice.
  const known: Fact[] = facts.some((f) => f.name === "Workers are disabled")
    ? facts
    : facts.some((f) => f.on?.includes("Workers are disabled"))
      ? [{ name: "Workers are disabled", review: false }, ...facts]
      : facts;
  for (const fact of known)
    ids[fact.name] = await save("record_memory", {
      kind: "decision",
      summary: fact.name,
      evidence: fact.path ? [{ path: fact.path, key: fact.key }] : [],
      links: (fact.on ?? []).map((name) => ids[name]),
    });
  await change(ids);
  const { timeline } = await status();
  const flagged = timeline
    .filter((row) => row.state === "suspect")
    .map((row) => row.summary);
  return { flagged, git: gitCheck(facts, base) };
}
