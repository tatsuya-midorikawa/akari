# F03: CoreText グリフアトラスと Metal Sprite 描画の実装

- **ID**: F03
- **優先度**: P0
- **規模**: M
- **フェーズ**: Phase 1
- **依存**: F02
- **状態**: done
- **影響範囲**: `MacOS/*.tz`, `Scene/*.tz`, `Layout/*.tz`, `examples/counter_ime/Main.tz`, `scripts/run-e2e.sh`

## 目的

macOS の CoreText / CoreGraphics を用いて ASCII・日本語（ひらがな・カタカナ・漢字）・絵文字を含む文字列を計測・ラスタライズし、GPU テクスチャアトラスと Metal の `Sprite` パイプラインで画面およびオフスクリーンテクスチャへ描画できるようにします。

## 仕様

- **CoreText テキスト計測とラスタライズ（`MacOS::TextSystem`）**
  - `@link(framework = "CoreText")`・`@link(framework = "CoreGraphics")` を用い、システム UI フォントおよび日本語フォールバックフォントで行幅・高さ・UTF-16 インデックスごとの水平オフセット（キャレット位置・IME 候補矩形用）を計算する。
  - テキストランまたはグリフを `CGBitmapContext` へ描画し、シェルフパッキング方式の `R8Unorm` / `BGRA8Unorm` アトラステクスチャ（`MTLTexture`）へ登録する。
- **Metal `SpriteInstance` 描画パイプライン**
  - `@c_layout` レコード `SpriteInstance`（描画先 `Bounds`、アトラス UV 矩形、乗算テキスト色）を `Quad` の後に描画するシェーダとパイプラインを追加する。

## 実装手順

1. **CoreText 文字列計測とビットマップラスタライズの実装**
   - 文字列（UTF-16 `string`）とフォントサイズからピクセルサイズ・UTF-16 位置別 X 座標を取得する関数、およびビットマップバッファへの描画関数を実装する。
   - 確認: `"Count: 0"` と `"灯り あかり 😀"` の計測幅が正の値になり、UTF-16 オフセットが単調増加することをテストで確認する。
2. **テクスチャアトラスと Metal `Sprite` シェーダの統合**
   - アトラステクスチャへの転送（`replaceRegion:mipmapLevel:withBytes:bytesPerRow:`）と `SpriteInstance` の Metal 描画を統合する。
   - 確認: オフスクリーン `MTLTexture` に日本語文字列 `"灯り"` を描画し、文字領域内に文字色の非背景ピクセルが出力されることを `sh scripts/run-e2e.sh` で確認する。

## テスト計画

- **単体テスト**: アトラスのシェルフ割り当て座標計算、日本語文字列と絵文字の計測幅・UTF-16 キャレット X オフセット計算を検証する。
- **E2E・リグレッション確認**: `sh scripts/run-e2e.sh` で F01・F02 の全テストに加え、日本語テキストを含む `Scene` を Metal でオフスクリーン描画してピクセル出力を検証し、既存の `Quad` 描画にリグレッションがないことを確認する。

## 対象外

- 複数行の自動折り返しキャッシュ（`F08` で実装）
- `NSTextInputClient` による日本語 IME 変換プロトコル統合（`F04` で実装）

## 完了条件

- [x] `tsuzuri fmt --check .` および `tsuzuri fmt --check examples/counter_ime` が差分なしで終了コード `0` を返す。
- [x] `tsuzuri check Akari.tz --deny-warnings` および `tsuzuri check examples/counter_ime --deny-warnings` が警告・エラーなしで終了コード `0` を返す。
- [x] 当該チケットの単体テスト（`-O0` および `-O3`）がすべて通過する。
- [x] `sh scripts/run-e2e.sh` による E2E テストがすべて通過し、意図した仕様変更を除く既存機能にリグレッションが発生していないことを確認した。
- [x] [README.md](../README.md) およびチケット一覧の記載が実装状態と一致している。
