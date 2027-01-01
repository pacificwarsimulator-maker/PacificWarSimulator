(function (global) {
// 航空常設命令: 既存の手動発進エンジン（SolomonAircraft）の上に載る反復命令の層。
// 設計: docs/air-standing-orders-design.md
const rngRandom = global.SolomonRng.randomOrFallback;
const MISSIONS = {
recon: { label: '索敵', desc: '毎朝06時に扇形索敵を自動発進'},
fleetStrike: { label: '敵艦隊攻撃', desc: '敵艦隊発見で自動発進（待機命令）'},
baseStrike: { label: '敵基地空爆', desc: '指定敵基地へ毎日1回攻撃'},
asw: { label: '対潜哨戒', desc: '毎朝06時に扇形哨戒・味方艦隊へ対潜支援'},
airDefense: { label: '防空戦闘', desc: '敵空襲探知で待機戦闘機が緊急発進迎撃（近くの味方輸送船団の上空も守る）'}
};

const air = () => global.SolomonAircraft;
const logi = () => global.SolomonLogistics;
const sumSq = (sq) => Object.values(sq || {}).reduce((a, b) => a + (b || 0), 0);

function normalizeOrder(order) {
if (!order ||!MISSIONS[order.mission]) return null;
order.bearingDeg = ((Number.isFinite(Number(order.bearingDeg)) && order.bearingDeg != null ? Number(order.bearingDeg) : 90) % 360 + 360) % 360;
order.rangeNm = Math.max(60, Math.min(1200, Number(order.rangeNm) || 300));
order.spreadDeg = Math.max(0, Math.min(180, Number.isFinite(Number(order.spreadDeg)) && order.spreadDeg != null ? Number(order.spreadDeg) : 60));
order.lineCount = Math.max(1, Math.min(8, Math.floor(Number(order.lineCount) || 3)));
order.twoStage = Boolean(order.twoStage);
order.baseTargetMode = order.baseTargetMode === 'troops'? 'troops': 'airfield';
order.ordnance = order.ordnance === 'bomb'? 'bomb': 'torpedo';
order.bombType = order.bombType === 'ap'? 'ap': 'gp';
order.maxLossPct = Math.max(0, Math.min(90, Number(order.maxLossPct) || 0));
const st = (order.stats && typeof order.stats === 'object' && !Array.isArray(order.stats)) ? order.stats : {};
order.stats = { sorties: Math.max(0, Math.min(100000, Math.floor(Number(st.sorties) || 0))),
launched: Math.max(0, Math.min(1000000, Math.floor(Number(st.launched) || 0))),
lost: Math.max(0, Math.min(1000000, Math.floor(Number(st.lost) || 0)))};
order.auto = order.auto === true;
return order;
}

function setStandingOrder(unit, order) {
if (!unit) return null;
if (!order) { delete unit.airStandingOrder; return null;}
unit.airStandingOrder = normalizeOrder({...order, stats: { sorties: 0, launched: 0, lost: 0}});
return unit.airStandingOrder;
}

function describeOrder(unit, state) {
const o = normalizeOrder(unit?.airStandingOrder);
if (!o) return '';
const parts = [MISSIONS[o.mission].label];
if (o.mission === 'recon' || o.mission === 'asw') parts.push(`方位${String(Math.round(o.bearingDeg)).padStart(3, '0')}°・${o.rangeNm}nm・開き角${o.spreadDeg}°・${o.lineCount}線${o.twoStage && o.mission === 'recon' ? '・二段索敵' : ''}`);
if (o.mission === 'baseStrike') {
const t = (state?.bases || []).find((b) => b.id === o.targetBaseId);
parts.push(`目標${t? t.short: '?'}・${o.baseTargetMode === 'troops'? '港湾/陣地': '飛行場/駐機'}`);
}
if (o.mission === 'fleetStrike') parts.push(o.ordnance === 'torpedo'? '雷装待機': '爆装待機');
if (o.maxLossPct > 0) parts.push(`損耗${o.maxLossPct}%で中止`);
if (o.stats.launched > 0) parts.push(`出撃${o.stats.sorties}回・喪失${o.stats.lost}/${o.stats.launched}機`);
return parts.join(' / ');
}

function collectSources(state) {
const out = [];
(state.bases || []).forEach((b) => { if (b.airStandingOrder && b.owner!== 'NEUTRAL' && (b.airbaseLv || 0) > 0) out.push({ type: 'base', unit: b});});
(state.fleets || []).forEach((f) => { if (f.airStandingOrder && (f.ships || []).some((s) =>!s.sunk)) out.push({ type: 'fleet', unit: f});});
return out;
}

const atWar = (a, b, ctx) => Boolean(a && b && a!== b && logi()?.areFactionsAtWar?.(a, b, ctx.year, ctx.month));
const ownerAtWar = (state, owner, ctx) => (logi()?.ALL_FACTIONS || []).some((fc) => atWar(owner, fc, ctx));

function tagFlights(flights, source, order) {
flights.forEach((fl) => {
fl.standingOrder = true;
fl.standingMission = order.mission;
fl.launchedCount = sumSq(fl.squadrons);
});
order.stats.sorties += 1;
order.stats.launched += flights.reduce((a, fl) => a + fl.launchedCount, 0);
}

function hasActiveStandingFlight(state, source, mission) {
return (state.airFlights || []).some((fl) => fl.standingOrder && fl.originId === source.unit.id && (!mission || fl.standingMission === mission) && sumSq(fl.squadrons) + sumSq(fl.damagedSquadrons) > 0);
}

// 敵・同盟AIへ防空・対潜の常設命令を自動付与（プレイヤー一方有利の防止）。
// 索敵・攻撃は既存 airOnly 判断が担うため二重発進させない。
// 制圧・掩護・直掩と突入夜の連動（2026-12-31）: 空母艦隊へも防空戦闘を
// 自動付与し、委任・両軍AIでは委任対象（ctx.delegatedOwners）にも付ける
// （従来は自軍側だけ付かない非対称があった）。プレイヤーの既存命令は
// 上書きせず、手動経路では自動命令を消す。
function ensureAiStandingOrders(state, ctx) {
const playerSide = state.playerSide || 'JP';
const delegated = new Set(Array.isArray(ctx?.delegatedOwners) ? ctx.delegatedOwners : []);
const autoEligible = (owner) => owner !== playerSide || delegated.has(owner);
(state.bases || []).forEach((b) => {
if (!autoEligible(b.owner)) { if (b.airStandingOrder?.auto) delete b.airStandingOrder; return;}
if (b.owner === 'NEUTRAL' || (b.airbaseLv || 0) <= 0) return;
const relevant = ownerAtWar(state, b.owner, ctx) || logi()?.isAlliedFaction?.(b.owner, playerSide);
if (!relevant) return;
// 自動命令同士の格上げを許す（監査2026-12-31 M7）: 対潜哨戒の自動付与後に
// 戦闘機が増えたら防空戦闘へ格上げする。プレイヤーの手動命令は触らない。
if (b.airStandingOrder && !(b.airStandingOrder.auto === true
&& b.airStandingOrder.mission === 'asw')) return;
const ready = air()?.getReadyAirMap('base', b, false) || {};
const fighters = Object.entries(ready).filter(([k, v]) => v > 0 && air().AIRCRAFT_TYPES[k]?.category === 'fighter').reduce((a, [, v]) => a + v, 0);
const recon = Object.entries(ready).filter(([k, v]) => v > 0 && air().isDedicatedRecon(k)).reduce((a, [, v]) => a + v, 0);
if (fighters >= 8) setStandingOrder(b, { mission: 'airDefense', auto: true});
else if (!b.airStandingOrder && recon >= 3 && (b.portLv || 0) > 0) setStandingOrder(b, { mission: 'asw', bearingDeg: 90, rangeNm: 300, spreadDeg: 90, lineCount: 3, auto: true});
if (b.airStandingOrder) b.airStandingOrder.auto = true;
});
(state.fleets || []).forEach((f) => {
if (!autoEligible(f.owner)) { if (f.airStandingOrder?.auto) delete f.airStandingOrder; return;}
if (f.owner === 'NEUTRAL' || f.airStandingOrder || f.withdrawDest || f.dockedBaseId) return;
const carrierRoles = global.SolomonConstants?.CARRIER_ROLES || [];
const hasCarrier = (f.ships || []).some((sh) => !sh.sunk
&& carrierRoles.includes(global.SolomonShips?.SHIP_CLASSES?.[sh.classKey]?.role));
if (!hasCarrier) return;
const relevant = ownerAtWar(state, f.owner, ctx) || logi()?.isAlliedFaction?.(f.owner, playerSide);
if (!relevant) return;
const ready = air()?.getReadyAirMap('fleet', f, false) || {};
const fighters = Object.entries(ready).filter(([k, v]) => v > 0 && air().AIRCRAFT_TYPES[k]?.category === 'fighter').reduce((a, [, v]) => a + v, 0);
if (fighters >= 8) {
setStandingOrder(f, { mission: 'airDefense', auto: true});
if (f.airStandingOrder) f.airStandingOrder.auto = true;
}
});
}

// 船団直掩の対象（水上掩護と同じ述語。空荷の帰路・停泊中・中止済みは
// 対象外で、基地防空と重ねない）。積載と座標は改竄値を弾く。
function convoyDefenseCandidates(state) {
return (state.fleets || []).filter((f) => f.type === 'TP' && !f.withdrawDest
&& !f.dockedBaseId && f.stance !== 'avoid' && f.aiRetreatOrder !== true
&& f.aiTpMission?.aborted !== true
&& Number.isFinite(f.lat) && Number.isFinite(f.lon)
&& !((f.maxFuel || 0) > 0 && (f.fuel || 0) / f.maxFuel < 0.18)
&& (f.ships || []).some((sh) => !sh.sunk
&& global.SolomonShips?.SHIP_CLASSES?.[sh.classKey]?.role === 'TP')
&& (((f.troopLoad || []).some((u) => Number.isFinite(u?.manpower) && u.manpower > 0))
|| (f.cargoLoad && typeof f.cargoLoad === 'object'
&& Object.values(f.cargoLoad).some((v) => Number.isFinite(v) && v > 0))));
}

// 緊急発進プール（直掩配分を除いた待機分）。機種部分集合でも同じ式で
// 数え、船団まで届かない機種の分まで迎撃機数に数えない（M2）。
function scramblePoolFor(type, unit, ready, fighterKeys) {
const total = fighterKeys.reduce((a, k) => a + Math.max(0, ready[k] || 0), 0);
const capRatioRaw = air().ensureUnitOrdnance(type, unit).capRatio;
const capRatio = Number.isFinite(capRatioRaw) ? Math.max(0, Math.min(1, capRatioRaw)) : 0.5;
const sortieMul = Math.max(0.1, Math.min(1, global.SolomonWeather?.getWeatherAt?.(unit.lat, unit.lon)?.sortieMul ?? 1, global.SolomonLogistics?.getBaseClimateTrait?.(unit)?.sortieMul ?? 1)); // 気候の個性は天候とmin合成（二重計上回避）
const raw = Math.max(0, total - Math.round(total * capRatio));
return raw > 0 ? Math.max(1, Math.floor(raw * sortieMul)) : 0;
}

// 船団ごとに最寄りの適格な防空源1つを割り当てる（多重迎撃の積み重ね
// 防止。毎時導出でセーブしない）。適格条件は実際の発進条件と揃える:
// 帰投中・潜航中は除外するが、無線封止は緊急発進を止めないため除外
// しない（H1。封止中空母が船団直掩に割り当てられなかった欠陥）。
// 緊急度の高い船団から先に割り当て、使用済み源は再使用しない（M1:
// 後続船団が同じ源を上書きして先行船団の割当が消えていた）。
// 到達可能機数から算出したプールと夜間可否も適格条件に入れる。
function assignConvoyDefense(state, ctx = {}) {
const assignment = new Map();
const sources = collectSources(state)
.filter((src) => src.unit.airStandingOrder?.mission === 'airDefense'
&& !(src.type === 'fleet' && (src.unit.withdrawDest
|| (src.unit.type === 'SS' && src.unit.subDepth !== 'surface'))));
if (!sources.length) return assignment;
const urgencyOf = (convoy) => {
const troops = (convoy.troopLoad || [])
.reduce((a, u) => a + (Number.isFinite(u?.manpower) ? Math.max(0, u.manpower) : 0), 0);
const cargo = convoy.cargoLoad && typeof convoy.cargoLoad === 'object'
? Object.values(convoy.cargoLoad).reduce((a, v) => a + (Number.isFinite(v) ? Math.max(0, v) : 0), 0) : 0;
const waiting = convoy.aiTpMission?.waitSinceTurn != null
&& convoy.aiTpMission?.stagingWaitDone !== true;
return troops / 100 + cargo / 50 + (waiting ? 5 : 0);
};
const usedSourceIds = new Set();
convoyDefenseCandidates(state)
.map((convoy) => ({ convoy, urgency: urgencyOf(convoy) }))
.sort((a, b) => b.urgency - a.urgency)
.forEach(({ convoy }) => {
let best = null;
sources.forEach((src) => {
if (usedSourceIds.has(src.unit.id)) return;
const u = src.unit;
if (u.owner !== convoy.owner && !logi()?.isAlliedFaction?.(u.owner, convoy.owner)) return;
// 夜間は夜間索敵ドクトリンが無い陣営の源は発進できないため枠を塞がない
if (ctx.phase === 'night'
&& !state.factions?.[u.owner]?.reconDoctrine?.nightRecon) return;
const dist = logi().calcNauticalMiles(u.lat, u.lon, convoy.lat, convoy.lon);
const ready = air().getReadyAirMap(src.type, u, false);
const reachKeys = Object.keys(ready)
.filter((k) => ready[k] > 0 && air().AIRCRAFT_TYPES[k]?.category === 'fighter'
&& (air().AIRCRAFT_TYPES[k]?.rangeNm || 0) * 0.85 >= dist);
const reachFighters = reachKeys.reduce((a, k) => a + ready[k], 0);
if (reachFighters < 4) return;
if (scramblePoolFor(src.type, u, ready, reachKeys) < 2) return;
if (!best || dist < best.dist) best = { src, dist };
});
if (best) {
assignment.set(best.src.unit.id, convoy);
usedSourceIds.add(best.src.unit.id);
}
});
return assignment;
}
function launchScheduled(state, source, order, ctx, logs) {
const { type, unit} = source;
const isPlayer = unit.owner === ctx.playerSide;
if (hasActiveStandingFlight(state, source, order.mission)) return; // 帰投待ち
if (order.mission === 'recon' || order.mission === 'asw') {
if (order.mission === 'asw' &&!ownerAtWar(state, unit.owner, ctx)) return;
const res = air().launchReconSector(type, unit, order, 'day', state.factions);
if (!res.ok) { if (isPlayer) logs.push(`【常設命令・${MISSIONS[order.mission].label}見送り】${unit.short}: ${res.reason}`); return;}
if (order.mission === 'asw') res.flights.forEach((fl) => { fl.mission = 'asw'; fl.name = `${unit.short}対潜哨戒${fl.lineIndex}番線`; fl.shortName = `${unit.short}哨戒${fl.lineIndex}`;});
tagFlights(res.flights, source, order);
state.airFlights.push(...res.flights);
if (isPlayer) logs.push(`【常設命令・${MISSIONS[order.mission].label}発進】${unit.short}から${res.summary}が方位${String(res.bearingDeg).padStart(3, '0')}°・${res.actualLines}線・進出${res.rangeNm}nmで発進。${res.secondWaveLines ? `（二段索敵: 第一波${res.actualLines}機＋第二波${res.secondWaveLines}機・近距離${res.secondRangeNm}nm）` : ''}`);
return;
}
if (order.mission === 'baseStrike') {
const target = (state.bases || []).find((b) => b.id === order.targetBaseId);
if (!target) { if (isPlayer) logs.push(`【常設命令解除】${unit.short}: 目標基地が存在しないため敵基地空爆を解除しました。`); delete unit.airStandingOrder; return;}
if (target.owner === unit.owner || logi()?.isAlliedFaction?.(unit.owner, target.owner)) {
if (isPlayer) logs.push(`【常設命令解除】${unit.short}: ${target.short}が味方所有となったため敵基地空爆を解除しました。`);
delete unit.airStandingOrder; return;
}
if (!atWar(unit.owner, target.owner, ctx)) { if (isPlayer) logs.push(`【常設命令・敵基地空爆待機】${unit.short}: ${target.short}とは交戦状態にないため発進を見送りました。`); return;}
const ord = air().ensureUnitOrdnance(type, unit);
if (ord.mode!== order.ordnance && air().hasTorpedoCapableAircraft(type, unit) && ord.rearmTurnsLeft <= 0) {
const conv = air().startOrdnanceConversion(type, unit);
if (conv.ok && isPlayer) logs.push(`【常設命令・兵装転換】${unit.short}の攻撃機を「${conv.label}」へ転換開始（本日の空爆は転換完了後の発進に備えます）。`);
return; // 転換中は発進しない（翌日06時に発進）
}
// 長距離12時間間隔は常設命令でも守る（他経路の発進刻印も参照。監査2026-12-29）
const bsCap = air().getStrikeCapability(type, unit, { bombType: order.bombType, torpedoMode: 'bomb' }, state.factions);
const bsDist = logi().calcNauticalMiles(unit.lat, unit.lon, target.lat, target.lon);
if (type === 'base' && bsDist > bsCap.maxRangeNm
&& Number.isFinite(unit.aiLastLongBaseStrikeTurn) && unit.aiLastLongBaseStrikeTurn <= ctx.hourTurn
&& ctx.hourTurn - unit.aiLastLongBaseStrikeTurn < 12) {
if (isPlayer) logs.push(`【常設命令・敵基地空爆待機】${unit.short}: 長距離攻撃の間隔（12時間）を空けるため発進を見送りました。`);
return;
}
const res = air().launchAirMission(type, unit, 'strike', target.lat, target.lon, null, 'day', null,
{ bombType: order.bombType, baseTargetMode: order.baseTargetMode, nowHour: ctx.hourTurn,
airborneEscortCount: air().countAirborneEscort?.(state.airFlights, type, unit.id) || 0 }, state.factions, target.short, target.id);
if (!res.ok) { if (isPlayer) logs.push(`【常設命令・敵基地空爆見送り】${unit.short}: ${res.reason}`); return;}
tagFlights(res.flights, source, order);
state.airFlights.push(...res.flights);
if (isPlayer) logs.push(`【常設命令・敵基地空爆発進】${unit.short}から${res.summary}が${target.short}へ発進（${order.baseTargetMode === 'troops'? '港湾・守備陣地制圧': '飛行場・駐機集中'}）。`);
}
}

function processFleetStrike(state, source, order, ctx, logs) {
const { type, unit} = source;
const isPlayer = unit.owner === ctx.playerSide;
if (ctx.phase === 'night') return;
if (hasActiveStandingFlight(state, source, 'fleetStrike')) return;
if ((order.cooldownUntilHour || 0) > ctx.hourTurn) return;

const shadowedIds = new Set((state.airFlights || [])
.filter((fl) => fl.owner === unit.owner && fl.status === 'shadowing' && fl.targetFleetId)
.map((fl) => fl.targetFleetId));
// 目標位置は接触記録の推定位置だけを使う（真座標で候補距離・保持位置・
// 発進目標を決めない。真値漏れ是正第1段階2027-01-01）
const contactPosOf = (fleet) => {
const intel = fleet?.intel?.[unit.owner];
if (intel && Number.isFinite(intel.lastLat) && Number.isFinite(intel.lastLon)) {
return { lat: intel.lastLat, lon: intel.lastLon };
}
// 接触中なのに推定位置記録が無い旧セーブ等は、決定的誤差で推定位置を
// 作って使う（真座標をそのまま目標にしない）
if (fleet && (intel?.visible || shadowedIds.has(fleet.id))
&& logi()?.estimateFleetPositionOffset && logi()?.applyFleetPositionOffset) {
const offset = logi().estimateFleetPositionOffset(fleet.id || 'fleet',
unit.owner, 0, intel?.detailLevel || 2, { eraYear: ctx.year });
const [lat, lon] = logi().applyFleetPositionOffset(fleet.lat, fleet.lon, offset);
return { lat, lon };
}
return null;
};
// 候補距離は転換先の兵装で測る（雷装は航続が短く、爆装の半径で拾うと
// 転換完了後に届かず見送りになる。監査2026-12-29）
const cap = air().getStrikeCapability(type, unit,
{ bombType: order.bombType, torpedoMode: order.ordnance === 'torpedo' ? 'torpedo' : 'bomb' },
state.factions);
if (!cap.canStrike) { order.pendingTargetFleetId = null; return;}
// 攻撃配分（監査2026-12-30）: 敵艦隊攻撃は目標選定自体が自動のため、
// 既に十分な味方攻撃隊が向かう艦隊へ重ねず次点へ回す。基地空爆の
// 明示目標は従来どおり例外。必要量は推定隻数だけから作る。
const strikeSaturated = (fleet) => {
const committed = (state.airFlights || [])
.filter((fl) => fl.mission === 'strike' && fl.status === 'outbound'
&& (fl.owner === unit.owner || logi()?.isAlliedFaction?.(fl.owner, unit.owner)
|| (logi()?.getAllianceKey?.(fl.owner) && logi().getAllianceKey(fl.owner) !== 'NEUTRAL'
&& logi().getAllianceKey(fl.owner) === logi().getAllianceKey(unit.owner)))
&& (fl.targetFleetId ? fl.targetFleetId === fleet.id
: Number.isFinite(fl.targetLat) && Number.isFinite(fl.targetLon)
&& (() => { const cp = contactPosOf(fleet); return cp
&& logi().calcNauticalMiles(fl.targetLat, fl.targetLon, cp.lat, cp.lon) <= 30; })()))
.reduce((a, fl) => a + Object.entries(fl.squadrons || {}).reduce((x, [k, c]) => x
+ (Number.isFinite(c) ? Math.max(0, Math.min(300, c)) : 0)
* (air().AIRCRAFT_TYPES?.[k]?.category === 'fighter' ? 0.35 : 1), 0)
* (fl.waveType === 'fighter_only' ? 0.4 : 1), 0);
if (committed <= 0) return false;
const estCount = Math.max(1, Math.min(12, fleet.intel?.[unit.owner]?.estimatedCount || 3));
const need = 14 + estCount * 1.2 + 16;
const prospective = (cap.strikeCount || 0) + (cap.escortCount || 0) * 0.35;
return committed >= need || (committed >= need * 0.55 && committed + prospective > need * 1.3);
};
const candidates = (state.fleets || [])
.filter((f) => atWar(unit.owner, f.owner, ctx) &&!(f.type === 'SS' && f.subDepth!== 'surface')
&& (f.ships || []).some((s) =>!s.sunk)
&& (f.intel?.[unit.owner]?.visible || shadowedIds.has(f.id)))
.map((f) => { const cp = contactPosOf(f);
return { f, cp, d: cp ? logi().calcNauticalMiles(unit.lat, unit.lon, cp.lat, cp.lon) : Infinity }; })
.filter((x) => x.cp && x.d <= (cap.longRangeNm || cap.maxRangeNm) && !strikeSaturated(x.f))
.sort((a, b) => a.d - b.d);
const target = candidates[0]?.f || null;

if (!order.pendingTargetFleetId) {
if (!target) return;
const ord = air().ensureUnitOrdnance(type, unit);
let prepHours = 1;
if (ord.mode!== order.ordnance && air().hasTorpedoCapableAircraft(type, unit)) {
if (ord.rearmTurnsLeft <= 0) {
const conv = air().startOrdnanceConversion(type, unit);
if (conv.ok && isPlayer) logs.push(`【常設命令・敵艦隊攻撃準備】${unit.short}: 敵艦隊発見。攻撃機を「${conv.label}」へ転換中（発進まで約2時間）。`);
}
prepHours = 2;
} else if (isPlayer) logs.push(`【常設命令・敵艦隊攻撃準備】${unit.short}: ${((target.intel?.[unit.owner]?.detailLevel || 1) >= 3 || shadowedIds.has(target.id)) ? `敵艦隊（${target.short}）` : '正体不明の敵艦隊'}を発見、攻撃隊発進準備中（約1時間）。`);
order.pendingTargetFleetId = target.id;
order.pendingReadyHour = ctx.hourTurn + prepHours;
// 準備中に接触を失っても最終確認位置へ発進できるよう接触情報を保持する
const targetPos = contactPosOf(target);
order.pendingLat = targetPos?.lat ?? null; order.pendingLon = targetPos?.lon ?? null;
order.pendingContactHour = ctx.hourTurn;
return;
}
if (ctx.hourTurn < (order.pendingReadyHour || 0)) {
// 準備中も接触が続いていれば最終確認位置を更新する
const cur = (state.fleets || []).find((f) => f.id === order.pendingTargetFleetId);
if (cur && (cur.intel?.[unit.owner]?.visible || shadowedIds.has(cur.id))) {
const curPos = contactPosOf(cur);
if (curPos) { order.pendingLat = curPos.lat; order.pendingLon = curPos.lon; order.pendingContactHour = ctx.hourTurn; }
}
return;
}
const pending = (state.fleets || []).find((f) => f.id === order.pendingTargetFleetId && (f.ships || []).some((s) =>!s.sunk));
const pendingLat = order.pendingLat, pendingLon = order.pendingLon, contactAge = ctx.hourTurn - (order.pendingContactHour ?? ctx.hourTurn);
order.pendingTargetFleetId = null; order.pendingLat = null; order.pendingLon = null; order.pendingContactHour = null;
const contactVisible = Boolean(pending && (pending.intel?.[unit.owner]?.visible || shadowedIds.has(pending.id)));
const pendingContactPos = pending ? contactPosOf(pending) : null;
const launchPos = pendingContactPos
|| (typeof pendingLat === 'number' && typeof pendingLon === 'number'
? { lat: pendingLat, lon: pendingLon } : null);
// 接触喪失直後（準備期間＋猶予3時間以内）は最終確認位置への発進を中止しない。
// 従来は索敵判定で visible が落ちた瞬間に中止となり、1機も発進しなかった。
const useLastKnown = Boolean(pending && !contactVisible && launchPos && contactAge <= 4
&& logi().calcNauticalMiles(unit.lat, unit.lon, launchPos.lat, launchPos.lon) <= (cap.longRangeNm || cap.maxRangeNm));
if (!pending || (!contactVisible && !useLastKnown)) {
if (isPlayer) logs.push(`【常設命令・敵艦隊攻撃中止】${unit.short}: 敵艦隊との接触を失ったため発進を中止しました。`);
order.cooldownUntilHour = ctx.hourTurn + 2;
return;
}
// 準備中に目標が航続圏外へ出たら発進を試みず中止する（監査2026-12-29）
const launchDistNm = launchPos
? logi().calcNauticalMiles(unit.lat, unit.lon, launchPos.lat, launchPos.lon) : Infinity;
if (launchDistNm > (cap.absoluteRangeNm || cap.longRangeNm || cap.maxRangeNm)) {
if (isPlayer) logs.push(`【常設命令・敵艦隊攻撃中止】${unit.short}: 目標が航続圏外へ移動したため発進を中止しました。`);
order.cooldownUntilHour = ctx.hourTurn + 2;
return;
}
// 同時2波・甲板サイクル1時間は常設命令でも守る（AI・手動の波と合算。監査2026-12-29）
const ownStrikeFlights = (state.airFlights || []).filter((fl) => fl.originType === type && fl.originId === unit.id && fl.mission === 'strike').length;
if (ownStrikeFlights >= 2 || (ownStrikeFlights === 1
&& (!Number.isFinite(unit.aiLastStrikeTurn) || ctx.hourTurn - unit.aiLastStrikeTurn < 1))) {
order.cooldownUntilHour = ctx.hourTurn + 1;
return;
}
if (strikeSaturated(pending)) {
if (isPlayer) logs.push(`【常設命令・敵艦隊攻撃待機】${unit.short}: 既に十分な味方攻撃隊が向かっているため発進を見送りました。`);
order.cooldownUntilHour = ctx.hourTurn + 2;
return;
}
const res = air().launchAirMission(type, unit, 'strike', launchPos.lat, launchPos.lon, pending.id, ctx.phase, null,
{ bombType: order.bombType, baseTargetMode: 'airfield', nowHour: ctx.hourTurn,
airborneEscortCount: air().countAirborneEscort?.(state.airFlights, type, unit.id) || 0 }, state.factions, ((pending.intel?.[unit.owner]?.detailLevel || 1) >= 3 || shadowedIds.has(pending.id)) ? pending.short : '敵艦隊', null);
if (!res.ok) {
if (isPlayer) logs.push(`【常設命令・敵艦隊攻撃見送り】${unit.short}: ${res.reason}`);
order.cooldownUntilHour = ctx.hourTurn + 3;
return;
}
tagFlights(res.flights, source, order);
state.airFlights.push(...res.flights);
order.cooldownUntilHour = ctx.hourTurn + 6;
if (isPlayer) logs.push(`【常設命令・敵艦隊攻撃発進】${unit.short}から${res.summary}が${((pending.intel?.[unit.owner]?.detailLevel || 1) >= 3 || shadowedIds.has(pending.id)) ? pending.short : '正体不明の敵艦隊'}へ発進！`);
}

function processAirDefense(state, source, order, ctx, logs, assignedConvoy = null) {
const { type, unit} = source;
// 潜航中・帰投指令中の艦隊は防空戦闘でも緊急発進しない。基地は対象外。
// 無線封止は送信の禁止であり、接近を探知した待機戦闘機の緊急発進
// そのものは止めない（制圧・掩護・直掩と突入夜の連動2026-12-31。
// 封止で止めると夜戦志向で封止する側だけ直掩が発動しなかった）。
if (type === 'fleet' && (unit.withdrawDest
|| (unit.type === 'SS' && unit.subDepth !== 'surface'))) return;
const rdDef = state.factions?.[unit.owner]?.reconDoctrine || null;
// 夜間は通常の緊急発進を止めるが、監視哨警報（余裕十分・迎撃可能）が
// 届いた編隊だけは発進できる（不利は幾何学側の処理・上昇時間で表現）
const nightNoRecon = ctx.phase === 'night' && !rdDef?.nightRecon;
const isPlayer = unit.owner === ctx.playerSide;
// 警戒圏は年代・電探・CIC・哨戒機で分離する共通ヘルパーを使う
// （2026-12-28。従来は艦隊の艦載対空電探を読まず昼60nm固定だった）
const detectionNm = logi()?.airWarningRangeNm?.(type, unit,
{ eraYear: ctx.year, phase: ctx.phase, factionState: state.factions?.[unit.owner],
patrolAir: logi()?.hasPatrolAirNear?.(state.airFlights, unit.owner, unit) }) || 45;
const ready = air().getReadyAirMap(type, unit, false);
const fighterKeys = Object.keys(ready).filter((k) => ready[k] > 0 && air().AIRCRAFT_TYPES[k]?.category === 'fighter');
const scramblePool = scramblePoolFor(type, unit, ready, fighterKeys);
if (scramblePool <= 0) return;
let committedThisHour = 0;
// 守る対象は自ユニット＋割り当てられた味方輸送船団（突入夜の連動
// 2026-12-31）。緊急発進プールは共有し、自衛を先に処理する。
const defendedList = [{ unit, isConvoy: false }];
if (assignedConvoy && assignedConvoy.id !== unit.id) defendedList.push({ unit: assignedConvoy, isConvoy: true });
defendedList.forEach(({ unit: defended, isConvoy }) => {
const sourceConvoyDist = isConvoy
? logi().calcNauticalMiles(unit.lat, unit.lon, defended.lat, defended.lon) : 0;
// 船団防衛では参加機種を航続で絞る（直掩に増槽延伸は適用しない）
const fighterKeysDef = isConvoy
? fighterKeys.filter((k) => (air().AIRCRAFT_TYPES[k]?.rangeNm || 0) * 0.85 >= sourceConvoyDist)
: fighterKeys;
if (!fighterKeysDef.length) return;
// 船団防衛の迎撃機数は到達可能な機種のプールで頭打ちにする（M2:
// 届かない機種まで数えて到達可能機数を超える迎撃が起きていた）
const poolDef = isConvoy ? scramblePoolFor(type, unit, ready, fighterKeysDef)
: scramblePool;
if (poolDef <= 0) return;
const detectionNmDef = isConvoy
? Math.max(logi()?.airWarningRangeNm?.('fleet', defended,
{ eraYear: ctx.year, phase: ctx.phase, factionState: state.factions?.[defended.owner],
patrolAir: logi()?.hasPatrolAirNear?.(state.airFlights, defended.owner, defended) }) || 45,
detectionNm - sourceConvoyDist)
: detectionNm;

(state.airFlights || []).forEach((fl) => {
if (sumSq(fl.squadrons) <= 0) return;
if (!atWar(unit.owner, fl.owner, ctx)) return;
// 任務種別・真の目標は読まない。探知圏内で接近する編隊（推定3機以上）
// へ緊急発進する（真値漏れ残課題2026-12-28。索敵1機では発進しない）
// 監視哨警報（幾何学化2026-12-28）: 警報余裕が「余裕十分・迎撃可能」の
// 通報が届いた拠点では、自軍警戒圏の外からでも発進できる。直掩のみ・
// 警報不成立では監視哨経由の新規発進はしない。警報状態は改竄セーブを
// 想定して質・期限・報告者を検証する。
const wa = (!isConvoy && type === 'base') ? unit.watchAlert : null;
const watchAlerted = Boolean(wa && fl.id && wa.flightId === fl.id
&& (wa.quality === 'ample' || wa.quality === 'intercept')
&& Number.isFinite(wa.untilHour)
&& wa.untilHour >= ctx.hourTurn && wa.untilHour <= ctx.hourTurn + 8
&& (wa.reporterOwner === unit.owner
|| logi().isAlliedFaction?.(wa.reporterOwner, unit.owner)));
const threat = logi().perceivedAirThreat?.(fl, unit.owner, defended,
{ phase: ctx.phase, eraYear: ctx.year, reconDoctrine: rdDef,
sensorNm: watchAlerted ? Math.max(detectionNmDef, 320) : detectionNmDef,
weatherReconMul: global.SolomonWeather?.getWeatherAt?.(defended.lat, defended.lon)?.reconMul });
// 監視哨が既に探知・通報している編隊は、探知抽選で再び落とさない
if (nightNoRecon && !watchAlerted) return;
if ((!threat?.detected && !watchAlerted) || !threat?.closing || threat.estCount < 3) return;
const dist = threat.distanceNm;
if (dist > (watchAlerted ? 320 : detectionNmDef) || dist <= 5) return;
if (!fl.scrambledBy || typeof fl.scrambledBy !== 'object' || Array.isArray(fl.scrambledBy)) fl.scrambledBy = {};
if (fl.scrambledBy[unit.id]) return;
// 同じ編隊への緊急発進迎撃は1時間に2源まで（損失率上限の積み重ね防止。
// 制圧・掩護・直掩と突入夜の連動2026-12-31）
const scrambleSourcesThisHour = Object.values(fl.scrambledBy)
.filter((h) => h === ctx.hourTurn).length;
if (scrambleSourcesThisHour >= 2) return;

// 敵編隊の正確な速力は読まず標準値で見積もる。船団防衛では戦闘機が
// 船団上空へ着くまでの移動時間を控除し、間に合わない場合は発進しない
const warningHours = dist / 140 - (isConvoy ? sourceConvoyDist / 180 : 0);
if (isConvoy && warningHours < -0.5) return;
// 警報余裕が十分なら高度・位置を取って満額、迎撃可能でも約3/4が上がる
const readiness = watchAlerted
? (wa.quality === 'ample' ? 1 : Math.min(0.85, Math.max(0.75, 0.35 + warningHours * 0.5)))
: Math.max(isConvoy ? 0.15 : 0.35, Math.min(1, 0.35 + warningHours * 0.5));
const scrambleCount = Math.min(24, scramblePool - committedThisHour,
poolDef, Math.max(1, Math.round(poolDef * readiness * (scrambleSourcesThisHour ? 0.5 : 1))));
if (scrambleCount <= 0) return; // 迎撃できなかった編隊へ済みマークを付けない
fl.scrambledBy[unit.id] = ctx.hourTurn;
committedThisHour += scrambleCount;
// 延伸護衛（増槽長距離護衛）は滞空が短く対抗力が落ちる（第3段階2026-12-29）
const escortPowerMul = (fl.escortExtended === true || fl.longRange === true)
? Math.max(0.8, Math.min(1, Number.isFinite(fl.escortPowerMul) ? fl.escortPowerMul : 1)) : 1;
const escortPower = Object.entries(fl.squadrons).reduce((a, [k, c]) => {
const sp = air().AIRCRAFT_TYPES[k];
if (!sp || c <= 0) return a;
return a + (sp.category === 'fighter'
? c * sp.airCombat * (sp.traits?.dogfightBonus || 1.0) * escortPowerMul
: c * sp.airCombat * 0.45 * (sp.traits?.heavyGunner ? 1.45 : 1.0));
}, 0);
const scramblePower = scrambleCount * 24 * (rdDef?.scrambleMul || 1);
const attRate = Math.min(0.35, (scramblePower / Math.max(120, scramblePower + escortPower)) * 0.5);
// 撒布弾（タ弾）: 水平爆撃機への損失率だけ強化（直掩迎撃と同じヘルパー、護衛ありで増分半減）。
const ki46Ready = (air().CLUSTER_BOMB_KEYS || []).filter((k) => k.startsWith('ki46')
&& (!isConvoy || (air().AIRCRAFT_TYPES[k]?.rangeNm || 0) * 0.85 >= sourceConvoyDist))
.reduce((a, k) => a + (ready[k] || 0), 0);
const poolMap = Object.fromEntries(fighterKeysDef.map((k) => [k, ready[k] || 0]));
const clusterMul = air().clusterBombMulFor ? air().clusterBombMulFor(unit.owner, state.factions?.[unit.owner], poolMap, fl.squadrons, ki46Ready, ki46Ready) : 1;
const scramblePowerLb = scramblePower * clusterMul;
const attRateLb = clusterMul > 1 ? Math.min(0.35, (scramblePowerLb / Math.max(120, scramblePowerLb + escortPower)) * 0.5) : attRate;
let lostTotal = 0, damagedTotal = 0;
Object.keys(fl.squadrons).forEach((k) => {
const cur = fl.squadrons[k] || 0;
if (cur <= 0) return;
const rate = (air().isLevelBomber?.(k) ? attRateLb : attRate) * (air().vulnFactor?.(air().AIRCRAFT_TYPES[k]?.traits, state.factions?.[fl.owner]) || 1) * (0.7 + rngRandom() * 0.6);
const split = logi().splitAirCombatLoss ? logi().splitAirCombatLoss(cur, rate, rngRandom)
: { killed: Math.min(cur, Math.round(cur * rate)), damaged: 0 };
fl.squadrons[k] = cur - split.killed - split.damaged;
lostTotal += split.killed; damagedTotal += split.damaged;
if (split.damaged > 0) air().addDamagedToFlight?.(fl, { [k]: split.damaged });
});
const defLossExact = scrambleCount * (escortPower / Math.max(120, scramblePower + escortPower)) * 0.35;
const defLoss = Math.min(scrambleCount, Math.floor(defLossExact) + (defLossExact % 1 > 0 && rngRandom() < defLossExact % 1 ? 1 : 0));
let defKilled = 0, defDamaged = 0, defScrapped = 0;
if (defLoss > 0 && air().applyAirCombatDamageToSource) {
const readyWeights = Object.fromEntries(fighterKeysDef.map((k) => [k, ready[k] || 0]));
const participantMap = air().allocateAirCountByWeight
? air().allocateAirCountByWeight(scrambleCount, readyWeights) : readyWeights;
const lossMap = air().allocateAirCountByWeight
? air().allocateAirCountByWeight(defLoss, participantMap) : {};
const defSplit = air().applyAirCombatDamageToSource(type, unit, lossMap, participantMap);
defKilled = defSplit.killed; defDamaged = defSplit.damaged; defScrapped = defSplit.scrapped || 0;
// 次編隊への迎撃規模は実除去（撃破＋損傷）で更新する
Object.entries(defSplit.killedByKey || {}).forEach(([k, n]) => { ready[k] = Math.max(0, (ready[k] || 0) - n); });
Object.entries(defSplit.damagedByKey || {}).forEach(([k, n]) => { ready[k] = Math.max(0, (ready[k] || 0) - n); });
Object.entries(defSplit.scrappedByKey || {}).forEach(([k, n]) => { ready[k] = Math.max(0, (ready[k] || 0) - n); });
}
order.stats.sorties += 1;
order.stats.launched += scrambleCount;
order.stats.lost += defKilled + defScrapped; // 損傷帰還機は喪失に数えないが廃棄機は永久損失
const defFriendly = isPlayer || logi().isAlliedFaction?.(unit.owner, ctx.playerSide);
const attFriendly = fl.owner === ctx.playerSide || logi().isAlliedFaction?.(fl.owner, ctx.playerSide);
if (defFriendly || attFriendly) {
// 敵損害・敵迎撃規模は概数、自軍・同盟は正確（監査2026-12-26）
const clause = air().formatAirLossClause;
const attClause = clause ? clause(`${attFriendly ? '自軍' : '敵'}攻撃隊`, lostTotal, damagedTotal, attFriendly, 0, { observer: unit.owner, eraYear: ctx.year, turn: ctx.hourTurn, key: unit.id, kind: 'claimAir' }) : '攻撃隊の損害は未確認';
const defClause = clause ? clause(`${defFriendly ? '自軍' : '敵'}迎撃機`, defKilled, defDamaged, defFriendly, defScrapped, { observer: fl.owner, eraYear: ctx.year, turn: ctx.hourTurn, key: unit.id, kind: 'claimAirDef' }) : '迎撃機の損害は未確認';
const scrambleText = defFriendly ? `${scrambleCount}機` : `推定${logi().approxAirLossText?.(scrambleCount) || '多数'}`;
const defendedClause = isConvoy
? (defFriendly ? `${defended.short}上空で` : '') : '';
logs.push(`【防空戦闘】${unit.short}の待機戦闘機${scrambleText}が${watchAlerted && defFriendly ? '監視哨警報を受けて' : ''}緊急発進し、${defendedClause}接近中の${attFriendly ? fl.name : `敵航空隊（推定約${threat.estCount}機）`}を迎撃した。${attClause}。${defClause}。`);
}
});
});
if (order.maxLossPct > 0 && order.stats.launched > 0 && (order.stats.lost / order.stats.launched) * 100 >= order.maxLossPct) {
if (isPlayer) logs.push(`【常設命令自動中止】${unit.short}の防空戦闘は、喪失${order.stats.lost}機／出撃${order.stats.launched}機で損耗の上限に達したため中止しました。`);
delete unit.airStandingOrder;
}
}

function refreshAswCover(state) {
(state.fleets || []).forEach((f) => { if (f.aswAirCoverBonus) f.aswAirCoverBonus = 0;});
(state.airFlights || []).filter((fl) => fl.mission === 'asw' && sumSq(fl.squadrons) > 0).forEach((fl) => {
(state.fleets || []).forEach((f) => {
if (f.owner!== fl.owner &&!logi()?.isAlliedFaction?.(f.owner, fl.owner)) return;
if (logi().calcNauticalMiles(fl.lat, fl.lon, f.lat, f.lon) <= 120) {
f.aswAirCoverBonus = Math.max(f.aswAirCoverBonus || 0, 15);
}
});
});
}

// 毎時評価。ctx: { hour, phase, hourTurn, playerSide, year, month, firstHour}
function processStandingOrdersHour(state, ctx) {
const logs = [];
if (!state ||!air() ||!logi()) return logs;
if (!Array.isArray(state.airFlights)) state.airFlights = [];
// 自動付与・解除・格上げは毎時評価する（M7: 初回時間だけだと後から
// 増えた戦闘機・委任切替に追随しなかった）
ensureAiStandingOrders(state, ctx);
const convoyDefense = assignConvoyDefense(state, ctx);
collectSources(state).forEach((source) => {
const order = normalizeOrder(source.unit.airStandingOrder);
if (!order) return;
if (source.type === 'fleet' && source.unit.withdrawDest) return; // 帰投中は常設命令も発進しない
if (ctx.hour === 6 && ['recon', 'asw', 'baseStrike'].includes(order.mission)) launchScheduled(state, source, order, ctx, logs);
else if (order.mission === 'fleetStrike') processFleetStrike(state, source, order, ctx, logs);
else if (order.mission === 'airDefense') processAirDefense(state, source, order, ctx, logs, convoyDefense.get(source.unit.id) || null);
});
refreshAswCover(state);
return logs;
}

// processAirFlightsTurn の前後で呼び、消えた常設命令フライトの喪失を統計へ反映する
function reconcileStandingFlights(state, beforeFlights, ctx) {
const logs = [];
const remainingIds = new Set((state.airFlights || []).map((fl) => fl.id));
(beforeFlights || []).forEach((fl) => {
if (!fl.standingOrder || remainingIds.has(fl.id)) return;
const sourceUnit = (state.bases || []).find((b) => b.id === fl.originId) || (state.fleets || []).find((f) => f.id === fl.originId);
const order = sourceUnit?.airStandingOrder;
if (!order) return;
const lost = Math.max(0, (fl.launchedCount || 0) - (fl.returnedCount || 0));
order.stats.lost += lost;
if (fl.standingMission === 'fleetStrike') order.cooldownUntilHour = Math.max(order.cooldownUntilHour || 0, ctx.hourTurn + 2);
if (order.maxLossPct > 0 && order.stats.launched > 0
&& (order.stats.lost / order.stats.launched) * 100 >= order.maxLossPct) {
if (sourceUnit.owner === ctx.playerSide) {
logs.push(`【常設命令自動中止】${sourceUnit.short}の${MISSIONS[order.mission].label}は、喪失${order.stats.lost}機／出撃${order.stats.launched}機で損耗の上限に達したため中止しました。`);
}
delete sourceUnit.airStandingOrder;
}
});
return logs;
}

global.SolomonAirStandingOrders = { MISSIONS, normalizeOrder, setStandingOrder, describeOrder, processStandingOrdersHour, reconcileStandingFlights, assignConvoyDefense, convoyDefenseCandidates, scramblePoolFor};
})(window);
