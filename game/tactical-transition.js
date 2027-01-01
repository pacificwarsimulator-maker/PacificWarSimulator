// 海戦時の戦術マップ移行システム（設計: docs/tactical-battle-transition-design.md）
// 距離クラスタによる海戦検出、戦術状態の抽出、委任解決、作戦報告、戦略側への書き戻しを担う。
(function (global) {
'use strict';
const CONTACT_RADIUS_NM = 420; // 敵対艦隊同士がこの距離以内で海戦発生
const BASE_AIR_RADIUS_NM = 600; // 基地航空の参加半径
const REINFORCE_RADIUS_NM = 1000; // 増援合流の対象半径
const TACTICAL_MAX_TURN = global.SolomonConstants.TACTICAL_MAX_TURN; // 正本: game/constants.js
const getLogi = () => global.SolomonLogistics || {};
const clone = (o) => JSON.parse(JSON.stringify(o));
const normalizeLon = (lon) => ((lon + 540) % 360) - 180;
// 日付変更線を跨いでも重心が壊れないよう経度は円平均で求める
function centroidOf(fleets, fallback) {
if (!fleets.length) return fallback;
const lat = fleets.reduce((sum, f) => sum + f.lat, 0) / fleets.length;
const sin = fleets.reduce((sum, f) => sum + Math.sin(f.lon * Math.PI / 180), 0);
const cos = fleets.reduce((sum, f) => sum + Math.cos(f.lon * Math.PI / 180), 0);
return { lat, lon: normalizeLon(Math.atan2(sin, cos) * 180 / Math.PI) };
}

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
const membersOf = new Map(fleets.map((f) => [f.id, [f]]));
// 鎖状連結でクラスタ直径が無制限に肥大化しないよう、連結後の最大艦隊間距離に上限を置く。
// また中立第三艦隊を鎖の橋にしない（同一・同盟・交戦ペアのみ連結する）。
const MAX_CLUSTER_DIAMETER_NM = 900;
const pairs = [];
for (let i = 0; i < fleets.length; i++) for (let j = i + 1; j < fleets.length; j++) {
const a = fleets[i], b = fleets[j];
const d = logi.calcNauticalMiles(a.lat, a.lon, b.lat, b.lon);
if (d > CONTACT_RADIUS_NM) continue;
const meaningful = a.owner === b.owner || logi.isAlliedFaction?.(a.owner, b.owner)
|| logi.areFactionsAtWar(a.owner, b.owner, year, month);
if (meaningful) pairs.push({ a, b, d });
}
pairs.sort((x, y) => x.d - y.d);
pairs.forEach(({ a, b }) => {
const ra = find(a.id), rb = find(b.id);
if (ra === rb) return;
const merged = [...membersOf.get(ra), ...membersOf.get(rb)];
let diameter = 0;
for (let i = 0; i < merged.length && diameter <= MAX_CLUSTER_DIAMETER_NM; i++)
for (let j = i + 1; j < merged.length; j++)
diameter = Math.max(diameter, logi.calcNauticalMiles(merged[i].lat, merged[i].lon, merged[j].lat, merged[j].lon));
if (diameter > MAX_CLUSTER_DIAMETER_NM) return;
parent.set(ra, rb);
membersOf.set(rb, merged);
membersOf.delete(ra);
});
const clusters = new Map();
fleets.forEach((f) => { const r = find(f.id); if (!clusters.has(r)) clusters.set(r, []); clusters.get(r).push(f);});

const encounters = [];
clusters.forEach((members) => {
// 交戦ペア（isWarPair）を起点に両陣営を外交関係で二分する。中立陣営（ソ連等）も交戦中なら参加する
let seedPair = null;
for (let i = 0; i < members.length && !seedPair; i++) for (let j = i + 1; j < members.length; j++) {
const a = members[i], b = members[j];
if (logi.areFactionsAtWar(a.owner, b.owner, year, month) && logi.calcNauticalMiles(a.lat, a.lon, b.lat, b.lon) <= CONTACT_RADIUS_NM) { seedPair = [a, b]; break; }
}
if (!seedPair) return;
// 陣営所属は「相手側の種陣営と交戦中」を必須とする。非交戦の同盟・中立第三者は
// 海戦に参加させない（モーダル表示・委任終了判定・書き戻しの混入防止）
const atWar = (a, b) => logi.areFactionsAtWar(a, b, year, month);
const sideAOwners = [...new Set(members.filter((f) => f.owner === seedPair[0].owner || (atWar(f.owner, seedPair[1].owner) && !atWar(f.owner, seedPair[0].owner))).map((f) => f.owner))];
const sideBOwners = [...new Set(members.filter((f) => !sideAOwners.includes(f.owner) && (f.owner === seedPair[1].owner || (atWar(f.owner, seedPair[0].owner) && !atWar(f.owner, seedPair[1].owner)))).map((f) => f.owner))];
const axis = members.filter((f) => sideAOwners.includes(f.owner));
const allies = members.filter((f) => sideBOwners.includes(f.owner));
if (!axis.length || !allies.length) return;
const participants = [...axis, ...allies];
const { lat, lon } = centroidOf(participants, { lat: 0, lon: 0 });
const zone = (world?.STRATEGIC_SEA_ZONES || []).map((z) => ({ z, d: logi.calcNauticalMiles(lat, lon, z.lat, z.lon)}))
.sort((a, b) => a.d - b.d)[0]?.z || { id: 'zone_open_sea', name: '外洋'};
const playerSide = state.playerSide || 'JP';
const involvesPlayer = participants.some((f) => f.owner === playerSide);
const baseIds = (state.bases || [])
.filter((b) => (sideAOwners.includes(b.owner) || sideBOwners.includes(b.owner)) && (b.airbaseLv || 0) > 0 && logi.calcNauticalMiles(lat, lon, b.lat, b.lon) <= BASE_AIR_RADIUS_NM)
.map((b) => b.id);
encounters.push({
id: `enc_${state.currentTurn || 1}_${encounters.length}_${zone.id}`,
zoneId: zone.id, zoneName: zone.name, battleName: `${zone.name}沖海戦`,
lat: Number(lat.toFixed(3)), lon: Number(lon.toFixed(3)),
axisFleets: axis.map((f) => f.id), alliesFleets: allies.map((f) => f.id), sideAOwners, sideBOwners,
fleetIds: participants.map((f) => f.id), baseIds, involvesPlayer,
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
function airCount(units) { return Object.values(units || {}).reduce((s, c) => s + (Number.isFinite(c) ? Math.min(2000, Math.max(0, c)) : 0), 0); }
// 拠点の保有機数（稼働＋修理中）。作戦報告の喪失差分では、戦闘中に損傷して
// 修理キューへ移った機を喪失と数えないよう前後とも保有で数える（監査2026-12-27）
function baseAirHeld(b) { return airCount(b?.airUnits) + (Array.isArray(b?.airRepairQueue) ? b.airRepairQueue : []).reduce((s, e) => s + (Number.isFinite(e?.count) ? Math.max(0, e.count) : 0), 0); }
function shipAirHeld(sh) { return airCount(sh?.airUnits) + (Array.isArray(sh?.airRepairQueue) ? sh.airRepairQueue : []).reduce((s, e) => s + (Number.isFinite(e?.count) ? Math.max(0, e.count) : 0), 0); } // 艦も保有基準（第2段階）

// 艦の突き合わせキー。艦隊IDを含めないため分離・統合でも沈没誤判定にならず、
// 同名同艦級は出現順の連番で区別する
function shipKey(owner, sh, occurrence) { return `${owner}|${sh.name}|${sh.classKey || ''}|${occurrence}`; }
function keyedShips(fleets) {
const counts = {}, out = [];
(fleets || []).forEach((f) => (f.ships || []).forEach((sh) => {
const baseKey = `${f.owner}|${sh.name}|${sh.classKey || ''}`;
const occ = counts[baseKey] || 0; counts[baseKey] = occ + 1;
out.push({ key: shipKey(f.owner, sh, occ), fleet: f, sh });
}));
return out;
}

// 戦闘前スナップショット（作戦報告の差分用）。移行後の戦術側艦隊から作る
// （移行前の戦略状態から作ると、艦級移行した艦が突き合わせで沈没と
// 誤判定される。同名同艦級は出現順の連番で対応付ける）。
function snapshotEncounter(fleets, bases, enc) {
const ships = {}, air = {};
(fleets || []).forEach((f) => { air[`fleet:${f.id}`] = (f.ships || []).filter((sh) => !sh.sunk).reduce((sum, sh) => sum + shipAirHeld(sh), 0); }); // 戦闘前から沈没していた艦は損失に数えない
keyedShips(fleets).forEach(({ key, fleet, sh }) => {
ships[key] = { fleetShort: fleet.short, owner: fleet.owner, name: sh.name, classKey: sh.classKey, dmg: shipDamagePct(sh), sunk: Boolean(sh.sunk), ledger: clone(sh.damageLedger || {}) };
});
(bases || []).forEach((b) => { air[`base:${b.id}`] = baseAirHeld(b); });
return { ships, air, fleetIds: [...enc.fleetIds], baseIds: [...(enc.baseIds || [])] };
}


// 動的戦闘用の離脱海域を生成する（ソロモン固定の離脱海域をそのまま使うと
// マリアナ沖等では到達不能になるため、接触点から自軍根拠地方向へ配置する）
const WITHDRAWAL_ZONE_RADIUS_NM = 110; // 固定マップの32〜35nmより広く、入りやすい
const WITHDRAWAL_ZONE_DIST_NM = 620; // 接触点からの距離（拡大後のマップ内）
function destPointNm(lat, lon, bearingDeg, distNm) {
const rad = bearingDeg * Math.PI / 180;
return {
lat: Number((lat + distNm / 60 * Math.cos(rad)).toFixed(3)),
lon: Number(normalizeLon(lon + distNm / 60 * Math.sin(rad) / Math.max(0.35, Math.cos(lat * Math.PI / 180))).toFixed(3))
};
}
function buildWithdrawalZones(state, enc) {
const logi = getLogi();
const owners = [...new Set((state.fleets || []).filter((f) => enc.fleetIds.includes(f.id)).map((f) => f.owner))];
return owners.map((owner) => {
// 自軍・同盟の港湾拠点のうち接触点に最も近いものを後方根拠地とする。
// 河川港は、参加艦隊のいずれかが遡航区分内で入港可な場合だけ候補にする
// （河川上の接触で海洋港まで離脱させられ、戻れなくなる形を防ぐ。2026-12-23監査）
const ownEnc = (state.fleets || []).filter((f) => enc.fleetIds.includes(f.id) && (f.owner === owner || logi.isAlliedFaction?.(f.owner, owner)));
const home = (state.bases || [])
.filter((b) => (b.owner === owner || logi.isAlliedFaction?.(b.owner, owner)) && (b.portLv || 0) > 0 && b.isPort !== false
&& (!b.riverPort || ownEnc.some((f) => logi.canFleetDock?.(f, b).ok)))
.map((b) => ({ b, d: logi.calcNauticalMiles(enc.lat, enc.lon, b.lat, b.lon)}))
.sort((x, y) => x.d - y.d)[0]?.b;
// 撤退軸: 敵艦隊重心→自軍艦隊重心の方向。最寄り根拠地がその方向（±90°）に
// ある場合だけ根拠地方向を採用する（接触点直近の基地へ向かうと敵側へ抜けるため）
const own = (state.fleets || []).filter((f) => enc.fleetIds.includes(f.id) && (f.owner === owner || logi.isAlliedFaction?.(f.owner, owner)));
const foes = (state.fleets || []).filter((f) => enc.fleetIds.includes(f.id) && f.owner !== owner && !logi.isAlliedFaction?.(f.owner, owner));
const centroid = (arr) => centroidOf(arr, { lat: enc.lat, lon: enc.lon });
const oc = centroid(own), fc = centroid(foes);
const axisBearing = ((Math.atan2(normalizeLon(oc.lon - fc.lon) * Math.cos(enc.lat * Math.PI / 180), oc.lat - fc.lat) * 180 / Math.PI) + 360) % 360;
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


// ---- 時刻スケール換算 ----
// 戦略側の絶対時刻は hourTurn = currentTurn*72 + h（h=0..71）、戦術側は 1〜72。
// 抽出時に timeBaseHour = 戦略 currentTurn*72 を基準として差し引き、
// 書き戻し時に足し戻す。対象フィールド（grep棚卸し済み）:
//   airStandingOrder.cooldownUntilHour / pendingReadyHour / pendingContactHour
//   fleet・base の aiLastReconTurn / aiLastBaseStrikeTurn / aiLastStrikeTurn /
//   aiLastLongBaseStrikeTurn（AI発進判断の絶対時刻。長距離間隔は監査2026-12-29で追加）
//   fleet.intel[observer].lastTurn / base.intel[observer].lastTurn
//   groundUnit.reserveCooldownUntilTurn（戦略ターン単位のため別換算）
//   fleet.portOpDoneTurn（戦略ターン単位のため別換算）
// 相対カウンタ（suppressedTurns / subStrikeCooldown / prepSuppressTurns /
// ordnanceState.rearmTurnsLeft / delayTurns）は換算不要。
function shiftHourFields(unit, delta) {
if (!unit) return;
const order = unit.airStandingOrder;
if (order) ['cooldownUntilHour', 'pendingReadyHour', 'pendingContactHour'].forEach((k) => {
if (typeof order[k] === 'number') order[k] += delta;
});
['aiLastReconTurn', 'aiLastBaseStrikeTurn', 'aiLastStrikeTurn', 'aiLastLongBaseStrikeTurn', 'aiLastCarrierBaseStrikeTurn', 'aiLastDetachTurn', 'lastBaseRepairHour'].forEach((k) => {
if (typeof unit[k] === 'number' && Number.isFinite(unit[k])) unit[k] += delta;
});
(unit.pendingWatchReports || []).forEach((r) => {
if (r && typeof r.deliverHour === 'number') r.deliverHour += delta;
});
// 監視哨警報の期限も同じ時刻系（換算漏れで境界跨ぎ警報が死ぬ。監査2026-12-28）
if (unit.watchAlert && typeof unit.watchAlert.untilHour === 'number') unit.watchAlert.untilHour += delta;
// 拠点intelのlastTurnは戦略ターン単位（艦隊intelの時間刻みとは尺度が違う）
// ため換算しない。換算すると負数化して鮮度が常に期限切れになる（2026-12-26）。
// 輸送任務の制圧待ち開始時刻も同じ時刻系（換算漏れでencounter往復後に
// 未来値化して待機が再開した。監査2026-12-30）
if (unit.aiTpMission && typeof unit.aiTpMission.waitSinceTurn === 'number'
&& Number.isFinite(unit.aiTpMission.waitSinceTurn)) unit.aiTpMission.waitSinceTurn += delta;
if (unit.aiTpMission && typeof unit.aiTpMission.waitUntilTurn === 'number'
&& Number.isFinite(unit.aiTpMission.waitUntilTurn)) unit.aiTpMission.waitUntilTurn += delta;
const isBaseUnit = 'airbaseLv' in unit || 'portLv' in unit;
if (!isBaseUnit) Object.values(unit.intel || {}).forEach((intel) => {
if (intel && typeof intel.lastTurn === 'number' && intel.lastTurn > 0) intel.lastTurn += delta;
});
}
// 上陸準備度・浜辺処理は戦略ターン単位のため、戦術72時間の間は
// ウィンドウとして保持し、書き戻しで戦略ターンへ戻す（尺度違いのリセット防止）
function prepToTactical(rec, state) {
if (!rec) return;
const cur = state.currentTurn || 1;
if (typeof rec.expiresTurn === 'number') rec.expiresTurn = TACTICAL_MAX_TURN + Math.max(0, rec.expiresTurn - cur) * TACTICAL_MAX_TURN;
if (rec.gainTurn === cur) { rec.gainTurn = 1; rec.gainWindowEndTurn = TACTICAL_MAX_TURN; }
else { rec.gainTurn = 0; rec.gainWindowEndTurn = null; rec.gainThisTurn = 0; }
rec.updatedTurn = 0;
}
function prepToStrategic(rec, state) {
if (!rec) return;
const cur = state.currentTurn || 1;
if ((rec.updatedTurn || 0) >= 1) {
rec.expiresTurn = cur + 8; rec.updatedTurn = cur;
if ((rec.gainThisTurn || 0) > 0) rec.gainTurn = cur;
} else if (typeof rec.expiresTurn === 'number') {
rec.expiresTurn = cur + Math.max(0, Math.round((rec.expiresTurn - TACTICAL_MAX_TURN) / TACTICAL_MAX_TURN));
rec.gainTurn = 0; rec.gainThisTurn = 0;
}
rec.gainWindowEndTurn = null;
}
// 戦略→戦術: 戦略ターン単位のフィールドを戦術72時間へ写す
function convertUnitTimesToTactical(unit, state, timeBaseHour) {
shiftHourFields(unit, -timeBaseHour);
// 新しい戦術海戦では制圧待ちの判断状態を持ち越さない（同一目的地で
// 二度と待たなくなる穴。監査2026-12-30）。リセット対象は判断
// フィールド全体で揃える（監査2026-12-31 M6: 完了だけ消えて
// 決定・延長が残ると、待ちが巻き戻ったり永久待機になったりした）
if (unit.aiTpMission && typeof unit.aiTpMission === 'object') {
unit.aiTpMission.stagingWaitDone = false;
unit.aiTpMission.waitSinceTurn = null;
unit.aiTpMission.waitDanger0 = null;
unit.aiTpMission.waitDecision = null;
unit.aiTpMission.waitExtended = false;
unit.aiTpMission.waitUntilTurn = null;
unit.aiTpMission.unloadFail = 0;
}
(unit.groundUnits || []).forEach((u) => {
if (typeof u.reserveCooldownUntilTurn === 'number') {
u.reserveCooldownUntilTurn = u.reserveCooldownUntilTurn > (state.currentTurn || 1) ? TACTICAL_MAX_TURN + 1 : 0;
}
});
if (typeof unit.portOpDoneTurn === 'number') unit.portOpDoneTurn = 0;
if (typeof unit.operationResolvedTurn === 'number') unit.operationResolvedTurn = 0;
if (typeof unit.operationExecutedTurn === 'number') unit.operationExecutedTurn = 0;
// 拠点の揚陸受入量は戦術72時間を通して共有上限を維持する。
// 戦略側で未使用でもウィンドウを張り、戦術内の初回揚陸で記録が
// 毎時リセットされる迂回を防ぐ（2026-12-23監査）。
if (unit.terrainSize !== undefined || unit.isPort !== undefined) {
if (unit.landingThroughputUsedTurn === (state.currentTurn || 1)) {
unit.landingThroughputUsedTurn = 1;
} else {
unit.landingThroughputUsedTurn = 1;
unit.landingThroughputUsedMen = 0;
unit.landingThroughputUsedSupply = 0;
}
unit.landingThroughputWindowEndTurn = TACTICAL_MAX_TURN;
}
prepToTactical(unit.amphibPrepState, state);
prepToTactical(unit.amphibPrep, state);
}
// 戦術→戦略: 逆換算。tacEndTurn は戦術終了時点のターン
function convertUnitTimesToStrategic(unit, state, timeBaseHour, tacEndTurn) {
shiftHourFields(unit, timeBaseHour);
(unit.groundUnits || []).forEach((u) => {
if (typeof u.reserveCooldownUntilTurn === 'number') {
u.reserveCooldownUntilTurn = u.reserveCooldownUntilTurn > tacEndTurn ? (state.currentTurn || 1) + 1 : 0;
}
});
if (typeof unit.portOpDoneTurn === 'number' && unit.portOpDoneTurn > 0) unit.portOpDoneTurn = state.currentTurn || 1;
if ((unit.landingThroughputUsedTurn || 0) >= 1) unit.landingThroughputUsedTurn = state.currentTurn || 1;
delete unit.landingThroughputWindowEndTurn;
prepToStrategic(unit.amphibPrepState, state);
prepToStrategic(unit.amphibPrep, state);
}

// 戦略状態から戦術状態を抽出する（実位置配置・基地航空参加・増援予定）
function extractEncounter(state, enc) {
const logi = getLogi();
const timeBaseHour = global.SolomonConstants.strategicHourTurn(state.currentTurn || 1);
const fleets = (state.fleets || []).filter((f) => enc.fleetIds.includes(f.id)).map((f) => {
const c = clone(f); c.waypoints = []; c.collisionIsland = null;
convertUnitTimesToTactical(c, state, timeBaseHour);
return c;
});
const bases = (state.bases || []).filter((b) => (enc.baseIds || []).includes(b.id)).map((b) => {
const c = clone(b); convertUnitTimesToTactical(c, state, timeBaseHour); return c;
});
const sideOwnersAll = [...(enc.sideAOwners || []), ...(enc.sideBOwners || [])];
// 他の判断待ち海戦の参加艦隊は増援に取り込まない（先に解決した海戦で
// 損耗・移動すると、残りの海戦が参加者欠けた状態で始まるため）
const otherPendingFleetIds = new Set((state.pendingEncounters || [])
  .filter((e) => e.id !== enc.id).flatMap((e) => e.fleetIds || []));
const pendingReinforcements = (state.fleets || [])
.filter((f) =>!f.dockedBaseId && fleetAlive(f) &&!enc.fleetIds.includes(f.id) && !otherPendingFleetIds.has(f.id) && (!sideOwnersAll.length || sideOwnersAll.includes(f.owner)) && !(logi.fleetRiverineShips?.(f) || []).length)
.map((f) => ({ f, d: logi.calcNauticalMiles(enc.lat, enc.lon, f.lat, f.lon)}))
.filter(({ d}) => d > CONTACT_RADIUS_NM && d <= REINFORCE_RADIUS_NM)
.map(({ f, d}) => {
const baseSpeed = Math.max(8, logi.getFleetMovementSpec?.(f, state.factions?.[f.owner])?.speedKt || 16);
const wxEta = (f.type === 'SS' && f.subDepth !== 'surface') ? null
  : global.SolomonWeather?.getWeatherAt?.((f.lat + enc.lat) / 2, global.SolomonConstants.meanLon([f.lon, enc.lon]));
const speed = baseSpeed * Math.max(0.1, wxEta?.navMul ?? 1);
const c = clone(f); c.waypoints = [[enc.lat, enc.lon]]; c.collisionIsland = null;
convertUnitTimesToTactical(c, state, timeBaseHour);
return { etaTurn: Math.max(2, Math.min(TACTICAL_MAX_TURN, Math.round((d - CONTACT_RADIUS_NM) / speed))), fleet: c};
});
const tac = logi.createBattleState({
mode: 'tactical', scenarioId: `encounter_${enc.zoneId}`, sourceZoneId: enc.zoneId,
eraYear: state.eraYear || 1942, eraMonth: state.eraMonth || 8,
playerSide: state.playerSide || 'JP', currentTurn: 1, maxTurn: TACTICAL_MAX_TURN,
factions: state.factions, intelCatalog: state.intelCatalog, bases, fleets,
withdrawalZones: buildWithdrawalZones(state, enc),
historical: state.historical, rngSeed: state.rngSeed, weatherSeed: state.weatherSeed,
eraDay: global.SolomonStrategicWorld?.getStrategicDateInfo?.(state.currentTurn || 1, state.strategicTurnDays || 3)?.day,
timeBaseHour,
reinforcementFleetIds: pendingReinforcements.map((r) => r.fleet.id)
});
if (state.aiPersonalityDisabled) tac.aiPersonalityDisabled = true; // 比較用無効化を委任海戦へも引き継ぐ
// AI学習（第2段階監査2026-12-27）: 学習状態を戦術AIへ引き継ぐ。減衰基準は
// 戦術ターン（1〜72）でなく戦略ターンを使うため基準ターンを別に保持する。
if (state.aiLearning) { tac.aiLearning = clone(state.aiLearning); tac.aiLearningTurnBase = state.currentTurn || 1; }
// AI疲労・士気（第3段階）も戦術AIへ引き継ぐ（減衰基準は戦略ターン）
if (state.aiCondition) { tac.aiCondition = clone(state.aiCondition); tac.aiConditionTurnBase = state.currentTurn || 1; }
// 戦略側の毎時復旧で既に直した被害分は戦術・委任側で二重復旧しない。
// 抽出時点の被害をフロアとし、戦闘中の新規被害だけ復旧する（監査2026-12-29）。
tac.baseRepairFloors = {};
bases.forEach((b) => {
if (Number.isFinite(b.lastBaseRepairHour) && b.lastBaseRepairHour >= 0
&& (b.runwayDamage || 0) > 0) tac.baseRepairFloors[b.id] = Math.min(100, b.runwayDamage);
});
tac.encounter = clone(enc);
tac.tacticalCenter = { lat: enc.lat, lon: enc.lon};
tac.pendingReinforcements = pendingReinforcements;
tac.battleLog = [];
// 後付けした増援にも廃止艦級の移行を通し、スナップショットは移行後の
// 艦隊・基地から作る（増援は戦闘前スナップショットに含めない）
logi.migrateRemovedShipClasses?.(tac);
tac.beforeSnapshot = snapshotEncounter(tac.fleets, tac.bases, enc);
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
// 未探知の敵増援の艦隊名・到着事実を漏らさない（監査2026-12-29）
if (r.fleet.owner === tac.playerSide || getLogi().isAlliedFaction?.(r.fleet.owner, tac.playerSide)) {
logs.push(`${r.fleet.short}が戦域に到着しました。`);
}
});
return logs;
}

// 沈没艦は艦隊から除去されるため、除去前に台帳を含む記録を戦術状態へ残す
// （作戦報告の被弾内訳が沈没艦で消えないようにする）
function recordSunkShips(tac, fleet) {
if (!tac || !fleet) return;
if (!Array.isArray(tac.sunkShipRecords)) tac.sunkShipRecords = [];
(fleet.ships || []).filter((sh) => sh.sunk).forEach((sh) => {
if (tac.sunkShipRecords.some((r) => r.owner === fleet.owner && r.ship.name === sh.name && r.ship.classKey === sh.classKey && r.fleetId === fleet.id)) return;
tac.sunkShipRecords.push({ owner: fleet.owner, fleetId: fleet.id, fleetShort: fleet.short, ship: clone(sh) });
});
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
// フェーズ文は生ログのまま保存しない。敵艦名・艦隊名と正確な命中数を
// 伏せてから保存する（監査2026-12-28。旧報告は表示側でも伏せる）
const playerSide0 = tac.playerSide || 'JP';
const enemyNames = [];
Object.values(before?.ships || {}).forEach((b) => {
if (b.owner !== playerSide0 && !logi.isAlliedFaction?.(b.owner, playerSide0)) {
if (b.name) enemyNames.push([b.name, '不明艦']);
if (b.fleetShort) enemyNames.push([b.fleetShort, '敵艦隊']);
} else if (b.owner !== playerSide0) {
if (b.name) enemyNames.push([b.name, '同盟艦']);
if (b.fleetShort) enemyNames.push([b.fleetShort, '同盟艦隊']);
}
});
(tac.fleets || []).concat(tac.withdrawnFleets || []).forEach((f) => {
if (f.owner !== playerSide0 && !logi.isAlliedFaction?.(f.owner, playerSide0)) {
if (f.name) enemyNames.push([f.name, '敵艦隊']);
if (f.short) enemyNames.push([f.short, '敵艦隊']);
(f.ships || []).forEach((sh) => { if (sh.name) enemyNames.push([sh.name, '不明艦']); });
} else if (f.owner !== playerSide0) {
// 同盟艦名・艦隊名も概況化する（自軍のみ正確。監査2027-01-01）
if (f.name) enemyNames.push([f.name, '同盟艦隊']);
if (f.short) enemyNames.push([f.short, '同盟艦隊']);
(f.ships || []).forEach((sh) => { if (sh.name) enemyNames.push([sh.name, '同盟艦']); });
}
});
// 敵飛行隊名も伏せる（第2段階。maskPhaseLineの網羅漏れ是正）
(tac.airFlights || []).forEach((fl) => {
if (fl.owner !== playerSide0 && !logi.isAlliedFaction?.(fl.owner, playerSide0)) {
if (fl.name) enemyNames.push([fl.name, '敵航空隊']);
if (fl.shortName) enemyNames.push([fl.shortName, '敵航空隊']);
} else if (fl.owner !== playerSide0) {
if (fl.name) enemyNames.push([fl.name, '同盟航空隊']);
if (fl.shortName) enemyNames.push([fl.shortName, '同盟航空隊']);
}
});
const maskPhaseLine = (line) => {
let out = String(line);
enemyNames.sort((a, b) => b[0].length - a[0].length)
.forEach(([name, rep]) => { if (name) out = out.split(name).join(rep); });
// 敵艦内部の状態（発電機水没・区画健全度・弾薬枯渇・潜航深度・積載内訳）は
// 観測できないため、フェーズ文へ残さない（2026-12-28 戦況報告精査）
if (/発電機|健全度\d|応急修理|浸水伝播/.test(out) && out.includes('不明艦')) return '';
return logi.maskCombatLogLine ? logi.maskCombatLogLine(out) : out;
};
(logs || []).forEach((line) => { const masked = maskPhaseLine(line); if (!masked) return; const p = classifyPhase(String(line)); if (phases[p].length < 14) phases[p].push(masked);});
const rows = [];
// 増援艦隊は戦闘前スナップショットにいないため、沈没・航空機喪失の集計から除外する
const reinforcementIds = new Set(tac.reinforcementFleetIds || []);
const afterFleets = [...(tac.fleets || []), ...(tac.withdrawnFleets || [])].filter((f) => !reinforcementIds.has(f.id));
const afterShips = new Map(keyedShips(afterFleets).map(({ key, fleet, sh }) => [key, { fleet, sh }]));
// 除去済みの沈没艦を記録から補う（同名同艦級の連番は艦隊内出現順で近似）
(tac.sunkShipRecords || []).filter((r) => !reinforcementIds.has(r.fleetId)).forEach((r) => {
const baseKey = `${r.owner}|${r.ship.name}|${r.ship.classKey || ''}`;
let occ = 0; while (afterShips.has(`${baseKey}|${occ}`) && !afterShips.get(`${baseKey}|${occ}`).sh.sunk) occ++;
if (!afterShips.has(`${baseKey}|${occ}`)) afterShips.set(`${baseKey}|${occ}`, { fleet: { short: r.fleetShort, owner: r.owner }, sh: r.ship });
});
Object.entries(before?.ships || {}).forEach(([key, b]) => {
// 旧形式スナップショット（fleetId:艦名）でも艦名＋艦級で突き合わせる
const a = afterShips.get(key) || afterShips.get(shipKey(b.owner, b, 0));
const sunk = !a || Boolean(a.sh.sunk);
const dmgAfter = sunk ? 100 : shipDamagePct(a.sh);
if (b.sunk) return; // 戦闘前から沈没していた艦は報告対象外
// 被弾内訳は艦の damageLedger の戦闘前後差分（厳密記録）。
// 修理・丸めで損傷率が増えていなくても、台帳差分がある艦は報告に載せる。
const CATS = global.SolomonConstants.DAMAGE_CATEGORIES; // 正本: game/constants.js
const hits = {}, damageBy = {};
CATS.forEach((cat) => {
const beforeRec = b.ledger?.[cat] || {}, afterRec = a?.sh?.damageLedger?.[cat] || {};
hits[cat] = Math.max(0, (afterRec.hits || 0) - (beforeRec.hits || 0));
damageBy[cat] = Math.round(Math.max(0, (afterRec.dmg || 0) - (beforeRec.dmg || 0)) / Math.max(1, a?.sh?.parts?.length || 20)); // 区画hp合計→艦損傷%換算
});
const ledgerDiff = CATS.some((cat) => hits[cat] > 0 || damageBy[cat] > 0);
if (!sunk && dmgAfter <= b.dmg && !ledgerDiff) return;
// 台帳が無い旧セーブ等で沈没した場合は沈没理由のカテゴリで説明する（全0にしない）
if (sunk && CATS.every((cat) => hits[cat] === 0 && damageBy[cat] === 0)) {
const reason = a?.sh?.sunkReason || '';
const cat = /誘爆|大爆発/.test(reason) ? 'explosion' : /火災/.test(reason) ? 'fire' : /浸水|浮力|転覆|傾斜/.test(reason) ? 'flood' : 'other';
hits[cat] = 1; damageBy[cat] = Math.max(1, dmgAfter - b.dmg);
}
const parts = a?.sh?.parts || [];
const worst = parts.filter((p) => (p.hp ?? 100) < 70).sort((x, y) => (x.hp ?? 100) - (y.hp ?? 100)).slice(0, 2)
.map((p) => shipApi?.PART_TYPES?.[p.type]?.label || p.type);
const playerSide = tac.playerSide || 'JP';
// 自軍のみ正確。同盟行は概況（艦名・正確損傷を保存しない。監査2027-01-01）
const friendlyRow = b.owner === playerSide;
const allyRow = !friendlyRow && Boolean(logi.isAlliedFaction?.(b.owner, playerSide));
const approxHitBucket = (n) => n <= 0 ? 0 : n <= 3 ? 3 : n <= 6 ? 5 : n <= 12 ? 10 : 20; // 1〜2発の正確値も残さない
rows.push({
// 敵艦名・艦隊名は伏せ、沈没は推定として記録する（2026-12-28）
name: friendlyRow ? b.name : allyRow ? '同盟艦（概況）' : '不明艦（推定）',
fleetShort: friendlyRow ? b.fleetShort : allyRow ? '同盟艦隊（概況）' : '敵艦隊（推定）',
owner: b.owner, friendly: Boolean(friendlyRow), ally: allyRow,
// 敵損傷は%でなく区分で報告し、正確値は保存データにも残さない（監査2026-12-26）
// 潜在記録（report等）の保持方針: 敵側は区分・概数のみを保持し、正確値は
// 記録しない方針を維持する（保持期間・集計範囲の再設計は残課題。監査2026-12-26）
dmgBand: sunk ? (friendlyRow || allyRow ? '沈没' : '沈没推定') : dmgAfter >= 55 ? '大破級' : dmgAfter >= 30 ? '中破級' : dmgAfter > 0 ? '小破級' : '無傷',
dmgBefore: friendlyRow ? b.dmg : null, dmgAfter: friendlyRow ? dmgAfter : null,
hits: friendlyRow ? hits : Object.fromEntries(Object.entries(hits).map(([k, v]) => [k, approxHitBucket(v)])),
damageBy: friendlyRow ? damageBy : {}, sunkReason: friendlyRow && sunk ? (a?.sh?.sunkReason || null) : null,
flood: friendlyRow && parts.some((p) => (p.flood || 0) > 0), fire: friendlyRow && parts.some((p) => (p.fire || 0) > 0),
worstParts: friendlyRow ? worst : [],
verdict: sunk ? (friendlyRow ? '沈没' : allyRow ? '沈没（概況）' : '沈没推定') : dmgAfter >= 55 ? '大破' : dmgAfter >= 30 ? '中破' : '小破'
});
});
const bandRank = (r) => ({ '沈没': 4, '沈没推定': 4, '大破級': 3, '中破級': 2, '小破級': 1, '無傷': 0 }[r.dmgBand] || 0);
rows.sort((x, y) => bandRank(y) - bandRank(x) || String(x.name).localeCompare(String(y.name), 'ja'));
// 航空機喪失: 離脱艦隊の搭載機と飛行中の機体は喪失に数えず、増援分で相殺もしない
let airBefore = 0, airAfter = 0;
Object.values(before?.air || {}).forEach((v) => { airBefore += Number.isFinite(v) ? Math.max(0, v) : 0; });
const beforeFleetIds = new Set(before?.fleetIds || enc.fleetIds || []);
const beforeBaseIds = new Set(before?.baseIds || enc.baseIds || []);
// 増援機が参加基地・艦隊へ着陸しても参加部隊の損失を相殺しないよう、
// 部隊ごとに戦闘前保有を上限として数える（監査2026-12-27）。
afterFleets.filter((f) => beforeFleetIds.has(f.id)).forEach((f) => {
const after = (f.ships || []).filter((sh) => !sh.sunk).reduce((sum, sh) => sum + shipAirHeld(sh), 0);
airAfter += Math.min(after, before?.air?.[`fleet:${f.id}`] ?? after);
});
(tac.bases || []).filter((b) => beforeBaseIds.has(b.id)).forEach((b) => {
const after = baseAirHeld(b);
airAfter += Math.min(after, before?.air?.[`base:${b.id}`] ?? after);
});
(tac.airFlights || []).forEach((fl) => {
if (beforeFleetIds.has(fl.originId) || beforeBaseIds.has(fl.originId)) {
airAfter += airCount(fl.squadrons) + airCount(fl.damagedSquadrons);
}
});
airAfter = Math.min(airAfter, airBefore);
const sideA = enc.sideAOwners?.length ? enc.sideAOwners : null, sideB = enc.sideBOwners?.length ? enc.sideBOwners : null;
const inSide = (r, owners, alliance) => owners ? owners.includes(r.owner) : logi.getAllianceKey(r.owner) === alliance;
const sunkBy = (owners, alliance) => rows.filter((r) => ['沈没', '沈没推定', '沈没（概況）'].includes(r.verdict) && inSide(r, owners, alliance)).length;
const heavyBy = (owners, alliance) => rows.filter((r) => r.verdict === '大破' && inSide(r, owners, alliance)).length;
// 集計・航空機喪失も敵側は概数バケットだけを保存する（2026-12-28）
const playerSideR = tac.playerSide || 'JP';
const sideFriendly = (owners) => (owners || []).includes(playerSideR);
const bucketCount = (n) => n <= 0 ? 0 : n <= 3 ? 3 : n <= 6 ? 5 : 10; // 1隻の正確値も残さない
const tallyVal = (owners, n) => sideFriendly(owners) ? n : bucketCount(n);
return {
battleName: enc.battleName || `${enc.zoneName}沖海戦`, zoneName: enc.zoneName,
// 一覧表示用の識別子（第2段階。旧セーブ報告は欠落許容）
turn: Number.isFinite(enc.detectedTurn) ? enc.detectedTurn
: (global.SolomonConstants?.strategicTurnFromHourBase?.(tac.timeBaseHour, null) ?? null),
encounterId: typeof enc.id === 'string' ? enc.id : null,
verdict: outcome?.verdict || '戦闘終了', phases, shipRows: rows,
airLoss: bucketCount(Math.max(0, airBefore - airAfter)) === 0 ? 0
: Math.max(1, Math.round(Math.max(0, airBefore - airAfter) / 5) * 5),
summary: {
axisSunk: tallyVal(sideA, sunkBy(sideA, 'AXIS')),
alliesSunk: tallyVal(sideB, sunkBy(sideB, 'ALLIES')),
axisHeavy: tallyVal(sideA, heavyBy(sideA, 'AXIS')),
alliesHeavy: tallyVal(sideB, heavyBy(sideB, 'ALLIES')),
sideAOwners: sideA || [], sideBOwners: sideB || []
}
};
}

// 終了時に飛行中の機体を母艦・基地へ帰還させる。収容先がなければ戦略側 airFlights へ引き継ぐ
function recoverAirFlights(state, tac) {
const flights = tac.airFlights || [];
if (!flights.length) return;
const tacFleets = [...(tac.fleets || []), ...(tac.withdrawnFleets || [])];
// 容量・機種・滑走路損傷は戦略側の帰還判定（returnAirToSource）と同じ基準で見る。
// 溢れた分は squadrons に残り、呼び出し側が戦略側 airFlights へ引き継ぐ。
const airApi = global.SolomonAircraft;
const addToBase = (base, squadrons) => {
if (!base || (base.airbaseLv || 0) <= 0) return false;
if (airApi?.returnAirToSource) return airApi.returnAirToSource('base', base, squadrons);
if (!base.airUnits) base.airUnits = {};
let room = Math.max(0, (base.airbaseLv || 0) * (base.airType === 'airfield' ? 24 : 12)
  - baseAirHeld(base)); // 修理中機も保有に数える
let all = true;
Object.entries(squadrons || {}).forEach(([k, cnt]) => {
  if (cnt <= 0) return;
  const take = Math.min(cnt, room);
  if (take > 0) { base.airUnits[k] = (base.airUnits[k] || 0) + take; room -= take; }
  squadrons[k] = cnt - take; if (squadrons[k] > 0) all = false;
});
return all;
};
const addToFleet = (fleet, squadrons) => {
if (!fleet) return false;
if (airApi?.returnAirToSource) return airApi.returnAirToSource('fleet', fleet, squadrons);
return false;
};
flights.forEach((fl) => {
if (airCount(fl.squadrons) + airCount(fl.damagedSquadrons) <= 0) return;
const originFleet = fl.originType === 'fleet' ? tacFleets.find((f) => f.id === fl.originId) : null;
const originBase = fl.originType === 'base' ? (tac.bases || []).find((b) => b.id === fl.originId) : null;
// 着陸分・廃棄分を帰還統計へ反映する（廃棄は永久損失。同盟基地着陸でも
// 廃棄調整は飛行隊所有者へ帰属させる。監査2026-12-28）
const beforeCount = airCount(fl.squadrons) + airCount(fl.damagedSquadrons);
const scrapOut = { scrapped: 0 };
const finishRecovery = () => {
fl.returnedCount = (fl.returnedCount || 0)
  + Math.max(0, beforeCount - airCount(fl.squadrons) - airCount(fl.damagedSquadrons) - scrapOut.scrapped);
};
const landDamaged = (type, unit) => !fl.damagedSquadrons || airCount(fl.damagedSquadrons) <= 0
  || Boolean(airApi?.returnDamagedAirToSource?.(type, unit, fl.damagedSquadrons, scrapOut, fl.owner));
// 損傷機を先に収容し、稼働機が溢れても損傷機の着陸機会を失わない。
// 短絡評価で片方だけ試す形にしない（監査2026-12-27）。
const tryLand = (type, unit) => {
const damagedOk = landDamaged(type, unit);
const healthyOk = type === 'fleet' ? addToFleet(unit, fl.squadrons) : addToBase(unit, fl.squadrons);
return damagedOk && healthyOk;
};
if (originFleet && tryLand('fleet', originFleet)) { finishRecovery(); return; }
if (originBase && originBase.owner === fl.owner && tryLand('base', originBase)) { finishRecovery(); return; }
// 母艦喪失・基地陥落時は最寄りの味方航空基地へ退避帰還
const logi = getLogi();
const rescue = (tac.bases || [])
.filter((b) => (b.owner === fl.owner || b.accessOwner === fl.owner || logi.isAlliedFaction?.(b.owner, fl.owner)) && (logi.airFacilityLvOf ? logi.airFacilityLvOf(b) > 0 : (b.airbaseLv || 0) > 0))
.sort((a, b) => logi.calcNauticalMiles(fl.lat, fl.lon, a.lat, a.lon) - logi.calcNauticalMiles(fl.lat, fl.lon, b.lat, b.lon))[0];
if (rescue && tryLand('base', rescue)) { finishRecovery(); return; }
finishRecovery(); // 部分着陸分も帰還として数える（引き継ぎ分は残機のみ）
// 収容先が戦域内にない場合は戦略側の飛行中リストへ引き継ぐ（消滅させない）
if (!Array.isArray(state.airFlights)) state.airFlights = [];
const carried = clone(fl);
getLogi().normalizeAirFlightCounts?.(carried);
carried.status = 'returning';
state.airFlights.push(carried);
});
tac.airFlights = [];
}

// 戦術結果を戦略側へ書き戻す
function applyOutcome(state, tac) {
const logi = getLogi();
if (!state || !tac) return { survivingCount: 0, lostCount: 0 };
const enc = tac.encounter || {};
const timeBaseHour = typeof tac.timeBaseHour === 'number' ? tac.timeBaseHour : global.SolomonConstants.strategicHourTurn(state.currentTurn || 1);
const tacEndTurn = tac.currentTurn || TACTICAL_MAX_TURN;
recoverAirFlights(state, tac);
const withdrawnIds = new Set((tac.withdrawnFleets || []).map((f) => f.id));
const tacMap = new Map([...(tac.fleets || []), ...(tac.withdrawnFleets || [])].map((f) => [f.id, f]));
const participated = new Set([...(enc.fleetIds || []), ...tacMap.keys()]);
const stateBaseById = new Map((state.bases || []).map((b) => [b.id, b]));
const nearestZoneId = (lat, lon) => (global.SolomonStrategicWorld?.STRATEGIC_SEA_ZONES || [])
.map((z) => ({ z, d: logi.calcNauticalMiles(lat, lon, z.lat, z.lon) })).sort((a, b) => a.d - b.d)[0]?.z.id || null;
// 戦術艦隊の状態を戦略艦隊へ写す（時刻は戦略スケールへ逆換算）
const writeFleet = (sf, tf, alive) => {
(alive || []).forEach((sh) => {
getLogi().normalizeShipAirRepairQueue?.(sh); // 戦術側改竄・破損でも異常キューを持ち込まない
if (sh.airSpareParts) getLogi().ensureShipAirSpareParts?.(sh);
if (sh.airDeckFireStageApplied !== undefined) {
const stage = Math.floor(Number(sh.airDeckFireStageApplied));
if (Number.isFinite(stage) && stage > 0) sh.airDeckFireStageApplied = Math.min(2, stage);
else delete sh.airDeckFireStageApplied;
}
});
const c = clone(tf);
convertUnitTimesToStrategic(c, state, timeBaseHour, tacEndTurn);
Object.assign(sf, {
name: c.name, short: c.short, type: c.type, ships: alive,
lat: c.lat, lon: normalizeLon(c.lon), fuel: c.fuel, maxFuel: c.maxFuel,
ammoPct: c.ammoPct, waterPct: c.waterPct, batteryPct: c.batteryPct,
cargoLoad: c.cargoLoad, troopLoad: c.troopLoad, equipmentCargo: c.equipmentCargo,
ordnanceState: c.ordnanceState, radioSilence: c.radioSilence, formation: c.formation,
stance: c.stance, mission: c.mission, strategicMission: c.strategicMission,
speedMode: c.speedMode, zigzag: c.zigzag, aswSweepMode: c.aswSweepMode,
subDepth: c.subDepth, suppressedTurns: c.suppressedTurns, subStrikeCooldown: c.subStrikeCooldown,
intel: c.intel, knownBy: c.knownBy, amphibPrep: c.amphibPrep,
aiLastReconTurn: c.aiLastReconTurn, aiLastBaseStrikeTurn: c.aiLastBaseStrikeTurn, aiLastStrikeTurn: c.aiLastStrikeTurn, aiLastCarrierBaseStrikeTurn: c.aiLastCarrierBaseStrikeTurn,
portOpDoneTurn: c.portOpDoneTurn, tacticalCommand: c.tacticalCommand,
baseFuelPerHour: c.baseFuelPerHour, ecoFuelMultiplier: c.ecoFuelMultiplier,
dockedBaseId: null, waypoints: [], collisionIsland: null, withdrawDest: null
});
if (c.airStandingOrder) sf.airStandingOrder = c.airStandingOrder; else delete sf.airStandingOrder;
// 輸送任務状態も書き戻す（古い値が戦略側に残る不整合の防止。監査2026-12-29）
if (c.aiTpMission && typeof c.aiTpMission === 'object') sf.aiTpMission = c.aiTpMission; else delete sf.aiTpMission;
// 高速艦輸送への切替優先権も書き戻す（監査2026-12-31 H2: 書き戻しに
// 無く、戦術側で決めても戦略側へ届かないデッドコードだった）。
// 宛先付きオブジェクトだけを有効とし、改竄値は持ち込まない（L2）。
if (c.aiPreferRatTransport && typeof c.aiPreferRatTransport === 'object'
&& !Array.isArray(c.aiPreferRatTransport)
&& typeof c.aiPreferRatTransport.destId === 'string'
&& (state.bases || []).some((b) => b.id === c.aiPreferRatTransport.destId)) {
sf.aiPreferRatTransport = { destId: c.aiPreferRatTransport.destId };
} else delete sf.aiPreferRatTransport;
// 水上任務は戦術側だけの状態（encounterでは付与しない）。戦術ターンの
// 砲撃時刻を戦略側へ持ち込まない（AI戦力発揮第2段階2026-12-29）
delete sf.aiSurfaceMission;
delete sf.aiLastBombard;
// 損傷艦分離の帰投指令は戦略側へも書き戻す（第4段階2026-12-29）。
// 入港した艦隊では解く（修理後に通常判断へ戻す）。
if (c.aiRetreatOrder === true) {
sf.aiRetreatOrder = true;
if (typeof c.aiRetreatPrevStance === 'string') sf.aiRetreatPrevStance = c.aiRetreatPrevStance;
} else { delete sf.aiRetreatOrder; delete sf.aiRetreatPrevStance; }
// 再分離6時間制限の時刻も書き戻す（海戦を跨いで制限が消えない。
// 時刻換算済みの絶対時刻。監査2026-12-29）
if (Number.isFinite(c.aiLastDetachTurn)) sf.aiLastDetachTurn = c.aiLastDetachTurn;
else delete sf.aiLastDetachTurn;
delete sf.withdrawnTurn; delete sf.withdrawnZoneId; delete sf.withdrawnDestName;
delete sf.withdrawnTargetBaseId; delete sf.withdrawReason;
// 離脱艦隊は離脱海域に残さず、目標基地へ入港させる
const targetBase = withdrawnIds.has(tf.id) && tf.withdrawnTargetBaseId ? stateBaseById.get(tf.withdrawnTargetBaseId) : null;
if (targetBase && (targetBase.owner === sf.owner || logi.isAlliedFaction?.(targetBase.owner, sf.owner)) && (targetBase.portLv || 0) > 0 && targetBase.isPort !== false && logi.canFleetDock(sf, targetBase).ok) {
sf.lat = targetBase.lat; sf.lon = targetBase.lon;
sf.dockedBaseId = targetBase.id;
delete sf.aiRetreatOrder; // 入港で帰投指令は完了
if (sf.aiRetreatPrevStance) { sf.stance = sf.aiRetreatPrevStance; delete sf.aiRetreatPrevStance; }
sf.strategicZoneId = targetBase.zoneId || c.strategicZoneId || sf.strategicZoneId;
} else {
sf.strategicZoneId = nearestZoneId(sf.lat, sf.lon) || c.strategicZoneId || sf.strategicZoneId;
}
logi.ensureFleetIntel?.(sf);
return sf;
};
let surviving = 0, lost = 0;
const updated = [];
(state.fleets || []).forEach((sf) => {
if (!participated.has(sf.id)) { updated.push(sf); return; }
const tf = tacMap.get(sf.id);
const prevAlive = (sf.ships || []).filter((sh) => !sh.sunk).length;
if (!tf) { lost += prevAlive; return; }
const alive = (tf.ships || []).filter((sh) => !sh.sunk);
lost += Math.max(0, prevAlive - alive.length); surviving += alive.length;
if (!alive.length) {
// 全滅した侵攻艦隊は最大の失敗として学習・再準備期間へ反映する
// （艦隊ごと消えるため通常の finishInvasion に到達しない。監査2026-12-27）
if (sf.aiInvasionTargetId && sf.owner !== (state.playerSide || 'JP')) {
if (!state.aiInvasionCooldown) state.aiInvasionCooldown = {};
state.aiInvasionCooldown[sf.owner] = (state.currentTurn || 1) + 40;
global.SolomonStrategicAI?.recordAiLearning?.(state, sf.owner, 'failure', 1);
}
return;
}
updated.push(writeFleet(sf, tf, alive));
});
tacMap.forEach((tf, id) => {
if (updated.some((sf) => sf.id === id)) return;
const alive = (tf.ships || []).filter((sh) => !sh.sunk);
if (!alive.length) return;
// 分離・増援で生まれた艦隊は戦術側の複製をそのまま戦略側へ加える
const c = writeFleet(clone(tf), tf, alive);
updated.push(c); surviving += alive.length;
});
state.fleets = updated;
if (Array.isArray(tac.bases) && tac.bases.length) {
const baseMap = new Map(tac.bases.map((b) => [b.id, b]));
(state.bases || []).forEach((sb) => {
const tb = baseMap.get(sb.id); if (!tb) return;
const c = clone(tb);
convertUnitTimesToStrategic(c, state, timeBaseHour, tacEndTurn);
const ownerChanged = sb.owner !== c.owner;
sb.owner = c.owner; sb.knownBy = c.knownBy || sb.knownBy;
if ('accessOwner' in c) sb.accessOwner = c.accessOwner; else if (ownerChanged) sb.accessOwner = null;
sb.runwayDamage = Number.isFinite(Number(c.runwayDamage)) ? Math.max(0, Math.min(100, Number(c.runwayDamage))) : 0;
if (c.airUnits) sb.airUnits = { ...c.airUnits };
if (ownerChanged) delete sb.airRepairQueue;
else if (Array.isArray(c.airRepairQueue)) { sb.airRepairQueue = clone(c.airRepairQueue); logi.normalizeAirRepairQueue?.(sb); } // 戦術側ハンドオフ改竄・破損でも異常キューを戦略側へ持ち込まない
else delete sb.airRepairQueue;
if (c.airStandingOrder) sb.airStandingOrder = c.airStandingOrder; else delete sb.airStandingOrder;
sb.groundUnits = c.groundUnits || [];
sb.groundBattle = c.groundBattle || null;
if (c.facilities) sb.facilities = c.facilities;
if (c.ordnanceState) sb.ordnanceState = c.ordnanceState;
sb.prepSuppressTurns = Number.isFinite(Number(c.prepSuppressTurns)) ? Math.max(0, Math.min(72, Number(c.prepSuppressTurns))) : 0;
sb.prepSuppressPower = Number.isFinite(Number(c.prepSuppressPower)) ? Math.max(0, Math.min(200, Number(c.prepSuppressPower))) : 0;
if (Number.isFinite(c.lastBaseRepairHour)) sb.lastBaseRepairHour = c.lastBaseRepairHour;
if (c.intel) sb.intel = c.intel;
['fortLevel', 'fortIntegrity', 'minefields', 'security', 'occupationResistance',
'airbaseLv', 'portLv', 'airType', 'lastOperationReport', 'industryDamage',
'amphibPrepState', 'landingThroughputUsedTurn', 'landingThroughputUsedMen', 'landingThroughputUsedSupply',
'aiLastReconTurn', 'aiLastBaseStrikeTurn', 'aiLastStrikeTurn',
'aiLastLongBaseStrikeTurn'].forEach((k) => { if (c[k] !== undefined) sb[k] = c[k]; });
delete sb.landingThroughputWindowEndTurn;
// 弾薬・航燃等の消費と集積所炎上を反映（燃料合計は再計算）
global.SolomonConstants.RESOURCE_KEYS.forEach((k) => { // 物資15種（正本: game/constants.js）
if (typeof c[k] === 'number') sb[k] = Math.max(0, c[k]);
});
if (typeof sb.heavyOil === 'number' || typeof sb.diesel === 'number' || typeof sb.avgas === 'number') {
sb.fuel = Math.max(0, Math.round((sb.heavyOil || 0) + (sb.diesel || 0) + (sb.avgas || 0)));
} else if (typeof c.fuel === 'number') sb.fuel = Math.max(0, c.fuel);
if (ownerChanged) { sb.operationResolvedTurn = 0; sb.operationExecutedTurn = 0; }
});
}
if (tac.factions) state.factions = clone(tac.factions);
if (tac.intelCatalog) state.intelCatalog = clone(tac.intelCatalog);
// 沈没台帳の統合（監査2026-12-27）: 戦術側の沈没記録と、記録前に残った
// 沈没艦を戦略側台帳へ軽量記録で移す。AI学習の損害検出・生涯上限・
// 艦名プールはこの台帳が正本。同一海戦の二重適用は encounterId で防ぐ。
if (!Array.isArray(state.sunkShipRecords)) state.sunkShipRecords = [];
{
const keyOf = (r) => `${r.owner}|${r.fleetId || ''}|${r.ship?.name || ''}|${r.ship?.classKey || ''}`;
const tacRecords = [...(tac.sunkShipRecords || [])];
[...(tac.fleets || []), ...(tac.withdrawnFleets || [])].forEach((f) => {
(f.ships || []).filter((sh) => sh.sunk).forEach((sh) => {
const rec = { owner: f.owner, fleetId: f.id, fleetShort: f.short, ship: { name: sh.name, classKey: sh.classKey, sunkReason: sh.sunkReason || null } };
const have = tacRecords.filter((r) => keyOf(r) === keyOf(rec)).length;
const sunkCount = (f.ships || []).filter((x) => x.sunk && x.name === sh.name && x.classKey === sh.classKey).length;
if (have < sunkCount) tacRecords.push(rec);
});
});
const already = new Map();
state.sunkShipRecords.filter((r) => enc.id && r.encounterId === enc.id)
.forEach((r) => already.set(keyOf(r), (already.get(keyOf(r)) || 0) + 1));
const seenTac = new Map();
tacRecords.forEach((r) => {
if (!r?.owner || !r.ship?.classKey) return;
const k = keyOf(r);
const nth = (seenTac.get(k) || 0) + 1;
seenTac.set(k, nth);
if (nth <= (already.get(k) || 0)) return;
state.sunkShipRecords.push({ owner: r.owner, fleetId: r.fleetId || null, fleetShort: r.fleetShort || null,
encounterId: enc.id || null, sunkTurn: state.currentTurn || 1,
ship: { name: r.ship.name, classKey: r.ship.classKey, sunkReason: r.ship.sunkReason || null } });
});
}
state.pendingEncounters = (state.pendingEncounters || []).filter((e) => e.id !== enc.id);
return { survivingCount: surviving, lostCount: lost, zoneId: enc.zoneId || tac.sourceZoneId };
}

// 委任解決: 72時間を両軍AI＋常設命令で解決する。
// 時間粒度は指揮経路に揃える（2026-12-23判断待ち推し案）: T1は開始時点
// （06:00）の状態で、進行はT2〜T72の71回。従来のh=1開始は72回処理となり
// 日次補給が3回（指揮は2回）・移動も1時間多く、委任が指揮より得をしていた。
// currentTurnの意味（セーブ互換）は変えず、委任側だけ開始点を寄せる。
// 毎時の処理は指揮経路（index.html）と戦略側の航空ループに揃える:
// AI判断→移動→潜水艦周期・基地修理・日次補給・兵装転換→常設命令→航空隊→
// 水上戦→地上戦→艦損傷経過→増援→秘密拠点探知→索敵判定
function resolveDelegated(state, enc) {
const logi = getLogi();
const tac = extractEncounter(state, enc);
global.SolomonWeather?.setDate?.(tac.eraMonth || 8, tac.eraDay || 24, tac.eraYear || 1942, tac.weatherSeed); // 委任解決でも天候の日付・seedを同期
const sideLbl = (owners, fb) => owners?.length ? owners.map((o) => logi.ownerLabel?.(o) || o).join('・') : fb;
const logs = [`${enc.battleName}（${sideLbl(enc.sideAOwners, '枢軸')}${enc.axisFleets.length}部隊×${sideLbl(enc.sideBOwners, '連合')}${enc.alliesFleets.length}部隊）— 司令官に委任`];
for (let h = 2; h <= TACTICAL_MAX_TURN; h++) {
tac.currentTurn = h;
const info = logi.getTurnInfo(h, TACTICAL_MAX_TURN, tac);
global.SolomonWeather?.setDatePlusDays?.(tac.eraYear || 1942, tac.eraMonth || 8, tac.eraDay || 24, info.dayOffset, tac.weatherSeed);
// 自軍側もAIに委任する（playerSideを一時的に反転して敵AI経路を流用）。
// 判断の先手は時間ごとに交替する（2027-01-01）: 従来は敵AIが毎時
// 先に発進判断を行い、委任側は同時間内で常に後手だった。どちらか
// 一方が常に先手になる理由はないため、奇数ターンは委任側を先にする。
const savedSide = tac.playerSide;
const ownSideOwners = (enc.sideAOwners || []).includes(savedSide) ? enc.sideAOwners : (enc.sideBOwners || []).includes(savedSide) ? enc.sideBOwners : null;
const enemyOwners = ownSideOwners === enc.sideAOwners ? enc.sideBOwners : ownSideOwners === enc.sideBOwners ? enc.sideAOwners : null;
const enemyRep = (enemyOwners?.length ? enemyOwners.find((o) => (tac.fleets || []).some((f) => f.owner === o)) : null)
  || (tac.fleets || []).find((f) => f.owner !== savedSide && logi.areFactionsAtWar?.(f.owner, savedSide, tac.eraYear, tac.eraMonth))?.owner;
const runEnemyAi = () => {
const aiRes = logi.runEnemyAI?.(tac, info);
if (aiRes?.logs?.length) logs.push(...aiRes.logs);
};
const runOwnAi = () => {
if (!enemyRep) return;
tac.playerSide = enemyRep;
try {
const ownRes = logi.runEnemyAI?.(tac, info, { delegatedOwners: ownSideOwners || [savedSide], delegatedPlayerSide: savedSide }); // 委任側は個性のミス幅を半分、同盟国は0.6倍に抑える
if (ownRes?.logs?.length) logs.push(...ownRes.logs);
} finally {
tac.playerSide = savedSide;
}
};
if (h % 2 === 1) { runOwnAi(); runEnemyAi(); } else { runEnemyAi(); runOwnAi(); }
// 艦隊移動（委任時はAIが付けた針路を進める）
(tac.fleets || []).forEach((f) => {
if (!f.waypoints?.length) return;
const spec = logi.getFleetMovementSpec?.(f, tac.factions?.[f.owner]) || { speedKt: 16, fuelPerHour: 10 };
// 天候第2段階: 荒天では航行が遅くなり燃料消費が増える（潜航中は影響なし）
if (!(spec.speedKt > 0)) return;
const wxNav = (f.type === 'SS' && f.subDepth !== 'surface') ? null : global.SolomonWeather?.getWeatherAt?.(f.lat, f.lon);
const effSpeed = spec.speedKt * Math.max(0.1, wxNav?.navMul ?? 1);
const effFuelPerHour = Math.max(0.01, spec.fuelPerHour * Math.max(0.5, wxNav?.fuelMul ?? 1));
// 燃料会計統一: 戦術画面と同じく使用可能燃料（艦隊＋積載×移送倍率）で
// 距離を制限し、消費は積載→艦隊燃料の順で実航行時間分だけ徴収する
const usableFuel = logi.fleetUsableFuel
  ? logi.fleetUsableFuel(f, { transferMul: wxNav?.transferMul ?? 1 }).total
  : Math.max(0, f.fuel || 0);
if (usableFuel <= 0) return;
let rem = effSpeed * Math.min(1, usableFuel / effFuelPerHour), steamed = 0;
while (rem > 0.01 && f.waypoints.length) {
const wp = f.waypoints[0], dist = logi.calcNauticalMiles(f.lat, f.lon, wp[0], wp[1]);
if (dist <= rem) { f.lat = wp[0]; f.lon = wp[1]; f.waypoints.shift(); rem -= dist; steamed += dist; }
else { const r = rem / dist; f.lat += (wp[0] - f.lat) * r; f.lon = global.SolomonConstants.interpLon(f.lon, wp[1], r); steamed += rem; rem = 0; }
}
if (steamed > 0) {
  const spend = (steamed / Math.max(1, effSpeed)) * effFuelPerHour;
  if (logi.consumeFleetUsableFuel) logi.consumeFleetUsableFuel(f, spend, { transferMul: wxNav?.transferMul ?? 1 });
  else f.fuel = Math.max(0, (f.fuel || 0) - spend);
}
});
logs.push(...(logi.processHourlyWeatherHazard?.(tac, tac.playerSide) || []));
logs.push(...(logi.processSubmarineHourlyCycle?.(tac.fleets, tac.playerSide) || []));
logs.push(...(logi.processHourlyBaseRepairs?.(tac.bases, tac.playerSide, tac.factions, { hourStamp: h, damageFloors: tac.baseRepairFloors }) || []));
if (info.hour === 6) logs.push(...(logi.processDailyBaseLogistics?.(tac.bases, tac.playerSide, tac.fleets) || []));
logs.push(...(global.SolomonAircraft?.advanceOrdnanceConversionTurn?.(tac.fleets, tac.bases, tac.playerSide) || []));
const soCtx = { hour: info.hour, phase: info.phase, hourTurn: h, playerSide: tac.playerSide, year: tac.eraYear, month: tac.eraMonth, firstHour: h === 2, delegatedOwners: ownSideOwners || [savedSide] };
if (global.SolomonAirStandingOrders) logs.push(...global.SolomonAirStandingOrders.processStandingOrdersHour(tac, soCtx));
if (global.SolomonAircraft?.processAirFlightsTurn && tac.airFlights.length) {
const beforeFlights = [...tac.airFlights];
const airRes = global.SolomonAircraft.processAirFlightsTurn(tac.airFlights, tac.fleets, tac.bases, info.phase, tac.playerSide, tac.factions, tac.intelCatalog, h, tac.eraYear, global.SolomonConstants.strategicTurnFromHourBase(tac.timeBaseHour, h));
tac.airFlights = airRes.flights;
if (airRes.logs?.length) logs.push(...airRes.logs);
if (airRes.combatMarkers?.length) tac.combatMarkers.push(...airRes.combatMarkers);
if (global.SolomonAirStandingOrders) logs.push(...global.SolomonAirStandingOrders.reconcileStandingFlights(tac, beforeFlights, soCtx));
}
const surf = logi.evaluateSurfaceEngagements?.(tac.fleets, info.phase, h, tac.playerSide, tac.factions, tac.intelCatalog, tac.eraYear, tac.eraMonth);
if (surf?.logs?.length) logs.push(...surf.logs);
const groundRes = logi.processHourlyGroundOperations?.(tac, info);
if (groundRes?.logs?.length) logs.push(...groundRes.logs);
if (global.SolomonShips?.processShipTurnDamage) {
tac.fleets.forEach((f) => {
(f.ships || []).forEach((sh) => { if (!sh.sunk) { const dmgLogs = global.SolomonShips.processShipTurnDamage(sh); if (f.owner === tac.playerSide || logi.isAlliedFaction?.(f.owner, tac.playerSide)) logs.push(...dmgLogs); } });
recordSunkShips(tac, f);
f.ships = (f.ships || []).filter((sh) => !sh.sunk);
});
tac.fleets = tac.fleets.filter((f) => f.ships.length > 0);
}
logs.push(...spawnDueReinforcements(tac));
logs.push(...(logi.evaluateHiddenBaseDiscovery?.(tac.fleets, tac.airFlights, tac.bases, tac.playerSide, info.phase, { eraYear: tac.eraYear, turn: h, sigintBonus: tac.factions?.[tac.playerSide]?.techBonuses?.sigintBonus || 0 }) || []));
const reconEvents = logi.evaluateReconVisibility?.(tac.fleets, tac.bases, info.phase, h, tac.airFlights, tac.intelCatalog, tac.factions, { eraYear: tac.eraYear }) || [];
reconEvents.forEach((ev) => {
if (ev.observer !== tac.playerSide) return;
if (ev.text) logs.push(ev.text);
});
const sideOwnersOf = (owners, alliance) => owners?.length ? owners : [...new Set([...tac.fleets, ...(tac.withdrawnFleets || [])].filter((f) => logi.getAllianceKey(f.owner) === alliance).map((f) => f.owner))];
const ownersA = sideOwnersOf(enc.sideAOwners, 'AXIS'), ownersB = sideOwnersOf(enc.sideBOwners, 'ALLIES');
const axisAlive = [...tac.fleets, ...(tac.withdrawnFleets || [])].some((f) => ownersA.includes(f.owner));
const alliesAlive = [...tac.fleets, ...(tac.withdrawnFleets || [])].some((f) => ownersB.includes(f.owner));
const axisPresent = tac.fleets.some((f) => ownersA.includes(f.owner));
const alliesPresent = tac.fleets.some((f) => ownersB.includes(f.owner));
if (!axisAlive || !alliesAlive || !axisPresent || !alliesPresent) { logs.push('一方の艦隊が戦域から消滅または離脱しました。'); break; }
}
// 委任解決の結果は最終判定。戦略海戦のため揚陸失敗減点は付かない（監査2027-01-01で明示）。
const outcome = logi.evaluateScenarioOutcome ? logi.evaluateScenarioOutcome(tac, { isFinal: true }) : null;
const report = buildBattleReport(enc, tac.beforeSnapshot, tac, logs, outcome);
const sync = applyOutcome(state, tac);
if (!Array.isArray(state.battleReports)) state.battleReports = [];
state.battleReports.push(report);
if (state.battleReports.length > 12) state.battleReports = state.battleReports.slice(-12);
return { ok: true, outcome, report, logs, sync };
}

const exportsObj = {
detectEncounters, extractEncounter, spawnDueReinforcements,
buildBattleReport, applyOutcome, resolveDelegated, recordSunkShips
};
global.SolomonTacticalTransition = exportsObj;
if (global.SolomonLogistics) Object.assign(global.SolomonLogistics, exportsObj);
})(window);
