---
description: "Use when editing .github/workflows/ci.yml, _scripts/run-e2e.sh, _scripts/run-e2e.ps1, _scripts/check-api-style.sh, _scripts/check-pr-ready.mjs, or debugging CI failures in akari."
applyTo: [".github/**", "_scripts/**"]
---
# CI and multi-platform E2E verification

- Treat a red CI job (`ci.yml`) as blocking. Compare with earlier runs on `main` (`gh run list --branch main --workflow ci.yml --limit 3`) to separate pre-existing failures from new regressions.
- Pinned toolchain in `ci.yml`:
  - `ci.yml` downloads a pinned `tmidorikawa.tsuzuri` VSIX for `darwin-arm64` (`macos-15`), verifies its exact SHA-256 with `shasum -a 256 -c`, and adds `extension/toolchain/bin` to `GITHUB_PATH`. When bumping the compiler version in `ci.yml`, always update the pinned SHA-256 in the same commit and verify that all 7 stages of `sh _scripts/run-e2e.sh` pass with that bundle.
- Multi-platform gate (`_scripts/run-e2e.sh` and `_scripts/run-e2e.ps1`):
  - Stage 1 runs `sh _scripts/check-api-style.sh` (`tsuzuri fmt --check` across all `.tz` files plus D-59 / D-70 API naming, subject-last order, `UPPER_SNAKE_CASE` constants, `elif`, and top-level directory checks).
  - Stages 2–6 run `tsuzuri check --deny-warnings`, unit tests at `-O0` and `-O3`, `_examples/counter_ime` tests, the live GPU/IME smoke binary (`--e2e-smoke`), and `node _scripts/slot.mjs -- node _scripts/test-effect.mjs`.
  - Stage 7 cross-checks `Akari.tz` and `_examples/counter_ime` and emits LLVM IR for `x86_64-pc-windows-msvc` and `x86_64-unknown-linux-gnu` so macOS changes never break Windows or Linux type-checking and lowering.
- Local PR gate and shared machine slots:
  - Run `node _scripts/check-pr-ready.mjs` (`repo-kb` build/verify with 0 warnings, Markdown link checks, `check-api-style.sh`, and skill unit tests) alongside `sh _scripts/run-e2e.sh` before opening a pull request.
  - Wrap heavy parallel builds or tests in `node _scripts/slot.mjs --` when sharing a machine across multiple worktrees.
- Decouple PR review rounds from CI runs:
  - Push initial PR and review-fix commits with `[skip ci]` while resolving `copilot-pull-request-reviewer` feedback (settle within three rounds), then push one trigger commit without `[skip ci]` to run `ci.yml` once.
  - Keep `[skip ci]` out of the pull request title, pull request description, and final branch commits before merging: a `[skip ci]` in the head commit message on `main` suppresses post-merge `push` workflows. Check `gh run list --commit <sha>` after merging.
- Read CI logs directly with `gh run list --branch <branch>` and `gh run view <run-id> --log-failed` rather than asking the user to paste logs.
