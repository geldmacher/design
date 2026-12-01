import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { HOST_IDS } from "../src/host.mjs";
import { HOSTS } from "../scripts/local-plugin-deploy.mjs";
import {
  DESKTOP_CLI_COMMAND,
  DESKTOP_PRODUCT_LABEL,
  desktopEditorMissingMessage,
  desktopReloadInstruction,
  desktopTrustNextAction,
  findMacOSDesktopApp,
  macosDesktopAppCandidates,
  requireDesktopEditor,
} from "../scripts/lib/desktop-host.mjs";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const home = "/Users/dev";
const bundles = [
  "/Applications/Grok Build.app",
  "/Applications/Cursor.app",
  "/Users/dev/Applications/Grok Build.app",
  "/Users/dev/Applications/Cursor.app",
];

test("desktop detection keeps the cursor host and does not add a grok target", () => {
  assert.equal(DESKTOP_PRODUCT_LABEL, "Grok Build (formerly Cursor)");
  assert.equal(DESKTOP_CLI_COMMAND, "cursor");
  assert.deepEqual(HOST_IDS, ["agent-plugin", "cursor", "codex", "opencode"]);
  assert.equal(HOSTS.includes("grok"), false);
  assert.deepEqual(macosDesktopAppCandidates(home), bundles);
  assert.equal(desktopReloadInstruction(), "reload Grok Build (formerly Cursor)");
  assert.equal(desktopTrustNextAction(), "Reload Grok Build (formerly Cursor) and review changed hook trust.");
});

test("each macOS bundle is sufficient, in fresh-install then updated-install order", () => {
  for (const bundle of bundles) {
    const found = findMacOSDesktopApp({ platform: "darwin", home, exists: (candidate) => candidate === bundle });
    assert.equal(found, bundle);
    const probed = [];
    const result = requireDesktopEditor({
      platform: "darwin", home, exists: (candidate) => candidate === bundle,
      execute: (command) => { probed.push(command); throw new Error("CLI should not run"); },
    });
    assert.deepEqual(result, { kind: "app", path: bundle });
    assert.deepEqual(probed, []);
  }
  const preferred = findMacOSDesktopApp({ platform: "darwin", home, exists: () => true });
  assert.equal(preferred, "/Applications/Grok Build.app");
  assert.equal(findMacOSDesktopApp({ platform: "linux", home, exists: () => true }), null);
});

test("the cursor command is the only non-app fallback", () => {
  const calls = [];
  const result = requireDesktopEditor({
    platform: "linux", home: "/home/dev", exists: () => { throw new Error("app lookup is macOS-only"); },
    execute: (command, args) => { calls.push([command, args]); return "cursor 1.0.0"; },
  });
  assert.deepEqual(result, { kind: "cli", command: "cursor" });
  assert.deepEqual(calls, [["cursor", ["--version"]]]);

  assert.throws(() => requireDesktopEditor({
    platform: "darwin", home, exists: () => false,
    execute: () => { throw new Error("cursor --version failed (127): not found"); },
  }), (error) => {
    assert.equal(error.message, `${desktopEditorMissingMessage(home)}\ncursor --version failed (127): not found`);
    assert.match(error.message, /grok terminal UI/);
    return true;
  });
});

test("user-facing install guidance matches the detected bundles and reload hint", () => {
  const guide = readFileSync(join(root, "docs/installation.md"), "utf8");
  const readme = readFileSync(join(root, "README.md"), "utf8");
  for (const bundle of bundles) assert.ok(guide.includes(bundle.replace(home, "~")), bundle);
  assert.match(guide, /cursor --version/);
  assert.match(guide, /`grok` terminal UI/);
  assert.match(guide, /~\/\.cursor\/plugins\/local\//);
  assert.match(guide, /\$\{CURSOR_PLUGIN_ROOT\}/);
  assert.match(guide, /preToolUse/);
  assert.doesNotMatch(guide, /~\/\.grok\/plugins/);
  assert.match(readme, /Grok Build \(formerly Cursor\)/);
  assert.match(readme, /~\/\.cursor\/plugins\/local\//);

  const manifest = JSON.parse(readFileSync(join(root, ".cursor-plugin/plugin.json"), "utf8"));
  assert.ok(manifest.keywords.includes("grok-build"));
  assert.ok(manifest.keywords.includes("cursor"));
  const marketplace = JSON.parse(readFileSync(join(root, ".cursor-plugin/marketplace.json"), "utf8"));
  assert.match(marketplace.metadata.description, /Grok Build \(formerly Cursor\)/);
  const hooks = readFileSync(join(root, "hooks/cursor-hooks.json"), "utf8");
  assert.match(hooks, /\$\{CURSOR_PLUGIN_ROOT\}/);
  assert.match(hooks, /preToolUse/);

  const installSkill = readFileSync(join(root, ".agents/skills/install-new-release-from-repo/SKILL.md"), "utf8");
  const deploySkill = readFileSync(join(root, ".agents/skills/deploy-local-plugin/SKILL.md"), "utf8");
  assert.ok(installSkill.includes(desktopTrustNextAction()));
  assert.ok(deploySkill.includes(desktopReloadInstruction()));
  assert.match(readFileSync(join(root, "scripts/local-plugin-deploy.mjs"), "utf8"), /\.cursor", "plugins", "local"/);
});
