# PacificWarSimulator

太平洋戦争を題材にした海戦シミュレーション。
横画面スマホ向け。GitHub Pages で公開中:
https://pacificwarsimulator-maker.github.io/PacificWarSimulator/strategic.html

現在遊べるのは真珠湾攻撃と第二次ソロモン海戦のショート2本です。
1935年から始まるロングシナリオ（戦略・戦術統合、1935〜1948）は開発中です。

## 遊び方

- `strategic.html` … スタート画面（公開中のショート2本を選択。ロングは開発中）
- `index.html` … 戦術画面（ソロモン海域ショートシナリオ／戦略からの交戦移行）

ローカルでは静的サーバーで開く（例: `python3 -m http.server`）。

## 構成

- `data/` 艦艇・航空機・地上装備・技術ツリー・戦略ワールドのデータと初期配置
- `game/` 兵站・経済・AI・索敵戦闘・戦術AIのロジック
- `map/` 戦略マップ・ソロモンマップ描画
- `ui/` 共通UI・戦略/戦術モーダル
- `tools/smoke-test.js`＋`tools/smoke/`（core/catalog/extra/ui）回帰スモークテスト（Node.js）
- `docs/` 監査・課題メモ（索引は `docs/README.md`）

## 開発時の確認

```sh
node tools/smoke-test.js
npm install && npm run lint   # ESLint（正確性ルールのみ）
```

全モジュール読み込み、初期状態、240ターン進行、セーブ往復、HTML内インラインJS構文、版数統一を検証する。
CSS/JSを変更した場合は `node tools/bump-version.js` で版数を更新する。
最新の全体点検は `docs/overall-audit-2026-12-29.md`、文書の索引は `docs/README.md`、陸戦設計は `docs/land-battle-redesign.md` と `docs/infantry-battle-enhancements-design.md` を参照。
