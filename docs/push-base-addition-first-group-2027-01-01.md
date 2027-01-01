# セーブ余裕作り＋追加拠点第1候補群8件のpush記録（2027-01-01）

## 手順・対象・検証方針

- 本人が「Pushお願いします」と指示。承認カードは本人が承認する。
- push前にGitHub main先頭が `5b5b4e0` のままであることを読み取りで確認済み。競合なし。
- 対象はセーブ余裕作り（`docs/save-base-default-omission-2027-01-01.md`）、追加拠点第1候補群8件とバグチェック・歴史考証修正一式（`docs/base-addition-first-group-2027-01-01.md`、`docs/base-addition-first-group-audit-2027-01-01.md`、`docs/base-addition-first-group-history-audit-2027-01-01.md`）、記録文書1件（`docs/push-base-personality-2027-01-01.md`）のpush結果追記、本記録と索引。
- 対象ファイルは前回push（2027-01-01 11:48 UTC）以降に更新されたファイルから、`package-lock.json`・`node_modules`・WebP原本・内容不変のmanifest／SVG・`.github/workflows/smoke-test.yml`（既知の乖離）を除いたもの。
- push直前にスモーク全合格（`npm test`）とESLintクリーン（`npm install`で取得し `eslint data game map ui tools`）を再確認する。スモークのシード再現性の揺れで失敗した場合は再実行で切り分ける。
- push形式: `/opt/hatch/bin/github push-files --owner pacificwarsimulator-maker --repo PacificWarSimulator --branch main --message "..." --source-dir /home/hatch/workspace/games/PacificWarSimulator --paths-file <NUL区切りパスファイル>`
- 容量超過（HTTP 413）の場合はmain先頭不変を確認して約1.4MB以下に分割pushする。
- push後、main先頭を読み戻して確認し、公開ページへの新バージョン配信とCI緑化を確認する。確認できなければ未確認と明記する。

## 結果（push後に追記）

- 対象26ファイルを4分割してpushし、承認済みで成功した。
- コミット: `19eff42`、`bc2a89b`、`8cb9f61`、`f92587f`。main先頭が `f92587f` になっていることを読み戻して確認した。push前にmain先頭が `5b5b4e0` のままであることも確認済み。
- 検証: push直前にスモーク全合格（`npm test`、全セクション合格）、ESLintクリーン（`eslint data game map ui tools`）。版は `v=20270101-myczjhrr`（両HTML一致）。
- 公開ページは応答しスタート画面が表示されるが、取得テキストにバージョン文字列が含まれないため新バージョン配信は未確認。CI緑化も未確認。実機目視・実プレイ手触りも未確認。
- 未pushで残るものは本記録の結果追記のみ（次回pushに含める）。
