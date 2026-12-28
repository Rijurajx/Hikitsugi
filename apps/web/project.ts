import pkg from "../../packages/cli/package.json" with { type: "json" };
export const project = {
  version: pkg.version,
  package: pkg.name,
  release: "Unreleased",
  repository: "https://github.com/Rijurajx/continuum",
  domain: process.env.PUBLIC_DOMAIN,
  clients:
    "Verified with Kiro CLI 3.14.0 (v2 engine) and Codex CLI 0.180.0-alpha.5.1. Three records recovered after index removal. IDE clients remain untested.",
};
