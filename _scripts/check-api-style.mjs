// Cross-platform API and coding style checker for akari (D-59 / D-70).
// Runs `tsuzuri fmt --check` on all `.tz` files and validates naming, subject-last
// parameter order, constant casing, function headers, `elif`, and directory rules.

import { spawnSync } from 'node:child_process';
import { accessSync, constants, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, delimiter, extname, join, relative, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const defaultRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const SKIP_DIRS = new Set(['target', '.tsuzuri', '.git']);
const ALLOWED_SPECIAL_DIRS = new Set(['target']);

const TOP_LEVEL_DIR_RE = /^[A-Z][A-Za-z0-9]*$/;
const CONST_RE = /^(?:private\s+)?const\s+([A-Za-z_][A-Za-z0-9_]*)\s*:/;
const UPPER_SNAKE_RE = /^[A-Z][A-Z0-9_]*$/;
const PUB_DEF_RE = /^(?:pure\s+)?def\s+(?:rec\s+)?([a-zA-Z_][a-zA-Z0-9_]*)\s*::/;
const PUB_TYPE_RE = /^(?:record|union)\s+([A-Z][A-Za-z0-9_]*)/;
const MULTILINE_SIG_RE = /^(?:private\s+)?(?:pure\s+)?def\s+(?:rec\s+)?[a-zA-Z0-9_]+\s+::$/;
const CAMEL_SPLIT_RE = /[A-Z][a-z0-9]*/g;
const OWN_MUT_PREFIX_RE = /^(?:own|mut)\s+/;
const REF_PREFIX_RE = /^ref\s+(?:mut\s+)?/;
const LINE_SPLIT_RE = /\r?\n/;
const IF_START_RE = /^\s*if /;

// Tokens from a module name that must not be repeated verbatim in its own public API names.
const STOP_TOKENS = new Set(['akari', 'app', 'system', 'state']);

// Known verbose/descriptive API prefixes/suffixes prohibited on public `def` names (D-70).
const BAD_PUB_FN_PATTERNS = [
    [/^make_/, "avoid verbose 'make_' constructor prefix", false],
    [/^default_/, "avoid verbose 'default_' prefix (prefer 'base' or 'empty')", false],
    [/^fallback_/, "avoid verbose 'fallback_' prefix", false],
    [/^extract_/, "avoid verbose 'extract_' prefix", false],
    [/^calculate_/, "avoid verbose 'calculate_' prefix", false],
    [/_of$/, "avoid verbose '_of' suffix (D-70)", false],
    [/_at$/, "avoid verbose '_at' suffix unless disambiguating coordinate lookup like 'index_at'", true],
    [/^(?:test_|sample_)/, "test helper must be 'private'", false],
];
const ALLOWED_AT = new Set(['index_at']);

// D-59 subject-last check per library module: if a public multi-parameter `def` takes any of these
// subject types, the last parameter must have one of them (unless listed in SUBJECT_EXEMPT).
const SUBJECT_TYPES = {
    Akari: ['Program', 'WindowOptions'],
    Geom: ['Bounds'],
    Style: ['Style'],
    Node: ['Node'],
    Flex: ['Node', 'ref string'],
    Primitive: ['Flex.Layout'],
    ImeState: ['ImeState', 'ref string'],
    SessionDriver: ['Program'],
    Sim: ['Session'],
    TextSystem: ['ref string'],
    MetalRenderer: ['Renderer'],
    D3D11Renderer: ['Renderer', 'SwapTarget'],
    VulkanRenderer: ['Renderer'],
    Ime: ['ImeState'],
    WindowApp: ['Program'],
};
const SUBJECT_EXEMPT = new Set([
    'WindowApp.smoke', // E2E harness takes trailing verification callback last
]);

function isExecutableFile(candidate) {
    let info;
    try {
        info = statSync(candidate);
    } catch (error) {
        if (error && (error.code === 'ENOENT' || error.code === 'ENOTDIR')) return false;
        throw error;
    }
    if (!info.isFile()) return false;
    if (process.platform === 'win32') return true;
    try {
        accessSync(candidate, constants.X_OK);
        return true;
    } catch (error) {
        if (error && error.code === 'EACCES') return false;
        throw error;
    }
}

function candidateNames() {
    return process.platform === 'win32' ? ['tsuzuri.exe', 'tsuzuri'] : ['tsuzuri'];
}

function probeDirForCompiler(dir) {
    for (const name of candidateNames()) {
        const candidate = join(dir, name);
        if (isExecutableFile(candidate)) return candidate;
    }
    return null;
}

function resolveEnvCompiler() {
    const envBin = process.env.TSUZURI_BIN;
    if (!envBin) return null;
    let info;
    try {
        info = statSync(envBin);
    } catch (error) {
        if (error && (error.code === 'ENOENT' || error.code === 'ENOTDIR')) return null;
        throw error;
    }
    if (info.isDirectory()) return probeDirForCompiler(envBin);
    return isExecutableFile(envBin) ? envBin : null;
}

function resolvePathCompiler() {
    const pathEnv = process.env.PATH ?? '';
    for (const entry of pathEnv.split(delimiter)) {
        if (!entry) continue;
        const found = probeDirForCompiler(entry);
        if (found) return found;
    }
    return null;
}

export function resolveCompiler(root = defaultRoot) {
    const fromEnv = resolveEnvCompiler();
    if (fromEnv) return fromEnv;

    const fromPath = resolvePathCompiler();
    if (fromPath) return fromPath;

    const localToolchain = probeDirForCompiler(resolve(root, 'target', 'toolchain', 'bin'));
    if (localToolchain) return localToolchain;

    for (const fallback of [
        '/Users/tmidorikawa/Documents/git/Tsuzuri/target/release/tsuzuri',
        '/Users/tmidorikawa/Documents/git/Tsuzuri/target/debug/tsuzuri',
    ]) {
        if (isExecutableFile(fallback)) return fallback;
    }
    return null;
}

function walkTzFiles(dir, out = []) {
    const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
        a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
    );
    for (const entry of entries) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) {
            if (!SKIP_DIRS.has(entry.name)) walkTzFiles(full, out);
        } else if (entry.isFile() && entry.name.endsWith('.tz')) {
            out.push(full);
        }
    }
    return out;
}

export function splitTopArrows(sig) {
    const parts = [];
    let start = 0;
    let depthAngle = 0;
    let depthParen = 0;
    for (let i = 0; i < sig.length; i++) {
        const ch = sig[i];
        if (ch === '<') {
            depthAngle += 1;
        } else if (ch === '>') {
            depthAngle = Math.max(0, depthAngle - 1);
        } else if (ch === '(') {
            depthParen += 1;
        } else if (ch === ')') {
            depthParen = Math.max(0, depthParen - 1);
        } else if (ch === '-' && sig[i + 1] === '>' && depthAngle === 0 && depthParen === 0) {
            parts.push(sig.slice(start, i).trim());
            i += 1;
            start = i + 1;
        }
    }
    if (start < sig.length) parts.push(sig.slice(start).trim());
    return parts;
}

function matchesSubject(param, subjects) {
    const cleaned = param.trim().replace(OWN_MUT_PREFIX_RE, '');
    for (const subj of subjects) {
        if (subj === 'ref string') {
            if (cleaned === 'ref string') return true;
        } else {
            const noRef = cleaned.replace(REF_PREFIX_RE, '');
            if (noRef === subj || noRef.startsWith(`${subj}<`)) return true;
        }
    }
    return false;
}

function moduleStems(modName) {
    const tokens = [];
    for (const match of modName.matchAll(CAMEL_SPLIT_RE)) {
        const lower = match[0].toLowerCase();
        if (lower.length >= 3 && !STOP_TOKENS.has(lower)) tokens.push(lower);
    }
    const stems = new Set(tokens);
    for (const tok of tokens) {
        if (tok.endsWith('er') && tok.length >= 6) stems.add(tok.slice(0, -2));
    }
    return stems;
}

function checkPublicDef(rel, lineNo, raw, modName, stems, errors) {
    const match = PUB_DEF_RE.exec(raw);
    if (!match) return;
    const fn = match[1];
    const fnParts = fn.split('_').filter(Boolean);
    for (const stem of stems) {
        if (fnParts.includes(stem)) {
            errors.push(`${rel}:${lineNo}: public '${modName}.${fn}' repeats module concept '${stem}' (D-70)`);
        }
    }
    for (const [pattern, reason, allowIndexAt] of BAD_PUB_FN_PATTERNS) {
        if (pattern.test(fn) && !(allowIndexAt && ALLOWED_AT.has(fn))) {
            errors.push(`${rel}:${lineNo}: public '${modName}.${fn}': ${reason}`);
        }
    }
    const subjects = SUBJECT_TYPES[modName];
    if (!subjects || SUBJECT_EXEMPT.has(`${modName}.${fn}`)) return;
    const colonIdx = raw.indexOf('::');
    const eqIdx = raw.indexOf('=');
    if (colonIdx === -1 || eqIdx === -1 || eqIdx < colonIdx) return;
    let sigPart = raw.slice(colonIdx + 2, eqIdx).trim();
    const constraintIdx = sigPart.indexOf('=>');
    if (constraintIdx !== -1) sigPart = sigPart.slice(constraintIdx + 2).trim();
    const arrowParts = splitTopArrows(sigPart);
    if (arrowParts.length < 3) return;
    const params = arrowParts.slice(0, -1);
    if (params.some(p => matchesSubject(p, subjects)) && !matchesSubject(params.at(-1), subjects)) {
        errors.push(
            `${rel}:${lineNo}: public '${modName}.${fn}' violates subject-last order (D-59); last param is '${params.at(-1)}'`,
        );
    }
}

function checkPublicType(rel, lineNo, raw, modName, errors) {
    const match = PUB_TYPE_RE.exec(raw);
    if (!match) return;
    const tname = match[1];
    if (tname.startsWith('Test')) {
        errors.push(`${rel}:${lineNo}: test type '${tname}' must be 'private'`);
    }
    if (tname !== modName && tname.startsWith(modName)) {
        errors.push(`${rel}:${lineNo}: public type '${modName}.${tname}' repeats module name '${modName}' (D-70)`);
    }
}

function checkFile(root, filePath, errors) {
    const rel = relative(root, filePath).replaceAll('\\', '/');
    const modName = basename(filePath, extname(filePath));
    const stems = moduleStems(modName);
    const isLibrary = !rel.startsWith('_');
    const lines = readFileSync(filePath, 'utf8').split(LINE_SPLIT_RE);

    for (let i = 0; i < lines.length; i++) {
        const lineNo = i + 1;
        const raw = lines[i];
        if (raw.includes('\t')) {
            errors.push(`${rel}:${lineNo}: hard tab found; use 4 spaces`);
        }
        const constMatch = CONST_RE.exec(raw);
        if (constMatch && !UPPER_SNAKE_RE.test(constMatch[1])) {
            errors.push(`${rel}:${lineNo}: const '${constMatch[1]}' must be UPPER_SNAKE_CASE (D-70)`);
        }
        if (MULTILINE_SIG_RE.test(raw)) {
            errors.push(`${rel}:${lineNo}: keep 'def name :: Type = \\args ->' on a single header line`);
        }
        if (i + 1 < lines.length && raw.trim() === 'else' && IF_START_RE.test(lines[i + 1])) {
            errors.push(`${rel}:${lineNo}: use 'elif' instead of nested 'else' + 'if'`);
        }
        if (!isLibrary) continue;
        checkPublicDef(rel, lineNo, raw, modName, stems, errors);
        checkPublicType(rel, lineNo, raw, modName, errors);
    }
}

function checkTopLevelDirs(root, errors) {
    const entries = readdirSync(root, { withFileTypes: true }).sort((a, b) =>
        a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
    );
    for (const entry of entries) {
        if (!entry.isDirectory() || entry.name.startsWith('.') || ALLOWED_SPECIAL_DIRS.has(entry.name)) {
            continue;
        }
        if (!entry.name.startsWith('_') && !TOP_LEVEL_DIR_RE.test(entry.name)) {
            errors.push(
                `${entry.name}/: non-library top-level directory must start with '_' (or PascalCase for library modules)`,
            );
        }
    }
}

export function checkApiStyle(root = defaultRoot) {
    const tzFiles = walkTzFiles(root);
    const errors = [];
    checkTopLevelDirs(root, errors);
    for (const filePath of tzFiles) {
        checkFile(root, filePath, errors);
    }
    return { tzFiles, errors };
}

function checkFormatting(compiler, root, tzFiles) {
    const packageDirs = [];
    const coveredPrefixes = [];
    for (const relPkg of ['.', '_examples/counter_ime']) {
        const manifest = resolve(root, relPkg, 'Tsuzuri.toml');
        let exists = false;
        try {
            exists = statSync(manifest).isFile();
        } catch (error) {
            if (!(error && (error.code === 'ENOENT' || error.code === 'ENOTDIR'))) throw error;
        }
        if (exists) {
            packageDirs.push(resolve(root, relPkg));
            if (relPkg !== '.') coveredPrefixes.push(`${relPkg}/`);
        }
    }

    let ok = true;
    const runFmt = target => {
        const result = spawnSync(compiler, ['fmt', '--check', target], { stdio: 'inherit' });
        if (result.error) throw result.error;
        if (result.status !== 0) ok = false;
    };

    if (packageDirs.length > 0) {
        for (const pkgDir of packageDirs) runFmt(pkgDir);
        const hasRootPkg = packageDirs.some(dir => dir === resolve(root));
        if (!hasRootPkg) {
            for (const filePath of tzFiles) {
                const rel = relative(root, filePath).replaceAll('\\', '/');
                if (!coveredPrefixes.some(prefix => rel.startsWith(prefix))) runFmt(filePath);
            }
        }
    } else {
        for (const filePath of tzFiles) runFmt(filePath);
    }
    return ok;
}

export function main(root = defaultRoot) {
    const compiler = resolveCompiler(root);
    if (!compiler) {
        console.error('error: tsuzuri compiler binary not found');
        return 1;
    }

    const { tzFiles, errors } = checkApiStyle(root);
    if (tzFiles.length === 0) {
        console.error('error: no .tz files found');
        return 1;
    }

    const fmtOk = checkFormatting(compiler, root, tzFiles);
    if (errors.length > 0) {
        for (const err of errors) console.error(`style error: ${err}`);
    }
    if (!fmtOk || errors.length > 0) return 1;

    console.log(`API and style checks passed (${tzFiles.length} files).`);
    return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    process.exitCode = main();
}
