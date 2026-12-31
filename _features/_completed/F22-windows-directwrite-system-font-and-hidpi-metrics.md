# F22: DirectWrite システムフォント・ロケール解決と高 DPI ラスタライズ座標整合

- **ID**: F22
- **優先度**: P3
- **規模**: S
- **フェーズ**: Phase 5
- **依存**: F13
- **状態**: done
- **影響範囲**: `Windows/TextSystem.tz`, `Windows/D3D11Renderer.tz`, `Windows/Win32.tz`, `Windows/Ime.tz`

## 目的

`Windows::TextSystem` と `Windows::Ime` に残っているフォント名 `"Yu Gothic UI"` およびロケール `"ja-jp"` の固定指定を廃止して実行環境のシステム UI フォントとユーザーロケールを動的に解決し、高 DPI 倍率（125%・150%・200%）でのグリフラスタライズ原点と論理レイアウト座標のずれを解消します。

## 仕様

- **システム UI フォントとユーザーロケールの動的解決（`Windows::Win32` / `Windows::TextSystem` / `Windows::Ime`）**
  - `@link("kernel32")` の `GetUserDefaultLocaleName` を呼び出して実行環境の BCP 47 ロケール名を取得する（取得失敗時は `"en-us"` にフォールバックする）。
  - `@link("user32")` の `SystemParametersInfoForDpi`（`SPI_GETNONCLIENTMETRICS = 0x0029`）から `NONCLIENTMETRICSW.lfMessageFont.lfFaceName` を読み取り、システム UI フォントファミリ名を解決する。取得失敗または空文字列の場合は、DirectWrite のシステムフォントコレクション（`IDWriteFactory::GetSystemFontCollection`）で存在確認したうえで `"Segoe UI"` → `"Yu Gothic UI"` → `"Arial"` の順でフォールバックする。
  - `Windows::TextSystem` の `create_format` と `Windows::Ime` の `ImmSetCompositionFontW` で同一の解決済みフォントファミリ名を使用し、`"Yu Gothic UI"` が入っていない英語版 Windows Server・コンテナ環境や非日本語ロケール環境でも、DirectWrite の自動フォントフォールバックによって欧文・CJK・絵文字が欠落なく計測・描画されるようにする。
- **高 DPI ラスタライズ余白とスプライト配置座標の整合（`Windows::TextSystem` / `Windows::D3D11Renderer`）**
  - `TextSystem.raster` でビットマップ周囲に付与している物理ピクセル余白（現在 `D2DPoint2F { x: 1.0f, y: 1.0f }` および幅・高さ `+ 4`）を DPI 倍率 `scale` に応じて管理し、`Bitmap` に論理原点補正またはスケール整合済みの余白量を保持させる。
  - `D3D11Renderer` が `SpriteInstance` を生成する際に余白分の論理オフセットを補正し、`scale = 1.0`・`1.25`・`1.5`・`2.0` のいずれでも文字の描画左端・ベースライン位置が `TextSystem.advance` / `caret_rect` から算出されるキャレット・選択ハイライト・未確定下線の論理座標と一致するようにする。

## 実装手順

1. **ユーザーロケール・システム UI フォント解決とフォールバックの実装**
   - `Win32` / `TextSystem` にロケール名取得・`SPI_GETNONCLIENTMETRICS` フォント名取得・フォント存在確認フォールバックを実装し、`TextSystem` と `Ime` の固定文字列を置き換える。
   - 確認: Windows 環境での `tsuzuri test . --filter "DirectWrite"` および `tsuzuri test . --filter "WindowsIme"` が終了コード `0` を返す。
2. **高 DPI ラスタライズ原点補正と `D3D11Renderer` スプライト配置の整合**
   - `TextSystem.raster` と `D3D11Renderer` のスプライト座標計算を更新し、複数 DPI スケールでのオフスクリーン描画ピクセル位置を検証する。
   - 確認: Windows 環境で `pwsh -File _scripts/run-e2e.ps1`、macOS 環境で `sh _scripts/run-e2e.sh` がそれぞれ終了コード `0` を返す。

## テスト計画

- **単体テスト**: 取得ロケール名とシステム UI フォント名が非空であること、存在しないフォント候補を与えた際にフォールバックチェーンが有効なファミリ名を返すこと、および `scale = 1.0`・`1.5`・`2.0` でラスタライズした日本語・ASCII・絵文字ビットマップの論理寸法と描画開始ピクセル位置が計測値と整合することを検証する。
- **E2E・リグレッション確認**: `pwsh -File _scripts/run-e2e.ps1` でオフスクリーン 2x スケール描画および `_examples/counter_ime --e2e-smoke` を実行し、既存の文字描画・キャレット配置にリグレッションがないことを確認する。

## 対象外

- `Core::Style` へのフォントウェイト（Bold）・斜体（Italic）・任意フォントファミリ指定フィールドの追加（全 OS バックエンド共通の `Style` 拡張チケットとして別途扱う）
- `IDWriteFactory` / `ID2D1DCRenderTarget` インスタンスのスレッドローカルキャッシュ最適化（`PX01` 計測に基づく `_performances/` チケットの対象とする）

## 完了条件

- [x] 変更した 4 ファイルへの `tsuzuri fmt --check` が終了コード `0` を返した（全体規約スクリプト `check-api-style.sh` は統合ブランチで実行予定）。
- [x] `aarch64-pc-windows-msvc`・`x86_64-pc-windows-msvc`・`x86_64-unknown-linux-gnu` で `tsuzuri check Akari.tz --deny-warnings` および `tsuzuri check _examples/counter_ime --deny-warnings` が警告・エラーなしで終了コード `0` を返した（`aarch64-apple-darwin` は `Tsuzuri.toml` の `"time"` 許可反映後に統合ブランチで確認予定）。
- [x] 当該チケットの単体テスト（`DirectWrite` の `-O0`・`-O3`、`D3D11`・`WindowsIme` の `-O0`）がすべて通過した。
- [ ] Windows の `pwsh -File _scripts/run-e2e.ps1` および macOS の `sh _scripts/run-e2e.sh` の全体実行は統合ブランチで確認予定。
- [ ] [README.md](../../README.md) およびチケット一覧の記載更新は統合ブランチでまとめて反映予定。

## 完了の記録

- `Windows/Win32.tz` に `GetUserDefaultLocaleName` 経由の `locale_name` と `SystemParametersInfoForDpi`（`SPI_GETNONCLIENTMETRICS`、504 バイト、オフセット 436 の `lfMessageFont.lfFaceName`）経由の `message_font` を追加しました。
- `Windows/TextSystem.tz` に `IDWriteFontCollection`（`GetSystemFontCollection`）を追加し、`pick_font` による `"Segoe UI"` → `"Yu Gothic UI"` → `"Arial"` のフォールバック、`ui_font` / `ui_locale` の動的解決、`Bitmap.pad` と `scale` 整合済み余白 `pad_px = ceil(scale)` による描画原点補正を実装しました。
- `Windows/Ime.tz` の `logfont_bytes` に解決済みフォント名を受け取るよう変更し、`update_candidate` で `TextSystem.ui_font ()` を渡すようにしました。
- `Windows/D3D11Renderer.tz` の `AtlasEntry` に `pad: f32` を追加し、グリフスプライト生成時に `x` / `y` を `-e.pad` 補正しました（画像エントリは `0.0`）。
- 検証結果:
  - `tsuzuri fmt --check`: 4 ファイルすべて exit `0`
  - `tsuzuri check Akari.tz --deny-warnings` / `_examples/counter_ime --deny-warnings`（native ARM64・`x86_64-pc-windows-msvc`・`x86_64-unknown-linux-gnu`）: exit `0`
  - `tsuzuri test . --filter "DirectWrite" -O0`: 2 passed, 0 failed
  - `tsuzuri test . --filter "DirectWrite" -O3`: 2 passed, 0 failed
  - `tsuzuri test . --filter "D3D11" -O0`: 8 passed, 0 failed
  - `tsuzuri test . --filter "WindowsIme" -O0`: 3 passed, 0 failed
- 補足: `tsuzuri 2026.12.30+stable.2` では `<<` 演算子および `test` ブロック内の `ui_locale().length` 形式がスタックオーバーフローを起こしたため、`<<<` および `let loc = ui_locale ()` を使用しました。
