# push記録: wiki初心者向け校正（2027-01-02）

## 対象
- wiki初心者向け校正とバグチェック修正一式（真珠湾・ソロモン導線、用語集、段落分割、wikiモーダルのフォーカス管理、ロング向け章の「開発中」表示、セーブ・再開経路の説明修正、歴史考証指摘の修正、回帰テスト追加、版数更新）
- 記録文書1件のpush結果追記（push-scenario-start-guide-window-2027-01-02.md）
- 本push記録と docs/README.md 索引追加

## 手順・検証方針
- push前にGitHub main先頭が f87e193 のままか確認する。
- package-lock.json、node_modules、WebP原本、内容不変のmanifest・SVG、.github/workflows/smoke-test.yml（既知の乖離）は対象外。
- push直前にスモーク全合格（npm test）とESLintクリーン（eslint data game map ui tools）を再確認する。シード再現性の揺れで失敗した場合は再実行で切り分ける。
- push形式: github push-files（owner pacificwarsimulator-maker、repo PacificWarSimulator、branch main、NUL区切りpaths-file）。容量超過時はmain先頭不変を確認して分割する。
- push後にmain先頭を読み戻し、公開ページの新バージョン配信とCI緑化を確認する。確認できなければ未確認と明記する。

## 結果
（push後に追記）
