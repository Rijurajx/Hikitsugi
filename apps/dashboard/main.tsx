import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { ago, report } from "../../packages/core/health.ts";
import type { Facts, Health, Row } from "../../packages/core/health.ts";
import "./style.css";
type Status = Omit<Facts, "rows"> & {
  health: Health;
  integration: string;
  blackboard: string;
  branch: string;
  changes: string[];
  timeline: Row[];
  synced: string;
};
const token = location.hash.slice(1) || sessionStorage.getItem("session");
if (token) sessionStorage.setItem("session", token);
history.replaceState(null, "", "/");
const states: Record<string, string> = {
  active: "Active",
  suspect: "Needs review",
  invalidated: "Disproved",
  superseded: "Replaced",
  archived: "Archived",
};
const label = (row: Row) =>
  row.history ? "Earlier" : (states[row.state] ?? row.state);
function Dashboard() {
  const [status, set] = useState<Status>(),
    [error, fail] = useState(""),
    [selected, select] = useState(""),
    [query, search] = useState(""),
    [kind, setKind] = useState(""),
    [state, setState] = useState(""),
    [copied, copy] = useState(false);
  const details = useRef<HTMLElement>(null);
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
        "Offline or session expired. Check hikitsugi status and reopen the dashboard.",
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
  const { health, activity, automatic, recovery } = status;
  const rows = status.timeline.slice().reverse();
  const focus =
    rows.find((r) => r.id === selected) ||
    rows.find((r) => r.state === "suspect" && !r.history) ||
    rows[0];
  const shown = rows.filter(
    (r) =>
      (!kind || r.kind === kind) &&
      (!state || r.state === state) &&
      JSON.stringify(r).toLowerCase().includes(query.toLowerCase()),
  );
  const reason =
    focus && health.attention.find((a) => a.records?.includes(focus.id));
  const inspect = (id: string) => {
    select(id);
    details.current?.scrollIntoView({ block: "start" });
  };
  const node = (r: Row) => (
    <button
      className="record"
      key={r.id}
      aria-pressed={focus === r}
      onClick={() => select(r.id)}
    >
      <span>{r.summary}</span>
      <small className={r.state === "suspect" && !r.history ? "warn" : ""}>
        {r.kind} · {label(r)} · {ago(r.time)}
      </small>
    </button>
  );
  const options = (values: string[]) =>
    [...new Set(values)].sort().map((value) => (
      <option key={value} value={value}>
        {states[value] ?? value}
      </option>
    ));
  const required = focus ? rows.filter((r) => focus.links.includes(r.id)) : [];
  const dependents = focus
    ? rows.filter((r) => r.links.includes(focus.id))
    : [];
  return (
    <>
      <nav>
        <span>Hikitsugi / {status.branch.replace("refs/heads/", "")}</span>
        <button onClick={() => refresh()}>Refresh</button>
      </nav>
      <p
        className={"state" + (health.state.startsWith("Ready") ? "" : " warn")}
      >
        {health.state}
      </p>
      <h2>
        {health.objective ||
          (automatic?.files.length ? "Unreported work" : "No checkpoint yet")}
      </h2>
      {status.progress && <p>{status.progress}</p>}
      <dl>
        {health.next && (
          <div>
            <dt>Next step</dt>
            <dd>{health.next}</dd>
          </div>
        )}
        <div>
          <dt>Last checkpoint</dt>
          <dd>
            {health.lastCheckpoint ? (
              <time dateTime={health.lastCheckpoint}>
                {ago(health.lastCheckpoint)}
              </time>
            ) : (
              "None"
            )}
          </dd>
        </div>
        <div>
          <dt>Last test</dt>
          <dd>{health.lastCheck ?? "None recorded"}</dd>
        </div>
      </dl>
      {(health.objective || !!automatic?.files.length) && (
        <button
          className="primary"
          onClick={async () => {
            await navigator.clipboard.writeText(
              report({ ...status, rows: status.timeline }),
            );
            copy(true);
          }}
        >
          {copied ? "Copied" : "Copy handover"}
        </button>
      )}
      {!!health.attention.length && (
        <section>
          <h3>Check first</h3>
          <ol className="attention">
            {health.attention.map((item) => (
              <li key={item.what}>
                <strong>{item.what}</strong>
                <p>{item.why}</p>
                {!!item.affects?.length && (
                  <p>
                    Affects {item.affects.map((text) => `“${text}”`).join(", ")}
                  </p>
                )}
                <div className="row">
                  <span>{item.action}</span>
                  {!!item.records?.length && (
                    <button onClick={() => inspect(item.records![0])}>
                      Review
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ol>
          {!!health.more && <p>And {health.more} more.</p>}
        </section>
      )}
      <div className="split">
        {automatic && (
          <section>
            <h3>Automatic checkpoint</h3>
            <small>Seen {ago(automatic.savedAt)}</small>
            <p>{automatic.summary}</p>
            {!!automatic.files.length && (
              <pre>
                {automatic.changes
                  .map((change) => change.kind + " " + change.path)
                  .join("\n")}
              </pre>
            )}
          </section>
        )}
        {!!recovery?.files.length && (
          <section>
            <h3>Since the last checkpoint</h3>
            <small>Saved {ago(recovery.savedAt)}</small>
            <p>{recovery.guidance}</p>
            <pre>{recovery.files.join("\n")}</pre>
          </section>
        )}
        {activity && (
          <section>
            <h3>Goal and tests seen by hooks</h3>
            {activity.goal && activity.goal !== health.objective && (
              <p>
                Latest request: {activity.goal} · {activity.source}
              </p>
            )}
            {activity.checks.map((check) => (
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
            {!activity.checks.length && <p>No test runs recorded.</p>}
          </section>
        )}
      </div>
      {!rows.length ? (
        <section className="panel">
          <h3>Continue in another agent</h3>
          <p>Open the same folder and branch in your next agent, then say</p>
          <pre>Use Hikitsugi to continue where we left off.</pre>
          <p>
            File changes are recorded every five seconds while this dashboard or
            an agent is connected. To add a goal yourself, run{" "}
            <code>hikitsugi start "Your task"</code>.
          </p>
          <small>{status.integration}</small>
        </section>
      ) : (
        <div className="split">
          <section>
            <h3>Records</h3>
            <div className="filters">
              <input
                placeholder="Search memory"
                aria-label="Search memory"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              <select
                aria-label="Filter by type"
                value={kind}
                onChange={(e) => setKind(e.target.value)}
              >
                <option value="">All types</option>
                {options(rows.map((r) => r.kind))}
              </select>
              <select
                aria-label="Filter by state"
                value={state}
                onChange={(e) => setState(e.target.value)}
              >
                <option value="">All states</option>
                {options(rows.map((r) => r.state))}
              </select>
            </div>
            {shown.slice(0, 200).map(node)}
            {!shown.length && <p>No records match.</p>}
            {shown.length > 200 && (
              <p>Showing the newest 200 of {shown.length}. Search to narrow.</p>
            )}
          </section>
          <section ref={details}>
            <h3>Selected record</h3>
            <div className="panel">
              <small>
                {focus.kind} · {label(focus)} · saved{" "}
                {new Date(focus.time).toLocaleString()}
              </small>
              <p className="summary">{focus.summary}</p>
              {reason && !focus.history && (
                <p className="warn">
                  {reason.what}. {reason.action}
                </p>
              )}
              {focus.rationale && <p>Why: {focus.rationale}</p>}
              {focus.conditions && <p>Applies when: {focus.conditions}</p>}
              {!!focus.evidence.length && (
                <p>
                  Relies on{" "}
                  {focus.evidence
                    .map((e) => (e.key ? e.key + " in " + e.path : e.path))
                    .join(", ")}
                </p>
              )}
              {!!required.length && (
                <>
                  <h4>Built on</h4>
                  {required.map(node)}
                </>
              )}
              {!!dependents.length && (
                <>
                  <h4>Used by</h4>
                  {dependents.map(node)}
                </>
              )}
              <details>
                <summary>Technical details</summary>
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
                <h4>Your decision</h4>
                <select name="action" aria-label="Review action">
                  <option value="active">Still true with today's files</option>
                  <option value="invalidated">Disproved</option>
                  <option value="superseded">Replaced by a newer record</option>
                  <option value="archived">No longer needed</option>
                  <option value="deleted">Hide on this computer</option>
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
      <details>
        <summary>Working tree and storage</summary>
        <pre>{status.changes.join("\n") || "No tracked working changes"}</pre>
        {recovery && (
          <p>
            Last checkpoint saved {new Date(recovery.savedAt).toLocaleString()}
          </p>
        )}
        <p>
          {rows.length} records · Blackboard {status.blackboard} · synced{" "}
          {new Date(status.synced).toLocaleTimeString()}
        </p>
      </details>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<Dashboard />);
