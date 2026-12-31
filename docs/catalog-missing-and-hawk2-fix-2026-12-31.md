# 不足カタログ追加とホークⅡ区分修正（2026-12-31）

## 本人の決定（再提案しない）

- 判定イラストD案（第3波実施・アリゾナ誘爆の差分）は不要（2026-12-31 本人決定）。再提案しない。
- 真珠湾シナリオの判定閾値は問題なし（2026-12-31 本人確認）。再較正は行わない。
- 1手戻しは不要、真珠湾セーブは1スロットでOK（2026-12-31 本人決定。既存記録にもあり）。

## 作業範囲

1. 真珠湾シナリオに出るのに兵器図鑑カタログに無いもの（米軍P-40B、標的艦ユタ、敷設艦など）の洗い出しと追加。
2. タイと中華民国のホークⅡ戦闘機が同じ区分になっていて、かつタイ独自でホークⅡ戦闘機がある問題の修正。同種の重複の全体検索を含む。

## 原則

- 同一型式は国が違っても同性能、国差は解禁年・日数・コスト・上限で表す。史実仕様差のあるものは例外として根拠を記録する。
- 解説文は場面のある読み物調。兵装・改装条件・工期などの仕様を並べた説明文調にしない。自信のない細部の数値は避けて骨格で書く。
- 真珠湾の既定配分300ラン平均418.86点・損失32.29機が動かないこと（表示・図鑑のみ）。動く場合は原因を切り分ける。
- 旧セーブ移行は冪等に行い、初期配備の機数を変えない。

## 調査結果

### ホークの二重区分はⅡではなくⅢ（重要な訂正）

- 二重区分になっていたのはホークⅢ。`hawk_3`（owners CN・TH、TH は supplyOnly）と `th_hawk_3`（タイ専用、性能・生産完全一致）が並存し、図鑑のタイ絞り込みにホークⅢが2件出ていた。
- ホークⅡは `hawk_2` の共有1区分のみで、タイ初期18機（バンコク12・チェンマイ6）には補充経路が無かった。中華民国初期は36機。
- 修正方針: `hawk_2`・`hawk_3` を中華民国専用に戻し、`th_hawk_2` を新設（性能・生産は `hawk_2` と完全一致、supplyOnly でタイ工場生産不可の現行バランスを維持）。タイ初期配備を `th_hawk_2` へ移し、機数は変えない。

### 同種重複（全体検索）

- `westland_wapiti`（豪英共有）と `in_wapiti`（英国所有、性能・生産完全一致、初期配備0機）も同種欠陥。初期配備は共有キーで豪州12・英印12。豪州専用化＋英国初期配備（デリー6・カラチ6）を `in_wapiti` へ移す。生産終了年の差（豪州1938・英印1941上書き）は維持する。
- 英印 `in_*` と `uk_*` の同一陣営内二重区分（lee_enfield、vickers_berthier、37in_mountain、25pdr、universal_carrier、lysander、vengeance、hurricane、valentine、sherman、river_ff）は意図的配分区分の経緯があるため直さず残課題に記録する。
- `cn_su_truck`／`cn_import_truck` は調達経路違いのため記録のみ。意図した共有（米中供与5件、seagull_v、horse等）も残課題に記録する。

### 真珠湾はカタログ未参照

- `map/pearl-harbor-map.js` の MOORINGS 65隻に catalogKey が無く、解決は `game/pearl-harbor-scenario.js` の SHIP_PROFILE のみ。米軍機は US_AIRFIELD_FORCES の note 文字列のみだった。
- 図鑑に無いもの: 米軍P-40B、標的艦ユタ、ギャンブル級駆逐敷設艦、オグララ級敷設艦の4件を新規追加する。
- MOORINGS 65隻中56隻へ catalogKey を付け、正確な対応が無い9隻（アレン、カシャロット、メデューサ、ライジェル、タンジャー、ラマポ、パイロ、キャスター、アルゴンヌ）は誤った艦級へ寄せず未接続として理由を残課題に記録する。
- 解決（hp/armor/aa）は SHIP_PROFILE のままで、得点・損失は動かさない。変更前の実測で基準値（甲標的省略・史実分岐・seed19411207+7919刻み300ラン平均418.86点・損失32.29機）を再現済み。

### 旧セーブ移行の対象確認

- `pendingAirScrap` は所有者・艦名・艦級・数のみで航空機キーを持たないため変換不要。
- `chinaProcurement` 台帳は中華民国の調達記録のため変換しない。
- intelCatalog の旧キーは中華民国・豪州側で現役のため、削除せず新キーへ最大レベル＋注記重複除去で複写統合する。

## 実装内容

### 航空機カタログ（data/aircraft.js、data/tech-tree.js）

- `hawk_2`・`hawk_3` から owners/supplyOnlyOwners のタイ共有を外し中華民国専用へ戻した。
- `th_hawk_2` 新設: 性能・生産は `hawk_2` と完全一致、supplyOnlyOwners でタイ工場生産不可の現行バランスを維持。
- `westland_wapiti` を豪州専用化（owners 削除、解説文も RAAF 中心へ）。
- `p40_b` 新設（米軍）: 性能は `p40b_avg` と完全同値、国差は build のみ（lot12・22日・cost[130,145,185]・minYear1941）。新規 reqTech `us_wpn_p40_b`、dev seq548（547は多摩・木曾型防空軽巡の noDev 採番と重なるため回避）、前提 `us_wpn_p36`、技術ツリー P-40 系譜へ挿入。
  - 副作用: 生産窓導出で P-36 の後継が P-40B となり、P-36 生産終了が1943年→1942年へ1年早まる（史実の生産終了よりは遅く、系譜として自然なため許容）。
- 初期配備（data/strategic-world.js）: バンコク12・チェンマイ6を `th_hawk_2` へ、デリー6・カラチ6を `in_wapiti` へ。機数は不変。

### 艦カタログ（data/ships-allies.js、ui/ship-parametric-art.js）

- `utah_target` 新設: role BB、砲撃0・貫通0・魚雷0、対空2、浮力116（ワイオミング級並み）、build 無し＋catalogYear1935（建造不可・図鑑掲載のみ）。
- `gamble_dm` 新設: クレムソン級から派生、role PB、魚雷0、砲撃12→8、build1935開始・生産終了年上書き1937（data/strategic-world.js）。開発ノードは作らない（noDev。土台のクレムソン級にも reqTech が無いため）。
- `oglala_cm` 新設: role PB、浮力42（オマハ級並み）、build 無し＋catalogYear1935。
- 艦影パラメータ3件追加（ユタは主砲撤去済みで砲塔なし、ギャンブル級は4本煙突・後部敷設甲板、オグララは敷設甲板）。
- 検索用の表記併記: バード級にラップウィング級・ボボリンク等、バッグレイ級にバグレイ、ナーウォル級にナーウォール（note とエピソード両方）。

### 真珠湾接続（map/pearl-harbor-map.js、game/pearl-harbor-scenario.js）

- MOORINGS 65隻中56隻へ catalogKey を付け、未接続9隻は付けない（理由は残課題）。
- US_AIRFIELD_FORCES へ aircraftKeys 配列（ホイーラー p40_b/p40_c/p36、ヒッカム b17_d/b18/a20、フォード島・カネオヘ pby_5、エワ f4f_3/sbd_2/sb2u、ベローズ o47/p40_b、ハレイワ p40_b）。
- createState で state.ships へ catalogKey、飛行場へ aircraftKeys を複写。セーブ検証の静的フィールド再導出に catalogKey と aircraftKeys を加え、改竄セーブで差し替え不可にした。
- 解決（hp/armor/aa・駐機数）は従来どおりで、得点・損失は不変。

### エピソード（ui/weapon-episodes.js）

- 新規5件（p40_b、th_hawk_2、utah_target、gamble_dm、oglala_cm）を場面のある読み物調で追加。
- hawk_3 エピソードのタイ言及を中華民国中心へ書き直し。

### 旧セーブ移行（game/save-migrations.js）

- `migrateSharedAircraftSplits` を傘関数 `migrateRemovedShipClasses` へ接続（戦略セーブ読込・戦術ハンドオフ等の全経路で効く）。形式 v3 不変。
- タイ所有文脈 hawk_2→th_hawk_2、hawk_3→th_hawk_3、英国所有文脈 westland_wapiti→in_wapiti。対象は拠点・艦船の airUnits/airRepairQueue、艦隊 equipmentCargo、stockpileBySide／factionStockpiles／プレイヤー stockpile、factoryQueue itemKey（itemName も更新）、airFlights の squadrons/damagedSquadrons。
- intelCatalog は旧キーを残して新キーへ最大レベル＋注記重複除去で複写統合。中華民国・豪州所有分と chinaProcurement 台帳は変換しない。pendingAirScrap は航空機キーを持たないため対象外。冪等。

### スモーク回帰

- 固定値更新: 艦437・航空411・陸上387・合計1235、エピソード1235、dev 追加件数395、同型対35対（th_hawk_2=hawk_2、p40_b=p40b_avg を追加）。
- 新規回帰5件: 所有陣営の重なりなし＋初期機数、生産カタログの陣営別出し分け、旧セーブ移行の冪等性（合成旧セーブ）、図鑑タイ絞り込みと真珠湾56隻接続・未接続9隻、真珠湾開始状態への複写と改竄耐性。

## 実測・検証

- 真珠湾既定300ラン（甲標的省略・史実分岐・seed19411207+7919刻み）: 変更前・変更後とも平均418.86点・中央値418・日本軍損失平均32.29機で完全一致（表示・図鑑のみの変更であることを確認）。
- 初期配備機数: ホークII 中華民国36・タイ18（th_hawk_2）、ワピチ 豪州12・英国12（in_wapiti）で不変。
- カタログ総数: 艦437・航空411・陸上387・合計1235、エピソード1235。
- 生産カタログ実測: タイ1935年はヴォートのみ、1936年に th_hawk_3 が加わりホークIIは不可。英国1935年は in_wapiti のみで westland_wapiti なし、豪州は westland_wapiti あり。米艦1935〜37年は gamble_dm あり・1938年なし、utah_target/oglala_cm は建造カタログに無い。
- 図鑑実測: タイ絞り込みでホークII（th_hawk_2）・ホークIII（th_hawk_3）各1件。バグレイ／ナーウォール／ボボリンク検索で各艦級に届く。新規5件の詳細描画（艦影SVG・エピソード・入手方法表示）を確認。ユタは主兵装「なし（主砲撤去済み）」・砲撃力0・新規建造不可と表示される。
- スモーク: `npm test` 全セクション合格（core/catalog/extra/ui、OK2891件）。初回は艦影パラメータ未登録で core が1件NGとなり、3艦級分のパラメータ追加後に合格。
- ESLint: `npx eslint data game map ui tools` クリーン。
- bump-version 実行（v=20261231-mybdl6o2、両HTML統一）。
- 海路nm: `node tools/build-sea-route-nm.js --check` 照合OK（全476辺・ウェイポイント462件）。
- 変更ファイルの構文チェック（node --check）全件通過。
- 公開ビルド確認は未実施（未push）。

## 残課題

- 真珠湾の未接続9隻（正確な対応艦級がカタログに無いため catalogKey なし。誤った艦級へ寄せない）:
  - アレン（旧式駆逐艦サンプソン級）、カシャロット（カシャロット級潜水艦）、メデューサ（工作艦）、ライジェル（工作艦）、タンジャー（水上機母艦）、ラマポ（給油艦）、パイロ（弾薬艦）、キャスター（補給艦）、アルゴンヌ（補助艦）。
  - 図鑑へ足す場合は艦影パラメータとエピソードも合わせて1隻ずつ判断する。
- 英印 `in_*` と `uk_*` の同一陣営内二重区分（lee_enfield、vickers_berthier、37in_mountain、25pdr、universal_carrier、lysander、vengeance、hurricane、valentine、sherman、river_ff）は意図的配分区分の経緯があるため今回直していない。統合する場合は配分・生産窓への影響を別途検証する。
- `cn_su_truck`／`cn_import_truck` は調達経路違いのため記録のみ。
- 意図した共有（米中供与5件、seagull_v、horse等）は現行どおり。
- P-36 生産終了が1942年へ1年早まる点（実装内容参照）。気になる場合は P-40B の前提を基礎工学へ変えるか、生産終了年上書きで戻す。
- 公開ビルドでの目視確認は未実施（未pushのため）。

## 未push

- 本作業一式と、前回監査記録1件のpush結果追記。pushは本人の指示・承認待ち。

## 総点検による訂正（2026-12-31、同日追記）

兵器図鑑・識別図譜との総点検（`catalog-encyclopedia-identification-audit-2026-12-31.md`）で次を訂正した。本文の該当記述はこの追記が優先する。

- 真珠湾接続は56隻→55隻、未接続は9隻→10隻（カリフォルニアをコロラド級→テネシー級へ是正、ホイットニーはドビン級接続を外して未接続化）。
- ギャンブル級の生産窓は1935〜1937年→1937〜1938年、生涯上限8隻を追加。
- P-40B生産終了1941年・P-40C生産終了1942年を明示。
