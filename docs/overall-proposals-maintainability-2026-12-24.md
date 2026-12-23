# 全体チェック提案「保守性・判断事項」実装記録（2026-12-24）

状態: 実装・検証完了（未push、push承認待ち。push・承認カードは行わない）

対象: `docs/overall-slim-perf-bug-maintainability-2026-12-24.md` の提案のうち
保守性5点＋定数単一化と、判断事項（transferLandSupply／makePeace入口UI、
電探年代98艦級、龍鳳型・客船改装空母群の新造抽象化、セーブ異常値の軽微残留、
confirmDialog二重クリック）。
同記録の全体チェック修正分、スリム化分
（`docs/overall-proposals-slim-2026-12-24.md`）、軽量化分
（`docs/overall-proposals-perf-2026-12-24.md`）はいずれも未pushで、壊さない。
見た目・ゲームバランスに大きく関わるものは実装せず推し案と理由を記録する。

## 段階記録

- 段階0: 記録3件を読了し、本記録を作成。着手前計測と退避
  （作業コピー全体を一時退避）まで完了。
- 段階1: スモークのドメイン分割と拠点数定数の単一化まで完了。
  extra（625KB）を extra-encyclopedia／extra-economy／extra-operations／
  extra-history／extra-river の5ファイル（最大約144KB）、catalog（497KB）を
  catalog-weapons／catalog-map／catalog-systems／catalog-bases／
  catalog-misc の5ファイル（最大約218KB）へ逐語切り出し、集約ファイルが
  従来順序で逐次実行する形にした。セクションは現行4つのまま
  （再読込コストゼロ、状態遷移依存を壊さない）。
  拠点数331の比較・代入直書き38箇所を harness の EXPECTED_BASE_COUNT
  （正本）へ置換した（タイトル文字列内の331は表示文として残す）。
  検証: catalog単体 OK 715件・約43秒、extra単体 OK 760件・約24秒、
  ともにNG 0件。
- 段階2: 定数の単一化（game/constants.js 新設・rngRandom・陣営リスト・
  備蓄上限）まで完了。
- 段階3: UI分割（参謀TODOを ui/strategic-staff-todo.js へ）まで完了。
- 段階4: strategic-economy からセーブ／移行を game/strategic-save.js へ
  抽出（セーブ異常値残留の是正込み）まで完了。
- 段階5: strategic-ai から英米オフマップを game/strategic-offmap.js へ
  抽出まで完了。
- 段階6: confirmDialog 二重クリック対策、保守性回帰チェック追加、
  historical-systems 分割可否の実測、判断事項の整理まで完了。
- 段階7: bump-version、docs/README.md 索引追加、全検証まで完了。
  途中で ui セクションのソース文字列検証1件が切り出し先を指しておらず
  NGになったため、検証先を ui/strategic-staff-todo.js へ直して再実行し
  合格した（検証の緩和ではなく参照先の追随）。

## 着手前計測

- スモーク全セクション合格: OK 1,986件・NG 0件、壁時計約104秒
  （core/catalog/extra/ui 並行、共有CPUのため絶対値は変動大）。
- セクション再読込コスト: harness 単体読込（全モジュール読込＋登録整合
  チェック）は約0.30秒（3回計測 510/300/299ms）。セクション実行時間
  （分単位）に対して再読込は無視できるが、ドメイン分割を別セクション化
  すると、同一プロセス内の状態遷移（年代設定・DOMスタブ・グローバル
  変異）に依存する回帰が静かに変わる危険がある。よってスモーク分割は
  「セクションは現行4つのまま、ドメインファイルへ切り出して順序どおり
  逐次実行する」形にし、再読込コストゼロ・実行順序不変・合格件数不変を
  保証する（並行化の追加利益は共有CPUでは壁時計に出にくい）。
- 起動時JS量: strategic.html 32本・3,994,845B・gzip合計1,134,087B、
  index.html 24本・2,609,535B・gzip合計731,057B
  （軽量化分の追加後。スリム化記録の値とは差がある）。
- 対象ファイル: tools/smoke/extra.js 625,233B（9,331行）、
  tools/smoke/catalog.js 497,109B（6,325行）、
  ui/strategic-modals.js 192,722B（1,711行）、
  game/strategic-economy.js 291,415B（3,872行）、
  game/strategic-ai.js 265,167B（4,125行）、
  game/historical-systems.js 366,424B（4,430行）。
- 切り出し候補の依存実測（クロージャ外部参照）:
  - 参謀TODO（strategic-modals 73〜321行）: cui と他モーダル描画5件のみ。
  - セーブ／移行（strategic-economy 154〜1503行）: rngRandom・getLogi・
    syncBaseFuelTotal・innateCementOf・recalculateBaseIndustrialCapacity・
    ensureUsedShipNames のみ（後4者は経済モジュール公開API）。
  - 英米オフマップ（strategic-ai 116〜984行）: getLogi・getWorld のみ。
    外部から参照される名前は21件（委譲ラッパーで維持）。
  - historical-systems: トップレベル名841件が密に相互参照し、
    activeState 参照は12箇所。安全な連続範囲の切り出しは困難（後述）。


## 実装内容

### 1. スモークのドメイン分割

段階1のとおり。extra/catalog は集約ファイル（各約650B）がドメイン
ファイル10本を従来順序で逐次実行する。セクション再読込コストは
実測約0.30秒/セクションで無視できるが、別セクション化は同一プロセス
内の状態遷移依存を壊す危険があるため、セクションは現行4つのまま
ファイル分割に留めた（実行順序・合格件数不変、再読込コストゼロ）。

### 2. UI分割（参謀TODO）

ui/strategic-modals.js（1,711行）から参謀TODO
（buildStaffTodoItems／renderStaffTodo、249行）を
ui/strategic-staff-todo.js（SolomonStrategicStaffTodo）へ切り出した。
他モーダル描画は SolomonStrategicUI 公開API経由、treeNotice 初期化は
既存の resetTreeNotice 経由にし、modals 側は委譲ラッパーで公開APIを
維持する。技術ツリー（状態変数 activeTreeTab 等を共有）、兵站・
ダイアログは今回切り出していない（後述）。

### 3. strategic-economy からセーブ／移行の抽出

移行・export・import の1,352行を game/strategic-save.js
（SolomonStrategicSave、約110KB）へ切り出した。経済側の補助4関数は
SolomonStrategicEconomy 公開API経由で遅延参照し、経済モジュール側は
委譲ラッパーで SolomonLogistics／SolomonStrategicEconomy の公開APIを
維持する。strategic-economy.js は3,872行→2,524行になった。

### 4. strategic-ai から英米オフマップの抽出

英国本土枠＋米国緊急造船の870行を game/strategic-offmap.js
（SolomonStrategicOffmap、約57KB）へ切り出した。外部参照21件は
AI側の委譲ラッパーで維持し、UK_OFFMAP は同一参照を共有する。
strategic-ai.js は4,125行→3,277行になった。

### 5. historical-systems 分割

実施していない（理由は「危険で残すもの」）。

### 定数の単一化

- game/constants.js（SolomonConstants）を新設し、陣営リスト13要素
  （ALL_FACTIONS）と備蓄上限フォールバック（STOCK_CAP_FALLBACK=99999）
  の正本にした。logistics／historical-systems／tactical-ai／tech-tree の
  直書き5箇所と、economy の FACTION_SET 2箇所（正本＋NEUTRAL構成）を
  参照へ置換した。
- 備蓄上限99999: logistics capOf の正本値を定数参照にし、economy の
  cap 計算再実装3箇所を capOf 呼出しへ、transport／ground の
  フォールバック直書きを定数参照へ置換した。鉄道容量の無制限99999と
  ID生成の99999は別概念のため残した。
- rngRandom 同一定義12ファイル（提案では9ファイルとされていたが実測
  12ファイル）を、game/rng.js の SolomonRng.randomOrFallback 参照へ
  置換した。rng.js は両ページ・harness とも必須読込のため
  Math.random フォールバックは置かず、未読込時は例外で気づける形にした。
- 拠点数331は段階1のとおり harness の EXPECTED_BASE_COUNT へ単一化。
- clamp は意味が違う3定義のため統一していない（提案どおり）。

新規JS4本（constants／strategic-save／strategic-offmap／
strategic-staff-todo）は両HTML（constants は両ページ、他3本は戦略画面
のみ。遅延束には入れず起動時読込）、スモーク harness 読込、
strategic.html ブートガード、eslint globals へ登録し、登録整合
チェック（harness）を通した。

## 判断事項

- transferLandSupply（手動陸路輸送）: 入口UIは作らず、関数も削除しない。
  推し案は「現状維持（内部APIとして残し、UIは作らない）」。理由:
  定期陸路輸送・自動配分が既にあり、手動輸送UIは操作面を増やす割に
  既存経路と役割が重なる。ただし将来「前線へ今すぐ送る」操作が
  欲しくなったときの実装基盤（路線容量・地形効率・保管庫上限の
  判定込み）として価値があるため、削除もしない。
- makePeace（停戦）: 入口UIは作らず、関数も削除しない。推し案は
  「現状維持」。理由: 停戦は外交・勝利条件・貿易再開に連鎖する
  ゲームバランス事項で、相手AIの受諾条件なしにプレイヤーが一方的に
  停戦できるUIは戦争の重みを壊す。入れるなら受諾条件・条件提示と
  セットで設計すべきで、保守性の範囲を超える。
- 電探年代の艦影／性能不一致98艦級: 実装せず推し案を記録する。
  実測（428艦級中98艦級で radarFromYear が不一致）の内訳は、
  (a) 補助艦・哨戒艇で性能値なし艦級は艦影に出さないが性能側は
  年代で有効になる組が大半、(b) 普及先行組（性能値を持つ新鋭艦級は
  艦影が1年早い）23艦級、(c) 軽空母の分類差6艦級（艦影は空母扱い
  1940年、性能は護衛空母扱い1942年）、(d) 艦級例外の差5艦級
  （翔鶴・扶桑1944・大和1944/1945等）。
  推し案: 性能側（data/ships.js radarFromYear）を正本とし、艦影側は
  正本を参照する形へ寄せる。ただし (b) 先行組と (a) 補助艦ゲートは
  艦影側に意図的な史実コメントがあるため、寄せる前に「先行組を性能
  側にも明示テーブル化するか、艦影側の先行をやめるか」の判断が要る。
  見た目と性能の両方に触れるため、今回はどちらにも倒さない。
- 龍鳳型・客船改装空母群の新造抽象化: 実装せず推し案を記録する。
  現状は龍鳳（大鯨からの改装先として上限別名合算あり）・飛鷹型・
  海鷹型・雲鷹型・沖鷹型などが生涯上限1〜2隻の新造として抽象化
  されている。推し案: 現状維持（新造抽象化のまま、生涯上限で史実
  隻数を天井にする）。理由: 改装専用化するには客船・潜水母艦の
  母体艦を初期配備・建造可能にする必要があり、千歳型でやった形を
  全艦級へ広げると初期戦力と建造キューのバランスが変わる。
  やるなら母体艦の配備設計とセットで段階実施すべき事項。
- セーブ異常値の軽微残留: 実装した。実測で残っていた英原資在庫
  （ukOffmap.stock の負数・上限超過）と拠点装備在庫
  （equipmentStock の負数）を、読込時正規化で寄せるようにした
  （ensureUkOffmap 実行前でも表示へ負数が漏れない）。
  動員人的資源・船腹・研究ポイント等は既存正規化で寄せられている
  ことを実測確認した。
- confirmDialog二重クリック: 実装した。同一文面の確認が保留中の
  二重呼び出しは2件目をキューせず同じ Promise を返す
  （ui/common.js）。文面が違う確認は従来どおり直列表示する。

## 危険で残すもの（理由）

- historical-systems 分割: トップレベル名841件、内部参照約12,850箇所、
  ensureHistoricalSystems 参照58箇所、activeState 参照12箇所。
  500行窓を全走査しても、境界を跨ぐ名前は最少で101件
  （今回切り出した参謀TODO 6件・セーブ6件・オフマップ2件と桁違い）。
  委譲ラッパー方式では101件のラッパーが要り、保守性が逆に悪化する。
  分割するなら「外交ペア」「船腹」「動員」などドメイン境界で
  公開APIを先に固める設計作業が前提で、今回は残す。
- UI分割の残り（技術ツリー／兵站／ダイアログ）: 技術ツリーは
  activeTreeTab 等の状態変数を modals 内で共有し、切り出すと状態の
  置き場所の設計が要る。兵站（60行）・ダイアログ（42行）は小さく、
  ファイルを増やす利益が薄い。参謀TODO切り出しで modals は
  1,711行→1,465行になっており、次は技術ツリーの状態設計とセットで
  やるのが安全。
- スモークの別セクション化: 再読込コスト自体は約0.30秒で小さいが、
  同一プロセス内の状態遷移依存（年代・DOM・グローバル変異）を
  分断すると回帰の意味が静かに変わる。ファイル分割で保守性の目的は
  達しているため残す。
- 電探98艦級・龍鳳/客船改装・停戦/手動輸送UI: 判断事項のとおり、
  見た目・バランスに触れるため推し案記録に留めた。

## 検証

- スモーク全セクション合格: OK 2,007件・NG 0件、壁時計約101秒
  （着手前1,986件から+21件 = 新規モジュール4本の global チェック
  4セクション分16件＋保守性回帰5件。240ターン無操作進行を含む）。
- ESLintクリーン（npm run lint、data/game/map/ui/tools 全件）。
- bump-version実施（両HTMLの ?v= 統一をスモークで確認）。
- 起動時JS量再計測: strategic.html 36本・4,002,655B・gzip合計
  1,139,256B（着手前32本・3,994,845B・gzip 1,134,087B。
  +4本・+7,810Bは新規モジュールのラッパー・ヘッダ分で、実体は
  移動のみ）、index.html 25本・2,610,960B・gzip合計732,008B
  （着手前24本・2,609,535B・gzip 731,057B。+1本は constants）。
- 公開配信・CI緑化・実機目視は未pushのため未確認。

## 変更ファイル

新規: game/constants.js、game/strategic-save.js、
game/strategic-offmap.js、ui/strategic-staff-todo.js、
tools/smoke/extra-encyclopedia.js、tools/smoke/extra-economy.js、
tools/smoke/extra-operations.js、tools/smoke/extra-history.js、
tools/smoke/extra-river.js、tools/smoke/catalog-weapons.js、
tools/smoke/catalog-map.js、tools/smoke/catalog-systems.js、
tools/smoke/catalog-bases.js、tools/smoke/catalog-misc.js、本記録。
変更: strategic.html、index.html、eslint.config.js、docs/README.md、
game/rng.js、game/logistics.js、game/historical-systems.js、
game/recon-combat.js、game/tactical-ai.js、game/air-standing-orders.js、
game/strategic-economy.js、game/strategic-stockpile.js、
game/strategic-transport.js、game/strategic-ai.js、data/ships.js、
data/aircraft.js、data/ground.js、data/tech-tree.js、ui/common.js、
ui/strategic-modals.js、tools/smoke/harness.js、tools/smoke/core.js、
tools/smoke/ui.js、tools/smoke/extra.js、tools/smoke/catalog.js。
全体チェック修正分・スリム化分・軽量化分（未push）と同じ作業コピー上に
積んであり、pushは未実施。
