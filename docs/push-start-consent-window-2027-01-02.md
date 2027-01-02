# push記録: 暁型図鑑説明修正＋最初の画面の注意ウィンドウと同意チェック（2027-01-02）

## 対象
- 暁型駆逐艦の図鑑説明修正一式（短い解説の書き換え、機銃文面13mmへの修正、回帰テスト追加）
- 最初の画面の注意ウィンドウと同意チェック一式（開発途中・スマホ横画面推奨・セーブ消失可能性・一般公開範囲の表示、同意チェック必須、版数付き同意保存、回帰テスト追加、版数更新）
- 記録文書1件（push-public-release-check-2027-01-02.md）のpush結果追記
- 本push記録と docs/README.md 索引追加
- 開発者限定の合言葉自体はコード・記録文書・テストに書いていない（ハッシュ照合のみ）

## 手順・検証方針
- push前にGitHub main先頭が 53d76bd のままか確認する。
- package-lock.json、node_modules、WebP原本、内容不変のmanifest・SVG、.github/workflows/smoke-test.yml（既知の乖離）は対象外。
- push直前にスモーク全合格（npm test）とESLintクリーン（eslint data game map ui tools）を再確認する。シード再現性の揺れで失敗した場合は再実行で切り分ける。
- push形式: github push-files（owner pacificwarsimulator-maker、repo PacificWarSimulator、branch main、NUL区切りpaths-file）。容量超過時はmain先頭不変を確認して分割する。
- push後にmain先頭を読み戻し、公開ページの新バージョン配信とCI緑化を確認する。確認できなければ未確認と明記する。

## 結果
（push後に追記）
- push完了: 14ファイルを分割なしでpushし、コミット 526b17b、main先頭が 526b17b であることを読み戻して確認した。push前にmain先頭が 53d76bd のままであることも確認済み。
- 検証: push直前にスモーク全合格（npm test、最終行「全て合格」）、ESLintクリーン。版 v=20270102-mye51zit。
- 公開ページは応答しスタート画面が表示されるが、新バージョン配信そのものは未確認。CI緑化も未確認。
