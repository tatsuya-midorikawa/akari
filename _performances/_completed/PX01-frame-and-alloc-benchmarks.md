# PX01: フレーム処理・レイアウト・アロケーション計測基盤の整備

- **ID**: PX01
- **優先度**: P1
- **規模**: S
- **依存**: F04
- **親**: [FW01](../../_features/_completed/FW01-wave1-phase2-3-features-and-windows-linux-backends.md)（Wave 1 のトレイン 1）
- **状態**: done
- **影響範囲**: `_bench/*.tz`, `_scripts/run-e2e.sh`

## 現状と計測値

- **計測環境**: Apple M3 (`Mac15,12`、`aarch64-apple-darwin`、8 コア、24 GiB / 25,769,803,776 バイト)、macOS 27.2.1（`26B131`）。
- **コンパイラ**: VS Code 拡張 `2026.1218.1` に同梱。`tsuzuri --version` は `2026.12.14+stable.1`、リリースコミットは `cf1488363924b128706d287a9e34a18048cc85c4`、SHA-256 は `0980ae1b6a735fe0046315155bef9dffb693eea3f5ea16ab5dccedac7ffd2eb3`。配布 ID は `2d1815eecb35`。`PATH="$HOME/.local/bin:$PATH"` のラッパーがこのバイナリを選ぶ。
- **変更前の対象**: 変更前の `main` は `a0cce62`（`feat: F07 timers and background effects`）。本体のソースは変更せず、`_bench/FrameBench.tz` だけを加えた状態で計測した。計測前に同じコンパイラの `sh _scripts/run-e2e.sh` も通過した。
- **再現・計測コマンド**: `tsuzuri bench . --samples 21 --allocs`（既定 `-O3`）。`tsuzuri build _examples/counter_ime -O3` は出力 `_examples/counter_ime/Main`（Mach-O arm64）のサイズも記録した。
- **計測日時・負荷**: 2026-12-19 14:09:00–14:09:08 JST。`uptime` の負荷平均は計測前 `26.96 / 26.07 / 19.05`、計測後 `26.99 / 26.10 / 19.14`（1 / 5 / 15 分）。親の変更前 E2E 完了後に、ほかのレーンのビルド・テストを止めて計測した。
- **変更前実測値**: 100 ノードのフレーム中央値は `41.529 us`、1,000 ノードは `375.096 us`。1,000 ノードでも最大値 `543.945 us` で、`2.0 ms` を超える処理はない。
- **ボトルネック原因**: 1,000 ノードでは `view` と `Flex.compute` を含む `layout` がフレームの大半を占める。`Primitive.compile` 単独は中央値 `13.255 us` だった。シェイピングや `SumTree` の要否は、このベンチでは判断しない。

## 目標と維持する不変条件

- **改善目標**: 100 ノードおよび 1,000 ノードのツリー構築・Flexbox レイアウト計算・`Scene` バッチ生成の 1 フレームあたり処理時間と `alloc_calls` / `alloc_bytes` を `tsuzuri bench --allocs` で再現計測できる状態にする。
- **変えてはならない挙動**: 既存の `Core`・`Layout`・`Scene` の公開 API と計算結果を変更しない。

## 実装手順

1. **ベンチマークモジュールの追加**
   - `_bench/FrameBench.tz` を作成し、100 ノード・1,000 ノードの `view` 構築、`Flex.compute`、`Primitive.compile` の `bench` 宣言を追加する。
   - 確認: `tsuzuri bench . --samples 11 --allocs` が終了コード `0` で実測値を出力する。
2. **ベースライン数値の記録**
   - 本チケットに初期ベースライン数値を記録し、2.0ms を超える処理があるか判定する。共有の [_performances/README.md](../README.md) は親の最後のコミットで更新する（FW01 D10）。
   - 確認: `sh _scripts/run-e2e.sh` が終了コード `0` を返す。

## 計測結果

21 サンプルの中央値・最小値・最大値と、1 反復あたりの `alloc_calls`・`alloc_bytes` です。数値は `tsuzuri bench` の出力そのままです。100 ノードの `view` と 1,000 ノードの `frame` は最大値が広がったため、負荷平均とあわせて読む必要があります。

| ベンチ | 中央値 (us) | 最小値 (us) | 最大値 (us) | `alloc_calls` | `alloc_bytes` |
| --- | ---: | ---: | ---: | ---: | ---: |
| `view 100` | 20.863 | 14.910 | 137.763 | 302 | 89,896 |
| `view 1000` | 171.855 | 144.920 | 235.874 | 3,002 | 896,296 |
| `layout 100` | 37.006 | 20.195 | 55.989 | 417 | 182,392 |
| `layout 1000` | 336.691 | 208.363 | 454.653 | 4,023 | 1,721,368 |
| `scene 100` | 1.920 | 1.587 | 2.572 | 10 | 18,848 |
| `scene 1000` | 13.255 | 9.868 | 17.950 | 16 | 155,040 |
| `frame 100` | 41.529 | 25.844 | 50.546 | 427 | 201,240 |
| `frame 1000` | 375.096 | 260.262 | 543.945 | 4,039 | 1,876,408 |

- `view`: ノード総数はルートを含めて 100 / 1,000。ルートの下にテキストと、背景色・固定寸法の空ボックスを交互に配置する。`view` はツリー構築と解放を含む。
- `layout`: `view` と `Flex.compute` を含む。`scene`: 実際の `Flex.compute` の結果を計測ループの外で作り、`Primitive.compile` だけを計測する。入力ノード・イベント・スクロールはなく、スロットは空なので、初期化で IME の借用を計測入力へ残さない。
- `frame`: `view`・`Flex.compute`・`Primitive.compile` を通す。`Flex.measure`・`Flex.advance` だけを使い、OS のフォントや描画バックエンドには依存しない。処理時間の中央値・最大値とも `2.0 ms` を超えない。
- 本体は変更していないので、変更後の値と差分は同じ。`alloc_calls` と `alloc_bytes` の増加は 0。
- `tsuzuri build _examples/counter_ime -O3`（14:04 JST、負荷平均 `27.49 / 26.60 / 17.05`）: `real 0.42 s`、`user 0.02 s`、`sys 0.02 s`、出力 `411,536 B`。同じ内容を出力先 `target/counter_ime_px01` に指定した別の実行（14:03 JST、負荷平均 `35.55 / 26.94 / 16.21`）は `real 12.13 s`、`user 9.81 s`、`sys 0.57 s`、出力 `411,536 B`。前者は後者のコンパイル後の再実行で、出力は同一。再現には `-o` を指定してもよい。

## 完了条件

- [x] `sh _scripts/check-api-style.sh`、`tsuzuri fmt --check .` および `tsuzuri fmt --check _examples/counter_ime` が終了コード `0` を返す。
- [x] `tsuzuri check Akari.tz --deny-warnings` および `tsuzuri check _examples/counter_ime --deny-warnings` が終了コード `0` を返す。
- [x] `tsuzuri bench . --samples 11 --allocs` と `tsuzuri bench . --samples 21 --allocs` が通過し、21 サンプルのベースライン結果がチケット内に記録されている。
- [x] 単体テスト（`-O0` および `-O3`）がすべて通過する。
- [x] `sh _scripts/run-e2e.sh` による E2E テストがすべて通過し、意図した仕様変更を除く既存機能にリグレッションが発生していないことを確認した。
