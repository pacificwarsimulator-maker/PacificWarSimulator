# 保守性・スリム化監査 2026-12-16

基準コミット `5e2a62e`（拠点257件、JS約27,389行うちスモーク3,823行）を
3系統（巨大関数・重複／デッドコード・export・CSS／テスト・セーブ・ESLint・CI）で監査し、
安全に実施できる改善を実装した。セーブ形式は `saveFormatVersion: 2` を維持する。
乱数消費順序が変わる変更は入れていない。

## 実装した改善

### セーブ差分保存（最大の効果）
- 艦区画 `parts` を差分保存化：無傷艦は省略、損傷区画のみ
  `{id,hp,fire,flood,submerged}` を保存し、読込時に `createShipParts` で再生成して上書き。
  旧形式（区画フル保存）もそのまま読める。
- 拠点の `name/short/fuel`（読込時に上書き・再計算される派生値）、`industry` の0値、
  空の `industryDamage/industryStatus/discoveredDepositIds`、`resourceCaps` の既定値一致分を保存しない。
  読込側は既定値へ保存分を重ねて復元する。書き出しは複製に対して行い、進行中の状態を変更しない。
- 実測：初期セーブ 788,599文字（約838KB）→ 463,026文字（約481KB）、約42%削減。
  手動＋オート＋戦術移行バックアップの3面でも約1.4M文字に収まる。

### 索敵判定の一本化
- `isStrategicFleetVisible` と `reconQuality` の二重実装を `strategicReconRatio()` 1本へ統合し、
  距離定数を `RECON_RANGE` として情報レイヤー描画と共有（従来は同じ定数が3か所に直書き）。
  特性化テストをスモークへ追加。

### 編成・解散の共通化
- `canDisbandGroundUnit` / `canMergeGroundUnits` の同一検証を
  `validateStationedUnit(state, baseId, unitId, verb)` へ集約（理由文は従来と同一）。

### デッドコード削除
- 参照ゼロ関数5件（`getEnemyOwners`、`getMonth`、`isHullUnlocked`、`isUnitUnlocked`、
  `isAircraftUnlocked`）と未読フィールド代入2件（`ship.coalImportCover`、`ship.seamenRatio`）を削除。
  関数定義954名の全数カウントで参照ゼロはこれのみ。未使用CSSは0件（動的生成クラス含め全て到達可能）。
  読み込みリスト3か所（strategic.html 31件／index.html 23件／smoke loadOrder 31件）は意図的差分のみで一致。

### 起動チェック補完・ESLint強化
- 戦略画面の必須モジュールチェックに不足9件
  （rng、historical-systems、strategic-stockpile/trade/transport、coastline-data、sea-route、wiki、weather）を追加。
- ESLintに正確性ルール21件追加（`no-var`、`no-eval`、`no-alert`、`eqeqeq`（null比較は除外）等）と
  `SolomonWiki` グローバル追加。追加分は違反0でクリーン。

### テスト強化
- 恒真チェック修正：直掩パネル（描画されなくても合格していた）、宣戦時貿易契約（対象0件でも合格していた）。
- 回帰追加：セーブ差分保存（サイズ上限・損傷区画復元・元状態不変）、索敵一本化の特性化、
  戦術マップ `drawMap` の記録型ctx描画（従来スモーク未実行）。

## 提案のみ（影響大・要判断）

1. **drawStrategicMap レイヤー分割**（1,147行→本体約120行）：番号付きセクション構造があり
   `env` 受け渡しで切り出せる。前提は記録型ctxによる描画コール列ハッシュのゴールデン化。
   注意点は `occupied`/`deferredLabels` の登録順厳守、副作用（`lastContacts` 等）を本体に残すこと、
   海路リンク漸進生成キャッシュの扱い。乱数消費は地図配下ゼロ。
2. **投影ファクトリ**：戦略・戦術の投影12関数がほぼ同型。`map-helpers.js` に
   `createProjection(cfg)` を置くと純削減30〜45行。戦術側の動的中心（`setTacticalArea`）が唯一の設計点。
   前提は往復・clamp・focus の特性化テスト。
3. **processStrategicTurn / resolveBaseGroundBattle の逐語抽出**：順序厳守が条件。
   ターン冒頭のシード再設定以降は乱数消費順序＝結果のため、順序変更・フィルタ変更は不可。
4. **地理データ表の分離**：`map/strategic-map.js` 内の地理表496行（約25%）を `map/geo-data.js` へ。
   両HTML・loadOrder・ESLint globals の更新が必要（整合性チェックが漏れを検出する）。
5. **テスト分割**：スモーク3,823行・約601件。後半の独立tryブロック群はスイート別ファイル化＋
   プロセス分離が自然（モジュールグローバル状態の漏れ回避のため同プロセス分割は不可）。
   前半のコア（初期状態→240ターン→セーブ往復）は一体維持。
6. **未使用export 63件の整理**：他ファイル未参照だが大半は定義ファイル内で使用中。
   消せるのはexportリストのトークンのみで削減3〜6行。API面の明確化としては価値があるが、
   smoke専用37件はテストの検証手段として意図的なため同時削除が前提。
7. **未接続フィールドの判断**：`unit.supplyDemandMul/artilleryFill/mobilityMul`（計算のみ・読取0）は
   陸戦側への接続漏れか不要計算か要判断。歴史フラグ（`franceFallen` 等）・`intel.misidentifiedNote` 等も同様。
8. **外交モデル一本化**（diplomacy/ペアrelation、declaredWars/ペアwar）：影響大のため設計判断が先。
9. **セーブ第2弾**：`industryStatus`（表示キャッシュ、読込直後の不足アラートが空になる許容が要る）、
   `intelCatalog` 既定分、陸上部隊テンプレート派生値（`templateKey` 表引きへの設計変更が前提）、
   CompressionStream圧縮（非同期化と旧セーブ互換の設計が要る）。
10. **圧縮行の整形**：300字超の行が855行。一括整形は差分ノイズが大きいため、触るついでに局所整形。

## CIへのESLint追加（本人手動作業）

`.github/workflows/smoke-test.yml` の setup-node の後・スモークの前に追加する
（アプリ権限ではワークフローを編集できないため手動）。

```yaml
      - name: Install dev dependencies
        run: npm install --no-audit --no-fund
      - name: Lint
        run: npm run lint
```

注意：`package-lock.json` がないため `npm ci` と `cache: npm` は使えない。
lockをコミットすれば `npm ci`＋キャッシュで高速・再現可能になる（推奨）。
`eslint: ^9.0.0` は浮動指定のため、lockなしだと将来のルール追加で突然落ちうる。

## 検証

- スモークテスト全項目合格（保守性回帰4件追加）、ESLintクリーン、変更ファイル `node --check` 合格。
- セーブ往復：損傷艦の区画復元、無傷艦の区画再生成、拠点257件・名称・燃料の復元を確認。
