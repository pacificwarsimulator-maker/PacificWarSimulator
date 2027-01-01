# 拠点の個性・工業資源／港湾補給／気候系のpush記録（2027-01-01）

## 手順・対象・検証方針

- 本人が「お願いします」と指示。承認カードは本人が承認する。
- push前にGitHub main先頭が `48164d6` のままであることを読み取りで確認済み。競合なし。
- 対象は拠点の個性・工業資源系／港湾補給系／気候系とバグチェック修正一式、追加拠点候補リスト記録（`docs/base-addition-candidates-by-region-2027-01-01.md`）、記録文書1件（`docs/push-base-terrain-personality-2027-01-01.md`）のpush結果追記、本記録と索引。
- 対象ファイルは前回push（2027-01-01 10:51 UTC）以降に更新されたファイルから、`package-lock.json`・`node_modules`・WebP原本・内容不変のmanifest／SVG・`.github/workflows/smoke-test.yml`（既知の乖離）を除いたもの。
- push直前にスモーク全合格（`npm test`）とESLintクリーン（`eslint data game map ui tools`）を再確認する。スモークのシード再現性の揺れで失敗した場合は再実行で切り分ける。
- push形式: `/opt/hatch/bin/github push-files --owner pacificwarsimulator-maker --repo PacificWarSimulator --branch main --message "..." --source-dir /home/hatch/workspace/games/PacificWarSimulator --paths-file <NUL区切りパスファイル>`
- 容量超過（HTTP 413）の場合はmain先頭不変を確認して約1.4MB以下に分割pushする。
- push後、main先頭を読み戻して確認し、公開ページへの新バージョン配信とCI緑化を確認する。確認できなければ未確認と明記する。

## 結果（push後に追記）

- 未記入。
