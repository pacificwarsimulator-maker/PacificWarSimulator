# 特設砲艦イラスト登録（2026-12-23）

## 目的・範囲

- ユーザー提示の特設砲艦イラスト2枚を `aux_gunboat` へ登録する。
  - 通常絵: `workspace/user/files/2892_0_pm6e.jpg`（燃えていない商船型、艦首砲1門を判読）
  - 火災絵: `workspace/user/files/2891_1_okqg.jpg`（中央部が燃焼）
  - 画像を開いてファイル名と内容の対応を確認済み。
- 分割・単装砲1門化と合わせて、本人のpush依頼によりpushする。
- 修正試作は作らず、そのまま登録する。

## 留保（砲門数の見え方）

- イラストでは艦首に砲1門のみ判読でき、カタログ兵装
  「12cm単装砲×3門」とは見え方が異なる。艦尾・舷側の砲は
  判読できない。修正するかはユーザーが判断する。

## 手順

1. 原寸2048x877 JPEGの上下余白を切り抜き、1280x480 WebP
   quality 80へ変換し、`assets/weapon-art/ship/aux_gunboat.webp` /
   `aux_gunboat_fire.webp` へ置く。
2. `node tools/build-weapon-art-manifest.js` でbase64埋め込みSVGと
   `ui/weapon-art-manifest.js` を生成する（push対象は.svgとmanifest、
   WebP原本は作業コピー側に残す）。
3. スモーク回帰を追加する（図鑑詳細は通常絵のみ、艦艇詳細は
   火災あり・大破で火災絵、派生艦級へ漏れないこと）。
4. `node tools/bump-version.js`、スモーク全件、ESLintで検証する。

## 結果・検証

- 原寸2048x877 JPEGの上端109pxから高さ768pxを切り抜き、
  1280x480 WebP quality 80へ変換した（通常絵61,900バイト・
  内容ハッシュ `c25e4373`、火災絵76,464バイト・`a1f925b2`）。
  切り抜き後の見え方を目視確認し、船体・艦首砲・火災が
  欠けていないことを確認した。
- `tools/build-weapon-art-manifest.js` でbase64埋め込みSVG
  （通常82,697バイト、火災102,113バイト）とmanifestを生成した。
  登録総数は艦艇22・火災絵21・潜行絵1・航空機2・陸上装備6、
  合計52枚（従来50枚から+2）。SVG埋め込みWebPと原本の
  バイト一致、manifest再生成の冪等性を確認した。
- スモーク回帰を1件追加した（図鑑詳細は通常絵のみ、艦艇詳細は
  無傷・被弾のみ通常絵、火災あり・大破で火災絵、読み込み失敗時は
  火災絵→通常絵のフォールバック、識別図譜は現行SVG維持、
  特設駆潜艇・勢多型河川砲艦へ漏れないこと）。あわせて登録件数の
  期待値を艦艇22・火災絵21へ更新した。
- 検証: スモーク全1,789件合格（core/catalog/extra/ui全セクション
  exit 0）、ESLintクリーン（`npm install` 後 `npm run lint`）、
  bump-version実施（`v=20261222-mxzd6320`、両HTML一致）。
- 変更ファイル: `assets/weapon-art/ship/aux_gunboat.svg`、
  `aux_gunboat_fire.svg`（WebP原本2件は作業コピー側に残す）、
  `ui/weapon-art-manifest.js`、`tools/smoke/extra.js`、
  `index.html`、`strategic.html`、本記録、`docs/README.md`。
  特設砲艦・特設駆潜艇分割分（未push）と合わせて未pushである。

## 残課題

- push判断、公開ビルド・実ブラウザでの目視確認。
- 砲門数の見え方（艦首1門のみ判読、カタログは12cm砲3門）は、
  ユーザー指示「単装砲1門にしてください」によりカタログ側を
  12cm単装砲1門へ変更して解消した
  （記録 `aux-gunboat-single-gun-2026-12-23.md`）。
