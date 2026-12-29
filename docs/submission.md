# Submission notes

For the IRYS hackathon, Challenge 02, Build and Contribute. Hikitsugi is an independent project.

## In one line

Hikitsugi lets one coding agent pick up where another stopped, and warns it when earlier advice is no longer true.

## Video

[Hikitsugi: switch coding agents without starting over](https://www.youtube.com/watch?v=O85dPsilcmY), 2 minutes 38 seconds. The screen recordings are real, with some parts cut or sped up. The narration is an AI voice.

## Problem

Developers switch between coding agents when limits run out, a session crashes or another tool suits the job better. Each agent keeps its memory to itself. The next one repeats failed work, or trusts notes that the code has since outgrown.

## Who it is for

Developers who use two or more coding agents on the same repository. In a [Pragmatic Engineer survey](https://newsletter.pragmaticengineer.com/p/ai-tooling-2026) of over 900 subscribers, 70% used two to four AI tools at once.

## What it builds on

[Stateful Swarms](https://github.com/dl1683/irys-stateful-swarms) provides `@iqidis/blackboard-mcp`, which stores typed findings that agents share. Hikitsugi uses the published package without changes, as the main store for every record. It adds

- capture of changed files, goals and test results, even when the agent saves nothing
- links from a decision to the exact setting or file it relied on, and warnings that follow those links
- a mark on notes that cite nothing, so nobody mistakes them for checked facts
- a handover state with what to check, why and what to do
- branch separation, a searchable local index, recovery and a review dashboard
- setup for nine coding agents and any other MCP client

## Evidence

| Claim                                            | Where to check                              |
| ------------------------------------------------ | ------------------------------------------- |
| Work moved between real apps with nothing saved  | [Live app runs](live-apps.md)               |
| Warnings are tested against labelled cases       | [Benchmarks](benchmarks.md), `pnpm bench`   |
| Records survive losing the local index           | `pnpm demo`                                 |
| Setup starts the server for every supported file | `node fixtures/clients.ts` after `pnpm cli` |
| The npm package installs and runs on its own     | `node fixtures/pack.ts` after `pnpm build`  |

## Try it in five minutes

```sh
npm install --global hikitsugi
git clone https://github.com/Rijurajx/hikitsugi
node hikitsugi/fixtures/practice.ts my-practice
cd my-practice
hikitsugi init
```

Ask one agent to make the tests pass and stop it halfway. Open another in the same folder and say “Use Hikitsugi to continue where we left off.”

## Getting it to people

1. Start with people who already hit the problem, in the communities for Claude Code, Kiro, Codex and Cursor. Share the video and ask for one real handover each.
2. Collect reports with the “I tried a handover” issue form, and publish which pairs work.
3. List it in MCP server directories, where people look for tools like this.

The first number to watch is how many people complete a second handover in a week. Hikitsugi has no telemetry, so this comes from asking them.

## Known limits

- Live handovers have been checked with Claude Code, Kiro and Codex CLI. The other six have automated tests only.
- Five live app runs of one small task show that it works, not how often.
- One computer and one checkout. macOS and Linux are tested. Windows is not.
- Warnings need evidence. A note that cites nothing is marked, but never flagged as outdated.
