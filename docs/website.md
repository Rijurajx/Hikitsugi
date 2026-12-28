# Static site

Run pnpm dev for a local build and preview. Restart after edits. pnpm web generates apps/web/dist. pnpm preview serves that output. Update commands in packages/cli/commands.ts, metadata in apps/web/project.ts, release notes in CHANGELOG.md and public guides in docs. Regenerate measurements with pnpm demo and review the diff. Keep the generator's explicit content list small. The handoff and dashboard are private.

For Vercel, use the repository root and Node 24.x. The root [vercel.json](../vercel.json) runs `pnpm web` and serves `apps/web/dist`. Set `PUBLIC_DOMAIN` only in production to the site's HTTPS origin. Check the homepage and /demo/ on the deployment preview.

For Cloudflare Pages use the repository root, Node 24.15.0 and pnpm 11.25.0. Set build command `pnpm install --frozen-lockfile && pnpm web` and output folder `apps/web/dist`. Leave PUBLIC_DOMAIN unset on previews. Inspect all routes and replay on a preview deployment. Set PUBLIC_DOMAIN to the verified HTTPS origin only for production. To recover, select a previous successful production deployment in Pages and use Rollback to this deployment. See [Pages build settings](https://developers.cloudflare.com/pages/configuration/build-configuration/) and [rollback guide](https://developers.cloudflare.com/pages/configuration/rollbacks/).
