# 特設砲艦の主兵装を12cm単装砲1門へ（2026-12-23）

## 目的・指示

- ユーザー指示「単装砲1門にしてください」。登録イラスト
  （通常絵・火災絵）では艦首に砲1門のみ判読できるため、
  特設砲艦 `aux_gunboat` の主兵装を「12cm単装砲×3門」から
  「12cm単装砲1門」へ変更し、文面・数値・艦影を整合させる。
- 分割・イラスト登録分と合わせて、本人のpush依頼によりpushする。
- 前提: 特設砲艦・特設駆潜艇分割とイラスト登録分も未pushだった
  （スモーク1,789件合格時点）。

## 史実との扱い

- 史実には新京丸型（12cm砲3門・爆雷32個）や、でりい丸
  （12cm砲4門）のように複数門を搭載した特設砲艦の実例がある。
- 一方で特設砲艦は徴用母船ごとに兵装がばらつく艦種であり、
  本艦級は「代表例は艦首12cm単装砲1門」として扱う。
  図鑑解説・エピソードでは複数門搭載の実例にも触れ、
  1門が全艦の実態であるかのような断定は避ける。

## 数値調整の考え方

- 現行 gunPower 12 は12cm砲3門前提で、睦月型駆逐艦
  （12cm砲4門・gunPower 12）と同値、第一号型哨戒艇
  （12cm砲2門・8）や海防艦丙・丁型（12cm高角砲2門・8）を
  上回っており、1門化に合わせて引き下げる必要がある。
- 比較対象:
  - 特設駆潜艇 `aux_subchaser`: 8cm砲1門・gunPower 4・貫通2
  - 勢多型河川砲艦: 8cm砲2門・gunPower 6
  - 伏見型河川砲艦: 8cm高角砲1門・gunPower 6・貫通3
  - 第一号型哨戒艇: 12cm砲2門・gunPower 8・貫通4
  - リバティ船: 12.7cm砲1門＋7.6cm砲1門・gunPower 6
- 12cm砲1門の特設砲艦は gunPower 6 が妥当（駆潜艇より重く、
  哨戒艇・海防艦より軽い）。貫通は口径で決まるため4を維持。
- aa 5 は25mm連装機銃×2・13mm機銃による値で主砲は対空砲
  ではないため不変。asw 6（爆雷32個）、浮力24、速力、
  cargo・揚陸も主砲門数と無関係のため不変。
- 建造費用・工期は徴用母船の改装が主であり、砲2門分の差は
  全体に対して小さいため不変とする（派生の勢多型の費用
  [98,84,154] への波及も避ける）。勢多型は gunPower を
  明示上書き（6）しており、貫通の継承値4も不変のため影響なし。

## 変更箇所（予定）

1. `data/ships-jp.js`: aux_gunboat の gunPower 12→6、
   note と armament.main を1門表記へ、sec_m を整合。
2. `ui/weapon-episodes.js`: エピソード文面を代表例1門＋
   複数門実例の注記へ整合。
3. `ui/ship-parametric-art.js`: 識別図譜SVGの砲塔を
   [2,1]（3門）から [1,0]（艦首1門）へ。
4. `tools/smoke/catalog.js` / `tools/smoke/extra.js`:
   回帰期待値を1門・gunPower 6 へ更新。
5. `node tools/bump-version.js`、スモーク全件、ESLintで検証。

## 結果・検証

- `data/ships-jp.js`: aux_gunboat の gunPower 12→6（貫通4維持）、
  note・armament.main を「艦首12cm単装砲1門」へ、sec_m を
  「艦首12cm単装砲・25mm機銃」へ統一。aa・asw・浮力・速力・
  建造費用・工期は上記の理由で不変。派生の勢多型河川砲艦は
  gunPower 明示上書き・費用不変のため影響なし。
- `ui/weapon-episodes.js`: 代表例1門＋新京丸型3門の実例注記へ整合。
- `ui/ship-parametric-art.js`: 識別図譜SVGの砲塔を [2,1] から
  [1,0]（艦首1門）へ変更し、イラストと見え方を合わせた。
- スモーク期待値を更新（catalog: gunPower 6・1門表記、
  extra: 図鑑HTMLの1門表記）。
- bump-version実施（`v=20261223-mxzddbiz`、両HTML一致）。
- 検証: スモーク全1,789件合格（core/catalog/extra/ui
  全セクション「全て合格」、exit 0）、ESLintクリーン
  （`npm install` 後 `npm run lint`、CI手順と同じ
  `eslint data game map ui tools`）。
- 変更ファイル: `data/ships-jp.js`、`ui/weapon-episodes.js`、
  `ui/ship-parametric-art.js`、`tools/smoke/catalog.js`、
  `tools/smoke/extra.js`、`index.html`、`strategic.html`、
  本記録、`docs/README.md`、`docs/aux-gunboat-art-2026-12-23.md`
  （留保の解消を追記）。分割・イラスト登録分と合わせて未push。

## 残課題

- push判断（分割・イラスト登録分と合わせて未push）。
- 公開ビルド・実ブラウザでの目視確認はpush後。

## push記録（2026-12-23）

- 本人の「Pushお願いします」により、特設砲艦・特設駆潜艇分割、
  特設砲艦イラスト登録、単装砲1門化の未push分をまとめてpushする。
- push前確認: GitHub main先頭は `0b3bba0`（条約港停泊・松花江結氷の
  記録反映）で競合なし。
- push対象18ファイル: `data/ships-jp.js`、`data/ships-allies.js`、
  `data/strategic-world.js`、`game/logistics.js`、
  `ui/weapon-episodes.js`、`ui/ship-parametric-art.js`、
  `ui/tactical-modals.js`、`ui/weapon-art-manifest.js`、
  `assets/weapon-art/ship/aux_gunboat.svg`、
  `assets/weapon-art/ship/aux_gunboat_fire.svg`、
  `tools/smoke/catalog.js`、`tools/smoke/extra.js`、
  `docs/aux-gunboat-subchaser-split-2026-12-23.md`、
  `docs/aux-gunboat-art-2026-12-23.md`、本記録、`docs/README.md`、
  `index.html`、`strategic.html`。
  WebP原本2件と `package-lock.json` はpush対象外。
- push直前検証（スモーク・ESLint）と公開確認の結果は、
  push後の報告に記載する。新バージョンは `v=20261223-mxzddbiz`。
