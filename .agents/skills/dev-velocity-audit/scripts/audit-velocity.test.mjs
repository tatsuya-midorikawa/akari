import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { auditRepository, measureT0Check, parseArgs, renderMarkdownReport, THRESHOLDS } from './audit-velocity.mjs';

const repository = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

function makeHealthyFixture() {
  const root = mkdtempSync(path.join(tmpdir(), 'akari-vel-audit-'));
  for (const dir of [
    'Core',
    'MacOS',
    'Windows',
    'Linux',
    '_examples/demo',
    '_features/_completed',
    '_performances/_completed',
    '_scripts',
  ]) {
    mkdirSync(path.join(root, dir), { recursive: true });
  }

  writeFileSync(
    path.join(root, 'Tsuzuri.toml'),
    [
      '[package]',
      'name = "akari"',
      'version = "0.1.0"',
      'namespace = "Akari"',
      '',
      '[sources]',
      'common = ["*"]',
      'excludes = ["_examples", "_features", "_performances", "_scripts", "target"]',
      'macos = ["MacOS"]',
      'windows = ["Windows"]',
      'linux = ["Linux"]',
      '',
    ].join('\n'),
  );
  writeFileSync(path.join(root, 'Akari.tz'), 'pure def ok :: i64 = 1\n');
  writeFileSync(path.join(root, 'Core/Style.tz'), 'pure def base :: i64 = 0\n');
  writeFileSync(path.join(root, 'README.md'), '# akari\n');
  writeFileSync(path.join(root, '_features/F17-open.md'), '# F17: Open feature ticket\n');
  writeFileSync(path.join(root, '_features/_completed/F16-done.md'), '# F16: Done feature ticket\n');
  writeFileSync(path.join(root, '_features/_completed/FW01-wave1.md'), '# FW01: Wave 1\n');
  writeFileSync(path.join(root, '_performances/_completed/PX01-bench.md'), '# PX01: Bench baseline\n');
  return root;
}

test('healthy akari fixture passes with zero triggers/violations and computes next ticket IDs', () => {
  const root = makeHealthyFixture();
  try {
    const report = auditRepository(root, { skipScripts: true });
    assert.deepEqual(report.triggers, []);
    assert.deepEqual(report.violations, []);
    assert.equal(report.tickets.nextIds.F, 'F18');
    assert.equal(report.tickets.nextIds.FW, 'FW02');
    assert.equal(report.tickets.nextIds.PX, 'PX02');
    assert.equal(report.tickets.nextIds.PR, 'PR01');
    assert.equal(report.tickets.openFeatures.length, 1);
    assert.equal(report.tickets.openFeatures[0].id, 'F17');
    assert.match(renderMarkdownReport(report), /Triggers fired: 0/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('F and PR ticket series roll over cleanly after 99', () => {
  const root = makeHealthyFixture();
  try {
    writeFileSync(path.join(root, '_features/_completed/F99-done.md'), '# F99: Done\n');
    writeFileSync(path.join(root, '_performances/_completed/PR99-done.md'), '# PR99: Done\n');
    const report = auditRepository(root, { skipScripts: true });
    assert.equal(report.tickets.nextIds.F, 'FA01');
    assert.equal(report.tickets.nextIds.PR, 'PS01');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('threshold triggers and manifest/directory/repo-kb preventive violations are detected', () => {
  const root = makeHealthyFixture();
  try {
    mkdirSync(path.join(root, 'bad_lowercase_dir'), { recursive: true });
    writeFileSync(
      path.join(root, 'Tsuzuri.toml'),
      '[package]\nname = "akari"\n[sources]\ncommon = ["*"]\nexcludes = ["_examples"]\nmacos = ["MacOS"]\n',
    );
    writeFileSync(path.join(root, 'Core/Huge.tz'), '// line\n'.repeat(THRESHOLDS.tzLinesTrigger + 10));
    writeFileSync(path.join(root, '_scripts/check-api-style.sh'), '#!/bin/sh\nexit 0\n');
    writeFileSync(
      path.join(root, '_scripts/repo-kb.mjs'),
      'if (process.argv[2] !== "verify") process.exit(2); process.exit(0);\n',
    );
    mkdirSync(path.join(root, 'target/repo-kb'), { recursive: true });
    writeFileSync(
      path.join(root, 'target/repo-kb/manifest.json'),
      JSON.stringify({ warnings: ['ticket_id_mismatch _features/F99.md'] }),
    );

    const report = auditRepository(root, { compilerBin: '/nonexistent/tsuzuri' });
    const triggerIds = report.triggers.map(t => t.id);
    const violationIds = new Set(report.violations.map(v => v.id));

    assert.deepEqual(triggerIds, ['tz_file_lines_exceeded']);
    assert.ok(violationIds.has('non_library_dir_prefix_violation'));
    assert.ok(violationIds.has('tsuzuri_toml_sources_drift'));
    assert.ok(violationIds.has('repo_kb_drift'));
    assert.ok(report.incompleteChecks.some(c => c.id === 'api_style_compiler_unavailable'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('measureT0Check and GitHub telemetry parsing handle stubbed runners cleanly', () => {
  assert.deepEqual(parseArgs(['--json', '--measure-t0', '--with-github']), {
    root: repository,
    json: true,
    measureT0: true,
    withGitHub: true,
    skipScripts: false,
  });

  const root = makeHealthyFixture();
  try {
    const t0Res = measureT0Check(root, { cmd: process.execPath, args: ['-e', 'process.exit(0)'] });
    assert.equal(t0Res.ok, true);
    assert.ok(typeof t0Res.seconds === 'number');

    const fakeGh = path.join(root, '_scripts/fake-gh.sh');
    writeFileSync(
      fakeGh,
      [
        '#!/bin/sh',
        'if [ "$1" = "run" ]; then',
        '  echo \'[{"conclusion":"success","createdAt":"2026-12-20T00:00:00Z","updatedAt":"2026-12-20T00:20:00Z"}]\'',
        'elif [ "$1" = "pr" ] && [ "$2" = "list" ]; then',
        '  echo \'[{"number":1,"title":"Test","createdAt":"2026-12-20T00:00:00Z","mergedAt":"2026-12-20T01:00:00Z"}]\'',
        'else',
        '  echo \'{"reviews":[{"author":{"login":"copilot-pull-request-reviewer[bot]"}},{"author":{"login":"copilot-pull-request-reviewer[bot]"}},{"author":{"login":"copilot-pull-request-reviewer[bot]"}},{"author":{"login":"copilot-pull-request-reviewer[bot]"}},{"author":{"login":"copilot-pull-request-reviewer[bot]"}},{"author":{"login":"copilot-pull-request-reviewer[bot]"}}]}\'',
        'fi',
        '',
      ].join('\n'),
    );
    chmodSync(fakeGh, 0o755);

    const report = auditRepository(root, {
      skipScripts: true,
      withGitHub: true,
      ghOptions: { ghCmd: fakeGh },
    });
    const triggerIds = report.triggers.map(t => t.id).sort();
    assert.deepEqual(triggerIds, ['ci_workflow_minutes_exceeded', 'pr_review_rounds_exceeded']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('live akari repository passes manifest and ticket numbering checks with zero triggers', () => {
  const report = auditRepository(repository, { skipScripts: true });
  assert.deepEqual(report.triggers, []);
  assert.deepEqual(report.violations, []);
  assert.equal(report.tickets.nextIds.F, 'F17');
  assert.equal(report.tickets.nextIds.PX, 'PX02');
});
