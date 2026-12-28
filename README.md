# Hikitsugi

Hikitsugi (引き継ぎ) is Japanese for handing work over to the next person.

Switch between Claude Code, Codex, Cursor, OpenCode, Gemini CLI, Copilot, Kiro, Roo Code, Zed or any other MCP client in the same checkout. Recover the last checkpoint and see which advice needs a retest.

Built on [Stateful Swarms](https://github.com/dl1683/irys-stateful-swarms/tree/master/packages/blackboard-mcp) using its MIT-licensed local @iqidis/blackboard-mcp 0.2.4. Independent project. No model account required.

In a [live handover from Claude Code to the Kiro app](docs/live-apps.md), Kiro finished a half-done task from one line of instruction, including when Claude Code had saved nothing. The [live Kiro CLI to Codex CLI test](docs/live-handover.md) recovered three linked records with an empty SQLite index. Enabling the worker flagged all three for review. The live test requires authenticated clients.

## Install

You need Git and Node 24.15.0 or later.

```sh
npm install --global hikitsugi
hikitsugi init
hikitsugi open --no-browser
```

Run the final two commands in your target Git project. Name your agents when asked, such as `claude,cursor`, and add `+` for shared instructions. Press Enter for an entry that works in [any other MCP client](docs/guide.md#supported-agents). Existing files get manual merge snippets. Restart the clients in the same trusted checkout and branch. Work normally in the first agent, then ask the second to “Use Hikitsugi to continue where we left off.” Keep the printed session link private. Stop with Ctrl+C. For the public site alone use `pnpm web` and `pnpm preview`.

## Try the two-session demo

From the source checkout with Node 24.15.0 and pnpm 11.25.0 installed, run

```sh
pnpm install --frozen-lockfile
pnpm demo
pnpm dev
```

Open the printed website URL and choose Demo. The test starts separate MCP clients, checks upstream storage independently, discards the SQLite index, restores from Blackboard and verifies review after restart. See [demo script](docs/demo.md) and [raw results](fixtures/demo/results.json).

## Capture objectives and test results

Claude Code, Codex and Kiro support optional hooks. Opt in with, for example, `hikitsugi init --claude --hooks` in a trusted project. Review the commands in each client. Codex requires hook trust through `/hooks`. On supported events, `hikitsugi status` shows the latest task objective, test failures, passing reruns and suggested next checks. Read the [hook setup and limitations](docs/guide.md#optional-objective-and-test-capture) and [live verification report](docs/live-hooks.md) before enabling prompt capture.

## Protect work before credits run out

Hikitsugi automatically records saved file changes every five seconds while its MCP server or dashboard is open. A status or handover read catches up after sudden shutdowns. To include your objective and next step, optionally start a task before editing.

```sh
hikitsugi start "Deliver background jobs" --next "Test queue retries"
```

If your session stops, run `hikitsugi status` or ask the next agent to call `get_handover` in the same checkout and branch. Check the last reported step and inspect files changed since the checkpoint. Unsaved buffers and unreported test results remain unknown. The rolling file checkpoint is local to the checkout and branch. Explicit task reports stay in Blackboard.

Setting this up with an agent? Point it at [docs/agents.md](docs/agents.md).

Read [setup and tool examples](docs/guide.md), [privacy](docs/privacy.md), [architecture](docs/ARCHITECTURE.md), [contributing](CONTRIBUTING.md), [benchmarks](docs/benchmarks.md), [site maintenance](docs/website.md) and [release checks](docs/release.md). [MIT license](LICENSE).
