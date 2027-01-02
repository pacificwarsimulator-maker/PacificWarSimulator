# 永綏級砲艦イラスト登録・長江版差し替え・艦影是正のpush記録（2027-01-02）

## 手順・対象・検証方針

- 本人が「お願いします」（「次はpushで進めてよいでしょうか」への回答）と指示。承認カードは本人が承認する。
- push前にGitHub main先頭が `b8094d8` のままであることを読み取り（list_commits）で確認済み。競合なし。
- 対象は、永綏級砲艦イラスト登録・長江版差し替え・監査、艦影是正の一式（`assets/weapon-art/ship/yongsui_gunboat.svg`・`yongsui_gunboat_fire.svg`、`ui/weapon-art-manifest.js`、`ui/ship-parametric-art.js`、`tools/smoke/extra-encyclopedia.js`、`tools/smoke/catalog-weapons.js`、`index.html`、`strategic.html`、記録文書 `docs/yongsui-art-register-2027-01-02.md`・`docs/yongsui-yangtze-art-audit-2027-01-02.md`・`docs/yongsui-yongjian-silhouette-align-2027-01-02.md`、索引 `docs/README.md`）、記録文書1件（`docs/push-yongjian-art-2027-01-02.md`）のpush結果追記、本記録。
- 対象ファイルは前回push（2027-01-02 06:07 UTC、`b8094d8`）以降に更新されたファイルから、`package-lock.json`・`node_modules`・WebP原本・内容不変のmanifest／SVG・`.github/workflows/smoke-test.yml`（既知の乖離）を除いたもの。manifest生成で再生成された既存SVGは内容不変のため含めない。
- push直前にスモーク全合格（`npm test`）とESLintクリーン（`npm install`で取得し `eslint data game map ui tools`）を再確認する。スモークのシード再現性の揺れで失敗した場合は再実行で切り分ける。
- push形式: `/opt/hatch/bin/github push-files --owner pacificwarsimulator-maker --repo PacificWarSimulator --branch main --message "..." --source-dir /home/hatch/workspace/games/PacificWarSimulator --paths-file <NUL区切りパスファイル>`
- 容量超過（HTTP 413）の場合はmain先頭不変を確認して分割pushする。
- push後、main先頭を読み戻して確認し、公開ページへの新バージョン配信とCI緑化を確認する。確認できなければ未確認と明記する。

## 結果（push後に追記）

- 対象14ファイルを分割なしでpushし、承認済みで成功した。
- コミット: `470c6b9`。main先頭が `470c6b9` になっていることを読み戻して確認した。push前にmain先頭が `b8094d8` のままであることも確認済み。
- 検証: push直前にスモーク全合格（`npm test`、最終行「全て合格」）、ESLintクリーン（`eslint data game map ui tools`）。版は `v=20270102-mye1q444`。
- 公開ページは応答しスタート画面が表示されるが、取得テキストにバージョン文字列が含まれないため新バージョン配信は未確認。CI緑化も未確認。実機目視・実プレイ手触りも未確認。
- 未pushで残るものは本記録の結果追記のみ（次回pushに含める）。
