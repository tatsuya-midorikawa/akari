# F11: マルチプラットフォーム `[sources]` 分離・`@cfg` バックエンド接続・Windows E2E 基盤

- **ID**: F11
- **優先度**: P2
- **規模**: S
- **フェーズ**: Phase 5
- **依存**: F04（および Tsuzuri 本体の E31・E32）
- **親**: [FW01](FW01-wave1-phase2-3-features-and-windows-linux-backends.md)（Wave 1 のトレイン 1）
- **状態**: todo
- **影響範囲**: `Tsuzuri.toml`, `Akari.tz`, `Windows/.gitkeep`（またはスタブ）, `Linux/.gitkeep`（またはスタブ）, `_examples/counter_ime/Tsuzuri.toml`, `_examples/counter_ime/Main.tz`, `_scripts/run-e2e.sh`, `_scripts/run-e2e.ps1`

## 目的

Tsuzuri の `[sources]`（`E31`）とトップレベル宣言属性 `@cfg(...)`（`E32`）を用いて、`akari` の共通モジュール群と OS 固有バックエンドディレクトリ（`MacOS/`・`Windows/`・`Linux/`）を単一パッケージ内で分離します。あわせて、macOS 開発機から Windows ターゲットの型検査を実行できる構成と、Windows 実機 / CI 用の PowerShell E2E スクリプトを整備します。

## 仕様

- ルートの `Tsuzuri.toml` に以下の `[sources]` セクションを追加し、`Windows/` および `Linux/` ディレクトリを作成する：
  ```toml
  [sources]
  common = ["*"]
  macos = ["MacOS"]
  windows = ["Windows"]
  linux = ["Linux"]
  ```
- `Akari.tz` の `run` / `run_fx` および `_examples/counter_ime/Main.tz` のスモーク検証から無条件の `using Akari::MacOS` を除去し、`@cfg(os = "macos")`・`@cfg(os = "windows")`・`@cfg(os = "linux")` を付与したトップレベル関数で各 OS バックエンドへディスパッチする。
- `_examples/counter_ime/Tsuzuri.toml` に `[windows] subsystem = "windows"` を追加し、Windows 実行時に余分なコンソールウィンドウが開かない設定にする。
- `_scripts/run-e2e.ps1`（フォーマット検査、`--deny-warnings` 静的検査、`-O0` / `-O3` テスト、`target/counter_ime_e2e.exe --e2e-smoke` 実行）を新規作成し、`_scripts/run-e2e.sh` にも `--target x86_64-pc-windows-msvc` のクロス型検査ステップを追加する。

## 実装手順

1. **`[sources]` 設定と `@cfg` エントリ分離の実装**
   - `Tsuzuri.toml` の `[sources]`、`Windows/`・`Linux/` の最小エントリモジュール、および `Akari.tz`・`_examples/counter_ime/Main.tz` の `@cfg` 切替を実装する。
   - 確認: macOS 上で `tsuzuri check Akari.tz --target x86_64-pc-windows-msvc --deny-warnings` および `tsuzuri check _examples/counter_ime --target x86_64-pc-windows-msvc --deny-warnings` が終了コード `0` を返す。
2. **Windows 向けマニフェスト設定と `_scripts/run-e2e.ps1` の整備**
   - `_examples/counter_ime/Tsuzuri.toml` に `[windows]` 設定を追加し、`_scripts/run-e2e.ps1` と `_scripts/run-e2e.sh` のクロスターゲット検査を整備する。
   - 確認: `sh _scripts/run-e2e.sh` が終了コード `0` を返す。

## テスト計画

- **単体テスト**: `Core`・`Layout`・`Scene`・`Runtime`・`Sim` の全共通テストが Windows ターゲット指定の型検査でエラーなく通過することを検証する。
- **E2E・リグレッション確認**: `sh _scripts/run-e2e.sh` で macOS の実ウィンドウ・Metal・IME スモークテストと Windows ターゲットのクロス静的検査を実行し、既存の macOS 動作にリグレッションがないことを確認する。

## 対象外

- Win32 実ウィンドウ生成と Direct3D 11 描画の実装（`F12` で実装）
- DirectWrite テキスト描画（`F13` で実装）および IMM32 日本語 IME（`F14` で実装）

## 完了条件

- [ ] `tsuzuri fmt --check .` および `tsuzuri fmt --check _examples/counter_ime` が差分なしで終了コード `0` を返す。
- [ ] `aarch64-apple-darwin` と `x86_64-pc-windows-msvc` の両ターゲットで `tsuzuri check Akari.tz --deny-warnings` および `tsuzuri check _examples/counter_ime --deny-warnings` が警告・エラーなしで終了コード `0` を返す。
- [ ] 当該チケットの単体テスト（`-O0` および `-O3`）がすべて通過する。
- [ ] `sh _scripts/run-e2e.sh` による E2E テストがすべて通過し、意図した仕様変更を除く既存機能にリグレッションが発生していないことを確認した。
- [ ] [README.md](../README.md) およびチケット一覧の記載が実装状態と一致している。
