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
4. 解禁判定の一本化: カタログ側 build.reqTech とノード側 effect.unlock* の二重ゲート（AND）。どちらを正とするか決めて寄せる。
5. 未接続フィールドの判断: groundModernized（表示のみ）、fuelUsePerDay（36種）、landingBonus（9種）、lineage/variantOf（WEAPON_LINEAGES と二重化）。接続するか消すか仕様判断。
6. インラインJSを ui/strategic-app.js 等へ切り出し → ESLint（正確性ルールのみ: no-undef/no-dupe-keys/no-unreachable 等、整形ルールなし）導入。CI は package.json + npm ci + lint 追加。
7. 巨大関数分割の優先順: getNodeEffectDetails（最安全）→ drawStrategicMap レイヤー分割（Canvasスタブ/スクリーンショット確認とセット）→ processStrategicTurn フェーズ抽出（乱数列＝処理順に注意）。runEnemyAI は特性化テスト追加後。
8. smoke 盲点: UI描画ほぼ未実行（識別図譜の表示件数未検証）、DOMスタブがID誤記を吸収、index部分読込コンテキスト未検証、グローバル存在チェック19/25件。識別図譜の表示件数照合と index コンテキスト照合の追加を推奨。
9. export表面の整理: 外部参照ゼロの export メンバー51件（関数自体は内部使用あり）。
