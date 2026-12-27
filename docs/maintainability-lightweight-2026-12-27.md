# 保守性・軽量化の次段階（2026-12-27）

状態: 作業中・未push（push承認待ち。承認カードは出さない）。
基準: GitHub main `10b237f`、374拠点、カタログ全1,230件。
前回記録: `maintainability-perf-next-2026-12-25.md` と同監査。

## 方針

- 作業を小さく分け、各段階で本書へ結果・検証・残課題を書き込む。
- 動作を変えないリファクタリングを原則とし、バランス影響がないことを確認する。
- ゲーム数値・セーブ形式 v3 は不変。wiki文面は必要な場合のみ実態に合わせる。
- `game/historical-systems.js`（内部参照約12,850箇所）は残置し無理に割らない。
- 判断が必要なものは判断事項として記録し、勝手に決めない。

## 対象（前回残課題）

1. 巨大ファイル分割（安全な切り出し候補: logistics移行群約625行、
   strategic-ai輸入補充＋河川分離約524行、economy改装・修理約216行）
2. 定数直書き集約の次候補（空母ロール、改装コンテナキー、陣営同盟リスト、
   損傷カテゴリ、戦術最大ターン72など）
3. 海岸線Pathのpad統一・ピンチ中クリップ再構築
4. 海路ウェイポイント焼き込み
5. WebPデコード検証のCI配線（本人手動が必要。目視確認が最終担保）
6. 戦術再開保存は選択・モードのみ（索敵諸元・兵装は未保存）
7. 商船・鉄道車両の「名目約○日」表示残差
8. 作業コピーとGitHub側CIワークフローの食い違い確認
9. 上限参照経路の二重化

## 監査結果

並行調査3件（定数集約／巨大ファイル分割／地図・CI・表示残差）で現行コードを
再計測した。ベースライン: ESLintクリーン、海路nm照合OK（全476辺）。

- 定数集約: 改装コンテナキー11箇所・空母ロール15箇所・損傷カテゴリ2箇所・
  FUEL_KEYS取り残し3箇所が最安全。data層トップレベル参照のため
  `tools/build-weapon-art-manifest.js` の読込リストへ constants 追加が前提。
  戦術最大ターン72は「戦略1ターン=72時間」と同値の二概念で、maxTurn既定
  6箇所のみ先行可。陣営同盟リストは静的二分と動的外交の意味差があり
  一括集約は危険（判断事項）。
- 巨大ファイル分割: logistics移行群（2652〜3469行・818行、クロージャ依存
  ゼロ、公開4件）が最安全。両ページ登録が必要。strategic-ai候補は非連続で
  主題が割れ、economy候補は相互参照と二重グローバルの配慮が要る。
- 戦術再開保存の拡張（索敵諸元・兵装）は任意項目追加で安全。復元順序
  （選択復元の後に兵装適用）に注意。
- 商船・鉄道の実工期表示は軍艦の `quoteShipConstructionDays` 方式の横展開で安全。
- 艦載機上限の参照二重化は、実効0で艦級値へ戻る `||` フォールバック2箇所が
  具体的な残差。列挙回帰で差分を確定してから一本化できる。
- WebP検証は `--check`（書き込まず検証のみ）をコード側で用意すれば、
  本人手動のワークフロー更新（ESLint同期＋WebP＋海路nm照合を1回で）に使える。
- 海岸線pad統一・ピンチ流用は実機A/B前提、海路ウェイポイント焼き込みは
  描画専用なら可だが移動経路は両方向監査が前提。今回は見送り候補。

## 実装計画（段階）

1. 定数集約バッチ（改装キー・空母ロール・損傷カテゴリ・FUEL残り＋
   manifestツール読込追随＋回帰）
2. logistics移行群の切り出し（`game/save-migrations.js`、両ページ登録＋
   両ページ読込チェック追加）
3. 戦術再開保存の拡張（索敵諸元・兵装）
4. 商船・鉄道車両の実工期表示（見積もり共有）
5. 艦載機上限参照の一本化（列挙回帰＋ `||` 是正）
6. WebP検証 `--check` 追加（CI配線は本人手動用手順を記録）
7. フル検証（スモーク全件、ESLint、bump-version、海路nm照合）

## 実装結果

1. 定数集約バッチ（`game/constants.js`）: `CARRIER_ROLES`（直書き14箇所＋
   定義1箇所）、`SHIP_MOD_KEYS`（11箇所）、`DAMAGE_CATEGORIES`（二重定義2箇所）、
   `TRANSPORT_SHIP_ROLES`（3箇所）、`STRATEGIC_TURN_HOURS`／
   `TACTICAL_MAX_TURN`（maxTurn既定6箇所＋定義1箇所）を新設し全て凍結。
   FUEL_KEYS取り残し3箇所（ships・aircraft・strategic-world）も正本へ寄せた。
   data層トップレベル参照に備え `tools/build-weapon-art-manifest.js` の
   読込リストへ constants を追加。意味が違う上位集合・優先順リスト・
   hourTurn換算群は対象外として残した。
2. logistics移行群の切り出し: `game/logistics.js` 2652〜3469行（818行）を
   逐語で新規 `game/save-migrations.js`（830行）へ移し、
   `SolomonSaveMigrations` として公開。logistics側は呼び出し時アローの
   委譲ラッパー（公開4件＋`migObject`、別名同一性維持）で、
   logisticsは3,804→2,995行。両HTML・harness loadOrder・ブートガード・
   eslint globals・harness global一覧へ登録し、「両ページとも
   logistics直前に読む」スモークチェックを追加した。
3. 戦術再開保存の拡張: `tacticalUi` 任意項目へ索敵諸元
   （方位・距離・開き角・線数・二段）と兵装（編隊区分・爆弾種別・
   拠点目標方針・魚雷／爆弾）を追加。読込側でホワイトリスト＋クランプ
   正規化し、復元は選択復元の後に適用（選択時の編隊区分リセット回避。
   保存選択が消えていた場合は代替選択へ適用しない）。常設命令ドラフトは
   範囲外。セーブ形式v3不変。
4. 商船・鉄道車両の実工期表示: `quoteMerchantConstructionDays`
   （economy）と `quoteRailVehicleProductionDays`（stockpile）を新設し、
   工作機械・熟練工控除後の係数で評価する見積もりを起工／発注側と
   表示側で共有。表示は「名目約○日・変動」から「工期約○日」へ変更。
   実工期・資源消費は不変。
5. 艦載機上限参照の一本化: `data/ships.js` に `shipAirCap(ship)`
   （改装デルタ込み実効値、0未満は0）を新設し、運用系の直接参照
   （攻撃隊規模・着艦空き容量・配備先表示・変換後退避）と
   `実効値 || 艦級値` フォールバック2箇所（stockpile・strategic-ai）を
   置換。実効0の艦（大和型1945年最終形等）が艦級値へ戻る残差を解消。
   着艦時は上限0の艦への無制限着艦も是正（空き容量0として扱う）。
   図鑑・技術ツリー・AI艦級評価は艦級仕様として class 値を残した。
6. WebP検証 `--check`: `tools/build-weapon-art-manifest.js --check` で
   書き込まず検証のみ行い、生成物（SVG・manifest）が現行ファイルと
   一致しない場合は再生成漏れとして失敗する。不明引数はエラー終了。
   CI配線自体はワークフローが本人手動のため未実施（手順は下記）。

スモーク回帰を追加: 定数正本の順序・凍結、shipAirCap全艦級列挙＋実効0、
戦術再開保存の諸元・兵装往復と不正値クランプ、商船・鉄道見積もりと
実工期の一致・無副作用、両ページ読込チェック。

## 検証

- スモーク全件: 初回は extra の兵器イラスト生成ツール回帰が1件失敗
  （一時複製の対象に `game/constants.js` が無く、読込リスト追加へ
  追随していなかった）。複製対象へ追加し、--check 正常系・陳腐化検知・
  書き込みなし・不明引数の回帰も足して extra 再実行で全合格。
  core／catalog／ui は初回全合格。合計2,436件合格。
- ESLint: `eslint data game map ui tools` クリーン。
- bump-version: `v=20261227-my5e4gur` を両HTMLへ反映。
- 海路nm照合: `node tools/build-sea-route-nm.js --check` OK
  （全476辺 sea 446／river 20／ferry 10）。
- WebP検証: `node tools/build-weapon-art-manifest.js --check` OK
  （85枚、生成物一致）。不明引数は終了コード2で弾くことを確認。
- バランス影響: 定数集約・切り出し・見積もり共有・上限参照一本化とも
  数値変更なし（実効0艦の着艦・配備のみ従来の艦級値フォールバックを
  是正）。セーブ形式v3不変、旧セーブ読込互換維持。

## 判断事項・残課題

- 陣営同盟リストの集約は、静的二分（技術ツリー・諸元）と動的外交判定の
  意味差があるため未実施。やるなら名称を分けて諸元二分用途のみ部分集約。
- hourTurn換算群（戦略72時間換算の直書き約20箇所）は分類して別バッチ。
- 巨大ファイル分割の次点は strategic-ai 河川分離単独（240行）。
  economy改装・修理は相互参照の帰属を決めてから。
- 海岸線pad統一・ピンチ中クリップ流用は実機で引っかかりが確認できた
  場合にセットで実施（スモークでは視覚回帰を機械検証できない）。
- 海路ウェイポイント焼き込みは描画専用なら可。移動経路への適用は
  全辺の両方向照合監査が前提のため未実施。
- CIワークフロー更新は本人手動。完成形の追加手順:
  1. GitHub側現行ワークフロー（ESLintステップ入り）を作業コピーへ
     写し戻して乖離を解消する（作業コピー側は古く、pushで戻さない）。
  2. WebP検証ステップを追加する:
     `sudo apt-get update && sudo apt-get install -y webp` の後、
     環境変数 `WEAPON_ART_WEBP_DECODER=dwebp` で
     `node tools/build-weapon-art-manifest.js --check`。
  3. ついでに `node tools/build-sea-route-nm.js --check` も追加すると
     焼き込み系の陳腐化検知がCIで効く。
  デコード検証は構造破損・切り詰めまでで、VP8本体のビット反転は
  素通りするため目視確認が最終担保である点は従来どおり。
- 公開配信・CI緑化・実機目視は未pushのため未確認。

## push手順・対象・検証方針（2026-12-27 push時）

- ユーザーが「Pushお願いします」と指示。保守性・軽量化の次段階をpushする。
- push前にGitHub main先頭が `10b237f` のままか確認し競合を避ける
  （確認済み: `10b237f480696f18ea808ccaf8bcf2b72ac7350a`）。
- 対象はリモート `10b237f` とのblob SHA照合で確定する。
  `package-lock.json`、`node_modules`、WebP原本、内容不変のmanifest・SVGは
  対象外。`.github/workflows/smoke-test.yml` は作業コピーとGitHub側で
  乖離している既知の差分のため含めない。記録文書の状態表記更新のみの
  残り（前回push結果追記）があれば含める。
- push直前にスモーク全合格とESLintクリーン（`npm install` 後
  `eslint data game map ui tools`）を再確認する。シード再現性の揺れが
  出たら再実行で切り分ける。
- push形式: `/opt/hatch/bin/github push-files --owner pacificwarsimulator-maker --repo PacificWarSimulator --branch main --message "..." --source-dir /home/hatch/workspace/games/PacificWarSimulator --paths-file <NUL区切りパスファイル>`
- push後、main先頭を読み戻して確認する。公開ページへの新バージョン配信と
  CI緑化を確認し、確認できなければ未確認と明記する。

## push結果（2026-12-27）

- コミット `e6619bc0603ff203ecf3bef723e0bd08f6c94b7b`（main、承認カード承認済み）。
- メッセージ：「保守性・軽量化の次段階（定数集約・logistics移行群切り出し・戦術再開保存拡張・実工期表示・艦載機上限一本化・WebP --check）」
- push対象31ファイル（変更29＋新規2）。対象はリモート `10b237f` との
  blob SHA照合で確定し、manifest・SVGは内容不変のため対象外。
  push直前にスモーク全合格（実時間約3分5秒）・ESLintクリーンを再確認した。
- 公開ページへの新バージョン `v=20261227-my5e4gur` の配信とCI緑化は未確認。
