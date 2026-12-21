# F14: Windows IMM32 日本語 IME・システムクリップボード・counter_ime 統合

- **ID**: F14
- **優先度**: P3
- **規模**: M
- **フェーズ**: Phase 5
- **依存**: F05, F08, F13
- **親**: [FW01](FW01-wave1-phase2-3-features-and-windows-linux-backends.md)（Wave 1 のトレイン 3）
- **状態**: done
- **影響範囲**: `Windows/*.tz`, `Runtime/*.tz`, `_examples/counter_ime/Main.tz`, `README.md`, `_scripts/run-e2e.ps1`

## 完了の記録

Windows 11 ARM64 Parallels VM 上でネイティブ実装・ビルド・E2E 検証を完了しました。`Windows::Clipboard`（`CF_UNICODETEXT` による UTF-16 システムクリップボード読み書き）、`Windows::Ime`（IMM32 API による `GCS_COMPSTR` / `GCS_RESULTSTR` / `GCS_CURSORPOS` 取得、空文字列・`lParam == 0` 時の未確定解除、DPI スケール済み `CFS_EXCLUDE` 候補ウィンドウ位置決めと `"Yu Gothic UI"` フォント設定、`Ctrl`/`Win` を主修飾 `cmd` へマップする仮想キー変換）、および `Windows::WindowApp` のキー・`WM_CHAR` サロゲートペア・`WM_IME_*` ディスパッチを統合し、`_examples/counter_ime --e2e-smoke` が macOS・Linux と同一の完了条件（`count == 2 && note == "灯り日本語" && shortcuts == 1`）で通過することを確認しました。

## 目的

Win32 の IMM32 API を用いた日本語かな漢字変換（未確定下線・単行および複数行での候補ウィンドウ位置決め・確定入力）と、Win32 システムクリップボード（`CF_UNICODETEXT`）および Windows 標準ショートカットキー（`Ctrl+C/X/V/A`）を統合し、`_examples/counter_ime` をコード変更なしで Windows 上で完全動作させます。

## 仕様

- **IMM32 日本語 IME 統合（`Windows::Ime` / `Windows::WindowApp`）**
  - IME バックエンドは `@link(library = "imm32")` の IMM32 API に統一する。
  - `WM_IME_STARTCOMPOSITION`・`WM_IME_COMPOSITION`・`WM_IME_ENDCOMPOSITION` を処理し、`ImmGetContext` / `ImmGetCompositionStringW`（`GCS_COMPSTR`・`GCS_RESULTSTR`・`GCS_CURSORPOS`）および `ImmReleaseContext` で `Runtime::ImeState` の未確定文字列・キャレット位置・確定文字列を更新する（`lParam == 0` または空文字列通知時の未確定解除を含む）。
  - 単行および複数行折り返し時の未確定先頭フラグメント矩形から `ImmSetCandidateWindow`（`CFS_CANDIDATEPOS` / `CFS_EXCLUDE`）と `ImmSetCompositionFontW` を更新し、IME 未確定中（`hasMarkedText == true`）はショートカットキーと Tab フォーカス移動を抑止する。
- **キーディスパッチとシステムクリップボード連携（`Windows::Clipboard`）**
  - `WM_KEYDOWN` / `WM_CHAR` から Win32 仮想キーコード（`VK_TAB`・矢印キー・`VK_BACK`・`VK_DELETE`・`VK_RETURN`）および修飾キー（`Ctrl` / `Alt` / `Shift`）を `F05` のキーマップ照合器へ接続し、標準編集ショートカット `Ctrl+C` / `Ctrl+X` / `Ctrl+V` / `Ctrl+A` を有効化する。
  - `OpenClipboard`・`EmptyClipboard`・`GetClipboardData`・`SetClipboardData`（`CF_UNICODETEXT = 13`）と `GlobalAlloc` / `GlobalLock` / `GlobalUnlock` を用いて UTF-16 `string` の読み書きを接続する。

## 実装手順

1. **Win32 仮想キー変換・クリップボード・IMM32 状態遷移の実装**
   - 仮想キーマッピング、`CF_UNICODETEXT` クリップボード読み書き、および IMM32 コンポジション更新・空コンポジション解除・候補ウィンドウ座標計算を実装する。
   - 確認: Windows 環境での `tsuzuri test . --filter "WindowsIme"` および `--filter "Clipboard"` が通過する。
2. **`_examples/counter_ime` の Windows 統合と `--e2e-smoke` 完全検証**
   - Windows 上で `_examples/counter_ime` の対話起動と `--e2e-smoke`（実 `HWND` 生成・ボタンクリック・日本語未確定 / 確定入力・Backspace・Direct3D 11 描画・クリーン終了）を通す。
   - 確認: Windows 環境で `pwsh -File _scripts/run-e2e.ps1`、macOS 環境で `sh _scripts/run-e2e.sh` がそれぞれ終了コード `0` を返す。

## テスト計画

- **単体テスト**: Win32 仮想キーコードと修飾キーの変換、空コンポジション通知時の未確定状態解除、サロゲートペア絵文字を含む UTF-16 クリップボード往復変換、候補ウィンドウのクライアント座標算出を検証する。
- **E2E・リグレッション確認**: `pwsh -File _scripts/run-e2e.ps1` で `_examples/counter_ime --e2e-smoke` と複数行 Copy / Paste / IME シナリオを実行し、macOS 側の `sh _scripts/run-e2e.sh` にもリグレッションがないことを確認する。

## 対象外

- TSF（Text Services Framework）の `ITextStoreACP` COM サーバー自前実装（Win32 の IMM32 互換レイヤ経由で標準の Microsoft IME / Google 日本語入力に対応する）

## 完了条件

- [x] `tsuzuri fmt --check .` および `tsuzuri fmt --check _examples/counter_ime` が差分なしで終了コード `0` を返す。
- [x] Windows および macOS ターゲットで `tsuzuri check Akari.tz --deny-warnings` および `tsuzuri check _examples/counter_ime --deny-warnings` が警告・エラーなしで終了コード `0` を返す。
- [x] 当該チケットの単体テスト（`-O0` および `-O3`）がすべて通過する。
- [x] Windows の `pwsh -File _scripts/run-e2e.ps1` および macOS の `sh _scripts/run-e2e.sh` がすべて通過し、既存機能にリグレッションが発生していないことを確認した。
- [ ] [README.md](../../README.md) およびチケット一覧の記載が実装状態と一致している。（Phase 2 の親統合で一括更新）
