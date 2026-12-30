// Read-only diagnostic collector for the akari dev-velocity-audit skill.
// Inspects Tsuzuri module scale, quantitative thresholds, daily preventive rules
// (Tsuzuri.toml [sources] parity, directory naming, check-api-style.sh, repo-kb freshness),
// git hotspots, ticket numbering (_features/ and _performances/), and optional local T0 / GitHub telemetry.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

export const THRESHOLDS = Object.freeze({
  tzLinesWatch: 2_200,
  tzLinesTrigger: 3_500,
  docBytesWatch: 200 * 1024,
  docBytesTrigger: 400 * 1024,
  t0CheckSecondsTrigger: 15,
  ciWorkflowMinutesTrigger: 15,
  prReviewRoundsWatch: 3,
  prReviewRoundsTrigger: 5,
});

const SKIP_DIRS = new Set(['.git', 'target', 'node_modules', '.tsuzuri', '__pycache__']);
const REQUIRED_EXCLUDES = ['_examples', '_features', '_performances', '_scripts', 'target'];
const PLATFORM_SOURCE_DIRS = [
  ['macos', 'MacOS', /^\s*macos\s*=\s*\[[^\]]*"MacOS"/m],
  ['windows', 'Windows', /^\s*windows\s*=\s*\[[^\]]*"Windows"/m],
  ['linux', 'Linux', /^\s*linux\s*=\s*\[[^\]]*"Linux"/m],
];

function walkFiles(directory, predicate, results = []) {
  if (!existsSync(directory)) return results;
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, predicate, results);
    } else if (entry.isFile() && predicate(full, entry.name)) {
      results.push(full);
    }
  }
  return results;
}

function countLines(text) {
  if (text.length === 0) return 0;
  let count = 1;
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) count++;
  }
  if (text.endsWith('\n')) count--;
  return count;
}

function rel(root, targetPath) {
  return path.relative(root, targetPath).replace(/\\/g, '/');
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const TICKET_SERIES = {
  F: ['F', ...Array.from('ABCDEFGHIJKLMNOPQRSTUVXYZ', letter => `F${letter}`)],
  FW: ['FW'],
  PX: ['PX'],
  PR: ['PR', 'PS', 'PT', 'PU', 'PV', 'PY', 'PZ'],
  PM: ['PM'],
  PB: ['PB'],
};

function scanTickets(root) {
  const maxByPrefix = Object.fromEntries(Object.values(TICKET_SERIES).flat().map(prefix => [prefix, 0]));
  const openPerfs = [];
  const openFeatures = [];

  const scanDir = (relDir, openList) => {
    const absDir = path.join(root, relDir);
    if (!existsSync(absDir)) return;
    for (const entry of readdirSync(absDir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
      if (['README.md', 'GUIDE.md', 'GUIDE-LITE.md'].includes(entry.name)) continue;
      const match = /^([A-Z]{1,2})([0-9]{2})-[a-z0-9][a-z0-9-]*\.md$/.exec(entry.name);
      if (!match) continue;
      const [, prefix, digits] = match;
      const num = Number(digits);
      if (prefix in maxByPrefix && num > maxByPrefix[prefix]) {
        maxByPrefix[prefix] = num;
      }
      if (openList) {
        const firstLine = readFileSync(path.join(absDir, entry.name), 'utf8').split(/\r?\n/, 1)[0] ?? '';
        openList.push({
          id: `${prefix}${digits}`,
          path: `${relDir}/${entry.name}`,
          title: firstLine.replace(/^#\s*/, '').trim(),
        });
      }
    }
  };

  scanDir('_performances', openPerfs);
  scanDir('_performances/_completed', null);
  scanDir('_features', openFeatures);
  scanDir('_features/_completed', null);

  openPerfs.sort((a, b) => a.id.localeCompare(b.id));
  openFeatures.sort((a, b) => a.id.localeCompare(b.id));
  const nextIds = Object.fromEntries(
    Object.entries(TICKET_SERIES).map(([series, prefixes]) => {
      const prefix = prefixes.find(candidate => maxByPrefix[candidate] < 99) ?? prefixes.at(-1);
      return [series, `${prefix}${String(maxByPrefix[prefix] + 1).padStart(2, '0')}`];
    }),
  );
  return { openPerfs, openFeatures, nextIds };
}

function collectGitHotspots(root) {
  const result = spawnSync(
    'git',
    ['--no-pager', 'log', '--no-merges', '-n', '30', '--name-only', '--pretty=format:'],
    { cwd: root, encoding: 'utf8', timeout: 15_000 },
  );
  if (result.status !== 0) return [];
  const counts = new Map();
  for (const raw of result.stdout.split(/\r?\n/)) {
    const file = raw.trim();
    if (!file || !existsSync(path.join(root, file))) continue;
    counts.set(file, (counts.get(file) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 10)
    .map(([file, commits]) => ({ file, commits }));
}

function checkManifestAndDirectories(root) {
  const violations = [];
  const tomlPath = path.join(root, 'Tsuzuri.toml');
  if (!existsSync(tomlPath)) {
    violations.push({
      id: 'tsuzuri_toml_sources_drift',
      file: 'Tsuzuri.toml',
      detail: 'Root Tsuzuri.toml is missing.',
    });
  } else {
    const toml = readFileSync(tomlPath, 'utf8');
    if (!/^\[sources\]/m.test(toml)) {
      violations.push({
        id: 'tsuzuri_toml_sources_drift',
        file: 'Tsuzuri.toml',
        detail: 'Root Tsuzuri.toml lacks a [sources] section.',
      });
    } else {
      const excludesMatch = /^\s*excludes\s*=\s*\[([^\]]*)\]/m.exec(toml);
      const excluded = new Set(
        excludesMatch
          ? [...excludesMatch[1].matchAll(/"([^"]+)"/g)].map(m => m[1])
          : [],
      );
      for (const req of REQUIRED_EXCLUDES) {
        if (existsSync(path.join(root, req)) && !excluded.has(req)) {
          violations.push({
            id: 'tsuzuri_toml_sources_drift',
            file: 'Tsuzuri.toml',
            detail: `Tsuzuri.toml [sources].excludes lacks '${req}'.`,
          });
        }
      }
      for (const [osKey, dirName, re] of PLATFORM_SOURCE_DIRS) {
        if (!existsSync(path.join(root, dirName))) continue;
        if (!re.test(toml)) {
          violations.push({
            id: 'tsuzuri_toml_sources_drift',
            file: 'Tsuzuri.toml',
            detail: `Tsuzuri.toml [sources].${osKey} does not register '${dirName}/'.`,
          });
        }
      }
    }
  }

  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith('.') || entry.name === 'target') continue;
    if (!entry.name.startsWith('_') && !/^[A-Z][A-Za-z0-9]*$/.test(entry.name)) {
      violations.push({
        id: 'non_library_dir_prefix_violation',
        file: entry.name,
        detail: `Top-level directory '${entry.name}/' must be PascalCase (library module) or '_'-prefixed (non-library).`,
      });
    }
  }

  return violations;
}

function resolveCompilerBinary(root, explicitBin) {
  const configured = explicitBin !== undefined ? explicitBin : process.env.TSUZURI_BIN;
  if (configured !== undefined && configured !== '') {
    const resolved = path.resolve(root, configured);
    return existsSync(resolved)
      ? { path: resolved, missingReason: null }
      : { path: null, missingReason: `Configured TSUZURI_BIN not found at ${resolved}` };
  }
  const which = spawnSync('sh', ['-c', 'command -v tsuzuri'], { cwd: root, encoding: 'utf8' });
  if (which.status === 0 && which.stdout.trim()) {
    return { path: which.stdout.trim(), missingReason: null };
  }
  for (const candidate of [
    path.resolve(root, '../tsuzuri-lang/target/release/tsuzuri'),
    path.resolve(root, '../tsuzuri-lang/target/debug/tsuzuri'),
  ]) {
    if (existsSync(candidate)) return { path: candidate, missingReason: null };
  }
  return {
    path: null,
    missingReason: 'No tsuzuri compiler binary found in TSUZURI_BIN, PATH, or ../tsuzuri-lang/target/',
  };
}

function checkPreventiveScripts(root, options = {}) {
  const violations = [];
  const incompleteChecks = [];

  const styleScript = path.join(root, '_scripts', 'check-api-style.sh');
  if (existsSync(styleScript)) {
    const compiler = resolveCompilerBinary(root, options.compilerBin);
    if (!compiler.path) {
      incompleteChecks.push({
        id: 'api_style_compiler_unavailable',
        file: '_scripts/check-api-style.sh',
        detail: `${compiler.missingReason}; formatting and API style check was skipped.`,
      });
    } else {
      const envPath = `${path.dirname(compiler.path)}${path.delimiter}${process.env.PATH ?? ''}`;
      const res = spawnSync('sh', [styleScript], {
        cwd: root,
        encoding: 'utf8',
        timeout: 60_000,
        env: { ...process.env, TSUZURI_BIN: compiler.path, PATH: envPath },
      });
      if (res.status !== 0) {
        const combined = `${res.stdout ?? ''}\n${res.stderr ?? ''}`.trim();
        violations.push({
          id: 'api_style_violation',
          file: '_scripts/check-api-style.sh',
          detail: `_scripts/check-api-style.sh failed: ${combined.split('\n')[0]}`,
        });
      }
    }
  }

  const repoKbAbs = path.join(root, '_scripts', 'repo-kb.mjs');
  if (existsSync(repoKbAbs)) {
    const res = spawnSync(process.execPath, [repoKbAbs, 'verify'], {
      cwd: root,
      encoding: 'utf8',
      timeout: 30_000,
    });
    if (res.status !== 0) {
      const combined = `${res.stdout ?? ''}\n${res.stderr ?? ''}`.trim();
      violations.push({
        id: 'repo_kb_drift',
        file: '_scripts/repo-kb.mjs',
        detail: `_scripts/repo-kb.mjs verify failed: ${combined.split('\n')[0]}`,
      });
    } else {
      const manifestPath = path.join(root, 'target', 'repo-kb', 'manifest.json');
      try {
        const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
        if (Array.isArray(manifest.warnings) && manifest.warnings.length > 0) {
          violations.push({
            id: 'repo_kb_drift',
            file: 'target/repo-kb/manifest.json',
            detail: `repo-kb manifest contains ${manifest.warnings.length} warning(s): ${manifest.warnings[0]}`,
          });
        }
      } catch (error) {
        incompleteChecks.push({
          id: 'repo_kb_manifest_unreadable',
          file: 'target/repo-kb/manifest.json',
          detail: `Could not read repo-kb manifest warnings: ${error instanceof Error ? error.message : String(error)}`,
        });
      }
    }
  }

  return { violations, incompleteChecks };
}

export function measureT0Check(root, runnerOptions = {}) {
  const compiler = resolveCompilerBinary(root, runnerOptions.compilerBin);
  if (!compiler.path && !runnerOptions.cmd) {
    return {
      ok: false,
      timedOut: false,
      seconds: null,
      queueSeconds: 0,
      missingReason: compiler.missingReason,
    };
  }
  const timeoutMs = runnerOptions.timeoutMs ?? 120_000;
  const slotScript = runnerOptions.slotScript ?? path.join(root, '_scripts', 'slot.mjs');
  const cmd = runnerOptions.cmd ?? compiler.path;
  const cmdArgs = runnerOptions.args ?? ['check', path.join(root, 'Akari.tz'), '--deny-warnings'];

  const outerStart = Date.now();
  const useSlot = existsSync(slotScript);
  const probeScript = [
    'const { spawnSync } = require("node:child_process");',
    'const start = Date.now();',
    'const r = spawnSync(process.argv[1], process.argv.slice(2), { stdio: ["ignore", "ignore", "pipe"] });',
    'if (r.stderr) process.stderr.write(r.stderr);',
    'process.stdout.write("__AKARI_T0_MS__=" + (Date.now() - start) + "\\n");',
    'process.exit(r.status ?? 1);',
  ].join(' ');
  const runArgs = useSlot
    ? [slotScript, '--', process.execPath, '-e', probeScript, cmd, ...cmdArgs]
    : ['-e', probeScript, cmd, ...cmdArgs];

  const res = spawnSync(process.execPath, runArgs, {
    cwd: root,
    encoding: 'utf8',
    timeout: timeoutMs,
    env: runnerOptions.env ?? process.env,
  });
  const totalMs = Date.now() - outerStart;
  const marker = /__AKARI_T0_MS__=(\d+)/.exec(res.stdout ?? '');
  const innerMs = marker ? Number(marker[1]) : null;
  const timedOut = Boolean(res.error?.code === 'ETIMEDOUT' || res.signal);
  return {
    ok: res.status === 0 && !timedOut && innerMs !== null,
    timedOut,
    seconds: innerMs !== null ? +(innerMs / 1000).toFixed(2) : null,
    queueSeconds: innerMs !== null ? +Math.max(0, (totalMs - innerMs) / 1000).toFixed(2) : +(totalMs / 1000).toFixed(2),
  };
}

function collectGitHubTelemetry(root, ghOptions = {}) {
  const ghCmd = ghOptions.ghCmd ?? 'gh';
  const telemetry = {
    available: false,
    runsAvailable: false,
    prsAvailable: false,
    ciMedianMinutes: null,
    recentPrs: [],
    prReviewRounds: null,
    errors: [],
  };
  try {
    const runsRaw = execFileSync(
      ghCmd,
      ['run', 'list', '--workflow', 'ci.yml', '--status', 'completed', '--limit', '10', '--json', 'databaseId,conclusion,createdAt,updatedAt,event'],
      { cwd: root, encoding: 'utf8', timeout: 20_000, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    const runs = JSON.parse(runsRaw);
    const durationsMin = runs
      .filter(r => r.conclusion === 'success' && r.createdAt && r.updatedAt)
      .map(r => (Date.parse(r.updatedAt) - Date.parse(r.createdAt)) / 60_000)
      .filter(n => Number.isFinite(n) && n > 0);
    telemetry.runsAvailable = true;
    telemetry.ciMedianMinutes = durationsMin.length ? +median(durationsMin).toFixed(1) : null;
  } catch (error) {
    telemetry.errors.push({
      stage: 'ci_runs',
      message: (error instanceof Error ? error.message : String(error)).split('\n')[0],
    });
  }

  try {
    const prsRaw = execFileSync(
      ghCmd,
      ['pr', 'list', '--state', 'merged', '--limit', '5', '--json', 'number,title,createdAt,mergedAt'],
      { cwd: root, encoding: 'utf8', timeout: 20_000, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    const prs = JSON.parse(prsRaw);
    telemetry.prsAvailable = true;
    telemetry.recentPrs = prs.map(pr => ({
      number: pr.number,
      title: pr.title,
      leadMinutes:
        pr.createdAt && pr.mergedAt
          ? +((Date.parse(pr.mergedAt) - Date.parse(pr.createdAt)) / 60_000).toFixed(1)
          : null,
      reviewRounds: null,
    }));
  } catch (error) {
    telemetry.errors.push({
      stage: 'merged_prs',
      message: (error instanceof Error ? error.message : String(error)).split('\n')[0],
    });
  }

  try {
    for (const pr of telemetry.recentPrs) {
      const reviewsRaw = execFileSync(
        ghCmd,
        ['pr', 'view', String(pr.number), '--json', 'reviews'],
        { cwd: root, encoding: 'utf8', timeout: 20_000, maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] },
      );
      pr.reviewRounds = (JSON.parse(reviewsRaw).reviews ?? []).filter(r =>
        (r.author?.login ?? '').startsWith('copilot-pull-request-reviewer'),
      ).length;
    }
    const rounds = telemetry.recentPrs.map(pr => pr.reviewRounds).filter(n => n > 0);
    if (rounds.length) {
      telemetry.prReviewRounds = {
        reviewedPrs: rounds.length,
        median: +median(rounds).toFixed(1),
        max: Math.max(...rounds),
      };
    }
  } catch (error) {
    telemetry.errors.push({
      stage: 'pr_reviews',
      message: (error instanceof Error ? error.message : String(error)).split('\n')[0],
    });
  }

  telemetry.available = telemetry.runsAvailable && telemetry.prsAvailable;
  return telemetry;
}

export function auditRepository(root = defaultRoot, options = {}) {
  const { measureT0 = false, withGitHub = false, skipScripts = false } = options;

  const tzFiles = walkFiles(root, p => /\.(tz|tt|tc)$/.test(p));
  const docFiles = [
    ...walkFiles(path.join(root, '_features'), p => p.endsWith('.md')),
    ...walkFiles(path.join(root, '_performances'), p => p.endsWith('.md')),
    ...['README.md', 'AGENTS.md']
      .map(name => path.join(root, name))
      .filter(p => existsSync(p)),
  ];

  const tzRanked = tzFiles
    .map(p => ({ file: rel(root, p), lines: countLines(readFileSync(p, 'utf8')) }))
    .sort((a, b) => b.lines - a.lines || a.file.localeCompare(b.file));
  const docRanked = docFiles
    .map(p => ({ file: rel(root, p), bytes: statSync(p).size }))
    .sort((a, b) => b.bytes - a.bytes || a.file.localeCompare(b.file));

  const triggers = [];
  const watches = [];

  for (const item of tzRanked) {
    if (item.lines > THRESHOLDS.tzLinesTrigger) {
      triggers.push({
        id: 'tz_file_lines_exceeded',
        file: item.file,
        value: item.lines,
        threshold: THRESHOLDS.tzLinesTrigger,
        action: 'Split cohesive responsibilities (shaders, FFI bindings, text shaping, or scene helpers) into submodules.',
      });
    } else if (item.lines > THRESHOLDS.tzLinesWatch) {
      watches.push({
        id: 'tz_file_lines_watch',
        file: item.file,
        value: item.lines,
        threshold: THRESHOLDS.tzLinesWatch,
      });
    }
  }

  for (const item of docRanked) {
    if (item.bytes > THRESHOLDS.docBytesTrigger) {
      triggers.push({
        id: 'doc_file_bytes_exceeded',
        file: item.file,
        value: item.bytes,
        threshold: THRESHOLDS.docBytesTrigger,
        action: 'Split large documentation or wave report into smaller topic/appendix files.',
      });
    } else if (item.bytes > THRESHOLDS.docBytesWatch) {
      watches.push({
        id: 'doc_file_bytes_watch',
        file: item.file,
        value: item.bytes,
        threshold: THRESHOLDS.docBytesWatch,
      });
    }
  }

  const t0 = measureT0 ? measureT0Check(root, options.t0RunnerOptions) : null;
  if (t0 && t0.ok && t0.seconds !== null && t0.seconds > THRESHOLDS.t0CheckSecondsTrigger) {
    triggers.push({
      id: 't0_check_seconds_exceeded',
      file: 'Akari.tz',
      value: t0.seconds,
      threshold: THRESHOLDS.t0CheckSecondsTrigger,
      action: 'Split large modules or reduce cross-module coupling to keep `tsuzuri check Akari.tz` under 15s.',
    });
  }

  const github = withGitHub ? collectGitHubTelemetry(root, options.ghOptions) : null;
  if (
    github?.ciMedianMinutes !== null &&
    github?.ciMedianMinutes !== undefined &&
    github.ciMedianMinutes > THRESHOLDS.ciWorkflowMinutesTrigger
  ) {
    triggers.push({
      id: 'ci_workflow_minutes_exceeded',
      file: '.github/workflows/ci.yml',
      value: github.ciMedianMinutes,
      threshold: THRESHOLDS.ciWorkflowMinutesTrigger,
      action: 'Cache toolchain extraction or split E2E verification steps in .github/workflows/ci.yml.',
    });
  }

  const reviewRounds = github?.prReviewRounds?.median ?? null;
  if (reviewRounds !== null && reviewRounds > THRESHOLDS.prReviewRoundsTrigger) {
    triggers.push({
      id: 'pr_review_rounds_exceeded',
      file: '.github/copilot-instructions.md',
      value: reviewRounds,
      threshold: THRESHOLDS.prReviewRoundsTrigger,
      action: 'Run `node _scripts/check-pr-ready.mjs` before opening a PR, settle reviews within three rounds, and tighten .github/copilot-instructions.md.',
    });
  } else if (reviewRounds !== null && reviewRounds > THRESHOLDS.prReviewRoundsWatch) {
    watches.push({
      id: 'pr_review_rounds_watch',
      file: '.github/copilot-instructions.md',
      value: reviewRounds,
      threshold: THRESHOLDS.prReviewRoundsWatch,
    });
  }

  const manifestViolations = checkManifestAndDirectories(root);
  const scriptChecks = skipScripts
    ? { violations: [], incompleteChecks: [] }
    : checkPreventiveScripts(root, options);

  const incompleteChecks = [...scriptChecks.incompleteChecks];
  if (github?.errors?.length) {
    for (const err of github.errors) {
      incompleteChecks.push({
        id: `github_${err.stage}_unavailable`,
        file: '.github/workflows/ci.yml',
        detail: `GitHub telemetry (${err.stage}) failed: ${err.message}`,
      });
    }
  }
  if (t0 && !t0.ok) {
    incompleteChecks.push({
      id: 't0_check_failed',
      file: 'Akari.tz',
      detail: t0.missingReason
        ? t0.missingReason
        : t0.timedOut
          ? 'T0 check timed out before completing.'
          : 'T0 check exited non-zero.',
    });
  }

  const violations = [...manifestViolations, ...scriptChecks.violations];

  return {
    thresholds: THRESHOLDS,
    scale: {
      tzFileCount: tzFiles.length,
      tzTotalLines: tzRanked.reduce((sum, x) => sum + x.lines, 0),
      docFileCount: docFiles.length,
      topTzFiles: tzRanked.slice(0, 10),
      topDocFiles: docRanked.slice(0, 6),
    },
    t0,
    github,
    hotspots: collectGitHotspots(root),
    tickets: scanTickets(root),
    triggers,
    watches,
    violations,
    incompleteChecks,
  };
}

export function renderMarkdownReport(report) {
  const lines = [
    '# Development Velocity Audit Report (akari)',
    '',
    `- Tsuzuri files: ${report.scale.tzFileCount} (${report.scale.tzTotalLines} lines)`,
    `- Markdown docs & tickets: ${report.scale.docFileCount}`,
  ];
  if (report.t0) {
    lines.push(`- T0 check: ${report.t0.seconds ?? 'N/A'}s (queue=${report.t0.queueSeconds}s, ok=${report.t0.ok})`);
  }
  if (report.github?.runsAvailable) {
    lines.push(`- ci.yml median duration: ${report.github.ciMedianMinutes ?? 'N/A'} min`);
  }
  if (report.github?.prReviewRounds) {
    const rounds = report.github.prReviewRounds;
    lines.push(
      `- Copilot review rounds per merged PR: median ${rounds.median}, max ${rounds.max} (${rounds.reviewedPrs} reviewed PRs)`,
    );
  }
  const next = report.tickets.nextIds;
  lines.push(
    `- Next ticket IDs: F=${next.F}, FW=${next.FW}, PX=${next.PX}, PR=${next.PR}, PM=${next.PM}, PB=${next.PB}`,
  );
  lines.push(`- Triggers fired: ${report.triggers.length}`);
  for (const t of report.triggers) {
    lines.push(`  - [TRIGGER] ${t.id}: ${t.file} (${t.value} > ${t.threshold}) -> ${t.action}`);
  }
  lines.push(`- Preventive rule violations: ${report.violations.length}`);
  for (const v of report.violations) {
    lines.push(`  - [VIOLATION] ${v.id}: ${v.file} — ${v.detail}`);
  }
  if (report.incompleteChecks?.length) {
    lines.push(`- Incomplete checks: ${report.incompleteChecks.length}`);
    for (const ic of report.incompleteChecks) {
      lines.push(`  - [INCOMPLETE] ${ic.id}: ${ic.file} — ${ic.detail}`);
    }
  }
  if (report.watches.length) {
    lines.push(`- Advisory watches: ${report.watches.length}`);
    for (const w of report.watches) {
      lines.push(`  - [WATCH] ${w.id}: ${w.file} (${w.value} > ${w.threshold})`);
    }
  }
  return lines.join('\n') + '\n';
}

export function parseArgs(argv) {
  const options = { root: defaultRoot, json: false, measureT0: false, withGitHub: false, skipScripts: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--json') options.json = true;
    else if (arg === '--measure-t0') options.measureT0 = true;
    else if (arg === '--with-github') options.withGitHub = true;
    else if (arg === '--skip-scripts') options.skipScripts = true;
    else if (arg === '--root') {
      const value = argv[++i];
      if (!value) throw new Error('--root requires a directory path');
      options.root = path.resolve(value);
    } else {
      throw new Error('Usage: audit-velocity.mjs [--root DIR] [--json] [--measure-t0] [--with-github] [--skip-scripts]');
    }
  }
  return options;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    const report = auditRepository(opts.root, opts);
    if (opts.json) {
      process.stdout.write(JSON.stringify(report, null, 2) + '\n');
    } else {
      process.stdout.write(renderMarkdownReport(report));
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
