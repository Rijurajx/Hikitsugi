# Hikitsugi

Switch coding agents without starting over. Hikitsugi (引き継ぎ, Japanese for handing work over) is a local MCP server that remembers what was tried, what failed and what changed in your Git checkout.

It works with Claude Code, Codex, Cursor, Gemini CLI, GitHub Copilot, Kiro, OpenCode, Roo Code, Zed and any other client that can start a local MCP server.

## Install

You need Node 24.15.0 or later and Git.

```sh
npm install --global hikitsugi
```

## Set up a project

Run this inside a Git checkout and name the agents you use. Preview first if you like by adding `--dry-run`.

```sh
hikitsugi init --claude --kiro --instructions
```

Existing config files are never overwritten. You get a snippet to merge instead. For a client without its own option, `hikitsugi init --manual` prints an entry to paste into its MCP settings.

Restart your agents and work as usual. When one stops, open the next in the same folder and branch, and say

```text
Use Hikitsugi to continue where we left off.
```

## Commands

| Command               | What it does                                        |
| --------------------- | --------------------------------------------------- |
| `hikitsugi init`      | Set up this checkout                                |
| `hikitsugi start`     | Save a task and next step before you begin          |
| `hikitsugi status`    | Show the goal, changed files and anything to retest |
| `hikitsugi open`      | Open the local dashboard                            |
| `hikitsugi export`    | Write a report to share                             |
| `hikitsugi uninstall` | Preview removing setup files, then add `--apply`    |

## Privacy

Memory stays in a private `.hikitsugi` folder inside your checkout, excluded from Git. No account is needed. Agents you connect can read it and may send it to their own model provider.

## More

- [Website](https://hikitsugi-mem.vercel.app)
- [Guide](https://github.com/Rijurajx/Hikitsugi/blob/main/docs/guide.md), including which clients have been tested live
- [Instructions for agents](https://github.com/Rijurajx/Hikitsugi/blob/main/docs/agents.md)
- [Privacy](https://github.com/Rijurajx/Hikitsugi/blob/main/docs/privacy.md)

Built on the MIT-licensed [@iqidis/blackboard-mcp](https://github.com/dl1683/irys-stateful-swarms/tree/master/packages/blackboard-mcp). Independent project. MIT license.
