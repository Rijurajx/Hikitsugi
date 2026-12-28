Use Node 24.15.0 and pnpm 11.25.0 at the root of the source checkout. Hikitsugi is not on npm yet, so install it from this checkout.

```sh
pnpm install --frozen-lockfile
pnpm build
npm pack ./packages/cli
npm install --global ./hikitsugi-0.1.0.tgz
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
