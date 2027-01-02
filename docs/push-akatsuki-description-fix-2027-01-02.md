# push記録: 暁型駆逐艦 図鑑説明の修正（2027-01-02）

## 対象
- 暁型駆逐艦の図鑑説明修正一式（短い解説の書き換え、機銃文面13mmへの修正、回帰テスト追加、版数更新）
- 記録文書1件（push-public-release-check-2027-01-02.md）のpush結果追記
- 本push記録と docs/README.md 索引追加

## 手順・検証方針
- push前にGitHub main先頭が 53d76bd のままか確認する。
- package-lock.json、node_modules、WebP原本、内容不変のmanifest・SVG、.github/workflows/smoke-test.yml（既知の乖離）は対象外。
- push直前にスモーク全合格（npm test）とESLintクリーン（eslint data game map ui tools）を再確認する。シード再現性の揺れで失敗した場合は再実行で切り分ける。
- push形式: github push-files（owner pacificwarsimulator-maker、repo PacificWarSimulator、branch main、NUL区切りpaths-file）。容量超過時はmain先頭不変を確認して分割する。
- push後にmain先頭を読み戻し、公開ページの新バージョン配信とCI緑化を確認する。確認できなければ未確認と明記する。

## 結果
（push後に追記）
