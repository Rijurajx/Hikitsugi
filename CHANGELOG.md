# Changelog

## 0.3.0

29 December 2026.

**Evidence**

- Cite one nested JSON value, such as `/dependencies/redis`, so an unrelated dependency update stays quiet.
- Follow a cited file that was renamed without edits. If there is any doubt, the note is still flagged.
- Mark notes that cite nothing, in handovers and in the dashboard.
- Tell the agent when it saves a note without evidence, or cites a file or key that cannot be read. Saving the same text again with evidence completes the note.
- Warn when a branch reaches 4,500 of its 5,000 records, and say what to do when it is full.

**Fixes**

- Confirming a note whose cited file was deleted now clears its warning.
- The website demo shows the same explanations as the product. It was still showing record IDs.

**Website and benchmark**

- Add ten benchmark scenarios, charts, the raw results and a clearer list of what it gets wrong.
- Add a preview picture for shared links.

Existing notes need no migration.

## 0.2.1

29 December 2026.

Redesign the dashboard to match the website, in light and dark. A blossom fills one petal for each thing the next agent needs, and a timeline shows how the task got here, including which agent ran each test.

## 0.2.0

29 December 2026.

**Handovers**

- Start every handover with its state, such as Ready, Incomplete or Needs attention, and a short list of what to check, why and what to do.
- Explain a change once and list what it affects, in words instead of record IDs. The original `warnings` text is still there.
- Stop flagging earlier checkpoints of a task when files move on. Only the latest one counts.
- Point to work saved on other branches. An agent can load it with `get_handover` and `branch`, checked against the files on the current branch.
- Send the instructions to every connected agent over MCP, so a shared AGENTS.md is no longer required.

**Reliability**

- Keep reading from the local copy if Blackboard cannot start. Saving fails with a clear message.
- Rebuild a damaged local index from Blackboard, and a damaged Blackboard file from the index. The damaged file is set aside, not deleted.
- Skip one unreadable record instead of losing the whole handover.
- Raise the limit from 500 to 5,000 records per branch.
- Keep one record when agents save the same finding twice.

**Setup**

- Press Enter to set up the agents found on your computer. Hooks are a separate question.
- Refresh files that an earlier version wrote and you have not edited. Edited files are still left alone.
- Report config files that point to a Node or Hikitsugi that no longer exists.
- Explain an unsupported Node version instead of crashing.

**Dashboard and speed**

- Put the state, next step, last test and things to check at the top. Filter records by type and state.
- Check ignored files in one Git call instead of one per file.
- Add a benchmark suite with 35 scenarios, including the cases it gets wrong.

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
