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
  'game/weather.js', 'game/rng.js', 'data/ships.js', 'data/ships-jp.js', 'data/ships-allies.js', 'data/aircraft.js',
  'data/ground.js', 'data/tech-tree.js', 'game/historical-systems.js', 'game/logistics.js', 'game/recon-combat.js',
  'game/tactical-ai.js', 'game/tactical-transition.js', 'game/air-standing-orders.js', 'game/strategic-economy.js', 'game/strategic-stockpile.js', 'game/strategic-trade.js',
  'game/strategic-transport.js', 'game/strategic-ai.js',
  'data/sea-route-nm.js', 'data/strategic-world.js', 'map/coastline-data.js', 'map/sea-route.js', 'map/map-helpers.js', 'map/geo-data.js', 'map/strategic-map.js', 'map/solomon-map.js',
  'ui/common.js', 'ui/wiki.js', 'ui/weapon-art-manifest.js', 'ui/weapon-episodes.js', 'ui/weapon-encyclopedia.js', 'ui/air-panel.js', 'ui/tactical-battle.js', 'ui/ship-parametric-art.js', 'ui/tactical-modals.js', 'ui/strategic-modals.js'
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
const unionPageModules = new Set(Object.values(pageScripts).flat());
const harnessOnly = loadOrder.filter((s) => !unionPageModules.has(s));
check('HTML一致: harnessだけが読むモジュールがない（実ページ未読込への依存検出）',
  harnessOnly.length === 0, harnessOnly.join(','));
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
for (const g of ['SolomonWeather', 'SolomonRng', 'SolomonShips', 'SolomonAircraft', 'SolomonGround', 'SolomonTechTree',
  'SolomonHistorical', 'SolomonLogistics', 'SolomonReconCombat', 'SolomonTacticalAI', 'SolomonTacticalTransition', 'SolomonAirStandingOrders', 'SolomonStrategicEconomy',
  'SolomonStrategicStockpile', 'SolomonStrategicTrade', 'SolomonStrategicTransport',
  'SolomonStrategicAI', 'SolomonSeaRouteNm', 'SolomonStrategicWorld', 'SolomonStrategicMap', 'SolomonMap', 'SolomonCoastline', 'SolomonSeaRoute',
  'SolomonMapHelpers', 'SolomonGeoData', 'SolomonWeaponEncyclopedia', 'SolomonAirPanel', 'SolomonCommonUI', 'SolomonWiki', 'SolomonTacticalBattle', 'SolomonShipParametricArt', 'SolomonTacticalUI', 'SolomonStrategicUI', 'SolomonWeaponEpisodes', 'SolomonWeaponArtManifest']) {
  check(`global ${g}`, typeof globalThis[g] === 'object');
}

const api = globalThis.SolomonLogistics;
const world = globalThis.SolomonStrategicWorld;
module.exports = { check, root, fs, path, vm, api, world, loadOrder, apiOverwrites, domStub,
  pageScripts, flushAnimationFrames, cancelAnimationFrames,
  getFailures: () => failures };
