---
name: code-slop-audit
description: "Audit akari Tsuzuri UI modules (Core, Layout, Scene, Runtime, Sim, MacOS, Windows, Linux, _examples, _bench) and _scripts/ for AI Slop code patterns — F#-style 0-arg space-unit calls, no-op conversion round-trips, duplicate backend clones, empty catch blocks, warning-suppression crutches, cheerleader comments, CRLF line endings, internal ticket IDs in public hover docs, and customization mirror drift. Use when asked to check, audit, review, or clean up AI Slop code, before opening a pull request, or after a multi-file refactoring wave."
argument-hint: "[--diff [BASE]] [--strict] [--json] [report-only | fix]"
---

# akari AI Slop コード監査・改善スキル

ライブラリ実装（`Akari.tz`・`Core/`・`Layout/`・`Scene/`・`Runtime/`・`Sim/`・`MacOS/`・`Windows/`・`Linux/`）、サンプル・ベンチマーク（`_examples/`・`_bench/`）、検証スクリプト（`_scripts/`）、およびカスタム設定ミラー（`.agents/`・`.github/`・`.claude/`）を対象に、AI が混入させやすい低品質コード（AI Slop）を機械スキャンと差分精査の 2 段階で検出し、根拠付きで報告または修正する。

## 実行モードと基本原則

- **モード判定**:
  - `report-only`: 利用者が「監査」「チェック」「確認」「レビュー」のみを求めた場合、または `report-only` を指定した場合は、検出箇所（ファイルパス・行番号・問題点・修正方針）の報告のみで完了し、ファイルを書き換えない。
  - `fix`: 利用者が「改善」「修正」「リファクタリング」まで求めた場合（または `fix` 指定時）は、検出した問題を修正し、`sh _scripts/check-api-style.sh` と `sh _scripts/run-e2e.sh` で動作を検証する。
- **公開 API と描画意味論の維持**: [AGENTS.md](../../../AGENTS.md) の公開 API 命名（D-70）・対象末尾の引数順序（D-59）・`pure def` の純粋性・座標丸め・イベント配送順序・所有権と借用を変更しない。
- **予防ルールとの連携**: 日常のコード生成時の禁止事項は [no-ai-slop.instructions.md](../../../.github/instructions/no-ai-slop.instructions.md)（Antigravity は [no-ai-slop.md](../../../.agents/rules/no-ai-slop.md)、Claude Code は [no-ai-slop.md](../../../.claude/rules/no-ai-slop.md)）で定義されている。本スキルはその遵守状況を検証する。

---

## Step 1. 自動スキャナの実行

リポジトリルートから同梱の読み取り専用スキャナ [audit-slop.mjs](./scripts/audit-slop.mjs) を実行する。

```sh
# 現在のブランチが origin/main から変更したファイルとカスタム設定ミラーを検査し、違反があれば終了コード 1 を返す
node .claude/skills/code-slop-audit/scripts/audit-slop.mjs --diff origin/main --strict

# リポジトリ全体を検査して JSON で取得する
node .claude/skills/code-slop-audit/scripts/audit-slop.mjs --json
```

スキャナ自身の単体テストは次のコマンドで検証する。

```sh
node --test .claude/skills/code-slop-audit/scripts/audit-slop.test.mjs
```

---

## Step 2. 決定論的違反と構造ホットスポットの判定

`audit-slop.mjs` は、必ず 0 件に保つ機械的違反（`violations`）と、変更時に目視で共通化・整理の要否を判断する監視項目（`watches`）を出力する。

### 機械的違反一覧

| 違反 ID | 検査対象 | 検出内容 | 修正方針 |
| --- | --- | --- | --- |
| `crlf_line_endings` | 全 `.tz`・スクリプト・設定ファイル | CRLF（`\r\n`）改行の混入 | LF（`\n`）へ統一する |
| `customization_mirror_drift` | `.agents/`・`.github/`・`.claude/` | Custom Instructions / Skills ミラー間の不一致・欠落 | 3 系統のミラーをバイト単位で一致させる |
| `tz_noop_roundtrip` | 全 `.tz` ファイル | `Vec.to_array (Vec.of_array ...)`・`Maybe.get x \|> Maybe.Some` 等の往復変換 | 不要な中間変換を除去する |
| `tz_zero_arg_space_unit` | 全 `.tz` ファイル | 0 引数定義に対する F# 風の `Vec.empty ()`・`Style.base ()`・`ImeState.empty ()` 呼び出し（`E1006`） | 空白なしの `Vec.empty()`・`Style.base()`・`ImeState.empty()` に修正する |
| `discarded_binding` | `_scripts/**/*.mjs` | 未使用警告を消すためだけの `void name;` | 不要な変数・引数を削除して呼び出し側を更新する |
| `empty_catch` | `_scripts/**/*.mjs` | 文もコメントもない `catch {}`・`catch (error) {}` | 想定するエラーコードだけを無視して残りを再送出するか、無視する理由をブロック内のコメントに書く |
| `stacked_doc_comment` | `_scripts/**/*.mjs` | `/** ... */` の直後に別の `/** ... */` が続く箇所 | 上のコメントを本来の宣言の直前へ移すか、削除する |
| `cheerleader_comment` | 全 `.tz`・`.mjs` ファイル | `// Zero-edit exact match!` 等の実況コメント、文末が `!` の行コメント、`// Wait:`・`// Actually,` 等の独り言コメント | 削除するか、不変条件の事実のみを記述する |

### 構造ホットスポット監視項目

- `intra_file_exact_clone`: 同一ファイル内で非テストの実コード 28 行以上が完全一致して重複している箇所。ヘルパ抽出後の元コード消し忘れがないか確認する。
- `hover_internal_citation`: 公開ライブラリモジュールの `///` ドキュメントコメント内に内部チケット番号・決定番号（`F12`・`PX01`・`D-70` 等）が含まれている箇所。新規追加分であれば通常の `//` 実装コメントへ移す。
- `loop_regexp_or_readfile`: `_scripts/**/*.mjs` のループ直下で `new RegExp(` または `readFileSync(` を呼んでいる箇所。ループ外への巻き上げやキャッシュ化を検討する。

---

## Step 3. 機械スキャンでは判定できない意味的 AI Slop の精査

自動スキャナを通過した後、変更差分（`git diff origin/main`）または対象モジュールを読み、正規表現だけでは判定できない次の 5 項目を精査する。

1. **既存の単一定義の無視と構文の取り違え**:
   - `Geom`・`ImeState`・`Focus`・`Scroll` や標準ライブラリの `Checksum.crc32`・`Bytes.find`・`Array.blit` など既存関数がある処理を手書きループで再実装していないか確認する。
   - Tsuzuri の型パラメータ構文（`<'a>`・`<const N: i64>`）を Rust 風の `<T>` と取り違えていないか確認する。
2. **バックエンド間の共通化後の残骸**:
   - `MacOS/`・`Windows/`・`Linux/`・`Sim/` 間で共通処理を `Core/`・`Layout/`・`Scene/`・`Runtime/` に切り出した際、元のバックエンド側の重複実装を削除し忘れていないか確認する。
   - API 移行後に別関数をそのまま呼ぶだけの 1 行ラッパ関数や未使用の `private` 補助関数が残っていないか確認する。
3. **フレームホットパスでの不要な確保・再走査**:
   - レイアウト計算・プリミティブ生成・グリフアトラス参照の 1 ノード単位ループで、不要な配列コピーや UTF-16 / UTF-8 多重変換を行っていないか確認する。
4. **深いネスト・警告隠し・到達不能ガード**:
   - 制御ネストが 3 段を超えていないか、`else` の次行に `if` をネストせず `elif` を使っているか確認する（`sh _scripts/check-api-style.sh`）。
   - 型・定数・直前の分岐で既に保証済みの条件に対する到達不能な防御分岐を追加していないか確認する。
5. **編集継ぎ目の破損コメント**:
   - 部分編集で文脈が切れた `///` コメント、関数挿入で別の宣言の上に取り残されたコメント、削除した処理を残っていると説明する古いコメントがないか確認する。

---

## Step 4. 修正後の検証とミラー同期

1. `.tz` コードを修正した場合は、`sh _scripts/check-api-style.sh` および `sh _scripts/run-e2e.sh`（Windows では `pwsh -File _scripts/run-e2e.ps1`）を実行する。
2. `.claude/`・`.agents/`・`.github/` 配下の Custom Instructions または Skills を更新した場合は、3 系統へ同一内容を反映し、`audit-slop.mjs --strict` で `customization_mirror_drift` が 0 件であることを確認する。
3. PR 作成前の最終確認として `node _scripts/check-pr-ready.mjs` を実行する。
