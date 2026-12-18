# F16: Linux バックエンド（Wayland/X11・Vulkan・HarfBuzz/FreeType・text-input-v3）

- **ID**: F16
- **優先度**: P3
- **規模**: L
- **フェーズ**: Phase 5
- **依存**: F05, F06, F07, F08, F10, F11
- **親**: [FW01](FW01-wave1-phase2-3-features-and-windows-linux-backends.md)（Wave 1 のトレイン 4）
- **状態**: todo
- **影響範囲**: `Linux/*.tz`, `Runtime/*.tz`, `Akari.tz`, `_scripts/run-e2e.sh`

## 目的

Linux（`x86_64-unknown-linux-gnu` / `aarch64-unknown-linux-gnu`）上で Wayland（`xdg-shell` / `zwp_text_input_v3`）および X11 フォールバック、Vulkan レンダラ、Fontconfig + HarfBuzz + FreeType テキスト描画を実装します。

## 仕様

- `poll` + `eventfd` により、Wayland / X11 ソケット監視と `F07` の `PlatformScheduler`（バックグラウンド `tzroutine` からのメインスレッド起床およびタイマー満了）を単一イベントループへ統合する。
- Vulkan で `Scene` の `@c_layout` インスタンスバッファ（`Quad`・`Sprite`・`ContentMask`・`F10` 拡張プリミティブ）とグリフアトラスを描画し、オフスクリーンイメージからのピクセル読み戻しにも対応する。
- `zwp_text_input_v3`（X11 時は XIM）の UTF-8 バイトオフセットと `akari` 内部の UTF-16 `string` オフセットを境界で相互変換し、日本語変換候補ウィンドウ矩形（`set_cursor_rectangle`）およびクリップボード連携を接続する。

## 実装手順

1. **Vulkan オフスクリーンレンダラと Fontconfig / HarfBuzz / FreeType アトラスの実装**
   - ヘッドレス Vulkan デバイス（Lavapipe ソフトウェア実装を含む）で `Quad`・拡張プリミティブ・日本語グリフ `Sprite` の描画ピクセルを検証する。
   - 確認: Linux 環境での `tsuzuri test . --filter "Linux"` が通過する。
2. **Wayland / X11 ウィンドウ・`text-input-v3`・クリップボード・`eventfd` ループの統合**
   - UTF-8 / UTF-16 オフセット境界変換を組み込み、`_examples/counter_ime` を動作させる。
   - 確認: Linux・macOS の `sh _scripts/run-e2e.sh` および Windows の `pwsh -File _scripts/run-e2e.ps1` が終了コード `0` を返す。

## テスト計画

- **単体テスト**: `text-input-v3` 向けの UTF-8 バイト位置と UTF-16 コード単位位置の双方向変換（ASCII・日本語 3 バイト文字・4 バイト絵文字混在）を検証する。
- **E2E・リグレッション確認**: ヘッドレス Vulkan 描画および `_examples/counter_ime --e2e-smoke` を実行し、他プラットフォームと共通コアにリグレッションがないことを確認する。

## 対象外

- クライアントサイド装飾のカスタムテーマシステム

## 完了条件

- [ ] `tsuzuri fmt --check .` および `tsuzuri fmt --check _examples/counter_ime` が差分なしで終了コード `0` を返す。
- [ ] Linux・Windows・macOS の各ターゲットで `tsuzuri check Akari.tz --deny-warnings` および `tsuzuri check _examples/counter_ime --deny-warnings` が警告・エラーなしで終了コード `0` を返す。
- [ ] 当該チケットの単体テスト（`-O0` および `-O3`）がすべて通過する。
- [ ] `sh _scripts/run-e2e.sh` による E2E テストがすべて通過し、意図した仕様変更を除く既存機能にリグレッションが発生していないことを確認した。
- [ ] [README.md](../README.md) およびチケット一覧の記載が実装状態と一致している。
