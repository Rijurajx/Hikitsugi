import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { autosave, context, hash } from "./index.ts";

type Outcome = {
  command: string;
  code: number | null;
  scope: string;
  report?: "passed" | "failed";
};
export type Observation = {
  client: "claude" | "codex" | "kiro";
  id?: string;
} & ({ goal: string } | { switched: true } | Outcome);
type Event = Observation & { time: string; commit: string; version: string };

export function observe(
  db: DatabaseSync,
  ctx: ReturnType<typeof context>,
  event: Observation,
) {
  const capture = autosave(db, ctx);
  const item: Event = {
    ...event,
    time: new Date().toISOString(),
    commit: ctx.commit,
    version: capture?.savedAt ?? ctx.commit,
  };
  db.prepare("INSERT OR IGNORE INTO activity(id,body) VALUES(?,?)").run(
    event.id ?? randomUUID(),
    JSON.stringify(item),
  );
  db.exec(
    "DELETE FROM activity WHERE rowid NOT IN (SELECT rowid FROM activity ORDER BY rowid DESC LIMIT 60)",
  );
}

export function activity(db: DatabaseSync, version: string) {
  const events: Event[] = db
    .prepare("SELECT body FROM activity ORDER BY rowid")
    .all()
    .map((row) => JSON.parse(String(row.body)));
  const start = events.findLastIndex((event) => "goal" in event);
  const objective = events[start];
  const goal = objective && "goal" in objective ? objective.goal : undefined;
  const results = new Map<
    string,
    {
      command: string;
      client: string;
      time: string;
      code: number | null;
      outcome: "passed" | "failed" | "unknown";
      previousFailure?: string;
      stale: boolean;
    }
  >();
  for (const event of events.slice(Math.max(0, start))) {
    if (!("command" in event)) continue;
    const key = hash(event.scope + event.command);
    const prior = results.get(key);
    results.delete(key);
    results.set(key, {
      command: event.command,
      client: event.client,
      time: event.time,
      code: event.code,
      outcome:
        event.code === null
          ? (event.report ?? "unknown")
          : event.code === 0
            ? "passed"
            : "failed",
      previousFailure:
        prior?.outcome === "failed" ? prior.time : prior?.previousFailure,
      stale: event.version !== version,
    });
  }
  const switchedAt = events.findLast((event) => "switched" in event)?.time;
  if (!goal && !results.size && !switchedAt) return;
  const latest = [...results.values()].reverse();
  const failed = latest.find((result) => result.outcome === "failed");
  const unknown = latest.find((result) => result.outcome === "unknown");
  const stale = latest.find((result) => result.stale);
  const suggestion = failed
    ? failed.stale
      ? "Recheck " + failed.command + " after the changes."
      : "Investigate " +
        failed.command +
        (failed.code === null
          ? " (test report)"
          : " (exit " + failed.code + ")") +
        " and rerun it."
    : unknown
      ? "Verify " +
        unknown.command +
        " because its exit status was unavailable."
      : stale
        ? "Rerun " + stale.command + " against the current files."
        : latest.length
          ? "Review the diff and verify remaining acceptance criteria."
          : "Inspect the current changes and run relevant tests.";
  return {
    goal,
    switchedAt,
    source: objective?.client,
    startedAt: objective?.time,
    checks: latest.slice(0, 8).map((check) => {
      const outcome =
        check.outcome === "unknown"
          ? "Exit status unavailable"
          : check.outcome === "failed"
            ? "Failed"
            : check.previousFailure
              ? "Passed after failure"
              : "Passed";
      return {
        ...check,
        label:
          outcome +
          (check.code === null
            ? check.outcome === "unknown"
              ? ""
              : " · test report"
            : " · exit " + check.code) +
          (check.stale ? " · recheck" : ""),
      };
    }),
    omitted: Math.max(0, latest.length - 8),
    suggestion,
  };
}
