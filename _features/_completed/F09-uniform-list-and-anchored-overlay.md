# F09: 固定行高 UniformList 仮想スクロールと Anchored ポップオーバー配置

- **ID**: F09
- **優先度**: P2
- **規模**: M
- **フェーズ**: Phase 3
- **依存**: F06
- **親**: [FW01](../FW01-wave1-phase2-3-features-and-windows-linux-backends.md)（Wave 1 のトレイン 2）
- **状態**: done
- **影響範囲**: `Core/*.tz`, `Layout/*.tz`, `Scene/*.tz`, `Sim/*.tz`

## 目的

10 万件規模のリストでも可視範囲の行だけを構築・描画する `UniformList` と、ウィンドウ端での見切れを回避して最前面レイヤにメニューやツールチップを配置する `Anchored` 要素を提供します。

## 仕様

- `UniformList`: 総アイテム数・1 行の固定高さ・スクロールオフセット・ビューポート高さから可視インデックス範囲 `[start_idx ..< end_idx]`（上下オーバースキャン含む）を $O(1)$ で算出し、該当範囲の `Node<'msg>` のみを生成・配置する。
- `Anchored`: 基準矩形とウィンドウサイズから上下左右のフリップ・クランプ座標を計算し、通常レイヤより前面のオーバーレイレイヤへ描画とヒットボックスを配置する。

## 実装手順

1. **`UniformList` の可視範囲計算とレイアウト・スクロール統合**
   - 10 万件入力時に可視行数分のみが `Scene` へ出力されることを実装・検証する。
   - 確認: `tsuzuri test . --filter "UniformList"` が通過する。
2. **`Anchored` オーバーレイレイヤと境界フリップの実装**
   - ウィンドウ右端・下端での折り返し配置と前面優先ヒットテストを実装する。
   - 確認: `sh _scripts/run-e2e.sh` が終了コード `0` を返す。

## テスト計画

- **単体テスト**: 100,000 行リストでの生成ノード数上限、スクロール位置別の先頭・末尾インデックス、ウィンドウ四隅での `Anchored` 座標クランプを検証する。
- **E2E・リグレッション確認**: `sh _scripts/run-e2e.sh` で仮想リストのスクロールとポップオーバー内ボタンのクリック優先度を検証し、既存機能にリグレッションがないことを確認する。

## 対象外

- 可変行高の `VirtualList`（実アプリで固定行高では不足する画面が生じた時点で `SumTree` とともに別チケット化する）

## 完了条件

- [x] `tsuzuri fmt --check .` および `tsuzuri fmt --check _examples/counter_ime` が差分なしで終了コード `0` を返す。
- [x] `tsuzuri check Akari.tz --deny-warnings` および `tsuzuri check _examples/counter_ime --deny-warnings` が警告・エラーなしで終了コード `0` を返す。
- [x] 当該チケットの単体テスト（`-O0` および `-O3`）がすべて通過する。
- [x] `sh _scripts/run-e2e.sh` による E2E テストがすべて通過し、意図した仕様変更を除く既存機能にリグレッションが発生していないことを確認した。
- [x] [README.md](../../README.md) および[チケット一覧](../README.md)の記載が実装状態と一致している。
