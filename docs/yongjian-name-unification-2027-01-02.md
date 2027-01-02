# 永建級砲艦 艦名表記統一（2027-01-02）

## 指示・範囲

- ユーザー指示: 「永建でお願いします」。艦名表記を「永建」へ統一する。
- 対象: カタログ、初期配置、史実エピソード、wiki、艦影コメント、テスト、記録文書を全体検索して統一する。
- キー `yongjian_pb` は変更しない。
- 艦影とイラストの煙突・マスト数食い違いは判断待ちのまま、実施しない。
- pushは後回し（承認カードを出さない）。未push分として記録文書1件のpush結果追記と永建イラスト登録・監査一式が残っている。

## 事前検索（2027-01-02）

- 「永健」出現: 30箇所・11ファイル
  （data/ships-allies.js、data/strategic-world.js、ui/ship-parametric-art.js、
  tools/smoke/extra-encyclopedia.js、docs配下7件）。
- 「永建」は史実エピソード（ui/weapon-episodes.js）と記録文書題名等に既に存在。
- 図鑑検索は「永建」「永健」両方でヒットする回帰があった（監査で追加）。
  統一後は「永健」検索がヒットしなくなるため、テスト側を「永建」統一後の期待値へ更新する。
  検索用別名を残すかは残課題として記録する（監査文書の注記）。

## 実施

- 旧表記30箇所・11ファイルを「永建」へ統一した。
  - カタログ: data/ships-allies.js「永建級砲艦」、説明文「永建・永績」
  - 初期配置: data/strategic-world.js 艦名「永建」
  - 艦影コメント: ui/ship-parametric-art.js
  - テスト: tools/smoke/extra-encyclopedia.js（alt・検索クエリ等。
    統一で重複した図鑑検索の表明は1件へ整理）
  - 記録文書7件（china-forces-1935、historical-audit-2026-12-20、
    river-ports-stage1、同監査、riverine-deployment、
    yongjian-art-register、yongjian-art-audit）。
    登録・監査文書の「表記が割れている／統一要否」の記述は
    統一済みの注記へ書き換えた。
- 史実エピソード（ui/weapon-episodes.js）は元々「永建」で変更なし。
  wiki本文に当該艦名の記載はなかった。
- キー `yongjian_pb` は不変。艦影の煙突・マスト数は変更していない。
- 統一後、旧表記の残存は本記録の説明文のみ（ゲーム内・他文書は0件）。
- bump-version実施: v=20270102-mye0dxpt

## 検証

- スモーク全合格（npm test、最終行「全て合格」）。
- ESLintクリーン（eslint data game map ui tools）。
- 海路nm --check 照合OK（全538辺・ウェイポイント515件）。
- 図鑑検索「永建」で yongjian_pb へ到達する回帰を含む。

## 残課題

- 艦影（煙突1本・マスト2本）とイラスト（煙突2本・マスト1本）の食い違い是正要否（判断待ち）。
- 図鑑検索用別名「永健」を残すか（現状は残さず統一。必要なら別途）。
- 公開配信・CI緑化・実機目視（push後）。
