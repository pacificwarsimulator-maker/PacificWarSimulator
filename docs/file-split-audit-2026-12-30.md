# 巨大ファイル分割 バグチェック記録（2026-12-30）

状態: 監査・修正・検証完了・未push（push承認待ち。承認カードは出さない）
基準: GitHub main `f6cada1`、374拠点、カタログ全1,230件、登録総数92枚
対象: `docs/file-split-implementation-2026-12-30.md`（新規4モジュール: `game/strategic-ai-personality.js`、`game/strategic-ai-import.js`、`game/air-damage-repair.js`、`game/ally-requests.js`）
未push分: 本監査分に加え、ファイル分割実装分と軽量化監査記録（`docs/lightweight-main-audit-2026-12-29.md`）のpush結果追記が残る。

## 監査方針

- 読み込み順（両HTML・ブートガード・スモーク harness・ESLint globals・測定ツール・海路生成ツールの全経路で登録漏れ・順序破れがないか。戦術ページへ広げてはいけないモジュールが混入していないか）。
- 同一参照（公開API名・関数・保持状態が分割前と同一参照か。廃棄機保留リスト等の単一保持先、既定引数置換の同一性）。
- 同種欠陥の全体検索（旧ファイル参照の文字列チェック残り、未公開関数の再構成の同義性、呼び出し時解決の前提、遅延読み込み・必須チェックへの登録）。
- 動作不変（バランス・セーブ形式v3・日本初期スコア641）。

## 作業ログ

- 監査は3系統並行（読み込み順・登録経路／同一参照・同種欠陥／動作不変・セーブ互換・AI影響）の読み取り専用監査＋実ロード・実行検証（Node vm、harness経由の全公開名照合、乱数消費・廃棄機往復・供与上限の実測）で実施した。
- 結論: **高・中の欠陥なし。低7件のみ**（いずれも現行経路では発火しない退行防止・文書精度の問題）。うち5件を修正し、2件は判断事項として残した。

## 監査結果

### 欠陥なしを確認した観点

- **読み込み順・登録経路**: index.html は ally→historical→air→save-migrations→logistics、strategic.html は同順＋offmap→personality→import→riverine→strategic-ai。personality/import の戦術ページ混入なし。ブートガード（strategic）・harness loadOrder＋global一覧・ESLint globals・measure-solomon-ai・build-sea-route-nm（ally+airのみで正しい）の全経路に登録済み。遅延束・CI構文チェック・build-weapon-art-manifest 等の他経路も対象外か自動包含で問題なし。バージョンクエリは両HTML全参照に付き一致、重複scriptなし。
- **モジュール欠落時**: 4件とも切り出し元が読み込み時分割代入で例外停止し、半端なAPIが残らない（vm実測）。黙って壊れる経路なし。
- **同一参照**: ホストへ再公開される全名前（人格15・輸入3・航空29・同盟28件）が実行照合で全件 `===`、undefined値の名前なし、読み込み時API上書きなし。分割代入より前の参照は関数内のみでTDZ問題なし。
- **保持状態の単一性**: `pendingAirScrap` は air モジュール内の単一配列のみ。record→export→clear→import→take の往復一致。既定引数 `baseList = global.SolomonLogistics?.bases` は省略時に従来と同一オブジェクト、明示渡し・明示nullも不変。
- **再構成の同義性**: ally の `changeRelation` 再構成は元定義と文字どおり同式（clamp -100〜100、戻り値・双方向・副作用まで同義）。`FACTIONS` は同一参照、`clamp` 再掲は同定義。`pair`・`isWarPair` の呼び出し時解決で循環参照は壊れない。
- **動作不変**: personality の乱数消費は2か所のみで早期return条件含め構造不変（実測でも消費回数一致）。import は乱数・Date参照ゼロの決定論。供与上限（既定60・最大300・30刻み）と要請判定閾値に改変の形跡なし。戦術AIの中立フォールバック、輸入補充の呼び出し経路（戦略ターンのみ）は分割前と一致。
- **セーブ形式v3不変**: 学習・疲労士気・輸入クレジット・要請・廃棄機保留リストとも保持先と保存／読込経路は従来どおり。セーブに載る値・載らない値の変更なし。
- **同種欠陥の全体検索**: 移動した実装文字列を旧ファイルで検査するスモークの残りなし（輸入分は新ファイルへ追随済み）。移動関数の重複定義・移動漏れなし。初期スコア641・374拠点・カタログ1,230件に触れる変更の混入なし。

### 低の指摘（7件）

1. index.html にブートガードがなく、ally/air 欠落時は戦術ページが無言で空白になる（従来モジュール全般の既存パターン。分割で対象ファイルが2つ増えた）。
2. harness に「personality/import を index.html で読まない」明示チェックがなく、誤って足すとスモークが素通りする（import は offmap 不在で TypeError になる）。
3. 「戦術ページへ広げると個性が変わる」という理由付けが現行コードと一致しない（personality 単独では変わらず、strategic-ai 本体とセットの場合のみ）。
4. スモーク同一参照チェック4件の網羅が部分的（人格3/15・航空5/29・同盟4/28件のみ照合）。
5. logistics 未読込時に air の既定引数が黙って空になる（新規グローバル単独使用時のみ。実経路では発生しない）。
6. 内部専用だった13名が新規グローバルから公開されている（人格2・輸入3・同盟8名。実害なし）。
7. personality 冒頭コメントが乱数の解決方式を誤記（「いずれも呼び出し時に解決」に対し実際は読み込み時捕捉。動作影響なし）。

## 修正（5項目）

1. **harness へ戦術不在チェック追加**（指摘2）: `tools/smoke/harness.js` に「AI人格・輸入補充は戦略ページのみで戦術ページでは読まない」を追加。
2. **同一参照チェックの全件化**（指摘4・6）: `tools/smoke/catalog-misc.js` の4件を、新モジュール全キーについて「ホスト再公開分は `===`、内部専用13名はホスト不在かつモジュールに存在」のループ照合へ置換し、公開APIの増減も固定した。人格パラメータ13個チェックは分離して維持。
3. **personality ヘッダ文面是正**（指摘3・7）: 戦術へ入れない理由を「strategic-ai 本体とセットで広げないため」へ、依存説明を「rngRandom は読み込み時捕捉、getLogi・getWorld は呼び出し時解決」へ修正。
4. **air ヘッダへ単独使用不可を明記**（指摘5）: logistics 未読込での単独使用は想定しない旨を追記（挙動は変えていない）。
5. 上記に伴い `node tools/bump-version.js` を実施（`v=20261229-my8uv2xh`、両HTML一致）。

指摘1（index.html ブートガード）は既存の判断事項（index.html のブートガード不在）の範囲のため本監査では実装せず、残課題に残した。push時の新規4ファイル同梱必須は実装記録に明記済み。

## 検証

- スモーク全セクション合格（「全て合格」、exit 0、実時間約3分48秒。監査回帰として harness 1件追加・同一参照チェック全件化、日本初期スコア641固定チェック含む。シード再現性の揺れなし）。
- ESLintクリーン（`eslint data game map ui tools`、修正前後とも）。
- `node tools/build-sea-route-nm.js --check`: nm全476辺・ウェイポイント全462件とも照合OK。
- `node --check` 対象7ファイル（新規4＋切り出し元3）全てOK。
- 公開配信・CI緑化・実機目視は未pushのため未確認。
- 検証上の限界: 作業コピーに `.git` が無く main `f6cada1` との逐語diffは未実施。逐語性は行数収支・アダプタ等価性精査・スモーク固定チェック・実行照合で代替確認した。

## 残課題

- index.html のブートガード不在（指摘1。戦術ページの読み込み失敗が無言空白になる既存問題。入れるかは単独判断）。
- 次の分割候補（strategic-map 描画レイヤー、historical 外交基盤、economy ターン各フェーズ等）は依存が密なため単独切り出ししない（従来方針どおり）。
- push時は新規4ファイル（`game/strategic-ai-personality.js`、`game/strategic-ai-import.js`、`game/air-damage-repair.js`、`game/ally-requests.js`）の同梱が必須。`package-lock.json`・`node_modules`・WebP原本・CIワークフロー乖離分は対象外。軽量化監査記録のpush結果追記も一緒に含める。

## push手順・対象・検証方針（2026-12-30 push時）

- push前にGitHub main先頭が `f6cada1` のままか確認し競合を避ける（確認済み: `f6cada172090f6b050d7f1719f74342f60c9effb`）。
- push対象は前回push（2026-12-29 15:01 UTC）以降に作業コピーで更新された20ファイル（新規4モジュール含む）。`package-lock.json`・`node_modules`・WebP原本・内容不変のmanifest・SVGは対象外。`.github/workflows/smoke-test.yml` は作業コピーとGitHub側で乖離している既知の差分のため含めない。軽量化監査記録のpush結果追記も含める。
- push直前にスモーク全合格とESLintクリーン（`eslint data game map ui tools`）を再確認する。スモークのシード再現性の揺れが出た場合は再実行で切り分ける。
- push形式: `/opt/hatch/bin/github push-files --owner pacificwarsimulator-maker --repo PacificWarSimulator --branch main --message "..." --source-dir /home/hatch/workspace/games/PacificWarSimulator --paths-file <NUL区切りパスファイル>`
- push後、main先頭を読み戻して確認。公開ページへの新バージョン配信とCI緑化を確認し、確認できなければ未確認と明記する。

## push結果（2026-12-30）

- コミット `3185000e7b6a13dd7eb1d411ed569bd85e509ba6`（main、承認カード承認済み）。メッセージ「巨大ファイル分割＋バグチェック修正」。push対象20ファイル（新規4モジュール含む）。
- push直前検証: ESLintクリーン。スモークは初回1セクション失敗、再実行で全セクション合格（exit 0）のため既知のシード再現性の揺れと切り分けた。
- 公開ページは応答しスタート画面表示。取得コピー（2026-12-29 15:36 UTC取得）にバージョン文字列が含まれないため、新バージョン `v=20261229-my8uv2xh` の配信は未確認。CI緑化・実機目視も未確認。
- 本追記のみ作業コピー側に残り、次回pushに含める。
