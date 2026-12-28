# 保守性・軽量化の残り バグチェック（2026-12-28）

状態: 監査・修正・検証完了・未push（push承認待ち。承認カードは出さない）。
基準: GitHub main `b1fc5fe` ＋ 保守性・軽量化の残り（未push、スモーク2,518件合格）。
正本: `maintainability-remaining-2026-12-28.md`。

## 監査範囲

1. hourTurn換算ヘルパー4種（`strategicHourTurn` /
   `strategicTurnFromHourBase` / `strategicTurnFromHourTurn` /
   `hoursToStrategicTurnsCeil`）の同値性・丸め方向・フォールバック・
   呼び出し18箇所＋定数直接参照の置換漏れ・誤置換。
2. 陣営同盟リスト部分集約（`SPEC_AXIS_FACTIONS`／`SPEC_ALLIED_FACTIONS`／
   `ATOMIC_USE_GROUP_*`／`FALLBACK_ALLIANCE_*`）の意味差・FR・SUの扱い・
   順序・凍結・動的外交判定との混在・直書き残り。
3. strategic-ai河川分離（`game/strategic-ai-riverine.js`）の公開API維持・
   読み込み順・ブートガード・戦術ページ非読込・eslint globals・
   harness loadOrder・global一覧の整合、逐語切り出しの欠落・重複。
4. 同種欠陥の全体検索、動作・バランス不変、セーブ形式v3・旧セーブ互換、
   長期シミュレーション、日本初期スコアNORMAL 641／EASY 660。

並行監査3件（hourTurn換算／陣営同盟リスト／河川分離）で実施した。
作業コピーに `.git` が無いため `b1fc5fe` 原文との直接diffは取れず、
同値性は正本に明記された従来式・各所コメント・スモーク回帰・
行数収支を基準に検証した。

## 監査結果

**動作上の欠陥は0件**（重大・中ともなし）。指摘はコメント精度と
スモーク固定範囲の軽微なもの（低）のみで、下記のとおり修正した。

### 1. hourTurn換算ヘルパー4種 — 問題なし

- 実物の `game/constants.js` を読み込み従来式と53,924比較・不一致0件
  （-300〜3000を0.25刻み＋異常値群）。round／floor＋`>72`ガード／
  ceil・フォールバックはいずれも従来どおり。境界72→72、73→1、
  143→1、144→2、round半端108→2、負のtimeBaseHour→1、
  NaN経過時間→フォールバックを確認。
- 呼び出し18箇所（strategicHourTurn 4・FromHourBase 8・
  FromHourTurn 3・Ceil 3）の引数の意味とフォールバックの向きは
  全て従来意図どおり。`timeBaseHour` は生成側で常に72の倍数、
  読込側で非数はnullへ正規化されるため異常入力は実経路に入らない。
- 置換漏れなし。`\b72\b` 残存290件は諸元・座標・色・0.72係数・
  経度バケット（360/5）・砲撃prep係数・表示文など対象外のみ。
  `logistics.js` の `Math.floor(last/72)` はガードが `>=72`＋鮮度条件付きで
  ヘルパー（`>72`）と意図的に違うため未集約が正しい
  （寄せると last=72 の換算が壊れる）。
- `TACTICAL_MAX_TURN` 参照の日付表示判定2件は戦術時刻として解釈する
  範囲判定のため妥当。tactical-transition の乗数・除数への二重使用は
  同値のため現行挙動は正しい（将来片方だけ変える場合は分離が必要）。
- セーブ形式v3への影響なし（純関数、新規フィールドなし）。

### 2. 陣営同盟リスト部分集約 — 問題なし（コメント精度のみ修正）

- 6定数すべて集合・順序とも従来直書きと同値で凍結済み、3組の参照は
  軸側・連合側とも別。logistics版ALLIESはFR末尾で従来順序どおり、
  コピーのため正本を汚染しない。全13陣営＋NEUTRAL・未知値・null等の
  18値×7判定パターンで従来式との差分0件。
- 意味分類の取り違えなし（諸元二分7箇所・原爆1箇所・フォールバック
  3箇所を全件照合）。凍結で壊れる破壊的操作は全体検索0件。
- 動的外交判定（diplomacyPairs正本）との混在は悪化なし。既存の
  UI表示（動的判定）と実処理（静的二分）の食い違い（TH/DE/IT同盟前は
  表示が米系・実処理が日本系）は値が同一のため不変で、別判断のまま。
- 枢軸/連合リストの完全一致直書きは定数正本以外に残っていない。
  残存は潜水艦ドクトリン `['JP','IT','DE']` 等の意図した部分集合・
  別意味リストのみ。

### 3. strategic-ai河川分離 — 問題なし（コメント不一致のみ修正）

- 公開APIは分割代入のため同一参照（スモークが `===` を固定）、
  `RIVERINE_HOME_RETRY_TURNS === 6` 不変。AI内部の全呼び出し・
  外部参照（スモーク経由）とも到達可能。
- 読み込み順は strategic.html で offmap→riverine→strategic-ai、
  ブートガード登録済み、index.html（戦術ページ）は両モジュールとも
  未読込。harness loadOrder・global一覧・eslint globalsも整合。
- 行数収支が完全一致（切り出し255行、strategic-ai 5,078→4,826行）で
  欠落・重複なし。外部依存は `getLogi()` とグローバル参照のみで
  クロージャ依存・`this` 依存なし。初期化は定義のみで順序依存なし。
- セーブ形式v3への影響なし（`riverineSplitSeq` は従来どおりセーブ対象外、
  再読込で0に戻っても艦隊ID衝突回避ループが既存IDと照合する）。
- 注意点: 読み込み時分割代入のため、新規ファイル
  `game/strategic-ai-riverine.js` の同梱が欠けると戦略ページ全体が
  起動失敗する（ブートガードが未読込を表示する）。**push時の同梱確認が必須**。

## 修正（いずれも低・動作不変）

1. `game/logistics.js`: FACTION_ALLIANCES の古いコメント
   「陣営色用途のみで敵味方判定には使わない」を実態
   （外交不在時の静的フォールバックで getAllianceKey が同盟判定に使う）へ修正。
   あわせて ALLIES コピーへ `Object.freeze` を付け、AXIS側との非対称を解消
   （内部専用・読み取りのみのため動作不変）。
2. `game/constants.js`: 「FR・SU除外」はリスト自体の集合の話で、
   ground二分式と原爆グループ選択は else 側でFR・SU・未知値も連合側へ
   入る従来挙動である旨を補足。
3. `game/strategic-ai-riverine.js`／`game/strategic-ai.js`: 方式の説明を
   実コード（読み込み時分割代入・同一参照。offmap側の呼び出し時
   アローラッパーとは方式が違う）に合わせて修正。正本
   `maintainability-remaining-2026-12-28.md` の「offmap切り出しと同じ
   分割代入」という表現も同様に不正確だが、日付付き記録のため本文は
   書き換えず本監査記録で訂正する。
4. `tools/smoke/catalog-misc.js`: 回帰固定を補強（新規チェック追加ではなく
   既存チェックの条件追加）。hourTurnは round半端108→2・36→1・
   負数→1・143→1・144→2・NaN→フォールバックを追加。陣営リストは
   6定数すべての凍結と、連合側・組間の参照分離を追加。

## 検証

- `node --check`（変更5ファイル）合格。
- bump-version: `v=20261228-my6tfc3u` を両HTMLへ反映（両HTML一致）。
- 海路nm照合: `node tools/build-sea-route-nm.js --check` OK
  （全476辺 sea 446／river 20／ferry 10）。
- ESLint: `npm install` 後 `eslint data game map ui tools` クリーン。
- スモーク全件: 全セクション合格（「全て合格」、実時間約3分。
  既存チェックの条件追加のみのため件数は2,518件のまま。
  240ターン長期進行・日本初期スコアNORMAL 641据え置きをスモーク内で確認）。
  シード揺れなし。
- バランス影響なし（コメント・凍結・回帰条件のみ）。セーブ形式v3不変。
- 公開配信・CI緑化・実機目視は未pushのため未確認。

## 残課題・判断事項

- **push時に新規ファイル `game/strategic-ai-riverine.js` の同梱を必ず確認**
  （欠けると戦略ページ全体が起動失敗する。ブートガードは表示される）。
  あわせて `package-lock.json`・`node_modules`・WebP原本・
  CIワークフロー乖離分は対象外にすること。
- `SPEC_ALLIED_FACTIONS` は本番コード未使用（公開とスモークのみ）。
  対の定義として意図的だが、FR・SU除外のまま将来「連合判定」に
  流用しないよう用途明記コメントを維持すること。
- UI表示（動的判定）と実処理（静的二分）の既存の食い違い、
  占領時CAP初期値（動的）と aircraft 側（静的）のFR/SU時の分かれは
  従来どおりで、表示変更になるため別判断のまま。
- tactical-transition の `TACTICAL_MAX_TURN` 二重使用（乗数・除数）は
  同値のため現行正しいが、将来どちらか一方だけ変える場合は分離が必要。
- 正本の残課題（海岸線pad統一・ピンチ中クリップ流用は実機前提、
  海路ウェイポイント焼き込みは監査前提、CIワークフロー更新は本人手動、
  巨大ファイル分割の次点 economy改装・修理、isFriendly集約等の次点候補）は
  そのまま残る。

## push手順・対象・検証方針（2026-12-28 push時）

- push前にGitHub main先頭が `b1fc5fe` のままであることを確認し、競合を避ける
  （2026-12-28 push直前に確認済み）。
- push対象は26ファイル（変更23＋新規3）:
  `data/aircraft.js`、`data/ground.js`、`data/ships.js`、`data/tech-tree.js`、
  `eslint.config.js`、`game/constants.js`、`game/logistics.js`、
  `game/recon-combat.js`、`game/strategic-ai-riverine.js`（新規・同梱必須）、
  `game/strategic-ai.js`、`game/strategic-economy.js`、`game/tactical-ai.js`、
  `game/tactical-transition.js`、`index.html`、`map/solomon-map.js`、
  `map/strategic-map.js`、`strategic.html`、`tools/smoke/catalog-misc.js`、
  `tools/smoke/harness.js`、`ui/strategic-app.js`、`ui/tactical-app.js`、
  `ui/tactical-battle.js`、`docs/README.md`、
  `docs/f4b-art-register-2026-12-28.md` のpush結果追記、
  `docs/maintainability-remaining-2026-12-28.md`（新規）、
  `docs/maintainability-remaining-audit-2026-12-28.md`（新規・本記録）。
  対象はリモート `b1fc5fe` とのblob SHA照合で全件差分（新規3件はリモート不在）を
  確認した。`package-lock.json`・`node_modules`・WebP原本・内容不変の
  manifest・SVGは対象外で、`.github/workflows/smoke-test.yml` は作業コピーと
  GitHub側で乖離している既知の差分のため含めない。
- push直前にスモーク全合格とESLintクリーン
  （`npm install` 後 `eslint data game map ui tools`）を再確認する。
  スモークのシード再現性の揺れが出た場合は再実行で切り分ける。
- push形式: `/opt/hatch/bin/github push-files
  --owner pacificwarsimulator-maker --repo PacificWarSimulator --branch main
  --message "..." --source-dir /home/hatch/workspace/games/PacificWarSimulator
  --paths-file <NUL区切りパスファイル>`
- push後、main先頭を読み戻して確認する。公開ページへの新バージョン配信と
  CI緑化を確認し、確認できなければ未確認と明記する。

## push結果（2026-12-28）

- コミット `50064eb52bfbdc1696fbe8f6a3c62f52ec5481a6`（main、承認カード承認済み）。
  メッセージ:「保守性・軽量化の残り＋バグチェック修正
  （hourTurn集約・同盟リスト部分集約・河川分離）」。
- push対象は26ファイル（変更23＋新規3）。push前にGitHub main先頭が
  `b1fc5fe` のままであることを確認し、競合なし。新規ファイル
  `game/strategic-ai-riverine.js` の同梱を確認し、push後にリモート側でも
  取得できること（blob SHA一致）を確認した。
- push直前に再実行: `npm install` 後 `eslint data game map ui tools`
  クリーン、スモーク全セクション合格（「全て合格」、実時間約2分51秒。
  シード揺れなし）。
- push後、main先頭が `50064eb` になっていることを読み戻して確認した。
  新バージョンは `v=20261228-my6tfc3u`、374拠点、カタログ全1,230件、
  登録総数92枚。
- 公開ページ（strategic.html）は応答しスタート画面が表示されるが、
  取得コピー（2026-12-28 05:15 UTC取得）にバージョン文字列が含まれないため、
  新バージョン `v=20261228-my6tfc3u` の配信そのものは未確認。
  CI緑化もActions結果の読み取り手段がこの経路にないため未確認。
  実機・実ブラウザでの目視確認も未確認。
- 本節のpush結果追記のみが作業コピー側に残り、次回pushに含められる。
