# F05: FocusId フォーカス遷移・Capture/Bubble 伝播・キーバインド解決

- **ID**: F05
- **優先度**: P1
- **規模**: M
- **フェーズ**: Phase 2
- **依存**: F04
- **親**: [FW01](FW01-wave1-phase2-3-features-and-windows-linux-backends.md)（Wave 1 のトレイン 1）
- **状態**: todo
- **影響範囲**: `Core/*.tz`, `Runtime/*.tz`, `Sim/*.tz`, `MacOS/*.tz`, `_examples/counter_ime/Main.tz`

## 目的

複数の対話要素を持つ画面で、`FocusId` による安定したフォーカス保持、Tab / Shift+Tab によるフォーカス順移動、Capture（ルート→フォーカス先）および Bubble（フォーカス先→ルート）の 2 段階イベント伝播、ならびにコンテキスト付きショートカットキー解決を提供します。

## 仕様

- 各対話ノードに識別子 `FocusId` と `KeyContext` タグを付与できるパイプライン関数を追加する。
- フレーム再構築後も同一 `FocusId` のフォーカスを維持し、Tab / Shift+Tab で宣言順にフォーカスを移動させる。
- IME の未確定文字列が存在する間（`hasMarkedText == true`）は、ショートカットキーおよび Tab フォーカス移動を抑止して IME 側のキー処理を優先する。

## 実装手順

1. **フォーカスツリーと Capture / Bubble ルータの実装**
   - `LayoutTree` からフォーカス順序リストと祖先経路を構築し、伝播停止制御付きのディスパッチ関数を実装する。
   - 確認: `tsuzuri test . --filter "Focus"` が通過する。
2. **キーマップ照合と IME 未確定中ガードの統合**
   - 修飾キー（Cmd / Ctrl / Alt / Shift）とキーコードの照合器を実装し、`Sim` と `MacOS` ビューの双方へ接続する。
   - 確認: `sh _scripts/run-e2e.sh` が終了コード `0` を返す。

## テスト計画

- **単体テスト**: Tab / Shift+Tab 巡回、Capture での伝播停止、Bubble での親ハンドラ発火、IME 未確定中のショートカット抑止を検証する。
- **E2E・リグレッション確認**: `sh _scripts/run-e2e.sh` に複数入力欄間の Tab 移動とショートカット発火シナリオを追加し、既存のクリック・IME 入力にリグレッションがないことを確認する。

## 対象外

- 複数行エディタ内の上下カーソル移動（`F08` で実装）

## 完了条件

- [ ] `tsuzuri fmt --check .` および `tsuzuri fmt --check _examples/counter_ime` が差分なしで終了コード `0` を返す。
- [ ] `tsuzuri check Akari.tz --deny-warnings` および `tsuzuri check _examples/counter_ime --deny-warnings` が警告・エラーなしで終了コード `0` を返す。
- [ ] 当該チケットの単体テスト（`-O0` および `-O3`）がすべて通過する。
- [ ] `sh _scripts/run-e2e.sh` による E2E テストがすべて通過し、意図した仕様変更を除く既存機能にリグレッションが発生していないことを確認した。
- [ ] [README.md](../README.md) およびチケット一覧の記載が実装状態と一致している。
