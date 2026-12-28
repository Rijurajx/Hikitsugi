import fs from "node:fs";
import { marked } from "marked";
import { commands } from "../../packages/cli/commands.ts";
import { project } from "./project.ts";
import data from "../../fixtures/demo/results.json" with { type: "json" };
const out = "apps/web/dist";
fs.mkdirSync(out, { recursive: true });
for (const name of ["style.css", "client.js", "mark.svg"])
  fs.copyFileSync("apps/web/" + name, out + "/" + name);
const escape = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const markdown = (file: string) =>
  marked.parse(fs.readFileSync(file, "utf8"), { async: false });
const start = markdown("docs/start.md").replaceAll(
  "continuum-checkout-0.1.0.tgz",
  project.package + "-" + project.version + ".tgz",
);
const links = {
  demo: "Demo",
  docs: "Docs",
  benchmarks: "Benchmarks",
  changelog: "Changelog",
};
const states = [
  [
    "Agent A",
    "Worker test failed",
    data.before[0] + ". " + data.before[3] + ".",
    "Switch to Agent B →",
  ],
  [
    "Agent B",
    data.goal,
    data.before.join(" · ") + ". Next — " + data.next,
    "Enable worker support",
  ],
  [
    "Agent B",
    "Needs review",
    "Queue → worker failure → config.json#worker. " + data.path,
    "Run recorded retest",
  ],
  [
    "Agent B",
    "Retest passed",
    data.review + ". Queue durability still needs assessment.",
    "Invalidate old failure",
  ],
  [
    "Human review",
    "Failure invalidated",
    "Keep the queue under review. A passing worker test says nothing about retry guarantees.",
    "Replay",
  ],
];
const example = `<section class="panel" id="example"><div class="row"><strong>Interactive example</strong><button data-next="0">Reset</button></div><div aria-live="polite">${states.map(([agent, title, body, action], i) => `<div data-step ${i ? "hidden" : ""}><div class="row"><small>${agent} / background jobs</small><small>${i + 1} of 5</small></div><pre>config.json    <b class="${i >= 2 ? "warn" : ""}">worker: ${i >= 2}</b></pre><h3 class="${i === 2 ? "warn" : ""}">${escape(title)}</h3><p>${escape(body)}</p><p>Keep JSON logs · Active</p>${i === 1 ? "<details><summary>Recorded handover</summary><pre>" + escape(JSON.stringify(data.handover, null, 2)) + "</pre></details>" : ""}<div class="row"><button class="primary" data-next="${(i + 1) % 5}">${action}</button><small>Recorded fixture</small></div></div>`).join("")}</div></section>`;
const credit =
  '<a href="https://github.com/dl1683/irys-stateful-swarms">Stateful Swarms</a> · MIT · @iqidis/blackboard-mcp 0.2.4';
const headline = "Switch coding agents without starting over.";
const description =
  "Continuum keeps a local record of what you tried, why it failed and what changed since your last session.";
const domain = project.domain ? new URL(project.domain).origin : "";
function page(route: string, title: string, body: string) {
  const dir = route === "404" ? out : out + "/" + route;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    dir + (route === "404" ? "/404.html" : "/index.html"),
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · Continuum</title><meta name="description" content="${description}"><meta property="og:title" content="${title}"><meta property="og:description" content="${description}"><meta property="og:image" content="${domain}/mark.svg">${domain && route !== "404" ? "" : '<meta name="robots" content="noindex">'}<link rel="icon" href="/mark.svg"><link rel="stylesheet" href="/style.css"><script defer src="/client.js"></script></head><body><main><nav><a class="brand" href="/"><img src="/mark.svg" width="36" alt="">Continuum</a><div class="actions">${Object.entries(
      links,
    )
      .map(([key, name]) => `<a href="/${key}/">${name}</a>`)
      .join(
        "",
      )}<button id="theme" aria-label="Change theme">System</button></div></nav><div class="${route ? "guide" : ""}">${body}</div><footer><small>${project.release} · v${project.version}</small><a href="${project.repository}">GitHub</a><a href="/docs/#contribute">Contribute</a><a href="/docs/#security">Security</a><small>${credit}</small></footer></main></body></html>`,
  );
}
page(
  "",
  headline,
  `<div class="hero"><section><small>LOCAL MEMORY / MCP</small><h1>${headline}</h1><p>${description}</p><div class="actions"><a class="button primary" href="/demo/">Try the handover ↗</a><a class="button" href="#start">Get started ↓</a></div></section>${example}</div>
<div class="benefits"><section><h3>Resume the task</h3><p>See automatically captured file changes alongside your last reported goal and next test.</p></section><section><h3>Catch stale advice</h3><p>Follow a changed setting back to the decisions that relied on it.</p></section><section><h3>Review locally</h3><p>Inspect evidence offline. You decide when to retire a failed approach.</p></section></div>
<div class="guide"><h2 id="start">Get started</h2>${start}<h2>Private by default</h2><p>Each checkout keeps its own Blackboard and SQLite files. Connected agents can send retrieved context to their providers.</p><p>${project.clients} <a href="/docs/">Read setup instructions</a></p></div>`,
);
page(
  "demo",
  "Interactive handover",
  `<h1>Does the queue still make sense?</h1>${example}<h2>Walkthrough</h2><ol>${states.map((s) => "<li>" + escape(s[2]) + "</li>").join("")}</ol><p>Share the URL at any step. This replay uses recorded test results. <a href="/docs/#install">Install dependencies</a> and reproduce from the workspace root.</p><pre><code>pnpm demo</code></pre>`,
);
page(
  "docs",
  "Documentation",
  `<h1>Documentation</h1><div class="actions"><a href="#install">Installation</a><a href="#clients">Clients</a><a href="#commands">Commands</a><a href="#security">Privacy</a></div><h2 id="install">Installation</h2>${start}<h2 id="clients">Clients</h2><p>${project.clients} <a href="${project.repository}/blob/main/docs/live-handover.md">Live test results</a></p>${markdown("docs/guide.md")}<h2 id="commands">CLI reference</h2>${Object.entries(
    commands,
  )
    .map(([cmd, help]) => "<h3>continuum " + cmd + "</h3><p>" + help + "</p>")
    .join("")}${markdown("docs/privacy.md")}${markdown("CONTRIBUTING.md")}`,
);
if (
  data.samples.length !== 3 ||
  !data.samples.every(
    (s) =>
      Number.isFinite(s.ms) &&
      Number.isInteger(s.bytes) &&
      Number.isInteger(s.decisions) &&
      typeof s.stale === "boolean",
  )
)
  throw Error("Invalid measurements");
page(
  "benchmarks",
  "Benchmarks",
  `<h1>Retrieving a handover</h1><p>${escape(data.environment.join(" · "))}</p><table><thead><tr><th>Input</th><th>ms</th><th>Bytes</th><th>Decisions</th><th>Stale flag</th></tr></thead><tbody>${data.samples.map((s) => `<tr><td>${escape(s.method)}</td><td>${s.ms}</td><td>${s.bytes}</td><td>${s.decisions}/2</td><td>${s.stale ? "Yes" : "No"}</td></tr>`).join("")}</tbody></table>${markdown("docs/benchmarks.md")}`,
);
page("changelog", "Changelog", markdown("CHANGELOG.md"));
page("404", "Page missing", '<h1>Page missing</h1><a href="/">Return home</a>');
fs.writeFileSync(
  out + "/robots.txt",
  domain
    ? "User-agent: *\nAllow: /\nSitemap: " + domain + "/sitemap.xml"
    : "User-agent: *\nDisallow: /",
);
fs.writeFileSync(
  out + "/sitemap.xml",
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    (domain
      ? ["", ...Object.keys(links)]
          .map(
            (key) =>
              "<url><loc>" +
              domain +
              "/" +
              (key ? key + "/" : "") +
              "</loc></url>",
          )
          .join("")
      : "") +
    "</urlset>",
);
