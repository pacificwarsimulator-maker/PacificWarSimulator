# レキシントン級空母（1942年改装後）イラスト登録（2026-12-28）

## 状態

- 実装済み。未push・push承認待ち。承認カードは出さない。
- GitHub main 最新 `d89ad1e`。1935年通常絵・火災絵は未pushで
  登録済み（登録総数89枚）から着手する。
- 正本は `docs/lexington-art-register-2026-12-28.md`。

## 目的・範囲

- ユーザー提示のレキシントン級1942年イラスト2枚を、
  `lexington_cv` の改装後絵 variant として登録する。
  - 通常絵: `workspace/user/files/3100_2_6ag0.jpg`（2048x877 JPEG）
  - 火災絵: `workspace/user/files/3103_3_9gjf.jpg`（2048x877 JPEG）
- 配置先は `assets/weapon-art/ship/lexington_cv_refit.webp` と
  `assets/weapon-art/ship/lexington_cv_refit_fire.webp`。
- 切替条件 `artRefitMod: ['aa_1942', 'aa_1943', 'aa_1944']` は
  設定済み。いずれか施工済みの艦艇詳細だけが改装後絵へ切り替わり、
  火災あり・大破では改装後火災絵を使う。
- 図鑑詳細と識別図譜（案A）は単艦の改装状態を持たないため、
  従来どおり1935年通常絵のみを表示する（識別図譜は自軍・同盟・
  敵Lv3のみ、敵Lv1・Lv2は現行SVG）。
- 登録総数は89枚→91枚（改装後絵2→3、改装後火災絵2→3）に
  なる見込み。

## 歴史考証（1942年改装後の姿）

- 1935年姿の特徴だったアイランド前後の20.3cm（8インチ）連装
  砲塔4基8門は、添付イラストでは撤去され、アイランド周辺に
  12.7cm（5インチ）砲座が見える。サラトガは1942年の修理・
  改装で8インチ砲を12.7cm/38口径連装・単装計16門へ換装し、
  28mm・20mm機銃も増備された。カタログの改装側文面
  「12.7cm連装×4・単装×8（計16門）」
  「28mm四連装×4・20mm×30」と方向が合う。
- マスト上部の格子状アンテナは対空電探（CXAM系）の姿で、
  1941年末〜42年の改装後艦にふさわしい。1935年絵に
  なかった電探・単葉艦載機・濃い対空機銃が、年代の境目を
  読み取れる形になっている。
- 史実の完了例はサラトガであり、レキシントンは換装完了前に
  1942年5月の珊瑚海海戦で沈没した。本ゲームでは艦級単位の
  抽象として、プレイヤー／AIが対空改装を施工した艦にだけ
  改装後姿を適用する。未改装艦は1935年姿のままである。
- 火災絵は飛行甲板前後部の炎上と黒煙で、大破表現として
  誇張の範囲内。消火放水は描かれていない。甲板上航空機・
  国旗はイラスト側で許容する既存方針どおり。

## 手順

1. 原寸2048x877 JPEGの上下余白を切り抜き、1280x480 WebP
   quality 80へ変換して `_refit` / `_refit_fire` へ置く。
   変換後の見え方を目視確認する。
2. `node tools/build-weapon-art-manifest.js` でbase64埋め込みSVGと
   `ui/weapon-art-manifest.js` を生成する
   （push対象は.svgとmanifest、WebP原本は作業コピー側に残す）。
3. スモークの登録件数期待値（改装後絵2→3、改装後火災絵2→3）を
   更新し、図鑑詳細・識別図譜・艦艇詳細（改装前／改装済み通常／
   改装済み火災・大破）の表示回帰を更新する。
4. `node tools/bump-version.js`、スモーク全件、ESLint、
   海路nm照合、WebP `--check` で検証する。スモーク失敗時は
   シード再現性の揺れと切り分けて再実行する。

## 結果・検証

- 原寸2048x877 JPEGの上下を切り抜き（y=54〜822）、1280x480
  WebP quality 80へ変換した（通常絵55,546バイト、
  火災絵66,206バイト）。変換後の絵を目視確認し、艦首・艦尾・
  電探アンテナ・煙突・アイランドが欠けていないことを確認した。
- `tools/build-weapon-art-manifest.js` でbase64埋め込みSVG
  （通常絵74,225バイト・内容ハッシュ `b3727460`、
  火災絵88,437バイト・内容ハッシュ `19c36a05`）とmanifestを
  生成した。登録総数は艦艇33・火災絵30・潜行絵3・
  改装後絵3・改装後火災絵3・航空機10・陸上装備9、
  合計91枚（従来89枚から+2）。WebP原本は作業コピー側に残し、
  push対象は `.svg` とmanifest。
- スモーク回帰を更新した（図鑑詳細と識別図譜案Aは1935年
  通常絵のみで改装後絵へ漏れず、敵Lv1・Lv2相当では非表示、
  艦艇詳細は未改装で1935年通常／火災絵、`aa_1942` 施工済みで
  改装後通常絵、`aa_1944` 施工済み火災と `aa_1943` 施工済み
  大破で改装後火災絵、フォールバック候補順も固定）。
  登録件数の期待値を改装後絵3・改装後火災絵3へ更新した。
- 検証: スモーク全セクション合格（「全て合格」、
  実時間約3分3秒、シード揺れなし）、
  ESLintクリーン（`npm install` 後 `eslint data game map ui tools`）、
  bump-version実施（`v=20261228-my6la7se`、両HTML一致）、
  海路nm照合OK（全476辺 sea 446 / river 20 / ferry 10）、
  WebP `--check` OK（91枚、生成物一致）。
  セーブ形式v3は不変（イラスト登録のみで旧セーブ移行は不要）。
- 変更ファイル: `assets/weapon-art/ship/lexington_cv_refit.svg`、
  `assets/weapon-art/ship/lexington_cv_refit_fire.svg`
  （WebP原本2枚は作業コピー側に残す）、
  `ui/weapon-art-manifest.js`、`tools/smoke/extra-encyclopedia.js`、
  `index.html`、`strategic.html`、本記録、`docs/README.md`
  （`package-lock.json`・`node_modules`・CIワークフローの
  乖離分はpush対象外。1935年分と前回残りの
  `docs/estimate-error-decisions-audit-2026-12-28.md` の
  push結果追記も次回pushに含められる）。
- 未push・push承認待ち。

## 残課題

- 公開ページへの新バージョン配信・CI緑化の確認、
  公開ビルド・実ブラウザでの目視確認（push後）。

## push手順・対象・検証方針（2026-12-28 push時）

- push前にGitHub main先頭が `d89ad1e` のままであることを
  確認し、競合を避ける（確認済み:
  `d89ad1e03f4281119f0ef154f8a17b22304b827f`）。
- 対象はリモート `d89ad1e` とのblob SHA全件照合
  （リモート463ファイル・ローカル561ファイル、
  `node_modules`・`.github` 除外）で確定する。
  変更8件（`data/ships-allies.js`、`docs/README.md`、
  `docs/estimate-error-decisions-audit-2026-12-28.md` の
  push結果追記、`index.html`、`strategic.html`、
  `tools/smoke/core.js`、`tools/smoke/extra-encyclopedia.js`、
  `ui/weapon-art-manifest.js`）＋新規6件
  （レキシントン級1935年・1942年改装後のSVG 4枚と
  登録記録2件）の計14ファイルをpushする。
- `package-lock.json`、`node_modules`、WebP原本91枚は
  対象外（push対象は `.svg` とmanifest）。内容不変の
  manifest・SVGも対象外。`.github/workflows/smoke-test.yml`
  は作業コピーとGitHub側で乖離している既知の差分のため
  含めない。
- push直前に `npm install` 後 `eslint data game map ui tools`
  とスモーク全件を再実行する。スモーク失敗時はシード
  再現性の揺れと切り分けて再実行する。
- push後はmain先頭を読み戻し、公開ページへの新バージョン
  配信とCI緑化を確認する。確認できなければ未確認と明記する。

## push結果（2026-12-28）

- コミット `7fe06f547679653e6719b25a41ffc70d55189a48`
  （main、承認カード承認済み）でpushし、main先頭を
  読み戻して確認した。対象は変更8＋新規6の計14ファイル。
- push直前にESLintクリーンとスモーク全セクション合格
  （「全て合格」、実時間約3分1秒、シード揺れなし）を
  再確認した。新バージョンは `v=20261228-my6la7se`。
- 公開ページは応答しスタート画面が表示されるが、取得
  コピー（push前取得）にバージョン文字列が含まれないため、
  新バージョンの配信そのものは未確認。CI緑化・実機目視も
  未確認。
- 本追記のみが未pushで作業コピー側に残る
  （次回pushに含められる）。
