# F15: Windows 拡張 Scene プリミティブ HLSL シェーダと VSync アニメーション対応

- **ID**: F15
- **優先度**: P3
- **規模**: M
- **フェーズ**: Phase 5
- **依存**: F10, F13
- **親**: [FW01](FW01-wave1-phase2-3-features-and-windows-linux-backends.md)（Wave 1 のトレイン 3）
- **状態**: done
- **影響範囲**: `Windows/*.tz`, `Runtime/*.tz`, `_scripts/run-e2e.ps1`

## 完了の記録

Windows 11 ARM64 Parallels VM 上でネイティブ実装・ビルド・E2E 検証を完了しました。`Windows::D3D11Renderer` に拡張プリミティブ（解析的ガウス SDF の `Shadow`、実線・波線 `Underline`、丸キャップ線分 SDF の `Path`、マルチページおよび専用サイズテクスチャ対応の RGBA `PolychromeSprite` 画像アトラス）の HLSL シェーダを実装し、`Windows::WindowApp` に DXGI VSync `Present(1, 0)`（WARP 環境では 16ms `SetTimer` フォールバック）によるアニメーション時のみのフレーム要求と `SystemParametersInfoW(SPI_GETCLIENTAREAANIMATION)` による Reduced Motion 連携を統合しました。

## 目的

`F10` で追加される拡張描画プリミティブ（`Shadow`・`Underline`・`Path`・カラー画像 `PolychromeSprite`）の Direct3D 11 HLSL シェーダと、DXGI SwapChain の VSync フレーム駆動および Windows のアニメーション視覚効果設定連携を実装し、macOS バックエンドと同等の描画・アニメーション機能を提供します。

## 仕様

- **拡張プリミティブの Direct3D 11 HLSL シェーダ（`Windows::D3D11Renderer`）**
  - `Shadow`（解析的ガウス SDF）・`Underline`（実線および波線）・`PolychromeSprite`（RGBA 画像アトラス）・`Path` の各 `@c_layout` インスタンス構造体を描画する HLSL シェーダとパイプラインステートを追加する。
- **VSync スケジューリングと Reduced Motion 連携（`Windows::WindowApp`）**
  - アニメーション進行中のウィンドウのみ `IDXGISwapChain1::Present(1, 0)`（または WARP / ヘッドレス時はタイマーフレーム）に合わせて次フレームの再描画をスケジュールする。
  - `SystemParametersInfoW(SPI_GETCLIENTAREAANIMATION, ...)` で OS のクライアント領域アニメーション設定を取得し、無効化されている場合は補間を行わず最終状態へ即時遷移させる。

## 実装手順

1. **拡張 `Scene` プリミティブ用 HLSL シェーダと RGBA 画像アトラスの実装**
   - `Shadow`・`Underline`・`PolychromeSprite`・`Path` の Direct3D 11 描画パスを追加し、オフスクリーンテクスチャ読み戻しで各プリミティブの出力ピクセルを検証する。
   - 確認: Windows 環境での `tsuzuri test . --filter "D3D11Extended"` が通過する。
2. **DXGI VSync フレーム駆動と `SPI_GETCLIENTAREAANIMATION` 連携の実装**
   - アニメーション進行時のフレーム継続要求と視覚効果オフ時の即時完了を統合する。
   - 確認: Windows 環境で `pwsh -File _scripts/run-e2e.ps1`、macOS 環境で `sh _scripts/run-e2e.sh` がそれぞれ終了コード `0` を返す。

## テスト計画

- **単体テスト**: `SPI_GETCLIENTAREAANIMATION` 取得結果に応じたアニメーション即時完了分岐、およびオフスクリーン Direct3D 11 での `Shadow`・波線 `Underline`・`PolychromeSprite`・`Path` の非背景ピクセル出力を検証する。
- **E2E・リグレッション確認**: `pwsh -File _scripts/run-e2e.ps1` で全プリミティブ混在シーンのオフスクリーン描画とアニメーション完了を検証し、既存の `Quad`・グリフ `Sprite` 描画および macOS E2E にリグレッションがないことを確認する。

## 対象外

- DirectComposition を用いたウィンドウ背景のアクリル / Mica 透過合成

## 完了条件

- [x] `tsuzuri fmt --check .` および `tsuzuri fmt --check _examples/counter_ime` が差分なしで終了コード `0` を返す。
- [x] Windows および macOS ターゲットで `tsuzuri check Akari.tz --deny-warnings` および `tsuzuri check _examples/counter_ime --deny-warnings` が警告・エラーなしで終了コード `0` を返す。
- [x] 当該チケットの単体テスト（`-O0` および `-O3`）がすべて通過する。
- [x] Windows の `pwsh -File _scripts/run-e2e.ps1` および macOS の `sh _scripts/run-e2e.sh` がすべて通過し、既存機能にリグレッションが発生していないことを確認した。
- [ ] [README.md](../../README.md) およびチケット一覧の記載が実装状態と一致している。（Phase 2 の親統合で一括更新）
