# 永建級砲艦イラスト登録・艦名表記統一のpush記録（2027-01-02）

## 手順・対象・検証方針

- 本人が「Pushお願いします」と指示。承認カードは本人が承認する。
- push前にGitHub main先頭が `213adf3` のままであることを
  読み取り（list_commits）で確認済み。競合なし。
- 対象は、永建級砲艦イラスト登録・監査、艦名表記「永建」統一の一式
  （`assets/weapon-art/ship/yongjian_pb.svg`・`yongjian_pb_fire.svg`、
  `ui/weapon-art-manifest.js`、`data/ships-allies.js`、
  `data/strategic-world.js`、`ui/ship-parametric-art.js`、
  `ui/weapon-episodes.js`、`tools/smoke/extra-encyclopedia.js`、
  `index.html`、`strategic.html`、記録文書
  `docs/yongjian-art-register-2027-01-02.md`・
  `docs/yongjian-art-audit-2027-01-02.md`・
  `docs/yongjian-name-unification-2027-01-02.md`、
  表記統一で更新した既存記録文書5件、索引 `docs/README.md`）、
  記録文書1件
  （`docs/push-historical-events-council-finishing-2027-01-02.md`）
  のpush結果追記、本記録。
- 対象ファイルは前回push（2027-01-02 05:34 UTC、`213adf3`）以降に
  更新されたファイルから、`package-lock.json`・`node_modules`・
  WebP原本・内容不変のmanifest／SVG・
  `.github/workflows/smoke-test.yml`（既知の乖離）を除いたもの。
  manifest生成で再生成された既存SVGは内容不変のため含めない。
- push直前にスモーク全合格（`npm test`）とESLintクリーン
  （`npm install`で取得し `eslint data game map ui tools`）を
  再確認する。スモークのシード再現性の揺れで失敗した場合は
  再実行で切り分ける。
- push形式: `/opt/hatch/bin/github push-files --owner pacificwarsimulator-maker --repo PacificWarSimulator --branch main --message "..." --source-dir /home/hatch/workspace/games/PacificWarSimulator --paths-file <NUL区切りパスファイル>`
- 容量超過（HTTP 413）の場合はmain先頭不変を確認して分割pushする。
- push後、main先頭を読み戻して確認し、公開ページへの
  新バージョン配信とCI緑化を確認する。確認できなければ
  未確認と明記する。

## 結果（push後に追記）

- （push後に記入）
