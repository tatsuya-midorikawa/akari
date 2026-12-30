# akari: instructions for code changes and pull request reviews

`akari` is a functional desktop UI framework written in Tsuzuri across macOS (AppKit / Metal / CoreText /
`NSTextInputClient`), Windows (Win32 / Direct3D 11 / DirectWrite / IMM32), Linux (Wayland & X11 / Vulkan /
HarfBuzz & FreeType / `text-input-v3`), and a deterministic headless simulator (`Sim/`). [AGENTS.md](../AGENTS.md)
holds the public API and coding style contracts, `.github/instructions/no-ai-slop.instructions.md` defines code
quality rules, and `.github/instructions/ci.instructions.md` holds CI and verification workflow rules. Read those
instead of guessing; this file states the invariants and what decides a review.

## Invariants of every change

1. **API Naming (Tsuzuri D-70)**
   - Use concise, non-descriptive C-stdlib-style names for public functions (`base`, `clear`, `pad`, `fg`, `bg`, `quad`, `mark`, `unmark`, `insert`, `boot`, `click`, `scene`, `center`, `measure`, `advance`, `raster`, `encode`, `offscreen`, `run`, `run_fx`).
   - Never repeat the module name or target type in `Module.fn` or `Module.Type` (e.g. `Style.base` not `Style.default_style`, `SessionDriver.create` not `SessionDriver.make_driver`, `Sim.Session` not `Sim.SimSession`, `MetalRenderer.offscreen` not `MetalRenderer.render_offscreen_bgra`, `WindowApp.smoke` not `WindowApp.run_window_ime_e2e`, `ImeState.mark` not `ImeState.set_marked_text`, `Cocoa.point` not `Cocoa.ns_point`).
   - Avoid descriptive prefixes/suffixes (`make_*`, `*_of`, `*_at`, `default_*`, `fallback_*`, `extract_*`, `sync_external_*`).
2. **Argument Order (Tsuzuri D-59)**
   - Always place the subject (`Color`, `Geom.Bounds`, `Style`, `Node`, `Flex.Layout`, `ImeState`, `Program`, `Sim.Session`, `MetalRenderer.Renderer`, `D3D11Renderer.Renderer`, `text: ref string`) as the LAST parameter so `|>` pipelines and `>>` composition work uniformly.
   - Only 4 exemptions exist: FFI resource handles (`extern class` / `extern protocol` / `extern view`), numeric formulas, compiler protocols, and test/smoke harnesses with trailing callbacks.
3. **Constants, Constructors, and Visibility**
   - Declare all `const` items in `UPPER_SNAKE_CASE` (`NOT_FOUND`, `BGRA8`, `ATLAS_DIM`). `const def` functions stay `snake_case`.
   - Declare pure zero-argument value constructors without `unit ->` (`pure def empty :: T = ...`, called as `M.empty()`). Effectful factories take `unit ->` (`MetalRenderer.create ()`).
   - Mark internal helpers, types, constants, C FFI `extern` declarations, and test helper declarations `private`. (Keep `extern class export` `= on_*` callbacks non-private due to compiler `W1002`.)
4. **Linux Kernel Coding Style Adapted for Tsuzuri (D-70 & D-71)**
   - Use 4-space indentation (no tabs), single-line `def name :: Type = \args ->` headers with indented blocks, `elif` instead of nested `else` + `if`, aligned `match`/`|`, 1 statement per line, and shallow control nesting (`<= 3` levels; extract `private` helpers rather than nesting deeper).
   - Keep functions single-responsibility (~48 lines, 5–10 locals), write `///` WHAT/WHY doc comments on public declarations, avoid body HOW comments, wrapper `type` aliases, and unjustified `@inline`.
   - Omit numeric literal suffixes when the expected type is fixed; otherwise use canonical lowercase short suffixes (`1.0f`, `0ul`, `0us`, `0uy`, `0s`).
5. **Directory Naming, Japanese Writing & Required Verification**
   - Prefix non-library top-level directories with `_` (`_examples/`, `_scripts/`, `_features/`, `_performances/`, `_bench/`). Keep library module directories in `PascalCase` (`Core/`, `Layout/`, `Scene/`, `Runtime/`, `Sim/`, `MacOS/`, `Windows/`, `Linux/`).
   - Follow [instructions/natural-japanese.instructions.md](instructions/natural-japanese.instructions.md) for all Japanese text, tickets, and comments.
   - Run `sh _scripts/check-api-style.sh` and `sh _scripts/run-e2e.sh` (or `pwsh -File _scripts/run-e2e.ps1` on Windows) before finishing any change.

## What a review reports

Report every finding of these kinds in the first review, each with the concrete input, event sequence, or target OS
that fails and what goes wrong, one comment per root cause:

1. Logic errors, layout/hit-test/animation bugs, or behaviour that contradicts [AGENTS.md](../AGENTS.md) or the
   ticket of the pull request.
2. Native FFI, GPU, and resource safety: use after release, dangling pointers or Objective-C/COM/Vulkan handle leaks,
   missing cleanup on error paths, main-thread/worker synchronization races, or `pure def` / ownership violations.
3. Boundary conditions: UTF-16 surrogate pairs, grapheme cluster and IME marked-range slicing, integer/float
   overflow, zero-sized viewports, empty input, DPI scaling, or Windows/POSIX path and line-ending differences.
4. Cross-platform divergence across `MacOS/`, `Windows/`, `Linux/`, and `Sim/`, or broken cross-target checks
   (`--target x86_64-pc-windows-msvc` / `--target x86_64-unknown-linux-gnu` / `--target aarch64-apple-darwin`).
5. Violations of the API naming (D-70), subject-last argument order (D-59), `private` visibility, or Tsuzuri coding
   style rules above.
6. Tests: changed behaviour without a unit test (`-O0` and `-O3`) or E2E smoke coverage, or flaky timing-dependent
   assertions.

When unsure whether something is a real defect of one of these kinds, report it and state what you could not verify.

## What a review does not report

Only these, and only when no defect of the kinds above is shown:

- Defensive code or extra abstractions for an unreachable path whose invariant a type, constant, or earlier check
  already establishes. If you believe the invariant fails, show the input that breaks it.
- Rewrites, renames, or refactoring of unchanged modules outside the pull request's scope, or formatting accepted by
  `tsuzuri fmt --check` and `sh _scripts/check-api-style.sh`.
- Speculative features, configuration knobs, or caching layers outside the ticket's scope.
- A ticket marked `done` or moved to `_completed/` before CI runs (CI runs once after review comments settle).
- Batching independent tickets into a batch-train pull request when each ticket has its own self-contained commit.
- A point already answered in a resolved thread, unless there is new evidence.
