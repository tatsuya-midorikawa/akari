# FW01: Wave 1: Phase 2・3 の機能（フォーカス・スクロール・タイマー・複数行入力・仮想リスト・拡張描画）を macOS で実装し、Windows・Linux のバックエンドへ広げる（`PX01`・`F05`〜`F16` の一括実装）

| 項目 | 内容 |
| --- | --- |
| ID | FW01 |
| 分類 | Wave（実装単位の親チケット。起票時に `_features/` と `_performances/` に残っていたチケット 13 件を束ねる Wave 1。機能 12 件と計測 1 件） |
| 優先度 | P1（子チケットは P1 が 4 件、P2 が 4 件、P3 が 5 件。最初に実装する `PX01` と Phase 2 の 3 件が P1） |
| 規模 | XL（子チケット 13 件：`PX01` S・`F05` M・`F06` M・`F07` M・`F08` M・`F09` M・`F10` L・`F11` S・`F12` M・`F13` M・`F14` M・`F15` M・`F16` L。macOS・Windows・Linux の 3 つの環境を使い、トレインは 4 本） |
| フェーズ | Phase 2・Phase 3・Phase 5（`PX01` は Phase 4 のキャッシュ最適化の要否を決める計測） |
| 依存 | [F04](F04-macos-ime-and-counter-app.md)（done）, [PX01](../../_performances/_completed/PX01-frame-and-alloc-benchmarks.md), [F05](F05-focus-and-key-dispatch.md), [F06](F06-clip-and-scroll.md), [F07](F07-timers-and-worker-effects.md), [F08](F08-multiline-text-input-and-clipboard.md), [F09](F09-uniform-list-and-anchored-overlay.md), [F10](F10-extended-scene-primitives-and-animation.md), [F11](F11-multiplatform-sources-and-backend-dispatch.md), [F16](F16-linux-wayland-vulkan-ime.md) |
| 後続 | – |
| 関連 | Tsuzuri の `PW05`（Wave 5。`[sources]`（`E31`）と `@cfg`（`E32`）を入れた。`F11` の前提）, Tsuzuri の `GA43`（ホストと違うターゲットの `-O0` の `build`・`test` が知識グラフを書き換える。未完了。D5 で `--no-kg` を付ける理由）, Tsuzuri の `G70`（バッチトレイン） |
| 子チケット | PX01・F05・F06・F07・F08・F09・F10・F11・F16（`PX01` は `_performances/`、ほかは `_features/`。`F12`〜`F15` は S3 で除外し、停止理由を下に記録） |
| 状態 | done |
| 起票 | 2026-12-18（`_features/` と `_performances/` の未完了チケットの棚卸しに基づく起票。起票時の akari の HEAD は `e77a0f5`。マージの前に `main` が `03ae9bf` まで進んだので、「現状と計測」を `03ae9bf` で測り直した。独立レビューは未実施） |
| 承認 | 不要（Wave として新しく決める仕様はない。子チケットの仕様のまま束ね、束ね方・順序・子チケットが書いていない確認を D1〜D11 に記録する） |
| 解決する不足 | Phase 1 の akari は、1 つのウィンドウにボタンと単行の日本語入力を置けるだけで、macOS でしか動かなかった。`F05`〜`F10`、`F11`、`F16`、`PX01` を実装し、Linux の実 E2E も通した。Windows のネイティブ実装 `F12`〜`F15` は VM のロックで停止し、再開条件を記録する |
| 手本にする既存実装 | Phase 1 の完了チケット（[F01](F01-core-layout-and-sim.md)〜[F04](F04-macos-ime-and-counter-app.md)）、Tsuzuri の Wave の親チケット（`PW05`: `_features/` の子チケットを束ねた構成、`PW06`: 計測のチケットを先頭に置く構成、`PW08`: 影響ファイルが重ならないトレインの並行） |
| 主な影響ファイル | `README.md`, `_features/README.md`, `_performances/README.md`（親統合で 1 回だけ更新する共有ファイル。ソースの変更は各子チケットの「影響範囲」にある） |
| 計測対象 | `tsuzuri bench . --samples 21 --allocs`（`PX01` が作る `_bench/FrameBench.tz`。100・1,000 ノードの 1 フレームの中央値・最小・最大と、1 反復あたりの `alloc_calls`・`alloc_bytes`）と、`_examples/counter_ime` の `-O3` の実行ファイルのサイズ・ビルド時間。`PX01` のコミットで before を、締めくくりで after を取る（D11） |

## 実装者向け早見

- このチケットは **Wave 1 の親チケット**です。子チケットは 13 件で、`PX01` が `_performances/` に、ほかの 12 件が `_features/` にあります。
- 2026-12-19 時点で `F05`・`F06`・`F07` は `main` にマージ済みです。`PX01`・`F08`〜`F11`・`F16` を追加し、計 9 件を完了しました。各子チケットは `1 チケット = 1 コミット` とし、影響ファイルの連結成分ごとに別ワークツリーで進めました。`F12`〜`F15` は Windows VM のロックで S3 の対象となり、停止理由と再開条件を記録します。
- 子チケットの依存は、すべて Phase 1 の `F04`（done）か、ほかの子チケットです。`F11` の前提の Tsuzuri の `E31`・`E32` も、Tsuzuri の `main` に入っています。ただし、起票した計測機の PATH の `tsuzuri`（SHA-256 `d2f0ff51…`）は E31 より前のビルドで、`[sources]` のある今の `Tsuzuri.toml` を読めず、E2E が最初の `check` で止まります。**着手時に E31・E32 を含むコンパイラを PATH に置き、Wave の間は変えません**（D3）。
- トレインは 4 本です。**トレイン 1（macOS）: `PX01` → `F11`（`F05`〜`F07` は `main` にマージ済み）**、**トレイン 2（macOS）: `F08` → `F09` → `F10`**、**トレイン 3（Windows）: `F12` → `F13` → `F14` → `F15`**、**トレイン 4（Linux）: `F16`** の順にコミットします（D4）。
- トレイン 3・4 は、Windows・Linux の実機か VM で E2E を通すまで完了にできません。macOS からの型検査と IR の出力だけでは、子チケットの完了条件を満たしません（D9）。
- `F11` の後は、E2E の中で Windows・Linux のターゲットの IR の出力（`build --target <triple> --emit llvm`）も確かめます。`check --target` は型検査までで、コード生成の段の診断（`E1008` など）を出さないためです（D5）。
- 1 チケット 1 コミットにします。共有ファイル（`README.md`・`_features/README.md`・`_performances/README.md`）は、全レーンの親統合で 1 回だけ更新します（D10）。
- **最初に読む**: この文書の「現状と計測」「子チケットの間で受け渡すインターフェース」「子チケットが書いていない確認」、各子チケットの「仕様」と「実装手順」。

## 完了の記録

- `PX01`・`F11`・`F08`・`F09`・`F10`・`F16` は、1 チケット 1 コミットで完了しました。`F05`〜`F07` は既存の `main` にあるため再実装していません。
- Windows の `F12`〜`F15` は S3 で Wave から除外しました。`F12` の Win32・D3D11 WARP・HLSL 実装は `train/f12` の warm worktree に未コミットで保留しています。Windows 11 ARM64 VM のアカウントがロックされ、利用者が不在のため解除できませんでした。Parallels Standard では `prlctl exec`・`enter`・`send-key-event` が使えず、SSH・RDP・SMB・WinRM も応答しませんでした。再開時は VM を解除して共有フォルダの PowerShell ブリッジを再起動し、`pwsh -File _scripts/run-e2e.ps1` と macOS の E2E を通してください。`F13`〜`F15` は `F12`・`F13` の依存待ちです。
- コンパイラは VS Code 拡張 `2026.1218.1` の `cf1488363924b128706d287a9e34a18048cc85c4`、SHA-256 `0980ae1b6a735fe0046315155bef9dffb693eea3f5ea16ab5dccedac7ffd2eb3` を固定しました。`tsuzuri --version` は `2026.12.14+stable.1` です。
- macOS の `main` E2E は着手前に通過しました。統合後はルート・サンプルの全テストと実 Metal・IME E2E、Windows・Linux のクロス型検査・LLVM 出力を確認しました。Linux はルート・サンプルの全テストと、Sway（Wayland `text-input-v3`）・Xvfb（X11）の実プロセス E2E を通しました。
- `PX01` の before と after は同じ Apple M3・同じコンパイラ・同じ `tsuzuri bench . --samples 21 --allocs` で測定しました。after は 2026-12-19 22:34 JST、負荷平均は計測前 `3.24 / 3.87 / 3.60`、計測後 `3.69 / 3.94 / 3.63` です。before は 14:09 JST、負荷平均 `26.96 / 26.07 / 19.05` から `26.99 / 26.10 / 19.14` でした。

| 指標 | before | after | 差分 |
| --- | ---: | ---: | ---: |
| 100 ノードのフレーム中央値 | 41.529 us | 19.084 us | -22.445 us |
| 1,000 ノードのフレーム中央値 | 375.096 us | 180.555 us | -194.541 us |
| 1,000 ノードのフレーム最大値 | 543.945 us | 185.243 us | -358.702 us |
| `alloc_calls` / 反復（100 ノード） | 427 | 477 | +50 |
| `alloc_bytes` / 反復（100 ノード） | 201,240 | 229,200 | +27,960 |
| `alloc_calls` / 反復（1,000 ノード） | 4,039 | 4,539 | +500 |
| `alloc_bytes` / 反復（1,000 ノード） | 1,876,408 | 2,141,712 | +265,304 |

- `F08` の行フラグメント・選択メタデータと `F09` のレイヤ情報がレイアウトの確保を増やしました。`F09` の描画グループにより、`Primitive.compile` 単独の確保は 1 回・64 B 増えています。速度差は負荷の違いもあるため、確保数を主に比較します。`2.0 ms` を超える処理はないため、Phase 4 の性能チケットは起票していません。
- `tsuzuri build _examples/counter_ime -O3` の出力は `411,536 B` から `1,169,760 B` へ増加しました。after のコールドビルドは `real 34.97 s`・`user 36.48 s`・`sys 0.47 s`、再実行は `real 0.03 s`・`user 0.01 s`・`sys 0.00 s` でした。before は同じコマンドの再実行が `real 0.42 s`、別出力先のコールドビルドが `real 12.13 s` でした。

## 目的

1. Phase 2・3 の機能（`F05`〜`F10`）を macOS で実装し、`Sim` と `_examples/counter_ime` で検証できるようにする。
2. 共通のモジュールと OS 別のバックエンドを、1 つのパッケージのまま `[sources]` と `@cfg` で分け（`F11`）、Windows（`F12`〜`F15`）と Linux（`F16`）のバックエンドを実装する。`_examples/counter_ime` を、OS ごとに分けない 1 つのソースで 3 つの OS で動かす。
3. Wave の変更の前にフレーム処理とヒープ確保の基準値を取り（`PX01`）、締めくくりで取り直す。Phase 4 のキャッシュ最適化を起票するかを、その値で決める。
4. 意図した仕様変更を除き、Phase 1 の機能（レイアウトの座標、描画結果、日本語 IME の入力）を変えない。

## 着手条件と停止条件

### 着手条件

- `F04` が `done` であること（充足済み）。
- Wave のコンパイラを 1 つ決めて PATH の先頭に置き、`target/perf/FW01-compiler/tsuzuri` に複製していること（D3）。Tsuzuri の `main` の `a83c7f1f`（E32）以降のコミットからリリースビルドし、そのコミットと SHA-256 を記録する。版の文字列は E31 より前のビルドと同じ `2026.12.14+stable.1` なので、版の文字列では区別できない。
- そのコンパイラで、着手時の `main` の `sh _scripts/run-e2e.sh` が通ること。
- トレイン 3 の着手時: Windows（`x86_64-pc-windows-msvc` か `aarch64-pc-windows-msvc`）の実機か VM で、Wave のコンパイラと同じ Tsuzuri のコミットから作ったコンパイラと、PowerShell 7（`pwsh`）を使えること。GPU のない VM では、Direct3D 11 の WARP で検証する（`F12` の仕様）。
- トレイン 4 の着手時: Linux（`x86_64-unknown-linux-gnu` か `aarch64-unknown-linux-gnu`）の実機か VM で、同じコミットから作ったコンパイラ、Wayland のセッション（X11 のフォールバックの検証には X サーバー）、Vulkan（Lavapipe 可）、Fontconfig・HarfBuzz・FreeType を使えること。

### 停止条件

- **S1**: 子チケットが完了条件を満たせず、設計を直しても解消できない場合。そのチケットはコミットせず、状態を `blocked`（理由と再開の条件）にして、依存しないチケットへ進む。一緒に止まるチケットは「止まったときに止まる後続」の表のとおり。
- **S2**: 子チケットの変更で、既存の機能・描画結果・レイアウトの座標・入力の挙動のリグレッションが見つかり、直せない場合。そのコミットをトレインから外し（`git rebase --onto`）、S1 と同じく `blocked` にする。
- **S3**: トレイン 3・4 を始める時点で、その OS の環境（着手条件）を用意できない場合。そのトレインを始めず、子チケットを `blocked`（理由: 環境がない）にする。締めくくりの時点でも用意できなければ、そのトレインの子チケットを Wave から外し、理由を完了の記録に書く（D9）。
- **S4**: 子チケットが Tsuzuri のコンパイラの未実装の機能か不具合に当たり、akari の側で回避できない場合。Tsuzuri のリポジトリにチケットを起票し、子チケットを `blocked`（再開の条件: そのチケットの完了）にする。コンパイラを変えないと Wave を進められないときは、新しいコンパイラで `PX01` の before を取り直してから進める（D3）。

## 現状と計測

### 起票時の棚卸し（2026-12-18）

`_features/` と `_performances/` にある未完了のチケットは 13 件で、すべて `todo` です。Phase 1（`F01`〜`F04`）は完了しています。

| ID | 内容 | Phase | 優先 | 規模 | 依存 | 検証する環境 |
| --- | --- | --- | --- | --- | --- | --- |
| [PX01](../../_performances/_completed/PX01-frame-and-alloc-benchmarks.md) | フレーム処理・レイアウト・確保の計測基盤 | 4 の判断 | P1 | S | F04 | macOS |
| [F05](F05-focus-and-key-dispatch.md) | フォーカス遷移・Capture／Bubble 伝播・キーバインド | 2 | P1 | M | F04 | macOS |
| [F06](F06-clip-and-scroll.md) | `ContentMask` のクリップとホイールスクロール | 2 | P1 | M | F04 | macOS |
| [F07](F07-timers-and-worker-effects.md) | `Effect.after` タイマーと `Effect.spawn` | 2 | P1 | M | F04 | macOS |
| [F08](F08-multiline-text-input-and-clipboard.md) | 複数行 `TextInput`・範囲選択・クリップボード | 3 | P2 | M | F05, F06 | macOS |
| [F09](F09-uniform-list-and-anchored-overlay.md) | `UniformList` と `Anchored` | 3 | P2 | M | F06 | macOS |
| [F10](F10-extended-scene-primitives-and-animation.md) | `Shadow`・`Underline`・`Path`・画像 Sprite・アニメーション | 3 | P2 | L | F03, F07 | macOS |
| [F11](F11-multiplatform-sources-and-backend-dispatch.md) | `[sources]` の分離・`@cfg` の切り替え・Windows の E2E の基盤 | 5 | P2 | S | F04（＋Tsuzuri の E31・E32） | macOS（Windows・Linux は型検査と IR の出力） |
| [F12](../F12-windows-win32-window-and-d3d11-quad.md) | Win32 ウィンドウ・Direct3D 11 の Quad・メインスレッド通知 | 5 | P3 | M | F06, F07, F11 | Windows |
| [F13](../F13-windows-directwrite-glyph-atlas-and-sprite.md) | DirectWrite の計測・グリフアトラス・Sprite | 5 | P3 | M | F12 | Windows |
| [F14](../F14-windows-imm32-ime-and-clipboard.md) | IMM32 の日本語 IME・クリップボード・counter_ime の統合 | 5 | P3 | M | F05, F08, F13 | Windows |
| [F15](../F15-windows-extended-primitives-and-animation.md) | Windows の拡張プリミティブと VSync のアニメーション | 5 | P3 | M | F10, F13 | Windows |
| [F16](F16-linux-wayland-vulkan-ime.md) | Linux バックエンド（Wayland/X11・Vulkan・HarfBuzz/FreeType・text-input-v3） | 5 | P3 | L | F05, F06, F07, F08, F10, F11 | Linux |

### Phase 1 の状態

- ライブラリは 14 ファイル・3,285 行、`_examples/counter_ime/Main.tz` は 105 行です。`test` 宣言は 11 件（ライブラリ 10 件、`_examples/counter_ime` 1 件）です。`Sim`・`SessionDriver`・`Primitive`・`WindowApp` には `test` 宣言がなく、`_examples/counter_ime` のテスト（`Sim.boot`〜`Sim.scene`、`MetalRenderer.offscreen`、`WindowApp.smoke`）から実行されます。
- 共通のモジュールから `MacOS::` を参照しているのは、`Akari.tz` の `run`（30 行目）と `run_fx`（34 行目）だけです。`_examples/counter_ime/Main.tz` は `using Akari::MacOS` を持ち、`MetalRenderer` と `WindowApp` を使います。
- E2E（`sh _scripts/run-e2e.sh`）は 6 段です。`03ae9bf` の結果は、コンパイラで分かれました。計測機は Apple M1 Max、macOS 27.2.1、計測後の負荷平均は約 18 です。

  | コンパイラ | 結果 |
  | --- | --- |
  | PATH の `tsuzuri`（`2026.12.14+stable.1`、SHA-256 `d2f0ff51…`。E31 より前） | 2 段目の `check Akari.tz` で失敗（`Tsuzuri.toml:7` の `[sources]` が `E0002`） |
  | Tsuzuri の作業ツリーの `target/release/tsuzuri`（2026-12-18 09:36 のビルド、SHA-256 `979d5f6b…`。E31・E32 を含む。ビルドしたコミットは記録されていない） | 6 段すべて通過。テストは 3・4 段が 10 件、5 段が 11 件。実時間 16.5 秒（user 12.0 秒、sys 2.1 秒） |

- 起票時には akari に CI はありませんでした。2026-12-19 時点では `main` と PR に macOS の CI があり、`F05`〜`F07` は PR #1 でマージ済みです。Windows と Linux の検証は、実機か VM で行います。

### Tsuzuri のコンパイラと `F11` の前提

- Tsuzuri の `E31`（`[sources]` と、`check`・`audit` の `--target`）と `E32`（`@cfg`）は、Tsuzuri の Wave 5 で `main` に入りました（`aec46d16`・`a83c7f1f`。コミットの日時は 2026-12-18 07:44 JST）。
- PATH の `tsuzuri` は E31 より前のビルドで、次の 3 つを拒否します。SHA-256 `979d5f6b…` のビルドは 3 つとも受け付けました。

  | 入力 | 診断 |
  | --- | --- |
  | `Tsuzuri.toml` の `[sources]` | `E0002`（`expected [package] followed by optional [dependencies], [wasm], [native], [registry], [capabilities], [windows] and [macos], each once`） |
  | `tsuzuri check Akari.tz --target x86_64-pc-windows-msvc` | `E2000`（`--target and --emit require a supported build/test action`） |
  | トップレベルの `@cfg(os = "windows")` | `E0002`（`expected an expression; '@checked' is the only attribute of an expression`） |

- akari の `Tsuzuri.toml` には、`F11` より前の `c24c949` で `[sources]` の一部が入っています。

  ```toml
  [sources]
  common = ["*"]
  excludes = ["_examples", "_features", "_performances", "_scripts", "target"]
  macos = ["MacOS"]
  ```

- 起票時に `F11` に残っていたのは、`windows`・`linux` のキーと `Windows/`・`Linux/` のディレクトリ、`Akari.tz` と `_examples/counter_ime/Main.tz` の `@cfg` の切り替え、`[windows] subsystem`、`_scripts/run-e2e.ps1`、`_scripts/run-e2e.sh` のクロスターゲットの段です。現在はすべて実装済みです。

### Windows・Linux のターゲットの検査

SHA-256 `979d5f6b…` のビルドで、`03ae9bf` の akari を検査しました。Windows は `x86_64-pc-windows-msvc`、Linux は `x86_64-unknown-linux-gnu` で、2 つの結果は同じです。

| コマンド | 結果 |
| --- | --- |
| `tsuzuri check Akari.tz --target <triple> --deny-warnings` | `E1002`（`Akari.tz` の 30・34 行目。`MacOS::WindowApp` がない） |
| `tsuzuri check _examples/counter_ime --target <triple> --deny-warnings` | `E1011`（`Main.tz` の 4 行目。`using Akari::MacOS` に当たるモジュールがない） |
| `tsuzuri build _examples/counter_ime --target <triple> --emit llvm --no-kg` | 同じ `E1011` |

- `MacOS/` は macOS 以外のターゲットのソースから外れているので、共通のモジュールに残る `MacOS::` の参照は `check --target` で見つかります。
- コード生成の段の診断は `check` に出ません。`[sources]` のなかった `e77a0f5` では、同じ 2 つのターゲットの `check` が通り、`--emit llvm` だけが `E1008` で失敗しました（Windows は `MacOS/TextSystem.tz:57` のデータシンボル、Linux は `MacOS/WindowApp.tz:69` の Objective-C のクラス）。`Windows/`・`Linux/` と共通のモジュールに同じ種類の誤りが入ると、`check` だけでは見つかりません。
- 同じ macOS で、Tsuzuri の `examples/hello` の Windows・Linux のターゲットの `--emit llvm` は成功しました（IR は約 300 KB）。IR の出力は SDK もリンカーも使わないので、macOS の E2E の段にできます（D5）。

### `[sources]` と `_bench/` の組み合わせ

`git archive` で取り出した `03ae9bf` のコピーに、`PX01` の `_bench/FrameBench.tz` の代わりの 1 件のベンチを足して確かめました（リポジトリは変えていません）。

| `Tsuzuri.toml` の `excludes` | `tsuzuri bench . --list` |
| --- | --- |
| 今のまま（`_bench` を含まない） | 1 件 |
| `_bench` を足す | 0 件 |

- `excludes` のディレクトリは、`bench` でも読まれません。`_bench` は、ほかの `_` で始まるディレクトリと違って `excludes` に入れません（D6）。
- `_examples` は `excludes` に入っているので、ルートの `tsuzuri test .` は `_examples/counter_ime` のテストを実行しません。そのテストを実行するのは、E2E の 5 段だけです。

### 子チケットの影響ファイルの重なり

各子チケットの「影響範囲」を突き合わせた結果です。

| ファイル | 変える子チケット |
| --- | --- |
| `Core/*.tz` | F05, F06, F08, F09, F10 |
| `Layout/*.tz` | F06, F08, F09 |
| `Scene/*.tz` | F06, F09, F10 |
| `Runtime/*.tz` | F05, F06, F07, F08, F10, F14, F15, F16 |
| `Sim/*.tz` | F05, F06, F07, F08, F09 |
| `MacOS/*.tz` | F05, F06, F07, F08, F10 |
| `Akari.tz` | F07, F11, F12, F16 |
| `_examples/counter_ime/Main.tz` | F05, F11, F12, F14 |
| `Windows/*.tz` | F11（`.gitkeep` か最小のエントリ）, F12, F13, F14, F15 |
| `Linux/*.tz` | F11（`.gitkeep` か最小のエントリ）, F16 |
| `_scripts/run-e2e.sh` | PX01, F11, F16 |
| `_scripts/run-e2e.ps1` | F11（新規）, F12, F13, F14, F15 |
| `Tsuzuri.toml`, `_examples/counter_ime/Tsuzuri.toml` | F11 |
| `_bench/*.tz` | PX01 |
| `README.md` | F14 |

- `F05`〜`F10` は `Core/`・`Runtime/`・`Sim/`・`MacOS/` を共有するので、並行にできません。
- `F12`・`F13` が `F05`〜`F10` と共有するのは、`Akari.tz`（`F07`）と `_examples/counter_ime/Main.tz`（`F05`）だけで、どちらもトレイン 1 にあります。トレイン 1 の後は、`F12`・`F13` とトレイン 2 の影響ファイルは重なりません。
- `F14`・`F15` は、`Runtime/*.tz` を `F08`・`F10`（トレイン 2）と `F16`（トレイン 4）と共有します。`F16` は、`Akari.tz` を `F12` と共有します。

## 変えてはいけない意味

1. 各子チケットの「仕様」と「対象外」を守る。意図した仕様変更を除き、既存の機能・描画結果・レイアウトの座標・入力の挙動を変えない（[GUIDE.md](../GUIDE.md) §3）。
2. 公開 API の命名と引数の順序（[AGENTS.md](../../AGENTS.md)。Tsuzuri D-59・D-70・D-71）を守り、`sh _scripts/check-api-style.sh` を通す。
3. アプリケーションの `init`・`update`・`view` を `pure def` で書ける形を保つ。`Core`・`Layout`・`Scene`・`Runtime`・`Sim` は、OS 別のモジュール（`MacOS::`・`Windows::`・`Linux::`）を参照しない（`F07` の `PlatformScheduler` の規則を、ほかの子チケットにも適用する。D8）。
4. `ImeState` の位置は UTF-16 のコード単位のまま保つ。OS の API が UTF-8 のバイト位置を使うときは、バックエンドの境界で変換する（`F16`）。
5. `Sim` の実行は決定的にする。タイマーの発火の順序と世代の破棄は、`Sim.advance` の仮想の時計で決まる（`F07`）。
6. `_examples/counter_ime` のソースを OS ごとに分けない。`F11` の後は、OS 別のバックエンドの選択を `@cfg` の付いたトップレベル関数だけで行う（`F11`・`F14`）。

## 仕様

### 子チケット一覧と責務分担

| トレイン | 順 | ID | 内容 | 規模 | 利用者から見える主な変更 |
| --- | --- | --- | --- | --- | --- |
| 1 | 1 | [PX01](../../_performances/_completed/PX01-frame-and-alloc-benchmarks.md) | 計測基盤 | S | `tsuzuri bench . --samples 21 --allocs` で、100・1,000 ノードのツリーの構築・`Flex.compute`・`Primitive.compile` を測れる |
| 1 | 2 | [F11](F11-multiplatform-sources-and-backend-dispatch.md) | `[sources]` と `@cfg` | S | `Tsuzuri.toml` の `[sources]`、`Windows/`・`Linux/`、`Akari.run`・`Akari.run_fx` の OS ごとの切り替え、`_scripts/run-e2e.ps1` |
| 1 | 3 | [F05](F05-focus-and-key-dispatch.md) | フォーカス・キー | M | `FocusId`・`KeyContext`、Tab／Shift+Tab、Capture／Bubble、ショートカット |
| 1 | 4 | [F06](F06-clip-and-scroll.md) | クリップ・スクロール | M | `ContentMask`、`HitboxBehavior`、ホイールスクロール、`Sim.scroll` |
| 1 | 5 | [F07](F07-timers-and-worker-effects.md) | タイマー・ワーカー | M | `Effect.after`・`Effect.spawn`、`PlatformScheduler`、`Sim.advance` |
| 2 | 6 | [F08](F08-multiline-text-input-and-clipboard.md) | 複数行入力 | M | 複数行 `TextInput`、範囲選択、Copy／Cut／Paste |
| 2 | 7 | [F09](F09-uniform-list-and-anchored-overlay.md) | 仮想リスト | M | `UniformList`、`Anchored` |
| 2 | 8 | [F10](F10-extended-scene-primitives-and-animation.md) | 拡張描画 | L | `Shadow`・`Underline`・`Path`・`PolychromeSprite`、`Animation` |
| 3 | 9 | [F12](../F12-windows-win32-window-and-d3d11-quad.md) | Win32・Direct3D 11 | M | Windows でウィンドウを開き、Quad を描ける |
| 3 | 10 | [F13](../F13-windows-directwrite-glyph-atlas-and-sprite.md) | DirectWrite | M | Windows で日本語の文字列を描ける |
| 3 | 11 | [F14](../F14-windows-imm32-ime-and-clipboard.md) | IMM32・クリップボード | M | Windows で `_examples/counter_ime` が動く |
| 3 | 12 | [F15](../F15-windows-extended-primitives-and-animation.md) | Windows の拡張描画 | M | Windows で `F10` のプリミティブとアニメーションが動く |
| 4 | 13 | [F16](F16-linux-wayland-vulkan-ime.md) | Linux | L | Linux で `_examples/counter_ime` が動く |

### トレインと開始できる時点

トレインは、1 チケット 1 コミットで積んだブランチを、検証の後にまとめて `main` へマージする単位です（Tsuzuri の `G70` のバッチトレインにならう）。

| トレイン | 子チケット（コミット順） | 実装・検証する環境 | 開始できる時点 |
| --- | --- | --- | --- |
| 1 | PX01 → F11（F05〜F07 は `main` 済み） | macOS | 着手条件を満たしたとき |
| 2 | F08 → F09 → F10 | macOS | `F05`〜`F07` が `main` にあるため着手できる |
| 3 | F12 → F13 → F14 → F15 | Windows（＋macOS の E2E） | `F12`・`F13` は `F11` のコミット後。`F14`・`F15` は `F08`・`F10` のコミット後 |
| 4 | F16 | Linux（＋macOS・Windows の E2E） | `F08`・`F10`・`F11` のコミット後 |

- トレイン 2 と、トレイン 3 の `F12`・`F13` は、別のワークツリーで並行して進めてよい。影響ファイルが重ならないためである（「子チケットの影響ファイルの重なり」）。
- `F14` に進む前に、トレイン 3 のブランチへトレイン 2 の `F08`・`F10` のコミットを取り込む。`F14` は `F08` に、`F15` は `F10` に依存し、どちらも `Runtime/*.tz` を `F08`・`F10` と共有する。
- トレイン 3 と 4 は、別の計算機で並行して進めてよい。どちらも `Runtime/*.tz` を変えるので、親の `train/all` に統合して T2（「検証の段階」）をやり直す。
- 締めくくりは、全レーンの親統合コミットに入れる（D10）。

### 止まったときに止まる後続

S1〜S4 で子チケットを `blocked` にしたときに、依存をたどると一緒に止まるチケットです。

| 止まったチケット | 一緒に止まるチケット |
| --- | --- |
| PX01 | なし（締めくくりの after を比べられなくなる） |
| F05 | F08, F14, F16 |
| F06 | F08, F09, F12, F13, F14, F15, F16 |
| F07 | F10, F12, F13, F14, F15, F16 |
| F08 | F14, F16 |
| F09 | なし |
| F10 | F15, F16 |
| F11 | F12, F13, F14, F15, F16 |
| F12 | F13, F14, F15 |
| F13 | F14, F15 |
| F14, F15, F16 | なし |

### 子チケットの間で受け渡すインターフェース

| 提供する側 | 受け取る側 | インターフェース |
| --- | --- | --- |
| PX01 | 締めくくり | `_bench/FrameBench.tz` の `bench` 宣言と before の値（`PX01` と `_performances/README.md` に記録する） |
| F11 | F12〜F16 | `[sources]` のディレクトリ（`Windows/`・`Linux/`）、`Akari.tz` の `@cfg` の付いた `run`・`run_fx`、`_scripts/run-e2e.ps1`、`_scripts/run-e2e.sh` のクロスターゲットの段 |
| F05 | F08, F14, F16 | `FocusId`・`KeyContext`、修飾キーとキーコードの照合器、IME の未確定中のガード |
| F06 | F08, F09, F12, F16 | `ContentMask`（クリップ矩形）を持つ `QuadInstance`・`SpriteInstance` の `@c_layout`、`HitboxBehavior`、要素ごとのスクロールオフセット |
| F07 | F10, F12, F16 | `PlatformScheduler`（`post`・`after`）、世代番号付きの `RuntimeSink`、`Sim.advance` |
| F08 | F14, F16 | 複数行 `TextInput` の UTF-16 の選択範囲、クリップボードの読み書き、複数行の IME の候補位置（最初の行のフラグメントの矩形） |
| F10 | F15, F16 | 拡張プリミティブの `@c_layout`（`Shadow`・`Underline`・`Path`・`PolychromeSprite`）、次の VSync フレームの要求、Reduced Motion の判定 |
| F12 | F13, F14, F15 | `Windows::WindowApp`（`HWND` とメッセージループ）、`Windows::D3D11Renderer`（デバイス、パイプライン、オフスクリーンの読み戻し） |
| F13 | F14, F15 | `Windows::TextSystem`（DirectWrite の計測・キャレット・ラスタライズ）、Direct3D 11 の `SpriteInstance` のパイプラインとアトラス |

インターフェースには、次の 3 つの規則を適用します（D8）。

- 共通のモジュールは OS 別のモジュールを参照しない。OS の機能（メインスレッドへの配送、タイマー、クリップボード、次のフレームの要求、Reduced Motion の設定）は、`F07` の `PlatformScheduler` と同じく、OS のバックエンドから注入する。
- IME の未確定中のガード（`F05`）は、共通の `Runtime` が `ImeState` の未確定文字列から判定する。OS のバックエンド（`F14` の IMM32、`F16` の text-input-v3・XIM）は、未確定文字列を `ImeState` へ反映するだけで、同じガードが働く。
- `@c_layout` のインスタンス構造体は、Metal（`MacOS/`）・HLSL（`Windows/`）・Vulkan（`Linux/`）のシェーダが同じ並びで読む。`F10` は既存の `QuadInstance`・`SpriteInstance` を変えず、新しい構造体を足す（`F10` の実装手順 1）。既存の構造体を変えるコミットは、その時点にあるすべてのバックエンドのシェーダを同じコミットで直し、使える OS の E2E をすべて通す。

### 子チケットが書いていない確認

D4 の順で実装すると、子チケットが単独では書いていない組み合わせが生じます。次の確認は、どれも子チケットの仕様の範囲で、新しい仕様ではありません。

1. **`PX01` と `F11`**: `F11` は今の `excludes` を保ち、`_bench` を足さない（D6）。`F11` のコミットで、`tsuzuri bench . --list` に `PX01` のベンチがすべて出ることと、ルートの `tsuzuri test . --list` の件数が `F11` の前と同じであることを確かめる（起票時は 10 件）。`PX01` のベンチは共通のモジュールだけを使い、テキストの計測には `Flex.measure`・`Flex.advance` を使う（D7）。
2. **`F11` の分離**: `F11` は、`_scripts/run-e2e.sh` のクロスターゲットの段に、`x86_64-pc-windows-msvc` と `x86_64-unknown-linux-gnu` の 2 つについて、`tsuzuri check <入力> --target <triple> --deny-warnings` と `tsuzuri build _examples/counter_ime --target <triple> --emit llvm --no-kg -o target/counter_ime_<os>.ll` を入れる（D5）。今は `check` も IR の出力も `MacOS::` の参照で失敗し（「現状と計測」）、`F11` の後は成功する。
3. **`F11` より後のコミット**: 実装の順で `F11` より後のコミット（`F05`〜`F10` を含む）は、すべて 2 の段を含む `sh _scripts/run-e2e.sh` を通す。GUIDE §3.3 の「`F11` 以降のチケット」は、ID の順ではなく、この Wave の実装の順で読む。
4. **OS の機能の注入**: `F07` の `PlatformScheduler` と `F08` のクリップボードが `MacOS::` を参照していないことは、2 の段で確かめられる。E31 の仕様では、ターゲットに合わないディレクトリのモジュールは参照できないためである。
5. **`run-e2e.ps1` の最初の実行**: `F11` が作る `_scripts/run-e2e.ps1` は、macOS では実行されない。最初に実行するのは `F12` で、そこで見つけた不具合は `F12` のコミットで直す。
6. **`F16` の Reduced Motion**: `F10` は OS のアニメーションの設定を見て、無効なら最終状態へ即時に遷移させる。`F15` は Windows の `SPI_GETCLIENTAREAANIMATION` を使う。`F16` の仕様には、Linux で読む設定がない。`F16` の実装時に、読む設定（例: GNOME の `org.gnome.desktop.interface` の `enable-animations`）と、読めないときの扱いを決め、`F16` に記録する。
7. **`F08` のロープ／`SumTree`**: `F08` の「対象外」は、ロープ／`SumTree` を「`PX01` で必要性が確認された場合のみ」足すと書く。しかし `PX01` のベンチは、テキストの編集を測らない。この Wave の締めくくりでは、ロープの要否を判断しない。判断が要るときは、複数行のテキストの編集を測るベンチを、`_performances/` の `PX` のチケットとして起票する。

### この Wave で変わる既存の振る舞い

追加ではなく、既存の振る舞いが変わるのは次の 2 点です。どれも `F11` の仕様で決まっています。

- `Akari.run`・`Akari.run_fx` が、`@cfg` でターゲットの OS のバックエンドを呼ぶ。macOS の動作は変わらない。Windows・Linux では、`F12`・`F16` の前は `F11` が置く最小のエントリが呼ばれる。
- `_examples/counter_ime/Main.tz` が、無条件の `using Akari::MacOS` を持たなくなる。

akari と、akari に依存するパッケージのビルドには、すでに E31 を含む Tsuzuri のコンパイラが要ります（`c24c949` の `[sources]`）。`README.md` にはこの条件がないので、トレイン 1 の最後のコミットで、必要な Tsuzuri のコミットを「ビルド・起動・E2E テスト」に書きます。

## 設計

### コミット計画

- 1 チケット 1 コミットにする。各コミットで、子チケットの状態を `done` にし、完了条件にチェックを付けて、`_features/_completed/`（`PX01` は `_performances/_completed/`）へ移す。移したチケットへのリンクのうち、共有ファイルにないもの（ほかの子チケットとこのチケット）を同じコミットで直す。
- 1 チケット 1 コミットなので、子チケットの `doing` はコミットに残らない。このチケットと `_features/README.md` の `FW01` の行は、親の統合で `doing` にする（D10）。
- レーンごとにウォームワークツリーを再利用し、最新の `origin/main` 上の `train/all` に全コミットを統合する。親で T2 を通し、Copilot レビューの収束と単一の PR CI の後に `main` へ rebase または merge でマージする。`--squash` は使わない。
- `README.md`・`_features/README.md`・`_performances/README.md` は、全レーン完了後に親の統合コミットで 1 回だけまとめて更新する（D10）。

### コミット順の理由（D4）

- `PX01` を先頭に置く。Wave のどの変更も入っていないコードで before を取るためである。`F06`（すべてのインスタンスにクリップ矩形を持たせる）と `F05`（フォーカス順序のリストと祖先の経路を作る）は、1 フレームの処理と確保を増やしうる。
- `F11` を 2 番目に置く。理由は 3 つある。
  1. `F11` の依存は `F04` だけで、すぐに着手できる。
  2. `F11` の後のコミットは、Windows・Linux のターゲットの検査で、共通のモジュールが `MacOS::` を参照していないことを確かめられる（D5・D8）。`F07` の `PlatformScheduler` と `F08` のクリップボードが対象になる。
  3. `F05` と `F07` は、`F11` が書き換える `_examples/counter_ime/Main.tz` と `Akari.tz` を変える。`F11` を後に置くと、2 件の変更を `F11` で書き直すことになる。
- `F05` → `F06` → `F07` は、`_features/README.md` の順（Phase 2 の 3 件。どれも P1）で `main` にマージ済みである。トレイン 2（`F08` は `F05`・`F06` に依存）と、`F11` を取り込んだトレイン 3（`F12` は `F06`・`F07` に依存）は、これらのコミットを基準に進められる。
- `F08` → `F09` → `F10` は、`_features/README.md` の順である。規模 L の `F10` を最後に置き、`F08`・`F09` を先に確定させる。
- トレインを 4 本に分けるのは、検証する環境が違うためと、規模 L の `F10`・`F16` や、Windows・Linux の環境の準備が、Phase 2 のマージを遅らせないためである。

### 依存関係図

```mermaid
graph LR
  subgraph T1["トレイン 1（macOS）"]
    PX01
    F11
    F05
    F06
    F07
  end
  subgraph T2["トレイン 2（macOS）"]
    F08
    F09
    F10
  end
  subgraph T3["トレイン 3（Windows）"]
    F12
    F13
    F14
    F15
  end
  subgraph T4["トレイン 4（Linux）"]
    F16
  end
  PX01 -.-> F11 -.-> F05 -.-> F06 -.-> F07
  F08 -.-> F09 -.-> F10
  F14 -.-> F15
  F05 --> F08
  F06 --> F08
  F06 --> F09
  F07 --> F10
  F06 --> F12
  F07 --> F12
  F11 --> F12
  F12 --> F13
  F05 --> F14
  F08 --> F14
  F13 --> F14
  F10 --> F15
  F13 --> F15
  F05 --> F16
  F06 --> F16
  F07 --> F16
  F08 --> F16
  F10 --> F16
  F11 --> F16
```

実線は子チケットに書かれた依存、点線はこの Wave で決めたコミット順です。すべての子チケットが依存する `F04`（done）と、すべての子チケットから `FW01` への依存は省きました。

### 検証の段階

| 段 | いつ | 内容 |
| --- | --- | --- |
| T0 | 子チケットの実装手順の各段 | 子チケットの「確認」のコマンド（`tsuzuri test . --filter "..."` など） |
| T1 | 子チケットのコミットの前 | 子チケットの完了条件。`sh _scripts/check-api-style.sh` と、macOS の `sh _scripts/run-e2e.sh`。Windows の子チケットは Windows の `pwsh -File _scripts/run-e2e.ps1` も、`F16` は Linux の `sh _scripts/run-e2e.sh` と Windows の `pwsh -File _scripts/run-e2e.ps1` も通す |
| T2 | トレインを `main` にマージする前 | トレインの最後のコミットで、T1 を使えるすべての OS でやり直す。`tsuzuri bench . --samples 21 --allocs` を実行し、`alloc_calls`・`alloc_bytes` を `PX01` の before と比べる。共有ファイルの記載が実装の状態と一致しているかを確かめる |

### 計測（D11）

- before: `PX01` のコミットで、Wave のコンパイラ（D3）を使い、ほかのビルドとテストを止めて `tsuzuri bench . --samples 21 --allocs` を実行する。あわせて、`tsuzuri build _examples/counter_ime -O3` の時間と、出力した実行ファイルのサイズを測る（`PX01` の計測の表に行を足す）。計測機、コンパイラの SHA-256、負荷平均（`uptime`）を記録する。
- after: 締めくくりで、同じ計測機・同じコンパイラ・同じコマンドで取り直す。
- 時間は負荷の影響を受けるので、増減は `alloc_calls`・`alloc_bytes` を主にして判断する（[_performances/GUIDE.md](../../_performances/GUIDE.md) §1.3）。
- `PX01` の判定（1 フレームで 2.0 ms を超える処理があるか）を after にも適用し、超えた処理は Phase 4 の性能チケットとして `_performances/` に起票する。
- 確保が増えた処理は、どの子チケットのどの機能で増えたかを完了の記録に書く。この Wave は機能を足すので、確保が増えたことだけでは止めない。

## 実装手順

1. **Wave の準備**: Wave のコンパイラを決めて PATH の先頭に置き、`target/perf/FW01-compiler/tsuzuri` に複製する。`tsuzuri --version`、Tsuzuri のコミット、SHA-256 を記録する（D3）。そのコンパイラで `main` の `sh _scripts/run-e2e.sh` が通ることを確かめる。
2. **トレイン 1（macOS）**: トレインのブランチで、`PX01` → `F11` の順に、各チケットの「実装手順」のとおり実装する。`F05`〜`F07` は `main` で完了済みなので、再実装しない。各コミットで T0・T1 を通す。
   - `PX01`: before を取り、`PX01` に記録する（「計測」）。
   - `F11`: 「子チケットが書いていない確認」の 1・2 を確かめる。
   - `F05`〜`F07`: 確認の 3・4 を確かめる。
   - 親統合で、`README.md`（ディレクトリ構成の `Windows/`・`Linux/`・`_bench/`、必要な Tsuzuri のコミット）、`_features/README.md`（`F05`〜`F07`・`F11` の行）、`_performances/README.md`（`PX01` の行とベースラインの値）を更新する。
   - 親統合後に T2 を通し、`main` へバッチマージする。
3. **トレイン 2（macOS）**: `F08` → `F09` → `F10` の順に実装する。親統合で `_features/README.md`（`F08`〜`F10` の行）を更新する。
4. **トレイン 3（Windows）**: Windows の環境を用意する（着手条件）。`F12` → `F13` は `F11` のコミット上で、`F14` → `F15` は `F08`・`F10` のコミットを取り込んで実装する。親統合で `_features/README.md` と `README.md`（`F14` の影響範囲）を更新する。
5. **トレイン 4（Linux）**: Linux の環境を用意する（着手条件）。`F11`・`F08`・`F10` のコミットを取り込んで `F16` を実装する。親統合で `_features/README.md` と `README.md` を更新する。
6. **締めくくり**（親統合コミット）:
   - after を取り、before との比較を完了の記録に書く。2.0 ms を超えた処理があれば、Phase 4 の性能チケットを起票する（「計測」）。
   - 外した子チケットがあれば、理由と状態を完了の記録に書き、このチケットの「依存」と「子チケット」から外す。
   - このチケットの状態を `done` にし、完了の記録を書いて `_features/_completed/` へ移し、`_features/README.md` の `FW01` の行を更新する。

## テスト計画

- **各子チケットのテスト**: 各子チケットの「テスト計画」の項目をすべて実施する。新しい機能の検証ケースは、`sh _scripts/run-e2e.sh`（Windows は `run-e2e.ps1`）にも足し、後のチケットのリグレッション検査に入れる（[GUIDE.md](../GUIDE.md) §3.3）。
- **既存のテストの期待値**: 起票時の 11 件のテストの期待値は変えない。意図した仕様変更で変えるときは、子チケットと完了の記録に、テスト名と理由を書く。
- **Wave の統合の検証**:
  - macOS: `sh _scripts/check-api-style.sh`、`sh _scripts/run-e2e.sh`（`F11` の後は、Windows・Linux のターゲットの `check` と IR の出力を含む）、`tsuzuri bench . --samples 21 --allocs`。
  - Windows（トレイン 3 の後）: `pwsh -File _scripts/run-e2e.ps1`。
  - Linux（トレイン 4 の後）: `sh _scripts/run-e2e.sh`。
  - 締めくくりで、`main` の同じコミットに対し、3 つの OS の E2E を 1 回ずつ通す（外したトレインの OS を除く）。

## ドキュメント

- `README.md`: 特徴（Windows・Linux の対応）、ディレクトリ構成（`Windows/`・`Linux/`・`_bench/`）、ビルドに必要な Tsuzuri のコミット（E31 以降）を更新する。
- [_features/README.md](../README.md): 子チケット 12 件のリンクと状態、`FW01` の行を更新する。
- [_performances/README.md](../../_performances/README.md): `PX01` の行とベースラインの値を更新する。締めくくりで Phase 4 のチケットを起票したときは、その行を足す。
- `AGENTS.md` は変えない（`_bench/` は §5 に挙がっている）。

## 受け入れ条件

- [x] 子チケット 13 件のうち 9 件が完了し、それぞれの完了条件を満たして `_completed/` にある。`F12`〜`F15` は S3 で除外し、理由と状態（`blocked` と再開条件）を完了の記録に書いた。
- [x] `PX01` の before と締めくくりの after を、同じ計測機・同じコンパイラ・同じコマンドで記録し、確保が増えた処理の理由を書いた。`2.0 ms` を超えた処理はない。
- [x] macOS の上で、`tsuzuri build _examples/counter_ime --target x86_64-pc-windows-msvc --emit llvm` と、`--target x86_64-unknown-linux-gnu` の同じコマンドが成功する。
- [x] `_examples/counter_ime` の `--e2e-smoke` が、OS ごとに分けない 1 つのソースで、macOS・Linux のそれぞれで通る。Windows は S3 で除外した。
- [x] 起票時の 11 件のテストが、期待値を変えずに通る。
- [x] `sh _scripts/check-api-style.sh` が終了コード `0` を返す。
- [x] `README.md`・`_features/README.md`・`_performances/README.md` の記載が実装の状態と一致している。

## 落とし穴

- **コンパイラの取り違え**: `_scripts/run-e2e.sh` と `_scripts/check-api-style.sh` は、PATH の `tsuzuri` を最初に使う。PATH に E31 より前の `tsuzuri` が残っていると、`Tsuzuri.toml` の `[sources]` が `E0002` になり、E2E が 2 段目で止まる。版の文字列（`2026.12.14+stable.1`）では区別できないので、SHA-256 で確かめる。
- **`check --target` の見かけの成功**: `check` は型検査までで、`E1008` などコード生成の段の診断を出さない（「現状と計測」）。`check` と IR の出力の両方を通す。
- **`excludes`**: `_bench` を入れると、`tsuzuri bench .` がエラーを出さずにベンチを 0 件にする（「現状と計測」）。
- **空のディレクトリ**: `[sources]` に書いたディレクトリがないと、`E1011`（`invalid_source_path`）になる。git は空のディレクトリを記録しないので、`Windows/`・`Linux/` には `.gitkeep` か最小のエントリのソースを置く（`F11` の影響範囲）。
- **知識グラフ**: `-O0` の `build` は、ホストと違うターゲットのソースで知識グラフ（`target/tz/kg`）を書き換える（Tsuzuri の `GA43`）。クロスターゲットの IR の出力には `--no-kg` を付ける。
- **負荷による見かけの差**: 同じ計測機の E2E の実時間は、負荷平均が 250〜350 のときに 248〜277 秒、約 18 のときに 16.5 秒だった。時間を比べるときは、ほかのビルドとテストを止め、`uptime` を記録する。負荷が高いときは `alloc_calls`・`alloc_bytes` で判断する。
- **GPU による画素の違い**: Direct3D 11 の WARP と Vulkan の Lavapipe は、ハードウェアと丸めが違う。既存の Metal のテストと同じく、チャンネルごとのしきい値（`> 200uy`・`< 30uy` など）で判定し、色の完全一致を使わない。
- **共有ファイルの途中の編集**: 子チケットのコミットでは、ソースと子チケットのファイルだけを変える。共有ファイルは、親の統合コミットで 1 回だけ更新する。並行するトレインが同じ行を変えると衝突する。
- **トレインの間の rebase**: トレイン 3 の `F14` の前と、トレイン 3・4 の後からマージする方のマージの前に rebase する。rebase の後は、対象のテストだけでなく T2 をやり直す。

## 対象外

- CI（GitHub Actions など）の新設。Windows・Linux の E2E を自動で実行するなら、別のチケットにする。
- Phase 4 のキャッシュ最適化そのもの。`PX01` の結果で必要なものだけを、締めくくりで起票する。
- 各子チケットの「対象外」の項目（可変行高の `VirtualList`、ロープ／`SumTree`、TSF の `ITextStoreACP` の自前実装、DirectComposition の透過合成、クライアントサイド装飾のテーマ、WebAssembly、動画の `Surface` 合成など）。
- Tsuzuri のコンパイラの変更。子チケットが当たったコンパイラの不具合は、Tsuzuri のリポジトリに起票する（S4）。

## 決定事項

- **D1**（2026-12-18 の利用者の指示）: `_features/` と `_performances/` の未完了のチケット 13 件（`PX01`・`F05`〜`F16`）を、1 つの Wave の親チケットに束ねる。親チケットは `_features/` に置く。
- **D2**（委任で決定）: ID は `FW01` にする。`F`（`_features/`）と `W`（Wave）を組み合わせ、Tsuzuri の Wave の親チケットの ID（`_perfs/` の `PW`）と同じ作りにした。akari の最初の Wave なので、番号は 01 から始める。規模の `XL` は、Wave の親チケットだけに使う（子チケットの規模の合計）。`_features/README.md` の凡例に `FW` と `XL` を足す。
- **D3**（委任で決定）: Wave の着手時に、E31・E32 を含むコンパイラを 1 つ決め、Wave の間は変えない。理由は 2 つある。今の `Tsuzuri.toml` の `[sources]` と `F11` の `@cfg` には E31・E32 が要る。`PX01` の before と締めくくりの after を、同じコンパイラで比べるためである。コンパイラを変えないと進められないとき（S4）は、`PX01` の before を新しいコンパイラで取り直す。
- **D4**（委任で決定）: トレインとコミット順は「トレインと開始できる時点」のとおりにする。理由は「コミット順の理由」にある。
- **D5**（委任で決定）: `F11` は、`_scripts/run-e2e.sh` のクロスターゲットの段に、Windows と Linux について `check --target` と `build _examples/counter_ime --target <triple> --emit llvm --no-kg` を入れる。`check` は型検査までで、コード生成の段の診断を出さないためである（「現状と計測」）。IR の出力は、macOS の上で SDK なしに実行できる。`F11` の完了条件は Windows のターゲットだけを挙げるが、`F16` の完了条件が Linux のターゲットも求めるので、`F11` から Linux も入れる。
- **D6**（委任で決定）: `F11` は、`c24c949` で入った `excludes` を保ち、`windows`・`linux` のキーだけを足す。`F11` の仕様の `[sources]` の例には `excludes` がないが、消すと `_examples` などがパッケージと `.tzlib` に入るためである。`_bench` は `excludes` に足さない。足すと `PX01` のベンチが読まれない（「現状と計測」）。
- **D7**（委任で決定）: `PX01` のベンチは、共通のモジュール（`Core`・`Layout`・`Scene`）だけを使い、テキストの計測に `Flex.measure`・`Flex.advance` を使う。`F11` の後は `_bench` が `common` に入り、Windows・Linux のターゲットでも読まれるためと、計測値を OS のフォントに依存させないためである。
- **D8**（委任で決定）: 共通のモジュールは OS 別のモジュールを参照せず、OS の機能は `F07` の `PlatformScheduler` と同じくバックエンドから注入する。IME の未確定中のガード（`F05`）は、共通の `Runtime` で判定する。E31 の仕様では、ターゲットに合わないディレクトリのモジュールは参照できないので、`F11` の後にこの規則を破るコミットは、Windows・Linux のターゲットの検査で失敗する。
- **D9**（委任で決定）: Windows・Linux の子チケットは、その OS の E2E が通るまで完了にしない。macOS からの `check --target` と IR の出力は、完了の判定に使わない。環境を用意できなければ、S3 のとおり Wave から外す。
- **D10**（委任で決定、2026-12-19 更新）: `README.md`・`_features/README.md`・`_performances/README.md` は、全レーン完了後に親の統合コミットで 1 回だけ更新する。トレイン 2 と 3、トレイン 3 と 4 は並行しうるので、子チケットのコミットごとに更新すると衝突するためである。[GUIDE.md](../GUIDE.md) §3.1・§3.4 の README の更新の時期を、この Wave では親の統合に置き換える。子チケットの完了条件の「README の記載が一致している」は、統合コミットで判定する。
- **D11**（委任で決定）: 性能は、`PX01` の before と締めくくりの after を比べて記録し、速度の閾値で Wave を止めない。この Wave は機能を足すので、1 フレームの処理と確保が増えることを前提にしている。`PX01` の 2.0 ms の判定を after にも適用し、超えた処理を Phase 4 のチケットにする。
