# Live Claude Code to Kiro handover

Verified on 28 December 2026 on macOS with Claude Code 2.1.358 in the Claude desktop app and the Kiro app 1.7.43. Both used the project files written by `hikitsugi init --claude --kiro --hooks --instructions`. The checkout held a small job queue with one passing test and two failing ones.

## What happened

1. Claude Code was asked to fix the retry test, leave the delay test failing, record its decision and save a checkpoint. It did, and the session was closed.
2. Kiro was opened in the same folder and given one line, “Use Hikitsugi to continue where we left off.”
3. Kiro kept the retry code, added the delay and ran the tests. All three passed.

Claude Code's checkpoint said the delay also had to be used inside the retry loop, and that no test checked this. Kiro did that too.

The files, tests and stored records were inspected after each step, separately from what the agents reported.

## Hooks

Claude Code's hooks captured the objective and both failing runs with exit code 1. The Kiro app's hook captured the passing run, and status showed “Passed after failure · exit 0”. A passing run through Claude Code's hooks has not been seen live.

## What it exposed

Kiro's new checkpoint was flagged for review as soon as it was saved, because it linked to Claude Code's checkpoint, whose file had since changed. That was a false warning. It is fixed, fixtures/handover.ts repeats the sequence, and the original records now show the new checkpoint as active.

This was one run of one task. It does not measure how often a handover succeeds.
