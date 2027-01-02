# 真珠湾結果判定画面一式のpush記録（2027-01-02）

## 手順・対象・検証方針

- 本人が「Pushお願いします」と指示。承認カードは本人が承認する。
- push前にGitHub main先頭が `942c81f` のままであることを読み取りで確認済み。競合なし。
- 対象は、残作業リスト記録（`docs/remaining-work-2027-01-02.md`）、真珠湾結果判定画面の実装・バグチェック修正一式（`ui/pearl-harbor-ui.js`、`ui/common.css`、`ui/wiki.js`、`tools/smoke/ui.js`、`index.html`、`strategic.html`、記録文書 `docs/pearl-harbor-result-screen-2027-01-02.md`・`docs/pearl-harbor-result-screen-history-audit-2027-01-02.md`・`docs/pearl-harbor-result-screen-audit-2027-01-02.md`、索引 `docs/README.md`）、記録文書1件（`docs/push-monthly-council-scenes-2027-01-02.md`）のpush結果追記、本記録。
- 対象ファイルは前回push（2027-01-02 03:44 UTC、`942c81f`）以降に更新されたファイルから、`package-lock.json`・`node_modules`・WebP原本・内容不変のmanifest／SVG・`.github/workflows/smoke-test.yml`（既知の乖離）を除いたもの。
- push直前にスモーク全合格（`npm test`）とESLintクリーン（`npm install`で取得し `eslint data game map ui tools`）を再確認する。スモークのシード再現性の揺れで失敗した場合は再実行で切り分ける。
- push形式: `/opt/hatch/bin/github push-files --owner pacificwarsimulator-maker --repo PacificWarSimulator --branch main --message "..." --source-dir /home/hatch/workspace/games/PacificWarSimulator --paths-file <NUL区切りパスファイル>`
- 容量超過（HTTP 413）の場合はmain先頭不変を確認して分割pushする。
- push後、main先頭を読み戻して確認し、公開ページへの新バージョン配信とCI緑化を確認する。確認できなければ未確認と明記する。

## 結果（push後に追記）

- （未記入）
