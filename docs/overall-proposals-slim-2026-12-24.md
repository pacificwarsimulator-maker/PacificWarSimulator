# 全体チェック提案「スリム化」実装記録（2026-12-24）

状態: push済み（コミット `63164f5`、2026-12-24）

対象: `docs/overall-slim-perf-bug-maintainability-2026-12-24.md` の提案のうち
スリム化3点のみ。同記録の全体チェック修正分（未push）は壊さない。
push・承認カードは行わない。

## 範囲

1. 図鑑・wiki束（weapon-episodes約495KB＋wiki約127KB＋encyclopedia約37KB）の遅延読込
2. 艦影・識別図譜束（ship-parametric-art約152KB＋tactical-modals約99KB＝約251KB）の
   strategic側遅延読込（入口をローダ経由にし、失敗時文面・ローディングを用意）
3. 海岸線データの×10,000整数化＋デルタ符号化
   （生成ツール `tools/build-coastline.js` と `--check` 追随、精度不変を検証）

## 着手前計測（2026-12-24、全体チェック修正分を含む作業コピー）

計測方法: 各HTMLの `<script src>` を列挙し、ファイルのバイト数と
ファイルごとのgzip（zlib既定）の合計を取る。

- strategic.html: 37本・4,983,859B・gzip合計1,507,435B
- index.html: 27本・3,348,494B・gzip合計1,032,864B
- 内訳: wiki 126,882B（gzip 46,370B）、weapon-episodes 495,410B（gzip 169,282B）、
  weapon-encyclopedia 36,548B（gzip 12,795B）、ship-parametric-art 152,126B
  （gzip 37,876B）、tactical-modals 98,588B（gzip 29,595B）、
  coastline-data 439,523B（gzip 156,468B）

## 設計判断

- ローダは新規モジュールにせず、両ページで起動時に読まれる `ui/common.js`
  （SolomonCommonUI）へ置く。新規モジュール追加時の登録（eslint globals・
  ブートガード・harness）漏れ面を増やさないため。
- 遅延束の入口は全てローダ経由にする:
  - wiki: 戦略画面のタブ／ヘッダ、戦術画面のヘッダ、参謀TODOの「wiki」導線
  - 兵器図鑑: 戦略・戦術両画面のボタン。図鑑詳細が艦影（buildShipArt）を使うため、
    図鑑束に加えて艦影束も読み込んでから開く（戦術画面では艦影束は読込済みで素通り）
  - 識別図譜: 戦略画面のボタン（戦術画面は艦影束を読込済みのまま直接開く）
- ローダは束を順序どおり逐次読み込む（episodes→encyclopedia の
  collectEntriesキャッシュがエピソード無しで固まらないため、
  ship-parametric-art→tactical-modals の順で assessShipDamage の捕捉も正しくする）。
  読込済みグローバルは素通りし、失敗時はキャッシュを捨てて再試行できる。
  `?v=` は既存scriptタグから引き継ぎ、bump-version のキャッシュ破棄に追随する。
- 初回オープンはモーダルを先に開いてローディング文面を出し、失敗時は
  失敗文面＋再試行ボタンを出す。読込中にモーダルを閉じた場合は完了後に
  勝手に開き直さない。
- strategic.html のブートガードは遅延束を「未読込で正常」として分けて表示し、
  必須束の読込失敗と混同しない。strategic-app の必須ガードからも
  SolomonWiki／SolomonTacticalUI を外す。
- スモーク harness は遅延束も読み込んで機能検証を続けるが、
  「harnessだけが読むモジュールがない」チェックは遅延束を明示リストで除外し、
  代わりに「遅延束がHTML scriptタグに無い」「ローダが遅延束のパスを全て持つ」
  「戦略画面が艦影束を読まず戦術画面は読む」を機械検証する。
- 海岸線は消費側API（SolomonCoastline／SolomonCoastlineHoles の
  [lat,lon,...] 平坦配列）を不変にし、生成ファイル内の符号化だけを変える。
  先頭点は絶対値×10,000、以降はデルタ×10,000の整数列とし、読込時に復号する。
  座標は小数4桁までしか無いため整数化は正確で、復号値（整数/10,000）は
  従来の小数表記を解析した値とビット単位で一致するはず（全値で検証する）。

## 段階記録

- 段階0: 着手前計測と海岸線原本の退避（精度検証用）まで完了。
- 段階1: 図鑑・wiki束＋艦影束の遅延読込を実装。
  ローダは `ui/common.js`（LAZY_BUNDLES／loadLazyBundle／openWikiLazy／
  openEncyclopediaLazy／openCatalogLazy）。入口は戦略画面のwikiタブ・ヘッダ、
  図鑑タブ・ヘッダ、識別図譜ボタン、参謀TODOのwiki導線、戦術画面のwiki・図鑑
  ボタンの全てをローダ経由へ変更。両HTMLから図鑑・wiki束のscriptタグを外し、
  strategic.html からは艦影束（ship-parametric-art＋tactical-modals）も外した
  （index.html は艦艇詳細で即要るため艦影束を読込済みのまま）。
  ブートガードは遅延束を「[遅延] 未読込（初回オープン時に読込）」と分けて表示し、
  遅延束の読込失敗でブートエラー画面を出さないよう error 捕捉からも除外した
  （失敗はローダの失敗文面＋再試行ボタンで知らせる）。
  harnessに遅延束の機械検証（HTMLに無い／ローダが全パスを持つ／入口が迂回しない）を
  追加し、uiスモークにローディング→失敗→再試行→開くの実経路検証を追加した。
- 段階2: 海岸線の整数化＋デルタ符号化を実装。`tools/build-coastline.js` の
  toJs を符号化形式へ変更（小数4桁超の座標では生成を止めるガード付き）し、
  再生成と `--check` 照合OK（1,424リング・34,045頂点・穴1件280頂点）。
  ファイルは439,523B→348,078B（−91,445B）、gzip 156,468B→85,793B（−70,675B）。
  精度検証: 旧形式ファイルと新形式の復号値を全68,650値（穴含む）で比較し、
  Object.is 不一致0件・最大差0。消費側APIは不変のため消費コードは無変更。
- 段階3: 検証と索引追加まで完了。
  - bump-version実施（両HTMLの ?v= 統一をスモークで確認）。
  - ESLintクリーン（`npm run lint`）。
  - スモーク全セクション合格（core/catalog/extra/ui、全て合格）。
    途中で core の旧検証2件（「indexの読込がstrategicの部分集合」
    「読込リスト順序一致」）が遅延束と矛盾してNGになったため、
    遅延束を明示した形へ更新して再実行し合格した（検証の緩和ではなく
    読込形態の固定し直し）。
  - docs/README.md 索引へ本記録を追加。
  - 公開配信・CI緑化・実機目視は未pushのため未確認。

## 実装後計測

- strategic.html: 32本・3,988,510B・gzip合計1,142,865B
  （着手前37本・4,983,859B・gzip合計1,507,435B。
  −5本・−995,349B＝約−20.0%、gzip −364,570B＝約−24.2%）
- index.html: 24本・2,603,824B・gzip合計735,668B
  （着手前27本・3,348,494B・gzip合計1,032,864B。
  −3本・−744,670B＝約−22.2%、gzip −297,196B＝約−28.8%）
- 内訳: 図鑑・wiki束658,840Bと艦影束250,714B（戦略画面のみ）が起動時から外れ、
  海岸線が−91,445B（gzip −70,675B）。ローダ追加で ui/common.js が
  29,895B→35,548B（+5,653B）になった分を差し引いた値が上記。
- 遅延束は初回オープン時に読み込むため、図鑑・wiki・識別図譜を開く利用では
  総転送量はほぼ不変（海岸線分だけ減る）。開かない利用と初回表示が軽くなる。

## 危険で残すもの（理由）

- 戦術画面（index.html）の艦影束は遅延しない。艦艇詳細・識別図譜が戦闘中に
  即時に要り、tactical-modals が読込時に艦影エンジンを捕捉する
  （assessShipDamage）ため。今回の範囲も strategic側のみ。
- 兵器図鑑の初回オープンは艦影束の読込失敗でも開かない（失敗文面＋再試行）。
  本文だけなら出せるが、艦影なし・旧シルエット混在で識別図譜と姿が
  食い違う表示を避けるため、束が揃ってから開く形にした。
- 遅延束は初回オープン時に通信が要る。ページ表示後にオフラインになると
  未読込の図鑑・wiki・識別図譜は開けない（失敗文面で知らせ、再試行可能）。
  起動時読込に戻すと今回の削減が消えるため、この割り切りを残す。
- ローダの30秒タイムアウト後に遅れて届いたスクリプトと再試行が重なると、
  同じ束が二重実行され得る（再代入と図鑑・識別図譜の表示状態リセットのみで
  ゲーム状態には触れない）。実害が小さいため残す。
- weapon-art-manifest（約5KB）は起動時読込のまま。図鑑・艦艇詳細の
  イラスト判定に使い、遅延しても削減が小さいため。

## 変更ファイル

strategic.html、index.html、ui/common.js、ui/strategic-app.js、
ui/tactical-app.js、ui/strategic-modals.js、map/coastline-data.js（再生成）、
tools/build-coastline.js、tools/smoke/harness.js、tools/smoke/core.js、
tools/smoke/ui.js、docs/README.md、本記録。
全体チェック修正分（未push）と同じ作業コピー上に積んであり、pushは未実施。
