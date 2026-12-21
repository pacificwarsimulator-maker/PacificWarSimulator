# 左パネル スクロール不具合修正（2026-12-21）

実機確認（横画面スマホ、佐世保・呉・ミッドウェー表示）での指摘
「左ウィンドウがグラグラ動く」「主要操作がスワイプしても動かない」への対応。

## 原因

1. **主要操作が入れ子スクローラだった**
   `.base-primary-actions` が `position: sticky; max-height: 46%;
   overflow-y: auto; overscroll-behavior: contain` で、左パネル
   （`.side-panel` の `overflow-y: auto`）の中に別の縦スクローラを作っていた。
   主要操作の上でスワイプすると内側がジェスチャを吸い、
   `overscroll-behavior: contain` で外側へ連鎖しないため、
   左パネル自体がほとんど動かなかった。内側も高さが僅かに足りない程度で、
   動いても数十pxしか動かず「動かない」と感じる状態だった。
2. **左パネルが横にもスクロールできた（グラグラ）**
   `.side-panel` は `overflow-y: auto` のみ指定で、CSSの仕様により
   `overflow-x` が `auto` に計算される。物資タブ・物資セル・施設チップ等の
   最小幅がパネル幅を超える箇所があり（スクリーンショットでも右端が切れている）、
   斜めスワイプで縦横同時に動いて揺れて見えた。
3. **モバイルブラウザの表示領域変化**
   `body { height: 100dvh }` はスクロールでブラウザのバーが隠れるたびに
   高さが変わり、レイアウトが揺れる。`100svh` を後勝ちで追加し安定させた
   （全画面時は同じ高さになる）。

地図のパン／ピンチ処理（`ui/common.js` の `attachPanZoom`）は canvas 要素にのみ
付いており、パネル側のタッチを奪っていないことを確認した。

## 修正（`ui/common.css` のみ）

- `.base-primary-actions`: sticky・`max-height`・内部スクロールを外し通常フローへ。
  主要操作は詳細の先頭付近にあるため到達性は保たれる
  （「スクロール中も上部に留める」追随表示は実機の操作性を優先して廃止）。
- `.side-panel`: `overflow-x: hidden`、`overscroll-behavior: contain`、
  `touch-action: pan-y`、`-webkit-overflow-scrolling: touch`、
  `overflow-anchor: none` を追加。
- 横はみ出しの元を折り返し可能に: `.res-tab` の `min-width: 0`＋折り返し、
  `.res-grid` を `minmax(0, 1fr)`、`.res-cell > span` の折り返し、
  `.base-facts` / `.ind-badge-row` の `minmax(min(118px, 100%), 1fr)`、
  パネル内 `img` / `svg` の `max-width: 100%` 等。
  `overflow-x: hidden` だけで右端を切って読めなくしないための対処。
- 同種検索（`overflow-y: auto` の全箇所）で、右パネルの `#strat-todo` /
  `#strat-log`（上下分割スクロール）、戦術画面の `#log-box`、
  `.modal-card` / `.ship-modal-card` / `.start-card` / `.wiki-toc` /
  `.wiki-body` / `.hoi-inspector` にも `overflow-x: hidden`（パネル系は
  `touch-action: pan-y` も）を追加した。
  意図した横スクロール（ヘッダーナビ、技術ツリーのビューポート、
  `.report-table-wrap`、タブ列）はそのまま残した。
  右パネルの上下分割は「今やるべきこと」とログへ常時到達するための設計で、
  各領域自体はスワイプで動くため分割自体は維持した。

## 検証

- スモーク全1,688件合格（回帰1件追加:
  「主要操作は入れ子スクローラでなく、左右パネルは縦スクロールのみ」。
  旧来の sticky 前提チェックは新仕様へ更新）。
- ESLintクリーン（`npm install` 後 `npm run lint`、CI手順と同じ）。
- bump-version実施（`v=20261221-mxx9d7ri`、両HTML一致）。
- ゲーム数値・セーブ形式・当たり判定・情報公開範囲は不変（CSSのみ）。

## 残課題・未確認

- 実機（横画面スマホ）での再確認が必要: 主要操作の上でスワイプして
  左パネルが最後まで流れるか、横揺れが消えたか、物資タブ・セルの折り返しが
  読めるか。公開ビルド確認はpush後。
- 主要操作の追随表示を廃止したため、深くスクロールした状態から主要操作へは
  上へ戻る必要がある。再び追随させる場合は、内部スクロールを持たない
  小さいバー（ボタン列を1段に圧縮する等）として設計し直すこと。
