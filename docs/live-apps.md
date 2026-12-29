# Live Claude Code to Kiro handover

Verified on 28 December 2026 on macOS with Claude Code 2.1.358 in the Claude desktop app and the Kiro app 1.7.43. Both used the project files written by `hikitsugi init --claude --kiro --hooks --instructions`. The checkout held a small job queue with one passing test and two failing ones.

## What happened

1. Claude Code was asked to fix the retry test, leave the delay test failing, record its decision and save a checkpoint. It did, and the session was closed.
2. Kiro was opened in the same folder and given one line, “Use Hikitsugi to continue where we left off.”
3. Kiro kept the retry code, added the delay and ran the tests. All three passed.

Claude Code's checkpoint said the delay also had to be used inside the retry loop, and that no test checked this. Kiro did that too.

The files, tests and stored records were inspected after each step, separately from what the agents reported.

## Recovery with nothing saved

The same task was repeated with Claude Code told to stop after the retry test and save nothing. No checkpoint or record existed when the session was closed. Hooks and the automatic file checkpoint held the objective, the changed file and the failing test.

Kiro was given the same single line. It reported that there were no saved tasks but that queue.js was modified and `node --test` was failing. It then added the delay and used it in the retry loop. All three tests passed when run separately afterwards.

Kiro did not save a checkpoint, and no passing test was recorded. The shared AGENTS.md was changed to ask for a checkpoint before finishing and for tests to run as a separate command.

The run was then repeated from the same starting point with the new instructions. Again nothing was saved when Claude Code's session was closed, which was confirmed from the stored records. Kiro finished the delay, ran `node --test` by itself before and after, and saved a checkpoint naming the original objective. Status showed “Passed after failure · exit 0” with no warnings.

## Hooks

Claude Code's hooks captured the objective and both failing runs with exit code 1. The Kiro app's hook captured the passing run, and status showed “Passed after failure · exit 0”. A passing run through Claude Code's hooks has not been seen live.

## What it exposed

Kiro's new checkpoint was flagged for review as soon as it was saved, because it linked to Claude Code's checkpoint, whose file had since changed. That was a false warning. It is fixed, fixtures/handover.ts repeats the sequence, and the original records now show the new checkpoint as active.

## Version 0.2.0

The recovery was repeated on 29 December 2026 with the packed 0.2.0 build, Claude Code 2.1.358 and the Kiro app 1.7.76, in a new project from `fixtures/practice.ts`. Setup used the interactive `hikitsugi init`.

Claude Code stopped with nothing saved. Status said Incomplete and listed the objective, queue.js and the failing test. Kiro was given the same single line. It added the delay, used it in the retry loop, ran the tests and saved a checkpoint. Status then said Ready with nothing left to check, and “Passed after failure · exit 0”. All three tests passed when run separately afterwards.

## Version 0.3.0, on video

The recovery was recorded on 29 December 2026 with 0.3.0 installed from npm, Claude Code 2.1.358 and the Kiro app 1.7.76, in another new project from `fixtures/practice.ts`.

Claude Code was told to fix one of the two failing tests, stop and save nothing. Status said Incomplete, with no records. Kiro was given the same single line. It kept the retry code, added the delay, used it in the retry loop, ran the tests and saved a checkpoint. Status then said Ready, and “Passed after failure · exit 0”. All three tests passed when run separately afterwards.

[The video](https://www.youtube.com/watch?v=O85dPsilcmY) shows this run with some parts cut or sped up. Its opening dashboard, labelled as recreated, was made afterwards with example data. The finished dashboard is from the run itself.

These were five runs of one small task. They do not measure how often a handover succeeds.
