import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { chunk, screenshot } from './fixtures/captures.mjs';

const cli = fileURLToPath(new URL('../skills/design/scripts/design-cli.mjs', import.meta.url));
const desktop = '.impeccable/review/desktop.png';
const mobile = '.impeccable/review/mobile.png';

function fixture(t) {
  const root = fs.mkdtempSync(path.join(tmpdir(), 'design captures '));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const cwd = path.join(root, 'app with spaces');
  const home = path.join(root, 'home');
  fs.mkdirSync(cwd);
  fs.mkdirSync(home);
  const write = (file, bytes) => {
    const dest = path.resolve(cwd, file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, bytes);
  };
  const snapshot = () => fs.readdirSync(root, { recursive: true }).sort().map(file => {
    const item = path.join(root, file);
    const stat = fs.lstatSync(item);
    return [file, stat.isFile() ? fs.readFileSync(item) : stat.isSymbolicLink() ? fs.readlinkSync(item) : null];
  });
  const check = (status, ...args) => {
    const before = snapshot();
    const child = spawnSync(process.execPath, [cli, '--host', 'codex', 'check-captures', '--json', ...args], {
      cwd, env: { ...process.env, HOME: home, USERPROFILE: home, CODEX_HOME: home }, encoding: 'utf8', timeout: 5000,
    });
    assert.equal(child.status, { 'ready-for-review': 0, recapture: 2, unverified: 1 }[status], child.stderr || child.stdout);
    assert.equal(child.stderr, '');
    const report = JSON.parse(child.stdout);
    assert.equal(report.status, status);
    assert.deepEqual(snapshot(), before, 'checking captures changed app or home files');
    return report;
  };
  return { cwd, check, write };
}

test('the CLI checks every required file afresh, including after a successful review check', t => {
  const { check, write } = fixture(t);
  const absent = check('recapture');
  assert.deepEqual(absent.captures.map(item => item.path), [desktop, mobile]);
  assert.ok(absent.captures.every(item => /missing/i.test(item.reason)));
  const wide = screenshot(1440, 900);
  write(desktop, wide.subarray(0, -6));
  write(mobile, screenshot(390, 844));
  const broken = check('recapture');
  assert.match(broken.captures[0].reason, /truncated/i);
  assert.equal(broken.captures[1].status, 'valid');
  write(desktop, wide);
  assert.deepEqual(check('ready-for-review').captures, [
    { path: desktop, status: 'valid', width: 1440, height: 900 },
    { path: mobile, status: 'valid', width: 390, height: 844 },
  ]);
  const corrupt = Buffer.from(wide);
  corrupt[42] ^= 1;
  write(desktop, corrupt);
  assert.match(check('recapture').captures[0].reason, /checksum/);
  write(desktop, wide);
  check('ready-for-review');
});

test('explicit captures replace defaults and include the user viewport', t => {
  const { check, write } = fixture(t);
  const names = ['captures/large size.png', 'captures/narrow.png', 'captures/user-800.png'];
  write(names[0], screenshot(1366, 480));
  write(names[1], screenshot(412, 980));
  assert.equal(check('recapture', '--', ...names).captures[2].status, 'recapture');
  write(names[2], screenshot(800, 640));
  assert.deepEqual(check('ready-for-review', '--', ...names).captures.map(c => c.width), [1366, 412, 800]);
  check('recapture');
});

test('valid chunk CRCs cannot hide malformed image data or broken structure', t => {
  const { check, write } = fixture(t);
  write(mobile, screenshot(390, 24));
  const compressed = deflateSync(Buffer.alloc(7));
  for (const [image, reason] of [
    [Buffer.from('renamed text'), /signature/],
    [screenshot(0, 1), /dimensions/],
    [screenshot(3, 0), /dimensions/],
    [screenshot(2, 1, { depth: 4 }), /color depth/],
    [screenshot(2, 1, { color: 3 }), /palette/],
    [screenshot(2, 1, { compressed: Buffer.from('bad') }), /image data/],
    [screenshot(2, 1, { compressed: deflateSync(Buffer.alloc(6)) }), /Incomplete/],
    [screenshot(2, 1, { compressed: deflateSync(Buffer.alloc(1000)) }), /oversized/],
    [screenshot(2, 1, { compressed: deflateSync(Buffer.alloc(7, 5)) }), /filter/],
    [screenshot(2, 1, { middle: [chunk('tEXt')] }), /Nonconsecutive/],
    [screenshot(2, 1, { before: [chunk('IHDR')] }), /header/],
    [screenshot(2, 1, { compressed }).subarray(0, -12), /end chunk/],
    [Buffer.concat([screenshot(2, 1), Buffer.from('extra')]), /ending/],
  ]) {
    write(desktop, image);
    assert.match(check('recapture').captures[0].reason, reason);
  }
});

test('the CLI accounts for packed palette rows and empty Adam7 passes', t => {
  const { check, write } = fixture(t);
  write(desktop, screenshot(9, 2, {
    depth: 1, color: 3, before: [chunk('PLTE', Buffer.alloc(6))], compressed: deflateSync(Buffer.alloc(6)),
  }));
  // 3x2 RGB has four non-empty Adam7 passes, each with a single scanline.
  write(mobile, screenshot(3, 2, { interlace: 1, compressed: deflateSync(Buffer.alloc(22)) }));
  check('ready-for-review');
});

function indexed(width, height, depth, entries, rows, interlace = 0) {
  return screenshot(width, height, {
    color: 3, depth, interlace, before: [chunk('PLTE', Buffer.alloc(entries * 3))],
    compressed: deflateSync(Buffer.from(rows)),
  });
}

test('the CLI rejects missing palette entries after reversing each PNG filter', t => {
  const { check, write } = fixture(t);
  // A truecolor image may also carry a suggested palette. Its pixels are RGB.
  write(mobile, screenshot(2, 1, { before: [chunk('PLTE', Buffer.alloc(3))] }));
  // The unfiltered first row is [1, 1]. Each pair below decodes to [1, 0] or [1, 2].
  for (const [good, bad] of [
    [[0, 1, 0], [0, 1, 2]],
    [[1, 1, 255], [1, 1, 1]],
    [[2, 0, 255], [2, 0, 1]],
    [[3, 1, 255], [3, 1, 1]],
    [[4, 0, 255], [4, 0, 1]],
  ]) {
    write(desktop, indexed(2, 2, 8, 2, [0, 1, 1, ...good]));
    check('ready-for-review');
    write(desktop, indexed(2, 2, 8, 2, [0, 1, 1, ...bad]));
    const report = check('recapture');
    assert.match(report.captures[0].reason, /palette index/i);
    assert.equal(report.captures[1].status, 'valid');
  }
});

test('indexed PNG filters use the complete reconstructed previous row', t => {
  const { check, write } = fixture(t);
  // Up adds the previous byte including its low padding bits, wrapping at 256.
  write(desktop, indexed(1, 2, 4, 3, [0, 0x0f, 2, 0xf1]));
  write(mobile, indexed(1, 2, 4, 3, [0, 0x0f, 2, 0x21]));
  // Sub decodes to [1, 0]. At the last pixel Paeth picks the diagonal (1)
  // over the left (2) and above (0), yielding index 0 or the invalid index 3.
  write('good.png', indexed(2, 2, 8, 3, [1, 1, 255, 4, 1, 255]));
  write('bad.png', indexed(2, 2, 8, 3, [1, 1, 255, 4, 1, 2]));
  const { captures } = check('recapture', '--', desktop, mobile, 'good.png', 'bad.png');
  assert.deepEqual(captures.map(item => item.status), ['valid', 'recapture', 'valid', 'recapture']);
  for (const i of [1, 3]) assert.match(captures[i].reason, /palette index/i);
});

test('indexed captures check only real pixels and reset previous rows in each Adam7 pass', t => {
  const { check, write } = fixture(t);
  for (const [width, depth, entries, good, bad] of [
    [3, 1, 1, [0, 0x1f], [0, 0x3f]],
    [5, 2, 3, [0, 0x12, 0xbf], [0, 0x12, 0xff]],
    [3, 4, 3, [0, 0x12, 0x2f], [0, 0x12, 0x3f]],
  ]) {
    write(desktop, indexed(width, 1, depth, entries, good));
    write(mobile, indexed(width, 1, depth, entries, bad));
    const { captures } = check('recapture');
    assert.equal(captures[0].status, 'valid');
    assert.match(captures[1].reason, /palette index/i);
  }
  // The four nonempty passes have widths 1, 1, 1 and 3. Up starts from zero each time.
  const passes = [0, 1, 2, 1, 2, 1, 2, 1, 1];
  write(desktop, indexed(3, 2, 8, 2, [...passes, 1], 1));
  write(mobile, indexed(3, 2, 8, 2, [...passes, 2], 1));
  assert.match(check('recapture').captures[1].reason, /palette index/i);
  write(mobile, indexed(3, 2, 8, 2, [...passes, 1], 1));
  check('ready-for-review');
});

test('unsafe, ambiguous and over-budget inputs cannot produce a positive result', t => {
  const { cwd, check, write } = fixture(t);
  write(desktop, screenshot(1440, 4));
  write(mobile, screenshot(390, 4));
  write('../other.png', screenshot(400, 4));
  fs.symlinkSync(path.resolve(cwd, '../other.png'), path.join(cwd, 'escaped.png'));
  for (const invalid of ['../other.png', 'escaped.png', '.impeccable', path.resolve(cwd, desktop)]) {
    const report = check('unverified', '--', desktop, invalid);
    assert.equal(report.captures[1].status, 'unverified');
    assert.ok(report.captures[1].reason);
  }
  for (const args of [
    ['--'], ['--', desktop], ['--', desktop, ''], ['--', ...Array(33).fill(desktop)],
    ['--apply'], ['--target', '.'], ['--compact'], ['--host', 'unknown'],
  ]) {
    assert.ok(check('unverified', ...args).reason);
  }
  write(mobile, screenshot(2, 1, { before: [chunk('acTL', Buffer.alloc(8))] }));
  assert.match(check('unverified').captures[1].reason, /Unsupported/);
  const mixed = check('unverified', '--', 'missing.png', '../other.png');
  assert.deepEqual(mixed.captures.map(item => item.status), ['recapture', 'unverified']);
  write(mobile, screenshot(20000, 20000, { compressed: deflateSync(Buffer.alloc(1)) }));
  assert.match(check('unverified').captures[1].reason, /decoded limit/);
});
