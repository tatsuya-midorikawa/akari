# Copilot Instructions for akari

When modifying or reviewing code, documentation, or tickets in `akari`, follow [AGENTS.md](../AGENTS.md) and these mandatory rules:

1. **API Naming (Tsuzuri D-70)**
   - Use concise, non-descriptive C-stdlib-style names for public functions (`base`, `clear`, `pad`, `fg`, `bg`, `quad`, `mark`, `unmark`, `insert`, `boot`, `click`, `scene`, `center`, `measure`, `advance`, `raster`, `encode`, `offscreen`, `run`, `run_fx`).
   - Never repeat the module name or target type in `Module.fn` or `Module.Type` (e.g. `Style.base` not `Style.default_style`, `SessionDriver.create` not `SessionDriver.make_driver`, `Sim.Session` not `Sim.SimSession`, `MetalRenderer.offscreen` not `MetalRenderer.render_offscreen_bgra`, `WindowApp.smoke` not `WindowApp.run_window_ime_e2e`, `ImeState.mark` not `ImeState.set_marked_text`, `Cocoa.point` not `Cocoa.ns_point`).
   - Avoid descriptive prefixes/suffixes (`make_*`, `*_of`, `*_at`, `default_*`, `fallback_*`, `extract_*`, `sync_external_*`).
2. **Argument Order (Tsuzuri D-59)**
   - Always place the subject (`Color`, `Geom.Bounds`, `Style`, `Node`, `Flex.Layout`, `ImeState`, `Program`, `Sim.Session`, `MetalRenderer.Renderer`, `text: ref string`) as the LAST parameter so `|>` pipelines and `>>` composition work uniformly.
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
   - Prefix non-library top-level directories with `_` (`_examples/`, `_scripts/`, `_features/`, `_performances/`, `_bench/`). Keep library module directories in `PascalCase` (`Core/`, `Layout/`, `Scene/`, `Runtime/`, `Sim/`, `MacOS/`).
   - Follow [.claude/instructions/natural-japanese.instructions.md](../.claude/instructions/natural-japanese.instructions.md) for all Japanese text and comments.
   - Run `sh _scripts/check-api-style.sh` and `sh _scripts/run-e2e.sh` before finishing any change.
