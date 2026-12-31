import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { normalizeCompilerPath, parseReleaseVersion, verifyRepoVersion } from './verify-release.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function writeFixture(dir, { rootVersion = '2026.1231.1', akariVersion = '2026.1231.1', exampleVersion = '2026.1231.1', readme = '' } = {}) {
    mkdirSync(join(dir, '_examples', 'counter_ime'), { recursive: true });
    writeFileSync(
        join(dir, 'Tsuzuri.toml'),
        `[package]\nname = "akari"\nversion = "${rootVersion}"\nnamespace = "Akari"\n`,
        'utf8',
    );
    writeFileSync(
        join(dir, 'Akari.tz'),
        `namespace Akari\npure def version :: string = "${akariVersion}"\n`,
        'utf8',
    );
    writeFileSync(
        join(dir, '_examples', 'counter_ime', 'Tsuzuri.toml'),
        `[package]\nname = "counter-ime"\nversion = "${exampleVersion}"\nnamespace = "CounterIme"\n`,
        'utf8',
    );
    if (readme) {
        writeFileSync(join(dir, 'README.md'), readme, 'utf8');
    }
}

test('parseReleaseVersion accepts valid build-date versions', () => {
    assert.deepEqual(parseReleaseVersion('2026.1231.1'), {
        version: '2026.1231.1',
        year: 2026,
        month: 12,
        day: 31,
        mmdd: 1231,
        sequence: 1,
        isoDate: '2026-12-31',
    });
    assert.deepEqual(parseReleaseVersion('2027.105.3'), {
        version: '2027.105.3',
        year: 2027,
        month: 1,
        day: 5,
        mmdd: 105,
        sequence: 3,
        isoDate: '2027-01-05',
    });
});

test('parseReleaseVersion rejects malformed or impossible dates', () => {
    for (const bad of [
        '0.1.0',
        '2026.0105.1',
        '2026.230.1',
        '2026.1301.1',
        '2026.1231.0',
        '2026.1231.1+stable.1',
    ]) {
        assert.throws(() => parseReleaseVersion(bad), `expected rejection for '${bad}'`);
    }
});

test('verifyRepoVersion passes on the repository root', () => {
    const info = verifyRepoVersion(repoRoot, { tag: 'v2026.1231.1' });
    assert.equal(info.name, 'akari');
    assert.equal(info.version, '2026.1231.1');
    assert.equal(info.tag, 'v2026.1231.1');
});

test('verifyRepoVersion detects mismatches across files, tags, and README snippets', () => {
    const dir = mkdtempSync(join(tmpdir(), 'akari-verify-release-'));
    try {
        const expectedSha = 'a'.repeat(64);
        const goodReadme = `akari = { tzlib = "https://github.com/tatsuya-midorikawa/akari/releases/download/v2026.1231.1/akari-2026.1231.1.tzlib", sha256 = "${expectedSha}", capabilities = ["ffi", "time"] }\n`;

        writeFixture(dir, { readme: goodReadme });
        assert.equal(verifyRepoVersion(dir, { tag: 'v2026.1231.1', expectedContentSha256: expectedSha }).version, '2026.1231.1');

        writeFixture(dir, { akariVersion: '2026.1230.1', readme: goodReadme });
        assert.throws(() => verifyRepoVersion(dir), /Akari\.tz/);

        writeFixture(dir, { exampleVersion: '2026.1230.1', readme: goodReadme });
        assert.throws(() => verifyRepoVersion(dir), /_examples\/counter_ime\/Tsuzuri\.toml/);

        writeFixture(dir, { readme: goodReadme });
        assert.throws(() => verifyRepoVersion(dir, { tag: 'v2026.1231.2' }), /tag 'v2026\.1231\.2'/);

        writeFixture(dir, {
            readme: goodReadme.replace('v2026.1231.1', 'v2026.1230.1'),
        });
        assert.throws(() => verifyRepoVersion(dir), /README\.md/);

        writeFixture(dir, {
            readme: goodReadme.replace(expectedSha, 'b'.repeat(64)),
        });
        assert.throws(() => verifyRepoVersion(dir, { expectedContentSha256: expectedSha }), /sha256 mismatch/);
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});

test('normalizeCompilerPath resolves relative filesystem paths and preserves PATH names', () => {
    const dir = mkdtempSync(join(tmpdir(), 'akari-compiler-path-'));
    try {
        const localBin = join(dir, 'tsuzuri.exe');
        writeFileSync(localBin, '', 'utf8');
        assert.equal(normalizeCompilerPath('./target/toolchain/bin/tsuzuri', dir), resolve(dir, './target/toolchain/bin/tsuzuri'));
        assert.equal(normalizeCompilerPath('tsuzuri.exe', dir), localBin);
        assert.equal(normalizeCompilerPath('tsuzuri', dir), 'tsuzuri');
        assert.equal(normalizeCompilerPath(localBin, dir), localBin);
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});
