# F16: Linux バックエンド（Wayland/X11・Vulkan・HarfBuzz/FreeType・text-input-v3）

- **ID**: F16
- **優先度**: P3
- **規模**: L
- **フェーズ**: Phase 5
- **依存**: F05, F06, F07, F08, F10, F11
- **親**: [FW01](../FW01-wave1-phase2-3-features-and-windows-linux-backends.md)（Wave 1 のトレイン 4）
- **状態**: done
- **影響範囲**: `Linux/*.tz`, `Runtime/*.tz`, `Akari.tz`, `_scripts/run-e2e.sh`

## 目的

Linux（`x86_64-unknown-linux-gnu` / `aarch64-unknown-linux-gnu`）上で Wayland（`xdg-shell` / `zwp_text_input_v3`）および X11 フォールバック、Vulkan レンダラ、Fontconfig + HarfBuzz + FreeType テキスト描画を実装します。

## 仕様

- `poll` + `eventfd` により、Wayland / X11 ソケット監視と `F07` の `PlatformScheduler`（バックグラウンド `tzroutine` からのメインスレッド起床およびタイマー満了）を単一イベントループへ統合する。
- `PlatformScheduler` のコールバックはキューの所有者を保持し、元のスケジューラを消費した後も配送できる。
- Vulkan で `Scene` の `@c_layout` インスタンスバッファ（`Quad`・`Sprite`・`ContentMask`・`F10` 拡張プリミティブ）とグリフアトラスを描画し、オフスクリーンイメージからのピクセル読み戻しにも対応する。
- `SceneBatch.layers` の Quad・Text 件数で描画順を保持し、通常層と前面層を交互に描画する。
- 計算と表示を同じキューファミリで処理し、FIFO 表示モードを優先する。スワップチェーンの期限切れでは再作成して再描画する。
- 表示用キューはグラフィックス・計算・表示面を同時に対応し、オフスクリーンでは計算専用キューも使う。
- 表示画像取得のフェンスは再利用し、成功時は完了まで待つ。タイムアウト時はフェンスを破棄せず、次の描画で再試行する。
- テキストと画像は同じアトラスの配列ページへ配置し、600×600 の画像を 2 枚同時に描画できる。画像の色には tint のアルファも適用する。
- Fontconfig の `index` を `FT_New_Face` へ渡し、FreeType の 1・2・4 ビット圧縮グリフを行幅に応じて展開する。
- `zwp_text_input_v3`（X11 時は XIM）の UTF-8 バイトオフセットと `akari` 内部の UTF-16 `string` オフセットを境界で相互変換し、日本語変換候補ウィンドウ矩形（`set_cursor_rectangle`）およびクリップボード連携を接続する。
- SDL2 2.32.70 で検証した薄いネイティブブリッジを使い、ウィンドウ、Wayland `text-input-v3` / X11 XIM、クリップボード、Vulkan 表示面を取得する。Wayland の `text-input-v3` に対応したビルドを要する。表示ソケットは `SDL_GetWindowWMInfo` から `wl_display_get_fd` または `XConnectionNumber` で取得し、`poll` と `eventfd` を `akari` 側で駆動する。
- SDL2 は `text-input-v3` の UTF-8 バイト位置を Unicode スカラー位置へ正規化する。`Utf8.scalar` でバイト位置へ戻してから `Utf8.to16` へ渡す。`Utf8.to8` は逆方向の UTF-16 からバイトへの変換を提供する。
- キー操作・ドラッグ・スクロール・リサイズ後のレイアウト同期時に IME 矩形を更新する。処理済みキーに対応するテキスト入力だけを抑止し、IME の確定入力は保持する。ホイールは SDL の精密な小数差分を保持する。
- SDL の文字・数字・記号・ナビゲーションキーを共通キーコードへ変換し、クリックとドラッグで折り返し境界の前後位置を保持する。
- 処理済みキーのテキスト判定には SDL の翻訳済みキーコードと Caps Lock 状態を使い、IME の確定入力とは区別する。
- Reduced Motion は GIO の `org.gnome.desktop.interface` / `enable-animations` を読む。スキーマまたはキーがなければ無効（アニメーション有効）とし、`AKARI_REDUCED_MOTION=1|true|yes` または `0|false|no` を明示上書きとして使う。
- Vulkan の計算シェーダは `Linux/Scene.comp` から生成した SPIR-V を zlib 圧縮して埋め込む。オフスクリーンは BGRA8 のバイト順へ読み戻し、表示面が BGRA8 のときは Vulkan の blit で RGBA8 から変換する。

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
- **Linux 環境**: Wayland・X11・Vulkan・Fontconfig・HarfBuzz・FreeType・SDL2・GIO・zlib を使う。日本語 E2E には Noto CJK を用意する。Tsuzuri 2026.1218.1 の同梱 Zig リンカが multiarch ライブラリを見つけられない Linux では、同じ版の `clang-21` を `TSUZURI_CLANG` に指定する。`_scripts/run-e2e.sh` は `clang-21` または `clang` を自動検出する。
- **実行例**: Sway の `text-input-v3` は `XDG_RUNTIME_DIR=<runtime> WAYLAND_DISPLAY=<socket> SDL_VIDEODRIVER=wayland`、X11 は `DISPLAY=:99 SDL_VIDEODRIVER=x11` で検証した。両方を設定すると `_scripts/run-e2e.sh` が Wayland と X11 の順で実プロセス E2E を実行する。
- **ヘッドレス E2E**: Linux で表示環境が未設定なら、利用側の単体テストより前に `xvfb-run` で X11 を起動する。

## 対象外

- クライアントサイド装飾のカスタムテーマシステム

## 完了条件

- [x] `tsuzuri fmt --check .` および `tsuzuri fmt --check _examples/counter_ime` が差分なしで終了コード `0` を返す。
- [x] Linux・Windows・macOS の各ターゲットで `tsuzuri check Akari.tz --deny-warnings` および `tsuzuri check _examples/counter_ime --deny-warnings` が警告・エラーなしで終了コード `0` を返す。
- [x] 当該チケットの単体テスト（`-O0` および `-O3`）がすべて通過する。
- [x] `sh _scripts/run-e2e.sh` による E2E テストがすべて通過し、意図した仕様変更を除く既存機能にリグレッションが発生していないことを確認した。Linux は Sway（`text-input-v3`）と Xvfb（X11）の両方で実プロセスを実行した。
- [x] [README.md](../../README.md) および[チケット一覧](../README.md)の記載が実装状態と一致している。共有 README の更新は親が担当する。
