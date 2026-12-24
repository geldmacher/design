import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { resolveEngine } from '../src/impeccable-engine.mjs';

export function runTests(args, options, run = spawnSync) {
  // Finish the verified download before workers compete for it or start their CLI timers.
  const { cacheDir } = resolveEngine(options.cwd, { env: options.env });
  return run(process.execPath, ['--test', ...args], {
    ...options,
    env: { ...options.env, GELDMACHER_DESIGN_ENGINE_CACHE_DIR: cacheDir },
  });
}

if (process.argv[1] && realpathSync(process.argv[1]) === import.meta.filename) {
  try {
    const result = runTests(process.argv.slice(2), { cwd: process.cwd(), env: process.env, stdio: 'inherit' });
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
