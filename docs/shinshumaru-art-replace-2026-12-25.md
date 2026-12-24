# 神州丸イラスト差し替え（2026-12-25）

## 目的・範囲

- ユーザー提示の神州丸イラスト4枚へ差し替える。
  - 汎用改装前 通常絵: `workspace/user/files/3032_0_ojlo.jpg`
  - 汎用改装前 火災絵: `workspace/user/files/3033_1_ggro.jpg`
  - 汎用改装後 通常絵: `workspace/user/files/3029_2_fsli.jpg`
  - 汎用改装後 火災絵: `workspace/user/files/3030_3_uhlc.jpg`
  - ユーザーが「1枚目と2枚目が汎用改装前、3枚目と4枚目が
    汎用改装後です」と明言。画像を開いて対応を確認済み。
- 既存登録は `lsv_shinshumaru` 通常絵・火災絵のみ（改装後絵なし）。
  今回は通常絵・火災絵を差し替え、改装後通常絵・改装後火災絵を
  新規追加する。
- 艦艇は通常絵＋火災絵。図鑑詳細は改装前通常絵のみ、艦艇詳細は
  火災あり・大破で火災絵、識別図譜は現行SVG維持。
- pushは後回しとし、未pushとして報告する。承認カードは出さない。

## 改装後絵の切り替え条件（判断）

- 間宮で実装済みの改装後 variant（`_refit` / `_refit_fire`）と
  艦級定義 `artRefitMod` を使う。
- 神州丸は基礎対空7、`aa_defense`（1938年〜・LSV+3）で対空10
  （開戦時姿: 7.5cm高射砲6基・九八式20mm高射機関砲4門）、
  `aa_1944`（LSV+7）を重ねて対空17
  （最終時姿: 7.5cm高射砲11基・20mm6門）。
- 改装前絵は対空砲・機銃の台座がほぼ見えず、1939年制式の
  九八式20mm未装備の基礎姿と矛盾しない。改装後絵は艦首・艦尾・
  後部甲板に機銃台座が複数増えており、20mm機関砲を装備した
  開戦時以降の姿に近い。正確な門数・口径は絵からは確定できない。
- したがって切り替え条件は `aa_1944` ではなく `aa_defense`
  施工済みとする。`aa_1944` 条件にすると、開戦時姿（対空10）の
  期間も機銃なしの改装前絵のままになり、年代のずれが大きい。
  間宮（`aa_defense` 段階は連装機銃のみで改装後絵の機銃群に
  届かないため `aa_1944` 条件）とは判断が逆になる。
- 派生艦級（一等輸送艦・二等輸送艦）へ `artRefitMod` が
  継承されないことを確認する（派生時に明示上書きがなければ落とす
  既存仕組み）。

## 手順

1. 原寸2048x877 JPEGの上下余白を切り抜き、1280x480 WebP
   quality 80へ変換し、`assets/weapon-art/ship/lsv_shinshumaru.webp` /
   `lsv_shinshumaru_fire.webp` / `lsv_shinshumaru_refit.webp` /
   `lsv_shinshumaru_refit_fire.webp` へ置く。
2. 艦級定義へ `artRefitMod: 'aa_defense'` を追加する。
3. `tools/build-weapon-art-manifest.js` で base64埋め込みSVGと
   `ui/weapon-art-manifest.js` を生成する
   （push対象は.svgとmanifest、WebP原本は作業コピー側に残す）。
4. スモーク回帰を追加する（図鑑は改装前通常絵のみ、艦艇詳細は
   改装前後×通常／火災の切り替えとフォールバック順、
   一等・二等輸送艦へ漏れないこと、登録件数期待値の更新）。
5. `node tools/bump-version.js`、スモーク全件、ESLintで検証する。

## 結果・検証

- 原寸2048x877 JPEGの上端109pxから高さ768pxを切り抜き、
  1280x480 WebP quality 80へ変換した（改装前通常絵56,862バイト・
  内容ハッシュ `fa4d373d`、改装前火災絵73,548バイト・`ed5a470b`、
  改装後通常絵57,598バイト・`9cc756ae`、改装後火災絵68,540バイト・
  `5c717bc4`）。切り抜き後の改装後通常絵を目視確認し、船体・
  機銃台座・艦尾の国旗が欠けていないことを確認した。
  既存の通常絵・火災絵は差し替え、改装後絵2枚は新規追加。
- `tools/build-weapon-art-manifest.js` で base64埋め込みSVG
  （75,977／98,225／76,961／91,549バイト）とmanifestを生成した。
  登録総数は艦艇29・火災絵26・潜行絵3・改装後絵2・改装後火災絵2・
  航空機6・陸上装備9、合計77枚（従来75枚から+2）。
  manifest再生成の冪等性（再実行でmanifest・SVGとも不変）を確認した。
- 表示は、図鑑詳細は改装前通常絵のみ、艦艇詳細は `aa_defense`
  施工済みで改装後絵（火災あり・大破で改装後火災絵）、
  未施工では改装前絵（火災あり・大破で改装前火災絵）。
  読み込み失敗時は改装後火災絵→改装前火災絵→改装後通常絵→
  改装前通常絵→現行SVGの順で落とす（既存仕組み）。
  識別図譜は現行SVG維持。派生艦級（一等輸送艦・二等輸送艦）へ
  `artRefitMod` は継承されない。
- スモーク回帰を1件追加した（図鑑は改装前通常絵のみ、艦艇詳細の
  改装前後×通常／火災の切り替えとフォールバック順、
  一等・二等輸送艦へ漏れないこと）。登録件数の期待値を
  改装後絵2・改装後火災絵2へ更新した。
- 検証: スモーク全2,123件合格（core/catalog/extra/ui全セクション
  「全て合格」、NG 0件。初回実行では1セクション失敗したが
  再実行で全合格、既知の再現性揺れとみられる）、
  ESLintクリーン（`npm install` 後 `npm run lint`、CI手順と同じ
  `eslint data game map ui tools`）、
  bump-version実施（`v=20261224-my1ygdzn`、両HTML一致）。
- 変更ファイル: `assets/weapon-art/ship/lsv_shinshumaru.svg`、
  `lsv_shinshumaru_fire.svg`、`lsv_shinshumaru_refit.svg`、
  `lsv_shinshumaru_refit_fire.svg`（WebP原本4件は作業コピー側に残す）、
  `ui/weapon-art-manifest.js`、`data/ships-jp.js`、
  `tools/smoke/extra-encyclopedia.js`、`index.html`、`strategic.html`、
  本記録、`docs/README.md`（`package-lock.json` はpush対象外）。
- push済み（コミット `ad88a7d`、初回はTree SHAエラーで失敗し再送で成功）。

## 残課題

- 公開ページへの新バージョン配信・CI緑化の確認、
  公開ビルド・実ブラウザでの目視確認。
