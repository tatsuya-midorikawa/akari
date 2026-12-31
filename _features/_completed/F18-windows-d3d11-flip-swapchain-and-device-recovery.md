# F18: Direct3D 11 Flip Model スワップチェーン・デバイスロスト復旧・最小化とリサイズ制御

- **ID**: F18
- **優先度**: P3
- **規模**: M
- **フェーズ**: Phase 5
- **依存**: F15
- **状態**: done
- **影響範囲**: `Windows/D3D11Renderer.tz`, `Windows/Win32.tz`, `Windows/WindowApp.tz`

## 目的

Windows 10 / 11 の DWM（Desktop Window Manager）標準である Flip Model スワップチェーン（`DXGI_SWAP_EFFECT_FLIP_DISCARD`）へ移行し、GPU ドライバ更新やディスプレイ着脱・RDP 接続切替時に発生するデバイスロスト（`DXGI_ERROR_DEVICE_REMOVED` / `DXGI_ERROR_DEVICE_RESET`）からの自動再初期化と、ウィンドウ最小化時にスクロール位置が失われない描画ライフサイクルを実装します。

## 仕様

- **Flip Model スワップチェーンの採用（`Windows::D3D11Renderer`）**
  - `D3D11Renderer.swapchain` の `SwapChainDesc1.swap_effect` を従来の `DXGI_SWAP_EFFECT_DISCARD`（`0`）から `DXGI_SWAP_EFFECT_FLIP_DISCARD`（`4`）へ変更する（古い環境や特殊仮想アダプタで失敗した場合のみ `DXGI_SWAP_EFFECT_FLIP_SEQUENTIAL = 3` → `DXGI_SWAP_EFFECT_DISCARD = 0` の順でフォールバックする）。
  - Flip Model の仕様（`Present` 呼び出し後にバックバッファ `ID3D11RenderTargetView` がパイプラインから外れる動作）に合わせ、フレームごとの `om_set_rt` 再バインドを維持する。
- **GPU デバイスロスト検知と自動復旧（`Windows::D3D11Renderer` / `Windows::WindowApp`）**
  - `D3D11Renderer.SwapStatus` を `Presented | Occluded | DeviceLost | Failed` に拡張する。
  - `IDXGISwapChain1::Present` または `ResizeBuffers` の `HRESULT` が `DXGI_ERROR_DEVICE_REMOVED`（`0x887a0005`）・`DXGI_ERROR_DEVICE_RESET`（`0x887a0007`）・`DXGI_ERROR_DRIVER_INTERNAL_ERROR`（`0x887a0020`）の場合、または `ID3D11Device::GetDeviceRemovedReason` が `0` 以外を返した場合は `SwapStatus.DeviceLost`（`resize` では再初期化要求）として扱う。
  - `Windows::WindowApp` は `DeviceLost` を検知した際、`present_failed` で恒久停止せず旧 `SwapTarget` と `Renderer` を破棄し、`D3D11Renderer.create ()`（ハードウェア再作成失敗時は WARP フォールバック）と `D3D11Renderer.swapchain` を実行して空のグリフ・画像アトラスから即座に現フレームを再描画する。
- **最小化・Occlusion 待機・背景消去抑止（`Windows::Win32` / `Windows::WindowApp`）**
  - `WM_SIZE` で `w_param == SIZE_MINIMIZED`（`1`）またはクライアント領域の実寸が `0` 以下のときは、`1x1` へのクランプによる `ResizeBuffers` と `SessionDriver.Command.BuildScroll` を実行せず、`minimized = true` としてフレームタイマーと描画を一時休止する。これにより、最小化中に `1x1` ビューポートで `Scroll.State` がクランプされてスクロール位置がリセットされる問題を防ぐ。
  - `Occluded` 状態の間は `IDXGISwapChain1::Present(0, DXGI_PRESENT_TEST)`（`DXGI_PRESENT_TEST = 1`）が `0`（`S_OK`）を返した時点で `occluded = false` に戻して通常描画を再開する。
  - `on_wnd_proc` で `WM_ERASEBKGND`（`0x0014`）に対して `1` を返し、起動・リサイズ時の GDI 背景消去による白フラッシュを抑止する。

## 実装手順

1. **Flip Model スワップチェーンと `SwapStatus.DeviceLost` 判定の実装**
   - `D3D11Renderer` に `DXGI_SWAP_EFFECT_FLIP_DISCARD` 優先生成、`DXGI_ERROR_DEVICE_*` の `HRESULT` 判定関数、および `DXGI_PRESENT_TEST` による可視確認関数 `probe :: ref SwapTarget -> SwapStatus` を実装する。
   - 確認: Windows 環境での `tsuzuri test . --filter "D3D11"` が終了コード `0` を返す。
2. **デバイスロスト再初期化・最小化時のレイアウト保護・`WM_ERASEBKGND` 抑止の統合**
   - `WindowApp` にレンダラ再生成経路、`SIZE_MINIMIZED` 分岐、`Occluded` からの復帰判定、`WM_ERASEBKGND` 応答を組み込む。
   - 確認: Windows 環境で `pwsh -File _scripts/run-e2e.ps1`、macOS 環境で `sh _scripts/run-e2e.sh` がそれぞれ終了コード `0` を返す。

## テスト計画

- **単体テスト**: `DXGI_ERROR_DEVICE_REMOVED` / `DXGI_ERROR_DEVICE_RESET` / `DXGI_STATUS_OCCLUDED` の `HRESULT` 分類、擬似デバイスロスト後のレンダラ・グリフアトラス再構築による描画継続、および `WM_SIZE(SIZE_MINIMIZED)` → `WM_SIZE(SIZE_RESTORED)` 往復後に `Scroll.State` のオフセットが保持されることを検証する。
- **E2E・リグレッション確認**: `pwsh -File _scripts/run-e2e.ps1` で Flip Model スワップチェーン上の実 `HWND` 描画・リサイズ・アニメーション・IME スモークを実行し、既存のオフスクリーン描画テストおよび他 OS ターゲット検査にリグレッションがないことを確認する。

## 対象外

- `DXGI_SWAP_CHAIN_FLAG_ALLOW_TEARING` を用いた可変リフレッシュレート（VRR）のアンロック描画
- DirectComposition を用いた透過・Mica バックドロップ合成

## 完了条件

- [x] 変更した 3 ファイルへの `tsuzuri fmt --check` が終了コード `0` を返した（全体規約スクリプト `check-api-style.sh` は統合ブランチで実行予定）。
- [x] `aarch64-pc-windows-msvc`・`x86_64-pc-windows-msvc`・`x86_64-unknown-linux-gnu` で `tsuzuri check Akari.tz --deny-warnings`、および native で `tsuzuri check _examples/counter_ime --deny-warnings` が警告・エラーなしで終了コード `0` を返した（`aarch64-apple-darwin` は統合ブランチで確認予定）。
- [x] 当該チケットの単体テスト（`D3D11` の `-O0`・`-O3`、`Win32` の `-O0`）がすべて通過した。
- [ ] Windows の `pwsh -File _scripts/run-e2e.ps1` および macOS の `sh _scripts/run-e2e.sh` の全体実行は統合ブランチで確認予定。
- [ ] [README.md](../../README.md) およびチケット一覧の記載更新は統合ブランチでまとめて反映予定。

## 完了の記録

- `Windows/D3D11Renderer.tz` で `DXGI_SWAP_EFFECT_FLIP_DISCARD`（`BufferCount = 2`）を優先し、`FLIP_SEQUENTIAL`（`2`）→ `DISCARD`（`1`）へフォールバックする `try_swapchain` を実装しました。`SwapStatus` に `DeviceLost` を追加し、`is_device_lost` / `classify_present` / `probe`（`DXGI_PRESENT_TEST`）/ `is_removed` を公開しました（API スタイル検査の `test_` 接頭辞回避のため `probe` を採用）。
- `Windows/Win32.tz` に `WM_ERASEBKGND`・`SIZE_MINIMIZED`・クランプなしの `raw_client_size` を追加しました。
- `Windows/WindowApp.tz` に `minimized` 状態、`recreate_graphics`・`recover_and_draw`（同一フレーム内の無限再試行を防ぐ 1 回限定リトライ）・`probe_occluded`・250ms の `OCCLUDED_RETRY_MS` タイマー・`handle_size_msg`・`WM_ERASEBKGND` 応答 `1` を組み込みました。
- 検証結果:
  - `tsuzuri fmt --check`: 3 ファイルすべて exit `0`
  - `tsuzuri check Akari.tz --deny-warnings`（native ARM64・`x86_64-pc-windows-msvc`・`x86_64-unknown-linux-gnu`）および `_examples/counter_ime --deny-warnings`: exit `0`
  - `tsuzuri test . --filter "D3D11" -O0`: 10 passed, 0 failed
  - `tsuzuri test . --filter "D3D11" -O3`: 10 passed, 0 failed
  - `tsuzuri test . --filter "Win32" -O0`: 3 passed, 0 failed
