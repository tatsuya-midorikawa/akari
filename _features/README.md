# akari 機能実装チケット一覧

全チケット共通の記述ルール・E2E リグレッション確認ルール・完了条件テンプレートは [GUIDE.md](GUIDE.md) を参照してください。完了したチケット（`done`）は [_completed/](_completed/) に移動します。

- **状態**: `todo`（未着手）/ `doing`（実装中）/ `done`（完了）/ `blocked`（依存待ち）/ `rejected`（見送り）
- **優先度**: `P0`（Phase 1 最小縦断スライス）/ `P1`（Phase 2 基本対話・並行処理）/ `P2`（Phase 3 実用ウィジェット）/ `P3`（Phase 5 他 OS バックエンド）
- **規模**: `S`（1〜2 日）/ `M`（3〜5 日）/ `L`（1〜2 週）/ `XL`（Wave の親チケットだけ。子チケットの規模の合計）
- **ID**: `F`（機能）/ `FW`（Wave。実装単位の親チケット。その Wave の子チケットをすべて依存に持つ）

## Wave（実装単位の親チケット）

実装は Wave 単位で進めます。親チケットはその Wave の子チケットをすべて依存に持ち、次の Wave の子チケットは前の Wave の親チケットに依存させます。子チケットの行は下の Phase ごとの表と [_performances/README.md](../_performances/README.md) にあります。

| ID | チケット | 優先度 | 規模 | 依存 | 状態 |
| --- | --- | --- | --- | --- | --- |
| FW01 | [Wave 1: Phase 2・3 の機能を macOS で実装し、Windows・Linux のバックエンドへ広げる（`PX01`・`F05`〜`F16` の一括実装）](_completed/FW01-wave1-phase2-3-features-and-windows-linux-backends.md) | P1 | XL | PX01, F05〜F16 | done（F12〜F15 は環境待ち） |

## Phase 1: 最小縦断スライス（macOS カウンター＋日本語単行入力）

| ID | チケット | 優先度 | 規模 | 依存 | 状態 |
| --- | --- | --- | --- | --- | --- |
| F01 | [Core・純粋 Flexbox レイアウト・ヘッドレス Sim の実装](_completed/F01-core-layout-and-sim.md) | P0 | M | なし | done |
| F02 | [AppKit ウィンドウ管理と Metal Quad 描画の実装](_completed/F02-macos-window-and-metal-quad.md) | P0 | M | F01 | done |
| F03 | [CoreText グリフアトラスと Metal Sprite 描画の実装](_completed/F03-coretext-glyph-atlas-and-sprite.md) | P0 | M | F02 | done |
| F04 | [NSTextInputClient 日本語 IME と counter_ime サンプルの統合](_completed/F04-macos-ime-and-counter-app.md) | P0 | M | F03 | done |

## Phase 2: フォーカス・キーバインド・スクロール・並行副作用

| ID | チケット | 優先度 | 規模 | 依存 | 状態 |
| --- | --- | --- | --- | --- | --- |
| F05 | [FocusId フォーカス遷移・Capture/Bubble 伝播・キーバインド解決](_completed/F05-focus-and-key-dispatch.md) | P1 | M | F04 | done |
| F06 | [ContentMask 矩形クリップとマウスホイールスクロール](_completed/F06-clip-and-scroll.md) | P1 | M | F04 | done |
| F07 | [Effect.after タイマーと Effect.spawn バックグラウンド処理](_completed/F07-timers-and-worker-effects.md) | P1 | M | F04 | done |

## Phase 3: 実用ウィジェットと描画プリミティブの拡張

| ID | チケット | 優先度 | 規模 | 依存 | 状態 |
| --- | --- | --- | --- | --- | --- |
| F08 | [複数行 TextInput・範囲選択・システムクリップボード連携](_completed/F08-multiline-text-input-and-clipboard.md) | P2 | M | F05, F06 | done |
| F09 | [固定行高 UniformList 仮想スクロールと Anchored ポップオーバー配置](_completed/F09-uniform-list-and-anchored-overlay.md) | P2 | M | F06 | done |
| F10 | [Shadow・Underline・Path・画像 Sprite とアニメーション補間](_completed/F10-extended-scene-primitives-and-animation.md) | P2 | L | F03, F07 | done |

## Phase 5: マルチプラットフォーム展開（Windows / Linux）

> Phase 4 のキャッシュ最適化は [_performances/PX01](../_performances/_completed/PX01-frame-and-alloc-benchmarks.md) の計測結果に基づいて必要な施策のみ起票します。`F11` は Tsuzuri 本体のターゲット別ソース選択・条件付きコンパイル機能（`E31`・`E32`）を使います。

| ID | チケット | 優先度 | 規模 | 依存 | 状態 |
| --- | --- | --- | --- | --- | --- |
| F11 | [マルチプラットフォーム `[sources]` 分離・`@cfg` バックエンド接続・Windows E2E 基盤](_completed/F11-multiplatform-sources-and-backend-dispatch.md) | P2 | S | F04（＋Tsuzuri E31, E32） | done |
| F12 | [Win32 ウィンドウ管理・Direct3D 11 Quad / クリップ描画・メインスレッド通知の実装](F12-windows-win32-window-and-d3d11-quad.md) | P3 | M | F06, F07, F11 | blocked |
| F13 | [DirectWrite テキスト計測・グリフアトラスと Direct3D 11 Sprite 描画の実装](F13-windows-directwrite-glyph-atlas-and-sprite.md) | P3 | M | F12 | blocked |
| F14 | [Windows IMM32 日本語 IME・システムクリップボード・counter_ime 統合](F14-windows-imm32-ime-and-clipboard.md) | P3 | M | F05, F08, F13 | blocked |
| F15 | [Windows 拡張 Scene プリミティブ HLSL シェーダと VSync アニメーション対応](F15-windows-extended-primitives-and-animation.md) | P3 | M | F10, F13 | blocked |
| F16 | [Linux バックエンド（Wayland/X11・Vulkan・HarfBuzz/FreeType・text-input-v3）](_completed/F16-linux-wayland-vulkan-ime.md) | P3 | L | F05, F06, F07, F08, F10, F11 | done |

Windows の実 VM はロックされ、利用者が不在のためネイティブ E2E を再開できません。`F12` の実装は warm worktree に未コミットで保留し、`F13`〜`F15` は依存停止としています。再開条件は [FW01](_completed/FW01-wave1-phase2-3-features-and-windows-linux-backends.md) に記録しています。
