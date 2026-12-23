# ポートランド級重巡洋艦イラスト登録（2026-12-24）

## 目的・範囲

- ユーザー提示のポートランド級重巡洋艦イラスト2枚を
  `portland_ca` へ登録する。
  - 通常絵: `workspace/user/files/2868_2_lgm8.jpg`
  - 火災絵: `workspace/user/files/2869_3_zke9.jpg`
  - 画像を開いてファイル名と内容の対応を確認済み。
- 艦艇は通常絵＋火災絵。図鑑詳細は通常絵のみ、艦艇詳細は
  火災あり・大破で火災絵、識別図譜は現行SVG維持。
- pushは後回しとし、未pushとして報告する。修正試作は作らず、
  そのまま登録する。

## カタログ・兵装の見え方

- カタログキー `portland_ca`「ポートランド級重巡」。
  主砲は20.3cm三連装砲×3基（9門）、高角砲は
  12.7cm単装高角砲×4基（4門）、機銃は12.7mm機銃、
  魚雷・爆雷はなし、搭載機上限4機、対空10。
  対空改装は1943年・1944年の2段階。
- イラストでは前部2基・後部1基の主砲塔配置、中央部の
  水上機2機と射出・格納区画、2本煙突が判読できる。
  側面図のため三連装砲の砲身数、高角砲・機銃の正確な
  基数・口径は絵からは確定できない。魚雷発射管は
  描かれておらず、カタログの「魚雷なし」と矛盾しない。
- 前檣上部に小型の指揮装置状の構造物は見えるが、大型の
  電探アンテナとは断定できない。カタログ説明でも
  対空火器・レーダー増設は1940年代以降と時期を明記している。

## 手順

1. 原寸2048x877 JPEGの上下余白を切り抜き、1280x480 WebP
   quality 80へ変換し、`assets/weapon-art/ship/portland_ca.webp` /
   `portland_ca_fire.webp` へ置く。
2. `node tools/build-weapon-art-manifest.js` でbase64埋め込みSVGと
   `ui/weapon-art-manifest.js` を生成する（push対象は.svgとmanifest、
   WebP原本は作業コピー側に残す）。
3. スモーク回帰を追加する（図鑑詳細は通常絵のみ、艦艇詳細は
   火災あり・大破で火災絵、隣接するノーザンプトン級・
   ニューオーリンズ級へ漏れないこと）。
   登録件数の期待値を艦艇28・火災絵25へ更新する。
4. `node tools/bump-version.js`、スモーク全件、ESLintで検証する。

## 結果・検証

- 原寸2048x877 JPEGの上端109pxから高さ768pxを切り抜き、
  1280x480 WebP quality 80へ変換した（通常絵46,676バイト・
  内容ハッシュ `c404a1fc`、火災絵56,172バイト・`1ab70a3d`）。
  切り抜き後の見え方を目視確認し、船体・主砲塔・水上機・
  艦尾の国旗・火災が欠けていないことを確認した。
- `tools/build-weapon-art-manifest.js` でbase64埋め込みSVG
  （通常62,397バイト、火災75,057バイト）とmanifestを生成した。
  登録総数は艦艇28・火災絵25・潜行絵3・航空機6・陸上装備8、
  合計70枚（従来68枚から+2）。manifest再生成の冪等性を確認した。
  SVG埋め込みWebPと原本のバイト一致はスモーク汎用チェックで
  確認している。
- 表示は従来方針どおり、図鑑詳細は通常絵のみ、艦艇詳細は
  火災あり・大破で火災絵、読み込み失敗時は火災絵→通常絵→
  現行SVGのフォールバック、識別図譜は現行SVG維持。
- スモーク回帰を1件追加した（図鑑詳細は通常絵のみ、艦艇詳細の
  火災切替・フォールバック、ノーザンプトン級・
  ニューオーリンズ級へ漏れないこと）。
  登録件数の期待値を艦艇28・火災絵25へ更新した。
- 検証: スモーク全1,948件合格（core/catalog/extra/ui全セクション
  exit 0）、ESLintクリーン（`npm install` 後 `npm run lint`、
  CI手順と同じ `eslint data game map ui tools`）、
  bump-version実施（`v=20261223-my0b7c32`、両HTML一致）。
- 変更ファイル: `assets/weapon-art/ship/portland_ca.svg`、
  `portland_ca_fire.svg`（WebP原本2件は作業コピー側に残す）、
  `ui/weapon-art-manifest.js`、`tools/smoke/extra.js`、
  `index.html`、`strategic.html`、本記録、`docs/README.md`
  （`package-lock.json` はpush対象外）。
- **未push**。承認カードは出していない。

## 残課題

- 公開ページへの新バージョン配信・CI緑化の確認、
  公開ビルド・実ブラウザでの目視確認。

## push手順・対象・検証方針（2026-12-24）

- ユーザーがpushを依頼した。push前にGitHub main先頭を確認し、
  `e31f8cc` のままであること（競合なし）を確認済み。
- push対象はポートランド級イラスト登録分
  （`assets/weapon-art/ship/portland_ca.svg`、`portland_ca_fire.svg`、
  `ui/weapon-art-manifest.js`、`tools/smoke/extra.js`、
  `index.html`、`strategic.html`、本記録文書、`docs/README.md`）と
  前回残っていた `docs/i121-art-2026-12-24.md` の状態表記更新。
  `package-lock.json` とWebP原本は対象外。
- push直前に `npm install` 後 `npm run lint`（CI手順と同じ
  `eslint data game map ui tools`）とスモーク全件を再実行してから
  pushする。push後はmain先頭を読み戻し、公開ページへの
  新バージョン配信とCI緑化を確認する（確認できなければ未確認と明記）。

## 状態
push済み（コミット `1ee371b`）。公開配信・CI緑化・実機目視は未確認。
