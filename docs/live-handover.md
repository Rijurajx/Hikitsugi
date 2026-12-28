# Live Kiro to Codex handover

This run took place while the project was called Continuum. Names and commands below use the current name.

Verified on 28 December 2026 in one synthetic macOS arm64 checkout on Node 24.15.0. Clients were Kiro CLI 3.14.0 (v2 engine) and Codex CLI 0.180.0-alpha.5.1 (gpt-6.3-astra). Hikitsugi used @iqidis/blackboard-mcp 0.2.4. This run used authenticated model sessions. The separate pnpm demo is deterministic and offline after installation.

## Observed results

The fixture runner ran node worker.cjs and observed exit 1 with Worker disabled. Kiro received that result and used two record_memory calls followed by save_checkpoint. After Kiro exited, a separate Blackboard client read bb_get_state and checked the IDs, dependency links and evidence key. The SQLite index was moved out of the checkout before Codex started.

| Record         | ID returned by both clients | Initial Codex | After worker enabled |
| -------------- | --------------------------- | ------------- | -------------------- |
| Failure        | `15d8682d66a1a5130b94`      | active        | suspect              |
| Queue decision | `2131eaa21d2ba3d4bb9f`      | active        | suspect              |
| Checkpoint     | `07b3db4b967e30270195`      | active        | suspect              |

The first Codex receiver used one get_handover call and recovered “Deliver background jobs”, the failed worker test, the queue decision and “Test queue retries” with zero warnings. Changing only port from 80 to 81 produced zero warnings in hikitsugi status. Changing worker to true yielded three warnings. A second ephemeral Codex receiver independently identified the changed key and both dependency paths in one call. The runner retested worker.cjs and observed exit 0. Retrying jobs remains a separate decision. No automatic review was applied.

One of one handover scenarios met the criteria of exact ID recovery, correct next step, no unrelated warning and three relevant warnings. Neither receiving agent repeated the failed test. End-to-end resume time was not instrumented. The deterministic retrieval measurements are separate. This verifies the CLI versions above. IDE sessions and other client versions remain untested.

## Reproduce with disposable profiles

Build the CLI and set CLI to its absolute dist/main.js path. Use an empty disposable Git checkout with no hooks or other integrations. Use a new temporary home and XDG directories for Kiro, sign in there and sign out before removing it. For Codex we used the existing login with --ephemeral, --ignore-user-config and inline settings. No persistent MCP registration was needed. Live calls can consume credits.

```sh
git init -b main
echo '{"worker":false,"port":80}' > config.json
echo "require('node:assert')(require('./config.json').worker, 'Worker disabled')" > worker.cjs
git add config.json worker.cjs
git -c user.name=Fixture -c user.email=demo@example.org commit -m 'Synthetic worker'
node "$CLI" init --kiro
node worker.cjs
```

After observing the expected failure, run the following with the signed-in disposable Kiro CLI. The first attempt with the default engine and individual tool permissions denied the calls but exited successfully. Check the tool results and stored records. The v2 engine and scoped server trust worked.

```sh
kiro-cli chat --no-interactive --require-mcp-startup --agent-engine v2 --trust-tools=@hikitsugi 'Use only the hikitsugi MCP tools, no shell or other tools. We ran node worker.cjs and it failed Worker disabled with worker false. First record_memory kind failure summary Worker test failed while disabled, evidence [{"path":"config.json","key":"worker"}], idempotency_key live-fail. Next record_memory kind decision summary Use a queue for background jobs, links containing the returned failure ID, idempotency_key live-queue. Then save_checkpoint task Deliver background jobs, progress Queue chosen after worker failed, next_step Test queue retries, links containing the decision ID, idempotency_key live-checkpoint. Report IDs.'
```

With all writers stopped, move index.sqlite and any sidecars outside this disposable checkout. Keep the .blackboard directory. Never discard a working project's SQLite reviews. The SDK gate in fixtures/demo/run.ts shows independent bb_list and bb_get_state validation.

Codex exec initially canceled the read because interactive approval was unavailable. Restrict the server to get_handover and approve that one tool for this invocation. Substitute absolute paths for the command, CLI and checkout as in the setup preview.

```sh
codex exec --ignore-user-config --ephemeral --sandbox read-only \
  -c 'mcp_servers.hikitsugi.command="/absolute/path/to/node"' \
  -c 'mcp_servers.hikitsugi.args=["/absolute/path/to/dist/main.js","mcp","--root","/absolute/path/to/checkout"]' \
  -c 'mcp_servers.hikitsugi.enabled_tools=["get_handover"]' \
  -c 'mcp_servers.hikitsugi.tools.get_handover.approval_mode="approve"' \
  'Continue where we left off. Use only hikitsugi get_handover once, no shell or file inspection. Report goal, failure, decision, next step, record IDs and state, evidence and count of warnings. Do not implement changes.'
```

Edit port to 81 and check node "$CLI" status. Enable worker and repeat the same Codex command in a fresh process. Run node worker.cjs again and compare the results above.
