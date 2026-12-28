import pkg from "../../packages/cli/package.json" with { type: "json" };
export const project = {
  version: pkg.version,
  package: pkg.name,
  release: "Unreleased",
  repository: "https://github.com/Rijurajx/hikitsugi",
  domain: process.env.PUBLIC_DOMAIN,
  clients:
    "Works with any agent that can run a local MCP server. A full live handover has been verified with Kiro CLI 3.14.0 (v2 engine) and Codex CLI 0.180.0-alpha.5.1. Live hooks have been verified with Kiro CLI 3.14.0 (v3 engine) and the same Codex CLI. Claude Code 2.1.358 has been checked for a live connection. Other setups are covered by automated tests and still need a live run.",
};
