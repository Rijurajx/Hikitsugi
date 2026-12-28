# Two-minute demonstration

- 0–25 seconds. Run pnpm demo from the installed workspace. Show the failed worker test in the website example. Worker support is disabled, so Agent A chooses a queue.
- 25–55 seconds. Switch agents in the replay. Identify the checkpoint, JSON setting, queue choice and retry test. The terminal test independently reads the official board before closing the first session. The second client starts with an empty SQLite index.
- 55–85 seconds. Explain that changing the unrelated port produced zero warnings. Enable worker support. Follow the worker failure through the queue decision to the checkpoint. JSON logging stays active.
- 85–110 seconds. Show the recorded passing test. Invalidate the old failure. Ask whether the worker guarantees retries. Keep the queue decision under review.
- 110–120 seconds. Show measured retrieval results and explain that clients are deterministic SDK sessions. The public page never talks to a local server.

## Submission

Continuum gives developers switching agents a local, evidence-aware handover. Stateful Swarms Blackboard carries the checkpoint between sessions. Continuum checks the exact configuration a decision relied on and traces a change to the advice worth revisiting. The offline fixture demonstrates recovery, retesting and explicit human review.
