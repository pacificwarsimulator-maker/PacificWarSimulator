// 真珠湾シナリオ判定画面の結果別イラスト登録一覧（判定専用manifest）。
// 画像は assets/pearl-harbor-judgment/<キー>.svg
// （WebP埋め込みSVG。原本WebPは作業コピー側に残し、push対象は
// .svg とこのmanifest。兵器図鑑イラストと同じ方式）。
// 登録がない判定はイラストなし表示へフォールバックします。
// 再生成手順は docs/pearl-harbor-judgment-art-implementation-2026-12-31.md
// 内容ハッシュは原本WebPのSHA-256先頭8桁。画像を差し替えたら
// ハッシュも更新すること（監査2026-12-31）
(function(global) {
  const art = {
    '大勝利': ['great_victory', 1280, 549, '32993e04'],
    '勝利': ['victory', 1280, 549, '07fffbf8'],
    '引き分け': ['draw', 1280, 549, '919f86b2'],
    '敗北': ['defeat', 1280, 549, 'cb6e657d']
  };
  const manifest = {
    // 判定名から画像URLを返す。未登録の判定名は null。
    // URLには画像内容のハッシュを付け、同名差し替えや配信前の404を
    // ブラウザキャッシュが掴み続けないようにする。
    path: function(rank) {
      const v = Object.hasOwn(art, rank) ? art[rank] : null;
      return v ? `assets/pearl-harbor-judgment/${v[0]}.svg?v=${v[3]}` : null;
    },
    // 登録画像の寸法 [幅, 高さ]。未登録は null。
    size: function(rank) {
      const v = Object.hasOwn(art, rank) ? art[rank] : null;
      return v ? v.slice(1, 3) : null;
    }
  };
  global.SolomonPearlHarborJudgmentArt = manifest;
})(window);
