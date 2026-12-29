# 軽量化の本命 実装記録（2026-12-29）

状態: 実装・検証完了・未push（push承認待ち。承認カードは出さない）
基準: GitHub main `9c77263`、374拠点、カタログ全1,230件、登録総数92枚
未push分: 本実装に加え、特設監視艇監査記録（`docs/watchpost-picket-audit-2026-12-29.md`）のpush結果追記が作業コピー側に残る。

## 目的・方針

- `seaSupplyArrival` の呼び出し集約、海路ウェイポイント焼き込みなど、結果不変の範囲で軽量化する。
- 意味変化がある場合は明記する。フェーズ開始時点スナップショット化のような意味変化は、結果不変を証明できない限り採らない。
- 同種欠陥の全体検索を行い、動作・バランス不変を確認する。

## 調査

- 既存記録 `docs/overall-audit-2026-12-29.md`: 最大占有は `seaSupplyArrival`（平時12.8%・戦時9.4%）、海路辺456辺の冷間生成は合計約1.59秒・最大1辺約107ms。呼び出し集約はターン−5〜10%見込みだがフェーズ開始時点スナップショット化の意味変化を伴うこと、海路ウェイポイント焼き込みは456辺・約31KBで生成物鮮度管理が前提、描画用途は挙動不変、航行用途は不一致6辺の両方向保持が要ることが残課題だった。
- 子調査2件（読み取り専用）で、ウェイポイント不一致6辺の特定（`brisbane|port_moresby`、`cam_ranh|haiphong`、`colombo|sabang`、`efate|noumea`、`los_angeles|san_francisco`、`suva|tongatapu`）と、`seaSupplyArrival` 呼び出し側の集約済み／未集約の棚卸しを行った。
- 既に集約済みだった呼び出し側: `game/logistics.js`（所有陣営ごとに1回）、`game/strategic-trade.js` の到達率表1回引き（2026-12-24監査）、`game/strategic-transport.js` の中国輸入、`map/strategic-map.js` の描画1回、`game/strategic-ai.js` の `invasionSupplyCutInfo`（呼び出し側キャッシュ）。

## 実装（すべて結果不変）

### 1. 海路ウェイポイント焼き込み

- `tools/build-sea-route-nm.js` を拡張し、`data/sea-route-nm.js` に加えて `data/sea-route-waypoints.js` も生成・`--check` 照合する。生成ツールは焼き込み表を読み込まないため、`--check` は常に再計算との照合になり自己照合にならない。
- 生成物は sea/ferry 456辺の辞書順方向＋逆方向不一致6辺の逆方向エントリ＝全462件、40,778バイト（gzip約11KB）。形式はキーが `'始点拠点ID|終点拠点ID'`、値が `[始点座標, ...buildSeaWaypointsの返り値（終点含む）]`。1辺1行で差分レビューしやすい形にした。
- `map/sea-route.js` の `buildSeaWaypoints` に焼き込み参照を追加。座標キー索引を遅延構築し、辞書順方向を先に登録して逆方向エントリ（不一致6辺）で上書き、それ以外は反転で導出する。返り値は従来どおりコピー（呼び出し側が `fleet.waypoints.shift()` 等で配列を破壊するため）。表が未読込のページ（戦術画面 `index.html`）では従来どおり計算する。任意座標（艦隊現在位置→目標、貿易線の非辺ペア等）は表に当たらず従来計算へフォールバックする。
- 登録: `strategic.html` の script タグ＋ブートガード、`ui/strategic-app.js` の必須チェック、`tools/smoke/harness.js` の loadOrder と global 一覧、`eslint.config.js` の solomonGlobals。`index.html` には追加していない（戦術画面は焼き込みなしで従来計算）。
- 見た目の変化（意図したもの）: 描画の漸進生成（1フレーム10ms予算）が不要になり、初回フレームから海路が全線表示される。経路の形そのものは両方向とも不変。

### 2. `seaSupplyArrival` の署名・平時経路

- 平時満額結果を状態×陣営でキャッシュし拠点数で検証する（`game/historical-systems.js`）。交戦判定は毎回行うため開戦ターンは通常経路へ入る。戦時結果も従来から共有オブジェクトを返しており、呼び出し側が書き換えない前提は同じ。
- 署名の文字列混合 `mixStr` を係数キャッシュ化。逐次混合 `sig=sig*31+c`（各文字）→`sig*31+len` は `sig*31^(len+1)+add`（mod 2^32）と数学的に同値なため、文字列ごとに `{pow, add}` を1回だけ求めて再利用する。署名値そのものが従来と完全一致し、キャッシュ判定・結果は不変（同値性は乱数文字列で検証済み）。

### 3. 呼び出し集約（同種欠陥の全体検索で見つけた未集約分）

- `game/strategic-ai.js`: 前線港評価の `arrivalOf` が港ごとに `supplyArrivalRate` を呼んでいたのを、到達率表を1回だけ引く形へ（評価中に状態は変わらない）。
- `game/strategic-transport.js`: `convoyLegPass` が区間ごとに `arrival.edges`（約500件）から `passByPair` Map を再構築していたのを、到達率結果オブジェクトをキーにした WeakMap キャッシュへ（同端点の複数辺は従来どおり後勝ち）。
- `game/strategic-trade.js`＋`ui/strategic-modals.js`: 到達率結果の陣営別キャッシュ（任意引数 `arrivalCache`）を新設し、貿易契約の第2パスと外交画面の貿易行で共有する。配送で変わるのは在庫のみで到達率の入力（所有・施設・艦隊・船団・鉄道）は変わらない。
- 補充ループ（`processGroundReplenishment`）: 到達率表を陣営ごとに1回だけ引く。補充で変わる署名入力は兵員数だけで守備数は敵所有拠点の圧力にしか効かないため、自軍・同盟・中立拠点の部隊では結果不変。敵所有拠点（使用権駐留）の部隊が混ざる陣営だけ従来どおり部隊ごとに引く。
- `game/strategic-offmap.js`: 英国オフマップの到着港をジョブごとに求め直さず先頭の結果を使い回す（到着で増えるのは停泊艦・備蓄のみで到達率入力は変わらない）。
- `game/strategic-ai.js` の `importBlockadeInfo`: 供給国ループで到達率結果と輸出側封鎖の表を共有する。
- 署名の粗粒度化: 拠点intelは主因ラベルの既知判定（鮮度5ターン以内）の真偽値だけ、艦隊intelは潜水艦名指しの真偽値だけ、軍需工場数は補給源判定の有無だけを署名へ入れる。intel記録のたびの全面再計算（10ms級）が消え、鮮度切れで真偽が反転するターンは署名が変わる。推定内訳（estimatedRoles）の変化も従来より正しく拾える。

### 採らなかったもの（意味変化のため）

- フェーズ開始時点スナップショット化（補充ループ等で到達率を1回に固定する形）: 補充で兵員数が変わると署名（守備概数）が変わり得るため、結果不変を証明できず見送り。
- 反実仮想（ownerOverride）の削減・増分化: 侵攻評価の下流目標ごとに全面再計算する形は、結果不変の集約がなく単独段階の判断事項として残す。
- 辺構成ハッシュの検証走査（全辺の種別確認）の省略: 辺の動的変更で古い結果を返さないための既存防御であり維持。
- 同盟集合のキャッシュ: 外交変更時に署名が変わらなくなる恐れがあり見送り。

## 実測（2026-12-29、node、共有CPUのため絶対値は目安）

- 海路ウェイポイント: 456辺・両方向の `buildSeaWaypoints` 結果JSONのSHA-256が焼き込み前後で完全一致（`d8707fe9d77e5cbf43b7f30a6556141976dbae624c4ffb5d664ec9f636e03de3`）。冷間生成は約1,573ms→約6ms。辺476（sea446・river20・ferry10）、ウェイポイント総数1,502点、374拠点に座標重複なし。
- `seaSupplyArrival` 平時: 約0.305ms/回→約0.012ms/回（374拠点分の `byBase` 再生成が消えた）。
- `seaSupplyArrival` 戦時署名ヒット: 約0.19〜0.24ms/回（1943年8月・対米英蘭豪開戦の初期状態。洋上艦隊が多い中盤はこれより重い）。署名の主コストは拠点ごとの航空機・守備集計と辺構成検証で、結果不変の範囲ではこれ以上畳めない。
- 日本初期戦略スコアNORMAL 641／EASY 660は不変（スモークの固定チェックで確認）。

## 検証

- スモーク全合格（OK 2,667件。新規回帰3件追加: ウェイポイント焼き込み462件の両方向完全一致＋ポリライン長とnm表の一致、平時満額キャッシュ再利用と開戦時の切替、intel鮮度内の更新は再計算せず鮮度切れで再計算する）。
- ESLintクリーン（`eslint data game map ui tools`）。
- `node tools/build-sea-route-nm.js --check`: nm全476辺・ウェイポイント全462件とも照合OK。
- `node tools/bump-version.js` 実行済み（`v=20261229-my8rp0wh`）。
- 変更ファイル: `data/sea-route-waypoints.js`（新規）、`data/sea-route-nm.js`（再生成・内容不変）、`map/sea-route.js`、`game/historical-systems.js`、`game/strategic-ai.js`、`game/strategic-transport.js`、`game/strategic-trade.js`、`game/strategic-offmap.js`、`ui/strategic-app.js`、`ui/strategic-modals.js`、`strategic.html`、`index.html`（bump-versionのみ）、`eslint.config.js`、`tools/build-sea-route-nm.js`、`tools/smoke/harness.js`、`tools/smoke/extra-history.js`、`docs/README.md`、本記録。加えて特設監視艇監査記録のpush結果追記が未push分として残る。

## 残課題

- `--check` のCI配線（WebP・海路nm・ウェイポイント）は本人手動のワークフロー更新待ち。鮮度担保は当面スモークの構造チェック＋手動 `--check`。
- 軽量化の残り: 索敵センサー軽量集計、描画前景の空間索引化、起動時JSの遅延束拡張（gzip約−7.8%だが入口が多い）。
- `seaSupplyArrival` のフェーズ開始スナップショット化は意味変化のため判断事項として残す。
- 公開配信・CI緑化・実機目視は未確認（未pushのため）。
