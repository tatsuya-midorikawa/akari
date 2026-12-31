# F17: Windows E2E 検証パリティ・Effect 実ウィンドウ検証と GitHub Actions Windows CI の整備

- **ID**: F17
- **優先度**: P2
- **規模**: M
- **フェーズ**: Phase 5
- **依存**: F14, F15
- **状態**: done
- **影響範囲**: `.gitattributes`, `.github/workflows/ci.yml`, `Tsuzuri.toml`, `_examples/counter_ime/Tsuzuri.toml`, `_scripts/check-api-style.mjs`, `_scripts/check-api-style.sh`, `_scripts/check-pr-ready.mjs`, `_scripts/run-e2e.ps1`, `_scripts/test-effect.mjs`

## 目的

Windows 環境でのローカル検証（`pwsh -File _scripts/run-e2e.ps1` および `node _scripts/check-pr-ready.mjs`）を macOS・Linux の `sh _scripts/run-e2e.sh` と同じ検査範囲に揃え、GitHub Actions に Windows 実プロセス CI ジョブを追加します。これにより、Win32 FFI・Direct3D 11 WARP・DirectWrite・IMM32・Clipboard・`Effect` メインスレッド配送のリグレッションがプルリクエストごとに自動検出される状態を確立します。

## 仕様

- **改行コード規約の固定（`.gitattributes`）**
  - リポジトリルートに `.gitattributes`（`* text=auto eol=lf`）を追加し、Windows の既定設定（`core.autocrlf=true`）でクローン・チェックアウトした際に CRLF が混入しないようにする。
- **クロスプラットフォーム API・スタイル検査の共通化（`_scripts/check-api-style.mjs` / `_scripts/check-api-style.sh` / `_scripts/check-pr-ready.mjs`）**
  - `_scripts/check-api-style.sh` 内の `tsuzuri fmt --check` 実行および D-59 / D-70 規約検査（公開関数・型の命名重複禁止、subject-last 引数順、`UPPER_SNAKE_CASE` 定数、1 行関数ヘッダ、`elif` 強制、トップレベルディレクトリ命名）を Node.js スクリプト `_scripts/check-api-style.mjs` へ移植し、`sh` や `python3` が存在しない標準 Windows 環境でも単体実行できるようにする。
  - `SUBJECT_TYPES` の検査対象に `Windows/`（`D3D11Renderer` に加えて `Ime` 等）および `Linux/`（`VulkanRenderer`）を追加し、Windows バックスラッシュ区切りパスでも非ライブラリディレクトリ除外判定が一致するように正規化する。
  - `_scripts/check-api-style.sh`・`_scripts/check-pr-ready.mjs`・`_scripts/run-e2e.ps1` Stage 1 のすべてから `_scripts/check-api-style.mjs` を呼び出す。
- **Windows E2E スクリプトと `Effect` 実ウィンドウ検証の統合（`_scripts/run-e2e.ps1` / `_scripts/test-effect.mjs`）**
  - `_scripts/run-e2e.ps1` のコンパイラ解決に、環境変数 `TSUZURI_BIN`（ファイルまたはディレクトリ）・`PATH`・リポジトリローカルの `target/toolchain/bin` の探索を追加する。
  - `_scripts/test-effect.mjs` を OS 別に分岐させ、`process.platform === 'win32'` では `Windows/WindowApp.tz` に非表示 `WS_POPUP` `HWND`・`Win32.Scheduler`・`EffectDriver`・`D3D11Renderer` を駆動するテストを追加して、`Effect.spawn` および `Effect.after` によるバックグラウンド結果配送・再描画・クローズ後の世代更新を検証する。`run-e2e.ps1` Stage 6 から `node _scripts/slot.mjs -- node _scripts/test-effect.mjs` を実行する。
  - `_scripts/run-e2e.ps1` Stage 7 で、`aarch64-apple-darwin` と `x86_64-unknown-linux-gnu` の両ターゲットに対する `tsuzuri check --deny-warnings` および `tsuzuri build _examples/counter_ime --target <triple> --emit llvm -O0 --no-kg` の非空 LLVM IR 出力検査を実行する。
- **GitHub Actions Windows CI ジョブの追加（`.github/workflows/ci.yml`）**
  - `.github/workflows/ci.yml` に Windows ランナー（`windows-2022`、タイムアウト 20 分）のジョブを追加し、固定バージョンの Windows 向け `tmidorikawa.tsuzuri` VSIX（`2026.1230.2`）を SHA-256 ハッシュ検証付きで展開して `GITHUB_PATH` へ登録したうえで、`pwsh -File _scripts/run-e2e.ps1` を実行する。

## 実装手順

1. **`.gitattributes` 追加と `_scripts/check-api-style.mjs` への共通化**
   - `.gitattributes` を作成し、`check-api-style.sh` のスタイル検査を `check-api-style.mjs` へ抽出して `check-api-style.sh`・`check-pr-ready.mjs`・`run-e2e.ps1` Stage 1 から呼び出す。
   - 確認: Windows と macOS の双方で `node _scripts/check-api-style.mjs` および `node _scripts/check-pr-ready.mjs` が終了コード `0` を返す。
2. **`_scripts/test-effect.mjs` の Windows 対応と `_scripts/run-e2e.ps1` Stage 6・7 の拡張**
   - `test-effect.mjs` に Windows 実 `HWND` での `Effect` 配送スモークを追加し、`run-e2e.ps1` にコンパイラ自動検出・`test-effect.mjs` 実行・macOS / Linux 両ターゲットの LLVM IR 出力検査を組み込む。
   - 確認: Windows 環境で `pwsh -File _scripts/run-e2e.ps1` の全 7 段が終了コード `0` を返す。
3. **`.github/workflows/ci.yml` への Windows ジョブ追加**
   - Windows 向け固定 VSIX の SHA-256 検証と `pwsh -File _scripts/run-e2e.ps1` ステップを `ci.yml` に定義する。
   - 確認: GitHub Actions 上で macOS ジョブと Windows ジョブの双方が緑で完了する。

## テスト計画

- **単体テスト**: `check-api-style.mjs` が D-59 subject-last 違反・D-70 命名重複・非 `UPPER_SNAKE_CASE` 定数・Windows パス区切りを検出すること、および `test-effect.mjs` の `Effect windows` テストが `-O0` で通過することを検証する。
- **E2E・リグレッション確認**: Windows 環境の `pwsh -File _scripts/run-e2e.ps1` と macOS 環境の `sh _scripts/run-e2e.sh` の全 7 段を実行し、既存のテスト件数・描画結果・クロスビルドにリグレッションがないことを確認する。

## 対象外

- `.claude/skills/`・`.agents/skills/`・`.github/skills/` 内の監査スクリプト群自体の PowerShell 移植（Node.js 実行環境の前提を維持する）
- Linux 実プロセス E2E ジョブの GitHub Actions 追加（別チケットで扱う）

## 完了の記録

- **コンパイラ解決の整理**: `_scripts/check-api-style.mjs` と `_scripts/run-e2e.ps1` から `.vscode` 探索フォールバックを除外し、`TSUZURI_BIN`（ファイルまたはディレクトリ）・`PATH`・`target/toolchain/bin`（および `check-api-style.mjs` では従来の macOS 開発用パス）に限定した。
- **Tsuzuri `2026.1230.2` の `time` ケイパビリティ対応**: `tsuzuri 2026.1230.2` では macOS の `std::MainThread.after`（`MacOS/MainThread.tz`・`MacOS/WindowApp.tz`）が `time` ケイパビリティを要求し、Stage 7 の `aarch64-apple-darwin` 検査が `E1036` になった。そのため `Tsuzuri.toml` に `"time"` を追加し、`_examples/counter_ime/Tsuzuri.toml` の `akari` 依存とルート `[capabilities]` にも `"time"` を追加した。
- **Stage 6 削除リトライ**: Windows で `counter_ime_e2e.exe --e2e-smoke` 終了直後に一時的な `Access denied` が発生したため、`_scripts/run-e2e.ps1` の削除リトライ回数を `20` から `60`（各 250 ミリ秒）へ引き上げた。
- **ローカル検証**: `node _scripts/check-api-style.mjs`（38 ファイル）・`pwsh -File _scripts/run-e2e.ps1` 全 7 段（`-O0`/`-O3` とも 83 件、`_examples/counter_ime -O3` 89 件、`test-effect.mjs` の `Effect.tz` `-O0`/`-O3` 各 2 件および `Effect windows spawn redraws and closes the window` 1 件、`aarch64-apple-darwin` / `x86_64-unknown-linux-gnu` の `check` および LLVM IR 出力）が終了コード `0` で通過した。
- **リモート CI**: `.github/workflows/ci.yml` の macOS `checks` ジョブ（`darwin-arm64`）を `2026.1230.2` へ更新し、Windows ジョブ（`windows-2022`、`win32-x64`）を追加した。GitHub Actions 上での両ジョブ実行および macOS の `sh _scripts/run-e2e.sh` は Phase 3 の PR CI で検証する。

## 完了条件

- [x] `node _scripts/check-api-style.mjs` および `sh _scripts/check-api-style.sh`（全 `.tz` ファイルのフォーマット検査および [AGENTS.md](../../AGENTS.md) の API・スタイル規約検査）が終了コード `0` を返す。
- [x] `aarch64-apple-darwin`・`x86_64-pc-windows-msvc`・`x86_64-unknown-linux-gnu` で `tsuzuri check Akari.tz --deny-warnings` および `tsuzuri check _examples/counter_ime --deny-warnings` が警告・エラーなしで終了コード `0` を返す。
- [x] 当該チケットの単体テストおよび `node _scripts/test-effect.mjs`（`-O0` および `-O3`）がすべて通過する。
- [x] Windows の `pwsh -File _scripts/run-e2e.ps1` が全 7 段通過した（macOS の `sh _scripts/run-e2e.sh` と GitHub Actions `ci.yml` の両 OS ジョブは Phase 3 の PR CI で実行する）。
- [x] [README.md](../../README.md) およびチケット一覧の記載が実装状態と一致している（共有 README の更新は親が担当する）。
