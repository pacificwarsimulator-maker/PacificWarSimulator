# 保守性・軽量化の残り（2026-12-28）

状態: 実装・検証完了・未push（push承認待ち。承認カードは出さない）。
基準: GitHub main `b1fc5fe`、374拠点、カタログ全1,230件、登録総数92枚。
前回記録: `maintainability-lightweight-2026-12-27.md`。

## 方針

- 動作・バランス・セーブ形式v3は不変。安全に切り分けられるものだけ段階実施する。
- 陣営同盟リストは静的二分（諸元・技術ツリー等の「陣営色」）と
  動的外交判定（`diplomacyPairs` 正本）の意味差があるため一括集約しない。
  やる場合は名称を分けて諸元二分用途のみ部分集約する。
- 海岸線pad統一・ピンチ中クリップ流用は実機確認前提のため見送る。
- 海路ウェイポイント焼き込みは描画専用なら可だが、移動経路への適用は
  全辺両方向照合監査が前提のため見送る（描画専用も今回は対象外）。
- CIワークフロー更新は本人手動（手順は前回記録のとおり）。

## 対象（前回残課題）

1. hourTurn換算群（戦略72時間換算の直書き約20箇所）の分類と集約
2. 巨大ファイル分割の次点: strategic-ai河川分離単独（約240行）
3. 陣営同盟リスト集約（意味差のため慎重判断）
4. 海岸線pad統一・ピンチ中クリップ流用（実機前提・見送り）
5. 海路ウェイポイント焼き込み（監査前提・見送り）
6. CIワークフロー更新（本人手動・見送り）

## 調査結果

並行調査3件（hourTurn換算／陣営同盟リスト／河川分離・他候補）で現行コードを
再計測した。

- hourTurn換算: `\b72\b` は約320件、うち戦略ターン時間換算は30箇所。
  残りは諸元・座標・色・0.72係数・表示文・経度バケット
  （historical-systemsの`%72`）・砲撃prep係数（ground）等で対象外。
  丸めは用途で違う（timeBaseHour復元はround、hourTurn復元はfloor＋
  `>72`ガード、ETAはceil）ため、ヘルパーを分けて従来式を写す。
  `turn<=72` の日付表示判定は戦術ターン範囲の意味なので
  `TACTICAL_MAX_TURN` 参照が正しい。
- 陣営同盟リスト: 完全一致の枢軸リスト直書きは11箇所
  （aircraft 8・tech-tree 1・ships 1・ground 1）＋logisticsの
  `FACTION_ALLIANCES`。うち技術ツリー基礎・魚雷/爆弾プロファイル・
  CAP配分初期値は諸元二分だが、原爆の同盟単位（消費グループ）と
  外交フォールバック（ground/ships/logistics）は値は同一でも意味が
  違うため、定数を分ける（`ATOMIC_USE_GROUP_*`／
  `FALLBACK_ALLIANCE_*`）。ALLIES側はlogistics版だけFRを含み、
  原爆版は含めない意味差があるため、諸元二分リストはFR・SUを
  含めない形で定義し、logistics側は末尾へFRを足して従来順序を維持する。
- 河川分離: `fleetHasRiverineShips`・`RIVERINE_HOME_RETRY_TURNS`・
  `runAiRiverineFleetSeparation`（255行）は依存が `getLogi()` と
  グローバル参照のみで、クロージャ依存ゼロ。strategic-aiは戦略ページ
  のみ読込のため、新規モジュールも戦略ページのみでよい。

## 実装結果

1. hourTurn換算群の集約（`game/constants.js`）: ヘルパー4種を新設。
   `strategicHourTurn`（ターン→絶対時刻）、
   `strategicTurnFromHourBase`（timeBaseHour→戦略ターン、round・
   フォールバック付き）、`strategicTurnFromHourTurn`（時間刻みturnの
   正規化、floor＋`>72`ガード維持）、`hoursToStrategicTurnsCeil`
   （経過時間→ターン数、ceil・フォールバック付き）。
   呼び出し18箇所＋定数直接参照（毎時ループ2件・艦隊移動の時間予算・
   荒天exposure・地上戦timeSpan・燃料見積り・日付表示判定2件）を置換。
   丸め・境界・フォールバックは従来式と同値（スモーク回帰で固定）。
2. 陣営同盟リストの部分集約: 用途別に3組の凍結定数を定数正本へ追加し、
   直書き11箇所とlogisticsの `FACTION_ALLIANCES` を寄せた。
   諸元二分は `SPEC_AXIS_FACTIONS`／`SPEC_ALLIED_FACTIONS`、
   原爆の消費グループは `ATOMIC_USE_GROUP_*`、外交不在時フォールバックは
   `FALLBACK_ALLIANCE_*`。値は同一でも参照を分け、将来の片方変更が
   他方へ波及しない。動的外交判定（getAllianceKey/isAlliedFaction、
   diplomacyPairs正本）とは混同しないよう用途を明記。
   FR・SUを含めない従来挙動は不変。
3. strategic-ai河川分離: 255行を逐語で新規
   `game/strategic-ai-riverine.js`（268行）へ移し、
   `SolomonStrategicAIRiverine` として公開。strategic-aiは
   5,078→4,826行。offmap切り出しと同じ分割代入で同一参照のまま
   従来の公開API名を維持し、
   strategic.html（script＋ブートガード）・harness loadOrder・
   global一覧・eslint globalsへ登録。戦術ページ（index.html）は
   strategic-ai自体を読まないため登録しない（スモークで固定）。

スモーク回帰を追加: hourTurn換算ヘルパーの同値（丸め・境界・
フォールバック）、諸元二分リストの順序・凍結・FR/SU除外、
河川分離の公開API維持、河川モジュールの読込順・ページ範囲。

## 検証

- スモーク全件: 全セクション合格（OK 2,518件、NG 0件、実時間約3分2秒。
  新規回帰4件込み。240ターン進行例外なし、日本初期スコア
  NORMAL 641据え置きをスモーク内で確認）。シード揺れなし。
- ESLint: `npm install` 後 `eslint data game map ui tools` クリーン。
- bump-version: `v=20261228-my6t1dfe` を両HTMLへ反映（両HTML一致）。
- 海路nm照合: `node tools/build-sea-route-nm.js --check` OK
  （全476辺 sea 446／river 20／ferry 10）。
- バランス影響: 換算ヘルパーは従来式と同値、諸元二分リストは従来の
  直書きと同順・同集合、河川分離は逐語切り出しのため数値変更なし。
  セーブ形式v3不変、旧セーブ読込互換維持。
- 公開配信・CI緑化・実機目視は未pushのため未確認。

## 判断事項・残課題

- 海岸線pad統一・ピンチ中クリップ流用は実機で引っかかりが確認できた
  場合にセットで実施（スモークでは視覚回帰を機械検証できない）。
- 海路ウェイポイント焼き込みは描画専用なら可。移動経路への適用は
  全辺の両方向照合監査が前提のため未実施。描画専用も今回は対象外。
- CIワークフロー更新は本人手動（手順は前回記録
  `maintainability-lightweight-2026-12-27.md` のとおり。作業コピー側
  ワークフローは古いためpushで戻さない）。
- 巨大ファイル分割の次点は economy改装・修理（相互参照の帰属を
  決めてから）。strategic-aiの河川封鎖（約510行）は依存が多いため
  単独では切り出していない。
- 動的外交判定側の陣営リスト（historical-systems等の史実イベント条件）
  は意味が違うため集約対象外として残した。UI側が爆弾/魚雷/ツリー基礎の
  選択に動的getAllianceKeyを使い実処理の静的二分と食い違う既存の混在
  （TH/DE/IT同盟前は表示が米系・実処理が日本系）も、表示変更になるため
  別判断として残した。
- 次点候補（調査で発見、今回は未実施）: `isFriendly` 同一定義3重複
  （economy/stockpile/transport、logisticsのisAlliedFactionと同値）の集約、
  沿岸上限フォールバック300のUI側6箇所集約（`||`と`??`の差に注意）、
  拠点索引キャッシュ（要計測）、艦隊種別推定3実装の統一（特性テスト先行）。
- push時は `package-lock.json`・`node_modules`・WebP原本・
  CIワークフロー乖離分を対象外にすること。
