## How to read this

Each scenario starts a new Git repository, saves records through the real Hikitsugi service and Blackboard server, makes one change and compares the result with a label written beforehand. We chose the scenarios and labels, so this tests the rules. It does not predict results on your project.

**Found** counts notes that needed a recheck and were flagged. **Missed** counts those that were not. **False alarms** counts notes that were flagged although they still held.

Notes alone means a handover file nobody checks. The Git diff method assumes every note names its file, and flags a note when that file differs from the commit it was written on. It cannot follow one decision to another, or tell two settings in the same file apart.

The scale test fills a branch with generated records that cite 60 files. Handover time covers a full MCP request, including starting Blackboard and checking every file again.

Memory is what the operating system reports for the Hikitsugi server after about 25 requests. It does not include the separate Blackboard process, which runs only during a request. Most of it is space Node keeps after reading a large board. In a separate check with 4,990 records, live data was 18 MB once Node cleaned up.

## Changes since 0.2.1

Version 0.3.0 adds ten scenarios, five of which are scored. They cover the features added in that version, so compare versions on the original 35 only. There, false alarms fell from 3 to 2 and notes found stayed at 17 of 19. No existing label was changed. The [earlier results](https://github.com/Rijurajx/hikitsugi/blob/1e2c8ea/fixtures/bench/results.json) are in the Git history.

A note marked as unsupported does not count as found. It is a hint, not a detection.

## What was not measured

No model was called. These results say nothing about whether an agent finishes a task, or about tokens, cost or time saved. The [live runs](https://github.com/Rijurajx/hikitsugi/blob/main/docs/live-apps.md) cover real agents on one small task.

## Run it yourself

```sh
pnpm install --frozen-lockfile
pnpm bench
```

It takes under a minute and rewrites [fixtures/bench/results.json](https://github.com/Rijurajx/hikitsugi/blob/main/fixtures/bench/results.json), which this page is built from.
