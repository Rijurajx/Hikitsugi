#!/usr/bin/env node
// Runs before the main bundle, which cannot load without node:sqlite.
const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 24 || (major === 24 && minor < 15)) {
  console.error(
    "Hikitsugi needs Node 24.15 or later, for its built-in SQLite. You have " +
      process.version +
      ". Install a newer version from https://nodejs.org and try again.",
  );
  process.exit(1);
}
const main = "./main.js";
await import(main);
export {};
