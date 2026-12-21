#!/bin/sh
set -eu

ROOT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
if command -v tsuzuri >/dev/null 2>&1; then
    TSUZURI_BIN="$(command -v tsuzuri)"
elif [ -x "/Users/tmidorikawa/Documents/git/Tsuzuri/target/release/tsuzuri" ]; then
    TSUZURI_BIN="/Users/tmidorikawa/Documents/git/Tsuzuri/target/release/tsuzuri"
elif [ -x "/Users/tmidorikawa/Documents/git/Tsuzuri/target/debug/tsuzuri" ]; then
    TSUZURI_BIN="/Users/tmidorikawa/Documents/git/Tsuzuri/target/debug/tsuzuri"
else
    echo "error: tsuzuri compiler binary not found" >&2
    exit 1
fi

TZ_FILES="$(find "$ROOT_DIR" -name '*.tz' -not -path '*/target/*' -not -path '*/.tsuzuri/*' | sort)"
if [ -z "$TZ_FILES" ]; then
    echo "error: no .tz files found" >&2
    exit 1
fi

FAIL=0

# 1. Every .tz file must pass `tsuzuri fmt --check`.
for f in $TZ_FILES; do
    if ! "$TSUZURI_BIN" fmt --check "$f"; then
        FAIL=1
    fi
done

# 2. Enforce Tsuzuri D-70 / akari AGENTS.md style and API naming invariants.
if ! python3 - "$ROOT_DIR" <<'PY'
import os
import re
import sys

root = sys.argv[1]
tz_files = []
for dirpath, dirnames, filenames in os.walk(root):
    dirnames[:] = sorted(d for d in dirnames if d not in ("target", ".tsuzuri", ".git"))
    for name in sorted(filenames):
        if name.endswith(".tz"):
            tz_files.append(os.path.join(dirpath, name))

errors = []

# Enforce top-level directory naming: library dirs are PascalCase, non-library dirs start with '_'.
ALLOWED_SPECIAL_DIRS = {"target"}
for entry in sorted(os.listdir(root)):
    full = os.path.join(root, entry)
    if not os.path.isdir(full) or entry.startswith(".") or entry in ALLOWED_SPECIAL_DIRS:
        continue
    if not entry.startswith("_") and not re.match(r"^[A-Z][A-Za-z0-9]*$", entry):
        errors.append(
            f"{entry}/: non-library top-level directory must start with '_' (or PascalCase for library modules)"
        )

const_re = re.compile(r"^(?:private\s+)?const\s+([A-Za-z_][A-Za-z0-9_]*)\s*:")
pub_def_re = re.compile(r"^(?:pure\s+)?def\s+(?:rec\s+)?([a-zA-Z_][a-zA-Z0-9_]*)\s*::")
pub_type_re = re.compile(r"^(?:record|union)\s+([A-Z][A-Za-z0-9_]*)")
multiline_sig_re = re.compile(r"^(?:private\s+)?(?:pure\s+)?def\s+(?:rec\s+)?[a-zA-Z0-9_]+\s+::$")
camel_split_re = re.compile(r"[A-Z][a-z0-9]*")

# Tokens from a module name that must not be repeated verbatim in its own public API names.
STOP_TOKENS = {"akari", "app", "system", "state"}

# Known verbose/descriptive API prefixes/suffixes prohibited on public `def` names (D-70).
BAD_PUB_FN_PATTERNS = [
    (re.compile(r"^make_"), "avoid verbose 'make_' constructor prefix"),
    (re.compile(r"^default_"), "avoid verbose 'default_' prefix (prefer 'base' or 'empty')"),
    (re.compile(r"^fallback_"), "avoid verbose 'fallback_' prefix"),
    (re.compile(r"^extract_"), "avoid verbose 'extract_' prefix"),
    (re.compile(r"^calculate_"), "avoid verbose 'calculate_' prefix"),
    (re.compile(r"_of$"), "avoid verbose '_of' suffix (D-70)"),
    (re.compile(r"_at$"), "avoid verbose '_at' suffix unless disambiguating coordinate lookup like 'index_at'"),
    (re.compile(r"^(?:test_|sample_)"), "test helper must be 'private'"),
]
ALLOWED_AT = {"index_at"}

# D-59 subject-last check per library module: if a public multi-parameter `def` takes any of these
# subject types, the last parameter must have one of them (unless listed in SUBJECT_EXEMPT).
SUBJECT_TYPES = {
    "Akari": ("Program",),
    "Geom": ("Bounds",),
    "Style": ("Style",),
    "Node": ("Node",),
    "Flex": ("Node", "ref string"),
    "Primitive": ("Flex.Layout",),
    "ImeState": ("ImeState", "ref string"),
    "SessionDriver": ("Program",),
    "Sim": ("Session",),
    "TextSystem": ("ref string",),
    "MetalRenderer": ("Renderer",),
    "D3D11Renderer": ("Renderer", "SwapTarget"),
    "WindowApp": ("Program",),
}
SUBJECT_EXEMPT = {
    ("WindowApp", "smoke"),  # E2E harness takes trailing verification callback last
}

def split_top_arrows(sig):
    parts = []
    cur = []
    depth_angle = 0
    depth_paren = 0
    i = 0
    while i < len(sig):
        ch = sig[i]
        if ch == "<":
            depth_angle += 1
        elif ch == ">":
            depth_angle = max(0, depth_angle - 1)
        elif ch == "(":
            depth_paren += 1
        elif ch == ")":
            depth_paren = max(0, depth_paren - 1)
        elif ch == "-" and i + 1 < len(sig) and sig[i + 1] == ">" and depth_angle == 0 and depth_paren == 0:
            parts.append("".join(cur).strip())
            cur = []
            i += 2
            continue
        cur.append(ch)
        i += 1
    if cur:
        parts.append("".join(cur).strip())
    return parts

def matches_subject(param, subjects):
    p = re.sub(r"^(?:own|mut)\s+", "", param.strip())
    for subj in subjects:
        if subj == "ref string":
            if p == "ref string":
                return True
        else:
            p_noref = re.sub(r"^ref\s+(?:mut\s+)?", "", p)
            if p_noref == subj or p_noref.startswith(subj + "<"):
                return True
    return False

for path in tz_files:
    rel = os.path.relpath(path, root)
    mod_name = os.path.splitext(os.path.basename(path))[0]
    mod_tokens = [
        t.lower()
        for t in camel_split_re.findall(mod_name)
        if len(t) >= 3 and t.lower() not in STOP_TOKENS
    ]
    # Stem forms (e.g. MetalRenderer -> render)
    mod_stems = set(mod_tokens)
    for tok in list(mod_tokens):
        if tok.endswith("er") and len(tok) >= 6:
            mod_stems.add(tok[:-2])

    with open(path, encoding="utf-8") as f:
        lines = f.readlines()

    for idx, line in enumerate(lines, 1):
        raw = line.rstrip("\r\n")
        if "\t" in raw:
            errors.append(f"{rel}:{idx}: hard tab found; use 4 spaces")

        m_const = const_re.match(raw)
        if m_const:
            cname = m_const.group(1)
            if not re.match(r"^[A-Z][A-Z0-9_]*$", cname):
                errors.append(f"{rel}:{idx}: const '{cname}' must be UPPER_SNAKE_CASE (D-70)")

        if multiline_sig_re.match(raw):
            errors.append(f"{rel}:{idx}: keep 'def name :: Type = \\args ->' on a single header line")

        if idx < len(lines) and raw.strip() == "else" and lines[idx].lstrip().startswith("if "):
            errors.append(f"{rel}:{idx}: use 'elif' instead of nested 'else' + 'if'")

        # Public API checks apply to library modules (outside _-prefixed non-library folders).
        if rel.startswith("_"):
            continue

        m_def = pub_def_re.match(raw)
        if m_def:
            fn = m_def.group(1)
            fn_parts = [p for p in fn.split("_") if p]
            for stem in mod_stems:
                if stem in fn_parts:
                    errors.append(
                        f"{rel}:{idx}: public '{mod_name}.{fn}' repeats module concept '{stem}' (D-70)"
                    )
            for pat, reason in BAD_PUB_FN_PATTERNS:
                if pat.search(fn) and not (pat.pattern == r"_at$" and fn in ALLOWED_AT):
                    errors.append(f"{rel}:{idx}: public '{mod_name}.{fn}': {reason}")
            if mod_name in SUBJECT_TYPES and (mod_name, fn) not in SUBJECT_EXEMPT and "::" in raw and "=" in raw:
                sig_part = raw.split("::", 1)[1].split("=", 1)[0].strip()
                if "=>" in sig_part:
                    sig_part = sig_part.split("=>", 1)[1].strip()
                arrow_parts = split_top_arrows(sig_part)
                if len(arrow_parts) >= 3:
                    params = arrow_parts[:-1]
                    subjects = SUBJECT_TYPES[mod_name]
                    if any(matches_subject(p, subjects) for p in params) and not matches_subject(params[-1], subjects):
                        errors.append(
                            f"{rel}:{idx}: public '{mod_name}.{fn}' violates subject-last order (D-59); last param is '{params[-1]}'"
                        )

        m_type = pub_type_re.match(raw)
        if m_type:
            tname = m_type.group(1)
            if tname.startswith("Test"):
                errors.append(f"{rel}:{idx}: test type '{tname}' must be 'private'")
            if tname != mod_name and tname.startswith(mod_name):
                errors.append(
                    f"{rel}:{idx}: public type '{mod_name}.{tname}' repeats module name '{mod_name}' (D-70)"
                )

if errors:
    for err in errors:
        print(f"style error: {err}", file=sys.stderr)
    sys.exit(1)

print(f"API and style checks passed ({len(tz_files)} files).")
PY
then
    FAIL=1
fi

exit "$FAIL"
