---
name: dev-velocity-audit
description: "Audit akari development velocity across Tsuzuri module scale, local static/API style checks, CI pipelines, and PR/review workflows; verify quantitative on-demand triggers and daily preventive rules (Tsuzuri.toml [sources] parity, directory naming, API style, repo-kb freshness); and draft or create non-duplicate improvement tickets in _performances/ or _features/. Use when asked to check development speed, audit build/CI/test bottlenecks, check velocity triggers or preventive rules, or create performance/process improvement tickets in akari."
argument-hint: "[report-only | create-tickets] [--measure-t0] [--with-github]"
---

# akari 開発プロセス速度監査・改善チケット作成スキル（`dev-velocity-audit`）

仕様把握・ローカル型検査・API スタイル検査・E2E テスト・CI・PR レビュー・マージの全工程を対象に、**定型ボトルネック計測**・**オンデマンド定量トリガー判定**・**日常予防ルール遵守監査**を実施し、既存チケットと重複しない改善チケットを `_performances/` または `_features/` に作成する。

## 実行モードと禁止事項

- **モード判定**:
  - `report-only`: 利用者が「確認」「調査」「監査」「レポート」のみを求めた場合、または明示的に `report-only` を指定した場合は、監査レポートと起票候補の提示のみで完了し、ファイルを変更しない。
  - `create-tickets`: 利用者が改善チケットの作成を求めた場合（または `create-tickets` 指定時）は、**閾値超過（Trigger）または予防ルール違反（Violation）が検出された未起票の課題**についてのみチケット `.md` の作成・一覧表更新・`repo-kb` 再生成を実行する。違反・超過が 0 件の場合は不要なチケットを作成せず、健全である旨を報告する。
- **本体コードの不変更**: 本スキルは監査とチケット作成専用である。利用者が別途「実装まで実施せよ」と指示しない限り、各モジュールの `.tz` コード・`.github/workflows/`・`_scripts/` の実装を変更しない。
- **重複起票の禁止**: 必ず既存の未着手チケット（`_performances/*.md`・`_features/*.md`）および完了履歴（`_completed/`）と照合し、既存チケットの範囲に含まれる課題は新規作成せず、当該既存チケットの着手または優先度引き上げを提案する。
- **用語規則**: レポートおよび生成する `.md` ファイルは [natural-japanese.instructions.md](../../../.github/instructions/natural-japanese.instructions.md) に従う。

## 最初に読むもの

必要に応じて [AGENTS.md](../../../AGENTS.md)、[CI 規約](../../../.github/instructions/ci.instructions.md)、[機能チケットガイド](../../../_features/GUIDE.md)、[性能チケットガイド](../../../_performances/GUIDE.md) を参照する。重いビルド・検査コマンドは `node _scripts/slot.mjs --` で包む。

---

## Step 1. 全工程メトリクス計測（調査手順の実行）

リポジトリルートから同梱の読み取り専用コレクターを実行し、定型メトリクスを一括取得する。

```sh
# 基本監査（ファイル規模・予防ルール・repo-kb 整合・Git ホットスポット・チケット採番状況）
node .claude/skills/dev-velocity-audit/scripts/audit-velocity.mjs --json

# ローカル T0 所要時間と GitHub Actions / PR 履歴も含める完全監査（推奨）
node .claude/skills/dev-velocity-audit/scripts/audit-velocity.mjs --measure-t0 --with-github --json
```

さらに、フレーム処理速度やヒープ確保回数の変化が疑われる場合は、以下を追加計測する:

1. **フレーム・アロケーション計測**:
   `tsuzuri bench . --samples 21 --allocs` を実行し、[_performances/README.md](../../../_performances/README.md) の 100 ノード・1,000 ノード基準値（特に `alloc_calls` と `alloc_bytes`）と比較する。
2. **PR レビュー・CI 実行履歴（`--with-github` 補足）**:
   直近マージ済み PR で、Copilot レビュー反復中に `[skip ci]` 未使用による不要な `ci.yml` 再実行が頻発していないかを確認する。

---

## Step 2. オンデマンド定量トリガー判定

Step 1 の計測値を以下の定量閾値と照合し、超過項目（`triggers`）を特定する（`watches` は予防的監視項目であり、単独では緊急起票対象としない）。

| 指標 ID | 監視対象 | 監視水準（Watch） | 発火閾値（Trigger） | 発火時の改善方針 |
| --- | --- | --- | --- | --- |
| `tz_file_lines_exceeded` | 単一 `.tz` モジュールの行数 | `> 2,200` 行 | **`> 3,500` 行** | シェーダ・FFI バインディング・テキスト描画・イベント変換などの責務単位でのモジュール分割 |
| `doc_file_bytes_exceeded` | 単一 `.md` ドキュメント・チケットのサイズ | `> 200 KB` | **`> 400 KB`** | 章または付録ファイルへの分割 |
| `t0_check_seconds_exceeded` | `sh _scripts/check-api-style.sh` ＋ `tsuzuri check Akari.tz --deny-warnings` 所要時間 | – | **`> 15 秒`** | モジュール依存グラフの整理またはスタイルチェッカの高速化 |
| `ci_workflow_minutes_exceeded` | `ci.yml` 成功ラン全体の中央値所要時間 | – | **`> 15 分`** | `ci.yml`（タイムアウト 20 分）でのツールチェーン展開・ビルド・E2E ステップの並列化またはキャッシュ活用 |
| `pr_review_rounds_exceeded`（Watch は `pr_review_rounds_watch`） | 直近マージ済み PR の Copilot レビュー往復回数の中央値（`--with-github`） | `> 3` 回 | **`> 5` 回** | PR 作成前の `node _scripts/check-pr-ready.mjs` の徹底、最大 3 往復での収束規則の適用、投機的指摘に対する `.github/copilot-instructions.md` の補強 |

---

## Step 3. 日常予防ルールの遵守監査

`audit-velocity.mjs` の `violations` 出力および GitHub PR 履歴から、以下の 5 原則の逸脱有無を検査する。

1. **`tsuzuri_toml_sources_drift`**: ルート `Tsuzuri.toml` の `[sources]` が OS 別バックエンドディレクトリ（`MacOS`・`Windows`・`Linux`）と一致し、非ライブラリディレクトリ（`_examples`・`_features`・`_performances`・`_scripts`・`target`）が `excludes` に登録されていること。
2. **`non_library_dir_prefix_violation`**: ルート直下のディレクトリが `PascalCase`（公開ライブラリ実装）または `_` プリフィックス（非ライブラリ管理用ディレクトリ）の規約（`AGENTS.md` §5）を守っていること。
3. **`api_style_violation`**: `sh _scripts/check-api-style.sh`（全 `.tz` の `tsuzuri fmt --check` と D-59 / D-70 検査）が通過すること（コンパイラ未検出時は `incompleteChecks` として報告）。
4. **`repo_kb_drift`**: 読み取り専用の `node _scripts/repo-kb.mjs verify` が通過し、`target/repo-kb/manifest.json` の `warnings` が 0 件であること。
5. **PR 作成前ローカルゲートとレビュー収束**: PR 作成前に `node _scripts/check-pr-ready.mjs` と `sh _scripts/run-e2e.sh` が通過し、レビュー反復中の `[skip ci]` 運用と最大 3 往復での収束が維持されていること。

---

## Step 4. 既存チケット照合と改善チケット作成

`create-tickets` モードで未起票の課題が見つかった場合、[_features/GUIDE.md](../../../_features/GUIDE.md) §4 または [_performances/GUIDE.md](../../../_performances/GUIDE.md) §3 のテンプレートに従い、`_scripts/repo-kb.mjs` が警告ゼロ（`warnings=0`）で受理するチケットを作成する。

### 4.1 配置先と ID 採番（`tickets.nextIds` を使用）

- **性能・メモリ・ビルド速度・計測基盤の改善**: `_performances/<ID>-<kebab-slug>.md`（`PX`: 計測基盤、`PR`: 実行時間短縮、`PM`: メモリ・確保回数・バイナリサイズ削減、`PB`: ビルド・検査時間短縮。`_performances/README.md` の表へ追記）
- **機能追加・テスト基盤・マルチプラットフォーム運用改善**: `_features/F<NN>-<kebab-slug>.md`（`_features/README.md` の該当 Phase 表へ追記）

### 4.2 作成後の検証（必須）

```sh
node _scripts/repo-kb.mjs build
node _scripts/repo-kb.mjs verify
node _scripts/check-links.mjs --into _features/README.md --into _performances/README.md
node _scripts/check-pr-ready.mjs
```
