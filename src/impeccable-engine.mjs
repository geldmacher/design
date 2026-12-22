import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const enginePlatforms = Object.freeze(['darwin-arm64', 'darwin-x64', 'linux-arm64', 'linux-x64', 'windows-x64']);
export const DEFAULT_DOWNLOAD_TIMEOUT_MS = 60_000;
const MAX_REDIRECTS = 5;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const CONCURRENT_RENAME_ERRORS = new Set(['EPERM', 'EACCES', 'EBUSY', 'EEXIST']);

export const engineFile = (platform) => `impeccable-${platform}${platform === 'windows-x64' ? '.exe' : ''}`;
export const engineBinaryName = (platform) => (platform === 'windows-x64' ? 'impeccable.exe' : 'impeccable');
export const enginePlatformKey = (platform = process.platform, arch = process.arch) => `${platform === 'win32' ? 'windows' : platform}-${arch}`;
export const engineCacheRelativePath = (tag, platform) => `${tag}/${platform}/${engineBinaryName(platform)}`;

export function validateEngine(engine) {
  const exact = (value, keys) => value && typeof value === 'object' && JSON.stringify(Object.keys(value).sort()) === JSON.stringify([...keys].sort());
  if (!exact(engine, ['version', 'tag', 'tagObject', 'commit', 'releaseId', 'assets'])
    || !/^\d+\.\d+\.\d+$/.test(engine.version) || engine.tag !== `engine-v${engine.version}`
    || !/^[a-f0-9]{40}$/.test(engine.tagObject) || !/^[a-f0-9]{40}$/.test(engine.commit)
    || !Number.isSafeInteger(engine.releaseId) || engine.releaseId <= 0
    || !exact(engine.assets, enginePlatforms)) throw new Error('Invalid engine release provenance or platform matrix.');
  for (const platform of enginePlatforms) {
    const asset = engine.assets[platform];
    if (!exact(asset, ['id', 'url', 'sha256', 'size']) || !Number.isSafeInteger(asset.id) || asset.id <= 0
      || asset.url !== `https://github.com/pbakaus/impeccable/releases/download/${engine.tag}/${engineFile(platform)}`
      || !/^[a-f0-9]{64}$/.test(asset.sha256) || !Number.isSafeInteger(asset.size) || asset.size <= 0) {
      throw new Error(`Invalid engine asset provenance: ${platform}`);
    }
  }
  return engine;
}

export function physicalFile(root, relative) {
  if (!fs.lstatSync(root).isDirectory()) throw new Error('Plugin root must be a physical directory.');
  const base = fs.realpathSync(root);
  let current = base;
  if (path.isAbsolute(relative) || relative.split(/[\\/]/).includes('..')) throw new Error('Engine path escapes plugin root.');
  for (const segment of relative.split('/')) {
    current = path.join(current, segment);
    if (fs.lstatSync(current).isSymbolicLink()) throw new Error(`Plugin path crosses a symlink: ${relative}`);
  }
  if (!fs.lstatSync(current).isFile()) throw new Error(`Plugin path is not a regular file: ${relative}`);
  return current;
}

export function readEnginePin(root) {
  const relative = fs.existsSync(path.join(root, 'upstream/impeccable.pin.json'))
    ? 'upstream/impeccable.pin.json' : 'licenses/impeccable-pin.json';
  const pin = JSON.parse(fs.readFileSync(physicalFile(root, relative), 'utf8'));
  if (pin.schemaVersion !== 2) throw new Error('Native engine requires Impeccable pin schema 2.');
  validateEngine(pin.engine);
  return pin;
}

function isAbsolutePath(value, pathApi) {
  return typeof value === 'string' && value.length > 0 && !value.includes('\0') && pathApi.isAbsolute(value);
}

export function resolveEngineCacheRoot({ env = process.env, platform = process.platform, homeDir } = {}) {
  const pathApi = platform === 'win32' ? path.win32 : path.posix;
  const override = env.GELDMACHER_DESIGN_ENGINE_CACHE_DIR;
  if (override !== undefined && override !== '') {
    if (!isAbsolutePath(override, pathApi)) {
      throw new Error('GELDMACHER_DESIGN_ENGINE_CACHE_DIR must be an absolute path.');
    }
    return pathApi.normalize(override);
  }
  const xdg = isAbsolutePath(env.XDG_CACHE_HOME, pathApi) ? env.XDG_CACHE_HOME : null;
  if (platform === 'win32') {
    if (isAbsolutePath(env.LOCALAPPDATA, pathApi)) {
      return pathApi.join(env.LOCALAPPDATA, 'geldmacher-design', 'Cache', 'impeccable-engine');
    }
    if (xdg) return pathApi.join(xdg, 'geldmacher-design', 'impeccable-engine');
    const winHome = homeDir
      || env.USERPROFILE
      || (env.HOMEDRIVE && env.HOMEPATH ? `${env.HOMEDRIVE}${env.HOMEPATH}` : '')
      || (process.platform === 'win32' ? os.homedir() : '');
    if (!isAbsolutePath(winHome, pathApi)) {
      throw new Error('Unable to determine Impeccable engine cache directory. Set GELDMACHER_DESIGN_ENGINE_CACHE_DIR to an absolute path.');
    }
    return pathApi.join(winHome, 'AppData', 'Local', 'geldmacher-design', 'Cache', 'impeccable-engine');
  }
  if (xdg) return pathApi.join(xdg, 'geldmacher-design', 'impeccable-engine');
  const home = homeDir || env.HOME || os.homedir();
  if (!isAbsolutePath(home, pathApi)) {
    throw new Error('Unable to determine Impeccable engine cache directory. Set GELDMACHER_DESIGN_ENGINE_CACHE_DIR to an absolute path.');
  }
  if (platform === 'darwin') {
    return pathApi.join(home, 'Library', 'Caches', 'geldmacher-design', 'impeccable-engine');
  }
  return pathApi.join(home, '.cache', 'geldmacher-design', 'impeccable-engine');
}

function lstatOrNull(target) {
  try {
    return fs.lstatSync(target);
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}

function assertPhysicalDirectory(dirPath, label) {
  const stat = lstatOrNull(dirPath);
  if (!stat) return null;
  if (stat.isSymbolicLink()) throw new Error(`Impeccable engine cache path crosses a symlink (${label}): ${dirPath}`);
  if (!stat.isDirectory()) throw new Error(`Impeccable engine cache path is not a directory (${label}): ${dirPath}`);
  return stat;
}

function ensurePhysicalCacheDirectory(cacheRoot, tag, platformKey) {
  const existingRoot = assertPhysicalDirectory(cacheRoot, 'cache root');
  if (!existingRoot) {
    fs.mkdirSync(cacheRoot, { recursive: true });
    assertPhysicalDirectory(cacheRoot, 'cache root');
  }
  const base = fs.realpathSync(cacheRoot);
  let current = base;
  for (const [segment, label] of [[tag, 'engine tag'], [platformKey, 'platform']]) {
    current = path.join(current, segment);
    const existing = assertPhysicalDirectory(current, label);
    if (!existing) {
      try {
        fs.mkdirSync(current);
      } catch (error) {
        if (error?.code !== 'EEXIST') throw error;
      }
      assertPhysicalDirectory(current, label);
    }
  }
  return { base, platformDir: current };
}

function inspectCachedEngine(cacheRoot, engine, platformKey) {
  const relative = engineCacheRelativePath(engine.tag, platformKey);
  const expectedPath = path.join(cacheRoot, engine.tag, platformKey, engineBinaryName(platformKey));
  const rootStat = assertPhysicalDirectory(cacheRoot, 'cache root');
  if (!rootStat) return { state: 'missing', file: expectedPath, cacheRelative: relative };
  const base = fs.realpathSync(cacheRoot);
  let current = base;
  for (const [segment, label] of [[engine.tag, 'engine tag'], [platformKey, 'platform']]) {
    current = path.join(current, segment);
    const stat = assertPhysicalDirectory(current, label);
    if (!stat) return { state: 'missing', file: path.join(base, engine.tag, platformKey, engineBinaryName(platformKey)), cacheRelative: relative };
  }
  const file = path.join(current, engineBinaryName(platformKey));
  const fileStat = lstatOrNull(file);
  if (!fileStat) return { state: 'missing', file, cacheRelative: relative };
  if (fileStat.isSymbolicLink()) {
    throw new Error(`Cached Impeccable engine path crosses a symlink: ${file}`);
  }
  if (!fileStat.isFile()) {
    throw new Error(`Cached Impeccable engine path is not a regular file: ${file}`);
  }
  const asset = engine.assets[platformKey];
  const bytes = fs.readFileSync(file);
  const digest = createHash('sha256').update(bytes).digest('hex');
  if (bytes.length !== asset.size || digest !== asset.sha256) {
    throw new Error(
      `Cached Impeccable engine failed SHA-256 or size verification (${platformKey}): expected ${asset.sha256} (${asset.size} bytes), got ${digest} (${bytes.length} bytes) at ${file}. Remove the corrupted file and retry to download the verified binary.`,
    );
  }
  // Unix execute bits are authoritative on POSIX hosts only. Windows does not use mode 0111.
  if (process.platform !== 'win32' && platformKey !== 'windows-x64' && !(fileStat.mode & 0o111)) {
    throw new Error(
      `Cached Impeccable engine is not executable (${platformKey}): ${file}. Run chmod +x or remove the file and retry.`,
    );
  }
  return { state: 'ready', file, cacheDir: base, cacheRelative: relative };
}

export function engineCachePath(root, { platform = process.platform, arch = process.arch, env = process.env, cacheRoot } = {}) {
  const key = enginePlatformKey(platform, arch);
  if (!enginePlatforms.includes(key)) {
    throw new Error(`Unsupported Impeccable engine platform: ${key}. Supported platforms: ${enginePlatforms.join(', ')}.`);
  }
  const pin = readEnginePin(root);
  const resolvedRoot = cacheRoot ?? resolveEngineCacheRoot({ env, platform });
  const pathApi = platform === 'win32' ? path.win32 : path.posix;
  return pathApi.join(resolvedRoot, pin.engine.tag, key, engineBinaryName(key));
}

function assertHttpsUrl(urlString, label) {
  let parsed;
  try {
    parsed = new URL(urlString);
  } catch {
    throw new Error(`Invalid Impeccable engine ${label} URL: ${urlString}`);
  }
  if (parsed.protocol !== 'https:') {
    throw new Error(`Refusing non-HTTPS Impeccable engine ${label} URL (${parsed.protocol}): ${urlString}`);
  }
  return parsed.toString();
}

async function fetchPinnedAsset({ url, tag, platformKey, targetDir, fetchImpl, timeoutMs }) {
  const deadline = Date.now() + timeoutMs;
  let currentUrl = assertHttpsUrl(url, 'download');
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 0) {
      throw new Error(
        `Timed out after ${timeoutMs}ms downloading Impeccable engine ${tag} (${platformKey}) from ${url}. Check network access or retry.`,
      );
    }
    let response;
    try {
      response = await fetchImpl(currentUrl, {
        redirect: 'manual',
        signal: AbortSignal.timeout(remainingMs),
        headers: { 'User-Agent': 'geldmacher-design' },
      });
    } catch (error) {
      if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
        throw new Error(
          `Timed out after ${timeoutMs}ms downloading Impeccable engine ${tag} (${platformKey}) from ${url}. Check network access or retry.`,
        );
      }
      throw new Error(
        `Failed to download Impeccable engine ${tag} (${platformKey}) from ${url}: ${error?.message || String(error)}. Check network access or pre-populate the verified binary in ${targetDir}.`,
      );
    }
    if (REDIRECT_STATUSES.has(response.status)) {
      response.body?.cancel?.().catch(() => {});
      const location = response.headers?.get?.('location');
      if (!location) {
        throw new Error(`Impeccable engine download redirect missing Location header (HTTP ${response.status}) for ${tag} (${platformKey}).`);
      }
      if (hop === MAX_REDIRECTS) {
        throw new Error(`Too many redirects (${MAX_REDIRECTS}) downloading Impeccable engine ${tag} (${platformKey}) from ${url}.`);
      }
      currentUrl = assertHttpsUrl(new URL(location, currentUrl).toString(), 'redirect');
      continue;
    }
    if (!response.ok) {
      response.body?.cancel?.().catch(() => {});
      const statusText = response.statusText ? ` ${response.statusText}` : '';
      throw new Error(
        `Failed to download Impeccable engine ${tag} (${platformKey}) from ${url}: HTTP ${response.status}${statusText}.`,
      );
    }
    return { response, deadline };
  }
  throw new Error(`Too many redirects downloading Impeccable engine ${tag} (${platformKey}) from ${url}.`);
}

export async function downloadAndInstallEngine({
  root,
  platform = process.platform,
  arch = process.arch,
  env = process.env,
  cacheRoot,
  fetchImpl = globalThis.fetch,
  timeoutMs = DEFAULT_DOWNLOAD_TIMEOUT_MS,
} = {}) {
  const key = enginePlatformKey(platform, arch);
  if (!enginePlatforms.includes(key)) {
    throw new Error(`Unsupported Impeccable engine platform: ${key}. Supported platforms: ${enginePlatforms.join(', ')}.`);
  }
  const pin = readEnginePin(root);
  const asset = pin.engine.assets[key];
  const resolvedCacheRoot = cacheRoot ?? resolveEngineCacheRoot({ env, platform });

  // Fail closed immediately if a corrupted, symlinked, or non-executable artifact is already present.
  const preCheck = inspectCachedEngine(resolvedCacheRoot, pin.engine, key);
  if (preCheck.state === 'ready') {
    return {
      file: preCheck.file,
      cacheDir: preCheck.cacheDir,
      cacheRelative: preCheck.cacheRelative,
      engineVersion: pin.engine.version,
      engineTag: pin.engine.tag,
      platform: key,
      pluginRoot: fs.realpathSync(root),
      downloaded: false,
    };
  }

  const targetDir = path.join(resolvedCacheRoot, pin.engine.tag, key);
  const { response, deadline } = await fetchPinnedAsset({
    url: asset.url,
    tag: pin.engine.tag,
    platformKey: key,
    targetDir,
    fetchImpl,
    timeoutMs,
  });

  const contentLengthHeader = response.headers?.get?.('content-length');
  if (contentLengthHeader !== null && contentLengthHeader !== undefined && contentLengthHeader !== '') {
    const declaredSize = Number(contentLengthHeader);
    if (!Number.isSafeInteger(declaredSize) || declaredSize !== asset.size) {
      response.body?.cancel?.().catch(() => {});
      throw new Error(
        `Downloaded Impeccable engine size mismatch for ${key}: expected ${asset.size} bytes, server reported ${contentLengthHeader}. Refusing to install unverified binary.`,
      );
    }
  }

  const { platformDir } = ensurePhysicalCacheDirectory(resolvedCacheRoot, pin.engine.tag, key);
  const binaryName = engineBinaryName(key);
  const finalPath = path.join(platformDir, binaryName);
  const tempPath = path.join(platformDir, `.${binaryName}.${process.pid}.${randomBytes(8).toString('hex')}.tmp`);

  let fd = null;
  let installed = false;
  try {
    fd = fs.openSync(tempPath, 'wx', 0o600);
    const hash = createHash('sha256');
    let written = 0;

    const writeChunk = (chunk) => {
      if (Date.now() > deadline) {
        throw new Error(
          `Timed out after ${timeoutMs}ms downloading Impeccable engine ${pin.engine.tag} (${key}) from ${asset.url}.`,
        );
      }
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      written += buffer.length;
      if (written > asset.size) {
        throw new Error(
          `Downloaded Impeccable engine exceeded expected size (${asset.size} bytes) for ${key}. Refusing to install unverified binary.`,
        );
      }
      hash.update(buffer);
      if (buffer.length > 0) fs.writeSync(fd, buffer);
    };

    if (response.body && typeof response.body[Symbol.asyncIterator] === 'function') {
      try {
        for await (const chunk of response.body) writeChunk(chunk);
      } catch (error) {
        response.body?.cancel?.().catch(() => {});
        if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
          throw new Error(
            `Timed out after ${timeoutMs}ms downloading Impeccable engine ${pin.engine.tag} (${key}) from ${asset.url}.`,
          );
        }
        throw error;
      }
    } else {
      writeChunk(Buffer.from(await response.arrayBuffer()));
    }

    fs.closeSync(fd);
    fd = null;

    if (written !== asset.size) {
      throw new Error(
        `Downloaded Impeccable engine size mismatch for ${key}: expected ${asset.size} bytes, got ${written} bytes. Refusing to install unverified binary.`,
      );
    }
    const digest = hash.digest('hex');
    if (digest !== asset.sha256) {
      throw new Error(
        `Downloaded Impeccable engine SHA-256 mismatch for ${key}: expected ${asset.sha256}, got ${digest}. Refusing to install unverified binary.`,
      );
    }

    if (process.platform !== 'win32' && key !== 'windows-x64') {
      fs.chmodSync(tempPath, 0o755);
    }

    try {
      fs.renameSync(tempPath, finalPath);
      installed = true;
    } catch (renameError) {
      if (CONCURRENT_RENAME_ERRORS.has(renameError?.code)) {
        fs.rmSync(tempPath, { force: true });
        const concurrent = inspectCachedEngine(resolvedCacheRoot, pin.engine, key);
        if (concurrent.state === 'ready') {
          return {
            file: concurrent.file,
            cacheDir: concurrent.cacheDir,
            cacheRelative: concurrent.cacheRelative,
            engineVersion: pin.engine.version,
            engineTag: pin.engine.tag,
            platform: key,
            pluginRoot: fs.realpathSync(root),
            downloaded: false,
          };
        }
      }
      throw renameError;
    }
  } finally {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch { /* ignore close error during cleanup */ }
    }
    if (!installed) {
      try { fs.rmSync(tempPath, { force: true }); } catch { /* ignore cleanup error */ }
    }
  }

  const verified = inspectCachedEngine(resolvedCacheRoot, pin.engine, key);
  if (verified.state !== 'ready') {
    throw new Error(`Impeccable engine failed post-install verification at ${finalPath}.`);
  }
  return {
    file: verified.file,
    cacheDir: verified.cacheDir,
    cacheRelative: verified.cacheRelative,
    engineVersion: pin.engine.version,
    engineTag: pin.engine.tag,
    platform: key,
    pluginRoot: fs.realpathSync(root),
    downloaded: true,
  };
}

export async function ensureEngine(root, {
  platform = process.platform,
  arch = process.arch,
  env = process.env,
  cacheRoot,
  allowDownload = true,
  fetchImpl = globalThis.fetch,
  timeoutMs = DEFAULT_DOWNLOAD_TIMEOUT_MS,
} = {}) {
  const key = enginePlatformKey(platform, arch);
  if (!enginePlatforms.includes(key)) {
    throw new Error(`Unsupported Impeccable engine platform: ${key}. Supported platforms: ${enginePlatforms.join(', ')}.`);
  }
  const pin = readEnginePin(root);
  const resolvedCacheRoot = cacheRoot ?? resolveEngineCacheRoot({ env, platform });
  const inspected = inspectCachedEngine(resolvedCacheRoot, pin.engine, key);
  if (inspected.state === 'ready') {
    return {
      file: inspected.file,
      cacheDir: inspected.cacheDir,
      cacheRelative: inspected.cacheRelative,
      engineVersion: pin.engine.version,
      engineTag: pin.engine.tag,
      platform: key,
      pluginRoot: fs.realpathSync(root),
      downloaded: false,
    };
  }
  if (!allowDownload) {
    throw new Error(
      `Impeccable engine ${pin.engine.tag} (${key}) is not cached at ${inspected.file} and automatic download is disabled.`,
    );
  }
  return downloadAndInstallEngine({
    root,
    platform,
    arch,
    env,
    cacheRoot: resolvedCacheRoot,
    fetchImpl,
    timeoutMs,
  });
}

export function resolveEngine(root, {
  platform = process.platform,
  arch = process.arch,
  env = process.env,
  cacheRoot,
  allowDownload = true,
  downloadTimeoutMs = DEFAULT_DOWNLOAD_TIMEOUT_MS,
} = {}) {
  const key = enginePlatformKey(platform, arch);
  if (!enginePlatforms.includes(key)) {
    throw new Error(`Unsupported Impeccable engine platform: ${key}. Supported platforms: ${enginePlatforms.join(', ')}.`);
  }
  const pin = readEnginePin(root);
  const resolvedCacheRoot = cacheRoot ?? resolveEngineCacheRoot({ env, platform });
  const inspected = inspectCachedEngine(resolvedCacheRoot, pin.engine, key);
  if (inspected.state === 'ready') {
    return {
      file: inspected.file,
      cacheDir: inspected.cacheDir,
      cacheRelative: inspected.cacheRelative,
      engineVersion: pin.engine.version,
      engineTag: pin.engine.tag,
      platform: key,
      pluginRoot: fs.realpathSync(root),
      downloaded: false,
    };
  }
  if (!allowDownload) {
    throw new Error(
      `Impeccable engine ${pin.engine.tag} (${key}) is not cached at ${inspected.file} and automatic download is disabled.`,
    );
  }

  const realRoot = fs.realpathSync(root);
  const helper = fileURLToPath(import.meta.url);
  const child = spawnSync(
    process.execPath,
    [helper, '--fetch', realRoot, platform, arch, resolvedCacheRoot, String(downloadTimeoutMs)],
    {
      encoding: 'utf8',
      timeout: downloadTimeoutMs + 2000,
      shell: false,
      env,
    },
  );
  if (child.error || child.status !== 0) {
    const detail = child.stderr?.trim()
      || (child.error?.code === 'ETIMEDOUT'
        ? `Timed out after ${downloadTimeoutMs}ms downloading Impeccable engine ${pin.engine.tag} (${key}).`
        : child.error?.message)
      || `Failed to download Impeccable engine ${pin.engine.tag} (${key}) (exit ${child.status}).`;
    throw new Error(detail);
  }

  const verified = inspectCachedEngine(resolvedCacheRoot, pin.engine, key);
  if (verified.state !== 'ready') {
    throw new Error(`Impeccable engine ${pin.engine.tag} (${key}) was not found in cache after download: ${verified.file}`);
  }
  return {
    file: verified.file,
    cacheDir: verified.cacheDir,
    cacheRelative: verified.cacheRelative,
    engineVersion: pin.engine.version,
    engineTag: pin.engine.tag,
    platform: key,
    pluginRoot: realRoot,
    downloaded: true,
  };
}

const isDirectExecution = process.argv[1]
  && fs.existsSync(path.resolve(process.argv[1]))
  && fs.realpathSync(path.resolve(process.argv[1])) === fs.realpathSync(fileURLToPath(import.meta.url));

if (isDirectExecution) {
  const [mode, root, platform, arch, cacheRoot, timeoutArg] = process.argv.slice(2);
  if (mode !== '--fetch' || !root || !platform || !arch || !cacheRoot) {
    process.stderr.write('Usage: impeccable-engine.mjs --fetch <pluginRoot> <platform> <arch> <cacheRoot> [timeoutMs]\n');
    process.exit(2);
  }
  const parsedTimeout = timeoutArg ? Number(timeoutArg) : DEFAULT_DOWNLOAD_TIMEOUT_MS;
  const timeoutMs = Number.isFinite(parsedTimeout) && parsedTimeout > 0 ? parsedTimeout : DEFAULT_DOWNLOAD_TIMEOUT_MS;
  downloadAndInstallEngine({ root, platform, arch, cacheRoot, timeoutMs }).catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exit(1);
  });
}
