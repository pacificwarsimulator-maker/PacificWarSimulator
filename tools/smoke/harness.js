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
  'data/ground.js', 'data/tech-tree.js', 'game/ally-requests.js', 'game/historical-systems.js', 'game/historical-events.js', 'game/air-damage-repair.js', 'game/save-migrations.js', 'game/logistics.js', 'game/intelligence-war.js', 'game/recon-combat.js',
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
  // ESLint強化（2027-01-01）: tools側は共通ルールから未使用変数・shadowだけを
  // 除いて共有する。共有のつもりで正確性ルールがtools側から落ちる／逆に
  // 除外が広がる退行を、設定を実際に評価して固定する。
  {
    let eslintOk = false, eslintDetail = '';
    try {
      const eslintModule = { exports: {} };
      vm.runInNewContext(eslintSrc, { module: eslintModule, exports: eslintModule.exports, console },
        { filename: 'eslint.config.js' });
      const [mainCfg, toolsCfg] = eslintModule.exports;
      const mainRules = Object.keys(mainCfg.rules), toolsRules = Object.keys(toolsCfg.rules);
      eslintOk = toolsRules.every((r) => mainRules.includes(r)
        && JSON.stringify(toolsCfg.rules[r]) === JSON.stringify(mainCfg.rules[r]))
        && !toolsRules.includes('no-unused-vars') && !toolsRules.includes('no-shadow')
        && mainRules.filter((r) => !toolsRules.includes(r))
          .every((r) => ['no-unused-vars', 'no-shadow'].includes(r))
        && ['no-self-compare', 'array-callback-return', 'eqeqeq', 'no-unsafe-optional-chaining',
          'no-dupe-else-if', 'getter-return'].every((r) => mainRules.includes(r) && toolsRules.includes(r));
      eslintDetail = `main=${mainRules.length} tools=${toolsRules.length}`;
    } catch (e) { eslintDetail = e.message; }
    check('ESLint: tools側は共通ルールから未使用変数・shadowだけを除いて共有する', eslintOk, eslintDetail);
  }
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
// 真珠湾束（2027-01-01遅延化）は戦略画面の開始ボタン初回押下時に読み、
// 戦術画面には入口が無いため両ページとも起動時に読まない。
// harnessは機能検証のため全て読み込むが、実ページの読込形態はここで固定する。
// ここの一覧は ui/common.js LAZY_BUNDLES から導出した集合と後段で照合し、
// 片方だけ更新した漏れ（逆向き含む）を検出する。
const lazyEverywhere = ['ui/wiki.js', 'ui/weapon-episodes.js', 'ui/weapon-encyclopedia.js'];
const lazyStrategicOnly = ['ui/ship-parametric-art.js', 'ui/tactical-modals.js'];
const lazyPearlHarbor = ['map/pearl-harbor-map.js', 'game/pearl-harbor-scenario.js',
  'ui/pearl-harbor-judgment-art.js', 'ui/pearl-harbor-ui.js'];
const harnessOnly = loadOrder.filter((s) => !unionPageModules.has(s)
  && !lazyEverywhere.includes(s) && !lazyStrategicOnly.includes(s) && !lazyPearlHarbor.includes(s));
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
check('遅延読込: 真珠湾束は両ページの起動時scriptに無い',
  lazyPearlHarbor.every((f) => !pageScripts['strategic.html'].includes(f) && !pageScripts['index.html'].includes(f)),
  lazyPearlHarbor.join(','));
// 再追加防止（2027-01-01）: 戦術画面には真珠湾の入口が無いため、
// map・scenario・判定イラストの3ファイルを index.html へ戻さない
check('遅延読込: index.htmlに真珠湾3ファイル（入口なし）を再追加していない',
  ['map/pearl-harbor-map.js', 'game/pearl-harbor-scenario.js', 'ui/pearl-harbor-judgment-art.js']
    .every((f) => !pageScripts['index.html'].includes(f)));
{
  const commonSrc = fs.readFileSync(path.join(root, 'ui/common.js'), 'utf8');
  const lazyAll = [...lazyEverywhere, ...lazyStrategicOnly, ...lazyPearlHarbor];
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
  // 真珠湾の入口は戦略画面の開始ボタン1か所で、束読込を経てから開く
  const stratAppSrc = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
  check('遅延読込: 真珠湾の入口は開始ボタンからローダ経由で開く',
    stratAppSrc.includes("loadLazyBundle('pearlHarbor')")
    && stratAppSrc.indexOf("loadLazyBundle('pearlHarbor')") < stratAppSrc.indexOf('SolomonPearlHarborUI?.open')
    && !stratAppSrc.includes('!window.SolomonPearlHarborUI'));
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
  'SolomonAllyRequests', 'SolomonHistorical', 'SolomonHistoryEvents', 'SolomonAirDamageRepair', 'SolomonSaveMigrations', 'SolomonLogistics', 'SolomonIntelligence', 'SolomonReconCombat', 'SolomonTacticalAI', 'SolomonTacticalTransition', 'SolomonAirStandingOrders', 'SolomonStrategicEconomy', 'SolomonStrategicSave',
  'SolomonStrategicStockpile', 'SolomonStrategicTrade', 'SolomonStrategicTransport', 'SolomonStrategicOffmap',
  'SolomonStrategicAIPersonality', 'SolomonStrategicAIImport', 'SolomonStrategicAIRiverine', 'SolomonStrategicAI', 'SolomonSeaRouteNm', 'SolomonSeaRouteWaypoints', 'SolomonStrategicWorld', 'SolomonStrategicMap', 'SolomonMap', 'SolomonCoastline', 'SolomonSeaRoute',
  'SolomonMapHelpers', 'SolomonGeoData', 'SolomonPearlHarborMap', 'SolomonPearlHarborScenario', 'SolomonWeaponEncyclopedia', 'SolomonAirPanel', 'SolomonCommonUI', 'SolomonWiki', 'SolomonTacticalBattle', 'SolomonShipParametricArt', 'SolomonTacticalUI', 'SolomonStrategicStaffTodo', 'SolomonStrategicUI', 'SolomonWeaponEpisodes', 'SolomonWeaponArtManifest', 'SolomonPearlHarborJudgmentArt', 'SolomonPearlHarborUI']) {
  check(`global ${g}`, typeof globalThis[g] === 'object');
}

// 遅延束リスト分散対策（2027-01-01）: ui/common.js LAZY_BUNDLES を正本として
// ファイル・グローバル対を導出し、harness側一覧・strategic.html ブートガード
// （lazyChecks / LAZY_FILES）・両HTML起動時script・loadOrder と照合する。
// 束へ足して他リストを更新し忘れた場合も、他リストだけ残った場合も検出する。
{
  const bundles = globalThis.SolomonCommonUI?.LAZY_BUNDLES || {};
  const derivedPairs = Object.values(bundles).flat();
  const derivedByFile = new Map();
  const conflicting = [];
  for (const [file, globalName] of derivedPairs) {
    if (derivedByFile.has(file) && derivedByFile.get(file) !== globalName) conflicting.push(file);
    derivedByFile.set(file, globalName);
  }
  const derivedFiles = [...derivedByFile.keys()];
  // 重複で欠落を隠せないよう、両側とも一意であることも含めて照合する
  const sameSet = (a, b) => a.length === b.length && new Set(a).size === a.length
    && new Set(b).size === b.length && a.every((x) => b.includes(x));
  check('遅延束導出: 束名が wiki・encyclopedia・catalog・pearlHarbor の4束である',
    sameSet(Object.keys(bundles), ['wiki', 'encyclopedia', 'catalog', 'pearlHarbor']),
    Object.keys(bundles).join(','));
  // 束内の順序は全束で意味を持つ（episodes→encyclopedia のキャッシュ、
  // ship-parametric-art→tactical-modals の捕捉、真珠湾の起動時相対順）ため、
  // 集合だけでなく順序まで固定する（バグチェック2027-01-01）
  const expectedBundleOrder = {
    wiki: ['ui/wiki.js'],
    encyclopedia: ['ui/weapon-episodes.js', 'ui/weapon-encyclopedia.js',
      'ui/ship-parametric-art.js', 'ui/tactical-modals.js'],
    catalog: ['ui/ship-parametric-art.js', 'ui/tactical-modals.js'],
    pearlHarbor: lazyPearlHarbor
  };
  check('遅延束導出: 全束の読込順序が固定どおりである',
    Object.entries(expectedBundleOrder).every(([name, files]) =>
      JSON.stringify((bundles[name] || []).map(([f]) => f)) === JSON.stringify(files)),
    Object.entries(bundles).map(([name, pairs]) => `${name}:${pairs.map(([f]) => f).join('>')}`).join(' | '));
  check('遅延束導出: LAZY_BUNDLESの全ファイルがharness遅延一覧と一致する',
    conflicting.length === 0
    && sameSet(derivedFiles, [...lazyEverywhere, ...lazyStrategicOnly, ...lazyPearlHarbor]),
    `derived=${derivedFiles.join(',')} conflicting=${conflicting.join(',')}`);
  const stratHtml = fs.readFileSync(path.join(root, 'strategic.html'), 'utf8');
  const lazyChecksSrc = stratHtml.slice(stratHtml.indexOf('const lazyChecks = ['));
  const lazyCheckPairs = [...lazyChecksSrc.slice(0, lazyChecksSrc.indexOf('];'))
    .matchAll(/\['([^']+\.js)',\s*'(Solomon[A-Za-z]+)'\]/g)].map((m) => [m[1], m[2]]);
  check('遅延束導出: strategic.html lazyChecksがLAZY_BUNDLESの対と一致する',
    lazyCheckPairs.length === derivedFiles.length
    && new Set(lazyCheckPairs.map(([f]) => f)).size === lazyCheckPairs.length
    && lazyCheckPairs.every(([f, g]) => derivedByFile.get(f) === g),
    lazyCheckPairs.map(([f, g]) => `${f}:${g}`).join(','));
  const lazyFilesMatch = stratHtml.match(/const LAZY_FILES = \[([^\]]*)\]/);
  const lazyFileNames = lazyFilesMatch ? [...lazyFilesMatch[1].matchAll(/'([^']+)'/g)].map((m) => m[1]) : [];
  check('遅延束導出: strategic.html LAZY_FILESがLAZY_BUNDLESのファイル名と一致する',
    sameSet(lazyFileNames, derivedFiles.map((f) => f.split('/').pop())),
    lazyFileNames.join(','));
  check('遅延束導出: 遅延ファイルは戦略画面の起動時に無く戦術画面は艦影束のみ読む',
    derivedFiles.every((f) => !pageScripts['strategic.html'].includes(f))
    && sameSet(derivedFiles.filter((f) => pageScripts['index.html'].includes(f)), lazyStrategicOnly),
    derivedFiles.filter((f) => pageScripts['strategic.html'].includes(f)
      || (pageScripts['index.html'].includes(f) && !lazyStrategicOnly.includes(f))).join(','));
  const undefinedGlobals = derivedPairs.filter(([file, globalName]) => !loadOrder.includes(file)
    || typeof globalThis[globalName] !== 'object'
    || !new RegExp(`(?:global|window)\\.${globalName}\\s*=`).test(fs.readFileSync(path.join(root, file), 'utf8')));
  check('遅延束導出: 全遅延ファイルがloadOrderにあり宣言グローバルを定義する',
    undefinedGlobals.length === 0,
    undefinedGlobals.map(([f, g]) => `${f}:${g}`).join(','));
}

// 拠点数の期待値（正本）。拠点拡充時はここだけ更新する（各所の直書き禁止）。
const EXPECTED_BASE_COUNT = 450; // 中国本土第2群15件追加2027-01-01
const api = globalThis.SolomonLogistics;
const world = globalThis.SolomonStrategicWorld;
module.exports = { check, root, fs, path, vm, api, world, loadOrder, apiOverwrites, domStub, EXPECTED_BASE_COUNT,
  pageScripts, flushAnimationFrames, cancelAnimationFrames,
  getFailures: () => failures };
