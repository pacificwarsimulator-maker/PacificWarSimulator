# 九三式双発軽爆撃機イラスト登録 バグチェック（2026-12-27）

## 状態

- 未push・push承認待ち。承認カードは出さない。
- GitHub main 最新 `ba9ac87`、登録総数86枚（九三式双発軽爆撃機
  イラスト登録が未push）から着手。
- 正本は `docs/ki2-art-register-2026-12-27.md`。

## 目的・範囲

- キー `ki2_93_twinlight` の登録、manifest、SVG生成、WebP検証。
- 図鑑詳細と識別図譜（案A）の表示、隣接機種への漏れ、
  敵Lv1・Lv2での非表示。
- カタログ説明と図鑑エピソードの歴史考証。
- 同種欠陥の全体検索、登録件数期待値。

## 手順

1. 登録ファイル・manifest・SVG・WebPの実在と整合を確認する。
2. 表示経路（図鑑詳細・識別図譜）をコードとスモーク回帰で追う。
3. カタログ説明・図鑑エピソードを史実と照合する。
4. 同種欠陥（キー食い違い、件数期待値の取り残し、隣接漏れ）を
   全体検索する。
5. 欠陥があれば修正し、スモーク全件・ESLint・bump-version・
   海路nm照合・WebP `--check` で検証する。

## 結果・検証

- 欠陥は見つからず、コード修正は行わなかった
  （本記録と索引、bump-versionによる両HTMLの版更新のみ）。
- 登録: キー `ki2_93_twinlight` はカタログ・図鑑エピソード・
  manifest（航空機9件中、1280x720・内容ハッシュ `009f0a40`）で
  一致。WebP原本（31,860バイト、1280x720、デコード可）と
  base64埋め込みSVG（42,641バイト）の埋め込み内容・寸法・
  ハッシュが一致し、火災絵・潜行絵・改装後絵の誤登録はない。
  変換後の絵を目視確認し、開放式風防・機首／背面銃座・
  スパッツ付き固定脚の一型の姿で、機首・尾翼・主脚の欠けはない。
- 表示: 図鑑詳細は通常絵のみ1枚（隣接する九三式単発軽爆・
  九三式重爆・九七式軽爆へ漏れず、未登録機は絵なし）。
  識別図譜（案A）は自軍・同盟・敵Lv3相当（allowArt時）のみ表示し、
  敵Lv1・Lv2相当では非表示。3経路（艦艇・航空機・陸上）とも
  `allowArt: isFr || lv >= 3` で揃っていることを確認した。
- 歴史考証: カタログ説明「7.7mm旋回機銃2挺・爆弾最大500kg
  （図鑑絵は一型）」と図鑑エピソード（ユンカースK37の国産化、
  1933年制式採用、キ3と区別する「双発」、一型と1937年制式の
  二型の区別、満州・華北での運用、九七式軽爆・九八式軽爆への
  交代と練習任務）は史実と整合する。諸元（速度140kt・
  航続560nm）は一型寄りの既存抽象として維持で、本登録による
  変更はない。
- 同種欠陥の全体検索: manifest全86枚
  （艦艇32・火災絵29・潜行絵3・改装後絵2・改装後火災絵2・
  航空機9・陸上装備9）について、登録キーとカタログキーの一致、
  WebP／SVGファイルの実在、内容ハッシュ、SVG埋め込み内容、
  寸法を全件照合し、不一致・孤立ファイル（`.gitkeep` を除く）は
  なかった。登録件数期待値はスモーク1か所のみで航空機9へ
  更新済み、旧件数（85枚・航空機8）の取り残しはコード内にない
  （過去の記録文書中の85枚は当時の記録として残す）。
- 検証: bump-version実施（`v=20261227-my5utx9h`、両HTML一致）、
  ESLintクリーン（`npm install` 後 `eslint data game map ui tools`）、
  海路nm照合OK（全476辺 sea 446 / river 20 / ferry 10）、
  WebP `--check` OK（86枚・生成物一致）、
  スモーク全セクション合格（「全て合格」、実時間約3分2秒、
  シード再現性の揺れなし）。セーブ形式v3は不変。
- 未push・push承認待ち。push対象は本記録・索引・両HTMLの版更新と、
  前回までの未push分（イラスト登録一式、
  `docs/damage-repair-audit-2026-12-27.md` のpush結果追記）。
  `package-lock.json`・`node_modules`・WebP原本・
  CIワークフローの乖離分はpush対象外。

## 残課題

- 公開ページへの新バージョン配信・CI緑化の確認、
  公開ビルド・実ブラウザでの目視確認（push後）。

## push手順・対象・検証方針（2026-12-27 push時）

- push前にGitHub main先頭が `ba9ac87` のままであることを
  `list_commits` で確認し、競合がないことを確かめる。
- push対象はリモート `ba9ac87` とのblob SHA照合で確定する
  （`assets`・`.github`・`node_modules` を除く全ファイル照合に加え、
  新規SVGを含む候補も照合）。`package-lock.json`・`node_modules`・
  WebP原本は対象外（push対象は `.svg` とmanifest）。
  内容不変のmanifest・SVGも対象外。
  `.github/workflows/smoke-test.yml` は作業コピーとGitHub側で
  乖離している既知の差分のため含めない。
  前回残りの `docs/damage-repair-audit-2026-12-27.md` の
  push結果追記は含める。
- push直前に `npm install` 後 `eslint data game map ui tools` で
  ESLintクリーンを再確認し、スモーク全セクション合格を再確認する。
  シード再現性の揺れが出た場合は再実行で切り分けて報告する。
- push形式は
  `/opt/hatch/bin/github push-files --owner pacificwarsimulator-maker
  --repo PacificWarSimulator --branch main --message "..."
  --source-dir /home/hatch/workspace/games/PacificWarSimulator
  --paths-file <NUL区切りパスファイル>` とし、承認カードは
  ユーザーが承認する。
- push後、main先頭を読み戻して確認する。公開ページへの
  新バージョン配信とCI緑化を確認し、確認できなければ
  未確認と明記する。

## push結果（2026-12-27）

- コミット `4c019c33f74284adb1711566c84c93ee554d5dc0`
  （main、承認カード承認済み）でpushした。
  メッセージ：「九三式双発軽爆撃機イラスト登録＋
  バグチェック記録（登録総数86枚）」。
- push前にGitHub main先頭が `ba9ac87` のままであることを
  確認し、競合なし。push対象は12ファイル
  （変更9＋新規3）で、リモート `ba9ac87` との
  blob SHA全件照合（リモート448ファイル・ローカル451ファイル、
  `package-lock.json`・`node_modules`・WebP原本・
  `.github` 除外）で確定した。内訳は新規SVG 1件、
  `data/aircraft.js`、`ui/` 2件、`tools/smoke/` 2件、
  両HTML、`docs/README.md`、
  前回残りの `docs/damage-repair-audit-2026-12-27.md` の
  push結果追記、新規の登録・監査記録2件。
  `.github/workflows/smoke-test.yml` の乖離分は含めていない。
- push直前の検証: `npm install` 後
  `eslint data game map ui tools` でESLintクリーン、
  スモーク全セクション合格（「全て合格」、実時間約2分54秒、
  シード再現性の揺れなし）。新バージョンは
  `v=20261227-my5utx9h`、374拠点、カタログ全1,230件、
  登録総数86枚。
- push後、main先頭が `4c019c3` になっていることを
  読み戻して確認した。公開ページは応答しスタート画面が
  表示されるが、取得コピー（2026-12-27 12:52 UTC取得、
  push前）にバージョン文字列が含まれないため、
  新バージョン `v=20261227-my5utx9h` の配信そのものは
  未確認。CI緑化もActions結果の読み取り手段が
  この経路にないため未確認。
- 未pushで残るものは本記録のpush結果追記のみ
  （次回pushに含められる）。
