# F23: Win32 DWM ダークタイトルバー・ウィンドウサイズ制約・アプリアイコン連携

- **ID**: F23
- **優先度**: P3
- **規模**: S
- **フェーズ**: Phase 5
- **依存**: F12
- **状態**: done
- **影響範囲**: `Akari.tz`, `Windows/Win32.tz`, `Windows/WindowApp.tz`, `_scripts/test-effect.mjs`

## 目的

Windows 10 / 11 デスクトップ上でウィンドウ背景色や OS のテーマ設定に合わせた DWM ダークタイトルバー表示、DPI 倍率に追従する最小ウィンドウサイズ制約とリサイズ可否設定、および実行ファイルアイコンのタイトルバー・タスクバー反映を実装します。

## 仕様

- **DWM ダークモードタイトルバーの適用（`Windows::Win32` / `Windows::WindowApp`）**
  - `@link("dwmapi")` の `DwmSetWindowAttribute` を接続し、`DWMWA_USE_IMMERSIVE_DARK_MODE`（属性値 `20`、失敗時は旧 Windows 10 ビルド互換の `19`）を設定する。
  - `WindowOptions.background` の相対輝度が `0.5` 未満の場合はダークタイトルバーを有効にし、不透明でない（`background.a < 0.5f`）場合は Windows のアプリテーマ設定（`HKCU\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize` の `AppsUseLightTheme`）に従う。`WM_SETTINGCHANGE`（`0x001a`）受信時にも再評価する。
- **`WindowOptions` の最小サイズ・リサイズ可否設定と Win32 接続（`Akari.tz` / `Windows::Win32` / `Windows::WindowApp`）**
  - `Akari.WindowOptions` に `min_size: Maybe<Geom.Size>`（既定値 `Maybe.None`）と `resizable: bool`（既定値 `true`）を追加し、[AGENTS.md](../../AGENTS.md) の D-59 / D-70 規約に従う以下の純粋修飾関数を公開する：
    - `pure def min_size :: f64 -> f64 -> own WindowOptions -> WindowOptions`
    - `pure def resizable :: bool -> own WindowOptions -> WindowOptions`
  - Win32 バックエンドでは、`opts.resizable == false` のときに `WS_OVERLAPPEDWINDOW` から `WS_THICKFRAME`（`0x00040000`）および `WS_MAXIMIZEBOX`（`0x00010000`）を除いたウィンドウスタイルで `HWND` を生成する。
  - `opts.min_size` が `Maybe.Some sz` のときは `WM_GETMINMAXINFO`（`0x0024`）を処理し、ウィンドウの現在 DPI 倍率で論理最小サイズを物理クライアント寸法へ変換したうえで、`AdjustWindowRectExForDpi` により非クライアント枠を加算した幅・高さを `MINMAXINFO.ptMinTrackSize` へ書き込む。
- **ウィンドウクラスおよび実行ファイルアイコンの設定（`Windows::Win32`）**
  - `@link("user32")` の `LoadIconW` を接続し、現在のモジュールハンドルから埋め込みアイコンリソース（リソース ID `1`）を検索する。存在しない場合はシステム標準の `IDI_APPLICATION`（`32512`）を読み込み、`WndClassExW` の `h_icon` および `h_icon_sm` に設定する。

## 実装手順

1. **`WindowOptions` パイプライン修飾関数と Win32 スタイル・`WM_GETMINMAXINFO` 計算の実装**
   - `Akari.tz` に `min_size`・`resizable` を追加し、`Windows::Win32` にスタイル算出および DPI 対応の最小トラッキングサイズ計算を実装する。
   - 確認: 全ターゲット（Windows・macOS・Linux）での `tsuzuri check Akari.tz --deny-warnings` と Windows 環境での `tsuzuri test . --filter "Win32"` が終了コード `0` を返す。
2. **DWM ダークタイトルバー・`WM_SETTINGCHANGE`・アイコン解決の統合**
   - `DwmSetWindowAttribute` によるダークモード枠設定と `LoadIconW` アイコン設定を `Win32` / `WindowApp` に統合する。
   - 確認: Windows 環境で `pwsh -File _scripts/run-e2e.ps1`、macOS 環境で `sh _scripts/run-e2e.sh` がそれぞれ終了コード `0` を返す。

## テスト計画

- **単体テスト**: `Akari.window` の既定値と `min_size` / `resizable` パイプライン更新、背景色輝度からのダークタイトルバー判定、`resizable == false` 時のウィンドウスタイルビット、および `96` / `144` / `192` DPI での `WM_GETMINMAXINFO` 最小物理ウィンドウ寸法計算を検証する。
- **E2E・リグレッション確認**: `pwsh -File _scripts/run-e2e.ps1` および `sh _scripts/run-e2e.sh` を実行し、既存の `Akari.window` 呼び出し箇所（`_examples/counter_ime` 等）が変更なしで動作し、他 OS ターゲットの型検査・LLVM IR 出力にリグレッションがないことを確認する。

## 対象外

- macOS（`NSWindow`）および Linux（SDL2）バックエンドでの `min_size` / `resizable` ネイティブ反映（別チケットで接続する）
- カスタムタイトルバー描画（`WM_NCCALCSIZE` / `WM_NCHITTEST` によるフレームレスクライアント装飾）

## 完了条件

- [x] 変更した 3 ファイルへの `tsuzuri fmt --check` が終了コード `0` を返した（全体規約スクリプト `check-api-style.sh` は統合ブランチで実行予定）。
- [x] `aarch64-pc-windows-msvc`・`x86_64-pc-windows-msvc`・`x86_64-unknown-linux-gnu` で `tsuzuri check Akari.tz --deny-warnings`、および native で `tsuzuri check _examples/counter_ime --deny-warnings` が警告・エラーなしで終了コード `0` を返した（`aarch64-apple-darwin` は統合ブランチで確認予定）。
- [x] 当該チケットの単体テスト（`Win32` の `-O0` および `-O3`）がすべて通過した。
- [ ] Windows の `pwsh -File _scripts/run-e2e.ps1` および macOS の `sh _scripts/run-e2e.sh` の全体実行は統合ブランチで確認予定。
- [ ] [README.md](../../README.md) およびチケット一覧の記載更新は統合ブランチでまとめて反映予定。

## 完了の記録

- `Akari.tz` の `WindowOptions` に `min_size: Maybe<Geom.Size>`（既定値 `Maybe.None`）と `resizable: bool`（既定値 `true`）を追加し、`own WindowOptions -> WindowOptions` を取る純粋修飾関数 `min_size` / `resizable` を公開しました（`title: string` を含む非 `Copy` レコードのため `own` を付与）。
- `Windows/Win32.tz` に `style_for`・`dark_frame`・`system_dark_mode`（`RegGetValueW` で `AppsUseLightTheme` を参照）・`apply_dark_frame`（`DwmSetWindowAttribute` 属性 `20`、失敗時 `19`）・`app_icon`（`LoadIconW` リソース ID `1`、失敗時 `IDI_APPLICATION`）・`min_track_size`・`write_min_track` を追加し、`register_class` の `h_icon` / `h_icon_sm` に設定しました。
- `Windows/WindowApp.tz` の `HostState` に `win_style` と `min_size` を保持させ、`open_hwnd` でスタイル決定と DWM ダークフレーム適用を行い、`on_wnd_proc` から `handle_minmax`（`WM_GETMINMAXINFO`）と `handle_setting_change`（`WM_SETTINGCHANGE`）を呼び出します。`DwmSetWindowAttribute` は `Anchor.read` の外で実行します。
- 検証結果:
  - `tsuzuri fmt --check`: 3 ファイルすべて exit `0`
  - `tsuzuri check Akari.tz --deny-warnings`（native ARM64・`x86_64-pc-windows-msvc`・`x86_64-unknown-linux-gnu`）および `_examples/counter_ime --deny-warnings`: exit `0`
  - `tsuzuri test . --filter "Win32" -O0`: 3 passed, 0 failed
  - `tsuzuri test . --filter "Win32" -O3`: 3 passed, 0 failed
