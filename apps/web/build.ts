import fs from "node:fs";
import { marked } from "marked";
import { commands } from "../../packages/cli/commands.ts";
import { clients } from "../../packages/cli/integrations.ts";
import { states as stateNames } from "../../packages/core/health.ts";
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
  ["apps/web/art/card.jpg", "card.jpg"],
  ["fixtures/bench/results.json", "benchmarks.json"],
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
type Stage = {
  state: string;
  attention: { what: string; why: string; action: string; affects: string[] }[];
  notes: { summary: string; state: string }[];
};
const stages = data.stages satisfies Record<string, Stage> as Record<
  keyof typeof data.stages,
  Stage
>;
// Each step shows what the product itself said in the recorded run.
const steps: {
  who: string;
  title: string;
  text: string;
  next: string;
  stage: Stage;
  raw?: unknown;
}[] = [
  {
    who: "Agent A",
    title: "A test fails, so the agent changes course",
    text: "Background workers are turned off. Agent A records the failure, builds a decision on it and saves its progress. Then it runs out of credits.",
    next: "Switch to Agent B",
    stage: stages.before,
  },
  {
    who: "Agent B",
    title: "Another agent picks up the work",
    text: `Goal: ${data.goal}. Progress: ${data.progress}. Next step: ${data.next}.`,
    next: "Enable workers",
    stage: stages.before,
    raw: data.handover,
  },
  {
    who: "Agent B",
    title: stages.changed.attention[0].what,
    text: "",
    next: "Run the test again",
    stage: stages.changed,
    raw: data.warnings,
  },
  {
    who: "Agent B",
    title: data.review,
    text: "The old failure no longer happens. That does not settle the queue, because a passing worker test says nothing about retries. Only you can retire a note.",
    next: "Mark the failure as disproved",
    stage: stages.changed,
  },
  {
    who: "You",
    title: stages.reviewed.attention[0].what,
    text: "",
    next: "Replay",
    stage: stages.reviewed,
  },
];
const ours = bench.detection.find((row) => row.method === "Hikitsugi")!;
const example = `<section class="panel" id="example" aria-label="Interactive example"><div class="row"><strong>Interactive example</strong><button data-next="0">Reset</button></div><div aria-live="polite">${steps
  .map(({ who, title, text, next, stage, raw }, i) => {
    const [item] = text ? [] : stage.attention;
    const body = item
      ? `<dl><dt>Why</dt><dd>${escape(item.why)}</dd><dt>Also affects</dt><dd>${item.affects.map((name) => "“" + escape(name) + "”").join(", ")}</dd><dt>What to do</dt><dd>${escape(item.action)}</dd></dl>`
      : `<p>${escape(text)}</p>`;
    const notes = stage.notes
      .map(
        ({ summary, state }) =>
          `<li class="${state}"><span>${escape(summary)}</span><b>${stateNames[state]}</b></li>`,
      )
      .join("");
    return `<div data-step${i ? " hidden" : ""}><div class="row"><small>${who}</small><small>Step ${i + 1} of ${steps.length}</small></div><h3>${escape(title)}</h3>${body}<ul class="notes">${notes}</ul>${i ? `<p class="handover">Handover: ${stage.state}</p>` : ""}${raw ? `<details><summary>Technical details</summary><pre>${escape(JSON.stringify(raw, null, 2))}</pre></details>` : ""}<div class="row"><span class="actions">${i ? `<button data-next="${i - 1}">Back</button>` : ""}<button class="primary" data-next="${(i + 1) % steps.length}">${next}</button></span><small>Recorded by the test suite</small></div></div>`;
  })
  .join("")}</div></section>`;
const credit =
  '<a href="https://github.com/dl1683/irys-stateful-swarms">Stateful Swarms</a> · MIT · @iqidis/blackboard-mcp 0.2.4';
const headline = "Switch coding agents without starting over.";
const description =
  "Hikitsugi remembers what your coding agents tried and why, and flags a decision when the files or settings it cites change.";
const about: Record<string, string> = {
  demo: "Step through a recorded handover. One agent stops, another continues, and a changed setting puts an old decision in question.",
  docs: "Install Hikitsugi, connect your coding agents and read a handover.",
  "docs/agents":
    "Setup steps, tools and rules for coding agents that use Hikitsugi.",
  benchmarks:
    "How often Hikitsugi flags the right notes, every scenario it was tested on and the ones it gets wrong.",
  changelog: "What changed in each release of Hikitsugi.",
};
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
  const summary = about[route] ?? description;
  const address = domain + "/" + (home ? "" : route + "/");
  const known = domain && route !== "404";
  const wordmark = '<a class="wordmark" href="/">Hikitsugi</a>';
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    dir + (route === "404" ? "/404.html" : "/index.html"),
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · Hikitsugi</title><meta name="description" content="${summary}"><meta name="theme-color" content="#f5f0de"><meta property="og:type" content="website"><meta property="og:site_name" content="Hikitsugi"><meta property="og:title" content="${title}"><meta property="og:description" content="${summary}"><meta property="og:image" content="${domain}/card.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="Hikitsugi. ${headline}"><meta name="twitter:card" content="summary_large_image">${known ? `<link rel="canonical" href="${address}"><meta property="og:url" content="${address}">` : '<meta name="robots" content="noindex">'}<link rel="icon" href="/mark.svg"><link rel="preload" href="/playfair.woff2" as="font" type="font/woff2" crossorigin><link rel="alternate" type="text/markdown" href="/agents.md" title="Instructions for agents"><link rel="stylesheet" href="/style.css"><script defer src="/client.js"></script></head><body><canvas id="petals" aria-hidden="true"></canvas>${home ? body.replace("<!--top-->", `<header class="top"><h1 class="wordmark">Hikitsugi</h1><nav aria-label="Main">${nav}</nav></header>`) : `<header class="top">${wordmark}<nav aria-label="Main">${nav}</nav></header><main class="reading">${body}</main>`}<footer class="${home ? "" : "painted"}">${home ? "" : scene}<nav aria-label="Footer"><a href="${project.repository}">GitHub</a><a href="/benchmarks/">Benchmarks</a><a href="/docs/#contribute">Contribute</a><a href="/docs/#security">Privacy</a><a href="/llms.txt">llms.txt</a></nav><small>${project.release} · v${project.version} · Built on ${credit}</small><button id="motion">Pause petals</button></footer></body></html>`,
  );
}
page(
  "",
  headline,
  `<section class="hero"><!--top--><div class="intro"><p>${headline} Hikitsugi remembers what your agents tried and why, and flags a decision when the facts behind it change.</p><div class="actions">${command(install, "Copy install command")}<a class="button primary" href="/docs/">Get started <span aria-hidden="true">→</span></a><span class="actions"><a class="button" href="${project.video}"><span aria-hidden="true">▶\uFE0E</span> Watch the video</a><a class="button" href="${project.story}">Read the story</a></span></div></div>${scene}<div class="note"><h2>Pick Up Where You Left Off</h2><p>All your agents share one memory, kept inside your checkout.</p>${icons}<small>Free and open source. MIT license.</small></div></section>
<main><section class="band"><h2>Agents stop. The work carries on.</h2><p>Hikitsugi (<span lang="ja">引き継ぎ</span>) is Japanese for handing work over. When credits run out or a session crashes, the next agent opens the same branch and sees where things stand.</p><div class="columns"><section><h3>Resume the task</h3><p>See changed files, the last goal and the next step. Optional hooks add the latest test results.</p></section><section><h3>Catch stale advice</h3><p>When a setting or file changes, Hikitsugi flags every decision that cited it. A note that cites nothing is marked, so nobody trusts it by accident.</p></section><section><h3>Keep it local</h3><p>Memory lives in your checkout. You review the evidence and decide what to retire.</p></section></div></section>
<section class="band"><h2>Watch a handover</h2><p>One agent hits a failing test. Another picks up the work, and then the facts change.</p>${example}</section>
<section class="band"><h2>Know what to check first</h2><p>Every handover says if the work is ready to pick up. When something changed, you see what it affects and what to do about it. The blossom fills a petal for each of five things: a goal, a checkpoint, a next step, passing tests and nothing left to check.</p><a class="zoom" href="/dashboard.webp" aria-label="Open the dashboard picture at full size"><img class="shot" src="/dashboard.webp" width="2480" height="2220" loading="lazy" alt="Hikitsugi dashboard with the goal, the next step and a cherry blossom with four of five petals filled. A timeline runs from the goal to a passing test, above a warning that a changed setting affects two earlier records"></a><p class="fine">The local dashboard, with example data. In our <a href="/benchmarks/">benchmark</a>, Hikitsugi flagged ${ours.right} of ${ours.right + ours.missed} outdated notes and raised ${ours.wrong} false alarms.</p></section>
<section class="band"><h2>Bring any agent</h2><p>Hikitsugi speaks MCP, the protocol coding agents already share. Set up the ones you use, and switch whenever you like.</p><ul class="agents">${agents}<li>Any MCP client<code>--manual</code></li></ul><p class="fine">${project.clients}</p></section>
<section class="band"><h2>Built on Stateful Swarms</h2><p>Hikitsugi uses the open source Blackboard from Stateful Swarms as its shared memory, and connects it to your code.</p><div class="columns"><section><h3>Your agents</h3><p>Any agent connects through MCP. It asks for a handover, and saves decisions as it works.</p></section><section><h3>Hikitsugi</h3><p>Records changed files, goals and tests. Links each decision to the setting it relied on, and checks it again before every handover.</p></section><section><h3>Blackboard</h3><p><a href="https://github.com/dl1683/irys-stateful-swarms">Stateful Swarms</a> stores the findings that agents share. Hikitsugi uses the published package unchanged.</p></section></div></section>
<section class="band" id="start"><h2>Start here, or send your agent</h2><p>Every command is ready to copy.</p><div class="columns two"><section><h3>For people</h3><p>Install it once, then set up each project with one command.</p>${command(install, "Copy install command for people")}<p><a href="/docs/">Read the guide</a></p></section><section><h3>For agents</h3><p>Paste this into any coding agent that can read a link.</p>${command(agentPrompt, "Copy prompt for agents", true)}<p><a href="/docs/agents/">Read the agent instructions</a></p></section></div></section></main>`,
);
page(
  "demo",
  "Interactive handover",
  `<article><h1>Does the queue still make sense?</h1><p>Step through a handover recorded by the test suite.</p>${example}<h2>Walkthrough</h2><ol>${steps.map((s) => "<li>" + escape(s.title + ". " + (s.text || s.stage.attention[0].action)) + "</li>").join("")}</ol><p>Each step has its own link you can share. To reproduce the results, <a href="/docs/#install">install the dependencies</a> and run this from the workspace root.</p><pre><code>pnpm demo</code></pre></article>`,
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
// Two counts with different totals, so each gets its own bars and scale.
const bars = (title: string, pick: (row: typeof ours) => [number, number]) =>
  `<div><h3>${title}</h3>${bench.detection
    .map((row) => {
      const [part, whole] = pick(row);
      return `<p class="bar${row === ours ? " ours" : ""}"><span>${row.method}</span><i style="--share:${((part / whole) * 100).toFixed(1)}%"></i><b>${part} of ${whole}</b></p>`;
    })
    .join("")}</div>`;
const rate = (part: number, whole: number) =>
  whole ? Math.round((part / whole) * 100) + "%" : "None flagged";
const scenarios = (list: typeof bench.scenarios) =>
  table(
    ["Scenario", "Expected", "Result"],
    list.map((s) => [
      s.title + ". " + s.setup,
      s.expected,
      verdict(s) +
        (s.outcome === "pass" ? "" : ". " + s.actual) +
        ("note" in s && s.note ? ". " + s.note : ""),
    ]),
  );
const wrong = bench.scenarios.filter((s) => s.outcome !== "pass");
page(
  "benchmarks",
  "Benchmarks",
  `<article><h1>Does it flag the right notes?</h1><p>We changed a project in ${bench.scenarios.filter((s) => "score" in s).length} ways and checked which saved notes were flagged for a recheck. ${ours.right + ours.missed} notes needed one and ${ours.wrong + ours.quiet} did not.</p><div class="bars">${bars("Outdated notes found", (row) => [row.right, row.right + row.missed])}${bars("Good notes flagged by mistake", (row) => [row.wrong, row.wrong + row.quiet])}</div>${table(
    ["Method", "Found", "Missed", "False alarms", "Flags that were right"],
    bench.detection.map((row) => [
      row.method,
      `${row.right} of ${row.right + row.missed} (${rate(row.right, row.right + row.missed)})`,
      row.missed,
      row.wrong,
      rate(row.right, row.right + row.wrong),
    ]),
  )}<h2>What it gets wrong</h2><p>${matched} of ${bench.scenarios.length} scenarios matched their labels. The other ${wrong.length} are known limits. A false alarm costs an extra recheck. A missed note could be trusted when it should not be.</p><div class="scenarios">${scenarios(wrong)}<h2>Every scenario</h2>${[
    ...new Set(bench.scenarios.map((s) => s.category)),
  ]
    .map((category) => {
      const list = bench.scenarios.filter((s) => s.category === category);
      const right = list.filter((s) => s.outcome === "pass").length;
      return `<details><summary>${category} <small>${right} of ${list.length} correct</small></summary>${scenarios(list)}</details>`;
    })
    .join(
      "",
    )}</div><h2>Larger projects</h2><p>Typical time is the median. The reply stays the same size because Hikitsugi sends the most relevant records and says how many it left out.</p>${table(
    [
      "Records",
      "Handover",
      "95% within",
      "Save",
      "Reply",
      "All records",
      "Memory",
    ],
    bench.scale.map((row) => [
      row.records.toLocaleString("en"),
      row.handover.p50 + " ms",
      row.handover.p95 + " ms",
      row.saving ? row.saving.p50 + " ms" : "Not measured",
      row.responseKB + " KB",
      row.everythingKB + " KB",
      row.memoryMB + " MB",
    ]),
  )}<p>Measured ${bench.measuredAt} with Hikitsugi ${machine.hikitsugi}, Blackboard ${machine.blackboard} and Node ${machine.node} on ${escape(machine.processor)} with ${machine.memoryGB} GB. <a href="/benchmarks.json" download>Download the raw results</a>.</p>${markdown("docs/benchmarks.md")}</article>`,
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
