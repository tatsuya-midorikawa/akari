import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { auditSlop, parseArgs, renderMarkdownReport } from './audit-slop.mjs';

const repository = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const scriptPath = fileURLToPath(new URL('./audit-slop.mjs', import.meta.url));

function makeHealthyFixture() {
  const root = mkdtempSync(path.join(tmpdir(), 'akari-slop-audit-'));
  for (const dir of [
    'Core',
    '_examples/demo',
    '_scripts',
    '.agents/instructions',
    '.github/instructions',
    '.claude/skills/sample/scripts',
    '.agents/skills/sample/scripts',
    '.github/skills/sample/scripts',
  ]) {
    mkdirSync(path.join(root, dir), { recursive: true });
  }

  const copilot = '# akari review instructions\n';
  writeFileSync(path.join(root, '.agents/copilot-instructions.md'), copilot);
  writeFileSync(path.join(root, '.github/copilot-instructions.md'), copilot);

  const instr = '---\nname: no-ai-slop\napplyTo: "**"\n---\n# No AI Slop\n';
  writeFileSync(path.join(root, '.agents/instructions/no-ai-slop.instructions.md'), instr);
  writeFileSync(path.join(root, '.github/instructions/no-ai-slop.instructions.md'), instr);

  const skillDoc = '---\nname: sample\ndescription: "Sample skill."\n---\n# Sample\n';
  for (const prefix of ['.claude', '.agents', '.github']) {
    writeFileSync(path.join(root, `${prefix}/skills/sample/SKILL.md`), skillDoc);
    writeFileSync(path.join(root, `${prefix}/skills/sample/scripts/run.mjs`), 'export const ok = true;\n');
  }

  writeFileSync(
    path.join(root, 'Core/Style.tz'),
    [
      '// A 7-element permutation has 7! cases and computation expressions bind with `let!`',
      '/// Returns the base style.',
      'pure def base :: i64 = 0',
      '',
    ].join('\n'),
  );
  writeFileSync(
    path.join(root, '_scripts/run.mjs'),
    'try {\n  run();\n} catch {\n  // Missing pid file is treated as stale.\n}\n',
  );
  return root;
}

test('healthy akari fixture passes with zero violations and zero watches', () => {
  const root = makeHealthyFixture();
  try {
    const report = auditSlop(root);
    assert.deepEqual(report.violations, []);
    assert.deepEqual(report.watches, []);
    assert.match(renderMarkdownReport(report), /Violations: 0/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('every deterministic AI Slop violation class and structural watch is detected', () => {
  const root = makeHealthyFixture();
  try {
    writeFileSync(path.join(root, '.github/instructions/no-ai-slop.instructions.md'), '# Drifted\n');

    const repeatedTz = Array.from({ length: 10 }, (_, idx) => `    let v${idx} = x + ${idx}`).join('\r\n');
    writeFileSync(
      path.join(root, 'Core/Bad.tz'),
      [
        '/// Internal leak (F12, PX01, D-70).',
        '// Zero-edit exact match!',
        'def bad :: [i64] -> [i64] = \\xs ->',
        '    let _s = Style.base ()',
        '    let x = 1',
        repeatedTz,
        repeatedTz,
        '    Vec.to_array (Vec.of_array xs)',
        '',
      ].join('\r\n'),
    );

    writeFileSync(
      path.join(root, '_scripts/bad.mjs'),
      [
        '// Wait: check below',
        '/** Orphaned doc. */',
        '/** Real doc. */',
        'export function scan(items) {',
        '  try { items.pop(); } catch {}',
        '  for (const item of items) {',
        '    const re = new RegExp(item);',
        '    void re;',
        '  }',
        '}',
        '',
      ].join('\n'),
    );

    const report = auditSlop(root, { cloneWindowLines: 8 });
    const violationIds = new Set(report.violations.map(v => v.id));
    const watchIds = new Set(report.watches.map(w => w.id));

    for (const expected of [
      'cheerleader_comment',
      'crlf_line_endings',
      'customization_mirror_drift',
      'discarded_binding',
      'empty_catch',
      'stacked_doc_comment',
      'tz_noop_roundtrip',
      'tz_zero_arg_space_unit',
    ]) {
      assert.ok(violationIds.has(expected), `expected violation '${expected}', got: ${[...violationIds].join(', ')}`);
    }

    for (const expectedWatch of ['hover_internal_citation', 'intra_file_exact_clone', 'loop_regexp_or_readfile']) {
      assert.ok(watchIds.has(expectedWatch), `expected watch '${expectedWatch}', got: ${[...watchIds].join(', ')}`);
    }

    const cli = spawnSync(process.execPath, [scriptPath, '--root', root, '--strict'], { encoding: 'utf8' });
    assert.equal(cli.status, 1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('--diff limits file scanning to changed paths and parseArgs validates flags', () => {
  assert.deepEqual(parseArgs(['--json', '--strict', '--diff']), {
    root: repository,
    diffBase: 'origin/main',
    json: true,
    strict: true,
  });

  const root = makeHealthyFixture();
  try {
    execFileSync('git', ['init', '-q'], { cwd: root });
    execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: root });
    execFileSync('git', ['config', 'user.name', 'Test'], { cwd: root });
    writeFileSync(path.join(root, 'Core/Legacy.tz'), 'def f :: unit -> i64 = \\() ->\n    let _s = Style.base ()\n    0\n');
    execFileSync('git', ['add', '.'], { cwd: root });
    execFileSync('git', ['commit', '-q', '-m', 'base'], { cwd: root });

    writeFileSync(path.join(root, 'Core/Clean.tz'), 'pure def clean :: i64 = Style.base()\n');
    const diffReport = auditSlop(root, { diffBase: 'HEAD' });
    assert.deepEqual(diffReport.violations, []);
    assert.equal(diffReport.scannedFileCount, 1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('live akari repository passes deterministic AI Slop checks with zero violations', () => {
  const report = auditSlop(repository);
  assert.deepEqual(report.violations, []);
  assert.ok(report.scannedFileCount >= 40);
});
