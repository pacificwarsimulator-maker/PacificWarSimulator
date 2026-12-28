# 警戒圏の年代・電探分離 バグチェックと歴史考証 2026-12-28

状態: 監査・修正完了・**未push**（pushは後回し、承認カード未発行）。基準 main `d83cf1c`＋警戒圏分離（未push）、374拠点、カタログ全1,230件、登録総数92枚。正本は `docs/warning-zone-era-radar-2026-12-28.md`。バグ監査と歴史考証を並行実施し、欠陥は修正まで行った。

## バグチェック結果と修正（8件）

本体（`airWarningRangeNm`／`hasPatrolAirNear` と戦術AI・防空常設命令への受け渡し）と真値漏れなしは確認できた。同種欠陥の残存を修正した。

1. **地図表示が旧圏のまま**: `map/solomon-map.js` `isFlightVisible` が基地180nm・艦隊24nm固定で年代・電探・ドクトリン・哨戒機・同盟センサーを反映していなかった。共通ヘルパーへ置換し、同盟基地（飛行場・水上機基地・監視哨）・同盟艦隊もセンサーに含め、`eraYear`・勢力状態・飛行隊を描画側から渡すようにした（`ui/tactical-app.js`）。
2. **監視哨電探の年代先取り**: 電探施設Lv×20nmが年代係数なしで加算され、呼び出し元2か所（戦術AI・航空処理）とも `eraYear` を渡していなかった。年代係数を掛け、目視圏との大きい方を取る形にし、両呼び出し元から `eraYear` を渡した（`game/recon-combat.js`、`game/tactical-ai.js`、`data/aircraft.js`）。
3. **監視哨・不時着場の二重計上**: 戦術AI警戒の基地センサーを飛行場・水上機基地に限定し、ヘルパー側でも監視哨は専用圏（目視／電探の大きい方）のみにした。電探フロア（Lv×20）が目視圏の土台に入る二重計上も除去した（監視哨Lv3＋電探Lv3は1935年134nm→54nm、1944年189nm→69nm）。
4. **CIC半分の判定不整合**: 基地は「電探圏＞目視圏で満額」、艦隊は「電探があれば満額」だった。両経路とも「電探圏＞目視圏で満額」に統一した。
5. **哨戒機判定の緩さ**: 帰投中・触接中・健在機0（損傷のみ）・`null` 混入でも数えていた。`status` が outbound／crossleg、健在機数>0、座標有限を条件に追加した。敵飛行隊・攻撃任務・二段索敵第二波を数えない点は従来どおり。
6. **潜航SS・空艦隊の目視圏**: 生存艦なし・潜航中SSは0nmにした。
7. **CAP迎撃の電探ボーナス年代先取り**: 直掩迎撃の電探倍率（最大1.28）が年代係数なしだった。`warningRadarEraMul` を公開し、CAP側でも年代係数を掛けた。
8. **境界値**: ドクトリンボーナス上限60nm、基地電探Lv上限5でクランプした。

残した点: 艦載電探は大域年代（`setEraYear` 同期前提）に依存し、`eraYear` 引数とのずれは1940年未満の先取り防止のみ。実運用ではターン進行・セーブ読込・戦術生成で同期されるため実害は小さい。哨戒機の方向（敵の反対側180nmでも+10nm）は全周警戒の抽象化として残した。

## 歴史考証と数値調整

方向（目視のみは緩やかに、電探で跳ねる／日米差）は史実の構造と一致する。警戒圏は「センサー到達距離」ではなく「哨戒・前哨・監視網・管制を含む実効警戒圏」として読む前提で、以下を調整した。

- **夜間目視圏** 37〜43nm → **23〜27nm**（昼の約1/3）。電探なし夜間警戒は実質崩壊していたため、最も史実から外れていた点を是正。薄明も0.78→0.65倍。
- **1944年電探+CIC+哨戒** 154nm → **142nm**（約61分）。沖縄ピケットの実績上限約130nm＋哨戒分の帯（135〜145nm）へ。哨戒上乗せ15→10nm、基地電探の前進配置上乗せを哨戒圏×0.6→×0.45にした。
- **ピケット上乗せ** 1942年28→20nm、1944年38→30nm。米空母1942年98→90nm（CXAM/SC実効70〜85nm＋展開分）、1944年119→111nm（SK 75〜100nm＋前方展開の上限）。日本空母1942年は目視圏52nmが主（空母への21号装備は1943年以降が中心という史実に寄せた）。
- 1935年基地目視67nm・艦隊45nmは、哨戒圏・随伴艦展開込みの実効圏として上限で許容し据え置いた（下げると序盤の緊急発進が史実以上に無力化する）。基地電探Lv2の1942年91nm・1944年102nmは米英級大型陸上電探（SCR-270約119nm、Chain Home約104nm）の幅の中。日本陸上電探（編隊54〜70nm級）としては過大だが、「Lv2＝米英級設備への投資」の解釈で許容し、国別係数は入れていない。
- 「電探なしではCIC半分」は真珠湾（SCR-270が約119nmで探知しても管制がなく約50分の警告が無効化）の裏返しとして方向が正しい。監視哨の圏を狭く保つ方針も、沿岸監視員の価値が圏の広さでなく配置位置で決まる史実に合う。通報遅延（中継25分級）は残課題のまま。

## 実測（修正後、実関数、飛行場Lv3・昼）

| 年 | 基地目視のみ | 基地電探Lv2 | 電探Lv2+CIC+哨戒 | 目視のみ夜 | 米空母艦隊 | 日本空母艦隊 |
|---|---|---|---|---|---|---|
| 1935 | 67nm（約29分） | 67nm | 92nm | 23nm | 45nm | 45nm |
| 1941 | 72nm | 84nm | 124nm | 25nm | 81nm | 50nm |
| 1942 | 74nm | 91nm | 131nm | 26nm | 90nm | 52nm |
| 1944 | 77nm（約33分） | 102nm | 142nm（約61分） | 27nm | 111nm | 55nm |
| 1948 | 82nm | 112nm | 152nm | 29nm | — | — |

警告時間は140kt換算。艦隊はヨークタウン級／翔鶴型単艦＋年代同期での実測。

## 検証

- スモーク全合格: OK 2,543件・NG 0件（core/catalog/extra/ui 全セクション合格、シード揺れなし。240ターン長期進行・セーブ往復・日本初期戦略スコアNORMAL 641固定値チェックを含む）。
- ESLintクリーン（`npm install` 後 `eslint data game map ui tools`）、bump-version実施（`v=20261228-my71xiav`）、海路nm `--check` 照合OK（全476辺）。
- スモーク回帰へ夜間圏・監視哨圏・潜航SS 0nm・帰投中哨戒機を数えない・1944年CIC+哨戒145nm以下を追加した。
- 変更ファイル: `game/logistics.js`、`game/recon-combat.js`、`game/tactical-ai.js`、`data/aircraft.js`、`map/solomon-map.js`、`ui/tactical-app.js`、`tools/smoke/extra-operations.js`、`index.html`、`strategic.html`、`docs/README.md`、本記録。push時は `package-lock.json`・`node_modules`・WebP原本・CIワークフロー乖離分を対象外にすること。

## 残課題

- 監視哨通報遅延は未実装のまま（従来どおり）。
- 艦載電探の大域年代依存（同期前提）、哨戒機の方向不問は抽象化として残した。
- 実プレイで1935〜41年の警戒・緊急発進が遅すぎないか、夜間圏の縮小と地図表示圏の変化の手触り確認。
- 公開配信・CI緑化・実機目視は未pushのため未確認。**未push・push承認待ち**。

## push手順・対象・検証方針（2026-12-28 push直前）

- 本人のpush指示により、警戒圏の年代・電探分離＋本監査分をまとめてpushする。
- push前にGitHub main先頭が `d83cf1caf850b8e0beb9ecccdf3f0fef96a35cc4` のままであることを `list_commits` で確認済み（競合なし）。
- 対象は15ファイル: `data/aircraft.js`、`docs/README.md`、新規 `docs/warning-zone-era-radar-2026-12-28.md`、新規本記録、`docs/solomon-short-recheck-2026-12-28.md`（前回残りのpush結果追記）、`game/air-standing-orders.js`、`game/logistics.js`、`game/recon-combat.js`、`game/tactical-ai.js`、`index.html`、`map/solomon-map.js`、`strategic.html`、`tools/smoke/extra-operations.js`、`ui/tactical-app.js`、`ui/wiki.js`。
- `package-lock.json`、`node_modules`、WebP原本92枚、内容不変のmanifest・SVGは対象外。`.github/workflows/smoke-test.yml` は作業コピーとGitHub側で乖離している既知の差分のため含めない。
- 検証方針: push直前に `npm install` 後 `eslint data game map ui tools` とスモーク全件（`node tools/smoke-test.js`）を再実行する。シード再現性の揺れで失敗した場合は再実行で切り分ける。
- push形式: `/opt/hatch/bin/github push-files --owner pacificwarsimulator-maker --repo PacificWarSimulator --branch main --message "警戒圏の年代・電探分離＋バグチェック・歴史考証修正" --source-dir /home/hatch/workspace/games/PacificWarSimulator --paths-file <NUL区切りパスファイル>`。push後、main先頭を読み戻して確認し、公開ページへの新バージョン配信とCI緑化を確認する（確認できなければ未確認と明記）。

### push結果（2026-12-28）

- コミット `eef5b5248115fe6cc5a6a01dbe1242bf65be7734`（main、承認カード承認済み）。push前にmain先頭 `d83cf1c` を確認し競合なし。対象15ファイル。
- push直前検証: ESLintクリーン、スモーク全セクション合格（「全て合格」、exit 0、実時間約2分59秒、シード揺れなし）。
- push後、main先頭が `eef5b52` になっていることを読み戻して確認。新バージョン `v=20261228-my71xiav`、374拠点、カタログ全1,230件、登録総数92枚。
- 公開確認: 公開ページ（strategic.html）は応答しスタート画面が表示されるが、取得コピーにバージョン文字列が含まれないため、新バージョンの配信は未確認。再読み込みで新版になるはず。CI緑化・実機目視・実プレイの手触りも未確認。
- 未pushで残るもの: 本記録のpush結果追記のみ（次回pushに含める）。
