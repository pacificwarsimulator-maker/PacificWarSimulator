# F4B-4艦上戦闘機イラスト登録（2026-12-28）

## 状態

- 未push・push承認待ち。承認カードは出さない。
- GitHub main 最新 `3fac259`、登録済みイラスト91枚から着手。

## 目的・範囲

- ユーザー提示のF4B-4艦上戦闘機イラスト
  （`workspace/user/files/3107_0_ujuz.jpg`、2048x877 JPEG）を
  兵器図鑑イラストとしてキー `f4b_4` へ登録する。
- カタログに `f4b_4`「F4B-4艦上戦闘機」（米国・戦闘機）が既存のため、
  新規キーや諸元変更は行わない。
- 航空機は通常絵のみ。図鑑詳細と識別図譜（案A:
  自軍・同盟・敵Lv3のみ、敵Lv1・Lv2は現行表示）に表示し、
  未登録機は現行表示へフォールバックする既存仕組みに従う。
- 登録総数は91枚→92枚（航空機10→11）になる見込み。

## 歴史考証（着手前）

- ボーイングF4Bは1920年代末に登場した米海軍の複葉艦上戦闘機で、
  F4B-4は金属製胴体・改良された尾部を持つ後期型。1932年頃から
  配備され、レキシントン級・ラングレーなど1930年代前半の米空母
  戦闘機隊を支えた。カタログの1935年開始・初期配備（レキシントン／
  サラトガ各18機等）と整合する。
- 武装は7.62mm機銃2挺級、小型爆弾搭載も可能で、カタログの
  対地特性 `bomb` と大きく矛盾しない。固定脚・開放式風防・複葉という
  基本は単葉機時代の前夜の姿であり、F3F（1936年）・F2Aへの交代で
  一線を退いた。生産終了1937年・後継F3Fというカタログ設定も妥当。
- 添付イラストは銀色胴体・黄色い上翼と尾翼・赤い発動機カバーと
  胴体帯・「F4B-4」「U.S.NAVY」標記で、1930年代前半の米海軍
  艦載機の鮮やかな塗装（黄翼・部隊色）と合う。開放式風防・固定脚・
  星型発動機の姿も年代どおりで問題ない。
- カタログ諸元（速度140kt・航続280nm・空戦15）は他機種と同様の
  ゲーム内抽象として維持する。説明文と図鑑エピソードは既存文面を
  基本とし、必要なら塗装・年代の整合だけ確認する。

## 手順

1. 原寸2048x877 JPEGを機体全体が欠けないよう1280x720へ収め、
   上下は背景色で埋めて WebP quality 80 へ変換し、
   `assets/weapon-art/air/f4b_4.webp` へ置く。
2. `tools/build-weapon-art-manifest.js` で base64埋め込みSVGと
   `ui/weapon-art-manifest.js` を生成する
   （push対象は.svgとmanifest、WebP原本は作業コピー側に残す）。
3. スモークの登録件数期待値（航空機10→11）を更新し、
   図鑑詳細・識別図譜の表示回帰を追加する。
4. `node tools/bump-version.js`、スモーク全件、ESLint、
   海路nm照合、WebP `--check` で検証する。

## 結果・検証

- 原寸2048x877 JPEGを1280x548へ縮小し、上下を背景色
  （RGB 8,15,33）で埋めて1280x720 WebP quality 80へ変換した
  （38,792バイト）。変換後の絵を目視確認し、機首・尾翼・
  主脚・プロペラが欠けていないことを確認した。
- `tools/build-weapon-art-manifest.js` で base64埋め込みSVG
  （51,885バイト、内容ハッシュ `ea816a10`）とmanifestを生成した。
  登録総数は艦艇33・火災絵30・潜行絵3・改装後絵3・
  改装後火災絵3・航空機11・陸上装備9、合計92枚
  （従来91枚から+1）。WebP原本は作業コピー側に残し、
  push対象は `.svg` とmanifest。
- カタログ説明・エピソード・諸元は既存文面が歴史考証と整合したため
  変更していない。
- スモーク回帰を追加・更新した（図鑑詳細は通常絵のみ・
  1280x720・F3Fへ漏れない、識別図譜案Aで
  allowArt時のみ表示・敵Lv1/Lv2相当では非表示）。
  登録件数の期待値を航空機11へ更新した。
- 検証: スモーク全セクション合格（「全て合格」、
  実時間約2分55秒、シード揺れなし）、
  ESLintクリーン（`npm install` 後 `eslint data game map ui tools`）、
  bump-version実施（`v=20261228-my6sgzct`、両HTML一致）、
  海路nm照合OK（全476辺 sea 446 / river 20 / ferry 10）、
  WebP `--check` OK（92枚、生成物一致）。
  セーブ形式v3は不変（イラストのみの変更で旧セーブ移行は不要）。
- 変更ファイル: `assets/weapon-art/air/f4b_4.svg`
  （WebP原本は作業コピー側に残す）、`ui/weapon-art-manifest.js`、
  `tools/smoke/extra-encyclopedia.js`、`tools/smoke/core.js`、
  `index.html`、`strategic.html`、本記録、`docs/README.md`
  （`package-lock.json`・`node_modules`・CIワークフローの
  乖離分はpush対象外。前回残りの
  `docs/weapon-episodes-recheck-2026-12-28.md` のpush結果追記も
  次回pushに含められる）。
- 未push・push承認待ち。

## 残課題

- 公開ページへの新バージョン配信・CI緑化の確認、
  公開ビルド・実ブラウザでの目視確認（push後）。

## push手順・対象・検証方針（2026-12-28 push時）

- push前にGitHub main先頭が `3fac259` のままか確認し競合を避ける。
- push対象は9ファイル（変更7＋新規2）:
  `assets/weapon-art/air/f4b_4.svg`（新規）、
  `ui/weapon-art-manifest.js`、`tools/smoke/extra-encyclopedia.js`、
  `tools/smoke/core.js`、`index.html`、`strategic.html`、
  `docs/README.md`、
  `docs/weapon-episodes-recheck-2026-12-28.md` のpush結果追記、
  本記録（新規）。対象はリモート `3fac259` とのblob SHA照合で確定した。
- `package-lock.json`、`node_modules`、WebP原本92枚、
  内容不変のmanifest・SVGは対象外。
  `.github/workflows/smoke-test.yml` は作業コピーとGitHub側で
  乖離している既知の差分のため含めない。
- push直前にスモーク全合格とESLintクリーン
  （`npm install` 後 `eslint data game map ui tools`）を再確認する。
  スモークのシード再現性の揺れが出た場合は再実行で切り分ける。
- push形式: `/opt/hatch/bin/github push-files
  --owner pacificwarsimulator-maker --repo PacificWarSimulator
  --branch main --message "..."
  --source-dir /home/hatch/workspace/games/PacificWarSimulator
  --paths-file <NUL区切りパスファイル>`
- push後、main先頭を読み戻して確認する。
  公開ページへの新バージョン配信とCI緑化を確認し、
  確認できなければ未確認と明記する。

## push結果（2026-12-28）

- コミット `b1fc5fe12049e45ee050af2ef934327a36347701`
  （main、承認カード承認済み）。
  メッセージ「F4B-4艦上戦闘機イラスト登録（登録総数92枚）」。
- push対象は9ファイル（変更7＋新規2）。push前にGitHub main先頭が
  `3fac259` のままであることを確認し、競合なし。
  対象はリモートとのblob SHA照合で確定した。
- push直前に再実行: `npm install` 後
  `eslint data game map ui tools` でESLintクリーン、
  スモーク全セクション合格（「全て合格」、実時間約2分55秒、
  シード揺れなし）。
- push後、main先頭が `b1fc5fe` になっていることを読み戻して確認した。
  新バージョンは `v=20261228-my6sgzct`、374拠点、
  カタログ全1,230件、登録総数92枚。
- 公開ページ（strategic.html）は応答しスタート画面が表示されるが、
  取得コピー（2026-12-28 04:39 UTC取得、push前）に
  バージョン文字列が含まれないため、新バージョンの配信は未確認。
  CI緑化もActions結果の読み取り手段がないため未確認。
  実機・実ブラウザでの目視確認も未確認。
- 本節のpush結果追記のみが作業コピー側に残り、次回pushに含められる。
