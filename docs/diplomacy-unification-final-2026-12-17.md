# 外交一本化・最終段階（2026-12-17）

基準: GitHub main `2f4ca00`。第1段階（`docs/maintainability-2026-12-16.md` 提案7）で
`historical.diplomacyPairs` を正本化し、旧ミラー `state.diplomacy`（プレイヤー視点関係値）と
`state.declaredWars` は旧ビルド互換のため同期を保っていた。今回はその最終段階として、
ミラーへの書込を停止し、読取を正本経由へ統一した。

## 実装

- **単一正本**: 外交状態・関係値・同盟・交戦判定はすべて `diplomacyPairs` 経由
  （`pair` / `isWarPair` / `isAlliedPair` / `relationOf` / `relationValue` / `setPair` /
  `setRelationValue`）。初期状態（`data/strategic-world.js`）はミラーを生成せず、
  初期関係値は `INITIAL_DIPLOMACY` からペア生成時に取り込む。
- **旧形式の取込**: `importLegacyDiplomacyMirrors` が、旧セーブ・旧戦術セーブに残る
  `diplomacy` / `declaredWars` を一度だけ正本へ取り込んでフィールドを削除する。
  両方ある場合は従来の実効値どおり交戦は OR、関係値は `diplomacy` 側が勝つ。
  `ensureHistoricalSystems` のほか、`isWarPair` / `relationValue` に旧形式の状態が
  直接渡された場合も先に取り込むため、ミラーのみの状態でも判定が壊れない。
- **書込停止**: `setPair`（宣戦・停戦・判断イベント・歴史イベント）、
  `setRelationValue`、`declareWar` / `makePeace`（`game/strategic-trade.js`）は
  ペアのみへ書く。外交システム未初期化時のミラー書込フォールバックは廃止し、
  理由付きで拒否する。タイ停戦処理の冗長な `declaredWars` 除去も削除。
- **読取移行で見つけた欠陥の修正**:
  - 守備成長の交戦ボーナス判定が `declaredWars` だけを見ていたため、ペアのみに立つ
    交戦ではボーナスが付かなかった。`isWarPair` 判定へ修正。
  - 太平洋戦争開始判定（目標ゲート）が満州国対米英蘭豪の交戦を `declaredWars` で
    見ていた。ペア判定へ統一。
  - 甲標的発進の交戦判定にあった `declaredWars` フォールバックを削除し正本のみに。
  - 貿易上限・外交画面の関係値フォールバック（`state.diplomacy` 直読み）を削除。
- **戦術移行**: 戦略→戦術ハンドオフは `historical` のみ引き継ぐ。旧形式の戦術セーブ
  （ミラーのみ）は `createBattleState` で正本へ取り込んで削除する。
- **セーブ形式 v3**: `saveFormatVersion` を 2→3 に上げ、`diplomacy` / `declaredWars` は
  保存しない。v2 以前のセーブは読込時にミラーを取り込んで復元する
  （ミラーのみ／両方あり／正本のみの3形式を回帰テストで固定）。
  新形式のフィールド欠落（`historical` 自体が無い等）でも初期値で補完して動作する。

## 同種欠陥の全体検索

検索語 `declaredWars` / `.diplomacy` / `relationValue` / `setRelationValue` / `isWarPair` /
`alignment` / `.relation` を `game ui data map` 全体に実施。残るミラー参照は
旧形式取込（`importLegacyDiplomacyMirrors` とその呼び出し条件）、保存時の除外、
旧セーブ正規化の配列サニタイズのみ。AI・判断イベント・禁輸・貿易・海戦判定は
いずれも従来から `isWarPair` / `pair` 経由であり、今回の変更で経路は変わらない。
スモーク内の交戦セットアップもミラー直接操作から `setPair` 経由へ移行し、
ミラー操作は旧形式互換テストに限定した。

## 検証

- スモーク940件全項目合格（外交最終段階の回帰4件追加: 初期状態にミラー無し、
  宣戦・停戦でミラー再生成なし、旧セーブ3形式復元と v3 保存）。
- 変更ファイル `node --check` 合格。ESLint クリーン
  （実行環境にプロジェクト内バイナリが無いため npx キャッシュの ESLint v10.17.0 で実行。
  `package.json` 指定は ^9）。
- 無操作1,705ターン（シード20261216）: 全承認612点・全見送り628点で
  直前（全承認612点・全見送り628点）と一致し、無操作勝利なし・NaNなし。
  セーブ往復で拠点257件復元、ミラー再生成なし。
- 公開確認と実画面確認の結果はコミット報告に記載する。

## 残課題

- 外交一本化は完了。旧ビルドで v3 セーブを読むと外交状態が初期化される
  （ミラーが無いため）。旧ビルドへの逆互換は今回で終了。
- `activeState` 依存の判定（引数なし `isWarPair` 等）は従来どおり残る。
  外交の正本化とは別課題として扱う。
- セーブ圧縮保存、同盟国資産の操作権限方針など、他の残課題は
  `docs/overall-audit-slimming-2026-12-17.md` のとおり。
