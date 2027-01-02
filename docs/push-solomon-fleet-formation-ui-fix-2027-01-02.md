# push記録: ソロモンショート艦隊陣形変更の修正（2027-01-02）

## 対象
- 艦隊陣形UI修正一式（戦術画面 `ui/tactical-app.js`、戦略画面 `ui/strategic-app.js`、wiki `ui/wiki.js`、回帰テスト `tools/smoke/ui.js`、版数更新 `index.html`・`strategic.html`、記録文書 `docs/solomon-fleet-formation-ui-fix-2027-01-02.md`、`docs/README.md` 索引追加）
- 記録文書1件のpush結果追記（push-hatsuharu-1944-refit-art-2027-01-02.md）
- 本push記録

## 手順・検証方針
- push前にGitHub main先頭が 4a77946 のままか確認する（確認済み）。
- package-lock.json、node_modules、WebP原本、内容不変のmanifest・SVG、.github/workflows/smoke-test.yml（既知の乖離）は対象外。
- push直前にスモーク全合格（npm test）とESLintクリーン（eslint data game map ui tools）を再確認する。シード再現性の揺れで失敗した場合は再実行で切り分ける。
- push形式: github push-files（owner pacificwarsimulator-maker、repo PacificWarSimulator、branch main、NUL区切りpaths-file）。容量超過時はmain先頭不変を確認して分割する。
- push後にmain先頭を読み戻し、公開ページの新バージョン配信とCI緑化を確認する。確認できなければ未確認と明記する。

## 結果
（push後に追記）
- push完了: 10ファイルを分割なしでpushし、コミット cf36b4c、main先頭が cf36b4c であることを読み戻して確認した。push前にmain先頭が 4a77946 のままであることも確認済み。
- 検証: push直前にスモーク全合格（npm test、最終行「全て合格」）、ESLintクリーン（eslint data game map ui tools）。版 v=20270102-myefm78g。
- 公開ページは応答しスタート画面が表示されるが、新バージョン配信そのものは未確認。CI緑化も未確認。
