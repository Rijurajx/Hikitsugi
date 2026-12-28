# Continuum

Switch coding agents in the same checkout. Recover the last checkpoint and see which advice needs a retest.

Built on [Stateful Swarms](https://github.com/dl1683/irys-stateful-swarms/tree/master/packages/blackboard-mcp) using its MIT-licensed local @iqidis/blackboard-mcp 0.2.4. Independent project. No model account required.

The [live Kiro CLI to Codex CLI test](docs/live-handover.md) recovered three linked records with an empty SQLite index. Enabling the worker flagged all three for review. The live test requires authenticated clients.

## Try the two-session demo

From the source checkout with Node 24.15.0 and pnpm 11.25.0 installed, run

```sh
pnpm install --frozen-lockfile
pnpm demo
pnpm dev
```

Open the printed website URL and choose Demo. The test starts separate MCP clients, checks upstream storage independently, discards the SQLite index, restores from Blackboard and verifies review after restart. See [demo script](docs/demo.md) and [raw results](fixtures/demo/results.json).

## Use a checkout build

```sh
pnpm build
npm pack ./packages/cli
npm install --global ./continuum-checkout-0.1.0.tgz
continuum init --manual
continuum open --no-browser
```

Run the final two commands in your target Git project. Keep the printed session link private. Stop with Ctrl+C. For the public site alone use `pnpm web` and `pnpm preview`.

Read [setup and tool examples](docs/guide.md), [privacy](docs/privacy.md), [architecture](docs/ARCHITECTURE.md), [contributing](CONTRIBUTING.md), [benchmarks](docs/benchmarks.md), [site maintenance](docs/website.md) and [release checks](docs/release.md). Unreleased. [MIT license](LICENSE).
