import pkg from "../../packages/cli/package.json" with { type: "json" };
export const project = {
  version: pkg.version,
  package: pkg.name,
  release: "Unreleased",
  repository: "https://github.com/Rijurajx/continuum",
  domain: process.env.PUBLIC_DOMAIN,
  clients:
    "MCP handover verified with Kiro CLI 3.14.0 (v2 engine) and Codex CLI 0.180.0-alpha.5.1. Live prompt and shell hooks verified with Kiro CLI 3.14.0 (v3 engine) and the same Codex CLI. IDE clients remain untested.",
};
