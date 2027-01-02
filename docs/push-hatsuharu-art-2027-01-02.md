# push記録: 初春型駆逐艦イラスト登録・監査・作り直し差し替え（2027-01-02）

## 対象
- 初春型駆逐艦イラスト登録（通常絵・火災絵、101→103枚）、バグチェック・歴史考証、1934年復原性能改善工事後の姿への作り直し差し替え一式（SVG 2件、manifest、カタログ文面修正、回帰テスト、版数更新）
- 記録文書1件のpush結果追記（push-wiki-beginner-proofreading-2027-01-02.md）
- 本push記録と docs/README.md 索引追加

## 手順・検証方針
- push前にGitHub main先頭が 75a0244 のままか確認する（確認済み）。
- package-lock.json、node_modules、WebP原本、内容不変のmanifest・SVG、.github/workflows/smoke-test.yml（既知の乖離）は対象外。
- push直前にスモーク全合格（npm test）とESLintクリーン（eslint data game map ui tools）を再確認する。シード再現性の揺れで失敗した場合は再実行で切り分ける。
- push形式: github push-files（owner pacificwarsimulator-maker、repo PacificWarSimulator、branch main、NUL区切りpaths-file）。容量超過時はmain先頭不変を確認して分割する。
- push後にmain先頭を読み戻し、公開ページの新バージョン配信とCI緑化を確認する。確認できなければ未確認と明記する。

## 結果
（push後に追記）
- push完了: 14ファイルを分割なしでpushし、コミット 5c0ffb6、main先頭が 5c0ffb6 であることを読み戻して確認した。push前にmain先頭が 75a0244 のままであることも確認済み。
- 検証: push直前にスモーク全合格（npm test、最終行「全て合格」）、ESLintクリーン（eslint data game map ui tools）。版 v=20270102-mye9whku。
- 公開ページは応答するが、確認時点の配信版は v=20270102-mye7tqbk で新バージョン配信は未確認。CI緑化も未確認。
