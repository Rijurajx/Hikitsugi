import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import type { AutomaticCheckpoint, Item } from "../../packages/core/index.ts";
import "../web/style.css";
type Row = Item & { warning: string };
type Status = {
  activity?: NonNullable<
    ReturnType<typeof import("../../packages/core/activity.ts").activity>
  >;
  automatic?: AutomaticCheckpoint;
  recovery?: {
    savedAt: string;
    files: string[];
    partial: boolean;
    guidance: string;
  };
  integration: string;
  branch: string;
  goal: string;
  progress: string;
  next: string;
  blockers: string;
  changes: string[];
  timeline: Row[];
  warnings: string[];
  synced: string;
};
const token = location.hash.slice(1) || sessionStorage.getItem("session");
if (token) sessionStorage.setItem("session", token);
history.replaceState(null, "", "/");
function Dashboard() {
  const [status, set] = useState<Status>(),
    [error, fail] = useState(""),
    [selected, select] = useState(""),
    [query, search] = useState(""),
    [copied, copy] = useState(false);
  async function refresh(update?: object) {
    try {
      fail("");
      const headers = { Authorization: "Bearer " + token };
      if (
        update &&
        !(
          await fetch("/review", {
            method: "POST",
            headers,
            body: JSON.stringify(update),
          })
        ).ok
      )
        throw Error();
      const response = await fetch("/status", { headers });
      if (!response.ok) throw Error();
      set(await response.json());
      copy(false);
    } catch {
      fail(
        "Offline or session expired. Check continuum status and reopen the dashboard.",
      );
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  if (error)
    return (
      <p role="alert">
        {error} <button onClick={() => refresh()}>Retry</button>
      </p>
    );
  if (!status) return <p>Refreshing evidence…</p>;
  const rows = status.timeline.slice().reverse();
  const focus =
    rows.find((r) => r.id === selected) ||
    rows.find((r) => r.state === "suspect") ||
    rows[0];
  const handover = [
    status.goal,
    status.activity?.goal,
    ...(status.activity?.checks.map(
      (check) => check.command + " · " + check.label,
    ) ?? []),
    status.activity?.suggestion,
    status.progress,
    status.blockers,
    status.recovery?.guidance,
    ...(status.recovery?.files ?? []),
    status.recovery?.partial && "File comparison incomplete.",
    status.next,
    status.automatic && "Automatic checkpoint " + status.automatic.savedAt,
    status.automatic?.summary,
    ...(status.automatic?.files ?? []),
    status.automatic?.partial && "Automatic file comparison incomplete.",
    ...status.warnings,
  ]
    .filter(Boolean)
    .join("\n");
  function node(r: Row) {
    return (
      <button
        key={r.id}
        aria-pressed={focus === r}
        onClick={() => select(r.id)}
      >
        {r.summary} · {r.state}
      </button>
    );
  }
  return (
    <>
      <nav>
        Continuum / {status.branch}
        <button onClick={() => refresh()}>Refresh</button>
      </nav>
      <small>
        Local · synced {new Date(status.synced).toLocaleTimeString()}
      </small>
      <h2>
        {status.goal ||
          (status.automatic ? "Unreported work" : "No checkpoint yet")}
      </h2>
      <p>
        {status.progress} {status.blockers}
      </p>
      {status.next && (
        <p>
          <strong>Next </strong>
          {status.next}
        </p>
      )}
      {handover && (
        <button
          className="primary"
          onClick={async () => {
            await navigator.clipboard.writeText(handover);
            copy(true);
          }}
        >
          {copied ? "Copied" : "Copy handover"}
        </button>
      )}
      {status.activity && (
        <section className="panel">
          <h3>Observed activity</h3>
          {status.activity.switchedAt && (
            <small>
              Branch selected{" "}
              {new Date(status.activity.switchedAt).toLocaleString()}
            </small>
          )}
          {status.activity.goal && (
            <p>
              {status.activity.goal} · {status.activity.source}
            </p>
          )}
          {status.activity.checks.map((check) => (
            <div className="row" key={check.time + check.command}>
              <code>{check.command}</code>
              <span
                className={
                  check.outcome !== "passed" || check.stale ? "warn" : ""
                }
              >
                {check.label}
              </span>
            </div>
          ))}
          <p>
            <strong>Suggested next step </strong>
            {status.activity.suggestion}
          </p>
        </section>
      )}
      {status.automatic && (
        <section>
          <h3>Automatic checkpoint</h3>
          <small>
            Observed {new Date(status.automatic.savedAt).toLocaleString()}
          </small>
          <p>{status.automatic.summary}</p>
          {status.automatic.partial && (
            <p className="warn">
              File comparison incomplete. Check the working tree.
            </p>
          )}
          {!!status.automatic.files.length && (
            <pre>
              {(
                status.automatic.changes?.map(
                  (change) => change.kind + " " + change.path,
                ) ?? status.automatic.files
              ).join("\n")}
            </pre>
          )}
        </section>
      )}
      {status.recovery && (
        <section>
          <h3>Since the last reported checkpoint</h3>
          <small>
            Saved {new Date(status.recovery.savedAt).toLocaleString()}
          </small>
          <p>
            {status.recovery.guidance ||
              "No changes detected in compared files."}
          </p>
          {status.recovery.partial && (
            <p className="warn">
              File comparison incomplete. Check the working tree.
            </p>
          )}
          {!!status.recovery.files.length && (
            <pre>{status.recovery.files.join("\n")}</pre>
          )}
        </section>
      )}
      <h3>Working tree</h3>
      <pre>{status.changes.join("\n") || "No tracked working changes"}</pre>
      {rows
        .filter((r) => r.state === "suspect")
        .map((r) => (
          <p key={r.id} className="warn">
            <button onClick={() => select(r.id)}>Review</button> {r.summary} ·{" "}
            {r.warning || r.reason}
          </p>
        ))}
      {!rows.length ? (
        <section className="panel">
          <h3>Continue in another agent</h3>
          <p>{status.integration}</p>
          <p>
            Continuum checks saved files every five seconds while the dashboard
            or MCP server is running. Refresh to see changes.
          </p>
          <pre>
            Use Continuum to continue where we left off. Inspect the automatic
            checkpoint and verify the changes.
          </pre>
          <p>
            Open the same checkout and branch. Use <code>continuum start</code>{" "}
            to add a goal when needed.
          </p>
        </section>
      ) : (
        <div className="split">
          <section>
            <h3>Timeline</h3>
            <input
              placeholder="Search memory"
              aria-label="Search memory"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            {rows
              .filter((r) =>
                JSON.stringify(r).toLowerCase().includes(query.toLowerCase()),
              )
              .map((r) => (
                <article key={r.id}>
                  <small>
                    {r.time} / {r.kind}
                  </small>
                  <div>{node(r)}</div>
                </article>
              ))}
          </section>
          <section>
            <h3>Dependency graph</h3>
            <div className="panel">
              {rows.filter((r) => r.links.includes(focus.id)).map(node)}
              <p>Selected record</p>
              {node(focus)}
              {focus.links.length > 0 && (
                <>
                  <p>↓ Requires</p>
                  {rows.filter((r) => focus.links.includes(r.id)).map(node)}
                </>
              )}
              <details>
                <summary>Record and evidence</summary>
                <pre>{JSON.stringify(focus, null, 2)}</pre>
              </details>
              <form
                key={focus.id}
                onSubmit={(e) => {
                  e.preventDefault();
                  void refresh({
                    id: focus.id,
                    ...Object.fromEntries(new FormData(e.currentTarget)),
                  });
                }}
              >
                <h3>Review this record</h3>
                <select name="action" aria-label="Review action">
                  <option value="active">Confirm current evidence</option>
                  <option value="invalidated">Invalidate</option>
                  <option value="superseded">Mark superseded</option>
                  <option value="archived">Archive</option>
                  <option value="deleted">Hide from local index</option>
                </select>
                <input
                  required
                  name="reason"
                  maxLength={500}
                  placeholder="Reason or test outcome"
                  aria-label="Review reason"
                />
                <button className="primary">Save review</button>
              </form>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<Dashboard />);
