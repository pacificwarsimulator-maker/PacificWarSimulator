# 中国本土＋残り拠点追加一式のpush記録（2027-01-01）

## 手順・対象・検証方針

- 本人が「Pushお願いします」と指示。承認カードは本人が承認する。
- push前にGitHub main先頭が `f92587f` のままであることを読み取りで確認済み。競合なし。
- 対象は中国本土候補調査記録（`docs/china-mainland-base-candidates-2027-01-01.md`）、推し8件（伊寧・阿克蘇・西寧・煙台・梧州・百色・万県・個旧）・第2群15件・残り18件とセーブ圧縮・バグチェック・歴史考証修正一式（409→450拠点）、記録文書1件（`docs/push-base-addition-first-group-2027-01-01.md`）のpush結果追記、本記録と索引。
- 対象ファイルは前回push（2027-01-01 13:16 UTC、`f92587f`）以降に更新されたファイルから、`package-lock.json`・`node_modules`・WebP原本・内容不変のmanifest／SVG・`.github/workflows/smoke-test.yml`（既知の乖離）を除いたもの。
- push直前にスモーク全合格（`npm test`）とESLintクリーン（`npm install`で取得し `eslint data game map ui tools`）を再確認する。スモークのシード再現性の揺れで失敗した場合は再実行で切り分ける。
- push形式: `/opt/hatch/bin/github push-files --owner pacificwarsimulator-maker --repo PacificWarSimulator --branch main --message "..." --source-dir /home/hatch/workspace/games/PacificWarSimulator --paths-file <NUL区切りパスファイル>`
- 容量超過（HTTP 413）の場合はmain先頭不変を確認して約1.4MB以下に分割pushする。
- push後、main先頭を読み戻して確認し、公開ページへの新バージョン配信とCI緑化を確認する。確認できなければ未確認と明記する。

## 結果（push後に追記）

- 対象29ファイルを3分割してpushし、承認済みで成功した。
- コミット: `7844cd8`、`18ac0cd`、`988797a`。main先頭が `988797a` になっていることを読み戻して確認した。push前にmain先頭が `f92587f` のままであることも確認済み。
- 検証: push直前にスモーク全合格（`npm test`、全セクション合格）、ESLintクリーン（`eslint data game map ui tools`）。版は `v=20270101-myd3j5ux`。
- 公開ページは応答しスタート画面が表示されるが、取得テキストにバージョン文字列が含まれないため新バージョン配信は未確認。CI緑化も未確認。実機目視・実プレイ手触りも未確認。
- 未pushで残るものは本記録の結果追記のみ（次回pushに含める）。
