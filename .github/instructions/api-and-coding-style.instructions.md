---
name: api-and-coding-style
description: akari の公開 API 設計および Tsuzuri コーディングスタイル（Linux kernel coding style 適合版 / D-59・D-70・D-71）に関する Custom Instructions
applyTo: "**/*.{tz,tc,tt}"
---

# akari API 設計・コーディングスタイル規約

`akari` の `.tz` ファイルを追加・変更するときは、[AGENTS.md](../../AGENTS.md) に記載した規約を必ず守る。

## 必須ルール

1. **簡潔・非説明的な命名とモジュール名重複の禁止（D-70）**
   - 公開関数名は C 標準ライブラリのように短く非説明的にする（`base`, `clear`, `pad`, `fg`, `bg`, `quad`, `mark`, `unmark`, `insert`, `boot`, `click`, `scene`, `center`, `measure`, `advance`, `raster`, `encode`, `offscreen`, `run`, `run_fx`）。
   - `Module.fn` でモジュール名が持つ意味や対象型名を繰り返さない（例: `Style.default_style` → `Style.base`、`SessionDriver.make_driver` → `SessionDriver.create`、`MetalRenderer.render_offscreen_bgra` → `MetalRenderer.offscreen`、`WindowApp.run_window_ime_e2e` → `WindowApp.smoke`、`Sim.SimSession` → `Sim.Session`）。
   - コンストラクタに冗長な `make_` を付けず、`_of`・`_at`・`default_*` のような説明的接辞を避ける。
2. **対象（subject）は最後の引数（D-59）**
   - 読み取り・変換・更新の対象（`Color`, `Geom.Bounds`, `Style`, `Node`, `Flex.Layout`, `ImeState`, `Program`, `Sim.Session`, `MetalRenderer.Renderer`, `D3D11Renderer.Renderer`, `text: ref string`）は最後の引数に置き、`|>` と `>>` で合成できるようにする。
   - 例外は FFI ハンドル（`extern class` / `extern protocol` / `extern view`）、数値演算、コンパイラプロトコル、テスト・スモークハーネスのみとする。
3. **定数・コンストラクタ・可視性**
   - `const` 宣言はすべて `UPPER_SNAKE_CASE` にする（`const def` は `snake_case`）。
   - 0 引数の純粋コンストラクタは `pure def empty :: T = ...` の形式にし、`Module.empty()` で呼び出す。
   - モジュール内部でしか使わない補助関数・型・定数・C FFI `extern`・テスト用ヘルパーは必ず `private` にする。
4. **Linux kernel coding style 適合スタイル・数値リテラル・暗黙借用（D-70・D-71）**
   - 4 スペースインデント（タブ禁止）、1 行ヘッダ `def name :: Type = \args ->` ＋インデントブロックを使う。
   - 制御ネストは原則 3 段以内とし、深くなる場合は `private` 補助関数へ分割する。`else` の次行に `if` を書かず `elif` を使う。
   - 数値リテラルは期待型が確定している箇所ではサフィックスを省略し、サフィックスを付ける場合は正準の **全小文字短縮サフィックス**（`1.0f`, `0il`, `0ul`, `0us`, `0uy`, `0s`, `0y`, `0.1m`, `99n` など）を利用する。完全型名サフィックス（`1.0f32`, `0i64`, `0i64u`, `0i16u`, `0i8u`, `0byte`, `0ubyte`, `0sbyte`, `0.1d64` など）は今後削除されるため利用しない。
   - 関数定義の仮引数に `ref` や `ref mut`（または `mut`）がある場合は、コンパイラの暗黙借用に任せて関数呼び出し時の `ref` や `ref mut` を省略する（例: `TextSystem.measure 18.0 (ref text)` ではなく `TextSystem.measure 18.0 text`、`Vec.push_mut x (ref mut dst)` ではなく `Vec.push_mut x dst`）。明示的な `ref` / `ref mut` は、スライス・ビュー添字（`ref xs[a..<b]` / `ref mut xs[a..<b]`）など構文・型解決上不可欠な箇所だけに限定する。
   - 公開 API には `///` で WHAT / WHY のドキュメントコメントを記述する。

## ディレクトリ構成と検証

- ライブラリ実装ディレクトリは `PascalCase`、非ライブラリディレクトリ（サンプル・スクリプト・チケット・ベンチマーク等）は `_` プリフィックス（`_examples/`・`_scripts/`・`_features/`・`_performances/`・`_bench/`）にする。
- 編集した `.tz` ファイルへ `tsuzuri fmt` を実行した後、`sh _scripts/check-api-style.sh` と `sh _scripts/run-e2e.sh` の両方が終了コード `0` で通過することを確認する。
