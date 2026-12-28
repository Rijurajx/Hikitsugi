# Hikitsugi maintainers

Use Node from .node-version and the root packageManager pin. Install with pnpm install --frozen-lockfile. Keep one lockfile.

- packages/core owns Git, fingerprints, relationships, ranking and SQLite. Keep it offline.
- packages/cli owns stdio, Blackboard, setup, export and loopback delivery. stdout belongs to MCP during sessions.
- apps/dashboard is private. apps/web can consume only reviewed public content and synthetic fixture results.
- Run pnpm check, pnpm test and node fixtures/pack.ts. Keep real Blackboard recovery in CI. Use disposable Git repos, temporary home directories and synthetic evidence.
- Update affected docs and public examples in the same change as product behavior. Never publish, deploy, change real agent settings or record personal data during tests.
