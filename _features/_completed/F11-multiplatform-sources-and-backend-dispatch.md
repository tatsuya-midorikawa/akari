# F11: マルチプラットフォーム `[sources]` 分離・`@cfg` バックエンド接続・Windows E2E 基盤

- **ID**: F11
- **優先度**: P2
- **規模**: S
- **フェーズ**: Phase 5
- **依存**: F04（および Tsuzuri 本体の E31・E32）
- **親**: [FW01](../FW01-wave1-phase2-3-features-and-windows-linux-backends.md)（Wave 1 のトレイン 1）
- **状態**: done
- **影響範囲**: `Tsuzuri.toml`, `Akari.tz`, `Windows/WindowApp.tz`, `Linux/WindowApp.tz`, `_examples/counter_ime/Tsuzuri.toml`, `_examples/counter_ime/Main.tz`, `_scripts/run-e2e.sh`, `_scripts/run-e2e.ps1`, `_scripts/test-effect.mjs`

## 目的

Tsuzuri の `[sources]`（`E31`）とトップレベル宣言属性 `@cfg(...)`（`E32`）を用いて、`akari` の共通モジュール群と OS 固有バックエンドディレクトリ（`MacOS/`・`Windows/`・`Linux/`）を単一パッケージ内で分離します。あわせて、macOS 開発機から Windows ターゲットの型検査を実行できる構成と、Windows 実機 / CI 用の PowerShell E2E スクリプトを整備します。

## 仕様

- ルートの `Tsuzuri.toml` に以下の `[sources]` セクションを追加し、`Windows/` および `Linux/` ディレクトリを作成する：
  ```toml
  [sources]
  common = ["*"]
  excludes = ["_examples", "_features", "_performances", "_scripts", "target"]
  macos = ["MacOS"]
  windows = ["Windows"]
  linux = ["Linux"]
  ```
- `Akari.tz` の `run` / `run_fx` および `_examples/counter_ime/Main.tz` のスモーク検証から無条件の `using Akari::MacOS` を除去し、`@cfg(os = "macos")`・`@cfg(os = "windows")`・`@cfg(os = "linux")` を付与したトップレベル関数で各 OS バックエンドへディスパッチする。
- `_examples/counter_ime/Tsuzuri.toml` に `[windows] subsystem = "windows"` を追加し、Windows 実行時に余分なコンソールウィンドウが開かない設定にする。
- `_scripts/run-e2e.ps1`（フォーマット検査、`--deny-warnings` 静的検査、`-O0` / `-O3` テスト、`target/counter_ime_e2e.exe --e2e-smoke` 実行）を新規作成し、`_scripts/run-e2e.sh` にも `--target x86_64-pc-windows-msvc` のクロス型検査ステップを追加する。
- FW01 D5 に従い、macOS の E2E は Windows と Linux の両ターゲットで型検査と `build --emit llvm -O0 --no-kg` を実行する。`_bench` は `excludes` に入れない（D6）。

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

## 実装と検証

- `Akari.run`・`Akari.run_fx`・`Akari.run_effect` は各 OS の `WindowApp` にディスパッチする。Windows・Linux のスタブは実ウィンドウを開かず、起動時は `1` を返す。例の共通スモークは継続して検証し、非 macOS の `smoke` スタブは明示的に `false` を返して失敗させる。実バックエンドは F12・F16 で実装する。
- `test-effect.mjs` の独立プロジェクトにも `Windows/`・`Linux/` を複製する。コンパイラは未選択のターゲットのソースディレクトリがなくてもマニフェストを拒否するため、この複製が必要だった。
- macOS `aarch64-apple-darwin`、Windows `x86_64-pc-windows-msvc`、Linux `x86_64-unknown-linux-gnu` のルートと例の型検査が通過した。Windows・Linux の LLVM 出力はそれぞれ `4,739,332 B`・`4,773,590 B` で、空ではない。
- `tsuzuri test . --list` は F11 前後で 36 件、`tsuzuri bench . --list` は 8 件のまま。E2E のルートは `-O0` / `-O3` 各 36 件、例は 37 件、独立した Effect は各最適化で 2 件と実ウィンドウ 1 件が通過した。
- macOS 上で PowerShell 7.5.1 の構文解析が通過した。PowerShell E2E の Windows 実機での最初の実行は F12 に委ねる（FW01）。

## 対象外

- Win32 実ウィンドウ生成と Direct3D 11 描画の実装（`F12` で実装）
- DirectWrite テキスト描画（`F13` で実装）および IMM32 日本語 IME（`F14` で実装）
- Linux の Wayland / X11 ウィンドウと Vulkan 描画（`F16` で実装）

## 完了条件

- [x] `sh _scripts/check-api-style.sh`、`tsuzuri fmt --check .` および `tsuzuri fmt --check _examples/counter_ime` が差分なしで終了コード `0` を返す。
- [x] `aarch64-apple-darwin`、`x86_64-pc-windows-msvc`、`x86_64-unknown-linux-gnu` で `tsuzuri check Akari.tz --deny-warnings` および `tsuzuri check _examples/counter_ime --deny-warnings` が警告・エラーなしで終了コード `0` を返す。
- [x] 当該チケットの単体テスト（`-O0` および `-O3`）がすべて通過する。
- [x] `sh _scripts/run-e2e.sh` による E2E テストと Windows・Linux の LLVM 出力がすべて通過し、既存機能にリグレッションが発生していないことを確認した。
- [x] [README.md](../../README.md) と[チケット一覧](../README.md)は親の最後のコミットで更新する（FW01 D10）。このレーンでは共有ファイルを変更しない。
