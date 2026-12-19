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

if [ "$(uname -s)" = "Linux" ] && [ -z "${TSUZURI_CLANG:-}" ]; then
    if command -v clang-21 >/dev/null 2>&1; then
        TSUZURI_CLANG="$(command -v clang-21)"
    elif command -v clang >/dev/null 2>&1; then
        TSUZURI_CLANG="$(command -v clang)"
    fi
    if [ -n "${TSUZURI_CLANG:-}" ]; then export TSUZURI_CLANG; fi
fi

if [ "$(uname -s)" = "Linux" ] && [ -z "${WAYLAND_DISPLAY:-}" ] && [ -z "${DISPLAY:-}" ]; then
    if ! command -v xvfb-run >/dev/null 2>&1; then
        echo "error: headless Linux E2E requires xvfb-run or a display" >&2
        exit 1
    fi
    xvfb-run -a sh "$0" "$@"
    exit $?
fi

if [ "$(uname -s)" = "Linux" ]; then
    if [ -n "${WAYLAND_DISPLAY:-}" ]; then
        export SDL_VIDEODRIVER=wayland
    elif [ -n "${DISPLAY:-}" ]; then
        export SDL_VIDEODRIVER=x11
    fi
fi

echo "[1/7] Formatting & API style check (all .tz files)"
sh "$ROOT_DIR/_scripts/check-api-style.sh"

echo "[2/7] Static analysis & capability check (--deny-warnings)"
"$TSUZURI_BIN" check "$ROOT_DIR/Akari.tz" --deny-warnings
"$TSUZURI_BIN" check "$ROOT_DIR/_examples/counter_ime" --deny-warnings

echo "[3/7] Unit & integration tests (-O0)"
"$TSUZURI_BIN" test "$ROOT_DIR" -O0

echo "[4/7] Unit & integration tests (-O3)"
"$TSUZURI_BIN" test "$ROOT_DIR" -O3

echo "[5/7] Consumer package tests (_examples/counter_ime -O3)"
"$TSUZURI_BIN" test "$ROOT_DIR/_examples/counter_ime" -O3

echo "[6/7] End-to-end executable smoke run (_examples/counter_ime --e2e-smoke)"
mkdir -p "$ROOT_DIR/target"
"$TSUZURI_BIN" build "$ROOT_DIR/_examples/counter_ime" -O3 -o "$ROOT_DIR/target/counter_ime_e2e"
if [ "$(uname -s)" = "Linux" ] && [ -n "${WAYLAND_DISPLAY:-}" ]; then
    SDL_VIDEODRIVER=wayland "$ROOT_DIR/target/counter_ime_e2e" --e2e-smoke
elif [ "$(uname -s)" = "Linux" ] && [ -n "${DISPLAY:-}" ]; then
    SDL_VIDEODRIVER=x11 "$ROOT_DIR/target/counter_ime_e2e" --e2e-smoke
else
    "$ROOT_DIR/target/counter_ime_e2e" --e2e-smoke
fi
if [ "$(uname -s)" = "Linux" ] && [ -n "${WAYLAND_DISPLAY:-}" ] && [ -n "${DISPLAY:-}" ]; then
    SDL_VIDEODRIVER=x11 "$ROOT_DIR/target/counter_ime_e2e" --e2e-smoke
fi
rm -f "$ROOT_DIR/target/counter_ime_e2e"
node "$ROOT_DIR/_scripts/slot.mjs" -- node "$ROOT_DIR/_scripts/test-effect.mjs"

echo "[7/7] Cross-target static checks and LLVM emission (Windows/Linux)"
for target in x86_64-pc-windows-msvc x86_64-unknown-linux-gnu; do
    case "$target" in
        *windows*) os=windows ;;
        *linux*) os=linux ;;
    esac
    "$TSUZURI_BIN" check "$ROOT_DIR/Akari.tz" --target "$target" --deny-warnings
    "$TSUZURI_BIN" check "$ROOT_DIR/_examples/counter_ime" --target "$target" --deny-warnings
    "$TSUZURI_BIN" build "$ROOT_DIR/_examples/counter_ime" --target "$target" --emit llvm -O0 --no-kg -o "$ROOT_DIR/target/counter_ime_$os.ll"
    test -s "$ROOT_DIR/target/counter_ime_$os.ll"
done

echo "All checks and E2E regression tests passed."
