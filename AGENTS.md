# akari 開発規約・API 設計ガイド

このファイルは、`akari` の公開 API 設計規約および Tsuzuri コーディングスタイル規約を定めます。Tsuzuri 言語は [Linux kernel coding style](https://www.kernel.org/doc/html/v4.10/process/coding-style.html) をオフサイド構文と所有権モデルへ適合させた規約（Tsuzuri 本体の設計決定 D-59・D-70・D-71）を採用しており、`akari` のすべてのモジュールとサンプルコードも同一の規約に従います。

## 1. 公開 API 命名の 2 大原則（Tsuzuri D-70 準拠）

1. **C 標準ライブラリ風の簡潔・非説明的な命名**
   - `printf`・`stat`・`bsearch`・`strdup` のように短く明快な名前を選びます。
   - 動詞句や前置詞句を含む説明的な名前（`calculate_total`・`distance_of`・`center_of`・`sync_external_value`・`first_rect_for_range`・`extract_input_string`）は付けません。
   - コンストラクタ関数に不要な `make_` 接頭辞を付けません（`Primitive.make_quad` ではなく `Primitive.quad`、`Geom.point`、`Geom.size`、`Geom.bounds`）。
   - 述語関数は `is_*` または `has_*` の形で `bool` を返し、失敗し得る操作は `Maybe` または `Result` を返します。
2. **`Module.fn` の意味重複を禁止する**
   - モジュール名によってすでに示されている概念や対象型名を、関数名や型名で繰り返しません。

| 避けるべき命名（NG） | 正しい命名（OK） | 理由 |
| --- | --- | --- |
| `Style.default_style` | `Style.base` | モジュール名 `Style` と `style` が重複している |
| `SessionDriver.make_driver` | `SessionDriver.create` | モジュール名 `SessionDriver` と `driver` が重複している |
| `Sim.SimSession` | `Sim.Session` | モジュール名 `Sim` と `Sim` が重複している |
| `MetalRenderer.render_offscreen_bgra` | `MetalRenderer.offscreen` | モジュール名 `MetalRenderer` と `render` が重複している |
| `WindowApp.run_window_ime_e2e` | `WindowApp.smoke` | モジュール名 `WindowApp` と `window` が重複している |
| `ImeState.set_marked_text` / `unmark_text` / `insert_text` | `ImeState.mark` / `unmark` / `insert` | `ImeState` に対して `_text` が冗長に重複している |
| `Cocoa.ns_point` / `to_nsstring` / `from_nsstring` | `Cocoa.point` / `of_str` / `to_str` | `Cocoa` に対して `ns_` / `nsstring` が重複している |
| `Akari.window_options` / `run_pure` / `run_with_effects` | `Akari.window` / `run` / `run_fx` | 説明的な長い語を避け、基本エントリを最短にする |
| `Sim.center_of` / `click_at` / `render_scene` | `Sim.center` / `click` / `scene` | `_of` / `_at` / `render_` などの説明語を省く |
| `Node.with_style` / `text_input` / `padding` / `text_color` | `Node.style` / `input` / `pad` / `fg` | 他の修飾子（`bg`, `gap`, `col`）と粒度を揃える |
| `Flex.fallback_measure` / `fallback_advance_to` | `Flex.measure` / `advance` | `TextSystem.measure` / `advance` と語彙・引数を揃える |

## 2. 引数の順序規約（対象は最後 / Tsuzuri D-59 準拠）

関数が読み取り・変換・更新する中心的な値（**対象 / subject**）は、常に**最後の引数**に配置します。これにより、すべてのモジュールでパイプライン演算子 `|>` と関数合成 `>>` が統一的に機能します。

- `Color`・`Geom.Bounds`・`Style`・`Node`・`Flex.Layout`・`ImeState`・`Program`・`Sim.Session`・`MetalRenderer.Renderer` は常に最後の引数にします。
  - 例: `outer |> Geom.inset edges`、`node |> Node.pad 12.0 |> Node.fg (Color.hex 0xf8fafc)`、`prog |> Akari.run_fx opts fx_fn`、`sim |> Sim.click view update pt`
- テキストを対象とする関数（`Flex.measure`・`Flex.advance`・`TextSystem.measure`・`TextSystem.advance`・`TextSystem.index_at`・`TextSystem.raster`・`ImeState.slice`）では、対象文字列 `text :: ref string` を最後の引数に配置します。
  - 例: `TextSystem.measure 18.0 (ref text)`、`Flex.advance 16.0 idx (ref text)`
- **例外は次の 4 分類だけに限定します**:
  1. 外部 FFI のリソースハンドルおよび `extern class` / `extern protocol` / `extern view`（Objective-C・Win32・Vulkan 等のレシーバ第 1 引数、`Cocoa.write_range addr (ref range)` など）
  2. 数式順を持つ数値演算（`Int.clamp` 等）
  3. コンパイラプロトコル関数（ビルダー演算、`deriving` 用ヘルパー）
  4. テスト・ベンチマーク・スモークハーネス（末尾に検証クロージャを取る `WindowApp.smoke` など）

## 3. 定数・コンストラクタ・可視性の規約

- **コンパイル時定数（`const`）**: 必ず `UPPER_SNAKE_CASE` を使います（例: `ImeState.NOT_FOUND`、`MetalRenderer.BGRA8`、`private const ATLAS_DIM: i64 = 1024`）。`const def` は関数のため `snake_case` を維持します。
- **0 引数の純粋コンストラクタ**: `pure def empty :: ImeState = ...`、`pure def base :: Style = ...`、`pure def clear :: Color = ...` のように `unit ->` を省いた 0 引数定義とし、`Module.empty()` で呼び出します。副作用や OS リソース確保を伴うファクトリは `unit ->` を取ります（例: `MetalRenderer.create ()`）。
- **最小公開サーフェス（`private` の徹底）**:
  - 他モジュールから参照されない補助関数・補助型・内部定数・C FFI の `extern type` / `extern def`・単体テスト専用ヘルパーはすべて `private` にします。
  - `extern class export` のメソッド実装コールバック（`= on_*`）は、現在の Tsuzuri コンパイラの未使用検査（`W1002`）が `extern class export` 経由の参照をルート扱いしないため、非 `private` で定義して `on_*` の簡潔な名前を付けます。

## 4. Tsuzuri コーディングスタイル（Linux kernel coding style 適合版）

1. **インデントとブロック構造**:
   - 4 スペースインデントを使い、ハードタブは混在させません。
   - 関数定義は 1 行ヘッダの標準一体記法 `def name :: Type = \args ->` とインデントブロックで書きます。`::` や `->` の直後で複数行へ折り返すと `tsuzuri fmt` が本体を階段状に深くインデントするため避けます。
   - 関数内の制御ネストは原則 3 段以内に保ちます。深くなる場合は `private` 補助関数へ分割して平坦化します。
   - 複数行の条件分岐では `else` の次行に `if` をネストせず、`elif` を使います。
   - `match` と各 `|` アームは同じ列に揃え、1 行に複数の文や束縛を書きません。
2. **関数規模・コメント・型・数値リテラル**:
   - 1 関数は単一責務で 48 行前後・ローカル変数 5〜10 個以内を目安にします。
   - 公開する型・定数・関数の先頭には `///` で WHAT / WHY を簡潔に記述します。日本語の文体は [.github/instructions/natural-japanese.instructions.md](.github/instructions/natural-japanese.instructions.md) に従います。関数本体内に HOW を説明するコメントを過剰に書きません。
   - 構造を隠蔽するだけのラッパー `type` 別名や、計測根拠のない 3 行超への `@inline` 付与を避けます。
   - 数値リテラルは、型注釈・レコードフィールド型・関数シグネチャから期待型が確定している箇所ではサフィックスを省略し、型指定が必要な箇所だけ全小文字の短縮サフィックス（`1.0f`・`0ul`・`0us`・`0uy`・`0s`）を使います（Tsuzuri D-71）。
   - ソースファイル内にエディタ固有の modeline（`vim:`・`emacs` 等）を書きません。

## 5. ディレクトリ命名規約

- **ライブラリ実装ディレクトリ**: `PascalCase`（`Core/`・`Layout/`・`Scene/`・`Runtime/`・`Sim/`・`MacOS/` 等）とし、公開モジュールを配置します。
- **非ライブラリディレクトリ**: サンプル・スクリプト・チケット・ベンチマークなど、ライブラリ実装本体に含まれない管理用ディレクトリには先頭に `_` を付けます（`_examples/`・`_scripts/`・`_features/`・`_performances/`・`_bench/` 等）。隠し設定ディレクトリ（`.git/`・`.github/`・`.agents/`・`.claude/`）とビルド出力（`target/`）は例外とします。

## 6. 検証コマンド

変更後は必ず以下を実行し、すべて終了コード `0` で通過することを確認します。

```sh
# 公開 API スタイル検査と全 .tz ファイルのフォーマット検査
sh _scripts/check-api-style.sh

# フォーマット・静的検査・単体テスト(-O0/-O3)・実プロセス E2E スモーク検証の一括実行
sh _scripts/run-e2e.sh
```
