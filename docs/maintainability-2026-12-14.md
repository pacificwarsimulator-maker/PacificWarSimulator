# 保守性チェック 2026-12-14（兵器開発ツリー追加後）

## 実施済み（同コミット）
- デッドコード削除: `midgetSeq`、`window.SolomonBattle`、未使用CSS 9クラス、`techBonuses.unlockedHulls/Units/Air`・`subTorpFix`・`groundModernized` の集約（消費側ゼロ。効果表示とAIスコア側は存続）。
- 系譜孤児キー修正: `WEAPON_LINEAGES.chiha` の `type89_i_go` → 実在する `type89_iro`。
- 共通化: `isHullUnlocked/isUnitUnlocked/isAircraftUnlocked` を `isUnlockedByEffect` へ一本化。`AUX_LABELS` を ships.js へ移し日米艦艇ファイルの重複を解消。
- スモークテスト強化: 全タブ合計ノード数＝定義総数、系譜キーのカタログ実在、技術モーダル実HTMLの data-node-key 集合＝定義 の3チェック追加（「定義したが画面に出ない」型の再発防止。従来の縦積みチェックは恒真式でフィルタ落ちを検出できなかった）。

## 現状の数値
- 本番 JS+HTML 約17,800行（圧縮行が多い）。巨大関数: drawStrategicMap 697行、runEnemyAI 438行、resolveBaseGroundBattle 358行、processStrategicTurn 285行、getNodeEffectDetails 259行。
- window.Solomon* 25件。SolomonLogistics が175キーの統合API（7モジュールが Object.assign で合流、上書き事故なし）。
- 読み込みリスト: strategic.html 26件 / index.html 18件 / smoke 27件。順序は整合するが、smoke の整合チェックは部分集合判定のみで順序・重複・index側集合を検証していない。
- HTML内インラインJS 約1,416行（strategic 848 + index 568）で smoke では構文チェックのみ。

## 提案（未実施・要判断）
1. ~~兵器ノード144件を各兵器の build から生成~~ 実施済み（2026-12-14）。`build.dev`（seq付き）から生成し、生成前後のノード定義は順序含め完全一致を確認。詳細は docs/weapon-catalog-design.md の生成方式の節。
2. ~~航空パネル二重実装（戦略/ショート）の ui/air-panel.js への共通化~~ 実施済み（2026-12-14）。扇形索敵・攻撃発進・直掩配分・兵装転換・発進ログを SolomonAirPanel へ一本化し、画面差異は variant とコールバック／extraHtml で吸収。常設命令欄と原子爆弾命令は戦略画面固有のため strategic.html に残置。
3. 地図ヘルパー重複15関数。~~まず tryPlaceLabel/drawPillBadge/expandCoastPolygon の3つ~~ 実施済み（2026-12-14、map/map-helpers.js の SolomonMapHelpers。ラベル余白は bounds、海岸線は profile で注入し描画結果は従来同一）。残り12関数は投影定数・状態依存が強いため段階共通化の次段とする。
4. ~~解禁判定の一本化~~ 実施済み（2026-12-14）。`SolomonTechTree.isItemUnlocked` に reqTech（単一必須）と unlock*（OR・戦訓含む）の合成を集約し、生産カタログと識別図譜はこれだけを呼ぶ。変更前後で全カタログ×状態シナリオ4,730ケースの判定一致を確認。
5. ~~未接続フィールドの判断~~ 実施済み（2026-12-14）。いずれも削除した。
   - groundModernized: groundAttackMul と重複する表示専用フラグのため削除（表示バッジも削除）。
   - fuelUsePerDay（36種）: 燃料消費システムが無く、接続は経済バランス変更になるため削除。再導入時は消費処理とセットで。
   - landingBonus（9種）/ landingCap（7種）: 上陸は艦艇 landingCraftCap と beachThroughput で解決済みのため削除（二重管理回避）。
   - lineage/variantOf（カタログ側51+39件）: WEAPON_LINEAGES が正本で、カタログ側は欠落・不一致があったため削除。
6. ~~インラインJS切り出し＋ESLint導入~~ 実施済み（2026-12-14）。戦略画面本体を ui/strategic-app.js、戦術画面本体を ui/tactical-app.js へ切り出し（HTML内はブートエラー表示用インラインのみ）。eslint.config.js（正確性ルールのみ）と package.json（npm run lint）を追加し、lint はクリーン。導入時に実バグ3件を検出・修正: シンガポール産業上書きの重複キー、備蓄プール配備の ensureGarrisonUnit 未定義参照（配備が例外になる状態だった）。CI への lint 追加は .github/workflows/ の権限のため手動作業。
7. 巨大関数分割: getNodeEffectDetails は実施済み（2026-12-14、戦訓/技術/能力値の3ヘルパーへ分割、全ノード614件の出力一致を確認）。runEnemyAI は特性化テスト（固定シード再現）をスモークへ追加し、通信傍受判定と敵艦隊認識生成を抽出済み。残り: drawStrategicMap レイヤー分割（Canvasスタブ/スクリーンショット確認とセット）、processStrategicTurn フェーズ抽出（乱数列＝処理順に注意）、resolveBaseGroundBattle 分割。
8. smoke 盲点: UI描画ほぼ未実行（識別図譜の表示件数未検証）、DOMスタブがID誤記を吸収、index部分読込コンテキスト未検証、グローバル存在チェック19/25件。識別図譜の表示件数照合と index コンテキスト照合の追加を推奨。
9. export表面の整理: 外部参照ゼロの export メンバー51件（関数自体は内部使用あり）。
