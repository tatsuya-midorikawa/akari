# F13: DirectWrite テキスト計測・グリフアトラスと Direct3D 11 Sprite 描画の実装

- **ID**: F13
- **優先度**: P3
- **規模**: M
- **フェーズ**: Phase 5
- **依存**: F12
- **親**: [FW01](FW01-wave1-phase2-3-features-and-windows-linux-backends.md)（Wave 1 のトレイン 3）
- **状態**: done
- **影響範囲**: `Windows/*.tz`, `_scripts/run-e2e.ps1`

## 完了の記録

Windows 11 ARM64 Parallels VM 上でネイティブ実装・ビルド・E2E 検証を完了しました。`Windows::TextSystem`（DirectWrite による単行・折り返し計測、`HitTestTextPosition` / `HitTestPoint` 往復一致、Direct2D `ID2D1DCRenderTarget` + GDI DIB による `"Yu Gothic UI"` / 絵文字カラーフォントのプリマルチプライド BGRA8 ラスタライズ、`Routine.with_locked_thread` 経由の呼び出し対応）と、`Windows::D3D11Renderer`（1024x1024 シェルフパッキング方式の `ID3D11Texture2D` アトラス、`UpdateSubresource` 転送、HLSL `SpriteInstance` パイプライン、レイヤー描画順対応）、および `Windows::WindowApp` の計測・ヒットテスト接続を実装しました。

## 目的

Windows の DirectWrite を用いて ASCII・日本語（ひらがな・カタカナ・漢字）・絵文字を含む UTF-16 `string` の単行および折り返し計測・キャレット座標算出・ラスタライズを実装し、テクスチャアトラスと Direct3D 11 の `SpriteInstance` パイプラインで描画できるようにします。

## 仕様

- **DirectWrite テキスト計測とラスタライズ（`Windows::TextSystem`）**
  - `extern interface`（COM）と `@link(library = "dwrite")` を用いて `IDWriteFactory`・`IDWriteTextFormat`・`IDWriteTextLayout` 等を宣言し、システムフォントおよび日本語フォールバックフォント（`"Yu Gothic UI"`）で行幅・高さ・折り返し行メトリクスを計算する。
  - `IDWriteTextLayout::HitTestTextPosition` と `HitTestPoint` を用いて、サロゲートペアを含む UTF-16 コード単位インデックスごとのキャレット矩形およびクリック座標からの文字位置を算出する。
  - グリフまたはテキストレイアウトを BGRA ビットマップへラスタライズし、シェルフパッキング方式の `ID3D11Texture2D`（`DXGI_FORMAT_B8G8R8A8_UNORM`）アトラスへ登録する。
- **Direct3D 11 `SpriteInstance` 描画パイプライン**
  - `@c_layout` の `SpriteInstance`（描画先境界、アトラス UV 矩形、乗算色、`ContentMask` クリップ）を `QuadInstance` の後にインスタンシング描画する HLSL シェーダを追加する。

## 実装手順

1. **DirectWrite 文字列計測・UTF-16 キャレット座標・ラスタライズの実装**
   - `"Count: 0"` および `"灯り あかり 😀"` の計測幅・高さと、UTF-16 インデックス別の水平・複数行オフセット計算およびビットマップ出力を実装する。
   - 確認: Windows 環境での `tsuzuri test . --filter "DirectWrite"` が通過する。
2. **テクスチャアトラス更新と Direct3D 11 `Sprite` HLSL シェーダの統合**
   - `UpdateSubresource` によるアトラステクスチャ転送と `SpriteInstance` 描画パイプラインを接続し、オフスクリーンテクスチャへの日本語文字列描画ピクセルを検証する。
   - 確認: Windows 環境で `pwsh -File _scripts/run-e2e.ps1`、macOS 環境で `sh _scripts/run-e2e.sh` がそれぞれ終了コード `0` を返す。

## テスト計画

- **単体テスト**: アトラスのシェルフ割り当て座標計算、日本語文字列とサロゲートペア絵文字の計測幅・UTF-16 キャレット座標・`HitTestPoint` 往復一致を検証する。
- **E2E・リグレッション確認**: `pwsh -File _scripts/run-e2e.ps1` で日本語文字列 `"灯り"` を含む `Scene` を Direct3D 11 でオフスクリーン描画して文字色の非背景ピクセル出力を確認し、既存の `Quad` 描画および macOS E2E にリグレッションがないことを確認する。

## 対象外

- IMM32 による日本語 IME 変換プロトコル統合とクリップボード連携（`F14` で実装）

## 完了条件

- [x] `tsuzuri fmt --check .` および `tsuzuri fmt --check _examples/counter_ime` が差分なしで終了コード `0` を返す。
- [x] Windows および macOS ターゲットで `tsuzuri check Akari.tz --deny-warnings` および `tsuzuri check _examples/counter_ime --deny-warnings` が警告・エラーなしで終了コード `0` を返す。
- [x] 当該チケットの単体テスト（`-O0` および `-O3`）がすべて通過する。
- [x] Windows の `pwsh -File _scripts/run-e2e.ps1` および macOS の `sh _scripts/run-e2e.sh` がすべて通過し、既存機能にリグレッションが発生していないことを確認した。
- [ ] [README.md](../../README.md) およびチケット一覧の記載が実装状態と一致している。（Phase 2 の親統合で一括更新）
