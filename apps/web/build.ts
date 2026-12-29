import fs from "node:fs";
import { marked } from "marked";
import { commands } from "../../packages/cli/commands.ts";
import { clients } from "../../packages/cli/integrations.ts";
import { project } from "./project.ts";
import bench from "../../fixtures/bench/results.json" with { type: "json" };
import data from "../../fixtures/demo/results.json" with { type: "json" };
const out = "apps/web/dist";
fs.mkdirSync(out, { recursive: true });
const fonts = "node_modules/@fontsource-variable/";
for (const [source, name] of [
  ["apps/web/style.css", "style.css"],
  ["apps/web/client.js", "client.js"],
  ["apps/web/mark.svg", "mark.svg"],
  ["apps/web/paper.svg", "paper.svg"],
  ["apps/web/art/sakura-2400.webp", "sakura-2400.webp"],
  ["apps/web/art/dashboard.webp", "dashboard.webp"],
  ["apps/web/art/sakura-1200.webp", "sakura-1200.webp"],
  [
    fonts + "playfair-display/files/playfair-display-latin-wght-normal.woff2",
    "playfair.woff2",
  ],
  [fonts + "inter/files/inter-latin-wght-normal.woff2", "inter.woff2"],
  [fonts + "playfair-display/LICENSE", "playfair-license.txt"],
  [fonts + "inter/LICENSE", "inter-license.txt"],
  ["docs/agents.md", "agents.md"],
])
  fs.copyFileSync(source, out + "/" + name);
const escape = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const markdown = (file: string) =>
  marked
    .parse(fs.readFileSync(file, "utf8"), { async: false })
    .replaceAll("<table>", '<div class="table" tabindex="0"><table>')
    .replaceAll("</table>", "</table></div>");
const start = markdown("docs/start.md");
const links = {
  "": "Overview",
  demo: "Demo",
  docs: "Docs",
  "docs/agents": "Agents",
  changelog: "Changelog",
};
const routes = [...Object.keys(links), "benchmarks"];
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
const ours = bench.detection.find((row) => row.method === "Hikitsugi")!;
const example = `<section class="panel" id="example"><div class="row"><strong>Interactive example</strong><button data-next="0">Reset</button></div><div aria-live="polite">${states.map(([agent, title, body, action], i) => `<div data-step ${i ? "hidden" : ""}><div class="row"><small>${agent} / background jobs</small><small>${i + 1} of 5</small></div><pre>config.json    <b class="${i >= 2 ? "warn" : ""}">worker: ${i >= 2}</b></pre><h3 class="${i === 2 ? "warn" : ""}">${escape(title)}</h3><p>${escape(body)}</p><p>Keep JSON logs · Active</p>${i === 1 ? "<details><summary>Recorded handover</summary><pre>" + escape(JSON.stringify(data.handover, null, 2)) + "</pre></details>" : ""}<div class="row"><button class="primary" data-next="${(i + 1) % 5}">${action}</button><small>Recorded fixture</small></div></div>`).join("")}</div></section>`;
const credit =
  '<a href="https://github.com/dl1683/irys-stateful-swarms">Stateful Swarms</a> · MIT · @iqidis/blackboard-mcp 0.2.4';
const headline = "Switch coding agents without starting over.";
const description =
  "Hikitsugi keeps a local record of what you tried, why it failed and what changed since your last session.";
const domain = project.domain ? new URL(project.domain).origin : "";
const agentGuide =
  (domain ||
    project.repository.replace("github.com", "raw.githubusercontent.com") +
      "/main/docs") + "/agents.md";
const agentPrompt = `Read ${agentGuide} and set up Hikitsugi in this project. Show me the preview before you change anything.`;
const install = `npm install --global ${project.package}`;
const command = (text: string, label: string, wrap = false) =>
  `<div class="command${wrap ? " wrap" : ""}"><code tabindex="0">${escape(text)}</code><button data-copy aria-label="${label}">Copy</button></div>`;
const scene =
  '<img class="scene" src="/sakura-1200.webp" srcset="/sakura-1200.webp 1200w, /sakura-2400.webp 2400w" sizes="(max-width: 900px) 126vw, 68vw" width="2400" height="1840" alt="">';
const icon = (href: string, label: string, paths: string) =>
  `<a href="${href}" aria-label="${label}" title="${label}"><svg viewBox="0 0 24 24" aria-hidden="true">${paths}</svg></a>`;
const icons = `<div class="icons">${icon(project.repository, "GitHub", '<path d="M9 19c-4 1.4-4-2.2-6-2.6M15 21.5v-3.6c0-1 .1-1.4-.5-2 2.800-.3 5.500-1.400 5.500-6a4.600 4.600 0 0 0-1.300-3.200 4.200 4.200 0 0 0-.1-3.200s-1.100-.3-3.500 1.300a12 12 0 0 0-6.200 0C6.500 3.200 5.400 3.500 5.400 3.500a4.200 4.200 0 0 0-.1 3.200A4.600 4.600 0 0 0 4 9.900c0 4.600 2.700 5.700 5.500 6-.6.6-.6 1.200-.5 2v3.600"/>')}${icon("/docs/", "Docs for people", '<path d="M12 6.500C10 4.800 7 4.500 3 4.500v14c4 0 7 .3 9 2 2-1.700 5-2 9-2v-14c-4 0-7 .3-9 2Zm0 0v14"/>')}${icon("/docs/agents/", "Docs for agents", '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="m7.500 9 3 3-3 3M13 15h4"/>')}${icon("/demo/", "Demo", '<circle cx="12" cy="12" r="9"/><path d="m10 8.500 5.500 3.500-5.500 3.500Z"/>')}</div>`;

const agents = Object.entries(clients)
  .flatMap(([name, { label }]) =>
    label
      .split(" and ")
      .map((agent, i) => [agent, i ? "copilot" : name] as const),
  )
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([agent, flag]) => `<li>${agent}<code>--${flag}</code></li>`)
  .join("");

// Give every heading an anchor, then list the main ones beside the text.
function contents(html: string) {
  const used = new Set([...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
  const entries: string[] = [];
  const body = html.replace(
    /<h([23])(?: id="([^"]+)")?>(.*?)<\/h\1>/g,
    (_, level, given, title) => {
      const text = title.replace(/<[^>]+>/g, "");
      const slug = text.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      let id = given ?? slug.replace(/^-|-$/g, "");
      while (!given && used.has(id)) id += "-more";
      used.add(id);
      if (level === "2") entries.push(`<a href="#${id}">${text}</a>`);
      return `<h${level} id="${id}">${title}</h${level}>`;
    },
  );
  return `<div class="docs"><nav class="toc" aria-label="On this page">${entries.join("")}</nav><article>${body}</article></div>`;
}

function page(route: string, title: string, body: string) {
  const dir = route === "404" ? out : out + "/" + route;
  const home = route === "";
  const nav = Object.entries(links)
    .map(
      ([key, name]) =>
        `<a href="/${key && key + "/"}"${key === route ? ' aria-current="page"' : ""}>${name}</a>`,
    )
    .join("");
  const wordmark = '<a class="wordmark" href="/">Hikitsugi</a>';
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    dir + (route === "404" ? "/404.html" : "/index.html"),
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · Hikitsugi</title><meta name="description" content="${description}"><meta name="theme-color" content="#f5f0de"><meta property="og:title" content="${title}"><meta property="og:description" content="${description}"><meta property="og:image" content="${domain}/sakura-1200.webp">${domain && route !== "404" ? "" : '<meta name="robots" content="noindex">'}<link rel="icon" href="/mark.svg"><link rel="preload" href="/playfair.woff2" as="font" type="font/woff2" crossorigin><link rel="alternate" type="text/markdown" href="/agents.md" title="Instructions for agents"><link rel="stylesheet" href="/style.css"><script defer src="/client.js"></script></head><body><canvas id="petals" aria-hidden="true"></canvas>${home ? body.replace("<!--top-->", `<header class="top"><h1 class="wordmark">Hikitsugi</h1><nav aria-label="Main">${nav}</nav></header>`) : `<header class="top">${wordmark}<nav aria-label="Main">${nav}</nav></header><main class="reading">${body}</main>`}<footer class="${home ? "" : "painted"}">${home ? "" : scene}<nav aria-label="Footer"><a href="${project.repository}">GitHub</a><a href="/benchmarks/">Benchmarks</a><a href="/docs/#contribute">Contribute</a><a href="/docs/#security">Privacy</a><a href="/llms.txt">llms.txt</a></nav><small>${project.release} · v${project.version} · Built on ${credit}</small><button id="motion">Pause petals</button></footer></body></html>`,
  );
}
page(
  "",
  headline,
  `<section class="hero"><!--top--><div class="intro"><p>${headline} Hikitsugi remembers what you tried, what failed and what changed.</p><div class="actions">${command(install, "Copy install command")}<a class="button primary" href="/docs/">Get started <span aria-hidden="true">→</span></a></div></div>${scene}<div class="note"><h2>Pick Up Where You Left Off</h2><p>All your agents share one memory, kept inside your checkout.</p>${icons}<small>Free and open source. MIT license.</small></div></section>
<main><section class="band"><h2>Agents stop. The work carries on.</h2><p>Hikitsugi (<span lang="ja">引き継ぎ</span>) is Japanese for handing work over. When credits run out or a session crashes, the next agent opens the same branch and sees where things stand.</p><div class="columns"><section><h3>Resume the task</h3><p>See changed files, the last goal and the next step. Optional hooks add the latest test results.</p></section><section><h3>Catch stale advice</h3><p>When a setting changes, Hikitsugi follows it back to every decision that relied on it.</p></section><section><h3>Keep it local</h3><p>Memory lives in your checkout. You review the evidence and decide what to retire.</p></section></div></section>
<section class="band"><h2>Watch a handover</h2><p>One agent hits a failing test. Another picks up the work, and then the facts change.</p>${example}</section>
<section class="band"><h2>Know what to check first</h2><p>Every handover says if the work is ready to pick up. When something changed, you see what it affects and what to do about it.</p><img class="shot" src="/dashboard.webp" width="2480" height="2220" loading="lazy" alt="Hikitsugi dashboard with the goal, the next step and a cherry blossom with four of five petals filled. A timeline runs from the goal to a passing test, above a warning that a changed setting affects two earlier records"><p class="fine">The local dashboard, with example data. In our <a href="/benchmarks/">benchmark</a>, Hikitsugi flagged ${ours.right} of ${ours.right + ours.missed} outdated notes and raised ${ours.wrong} false alarms.</p></section>
<section class="band"><h2>Bring any agent</h2><p>Hikitsugi speaks MCP, the protocol coding agents already share. Set up the ones you use, and switch whenever you like.</p><ul class="agents">${agents}<li>Any MCP client<code>--manual</code></li></ul><p class="fine">${project.clients}</p></section>
<section class="band"><h2>Built on Stateful Swarms</h2><p>Hikitsugi uses the open source Blackboard from Stateful Swarms as its shared memory, and connects it to your code.</p><div class="columns"><section><h3>Your agents</h3><p>Any agent connects through MCP. It asks for a handover, and saves decisions as it works.</p></section><section><h3>Hikitsugi</h3><p>Records changed files, goals and tests. Links each decision to the setting it relied on, and checks it again before every handover.</p></section><section><h3>Blackboard</h3><p><a href="https://github.com/dl1683/irys-stateful-swarms">Stateful Swarms</a> stores the findings that agents share. Hikitsugi uses the published package unchanged.</p></section></div></section>
<section class="band" id="start"><h2>Start here, or send your agent</h2><p>Every command is ready to copy.</p><div class="columns two"><section><h3>For people</h3><p>Install it once, then set up each project with one command.</p>${command(install, "Copy install command for people")}<p><a href="/docs/">Read the guide</a></p></section><section><h3>For agents</h3><p>Paste this into any coding agent that can read a link.</p>${command(agentPrompt, "Copy prompt for agents", true)}<p><a href="/docs/agents/">Read the agent instructions</a></p></section></div></section></main>`,
);
page(
  "demo",
  "Interactive handover",
  `<article><h1>Does the queue still make sense?</h1><p>Step through a handover recorded by the test suite.</p>${example}<h2>Walkthrough</h2><ol>${states.map((s) => "<li>" + escape(s[2]) + "</li>").join("")}</ol><p>Each step has its own link you can share. To reproduce the results, <a href="/docs/#install">install the dependencies</a> and run this from the workspace root.</p><pre><code>pnpm demo</code></pre></article>`,
);
const audience = (agents: boolean) =>
  `<div class="switch" role="navigation" aria-label="Choose documentation"><a href="/docs/"${agents ? "" : ' aria-current="page"'}>For people</a><a href="/docs/agents/"${agents ? ' aria-current="page"' : ""}>For agents</a></div>`;
page(
  "docs",
  "Documentation",
  `<h1>Documentation</h1>${audience(false)}<div class="start"><p>Start by installing it from npm.</p>${command(install, "Copy install command")}</div>${contents(
    `<h2 id="install">Installation</h2>${start}<h2 id="clients">Clients</h2><p>${project.clients} <a href="${project.repository}/blob/main/docs/live-apps.md">Live test results</a></p>${markdown("docs/guide.md")}<h2 id="commands">Commands</h2>${Object.entries(
      commands,
    )
      .map(([cmd, help]) => `<h3>hikitsugi ${cmd}</h3><p>${escape(help)}</p>`)
      .join("")}${markdown("docs/privacy.md")}${markdown("CONTRIBUTING.md")}`,
  )}`,
);
page(
  "docs/agents",
  "Instructions for agents",
  `<h1>Instructions for agents</h1>${audience(true)}<div class="start"><p>Paste this into your agent. It reads the plain Markdown version of this page.</p>${command(agentPrompt, "Copy prompt for agents", true)}<p>Or fetch the file directly.</p>${command("curl -fsSL " + agentGuide, "Copy fetch command", true)}</div>${contents(markdown("docs/agents.md").replace(/<h1>.*?<\/h1>/, ""))}`,
);
const table = (head: string[], rows: (string | number)[][]) =>
  `<div class="table" tabindex="0"><table><thead><tr>${head.map((cell) => `<th>${cell}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((cell) => `<td>${escape(String(cell))}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
const matched = bench.scenarios.filter((s) => s.outcome === "pass").length;
const machine = bench.environment;
// Missing a stale note is worse than an extra recheck, so name each mistake.
function verdict(scenario: (typeof bench.scenarios)[number]) {
  if (scenario.outcome === "pass") return "Correct";
  if (!("score" in scenario) || !scenario.score) return "Failed";
  const wanted: string[] = scenario.score.wanted;
  const flagged: string[] = scenario.score.flagged;
  return wanted.some((name) => !flagged.includes(name))
    ? "Missed"
    : "False alarm";
}
page(
  "benchmarks",
  "Benchmarks",
  `<article><h1>Does it flag the right notes?</h1><p>We changed a project in ${bench.scenarios.filter((s) => "score" in s).length} ways and checked which saved notes were flagged for a recheck. ${ours.right + ours.missed} notes needed one.</p>${table(
    ["Method", "Found", "Missed", "False alarms"],
    bench.detection.map((row) => [
      row.method,
      `${row.right} of ${row.right + row.missed}`,
      row.missed,
      row.wrong,
    ]),
  )}<h2>Every scenario</h2><p>${matched} of ${bench.scenarios.length} matched their labels. The other ${bench.scenarios.length - matched} are known limits. A false alarm costs an extra recheck. A missed note could be trusted when it should not be.</p><div class="scenarios">${[
    ...new Set(bench.scenarios.map((s) => s.category)),
  ]
    .map(
      (category) =>
        `<h3>${category}</h3>${table(
          ["Scenario", "Expected", "Result"],
          bench.scenarios
            .filter((s) => s.category === category)
            .map((s) => [
              s.title + ". " + s.setup,
              s.expected,
              verdict(s) +
                (s.outcome === "pass" ? "" : ". " + s.actual) +
                ("note" in s && s.note ? ". " + s.note : ""),
            ]),
        )}`,
    )
    .join(
      "",
    )}</div><h2>Larger projects</h2><p>Typical time is the median. The reply stays the same size because Hikitsugi sends the most relevant records and says how many it left out.</p>${table(
    ["Records", "Handover", "95% within", "Save", "Reply", "All records"],
    bench.scale.map((row) => [
      row.records.toLocaleString("en"),
      row.handover.p50 + " ms",
      row.handover.p95 + " ms",
      row.saving ? row.saving.p50 + " ms" : "Not measured",
      row.responseKB + " KB",
      row.everythingKB + " KB",
    ]),
  )}<p>Measured ${bench.measuredAt} with Hikitsugi ${machine.hikitsugi}, Blackboard ${machine.blackboard} and Node ${machine.node} on ${escape(machine.processor)} with ${machine.memoryGB} GB. The server used ${bench.scale.at(-1)!.memoryMB} MB of memory at the largest size.</p>${markdown("docs/benchmarks.md")}</article>`,
);
page(
  "changelog",
  "Changelog",
  `<article>${markdown("CHANGELOG.md")}</article>`,
);
fs.writeFileSync(
  out + "/llms.txt",
  `# Hikitsugi\n\n> ${description}\n\n- [Instructions for agents](${agentGuide}): setup, tools and rules\n- [Source and guides](${project.repository})\n`,
);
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
      ? routes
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
