'use strict';
// スモークテスト分割: extra セクション（tools/smoke-test.js が子プロセスで並行実行する）
// 実体はドメインファイルへ切り出し、従来の順序どおり逐次実行する
// （セクション再読込なし・実行順序と合格件数を変えないため。
//  docs/overall-proposals-maintainability-2026-12-24.md 段階1）。
const parts = [
  require('./extra-encyclopedia'),
  require('./extra-economy'),
  require('./extra-operations'),
  require('./extra-history'),
  require('./extra-river')
];
module.exports = async function run(ctx) {
  for (const part of parts) await part(ctx);
};
