# push記録: 真珠湾の残り・オグララ大火災イベント・監査修正（2027-01-03）

## 対象
- 真珠湾の残り一式（作戦の記録拡充、USAAF表記、戦略画面モーダルのフォーカス管理、掃射損失実測、艦首方位確認）
- オグララ被害検証の記録文書（docs/oglala-damage-verification-2027-01-02.md）
- オグララ大火災イベント実装一式（プレイヤー指定攻撃で魚雷・爆弾命中時のみ発火、ヘレナ延焼、作戦の記録、wiki）
- バグチェック・歴史考証の修正一式（コード監査欠陥5件、歴史考証文面4群）
- 記録文書1件のpush結果追記（docs/push-solomon-fleet-formation-ui-fix-2027-01-02.md）
- 本push記録
- 対象ファイル: data/ships-allies.js、game/pearl-harbor-scenario.js、index.html、map/pearl-harbor-map.js、strategic.html、tools/smoke/catalog-map.js、tools/smoke/ui.js、ui/common.js、ui/weapon-episodes.js、ui/wiki.js、docs/README.md、docs/oglala-damage-verification-2027-01-02.md、docs/oglala-player-targeted-attack-verification-2027-01-02.md、docs/pearl-harbor-remaining-2027-01-02.md、docs/push-solomon-fleet-formation-ui-fix-2027-01-02.md、docs/unpushed-code-audit-2027-01-03.md、docs/unpushed-history-audit-2027-01-03.md、本記録（計18ファイル）

## 手順・検証方針
- push前にGitHub main先頭が cf36b4c のままか確認する（確認済み）。
- package-lock.json、node_modules、WebP原本、内容不変のmanifest・SVG、.github/workflows/smoke-test.yml（既知の乖離）は対象外。
- push直前にスモーク全合格（npm test）とESLintクリーン（npm installで取得し eslint data game map ui tools）を再確認する。シード再現性の揺れで失敗した場合は再実行で切り分ける。
- push形式: github push-files（owner pacificwarsimulator-maker、repo PacificWarSimulator、branch main、NUL区切りpaths-file）。容量超過時はmain先頭不変を確認して分割する。
- push後にmain先頭を読み戻し、公開ページの新バージョン配信とCI緑化を確認する。確認できなければ未確認と明記する。

## 結果
（push後に追記）
- push完了: 18ファイルを分割なしでpushし、コミット e09d923、main先頭が e09d923 であることを読み戻して確認した。push前にmain先頭が cf36b4c のままであることも確認済み。
- 検証: push直前にスモーク全合格（npm test、最終行「全て合格」）、ESLintクリーン（eslint data game map ui tools）。版 v=20270102-myekfdid。
- 公開ページは応答しスタート画面が表示されるが、新バージョン配信そのものは未確認。CI緑化も未確認。
