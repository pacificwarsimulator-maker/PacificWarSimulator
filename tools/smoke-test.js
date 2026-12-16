// PacificWarSimulator スモークテスト（分割ランナー）
// 実行: node tools/smoke-test.js
// セクション（core/catalog/extra/ui）を子プロセスで並行実行し、全項目の結果を集約する。
// CI はこのファイルを実行するだけで全セクションが走る。単体実行は
// node tools/smoke/run-section.js core のように指定する。
'use strict';
const { spawn } = require('child_process');
const path = require('path');
const sections = ['core', 'catalog', 'extra', 'ui'];
const runOne = (name) => new Promise((resolve) => {
  const child = spawn(process.execPath, [path.join(__dirname, 'smoke', 'run-section.js'), name],
    { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { err += d; });
  child.on('close', (code) => resolve({ name, code, out, err }));
});
(async () => {
  const results = await Promise.all(sections.map(runOne));
  let failed = 0;
  for (const r of results) {
    process.stdout.write(r.out);
    if (r.err) process.stderr.write(r.err);
    if (r.code !== 0) failed++;
  }
  console.log(failed ? `\n失敗: ${failed}セクション` : '\n全て合格');
  process.exit(failed ? 1 : 0);
})();
