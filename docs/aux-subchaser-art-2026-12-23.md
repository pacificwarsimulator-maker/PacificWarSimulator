# 特設駆潜艇イラスト登録（2026-12-23）

## 目的・範囲

- ユーザー提示の特設駆潜艇イラスト2枚を `aux_subchaser` へ登録する。
  - 通常絵: `workspace/user/files/2889_2_pfpl.jpg`
    （燃えていない小型徴用船型、艦首砲1門、艦尾に爆雷状の円筒）
  - 火災絵: `workspace/user/files/2890_3_ca3n.jpg`
    （前部甲板・艦橋周辺・搭載艇が燃焼）
  - 画像を開いてファイル名と内容の対応を確認済み。
- 登録時点ではpushを後回しとした。その後ユーザーの依頼により
  2026-12-23にpushする（下記「push」）。
- 修正試作は作らず、そのまま登録する。

## 兵装の見え方

- カタログ兵装は「8cm単装砲×1基(1門)」、13mm連装機銃、
  爆雷投射機×2・爆雷36個（聴音機装備）。
- イラストでは艦首砲1門、艦橋上の機銃、艦尾の爆雷状円筒が
  判読でき、門数は整合する。口径（8cmかどうか）と爆雷個数・
  聴音機は絵からは判読できない。

## 手順

1. 原寸2048x877 JPEGの上下余白を切り抜き、1280x480 WebP
   quality 80へ変換し、`assets/weapon-art/ship/aux_subchaser.webp` /
   `aux_subchaser_fire.webp` へ置く（特設砲艦と同じ切り抜き）。
2. `node tools/build-weapon-art-manifest.js` でbase64埋め込みSVGと
   `ui/weapon-art-manifest.js` を生成する（push対象は.svgとmanifest、
   WebP原本は作業コピー側に残す）。
3. スモーク回帰を追加する（図鑑詳細は通常絵のみ、艦艇詳細は
   火災あり・大破で火災絵、派生艦級へ漏れないこと）。
   特設砲艦の既存チェックにある「特設駆潜艇へ漏れない」
   （`manifest.path('ship', 'aux_subchaser', false) === null` 等）は
   登録に合わせて更新する。
4. `node tools/bump-version.js`、スモーク全件、ESLintで検証する。

## 結果・検証

- 原寸2048x877 JPEGの上端109pxから高さ768pxを切り抜き
  （特設砲艦と同じ切り抜き）、1280x480 WebP quality 80へ
  変換した（通常絵50,866バイト・内容ハッシュ `d5009c06`、
  火災絵55,758バイト・`b1fa3fa1`）。切り抜き後の見え方を
  目視確認し、船体・艦首砲・艦尾爆雷・火災が欠けていない
  ことを確認した。
- `tools/build-weapon-art-manifest.js` でbase64埋め込みSVG
  （通常67,985バイト、火災74,505バイト）とmanifestを生成した。
  登録総数は艦艇23・火災絵22・潜行絵1・航空機2・陸上装備6、
  合計54枚（従来52枚から+2）。manifest再生成の冪等性を確認した。
  SVG埋め込みWebPと原本のバイト一致はスモーク汎用チェックで
  確認している。
- 表示は従来方針どおり、図鑑詳細は通常絵のみ、艦艇詳細は
  無傷・被弾のみ通常絵、火災あり・大破で火災絵、読み込み
  失敗時は火災絵→通常絵→現行SVGの二段フォールバック、
  識別図譜は現行SVG維持。
- スモーク回帰を1件追加した（図鑑詳細は通常絵のみ、艦艇詳細の
  火災切替・フォールバック、第十三号型駆潜艇へ漏れないこと）。
  あわせて特設砲艦の既存チェックを更新し（特設駆潜艇は登録済み
  のため砲艦絵が混ざらないことの確認へ変更）、登録件数の
  期待値を艦艇23・火災絵22へ更新した。
- 検証: スモーク全1,790件合格（core/catalog/extra/ui全セクション
  exit 0）、ESLintクリーン（`npm install` 後 `npm run lint`、
  CI手順と同じ `eslint data game map ui tools`）、
  bump-version実施（`v=20261223-mxzdl8eu`、両HTML一致）。
- 変更ファイル: `assets/weapon-art/ship/aux_subchaser.svg`、
  `aux_subchaser_fire.svg`（WebP原本2件は作業コピー側に残す）、
  `ui/weapon-art-manifest.js`、`tools/smoke/extra.js`、
  `index.html`、`strategic.html`、本記録、`docs/README.md`
  （`package-lock.json` はpush対象外）。

## push（2026-12-23）

- ユーザーの「Pushお願いします」により本登録分をpushする。
- push前にGitHub main先頭が `981749f` のままであることを
  確認した（競合なし）。
- push対象8ファイル: `assets/weapon-art/ship/aux_subchaser.svg`、
  `assets/weapon-art/ship/aux_subchaser_fire.svg`、
  `ui/weapon-art-manifest.js`、`tools/smoke/extra.js`、
  `index.html`、`strategic.html`、本記録、`docs/README.md`。
  WebP原本2件と `package-lock.json` はpush対象外。
- push直前に再検証した: `npm install` 後 `npm run lint` で
  ESLintクリーン、スモーク全1,790件合格
  （core/catalog/extra/ui全セクション「全て合格」）。
- 新バージョンは `v=20261223-mxzdl8eu`。

## 残課題

- 公開ページへの新バージョン配信・CI緑化の確認、
  公開ビルド・実ブラウザでの目視確認。
