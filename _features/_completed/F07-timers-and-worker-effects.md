# F07: Effect.after タイマーと Effect.spawn バックグラウンド処理

- **ID**: F07
- **優先度**: P1
- **規模**: M
- **フェーズ**: Phase 2
- **依存**: F04
- **親**: [FW01](../FW01-wave1-phase2-3-features-and-windows-linux-backends.md)（Wave 1 のトレイン 1）
- **状態**: done
- **影響範囲**: `Runtime/*.tz`, `MacOS/*.tz`, `Sim/*.tz`, `Akari.tz`

## 目的

アプリケーションの副作用ハンドラ `run_effect` から利用できる遅延タイマー `Effect.after` と、`tzroutine` 上で重い同期計算や I/O を実行して結果をメインスレッドへ戻す `Effect.spawn` を提供します。

## 仕様

- OS バックエンドから注入するメインスレッドスケジューラ `PlatformScheduler`（`post :: Owned.Function<unit, unit> -> unit` および `after :: i64 -> Owned.Function<unit, unit> -> unit`）を `Runtime` に定義し、`Runtime` モジュール自体は macOS 専用の `MainThread` へ直接依存させない。
- `Effect.after :: Send<'msg> => i64 -> own 'msg -> ref RuntimeSink<'msg> -> unit`: 指定ミリ秒後に `PlatformScheduler.after`（macOS では `MainThread.after`、Windows では `SetTimer`、`Sim` では仮想クロック進行）でメッセージを配送する。
- `Effect.spawn :: Send<'msg> => own Owned.Function<Context, 'msg> -> ref RuntimeSink<'msg> -> Context`: `tzroutine` で処理を実行し、完了時に `PlatformScheduler.post`（macOS では `MainThread.post`、Windows では `PostMessageW`）でメッセージを配送する。
- ウィンドウ閉鎖または世代更新後に到着した遅延メッセージは `RuntimeSink` の世代番号照合で破棄し、実行中ジョブの `Context` はウィンドウ閉鎖時に一括キャンセルする。
- コンパイラの `Context` は `Context.cancel (ref ctx)` でキャンセルするハンドルであり、`Context.Cancel` 型は存在しない。`Effect.spawn` は `Context` を返し、`RuntimeSink` は共有ハンドルとして `ref` で渡す。
- `Effect.sink_notify` は配送後の UI 通知を追加できる。`Sim.advance` は仮想クロックを進め、満了時刻と登録順に処理する。
- `Sim.clock` が所有する仮想クロックを `Sim.scheduler` と `Sim.advance` に渡す。`Akari.run_effect` は副作用ハンドラへ `RuntimeSink` を注入し、ウィンドウ閉鎖時に世代を更新して全ジョブをキャンセルする。
- 仮想クロックは各タイマーの満了時刻へ進めてからコールバックを実行し、配送後の再描画はキーウィンドウに依存しない。
- `spawn` の具体化テストは `_scripts/test-effect.mjs` で `Sim` を含まない独立した一時プロジェクトに分離する。安定版コンパイラが具体化時に `Sim` の借用診断を誤検出するため、実装本体の回帰検証は分離して実行する。
- 独立テストではスケジューラが配送処理をキューへ登録した応答を待ってから仮想クロックを進め、ワーカーの完了通知と登録の順序差による不安定さを防ぐ。

## 実装手順

1. **世代番号付き `RuntimeSink`・`PlatformScheduler`・`Sim` 仮想クロックの実装**
   - `Sim.advance` でタイマー発火順序と世代破棄を決定論的に検証できるようにする。
   - 確認: `tsuzuri test . --filter "Effect"` が通過する。
2. **macOS バックエンド（`MainThread.after` / `MainThread.post`）と `tzroutine` の接続**
   - `MacOS` 側のスケジューラ実装を副作用ディスパッチャへ接続し、ウィンドウ閉鎖時の `Context` キャンセルを組み込む。
   - 確認: `sh _scripts/run-e2e.sh` が終了コード `0` を返す。

## テスト計画

- **単体テスト**: 複数タイマーの満了順発火、キャンセル済みジョブの結果破棄、ウィンドウ閉鎖後の遅延到着メッセージ無視を検証する。
- **E2E・リグレッション確認**: `sh _scripts/run-e2e.sh` でバックグラウンド `tzroutine` 完了からの UI 再描画と閉鎖時クリーンアップを実行し、既存機能にリグレッションがないことを確認する。

## 対象外

- OS イベントループを持たない WebAssembly ターゲット対応

## 完了条件

- [x] `tsuzuri fmt --check .` および `tsuzuri fmt --check _examples/counter_ime` が差分なしで終了コード `0` を返す。
- [x] `tsuzuri check Akari.tz --deny-warnings` および `tsuzuri check _examples/counter_ime --deny-warnings` が警告・エラーなしで終了コード `0` を返す。
- [x] 当該チケットの単体テスト（`-O0` および `-O3`）がすべて通過する。
- [x] `sh _scripts/run-e2e.sh` による E2E テストがすべて通過し、意図した仕様変更を除く既存機能にリグレッションが発生していないことを確認した。
- [x] [README.md](../../README.md) および[チケット一覧](../README.md)の記載が実装状態と一致している。
