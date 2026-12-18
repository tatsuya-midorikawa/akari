# PX01: フレーム処理・レイアウト・アロケーション計測基盤の整備

- **ID**: PX01
- **優先度**: P1
- **規模**: S
- **依存**: F04
- **親**: [FW01](../_features/FW01-wave1-phase2-3-features-and-windows-linux-backends.md)（Wave 1 のトレイン 1）
- **状態**: todo
- **影響範囲**: `_bench/*.tz`, `_scripts/run-e2e.sh`

## 現状と計測値

- **計測環境**: Apple Silicon (`aarch64-apple-darwin`)、Tsuzuri `2026.12.14+stable.1`
- **再現・計測コマンド**: `tsuzuri bench . --samples 21 --allocs`
- **変更前実測値**: 未計測（Phase 1 完了後に初期ベースラインを取得する）
- **ボトルネック原因**: キャッシュ最適化（シェイピングキャッシュ、`SumTree`、サブツリーメモ化）の要否を判断するための基準ベンチマークが未作成である。

## 目標と維持する不変条件

- **改善目標**: 100 ノードおよび 1,000 ノードのツリー構築・Flexbox レイアウト計算・`Scene` バッチ生成の 1 フレームあたり処理時間と `alloc_calls` / `alloc_bytes` を `tsuzuri bench --allocs` で再現計測できる状態にする。
- **変えてはならない挙動**: 既存の `Core`・`Layout`・`Scene` の公開 API と計算結果を変更しない。

## 実装手順

1. **ベンチマークモジュールの追加**
   - `_bench/FrameBench.tz` を作成し、100 ノード・1,000 ノードの `view` 構築、`Flex.compute`、`Primitive.compile` の `bench` 宣言を追加する。
   - 確認: `tsuzuri bench . --samples 11 --allocs` が終了コード `0` で実測値を出力する。
2. **ベースライン数値の記録**
   - 本チケットおよび [_performances/README.md](README.md) に初期ベースライン数値を記録し、2.0ms を超える処理があるか判定する。
   - 確認: `sh _scripts/run-e2e.sh` が終了コード `0` を返す。

## 計測結果（実装後に記入）

| 指標 | 変更前 | 変更後 | 差分 |
| --- | --- | --- | --- |
| 100 ノード 1 フレーム中央値 (`-O3`) | - | - | - |
| 1,000 ノード 1 フレーム中央値 (`-O3`) | - | - | - |
| `alloc_calls` / 反復 (100 ノード) | - | - | - |
| `alloc_bytes` / 反復 (100 ノード) | - | - | - |

## 完了条件

- [ ] `tsuzuri fmt --check .` および `tsuzuri fmt --check _examples/counter_ime` が終了コード `0` を返す。
- [ ] `tsuzuri check Akari.tz --deny-warnings` および `tsuzuri check _examples/counter_ime --deny-warnings` が終了コード `0` を返す。
- [ ] `tsuzuri bench . --samples 21 --allocs` のベースライン結果がチケット内に記録されている。
- [ ] 単体テスト（`-O0` および `-O3`）がすべて通過する。
- [ ] `sh _scripts/run-e2e.sh` による E2E テストがすべて通過し、意図した仕様変更を除く既存機能にリグレッションが発生していないことを確認した。
