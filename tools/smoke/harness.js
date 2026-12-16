// PacificWarSimulator スモークテスト
// 実行: node tools/smoke-test.js
// 全モジュール読み込み → 初期状態 → 個別回帰確認 → 240ターン進行 → セーブ往復 を検証する。
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..', '..');
global.window = globalThis;
global.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
global.document = {
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener: () => {},
  createElement: () => ({ style: {}, classList: { add() {}, remove() {} }, appendChild() {} }),
  body: { appendChild() {} }
};
global.addEventListener = () => {};

let failures = 0;
function check(name, cond, detail = '') {
  if (cond) console.log(`  OK  ${name}`);
  else { failures++; console.log(`  NG  ${name} ${detail}`); }
}

const loadOrder = [
  'game/weather.js', 'game/rng.js', 'data/ships.js', 'data/ships-jp.js', 'data/ships-allies.js', 'data/aircraft.js',
  'data/ground.js', 'data/tech-tree.js', 'game/historical-systems.js', 'game/logistics.js', 'game/recon-combat.js',
  'game/tactical-ai.js', 'game/tactical-transition.js', 'game/air-standing-orders.js', 'game/strategic-economy.js', 'game/strategic-stockpile.js', 'game/strategic-trade.js',
  'game/strategic-transport.js', 'game/strategic-ai.js',
  'data/strategic-world.js', 'map/coastline-data.js', 'map/sea-route.js', 'map/map-helpers.js', 'map/geo-data.js', 'map/strategic-map.js', 'map/solomon-map.js',
  'ui/common.js', 'ui/wiki.js', 'ui/weapon-episodes.js', 'ui/weapon-encyclopedia.js', 'ui/air-panel.js', 'ui/tactical-battle.js', 'ui/ship-parametric-art.js', 'ui/tactical-modals.js', 'ui/strategic-modals.js'
];
console.log('[1] モジュール読み込み');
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
  'SolomonStrategicAI', 'SolomonStrategicWorld', 'SolomonStrategicMap', 'SolomonMap', 'SolomonCoastline', 'SolomonSeaRoute',
  'SolomonMapHelpers', 'SolomonGeoData', 'SolomonWeaponEncyclopedia', 'SolomonAirPanel', 'SolomonCommonUI', 'SolomonWiki', 'SolomonTacticalBattle', 'SolomonShipParametricArt', 'SolomonTacticalUI', 'SolomonStrategicUI']) {
  check(`global ${g}`, typeof globalThis[g] === 'object');
}

const api = globalThis.SolomonLogistics;
const world = globalThis.SolomonStrategicWorld;
module.exports = { check, root, fs, path, vm, api, world, loadOrder, apiOverwrites,
  getFailures: () => failures };
