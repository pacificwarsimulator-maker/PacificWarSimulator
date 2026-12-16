'use strict';
// スモークテストの1セクションを単体プロセスで実行する（分割ランナーから呼ばれる）
const ctx = require('./harness');
const name = process.argv[2];
const sections = { core: require('./core'), catalog: require('./catalog'), extra: require('./extra'), ui: require('./ui') };
if (!sections[name]) { console.error(`unknown section: ${name}`); process.exit(2); }
(async () => {
  try { await sections[name](ctx); } catch (e) { ctx.check(`section ${name}`, false, e.stack); }
  const failures = ctx.getFailures();
  console.log(failures ? `[${name}] 失敗: ${failures}件` : `[${name}] 全て合格`);
  process.exit(failures ? 1 : 0);
})();
