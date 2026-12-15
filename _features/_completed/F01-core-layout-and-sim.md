# F01: Core・純粋 Flexbox レイアウト・ヘッドレス Sim の実装

- **ID**: F01
- **優先度**: P0
- **規模**: M
- **フェーズ**: Phase 1
- **依存**: なし
- **状態**: done
- **影響範囲**: `Tsuzuri.toml`, `Akari.tz`, `Core/*.tz`, `Layout/*.tz`, `Scene/*.tz`, `Sim/*.tz`, `examples/counter_ime/*`, `scripts/run-e2e.sh`

## 目的

利用者が `init`・`update`・`view` を `pure def` で記述し、パイプライン `|>` と配列リテラル `[...]` で UI ツリー `Node<'msg>` を構築できるようにします。あわせて OS ウィンドウを起動せずにレイアウト座標・描画プリミティブ生成・クリックおよび文字入力ディスパッチを検証するヘッドレスシミュレータ `Sim` を提供します。

## 仕様

- **幾何・色・スタイル（`Core`）**
  - `Point { x: f64, y: f64 }`、`Size { width: f64, height: f64 }`、`Bounds { origin: Point, size: Size }`、`Edges { top: f64, right: f64, bottom: f64, left: f64 }`、`Color`（RGBA `f32`）を提供する。
  - `Direction`（`Row | Column`）、`Style`（幅・高さ・`flex_grow`・`padding`・`gap`・背景色・枠線色・枠線幅・角丸半径・文字色・フォントサイズ）とパイプライン更新関数を提供する。
- **関数型 UI ツリー（`Core::Node`）**
  - 再帰レイアウト制約（`E1010`）を満たす `union Node<'msg>`（`Empty`・`Text`・`Box`・`TextInput`）を定義する。
  - イベント `Event<'msg>` は `Click of 'msg` と `Input of pure (string -> 'msg)` を持ち、子コンポーネントのメッセージ型を変換する `Node.map :: own (pure ('a -> 'b)) -> own Node<'a> -> Node<'b>` を提供する。
- **純粋 Flexbox レイアウトと Scene 生成（`Layout` / `Scene`）**
  - `Layout.compute` はテキスト計測関数とルート `Size` を受け取り、各ノードの確定 `Bounds`・ヒットボックス・テキスト配置情報を含む `LayoutTree` を計算する。
  - `Scene.from_layout` は `LayoutTree` から `@c_layout` 互換の `QuadInstance` 配列とテキスト描画コマンド列を生成する。
- **ヘッドレス検証ランナー（`Sim`）**
  - `Sim.click_at`（前面優先ヒットテストによる `Click` 発火）と `Sim.input_text`（フォーカス中または指定入力欄への `Input` 発火・UTF-16 未確定文字列状態遷移）を純粋または決定論的関数として提供する。

## 実装手順

1. **マニフェストと E2E スクリプトの初期化**
   - ルートの `Tsuzuri.toml`、`examples/counter_ime/Tsuzuri.toml`、および `scripts/run-e2e.sh` を作成する。
   - 確認: `tsuzuri check Akari.tz --deny-warnings` が終了コード `0` を返す。
2. **`Core`・`Layout`・`Scene` モジュールの実装**
   - 幾何型、色、`Style`、`Node<'msg>`、`Node.map`、縦横 Flexbox ソルバ、`QuadInstance` 変換を実装する。
   - 確認: `tsuzuri test . --filter "Core"` および `tsuzuri test . --filter "Layout"` が通過する。
3. **`Sim` ヘッドレスランナーと E2E スモークの実装**
   - クリック座標からのメッセージ発火、テキスト入力、IME 未確定状態（UTF-16 範囲）のシミュレーションを実装し、`examples/counter_ime` から呼び出すテストを追加する。
   - 確認: `sh scripts/run-e2e.sh` が終了コード `0` を返す。

## テスト計画

- **単体テスト**: `Style` パイプライン合成、縦横 `Flex`（`padding`・`gap`・`flex_grow`・固定サイズ混在）の座標計算、`Node.map` による親子メッセージ変換、UTF-16 サロゲートペア（絵文字）を含む文字長計算を検証する。
- **E2E・リグレッション確認**: `sh scripts/run-e2e.sh` でルートパッケージの `-O0` / `-O3` 全テスト、`examples/counter_ime` のテストおよび実行バイナリを走らせ、全件通過を確認する。

## 対象外

- 実 OS ウィンドウ生成と Metal GPU 描画（`F02` で実装）
- CoreText による実フォントグリフ描画（`F03` で実装）
- `NSTextInputClient` の実 OS イベントループ統合（`F04` で実装）

## 完了条件

- [x] `tsuzuri fmt --check .` および `tsuzuri fmt --check examples/counter_ime` が差分なしで終了コード `0` を返す。
- [x] `tsuzuri check Akari.tz --deny-warnings` および `tsuzuri check examples/counter_ime --deny-warnings` が警告・エラーなしで終了コード `0` を返す。
- [x] 当該チケットの単体テスト（`-O0` および `-O3`）がすべて通過する。
- [x] `sh scripts/run-e2e.sh` による E2E テストがすべて通過し、意図した仕様変更を除く既存機能にリグレッションが発生していないことを確認した。
- [x] [README.md](../README.md) およびチケット一覧の記載が実装状態と一致している。
