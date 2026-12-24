# 給糧艦間宮イラスト登録 バグチェック（2026-12-24）

## 目的・範囲

- 間宮イラスト登録（未push、スモーク2,055件合格）のバグチェック。
  pushは後回しとし、承認カードは出さない。未pushとして報告する。
- 確認項目:
  1. 改装前・改装後の通常絵／火災絵の切り替え
     （`aa_1944` 施工済みで改装後、`aa_defense` のみでは改装前、
     図鑑は改装前通常絵のみ、フォールバック順、識別図譜はSVG維持）。
  2. 派生艦級（迅鯨型・大鯨型・樫野型）へ切替条件が継承されないこと、
     伊良湖へ漏れないこと。
  3. manifest生成の冪等性、登録総数74枚、潜水艦の潜行絵表示が
     壊れていないこと。
  4. 同種欠陥の全体検索、UI経路、セーブ互換。
- 欠陥があれば修正し、スモーク全合格・ESLintクリーン・
  bump-versionで検証する。

## 手順

1. 表示切り替えコード・manifest生成ツール・艦級定義・スモーク回帰を
   読み、条件分岐とフォールバック順を机上で追う。
2. 実経路に近い形で切り替え・派生漏れ・潜行絵を実測する
   （一時スクリプトは /tmp に置く）。
3. manifest再生成の冪等性を確認する。
4. 同種欠陥を全体検索する（`artRefitMod` の参照箇所、
   variant の扱い、図鑑・識別図譜・艦艇詳細の各経路）。
5. セーブ互換（改装状態の保存・読込で切り替えが保たれるか）を確認する。
6. 修正があればスモーク回帰を追加し、全件＋ESLint＋bump-version。

## 結果・検証

### 問題なしを確認したもの（実測）

- 切り替え: 改装なし・`aa_defense` のみは改装前通常絵、
  `aa_1944` 施工済み（単独でも、`mods`／`refits`／`fieldMods`
  どの保持形でも）は改装後通常絵。火災・大破では各火災絵、
  被弾のみでは状態の絵のまま。図鑑詳細は改装前通常絵のみ
  （汎用ループでも全登録件で確認）、識別図譜は現行SVGのみ。
- フォールバック順: 改装後火災絵→改装前火災絵→改装後通常絵→
  改装前通常絵→現行SVG（`onerror` 連鎖を実測）。
- 派生漏れなし: 迅鯨型・大鯨型・樫野型・伊良湖は `aa_1944`
  施工済みでもイラスト表示にならず（未登録のため現行SVG）、
  `artRefitMod` を持つ艦級は全428艦級中 `mamiya_af` のみ。
  派生は日本・連合軍とも `deriveShipVariant` が明示上書きなしでは
  落とす形で、他の派生経路はない。
- manifest: 登録総数74枚（艦艇29・火災絵26・潜行絵3・改装後絵1・
  改装後火災絵1・航空機6・陸上装備8）。生成ツールを2回再実行し、
  manifest・間宮SVG4件とも内容不変（冪等）を確認。
- 潜行絵: 伊121型・海大6型・L型とも潜望鏡深度／深々度で潜行絵、
  火災・大破でも潜行絵のまま、浮上時は通常絵（火災絵未登録のため）。
- セーブ互換: イラスト切り替えは施工済み改装（`mods` 等）から
  導出するだけで保存形式は不変（空配列は省略・読込で補完）。
  改装工事中は `mods` へ入らないため改装前絵のままで、
  完了時に `refits` へ入って切り替わる。旧セーブでもそのまま効く。
- UI経路: 艦艇詳細は戦術画面の `openShipDetailModal` 経由で
  施工済み改装・深度・入港状態が渡る。図鑑・識別図譜は
  遅延読込束経由でも通常絵／SVGのみ。

### 修正した潜在欠陥2件

1. **潜航中の優先順位**: 火災時の候補順が、改装後艦では
   改装後火災絵→…、非改装の潜水艦では火災絵→潜行絵の順で、
   「潜航中は潜行絵のまま」という方針と食い違っていた。
   現行登録では潜水艦に火災絵・改装後絵がないため表面化して
   いなかったが、将来の潜水艦改装後絵で壊れる形だった。
   潜航中は潜行絵を最優先とし、火災絵・改装後火災絵・改装後絵は
   読み込み失敗時の落とし先に残す形へ是正した
   （`ui/tactical-modals.js`）。非火災・潜航中・改装後の
   落とし先に改装後絵も追加した。
2. **切替条件の検証不足**: 生成ツールは `artRefitMod` の有無しか
   見ておらず、実在しない改装キーや、その艦級で施工できない
   改装（変換型プリセットは完了時に `mods` へ残らない）を
   条件にすると、登録できても改装後絵へ永遠に切り替わらなかった。
   `artRefitMod` が実在する改装で、その艦級の `refitOptions` に
   含まれることを生成ツールで検証する形へ是正した
   （`tools/build-weapon-art-manifest.js`）。

### 検証

- スモーク回帰1件追加（潜航＋火災＋改装後の候補順を伊121への
  一時偽装で実測、`artRefitMod` 全艦級の不変条件）。
  生成ツール異常系にも `artRefitMod` 実在しない改装・改装候補外の
  2ケースを追加した。
- スモーク全2,056件合格（core/catalog/extra/ui全セクション
  「全て合格」、NG 0件）、ESLintクリーン（`npm install` 後
  `npm run lint`、CI手順と同じ `eslint data game map ui tools`）、
  bump-version実施（`v=20261224-my120lp5`、両HTML一致）。
- 変更ファイル: `ui/tactical-modals.js`、
  `tools/build-weapon-art-manifest.js`、
  `tools/smoke/extra-encyclopedia.js`、`index.html`、
  `strategic.html`、本記録、`docs/README.md`
  （間宮イラスト登録分と合わせて未push。`package-lock.json` と
  WebP原本はpush対象外）。
- **未push**。承認カードは出していない。

## 残課題

- 公開ページへの新バージョン配信・CI緑化の確認、
  公開ビルド・実ブラウザでの目視確認（未pushのため未確認）。
- `aa_defense` のみ施工時の機銃台座の見え方の差（登録時の残課題）。
- 内包WebPだけの破損は表示側で検知できない既存制約
  （生成ツールの検証で担保する形のまま）。

## push手順（2026-12-24、push前に記録）

- ユーザーがpushを依頼したため、間宮イラスト登録と監査修正分を
  pushする。承認カードが出たらユーザーが承認する。
- push前にGitHub main先頭が `eb3d58c` のままであることを
  読み戻して確認し、競合なし。
- push対象17ファイル: `assets/weapon-art/ship/mamiya_af.svg`、
  `mamiya_af_fire.svg`、`mamiya_af_refit.svg`、
  `mamiya_af_refit_fire.svg`、`ui/weapon-art-manifest.js`、
  `ui/tactical-modals.js`、`tools/build-weapon-art-manifest.js`、
  `data/ships-jp.js`、`data/ships-allies.js`、
  `tools/smoke/extra-encyclopedia.js`、`index.html`、
  `strategic.html`、`docs/mamiya-art-2026-12-24.md`、本記録、
  `docs/README.md`、`docs/radar-era-consistency-2026-12-24.md`、
  `docs/radar-era-consistency-audit-2026-12-24.md`
  （前回残っていた状態表記更新）。
  `package-lock.json` とWebP原本は対象外。
- push直前に `npm install` 後 `npm run lint`（CI手順と同じ
  `eslint data game map ui tools`）とスモーク全件を再実行する。
- push後はmain先頭の読み戻し、公開ページへの新バージョン
  `v=20261224-my120lp5` 配信とCI緑化を確認する。
  確認できなければ未確認と報告する。

## push結果（2026-12-24）

- コミット `a12bcd327b5bfd44a04f43e39325a2db5dda4c4f`（main、
  承認カード承認済み）。push後、main先頭が `a12bcd3` に
  なっていることを読み戻して確認した。
- push直前に `npm install` 後 `npm run lint` でESLintクリーン、
  スモーク全セクション「全て合格」を再確認した。
- 公開ページは応答しスタート画面が表示されるが、バージョン文字列が
  本文に含まれないため、新バージョン `v=20261224-my120lp5` の
  配信そのものは未確認。CI緑化も読み取り手段がないため未確認。
- 本節の状態表記更新だけが作業コピー側に未pushで残る
  （次回pushに含められる）。
