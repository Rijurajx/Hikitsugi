# Handoff

The workspace started empty. Git main has no upstream. Node 24.15.0, pnpm 11.25.0 and macOS arm64 were used locally.

## Verified

Run pnpm install --frozen-lockfile, pnpm check, pnpm test, pnpm build and node fixtures/pack.ts. All passed locally. The final tarball installed into an isolated prefix. The EEXIST exercise deliberately checks overwrite refusal.

pnpm demo independently read a checkpoint via @iqidis/blackboard-mcp 0.2.4, closed both connections and recovered all four entries through a fresh stdio session after discarding SQLite. Port changes raised zero warnings. Worker changes raised three. Logging stayed active. The passing worker test and invalidation persisted across restart. The demo also checks duplicate writes, missing evidence, branch isolation, cycles, simultaneous writers, explicit conflicts and restoring a local backup.

The [recorded sample](../fixtures/demo/results.json) includes retrieval time, size and stale advice detection. Regenerate with pnpm demo then pnpm web. The fixture also exercises forced termination before and after Blackboard publication and after unreported edits.

Use pnpm dev for the public preview. For the dashboard, run node packages/cli/dist/main.js init --manual then node packages/cli/dist/main.js open --no-browser inside this checkout. Chrome checks covered 375, 768 and 1440 pixels, light and dark, reduced motion, keyboard replay, local review and denied API requests.

The automatic checkpoint fixture verifies two idle MCP clients, a direct SQLite read before any save or handover call, forced termination, restart and commit detection. The rolling observation lives in SQLite. Deleting the index loses its timestamp and previous file state.

Run `node fixtures/clients.ts` after building to share one task through every generated client file. Run `node fixtures/hooks.ts` to exercise generated command adapters, a failing then passing Node test, stale checks, sensitive input filtering and uninstall. [Live hook delivery](live-hooks.md) was verified separately in disposable checkouts with Codex and Kiro V3. Confirm a shell tool actually ran before relying on a reported result.

## Remaining

Project setup covers the clients listed in packages/cli/integrations.ts. Add a client there with its file and format, then extend fixtures/clients.ts to read it back. The [live app handover](live-apps.md) passed from Claude Code 2.1.358 to the Kiro app 1.7.43. The Cursor, Gemini CLI, Copilot, OpenCode, Roo Code and Zed files still need a live check, as does a passing run through Claude Code hooks. Codex MCP configuration lookup selected the correct root in two isolated trusted projects. The live test above used inline Codex settings. Codex in an IDE is untested.

The [live CLI handover](live-handover.md) passed with Kiro CLI 3.14.0 v2 and Codex CLI 0.180.0-alpha.5.1. Three linked records recovered with an empty index. The changed flag triggered three warnings. Other platforms, remote IRYS services, registry publication and deployment remain unverified. Preserve the existing MIT license.

Keep local review history backed up alongside Blackboard. Index recovery restores original reports only. Per-record hiding is local. Checkouts have independent branches, with no automatic branch merging. Key evidence uses a top-level JSON key or a JSON Pointer. Confirming a reviewed record does not override suspect prerequisites.
