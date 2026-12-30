// PacificWarSimulator スモークテスト
// 実行: node tools/smoke-test.js
// 全モジュール読み込み → 初期状態 → 個別回帰確認 → 240ターン進行 → セーブ往復 を検証する。
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..', '..');
// DOMスタブ: ui/strategic-app.js・ui/tactical-app.js 本体もNodeで実行できるようにする
// （実HTMLのidを種付けするまでは getElementById は null。uiセクションが種付けする）
const domStub = require('./dom-stub').installDomStub(root);

let failures = 0;
function check(name, cond, detail = '') {
  if (cond) console.log(`  OK  ${name}`);
  else { failures++; console.log(`  NG  ${name} ${detail}`); }
}

// requestAnimationFrame: キュー消化方式。登録されたコールバックを次フレーム
// （setImmediate）で実際に実行する。再登録分はその次のフレームへ回る。
// ページ再読込に相当する app 再起動時は ui.js が cancelAnimationFrames で
// 前ページの残りフレームを破棄する（実ブラウザの遷移と同じ扱い）。
const rafQueue = new Map();
let rafSeq = 0, rafScheduled = false;
function flushAnimationFrames() {
  rafScheduled = false;
  const callbacks = [...rafQueue.values()];
  rafQueue.clear();
  const timestamp = Date.now();
  for (const cb of callbacks) {
    try { cb(timestamp); } catch (e) { check('requestAnimationFrameコールバック', false, e.stack); }
  }
}
global.requestAnimationFrame = (cb) => {
  const id = ++rafSeq;
  rafQueue.set(id, cb);
  if (!rafScheduled) { rafScheduled = true; setImmediate(flushAnimationFrames); }
  return id;
};
global.cancelAnimationFrame = (id) => { rafQueue.delete(id); };
const cancelAnimationFrames = () => { rafQueue.clear(); };

const loadOrder = [
  'game/weather.js', 'game/rng.js', 'game/constants.js', 'data/ships.js', 'data/ships-jp.js', 'data/ships-allies.js', 'data/aircraft.js',
  'data/ground.js', 'data/tech-tree.js', 'game/ally-requests.js', 'game/historical-systems.js', 'game/air-damage-repair.js', 'game/save-migrations.js', 'game/logistics.js', 'game/intelligence-war.js', 'game/recon-combat.js',
  'game/tactical-ai.js', 'game/tactical-transition.js', 'game/air-standing-orders.js', 'game/strategic-economy.js', 'game/strategic-save.js', 'game/strategic-stockpile.js', 'game/strategic-trade.js',
  'game/strategic-transport.js', 'game/strategic-offmap.js', 'game/strategic-ai-personality.js', 'game/strategic-ai-import.js', 'game/strategic-ai-riverine.js', 'game/strategic-ai.js',
  'data/sea-route-nm.js', 'data/sea-route-waypoints.js', 'data/strategic-world.js', 'map/coastline-data.js', 'map/sea-route.js', 'map/map-helpers.js', 'map/geo-data.js', 'map/strategic-map.js', 'map/solomon-map.js', 'map/pearl-harbor-map.js', 'game/pearl-harbor-scenario.js',
  'ui/common.js', 'ui/wiki.js', 'ui/weapon-art-manifest.js', 'ui/pearl-harbor-judgment-art.js', 'ui/weapon-episodes.js', 'ui/weapon-encyclopedia.js', 'ui/air-panel.js', 'ui/tactical-battle.js', 'ui/ship-parametric-art.js', 'ui/tactical-modals.js', 'ui/strategic-staff-todo.js', 'ui/strategic-modals.js', 'ui/pearl-harbor-ui.js'
];
console.log('[1] モジュール読み込み');
// HTMLのscript一覧とharness読み込み一覧の静的一致（ページ別）。
// 実ページが読まないモジュールへ依存したコードは、harnessが全部読み込むため
// スモークでは動いて実ページでだけ壊れる。その逆（ページだけが読むモジュールを
// harnessが読み忘れる）も含め、差分をここで検出する。
// ページ本体（strategic-app / tactical-app）は uiセクションが実HTMLのidで
// 別途起動するため loadOrder には入れず、ページごとの入口として扱う。
const pageApps = { 'strategic.html': 'ui/strategic-app.js', 'index.html': 'ui/tactical-app.js' };
const pageScripts = {};
for (const [page, appEntry] of Object.entries(pageApps)) {
  const html = fs.readFileSync(path.join(root, page), 'utf8');
  const scripts = [...html.matchAll(/<script src="([^"]+)"/g)]
    .map((m) => m[1].split('?')[0].replace(/^\.\//, ''));
  pageScripts[page] = scripts;
  const modules = scripts.filter((s) => s !== appEntry);
  const otherApp = Object.values(pageApps).find((a) => a !== appEntry);
  check(`HTML一致: ${page} は自ページのapp入口だけを読み重複がない`,
    scripts.filter((s) => s === appEntry).length === 1 && !scripts.includes(otherApp)
    && new Set(scripts).size === scripts.length,
    scripts.join(','));
  const missingInHarness = modules.filter((s) => !loadOrder.includes(s));
  check(`HTML一致: ${page} の全モジュールをharnessも読み込む`,
    missingInHarness.length === 0, missingInHarness.join(','));
  const inLoadOrder = loadOrder.filter((s) => modules.includes(s));
  check(`HTML一致: ${page} の読み込み順がharnessの順序と矛盾しない`,
    JSON.stringify(modules) === JSON.stringify(inLoadOrder),
    `page=${modules.join(',')} harness=${inLoadOrder.join(',')}`);
}
// 登録整合（2026-12-24保守性）: 新規モジュール追加時に、eslint globals・
// strategic.html ブートガード・harness global一覧への登録漏れを検出する。
// 定義集合は実ファイルの (global|window).SolomonX = から拾う。
{
  const defined = new Set();
  for (const f of loadOrder) {
    const src = fs.readFileSync(path.join(root, f), 'utf8');
    for (const m of src.matchAll(/(?:global|window)\.(Solomon[A-Za-z]+)\s*=/g)) defined.add(m[1]);
  }
  const eslintSrc = fs.readFileSync(path.join(root, 'eslint.config.js'), 'utf8');
  const stratHtml = fs.readFileSync(path.join(root, 'strategic.html'), 'utf8');
  const harnessSrc = fs.readFileSync(path.join(root, 'tools/smoke/harness.js'), 'utf8');
  const missingEslint = [...defined].filter((g) => !eslintSrc.includes(`'${g}'`));
  check('登録整合: 定義済みSolomon*がeslint globalsにある', missingEslint.length === 0, missingEslint.join(','));
  const missingBoot = [...defined].filter((g) => g !== 'SolomonMap' && g !== 'SolomonCoastlineHoles' && !stratHtml.includes(`'${g}'`));
  check('登録整合: 定義済みSolomon*がブートガードにある', missingBoot.length === 0, missingBoot.join(','));
  const missingHarness = [...defined].filter((g) => g !== 'SolomonCoastlineHoles' && !harnessSrc.includes(`'${g}'`));
  check('登録整合: 定義済みSolomon*がharness global一覧にある', missingHarness.length === 0, missingHarness.join(','));
  const versions = new Set();
  for (const page of Object.keys(pageApps)) {
    const html = fs.readFileSync(path.join(root, page), 'utf8');
    for (const m of html.matchAll(/\?v=([A-Za-z0-9-]+)/g)) versions.add(m[1]);
  }
  check('登録整合: 両HTMLの ?v= が統一されている', versions.size === 1, [...versions].join(','));
  // 逆方向（全体点検2026-12-29）: eslint globalsに残った古いSolomon*を検出する。
  // SolomonMapはmap側の別名公開のため定義集合に現れない場合を許容する。
  const eslintGlobals = [...eslintSrc.matchAll(/'(Solomon[A-Za-z]+)'/g)].map((m) => m[1]);
  const staleGlobals = [...new Set(eslintGlobals)].filter((g) => !defined.has(g) && g !== 'SolomonMap');
  check('登録整合: eslint globalsに古いSolomon*が残っていない', staleGlobals.length === 0, staleGlobals.join(','));
  // docs索引と実ファイルの一致（全体点検2026-12-29）: 記録追加時の索引漏れ・
  // リンク切れを検出する。
  const docsIndex = fs.readFileSync(path.join(root, 'docs/README.md'), 'utf8');
  const indexed = new Set([...docsIndex.matchAll(/\]\(([A-Za-z0-9._-]+\.md)\)/g)].map((m) => m[1]));
  const docFiles = fs.readdirSync(path.join(root, 'docs')).filter((f) => f.endsWith('.md') && f !== 'README.md');
  const unindexed = docFiles.filter((f) => !indexed.has(f));
  const brokenIndex = [...indexed].filter((f) => !docFiles.includes(f));
  check('docs索引: 全記録が索引にありリンク切れがない',
    unindexed.length === 0 && brokenIndex.length === 0,
    [...unindexed, ...brokenIndex].join(','));
}
const unionPageModules = new Set(Object.values(pageScripts).flat());
// 遅延読込束（2026-12-24スリム化）: 図鑑・wiki束は両ページとも起動時に読まず、
// 艦影・識別図譜束は戦略画面だけ遅延する（戦術画面は艦艇詳細で即要るため読込済み）。
// harnessは機能検証のため全て読み込むが、実ページの読込形態はここで固定する。
const lazyEverywhere = ['ui/wiki.js', 'ui/weapon-episodes.js', 'ui/weapon-encyclopedia.js'];
const lazyStrategicOnly = ['ui/ship-parametric-art.js', 'ui/tactical-modals.js'];
const harnessOnly = loadOrder.filter((s) => !unionPageModules.has(s)
  && !lazyEverywhere.includes(s) && !lazyStrategicOnly.includes(s));
check('HTML一致: harnessだけが読むモジュールがない（実ページ未読込への依存検出）',
  harnessOnly.length === 0, harnessOnly.join(','));
check('遅延読込: 図鑑・wiki束は両ページの起動時scriptに無い',
  lazyEverywhere.every((f) => !pageScripts['strategic.html'].includes(f) && !pageScripts['index.html'].includes(f)),
  lazyEverywhere.join(','));
check('HTML一致: 河川艦隊分離は戦略ページで strategic-ai の直前に読み戦術ページでは読まない',
  (() => {
    const i = pageScripts['strategic.html'].indexOf('game/strategic-ai-riverine.js');
    return i >= 0 && pageScripts['strategic.html'][i + 1] === 'game/strategic-ai.js'
      && !pageScripts['index.html'].includes('game/strategic-ai-riverine.js');
  })());
check('HTML一致: AI人格・輸入補充は戦略ページのみで戦術ページでは読まない',
  ['game/strategic-ai-personality.js', 'game/strategic-ai-import.js'].every((f) =>
    pageScripts['strategic.html'].includes(f) && !pageScripts['index.html'].includes(f)));
check('HTML一致: 旧セーブ移行群は両ページとも logistics の直前に読む',
  ['strategic.html', 'index.html'].every((page) => {
    const i = pageScripts[page].indexOf('game/save-migrations.js');
    return i >= 0 && pageScripts[page][i + 1] === 'game/logistics.js';
  }));
check('遅延読込: 艦影・識別図譜束は戦略画面の起動時に無く戦術画面にはある',
  lazyStrategicOnly.every((f) => !pageScripts['strategic.html'].includes(f) && pageScripts['index.html'].includes(f)),
  lazyStrategicOnly.join(','));
{
  const commonSrc = fs.readFileSync(path.join(root, 'ui/common.js'), 'utf8');
  const lazyAll = [...lazyEverywhere, ...lazyStrategicOnly];
  check('遅延読込: ローダ（ui/common.js）が遅延束の全パスと ?v= 引継ぎを持つ',
    lazyAll.every((f) => commonSrc.includes(`'${f}'`)) && commonSrc.includes('lazyVersionQuery'),
    lazyAll.filter((f) => !commonSrc.includes(`'${f}'`)).join(','));
  // 入口がローダを迂回して直接開くと未読込時に無言で壊れるため、直接呼出しを禁止する
  const entrySrc = ['ui/strategic-app.js', 'ui/tactical-app.js', 'ui/strategic-modals.js']
    .map((f) => fs.readFileSync(path.join(root, f), 'utf8')).join('\n');
  check('遅延読込: wiki・図鑑・識別図譜の入口は全てローダ経由',
    !entrySrc.includes('SolomonWiki?.openWiki') && !entrySrc.includes('SolomonWeaponEncyclopedia?.openEncyclopedia')
    && entrySrc.includes('openWikiLazy') && entrySrc.includes('openEncyclopediaLazy')
    && entrySrc.includes('openCatalogLazy'));
}
// 同名上書き検出: 各モジュール読み込み前後で Solomon* グローバルのキーを比較し、
// 既存キーが別の値へ差し替わったら記録する（Object.assign 統合での静かな上書き防止）。
const apiOverwrites = [];
const snapshotApis = () => {
  const snap = new Map();
  for (const g of Object.keys(globalThis).filter((k) => k.startsWith('Solomon'))) {
    const o = globalThis[g];
    if (o && typeof o === 'object') for (const k of Object.keys(o)) snap.set(`${g}.${k}`, o[k]);
  }
  return snap;
};
for (const f of loadOrder) {
  const before = snapshotApis();
  try { vm.runInThisContext(fs.readFileSync(path.join(root, f), 'utf8'), { filename: f }); }
  catch (e) { check(`load ${f}`, false, e.message); }
  for (const [id, value] of snapshotApis()) {
    if (before.has(id) && before.get(id) !== value) apiOverwrites.push(`${id} <- ${f}`);
  }
}
for (const g of ['SolomonWeather', 'SolomonRng', 'SolomonConstants', 'SolomonShips', 'SolomonAircraft', 'SolomonGround', 'SolomonTechTree',
  'SolomonAllyRequests', 'SolomonHistorical', 'SolomonAirDamageRepair', 'SolomonSaveMigrations', 'SolomonLogistics', 'SolomonIntelligence', 'SolomonReconCombat', 'SolomonTacticalAI', 'SolomonTacticalTransition', 'SolomonAirStandingOrders', 'SolomonStrategicEconomy', 'SolomonStrategicSave',
  'SolomonStrategicStockpile', 'SolomonStrategicTrade', 'SolomonStrategicTransport', 'SolomonStrategicOffmap',
  'SolomonStrategicAIPersonality', 'SolomonStrategicAIImport', 'SolomonStrategicAIRiverine', 'SolomonStrategicAI', 'SolomonSeaRouteNm', 'SolomonSeaRouteWaypoints', 'SolomonStrategicWorld', 'SolomonStrategicMap', 'SolomonMap', 'SolomonCoastline', 'SolomonSeaRoute',
  'SolomonMapHelpers', 'SolomonGeoData', 'SolomonPearlHarborMap', 'SolomonPearlHarborScenario', 'SolomonWeaponEncyclopedia', 'SolomonAirPanel', 'SolomonCommonUI', 'SolomonWiki', 'SolomonTacticalBattle', 'SolomonShipParametricArt', 'SolomonTacticalUI', 'SolomonStrategicStaffTodo', 'SolomonStrategicUI', 'SolomonWeaponEpisodes', 'SolomonWeaponArtManifest', 'SolomonPearlHarborJudgmentArt', 'SolomonPearlHarborUI']) {
  check(`global ${g}`, typeof globalThis[g] === 'object');
}

// 拠点数の期待値（正本）。拠点拡充時はここだけ更新する（各所の直書き禁止）。
const EXPECTED_BASE_COUNT = 374;
const api = globalThis.SolomonLogistics;
const world = globalThis.SolomonStrategicWorld;
module.exports = { check, root, fs, path, vm, api, world, loadOrder, apiOverwrites, domStub, EXPECTED_BASE_COUNT,
  pageScripts, flushAnimationFrames, cancelAnimationFrames,
  getFailures: () => failures };
