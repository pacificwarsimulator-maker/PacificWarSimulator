# 真珠湾 判定画面イラストv2 実装（2026-12-31）

判定画面に結果別イラストv2（大勝利／勝利／引き分け／敗北）を付ける実装。
試作の正本は `pearl-harbor-judgment-art-prototype-2026-12-31.md`（v2節）と
`~/workspace/prototypes/pearl-harbor-judgment-art/01-great-victory-v2.webp`〜
`04-defeat-v2.webp`、モック `05-mock-844x390-v2.png`。
本人が試作v2を確認して実装を指示した。対象は横画面のみ。pushは後回し。

## 着手前確認

- 前回の実装作業は開始直後に本人の指示で中断された。作業コピーに
  `judgment-art` / `great-victory` 等の参照は無く、中途半端な変更は
  残っていなかった（全体検索で確認）。
- 未push分: イベント15・16の実装一式、試作記録（v2追記含む）、
  監査記録1件のpush結果追記。本実装も未pushとして積む。

## 方式（アセット登録）

既存の兵器図鑑イラスト方式に整合させる:

- 原本WebPは `assets/pearl-harbor-judgment/<キー>.webp` に置く
  （1792×768から1280px幅へ縮小、quality 80）。
- push経路はUTF-8テキストのみでバイナリを送れないため、兵器図鑑と
  同じくWebPをbase64埋め込みSVG（`<キー>.svg`）へ包み、画面はSVGを
  表示する。WebP本体は作業コピー側の原本として残し、push対象は
  `.svg` とmanifest（`ui/pearl-harbor-judgment-art.js`）。
- 判定イラストはカタログキーに紐づかないため、兵器図鑑manifestには
  混ぜず判定専用manifestにする。URLには内容ハッシュを付ける。
- 読み込み失敗時は画像だけを隠し、暗色バナー上の判定文字・得点が
  そのまま読めるフォールバックにする。manifest自体が無い場合も
  従来の判定表示へ戻る。

## 配置

- 終了時の判定区画上部に高さ110〜130pxの横長バナー。
  `object-fit: cover`＋`object-position: center 52%`（中央寄り。
  上寄せだと艦列が落ちるため試作v2で確定）。
- 判定文字は左下、得点は右下に重ね、下部へ暗色グラデーションと
  文字縁取りを敷く。作戦の記録はバナーの下に通常配置。
- 進行中（戦果見込み）にはイラストを出さない。
- 横スマホ844×390／667×375で判定文字・得点・作戦の記録が読めること。

## 結果・検証

- 実装: 判定専用manifest `ui/pearl-harbor-judgment-art.js` を新設し、
  両HTML・strategic.htmlブートガード・スモークharness読み込み一覧と
  global一覧・eslint globalsへ登録した。判定区画は終了時のみ
  バナー（判定文字左下・得点右下・下部グラデーション）を出し、
  内訳ボックスと作戦の記録はバナーの下に通常配置する。
  進行中（戦果見込み）は従来表示のまま。
- アセット: `assets/pearl-harbor-judgment/` に1280×549 WebP原本4枚と
  base64埋め込みSVG4枚（SVGは93〜148KB）。push対象はSVGとmanifestで、
  WebP原本は作業コピー側に残す。
- 実測: 既定配分300ラン（史実分岐・甲標的省略、
  シード19411207+i×7919）平均385.7点・日本軍損失平均27.86機で
  実装前と一致（演出のみ）。判定分布は大勝利62・勝利67・
  引き分け97・敗北74。
- 検証: スモーク `npm test` 全て合格（exit 0、全セクション。
  シード揺れなし）、ESLintクリーン、海路nm `--check` 照合OK
  （全476辺・ウェイポイント全462件）、
  bump-version `v=20261230-myab9x7r`（両HTML一致）。
- 新規回帰: uiに判定4段階の登録・未知判定null・アセット実在・
  終了時バナー表示・失敗時フォールバック属性を追加した。
- 変更ファイル: `ui/pearl-harbor-judgment-art.js`（新規）、
  `ui/pearl-harbor-ui.js`、`ui/common.css`、`ui/wiki.js`、
  `index.html`、`strategic.html`、`eslint.config.js`、
  `tools/smoke/harness.js`、`tools/smoke/ui.js`、
  `assets/pearl-harbor-judgment/`（SVG4枚＋WebP原本4枚）、
  本記録と索引。`package-lock.json` は従来どおりpush対象外。

## 残課題

- 実機・実ブラウザでの見え方、公開配信・CI緑化は未pushのため未確認。
- D案（第3波実施・アリゾナ誘爆の差分）は未試作。
