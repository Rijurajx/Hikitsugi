import pkg from "../../packages/cli/package.json" with { type: "json" };
export const project = {
  version: pkg.version,
  package: pkg.name,
  release: "On npm",
  repository: "https://github.com/Rijurajx/hikitsugi",
  video: "https://www.youtube.com/watch?v=O85dPsilcmY",
  story:
    "https://medium.com/@iphonerijuraj/i-stopped-claude-code-halfway-through-a-task-kiro-finished-it-from-one-line-71818f9e9d87",
  domain: process.env.PUBLIC_DOMAIN,
  clients:
    "Works with any agent that can run a local MCP server. Full live handovers have been verified from Claude Code 2.1.358 to the Kiro app 1.7.76, and from Kiro CLI 3.14.0 (v2 engine) to Codex CLI 0.180.0-alpha.5.1. Hooks have run live in all four. Other setups are covered by automated tests and still need a live run.",
};
