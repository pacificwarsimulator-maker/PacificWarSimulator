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

## 提案部分の実装（2026-12-16、ゲームマスター承認）

基準 `e5cfd754` から提案9項目を実施した。乱数消費順序を変える変更はない
（抽出・分割は逐語移動で実行順序を維持）。`saveFormatVersion: 2` 維持。

1. **drawStrategicMap レイヤー分割**: 1,147行→本体43行＋層8関数＋リンクヘルパー。
   時刻固定（海路漸進生成の10ms予算がタイミング依存のため）した記録型ctxで
   7ビューの描画コール列SHA-256ゴールデンを作成し、分割前後で完全一致。
   本土標準ビュー分はスモーク回帰へ組み込み済み。
2. **投影ファクトリ**: `map/map-helpers.js` に `createProjection(cfg)` を追加し
   戦略・戦術の投影を共通化（戦術の動的中心はgetter、丸め・pad・経度正規化はcfg）。
   描画ゴールデン不変。
3. **逐語抽出**: `processStrategicTurn` 本体46行＋フェーズ7関数、
   `resolveBaseGroundBattle` 本体132行＋フェーズ4関数。抽出時に露出した
   フェーズ間変数（breakthroughDelta・attackerReserveCommitted・baseList・
   リンクヘルパーの baseMap）は明示受け渡しへ修正（ESLint no-undef で検出）。
4. **地理データ表分離**: `map/geo-data.js`（445行、`SolomonGeoData`）を新設。
   戦術画面は戦略マップを使わないため index.html へは追加していない（意図的差分）。
5. **テスト分割**: `tools/smoke/` へ harness＋core/catalog/extra に分割し、
   `tools/smoke-test.js` が子プロセス並行実行して集約する（CIは従来コマンドのまま
   全項目実行）。実測 約55秒→約47秒。セクション単体実行も可能。
6. **未使用export・未接続フィールド**: 参照ゼロexport 60件を削除
   （スモークのみ参照の約41件はテストAPIとして残置）。
   `supplyDemandMul/artilleryFill/mobilityMul` は接続すると二重計上・経済変更に
   なるため削除。`historical.europe.*` は barbarossa（唯一の読取あり）以外を削除。
   `intel.misidentifiedNote` は戦術詳細表示へ接続し同盟共有にも含めた。
   `intel.unreportedSilentSighting` は削除。
7. **外交モデル一本化（第1段階）**: `diplomacyPairs` を正本とし、
   `syncDiplomacyMirrors` が旧セーブの declaredWars のみ立つ戦争・
   diplomacy のみ立つ関係値をペアへ取り込む（交戦はOR・関係値は実効値が勝つ
   ため挙動不変）。宣戦・停戦は `setPair` 経由で `warSince` とミラーを同期。
   関係値アクセサ `relationValue/setRelationValue` を導入し貿易・外交画面を移行。
   甲標的の交戦判定は存在しない `SolomonLogistics.isAtWar` 参照を
   `isWarPair` へ修正（ペアのみ立つ戦争でも発進可能になるバグ修正）。
   SU→JP宣戦で関係値-100が付くようになった（従来は付かなかった差分）。
   旧ビルド互換のため diplomacy/declaredWars ミラーは当面維持し、
   書込停止は次リリース以降の最終段階とする。
8. **セーブ第2弾**: `industryStatus`（表示キャッシュ）を保存対象から除外し、
   `intelCatalog` は開戦前既定分を保存せず差分のみ保存、読込時に既定へ重ねる。
   圧縮保存（gzip等）は非同期化と旧形式互換の設計が要るため未実施。
9. **圧縮行の局所整形**: 新規・変更箇所は可読な形で書き、層・フェーズの
   分割代入は使用分のみへ絞った。855行の一括整形は差分ノイズが大きいため
   実施せず、触れた箇所の局所整形に留める方針を維持する。

検証: スモーク全項目合格（回帰5件追加。戦術移行チェック1件は既存の
乱数依存フレークで再実行合格）、ESLintクリーン、描画ゴールデン7ビュー一致、
800ターン進行（例外・負数・NaNなし、セーブ往復257拠点復元）。

## 外交一本化・最終段階（2026-12-17）

提案7の最終段階を実施した。`diplomacyPairs` を単一正本とし、旧ミラー
`state.diplomacy` / `state.declaredWars` への書込を停止、読取を正本経由へ統一。
旧形式は読込・初期化時に一度だけ正本へ取り込んで削除する。セーブ形式は v3 とし
ミラーは保存しない（v2 以前は読込互換あり）。詳細は
`docs/diplomacy-unification-final-2026-12-17.md`。
