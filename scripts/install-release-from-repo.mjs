#!/usr/bin/env node
import { canonicalJson } from "../skills/design-install-release/scripts/release-format.mjs";
import { main } from "../skills/design-install-release/scripts/install-release.mjs";

const args = process.argv.slice(2).flatMap((arg) => {
  const legacyHost = /^--(cursor|codex|opencode)-only$/.exec(arg);
  return legacyHost ? ["--host", legacyHost[1]] : [arg];
});

main(args).catch((error) => {
  process.stderr.write(canonicalJson(error.result ?? { status: "failed", error: error.message }));
  process.exitCode = 1;
});
