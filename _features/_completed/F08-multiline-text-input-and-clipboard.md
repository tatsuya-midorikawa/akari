# F08: 複数行 TextInput・範囲選択・システムクリップボード連携

- **ID**: F08
- **優先度**: P2
- **規模**: M
- **フェーズ**: Phase 3
- **依存**: F05, F06
- **親**: [FW01](../FW01-wave1-phase2-3-features-and-windows-linux-backends.md)（Wave 1 のトレイン 2）
- **状態**: done
- **影響範囲**: `Core/*.tz`, `Layout/*.tz`, `Runtime/*.tz`, `MacOS/*.tz`, `Sim/*.tz`

## 目的

改行と行折り返しを含む複数行 `TextInput`、マウスドラッグおよび Shift+矢印キーによる UTF-16 範囲選択、ならびにシステムクリップボード（Copy / Cut / Paste）連携を実装します。

## 仕様

- 書記素クラスタ（サロゲートペア・結合文字）の途中を分割しないカーソル移動・選択範囲拡張を実装する。
- 選択範囲の背景ハイライト `Quad` と、複数行にまたがる IME 未確定文字列の下線・最初の行フラグメントに対する `firstRectForCharacterRange:actualRange:`（調整後 `actualRange` 書き戻しを含む）を実装する。
- macOS の `NSPasteboard`（`Sim` ではインメモリクリップボード）と UTF-16 `string` の読み書きを接続する。

## 実装手順

1. **複数行レイアウト・範囲選択・書記素境界移動の実装**
   - 行分割・折り返し計測と選択ハイライト矩形生成を実装する。
   - 確認: `tsuzuri test . --filter "TextInput"` が通過する。
2. **`NSPasteboard` 連携と複数行 IME `actualRange` 対応**
   - Cmd+C / Cmd+X / Cmd+V / Cmd+A と複数行 IME 候補座標計算を接続する。
   - 確認: `sh _scripts/run-e2e.sh` が終了コード `0` を返す。

## テスト計画

- **単体テスト**: 絵文字・結合文字・改行を含むカーソル移動、Copy/Cut/Paste 置換、複数行選択ハイライト矩形数を検証する。
- **E2E・リグレッション確認**: `sh _scripts/run-e2e.sh` で複数行編集・ペースト・IME 変換を通して実行し、単行入力と既存レイアウトにリグレッションがないことを確認する。

## 対象外

- 1MB 超の巨大テキスト向けロープ / `SumTree` バッファ（[_performances/PX01](../../_performances/_completed/PX01-frame-and-alloc-benchmarks.md) で必要性が確認された場合のみ追加）

## 完了条件

- [x] `tsuzuri fmt --check .` および `tsuzuri fmt --check _examples/counter_ime` が差分なしで終了コード `0` を返す。
- [x] `tsuzuri check Akari.tz --deny-warnings` および `tsuzuri check _examples/counter_ime --deny-warnings` が警告・エラーなしで終了コード `0` を返す。
- [x] 当該チケットの単体テスト（`-O0` および `-O3`）がすべて通過する。
- [x] `sh _scripts/run-e2e.sh` による E2E テストがすべて通過し、意図した仕様変更を除く既存機能にリグレッションが発生していないことを確認した。
- [x] [README.md](../../README.md) および[チケット一覧](../README.md)の記載が実装状態と一致している。
