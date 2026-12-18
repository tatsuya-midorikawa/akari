# F06: ContentMask 矩形クリップとマウスホイールスクロール

- **ID**: F06
- **優先度**: P1
- **規模**: M
- **フェーズ**: Phase 2
- **依存**: F04
- **親**: [FW01](../FW01-wave1-phase2-3-features-and-windows-linux-backends.md)（Wave 1 のトレイン 1）
- **状態**: done
- **影響範囲**: `Core/*.tz`, `Layout/*.tz`, `Scene/*.tz`, `Runtime/*.tz`, `MacOS/*.tz`, `Sim/*.tz`

## 目的

親要素の領域からはみ出す子要素を矩形マスク `ContentMask` でクリップし、マウスホイールおよびトラックパッドによる縦横スクロールとスクロール位置のフレーム間保持を実現します。

## 仕様

- ネストしたスクロール領域では親子の `ContentMask` の交差矩形を計算し、`QuadInstance` と `SpriteInstance` のシェーダ（または Metal シザー矩形）で領域外ピクセルを切り捨てる。
- ヒットテスト時にクリップ領域外の要素を除外し、`HitboxBehavior`（`Normal` / `BlockMouse` / `BlockMouseExceptScroll`）に従って背面要素へのマウス・スクロール透過を制御する。
- スクロールオフセットは要素識別子をキーにランタイムがフレーム間で保持し、コンテンツ長の上限・下限（`0.0 ..= max_scroll`）にクランプする。
- `Geom.intersect` は交差が空の場合も空の `Geom.Bounds` を返す。`Primitive.ContentMask` は負の幅をマスクなし、0 の幅または高さを空マスクとして表す。
- 実装のレイアウト型は `Flex.Layout` であり、`Flex.compute_scroll`、`Flex.hit`、`Flex.wheel`、`Flex.sync` がスクロール状態と対話処理に接続する。状態は `Scroll.State`、ヒットボックス設定は `Scroll.HitboxBehavior` とする。
- `Node.mask` はコンテナのクリップとスクロールを有効にし、`Node.hitbox` は透過設定を変更する。`MacOS::ScrollWheel` は AppKit のウィンドウ下原点座標とホイール差分を論理座標へ変換し、`Sim.scroll` と `WindowApp` の `scrollWheel:` に接続する。
- ブロッカーは背面要素へのクリック・フォーカスを止めるが、子孫は優先する。ホイール差分は現在の上限へ旧位置をクランプしてから適用し、IME の文字座標を無効化する。
- クリックを消費する非対話コンテナも背面入力へのフォーカスを止める。スクロール範囲は配置後の寸法から計算し、空背景のクリックはボタンフォーカスを解除する。
- 非マスク子孫のはみ出しは祖先のスクロール範囲へ伝播し、ネストしたマスクで止める。Metal のオフスクリーン描画はターゲットとビューポートの横縦比率でクリップを変換する。

## 実装手順

1. **`ContentMask` 交差計算とシェーダクリップの実装**
   - `Scene` の各インスタンスへクリップ矩形を持たせ、フラグメントシェーダで領域外を破棄する。
   - 確認: オフスクリーン描画ではみ出し領域のピクセルが描画されないことをテストで確認する。
2. **ホイールイベント処理とスクロール状態保持の実装**
   - AppKit の `scrollWheel:` と `Sim.scroll` を追加し、スクロール後のヒットテスト座標変換を統合する。
   - 確認: `sh _scripts/run-e2e.sh` が終了コード `0` を返す。

## テスト計画

- **単体テスト**: 親子クリップ矩形の交差計算、スクロール量のクランプ、スクロール後のヒットテスト座標判定を検証する。
- **E2E・リグレッション確認**: `sh _scripts/run-e2e.sh` でクリップ境界外の非描画ピクセル検査とスクロール後のボタンクリック動作を確認し、既存描画にリグレッションがないことを確認する。

## 対象外

- 1 万行以上の仮想スクロール（`F09` で実装）

## 完了条件

- [x] `tsuzuri fmt --check .` および `tsuzuri fmt --check _examples/counter_ime` が差分なしで終了コード `0` を返す。
- [x] `tsuzuri check Akari.tz --deny-warnings` および `tsuzuri check _examples/counter_ime --deny-warnings` が警告・エラーなしで終了コード `0` を返す。
- [x] 当該チケットの単体テスト（`-O0` および `-O3`）がすべて通過する。
- [x] `sh _scripts/run-e2e.sh` による E2E テストがすべて通過し、意図した仕様変更を除く既存機能にリグレッションが発生していないことを確認した。
- [x] [README.md](../../README.md) および[チケット一覧](../README.md)の記載が実装状態と一致している。
