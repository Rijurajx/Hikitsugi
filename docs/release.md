# Release checklist

- Preserve the repository’s MIT license. Confirm the security contact and domain. Version 0.1.0 was published from the rijuraj account on 28 December 2026. Later versions are listed in CHANGELOG.md.
- Run pnpm install --frozen-lockfile, pnpm check, pnpm test, pnpm build, node fixtures/bench/run.ts and node fixtures/pack.ts from a clean checkout. Inspect tar contents and verify the CLI outside the monorepo.
- Require independent upstream recovery with no SQLite index and a changed evidence warning. Review raw benchmark samples and check public files for private data.
- Repeat [the verified CLI workflow](live-handover.md) for client upgrades and test IDE integrations separately. Check Linux and Windows separately. Verify rollback on a preview.
- Publish with `npm publish ./packages/cli` from the root. It rebuilds dist first. A published version cannot be reused, so raise the version first. npm can take several minutes to make it available. Then install it from the registry in a clean prefix and connect a client.
- Tag the exact commit npm recorded, which `npm view hikitsugi@VERSION gitHead` prints. Push the tag and use the CHANGELOG entry as the GitHub release text.
- To roll back, run `npm dist-tag add hikitsugi@PREVIOUS latest` and `npm deprecate hikitsugi@VERSION "Use PREVIOUS"`, then promote the previous deployment in Vercel. Do not unpublish.
- Update CHANGELOG.md, package metadata and setup snippets. Obtain separate approval for publication or deployment.
