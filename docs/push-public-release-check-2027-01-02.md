# push記録: 一般公開前確認とロングシナリオ開発者限定化（2027-01-02）

## 対象
- 真珠湾・ソロモン一般公開前確認（欠陥12件修正）とロングシナリオ開発者限定化一式
- 記録文書1件（push-yongsui-art-2027-01-02.md）のpush結果追記
- 本push記録と docs/README.md 索引追加
- 開発者限定の合言葉自体はコード・記録文書・テストに書いていない（ハッシュ照合のみ）

## 手順・検証方針
- push前にGitHub main先頭が 470c6b9 のままか確認する。
- package-lock.json、node_modules、WebP原本、内容不変のmanifest・SVG、.github/workflows/smoke-test.yml（既知の乖離）は対象外。
- push直前にスモーク全合格（npm test）とESLintクリーン（eslint data game map ui tools）を再確認する。シード再現性の揺れで失敗した場合は再実行で切り分ける。
- push形式: github push-files（owner pacificwarsimulator-maker、repo PacificWarSimulator、branch main、NUL区切りpaths-file）。容量超過時はmain先頭不変を確認して分割する。
- push後にmain先頭を読み戻し、公開ページの新バージョン配信とCI緑化を確認する。確認できなければ未確認と明記する。

## 結果
（push後に追記）
- push完了: 21ファイルを分割なしでpushし、コミット 53d76bd、main先頭が 53d76bd であることを読み戻して確認した。push前にmain先頭が 470c6b9 のままであることも確認済み。
- 検証: push直前にスモーク全合格（npm test、最終行「全て合格」）、ESLintクリーン。版 v=20270102-mye37kgr。
- 公開ページは応答しスタート画面が表示されるが、新バージョン配信そのものは未確認。CI緑化も未確認。
