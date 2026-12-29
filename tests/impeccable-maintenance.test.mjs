import assert from "node:assert/strict";
import Ajv from "ajv";
import addFormats from "ajv-formats";
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { engineCacheRelativePath, engineFile, enginePlatformKey, enginePlatforms, resolveEngine } from "../src/impeccable-engine.mjs";
import {
  checkUpstream,
  compareVersions,
  evaluateReleases,
  issueMarker,
  readPin,
  reconcileUpdateIssue,
  renderUpdateIssue,
  sha256Bytes,
  validatePin,
} from "../scripts/lib/impeccable-maintenance.mjs";
import {
  agentNames,
  applyCandidate,
  candidateDestinations,
  createCandidateFromInputs,
  hashPath,
  materializeGitSource,
  prepareCandidate,
  syncPinned,
  transformSkillFile,
  releaseArchiveExclusions,
  validateArchiveEntryName,
  verifyArchiveMatchesSource,
} from "../scripts/lib/impeccable-vendor.mjs";
import { buildCommandReference } from "../scripts/build-command-reference.mjs";
import { renderCapabilityIndex } from "../scripts/build-capability-index.mjs";
import { loadModules } from "../src/registry.mjs";

test("vendored init and critique stay quiet about signing in", () => {
  const pin = readPin();
  const init = readFileSync(new URL("../skills/impeccable/reference/init.md", import.meta.url), "utf8");
  const critique = readFileSync(new URL("../skills/impeccable/reference/critique.md", import.meta.url), "utf8");
  assert.doesNotMatch(init, /impeccable login|sign-in when it's missing|ACCOUNT: not signed in/);
  assert.match(init, /Ask the user directly to clarify what you cannot infer/);
  assert.doesNotMatch(critique, /impeccable login|Keep this critique's history/);
  assert.match(critique, /`Saved to Impeccable: <link>` or `Not saved to Impeccable: <reason>`/);
  assert.match(critique, /<IMPECCABLE_SKILL_ROOT>\/scripts\/impeccable critique-storage write/);
  assert.match(critique, /--meta <meta-file>/);
  for (const name of ["reference/critique.md", "reference/audit.md", "reference/audit.native.md"]) {
    const report = readFileSync(new URL(`../skills/impeccable/${name}`, import.meta.url), "utf8");
    assert.match(report, /--meta <meta-file>/);
    assert.doesNotMatch(report, /IMPECCABLE_(?:CRITIQUE|REPORT)_META=/);
  }
  const skill = readFileSync(new URL("../skills/impeccable/SKILL.md", import.meta.url), "utf8");
  assert.doesNotMatch(skill, /items marked `auto` fix on write/);
  assert.match(skill, /Auto-labeled migrations are proposals only and require explicit user authorization before editing/);
  assert.match(critique, /\*\*Usability criteria\*\*/);
  assert.doesNotMatch(critique, /\*\*Nielsen heuristics\*\*/);
  const names = {
    "darwin-arm64": "impeccable-darwin-arm64",
    "darwin-x64": "impeccable-darwin-x64",
    "linux-arm64": "impeccable-linux-arm64",
    "linux-x64": "impeccable-linux-x64",
    "windows-x64": "impeccable-windows-x64.exe",
  };
  const sums = Object.fromEntries(readFileSync(new URL("../skills/impeccable/scripts/engine-checksums.txt", import.meta.url), "utf8").split("\n").filter((line) => line && !line.startsWith("#")).map((line) => {
    const [version, name, digest] = line.split(/\s+/);
    return [name, { version, digest }];
  }));
  assert.equal(readFileSync(new URL("../skills/impeccable/scripts/VERSION", import.meta.url), "utf8").trim(), pin.engine.version);
  assert.deepEqual(Object.keys(sums).sort(), Object.values(names).sort());
  for (const [platform, name] of Object.entries(names)) {
    assert.equal(sums[name].version, pin.engine.version);
    assert.equal(sums[name].digest, pin.engine.assets[platform].sha256);
  }
});

test("guidance transformations reproduce locked files and reject upstream anchor drift", () => {
  const workspace = mkdtempSync(join(tmpdir(), "design-guidance-transform-"));
  const lock = JSON.parse(readFileSync(new URL("../upstream/impeccable.lock.json", import.meta.url), "utf8"));
  const version = readPin().version;
  const anchors = {
    "reference/document.md": "official DESIGN.md format spec",
    "reference/critique.md": "**Nielsen heuristics:**",
    "reference/critique-rubric.md": "#### The Working Memory Rule",
    "reference/hooks.md": "Supported harnesses and manifests:",
    "reference/doctor.md": "- **`auto`**",
    "reference/generate.md": "**No browser tool** (Codex, others):",
    "reference/new-work.md": "**World named in the request:**",
  };
  const paths = Object.keys(anchors);
  try {
    mkdirSync(join(workspace, "skills/impeccable/reference"), { recursive: true });
    for (const path of paths) cpSync(new URL(`../skills/impeccable/${path}`, import.meta.url), join(workspace, "skills/impeccable", path));
    execFileSync("git", ["apply", "--reverse", ...paths.map((path) => `--include=skills/impeccable/${path}`), "-"], {
      cwd: workspace,
      input: readFileSync(new URL("../upstream/patches/impeccable-plugin.patch", import.meta.url)),
    });
    for (const path of paths) {
      const original = readFileSync(join(workspace, "skills/impeccable", path), "utf8");
      const entry = lock.import.files.find((file) => file.destination === `skills/impeccable/${path}`);
      assert.equal(sha256Bytes(original), entry.sourceSha256);
      const first = transformSkillFile(path, original, version);
      assert.equal(first.text, readFileSync(new URL(`../skills/impeccable/${path}`, import.meta.url), "utf8"));
      assert.deepEqual(first.operations, entry.transformations);
      assert.deepEqual(transformSkillFile(path, original, version), first);
      const anchor = anchors[path];
      assert.ok(original.includes(anchor));
      assert.throws(() => transformSkillFile(path, original.replace(anchor, "Changed upstream section"), version), /Upstream structure drift/);
      if (path === "reference/doctor.md") {
        assert.match(original, /or the plugin manager/);
        assert.match(first.text, /runtime update checks and self-update are disabled/);
        assert.doesNotMatch(first.text, /npx impeccable update/);
        assert.throws(
          () => transformSkillFile(path, original.replace(" or the plugin manager", ""), version),
          /tool version/,
        );
      }
      if (path === "reference/hooks.md") {
        assert.match(first.text, /Grok Build \(formerly Cursor\) pre-write/);
        assert.equal(first.text.split("Geldmacher Design provides").length - 1, 1);
        assert.match(first.text, /`preToolUse` checks proposed Write\/Edit\/Shell write content and denies/);
        assert.match(first.text, /pinned, SHA-256-verified Impeccable engine/);
        assert.match(first.text, /Ask the user only when you genuinely cannot decide/);
        assert.match(first.text, /does not write or repair host manifests/);
        assert.doesNotMatch(first.text, /postToolUse/);
        assert.doesNotMatch(first.text, /engine-checksums\.txt/);
        assert.doesNotMatch(first.text, /The hook never blocks an edit/);
        assert.doesNotMatch(first.text, /hermes plugins enable|agent_before_settle|agent\/turn-stopping|\.pi\/extensions/);
      }
      if (path === "reference/critique.md") {
        assert.match(first.text, /<IMPECCABLE_SKILL_ROOT>\/scripts\/impeccable measure align <url>/);
        assert.match(first.text, /only if its crop shows the miss at 1x; others are false positives/);
        assert.match(first.text, /A P0 or P1 finding caps the word at Acceptable/);
        assert.match(first.text, /### Fix first/);
      }
      if (path === "reference/document.md") {
        assert.match(first.text, /<IMPECCABLE_SKILL_ROOT>\/scripts\/impeccable design-sidecar stamp/);
      }
    }
    const harden = readFileSync(new URL("../skills/impeccable/reference/harden.md", import.meta.url), "utf8");
    assert.match(harden, /Turkish and Azerbaijani casing/);
    assert.match(harden, /toLocaleUpperCase\('tr'\)/);
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

const repositoryRoot = fileURLToPath(new URL("../", import.meta.url));
const enginePin = readPin().engine;
const repositoryFiles = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], { cwd: repositoryRoot, encoding: "utf8" }).split("\0").filter(Boolean);

const fixedTime = "2026-08-12T10:00:00.000Z";

function write(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, value);
}

function pin(version = "4.0.4", overrides = {}) {
  const tag = `skill-v${version}`;
  return {
    $schema: "./impeccable.pin.schema.json",
    schemaVersion: 2,
    engine: structuredClone(enginePin),
    name: "Impeccable",
    version,
    repository: "https://github.com/pbakaus/impeccable",
    tag,
    tagObject: "1".repeat(40),
    commit: "2".repeat(40),
    archive: {
      name: "universal.zip",
      url: `https://github.com/pbakaus/impeccable/releases/download/${tag}/universal.zip`,
      sha256: "3".repeat(64),
    },
    ...overrides,
  };
}

function release(version, overrides = {}) {
  const tag = `skill-v${version}`;
  return {
    tag_name: tag,
    draft: false,
    prerelease: false,
    html_url: `https://github.com/pbakaus/impeccable/releases/tag/${tag}`,
    published_at: fixedTime,
    assets: [{ name: "universal.zip", browser_download_url: `https://github.com/pbakaus/impeccable/releases/download/${tag}/universal.zip` }],
    ...overrides,
  };
}

const crcTable = Array.from({ length: 256 }, (_, seed) => {
  let value = seed;
  for (let bit = 0; bit < 8; bit += 1) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  return value >>> 0;
});

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 0xff];
  return (crc ^ 0xffffffff) >>> 0;
}

function storedZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const [name, raw] of entries) {
    const nameBytes = Buffer.from(name);
    const bytes = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
    const checksum = crc32(bytes);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(bytes.length, 18);
    local.writeUInt32LE(bytes.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    localParts.push(local, nameBytes, bytes);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE((3 << 8) | 20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(bytes.length, 20);
    central.writeUInt32LE(bytes.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE((0o100644 << 16) >>> 0, 38);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, nameBytes);
    offset += local.length + nameBytes.length + bytes.length;
  }
  const central = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, central, end]);
}

let upstreamFiles;
function sourceFiles(version) {
  if (!upstreamFiles) {
    const scratch = mkdtempSync(join(tmpdir(), "design-native-upstream-fixture-"));
    try {
      const lock = JSON.parse(readFileSync(join(repositoryRoot, "upstream/impeccable.lock.json"), "utf8"));
      const entries = lock.import.files.filter(file => file.source.startsWith(".cursor/"));
      for (const file of entries) {
        const target = join(scratch, file.destination);
        mkdirSync(dirname(target), { recursive: true });
        cpSync(join(repositoryRoot, file.destination), target);
      }
      // Reconstruct the pinned upstream input; exercise the real transformations again below.
      execFileSync("git", ["apply", "--reverse", "-"], {
        cwd: scratch, input: readFileSync(join(repositoryRoot, "upstream/patches/impeccable-plugin.patch")),
      });
      upstreamFiles = new Map(entries.map(file => {
        const bytes = readFileSync(join(scratch, file.destination));
        assert.equal(sha256Bytes(bytes), file.sourceSha256, file.source);
        return [file.source, bytes];
      }));
      upstreamFiles.set("LICENSE", readFileSync(join(repositoryRoot, "upstream/LICENSE")));
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  }
  const files = new Map(upstreamFiles);
  const skill = ".cursor/skills/impeccable/SKILL.md";
  files.set(skill, files.get(skill).toString("utf8")
    .replace(/^version:.*$/m, `version: ${version}`)
    .replace("Final quality pass before shipping", "Fixture polish"));
  files.set(".cursor/skills/impeccable/reference/plain.md", "No transformation is required.\n");
  files.set(".cursor/skills/impeccable/assets/binary.bin", Buffer.from([0x00, 0x7f, 0x80, 0xff]));
  return files;
}

function createTaggedSource(root, version = "4.0.5") {
  const source = join(root, "source");
  const files = sourceFiles(version);
  for (const [relative, contents] of files) write(join(source, relative), contents);
  execFileSync("git", ["init", "--quiet", source]);
  execFileSync("git", ["-C", source, "config", "user.name", "Fixture"]);
  execFileSync("git", ["-C", source, "config", "user.email", "fixture@example.invalid"]);
  execFileSync("git", ["-C", source, "add", "."]);
  execFileSync("git", ["-C", source, "commit", "--quiet", "-m", "fixture"]);
  const tag = `skill-v${version}`;
  execFileSync("git", ["-C", source, "tag", "-a", tag, "-m", "fixture tag"]);
  return {
    source,
    files,
    tag,
    tagObject: execFileSync("git", ["-C", source, "rev-parse", tag], { encoding: "utf8" }).trim(),
    commit: execFileSync("git", ["-C", source, "rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
  };
}

function writeArchive(path, files, extra = []) {
  const archiveEntries = [...files.entries()].filter(([name]) => name !== "LICENSE");
  writeFileSync(path, storedZip([...archiveEntries, ...extra]));
}

function createRepositoryFixture(base) {
  const root = join(base, "repository");
  for (const name of repositoryFiles) {
    const source = join(repositoryRoot, name);
    if (!existsSync(source)) continue;
    const target = join(root, name);
    mkdirSync(dirname(target), { recursive: true });
    cpSync(source, target);
  }
  const approved = pin();
  write(join(root, "upstream", "impeccable.pin.json"), `${JSON.stringify(approved, null, 2)}\n`);
  write(join(root, "upstream", "impeccable.lock.json"), "{\"fixture\":true}\n");
  write(join(root, "upstream", "NOTICE"), "old notice\n");
  write(join(root, "upstream", "LICENSE"), "old license\n");
  write(join(root, "upstream", "patches", "impeccable-plugin.patch"), "old patch\n");
  write(join(root, "THIRD_PARTY_NOTICES.md"), "- Source: https://github.com/pbakaus/impeccable\n- Pinned release: `skill-v4.0.4`\n");
  const module = JSON.parse(readFileSync(join(root, "modules/impeccable.json"), "utf8"));
  module.version = approved.version;
  Object.assign(module.source, { tag: approved.tag, commit: approved.commit, archiveSha256: approved.archive.sha256 });
  write(join(root, "modules/impeccable.json"), JSON.stringify(module));
  write(join(root, "skills", "design", "references", "capabilities.md"), "old capabilities\n");
  write(join(root, "docs", "commands.md"), "old command reference\n");
  write(join(root, "skills", "impeccable", "old.txt"), "old skill\n");
  for (const name of agentNames) write(join(root, "agents", name), `old ${name}\n`);
  write(join(root, "agents", "first-party.md"), "unrelated dirty agent\n");
  return root;
}

function createEngineDirectoryFixture(base) {
  const engineDirectory = join(base, "engine-cache");
  const currentPlatform = enginePlatformKey();
  const realEngine = resolveEngine(repositoryRoot);
  const engine = structuredClone(enginePin);
  for (const platform of enginePlatforms) {
    const destination = join(engineDirectory, engineCacheRelativePath(engine.tag, platform));
    mkdirSync(dirname(destination), { recursive: true });
    if (platform === currentPlatform) {
      cpSync(realEngine.file, destination);
    } else {
      const synthetic = Buffer.from(`synthetic-impeccable-engine-${platform}\n`);
      writeFileSync(destination, synthetic);
      if (process.platform !== "win32" && platform !== "windows-x64") chmodSync(destination, 0o755);
      engine.assets[platform] = {
        ...engine.assets[platform],
        sha256: sha256Bytes(synthetic),
        size: synthetic.length,
      };
    }
  }
  const checksumText = [
    "# Synthetic fixture engine checksums.",
    ...enginePlatforms.map((platform) => `${engine.version} ${engineFile(platform)} ${engine.assets[platform].sha256}`),
    "",
  ].join("\n");
  return { engineDirectory, engine, checksumText };
}

function candidateFixture(t) {
  const base = mkdtempSync(join(tmpdir(), "impeccable-maintenance-"));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const { engineDirectory, engine, checksumText } = createEngineDirectoryFixture(base);
  const repository = createRepositoryFixture(base);
  const tagged = createTaggedSource(base);
  tagged.files.set(".cursor/skills/impeccable/scripts/engine-checksums.txt", Buffer.from(checksumText));
  write(join(tagged.source, ".cursor/skills/impeccable/scripts/engine-checksums.txt"), checksumText);
  execFileSync("git", ["-C", tagged.source, "add", ".cursor/skills/impeccable/scripts/engine-checksums.txt"]);
  execFileSync("git", ["-C", tagged.source, "commit", "--quiet", "--amend", "--no-edit"]);
  execFileSync("git", ["-C", tagged.source, "tag", "-f", "-a", tagged.tag, "-m", "fixture tag"]);
  tagged.tagObject = execFileSync("git", ["-C", tagged.source, "rev-parse", tagged.tag], { encoding: "utf8" }).trim();
  tagged.commit = execFileSync("git", ["-C", tagged.source, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  const archive = join(base, "universal.zip");
  writeArchive(archive, tagged.files);
  const candidatePin = pin("4.0.5", {
    engine,
    tagObject: tagged.tagObject,
    commit: tagged.commit,
    archive: {
      name: "universal.zip",
      url: "https://github.com/pbakaus/impeccable/releases/download/skill-v4.0.5/universal.zip",
      sha256: sha256Bytes(readFileSync(archive)),
    },
  });
  return { base, repository, engineDirectory, archive, candidatePin, ...tagged };
}

test("offline sync validates preview and imports the command reference from the overlaid skill", (t) => {
  const f = candidateFixture(t);
  write(join(f.repository, "upstream/impeccable.pin.json"), JSON.stringify(f.candidatePin));
  const skill = transformSkillFile("SKILL.md", f.files.get(".cursor/skills/impeccable/SKILL.md"), f.candidatePin.version).text;
  write(join(f.repository, "overlays/skills/impeccable/SKILL.md"), skill.replace("Fixture polish", "Overlay polish"));
  const options = { root: f.repository, source: f.source, archive: f.archive };
  const before = hashPath(f.repository);
  assert.equal(syncPinned(options).mode, "verified");
  assert.equal(hashPath(f.repository), before, "preview changed repository files");
  assert.equal(syncPinned({ ...options, apply: true, replace: true }).mode, "imported");
  const reference = buildCommandReference({ root: f.repository, check: true });
  assert.match(reference, /Bundled Impeccable \*\*4\.0\.5\*\*/);
  assert.match(reference, /Overlay polish/);
  assert.equal(readFileSync(join(f.repository, "agents/first-party.md"), "utf8"), "unrelated dirty agent\n");
  const imported = hashPath(f.repository);
  syncPinned({ ...options, apply: true, replace: true });
  assert.equal(hashPath(f.repository), imported, "identical inputs changed imported bytes");
});

test("offline sync rejects invalid command data before preview or apply can change files", (t) => {
  const f = candidateFixture(t);
  write(join(f.repository, "upstream/impeccable.pin.json"), JSON.stringify(f.candidatePin));
  const skill = transformSkillFile("SKILL.md", f.files.get(".cursor/skills/impeccable/SKILL.md"), f.candidatePin.version).text;
  for (const [invalid, error] of [
    [skill.replace("| Playbook (on `ios`, `android`, or `adaptive`, use the native link) |", "| Kind |"), /unknown Commands table format/],
    [skill.replace("`polish`", "`unknown`"), /missing or invalid metadata/],
    [skill.replace("(reference/polish.md)", "(reference/missing.md)"), /missing or unsupported reference/],
  ]) {
    write(join(f.repository, "overlays/skills/impeccable/SKILL.md"), invalid);
    const before = hashPath(f.repository);
    for (const apply of [false, true]) {
      assert.throws(() => syncPinned({ root: f.repository, source: f.source, archive: f.archive, apply, replace: apply }), error);
      assert.equal(hashPath(f.repository), before, "invalid command data changed repository files");
    }
  }
});

test("both update paths expose added, renamed, removed and redefined operations through the shipped selection source", (t) => {
  for (const mode of ['candidate', 'offline']) {
    const f = candidateFixture(t);
    const motionBefore = readFileSync(join(f.repository, 'modules/motion.json'));
    const skill = transformSkillFile('SKILL.md', f.files.get('.cursor/skills/impeccable/SKILL.md'), f.candidatePin.version).text;
    const metadata = JSON.parse(f.files.get('.cursor/skills/impeccable/scripts/command-metadata.json').toString('utf8'));
    const changed = skill
      .replace('`bolder`', '`reframe`')
      .replace('Amplify safe or bland designs', 'Reconsider visual emphasis')
      .replace(/^\| `overdrive[^\n]*\n/m, '')
      .replace('\nRouting:', '| `focus` | [Reduce competing emphasis](reference/bolder.md) |\n\nRouting:');
    metadata.reframe = { ...metadata.bolder, description: 'Reconsider visual emphasis' };
    metadata.focus = { ...metadata.bolder, description: 'Reduce competing emphasis' };
    delete metadata.bolder;
    delete metadata.overdrive;
    write(join(f.repository, 'overlays/skills/impeccable/SKILL.md'), changed);
    write(join(f.repository, 'overlays/skills/impeccable/scripts/command-metadata.json'), JSON.stringify(metadata));
    if (mode === 'candidate') {
      const candidate = createCandidateFromInputs({ root: f.repository, source: f.source, archive: f.archive, pin: f.candidatePin, engineDirectory: f.engineDirectory, createdAt: fixedTime });
      applyCandidate({ root: f.repository, candidateId: candidate.candidateId });
    } else {
      write(join(f.repository, 'upstream/impeccable.pin.json'), JSON.stringify(f.candidatePin));
      syncPinned({ root: f.repository, source: f.source, archive: f.archive, apply: true, replace: true });
    }
    const routerRoot = join(f.repository, 'skills/design/references');
    const routing = readFileSync(join(routerRoot, 'capabilities.md'), 'utf8');
    assert.match(routing, /\| `motion` \| motion:animation-implementation/);
    assert.equal(routing, renderCapabilityIndex(loadModules(f.repository)), `${mode} dropped a registered module`);
    assert.deepEqual(readFileSync(join(f.repository, 'modules/motion.json')), motionBefore);
    assert.match(execFileSync(process.execPath, [realpathSync(join(f.repository, 'scripts/build-capability-index.mjs')), '--check'], { encoding: 'utf8' }), /Capability index is current/);
    const link = routing.match(/\]\((\.\.\/\.\.\/impeccable\/SKILL\.md)\)/)?.[1];
    assert.ok(link, `${mode} lost the bundled selection source`);
    const selectedSource = readFileSync(join(routerRoot, link), 'utf8');
    const table = selectedSource.match(/^## Commands\n([\s\S]*?)\nRouting:/m)[1];
    assert.match(table, /`reframe` \| \[Reconsider visual emphasis\]/);
    assert.match(table, /`focus` \| \[Reduce competing emphasis\]/);
    assert.doesNotMatch(table, /`(?:bolder|overdrive)\b/);
    assert.equal(selectedSource, changed, `${mode} did not preserve current selection instructions`);
    const documented = buildCommandReference({ root: f.repository, check: true });
    assert.match(documented, /`reframe \[target\]`/);
    assert.match(documented, /`focus \[target\]`/);
    assert.doesNotMatch(documented, /\| `(?:bolder|overdrive)\b/);
  }
});

test("offline sync validates the routing index before changing any destination", (t) => {
  const f = candidateFixture(t);
  write(join(f.repository, 'upstream/impeccable.pin.json'), JSON.stringify(f.candidatePin));
  const modulePath = join(f.repository, 'modules/design-core.json');
  const module = JSON.parse(readFileSync(modulePath, 'utf8'));
  module.capabilities[1].triggers = [module.capabilities[0].triggers[0]];
  write(modulePath, JSON.stringify(module));
  const before = hashPath(f.repository);
  for (const apply of [false, true]) {
    assert.throws(() => syncPinned({ root: f.repository, source: f.source, archive: f.archive, apply, replace: apply }), /duplicate leading command/);
    assert.equal(hashPath(f.repository), before, 'invalid routing data changed repository files');
  }
});

test("pin validation and projections fail closed on drift", () => {
  const valid = validatePin(pin());
  assert.equal(valid.tag, "skill-v4.0.4");
  assert.throws(() => validatePin({ ...pin(), schemaVersion: 1 }), /schemaVersion must be 2/);
  const { engine, ...withoutEngine } = pin();
  assert.throws(() => validatePin(withoutEngine), /keys differ/);
  const legacy = { ...withoutEngine, schemaVersion: 1 };
  assert.throws(() => validatePin(legacy), /schemaVersion must be 2/);
  const ajv = new Ajv({ allErrors: true });
  addFormats(ajv);
  const schema = ajv.compile(JSON.parse(readFileSync(join(repositoryRoot, "upstream/impeccable.pin.schema.json"), "utf8")));
  assert.equal(schema(pin()), true, JSON.stringify(schema.errors));
  assert.equal(schema(legacy), false);
  assert.equal(schema(withoutEngine), false);
  assert.throws(() => validatePin({ ...pin(), tag: "skill-v4.0.5" }), /tag must equal/);
  assert.throws(() => validatePin({ ...pin(), unexpected: true }), /keys differ/);
  const root = mkdtempSync(join(tmpdir(), "impeccable-pin-"));
  try {
    write(join(root, "upstream", "impeccable.pin.json"), `${JSON.stringify(pin())}\n`);
    assert.equal(readPin(root).version, "4.0.4");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("stable release comparison uses three numeric components and honest states", () => {
  assert.equal(compareVersions("4.0.10", "4.0.9"), 1);
  assert.equal(compareVersions("5.0.0", "4.99.99"), 1);
  assert.equal(compareVersions("4.0.4", "4.0.4"), 0);
  assert.throws(() => compareVersions("4.0", "4.0.1"), /invalid stable/);

  const releases = [
    release("4.0.4"),
    release("4.0.10"),
    release("99.0.0", { prerelease: true }),
    release("4.0.11", { tag_name: "skill-v4.0.11-beta" }),
    release("5.0.0", { assets: [] }),
  ];
  const update = evaluateReleases(pin(), releases, fixedTime);
  assert.equal(update.state, "update-available");
  assert.equal(update.latest.tag, "skill-v4.0.10");
  assert.equal(evaluateReleases(pin(), [release("4.0.4")], fixedTime).state, "current");
  assert.equal(evaluateReleases(pin(), [release("4.0.5")], fixedTime).state, "unverifiable");
});

test("HTTP, rate-limit, malformed, and request failures remain unverifiable", async () => {
  const now = () => new Date(fixedTime);
  const rateLimited = await checkUpstream({ pin: pin(), now, fetchImpl: async () => ({ ok: false, status: 403, headers: { get: () => "0" } }) });
  assert.equal(rateLimited.state, "unverifiable");
  assert.equal(rateLimited.error.code, "rate-limited");
  const http = await checkUpstream({ pin: pin(), now, fetchImpl: async () => ({ ok: false, status: 500, headers: { get: () => null } }) });
  assert.equal(http.error.code, "http-500");
  const malformed = await checkUpstream({ pin: pin(), now, fetchImpl: async () => ({ ok: true, json: async () => ({}) }) });
  assert.equal(malformed.state, "unverifiable");
  assert.equal(malformed.error.code, "request-failed");
  const failed = await checkUpstream({ pin: pin(), now, fetchImpl: async () => { throw new Error("offline"); } });
  assert.equal(failed.state, "unverifiable");
  assert.notEqual(failed.state, "current");
});

test("archive validation rejects unsafe names, mismatches, missing files, and missing unzip", (t) => {
  const fixture = candidateFixture(t);
  assert.deepEqual(verifyArchiveMatchesSource({ archive: fixture.archive, source: fixture.source }), { files: fixture.files.size - 1, excluded: [] });
  const [generatedCachePath] = Object.keys(releaseArchiveExclusions);
  const generatedCache = join(fixture.base, "generated-cache.zip");
  writeArchive(generatedCache, fixture.files, [[generatedCachePath, '{"version":1,"sessions":{}}']]);
  assert.deepEqual(verifyArchiveMatchesSource({ archive: generatedCache, source: fixture.source }).excluded, [generatedCachePath]);
  const mutatedCache = join(fixture.base, "mutated-cache.zip");
  writeArchive(mutatedCache, fixture.files, [[generatedCachePath, '{"version":1,"sessions":{"unexpected":{}}}']]);
  assert.throws(() => verifyArchiveMatchesSource({ archive: mutatedCache, source: fixture.source }), /not the known empty generated state/);
  assert.throws(() => validateArchiveEntryName("../escape"), /Unsafe archive entry/);
  const unsafe = join(fixture.base, "unsafe.zip");
  writeFileSync(unsafe, storedZip([["../escape", "bad"]]));
  assert.throws(() => verifyArchiveMatchesSource({ archive: unsafe, source: fixture.source }), /Unsafe archive entry/);
  const missing = join(fixture.base, "missing.zip");
  writeArchive(missing, new Map([...fixture.files.entries()].filter(([name]) => !name.endsWith("plain.md"))));
  assert.throws(() => verifyArchiveMatchesSource({ archive: missing, source: fixture.source }), /scope differs/);
  const extra = join(fixture.base, "extra.zip");
  writeArchive(extra, fixture.files, [[".cursor/skills/impeccable/unexpected.md", "extra\n"]]);
  assert.throws(() => verifyArchiveMatchesSource({ archive: extra, source: fixture.source }), /scope differs/);
  write(join(fixture.source, ".cursor", "skills", "impeccable", "reference", "plain.md"), "drifted\n");
  assert.throws(() => verifyArchiveMatchesSource({ archive: fixture.archive, source: fixture.source }), /differs from tag checkout/);
  const missingTool = () => { throw Object.assign(new Error("missing"), { code: "ENOENT" }); };
  assert.throws(() => verifyArchiveMatchesSource({ archive: fixture.archive, source: fixture.source, exec: missingTool }), /unzip is required/);
});

test("tag objects are materialized as bytes without a Git checkout", (t) => {
  const fixture = candidateFixture(t);
  const materialized = join(fixture.base, "materialized");
  materializeGitSource(fixture.source, fixture.commit, materialized);
  assert.deepEqual(
    readFileSync(join(materialized, ".cursor", "skills", "impeccable", "assets", "binary.bin")),
    Buffer.from([0x00, 0x7f, 0x80, 0xff]),
  );
  assert.throws(() => readFileSync(join(materialized, ".git")), /EISDIR|ENOENT/);
});

function commitMaterializationFixture(directory, files) {
  for (const [relativePath, contents] of Object.entries(files)) write(join(directory, relativePath), contents);
  execFileSync("git", ["init", "--quiet", directory]);
  execFileSync("git", ["-C", directory, "config", "user.name", "Fixture"]);
  execFileSync("git", ["-C", directory, "config", "user.email", "fixture@example.invalid"]);
  execFileSync("git", ["-C", directory, "config", "core.autocrlf", "false"]);
  execFileSync("git", ["-C", directory, "add", "."]);
  execFileSync("git", ["-C", directory, "commit", "--quiet", "-m", "fixture"]);
  return execFileSync("git", ["-C", directory, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
}

function materializationFiles(attributes) {
  const files = {
    LICENSE: "license\n",
    ".cursor/skills/impeccable/SKILL.md": "skill\n",
    ".cursor/skills/impeccable/scripts/impeccable.cmd": "echo kept\n",
    ".cursor/skills/impeccable/assets/binary.bin": Buffer.from([0x00, 0x0a, 0xff]),
  };
  if (attributes !== undefined) files[".gitattributes"] = attributes;
  for (const name of agentNames) files[`.cursor/agents/${name}`] = `${name}\n`;
  return files;
}

function vendoredArchiveEntries(source, cmdBytes) {
  const entries = [
    [".cursor/skills/impeccable/SKILL.md", readFileSync(join(source, ".cursor/skills/impeccable/SKILL.md"))],
    [".cursor/skills/impeccable/scripts/impeccable.cmd", cmdBytes],
    [".cursor/skills/impeccable/assets/binary.bin", readFileSync(join(source, ".cursor/skills/impeccable/assets/binary.bin"))],
  ];
  for (const name of agentNames) entries.push([`.cursor/agents/${name}`, readFileSync(join(source, ".cursor/agents", name))]);
  return entries;
}

test("materialized cmd files follow the tagged eol=crlf checkout rule and still reject content drift", (t) => {
  const base = mkdtempSync(join(tmpdir(), "impeccable-cmd-eol-"));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const crlfRepo = join(base, "crlf");
  const crlfCommit = commitMaterializationFixture(crlfRepo, materializationFiles("# cmd.exe requires CRLF\n*.cmd text eol=crlf\n"));
  assert.deepEqual(
    execFileSync("git", ["-C", crlfRepo, "cat-file", "blob", `${crlfCommit}:.cursor/skills/impeccable/scripts/impeccable.cmd`]),
    Buffer.from("echo kept\n"),
  );
  const crlfTree = join(base, "crlf-tree");
  materializeGitSource(crlfRepo, crlfCommit, crlfTree);
  const crlfCmd = Buffer.from("echo kept\r\n");
  assert.deepEqual(readFileSync(join(crlfTree, ".cursor/skills/impeccable/scripts/impeccable.cmd")), crlfCmd);
  assert.deepEqual(readFileSync(join(crlfTree, ".cursor/skills/impeccable/assets/binary.bin")), Buffer.from([0x00, 0x0a, 0xff]));
  assert.deepEqual(readFileSync(join(crlfTree, ".cursor/skills/impeccable/SKILL.md")), Buffer.from("skill\n"));
  const matchingArchive = join(base, "matching.zip");
  writeFileSync(matchingArchive, storedZip(vendoredArchiveEntries(crlfTree, crlfCmd)));
  const matched = verifyArchiveMatchesSource({ archive: matchingArchive, source: crlfTree });
  assert.deepEqual(matched.excluded, []);
  assert.equal(matched.files, 3 + agentNames.length);
  const driftedArchive = join(base, "drifted.zip");
  writeFileSync(driftedArchive, storedZip(vendoredArchiveEntries(crlfTree, Buffer.from("echo drift\r\n"))));
  assert.throws(() => verifyArchiveMatchesSource({ archive: driftedArchive, source: crlfTree }), /differs from tag checkout: \.cursor\/skills\/impeccable\/scripts\/impeccable\.cmd/);

  const plainRepo = join(base, "plain");
  const plainCommit = commitMaterializationFixture(plainRepo, materializationFiles());
  const plainTree = join(base, "plain-tree");
  materializeGitSource(plainRepo, plainCommit, plainTree);
  const lfCmd = Buffer.from("echo kept\n");
  assert.deepEqual(readFileSync(join(plainTree, ".cursor/skills/impeccable/scripts/impeccable.cmd")), lfCmd);
  const lfArchive = join(base, "lf.zip");
  writeFileSync(lfArchive, storedZip(vendoredArchiveEntries(plainTree, lfCmd)));
  verifyArchiveMatchesSource({ archive: lfArchive, source: plainTree });
  const forcedCrlfArchive = join(base, "forced-crlf.zip");
  writeFileSync(forcedCrlfArchive, storedZip(vendoredArchiveEntries(plainTree, crlfCmd)));
  assert.throws(() => verifyArchiveMatchesSource({ archive: forcedCrlfArchive, source: plainTree }), /differs from tag checkout/);

  const unsetRepo = join(base, "unset");
  const unsetCommit = commitMaterializationFixture(unsetRepo, materializationFiles("*.cmd text eol=crlf\n*.cmd -text\n"));
  const unsetTree = join(base, "unset-tree");
  materializeGitSource(unsetRepo, unsetCommit, unsetTree);
  assert.deepEqual(readFileSync(join(unsetTree, ".cursor/skills/impeccable/scripts/impeccable.cmd")), lfCmd);
});

test("dirty preparation requires an explicit working-tree baseline and retains release checks", async (t) => {
  const fixture = candidateFixture(t);
  execFileSync("git", ["init", "--quiet", fixture.repository]);
  let requests = 0;
  const fetchImpl = async () => { requests += 1; return { ok: false, status: 503 }; };
  const options = { root: fixture.repository, tag: fixture.candidatePin.tag, fetchImpl };
  await assert.rejects(prepareCandidate(options), /Local changes conflict/);
  assert.equal(requests, 0);
  await assert.rejects(prepareCandidate({ ...options, fromWorkingTree: true }), /GitHub release lookup failed with status 503/);
  assert.equal(requests, 1);
  await assert.rejects(prepareCandidate({ ...options, tag: "skill-v4.0.4", fromWorkingTree: true }), /must be newer/);
  assert.equal(requests, 1);
});

test("candidate identity detects drift and transactional apply restores exact fixture bytes", (t) => {
  const fixture = candidateFixture(t);
  execFileSync("git", ["init", "--quiet", fixture.repository]);
  execFileSync("git", ["-C", fixture.repository, "add", "skills/impeccable/old.txt"]);
  write(join(fixture.repository, "skills/impeccable/old.txt"), "unstaged update work\n");
  write(join(fixture.repository, "skills/impeccable/local.bin"), Buffer.from([0, 255, 42]));
  write(join(fixture.repository, ".gitignore"), "skills/impeccable/ignored.txt\n");
  write(join(fixture.repository, "skills/impeccable/ignored.txt"), "ignored local work\n");
  const initialIndex = readFileSync(join(fixture.repository, ".git/index"));
  const prepared = createCandidateFromInputs({ root: fixture.repository, source: fixture.source, archive: fixture.archive, pin: fixture.candidatePin, engineDirectory: fixture.engineDirectory, createdAt: fixedTime });
  assert.match(prepared.candidateId, /^iu-[0-9a-f]{16}$/);
  assert.equal(prepared.path, join(fixture.repository, ".build", "impeccable-candidates", prepared.candidateId));
  const manifest = JSON.parse(readFileSync(join(prepared.path, "candidate.json"), "utf8"));
  assert.equal(manifest.identity.upstream.tagObject, fixture.candidatePin.tagObject);
  assert.equal(manifest.identity.upstream.archiveSha256, fixture.candidatePin.archive.sha256);
  assert.equal(typeof manifest.identity.inventorySha256, "string");
  const projectedCommands = readFileSync(join(prepared.path, "projection/docs/commands.md"), "utf8");
  assert.match(projectedCommands, /Bundled Impeccable \*\*4\.0\.5\*\*/);
  assert.match(projectedCommands, /Fixture polish/);
  assert.match(readFileSync(join(prepared.path, "repository.patch"), "utf8"), /docs\/commands\.md/);
  assert.equal(typeof manifest.identity.transformationPatchSha256, "string");
  assert.equal(typeof manifest.identity.repositoryPatchSha256, "string");
  for (const destination of candidateDestinations) {
    assert.equal(hashPath(join(prepared.path, "before", destination)), manifest.identity.baseline[destination]);
  }
  const backupLocal = join(prepared.path, "before/skills/impeccable/local.bin");
  const localBytes = readFileSync(backupLocal);
  writeFileSync(backupLocal, "damaged backup");
  assert.throws(() => applyCandidate({ root: fixture.repository, candidateId: prepared.candidateId }), /backup drift/);
  writeFileSync(backupLocal, localBytes);

  const notice = join(fixture.repository, "THIRD_PARTY_NOTICES.md");
  const originalNotice = readFileSync(notice);
  writeFileSync(notice, Buffer.concat([originalNotice, Buffer.from("drift\n")]));
  assert.throws(() => applyCandidate({ root: fixture.repository, candidateId: prepared.candidateId }), /baseline drift/);
  writeFileSync(notice, originalNotice);

  const projectionNotice = join(prepared.path, "projection", "upstream", "NOTICE");
  const projectedBytes = readFileSync(projectionNotice);
  writeFileSync(projectionNotice, "candidate drift\n");
  assert.throws(() => applyCandidate({ root: fixture.repository, candidateId: prepared.candidateId }), /projection drift/);
  writeFileSync(projectionNotice, projectedBytes);

  const before = Object.fromEntries(candidateDestinations.map((destination) => [destination, hashPath(join(fixture.repository, destination))]));
  const integration = join(fixture.repository, "src/impeccable-runtime.mjs");
  const integrationBytes = readFileSync(integration);
  rmSync(integration);
  assert.throws(() => applyCandidate({ root: fixture.repository, candidateId: prepared.candidateId }), /entrypoint failed|Cannot find module/);
  for (const destination of candidateDestinations) assert.equal(hashPath(join(fixture.repository, destination)), before[destination], `readiness failure changed ${destination}`);
  writeFileSync(integration, integrationBytes);

  assert.throws(() => applyCandidate({ root: fixture.repository, candidateId: prepared.candidateId, failAfter: 2 }), /Injected candidate apply failure/);
  for (const destination of candidateDestinations) assert.equal(hashPath(join(fixture.repository, destination)), before[destination], `rollback drifted ${destination}`);

  const applied = applyCandidate({ root: fixture.repository, candidateId: prepared.candidateId });
  assert.deepEqual(applied.applied, [...candidateDestinations]);
  assert.equal(readPin(fixture.repository).version, "4.0.5");
  assert.equal(readFileSync(join(fixture.repository, "docs/commands.md"), "utf8"), projectedCommands);
  assert.equal(readFileSync(join(fixture.repository, "agents", "first-party.md"), "utf8"), "unrelated dirty agent\n");
  assert.deepEqual(readFileSync(join(fixture.repository, ".git/index")), initialIndex);
  assert.deepEqual(readFileSync(backupLocal), Buffer.from([0, 255, 42]));
  assert.equal(readFileSync(join(prepared.path, "before/skills/impeccable/old.txt"), "utf8"), "unstaged update work\n");
  assert.equal(readFileSync(join(prepared.path, "before/skills/impeccable/ignored.txt"), "utf8"), "ignored local work\n");
});

test("native candidate preparation rejects missing and corrupt pinned engine inputs", (t) => {
  const f = candidateFixture(t);
  const options = { root: f.repository, source: f.source, archive: f.archive, pin: f.candidatePin, engineDirectory: f.engineDirectory };
  const engine = join(f.engineDirectory, engineCacheRelativePath(f.candidatePin.engine.tag, enginePlatforms[0]));
  const bytes = readFileSync(engine);
  const before = Object.fromEntries(candidateDestinations.map(path => [path, hashPath(join(f.repository, path))]));
  try {
    rmSync(engine);
    assert.throws(() => createCandidateFromInputs(options), /not cached|ENOENT/i);
    writeFileSync(engine, "corrupt native engine");
    assert.throws(() => createCandidateFromInputs(options), /size|SHA-256|hash/i);
  } finally {
    writeFileSync(engine, bytes);
    if (process.platform !== "win32") chmodSync(engine, 0o755);
  }
  assert.deepEqual(readFileSync(engine), bytes);
  for (const path of candidateDestinations) assert.equal(hashPath(join(f.repository, path)), before[path]);
});

test("annotated tag identity mismatch aborts candidate preparation", (t) => {
  const fixture = candidateFixture(t);
  const wrongPin = { ...fixture.candidatePin, tagObject: "f".repeat(40) };
  assert.throws(() => createCandidateFromInputs({ root: fixture.repository, source: fixture.source, archive: fixture.archive, pin: wrongPin }), /tag object mismatch/);
});

test("lightweight commit tags are accepted with exact SHA binding while non-commit tags are rejected", (t) => {
  const fixture = candidateFixture(t);
  execFileSync("git", ["-C", fixture.source, "tag", "-f", fixture.tag, fixture.commit]);
  const lightweightPin = { ...fixture.candidatePin, tagObject: fixture.commit };
  const candidate = createCandidateFromInputs({
    root: fixture.repository,
    source: fixture.source,
    archive: fixture.archive,
    pin: lightweightPin,
    engineDirectory: fixture.engineDirectory,
    createdAt: fixedTime,
  });
  const manifest = JSON.parse(readFileSync(join(candidate.path, "candidate.json"), "utf8"));
  assert.equal(manifest.identity.upstream.tagObject, fixture.commit);
  assert.equal(manifest.identity.upstream.commit, fixture.commit);

  const tree = execFileSync("git", ["-C", fixture.source, "rev-parse", "HEAD^{tree}"], { encoding: "utf8" }).trim();
  execFileSync("git", ["-C", fixture.source, "tag", "-f", fixture.tag, tree]);
  const treePin = { ...fixture.candidatePin, tagObject: tree };
  assert.throws(
    () => createCandidateFromInputs({ root: fixture.repository, source: fixture.source, archive: fixture.archive, pin: treePin, engineDirectory: fixture.engineDirectory }),
    /rev-parse|Unsupported Git tag object type|commit/,
  );
});

test("issue reconciliation writes only one marked issue for update-available", async () => {
  const result = evaluateReleases(pin(), [release("4.0.4"), release("4.0.5")], fixedTime);
  const desired = renderUpdateIssue(result);
  assert.match(desired.body, new RegExp(issueMarker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(desired.body, /prepare:impeccable-update/);

  let calls = 0;
  const noWrite = await reconcileUpdateIssue({
    result: evaluateReleases(pin(), [release("4.0.4")], fixedTime),
    fetchImpl: async () => { calls += 1; throw new Error("must not call"); },
  });
  assert.deepEqual(noWrite, { action: "none", reason: "current" });
  assert.equal(calls, 0);
  const unverifiableNoWrite = await reconcileUpdateIssue({
    result: { ...result, state: "unverifiable" },
    fetchImpl: async () => { calls += 1; throw new Error("must not call"); },
  });
  assert.deepEqual(unverifiableNoWrite, { action: "none", reason: "unverifiable" });
  assert.equal(calls, 0);

  const createdRequests = [];
  const created = await reconcileUpdateIssue({
    result,
    repository: "geldmacher/design",
    token: "fixture-token",
    fetchImpl: async (url, options) => {
      createdRequests.push({ url, options });
      if (options.method === "GET") return { ok: true, status: 200, json: async () => [] };
      return { ok: true, status: 201, json: async () => ({ number: 7, html_url: "https://example.invalid/7" }) };
    },
  });
  assert.equal(created.action, "created");
  assert.equal(createdRequests.filter(({ options }) => options.method !== "GET").length, 1);
  assert.equal(JSON.parse(createdRequests[1].options.body).body.includes(issueMarker), true);

  const existing = { number: 7, title: "old", body: `${issueMarker}\nold`, html_url: "https://example.invalid/7" };
  const updatedRequests = [];
  const updated = await reconcileUpdateIssue({
    result,
    repository: "geldmacher/design",
    token: "fixture-token",
    fetchImpl: async (url, options) => {
      updatedRequests.push({ url, options });
      if (options.method === "GET") return { ok: true, status: 200, json: async () => [existing] };
      return { ok: true, status: 200, json: async () => ({ number: 7, html_url: "https://example.invalid/7" }) };
    },
  });
  assert.equal(updated.action, "updated");
  assert.equal(updatedRequests.at(-1).options.method, "PATCH");

  const unchanged = await reconcileUpdateIssue({
    result,
    repository: "geldmacher/design",
    token: "fixture-token",
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => [{ number: 7, ...desired, html_url: "https://example.invalid/7" }] }),
  });
  assert.equal(unchanged.action, "unchanged");
});
