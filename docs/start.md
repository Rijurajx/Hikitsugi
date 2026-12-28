Use Node 24.15.0 and pnpm 11.25.0 at the root of the source checkout. Both npm names are occupied. Install from this checkout.

```sh
pnpm install --frozen-lockfile
pnpm build
npm pack ./packages/cli
npm install --global ./continuum-checkout-0.1.0.tgz
continuum --help
```

Inside your Git project, preview setup and start with manual integration.

```sh
continuum init --dry-run
continuum init --manual
continuum status
continuum open
```
