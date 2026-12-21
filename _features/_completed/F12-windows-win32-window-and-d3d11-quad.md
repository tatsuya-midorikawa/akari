# F12: Win32 ウィンドウ管理・Direct3D 11 Quad / クリップ描画・メインスレッド通知の実装

- **ID**: F12
- **優先度**: P3
- **規模**: M
- **フェーズ**: Phase 5
- **依存**: F06, F07, F11
- **親**: [FW01](FW01-wave1-phase2-3-features-and-windows-linux-backends.md)（Wave 1 のトレイン 3）
- **状態**: done
- **影響範囲**: `Windows/*.tz`, `Akari.tz`, `_examples/counter_ime/Main.tz`, `_scripts/run-e2e.ps1`

## 完了の記録

Windows 11 ARM64 Parallels VM 上でネイティブ実装・ビルド・E2E 検証を完了しました。`Windows::Win32`（Per-Monitor DPI v2、`WHEEL_DELTA = 120` 正規化、`WM_APP + 1` / `SetTimer` ベースの `PlatformScheduler`、`QISearch` による COM 所有権移譲）、`Windows::D3D11Renderer`（ハードウェア優先・WARP フォールバック、HLSL `QuadInstance` / `ContentMask` クリップ、`STAGING` 読み戻し、`ResizeBuffers` 前の RTV 解放）、および `Windows::WindowApp`（`FnPtr` `WNDPROC`、`IDXGISwapChain1`、実 `HWND` スモーク検証）を実装しました。

## 目的

Windows（`x86_64-pc-windows-msvc` / `aarch64-pc-windows-msvc`）上で Win32 ウィンドウ生成・Per-Monitor DPI v2 スケーリング・マウスクリックおよびホイールスクロール・`PlatformScheduler` メインスレッド通知を実装し、Direct3D 11 の HLSL シェーダで `QuadInstance`（角丸・枠線・`ContentMask` 矩形クリップ）を画面およびオフスクリーンテクスチャへ描画できるようにします。

## 仕様

- **Win32 ウィンドウと入力・スケジューラ（`Windows::Win32` / `Windows::WindowApp`）**
  - `SetThreadDpiAwarenessContext`（Per-Monitor DPI v2）、`RegisterClassExW`、`CreateWindowExW`、`WM_DPICHANGED`、`WM_SIZE`、`WM_LBUTTONDOWN`、`WM_MOUSEWHEEL` / `WM_MOUSEHWHEEL`（`WHEEL_DELTA = 120` 基準のスクロール量正規化）を `FnPtr` コールバックと `Anchor` で実装する。
  - `F07` の `PlatformScheduler` に対し、`WM_APP + 1` カスタムメッセージへの `PostMessageW`（`post`）および `SetTimer` / `KillTimer`（`after`）によるメインスレッド配送を接続する。
- **Direct3D 11 `QuadInstance` パイプラインとオフスクリーン読み戻し（`Windows::D3D11Renderer`）**
  - `extern interface`（COM）を用いて `ID3D11Device`・`ID3D11DeviceContext`・`IDXGISwapChain1`・`D3DCompile` を宣言する（ハードウェアアダプタが利用できない CI 環境では `D3D_DRIVER_TYPE_WARP` へフォールバックする）。
  - `@c_layout` の `QuadInstance` と `ContentMask` クリップ矩形を定数バッファ / インスタンスバッファへ転送して描画する HLSL シェーダと、`D3D11_USAGE_STAGING` テクスチャ経由で CPU 側へ BGRA ピクセル配列を読み戻す関数を実装する。

## 実装手順

1. **Direct3D 11 デバイス・HLSL `Quad` シェーダ・オフスクリーン読み戻しの実装**
   - ハードウェアまたは WARP デバイスを生成し、オフスクリーン `ID3D11Texture2D` に `QuadInstance` と `ContentMask` クリップ領域を描画して RGBA/BGRA ピクセル値を検証する。
   - 確認: Windows 環境での `tsuzuri test . --filter "D3D11"` が通過する。
2. **Win32 ウィンドウ・DPI・ホイールスクロール・`PlatformScheduler` の統合**
   - `HWND` と `IDXGISwapChain1` を接続し、クリック・ホイールスクロール・`Effect.after` / `Effect.spawn` からの再描画とクリーンなウィンドウ破棄を実装する。
   - 確認: Windows 環境で `pwsh -File _scripts/run-e2e.ps1`、macOS 環境で `sh _scripts/run-e2e.sh` がそれぞれ終了コード `0` を返す。

## テスト計画

- **単体テスト**: DPI スケール値（`96` / `144` / `192` DPI）と物理・論理ピクセル間の座標変換、`WHEEL_DELTA` 正規化、オフスクリーン Direct3D 11 テクスチャ上の矩形内部・枠線・クリップ境界外ピクセル色を検証する。
- **E2E・リグレッション確認**: Windows 実機または CI ランナーで `pwsh -File _scripts/run-e2e.ps1` を実行してオフスクリーン描画と実 `HWND` 生成・クローズを確認し、macOS 側の `sh _scripts/run-e2e.sh` にもリグレッションがないことを確認する。

## 対象外

- DirectWrite による文字ラスタライズとグリフ `Sprite` 描画（`F13` で実装）
- IMM32 日本語 IME とシステムクリップボード連携（`F14` で実装）
- `Shadow`・`Underline`・`Path`・カラー画像シェーダ（`F15` で実装）

## 完了条件

- [x] `tsuzuri fmt --check .` および `tsuzuri fmt --check _examples/counter_ime` が差分なしで終了コード `0` を返す。
- [x] Windows および macOS ターゲットで `tsuzuri check Akari.tz --deny-warnings` および `tsuzuri check _examples/counter_ime --deny-warnings` が警告・エラーなしで終了コード `0` を返す。
- [x] 当該チケットの単体テスト（`-O0` および `-O3`）がすべて通過する。
- [x] Windows の `pwsh -File _scripts/run-e2e.ps1` および macOS の `sh _scripts/run-e2e.sh` がすべて通過し、既存機能にリグレッションが発生していないことを確認した。
- [ ] [README.md](../../README.md) およびチケット一覧の記載が実装状態と一致している。（Phase 2 の親統合で一括更新）
