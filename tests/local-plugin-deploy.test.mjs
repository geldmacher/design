import assert from "node:assert/strict";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { parse as parseJsonc } from "jsonc-parser";
import {
  contentHash,
  deployPreparedTargets,
  deploymentPaths,
  deploymentReceipt,
  isInside,
  localVersion,
  openCodeSkillsPath,
  uninstallOpenCodeDeployment,
  updateMarketplaceDocument,
  updateOpenCodeDocument,
  validateBundle,
} from "../scripts/local-plugin-deploy.mjs";

const plugin = "geldmacher-test";
const baseVersion = "1.2.3";
const gitHead = "0123456789abcdef0123456789abcdef01234567";

for (const full of [false, true]) {
  for (const failure of [null, ...(full ? ['deploy:build', 'release-check'] : ['deploy:prepare'])]) {
    test(`deploy CLI selects ${full ? 'full' : 'targeted'} checks; failure=${failure}`, (t) => {
      const item = fixture();
      t.after(() => rmSync(item.root, { recursive: true, force: true }));
      const scripts = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).scripts;
      json(join(item.repository, 'package.json'), { name: plugin, version: baseVersion, type: 'module', scripts });
      for (const host of ['cursor', 'codex', 'opencode']) json(join(item.repository, `.${host}-plugin/plugin.json`), { name: plugin, version: baseVersion });
      const cli = join(item.repository, 'scripts/local-plugin-deploy.mjs');
      mkdirSync(join(item.repository, 'scripts', 'lib'), { recursive: true });
      cpSync(new URL('../scripts/local-plugin-deploy.mjs', import.meta.url), cli);
      const shared = 'skills/design-install-release/scripts';
      cpSync(new URL(`../${shared}`, import.meta.url), join(item.repository, shared), { recursive: true });
      cpSync(new URL('../scripts/lib/desktop-host.mjs', import.meta.url), join(item.repository, 'scripts/lib/desktop-host.mjs'));
      symlinkSync(fileURLToPath(new URL('../node_modules', import.meta.url)), join(item.repository, 'node_modules'), 'dir');
      const callsPath = join(item.root, 'process-calls.jsonl');
      const preload = join(item.root, 'process-boundary.mjs');
      // Substitute expensive npm checks at the process boundary; run the real CLI and filesystem deployment.
      writeFileSync(preload, `
        import cp from 'node:child_process';
        import { appendFileSync } from 'node:fs';
        import { syncBuiltinESMExports } from 'node:module';
        const original = cp.spawnSync;
        cp.spawnSync = (command, args, options) => {
          if (command !== 'npm') return original(command, args, options);
          appendFileSync(process.env.DEPLOY_TEST_CALLS, JSON.stringify(args) + '\\n');
          if (args[0] !== 'run') throw new Error('unexpected npm invocation');
          return { status: args[1] === process.env.DEPLOY_TEST_FAILURE ? 1 : 0, stdout: '', stderr: '' };
        };
        syncBuiltinESMExports();
      `);
      for (const args of [['init', '--quiet'], ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '--quiet', '--allow-empty', '-m', 'fixture']]) {
        const git = spawnSync('git', args, { cwd: item.repository, encoding: 'utf8' });
        assert.equal(git.status, 0, git.stderr);
      }
      const marketplaceBefore = readFileSync(item.marketplace);
      const result = spawnSync(process.execPath, ['--import', pathToFileURL(preload).href, realpathSync(cli), 'deploy', '--cursor-only', ...(full ? ['--full'] : [])], {
        cwd: item.root,
        env: { ...fixtureEnv(item), DEPLOY_TEST_CALLS: callsPath, DEPLOY_TEST_FAILURE: failure || '' },
        encoding: 'utf8', timeout: 30000,
      });
      assert.equal(result.error, undefined);
      assert.ok(existsSync(callsPath), `CLI did not reach its checks: status=${result.status}; ${result.stderr}`);
      const calls = readFileSync(callsPath, 'utf8').trim().split('\n').map(line => JSON.parse(line));
      const expected = full ? (failure === 'deploy:build' ? ['deploy:build'] : ['deploy:build', 'release-check']) : ['deploy:prepare'];
      assert.deepEqual(calls, expected.map(name => ['run', name]));
      const destination = deploymentPaths(item.home, plugin).cursor;
      if (failure) {
        assert.equal(result.status, 1);
        assert.match(result.stderr, /failed \(1\)/);
        assert.equal(result.stdout, '');
        assert.equal(existsSync(destination), false);
      } else {
        assert.equal(result.status, 0, result.stderr);
        assert.match(result.stderr, /reload Grok Build \(formerly Cursor\)/);
        assert.doesNotMatch(result.stderr, /\bgrok --version\b/);
        const report = JSON.parse(result.stdout);
        assert.deepEqual(report.selected_hosts, ['cursor']);
        assert.equal(readFileSync(join(destination, 'payload.txt'), 'utf8'), 'first\n');
        assert.equal(JSON.parse(readFileSync(join(destination, '.local-deploy.json'))).content_sha256, report.targets.cursor.content_sha256);
      }
      assert.deepEqual(readFileSync(item.marketplace), marketplaceBefore);
      assert.equal(existsSync(deploymentPaths(item.home, plugin).codex), false);
      assert.equal(readFileSync(item.sentinel, 'utf8'), 'unchanged\n');
      assert.deepEqual(deploymentTemporaryArtifacts(item.home), []);
    });
  }
}

function json(path, value) {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "local-plugin-deploy-test-"));
  const repository = join(root, "repository");
  const home = join(root, "home");
  const sentinel = join(root, "outside-host-sentinel.txt");
  writeFileSync(sentinel, "unchanged\n");
  for (const host of ["cursor", "codex", "opencode"]) {
    const bundle = join(repository, ".build", "plugins", host, plugin);
    const manifestDir = host === "cursor" ? ".cursor-plugin" : host === "codex" ? ".codex-plugin" : ".opencode-plugin";
    json(join(bundle, manifestDir, "plugin.json"), { name: plugin, version: baseVersion });
    writeFileSync(join(bundle, "payload.txt"), "first\n");
    if (host === "opencode") {
      mkdirSync(join(bundle, "commands"), { recursive: true });
      for (const name of ["design", "impeccable", "motion"]) {
        writeFileSync(join(bundle, "commands", `${name}.md`), `---\ndescription: ${JSON.stringify(name)}\n---\n\nLoad the \`${name}\` skill and apply it to the current request.\n\n$ARGUMENTS\n`);
      }
    } else {
      mkdirSync(join(bundle, "hooks"));
      writeFileSync(join(bundle, "hooks", `${host}.json`), `${host}-hook\n`);
    }
  }
  const marketplace = deploymentPaths(home, plugin).marketplace;
  json(marketplace, {
    name: "personal",
    plugins: [
      { name: "unrelated", source: { source: "local", path: "./other" } },
      { name: plugin, source: { source: "local", path: "./legacy" }, policy: { installation: "AVAILABLE" } },
    ],
  });
  return { root, repository, home, marketplace, sentinel };
}

function deploymentTemporaryArtifacts(directory) {
  if (!existsSync(directory)) return [];
  const result = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.name.includes(".deploy-") || entry.name.includes(".backup-") || entry.name.endsWith(".tmp")) result.push(path);
    if (entry.isDirectory()) result.push(...deploymentTemporaryArtifacts(path));
  }
  return result.sort();
}

function backupArtifactPaths(directory) {
  if (!existsSync(directory)) return [];
  const result = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.name.includes(".backup-") || entry.name.includes("local-deploy-backups") || entry.name.includes("geldmacher-release-backups")) result.push(path);
    if (entry.isDirectory() && !entry.isSymbolicLink()) result.push(...backupArtifactPaths(path));
  }
  return result.sort();
}

function assertNoBackupArtifacts(directory) {
  assert.deepEqual(backupArtifactPaths(directory), []);
}

for (const operation of ["add", "replace", "remove"]) {
  test(`OpenCode can recover and update after an interrupted command change (${operation})`, (t) => {
    const item = fixture();
    t.after(() => rmSync(item.root, { recursive: true, force: true }));
    const options = { ...metadata(item.repository), home: item.home, hosts: ["opencode"], env: {} };
    const paths = deploymentPaths(item.home, plugin);
    const source = join(item.repository, ".build", "plugins", "opencode", plugin, "commands", "optional.md");
    const shared = join(paths.opencodeCommands, "optional.md");
    const installed = join(paths.opencode, "commands", "optional.md");
    if (operation !== "add") writeFileSync(source, "original");
    deployPreparedTargets(options);
    if (operation === "remove") rmSync(source);
    else writeFileSync(source, "updated");
    assert.throws(() => deployPreparedTargets({ ...options, simulateFailure: "after-opencode-commands" }),
      /simulated failure after OpenCode command update/);
    if (operation === "remove") assert.equal(existsSync(installed), false);
    else assert.equal(readFileSync(installed, "utf8"), "updated");
    if (operation === "add") {
      assert.equal(existsSync(shared), false);
      assert.equal(deployPreparedTargets({ ...options, dryRun: true }).opencode.command_change, true);
    } else {
      assert.equal(readFileSync(shared, "utf8"), "original");
      for (const dryRun of [true, false]) {
        assert.throws(() => deployPreparedTargets({ ...options, dryRun }), /incomplete.*optional\.md.*move/i);
      }
      writeFileSync(shared, "user edit");
      assert.throws(() => deployPreparedTargets(options), /incomplete.*optional\.md/i);
      assert.equal(readFileSync(shared, "utf8"), "user edit");
      rmSync(shared);
    }
    assert.equal(deployPreparedTargets(options).no_op, false);
    if (operation === "remove") assert.equal(existsSync(shared), false);
    else assert.equal(readFileSync(shared, "utf8"), "updated");
    assert.equal(deployPreparedTargets(options).no_op, true);
    writeFileSync(source, "next release");
    deployPreparedTargets(options);
    assert.equal(readFileSync(shared, "utf8"), "next release");
  });
}

test("OpenCode uninstall preserves permission changes after planning", { skip: process.platform === "win32" }, (t) => {
  const item = fixture();
  t.after(() => rmSync(item.root, { recursive: true, force: true }));
  const options = { ...metadata(item.repository), home: item.home, hosts: ["opencode"], env: {} };
  const paths = deploymentPaths(item.home, plugin);
  deployPreparedTargets(options);
  const command = join(paths.opencodeCommands, "motion.md");
  const original = readFileSync(command);
  const config = readFileSync(paths.opencodeConfig);
  chmodSync(command, 0o640);
  const rename = fs.renameSync;
  const intercepted = t.mock.method(fs, "renameSync", (from, to) => {
    rename(from, to);
    if (to === paths.opencodeConfig) chmodSync(command, 0o600);
  });
  syncBuiltinESMExports();
  try {
    assert.throws(() => uninstallOpenCodeDeployment(options), /changed concurrently/);
  } finally {
    intercepted.mock.restore();
    syncBuiltinESMExports();
  }
  assert.equal(fs.statSync(command).mode & 0o777, 0o600);
  assert.deepEqual(readFileSync(command), original);
  assert.deepEqual(readFileSync(paths.opencodeConfig), config);
  assert.equal(existsSync(paths.opencode), true);
  assert.equal(uninstallOpenCodeDeployment(options).opencode.package_removed, true);
});

test("OpenCode retires unchanged commands, preserves edits and allows later name reuse", (t) => {
  const item = fixture();
  t.after(() => rmSync(item.root, { recursive: true, force: true }));
  const options = { ...metadata(item.repository), home: item.home, hosts: ["opencode"], env: {} };
  const paths = deploymentPaths(item.home, plugin);
  const source = join(item.repository, ".build", "plugins", "opencode", plugin, "commands", "optional.md");
  const shared = join(paths.opencodeCommands, "optional.md");
  const installed = join(paths.opencode, "commands", "optional.md");
  writeFileSync(source, "original");
  deployPreparedTargets(options);
  rmSync(source);
  writeFileSync(shared, "original with user edits");
  for (const dryRun of [true, false]) {
    assert.throws(() => deployPreparedTargets({ ...options, dryRun }), /OpenCode command optional\.md/);
    assert.equal(readFileSync(shared, "utf8"), "original with user edits");
    assert.equal(readFileSync(installed, "utf8"), "original");
  }
  writeFileSync(shared, "original");
  assert.equal(deployPreparedTargets({ ...options, dryRun: true }).opencode.command_change, true);
  assert.equal(readFileSync(shared, "utf8"), "original");
  deployPreparedTargets(options);
  assert.equal(existsSync(shared), false);
  assert.equal(deployPreparedTargets(options).no_op, true);
  writeFileSync(source, "replacement");
  deployPreparedTargets(options);
  assert.equal(readFileSync(shared, "utf8"), "replacement");
  uninstallOpenCodeDeployment(options);
  assert.equal(existsSync(shared), false);
});

for (const updating of [false, true]) {
  test(`Design keeps OpenCode untouched on an earlier swap failure during ${updating ? "update" : "first install"}`, (t) => {
    const item = fixture();
    t.after(() => rmSync(item.root, { recursive: true, force: true }));
    const options = { ...metadata(item.repository), home: item.home, hosts: ["cursor", "opencode"], env: {} };
    const paths = deploymentPaths(item.home, plugin);
    const targets = join(item.repository, ".build", "plugins");
    const shared = join(paths.opencodeCommands, "design.md");
    const installed = join(paths.opencode, "commands", "design.md");
    if (updating) deployPreparedTargets(options);
    const read = (path) => existsSync(path) ? readFileSync(path) : null;
    const snapshot = () => [paths.opencodeConfig, shared, installed].map(read);
    const before = snapshot();
    writeFileSync(join(targets, "cursor", plugin, "payload.txt"), "new cursor package");
    const command = join(targets, "opencode", plugin, "commands", "design.md");
    writeFileSync(command, "interrupted release");
    assert.throws(() => deployPreparedTargets({ ...options, simulateFailure: "after-cursor-swap" }),
      /simulated failure after cursor swap/);
    assert.equal(readFileSync(join(paths.cursor, "payload.txt"), "utf8"), "new cursor package");
    assert.deepEqual(snapshot(), before);
    writeFileSync(command, "next release");
    deployPreparedTargets(options);
    assert.equal(readFileSync(shared, "utf8"), "next release");
    assert.deepEqual(readFileSync(shared), readFileSync(installed));
    assertNoBackupArtifacts(item.home);
  });
}

function metadata(root) {
  return {
    root,
    plugin,
    baseVersion,
    gitHead,
    gitDirty: true,
  };
}

function fixtureEnv(item) {
  const env = {
    ...process.env,
    HOME: item.home,
    CODEX_HOME: join(item.home, "codex-state"),
    LOCAL_PLUGIN_HOME: item.home,
    XDG_CONFIG_HOME: join(item.home, ".config"),
    XDG_CACHE_HOME: join(item.home, "xdg", "cache"),
    XDG_DATA_HOME: join(item.home, "xdg", "data"),
    XDG_STATE_HOME: join(item.home, "xdg", "state"),
    IMPECCABLE_UPDATE_CACHE: join(item.home, "impeccable", "update-check.json"),
  };
  delete env.OPENCODE_CONFIG_DIR;
  return env;
}

function mutatingCodexFixture(item, options = {}) {
  const env = fixtureEnv(item);
  const state = {
    installed: options.installed || null,
    calls: { snapshot: 0, install: 0, remove: 0, restore: 0, verify: 0 },
  };
  const cacheFor = (version) => join(env.CODEX_HOME, "plugins", "cache", "personal", plugin, version);
  const writeCache = (version) => json(join(cacheFor(version), ".codex-plugin", "plugin.json"), { name: plugin, version });
  const snapshot = ({ version, source }) => {
    state.calls.snapshot += 1;
    const expectedCache = cacheFor(version);
    const expectedManifestPath = join(expectedCache, ".codex-plugin", "plugin.json");
    const cacheManifest = existsSync(expectedManifestPath) ? JSON.parse(readFileSync(expectedManifestPath, "utf8")) : null;
    const installedCachePath = state.installed ? cacheFor(state.installed.version) : null;
    const installedManifestPath = installedCachePath ? join(installedCachePath, ".codex-plugin", "plugin.json") : null;
    const installedCacheManifest = installedManifestPath && existsSync(installedManifestPath)
      ? JSON.parse(readFileSync(installedManifestPath, "utf8"))
      : null;
    return {
      current: state.installed?.version === version
        && resolve(state.installed?.source?.path || "/") === resolve(source)
        && cacheManifest?.name === plugin
        && cacheManifest?.version === version,
      installed: state.installed ? structuredClone(state.installed) : null,
      installedCachePath,
      installedCacheManifest,
      cachePath: expectedCache,
      cacheManifest,
      codexHome: env.CODEX_HOME,
    };
  };
  const lifecycle = {
    snapshot,
    install({ version, source, cache }) {
      state.calls.install += 1;
      state.installed = {
        pluginId: `${plugin}@personal`,
        name: plugin,
        marketplaceName: "personal",
        version,
        enabled: true,
        source: { source: "local", path: source },
      };
      writeCache(version);
      if (options.installError) throw new Error(options.installError);
      return snapshot({ version, source, cache });
    },
    remove({ version, cache }) {
      state.calls.remove += 1;
      state.installed = null;
      rmSync(cacheFor(version), { recursive: true, force: true });
      assert.equal(resolve(cache), resolve(cacheFor(version)));
      if (options.removeError) throw new Error(options.removeError);
    },
    restore({ before }) {
      state.calls.restore += 1;
      if (before.installed) {
        state.installed = structuredClone(before.installed);
        writeCache(before.installed.version);
      }
      if (options.restoreError) throw new Error(options.restoreError);
    },
    verify({ version, source, cache, before = null }) {
      state.calls.verify += 1;
      if (before === null) {
        const current = snapshot({ version, source, cache });
        if (!current.current) throw new Error("fixture Codex activation verification failed");
        return current;
      }
      if (options.rollbackVerifyError) throw new Error(options.rollbackVerifyError);
      if (!before.installed) {
        if (state.installed || existsSync(cacheFor(version))) throw new Error("fixture Codex absence was not restored");
        return snapshot({ version, source, cache });
      }
      const restored = snapshot({ version: before.installed.version, source: before.installed.source.path });
      if (!restored.current || restored.installed?.pluginId !== before.installed.pluginId) throw new Error("fixture prior Codex installation was not restored");
      return restored;
    },
  };
  return { lifecycle, state, env };
}

function executableCodexFixture(item, initial = {}) {
  const binary = join(item.root, "codex-fixture.mjs");
  const statePath = join(item.root, "codex-fixture-state.json");
  json(statePath, { installed: null, failNextAdd: false, events: [], ...initial });
  writeFileSync(binary, [
    "#!/usr/bin/env node",
    'import fs from "node:fs";',
    'import path from "node:path";',
    "const statePath = process.env.FIXTURE_CODEX_STATE;",
    'const state = JSON.parse(fs.readFileSync(statePath, "utf8"));',
    "const save = () => fs.writeFileSync(statePath, JSON.stringify(state, null, 2) + \"\\n\");",
    "const reply = (value) => process.stdout.write(JSON.stringify(value) + \"\\n\");",
    "const [group, action, pluginId] = process.argv.slice(2);",
    'if (group !== "plugin") throw new Error("fixture supports plugin commands only");',
    'if (action === "list") { reply({ installed: state.installed ? [state.installed] : [] }); process.exit(0); }',
    'const plugin = String(pluginId || "").split("@")[0];',
    'if (!plugin) throw new Error("fixture plugin id is missing");',
    'const source = path.join(process.env.HOME, ".codex", "plugins", plugin);',
    'if (action === "add") {',
    '  const manifest = JSON.parse(fs.readFileSync(path.join(source, ".codex-plugin", "plugin.json"), "utf8"));',
    '  const cache = path.join(process.env.CODEX_HOME, "plugins", "cache", "personal", plugin, manifest.version);',
    '  const fail = Boolean(state.failNextAdd);',
    '  state.failNextAdd = false;',
    '  state.installed = { pluginId: plugin + "@personal", name: plugin, marketplaceName: "personal", version: manifest.version, enabled: true, source: { source: "local", path: source } };',
    '  state.events.push({ action: "add", version: manifest.version });',
    "  save();",
    '  fs.mkdirSync(path.join(cache, ".codex-plugin"), { recursive: true });',
    '  fs.writeFileSync(path.join(cache, ".codex-plugin", "plugin.json"), JSON.stringify({ name: plugin, version: manifest.version }, null, 2) + "\\n");',
    '  if (fail) { process.stderr.write("fixture activation failed after mutation\\n"); process.exit(17); }',
    "  reply({ installed: true });",
    "  process.exit(0);",
    "}",
    'if (action === "remove") {',
    '  state.events.push({ action: "remove", version: state.installed?.version || null });',
    "  state.installed = null;",
    "  save();",
    "  reply({ removed: true });",
    "  process.exit(0);",
    "}",
    'throw new Error("unsupported fixture action: " + action);',
    "",
  ].join("\n"));
  chmodSync(binary, 0o755);
  return {
    binary,
    statePath,
    env: { ...fixtureEnv(item), FIXTURE_CODEX_STATE: statePath },
    readState: () => JSON.parse(readFileSync(statePath, "utf8")),
  };
}

test("local versions are host-specific and content-addressed", () => {
  const hash = "a".repeat(64);
  assert.equal(localVersion("5.3.0", "cursor", hash), "5.3.0+local.cursor.aaaaaaaaaaaa");
  assert.equal(localVersion("5.3.0", "codex", hash), "5.3.0+local.codex.aaaaaaaaaaaa");
  assert.throws(() => localVersion("5.3", "cursor", hash), /product version/);
});

test("content hashes are stable across receipts and deployed manifest versions", () => {
  const item = fixture();
  try {
    const bundle = join(item.repository, ".build", "plugins", "cursor", plugin);
    const first = contentHash(bundle, { host: "cursor", baseVersion });
    json(join(bundle, ".cursor-plugin", "plugin.json"), { name: plugin, version: localVersion(baseVersion, "cursor", first) });
    json(join(bundle, ".local-deploy.json"), { deployed_at: "tomorrow", content_sha256: first });
    assert.equal(contentHash(bundle, { host: "cursor", baseVersion }), first);
  } finally {
    rmSync(item.root, { recursive: true, force: true });
  }
});

test("dirty provenance is explicit in deployment receipts", () => {
  const hash = "b".repeat(64);
  const receipt = deploymentReceipt({
    plugin,
    host: "codex",
    baseVersion,
    hash,
    gitHead,
    gitDirty: true,
    sourceRoot: "/tmp/source",
    deployedAt: "2026-08-10T12:00:00.000Z",
  });
  assert.equal(receipt.git_dirty, true);
  assert.equal(receipt.git_head, gitHead);
  assert.equal(receipt.local_version, "1.2.3+local.codex.bbbbbbbbbbbb");
  assert.equal(receipt.source_path, "/tmp/source");
});

test("path boundaries, symlinks, development roots, and wrong manifests fail closed", () => {
  const item = fixture();
  try {
    const cursor = join(item.repository, ".build", "plugins", "cursor", plugin);
    assert.equal(isInside(item.repository, cursor), true);
    assert.equal(isInside(item.repository, join(item.repository, "..", "escape")), false);
    json(join(cursor, ".cursor-plugin", "plugin.json"), { name: "wrong-plugin", version: baseVersion });
    assert.throws(() => validateBundle(cursor, { plugin, host: "cursor", allowedVersions: [baseVersion] }), /unexpected cursor plugin manifest/);
    json(join(cursor, ".cursor-plugin", "plugin.json"), { name: plugin, version: baseVersion });
    mkdirSync(join(cursor, "tests"));
    assert.throws(() => validateBundle(cursor, { plugin, host: "cursor", allowedVersions: [baseVersion] }), /development surface/);
    rmSync(join(cursor, "tests"), { recursive: true });
    symlinkSync("payload.txt", join(cursor, "payload-link"));
    assert.throws(() => validateBundle(cursor, { plugin, host: "cursor", allowedVersions: [baseVersion] }), /contains a symlink/);
    assert.equal(readlinkSync(join(cursor, "payload-link")), "payload.txt");
  } finally {
    rmSync(item.root, { recursive: true, force: true });
  }
});

test("Marketplace updates preserve every unrelated entry", () => {
  const document = {
    name: "personal",
    plugins: [
      { name: "alpha", source: { source: "local", path: "./alpha" } },
      { name: plugin, source: { source: "local", path: "./old" }, extra: "preserve" },
    ],
  };
  const result = updateMarketplaceDocument(document, plugin, `./.codex/plugins/${plugin}`);
  assert.equal(result.plugins[0].source.path, "./alpha");
  assert.equal(result.plugins[1].source.path, `./.codex/plugins/${plugin}`);
  assert.equal(result.plugins[1].extra, "preserve");
  const created = updateMarketplaceDocument(null, plugin, `./.codex/plugins/${plugin}`);
  assert.equal(created.name, "personal");
  assert.equal(created.plugins[0].name, plugin);
  assert.equal(created.plugins[0].source.path, `./.codex/plugins/${plugin}`);
  assert.throws(() => updateMarketplaceDocument({ name: "other", plugins: [] }, plugin, "./x"), /named personal/);
});

test("Cursor-only first install needs neither Codex nor a personal Marketplace", () => {
  const item = fixture();
  try {
    rmSync(item.marketplace, { force: true });
    const result = deployPreparedTargets({
      ...metadata(item.repository),
      home: item.home,
      hosts: ["cursor"],
      env: fixtureEnv(item),
      codexLifecycle: {
        snapshot() { throw new Error("Cursor-only deploy must not inspect Codex"); },
        install() { throw new Error("Cursor-only deploy must not install Codex"); },
        remove() { throw new Error("Cursor-only deploy must not remove Codex"); },
        restore() { throw new Error("Cursor-only deploy must not restore Codex"); },
        verify() { throw new Error("Cursor-only deploy must not verify Codex"); },
      },
    });
    const paths = deploymentPaths(item.home, plugin);
    assert.deepEqual(result.selected_hosts, ["cursor"]);
    assert.equal(result.marketplace, null);
    assert.equal(result.codex, null);
    assert.equal(readFileSync(join(paths.cursor, ".cursor-plugin", "plugin.json"), "utf8").includes("+local.cursor."), true);
    assert.equal(existsSync(paths.codex), false);
    assert.equal(existsSync(paths.marketplace), false);
    assert.equal(existsSync(paths.opencode), false);
    assert.equal(existsSync(paths.opencodeConfig), false);
    assert.equal(existsSync(paths.opencodeCommands), false);
  } finally {
    rmSync(item.root, { recursive: true, force: true });
  }
});

test("Codex-only first install creates its Marketplace entry without touching Cursor", () => {
  const item = fixture();
  try {
    rmSync(item.marketplace, { force: true });
    const codex = mutatingCodexFixture(item);
    const result = deployPreparedTargets({
      ...metadata(item.repository),
      home: item.home,
      hosts: ["codex"],
      env: codex.env,
      codexLifecycle: codex.lifecycle,
    });
    const paths = deploymentPaths(item.home, plugin);
    assert.deepEqual(result.selected_hosts, ["codex"]);
    assert.equal(existsSync(paths.cursor), false);
    assert.equal(readFileSync(join(paths.codex, ".codex-plugin", "plugin.json"), "utf8").includes("+local.codex."), true);
    const marketplace = JSON.parse(readFileSync(paths.marketplace, "utf8"));
    assert.equal(marketplace.name, "personal");
    assert.equal(marketplace.plugins[0].source.path, `./.codex/plugins/${plugin}`);
  } finally {
    rmSync(item.root, { recursive: true, force: true });
  }
});

test("first install is physical and a second identical deploy is a no-op", () => {
  const item = fixture();
  try {
    const codex = mutatingCodexFixture(item);
    const first = deployPreparedTargets({
      ...metadata(item.repository),
      home: item.home,
      deployedAt: "2026-08-10T12:00:00.000Z",
      env: codex.env,
      codexLifecycle: codex.lifecycle,
    });
    assert.equal(first.no_op, false);
    const paths = deploymentPaths(item.home, plugin);
    assert.equal(JSON.parse(readFileSync(join(paths.cursor, ".cursor-plugin", "plugin.json"))).version, first.targets.cursor.local_version);
    assert.equal(JSON.parse(readFileSync(join(paths.codex, ".codex-plugin", "plugin.json"))).version, first.targets.codex.local_version);
    assert.equal(JSON.parse(readFileSync(item.marketplace)).plugins[1].source.path, `./.codex/plugins/${plugin}`);
    const receiptBefore = readFileSync(join(paths.cursor, ".local-deploy.json"), "utf8");
    const second = deployPreparedTargets({
      ...metadata(item.repository),
      home: item.home,
      deployedAt: "2026-08-11T12:00:00.000Z",
      env: codex.env,
      codexLifecycle: codex.lifecycle,
    });
    assert.equal(second.no_op, true);
    assert.equal(codex.state.calls.install, 1);
    assert.equal(readFileSync(join(paths.cursor, ".local-deploy.json"), "utf8"), receiptBefore);
  } finally {
    rmSync(item.root, { recursive: true, force: true });
  }
});

test("changed bundles replace both targets", () => {
  const item = fixture();
  try {
    const codex = mutatingCodexFixture(item);
    const options = {
      ...metadata(item.repository),
      home: item.home,
      env: codex.env,
      codexLifecycle: codex.lifecycle,
    };
    const first = deployPreparedTargets({ ...options, deployedAt: "2026-08-10T12:00:00.000Z" });
    for (const host of ["cursor", "codex"]) {
      writeFileSync(join(item.repository, ".build", "plugins", host, plugin, "payload.txt"), "second\n");
    }
    const second = deployPreparedTargets({ ...options, deployedAt: "2026-08-10T12:01:00.000Z" });
    assert.notEqual(first.targets.cursor.content_sha256, second.targets.cursor.content_sha256);
    assert.equal(readFileSync(join(deploymentPaths(item.home, plugin).cursor, "payload.txt"), "utf8"), "second\n");
    assert.equal(readFileSync(join(deploymentPaths(item.home, plugin).codex, "payload.txt"), "utf8"), "second\n");
  } finally {
    rmSync(item.root, { recursive: true, force: true });
  }
});

test("a failure after both swaps keeps the new directories and does not create a backup", () => {
  const item = fixture();
  try {
    const codex = mutatingCodexFixture(item);
    const options = {
      ...metadata(item.repository),
      home: item.home,
      env: codex.env,
      codexLifecycle: codex.lifecycle,
    };
    deployPreparedTargets({ ...options, deployedAt: "2026-08-10T12:00:00.000Z" });
    const paths = deploymentPaths(item.home, plugin);
    const oldCursor = readFileSync(join(paths.cursor, ".local-deploy.json"), "utf8");
    const oldCodex = readFileSync(join(paths.codex, ".local-deploy.json"), "utf8");
    const oldMarketplace = readFileSync(item.marketplace, "utf8");
    for (const host of ["cursor", "codex"]) {
      writeFileSync(join(item.repository, ".build", "plugins", host, plugin, "payload.txt"), "replacement-candidate\n");
    }
    assert.throws(() => deployPreparedTargets({
      ...options,
      deployedAt: "2026-08-10T12:02:00.000Z",
      simulateFailure: "after-codex-add",
    }), /stopped after replacing cursor, codex[\s\S]*Reinstall the current GitHub release[\s\S]*simulated failure after Codex add/);
    assert.notEqual(readFileSync(join(paths.cursor, ".local-deploy.json"), "utf8"), oldCursor);
    assert.notEqual(readFileSync(join(paths.codex, ".local-deploy.json"), "utf8"), oldCodex);
    assert.equal(readFileSync(item.marketplace, "utf8"), oldMarketplace);
    assert.equal(readFileSync(join(paths.cursor, "payload.txt"), "utf8"), "replacement-candidate\n");
    assert.equal(readFileSync(join(paths.codex, "payload.txt"), "utf8"), "replacement-candidate\n");
    assert.equal(codex.state.installed.version, JSON.parse(readFileSync(join(paths.codex, ".codex-plugin", "plugin.json"))).version);
    assert.notEqual(codex.state.installed.version, JSON.parse(oldCodex).local_version);
    assert.equal(codex.state.calls.remove, 0);
    assert.equal(codex.state.calls.restore, 0);
    assert.deepEqual(backupArtifactPaths(item.home), []);
    assert.equal(readFileSync(item.sentinel, "utf8"), "unchanged\n");
  } finally {
    rmSync(item.root, { recursive: true, force: true });
  }
});

test("a successful replacement creates no backup directory", () => {
  const item = fixture();
  try {
    const codex = mutatingCodexFixture(item);
    const options = {
      ...metadata(item.repository),
      home: item.home,
      env: codex.env,
      codexLifecycle: codex.lifecycle,
    };
    deployPreparedTargets({ ...options, deployedAt: "2026-08-10T12:00:00.000Z" });
    for (const host of ["cursor", "codex"]) {
      writeFileSync(join(item.repository, ".build", "plugins", host, plugin, "payload.txt"), "committed-without-a-copy\n");
    }
    const replaced = deployPreparedTargets({ ...options, deployedAt: "2026-08-10T12:01:00.000Z" });
    const paths = deploymentPaths(item.home, plugin);
    assert.equal(replaced.no_op, false);
    assert.equal(readFileSync(join(paths.cursor, "payload.txt"), "utf8"), "committed-without-a-copy\n");
    assert.equal(readFileSync(join(paths.codex, "payload.txt"), "utf8"), "committed-without-a-copy\n");
    const currentCodexVersion = JSON.parse(readFileSync(join(paths.codex, ".codex-plugin", "plugin.json"))).version;
    assert.equal(codex.state.installed.version, currentCodexVersion);
    assert.equal(backupArtifactPaths(item.home).length, 0);
    assert.deepEqual(deploymentTemporaryArtifacts(item.home), []);
    assert.equal(readFileSync(item.sentinel, "utf8"), "unchanged\n");
  } finally {
    rmSync(item.root, { recursive: true, force: true });
  }
});

test("staging failures leave the previous install untouched and create no backup", () => {
  for (const simulateFailure of ["during-cursor-stage-copy", "during-cursor-stage-patch"]) {
    const item = fixture();
    try {
      const marketplaceBefore = readFileSync(item.marketplace, "utf8");
      const codex = mutatingCodexFixture(item);
      assert.throws(() => deployPreparedTargets({
        ...metadata(item.repository),
        home: item.home,
        env: codex.env,
        codexLifecycle: codex.lifecycle,
        simulateFailure,
      }), /stopped before replacing the installed plugin: simulated[\s\S]*previous plugin directory is unchanged/);
      const paths = deploymentPaths(item.home, plugin);
      assert.equal(existsSync(paths.cursor), false, `${simulateFailure} left a Cursor destination`);
      assert.equal(existsSync(paths.codex), false, `${simulateFailure} left a Codex destination`);
      assert.equal(existsSync(paths.opencode), false, `${simulateFailure} left an OpenCode destination`);
      assert.equal(readFileSync(item.marketplace, "utf8"), marketplaceBefore);
      assert.deepEqual(deploymentTemporaryArtifacts(item.home), [], `${simulateFailure} left an owned temporary artifact`);
      assert.deepEqual(backupArtifactPaths(item.home), []);
      assert.equal(readFileSync(item.sentinel, "utf8"), "unchanged\n");
    } finally {
      rmSync(item.root, { recursive: true, force: true });
    }
  }
});

test("a Marketplace write failure after replacement stops without a backup directory", () => {
  for (const simulateFailure of ["during-marketplace-write", "during-marketplace-rename"]) {
    const item = fixture();
    try {
      const marketplaceBefore = readFileSync(item.marketplace, "utf8");
      const codex = mutatingCodexFixture(item);
      assert.throws(() => deployPreparedTargets({
        ...metadata(item.repository),
        home: item.home,
        env: codex.env,
        codexLifecycle: codex.lifecycle,
        simulateFailure,
      }), /stopped after replacing cursor, codex, opencode[\s\S]*Reinstall the current GitHub release[\s\S]*simulated Marketplace/);
      const paths = deploymentPaths(item.home, plugin);
      assert.equal(readFileSync(join(paths.cursor, "payload.txt"), "utf8"), "first\n");
      assert.equal(readFileSync(join(paths.codex, "payload.txt"), "utf8"), "first\n");
      assert.equal(readFileSync(item.marketplace, "utf8"), marketplaceBefore);
      assert.equal(codex.state.calls.install, 0);
      assert.equal(codex.state.calls.remove, 0);
      assert.equal(codex.state.calls.restore, 0);
      assert.deepEqual(deploymentTemporaryArtifacts(item.home), [], `${simulateFailure} left an owned temporary artifact`);
      assert.deepEqual(backupArtifactPaths(item.home), []);
      assert.equal(readFileSync(item.sentinel, "utf8"), "unchanged\n");
    } finally {
      rmSync(item.root, { recursive: true, force: true });
    }
  }
});

test("a partially mutating Codex install failure leaves the new source and reports recovery", () => {
  const item = fixture();
  try {
    const marketplaceBefore = readFileSync(item.marketplace, "utf8");
    const codex = mutatingCodexFixture(item, { installError: "activation exploded after mutation" });
    assert.throws(() => deployPreparedTargets({
      ...metadata(item.repository),
      home: item.home,
      hosts: ["codex"],
      env: codex.env,
      codexLifecycle: codex.lifecycle,
    }), /stopped after replacing codex[\s\S]*Marketplace entry was updated and left in place[\s\S]*Codex activation was attempted and left in place[\s\S]*Reinstall the current GitHub release[\s\S]*activation exploded after mutation/);
    const paths = deploymentPaths(item.home, plugin);
    assert.equal(readFileSync(join(paths.codex, "payload.txt"), "utf8"), "first\n");
    assert.notEqual(readFileSync(item.marketplace, "utf8"), marketplaceBefore);
    assert.equal(JSON.parse(readFileSync(item.marketplace, "utf8")).plugins.some((entry) => entry.name === "unrelated"), true);
    assert.equal(codex.state.installed.version.includes("+local.codex."), true);
    assert.equal(codex.state.calls.remove, 0);
    assert.equal(codex.state.calls.restore, 0);
    assert.deepEqual(backupArtifactPaths(item.home), []);
    assert.equal(readFileSync(item.sentinel, "utf8"), "unchanged\n");
  } finally {
    rmSync(item.root, { recursive: true, force: true });
  }
});

test("a failure after Codex activation does not restore the previous registration", () => {
  const item = fixture();
  try {
    const codex = mutatingCodexFixture(item, { restoreError: "restore exploded", rollbackVerifyError: "verification exploded" });
    assert.throws(() => deployPreparedTargets({
      ...metadata(item.repository),
      home: item.home,
      hosts: ["codex"],
      env: codex.env,
      codexLifecycle: codex.lifecycle,
      simulateFailure: "after-codex-add",
    }), (error) => {
      assert.equal(error instanceof AggregateError, false);
      assert.match(error.message, /stopped after replacing codex/);
      assert.match(error.message, /Reinstall the current GitHub release/);
      assert.match(error.message, /simulated failure after Codex add/);
      assert.doesNotMatch(error.message, /restore exploded|verification exploded/);
      return true;
    });
    assert.equal(codex.state.calls.remove, 0);
    assert.equal(codex.state.calls.restore, 0);
    assert.equal(existsSync(deploymentPaths(item.home, plugin).codex), true);
    assert.deepEqual(backupArtifactPaths(item.home), []);
  } finally {
    rmSync(item.root, { recursive: true, force: true });
  }
});

test("the production Codex lifecycle leaves a failed first install in place", () => {
  const item = fixture();
  try {
    const codex = executableCodexFixture(item, { failNextAdd: true });
    const marketplaceBefore = readFileSync(item.marketplace, "utf8");
    assert.throws(() => deployPreparedTargets({
      ...metadata(item.repository),
      home: item.home,
      hosts: ["codex"],
      env: codex.env,
      codexBinary: codex.binary,
    }), /stopped after replacing codex[\s\S]*Reinstall the current GitHub release[\s\S]*fixture activation failed after mutation/);
    const state = codex.readState();
    assert.equal(state.installed.version.includes("+local.codex."), true);
    assert.deepEqual(state.events.map((event) => event.action), ["add"]);
    assert.equal(existsSync(join(codex.env.CODEX_HOME, "plugins", "cache", "personal", plugin, state.events[0].version)), true);
    assert.equal(readFileSync(join(deploymentPaths(item.home, plugin).codex, "payload.txt"), "utf8"), "first\n");
    assert.notEqual(readFileSync(item.marketplace, "utf8"), marketplaceBefore);
    assert.deepEqual(backupArtifactPaths(item.home), []);
    assert.equal(readFileSync(item.sentinel, "utf8"), "unchanged\n");
  } finally {
    rmSync(item.root, { recursive: true, force: true });
  }
});

test("the production Codex lifecycle leaves a failed update in place", () => {
  const item = fixture();
  try {
    const codex = executableCodexFixture(item);
    const options = {
      ...metadata(item.repository),
      home: item.home,
      hosts: ["codex"],
      env: codex.env,
      codexBinary: codex.binary,
    };
    const first = deployPreparedTargets({ ...options, deployedAt: "2026-08-10T12:00:00.000Z" });
    const source = deploymentPaths(item.home, plugin).codex;
    const receiptBefore = readFileSync(join(source, ".local-deploy.json"), "utf8");
    const marketplaceBefore = readFileSync(item.marketplace, "utf8");
    writeFileSync(join(item.repository, ".build", "plugins", "codex", plugin, "payload.txt"), "production-replacement-candidate\n");
    assert.throws(() => deployPreparedTargets({
      ...options,
      deployedAt: "2026-08-10T12:01:00.000Z",
      simulateFailure: "after-codex-add",
    }), /stopped after replacing codex[\s\S]*Reinstall the current GitHub release[\s\S]*simulated failure after Codex add/);
    const state = codex.readState();
    assert.notEqual(state.installed.version, first.targets.codex.local_version);
    assert.deepEqual(state.events.map((event) => event.action), ["add", "add"]);
    assert.notEqual(state.events[1].version, state.events[0].version);
    assert.equal(existsSync(join(codex.env.CODEX_HOME, "plugins", "cache", "personal", plugin, state.events[1].version)), true);
    assert.notEqual(readFileSync(join(source, ".local-deploy.json"), "utf8"), receiptBefore);
    assert.equal(readFileSync(join(source, "payload.txt"), "utf8"), "production-replacement-candidate\n");
    assert.equal(readFileSync(item.marketplace, "utf8"), marketplaceBefore);
    assert.deepEqual(backupArtifactPaths(item.home), []);
    assert.equal(readFileSync(item.sentinel, "utf8"), "unchanged\n");
  } finally {
    rmSync(item.root, { recursive: true, force: true });
  }
});

test("a failed Codex activation does not delete through a symlinked cache", () => {
  const item = fixture();
  try {
    const codex = executableCodexFixture(item, { failNextAdd: true });
    const externalCache = join(item.root, "outside-codex-cache", plugin);
    const externalSentinel = join(externalCache, "sentinel.txt");
    mkdirSync(join(codex.env.CODEX_HOME, "plugins", "cache", "personal"), { recursive: true });
    mkdirSync(externalCache, { recursive: true });
    writeFileSync(externalSentinel, "unchanged\n");
    symlinkSync(externalCache, join(codex.env.CODEX_HOME, "plugins", "cache", "personal", plugin));
    assert.throws(() => deployPreparedTargets({
      ...metadata(item.repository),
      home: item.home,
      hosts: ["codex"],
      env: codex.env,
      codexBinary: codex.binary,
    }), /stopped after replacing codex[\s\S]*fixture activation failed after mutation/);
    const state = codex.readState();
    assert.deepEqual(state.events.map((event) => event.action), ["add"]);
    assert.equal(readFileSync(externalSentinel, "utf8"), "unchanged\n");
    assert.equal(existsSync(join(externalCache, state.events[0].version, ".codex-plugin", "plugin.json")), true);
    assert.deepEqual(backupArtifactPaths(item.home), []);
  } finally {
    rmSync(item.root, { recursive: true, force: true });
  }
});

test("fixture deployments ignore inherited OpenCode and XDG config paths", () => {
  const parent = mkdtempSync(join(tmpdir(), "design-deploy-environment-"));
  try {
    const opencode = join(parent, "host-opencode");
    const xdg = join(parent, "host-xdg");
    const env = { ...process.env, OPENCODE_CONFIG_DIR: opencode, XDG_CONFIG_HOME: xdg };
    delete env.NODE_TEST_CONTEXT;
    const result = spawnSync(process.execPath, [
      "--test",
      "--test-reporter=tap",
      "--test-name-pattern=^first install is physical and a second identical deploy is a no-op$",
      new URL("./local-plugin-deploy.test.mjs", import.meta.url).pathname,
    ], { cwd: parent, env, encoding: "utf8" });
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stdout, /# pass 1/);
    assert.equal(existsSync(opencode), false);
    assert.equal(existsSync(xdg), false);
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("OpenCode install merges shared skills, writes no backup, and uninstalls only its own entries", () => {
  const item = fixture();
  try {
    const env = { XDG_CONFIG_HOME: join(item.home, ".config") };
    const paths = deploymentPaths(item.home, plugin);
    const skillsPath = openCodeSkillsPath(item.home, plugin);
    const leaked = join(homedir(), ".config", "opencode", ".local-deploy-backups", plugin);
    const leakedBefore = existsSync(leaked);
    const workflow = "/opt/geldmacher-workflow/skills";
    const efficiency = "/opt/geldmacher-efficiency/skills";
    const originalDocument = { model: "keep-me", plugin: ["efficiency"], skills: [workflow, efficiency] };
    mkdirSync(dirnameOf(paths.opencodeConfig), { recursive: true });
    const original = `${JSON.stringify(originalDocument, null, 2)}\n`;
    writeFileSync(paths.opencodeConfig, original);
    const jsonc = "{\n  // keep Workflow's comment\n  \"skills\": [\"./team\"]\n}\n";
    writeFileSync(paths.opencodeConfigComments, jsonc);
    mkdirSync(paths.opencodeCommands, { recursive: true });
    writeFileSync(join(paths.opencodeCommands, "efficiency-review.md"), "efficiency command\n");
    const first = deployPreparedTargets({
      ...metadata(item.repository),
      home: item.home,
      hosts: ["opencode"],
      env,
      deployedAt: "2026-08-10T12:00:00.000Z",
    });
    const installedBytes = readFileSync(paths.opencodeConfig);
    const config = JSON.parse(installedBytes);
    assert.equal(first.no_op, false);
    assert.equal(config.model, "keep-me");
    assert.deepEqual(config.plugin, ["efficiency"]);
    assert.deepEqual(config.skills, [workflow, efficiency, skillsPath]);
    assert.equal(readFileSync(paths.opencodeConfigComments, "utf8"), jsonc);
    assert.equal(readFileSync(join(paths.opencodeCommands, "efficiency-review.md"), "utf8"), "efficiency command\n");
    assert.match(readFileSync(join(paths.opencodeCommands, "design.md"), "utf8"), /Load the `design` skill/);
    assert.equal(Object.hasOwn(first.opencode, "backup"), false);
    assert.equal(Object.hasOwn(first.opencode, "backup_root"), false);
    assert.equal(existsSync(join(item.home, ".config", "opencode", ".local-deploy-backups")), false);
    assertNoBackupArtifacts(item.home);
    const second = deployPreparedTargets({
      ...metadata(item.repository),
      home: item.home,
      hosts: ["opencode"],
      env,
      deployedAt: "2026-08-10T12:05:00.000Z",
    });
    assert.equal(second.no_op, true);
    assert.equal(Object.hasOwn(second.opencode, "backup"), false);
    assert.ok(readFileSync(paths.opencodeConfig).equals(installedBytes));
    assertNoBackupArtifacts(item.home);
    config.skills.push(skillsPath);
    config.skills.push("/opt/geldmacher-efficiency/extra");
    config.theme = "dark";
    writeFileSync(paths.opencodeConfig, `${JSON.stringify(config, null, 2)}\n`);
    const removed = uninstallOpenCodeDeployment({
      plugin,
      home: item.home,
      env,
      deployedAt: "2026-08-10T13:00:00.000Z",
    });
    assert.equal(removed.no_op, false);
    assert.deepEqual(removed.opencode.skills_removed, [skillsPath, skillsPath]);
    assert.deepEqual(removed.opencode.commands_removed, ["design.md", "impeccable.md", "motion.md"]);
    assert.equal(removed.opencode.package_removed, true);
    const after = JSON.parse(readFileSync(paths.opencodeConfig, "utf8"));
    assert.equal(after.model, "keep-me");
    assert.equal(after.theme, "dark");
    assert.deepEqual(after.plugin, ["efficiency"]);
    assert.deepEqual(after.skills, [workflow, efficiency, "/opt/geldmacher-efficiency/extra"]);
    assert.equal(existsSync(join(paths.opencodeCommands, "design.md")), false);
    assert.equal(readFileSync(join(paths.opencodeCommands, "efficiency-review.md"), "utf8"), "efficiency command\n");
    assert.equal(existsSync(paths.opencode), false);
    assert.equal(readFileSync(paths.opencodeConfigComments, "utf8"), jsonc);
    assert.equal(Object.hasOwn(removed, "backup"), false);
    assert.equal(Object.hasOwn(removed.opencode, "backup"), false);
    assert.equal(Object.hasOwn(removed.opencode, "backup_root"), false);
    assertNoBackupArtifacts(item.home);
    const again = uninstallOpenCodeDeployment({ plugin, home: item.home, env, deployedAt: "2026-08-10T14:00:00.000Z" });
    assert.equal(again.no_op, true);
    assert.equal(Object.hasOwn(again, "backup"), false);
    assertNoBackupArtifacts(item.home);
    assert.equal(existsSync(leaked), leakedBefore);
  } finally {
    rmSync(item.root, { recursive: true, force: true });
  }
});

function dirnameOf(path) {
  return join(path, "..");
}

test("OpenCode uninstall removes JSONC registrations while preserving all comments and unrelated content", () => {
  for (const entries of [["design", "workflow"], ["workflow", "design", "efficiency"], ["workflow", "design", "design"], ["design", "design"], ["design"]]) {
    const item = fixture();
    try {
      const paths = deploymentPaths(item.home, plugin);
      const skills = openCodeSkillsPath(item.home, plugin);
      const values = entries.map((entry, index) => entry === "design" ? (index % 2 ? `~/.config/opencode/${plugin}/skills` : skills) : `/opt/${entry}/skills`);
      const lines = values.map((value, index) => `    // keep comment ${index}\n    ${JSON.stringify(value)} /* keep block ${index} */${index < values.length - 1 || entries.length % 2 === 0 ? "," : ""}`);
      const original = `{\n  // keep model\n  "model": "keep",\n  "skills": [\n${lines.join("\n")}\n  ],\n  "commands": { "foreign": { "template": "keep" } },\n}\n`.replaceAll("\n", entries.length === 2 ? "\r\n" : "\n");
      mkdirSync(dirnameOf(paths.opencodeConfigComments), { recursive: true });
      writeFileSync(paths.opencodeConfigComments, original);
      const installed = deployPreparedTargets({ ...metadata(item.repository), home: item.home, hosts: ["opencode"], env: {} });
      assert.equal(installed.opencode.config_change, false);
      assert.equal(existsSync(paths.opencodeConfig), false);
      const removed = uninstallOpenCodeDeployment({ plugin, home: item.home, env: {} });
      const after = readFileSync(paths.opencodeConfigComments, "utf8");
      const errors = [];
      const document = parseJsonc(after, errors, { allowTrailingComma: true });
      assert.deepEqual(errors, []);
      assert.deepEqual(document, { model: "keep", skills: values.filter((_, index) => entries[index] !== "design"), commands: { foreign: { template: "keep" } } });
      assert.deepEqual(after.match(/\/\/[^\n]*/g), original.match(/\/\/[^\n]*/g));
      assert.deepEqual(after.match(/\/\*[\s\S]*?\*\//g), original.match(/\/\*[\s\S]*?\*\//g));
      assert.equal(removed.opencode.jsonc_registered, false);
      assert.equal(removed.opencode.skills_removed.length, entries.filter((entry) => entry === "design").length);
      assert.equal(Object.hasOwn(removed, "backup"), false);
      assert.equal(existsSync(paths.opencode), false);
      assertNoBackupArtifacts(item.home);
      assert.equal(uninstallOpenCodeDeployment({ plugin, home: item.home, env: {} }).no_op, true);
      assert.equal(readFileSync(paths.opencodeConfigComments, "utf8"), after);
      assertNoBackupArtifacts(item.home);
    } finally {
      rmSync(item.root, { recursive: true, force: true });
    }
  }
});

function installPreviousCommand(item) {
  const options = { ...metadata(item.repository), home: item.home, hosts: ["opencode"], env: {} };
  const source = join(item.repository, ".build", "plugins", "opencode", plugin, "commands", "design.md");
  const next = readFileSync(source, "utf8");
  const previous = next.replace(/^description: .*$/m, 'description: "Previous version"');
  writeFileSync(source, previous);
  deployPreparedTargets(options);
  writeFileSync(source, next);
  return { options, previous, next };
}

test("OpenCode updates an unchanged installed command and then leaves it alone", (t) => {
  const item = fixture();
  t.after(() => rmSync(item.root, { recursive: true, force: true }));
  const paths = deploymentPaths(item.home, plugin);
  const { options, previous, next } = installPreviousCommand(item);
  const shared = join(paths.opencodeCommands, "design.md");
  assert.equal(deployPreparedTargets({ ...options, dryRun: true }).opencode.command_change, true);
  assert.equal(readFileSync(shared, "utf8"), previous);
  deployPreparedTargets(options);
  assert.equal(readFileSync(shared, "utf8"), next);
  assert.equal(readFileSync(join(paths.opencode, "commands", "design.md"), "utf8"), next);
  assert.equal(deployPreparedTargets(options).no_op, true);
});

test("OpenCode rejects preview and deployment when a generated command has local edits", (t) => {
  const item = fixture();
  t.after(() => rmSync(item.root, { recursive: true, force: true }));
  const paths = deploymentPaths(item.home, plugin);
  const { options, previous } = installPreviousCommand(item);
  const shared = join(paths.opencodeCommands, "design.md");
  const config = readFileSync(paths.opencodeConfig);
  const edited = previous + "\nKeep my local instructions.\n";
  writeFileSync(shared, edited);
  for (const dryRun of [true, false]) {
    assert.throws(() => deployPreparedTargets({ ...options, dryRun }), /OpenCode command design\.md already exists/);
    assert.equal(readFileSync(shared, "utf8"), edited);
    assert.equal(readFileSync(join(paths.opencode, "commands", "design.md"), "utf8"), previous);
    assert.deepEqual(readFileSync(paths.opencodeConfig), config);
  }
});

test("OpenCode uninstall keeps an edited command even with its generated text intact", (t) => {
  const item = fixture();
  t.after(() => rmSync(item.root, { recursive: true, force: true }));
  const paths = deploymentPaths(item.home, plugin);
  const { options, previous } = installPreviousCommand(item);
  const shared = join(paths.opencodeCommands, "design.md");
  const edited = previous + "\nKeep my local instructions.\n";
  writeFileSync(shared, edited);
  const removed = uninstallOpenCodeDeployment(options);
  assert.equal(removed.opencode.commands_removed.includes("design.md"), false);
  assert.equal(removed.opencode.package_removed, true);
  assert.equal(readFileSync(shared, "utf8"), edited);
  assert.throws(() => deployPreparedTargets(options), /OpenCode command design\.md already exists/);
  assert.equal(existsSync(paths.opencode), false);
  assert.equal(readFileSync(shared, "utf8"), edited);
});

test("local deploy preserves concurrent OpenCode edits during recovery and still restores other commands", (t) => {
  const item = fixture();
  t.after(() => rmSync(item.root, { recursive: true, force: true }));
  const paths = deploymentPaths(item.home, plugin);
  const target = join(paths.opencodeCommands, "extra.md");
  const other = join(paths.opencodeCommands, "design.md");
  const { previous: original } = installPreviousCommand(item);
  const config = '{"theme":"concurrent"}\n';
  mkdirSync(paths.opencodeCommands, { recursive: true });
  writeFileSync(paths.opencodeConfig, '{"theme":"prior"}\n');
  chmodSync(other, 0o640);
  writeFileSync(join(item.repository, ".build", "plugins", "opencode", plugin, "commands", "extra.md"), "new\n");
  const rename = fs.renameSync;
  // Simulate another writer immediately after the command reaches its final path.
  const intercepted = t.mock.method(fs, "renameSync", (from, to) => {
    rename(from, to);
    if (to === target) {
      writeFileSync(paths.opencodeConfig, config);
      writeFileSync(target, "user edit\n");
    }
  });
  syncBuiltinESMExports();
  try {
    assert.throws(() => deployPreparedTargets({
      ...metadata(item.repository), home: item.home, hosts: ["opencode"], env: {},
      deployedAt: "2026-08-10T12:00:00.000Z", simulateFailure: "after-opencode-commands",
    }), (error) => {
      assert.match(error.message, /simulated failure after OpenCode command update/);
      assert.ok(error.message.includes(paths.opencodeConfig));
      assert.ok(error.message.includes(target));
      return true;
    });
  } finally {
    intercepted.mock.restore();
    syncBuiltinESMExports();
  }
  assert.equal(readFileSync(paths.opencodeConfig, "utf8"), config);
  assert.equal(readFileSync(target, "utf8"), "user edit\n");
  assert.equal(readFileSync(other, "utf8"), original);
  if (process.platform !== "win32") assert.equal(fs.statSync(other).mode & 0o777, 0o640);
  assertNoBackupArtifacts(item.home);
});

test("failed OpenCode deploy restores the shared config and replaced command from memory", () => {
  const item = fixture();
  try {
    const env = { XDG_CONFIG_HOME: join(item.home, ".config") };
    const paths = deploymentPaths(item.home, plugin);
    const { previous, next } = installPreviousCommand(item);
    rmSync(join(paths.opencodeCommands, "impeccable.md"));
    const original = `${JSON.stringify({ model: "keep", skills: ["/opt/geldmacher-workflow/skills", "/opt/geldmacher-efficiency/skills"] }, null, 2)}\n`;
    writeFileSync(paths.opencodeConfig, original);
    writeFileSync(join(paths.opencodeCommands, "plan-work.md"), "workflow command\n");
    assert.throws(() => deployPreparedTargets({
      ...metadata(item.repository),
      home: item.home,
      hosts: ["opencode"],
      env,
      deployedAt: "2026-08-10T12:00:00.000Z",
      simulateFailure: "after-opencode-commands",
    }), /stopped after replacing opencode[\s\S]*restored from memory[\s\S]*Reinstall the current GitHub release[\s\S]*simulated failure after OpenCode command update/);
    assert.equal(readFileSync(paths.opencodeConfig, "utf8"), original);
    assert.equal(readFileSync(join(paths.opencodeCommands, "design.md"), "utf8"), previous);
    assert.equal(existsSync(join(paths.opencodeCommands, "impeccable.md")), false);
    assert.equal(readFileSync(join(paths.opencode, "commands", "design.md"), "utf8"), next);
    assert.equal(readFileSync(join(paths.opencodeCommands, "plan-work.md"), "utf8"), "workflow command\n");
    assert.equal(existsSync(join(item.home, ".config", "opencode", ".local-deploy-backups")), false);
    assert.equal(existsSync(paths.opencodeConfig + ".geldmacher-design-backup"), false);
    assertNoBackupArtifacts(item.home);
  } finally {
    rmSync(item.root, { recursive: true, force: true });
  }
});

test("OpenCode uninstall CLI removes only this plugin under an isolated XDG_CONFIG_HOME", () => {
  const parent = mkdtempSync(join(tmpdir(), "design-opencode-uninstall-cli-"));
  try {
    const script = fileURLToPath(new URL("../scripts/local-plugin-deploy.mjs", import.meta.url));
    const home = join(parent, "home");
    const pluginName = "geldmacher-design";
    const paths = deploymentPaths(home, pluginName);
    const skills = openCodeSkillsPath(home, pluginName);
    const leaked = join(homedir(), ".config", "opencode", ".local-deploy-backups", pluginName);
    const leakedBefore = existsSync(leaked);
    mkdirSync(join(paths.opencode, "commands"), { recursive: true });
    mkdirSync(join(paths.opencode, ".opencode-plugin"), { recursive: true });
    writeFileSync(join(paths.opencode, ".opencode-plugin/plugin.json"), `${JSON.stringify({ name: pluginName, version: "1.0.0" })}\n`);
    const command = "Load the `design` skill and apply it to the current request.\n";
    writeFileSync(join(paths.opencode, "commands", "design.md"), command);
    mkdirSync(paths.opencodeCommands, { recursive: true });
    writeFileSync(join(paths.opencodeCommands, "design.md"), command);
    writeFileSync(join(paths.opencodeCommands, "efficiency-review.md"), "leave me\n");
    writeFileSync(join(paths.opencodeCommands, "plan-work.md"), "Load the `plan-work` skill and apply it to the current request.\n");
    writeFileSync(paths.opencodeConfig, `${JSON.stringify({ model: "keep", skills: ["./efficiency/skills", skills, skills] }, null, 2)}\n`);
    const jsonc = `{\n  // retain shared comments\n  "skills": [${JSON.stringify(skills)}, "/opt/workflow/skills", ${JSON.stringify(skills)}],\n  "theme": "keep",\n}\n`;
    writeFileSync(paths.opencodeConfigComments, jsonc);
    const original = readFileSync(paths.opencodeConfig, "utf8");
    const env = { ...process.env, LOCAL_PLUGIN_HOME: home, XDG_CONFIG_HOME: join(home, ".config") };
    delete env.OPENCODE_CONFIG_DIR;
    const invalid = spawnSync(process.execPath, [script, "uninstall", "--cursor-only"], { env, encoding: "utf8" });
    assert.equal(invalid.status, 1, invalid.stderr);
    assert.match(invalid.stderr, /use --opencode-only/);
    const preload = join(parent, "uninstall-failure.mjs");
    writeFileSync(preload, `
      import fs from 'node:fs';
      import { syncBuiltinESMExports } from 'node:module';
      const original = fs.rmSync;
      fs.rmSync = (path, options) => {
        if (path === ${JSON.stringify(paths.opencode)}) throw new Error('fixture package removal failure');
        return original(path, options);
      };
      syncBuiltinESMExports();
    `);
    const failed = spawnSync(process.execPath, ["--import", pathToFileURL(preload).href, script, "uninstall"], { env, encoding: "utf8" });
    assert.equal(failed.status, 1, failed.stderr);
    assert.match(failed.stderr, /restored shared config from memory: fixture package removal failure/);
    assert.match(failed.stderr, /Nothing was copied to disk/);
    assert.equal(readFileSync(paths.opencodeConfig, "utf8"), original);
    assert.equal(readFileSync(paths.opencodeConfigComments, "utf8"), jsonc);
    assert.equal(readFileSync(join(paths.opencodeCommands, "design.md"), "utf8"), command);
    assert.equal(existsSync(paths.opencode), true);
    assert.equal(existsSync(join(home, ".config", "opencode", ".local-deploy-backups")), false);
    assertNoBackupArtifacts(home);
    const removed = spawnSync(process.execPath, [script, "uninstall", "--opencode-only"], { env, encoding: "utf8" });
    assert.equal(removed.status, 0, removed.stderr);
    const payload = JSON.parse(removed.stdout);
    assert.equal(payload.no_op, false);
    assert.deepEqual(payload.opencode.skills_removed, [skills, skills, skills, skills]);
    assert.equal(payload.opencode.jsonc_registered, false);
    assert.deepEqual(JSON.parse(readFileSync(paths.opencodeConfig, "utf8")).skills, ["./efficiency/skills"]);
    assert.deepEqual(parseJsonc(readFileSync(paths.opencodeConfigComments, "utf8")), { skills: ["/opt/workflow/skills"], theme: "keep" });
    assert.match(readFileSync(paths.opencodeConfigComments, "utf8"), /\/\/ retain shared comments/);
    assert.equal(JSON.parse(readFileSync(paths.opencodeConfig, "utf8")).model, "keep");
    assert.equal(existsSync(join(paths.opencodeCommands, "design.md")), false);
    assert.equal(readFileSync(join(paths.opencodeCommands, "efficiency-review.md"), "utf8"), "leave me\n");
    assert.match(readFileSync(join(paths.opencodeCommands, "plan-work.md"), "utf8"), /Load the `plan-work` skill/);
    assert.equal(existsSync(paths.opencode), false);
    assert.equal(Object.hasOwn(payload, "backup"), false);
    assert.equal(Object.hasOwn(payload.opencode, "backup"), false);
    assertNoBackupArtifacts(home);
    const again = spawnSync(process.execPath, [script, "uninstall"], { env, encoding: "utf8" });
    assert.equal(again.status, 0, again.stderr);
    assert.equal(JSON.parse(again.stdout).no_op, true);
    assertNoBackupArtifacts(home);
    assert.equal(existsSync(leaked), leakedBefore);
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("OpenCode refuses a foreign command and a custom config directory without writing", () => {
  const item = fixture();
  try {
    const paths = deploymentPaths(item.home, plugin);
    mkdirSync(paths.opencodeCommands, { recursive: true });
    writeFileSync(join(paths.opencodeCommands, "design.md"), "user command\n");
    assert.throws(() => deployPreparedTargets({
      ...metadata(item.repository),
      home: item.home,
      hosts: ["opencode"],
      env: {},
    }), /OpenCode command design\.md already exists and does not belong to geldmacher-design/);
    assert.equal(readFileSync(join(paths.opencodeCommands, "design.md"), "utf8"), "user command\n");
    assert.equal(existsSync(paths.opencodeConfig), false);
    assert.equal(existsSync(paths.opencode), false);
    for (const variable of ["OPENCODE_CONFIG_DIR", "XDG_CONFIG_HOME"]) {
      const custom = join(item.home, variable);
      const env = { [variable]: custom };
      assert.throws(() => deployPreparedTargets({
        ...metadata(item.repository),
        home: item.home,
        hosts: ["opencode"],
        env,
        dryRun: true,
      }), /unsupported OpenCode configuration directory/);
      assert.equal(existsSync(custom), false);
    }
    assert.deepEqual(deployPreparedTargets({
      ...metadata(item.repository),
      home: item.home,
      hosts: ["cursor"],
      env: { XDG_CONFIG_HOME: join(item.home, "foreign-xdg"), OPENCODE_CONFIG_DIR: join(item.home, "foreign-opencode") },
      dryRun: true,
    }).selected_hosts, ["cursor"]);
  } finally {
    rmSync(item.root, { recursive: true, force: true });
  }
});
