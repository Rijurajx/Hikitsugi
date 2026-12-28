You need Git and Node 24.15.0 or later.

```sh
npm install --global hikitsugi
hikitsugi --help
```

Inside your Git project, preview setup and choose your agents. Name the ones you use, such as `claude,cursor`, and add `+` for shared handover instructions.

```sh
hikitsugi init --dry-run
hikitsugi init
hikitsugi status
hikitsugi open
```

Restart your clients in the same checkout. Edit and save a source file. Refresh the dashboard to see the automatic checkpoint. Ask your second agent to “Use Hikitsugi to continue where we left off.”

To run unreleased changes, build from a checkout of the repository with pnpm 11.25.0.

```sh
pnpm install --frozen-lockfile
pnpm build
npm install --global "$(npm pack ./packages/cli)"
```
