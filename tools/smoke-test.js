// PacificWarSimulator スモークテスト（分割ランナー）
// 実行: node tools/smoke-test.js
// セクション（core/catalog/extra/ui）を子プロセスで並行実行し、全項目の結果を集約する。
// CI はこのファイルを実行するだけで全セクションが走る。単体実行は
// node tools/smoke/run-section.js core のように指定する。
//
// 注意（2026-12-19 CI失敗の教訓）: 全セクション分の出力（約90KB）を
// process.stdout.write で一括出力した直後に process.exit() すると、
// パイプ宛て（CIログ）の非同期書き込みが未送出のまま破棄され、
// 末尾のNG行・サマリが消えて「失敗箇所が見えない」状態になる。
// そのため (1) 失敗サマリ（セクション別終了コードとNG行）を先頭に小さく出し、
// (2) 書き込み完了を待ってから終了し、(3) process.exit ではなく
// process.exitCode で終了コードを伝える。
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
  child.on('error', (e) => resolve({ name, code: null, signal: null, out, err: err + String(e && e.stack || e) }));
  child.on('close', (code, signal) => resolve({ name, code, signal, out, err }));
});
// 書き込みが実際に送出されるまで待つ（パイプ宛ての切り捨て防止）
const writeAll = (stream, text) => new Promise((resolve) => {
  if (!text) { resolve(); return; }
  if (stream.write(text)) resolve();
  else stream.once('drain', resolve);
});
(async () => {
  const results = await Promise.all(sections.map(runOne));
  const failed = results.filter((r) => r.code !== 0);
  // 失敗サマリを先頭に出す（万一末尾が欠けても失敗箇所が分かるように）
  const summary = ['[smoke] セクション別結果: '
    + results.map((r) => `${r.name}=${r.code === null ? `signal:${r.signal}` : r.code}`).join(' ')];
  for (const r of failed) {
    const ngLines = r.out.split('\n').filter((l) => l.includes('  NG  '));
    summary.push(`[smoke] 失敗セクション: ${r.name} (exit=${r.code}, signal=${r.signal})`);
    for (const l of ngLines) summary.push(`[smoke] ${r.name} ${l.trim()}`);
    if (!ngLines.length) summary.push(`[smoke] ${r.name} NG行なし（異常終了の可能性。stderr末尾を確認）`);
    if (r.err) summary.push(`[smoke] ${r.name} stderr末尾: ${r.err.trim().split('\n').slice(-5).join(' / ')}`);
  }
  await writeAll(process.stdout, summary.join('\n') + '\n');
  for (const r of results) {
    await writeAll(process.stdout, r.out);
    if (r.err) await writeAll(process.stderr, r.err);
  }
  await writeAll(process.stdout, failed.length ? `\n失敗: ${failed.length}セクション\n` : '\n全て合格\n');
  process.exitCode = failed.length ? 1 : 0;
})();
