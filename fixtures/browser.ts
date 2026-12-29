import { run, schemas } from "../packages/cli/service.ts";
import { chromium } from "playwright";
import { preview } from "vite";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import assert from "node:assert/strict";
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "hikitsugi-ui-"));
const cli = path.resolve("packages/cli/dist/main.js");
const options = { cwd, env: { ...process.env, HOME: cwd } };
execFileSync("git", ["init", "-b", "main"], options);
execFileSync(process.execPath, [cli, "init", "--manual"], options);
const child = spawn(process.execPath, [cli, "open", "--no-browser"], options);
const url = String((await once(child.stdout, "data"))[0]).trim();
const web = await preview({ root: "apps/web", preview: { host: "127.0.0.1" } });
const root = web.resolvedUrls!.local[0];
for (const file of fs.readdirSync("apps/web/dist", {
  recursive: true,
  encoding: "utf8",
})) {
  const target = path.join("apps/web/dist", file);
  if (fs.statSync(target).isFile())
    assert(
      !/PLANTED_SECRET|\/Users\/|node:sqlite|docs\/HANDOFF|127\.0\.0\.1|localhost|\.blackboard\//.test(
        fs.readFileSync(target, "utf8"),
      ),
      target,
    );
}
// Published figures must match the recorded results.
const { detection } = JSON.parse(
  fs.readFileSync("fixtures/bench/results.json", "utf8"),
);
const readme = fs.readFileSync("README.md", "utf8").replace(/ +/g, " ");
for (const { right, missed, wrong } of detection)
  assert(readme.includes(`| ${right} of ${right + missed} | ${wrong} |`));
// The demo must read like the product. Record IDs, hashes and raw warning
// trails belong in the technical details only.
for (const file of ["index.html", "demo/index.html"]) {
  const visible = fs
    .readFileSync(path.join("apps/web/dist", file), "utf8")
    .replace(/<details>.*?<\/details>/gs, "")
    .replace(/<[^>]+>/g, " ");
  assert(!/\b[0-9a-f]{16,}\b|\.json#/.test(visible), file);
  assert(visible.includes("changed from false to true"), file);
}
const agentGuide = fs.readFileSync("apps/web/dist/agents.md", "utf8");
for (const [name, schema] of Object.entries(schemas)) {
  const row = agentGuide.split("\n").find((r) => r.startsWith("| `" + name));
  assert(row, name + " is missing from docs/agents.md");
  for (const [field, type] of Object.entries(schema.shape))
    if (!type.safeParse(undefined).success)
      assert(row.includes("`" + field + "`"), name + "." + field);
}
assert(fs.readFileSync("apps/web/dist/llms.txt", "utf8").includes("agents.md"));
try {
  const browser = await chromium.launch(
    process.env.CI ? {} : { channel: "chrome" },
  );
  try {
    const page = await browser.newPage({ reducedMotion: "reduce" });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    for (const width of [375, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const colorScheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme });
        for (const route of [
          "",
          "docs/",
          "docs/agents/",
          "demo/",
          "benchmarks/",
          "changelog/",
          url,
        ]) {
          await page.goto(route === url ? url : root + route);
          if (route === url)
            await page
              .getByText("No checkpoint yet")
              .waitFor({ timeout: 5000 });
          assert(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
            route + width,
          );
          // A single word in a table must stay on one line.
          assert.deepEqual(
            await page.locator("td, th").evaluateAll((cells) =>
              cells
                .filter((cell) => {
                  const range = document.createRange();
                  range.selectNodeContents(cell);
                  return (
                    /^[A-Za-z]+$/.test(cell.textContent!) &&
                    new Set([...range.getClientRects()].map((r) => r.top))
                      .size > 1
                  );
                })
                .map((cell) => cell.textContent),
            ),
            [],
            route + width,
          );
          if (!route && colorScheme === "light")
            await page.screenshot({
              path: path.join(os.tmpdir(), "hikitsugi-" + width + ".png"),
            });
          if (route === "demo/") {
            await page.locator("[data-step] button").first().focus();
            for (let i = 1; i <= 5; i++) {
              await page.keyboard.press("Enter");
              await page
                .locator("[data-step]")
                .nth(i % 5)
                .waitFor({ state: "visible", timeout: 2000 });
            }
            await page.goto(root + "demo/#step-2");
            await page.getByRole("button", { name: "Back" }).click();
            await page.getByText("Step 2 of 5").waitFor({ timeout: 2000 });
          }
          if (width === 375 && colorScheme === "light" && route !== url) {
            for (const link of await page
              .locator("a")
              .evaluateAll((links) =>
                links.map((a) => (a as HTMLAnchorElement).href),
              )) {
              if (!link.startsWith(root)) continue;
              const res = await fetch(link);
              assert.equal(res.status, 200);
              if (new URL(link).hash)
                assert(
                  (await res.text()).includes(
                    'id="' + new URL(link).hash.slice(1) + '"',
                  ),
                );
            }
          }
        }
      }
    }
    // Petals animate, pause on request and stay out of reduced motion.
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto(root);
    const painted = () =>
      page.evaluate(() => {
        const canvas = document.querySelector<HTMLCanvasElement>("#petals")!;
        const { width, height } = canvas;
        const pixels = canvas
          .getContext("2d")!
          .getImageData(0, 0, width, height).data;
        return pixels.reduce((sum, value) => sum + value, 0);
      });
    await page.waitForTimeout(500);
    const first = await painted();
    await page.waitForTimeout(300);
    assert(first > 0 && first !== (await painted()));
    await page.getByRole("button", { name: "Pause petals" }).click();
    assert.equal(await painted(), 0);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.reload();
    assert(!(await page.locator("#petals").isVisible()));
    await page.goto(url);
    const previous = process.cwd();
    process.chdir(cwd);
    const summary = "<script>alert(1)</script> Check retries";
    await run("save_checkpoint", {
      task: "Dashboard fixture",
      progress: summary,
      next_step: "Check queue",
      idempotency_key: "ui",
      evidence: [{ path: "missing.json" }],
    });
    await run("record_memory", {
      kind: "decision",
      summary: "Prefer small queues",
      idempotency_key: "bare",
    });
    fs.writeFileSync("unfinished.ts", "// work in progress");
    await run("hook", { client: "codex", goal: "Investigate the queue" });
    process.chdir(previous);
    await page.reload();
    await page
      .getByRole("heading", { name: "Dashboard fixture" })
      .waitFor({ timeout: 5000 });
    await page
      .getByRole("heading", { name: "Changed files", exact: true })
      .waitFor({ timeout: 5000 });
    await page.getByText("created unfinished.ts").waitFor({ timeout: 5000 });
    await page
      .getByText(/Test outcomes are unknown/)
      .waitFor({ timeout: 5000 });
    await page.getByText(/Investigate the queue/).waitFor({ timeout: 5000 });
    // The goal and next step are recorded, but nothing was tested.
    assert.equal(await page.locator(".blossom .full").count(), 3);
    await page.getByRole("button", { name: "Review", exact: true }).click();
    await page.getByLabel("Review action").selectOption("invalidated");
    await page.getByLabel("Review reason").fill("Fixture disproved");
    await page.getByRole("button", { name: "Save review" }).click();
    await page
      .getByRole("heading", { name: "Investigate the queue" })
      .waitFor({ timeout: 5000 });
    await page.getByLabel("Filter by state").selectOption("invalidated");
    await page.getByRole("button", { name: /Check retries/ }).waitFor();
    await page.getByLabel("Filter by state").selectOption("unsupported");
    await page.getByRole("button", { name: /Prefer small queues/ }).click();
    await page.getByText(/cites no file or setting/).waitFor();
    await page.getByLabel("Search memory").fill("nothing like this");
    await page.getByText("No records match.").waitFor();
    assert.equal((await fetch(new URL("/status", url))).status, 403);
    assert.equal(
      (
        await fetch(new URL("/review", url), {
          method: "POST",
          headers: {
            Origin: "https://example.org",
            Authorization: "Bearer " + new URL(url).hash.slice(1),
          },
        })
      ).status,
      403,
    );
    assert.deepEqual(errors, []);
    console.log("Browser checks passed", os.tmpdir());
  } finally {
    await browser.close();
  }
} finally {
  child.kill();
  await web.close();
  fs.rmSync(cwd, { recursive: true, force: true });
}
