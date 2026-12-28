# Release checklist

- Preserve the repository’s MIT license. Confirm the security contact and domain. The name hikitsugi was free on npm on 28 December 2026. Check it again before publishing.
- Run pnpm install --frozen-lockfile, pnpm check, pnpm test, pnpm build and node fixtures/pack.ts from a clean checkout. Inspect tar contents and verify the CLI outside the monorepo.
- Require independent upstream recovery with no SQLite index and a changed evidence warning. Review raw benchmark samples and check public files for private data.
- Repeat [the verified CLI workflow](live-handover.md) for client upgrades and test IDE integrations separately. Check Linux and Windows separately. Verify rollback on a preview.
- Publish with `npm publish ./packages/cli` from the root. It rebuilds dist first. A published version cannot be reused. Afterwards replace the source install in docs/start.md, docs/agents.md, README.md and apps/web/build.ts with `npm install --global hikitsugi`, and update the release label in apps/web/project.ts.
- Update CHANGELOG.md, package metadata and setup snippets. Obtain separate approval for publication or deployment.
