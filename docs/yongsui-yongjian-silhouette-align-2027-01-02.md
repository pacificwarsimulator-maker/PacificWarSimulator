# 永綏級・永建級砲艦 艦影をイラストへ合わせる（2027-01-02）

## 状態

- 実装・検証済み。未push・push承認待ち。承認カードは出さない。
- GitHub main 最新 `b8094d8`、450拠点、個性190件、
  カタログ全1,242件、登録総数101枚から着手。
  未push分として記録文書1件のpush結果追記と
  永綏登録・長江版差し替え・監査一式が残る。

## 目的・範囲

- ユーザー指示「艦影はイラストに合わせてください」。
- 永綏級河川砲艦 `yongsui_gunboat` のパラメータ駆動艦影を、
  煙突1本・マスト2本からイラストどおり煙突2本・マスト2本へ是正する。
- 同種欠陥として永建級砲艦 `yongjian_pb` も全体検索のうえ、
  艦影（煙突1本・マスト2本）をイラスト（煙突2本・マスト1本）へ合わせる。
- 他艦級で同種の食い違いがあれば記録のみとし、範囲を広げない。
- 艦影方針を守る: 右舷側面・艦首右、明るい軍艦色、
  艦底赤は水線の薄い帯のみ、甲板上航空機・文字・国旗なし、
  消火放水なし、識別図譜SVGは通常絵のみ・火災表現なし、
  大破は現実的損傷、電探は年代・改装で切り替え。
- 見た目に関わるため試作画像を作成する。

## 変更前実測

- `ui/ship-parametric-art.js` の `PARAM_OVERRIDES`:
  - `yongsui_gunboat`: `funnels: 1, funnelW: 22, masts: 2`
  - `yongjian_pb`: `funnels: 1, funnelW: 23, masts: 2`
- イラスト: 永綏は煙突2本・マスト2本、永建は煙突2本・マスト1本
  （登録・監査記録 `docs/yongsui-yangtze-art-audit-2027-01-02.md`、
  `docs/yongjian-art-audit-2027-01-02.md`）。

## 結果・検証

- `ui/ship-parametric-art.js` の `PARAM_OVERRIDES` を是正した。
  - `yongsui_gunboat`: `funnels: 1, funnelW: 22, masts: 2`
    → `funnels: 2, funnelW: 18, masts: 2`
    （煙突幅は勢多型 `seta_gunboat` の2本時18に合わせた）。
  - `yongjian_pb`: `funnels: 1, funnelW: 23, masts: 2`
    → `funnels: 2, funnelW: 18, masts: 1`。
- 実測（Node、`deriveParams('gunboat', key, null, null, {year:1935})`）:
  永綏 `{funnels:2, funnelW:18, masts:2, bridge:'merchant', turrets:[1,1], radar:false}`、
  永建 `{funnels:2, funnelW:18, masts:1, bridge:'tower', turrets:[1,1], radar:false}`。
  `renderSvg` の `data-funnels` は両艦とも `2`。
  1935年表示で電探なし、艦影方針（右舷・艦首右、明るい軍艦色、
  艦底赤は水線の薄い帯のみ、甲板上航空機・文字・国旗なし）は不変。
- 試作画像:
  `workspace/prototypes/yongsui-yongjian-silhouette/yongsui-yongjian-silhouette.png`
  （同名SVG併置）。目視で両艦とも煙突2本、永綏マスト2本・
  永建マスト1本、煙突・艦橋・マストの重なりなしを確認した。
- 同種検索: 登録イラスト艦級について監査記録を全体検索した。
  逸仙・金剛型1935年の煙突数食い違いは2027-01-01に是正済み
  （`docs/yatsen-art-audit-2027-01-01.md`、現行定義も煙突2本）。
  今回新たに見つかった同種の未是正は永綏・永建の2件のみで、
  両方とも本単位で是正した。他艦級の追加是正はない。
- 回帰テスト: `tools/smoke/catalog-weapons.js` の既存煙突数
  アサーションへ永綏（煙突2・マスト2）・永建（煙突2・マスト1）を追加。
- 検証: スモーク全合格（`npm test`、最終行「全て合格」）、
  ESLintクリーン（`eslint data game map ui tools`）、
  bump-version実施（`v=20270102-mye1q444`、両HTMLの `?v=` 77件統一）、
  海路nm `--check` 照合OK（全538辺 sea 498 / river 30 / ferry 10、
  ウェイポイント全515件）。
- 変更ファイル: `ui/ship-parametric-art.js`、
  `tools/smoke/catalog-weapons.js`、`index.html`、`strategic.html`、
  本記録、`docs/README.md`。セーブ形式は不変（艦影定義のみ）。
  未push・push承認待ち（永綏登録・長江版差し替え・監査一式と
  記録文書1件のpush結果追記も次回pushに含められる）。

## 残課題

- 公開ページへの新バージョン配信・CI緑化の確認、
  公開ビルド・実ブラウザでの目視確認（push後）。
- 永綏の副砲描画・白い船体などイラスト側の注意点は
  `docs/yongsui-yangtze-art-audit-2027-01-02.md` の判断待ちのまま。
