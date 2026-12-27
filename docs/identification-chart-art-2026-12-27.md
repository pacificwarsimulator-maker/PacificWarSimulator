# 識別図譜への兵器イラスト反映（案A）（2026-12-27）

状態: 実装完了・未push（承認カードは出さない）。

## 依頼と確定

ゲームマスターから「識別図譜に兵器イラストが反映されていないのでチェックお願いします」。
チェック記録 `docs/identification-chart-art-check-2026-12-27.md` と試作
`~/workspace/prototypes/identification-chart-art/`（案A・案B）を確認し、
ゲームマスターが「案Aでお願いします」と確定した。

## 仕様（案A）

- 登録ありは通常絵を全幅表示する。艦艇はSVG艦影と差し替え、
  航空機・陸上兵器は諸元の上に追加する。高さ上限を設ける。
- 敵Lv1・Lv2は諸元の伏せ方と釣り合わせるため現行表示のまま
  （艦艇はSVG艦影、航空機・陸上は無画像）。
  自軍・同盟軍・敵Lv3のみイラストを表示する。
- 未登録は現行SVG／無画像のまま。火災絵・潜行絵・改装後絵は使わない
  （間宮・神州丸は改装前通常絵）。
- 年代注記を切り替える。イラストは時期固定の通常絵である旨を示し、
  未登録・敵Lv1・Lv2の艦影は表示年代の姿である旨を残す。
- `loading="lazy"`・寸法属性による縦横比予約・読み込み失敗時の
  フォールバック（艦艇は現行SVG、航空機・陸上は無画像）を入れる。
- wiki文面を実態に合わせる。旧セーブ移行なし、セーブ形式v3不変。

## 実装方針

- `ui/tactical-modals.js` の `renderCatalogModal` が識別図譜の描画経路。
  `buildShipCatalogArt` はSVG艦影生成（フォールバック兼用）として維持し、
  識別図譜エントリ用のイラスト表示を別に組み立てる。
  既存スモークが `buildShipCatalogArt` のSVG契約（通常絵のみ・
  火災表現なし）を多数検証しているため、この契約は壊さない。
- イラスト参照は `SolomonWeaponArtManifest.path(kind, key, 'normal')`。
  種別は艦艇 `ship`、航空機 `air`、陸上 `ground`。
- 表示可否は `isFr || lv >= 3`（自軍・同盟は lv=3 扱いの現行判定と一致）。

## 検証計画

- スモーク全合格（識別図譜イラストの回帰を追加する）。
- ESLint（`eslint data game map ui tools`）クリーン。
- bump-version、海路nm `--check`。
- スモークのシード再現性の揺れが出た場合は再実行で切り分ける。

## 結果・残課題

- `ui/tactical-modals.js`: `buildCatalogEntryArt(kind, key, name, opts)` を
  新設し公開。艦艇・航空機・陸上の3経路とも `allowArt: isFr || lv >= 3`
  で判定し、登録通常絵を全幅表示、敵Lv1・Lv2・未登録は現行表示のまま。
  艦艇はSVGを隠して併記し読み込み失敗時に戻す。航空機・陸上は
  諸元の上に追加し、失敗時は絵ごと消す。`loading="lazy"`・寸法属性・
  「登録イラスト（通常絵）」注記付き。艦艇一覧の年代注記も
  「登録イラストがある艦艇は通常絵（時期固定）／未登録・敵Lv1・Lv2の
  艦影は表示年代の姿」へ切り替えた。
- `ui/common.css`: `.cat-art-*` を追加。艦艇は8:3・高さ上限200px、
  航空機・陸上は16:9・高さ上限280px、低高さ端末では38dvh。
- `ui/wiki.js`「識別図譜」項目と `ui/weapon-encyclopedia.js` の艦影注記を
  実態へ合わせた。
- `tools/smoke/core.js`: 回帰1件追加（登録通常絵・敵Lv1/Lv2相当の
  非表示・未登録フォールバック・改装後絵を使わないこと・
  lazy/寸法/onerror・altエスケープ・3経路の判定一致）。
  初回は回帰側の判定文字列（onerror内のクラス名）で1件落ち、
  判定を直して再実行で合格。シード再現性の揺れは出ていない。
- 検証: スモーク全2,437件合格（core/catalog/extra/ui 全セクション
  exit 0、「全て合格」）、ESLint（`eslint data game map ui tools`）
  クリーン、海路nm `--check` OK（全476辺 sea 446 / river 20 / ferry 10）、
  bump-version 実施（`v=20261227-my5lbp4o`、両HTML一致）。
- セーブ形式v3不変（表示のみの変更、旧セーブ移行なし）。
- 残課題: 実機・実ブラウザでの目視確認（高さ上限の見え方、
  一覧の長さ）、公開配信・CI緑化は未pushのため未確認。

## push手順・対象・検証方針（2026-12-27）

- ゲームマスターの指示により、識別図譜チェック記録と案A実装をpushする。
- push前にGitHub main先頭が `e6619bc` のままか確認し、競合を避ける。
- push対象はリモート `e6619bc` とのblob SHA照合で確定する。
  想定対象は `ui/tactical-modals.js`、`ui/common.css`、`ui/wiki.js`、
  `ui/weapon-encyclopedia.js`、`tools/smoke/core.js`、`index.html`、
  `strategic.html`、`docs/README.md`、識別図譜チェック記録と本記録、
  前回残りの `docs/maintainability-lightweight-2026-12-27.md`
  push結果追記である。
- `package-lock.json`、`node_modules`、WebP原本、内容不変の
  manifest・SVGは対象外。`.github/workflows/smoke-test.yml` は
  作業コピーとGitHub側で乖離している既知の差分のため含めない。
- push直前にスモーク全合格とESLintクリーン
  （`npm install` 後 `eslint data game map ui tools`）を再確認する。
  スモークのシード再現性の揺れが出た場合は再実行で切り分ける。
- push形式は `/opt/hatch/bin/github push-files`（owner
  `pacificwarsimulator-maker`、repo `PacificWarSimulator`、branch
  `main`、NUL区切りパスファイル）とする。
- push後はmain先頭を読み戻して確認し、公開ページへの新バージョン
  配信とCI緑化を確認する。確認できなければ未確認と明記する。

## push結果（2026-12-27）

- コミット `d05cd03b908c3080ba496c0286a7e459e44d3c15`（main、
  承認カード承認済み）。push前にmain先頭が `e6619bc` のままである
  ことを確認し、競合なし。
- push対象は11ファイル（変更9＋新規2）。対象はリモート `e6619bc`
  とのblob SHA照合（assets・`.github`・`node_modules` 除外の
  全356ファイル照合）で確定した。`package-lock.json`、
  `node_modules`、WebP原本、内容不変のmanifest・SVG、
  `.github/workflows/smoke-test.yml` は対象外。
- push直前にスモーク全セクション合格（「全て合格」、実時間
  約3分3秒、シード再現性の揺れなし）とESLintクリーン
  （`npm install` 後 `eslint data game map ui tools`）を再確認した。
- push後、main先頭が `d05cd03` になっていることを読み戻して
  確認した。新バージョンは `v=20261227-my5lbp4o`、374拠点、
  カタログ全1,230件、登録済みイラスト85枚。
- 公開ページは応答しスタート画面が表示されるが、取得コピー
  （2026-12-27 10:10 UTC取得）にバージョン文字列が含まれないため、
  新バージョンの配信そのものは未確認。再読み込みで新版になるはず。
- CI緑化はActions結果の読み取り手段がこの経路にないため未確認。
  GitHub側のCI表示で確認をお願いする。
- 実機・実ブラウザでの目視確認も未確認。
- 本節（push結果追記）のみが作業コピー側に未pushで残る。
  次回pushに含められる。
