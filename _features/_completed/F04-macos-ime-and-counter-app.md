# F04: NSTextInputClient 日本語 IME と counter_ime サンプルの統合

- **ID**: F04
- **優先度**: P0
- **規模**: M
- **フェーズ**: Phase 1
- **依存**: F03
- **状態**: done
- **影響範囲**: `Runtime/*.tz`, `MacOS/*.tz`, `Akari.tz`, `examples/counter_ime/Main.tz`, `README.md`, `scripts/run-e2e.sh`

## 目的

AppKit のカスタム `NSView`（`extern class export`）に `NSTextInputClient` プロトコルとマウス・キーボードイベント処理を実装し、`Anchor` 経由で `pure def` ベースの MVU ループ（`App.run`）へ接続します。これにより、独立パッケージ `examples/counter_ime` でカウンター操作と日本語かな漢字変換（未確定下線・変換候補ウィンドウ位置決め・確定入力）が動作する Phase 1 の最小縦断スライスを完成させます。

## 仕様

- **公開ランタイム API（`Akari` / `Runtime`）**
  - `Program<'state, 'msg, 'fx>`（`init`・`update`・`view`・`run_effect`）と `App.run`（ウィンドウタイトル・初期サイズを受け取りイベントループを駆動する）を公開する。
- **`NSTextInputClient` 同期プロトコル実装（`MacOS`）**
  - `extern "NSTextInputClient" protocol NSTextInputClient` と `extern class export main AkariView : NSView with NSTextInputClient` を定義する。
  - 実装するメソッド: `insertText:replacementRange:`、`setMarkedText:selectedRange:replacementRange:`、`unmarkText`、`selectedRange`、`markedRange`、`hasMarkedText`、`attributedSubstringForProposedRange:actualRange:`、`validAttributesForMarkedText`、`firstRectForCharacterRange:actualRange:`、`characterIndexForPoint:`、`doCommandBySelector:`、および `mouseDown:` / `keyDown:` / `acceptsFirstResponder`。
  - `actualRange`（nullable `NSRange *`）への書き込みには `ExternAddr.of_i64` と `extern view def write_nsrange` を用い、C ファイルなしで型安全に処理する。
  - OS からの `selectedRange`・`markedRange`・`firstRectForCharacterRange:actualRange:` 問い合わせには、次フレームの描画を待たず `Anchor.read` で現在の UTF-16 編集状態と直近レイアウトのスクリーン座標を即座に返す。
- **クリーン終了手順**
  - ウィンドウクローズ時に `[NSApp stop:nil]` とダミーイベント投入で `[NSApp run]` ループを抜け、デリゲート参照を解除して `main` からリターンさせることで、`Anchor` を含む全所有リソースの `Drop` を確実に実行する。

## 実装手順

1. **`Runtime` 状態管理と `TextInput` 描画・IME 状態機械の実装**
   - フォーカス中 `TextInput` の UTF-16 確定テキスト・選択範囲・未確定文字列（Marked Text + 下線 `Quad`）の更新ロジックと、スクリーン座標への変換ロジックを実装する。
   - 確認: `tsuzuri test . --filter "Runtime"` が通過する。
2. **`AkariView`（`NSTextInputClient` + マウス/キー入力）と `App.run` の統合**
   - `AkariView` の Objective-C エクスポートメソッド群を `Anchor` トークン経由で `Runtime` に接続し、`keyDown:` から `[self inputContext]` の `handleEvent:` へ委譲する経路を実装する。
   - 確認: 実 `AkariView` インスタンスに対して `setMarkedText` → `markedRange` → `firstRectForCharacterRange` → `insertText` → マウスクリック → Metal 再描画を実行する統合テストが通過する。
3. **`examples/counter_ime` アプリの完成と E2E スモーク検証**
   - `examples/counter_ime/Main.tz` にカウンター（`+` / `-` / `Reset`）と日本語単行入力欄を実装し、通常起動モードと自動検証終了モード（`--e2e-smoke` 引数指定時に実ウィンドウ＋Metal 描画＋IME シーケンスを実行して自動クローズするモード）を備える。
   - 確認: `sh scripts/run-e2e.sh` が終了コード `0` を返し、対話起動 `tsuzuri build examples/counter_ime` も成功する。

## テスト計画

- **単体テスト**: UTF-16 置換範囲（`NSNotFound` 時の現在選択位置置換、サロゲートペア絵文字 `"😀"` の後ろへの挿入、未確定文字列の上書きと `unmarkText`、Backspace 削除）と候補ウィンドウのスクリーン矩形変換を検証する。
- **E2E・リグレッション確認**: `sh scripts/run-e2e.sh` で F01〜F03 の全単体・GPU テストに加え、`examples/counter_ime --e2e-smoke` を実際に起動してウィンドウ生成・ボタンクリック・日本語未確定/確定入力・Metal 描画・クリーン終了（終了コード `0`）を通して検証する。

## 対象外

- Tab キーによる複数入力欄間のフォーカス移動と汎用キーマップ（`F05` で実装）
- スクロールコンテナ（`F06` で実装）
- タイマーおよび `tzroutine` バックグラウンド副作用ヘルパ（`F07` で実装）

## 完了条件

- [x] `tsuzuri fmt --check .` および `tsuzuri fmt --check examples/counter_ime` が差分なしで終了コード `0` を返す。
- [x] `tsuzuri check Akari.tz --deny-warnings` および `tsuzuri check examples/counter_ime --deny-warnings` が警告・エラーなしで終了コード `0` を返す。
- [x] 当該チケットの単体テスト（`-O0` および `-O3`）がすべて通過する。
- [x] `sh scripts/run-e2e.sh` による E2E テストがすべて通過し、意図した仕様変更を除く既存機能にリグレッションが発生していないことを確認した。
- [x] [README.md](../README.md) およびチケット一覧の記載が実装状態と一致している。
