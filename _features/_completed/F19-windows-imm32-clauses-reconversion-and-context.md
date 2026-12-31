# F19: Windows IMM32 注目文節表示・WM_IME_REQUEST 再変換と IME コンテキスト制御

- **ID**: F19
- **優先度**: P3
- **規模**: M
- **フェーズ**: Phase 5
- **依存**: F14
- **状態**: done
- **影響範囲**: `Runtime/ImeState.tz`, `Scene/Primitive.tz`, `Runtime/SessionDriver.tz`, `Windows/Ime.tz`, `Windows/Win32.tz`, `Windows/WindowApp.tz`

## 目的

Windows の日本語かな漢字変換で複数文節を変換する際の注目文節（変換対象文節）の下線強調と候補ウィンドウ追従、確定済みテキストの「変換」キーによる再変換および文字位置照会（`WM_IME_REQUEST`）、ならびにボタン等の非入力要素フォーカス時における不要な IME 起動の抑止を実装します。

## 仕様

- **IMM32 文節属性取得と注目文節の下線・候補位置追従（`Windows::Ime` / `Scene::Primitive` / `Windows::WindowApp`）**
  - `Windows::Ime.read_comp` で `GCS_COMPSTR`・`GCS_RESULTSTR`・`GCS_CURSORPOS` に加えて `GCS_COMPATTR`（`0x0010`）および `GCS_COMPCLAUSE`（`0x0020`）を取得する。
  - 文節属性バイト列から注目文節（`ATTR_TARGET_CONVERTED = 0x01` または `ATTR_TARGET_NOTCONVERTED = 0x03`）の UTF-16 相対開始インデックスと長さを算出し、`ImeState.mark` の `sel_loc`・`sel_len` へ渡す。
  - `Scene::Primitive` の未確定文字列描画では、`ImeState.is_marked` が真のあいだ通常の選択背景ハイライトや縦キャレットを重ねず、未確定範囲全体の下線（太さ `1.5`）と注目文節区間の強調下線（太さ `3.0`）を描画する。
  - `Windows::WindowApp` の候補ウィンドウ除外矩形（`candidate_bounds`）は、注目文節が存在する場合（`selected_len > 0`）はその注目文節の範囲矩形を基準とし、`Ime.update_candidate` へ渡すフォント高さも固定値 `16.0` ではなくフォーカス中 `TextInput` の実 `font_size` を反映する。
- **`WM_IME_REQUEST` による文字座標照会・再変換・文脈供給（`Windows::Ime` / `Windows::WindowApp`）**
  - `WM_IME_REQUEST`（`0x0288`）を `on_wnd_proc` で処理し、以下のサブコマンドへ応答する：
    - `IMR_QUERYCHARPOSITION`（`0x0006`）: `IMECHARPOSITION` の `dwCharPos` に対応するスクリーン座標（`ClientToScreen` 換算）・行高・クライアント領域スクリーン矩形を書き込んで `1` を返し、TSF 互換レイヤ経由の候補ウィンドウ位置決めに対応する。
    - `IMR_RECONVERTSTRING`（`0x0004`）および `IMR_CONFIRMRECONVERTSTRING`（`0x0005`）: フォーカス中 `TextInput` の選択文字列（無選択時はキャレット前後の同一行トークン）を `RECONVERTSTRING` 構造体へ格納して必要バイト数または `1` を返し、確定済み文字列の再変換を有効化する。
    - `IMR_DOCUMENTFEED`（`0x0007`）: フォーカス中 `TextInput` の現在行の確定済み文字列とキャレット位置を `RECONVERTSTRING` 形式で返し、IME の前後文脈予測に対応する。
- **非入力要素フォーカス時の IME コンテキスト切り離し（`Windows::Ime` / `Windows::WindowApp`）**
  - `@link("imm32")` の `ImmAssociateContext` を接続し、初期 `HIMC` を `HostState` に保持する。`host.ime.focused_id == ""`（ボタンフォーカス時または無フォーカス時）の間は `ImmAssociateContext(hwnd, 0ul)` で IME を無効化し、`TextInput` へフォーカスが遷移した時点で保持していた `HIMC` を復元する。

## 実装手順

1. **文節属性（`GCS_COMPATTR` / `GCS_COMPCLAUSE`）解析と注目文節下線・候補位置追従の実装**
   - `Windows::Ime` に注目文節範囲の抽出関数を追加し、`Scene::Primitive` の注目文節下線描画および `WindowApp` の候補位置・実フォントサイズ連携を接続する。
   - 確認: Windows 環境での `tsuzuri test . --filter "WindowsIme"` および `tsuzuri test . --filter "Primitive"` が終了コード `0` を返す。
2. **`WM_IME_REQUEST` 応答と `ImmAssociateContext` フォーカス連動の実装**
   - `IMR_QUERYCHARPOSITION`・`IMR_RECONVERTSTRING`・`IMR_CONFIRMRECONVERTSTRING`・`IMR_DOCUMENTFEED` のバッファ読み書きと、`TextInput` フォーカス有無に応じた `HIMC` 切り替えを `WindowApp` へ統合する。
   - 確認: Windows 環境で `pwsh -File _scripts/run-e2e.ps1`、macOS 環境で `sh _scripts/run-e2e.sh` がそれぞれ終了コード `0` を返す。

## テスト計画

- **単体テスト**: 複数文節の属性配列（`ATTR_CONVERTED` + `ATTR_TARGET_CONVERTED`）からの注目文節 UTF-16 範囲算出、未確定中の注目文節下線インスタンス出力、`RECONVERTSTRING` への UTF-16 文字列・オフセット格納、およびボタンと `TextInput` 間のフォーカス移動に伴う `HIMC` 関連付け状態遷移を検証する。
- **E2E・リグレッション確認**: `pwsh -File _scripts/run-e2e.ps1` のスモークテストに複数文節コンポジション時の候補矩形追従と `WM_IME_REQUEST` 照会を追加して実行し、既存の単文節 IME 入力および macOS・Linux の未確定文字列描画にリグレッションがないことを確認する。

## 対象外

- TSF（Text Services Framework）の `ITextStoreACP` COM サーバー直接実装（`WM_IME_REQUEST` を通じた TSF-IMM32 互換マネージャ連携で対応する）

## 完了条件

- [x] 変更した 5 ファイルへの `tsuzuri fmt --check` が終了コード `0` を返した（全体規約スクリプト `check-api-style.sh` は統合ブランチで実行予定）。
- [x] `aarch64-pc-windows-msvc`・`x86_64-pc-windows-msvc`・`x86_64-unknown-linux-gnu` で `tsuzuri check Akari.tz --deny-warnings`、および native で `tsuzuri check _examples/counter_ime --deny-warnings` が警告・エラーなしで終了コード `0` を返した（`aarch64-apple-darwin` は統合ブランチで確認予定）。
- [x] 当該チケットの単体テスト（`WindowsIme`・`Primitive` の `-O0`・`-O3`、および `_examples/counter_ime` の `-O0` 全 96 件）がすべて通過した。
- [ ] Windows の `pwsh -File _scripts/run-e2e.ps1` および macOS の `sh _scripts/run-e2e.sh` の全体実行は統合ブランチで確認予定。
- [ ] [README.md](../../README.md) およびチケット一覧の記載更新は統合ブランチでまとめて反映予定。

## 完了の記録

- `Scene/Primitive.tz` で `marked` の長さ > 0 かつ `selection` の長さ > 0 の場合に限り選択背景とキャレットを省き、全体下線（太さ `1.5`）と注目文節下線（太さ `3.0`）を描画するよう更新しました（`slen == 0` および `marked == None` の既存動作は維持）。
- `Runtime/SessionDriver.tz` に `ScrollFontSize` / `FontSizeFound` を追加し、候補ウィンドウへフォーカス中 `TextInput` の実 `font_size` を渡せるようにしました。
- `Windows/Win32.tz` に `WM_IME_REQUEST`・`client_to_screen`・`client_screen_rect` を追加しました。
- `Windows/Ime.tz` に `GCS_COMPATTR` / `GCS_COMPCLAUSE` 定数、`clause_range`・`apply_comp_attrs`、`read_comp` 拡張、`get_context` / `associate`、`reconvert_context` / `reconvert_target` / `document_feed_context` / `document_feed_target` / `reconvert_bytes` / `reconvert_bytes_spans` / `fill_reconvert` / `fill_reconvert_spans` / `write_document_feed` / `reconvert_span` / `read_char_pos` / `write_char_pos` / `update_candidate_font` を実装しました。
- `Windows/WindowApp.tz` で注目文節範囲の候補矩形追従、実 `font_size` 連携、`WM_IME_REQUEST` 処理、`Anchor` ロック外での `ImmAssociateContext` 切替（非入力フォーカス時 `0`、入力フォーカス時・終了時に復元）を組み込みました。
- 検証結果:
  - `tsuzuri fmt --check`: 5 ファイルすべて exit `0`
  - `tsuzuri check Akari.tz --deny-warnings`（native ARM64・`x86_64-pc-windows-msvc`・`x86_64-unknown-linux-gnu`）および `_examples/counter_ime --deny-warnings`: exit `0`
  - `tsuzuri test . --filter "WindowsIme" -O0` / `-O3`: 各 5 passed, 0 failed
  - `tsuzuri test . --filter "Primitive" -O0` / `-O3`: 各 3 passed, 0 failed
  - `tsuzuri test _examples/counter_ime -O0`: 96 passed, 0 failed
