// PacificWarSimulator スモークテスト
// 実行: node tools/smoke-test.js
// 全モジュール読み込み → 初期状態 → 個別回帰確認 → 240ターン進行 → セーブ往復 を検証する。
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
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
  'data/strategic-world.js', 'map/coastline-data.js', 'map/sea-route.js', 'map/map-helpers.js', 'map/strategic-map.js', 'map/solomon-map.js',
  'ui/common.js', 'ui/wiki.js', 'ui/air-panel.js', 'ui/tactical-battle.js', 'ui/tactical-modals.js', 'ui/strategic-modals.js'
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
  'SolomonMapHelpers', 'SolomonAirPanel', 'SolomonCommonUI', 'SolomonWiki', 'SolomonTacticalBattle', 'SolomonTacticalUI', 'SolomonStrategicUI']) {
  check(`global ${g}`, typeof globalThis[g] === 'object');
}

const api = globalThis.SolomonLogistics;
const world = globalThis.SolomonStrategicWorld;
console.log('[2] 初期状態と回帰確認');

// 海戦移行の回帰用: 通常ロング状態から日米交戦・マリアナ沖近接配置を直接構築する
// （旧「海戦テスト開始」シナリオは破棄済み。本機能の回帰はこの構築で維持する）
function makeNavalEncounterState() {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  st.declaredWars = [{ a: 'JP', b: 'US', year: 1935, month: 1 }];
  if (st.diplomacy.US) st.diplomacy.US.relation = -100;
  const extra = JSON.parse(JSON.stringify(st.fleets.find((f) => f.id === 'us_1935_pacific')));
  extra.id = 'us_encounter_battleships'; extra.name = '米戦艦部隊'; extra.short = '米戦艦部隊';
  st.fleets.push(extra);
  const deploy = (id, lat, lon, mission, stance) => {
    const f = st.fleets.find((x) => x.id === id);
    if (f) Object.assign(f, { lat, lon, dockedBaseId: null, waypoints: [], strategicZoneId: 'zone_marianas', radioSilence: false, mission, stance, ammoPct: 100, waterPct: 100, fuel: f.maxFuel });
  };
  deploy('jp_1935_1st_fleet', 16.5, 144.0, 'decisive', 'aggressive');
  deploy('jp_1935_2nd_fleet', 14.0, 144.2, 'decisive', 'aggressive');
  deploy('jp_1935_3rd_fleet', 15.2, 143.6, 'patrol', 'cautious');
  deploy('us_1935_pacific', 16.0, 147.5, 'patrol', 'cautious');
  deploy('us_encounter_battleships', 14.5, 147.8, 'decisive', 'aggressive');
  deploy('us_1935_asiatic', 15.0, 146.8, 'patrol', 'cautious');
  const saipan = st.bases.find((b) => b.id === 'saipan');
  if (saipan) {
    saipan.airbaseLv = Math.max(saipan.airbaseLv || 0, 3);
    saipan.airUnits = { a2n_90: 18, d1a1_94: 12, h4h_91: 4 };
    globalThis.SolomonAircraft?.initBaseAirUnits?.(saipan);
    saipan.airStandingOrder = { mission: 'recon', bearingDeg: 90, rangeNm: 300, spreadDeg: 60, lineCount: 3, maxLossPct: 30, stats: { sorties: 0, launched: 0, lost: 0 } };
    ['heavyOil', 'diesel', 'avgas', 'ammo', 'food', 'water'].forEach((k) => { if (typeof saipan[k] === 'number') saipan[k] = Math.max(saipan[k], 1500); });
  }
  globalThis.SolomonHistorical?.ensureHistoricalSystems?.(st);
  return st;
}
const state = world.createStrategicScenarioState('long_1935_01_01', 'JP');
check('初期ターン/拠点/艦隊', state.currentTurn === 1 && state.bases.length > 0 && state.fleets.length > 0,
  `turn=${state.currentTurn} bases=${state.bases.length} fleets=${state.fleets.length}`);
for (const id of ['rabaul', 'guadalcanal']) {
  const b = state.bases.find((x) => x.id === id);
  const air = Object.values(b?.airUnits || {}).reduce((a, c) => a + c, 0);
  check(`1935年 ${id} に時代錯誤の航空機がいない`, air === 0, `air=${air}`);
}
// 1935年歴史考証A段階（所有者・時代錯誤機・使えない艦）
{
  const ownerOf = (id) => state.bases.find((x) => x.id === id)?.owner;
  check('仏印はFR所有', ownerOf('hanoi') === 'FR' && ownerOf('saigon') === 'FR');
  check('関東州はJP所有', ownerOf('dalian') === 'JP');
  check('エスピリトゥサントは中立', ownerOf('espiritu_santo') === 'NEUTRAL');
  check('延安は1935年1月時点でCN', ownerOf('yanan') === 'CN');
  const allAir = state.bases.flatMap((b) => Object.keys(b.airUnits || {}));
  check('1935年に九五陸攻・ホークIII・PBY-5がいない',
    !allAir.includes('g2h_95') && !allAir.includes('hawk_3') && !allAir.includes('pby_5'), allAir.join(','));
  const shipNames = state.fleets.flatMap((f) => f.ships.map((sh) => sh.name));
  check('加賀・比叡・最上・三隈は初期艦隊にいない',
    !['加賀', '比叡', '最上', '三隈'].some((n) => shipNames.includes(n)), shipNames.join(','));
  check('大改装中の長門・陸奥・霧島・日向は初期艦隊にいず、扶桑・山城・伊勢・金剛・榛名がいる', !['長門','陸奥','霧島','日向'].some((n)=>shipNames.includes(n)) && ['扶桑','山城','伊勢','金剛','榛名'].every((n)=>shipNames.includes(n)));
  check('加賀・最上・三隈は建造キューにある',
    ['加賀', '最上', '三隈'].every((n) => (state.buildQueue || []).some((q) => q.shipName === n)));
  const freshA = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const sg = freshA.bases.find((x) => x.id === 'singapore');
  check('1935監査: シンガポール航路・工場が破損していない', sg.routes.some((r) => r.to === 'bangkok') && (sg.industry.militaryFactory || 0) === 1 && !(sg.industry.refinery > 0));
  check('1935監査: 加賀キューは1935年6月完成・平海はキュー・オーガスタ在籍',
    freshA.buildQueue.find((q) => q.shipName === '加賀')?.daysLeft === 175
    && freshA.buildQueue.some((q) => q.shipName === '平海')
    && freshA.fleets.flatMap((f) => f.ships.map((sh) => sh.name)).includes('オーガスタ')
    && !freshA.fleets.flatMap((f) => f.ships.map((sh) => sh.name)).includes('平海'));
  check('1935監査: 宋哲元第29軍は張家口・山海関は保安隊',
    !freshA.bases.find((x) => x.id === 'beiping').groundUnits.some((u) => u.owner === 'CN')
    && freshA.bases.find((x) => x.id === 'zhangjiakou').groundUnits.some((u) => u.name.includes('第29軍'))
    && freshA.bases.find((x) => x.id === 'shanhaiguan').groundUnits.every((u) => u.manpower <= 1000));
  check('1935監査: 錦承線は1936年開通、仏印縦貫は北半分既開通・南半分1936年全通',
    freshA.bases.find((x) => x.id === 'jinzhou').landRoutes.find((r) => r.to === 'chengde')?.openedYear === 1936
    && (freshA.bases.find((x) => x.id === 'hanoi').landRoutes.find((r) => r.to === 'da_nang')?.openedYear || 0) <= 1935
    && freshA.bases.find((x) => x.id === 'da_nang').landRoutes.find((r) => r.to === 'saigon')?.openedYear === 1936
    && freshA.bases.find((x) => x.id === 'sapporo').landRoutes.some((r) => r.to === 'muroran'));
  check('1935監査: 外交ペア関係値が初期値と同期し独伊中立',
    globalThis.SolomonHistorical.pair(freshA, 'JP', 'MAN').relation === 80
    && globalThis.SolomonHistorical.pair(freshA, 'JP', 'DE').relation === 0);
  const lanzhou = state.bases.find((x) => x.id === 'lanzhou');
  check('蘭州に玉門油田が稼働していない', !(lanzhou.industry?.oilField > 0));
}
// 1935年監査提案の段階実装（初期戦力・建造キュー・条約・改装・関東軍・カタログ共有）
{
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const names = st.fleets.flatMap((f) => f.ships.map((sh) => sh.name));
  check('提案1: 米戦艦・サラトガと英蘭豪仏タイ艦隊が在籍',
    ['ペンシルベニア', 'サラトガ', 'サフォーク', 'ジャワ', 'オーストラリア', 'ラモット・ピケ', 'ラタナコーシン'].every((n) => names.includes(n)), names.join(','));
  check('提案2: 建造中艦キュー（蒼龍・利根・ヨークタウン・長門改装）',
    ['蒼龍', '利根', '千歳', '鈴谷', '熊野', '神州丸', 'ヨークタウン', 'エンタープライズ', '長門', '陸奥'].every((n) => st.buildQueue.some((q) => q.shipName === n)));
  const hist = globalThis.SolomonHistorical;
  const kure = st.bases.find((b) => b.id === 'kure');
  check('提案3: 条約下は戦艦・重巡を起工不可、蒼龍は例外1隻のみ',
    hist.canStartShipConstruction(st, kure, 'nagato_bb').ok === false
    && hist.canStartShipConstruction(st, kure, 'myoko_ca').ok === false
    && hist.canStartShipConstruction(st, kure, 'soryu_cv').ok === false);
  const st37 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  st37.eraYear = 1937;
  check('提案3: 1937年は条約制限が解ける',
    hist.canStartShipConstruction(st37, st37.bases.find((b) => b.id === 'kure'), 'nagato_bb').ok === true);
  check('提案3: 建造工期が艦種別係数で史実寄り（戦艦700日超）',
    (world.SHIP_BUILD_CATALOG.find((c) => c.classKey === 'nagato_bb')?.buildDays || 0) > 700);
  const kwantung = st.bases.flatMap((b) => b.groundUnits || []).filter((u) => u.name.startsWith('関東軍')).reduce((a, u) => a + u.manpower, 0);
  check('提案6: 関東軍総兵力が史実約40,000名規模', kwantung <= 41000 && kwantung >= 35000, `kwantung=${kwantung}`);
  check('提案7: 内地常備師団・朝鮮第19師団・台湾混成旅団が配備',
    ['home_1div', 'home_2div', 'home_4div', 'home_5div', 'home_12div', 'home_7div', 'korea_19div', 'taiwan_mixed_bde']
      .every((id) => st.bases.some((b) => (b.groundUnits || []).some((u) => u.id.startsWith(id)))));
  const ccpCatalog = world.getAvailableBuildCatalog(st, 'CCP');
  const manCatalog = world.getAvailableBuildCatalog(st, 'MAN');
  check('提案9: 同盟カタログ共有の逆転がなく、満州国軍のみ日本艦級を建造可',
    ccpCatalog.every((c) => c.owner === 'CCP') && manCatalog.some((c) => c.owner === 'JP'));
  const rangoon = st.bases.find((b) => b.id === 'rangoon');
  check('提案12: ビルマ原油（イェナンジャウン油田）が稼働', (rangoon.industry?.oilField || 0) >= 1 && (rangoon.industry?.refinery || 0) >= 1);
  const jpCrude = st.bases.filter((b) => b.owner === 'JP').reduce((a, b) => a + (b.crudeOil || 0), 0);
  const homeCrude = st.bases.filter((b) => b.owner === 'JP' && b.zoneId === 'zone_home_islands').reduce((a, b) => a + (b.crudeOil || 0), 0);
  check('提案11: 初期原油備蓄が本土へ集積し総量維持', jpCrude >= 40000 && homeCrude / Math.max(1, jpCrude) > 0.6, `jp=${jpCrude} home=${homeCrude}`);
  const fuso = st.fleets.flatMap((f) => f.ships).find((sh) => sh.name === '扶桑');
  const akagi = st.fleets.flatMap((f) => f.ships).find((sh) => sh.name === '赤城');
  check('提案13: 年代別艦級（扶桑改装前・榛名は改装後）',
    fuso?.classKey === 'fuso_1935_bb' && st.fleets.flatMap((f) => f.ships).find((sh) => sh.name === '榛名')?.classKey === 'kongo_bb');
  st.eraYear = 1935; st.eraMonth = 11; const refitLogs = [];
  const r1 = hist.applyDecision(st, 'refit_akagi_1935', false, refitLogs);
  check('提案5: 改装見送りは約1年後に再提示', r1.ok && (st.historical.decisionRetryAfter?.refit_akagi_1935 || 0) > (st.currentTurn || 1) + 100);
  st.historical.decisionRetryAfter.refit_akagi_1935 = 0;
  const r2 = hist.applyDecision(st, 'refit_akagi_1935', true, refitLogs);
  check('提案5: 改装受諾で着工（停泊中・540日）', r2.ok && akagi.refitJob?.daysLeft === 540, JSON.stringify(akagi.refitJob));
  const airTypes = globalThis.SolomonAircraft.AIRCRAFT_TYPES;
  check('提案14: 解禁年前倒し是正（F2A-3は1941年・二式水戦は1942年）',
    airTypes.f2a_buffalo.build.minYear === 1941 && airTypes.rufe_2.build.minYear === 1942);
  check('提案14: 米駆逐艦1936〜38年の空白が埋まる',
    ['porter_dd', 'gridley_dd', 'bagley_dd', 'benham_dd'].every((k) => world.SHIP_BUILD_CATALOG.some((c) => c.classKey === k)));
  check('提案10: 石炭貿易枠と品目別禁輸フラグ',
    (world.TRADE_EXPORT_CAPACITY.MAN.coal || 0) > 0 && world.TRADE_PRICES.coal > 0);
}
// 消費システムと初期備蓄（原料は数ヶ月分、維持消費が収支に含まれる）
{
  const jpBases = state.bases.filter((b) => b.owner === 'JP');
  const crude = jpBases.reduce((a, b) => a + (b.crudeOil || 0), 0);
  check('日本の初期原油備蓄が数ヶ月分ある', crude >= 40000, `crude=${crude}`);
  const yokosuka2 = state.bases.find((b) => b.id === 'yokosuka');
  const upkeep = api.getBaseUpkeepConsumption(yokosuka2);
  check('横須賀の維持消費が正の値', upkeep.food > 0 && upkeep.avgas > 0, JSON.stringify(upkeep));
  const bd2 = api.getBaseResourceBreakdown(yokosuka2, state.factions);
  check('収支に維持消費が含まれる', bd2.food.consumed >= upkeep.food && bd2.avgas.consumed >= upkeep.avgas);
}
// 貿易契約（初期契約・交渉上限・輸出余力・毎ターン到着）
{
  check('初期貿易契約がある', (state.tradeContracts || []).length >= 5);
  const capUS = api.getTradeCap(state, 'US', 'crudeOil');
  check('米国原油の輸入上限が正の値', capUS >= 600, `cap=${capUS}`);
  const r1 = api.setTradeContract(state, 'US', 'crudeOil', 100000);
  check('上限を超える交渉は上限で頭打ち', r1.ok && r1.amount === capUS, JSON.stringify(r1));
  api.setTradeContract(state, 'US', 'crudeOil', 600);
  const tokyo = state.bases.find((b) => b.id === 'tokyo');
  const before = tokyo.crudeOil;
  api.processTradeContracts(state, []);
  check('輸入原油が主要港へ到着する', tokyo.crudeOil > before, `before=${before} after=${tokyo.crudeOil}`);
  check('輸出余力の範囲内に収まっている', api.getTradeContractCost(state, 'JP') <= api.getExportCapacity(state, 'JP'),
    `cost=${api.getTradeContractCost(state, 'JP')} cap=${api.getExportCapacity(state, 'JP')}`);
}
// ステップ2第1段階: 輸出プール・屑鉄/工作機械15物資・石炭貿易本格化
{
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  check('15物資化（屑鉄・工作機械を含む）',
    world.RESOURCE_TYPES.length === 15
    && world.RESOURCE_CATEGORIES.flatMap((c) => c.keys).includes('scrapIron')
    && world.RESOURCE_CATEGORIES.flatMap((c) => c.keys).includes('machineTools')
    && st.bases.every((b) => Number.isFinite(b.scrapIron) && Number.isFinite(b.machineTools)
      && Number.isFinite(b.maxStock?.scrapIron) && Number.isFinite(b.maxStock?.machineTools)
      && Number.isFinite(b.prodPerTurn?.scrapIron) && Number.isFinite(b.prodPerTurn?.machineTools)));
  check('初期契約に屑鉄・工作機械・石炭があり輸出枠内',
    ['scrapIron', 'machineTools', 'coal'].every((k) => st.tradeContracts.some((c) => c.resourceKey === k && c.amountPerTurn > 0))
    && api.getTradeContractCost(st, 'JP') <= api.getExportCapacity(st, 'JP'),
    `cost=${api.getTradeContractCost(st, 'JP')} cap=${api.getExportCapacity(st, 'JP')}`);
  const poolUS = api.getTradePoolInfo(st, 'US', 'scrapIron');
  check('輸出プール残量・供給率・価格が取得できる',
    poolUS && poolUS.stock > 0 && poolUS.supplyPerTurn > 0 && poolUS.supplyRate > 0.5 && poolUS.price > 0,
    JSON.stringify(poolUS));
  // プール枯渇で配送が制限され、相手国在庫も消費される
  const stPool = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  api.ensureTradePools(stPool);
  stPool.tradePools.US.scrapIron.stock = 0;
  const usScrapContract = stPool.tradeContracts.find((c) => c.partner === 'US' && c.resourceKey === 'scrapIron');
  usScrapContract.amountPerTurn = 550;
  stPool.tradeContracts = [usScrapContract]; // プール制限だけを分離して見る（輸出枠制限は別回帰）
  const jpScrapBefore = stPool.bases.filter((b) => b.owner === 'JP').reduce((a, b) => a + (b.scrapIron || 0), 0);
  const usScrapBefore = stPool.bases.filter((b) => b.owner === 'US').reduce((a, b) => a + (b.scrapIron || 0), 0);
  api.processTradeContracts(stPool, []);
  const jpScrapAfter = stPool.bases.filter((b) => b.owner === 'JP').reduce((a, b) => a + (b.scrapIron || 0), 0);
  const usScrapAfter = stPool.bases.filter((b) => b.owner === 'US').reduce((a, b) => a + (b.scrapIron || 0), 0);
  check('輸出プール残量で配送が制限される（無限に買えない）',
    stPool.tradePools.US.scrapIron.lastDelivered < 550 && stPool.tradePools.US.scrapIron.lastDelivered <= api.getTradeSupplyPerTurn(stPool, 'US', 'scrapIron')
    && jpScrapAfter - jpScrapBefore <= stPool.tradePools.US.scrapIron.lastDelivered + 1,
    `delivered=${stPool.tradePools.US.scrapIron.lastDelivered} jpDelta=${jpScrapAfter - jpScrapBefore}`);
  check('配送分が相手国在庫からも消費される', usScrapAfter < usScrapBefore,
    `before=${usScrapBefore} after=${usScrapAfter}`);
  // 相手国拠点の占領で供給が細る
  const supplyBefore = api.getTradeSupplyPerTurn(st, 'NL', 'crudeOil');
  const stOcc = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stOcc.bases.filter((b) => b.owner === 'NL').forEach((b) => { b.owner = 'JP'; });
  check('相手国拠点の占領で輸出供給が細る',
    api.getTradeSupplyPerTurn(stOcc, 'NL', 'crudeOil') < supplyBefore,
    `before=${supplyBefore} after=${api.getTradeSupplyPerTurn(stOcc, 'NL', 'crudeOil')}`);
  // 屑鉄は製鉄原料（不足で効率低下）
  const kita = st.bases.find((b) => b.id === 'kitakyushu');
  const bdFull = api.getBaseResourceBreakdown(kita, st.factions);
  const scrapSaved = kita.scrapIron; kita.scrapIron = 0;
  const bdNone = api.getBaseResourceBreakdown(kita, st.factions);
  kita.scrapIron = scrapSaved;
  check('屑鉄が製鉄で消費され、不足で鉄鋼生産が低下する',
    bdFull.scrapIron.consumed > 0 && bdNone.iron.produced < bdFull.iron.produced,
    `full=${JSON.stringify(bdFull.iron)} none=${JSON.stringify(bdNone.iron)}`);
  // 工作機械は工場効率・輸出余力に効く
  const machSaved = kita.machineTools;
  kita.machineTools = 100000;
  const factorFull = api.getMachineToolFactor(kita);
  kita.machineTools = 0;
  const factorNone = api.getMachineToolFactor(kita);
  kita.machineTools = machSaved;
  const exportBefore = api.getExportCapacity(st, 'JP');
  st.bases.filter((b) => b.owner === 'JP').forEach((b) => { b.machineTools = 0; });
  check('工作機械不足で工場効率と輸出余力が低下する',
    factorFull === 1 && factorNone < 0.7 && api.getExportCapacity(st, 'JP') < exportBefore,
    `full=${factorFull} none=${factorNone} export=${exportBefore}->${api.getExportCapacity(st, 'JP')}`);
  // 禁輸フラグの新品目接続
  const stEmb = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const hist = globalThis.SolomonHistorical;
  hist.ensureHistoricalSystems(stEmb);
  stEmb.historical.flags.usMoralEmbargo1938 = true;
  const moralMachine = hist.embargoMultiplier(stEmb, 'US', 'machineTools');
  stEmb.historical.flags.usScrapEmbargo1940 = true;
  check('1938道徳禁輸・1940屑鉄禁輸が新品目へ接続',
    moralMachine < 1 && moralMachine > 0.35
    && hist.embargoMultiplier(stEmb, 'US', 'scrapIron') <= 0.02
    && hist.embargoMultiplier(stEmb, 'US', 'machineTools') <= 0.35
    && api.getTradeCap(stEmb, 'US', 'scrapIron') <= 11,
    `moral=${moralMachine} scrapCap=${api.getTradeCap(stEmb, 'US', 'scrapIron')}`);
  // 石炭貿易の実到着（プール消費・鉄道備蓄・商船燃料）
  const stCoal = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  api.ensureTradePools(stCoal);
  const manPoolBefore = stCoal.tradePools.MAN.coal.stock;
  const railBefore = stCoal.historical.railStock.JP.coal;
  api.processTradeContracts(stCoal, []);
  check('石炭輸入が到着しプール・鉄道備蓄・商船へ接続',
    stCoal.tradePools.MAN.coal.stock < manPoolBefore + api.getTradeSupplyPerTurn(stCoal, 'MAN', 'coal')
    && (stCoal.historical.shipping.JP.lastCoalImport || 0) > 0
    && stCoal.historical.railStock.JP.coal > railBefore,
    `import=${stCoal.historical.shipping.JP.lastCoalImport} rail=${railBefore}->${stCoal.historical.railStock.JP.coal}`);
  // 鉄道自動配分が屑鉄を製鉄拠点へ運ぶ
  const stRail = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const tokyoR = stRail.bases.find((b) => b.id === 'tokyo');
  const sendaiR = stRail.bases.find((b) => b.id === 'sendai');
  tokyoR.scrapIron = 0; sendaiR.scrapIron = 2000;
  globalThis.SolomonStrategicTransport.processRailwayNetworkDistribution(stRail);
  check('鉄道自動配分で屑鉄が製鉄拠点へ流れる', (tokyoR.scrapIron || 0) > 0,
    `tokyo=${tokyoR.scrapIron} sendai=${sendaiR.scrapIron}`);
  // 旧セーブ補完（新品目・プール欠落、saveFormatVersion=2維持）
  const legacy = JSON.parse(api.exportStrategicSaveData(world.createStrategicScenarioState('long_1935_01_01', 'JP')));
  legacy.bases.forEach((b) => { delete b.scrapIron; delete b.machineTools; });
  delete legacy.tradePools;
  const restoredLegacy2 = api.importStrategicSaveData(JSON.stringify(legacy));
  check('旧セーブへ屑鉄・工作機械・輸出プールが補完される',
    restoredLegacy2.saveFormatVersion === 2
    && restoredLegacy2.bases.every((b) => Number.isFinite(b.scrapIron) && Number.isFinite(b.machineTools))
    && api.getTradePoolInfo(restoredLegacy2, 'US', 'scrapIron')?.stock > 0);
}
// 占領ループ（宣戦布告・強襲上陸・地上戦解決）
{
  const st2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const palau = st2.bases.find((b) => b.id === 'palau');
  const fleet = st2.fleets.find((f) => f.owner === 'JP');
  fleet.troopLoad = [{ id: 'test_unit', name: 'テスト上陸隊', owner: 'JP', category: 'infantry', manpower: 3000, orgPct: 100, equipment: {} }];
  fleet.dockedBaseId = null; fleet.lat = palau.lat; fleet.lon = palau.lon;
  const warLogs = [];
  const wr = api.declareWar(st2, 'JP', 'NL', warLogs);
  check('宣戦布告できる', wr.ok && api.isAtWar(st2, 'JP', 'NL'));
  check('宣戦で貿易契約が停止する', st2.tradeContracts.filter((c) => c.partner === 'NL').length > 0 && st2.tradeContracts.filter((c) => c.partner === 'NL').every((c) => c.status === 'suspended'));
  const neutral = st2.bases.find((b) => b.owner === 'NEUTRAL' && b.canLand !== false);
  fleet.lat = neutral.lat; fleet.lon = neutral.lon;
  const lr = globalThis.SolomonShips.executeAmphibiousLanding(fleet, neutral, 'day', 1, st2.factions, null, st2);
  check('中立拠点を上陸占領できる', lr.ok && neutral.owner === 'JP', JSON.stringify(lr.reason || neutral.owner));
  // 地上戦: 優勢な攻撃側が数ターンで占領する（占領は交戦中のみのため宣戦しておく）
  api.declareWar(st2, 'JP', 'CN', []);
  const target = st2.bases.find((b) => b.owner === 'CN');
  target.groundUnits = [
    { id: 'def1', name: '守備隊', owner: 'CN', category: 'infantry', manpower: 800, orgPct: 90, equipment: {} },
    { id: 'att1', name: '攻撃隊', owner: 'JP', category: 'infantry', manpower: 6000, orgPct: 100, equipment: {} }
  ];
  let captured = false;
  for (let i = 0; i < 12 && !captured; i++) {
    api.processStrategicTurn(st2);
    captured = target.owner === 'JP';
  }
  check('地上戦で優勢側が占領する', captured, `owner=${target.owner}`);
}

// 作戦命令型陸戦（砲撃・対抗射撃・逆襲・掩護・占領条件）
{
  const ground = globalThis.SolomonGround;
  const mkBombardState = (withScreen) => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.rngSeed = 987654321;
    globalThis.SolomonRng.setSeed(st.rngSeed);
    const target = st.bases.find((b) => b.id === 'beiping');
    target.fortLevel = 3; target.fortIntegrity = 100; target.minefields = 3;
    target.ammo = 800; target.food = 800; target.cement = 800; target.iron = 800;
    const supply = st.bases.find((b) => b.id === 'chengde');
    supply.owner = 'JP'; supply.ammo = 1000;
    const jpArty = { id: 'jp_arty', name: '日本砲兵隊', owner: 'JP', category: 'artillery', manpower: 1200, orgPct: 100, equipment: { type38_75mm: 36, type91_10cm: 24 } };
    ground.setOperationOrder(jpArty, 'bombard');
    target.groundUnits = [
      { id: 'cn_inf', name: '中国歩兵隊', owner: 'CN', category: 'infantry', manpower: 6000, orgPct: 95, equipment: { type92_hmg: 12 } },
      { id: 'cn_arty', name: '中国砲兵隊', owner: 'CN', category: 'artillery', manpower: 1000, orgPct: 95, equipment: { cn_75mm_field: 24, cn_82mm_mortar: 24 } },
      jpArty
    ];
    if (withScreen) {
      const screen = { id: 'jp_inf', name: '日本歩兵隊', owner: 'JP', category: 'infantry', manpower: 3000, orgPct: 100, equipment: { type92_hmg: 18 } };
      ground.setOperationOrder(screen, 'defense');
      target.groundUnits.push(screen);
    }
    return { st, target, jpArty, supply };
  };

  const unscreened = mkBombardState(false);
  const before = {
    cnMen: unscreened.target.groundUnits.filter((u) => u.owner === 'CN').reduce((a, u) => a + u.manpower, 0),
    jpMen: unscreened.jpArty.manpower,
    resources: unscreened.target.ammo + unscreened.target.food + unscreened.target.cement + unscreened.target.iron,
    fort: unscreened.target.fortLevel * 100 + unscreened.target.fortIntegrity,
    supplyAmmo: unscreened.supply.ammo
  };
  const res = ground.resolveBaseGroundBattle(unscreened.target, unscreened.st, 'JP', 72);
  const afterCnMen = unscreened.target.groundUnits.filter((u) => u.owner === 'CN').reduce((a, u) => a + u.manpower, 0);
  const afterResources = unscreened.target.ammo + unscreened.target.food + unscreened.target.cement + unscreened.target.iron;
  const afterFort = unscreened.target.fortLevel * 100 + unscreened.target.fortIntegrity;
  check('砲撃で敵兵力・要塞・資源を破壊する', afterCnMen < before.cnMen && afterFort < before.fort && afterResources < before.resources,
    `cn ${before.cnMen}->${afterCnMen}, fort ${before.fort}->${afterFort}, res ${before.resources}->${afterResources}`);
  check('砲撃は隣接同盟拠点の弾薬を消費する', unscreened.supply.ammo < before.supplyAmmo);
  check('敵砲兵が対抗射撃する', res.logs.some((l) => l.includes('対抗射撃')) && unscreened.jpArty.manpower < before.jpMen);
  check('掩護不足の砲兵へ敵歩兵が逆襲する', res.logs.some((l) => l.includes('逆襲')));
  check('砲撃だけでは直接戦闘にならず占領もできない', res.logs.some((l) => l.includes('直接戦闘回避')) && unscreened.target.owner === 'CN');

  const screened = mkBombardState(true);
  const screenedRes = ground.resolveBaseGroundBattle(screened.target, screened.st, 'JP', 72);
  check('掩護歩兵がいれば逆襲されない', !screenedRes.logs.some((l) => l.includes('【逆襲】')));
  check('掩護歩兵がいても敵砲兵の対抗射撃はある', screenedRes.logs.some((l) => l.includes('対抗射撃')));

  const empty = mkBombardState(false);
  empty.target.groundUnits = [empty.jpArty];
  ground.resolveBaseGroundBattle(empty.target, empty.st, 'JP', 72);
  check('守備隊不在でも砲兵だけでは占領できない', empty.target.owner === 'CN' && empty.target.groundBattle?.awaitingOccupation === true);
}


// 地形・突破口・予備隊
{
  const ground = globalThis.SolomonGround;
  check('拠点地形が割り当てられる',
    ground.getBattleTerrain({ id: 'beiping' }).key === 'urban'
    && ground.getBattleTerrain({ id: 'xuzhou' }).key === 'plain'
    && ground.getBattleTerrain({ id: 'nanjing' }).key === 'river'
    && ground.getBattleTerrain({ id: 'guadalcanal' }).key === 'jungle');

  const mkBattle = ({ terrain = 'plain', withArtillery = true, withEngineer = false, breakthrough = 0, defenderUnits = null, attackerUnits = null } = {}) => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.rngSeed = 13579;
    globalThis.SolomonRng.setSeed(st.rngSeed);
    const target = st.bases.find((b) => b.id === 'beiping');
    target.battleTerrain = terrain;
    target.fortLevel = 0; target.fortIntegrity = 100; target.minefields = 0;
    target.groundBattle = breakthrough ? { active: true, attackerSide: 'JP', defenderSide: 'CN', breakthrough } : null;
    const supply = st.bases.find((b) => b.id === 'chengde');
    supply.owner = 'JP'; supply.ammo = 1000;
    const jpInf = { id: 'jp_inf_bt', name: '日本歩兵隊', owner: 'JP', category: 'infantry', manpower: 8000, orgPct: 100, equipment: { type92_hmg: 24 } };
    ground.setOperationOrder(jpInf, 'attack');
    const jpUnits = attackerUnits || [jpInf];
    if (!attackerUnits && withArtillery) {
      const jpArty = { id: 'jp_arty_bt', name: '日本砲兵隊', owner: 'JP', category: 'artillery', manpower: 1200, orgPct: 100, equipment: { type38_75mm: 36, type91_10cm: 24 } };
      ground.setOperationOrder(jpArty, 'bombard');
      jpUnits.push(jpArty);
    }
    if (!attackerUnits && withEngineer) {
      const jpEng = { id: 'jp_eng_bt', name: '日本工兵隊', owner: 'JP', category: 'engineer', manpower: 800, orgPct: 100, equipment: { bulldozer: 8, grader: 4 } };
      ground.setOperationOrder(jpEng, 'wait');
      jpUnits.push(jpEng);
    }
    const cnInf = { id: 'cn_inf_bt', name: '中国歩兵隊', owner: 'CN', category: 'infantry', manpower: 6000, orgPct: 95, equipment: { type92_hmg: 12 } };
    const cnArty = { id: 'cn_arty_bt', name: '中国砲兵隊', owner: 'CN', category: 'artillery', manpower: 1000, orgPct: 95, equipment: { cn_75mm_field: 24 } };
    target.groundUnits = [...(defenderUnits || [cnInf, cnArty]), ...jpUnits];
    return { st, target };
  };

  const combined = mkBattle({ terrain: 'plain', withArtillery: true });
  const combinedRes = ground.resolveBaseGroundBattle(combined.target, combined.st, 'JP', 72);
  const infantryOnly = mkBattle({ terrain: 'plain', withArtillery: false });
  const infantryRes = ground.resolveBaseGroundBattle(infantryOnly.target, infantryOnly.st, 'JP', 72);
  const urban = mkBattle({ terrain: 'urban', withArtillery: true });
  const urbanRes = ground.resolveBaseGroundBattle(urban.target, urban.st, 'JP', 72);
  check('砲撃と歩兵攻撃で突破が進む', combinedRes.report.breakthroughAfter > infantryRes.report.breakthroughAfter,
    `combined=${combinedRes.report.breakthroughAfter} infantry=${infantryRes.report.breakthroughAfter}`);
  check('市街は平原より突破しにくい', urbanRes.report.breakthroughAfter < combinedRes.report.breakthroughAfter,
    `urban=${urbanRes.report.breakthroughAfter} plain=${combinedRes.report.breakthroughAfter}`);

  const river = mkBattle({ terrain: 'river', withArtillery: true, withEngineer: false });
  const riverRes = ground.resolveBaseGroundBattle(river.target, river.st, 'JP', 72);
  const riverEng = mkBattle({ terrain: 'river', withArtillery: true, withEngineer: true });
  const riverEngRes = ground.resolveBaseGroundBattle(riverEng.target, riverEng.st, 'JP', 72);
  check('河川では工兵がいると突破しやすい', riverEngRes.report.breakthroughAfter > riverRes.report.breakthroughAfter,
    `eng=${riverEngRes.report.breakthroughAfter} noeng=${riverRes.report.breakthroughAfter}`);

  const jpArtyOnly = { id: 'jp_arty_only', name: '日本砲兵隊', owner: 'JP', category: 'artillery', manpower: 1200, orgPct: 100, equipment: { type38_75mm: 36, type91_10cm: 24 } };
  ground.setOperationOrder(jpArtyOnly, 'bombard');
  const bombardOnly = mkBattle({ terrain: 'plain', breakthrough: 45, attackerUnits: [jpArtyOnly] });
  const bombardOnlyRes = ground.resolveBaseGroundBattle(bombardOnly.target, bombardOnly.st, 'JP', 72);
  check('砲撃だけでは突破口を開けない', bombardOnlyRes.report.breakthroughAfter <= 49,
    `breakthrough=${bombardOnlyRes.report.breakthroughAfter}`);

  const cnFront = { id: 'cn_front', name: '中国前線歩兵隊', owner: 'CN', category: 'infantry', manpower: 4000, orgPct: 95, equipment: { type92_hmg: 12 } };
  const cnReserve = { id: 'cn_reserve', name: '中国予備歩兵隊', owner: 'CN', category: 'infantry', manpower: 2000, orgPct: 100, equipment: { type92_hmg: 8 }, operationOrder: 'defense', operationOrderSource: 'player', reserve: true };
  const reserveBattle = mkBattle({ terrain: 'plain', breakthrough: 55, defenderUnits: [cnFront, cnReserve] });
  const reserveRes = ground.resolveBaseGroundBattle(reserveBattle.target, reserveBattle.st, 'JP', 72);
  check('守備側予備隊が突破時に投入される', reserveRes.report.reserve.some((r) => r.isDefender) && reserveRes.logs.some((l) => l.includes('予備隊投入')),
    JSON.stringify(reserveRes.report.reserve));
  check('予備隊投入後は次ターン指定できない', cnReserve.reserve === false && cnReserve.reserveCooldownUntilTurn >= reserveBattle.st.currentTurn + 1);
}

// AI侵攻（交戦中に揚陸部隊を積んで出撃する）
{
  const st3 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  api.declareWar(st3, 'JP', 'US', []);
  let launched = false;
  for (let i = 0; i < 10 && !launched; i++) {
    api.processStrategicTurn(st3);
    const aiLogs = [];
    globalThis.SolomonStrategicAI.processStrategicAITurn(st3, aiLogs);
    launched = st3.fleets.some((f) => f.aiInvasionTargetId) || aiLogs.some((l) => l.includes('侵攻作戦'));
  }
  check('AIが侵攻作戦を開始する', launched);
}
// シード付き乱数の再現性（同じシード・同じ操作で同じ結果）
{
  const run = () => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.rngSeed = 125756789;
    for (let i = 0; i < 30; i++) { api.processStrategicTurn(st); globalThis.SolomonStrategicAI.processStrategicAITurn(st, []); }
    return JSON.stringify(st.bases.map((b) => [b.owner, Math.round(b.crudeOil || 0), Math.round(b.ammo || 0)]));
  };
  check('同じシードで同じ結果になる', run() === run());
}
// B段階格下げ・都市拠点
{
  const fresh1935 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const truk = fresh1935.bases.find((b) => b.id === 'truk');
  check('トラックは1935年未開発', truk.portLv === 2 && truk.airbaseLv === 0 && !truk.isDockyard);
  const synTotal = fresh1935.bases.filter((b) => ['JP','MAN'].includes(b.owner)).reduce((a,b)=>a+(b.industry.syntheticFuel||0),0);
  const aluTotal = fresh1935.bases.filter((b) => ['JP','MAN'].includes(b.owner)).reduce((a,b)=>a+(b.industry.aluminumSmelter||0),0);
  check('人造石油は撫順1のみ', synTotal === 1, `syn=${synTotal}`);
  check('アルミ精錬は中京1のみ', aluTotal === 1, `alu=${aluTotal}`);
  check('都市拠点が追加されている', ['sapporo','sendai','hiroshima','kagoshima'].every((id)=>state.bases.some((b)=>b.id===id)));
  const tokyo2 = state.bases.find((b) => b.id === 'tokyo');
  check('都市人口が糧食を消費する', tokyo2.population > 0 && api.getBaseUpkeepConsumption(tokyo2).food > 50);
  const r = api.startFacilityConstruction(state, tokyo2, 'syntheticFuel');
  check('人造石油は1937年まで新規建設不可', !r.ok);
}
for (const fn of ['processStrategicTurn', 'getNationalLogisticsSummary', 'ensureStrategicStockpile',
  'getBaseFacilityLimit', 'startFacilityConstruction', 'startDepositSurvey']) {
  check(`api.${fn}`, typeof api[fn] === 'function');
}
// 同盟拠点への艦砲射撃ガード（日本艦隊 → 満州国拠点）
const jpFleet = state.fleets.find((f) => f.owner === 'JP');
const manBase = state.bases.find((b) => b.owner === 'MAN');
if (jpFleet && manBase) {
  const r = globalThis.SolomonShips.bombardBase(jpFleet, manBase, 'day', 1, state.factions);
  check('同盟拠点へ艦砲射撃できない', r.ok === false, JSON.stringify(r));
}
// セメント固有生産が実際に加算される
const yokosuka = state.bases.find((b) => b.id === 'yokosuka');
if (yokosuka) {
  yokosuka.cement = 0;
  const delta = api.getBaseResourceNetDelta(yokosuka, state.factions);
  api.processBaseIndustryAndRefining(state);
  check('セメント生産が表示と実績で一致する方向', yokosuka.cement > 0 && delta.cement > 0,
    `actual=${yokosuka.cement} delta=${delta.cement}`);
}
// resourceCaps がセーブ往復で化けない
const batavia = state.bases.find((b) => b.id === 'batavia');
if (batavia) {
  batavia.resourceCaps = { ...(batavia.resourceCaps || {}), oilField: 16 };
  const back = api.importStrategicSaveData(api.exportStrategicSaveData(state));
  const backBatavia = back.bases.find((b) => b.id === 'batavia');
  check('resourceCaps がセーブ往復で保持される', backBatavia.resourceCaps?.oilField === 16,
    `oilField cap=${backBatavia.resourceCaps?.oilField}`);
  check('savedAt が記録される', typeof back.savedAt === 'string');
}
const kure = state.bases.find((b) => b.id === 'kure');
if (kure && api.getBaseResourceBreakdown) {
  const bd = api.getBaseResourceBreakdown(kure, state.factions);
  const delta = api.getBaseResourceNetDelta(kure, state.factions);
  check('資源収支の分解が純増減と一致する',
    Object.entries(bd).every(([k, row]) => row.produced - row.consumed === row.net && row.net === delta[k]));
  check('呉の鉄鋼は産出と消費の両方が見える', bd.iron.produced > 0 && bd.iron.consumed > 0,
    JSON.stringify(bd.iron));
}
try {
  api.importStrategicSaveData('{}');
  check('破損セーブを弾く', false, '例外が出なかった');
} catch { check('破損セーブを弾く', true); }

// 歴史考証5案（外交・船腹・動員・中国統治・上陸/基地建設）
{
  const hs = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const hist = globalThis.SolomonHistorical;
  check('1935年タイ・仏印・独伊は枢軸固定でない', api.getAllianceKey('TH')==='NEUTRAL' && api.getAllianceKey('FR')==='NEUTRAL' && api.getAllianceKey('DE')==='NEUTRAL');
  check('1935年国共は統一戦線でない', hist.pair(hs,'CN','CCP').alignment==='hostile');
  check('商船・タンカー船腹が1935年水準（貨物約390万・タンカー約20万トン）', hs.historical.shipping.JP.cargo>3000000 && hs.historical.shipping.JP.cargo<4500000 && hs.historical.shipping.JP.tanker>100000 && hs.historical.shipping.JP.tanker<350000);
  check('動員・搭乗員・熟練工がある', hs.historical.mobilization.JP.aircrew>0 && hs.historical.mobilization.JP.skilled>0);
  check('師団テンプレートが割り当てられる', hs.bases.some(b=>(b.groundUnits||[]).some(u=>u.templateLabel && u.templateQuality>0)));
  hs.eraYear=1941; hs.eraMonth=7; const logs=[]; hist.applyDecision(hs,'southern_indochina',true,logs);
  check('南部仏印進駐で石油禁輸になる', hs.historical.embargo.US===4 && api.getTradeCap(hs,'US','crudeOil')===0);
  const kure2=hs.bases.find(b=>b.id==='kure'); kure2.cement=9999;kure2.iron=9999;
  const exp=api.startBaseExpansion(hs,kure2,'port');
  check('港湾拡張工事を開始できる', exp.ok===true || /最大/.test(exp.reason||''), exp.reason||'');
  const fleet=hs.fleets.find(f=>f.owner==='JP'), target=hs.bases.find(b=>b.id==='guam')||hs.bases[0];
  globalThis.SolomonShips.recordSharedLandingPrep(fleet,target,2,hs.currentTurn||1);
  check('上陸準備度が記録され参照できる', globalThis.SolomonShips.getLandingPrepPoints(fleet,target,hs.currentTurn||1)>=1);
  check('1935年国共は同盟扱いにならない', api.isAlliedFaction('CN','CCP')===false);
  const inland=hs.bases.find(b=>b.owner==='JP'&&b.isPort===false); if(inland)check('内陸拠点で港湾拡張できない',api.startBaseExpansion(hs,inland,'port').ok===false);
  hs.historical.shipping.JP.cargo=NaN; hist.ensureHistoricalSystems(hs); check('壊れた船腹数値を正規化する',Number.isFinite(hs.historical.shipping.JP.cargo));
  const beforeCrude=hs.bases.filter(b=>b.owner==='JP').reduce((a,b)=>a+(b.crudeOil||0),0); api.processTradeContracts(hs,[]); const afterCrude=hs.bases.filter(b=>b.owner==='JP').reduce((a,b)=>a+(b.crudeOil||0),0); check('禁輸後は既存契約も配送されない',afterCrude<=beforeCrude+1);
  const seaPts=[[38.9,121.6],...globalThis.SolomonSeaRoute.buildSeaWaypoints([38.9,121.6],[33.9,130.9])];
  check('海上輸送航路が陸地を横切らない',seaPts.every((pt,i)=>i===0||!globalThis.SolomonSeaRoute.segmentCrossesLand(seaPts[i-1],pt)));
  check('鉄道に海岸沿い経由点がある',globalThis.SolomonStrategicWorld.STRATEGIC_RAILWAYS.find(r=>r.from==='maizuru'&&r.to==='kanazawa')?.via.length>=3);
  const railBase=hs.bases.find(b=>b.id==='nanjing');railBase.owner='JP';railBase.cement=100;railBase.iron=100;railBase.groundUnits=[{id:'eng1',name:'工兵隊',owner:'JP',category:'engineer',manpower:800,orgPct:100,equipment:{}}];
  const choke=railBase.landRoutes.find(lr=>lr.chokepoint);const dem=hist.demolishRailway(hs,'nanjing',choke.railwayId);
  check('要衝区間を破壊して不通にできる',dem.ok&&hist.railwayCondition(hs,choke.railwayId)===0);
  hist.setRailwayRepairPriority(hs,choke.railwayId);hist.processHistoricalSystems(hs,{year:1935,month:2},[]);check('工兵が鉄道を復旧する',hist.railwayCondition(hs,choke.railwayId)>=22);
  const oldRoute=railBase.landRoutes[0];delete oldRoute.railwayId;delete oldRoute.chokepoint;hist.ensureRailways(hs);check('旧セーブの陸路へ鉄道IDを補完する',Boolean(oldRoute.railwayId));
  const beforeRail=hist.railwayCondition(hs,choke.railwayId);hist.damageRailwaysByBombardment(hs,railBase,300,1);check('砲撃で鉄道状態が悪化する',hist.railwayCondition(hs,choke.railwayId)<beforeRail);
  hist.ensureRailways(hs);hs.historical.railways[choke.railwayId].condition=100;
  const capMilitary=hist.effectiveRailCapacity(hs,choke,'JP');hist.setRailPriority(hs,'JP','civilian');const capCivilian=hist.effectiveRailCapacity(hs,choke,'JP');
  check('鉄道優先で輸送容量が変わる',capMilitary>capCivilian,`${capMilitary}/${capCivilian}`);
  hist.setRailPriority(hs,'JP','military');const granted1=hist.reserveRailCapacity(hs,choke.railwayId,99999,'JP',999);const granted2=hist.reserveRailCapacity(hs,choke.railwayId,100,'JP',999);
  check('路線容量を超えて予約できない',granted1===capMilitary&&granted2===0,`${granted1}/${granted2}`);
  hs.historical.railStock.JP.coal=NaN;hist.ensureHistoricalSystems(hs);check('壊れた石炭備蓄を正規化する',Number.isFinite(hs.historical.railStock.JP.coal));
  const tokyo=hs.bases.find(b=>b.id==='tokyo'),sendai=hs.bases.find(b=>b.id==='sendai');
  const sapporo=hs.bases.find(b=>b.id==='sapporo'),ominato=hs.bases.find(b=>b.id==='ominato');
  sapporo.cement=9999;sapporo.iron=9999;sapporo.groundUnits.push({id:'eng_test',owner:'JP',name:'工兵隊',category:'engineer',manpower:1000,orgPct:100,equipment:{}});
  const seaLine=hist.startRailwayConstruction(hs,'sapporo','newRail','ominato');
  check('青函海峡の新線鉄道は理由付きで拒否される',!seaLine.ok&&/海峡/.test(seaLine.reason||''),seaLine.reason||'');
  const newLine=hist.startRailwayConstruction(hs,'sapporo','newRoad','ominato');
  check('青函連絡船・港湾整備（公路扱い）は開始できる',newLine.ok,newLine.reason||'');
  if(newLine.ok){hist.completeRailwayConstruction(hs,newLine.job,[],'JP');check('新線完成で陸路が追加される',sapporo.landRoutes.some(lr=>lr.to==='ominato')&&ominato.landRoutes.some(lr=>lr.to==='sapporo'));}
  hs.facilityQueue=hs.facilityQueue.filter(q=>q.kind!=='railwayConstruction');const narrow=tokyo.landRoutes.find(lr=>lr.gauge==='narrow'&&lr.kind==='railway');
  const regauge=narrow?hist.startRailwayConstruction(hs,'tokyo','regauge',narrow.railwayId):{ok:false,reason:'対象なし'};
  check('改軌工事を開始できる',regauge.ok,regauge.reason||'');
  if(regauge.ok){hist.completeRailwayConstruction(hs,regauge.job,[],'JP');check('改軌で標準軌になる',hs.historical.railways[narrow.railwayId].gauge==='standard');}
  check('新線をID参照しても容量がある',hist.effectiveRailCapacity(hs,'sapporo|ominato','JP')>0||hist.effectiveRailCapacity(hs,'ominato|sapporo','JP')>0);
  check('初期鉄道工兵が配備されている',tokyo.groundUnits.some(u=>u.category==='engineer'&&u.manpower>=500));
  hist.reserveRailCapacity(hs,narrow.railwayId,10,'JP',1000);hist.reserveRailCapacity(hs,narrow.railwayId,10,'JP',1001);
  const beforeManpower=hs.historical.mobilization.JP.manpower;const form=hist.startUnitFormation(hs,'tokyo','signals');
  check('支援兵科を編成開始できる',form.ok&&hs.historical.mobilization.JP.manpower===beforeManpower-300,form.reason||'');
  if(form.ok){hist.completeUnitFormation(hs,form.job,[],'JP');check('編成完了で通信隊が現れる',tokyo.groundUnits.some(u=>u.category==='signals'));}
  check('容量予約はターンごとに保持される',hist.railRemainingCapacity(hs,narrow.railwayId,'JP',1000)<hist.effectiveRailCapacity(hs,narrow.railwayId,'JP'));
}


// 航空常設命令（索敵・基地空爆・艦隊攻撃トリガー・防空・対潜・損耗中止・セーブ）
{
  const so = globalThis.SolomonAirStandingOrders;
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  st.declaredWars = [{ a: 'JP', b: 'US' }];
  const yoko = st.bases.find((b) => b.id === 'yokosuka');
  check('常設命令モジュールが読み込まれる', Boolean(so?.processStandingOrdersHour && so.MISSIONS.airDefense));
  // 索敵: 設定→ターン進行→自動発進→帰投
  so.setStandingOrder(yoko, { mission: 'recon', bearingDeg: 90, rangeNm: 200, spreadDeg: 60, lineCount: 2, maxLossPct: 0 });
  const r1 = api.processStrategicTurn(st);
  check('常設命令・索敵が自動発進する', r1.logs.some((l) => l.includes('常設命令・索敵発進')), r1.logs.filter((l) => l.includes('常設')).join(' / '));
  check('常設命令の出撃統計が記録される', yoko.airStandingOrder.stats.sorties >= 1 && yoko.airStandingOrder.stats.launched >= 2,
    JSON.stringify(yoko.airStandingOrder.stats));
  // セーブ往復で常設命令が残る
  const restoredSo = api.importStrategicSaveData(api.exportStrategicSaveData(st));
  check('セーブ往復で常設命令が保持される',
    restoredSo.bases.find((b) => b.id === 'yokosuka')?.airStandingOrder?.mission === 'recon');
  // 敵基地空爆: 近傍の敵基地へ毎日攻撃
  const enemyBase = st.bases.find((b) => b.id === 'guam') || st.bases.find((b) => b.owner === 'US');
  enemyBase.owner = 'US'; enemyBase.lat = yoko.lat + 1.5; enemyBase.lon = yoko.lon + 1.5;
  so.setStandingOrder(yoko, { mission: 'baseStrike', targetBaseId: enemyBase.id, baseTargetMode: 'airfield', ordnance: 'bomb', bombType: 'gp', maxLossPct: 0 });
  const r2 = api.processStrategicTurn(st);
  check('常設命令・敵基地空爆が自動発進する', r2.logs.some((l) => l.includes('常設命令・敵基地空爆発進')),
    r2.logs.filter((l) => l.includes('常設')).join(' / '));
  // 防空戦闘: 接近中の敵攻撃隊へ緊急発進迎撃
  so.setStandingOrder(yoko, { mission: 'airDefense', maxLossPct: 0 });
  globalThis.SolomonAircraft.ensureUnitOrdnance('base', yoko).capRatio = 0.5;
  const raid = { id: 'test_raid', name: '敵攻撃隊', shortName: '敵攻撃', owner: 'US', mission: 'strike', status: 'outbound',
    originType: 'base', originId: enemyBase.id, lat: yoko.lat + 0.5, lon: yoko.lon, prevLat: yoko.lat + 0.5, prevLon: yoko.lon,
    targetLat: yoko.lat, targetLon: yoko.lon, targetBaseId: 'yokosuka', targetFleetId: null, speedKt: 150, maxRangeNm: 400, flownNm: 0,
    squadrons: { sbd_3: 12, f4f_4: 6 } };
  st.airFlights = [raid];
  const defLogs = so.processStandingOrdersHour(st, { hour: 10, phase: 'day', hourTurn: 9999, playerSide: 'JP', year: 1935, month: 1, firstHour: false });
  check('防空戦闘が緊急発進迎撃する', defLogs.some((l) => l.includes('防空戦闘')) && Boolean(raid.scrambledBy?.yokosuka),
    defLogs.join(' / '));
  st.airFlights = [];
  // 対潜哨戒: 自動発進
  so.setStandingOrder(yoko, { mission: 'asw', bearingDeg: 90, rangeNm: 200, spreadDeg: 60, lineCount: 2, maxLossPct: 0 });
  const r3 = api.processStrategicTurn(st);
  check('常設命令・対潜哨戒が自動発進する', r3.logs.some((l) => l.includes('常設命令・対潜哨戒発進')),
    r3.logs.filter((l) => l.includes('常設')).join(' / '));
  // 敵艦隊攻撃: 接触トリガーで準備→発進
  const cvFleet = st.fleets.find((f) => f.owner === 'JP' && (f.ships || []).some((sh) => !sh.sunk && globalThis.SolomonShips.SHIP_CLASSES[sh.classKey]?.role === 'CV'));
  const usFleet = st.fleets.find((f) => f.owner === 'US' && (f.ships || []).some((sh) => !sh.sunk));
  if (cvFleet && usFleet) {
    cvFleet.radioSilence = false;
    usFleet.lat = cvFleet.lat + 1.2; usFleet.lon = cvFleet.lon + 1.2; usFleet.dockedBaseId = null;
    usFleet.intel = usFleet.intel || {}; usFleet.intel.JP = { ...(usFleet.intel.JP || {}), visible: true, everSpotted: true };
    so.setStandingOrder(cvFleet, { mission: 'fleetStrike', ordnance: 'torpedo', bombType: 'gp', maxLossPct: 0 });
    const r4 = api.processStrategicTurn(st);
    check('常設命令・敵艦隊攻撃が接触で実際に発進する（準備だけでは不合格）',
      r4.logs.some((l) => l.includes('敵艦隊攻撃発進')),
      r4.logs.filter((l) => l.includes('常設')).join(' / '));
  } else check('常設命令・敵艦隊攻撃が接触で発進する', false, '空母艦隊または米艦隊なし');
  // 損耗率上限で自動中止
  so.setStandingOrder(yoko, { mission: 'baseStrike', targetBaseId: enemyBase.id, maxLossPct: 30 });
  yoko.airStandingOrder.stats = { sorties: 1, launched: 10, lost: 3 };
  const cancelLogs = so.reconcileStandingFlights(st,
    [{ id: 'gone1', standingOrder: true, standingMission: 'baseStrike', originId: 'yokosuka', launchedCount: 1, returnedCount: 0 }],
    { hourTurn: 10000, playerSide: 'JP' });
  check('損耗率上限で常設命令が自動中止される', !yoko.airStandingOrder && cancelLogs.some((l) => l.includes('自動中止')),
    cancelLogs.join(' / '));
}

// 偵察ドクトリン進化（技術×戦訓・二段索敵・夜間索敵・陣営差）
{
  const tt2 = globalThis.SolomonTechTree, air2 = globalThis.SolomonAircraft;
  const st = makeNavalEncounterState();
  const jpF = st.factions.JP, usF = st.factions.US;
  tt2.ensureFactionProgression(jpF, 'JP', 1935); tt2.ensureFactionProgression(usF, 'US', 1935);
  check('偵察ドクトリン初期段階と陣営差', jpF.reconDoctrine.stage === 1 && jpF.reconDoctrine.floatplaneSearch
    && usF.reconDoctrine.maxLinesBonus >= 1 && !jpF.reconDoctrine.twoStageSearch,
    JSON.stringify({ jp: jpF.reconDoctrine, us: usF.reconDoctrine }));
  // 戦訓ポイントで二段索敵まで解放（実戦ポイント消費経路）
  jpF.doctrinePoints = 200;
  const u1 = tt2.unlockDoctrineByPlayer(jpF, 'JP', 'jp_doc_floatplane_search', 1935);
  const u2 = tt2.unlockDoctrineByPlayer(jpF, 'JP', 'jp_doc_two_stage_search', 1938);
  check('戦訓で二段索敵が解放される', u1.ok && u2.ok && jpF.reconDoctrine.twoStageSearch && jpF.reconDoctrine.stage >= 2,
    `${u1.reason || ''} ${u2.reason || ''}`);
  // 二段索敵発進: 総機数は設定線数の中で配分し、第二波は近距離・少数で2時間遅れ
  const saipan = st.bases.find((b) => b.id === 'saipan');
  const capR = air2.getReconCapability('base', saipan, 3, st.factions);
  const resR = air2.launchReconSector('base', saipan, { bearingDeg: 90, rangeNm: 200, spreadDeg: 60, lineCount: 3, twoStage: true }, 'day', st.factions);
  check('二段索敵は総機数を配分し第二波が近距離・少数', resR.ok && resR.flights.length === 3 && resR.totalLines === 3
    && resR.actualLines === 2 && resR.secondWaveLines === 1 && resR.secondRangeNm === 100
    && resR.flights.filter((fl) => fl.twoStageWave === 2).every((fl) => fl.delayTurns === 2 && fl.sectorRangeNm === 100),
    resR.ok ? `flights=${resR.flights.length} first=${resR.actualLines} second=${resR.secondWaveLines} secondRange=${resR.secondRangeNm}` : resR.reason);
  const resR1 = air2.launchReconSector('base', saipan, { bearingDeg: 90, rangeNm: 200, spreadDeg: 60, lineCount: 1, twoStage: true }, 'day', st.factions);
  check('二段索敵は1機では分割しない', resR1.ok && resR1.flights.length === 1 && resR1.secondWaveLines === 0,
    resR1.ok ? `flights=${resR1.flights.length}` : resR1.reason);
  // 技術で夜間索敵・情報集約
  jpF.unlockedTechs.push('jp_sci_airborne_radar', 'jp_sci_recon_info_center');
  tt2.recalculateFactionModifiers(jpF, 'JP');
  check('電探・情報集約で偵察段階が進む', jpF.reconDoctrine.nightRecon && jpF.reconDoctrine.contactDetailBonus >= 1
    && jpF.reconDoctrine.stage >= 3 && jpF.reconDoctrine.lastContactTurns >= 8,
    JSON.stringify(jpF.reconDoctrine));
  const nightRes = air2.launchReconSector('base', saipan, { bearingDeg: 90, rangeNm: 150, spreadDeg: 30, lineCount: 1 }, 'night', st.factions);
  check('夜間索敵が発進できる', nightRes.ok, nightRes.reason || '');
  // セーブ往復で解放状態が保持される
  const restoredRd = api.importStrategicSaveData(api.exportStrategicSaveData(st));
  tt2.ensureFactionProgression(restoredRd.factions.JP, 'JP', 1935);
  check('セーブ往復で偵察ドクトリンが保持される',
    restoredRd.factions.JP.reconDoctrine.twoStageSearch && restoredRd.factions.JP.reconDoctrine.nightRecon);
}

// 戦術マップ移行（距離クラスタ検出・複数艦隊同一戦闘・委任解決・作戦報告・書き戻し・順次選択）
{
  const tt = globalThis.SolomonTacticalTransition;
  check('戦術移行モジュールが読み込まれる', Boolean(tt?.detectEncounters && tt.resolveDelegated && tt.extractEncounter));
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  st.declaredWars = [{ a: 'JP', b: 'US' }];
  st.eraYear = 1942; st.eraMonth = 8;
  const jpFleets = st.fleets.filter((f) => f.owner === 'JP' && f.type !== 'TP' && (f.ships || []).some((sh) => !sh.sunk)).slice(0, 3);
  const usFleets = st.fleets.filter((f) => f.owner === 'US' && f.type !== 'TP' && (f.ships || []).some((sh) => !sh.sunk)).slice(0, 2);
  // 日本3部隊・米2部隊を近接配置 → ひとつの戦闘になる
  jpFleets.forEach((f, i) => { f.dockedBaseId = null; f.lat = 20 + i * 0.4; f.lon = 144 + i * 0.4; f.waypoints = []; });
  usFleets.forEach((f, i) => { f.dockedBaseId = null; f.lat = 21 + i * 0.4; f.lon = 145 + i * 0.4; f.waypoints = []; });
  // 遠方にもう1件（順次選択の対象）
  const jpFar = st.fleets.find((f) => f.owner === 'JP' && f.type !== 'TP' && !jpFleets.includes(f) && (f.ships || []).some((sh) => !sh.sunk));
  const usFar = JSON.parse(JSON.stringify(usFleets[0])); usFar.id = 'us_far_test'; usFar.short = '米遠方部隊'; st.fleets.push(usFar);
  if (jpFar && usFar) {
    jpFar.dockedBaseId = null; jpFar.lat = -8; jpFar.lon = 158; jpFar.waypoints = [];
    usFar.dockedBaseId = null; usFar.lat = -7; usFar.lon = 159; usFar.waypoints = [];
  }
  const encs = tt.detectEncounters(st);
  const main = encs.find((e) => jpFleets.every((f) => e.fleetIds.includes(f.id)));
  check('複数艦隊がひとつの戦闘にまとまる', Boolean(main) && usFleets.every((f) => main.fleetIds.includes(f.id)),
    encs.map((e) => `${e.battleName}:${e.fleetIds.length}`).join(' / '));
  check('複数海戦が順次選択用に複数検出される', encs.length >= 2 && encs.every((e) => e.involvesPlayer),
    `encs=${encs.length}`);
  // 戦術抽出: 実位置・72ターン・基地航空・増援予定
  const tac = tt.extractEncounter(st, main);
  check('戦術状態が72ターン・実位置で抽出される',
    tac.maxTurn === 72 && tac.tacticalCenter && tac.fleets.length === main.fleetIds.length
    && Math.abs(tac.fleets[0].lat - jpFleets[0].lat) < 0.01,
    `fleets=${tac.fleets.length} bases=${tac.bases.length} reinf=${tac.pendingReinforcements.length}`);
  // 増援合流
  tac.currentTurn = 72;
  const reinfLogs = tt.spawnDueReinforcements(tac);
  check('増援が到着時刻に合流する', tac.pendingReinforcements.length === 0, reinfLogs.join(' / '));
  // 委任解決→作戦報告→書き戻し
  st.pendingEncounters = encs;
  const res = tt.resolveDelegated(st, main);
  check('委任解決で作戦報告が生成される', res.ok && Boolean(res.report?.battleName) && Boolean(res.report?.phases)
    && Array.isArray(res.report?.shipRows) && Boolean(res.report?.summary),
    res.report ? `${res.report.battleName} ${res.report.verdict} rows=${res.report.shipRows.length}` : 'no report');
  // 被弾内訳は damageLedger の厳密記録から出る（ログ推定ではない）
  const ledgerRows = res.report?.shipRows || [];
  check('作戦報告の被弾内訳が厳密記録から出る',
    ledgerRows.length > 0 && ledgerRows.every((r) => r.hits && r.damageBy
      && Object.values(r.hits).some((v) => v > 0) || Object.values(r.damageBy || {}).some((v) => v > 0)),
    JSON.stringify(ledgerRows.slice(0, 3).map((r) => ({ name: r.name, hits: r.hits, verdict: r.verdict }))));
  check('沈没艦の被弾内訳が全0にならない',
    ledgerRows.filter((r) => r.verdict === '沈没').every((r) =>
      Object.values(r.hits).some((v) => v > 0) || Object.values(r.damageBy).some((v) => v > 0)),
    JSON.stringify(ledgerRows.filter((r) => r.verdict === '沈没').map((r) => ({ name: r.name, hits: r.hits }))));
  check('委任後に当該海戦だけ選択待ちから消える（順次選択）',
    !st.pendingEncounters.some((e) => e.id === main.id) && st.pendingEncounters.length === encs.length - 1,
    `pending=${st.pendingEncounters.length}`);
  check('書き戻し後も艦隊状態が壊れていない',
    st.fleets.every((f) => Number.isFinite(f.lat) && Number.isFinite(f.lon) && (f.ships || []).every((sh) => !sh.sunk)),
    `fleets=${st.fleets.length}`);
  // 指揮経路: 抽出→数ターン→書き戻し
  const next = st.pendingEncounters[0];
  if (next) {
    const tac2 = tt.extractEncounter(st, next);
    tac2.currentTurn = 5;
    const sync = tt.applyOutcome(st, tac2);
    check('指揮経路の書き戻しで残り海戦が消える', sync.survivingCount > 0 && st.pendingEncounters.length === 0,
      JSON.stringify(sync));
  } else check('指揮経路の書き戻しで残り海戦が消える', false, '次の海戦なし');
  // セーブ往復（pendingEncounters / battleReports）
  const restored = api.importStrategicSaveData(api.exportStrategicSaveData(st));
  check('セーブ往復で作戦報告が保持される', Array.isArray(restored.battleReports) && restored.battleReports.length >= 1);
  // 動的戦闘の離脱海域（ソロモン固定でなく接触点近傍・半径110nmで陣営別生成）
  check('動的戦闘の離脱海域が接触点近傍に陣営別生成される',
    Array.isArray(tac.withdrawalZones) && tac.withdrawalZones.length >= 2
    && tac.withdrawalZones.every((z) => z.radiusNm >= 100
      && api.calcNauticalMiles(main.lat, main.lon, z.lat, z.lon) <= 750)
    && tac.withdrawalZones.some((z) => z.owner === 'JP') && tac.withdrawalZones.some((z) => z.owner === 'US'),
    JSON.stringify(tac.withdrawalZones));
  // 動的マップの陸地判定
  const smap = globalThis.SolomonMap;
  smap.setTacticalArea(35.5, 139.8);
  check('戦術マップ表示範囲が拡大されている（1600x1100nm）',
    smap.getTacticalSpanNm?.().widthNm >= 1600 && smap.getTacticalSpanNm?.().heightNm >= 1100,
    JSON.stringify(smap.getTacticalSpanNm?.()));
  check('動的マップで陸地判定できる', Boolean(smap.isPointOnLand(35.7, 139.7, [])) && !smap.isPointOnLand(34.0, 140.5, []),
    `land=${smap.isPointOnLand(35.7, 139.7, [])} sea=${smap.isPointOnLand(34.0, 140.5, [])}`);
}

// 海戦移行の開始条件（通常ロングから構築した対米交戦・マリアナ沖配置・1ターンで海戦検出）
{
  const tt = globalThis.SolomonTacticalTransition;
  check('破棄済み海戦テストシナリオが選択肢にない', !world.STRATEGIC_SCENARIOS.some((sc) => sc.id === 'long_1935_battle_test'));
  const st = makeNavalEncounterState();
  check('構築状態は対米交戦状態', api.areFactionsAtWar('JP', 'US', st.eraYear, st.eraMonth)
    && (st.declaredWars || []).some((w) => w.a === 'JP' && w.b === 'US'));
  const enc0 = tt.detectEncounters(st);
  check('開始直後に日米複数部隊が1戦闘にまとまる',
    enc0.length === 1 && enc0[0].fleetIds.length >= 6 && enc0[0].baseIds.includes('saipan'),
    enc0.map((e) => `${e.battleName}:${e.fleetIds.length} bases=${e.baseIds.join(',')}`).join(' / '));
  const res = api.processStrategicTurn(st);
  globalThis.SolomonStrategicAI.processStrategicAITurn(st, []);
  check('3日進めると指揮/委任選択待ちになる',
    (res.pendingEncounters || []).length >= 1 && res.pendingEncounters[0].involvesPlayer
    && st.fleets.every((f) => Number.isFinite(f.lat) && Number.isFinite(f.lon)),
    `pending=${(res.pendingEncounters || []).length}`);
  const restoredBt = api.importStrategicSaveData(api.exportStrategicSaveData(st));
  check('セーブ往復でシナリオと選択待ちが保持される',
    restoredBt.scenarioId === 'long_1935_01_01' && (restoredBt.pendingEncounters || []).length >= 1);
  const legacySave = JSON.parse(api.exportStrategicSaveData(st));
  legacySave.scenarioId = 'long_1935_battle_test';
  const restoredLegacy = api.importStrategicSaveData(JSON.stringify(legacySave));
  check('破棄済みシナリオの旧セーブは通常ロングとして読み込める',
    restoredLegacy.scenarioId === 'long_1935_01_01' && restoredLegacy.bases.length > 0 && restoredLegacy.fleets.length > 0);
  const tacHandoff = tt.extractEncounter(st, enc0[0]);
  check('指揮経路へ宣戦・外交状態が引き継がれる',
    (tacHandoff.declaredWars || []).some((w) => w.a === 'JP' && w.b === 'US') && Boolean(tacHandoff.historical)
    && api.areFactionsAtWar('JP', 'US', tacHandoff.eraYear, tacHandoff.eraMonth));
  check('仏印の陣営名が表示される', api.ownerLabel('FR') === '仏印軍', api.ownerLabel('FR'));
  const soNorm = globalThis.SolomonAirStandingOrders.normalizeOrder({ mission: 'airDefense' });
  check('常設命令の開き角がNaNにならない', Number.isFinite(soNorm.spreadDeg), String(soNorm.spreadDeg));
  const normal = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  check('通常1935年開始は平時で海戦検出なし',
    (normal.declaredWars || []).length === 0 && tt.detectEncounters(normal).length === 0);
}

// 監査修正の回帰（負経度・委任/指揮ループ・時刻換算・書き戻し・報告・未解決海戦）
{
  const tt = globalThis.SolomonTacticalTransition, so = globalThis.SolomonAirStandingOrders;
  const smap = globalThis.SolomonMap;
  // 1. 負経度（真珠湾）と日付変更線跨ぎの陸地判定
  smap.setTacticalArea(21.35, -157.95);
  check('真珠湾中心で陸地判定できる', Boolean(smap.isPointOnLand(21.5, -158.0, [])) && !smap.isPointOnLand(20.5, -157.0, []),
    `land=${smap.isPointOnLand(21.5, -158.0, [])} sea=${smap.isPointOnLand(20.5, -157.0, [])}`);
  check('真珠湾で進路の陸地接触を検出できる',
    smap.checkRouteLandCollision([[21.5, -158.4], [21.5, -157.6]], []).hasCollision);
  smap.setTacticalArea(65, -179);
  check('日付変更線跨ぎで両岸の陸地判定ができる',
    Boolean(smap.isPointOnLand(66, 179.5, [])) && Boolean(smap.isPointOnLand(64.8, -162, [])) && !smap.isPointOnLand(62, -175, []));
  check('経度ラベルが西経表示になる', fs.readFileSync(path.join(root, 'map/solomon-map.js'), 'utf8').includes("'W'"));

  // 8. 未解決海戦はターン進行で消えない
  const stPending = makeNavalEncounterState();
  api.processStrategicTurn(stPending);
  const pendingId = stPending.pendingEncounters[0]?.id;
  api.processStrategicTurn(stPending);
  check('未解決海戦がターン進行後も保持される',
    stPending.pendingEncounters.length >= 1 && stPending.pendingEncounters.some((e) => e.id === pendingId),
    `pending=${stPending.pendingEncounters.length}`);

  // 2/3/4. 委任ループの常設命令・兵装転換・索敵と時刻換算
  const st = makeNavalEncounterState();
  api.processStrategicTurn(st);
  const enc = st.pendingEncounters[0];
  const saipan = st.bases.find((b) => b.id === 'saipan');
  so.setStandingOrder(saipan, { mission: 'recon', bearingDeg: 90, rangeNm: 200, spreadDeg: 60, lineCount: 2, maxLossPct: 0 });
  saipan.airStandingOrder.cooldownUntilHour = st.currentTurn * 72 + 10;
  saipan.aiLastReconTurn = st.currentTurn * 72 + 3;
  const jpFleet = st.fleets.find((f) => enc.fleetIds.includes(f.id) && f.owner === 'JP');
  jpFleet.ordnanceState = { mode: 'torpedo', rearmTurnsLeft: 2, capRatio: 0.5 };
  jpFleet.intel = jpFleet.intel || {};
  jpFleet.intel.US = { ...(jpFleet.intel.US || {}), lastTurn: st.currentTurn * 72 + 5 };
  const tac = tt.extractEncounter(st, enc);
  const tacSaipan = tac.bases.find((b) => b.id === 'saipan');
  check('抽出時に常設命令・AI時刻が戦術時刻へ換算される',
    tacSaipan.airStandingOrder.cooldownUntilHour === 10 && tacSaipan.aiLastReconTurn === 3
    && tac.fleets.find((f) => f.id === jpFleet.id).intel.US.lastTurn === 5,
    `cooldown=${tacSaipan.airStandingOrder.cooldownUntilHour} ai=${tacSaipan.aiLastReconTurn}`);
  const del = tt.resolveDelegated(st, enc);
  const saipanAfter = st.bases.find((b) => b.id === 'saipan');
  check('委任解決で常設命令が実行される', (saipanAfter.airStandingOrder?.stats?.sorties || 0) >= 1,
    JSON.stringify(saipanAfter.airStandingOrder?.stats));
  check('委任解決で兵装転換が進む', (st.fleets.find((f) => f.id === jpFleet.id)?.ordnanceState?.rearmTurnsLeft || 0) === 0);
  check('書き戻し時に常設命令時刻が戦略時刻へ逆換算される',
    saipanAfter.airStandingOrder.cooldownUntilHour === st.currentTurn * 72 + 10,
    `cooldown=${saipanAfter.airStandingOrder.cooldownUntilHour} turn=${st.currentTurn}`);
  check('委任解決で作戦報告と艦隊状態が壊れていない',
    del.ok && st.fleets.every((f) => Number.isFinite(f.lat) && Number.isFinite(f.lon)));

  // 3/7. 指揮画面の配線（静的確認）
  const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const tacticalAppSrc = fs.readFileSync(path.join(root, 'ui/tactical-app.js'), 'utf8');
  check('指揮画面ターン進行に常設命令が配線されている',
    tacticalAppSrc.includes('processStandingOrdersHour') && tacticalAppSrc.includes('reconcileStandingFlights'));
  const airPanelSrc = fs.readFileSync(path.join(root, 'ui/air-panel.js'), 'utf8');
  check('指揮画面索敵UIが8線・二段索敵・夜間索敵ドクトリンに追随する',
    airPanelSrc.includes('[1, 2, 3, 4, 5, 6, 7, 8]') && airPanelSrc.includes('data-rc-twostage')
    && tacticalAppSrc.includes('reconCap.nightRecon') && tacticalAppSrc.includes('SolomonAirPanel'));
  check('指揮画面が戦略系モジュールを読み込まない',
    !['strategic-economy', 'strategic-stockpile', 'strategic-trade', 'strategic-transport']
      .some((f) => indexHtml.includes(`game/${f}.js`)));

  // 5/6. 書き戻し拡張と作戦報告の突き合わせ
  const st2 = makeNavalEncounterState();
  api.processStrategicTurn(st2);
  const enc2 = st2.pendingEncounters[0];
  const tac2 = tt.extractEncounter(st2, enc2);
  const tacJp = tac2.fleets.find((f) => f.owner === 'JP');
  tacJp.radioSilence = false; tacJp.formation = 'ring'; tacJp.stance = 'aggressive';
  tacJp.ordnanceState = { mode: 'bomb', rearmTurnsLeft: 0, capRatio: 0.25 };
  // 艦隊分離を模す: 1隻を新艦隊へ移しても沈没誤判定にならない
  const movedShip = tacJp.ships.pop();
  tac2.fleets.push({ ...JSON.parse(JSON.stringify(tacJp)), id: 'split_test_fleet', short: '分遣隊', ships: [movedShip] });
  // 離脱艦隊は目標基地へ入港する
  const tacUs = tac2.fleets.find((f) => f.owner === 'US');
  tac2.fleets = tac2.fleets.filter((f) => f.id !== tacUs.id);
  tac2.withdrawnFleets = [{ ...tacUs, withdrawnTargetBaseId: 'wake', withdrawnZoneId: 'dyn_exit_us' }];
  const tacSaipan2 = tac2.bases.find((b) => b.id === 'saipan');
  tacSaipan2.ammo = 123; tacSaipan2.avgas = 45;
  tacSaipan2.groundUnits = [{ id: 'g1', name: '守備隊', owner: 'JP', category: 'infantry', manpower: 777, orgPct: 90, equipment: {} }];
  const airBefore = Object.values(tacSaipan2.airUnits || {}).reduce((a, c) => a + c, 0);
  const anyAirKey = Object.keys(tacSaipan2.airUnits || {})[0] || 'a6m2_zero';
  tac2.airFlights = [{ id: 'fl_test', owner: 'JP', mission: 'recon', status: 'returning', originType: 'base', originId: 'saipan',
    lat: tacSaipan2.lat, lon: tacSaipan2.lon, squadrons: { [anyAirKey]: 3 } }];
  const report2 = tt.buildBattleReport(enc2, tac2.beforeSnapshot, tac2, [], null);
  check('艦隊分離で沈没誤判定にならない',
    !report2.shipRows.some((r) => r.name === movedShip.name && r.verdict === '沈没'),
    JSON.stringify(report2.shipRows.filter((r) => r.verdict === '沈没').map((r) => r.name)));
  tt.applyOutcome(st2, tac2);
  const usAfter = st2.fleets.find((f) => f.id === tacUs.id);
  const jpAfter = st2.fleets.find((f) => f.id === tacJp.id);
  const saipanAfter2 = st2.bases.find((b) => b.id === 'saipan');
  const guamAfter = st2.bases.find((b) => b.id === 'wake');
  check('離脱艦隊が目標基地へ入港する', usAfter?.dockedBaseId === 'wake'
    && Math.abs(usAfter.lat - guamAfter.lat) < 0.001, JSON.stringify(usAfter?.dockedBaseId));
  check('艦隊の兵装・無線・陣形が書き戻される',
    jpAfter.radioSilence === false && jpAfter.formation === 'ring' && jpAfter.stance === 'aggressive'
    && jpAfter.ordnanceState?.mode === 'bomb' && jpAfter.ordnanceState?.capRatio === 0.25);
  check('基地の弾薬・航燃・地上部隊が書き戻される',
    saipanAfter2.ammo === 123 && saipanAfter2.avgas === 45
    && saipanAfter2.groundUnits.some((u) => u.manpower === 777));
  check('飛行中の機体が母基地へ帰還する',
    Object.values(saipanAfter2.airUnits || {}).reduce((a, c) => a + c, 0) === airBefore + 3);
  check('分離艦隊が戦略側へ引き継がれる', st2.fleets.some((f) => f.id === 'split_test_fleet'));

  // 11. デッドコード削除の確認
  const allSrc = loadOrder.map((f) => fs.readFileSync(path.join(root, f), 'utf8')).join('\n');
  check('デッドコードが削除されている',
    !allSrc.includes('findNearbyCarrierSub') && !allSrc.includes('isDynamicArea') && !allSrc.includes('enc_legacy'));
}


console.log('[3] 240ターン進行');
let error = null;
try {
  for (let i = 0; i < 240; i++) {
    api.processStrategicTurn(state);
    const aiLogs = [];
    globalThis.SolomonStrategicAI.processStrategicAITurn(state, aiLogs);
  }
} catch (e) { error = e; }
check('240ターン例外なし', !error, error ? error.stack : '');
const byOwner = {};
for (const f of state.fleets) byOwner[f.owner] = (byOwner[f.owner] || 0) + 1;
console.log('  艦隊数:', Object.entries(byOwner).map(([k, v]) => `${k}:${v}`).join(' '));
check('AI艦隊が増殖していない（各陣営30部隊以下）',
  Object.entries(byOwner).every(([owner, n]) => owner === 'JP' || n <= 30),
  JSON.stringify(byOwner));
let neg = 0, nan = 0;
for (const b of state.bases) {
  for (const k of ['crudeOil', 'heavyOil', 'diesel', 'avgas', 'ironOre', 'iron', 'bauxite', 'aluminum', 'cement', 'ammo', 'food', 'water']) {
    if (typeof b[k] === 'number') { if (b[k] < 0) neg++; if (!Number.isFinite(b[k])) nan++; }
  }
}
check('資源が負数/NaNになっていない', neg === 0 && nan === 0, `neg=${neg} nan=${nan}`);

console.log('[4] セーブ往復');
const raw = api.exportStrategicSaveData(state);
const restored = api.importStrategicSaveData(raw);
check('セーブ往復でターン/拠点/艦隊が一致',
  restored.currentTurn === state.currentTurn && restored.bases.length === state.bases.length && restored.fleets.length === state.fleets.length);
console.log(`  セーブサイズ: ${(raw.length / 1024).toFixed(0)}KB / Turn ${state.currentTurn} (${state.eraYear}/${state.eraMonth})`);


// 監査回帰: HTML内JS・版数・確認ダイアログ・数値異常
{
  const htmlFiles = ['strategic.html', 'index.html'];
  const versions = new Set();
  let inlineOk = true, inlineDetail = '';
  for (const file of htmlFiles) {
    const html = fs.readFileSync(path.join(root, file), 'utf8');
    for (const m of html.matchAll(/\?v=([A-Za-z0-9-]+)/g)) versions.add(m[1]);
    for (const m of html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) {
      try { new vm.Script(m[1], { filename: file }); }
      catch (e) { inlineOk = false; inlineDetail = `${file}: ${e.message}`; }
    }
  }
  check('HTML内インラインJSの構文が正しい', inlineOk, inlineDetail);
  check('アセットのバージョンクエリが統一されている', versions.size === 1, [...versions].join(','));
  const common = fs.readFileSync(path.join(root, 'ui/common.js'), 'utf8');
  check('確認ダイアログが自動承認しない', common.includes('confirmDialog') && !common.includes('global.confirm = function(msg){ return true; }'));

  const ground = globalThis.SolomonGround;
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const target = st.bases.find((b) => b.id === 'beiping');
  target.battleTerrain = 'plain'; target.fortLevel = 5; target.fortIntegrity = 0; target.minefields = 0;
  target.heavyOil = target.diesel = target.avgas = 1000; target.fuel = 3000; target.ammo = -1000;
  target.groundBattle = { active: true, attackerSide: 'DE', defenderSide: 'CN', breakthrough: NaN };
  const jpArty = { id: 'audit_arty', name: '監査砲兵隊', owner: 'JP', category: 'artillery', manpower: 1000, orgPct: NaN, equipment: { type38_75mm: 12 } };
  const cnInf = { id: 'audit_cn', name: '監査歩兵隊', owner: 'CN', category: 'infantry', manpower: 3000, orgPct: 100, equipment: { type92_hmg: 6 } };
  ground.setOperationOrder(jpArty, 'bombard');
  target.groundUnits = [jpArty, cnInf];
  const res = ground.resolveBaseGroundBattle(target, st, 'JP', 72);
  check('NaN・負数・攻撃側交代でも戦闘計算が壊れない',
    Number.isFinite(res.report.breakthroughAfter) && target.fuel === target.heavyOil + target.diesel + target.avgas && target.fortLevel === 5,
    `bt=${res.report.breakthroughAfter} fuel=${target.fuel}/${target.heavyOil + target.diesel + target.avgas} fort=${target.fortLevel}`);

  const splitBase = { owner: 'JP', groundUnits: [{ id: 'audit_split', name: '監査師団', owner: 'JP', category: 'infantry', manpower: 6000, orgPct: 100, operationOrder: 'defense', reserve: true, equipment: { type92_hmg: 12, type38_75mm: 12, truck: 20 } }] };
  ground.splitUnitByBranch(splitBase, 'audit_split');
  check('兵科分割で予備指定が砲兵・輜重へ残らない',
    splitBase.groundUnits.filter((u) => u.reserve).every((u) => ground.getUnitBranchProfile(u).isScreenBranch && u.operationOrder === 'defense'),
    splitBase.groundUnits.map((u) => `${u.name}:${u.operationOrder}:${u.reserve}`).join('・'));
}


console.log('[4.5] 整合性チェック（参照ID・読み込みリスト・禁止API）');
{
  const baseIds = new Set(state.bases.map((b) => b.id));
  const hist = globalThis.SolomonHistorical;
  const badRail = hist.allRailwayDefs(state).filter((d) => !baseIds.has(d.from) || !baseIds.has(d.to));
  check('鉄道路線の両端拠点が実在する', badRail.length === 0, badRail.map((d) => d.id).join(','));
  const badNew = hist.NEW_LINE_CANDIDATES.filter((d) => !baseIds.has(d.from) || !baseIds.has(d.to));
  check('新線候補の両端拠点が実在する', badNew.length === 0, badNew.map((d) => d.name).join(','));
  check('炭鉱拠点が20か所以上ある', state.bases.filter((b) => (b.industry?.coalMine || 0) > 0).length >= 20,
    String(state.bases.filter((b) => (b.industry?.coalMine || 0) > 0).length));
  check('支援兵科テンプレートが5種そろう', ['engineer','recon','signals','medical','security'].every((k) => hist.SUPPORT_TEMPLATES[k]));
  // 読み込みリストの一致: 両HTMLの script src と loadOrder
  const htmlScripts = (f) => [...fs.readFileSync(path.join(root, f), 'utf8').matchAll(/<script src="([^"?]+)/g)].map((m) => m[1].replace(/^\.\//, '')).filter((x) => x.endsWith('.js'));
  const a = htmlScripts('strategic.html'), b = htmlScripts('index.html');
  check('ショート画面の読み込みが戦略画面の部分集合である', b.every((x) => a.includes(x) || x === 'map/solomon-map.js' || x === 'ui/tactical-app.js'), b.filter((x) => !a.includes(x)).join(','));
  check('スモークテストが戦略画面の全モジュールを読み込む（app本体は構文確認のみ）', a.filter((x) => x !== 'ui/strategic-app.js').every((x) => loadOrder.includes(x)),
    loadOrder.filter((x) => !a.includes(x)).concat(a.filter((x) => !loadOrder.includes(x))).join(','));
  check('読み込みリストに重複がなく順序も一致する',
    new Set(a).size === a.length && new Set(b).size === b.length && new Set(loadOrder).size === loadOrder.length
    && JSON.stringify(a.filter((x) => x !== 'ui/strategic-app.js')) === JSON.stringify(loadOrder.filter((x) => x !== 'map/solomon-map.js'))
    && JSON.stringify(b.filter((x) => x !== 'ui/tactical-app.js')) === JSON.stringify(loadOrder.filter((x) => b.includes(x))));
  // 禁止API: シード付き乱数とゲーム内ダイアログを使う
  const offenders = [];
  for (const f of [...loadOrder, 'ui/strategic-app.js', 'ui/tactical-app.js', 'strategic.html', 'index.html']) {
    const src = fs.readFileSync(path.join(root, f), 'utf8');
    if (/Math\.random\s*\(/.test(src.split('\n').filter((l) => !l.includes('rngRandom')).join('\n'))) offenders.push(`${f}:Math.random`);
    if (/(^|[^.\w])(alert|confirm|prompt)\s*\(/.test(src.replace(/\/\/.*$/gm, ''))) offenders.push(`${f}:dialog`);
    if (/window\.(alert|confirm|prompt)\s*\(/.test(src)) offenders.push(`${f}:window-dialog`);
  }
  check('Math.random・標準ダイアログの直接使用がない', offenders.length === 0, offenders.join(','));
  check('モジュール読み込みで同名APIが上書きされない', apiOverwrites.length === 0, apiOverwrites.join(','));
  // 同一ファイル内の同名関数宣言（後勝ちで静かに上書きされる）を検出
  const dupFns = [];
  for (const f of loadOrder) {
    const src = fs.readFileSync(path.join(root, f), 'utf8');
    const names = [...src.matchAll(/function\s+([A-Za-z_$][\w$]*)\s*\(/g)].map((m) => m[1]);
    const seen = new Set();
    for (const n of names) { if (seen.has(n)) dupFns.push(`${f}:${n}`); seen.add(n); }
  }
  check('同一ファイル内に同名関数宣言がない', dupFns.length === 0, dupFns.join(','));
  // 航空パネル共通化（戦略/戦術）: 両variantで索敵・攻撃・直掩の操作要素が描画される
  {
    const airPanel = globalThis.SolomonAirPanel, airApi = globalThis.SolomonAircraft;
    const base = state.bases.find((b) => b.owner === 'JP' && (b.airbaseLv || 0) > 0 && Object.values(b.airUnits || {}).some((c) => c > 0));
    for (const variant of ['strategic', 'tactical']) {
      const rp = { bearingDeg: 90, rangeNm: 300, spreadDeg: 60, lineCount: 3, twoStage: false };
      const recon = airPanel.buildReconHtml({ api, airApi, sourceType: 'base', unit: base, reconParams: rp, factions: state.factions, variant });
      check(`航空パネル(${variant})扇形索敵が描画される`, recon.html.includes('扇形索敵指令') && recon.html.includes('data-rc-lines') && recon.html.includes('索敵隊発進'));
      const so = { waveType: 'standard', bombType: 'gp', baseTargetMode: 'airfield' };
      const strike = airPanel.buildStrikeHtml({ api, airApi, sourceType: 'base', unit: base, strikeOrdnance: so, factions: state.factions, variant, getFactionOf: (o) => state.factions[o] });
      check(`航空パネル(${variant})攻撃発進が描画される`, strike.html.includes('data-base-strike-mode') && (strike.html.includes('攻撃発進指令') || strike.html.includes('戦闘機銃撃指令')));
      const capHtml = airPanel.buildCapHtml({ airApi, sourceType: 'base', unit: base, attrName: 'data-x-cap', variant });
      check(`航空パネル(${variant})直掩配分が描画される`, capHtml.includes('data-x-cap'), capHtml.slice(0, 80));
    }
    // 地図ヘルパー共通化: 両profileで海岸線展開が決定的に一致し、ラベル配置が余白で弾かれる
    const mh = globalThis.SolomonMapHelpers;
    const poly = [[0, 140], [1, 141], [2, 140], [1, 139]];
    for (const profile of ['solomon', 'strategic']) {
      const e1 = mh.expandCoastPolygon(poly, 7, 'rias', profile, (lon) => lon);
      const e2 = mh.expandCoastPolygon(poly, 7, 'rias', profile, (lon) => lon);
      check(`地図ヘルパー(${profile})海岸線展開が決定的`, e1.coords.length > poly.length && JSON.stringify(e1.coords) === JSON.stringify(e2.coords) && !!e1.bbox);
    }
    const ctxStub = { font: '', measureText: (t) => ({ width: t.length * 6 }), fillRect() {}, strokeRect() {}, fillText() {} };
    const bounds = { left: 28, right: 10, top: 36, bottom: 22, cornerRight: 54, cornerBottom: 128 };
    const occ = [];
    check('地図ヘルパーラベル配置と余白判定', !!mh.tryPlaceLabel(ctxStub, 'テスト', 100, 100, '9px sans-serif', 400, 400, occ, 12, 2, 9, bounds)
      && mh.tryPlaceLabel(ctxStub, 'テスト', 100, 100, '9px sans-serif', 400, 400, occ, 12, 2, 9, bounds) === null
      && mh.tryPlaceLabel(ctxStub, 'テスト', 5, 100, '9px sans-serif', 400, 400, [], 12, 2, 9, bounds) === null);
  }
}

console.log('[5] UI描画チェック');
try {
  const fakeEl = () => ({ innerHTML: '', textContent: '', style: {}, classList: { add() {}, remove() {}, toggle() {} }, querySelector: () => fakeEl(), querySelectorAll: () => [], addEventListener: () => {}, appendChild: () => {}, setAttribute: () => {}, focus: () => {} });
  const els = {};
  global.document.getElementById = (id) => (els[id] = els[id] || fakeEl());
  global.document.querySelector = () => fakeEl();
  global.document.querySelectorAll = () => [];
  const ui = globalThis.SolomonTacticalUI;
  if (ui && ui.renderCatalogModal) ui.renderCatalogModal(state);
  check('識別図譜が描画できる', (els['catalog-body']?.innerHTML || '').length > 200
    && (els['catalog-body']?.innerHTML || '').includes('data-cat-side'),
    (els['catalog-body']?.innerHTML || '').slice(0, 120));
  let createdModal = null;
  global.document.createElement = () => (createdModal = fakeEl());
  global.document.body = { appendChild: () => {} };
  const fresh = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const beiping = fresh.bases.find((b) => b.id === 'beiping');
  const zhangjiakou = fresh.bases.find((b) => b.id === 'zhangjiakou');
  globalThis.SolomonTacticalBattle.openOperationOrders(beiping, fresh, () => {});
  check('初期兵科分割で歩兵が主力になる', (() => { const jpInf = beiping.groundUnits.find((u) => u.owner === 'JP' && u.name.includes('歩兵隊')); const cnInf = zhangjiakou.groundUnits.find((u) => u.owner === 'CN' && u.name.includes('歩兵隊')); return jpInf?.manpower > 900 && cnInf?.manpower > 4000; })(),
    beiping.groundUnits.concat(zhangjiakou.groundUnits).map((u) => `${u.name}:${u.manpower}`).join('・'));
  check('作戦命令画面が描画できる', !!createdModal && createdModal.innerHTML.includes('作戦命令') && createdModal.innerHTML.includes('砲撃') && createdModal.innerHTML.includes('地形：市街') && createdModal.innerHTML.includes('突破度') && createdModal.innerHTML.includes('予備隊'),
    createdModal?.innerHTML?.slice(0, 120));
} catch (e) { check('識別図譜が描画できる', false, e.stack); }


console.log('[6] 兵器カタログ・兵器開発ツリー');
try {
  const tree = globalThis.SolomonTechTree;
  const air = globalThis.SolomonAircraft.AIRCRAFT_TYPES;
  const zeroLine = tree.WEAPON_LINEAGES.zero;
  check('零戦系譜が一一型から六二型まで揃う', zeroLine.every((k) => air[k]) && zeroLine[0] === 'zero_11' && zeroLine.at(-1) === 'zero_62', zeroLine.join('>'));
  const wAir = tree.getTreeNodesByTab('JP', 'weapon_air'), baseAir = tree.getTreeNodesByTab('JP', 'air');
  check('兵器タブに零戦派生型ノードがあり基礎タブに兵器が混ざらない', wAir.some((n) => n.key === 'jp_wpn_zero_52c') && baseAir.every((n) => !tree.isWeaponNode(n)), `weapon_air=${wAir.length} air=${baseAir.length}`);
  check('陸海空兵器タブが日米とも存在', ['weapon_naval','weapon_army','weapon_air'].every((t) => tree.getTreeNodesByTab('JP', t).length > 5 && tree.getTreeNodesByTab('US', t).length > 5));
  const f = { unlockedTechs: [], techProgress: { jp_wpn_zero_11: 60 } };
  const node = wAir.find((n) => n.key === 'jp_wpn_zero_11');
  check('設計→試作→量産の段階表示', ['設計','試作','量産準備'].includes(tree.getWeaponStage(f, node).label) && tree.getWeaponStage({ unlockedTechs: ['jp_wpn_zero_11'] }, node).label === '量産');
  // 全タブで同一セル縦積みにより全ノードが表示対象になる（44件消失の回帰）
  {
    const tabs = ['weapon_naval', 'weapon_army', 'weapon_air', 'naval', 'army', 'air', 'science', 'doctrine'];
    let allDisplayed = true, detail = '';
    for (const side of ['JP', 'US']) for (const tab of tabs) {
      const nodes = tree.getTreeNodesByTab(side, tab);
      const cells = {};
      nodes.forEach((n) => { const k = `${n.tier}:${n.col}`; (cells[k] = cells[k] || []).push(n); });
      const displayed = Object.values(cells).reduce((a, arr) => a + arr.length, 0);
      if (displayed !== nodes.length || new Set(nodes.map((n) => n.key)).size !== nodes.length) { allDisplayed = false; detail += `${side}/${tab}:${displayed}/${nodes.length} `; }
    }
    const uiSrc = fs.readFileSync(path.join(root, 'ui/strategic-modals.js'), 'utf8');
    check('全タブ表示セル数=ノード数（縦積み描画）', allDisplayed && uiSrc.includes('cellNodes') && !uiSrc.includes('nodes.find((item)'), detail);
  }
  // 定義→表示の全経路照合: 全タブ合計=定義総数、系譜キーは全て実在、実HTMLのノード集合一致
  {
    const tabs = tree.TREE_TABS.map((t) => t.key);
    let totalsOk = true, detail = '';
    for (const side of ['JP', 'US']) {
      const shown = tabs.reduce((a, tab) => a + tree.getTreeNodesByTab(side, tab).length, 0);
      const defined = (tree.TECH_TREE_DEFS[side] || []).length + (tree.DOCTRINE_TREE_DEFS[side] || []).length;
      if (shown !== defined) { totalsOk = false; detail += `${side}:${shown}/${defined} `; }
    }
    check('全タブ合計ノード数=定義総数（フィルタ落ち検出）', totalsOk, detail);
    const catalogKeys = new Set([...Object.keys(globalThis.SolomonShips.SHIP_CLASSES), ...Object.keys(air), ...Object.keys(globalThis.SolomonGround.GROUND_WEAPON_TYPES || {})]);
    const orphanLineage = Object.entries(tree.WEAPON_LINEAGES).flatMap(([ln, keys]) => keys.filter((k) => !catalogKeys.has(k)).map((k) => `${ln}:${k}`));
    check('系譜キーが全てカタログに実在', orphanLineage.length === 0, orphanLineage.join(','));
    global.requestAnimationFrame = () => {};
    const fresh2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    globalThis.SolomonStrategicUI.renderTechModal({ strategicState: fresh2, addStratLog: () => {} });
    const html = document.getElementById('tech-modal-body').innerHTML;
    const htmlKeys = new Set([...html.matchAll(/data-node-key="([^"]+)"/g)].map((m) => m[1]));
    const expectKeys = new Set(tree.getTreeNodesByTab('JP', 'weapon_naval').map((n) => n.key));
    check('技術モーダル実HTMLのノード集合=定義（表示漏れ検出）',
      htmlKeys.size === expectKeys.size && [...expectKeys].every((k) => htmlKeys.has(k)),
      `html=${htmlKeys.size} expect=${expectKeys.size}`);
  }
  // 魚雷ゲートと旧セーブ是正
  {
    const f1935 = { unlockedTechs: [], techProgress: {}, activeResearchKeys: [], manualTorpedoKey: 'type91_mod7' };
    tree.ensureFactionProgression(f1935, 'JP', 1935);
    check('未開発魚雷は手動切替できず旧セーブ指定は初期型へ戻る',
      tree.setManualTorpedoType(f1935, 'JP', 'type91_mod7').ok === false && f1935.manualTorpedoKey === 'type91_mod1' && f1935.torpedoKey === 'type91_mod1',
      JSON.stringify(f1935));
  }
  // 排他分岐: 同時研究禁止・同ターン両完了禁止・到達不能前提の是正
  {
    const fEx = { unlockedTechs: ['jp_nav_treaty_exit'], techProgress: {}, activeResearchKeys: [] };
    tree.ensureFactionProgression(fEx, 'JP', 1937);
    const first = tree.toggleResearchFocus(fEx, 'JP', 'jp_yamato_design', 1937);
    const second = tree.toggleResearchFocus(fEx, 'JP', 'jp_nav_cv_mass_plan', 1937);
    check('排他分岐は同時研究指定できない', first.ok && !second.ok, JSON.stringify({ first, second }));
    const stEx = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stEx.eraYear = 1937;
    stEx.factions.JP.unlockedTechs = ['jp_nav_treaty_exit'];
    stEx.factions.JP.activeResearchKeys = ['jp_yamato_design', 'jp_nav_cv_mass_plan'];
    stEx.factions.JP.techProgress = { jp_yamato_design: 9999, jp_nav_cv_mass_plan: 9999 };
    tree.advanceFactionResearchAndDoctrine(stEx, 10, false);
    const both = stEx.factions.JP.unlockedTechs.includes('jp_yamato_design') && stEx.factions.JP.unlockedTechs.includes('jp_nav_cv_mass_plan');
    check('排他分岐は同ターンに両完了せず凍結枠も解消', !both && stEx.factions.JP.activeResearchKeys.length === 0,
      JSON.stringify(stEx.factions.JP.unlockedTechs));
    const unryu = tree.TECH_TREE_DEFS.JP.find((n) => n.key === 'jp_nav_unryu_plan');
    const civil4 = tree.TECH_TREE_DEFS.JP.find((n) => n.key === 'jp_ind_civil_4');
    check('雲龍型・民需IVの前提が排他両側でない',
      !(unryu.prereq.includes('jp_nav_shokaku_std') && unryu.prereq.includes('jp_nav_taiho_armored'))
      && !(civil4.prereq.includes('jp_ind_civil_3_preserve') && civil4.prereq.includes('jp_ind_civil_3_mobilize')),
      JSON.stringify({ unryu: unryu.prereq, civil4: civil4.prereq }));
  }
  // 系譜前提の要所
  {
    const byKey = new Map([...tree.TECH_TREE_DEFS.JP, ...tree.TECH_TREE_DEFS.US].map((n) => [n.key, n]));
    const pre = (k) => byKey.get(k)?.prereq || [];
    check('系譜前提が史実順に接続（零戦22/疾風/P-51D/F6F-5/F4U-1D/FM-2/F8F/SBD-5/B-17G/M4A3）',
      pre('jp_wpn_zero_21').includes('jp_wpn_zero_11') && pre('jp_wpn_zero_22').includes('jp_wpn_zero_21') && !pre('jp_wpn_zero_22').includes('jp_wpn_zero_32')
      && !pre('jp_wpn_ki84').includes('jp_wpn_ki43_2')
      && pre('us_wpn_p51d').includes('us_wpn_p51b') && pre('us_wpn_f6f5').includes('us_wpn_f6f3') && pre('us_wpn_f4u1d').includes('us_wpn_f4u1')
      && pre('us_wpn_fm2').includes('us_wpn_f4f4') && pre('us_wpn_f8f').includes('us_wpn_f6f5') && pre('us_wpn_sbd5').includes('us_wpn_sbd3')
      && pre('us_wpn_b17g').includes('us_wpn_b17e') && pre('us_wpn_m4a3_76').includes('us_wpn_sherman'));
    check('if改修キット前提に旧型ノードがある',
      pre('jp_mod_chiha_long').includes('jp_wpn_chiha') && pre('us_mod_f4u_rocket').includes('us_wpn_f4u1d')
      && pre('us_mod_b29_inc').includes('us_wpn_b29') && pre('us_mod_m4_jumbo').includes('us_wpn_sherman'));
    const costSum = (x) => (x?.build?.cost || []).reduce((a, b) => a + b, 0);
    const ground = globalThis.SolomonGround.GROUND_WEAPON_TYPES;
    check('改修型の生産コストが旧型以上',
      costSum(ground.type97_longgun) >= costSum(ground.type97_chiha)
      && costSum(air.f4u_rocket) >= costSum(air.f4u_corsair)
      && costSum(air.b29_incendiary) >= costSum(air.b29_superfortress)
      && costSum(ground.m4_jumbo) >= costSum(ground.m4_sherman));
  }
  // 現地改修: 資源消費・対象拡大・所有者・クールダウン
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  st.factions.JP.unlockedTechs = [...(st.factions.JP.unlockedTechs || []), 'jp_wpn_zero_52', 'jp_mod_zero_armor'];
  st.stockpile.aircraft.zero_52 = 10;
  const ownBase = st.bases.find((b) => b.owner === 'JP');
  ownBase.iron = 1000; ownBase.aluminum = 1000;
  const ironBefore = st.bases.filter((b) => b.owner === 'JP').reduce((a, b) => a + (b.iron || 0), 0);
  const aluBefore = st.bases.filter((b) => b.owner === 'JP').reduce((a, b) => a + (b.aluminum || 0), 0);
  const carrierShip = st.fleets.find((fl) => fl.owner === 'JP')?.ships?.[0];
  if (carrierShip) carrierShip.airUnits = { zero_52: 5 };
  const refit = tree.applyFieldRefit(st, 'JP', 'jp_mod_zero_armor');
  const ironAfter = st.bases.filter((b) => b.owner === 'JP').reduce((a, b) => a + (b.iron || 0), 0);
  const aluAfter = st.bases.filter((b) => b.owner === 'JP').reduce((a, b) => a + (b.aluminum || 0), 0);
  check('現地改修が備蓄+艦載機を変換し鉄鋼・アルミを消費',
    refit.ok && refit.converted === 15 && st.stockpile.aircraft.zero_armor === 10 && carrierShip?.airUnits?.zero_armor === 5
    && ironBefore - ironAfter === refit.cost.iron && aluBefore - aluAfter === refit.cost.aluminum && refit.cost.iron > 0,
    JSON.stringify(refit));
  check('現地改修は連打できず他陣営指定も不可',
    tree.applyFieldRefit(st, 'JP', 'jp_mod_zero_armor').ok === false && tree.applyFieldRefit(st, 'US', 'jp_mod_zero_armor').ok === false);
  // 甲標的: 技術・距離・敵対・再搭載
  const ships = globalThis.SolomonShips;
  {
    const mother = { name: '伊号母潜', classKey: 'i_boat_c_ss', sunk: false, midgetCount: 1 };
    const fleet = { owner: 'JP', lat: 35, lon: 140, ships: [mother] };
    const target = { name: '敵泊地', short: '敵泊地', owner: 'US', lat: 35.2, lon: 140.2, ammo: 100, fuel: 100 };
    const noTech = ships.launchMidgetStrike(fleet, target, { factions: { JP: { unlockedTechs: [] } }, declaredWars: [{ a: 'JP', b: 'US' }] });
    const okState = { factions: { JP: { unlockedTechs: ['jp_midget_sub'] } }, declaredWars: [{ a: 'JP', b: 'US' }] };
    const far = ships.launchMidgetStrike(fleet, { ...target, lat: 20, lon: 120 }, okState);
    const midget = ships.launchMidgetStrike(fleet, target, okState);
    check('甲標的は技術・距離チェックを通った母潜単独で発進し搭載艇を消費',
      !noTech.ok && !far.ok && midget.ok && mother.midgetCount === 0, JSON.stringify({ noTech, far, midget }));
    const port = { short: '横須賀', owner: 'JP', portLv: 5, iron: 500, aluminum: 500, ammo: 500 };
    const rep = ships.replenishMidgets(fleet, port, okState);
    check('甲標的再搭載は友軍港湾で資材消費', rep.ok && mother.midgetCount > 0 && port.iron < 500, JSON.stringify(rep));
  }
  // 原爆: 専用命令・戦略爆撃機・同盟1回
  {
    const airApi = globalThis.SolomonAircraft;
    const factions = { JP: { techBonuses: { nukeUnlocked: true } }, IT: {}, US: { techBonuses: { nukeUnlocked: true } } };
    check('原爆は同盟単位で使用済み判定', airApi.isAtomicStrikeAvailable(factions, 'JP') && !airApi.isStrategicBomber('pby_5') && airApi.isStrategicBomber('b29_superfortress'));
    factions.IT.nukeUsed = true;
    check('同盟国の原爆使用で自国も使用不可', !airApi.isAtomicStrikeAvailable(factions, 'JP'));
  }
  // 艦艇改装ゲート
  {
    const econ = globalThis.SolomonStrategicEconomy;
    const ship = { name: 'テスト駆逐艦', classKey: 'fubuki_dd', sunk: false };
    const base = { short: '横須賀', owner: 'JP', portLv: 5, iron: 1000, cement: 1000, ammo: 1000 };
    const r1935 = econ.startShipRefit(ship, 'aa_1944', base, { eraYear: 1935, factions: { JP: { unlockedTechs: [] } }, fleets: [] });
    check('1935年に1944年型改装は不可', !r1935.ok, JSON.stringify(r1935));
  }
  // 1935年将来兵器混入なし
  {
    const st1935 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const stockKeys = [...Object.keys(st1935.stockpile.aircraft || {}), ...Object.keys(st1935.stockpile.weapons || {})];
    const groundKeys = st1935.bases.flatMap((b) => (b.groundUnits || []).flatMap((u) => Object.keys(u.equipment || {})));
    const shipAirKeys = st1935.fleets.flatMap((fl) => (fl.ships || []).flatMap((sh) => Object.keys(sh.airUnits || {})));
    const intel = st1935.intelCatalog || {};
    const intelAir = Object.values(intel).flatMap((c) => Object.keys(c.aircraft || {}));
    check('1935年備蓄・部隊・艦載機・識別情報に将来兵器なし',
      !stockKeys.includes('g2h_95') && !stockKeys.includes('daihatsu_lc') && !groundKeys.includes('daihatsu_lc')
      && !shipAirKeys.includes('os2u_3') && !shipAirKeys.includes('zero_21')
      && !['zero_21', 'val_11', 'kate_12', 'f4f_4', 'sbd_3', 'os2u_3', 'pby_5', 'g2h_95'].some((k) => intelAir.includes(k)),
      JSON.stringify({ stockKeys, shipAirKeys: [...new Set(shipAirKeys)], intelAir: [...new Set(intelAir)] }));
    check('蒼龍型は搭載60・対空14・技術ゲートあり、ベンソン級改名済み',
      ships.SHIP_CLASSES.soryu_cv.airCap === 60 && ships.SHIP_CLASSES.soryu_cv.aa === 14
      && Boolean(ships.SHIP_CLASSES.soryu_cv.build.reqTech) && ships.SHIP_CLASSES.benson_dd.name === 'ベンソン級駆逐艦'
      && ships.SHIP_CLASSES.gleaves_dd.name.includes('グリーブス'));
  }
  // 追加兵器と歴史諸元の要所
  {
    const ground = globalThis.SolomonGround.GROUND_WEAPON_TYPES;
    check('優先度A追加兵器が生産配線付きで存在',
      ['c47', 'l2d', 'ki56', 'p40_e', 'b24_d', 'ki51', 'ki46_2'].every((k) => air[k]?.build?.reqTech)
      && ['type3_75at', 'type3_12cm_aa', 'm36_jackson'].every((k) => ground[k]?.build?.reqTech)
      && ['lst_2', 'bogue_cve', 'cannon_de'].every((k) => ships.SHIP_CLASSES[k]?.build?.reqTech));
    check('性能逆転が是正されている',
      air.f4u_corsair.speedKt === 238 && air.f4u_4.speedKt === 248 && air.f6f_3.speedKt === 218
      && air.sbd_5.defense >= air.sbd_3.defense && air.sbd_5.bombPower >= air.sbd_3.bombPower
      && ground.type97_20at.hardAttack >= 6 && ground.type97_20at.hardAttack <= 7
      && ships.SHIP_CLASSES.zuiho_cvl.airCap === 32 && ships.SHIP_CLASSES.oyodo_cl.gunPower === 30
      && ships.SHIP_CLASSES.sargo_ss.torpPower < ships.SHIP_CLASSES.gato_ss.torpPower
      && air.b26_b.speedKt === 205 && air.zero_armor.defense === 19 && air.f4u_rocket.speedKt === 230);
  }
  // AI兵器開発進捗（1935→1948、15日刻み）
  {
    const stAi = world.createStrategicScenarioState('long_1935_01_01', 'CN');
    for (let y = 1935; y <= 1948; y++) {
      stAi.eraYear = y;
      for (let d = 0; d < 365; d += 15) tree.advanceFactionResearchAndDoctrine(stAi, 15, true);
    }
    const jpW = tree.TECH_TREE_DEFS.JP.filter((n) => tree.isWeaponNode(n));
    const usW = tree.TECH_TREE_DEFS.US.filter((n) => tree.isWeaponNode(n));
    const jpDone = jpW.filter((n) => stAi.factions.JP.unlockedTechs.includes(n.key)).length;
    const usDone = usW.filter((n) => stAi.factions.US.unlockedTechs.includes(n.key)).length;
    check('AI兵器開発が1948年までに過半へ進み原爆へ到達',
      jpDone > jpW.length / 2 && usDone > usW.length / 2
      && stAi.factions.JP.techBonuses?.nukeUnlocked && stAi.factions.US.techBonuses?.nukeUnlocked,
      `JP ${jpDone}/${jpW.length} US ${usDone}/${usW.length}`);
  }
  const reqKeys = new Set([...Object.values(air), ...Object.values(globalThis.SolomonGround.GROUND_WEAPON_TYPES), ...Object.values(ships.SHIP_CLASSES)].map((x) => x.build?.reqTech).filter(Boolean));
  const nodeKeys = new Set([...tree.TECH_TREE_DEFS.JP, ...tree.TECH_TREE_DEFS.US].map((n) => n.key));
  const missing = [...reqKeys].filter((k) => !nodeKeys.has(k));
  check('全兵器の reqTech に対応ノードがある（未配線なし）', missing.length === 0, missing.join(','));
  // 兵器ノード生成（build.dev）: 生成漏れ・重複・seq重複がないこと
  {
    const devItems = [...Object.entries(ships.SHIP_CLASSES), ...Object.entries(globalThis.SolomonGround.GROUND_WEAPON_TYPES), ...Object.entries(air)]
      .filter(([, x]) => x.build?.dev);
    const seqs = devItems.map(([, x]) => x.build.dev[0]);
    const genKeys = devItems.map(([, x]) => x.build.dev[6]?.key || x.build.reqTech);
    const weaponNodeKeys = [...tree.TECH_TREE_DEFS.JP, ...tree.TECH_TREE_DEFS.US]
      .filter((n) => String(n.tab).startsWith('weapon_')).map((n) => n.key);
    check('兵器ノードはカタログ build.dev から生成され漏れ・重複がない',
      devItems.length === weaponNodeKeys.length
      && new Set(seqs).size === seqs.length
      && new Set(genKeys).size === genKeys.length
      && genKeys.every((k) => weaponNodeKeys.includes(k)),
      `dev=${devItems.length} nodes=${weaponNodeKeys.length}`);
  }
} catch (e) { check('兵器カタログ・兵器開発ツリー', false, e.stack); }

// 保守性提案3〜6 回帰: 解禁判定一本化・未接続フィールド・インライン切り出し・AI特性化
try {
  const tree = globalThis.SolomonTechTree;
  // 提案3: isItemUnlocked が reqTech(AND) と unlock*(OR) の合成になっている
  {
    const empty = { unlockedTechs: [], unlockedDoctrines: [] };
    const all = { unlockedTechs: [...tree.TECH_TREE_DEFS.JP, ...tree.TECH_TREE_DEFS.US].map((n) => n.key),
      unlockedDoctrines: [...tree.DOCTRINE_TREE_DEFS.JP, ...tree.DOCTRINE_TREE_DEFS.US].map((n) => n.key) };
    check('解禁判定: 排他分岐の代替経路（翔鶴型）はどちらかで解禁',
      tree.isItemUnlocked({ unlockedTechs: ['jp_nav_cv_mass_plan'], unlockedDoctrines: [] }, 'JP', 'ship', 'shokaku_cv', 1940)
      && tree.isItemUnlocked({ unlockedTechs: ['jp_nav_shokaku_std'], unlockedDoctrines: [] }, 'JP', 'ship', 'shokaku_cv', 1940)
      && !tree.isItemUnlocked(empty, 'JP', 'ship', 'shokaku_cv', 1940));
    check('解禁判定: 蒼龍型は自ノードで解禁し条約脱退研究を前提にしない',
      !tree.isItemUnlocked({ unlockedTechs: ['jp_nav_treaty_exit'], unlockedDoctrines: [] }, 'JP', 'ship', 'soryu_cv', 1940)
      && tree.isItemUnlocked({ unlockedTechs: ['jp_wpn_soryu'], unlockedDoctrines: [] }, 'JP', 'ship', 'soryu_cv', 1940));
    check('解禁判定: 状態なしは生産カタログでは未解禁・識別図譜では reqTech を問わない',
      !tree.isItemUnlocked(null, 'JP', 'air', 'zero_21', 1948)
      && tree.isItemUnlocked(null, 'JP', 'air', 'zero_21', 1948, { strictReqTech: false })
      && tree.isItemUnlocked(all, 'JP', 'air', 'zero_21', 1948));
    check('解禁判定: 戦訓解禁（TL2型油槽船）は戦訓習得で解禁',
      !tree.isItemUnlocked(empty, 'JP', 'ship', 'ao_tl2', 1948)
      && tree.isItemUnlocked({ unlockedTechs: [], unlockedDoctrines: ['jp_doc_asw_convoy'] }, 'JP', 'ship', 'ao_tl2', 1948));
  }
  // 提案4: 未接続フィールドが残っていない
  {
    const catalogs = [globalThis.SolomonShips.SHIP_CLASSES, globalThis.SolomonAircraft.AIRCRAFT_TYPES, globalThis.SolomonGround.GROUND_WEAPON_TYPES];
    const dead = ['fuelUsePerDay', 'landingBonus', 'landingCap', 'lineage', 'variantOf']
      .filter((f) => catalogs.some((c) => Object.values(c).some((x) => x[f] !== undefined)));
    const modernized = [...tree.TECH_TREE_DEFS.JP, ...tree.TECH_TREE_DEFS.US].some((n) => n.effect?.groundModernized);
    check('未接続フィールド（fuelUsePerDay等・groundModernized）が削除されている', dead.length === 0 && !modernized, dead.join(','));
  }
  // 提案5: app本体が切り出され、HTML内インラインはブート用のみ
  {
    let appOk = true, appDetail = '';
    for (const f of ['ui/strategic-app.js', 'ui/tactical-app.js']) {
      try { new vm.Script(fs.readFileSync(path.join(root, f), 'utf8'), { filename: f }); }
      catch (e) { appOk = false; appDetail = `${f}: ${e.message}`; }
    }
    const inlineLines = ['strategic.html', 'index.html'].map((f) => {
      const html = fs.readFileSync(path.join(root, f), 'utf8');
      return [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)]
        .reduce((a, m) => a + m[1].split('\n').length, 0);
    });
    check('app本体が切り出され構文が正しく、HTML内インラインはブート用のみ',
      appOk && inlineLines[0] < 60 && inlineLines[1] === 0, `${appDetail} inline=${inlineLines.join('/')}`);
    check('ESLint設定とpackage.jsonが存在する',
      fs.existsSync(path.join(root, 'eslint.config.js')) && fs.existsSync(path.join(root, 'package.json')));
  }
  // 提案6: runEnemyAI 特性化（固定シードで艦隊位置・飛行隊が再現する）
  {
    globalThis.SolomonRng.setSeed(424242);
    const bs = api.createBattleState({ eraYear: 1942, playerSide: 'JP', currentTurn: 10, bases: api.bases });
    const res = globalThis.SolomonTacticalAI.runEnemyAI(bs, null, null);
    const after = bs.fleets.map((f) => [f.id, Math.round(f.lat * 1e4) / 1e4, Math.round(f.lon * 1e4) / 1e4]);
    globalThis.SolomonRng.setSeed(424242);
    const bs2 = api.createBattleState({ eraYear: 1942, playerSide: 'JP', currentTurn: 10, bases: api.bases });
    globalThis.SolomonTacticalAI.runEnemyAI(bs2, null, null);
    const after2 = bs2.fleets.map((f) => [f.id, Math.round(f.lat * 1e4) / 1e4, Math.round(f.lon * 1e4) / 1e4]);
    check('runEnemyAI特性化: 固定シードで結果が再現し例外がない',
      Array.isArray(res.logs) && JSON.stringify(after) === JSON.stringify(after2)
      && after.every(([, lat, lon]) => Number.isFinite(lat) && Number.isFinite(lon)));
  }
  // ESLint検出バグ回帰: 備蓄プールから陸戦兵器を配備できる（ensureGarrisonUnit配線）
  {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const base = st.bases.find((b) => world.isHomelandBase?.(b, 'JP'));
    st.stockpile = { aircraft: {}, weapons: { type92_hmg: 8 } };
    const r = globalThis.SolomonStrategicStockpile?.deployFromStockpile
      ? globalThis.SolomonStrategicStockpile.deployFromStockpile(st, base, 'weapon', 'type92_hmg', 'base', 4)
      : null;
    check('備蓄プール陸戦兵器配備が例外なく動く（ensureGarrisonUnit配線）', Boolean(r?.ok), r?.reason || 'no api');
  }
} catch (e) { check('保守性提案3〜6回帰', false, e.stack); }



// 表示監査 2026-12-14 回帰: 誤解を招く旧表記・到達不能レイアウトの再発防止
try {
  const uiSrc = ['ui/strategic-app.js','ui/strategic-modals.js','ui/tactical-modals.js','ui/tactical-app.js','ui/air-panel.js','ui/common.js','strategic.html','index.html']
    .map((f) => fs.readFileSync(path.join(root, f), 'utf8')).join('\n');
  const css = fs.readFileSync(path.join(root, 'ui/common.css'), 'utf8');
  check('表示: 旧表記（輸出余力/陸上火砲/浜辺処理/陣営コード併記）が残っていない',
    !/輸出余力 <b>|陸上火砲|浜辺処理:|<b>浜辺|\[JP\] 大日本|\[US\] アメリカ/.test(uiSrc));
  check('表示: 鉄鋼配分6項目・作戦報告の省略表示・モーダル内失敗トーストがある',
    uiSrc.includes("鉄鋼・護衛艦") && uiSrc.includes("鉄鋼・民需")
    && uiSrc.includes('隻は省略') && uiSrc.includes('toast-notice'));
  check('表示: 横画面スマホ対策CSS（zoom2列化・safe-area・題名省略）がある',
    css.includes('@media (max-height: 500px)') && css.includes('env(safe-area-inset-right)')
    && css.includes('.modal-head > div:first-child'));
  check('表示: 技術ツリー低高さでツリー領域優先（魚雷バー1行スクロール・詳細小型化・viewport最低高さ）',
    css.includes('.hoi-extra-bar .chip-row') && css.includes('flex-wrap: nowrap')
    && css.includes('.hoi-tree-viewport { flex: 1 1 auto; min-height: 110px;}')
    && css.includes('.hoi-inspector { max-height: 17dvh;')
    && uiSrc.includes('hoi-subbar hoi-extra-bar') && uiSrc.includes('hoi-subbar hoi-head-bar'));
  const mapSrc = fs.readFileSync(path.join(root, 'map/strategic-map.js'), 'utf8');
  check('表示: 索敵設定中プレビューが戦略マップへ受け渡され即時描画される',
    uiSrc.includes('reconPreview: getReconPreview()') && uiSrc.includes('function refreshAirPanel()')
    && uiSrc.includes('soEditing = true') && mapSrc.includes('state?.reconPreview')
    && mapSrc.includes('設定中 ${pv.mission'));
} catch (e) { check('表示監査回帰', false, e.stack); }

// 戦略マップ・ブラッシュアップ回帰: ズーム情報密度/地形質感/ラベル拡充/艦隊描き分け/季節天候
try {
  const smap = globalThis.SolomonStrategicMap, wx = globalThis.SolomonWeather;
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const texts = [];
  const mockCtx = { font: '', fillStyle: '', strokeStyle: '', lineWidth: 1, textAlign: 'left', lineJoin: '', lineCap: '',
    save() {}, restore() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, stroke() {}, fill() {},
    clearRect() {}, fillRect() {}, strokeRect() {}, setLineDash() {}, clip() {}, translate() {},
    arc() {}, ellipse() {}, rect() {}, measureText: (t) => ({ width: String(t).length * 8 }),
    fillText: (t) => texts.push(String(t)) };
  const drawAt = (scale, month, lat, lon) => {
    texts.length = 0;
    smap.focusGeo(lat, lon, scale, 900, 400);
    smap.drawStrategicMap(mockCtx, 900, 400, { bases: st.bases, fleets: st.fleets, factions: st.factions,
      autoConvoys: st.autoConvoys, landConvoys: st.landConvoys, aidRoutes: st.aidRoutes, playerSide: 'JP',
      eraYear: 1935, eraMonth: month, selectedType: 'base', selectedId: 'tokyo', pendingEncounters: [],
      mapLayers: {}, currentTurn: 1, tradeContracts: st.tradeContracts, historical: st.historical, airFlights: [], combatMarkers: [] });
    return [...texts];
  };
  check('マップ: 広域ズームで拠点クラスタ表示になる', drawAt(1.6, 1, 30, 135).some((t) => /他\d+$/.test(t)));
  const homeTexts = drawAt(9, 1, 35.5, 138);
  check('マップ: 京浜・横須賀のラベルが両方出る', homeTexts.some((t) => t.includes('京浜')) && homeTexts.some((t) => t.includes('横須賀')));
  smap.focusGeo(35.5, 138, 9, 900, 400);
  const nodes = smap.computeBaseScreenNodes(st.bases.filter((b) => (b.tier || 2) <= 1), 900, 400, { playerSide: 'JP' });
  const tk = nodes.find((n) => n.base.id === 'tokyo'), yk = nodes.find((n) => n.base.id === 'yokosuka');
  check('マップ: 京浜・横須賀マーカーが分離し当たり判定も一致する',
    tk && yk && Math.hypot(tk.x - yk.x, tk.y - yk.y) >= 18
    && smap.findHitUnit(yk.x, yk.y, 900, 400, st.bases, st.fleets, 'JP', 1935, 1)?.item?.id === 'yokosuka');
  check('マップ: 地形質感リージョンと地理ラベルが拡充されている',
    smap.TERRAIN_REGIONS.length >= 35 && smap.GEO_LABELS.length >= 75
    && smap.GEO_LABELS.some((g) => g.label === 'マラッカ海峡') && smap.GEO_LABELS.some((g) => g.label === 'レイテ湾'));
  check('マップ: 詳細ズームで施設・守備・兵科が出る',
    (() => { const t = drawAt(20, 1, 35.62, 139.78); return t.some((x) => /港5/.test(x)) && t.some((x) => /守備/.test(x)) && t.some((x) => ['歩', '砲', '機', '工'].includes(x)); })());
  check('天候: 8月マリアナは台風で索敵・上陸が低下し1月は好天',
    wx.getWeatherAt(16, 144, 8).kind === 'typhoon' && wx.getWeatherAt(16, 144, 8).landingMul < 1
    && wx.getWeatherAt(16, 144, 8).reconMul >= 0.75 && wx.getWeatherAt(16, 144, 1).intensity === 0
    && wx.getWeatherAt(15, 89, 7).kind === 'monsoon');
  check('天候: 台風シーズンがマップに表示される', drawAt(4, 8, 20, 137).includes('台風シーズン'));
  wx.setMonth(8);
  const liftAug = globalThis.SolomonShips.computeLandingLift(st.fleets[0], st.bases.find((b) => b.id === 'saipan'), st.factions, 1);
  wx.setMonth(1);
  const liftJan = globalThis.SolomonShips.computeLandingLift(st.fleets[0], st.bases.find((b) => b.id === 'saipan'), st.factions, 1);
  check('天候: 上陸受入能力に天候低下と理由ラベルが接続されている',
    liftAug.beachCapTotal < liftJan.beachCapTotal && Boolean(liftAug.weatherLabel) && !liftJan.weatherLabel);
  // バグチェック回帰（2026-12-15）: 補給レイヤーTDZ・当たり判定統一・情報漏れ・天候表示
  const drawLayers = (layers) => {
    texts.length = 0;
    smap.focusGeo(35.5, 138, 9, 900, 400);
    smap.drawStrategicMap(mockCtx, 900, 400, { bases: st.bases, fleets: st.fleets, factions: st.factions,
      autoConvoys: st.autoConvoys, landConvoys: st.landConvoys, aidRoutes: st.aidRoutes, playerSide: 'JP',
      eraYear: 1935, eraMonth: 1, selectedType: 'base', selectedId: 'tokyo', pendingEncounters: [],
      mapLayers: layers, currentTurn: 1, tradeContracts: st.tradeContracts, historical: st.historical, airFlights: [], combatMarkers: [] });
    return [...texts];
  };
  check('マップ回帰: 情報レイヤー5種個別＋全ONで描画例外なし（補給TDZ）',
    ['control', 'airRange', 'seaControl', 'recon', 'supply'].every((k) => drawLayers({ [k]: true }).length > 0)
    && drawLayers({ control: true, airRange: true, seaControl: true, recon: true, supply: true }).length > 0);
  // 選択中 tier超過拠点も描画位置でタップできる
  const sapporo = st.bases.find((b) => b.id === 'sapporo');
  smap.focusGeo(sapporo.lat, sapporo.lon, 2, 900, 400);
  const sp = smap.geoToPixel(sapporo.lat, sapporo.lon, 900, 400);
  check('マップ回帰: 選択中tier超過拠点が当たり判定に一致する',
    smap.findHitUnit(sp.x, sp.y, 900, 400, st.bases, [], 'JP', 1935, 1, { selectedType: 'base', selectedId: 'sapporo' })?.item?.id === 'sapporo');
  // 敵の停泊艦隊数がラベルに漏れない
  const st2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const manila = st2.bases.find((b) => b.id === 'manila');
  const usFleet = st2.fleets.find((f) => f.owner === 'US');
  usFleet.dockedBaseId = 'manila'; usFleet.lat = manila.lat; usFleet.lon = manila.lon;
  texts.length = 0;
  smap.focusGeo(manila.lat, manila.lon, 9, 900, 400);
  smap.drawStrategicMap(mockCtx, 900, 400, { bases: st2.bases, fleets: st2.fleets, factions: st2.factions,
    autoConvoys: [], landConvoys: [], aidRoutes: {}, playerSide: 'JP', eraYear: 1935, eraMonth: 1,
    selectedType: 'base', selectedId: 'tokyo', pendingEncounters: [], mapLayers: {}, currentTurn: 1,
    tradeContracts: [], historical: st2.historical, airFlights: [], combatMarkers: [] });
  check('マップ回帰: 敵拠点ラベルに停泊艦隊数が漏れない', !texts.some((x) => x.includes('[泊')));
  check('天候回帰: 肩月の梅雨・冬季季節風も表示海域に入る',
    wx.getSeasonalZones(5).some((z) => z.id === 'mei_yu') && wx.getSeasonalZones(11).some((z) => z.id === 'winter_monsoon_home'));
  check('マップ回帰: 投影外の死にラベル（ベーリング海峡）がない',
    !smap.GEO_LABELS.some((g) => g.label === 'ベーリング海峡') && smap.GEO_LABELS.length >= 98);
  const tacSrc = fs.readFileSync(path.join(root, 'ui/tactical-app.js'), 'utf8');
  const transSrc = fs.readFileSync(path.join(root, 'game/tactical-transition.js'), 'utf8');
  check('天候回帰: 戦術画面・委任解決で月が同期される',
    tacSrc.includes('SolomonWeather?.setMonth?.(battleState.eraMonth') && transSrc.includes('SolomonWeather?.setMonth?.(tac.eraMonth'));
  check('マップ回帰: 残像クリアAPIがある', typeof smap.clearLastContacts === 'function');
  // マップ改善6項目回帰（2026-12-15）: ラベル過密・鉄道主張・海域形状・地形密度・守備段階・勢力色
  const kansai = drawAt(27, 1, 34.7, 135.5);
  check('マップ改善: 関西圏詳細ズームで拠点名が接頭辞なしで読める',
    ['京都', '神戸', '大阪'].every((n) => kansai.includes(n))
    && !kansai.some((t) => /^\[(市|工|廠|河|山|林|川|島|泊)/.test(t)));
  check('マップ改善: 兵科アイコンは選択中・交戦中のみ（関西圏で氾濫しない）',
    kansai.filter((t) => ['歩', '砲', '輜', '機', '偵', '通', '衛', '治', '沿', '空'].includes(t)).length <= 5); // 選択中（京浜）の最大5件のみ
  check('マップ改善: 守備表示は主要・選択・交戦のみで全拠点に出ない',
    kansai.filter((t) => /守備/.test(t)).length <= 3);
  check('マップ改善: 海域・勢力圏は海岸線クリップ、鉄道は詳細ズームで細線化',
    (() => { const src = fs.readFileSync(path.join(root, 'map/strategic-map.js'), 'utf8');
      return src.includes('clipToSea(ctx, w, h)') && src.includes('clipToLand(ctx, w, h)')
        && src.includes('s>=22?0.72') && src.includes('rgba(217,164,65,0.78)'); })());
  check('マップ改善: 地形質感に平野が加わり密度が上がっている',
    smap.TERRAIN_REGIONS.some((r) => r.kind === 'plain') && smap.TERRAIN_REGIONS.length >= 55);
} catch (e) { check('戦略マップ・ブラッシュアップ回帰', false, e.stack); }



// マップ改善監査回帰（2026-12-15）: 記録用モックでNaN・引数なしclip・情報漏れ・クラスタ警告を検出
try {
  const smap = globalThis.SolomonStrategicMap;
  check('マップ監査: 地形リージョン全件が妥当（カンマ欠落の静かな破壊検出）',
    smap.TERRAIN_REGIONS.length === 60
    && smap.TERRAIN_REGIONS.every((r) => ['mountain', 'jungle', 'desert', 'plain'].includes(r.kind)
      && [r.lat, r.lon, r.rLat, r.rLon, r.rot].every(Number.isFinite))
    && smap.TERRAIN_REGIONS.some((r) => r.kind === 'desert' && r.lat === 34.5)
    && smap.TERRAIN_REGIONS.some((r) => r.kind === 'jungle' && r.lat === 15.5 && r.lon === 102.0));
  // Path2Dスタブを入れて海岸線クリップ経路を実際に実行し、clip引数とNaNを記録する
  const prevPath2D = globalThis.Path2D;
  globalThis.Path2D = class { moveTo() {} lineTo() {} closePath() {} rect() {} addPath() {} };
  const calls = [];
  const recCtx = { font: '', fillStyle: '', strokeStyle: '', lineWidth: 1, textAlign: 'left', lineJoin: '', lineCap: '',
    save() { calls.push(['save']); }, restore() { calls.push(['restore']); },
    beginPath() {}, closePath() {}, moveTo(x, y) { calls.push(['moveTo', x, y]); }, lineTo(x, y) { calls.push(['lineTo', x, y]); },
    stroke() { calls.push(['stroke', this.strokeStyle]); }, fill() { calls.push(['fill', this.fillStyle]); },
    clearRect() {}, fillRect(x, y, w2, h2) { calls.push(['fillRect', x, y, w2, h2]); }, strokeRect() {},
    setLineDash() {}, clip(path) { calls.push(['clip', path ? 'path' : 'NOARG']); }, translate() {},
    arc(x, y, r) { calls.push(['arc', x, y, r]); }, ellipse(x, y, rx, ry) { calls.push(['ellipse', x, y, rx, ry]); },
    rect() {}, measureText: (t) => ({ width: String(t).length * 8 }),
    fillText(t, x, y) { calls.push(['fillText', String(t), x, y, this.fillStyle]); } };
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const drawRec = (scale, lat, lon, layers, extra = {}) => {
    calls.length = 0;
    smap.focusGeo(lat, lon, scale, 900, 400);
    smap.drawStrategicMap(recCtx, 900, 400, { bases: st.bases, fleets: st.fleets, factions: st.factions,
      autoConvoys: [], landConvoys: [], aidRoutes: {}, playerSide: 'JP', eraYear: 1935, eraMonth: 1,
      selectedType: 'base', selectedId: 'tokyo', pendingEncounters: [], mapLayers: layers || {},
      currentTurn: 1, tradeContracts: [], historical: st.historical, airFlights: [], combatMarkers: [], ...extra });
    return [...calls];
  };
  const allOn = drawRec(9, 35.5, 138, { control: true, airRange: true, seaControl: true, recon: true, supply: true });
  const allOff = drawRec(9, 35.5, 138, {});
  check('マップ監査: 描画コールにNaNがなく引数なしclipもない（山脈陰影クリップ）',
    allOn.every((c) => c.slice(1).every((v) => typeof v !== 'number' || Number.isFinite(v)))
    && !allOn.some((c) => c[0] === 'clip' && c[1] === 'NOARG')
    && allOn.some((c) => c[0] === 'clip' && c[1] === 'path'));
  check('マップ監査: 情報レイヤーON/OFFで描画コール列が実際に変わる',
    allOn.length > allOff.length + 20);
  check('マップ監査: save/restoreが釣り合う',
    allOn.filter((c) => c[0] === 'save').length === allOn.filter((c) => c[0] === 'restore').length);
  // 敵tier1拠点の施設・要塞の正確値が地図に出ない（概算のみ）。陽性対照として自軍詳細は出る
  const manila = st.bases.find((b) => b.id === 'manila');
  manila.fortLevel = 3;
  const enemyTexts = drawRec(20, manila.lat, manila.lon, {}).filter((c) => c[0] === 'fillText').map((c) => c[1]);
  const homeTexts2 = drawRec(20, 35.62, 139.78, {}).filter((c) => c[0] === 'fillText').map((c) => c[1]);
  check('マップ監査: 敵拠点の港/空/要塞の正確値が漏れず概算のみ（自軍は詳細表示）',
    !enemyTexts.some((t) => /港\d|空\d|要塞\d/.test(t)) && enemyTexts.some((t) => /施設[大中小]規模/.test(t))
    && homeTexts2.some((t) => /港5/.test(t)));
  manila.fortLevel = 0;
  // クラスタ警告バッジとクラスタラベルの当たり判定（拡大）
  const stC = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const tokyo = stC.bases.find((b) => b.id === 'tokyo');
  tokyo.groundBattle = { active: true, breakthrough: 40 };
  calls.length = 0;
  smap.focusGeo(35.5, 138, 1.6, 900, 400);
  smap.drawStrategicMap(recCtx, 900, 400, { bases: stC.bases, fleets: [], factions: stC.factions,
    autoConvoys: [], landConvoys: [], aidRoutes: {}, playerSide: 'JP', eraYear: 1935, eraMonth: 1,
    selectedType: 'base', selectedId: 'osaka', pendingEncounters: [], mapLayers: {},
    currentTurn: 1, tradeContracts: [], historical: stC.historical, airFlights: [], combatMarkers: [] });
  const clusterLabel = calls.find((c) => c[0] === 'fillText' && /他\d+$/.test(c[1]));
  const clusterHit = clusterLabel
    ? smap.findHitUnit(clusterLabel[2] + 4, clusterLabel[3] - 4, 900, 400, stC.bases, [], 'JP', 1935, 1, { selectedType: 'base', selectedId: 'osaka' })
    : null;
  check('マップ監査: クラスタに交戦バッジが出てラベルタップでもクラスタ拡大判定になる',
    calls.some((c) => c[0] === 'fillText' && c[1] === '⚔')
    && Boolean(clusterHit?.cluster?.length > 1));
  // 停泊バッジ数字が白地に白文字でない
  const stD = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const jpFleet = stD.fleets.find((f) => f.owner === 'JP');
  const tokyoD = stD.bases.find((b) => b.id === 'tokyo');
  jpFleet.dockedBaseId = 'tokyo'; jpFleet.lat = tokyoD.lat; jpFleet.lon = tokyoD.lon;
  calls.length = 0;
  smap.focusGeo(tokyoD.lat, tokyoD.lon, 20, 900, 400);
  smap.drawStrategicMap(recCtx, 900, 400, { bases: stD.bases, fleets: stD.fleets, factions: stD.factions,
    autoConvoys: [], landConvoys: [], aidRoutes: {}, playerSide: 'JP', eraYear: 1935, eraMonth: 1,
    selectedType: 'base', selectedId: 'osaka', pendingEncounters: [], mapLayers: {},
    currentTurn: 1, tradeContracts: [], historical: stD.historical, airFlights: [], combatMarkers: [] });
  check('マップ監査: 停泊バッジの数字が濃色文字で読める',
    calls.some((c) => c[0] === 'fillText' && c[1] === '1' && c[4] === '#0b2239'));
  if (prevPath2D === undefined) delete globalThis.Path2D; else globalThis.Path2D = prevPath2D;
} catch (e) { check('マップ改善監査回帰', false, e.stack); }

// ステップ1「世界を完成させる」回帰: ソ連陣営・海戦二分法解消・陸軍/蘭豪仏タイ航空・内地師団
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const hist = globalThis.SolomonHistorical;
  const suBases = st.bases.filter((b) => b.owner === 'SU').map((b) => b.id);
  check('ステップ1: ソ連拠点4件・太平洋艦隊・極東軍・外交中立が初期状態にある',
    ['vladivostok', 'khabarovsk', 'chita', 'petropavlovsk'].every((id) => suBases.includes(id))
    && st.fleets.filter((f) => f.owner === 'SU').reduce((a, f) => a + f.ships.length, 0) >= 10
    && st.bases.find((b) => b.id === 'khabarovsk').groundUnits.some((u) => u.owner === 'SU' && u.manpower >= 10000)
    && Boolean(st.factions.SU) && hist.relationOf('JP', 'SU', st) === 'neutral'
    && !hist.isWarPair('JP', 'SU', st) && st.diplomacy.SU.relation === -20);
  check('ステップ1: ソ連参戦は1945年8月・ノモンハン期は敵対だが全面戦争でない',
    hist.relationOf('JP', 'SU', { ...st, eraYear: 1939, eraMonth: 6, historical: { diplomacyPairs: {} } }) === 'hostile'
    && !hist.isWarPair('JP', 'SU', { ...st, eraYear: 1939, eraMonth: 6, historical: { diplomacyPairs: {} } })
    && hist.isWarPair('JP', 'SU', { ...st, eraYear: 1945, eraMonth: 8, historical: { diplomacyPairs: {}, flags: { pacificWar: true } } })
    && !hist.isWarPair('JP', 'SU', { ...st, eraYear: 1945, eraMonth: 8, historical: { diplomacyPairs: {}, flags: { pacificWar: false } } }));
  // 海戦二分法解消: 交戦中のソ連艦隊と日本艦隊が検出・解決対象になる
  const stWar = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stWar.declaredWars = [{ a: 'JP', b: 'SU', year: 1945, month: 8 }];
  const deploy = (id, lat, lon) => { const f = stWar.fleets.find((x) => x.id === id); Object.assign(f, { lat, lon, dockedBaseId: null, waypoints: [], radioSilence: false }); return f; };
  deploy('jp_1935_1st_fleet', 43.0, 133.0); deploy('su_1935_pacific', 43.2, 133.4);
  const encs = globalThis.SolomonTacticalTransition.detectEncounters(stWar);
  check('ステップ1: 交戦中のソ連艦隊が海戦検出に含まれ両陣営が外交基準で二分される',
    encs.some((e) => e.fleetIds.includes('su_1935_pacific') && e.sideBOwners?.includes('SU') || e.sideAOwners?.includes('SU')));
  const surf = api.evaluateSurfaceEngagements(
    stWar.fleets.filter((f) => ['jp_1935_1st_fleet', 'su_1935_pacific'].includes(f.id)),
    'day', 1, 'JP', stWar.factions, stWar.intelCatalog, 1945, 8);
  check('ステップ1: 日ソ艦隊の砲雷撃戦が解決される（中立陣営の除外なし）',
    Array.isArray(surf.logs));
  // 航空: 陸軍・蘭豪仏タイ・ソ連機種と1935年配備、時代錯誤なし
  const airTypes = globalThis.SolomonAircraft.AIRCRAFT_TYPES;
  const deployed = {};
  st.bases.forEach((b) => Object.entries(b.airUnits || {}).forEach(([k, v]) => { deployed[k] = (deployed[k] || 0) + v; }));
  check('ステップ1: 陸軍航空と蘭豪仏タイ・ソ連航空隊が1935年に配備されている',
    ['type91_fighter', 'type92_fighter', 'type88_recon', 'ki1_93_heavy', 'fokker_cv', 'curtiss_p6_hawk',
     'bristol_bulldog', 'westland_wapiti', 'potez_25', 'cams_37', 'vought_v93s', 'i15', 'tb3']
      .every((k) => (deployed[k] || 0) > 0 && (airTypes[k].build?.minYear || 1935) <= 1935)
    && (deployed.hawk_2 || 0) >= 12
    && !deployed.ki10_95 && !deployed.martin_139_wh && !deployed.hawk_3);
  check('ステップ1: 蘭豪仏タイ機が生産カタログで解禁される（reqTechなし）',
    ['NL', 'AU', 'FR', 'TH', 'SU'].every((o) => world.getAvailableAircraftCatalog(st, o).length > 0));
  // 内地師団: 12個師団が揃い第7師団の重複がない
  const homeDivs = st.bases.flatMap((b) => (b.groundUnits || []).filter((u) => /^home_(guards|\d+div)/.test(u.id)));
  const divNames = new Set(homeDivs.map((u) => u.id.replace(/_infantryWeapon|_artillery|_armor|_antiAir|_logistics|_coastalArtillery|_landingCraft|_heavyMachinery/g, '')));
  check('ステップ1: 内地12個師団（近衛・第1・2・4・5・6・8・9・10・11・12・14）が揃い第7重複なし',
    divNames.size >= 12 && !homeDivs.some((u) => u.id.startsWith('home_7div_') && u.manpower >= 7000)
    && st.bases.find((b) => b.id === 'tsitsihar').groundUnits.some((u) => u.id.startsWith('kwantung_7div')));
  // 旧セーブ補完: SUなしセーブを読み込むと陣営・拠点・外交が補完される
  const saved = JSON.parse(api.exportStrategicSaveData(st));
  delete saved.factions.SU; delete saved.diplomacy.SU;
  saved.bases = saved.bases.filter((b) => b.owner !== 'SU');
  if (saved.historical?.diplomacyPairs) Object.keys(saved.historical.diplomacyPairs).filter((k) => k.includes('SU')).forEach((k) => delete saved.historical.diplomacyPairs[k]);
  const restored = api.importStrategicSaveData(JSON.stringify(saved));
  check('ステップ1: 旧セーブにソ連陣営・拠点・外交が補完される（形式v2維持）',
    Boolean(restored.factions.SU) && restored.bases.some((b) => b.id === 'vladivostok' && b.owner === 'SU')
    && restored.diplomacy.SU.relation === -20 && saved.saveFormatVersion === 2
    && restored.fleets.some((f) => f.owner === 'SU'));
  // ステップ1監査回帰: 太平洋艦隊に巡洋艦・駆逐艦なし、I-16初期配備なし、第10師団あり
  const suShips = st.fleets.filter((f) => f.owner === 'SU').flatMap((f) => f.ships);
  check('ステップ1監査: 1935年太平洋艦隊は哨戒艦・潜水艦のみでI-16初期配備なし',
    !suShips.some((sh) => ['svetlana_cl', 'novik_dd', 'kirov_ca'].includes(sh.classKey))
    && suShips.filter((sh) => sh.classKey === 'shchuka_ss').length >= 3
    && !deployed.i16 && !deployed.hawker_demon && !deployed.seagull_v
    && (deployed.bristol_bulldog || 0) === 8);
  check('ステップ1監査: 第10師団が配置されウラジオストク—清津は1941年開通',
    st.bases.some((b) => (b.groundUnits || []).some((u) => u.id.startsWith('home_10div')))
    && st.bases.find((b) => b.id === 'vladivostok').landRoutes.find((r) => r.to === 'seishin').openedYear === 1941);
  // 海戦検出: 非交戦の同盟・中立第三者は参加しない
  const stMix = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stMix.declaredWars = [{ a: 'JP', b: 'US', year: 1941, month: 12 }];
  const dep2 = (id, lat, lon) => { const f = stMix.fleets.find((x) => x.id === id); if (f) Object.assign(f, { lat, lon, dockedBaseId: null, waypoints: [], radioSilence: false }); return f; };
  dep2('jp_1935_1st_fleet', 20, 140); dep2('su_1935_pacific', 20.2, 140.3);
  const usFleet = stMix.fleets.find((f) => f.owner === 'US' && f.ships.length > 2);
  Object.assign(usFleet, { lat: 20.1, lon: 140.6, dockedBaseId: null, waypoints: [], radioSilence: false });
  const encMix = globalThis.SolomonTacticalTransition.detectEncounters(stMix)
    .find((e) => e.fleetIds.includes('jp_1935_1st_fleet'));
  check('ステップ1監査: 非交戦のソ連艦隊は日米海戦に参加しない',
    Boolean(encMix) && !encMix.fleetIds.includes('su_1935_pacific')
    && !encMix.sideAOwners.includes('SU') && !encMix.sideBOwners.includes('SU'));
  // 勝敗判定: 日ソ戦でソ連艦沈没が戦果に数えられる
  const tacOutcome = api.evaluateScenarioOutcome({
    playerSide: 'JP', eraYear: 1945, eraMonth: 8,
    encounter: { sideAOwners: ['JP'], sideBOwners: ['SU'] },
    fleets: [
      { id: 'a', owner: 'JP', ships: [{ name: '長門', classKey: 'nagato_bb', sunk: false, parts: [] }] },
      { id: 'b', owner: 'SU', ships: [{ name: '哨戒艦', classKey: 'aux_gunboat', sunk: true, parts: [] }] }
    ],
    withdrawnFleets: [], bases: []
  });
  check('ステップ1監査: 日ソ海戦の勝敗判定でソ連損失が数えられる',
    tacOutcome.sideBNet < 0 && tacOutcome.sideANet > 0);
  // 陸路進撃ゲート: 平時にソ連拠点へ進撃できない
  const seishin = st.bases.find((b) => b.id === 'seishin');
  const marchRes = globalThis.SolomonGround.startLandMarch(seishin, 'vladivostok', null, st);
  check('ステップ1監査: 平時の非友好拠点への陸路進撃は禁止される', marchRes.ok === false);
  // 外交: 独ソ戦で米国は1941年6月に共同交戦にならない
  const st41 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.processHistoricalSystems(st41, { year: 1941, month: 6 }, []);
  check('ステップ1監査: 1941年6月にソ連と米国は共同交戦でなく英国のみ',
    hist.relationOf('SU', 'US', st41) !== 'friendly' && hist.relationOf('SU', 'UK', st41) === 'friendly'
    && hist.isWarPair('SU', 'DE', st41));
} catch (e) { check('ステップ1回帰', false, e.stack); }

// ステップ2第2段階回帰: 配分完全配線・輸送自動最適化/隘路・蘭豪仏タイ補充・外交分離（経済範囲）
try {
  const hist = globalThis.SolomonHistorical;
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(st);
  // 4. 鉄鋼配分6項目すべてが係数を動かす
  const kinds = ['naval', 'merchant', 'escort', 'aircraft', 'army', 'civilian'];
  const before = Object.fromEntries(kinds.map((k) => [k, hist.allocationFactor(st, 'JP', k)]));
  kinds.forEach((k) => {
    const stK = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(stK);
    hist.adjustAllocation(stK, 'JP', 'steel', k, 0.15);
    check(`ステップ2-2: 鉄鋼配分 ${k} を上げると生産係数が上がる`,
      hist.allocationFactor(stK, 'JP', k) > before[k] + 0.05,
      `${before[k]} -> ${hist.allocationFactor(stK, 'JP', k)}`);
  });
  // 工場生産（航空機・陸軍）と輸出余力（民需）への配線
  const facDays = (alloc) => {
    const stF = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(stF);
    if (alloc) hist.adjustAllocation(stF, 'JP', 'steel', alloc[0], alloc[1]);
    const base = stF.bases.find((b) => b.id === 'tokyo');
    ['aluminum', 'iron', 'avgas', 'ammo', 'diesel', 'machineTools'].forEach((k) => { base[k] = 5000; });
    const air = globalThis.SolomonStrategicStockpile.startFactoryProduction(stF, base, 'aircraft', world.getAvailableAircraftCatalog(stF, 'JP')[0].airKey);
    return air.job?.totalDays;
  };
  check('ステップ2-2: 航空機配分を上げると工場生産日数が短くなる', facDays(['aircraft', 0.2]) < facDays(null));
  const exportCapOf = (delta) => {
    const stE = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(stE);
    if (delta) hist.adjustAllocation(stE, 'JP', 'steel', 'civilian', delta);
    return globalThis.SolomonStrategicTrade.getExportCapacity(stE, 'JP');
  };
  check('ステップ2-2: 民需配分を上げると輸出余力が増える', exportCapOf(0.15) > exportCapOf(0));
  // 商船建造（merchant）と護衛艦建造（escort）
  const cargoGrowth = (delta) => {
    const stS = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const h = hist.ensureHistoricalSystems(stS);
    if (delta) hist.adjustAllocation(stS, 'JP', 'steel', 'merchant', delta);
    h.shipping.JP.cargo = 1000000;
    hist.processHistoricalSystems(stS, { year: 1935, month: 2 }, []);
    return h.shipping.JP.cargo;
  };
  check('ステップ2-2: 商船配分を上げると船腹の伸びが増える', cargoGrowth(0.2) > cargoGrowth(0));
  const escortDays = (delta) => {
    const stD = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(stD);
    if (delta) hist.adjustAllocation(stD, 'JP', 'steel', 'escort', delta);
    const base = stD.bases.find((b) => b.owner === 'JP' && b.isDockyard && (b.portLv || 0) >= 4);
    ['iron', 'heavyOil', 'ammo', 'cement', 'machineTools'].forEach((k) => { base[k] = 9000; });
    const dd = world.getAvailableBuildCatalog(stD, 'JP').find((c) => globalThis.SolomonShips.SHIP_CLASSES[c.classKey]?.role === 'DD');
    const r = api.startShipConstruction(stD, base, dd.classKey);
    return r.job?.totalDays;
  };
  check('ステップ2-2: 護衛艦配分を上げると駆逐艦建造日数が短くなる', escortDays(0.2) < escortDays(0));
  // 外交モーダルのスクロール保持
  const modalsSrc = fs.readFileSync(path.join(root, 'ui/strategic-modals.js'), 'utf8');
  check('ステップ2-2: 外交モーダル再描画でスクロール位置を保持する',
    modalsSrc.includes('keepScroll') && modalsSrc.includes("closest?.('.modal-card')"));
  // 5. 鉄道自動配分が逆流・振動しない（需要拠点同士では追い越さない）
  {
    const stR = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(stR);
    const rw = hist.allRailwayDefs(stR).find((r) => {
      const a = stR.bases.find((b) => b.id === r.from), b = stR.bases.find((x) => x.id === r.to);
      return a?.owner === 'JP' && b?.owner === 'JP' && (a.industry?.steelWorks || 0) > 0 && (b.industry?.steelWorks || 0) > 0;
    });
    const a = stR.bases.find((b) => b.id === rw.from), b = stR.bases.find((x) => x.id === rw.to);
    stR.bases.forEach((x) => { x.ironOre = 0; });
    a.ironOre = 1000; b.ironOre = 100;
    globalThis.SolomonStrategicTransport.processRailwayNetworkDistribution(stR);
    check('ステップ2-2: 鉄道自動配分は需要拠点から逆流・追い越しをしない',
      a.ironOre >= b.ironOre && a.ironOre + b.ironOre === 1100 && b.ironOre > 100,
      `${a.id}=${a.ironOre} ${b.id}=${b.ironOre}`);
  }
  // 隘路通知の集約
  {
    const stB = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stB.currentTurn = 10;
    const tokyo = stB.bases.find((b) => b.id === 'tokyo');
    tokyo.industryStatus = { steelWorks: { ratio: 0.4, shortageLabel: '屑鉄不足' } };
    tokyo.food = 10;
    const items = globalThis.SolomonStrategicTransport.collectLogisticsBottlenecks(stB);
    const logs = [];
    globalThis.SolomonStrategicTransport.processLogisticsReport(stB, logs);
    check('ステップ2-2: 原料不足・糧食不足が兵站隘路報告へ集約される',
      items.some((i) => i.text.includes('屑鉄不足')) && logs.some((l) => l.includes('兵站隘路報告')));
  }
  // 6. 蘭豪仏タイの輸入・供与補充
  ['NL', 'AU', 'FR', 'TH'].forEach((side) => {
    const stI = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(stI);
    stI.bases.filter((b) => b.owner === side).forEach((b) => { b.airUnits = {}; b.iron = 2000; b.ammo = 2000; });
    let delivered = 0;
    for (let i = 0; i < 30; i++) delivered += globalThis.SolomonStrategicAI.runImportedReplenishment(stI, side)?.delivered || 0;
    const airNow = stI.bases.filter((b) => b.owner === side)
      .reduce((acc, b) => acc + Object.values(b.airUnits || {}).reduce((x, v) => x + v, 0), 0);
    check(`ステップ2-2: ${side}は平時輸入で航空機を補充できる（減耗のみでない）`, delivered > 0 && airNow > 0);
  });
  {
    const stW = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(stW);
    stW.declaredWars = [{ a: 'NL', b: 'US' }, { a: 'NL', b: 'UK' }];
    check('ステップ2-2: 供給国と交戦すると輸入補充は止まる',
      globalThis.SolomonStrategicAI.importSupplyFactor(stW, 'NL', 'US') === 0
      && (globalThis.SolomonStrategicAI.runImportedReplenishment(stW, 'NL')?.delivered || 0) === 0);
    const stC = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(stC);
    stC.declaredWars = [{ a: 'NL', b: 'JP' }, { a: 'US', b: 'JP' }];
    check('ステップ2-2: 共通の敵との交戦では供与が厚くなる',
      globalThis.SolomonStrategicAI.importSupplyFactor(stC, 'NL', 'US') > 1);
  }
  // 7. 外交分離（経済・補給共有範囲）: 1935年は米英蘭豪が一括同盟でない
  check('ステップ2-2: 1935年の米英・蘭豪・日米は中立で補給共有の同盟扱いにならない',
    hist.relationOf('US', 'UK', st) === 'neutral' && hist.relationOf('NL', 'AU', st) === 'neutral'
    && hist.relationOf('JP', 'US', st) === 'neutral' && !hist.isAlliedPair('US', 'NL', st)
    && hist.relationOf('UK', 'AU', st) === 'friendly');
  {
    const st41 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st41);
    st41.historical.flags.southernIndochina = true;
    hist.processHistoricalSystems(st41, { year: 1941, month: 12 }, []);
    check('ステップ2-2: 南部仏印進駐後の1941年12月に米英蘭豪中が共同交戦関係になる',
      hist.relationOf('US', 'UK', st41) === 'friendly' && hist.relationOf('NL', 'AU', st41) === 'friendly'
      && hist.relationOf('CN', 'US', st41) === 'friendly');
    // 旧セーブの一括同盟が年代既定へ移行する
    const stOld = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const hOld = hist.ensureHistoricalSystems(stOld);
    hOld.diplomacyPairs['UK-US'].alignment = 'ally';
    hOld.diplomacyPairs['JP-US'].alignment = 'hostile';
    delete hOld.diplomacyMigrationDone; // 移行フラグのない旧セーブを再現
    hist.ensureHistoricalSystems(stOld);
    check('ステップ2-2: 旧セーブの一括同盟・敵対が年代既定へ移行する（初回のみ）',
      hOld.diplomacyPairs['UK-US'].alignment === 'neutral' && hOld.diplomacyPairs['JP-US'].alignment === 'neutral');
    // 貿易優遇は外交ペア基準
    const capNeutral = globalThis.SolomonStrategicTrade.getTradeCap(stOld, 'DE', 'machineTools');
    hOld.diplomacyPairs['DE-JP'].alignment = 'ally';
    const capAlly = globalThis.SolomonStrategicTrade.getTradeCap(stOld, 'DE', 'machineTools');
    check('ステップ2-2: 同盟国との貿易上限に優遇が付く', capAlly > capNeutral, `${capNeutral} -> ${capAlly}`);
  }
} catch (e) { check('ステップ2第2段階回帰', false, e.stack); }


// ステップ2監査回帰: 禁輸min・石炭二重計上・外交移行/1941年12月・補充停止・表示/輸出枠・中項目
try {
  const hist = globalThis.SolomonHistorical;
  const trade = globalThis.SolomonStrategicTrade;
  const transport = globalThis.SolomonStrategicTransport;
  const ai = globalThis.SolomonStrategicAI;
  const fresh = () => { const st = world.createStrategicScenarioState('long_1935_01_01', 'JP'); hist.ensureHistoricalSystems(st); return st; };

  // 高1: 全面禁輸Lv4/Lv3が個別フラグに上書きされて緩まない（小さい方）
  {
    const st = fresh();
    st.historical.flags.usScrapEmbargo1940 = true;
    st.historical.flags.usMoralEmbargo1938 = true;
    st.historical.embargo.US = 4;
    check('監査高1: 禁輸Lv4は屑鉄・工作機械・鉄鋼・鉄鉱石すべて0',
      ['scrapIron', 'machineTools', 'iron', 'ironOre'].every((k) => hist.embargoMultiplier(st, 'US', k) === 0));
    st.historical.embargo.US = 3;
    check('監査高1: 禁輸Lv3と屑鉄フラグは小さい方（屑鉄0.02・工作機械0.12・鉄鋼0.1）',
      hist.embargoMultiplier(st, 'US', 'scrapIron') === 0.02
      && hist.embargoMultiplier(st, 'US', 'machineTools') === 0.12
      && hist.embargoMultiplier(st, 'US', 'iron') === 0.1
      && hist.embargoMultiplier(st, 'US', 'ironOre') === 0.1);
  }
  // 中: 独仏工作機械の経路遮断
  {
    const st = fresh();
    const at = (y, m, partner, key) => { st.eraYear = y; st.eraMonth = m; return hist.embargoMultiplier(st, partner, key); };
    check('監査中: 独工作機械は1939年9月に細り1941年6月に途絶、仏は1940年6月停止、独は1945年5月全停止',
      at(1939, 8, 'DE', 'machineTools') === 1 && at(1939, 9, 'DE', 'machineTools') === 0.35
      && at(1941, 6, 'DE', 'machineTools') === 0
      && at(1940, 5, 'FR', 'machineTools') === 1 && at(1940, 6, 'FR', 'machineTools') === 0
      && at(1945, 4, 'DE', 'iron') === 1 && at(1945, 5, 'DE', 'iron') === 0);
  }
  // 高2: 石炭は港65%+鉄道35%の分割で総量が到着量を超えず、鉄道処理で再加算しない
  {
    const st = fresh();
    api.ensureTradePools(st);
    const contract = st.tradeContracts.find((c) => c.partner === 'MAN' && c.resourceKey === 'coal');
    contract.amountPerTurn = 200;
    st.tradeContracts = [contract];
    st.bases.filter((b) => b.owner === 'JP').forEach((b) => { b.coal = 0; });
    st.historical.railStock.JP.coal = 0;
    trade.processTradeContracts(st, []);
    const delivered = st.tradePools.MAN.coal.lastDelivered;
    const portCoal = st.bases.filter((b) => b.owner === 'JP').reduce((a, b) => a + (b.coal || 0), 0);
    const railCoal = st.historical.railStock.JP.coal;
    check('監査高2: 石炭到着分は港+鉄道の合計が配送量と一致する（二重計上なし）',
      delivered > 0 && portCoal + railCoal === delivered && railCoal === Math.round(delivered * 0.35)
      && st.historical.shipping.JP.lastCoalImport === delivered,
      `delivered=${delivered} port=${portCoal} rail=${railCoal}`);
    const railAfter = (lastImport) => {
      const stR = fresh();
      stR.historical.railStock.JP.coal = 1000;
      stR.historical.shipping.JP.lastCoalImport = lastImport;
      hist.processHistoricalSystems(stR, { year: 1935, month: 2 }, []);
      return stR.historical.railStock.JP.coal;
    };
    check('監査高2: 鉄道石炭処理で輸入分を再加算しない', railAfter(0) === railAfter(10000),
      `${railAfter(0)} vs ${railAfter(10000)}`);
  }
  // 高3: 外交移行は一回限り（成立した同盟が ensure で巻き戻らない）
  {
    const st = fresh();
    st.historical.diplomacyPairs['UK-US'].alignment = 'ally';
    st.historical.diplomacyPairs['JP-TH'].alignment = 'ally';
    hist.ensureHistoricalSystems(st);
    hist.ensureHistoricalSystems(st);
    check('監査高3: 移行済みセーブでは同盟が ensure のたびに年代既定へ戻らない',
      st.historical.diplomacyPairs['UK-US'].alignment === 'ally'
      && st.historical.diplomacyPairs['JP-TH'].alignment === 'ally');
  }
  // 高4: 1941年12月遷移（見送り時は共同交戦なし／開戦時は満州・中共含む、タイは判断経由）
  {
    const stDeclined = fresh();
    hist.processHistoricalSystems(stDeclined, { year: 1941, month: 12 }, []);
    check('監査高4: 南部仏印見送りでは1941年12月に共同交戦・交戦へ移行しない',
      hist.relationOf('US', 'UK', stDeclined) === 'neutral'
      && hist.relationOf('CN', 'US', stDeclined) === 'neutral'
      && !hist.isWarPair('JP', 'US', stDeclined) && !hist.isWarPair('MAN', 'US', stDeclined));
    const stWar = fresh();
    stWar.historical.flags.southernIndochina = true;
    hist.processHistoricalSystems(stWar, { year: 1941, month: 12 }, []);
    check('監査高4: 開戦時は満州も米英蘭豪と交戦し中共も共同交戦側、タイは判断イベント経由',
      ['US', 'UK', 'NL', 'AU'].every((x) => hist.isWarPair('MAN', x, stWar) && hist.isWarPair('JP', x, stWar))
      && hist.relationOf('CCP', 'US', stWar) === 'friendly'
      && hist.relationOf('CCP', 'UK', stWar) === 'friendly'
      && !hist.isWarPair('TH', 'US', stWar) && hist.relationOf('JP', 'TH', stWar) === 'neutral'
      && stWar.historical.pendingDecisions.includes('thai_access'));
  }
  // 高5: 蘭豪仏タイ補充の停止条件・装備上限・仏印ゲート・タイの日本原資・ボフォース年代
  {
    const prepImport = (side) => {
      const st = fresh();
      api.ensureTradePools(st);
      st.bases.filter((b) => b.owner === side).forEach((b) => { b.airUnits = {}; b.iron = 2000; b.ammo = 2000; });
      st.importReplenishment = { [side]: { credit: 1, totalAircraft: 0, totalEquipment: 0, lastSupplier: null } };
      return st;
    };
    const stPool0 = prepImport('NL');
    stPool0.tradePools.US.machineTools.stock = 0;
    stPool0.tradePools.UK.machineTools.stock = 0;
    check('監査高5: 供給国プール枯渇で輸入補充が止まる',
      (ai.runImportedReplenishment(stPool0, 'NL')?.delivered || 0) === 0);
    const stShip0 = prepImport('AU');
    stShip0.historical.shipping.AU.cargo = 0;
    check('監査高5: 船腹0で輸入補充が止まる',
      (ai.runImportedReplenishment(stShip0, 'AU')?.delivered || 0) === 0);
    const stMat0 = prepImport('FR');
    stMat0.bases.filter((b) => b.owner === 'FR').forEach((b) => { b.iron = 0; b.ammo = 0; });
    check('監査高5: 到着拠点の資材0で輸入補充が止まる',
      (ai.runImportedReplenishment(stMat0, 'FR')?.delivered || 0) === 0);
    const stFR = prepImport('FR');
    stFR.eraYear = 1940; stFR.eraMonth = 6;
    check('監査高5: 仏印は1940年6月以降英米供与が止まる',
      ai.importSupplyFactor(stFR, 'FR', 'UK') === 0 && ai.importSupplyFactor(stFR, 'FR', 'US') === 0
      && (ai.runImportedReplenishment(stFR, 'FR')?.delivered || 0) === 0);
    const stTH = prepImport('TH');
    stTH.declaredWars = [{ a: 'TH', b: 'US' }];
    stTH.bases.filter((b) => b.owner === 'JP').forEach((b) => { b.machineTools = 0; });
    const tokyoTH = stTH.bases.find((b) => b.id === 'tokyo');
    tokyoTH.machineTools = 1000;
    const thUnit = stTH.bases.filter((b) => b.owner === 'TH').flatMap((b) => b.groundUnits || [])[0];
    if (thUnit) { thUnit.equipment = {}; thUnit.manpower = 5000; }
    const thRes = ai.runImportedReplenishment(stTH, 'TH');
    check('監査: タイ供与はプレイヤー日本の工作機械を無言消費しない',
      thRes?.supplier !== 'JP' && tokyoTH.machineTools === 1000
      && !(thUnit?.equipment?.bofors_40mm > 0),
      JSON.stringify(thRes));
    const stCap = prepImport('NL');
    const nlUnit = stCap.bases.filter((b) => b.owner === 'NL').flatMap((b) => b.groundUnits || [])[0];
    if (nlUnit) { nlUnit.manpower = 1000; nlUnit.equipment = { cn_20mm_aa: 12 }; }
    stCap.bases.filter((b) => b.owner === 'NL').forEach((b) => (b.groundUnits || []).forEach((u) => {
      if (u !== nlUnit) { u.manpower = 1000; u.equipment = { cn_20mm_aa: 12 }; }
    }));
    const capRes = ai.runImportedReplenishment(stCap, 'NL');
    check('監査高5: 装備供与は部隊規模の上限を超えない',
      (capRes?.equipmentDelivered || 0) === 0, JSON.stringify(capRes));
  }
  // 高6: 輸出枠超過で配送制限、配分表示・護衛艦日数が実係数
  {
    const st = fresh();
    api.ensureTradePools(st);
    st.bases.filter((b) => b.owner === 'JP').forEach((b) => {
      b.industryDamage = { ...(b.industryDamage || {}), civilianFactory: b.industry?.civilianFactory || 0 };
      b.crudeOil = 0;
    });
    const contract = st.tradeContracts.find((c) => c.partner === 'US' && c.resourceKey === 'crudeOil');
    contract.amountPerTurn = 500;
    st.tradeContracts = [contract];
    trade.processTradeContracts(st, []);
    check('監査高6: 輸出枠0では契約配送も止まる',
      api.getExportCapacity(st, 'JP') === 0 && st.tradePools.US.crudeOil.lastDelivered === 0);
    const modalsSrc = fs.readFileSync(path.join(root, 'ui/strategic-modals.js'), 'utf8');
    check('監査高6: 配分表示は艦艇・護衛艦に実生産係数、建造日数は護衛艦係数を使う',
      modalsSrc.includes("['naval','escort'].includes(key)?global.SolomonHistorical?.productionMultiplier")
      && modalsSrc.includes("const allocKind = ['DD','PB','DE','APD'].includes(shipRole) ? 'escort' : 'naval'"));
  }
  // 中: 旧セーブ配分補完・合計正規化
  {
    const st = fresh();
    const steel = st.historical.mobilization.JP.steelAllocation;
    delete steel.escort; delete steel.civilian;
    steel.naval = 0.5;
    delete st.historical.shipping.JP.allocation.frontline;
    hist.ensureHistoricalSystems(st);
    const steelTotal = Object.values(st.historical.mobilization.JP.steelAllocation).reduce((a, v) => a + v, 0);
    const shipTotal = Object.values(st.historical.shipping.JP.allocation).reduce((a, v) => a + v, 0);
    check('監査中: 旧セーブ配分の escort/civilian 補完と合計正規化',
      st.historical.mobilization.JP.steelAllocation.escort > 0
      && st.historical.mobilization.JP.steelAllocation.civilian > 0
      && Math.abs(steelTotal - 1) < 1e-9 && Math.abs(shipTotal - 1) < 1e-9,
      `steel=${steelTotal} ship=${shipTotal}`);
  }
  // 中: 定期船団の空船出港・持戻し防止、陸路 backlog 残留防止
  {
    const st = fresh();
    const from = st.bases.find((b) => b.id === 'tokyo');
    const to = st.bases.find((b) => b.id === 'osaka');
    from.crudeOil = 0;
    const fleet = st.fleets.find((f) => f.owner === 'JP');
    Object.assign(fleet, { type: 'TP', lat: from.lat, lon: from.lon, dockedBaseId: from.id, waypoints: [], cargoLoad: {}, fuel: 1000 });
    st.autoConvoys = [{
      id: 'ac_test', name: 'テスト定期船団', owner: 'JP', fleetId: fleet.id,
      fromBaseId: from.id, toBaseId: to.id, outboundResources: ['crudeOil'], returnResources: ['ammo'],
      oneWay: false, phase: 'outbound', departedTurn: -1, active: true
    }];
    st.currentTurn = 5;
    transport.processAutoConvoyRoutes(st, []);
    check('監査中: 定期船団は空船出港せず積出港で待つ',
      fleet.dockedBaseId === from.id && !(fleet.waypoints || []).length);
    // 持戻し: 揚陸先満杯なら貨物を積んだまま停泊し、phase を反転しない
    to.crudeOil = to.maxStock?.crudeOil || 99999;
    Object.assign(fleet, { lat: to.lat, lon: to.lon, dockedBaseId: null, waypoints: [], cargoLoad: { crudeOil: 300 } });
    st.autoConvoys[0].departedTurn = 4;
    transport.processAutoConvoyRoutes(st, []);
    check('監査中: 定期船団は揚陸できない貨物を持ち戻さず停泊する',
      fleet.dockedBaseId === to.id && st.autoConvoys[0].phase === 'outbound'
      && (fleet.cargoLoad.crudeOil || 0) === 300);
    const stLand = fresh();
    stLand.landConvoys = [{
      id: 'lc_test', name: 'テスト陸路', owner: 'JP', fromBaseId: 'tokyo', toBaseId: 'sendai',
      resources: ['crudeOil'], reserveMin: 0, oneWay: false, active: true, backlog: 999,
      inTransitCargo: null, etaTurns: 0, transitTurns: 1, batchCapacity: 450
    }];
    stLand.bases.find((b) => b.id === 'tokyo').crudeOil = 0;
    transport.processLandConvoyRoutes(stLand, []);
    check('監査中: 陸路 backlog は解消後に残留しない', stLand.landConvoys[0].backlog === 0,
      `backlog=${stLand.landConvoys[0].backlog}`);
  }
  // 中: 隘路報告は鉄道容量優先・拠点集約
  {
    const st = fresh();
    st.currentTurn = 10;
    const tokyo = st.bases.find((b) => b.id === 'tokyo');
    tokyo.industryStatus = { steelWorks: { ratio: 0.4, shortageLabel: '屑鉄不足' } };
    tokyo.food = 10; tokyo.ammo = 10;
    const rw = hist.allRailwayDefs(st).find((r) => {
      const a = st.bases.find((b) => b.id === r.from), b = st.bases.find((x) => x.id === r.to);
      return a?.owner === 'JP' || b?.owner === 'JP';
    });
    const cap = hist.effectiveRailCapacity(st, rw, 'JP');
    st.historical.railUsage = { turns: { 10: { routes: { [rw.id]: { used: cap, capacity: cap } } } } };
    const items = transport.collectLogisticsBottlenecks(st);
    const tokyoItems = items.filter((i) => i.baseId === 'tokyo');
    check('監査中: 隘路報告は鉄道容量を先頭にし拠点不足を1件へ集約する',
      items[0]?.kind === 'railCapacity' && tokyoItems.length === 1
      && tokyoItems[0].text.includes('屑鉄不足') && tokyoItems[0].text.includes('糧食不足')
      && tokyoItems[0].text.includes('弾薬不足'),
      JSON.stringify(items.slice(0, 3)));
  }
  // 中: 施設損傷が屑鉄・工作機械の産出/維持に効く、収支表示が実消費と一致する
  {
    const st = fresh();
    const base = st.bases.find((b) => b.id === 'kitakyushu');
    base.industry = { ...base.industry, civilianFactory: 2, militaryFactory: 2, steelWorks: 2 };
    base.industryDamage = { civilianFactory: 2, militaryFactory: 2, steelWorks: 2 };
    base.prodPerTurn = { ...base.prodPerTurn, scrapIron: 18, machineTools: 6 };
    base.isDockyard = false;
    check('監査中: 施設全損で屑鉄回収・工作機械生産と維持消費が止まる',
      api.getEffectivePrimaryProd(base, 'scrapIron') === 0
      && api.getEffectivePrimaryProd(base, 'machineTools') === 0
      && api.getMachineToolNeed(base) === 0);
    const st2 = fresh();
    const b2 = st2.bases.find((b) => b.id === 'kitakyushu');
    b2.industryDamage = {};
    Object.assign(b2, { coal: 10, ironOre: 10, scrapIron: 0, machineTools: 2, crudeOil: 0, bauxite: 0, food: 5, ammo: 5 });
    const before = {};
    world.RESOURCE_TYPES.forEach((r) => { before[r.key] = b2[r.key] || 0; });
    const bd = api.getBaseResourceBreakdown(b2, st2.factions);
    api.processBaseIndustryAndRefining(st2);
    const mismatches = world.RESOURCE_TYPES
      .filter((r) => Math.abs(((b2[r.key] || 0) - before[r.key]) - (bd[r.key]?.net || 0)) > 1)
      .map((r) => `${r.key}: delta=${(b2[r.key] || 0) - before[r.key]} net=${bd[r.key]?.net}`);
    check('監査中: 収支表示の純増減が実処理の増減と一致する（実消費基準）',
      mismatches.length === 0, mismatches.join(' / '));
  }
  // 中: 旧セーブ負数補完、歴史小修正の供給シェア
  {
    const legacy = JSON.parse(api.exportStrategicSaveData(fresh()));
    const lb = legacy.bases.find((b) => b.id === 'tokyo');
    lb.coal = -500; lb.industryDamage = { steelWorks: 99 };
    legacy.tradeContracts[0].amountPerTurn = -100;
    legacy.diplomacy.US.relation = -999;
    legacy.stockpile = { aircraft: {}, weapons: { test_weapon: -5 } };
    const restored = api.importStrategicSaveData(JSON.stringify(legacy));
    const rb = restored.bases.find((b) => b.id === 'tokyo');
    check('監査中: 旧セーブの負数が補完される',
      rb.coal >= 0 && rb.industryDamage.steelWorks <= (rb.industry.steelWorks || 0)
      && restored.tradeContracts[0].amountPerTurn >= 0
      && restored.diplomacy.US.relation >= -100
      && restored.stockpile.weapons.test_weapon >= 0);
    const cap = world.TRADE_EXPORT_CAPACITY;
    const scrapOthers = Object.entries(cap).filter(([k]) => k !== 'US')
      .reduce((a, [, v]) => a + (v.scrapIron || 0), 0);
    check('監査歴史: 屑鉄上限は米国中心で蘭印枠があり、工作機械も米国最大',
      cap.US.scrapIron > scrapOthers && cap.NL.scrapIron > 0
      && cap.US.machineTools > cap.DE.machineTools,
      `US scrap=${cap.US.scrapIron} others=${scrapOthers}`);
  }
} catch (e) { check('ステップ2監査回帰', false, e.stack); }


// ステップ3: 上陸バランス・AI侵攻調整（揚陸上限/浜辺処理/準備共有・期限/中立上陸/AI目標選定/ソ連攻勢）
try {
  const shipApi3 = globalThis.SolomonShips;
  const ai3 = globalThis.SolomonStrategicAI;
  const mkFleet3 = (owner, classKeys) => ({
    id: `test3_${owner}_${classKeys.join('_')}`, name: 'テスト艦隊', short: 'テスト艦隊', owner, type: 'TP',
    lat: 0, lon: 0, ammoPct: 100, fuel: 9999, maxFuel: 9999, waypoints: [],
    ships: classKeys.map((k, i) => ({ name: `${k}_${i}`, classKey: k }))
  });
  {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const manila = st.bases.find((b) => b.id === 'manila');
    const tpFleet = mkFleet3('JP', ['tp_transport', 'tp_transport', 'tp_transport', 'akizuki_dd', 'akizuki_dd']);
    const troops = [{ id: 'att3', name: '上陸師団', owner: 'JP', category: 'infantry', manpower: 7000, orgPct: 100, equipment: { daihatsu_lc: 12, type92_hmg: 36 } }];
    const liftNoPrep = shipApi3.computeLandingLift(tpFleet, manila, st.factions, 1, troops, 0);
    const liftPrep = shipApi3.computeLandingLift(tpFleet, manila, st.factions, 1, troops, 4);
    check('ステップ3: 輸送船団の揚陸上限が即席上陸より大幅に大きい',
      liftNoPrep.transportShips === 3 && liftNoPrep.maxLiftMen >= 1500, `lift=${liftNoPrep.maxLiftMen}`);
    check('ステップ3: 上陸準備で揚陸上限と浜辺処理能力が上がり水際防御倍率が下がる',
      liftPrep.maxLiftMen > liftNoPrep.maxLiftMen && liftPrep.beachCap > liftNoPrep.beachCap && liftPrep.defenseMul < liftNoPrep.defenseMul,
      `noPrep=${liftNoPrep.maxLiftMen}/${liftNoPrep.beachCap} prep=${liftPrep.maxLiftMen}/${liftPrep.beachCap}`);
    const improvised = mkFleet3('US', ['omaha_cl', 'clemson_dd', 'clemson_dd']);
    const liftImp = shipApi3.computeLandingLift(improvised, manila, st.factions, 1,
      [{ id: 'att3x', name: '即席上陸隊', owner: 'US', category: 'infantry', manpower: 7000, orgPct: 100, equipment: {} }], 0);
    check('ステップ3: 輸送船なし即席上陸は小規模奇襲に留まる',
      liftImp.transportShips === 0 && liftImp.maxLiftMen <= 400, `lift=${liftImp.maxLiftMen}`);
    // 全舟艇種別が揚陸能力に数えられ、舟艇保有で兵科判定が壊れない
    const craftTroops = [{ id: 'att3b', name: '舟艇部隊', owner: 'US', category: 'infantry', manpower: 3000, orgPct: 100, equipment: { lcvp: 10, lcm: 5, lvt4: 5 } }];
    const liftCraft = shipApi3.computeLandingLift(improvised, manila, st.factions, 1, craftTroops, 0);
    check('ステップ3: LCVP/LCM/LVT等の全上陸用舟艇が揚陸能力に反映される',
      liftCraft.totalCraft >= 20 && liftCraft.maxLiftMen > liftImp.maxLiftMen, `craft=${liftCraft.totalCraft} lift=${liftCraft.maxLiftMen}`);
    check('ステップ3: 舟艇装備が多くても歩兵部隊の兵科判定が上陸舟艇にならない',
      globalThis.SolomonGround.getUnitBranchProfile({ category: 'infantry', equipment: { daihatsu_lc: 30, type92_hmg: 10 } }).isScreenBranch === true);
    // 準備度の共有・期限・敵への非共有
    const f1 = mkFleet3('JP', ['akizuki_dd']);
    const f2 = mkFleet3('JP', ['tp_transport']);
    shipApi3.recordSharedLandingPrep(f1, manila, 2, 9); shipApi3.recordSharedLandingPrep(f1, manila, 2, 10);
    check('ステップ3: 上陸準備度が別艦隊へ共有される', shipApi3.getLandingPrepPoints(f2, manila, 12) === 4);
    check('ステップ3: 上陸準備度は期限後に低下しやがて消える',
      shipApi3.getLandingPrepPoints(f2, manila, 20) === 2 && shipApi3.getLandingPrepPoints(f2, manila, 24) === 0);
    check('ステップ3: 上陸準備度は敵陣営へ共有されない',
      shipApi3.getLandingPrepPoints(mkFleet3('US', ['clemson_dd']), manila, 12) === 0);
    // 旧セーブ互換: 期限なし準備記録
    const legacyFleet = mkFleet3('JP', ['tp_transport']);
    legacyFleet.amphibPrep = { baseId: 'singapore', points: 3 };
    const singapore = st.bases.find((b) => b.id === 'singapore');
    check('ステップ3: 期限なし旧セーブの上陸準備記録でも動作する',
      shipApi3.getLandingPrepPoints(legacyFleet, singapore, 50) === 3);
  }
  {
    // 中立上陸も浜辺処理・揚陸上限に従う（全軍・全物資の即時揚陸をしない）
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const neutral = st.bases.find((b) => b.id === 'guadalcanal');
    const fleet = mkFleet3('JP', ['akizuki_dd', 'akizuki_dd']);
    fleet.lat = neutral.lat; fleet.lon = neutral.lon;
    fleet.troopLoad = [{ id: 'att3c', name: '占領隊', owner: 'JP', category: 'infantry', manpower: 7000, orgPct: 100, equipment: {} }];
    fleet.cargoLoad = { ammo: 5000, food: 5000 };
    const r = shipApi3.executeAmphibiousLanding(fleet, neutral, 'day', 1, st.factions, null, st);
    check('ステップ3: 中立上陸でも揚陸上限で部分揚陸になり残存部隊・物資が船上に残る',
      r.ok && r.totalLandedMen <= r.maxLiftMen && r.remainingMen > 0 && (fleet.cargoLoad.ammo + fleet.cargoLoad.food) > 0,
      `landed=${r.totalLandedMen} lift=${r.maxLiftMen} remain=${r.remainingMen}`);
  }
  {
    // AI侵攻: 守備の薄い目標を選び、本拠地守備を残す
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    api.declareWar(st, 'JP', 'US', []);
    const logs = [];
    ai3.runAiInvasion(st, 'US', 1935, 1, logs);
    const inv = st.fleets.find((f) => f.aiInvasionTargetId);
    const target = inv && st.bases.find((b) => b.id === inv.aiInvasionTargetId);
    const targetDef = target ? (target.groundUnits || []).filter((u) => !u.marching).reduce((a, u) => a + (u.manpower || 0), 0) : Infinity;
    const manila = st.bases.find((b) => b.id === 'manila');
    const manilaDef = (manila.groundUnits || []).filter((u) => !u.marching).reduce((a, u) => a + (u.manpower || 0), 0);
    check('ステップ3: AI侵攻は輸送能力に見合う弱い目標を選ぶ',
      Boolean(inv) && targetDef <= 700, `target=${inv?.aiInvasionTargetId} def=${targetDef}`);
    check('ステップ3: AI侵攻で本拠地守備を引き抜きすぎない', manilaDef >= 600, `manilaDef=${manilaDef}`);
    // 旧セーブ互換: aiInvasionTargetId のみの作戦でも落ちない
    if (inv) { delete inv.aiInvasion; inv.lat = target.lat; inv.lon = target.lon; inv.waypoints = []; }
    let legacyOk = true;
    try { ai3.runAiInvasion(st, 'US', 1935, 1, []); } catch { legacyOk = false; }
    check('ステップ3: 旧セーブ形式のAI侵攻作戦でも動作する', legacyOk);
  }
  {
    // 本土ゲート: 1943年に大輸送船団があっても東京・大阪へ直行しない
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.eraYear = 1943; st.eraMonth = 6;
    api.declareWar(st, 'JP', 'US', []);
    const saipan = st.bases.find((b) => b.id === 'saipan');
    saipan.owner = 'US';
    saipan.groundUnits = [{ id: 'usdiv3', name: '米海兵師団', owner: 'US', category: 'infantry', manpower: 16000, orgPct: 100, equipment: { lcvp: 24 } }];
    const fleet = mkFleet3('US', ['lst_2', 'lst_2', 'lst_2', 'liberty_tp', 'liberty_tp', 'liberty_tp', 'clemson_dd', 'clemson_dd']);
    fleet.lat = saipan.lat; fleet.lon = saipan.lon; fleet.dockedBaseId = saipan.id;
    st.fleets.push(fleet);
    ai3.runAiInvasion(st, 'US', 1943, 6, []);
    check('ステップ3: AIは前進基地と条件が揃う前に本土拠点へ直行しない',
      !['tokyo', 'osaka', 'yokosuka', 'nagoya', 'kure'].includes(fleet.aiInvasionTargetId),
      `target=${fleet.aiInvasionTargetId}`);
  }
  {
    // ソ連陸上攻勢: 1945年参戦で満州方面へ行軍を開始し、国境守備を残す
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.eraYear = 1945; st.eraMonth = 8;
    api.declareWar(st, 'SU', 'JP', []);
    api.declareWar(st, 'SU', 'MAN', []);
    const logs = [];
    ai3.runAiLandOffensive(st, 'SU', 1945, 8, logs);
    const marching = st.bases.filter((b) => b.owner === 'SU')
      .flatMap((b) => (b.groundUnits || []).filter((u) => u.marching));
    const vlad = st.bases.find((b) => b.id === 'vladivostok');
    const vladReserve = (vlad.groundUnits || []).filter((u) => !u.marching).reduce((a, u) => a + (u.manpower || 0), 0);
    check('ステップ3: ソ連が1945年に満州・朝鮮方面へ陸上攻勢を開始する',
      marching.length >= 1 && marching.every((u) => ['botanko', 'seishin', 'tsitsihar', 'hailar', 'chifeng', 'jiamusi', 'yanji', 'suifenhe', 'manzhouli', 'heihe', 'rajin'].includes(u.marching.toBaseId)),
      `marching=${marching.map((u) => u.marching.toBaseId).join(',')}`);
    check('ステップ3: ソ連攻勢でも国境拠点に守備が残る', vladReserve >= 4000, `reserve=${vladReserve}`);
  }
} catch (e) { check('ステップ3上陸・AI侵攻回帰', false, e.stack); }


// ステップ3: 無操作勝利解消・人的資源制約・外交判断保留/再表示の回帰
try {
  const hist3 = globalThis.SolomonHistorical;
  const fresh3 = () => { const st = world.createStrategicScenarioState('long_1935_01_01', 'JP'); hist3.ensureHistoricalSystems(st); return st; };
  {
    const st = fresh3();
    const score = hist3.strategicScore(st, 'JP');
    check('ステップ3: 開始時スコアは勝利目安に遠く届かない', score.total < score.victoryScore - 300, `total=${score.total}`);
    check('ステップ3: 中間目標は6件', hist3.OBJECTIVES.length === 6);
    // 開戦見送りのまま1949年到達しても勝利にならない
    const j = hist3.finalJudgmentFor(st, { year: 1949, month: 1 });
    check('ステップ3: 南部仏印見送りの存続は勝利にならない', j.result !== '勝利' && j.result !== '大勝利' && !j.pacificWar, j.result);
    // 外交スコアは承認で増え、見送りでは増えない（逆転防止）
    st.eraYear = 1940; st.eraMonth = 3;
    const dip0 = hist3.strategicScore(st, 'JP').parts.diplomacy;
    hist3.applyDecision(st, 'wang_regime', false, []);
    const dipDeclined = hist3.strategicScore(st, 'JP').parts.diplomacy;
    hist3.reopenDecision(st, 'wang_regime', []);
    hist3.applyDecision(st, 'wang_regime', true, []);
    const dipAccepted = hist3.strategicScore(st, 'JP').parts.diplomacy;
    check('ステップ3: 外交判断の承認がスコアで見送りを下回らない', dipDeclined === dip0 && dipAccepted > dipDeclined,
      `${dip0}->${dipDeclined}->${dipAccepted}`);
  }
  {
    // 積極策（南方確保＋目標達成＋本土保持）では勝利可能
    const st = fresh3();
    st.historical.flags.southernIndochina = true;
    ['batavia', 'singapore'].forEach((id) => { st.bases.find((b) => b.id === id).owner = 'JP'; });
    st.historical.objectives = { a: { achieved: true, bonus: 150 }, b: { achieved: true, bonus: 110 }, c: { achieved: true, bonus: 120 }, d: { achieved: true, bonus: 130 } };
    const j = hist3.finalJudgmentFor(st, { year: 1949, month: 1 });
    check('ステップ3: 史実に沿った積極策では勝利できる', ['勝利', '大勝利'].includes(j.result), `${j.result} score=${j.score}`);
    // 判定モーダル配線: acknowledgeJudgment で continueAfterJudgment が立つ
    st.historical.finalJudgment = j; st.historical.judgmentPendingModal = true;
    const ack = hist3.acknowledgeJudgment(st, true);
    check('ステップ3: 判定後継続が配線されている', ack.ok && st.historical.continueAfterJudgment === true && st.historical.judgmentPendingModal === false);
  }
  {
    // 判断の保留・再表示・見送り再提示間隔
    const st = fresh3(); st.currentTurn = 100; st.eraYear = 1940; st.eraMonth = 10;
    st.historical.pendingDecisions = ['tripartite'];
    hist3.holdDecision(st, 'tripartite', []);
    check('ステップ3: 判断を保留できる', st.historical.heldDecisions.includes('tripartite') && !st.historical.pendingDecisions.includes('tripartite'));
    check('ステップ3: 保留中は自動再提示されない', (() => { hist3.processHistoricalSystems(st, { year: 1940, month: 10 }, []); return !st.historical.pendingDecisions.includes('tripartite'); })());
    const reopened = hist3.reopenDecision(st, 'tripartite', []);
    check('ステップ3: 保留判断を再表示できる', reopened.ok && st.historical.pendingDecisions.includes('tripartite'));
    hist3.applyDecision(st, 'tripartite', false, []);
    check('ステップ3: 見送りは約1年後に再提示される', st.historical.decisionRetryAfter.tripartite === 100 + 120);
    const st2 = fresh3(); st2.currentTurn = 900; st2.eraYear = 1942; st2.eraMonth = 6;
    hist3.applyDecision(st2, 'thai_burma_railway', false, []);
    check('ステップ3: 泰緬鉄道の見送り再提示は約4か月後', st2.historical.decisionRetryAfter.thai_burma_railway === 900 + 40);
    const st3 = fresh3(); st3.currentTurn = 900; st3.eraYear = 1942; st3.eraMonth = 6;
    hist3.applyDecision(st3, 'thai_burma_railway', true, []); // 条件未達
    check('ステップ3: 泰緬鉄道の条件未達再提示も約4か月後で整合', st3.historical.decisionRetryAfter.thai_burma_railway === 900 + 40);
    check('ステップ3: 判断状態一覧に保留・見送りが出る',
      hist3.decisionStatus(st).some((d) => d.id === 'tripartite' && d.status === 'declined' && d.canReconsider));
  }
  {
    // 人的資源: 初期プールは総枠の一部で上限がある
    const st = fresh3(); const mob = st.historical.mobilization.JP;
    check('ステップ3: 人的資源プールが総枠より小さく上限内',
      mob.manpower > 0 && mob.manpower <= hist3.mobilizationCap('JP', 'manpower', mob.level) && mob.manpower < 1000000,
      `manpower=${mob.manpower}`);
    // 支援兵科編成は人的資源と熟練工の両方を消費する
    const man0 = mob.manpower, sk0 = mob.skilled;
    const form = hist3.startUnitFormation(st, 'tokyo', 'signals');
    check('ステップ3: 支援兵科編成が人的資源・熟練工を消費する',
      form.ok && mob.manpower === man0 - 300 && mob.skilled < sk0, form.reason || '');
    // 熟練工不足では編成できない
    mob.skilled = 0;
    check('ステップ3: 熟練工不足では支援兵科を編成できない', !hist3.startUnitFormation(st, 'osaka', 'engineer').ok);
    // 補充は陣営あたり上限で制限される
    const st4 = fresh3(); st4.historical.mobilization.JP.manpower = 500000;
    st4.bases.forEach((b) => { if (b.owner === 'JP') { (b.groundUnits || []).forEach((u) => { u.establishment = 10000; u.manpower = 1000; }); b.food = 9999; } });
    const before4 = st4.historical.mobilization.JP.manpower;
    hist3.processHistoricalSystems(st4, { year: 1935, month: 2 }, []);
    const spent = before4 - st4.historical.mobilization.JP.manpower;
    check('ステップ3: 部隊補充に陣営あたり上限がある', spent > 0 && spent <= 2000, `spent=${spent}`);
    // 航空機損失で搭乗員が減る（照合）
    const st5 = fresh3();
    hist3.processHistoricalSystems(st5, { year: 1935, month: 2 }, []);
    let toLose5 = 30;
    st5.bases.forEach((b) => { if (b.owner !== 'JP' || toLose5 <= 0) return;
      Object.keys(b.airUnits || {}).forEach((k) => { const take = Math.min(b.airUnits[k] || 0, toLose5); b.airUnits[k] -= take; toLose5 -= take; }); });
    const acBefore = st5.historical.mobilization.JP.aircrew;
    hist3.processHistoricalSystems(st5, { year: 1935, month: 2 }, []);
    check('ステップ3: 航空機損失で搭乗員が減る', st5.historical.mobilization.JP.aircrew < acBefore + 16,
      `${acBefore}->${st5.historical.mobilization.JP.aircrew}`);
    // 艦艇建造は乗員需要と熟練工で制限される
    const st6 = fresh3(); st6.eraYear = 1938;
    st6.historical.mobilization.JP.navalCrew = 1000;
    check('ステップ3: 乗員不足では起工できない', !hist3.canStartShipConstruction(st6, st6.bases.find((b) => b.id === 'tokyo'), 'kagero_dd').ok);
    // 旧セーブ（新フィールド欠落・巨大プール）でも動作し上限へ移行する
    const st7 = fresh3();
    delete st7.historical.heldDecisions; delete st7.historical.decisionRetryAfter; delete st7.historical.objectives;
    delete st7.historical.manpowerModelV2; st7.historical.mobilization.JP.manpower = 99999999;
    hist3.ensureHistoricalSystems(st7);
    check('ステップ3: 旧セーブの新フィールド欠落と巨大プールが補完される',
      Array.isArray(st7.historical.heldDecisions) && st7.historical.mobilization.JP.manpower <= hist3.mobilizationCap('JP', 'manpower', st7.historical.mobilization.JP.level));
  }
} catch (e) { check('ステップ3勝利・人的資源・判断回帰', false, e.stack); }

// ステップ3監査回帰: 浜辺共有・非交戦ゲート・本土判定・判断保留の防御・照合基準
try {
  const shipApiA = globalThis.SolomonShips;
  const histA = globalThis.SolomonHistorical;
  const mkFleetA = (owner, classKeys) => ({
    id: `audit_${owner}_${Math.random()}`, name: '監査艦隊', short: '監査艦隊', owner, type: 'TP',
    lat: 0, lon: 0, ammoPct: 100, fuel: 9999, maxFuel: 9999, waypoints: [],
    ships: classKeys.map((k, i) => ({ name: `${k}_a${i}`, classKey: k }))
  });
  {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const neutral = st.bases.find((b) => b.id === 'guadalcanal');
    let landedTotal = 0;
    for (let i = 0; i < 3; i++) {
      const f = mkFleetA('JP', ['tp_transport', 'tp_transport', 'tp_transport']);
      f.lat = neutral.lat; f.lon = neutral.lon;
      f.troopLoad = [{ id: `audit_t${i}`, name: '上陸隊', owner: 'JP', category: 'infantry', manpower: 7000, orgPct: 100, equipment: {} }];
      const r = shipApiA.executeAmphibiousLanding(f, neutral, 'day', 5, st.factions, null, st);
      if (r.ok) landedTotal += r.totalLandedMen;
    }
    const capTotal = shipApiA.computeLandingLift(mkFleetA('JP', ['tp_transport']), neutral, st.factions, 5, [], 0).beachCapTotal;
    check('ステップ3監査: 浜辺処理上限は艦隊分割で突破できない', landedTotal <= capTotal, `landed=${landedTotal} cap=${capTotal}`);
    // 非交戦国への上陸は実行関数側で止まる
    const manila = st.bases.find((b) => b.id === 'manila');
    const f2 = mkFleetA('JP', ['tp_transport']);
    f2.troopLoad = [{ id: 'audit_t9', name: '上陸隊', owner: 'JP', category: 'infantry', manpower: 2000, orgPct: 100, equipment: {} }];
    const r2 = shipApiA.executeAmphibiousLanding(f2, manila, 'day', 5, st.factions, null, st);
    check('ステップ3監査: 非交戦国への強襲上陸は実行できない', !r2.ok && manila.owner === 'US', r2.reason || '');
    // 輸送系不在は駆逐艦多数でも360名まで
    const ddFleet = mkFleetA('JP', Array(10).fill('akizuki_dd'));
    const liftDd = shipApiA.computeLandingLift(ddFleet, manila, st.factions, 6,
      [{ id: 'audit_t10', name: '即席隊', owner: 'JP', category: 'infantry', manpower: 7000, orgPct: 100, equipment: {} }], 4);
    check('ステップ3監査: 輸送系不在の即席上陸は総量360名まで', liftDd.maxLiftMen <= 360, `lift=${liftDd.maxLiftMen}`);
    // 海外要衝は本土扱いしない
    const singapore = st.bases.find((b) => b.id === 'singapore');
    check('ステップ3監査: シンガポール等の海外要衝は本土判定にならない',
      world.isHomelandBase(singapore, 'UK') === false && world.isHomelandBase(st.bases.find((b) => b.id === 'tokyo'), 'JP') === true);
    // 準備度増加は1ターン+2まで、消費は交互艦隊でも共有される
    const fA = mkFleetA('JP', ['akizuki_dd']); const fB = mkFleetA('JP', ['akizuki_dd']);
    const target = st.bases.find((b) => b.id === 'rabaul');
    shipApiA.recordSharedLandingPrep(fA, target, 2, 20);
    shipApiA.recordSharedLandingPrep(fB, target, 2, 20);
    check('ステップ3監査: 準備度増加は1ターン合計+2まで', shipApiA.getLandingPrepPoints(fA, target, 20) === 2);
  }
  {
    // 判断: 泰緬鉄道は起点友好必須・公路で時機逸失にならない・retry可視化・期限ガード
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.eraYear = 1942; st.eraMonth = 6; st.currentTurn = 900;
    const moulmein = st.bases.find((b) => b.id === 'moulmein'); moulmein.owner = 'JP';
    const r = histA.startRailwayConstruction(st, 'kanchanaburi', 'newRail', 'moulmein', { waiveEngineers: true, owner: 'JP' });
    check('ステップ3監査: 泰緬鉄道は起点カンチャナブリ友好でなければ着工できない', !r.ok, r.reason || '');
    st.facilityQueue = [{ kind: 'railwayConstruction', constructionKind: 'newRoad', railwayId: 'kanchanaburi|moulmein' }];
    histA.processHistoricalSystems(st, { year: 1942, month: 6 }, []);
    check('ステップ3監査: 公路工事で泰緬鉄道判断は時機逸失にならない',
      st.historical.decisionsDone.thai_burma_railway !== 'expired');
    const st2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st2.eraYear = 1945; st2.eraMonth = 6;
    const r2 = histA.applyDecision(st2, 'tripartite', true, []);
    check('ステップ3監査: 期限切れ判断は実行できない', !r2.ok && st2.historical.decisionsDone.tripartite === 'expired');
    // 状態正規化: pendingに実行済み・重複・未知IDが残らない
    const st3 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st3.historical.decisionsDone = { tripartite: 'accepted' };
    st3.historical.pendingDecisions = ['tripartite', 'tripartite', 'unknown_id', 'wang_regime'];
    st3.historical.heldDecisions = ['wang_regime', 'unknown_id'];
    histA.ensureHistoricalSystems(st3);
    check('ステップ3監査: 判断状態が正規化される',
      JSON.stringify(st3.historical.pendingDecisions) === JSON.stringify(['wang_regime']) && st3.historical.heldDecisions.length === 0);
    // ヴィシー化だけでは外交スコアが増えない
    const st4 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const before = histA.strategicScore(st4, 'JP').diplomacy;
    histA.processHistoricalSystems(st4, { year: 1940, month: 6 }, []);
    check('ステップ3監査: 仏印進駐なしでは外交スコアが増えない',
      histA.strategicScore(st4, 'JP').diplomacy === before,
      `${before}->${histA.strategicScore(st4, 'JP').diplomacy}`);
  }
} catch (e) { check('ステップ3監査回帰', false, e.stack); }


// 総点検監査（2026-12-15）回帰: 主要修正の実内容チェック
try {
  const econ = globalThis.SolomonStrategicEconomy, trade = globalThis.SolomonStrategicTrade;
  const hist = globalThis.SolomonHistorical, ground = globalThis.SolomonGround;
  const ships = globalThis.SolomonShips, recon = globalThis.SolomonReconCombat;
  const tech = globalThis.SolomonTechTree, so = globalThis.SolomonAirStandingOrders;
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const base = st.bases.find((b) => b.owner === 'JP');
  base.ammo = 999999;
  const stored = econ.addToBaseMax(base, 'ammo', 100);
  check('監査: 上限超過在庫への加算で在庫が減らない', base.ammo === 999999 && stored === 0);
  check('監査: addToBaseMax は NaN を格納しない', econ.addToBaseMax(base, 'ammo', NaN) === 0 && Number.isFinite(base.ammo));
  check('監査: 常設命令の方位000°が保持される', so.normalizeOrder({ mission: 'recon', bearingDeg: 0 }).bearingDeg === 0);
  check('監査: CVL/CVE/DE 役割定義と空母判定', Boolean(ships.SHIP_ROLE_DEFS.CVL && ships.SHIP_ROLE_DEFS.CVE && ships.SHIP_ROLE_DEFS.DE)
    && ships.isCarrierRole('CVL') && ships.isCarrierRole('CVE') && !ships.isCarrierRole('DD'));
  check('監査: railway 地形がある', ground.LAND_TERRAIN_TYPES.railway.speedMul > 1);
  const splitBase = { owner: 'JP', groundUnits: [{ id: 'u1', name: '小部隊', owner: 'JP', category: 'infantry', manpower: 60, establishment: 60, orgPct: 100,
    equipment: { type38_rifle: 10, type92_howitzer: 2, type89_tank: 1, type88_aa: 1, truck: 1 } }] };
  const splitRes = ground.splitUnitByBranch(splitBase, 'u1');
  check('監査: 兵科分割で兵力が増殖しない', splitRes.ok
    && splitBase.groundUnits.reduce((a, u) => a + u.manpower, 0) === 60
    && new Set(splitBase.groundUnits.map((u) => u.id)).size === splitBase.groundUnits.length,
    JSON.stringify(splitBase.groundUnits.map((u) => [u.id, u.manpower])));
  const neutral = st.bases.find((b) => b.id === 'guam') || st.bases[0];
  neutral.owner = 'NEUTRAL'; neutral.groundBattle = null;
  neutral.groundUnits = [
    { id: 'n1', name: '日本歩兵', owner: 'JP', category: 'infantry', manpower: 1000, orgPct: 100, equipment: {}, operationOrder: 'attack' },
    { id: 'n2', name: '米歩兵', owner: 'US', category: 'infantry', manpower: 1000, orgPct: 100, equipment: {}, operationOrder: 'attack' }
  ];
  st.declaredWars = [{ a: 'JP', b: 'US', year: 1941, month: 12 }];
  ground.resolveBaseGroundBattle(neutral, st, 'JP', 72);
  check('監査: 中立拠点で敵対同居時は即占領しない', neutral.owner === 'NEUTRAL' && neutral.groundBattle?.contested === true);
  check('監査: 同一陣営・中立への宣戦を拒否する', trade.declareWar(st, 'JP', 'JP', []).ok === false
    && trade.declareWar(st, 'JP', 'NEUTRAL', []).ok === false);
  trade.makePeace(st, 'JP', 'US', []);
  check('監査: 停戦で declaredWars が除去される', !(st.declaredWars || []).some((w) => [w.a, w.b].includes('JP') && [w.a, w.b].includes('US')));
  check('監査: NaN 契約・配分を拒否する', trade.setTradeContract(st, 'JP', 'US', 'crudeOil', NaN).ok === false
    && hist.adjustAllocation(st, 'JP', 'shipping', 'frontline', NaN).ok === false);
  check('監査: 陣営別研究速度と原爆限定', tech.RESEARCH_SPEED.TH < tech.RESEARCH_SPEED.JP
    && tech.NUKE_ALLOWED_SIDES.includes('JP') && !tech.NUKE_ALLOWED_SIDES.includes('TH'));
  const firstNode = tech.TECH_TREE_DEFS.JP[0];
  check('監査: 基礎ノード詳細が空でない', tech.getNodeEffectDetails(firstNode, 'JP', st.factions.JP).lines.length > 0);
  const est1 = recon.generateEstimatedReport({ type: 'CV', ships: [] }, 1);
  check('監査: 接触lv1推定は艦種不明の粗い表示', typeof est1.roles === 'string');
  check('監査: 発見ログ整形でlv1は艦隊名を伏せる',
    recon.formatReconEventText({ type: 'discovered', detailLevel: 1, spotterName: '索敵隊', distanceNm: 100, targetFleet: { name: '秘密艦隊' } }).includes('正体不明'));
  const outcome = globalThis.SolomonTacticalAI.evaluateScenarioOutcome({
    fleets: [], withdrawnFleets: [], bases: [], playerSide: 'JP',
    sunkShipRecords: [{ owner: 'US', fleetId: 'fx', ship: { name: '記録艦', classKey: Object.keys(ships.SHIP_CLASSES).find((k) => ships.SHIP_CLASSES[k].role === 'CV') } }]
  });
  check('監査: 作戦報告が沈没記録を数える', JSON.stringify(outcome).includes('記録艦'), JSON.stringify(outcome).slice(0, 200));
  const saved = JSON.parse(api.exportStrategicSaveData(st));
  saved.buildQueue = [{ kind: 'ship', daysLeft: null, totalDays: 30 }];
  saved.bases.push({ ...saved.bases[0] });
  const imported = api.importStrategicSaveData(JSON.stringify(saved));
  check('監査: 読込で重複拠点除去とキュー正規化', new Set(imported.bases.map((b) => b.id)).size === imported.bases.length
    && imported.buildQueue[0].daysLeft === 30 && imported.saveFormatVersion === 2);
} catch (e) { check('総点検監査回帰', false, e.stack); }


// 拠点拡充（中国・満州・ソ連）回帰
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const NEW_CN = ['hefei','xiangyang','yichang','hengyang','shaoguan','ganzhou','wenzhou','baoji','yinchuan','urumqi','dali'];
  const NEW_MAN = ['jilin','jiamusi','yanji','tonghua','chifeng','hailar','andong','yingkou'];
  const NEW_SU = ['ussuriysk','blagoveshchensk','svobodny','ulan_ude','irkutsk','komsomolsk','nikolaevsk'];
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  check('拠点拡充: 中国11・満州8・ソ連7・広州湾・豊原が実在し所有者が正しい',
    NEW_CN.every((id) => byId.get(id)?.owner === 'CN') && NEW_MAN.every((id) => byId.get(id)?.owner === 'MAN')
    && NEW_SU.every((id) => byId.get(id)?.owner === 'SU') && byId.get('zhanjiang')?.owner === 'FR' && byId.get('toyohara')?.owner === 'JP',
    `bases=${st.bases.length}`);
  check('拠点拡充: 新拠点に人口・地形・守備隊・陸路接続がある',
    [...NEW_CN, ...NEW_MAN, ...NEW_SU, 'zhanjiang', 'toyohara'].every((id) => { const b = byId.get(id);
      return b && b.population > 0 && b.battleTerrain && (b.groundUnits || []).length > 0 && (b.landRoutes || []).length > 0; }));
  const railDefs = world.STRATEGIC_RAILWAYS;
  check('拠点拡充: 全鉄道路線の両端拠点が実在する',
    railDefs.every((rw) => byId.has(rw.from) && byId.has(rw.to)),
    railDefs.filter((rw) => !byId.has(rw.from) || !byId.has(rw.to)).map((rw) => rw.id).join(','));
  check('拠点拡充: 分割路線（粤漢・安奉・滇緬・シベリア鉄道）が新拠点を経由する',
    byId.get('hengyang').landRoutes.some((r) => r.to === 'shaoguan')
    && byId.get('andong').landRoutes.some((r) => r.to === 'benxi') && byId.get('benxi').landRoutes.some((r) => r.to === 'mukden') && !byId.get('andong').landRoutes.some((r) => r.to === 'mukden')
    && byId.get('dali').landRoutes.some((r) => r.to === 'kunming')
    && byId.get('irkutsk').landRoutes.some((r) => r.to === 'ulan_ude')
    && !byId.get('changsha').landRoutes.some((r) => r.to === 'guangzhou'));
  check('拠点拡充: 援蒋ルートが新拠点を経由する',
    world.AID_CHIANG_ROUTES.find((r) => r.id === 'aid_northwest').pathNodeIds.includes('urumqi')
    && world.AID_CHIANG_ROUTES.find((r) => r.id === 'aid_burma_road').pathNodeIds.includes('dali')
    && world.AID_CHIANG_ROUTES.find((r) => r.id === 'aid_hk_canton').pathNodeIds.includes('hengyang'));
  check('拠点拡充監査: 佳木斯鉄道は図佳1937・綏佳1940、吉林-牡丹江直通なし、ソ連線は広軌',
    railDefs.find((r) => r.id === 'jiamusi|botanko')?.openedYear === 1937
    && railDefs.find((r) => r.id === 'harbin|jiamusi')?.openedYear === 1940
    && !railDefs.some((r) => r.id === 'jilin|botanko' || r.id === 'hsinking|botanko')
    && railDefs.find((r) => r.id === 'vladivostok|ussuriysk')?.gauge === 'broad'
    && byId.get('ussuriysk').short === 'ヴォロシーロフ');
  check('拠点拡充監査: 援蒋遮断要衝が新経由地を含む',
    world.AID_CHIANG_ROUTES.find((r) => r.id === 'aid_hk_canton').chokepointIds.includes('hengyang')
    && world.AID_CHIANG_ROUTES.find((r) => r.id === 'aid_burma_road').chokepointIds.includes('dali')
    && !world.AID_CHIANG_ROUTES.find((r) => r.id === 'aid_indochina').chokepointIds.includes('nanning'));
  check('拠点拡充監査: 海路が双方向で内陸港へ入らない',
    st.bases.every((b) => (b.routes || []).every((r) => byId.get(r.to)?.routes?.some((x) => x.to === b.id) && (byId.get(r.to)?.portLv || 0) > 0)));
  // 旧セーブ補完: 新拠点を除去し、旧直通路線を残したセーブを読み込む
  const saved = JSON.parse(api.exportStrategicSaveData(st));
  const drop = new Set([...NEW_CN, ...NEW_MAN, ...NEW_SU, 'zhanjiang', 'toyohara']);
  saved.bases = saved.bases.filter((b) => !drop.has(b.id));
  const cs = saved.bases.find((b) => b.id === 'changsha');
  cs.landRoutes = [...(cs.landRoutes || []), { to: 'guangzhou', terrain: 'railway', name: '粤漢線南段（旧）', railwayId: 'changsha|guangzhou', kind: 'railway', nm: 300 }];
  const restored = api.importStrategicSaveData(JSON.stringify(saved));
  const rById = new Map(restored.bases.map((b) => [b.id, b]));
  check('拠点拡充: 旧セーブへ新拠点と新路線が補完され旧直通が除去される（形式v2維持）',
    [...drop].every((id) => rById.has(id)) && rById.get('changsha').landRoutes.some((r) => r.to === 'hengyang')
    && !rById.get('changsha').landRoutes.some((r) => r.to === 'guangzhou') && restored.saveFormatVersion === 2,
    `bases=${restored.bases.length}`);
} catch (e) { check('拠点拡充回帰', false, e.stack); }

// 拠点拡充（南方資源圏32）回帰
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const NEW_NL = ['jakarta','medan','tarakan','banjarmasin','makassar','menado','kupang','ambon','sorong'];
  const NEW_UK = ['kuala_lumpur','ipoh','penang','kuching','miri','sandakan','mandalay','myitkyina','toungoo','moulmein'];
  const NEW_FR = ['vientiane','luang_prabang','da_nang'];
  const NEW_TH = ['chiang_mai','khorat','hat_yai','kanchanaburi'];
  const NEW_US = ['baguio','legazpi','cebu','iloilo','zamboanga','puerto_princesa'];
  const NEW_SOUTH = [...NEW_NL, ...NEW_UK, ...NEW_FR, ...NEW_TH, ...NEW_US];
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  check('南方拠点拡充: 蘭印9・英領10・仏印3・タイ4・フィリピン6が実在し所有者が正しい',
    NEW_NL.every((id) => byId.get(id)?.owner === 'NL') && NEW_UK.every((id) => byId.get(id)?.owner === 'UK')
    && NEW_FR.every((id) => byId.get(id)?.owner === 'FR') && NEW_TH.every((id) => byId.get(id)?.owner === 'TH')
    && NEW_US.every((id) => byId.get(id)?.owner === 'US') && st.bases.length === 257,
    `bases=${st.bases.length}`);
  check('南方拠点拡充: 新拠点に地形・守備隊と陸路または海路接続がある',
    NEW_SOUTH.every((id) => { const b = byId.get(id);
      return b && b.battleTerrain && (b.groundUnits || []).length > 0
        && ((b.landRoutes || []).length > 0 || (b.routes || []).length > 0); }));
  check('南方拠点拡充: 資源は集約拠点から分割され総量が膨らんでいない',
    (() => { const sum = (owner, key) => st.bases.filter((b) => b.owner === owner)
        .reduce((a, b) => a + (b.industry?.[key] || 0), 0);
      return sum('NL', 'oilField') === 10 && sum('NL', 'bauxiteMine') === 1
        && byId.get('batavia').industry.oilField === 5 && byId.get('tarakan').industry.oilField === 1
        && byId.get('balikpapan').industry.oilField === 2 && byId.get('medan').industry.refinery === 1
        && byId.get('singapore').industry.ironMine === 0 && byId.get('kuala_lumpur').industry.ironMine === 1
        && byId.get('sorong').industry.oilField === 0; })(),
    `NL oil=${st.bases.filter((b) => b.owner === 'NL').reduce((a, b) => a + (b.industry?.oilField || 0), 0)}`);
  const railDefs = world.STRATEGIC_RAILWAYS;
  check('南方拠点拡充: マレー縦貫・ビルマ鉄道・仏印縦貫が新拠点を経由し直通が残っていない',
    byId.get('hat_yai').landRoutes.some((r) => r.to === 'ipoh')
    && byId.get('mandalay').landRoutes.some((r) => r.to === 'lashio')
    && byId.get('da_nang').landRoutes.some((r) => r.to === 'saigon')
    && !railDefs.some((r) => r.id === 'bangkok|singapore' || r.id === 'rangoon|lashio' || r.id === 'hanoi|saigon')
    && railDefs.find((r) => r.id === 'kuala_lumpur|singapore')?.gauge === 'metre'
    && railDefs.find((r) => r.id === 'mandalay|myitkyina')?.gauge === 'metre'
    && railDefs.find((r) => r.id === 'manila|legazpi')?.openedYear === 1938);
  check('南方拠点拡充: ビルマ・ルートがタウングー・マンダレーを経由し遮断要衝に含む',
    world.AID_CHIANG_ROUTES.find((r) => r.id === 'aid_burma_road').pathNodeIds.includes('mandalay')
    && world.AID_CHIANG_ROUTES.find((r) => r.id === 'aid_burma_road').chokepointIds.includes('toungoo'));
  check('南方拠点拡充: 海路が双方向で内陸港へ入らない',
    st.bases.every((b) => (b.routes || []).every((r) => byId.get(r.to)?.routes?.some((x) => x.to === b.id) && (byId.get(r.to)?.portLv || 0) > 0)));
  // 旧セーブ補完: 新拠点を除去し、旧直通路線を残したセーブを読み込む
  const saved = JSON.parse(api.exportStrategicSaveData(st));
  const drop = new Set(NEW_SOUTH);
  saved.bases = saved.bases.filter((b) => !drop.has(b.id));
  const bk = saved.bases.find((b) => b.id === 'bangkok');
  bk.landRoutes = [...(bk.landRoutes || []), { to: 'singapore', terrain: 'railway', name: 'マレー縦貫鉄道（旧）', railwayId: 'bangkok|singapore', kind: 'railway', nm: 800 }];
  const restored = api.importStrategicSaveData(JSON.stringify(saved));
  const rById = new Map(restored.bases.map((b) => [b.id, b]));
  check('南方拠点拡充: 旧セーブへ新拠点と分割路線が補完され旧直通が除去される（形式v2維持）',
    NEW_SOUTH.every((id) => rById.has(id)) && rById.get('bangkok').landRoutes.some((r) => r.to === 'hat_yai')
    && !rById.get('bangkok').landRoutes.some((r) => r.to === 'singapore') && restored.saveFormatVersion === 2,
    `bases=${restored.bases.length}`);
  // 監査回帰: 軌間・内陸港・泰緬端点・使用権・旧セーブ資源二重計上
  check('南方監査: シャム東北線はメーター軌（東北本線と誤判定しない）',
    railDefs.find((r) => r.id === 'bangkok|khorat')?.gauge === 'metre');
  check('南方監査: クアラルンプールは内陸拠点で海路・港湾を持たない',
    byId.get('kuala_lumpur').portLv === 0 && byId.get('kuala_lumpur').routes.length === 0
    && !byId.get('singapore').routes.some((r) => r.to === 'kuala_lumpur'));
  check('南方監査: 泰緬鉄道候補はカンチャナブリ—モールメインで国境陸路は完成前なし',
    globalThis.SolomonHistorical.NEW_LINE_CANDIDATES.some((c) => c.from === 'kanchanaburi' && c.to === 'moulmein' && !c.legacyOnly)
    && !byId.get('kanchanaburi').landRoutes.some((r) => r.to === 'moulmein'));
  {
    const stA = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stA.eraYear = 1941; stA.eraMonth = 12; stA.currentTurn = 850;
    globalThis.SolomonHistorical.applyDecision(stA, 'thai_access', true, []);
    globalThis.SolomonHistorical.applyDecision(stA, 'southern_indochina', true, []);
    const aById = new Map(stA.bases.map((b) => [b.id, b]));
    check('南方監査: タイ通行・南部仏印の使用権が新拠点へ及ぶ',
      ['chiang_mai','khorat','hat_yai','kanchanaburi','da_nang','vientiane'].every((id) => aById.get(id).accessOwner === 'JP'));
  }
  {
    const savedOld = JSON.parse(api.exportStrategicSaveData(st));
    savedOld.bases = savedOld.bases.filter((b) => !NEW_SOUTH.includes(b.id));
    const ob = savedOld.bases.find((b) => b.id === 'batavia'); ob.industry.oilField = 5; ob.industry.bauxiteMine = 2;
    const ok2 = savedOld.bases.find((b) => b.id === 'balikpapan'); ok2.industry.oilField = 4;
    const restoredOld = api.importStrategicSaveData(JSON.stringify(savedOld));
    const nlOil = restoredOld.bases.filter((b) => b.owner === 'NL').reduce((a, b) => a + (b.industry?.oilField || 0), 0);
    check('南方監査: 拡充前セーブでも蘭印油田総量が膨らまない', nlOil === 10, `NL oil=${nlOil}`);
  }

  // 南方監査提案の実装: 守備隊史実規模化・マンダレー河川港・仏印縦貫段階開通
  {
    const totalMp = (owner) => st.bases.filter((b) => b.owner === owner)
      .reduce((a, b) => a + (b.groundUnits || []).filter((u) => u.owner === owner).reduce((x, u) => x + (u.manpower || 0), 0), 0);
    check('南方提案: 蘭印・仏印・タイ守備隊が1935年平時規模へ増強（動員総数は入れない）',
      totalMp('NL') === 26700 && totalMp('FR') === 25600 && totalMp('TH') === 17200
      && byId.get('jakarta').groundUnits.reduce((a, u) => a + u.manpower, 0) === 10000
      && byId.get('hanoi').groundUnits.reduce((a, u) => a + u.manpower, 0) === 11000
      && byId.get('bangkok').groundUnits.reduce((a, u) => a + u.manpower, 0) === 9000
      && byId.get('hat_yai').groundUnits.reduce((a, u) => a + u.manpower, 0) === 700,
      `NL=${totalMp('NL')} FR=${totalMp('FR')} TH=${totalMp('TH')}`);
    const mand = byId.get('mandalay');
    check('南方提案: マンダレーは河川港Lv2・海上上陸不可・イラワジ川水運で接続',
      mand.portLv === 2 && mand.riverPort === true && mand.canLand === false && mand.routes.length === 0
      && mand.landRoutes.some((r) => r.to === 'rangoon' && r.name.includes('イラワジ川水運'))
      && byId.get('rangoon').landRoutes.some((r) => r.to === 'mandalay'));
    check('南方提案: 仏印縦貫は北半分既開通・南半分1936年開通（段階開通）',
      (railDefs.find((r) => r.id === 'hanoi|da_nang')?.openedYear || 0) <= 1935
      && railDefs.find((r) => r.id === 'da_nang|saigon')?.openedYear === 1936
      && railDefs.find((r) => r.id === 'hanoi|da_nang')?.gauge === 'metre');
    // 旧セーブ: マンダレー港Lv0・守備隊小規模のまま読み込み、港だけ引き上げ・部隊は上書きしない
    const savedM = JSON.parse(api.exportStrategicSaveData(st));
    const sm = savedM.bases.find((b) => b.id === 'mandalay'); sm.portLv = 0;
    sm.groundUnits = [{ id: 'mandalay_garrison', name: '旧守備隊', owner: 'UK', category: 'infantry', manpower: 800, orgPct: 100, equipment: {} }];
    const sj = savedM.bases.find((b) => b.id === 'jakarta');
    sj.groundUnits = [{ id: 'jakarta_garrison', name: '旧バタビア守備隊', owner: 'NL', category: 'infantry', manpower: 1800, orgPct: 100, equipment: {} }];
    const restoredM = api.importStrategicSaveData(JSON.stringify(savedM));
    const rm = restoredM.bases.find((b) => b.id === 'mandalay');
    const rj = restoredM.bases.find((b) => b.id === 'jakarta');
    check('南方提案: 旧セーブでマンダレー河川港が補完され既存守備隊は上書きされない',
      rm.portLv === 2 && rm.riverPort === true && rm.canLand === false
      && rm.groundUnits.reduce((a, u) => a + u.manpower, 0) === 800
      && rj.groundUnits.reduce((a, u) => a + u.manpower, 0) === 1800
      && restoredM.saveFormatVersion === 2);
    // 河川港拡張はLv3まで可・浜辺処理は0のまま
    const stE = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const me = stE.bases.find((b) => b.id === 'mandalay');
    me.owner = 'JP'; me.cement = 9999; me.iron = 9999; me.groundUnits.forEach((u) => { u.owner = 'JP'; });
    const exp = globalThis.SolomonHistorical.startBaseExpansion(stE, me, 'port');
    const stOld = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const hn = stOld.bases.find((b) => b.id === 'hanoi');
    hn.landRoutes.find((r) => r.to === 'da_nang').openedYear = 1936; // 旧形式セーブの残存値
    globalThis.SolomonHistorical.ensureRailways(stOld);
    check('南方提案: 旧形式セーブの仏印縦貫開通年が路線定義へ再同期される',
      hn.landRoutes.find((r) => r.to === 'da_nang').openedYear === 1927);
    check('南方提案: 河川港は拡張でき上限Lv3・上陸受入は生じない',
      exp.ok === true && exp.job.label.includes('河川港')
      && (() => { globalThis.SolomonHistorical.completeBaseExpansion(stE, exp.job, me, [], 'JP');
        return me.portLv === 3 && me.beachThroughput === 0 && me.canLand === false; })());
  }
} catch (e) { check('南方拠点拡充回帰', false, e.stack); }


// 拠点拡充（太平洋島嶼38）回帰
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const NEW_JP = ['tinian','rota','yap','ulithi','ponape','kusaie','eniwetok','jaluit','wotje','maloelap','mili'];
  const NEW_SOL = ['bougainville','tulagi','new_georgia','admiralty','kavieng','santa_cruz'];
  const NEW_SP = ['tarawa','makin','funafuti','suva','apia','tongatapu','noumea'];
  const NEW_NG = ['lae','wewak','hollandia','madang','milne_bay','buna'];
  const NEW_USP = ['guam','johnston','palmyra','canton'];
  const NEW_AU = ['townsville','sydney','perth','auckland'];
  const NEW_PAC = [...NEW_JP, ...NEW_SOL, ...NEW_SP, ...NEW_NG, ...NEW_USP, ...NEW_AU];
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  check('太平洋拠点拡充: 内南洋11・ソロモン/ビスマルク6・ギルバート/南太平洋7・ニューギニア6・米領4・豪州NZ4が実在し所有者が正しい',
    NEW_JP.every((id) => byId.get(id)?.owner === 'JP')
    && byId.get('bougainville').owner === 'AU' && byId.get('tulagi').owner === 'UK'
    && byId.get('noumea').owner === 'FR' && byId.get('hollandia').owner === 'NL'
    && byId.get('guam').owner === 'US' && byId.get('canton').owner === 'UK'
    && NEW_AU.every((id) => byId.get(id)?.owner === 'AU') && st.bases.length === 257,
    `bases=${st.bases.length}`);
  check('太平洋拠点拡充: 新拠点に地形・海路接続があり海路が双方向（パースは内陸化のため除外）',
    NEW_PAC.filter((id) => id !== 'perth').every((id) => { const b = byId.get(id);
      return b && b.battleTerrain && (b.routes || []).length > 0
        && b.routes.every((r) => byId.get(r.to)?.routes?.some((x) => x.to === id) && (byId.get(r.to)?.portLv || 0) > 0); }));
  check('太平洋拠点拡充: 1935年は小規模守備・未開発環礁は無守備・飛行場なし',
    ['ulithi','eniwetok','wotje','maloelap','mili','makin','funafuti','palmyra','canton']
      .every((id) => (byId.get(id).groundUnits || []).length === 0 && byId.get(id).airbaseLv === 0)
    && (byId.get('johnston').groundUnits || []).length === 0
    && NEW_JP.every((id) => (byId.get(id).groundUnits || []).reduce((a, u) => a + u.manpower, 0) <= 250)
    && byId.get('guam').groundUnits.reduce((a, u) => a + u.manpower, 0) === 450 && !byId.get('guam').groundUnits.some((u) => (u.equipment?.us_5in51_coastal || 0) > 0)
    && byId.get('tinian').airbaseLv === 0 && byId.get('tarawa').airbaseLv === 0);
  check('太平洋拠点拡充: サイパン/テニアン・ブリスベン/シドニー分割と南太平洋海域',
    byId.get('saipan').name.includes('サイパン島') && byId.get('tinian').routes.some((r) => r.to === 'saipan')
    && byId.get('brisbane').name.includes('ブリスベン軍港') && byId.get('sydney').isDockyard === true
    && world.STRATEGIC_SEA_ZONES.some((z) => z.id === 'zone_south_pacific')
    && byId.get('suva').zoneId === 'zone_south_pacific' && byId.get('auckland').zoneId === 'zone_south_pacific');
  check('太平洋拠点拡充: 米豪連絡線が海路でつながる（真珠湾—カントン—アピア—スバ—オークランド）',
    byId.get('palmyra').routes.some((r) => r.to === 'canton')
    && byId.get('canton').routes.some((r) => r.to === 'apia')
    && byId.get('apia').routes.some((r) => r.to === 'suva')
    && byId.get('suva').routes.some((r) => r.to === 'auckland')
    && byId.get('guam').routes.some((r) => r.to === 'rota'));
  // 旧セーブ補完: 新拠点を除去したセーブを読み込む
  const saved = JSON.parse(api.exportStrategicSaveData(st));
  saved.bases = saved.bases.filter((b) => !NEW_PAC.includes(b.id));
  const restored = api.importStrategicSaveData(JSON.stringify(saved));
  const rById = new Map(restored.bases.map((b) => [b.id, b]));
  check('太平洋拠点拡充: 旧セーブへ新拠点と海路が補完される（形式v2維持）',
    NEW_PAC.every((id) => rById.has(id)) && rById.get('saipan').routes.some((r) => r.to === 'tinian')
    && rById.get('pearl_harbor').routes.some((r) => r.to === 'johnston')
    && restored.saveFormatVersion === 2 && restored.bases.length === 257,
    `bases=${restored.bases.length}`);
  // 進行年セーブ: 周辺が日本支配なら新拠点も追随し敵拠点が湧かない
  const saved43 = JSON.parse(api.exportStrategicSaveData(st));
  saved43.eraYear = 1943; saved43.eraMonth = 6;
  saved43.bases = saved43.bases.filter((b) => !NEW_PAC.includes(b.id));
  saved43.declaredWars = [{ a: 'JP', b: 'AU', year: 1941, month: 12 }, { a: 'JP', b: 'UK', year: 1941, month: 12 }];
  saved43.bases.forEach((b) => { if (['rabaul','guadalcanal','truk','kwajalein','tulagi'].includes(b.id)) b.owner = 'JP'; });
  const restored43 = api.importStrategicSaveData(JSON.stringify(saved43));
  check('太平洋拠点拡充: 進行年セーブでは周辺所有へ追随する',
    restored43.bases.find((b) => b.id === 'bougainville').owner === 'JP'
    && restored43.bases.find((b) => b.id === 'new_georgia').owner === 'JP');
  // 太平洋監査回帰: 平時進行年旧セーブで敵飛び地・同盟国所有が反転しない
  const saved36 = JSON.parse(api.exportStrategicSaveData(st));
  saved36.eraYear = 1936;
  saved36.bases = saved36.bases.filter((b) => !NEW_PAC.includes(b.id));
  const restored36 = api.importStrategicSaveData(JSON.stringify(saved36));
  const r36 = new Map(restored36.bases.map((b) => [b.id, b]));
  check('太平洋監査: 平時進行年旧セーブでグアム・タラワ・アピアの所有と守備が不変',
    r36.get('guam').owner === 'US' && r36.get('tarawa').owner === 'UK' && r36.get('apia').owner === 'AU'
    && r36.get('guam').groundUnits.reduce((a, u) => a + u.manpower, 0) === 450);
  // 太平洋監査回帰: 水上機・不時着場から飛行場へ転換建設でき、地形上限を超えない
  const stExp = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const tinian = stExp.bases.find((b) => b.id === 'tinian');
  tinian.cement = 5000; tinian.iron = 5000;
  const expRes = globalThis.SolomonHistorical.startBaseExpansion(stExp, tinian, 'airfield');
  check('太平洋監査: テニアン（不時着場）に飛行場を新設できる', expRes.ok === true, JSON.stringify(expRes));
  if (expRes.ok) {
    globalThis.SolomonHistorical.completeBaseExpansion(stExp, expRes.job, tinian, [], 'JP');
    check('太平洋監査: 飛行場転換完了でairfield Lv1になる', tinian.airType === 'airfield' && tinian.airbaseLv === 1);
  }
  const ulithi = stExp.bases.find((b) => b.id === 'ulithi');
  ulithi.cement = 5000; ulithi.iron = 5000;
  check('太平洋監査: ウルシー（水上機専用泊地）は滑走路建設不可',
    globalThis.SolomonHistorical.startBaseExpansion(stExp, ulithi, 'airfield').ok === false);
  const tarawa = stExp.bases.find((b) => b.id === 'tarawa');
  tarawa.owner = 'JP'; tarawa.airType = 'airfield'; tarawa.airbaseLv = 1; tarawa.cement = 5000; tarawa.iron = 5000;
  check('太平洋監査: 環礁は飛行場Lv1が上限（地形上限）',
    globalThis.SolomonHistorical.startBaseExpansion(stExp, tarawa, 'airfield').ok === false);
  // 太平洋監査回帰: 豪州鉄道接続と本土判定
  check('太平洋監査: 豪州鉄道（新拠点経由でタウンズビル—ブリスベン—シドニー—パース）と本土判定',
    byId.get('townsville').landRoutes.some((r) => r.to === 'rockhampton')
    && byId.get('brisbane').landRoutes.some((r) => r.to === 'newcastle_au')
    && byId.get('adelaide').landRoutes.some((r) => r.to === 'perth')
    && world.isHomelandBase(byId.get('townsville'), 'AU') && world.isHomelandBase(byId.get('auckland'), 'AU')
    && world.isHomelandBase(byId.get('perth'), 'AU') && byId.get('perth').zoneId === 'zone_indian_ocean');
  // 太平洋監査回帰: 海路ウェイポイントがニューギニア北岸で大迂回しない
  const wpDist = (a, b) => {
    const pts = [[a.lat, a.lon], ...globalThis.SolomonSeaRoute.buildSeaWaypoints([a.lat, a.lon], [b.lat, b.lon])];
    let d = 0; for (let i = 1; i < pts.length; i++) d += api.calcNauticalMiles(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
    return d;
  };
  check('太平洋監査: アドミラルティ—カビエン海路がグアム経由の大迂回にならない',
    wpDist(byId.get('admiralty'), byId.get('kavieng')) < 700,
    `dist=${Math.round(wpDist(byId.get('admiralty'), byId.get('kavieng')))}nm`);
  check('太平洋監査: パース—シドニー海路が豪州北回りにならない',
    wpDist(byId.get('fremantle'), byId.get('sydney')) < 3000,
    `dist=${Math.round(wpDist(byId.get('fremantle'), byId.get('sydney')))}nm`);
  // 太平洋監査回帰: 1935年施設・守備の年代是正
  check('太平洋監査: 1935年はヤップ・ツラギ・スバ等に水上機施設なし、内南洋は南洋庁警察',
    ['yap','ponape','jaluit','tulagi','admiralty','kavieng','suva','apia','noumea'].every((id) => byId.get(id).airbaseLv === 0)
    && byId.get('yap').groundUnits[0].name.includes('南洋庁警察')
    && byId.get('saipan').population === 2 && !byId.get('saipan').name.includes('本庁')
    && byId.get('rabaul').groundUnits.reduce((a, u) => a + u.manpower, 0) === 150);
} catch (e) { check('太平洋拠点拡充回帰', false, e.stack); }


// 拠点拡充（本土12・朝鮮9・満州9）回帰
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const NEW_HOME = ['hakodate','asahikawa','aomori','akita','kanazawa','kyoto','kobe','okayama','takamatsu','moji','nagasaki','kumamoto'];
  const NEW_KOR = ['incheon','daejeon','daegu','jeonju','gwangju','wonsan','hamhung','rajin','sinuiju'];
  const NEW_MAN = ['benxi','fuxin','jixi','heihe','manzhouli','ulanhot','siping','liaoyang','suifenhe'];
  const NEW_HKM = [...NEW_HOME, ...NEW_KOR, ...NEW_MAN];
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  const mp = (id) => (byId.get(id).groundUnits || []).reduce((a, u) => a + u.manpower, 0);
  check('本土朝鮮満州拡充: 本土12・朝鮮9・満州9が実在し所有者が正しい（257拠点）',
    NEW_HOME.every((id) => byId.get(id)?.owner === 'JP') && NEW_KOR.every((id) => byId.get(id)?.owner === 'JP')
    && NEW_MAN.every((id) => byId.get(id)?.owner === 'MAN') && st.bases.length === 257,
    `bases=${st.bases.length}`);
  check('本土朝鮮満州拡充: 全新拠点に地形・人口・陸路接続があり鉄道両端が実在',
    NEW_HKM.every((id) => { const b = byId.get(id);
      return b && b.battleTerrain && b.population > 0 && (b.landRoutes || []).length > 0
        && b.landRoutes.every((r) => byId.has(r.to)); }));
  check('本土朝鮮満州拡充: 海路が双方向で内陸拠点に海路なし',
    NEW_HKM.every((id) => { const b = byId.get(id);
      return (b.portLv > 0 || (b.routes || []).length === 0)
        && (b.routes || []).every((r) => byId.get(r.to)?.routes?.some((x) => x.to === id) && (byId.get(r.to)?.portLv || 0) > 0); })
    && byId.get('kyoto').portLv === 0 && byId.get('heihe').riverPort === true && byId.get('heihe').canLand === false);
  check('本土朝鮮満州拡充: 工業・資源は分割で総量を抑える（神戸/大阪・本渓湖/鞍山・阜新/撫順・秋田/新潟）',
    byId.get('kobe').industry.steelWorks === 1 && byId.get('osaka').industry.steelWorks === 1
    && byId.get('benxi').industry.ironMine === 1 && byId.get('anzan').industry.ironMine === 2
    && byId.get('fuxin').industry.coalMine === 1 && byId.get('fushun').industry.coalMine === 3
    && byId.get('benxi').industry.coalMine === 1 && byId.get('anzan').industry.coalMine === 1
    && byId.get('jixi').industry.coalMine === 1 && !(byId.get('seishin').industry.coalMine > 0)
    && byId.get('akita').industry.oilField === 1 && !(byId.get('niigata').industry.oilField > 0));
  check('本土朝鮮満州拡充: 内地師団が衛戍地へ移り本土判定に新拠点が含まれる',
    mp('aomori') >= 7000 && mp('takamatsu') >= 7000 && mp('kumamoto') >= 7000 && mp('kanazawa') >= 7000 && mp('asahikawa') === 1500
    && NEW_HOME.every((id) => world.isHomelandBase(byId.get(id), 'JP'))
    && byId.get('keijo').groundUnits.some((u) => u.id.startsWith('korea_20div')));
  check('本土朝鮮満州拡充: 鉄道幹線が新拠点経由でつながる（東海道・京釜・満鉄）',
    byId.get('osaka').landRoutes.some((r) => r.to === 'kyoto') && byId.get('kyoto').landRoutes.some((r) => r.to === 'nagoya')
    && byId.get('busan').landRoutes.some((r) => r.to === 'daegu') && byId.get('daejeon').landRoutes.some((r) => r.to === 'keijo')
    && byId.get('anzan').landRoutes.some((r) => r.to === 'liaoyang') && byId.get('siping').landRoutes.some((r) => r.to === 'hsinking')
    && byId.get('aomori').landRoutes.some((r) => r.to === 'hakodate' && r.chokepoint === 'ferry'));
  const saved = JSON.parse(api.exportStrategicSaveData(st));
  saved.bases = saved.bases.filter((b) => !NEW_HKM.includes(b.id));
  const agg = saved.bases.find((b) => b.id === 'osaka');
  agg.industry.steelWorks = 2; agg.population = 320; // 拡充前の集約値
  const restored = api.importStrategicSaveData(JSON.stringify(saved));
  const rById = new Map(restored.bases.map((b) => [b.id, b]));
  check('本土朝鮮満州拡充: 旧セーブへ新拠点が補完され集約側が再同期される（形式v2維持）',
    NEW_HKM.every((id) => rById.has(id)) && rById.get('osaka').industry.steelWorks === 1
    && rById.get('kyoto').landRoutes.some((r) => r.to === 'osaka')
    && restored.saveFormatVersion === 2 && restored.bases.length === 257,
    `bases=${restored.bases.length}`);
} catch (e) { check('本土朝鮮満州拠点拡充回帰', false, e.stack); }

// 本土・朝鮮・満州監査回帰（バイパス・開通年・旧セーブ・ソ連攻勢・セーブ容量）
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  const mp = (id) => (byId.get(id).groundUnits || []).reduce((a, u) => a + u.manpower, 0);
  const railDefs = world.STRATEGIC_RAILWAYS;
  const railById = new Map(railDefs.map((r) => [r.id, r]));
  const pairSet = new Set(railDefs.flatMap((r) => [`${r.from}|${r.to}`, `${r.to}|${r.from}`]));
  check('本土朝鮮満州監査: 旧直通バイパスが残っていない',
    ['kure|osaka', 'asahikawa|hakodate', 'kitakyushu|ube', 'vladivostok|suifenhe', 'anzan|benxi', 'jixi|jiamusi', 'rajin|yanji']
      .every((id) => !pairSet.has(id))
    && pairSet.has('sapporo|hakodate') && pairSet.has('andong|benxi') && pairSet.has('benxi|mukden'));
  check('本土朝鮮満州監査: 鉄道開通年・種別・容量・軌間が史実寄り',
    railById.get('pyongyang|wonsan')?.openedYear === 1941
    && railById.get('konan|seishin')?.openedYear === 1941
    && railById.get('jinzhou|fuxin')?.openedYear === 1938
    && railById.get('siping|tonghua')?.openedYear === 1938
    && railById.get('botanko|jixi')?.openedYear === 1937
    && railById.get('andong|benxi')?.kind === 'railway' && railById.get('benxi|mukden')?.kind === 'railway'
    && railById.get('ube|moji')?.capacity === 96 && railById.get('ube|moji')?.chokepoint === 'ferry'
    && railById.get('blagoveshchensk|heihe')?.kind === 'road'
    && railById.get('ussuriysk|suifenhe')?.kind === 'railway' && railById.get('ussuriysk|suifenhe')?.gauge === 'broad'
    && railById.get('takamatsu|hiroshima')?.chokepoint === 'ferry');
  check('本土朝鮮満州監査: 内陸都市に港・海路・上陸可がなく羅津港と人口・地形が是正済み',
    ['keijo', 'sapporo', 'gwangju'].every((id) => byId.get(id).portLv === 0 && byId.get(id).routes.length === 0 && byId.get(id).canLand === false)
    && byId.get('rajin').portLv === 2 && byId.get('kobe').population === 91
    && byId.get('kyoto').battleTerrain === 'urban' && byId.get('benxi').battleTerrain === 'mountain'
    && byId.get('suifenhe').battleTerrain === 'mountain' && byId.get('okayama').battleTerrain === 'plain'
    && byId.get('hakodate').zoneId === 'zone_home_islands');
  check('本土朝鮮満州監査: 朝鮮軍配置が衛戍地へ再配分され総量が膨らまない',
    mp('hamhung') === 1800 && mp('daegu') === 1500 && mp('pyongyang') === 2500
    && mp('busan') === 1200 && mp('rajin') === 400 && mp('incheon') === 300 && mp('keijo') <= 11800);
  {
    const ids = st.bases.flatMap((b) => (b.groundUnits || []).map((u) => u.id));
    check('本土朝鮮満州監査: 初期部隊IDが一意', new Set(ids).size === ids.length,
      `units=${ids.length} unique=${new Set(ids).size}`);
  }
  {
    // 並行路線（綏佳線鉄道と松花江水運）が互いを上書きしない
    globalThis.SolomonHistorical.ensureRailways(st);
    const harbinRoutes = byId.get('harbin').landRoutes.filter((r) => r.to === 'jiamusi');
    check('本土朝鮮満州監査: 並行路線が共存し綏佳線が鉄道として使える',
      harbinRoutes.some((r) => r.railwayId === 'harbin|jiamusi' && r.kind === 'railway' && r.openedYear === 1940)
      && harbinRoutes.some((r) => r.railwayId === 'jiamusi|harbin' && r.kind === 'road'),
      JSON.stringify(harbinRoutes.map((r) => [r.railwayId, r.kind, r.openedYear])));
  }
  {
    // 本土・朝鮮・満州の再占領拠点で治安が回復する
    const stS = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const osaka = stS.bases.find((b) => b.id === 'osaka');
    osaka.security = 38;
    globalThis.SolomonHistorical.processHistoricalSystems(stS, { year: 1935, month: 1 }, []);
    check('本土朝鮮満州監査: 本土拠点の治安が回復する', osaka.security > 38, `security=${osaka.security}`);
  }
  {
    // ソ連1945年攻勢がザバイカル・アムール・沿海州の複数軸で始まる
    const stW = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stW.eraYear = 1945; stW.eraMonth = 8;
    api.declareWar(stW, 'SU', 'JP', []);
    api.declareWar(stW, 'SU', 'MAN', []);
    globalThis.SolomonStrategicAI.runAiLandOffensive(stW, 'SU', 1945, 8, []);
    const targets = stW.bases.filter((b) => b.owner === 'SU')
      .flatMap((b) => (b.groundUnits || []).filter((u) => u.marching).map((u) => u.marching.toBaseId));
    check('本土朝鮮満州監査: ソ連攻勢が国境駅経由の複数軸で始まる',
      targets.includes('manzhouli') && targets.includes('heihe') && targets.includes('suifenhe'),
      `targets=${targets.join(',')}`);
  }
  {
    // 旧セーブ: 投資超過分を保持し、飛び地湧き・綏芬河無血反転を起こさない
    const NEW_HKM = ['hakodate','asahikawa','aomori','akita','kanazawa','kyoto','kobe','okayama','takamatsu','moji','nagasaki','kumamoto',
      'incheon','daejeon','daegu','jeonju','gwangju','wonsan','hamhung','rajin','sinuiju',
      'benxi','fuxin','jixi','heihe','manzhouli','ulanhot','siping','liaoyang','suifenhe'];
    const saved = JSON.parse(api.exportStrategicSaveData(st));
    saved.eraYear = 1944; saved.eraMonth = 6;
    saved.bases = saved.bases.filter((b) => !NEW_HKM.includes(b.id));
    const agg = saved.bases.find((b) => b.id === 'osaka');
    agg.industry.steelWorks = 4; // プレイヤー投資済みの集約値
    saved.declaredWars = [...(saved.declaredWars || []), { a: 'US', b: 'JP', year: 1941, month: 12 }];
    ['keijo', 'busan', 'pyongyang', 'konan', 'seishin'].forEach((id) => {
      const b = saved.bases.find((x) => x.id === id); if (b) b.owner = 'US';
    });
    const restored = api.importStrategicSaveData(JSON.stringify(saved));
    const rById = new Map(restored.bases.map((b) => [b.id, b]));
    check('本土朝鮮満州監査: 旧セーブ再同期で投資超過分が保持される',
      rById.get('osaka').industry.steelWorks === 3 && rById.get('kobe').industry.steelWorks === 1,
      `osaka=${rById.get('osaka').industry.steelWorks}`);
    check('本土朝鮮満州監査: 朝鮮占領下の旧セーブで新拠点が飛び地化しない',
      ['incheon', 'daejeon', 'daegu', 'jeonju', 'gwangju', 'wonsan', 'hamhung', 'rajin'].every((id) => rById.get(id).owner === 'US'),
      ['incheon','daejeon','daegu','jeonju','gwangju','wonsan','hamhung','rajin'].map((id) => `${id}:${rById.get(id).owner}`).join(','));
    const saved2 = JSON.parse(api.exportStrategicSaveData(st));
    saved2.eraYear = 1945; saved2.eraMonth = 9;
    saved2.bases = saved2.bases.filter((b) => !NEW_HKM.includes(b.id));
    saved2.declaredWars = [...(saved2.declaredWars || []), { a: 'SU', b: 'JP', year: 1945, month: 8 }, { a: 'SU', b: 'MAN', year: 1945, month: 8 }];
    const restored2 = api.importStrategicSaveData(JSON.stringify(saved2));
    const suifenhe = restored2.bases.find((b) => b.id === 'suifenhe');
    check('本土朝鮮満州監査: 対ソ交戦中旧セーブでも綏芬河が無血反転しない',
      suifenhe.owner === 'MAN', `owner=${suifenhe.owner}`);
  }
  {
    const raw = api.exportStrategicSaveData(st);
    const restored = api.importStrategicSaveData(raw);
    check('本土朝鮮満州監査: セーブ容量が削減され往復で拠点・艦隊intelが再生成される',
      raw.length < 1100000 && restored.bases.length === 257
      && restored.bases.every((b) => b.intel && typeof b.intel === 'object')
      && restored.fleets.every((f) => f.intel && typeof f.intel === 'object'),
      `bytes=${raw.length}`);
  }
} catch (e) { check('本土朝鮮満州監査回帰', false, e.stack); }

// 拠点拡充（インド11・豪州10・NZ2）回帰
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const NEW_IND = ['delhi','madras','karachi','lahore','ahmedabad','nagpur','hyderabad','bangalore','trincomalee','dibrugarh','imphal'];
  const NEW_AU2 = ['melbourne','adelaide','canberra','hobart','cairns','rockhampton','newcastle_au','fremantle','broome','port_hedland'];
  const NEW_NZ = ['wellington','christchurch'];
  const NEW_IA = [...NEW_IND, ...NEW_AU2, ...NEW_NZ];
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  const mp = (id) => (byId.get(id).groundUnits || []).reduce((a, u) => a + u.manpower, 0);
  check('インド豪州拡充: インド11・豪州10・NZ2が実在し所有者が正しい（257拠点）',
    NEW_IND.every((id) => byId.get(id)?.owner === 'UK')
    && [...NEW_AU2, ...NEW_NZ].every((id) => byId.get(id)?.owner === 'AU')
    && st.bases.length === 257, `bases=${st.bases.length}`);
  check('インド豪州拡充: 全新拠点に地形・陸路または海路接続があり両端が実在',
    NEW_IA.every((id) => { const b = byId.get(id);
      return b && b.battleTerrain && ((b.landRoutes || []).length > 0 || (b.routes || []).length > 0)
        && (b.landRoutes || []).every((r) => byId.has(r.to))
        && (b.routes || []).every((r) => byId.get(r.to)?.routes?.some((x) => x.to === id) && (byId.get(r.to)?.portLv || 0) > 0)
        && (b.portLv > 0 || (b.routes || []).length === 0); }));
  check('インド豪州拡充: 工業・資源は集約分割（トリンコマリー/コロンボ・ニューカッスル/シドニー・フリーマントル/パース・ナーグプル石炭）',
    byId.get('trincomalee').isDockyard === true && byId.get('colombo').isDockyard === false
    && byId.get('newcastle_au').industry.steelWorks === 1 && !(byId.get('sydney').industry.steelWorks > 0)
    && byId.get('perth').portLv === 0 && byId.get('perth').routes.length === 0 && byId.get('fremantle').portLv === 4
    && byId.get('nagpur').industry.coalMine === 1 && byId.get('calcutta').industry.coalMine === 2
    && byId.get('dibrugarh').industry.oilField === 1 && byId.get('dibrugarh').industry.refinery === 1 && !(byId.get('port_hedland').industry.ironMine > 0) && !(byId.get('nagpur').industry.ironMine > 0)
    && byId.get('newcastle_au').industry.coalMine === 2 && byId.get('brisbane').industry.coalMine === 1);
  check('インド豪州拡充: 鉄道軌間（インド広軌/メートル・QLD狭軌・VIC広軌・WA/NZ狭軌）と豪州本土判定',
    byId.get('calcutta').landRoutes.find((r) => r.to === 'delhi')?.gauge === 'broad'
    && byId.get('calcutta').landRoutes.find((r) => r.to === 'dibrugarh')?.gauge === 'metre'
    && byId.get('townsville').landRoutes.find((r) => r.to === 'rockhampton')?.gauge === 'narrow'
    && byId.get('melbourne').landRoutes.find((r) => r.to === 'adelaide')?.gauge === 'broad'
    && byId.get('perth').landRoutes.find((r) => r.to === 'fremantle')?.gauge === 'narrow'
    && byId.get('auckland').landRoutes.find((r) => r.to === 'wellington')?.gauge === 'narrow'
    && [...NEW_AU2, ...NEW_NZ].every((id) => world.isHomelandBase(byId.get(id), 'AU')));
  check('インド豪州拡充: 1935年守備は英印軍・豪州市民軍の平時規模（小拠点は小規模）',
    mp('delhi') === 6000 && mp('lahore') === 8000 && mp('melbourne') === 6000 && mp('sydney') === 6000
    && mp('imphal') === 400 && mp('broome') === 200 && mp('canberra') === 400);
  const hump = world.AID_CHIANG_ROUTES.find((r) => r.id === 'aid_hump_airlift');
  check('インド豪州拡充: ハンプ空輸がアッサム（ディブルガル）起点に接続',
    hump.chokepointIds.includes('dibrugarh') && hump.pathNodeIds[1] === 'dibrugarh');
  const saved = JSON.parse(api.exportStrategicSaveData(st));
  saved.bases = saved.bases.filter((b) => !NEW_IA.includes(b.id));
  const restored = api.importStrategicSaveData(JSON.stringify(saved));
  const rById = new Map(restored.bases.map((b) => [b.id, b]));
  check('インド豪州拡充: 旧セーブへ新拠点が補完される（形式v2維持・257拠点）',
    NEW_IA.every((id) => rById.has(id)) && restored.saveFormatVersion === 2 && restored.bases.length === 257,
    `bases=${restored.bases.length}`);
  // 監査回帰: via符号・投影範囲・軌間・陸路順序・旧セーブ再同期/路線引き継ぎ
  const railDefsIA = world.STRATEGIC_RAILWAYS;
  check('インド豪州監査: 豪NZ鉄道viaが南半球にあり全拠点が投影範囲内',
    railDefsIA.filter((r) => ['townsville','rockhampton','brisbane','sydney','melbourne','adelaide','perth','auckland'].includes(r.from) || ['rockhampton','brisbane','newcastle_au','melbourne','adelaide','perth','port_hedland','wellington'].includes(r.to))
      .every((r) => (r.via || []).every(([lat]) => lat < 0))
    && st.bases.every((b) => b.lat >= -46 && b.lat <= 58));
  check('インド豪州監査: マドラス—バンガロール広軌・大陸横断は要衝で容量減・パース—ポートヘッドランド—ブルーム順',
    byId.get('madras').landRoutes.find((r) => r.to === 'bangalore')?.gauge === 'broad'
    && railDefsIA.find((r) => r.id === 'adelaide|perth')?.chokepoint === 'pass'
    && railDefsIA.find((r) => r.id === 'adelaide|perth')?.capacity < 550
    && byId.get('perth').landRoutes.some((r) => r.to === 'port_hedland')
    && !byId.get('perth').landRoutes.some((r) => r.to === 'broome')
    && byId.get('port_hedland').landRoutes.some((r) => r.to === 'broome'));
  const savedOldIA = JSON.parse(api.exportStrategicSaveData(st));
  savedOldIA.bases = savedOldIA.bases.filter((b) => !NEW_IA.includes(b.id));
  const aggOld = (id) => savedOldIA.bases.find((b) => b.id === id);
  aggOld('colombo').isDockyard = true; aggOld('perth').portLv = 4;
  aggOld('sydney').industry = { ...aggOld('sydney').industry, steelWorks: 1, ammoFactory: 2, militaryFactory: 2, civilianFactory: 3 };
  aggOld('calcutta').industry.coalMine = 3; aggOld('brisbane').industry.coalMine = 3; aggOld('auckland').industry.civilianFactory = 2;
  savedOldIA.historical = savedOldIA.historical || {};
  savedOldIA.historical.railways = { ...(savedOldIA.historical.railways || {}),
    'townsville|brisbane': { condition: 37, capacityMul: 1, doubleTrack: false, gauge: 'narrow', kind: 'railway' },
    'brisbane|sydney': { condition: 44, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'railway' },
    'sydney|perth': { condition: 51, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'railway' } };
  savedOldIA.historical.railwayRepairPriority = 'townsville|brisbane';
  const restoredOldIA = api.importStrategicSaveData(JSON.stringify(savedOldIA));
  const roById = new Map(restoredOldIA.bases.map((b) => [b.id, b]));
  check('インド豪州監査: 旧セーブ集約分割再同期（造船廠・港Lv・製鉄・石炭の二重化なし）',
    roById.get('colombo').isDockyard === false && roById.get('trincomalee').isDockyard === true
    && roById.get('perth').portLv === 0
    && !(roById.get('sydney').industry.steelWorks > 0) && roById.get('newcastle_au').industry.steelWorks === 1
    && roById.get('calcutta').industry.coalMine === 2 && roById.get('brisbane').industry.coalMine === 1
    && roById.get('auckland').industry.civilianFactory === 1);
  check('インド豪州監査: 旧直通鉄道の損傷状態が分割区間へ引き継がれ孤児が残らない',
    restoredOldIA.historical.railways['townsville|rockhampton']?.condition === 37
    && restoredOldIA.historical.railways['brisbane|newcastle_au']?.condition === 44
    && restoredOldIA.historical.railways['adelaide|perth']?.condition === 51
    && !restoredOldIA.historical.railways['townsville|brisbane']
    && restoredOldIA.historical.railwayRepairPriority === 'townsville|rockhampton');
} catch (e) { check('インド豪州拠点拡充回帰', false, e.stack); }


// 全体総点検 2026-12-15 回帰: 5系統監査の修正が再発しないことを確認する
try {
  const hist = globalThis.SolomonHistorical, ai = globalThis.SolomonStrategicAI;
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const src = (f) => fs.readFileSync(path.join(root, f), 'utf8');

  // 【長期歴史】外国艦に日本水偵が載らない・代替水偵・日本戦車連隊
  const foreignShips = st.fleets.filter((f) => f.owner !== 'JP').flatMap((f) => f.ships.map((sh) => ({ owner: f.owner, sh })));
  check('総点検: 外国艦に日本機（九四式水偵等）が搭載されていない',
    foreignShips.every(({ owner, sh }) => Object.keys(sh.airUnits || {}).every((k) => {
      const spec = globalThis.SolomonAircraft.AIRCRAFT_TYPES[k];
      return spec && (spec.owners || [spec.owner]).includes(owner);
    })));
  const ukCl = st.fleets.find((f) => f.owner === 'UK')?.ships.find((sh) => sh.name === 'カラドック');
  const auAv = st.fleets.flatMap((f) => f.ships).find((sh) => sh.name === 'アルバトロス');
  check('総点検: 英豪代理艦の水偵はシーガルVへ置換される',
    (ukCl?.airUnits?.seagull_v || 0) >= 1 && !(auAv?.airUnits?.alf_94 > 0));
  const tankRegs = st.bases.flatMap((b) => (b.groundUnits || []).filter((u) => /^tank_\dreg/.test(u.id || '')).map((u) => ({ base: b.id, u })));
  check('総点検: 日本戦車第1・2・4連隊が1935年配置にあり九七式中戦車を含まない',
    new Set(tankRegs.map(({ u }) => u.id.split('_').slice(0, 2).join('_'))).size >= 3
    && tankRegs.some(({ u }) => (u.equipment?.type89_iro || 0) > 0)
    && tankRegs.every(({ u }) => !u.equipment?.type97_chiha),
    JSON.stringify(tankRegs.map((t) => t.base)));

  // 【陸海空】信濃名称・P-400 build・支援兵科既定命令
  check('総点検: 信濃は大和型改装表記で改大鳳型表記が残っていない',
    !/改大鳳型/.test(src('data/ships-jp.js') + src('data/tech-tree.js'))
    && /大和型改装/.test(globalThis.SolomonShips.SHIP_CLASSES.shinano_cv.name));
  check('総点検: P-400に生産buildがある', Boolean(globalThis.SolomonAircraft.AIRCRAFT_TYPES.p400.build));
  const ground = globalThis.SolomonGround;
  const mkSupport = (category) => ({ id: 'x', owner: 'JP', category, manpower: 300, orgPct: 100, equipment: {} });
  check('総点検: 支援兵科の既定命令（偵察・通信・衛生=待機、治安=防御）',
    ['recon', 'signals', 'medical'].every((c) => ground.getDefaultOperationOrder(mkSupport(c), false) === 'wait')
    && ground.getDefaultOperationOrder(mkSupport('security'), false) === 'defense');

  // 【技術UIセーブ】研究枠・ki10前提・セーブ正規化
  const tree = globalThis.SolomonTechTree;
  check('総点検: 研究枠はプロファイル基準（JP2・US3・FR最低1）',
    tree.getMaxResearchSlots(st.factions.JP, 'JP') === 2
    && tree.getMaxResearchSlots(st.factions.US, 'US') === 3
    && tree.getMaxResearchSlots(st.factions.FR, 'FR') >= 1);
  check('総点検: 九五式戦闘機が前提未達のまま初期解禁されていない',
    !(st.factions.JP.unlockedTechs || []).includes('jp_wpn_ki10')
    || (st.factions.JP.unlockedTechs || []).includes('jp_sci_base_eng'));
  const saved = JSON.parse(api.exportStrategicSaveData(st));
  saved.tradeContracts = null; saved.landConvoys = [null, 3]; saved.eraYear = '9999'; saved.eraMonth = 99; saved.currentTurn = -5;
  if (saved.fleets[0]) { saved.fleets[0].lat = 'x'; saved.fleets[0].fuel = '120'; }
  const restored = api.importStrategicSaveData(JSON.stringify(saved));
  check('総点検: セーブ正規化（配列null・年月・ターン・艦隊数値、形式v2維持）',
    Array.isArray(restored.tradeContracts) && Array.isArray(restored.landConvoys)
    && restored.eraYear >= 1935 && restored.eraYear <= 1949 && restored.eraMonth >= 1 && restored.eraMonth <= 12
    && restored.currentTurn >= 1 && Number.isFinite(restored.fleets[0].lat) && restored.fleets[0].fuel === 120
    && restored.saveFormatVersion === 2);

  // 【経済外交AI】停止中契約拒否・判断見送り逓増・供与遮断・守備判定
  const stTrade = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stTrade.tradeContracts = [{ id: 't1', owner: 'JP', partner: 'US', resourceKey: 'crudeOil', amountPerTurn: 100, status: 'suspended' }];
  const rej = api.setTradeContract(stTrade, 'US', 'crudeOil', 0);
  check('総点検: 停止中契約の変更は理由付きで拒否される', !rej.ok && /停止中/.test(rej.reason || ''));
  check('総点検: 判断見送りの再提示間隔が逓増する',
    hist.decisionRetryTurns('x', 0) === 120 && hist.decisionRetryTurns('x', 1) === 240 && hist.decisionRetryTurns('x', 5) === 480
    && hist.decisionRetryTurns('thai_burma_railway', 0) === 40);
  const stAid = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  api.declareWar(stAid, 'JP', 'US', []);
  // タイが日本と同盟している状態を外交ペアで再現する
  const hAid = hist.ensureHistoricalSystems(stAid);
  hAid.diplomacyPairs = hAid.diplomacyPairs || {};
  const allyKey = Object.keys(hAid.diplomacyPairs).find((k) => k.includes('JP') && k.includes('TH'));
  if (allyKey) hAid.diplomacyPairs[allyKey] = { ...hAid.diplomacyPairs[allyKey], alignment: 'ally', relation: 100 };
  check('総点検: 日本同盟タイへの米供与が遮断される（同盟ペアがある場合）',
    !allyKey || ai.importSupplyFactor(stAid, 'TH', 'US') === 0, `allyKey=${allyKey}`);
  const stDef = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  api.declareWar(stDef, 'JP', 'UK', []);
  const defBase = stDef.bases.find((b) => b.id === 'singapore') || stDef.bases.find((b) => b.owner === 'UK');
  const beforeMen = ai.defenderMenOf(defBase, 'JP', stDef);
  defBase.groundUnits.push({ id: 'uk_extra', owner: 'UK', category: 'infantry', manpower: 5000, orgPct: 100, equipment: {} });
  check('総点検: AI侵攻守備判定に交戦中外国駐留軍が含まれる',
    ai.defenderMenOf(defBase, 'JP', stDef) === beforeMen + 5000);

  // 【マップ輸送】スケールバー・クラスタ上限・支援装備充足・新線候補
  const smap = globalThis.SolomonStrategicMap;
  const bar = smap.scaleBarSpec(900, 400);
  check('総点検: スケールバーが実距離整合の幅とラベルを持つ',
    bar && bar.widthPx > 20 && bar.widthPx < 400 && bar.nm > 0);
  const nodes = smap.computeBaseScreenNodes(st.bases, 900, 400, {});
  check('総点検: 広域クラスタ構成員が上限12件以内',
    nodes.every((n) => (n.members?.length || 1) <= 12));
  const supBase = { groundUnits: [
    { owner: 'JP', category: 'engineer', manpower: 1000, equipmentFill: 0 },
    { owner: 'JP', category: 'signals', manpower: 1000, equipmentFill: 1 }
  ] };
  check('総点検: 支援兵科は装備不足で効果が逓減する',
    hist.supportManpower(supBase, 'JP', 'engineer') === 500
    && hist.supportManpower(supBase, 'JP', 'signals') === 1000);
  const candSapporo = hist.railwayConstructionCandidates(st, 'sapporo');
  check('総点検: 青函候補は連絡船整備としてのみ出て軌間が明示される',
    candSapporo.every((c) => c.kind !== 'newRail' || c.targetBaseId !== 'ominato')
    && hist.NEW_LINE_CANDIDATES.every((c) => Boolean(c.gauge)));

  // 配線の回帰（ソース確認: 実経路で再現しにくい分岐）
  const wiring = [
    ['貿易配送の港空き容量再配分', 'game/strategic-trade.js', /free/],
    ['中間目標の期限後遡及防止', 'game/historical-systems.js', /pastDeadline/],
    ['declaredWars同期', 'game/historical-systems.js', /declaredWars/],
    ['仏印使用権の所有者確認', 'game/historical-systems.js', /owner === 'FR'|owner==='FR'/],
    ['AI前線補充の陣営上限とコスト', 'game/strategic-ai.js', /factionAirRoom/],
    ['対抗射撃の二重発砲防止', 'data/ground.js', /counterArtillery/],
    ['車両損耗の保有数比例', 'data/ground.js', /armorAttrition/],
    ['二段索敵twoStage転送', 'data/aircraft.js', /twoStage/],
    ['遅延フライトのセンサー除外', 'game/recon-combat.js', /delayTurns/],
    ['海戦クラスタ直径上限', 'game/tactical-transition.js', /900/],
    ['戦略ターン火災浸水処理', 'game/strategic-economy.js', /processShipTurnDamage/],
    ['石炭二重消費防止', 'game/strategic-economy.js', /coalBudget|coalRatio/],
    ['鉄道ロック送出元基準と真水配分', 'game/strategic-transport.js', /fromBaseId/],
    ['輸送停止と奪還後再開', 'game/strategic-transport.js', /suspended/],
    ['モーダル失敗トースト共通化', 'ui/common.js', /showFailureToast/],
    ['南方表示/4', 'ui/strategic-modals.js', /\/4/]
  ];
  wiring.forEach(([name, file, re]) => check(`総点検配線: ${name}`, re.test(src(file))));
} catch (e) { check('全体総点検回帰', false, e.stack); }


// === 中華民国軍・共産党軍 歴史考証と兵器実装 回帰 ===
try {
  const stCN = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const groundTypes = globalThis.SolomonGround.GROUND_WEAPON_TYPES;
  const airTypes = globalThis.SolomonAircraft.AIRCRAFT_TYPES;
  // 1935年初期配備に minYear>1935 の装備・機種が混入していない
  const badGround = [];
  stCN.bases.forEach((b) => (b.groundUnits || []).forEach((u) => Object.keys(u.equipment || {}).forEach((k) => {
    const y = groundTypes[k]?.build?.minYear; if (y && y > 1935) badGround.push(`${b.id}:${k}(${y})`);
  })));
  check('中国軍: 1935年初期配備に1936年以降の陸上装備が混入しない', badGround.length === 0, badGround.join(','));
  const badAir = [];
  stCN.bases.forEach((b) => Object.keys(b.airUnits || {}).forEach((k) => {
    const y = airTypes[k]?.build?.minYear; if (y && y > 1935) badAir.push(`${b.id}:${k}(${y})`);
  }));
  check('中国軍: 1935年初期配備に1936年以降の機種が混入しない', badAir.length === 0, badAir.join(','));
  // CN/CCP 陸上生産カタログが空でない
  const cnGroundCat = world.GROUND_BUILD_CATALOG.filter((e) => e.owner === 'CN');
  const ccpGroundCat = world.GROUND_BUILD_CATALOG.filter((e) => e.owner === 'CCP');
  check('中国軍: CN陸上生産カタログは国内生産品のみ', cnGroundCat.length >= 5
    && cnGroundCat.every((e) => !e.procurement || e.procurement.mode === 'domestic' || e.procurement.domesticCopy)
    && !cnGroundCat.some((e) => /t26|panzer|vickers|cv35|lefh18|import_truck/.test(e.weaponKey)), `CN=${cnGroundCat.map((e) => e.weaponKey).join(',')}`);
  check('共産党軍: CCP陸上生産カタログが軽装備のみで存在する', ccpGroundCat.length >= 5
    && ccpGroundCat.every((e) => !/t26|panzer|vickers|cv35|_aa|_at/.test(e.weaponKey)), `CCP=${ccpGroundCat.length}`);
  // 供与機はCN国内量産不可、ホーク系は生産可
  const cnAirCat = world.AIRCRAFT_BUILD_CATALOG.filter((e) => e.owner === 'CN').map((e) => e.airKey);
  check('中国空軍: 供与機は国内量産カタログに入らない',
    !cnAirCat.includes('i16_cn') && !cnAirCat.includes('p40b_avg') && !cnAirCat.includes('p40_e')
    && cnAirCat.includes('hawk_2') && cnAirCat.includes('hawk_3'), cnAirCat.join(','));
  // 援蒋ルート供与機種が実在し、史実外機種（F2A/F4F）が残っていない
  const aidKeys = Object.entries(airTypes).filter(([, sp]) => sp.procurement?.mode === 'aid').map(([k]) => k);
  check('援蒋ルート: 供与機種はprocurement定義から自動生成されF2A/F4F/ホークIIIを含まない',
    aidKeys.length >= 10 && aidKeys.every((k) => airTypes[k].procurement.routes?.length)
    && !aidKeys.includes('f2a_buffalo') && !aidKeys.includes('f4f_4') && !aidKeys.includes('hawk_3')
    && ['db3_cn', 'p51_b', 'b25_j', 'c47', 'i153_cn'].every((k) => aidKeys.includes(k))
    && world.AID_CHIANG_ROUTES.every((r) => !r.airSupportKeys && !r.airSupportKey), aidKeys.join(','));
  // 中央軍の厚みと張学良・装甲部隊の存在
  const cnMen = stCN.bases.flatMap((b) => b.groundUnits || []).filter((u) => u.owner === 'CN')
    .reduce((a, u) => a + (u.manpower || 0), 0);
  const allNames = stCN.bases.flatMap((b) => b.groundUnits || []).map((u) => u.name).join(' ');
  check('中国軍: 1935年CN総兵力が集約規模を維持し中央軍・東北軍が実在する',
    cnMen > 200000 && /中央軍/.test(allNames) && /張学良/.test(allNames) && /装甲部隊/.test(allNames), `CN=${cnMen}`);
  // CCP出現イベント（1937年1月に延安がCCP化し紅軍が配置される）
  const stCCP = world.createStrategicScenarioState('long_1935_01_01', 'JP'); const hist = globalThis.SolomonHistorical;
  hist.processHistoricalSystems(stCCP, { year: 1937, month: 1 }, []);
  const yanan = stCCP.bases.find((b) => b.id === 'yanan');
  check('共産党軍: 1937年に延安がCCP根拠地化し紅軍が配置される',
    yanan.owner === 'CCP' && (yanan.groundUnits || []).some((u) => u.owner === 'CCP' && u.manpower >= 3000),
    `owner=${yanan.owner} units=${(yanan.groundUnits || []).length}`);
  // 1937年開戦でMANも交戦状態
  hist.processHistoricalSystems(stCCP, { year: 1937, month: 7 }, []);
  check('中国戦線: 1937年開戦で満州国軍もCN/CCPと交戦状態になる',
    hist.isWarPair('MAN', 'CN', stCCP) && hist.isWarPair('MAN', 'CCP', stCCP));
  // 調達区分: 輸入・供与・鹵獲品は国内生産に入らず、納入は港湾・援蒋ルートに連動する
  const transport = globalThis.SolomonStrategicTransport;
  const cnImportKeys = Object.entries(groundTypes).filter(([, sp]) => sp.procurement?.mode === 'import').map(([k]) => k);
  const cnAidKeys = Object.entries(groundTypes).filter(([, sp]) => sp.procurement?.mode === 'aid').map(([k]) => k);
  check('中国調達: 輸入・供与の陸上装備に調達区分が付く', cnImportKeys.length >= 10 && cnAidKeys.length >= 5,
    `import=${cnImportKeys.join(',')} aid=${cnAidKeys.join(',')}`);
  const stProc = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  for (let i = 0; i < 240; i++) transport.processChinaProcurement(stProc, { year: 1936, month: 6 }, []);
  check('中国調達: 平時に輸入港経由で輸入兵器が納入される',
    (stProc.chinaProcurement.totals.import || 0) > 0, JSON.stringify(stProc.chinaProcurement.totals));
  const stBlock = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stBlock.bases.forEach((b) => { if (['shanghai', 'guangzhou', 'beiping', 'qingdao', 'fuzhou', 'shantou', 'hangzhou'].includes(b.id)) b.owner = 'JP'; });
  for (let i = 0; i < 240; i++) transport.processChinaProcurement(stBlock, { year: 1938, month: 6 }, []);
  check('中国調達: 輸入港を全て失うと輸入納入が止まる',
    !(stBlock.chinaProcurement.totals.import > 0) && transport.chinaProcurementStatus(stBlock, { year: 1938, month: 6 }).importFactor === 0,
    JSON.stringify(stBlock.chinaProcurement.totals));
  const stAid = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stAid.aidRoutes.aid_northwest.active = true; stAid.aidRoutes.aid_northwest.blocked = false;
  for (let i = 0; i < 240; i++) transport.processChinaProcurement(stAid, { year: 1938, month: 6 }, []);
  const aidDelivered = stAid.chinaProcurement.totals.aidSU || 0;
  stAid.aidRoutes.aid_northwest.active = false; stAid.aidRoutes.aid_northwest.blocked = true;
  for (let i = 0; i < 240; i++) transport.processChinaProcurement(stAid, { year: 1938, month: 7 }, []);
  check('中国調達: ソ連供与は西北ルート開通で届き遮断で止まる',
    aidDelivered > 0 && (stAid.chinaProcurement.totals.aidSU || 0) === aidDelivered,
    `aidSU=${aidDelivered}->${stAid.chinaProcurement.totals.aidSU}`);
  const stBurma = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stBurma.aidRoutes.aid_burma_road.active = true; stBurma.aidRoutes.aid_burma_road.blocked = false;
  for (let i = 0; i < 300; i++) transport.processChinaProcurement(stBurma, { year: 1943, month: 6 }, []);
  check('中国調達: 米供与陸上装備はビルマ・ルート経由で届く',
    (stBurma.chinaProcurement.totals.aidUS || 0) > 0, JSON.stringify(stBurma.chinaProcurement.totals));
  // CCP鹵獲: 敵装備のある拠点を占領すると鹵獲装備が接収される
  const stCap = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.processHistoricalSystems(stCap, { year: 1937, month: 7 }, []); stCap.eraYear = 1937; stCap.eraMonth = 7;
  const capBase = stCap.bases.find((b) => b.id === 'taiyuan') || stCap.bases.find((b) => b.owner === 'CN');
  capBase.owner = 'JP'; // 鹵獲は日本軍占領拠点の奪取で発生する
  capBase.groundUnits = [
    { id: 'ccp_cap_test', name: '八路軍部隊', owner: 'CCP', manpower: 3000, organization: 85, equipment: {}, marching: null },
    { id: 'jp_cap_test', name: '日本軍部隊', owner: 'JP', manpower: 100, organization: 50, equipment: { type92_hmg: 20, type91_10cm: 12 }, marching: null }
  ];
  globalThis.SolomonLogistics.captureBase(capBase, 'CCP', stCap, []);
  const capUnit = (capBase.groundUnits || []).find((u) => u.owner === 'CCP');
  check('共産党軍: 拠点占領で鹵獲装備が接収される',
    capBase.owner === 'CCP' && Object.values(capUnit?.equipment || {}).reduce((a, v) => a + v, 0) > 0
    && (stCap.chinaProcurement?.totals?.capture || 0) > 0,
    JSON.stringify(capUnit?.equipment || {}));
  // 旧式中国艦は建造不可、寧海級のみ建造可
  const shipCat = world.SHIP_BUILD_CATALOG.filter((e) => e.owner === 'CN').map((e) => e.classKey);
  check('中国海軍: 建造可は寧海級のみで旧式艦は初期配備専用',
    shipCat.length === 1 && shipCat[0] === 'ninghai_cl', shipCat.join(','));
  // --- 中国軍監査 回帰 ---
  // 砲兵配分: 中央軍に野砲・150mm×24、地方野砲は大幅削減
  const cnEq = {};
  stCN.bases.forEach((b) => (b.groundUnits || []).filter((u) => u.owner === 'CN').forEach((u) => {
    Object.entries(u.equipment || {}).forEach(([k, v]) => { cnEq[k] = (cnEq[k] || 0) + v; });
  }));
  const centralArtEq = {};
  stCN.bases.flatMap((b) => b.groundUnits || []).filter((u) => (u.id || '').startsWith('central_artillery_nanjing'))
    .forEach((u) => Object.entries(u.equipment || {}).forEach(([k, v]) => { centralArtEq[k] = (centralArtEq[k] || 0) + v; }));
  check('中国監査: 中央直轄砲兵150mm×24・野砲配備、地方野砲は削減済み',
    centralArtEq.cn_150mm_howitzer === 24 && (centralArtEq.cn_75mm_field || 0) >= 12
    && (cnEq.cn_75mm_field || 0) <= 72, JSON.stringify(cnEq));
  // 重慶陥落で全ルート停止・供与停止
  const stCQ = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  Object.values(stCQ.aidRoutes).forEach((r) => { r.active = true; r.blocked = false; });
  stCQ.bases.find((b) => b.id === 'chongqing').owner = 'JP';
  transport.processAidChiangRoutes(stCQ, { year: 1943, month: 6 }, []);
  for (let i = 0; i < 200; i++) transport.processChinaProcurement(stCQ, { year: 1943, month: 6 }, []);
  check('中国監査: 重慶陥落で援蒋ルート全停止・供与が止まる',
    Object.values(stCQ.aidRoutes).every((r) => !r.active)
    && !(stCQ.chinaProcurement.totals.aidUS > 0) && !(stCQ.chinaProcurement.totals.aidSU > 0),
    JSON.stringify(stCQ.chinaProcurement.totals));
  // 満杯でも部隊が湧かない・クレジット保持
  const stFull = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const unitCountBefore = stFull.bases.flatMap((b) => b.groundUnits || []).length;
  stFull.bases.forEach((b) => { (b.groundUnits || []).forEach((u) => { u.equipment = { cn_zb26_lmg: 999 }; });
    if ((b.airbaseLv || 0) > 0) b.airUnits = { hawk_2: (b.airbaseLv || 1) * 24 }; });
  for (let i = 0; i < 300; i++) transport.processChinaProcurement(stFull, { year: 1936, month: 6 }, []);
  check('中国監査: 納入先満杯でも800名部隊が湧かずクレジット保持',
    stFull.bases.flatMap((b) => b.groundUnits || []).length === unitCountBefore
    && !(stFull.chinaProcurement.totals.import > 0)
    && stFull.chinaProcurement.credit.import <= 0.99 + 1e-9,
    `units=${unitCountBefore} credit=${stFull.chinaProcurement.credit.import}`);
  // 総数上限: CV-35等は上限で止まる
  const stCapTotal = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stCapTotal.chinaProcurement = { credit: {}, totals: {}, deliveredByKey: { cn_cv35: 20 }, status: {} };
  const cvCands = transport.procurementCandidates(stCapTotal, 'ground', 'CN', 'import', { year: 1937, month: 6 });
  check('中国監査: 総数上限到達機種は候補から外れる', !cvCands.some((c) => c.key === 'cn_cv35'));
  // グラジエーターは輸入・香港経由のみ、P-40Bはビルマのみ、重装備はハンプ不可
  check('中国監査: グラジエーター輸入化・P-40Bビルマ限定・M3/M4ハンプ不可',
    airTypes.gladiator_cn.procurement.mode === 'import'
    && airTypes.gladiator_cn.procurement.routes.join() === 'aid_hk_canton'
    && airTypes.p40b_avg.procurement.routes.join() === 'aid_burma_road'
    && groundTypes.cn_m3_stuart.procurement.routes.join() === 'aid_burma_road'
    && groundTypes.cn_m4_sherman.procurement.heavy === true);
  // 旧セーブ正規化: 文字列・負数・aidRoutes欠落
  const stOld = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stOld.chinaProcurement = { credit: { import: 'x' }, totals: { import: '52', aidUS: -3 }, deliveredByKey: { cn_cv35: '20' }, status: null };
  delete stOld.aidRoutes;
  transport.ensureChinaProcurement(stOld); transport.ensureAidRoutes(stOld, 1938);
  const sumOld = transport.chinaProcurementSummary(stOld);
  check('中国監査: 旧セーブ正規化で累計が有限非負・表示が止まらない',
    stOld.chinaProcurement.totals.import === 0 && stOld.chinaProcurement.totals.aidUS === 0
    && stOld.chinaProcurement.deliveredByKey.cn_cv35 === 0
    && Object.keys(stOld.aidRoutes).length === world.AID_CHIANG_ROUTES.length && Boolean(sumOld.importText));
  // 延安: 1935年10月にCCP化・守備隊後退、1937年1月増強、条件外では保留
  const stY = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.processHistoricalSystems(stY, { year: 1935, month: 10 }, []);
  const yb35 = stY.bases.find((b) => b.id === 'yanan');
  const xian35 = stY.bases.find((b) => b.id === 'xian');
  check('中国監査: 1935年10月に延安CCP化・紅軍配置・守備隊は西安へ後退',
    yb35.owner === 'CCP' && (yb35.groundUnits || []).some((u) => u.id === 'ccp_red_army_core' && u.manpower >= 3000)
    && (xian35.groundUnits || []).some((u) => (u.id || '').startsWith('yanan_garrison')),
    `owner=${yb35.owner}`);
  hist.processHistoricalSystems(stY, { year: 1937, month: 1 }, []);
  check('中国監査: 1937年1月は紅軍増強（6000名）',
    (yb35.groundUnits || []).find((u) => u.id === 'ccp_red_army_core')?.manpower >= 6000);
  const stY2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stY2.bases.find((b) => b.id === 'yanan').owner = 'JP';
  hist.processHistoricalSystems(stY2, { year: 1935, month: 10 }, []);
  stY2.bases.find((b) => b.id === 'yanan').owner = 'CN';
  hist.processHistoricalSystems(stY2, { year: 1936, month: 3 }, []);
  check('中国監査: 延安イベントは条件を満たすまで保留される',
    stY2.bases.find((b) => b.id === 'yanan').owner === 'CCP');
  // 鹵獲: 重砲・高射砲・騎兵・行軍中は対象外、合計35%
  const stCap2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.processHistoricalSystems(stCap2, { year: 1937, month: 7 }, []); stCap2.eraYear = 1937; stCap2.eraMonth = 7;
  const capBase2 = stCap2.bases.find((b) => b.id === 'taiyuan');
  capBase2.owner = 'JP';
  capBase2.groundUnits = [
    { id: 'ccp_cap2', name: '八路軍部隊', owner: 'CCP', manpower: 10000, organization: 85, equipment: {}, marching: null },
    { id: 'jp_cap2', name: '日本軍部隊', owner: 'JP', manpower: 100, organization: 50, marching: null,
      equipment: { type92_hmg: 20, type96_15cm: 12, type88_75mm_aa: 10, jp_cavalry: 10, type38_75mm: 12 } },
    { id: 'jp_cap2m', name: '日本軍行軍部隊', owner: 'JP', manpower: 100, organization: 50,
      marching: { toBaseId: 'xian' }, equipment: { type92_hmg: 40 } }
  ];
  globalThis.SolomonLogistics.captureBase(capBase2, 'CCP', stCap2, []);
  const capEq2 = (capBase2.groundUnits || []).find((u) => u.owner === 'CCP')?.equipment || {};
  check('中国監査: 鹵獲は重砲・高射・騎兵・行軍中を除外し合計35%',
    (capEq2.ccp_hmg || 0) === 7 && (capEq2.ccp_mountain_gun || 0) === 4
    && Object.values(capEq2).reduce((a, v) => a + v, 0) === 11, JSON.stringify(capEq2));
  // 艦艇諸元: buoyancy排水量順・湖鵬速力
  const shipClasses = globalThis.SolomonShips.SHIP_CLASSES;
  check('中国監査: 艦艇buoyancyが排水量順・湖鵬は高速',
    shipClasses.haichi_cl.buoyancy > shipClasses.haiyung_cl.buoyancy
    && shipClasses.haiyung_cl.buoyancy > shipClasses.yingswei_cl.buoyancy
    && shipClasses.yatsen_cl.buoyancy > shipClasses.yongjian_pb.buoyancy
    && shipClasses.hupeng_tb.maxKt >= 20 && shipClasses.hupeng_tb.buoyancy <= 8);
  // ホーク組立: until後はカタログから外れ、タイ国内生産に入らない
  const st39 = world.createStrategicScenarioState('long_1935_01_01', 'JP'); st39.eraYear = 1939; st39.eraMonth = 6;
  check('中国監査: ホーク組立は1938年で終了する',
    !world.getAvailableAircraftCatalog(st39, 'CN').some((c) => c.airKey === 'hawk_3'));
} catch (e) { check('中国軍回帰', false, e.stack); }


// 航空機数保存則: 攻撃/護衛二重割当・稼働率水増し・参照シードで機体が増殖しないこと
try {
  const airApi = globalThis.SolomonAircraft;
  const stA = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const sumMap = (m) => Object.values(m || {}).reduce((a, v) => a + Math.max(0, v || 0), 0);
  const mkBase = (units) => {
    const b = stA.bases.find((x) => x.id === 'nanjing') || stA.bases[0];
    const c = JSON.parse(JSON.stringify(b));
    c.owner = 'CN'; c.airType = 'airfield'; c.airbaseLv = 3; c.runwayDamage = 0; c.runwayLength = 1500;
    c.food = 100; c.ammo = 500; c.avgas = 500; c.fuel = 500; c.airUnits = units;
    c.ordnanceState = { mode: 'bomb', rearmTurnsLeft: 0, capRatio: 0.5 };
    return c;
  };
  // 戦闘爆撃機（攻撃・護衛両該当）6機のみ: 発進+在庫が6を超えない
  const b6 = mkBase({ hawk_3: 6 });
  const r6 = airApi.launchAirMission('base', b6, 'strike', b6.lat + 0.5, b6.lon + 0.5, null, 'day', null, {}, stA.factions, '目標', null);
  check('機数保存: ホークIII6機の攻撃発進で増殖しない',
    r6.ok && sumMap(b6.airUnits) + sumMap(r6.flight.squadrons) === 6,
    `base=${sumMap(b6.airUnits)} flight=${r6.ok ? sumMap(r6.flight.squadrons) : r6.reason}`);
  // 稼働率>1でも ready は在庫を超えない
  const b20 = mkBase({ hawk_3: 20 });
  const ready20 = airApi.getReadyAirMap('base', b20, false);
  check('機数保存: 稼働率補正後もreadyが在庫を超えない', (ready20.hawk_3 || 0) <= 20, JSON.stringify(ready20));
  const r20 = airApi.launchAirMission('base', b20, 'strike', b20.lat + 0.5, b20.lon + 0.5, null, 'day', null, {}, stA.factions, '目標', null);
  check('機数保存: ホークIII20機の攻撃発進で増殖しない',
    r20.ok && sumMap(b20.airUnits) + sumMap(r20.flight.squadrons) === 20,
    `base=${sumMap(b20.airUnits)} flight=${r20.ok ? sumMap(r20.flight.squadrons) : r20.reason}`);
  // 戦闘機隊のみ・索敵でも保存
  const bf = mkBase({ hawk_3: 9 });
  const rf = airApi.launchAirMission('base', bf, 'strike', bf.lat + 0.5, bf.lon + 0.5, null, 'day', null, { waveType: 'fighter_only' }, stA.factions, '目標', null);
  check('機数保存: 戦闘機隊発進で増殖しない', rf.ok && sumMap(bf.airUnits) + sumMap(rf.flight.squadrons) === 9,
    `base=${sumMap(bf.airUnits)} flight=${rf.ok ? sumMap(rf.flight.squadrons) : rf.reason}`);
  const br = mkBase({ hawk_3: 9 });
  const rr = airApi.launchReconSector('base', br, { bearingDeg: 90, rangeNm: 200, spreadDeg: 60, lineCount: 8 }, 'day', stA.factions);
  const reconFlight = rr.ok ? rr.flights.reduce((a, f) => a + sumMap(f.squadrons), 0) : -1;
  check('機数保存: 索敵発進で増殖しない', rr.ok && sumMap(br.airUnits) + reconFlight === 9,
    `base=${sumMap(br.airUnits)} flight=${reconFlight}`);
  // airUnits 欠落拠点を参照しても初期配備が湧かない
  const bMiss = mkBase(null); delete bMiss.airUnits; bMiss.id = 'tulagi';
  const readyMiss = airApi.getReadyAirMap('base', bMiss, false);
  check('機数保存: airUnits欠落拠点の参照で初期配備が湧かない', sumMap(readyMiss) === 0 && sumMap(bMiss.airUnits) === 0,
    JSON.stringify(bMiss.airUnits));
  // 飛行中機は総数照合に数える（出撃中の搭乗員誤計上・補充枠空き防止）
  const stC = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const beforeC = globalThis.SolomonHistorical.countAircraft(stC, 'JP');
  stC.airFlights = [{ id: 't1', owner: 'JP', squadrons: { zero_21: 7 } }];
  check('機数保存: countAircraftが飛行中機を含む', globalThis.SolomonHistorical.countAircraft(stC, 'JP') === beforeC + 7,
    `${beforeC} -> ${globalThis.SolomonHistorical.countAircraft(stC, 'JP')}`);
} catch (e) { check('機数保存則回帰', false, e.stack); }

// 河川・湖描写と陸海整合回帰（2026-12-15）
try {
  const iw = globalThis.SolomonStrategicMap.INLAND_WATERWAYS;
  check('内陸水系: 河川143・湖35件で座標が全て有限',
    iw.filter((w) => w.type === 'river').length >= 130 && iw.filter((w) => w.type === 'lake').length >= 30
    && iw.every((w) => w.coords.length >= 2 && w.coords.every(([la, lo]) => Number.isFinite(la) && Number.isFinite(lo))),
    `river=${iw.filter((w) => w.type === 'river').length} lake=${iw.filter((w) => w.type === 'lake').length}`);
  // 鉄道・公路が海を横切らない（連絡船・渡船・水運は例外、最大海上区間0.35度以下）
  const world2 = globalThis.SolomonStrategicWorld;
  const rows2 = new Map(world2.STRATEGIC_BASE_ROWS.map((r) => [r[0], r]));
  const sr = globalThis.SolomonSeaRoute;
  const maxSeaRun = (pts) => {
    let run = 0, mx = 0;
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]];
      const steps = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.05));
      for (let k = 1; k < steps; k++) {
        const t = k / steps;
        if (!sr.isLand(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)) { run += Math.hypot(b[0] - a[0], b[1] - a[1]) / steps; mx = Math.max(mx, run); }
        else run = 0;
      }
    }
    return mx;
  };
  const railViol = world2.STRATEGIC_RAILWAYS.filter((rw) => rw.chokepoint !== 'ferry' && !/連絡船|渡船|水運/.test(rw.name))
    .filter((rw) => {
      const f = rows2.get(rw.from), t = rows2.get(rw.to);
      return f && t && maxSeaRun([[f[4], f[5]], ...(rw.via || []), [t[4], t[5]]]) > 0.35;
    });
  check('陸海整合: 鉄道・公路が海を横切らない（例外除く全路線）', railViol.length === 0,
    railViol.map((r) => r.name).join(','));
  // 海路が陸地を横切らない（代表港ペア、端点0.4度以内除外、陸上区間0.3度以下）
  const maxLandRun = (pts) => {
    let run = 0, mx = 0, travelled = 0;
    const dLonW = (x, y) => { let d = y - x; if (d > 180) d -= 360; if (d < -180) d += 360; return d; };
    const total = pts.reduce((s, p, i) => i ? s + Math.hypot(p[0] - pts[i - 1][0], dLonW(pts[i - 1][1], p[1])) : s, 0);
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]];
      const seg = Math.hypot(b[0] - a[0], dLonW(a[1], b[1]));
      const steps = Math.max(2, Math.ceil(seg / 0.05));
      for (let k = 1; k < steps; k++) {
        const t = k / steps, d = travelled + seg * t;
        if (d > 0.4 && d < total - 0.4 && sr.isLand(a[0] + (b[0] - a[0]) * t, a[1] + dLonW(a[1], b[1]) * t)) { run += seg / steps; mx = Math.max(mx, run); }
        else run = 0;
      }
      travelled += seg;
    }
    return mx;
  };
  const seaPairs = [['tokyo', 'singapore'], ['kure', 'manila'], ['sasebo', 'shanghai'], ['hong_kong', 'saigon'],
    ['singapore', 'jakarta'], ['fremantle', 'sydney'], ['tokyo', 'pearl_harbor'], ['calcutta', 'singapore'],
    ['bangkok', 'hong_kong'], ['vladivostok', 'tokyo'], ['sydney', 'auckland'], ['manila', 'guam']];
  const seaViol = seaPairs.filter(([x, y]) => {
    const a = rows2.get(x), b = rows2.get(y);
    if (!a || !b) return true;
    const pts = [[a[4], a[5]], ...sr.buildSeaWaypoints([a[4], a[5]], [b[4], b[5]])];
    return maxLandRun(pts) > 0.3;
  });
  check('陸海整合: 代表海路が陸地を横切らない', seaViol.length === 0, seaViol.map((p) => p.join('-')).join(','));
  // 監査回帰（2026-12-15夜）: 合流ギャップ・新線候補・北平アプローチ・直線描画残存
  const distPtSeg = (pt, a, b) => { const dx = b[1] - a[1], dy = b[0] - a[0]; const L = dx * dx + dy * dy || 1e-9;
    let t = ((pt[1] - a[1]) * dx + (pt[0] - a[0]) * dy) / L; t = Math.max(0, Math.min(1, t));
    return Math.hypot(pt[0] - (a[0] + dy * t), pt[1] - (a[1] + dx * t)); };
  const endGap = (name) => { const w = iw.find((x) => x.name === name); const end = w.coords[w.coords.length - 1]; let best = 99;
    iw.forEach((o) => { if (o === w) return; for (let i = 1; i < o.coords.length; i++) best = Math.min(best, distPtSeg(end, o.coords[i - 1], o.coords[i])); });
    return best; };
  check('水系監査: 主要支流の合流ギャップが閉じている（松花江・柳江・嫩江・牡丹江等）',
    ['松花江', '柳江', '嫩江', '牡丹江', 'マランビジー川（豪州）', 'ブラマプトラ川', 'チェナブ川・パンジナド川', '鬱江（南寧経由支流）']
      .every((n) => endGap(n) <= 0.05),
    ['松花江', '柳江', '嫩江'].map((n) => n + endGap(n).toFixed(2)).join(','));
  check('水系監査: 湖ポリゴンに自己交差がなく平滑化・bboxが事前計算されている',
    iw.every((w) => w.smooth && w.bbox && w.bbox.minLat <= w.bbox.maxLat));
  const candViol = (globalThis.SolomonHistorical?.NEW_LINE_CANDIDATES || []).filter((c) => !c.legacyOnly && !c.seaCrossing)
    .filter((c) => { const f = rows2.get(c.from), t = rows2.get(c.to);
      return f && t && maxSeaRun([[f[4], f[5]], ...(c.via || []), [t[4], t[5]]]) > 0.35; });
  check('陸海整合: 新線候補（京奉線等）も海を横切らない', candViol.length === 0,
    candViol.map((c) => c.from + '|' + c.to).join(','));
  const bp = rows2.get('beiping'), ic = rows2.get('incheon');
  const bpPts = sr.buildSeaWaypoints([bp[4], bp[5]], [ic[4], ic[5]]);
  check('海路監査: 北平・天津は天津沖アプローチを経由し陸上斜行しない',
    bpPts.length >= 2 && Math.abs(bpPts[0][0] - 38.95) < 0.01 && Math.abs(bpPts[0][1] - 117.75) < 0.01
    && maxLandRun([[38.95, 117.75], ...bpPts.slice(1)]) <= 0.3,
    JSON.stringify(bpPts));
  check('海路監査: 陸上タップ用nearestSeaPointが海面を返す',
    (() => { const q = sr.nearestSeaPoint(35.0, 138.0, 3); return q && !sr.isLand(q[0], q[1]); })());
  const mapSrc2 = fs.readFileSync(path.join(root, 'map/strategic-map.js'), 'utf8');
  check('表示監査: シーレーン・貿易・船団・陸路輸送・援蒋が折れ線描画（直線残存なし）',
    mapSrc2.includes('drawSeaLink(b, dst') && mapSrc2.includes('seaLinkPts(src, homePort, true)')
    && mapSrc2.includes('drawLandLink(baseMap.get(nodes[i])')
    && !/drawGeoLink\(b, dst|drawGeoLink\(src, homePort|drawGeoLink\(baseMap\.get\(ac\./.test(mapSrc2));
  check('表示監査: 水運・渡船は水色系破線で区別される',
    mapSrc2.includes("/連絡船|渡船|水運/.test(rw.name"));
} catch (e) { check('河川・湖/陸海整合回帰', false, e.stack); }


// 河川縮小時省略＋陸軍部隊新規編成・解散回帰（2026-12-15）
try {
  const iw2 = globalThis.SolomonStrategicMap.INLAND_WATERWAYS;
  const eff = globalThis.SolomonStrategicMap.effectiveWaterwayMinScale;
  const visRivers = (sc) => iw2.filter((w) => w.type === 'river' && sc >= eff(w) * 0.8).length;
  check('河川省略: 広域(s=1)では河川を描かない', visRivers(1) === 0, `n=${visRivers(1)}`);
  check('河川省略: s=2.8では大河・主要河川のみ', visRivers(2.8) > 0 && visRivers(2.8) < 40, `n=${visRivers(2.8)}`);
  check('河川省略: 詳細(s=9)では全河川を表示', visRivers(9) === iw2.filter((w) => w.type === 'river').length);
  check('河川省略: 大河は小河川より早く表示される',
    eff(iw2.find((w) => w.name === '長江')) < eff(iw2.find((w) => w.name === '利根川')));
  const histF = globalThis.SolomonHistorical;
  check('通常編成: 6兵科13テンプレートがそろう',
    Object.keys(histF.REGULAR_TEMPLATES).length === 13
    && ['infantry_division', 'artillery_regiment', 'armor_battalion', 'cavalry_regiment', 'antiAir_battalion', 'logistics_regiment'].every((k) => histF.REGULAR_TEMPLATES[k]));
  const stF = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  histF.ensureHistoricalSystems(stF);
  const mobF0 = stF.historical.mobilization.JP.manpower;
  const poolF0 = { ...stF.stockpile.weapons };
  const formF = histF.startUnitFormation(stF, 'tokyo', 'infantry_regiment');
  check('通常編成: 人的資源と備蓄プール装備を消費して開始できる',
    formF.ok && stF.historical.mobilization.JP.manpower === mobF0 - 3000
    && (stF.stockpile.weapons.type92_hmg || 0) < (poolF0.type92_hmg || 0)
    && formF.job.equipmentFill > 0 && formF.job.equipmentFill < 1,
    JSON.stringify(formF.job?.equipment));
  const logsF = []; histF.completeUnitFormation(stF, formF.job, logsF, 'JP');
  const newUnit = stF.bases.find((b) => b.id === 'tokyo').groundUnits.at(-1);
  check('通常編成: 完了で歩兵部隊が配備される',
    newUnit.category === 'infantry' && newUnit.manpower === 3000 && newUnit.formedViaFormation === true, newUnit.name);
  const mobF1 = stF.historical.mobilization.JP.manpower;
  const disF = histF.disbandGroundUnit(stF, 'tokyo', newUnit.id);
  check('解散: 組織率75%では人的資源約61%が返還される',
    disF.ok && disF.manpowerBack === 1830 && stF.historical.mobilization.JP.manpower === mobF1 + 1830
    && (stF.stockpile.weapons.type92_hmg || 0) > 0
    && !stF.bases.find((b) => b.id === 'tokyo').groundUnits.some((u) => u.id === newUnit.id));
  const marchUnit = stF.bases.find((b) => b.id === 'tokyo').groundUnits[0];
  marchUnit.marching = { toBaseId: 'osaka' };
  check('解散: 行軍中は解散できない', !histF.disbandGroundUnit(stF, 'tokyo', marchUnit.id).ok);
  marchUnit.marching = null;
  const formG = histF.startUnitFormation(stF, 'osaka', 'armor_battalion');
  stF.bases.find((b) => b.id === 'osaka').owner = 'US';
  const poolG0 = stF.stockpile.weapons.type89_iro || 0;
  const logsG = []; histF.completeUnitFormation(stF, formG.job, logsG, 'JP');
  check('通常編成: 拠点喪失で中断し装備が返還される',
    formG.ok && logsG.some((l) => l.includes('編成中断')) && (stF.stockpile.weapons.type89_iro || 0) > poolG0);
  const uiSrc = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
  check('通常編成UI: 編成・解散ボタンと確認ダイアログがある',
    uiSrc.includes('REGULAR_TEMPLATES') && uiSrc.includes('data-disband-unit') && uiSrc.includes('disbandGroundUnit'));
} catch (e) { check('河川省略/通常編成・解散回帰', false, e.stack); }



// 編成取消・合併・師団支援付属・AI兵科別編成・解散返還率回帰（2026-12-15）
try {
  const histM = globalThis.SolomonHistorical;
  const stM = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  histM.ensureHistoricalSystems(stM);
  const tokyoM = stM.bases.find((b) => b.id === 'tokyo');
  // 取消: 進捗0では人的資源90%返還、二重取消は拒否
  const mobM0 = stM.historical.mobilization.JP.manpower;
  const formM = histM.startUnitFormation(stM, 'tokyo', 'infantry_battalion');
  const cancelM = histM.cancelUnitFormation(stM, formM.job.id);
  check('編成取消: 開始直後は人的資源90%が返還されジョブが消える',
    formM.ok && cancelM.ok && cancelM.manpowerBack === 900
    && stM.historical.mobilization.JP.manpower === mobM0 - 100
    && !stM.facilityQueue.some((q) => q.id === formM.job.id), cancelM.summary);
  check('編成取消: 二重取消は拒否される', !histM.cancelUnitFormation(stM, formM.job.id).ok);
  // 取消: 進捗が進むほど返還率が下がる
  const formM2 = histM.startUnitFormation(stM, 'tokyo', 'infantry_battalion');
  formM2.job.daysLeft = Math.round(formM2.job.totalDays * 0.1);
  const cancelM2 = histM.cancelUnitFormation(stM, formM2.job.id);
  check('編成取消: 完了直前は返還率が約54%まで下がる',
    cancelM2.ok && cancelM2.manpowerBack >= 500 && cancelM2.manpowerBack < 600, `${cancelM2.manpowerBack}`);
  // 合併: 同兵科を最大部隊へ、加重平均と上限
  tokyoM.groundUnits = [
    { id: 'm1', owner: 'JP', name: '甲歩兵隊', category: 'infantry', manpower: 3000, orgPct: 90, experience: 60, equipment: { type38_rifle: 30 }, equipmentFill: 1, establishment: 3000 },
    { id: 'm2', owner: 'JP', name: '乙歩兵隊', category: 'infantry', manpower: 1000, orgPct: 50, experience: 40, equipment: { type38_rifle: 10 }, equipmentFill: 0.5, establishment: 1000 },
    { id: 'm3', owner: 'JP', name: '丙砲兵隊', category: 'artillery', manpower: 600, orgPct: 80, experience: 50, equipment: {}, establishment: 600 },
  ];
  const mergeM = histM.mergeGroundUnits(stM, 'tokyo', 'm2');
  const mergedM = tokyoM.groundUnits.find((u) => u.id === 'm1');
  check('合併: 同兵科が合計され組織率・経験が加重平均になる',
    mergeM.ok && mergedM.manpower === 4000 && mergedM.orgPct === 80 && mergedM.experience === 55
    && mergedM.equipment.type38_rifle === 40 && !tokyoM.groundUnits.some((u) => u.id === 'm2')
    && tokyoM.groundUnits.some((u) => u.id === 'm3'), mergeM.summary);
  check('合併: 合併相手がいなければ拒否される', !histM.mergeGroundUnits(stM, 'tokyo', 'm3').ok);
  // 合併上限: 超過分は供出側に残る
  tokyoM.groundUnits = [
    { id: 'm4', owner: 'JP', name: '大歩兵隊', category: 'infantry', manpower: 11000, orgPct: 80, experience: 50, equipment: {}, establishment: 11000 },
    { id: 'm5', owner: 'JP', name: '小歩兵隊', category: 'infantry', manpower: 3000, orgPct: 80, experience: 50, equipment: {}, establishment: 3000 },
  ];
  const mergeCap = histM.mergeGroundUnits(stM, 'tokyo', 'm5');
  check('合併: 上限12000名を超えず超過分が残る',
    mergeCap.ok && tokyoM.groundUnits.find((u) => u.id === 'm4').manpower === 12000
    && tokyoM.groundUnits.find((u) => u.id === 'm5').manpower === 2000);
  // 師団支援付属
  const stS = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  histM.ensureHistoricalSystems(stS);
  const mobS0 = stS.historical.mobilization.JP.manpower;
  const formS = histM.startUnitFormation(stS, 'tokyo', 'infantry_division', { withSupport: true });
  check('師団支援付属: 人的資源8000名を消費し訓練が延びる',
    formS.ok && formS.job.withSupport && formS.job.supportManpower === 1000
    && stS.historical.mobilization.JP.manpower === mobS0 - 8000
    && formS.job.totalDays > 120, formS.job?.label);
  histM.completeUnitFormation(stS, formS.job, [], 'JP');
  const tokyoS = stS.bases.find((b) => b.id === 'tokyo');
  check('師団支援付属: 完成時に工兵・偵察・通信・衛生が配備される',
    ['engineer', 'recon', 'signals', 'medical'].every((c) =>
      tokyoS.groundUnits.some((u) => u.category === c && u.templateKey === 'division_support')));
  // 解散返還率: 低組織率は大幅に低い
  const hiRates = histM.disbandRefundRates({ orgPct: 100, experience: 60 });
  const loRates = histM.disbandRefundRates({ orgPct: 10, experience: 40 });
  check('解散返還率: 低組織率部隊の返還率は高組織率より大幅に低い',
    loRates.manpowerRate < hiRates.manpowerRate - 0.25
    && loRates.equipmentRate < hiRates.equipmentRate - 0.25
    && hiRates.manpowerRate <= 0.75 && loRates.manpowerRate >= 0.30,
    `hi=${hiRates.manpowerRate.toFixed(2)} lo=${loRates.manpowerRate.toFixed(2)}`);
  // AI兵科別編成: 砲兵不足の陣営は砲兵を選ぶ（30ターン目・交戦状態を直接構築）
  const stA = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  histM.ensureHistoricalSystems(stA);
  stA.currentTurn = 30;
  // USを交戦状態にし、歩兵だけ厚くして砲兵不足を作る
  if (histM.pair) { const pr = histM.pair(stA, 'US', 'JP'); if (pr) { pr.war = true; pr.relation = -100; } }
  stA.declaredWars = [...(stA.declaredWars || []), { a: 'JP', b: 'US', year: 1935, month: 4 }];
  stA.bases.filter((b) => b.owner === 'US').forEach((b) => { b.groundUnits = (b.groundUnits || []).filter((u) => u.category === 'infantry'); });
  const jobsBefore = (stA.facilityQueue || []).filter((q) => q.kind === 'unitFormation' && q.owner === 'US').length;
  // processHistoricalSystems経由でAI編成を回す
  histM.processHistoricalSystems(stA, { year: 1935, month: 4 }, []);
  const usJobs = (stA.facilityQueue || []).filter((q) => q.kind === 'unitFormation' && q.owner === 'US');
  check('AI兵科別編成: 不足兵科（歩兵以外も含む）を編成する',
    usJobs.length > jobsBefore, usJobs.map((q) => q.category).join(','));
  const uiSrcM = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
  check('UI: 編成取消・合併・支援付属ボタンがある',
    uiSrcM.includes('data-cancel-formation') && uiSrcM.includes('data-merge-unit')
    && uiSrcM.includes('infantry_division_support') && uiSrcM.includes('disbandRefundRates'));
} catch (e) { check('編成取消/合併/支援付属/AI兵科/解散返還率回帰', false, e.stack); }


// 編成・解散監査修正の回帰（2026-12-16）
try {
  const histR = globalThis.SolomonHistorical;
  // 師団支援付属: 熟練工二重計上なし・付属装備配分
  const stR = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  histR.ensureHistoricalSystems(stR);
  stR.stockpile.weapons = { type92_hmg: 500, type38_75mm: 200, truck: 200, bulldozer: 10, jp_cavalry: 10 };
  const tokyoR = stR.bases.find((b) => b.id === 'tokyo');
  const beforeR = tokyoR.groundUnits.length;
  const formR = histR.startUnitFormation(stR, 'tokyo', 'infantry_division', { withSupport: true });
  histR.completeUnitFormation(stR, formR.job, [], 'JP');
  const addedR = tokyoR.groundUnits.slice(beforeR);
  check('監査修正: 師団付属の熟練工計上は消費873と一致（1186でない）',
    addedR.reduce((a, u) => a + (u.skilledInvested || 0), 0) === 873
    && addedR.find((u) => u.category === 'infantry').skilledInvested === 560);
  check('監査修正: 付属装備は各付属部隊へ配分される',
    addedR.find((u) => u.category === 'engineer').equipment.bulldozer === 1
    && addedR.find((u) => u.category === 'recon').equipment.jp_cavalry === 2
    && !addedR.find((u) => u.category === 'infantry').equipment.bulldozer);
  // 拠点喪失後の取消拒否
  const formR2 = histR.startUnitFormation(stR, 'osaka', 'infantry_battalion');
  stR.bases.find((b) => b.id === 'osaka').owner = 'US';
  check('監査修正: 拠点喪失後の編成取消は拒否される',
    formR2.ok && !histR.cancelUnitFormation(stR, formR2.job.id).ok);
  // 合併: 無関係0名部隊を消さない・定員保存
  const stR2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  histR.ensureHistoricalSystems(stR2);
  const tokyoR2 = stR2.bases.find((b) => b.id === 'tokyo');
  tokyoR2.groundUnits = [
    { id: 'ra', owner: 'JP', name: '甲', category: 'infantry', manpower: 11000, orgPct: 80, experience: 50, equipment: {}, establishment: 12000, skilledInvested: 100 },
    { id: 'rb', owner: 'JP', name: '乙', category: 'infantry', manpower: 3000, orgPct: 80, experience: 50, equipment: {}, establishment: 3000, skilledInvested: 90 },
    { id: 'rc', owner: 'JP', name: '丙砲', category: 'artillery', manpower: 0, orgPct: 80, experience: 50, equipment: { type38_75mm: 5 }, establishment: 600 },
  ];
  histR.mergeGroundUnits(stR2, 'tokyo', 'rb');
  check('監査修正: 合併で無関係な0名部隊が消えず定員・熟練工合計が保存される',
    tokyoR2.groundUnits.some((u) => u.id === 'rc')
    && tokyoR2.groundUnits.filter((u) => ['ra', 'rb'].includes(u.id)).reduce((a, u) => a + u.establishment, 0) === 15000
    && tokyoR2.groundUnits.filter((u) => ['ra', 'rb'].includes(u.id)).reduce((a, u) => a + u.skilledInvested, 0) === 190);
  // 敵同拠点（groundBattle非active）では解散・合併不可、can判定と一致
  stR2.declaredWars = [{ a: 'JP', b: 'US', year: 1935, month: 1 }];
  const pairR = histR.pair(stR2, 'JP', 'US'); if (pairR) pairR.war = true;
  tokyoR2.groundBattle = null;
  tokyoR2.groundUnits.push({ id: 're', owner: 'US', name: '敵', category: 'infantry', manpower: 2000, orgPct: 80, experience: 50, equipment: {}, establishment: 2000 });
  check('監査修正: 敵同拠点では解散・合併不可（can判定共通）',
    !histR.canDisbandGroundUnit(stR2, 'tokyo', 'ra').ok
    && !histR.canMergeGroundUnits(stR2, 'tokyo', 'ra').ok
    && !histR.disbandGroundUnit(stR2, 'tokyo', 'ra').ok);
  // 返還実額・上限超過プール切り下げなし
  const mobR = stR2.historical.mobilization.JP;
  const capR = histR.mobilizationCap('JP', 'manpower', mobR.level);
  mobR.manpower = capR + 5000;
  const addedRefund = histR.refundManpower(stR2, 'JP', { manpower: 1000 });
  check('監査修正: 返還で上限超過プールが切り下げられず実加算額が返る',
    mobR.manpower === capR + 5000 && addedRefund.manpower === 0);
  // AI装備: 候補なし陣営の抽象充足・CN歩兵に騎兵なし・UK偵察にjp_cavalryなし
  const stR3 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  histR.ensureHistoricalSystems(stR3);
  const ukBaseR = stR3.bases.find((b) => b.owner === 'UK' && (b.tier || 3) <= 2);
  const ukForm = histR.startUnitFormation(stR3, ukBaseR.id, 'infantry_regiment');
  const ukRecon = histR.startUnitFormation(stR3, ukBaseR.id, 'recon');
  const cnBaseR = stR3.bases.find((b) => b.owner === 'CN' && (b.tier || 3) <= 2);
  const cnForm = histR.startUnitFormation(stR3, cnBaseR.id, 'infantry_regiment');
  check('監査修正: AI候補なしカテゴリは抽象充足で低充足にならない',
    ukForm.ok && ukForm.job.equipmentFill >= 0.99);
  check('監査修正: AI支援装備が全陣営jp_cavalryにならない',
    ukRecon.ok && !ukRecon.job.equipment.jp_cavalry);
  check('監査修正: CN歩兵連隊に騎兵装備が混ざらない',
    cnForm.ok && !cnForm.job.equipment.cn_cavalry);
  // category欠落ジョブは半分返還＋ログ
  const logsR = [];
  histR.completeUnitFormation(stR3,
    { id: 'badR', kind: 'unitFormation', category: 'unknown_cat', baseId: 'tokyo', owner: 'JP', label: '不明編成', manpower: 1000, supportManpower: 0, skilledNeed: 100, equipment: {} },
    logsR, 'JP');
  check('監査修正: category欠落ジョブは無言消滅せず中断ログが出る',
    logsR.some((l) => l.includes('編成中断')));
  // 解散返還率の実範囲
  const loR = histR.disbandRefundRates({ orgPct: 0, experience: 0 });
  const hiR = histR.disbandRefundRates({ orgPct: 100, experience: 100 });
  check('監査修正: 解散返還率実範囲（人的32.5〜72.5%・装備42.5〜87.5%）',
    Math.abs(loR.manpowerRate - 0.325) < 1e-9 && Math.abs(hiR.manpowerRate - 0.725) < 1e-9
    && Math.abs(loR.equipmentRate - 0.425) < 1e-9 && Math.abs(hiR.equipmentRate - 0.875) < 1e-9);
} catch (e) { check('編成・解散監査修正回帰', false, e.stack); }



console.log('[wiki] ゲーム内wiki回帰');
try {
  const wiki = globalThis.SolomonWiki;
  const catIds = new Set(wiki.CATEGORIES.map((c) => c[0]));
  check('wiki: 11カテゴリ・30項目以上でID重複なし',
    wiki.CATEGORIES.length === 11 && wiki.ENTRIES.length >= 30
    && new Set(wiki.ENTRIES.map((e) => e.id)).size === wiki.ENTRIES.length
    && wiki.ENTRIES.every((e) => catIds.has(e.cat) && e.title && e.body.length));
  check('wiki: 全カテゴリに項目がある',
    wiki.CATEGORIES.every(([id]) => wiki.ENTRIES.some((e) => e.cat === id)));
  check('wiki: キーワード検索で絞り込める',
    wiki.searchEntries('禁輸').some((e) => e.id === 'embargo')
    && wiki.searchEntries('存在しない用語xyz').length === 0
    && wiki.searchEntries('', 'tutorial').every((e) => e.cat === 'tutorial'));
  check('wiki: 複数キーワードAND検索（半角・全角空白）',
    wiki.searchEntries('禁輸 石油').some((e) => e.id === 'embargo')
    && wiki.searchEntries('禁輸　石油').some((e) => e.id === 'embargo')
    && wiki.searchEntries('禁輸 存在しない用語xyz').length === 0);
  const wikiSrc = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
  check('wiki: 検索欄を再描画せず部分更新する（IME変換保護）',
    wikiSrc.includes('updateWikiResults') && wikiSrc.includes('id="wiki-count"')
    && !wikiSrc.includes('scrollIntoView'));
  const wikiHtml = wiki.renderWikiHtml({ query: '', cat: 'all' });
  check('wiki: 目次・検索欄・全項目が描画される',
    wikiHtml.includes('id="wiki-search"') && wikiHtml.includes('data-wiki-jump="purpose"')
    && wikiHtml.includes('id="wiki-entry-first-steps"') && wikiHtml.includes('読むだけの手順解説'));
  const stratHtml = fs.readFileSync(path.join(root, 'strategic.html'), 'utf8');
  const idxHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  check('wiki: スタート画面と両画面に入口・モーダル・閉じるボタンがある',
    stratHtml.includes('id="tab-menu-wiki"') && stratHtml.includes('id="wiki-modal"')
    && stratHtml.includes('data-close-modal="wiki-modal"') && idxHtml.includes('id="wiki-btn"')
    && idxHtml.includes('id="wiki-modal"'));
} catch (e) { check('wiki回帰', false, e.stack); }


console.log('[保守性] セーブ差分保存・索敵一本化・戦術マップ描画回帰');
try {
  const stS = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const fleetS = stS.fleets.find((f) => (f.ships || []).length);
  const shipS = fleetS.ships[0];
  shipS.parts[0].hp = 42; shipS.parts[0].fire = 1;
  if (shipS.parts[1]) shipS.parts[1].flood = 2;
  const rawS = api.exportStrategicSaveData(stS);
  check('セーブ差分保存: 初期セーブが600KB未満で元状態を変更しない',
    rawS.length < 600000 && shipS.parts[0].hp === 42 && !!stS.bases[0].name
    && Object.values(stS.bases[0].industry).includes(0), `chars=${rawS.length}`);
  const backS = api.importStrategicSaveData(rawS);
  const shipB = backS.fleets.find((f) => f.id === fleetS.id).ships[0];
  check('セーブ差分保存: 損傷区画が再生成・復元され無傷艦も区画を持つ',
    shipB.parts.length === shipS.parts.length && shipB.parts[0].hp === 42 && shipB.parts[0].fire === 1
    && (!shipS.parts[1] || shipB.parts[1].flood === 2) && !!shipB.parts[0].label
    && backS.fleets.flatMap((f) => f.ships || []).every((sh) => Array.isArray(sh.parts) && sh.parts.length > 0)
    && backS.bases.length === 257 && !!backS.bases[0].name && Number.isFinite(backS.bases[0].fuel));
  const smapS = globalThis.SolomonStrategicMap;
  const jpFleet = stS.fleets.find((f) => f.owner === 'JP');
  const farFleet = { owner: 'US', lat: 0, lon: -150, ships: [{ sunk: false }] };
  check('索敵一本化: 自軍は可視・精度3、遠方敵は不可視・精度0',
    smapS.isStrategicFleetVisible(jpFleet, stS.bases, stS.fleets, 'JP', 1935, 1)
    && smapS.reconQuality(jpFleet, stS.bases, stS.fleets, 'JP', 1935, 1) === 3
    && !smapS.isStrategicFleetVisible(farFleet, stS.bases, stS.fleets, 'JP', 1935, 1)
    && smapS.reconQuality(farFleet, stS.bases, stS.fleets, 'JP', 1935, 1) === 0
    && smapS.strategicReconRatio(farFleet, stS.bases, stS.fleets, 'JP', 1935, 1) > 1);
  // 戦術マップ描画（従来スモーク未実行）を記録型ctxで回す
  const prevPath2D2 = globalThis.Path2D;
  globalThis.Path2D = class { moveTo() {} lineTo() {} closePath() {} rect() {} addPath() {} };
  const tCalls = [];
  const tCtx = { font: '', fillStyle: '', strokeStyle: '', lineWidth: 1, textAlign: 'left', lineJoin: '', lineCap: '', globalAlpha: 1,
    save() {}, restore() {}, beginPath() {}, closePath() {}, moveTo(x, y) { tCalls.push([x, y]); }, lineTo(x, y) { tCalls.push([x, y]); },
    stroke() {}, fill() {}, clearRect() {}, fillRect() {}, strokeRect() {}, setLineDash() {}, clip() {}, translate() {}, rotate() {},
    arc(x, y, r) { tCalls.push([x, y, r]); }, ellipse(x, y, rx, ry) { tCalls.push([x, y, rx, ry]); }, rect() {},
    quadraticCurveTo() {}, bezierCurveTo() {}, drawImage() {},
    measureText: (t) => ({ width: String(t).length * 8 }), fillText(t, x, y) { tCalls.push([x, y]); } };
  const bsT = api.createBattleState({ eraYear: 1942, playerSide: 'JP', currentTurn: 10, bases: api.bases });
  const prevCreateElement = document.createElement;
  document.createElement = () => ({ width: 0, height: 0, style: {}, getContext: () => tCtx });
  try { globalThis.SolomonMap.drawMap(tCtx, 900, 400, bsT); } finally { document.createElement = prevCreateElement; }
  check('戦術マップ描画: 例外なく有限座標で描画される',
    tCalls.length > 100 && tCalls.every((c) => c.every(Number.isFinite)), `calls=${tCalls.length}`);
  if (prevPath2D2 === undefined) delete globalThis.Path2D; else globalThis.Path2D = prevPath2D2;
} catch (e) { check('保守性回帰', false, e.stack); }


console.log(failures ? `\n失敗: ${failures}件` : '\n全て合格');
process.exit(failures ? 1 : 0);
