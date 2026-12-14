// 海戦時の戦術マップ移行システム（設計: docs/tactical-battle-transition-design.md）
// 距離クラスタによる海戦検出、戦術状態の抽出、委任解決、作戦報告、戦略側への書き戻しを担う。
(function (global) {
'use strict';
const CONTACT_RADIUS_NM = 420; // 敵対艦隊同士がこの距離以内で海戦発生
const BASE_AIR_RADIUS_NM = 600; // 基地航空の参加半径
const REINFORCE_RADIUS_NM = 1000; // 増援合流の対象半径
const TACTICAL_MAX_TURN = 72; // 1時間刻み72ターン＝戦略1ターン分
const getLogi = () => global.SolomonLogistics || {};
const clone = (o) => JSON.parse(JSON.stringify(o));

function fleetAlive(f) { return (f?.ships || []).some((sh) =>!sh.sunk);}
function isActionable(f) {
const logi = getLogi();
if (f.type!== 'TP') return true;
logi.ensureFleetIntel?.(f);
return Boolean(f.tacticalCommand && logi.hasConvoyEscortShip?.(f));
}

// 距離クラスタで海戦を検出する。戻り値: encounter 配列（検出順＝時系列順の近似）
function detectEncounters(state) {
const logi = getLogi(), world = global.SolomonStrategicWorld;
if (!state?.fleets) return [];
const year = state.eraYear || 1935, month = state.eraMonth || 1;
const fleets = state.fleets.filter((f) =>!f.dockedBaseId && fleetAlive(f) && isActionable(f));
const parent = new Map(fleets.map((f) => [f.id, f.id]));
const find = (id) => { let r = id; while (parent.get(r)!== r) r = parent.get(r); return r;};
const union = (a, b) => { const ra = find(a), rb = find(b); if (ra!== rb) parent.set(ra, rb);};
for (let i = 0; i < fleets.length; i++) for (let j = i + 1; j < fleets.length; j++) {
const a = fleets[i], b = fleets[j];
if (logi.calcNauticalMiles(a.lat, a.lon, b.lat, b.lon) <= CONTACT_RADIUS_NM) union(a.id, b.id);
}
const clusters = new Map();
fleets.forEach((f) => { const r = find(f.id); if (!clusters.has(r)) clusters.set(r, []); clusters.get(r).push(f);});

const encounters = [];
clusters.forEach((members) => {
const axis = members.filter((f) => logi.getAllianceKey(f.owner) === 'AXIS');
const allies = members.filter((f) => logi.getAllianceKey(f.owner) === 'ALLIES');
if (!axis.length ||!allies.length) return;
const atWarPair = axis.some((a) => allies.some((b) => logi.areFactionsAtWar(a.owner, b.owner, year, month)
&& logi.calcNauticalMiles(a.lat, a.lon, b.lat, b.lon) <= CONTACT_RADIUS_NM));
if (!atWarPair) return;
const lat = members.reduce((s, f) => s + f.lat, 0) / members.length;
const lon = members.reduce((s, f) => s + f.lon, 0) / members.length;
const zone = (world?.STRATEGIC_SEA_ZONES || []).map((z) => ({ z, d: logi.calcNauticalMiles(lat, lon, z.lat, z.lon)}))
.sort((a, b) => a.d - b.d)[0]?.z || { id: 'zone_open_sea', name: '外洋'};
const playerSide = state.playerSide || 'JP';
const involvesPlayer = members.some((f) => f.owner === playerSide || logi.isAlliedFaction?.(f.owner, playerSide));
const baseIds = (state.bases || [])
.filter((b) => ((b.airbaseLv ?? b.airLv) || 0) > 0 && logi.calcNauticalMiles(lat, lon, b.lat, b.lon) <= BASE_AIR_RADIUS_NM)
.map((b) => b.id);
encounters.push({
id: `enc_${state.currentTurn || 1}_${encounters.length}_${zone.id}`,
zoneId: zone.id, zoneName: zone.name, battleName: `${zone.name}沖海戦`,
lat: Number(lat.toFixed(3)), lon: Number(lon.toFixed(3)),
axisFleets: axis.map((f) => f.id), alliesFleets: allies.map((f) => f.id),
fleetIds: members.map((f) => f.id), baseIds, involvesPlayer,
detectedTurn: state.currentTurn || 1
});
});
return encounters;
}

function shipDamagePct(sh) {
const parts = sh?.parts || [];
if (!parts.length) return sh?.sunk? 100: 0;
const avg = parts.reduce((s, p) => s + Math.max(0, Math.min(100, p.hp?? 100)), 0) / parts.length;
return Math.round(100 - avg);
}
function airCount(units) { return Object.values(units || {}).reduce((s, c) => s + (c || 0), 0);}

// 戦闘前スナップショット（作戦報告の差分用）
function snapshotEncounter(state, enc) {
const ships = {}, air = {};
(state.fleets || []).filter((f) => enc.fleetIds.includes(f.id)).forEach((f) => {
air[`fleet:${f.id}`] = (f.ships || []).reduce((s, sh) => s + airCount(sh.airUnits), 0);
(f.ships || []).forEach((sh) => { ships[`${f.id}:${sh.name}`] = { fleetShort: f.short, owner: f.owner, name: sh.name, classKey: sh.classKey, dmg: shipDamagePct(sh), sunk: Boolean(sh.sunk)};});
});
(state.bases || []).filter((b) => (enc.baseIds || []).includes(b.id)).forEach((b) => { air[`base:${b.id}`] = airCount(b.airUnits);});
return { ships, air};
}


// 動的戦闘用の離脱海域を生成する（ソロモン固定の離脱海域をそのまま使うと
// マリアナ沖等では到達不能になるため、接触点から自軍根拠地方向へ配置する）
const WITHDRAWAL_ZONE_RADIUS_NM = 110; // 固定マップの32〜35nmより広く、入りやすい
const WITHDRAWAL_ZONE_DIST_NM = 620; // 接触点からの距離（拡大後のマップ内）
function destPointNm(lat, lon, bearingDeg, distNm) {
const rad = bearingDeg * Math.PI / 180;
return {
lat: Number((lat + distNm / 60 * Math.cos(rad)).toFixed(3)),
lon: Number((lon + distNm / 60 * Math.sin(rad) / Math.max(0.35, Math.cos(lat * Math.PI / 180))).toFixed(3))
};
}
function buildWithdrawalZones(state, enc) {
const logi = getLogi();
const owners = [...new Set((state.fleets || []).filter((f) => enc.fleetIds.includes(f.id)).map((f) => f.owner))];
return owners.map((owner) => {
// 自軍・同盟の港湾拠点のうち接触点に最も近いものを後方根拠地とする
const home = (state.bases || [])
.filter((b) => (b.owner === owner || logi.isAlliedFaction?.(b.owner, owner)) && (b.portLv || 0) > 0)
.map((b) => ({ b, d: logi.calcNauticalMiles(enc.lat, enc.lon, b.lat, b.lon)}))
.sort((x, y) => x.d - y.d)[0]?.b;
// 撤退軸: 敵艦隊重心→自軍艦隊重心の方向。最寄り根拠地がその方向（±90°）に
// ある場合だけ根拠地方向を採用する（接触点直近の基地へ向かうと敵側へ抜けるため）
const own = (state.fleets || []).filter((f) => enc.fleetIds.includes(f.id) && (f.owner === owner || logi.isAlliedFaction?.(f.owner, owner)));
const foes = (state.fleets || []).filter((f) => enc.fleetIds.includes(f.id) && f.owner !== owner && !logi.isAlliedFaction?.(f.owner, owner));
const centroid = (arr) => arr.length
? { lat: arr.reduce((s, f) => s + f.lat, 0) / arr.length, lon: arr.reduce((s, f) => s + f.lon, 0) / arr.length }
: { lat: enc.lat, lon: enc.lon };
const oc = centroid(own), fc = centroid(foes);
const axisBearing = ((Math.atan2((oc.lon - fc.lon) * Math.cos(enc.lat * Math.PI / 180), oc.lat - fc.lat) * 180 / Math.PI) + 360) % 360;
let bearing = axisBearing, short = '後方方面', targetBaseId = null;
if (home) {
const homeBearing = logi.calcBearingDeg(enc.lat, enc.lon, home.lat, home.lon);
const diff = 180 - Math.abs(Math.abs(homeBearing - axisBearing) % 360 - 180);
const homeDist = logi.calcNauticalMiles(enc.lat, enc.lon, home.lat, home.lon);
if (diff <= 90 && homeDist > 120) { bearing = homeBearing; short = `${home.short}方面`; targetBaseId = home.id; }
else if (homeDist <= 400) { short = `${home.short}方面`; targetBaseId = home.id; }
}
const pos = destPointNm(enc.lat, enc.lon, bearing, WITHDRAWAL_ZONE_DIST_NM);
return {
id: `dyn_exit_${owner.toLowerCase()}`, owner,
name: `${short}離脱海域`, short,
lat: pos.lat, lon: pos.lon,
radiusNm: WITHDRAWAL_ZONE_RADIUS_NM, targetBaseId
};
});
}

// 戦略状態から戦術状態を抽出する（実位置配置・基地航空参加・増援予定）
function extractEncounter(state, enc) {
const logi = getLogi();
const fleets = (state.fleets || []).filter((f) => enc.fleetIds.includes(f.id)).map((f) => {
const c = clone(f); c.waypoints = []; c.collisionIsland = null; return c;
});
const bases = (state.bases || []).filter((b) => (enc.baseIds || []).includes(b.id)).map((b) => clone(b));
const pendingReinforcements = (state.fleets || [])
.filter((f) =>!f.dockedBaseId && fleetAlive(f) &&!enc.fleetIds.includes(f.id))
.map((f) => ({ f, d: logi.calcNauticalMiles(enc.lat, enc.lon, f.lat, f.lon)}))
.filter(({ d}) => d > CONTACT_RADIUS_NM && d <= REINFORCE_RADIUS_NM)
.map(({ f, d}) => {
const speed = Math.max(8, logi.getFleetMovementSpec?.(f, state.factions?.[f.owner])?.speedKt || 16);
const c = clone(f); c.waypoints = [[enc.lat, enc.lon]]; c.collisionIsland = null;
return { etaTurn: Math.max(2, Math.min(TACTICAL_MAX_TURN, Math.round((d - CONTACT_RADIUS_NM) / speed))), fleet: c};
});
const tac = logi.createBattleState({
mode: 'tactical', scenarioId: `encounter_${enc.zoneId}`, sourceZoneId: enc.zoneId,
eraYear: state.eraYear || 1942, eraMonth: state.eraMonth || 8,
playerSide: state.playerSide || 'JP', currentTurn: 1, maxTurn: TACTICAL_MAX_TURN,
factions: state.factions, intelCatalog: state.intelCatalog, bases, fleets,
withdrawalZones: buildWithdrawalZones(state, enc)
});
tac.encounter = clone(enc);
tac.tacticalCenter = { lat: enc.lat, lon: enc.lon};
tac.pendingReinforcements = pendingReinforcements;
tac.battleLog = [];
tac.beforeSnapshot = snapshotEncounter(state, enc);
return tac;
}

// 到着時刻に達した増援を合流させる
function spawnDueReinforcements(tac) {
const logs = [];
if (!Array.isArray(tac.pendingReinforcements)) return logs;
const due = tac.pendingReinforcements.filter((r) => (tac.currentTurn || 1) >= r.etaTurn);
tac.pendingReinforcements = tac.pendingReinforcements.filter((r) => (tac.currentTurn || 1) < r.etaTurn);
due.forEach((r) => {
if ((tac.fleets || []).some((f) => f.id === r.fleet.id)) return;
tac.fleets.push(r.fleet);
logs.push(`${r.fleet.short}が戦域に到着しました。`);
});
return logs;
}

function classifyPhase(text) {
if (/索敵|発見|探知|触接|接触喪失/.test(text)) return 'recon';
if (/空襲|発進|迎撃|直掩|爆撃|雷撃隊|航空/.test(text)) return 'air';
if (/離脱|追撃|回避|帰還|撤退/.test(text)) return 'pursuit';
return 'surface';
}

// 作戦報告を組み立てる（HOI4の分析＋太平洋戦記3のフェーズ叙述の合成）
function buildBattleReport(enc, before, tac, logs, outcome) {
const logi = getLogi(), shipApi = global.SolomonShips;
const phases = { recon: [], air: [], surface: [], pursuit: []};
(logs || []).forEach((line) => { const p = classifyPhase(String(line)); if (phases[p].length < 14) phases[p].push(String(line));});
const allLogsText = (logs || []).join('\n');
const rows = [];
const afterShips = new Map();
[...(tac.fleets || []),...(tac.withdrawnFleets || [])].forEach((f) => {
(f.ships || []).forEach((sh) => afterShips.set(`${f.id}:${sh.name}`, { fleet: f, sh}));
});
Object.entries(before?.ships || {}).forEach(([key, b]) => {
const a = afterShips.get(key);
const sunk =!a || Boolean(a.sh.sunk);
const dmgAfter = sunk? 100: shipDamagePct(a.sh);
if (!sunk && dmgAfter <= b.dmg) return;
const nameLogs = allLogsText.split('\n').filter((l) => l.includes(b.name));
const count = (re) => nameLogs.filter((l) => re.test(l)).length;
const parts = a?.sh?.parts || [];
const worst = parts.filter((p) => (p.hp?? 100) < 70).sort((x, y) => (x.hp?? 100) - (y.hp?? 100)).slice(0, 2)
.map((p) => shipApi?.PART_TYPES?.[p.type]?.label || p.type);
rows.push({
name: b.name, fleetShort: b.fleetShort, owner: b.owner,
dmgBefore: b.dmg, dmgAfter,
hits: { gun: count(/砲撃|主砲|砲弾|命中/), torp: count(/魚雷|雷撃/), bomb: count(/爆弾|爆撃|急降下/)},
flood: parts.some((p) => (p.flood || 0) > 0), fire: parts.some((p) => (p.fire || 0) > 0),
worstParts: worst,
verdict: sunk? '沈没': dmgAfter >= 55? '大破': dmgAfter >= 30? '中破': '小破'
});
});
rows.sort((x, y) => y.dmgAfter - x.dmgAfter);
let airBefore = 0, airAfter = 0;
Object.values(before?.air || {}).forEach((v) => { airBefore += v;});
(tac.fleets || []).forEach((f) => { airAfter += (f.ships || []).filter((sh) =>!sh.sunk).reduce((s, sh) => s + airCount(sh.airUnits), 0);});
(tac.bases || []).forEach((b) => { airAfter += airCount(b.airUnits);});
const sunkBy = (alliance) => rows.filter((r) => r.verdict === '沈没' && logi.getAllianceKey(r.owner) === alliance).length;
const heavyBy = (alliance) => rows.filter((r) => r.verdict === '大破' && logi.getAllianceKey(r.owner) === alliance).length;
return {
battleName: enc.battleName || `${enc.zoneName}沖海戦`, zoneName: enc.zoneName,
verdict: outcome?.verdict || '戦闘終了', phases, shipRows: rows,
airLoss: Math.max(0, airBefore - airAfter),
summary: {
axisSunk: sunkBy('AXIS'), alliesSunk: sunkBy('ALLIES'),
axisHeavy: heavyBy('AXIS'), alliesHeavy: heavyBy('ALLIES')
}
};
}

// 戦術結果を戦略側へ書き戻す
function applyOutcome(state, tac) {
const logi = getLogi();
if (!state ||!tac) return { survivingCount: 0, lostCount: 0};
const enc = tac.encounter || {};
const tacMap = new Map([...(tac.fleets || []),...(tac.withdrawnFleets || [])].map((f) => [f.id, f]));
const participated = new Set([...(enc.fleetIds || []),...tacMap.keys()]);
let surviving = 0, lost = 0;
const updated = [];
(state.fleets || []).forEach((sf) => {
if (!participated.has(sf.id)) { updated.push(sf); return;}
const tf = tacMap.get(sf.id);
const prevAlive = (sf.ships || []).filter((sh) =>!sh.sunk).length;
if (!tf) { lost += prevAlive; return;}
const alive = (tf.ships || []).filter((sh) =>!sh.sunk);
lost += Math.max(0, prevAlive - alive.length); surviving += alive.length;
if (!alive.length) return;
Object.assign(sf, {
ships: alive, lat: tf.lat, lon: tf.lon, fuel: tf.fuel,
ammoPct: tf.ammoPct, waterPct: tf.waterPct, cargoLoad: tf.cargoLoad, troopLoad: tf.troopLoad,
dockedBaseId: null, waypoints: [], airStandingOrder: tf.airStandingOrder || sf.airStandingOrder
});
logi.ensureFleetIntel?.(sf); updated.push(sf);
});
tacMap.forEach((tf, id) => {
if (updated.some((sf) => sf.id === id)) return;
const alive = (tf.ships || []).filter((sh) =>!sh.sunk);
if (!alive.length) return;
const c = Object.assign(clone(tf), { ships: alive, dockedBaseId: null, waypoints: [], withdrawDest: null});
logi.ensureFleetIntel?.(c); updated.push(c); surviving += alive.length;
});
state.fleets = updated;
if (Array.isArray(tac.bases) && tac.bases.length) {
const baseMap = new Map(tac.bases.map((b) => [b.id, b]));
(state.bases || []).forEach((sb) => {
const tb = baseMap.get(sb.id); if (!tb) return;
sb.owner = tb.owner; sb.runwayDamage = tb.runwayDamage || 0;
if (tb.airUnits) sb.airUnits = {...tb.airUnits};
if (tb.airStandingOrder) sb.airStandingOrder = tb.airStandingOrder;
});
}
if (tac.factions) state.factions = clone(tac.factions);
if (tac.intelCatalog) state.intelCatalog = clone(tac.intelCatalog);
state.pendingEncounters = (state.pendingEncounters || []).filter((e) => e.id!== enc.id);
return { survivingCount: surviving, lostCount: lost, zoneId: enc.zoneId || tac.sourceZoneId};
}

// 委任解決: 72時間を両軍AI＋常設命令で解決する
function resolveDelegated(state, enc) {
const logi = getLogi();
const tac = extractEncounter(state, enc);
const logs = [`${enc.battleName}（枢軸${enc.axisFleets.length}部隊×連合${enc.alliesFleets.length}部隊）— 司令官に委任`];
for (let h = 1; h <= TACTICAL_MAX_TURN; h++) {
tac.currentTurn = h;
const info = logi.getTurnInfo(h, TACTICAL_MAX_TURN);
logs.push(...spawnDueReinforcements(tac));
const aiRes = logi.runEnemyAI?.(tac, info);
if (aiRes?.logs?.length) logs.push(...aiRes.logs);
// 自軍側もAIに委任する（playerSideを一時的に反転して敵AI経路を流用）
const savedSide = tac.playerSide;
const enemyRep = (tac.fleets || []).find((f) => logi.getAllianceKey(f.owner)!== logi.getAllianceKey(savedSide))?.owner;
if (enemyRep) {
tac.playerSide = enemyRep;
const ownRes = logi.runEnemyAI?.(tac, info);
if (ownRes?.logs?.length) logs.push(...ownRes.logs);
tac.playerSide = savedSide;
}
const soCtx = { hour: info.hour, phase: info.phase, hourTurn: h, playerSide: tac.playerSide, year: tac.eraYear, month: tac.eraMonth, firstHour: h === 1};
if (global.SolomonAirStandingOrders) logs.push(...global.SolomonAirStandingOrders.processStandingOrdersHour(tac, soCtx));
if (global.SolomonAircraft?.processAirFlightsTurn && tac.airFlights.length) {
const beforeFlights = [...tac.airFlights];
const airRes = global.SolomonAircraft.processAirFlightsTurn(tac.airFlights, tac.fleets, tac.bases, info.phase, tac.playerSide, tac.factions, tac.intelCatalog, h);
tac.airFlights = airRes.flights;
if (airRes.logs?.length) logs.push(...airRes.logs);
if (global.SolomonAirStandingOrders) logs.push(...global.SolomonAirStandingOrders.reconcileStandingFlights(tac, beforeFlights, soCtx));
}
// 艦隊移動（委任時はAIが付けた針路を進める）
(tac.fleets || []).forEach((f) => {
if (!f.waypoints?.length || (f.fuel || 0) <= 0) return;
const spec = logi.getFleetMovementSpec?.(f, tac.factions?.[f.owner]) || { speedKt: 16, fuelPerHour: 10};
let rem = spec.speedKt;
while (rem > 0.01 && f.waypoints.length) {
const wp = f.waypoints[0], dist = logi.calcNauticalMiles(f.lat, f.lon, wp[0], wp[1]);
if (dist <= rem) { f.lat = wp[0]; f.lon = wp[1]; f.waypoints.shift(); rem -= dist;}
else { const r = rem / dist; f.lat += (wp[0] - f.lat) * r; f.lon += (wp[1] - f.lon) * r; rem = 0;}
}
f.fuel = Math.max(0, (f.fuel || 0) - spec.fuelPerHour);
});
const surf = logi.evaluateSurfaceEngagements?.(tac.fleets, info.phase, h, tac.playerSide, tac.factions, tac.intelCatalog, tac.eraYear, tac.eraMonth);
if (surf?.logs?.length) logs.push(...surf.logs);
if (global.SolomonShips?.processShipTurnDamage) {
tac.fleets.forEach((f) => {
(f.ships || []).forEach((sh) => { if (!sh.sunk) global.SolomonShips.processShipTurnDamage(sh);});
f.ships = (f.ships || []).filter((sh) =>!sh.sunk);
});
tac.fleets = tac.fleets.filter((f) => f.ships.length > 0);
}
const axisAlive = tac.fleets.some((f) => logi.getAllianceKey(f.owner) === 'AXIS');
const alliesAlive = tac.fleets.some((f) => logi.getAllianceKey(f.owner) === 'ALLIES');
if (!axisAlive ||!alliesAlive) { logs.push('一方の艦隊が戦域から消滅しました。'); break;}
}
const outcome = logi.evaluateScenarioOutcome? logi.evaluateScenarioOutcome(tac): null;
const report = buildBattleReport(enc, tac.beforeSnapshot, tac, logs, outcome);
const sync = applyOutcome(state, tac);
if (!Array.isArray(state.battleReports)) state.battleReports = [];
state.battleReports.push(report);
if (state.battleReports.length > 12) state.battleReports = state.battleReports.slice(-12);
return { ok: true, outcome, report, logs, sync};
}

const exportsObj = {
CONTACT_RADIUS_NM, BASE_AIR_RADIUS_NM, REINFORCE_RADIUS_NM, TACTICAL_MAX_TURN,
WITHDRAWAL_ZONE_RADIUS_NM, WITHDRAWAL_ZONE_DIST_NM, buildWithdrawalZones,
detectEncounters, snapshotEncounter, extractEncounter, spawnDueReinforcements,
buildBattleReport, applyOutcome, resolveDelegated, shipDamagePct
};
global.SolomonTacticalTransition = exportsObj;
if (global.SolomonLogistics) Object.assign(global.SolomonLogistics, exportsObj);
})(window);
