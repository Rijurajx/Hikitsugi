# Hikitsugi

**Switch coding agents without starting over.**

Your agent hits its usage limit halfway through a task. You open another one, and it knows nothing. You explain the goal again, it repeats the approach that already failed, and it trusts notes that stopped being true an hour ago.

Hikitsugi (引き継ぎ, Japanese for handing work over) is a small local MCP server that fixes this. It keeps the goal, the changed files, the test results and the decisions in your checkout, so you can open the next agent and say

```text
Use Hikitsugi to continue where we left off.
```

**[Watch the video](https://www.youtube.com/watch?v=O85dPsilcmY)** (2:38), where Claude Code starts a task and Kiro finishes it, or **[read the story](https://medium.com/@iphonerijuraj/i-stopped-claude-code-halfway-through-a-task-kiro-finished-it-from-one-line-71818f9e9d87)** on Medium.

[Website](https://hikitsugi-mem.vercel.app) · [Demo](https://hikitsugi-mem.vercel.app/demo/) · [npm](https://www.npmjs.com/package/hikitsugi) · [Guide](docs/guide.md) · [Instructions for agents](docs/agents.md)

## It works even when the first agent saved nothing

We stopped Claude Code halfway through a task, before it saved anything, and gave the Kiro app that one line. Kiro found the goal, the changed file and the failing test, finished the work and ran the tests. Hikitsugi then showed

```text
node --test   Passed after failure · exit 0
```

The test failed in one app and passed in another. The [live report](docs/live-apps.md) covers every run, including the problems we found and fixed. These were five runs of one small task, so they show that it works, not how often.

## Install

You need Git and Node 24.15.0 or later.

```sh
npm install --global hikitsugi
```

Then run this inside your Git project. Press Enter to set up the agents it finds.

```sh
hikitsugi init
```

Restart your agents and work as usual. Add `--dry-run` to preview. Files you wrote or edited are never overwritten. You get a snippet to merge instead.

It sets up Claude Code, Codex, Cursor, Gemini CLI, GitHub Copilot, Kiro, OpenCode, Roo Code and Zed. For any other MCP client, `hikitsugi init --manual` prints an entry to paste. Full handovers have been tested live with Claude Code, Kiro and Codex CLI. The rest are covered by automated tests, [listed in the guide](docs/guide.md#supported-agents).

## What it does

- **Captures work automatically.** Saved file changes are recorded every five seconds while an agent is connected, and a later read catches up after a crash.
- **Remembers goals and test results.** Optional hooks for Claude Code, Codex and Kiro record the objective and each recognized test run. Without hooks, agents still get file changes and anything they save themselves.
- **Warns about outdated advice.** A decision can point at the exact file or setting it relied on, even one dependency in package.json. When that changes, Hikitsugi flags the decision and everything built on it, and leaves unrelated notes alone. A decision that cites nothing is marked as unsupported.
- **Tells the next agent what to check.** Every handover starts with its state, such as Ready or Incomplete, and a short list of what changed, why it matters and what to do.
- **Stays on your machine.** Memory lives in a private folder that Git ignores. There is no account, no telemetry and no API key. Agents you connect can read it and may send it to their own model provider. Read about [privacy](docs/privacy.md).

Run `hikitsugi status` to see where a task stands, or `hikitsugi open` for a local dashboard.

![The Hikitsugi dashboard, showing a goal, the next step, a cherry blossom with four of five petals filled, and a warning that a changed setting affects two earlier records](apps/web/art/dashboard.webp)

## Does the warning work?

We labelled 69 notes across 21 kinds of change, such as an edited setting, a moved file or a reverted commit, and marked which notes a careful reviewer would recheck.

| Method                                    | Found    | False alarms |
| ----------------------------------------- | -------- | ------------ |
| Notes alone                               | 0 of 22  | 0            |
| Notes that name their files, and Git diff | 12 of 22 | 18           |
| **Hikitsugi**                             | 20 of 22 | 3            |

We wrote these scenarios ourselves, so treat them as a test of the rules, not a score for real projects. The [benchmarks](https://hikitsugi-mem.vercel.app/benchmarks/) list every case, including the ones it gets wrong. Run them with `pnpm bench`.

## Why now

Most engineers no longer use a single AI tool. In a [Pragmatic Engineer survey](https://newsletter.pragmaticengineer.com/p/ai-tooling-2026) of over 900 subscribers in early 2026, 70% used two to four at once and another 15% used five or more. [JetBrains](https://blog.jetbrains.com/research/2026/08/ai-coding-agent-adoption-2026/) found 90% of professional developers using coding agents at work at least weekly by mid-2026. Usage limits, outages and different strengths all push people to switch, and each agent keeps its memory to itself.

## How it compares

| Approach                                                               | What the next agent gets                        | When the code changes later                     |
| ---------------------------------------------------------------------- | ----------------------------------------------- | ----------------------------------------------- |
| Handover notes you write                                               | Whatever you remembered to write                | Nothing tells you the note is wrong             |
| Conversation converters such as `continues` and `casr`                 | The earlier conversation                        | The conversation stays as it was                |
| [Blackboard MCP](https://www.npmjs.com/package/@iqidis/blackboard-mcp) | Findings the agent chose to record              | Entries change when an agent updates them       |
| **Hikitsugi**                                                          | Goal, changed files, test results and decisions | Affected decisions are flagged, with the reason |

Hikitsugi builds on Blackboard MCP from [Stateful Swarms](https://github.com/dl1683/irys-stateful-swarms), which stores the shared records. Hikitsugi adds automatic capture, links from decisions to your code, and setup for each agent. If you want the full conversation carried across, a converter is the better choice.

## Try the offline demo

This needs no agent account. From a checkout with pnpm 11.25.0, run

```sh
pnpm install --frozen-lockfile
pnpm demo
```

It starts separate MCP clients, discards the local index, recovers everything from Blackboard and checks that a changed setting raises the right warnings. See the [raw results](fixtures/demo/results.json).

## Limits

- One computer and one checkout. Memory does not sync between machines or worktrees.
- Warnings depend on the evidence agents attach. A decision saved without any is marked as unsupported but never flagged as outdated, and a comment edit in a cited file raises a false alarm.
- It sees saved files and simple test commands such as `node --test`. Unsaved edits and combined shell commands are missed.
- Agents decide whether to follow the shared instructions, so review what they save.

## Learn more

[Architecture](docs/ARCHITECTURE.md) · [Live CLI test](docs/live-handover.md) · [Live hook test](docs/live-hooks.md) · [Benchmarks](docs/benchmarks.md) · [Security](SECURITY.md) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [Submission](docs/submission.md) · [Video script](docs/demo.md) · [Site](docs/website.md) · [Releases](docs/release.md)

Independent project. [MIT license](LICENSE).
