import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { enginePlatformKey, inspectEngineCache, readEnginePin } from '../src/impeccable-engine.mjs';
import { selectTests, verifyEngine } from '../.agents/skills/verify-impeccable-engine/scripts/verify.mjs';

function fixture(t, body = 'import test from "node:test"; test("fixture", () => {});') {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'design-verifier-fixture-'));
  t.after(() => fs.rmSync(scratch, { recursive: true, force: true }));
  const root = path.join(scratch, 'source');
  fs.mkdirSync(path.join(root, 'tests/nested'), { recursive: true });
  fs.mkdirSync(path.join(root, 'upstream'));
  fs.writeFileSync(path.join(root, 'tests/case.test.mjs'), body);
  fs.writeFileSync(path.join(root, 'tests/nested/other.test.mjs'), '');
  fs.writeFileSync(path.join(root, 'tests/helper.mjs'), 'throw new Error("must not run")');
  // Exercise the real resolver and its download subprocess without using the developer's cache or network.
  const pin = readEnginePin(path.resolve(import.meta.dirname, '..'));
  const payload = 'fixture engine';
  const asset = pin.engine.assets[enginePlatformKey()];
  asset.size = Buffer.byteLength(payload);
  asset.sha256 = createHash('sha256').update(payload).digest('hex');
  fs.writeFileSync(path.join(root, 'upstream/impeccable.pin.json'), JSON.stringify(pin));
  const transport = path.join(scratch, 'transport.mjs');
  fs.writeFileSync(transport, `
    import fs from 'node:fs';
    globalThis.fetch = async url => {
      if (url !== ${JSON.stringify(asset.url)}) throw new Error('unexpected download');
      fs.appendFileSync(new URL('./requests', import.meta.url), 'x');
      return new Response(${JSON.stringify(payload)});
    };
  `);
  const env = { ...process.env, NODE_OPTIONS: `--import ${pathToFileURL(transport).href}`, GELDMACHER_DESIGN_ENGINE_CACHE_DIR: '' };
  return { sourceRoot: root, all: true, env };
}

function checkEvidence(t, summary) {
  t.after(() => fs.rmSync(summary.evidence, { recursive: true, force: true }));
  assert.equal(summary.cleanup, true);
  assert.ok(fs.existsSync(path.join(summary.evidence, 'transcript.tap')));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(summary.evidence, 'result.json'))), summary);
}

test('verifier prepares one cold cache before both workers and reuses it offline', t => {
  const options = fixture(t, `
    import assert from 'node:assert/strict';
    import { inspectEngineCache } from ${JSON.stringify(new URL('../src/impeccable-engine.mjs', import.meta.url).href)};
    assert.equal(inspectEngineCache(process.cwd()).state, 'ready');
  `);
  const scratch = path.dirname(options.sourceRoot);
  fs.copyFileSync(path.join(options.sourceRoot, 'tests/case.test.mjs'), path.join(options.sourceRoot, 'tests/nested/other.test.mjs'));
  options.env.GELDMACHER_DESIGN_ENGINE_CACHE_DIR = path.join(scratch, 'external cache');
  for (const state of ['missing', 'ready']) {
    assert.equal(inspectEngineCache(options.sourceRoot, { env: options.env }).state, state);
    const summary = verifyEngine(options);
    checkEvidence(t, summary);
    assert.equal(summary.passed, true, fs.readFileSync(path.join(summary.evidence, 'transcript.tap'), 'utf8'));
    assert.equal(fs.readFileSync(path.join(scratch, 'requests'), 'utf8'), 'x');
  }
});

test('failed download in a fresh verifier home reports the cause before starting tests', t => {
  const options = fixture(t, 'throw new Error("worker started")');
  const scratch = path.dirname(options.sourceRoot);
  fs.writeFileSync(path.join(scratch, 'transport.mjs'), "globalThis.fetch = async () => { throw new Error('fixture offline'); };");
  const summary = verifyEngine(options);
  checkEvidence(t, summary);
  assert.equal(summary.passed, false);
  assert.equal(summary.exitCode, null);
  assert.match(summary.error, /Failed to download Impeccable engine .*fixture offline/);
  const transcript = fs.readFileSync(path.join(summary.evidence, 'transcript.tap'), 'utf8');
  assert.match(transcript, /fixture offline/);
  assert.doesNotMatch(transcript, /worker started/);
});

test('invalid cached engine prevents test startup and preserves failure evidence', t => {
  const options = fixture(t);
  options.env.GELDMACHER_DESIGN_ENGINE_CACHE_DIR = path.join(path.dirname(options.sourceRoot), 'broken');
  const { file } = inspectEngineCache(options.sourceRoot, { env: options.env });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, 'invalid');
  let started = false;
  const summary = verifyEngine({ ...options, run: () => { started = true; return { status: 0 }; } });
  checkEvidence(t, summary);
  assert.equal(started, false);
  assert.equal(summary.passed, false);
  assert.match(summary.error, /SHA-256 or size/);
  assert.match(fs.readFileSync(path.join(summary.evidence, 'transcript.tap'), 'utf8'), /SHA-256 or size/);
  assert.equal(fs.readFileSync(file, 'utf8'), 'invalid');
});

test('all verifier discovers nested tests once and preserves results after isolated-home cleanup', t => {
  const options = fixture(t, 'import assert from "node:assert/strict"; import fs from "node:fs"; fs.writeFileSync(process.env.HOME + "/sentinel", "isolated"); assert.ok(process.env.HOME.includes("design-engine-home-"));');
  const { sourceRoot } = options;
  assert.deepEqual(selectTests(sourceRoot, true), [path.join('tests', 'case.test.mjs'), path.join('tests', 'nested', 'other.test.mjs')]);
  const summary = verifyEngine(options);
  checkEvidence(t, summary);
  assert.equal(summary.passed, true);
  assert.equal(summary.mode, 'all');
  assert.equal(summary.tests.length, 2);
  assert.ok(summary.sourceHashes[path.join('tests', 'case.test.mjs')]);
});

test('verifier forwards real test failures and thrown process errors', t => {
  const options = fixture(t, 'throw new Error("deliberate failure")');
  for (const extra of [{}, { run: () => { throw new Error('process unavailable'); } }]) {
    const summary = verifyEngine({ ...options, ...extra });
    checkEvidence(t, summary);
    assert.equal(summary.passed, false);
    assert.match(fs.readFileSync(path.join(summary.evidence, 'transcript.tap'), 'utf8'), /deliberate failure|process unavailable/);
  }
});

test('verifier rejects source creation and deletion during an otherwise successful trial', t => {
  const options = fixture(t);
  const { sourceRoot } = options;
  const summary = verifyEngine({ ...options, run: () => {
    fs.unlinkSync(path.join(sourceRoot, 'tests/helper.mjs'));
    fs.writeFileSync(path.join(sourceRoot, 'tests/new.mjs'), '');
    return { status: 0, stdout: 'simulated trial' };
  } });
  checkEvidence(t, summary);
  assert.equal(summary.passed, false);
  assert.deepEqual(summary.changedDuringTrial, [path.join('tests', 'helper.mjs'), path.join('tests', 'new.mjs')]);
});
