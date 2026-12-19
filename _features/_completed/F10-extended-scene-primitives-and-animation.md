# F10: Shadow・Underline・Path・画像 Sprite とアニメーション補間

- **ID**: F10
- **優先度**: P2
- **規模**: L
- **フェーズ**: Phase 3
- **依存**: F03, F07
- **親**: [FW01](../FW01-wave1-phase2-3-features-and-windows-linux-backends.md)（Wave 1 のトレイン 2）
- **状態**: done
- **影響範囲**: `Core/*.tz`, `Scene/*.tz`, `MacOS/*.tz`, `Runtime/*.tz`

## 目的

ドロップシャドウ `Shadow`、実線・波線 `Underline`、ベクタ図形 `Path`、カラー画像 `PolychromeSprite`、および Reduced Motion 設定を尊重する時間ベース補間アニメーションを追加します。

## 仕様

- `Shadow`: ぼかし半径・オフセット・角丸半径を持つ解析的ガウス SDF シェーダで描画する。
- `Underline`: IME の変換対象文節強調や構文診断表示に使える実線・波線シェーダを提供する。
- `PolychromeSprite`: RGBA 画像をアトラステクスチャへ登録して描画する。
- `Animation`: 継続時間・イージング関数（Linear, EaseInOutCubic 等）・反復指定を受け取り、アニメーション進行中のウィンドウのみ次 VSync フレームを要求する。

## 実装手順

1. **`Scene` プリミティブ追加と Metal シェーダ拡張**
   - `Shadow`・`Underline`・カラー `Sprite`・`Path` のインスタンス構造体とシェーダを追加する。
   - 確認: オフスクリーン描画で各プリミティブのピクセル出力を検証するテストが通過する。
2. **VSync フレームスケジューリングとアニメーション補間の実装**
   - OS の視差効果・アニメーション減衰設定を確認し、有効時は最終状態へ即時遷移させる。
   - 確認: `sh _scripts/run-e2e.sh` が終了コード `0` を返す。

## テスト計画

- **単体テスト**: イージング関数の境界値（`t = 0.0`, `0.5`, `1.0`）、Reduced Motion 有効時の即時完了、各プリミティブのバッチ生成順を検証する。
- **E2E・リグレッション確認**: `sh _scripts/run-e2e.sh` で新規プリミティブのオフスクリーン GPU 描画ピクセル検証を実行し、既存の `Quad`・グリフ `Sprite` 描画にリグレッションがないことを確認する。

## 対象外

- 外部動画デコーダ用のゼロコピー `Surface` 合成

## 完了条件

- [x] `tsuzuri fmt --check .` および `tsuzuri fmt --check _examples/counter_ime` が差分なしで終了コード `0` を返す。
- [x] `tsuzuri check Akari.tz --deny-warnings` および `tsuzuri check _examples/counter_ime --deny-warnings` が警告・エラーなしで終了コード `0` を返す。
- [x] 当該チケットの単体テスト（`-O0` および `-O3`）がすべて通過する。
- [x] `sh _scripts/run-e2e.sh` による E2E テストがすべて通過し、意図した仕様変更を除く既存機能にリグレッションが発生していないことを確認した。
- [x] [README.md](../../README.md) および[チケット一覧](../README.md)の記載が実装状態と一致している。
