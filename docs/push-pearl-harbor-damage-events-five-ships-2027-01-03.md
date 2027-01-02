# push記録: 真珠湾被害イベント推し5隻・監査（2027-01-03）

## 対象
- 被害イベント候補検討の記録文書（docs/pearl-harbor-damage-event-candidates-2027-01-03.md）
- メデューサ50口径機銃弾検証の記録文書（docs/medusa-50cal-ammunition-verification-2027-01-03.md）
- 推し5隻（ローリー、パイロ、キャスター、カーティス、ドビン）の被害イベント実装一式
- バグチェック・歴史考証の修正一式
- 記録文書1件のpush結果追記（docs/push-pearl-harbor-remaining-oglala-2027-01-03.md）
- 本push記録
- 対象ファイル: game/pearl-harbor-scenario.js、index.html、map/pearl-harbor-map.js、strategic.html、tools/smoke/catalog-map.js、ui/wiki.js、docs/README.md、docs/medusa-50cal-ammunition-verification-2027-01-03.md、docs/pearl-harbor-damage-event-candidates-2027-01-03.md、docs/pearl-harbor-damage-events-five-ships-2027-01-03.md、docs/pearl-harbor-damage-events-five-ships-audit-2027-01-03.md、docs/push-pearl-harbor-remaining-oglala-2027-01-03.md、本記録（計13ファイル）

## 手順・検証方針
- push前にGitHub main先頭が e09d923 のままか確認する（確認済み）。
- package-lock.json、node_modules、WebP原本、内容不変のmanifest・SVG、.github/workflows/smoke-test.yml（既知の乖離）は対象外。
- push直前にスモーク全合格（npm test）とESLintクリーン（npm installで取得し eslint data game map ui tools）を再確認する。シード再現性の揺れで失敗した場合は再実行で切り分ける。
- push形式: github push-files（owner pacificwarsimulator-maker、repo PacificWarSimulator、branch main、NUL区切りpaths-file）。容量超過時はmain先頭不変を確認して分割する。
- push後にmain先頭を読み戻し、公開ページの新バージョン配信とCI緑化を確認する。確認できなければ未確認と明記する。

## 結果
（push後に追記）
