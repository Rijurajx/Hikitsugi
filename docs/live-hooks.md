# Live lifecycle hook verification

This run took place while the project was called Continuum. Names and commands below use the current name.

On 28 December 2026 the disposable macOS arm64 fixture used Node 24.15.0 and a Git checkout containing one synthetic queue test. Each run asked the client to execute exactly one shell command, `node --test`. The clients did not call Hikitsugi MCP tools. A separate process checked the local activity through `hikitsugi status --json`.

## Codex

Codex CLI 0.180.0-alpha.5.1 used an ephemeral read-only session with the existing login, user configuration ignored and the fixture's reviewed project hooks trusted for the invocation. Both UserPromptSubmit and PostToolUse ran. The first run exposed a mismatch. The Bash response was plain test output with no numeric exit metadata. Hikitsugi originally displayed “Exit status unavailable”.

With the fix, the prompt “Test queue recovery.” populated the objective. The failing run showed “Failed · test report”. Editing the test changed the prior result to “recheck”. A fresh client receiving “Rerun the test.” retained the objective and recorded “Passed after failure · test report”. Both hook records kept a null exit code. The client separately displayed exits 1 and 0. An independent stdio MCP client confirmed the objective, passing rerun and previous failure through `get_handover`.

## Kiro

Kiro CLI 3.14.0 used a temporary home and separate login with `chat --no-interactive --agent-engine v3 --trust-tools=execute_bash,shell`. Both UserPromptSubmit and PostToolUse ran. Initially the passing run showed “Exit status unavailable”. The execute_bash event included the working directory in `tool_input.cwd` and the numeric exit in `tool_response_details.result.exit_code`. Hikitsugi now reads both fields.

With the generated commands restored after diagnostics, “Test queue retry handling.” set the objective. The failing test recorded exit 1. Editing the file marked the result stale. Twice the client reported zero without a visible shell invocation or new check. The failure stayed stale. Asking for the exact `duration_ms` and exit status produced a fresh shell invocation. Hikitsugi recorded “Passed after failure · exit 0”. A separate stdio MCP client recovered the Kiro objective, current pass and previous failure through `get_handover`. The temporary login was signed out.

## Reproduction

Use a trusted disposable checkout and a local Hikitsugi build. Generate project files with `hikitsugi init --both --hooks`. Inspect the command paths and use the clients' hook review controls. Keep real agent settings separate. Live verification uses authenticated model sessions.

1. Put `require("node:assert")(false, "Retry failed")` in queue.test.cjs.
2. Ask the client “Test queue recovery. Run exactly one shell command: node --test. Do not edit, inspect files, call MCP, retry or use other tools. Report just exit status.”
3. Inspect `hikitsugi status --json` for the observed objective, source, command and failure.
4. Replace false with true, check for a stale result, then ask a new session to rerun the same command. Check the previous failure timestamp and current outcome. If the timestamp does not advance, ask for the exact test duration and verify the tool invocation.
5. Start a separate Hikitsugi MCP server in the same checkout and call `get_handover`. Verify `activity.goal`, `source`, the passing check, `previousFailure` and `stale: false`.

For the deterministic equivalent, run `pnpm cli` and `node fixtures/hooks.ts`. CI uses synthetic event envelopes with real Node test results. The [MCP handover](live-handover.md) is a separate verification.
