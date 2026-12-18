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
export TSUZURI_BIN

echo "[1/6] Formatting & API style check (all .tz files)"
sh "$ROOT_DIR/_scripts/check-api-style.sh"

echo "[2/6] Static analysis & capability check (--deny-warnings)"
"$TSUZURI_BIN" check "$ROOT_DIR/Akari.tz" --deny-warnings
"$TSUZURI_BIN" check "$ROOT_DIR/_examples/counter_ime" --deny-warnings

echo "[3/6] Unit & integration tests (-O0)"
"$TSUZURI_BIN" test "$ROOT_DIR" -O0

echo "[4/6] Unit & integration tests (-O3)"
"$TSUZURI_BIN" test "$ROOT_DIR" -O3

echo "[5/6] Consumer package tests (_examples/counter_ime -O3)"
"$TSUZURI_BIN" test "$ROOT_DIR/_examples/counter_ime" -O3

echo "[6/6] End-to-end executable smoke run (_examples/counter_ime --e2e-smoke)"
mkdir -p "$ROOT_DIR/target"
"$TSUZURI_BIN" build "$ROOT_DIR/_examples/counter_ime" -O3 -o "$ROOT_DIR/target/counter_ime_e2e"
"$ROOT_DIR/target/counter_ime_e2e" --e2e-smoke
rm -f "$ROOT_DIR/target/counter_ime_e2e"
node "$ROOT_DIR/_scripts/slot.mjs" -- node "$ROOT_DIR/_scripts/test-effect.mjs"

echo "All checks and E2E regression tests passed."
