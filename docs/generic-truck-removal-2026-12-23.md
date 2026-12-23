# 各国共通枠トラック削除（2026-12-23）

## 決定・対象

- ゲームマスター決定: 「各国共通枠のトラックは削除でいいと思います」。
- 対象は陸上装備 `truck`「軍用トラック（輜重自動車）」（owner `BOTH`、生産は JP/US のみ展開、装備としては全陣営で使用可だった）。
- 先行 push: 鳳翔対空12小修正＋騎兵連隊装備イラスト登録・監査修正は
  コミット `fde28f0` で push 済み（スモーク全1,898件合格・ESLintクリーン
  再確認、公開配信・CI緑化は未確認）。本削除分は未pushとする。

## 参照の洗い出し

- カタログ: `data/ground.js` の `truck` 行、図鑑エピソード
  `ui/weapon-episodes.js` の `truck`。後継表示の明示参照は無し
  （後継は開発系譜から導出されるため、削除で残存しない）。
- 初期配備・初期備蓄: `data/strategic-world.js`（JP備蓄・JP/SU/NL/FR/UK/AU
  初期部隊・JP守備隊生成）。
- 歴史編成テンプレート: `game/historical-systems.js` の豪州AIF・英印軍
  装備セット、衛生隊テンプレート（支援兵科・師団付属パッケージ）。
- AI・編成: `game/strategic-ai.js` の馬偏り抑制判定、
  `game/historical-systems.js` の編成候補除外（CN/CCP）。
- スモーク: `tools/smoke/core.js`、`tools/smoke/catalog.js` の複数箇所。
- セーブ: 備蓄（`stockpile` / `stockpileBySide`）、工場ジョブ
  （`factoryQueue`）、部隊装備、艦隊積載機材、編成ジョブ装備に
  旧キー `truck` が残り得る。現行の正規化は未知キーを除去するため、
  そのままだと輸送能力が消える。付け替え移行が必要。

## 代替方針（最小限）

国別トラックが無い／開始年が遅い陣営にだけ、国別トラックを最小限追加する。

| 陣営 | 付け替え先 | 備考 |
|---|---|---|
| JP | `type94_truck` 九四式六輪自動貨車 | 既存（1935年〜） |
| US | `us_gmc_truck` GMC 1.5tトラック | 新規（1935年〜、後継 CCKW） |
| UK | `uk_morris_truck` モリス軍用トラック | 新規（1935年〜、後継 CMP） |
| AU | `au_ford_truck` フォード軍用トラック（豪州） | 新規（1935年〜、後継 CMP豪州） |
| NL | `chevrolet_15t_truck` シボレー1.5tトラック | 既存。生産開始を1940→1935年へ（GMジャワ組立は戦前から） |
| FR | `fr_renault_truck` ルノー軍用トラック | 新規（1935年〜） |
| SU | `su_zis5_truck` ZIS-5軍用トラック | 新規（1935年〜） |
| CN | `cn_import_truck` 輸入軍用トラック | 既存 |
| TH | `th_truck` 軍用トラック（タイ） | 既存 |
| CCP/DE/IT/MAN/その他 | `horse` 軍馬・輜重馬 | 国別トラック無し。輸送能力を残す安全な付け替え |

- 新規5件は汎用トラックと同性能（speedMul 1.8・towCap 2・同費用）で、
  バランス影響を最小化する。エピソードも各1件追加する。
- カタログ総数は陸上364→368件（削除1・追加5）、全1,194→1,198件。
- 衛生隊テンプレートは固定キーではなく輜重カテゴリ需要
  （prefer `truck`）へ変え、所有国の国別トラックを引き当てる。
- 旧セーブ移行は `game/strategic-stockpile.js` の正規化入口で、
  備蓄・工場ジョブ・部隊装備・艦隊積載・編成ジョブの `truck` を
  所有陣営の付け替え先へ合算する（冪等）。

## 検証（予定）

- スモーク全合格、ESLintクリーン、bump-version。
- 回帰: カタログに `truck` が無いこと、国別トラックの生産可否、
  旧セーブ付け替え（備蓄・ジョブ・部隊・艦隊積載）の冪等性。

## 結果

- `truck` をカタログ・図鑑エピソードから削除し、国別トラック5件
  （US GMC・SU ZIS-5・FR ルノー・UK モリス・AU フォード）を追加した。
  蘭印シボレーの生産開始は1935年へ是正した。
- 初期備蓄・初期部隊・歴史編成・衛生隊テンプレート・AI判定の参照を
  国別トラック／輜重カテゴリ需要へ付け替えた。
- 旧セーブ移行（備蓄・陣営別備蓄・工場ジョブ・部隊装備・艦隊積載・
  編成ジョブ）を実装し、回帰1件で冪等性まで確認した。
- 検証: スモーク全1,899件合格（回帰1件追加）、ESLintクリーン、
  bump-version実施（`v=20261223-my0296ce`、両HTML一致）。
- 変更ファイル: `data/ground.js`、`data/strategic-world.js`、
  `game/historical-systems.js`、`game/strategic-ai.js`、
  `game/strategic-stockpile.js`、`ui/weapon-episodes.js`、
  `tools/smoke/catalog.js`、`tools/smoke/extra.js`、`tools/smoke/core.js`、
  `index.html`、`strategic.html`、本記録、`docs/README.md`、
  `docs/jp-cavalry-art-audit-2026-12-23.md`（push結果追記）。
- コミット `a64d17d` で push 済み（承認カード承認済み、main先頭を
  読み戻して確認）。公開ページへの新バージョン `v=20261223-my0296ce`
  配信とCI緑化・実機目視は未確認。

## push手順（2026-12-23）

- ゲームマスターの「Pushお願いします」を受け、本削除分を push する。
- push前に GitHub main 先頭が `fde28f0` のままであることを確認した
  （競合なし）。
- push対象は上記変更ファイル14件（`package-lock.json` と WebP原本は対象外）。
- push直前にスモーク全合格と ESLint クリーンを再実行して確認する。
- push後、main先頭の読み戻しと公開ページ・CI緑化を確認する。
  確認できなければ未確認と報告する。

## 残課題・影響

- DE/IT/MAN/CCP には国別トラックが無く、旧セーブ分は軍馬へ付け替わる
  （towCap 2→1・speedMul 1.8→1.25）。新規生産も軍馬のみ。
- 新規国別トラックは汎用と同性能・同費用のため、輸送能力の
  バランス影響は最小限。生産開始年は各国とも1935年で、
  従来の汎用トラック（JP/US生産）より生産可能な陣営は広がった。
