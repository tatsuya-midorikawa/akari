# akari (灯り)

**akari (灯り)** は、Tsuzuri 言語向けの関数型デスクトップ UI フレームワークです。Tsuzuri の静的純粋性検査（`pure def`）・所有権・パイプライン演算子 `|>` に合わせた API を提供します。

## 特徴

- **純粋関数による状態遷移とビュー構築**: アプリケーションの `init`・`update`・`view` を `pure def` として記述できます。
- **C ラッパー不要のネイティブ GPU / OS 連携**: Tsuzuri の `extern class`・`extern class export`・`@c_layout` を用いて、AppKit・Metal・CoreText・`NSTextInputClient` を Tsuzuri コードのみで接続しています。
- **日本語 IME 対応**: UTF-16 ベースの `string` と `NSTextInputClient` の同期プロトコルにより、かな漢字変換の未確定下線・変換候補ウィンドウ位置決め・絵文字サロゲートペア編集を処理します。
- **ヘッドレス検証と実 GPU E2E テスト**: OS ウィンドウを開かない決定論的シミュレータ `Sim` と、実 Metal テクスチャ読み戻しおよび実 `NSWindow` 上での E2E スモーク検証を備えています。
- **フォーカス・キー・スクロール**: `FocusId` によるフォーカス保持、Tab 移動、Capture / Bubble キー伝播、矩形クリップ、スクロール位置の保持を提供します。
- **タイマーとバックグラウンド処理**: `Effect.after` と `Effect.spawn` で遅延メッセージとバックグラウンド処理結果をメインスレッドへ配送します。
- **複数行入力・仮想リスト・ポップオーバー**: 書記素を分割しない範囲選択とクリップボード、固定行高 `UniformList`、前面の `Anchored` を提供します。
- **拡張描画・アニメーション**: `Shadow`・`Underline`・`Path`・RGBA 画像と、Reduced Motion を尊重する補間を提供します。
- **Linux バックエンド**: Wayland / X11、Vulkan、Fontconfig・HarfBuzz・FreeType、日本語 IME とクリップボードに対応します。
- **Windows バックエンド**: Win32（Per-Monitor DPI v2・`WHEEL_DELTA` 正規化・`WM_APP + 1` / `SetTimer` スケジューラ・動的カーソル・マルチクリック範囲選択・フォーカス喪失時クリーンアップ・DWM ダークタイトルバー・`WindowOptions` サイズ制約 / リサイズ可否・アプリケーションアイコン）、Direct3D 11（Flip Model スワップチェーン・デバイスロスト復旧・最小化保護・HLSL `Quad` / `Sprite` / `Shadow` / `Underline` / `Path` / RGBA 画像アトラス・WARP フォールバック）、DirectWrite / Direct2D（システム UI フォント解決・ロケール追従・HiDPI グリフ原点整合）、IMM32 日本語 IME（文節下線・候補ウィンドウ位置追従・`WM_IME_REQUEST` 再変換 / 周辺文取得・`HIMC` 有効化制御）、拡張仮想キー / AltGr 判定 / 単語・行単位ナビゲーション、`CF_UNICODETEXT` クリップボード、DXGI VSync（`Present(1, 0)`）、`SPI_GETCLIENTAREAANIMATION` Reduced Motion 連携、および GitHub Actions Windows CI に対応します。

## ディレクトリ構成

- `Akari.tz` / `Core/`: 幾何型・色・`Style`・宣言的 UI ツリー `Node<'msg>`（`Node.map` 対応）
- `Layout/`: 純粋 Flexbox レイアウト計算
- `Scene/`: GPU 転送用 `@c_layout` インスタンス（`QuadInstance` / `SpriteInstance`）生成
- `Runtime/`: UTF-16 `ImeState`、MVU セッション管理、フォーカス・スクロール・副作用
- `MacOS/`: AppKit ウィンドウ・Metal シェーダ / グリフアトラス・CoreText・`NSTextInputClient` 実装
- `Windows/`: Win32・Direct3D 11・DirectWrite・IMM32・`CF_UNICODETEXT` クリップボード・DXGI VSync / Reduced Motion 実装
- `Linux/`: Wayland / X11・Vulkan・HarfBuzz / FreeType・`text-input-v3` 実装
- `Sim/`: ヘッドレス UI シミュレータ
- `_bench/`: 100・1,000 ノードのフレーム処理・確保のベンチマーク
- `_examples/counter_ime/`: カウンターと日本語入力のサンプルアプリケーション
- `_scripts/`: API・スタイル検査および E2E 検証スクリプト
- `_features/` / `_performances/`: 機能実装チケットと性能改善チケット（運用ルールは [_features/GUIDE.md](_features/GUIDE.md)・[_performances/GUIDE.md](_performances/GUIDE.md) を参照）
- `AGENTS.md`: 公開 API 設計規約・Tsuzuri コーディングスタイル規約（Linux kernel coding style 適合版 / D-59・D-70・D-71）

## パッケージ利用（`.tzlib`）

GitHub Releases で配布している `.tzlib` を、`Tsuzuri.toml` の `[dependencies]` に指定して利用できます。

```toml
[dependencies]
akari = { tzlib = "https://github.com/tatsuya-midorikawa/akari/releases/download/v2026.1231.1/akari-2026.1231.1.tzlib", sha256 = "0e44b3114ac7e636c6150e04af1d8c3fbc7920c9b472a380c2bbc58eadda06a2", capabilities = ["ffi", "time"] }
```

設定後に `tsuzuri fetch .` を実行すると、`Tsuzuri.lock` とローカルパッケージストアへ取得されます。

## ビルド・起動・E2E テスト

Tsuzuri の `E31`（`[sources]`）と `E32`（`@cfg`）以降が必要です。Wave 1 の検証には、VS Code 拡張 `2026.1218.1` に同梱された `cf1488363924b128706d287a9e34a18048cc85c4` のコンパイラを使いました。Linux の実行には Wayland `text-input-v3` 対応の SDL2（検証は 2.32.70）、Wayland または X11、Vulkan、Fontconfig・HarfBuzz・FreeType、GIO・zlib、日本語フォント（Noto CJK）を用意してください。

```sh
# 公開 API 規約・全 .tz フォーマット検査のみ実行
sh _scripts/check-api-style.sh

# フォーマット・API 規約検査・静的検査・単体テスト(-O0/-O3)・E2E スモーク検証の一括実行
sh _scripts/run-e2e.sh

# ライブラリを .tzlib として出力
tsuzuri build . --emit tzlib -o target/akari.tzlib

# サンプルアプリの対話ウィンドウ起動 (macOS Apple Silicon)
tsuzuri run _examples/counter_ime

# フレーム・レイアウト・確保のベンチマーク
tsuzuri bench . --samples 21 --allocs

# コンソールを開かずに起動する macOS アプリバンドル
tsuzuri build _examples/counter_ime --emit app -o target/counter_ime.app
open target/counter_ime.app
```

通常の `tsuzuri build` は単体の実行ファイルを出力します。Finder で `Main` を開くとターミナルが起動し、そのウィンドウを閉じるとアプリも終了します。GUI だけで起動するには、`--emit app` で作成した `.app` を Finder または `open` で開いてください。`--emit app` に対応する Tsuzuri が必要です。

Windows（`x86_64-pc-windows-msvc` / `aarch64-pc-windows-msvc`）では、PowerShell から次を実行してフォーマット・静的検査・単体テスト（`-O0` / `-O3`）・`_examples/counter_ime --e2e-smoke`・macOS クロスチェックを検証します。

```powershell
pwsh -File _scripts/run-e2e.ps1
```
