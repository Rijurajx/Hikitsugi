# Architecture

Node 24.15.0 supplies [SQLite](https://nodejs.org/docs/latest-v24.x/api/sqlite.html) and native TypeScript stripping for fixture and build scripts. esbuild bundles the CLI and core. Vite packages React locally. Marked renders reviewed Markdown only. Playwright drives verification. The official [MCP SDK](https://github.com/modelcontextprotocol/typescript-sdk) handles stdio. Zod validates arguments.

## Consistency

Hash the symbolic ref or detached commit under a private checkout directory. The CLI serializes requests within the process. SQLite WAL, foreign keys and BEGIN IMMEDIATE with five seconds of contention tolerance serialize cooperating processes. Version 3 retains the version 2 autosave row per branch alongside existing records and reviews. MCP and dashboard processes check the checkout on startup, every five seconds and on normal close. Handover and status reads also refresh it. The branch write lock serializes observations. Identical baselines preserve the timestamp. Read the diff against the previous commit when HEAD moves. The rolling observation survives process loss and can be regenerated from the current checkout after index loss. Historical file contents cannot be restored from fingerprints. Cache records from an independent upstream process per operation to avoid stale server caches. Read bb_list, create once with bb_create and read bb_get_state. Append JSON observations with bb_add_entries and verify by readback. Stable IDs derive from caller keys. A retry after an upstream write can rebuild the index. Storage fails closed if upstream is unavailable. Limit 500 entries per branch.

Blackboard is authoritative for reports. SQLite holds evidence copies, local review events and an FTS5 index rebuilt on search with a substring fallback. Loss of SQLite loses reviews, including hidden records and confirmations. Hiding is local. Full erasure requires confirmed uninstall. Back up both together.

## Local event capture

The optional hook adapters parse up to 512 KiB of event JSON on stdin and emit no instructions. They never execute event commands. Recognized observations enter a branch-local SQLite activity table under the existing write lock. Client event IDs provide deduplication when supplied. Keep 60 events and summarize up to eight checks since the most recent recognized goal. Correlate attempts by command and working directory hash. A numeric exit code takes priority. Kiro CLI V3 supplies `tool_response_details.result.exit_code` and `tool_input.cwd`. For a text-only Node test response, a single complete reporter summary can supply a separate outcome. Ordinary command output cannot establish an exit code. A later autosave timestamp flags the previous outcome for rechecking. No model calls are made.

## Applicability

Under the branch lock, flush a validated record to a temporary file and rename it to pending.json before calling bb_add_entries. On restart, check the board by ID, publish only missing records and clear the pending file after readback. An interruption before the rename leaves the previous checkpoint as the recovery point. The fixture kills disposable processes at both write boundaries and between saves.

Each checkpoint captures a bounded baseline relative to its commit. On resume compare fingerprints of working changes against that same commit, including eligible untracked files. A missing commit or truncated comparison requires manual inspection. Recovery observations are separate from evidence warnings. A changed file alone cannot establish progress.

Links go from advice to prerequisites. A breadth-first walk checks each reachable ID once, limiting paths to 16 records. Missing, changed, conflicting or inactive prerequisites require review. conflicts_with is explicit. No inference over prose. Recompute fingerprints from checked-out bytes, including staged content present on disk. A staged version subsequently replaced in the working tree is not evaluated separately. Whole-file hashes are deliberately conservative. Confirmation refreshes a baseline, while independent dependent claims still require their prerequisites.

Scope precedes ranking. Task match, file overlap, active state and evidence presence increase priority. Newer board entries win ties. Budget counts serialized characters divided by four approximately. Critical warnings and IDs are retained even over budget. The dashboard uses a loopback bearer capability and React text rendering. Static generation reads only listed public inputs.
