import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const designSkill = readFileSync(join(root, 'skills', 'design', 'SKILL.md'), 'utf8');
const review = readFileSync(join(root, 'skills', 'design', 'references', 'change-review.md'), 'utf8');
const moduleDocument = JSON.parse(readFileSync(join(root, 'modules', 'design-core.json'), 'utf8'));

test('Design and change review distinguish app readiness from target-specific context', () => {
  const readiness = readFileSync(join(root, 'skills/design/references/readiness.md'), 'utf8');
  assert.match(designSkill, /including review and detect.*references\/readiness\.md/);
  assert.match(readiness, /reuse (?:the )?diagnosis.*same app/i);
  assert.match(readiness, /context --target <path>.*file or route.*same app/i);
  assert.match(readiness, /same app and target.*unchanged.*hook-only/i);
  assert.match(readiness, /discard.*previous surface brief/i);
  assert.match(review, /each affected surface.*readiness\.md.*same app and target/i);
  assert.match(review, /context --target "<path>"/);
});

test('review binds every domain to bundled criteria without entering their workflows', () => {
  const references = [...review.matchAll(/\]\((\.\.\/\.\.\/impeccable\/reference\/[^)]+)\)/g)];
  const required = ['audit.md#1-accessibility-a11y', 'animate.md#accessibility-and-control',
    'harden.md#edge-cases--boundary-conditions', 'layout.md#two-isolated-assessments',
    'audit.md#4-responsive-design', 'adapt.md#verify-adaptations', 'clarify.md#audit-the-language',
    'typeset.md#two-isolated-assessments', 'colorize.md#audit-before-choosing',
    'polish.md#4-polish-the-whole-path', 'animate.md#find-the-job'];
  for (const target of required) assert.ok(references.some(([, reference]) => reference.endsWith(`/${target}`)), target);
  for (const [, target] of references) {
    const [file, anchor] = target.split('#');
    const body = readFileSync(join(root, 'skills/design/references', file), 'utf8');
    const anchors = [...body.matchAll(/^#{1,6} (.+)$/gm)].map((match) => match[1].toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s/g, '-'));
    assert.ok(anchors.includes(anchor), target);
  }
  assert.match(review, /ignore their command routing, scripts, editing steps, agent orchestration, persistence, and report formats/);
  assert.match(review, /Do not spawn additional agents/);
  assert.match(review, /at most one detector run/);
  assert.match(review, /mark that domain `Not reviewed`/);
  assert.match(review, /including ones the change omitted/);
  assert.match(review, /project's existing translation catalog/);
  assert.match(review, /report a regression only when the change has no equivalent replacement/);
  assert.match(review, /include every remaining P0\/P1 in a compact critical-overflow list/);
  assert.match(review, /All count toward the verdict/);
});

test('change review is a narrow first-party capability over the Impeccable fallback', () => {
  const capability = moduleDocument.capabilities.find((entry) => entry.id === 'change-interface-review');
  const { intents, ...identity } = capability;
  assert.deepEqual(identity, {
    id: 'change-interface-review',
    title: 'Change-scoped interface review',
    skill: 'design',
    fallback: false,
    triggers: ['review'],
  });
  assert.deepEqual(Object.keys(intents), ['review']);
  assert.match(intents.review, /Git changes/);
  assert.match(intents.review, /page.*Impeccable critique/);
  assert.match(designSkill, /change-interface-review/);
  assert.match(designSkill, /change-review\.md/);
  assert.match(designSkill, /request unchanged/);
});

test('review contract fixes modes, caps, classifications, and verdicts', () => {
  for (const required of [
    '`quick`',
    '`full`',
    'Finding cap',
    'P0',
    'P1',
    'P2',
    'P3',
    '`Introduced`',
    '`Regression`',
    '`Pre-existing`',
    '**Scope and Coverage**',
    '**Domain Coverage**',
    '**Findings**',
    '**Verification**',
    '`Block`',
    '`Needs changes`',
    '`Clear in reviewed scope`',
  ]) {
    assert.match(review, new RegExp(required.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), required);
  }
  assert.match(review, /quick mode reports at most five/i);
  assert.match(review, /Full mode reports at most 15/i);
  assert.match(review, /Quick mode.*omits P3/i);
  assert.match(review, /at most three/i);
});

test('review remains task-local, read-only, and hands approved work to Design', () => {
  assert.match(review, /Keep the review read-only/);
  assert.match(review, /Do not write `\.impeccable\/critique\/` or load the persistent Impeccable critique playbook/);
  assert.match(review, /The review report lives only in the current task/);
  assert.match(review, /Do not edit after the report/);
  assert.match(review, /Wait for a separate user instruction/);
  assert.match(review, /\/design polish <surface> using review findings 1-3/);
  assert.match(review, /\$design adapt <surface> using review finding 2/);
  assert.match(review, /Never run `checkout`, `switch`, or `stash`/);
  assert.match(review, /writesGit: true/);
  assert.match(review, /design-cli\.mjs" --host <host> detect --json -- <files>/);
  assert.doesNotMatch(review, /IMPECCABLE_SKILL_ROOT>\/scripts\/detect\.mjs/);
});

test('rendering policy is opportunistic for quick and bounded for full', () => {
  assert.match(review, /In quick mode.*already running or directly available/s);
  assert.match(review, /Do not start a server, create a worktree, or install anything/);
  assert.match(review, /In full mode, prefer an existing preview/);
  assert.match(review, /Start at most one background server/);
  assert.match(review, /git worktree add --detach/);
  assert.match(review, /stop it before reporting/i);
  assert.match(review, /`Not verified`/);
  for (const behavior of ['pointercancel', 'lostpointercapture', 'second pointer', 'release outside', 'blur', 'without reloading', 'synthesized touch', 'physical device']) assert.ok(review.includes(behavior), behavior);
  assert.match(review, /resized viewports and screenshots establish layout only/);
});
