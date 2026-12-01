// === [MODULE 2: STATE, MATH, GEOMETRY & TIME-OF-DAY (v3.7.0)] ===
let gameState = {
  turn: 1, hour: 5, fogOfWar: true, layers: { chartTerrain: true, bases: true, tracksRecon: true, grid: true },
  layerMenuOpen: false, selectedTfId: 'TF_IJN_1', selectedBaseId: null, selectedReconBaseId: 'BASE_REKATA', baseReconOpen: false, leftSubtab: 'all', mapMode: 'select',
  shipDetailTarget: null, shipDetailTab: 'compartments',
  taskForces: [], bases: [], squalls: [], activeReconMissions: [], activeStrikeMissions: [], delayedReconQueue: [], miaMarkers: [], enemyReconMissions: [],
  alliedSpottedTimers: {}, waspSpawned: false, landingStatus: 'in_progress', landingTurn: null, operationEnded: false, contacts: {}, logs: [], rulerStart: null, rulerEnd: null, camera: { x: -35, y: -25, scale: 1.45 }
};
const createInitialSqualls = () => [{ id: 'SQ_1', name: '北東積乱雲帯', x: -38, y: -72, radiusNm: 28, heading: 255, speedKt: 7 }, { id: 'SQ_2', name: 'サンクリストバル沖スコール', x: 78, y: 42, radiusNm: 32, heading: 280, speedKt: 8 }, { id: 'SQ_3', name: '南西海域スコール', x: -115, y: 22, radiusNm: 26, heading: 240, speedKt: 6 }];
const getSquallAt = (x, y) => gameState.squalls.find(sq => calcDist(x, y, sq.x, sq.y) <= sq.radiusNm) || null;
const getAllBases = () => gameState.bases.length ? gameState.bases : STRATEGIC_BASES;
const getBaseById = id => getAllBases().find(b => b.id === id) || null;
const isBaseOperational = b => !b ? false : (b.kind === 'airfield' ? b.runwayHp >= 40 : (b.id === 'BASE_TULAGI' ? (b.rampHp ?? 100) >= 40 && b.hp >= 40 : b.hp >= 40));
const isStrikeableEnemyBase = b => !!(b && b.side === 'enemy' && ['airfield', 'seaplane'].includes(b.kind));
const getTulagiMooredPbyCounts = base => { const b = base || getBaseById('BASE_TULAGI'); if (!b?.reconPlanes) return { moored: 0, standby: 0, flying: 0, maint: 0, lost: 0, totalAlive: 0, max: 4 }; const c = countReconList(b.reconPlanes, false); return { moored: c.standby + c.maint, standby: c.standby, flying: c.flying + c.shadowing, maint: c.maint, lost: c.lost, totalAlive: b.reconPlanes.length - c.lost, max: b.reconPlanes.length }; };
const degToRad = d => (d * Math.PI) / 180, radToDeg = r => ((r * 180) / Math.PI + 360) % 360, normalizeDeg = d => ((d % 360) + 360) % 360;
const bearingToVec = d => { const r = degToRad(d); return { dx: Math.sin(r), dy: -Math.cos(r) }; };
const calcBearing = (x1, y1, x2, y2) => { const dx = x2 - x1, dy = y2 - y1; return Math.hypot(dx, dy) < 1e-6 ? 0 : normalizeDeg(radToDeg(Math.atan2(dx, -dy))); };
const calcDist = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);

function getHendersonIntelView(base) {
  const h = base || getBaseById('BASE_HENDERSON'); if (!h) return null;
  const ag = h.airGroup || { vf: 0, vb: 0, vt: 0, fb: 0 }, actualTotal = (ag.vf || 0) + (ag.vb || 0) + (ag.vt || 0) + (ag.fb || 0);
  const actualDetail = `F4F:${ag.vf} SBD:${ag.vb}${ag.fb > 0 ? ` P-400:${ag.fb}` : ''}${ag.vt > 0 ? ` TBF:${ag.vt}` : ''}`, actualOp = isBaseOperational(h);
  if (!gameState.fogOfWar) return { isKnown: true, isStale: false, runwayHp: h.runwayHp, runwayText: `${h.runwayHp}%`, statusText: actualOp ? '[稼働]' : '[制圧中]', airCountText: `計${actualTotal}機`, airDetailText: actualDetail, operational: actualOp, suppressedKnown: !actualOp, lastReconText: '全視界表示中' };
  const intel = h.intel || { knownRunwayHp: null };
  if (intel.knownRunwayHp == null) return { isKnown: false, isStale: false, runwayHp: null, runwayText: '未偵察', statusText: '[未偵察]', airCountText: '不明（？機）', airDetailText: '不明（？機／無蓋掩体未確認）', operational: true, suppressedKnown: false, lastReconText: '未偵察（水偵・艦載機で飛行場上空を偵察せよ）' };
  const elapsed = gameState.turn - (intel.lastReconTurn || 0), isStale = elapsed >= 4, knownOp = intel.knownRunwayHp >= 40;
  return { isKnown: true, isStale, runwayHp: intel.knownRunwayHp, runwayText: `${intel.knownRunwayHp}%${elapsed > 0 ? `(${elapsed}h前情報${isStale ? '・要再偵察' : ''})` : ''}`, statusText: knownOp ? (isStale ? '[稼働・要再偵察]' : '[稼働]') : (isStale ? '[制圧・要再偵察]' : '[制圧確認]'), airCountText: `推定${intel.knownAirCount}機`, airDetailText: `${intel.knownAirDetail}${elapsed > 0 ? ` [${intel.lastReconClock}偵察${isStale ? '/要再偵察' : ''}]` : ' [最新偵察]'}`, operational: knownOp, suppressedKnown: !knownOp, lastReconText: `${intel.lastReconClock}偵察（${intel.lastReconSource}／${elapsed === 0 ? '最新' : `${elapsed}h経過`}${isStale ? ' ⚠️要再偵察' : ''}）` };
}
function recordHendersonReconIntel(sourceLabel, accuracyLevel = 2, silent = false) {
  const h = getBaseById('BASE_HENDERSON'); if (!h?.intel) return false;
  const sameTurn = h.intel.lastReconTurn === gameState.turn, prevAcc = h.intel.lastReconAccuracy || 0;
  if (!silent && sameTurn && prevAcc >= 2 && accuracyLevel < 2) return false;
  const ag = h.airGroup || { vf: 0, vb: 0, vt: 0, fb: 0 }, actualTotal = (ag.vf || 0) + (ag.vb || 0) + (ag.vt || 0) + (ag.fb || 0);
  const isFreshUpdate = !sameTurn || h.intel.knownRunwayHp === null || accuracyLevel > prevAcc, nextAcc = sameTurn ? Math.max(prevAcc, accuracyLevel) : accuracyLevel;
  Object.assign(h.intel, { knownRunwayHp: h.runwayHp, knownAirCount: actualTotal, knownAirDetail: nextAcc >= 2 ? `F4F:${ag.vf} SBD:${ag.vb}${ag.fb > 0 ? ` P-400:${ag.fb}` : ''}${ag.vt > 0 ? ` TBF:${ag.vt}` : ''}（計${actualTotal}機）` : `推定駐機 約${Math.max(0, actualTotal + (Math.random() < 0.5 ? 2 : -2))}機（無蓋掩体詳細不鮮明）`, lastReconTurn: gameState.turn, lastReconClock: formatClock(gameState.hour), lastReconSource: sourceLabel, lastReconAccuracy: nextAcc });
  if (!silent && isFreshUpdate) addLog('索敵', `📸【ヘンダーソン飛行場偵察報告】${sourceLabel} がガダルカナル島ルンガ前進飛行場上空を強行偵察！ 未舗装滑走路耐久:${h.runwayHp}%（${h.runwayHp < 40 ? '🔥【滑走路制圧状態を確認！】' : '突貫整備・稼働中'}）／無蓋掩体駐機戦力:${h.intel.knownAirDetail}`);
  return isFreshUpdate;
}
function getTulagiIntelView(base) {
  const t = base || getBaseById('BASE_TULAGI'); if (!t) return null;
  const pby = getTulagiMooredPbyCounts(t), rampHp = t.rampHp ?? 100, fuelHp = t.hp ?? 100, actualOp = isBaseOperational(t);
  const actualPbyText = `PBY カタリナ 係留${pby.moored}機${pby.flying > 0 ? ` (哨戒出撃中${pby.flying}機)` : ''} / 定数${pby.max}機`;
  if (!gameState.fogOfWar) return { isKnown: true, isStale: false, rampHp, fuelHp, rampText: `${rampHp}%`, fuelText: `${fuelHp}%`, statusText: actualOp ? '[稼働]' : '[制圧確認]', pbyText: actualPbyText, operational: actualOp, suppressedKnown: !actualOp, lastReconText: '全視界表示中' };
  const intel = t.intel || { knownRampHp: null };
  if (intel.knownRampHp == null) return { isKnown: false, isStale: false, rampHp: null, fuelHp: null, rampText: '未偵察', fuelText: '未偵察', statusText: '[未偵察]', pbyText: '不明（？機／係留状況未確認）', operational: true, suppressedKnown: false, lastReconText: '未偵察（水偵・艦載機・艦隊視認でツラギ水上機基地を偵察せよ）' };
  const elapsed = gameState.turn - (intel.lastReconTurn || 0), isStale = elapsed >= 4, knownOp = intel.knownRampHp >= 40 && intel.knownFuelHp >= 40, staleTag = elapsed > 0 ? `(${elapsed}h前${isStale ? '・要再偵察' : ''})` : '';
  return { isKnown: true, isStale, rampHp: intel.knownRampHp, fuelHp: intel.knownFuelHp, rampText: `${intel.knownRampHp}%${staleTag}`, fuelText: `${intel.knownFuelHp}%${staleTag}`, statusText: knownOp ? (isStale ? '[稼働・要再偵察]' : '[稼働]') : (isStale ? '[制圧・要再偵察]' : '[制圧確認]'), pbyText: intel.knownPbyDetail || `係留PBY 推定${intel.knownPbyCount}機`, operational: knownOp, suppressedKnown: !knownOp, lastReconText: `${intel.lastReconClock}偵察（${intel.lastReconSource}／${elapsed === 0 ? '最新' : `${elapsed}h経過`}${isStale ? ' ⚠️要再偵察' : ''}）` };
}
function recordTulagiReconIntel(sourceLabel, accuracyLevel = 2, silent = false) {
  const t = getBaseById('BASE_TULAGI'); if (!t?.intel) return false;
  const sameTurn = t.intel.lastReconTurn === gameState.turn, prevAcc = t.intel.lastReconAccuracy || 0;
  if (!silent && sameTurn && prevAcc >= 2 && accuracyLevel < 2) return false;
  const pby = getTulagiMooredPbyCounts(t), rampHp = t.rampHp ?? 100, fuelHp = t.hp ?? 100, isFreshUpdate = !sameTurn || t.intel.knownRampHp === null || accuracyLevel > prevAcc, nextAcc = sameTurn ? Math.max(prevAcc, accuracyLevel) : accuracyLevel;
  const pbyDetail = nextAcc >= 2 ? `PBY カタリナ 係留${pby.moored}機${pby.flying > 0 ? `（哨戒飛行中${pby.flying}機）` : ''}／残存${pby.totalAlive}/${pby.max}機` : `推定係留PBY 約${Math.max(0, pby.moored + (Math.random() < 0.5 ? 1 : -1))}機（ブイ係留詳細不鮮明）`;
  Object.assign(t.intel, { knownRampHp: rampHp, knownFuelHp: fuelHp, knownPbyCount: pby.moored, knownPbyDetail: pbyDetail, lastReconTurn: gameState.turn, lastReconClock: formatClock(gameState.hour), lastReconSource: sourceLabel, lastReconAccuracy: nextAcc });
  if (!silent && isFreshUpdate) addLog('索敵', `📸【ツラギ水上機基地偵察報告】${sourceLabel} がフロリダ諸島南岸ツラギ水上機基地を視認偵察！ スロープ・桟橋:${rampHp}% ／ 燃料・係留設備:${fuelHp}%（${(rampHp < 40 || fuelHp < 40) ? '🔥【水上機基地制圧状態を確認！】' : '稼働中'}）／ ${pbyDetail}`);
  return isFreshUpdate;
}
function tryMundaCrewRescue(x, y, planeDesc, count, reasonLabel) {
  const munda = getBaseById('BASE_MUNDA');
  if (!munda || !isBaseOperational(munda)) return false;
  const dist = calcDist(x, y, munda.x, munda.y); if (dist > munda.radiusNm) return false;
  let nearestTf = null, minTfDist = Infinity;
  for (const tf of getActiveTaskForces('allied')) { const d = calcDist(munda.x, munda.y, tf.x, tf.y); if (d < minTfDist) { minTfDist = d; nearestTf = tf; } }
  if (nearestTf) for (const s of getAliveShips(nearestTf)) addShipFatigue(s, -2.0);
  addLog('索敵', `🛟【ムンダ監視哨・搭乗員救助】${reasonLabel}によりムンダ沖（距離${Math.round(dist)}nm）へ不時着水した${planeDesc}（${count}機）の搭乗員を、ムンダ監視哨の救難小艇が収容救助！${nearestTf ? `（最寄り${nearestTf.name}の士気維持・疲労軽減に寄与）` : ''}`);
  return true;
}
function getMoonPhaseInfo(turn) { const d = Math.floor((5 + turn - 1) / 24); return d === 0 ? { icon: '🌔', label: '十三夜・満月前(月照88%)', illum: 0.88 } : d === 1 ? { icon: '🌔', label: '十四夜・満月前(月照95%)', illum: 0.95 } : d === 2 ? { icon: '🌕', label: '十五夜・満月(月照100%)', illum: 1.00 } : { icon: '🌕', label: '十六夜・満月(月照97%)', illum: 0.97 }; }
function pointToSegmentDist(px, py, ax, ay, bx, by) { const abx = bx - ax, aby = by - ay, lenSq = abx * abx + aby * aby; if (lenSq < 1e-6) return Math.hypot(px - ax, py - ay); const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq)); return Math.hypot(px - (ax + t * abx), py - (ay + t * aby)); }
function syncedSegmentMinApproach(ax, ay, bx, by, cx, cy, dx, dy) { const rx = ax - cx, ry = ay - cy, vx = (bx - ax) - (dx - cx), vy = (by - ay) - (dy - cy), vLenSq = vx * vx + vy * vy, t = vLenSq < 1e-6 ? 0 : Math.max(0, Math.min(1, -(rx * vx + ry * vy) / vLenSq)); return { dist: Math.hypot(rx + t * vx, ry + t * vy), t }; }
function isPointInPolygon(px, py, pts) { let inside = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1]; if (((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / ((yj - yi) || 1e-9) + xi)) inside = !inside; } return inside; }
function isPointOnLand(x, y) { for (const isl of SOLOMON_ISLANDS) if (x >= isl.bbox.minX && x <= isl.bbox.maxX && y >= isl.bbox.minY && y <= isl.bbox.maxY && isPointInPolygon(x, y, isl.pts)) return isl; return null; }
function segmentsIntersect(ax, ay, bx, by, cx, cy, dx, dy) { const ccw = (p1x, p1y, p2x, p2y, p3x, p3y) => (p3y - p1y) * (p2x - p1x) > (p2y - p1y) * (p3x - p1x); return ccw(ax, ay, cx, cy, dx, dy) !== ccw(bx, by, cx, cy, dx, dy) && ccw(ax, ay, bx, by, cx, cy) !== ccw(ax, ay, bx, by, dx, dy); }
function getBlockingIsland(x1, y1, x2, y2) {
  const minX = Math.min(x1, x2), maxX = Math.max(x1, x2), minY = Math.min(y1, y2), maxY = Math.max(y1, y2);
  for (const isl of SOLOMON_ISLANDS) { if (!isl.blockLos || maxX < isl.bbox.minX || minX > isl.bbox.maxX || maxY < isl.bbox.minY || minY > isl.bbox.maxY) continue; const pts = isl.coarsePts || isl.pts; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; if (segmentsIntersect(x1, y1, x2, y2, a[0], a[1], b[0], b[1])) return isl; } }
  return null;
}
function getNavBlockedIsland(x1, y1, x2, y2) {
  const landAtEnd = isPointOnLand(x2, y2); if (landAtEnd) return landAtEnd;
  const minX = Math.min(x1, x2), maxX = Math.max(x1, x2), minY = Math.min(y1, y2), maxY = Math.max(y1, y2);
  for (const isl of SOLOMON_ISLANDS) { if (maxX < isl.bbox.minX || minX > isl.bbox.maxX || maxY < isl.bbox.minY || minY > isl.bbox.maxY) continue; for (let i = 0; i < isl.pts.length; i++) { const a = isl.pts[i], b = isl.pts[(i + 1) % isl.pts.length]; if (segmentsIntersect(x1, y1, x2, y2, a[0], a[1], b[0], b[1])) return isl; } }
  return null;
}
function findNearestSeaPoint(wx, wy) { if (!isPointOnLand(wx, wy)) return { x: Math.round(wx), y: Math.round(wy), adjusted: false }; for (let r = 3; r <= 75; r += 3) for (let deg = 0; deg < 360; deg += 15) { const v = bearingToVec(deg), cx = Math.round(wx + v.dx * r), cy = Math.round(wy + v.dy * r); if (!isPointOnLand(cx, cy)) return { x: cx, y: cy, adjusted: true }; } return { x: Math.round(wx), y: Math.round(wy), adjusted: false }; }
function findIslandDetourPoint(sx, sy, gx, gy, isl) {
  const pts = isl.coarsePts || isl.pts, cx = isl.centroid.x, cy = isl.centroid.y; let bestPt = null, bestCost = Infinity;
  for (const p of pts) { const outDx = p[0] - cx, outDy = p[1] - cy, len = Math.hypot(outDx, outDy) || 1, wx = Math.round(p[0] + (outDx / len) * 6.5), wy = Math.round(p[1] + (outDy / len) * 6.5); if (isPointOnLand(wx, wy) || getNavBlockedIsland(sx, sy, wx, wy)) continue; const cost = calcDist(sx, sy, wx, wy) + calcDist(wx, wy, gx, gy) + (getNavBlockedIsland(wx, wy, gx, gy) ? 45 : 0); if (cost < bestCost) { bestCost = cost; bestPt = { x: wx, y: wy }; } }
  return bestPt;
}
function getTimeOfDayInfo(hour) {
  if (hour === 5) return { key: 'dawn', label: '薄明', visFactor: 0.75, cls: 'badge-dawn', canLaunch: true, isDawn: true, recoveryHazard: 0 };
  if (hour >= 6 && hour <= 17) return { key: 'day', label: '昼間', visFactor: 1.00, cls: 'badge-day', canLaunch: true, isDawn: false, recoveryHazard: 0 };
  if (hour === 18) return { key: 'dusk', label: '薄暮', visFactor: 0.65, cls: 'badge-dusk', canLaunch: true, isDawn: false, recoveryHazard: 0.14 };
  return { key: 'night', label: '夜間', visFactor: 0.15, cls: 'badge-night', canLaunch: false, isDawn: false, recoveryHazard: 0.36 };
}
const isDawnSearchActive = (m, h) => !!(m && m.isDawnLaunch && h >= 6 && h <= 8), getScenarioDateStr = () => `8/${24 + Math.floor((5 + gameState.turn - 1) / 24)}`, formatClock = h => String(h).padStart(2, '0') + ':00';
function addLog(category, text) { const clsMap = { '索敵': 'recon', '航空': 'air', '砲戦': 'combat', '応急': 'dc', '司令': 'recon' }; gameState.logs.unshift({ turn: gameState.turn, dateStr: getScenarioDateStr(), clock: formatClock(gameState.hour), category, cls: clsMap[category] || 'recon', text }); if (gameState.logs.length > 60) gameState.logs.pop(); }
function showToast(msg) { const el = document.getElementById('cic-toast'); if (!el) return; el.textContent = msg; el.classList.add('show'); clearTimeout(el._timer); el._timer = setTimeout(() => el.classList.remove('show'), 2600); }
function focusMapOn(wx, wy, label) { gameState.camera.x = wx; gameState.camera.y = wy; if (gameState.camera.scale < 1.35) gameState.camera.scale = 1.45; updateZoomHud(); scheduleDrawMap(); if (label) showToast(`📍 ${label} へ視点移動`); }
