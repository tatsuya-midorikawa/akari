// Release version verifier and `.tzlib` packager for akari.
// Validates YYYY.MMDD.N versions across manifests, Akari.tz, tags, and README.md,
// builds the deterministic `.tzlib`, checks `tsuzuri publish --tzlib-url` metadata,
// and runs an isolated `tsuzuri fetch` consumer smoke test across all targets.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolveCompiler } from './check-api-style.mjs';

const defaultRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const VERSION_RE = /^([1-9]\d{3})\.(1[0-2](?:0[1-9]|[12]\d|3[01])|[1-9](?:0[1-9]|[12]\d|3[01]))\.([1-9]\d*)$/;
const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const HEX64_RE = /^[0-9a-f]{64}$/;
const MAX_SEGMENT = 2147483647;

const PKG_NAME_RE = /^\s*name\s*=\s*"([^"]+)"/m;
const PKG_VERSION_RE = /^\s*version\s*=\s*"([^"]+)"/m;
const AKARI_VERSION_RE = /^pure\s+def\s+version\s*::\s*string\s*=\s*"([^"]+)"/m;
const README_TZLIB_URL_RE = /releases\/download\/v([^/\s"]+)\/akari-([^/\s"]+)\.tzlib/;
const README_SHA256_RE = /sha256\s*=\s*"([^"]+)"/;
const BAD_URL_CHAR_RE = /[\s@?#\\]/;
const LINE_SPLIT_RE = /\r?\n/;

const CROSS_TARGETS = [
    'aarch64-apple-darwin',
    'x86_64-pc-windows-msvc',
    'x86_64-unknown-linux-gnu',
];

export function parseReleaseVersion(version) {
    if (typeof version !== 'string') {
        throw new Error('release version must be a string in YYYY.MMDD.N format');
    }
    const match = VERSION_RE.exec(version);
    if (!match) {
        throw new Error(`invalid release version '${version}': expected YYYY.MMDD.N without leading zeros`);
    }
    const year = Number(match[1]);
    const mmdd = Number(match[2]);
    const month = Math.floor(mmdd / 100);
    const day = mmdd % 100;
    const sequence = Number(match[3]);
    if (!Number.isSafeInteger(sequence) || sequence > MAX_SEGMENT) {
        throw new Error(`invalid release sequence in '${version}'`);
    }
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
        throw new Error(`invalid calendar date in release version '${version}'`);
    }
    const isoDate = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return { version, year, month, day, mmdd, sequence, isoDate };
}

function readPackageSection(manifestText, fileLabel) {
    const startMatch = /^\[package\]\s*$/m.exec(manifestText);
    if (!startMatch) {
        throw new Error(`${fileLabel}: missing [package] section`);
    }
    const afterStart = manifestText.slice(startMatch.index + startMatch[0].length);
    const nextSectionIdx = afterStart.search(/^\[[^\]]+\]\s*$/m);
    return nextSectionIdx === -1 ? afterStart : afterStart.slice(0, nextSectionIdx);
}

function verifyReadmeSnippet(readmePath, version, expectedContentSha256) {
    let text;
    try {
        text = readFileSync(readmePath, 'utf8');
    } catch (error) {
        if (error && error.code === 'ENOENT') return;
        throw error;
    }
    const lines = text.split(LINE_SPLIT_RE);
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const urlMatch = README_TZLIB_URL_RE.exec(line);
        if (!urlMatch) continue;
        const [, tagVer, fileVer] = urlMatch;
        if (tagVer !== version || fileVer !== version) {
            throw new Error(
                `README.md:${i + 1}: .tzlib URL version mismatch (tag v${tagVer}, file ${fileVer}, expected ${version})`,
            );
        }
        if (expectedContentSha256) {
            const shaMatch = README_SHA256_RE.exec(line);
            if (!shaMatch || shaMatch[1] !== expectedContentSha256) {
                const actual = shaMatch ? shaMatch[1] : '<missing>';
                throw new Error(
                    `README.md:${i + 1}: sha256 mismatch (found '${actual}', expected '${expectedContentSha256}')`,
                );
            }
        }
    }
}

export function verifyRepoVersion(root = defaultRoot, { tag = '', expectedContentSha256 = '' } = {}) {
    const rootManifest = readFileSync(join(root, 'Tsuzuri.toml'), 'utf8');
    const rootPkg = readPackageSection(rootManifest, 'Tsuzuri.toml');
    const nameMatch = PKG_NAME_RE.exec(rootPkg);
    if (!nameMatch || nameMatch[1] !== 'akari') {
        throw new Error(`Tsuzuri.toml: expected package name 'akari', found '${nameMatch ? nameMatch[1] : ''}'`);
    }
    const versionMatch = PKG_VERSION_RE.exec(rootPkg);
    if (!versionMatch) {
        throw new Error('Tsuzuri.toml: missing [package] version');
    }
    const parsed = parseReleaseVersion(versionMatch[1]);

    const akariSource = readFileSync(join(root, 'Akari.tz'), 'utf8');
    const akariMatch = AKARI_VERSION_RE.exec(akariSource);
    if (!akariMatch || akariMatch[1] !== parsed.version) {
        throw new Error(
            `Akari.tz: version '${akariMatch ? akariMatch[1] : '<missing>'}' does not match Tsuzuri.toml '${parsed.version}'`,
        );
    }

    const exampleManifest = readFileSync(join(root, '_examples', 'counter_ime', 'Tsuzuri.toml'), 'utf8');
    const examplePkg = readPackageSection(exampleManifest, '_examples/counter_ime/Tsuzuri.toml');
    const exampleMatch = PKG_VERSION_RE.exec(examplePkg);
    if (!exampleMatch || exampleMatch[1] !== parsed.version) {
        throw new Error(
            `_examples/counter_ime/Tsuzuri.toml: version '${exampleMatch ? exampleMatch[1] : '<missing>'}' does not match Tsuzuri.toml '${parsed.version}'`,
        );
    }

    const expectedTag = `v${parsed.version}`;
    if (tag && tag !== expectedTag) {
        throw new Error(`tag '${tag}' does not match expected '${expectedTag}'`);
    }

    verifyReadmeSnippet(join(root, 'README.md'), parsed.version, expectedContentSha256);
    return { name: 'akari', version: parsed.version, tag: expectedTag, isoDate: parsed.isoDate };
}

function runCommand(command, args, { env = process.env, cwd = defaultRoot } = {}) {
    const result = spawnSync(command, args, {
        cwd,
        env,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        maxBuffer: 64 * 1024 * 1024,
    });
    if (result.error) {
        throw result.error;
    }
    if (result.status !== 0) {
        const detail = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim();
        throw new Error(`command failed (${result.status}): ${command} ${args.join(' ')}\n${detail}`);
    }
    return result.stdout ?? '';
}

function sha256File(filePath) {
    return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

function runConsumerSmoke(compiler, tzlibPath, assetName, version, contentSha256) {
    const smokeDir = mkdtempSync(join(tmpdir(), 'akari-tzlib-smoke-'));
    try {
        let candidatePath = tzlibPath;
        let fileUrl = pathToFileURL(candidatePath).href;
        if (BAD_URL_CHAR_RE.test(fileUrl)) {
            candidatePath = join(smokeDir, assetName);
            copyFileSync(tzlibPath, candidatePath);
            fileUrl = pathToFileURL(candidatePath).href;
        }
        if (BAD_URL_CHAR_RE.test(fileUrl)) {
            throw new Error(`smoke test file URL contains disallowed characters: ${fileUrl}`);
        }

        const manifest = [
            '[package]',
            'name = "tzlib-smoke"',
            `version = "${version}"`,
            'namespace = "TzlibSmoke"',
            '',
            '[dependencies]',
            `akari = { tzlib = "${fileUrl}", sha256 = "${contentSha256}", capabilities = ["ffi", "time"] }`,
            '',
            '[capabilities]',
            'allow = ["ffi", "time"]',
            '',
        ].join('\n');
        const mainTz = [
            'namespace TzlibSmoke',
            '',
            'using Akari',
            '',
            'test "tzlib consumer layout and version" =',
            '    let node: Node<unit> = Node.text (Akari.version())',
            '    let ime = ImeState.empty()',
            '    let layout = node |> Flex.compute Flex.measure ime (Geom.size 200.0 40.0)',
            `    assert (Akari.version() == "${version}" && layout.texts.length == 1)`,
            '',
        ].join('\n');
        writeFileSync(join(smokeDir, 'Tsuzuri.toml'), manifest, 'utf8');
        writeFileSync(join(smokeDir, 'Main.tz'), mainTz, 'utf8');

        const env = { ...process.env, TSUZURI_CACHE_DIR: join(smokeDir, 'cache') };
        runCommand(compiler, ['fetch', smokeDir], { env, cwd: smokeDir });

        const lock = JSON.parse(readFileSync(join(smokeDir, 'Tsuzuri.lock'), 'utf8'));
        if (lock.format !== 3 || !Array.isArray(lock.packages) || lock.packages.length !== 1) {
            throw new Error(`unexpected Tsuzuri.lock format: ${JSON.stringify(lock)}`);
        }
        if (lock.packages[0].sha256 !== contentSha256) {
            throw new Error(
                `Tsuzuri.lock sha256 mismatch: found '${lock.packages[0].sha256}', expected '${contentSha256}'`,
            );
        }

        for (const target of CROSS_TARGETS) {
            runCommand(compiler, ['check', smokeDir, '--target', target, '--deny-warnings'], { env, cwd: smokeDir });
        }
        runCommand(compiler, ['test', smokeDir, '-O0', '--no-kg'], { env, cwd: smokeDir });
    } finally {
        rmSync(smokeDir, { recursive: true, force: true });
    }
}

function renderReleaseNotes({ version, tag, assetName, releaseUrl, contentSha256, archiveSha256 }) {
    return [
        `## akari ${tag}`,
        '',
        '### Tsuzuri.toml での利用方法',
        '',
        '```toml',
        '[dependencies]',
        `akari = { tzlib = "${releaseUrl}", sha256 = "${contentSha256}", capabilities = ["ffi", "time"] }`,
        '```',
        '',
        '設定後に `tsuzuri fetch .` を実行すると、`Tsuzuri.lock` とローカルパッケージストアへ取得されます。',
        '',
        '### ハッシュ値',
        '',
        `- \`content_sha256\`（\`Tsuzuri.toml\` の \`sha256\` に指定する値）: \`${contentSha256}\``,
        `- ファイル SHA-256（\`${assetName}.sha256\` の値）: \`${archiveSha256}\``,
        `- バージョン: \`${version}\``,
        '',
    ].join('\n');
}

export function normalizeCompilerPath(raw, baseDir = process.cwd()) {
    if (!raw || isAbsolute(raw)) return raw;
    if (raw.includes('/') || raw.includes('\\')) return resolve(baseDir, raw);
    const candidate = resolve(baseDir, raw);
    try {
        return statSync(candidate).isFile() ? candidate : raw;
    } catch (error) {
        if (error && (error.code === 'ENOENT' || error.code === 'ENOTDIR')) return raw;
        throw error;
    }
}

export function packageRelease(root = defaultRoot, { repo = 'tatsuya-midorikawa/akari', outDir, tag = '', compiler = null } = {}) {
    if (!REPO_RE.test(repo)) {
        throw new Error(`invalid repository name '${repo}': expected owner/repo`);
    }
    if (!outDir) {
        throw new Error('--out-dir is required');
    }
    const info = verifyRepoVersion(root, { tag });
    const tz = normalizeCompilerPath(compiler ?? resolveCompiler(root));
    if (!tz) {
        throw new Error('tsuzuri compiler binary not found');
    }

    const resolvedOut = resolve(outDir);
    mkdirSync(resolvedOut, { recursive: true });
    const assetName = `akari-${info.version}.tzlib`;
    const tzlibPath = join(resolvedOut, assetName);
    const releaseUrl = `https://github.com/${repo}/releases/download/${info.tag}/${assetName}`;

    runCommand(tz, ['build', root, '--emit', 'tzlib', '--deny-warnings', '--no-kg', '-o', tzlibPath], { cwd: root });
    const archiveSha256 = sha256File(tzlibPath);

    const publishRaw = runCommand(tz, ['publish', root, '--tzlib-url', releaseUrl, '--tzlib', tzlibPath], { cwd: root });
    const entry = JSON.parse(publishRaw);
    if (entry.version !== info.version) {
        throw new Error(`publish entry version '${entry.version}' does not match '${info.version}'`);
    }
    if (entry.tzlib !== releaseUrl) {
        throw new Error(`publish entry tzlib URL '${entry.tzlib}' does not match '${releaseUrl}'`);
    }
    if (!HEX64_RE.test(entry.sha256 ?? '')) {
        throw new Error(`publish entry sha256 is invalid: '${entry.sha256}'`);
    }

    verifyRepoVersion(root, { tag, expectedContentSha256: entry.sha256 });

    for (const target of CROSS_TARGETS) {
        runCommand(tz, ['check', tzlibPath, '--target', target, '--deny-warnings'], { cwd: root });
    }
    runConsumerSmoke(tz, tzlibPath, assetName, info.version, entry.sha256);

    writeFileSync(join(resolvedOut, `${assetName}.sha256`), `${archiveSha256}  ${assetName}\n`, 'utf8');
    writeFileSync(join(resolvedOut, `akari-${info.version}.json`), `${JSON.stringify(entry, null, 2)}\n`, 'utf8');
    writeFileSync(
        join(resolvedOut, 'RELEASE_NOTES.md'),
        renderReleaseNotes({
            version: info.version,
            tag: info.tag,
            assetName,
            releaseUrl,
            contentSha256: entry.sha256,
            archiveSha256,
        }),
        'utf8',
    );

    return {
        name: info.name,
        version: info.version,
        tag: info.tag,
        assetName,
        releaseUrl,
        contentSha256: entry.sha256,
        archiveSha256,
    };
}

function parseCliArgs(argv) {
    const mode = argv[0];
    if (mode !== 'check' && mode !== 'package') {
        throw new Error(
            'usage: node _scripts/verify-release.mjs check [--tag TAG] | package --repo OWNER/REPO --out-dir DIR [--tag TAG]',
        );
    }
    const opts = { mode, tag: '', repo: 'tatsuya-midorikawa/akari', outDir: '' };
    for (let i = 1; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '--tag' && i + 1 < argv.length) opts.tag = argv[++i];
        else if (arg === '--repo' && i + 1 < argv.length) opts.repo = argv[++i];
        else if (arg === '--out-dir' && i + 1 < argv.length) opts.outDir = argv[++i];
        else throw new Error(`unknown or incomplete option '${arg}'`);
    }
    return opts;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    try {
        const opts = parseCliArgs(process.argv.slice(2));
        const result = opts.mode === 'check'
            ? verifyRepoVersion(defaultRoot, { tag: opts.tag })
            : packageRelease(defaultRoot, { repo: opts.repo, outDir: opts.outDir, tag: opts.tag });
        process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 1;
    }
}
