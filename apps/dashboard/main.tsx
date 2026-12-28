import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import type { Item } from "../../packages/core/index.ts";
import "../web/style.css";
type Row = Item & { warning: string };
type Status = {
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
    status.progress,
    status.blockers,
    status.next,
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
      <h2>{status.goal || "No checkpoint yet"}</h2>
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
      <h3>What changed</h3>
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
        <p>Call save_checkpoint from a connected agent to start.</p>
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
