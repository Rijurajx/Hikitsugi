# Changelog

## 0.1.1

Tell agents in the shared AGENTS.md to save a checkpoint before they finish and to run tests as a separate command. A live recovery finished its task but left neither on record. With the new instructions, a repeat of the same recovery left both.

## 0.1.0

First release on npm, 28 December 2026.

Prepare the hikitsugi npm package with a README, license notices and project links.

Stop flagging a new checkpoint for review because it continues an older one whose files have since changed. Changed decisions still raise a warning on every checkpoint built on them.

Set up Claude Code, Cursor, OpenCode, Gemini CLI, GitHub Copilot, Roo Code and Zed alongside Codex and Kiro, or every client with `--all`. Manual setup prints an entry for any other MCP client. Add optional Claude Code hooks for objectives and test results.

Rename the project from Continuum to Hikitsugi, including the command, the MCP server and the private .hikitsugi folder. Projects set up under the old name need `hikitsugi init` again. Records in an old .continuum folder are not imported.

Redesign the public site around an original watercolor scene with falling petals. Add separate documentation for people and agents, with copyable commands and a plain Markdown file agents can fetch.

Mark earlier check results for rerun when a file that checkpoints skip is edited, added or deleted.

Capture deep paths, bracketed routes and names such as tokenizer.ts in checkpoints. Mark a comparison partial whenever a changed file is skipped. Show long branch names instead of redacting them.

Support complete Node test summaries when clients omit the exit code. Incomplete or ambiguous results remain unknown.

Add opt-in project hooks for objective and check capture. Inspect file change types, branch selections, passing reruns and suggested next checks. Live CLI checks verified Kiro V3 exit metadata and Codex Node test summaries.

Capture saved file changes automatically during MCP and dashboard sessions. Resume from a branch-local file checkpoint even if the agent never called a save tool.

Save a goal with `hikitsugi start`, recover interrupted writes and inspect possible edits since the last checkpoint in the dashboard or handover.

Choose Kiro, Codex or both during project setup. Opt in to shared AGENTS.md instructions and check managed files with hikitsugi status.

Local Blackboard handovers, JSON key evidence, dependency warnings, human review and an offline dashboard.
