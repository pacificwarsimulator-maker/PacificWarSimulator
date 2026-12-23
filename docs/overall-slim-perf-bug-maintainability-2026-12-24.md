# ゲーム全体スリム化・動作軽量化・バグ・保守性チェック（2026-12-24）

状態: push済み（コミット `63164f5`、2026-12-24）

対象: GitHub main `1ee371b` 相当の作業コピー。本人が就寝中のため承認不要の
調査・実装・テストまで進め、pushは承認待ちとして残した。

## 1. スリム化チェック

実測: strategic.html はJS37本・4,980,633B（gzip合計約1.49MB）、
index.html は27本・3,345,407B（gzip約1.02MB）。defer/asyncはゼロで
順序依存が強い。公開API1,033件を横断参照計数し、動的キーアクセスは
無かった。ESLintの未使用変数・到達不能はゼロ。

修正済み:
- index.html 冒頭に早期リダイレクト判定を追加。戦術ハンドオフも
  ソロモンショート開始フラグも無い訪問は、戦術用JS約3.35MBを読む前に
  strategic.html へ送る。判定は tactical-app.js 冒頭と同一で、スモークで
  両キー判定とscriptより前にあることを固定した。
- 参照ゼロの死にコードを削除: `SolomonWeather.setMonth/setContext/getSeed`、
  `requisitionedTransportDef`（約1KB）。
  `transferLandSupply`（手動陸路輸送の入口判断が残る）と `makePeace`
  （停戦UIの有無が判断事項）は削除せず提案として残した。

提案として残したもの（危険理由つき）:
- 図鑑・wiki束（weapon-episodes約495KB＋wiki約127KB＋encyclopedia約37KB
  ＝約659KB、gzip約228KB）の遅延読込。最大の本命だが、必須ガード・
  collectEntriesキャッシュ・`?v=` 取得・smoke HTML一致チェックの手当てと
  初回オープン時のローディング/失敗文面が要るため、起床後に段階実施。
- 艦影・識別図譜束（約251KB）の strategic 側遅延読込。図鑑詳細も
  buildShipArt を使うため入口を全てローダ経由にする必要がある。
- 海岸線データ（約440KB）の×10,000整数化＋デルタ符号化。精度不変を
  全68,090値で検証済み（raw約−96KB、gzip約−73KB）。生成ツール
  `tools/build-coastline.js` の形式変更と `--check` 追随が要る。
- 海岸線・strategic-ai の遅延読込は不可（初回描画・経済の無言スキップで
  静かに壊れる）。minify/バンドラは「ビルド不要・静的配信」方針と
  ソース文字列を読むスモークの改修コストに見合わない。
- 未使用データ項目 `attackKind`（約1.7KB）は位置引数191箇所の機械的
  書き換えを伴うため単独では見送り。

## 2. 動作軽量化チェック

計測（Node、共有CPUのため絶対値は変動大。相対比率を重視）:
- 平時240ターン平均約89ms/ターン（process82ms＋AI7ms）。
  戦時想定（1942年・艦隊92）約811ms/ターンで平時の約9倍。
- `isLand` は緯度帯＋型付き配列化済みで1.4µs/回、問題なし。
- `seaSupplyArrival` は平時プロファイルの約41%（約37ms/ターン）。
  交戦相手ゼロでも全拠点・全艦船・全辺を署名ハッシュしていた。
  戦時は辺天候標本で `getWeatherAt` が43,426回/ターン（約153ms）。
- 描画はNodeモックで広域25ms/フレーム（実Canvasラスタライズ無しの下限値）。

修正済み:
- `seaSupplyArrival` に平時早期終了を追加。交戦判定を署名計算より前に
  移し、交戦なしは全拠点満額を即返す（平時約−35ms/ターン見込み、
  約−40%）。開戦ターンは通常経路へ入るため満額が残らない。
- AI輸送の宛先評価で `arrivalOf(b)` を港ごとに2回呼んでいたのを1回に。

提案として残したもの:
- `getWeatherAt` の日付単位キャッシュ（気候係数・中心・活動中ストーム）。
  戦時約−60〜90ms/ターン見込み。結果不変だがキャッシュ鍵の設計検証が要る。
- 辺天候係数の共有キャッシュ（辺端点＋評価日＋seed）。戦時ミス
  14〜17ms→5〜8ms見込み。
- 署名計算の無割当化、索敵 `guardOf` の72時間キャッシュ、
  読込時の `createStrategicBases` 二重実行（約23ms）削減。
- ターン内スナップショット化・辺天候標本3点→1点・索敵刻み変更は
  挙動が変わるため要判断。

## 3. バグチェック

同種欠陥の全体検索（掲載年継承・電探年代・改装専用新造漏れ・上限台帳・
情報公開・終了後操作・連打迂回・評価日ずれ）、基本操作配線、セーブ異常値
17ケースのファズ、除算375件の分母ガード走査を実施。

修正済み（確定欠陥）:
- 千歳型軽空母 `chitose_cvl` が到達不能だった（初期建造キューの千歳・
  千代田と上限合算で枠ゼロ、変換プリセットなし）。千歳型水上機母艦からの
  軽空母化大改装（1943年〜・330日・上限2隻）を追加し改装専用化。
- 改装形態3艦級（最上型航空巡・摩耶型防空重巡・五十鈴型防空軽巡）が
  新造でき元艦と重複し得た。変換プリセット（最上1943年〜210日、
  摩耶1944年〜150日、五十鈴1944年〜120日、いずれも上限1隻）を追加し
  `REFIT_ONLY_SHIPS` へ登録。旧セーブ建造中ジョブは完成まで許可。
- 戦術画面の敵推定隻数が、estimatedCount欠落時に真値を「推定規模」と
  して表示していた。概算帯（約半分〜2倍）表示へ統一。

問題なし確認済み: 掲載年継承、改装専用の新造判定、上限台帳の正規化、
情報公開範囲（敵拠点・艦隊・識別図譜・外交・制海レイヤー）、終了後操作、
配線、NaN/ゼロ除算、セーブ互換（異常値17ケースで例外・増殖なし）。

提案・要判断として残したもの:
- 電探年代の艦影／性能不一致98艦級（艦影が1年早い先行組、軽空母の
  分類差6件）。意図的か設計判断の確認が要る。
- 龍鳳型・客船改装空母群の「新造抽象化」の扱い。
- セーブ異常値の軽微な残留（拠点manpower負数、船腹・研究ポイント負数等。
  実害は確認されず）。
- confirmDialog の二重クリックで確認が2件キューされ得る点。
- 停戦UI（makePeace）の有無、手動陸路輸送UI（transferLandSupply）の有無。

## 4. 保守性チェック

修正済み:
- 登録整合チェックをスモーク（harness）へ追加。定義済みSolomon*が
  eslint globals・strategic.htmlブートガード・harness global一覧にあること、
  両HTMLの `?v=` 統一を機械検証する。新規モジュール追加時の登録漏れが
  必ずNGになる。
- ブートガードに未チェックだった核モジュール10件を追加。
  eslint globalsに `SolomonSeaRouteNm`・`SolomonCoastlineHoles` を追加。
- docs/README.md 索引へ未掲載17件を追加し、最新全体チェックへの案内と
  「本文の未pushは当時の記録、状態行だけpush時に更新」の規約を明記。

要確認:
- 作業コピーの `.github/workflows/smoke-test.yml` にlintステップがなく、
  eslint.config.js冒頭コメントも「CI組み込みは手動追加が必要」のまま。
  2026-12-19に本人がCIへESLint追加し緑確認済みのため、作業コピー側が
  古いかGitHub側と乖離している可能性がある。GitHub mainで実物確認を
  推奨（再度追加を促す前に）。ワークフローはアプリ権限で書けないため
  こちらでは変更していない。

提案として残したもの（段階順）:
1. スモークのドメイン分割（extra約625KB・catalog約492KB。先にやると
   以後の分割検証が速い。ただしセクション再読込コストの実測が前提）。
2. UI分割（strategic-modals→参謀TODO／技術ツリー／兵站／ダイアログ）。
3. strategic-economy からセーブ／移行の抽出。
4. strategic-ai から英米オフマップの抽出。
5. historical-systems 分割（最後・最難。共有クロージャ activeState）。
- 定数の単一化候補: 拠点数331のスモーク内34箇所直書き、備蓄上限99999の
  再実装、陣営リスト13要素の13箇所直書き（正本 ALL_FACTIONS あり）、
  rngRandom同一定義9ファイル。clampは意味が違う3定義のため安易に統一しない。
- データ系巨大ファイル（episodes・coastline・strategic-world・aircraft）は
  サイズだけを理由に分割しない。ESM化・バンドラ・TypeScript化は見送り。

## 検証

- スモーク全セクション合格（core/catalog/extra/ui、全て合格。登録整合4件と
  改装経路1件の回帰を追加。240ターン無操作進行を含む）。
- ESLintクリーン（npm install後 `npm run lint`）。
- bump-version実施（両HTML一致）。
- 公開配信・CI緑化・実機目視は未pushのため未確認。

## 変更ファイル

index.html、strategic.html、game/historical-systems.js、game/strategic-ai.js、
game/weather.js、data/ships.js、data/ships-jp.js、data/strategic-world.js、
ui/tactical-app.js、eslint.config.js、tools/smoke/harness.js、
tools/smoke/catalog.js、docs/README.md、本記録。
package-lock.json はpush対象外。

## push手順（2026-12-24）
- push前にGitHub main先頭が `1ee371b` のままであることを確認済み（競合なし）。
- 対象は全体チェック修正分と提案実装分（スリム化・軽量化・保守性）の変更ファイル一式。`package-lock.json` とWebP原本は対象外。
- push直前に `npm install` 後 `npm run lint`（CI手順と同じ `eslint data game map ui tools`）とスモーク全セクションを再実行してから送る。
- push後はmain先頭の読み戻し、公開ページへの新バージョン配信、CI緑化を確認する。確認できないものは未確認と報告する。
