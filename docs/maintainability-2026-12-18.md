# 保守性点検 2026-12-18

基準コミット `1e7d39f`。3系統並行監査（巨大関数・重複・死にコード／テスト・ESLint・文書／支援兵科・石炭）を行い、挙動不変の小〜中規模改善だけを実施した。大規模な一括整形とファイル分割は行っていない。

## 点検結果（実測）

- 本番JS 37ファイル・約34,200行、名前付き関数978件。100行超の関数49件、200行超12件（最大 `runEnemyAI` 408行）。
- export 673件中、本番・テストとも外部参照ゼロが41件（6.1%）。内部の死にコードはほぼなし。
- スモーク1,156件全合格（基準時点）。本番37ファイル全て実行されるが、`ui/strategic-modals.js` の行カバレッジ約47%など未実行領域に偏り。
- ESLintは現行コードで2件エラー（未使用変数、tools globals不足）。CIにlintステップなし。
- 支援兵科の効果数値は実質6ファイルに分散し、熟練工率がUI側に2回複写されていた。
- 石炭単価（製鉄70/Lv・人造石油100/Lv）が精製レシピ外にあり、経済処理2か所・貿易需要・施設表示に重複直書きされていた。人造石油の石炭消費は施設表示に出ていなかった。
- docs 75件に索引がなく、生きている文書（README、ダメージモデル計画、艦影仕様）が陳腐化していた。日付付き記録の旧数値は記録として正しく、書き換えていない。

## 実施した改善（挙動不変）

1. **ESLintクリーン化**: エラー2件を修正し、違反ゼロの正確性ルール8件（no-fallthrough、no-sparse-arrays、no-compare-neg-zero、no-useless-return、no-unreachable-loop、array-callback-return、no-return-await、prefer-promise-reject-errors）を追加。`npx eslint@9 data game map ui tools eslint.config.js` がクリーン。
2. **未使用export 41件の削除**: exportキーだけを外し、内部で使う本体は残した。export削除で死にコード化した3件（`buildShipSilhouetteSvg`、電探定数2件、投影の未使用分割代入）も削除。
3. **historical-systems のexport整形**: 1,839字の1行（128件）を1キー1行化し、未使用10件を除いて118件に。
4. **石炭・屑鉄のレシピ内包**: `REFINING_RECIPES` に `coalPerLv`（製鉄70・人造石油100）と屑鉄単価を持たせ、経済処理2か所・貿易の国内需要・施設表示がレシピから導出する形に。人造石油の石炭100/Lvが施設表示に出るようになった（表示改善）。
5. **支援兵科定数の集約**: `SUPPORT_BALANCE` を新設し、工兵閾値500・要塞費倍率・建設力、偵察精度、通信係数、衛生後送率・復帰ターン・密林効果、治安重みを集約。`SUPPORT_TEMPLATES` に熟練工率と効果説明を持たせ、UI側の複写2か所と師団付属パッケージの再直書きを削除。工兵の数え方（充足逓減・重機支配・カテゴリ厳密）は経路ごとに意図的に異なるため統一していない。
6. **industryProdMul取得の一本化**: `SolomonTechTree.industryProdMulOf(factions, side)` を新設し、取得6か所を置換。
7. **テスト追加**: harnessのglobal確認へ `SolomonWeaponEpisodes` を追加。UIスモークで未クリックだった工場備蓄・定期輸送・国家兵站モーダルを実クリック。支援兵科・石炭単価・industryProdMulの正本ピン留めをcatalogへ追加。
8. **文書**: `docs/README.md` 索引を新設（現行仕様／日付付き記録の2分類）。READMEの最新監査参照・構成・lint手順を更新。ダメージモデル計画・艦影仕様・旧監査へ状態行を追記。

## 検証

- スモーク **1,166件全合格**（基準1,156件＋harness global確認4件＋ピン留め3件＋モーダル実クリック3件）。
- ESLint（v9、キャッシュ利用）クリーン。変更ファイルは `node --check` 通過。
- 無操作1,705ターン（初期状態生成後にシード20261216へ固定、判断は全承認／全見送り）: 全承認601点「敗北」帯・全見送り634点「引き分け」帯、拠点299件維持、NaNなし、無操作勝利なし。なお初期状態のrngSeedは生成時刻由来のため、シード固定は生成後に行う必要がある。
- bump-version実施。

## 残課題（提案のみ、優先順）

1. **収支表示と実処理の単一化**（中）: `getBaseResourceBreakdown` と `processBaseIndustryAndRefining` の二重実装が最大の保守リスク。先に「表示net＝実処理の増減」を全拠点でassertする特性化テストを足してから共通コアへ寄せる。
2. **CIへのlint追加＋package-lock生成**（本人の手動作業）: `.github/workflows/smoke-test.yml` はアプリ権限で編集できない。setup-nodeの後に `npm install --no-audit --no-fund` と `npm run lint` を追加する。lock生成とengines明記も併せて。
3. **historical-systems.js（約2,900行・export118件）のファイル分割**（中〜大）: 継ぎ目は明確だがクロージャ共有の棚卸しが要る。やるなら鉄道・編成から、同一グローバルへObject.assign合流方式で。
4. **巨大関数の分割**（中）: `runEnemyAI`（408行）・`runAiMilitaryProduction`（342行）は乱数消費順序が変わると長期進行が変わるため、逐語抽出＋シード固定の長期進行一致を条件に。表示系（buildStaffTodoItems、renderAutoConvoyModal等）は先に切り出せる。
5. **activeState依存の段階解消**（中）: logisticsの外交ラッパー群がstateを受け取れない一点に集約。任意state引数を足して明示渡しを既定にする。
6. **備蓄プール操作・潜水艦/ASW・洋上補給の直接回帰**（小）: プレイヤー操作起点でターン進行から呼ばれない関数の未実行領域。
7. **工兵の数え方統一・衛生密林効果の二値判定・治安の実質2.5倍**（バランス変更のため別判断）。
8. **EQUIP_UNIT_CATEGORIES二重定義の統一**（装備到達性が変わるため別判断）、石炭不足の不足表示追加、COAL_MIXの艦級データ移行と混焼艦追加、在庫上限への人造石油分追加。
9. 圧縮行の一括整形は行わない（触った関数だけ局所整形する現行方針を継続）。テスト専用export約96件は特性化テストの入口として維持する。
