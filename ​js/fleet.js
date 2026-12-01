```javascript
// === [MODULE 3: FLEET, CARRIER DECK/ORDNANCE & RECON PLANNER (v3.7.0)] ===
const isCarrierShip = s => Boolean(s && (s.type === 'CV' || s.type === 'CVL'));
const isCarrierDeckOperational = s => Boolean(isCarrierShip(s) && s.hp > 0 && s.subsystems.deck >= 40 && (s.fire || 0) < 35 && s.airGroup);
const getAliveShips = tf => (!tf || tf.retreated) ? [] : tf.ships.filter(s => s.hp > 0);
const getActiveTaskForces = side => gameState.taskForces.filter(t => (!side || t.side === side) && !t.retreated && getAliveShips(t).length > 0);
const getAlliedAliveTransports = () => getActiveTaskForces('allied').flatMap(t => getAliveShips(t).filter(s => s.type === 'AP'));
function getTaskForceRetreatZone(tf) {
  if (!tf || tf.retreated) return null;
  for (const z of (RETREAT_ZONES[tf.side] || [])) {
    if (z.kind === 'circle' && calcDist(tf.x, tf.y, z.x, z.y) <= z.radiusNm) return z;
    if (z.kind === 'north_band' && tf.y <= z.maxY) return z;
    if (z.kind === 'se_corner' && tf.x >= z.minX && tf.y >= z.minY) return z;
  }
  return null;
}
function retreatTaskForce(tfId) {
  const tf = gameState.taskForces.find(t => t.id === tfId); if (!tf || tf.retreated || !getAliveShips(tf).length) return;
  const zone = getTaskForceRetreatZone(tf); if (!zone) { showToast('艦隊が撤退海域内に到達していません'); return; }
  const alive = getAliveShips(tf);
  Object.assign(tf, { retreated: true, retreatZoneName: zone.name, waypoint: null, detourWaypoint: null, strikeTargetId: null, strikeLaunchTurn: 0 });
  delete gameState.alliedSpottedTimers[tf.id];
  for (const m of gameState.activeReconMissions) if (m.originType !== 'base' && (resolveMotherFleet(m).tf?.id || m.tfId) === tf.id) { const r = resolveMotherFleet(m); if (r.plane && r.plane.status !== 'lost') r.plane.status = 'standby'; if (r.wingPlane && r.wingPlane.status !== 'lost') r.wingPlane.status = 'standby'; }
  gameState.activeReconMissions = gameState.activeReconMissions.filter(m => m.originType === 'base' || (resolveMotherFleet(m).tf?.id || m.tfId) !== tf.id);
  gameState.delayedReconQueue = gameState.delayedReconQueue.filter(dq => dq.originType === 'base' || (resolveMotherFleet(dq).tf?.id || dq.tfId) !== tf.id);
  if (tf.side === 'allied') { addLog('司令', `🏳️【戦場離脱・帰投完了】${tf.name}（残存${alive.length}隻：${alive.map(s => s.name).join('・')}）が「${zone.name}」より戦場を離脱し戦力保全を完了！`); showToast(`🏳️ ${tf.name} が戦場離脱しました`); if (gameState.selectedTfId === tf.id) gameState.selectedTfId = getActiveTaskForces('allied')[0]?.id || null; checkConvoyLandingAndBattleStatus(); renderAll(); }
  else { delete gameState.contacts[tf.id]; clearStrikeTargetIfMatches(tf.id, '敵艦隊が南東撤退海域へ離脱したため航空攻撃目標を解除。'); gameState.enemyReconMissions = gameState.enemyReconMissions.filter(em => em.tfId !== tf.id); addLog('司令', `📡【敵部隊撤退】${tf.name}（残存${alive.length}隻）が「${zone.name}」へ退避し戦場海域から離脱！`); }
}
function getConvoyLandingSummary() {
  const aliveAps = getAlliedAliveTransports(); let bestDist = Infinity, bestTf = null;
  for (const tf of getActiveTaskForces('allied')) { if (!getAliveShips(tf).some(s => s.type === 'AP')) continue; const d = calcDist(tf.x, tf.y, LUNGA_LANDING_ZONE.x, LUNGA_LANDING_ZONE.y); if (d < bestDist) { bestDist = d; bestTf = tf; } }
  const henderson = getBaseById('BASE_HENDERSON');
  return { aliveApCount: aliveAps.length, bestDist: bestTf ? Math.round(bestDist) : null, bestTf, hendersonSuppressed: henderson ? !isBaseOperational(henderson) : true, hIntel: getHendersonIntelView(henderson), remHours: Math.max(0, LUNGA_LANDING_ZONE.deadlineTurn - gameState.turn), status: gameState.landingStatus, landingTurn: gameState.landingTurn };
}
const canShipLaunchRecon = s => !!(s && s.hp > 0 && (s.fire || 0) < 25 && (isCarrierShip(s) ? s.subsystems.deck >= 30 : (s.subsystems.bridge >= 25 && s.subsystems.vital >= 20)));
function getFatigueTier(fat) {
  const f = Math.max(0, Math.min(100, Math.round(fat || 0)));
  if (f >= 75) return { label: '限界疲労', short: '限界', color: '#f87171', accMult: 0.72, visMult: 0.78, dcMult: 0.65 };
  if (f >= 45) return { label: '疲労蓄積', short: '疲労', color: '#fbbf24', accMult: 0.86, visMult: 0.88, dcMult: 0.82 };
  if (f >= 20) return { label: '軽度疲労', short: '軽疲', color: '#bae6fd', accMult: 0.96, visMult: 0.96, dcMult: 0.95 };
  return { label: '良好', short: '良好', color: '#34d399', accMult: 1.0, visMult: 1.0, dcMult: 1.0 };
}
function getTaskForceFatigueSummary(tf) {
  const alive = getAliveShips(tf); if (!alive.length) return { maxFatigue: 0, avgFatigue: 0, highCount: 0, critCount: 0, tier: getFatigueTier(0) };
  const fats = alive.map(s => Math.round(s.fatigue || 0)), avgFatigue = Math.round(fats.reduce((a, b) => a + b, 0) / fats.length);
  return { maxFatigue: Math.max(...fats), avgFatigue, highCount: fats.filter(f => f >= 45).length, critCount: fats.filter(f => f >= 75).length, tier: getFatigueTier(avgFatigue) };
}
function addShipFatigue(ship, delta) { if (ship && ship.hp > 0) ship.fatigue = Math.max(0, Math.min(100, Math.round(((ship.fatigue || 0) + delta) * 10) / 10)); }
function getShipEffectiveSpeed(ship) {
  if (ship.hp <= 0) return 0;
  const f = ship.fuel ?? 100; if (f <= 0) return 4;
  const spd = Math.max(4, Math.round(ship.maxSpeed * getShipPropulsionRatio(ship) * Math.max(0.3, 1 - ship.flooding * 0.006) * Math.max(0.5, 1 - ship.listAngle * 0.015)));
  return f <= 25 ? Math.min(spd, 22) : spd;
}
function getTaskForceSpeed(tf) {
  const alive = getAliveShips(tf); if (!alive.length) return 0; if (tf.inStandby) return 4;
  let minSpd = Math.min(...alive.map(getShipEffectiveSpeed));
  if (tf.formation === 'cruise') minSpd = Math.round(minSpd * 1.08);
  if (tf.formation === 'ring') minSpd = Math.round(minSpd * 0.94);
  if (alive.some(s => (s.fuel ?? 100) <= 25)) minSpd = Math.min(minSpd, alive.some(s => (s.fuel ?? 100) <= 0) ? 4 : 22);
  return Math.max(4, minSpd);
}
const isShipAmmoIncomplete = s => !!(s && s.hp > 0 && ((s.gunAmmo ?? s.maxGunAmmo ?? 16) < (s.maxGunAmmo ?? 16) || (s.torpedo && (s.torpedo.reloads || 0) < (s.torpedo.maxReloads || 0)) || (s.airMagazine && (s.airMagazine.torp < s.airMagazine.torpMax || s.airMagazine.bomb < s.airMagazine.bombMax)) || (s.aaMounts && s.aaMounts.some(m => (m.ammo ?? m.maxAmmo ?? 20) < (m.maxAmmo ?? 20)))));
function getTaskForceFuelSummary(tf) {
  const alive = getAliveShips(tf); if (!alive.length) return { minFuel: 0, avgFuel: 0, lowCount: 0, emptyCount: 0, shortlandDist: 999, canRefuelNow: false, canResupplyNow: false, needsResupply: false, refuelRate: 0, minAmmoPct: 100, lowAmmoCount: 0 };
  const fuels = alive.map(s => Math.round(s.fuel ?? 100)), minFuel = Math.min(...fuels), avgFuel = Math.round(fuels.reduce((a, b) => a + b, 0) / fuels.length);
  const sh = getBaseById('BASE_SHORTLAND'), shortlandDist = sh ? calcDist(tf.x, tf.y, sh.x, sh.y) : 999, refuelRate = sh ? (sh.hp >= 30 ? 25 : 10) : 0;
  const ammoPcts = alive.map(s => Math.round(((s.gunAmmo ?? s.maxGunAmmo ?? 16) / (s.maxGunAmmo || 16)) * 100));
  const needsResupply = minFuel < 100 || alive.some(isShipAmmoIncomplete), inShortland = tf.side === 'allied' && shortlandDist <= 15;
  return { minFuel, avgFuel, lowCount: fuels.filter(f => f <= 25).length, emptyCount: fuels.filter(f => f <= 0).length, shortlandDist, canRefuelNow: inShortland && minFuel < 100, canResupplyNow: inShortland && needsResupply, needsResupply, refuelRate, minAmmoPct: Math.min(...ammoPcts), lowAmmoCount: ammoPcts.filter(p => p <= 25).length };
}
function calcHourlyFuelBurn(ship, speedKt, moveRatio = 1) {
  if (!ship || ship.hp <= 0) return 0;
  const prof = FUEL_PROFILE_BY_TYPE[ship.type] || FUEL_PROFILE_BY_TYPE.CA;
  if (speedKt <= 0 || moveRatio <= 0) return Math.round(prof.cruiseBurn * 0.15 * 10) / 10;
  const hourlyRate = speedKt <= 6 ? prof.cruiseBurn * 0.35 : (speedKt <= 24 ? prof.cruiseBurn * (0.45 + 0.55 * (speedKt / 24)) : prof.cruiseBurn * (1 + (prof.highMult - 1) * Math.pow(Math.min(1.25, (speedKt - 24) / Math.max(4, ship.maxSpeed - 24)), 1.6)));
  const r = Math.max(0, Math.min(1, moveRatio));
  return Math.round((hourlyRate * r + (prof.cruiseBurn * 0.35) * (1 - r)) * 10) / 10;
}
const hasSharedRadar = tf => getAliveShips(tf).some(s => s.radar && s.subsystems.bridge > 35);
function getSearchlightCandidates(tf) { const prio = { DD: 1, CL: 2, CA: 3, AV: 4, BB: 5 }; return getAliveShips(tf).filter(s => s.type !== 'AP' && !isCarrierShip(s)).sort((a, b) => (prio[a.type] || 9) - (prio[b.type] || 9)); }
function resolveSearchlightShip(tf) { if ((tf.searchlightMode || 'auto') === 'off') return null; const cands = getSearchlightCandidates(tf); if (!cands.length) return null; return (tf.searchlightShipId && tf.searchlightShipId !== 'auto' && cands.find(s => s.id === tf.searchlightShipId)) || cands[0]; }
const setSearchlightMode = (tfId, mode) => { const tf = gameState.taskForces.find(t => t.id === tfId); if (tf) { tf.searchlightMode = mode; renderLeftPanel(); } };
const setSearchlightShip = (tfId, shipId) => { const tf = gameState.taskForces.find(t => t.id === tfId); if (tf) { tf.searchlightShipId = shipId; renderLeftPanel(); } };
const DECK_STATUS_META = { hangar: { label: '格納庫待機', short: '格納庫', risk: 0.04, color: '#34d399' }, converting: { label: '兵装換装中', short: '換装中', risk: 0.30, color: '#fbbf24' }, spotting: { label: '発艦準備中', short: '準備中', risk: 0.28, color: '#fbbf24' }, ready: { label: '発艦待機完了', short: '甲板待機', risk: 0.36, color: '#f87171' }, recovering: { label: '着艦収容中', short: '収容中', risk: 0.34, color: '#fb923c' } };
function orderCarrierOrdnance(tfId, newOrd) {
  const tf = gameState.taskForces.find(t => t.id === tfId); if (!tf) return;
  const cvs = getAliveShips(tf).filter(s => isCarrierShip(s) && s.subsystems.deck >= 40 && s.airGroup?.vt);
  if (!cvs.length) { showToast('艦攻搭載かつ飛行甲板稼働中の空母がありません'); return; }
  let changed = 0, alreadySet = 0, blockedByFire = 0, blockedByMag = 0, blockedByRec = 0; const changedNames = [], recNames = [];
  for (const cv of cvs) {
    if (cv.deckStatus === 'recovering') { blockedByRec++; recNames.push(cv.name); continue; }
    if ((cv.fire || 0) >= 25) { blockedByFire++; continue; }
    if ((newOrd === 'torpedo' && cv.airMagazine?.torp <= 0) || (newOrd === 'bomb' && cv.airMagazine?.bomb <= 0)) { blockedByMag++; continue; }
    if ((cv.vtOrdnance === newOrd && cv.deckStatus !== 'converting') || (cv.deckStatus === 'converting' && cv.targetOrdnance === newOrd)) { alreadySet++; continue; }
    cv.targetOrdnance = newOrd; cv.deckStatus = 'converting'; cv.deckTimer = 1; changed++; changedNames.push(cv.name);
  }
  if (!changed) {
    const ordLabel = newOrd === 'torpedo' ? '魚雷' : '爆弾';
    showToast(alreadySet > 0 && blockedByRec > 0 ? `すでに他空母は「${ordLabel}」に設定済みです（${recNames.join('・')}は着艦収容中のため待機）` : (alreadySet > 0 ? `すでに艦攻兵装は「${ordLabel}」に設定されています` : (blockedByRec > 0 ? '🛬 帰還攻撃隊の着艦収容作業中のため兵装換装を一時停止中（収容完了後に再開）' : (blockedByFire > 0 ? '🔥 火災発生中のため兵装換装を実施できません（消火を優先してください）' : (blockedByMag > 0 ? `📦 弾薬庫の航空${ordLabel}在庫が枯渇しているため換装できません` : `すでに艦攻兵装は「${ordLabel}」に設定されています`)))));
    return;
  }
  addLog('航空', `🔧 【兵装換装下令】${tf.name} の艦攻隊へ「${newOrd === 'torpedo' ? '航空魚雷（対艦雷撃）' : '800kg/800lb爆弾（爆撃）'}」への兵装換装を下令${blockedByRec > 0 ? `（${changedNames.join('・')}のみ実施／収容中空母は待機）` : ''}（完了まで1時間・格納庫作業中の誘爆に注意）。`);
  showToast(`${tf.name}: ${changedNames.join('・')} 艦攻兵装を「${newOrd === 'torpedo' ? '魚雷' : '爆弾'}」へ換装開始`); renderAll();
}
function orderCarrierDeckState(tfId, targetState) {
  const tf = gameState.taskForces.find(t => t.id === tfId); if (!tf) return;
  const cvs = getAliveShips(tf).filter(s => isCarrierShip(s) && s.subsystems.deck >= 40);
  if (!cvs.length) { showToast('飛行甲板が稼働中の空母がありません'); return; }
  if (targetState === 'ready') {
    if (!getTimeOfDayInfo(gameState.hour).canLaunch) { showToast('🌙 夜間（19:00〜04:00）は甲板発艦準備を行えません'); return; }
    let started = 0, blockedByFire = 0, blockedByRec = 0; const startedNames = [];
    for (const cv of cvs) { if (cv.deckStatus === 'recovering') { blockedByRec++; continue; } if ((cv.fire || 0) >= 25) { blockedByFire++; continue; } if (cv.deckStatus === 'hangar') { cv.deckStatus = 'spotting'; cv.deckTimer = 1; started++; startedNames.push(cv.name); } }
    if (!started) { showToast(blockedByRec > 0 ? '🛬 帰還攻撃隊の着艦収容作業中のため新規発艦準備を行えません（着艦デッキ開放優先）' : (blockedByFire > 0 ? '🔥 火災発生中のため発艦準備を行えません（消火優先）' : 'すでに発艦準備中・甲板待機完了、または兵装換装中です')); return; }
    addLog('航空', `🛫 【発艦準備下令】${tf.name} が攻撃隊を飛行甲板へ揚収・燃料弾薬搭載開始${blockedByRec > 0 ? `（非収容の${startedNames.join('・')}のみ輪番準備）` : ''}（完了まで1時間・甲板誘爆リスク上昇）。`);
    showToast(`${tf.name}: ${startedNames.join('・')} 甲板発艦準備を開始（次ターン発艦可）`);
  } else {
    let stowed = 0, blockedByRec = 0; const stowedNames = [];
    for (const cv of cvs) { if (cv.deckStatus === 'recovering') { blockedByRec++; continue; } if (['ready','spotting','converting'].includes(cv.deckStatus)) { cv.deckStatus = 'hangar'; cv.deckTimer = 0; cv.targetOrdnance = cv.vtOrdnance; stowed++; stowedNames.push(cv.name); } }
    if (!stowed) { showToast(blockedByRec > 0 ? '🛬 着艦収容作業中のため甲板操作を一時制限中（収容完了後に自動で格納庫へ移行します）' : 'すでに格納庫待機中です'); return; }
    addLog('航空', `🛡️ 【格納庫退避】${tf.name}（${stowedNames.join('・')}）が甲板作業を中止し攻撃隊を格納庫へ収容（甲板誘爆リスク低減）。`);
    showToast(`${tf.name}: ${stowedNames.join('・')} 攻撃隊を格納庫へ収容`);
  }
  renderAll();
}
function getCarrierEffectiveAirStrength(ship, capRatio = 0, isAntiBase = false) {
  if (!isCarrierShip(ship) || ship.hp <= 0 || !ship.airGroup) return { reservedCvReconCount: 0, reconDeduction: 0, rawReady: 0, effectivePool: 0, vfReady: 0, vbReady: 0, vtReady: 0, capPlanes: 0, escortVf: 0, strikeVb: 0, strikeVt: 0, maxStrikeLaunch: 0, deckOperational: false, deckReadyToLaunch: false, ammoLimited: false };
  const deckOperational = ship.subsystems.deck >= 40, deckReadyToLaunch = deckOperational && ship.deckStatus === 'ready', ag = ship.airGroup;
  let dedVf = 0, dedVb = 0, dedVt = 0, reservedCvReconCount = 0;
  for (const p of (ship.reconPlanes || [])) {
    const spec = RECON_CATALOG[p.type];
    if (spec?.cat === 'cv' && p.status !== 'standby' && p.status !== 'lost') {
      reservedCvReconCount++;
      const role = spec.cvRole || (ag.vt ? 'vt' : (ag.vb ? 'vb' : 'vf'));
      if (role === 'vf' && ag.vf) dedVf += CV_RECON_DEDUCTION_PER_PLANE; else if (role === 'vb' && ag.vb) dedVb += CV_RECON_DEDUCTION_PER_PLANE; else if (role === 'vt' && ag.vt) dedVt += CV_RECON_DEDUCTION_PER_PLANE; else if (ag.vt) dedVt += CV_RECON_DEDUCTION_PER_PLANE; else if (ag.vb) dedVb += CV_RECON_DEDUCTION_PER_PLANE;
    }
  }
  const vfReady = deckOperational && ag.vf ? Math.max(0, ag.vf.count - dedVf) : 0, vbReady = deckOperational && ag.vb ? Math.max(0, ag.vb.count - dedVb) : 0, vtReady = deckOperational && ag.vt ? Math.max(0, ag.vt.count - dedVt) : 0;
  ship.strikeReady = getAirGroupTotalCount(ag);
  const capPlanes = deckOperational ? Math.round(vfReady * (capRatio / 100)) : 0, availEscortVf = Math.max(0, vfReady - capPlanes);
  let strikeVb = deckOperational && vbReady > 0 ? Math.min(vbReady, Math.max(1, Math.round(vbReady * 0.85))) : 0, strikeVt = deckOperational && vtReady > 0 ? Math.min(vtReady, Math.max(1, Math.round(vtReady * 0.85))) : 0, ammoLimited = false;
  if (ship.airMagazine) {
    if (!isAntiBase && (ship.vtOrdnance || 'torpedo') === 'torpedo') {
      if (strikeVb > ship.airMagazine.bomb) { strikeVb = Math.max(0, ship.airMagazine.bomb); ammoLimited = true; }
      if (strikeVt > ship.airMagazine.torp) { strikeVt = Math.max(0, ship.airMagazine.torp); ammoLimited = true; }
    } else {
      const availBombs = Math.max(0, ship.airMagazine.bomb);
      if (strikeVb + strikeVt > availBombs) { ammoLimited = true; const cappedVb = Math.min(strikeVb, availBombs); strikeVt = Math.min(strikeVt, Math.max(0, availBombs - cappedVb)); strikeVb = cappedVb; }
    }
  }
  const totalBombers = strikeVb + strikeVt, escortVf = totalBombers > 0 ? Math.min(availEscortVf, Math.max(0, Math.round(availEscortVf * 0.85))) : 0;
  return { reservedCvReconCount, reconDeduction: reservedCvReconCount * CV_RECON_DEDUCTION_PER_PLANE, rawReady: ship.strikeReady, effectivePool: vfReady + vbReady + vtReady, vfReady, vbReady, vtReady, capPlanes, escortVf, strikeVb, strikeVt, maxStrikeLaunch: totalBombers > 0 ? (escortVf + totalBombers) : 0, deckOperational, deckReadyToLaunch, ammoLimited };
}
function getTaskForceCarrierSummary(tf, isAntiBase = false) {
  const cvs = getAliveShips(tf).filter(isCarrierShip), opCvs = cvs.filter(c => c.subsystems.deck >= 40);
  const sum = { cvCount: cvs.length, opCvCount: opCvs.length, readyCvCount: 0, hangarCvCount: 0, prepCvCount: 0, recoveringCvCount: 0, totalRaw: 0, totalDeduction: 0, totalEffective: 0, totalVf: 0, totalVb: 0, totalVt: 0, totalCap: 0, totalEscortVf: 0, totalStrikeVb: 0, totalStrikeVt: 0, totalStrike: 0, reservedCvRecon: 0, primaryDeckStatus: 'hangar', primaryOrdnance: 'torpedo', maxTimer: 0, totalTorpStock: 0, totalTorpMax: 0, totalBombStock: 0, totalBombMax: 0, ammoLimited: false };
  if (cvs.length > 0) { const opCv = opCvs.find(c => c.deckStatus === 'recovering') || opCvs[0] || cvs[0]; sum.primaryDeckStatus = opCv.deckStatus || 'hangar'; sum.primaryOrdnance = opCv.vtOrdnance || 'torpedo'; sum.maxTimer = Math.max(...cvs.map(c => c.deckTimer || 0)); }
  for (const cv of cvs) {
    const st = getCarrierEffectiveAirStrength(cv, tf.capRatio || 0, isAntiBase);
    if (st.deckReadyToLaunch) sum.readyCvCount++; else if (st.deckOperational) { if (cv.deckStatus === 'recovering') sum.recoveringCvCount++; else if (cv.deckStatus === 'hangar') sum.hangarCvCount++; else sum.prepCvCount++; }
    if (st.ammoLimited) sum.ammoLimited = true;
    if (cv.airMagazine) { sum.totalTorpStock += cv.airMagazine.torp; sum.totalTorpMax += cv.airMagazine.torpMax; sum.totalBombStock += cv.airMagazine.bomb; sum.totalBombMax += cv.airMagazine.bombMax; }
    sum.totalRaw += st.rawReady; sum.totalDeduction += st.reconDeduction; sum.totalEffective += st.effectivePool; sum.totalVf += st.vfReady; sum.totalVb += st.vbReady; sum.totalVt += st.vtReady; sum.totalCap += st.capPlanes; sum.totalEscortVf += st.escortVf; sum.totalStrikeVb += st.strikeVb; sum.totalStrikeVt += st.strikeVt; sum.totalStrike += st.maxStrikeLaunch; sum.reservedCvRecon += st.reservedCvReconCount;
  }
  return sum;
}
function applyPermanentCvReconLoss(ship, planeType, lostCount = 1) {
  if (!isCarrierShip(ship) || lostCount <= 0 || !ship.airGroup) return;
  const spec = RECON_CATALOG[planeType]; if (!spec || spec.cat !== 'cv') return;
  const ag = ship.airGroup, role = spec.cvRole || (ag.vt ? 'vt' : (ag.vb ? 'vb' : 'vf')), slot = ag[role] || ag.vt || ag.vb || ag.vf; if (!slot) return;
  const dec = lostCount * CV_RECON_DEDUCTION_PER_PLANE;
  slot.max = Math.max(0, slot.max - dec); slot.count = Math.min(slot.max, Math.max(0, slot.count - dec));
  ship.strikeMax = getAirGroupTotalMax(ag); ship.strikeReady = getAirGroupTotalCount(ag);
}
function countReconList(planes, deadShip = false) {
  const c = { standby: 0, delayed: 0, flying: 0, shadowing: 0, maint: 0, lost: 0 };
  for (const p of (planes || [])) { if (deadShip && p.status !== 'flying' && p.status !== 'shadowing') c.lost++; else if (p.status in c) c[p.status]++; else c.lost++; }
  return c;
}
const getBaseReconCounts = base => countReconList(base?.reconPlanes, false);
function getTaskForceReconCounts(tf) { const c = { standby: 0, delayed: 0, flying: 0, shadowing: 0, maint: 0, lost: 0 }; for (const s of tf.ships) { const sc = countReconList(s.reconPlanes, s.hp <= 0); for (const k of Object.keys(c)) c[k] += sc[k]; } return c; }
function getAllAlliedReconCounts() {
  const tot = { standby: 0, delayed: 0, flying: 0, shadowing: 0, maint: 0 };
  for (const tf of getActiveTaskForces('allied')) { const c = getTaskForceReconCounts(tf); for (const k of Object.keys(tot)) tot[k] += c[k]; }
  for (const b of getAllBases().filter(b => b.side === 'allied' && b.reconPlanes?.length)) { const c = getBaseReconCounts(b); for (const k of Object.keys(tot)) tot[k] += c[k]; }
  return tot;
}
function setTaskForceWaypoint(tf, wx, wy) {
  const landHit = isPointOnLand(wx, wy), seaPt = findNearestSeaPoint(wx, wy);
  tf.waypoint = { x: seaPt.x, y: seaPt.y }; tf.detourWaypoint = null;
  const blockedIsl = getNavBlockedIsland(tf.x, tf.y, tf.waypoint.x, tf.waypoint.y);
  if (blockedIsl) tf.detourWaypoint = findIslandDetourPoint(tf.x, tf.y, tf.waypoint.x, tf.waypoint.y, blockedIsl);
  const navTarget = tf.detourWaypoint || tf.waypoint;
  tf.heading = Math.round(calcBearing(tf.x, tf.y, navTarget.x, navTarget.y));
  if (tf.reconPlan && tf.reconPlan.bearingMode === 'heading') tf.reconPlan.manualBearing = tf.heading;
  if (tf.inStandby) tf.inStandby = false;
  showToast(landHit && seaPt.adjusted ? `⚠️ ${landHit.name}の陸上指定のため最寄り沖合(${seaPt.x},${seaPt.y})へ補正しました` : (tf.detourWaypoint && blockedIsl ? `${tf.name}: ${blockedIsl.name}を迂回する変針点を自動設定（針路 ${tf.heading}°）` : `${tf.name}: 針路 ${tf.heading}° へ変針・目標点設定`));
}
function setArriveAction(tfId, action) { const tf = gameState.taskForces.find(t => t.id === tfId); if (!tf) return; tf.arriveAction = action; if (action === 'continue' && tf.inStandby) { tf.inStandby = false; showToast(`${tf.name}: 待機解除・針路維持で増速続行`); } renderLeftPanel(); scheduleDrawMap(); }
function syncReconMissionOwners() {
  for (const m of gameState.activeReconMissions) { const r = resolveMotherFleet(m); if (r.tf) m.tfId = r.tf.id; }
  for (const dq of gameState.delayedReconQueue) { const r = resolveMotherFleet(dq); if (r.tf) dq.tfId = r.tf.id; }
  for (const sm of gameState.activeStrikeMissions) if (sm.originType === 'tf') { const orig = resolveStrikeOriginTf(sm); if (orig.tf) { sm.originId = orig.tf.id; sm.originName = orig.tf.name; } }
}
function detachShip(tfId, shipId) {
  const tf = gameState.taskForces.find(t => t.id === tfId); if (!tf || getAliveShips(tf).length <= 1) { showToast('単艦艦隊からはこれ以上分離できません'); return; }
  const idx = tf.ships.findIndex(s => s.id === shipId); if (idx === -1) return;
  const [ship] = tf.ships.splice(idx, 1), newId = 'TF_DET_' + Date.now().toString().slice(-4), detPos = findNearestSeaPoint(tf.x + 8, tf.y + 8);
  const transferStrike = isCarrierShip(ship) && !getAliveShips(tf).some(isCarrierShip), inheritedTargetId = transferStrike ? tf.strikeTargetId : null, inheritedLaunchTurn = transferStrike ? tf.strikeLaunchTurn : 0;
  if (!getAliveShips(tf).some(isCarrierShip)) { tf.strikeTargetId = null; tf.strikeLaunchTurn = 0; }
  gameState.taskForces.push({ id: newId, side: tf.side, name: `${ship.name}分遣隊`, shortName: ship.name, x: detPos.x, y: detPos.y, heading: tf.heading, waypoint: null, detourWaypoint: null, arriveAction: 'standby', inStandby: false, formation: 'cruise', capRatio: isCarrierShip(ship) ? (tf.capRatio ?? 30) : 0, searchlightMode: 'auto', searchlightShipId: 'auto', strikeTargetId: inheritedTargetId, strikeLaunchTurn: inheritedLaunchTurn, retreated: false, retreatZoneName: null, reconPlan: { open: false, category: 'float_first', planesPerLine: 1, bearingMode: 'heading', manualBearing: tf.heading, fanAngle: 90, radiusNm: 150, lines: 2, shadowOnDetect: true }, ships: [ship] });
  syncReconMissionOwners(); gameState.selectedTfId = newId; addLog('司令', `${tf.name}より ${ship.name} を分離し「${ship.name}分遣隊」を編成${inheritedTargetId ? '（航空攻撃目標を引き継ぎ）' : ''}。`); showToast(`${ship.name}を分離編成しました`); renderAll();
}
const findMergeCandidate = tf => getActiveTaskForces(tf.side).find(o => o.id !== tf.id && calcDist(tf.x, tf.y, o.x, o.y) <= 15);
function mergeTaskForces(sourceId, targetId) {
  const src = gameState.taskForces.find(t => t.id === sourceId), dst = gameState.taskForces.find(t => t.id === targetId); if (!src || !dst) return;
  if (src.strikeTargetId && !dst.strikeTargetId) { dst.strikeTargetId = src.strikeTargetId; dst.strikeLaunchTurn = src.strikeLaunchTurn; }
  dst.ships.push(...src.ships); syncReconMissionOwners();
  gameState.taskForces = gameState.taskForces.filter(t => t.id !== src.id); gameState.selectedTfId = dst.id;
  addLog('司令', `${src.name} が ${dst.name} へ合流完了。`); showToast(`${dst.name}へ合流しました`); renderAll();
}
function resolveMotherFleet(mission) {
  if (mission.originType === 'base' || mission.baseId) {
    const base = getBaseById(mission.baseId || mission.tfId), plane = base ? (base.reconPlanes || []).find(p => p.id === (mission.squadronId || mission.planeId)) || null : null;
    const wingPlane = (base && mission.wingSlotId) ? (base.reconPlanes || []).find(p => p.id === mission.wingSlotId) || null : null, hasWingman = !!(mission.wingSlotId && wingPlane && wingPlane.status !== 'lost');
    return { tf: null, base, ship: null, plane, isAlive: !!(base && base.hp > 0), wingTf: null, wingBase: base, wingShip: null, wingPlane, hasWingman, activeCount: (plane && plane.status !== 'lost' ? 1 : 0) + (hasWingman ? 1 : 0) };
  }
  const findSlot = (shipId, slotId) => { for (const tf of gameState.taskForces) { if (tf.retreated) continue; const ship = tf.ships.find(s => s.id === shipId); if (ship) return { tf, ship, plane: (ship.reconPlanes || []).find(p => p.id === slotId) || null }; } return { tf: null, ship: null, plane: null }; };
  const p = findSlot(mission.motherShipId || mission.shipId, mission.squadronId || mission.planeId), w = mission.wingSlotId ? findSlot(mission.wingShipId || mission.motherShipId || mission.shipId, mission.wingSlotId) : { tf: null, ship: null, plane: null };
  const hasWingman = !!(mission.wingSlotId && w.plane && w.plane.status !== 'lost');
  return { tf: p.tf, base: null, ship: p.ship, plane: p.plane, isAlive: !!(p.ship && p.ship.hp > 0), wingTf: w.tf, wingBase: null, wingShip: w.ship, wingPlane: w.plane, hasWingman, activeCount: (p.plane && p.plane.status !== 'lost' ? 1 : 0) + (hasWingman ? 1 : 0) };
}
const getMissionUnitCount = m => (m && m.wingSlotId && !m.wingLost) ? 2 : 1;
function pairUsableReconUnits(pool, requestedLines, ppl) {
  const effectiveLines = Math.min(requestedLines, Math.floor(pool.length / ppl)), usableUnits = [];
  for (let i = 0; i < effectiveLines; i++) {
    const lead = pool[i * ppl], wing = ppl === 2 ? pool[i * ppl + 1] : null;
    usableUnits.push({ lead, wing, count: wing ? 2 : 1, cruiseKt: wing ? Math.min(lead.spec.cruiseKt, wing.spec.cruiseKt) : lead.spec.cruiseKt, maxRangeNm: wing ? Math.min(lead.spec.maxRangeNm, wing.spec.maxRangeNm) : lead.spec.maxRangeNm, visWidthNm: wing ? Math.round(((lead.spec.visWidthNm + wing.spec.visWidthNm) * 0.5) * 1.2) : lead.spec.visWidthNm, radar: !!(lead.spec.radar || (wing && wing.spec.radar)) });
  }
  return { usableUnits, effectiveLines, usedItems: pool.slice(0, effectiveLines * ppl) };
}
function evaluateReconPlanPool(tf) {
  const plan = tf.reconPlan, standbyList = [], ppl = plan.planesPerLine === 2 ? 2 : 1; let fireBlockedCount = 0;
  for (const s of getAliveShips(tf)) {
    const planes = (s.reconPlanes || []).filter(p => p.status === 'standby'); if (!planes.length) continue;
    if (!canShipLaunchRecon(s)) { if ((s.fire || 0) >= 25) fireBlockedCount += planes.length; continue; }
    for (const p of planes) standbyList.push({ plane: p, ship: s, spec: RECON_CATALOG[p.type] });
  }
  const pool = plan.category === 'float_first' ? [...standbyList.filter(i => i.spec.cat === 'float'), ...standbyList.filter(i => i.spec.cat === 'cv')] : [...standbyList].sort((a, b) => b.spec.cruiseKt - a.spec.cruiseKt);
  const { usableUnits, effectiveLines, usedItems } = pairUsableReconUnits(pool, plan.lines, ppl), plannedCvCount = usedItems.filter(i => i.spec.cat === 'cv').length;
  return { usableUnits, totalStandby: pool.length, fireBlockedCount, planesPerLine: ppl, totalPlannedPlanes: effectiveLines * ppl, requestedLines: plan.lines, effectiveLines, clamped: effectiveLines < plan.lines, plannedFloatCount: usedItems.length - plannedCvCount, plannedCvCount, plannedCvDeduction: plannedCvCount * CV_RECON_DEDUCTION_PER_PLANE };
}
function getEffectiveReconVisWidth(tf) {
  const tod = getTimeOfDayInfo(gameState.hour), poolInfo = evaluateReconPlanPool(tf), fatMult = getTaskForceFatigueSummary(tf).tier.visMult;
  const baseVis = poolInfo.usableUnits.length > 0 ? poolInfo.usableUnits.reduce((acc, u) => acc + u.visWidthNm, 0) / poolInfo.usableUnits.length : Math.round(26 * (poolInfo.planesPerLine === 2 ? 1.20 : 1.0));
  return Math.round(baseVis * tod.visFactor * (tod.isDawn ? 1.15 : 1.0) * (hasSharedRadar(tf) ? 1.1 : 1.0) * fatMult * 10) / 10;
}
function calcReconCoverageMetrics(tf) {
  const plan = tf.reconPlan, lines = evaluateReconPlanPool(tf).effectiveLines, visWidth = getEffectiveReconVisWidth(tf), r = plan.radiusNm, fanRad = degToRad(plan.fanAngle);
  if (lines <= 0) return { coveragePct: 0, maxBlindSpotNm: r, badge: '死角大', badgeColor: '#f87171', visWidth };
  const arcTip = r * fanRad, coveragePct = Math.min(100, Math.round((0.35 + 0.65 * (Math.min(arcTip, lines * (visWidth * 2.05)) / Math.max(1, arcTip))) * 100));
  const gapStartR = lines === 1 ? visWidth : (2 * visWidth) / Math.max(0.05, fanRad / (lines - 1)), maxBlindSpotNm = gapStartR < r ? Math.round(r - gapStartR) : 0;
  let badge = '標準', badgeColor = '#fbbf24';
  if (coveragePct >= 85 && maxBlindSpotNm <= 25) { badge = '濃密'; badgeColor = '#34d399'; } else if (coveragePct < 60 || maxBlindSpotNm >= 75) { badge = '死角大'; badgeColor = '#f87171'; }
  return { coveragePct, maxBlindSpotNm, badge, badgeColor, visWidth };
}
function buildFanRays(originX, originY, centerBearing, fan, r, lines, usableUnits) {
  const rays = [];
  if (lines > 0) {
    const startDeg = lines === 1 ? centerBearing : centerBearing - fan / 2, stepDeg = lines === 1 ? 0 : fan / (lines - 1);
    for (let i = 0; i < lines; i++) {
      const b1 = normalizeDeg(startDeg + stepDeg * i), b2 = normalizeDeg(b1 + (i % 2 === 0 ? 1 : -1) * Math.min(14, fan / (lines + 1))), v1 = bearingToVec(b1), v2 = bearingToVec(b2);
      rays.push({ lineIndex: i, lineNo: i + 1, bearing: Math.round(b1), points: [{ x: originX, y: originY }, { x: originX + v1.dx * r, y: originY + v1.dy * r }, { x: originX + v2.dx * r, y: originY + v2.dy * r }, { x: originX, y: originY }], unitInfo: usableUnits[i] || null });
    }
  }
  return rays;
}
function generateWedgeReconRoutes(tf) {
  const plan = tf.reconPlan, poolInfo = evaluateReconPlanPool(tf), lines = poolInfo.effectiveLines, centerBearing = plan.bearingMode === 'heading' ? tf.heading : plan.manualBearing, r = plan.radiusNm, fan = plan.fanAngle, visWidth = getEffectiveReconVisWidth(tf);
  const rays = buildFanRays(tf.x, tf.y, centerBearing, fan, r, lines, poolInfo.usableUnits), blindZones = [];
  if (lines >= 2) {
    const startDeg = centerBearing - fan / 2, stepDeg = fan / (lines - 1), gapStartR = (2 * visWidth) / Math.max(0.05, degToRad(stepDeg));
    if (gapStartR < r * 0.92) {
      for (let i = 0; i < lines - 1; i++) {
        const bA = normalizeDeg(startDeg + stepDeg * i), bB = normalizeDeg(startDeg + stepDeg * (i + 1)), halfSpread = radToDeg(Math.atan2(visWidth, r)) * 0.85;
        const vMid = bearingToVec(normalizeDeg(bA + stepDeg * 0.5)), vA = bearingToVec(normalizeDeg(bA + halfSpread)), vB = bearingToVec(normalizeDeg(bB - halfSpread));
        const apex = { x: tf.x + vMid.dx * gapStartR, y: tf.y + vMid.dy * gapStartR }, outerA = { x: tf.x + vA.dx * r, y: tf.y + vA.dy * r }, outerB = { x: tf.x + vB.dx * r, y: tf.y + vB.dy * r };
        blindZones.push({ poly: [apex, outerA, outerB], labelPos: { x: (apex.x + outerA.x + outerB.x) / 3, y: (apex.y + outerA.y + outerB.y) / 3 } });
      }
    }
  }
  return { centerBearing, fan, radiusNm: r, visWidth, rays, blindZones, poolInfo };
}
function applyReconPreset(tfId, presetKey) {
  const tf = gameState.taskForces.find(t => t.id === tfId); if (!tf) return;
  const p = tf.reconPlan;
  if (presetKey === 'standard') { Object.assign(p, { category: 'float_first', planesPerLine: 1, bearingMode: 'heading', manualBearing: tf.heading, fanAngle: 90, radiusNm: 200, lines: 4 }); showToast('プリセット適用: 前面標準（水偵優先・単機・扇角90°・200nm）'); }
  else if (presetKey === 'wide') { Object.assign(p, { category: 'cv_mixed', planesPerLine: 1, bearingMode: 'heading', manualBearing: tf.heading, fanAngle: 120, radiusNm: 250, lines: 6 }); showToast('プリセット適用: 広域警戒（空母機併用・単機・扇角120°・250nm）'); }
  else if (presetKey === 'lkp') {
    const list = Object.values(gameState.contacts).sort((a, b) => b.lastSeenTurn - a.lastSeenTurn);
    if (list.length > 0) { const brg = Math.round(calcBearing(tf.x, tf.y, list[0].lkpX, list[0].lkpY)), dist = calcDist(tf.x, tf.y, list[0].lkpX, list[0].lkpY); Object.assign(p, { planesPerLine: 2, bearingMode: 'manual', manualBearing: brg, fanAngle: 60, radiusNm: dist > 200 ? 250 : (dist > 150 ? 200 : 150), lines: 2 }); showToast(`プリセット適用: 最終位置集中（2機ペア・方位${brg}°・扇角60°）`); }
    else { Object.assign(p, { planesPerLine: 2, bearingMode: 'manual', fanAngle: 60, radiusNm: 150, lines: 2 }); showToast('プリセット適用: 最終位置集中（2機ペア・現在手動方位で設定）'); }
  }
  renderLeftPanel(); scheduleDrawMap();
}
function buildReconMissionObj(tf, unitInfo, ray, shadowOnDetect, isDawnLaunch = false) {
  const { lead, wing, cruiseKt, maxRangeNm, visWidthNm, radar } = unitInfo, relPts = ray.points.map(pt => ({ dx: pt.x - ray.points[0].x, dy: pt.y - ray.points[0].y }));
  return { id: 'RM_' + lead.plane.id + '_' + gameState.turn, lineNo: ray.lineNo, bearing: ray.bearing, tfId: tf.id, motherShipId: lead.ship.id, squadronId: lead.plane.id, shipId: lead.ship.id, planeId: lead.plane.id, wingShipId: wing ? wing.ship.id : null, wingSlotId: wing ? wing.plane.id : null, wingLost: false, planeType: lead.plane.type, wingPlaneType: wing ? wing.plane.type : null, cruiseKt, maxRangeNm, maxEnduranceHours: Math.round((maxRangeNm / cruiseKt) * 100) / 100, elapsedHours: 0, hasRadar: !!radar, baseVisWidth: visWidthNm, relPts, route: relPts.map(rp => ({ x: tf.x + rp.dx, y: tf.y + rp.dy })), legIndex: 0, pos: { x: tf.x, y: tf.y }, prevPos: { x: tf.x, y: tf.y }, heading: ray.bearing, trail: [{ x: tf.x, y: tf.y }], launchTurn: gameState.turn, launchHour: gameState.hour, isDawnLaunch, flownDistNm: 0, shadowOnDetect, mode: 'patrol', shadowTargetId: null, shadowTurns: 0, bingoRtb: false };
}
function dispatchReconMission(tfId) {
  const tod = getTimeOfDayInfo(gameState.hour); if (!tod.canLaunch) { showToast('🌙 夜間（19:00〜04:00）は索敵機の発艦が制限されています（05:00黎明まで待機）'); return; }
  const tf = gameState.taskForces.find(t => t.id === tfId); if (!tf) return;
  const wedge = generateWedgeReconRoutes(tf);
  if (!wedge.rays.length) { showToast(wedge.poolInfo.fireBlockedCount > 0 ? '🔥 火災発生中の艦艇からは索敵機を発艦できません（消火を優先してください）' : (tf.reconPlan.planesPerLine === 2 ? '2機ペア編成に必要な待機索敵機（2機以上）がありません' : '発進可能な待機索敵機がありません')); return; }
  const shadowOnDetect = tf.reconPlan.shadowOnDetect !== false, isDawnLaunch = (gameState.hour === 5);
  let launchedLines = 0, launchedPlanes = 0, delayedCount = 0, cvLaunched = 0, floatLaunched = 0; const delayedMsgs = [];
  for (const ray of wedge.rays) {
    if (!ray.unitInfo) continue; const u = ray.unitInfo;
    if (u.lead.spec.cat === 'cv') cvLaunched++; else floatLaunched++;
    if (u.wing) { if (u.wing.spec.cat === 'cv') cvLaunched++; else floatLaunched++; }
    if (wedge.rays.length >= 2 && delayedCount === 0 && Math.random() < 0.16) {
      u.lead.plane.status = 'delayed'; if (u.wing) u.wing.plane.status = 'delayed'; delayedCount++;
      const reason = u.lead.spec.cat === 'float' ? 'カタパルト射出機不調' : '発動機始動不良・整備点検';
      gameState.delayedReconQueue.push({ lineNo: ray.lineNo, bearing: ray.bearing, tfId: tf.id, motherShipId: u.lead.ship.id, squadronId: u.lead.plane.id, wingShipId: u.wing ? u.wing.ship.id : null, wingSlotId: u.wing ? u.wing.plane.id : null, planeType: u.lead.plane.type, unitCount: u.count, reason, shadowOnDetect, relPts: ray.points.map(pt => ({ dx: pt.x - ray.points[0].x, dy: pt.y - ray.points[0].y })) });
      delayedMsgs.push(`第${ray.lineNo}索敵線(${u.count === 2 ? '2機ペア・' : ''}${u.lead.ship.name}/${reason})`);
    } else { u.lead.plane.status = 'flying'; if (u.wing) u.wing.plane.status = 'flying'; launchedLines++; launchedPlanes += u.count; gameState.activeReconMissions.push(buildReconMissionObj(tf, u, ray, shadowOnDetect, isDawnLaunch)); }
  }
  if (launchedPlanes > 0) addLog('索敵', `${isDawnLaunch ? '【黎明索敵発令】日の出06:00に遠距離海域へ進出！ ' : ''}${tf.name} より ${wedge.poolInfo.planesPerLine === 2 ? `2機ペア×${launchedLines}線（計${launchedPlanes}機）` : `単機×${launchedLines}線（計${launchedPlanes}機）`}発艦${cvLaunched > 0 ? `（水偵${floatLaunched}・空母機${cvLaunched}／空母艦攻枠-${cvLaunched}機使用）` : `（水偵${floatLaunched}機のみ／艦上索敵機温存）`}（方位${wedge.centerBearing}° / 扇角${wedge.fan}° / ${wedge.radiusNm}nm）。`);
  if (delayedCount > 0) { addLog('索敵', `【発艦遅延】${tf.name} の ${delayedMsgs.join('、')} は機材トラブルのため1時間遅れで発艦予定。`); showToast(`${tf.name}: ${launchedPlanes}機発艦（第${gameState.delayedReconQueue[gameState.delayedReconQueue.length - 1].lineNo}線 1h発艦遅延）`); }
  else showToast(isDawnLaunch ? `🌅 黎明索敵発令！${tf.name} ${launchedPlanes}機発艦` : `${tf.name}: 索敵機 ${launchedPlanes}機発艦！`);
  tf.reconPlan.open = false; if (gameState.leftSubtab === 'recon') { gameState.leftSubtab = 'all'; ['all', 'recon', 'fleet'].forEach(k => document.getElementById(`subtab-${k}`)?.classList.toggle('active', k === 'all')); }
  updateModeHintBanner(); renderAll();
}
function recallReconMissions(tfId) {
  const missions = gameState.activeReconMissions.filter(m => m.originType !== 'base' && (resolveMotherFleet(m).tf?.id || m.tfId) === tfId && (m.mode === 'shadow' || m.legIndex < 2));
  const delayedItems = gameState.delayedReconQueue.filter(dq => dq.originType !== 'base' && (resolveMotherFleet(dq).tf?.id || dq.tfId) === tfId);
  if (!missions.length && !delayedItems.length) { showToast('現在進出・横行・触接中または発艦待機中の索敵機はありません'); return; }
  let totalRecalledPlanes = 0;
  for (const m of missions) { totalRecalledPlanes += getMissionUnitCount(m); if (m.mode === 'shadow') releaseMissionToReturn(m, null, false); else { m.mode = 'rtb'; m.legIndex = 2; } }
  if (delayedItems.length > 0) {
    for (const dq of delayedItems) { const r = resolveMotherFleet(dq); if (r.plane && r.plane.status === 'delayed') { r.plane.status = 'standby'; totalRecalledPlanes++; } if (r.wingPlane && r.wingPlane.status === 'delayed') { r.wingPlane.status = 'standby'; totalRecalledPlanes++; } }
    gameState.delayedReconQueue = gameState.delayedReconQueue.filter(dq => dq.originType === 'base' || (resolveMotherFleet(dq).tf?.id || dq.tfId) !== tfId);
  }
  const tf = gameState.taskForces.find(t => t.id === tfId); addLog('索敵', `${tf ? tf.name : ''} 所属の索敵機 ${totalRecalledPlanes}機に帰投・発艦中止命令を発令。`); showToast(`索敵機 ${totalRecalledPlanes}機に帰投・中止命令`); renderAll();
}

// === [BASE RECON PLANNER & DISPATCH] ===
function evaluateBaseReconPool(base) {
  const plan = base?.reconPlan; if (!base || !plan) return { usableUnits: [], totalStandby: 0, planesPerLine: 1, totalPlannedPlanes: 0, requestedLines: 0, effectiveLines: 0, clamped: false, plannedTypesText: '' };
  const ppl = plan.planesPerLine === 2 ? 2 : 1, cat = plan.category || 'flying_boat_first', reqRoundTripNm = (plan.radiusNm || 150) * 2.15;
  const standbyList = (base.reconPlanes || []).filter(p => p.status === 'standby').map(p => ({ plane: p, spec: RECON_CATALOG[p.type] })).sort((a, b) => {
    const aFit = a.spec.maxRangeNm >= reqRoundTripNm ? 1 : 0, bFit = b.spec.maxRangeNm >= reqRoundTripNm ? 1 : 0;
    if (aFit !== bFit) return bFit - aFit;
    return cat === 'seaplane_first' ? (a.spec.maxRangeNm - b.spec.maxRangeNm) : (b.spec.maxRangeNm - a.spec.maxRangeNm);
  });
  const { usableUnits, effectiveLines, usedItems } = pairUsableReconUnits(standbyList, plan.lines, ppl), typeCounts = {};
  for (const it of usedItems) typeCounts[it.plane.type] = (typeCounts[it.plane.type] || 0) + 1;
  return { usableUnits, totalStandby: standbyList.length, planesPerLine: ppl, totalPlannedPlanes: effectiveLines * ppl, requestedLines: plan.lines, effectiveLines, clamped: effectiveLines < plan.lines, plannedTypesText: Object.entries(typeCounts).map(([t, n]) => `${t}×${n}`).join('・') };
}
function generateBaseWedgeReconRoutes(base) {
  const plan = base.reconPlan, poolInfo = evaluateBaseReconPool(base), lines = poolInfo.effectiveLines, tod = getTimeOfDayInfo(gameState.hour);
  const baseVis = poolInfo.usableUnits.length > 0 ? poolInfo.usableUnits.reduce((acc, u) => acc + u.visWidthNm, 0) / poolInfo.usableUnits.length : 26;
  const visWidth = Math.round(baseVis * tod.visFactor * (tod.isDawn ? 1.15 : 1.0) * 10) / 10;
  return { centerBearing: plan.manualBearing, fan: plan.fanAngle, radiusNm: plan.radiusNm, visWidth, rays: buildFanRays(base.x, base.y, plan.manualBearing, plan.fanAngle, plan.radiusNm, lines, poolInfo.usableUnits), poolInfo };
}
function toggleBaseReconOpen() { gameState.baseReconOpen = !gameState.baseReconOpen; updateModeHintBanner(); renderRightPanel(); scheduleDrawMap(); }
function selectReconBase(baseId) { gameState.selectedReconBaseId = baseId; gameState.baseReconOpen = true; const rightEl = document.getElementById('right-panel'); if (rightEl?.classList.contains('collapsed')) { rightEl.classList.remove('collapsed'); setTimeout(resizeCanvas, 200); } updateModeHintBanner(); renderRightPanel(); scheduleDrawMap(); }
function updateBaseReconPlan(baseId, k, v) { const b = getBaseById(baseId); if (b?.reconPlan) { b.reconPlan[k] = v; gameState.baseReconOpen = true; updateModeHintBanner(); renderRightPanel(); scheduleDrawMap(); } }
function onBaseBearingSliderInput(baseId, v) { const b = getBaseById(baseId); if (b?.reconPlan) { gameState.baseReconOpen = true; b.reconPlan.manualBearing = Number(v); const lbl = document.getElementById(`base-bearing-val-${baseId}`); if (lbl) lbl.textContent = `${v}°`; scheduleDrawMap(); } }
function onBaseBearingSliderCommit(baseId, v) { const b = getBaseById(baseId); if (b?.reconPlan) { gameState.baseReconOpen = true; b.reconPlan.manualBearing = Number(v); updateModeHintBanner(); renderRightPanel(); scheduleDrawMap(); } }
function aimBaseReconAtHenderson(baseId) {
  const b = getBaseById(baseId), h = getBaseById('BASE_HENDERSON'); if (!b?.reconPlan || !h) return;
  const brg = Math.round(calcBearing(b.x, b.y, h.x, h.y)), dist = calcDist(b.x, b.y, h.x, h.y), radChoices = b.id === 'BASE_SHORTLAND' ? [150, 240, 320, 420] : [120, 150, 200];
  const bestRad = radChoices.find(r => r >= dist + 15) || radChoices[radChoices.length - 1];
  Object.assign(b.reconPlan, { manualBearing: brg, fanAngle: 60, radiusNm: bestRad, lines: Math.min(b.reconPlan.lines || 2, 2) });
  gameState.baseReconOpen = true; showToast(`${b.shortName}: 針路${brg}°・距離${bestRad}nm（ヘンダーソン飛行場方面）へ設定`); updateModeHintBanner(); renderRightPanel(); scheduleDrawMap();
}
function dispatchBaseReconMission(baseId) {
  const tod = getTimeOfDayInfo(gameState.hour); if (!tod.canLaunch) { showToast('🌙 夜間（19:00〜04:00）は基地索敵機の発進が制限されています'); return; }
  const base = getBaseById(baseId); if (!base?.reconPlan) return;
  const wedge = generateBaseWedgeReconRoutes(base); if (!wedge.rays.length) { showToast('発進可能な待機索敵機がありません'); return; }
  const shadowOnDetect = base.reconPlan.shadowOnDetect !== false, isDawnLaunch = (gameState.hour === 5); let launchedLines = 0, launchedPlanes = 0;
  for (const ray of wedge.rays) {
    if (!ray.unitInfo) continue; const u = ray.unitInfo; u.lead.plane.status = 'flying'; if (u.wing) u.wing.plane.status = 'flying'; launchedLines++; launchedPlanes += u.count;
    const relPts = ray.points.map(pt => ({ dx: pt.x - base.x, dy: pt.y - base.y }));
    gameState.activeReconMissions.push({ id: 'RM_' + u.lead.plane.id + '_' + gameState.turn, lineNo: ray.lineNo, bearing: ray.bearing, originType: 'base', baseId: base.id, baseShortName: base.shortName, tfId: base.id, motherShipId: null, squadronId: u.lead.plane.id, shipId: null, planeId: u.lead.plane.id, wingShipId: null, wingSlotId: u.wing ? u.wing.plane.id : null, wingLost: false, planeType: u.lead.plane.type, wingPlaneType: u.wing ? u.wing.plane.type : null, cruiseKt: u.cruiseKt, maxRangeNm: u.maxRangeNm, maxEnduranceHours: Math.round((u.maxRangeNm / u.cruiseKt) * 100) / 100, elapsedHours: 0, hasRadar: !!u.radar, baseVisWidth: u.visWidthNm, relPts, route: ray.points.map(pt => ({ x: pt.x, y: pt.y })), legIndex: 0, pos: { x: base.x, y: base.y }, prevPos: { x: base.x, y: base.y }, heading: ray.bearing, trail: [{ x: base.x, y: base.y }], launchTurn: gameState.turn, launchHour: gameState.hour, isDawnLaunch, flownDistNm: 0, shadowOnDetect, mode: 'patrol', shadowTargetId: null, shadowTurns: 0, bingoRtb: false });
  }
  addLog('索敵', `${isDawnLaunch ? '【黎明基地索敵】' : '🛫【基地索敵発令】'}${base.name}より ${wedge.poolInfo.planesPerLine === 2 ? `2機ペア×${launchedLines}線（計${launchedPlanes}機）` : `単機×${launchedLines}線（計${launchedPlanes}機）`}${wedge.poolInfo.plannedTypesText ? `［${wedge.poolInfo.plannedTypesText}］` : ''}発進（方位${wedge.centerBearing}° / 扇角${wedge.fan}° / 進出${wedge.radiusNm}nm）。`);
  showToast(`${base.shortName}: 基地索敵機 ${launchedPlanes}機発進！`); gameState.baseReconOpen = false; updateModeHintBanner(); renderAll();
}
function recallBaseReconMissions(baseId) {
  const missions = gameState.activeReconMissions.filter(m => m.originType === 'base' && m.baseId === baseId && (m.mode === 'shadow' || m.legIndex < 2));
  if (!missions.length) { showToast('現在進出・横行・触接中の基地索敵機はありません'); return; }
  let tot = 0; for (const m of missions) { tot += getMissionUnitCount(m); if (m.mode === 'shadow') releaseMissionToReturn(m, null, false); else { m.mode = 'rtb'; m.legIndex = 2; } }
  const base = getBaseById(baseId); addLog('索敵', `${base ? base.name : ''} 所属の基地索敵機 ${tot}機に帰投命令を発令。`); showToast(`基地索敵機 ${tot}機に帰投命令`); renderAll();
}
function predictTaskForceNextPos(tf, hours = 1) {
  if (!tf || !getAliveShips(tf).length) return null;
  const spd = getTaskForceSpeed(tf) * hours, navGoal = tf.detourWaypoint || tf.waypoint;
  if (navGoal) { const dist = calcDist(tf.x, tf.y, navGoal.x, navGoal.y); if (dist <= spd) return { x: navGoal.x, y: navGoal.y }; const v = bearingToVec(calcBearing(tf.x, tf.y, navGoal.x, navGoal.y)); return { x: tf.x + v.dx * spd, y: tf.y + v.dy * spd }; }
  const v = bearingToVec(tf.heading); return { x: tf.x + v.dx * spd, y: tf.y + v.dy * spd };
}
function evaluateMissionFuelState(m, nextPos = null, targetTf = null) {
  const res = resolveMotherFleet(m), isBaseOrigin = m.originType === 'base' || !!res.base, hasMother = isBaseOrigin ? !!(res.base && res.isAlive) : !!(res.tf && res.isAlive);
  const retOrigin = isBaseOrigin ? (res.base ? { x: res.base.x, y: res.base.y } : m.route[3]) : (hasMother ? { x: res.tf.x, y: res.tf.y } : m.route[3]);
  const evalPos = nextPos || m.pos, distToHome = calcDist(evalPos.x, evalPos.y, retOrigin.x, retOrigin.y), cruiseKt = Math.max(1, m.cruiseKt || 120), maxEnduranceHours = m.maxEnduranceHours || ((m.maxRangeNm || 650) / cruiseKt), elapsedHours = m.elapsedHours || 0, remHours = Math.max(0, maxEnduranceHours - elapsedHours);
  const predMotherPos = (!isBaseOrigin && hasMother) ? predictTaskForceNextPos(res.tf, 1) : retOrigin, distToPredMother = calcDist(evalPos.x, evalPos.y, predMotherPos.x, predMotherPos.y), baseReturnHours = Math.max(distToHome, distToPredMother) / cruiseKt;
  const shadowEnemy = targetTf || (m.mode === 'shadow' && m.shadowTargetId ? getActiveTaskForces('enemy').find(t => t.id === m.shadowTargetId) : null);
  let effectiveReturnDistNm = Math.max(distToHome, distToPredMother);
  if (shadowEnemy) { const predTargetPos = predictTaskForceNextPos(shadowEnemy, 1) || evalPos; effectiveReturnDistNm = Math.max(calcDist(predTargetPos.x, predTargetPos.y, predMotherPos.x, predMotherPos.y), distToHome + ((!isBaseOrigin && hasMother) ? getTaskForceSpeed(res.tf) : 0) + getTaskForceSpeed(shadowEnemy)); }
  const reqReturnHours = effectiveReturnDistNm / cruiseKt, bingoReserveHours = 0.6, marginHours = remHours - reqReturnHours, isBingo = remHours <= baseReturnHours + bingoReserveHours, willExceedNextTurn = (remHours - 1.0) <= reqReturnHours + bingoReserveHours;
  return { res, retOrigin, distToHome, returnDistNm: effectiveReturnDistNm, maxEnduranceHours, elapsedHours, remHours, reqReturnHours, baseReturnHours, bingoReserveHours, marginHours, isBingo, willExceedNextTurn, shouldAbortNextTurn: isBingo || willExceedNextTurn, fuelPct: Math.max(0, Math.min(100, Math.round((remHours / Math.max(0.1, maxEnduranceHours)) * 100))) };
}
```
