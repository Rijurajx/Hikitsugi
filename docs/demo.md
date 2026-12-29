# Three-minute video script

The [published video](https://www.youtube.com/watch?v=O85dPsilcmY) uses a later, shorter script. Keep this one for a live demo or a new recording.

Total 2:45, leaving 15 seconds spare under a three-minute limit. Read the **Say** lines aloud. They come to about 270 words, which leaves room to pause while things happen on screen.

## Before recording

- Create a fresh project with `node fixtures/practice.ts ~/hikitsugi-video`, then run the two commands it prints. Two tests should fail. Use a new folder for each take.
- Check that `hikitsugi status` says “No active task” before you start.
- Close every other window and turn on Do Not Disturb. Hide account names, email addresses and other projects.
- `hikitsugi open` prints a link with a private key. Keep that terminal out of the recording, and run it again if the page expires after 30 minutes.
- Use large text in both apps and the terminal. Record at 1080p or higher.
- Record each scene separately. You can cut out waiting, but show “sped up” on screen when you do. Never cut out something that went wrong and present it as one clean run.

## 0:00 to 0:20 · The problem

**Show** Claude Code with a half-finished task.

**Say** “You're halfway through a task and your coding agent hits its usage limit. So you open another one, and it knows nothing. You explain everything again. It repeats what already failed. In one 2026 survey, most engineers used two to four AI tools at once, so this keeps happening.”

## 0:20 to 0:35 · The idea

**Show** the website, then the install command.

**Say** “This is Hikitsugi, Japanese for handing work over. It's open source, it runs on your machine, and it lets one coding agent pick up where another stopped.”

## 0:35 to 1:15 · Claude Code stops halfway

**Show** Claude Code in the test project. Paste this prompt.

```text
Implement queue retries and the delay between them. First run exactly `node --test` to see what fails. Then fix only the maxAttempts test in queue.js and run exactly `node --test` again. Stop there and wait for my review. Do not save or record anything in Hikitsugi yet.
```

Speed up the wait. When it stops, close the session, then run `hikitsugi status` in the terminal. Zoom in on these lines and hold for four seconds.

```text
Handover: Incomplete

Goal             Implement queue retries and the delay between them
Last checkpoint  None
Check            node --test · Failed · exit 1
```

Then cut to the dashboard from `hikitsugi open`, with one petal filled.

**Say** “Claude Code is adding retries to a job queue. Two tests fail. It fixes one, and I stop it there. I told it to save no notes, because a real crash wouldn't leave any. Hikitsugi calls this incomplete, with one petal out of five. But it already has the goal, the changed file and the failing test.”

## 1:15 to 2:05 · Kiro finishes

**Show** Kiro opening the same folder in a new chat. Paste this line, and keep it on screen for a moment.

```text
Use Hikitsugi to continue where we left off.
```

Pause on Kiro's first reply. Speed up the rest until the tests pass. Then run `hikitsugi status` again, with the same zoom as before, so the two screens are easy to compare.

```text
Handover: Ready

Check            node --test · Passed after failure · exit 0
```

Cut to the dashboard again and press Refresh. Hold on the full blossom and the timeline.

**Say** “Now I open Kiro, a different app from a different company. I give it one line. I don't mention retries, or the failing test. It reads the handover, finds the unfinished delay, keeps Claude's work and finishes the job. Incomplete is now Ready, and the blossom is full. The timeline shows the test failing, then passing in Kiro.”

Describe only what your recording shows. If Kiro does something different, change the words.

## 2:05 to 2:30 · Old advice gets flagged

**Show** “Know what to check first” on the website, zoomed in on “worker in config.json changed from false to true”. Then show the bars at the top of the Benchmarks page.

**Say** “It also catches advice that stops being true. Here one setting changed, so Hikitsugi flags the decisions that relied on it, and says what to do. In our own benchmark it caught 20 of 22 outdated notes, with three false alarms. A plain Git diff caught twelve, with eighteen.”

## 2:30 to 2:45 · Close

**Show** the agent list on the website, then the install command and links.

**Say** “It sets up nine coding agents and works with any MCP client. It's built on Blackboard from Stateful Swarms, and needs no account. Try it on your next task, and tell me where it breaks.”

## If a live agent misbehaves

- **It asks for permission.** Read it, choose Allow, and cut the wait.
- **It asks which task to resume, or stops early.** Reset and record again. Keep the failed take, because it is useful feedback.
- **It finishes but saves no checkpoint.** Status stays Incomplete, so leave out the line about Ready. The tests passing is still the result.
- **The blossom is not full.** Say how many petals it has and what is missing.
- **Status says Ready with warnings.** Read the list on screen and say what it found. Do not call it Ready.
- **An account runs out of credits.** Run `pnpm demo` and use the website example. Say that it is a recorded example with test clients, not live agents.

## Questions to expect

**Doesn't Blackboard already do this?** Blackboard stores what an agent chooses to record. Hikitsugi uses it for storage, and adds automatic capture of files, goals and test results, plus warnings when the code behind a decision changes.

**What about tools that copy the conversation across?** They carry over everything that was said. Hikitsugi carries over the state of the work, and keeps checking it against the code. If you want the full conversation, use one of those.

**Does it work with Cursor?** Setup is built in and covered by automated tests. It has not been run in the real app yet. Claude Code, Kiro and Codex CLI have.

**How reliable is it?** Three live recoveries out of three finished the task with nothing saved. In the first, Kiro left no record of its own work, and version 0.1.1 fixes the instructions behind that. It is one small task, so it is not a success rate. The stale-advice warnings have their own [benchmark](benchmarks.md), including the cases they get wrong.

**Who is it for?** Developers who already pay for or switch between two or more coding agents.
