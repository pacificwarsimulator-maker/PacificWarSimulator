# 真珠湾マップ品質改善 ステップ1「海岸線・湾の形状を精密化」実装（2026-12-30）

状態: 実装済み・未push（本人の指示「その後に海岸線・湾の形状を精密化もお願いします」）。
pushは後回しで、承認カードは出さない。未push分として記録文書1件の
push結果追記が残っている（本実装とは別）。

## 正本・範囲

- 正本は試作記録 `docs/pearl-harbor-map-quality-step1-prototype-2026-12-30.md`
  と試作生成スクリプト `~/workspace/prototypes/pearl-harbor-map-quality/prototype.py`
  の推し案座標（海岸線1本77点＋フォード島11点）。
- 変えるのは `map/pearl-harbor-map.js` の海岸線・入り江・フォード島の
  ポリゴン形状と描画方式だけ。表示範囲・投影・初期表示B案・アンカー
  （飛行場・係留・施設・地点・進入点）・戦闘解決・セーブ形式・当たり判定の
  対象は変えない。
- ラベル重なり（ステップ3）・地形質感（ステップ4）・飛行場描画（ステップ2）・
  ズーム描画（ステップ5）は今回触らない。

## 実装方針

- 旧方式（陸14点＋水域切り取り7枚＋フォード島8点・矩形周囲水路）を廃止し、
  南岸→湾口→西・中・東・南東入り江を一筆書きする海岸線1本と、
  細長いフォード島ポリゴンに差し替える。
- 描画時は制御点を通るCatmull-Rom補間で滑らかにする（試作で確認済み。
  Chaikinの角落としは入り江の奥が膨らむため使わない）。
  補間済み点列はモジュール初期化時に1回だけ計算し、描画と陸／水判定で共用する。
- 陸／水判定 `isLand(lat, lon)` を公開し、スモーク回帰で固定する:
  飛行場4件は陸側、係留艦は乾ドック艦を除き水側、甲標的の侵入経路
  （湾口→主水道→射点）が水域内を通ること。

## 検証計画

- スモーク全合格、ESLintクリーン（`eslint data game map ui tools`）、
  bump-version、海路nm `--check`。
- スモークのシード再現性の揺れが知られているため、失敗した場合は
  再実行で切り分ける。
- 実機・実ブラウザでの目視、公開配信・CI緑化は未pushのため未確認と明記する。

## 結果

- `map/pearl-harbor-map.js`: 旧方式（陸14点＋水域切り取り7枚＋フォード島8点・
  矩形周囲水路）を廃止し、海岸線1本77点＋フォード島11点へ差し替えた。
  Catmull-Rom補間済み点列（陸613点・フォード島89点）を初期化時に1回計算し、
  描画と新設の陸／水判定 `isLand(lat, lon)` で共用する。
  `WATER_POLYGONS`／`LAND_POLYGONS` の公開は廃止し、`COASTLINE`／
  `LAND_POLYGON`／`FORD_POLYGON`／`isLand` を公開する（他モジュールからの
  旧公開への参照は無いことを検索で確認）。
- 試作座標からの微調整: 補間で入り江東岸がユタ・ローリー・デトロイトへ
  寄り係留アンカーが陸側に入ったため、西入り江東岸下部・半島先端・
  フォード島西岸／北西岸の制御点を東・北へ寄せた。アンカー自体は不変。
  結果、飛行場4件は陸側、係留艦24隻は全て水側、甲標的侵入経路と
  ネバダ出港航路は水域内（機械確認済み）。
- `tools/smoke/catalog-map.js`: 回帰2件追加（点数・飛行場陸側・係留艦水側・
  NaN判定、甲標的／ネバダ経路の水域内）。
- 描画自己確認: 補間済みポリゴンを全体・真珠湾拡大で描画し、入り江の
  枝分かれ、フォード島の細長い島形、バーバーズポイントの張り出し、
  キーイ礁湖〜ホノルル港の弧、係留位置が水側にあることを目視確認した。
- 検証: スモーク全て合格（exit 0、シード揺れなし）、ESLintクリーン
  （`eslint data game map ui tools`）、海路nm `--check` 照合OK
  （全476辺・ウェイポイント全462件）、bump-version
  `v=20261230-my9gnhj8`（両HTML一致）。
- 変更ファイル: `map/pearl-harbor-map.js`、`tools/smoke/catalog-map.js`、
  `index.html`、`strategic.html`、本記録と `docs/README.md` 索引。
  `package-lock.json` は `npm install` で更新されたが従来どおりpush対象外。
- **未push・push承認待ち**（承認カードは出していない）。未push分には本実装に
  加えて記録文書1件のpush結果追記が残る。実機・実ブラウザでの目視確認、
  公開配信・CI緑化は未pushのため未確認。
- 残課題: ステップ2（飛行場・施設描画。ヒッカム滑走路が海岸線に掛かる件含む）、
  ステップ3（ラベル・アイコン重なり、待機中隊の画面端チップ）、
  ステップ4（地形質感・陰影。北側の陸単色）、ステップ5（ズーム描画）。

## push手順・対象・検証方針（2026-12-30 本人「Pushお願いします」）

- push前にGitHub main先頭が `8d1b626` のままか確認する（確認済み、競合なし）。
- push対象は前回push（2026-12-30 01:31 UTC）以降に更新されたファイルから
  `package-lock.json` を除く7件: 本記録、`docs/README.md`、
  `docs/pearl-harbor-initial-zoom-implementation-2026-12-30.md`（push結果追記）、
  `index.html`、`strategic.html`、`map/pearl-harbor-map.js`、
  `tools/smoke/catalog-map.js`。`node_modules`、WebP原本、内容不変の
  manifest・SVGは対象外。`.github/workflows/smoke-test.yml` は既知の
  乖離のため含めない。
- push直前にスモーク全合格とESLintクリーン
  （`npm install` 後 `eslint data game map ui tools`）を再確認する。
  スモーク失敗時はシード再現性の揺れを再実行で切り分ける。
- push形式: `/opt/hatch/bin/github push-files --owner pacificwarsimulator-maker
  --repo PacificWarSimulator --branch main --source-dir
  /home/hatch/workspace/games/PacificWarSimulator --paths-file <NUL区切り>`
- push後、main先頭を読み戻して確認し、公開ページへの新バージョン配信と
  CI緑化を確認する。確認できなければ未確認と明記する。

## push結果（2026-12-30）

- コミット `1e0f98a`（main、承認カード承認済み）。push対象7ファイル。
- push直前にESLintクリーン、スモーク全セクション合格（「全て合格」、
  exit 0、約3分0秒、シード揺れなし）を再確認した。
- push後、main先頭が `1e0f98a` になっていることを読み戻して確認した。
  新バージョンは `v=20261230-my9gnhj8`（両HTML一致）、374拠点、
  カタログ全1,230件、登録総数92枚。
- 公開ページは応答しスタート画面が表示されるが、取得テキストに
  バージョン文字列が含まれないため新バージョン配信そのものは未確認。
  CI緑化も未確認。実機・実ブラウザでの目視確認と実プレイの手触りも未確認。
- 本追記のみが作業コピー側に残り、次回pushに含められる。
