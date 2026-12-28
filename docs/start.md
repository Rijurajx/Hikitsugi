Use Node 24.15.0 and pnpm 11.25.0 at the root of the source checkout. Both npm names are occupied. Install from this checkout.

```sh
pnpm install --frozen-lockfile
pnpm build
npm pack ./packages/cli
npm install --global ./continuum-checkout-0.1.0.tgz
continuum --help
```

Inside your Git project, preview setup and choose your agents. Enter `both+` to set up Kiro and Codex with shared handover instructions.

```sh
continuum init --dry-run
continuum init
continuum status
continuum open
```

Restart your clients in the same checkout. Edit and save a source file. Refresh the dashboard to see the automatic checkpoint. Ask your second agent to “Use Continuum to continue where we left off.”
