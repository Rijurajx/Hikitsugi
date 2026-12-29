## How to read this

Each scenario starts a new Git repository, saves records through the real Hikitsugi service and Blackboard server, makes one change and compares the result with a label written beforehand. We chose the scenarios and labels, so this tests the rules. It does not predict results on your project.

**Found** counts notes that needed a recheck and were flagged. **Missed** counts those that were not. **False alarms** counts notes that were flagged although they still held.

Notes alone means a handover file nobody checks. The Git diff method assumes every note names its file, and flags a note when that file differs from the commit it was written on. It cannot follow one decision to another, or tell two settings in the same file apart.

The scale test fills a branch with generated records that cite 60 files. Handover time covers a full MCP request, including starting Blackboard and checking every file again.

## What was not measured

No model was called. These results say nothing about whether an agent finishes a task, or about tokens, cost or time saved. The [live runs](https://github.com/Rijurajx/hikitsugi/blob/main/docs/live-apps.md) cover real agents on one small task.

## Run it yourself

```sh
pnpm install --frozen-lockfile
pnpm bench
```

It takes under a minute and rewrites [fixtures/bench/results.json](https://github.com/Rijurajx/hikitsugi/blob/main/fixtures/bench/results.json), which this page is built from.
