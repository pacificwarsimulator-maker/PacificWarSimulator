# 金剛型戦艦（第二次改装）イラスト登録（2026-12-26）

## 状態

- 実装済み・push済み（コミット `79363e3`、2026-12-26）。
  このpush結果追記のみ作業コピー側に残り、次回pushに含められる。
- GitHub main 最新 `9888e6c`、374拠点、カタログ全1,233件、
  登録済みイラスト81枚（金剛型第一次改装2枚を含む未push分あり）を
  起点とする。

## 目的・範囲

- ユーザー提示の金剛型戦艦第二次改装イラスト2枚を登録する。
  - 通常絵: `workspace/user/files/3076_5_863c.jpg`（2048x877 JPEG）
  - 火災絵: `workspace/user/files/3077_6_lwl0.jpg`（2048x877 JPEG）
- ユーザー明言（2026-12-26）: 「金剛型戦艦第二次改装のイラストです」
- 登録先はキー `kongo_bb`「金剛型高速戦艦（第二次改装後）」。
  - 通常絵: `assets/weapon-art/ship/kongo_bb.webp`
  - 火災絵: `assets/weapon-art/ship/kongo_bb_fire.webp`
  - 艦艇画像は上下余白を切り抜いた1280x480 WebP quality 80。
  - manifestは `tools/build-weapon-art-manifest.js` で生成する。
- 艦艇は通常絵＋火災絵。図鑑詳細は通常絵のみ、艦艇詳細は
  火災あり・大破で火災絵、識別図譜は現行SVG維持。
- 登録総数は81枚→83枚になる見込み（艦艇30→31・火災絵27→28）。
- 第一次改装絵（`kongo_1935_bb`）が第二次改装後・1944年対空強化へ
  漏れない回帰を維持し、第二次改装絵も第一次改装・1944年へ
  漏れないことを固定する。1944年（`kongo_1944_bb`）は未登録のまま
  現行SVGへフォールバックする。

## 歴史考証（第二次改装後の姿）

- 第二次近代化改装は機関換装・船尾延長による高速戦艦化で、
  榛名1933〜34年、霧島1934〜36年、金剛1935〜37年、
  比叡1937〜40年に実施された。完成後は30ノット級となり、
  空母機動部隊に随伴可能な戦艦群となった。
- 主砲36cm連装砲×4基（8門）、副砲15cm単装×14、
  高角砲12.7cm連装×4基（8門）、25mm連装機銃×10基（20挺）級が
  カタログ兵装文面。副砲の一部撤去・25mm機銃大量増設・
  高角砲増備は1944年対空強化の姿であり、今回の絵に
  その大量増設は見られない。
- 電探は1941年時点でも金剛型に未搭載で、搭載は1943年以降。
  カタログの電探なし（`[0, 0]`）と合わせ、絵に電探アンテナと
  断定できる構造物がないことを確認する。
- 艦尾側の射出機・クレーンと水上偵察機は、第二次改装後の
  艦載水偵運用と合う。甲板上航空機・国旗はイラスト側で
  許容する既存方針どおり。
- 櫓型艦橋は第二次改装で完成した形として妥当。

## 手順

1. 原寸2048x877 JPEGの上下余白を切り抜き、1280x480 WebP
   quality 80へ変換し、`kongo_bb.webp` / `kongo_bb_fire.webp` へ置く。
   切り抜き後の見え方（檣・艦橋・主砲塔・射出機・水上機・国旗・
   火災）を目視確認する。
2. `node tools/build-weapon-art-manifest.js` でbase64埋め込みSVGと
   `ui/weapon-art-manifest.js` を生成する（push対象は.svgとmanifest、
   WebP原本は作業コピー側に残す）。WebPデコード検証を含む。
3. スモーク回帰を更新・追加する（図鑑詳細は通常絵のみ、艦艇詳細は
   火災あり・大破で火災絵、第一次改装・1944年へ漏れないこと）。
   登録件数の期待値を艦艇31・火災絵28へ更新する（合計81→83枚）。
4. `node tools/bump-version.js`、スモーク全件、ESLint
   （`npm install` 後 `eslint data game map ui tools`）、
   海路nm照合（`node tools/build-sea-route-nm.js --check`）で検証する。

## 結果・検証

- 原寸2048x877 JPEGの上端90pxから高さ768pxを切り抜き
  （第一次改装絵と同じ構図合わせ）、1280x480 WebP quality 80へ
  変換した（通常絵64,696バイト・内容ハッシュ `73201f87`、
  火災絵71,998バイト・`48a37e15`）。変換後の絵を目視確認し、
  檣・艦橋・主砲塔・射出機・水上偵察機・クレーン・艦尾の国旗・
  火災が欠けていないことを確認した。
- 歴史考証の確認結果: 櫓型艦橋、主砲36cm連装砲4基8門
  （前部2基・後部2基）、15cm単装副砲の舷側配置、
  12.7cm高角砲級の構造物、艦尾側の射出機と複葉水上偵察機・
  クレーンが見え、第二次改装後の姿として妥当。電探アンテナと
  断定できる構造物はなく、25mm機銃大量増設・副砲撤去・
  高角砲増備といった1944年対空強化の姿も含まれていない。
- `tools/build-weapon-art-manifest.js` でbase64埋め込みSVG
  （通常86,425バイト、火災96,161バイト）とmanifestを生成した。
  登録総数は艦艇31・火災絵28・潜行絵3・改装後絵2・
  改装後火災絵2・航空機8・陸上装備9、合計83枚
  （従来81枚から+2）。manifest再生成の冪等性
  （再実行でmanifest・SVGとも不変）と、Pillowデコーダ明示指定
  （`WEAPON_ART_WEBP_DECODER=pillow`）での全件WebPデコード検証を
  確認した。WebP原本は作業コピー側に残し、push対象は
  `.svg` とmanifestである。
- スモーク回帰を1件追加し、第一次改装側の回帰も第二次改装絵
  登録後の形へ更新した（図鑑詳細は通常絵のみ、艦艇詳細の
  火災切替・フォールバック、第一次改装・1944年へ漏れないこと、
  1944年は未登録で現行SVGフォールバック、`artRefitMod` を
  持たないこと）。登録件数の期待値を艦艇31・火災絵28へ更新した。
- 検証: ESLintクリーン（`npm install` 後
  `eslint data game map ui tools`）、bump-version実施
  （`v=20261226-my4efnz0`、両HTML一致）、海路nm照合OK
  （全476辺）。スモーク全件合格（core/catalog/extra/ui
  全セクション「全て合格」、OK 2,308件、exit 0、実時間約2分37秒）。
  セーブ形式v3は不変（イラストのみの変更で旧セーブ移行は不要）。
- 変更ファイル: `assets/weapon-art/ship/kongo_bb.svg`、
  `kongo_bb_fire.svg`（WebP原本2件は作業コピー側に残す）、
  `ui/weapon-art-manifest.js`、`tools/smoke/extra-encyclopedia.js`、
  `index.html`、`strategic.html`、本記録、`docs/README.md`
  （`package-lock.json`・`node_modules` はpush対象外。
  第一次改装分の未push変更も作業コピーに残っている）。
- 未push・push承認待ち。

## 残課題

- 1944年（`kongo_1944_bb`）イラストの提示待ち。
- 公開ページへの新バージョン配信・CI緑化の確認、
  公開ビルド・実ブラウザでの目視確認（push後）。

## push手順・対象・検証方針（2026-12-26）

- ユーザーのpush依頼を受け、未push分（金剛型第一次改装・
  第二次改装イラスト登録と図鑑名改名）をpushする。
- push前にGitHub main先頭が `9888e6c` のままであることを
  確認し競合を避ける（確認済み: main先頭
  `9888e6c04af9c1c8d02c38137758c66789b8c88a`）。
- push対象は14ファイル: 第一次改装SVG2件・第二次改装SVG2件、
  `ui/weapon-art-manifest.js`、`data/ships-jp.js`（表示名のみ）、
  `ui/wiki.js`、`tools/smoke/extra-encyclopedia.js`、
  `index.html`、`strategic.html`、第一次・第二次改装の記録2件、
  `docs/README.md`、前回残っていた
  `docs/manchukuo-army-audit-2026-12-26.md` のpush結果追記。
  全ファイルがリモートと実際に異なること（新規の記録2件＋SVG4件は
  リモート未存在）をSHA照合で確認した。
  `package-lock.json`、`node_modules`、WebP原本4件は対象外。
- push直前にスモーク全合格とESLintクリーン
  （`eslint data game map ui tools`）を再確認する。
  スモークのシード再現性の揺れが出た場合は再実行で切り分ける。
- push形式: `/opt/hatch/bin/github push-files
  --owner pacificwarsimulator-maker --repo PacificWarSimulator
  --branch main --message "..."
  --source-dir /home/hatch/workspace/games/PacificWarSimulator
  --paths-file <NUL区切りパスファイル>`
- push後、main先頭を読み戻して確認する。公開ページへの
  新バージョン配信とCI緑化を確認し、確認できなければ
  未確認と明記する。

## push結果（2026-12-26）

- コミット `79363e38d3368473ba2933df1d358d2292afbb2a`（main、
  承認カード承認済み）。メッセージ:「金剛型第一次改装・
  第二次改装イラスト登録と図鑑名改名（登録83枚）」。
- push対象14ファイル（上記push手順のとおり）。
  `package-lock.json`、`node_modules`、WebP原本4件は対象外。
- push直前検証: `npm install` 後
  `eslint data game map ui tools` でESLintクリーン、
  スモーク全セクション合格（「全て合格」、実時間約2分29秒。
  シード再現性の揺れなし）。
- push後、main先頭が `79363e3` になっていることを読み戻して
  確認した。新バージョンは `v=20261226-my4efnz0`、374拠点、
  カタログ全1,233件、登録済みイラスト83枚。
- 公開ページは応答しスタート画面が表示されるが、取得コピーは
  push前のもの（2026-12-26 12:19 UTC取得）のため、
  新バージョンの配信そのものは未確認。CI緑化もActions結果の
  読み取り手段がこの経路にないため未確認。
  実機・実ブラウザでの目視確認も未確認。
