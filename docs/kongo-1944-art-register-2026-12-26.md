# 金剛型戦艦（1944年・対空強化）イラスト登録（2026-12-26）

## 状態

- 実装済み・未push・push承認待ち（承認カードは出していない）。
- GitHub main 最新 `79363e3`、374拠点、カタログ全1,233件、
  登録済みイラスト83枚を起点とする。

## 目的・範囲

- ユーザー提示の金剛型戦艦1944年イラスト2枚を登録する。
  - 通常絵: `workspace/user/files/3072_7_970i.jpg`（2048x877 JPEG）
  - 火災絵: `workspace/user/files/3073_8_tvvv.jpg`（2048x877 JPEG）
- ユーザー明言（2026-12-26）: 「次は金剛型戦艦1944年のイラストです」
- 登録先はキー `kongo_1944_bb`「金剛型高速戦艦（対空強化）」。
  - 通常絵: `assets/weapon-art/ship/kongo_1944_bb.webp`
  - 火災絵: `assets/weapon-art/ship/kongo_1944_bb_fire.webp`
  - 艦艇画像は上下余白を切り抜いた1280x480 WebP quality 80。
  - manifestは `tools/build-weapon-art-manifest.js` で生成する。
- 艦艇は通常絵＋火災絵。図鑑詳細は通常絵のみ、艦艇詳細は
  火災あり・大破で火災絵、識別図譜は現行SVG維持。
- 登録総数は83枚→85枚になる見込み（艦艇31→32・火災絵28→29）。
- 第一次改装絵（`kongo_1935_bb`）・第二次改装絵（`kongo_bb`）が
  1944年へ漏れず、1944年絵も他時期へ漏れないことを固定する。

## 歴史考証（1944年対空強化後の姿）

- 1944年の対空強化は、金剛・榛名が副砲の一部を撤去して
  25mm機銃を大量増設し、12.7cm連装高角砲を増備した姿。
  比叡・霧島は1942年に失われこの形態にはならなかった。
- 主砲36cm連装砲×4基（8門）、副砲15cm単装×8、
  高角砲12.7cm連装×6基（12門）、25mm機銃群（約100挺級）が
  カタログ兵装文面。
- 電探は21号・13号・22号級の搭載が1943年以降に進み、
  カタログの電探値 `[12, 35]` と合わせ、艦橋頂部の
  格子状アンテナ等が絵に含まれることを確認する。
- 艦尾側の射出機・クレーンと水上偵察機は1944年時点の
  艦載水偵運用と合う。甲板上航空機・国旗はイラスト側で
  許容する既存方針どおり。

## 手順

1. 原寸2048x877 JPEGの上下余白を切り抜き、1280x480 WebP
   quality 80へ変換し、`kongo_1944_bb.webp` /
   `kongo_1944_bb_fire.webp` へ置く。切り抜き後の見え方
   （檣・艦橋・電探・主砲塔・高角砲・機銃・射出機・水上機・
   国旗・火災）を目視確認する。
2. `node tools/build-weapon-art-manifest.js` でbase64埋め込みSVGと
   `ui/weapon-art-manifest.js` を生成する（push対象は.svgとmanifest、
   WebP原本は作業コピー側に残す）。WebPデコード検証を含む。
3. スモーク回帰を更新・追加する（図鑑詳細は通常絵のみ、艦艇詳細は
   火災あり・大破で火災絵、他時期へ漏れないこと）。
   登録件数の期待値を艦艇32・火災絵29へ更新する（合計83→85枚）。
4. `node tools/bump-version.js`、スモーク全件、ESLint
   （`npm install` 後 `eslint data game map ui tools`）、
   海路nm照合（`node tools/build-sea-route-nm.js --check`）で検証する。

## 結果・検証

- 原寸2048x877 JPEGの上端90pxから高さ768pxを切り抜き
  （第一次・第二次改装絵と同じ構図合わせ）、1280x480 WebP
  quality 80へ変換した（通常絵79,282バイト・内容ハッシュ
  `ef05668b`、火災絵86,804バイト・`e577e9ac`）。変換後の絵を
  目視確認し、檣・艦橋・艦橋頂部の格子状電探アンテナ・主砲塔・
  高角砲・機銃・射出機・水上偵察機・クレーン・艦尾の国旗・
  火災が欠けていないことを確認した。
- 歴史考証の確認結果: 櫓型艦橋頂部の電探、主砲36cm連装砲
  4基8門（前部2基・後部2基）、副砲の舷側配置の減少、
  12.7cm高角砲級と25mm機銃の増設が見え、1944年対空強化後の
  姿として妥当。カタログ兵装（副砲×8・高角砲12.7cm連装×6基・
  25mm機銃群約100挺級）および電探値 `[12, 35]` と矛盾しない。
- `tools/build-weapon-art-manifest.js` でbase64埋め込みSVG
  （通常105,873バイト、火災115,901バイト）とmanifestを生成した。
  登録総数は艦艇32・火災絵29・潜行絵3・改装後絵2・
  改装後火災絵2・航空機8・陸上装備9、合計85枚
  （従来83枚から+2）。manifest再生成の冪等性
  （再実行でmanifest・SVGとも不変）と、Pillowデコーダ明示指定
  （`WEAPON_ART_WEBP_DECODER=pillow`）での全件WebPデコード検証を
  確認した。WebP原本は作業コピー側に残し、push対象は
  `.svg` とmanifestである。
- スモーク回帰を1件追加し、第一次・第二次改装側の回帰も
  1944年絵登録後の形へ更新した（図鑑詳細は通常絵のみ、
  艦艇詳細の火災切替・フォールバック、他時期へ漏れないこと、
  `artRefitMod` を持たないこと）。登録件数の期待値を
  艦艇32・火災絵29へ更新した。
- 検証: ESLintクリーン（`npm install` 後
  `eslint data game map ui tools`）、bump-version実施
  （`v=20261226-my4eq65h`、両HTML一致）、海路nm照合OK
  （全476辺）。スモーク全件合格（core/catalog/extra/ui
  全セクション「全て合格」、exit 0、実時間約2分30秒）。
  セーブ形式v3は不変（イラストのみの変更で旧セーブ移行は不要）。
- 変更ファイル: `assets/weapon-art/ship/kongo_1944_bb.svg`、
  `kongo_1944_bb_fire.svg`（WebP原本2件は作業コピー側に残す）、
  `ui/weapon-art-manifest.js`、`tools/smoke/extra-encyclopedia.js`、
  `index.html`、`strategic.html`、本記録、`docs/README.md`
  （`package-lock.json`・`node_modules` はpush対象外。
  前回push結果追記の未push変更も作業コピーに残っている）。
- 未push・push承認待ち。

## 残課題

- 公開ページへの新バージョン配信・CI緑化の確認、
  公開ビルド・実ブラウザでの目視確認（push後）。

## push手順・対象・検証方針（2026-12-26 push実施分）

- ユーザー依頼により本変更分をpushする。承認カードが出たら
  ユーザーが承認する。
- push前にGitHub main先頭が `79363e3` のままか読み戻して確認し、
  競合があれば中止して報告する。
- push対象候補: `assets/weapon-art/ship/kongo_1944_bb.svg`、
  `kongo_1944_bb_fire.svg`、`ui/weapon-art-manifest.js`、
  `tools/smoke/extra-encyclopedia.js`、`index.html`、
  `strategic.html`、本記録、`docs/README.md`、および前回残っていた
  `docs/kongo-refit2-art-register-2026-12-26.md` のpush結果追記。
  `package-lock.json`、`node_modules`、WebP原本2件は対象外。
  リモートと内容不変のファイルはSHA照合で除外する。
- push直前にスモーク全件とESLint（`npm install` 後
  `eslint data game map ui tools`）を再実行する。スモーク失敗時は
  シード再現性の揺れを再実行で切り分ける。
- push形式: `/opt/hatch/bin/github push-files --owner
  pacificwarsimulator-maker --repo PacificWarSimulator --branch main
  --message ... --source-dir
  /home/hatch/workspace/games/PacificWarSimulator
  --paths-file <NUL区切りパスファイル>`
- push後、main先頭を読み戻して確認する。公開ページへの
  新バージョン `v=20261226-my4eq65h` 配信とCI緑化を確認し、
  確認できなければ未確認と明記する。

## push結果（2026-12-26）

- コミット `660e46289fd6c851fc5e39e4f38dd13b1b9c19fc`（main、
  承認カード承認済み）。メッセージ:「金剛型1944年（対空強化）
  イラスト登録（登録85枚）」。
- push前にGitHub main先頭が `79363e3` のままであることを
  確認し、競合なし。push対象9ファイル（上記push手順のとおり、
  全ファイルがリモートと実際に異なること・新規3件はリモート
  未存在をSHA照合で確認）。`package-lock.json`、
  `node_modules`、WebP原本2件は対象外。
- push直前検証: `npm install` 後
  `eslint data game map ui tools` でESLintクリーン、
  スモーク全セクション合格（「全て合格」、実時間約2分39秒。
  シード再現性の揺れなし）。
- push後、main先頭が `660e462` になっていることを読み戻して
  確認した。新バージョンは `v=20261226-my4eq65h`、374拠点、
  カタログ全1,233件、登録済みイラスト85枚。
- 公開ページは応答しスタート画面が表示されるが、取得コピーは
  push前のもの（2026-12-26 12:19 UTC取得）のため、
  新バージョンの配信そのものは未確認。CI緑化もActions結果の
  読み取り手段がこの経路にないため未確認。
  実機・実ブラウザでの目視確認も未確認。
