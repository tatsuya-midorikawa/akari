# F21: Win32 クライアントカーソル切替・マルチクリック範囲選択・フォーカス喪失処理

- **ID**: F21
- **優先度**: P3
- **規模**: M
- **フェーズ**: Phase 5
- **依存**: F14
- **状態**: done
- **影響範囲**: `Runtime/ImeState.tz`, `Runtime/SessionDriver.tz`, `Sim/Sim.tz`, `Windows/Win32.tz`, `Windows/WindowApp.tz`

## 目的

Windows ウィンドウ上でポインタが重なっている UI 要素に応じたシステムカーソル形状（矢印・I ビーム・ハンド）の動的切り替え、`TextInput` でのダブルクリック単語選択・トリプルクリック行選択、および `Alt+Tab` 等のウィンドウフォーカス喪失時における入力・ドラッグ状態のクリーンアップを実装します。

## 仕様

- **ヒットテストに基づくクライアントカーソル切り替え（`Runtime::SessionDriver` / `Windows::Win32` / `Windows::WindowApp`）**
  - `SessionDriver` に前面レイヤー・`ContentMask` クリップ・`HitboxBehavior` を反映して指定座標のポインタ種別（`Arrow | IBeam | Pointing`）を返すコマンドを追加する（最前面ヒット要素が `TextInput` なら `IBeam`、`Click` ハンドラを持つ要素なら `Pointing`、それ以外は `Arrow` とする）。
  - `Windows::Win32` に `IDC_IBEAM`（`32513`）・`IDC_HAND`（`32649`）・`WM_SETCURSOR`（`0x0020`）・`HTCLIENT`（`1`）および `SetCursor` を追加する。
  - `WM_MOUSEMOVE` で現在座標のカーソル種別を更新し、`WM_SETCURSOR` では `lo_i16 l_param == HTCLIENT` の場合のみ対応するシステムカーソルを設定して `1` を返す。タイトルバーやウィンドウ境界（`HTLEFT`・`HTRIGHT`・`HTBOTTOMRIGHT` 等）では `DefWindowProcW` へ委譲し、OS 標準のリサイズカーソルを維持する。
- **ダブルクリック単語選択・トリプルクリック行選択（`Runtime::ImeState` / `Windows::Win32` / `Windows::WindowApp`）**
  - `WndClassExW` の `style` に `CS_DBLCLKS`（`0x0008`）を追加し、`WM_LBUTTONDBLCLK`（`0x0203`）および `GetDoubleClickTime`・`GetSystemMetrics`（`SM_CXDOUBLECLK = 36`・`SM_CYDOUBLECLK = 37`）を用いて同一許容矩形内での連続クリック回数（1 回・2 回・3 回）を判定する。
  - `Runtime::ImeState` に指定 UTF-16 インデックスを含む単語範囲を選択する関数と論理行範囲を選択する関数（subject-last）を追加する。`TextInput` 上で 2 回クリックされたときは単語範囲、3 回クリックされたときは論理行範囲を選択し、ボタン押下のままドラッグした際は最初の単語または行をアンカー範囲として選択を拡張する。
- **ウィンドウフォーカス喪失時の状態整理（`Windows::WindowApp`）**
  - `on_wnd_proc` で `WM_KILLFOCUS` および `WM_ACTIVATE`（下位ワード `WA_INACTIVE = 0`）を処理し、マウスキャプチャが残っている場合は解放したうえで `drag = Maybe.None`・`high_surrogate = 0us`・`suppress_char = false`・連続クリック履歴をリセットする。

## 実装手順

1. **`SessionDriver` カーソル種別照会と Win32 `WM_SETCURSOR` 切り替えの実装**
   - `SessionDriver` のカーソル判定コマンドと `Win32` のカーソル FFI を実装し、`WM_MOUSEMOVE` / `WM_SETCURSOR`（`HTCLIENT` 判定付き）へ接続する。
   - 確認: `tsuzuri test . --filter "Cursor"` が終了コード `0` を返す。
2. **マルチクリック単語・行選択と `WM_KILLFOCUS` クリーンアップの実装**
   - `ImeState` の単語・行選択関数、`Sim` の検証ヘルパ、`WindowApp` の 2 回・3 回クリック選択とドラッグ拡張および `WM_KILLFOCUS` 状態リセットを実装する。
   - 確認: Windows 環境で `pwsh -File _scripts/run-e2e.ps1`、macOS 環境で `sh _scripts/run-e2e.sh` がそれぞれ終了コード `0` を返す。

## テスト計画

- **単体テスト**: ボタン・`TextInput`・`Anchored` オーバーレイ・`BlockMouse` ブロッカー・非クライアント領域（`HTRIGHT` 等）に対するカーソル判定、日本語・ASCII・絵文字境界でのダブルクリック単語選択とトリプルクリック行選択、`WM_KILLFOCUS` 受信によるドラッグおよび上位サロゲート状態のリセットを検証する。
- **E2E・リグレッション確認**: `pwsh -File _scripts/run-e2e.ps1` の実 `HWND` スモークで `WM_SETCURSOR` 応答・ダブルクリック選択・`WM_KILLFOCUS` 復帰を検証し、既存の単一クリックとドラッグ範囲選択にリグレッションがないことを確認する。

## 対象外

- アプリケーション独自のカスタム画像カーソル（`.cur` / `.ani`）読み込み
- 右クリック（`WM_RBUTTONUP` / `WM_CONTEXTMENU`）によるネイティブポップアップメニュー表示

## 完了条件

- [x] 変更した 5 ファイルへの `tsuzuri fmt --check` が終了コード `0` を返した（全体規約スクリプト `check-api-style.sh` は統合ブランチで実行予定）。
- [x] `aarch64-pc-windows-msvc`・`x86_64-pc-windows-msvc`・`x86_64-unknown-linux-gnu` で `tsuzuri check Akari.tz --deny-warnings`、および native で `tsuzuri check _examples/counter_ime --deny-warnings` が警告・エラーなしで終了コード `0` を返した（`aarch64-apple-darwin` は統合ブランチで確認予定）。
- [x] 当該チケットの単体テスト（`Cursor` の `-O0`・`-O3`、`ImeState` の `-O0`・`-O3`、`_examples/counter_ime` の `-O0`、および重複テスト除去後の `Cursor` `-O0`）がすべて通過した。
- [x] `node .claude/skills/code-slop-audit/scripts/audit-slop.mjs --diff origin/main --strict` が Violations `0` で終了コード `0` を返した。
- [ ] Windows の `pwsh -File _scripts/run-e2e.ps1` および macOS の `sh _scripts/run-e2e.sh` の全体実行は統合ブランチで確認予定。
- [ ] [README.md](../../README.md) およびチケット一覧の記載更新は統合ブランチでまとめて反映予定。

## 完了の記録

- `Runtime/ImeState.tz` に `word_bounds`・`line_bounds`・`select_range`・`drag_span`（いずれも subject-last）を追加しました。
- `Runtime/SessionDriver.tz` に `Cursor = Arrow | IBeam | Pointing`、`ScrollCursor` / `CursorFound`、および前面レイヤー・`ContentMask`・`HitboxBehavior` を反映する `hit_cursor` を追加しました。
- `Sim/Sim.tz` に `Sim.cursor` を公開し、`SessionDriver.hit_cursor` を共有利用するようにしました。
- `Windows/Win32.tz` に `WM_ACTIVATE`・`WM_KILLFOCUS`・`WM_SETCURSOR`・`WM_LBUTTONDBLCLK`・`HTCLIENT`・`WA_INACTIVE`・`CS_DBLCLKS`・`IDC_IBEAM`・`IDC_HAND`・`set_cursor`・`release_capture_if`・`msg_time`・`dblclk_params`・`ClickState` / `empty_click` / `next_click` を追加し、`register_class` に `CS_DBLCLKS` を設定しました。
- `Windows/WindowApp.tz` でホバー時のカーソル更新、`HTCLIENT` 限定の `WM_SETCURSOR` 応答（ロック外で `SetCursor` 呼び出し）、1・2・3 回クリック選択および単語/行単位のドラッグ拡張、`WM_KILLFOCUS` / `WM_ACTIVATE(WA_INACTIVE)` 時の状態リセットと `release_capture_if`（ロック外）を実装しました。
- 検証結果:
  - `tsuzuri fmt --check`: 5 ファイルすべて exit `0`
  - `tsuzuri check Akari.tz --deny-warnings`（native ARM64・`x86_64-pc-windows-msvc`・`x86_64-unknown-linux-gnu`）および `_examples/counter_ime --deny-warnings`: exit `0`
  - `tsuzuri test . --filter "Cursor" -O0`: 3 passed, 0 failed（重複テスト除去後再確認済み。`-O3` 実行時は重複除去前 4 passed, 0 failed）
  - `tsuzuri test . --filter "ImeState" -O0` / `-O3`: 各 6 passed, 0 failed
  - `tsuzuri test _examples/counter_ime -O0`: 102 passed, 0 failed（重複テスト除去前。除去後は 101 件相当）
  - `audit-slop.mjs --diff origin/main --strict`: Violations `0`, exit `0`（`F10`/`F11`/`F12` キー名コメントへの advisory watch 3 件のみ）
