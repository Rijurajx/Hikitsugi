import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { ago, cite, report, states } from "../../packages/core/health.ts";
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
const label = (row: Row) =>
  row.history ? "Earlier" : (states[row.state] ?? row.state);
const agents: Record<string, string> = {
  claude: "Claude Code",
  codex: "Codex",
  kiro: "Kiro",
};
const tones: Record<string, string> = {
  Ready: "good",
  "Ready with warnings": "warn",
  Incomplete: "warn",
  "Needs attention": "bad",
};

// What the next agent needs. The blossom shows one petal for each.
function parts({ health, next, activity }: Status) {
  const idle = health.state === "No active task";
  const checks = activity?.checks ?? [];
  return [
    { name: "Goal recorded", done: !!health.objective },
    { name: "Checkpoint saved", done: !!health.lastCheckpoint },
    { name: "Next step written", done: !!next },
    {
      name: "Tests passing",
      done:
        !!checks.length &&
        checks.every((check) => check.outcome === "passed" && !check.stale),
    },
    { name: "Nothing left to check", done: !idle && !health.attention.length },
  ];
}
function Blossom({ petals }: { petals: boolean[] }) {
  return (
    <svg className="blossom" viewBox="-20 -20 40 40" aria-hidden="true">
      {petals.map((full, i) => (
        <g key={i} transform={`rotate(${i * 72})`}>
          <path
            className={full ? "full" : ""}
            d="M0-1C-8-6-7-15-2.6-18L0-15.4 2.6-18C7-15 8-6 0-1Z"
          />
        </g>
      ))}
      <circle r="2.4" />
    </svg>
  );
}

// Recorded moments only, oldest first.
function story({ activity, timeline, health }: Status) {
  const events: { time: string; title: string; by?: string; tone?: string }[] =
    [];
  if (activity?.goal && activity.startedAt)
    events.push({
      time: activity.startedAt,
      title: "Goal set",
      by: agents[activity.source ?? ""],
    });
  for (const check of activity?.checks ?? []) {
    if (check.previousFailure)
      events.push({
        time: check.previousFailure,
        title: check.command + " failed",
        tone: "bad",
      });
    events.push({
      time: check.time,
      title:
        check.command +
        (check.outcome === "unknown" ? " finished" : " " + check.outcome),
      by: agents[check.client],
      tone: { passed: "good", failed: "bad", unknown: "" }[check.outcome],
    });
  }
  for (const row of timeline)
    if (row.kind === "checkpoint" && row.task === health.objective)
      events.push({ time: row.time, title: "Checkpoint saved" });
  return events.sort((a, b) => a.time.localeCompare(b.time)).slice(-6);
}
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
      (!state ||
        (state === "unsupported" ? r.unsupported : r.state === state)) &&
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
        {r.kind} · {label(r)}
        {r.unsupported && " · No evidence"} · {ago(r.time)}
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
  const petals = parts(status);
  const events = story(status);
  const testsPass = petals.find((part) => part.name === "Tests passing")?.done;
  const changes = [
    ...(automatic?.changes ?? []),
    ...(recovery?.files ?? [])
      .filter((file) => !automatic?.files.includes(file))
      .map((file) => ({ path: file, kind: "changed" })),
  ];
  return (
    <>
      <header>
        <span className="wordmark">Hikitsugi</span>
        <span className="branch">
          {status.branch.replace("refs/heads/", "")}
        </span>
        <small>Checked {new Date(status.synced).toLocaleTimeString()}</small>
        <button onClick={() => refresh()}>Refresh</button>
      </header>
      <section className="hero">
        <div>
          <p className={"state " + (tones[health.state] ?? "")}>
            {health.state}
          </p>
          <h1>
            {health.objective ||
              (automatic?.files.length
                ? "Unreported work"
                : "No checkpoint yet")}
          </h1>
          {status.progress && <p className="progress">{status.progress}</p>}
          {health.next && (
            <div className="next">
              <h2>Next step</h2>
              <p>{health.next}</p>
            </div>
          )}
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
        </div>
        <div className="summary">
          <Blossom petals={petals.map((part) => part.done)} />
          <ul>
            {petals.map((part) => (
              <li key={part.name} className={part.done ? "done" : ""}>
                {part.name}
                <span className="hidden">{part.done ? ", yes" : ", no"}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
      {events.length > 1 && (
        <section>
          <h2>How it got here</h2>
          <ol className="story">
            {events.map((event) => (
              <li key={event.time + event.title} className={event.tone}>
                <strong>{event.title}</strong>
                <small>
                  {event.by && event.by + " · "}
                  <time
                    dateTime={event.time}
                    title={new Date(event.time).toLocaleString()}
                  >
                    {ago(event.time)}
                  </time>
                </small>
              </li>
            ))}
          </ol>
        </section>
      )}
      {!!health.attention.length && (
        <section>
          <h2>Check first</h2>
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
      {(!!changes.length || activity || automatic) && (
        <div className="split">
          {(!!changes.length || automatic) && (
            <section>
              <h2>Changed files</h2>
              <ul className="files">
                {changes.map((change) => (
                  <li key={change.path}>
                    <span className={"tag " + change.kind}>{change.kind}</span>{" "}
                    <code>{change.path}</code>
                    {recovery?.files.includes(change.path) && (
                      <small> since the last checkpoint</small>
                    )}
                  </li>
                ))}
              </ul>
              <p>
                {recovery?.files.length && !testsPass
                  ? recovery.guidance
                  : automatic?.summary}
              </p>
            </section>
          )}
          {activity && (
            <section>
              <h2>Tests</h2>
              {activity.checks.map((check) => (
                <div className="row" key={check.time + check.command}>
                  <code>{check.command}</code>
                  <span
                    className={
                      check.outcome === "failed"
                        ? "bad"
                        : check.outcome === "passed" && !check.stale
                          ? "good"
                          : "warn"
                    }
                  >
                    {check.label}
                  </span>
                </div>
              ))}
              {!activity.checks.length && <p>No test runs recorded.</p>}
              {activity.goal && activity.goal !== health.objective && (
                <p>
                  Latest request: {activity.goal}
                  {activity.source && " · " + agents[activity.source]}
                </p>
              )}
            </section>
          )}
        </div>
      )}
      {!rows.length ? (
        <section className="panel">
          <h2>Continue in another agent</h2>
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
            <h2>Records</h2>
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
                {rows.some((r) => r.unsupported) && (
                  <option value="unsupported">No evidence</option>
                )}
              </select>
            </div>
            {shown.slice(0, 200).map(node)}
            {!shown.length && <p>No records match.</p>}
            {shown.length > 200 && (
              <p>Showing the newest 200 of {shown.length}. Search to narrow.</p>
            )}
          </section>
          <section ref={details} className="detail">
            <h2>Selected record</h2>
            <div className="panel">
              <small>
                {focus.kind} · {label(focus)} · saved{" "}
                {new Date(focus.time).toLocaleString()}
              </small>
              <p className="quote">{focus.summary}</p>
              {reason && !focus.history && (
                <p className="warn">
                  {reason.what}. {reason.action}
                </p>
              )}
              {focus.rationale && <p>Why: {focus.rationale}</p>}
              {focus.conditions && <p>Applies when: {focus.conditions}</p>}
              {!!focus.evidence.length && (
                <p>Relies on {focus.evidence.map(cite).join(", ")}</p>
              )}
              {focus.moved?.map(({ from, to }) => (
                <p key={from}>
                  {from} is now {to}, with the same content.
                </p>
              ))}
              {focus.unsupported && (
                <p>
                  This note cites no file or setting, so Hikitsugi cannot tell
                  if it goes out of date. Confirm it below if you know it holds.
                </p>
              )}
              {!!required.length && (
                <>
                  <h3>Built on</h3>
                  {required.map(node)}
                </>
              )}
              {!!dependents.length && (
                <>
                  <h3>Used by</h3>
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
                <h3>Your decision</h3>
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
