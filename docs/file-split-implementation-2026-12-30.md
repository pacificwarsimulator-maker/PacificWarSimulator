# 巨大ファイル分割 実装記録（2026-12-30）

状態: 実装・検証完了・未push（push承認待ち。承認カードは出さない）
基準: GitHub main `f6cada1`、374拠点、カタログ全1,230件、登録総数92枚
未push分: 本実装に加え、軽量化監査記録（`docs/lightweight-main-audit-2026-12-29.md`）のpush結果追記が残る。

## 方針

- 動作・バランス・セーブ形式v3不変。切り出しは逐語移動を原則とし、公開API名・同一参照・読み込み順の契約は既存の分割先例（`game/strategic-ai-riverine.js`、`game/save-migrations.js`、`game/strategic-offmap.js`）に合わせる。
- 対象の優先順: strategic-ai 人格・学習・士気（約570行）→ strategic-ai 輸入補充（約389行）→ logistics 航空損傷・修理（657行）→ historical 同盟要請（約540行）。依存が密なものは単独切り出ししない（その場合は理由を記録して見送る）。
- 新規JSは両HTML（対象ページ）・ブートガード・スモーク読み込みリスト・ESLint globals・測定ツール等の読み込み経路へ登録する。同種欠陥の全体検索（読み込み経路の登録漏れ、同一参照の破れ、公開API名の欠落）を行う。

## 作業ログ

- 開始時点の行数: `game/historical-systems.js` 5,059行、`game/strategic-ai.js` 4,938行、`game/logistics.js` 4,039行。
- **strategic-ai 人格・学習・士気**: 旧32〜606行（575行）を `game/strategic-ai-personality.js`（596行、公開グローバル `SolomonStrategicAIPersonality`）へ逐語移動。外部依存は `rngRandom`・`getLogi`・`getWorld` のみ（呼び出し時解決）。`strategic-ai.js` は4,938→4,370行。読み込みは戦略ページのみ（戦術ページへ広げると戦術AIの個性が中立フォールバックから実個性へ変わりバランスが変わるため広げない）。登録先: `strategic.html`（script＋ブートガード）、`tools/smoke/harness.js`（loadOrder＋global一覧）、`eslint.config.js`、`tools/measure-solomon-ai.js`。スモークへ同一参照チェックを追加。
- **strategic-ai 輸入補充**: 旧1523〜1910行（388行）を `game/strategic-ai-import.js`（409行、`SolomonStrategicAIImport`）へ逐語移動。外部依存は `getLogi`・`getWorld`・`getEcon`・`ensureUkOffmap`（呼び出し時解決）と `UK_OFFMAP`（offmap先読みのため読み込み時捕捉、元と同じ）。乱数・個性・要請は使わない決定論ブロック。`strategic-ai.js` はさらに3,985行へ。読み込みは戦略ページのみ（offmap後・riverine前で、河川分離の「strategic-ai直前」検査を壊さない）。登録先は人格分と同じ4点＋同一参照チェック。
- **logistics 航空損傷・修理**: 旧1148〜1806行（659行）を `game/air-damage-repair.js`（686行、`SolomonAirDamageRepair`）へ移動。外部依存は `isAlliedFaction`（`SolomonLogistics` 経由で呼び出し時解決）と既定引数 `baseList = bases` 2か所（`global.SolomonLogistics?.bases` へ置換、省略時の対象は同一参照で不変）。廃棄機保留リストは新モジュールが唯一の保持先。`logistics.js` は4,039→3,392行。読み込みは両ページで logistics の前（save-migrations の「logistics直前」検査を壊さないため save-migrations より前）。登録先: 両HTML、`strategic.html` ブートガード、harness、eslint、`tools/measure-solomon-ai.js`、`tools/build-sea-route-nm.js`（logistics単独読み込み経路。同種欠陥の全体検索で発見）。同一参照チェック追加。
- **historical 同盟要請**: 旧919〜1458行（540行）を `game/ally-requests.js`（568行、`SolomonAllyRequests`）へ逐語移動。外部依存は `FACTIONS`・`clamp`（同定義を再掲）と `pair`・`isWarPair`・`changeRelation`（`SolomonHistorical` 経由で呼び出し時解決。`changeRelation` は未公開のため `relationValue`＋`setRelationValue` で同義に再構成）。`historical-systems.js` は5,059→4,525行。読み込みは両ページで historical-systems の前（historical側の分割代入と公開API構築のため）。登録先は航空損傷分と同じ（両HTML・ブートガード・harness・eslint・measure・build-sea-route-nm）＋同一参照チェック。
- 同種欠陥の全体検索: 読み込み経路は両HTML・harness・measure・build-sea-route-nm の4系統を確認し、新規4モジュール全てを該当経路へ登録した。公開API名は従来どおりで、スモークの同一参照チェック4件で固定した。

## 検証

- スモーク全セクション合格（「全て合格」、exit 0、OK 2,688件。日本初期スコア641固定チェック含む）。初回実行では輸入補充のソース文字列チェック3件が旧ファイル参照のままNGとなり、新ファイル参照へ更新して catalog・extra 単体合格後に全セクション再実行で合格。シード再現性の揺れなし。
- ESLintクリーン（`npm install` 後 `eslint data game map ui tools`）。
- `node tools/build-sea-route-nm.js --check`: nm全476辺・ウェイポイント全462件とも照合OK（新規モジュール登録後の読み込み経路でも通過）。
- `node tools/bump-version.js` 実施済み（`v=20261229-my8u802p`、両HTML一致）。
- 行数: historical-systems 5,059→4,525行、strategic-ai 4,938→3,985行、logistics 4,039→3,392行。新規は ally-requests 568行、strategic-ai-personality 596行、strategic-ai-import 409行、air-damage-repair 686行。
- 公開配信・CI緑化・実機目視は未pushのため未確認。

## 残課題

- 次の分割候補は strategic-map 描画レイヤー・historical 外交基盤・economy ターン各フェーズ等だが、依存が密なため単独切り出ししない（従来方針どおり）。
- push時は新規4ファイル（`game/strategic-ai-personality.js`、`game/strategic-ai-import.js`、`game/air-damage-repair.js`、`game/ally-requests.js`）の同梱が必須（欠けると strategic-ai / logistics / historical-systems が読み込めない）。`package-lock.json`・`node_modules`・WebP原本・CIワークフロー乖離分は対象外。軽量化監査記録のpush結果追記も一緒に含める。
