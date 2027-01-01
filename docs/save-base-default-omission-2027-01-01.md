# セーブ余裕作り: 拠点の既定値省略（2027-01-01）

## 目的・前提
- 401拠点時点（main `5b5b4e0`）の初期セーブ約747,948文字、760,000文字ガードまで余裕12,052文字。拠点追加の前提として余裕を作る。
- 候補記録 `base-addition-candidates-by-region-2027-01-01.md` の推し案: 拠点の0/false/null項目省略で約-40,844文字。`limitedUnitLedger` の0省略は実施済みのため対象外。
- push禁止・承認カード禁止。未pushは記録文書1件のpush結果追記のみが既存分として残っている前提。

## 方針
- セーブ書き出し（`game/strategic-save.js` `exportStrategicSaveData`）で、拠点オブジェクトのうち既定値と一致する項目だけを省略する。省略対象は明示リストで固定し、未知キー・意味が既定と異なる0/false/nullは残す。
- 読み込み（`importStrategicSaveData`）で、移行・正規化より前に欠落項目へ既定値を補完する。旧セーブ（省略なし・0明示）はそのまま読める。
- 完全往復一致は意味論的同一性で判定する（保存→読込→再保存の安定性と、主要拠点フィールドの一致）。`savedAt`・乱数状態・表示キャッシュ等、既存仕様で往復しないものは対象外として明記する。
- 改竄・欠落・型異常（文字列・配列・巨大値・負値等）で例外死・暴走しないこと。既存の正規化・クランプ経路を壊さない。
- 同種検索: 他オブジェクトの既存省略方式（艦・台帳・intel・図鑑差分）、補完漏れ経路（移行・旧セーブ補完拠点・占領追随）、真値漏れ（省略で敵情報が増えないこと）。

## 途中経過
- 着手: スキル `interactive_defect_sweep` 最新版を確認済み。本記録を作成し索引へ追加。
- 実測・実装・検証の結果は以下へ追記する。

## 実測（省略前）と監査
- 初期セーブ実測747,936文字（401拠点、余裕12,064文字。記録値747,948とは乱数状態等の差で微差）。保存済み拠点の既定値断片は約55,457文字分（`occupationResistance:0` 318件、`isDockyard:false` 375件、`runwayDamage:0` 全件、空`airUnits` 353件、空`industry` 210件等）。読込後に再保存すると既定項目が増えて853,366文字になる（`fortLevel`・`minefields`・`prepSuppress*` が全拠点へ付くため）ので、省略は再保存時にも効く。
- 欠落と既定値が同義でない箇所（補完を移行より前に行う理由）:
  - `heavyOil`/`iron`/`industry` 欠落は古代セーブ移行で初期定義から種付けされる。`coal`/`scrapIron`/`machineTools` 欠落も初期値補完。`portLv`/`airbaseLv` 欠落はクランプ既定が初期Lvへ戻る。
  - `beachThroughput`/`runwayLength` 欠落は `ensureHistoricalSystems` が港Lv・飛行場Lvから再計算する（明示0と異なる）。
  - `security` 欠落は中国主要都市で45へ寄る経路がある。`airUnits` 欠落は初期配備シード回避のため空補完が要る。
  - `ordnanceState.rearmTurnsLeft` 欠落は `<=0`/`===0` 判定が偽になるため0補完が要る。
- したがって、省略形式であることを示すマーカー `baseDefaultsOmitted: 1` を書き出しに付け、マーカーのあるセーブだけ欠落を既定値で補完する。マーカーの無い旧セーブは従来の移行・種付けをそのまま通す（形式v3不変。旧ビルドで新セーブを読むと欠落が旧移行で解釈される点は残課題に記す）。
- 省略対象（明示リスト）: 在庫16品目0、`portLv`/`airbaseLv`/`runwayLength`/`beachThroughput`/`runwayDamage`/`fortLevel`/`minefields`/`prepSuppressTurns`/`prepSuppressPower`/`occupationResistance`/`operationResolvedTurn`/`operationExecutedTurn` の0、`security:70`、`allyBurdenFactor:1`、`isDockyard:false`、`groundBattle`/`lastOperationReport`/`accessOwner` のnull、空の `industry`/`airUnits`/`equipmentStock`/`facilities`/`knownBy`/`groundUnits`/`airRepairQueue`。入れ子は `ordnanceState.rearmTurnsLeft:0` と `airUnits`/`equipmentStock` の0項目。
- 除外（0・欠落・nullが同義でない）: `fortIntegrity`（欠落=100%扱い、0は枯渇）、`knownBy` のfalse項目（明示的な未知）、ターン刻印類（`aiLast*`・`lastBaseRepairHour`・揚陸受入記録・修理警告ターン。読込側が無効値を消す既存仕様に任せる）、`airType`・`owner` 等の非既定項目。
- 同種検索: 艦の既定省略・台帳0省略・intel差分・図鑑差分・`resourceCaps` 差分・`industry` 0項目省略・空 `discoveredDepositIds`/`industryDamage` 省略が既存方式。今回も同じ「書き出しで省略・読込で補完・元状態不変」の型に揃える。真値漏れは省略で増えない（保存情報が減るだけ）。

## 実装
- `game/strategic-save.js`: `BASE_SAVE_DEFAULTS` 明示リストと `fillBaseSaveDefaults` を追加。書き出しで既定値一致項目・入れ子0項目（`airUnits`/`equipmentStock` の0、`ordnanceState.rearmTurnsLeft:0`）を省略し `baseDefaultsOmitted: 1` を付ける。読込ではマーカーがある場合だけ移行前に補完し、型異常（数値文字列は数値化、非有限・型違いは既定値）も寄せる。元状態は変更しない（入れ子は複製してから落とす）。
- 同ファイル移行正規化: `beachThroughput`/`runwayLength` が存在する場合だけ0〜10,000へクランプ（欠落は旧セーブ再計算に任せる）。改竄で上陸受入が無制限にならないようにする同種是正。
- `tools/smoke/catalog-bases.js`: 回帰7件追加（省略・マーカー、非既定値と `fortIntegrity:0` 保持、全拠点往復の意味論的一致、再保存安定、旧形式互換、マーカーなし従来補完、型異常耐性）。既存の旧セーブ再現1箇所を空`industry`省略に合わせて修正。
- `tools/smoke/core.js`: 旧セーブ補完テストがマーカーを消して真の旧形式を再現するよう修正。
- `node tools/bump-version.js` 実施（`v=20270101-mycxutww`、両HTML統一）。

## 検証
- 初期セーブ: 747,936文字 → **670,849文字**（-77,087文字、760,000ガードまで余裕 **89,151文字**）。読込後の再保存: 853,366文字 → 747,006文字（余裕12,994文字）で、再保存もガード内に入るようになった。
- 往復: 全401拠点の主要フィールド（所有・港/飛行場Lv・造船可否・治安・同盟負担・抵抗・受入・滑走路・在庫16品目）と航空機数・部隊数が意味論的に一致。工業Lvは空拠点への史実工場下限補完（既存仕様、旧形式でも同一）で増える場合があるが減らない。旧形式（明示・マーカーなし）と新形式の読込結果は主要フィールド全一致。
- 改竄: `portLv:'x'`・`security:null`・`industry:'boom'`・`airUnits`配列・`groundUnits`文字列・負在庫・巨大 `beachThroughput` 等でも例外死せず既定・上限へ寄り、再保存もガード内。数値文字列は数値化される。
- `npm test` 全セクション合格（catalog初回は旧セーブ再現テスト1件が空`industry`省略で落ち、テスト側を直して再実行で全合格。シード揺れなし）。
- `npm install` 後 `npx eslint data game map ui tools` クリーン（package.json/package-lock.json不変）。
- 海路 `node tools/build-sea-route-nm.js --check` 照合OK（全502辺・ウェイポイント486件）。
- 公開ビルド確認は未実施（push禁止のため）。実機・実プレイ未確認。

## 残課題・未push
- 未push: 本単位の変更一式（`game/strategic-save.js`、`tools/smoke/catalog-bases.js`、`tools/smoke/core.js`、`strategic.html`、`index.html`、本記録と `docs/README.md` 索引）に加え、既存の記録文書1件のpush結果追記が残る。push・承認カードは行っていない。
- 旧ビルドで新セーブを読むとマーカーが無視され、欠落項目が旧移行（初期Lv・種付け等）で解釈されて値が戻る場合がある。形式v3不変の既存省略方式（台帳・intel等）と同じ制約。必要なら形式v4化で警告を出す判断が残る。
- 次の拠点追加は余裕89,151文字（tier3小拠点換算で数十件分）から開始できる。再保存時は余裕12,994文字まで縮むため、長期進行セーブの容量は引き続き監視対象（陸上部隊の派生項目省略が次の候補）。
