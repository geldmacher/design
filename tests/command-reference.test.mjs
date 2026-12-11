import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { buildCommandReference, renderCommandReference } from '../scripts/build-command-reference.mjs';

const playbookHeader = '| Command | Playbook (on `ios`, `android`, or `adaptive`, use the native link) |';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'design-command-reference-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const skillRoot = join(root, 'skills/impeccable');
  const write = (name, value) => {
    const file = join(root, name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, value);
  };
  for (const name of ['polish', 'audit', 'audit.native', 'doctor', 'hooks']) write(`skills/impeccable/reference/${name}.md`, `# ${name}\n`);
  const skill = `---\nname: impeccable\nmetadata:\n  version: "4.3.1"\n---\n\n## Commands\n\n${playbookHeader}\n|---|---|\n| \`polish [target]\` | [Finish the interface](reference/polish.md) |\n| \`audit\` | [Check quality](reference/audit.md) ([native](reference/audit.native.md)) |\n\nRouting:\nOther instructions.\n`;
  const metadata = {
    polish: { description: 'Polish the interface', argumentHint: '[target]' },
    audit: { description: 'Check quality', argumentHint: '' },
  };
  write('skills/impeccable/SKILL.md', skill);
  write('skills/impeccable/scripts/command-metadata.json', JSON.stringify(metadata));
  write('upstream/impeccable.pin.json', JSON.stringify({ version: '4.3.1' }));
  return { root, skillRoot, write, skill, metadata, render: () => renderCommandReference({ skillRoot, version: '4.3.1' }) };
}

test('reference generation is deterministic, includes invocation and helpers, and check never writes', t => {
  const f = fixture(t);
  const expected = f.render();
  assert.match(expected, /Bundled Impeccable \*\*4\.3\.1\*\*/);
  assert.match(expected, /`polish \[target\]` \| Finish the interface \| \[reference\/polish\.md\]\(\.\.\/skills\/impeccable\/reference\/polish\.md\)/);
  assert.match(expected, /`audit` \| Check quality \| \[reference\/audit\.md\]\(\.\.\/skills\/impeccable\/reference\/audit\.md\) \(\[reference\/audit\.native\.md\]\(\.\.\/skills\/impeccable\/reference\/audit\.native\.md\)\)/);
  assert.match(expected, /See the bundled \[doctor\]\(\.\.\/skills\/impeccable\/reference\/doctor\.md\) and \[hooks\]\(\.\.\/skills\/impeccable\/reference\/hooks\.md\) instructions for details\./);
  assert.doesNotMatch(expected, /\[Finish the interface\]|\[Check quality\]|\[native\]|\[reference\/doctor\.md\]|\[reference\/hooks\.md\]/);
  for (const text of ['/design doctor', '/impeccable doctor', 'plain HTML page', '`diagnose`', '`teach`', '`craft`', 'local checkout', '`foundations` is not a bundled command', 'Do not run it.']) assert.ok(expected.includes(text), text);
  assert.doesNotMatch(expected, /\/design foundations|does not sign in or upload/);
  assert.equal(f.render(), expected);
  assert.throws(() => buildCommandReference({ root: f.root, check: true }), /stale/);
  buildCommandReference({ root: f.root });
  assert.equal(buildCommandReference({ root: f.root, check: true }), expected);
  f.write('docs/commands.md', 'old content\n');
  assert.throws(() => buildCommandReference({ root: f.root, check: true }), /stale/);
  assert.equal(readFileSync(join(f.root, 'docs/commands.md'), 'utf8'), 'old content\n');
});

test('added, removed, renamed and changed commands follow the source table', t => {
  const f = fixture(t);
  const added = '| `refine [page]` | [Refine a page](reference/polish.md) |';
  f.write('skills/impeccable/SKILL.md', f.skill.replace('\n\nRouting:', `\n${added}\n\nRouting:`));
  assert.throws(f.render, /metadata for refine/);
  f.write('skills/impeccable/scripts/command-metadata.json', JSON.stringify({ ...f.metadata, refine: { description: 'Refine', argumentHint: '[page]' } }));
  assert.match(f.render(), /`refine \[page\]` \| Refine a page \| \[reference\/polish\.md\]/);
  f.write('skills/impeccable/SKILL.md', f.skill.replace('| `polish [target]` | [Finish the interface](reference/polish.md) |', '| `refine [page]` | [New purpose](reference/polish.md) |'));
  assert.throws(f.render, /inventor.*differ/);
  f.write('skills/impeccable/scripts/command-metadata.json', JSON.stringify({ refine: { description: 'Refine', argumentHint: '[page]' }, audit: f.metadata.audit }));
  const renamed = f.render();
  assert.match(renamed, /`refine \[page\]` \| New purpose \| \[reference\/polish\.md\]/);
  assert.doesNotMatch(renamed, /\| `polish \[target\]`/);
});

test('version drift, malformed tables, duplicate commands and missing references fail visibly', t => {
  const f = fixture(t);
  assert.throws(() => renderCommandReference({ skillRoot: f.skillRoot, version: '4.3.2' }), /version differs/);
  f.write('skills/impeccable/SKILL.md', f.skill.replace('4.3.1', '4.3.2'));
  assert.match(renderCommandReference({ skillRoot: f.skillRoot, version: '4.3.2' }), /\*\*4\.3\.2\*\*/);
  for (const [skill, error] of [
    [f.skill.replace('## Commands', '## Operations'), /Commands section/],
    [f.skill.replace(playbookHeader, '| Kind |'), /table format/],
    [f.skill.replace('`polish [target]`', 'polish'), /command row/],
    [f.skill.replace('(reference/polish.md)', '(reference/missing.md)'), /missing or unsupported reference/],
    [f.skill.replace('\n\nRouting:', '\n' + f.skill.split('\n').find(line => line.startsWith('| `polish')) + '\n\nRouting:'), /duplicate command/],
  ]) {
    f.write('skills/impeccable/SKILL.md', skill);
    assert.throws(f.render, error);
  }
});
