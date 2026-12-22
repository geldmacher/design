import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { evaluatePluginHook } from '../hooks/impeccable-plugin-hook.mjs';
import { resolveEngine, startBackgroundEngineDownload } from '../src/impeccable-engine.mjs';

const pluginRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function project(enabled = null) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'geldmacher-design-hook-'));
  if (enabled !== null) {
    fs.mkdirSync(path.join(root, '.impeccable'), { recursive: true });
    fs.writeFileSync(path.join(root, '.impeccable', 'config.json'), `${JSON.stringify({ hook: { enabled } }, null, 2)}\n`);
  }
  return root;
}

function event(root, file, content) {
  return {
    hook_event_name: 'preToolUse',
    cwd: root,
    tool_name: 'Write',
    tool_input: { file_path: path.join(root, file), content },
  };
}

test('disabled hook allows UI changes without invoking the detector', (t) => {
  const root = project(false);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const result = evaluatePluginHook({ event: event(root, 'src/Card.html', '<div>ok</div>'), pluginRoot, runtime: () => assert.fail('Disabled hook must not invoke the runtime') });
  assert.deepEqual(result.payload, { permission: 'allow' });
});

test('active hook allows clean UI and blocks a known real detector finding', (t) => {
  resolveEngine(pluginRoot);
  const root = project(true);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const clean = evaluatePluginHook({
    event: event(root, 'src/Card.jsx', 'export default function Card() { return <section className="card">Hello</section>; }'),
    pluginRoot,
  });
  assert.equal(clean.payload.permission, 'allow');

  const bad = evaluatePluginHook({
    event: event(root, 'src/Card.html', '<style>.card { border-left: 4px solid #7c3aed; border-radius: 16px; }</style><div class="card">Hello</div>'),
    pluginRoot,
  });
  assert.equal(bad.payload.permission, 'deny');
  assert.match(bad.payload.user_message, /side-tab/);
});

test('empty-cache hook allows edits immediately and triggers one background download without restarting', (t) => {
  const root = project(true);
  const emptyCache = fs.mkdtempSync(path.join(os.tmpdir(), 'geldmacher-design-empty-cache-'));
  const blocker = path.join(emptyCache, 'file-blocker');
  fs.writeFileSync(blocker, 'not-a-dir');
  t.after(() => {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(emptyCache, { recursive: true, force: true });
  });

  const env = { ...process.env, GELDMACHER_DESIGN_ENGINE_CACHE_DIR: path.join(emptyCache, 'cache') };
  let spawnCalls = 0;
  const fakeSpawn = () => {
    spawnCalls += 1;
    return { pid: process.pid, unref() {} };
  };
  const backgroundDownload = (resolvedRoot, opts) => startBackgroundEngineDownload(resolvedRoot, { ...opts, spawnProcess: fakeSpawn });
  const badEdit = event(root, 'src/Card.html', '<style>.card { border-left: 4px solid #7c3aed; border-radius: 16px; }</style><div class="card">Hello</div>');

  const first = evaluatePluginHook({ event: badEdit, pluginRoot, env, backgroundDownload });
  assert.equal(first.payload.permission, 'allow');
  assert.equal(first.diagnostic, true);
  assert.match(first.payload.agent_message, /started downloading in the background/);
  assert.equal(spawnCalls, 1);

  const second = evaluatePluginHook({ event: badEdit, pluginRoot, env, backgroundDownload });
  const third = evaluatePluginHook({ event: badEdit, pluginRoot, env, backgroundDownload });
  assert.equal(second.payload.permission, 'allow');
  assert.equal(second.diagnostic, true);
  assert.match(second.payload.agent_message, /is still downloading in the background/);
  assert.equal(third.payload.permission, 'allow');
  assert.equal(third.diagnostic, true);
  assert.equal(spawnCalls, 1);

  // Unwritable cache fails open with an actionable remedy naming GELDMACHER_DESIGN_ENGINE_CACHE_DIR.
  const unwritable = evaluatePluginHook({
    event: badEdit,
    pluginRoot,
    env: { ...process.env, GELDMACHER_DESIGN_ENGINE_CACHE_DIR: path.join(blocker, 'cache') },
    backgroundDownload,
  });
  assert.equal(unwritable.payload.permission, 'allow');
  assert.equal(unwritable.diagnostic, true);
  assert.match(unwritable.payload.agent_message, /GELDMACHER_DESIGN_ENGINE_CACHE_DIR/);
});

test('a failed background download is reported on the next edit and retried', async (t) => {
  const root = project(true);
  const cache = fs.mkdtempSync(path.join(os.tmpdir(), 'geldmacher-design-failed-download-'));
  t.after(() => {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(cache, { recursive: true, force: true });
  });
  const offline = path.join(cache, 'offline.mjs');
  fs.writeFileSync(offline, "globalThis.fetch = async () => { throw new TypeError('fetch failed'); };\n");
  const env = { ...process.env, NODE_OPTIONS: `--import ${pathToFileURL(offline).href}`, GELDMACHER_DESIGN_ENGINE_CACHE_DIR: path.join(cache, 'engine') };
  let lockPath;
  const edit = async () => {
    const result = evaluatePluginHook({
      event: event(root, 'src/Clean.jsx', '<main>Hello</main>'),
      pluginRoot,
      env,
      backgroundDownload(...args) {
        const download = startBackgroundEngineDownload(...args);
        lockPath = download.lockPath;
        return download;
      },
    });
    for (let attempt = 0; fs.existsSync(lockPath) && attempt < 400; attempt += 1) await delay(25);
    assert.equal(fs.existsSync(lockPath), false, 'the failed download must release its lock');
    assert.equal(result.payload.permission, 'allow');
    return result.payload.agent_message;
  };

  assert.doesNotMatch(await edit(), /previous background download failed/);
  assert.match(await edit(), /started downloading.*previous background download failed: Failed to download Impeccable engine.*fetch failed.*Check network access/);
});

test('non-UI files are unaffected', (t) => {
  const root = project(true);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const result = evaluatePluginHook({ event: event(root, 'package.json', '{"name":"x"}'), pluginRoot });
  assert.equal(result.payload.permission, 'allow');
});

test('malformed config, missing runtime and direct install conflicts are diagnostic but non-blocking', (t) => {
  const malformed = project();
  const missing = project(true);
  const conflict = project(true);
  t.after(() => [malformed, missing, conflict].forEach((root) => fs.rmSync(root, { recursive: true, force: true })));
  fs.mkdirSync(path.join(malformed, '.impeccable'), { recursive: true });
  fs.writeFileSync(path.join(malformed, '.impeccable', 'config.json'), '{broken');
  fs.mkdirSync(path.join(conflict, '.cursor', 'skills', 'impeccable'), { recursive: true });

  for (const result of [
    evaluatePluginHook({ event: event(malformed, 'src/x.html', '<div/>'), pluginRoot }),
    evaluatePluginHook({ event: event(missing, 'src/x.html', '<div/>'), pluginRoot: missing }),
    evaluatePluginHook({ event: event(conflict, 'src/x.html', '<div/>'), pluginRoot }),
  ]) {
    assert.equal(result.payload.permission, 'allow');
    assert.equal(result.diagnostic, true);
  }
});
