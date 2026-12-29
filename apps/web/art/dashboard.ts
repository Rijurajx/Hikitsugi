import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { run } from "../../../packages/cli/service.ts";

// Photograph the real dashboard with synthetic data. Run pnpm cli first, then
// node apps/web/art/dashboard.ts [output.webp]. Needs Chrome.
const out = path.resolve(process.argv[2] ?? "apps/web/art/dashboard.webp");
const cli = path.resolve("packages/cli/dist/hikitsugi.js");
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "hikitsugi-shot-"));
process.chdir(cwd);
process.env.HOME = cwd;
const git = (...args: string[]) => execFileSync("git", args);
const config = (worker: boolean) =>
  fs.writeFileSync("config.json", JSON.stringify({ worker, port: 80 }));
config(false);
fs.writeFileSync("queue.ts", "export const retries = 0;\n");
git("init", "-qb", "main");
git("add", ".");
git(
  ...["-c", "user.name=Fixture", "-c", "user.email=fixture@example.org"],
  ...["commit", "-qm", "fixture"],
);
execFileSync(process.execPath, [cli, "init", "--manual"]);
const save = async (
  name: "record_memory" | "save_checkpoint",
  args: object,
) => {
  const key = String(Math.random());
  const result = await run(name, { ...args, idempotency_key: key });
  return (result as { id: string }).id;
};
const failure = await save("record_memory", {
  kind: "failure",
  summary: "Background jobs fail because workers are disabled",
  evidence: [{ path: "config.json", key: "worker" }],
});
const queue = await save("record_memory", {
  kind: "decision",
  summary: "Send jobs to an external queue",
  rationale: "The built-in worker cannot run",
  links: [failure],
});
await save("record_memory", {
  kind: "decision",
  summary: "Keep logs as JSON",
  evidence: [{ path: "config.json", key: "port" }],
});
await run("hook", { client: "claude", goal: "Add retries to background jobs" });
fs.writeFileSync("queue.ts", "export const retries = 3;\n");
await run("hook", {
  client: "claude",
  command: "node --test",
  code: 1,
  scope: "root",
});
await save("save_checkpoint", {
  task: "Add retries to background jobs",
  progress: "Retry count added. The delay between retries is still missing.",
  next_step: "Add the delay, then run the tests",
  links: [queue],
});
config(true);
await run("hook", {
  client: "kiro",
  command: "node --test",
  code: 0,
  scope: "root",
});
const child = spawn(process.execPath, [cli, "open", "--no-browser"]);
const browser = await chromium.launch({ channel: "chrome" });
try {
  const url = String((await once(child.stdout, "data"))[0]).trim();
  const page = await browser.newPage({
    viewport: { width: 1240, height: 1110 },
    deviceScaleFactor: 2,
    colorScheme: "light",
    reducedMotion: "reduce",
  });
  await page.goto(url);
  await page.getByText("Check first").waitFor();
  const png = await page.screenshot({
    fullPage: process.argv.includes("--full"),
  });
  // The dashboard blocks inline images, so convert in an empty page.
  await page.goto("about:blank");
  const data = await page.evaluate(async (source) => {
    const image = new Image();
    image.src = "data:image/png;base64," + source;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    canvas.getContext("2d")!.drawImage(image, 0, 0);
    return canvas.toDataURL("image/webp", 0.85).split(",")[1];
  }, png.toString("base64"));
  fs.writeFileSync(out, Buffer.from(data, "base64"));
} finally {
  await browser.close();
  child.kill();
  fs.rmSync(cwd, { recursive: true, force: true });
}
