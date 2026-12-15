# F02: AppKit ウィンドウ管理と Metal Quad 描画の実装

- **ID**: F02
- **優先度**: P0
- **規模**: M
- **フェーズ**: Phase 1
- **依存**: F01
- **状態**: done
- **影響範囲**: `MacOS/*.tz`, `Scene/*.tz`, `examples/counter_ime/Main.tz`, `scripts/run-e2e.sh`

## 目的

macOS（`aarch64-apple-darwin`）上で AppKit の `NSWindow`・`CAMetalLayer` を生成し、MSL（Metal Shading Language）シェーダを用いて `Scene` の `QuadInstance`（背景色・角丸半径・枠線）を GPU で描画できるようにします。あわせてオフスクリーン `MTLTexture` への描画結果を CPU 側へ読み戻す GPU ピクセル E2E 検証を導入します。

## 仕様

- **C ファイル不要の Objective-C / Metal バインディング（`MacOS`）**
  - `@link(framework = "Foundation")`・`@link(framework = "AppKit")`・`@link(framework = "Metal")`・`@link(framework = "QuartzCore")` と `extern class` / `extern class main` を用いて、C ラッパーなしで Metal デバイス・コマンドキュー・レンダーパイプライン・バッファ・テクスチャおよび `NSApplication` / `NSWindow` / `NSView` を宣言する。
- **SDF 角丸・枠線 `Quad` シェーダ**
  - `@c_layout` レコード `QuadInstance`（論理ピクセル境界、RGBA 背景色、RGBA 枠線色、角丸半径、枠線幅）を `MTLBuffer` へ転送し、インスタンシング描画（6 頂点 × インスタンス数）で描画する。
- **オフスクリーン描画とウィンドウ描画の共通パイプライン**
  - 同一のレンダーパイプラインを用いて、`CAMetalLayer` の Drawable とオフスクリーン `MTLTexture`（`BGRA8Unorm`）の双方へ描画できる関数を提供する。

## 実装手順

1. **Metal デバイス・シェーダコンパイル・オフスクリーン `Quad` レンダラの実装**
   - `MTLCreateSystemDefaultDevice`、MSL ソースからの `MTLLibrary` / `MTLRenderPipelineState` 構築、およびオフスクリーン `MTLTexture` への `QuadInstance` 描画＋ピクセル読み戻し（`getBytes:bytesPerRow:fromRegion:mipmapLevel:`）を実装する。
   - 確認: オフスクリーン描画で矩形内部と背景の RGBA ピクセル値を検査するテストが通過する。
2. **AppKit `NSWindow` + `CAMetalLayer` ホストビューの実装**
   - `NSWindow` と `CAMetalLayer` を持つ `NSView` を生成し、DPI スケール（`backingScaleFactor`）に応じた Drawable サイズ更新と 1 フレーム描画・クリーンなクローズ処理を実装する。
   - 確認: `sh scripts/run-e2e.sh` でオフスクリーン GPU 描画と実 `NSWindow` 生成・描画・破棄 E2E が通過する。

## テスト計画

- **単体テスト**: `QuadInstance` のバイトサイズ・座標正規化・色変換、およびオフスクリーン Metal テクスチャ上の指定座標ピクセル色検査を実行する。
- **E2E・リグレッション確認**: `sh scripts/run-e2e.sh` で F01 の全 `Core` / `Layout` / `Sim` テストに加えて、実 GPU での `Quad` 描画ピクセル検証と実 AppKit ウィンドウ起動・クローズを実行し、リグレッションがないことを確認する。

## 対象外

- CoreText による文字ラスタライズとグリフ `Sprite` 描画（`F03` で実装）
- `NSTextInputClient` 日本語 IME 連携（`F04` で実装）

## 完了条件

- [x] `tsuzuri fmt --check .` および `tsuzuri fmt --check examples/counter_ime` が差分なしで終了コード `0` を返す。
- [x] `tsuzuri check Akari.tz --deny-warnings` および `tsuzuri check examples/counter_ime --deny-warnings` が警告・エラーなしで終了コード `0` を返す。
- [x] 当該チケットの単体テスト（`-O0` および `-O3`）がすべて通過する。
- [x] `sh scripts/run-e2e.sh` による E2E テストがすべて通過し、意図した仕様変更を除く既存機能にリグレッションが発生していないことを確認した。
- [x] [README.md](../README.md) およびチケット一覧の記載が実装状態と一致している。
