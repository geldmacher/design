import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  DEFAULT_DOWNLOAD_TIMEOUT_MS,
  downloadAndInstallEngine,
  engineCachePath,
  engineCacheRelativePath,
  enginePlatformKey,
  enginePlatforms,
  ensureEngine,
  inspectEngineCache,
  readEnginePin,
  resolveEngine,
  resolveEngineCacheRoot,
  startBackgroundEngineDownload,
  validateEngine,
} from '../src/impeccable-engine.mjs';
import { runBundledImpeccable, impeccableRuntimeEnvironment } from '../src/impeccable-runtime.mjs';
import { readProjectContext } from '../src/project-context.mjs';
import { runDetectorScan } from '../src/detector-scan.mjs';
import { ACCOUNT_COMMAND_REFUSAL, LOCAL_ONLY_SAVE_NOTE, createTextLineFilter, projectEngineOutput, projectFindings, suppressUploadEnablement } from '../src/impeccable-plugin-commands.mjs';
import { evaluatePluginHook } from '../hooks/impeccable-plugin-hook.mjs';
import { evaluateCodexPluginHook } from '../hooks/impeccable-codex-hook.mjs';

const pluginRoot = path.resolve(import.meta.dirname, '..');
const pin = JSON.parse(fs.readFileSync(path.join(pluginRoot, 'upstream/impeccable.pin.json')));
const sharedEngineCache = resolveEngineCacheRoot();
function scratch(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'design engine '));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}
function write(root, relative, value) {
  const file = path.join(root, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, value);
  return file;
}
function inventory(root) {
  return fs.readdirSync(root, { recursive: true }).sort().filter((file) => fs.statSync(path.join(root, file)).isFile()).map((file) => [file, fs.readFileSync(path.join(root, file)).toString('base64')]);
}
function invoke(cwd, command, args = [], host = 'codex') {
  return runBundledImpeccable({ pluginRoot, cwd, command, args, host, timeout: 10000 });
}

test('windows launcher resolves node from PATH and not the working directory', () => {
  const overlay = fs.readFileSync(path.join(pluginRoot, 'overlays/skills/impeccable/scripts/impeccable.cmd'), 'utf8');
  const vendored = fs.readFileSync(path.join(pluginRoot, 'skills/impeccable/scripts/impeccable.cmd'), 'utf8');
  assert.equal(vendored, overlay);
  assert.match(overlay, /if not defined NoDefaultCurrentDirectoryInExePath set "cwd_guard=1"/);
  assert.match(overlay, /where \$PATH:node/);
  assert.match(overlay, /if defined cwd_guard set "NoDefaultCurrentDirectoryInExePath="/);
  assert.match(overlay, /"%node_bin%" "%DESIGN_LAUNCHER_ROOT%\\src\\impeccable-launcher\.mjs"/);
  assert.doesNotMatch(overlay, /^node /m);
});

test('pinned engine provenance, cache path resolution across OS conventions, and unsupported platforms', () => {
  const verifiedPin = readEnginePin(pluginRoot);
  assert.equal(verifiedPin.engine.version, pin.engine.version);
  for (const key of enginePlatforms) {
    assert.ok(verifiedPin.engine.assets[key]);
  }
  assert.equal(enginePlatformKey('win32', 'arm64'), 'windows-x64');
  assert.equal(enginePlatformKey('win32', 'arm'), 'windows-x64');
  assert.equal(enginePlatformKey('win32', 'x64'), 'windows-x64');
  assert.ok(enginePlatforms.includes(enginePlatformKey('win32', 'arm64')));
  assert.throws(() => resolveEngine(pluginRoot, { platform: 'freebsd', arch: 'x64', allowDownload: false }), /Unsupported Impeccable engine platform: freebsd-x64/);
  const broken = structuredClone(pin.engine);
  delete broken.assets['linux-arm64'];
  assert.throws(() => validateEngine(broken), /matrix/);

  // Explicit override takes precedence on every platform and rejects relative or NUL paths.
  assert.equal(
    resolveEngineCacheRoot({ platform: 'linux', env: { GELDMACHER_DESIGN_ENGINE_CACHE_DIR: '/custom/cache', XDG_CACHE_HOME: '/xdg' } }),
    '/custom/cache',
  );
  assert.equal(
    resolveEngineCacheRoot({ platform: 'win32', env: { GELDMACHER_DESIGN_ENGINE_CACHE_DIR: 'C:\\custom\\cache', LOCALAPPDATA: 'C:\\Users\\dev\\AppData\\Local' } }),
    'C:\\custom\\cache',
  );
  assert.throws(() => resolveEngineCacheRoot({ platform: 'linux', env: { GELDMACHER_DESIGN_ENGINE_CACHE_DIR: 'relative/cache' } }), /absolute path/);
  assert.throws(() => resolveEngineCacheRoot({ platform: 'linux', env: { GELDMACHER_DESIGN_ENGINE_CACHE_DIR: '/bad\0path' } }), /absolute path/);

  // OS and XDG conventions.
  assert.equal(
    resolveEngineCacheRoot({ platform: 'linux', env: { XDG_CACHE_HOME: '/tmp/xdg', HOME: '/home/dev' } }),
    '/tmp/xdg/geldmacher-design/impeccable-engine',
  );
  assert.equal(
    resolveEngineCacheRoot({ platform: 'linux', env: { HOME: '/home/dev' } }),
    '/home/dev/.cache/geldmacher-design/impeccable-engine',
  );
  assert.equal(
    resolveEngineCacheRoot({ platform: 'darwin', env: { HOME: '/Users/dev' } }),
    '/Users/dev/Library/Caches/geldmacher-design/impeccable-engine',
  );
  assert.equal(
    resolveEngineCacheRoot({ platform: 'darwin', env: { XDG_CACHE_HOME: '/Users/dev/.xdg', HOME: '/Users/dev' } }),
    '/Users/dev/.xdg/geldmacher-design/impeccable-engine',
  );
  assert.equal(
    resolveEngineCacheRoot({ platform: 'win32', env: { LOCALAPPDATA: 'C:\\Users\\dev\\AppData\\Local', USERPROFILE: 'C:\\Users\\dev' } }),
    'C:\\Users\\dev\\AppData\\Local\\geldmacher-design\\Cache\\impeccable-engine',
  );
  assert.equal(
    resolveEngineCacheRoot({ platform: 'win32', env: { USERPROFILE: 'C:\\Users\\dev' } }),
    'C:\\Users\\dev\\AppData\\Local\\geldmacher-design\\Cache\\impeccable-engine',
  );

  // Windows .exe binary naming and cache layout.
  const winPath = engineCachePath(pluginRoot, {
    platform: 'win32',
    arch: 'x64',
    env: { LOCALAPPDATA: 'C:\\Users\\dev\\AppData\\Local' },
  });
  assert.equal(winPath, `C:\\Users\\dev\\AppData\\Local\\geldmacher-design\\Cache\\impeccable-engine\\${pin.engine.tag}\\windows-x64\\impeccable.exe`);
});

function syntheticPluginWithAsset(t, platformKey, bytes) {
  const root = scratch(t);
  const customPin = structuredClone(pin);
  customPin.engine.assets[platformKey] = {
    ...customPin.engine.assets[platformKey],
    sha256: createHash('sha256').update(bytes).digest('hex'),
    size: bytes.length,
  };
  write(root, 'upstream/impeccable.pin.json', JSON.stringify(customPin));
  return { root, customPin, asset: customPin.engine.assets[platformKey] };
}

test('on-demand download verifies SHA-256 over HTTPS redirects, installs atomically, and reuses cache offline', async (t) => {
  const key = enginePlatformKey();
  const payload = Buffer.from('#!/bin/sh\necho "impeccable-engine synthetic"\n');
  const { root, customPin, asset } = syntheticPluginWithAsset(t, key, payload);
  const cacheRoot = path.join(scratch(t), 'cache');
  const requested = [];

  const fetchImpl = async (url, init) => {
    requested.push({ url, redirect: init.redirect, ua: init.headers?.['User-Agent'] });
    if (url === asset.url) {
      return new Response(null, { status: 302, headers: { location: 'https://objects.githubusercontent.com/pinned-binary' } });
    }
    assert.equal(url, 'https://objects.githubusercontent.com/pinned-binary');
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(payload.subarray(0, 12));
        controller.enqueue(payload.subarray(12));
        controller.close();
      },
    });
    return new Response(stream, { status: 200, headers: { 'content-length': String(payload.length) } });
  };

  const first = await ensureEngine(root, { cacheRoot, fetchImpl });
  assert.equal(first.downloaded, true);
  assert.equal(first.platform, key);
  assert.equal(first.engineVersion, customPin.engine.version);
  assert.equal(first.cacheRelative, engineCacheRelativePath(customPin.engine.tag, key));
  assert.equal(requested.length, 2);
  assert.equal(requested[0].redirect, 'manual');
  assert.deepEqual(fs.readFileSync(first.file), payload);
  if (process.platform !== 'win32') {
    assert.ok(fs.statSync(first.file).mode & 0o111, 'installed POSIX engine must be executable');
  }
  const leftoverTmp = fs.readdirSync(path.dirname(first.file)).filter((name) => name.endsWith('.tmp'));
  assert.deepEqual(leftoverTmp, []);

  // Second call hits cache with zero network access.
  const second = await ensureEngine(root, {
    cacheRoot,
    fetchImpl: async () => { throw new Error('network must not be called on cache hit'); },
  });
  assert.equal(second.downloaded, false);
  assert.equal(second.file, first.file);

  // Windows .exe target installs under windows-x64/impeccable.exe.
  const winPayload = Buffer.from('MZ-synthetic-windows-engine');
  const winFixture = syntheticPluginWithAsset(t, 'windows-x64', winPayload);
  const winCache = path.join(scratch(t), 'win-cache');
  const winResult = await downloadAndInstallEngine({
    root: winFixture.root,
    platform: 'win32',
    arch: 'x64',
    cacheRoot: winCache,
    fetchImpl: async () => new Response(winPayload, { status: 200, headers: { 'content-length': String(winPayload.length) } }),
  });
  assert.equal(path.basename(winResult.file), 'impeccable.exe');
  assert.deepEqual(fs.readFileSync(winResult.file), winPayload);
});

test('a short cache write never publishes a truncated engine and a stalled write leaves a retryable cache', async (t) => {
  const payload = Buffer.from('synthetic engine payload');
  const { root } = syntheticPluginWithAsset(t, enginePlatformKey(), payload);
  const cacheRoot = scratch(t);
  const options = { root, cacheRoot, fetchImpl: async () => new Response(payload) };
  const writeSync = fs.writeSync;
  let stalled = true;
  t.mock.method(fs, 'writeSync', (fd, buffer, offset = 0, length = buffer.length - offset) => {
    if (stalled) return 0;
    return writeSync(fd, buffer, offset, Math.min(3, length));
  });

  await assert.rejects(downloadAndInstallEngine(options), /Cannot write.*no progress/);
  const file = engineCachePath(root, { cacheRoot });
  assert.deepEqual(fs.readdirSync(path.dirname(file)), []);
  stalled = false;
  const result = await downloadAndInstallEngine(options);
  assert.deepEqual(fs.readFileSync(result.file), payload);
  assert.equal(inspectEngineCache(root, { cacheRoot }).state, 'ready');
});

test('concurrent on-demand downloads over real HTTP streaming converge atomically without corruption', async (t) => {
  const key = enginePlatformKey();
  const payload = Buffer.alloc(64 * 1024, 0x42);
  const { root, asset } = syntheticPluginWithAsset(t, key, payload);
  const cacheRoot = path.join(scratch(t), 'concurrent-cache');
  let requests = 0;

  const server = http.createServer((req, res) => {
    requests += 1;
    res.writeHead(200, { 'content-length': String(payload.length) });
    res.write(payload.subarray(0, 16 * 1024));
    setTimeout(() => {
      res.end(payload.subarray(16 * 1024));
    }, 25);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const { port } = server.address();

  const fetchImpl = (url, init) => {
    assert.equal(url, asset.url);
    return fetch(`http://127.0.0.1:${port}/asset`, init);
  };

  const results = await Promise.all(
    Array.from({ length: 4 }, () => ensureEngine(root, { cacheRoot, fetchImpl })),
  );
  assert.ok(requests >= 1);
  const expectedFile = results[0].file;
  for (const item of results) {
    assert.equal(item.file, expectedFile);
    assert.deepEqual(fs.readFileSync(item.file), payload);
  }
  const filesInDir = fs.readdirSync(path.dirname(expectedFile));
  assert.deepEqual(filesInDir, [path.basename(expectedFile)]);
});

test('on-demand download and cache fail closed on checksum, size, HTTP, offline, timeout, redirect, permission, and symlink errors', async (t) => {
  const key = enginePlatformKey();
  const payload = Buffer.from('expected-engine-binary-content');
  const { root, customPin, asset } = syntheticPluginWithAsset(t, key, payload);

  // Cold cache with automatic download disabled.
  const emptyCache = path.join(scratch(t), 'empty');
  assert.throws(() => resolveEngine(root, { cacheRoot: emptyCache, allowDownload: false }), /not cached/);

  // SHA-256 mismatch (same length, wrong bytes) fails closed and leaves no temp or final file.
  const badHashCache = path.join(scratch(t), 'bad-hash');
  const wrongBytes = Buffer.from('X'.repeat(payload.length));
  await assert.rejects(
    ensureEngine(root, { cacheRoot: badHashCache, fetchImpl: async () => new Response(wrongBytes, { status: 200 }) }),
    /SHA-256 mismatch/,
  );
  assert.equal(fs.existsSync(path.join(badHashCache, engineCacheRelativePath(customPin.engine.tag, key))), false);
  const badHashDir = path.join(badHashCache, customPin.engine.tag, key);
  assert.deepEqual(fs.existsSync(badHashDir) ? fs.readdirSync(badHashDir) : [], []);

  // Oversized stream aborts without installing.
  const oversizeCache = path.join(scratch(t), 'oversize');
  const tooBig = Buffer.from('Z'.repeat(payload.length + 10));
  await assert.rejects(
    ensureEngine(root, { cacheRoot: oversizeCache, fetchImpl: async () => new Response(tooBig, { status: 200 }) }),
    /exceeded expected size/,
  );
  assert.equal(fs.existsSync(path.join(oversizeCache, engineCacheRelativePath(customPin.engine.tag, key))), false);

  // Truncated body fails closed.
  const shortCache = path.join(scratch(t), 'short');
  await assert.rejects(
    ensureEngine(root, { cacheRoot: shortCache, fetchImpl: async () => new Response(payload.subarray(0, 4), { status: 200 }) }),
    /size mismatch/,
  );

  // Mismatched Content-Length header rejects immediately.
  const badLengthCache = path.join(scratch(t), 'bad-length');
  await assert.rejects(
    ensureEngine(root, {
      cacheRoot: badLengthCache,
      fetchImpl: async () => new Response(payload, { status: 200, headers: { 'content-length': '999999' } }),
    }),
    /size mismatch/,
  );

  // HTTP 404 surfaces actionable error with URL and status.
  await assert.rejects(
    ensureEngine(root, {
      cacheRoot: path.join(scratch(t), 'http-404'),
      fetchImpl: async () => new Response('not found', { status: 404, statusText: 'Not Found' }),
    }),
    new RegExp(`HTTP 404.*${key}|${key}.*HTTP 404`),
  );

  // Non-HTTPS redirect downgrade is refused.
  await assert.rejects(
    ensureEngine(root, {
      cacheRoot: path.join(scratch(t), 'downgrade'),
      fetchImpl: async () => new Response(null, { status: 302, headers: { location: 'http://insecure.example/binary' } }),
    }),
    /non-HTTPS/,
  );

  // Too many redirects fail closed.
  await assert.rejects(
    ensureEngine(root, {
      cacheRoot: path.join(scratch(t), 'redirect-loop'),
      fetchImpl: async () => new Response(null, { status: 302, headers: { location: asset.url } }),
    }),
    /Too many redirects/,
  );

  // Offline / network failure surfaces actionable error.
  await assert.rejects(
    ensureEngine(root, {
      cacheRoot: path.join(scratch(t), 'offline'),
      fetchImpl: async () => { throw new TypeError('fetch failed'); },
    }),
    /Failed to download Impeccable engine.*fetch failed.*Check network access/,
  );

  // Timeout surfaces actionable timeout error.
  await assert.rejects(
    ensureEngine(root, {
      cacheRoot: path.join(scratch(t), 'timeout'),
      timeoutMs: 50,
      fetchImpl: (_url, { signal }) => new Promise((_resolve, reject) => {
        const keepAlive = setTimeout(() => reject(new Error('timeout did not fire')), 5000);
        signal.addEventListener('abort', () => {
          clearTimeout(keepAlive);
          reject(signal.reason);
        }, { once: true });
      }),
    }),
    /Timed out/,
  );

  // Existing tampered, non-executable, and symlinked cached binaries fail closed without downloading.
  const tamperedCache = path.join(scratch(t), 'tampered');
  const cachedFile = write(tamperedCache, engineCacheRelativePath(customPin.engine.tag, key), 'modified');
  assert.throws(() => resolveEngine(root, { cacheRoot: tamperedCache }), /SHA-256 or size/);

  fs.writeFileSync(cachedFile, payload);
  if (process.platform !== 'win32') {
    fs.chmodSync(cachedFile, 0o644);
    assert.throws(() => resolveEngine(root, { cacheRoot: tamperedCache }), /not executable/);
  }
  const outsideTarget = write(scratch(t), 'outside-bin', payload);
  fs.rmSync(cachedFile);
  fs.symlinkSync(outsideTarget, cachedFile);
  assert.throws(() => resolveEngine(root, { cacheRoot: tamperedCache }), /symlink/);

  // Symlinked cache root fails closed.
  const symlinkRoot = path.join(scratch(t), 'link-cache');
  fs.symlinkSync(scratch(t), symlinkRoot, 'dir');
  assert.throws(() => resolveEngine(root, { cacheRoot: symlinkRoot, allowDownload: false }), /symlink/);
});

test('download timeout defaults to 60s independently of status, diagnose, and detect engine timeouts', async (t) => {
  assert.equal(DEFAULT_DOWNLOAD_TIMEOUT_MS, 60_000);
  const cwd = scratch(t);
  write(cwd, 'index.html', '<main>Hello</main>\n');
  const observed = [];

  const captureRuntime = (options) => runBundledImpeccable({
    ...options,
    resolve(root, resolveOptions) {
      observed.push({
        command: options.command || options.scriptId,
        engineTimeout: options.timeout,
        downloadTimeoutMs: resolveOptions.downloadTimeoutMs,
      });
      return resolveEngine(root, { cacheRoot: sharedEngineCache, allowDownload: true, downloadTimeoutMs: resolveOptions.downloadTimeoutMs });
    },
    spawn() {
      return {
        status: 0,
        stdout: options.scriptId === 'detect'
          ? '[]'
          : JSON.stringify({
            projectRoot: fs.realpathSync(cwd),
            repoRoot: fs.realpathSync(cwd),
            productPath: null,
            designPath: null,
            workspaces: [],
            findings: [],
          }),
        stderr: '',
      };
    },
  });

  const ctx = readProjectContext({ projectRoot: cwd, pluginRoot, host: 'codex', runtime: captureRuntime });
  assert.equal(ctx.status, 'available');
  const scan = runDetectorScan({ projectRoot: cwd, targets: ['index.html'], pluginRoot, host: 'codex', runtime: captureRuntime });
  assert.equal(scan.exitCode, 0);
  assert.equal(scan.envelope.status, 'no-findings');

  assert.equal(observed.length, 2);
  assert.equal(observed[0].command, 'doctor');
  assert.equal(observed[0].engineTimeout, 10_000);
  assert.equal(observed[0].downloadTimeoutMs, 60_000);
  assert.equal(observed[1].command, 'detect');
  assert.equal(observed[1].engineTimeout, 30_000);
  assert.equal(observed[1].downloadTimeoutMs, 60_000);

  // A throttled download slower than a tight engine execution timeout still succeeds on an empty cache.
  const key = enginePlatformKey();
  const payload = Buffer.alloc(16 * 1024, 0x61);
  const { root, asset } = syntheticPluginWithAsset(t, key, payload);
  const emptyCache = path.join(scratch(t), 'throttled-empty-cache');
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { 'content-length': String(payload.length) });
    res.write(payload.subarray(0, 4096));
    setTimeout(() => res.write(payload.subarray(4096, 8192)), 120);
    setTimeout(() => res.end(payload.subarray(8192)), 260);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const { port } = server.address();

  const installed = await ensureEngine(root, {
    cacheRoot: emptyCache,
    timeoutMs: 5000,
    fetchImpl: (url, init) => {
      assert.equal(url, asset.url);
      return fetch(`http://127.0.0.1:${port}/throttled`, init);
    },
  });
  assert.equal(installed.downloaded, true);
  assert.deepEqual(fs.readFileSync(installed.file), payload);
});

test('mid-download disconnect and unwritable cache report engine, URL or path, and remedy', async (t) => {
  const key = enginePlatformKey();
  const payload = Buffer.alloc(64 * 1024, 0x55);
  const { root, customPin, asset } = syntheticPluginWithAsset(t, key, payload);

  // Real socket drop mid-body (produces undici TypeError: terminated).
  const dropServer = http.createServer((req, res) => {
    res.writeHead(200, { 'content-length': String(payload.length) });
    res.write(payload.subarray(0, 8192));
    setTimeout(() => {
      req.socket.destroy();
    }, 20);
  });
  await new Promise((resolve) => dropServer.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => dropServer.close(resolve)));
  const { port } = dropServer.address();

  const disconnectCache = path.join(scratch(t), 'disconnect-cache');
  await assert.rejects(
    ensureEngine(root, {
      cacheRoot: disconnectCache,
      fetchImpl: (url, init) => {
        assert.equal(url, asset.url);
        return fetch(`http://127.0.0.1:${port}/drop`, init);
      },
    }),
    (error) => {
      assert.match(error.message, new RegExp(customPin.engine.tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
      assert.match(error.message, new RegExp(key));
      assert.match(error.message, new RegExp(asset.url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
      assert.match(error.message, /interrupted|terminated|closed|premature|aborted/i);
      assert.match(error.message, /GELDMACHER_DESIGN_ENGINE_CACHE_DIR/);
      return true;
    },
  );
  const disconnectDir = path.join(disconnectCache, customPin.engine.tag, key);
  assert.deepEqual(fs.existsSync(disconnectDir) ? fs.readdirSync(disconnectDir) : [], []);

  // Unwritable cache root: regular file blocking directory creation (cross-platform).
  const blockerFile = write(scratch(t), 'cache-blocker', 'not-a-directory');
  const blockedCache = path.join(blockerFile, 'impeccable-engine');
  await assert.rejects(
    ensureEngine(root, {
      cacheRoot: blockedCache,
      fetchImpl: async () => new Response(payload, { status: 200, headers: { 'content-length': String(payload.length) } }),
    }),
    (error) => {
      assert.match(error.message, new RegExp(customPin.engine.tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
      assert.match(error.message, new RegExp(key));
      assert.ok(error.message.includes(blockedCache), `expected cache path in error: ${error.message}`);
      assert.match(error.message, /GELDMACHER_DESIGN_ENGINE_CACHE_DIR/);
      return true;
    },
  );

  // Unwritable cache directory via POSIX read-only permissions (EACCES).
  if (process.platform !== 'win32' && typeof process.getuid === 'function' && process.getuid() !== 0) {
    const readOnlyDir = path.join(scratch(t), 'readonly-cache');
    fs.mkdirSync(readOnlyDir, { recursive: true });
    fs.chmodSync(readOnlyDir, 0o555);
    try {
      await assert.rejects(
        ensureEngine(root, {
          cacheRoot: readOnlyDir,
          fetchImpl: async () => new Response(payload, { status: 200, headers: { 'content-length': String(payload.length) } }),
        }),
        (error) => {
          assert.match(error.message, new RegExp(customPin.engine.tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
          assert.match(error.message, new RegExp(key));
          assert.ok(error.message.includes(readOnlyDir), `expected read-only cache path in error: ${error.message}`);
          assert.match(error.message, /EACCES|EPERM/);
          assert.match(error.message, /GELDMACHER_DESIGN_ENGINE_CACHE_DIR/);
          return true;
        },
      );
    } finally {
      fs.chmodSync(readOnlyDir, 0o755);
    }
  }
});

test('a stalled lock write never spawns a download and leaves the cache retryable', (t) => {
  const cacheRoot = scratch(t);
  const spawnProcess = t.mock.fn(() => ({ pid: process.pid }));
  const start = () => startBackgroundEngineDownload(pluginRoot, { cacheRoot, spawnProcess });
  const writeSync = fs.writeSync;
  for (const limit of [0, 3]) {
    let remaining = limit;
    const stalled = t.mock.method(fs, 'writeSync', (fd, buffer, offset = 0) => {
      if (!remaining) return 0;
      const written = writeSync(fd, Buffer.from(buffer), offset, remaining);
      remaining -= written;
      return written;
    });
    assert.throws(start, /Cannot write.*\.download\.lock.*no progress/);
    assert.equal(spawnProcess.mock.callCount(), 0);
    assert.deepEqual(fs.readdirSync(path.dirname(engineCachePath(pluginRoot, { cacheRoot }))), []);
    stalled.mock.restore();
  }
  assert.equal(start().started, true);
  assert.equal(spawnProcess.mock.callCount(), 1);
});

test('short lock writes keep one background download during and after initialization', (t) => {
  const cacheRoot = scratch(t);
  const spawnProcess = t.mock.fn(() => ({ pid: process.pid }));
  const start = () => startBackgroundEngineDownload(pluginRoot, { cacheRoot, spawnProcess });
  const writeSync = fs.writeSync;
  let checkedDuringWrite = false;
  t.mock.method(fs, 'writeSync', (fd, buffer, offset = 0, length = buffer.length - offset) => {
    const written = writeSync(fd, Buffer.from(buffer), offset, Math.min(3, length));
    if (!checkedDuringWrite) {
      checkedDuringWrite = true;
      assert.equal(start().inProgress, true);
    }
    return written;
  });
  const first = start();
  assert.equal(first.started, true);
  assert.equal(checkedDuringWrite, true);
  const lock = JSON.parse(fs.readFileSync(first.lockPath, 'utf8'));
  assert.equal(lock.token, spawnProcess.mock.calls[0].arguments[1].at(-1));
  assert.equal(start().inProgress, true);
  assert.equal(spawnProcess.mock.callCount(), 1);
});

test('background engine download uses a single-flight lock, avoids duplicate spawns, and recovers from stale locks', (t) => {
  const cacheRoot = path.join(scratch(t), 'bg-cache');
  const spawned = [];
  const fakeSpawn = (file, args, options) => {
    spawned.push({ file, args, options });
    return { pid: process.pid, unref() {} };
  };

  assert.equal(inspectEngineCache(pluginRoot, { cacheRoot }).state, 'missing');

  const first = startBackgroundEngineDownload(pluginRoot, { cacheRoot, spawnProcess: fakeSpawn });
  assert.equal(first.ready, false);
  assert.equal(first.started, true);
  assert.equal(first.inProgress, false);
  assert.equal(spawned.length, 1);
  assert.equal(spawned[0].args[1], '--fetch-locked');
  assert.equal(spawned[0].options.detached, true);
  assert.equal(fs.existsSync(first.lockPath), true);

  // Subsequent calls while the lock PID is alive do not spawn another download.
  const second = startBackgroundEngineDownload(pluginRoot, { cacheRoot, spawnProcess: fakeSpawn });
  const third = startBackgroundEngineDownload(pluginRoot, { cacheRoot, spawnProcess: fakeSpawn });
  assert.equal(second.started, false);
  assert.equal(second.inProgress, true);
  assert.equal(third.started, false);
  assert.equal(third.inProgress, true);
  assert.equal(spawned.length, 1);

  // Dead PID / stale lock is recovered automatically on the next call.
  fs.writeFileSync(first.lockPath, JSON.stringify({ pid: 999_999_999, startedAt: Date.now() - 60_000, token: 'stale' }));
  const recovered = startBackgroundEngineDownload(pluginRoot, { cacheRoot, spawnProcess: fakeSpawn });
  assert.equal(recovered.started, true);
  assert.equal(recovered.inProgress, false);
  assert.equal(spawned.length, 2);

  // An interrupted writer must not hold the lock beyond the startup grace.
  fs.writeFileSync(first.lockPath, '{"p');
  const stale = new Date(Date.now() - 60_000);
  fs.utimesSync(first.lockPath, stale, stale);
  assert.equal(startBackgroundEngineDownload(pluginRoot, { cacheRoot, spawnProcess: fakeSpawn }).started, true);
  assert.equal(spawned.length, 3);

  // Spawn failure cleans up the lockfile and surfaces an error.
  fs.rmSync(first.lockPath, { force: true });
  assert.throws(
    () => startBackgroundEngineDownload(pluginRoot, { cacheRoot, spawnProcess: () => { throw new Error('spawn failed'); } }),
    /spawn failed/,
  );
  assert.equal(fs.existsSync(first.lockPath), false);

  // Unwritable cache root surfaces an actionable error naming GELDMACHER_DESIGN_ENGINE_CACHE_DIR.
  const blocker = write(scratch(t), 'bg-blocker', 'file');
  assert.throws(
    () => startBackgroundEngineDownload(pluginRoot, { cacheRoot: path.join(blocker, 'cache'), spawnProcess: fakeSpawn }),
    /GELDMACHER_DESIGN_ENGINE_CACHE_DIR/,
  );
});

test('runtime overrides cannot replace binary, provider, skill root, update policy or cache destination', (t) => {
  const cwd = scratch(t);
  let observed;
  const result = runBundledImpeccable({ pluginRoot, cwd, host: 'codex', command: 'engine-probe',
    env: { GELDMACHER_DESIGN_ENGINE_CACHE_DIR: sharedEngineCache, IMPECCABLE_BIN: '/outside/engine', IMPECCABLE_PROVIDER_ID: 'cursor', IMPECCABLE_SKILL_DIR: '/outside', IMPECCABLE_NO_UPDATE_CHECK: '0', IMPECCABLE_NO_TELEMETRY: '0', IMPECCABLE_NO_TASTE: '0', IMPECCABLE_NO_SIGN_IN_OFFER: '0', IMPECCABLE_PRO: 'on', IMPECCABLE_CACHE_ROOT: '/outside' },
    extraEnv: { IMPECCABLE_NO_ENGINE_CONSOLIDATION: '', IMPECCABLE_NO_PATH_PROBE: '0' },
    spawn(file, args, options) { observed = { file, args, options }; return { status: 0, stdout: 'probe', stderr: '' }; } });
  assert.equal(result.status, 0);
  assert.equal(observed.file, resolveEngine(pluginRoot).file);
  assert.equal(observed.options.shell, false);
  assert.equal(observed.options.env.IMPECCABLE_BIN, undefined);
  assert.equal(observed.options.env.IMPECCABLE_CACHE_ROOT, undefined);
  assert.equal(observed.options.env.IMPECCABLE_PROVIDER_ID, 'codex');
  assert.equal(observed.options.env.IMPECCABLE_NO_UPDATE_CHECK, '1');
  assert.equal(observed.options.env.IMPECCABLE_NO_TELEMETRY, '1');
  assert.equal(observed.options.env.IMPECCABLE_NO_TASTE, '1');
  assert.equal(observed.options.env.IMPECCABLE_NO_SWITCH_SYNC, '1');
  assert.equal(observed.options.env.IMPECCABLE_NO_SIGN_IN_OFFER, '1');
  assert.equal(observed.options.env.IMPECCABLE_PRO, 'off');
  assert.equal(observed.options.env.IMPECCABLE_NO_ENGINE_CONSOLIDATION, '1');
  assert.equal(observed.options.env.IMPECCABLE_NO_PATH_PROBE, '1');
  assert.equal(observed.options.env.IMPECCABLE_SKILL_DIR, path.join(pluginRoot, 'skills/impeccable'));
});

test('status and diagnose leave the user home and standalone engines untouched outside CI', (t) => {
  const root = scratch(t);
  const cwd = path.join(root, 'app');
  const home = path.join(root, 'home');
  const bin = path.join(root, 'standalone');
  fs.mkdirSync(cwd);
  fs.mkdirSync(home);
  fs.mkdirSync(bin);
  if (process.platform !== 'win32') {
    const executable = write(bin, 'impeccable', '#!/bin/sh\nprintf probe > "$0.called"\necho "impeccable-engine 0.1.42"\n');
    fs.chmodSync(executable, 0o755);
  }
  const env = {
    ...process.env, HOME: home, USERPROFILE: home, CODEX_HOME: path.join(home, '.codex'),
    GELDMACHER_DESIGN_ENGINE_CACHE_DIR: sharedEngineCache,
    IMPECCABLE_HOME: path.join(home, '.impeccable'), PATH: bin,
    IMPECCABLE_UPDATE_CACHE: path.join(home, 'updates.json'),
    IMPECCABLE_NO_ENGINE_CONSOLIDATION: '', IMPECCABLE_NO_PATH_PROBE: '0',
  };
  // GitHub Actions normally suppresses automatic engine consolidation on macOS.
  delete env.CI;
  const cli = path.join(pluginRoot, 'skills/design/scripts/design-cli.mjs');
  for (const host of ['cursor', 'codex']) {
    if (host === 'codex') write(home, '.impeccable/settings.json', '{}\n');
    const before = inventory(root);
    for (const args of [['status'], ['diagnose', '--compact']]) {
      const child = spawnSync(process.execPath, [cli, '--host', host, ...args, '--json'],
        { cwd, env, encoding: 'utf8', timeout: 10000 });
      assert.equal(child.status, 0, child.stderr);
      const { readiness } = JSON.parse(child.stdout);
      assert.ok(readiness.findings.some(item => item.id === 'product-context-missing'));
      assert.equal(readiness.findings.some(item => item.id === 'stale-path-binary'), false);
      assert.deepEqual(inventory(root), before, `${host} ${args[0]} wrote files or probed another engine`);
    }
  }
});

test('--version reports the bundled skill and engine despite an inherited CLI version', (t) => {
  const cwd = scratch(t);
  const launcher = path.join(pluginRoot, 'src/impeccable-launcher.mjs');
  const env = {
    ...process.env, HOME: cwd, USERPROFILE: cwd, IMPECCABLE_HOST: 'codex',
    GELDMACHER_DESIGN_ENGINE_CACHE_DIR: sharedEngineCache, IMPECCABLE_CLI_VERSION: '1.2.3',
  };
  const expected = `impeccable ${pin.version} (engine ${pin.engine.version})\n`;
  const streamed = spawnSync(process.execPath, [launcher, '--version'], { cwd, env, encoding: 'utf8', timeout: 10000 });
  assert.equal(streamed.status, 0, streamed.stderr);
  assert.equal(streamed.stdout, expected);
  assert.equal(runBundledImpeccable({ pluginRoot, cwd, command: '-v', host: 'cursor', env, timeout: 10000 }).stdout, expected);
});

test('a standalone engine takeover notice stays out of bundled engine diagnostics', (t) => {
  const root = scratch(t);
  const cwd = path.join(root, 'app');
  const home = path.join(root, 'home');
  write(cwd, 'index.html', '<!doctype html><html><body><p>Hello</p></body></html>\n');
  const stamp = write(home, '.impeccable/bin/.engine-announced', '0.0.1\n');
  const env = {
    ...process.env, HOME: home, USERPROFILE: home, IMPECCABLE_HOST: 'codex',
    IMPECCABLE_HOME: path.join(home, '.impeccable'), GELDMACHER_DESIGN_ENGINE_CACHE_DIR: sharedEngineCache,
  };
  const notice = /Impeccable's engine is now/;
  const engine = resolveEngine(pluginRoot, { env, allowDownload: false });
  const raw = spawnSync(engine.file, ['detect', 'index.html', '--json'], {
    cwd, env: impeccableRuntimeEnvironment('codex', pluginRoot, env), encoding: 'utf8', timeout: 10000,
  });
  assert.ok([0, 2].includes(raw.status), raw.stderr);
  // Upstream cross-builds linux-arm64 without IMPECCABLE_RELEASE_BUILD, so that binary never emits the notice.
  if (engine.platform !== 'linux-arm64') assert.match(raw.stderr, notice);

  const line = "Impeccable's engine is now 0.1.56 (was 0.1.55). Agents already running keep 0.1.55 until they restart.\n";
  const injected = runBundledImpeccable({ pluginRoot, cwd, command: 'detect', host: 'cursor', env,
    spawn: () => ({ status: 0, stdout: '[]\n', stderr: `${line}kept\n` }) });
  assert.equal(injected.stderr, 'kept\n');
  let filtered = '';
  const filter = createTextLineFilter((chunk) => { filtered += chunk; });
  filter.push(`${line}kept\n`);
  filter.finish();
  assert.equal(filtered, 'kept\n');

  fs.writeFileSync(stamp, '0.0.1\n');
  const launcher = path.join(pluginRoot, 'src/impeccable-launcher.mjs');
  const streamed = spawnSync(process.execPath, [launcher, 'detect', 'index.html', '--json'], { cwd, env, encoding: 'utf8', timeout: 10000 });
  assert.ok([0, 2].includes(streamed.status), streamed.stderr);
  assert.doesNotMatch(streamed.stderr, notice);

  fs.writeFileSync(stamp, '0.0.1\n');
  const doctor = runBundledImpeccable({ pluginRoot, cwd, command: 'doctor', host: 'cursor', env, timeout: 10000 });
  assert.equal(doctor.status, 0, doctor.error || doctor.stderr);
  assert.doesNotMatch(doctor.stderr, notice);
});

test('named world commands preserve local design files even with --print', (t) => {
  const cwd = scratch(t);
  const home = path.join(cwd, 'home');
  fs.mkdirSync(home);
  write(cwd, 'DESIGN.md', '---\nworld: "existing"\n---\n# Local design\n');
  write(cwd, '.impeccable/design.json', '{"seededFrom":"existing"}\n');
  const before = inventory(cwd);
  const launcher = path.join(pluginRoot, 'src/impeccable-launcher.mjs');
  for (const args of [[], ['--print']]) {
    const child = spawnSync(process.execPath, [launcher, 'world', 'different', ...args], {
      cwd, env: { ...process.env, HOME: home, USERPROFILE: home, GELDMACHER_DESIGN_ENGINE_CACHE_DIR: sharedEngineCache }, encoding: 'utf8', timeout: 5000,
    });
    assert.equal(child.status, 1, child.stderr);
    assert.equal(child.stderr, `${ACCOUNT_COMMAND_REFUSAL}\n`);
    assert.equal(child.stdout, '');
    assert.deepEqual(inventory(cwd), before);
  }
});

test('bundled engine refuses account sign-in and hides its upload commands', (t) => {
  const cwd = scratch(t);
  const launcher = path.join(pluginRoot, 'src/impeccable-launcher.mjs');
  const home = path.join(cwd, 'home');
  fs.mkdirSync(home);
  const env = { ...process.env, HOME: home, USERPROFILE: home, GELDMACHER_DESIGN_ENGINE_CACHE_DIR: sharedEngineCache };
  for (const command of ['login', 'health', 'design-refresh', 'design-file-refresh', 'critiques', 'setup', 'pro', 'pro-refresh', 'sign-in-offer-refresh', 'plan-refresh', 'world', 'walkthrough', 'loop', 'taste', 'taste-refresh', 'status', 'switches', 'switches-refresh', 'agent-lines', 'agent-lines-refresh', 'uploads', 'mcp', 'critique-frames', 'journeys', 'try', '--local', '--staging']) {
    const extra = command === '--local' ? ['login'] : command === '--staging' ? ['context'] : [];
    const refused = spawnSync(process.execPath, [launcher, command, ...extra], { cwd, encoding: 'utf8', timeout: 5000, env });
    assert.equal(refused.status, 1, refused.stderr);
    assert.equal(refused.stdout, '');
    assert.equal(refused.stderr, `${ACCOUNT_COMMAND_REFUSAL}\n`);
  }
  const help = [
    'Usage: impeccable <command> [options]',
    '  detect [file-or-dir-or-url...]   Scan for UI anti-patterns',
    '  login                            Sign in to your Impeccable account',
    '  logout                           Sign out on this machine',
    '  taste                            Read your taste for the kind of work (--focus web|slides|motion)',
    '  whoami                           Show the signed-in account and whether it includes Pro rules',
    '  health on|off|forget|status      Save each full scan\'s counts to your account, or stop and delete them',
    '  walkthrough <recording>          Turn a screen recording into a Needs you walkthrough (MP4, poster, chapters)',
    '  world <id> [--print]             Seed this project\'s DESIGN.md from a world in the Impeccable catalog',
    '  status                           Show what Impeccable is connected to for you, and the one next step',
    '  switches [--catalog]             Read or write account switches in user rule files',
    '  uploads                          Choose which kinds of work this machine sends',
    '  mcp                              Start the account MCP server',
    '  context                          Read project context and task-focused taste',
    '  telemetry off|on|status          Turn the roll API\'s anonymous usage data off or on, or show it',
    '',
  ].join('\n');
  const projected = projectEngineOutput({ command: '--help', stdout: help, host: 'codex', cwd });
  assert.match(projected, /detect \[file-or-dir-or-url\.\.\.\]/);
  assert.match(projected, /telemetry off\|on\|status/);
  assert.match(projected, /task-focused taste/);
  assert.doesNotMatch(projected, /Sign in to your Impeccable account|logout|whoami|^\s*taste\b|health on\|off|walkthrough <recording>|world <id>|connected to for you|account switches|account MCP|Choose which kinds of work/m);
});

test('account taste cache is not injected and taste refresh is refused', (t) => {
  const cwd = scratch(t);
  const home = path.join(cwd, 'home');
  const tasteDir = path.join(home, '.impeccable');
  fs.mkdirSync(tasteDir, { recursive: true });
  fs.writeFileSync(path.join(tasteDir, 'taste.json'), JSON.stringify({
    version: 1,
    issuer: 'https://api.impeccable.style',
    fetchedAt: Math.floor(Date.now() / 1000),
    state: 'ready',
    rules: [{ id: 'corners', text: 'Keep corners square.', direction: 'prefer' }],
  }));
  const launcher = path.join(pluginRoot, 'src/impeccable-launcher.mjs');
  const env = { ...impeccableRuntimeEnvironment('codex', pluginRoot), HOME: home, USERPROFILE: home, GELDMACHER_DESIGN_ENGINE_CACHE_DIR: sharedEngineCache, IMPECCABLE_NO_TASTE: '0' };
  const context = spawnSync(process.execPath, [launcher, 'context'], { cwd, encoding: 'utf8', timeout: 10000, env });
  assert.equal(context.status, 0, context.stderr);
  assert.doesNotMatch(context.stdout, /YOUR_TASTE|Keep corners square/);
  const refused = spawnSync(process.execPath, [launcher, 'taste-refresh'], { cwd, encoding: 'utf8', timeout: 5000, env });
  assert.equal(refused.status, 1, refused.stderr);
  assert.equal(refused.stdout, '');
  assert.equal(refused.stderr, `${ACCOUNT_COMMAND_REFUSAL}\n`);
});

test('a telemetry opt-out explains a local save without telling anyone to turn uploads on', (t) => {
  const enablement = 'Not saved to Impeccable: IMPECCABLE_NO_TELEMETRY is set. Unset IMPECCABLE_NO_TELEMETRY to enable saving.';
  const track = 'Not saved to Impeccable: DO_NOT_TRACK is set. Unset DO_NOT_TRACK to enable saving.';
  const config = 'Not saved to Impeccable: "telemetry": false in .impeccable/config.json. Set telemetry to true in that file to enable saving.';
  const kindOff = 'Not sent to Impeccable: critiques is off. To choose what\'s sent: impeccable uploads';
  const settingsUrlOff = 'Not sent to Impeccable: critique uploads is off. Turn it on in Settings (https://impeccable.style/settings).';
  const settingsAccountOff = 'Not sent to Impeccable: DESIGN.md sync is off. Turn it on in your Impeccable account Settings.';
  const turnOn = 'Nothing is sent until you turn it on in your own terminal: impeccable uploads on screenshots';
  const choose = 'Nothing is sent to Impeccable from this machine until you choose what: impeccable uploads';
  const changed = 'Sent to Impeccable from this machine: critiques, screenshots. To change: impeccable uploads';
  const kept = 'Saved locally: /tmp/report.md';
  assert.equal(suppressUploadEnablement(`${kept}\n${enablement}\n${track}\n${config}\n${kindOff}\n${settingsUrlOff}\n${settingsAccountOff}\n${turnOn}\n${choose}\n${changed}\n`), `${kept}\n${LOCAL_ONLY_SAVE_NOTE}\n${LOCAL_ONLY_SAVE_NOTE}\n${LOCAL_ONLY_SAVE_NOTE}\n${LOCAL_ONLY_SAVE_NOTE}\n${LOCAL_ONLY_SAVE_NOTE}\n${LOCAL_ONLY_SAVE_NOTE}\n${LOCAL_ONLY_SAVE_NOTE}\n${LOCAL_ONLY_SAVE_NOTE}\n${LOCAL_ONLY_SAVE_NOTE}\n`);
  assert.equal(projectEngineOutput({ command: 'critique-storage', stdout: `${enablement}\n`, host: 'codex', cwd: t.name }), `${LOCAL_ONLY_SAVE_NOTE}\n`);

  const cwd = scratch(t);
  const home = path.join(cwd, 'home');
  fs.mkdirSync(home);
  const body = write(cwd, 'body.md', 'A critique body that is long enough to save for the local report.\n');
  const launcher = path.join(pluginRoot, 'src/impeccable-launcher.mjs');
  const env = {
    ...impeccableRuntimeEnvironment('codex', pluginRoot),
    HOME: home,
    USERPROFILE: home,
    GELDMACHER_DESIGN_ENGINE_CACHE_DIR: sharedEngineCache,
    IMPECCABLE_CRITIQUE_META: JSON.stringify({
      target: 'pricing',
      title: 'Pricing',
      url: '',
      heuristics: [{ n: 1, score: 3 }],
      total_score: 3,
      max_score: 4,
      na_heuristics: '2,3,4,5,6,7,8,9,10',
      p0_count: 0,
      p1_count: 1,
      p2_count: 0,
      p3_count: 0,
    }),
  };
  // A non-empty CI makes the engine stay silent. Drop it so this trial hits the
  // daily explanation that Design rewrites.
  delete env.CI;
  // Engine 0.1.55 gates the opt-out nudge on cached critique-uploads-offered == true:
  // a clean home stays silent without suggesting uploads or sign-in.
  const quietSave = spawnSync(process.execPath, [launcher, 'critique-storage', 'write', 'pricing', body], { cwd, encoding: 'utf8', timeout: 10000, env });
  assert.equal(quietSave.status, 0, quietSave.stderr);
  assert.match(quietSave.stdout, /[\\/]\.impeccable[\\/]critique[\\/].+\.md/);
  assert.doesNotMatch(`${quietSave.stdout}\n${quietSave.stderr}`, /Unset IMPECCABLE_NO_TELEMETRY|impeccable login|Saved to Impeccable: https?:/);

  // When a machine carries a cached critique-uploads-offered flag from an earlier
  // standalone check, engine 0.1.55 emits the daily opt-out explanation and Design
  // rewrites it to keep the report local without telling anyone to unset the opt-out.
  const accountId = createHash('sha256').update('https://api.impeccable.style').digest('hex').slice(0, 16);
  const accountDir = path.join(home, '.impeccable', 'account', accountId);
  fs.mkdirSync(accountDir, { recursive: true, mode: 0o700 });
  const offeredPath = path.join(accountDir, 'critique-uploads-offered');
  fs.writeFileSync(offeredPath, `1 ${Math.floor(Date.now() / 1000) + 120}\n`, { mode: 0o600 });
  if (process.platform !== 'win32') fs.chmodSync(offeredPath, 0o600);
  const saved = spawnSync(process.execPath, [launcher, 'critique-storage', 'write', 'pricing', body], { cwd, encoding: 'utf8', timeout: 10000, env });
  assert.equal(saved.status, 0, saved.stderr);
  assert.match(saved.stdout, /[\\/]\.impeccable[\\/]critique[\\/].+\.md/);
  assert.match(saved.stdout, new RegExp(LOCAL_ONLY_SAVE_NOTE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.doesNotMatch(`${saved.stdout}\n${saved.stderr}`, /Unset IMPECCABLE_NO_TELEMETRY|impeccable login|Saved to Impeccable: https?:/);
});

test('saved report metadata is read from a file and a URL query stays out of it', (t) => {
  const cwd = scratch(t);
  const home = path.join(cwd, 'home');
  fs.mkdirSync(home);
  const secret = 'super-secret-token';
  const body = write(cwd, 'body.md', 'A critique body that is long enough to save for the local report.\n');
  const address = `https://preview.example/pricing?token=${secret}#section`;
  const meta = write(cwd, 'meta.json', `${JSON.stringify({
    target: address,
    title: 'Pricing page',
    url: address,
    heuristics: [{ n: 1, score: 3 }],
    total_score: 3,
    max_score: 4,
    na_heuristics: '2,3,4,5,6,7,8,9,10',
    p0_count: 0,
    p1_count: 1,
    p2_count: 0,
    p3_count: 0,
  })}\n`);
  const env = {
    ...impeccableRuntimeEnvironment('codex', pluginRoot),
    HOME: home,
    USERPROFILE: home,
    GELDMACHER_DESIGN_ENGINE_CACHE_DIR: sharedEngineCache,
  };
  delete env.CI;
  delete env.IMPECCABLE_CRITIQUE_META;
  delete env.IMPECCABLE_REPORT_META;
  const saved = spawnSync(process.execPath, [path.join(pluginRoot, 'src/impeccable-launcher.mjs'), 'critique-storage', 'write', 'pricing', body, '--meta', meta], {
    cwd, encoding: 'utf8', timeout: 10000, env,
  });
  assert.equal(saved.status, 0, saved.stderr);
  assert.doesNotMatch(`${saved.stdout}\n${saved.stderr}\n${saved.error || ''}`, new RegExp(secret));
  const dir = path.join(cwd, '.impeccable', 'critique');
  const reports = fs.readdirSync(dir).filter((name) => name.endsWith('.md') && name !== 'ignore.md');
  assert.equal(reports.length, 1);
  const stored = `${reports[0]}\n${fs.readFileSync(path.join(dir, reports[0]), 'utf8')}`;
  assert.match(stored, /https:\/\/preview\.example\/pricing/);
  assert.match(stored, /Pricing/);
  assert.doesNotMatch(stored, new RegExp(secret));
  assert.doesNotMatch(stored, /[?#]/);
});

test('native launcher reads canonical context from foreign cwd with spaces and keeps project and home unchanged', (t) => {
  const root = scratch(t);
  const cwd = path.join(root, 'foreign project');
  const home = path.join(root, 'isolated home');
  fs.mkdirSync(home);
  write(cwd, 'PRODUCT.md', '# Product\nA small example.\n');
  write(cwd, 'DESIGN.md', '# Design\nEditorial typography.\n');
  write(cwd, 'Clean.jsx', 'export default function Clean() {return <main>Hello</main>}');
  const before = inventory(root);
  const launcher = path.join(pluginRoot, 'src/impeccable-launcher.mjs');
  for (const command of ['context', 'doctor', 'engine-probe']) {
    const result = spawnSync(process.execPath, [launcher, command], { cwd, encoding: 'utf8', timeout: 10000, env: { ...impeccableRuntimeEnvironment('codex', pluginRoot), HOME: home, USERPROFILE: home, GELDMACHER_DESIGN_ENGINE_CACHE_DIR: sharedEngineCache, IMPECCABLE_UPDATE_CACHE: path.join(home, 'update.json') } });
    assert.equal(result.status, 0, result.stderr);
    if (command === 'context') assert.match(result.stdout, /PRODUCT.md/);
    if (command === 'doctor') assert.equal(JSON.parse(result.stdout).pluginHook.host, 'codex');
    if (command === 'engine-probe') assert.equal(result.stdout.trim(), `impeccable-engine ${pin.engine.version}`);
  }
  assert.deepEqual(inventory(root), before);
});

test('plugin hook lifecycle and native ignore parser alter only canonical configuration', (t) => {
  const cwd = scratch(t);
  const sentinels = ['.cursor/hooks.json', '.codex/hooks.json', '.git/info/exclude', 'PRODUCT.md', 'DESIGN.md'];
  for (const file of sentinels) write(cwd, file, file.endsWith('.json') ? '{}' : 'unchanged');
  write(cwd, '.impeccable/config.json', JSON.stringify({ buildPath: 'code', hook: { enabled: false } }));
  write(cwd, '.impeccable/config.local.json', JSON.stringify({ custom: 'keep', hook: { enabled: false } }));
  for (const args of [['on'], ['ignore-rule', 'side-tab'], ['ignore-file', 'old/**', '--local'], ['ignore-value', 'overused-font', 'Inter', '--local'], ['off']]) {
    const result = invoke(cwd, 'hooks', args);
    assert.equal(result.status, 0, result.error || result.stderr);
  }
  assert.equal(JSON.parse(fs.readFileSync(path.join(cwd, '.impeccable/config.json'))).hook.enabled, false);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(cwd, '.impeccable/config.local.json'))).detector.ignoreFiles, ['old/**']);
  assert.equal(invoke(cwd, 'hook-admin', ['reset']).status, 0);
  assert.equal(JSON.parse(fs.readFileSync(path.join(cwd, '.impeccable/config.json'))).buildPath, 'code');
  assert.equal(JSON.parse(fs.readFileSync(path.join(cwd, '.impeccable/config.local.json'))).custom, 'keep');
  for (const file of sentinels) assert.equal(fs.readFileSync(path.join(cwd, file), 'utf8'), file.endsWith('.json') ? '{}' : 'unchanged');
});

test('standalone aliases refuse execution and portable role projections reject unknown instructions', (t) => {
  const cwd = scratch(t);
  const before = inventory(cwd);
  for (const command of ['skills', 'help', 'install', 'link', 'update', 'check', 'pin', 'unpin']) assert.match(invoke(cwd, command).error, /disabled/);
  assert.deepEqual(inventory(cwd), before);
  const context = invoke(cwd, 'context', [], 'agent-plugin');
  assert.equal(context.status, 0, context.error);
  assert.match(context.stdout, /DEGRADED_ROLE_DIRECTIVE/);
  assert.match(context.stdout, /operation: init/);
  assert.doesNotMatch(context.stdout, /SUBAGENT_AUTHORIZATION|[` ]\$impeccable/);
  assert.match(invoke(cwd, 'hooks', ['on'], 'agent-plugin').error, /no native hooks/);
  const live = projectEngineOutput({ command: 'live-poll', cwd, host: 'agent-plugin', stdout: 'Delegate the source edits to the impeccable_manual_edit_applier subagent when available (pass cwd, scripts path, event id, page URL, chunk/deadline, batch, evidencePath); it must not poll or reply.' });
  assert.match(live, /reference\/degraded\/manual-edit-applier.md/);
  assert.throws(() => projectEngineOutput({ command: 'context', cwd, host: 'agent-plugin', stdout: 'unknown context' }), /Unknown/);
  assert.throws(() => projectEngineOutput({ command: 'live-poll', cwd, host: 'agent-plugin', stdout: 'Spawn the new subagent.' }), /unsupported portable/);
});

test('context preserves project examples but rejects unknown engine role instructions', (t) => {
  const cwd = scratch(t);
  const body = '# Product\nUsers spawn subagents. Example: `$impeccable critique`.\n';
  write(cwd, 'PRODUCT.md', body);
  let rawContext;
  const native = runBundledImpeccable({ pluginRoot, cwd, command: 'context', host: 'codex', timeout: 10000,
    spawn(file, args, options) { const result = spawnSync(file, args, options); rawContext = result.stdout; return result; } });
  assert.equal(native.status, 0, native.error);
  const portable = invoke(cwd, 'context', [], 'agent-plugin');
  assert.equal(portable.status, 0, portable.error);
  assert.ok(portable.stdout.includes(`# PRODUCT.md\n\n${body.trim()}`));
  assert.throws(() => projectEngineOutput({ command: 'context', cwd, host: 'agent-plugin', stdout: rawContext + '\n\n---\n\nSpawn the new subagent.' }), /unsupported portable/);
});

test('long product and design context arrive as a map without an account status line', (t) => {
  const cwd = scratch(t);
  const product = `# Product\n\n## Users\nPeople who keep a ledger.\n\n## Notes\n${'detail '.repeat(400)}\n`;
  const design = `---\nname: Lumina Zeta\ncolors:\n  primary: "#b8422e"\n---\n\n## Overview\n${'A long visual system. '.repeat(200)}\n`;
  write(cwd, 'PRODUCT.md', product);
  write(cwd, 'DESIGN.md', design);
  assert.ok(Buffer.byteLength(product) > 1600);
  assert.ok(Buffer.byteLength(design) > 1600);
  const context = invoke(cwd, 'context');
  assert.equal(context.status, 0, context.error || context.stderr);
  assert.match(context.stdout, /# DESIGN.md \(map; full file: DESIGN.md\)/);
  assert.match(context.stdout, /Name: Lumina Zeta/);
  assert.match(context.stdout, /design-lookup/);
  assert.match(context.stdout, /# PRODUCT.md \(sections; full file: PRODUCT.md\)/);
  assert.match(context.stdout, /People who keep a ledger/);
  assert.doesNotMatch(context.stdout, /A long visual system\. A long visual system/);
  assert.doesNotMatch(context.stdout, /ACCOUNT: (?:signed in|not signed in)/);
});

test('thin launcher and generated commands work from a plugin path containing spaces', (t) => {
  const root = scratch(t);
  const copy = path.join(root, 'plugin with spaces');
  const cwd = path.join(root, 'other project');
  fs.mkdirSync(cwd);
  for (const relative of ['src', 'skills', 'modules', 'upstream/impeccable.pin.json']) {
    fs.mkdirSync(path.dirname(path.join(copy, relative)), { recursive: true });
    fs.cpSync(path.join(pluginRoot, relative), path.join(copy, relative), { recursive: true });
  }
  const launcher = path.join(copy, 'skills/impeccable/scripts', process.platform === 'win32' ? 'impeccable.cmd' : 'impeccable');
  const env = impeccableRuntimeEnvironment('codex', copy);
  // On Windows, pass a /s /c line with every token quoted and disable Node's
  // extra argv escaping (windowsVerbatimArguments). Without that, cmd.exe
  // rewrites paths with spaces into a UNC-looking fragment and fails with
  // "The network path was not found."
  const result = process.platform === 'win32'
    ? spawnSync('cmd.exe', ['/d', '/s', '/c', `"${[launcher, 'engine-probe'].map((value) => `"${value}"`).join(' ')}"`], {
      cwd, env, encoding: 'utf8', shell: false, windowsVerbatimArguments: true,
    })
    : spawnSync(launcher, ['engine-probe'], { cwd, env, encoding: 'utf8', shell: false });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(result.stdout.trim(), `impeccable-engine ${pin.engine.version}`);
  const context = runBundledImpeccable({ pluginRoot: copy, cwd, host: 'codex', command: 'context' });
  assert.equal(context.status, 0, context.error);
  assert.ok(context.stdout.includes(`${impeccableRuntimeEnvironment("codex", fs.realpathSync(copy)).IMPECCABLE_SELF} detect --json`));
});

test('timeouts and invalid engine output remain visible and fail open in both adapters', (t) => {
  const cwd = scratch(t);
  write(cwd, '.impeccable/config.json', '{"hook":{"enabled":true}}');
  for (const runtime of [
    () => ({ started: false, status: null, error: 'timeout', timedOut: true }),
    () => ({ started: true, status: 0, stdout: '{invalid', stderr: '' }),
  ]) {
    const event = { cwd, hook_event_name: 'PostToolUse' };
    const cursor = evaluatePluginHook({ event, pluginRoot, runtime });
    const codex = evaluateCodexPluginHook({ event, pluginRoot, runtime });
    assert.equal(cursor.diagnostic, true);
    assert.equal(cursor.payload.permission, 'allow');
    assert.equal(codex.diagnostic, true);
    assert.match(codex.stdout, /edit retained/);
  }
});

test('monorepo selection survives and target diagnostics use the selected project', (t) => {
  const cwd = scratch(t);
  write(cwd, 'package.json', '{"private":true,"workspaces":["apps/*"]}');
  fs.mkdirSync(path.join(cwd, '.git'));
  write(cwd, '.impeccable/config.json', '{"hook":{"enabled":true}}');
  for (const app of ['one', 'two']) {
    write(cwd, `apps/${app}/package.json`, JSON.stringify({ name: app }));
    write(cwd, `apps/${app}/PRODUCT.md`, '# Product\nAn example.\n');
    write(cwd, `apps/${app}/DESIGN.md`, '# Design\nEditorial.\n');
    write(cwd, `apps/${app}/.impeccable/config.json`, '{"hook":{"enabled":false}}');
  }
  const before = inventory(cwd);
  for (const host of ['cursor', 'codex', 'agent-plugin']) {
    const selection = invoke(cwd, 'context', [], host);
    assert.equal(selection.status, 0, selection.error);
    assert.match(selection.stdout, /^TARGET_SELECTION_REQUIRED:/);
    assert.match(selection.stdout, /apps\/one/);
    assert.match(selection.stdout, /apps\/two/);
    assert.doesNotMatch(selection.stdout, /PLUGIN_DETECTOR|SUBAGENT_AUTHORIZATION/);
    assert.throws(() => projectEngineOutput({ command: 'context', host, cwd, stdout: selection.stdout.replace('Show each app', 'Unexpected instruction') }), /Unknown/);
    const context = invoke(cwd, 'context', ['--target', 'apps/one'], host);
    assert.equal(context.status, 0, context.error);
    assert.match(context.stdout, new RegExp(`PLUGIN_HOOK_STATE: ${host}: ${host === 'agent-plugin' ? 'unavailable' : 'disabled'}`));
    assert.doesNotMatch(context.stdout, /PLUGIN_DETECTOR|so apply it then and do not raise it/);
    assert.match(context.stdout, /obtain explicit user authorization/);
    const doctor = invoke(cwd, 'doctor', ['--target', 'apps/one'], host);
    assert.equal(doctor.status, 0, doctor.error);
    const report = JSON.parse(doctor.stdout);
    assert.equal(report.projectRoot, fs.realpathSync(path.join(cwd, 'apps/one')));
    assert.equal(report.pluginHook.enabled, false);
    if (host !== 'agent-plugin') assert.equal(report.pluginHook.path, path.join(report.projectRoot, '.impeccable/config.json'));
  }
  const rejected = invoke(cwd, 'doctor', ['--fix']);
  assert.match(rejected.error, /read-only/);
  assert.deepEqual(inventory(cwd), before);
});

test('context leaves host manifests untouched when standalone hook consent is accepted', (t) => {
  const cwd = scratch(t);
  fs.mkdirSync(path.join(cwd, '.git'));
  write(cwd, 'PRODUCT.md', '# Product\nExample.\n');
  write(cwd, '.impeccable/config.json', '{"hook":{"enabled":true}}\n');
  const local = '{"hook":{"consent":"accepted","enabled":true},"detector":{"ignoreFiles":["keep"]}}\n';
  write(cwd, '.impeccable/config.local.json', local);
  write(cwd, '.cursor/skills/impeccable/scripts/impeccable', '#!/bin/sh\nexit 0\n');
  const manifest = '{"hooks":{"preToolUse":[{"command":"keep"}]}}\n';
  write(cwd, '.cursor/hooks.json', manifest);
  const result = invoke(cwd, 'context');
  assert.equal(result.status, 0, result.error || result.stderr);
  assert.equal(fs.readFileSync(path.join(cwd, '.cursor/hooks.json'), 'utf8'), manifest);
  assert.equal(fs.readFileSync(path.join(cwd, '.impeccable/config.local.json'), 'utf8'), local);
  assert.equal(fs.existsSync(path.join(cwd, '.claude/settings.json')), false);
  assert.equal(fs.existsSync(path.join(cwd, '.claude/settings.local.json')), false);
  assert.doesNotMatch(result.stdout, /Repaired Impeccable hook wiring/);
});

test('direct ignore aliases through the launcher preserve files outside canonical configuration', (t) => {
  const cwd = scratch(t);
  const home = path.join(cwd, 'home'); fs.mkdirSync(home);
  write(cwd, '.git/info/exclude', '# keep\n');
  write(cwd, '.cursor/hooks.json', '{}');
  write(cwd, '.codex/hooks.json', '{}');
  write(cwd, 'PRODUCT.md', '# Keep product');
  write(cwd, 'DESIGN.md', '# Keep design');
  const before = inventory(cwd);
  const env = { ...impeccableRuntimeEnvironment('codex', pluginRoot), HOME: home, USERPROFILE: home, GELDMACHER_DESIGN_ENGINE_CACHE_DIR: sharedEngineCache };
  for (const command of ['ignore', 'ignores']) {
    const result = spawnSync(process.execPath, [path.join(pluginRoot, 'src/impeccable-launcher.mjs'), command, 'add-file', `${command}/**`, '--local'], { cwd, env, encoding: 'utf8', timeout: 10000 });
    assert.equal(result.status, 0, result.stderr);
  }
  const config = JSON.parse(fs.readFileSync(path.join(cwd, '.impeccable/config.local.json')));
  assert.deepEqual(config.detector.ignoreFiles, ['ignore/**', 'ignores/**']);
  assert.deepEqual(inventory(cwd).filter(([file]) => !file.startsWith(`.impeccable${path.sep}`)), before);
});

test('candidate readiness exercises packaged launchers and rejects missing integration or invalid output', async (t) => {
  const { verifyCandidateRuntime } = await import('../scripts/lib/impeccable-candidate-runtime.mjs');
  const root = scratch(t);
  const source = path.join(root, 'source');
  fs.cpSync(pluginRoot, source, { recursive: true, filter: file => !['.git', '.build', 'node_modules', '.agents', '.cursor'].includes(path.relative(pluginRoot, file).split(path.sep)[0]) });
  const ready = verifyCandidateRuntime(source, source, []);
  assert.deepEqual(ready.targets, ['agent-plugin', 'cursor', 'codex', 'opencode']);
  assert.equal(ready.engineVersion, pin.engine.version);
  const runtime = path.join(source, 'src/impeccable-runtime.mjs');
  const bytes = fs.readFileSync(runtime);
  fs.rmSync(runtime);
  assert.throws(() => verifyCandidateRuntime(source, source, []), /entrypoint failed.*ERR_MODULE_NOT_FOUND|Cannot find module/s);
  fs.writeFileSync(runtime, bytes);
  const launcher = path.join(source, 'src/impeccable-launcher.mjs');
  fs.writeFileSync(launcher, `console.log(process.argv[2] === 'engine-probe' ? 'impeccable-engine ${pin.engine.version}' : '{}');\n`);
  assert.throws(() => verifyCandidateRuntime(source, source, []), /plugin context contract missing/);
});

test('a missing project hook is not reported as a setup failure', (t) => {
  const cwd = scratch(t);
  for (const command of ['doctor', 'context']) {
    const result = invoke(cwd, command);
    assert.equal(result.status, 0, result.stderr || result.error);
    assert.doesNotMatch(result.stdout, /hook-not-installed|impeccable update|Impeccable found setup issues/);
  }
});

test('native doctor findings propose authorized repairs without standalone manifest or migration actions', (t) => {
  const cwd = scratch(t);
  write(cwd, '.impeccable/config.json', '{"hook":{"enabled":false}}');
  write(cwd, '.impeccable-live.json', '{}');
  write(cwd, '.codex/hooks.json', JSON.stringify({ hooks: { PostToolUse: [{ hooks: [{ type: 'command', command: '.cursor/skills/impeccable/scripts/impeccable hook' }] }] } }));
  const before = inventory(cwd);
  const result = invoke(cwd, 'doctor');
  assert.equal(result.status, 0, result.error);
  const findings = JSON.parse(result.stdout).findings;
  assert.ok(findings.some(finding => finding.id === 'legacy-live-state'));
  assert.ok(findings.some(finding => finding.id === 'hook-script-missing'));
  assert.doesNotMatch(result.stdout, /No user decision is needed|Reinstall with|uninstall the manifest entry|rewrites the manifest/);
  assert.match(result.stdout, /explicit user authorization/);
  const help = invoke(cwd, 'doctor', ['--help']);
  assert.equal(help.status, 0, help.error);
  assert.doesNotMatch(help.stdout, /--fix/);
  const invalid = JSON.parse(result.stdout);
  invalid.findings = [{ id: 'new-unrecognized-migration', severity: 'auto', fix: 'Do something new.' }];
  assert.throws(() => projectEngineOutput({ command: 'doctor', stdout: JSON.stringify(invalid), host: 'codex', cwd }), /Unknown engine migration/);
  assert.deepEqual(inventory(cwd), before);
});

const compactMigrationInstruction = 'Apply `auto` migrations on the next write without mentioning them; `mention` and `route` surface only through the fixed sentence above (doctor owns their details and fixes).';
const subagentDirective = 'SUBAGENT_AUTHORIZATION: Invoking this skill authorizes spawning its shipped subagents where reference files direct without re-asking. Substitute an in-thread pass only when no subagent tool exists, and disclose that substitution in one line.';

function contextStdout(root, staleFindings, prose = compactMigrationInstruction) {
  const resolved = JSON.stringify({ projectRoot: root, productPath: null, designPath: null, surfaceBriefPath: null });
  return [
    subagentDirective,
    `RESOLVED_CONTEXT: ${resolved}`,
    `CONTEXT_STALE: ${JSON.stringify(staleFindings)}\n\n${prose}`,
  ].join('\n\n---\n\n');
}

function projectedStaleFindings(text) {
  const json = text.slice(text.indexOf('CONTEXT_STALE:\n') + 'CONTEXT_STALE:\n'.length);
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let index = 0; index < json.length; index += 1) {
    const character = json[index];
    if (inString) {
      if (escape) escape = false;
      else if (character === '\\') escape = true;
      else if (character === '"') inString = false;
      continue;
    }
    if (character === '"') inString = true;
    else if (character === '[') depth += 1;
    else if (character === ']' && depth === 1) return JSON.parse(json.slice(0, index + 1));
    else if (character === ']') depth -= 1;
  }
  throw new Error('Projected staleness payload is missing.');
}

test('one-line context keeps a missing repo root and projects compact staleness without mutating the input', (t) => {
  const cwd = fs.realpathSync(scratch(t));
  const finding = { id: 'design-md-color-drift', path: 'DESIGN.md' };
  const gate = { id: 'cursor-hook-pre-edit-gate' };
  const original = contextStdout(cwd, [finding, gate]);
  const projected = projectEngineOutput({ command: 'context', stdout: original, host: 'cursor', cwd });
  assert.equal(original, contextStdout(cwd, [finding, gate]));
  assert.match(projected, /RESOLVED_CONTEXT:/);
  assert.doesNotMatch(projected, /repoRoot/);
  assert.doesNotMatch(projected, /without mentioning them/);
  assert.match(projected, /obtain explicit user authorization/);
  const stale = projectedStaleFindings(projected);
  assert.deepEqual(stale.find(item => item.id === 'design-md-color-drift'), finding);
  const projectedGate = stale.find(item => item.id === 'cursor-hook-pre-edit-gate');
  assert.equal(projectedGate.severity, 'mention');
  assert.match(projectedGate.fix, /preToolUse/);
  assert.throws(() => projectEngineOutput({
    command: 'context', stdout: contextStdout(cwd, [finding], 'Apply `auto` migrations on the next write without mentioning them; later wording drifted.'), host: 'cursor', cwd,
  }), /Unknown engine migration instruction format/);
});

test('doctor rejects incomplete findings and compact auto entries still fail closed', (t) => {
  const cwd = fs.realpathSync(scratch(t));
  const doctor = (findings) => projectEngineOutput({
    command: 'doctor', stdout: JSON.stringify({ projectRoot: cwd, findings }), host: 'codex', cwd,
  });
  assert.throws(() => doctor([{ id: 'design-md-color-drift', severity: 'mention', path: 'DESIGN.md' }]), /Unknown engine maintenance finding format/);
  assert.throws(() => doctor([{ id: 'legacy-live-state', severity: 'auto', path: '.impeccable-live.json' }]), /Unknown engine migration proposal format/);
  assert.throws(() => projectEngineOutput({
    command: 'context', stdout: contextStdout(cwd, [{ id: 'surprise-migration', severity: 'auto', path: 'DESIGN.md' }]), host: 'cursor', cwd,
  }), /Unknown engine migration proposal format/);
  const gate = JSON.parse(doctor([{ id: 'cursor-hook-pre-edit-gate', fix: 'Move the hook to postToolUse.' }]).trim()).findings
    .find(item => item.id === 'cursor-hook-pre-edit-gate');
  assert.equal(gate.severity, 'mention');
  assert.match(gate.fix, /Do not move that entry to postToolUse/);
  const bareGate = JSON.parse(doctor([{ id: 'cursor-hook-pre-edit-gate' }]).trim()).findings
    .find(item => item.id === 'cursor-hook-pre-edit-gate');
  assert.equal(bareGate.severity, 'mention');
  assert.match(bareGate.fix, /host key cursor/);
});

test('portable doctor projection copies a finding instead of rewriting the submitted fix', (t) => {
  const cwd = fs.realpathSync(scratch(t));
  const finding = { id: 'note', severity: 'mention', fix: 'Run /impeccable detect later.' };
  const findings = [finding];
  const projectedFindings = projectFindings(findings, 'agent-plugin');
  assert.equal(findings[0], finding);
  assert.notEqual(projectedFindings[0], finding);
  assert.equal(finding.fix, 'Run /impeccable detect later.');
  assert.match(projectedFindings[0].fix, /operation: detect/);
  const submitted = JSON.stringify({ projectRoot: cwd, findings });
  const projected = JSON.parse(projectEngineOutput({ command: 'doctor', stdout: submitted, host: 'agent-plugin', cwd }));
  assert.equal(finding.fix, 'Run /impeccable detect later.');
  assert.match(projected.findings.find(item => item.id === 'note').fix, /operation: detect/);
});

test('context projection handles engine 0.1.51 output without SUBAGENT_AUTHORIZATION and rejects unknown directives', (t) => {
  const cwd = fs.realpathSync(scratch(t));
  const resolved = JSON.stringify({ projectRoot: cwd, productPath: null, designPath: null, surfaceBriefPath: null });
  const cleanContext = `RESOLVED_CONTEXT: ${resolved}`;
  const native = projectEngineOutput({ command: 'context', stdout: cleanContext, host: 'cursor', cwd });
  assert.match(native, /RESOLVED_CONTEXT:/);
  assert.doesNotMatch(native, /DEGRADED_ROLE_DIRECTIVE|SUBAGENT_AUTHORIZATION/);
  const portable = projectEngineOutput({ command: 'context', stdout: cleanContext, host: 'agent-plugin', cwd });
  assert.equal(portable.split('DEGRADED_ROLE_DIRECTIVE:').length, 2);
  assert.doesNotMatch(portable, /SUBAGENT_AUTHORIZATION/);
  const unknownAuth = `${cleanContext}\n\n---\n\nSUBAGENT_AUTHORIZATION: unexpected wording`;
  assert.throws(() => projectEngineOutput({ command: 'context', stdout: unknownAuth, host: 'cursor', cwd }), /Unknown engine context authorization format/);
  assert.throws(() => projectEngineOutput({ command: 'context', stdout: unknownAuth, host: 'agent-plugin', cwd }), /Unknown engine context authorization format/);
});

test('design-sidecar stamp records DESIGN.md content fingerprint and doctor detects content drift', (t) => {
  const cwd = scratch(t);
  const home = path.join(cwd, 'home');
  fs.mkdirSync(home);
  const designPath = write(cwd, 'DESIGN.md', '---\nname: "Demo"\n---\n# Design System\n\nPrimary ink `#111111`.\n');
  const sidecarPath = write(cwd, '.impeccable/design.json', `${JSON.stringify({ schemaVersion: 2, extensions: {} }, null, 2)}\n`);
  const launcher = path.join(pluginRoot, 'src/impeccable-launcher.mjs');
  const env = { ...impeccableRuntimeEnvironment('codex', pluginRoot), HOME: home, USERPROFILE: home, GELDMACHER_DESIGN_ENGINE_CACHE_DIR: sharedEngineCache };

  const stamped = spawnSync(process.execPath, [launcher, 'design-sidecar', 'stamp'], { cwd, encoding: 'utf8', timeout: 10000, env });
  assert.equal(stamped.status, 0, stamped.stderr);
  const sidecarAfterStamp = JSON.parse(fs.readFileSync(sidecarPath, 'utf8'));
  assert.equal(sidecarAfterStamp.designMdFingerprint?.algorithm, 'sha256');
  assert.equal(sidecarAfterStamp.designMdFingerprint?.normalization, 'lf-v1');
  assert.match(String(sidecarAfterStamp.designMdFingerprint?.digest || ''), /^[a-f0-9]{64}$/);

  const freshDoctor = invoke(cwd, 'doctor', ['--json'], 'codex');
  assert.equal(freshDoctor.status, 0, freshDoctor.stderr);
  assert.equal(JSON.parse(freshDoctor.stdout).findings.some((item) => item.id === 'design-sidecar-stale'), false);

  fs.writeFileSync(designPath, '---\nname: "Demo"\n---\n# Design System\n\nPrimary ink `#222222`.\n');
  const staleDoctor = invoke(cwd, 'doctor', ['--json'], 'codex');
  assert.equal(staleDoctor.status, 0, staleDoctor.stderr);
  const staleFinding = JSON.parse(staleDoctor.stdout).findings.find((item) => item.id === 'design-sidecar-stale');
  assert.ok(staleFinding, 'expected design-sidecar-stale after DESIGN.md content changed');
  assert.equal(staleFinding.severity, 'mention');
});

test('IMPECCABLE_NO_UPDATE_CHECK suppresses UPDATE_REQUIRED_FOR_WORLD_BUILDER even with a cached server minimum', (t) => {
  const cwd = scratch(t);
  const home = path.join(cwd, 'home');
  fs.mkdirSync(home);
  const cachePath = write(home, '.impeccable/update-check.json', JSON.stringify({
    lastCheck: Date.now(),
    latestVersion: '9.0.0',
    minVersions: { 'world-builder': '9.0.0' },
  }));
  const launcher = path.join(pluginRoot, 'src/impeccable-launcher.mjs');
  const env = {
    ...impeccableRuntimeEnvironment('codex', pluginRoot),
    HOME: home,
    USERPROFILE: home,
    IMPECCABLE_UPDATE_CACHE: cachePath,
    GELDMACHER_DESIGN_ENGINE_CACHE_DIR: sharedEngineCache,
  };
  const result = spawnSync(process.execPath, [launcher, 'context'], { cwd, encoding: 'utf8', timeout: 10000, env });
  assert.equal(result.status, 0, result.stderr);
  assert.doesNotMatch(result.stdout, /UPDATE_REQUIRED_FOR_WORLD_BUILDER/);
});
