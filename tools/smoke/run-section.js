'use strict';
// スモークテストの1セクションを単体プロセスで実行する（分割ランナーから呼ばれる）
// process.exit() はパイプ宛てstdoutの未送出分を破棄しうるため、
// 終了コードは process.exitCode で伝え、自然終了させる（2026-12-19 CI失敗対策）。
const ctx = require('./harness');
const name = process.argv[2];
const sections = { core: require('./core'), catalog: require('./catalog'), extra: require('./extra'), ui: require('./ui') };
if (!sections[name]) { console.error(`unknown section: ${name}`); process.exitCode = 2; }
else {
  (async () => {
    try { await sections[name](ctx); } catch (e) { ctx.check(`section ${name}`, false, e.stack); }
    ctx.cancelAnimationFrames(); // 天候アニメ等の常時rAFを止め、自然終了できるようにする（ページ破棄相当）
    const failures = ctx.getFailures();
    console.log(failures ? `[${name}] 失敗: ${failures}件` : `[${name}] 全て合格`);
    process.exitCode = failures ? 1 : 0;
  })();
}
