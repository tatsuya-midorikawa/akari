# F20: Windows 仮想キー拡張・AltGr 修飾判定と標準テキスト編集キー操作

- **ID**: F20
- **優先度**: P3
- **規模**: M
- **フェーズ**: Phase 5
- **依存**: F14
- **状態**: done
- **影響範囲**: `Runtime/Focus.tz`, `Runtime/ImeState.tz`, `Runtime/SessionDriver.tz`, `Sim/Sim.tz`, `Windows/Ime.tz`, `Windows/WindowApp.tz`

## 目的

Windows バックエンドで未マッピングだったナビゲーションキー・ファンクションキー・記号キー・テンキーを共通キーコードへ接続し、欧州配列キーボードの `AltGr` 文字入力保護と、Windows 標準のテキスト編集キー操作（`Home` / `End`・`Ctrl+矢印` 単語移動・`Ctrl+Backspace` / `Ctrl+Delete` 単語削除・`Insert` 系クリップボード操作）を実装します。

## 仕様

- **共通キーコード定数の整理と Win32 仮想キー変換の拡張（`Runtime::Focus` / `Windows::Ime`）**
  - `Runtime::Focus` に `HOME`（`115`）・`END`（`119`）・`PAGE_UP`（`116`）・`PAGE_DOWN`（`121`）・`INSERT`（`114`）・`DELETE`（`117`）・`F1`〜`F12`（`122`, `120`, `99`, `118`, `96`, `97`, `98`, `100`, `101`, `109`, `103`, `111`）の公開定数を追加する（`Windows::Ime.FORWARD_DELETE` は `Focus.DELETE` へ統合して削除する）。
  - `Windows::Ime` の仮想キー変換を拡張し、`VK_HOME`・`VK_END`・`VK_PRIOR`・`VK_NEXT`・`VK_INSERT`・`VK_F1`〜`VK_F12`・テンキー（`VK_NUMPAD0`〜`VK_DIVIDE`）・OEM 記号キー（`VK_OEM_1`〜`VK_OEM_7`, `VK_OEM_PLUS`, `VK_OEM_COMMA`, `VK_OEM_MINUS`, `VK_OEM_PERIOD`, `VK_OEM_102`）を Linux バックエンドと同一のキーコード体系へ変換する。
- **`AltGr` 判定と修飾キー変換（`Windows::Ime` / `Windows::WindowApp`）**
  - Windows が欧州キーボード配列等で `AltGr` 押下時に合成する `VK_LCONTROL` + `VK_RMENU`（右 `Alt`）状態を判定する。`AltGr` 押下中は主修飾 `cmd` を偽にしてショートカット誤発火と `suppress_char` による文字破棄を防ぎ、後続の `WM_CHAR` による記号入力（`@`・`{`・`[`・`\`・`€` 等）を通過させる。
- **Windows 標準テキスト編集ナビゲーションと削除・クリップボード補助（`Runtime::ImeState` / `Runtime::SessionDriver` / `Sim` / `Windows::WindowApp`）**
  - D-59（subject-last）に従い、`Runtime::ImeState` に単語境界・行端移動および単語削除の純粋関数を追加し、`SessionDriver`・`Sim`・`Windows::WindowApp` から共通利用する（IME 未確定中はいずれも抑止する）：
    - `Home` / `End`: 現在行（折り返し行または改行区切り行）の先頭・末尾へ移動し、`Shift` 併用時は選択範囲を拡張する。`cmd`（Windows では `Ctrl`）併用時はバッファ全体の先頭（`0`）・末尾（`buffer.length`）へ移動する。
    - `Ctrl+Left` / `Ctrl+Right`（共通表現では `cmd` + `LEFT` / `RIGHT`、または単語移動キー）: 書記素境界を守りつつ空白類・句読点・一般文字の文字種境界単位で前後の単語境界へ移動し、`Shift` 併用時は選択範囲を拡張する。
    - `Ctrl+Backspace` / `Ctrl+Delete`: キャレット位置から直前または直後の単語境界までを削除（選択範囲がある場合は選択範囲を削除）し、`Input` ハンドラへ確定文字列を通知する。
    - `ImeState.clip` で従来の `Ctrl+C/X/V/A` に加え、Windows 標準の `Ctrl+Insert`（コピー）・`Shift+Insert`（貼り付け）・`Shift+Delete`（切り取り）を処理する。

## 実装手順

1. **`Focus` キー定数拡張と Win32 仮想キー・`AltGr` 変換の実装**
   - `Runtime::Focus` にキー定数を追加し、`Windows::Ime` に拡張仮想キーテーブルと `AltGr` 修飾判定を実装する。
   - 確認: `tsuzuri test . --filter "WindowsIme"` および `tsuzuri test . --filter "focus"` が終了コード `0` を返す。
2. **`ImeState` 単語・行端編集操作と `SessionDriver`・`Sim`・`Windows::WindowApp` の統合**
   - `Home` / `End`・単語移動・単語削除・`Insert` 系クリップボード操作を `ImeState`・`SessionDriver`・`Sim`・`Windows::WindowApp` に接続する。
   - 確認: Windows 環境で `pwsh -File _scripts/run-e2e.ps1`、macOS 環境で `sh _scripts/run-e2e.sh` がそれぞれ終了コード `0` を返す。

## テスト計画

- **単体テスト**: `F1`〜`F12`・ナビゲーションキー・OEM 記号キー・テンキーの変換一致、`AltGr`（`Ctrl` + 右 `Alt`）押下時に `cmd` が立たず `WM_CHAR` が挿入されること、日本語・ASCII・絵文字混在文字列での単語境界移動・単語削除・`Home` / `End`（単行および折り返し行）・`Shift` 範囲選択・`Ctrl+Insert` / `Shift+Insert` / `Shift+Delete` を検証する。
- **E2E・リグレッション確認**: `pwsh -File _scripts/run-e2e.ps1` および `sh _scripts/run-e2e.sh` を実行し、既存の `Tab` 遷移・`Ctrl+K` ショートカット・複数行上下移動にリグレッションがないことを確認する。

## 対象外

- IME 未確定文字列内部でのアプリ側による文節分割編集（未確定中のキー操作は OS の IME が処理する）
- カスタムキーボードレイアウト別のデッドキー合成自前処理（Win32 `TranslateMessage` が生成する `WM_CHAR` を利用する）

## 完了条件

- [x] 変更した 6 ファイルへの `tsuzuri fmt --check` が終了コード `0` を返した（全体規約スクリプト `check-api-style.sh` は統合ブランチで実行予定）。
- [x] `aarch64-pc-windows-msvc`・`x86_64-pc-windows-msvc`・`x86_64-unknown-linux-gnu` で `tsuzuri check Akari.tz --deny-warnings`、および native で `tsuzuri check _examples/counter_ime --deny-warnings` が警告・エラーなしで終了コード `0` を返した（`aarch64-apple-darwin` は統合ブランチで確認予定）。
- [x] 当該チケットの単体テスト（`WindowsIme`・`ImeState` の `-O0`・`-O3`、`focus` の `-O0`、`_examples/counter_ime` の `-O0` 全 97 件）がすべて通過した。
- [ ] Windows の `pwsh -File _scripts/run-e2e.ps1` および macOS の `sh _scripts/run-e2e.sh` の全体実行は統合ブランチで確認予定。
- [ ] [README.md](../../README.md) およびチケット一覧の記載更新は統合ブランチでまとめて反映予定。

## 完了の記録

- `Runtime/Focus.tz` に `INSERT`・`HOME`・`PAGE_UP`・`DELETE`・`END`・`PAGE_DOWN`・`F1`〜`F12` 定数を追加しました。
- `Runtime/ImeState.tz` に書記素境界対応の `word_step`・`doc_edge`・`line_edge`（折り返し境界の `trailing` 親和性を保持）・`nav_key`（`Cmd+UP` / `Cmd+DOWN` は未処理のまま維持）・`delete_forward`・`delete_word`・`edit_key` を追加し、`clip` で `Ctrl+Insert`・`Shift+Insert`・`Shift+Delete` を処理します。
- `Runtime/SessionDriver.tz` および `Sim/Sim.tz` に `nav_key` / `edit_key` と `Home` / `End` 用の折り返し行取得を組み込みました。
- `Windows/Ime.tz` の `FORWARD_DELETE` を削除して `Focus.DELETE` へ統一し、`numpad_to_code`・`oem_to_code`・`F1`〜`F12`・ナビゲーションキー・`is_alt_gr`・`translate_key_altgr` を追加しました。
- `Windows/WindowApp.tz` で `ImeState.delete_forward` および `translate_key_altgr` を使用するよう更新しました。
- 検証結果:
  - `tsuzuri fmt --check`: 6 ファイルすべて exit `0`
  - `tsuzuri check Akari.tz --deny-warnings`（native ARM64・`x86_64-pc-windows-msvc`・`x86_64-unknown-linux-gnu`）および `_examples/counter_ime --deny-warnings`: exit `0`
  - `tsuzuri test . --filter "WindowsIme" -O0` / `-O3`: 各 5 passed, 0 failed
  - `tsuzuri test . --filter "focus" -O0`: 17 passed, 0 failed
  - `tsuzuri test . --filter "ImeState" -O0` / `-O3`: 各 5 passed, 0 failed
  - `tsuzuri test _examples/counter_ime -O0`: 97 passed, 0 failed
