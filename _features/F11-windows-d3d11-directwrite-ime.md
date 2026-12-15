# F11: Windows バックエンド（Win32・Direct3D 11・DirectWrite・IMM32/TSF）

- **ID**: F11
- **優先度**: P3
- **規模**: L
- **フェーズ**: Phase 5
- **依存**: F05, F06, F07
- **状態**: todo
- **影響範囲**: `Windows/*.tz`, `Runtime/*.tz`, `Akari.tz`, `scripts/run-e2e.sh`

## 目的

`Core`・`Layout`・`Scene`・`Sim` の公開 API と `@c_layout` バッチ構造を変更せずに、Windows（`x86_64-pc-windows-msvc` / `aarch64-pc-windows-msvc`）上で動作するウィンドウ・Direct3D 11 描画・DirectWrite テキスト・日本語 IME バックエンドを実装します。

## 仕様

- Win32 の `CreateWindowExW`・Per-Monitor DPI v2・メッセージループと、`PostMessageW` によるワーカースレッドからのメインスレッド通知を実装する。
- Direct3D 11 で `QuadInstance` / `SpriteInstance` 等を描画する HLSL シェーダとオフスクリーンテクスチャ読み戻しを実装する。
- DirectWrite でシステムフォント・日本語フォールバック計測とグリフラスタライズを実装し、IMM32 / TSF のコンポジションメッセージ（空コンポジション通知を含む）と候補ウィンドウ座標設定を接続する。

## 実装手順

1. **Direct3D 11 オフスクリーンレンダラと DirectWrite 計測・アトラスの実装**
   - macOS 版と同一の `Scene` 入力から描画ピクセルを検証する。
   - 確認: Windows 環境での `tsuzuri test . --filter "Windows"` が通過する。
2. **Win32 ウィンドウ・入力・日本語 IME・メインスレッド通知の統合**
   - `examples/counter_ime` がコード変更なしで Windows 上でビルド・動作することを確認する。
   - 確認: Windows と macOS の双方で `sh scripts/run-e2e.sh` が終了コード `0` を返す。

## テスト計画

- **単体テスト**: DPI スケール変換、Win32 仮想キーコード変換、空コンポジション時の未確定解除を検証する。
- **E2E・リグレッション確認**: Windows 実機または CI ランナーでオフスクリーン GPU 描画と `examples/counter_ime --e2e-smoke` を実行し、macOS 側の E2E にもリグレッションがないことを確認する。

## 対象外

- DirectComposition 透過ウィンドウ効果

## 完了条件

- [ ] `tsuzuri fmt --check .` および `tsuzuri fmt --check examples/counter_ime` が差分なしで終了コード `0` を返す。
- [ ] Windows および macOS ターゲットで `tsuzuri check` が警告・エラーなしで終了コード `0` を返す。
- [ ] 当該チケットの単体テスト（`-O0` および `-O3`）がすべて通過する。
- [ ] `sh scripts/run-e2e.sh` による E2E テストがすべて通過し、意図した仕様変更を除く既存機能にリグレッションが発生していないことを確認した。
- [ ] [README.md](../README.md) およびチケット一覧の記載が実装状態と一致している。
