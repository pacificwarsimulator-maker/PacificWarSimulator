// === [MODULE 4: 5-PHASE COMBAT, BASE AIR OPS & SUPPRESSION ENGINE (v3.7.0)] ===
function advanceTurn() {
  if (gameState.operationEnded) { showToast('作戦終了済みです（再読み込みで再戦可能）'); return; }
  gameState.turn += 1; gameState.hour = (gameState.hour + 1) % 24;
  const tod = getTimeOfDayInfo(gameState.hour);
  updateSquallCells(); checkAndSpawnWaspReinforcement();
  if (gameState.hour === 6) { const dawnFlights = gameState.activeReconMissions.filter(m => m.isDawnLaunch); addLog(dawnFlights.length > 0 ? '索敵' : '司令', dawnFlights.length > 0 ? `🌅 【日の出・黎明索敵展開】06:00 太陽昇る！ 薄明発艦の索敵隊 ${dawnFlights.length}隊が遠距離海域へ到達し索敵視界が拡大。` : '🌅 06:00 日の出（昼間視界へ移行）。航空機の発艦・索敵が全面可能。'); }
  else if (gameState.hour === 18) { const airbornePlanes = gameState.activeReconMissions.reduce((acc, m) => acc + getMissionUnitCount(m), 0); addLog('司令', `🌇 18:00 薄暮進入。日没が迫り、以後の帰投機には薄暮・夜間着艦／着水事故リスクが発生${airbornePlanes > 0 ? `（現在飛行中 ${airbornePlanes}機）` : ''}。`); }
  else if (gameState.hour === 19) addLog('司令', '🌙 19:00 夜間進入。原則として航空機の発艦は停止され、夜間索敵の視認幅が激減（ツラギ水上機基地の夜間哨戒PBYのASV電探・月明触接＆夜間雷撃に警戒）。');
  else if (gameState.hour === 5) addLog('司令', '🌅 05:00 薄明進入。発艦制限解除！ 今ターン発艦する索敵機は「黎明索敵」の優位性を獲得。');
  advanceCarrierDeckOperations(tod); advanceBaseOperations(tod);
  phase1ReconAndMaintenance(tod); phase2AirLaunchAndDogfight(tod); phase3AntiAirAndStrike(tod);
  phase4MovementAndSurfaceGunnery(tod); phase5DamageControl(); checkConvoyLandingAndBattleStatus(); renderAll();
}
function updateSquallCells() {
  for (const sq of gameState.squalls) {
    const v = bearingToVec(sq.heading); sq.x = Math.round((sq.x + v.dx * sq.speedKt) * 10) / 10; sq.y = Math.round((sq.y + v.dy * sq.speedKt) * 10) / 10;
    if (sq.x < -340) sq.x = 180; else if (sq.x > 200) sq.x = -320; if (sq.y < -230) sq.y = 160; else if (sq.y > 180) sq.y = -210;
    if (Math.random() < 0.35) sq.heading = normalizeDeg(sq.heading + (Math.random() < 0.5 ? 10 : -10));
  }
}
function advanceBaseOperations(tod) {
  for (const b of gameState.bases) {
    if (b.strikeCooldown > 0) b.strikeCooldown = Math.max(0, b.strikeCooldown - 1);
    if (b.nightPatrolCooldown > 0) b.nightPatrolCooldown = Math.max(0, b.nightPatrolCooldown - 1);
    const wasSuppressed = !isBaseOperational(b);
    if (b.runwayHp < 100) b.runwayHp = Math.min(100, b.runwayHp + (b.side === 'enemy' ? 4 : 3));
    if (b.id === 'BASE_TULAGI' && (b.rampHp ?? 100) < 100) b.rampHp = Math.min(100, (b.rampHp ?? 100) + 2);
    if (b.hp < 100) b.hp = Math.min(100, b.hp + 2);
    if (wasSuppressed && isBaseOperational(b) && (!gameState.fogOfWar || b.side === 'allied' || (b.intel && (b.intel.knownRunwayHp !== null || b.intel.knownRampHp !== null)))) {
      addLog('航空', b.kind === 'airfield' ? `⚠️ 【飛行場復旧】${b.name}の未舗装滑走路応急復旧が完了（滑走路耐久${b.runwayHp}%）し航空作戦を再開！` : `⚠️ 【水上機基地復旧】${b.name}の揚収スロープ・燃料設備の応急復旧が完了（スロープ${b.rampHp ?? 100}%/燃料係留${b.hp}%）し哨戒作戦を再開！`);
    }
  }
  const henderson = getBaseById('BASE_HENDERSON');
  if (henderson && isBaseOperational(henderson) && tod.canLaunch && henderson.strikeCooldown === 0 && henderson.airGroup && !henderson.strikeTargetId && henderson.airGroup.vf >= 8) {
    const p400Range = CARRIER_AIRCRAFT_CATALOG['P-400'].rangeNm;
    const spottedInRange = getActiveTaskForces('allied').filter(t => { if ((gameState.alliedSpottedTimers[t.id] || 0) <= 0) return false; const d = calcDist(henderson.x, henderson.y, t.x, t.y); return d <= henderson.radiusNm && (henderson.airGroup.vb >= 3 || ((henderson.airGroup.fb || 0) >= 2 && d <= p400Range)); });
    if (spottedInRange.length > 0) {
      spottedInRange.sort((a, b) => (getAliveShips(a).some(isCarrierShip) ? 0 : (getAliveShips(a).some(s => s.type === 'AP') ? 1 : 2)) - (getAliveShips(b).some(isCarrierShip) ? 0 : (getAliveShips(b).some(s => s.type === 'AP') ? 1 : 2)) || (calcDist(henderson.x, henderson.y, a.x, a.y) - calcDist(henderson.x, henderson.y, b.x, b.y)));
      henderson.strikeTargetId = spottedInRange[0].id; henderson.strikeLaunchTurn = gameState.turn + 1; henderson.strikeCooldown = 4;
    }
  }
}
function advanceCarrierDeckOperations(tod) {
  for (const tf of getActiveTaskForces()) {
    const isAllied = tf.side === 'allied';
    for (const s of getAliveShips(tf)) {
      if (!isCarrierShip(s)) continue;
      if (s.subsystems.deck < 40 || (s.fire || 0) >= 35) { if (s.deckStatus !== 'hangar') { if (isAllied && (s.fire || 0) >= 35) addLog('航空', `🔥 【甲板作業中断】空母「${s.name}」の火災延焼により甲板作業を中止し格納庫へ退避。`); s.deckStatus = 'hangar'; s.deckTimer = 0; s.targetOrdnance = s.vtOrdnance; } continue; }
      if (s.deckTimer > 0) {
        s.deckTimer = Math.max(0, s.deckTimer - 1);
        if (s.deckTimer === 0) {
          if (s.deckStatus === 'converting') { s.vtOrdnance = s.targetOrdnance || s.vtOrdnance; s.deckStatus = 'hangar'; if (isAllied) addLog('航空', `✅ 【兵装換装完了】空母「${s.name}」艦攻隊の「${s.vtOrdnance === 'torpedo' ? '航空魚雷' : '800kg爆弾'}」換装が完了（格納庫待機・発艦準備可）。`); }
          else if (s.deckStatus === 'spotting') { if (!tod.canLaunch) { s.deckStatus = 'hangar'; if (isAllied) addLog('航空', `🌙 【夜間発艦準備中止】夜間進入のため「${s.name}」の発艦準備機を格納庫へ収容。`); } else { s.deckStatus = 'ready'; if (isAllied) addLog('航空', `🛫 【発艦準備完了】空母「${s.name}」攻撃隊が飛行甲板へ展開完了！ 即時発艦可能（甲板誘爆リスク高）。`); } }
          else if (s.deckStatus === 'recovering') {
            if (tf.strikeTargetId && tod.canLaunch && (s.fire || 0) < 25) { s.deckStatus = 'spotting'; s.deckTimer = 1; if (isAllied) addLog('航空', `✅ 【着艦収容完了→発艦準備移行】空母「${s.name}」の帰還機収容が完了し、設定済み目標への次発攻撃隊発艦準備（所要1h）へ移行！`); }
            else { s.deckStatus = 'hangar'; if (isAllied) addLog('航空', `✅ 【着艦収容・格納完了】空母「${s.name}」の帰還機収容・格納庫移送が完了し飛行甲板が開放（新規発艦準備・兵装換装を再開可能）。`); }
          }
        }
      } else if (!tod.canLaunch && s.deckStatus === 'ready') { s.deckStatus = 'hangar'; if (isAllied) addLog('航空', `🌙 【夜間格納庫収容】日没・夜間進入に伴い空母「${s.name}」の甲板待機機を格納庫へ収容。`); }
    }
  }
}
function checkAndSpawnWaspReinforcement() {
  if (gameState.waspSpawned || gameState.turn < WASP_SPAWN_TURN) return;
  gameState.waspSpawned = true; gameState.taskForces.push(mkTaskForce(SOLOMON_SCENARIO_PAYLOAD.waspReinforcement));
  addLog('司令', '⚠️ 【敵増援出現】8月26日04:00未明、エファテ島への補給行から反転急行していた米第18任務群（TG61.3／空母ワスプ基幹）が南東海域より戦場へ到着！');
  showToast('⚠️ 敵増援出現：8月26日04:00、米第18任務群（空母ワスプ基幹）が戦場海域へ到着！');
}
function releaseMissionToReturn(m, reasonText, isBingo = false) {
  const res = resolveMotherFleet(m);
  if (res.plane && res.plane.status === 'shadowing') res.plane.status = 'flying';
  if (res.wingPlane && res.wingPlane.status === 'shadowing') res.wingPlane.status = 'flying';
  m.mode = 'rtb'; m.shadowTargetId = null; m.shadowTurns = 0; m.legIndex = 2; if (isBingo) m.bingoRtb = true; if (reasonText) addLog('索敵', reasonText);
}
function getMissionOwnerLabels(m, res) { if (m.originType === 'base' || res.base) { const bName = res.base ? res.base.shortName : (m.baseShortName || '基地'); return { tfTag: bName, shipTag: `${bName}航空隊` }; } return { tfTag: res.tf ? res.tf.shortName : '', shipTag: res.ship ? `${res.ship.name}機` : '' }; }
function checkEnemyCapInterception(m, segStart, segEnd, tod) {
  if (tod.key === 'night') return false;
  const interceptors = [];
  for (const eTf of getActiveTaskForces('enemy').filter(t => (t.capRatio || 0) > 0)) { const eSummary = getTaskForceCarrierSummary(eTf); if (eSummary.totalCap > 0) interceptors.push({ x: eTf.x, y: eTf.y, radius: 46, cap: eSummary.totalCap, fdo: getDefCapFdoMultiplier(eTf, null), label: '敵CAP' }); }
  const henderson = getBaseById('BASE_HENDERSON');
  if (henderson && isBaseOperational(henderson) && henderson.airGroup && henderson.airGroup.vf > 0) interceptors.push({ x: henderson.x, y: henderson.y, radius: 34, cap: Math.min(12, Math.round(henderson.airGroup.vf * 0.5)), fdo: 1.15, label: 'ヘンダーソン直掩CAP' });
  for (const ic of interceptors) {
    if (pointToSegmentDist(ic.x, ic.y, segStart.x, segStart.y, segEnd.x, segEnd.y) <= ic.radius) {
      const effCap = ic.cap * ic.fdo, inSquall = !!getSquallAt(ic.x, ic.y), interceptProb = Math.min(0.84, Math.max(0.18, (0.28 + effCap * 0.011 + (m.cruiseKt >= 175 ? -0.10 : 0)) * (tod.key === 'day' ? 1.0 : 0.65) * (inSquall ? 0.55 : 1.0)));
      if (Math.random() < interceptProb) {
        const res = resolveMotherFleet(m), isPair = getMissionUnitCount(m) === 2, lineTag = m.lineNo ? `第${m.lineNo}索敵線` : `索敵線(${m.bearing || 0}°)`;
        const { tfTag, shipTag } = getMissionOwnerLabels(m, res);
        if (isPair && Math.random() < 0.70) {
          m.wingLost = true; if (res.wingPlane) res.wingPlane.status = 'lost'; applyPermanentCvReconLoss(res.wingShip || res.ship, m.wingPlaneType || m.planeType, 1); m.baseVisWidth = Math.max(22, Math.round(m.baseVisWidth / 1.2));
          addLog('索敵', `【ペア1機撃墜・残存機離脱】${tfTag ? tfTag + ' ' : ''}${lineTag}（2機ペア）が${ic.label}と交戦！ 2番機が被弾喪失するも、1番機（${m.planeType}${shipTag ? '・' + shipTag : ''}）が離脱し任務を続行！`); return false;
        }
        if (res.plane) res.plane.status = 'lost'; applyPermanentCvReconLoss(res.ship, m.planeType, 1);
        if (res.wingPlane && !m.wingLost) { res.wingPlane.status = 'lost'; applyPermanentCvReconLoss(res.wingShip || res.ship, m.wingPlaneType || m.planeType, 1); }
        const hitX = Math.round(((segStart.x + segEnd.x) * 0.5 + (Math.random() - 0.5) * 14) * 10) / 10, hitY = Math.round(((segStart.y + segEnd.y) * 0.5 + (Math.random() - 0.5) * 14) * 10) / 10;
        gameState.miaMarkers.unshift({ id: 'MIA_' + Date.now().toString().slice(-4) + '_' + Math.floor(Math.random() * 90 + 10), turn: gameState.turn, clock: formatClock(gameState.hour), lineNo: m.lineNo || 0, lineTag, tfShortName: tfTag, shipName: res.base ? res.base.shortName : (res.ship ? res.ship.name : '不明'), planeType: `${m.planeType}${isPair ? '(2機ペア)' : ''}`, x: hitX, y: hitY, bearing: m.bearing || m.heading || 0 });
        if (gameState.miaMarkers.length > 20) gameState.miaMarkers.pop();
        addLog('索敵', `【未帰還・消息不明】${tfTag ? tfTag + ' ' : ''}${lineTag}（${m.planeType}${isPair ? '×2機ペア' : ''}${shipTag ? '・' + shipTag : ''}）消息を絶つ！ 最終推定地点(${Math.round(hitX)}, ${Math.round(hitY)})に未帰還地点を記録。`);
        return true;
      }
    }
  }
  return false;
}
const getMissionSegmentVisWidth = (m, tod) => { const res = resolveMotherFleet(m), fatMult = res.ship ? getFatigueTier(res.ship.fatigue).visMult : 1.0; return Math.round(m.baseVisWidth * tod.visFactor * ((tod.key === 'night' && m.hasRadar) ? 1.65 : 1.0) * (isDawnSearchActive(m, gameState.hour) ? 1.22 : 1.0) * fatMult * 10) / 10; };
function applyTulagiNightPbyDamage(ship, dmg, torpHits) {
  if (!ship || ship.hp <= 0) return;
  ship.hp = Math.max(0, ship.hp - dmg);
  const p = Math.random() < 0.65 ? 'engine' : 'vital', vuln = HULL_VULNERABILITY[ship.type] || HULL_VULNERABILITY.CA;
  ship.subsystems[p] = Math.max(0, ship.subsystems[p] - Math.round(dmg * 1.1));
  ship.flooding = Math.min(100, ship.flooding + Math.round(torpHits * (14 + Math.floor(Math.random() * 9)) * Math.max(0.75, vuln.torp * 0.58)));
  ship.listAngle = Math.min(35, Math.round(ship.flooding * 0.32));
  if (Math.random() < 0.52) igniteShipFire(ship, 12 + Math.floor(Math.random() * 10));
  if (ship.hp > 0 && ship.type === 'DD' && torpHits >= 2 && Math.random() < 0.55) ship.hp = 0;
  if (ship.hp > 0 && isCarrierShip(ship) && Math.random() < 0.45) triggerCarrierSecondaryExplosion(ship, '夜間航空魚雷命中');
  if (ship.hp === 0) addLog('砲戦', `【沈没】${ship.name} が夜間哨戒PBY飛行艇の航空魚雷命中・浸水火災により沈没！`);
}
function resolveTulagiNightPbyTorpedoAttack(em, targetTf, tBase) {
  const targets = getAliveShips(targetTf); if (!targets.length) return;
  const pbyCount = getMissionUnitCount(em), tRes = resolveMotherFleet({ originType: 'base', baseId: tBase.id, planeId: em.planeId, wingSlotId: em.wingSlotId }), radarBonus = hasSharedRadar(targetTf) ? 0.16 : 0;
  const aaEval = evaluateFleetTwoStageAa(targetTf, targets, getTaskForceFatigueSummary(targetTf).tier.accMult), aaDanger = Math.min(0.84, Math.max(0.14, (aaEval.heavyScore * 0.8 + aaEval.lightScore * 1.25) * 0.00088 + radarBonus));
  let shotDownCount = 0, abortedByAa = false;
  if (pbyCount === 2) {
    if (Math.random() < aaDanger * 0.72) { shotDownCount++; em.wingLost = true; em.unitCount = 1; if (tRes.wingPlane) tRes.wingPlane.status = 'lost'; }
    if (Math.random() < aaDanger * 0.48) { if (shotDownCount === 0 && Math.random() < 0.55) { shotDownCount++; if (tRes.plane) tRes.plane.status = 'lost'; } else abortedByAa = true; }
  } else { if (Math.random() < aaDanger * 0.65) { shotDownCount++; if (tRes.plane) tRes.plane.status = 'lost'; } else if (Math.random() < aaDanger * 0.55) abortedByAa = true; }
  const activeAttackers = Math.max(0, pbyCount - shotDownCount); em.spottedByAllied = true;
  if (activeAttackers <= 0) { addLog('航空', `⚠️【夜間PBY飛行艇・低空奇襲雷撃！】暗夜低空よりPBYカタリナ（${pbyCount}機）が ${targetTf.name} へ肉薄するも、${hasSharedRadar(targetTf) ? '電探早期警戒と' : ''}高角砲・対空機銃の濃密な弾幕により魚雷投下前に全機撃墜！`); em.leg = 1; em.torpedoExpended = true; return; }
  if (abortedByAa) { addLog('航空', `⚠️【夜間PBY飛行艇・低空奇襲雷撃！】暗夜低空よりPBYカタリナ（${pbyCount}機）が ${targetTf.name} へ肉薄し航空魚雷を投下！ 対空砲火${shotDownCount > 0 ? `(1機撃墜)` : '(被弾)'}により照準を乱され魚雷はすべて回避・外れ（残存機は離脱帰投）。`); em.leg = 1; em.torpedoExpended = true; return; }
  const prioWeight = s => s.type === 'AP' ? 42 : (s.type === 'DD' ? 30 : (s.type === 'AV' ? 22 : (s.type === 'CL' ? 18 : (s.type === 'CA' ? 12 : 9))));
  const pickShip = () => { const alive = getAliveShips(targetTf); if (!alive.length) return null; let r = Math.random() * alive.reduce((a, s) => a + prioWeight(s), 0); for (const s of alive) { r -= prioWeight(s); if (r <= 0) return s; } return alive[0]; };
  let hits = 0; const hitDetails = [];
  for (let i = 0; i < activeAttackers; i++) {
    const tgt = pickShip(); if (!tgt) break;
    const baseHitProb = tgt.type === 'AP' ? 0.56 : (tgt.type === 'DD' ? 0.44 : (tgt.type === 'CL' || tgt.type === 'AV' ? 0.34 : 0.22));
    if (Math.random() < Math.max(0.12, baseHitProb * (targetTf.formation === 'ring' ? 0.85 : 1.0) * (1 - radarBonus * 0.5))) {
      hits++; const vuln = HULL_VULNERABILITY[tgt.type] || HULL_VULNERABILITY.CA, torpDmg = Math.max(10, Math.round((15 + Math.floor(Math.random() * 6)) * vuln.torp));
      applyTulagiNightPbyDamage(tgt, torpDmg, 1); addShipFatigue(tgt, 5); tgt._combatTurn = gameState.turn; hitDetails.push(`「${tgt.name}」にMk13魚雷命中(浸水・火災損害${torpDmg})`);
    }
  }
  const aaResultNote = shotDownCount > 0 ? `対空迎撃で${shotDownCount}機撃墜するも、` : (hasSharedRadar(targetTf) ? '電探警戒・対空砲火を潜り抜け、' : '');
  addLog('航空', hits > 0 ? `⚠️【夜間PBY飛行艇・低空奇襲雷撃！】暗夜低空よりPBYカタリナ（${pbyCount}機）が ${targetTf.name} へ肉薄し航空魚雷を投下！ ${aaResultNote}${hitDetails.join('、')}！` : `⚠️【夜間PBY飛行艇・低空奇襲雷撃！】暗夜低空よりPBYカタリナ（${pbyCount}機）が ${targetTf.name} へ肉薄し航空魚雷を投下！ ${aaResultNote}艦隊の回避運動と対空弾幕により魚雷はすべて外れ（敵機は魚雷投下後に帰投開始）。`);
  em.leg = 1; em.torpedoExpended = true;
}
function checkMundaAirLookout(em, stepStart, stepEnd, tod) {
  const munda = getBaseById('BASE_MUNDA'); if (!munda || !isBaseOperational(munda) || em.spottedByAllied) return;
  const effRange = munda.radiusNm * (tod.key === 'night' ? 0.5 : 1.0) * (getSquallAt(munda.x, munda.y) ? 0.5 : 1.0);
  if (pointToSegmentDist(munda.x, munda.y, stepStart.x, stepStart.y, stepEnd.x, stepEnd.y) <= effRange && !getBlockingIsland(munda.x, munda.y, em.pos.x, em.pos.y)) {
    em.spottedByAllied = true; const cnt = getMissionUnitCount(em);
    addLog('索敵', `🔭【ムンダ監視哨・対空見張り】ムンダ監視哨上空付近を敵航空編隊（${em.planeType}${cnt === 2 ? '×2機' : ''}）が通過するのを視認通報！`);
  }
}
function updateEnemyAiReconAndSpotting(tod) {
  for (const tfId of Object.keys(gameState.alliedSpottedTimers)) { gameState.alliedSpottedTimers[tfId] = Math.max(0, gameState.alliedSpottedTimers[tfId] - 1); if (gameState.alliedSpottedTimers[tfId] === 0) delete gameState.alliedSpottedTimers[tfId]; }
  const alliedTfs = getActiveTaskForces('allied'), moon = getMoonPhaseInfo(gameState.turn);
  if (tod.canLaunch && gameState.enemyReconMissions.length < 4 && (gameState.turn === 1 || gameState.turn % 2 === 1)) {
    for (const eTf of getActiveTaskForces('enemy')) {
      if (gameState.enemyReconMissions.length >= 4 || gameState.enemyReconMissions.some(em => em.tfId === eTf.id)) continue;
      const standbySlots = []; for (const s of getAliveShips(eTf)) { if (!canShipLaunchRecon(s)) continue; for (const pl of (s.reconPlanes || [])) if (pl.status === 'standby') standbySlots.push({ ship: s, plane: pl }); }
      if (standbySlots.length > 0) {
        const isPair = standbySlots.length >= 2, lead = standbySlots[0], wing = isPair ? standbySlots[1] : null;
        lead.plane.status = 'flying'; if (wing) wing.plane.status = 'flying';
        const spec = RECON_CATALOG[lead.plane.type], brg = normalizeDeg(315 + (Math.random() - 0.5) * 40), v = bearingToVec(brg);
        gameState.enemyReconMissions.push({ id: 'ERM_' + lead.plane.id + '_' + gameState.turn, tfId: eTf.id, motherShipId: lead.ship.id, planeId: lead.plane.id, wingShipId: wing ? wing.ship.id : null, wingSlotId: wing ? wing.plane.id : null, wingLost: false, unitCount: isPair ? 2 : 1, sourceLabel: `${eTf.shortName}(${lead.ship.name})`, planeType: lead.plane.type, cruiseKt: spec.cruiseKt, visWidth: Math.round(spec.visWidthNm * (isPair ? 1.20 : 1.0)), hasRadar: !!spec.radar, isNightTulagiPby: false, pos: { x: eTf.x, y: eTf.y }, heading: Math.round(brg), turnPt: { x: eTf.x + v.dx * 210, y: eTf.y + v.dy * 210 }, leg: 0, elapsed: 0, maxHours: Math.round(spec.maxRangeNm / spec.cruiseKt), spottedByAllied: false });
      }
    }
    const tBase = getBaseById('BASE_TULAGI');
    if (tBase && isBaseOperational(tBase) && gameState.enemyReconMissions.length < 4 && !gameState.enemyReconMissions.some(em => em.tfId === 'BASE_TULAGI')) {
      const pbyStandby = (tBase.reconPlanes || []).filter(p => p.status === 'standby');
      if (pbyStandby.length >= 2) {
        const leadPby = pbyStandby[0], wingPby = pbyStandby[1]; leadPby.status = 'flying'; wingPby.status = 'flying';
        const spec = RECON_CATALOG['PBY カタリナ'], brg = normalizeDeg(322 + (Math.random() - 0.5) * 30), v = bearingToVec(brg);
        gameState.enemyReconMissions.push({ id: 'ERM_' + leadPby.id + '_' + gameState.turn, tfId: tBase.id, baseId: tBase.id, motherShipId: null, planeId: leadPby.id, wingShipId: null, wingSlotId: wingPby.id, wingLost: false, unitCount: 2, sourceLabel: tBase.shortName, planeType: 'PBY カタリナ', cruiseKt: spec.cruiseKt, visWidth: Math.round(spec.visWidthNm * 1.20), hasRadar: true, isNightTulagiPby: false, pos: { x: tBase.x, y: tBase.y }, heading: Math.round(brg), turnPt: { x: tBase.x + v.dx * 220, y: tBase.y + v.dy * 220 }, leg: 0, elapsed: 0, maxHours: Math.round(spec.maxRangeNm / spec.cruiseKt), spottedByAllied: false });
      }
    }
  }
  if (tod.key === 'night') {
    const tBase = getBaseById('BASE_TULAGI');
    if (tBase && isBaseOperational(tBase) && (tBase.nightPatrolCooldown || 0) === 0 && !gameState.enemyReconMissions.some(em => em.tfId === 'BASE_TULAGI')) {
      const pbyStandby = (tBase.reconPlanes || []).filter(p => p.status === 'standby');
      if (pbyStandby.length >= 1) {
        const isPair = pbyStandby.length >= 2, leadPby = pbyStandby[0], wingPby = isPair ? pbyStandby[1] : null;
        leadPby.status = 'flying'; if (wingPby) wingPby.status = 'flying'; tBase.nightPatrolCooldown = 2 + Math.floor(Math.random() * 2);
        const spec = RECON_CATALOG['PBY カタリナ'], patrolBearings = [235, 255, 275, 210, 295], brg = normalizeDeg(patrolBearings[Math.floor(Math.random() * patrolBearings.length)] + (Math.random() - 0.5) * 24), patrolRadius = 72 + Math.floor(Math.random() * 18), v = bearingToVec(brg);
        gameState.enemyReconMissions.push({ id: 'ERM_NIGHT_' + leadPby.id + '_' + gameState.turn, tfId: tBase.id, baseId: tBase.id, motherShipId: null, planeId: leadPby.id, wingShipId: null, wingSlotId: wingPby ? wingPby.id : null, wingLost: false, unitCount: isPair ? 2 : 1, sourceLabel: 'ツラギ夜間哨戒PBY(VP-14/23)', planeType: 'PBY カタリナ', cruiseKt: spec.cruiseKt, visWidth: isPair ? 22 : 18, hasRadar: true, isNightTulagiPby: true, torpedoExpended: false, pos: { x: tBase.x, y: tBase.y }, heading: Math.round(brg), turnPt: { x: tBase.x + v.dx * patrolRadius, y: tBase.y + v.dy * patrolRadius }, leg: 0, elapsed: 0, maxHours: 4, spottedByAllied: false });
      }
    }
  }
  const nextEnemyMissions = [];
  for (const em of gameState.enemyReconMissions) {
    em.elapsed += 1;
    const emOriginBase = getBaseById(em.tfId), motherRes = emOriginBase ? resolveMotherFleet({ originType: 'base', baseId: emOriginBase.id, planeId: em.planeId, wingSlotId: em.wingSlotId }) : (em.motherShipId ? resolveMotherFleet(em) : { tf: null, base: null, ship: null, plane: null, wingShip: null, wingPlane: null, isAlive: false });
    const homePt = (motherRes.tf && motherRes.isAlive) ? { x: motherRes.tf.x, y: motherRes.tf.y } : (emOriginBase ? { x: emOriginBase.x, y: emOriginBase.y } : em.pos);
    const finishEnemyMission = () => { const canReMoorBase = !emOriginBase || isBaseOperational(emOriginBase); for (const pl of [motherRes.plane, motherRes.wingPlane]) { if (!pl || pl.status === 'lost') continue; if (!canReMoorBase) { pl.status = 'lost'; continue; } pl.status = 'maint'; pl.maintTurns = 1; } };
    if (!em.isNightTulagiPby && tod.key === 'night' && em.leg === 0) em.leg = 1;
    if (em.isNightTulagiPby && tod.key !== 'night' && em.leg === 0) em.leg = 1;
    if (em.elapsed >= em.maxHours) { finishEnemyMission(); continue; }
    const targetPt = em.leg === 0 ? em.turnPt : homePt, dist = calcDist(em.pos.x, em.pos.y, targetPt.x, targetPt.y), stepStart = { x: em.pos.x, y: em.pos.y }; let stepEnd;
    if (dist <= em.cruiseKt) { stepEnd = { x: targetPt.x, y: targetPt.y }; if (em.leg === 0) em.leg = 1; else { finishEnemyMission(); continue; } }
    else { const ratio = em.cruiseKt / dist; stepEnd = { x: em.pos.x + (targetPt.x - em.pos.x) * ratio, y: em.pos.y + (targetPt.y - em.pos.y) * ratio }; }
    em.heading = Math.round(calcBearing(stepStart.x, stepStart.y, stepEnd.x, stepEnd.y)); em.pos = stepEnd;
    checkMundaAirLookout(em, stepStart, stepEnd, tod);
    let shotDownAll = false; const curEnemyCount = getMissionUnitCount(em);
    for (const aTf of alliedTfs) {
      const detectRange = (hasSharedRadar(aTf) ? 46 : 26) * (tod.key === 'night' ? (em.isNightTulagiPby ? 0.52 : 0.35) : 1.0);
      if (pointToSegmentDist(aTf.x, aTf.y, stepStart.x, stepStart.y, stepEnd.x, stepEnd.y) <= detectRange) {
        em.spottedByAllied = true; const capCount = getTaskForceCarrierSummary(aTf).totalCap;
        if (tod.key !== 'night' && capCount > 0 && Math.random() < Math.min(0.75, 0.28 + capCount * 0.012 + (hasSharedRadar(aTf) ? 0.12 : 0))) {
          if (curEnemyCount === 2 && Math.random() < 0.65) { em.wingLost = true; em.unitCount = 1; em.visWidth = Math.round(em.visWidth / 1.2); if (motherRes.wingPlane) { motherRes.wingPlane.status = 'lost'; applyPermanentCvReconLoss(motherRes.wingShip || res.ship, em.planeType, 1); } addLog('索敵', `⚠️ 【敵ペア偵察機と交戦・1機撃墜】${aTf.name} の直掩隊が敵偵察ペア（${em.planeType}×2）の1機を撃墜するも、残る1機が離脱し自隊位置を打電！`); }
          else { shotDownAll = true; if (motherRes.plane) { motherRes.plane.status = 'lost'; applyPermanentCvReconLoss(motherRes.ship, em.planeType, 1); } if (motherRes.wingPlane && !em.wingLost) { motherRes.wingPlane.status = 'lost'; applyPermanentCvReconLoss(motherRes.wingShip || motherRes.ship, em.planeType, 1); } addLog('索敵', `【敵偵察機を発見／CAP撃墜】${aTf.name} の電探・直掩隊が敵偵察${curEnemyCount === 2 ? 'ペア' : '機'}（${em.planeType}${curEnemyCount === 2 ? '×2' : ''}）を捕捉し全機撃墜！`); break; }
        } else if (!em.isNightTulagiPby) addLog('索敵', `⚠️ 【敵偵察${curEnemyCount === 2 ? 'ペア' : '機'}を発見】${aTf.name} 上空付近に敵偵察隊（${em.planeType}${curEnemyCount === 2 ? '×2機ペア' : ''}）が出現！ 自隊位置が露見した恐れあり！`);
      }
    }
    if (shotDownAll) continue;
    if (em.isNightTulagiPby && tod.key === 'night') {
      const tBase = getBaseById('BASE_TULAGI') || { x: 0, y: 10, id: 'BASE_TULAGI' }, detectedByNightPby = [];
      for (const aTf of alliedTfs) {
        const distFromTulagi = calcDist(tBase.x, tBase.y, aTf.x, aTf.y);
        if (distFromTulagi > 90 || getBlockingIsland(em.pos.x, em.pos.y, aTf.x, aTf.y)) continue;
        const spd = getTaskForceSpeed(aTf), wakeMult = spd >= 24 ? (1.28 + Math.min(0.24, (spd - 24) * 0.02)) : (spd <= 6 ? 0.64 : (spd <= 17 ? 0.78 : 0.96)), effNightVis = em.visWidth * wakeMult * (0.85 + (moon.illum - 0.85) * 1.1) * (getSquallAt(aTf.x, aTf.y) ? 0.42 : 1.0);
        if (pointToSegmentDist(aTf.x, aTf.y, stepStart.x, stepStart.y, stepEnd.x, stepEnd.y) <= effNightVis) {
          const prevTimer = gameState.alliedSpottedTimers[aTf.id] || 0; gameState.alliedSpottedTimers[aTf.id] = 3; detectedByNightPby.push({ tf: aTf, distFromTulagi, spd });
          if (prevTimer === 0) addLog('索敵', `📡【夜間PBY電探・月明触接】ツラギ水上機基地の夜間哨戒PBY飛行艇（VP-14/23派遣機）が${moon.icon}月明下の鉄底海峡で ${aTf.name} の${spd >= 24 ? `高速航行(${spd}kt)の白い航走波と` : (spd <= 17 ? `低速航行(${spd}kt)中の` : '')}電探反応を捕捉！`);
        }
      }
      if (!em.torpedoExpended && detectedByNightPby.length > 0) {
        const torpCandidates = detectedByNightPby.filter(item => item.distFromTulagi <= 60);
        if (torpCandidates.length > 0) {
          torpCandidates.sort((a, b) => (getAliveShips(a.tf).some(s => s.type === 'AP') ? 0 : (getTaskForceSpeed(a.tf) <= 18 ? 1 : 2)) - (getAliveShips(b.tf).some(s => s.type === 'AP') ? 0 : (getTaskForceSpeed(b.tf) <= 18 ? 1 : 2)) || (a.distFromTulagi - b.distFromTulagi));
          resolveTulagiNightPbyTorpedoAttack(em, torpCandidates[0].tf, tBase);
          if (motherRes.plane?.status === 'lost' && (!motherRes.wingPlane || motherRes.wingPlane.status === 'lost')) continue;
        }
      }
    } else {
      const effEnemyVis = em.visWidth * tod.visFactor * ((tod.key === 'night' && em.hasRadar) ? 1.5 : 1.0);
      for (const aTf of alliedTfs) if (pointToSegmentDist(aTf.x, aTf.y, stepStart.x, stepStart.y, stepEnd.x, stepEnd.y) <= effEnemyVis * (getSquallAt(aTf.x, aTf.y) ? 0.42 : 1.0)) { const prevTimer = gameState.alliedSpottedTimers[aTf.id] || 0; gameState.alliedSpottedTimers[aTf.id] = 2; if (prevTimer === 0) addLog('索敵', `🚨 【自隊位置露見】敵偵察隊（${em.planeType}${getMissionUnitCount(em) === 2 ? '×2機ペア' : ''}）が ${aTf.name} を視認・打電中！ 敵空母・基地航空隊が攻撃準備に入る恐れあり（来襲まで約1時間）！`); }
    }
    nextEnemyMissions.push(em);
  }
  gameState.enemyReconMissions = nextEnemyMissions;
  const spottedAllies = alliedTfs.filter(t => (gameState.alliedSpottedTimers[t.id] || 0) > 0);
  const selectPriorityEnemyTarget = eTf => { const inRange = spottedAllies.filter(a => calcDist(eTf.x, eTf.y, a.x, a.y) <= 250); if (!inRange.length) return null; const prio = a => getAliveShips(a).some(isCarrierShip) ? 0 : (getAliveShips(a).some(s => s.type === 'AP') ? 1 : 2); inRange.sort((a, b) => prio(a) - prio(b) || (calcDist(eTf.x, eTf.y, a.x, a.y) - calcDist(eTf.x, eTf.y, b.x, b.y))); return inRange[0]; };
  for (const eTf of getActiveTaskForces('enemy').filter(t => getAliveShips(t).some(s => isCarrierShip(s) && s.subsystems.deck >= 40))) {
    if (eTf.strikeTargetId) { const targetAlive = alliedTfs.find(a => a.id === eTf.strikeTargetId && calcDist(eTf.x, eTf.y, a.x, a.y) <= 260), isPendingLaunch = (eTf.strikeLaunchTurn || 0) >= gameState.turn; if (!targetAlive || (!isPendingLaunch && !spottedAllies.some(a => a.id === eTf.strikeTargetId))) { eTf.strikeTargetId = null; eTf.strikeLaunchTurn = 0; } }
    if (!eTf.strikeTargetId && spottedAllies.length > 0 && tod.canLaunch) { const targetAlly = selectPriorityEnemyTarget(eTf); if (targetAlly) { eTf.strikeTargetId = targetAlly.id; eTf.strikeLaunchTurn = gameState.turn + 1; } }
  }
}
function phase1ReconAndMaintenance(tod) {
  let recovered = 0;
  for (const tf of getActiveTaskForces()) for (const s of getAliveShips(tf)) for (const p of (s.reconPlanes || [])) if (p.status === 'maint' && (p.maintTurns = Math.max(0, (p.maintTurns || 1) - 1)) === 0) { p.status = 'standby'; if (tf.side === 'allied') recovered++; }
  for (const b of getAllBases()) for (const p of (b.reconPlanes || [])) if (p.status === 'maint' && (p.maintTurns = Math.max(0, (p.maintTurns || 1) - 1)) === 0) { p.status = 'standby'; if (b.side === 'allied') recovered++; }
  if (recovered > 0) addLog('索敵', `整備完了により索敵機 ${recovered}機が待機状態へ復帰。`);
  updateEnemyAiReconAndSpotting(tod);
  if (gameState.delayedReconQueue.length > 0) {
    const queue = [...gameState.delayedReconQueue], stillWaiting = [], isDawnLaunch = (gameState.hour === 5);
    for (const dq of queue) {
      const res = resolveMotherFleet(dq), wingShip = res.wingShip || res.ship;
      if (res.wingPlane && (!wingShip || wingShip.hp <= 0)) { res.wingPlane.status = 'lost'; applyPermanentCvReconLoss(wingShip, res.wingPlane.type, 1); }
      if (!res.tf || !res.isAlive || !res.plane) { if (res.plane && res.plane.status !== 'lost') { res.plane.status = 'lost'; applyPermanentCvReconLoss(res.ship, dq.planeType, 1); } if (res.wingPlane && res.wingPlane.status === 'delayed') res.wingPlane.status = 'standby'; addLog('索敵', `【発艦中止】第${dq.lineNo}索敵線(${dq.planeType})は母艦の沈没・離脱により喪失。`); continue; }
      if (!tod.canLaunch) { stillWaiting.push(dq); continue; }
      if (!canShipLaunchRecon(res.ship)) { res.plane.status = 'standby'; if (res.wingPlane && res.wingPlane.status === 'delayed') res.wingPlane.status = 'standby'; addLog('索敵', `【発艦中止】${res.ship.name}の${(res.ship.fire || 0) >= 25 ? '火災発生' : '航空設備損傷'}により第${dq.lineNo}索敵線(${dq.planeType})の発艦を中止。`); continue; }
      let hasValidWing = !!(res.wingPlane && res.wingPlane.status === 'delayed' && wingShip && wingShip.hp > 0);
      if (hasValidWing && !canShipLaunchRecon(wingShip)) { res.wingPlane.status = 'standby'; hasValidWing = false; }
      res.plane.status = 'flying'; if (hasValidWing) res.wingPlane.status = 'flying';
      const leadSpec = RECON_CATALOG[res.plane.type], wingSpec = hasValidWing ? RECON_CATALOG[res.wingPlane.type] : null;
      const fakeUnit = { lead: { plane: res.plane, ship: res.ship, spec: leadSpec }, wing: hasValidWing ? { plane: res.wingPlane, ship: wingShip, spec: wingSpec } : null, count: hasValidWing ? 2 : 1, cruiseKt: hasValidWing ? Math.min(leadSpec.cruiseKt, wingSpec.cruiseKt) : leadSpec.cruiseKt, maxRangeNm: hasValidWing ? Math.min(leadSpec.maxRangeNm, wingSpec.maxRangeNm) : leadSpec.maxRangeNm, visWidthNm: hasValidWing ? Math.round(((leadSpec.visWidthNm + wingSpec.visWidthNm) * 0.5) * 1.2) : leadSpec.visWidthNm, radar: !!(leadSpec.radar || (wingSpec && wingSpec.radar)) };
      gameState.activeReconMissions.push(buildReconMissionObj(res.tf, fakeUnit, { lineNo: dq.lineNo, bearing: dq.bearing, points: dq.relPts.map(rp => ({ x: res.tf.x + rp.dx, y: res.tf.y + rp.dy })) }, dq.shadowOnDetect, isDawnLaunch));
      addLog('索敵', `【遅延発艦完了】${res.tf.name} 第${dq.lineNo}索敵線（${dq.planeType}${(dq.unitCount === 2 && !hasValidWing) ? '（2番機喪失・損傷のため単機発艦）' : (hasValidWing ? '×2機ペア' : '')}・${res.ship.name}）が${isDawnLaunch ? '黎明05:00に' : '1時間遅れで'}発艦！`);
    }
    gameState.delayedReconQueue = stillWaiting;
  }
  const sweepSegments = [], remaining = [], shadowDetectedMap = {};
  const loseAllMissionPlanes = (m, res) => { if (res.plane && res.plane.status !== 'lost') { res.plane.status = 'lost'; applyPermanentCvReconLoss(res.ship, m.planeType, 1); } if (res.wingPlane && !m.wingLost && res.wingPlane.status !== 'lost') { res.wingPlane.status = 'lost'; applyPermanentCvReconLoss(res.wingShip || res.ship, m.wingPlaneType || m.planeType, 1); } };
  for (const m of gameState.activeReconMissions) {
    const resolved = resolveMotherFleet(m), parentTf = resolved.tf, parentBase = resolved.base; if (parentTf) m.tfId = parentTf.id;
    const ownerTag = parentBase ? `${parentBase.shortName}機` : (resolved.ship ? `${resolved.ship.name}機` : ''), homePt = parentBase ? { x: parentBase.x, y: parentBase.y } : ((parentTf && resolved.isAlive) ? { x: parentTf.x, y: parentTf.y } : m.route[3]);
    m.prevPos = { x: m.pos.x, y: m.pos.y }; const unitCnt = getMissionUnitCount(m), pairLabel = unitCnt === 2 ? '×2機ペア' : '', preFuel = evaluateMissionFuelState(m);
    if (preFuel.remHours <= 0) { loseAllMissionPlanes(m, resolved); if (!tryMundaCrewRescue(m.pos.x, m.pos.y, `${m.planeType}(${ownerTag})`, unitCnt, '燃料枯渇')) addLog('索敵', `【燃料枯渇・未帰還】${m.planeType}${pairLabel}(${ownerTag}) が滞空限界を超過し燃料切れにより海上へ不時着喪失！`); continue; }
    const flyableHours = Math.min(1.0, preFuel.remHours); m.elapsedHours = Math.min(preFuel.maxEnduranceHours, (m.elapsedHours || 0) + flyableHours);
    const segVisWidth = getMissionSegmentVisWidth(m, tod);
    if (m.mode === 'shadow') {
      const targetEnemy = getActiveTaskForces('enemy').find(t => t.id === m.shadowTargetId), nextPos = targetEnemy ? { x: targetEnemy.x, y: targetEnemy.y } : m.pos;
      if (targetEnemy && checkEnemyCapInterception(m, m.pos, nextPos, tod)) continue;
      const fuelPre = evaluateMissionFuelState(m, nextPos, targetEnemy);
      if (!targetEnemy) { releaseMissionToReturn(m, `【触接終了】${m.planeType}${pairLabel} は目標艦隊が撃滅・離脱したため触接を終了し帰投を開始。`); remaining.push(m); continue; }
      if (tod.key === 'night' && !m.hasRadar) { releaseMissionToReturn(m, `【触接喪失】日没・夜間視界不良により ${m.planeType}${pairLabel}（電探なし）が敵艦隊を見失い帰投を開始。`); remaining.push(m); continue; }
      if (fuelPre.shouldAbortNextTurn) { releaseMissionToReturn(m, `【燃料限界・触接離脱】${m.planeType}${pairLabel}(${ownerTag}) が残燃料限界（残${fuelPre.remHours.toFixed(1)}h / 帰投必要${fuelPre.reqReturnHours.toFixed(1)}h）のため ${targetEnemy.name} との触接を打ち切り帰投開始！`, true); remaining.push(m); continue; }
      m.flownDistNm = (m.flownDistNm || 0) + Math.max(25, Math.round(m.cruiseKt * 0.35)); m.shadowTurns = (m.shadowTurns || 0) + 1; m.heading = Math.round(calcBearing(m.pos.x, m.pos.y, targetEnemy.x, targetEnemy.y)) || targetEnemy.heading; m.pos = { x: targetEnemy.x, y: targetEnemy.y }; m.trail.push({ x: m.pos.x, y: m.pos.y }); if (m.trail.length > 18) m.trail.shift();
      if (resolved.plane) resolved.plane.status = 'shadowing'; if (resolved.wingPlane && !m.wingLost) resolved.wingPlane.status = 'shadowing';
      sweepSegments.push({ ax: m.pos.x, ay: m.pos.y, bx: m.pos.x, by: m.pos.y, visWidth: Math.max(14, segVisWidth * 1.15), isAirborne: true, isShadowing: true, mission: m, sourceName: `${m.planeType}${pairLabel}[触接]` });
      if (!shadowDetectedMap[targetEnemy.id] || shadowDetectedMap[targetEnemy.id].shadowTurns < m.shadowTurns) shadowDetectedMap[targetEnemy.id] = m;
      remaining.push(m); continue;
    }
    if (m.mode === 'patrol' && m.legIndex < 2) { const patrolFuel = evaluateMissionFuelState(m); if (patrolFuel.shouldAbortNextTurn) releaseMissionToReturn(m, `【燃料限界・索敵打切】${m.planeType}${pairLabel}(${ownerTag}) が残燃料限界（残${patrolFuel.remHours.toFixed(1)}h / 帰投必要${patrolFuel.reqReturnHours.toFixed(1)}h）に達したため予定索敵線を打ち切り帰投開始。`, true); }
    let remDist = m.cruiseKt * flyableHours, completed = false, shotDown = false, guard = 0;
    while (remDist > 0.1 && !completed && !shotDown && guard++ < 10) {
      let targetPt = m.legIndex === 2 ? homePt : m.route[m.legIndex + 1]; if (m.legIndex === 2) m.route[3] = targetPt;
      const d = calcDist(m.pos.x, m.pos.y, targetPt.x, targetPt.y), stepStart = { x: m.pos.x, y: m.pos.y }; let stepEnd;
      if (d <= remDist) { stepEnd = { x: targetPt.x, y: targetPt.y }; if (checkEnemyCapInterception(m, stepStart, stepEnd, tod)) { shotDown = true; break; } m.pos = stepEnd; remDist -= d; m.flownDistNm = (m.flownDistNm || 0) + d; m.trail.push({ x: m.pos.x, y: m.pos.y }); sweepSegments.push({ ax: stepStart.x, ay: stepStart.y, bx: m.pos.x, by: m.pos.y, visWidth: segVisWidth, isAirborne: true, isShadowing: false, mission: m, sourceName: `${m.planeType}${pairLabel}` }); if (m.legIndex < 2) m.legIndex += 1; else { m.mode = 'rtb'; completed = true; } }
      else { const ratio = remDist / d; stepEnd = { x: m.pos.x + (targetPt.x - m.pos.x) * ratio, y: m.pos.y + (targetPt.y - m.pos.y) * ratio }; if (checkEnemyCapInterception(m, stepStart, stepEnd, tod)) { shotDown = true; break; } m.pos = stepEnd; m.heading = Math.round(calcBearing(stepStart.x, stepStart.y, m.pos.x, m.pos.y)); m.flownDistNm = (m.flownDistNm || 0) + remDist; m.trail.push({ x: m.pos.x, y: m.pos.y }); sweepSegments.push({ ax: stepStart.x, ay: stepStart.y, bx: m.pos.x, by: m.pos.y, visWidth: segVisWidth, isAirborne: true, isShadowing: false, mission: m, sourceName: `${m.planeType}${pairLabel}` }); remDist = 0; }
      if (m.legIndex === 2 && m.mode === 'patrol') m.mode = 'rtb';
    }
    if (shotDown) continue;
    if (!completed && evaluateMissionFuelState(m).remHours <= 0.01) { loseAllMissionPlanes(m, resolved); if (!tryMundaCrewRescue(m.pos.x, m.pos.y, `${m.planeType}(${ownerTag})`, unitCnt, '燃料枯渇')) addLog('索敵', `【燃料枯渇・未帰還】${m.planeType}${pairLabel}(${ownerTag}) が帰還先へ到達する前に残燃料を使い果たし海上へ不時着喪失！`); continue; }
    if (completed) {
      const fin = resolveMotherFleet(m), recLogs = [];
      if (fin.base) {
        const recoverBasePlane = plane => { if (!plane || plane.status === 'lost') return; if (tod.recoveryHazard > 0 && Math.random() < tod.recoveryHazard * 0.8) { if (Math.random() < (tod.key === 'night' ? 0.35 : 0.20)) { plane.status = 'lost'; recLogs.push({ status: 'lost', text: `【夜間/薄暮着水事故】${plane.type}(${fin.base.shortName}機) が視界不良下の着水に失敗し喪失！` }); } else { plane.status = 'maint'; plane.maintTurns = 2; recLogs.push({ status: 'damaged', text: `【ハードランディング】${plane.type}(${fin.base.shortName}機) が着水時にフロート損傷（整備2時間）。` }); } } else { plane.status = 'maint'; plane.maintTurns = 1; recLogs.push({ status: 'ok', text: `${plane.type}(${fin.base.shortName}機) が${fin.base.name}へ帰投・収容完了（整備中へ移行）。` }); } };
        recoverBasePlane(fin.plane); if (fin.wingPlane && !m.wingLost) recoverBasePlane(fin.wingPlane);
        if (recLogs.length === 2 && recLogs[0].status === 'ok' && recLogs[1].status === 'ok') addLog('索敵', `${m.lineNo ? `第${m.lineNo}索敵線 ` : ''}${m.planeType}×2機ペア(${fin.base.shortName}機) が${fin.base.name}へ帰投・収容完了（整備中へ移行）。`); else for (const rl of recLogs) addLog('索敵', rl.text);
      } else {
        const recoverOnePlane = (plane, ship, tf) => {
          if (!plane || plane.status === 'lost') return;
          const deckOk = ship && ship.hp > 0 && (isCarrierShip(ship) ? ship.subsystems.deck >= 30 : (ship.subsystems.bridge >= 25 && ship.subsystems.vital >= 20));
          if (!deckOk) { plane.status = 'lost'; applyPermanentCvReconLoss(ship, plane.type, 1); if (!tryMundaCrewRescue(m.pos.x, m.pos.y, `${plane.type}(${ship ? ship.name + '機' : '母艦喪失'})`, 1, '母艦喪失・収容不能')) recLogs.push({ status: 'lost', text: `【警告】${plane.type} は母艦${ship ? `「${ship.name}」` : ''}の沈没・離脱・航空設備大破により収容不能となり不時着喪失！` }); }
          else if (tod.recoveryHazard > 0) { const deckHpRatio = isCarrierShip(ship) ? (ship.subsystems.deck / 100) : (ship.hp / 100), hazardProb = Math.min(0.65, tod.recoveryHazard + Math.max(0, (1 - deckHpRatio) * 0.25)), periodLabel = tod.key === 'night' ? '夜間' : '薄暮', landMethod = isCarrierShip(ship) ? '着艦' : '夜間着水・揚収'; if (Math.random() < hazardProb) { if (Math.random() < (tod.key === 'night' ? 0.42 : 0.25)) { plane.status = 'lost'; applyPermanentCvReconLoss(ship, plane.type, 1); recLogs.push({ status: 'lost', text: `【${periodLabel}${landMethod}事故・喪失】${plane.type}(${ship.name}機) が視界不良下の${landMethod}に失敗し海没喪失！` }); } else { plane.status = 'maint'; plane.maintTurns = tod.key === 'night' ? 3 : 2; recLogs.push({ status: 'damaged', text: `【${periodLabel}ハードランディング】${plane.type}(${ship.name}機) が${landMethod}時に脚部・フロート損傷（整備完了まで${plane.maintTurns}時間）。` }); } } else { plane.status = 'maint'; plane.maintTurns = 1; recLogs.push({ status: 'ok', text: `${plane.type}(${ship.name}機) が${periodLabel}の悪視界を克服し${tf ? tf.name : ''}へ無事帰投・収容完了。` }); } }
          else { plane.status = 'maint'; plane.maintTurns = 1; recLogs.push({ status: 'ok', text: `${plane.type}(${ship.name}機) が${tf ? tf.name : ''}へ帰投・収容完了（整備中へ移行）。` }); }
        };
        recoverOnePlane(fin.plane, fin.ship, fin.tf); if (fin.wingPlane && !m.wingLost) recoverOnePlane(fin.wingPlane, fin.wingShip || fin.ship, fin.wingTf || fin.tf);
        if (recLogs.length === 2 && recLogs[0].status === 'ok' && recLogs[1].status === 'ok') { const lineTag = m.lineNo ? `第${m.lineNo}索敵線 ` : '', shipNames = fin.ship && (fin.wingShip || fin.ship) !== fin.ship ? `${fin.ship.name}・${fin.wingShip.name}` : (fin.ship ? fin.ship.name : ''), tfNames = fin.tf && (fin.wingTf || fin.tf) !== fin.tf ? `${fin.tf.name}／${fin.wingTf.name}` : (fin.tf ? fin.tf.name : ''); addLog('索敵', `${lineTag}${m.planeType}×2機ペア(${shipNames}機) が${tfNames}へ帰投・収容完了（整備中へ移行）。`); } else for (const rl of recLogs) addLog('索敵', rl.text);
      }
    } else remaining.push(m);
  }
  gameState.activeReconMissions = remaining;
  for (const tf of getActiveTaskForces('allied')) sweepSegments.push({ ax: tf.x, ay: tf.y, bx: tf.x, by: tf.y, visWidth: (hasSharedRadar(tf) ? 38 : 22) * tod.visFactor * getTaskForceFatigueSummary(tf).tier.visMult, isAirborne: false, isShadowing: false, mission: null, sourceName: `${tf.name}見張り/電探` });
  for (const { base: bTgt, fn: recFn } of [{ base: getBaseById('BASE_HENDERSON'), fn: recordHendersonReconIntel }, { base: getBaseById('BASE_TULAGI'), fn: recordTulagiReconIntel }]) {
    if (!bTgt) continue; let bestSeg = null, bestDist = Infinity;
    for (const seg of sweepSegments) { const bRange = seg.isAirborne ? Math.max(24, seg.visWidth * 1.05) : (seg.visWidth * 0.85), d = pointToSegmentDist(bTgt.x, bTgt.y, seg.ax, seg.ay, seg.bx, seg.by); if (d <= bRange && d < bestDist && (seg.isAirborne || !getBlockingIsland(seg.ax, seg.ay, bTgt.x, bTgt.y))) { bestDist = d; bestSeg = seg; } }
    if (bestSeg) recFn(bestSeg.sourceName, (bestSeg.isAirborne && (bestDist <= 22 || (bestSeg.mission && getMissionUnitCount(bestSeg.mission) === 2) || tod.key === 'day')) ? 2 : 1);
  }
  const mundaBase = getBaseById('BASE_MUNDA'), mundaLookoutActive = !!(mundaBase && isBaseOperational(mundaBase)), detected = new Set(), occluded = new Set();
  for (const enemy of getActiveTaskForces('enemy')) {
    let minDist = Infinity, bestSeg = null; const enemySquall = getSquallAt(enemy.x, enemy.y);
    for (const seg of sweepSegments) {
      const effSegVis = seg.visWidth * (enemySquall ? (seg.isAirborne ? 0.42 : 0.65) : 1.0), d = pointToSegmentDist(enemy.x, enemy.y, seg.ax, seg.ay, seg.bx, seg.by);
      if (d <= effSegVis) { if (!seg.isAirborne) { const blocker = getBlockingIsland(seg.ax, seg.ay, enemy.x, enemy.y); if (blocker) { const k = `${seg.sourceName}_${blocker.name}`; if (!occluded.has(k)) { occluded.add(k); addLog('索敵', `${seg.sourceName} 方向に感応あるも、${blocker.name}の島影により電探/視界遮蔽。`); } continue; } } if (d < minDist) { minDist = d; bestSeg = seg; } }
    }
    let mundaSpotted = false, mundaDistNm = 0;
    if (!bestSeg && mundaLookoutActive) {
      const dMunda = calcDist(mundaBase.x, mundaBase.y, enemy.x, enemy.y), effMundaVis = mundaBase.radiusNm * (tod.key === 'night' ? 0.5 : 1.0) * (enemySquall ? 0.5 : 1.0);
      if (dMunda <= effMundaVis && !getBlockingIsland(mundaBase.x, mundaBase.y, enemy.x, enemy.y)) { mundaSpotted = true; mundaDistNm = Math.round(dMunda); bestSeg = { ax: mundaBase.x, ay: mundaBase.y, bx: mundaBase.x, by: mundaBase.y, visWidth: Math.max(8, effMundaVis), isAirborne: false, isShadowing: false, mission: null, sourceName: 'ムンダ監視哨・沿岸見張り' }; minDist = dMunda; }
    }
    if (bestSeg) {
      detected.add(enemy.id); const isPairHit = bestSeg.isAirborne && bestSeg.mission && getMissionUnitCount(bestSeg.mission) === 2;
      if (bestSeg.isAirborne && bestSeg.mission && bestSeg.mission.mode === 'patrol' && bestSeg.mission.legIndex < 2) {
        const m = bestSeg.mission, res = resolveMotherFleet(m), shadowAllowed = res.base?.reconPlan ? (res.base.reconPlan.shadowOnDetect !== false) : (res.tf?.reconPlan ? (res.tf.reconPlan.shadowOnDetect !== false) : m.shadowOnDetect), existingShadowers = gameState.activeReconMissions.filter(x => x.mode === 'shadow' && x.shadowTargetId === enemy.id).length, fuelCheck = evaluateMissionFuelState(m, { x: enemy.x, y: enemy.y }, enemy), canShadowNextTurn = !fuelCheck.shouldAbortNextTurn && !(tod.key === 'night' && !m.hasRadar), ownerTag = res.base ? `${res.base.shortName}機` : (res.ship ? `${res.ship.name}機` : '');
        if (shadowAllowed && existingShadowers < 2 && canShadowNextTurn) {
          if (isPairHit && res.wingPlane && !m.wingLost) {
            res.wingPlane.status = 'flying'; const wingIsBase = !!(res.base || m.originType === 'base');
            gameState.activeReconMissions.push({ ...m, id: 'RM_' + res.wingPlane.id + '_RTB_' + gameState.turn, originType: wingIsBase ? 'base' : 'tf', baseId: wingIsBase ? (res.base ? res.base.id : m.baseId) : null, baseShortName: wingIsBase ? (res.base ? res.base.shortName : m.baseShortName) : null, tfId: wingIsBase ? (res.base ? res.base.id : m.baseId) : ((res.wingTf || res.tf)?.id || m.tfId), motherShipId: wingIsBase ? null : (res.wingShip || res.ship).id, squadronId: res.wingPlane.id, shipId: wingIsBase ? null : (res.wingShip || res.ship).id, planeId: res.wingPlane.id, wingShipId: null, wingSlotId: null, wingLost: false, planeType: m.wingPlaneType || m.planeType, wingPlaneType: null, baseVisWidth: Math.max(22, Math.round(m.baseVisWidth / 1.2)), pos: { x: enemy.x, y: enemy.y }, prevPos: { x: enemy.x, y: enemy.y }, trail: [{ x: enemy.x, y: enemy.y }], mode: 'rtb', legIndex: 2 });
            Object.assign(m, { wingShipId: null, wingSlotId: null, wingPlaneType: null, wingLost: false, baseVisWidth: Math.max(22, Math.round(m.baseVisWidth / 1.2)), mode: 'shadow', shadowTargetId: enemy.id, shadowTurns: 1, pos: { x: enemy.x, y: enemy.y } });
            if (res.plane) res.plane.status = 'shadowing'; if (!shadowDetectedMap[enemy.id]) shadowDetectedMap[enemy.id] = m;
            addLog('索敵', `【ペア役割分担・触接移行】${m.planeType}ペア(${ownerTag})が敵艦隊を発見！ 1番機が上空で触接監視に残り、2番機が詳報携行で帰投開始！`);
          } else { Object.assign(m, { mode: 'shadow', shadowTargetId: enemy.id, shadowTurns: 1, pos: { x: enemy.x, y: enemy.y } }); if (res.plane) res.plane.status = 'shadowing'; if (!shadowDetectedMap[enemy.id]) shadowDetectedMap[enemy.id] = m; addLog('索敵', `【触接移行】${m.planeType}(${ownerTag}) が敵艦隊を発見し上空で触接へ移行（残燃料${fuelCheck.remHours.toFixed(1)}h / 帰投必要${fuelCheck.reqReturnHours.toFixed(1)}h）。`); }
        } else if (shadowAllowed && existingShadowers < 2 && !canShadowNextTurn) addLog('索敵', `${m.planeType}(${ownerTag}) が敵艦隊を発見するも、${(tod.key === 'night' && !m.hasRadar) ? '夜間視界不良' : `残燃料余裕不足（残${fuelCheck.remHours.toFixed(1)}h / 帰投${fuelCheck.reqReturnHours.toFixed(1)}h）`}のため触接を見送り。`);
      }
      const activeShadower = shadowDetectedMap[enemy.id] || gameState.activeReconMissions.find(x => x.mode === 'shadow' && x.shadowTargetId === enemy.id), isShadowed = !!activeShadower, shadowTurns = activeShadower ? (activeShadower.shadowTurns || 1) : 0;
      const isDawnHit = bestSeg.isAirborne && bestSeg.mission && isDawnSearchActive(bestSeg.mission, gameState.hour), ratio = (minDist / Math.max(1, bestSeg.visWidth)) * (isDawnHit ? 0.78 : 1.0) * (isPairHit ? 0.82 : 1.0);
      const rawLevel = mundaSpotted ? (mundaDistNm <= 10 ? 2 : 1) : (ratio <= 0.42 ? 3 : (ratio <= 0.78 ? 2 : 1)), prev = gameState.contacts[enemy.id];
      let level = prev && prev.isLive ? Math.max(prev.level, rawLevel) : rawLevel;
      if (isShadowed && shadowTurns >= 2) level = Math.min(3, Math.max(level, prev ? prev.level + 1 : rawLevel + 1));
      const report = buildWartimeContactReport(enemy, level), leveledUp = prev && prev.isLive && level > prev.level, isNew = !prev || !prev.isLive || leveledUp;
      gameState.contacts[enemy.id] = { enemyId: enemy.id, isLive: true, isShadowed, shadowTurns, level, lastSeenTurn: gameState.turn, lastSeenClock: formatClock(gameState.hour), lkpX: enemy.x, lkpY: enemy.y, estHeading: enemy.heading, estMaxSpeed: getTaskForceSpeed(enemy) || 28, aouRadiusNm: level === 1 ? 18 : 0, title: report.title, shipsText: report.shipsText };
      if (mundaSpotted) { if (isNew) addLog('索敵', `🔭【ムンダ監視哨・沿岸通報】ニュージョージア島ムンダの海軍見張り哨が水平線上に敵艦影（距離${mundaDistNm}nm・針路${enemy.heading}°）を視認通報！ ${report.title}`); }
      else { if (leveledUp) addLog('索敵', `【識別精度上昇 Lv.${prev.level}→Lv.${level}】触接機による継続監視(${shadowTurns}時間目)により敵編制を詳細識別：${report.title}`); else if (isNew) addLog('索敵', `${isDawnHit ? '🌅【黎明索敵捕捉】' : ''}【敵発見 Lv.${level}】${bestSeg.sourceName} が敵部隊を捕捉！ ${report.title}（針路${enemy.heading}°）`); }
    }
  }
  for (const enemyId of Object.keys(gameState.contacts)) {
    const c = gameState.contacts[enemyId], enemy = getActiveTaskForces('enemy').find(t => t.id === enemyId);
    if (!enemy) { delete gameState.contacts[enemyId]; clearStrikeTargetIfMatches(enemyId, '敵目標が撃滅・離脱されたため航空攻撃目標を解除。'); continue; }
    if (!detected.has(enemyId)) {
      if (c.isLive) { c.isLive = false; c.isShadowed = false; c.shadowTurns = 0; addLog('索敵', `【接触喪失】${c.title} を見失う。最終視認地点(${c.lastSeenClock})を記録。`); }
      const elapsed = gameState.turn - c.lastSeenTurn;
      if (elapsed >= 4) { delete gameState.contacts[enemyId]; addLog('索敵', `【追跡情報消滅】${c.title} は最終確認から4時間経過のため推定航行圏が消失。`); clearStrikeTargetIfMatches(enemyId, '最終視認情報の消失に伴い航空攻撃目標を自動解除。'); }
      else c.aouRadiusNm = Math.round(elapsed * c.estMaxSpeed);
    }
  }
}
function clearStrikeTargetIfMatches(targetId, reason) { for (const tf of getActiveTaskForces('allied')) if (tf.strikeTargetId === targetId) { tf.strikeTargetId = null; addLog('航空', `${tf.name}: ${reason}`); } for (const b of gameState.bases) if (b.side === 'allied' && b.strikeTargetId === targetId) { b.strikeTargetId = null; addLog('航空', `${b.name}: ${reason}`); } }
function buildWartimeContactReport(enemyTf, level) {
  const alive = getAliveShips(enemyTf); if (level === 1) return { title: '敵艦隊（艦種・隻数不明 ？／誤差円内）', shipsText: ['艦影不鮮明（？隻）'] };
  const typeMap = { CV: '敵空母', CVL: '敵軽空母', AV: '敵水上機母艦', BB: '敵戦艦', CA: '敵重巡', CL: '敵軽巡', DD: '敵駆逐艦', AP: '敵輸送船' };
  if (level === 3) return { title: `${enemyTf.name}（${alive.length}隻・識別完了）`, shipsText: alive.map(s => `${s.name}（${s.type}・${s.className}）`) };
  const list = [...alive]; if (list.length > 2 && Math.random() < 0.45) list.pop();
  const shipsText = list.map(s => { let dispType = s.type, dispClass = s.className; if (Math.random() < 0.45) { if (s.type === 'DD' && Math.random() < 0.4) dispType = 'CL'; else if (s.type === 'CA' && Math.random() < 0.35) dispType = 'BB'; const pool = MISID_CLASSES.enemy[dispType] || [s.className]; dispClass = pool[Math.floor(Math.random() * pool.length)]; } return `${typeMap[dispType] || '敵艦'} ${dispClass}(推定)`; });
  return { title: `敵部隊（推定${shipsText.length}隻）`, shipsText };
}
function recoverCarrierStrikePlanes(tf, launches, survRoles, tod, contextLabel, isDiverted = false) {
  const totalSurviving = (survRoles.vf || 0) + (survRoles.vb || 0) + (survRoles.vt || 0); if (totalSurviving <= 0) return;
  const operationalCvs = [];
  for (const item of launches) { let ship = tf.ships.find(s => s.id === item.shipId) || gameState.taskForces.filter(t => !t.retreated).flatMap(t => t.ships).find(s => s.id === item.shipId); if (isCarrierDeckOperational(ship)) operationalCvs.push({ ship, item }); }
  if (!operationalCvs.length) for (const s of getAliveShips(tf)) if (isCarrierDeckOperational(s)) operationalCvs.push({ ship: s, item: { vf: 1, vb: 1, vt: 1 } });
  const isCongested = operationalCvs.some(c => c.ship.deckStatus === 'recovering'), baseHazard = (tod?.recoveryHazard > 0 ? tod.recoveryHazard : 0) + (isDiverted ? 0.10 : 0) + (isCongested ? 0.08 : 0);
  const accLoss = (baseHazard > 0 && Math.random() < baseHazard) ? Math.min(totalSurviving, (tod && tod.key === 'night') ? (1 + Math.floor(Math.random() * 3)) : 1) : 0;
  let remVf = survRoles.vf || 0, remVb = survRoles.vb || 0, remVt = survRoles.vt || 0;
  for (let i = 0; i < accLoss; i++) { if (remVt > 0) remVt--; else if (remVb > 0) remVb--; else if (remVf > 0) remVf--; }
  if (accLoss > 0 && tf.side === 'allied') addLog('航空', `【${isCongested ? '着艦デッキ混雑' : (isDiverted ? '緊急代替着艦' : (tod.key === 'night' ? '夜間' : '薄暮'))}事故】${tf.name} への収容時に ${accLoss}機が着艦失敗・海没喪失！`);
  const usableTotal = remVf + remVb + remVt; if (usableTotal <= 0) return;
  if (!operationalCvs.length) { if (tf.side === 'allied' && !tryMundaCrewRescue(tf.x, tf.y, `${tf.name}帰還攻撃隊`, usableTotal, '着艦不能')) addLog('航空', `【収容不能・未帰還】${tf.name} の帰還攻撃隊 ${usableTotal}機は着艦可能な空母がなく不時着喪失！`); return; }
  const distributeRole = (roleKey, totalCount) => {
    if (totalCount <= 0) return; let valid = operationalCvs.filter(c => c.ship.airGroup[roleKey]); if (!valid.length && isDiverted) valid = operationalCvs; if (!valid.length) return;
    const wSum = valid.reduce((a, c) => a + Math.max(1, c.item[roleKey] || 0), 0); let assigned = 0;
    valid.forEach((c, idx) => { const share = (idx === valid.length - 1) ? Math.max(0, totalCount - assigned) : Math.round(totalCount * (Math.max(1, c.item[roleKey] || 0) / wSum)); assigned += share; const slot = c.ship.airGroup[roleKey] || c.ship.airGroup.vt || c.ship.airGroup.vb || c.ship.airGroup.vf; if (slot) { slot.count = Math.min(isDiverted ? Math.round(slot.max * 1.35) : slot.max, slot.count + share); c.ship.strikeReady = getAirGroupTotalCount(c.ship.airGroup); } });
  };
  distributeRole('vf', remVf); distributeRole('vb', remVb); distributeRole('vt', remVt);
  const busyCvs = [], abortedConvCvs = [];
  for (const c of operationalCvs) if ((c.ship.fire || 0) < 35) { if (c.ship.deckStatus === 'converting') { c.ship.targetOrdnance = c.ship.vtOrdnance; abortedConvCvs.push(c.ship.name); } c.ship.deckStatus = 'recovering'; c.ship.deckTimer = 1; busyCvs.push(c.ship.name); }
  if (tf.side === 'allied') {
    const parts = [['艦戦', remVf], ['艦爆', remVb], ['艦攻', remVt]].filter(([, n]) => n > 0).map(([k, n]) => `${k}${n}`), abortNote = abortedConvCvs.length ? `／${abortedConvCvs.join('・')}の兵装換装は着艦優先のため中断` : '';
    addLog('航空', `【${isDiverted ? '代替空母緊急収容' : '攻撃隊帰投収容'}】${tf.name}（${operationalCvs.map(c => c.ship.name).join('・')}）へ帰還攻撃隊 計${usableTotal}機（${parts.join('/')}）が${contextLabel}${busyCvs.length ? `（${busyCvs.join('・')}は着艦収容作業中[所要1h]へ移行・新規発艦準備/換装一時停止＆甲板誘爆リスク上昇${abortNote}）` : ''}。`);
  }
}
function recoverBaseStrikePlanes(base, survRoles, tod) {
  if (!base?.airGroup) return; const ag = base.airGroup, totalSurv = (survRoles.vf || 0) + (survRoles.vb || 0) + (survRoles.vt || 0) + (survRoles.fb || 0); if (totalSurv <= 0) return;
  const isDamagedRunway = base.kind === 'airfield' && !isBaseOperational(base), crashProb = (isDamagedRunway ? 0.35 : 0) + ((tod?.recoveryHazard > 0) ? tod.recoveryHazard * 0.65 : 0);
  const crashLoss = (crashProb > 0 && Math.random() < crashProb) ? Math.min(totalSurv, isDamagedRunway ? Math.max(1, Math.round(totalSurv * (0.18 + Math.random() * 0.17))) : 1) : 0;
  let rVf = survRoles.vf || 0, rVb = survRoles.vb || 0, rVt = survRoles.vt || 0, rFb = survRoles.fb || 0;
  for (let i = 0; i < crashLoss; i++) { if (rVt > 0) rVt--; else if (rVb > 0) rVb--; else if (rFb > 0) rFb--; else if (rVf > 0) rVf--; }
  ag.vf = Math.min(ag.vfMax, ag.vf + rVf); ag.vb = Math.min(ag.vbMax, ag.vb + rVb); ag.vt = Math.min(ag.vtMax, ag.vt + rVt);
  if ('fb' in ag) ag.fb = Math.min(ag.fbMax || 0, (ag.fb || 0) + rFb);
  const usable = rVf + rVb + rVt + rFb;
  if (isDamagedRunway) { base.strikeCooldown = Math.max(base.strikeCooldown || 0, 2); addLog('航空', `⚠️【滑走路被弾下・強行着陸】${base.name}帰還航空隊 ${totalSurv}機は未舗装滑走路損傷（耐久${base.runwayHp}%）の中を強行着陸${crashLoss > 0 ? `し ${crashLoss}機が着陸事故で喪失（${usable}機収容）` : 'し全機収容完了'}。`); }
  else if (base.side === 'allied') addLog('航空', `🛬【基地航空隊帰還】${base.name}航空隊 ${usable}機が基地へ帰投・着陸完了${crashLoss > 0 ? `（悪視界着陸事故-${crashLoss}機）` : ''}。`);
}
const getDefCapFdoMultiplier = (defTf, defBase) => defBase ? (defBase.id === 'BASE_HENDERSON' ? 1.15 : 1.0) : (!defTf ? 1.0 : (hasSharedRadar(defTf) ? 1.30 : 0.85));
function executeAirCombatIntercept(launchVf, launchVb, launchVtTorp, launchVtBomb, defCap, launchFb = 0, atkAccMult = 1.0, defAccMult = 1.0, defFdoMult = 1.0) {
  const launchVtTotal = launchVtTorp + launchVtBomb, totalStrikerPlanes = launchVb + launchVtTotal + launchFb, effDefCap = defCap > 0 ? Math.max(1, Math.round(defCap * defFdoMult)) : 0;
  const defCapLost = defCap > 0 && launchVf > 0 ? Math.min(defCap, Math.round(launchVf * (0.24 + Math.random() * 0.14) * atkAccMult / Math.max(0.85, defFdoMult * 0.9))) : 0;
  const vfLost = Math.min(launchVf, Math.round(effDefCap * (0.28 + Math.random() * 0.14) * defAccMult));
  const bomberCapLoss = Math.min(Math.max(0, totalStrikerPlanes - 2), Math.round(Math.max(0, effDefCap - Math.round(launchVf * 0.78 * atkAccMult)) * (0.24 + Math.random() * 0.14) * defAccMult));
  const fbLost = launchFb > 0 ? Math.min(launchFb, Math.round(bomberCapLoss * (launchFb / Math.max(1, totalStrikerPlanes)) * 1.25)) : 0;
  const remBomberLoss = Math.max(0, bomberCapLoss - fbLost), vtLost = Math.min(launchVtTotal, Math.round(remBomberLoss * 0.62)), vbLost = Math.min(launchVb, Math.max(0, remBomberLoss - vtLost));
  const survVf = Math.max(0, launchVf - vfLost), survVb = Math.max(0, launchVb - vbLost), survFb = Math.max(0, launchFb - fbLost), torpShare = launchVtTotal > 0 ? (launchVtTorp / launchVtTotal) : 1;
  return { defCapLost, vfLost, vbLost, vtLost, fbLost, survVf, survVb, survVtTorp: Math.max(0, launchVtTorp - Math.round(vtLost * torpShare)), survVtBomb: Math.max(0, launchVtBomb - Math.max(0, vtLost - Math.round(vtLost * torpShare))), survFb, fdoActive: defFdoMult > 1.05 };
}
const getStrikeMissionPlaneCount = sm => (sm.vf || 0) + (sm.vb || 0) + (sm.vtTorp || 0) + (sm.vtBomb || 0) + (sm.fb || 0);
const getStrikeMissionBomberCount = sm => (sm.vb || 0) + (sm.vtTorp || 0) + (sm.vtBomb || 0) + (sm.fb || 0);
function switchStrikeMissionToRtb(sm, isBingo = false) { sm.mode = 'rtb'; if (isBingo) sm.bingoRtb = true; const dest = resolveStrikeRecoveryDestination(sm); sm.originX = dest.x; sm.originY = dest.y; if (calcDist(sm.pos.x, sm.pos.y, dest.x, dest.y) > 0.5) sm.heading = Math.round(calcBearing(sm.pos.x, sm.pos.y, dest.x, dest.y)); return dest; }
function evaluateStrikeFuelState(sm) {
  const cruiseKt = Math.max(1, sm.cruiseKt || 160), maxHours = sm.maxEnduranceHours || (sm.originType === 'base' ? 4.2 : 3.8), elapsed = sm.elapsedHours || 0, remHours = Math.max(0, maxHours - elapsed);
  const orig = getStrikeMissionOriginPt(sm), distHome = calcDist(sm.pos.x, sm.pos.y, orig.x, orig.y), reqRetHours = distHome / cruiseKt;
  return { maxHours, elapsed, remHours, distHome, reqRetHours, fuelPct: Math.max(0, Math.min(100, Math.round((remHours / Math.max(0.1, maxHours)) * 100))), isBingo: sm.mode === 'outbound' && remHours <= reqRetHours + 0.35, isExhausted: remHours <= 0.01 };
}
function updateStrikeOutboundGuidance(sm) {
  const tgtBase = getBaseById(sm.targetId); if (tgtBase) { sm.aimX = tgtBase.x; sm.aimY = tgtBase.y; sm.guidanceMode = 'base'; return { x: tgtBase.x, y: tgtBase.y }; }
  const tgtTf = getActiveTaskForces().find(t => t.id === sm.targetId);
  if (sm.side === 'allied') {
    const shadower = gameState.activeReconMissions.find(m => m.mode === 'shadow' && m.shadowTargetId === sm.targetId), contact = gameState.contacts[sm.targetId];
    if (shadower && tgtTf) { const prevMode = sm.guidanceMode; sm.aimX = tgtTf.x; sm.aimY = tgtTf.y; sm.guidanceMode = 'shadow'; if (prevMode !== 'shadow') { const res = resolveMotherFleet(shadower); addLog('航空', `📡【触接誘導リンク確立】${sm.originName} 攻撃隊が触接機(${shadower.planeType}${res.ship ? '・' + res.ship.name + '機' : ''})の誘導電文を受信！ 目標最新位置(${Math.round(tgtTf.x)},${Math.round(tgtTf.y)}／針路${tgtTf.heading}°)へ針路をリアルタイム修正！`); } }
    else if (contact?.isLive && tgtTf) { sm.aimX = tgtTf.x; sm.aimY = tgtTf.y; sm.guidanceMode = 'live'; }
    else if (contact) { if (sm.guidanceMode === 'shadow' || sm.guidanceMode === 'live') addLog('航空', `⚠️【触接誘導途絶】${sm.originName} 攻撃隊は目標へのリアルタイム誘導を失い、最終視認地点(${Math.round(contact.lkpX)},${Math.round(contact.lkpY)})へ直進中。`); sm.aimX = contact.lkpX; sm.aimY = contact.lkpY; sm.guidanceMode = 'lkp'; }
    else sm.guidanceMode = 'lkp';
  } else {
    const enemyReconNear = tgtTf && gameState.enemyReconMissions.some(em => calcDist(em.pos.x, em.pos.y, tgtTf.x, tgtTf.y) <= 35);
    if (tgtTf && (enemyReconNear || (gameState.alliedSpottedTimers[tgtTf.id] || 0) > 0)) { sm.aimX = tgtTf.x; sm.aimY = tgtTf.y; sm.guidanceMode = enemyReconNear ? 'shadow' : 'live'; } else sm.guidanceMode = 'lkp';
  }
  return { x: sm.aimX, y: sm.aimY };
}
function resolveMidAirStrikePassOvers(segMap, tod, moveState = null) {
  if (tod.key === 'night' || segMap.size < 2) return;
  const alliedOut = [], enemyOut = [];
  for (const sm of gameState.activeStrikeMissions) { const mSt = moveState ? moveState.get(sm.id) : null; if (sm.mode !== 'outbound' || getStrikeMissionPlaneCount(sm) <= 0 || !segMap.has(sm.id) || (mSt && (mSt.arrivedAtTarget || mSt.finished))) continue; (sm.side === 'allied' ? alliedOut : enemyOut).push(sm); }
  if (!alliedOut.length || !enemyOut.length) return;
  const encounteredPairs = new Set();
  for (const aSm of alliedOut) {
    if (getStrikeMissionPlaneCount(aSm) <= 0) continue; const aSeg = segMap.get(aSm.id);
    for (const eSm of enemyOut) {
      if (getStrikeMissionPlaneCount(eSm) <= 0) continue; const pairKey = `${aSm.id}|${eSm.id}`; if (encounteredPairs.has(pairKey)) continue;
      const eSeg = segMap.get(eSm.id), syncApp = syncedSegmentMinApproach(aSeg.ax, aSeg.ay, aSeg.bx, aSeg.by, eSeg.ax, eSeg.ay, eSeg.bx, eSeg.by);
      if (syncApp.dist > 26) continue; encounteredPairs.add(pairKey);
      const aOrig = aSm.originType === 'tf' ? resolveStrikeOriginTf(aSm).tf : null, eOrig = eSm.originType === 'tf' ? resolveStrikeOriginTf(eSm).tf : null;
      const aAcc = aOrig ? getTaskForceFatigueSummary(aOrig).tier.accMult : 1.0, eAcc = eOrig ? getTaskForceFatigueSummary(eOrig).tier.accMult : 1.0, aVf = aSm.vf || 0, eVf = eSm.vf || 0;
      if (aVf <= 0 && eVf <= 0) continue;
      const aVfLoss = eVf > 0 ? Math.min(aVf, Math.max(aVf >= 2 ? 1 : 0, Math.round(eVf * (0.20 + Math.random() * 0.12) * eAcc))) : 0;
      const eVfLoss = aVf > 0 ? Math.min(eVf, Math.max(eVf >= 2 ? 1 : 0, Math.round(aVf * (0.22 + Math.random() * 0.12) * aAcc))) : 0;
      aSm.vf = Math.max(0, aVf - aVfLoss); eSm.vf = Math.max(0, eVf - eVfLoss);
      const applyPassBomberSweep = (targetSm, attackerExcessVf, atkMult) => {
        const totB = getStrikeMissionBomberCount(targetSm); if (attackerExcessVf <= 0 || totB <= 0) return 0;
        const rawKill = Math.min(Math.max(0, totB - 1), Math.round(attackerExcessVf * (0.14 + Math.random() * 0.10) * atkMult)); if (rawKill <= 0) return 0; let rem = rawKill;
        if ((targetSm.fb || 0) > 0 && rem > 0) { const k = Math.min(targetSm.fb, rem); targetSm.fb -= k; rem -= k; }
        const vtTot = (targetSm.vtTorp || 0) + (targetSm.vtBomb || 0);
        if (vtTot > 0 && rem > 0) { const kVt = Math.min(vtTot, Math.ceil(rem * 0.6)), tRatio = (targetSm.vtTorp || 0) / vtTot, kTorp = Math.min(targetSm.vtTorp || 0, Math.round(kVt * tRatio)), kBomb = Math.min(targetSm.vtBomb || 0, kVt - kTorp); targetSm.vtTorp = Math.max(0, (targetSm.vtTorp || 0) - kTorp); targetSm.vtBomb = Math.max(0, (targetSm.vtBomb || 0) - kBomb); rem -= (kTorp + kBomb); }
        if ((targetSm.vb || 0) > 0 && rem > 0) { const kVb = Math.min(targetSm.vb, rem); targetSm.vb -= kVb; rem -= kVb; }
        return rawKill - rem;
      };
      const eBomberLoss = applyPassBomberSweep(eSm, Math.max(0, aSm.vf - eSm.vf), aAcc), aBomberLoss = applyPassBomberSweep(aSm, Math.max(0, eSm.vf - aSm.vf), eAcc);
      addLog('航空', `⚡【上空すれ違い空戦！】進撃中の ${aOrig ? aOrig.name : aSm.originName} 攻撃隊と敵攻撃編隊が洋上空域（同時刻最接近${Math.round(syncApp.dist)}nm）で遭遇・交戦！ 護衛戦闘機隊が巴戦を展開（味方喪失${aVfLoss + aBomberLoss}機[戦${aVfLoss}/攻爆${aBomberLoss}]／敵機撃墜${eVfLoss + eBomberLoss}機[戦${eVfLoss}/攻爆${eBomberLoss}]）。双方の残存編隊は進撃を続行！`);
    }
  }
}
function resolveTransitCapInterceptions(segMap, tod, moveState = null) {
  if (tod.key === 'night' || !segMap.size) return;
  for (const sm of gameState.activeStrikeMissions) {
    const mSt = moveState ? moveState.get(sm.id) : null;
    if (getStrikeMissionPlaneCount(sm) <= 0 || !segMap.has(sm.id) || (mSt && (mSt.finished || mSt.arrivedAtTarget))) continue;
    const seg = segMap.get(sm.id), oppSide = sm.side === 'allied' ? 'enemy' : 'allied', isAlliedStrike = sm.side === 'allied';
    if (!sm._transitCapChecked) sm._transitCapChecked = [];
    for (const defTf of getActiveTaskForces(oppSide)) {
      if (sm.mode === 'outbound' && defTf.id === sm.targetId) continue;
      const legKey = `${sm.mode}:${defTf.id}`; if (sm._transitCapChecked.includes(legKey)) continue;
      const capPlanes = getTaskForceCarrierSummary(defTf).totalCap; if (capPlanes <= 0) continue;
      const predDef = predictTaskForceNextPos(defTf, 1) || { x: defTf.x, y: defTf.y }, passDist = syncedSegmentMinApproach(seg.ax, seg.ay, seg.bx, seg.by, defTf.x, defTf.y, predDef.x, predDef.y).dist;
      if (passDist > 35) continue; sm._transitCapChecked.push(legKey);
      if (Math.random() >= Math.min(0.88, Math.max(0.24, (0.34 + capPlanes * 0.012) * (tod.key === 'day' ? 1.0 : 0.65) * (getSquallAt(defTf.x, defTf.y) ? 0.55 : 1.0)))) continue;
      const atkOrig = sm.originType === 'tf' ? resolveStrikeOriginTf(sm).tf : null, atkFat = atkOrig ? getTaskForceFatigueSummary(atkOrig).tier.accMult : 1.0, defFat = getTaskForceFatigueSummary(defTf).tier.accMult, transitCap = Math.max(1, Math.round(capPlanes * 0.68));
      const ac = executeAirCombatIntercept(sm.vf || 0, sm.vb || 0, sm.vtTorp || 0, sm.vtBomb || 0, transitCap, sm.fb || 0, atkFat, defFat, getDefCapFdoMultiplier(defTf, null));
      if (ac.defCapLost > 0) {
        const defCvs = getAliveShips(defTf).filter(s => isCarrierShip(s) && s.subsystems.deck >= 40 && s.airGroup?.vf?.count > 0), totalDefVf = defCvs.reduce((acc, cv) => acc + cv.airGroup.vf.count, 0); let remLoss = ac.defCapLost;
        defCvs.forEach((cv, idx) => { if (remLoss <= 0) return; const share = (idx === defCvs.length - 1) ? remLoss : Math.min(remLoss, Math.round(ac.defCapLost * (cv.airGroup.vf.count / Math.max(1, totalDefVf)))), actualLoss = Math.min(cv.airGroup.vf.count, share); cv.airGroup.vf.count -= actualLoss; cv.strikeReady = getAirGroupTotalCount(cv.airGroup); remLoss -= actualLoss; });
      }
      sm.vf = ac.survVf; sm.vb = ac.survVb; sm.vtTorp = ac.survVtTorp; sm.vtBomb = ac.survVtBomb; sm.fb = ac.survFb;
      const totalLost = ac.vfLost + ac.vbLost + ac.vtLost + ac.fbLost, remTotal = getStrikeMissionPlaneCount(sm), fdoTag = ac.fdoActive ? '[電探誘導]' : '[目視哨戒]', phaseLabel = sm.mode === 'outbound' ? '進撃中' : '帰投中', origLabel = atkOrig ? atkOrig.name : sm.originName;
      addLog('航空', isAlliedStrike ? `🛡️【通過CAP迎撃遭遇！】${phaseLabel}の ${origLabel} 攻撃隊が ${defTf.name} の上空圏（最接近${Math.round(passDist)}nm）を通過し、敵直掩CAP(${transitCap}機${fdoTag})の一撃離脱迎撃を受く！ 敵CAP撃墜${ac.defCapLost}機／味方喪失${totalLost}機[戦${ac.vfLost}/爆${ac.vbLost}/攻${ac.vtLost}]${remTotal > 0 ? `（残存${remTotal}機は飛行続行）` : '（全機喪失）'}。` : `🛡️【通過CAP一撃離脱迎撃！】${defTf.name} の電探・直掩CAP(${transitCap}機${fdoTag})が上空圏（最接近${Math.round(passDist)}nm）を通過中の${phaseLabel}敵攻撃隊を捕捉迎撃！ 敵機撃墜${totalLost}機[戦${ac.vfLost}/爆${ac.vbLost}/攻${ac.vtLost}${ac.fbLost > 0 ? `/低空${ac.fbLost}` : ''}]／味方直掩喪失${ac.defCapLost}機！`);
      if (remTotal <= 0 && mSt) mSt.arrivedAtTarget = false;
    }
  }
}
function resolveStrikeOriginTf(sm) {
  if (!sm || sm.originType !== 'tf') return { tf: null, alive: false, hasDeck: false };
  for (const l of (sm.launches || [])) for (const t of gameState.taskForces) { if (t.retreated) continue; const s = t.ships.find(sh => sh.id === l.shipId); if (s && s.hp > 0) return { tf: t, alive: true, hasDeck: getAliveShips(t).some(isCarrierDeckOperational) }; }
  const byId = gameState.taskForces.find(t => t.id === sm.originId);
  return (byId && !byId.retreated && getAliveShips(byId).length > 0) ? { tf: byId, alive: true, hasDeck: getAliveShips(byId).some(isCarrierDeckOperational) } : { tf: null, alive: false, hasDeck: false };
}
function resolveStrikeRecoveryDestination(sm) {
  if (sm.originType === 'base') { const b = getBaseById(sm.originId); return b ? { kind: 'base', base: b, tf: null, x: b.x, y: b.y, name: b.name, isDiverted: false } : { kind: 'lost', base: null, tf: null, x: sm.originX, y: sm.originY, name: sm.originName, isDiverted: false }; }
  const orig = resolveStrikeOriginTf(sm);
  if (orig.tf && orig.alive && orig.hasDeck) { sm.originId = orig.tf.id; sm.originName = orig.tf.name; return { kind: 'mother_cv', tf: orig.tf, x: orig.tf.x, y: orig.tf.y, name: orig.tf.name, isDiverted: false }; }
  const cruiseKt = Math.max(1, sm.cruiseKt || 160), maxHours = sm.maxEnduranceHours || 3.8, remHours = Math.max(0, maxHours - (sm.elapsedHours || 0)), maxReachNm = Math.max(120, remHours * cruiseKt + 35);
  let bestAltCv = null, bestAltDist = Infinity;
  for (const cand of getActiveTaskForces(sm.side)) { if (!getAliveShips(cand).some(isCarrierDeckOperational)) continue; const d = calcDist(sm.pos.x, sm.pos.y, cand.x, cand.y); if (d <= maxReachNm && d < bestAltDist) { bestAltCv = cand; bestAltDist = d; } }
  if (bestAltCv) { if (sm.side === 'allied' && sm.divertedToTfId !== bestAltCv.id) { sm.divertedToTfId = bestAltCv.id; addLog('航空', `📡【代替空母収容へ針路変更】${sm.originName} 帰還攻撃隊（計${getStrikeMissionPlaneCount(sm)}機）は母艦着艦不能のため、近接する ${bestAltCv.name}（距離${Math.round(bestAltDist)}nm）の稼働空母へ緊急着艦先を変更！`); } return { kind: 'divert_cv', tf: bestAltCv, x: bestAltCv.x, y: bestAltCv.y, name: bestAltCv.name, isDiverted: true }; }
  if (orig.tf && orig.alive) { if (sm.side === 'allied' && !sm.ditchingWarned) { sm.ditchingWarned = true; addLog('航空', `⚠️【代替空母なし・不時着水救助へ移行】${sm.originName} 帰還攻撃隊は周辺に収容可能な空母がなく、残存護衛艦隊（${orig.tf.name}）周辺海域での不時着水・搭乗員救助へ移行！`); } return { kind: 'ditch_escort', tf: orig.tf, x: orig.tf.x, y: orig.tf.y, name: orig.tf.name, isDiverted: false }; }
  let bestEscort = null, bestEscortDist = Infinity;
  for (const cand of getActiveTaskForces(sm.side)) { const d = calcDist(sm.pos.x, sm.pos.y, cand.x, cand.y); if (d <= maxReachNm && d < bestEscortDist) { bestEscort = cand; bestEscortDist = d; } }
  if (bestEscort) { if (sm.side === 'allied' && !sm.ditchingWarned) { sm.ditchingWarned = true; addLog('航空', `⚠️【母艦喪失・味方艦隊へ不時着水】${sm.originName} 帰還攻撃隊は母艦喪失のため、近接する味方艦隊 ${bestEscort.name}（距離${Math.round(bestEscortDist)}nm）へ不時着水・搭乗員救助へ向かいます！`); } return { kind: 'ditch_escort', tf: bestEscort, x: bestEscort.x, y: bestEscort.y, name: bestEscort.name, isDiverted: false }; }
  return { kind: 'lost', tf: null, x: sm.originX, y: sm.originY, name: sm.originName, isDiverted: false };
}
function getStrikeMissionOriginPt(sm) { const dest = resolveStrikeRecoveryDestination(sm); return { x: dest.x, y: dest.y, alive: dest.kind !== 'lost', name: dest.name, kind: dest.kind, tf: dest.tf, isDiverted: dest.isDiverted }; }
function resolveStrikeArrivalOnTarget(sm, tod) {
  const isAllied = sm.side === 'allied', origResolved = sm.originType === 'tf' ? resolveStrikeOriginTf(sm) : { tf: null, alive: false }, srcTf = origResolved.tf, srcBase = sm.originType === 'base' ? getBaseById(sm.originId) : null, attackerName = srcTf ? srcTf.name : (srcBase ? srcBase.name : sm.originName);
  const targetBase = getBaseById(sm.targetId), rawTargetTf = targetBase ? null : gameState.taskForces.find(t => t.id === sm.targetId);
  let actual = (!targetBase && rawTargetTf && !rawTargetTf.retreated && getAliveShips(rawTargetTf).length > 0) ? rawTargetTf : null;
  const contact = (!targetBase && isAllied) ? gameState.contacts[sm.targetId] : null, launchVf = sm.vf || 0, launchVb = sm.vb || 0, launchVtTorp = sm.vtTorp || 0, launchVtBomb = sm.vtBomb || 0, launchFb = sm.fb || 0, launchVtTotal = launchVtTorp + launchVtBomb;
  if (!targetBase) {
    const targetSide = isAllied ? 'enemy' : 'allied', searchRadius = tod.key === 'night' ? 14 : 38, isTargetTracked = isAllied ? !!(contact && contact.isLive) : (sm.guidanceMode === 'shadow' || sm.guidanceMode === 'live'); let searchHitNote = '';
    if (!actual || (!isTargetTracked && calcDist(sm.pos.x, sm.pos.y, actual.x, actual.y) > searchRadius)) {
      let bestAlt = null, bestAltDist = Infinity;
      for (const cand of getActiveTaskForces(targetSide)) { const dCand = calcDist(sm.pos.x, sm.pos.y, cand.x, cand.y); if (dCand <= searchRadius * (getSquallAt(cand.x, cand.y) ? 0.52 : 1.0) && dCand < bestAltDist) { bestAlt = cand; bestAltDist = dCand; } }
      if (bestAlt) { searchHitNote = actual && bestAlt.id !== actual.id ? `（当初目標を見失うも周辺捜索で ${bestAlt.name} を捕捉・突入！）` : (!actual ? `（当初目標離脱済みも周辺捜索で ${bestAlt.name} を捕捉・突入！）` : ''); actual = bestAlt; }
      else {
        if (isAllied) addLog('航空', `✈️【目標空振り・捜索不発】${attackerName} 攻撃隊（戦${launchVf}/爆${launchVb}/攻${launchVtTotal}）が目標海域へ到達し${(!rawTargetTf || rawTargetTf.retreated || !getAliveShips(rawTargetTf).length) ? `${rawTargetTf?.retreated ? '敵艦隊が撤退海域へ離脱済みであり' : '目標艦隊が撃滅・喪失しており'}周辺海域(${searchRadius}nm)を捜索するも敵影なし` : `最終視認地点(${Math.round(sm.pos.x)},${Math.round(sm.pos.y)})周辺(${searchRadius}nm)を捜索するも敵影なし`}（帰投開始・兵装投棄）。`);
        else { const nearAlly = getActiveTaskForces('allied').sort((a, b) => calcDist(sm.pos.x, sm.pos.y, a.x, a.y) - calcDist(sm.pos.x, sm.pos.y, b.x, b.y))[0]; if (nearAlly && calcDist(sm.pos.x, sm.pos.y, nearAlly.x, nearAlly.y) <= 85) addLog('航空', `📡【敵攻撃隊空振り】${attackerName}攻撃隊（推定${launchVf + launchVb + launchVtTotal + launchFb}機）が ${nearAlly.name} の後方海域(${Math.round(sm.pos.x)},${Math.round(sm.pos.y)})の旧推定位置へ突入するも味方艦隊を発見できず帰投！`); }
        switchStrikeMissionToRtb(sm); return;
      }
    }
    if (searchHitNote && isAllied) addLog('航空', `🔎【周辺捜索会敵】${attackerName} 攻撃隊${searchHitNote}`);
  }
  const defCap = targetBase ? (isBaseOperational(targetBase) && targetBase.airGroup ? targetBase.airGroup.vf : 0) : getTaskForceCarrierSummary(actual).totalCap;
  const atkFat = (srcTf && !srcTf.retreated && getAliveShips(srcTf).length > 0) ? getTaskForceFatigueSummary(srcTf).tier.accMult : 1.0, defFat = (!targetBase && actual) ? getTaskForceFatigueSummary(actual).tier.accMult : 1.0;
  const ac = executeAirCombatIntercept(launchVf, launchVb, launchVtTorp, launchVtBomb, defCap, launchFb, atkFat, defFat, getDefCapFdoMultiplier(actual, targetBase));
  if (ac.defCapLost > 0) {
    if (targetBase?.airGroup) targetBase.airGroup.vf = Math.max(0, targetBase.airGroup.vf - ac.defCapLost);
    else if (actual) { const defCvs = getAliveShips(actual).filter(s => isCarrierShip(s) && s.subsystems.deck >= 40 && s.airGroup?.vf?.count > 0), totalDefVf = defCvs.reduce((acc, cv) => acc + cv.airGroup.vf.count, 0); let remCapLoss = ac.defCapLost; defCvs.forEach((cv, idx) => { if (remCapLoss <= 0) return; const share = (idx === defCvs.length - 1) ? remCapLoss : Math.min(remCapLoss, Math.round(ac.defCapLost * (cv.airGroup.vf.count / Math.max(1, totalDefVf)))), actualLoss = Math.min(cv.airGroup.vf.count, share); cv.airGroup.vf.count -= actualLoss; cv.strikeReady = getAirGroupTotalCount(cv.airGroup); remCapLoss -= actualLoss; }); }
  }
  const survVtTotal = ac.survVtTorp + ac.survVtBomb, ordTag = targetBase ? '[対地爆装]' : (launchVtBomb > 0 && launchVtTorp === 0 ? '[爆装]' : (launchVtBomb > 0 ? '[雷爆混成]' : '[雷装]'));
  const compStr = sm.originType === 'base' ? [['F4F/戦',launchVf],['SBD/爆',launchVb],['P-400',launchFb,'[低空銃爆]'],['TBF/攻',launchVtTotal]].filter(([,n])=>n>0).map(([k,n,s=''])=>`${k}${n}${s}`).join('・') : `艦戦${launchVf}・艦爆${launchVb}・艦攻${launchVtTotal}${ordTag}`;
  const survStr = `艦戦${ac.survVf}・艦爆${ac.survVb}・艦攻${survVtTotal}${ac.survFb > 0 ? `・低空${ac.survFb}` : ''}`, targetName = targetBase ? targetBase.name : actual.name, fdoTag = defCap > 0 ? (ac.fdoActive ? '[電探誘導]' : '[目視哨戒]') : '', totalLost = ac.vfLost + ac.vbLost + ac.vtLost + ac.fbLost, guideTag = (!targetBase && isAllied && sm.guidanceMode === 'shadow') ? '[📡触接機誘導]' : '';
  addLog('航空', isAllied ? `⚔️【攻撃隊目標突入】${attackerName} 攻撃隊(${compStr})${guideTag}が${targetName}上空へ到達突入！ 敵直掩CAP(${defCap}機${fdoTag})と空戦（敵CAP撃墜${ac.defCapLost}機／未帰還${totalLost}機、突入 ${survStr}）。` : `⚠️ 【敵攻撃隊突入】${attackerName}攻撃隊(${compStr})が ${targetName} 上空へ到達来襲！ 味方直掩CAP(${defCap}機${fdoTag})が迎撃（敵機撃墜${totalLost}機／直掩喪失${ac.defCapLost}機、突入 ${survStr}）。`);
  sm.vf = ac.survVf; sm.vb = ac.survVb; sm.vtTorp = ac.survVtTorp; sm.vtBomb = ac.survVtBomb; sm.fb = ac.survFb;
  const pendingObj = { strikeMission: sm, targetTf: actual, targetBase, survVf: ac.survVf, survVb: ac.survVb, survVtTorp: ac.survVtTorp, survVtBomb: ac.survVtBomb, survFb: ac.survFb, launches: sm.launches || [] };
  if (srcTf) srcTf._pendingStrike = pendingObj; else if (srcBase) srcBase._pendingStrike = pendingObj; else gameState._orphanStrikes.push(pendingObj);
}
function advanceActiveStrikeMissions(tod) {
  if (!gameState.activeStrikeMissions.length) return;
  const moveSegments = new Map(), moveState = new Map();
  for (const sm of gameState.activeStrikeMissions) {
    const preFuel = evaluateStrikeFuelState(sm);
    if (preFuel.isExhausted) { if (sm.side === 'allied') { const cnt = getStrikeMissionPlaneCount(sm); if (!tryMundaCrewRescue(sm.pos.x, sm.pos.y, `${sm.originName}攻撃隊`, cnt, '燃料枯渇')) addLog('航空', `🚨【攻撃隊燃料枯渇・不時着喪失】${sm.originName} 攻撃隊（計${cnt}機）が最大航続時間を超過し、母艦帰還前に海上へ全機不時着喪失！`); } moveState.set(sm.id, { finished: true, arrivedAtTarget: false, fuelOut: true }); continue; }
    if (preFuel.isBingo) { switchStrikeMissionToRtb(sm, true); if (sm.side === 'allied') addLog('航空', `⛽【燃料限界・攻撃中止帰投】${sm.originName} 攻撃隊（計${getStrikeMissionPlaneCount(sm)}機）が残燃料限界（残${preFuel.remHours.toFixed(1)}h / 帰投必要${preFuel.reqRetHours.toFixed(1)}h）に達したため攻撃を断念し帰投開始！`); }
    const flyableHours = Math.min(1.0, preFuel.remHours); sm.elapsedHours = Math.round(((sm.elapsedHours || 0) + flyableHours) * 100) / 100;
    const startPos = { x: sm.pos.x, y: sm.pos.y }; let remDist = (sm.cruiseKt || 160) * flyableHours, guard = 0, finished = false, arrivedAtTarget = false;
    while (remDist > 0.1 && !finished && guard++ < 6) {
      let destPt = null, recDest = null;
      if (sm.mode === 'outbound') destPt = updateStrikeOutboundGuidance(sm); else { recDest = resolveStrikeRecoveryDestination(sm); sm.originX = recDest.x; sm.originY = recDest.y; destPt = { x: recDest.x, y: recDest.y }; }
      const d = calcDist(sm.pos.x, sm.pos.y, destPt.x, destPt.y);
      if (d <= remDist) {
        sm.pos = { x: destPt.x, y: destPt.y }; sm.trail.push({ x: sm.pos.x, y: sm.pos.y }); if (sm.trail.length > 16) sm.trail.shift(); remDist -= d;
        if (sm.mode === 'outbound') { arrivedAtTarget = true; remDist = 0; }
        else {
          const totalRet = getStrikeMissionPlaneCount(sm);
          if (totalRet > 0) {
            if (sm.originType === 'tf') {
              const rDest = recDest || resolveStrikeRecoveryDestination(sm);
              if (rDest.kind === 'mother_cv' || rDest.kind === 'divert_cv') recoverCarrierStrikePlanes(rDest.tf, sm.launches || [], { vf: sm.vf, vb: sm.vb, vt: (sm.vtTorp || 0) + (sm.vtBomb || 0) }, tod, rDest.isDiverted ? `代替空母艦隊（${rDest.tf.name}）へ緊急着艦収容` : '遠距離攻撃帰投により母艦へ再収容', rDest.isDiverted);
              else if (rDest.kind === 'ditch_escort' && rDest.tf) { const rescuers = getAliveShips(rDest.tf); for (const sh of rescuers) addShipFatigue(sh, -1.5); if (sm.side === 'allied') addLog('航空', `🛟【不時着水・搭乗員救助完了】${sm.originName} 帰還攻撃隊 ${totalRet}機（戦${sm.vf}/爆${sm.vb}/攻${(sm.vtTorp || 0) + (sm.vtBomb || 0)}）は着艦可能な空母がなく、${rDest.tf.name}（${rescuers.slice(0, 3).map(s => s.name).join('・')}等）のそばへ全機不時着水！ 機材は喪失するも熟練搭乗員の大多数が救助生還！`); }
              else if (sm.side === 'allied' && !tryMundaCrewRescue(sm.pos.x, sm.pos.y, `${sm.originName}攻撃隊`, totalRet, '母艦喪失')) addLog('航空', `【収容不能・未帰還】${sm.originName} の帰還攻撃隊 ${totalRet}機は周辺に母艦・味方艦隊がなく不時着喪失！`);
            } else if (sm.originType === 'base') { const b = getBaseById(sm.originId); if (b) recoverBaseStrikePlanes(b, { vf: sm.vf, vb: sm.vb, vt: (sm.vtTorp || 0) + (sm.vtBomb || 0), fb: sm.fb || 0 }, tod); }
          }
          finished = true; break;
        }
      } else { const ratio = remDist / d, nx = sm.pos.x + (destPt.x - sm.pos.x) * ratio, ny = sm.pos.y + (destPt.y - sm.pos.y) * ratio; sm.heading = Math.round(calcBearing(sm.pos.x, sm.pos.y, nx, ny)); sm.pos = { x: nx, y: ny }; sm.trail.push({ x: sm.pos.x, y: sm.pos.y }); if (sm.trail.length > 16) sm.trail.shift(); remDist = 0; }
    }
    if (sm.side === 'enemy' && !sm._mundaReported && getStrikeMissionPlaneCount(sm) > 0) {
      const munda = getBaseById('BASE_MUNDA');
      if (munda && isBaseOperational(munda) && pointToSegmentDist(munda.x, munda.y, startPos.x, startPos.y, sm.pos.x, sm.pos.y) <= munda.radiusNm * (tod.key === 'night' ? 0.5 : 1.0) * (getSquallAt(munda.x, munda.y) ? 0.5 : 1.0) && !getBlockingIsland(munda.x, munda.y, sm.pos.x, sm.pos.y)) { sm._mundaReported = true; addLog('索敵', `🔭【ムンダ監視哨・対空見張り】ムンダ監視哨上空付近を敵航空編隊（${sm.originName}攻撃隊・推定${getStrikeMissionPlaneCount(sm)}機）が通過するのを視認通報！`); }
    }
    if (!finished && evaluateStrikeFuelState(sm).isExhausted) { if (sm.side === 'allied') { const cnt = getStrikeMissionPlaneCount(sm); if (!tryMundaCrewRescue(sm.pos.x, sm.pos.y, `${sm.originName}攻撃隊`, cnt, '燃料枯渇')) addLog('航空', `🚨【攻撃隊燃料枯渇・不時着喪失】${sm.originName} 攻撃隊（計${cnt}機）が帰還先へ到達する前に残燃料を使い果たし海上へ全機不時着喪失！`); } finished = true; }
    moveSegments.set(sm.id, { ax: startPos.x, ay: startPos.y, bx: sm.pos.x, by: sm.pos.y }); moveState.set(sm.id, { finished, arrivedAtTarget });
  }
  resolveMidAirStrikePassOvers(moveSegments, tod, moveState); resolveTransitCapInterceptions(moveSegments, tod, moveState);
  const nextMissions = [];
  for (const sm of gameState.activeStrikeMissions) { const st = moveState.get(sm.id) || { finished: false, arrivedAtTarget: false }; if (st.finished || getStrikeMissionPlaneCount(sm) <= 0) continue; if (st.arrivedAtTarget) { resolveStrikeArrivalOnTarget(sm, tod); if (getStrikeMissionPlaneCount(sm) <= 0) continue; switchStrikeMissionToRtb(sm); } if (getStrikeMissionPlaneCount(sm) > 0) nextMissions.push(sm); }
  gameState.activeStrikeMissions = nextMissions;
}
function phase2AirLaunchAndDogfight(tod) {
  gameState._orphanStrikes = []; advanceActiveStrikeMissions(tod); if (!tod.canLaunch) return;
  for (const tf of getActiveTaskForces()) {
    if (!tf.strikeTargetId) continue; const isAllied = tf.side === 'allied'; if (!isAllied && (tf.strikeLaunchTurn || 0) > gameState.turn) continue;
    const carriers = getAliveShips(tf).filter(s => isCarrierShip(s) && s.subsystems.deck >= 40 && s.airGroup);
    const targetBase = getBaseById(tf.strikeTargetId), actual = targetBase ? null : getActiveTaskForces().find(t => t.id === tf.strikeTargetId), contact = (!targetBase && isAllied) ? gameState.contacts[tf.strikeTargetId] : null;
    if (!carriers.length || (!targetBase && (!actual || (isAllied && !contact)))) { tf.strikeTargetId = null; tf.strikeLaunchTurn = 0; continue; }
    const aimX = targetBase ? targetBase.x : (isAllied ? (contact.isLive ? actual.x : contact.lkpX) : actual.x), aimY = targetBase ? targetBase.y : (isAllied ? (contact.isLive ? actual.y : contact.lkpY) : actual.y), dist = calcDist(tf.x, tf.y, aimX, aimY);
    if (dist > 260) { if (isAllied) addLog('航空', `${tf.name}: 目標まで${Math.round(dist)}nm（攻撃隊航続圏外のため待機）。`); else { tf.strikeTargetId = null; tf.strikeLaunchTurn = 0; } continue; }
    let startedPrep = 0, recoveringBusy = 0;
    for (const cv of carriers) { if (cv.deckStatus === 'recovering') { recoveringBusy++; continue; } if (cv.deckStatus === 'hangar' && (cv.fire || 0) < 25) { cv.deckStatus = 'spotting'; cv.deckTimer = 1; startedPrep++; } }
    const readyCarriers = carriers.filter(cv => cv.deckStatus === 'ready' && (cv.fire || 0) < 35);
    if (!readyCarriers.length) { if (isAllied) addLog('航空', `⏳ ${tf.name}: ${recoveringBusy > 0 ? '帰還攻撃隊の着艦収容作業中（所要1h）のため新規発艦準備を一時待機中' : (startedPrep > 0 ? '攻撃隊が甲板発艦待機状態でないため甲板発艦準備を開始（次ターン発艦）' : '兵装換装／発艦準備完了待ち（または火災消火待ち）')}。`); continue; }
    if (isAllied && startedPrep > 0) addLog('航空', `⏳ ${tf.name}: 格納庫待機の随伴空母（${startedPrep}隻）も攻撃隊の甲板発艦準備を開始。`);
    let launchVf = 0, launchVb = 0, launchVtTorp = 0, launchVtBomb = 0; const launches = [];
    for (const cv of readyCarriers) {
      const airSt = getCarrierEffectiveAirStrength(cv, tf.capRatio, !!targetBase); if (airSt.maxStrikeLaunch <= 0) continue;
      if (cv.airGroup.vf && airSt.escortVf > 0) cv.airGroup.vf.count = Math.max(0, cv.airGroup.vf.count - airSt.escortVf);
      if (cv.airGroup.vb && airSt.strikeVb > 0) cv.airGroup.vb.count = Math.max(0, cv.airGroup.vb.count - airSt.strikeVb);
      if (cv.airGroup.vt && airSt.strikeVt > 0) cv.airGroup.vt.count = Math.max(0, cv.airGroup.vt.count - airSt.strikeVt);
      const useBombForVt = !!targetBase || (cv.vtOrdnance || 'torpedo') === 'bomb';
      if (cv.airMagazine) {
        cv.airMagazine.bomb = Math.max(0, cv.airMagazine.bomb - airSt.strikeVb - (useBombForVt ? airSt.strikeVt : 0));
        if (!useBombForVt) cv.airMagazine.torp = Math.max(0, cv.airMagazine.torp - airSt.strikeVt);
        if (isAllied) { const { torp, bomb } = cv.airMagazine; if (torp === 0 && bomb === 0) addLog('航空', `📦【航空弾薬枯渇】空母「${cv.name}」の魚雷・爆弾がともに枯渇！ ショートランド泊地で補給せよ。`); else if (torp === 0 && bomb > 0) addLog('航空', `📦【航空魚雷枯渇】空母「${cv.name}」の魚雷が枯渇（残爆弾${bomb}発）。次回の艦攻出撃は「爆弾」へ兵装換装せよ。`); else if (bomb === 0 && torp > 0) addLog('航空', `📦【航空爆弾枯渇】空母「${cv.name}」の爆弾が枯渇（残魚雷${torp}本）。艦爆出撃不能・艦攻「魚雷」のみ運用可。`); else if (torp <= 8 || bomb <= 12) addLog('航空', `📦【弾薬庫残量注意】空母「${cv.name}」弾薬庫残量：魚雷${torp}本 / 爆弾${bomb}発`); }
      }
      cv.strikeReady = getAirGroupTotalCount(cv.airGroup); cv.deckStatus = 'hangar'; cv.deckTimer = 0; launchVf += airSt.escortVf; launchVb += airSt.strikeVb;
      if (useBombForVt) launchVtBomb += airSt.strikeVt; else launchVtTorp += airSt.strikeVt;
      addShipFatigue(cv, 6); cv._combatTurn = gameState.turn; launches.push({ shipId: cv.id, vf: airSt.escortVf, vb: airSt.strikeVb, vt: airSt.strikeVt });
    }
    const launchVtTotal = launchVtTorp + launchVtBomb;
    if (launchVf + launchVb + launchVtTotal <= 0) { if (isAllied) addLog('航空', `${tf.name}: 弾薬庫在庫不足または発艦可能機がないため攻撃隊発艦を中止。`); tf.strikeTargetId = null; tf.strikeLaunchTurn = 0; continue; }
    const cruiseKt = isAllied ? 160 : 165, maxEnduranceHours = 3.8, etaHours = Math.max(1, Math.ceil(dist / cruiseKt)), targetName = targetBase ? targetBase.name : (isAllied ? contact.title : actual.name);
    const ordTag = targetBase ? '[対地爆装]' : (launchVtBomb > 0 && launchVtTorp === 0 ? '[爆装]' : (launchVtBomb > 0 ? '[雷爆混成]' : '[雷装]'));
    const initGuide = targetBase ? 'base' : (isAllied ? (contact.isShadowed ? 'shadow' : (contact.isLive ? 'live' : 'lkp')) : 'live');
    gameState.activeStrikeMissions.push({ id: 'SM_' + tf.id + '_' + gameState.turn, side: tf.side, originType: 'tf', originId: tf.id, originName: tf.name, originX: tf.x, originY: tf.y, targetId: tf.strikeTargetId, targetName, aimX, aimY, guidanceMode: initGuide, pos: { x: tf.x, y: tf.y }, heading: Math.round(calcBearing(tf.x, tf.y, aimX, aimY)), cruiseKt, maxEnduranceHours, mode: 'outbound', bingoRtb: false, vf: launchVf, vb: launchVb, vtTorp: launchVtTorp, vtBomb: launchVtBomb, fb: 0, launches, trail: [{ x: tf.x, y: tf.y }], launchTurn: gameState.turn, elapsedHours: 0 });
    addLog('航空', isAllied ? `🛫【攻撃隊発艦・進撃開始】${tf.name} より第一次攻撃隊（艦戦${launchVf}・艦爆${launchVb}・艦攻${launchVtTotal}${ordTag}）が発艦！ ${targetName}（距離${Math.round(dist)}nm／到達まで約${etaHours}時間）へ向けて進撃中${initGuide === 'shadow' ? '［📡触接機誘導中］' : (initGuide === 'lkp' ? '［⚠️最終視認地点へ進撃］' : '')}。` : `📡【電探/哨戒警報】${tf.name} 方面より敵大編隊（推定${launchVf + launchVb + launchVtTotal}機）が発艦・進撃を開始した模様（距離${Math.round(dist)}nm／到達まで約${etaHours}時間）！`);
    tf.strikeTargetId = null; tf.strikeLaunchTurn = 0;
  }
  for (const b of gameState.bases) {
    if (!b.strikeTargetId || !b.airGroup || !isBaseOperational(b)) continue;
    const isAllied = b.side === 'allied'; if (!isAllied && (b.strikeLaunchTurn || 0) > gameState.turn) continue;
    const targetBase = getBaseById(b.strikeTargetId), actual = targetBase ? null : getActiveTaskForces().find(t => t.id === b.strikeTargetId), contact = (!targetBase && isAllied) ? gameState.contacts[b.strikeTargetId] : null;
    if (!targetBase && (!actual || (isAllied && !contact))) { b.strikeTargetId = null; b.strikeLaunchTurn = 0; continue; }
    const aimX = targetBase ? targetBase.x : (isAllied ? (contact.isLive ? actual.x : contact.lkpX) : actual.x), aimY = targetBase ? targetBase.y : (isAllied ? (contact.isLive ? actual.y : contact.lkpY) : actual.y), dist = calcDist(b.x, b.y, aimX, aimY);
    if (dist > b.radiusNm) { if (isAllied) addLog('航空', `${b.name}: 目標まで${Math.round(dist)}nm（基地行動圏${b.radiusNm}nm外のため待機）。`); else { b.strikeTargetId = null; b.strikeLaunchTurn = 0; } continue; }
    const p400Range = CARRIER_AIRCRAFT_CATALOG['P-400'].rangeNm, launchVb = b.airGroup.vb > 0 ? Math.max(1, Math.round(b.airGroup.vb * 0.75)) : 0, launchVt = b.airGroup.vt > 0 ? Math.max(1, Math.round(b.airGroup.vt * 0.75)) : 0;
    const launchFb = ((b.airGroup.fb || 0) > 0 && dist <= p400Range) ? Math.max(1, Math.round(b.airGroup.fb * 0.8)) : 0, availBaseVf = Math.max(0, b.airGroup.vf - (!isAllied ? 6 : 0)), launchVf = (launchVb + launchVt + launchFb > 0 && availBaseVf > 0) ? Math.max(1, Math.round(availBaseVf * 0.65)) : 0;
    if (launchVb + launchVt + launchFb <= 0) { if (isAllied) addLog('航空', `${b.name}: 出撃可能な爆撃・攻撃機がないため発進中止。`); b.strikeTargetId = null; b.strikeLaunchTurn = 0; continue; }
    b.airGroup.vf -= launchVf; b.airGroup.vb -= launchVb; b.airGroup.vt -= launchVt; if ('fb' in b.airGroup) b.airGroup.fb -= launchFb; if (isAllied) b.strikeCooldown = 2;
    const cruiseKt = 155, maxEnduranceHours = 4.2, etaHours = Math.max(1, Math.ceil(dist / cruiseKt)), targetName = targetBase ? targetBase.name : (isAllied ? contact.title : actual.name);
    const initGuide = targetBase ? 'base' : (isAllied ? (contact.isShadowed ? 'shadow' : (contact.isLive ? 'live' : 'lkp')) : 'live');
    gameState.activeStrikeMissions.push({ id: 'SM_' + b.id + '_' + gameState.turn, side: b.side, originType: 'base', originId: b.id, originName: b.name, originX: b.x, originY: b.y, targetId: b.strikeTargetId, targetName, aimX, aimY, guidanceMode: initGuide, pos: { x: b.x, y: b.y }, heading: Math.round(calcBearing(b.x, b.y, aimX, aimY)), cruiseKt, maxEnduranceHours, mode: 'outbound', bingoRtb: false, vf: launchVf, vb: launchVb, vtTorp: targetBase ? 0 : launchVt, vtBomb: targetBase ? launchVt : 0, fb: launchFb, launches: [], trail: [{ x: b.x, y: b.y }], launchTurn: gameState.turn, elapsedHours: 0 });
    addLog('航空', isAllied ? `🛫【基地航空隊発進】${b.name}航空隊（戦${launchVf}/爆${launchVb}/攻${launchVt}）が${targetName}（距離${Math.round(dist)}nm／到達まで約${etaHours}時間）へ向けて進撃開始！` : `📡【コーストウォッチャーズ警報】${b.name}よりカクタス航空部隊の攻撃隊（推定${launchVf + launchVb + launchVt + launchFb}機）が発進（到達まで約${etaHours}時間）！`);
    b.strikeTargetId = null; b.strikeLaunchTurn = 0;
  }
}
function applyAirStrikeDamageToBase(base, atkVb, atkVtBomb, atkVtTorp, attackerName, atkAccMult = 1.0) {
  const totalBombers = atkVb + atkVtBomb + atkVtTorp, aaKill = Math.min(Math.max(0, totalBombers - 1), Math.round(base.aa * 0.035));
  const aaKillVt = Math.min(atkVtBomb + atkVtTorp, Math.round(aaKill * 0.65)), aaKillVb = Math.min(atkVb, Math.max(0, aaKill - aaKillVt)), remVb = Math.max(0, atkVb - aaKillVb);
  const vtTotal = atkVtBomb + atkVtTorp, bRatio = vtTotal > 0 ? (atkVtBomb / vtTotal) : 1, remVtBomb = Math.max(0, atkVtBomb - Math.round(aaKillVt * bRatio)), remVtTorp = Math.max(0, atkVtTorp - Math.max(0, aaKillVt - Math.round(aaKillVt * bRatio)));
  const effBombers = remVb + remVtBomb + remVtTorp, hits = effBombers > 0 ? Math.max(1, Math.round(effBombers * (0.28 + Math.random() * 0.16) * atkAccMult)) : 0;
  const isAirfield = base.kind === 'airfield', isTulagi = base.id === 'BASE_TULAGI', wasOp = isBaseOperational(base);
  if (isAirfield) {
    const runwayDmg = hits * (7 + Math.floor(Math.random() * 5)), facDmg = hits * (5 + Math.floor(Math.random() * 4)); base.runwayHp = Math.max(0, base.runwayHp - runwayDmg); base.hp = Math.max(0, base.hp - facDmg); let groundDestroyed = 0;
    if (base.airGroup && hits > 0) for (const k of ['vt', 'vb', 'fb', 'vf']) if ((base.airGroup[k] || 0) > 0 && groundDestroyed < 5) { const loss = Math.min(base.airGroup[k], Math.floor(hits * 0.4)); base.airGroup[k] -= loss; groundDestroyed += loss; }
    if (base.id === 'BASE_HENDERSON') recordHendersonReconIntel(`${attackerName}攻撃隊戦果確認`, 2, true);
    addLog('航空', `💣 【飛行場爆撃】${attackerName}が対空砲火(撃墜${aaKill}機)を突破し、${base.name}へ爆弾${hits}発命中！ 未舗装滑走路損害-${runwayDmg}%(残${base.runwayHp}%)・野戦燃料/無蓋掩体撃破${groundDestroyed}機${(wasOp && !isBaseOperational(base)) ? ' 🔥【飛行場制圧成功！滑走路使用不能】' : ''}`);
  } else if (isTulagi) {
    const rampDmg = hits * (7 + Math.floor(Math.random() * 5)), fuelDmg = hits * (7 + Math.floor(Math.random() * 5)); base.rampHp = Math.max(0, (base.rampHp ?? 100) - rampDmg); base.hp = Math.max(0, base.hp - fuelDmg); let mooredDestroyed = 0;
    if (base.reconPlanes && hits > 0) { const mooredList = base.reconPlanes.filter(p => p.status === 'standby' || p.status === 'maint'), destroyCap = Math.min(mooredList.length, Math.max(1, Math.floor(hits * 0.45))); for (let i = 0; i < destroyCap; i++) { mooredList[i].status = 'lost'; mooredDestroyed++; } }
    recordTulagiReconIntel(`${attackerName}攻撃隊戦果確認`, 2, true);
    addLog('航空', `💣 【ツラギ水上機基地爆撃】${attackerName}が対空砲火(撃墜${aaKill}機)を突破し、${base.name}へ爆弾${hits}発命中！ 桟橋・揚収スロープ大破(-${rampDmg}%/残${base.rampHp}%)・燃料タンク/係留設備損害(-${fuelDmg}%/残${base.hp}%)${mooredDestroyed > 0 ? `・係留中のPBY飛行艇${mooredDestroyed}機炎上撃破` : ''}${(wasOp && !isBaseOperational(base)) ? ' 🔥【水上機基地制圧成功！哨戒機能停止】' : ''}`);
  } else { const facDmg = hits * (8 + Math.floor(Math.random() * 5)); base.hp = Math.max(0, base.hp - facDmg); addLog('航空', `💣 【基地爆撃】${attackerName}が対空砲火(撃墜${aaKill}機)を突破し、${base.name}へ爆弾${hits}発命中！ 施設損害-${facDmg}%(耐久${base.hp}%)${(wasOp && !isBaseOperational(base)) ? ' 🔥【基地制圧成功！】' : ''}`); }
  return { remVb, remVtTotal: remVtBomb + remVtTorp };
}
function phase3AntiAirAndStrike(tod) {
  const allStrikers = [...getActiveTaskForces().filter(t => t._pendingStrike).map(t => ({ srcTf: t, srcBase: null, st: t._pendingStrike })), ...gameState.bases.filter(b => b._pendingStrike).map(b => ({ srcTf: null, srcBase: b, st: b._pendingStrike })), ...(gameState._orphanStrikes || []).map(st => ({ srcTf: null, srcBase: null, st }))];
  gameState._orphanStrikes = [];
  for (const { srcTf, srcBase, st } of allStrikers) {
    if (srcTf) delete srcTf._pendingStrike; if (srcBase) delete srcBase._pendingStrike;
    const { strikeMission, targetTf, targetBase, survVf, survVb, survVtTorp, survVtBomb, survFb = 0 } = st, survVtTotal = survVtTorp + survVtBomb;
    const isAlliedAttacker = strikeMission ? strikeMission.side === 'allied' : (srcTf ? srcTf.side === 'allied' : srcBase.side === 'allied'), attackerName = strikeMission ? strikeMission.originName : (srcTf ? srcTf.name : `${srcBase.name}航空隊`), atkAccMult = (srcTf && !srcTf.retreated && getAliveShips(srcTf).length > 0) ? getTaskForceFatigueSummary(srcTf).tier.accMult : 1.0;
    const updateReturnSurvivors = (remVb, remVtTot, remFb = 0) => { if (!strikeMission) return; Object.assign(strikeMission, { vf: survVf, vb: remVb, vtTorp: 0, vtBomb: remVtTot, fb: remFb }); if (getStrikeMissionPlaneCount(strikeMission) <= 0) gameState.activeStrikeMissions = gameState.activeStrikeMissions.filter(x => x.id !== strikeMission.id); };
    if (targetBase) { const baseRes = applyAirStrikeDamageToBase(targetBase, survVb, survVtBomb, survVtTorp, attackerName, atkAccMult); updateReturnSurvivors(baseRes.remVb, baseRes.remVtTotal, survFb); continue; }
    const targets = getAliveShips(targetTf); if (!targets.length) { updateReturnSurvivors(survVb, survVtTotal, survFb); continue; }
    for (const s of targets) { addShipFatigue(s, 6); s._combatTurn = gameState.turn; }
    const defFatMult = getTaskForceFatigueSummary(targetTf).tier.accMult, targetSquall = getSquallAt(targetTf.x, targetTf.y), squallAtkMult = targetSquall ? 0.68 : 1.0, totalIncomingAtk = survVb + survVtTotal + survFb;
    const aaEval = evaluateFleetTwoStageAa(targetTf, targets, defFatMult), heavyKillPool = Math.round(aaEval.heavyScore * 0.015);
    const hKillVb = survVb > 0 ? Math.min(Math.max(0, survVb - 1), Math.round(heavyKillPool * (survVb / Math.max(1, totalIncomingAtk)) * 0.85)) : 0, hKillVt = survVtTotal > 0 ? Math.min(Math.max(0, survVtTotal - 1), Math.round(heavyKillPool * (survVtTotal / Math.max(1, totalIncomingAtk)) * 1.15)) : 0, hKillFb = survFb > 0 ? Math.min(Math.max(0, survFb - 1), Math.round(heavyKillPool * (survFb / Math.max(1, totalIncomingAtk)))) : 0;
    const midVb = Math.max(0, survVb - hKillVb), midVt = Math.max(0, survVtTotal - hKillVt), midFb = Math.max(0, survFb - hKillFb), midTotal = midVb + midVt + midFb, lightKillPool = Math.round(aaEval.lightScore * 0.016);
    const lKillVb = midVb > 0 ? Math.min(Math.max(0, midVb - (midVb >= 2 ? 1 : 0)), Math.round(lightKillPool * (midVb / Math.max(1, midTotal)) * 0.65)) : 0, lKillVt = midVt > 0 ? Math.min(Math.max(0, midVt - (midVt >= 2 ? 1 : 0)), Math.round(lightKillPool * (midVt / Math.max(1, midTotal)) * 1.35)) : 0, lKillFb = midFb > 0 ? Math.min(Math.max(0, midFb - (midFb >= 2 ? 1 : 0)), Math.round(lightKillPool * (midFb / Math.max(1, midTotal)) * 1.25)) : 0;
    const aaKillVb = hKillVb + lKillVb, aaKillVt = hKillVt + lKillVt, aaKillFb = hKillFb + lKillFb, atkVb = Math.max(0, survVb - aaKillVb), atkFb = Math.max(0, survFb - aaKillFb);
    const tRatio = survVtTotal > 0 ? (survVtTorp / survVtTotal) : 1, atkVtTorp = Math.max(0, survVtTorp - Math.round(aaKillVt * tRatio)), atkVtBomb = Math.max(0, survVtBomb - Math.max(0, aaKillVt - Math.round(aaKillVt * tRatio))), atkVtTotal = atkVtTorp + atkVtBomb;
    const priorityScore = s => isCarrierShip(s) ? 100 : (s.type === 'AP' ? 92 : (s.type === 'BB' ? 82 : (s.type === 'AV' ? 68 : (s.type === 'CA' ? 55 : 35)))), sortedTargets = [...targets].sort((a, b) => priorityScore(b) - priorityScore(a)), primaryTarget = sortedTargets[0], secondaryTarget = sortedTargets.length > 1 ? sortedTargets[1] : primaryTarget;
    const diveBombHits = atkVb > 0 ? Math.max(1, Math.round(atkVb * (0.24 + Math.random() * 0.16) * atkAccMult * squallAtkMult)) : 0, levelBombHits = atkVtBomb > 0 ? Math.max(1, Math.round(atkVtBomb * (0.18 + Math.random() * 0.14) * atkAccMult * squallAtkMult)) : 0, totalBombHits = diveBombHits + levelBombHits, torpHits = atkVtTorp > 0 ? Math.max(1, Math.round(atkVtTorp * (0.16 + Math.random() * 0.14) * atkAccMult * squallAtkMult)) : 0;
    const hitReport = [];
    if (totalBombHits > 0 && primaryTarget.hp > 0) { const vuln = HULL_VULNERABILITY[primaryTarget.type] || HULL_VULNERABILITY.CA, bombDmg = Math.max(5, Math.round((diveBombHits * (11 + Math.floor(Math.random() * 6)) + levelBombHits * (12 + Math.floor(Math.random() * 6))) * vuln.bomb)), aaLost = applySpecializedAirDamage(primaryTarget, bombDmg, 'bomb', totalBombHits); hitReport.push(`「${primaryTarget.name}」に爆弾${totalBombHits}発命中(甲板/上部損害${bombDmg}${aaLost ? `・対空火器損傷[${aaLost}]` : ''})`); }
    if (torpHits > 0) { const torpTarget = (primaryTarget.hp > 0 && (primaryTarget.hp > 28 || primaryTarget === secondaryTarget)) ? primaryTarget : secondaryTarget; if (torpTarget && torpTarget.hp > 0) { const vuln = HULL_VULNERABILITY[torpTarget.type] || HULL_VULNERABILITY.CA, torpDmg = Math.max(12, Math.round(torpHits * (16 + Math.floor(Math.random() * 8)) * vuln.torp)); applySpecializedAirDamage(torpTarget, torpDmg, 'torpedo', torpHits); hitReport.push(`「${torpTarget.name}」に魚雷${torpHits}本命中(浸水/機関損害${torpDmg})`); } }
    if (atkFb > 0) { const strafeTarget = [...targets].sort((a, b) => (['AP','DD','CL'].includes(a.type) ? -1 : 1))[0] || primaryTarget; if (strafeTarget && strafeTarget.hp > 0) { const vuln = HULL_VULNERABILITY[strafeTarget.type] || HULL_VULNERABILITY.CA, strafeDmg = Math.max(3, Math.round(atkFb * (3 + Math.floor(Math.random() * 3)) * vuln.strafe)), aaLost = applySpecializedAirDamage(strafeTarget, strafeDmg, 'strafe', Math.max(1, Math.round(atkFb * 0.4))); hitReport.push(`「${strafeTarget.name}」にP-400低空20mm機関砲・爆撃掃射(艦橋/対空兵装損害${strafeDmg}${aaLost ? `・機銃制圧[${aaLost}]` : ''})`); } }
    if (!hitReport.length) hitReport.push('有効命中弾なし（至近弾のみ）');
    const aaBreakdown = `対空撃墜${aaKillVb + aaKillVt + aaKillFb}機(高角砲撃墜${hKillVb + hKillVt + hKillFb}・機銃撃墜${lKillVb + lKillVt + lKillFb})[艦爆${aaKillVb}/艦攻${aaKillVt}${aaKillFb > 0 ? `/低空${aaKillFb}` : ''}]`, squallNote = targetSquall ? `（⛈️${targetSquall.name}内の悪視界により命中低下）` : '';
    addLog('航空', isAlliedAttacker ? `【航空攻撃】${attackerName}が${aaBreakdown}を突破し、${targetTf.name}の${hitReport.join('、')}！${squallNote}` : `【被弾損害】味方${aaBreakdown}を抜けた${attackerName}が、${targetTf.name}の${hitReport.join('、')}！${squallNote}`);
    updateReturnSurvivors(atkVb, atkVtTotal, atkFb);
    if (isAlliedAttacker) {
      const remainingShips = getAliveShips(targetTf);
      if (!remainingShips.length) { delete gameState.contacts[targetTf.id]; clearStrikeTargetIfMatches(targetTf.id, '敵目標が撃滅されたため航空攻撃目標を解除。'); for (const m of gameState.activeReconMissions) if (m.mode === 'shadow' && m.shadowTargetId === targetTf.id) releaseMissionToReturn(m, `【触接終了】${m.planeType} は目標艦隊が撃滅されたため触接を終了し帰投を開始。`); }
      else { const prev = gameState.contacts[targetTf.id]; gameState.contacts[targetTf.id] = { enemyId: targetTf.id, isLive: true, isShadowed: prev ? !!prev.isShadowed : false, shadowTurns: prev ? (prev.shadowTurns || 0) : 0, level: 3, lastSeenTurn: gameState.turn, lastSeenClock: formatClock(gameState.hour), lkpX: targetTf.x, lkpY: targetTf.y, estHeading: targetTf.heading, estMaxSpeed: getTaskForceSpeed(targetTf) || 28, aouRadiusNm: 0, title: `${targetTf.name}（攻撃隊視認）`, shipsText: remainingShips.map(s => `${s.name}(${s.type})`) }; }
    }
  }
}
function igniteShipFire(ship, amount) { if (ship && ship.hp > 0 && amount > 0) ship.fire = Math.min(100, (ship.fire || 0) + Math.max(4, Math.round(amount * Math.max(0.45, 1 - (ship.flooding || 0) * 0.004)))); }
function triggerCarrierSecondaryExplosion(ship, sourceTag) {
  if (!isCarrierShip(ship) || ship.hp <= 0) return; const meta = DECK_STATUS_META[ship.deckStatus || 'hangar']; if (!meta || Math.random() >= meta.risk) return;
  const extraDmg = 18 + Math.floor(Math.random() * 15); ship.hp = Math.max(0, ship.hp - extraDmg); ship.subsystems.deck = Math.max(0, ship.subsystems.deck - (28 + Math.floor(Math.random() * 14))); ship.subsystems.vital = Math.max(0, ship.subsystems.vital - (14 + Math.floor(Math.random() * 10)));
  if (ship.compartments) { for (const c of ship.compartments) if (c.cat === 'deck' || c.id === 'hangar' || c.id === 'avgas') c.hp = Math.max(0, c.hp - (22 + Math.floor(Math.random() * 14))); syncShipCompartmentsToLegacy(ship); }
  igniteShipFire(ship, 22); let burnedPlanes = 0;
  if (ship.airGroup) { for (const k of ['vt', 'vb', 'vf']) { const sl = ship.airGroup[k]; if (sl && sl.count > 0 && burnedPlanes < 6) { const loss = Math.min(sl.count, 1 + Math.floor(Math.random() * 3)); sl.count -= loss; burnedPlanes += loss; } } ship.strikeReady = getAirGroupTotalCount(ship.airGroup); }
  Object.assign(ship, { deckStatus: 'hangar', deckTimer: 0, targetOrdnance: ship.vtOrdnance });
  addLog('航空', `💥【甲板誘爆発生！】${sourceTag}の衝撃で空母「${ship.name}」（${meta.label}）の燃料・搭載魚雷/爆弾が引火誘爆！ 追加損害${extraDmg}・飛行甲板大破${burnedPlanes > 0 ? `・搭載機${burnedPlanes}機炎上喪失` : ''}！`);
}
function applySpecializedAirDamage(ship, dmg, ordnance, hits = 1) {
  ship.hp = Math.max(0, ship.hp - dmg); let aaDestroyedText = null;
  if (ordnance === 'strafe') { applyCompartmentDamage(ship, dmg * 1.1, { preferredCats: ['bridge', 'guns'], isPenetrating: false, sourceLabel: '機銃掃射' }); aaDestroyedText = applyAaMountDamage(ship, 1.15, { preferLight: true, hitsCount: Math.max(1, hits) }); if (Math.random() < 0.30) igniteShipFire(ship, 8 + Math.floor(Math.random() * 7)); }
  else if (ordnance === 'bomb') { applyCompartmentDamage(ship, dmg * 1.05, { preferredCats: isCarrierShip(ship) ? ['deck', 'deck', 'bridge', 'guns'] : ['bridge', 'guns', 'vital'], isPlunging: true, isPenetrating: true, sourceLabel: '急降下/水平爆撃' }); if (Math.random() < 0.78) aaDestroyedText = applyAaMountDamage(ship, 1.0, { preferLight: false, hitsCount: Math.max(1, hits) }); if (Math.random() < 0.25) ship.flooding = Math.min(100, ship.flooding + Math.round(dmg * 0.25)); if (Math.random() < (isCarrierShip(ship) ? 0.85 : (ship.type === 'AP' ? 0.78 : 0.65))) igniteShipFire(ship, 16 + Math.floor(Math.random() * 14)); }
  else { applyCompartmentDamage(ship, dmg * 1.05, { preferredIds: ['boiler_1', 'boiler_2', 'engine_1', 'engine_2', 'rudder', 'mag_fwd', 'mag_aft'], isTorpedo: true, isPenetrating: true, sourceLabel: '航空魚雷' }); ship.flooding = Math.min(100, ship.flooding + Math.round(dmg * 0.85)); ship.listAngle = Math.min(35, Math.round(ship.flooding * 0.32)); if (Math.random() < 0.45) igniteShipFire(ship, 12 + Math.floor(Math.random() * 10)); if (ship.hp > 0 && ship.type === 'DD' && Math.random() < (hits >= 2 ? 0.90 : 0.45)) ship.hp = 0; }
  syncShipCompartmentsToLegacy(ship);
  if (ship.hp > 0 && isCarrierShip(ship) && ordnance !== 'strafe') triggerCarrierSecondaryExplosion(ship, ordnance === 'bomb' ? '直撃弾' : '魚雷命中');
  if (ship.hp === 0) addLog('砲戦', `【${ordnance === 'torpedo' && ship.type === 'DD' ? '轟沈' : '沈没'}】${ship.name} が大破沈没！`);
  return aaDestroyedText;
}
function evaluateEnemyAiRetreat() {
  const seZone = RETREAT_ZONES.enemy[0];
  for (const eTf of getActiveTaskForces('enemy')) {
    const alive = getAliveShips(eTf), hasCvs = alive.some(isCarrierShip), opCvs = alive.filter(s => isCarrierShip(s) && s.subsystems.deck >= 40 && s.hp >= 40);
    if (((hasCvs && opCvs.length === 0) || getTaskForceFuelSummary(eTf).minFuel <= 22 || getTaskForceFatigueSummary(eTf).avgFatigue >= 72 || gameState.turn >= 60) && !eTf._aiWithdrawing) {
      Object.assign(eTf, { _aiWithdrawing: true, waypoint: { x: seZone.focusX, y: seZone.focusY }, arriveAction: 'continue', inStandby: false });
      if (gameState.contacts[eTf.id]?.isLive) addLog('索敵', `📡【敵部隊退避の兆候】${gameState.contacts[eTf.id].title} が損傷・消耗により南東エファテ方面へ針路を反転！`);
    }
    if (!eTf.waypoint && !eTf._aiWithdrawing) eTf.heading = normalizeDeg(eTf.heading + (Math.random() < 0.5 ? 10 : -10));
  }
}
function phase4MovementAndSurfaceGunnery(tod) {
  evaluateEnemyAiRetreat();
  for (const tf of getActiveTaskForces()) {
    const spd = getTaskForceSpeed(tf);
    if (tf.waypoint) { if (isPointOnLand(tf.waypoint.x, tf.waypoint.y)) { const seaPt = findNearestSeaPoint(tf.waypoint.x, tf.waypoint.y); tf.waypoint = { x: seaPt.x, y: seaPt.y }; } if (tf.detourWaypoint && calcDist(tf.x, tf.y, tf.detourWaypoint.x, tf.detourWaypoint.y) <= Math.max(6, spd * 0.45)) tf.detourWaypoint = null; if (!tf.detourWaypoint) { const directBlock = getNavBlockedIsland(tf.x, tf.y, tf.waypoint.x, tf.waypoint.y); if (directBlock) tf.detourWaypoint = findIslandDetourPoint(tf.x, tf.y, tf.waypoint.x, tf.waypoint.y, directBlock); } } else tf.detourWaypoint = null;
    const activeGoal = tf.detourWaypoint || tf.waypoint; let desiredX = tf.x, desiredY = tf.y, reachedGoal = false;
    if (activeGoal) { const dist = calcDist(tf.x, tf.y, activeGoal.x, activeGoal.y); tf.heading = Math.round(calcBearing(tf.x, tf.y, activeGoal.x, activeGoal.y)); if (dist <= spd) { desiredX = activeGoal.x; desiredY = activeGoal.y; reachedGoal = true; } else { const v = bearingToVec(tf.heading); desiredX = Math.round((tf.x + v.dx * spd) * 10) / 10; desiredY = Math.round((tf.y + v.dy * spd) * 10) / 10; } }
    else { const v = bearingToVec(tf.heading); desiredX = Math.round((tf.x + v.dx * spd) * 10) / 10; desiredY = Math.round((tf.y + v.dy * spd) * 10) / 10; }
    const startX = tf.x, startY = tf.y, landHit = getNavBlockedIsland(tf.x, tf.y, desiredX, desiredY);
    if (landHit) {
      let steered = false; const steerOffsets = [20, -20, 40, -40, 65, -65, 90, -90, 120, -120, 150, -150, 180];
      for (const stepDist of (spd > 6 ? [spd, Math.max(4, Math.round(spd * 0.5))] : [spd])) {
        for (const off of steerOffsets) { const altHdg = normalizeDeg(tf.heading + off), av = bearingToVec(altHdg), ax = Math.round((tf.x + av.dx * stepDist) * 10) / 10, ay = Math.round((tf.y + av.dy * stepDist) * 10) / 10; if (!getNavBlockedIsland(tf.x, tf.y, ax, ay)) { tf.heading = Math.round(altHdg); tf.x = ax; tf.y = ay; steered = true; if (tf.waypoint) { const detour = findIslandDetourPoint(tf.x, tf.y, tf.waypoint.x, tf.waypoint.y, landHit); if (detour) tf.detourWaypoint = detour; else if (calcDist(tf.x, tf.y, tf.waypoint.x, tf.waypoint.y) <= spd * 1.1) { tf.waypoint = null; tf.detourWaypoint = null; } } if (tf.side === 'allied') addLog('司令', `${tf.name} は${landHit.name}の海岸線を回避し針路${tf.heading}°へ転舵${stepDist < spd ? '（減速抜錨）' : ''}。`); break; } }
        if (steered) break;
      }
      if (!steered) { tf.heading = Math.round(normalizeDeg(tf.heading + 180)); if (tf.waypoint) { const detour = findIslandDetourPoint(tf.x, tf.y, tf.waypoint.x, tf.waypoint.y, landHit); if (detour) tf.detourWaypoint = detour; } if (tf.side === 'allied') addLog('司令', `${tf.name} は${landHit.name}の狭水道に阻まれ座礁防止のため一時停止・反転回頭（針路${tf.heading}°）。`); }
    } else { tf.x = desiredX; tf.y = desiredY; if (reachedGoal) { if (tf.detourWaypoint) { tf.detourWaypoint = null; if (tf.waypoint) tf.heading = Math.round(calcBearing(tf.x, tf.y, tf.waypoint.x, tf.waypoint.y)); } else { tf.waypoint = null; if (tf.arriveAction === 'standby') { tf.inStandby = true; if (tf.side === 'allied') addLog('司令', `${tf.name} が目標地点に到達。待機哨戒(4kt)へ移行。`); } else { tf.inStandby = false; if (tf.side === 'allied') addLog('司令', `${tf.name} が変針点を通過。針路${tf.heading}°を維持して続行。`); } } } }
    const actualDist = calcDist(startX, startY, tf.x, tf.y), moveRatio = actualDist < 0.05 ? 0 : Math.min(1, actualDist / Math.max(1, spd));
    let newlyLow = 0, newlyEmpty = 0, newlyHighFat = 0, newlyCritFat = 0; const isNightOps = tod.key === 'night' || tod.key === 'dawn', isHighSpd = !tf.inStandby && spd >= 26 && moveRatio >= 0.5;
    for (const s of getAliveShips(tf)) {
      const prevF = s.fuel ?? 100, burn = calcHourlyFuelBurn(s, spd, moveRatio); s.fuel = Math.max(0, Math.round((prevF - burn) * 10) / 10);
      if (prevF > 25 && s.fuel <= 25) newlyLow++; if (prevF > 0 && s.fuel <= 0) newlyEmpty++;
      const prevFat = s.fatigue || 0, fatDelta = (tf.inStandby && (s._combatTurn || 0) < gameState.turn && (s.fire || 0) === 0 && (s.flooding || 0) === 0) ? (tod.key === 'day' ? -4.5 : -2.5) : ((isNightOps ? (s.type === 'DD' ? 3.5 : 2.5) : 0.8) + (isHighSpd ? (s.type === 'DD' ? 3.0 : 2.0) : 0) + (((s.fire || 0) > 0 || (s.flooding || 0) > 0) ? 3.0 : 0));
      addShipFatigue(s, fatDelta); if (prevFat < 45 && s.fatigue >= 45) newlyHighFat++; if (prevFat < 75 && s.fatigue >= 75) newlyCritFat++;
    }
    if (tf.side === 'allied') {
      if (newlyEmpty > 0) addLog('司令', `🚨【重油枯渇！】${tf.name} の所属艦 ${newlyEmpty}隻が重油を使い果たし機関停止（速力4kt漂流）！ ショートランド泊地へ退避補給せよ！`); else if (newlyLow > 0) addLog('司令', `⛽【重油警戒】${tf.name} の所属艦 ${newlyLow}隻の重油残量が25%以下に低下（機関保護のため最高22kt制限）。`);
      if (newlyCritFat > 0) addLog('司令', `😫【乗員疲労限界】${tf.name} の所属艦 ${newlyCritFat}隻で乗員疲労が限界(75%以上)に到達！ 命中・索敵・応急効率が大幅低下。待機哨戒(4kt)または泊地で休養させよ。`); else if (newlyHighFat > 0) addLog('司令', `😓【乗員疲労蓄積】${tf.name} の所属艦 ${newlyHighFat}隻で夜間・高速強行軍による疲労が蓄積(45%以上)。`);
    }
    if (tf.reconPlan && tf.reconPlan.bearingMode === 'heading') tf.reconPlan.manualBearing = tf.heading;
  }
  for (const eTf of [...getActiveTaskForces('enemy')]) if (eTf._aiWithdrawing && getTaskForceRetreatZone(eTf)) retreatTaskForce(eTf.id);
  const shortland = getBaseById('BASE_SHORTLAND');
  if (shortland) {
    const refuelGain = shortland.hp >= 30 ? 25 : 10, ammoGainRatio = shortland.hp >= 30 ? 0.35 : 0.15, restGain = shortland.hp >= 30 ? 12 : 6;
    for (const tf of getActiveTaskForces('allied')) {
      if (calcDist(tf.x, tf.y, shortland.x, shortland.y) > 15) continue;
      let refueled = 0, rearmed = 0, rested = 0;
      for (const s of getAliveShips(tf)) {
        if ((s.fuel ?? 100) < 100) { s.fuel = Math.min(100, Math.round(((s.fuel ?? 100) + refuelGain) * 10) / 10); refueled++; }
        if ((s.fatigue || 0) > 0) { addShipFatigue(s, -restGain); rested++; }
        let shipRearmed = false; const maxG = s.maxGunAmmo || 16;
        if ((s.gunAmmo ?? maxG) < maxG) { s.gunAmmo = Math.min(maxG, (s.gunAmmo ?? maxG) + Math.max(2, Math.ceil(maxG * ammoGainRatio))); shipRearmed = true; }
        if (s.torpedo && (s.torpedo.reloads || 0) < (s.torpedo.maxReloads || 0)) { s.torpedo.reloads = s.torpedo.maxReloads; if (!s.torpedo.loaded && s.torpedo.reloadTimer === 0) s.torpedo.reloadTimer = 1; shipRearmed = true; }
        if (s.airMagazine) { if (s.airMagazine.torp < s.airMagazine.torpMax) { s.airMagazine.torp = Math.min(s.airMagazine.torpMax, s.airMagazine.torp + Math.max(3, Math.ceil(s.airMagazine.torpMax * ammoGainRatio))); shipRearmed = true; } if (s.airMagazine.bomb < s.airMagazine.bombMax) { s.airMagazine.bomb = Math.min(s.airMagazine.bombMax, s.airMagazine.bomb + Math.max(5, Math.ceil(s.airMagazine.bombMax * ammoGainRatio))); shipRearmed = true; } }
        if (s.aaMounts) for (const m of s.aaMounts) if ((m.ammo ?? m.maxAmmo) < m.maxAmmo) { m.ammo = Math.min(m.maxAmmo, (m.ammo ?? m.maxAmmo) + Math.max(4, Math.ceil(m.maxAmmo * ammoGainRatio))); shipRearmed = true; }
        if (shipRearmed) rearmed++;
      }
      if (refueled > 0 || rearmed > 0 || rested > 0) addLog('司令', `⚓【ショートランド泊地補給】${tf.name} が在泊特設給油艦・工作艦より${[...(refueled > 0 ? [`重油補給(+${refuelGain}%・${refueled}隻)`] : []), ...(rearmed > 0 ? [`弾薬・魚雷補充(${rearmed}隻)`] : []), ...(rested > 0 ? [`泊地休養(疲労-${restGain}%・${rested}隻)`] : [])].join('／')}を実施${shortland.hp < 30 ? '（泊地損傷により補給効率低下）' : ''}。`);
    }
  }
  for (const m of gameState.activeReconMissions) if (m.mode === 'shadow') { const targetEnemy = getActiveTaskForces('enemy').find(t => t.id === m.shadowTargetId); if (targetEnemy) { m.pos = { x: targetEnemy.x, y: targetEnemy.y }; m.heading = targetEnemy.heading; if (gameState.contacts[targetEnemy.id]) Object.assign(gameState.contacts[targetEnemy.id], { lkpX: targetEnemy.x, lkpY: targetEnemy.y, estHeading: targetEnemy.heading }); } }
  const engageRange = tod.key === 'night' ? 16 : 25, allies = getActiveTaskForces('allied'), enemies = getActiveTaskForces('enemy');
  for (const aTf of allies) for (const eTf of enemies) { const d = calcDist(aTf.x, aTf.y, eTf.x, eTf.y); if (d <= engageRange && !getBlockingIsland(aTf.x, aTf.y, eTf.x, eTf.y)) resolveSurfaceBattle(aTf, eTf, d, tod); }
  if (tod.key !== 'day') {
    for (const enemyBase of gameState.bases.filter(isStrikeableEnemyBase)) {
      const isAirfield = enemyBase.kind === 'airfield', isTulagi = enemyBase.id === 'BASE_TULAGI', curStat = isAirfield ? enemyBase.runwayHp : (isTulagi ? Math.min(enemyBase.rampHp ?? 100, enemyBase.hp) : enemyBase.hp);
      if (curStat <= 10) continue;
      for (const aTf of allies) {
        const dBase = calcDist(aTf.x, aTf.y, enemyBase.x, enemyBase.y); if (dBase > 16 || getBlockingIsland(aTf.x, aTf.y, enemyBase.x, enemyBase.y)) continue;
        const bombShips = getAliveShips(aTf).filter(s => (isAirfield ? ['BB', 'CA'] : ['BB', 'CA', 'CL', 'DD']).includes(s.type) && (s.gunAmmo ?? s.maxGunAmmo ?? 16) > 0), gunPow = bombShips.reduce((sum, s) => sum + s.firepower * (s.subsystems.guns / 100) * getFatigueTier(s.fatigue).accMult, 0);
        if (gunPow >= (isAirfield ? 80 : 45)) {
          for (const hs of bombShips) { hs.gunAmmo = Math.max(0, (hs.gunAmmo ?? hs.maxGunAmmo ?? 16) - 2); addShipFatigue(hs, 5); hs._combatTurn = gameState.turn; }
          const wasOp = isBaseOperational(enemyBase), rawDmg = Math.min(48, Math.max(12, Math.round(gunPow * (isAirfield ? 0.14 : 0.18) * (0.85 + Math.random() * 0.3))));
          if (isAirfield) {
            enemyBase.runwayHp = Math.max(0, enemyBase.runwayHp - rawDmg); enemyBase.hp = Math.max(0, enemyBase.hp - Math.round(rawDmg * 0.75)); let burned = 0;
            if (enemyBase.airGroup) for (const k of ['vt', 'vb', 'fb', 'vf']) { const loss = Math.min(enemyBase.airGroup[k] || 0, 1 + Math.floor(Math.random() * 3)); if (loss > 0) { enemyBase.airGroup[k] -= loss; burned += loss; } }
            recordHendersonReconIntel(`${aTf.name}艦砲射撃観測`, 2, true);
            addLog('砲戦', `💥 【飛行場艦砲射撃】${aTf.name}（${bombShips.map(s => `${s.name}[残弾${s.gunAmmo}]`).join('・')}）がルンガ沖(${Math.round(dBase)}nm)より${enemyBase.name}へ三式弾・主砲斉射！ 未舗装滑走路損害-${rawDmg}%(残${enemyBase.runwayHp}%)・無蓋掩体/野戦燃料炎上${burned}機${(wasOp && !isBaseOperational(enemyBase)) ? ' 🔥【飛行場制圧達成！滑走路使用不能】' : ''}`);
          } else if (isTulagi) {
            enemyBase.rampHp = Math.max(0, (enemyBase.rampHp ?? 100) - rawDmg); enemyBase.hp = Math.max(0, enemyBase.hp - Math.round(rawDmg * 0.85)); let burnedPby = 0;
            if (enemyBase.reconPlanes) { const mooredList = enemyBase.reconPlanes.filter(p => p.status === 'standby' || p.status === 'maint'), burnCap = Math.min(mooredList.length, 1 + Math.floor(Math.random() * 2)); for (let i = 0; i < burnCap; i++) { mooredList[i].status = 'lost'; burnedPby++; } }
            recordTulagiReconIntel(`${aTf.name}艦砲射撃観測`, 2, true);
            addLog('砲戦', `💥 【ツラギ水上機基地艦砲射撃】${aTf.name}（${bombShips.map(s => `${s.name}[残弾${s.gunAmmo}]`).join('・')}）が鉄底海峡(${Math.round(dBase)}nm)より${enemyBase.name}へ砲撃を実施！ 桟橋・揚収スロープ大破(-${rawDmg}%/残${enemyBase.rampHp}%)・燃料係留設備損害(-${Math.round(rawDmg * 0.85)}%/残${enemyBase.hp}%)${burnedPby > 0 ? `・係留中のPBY飛行艇${burnedPby}機炎上撃破` : ''}${(wasOp && !isBaseOperational(enemyBase)) ? ' 🔥【水上機基地制圧達成！哨戒機能停止】' : ''}`);
          } else { enemyBase.hp = Math.max(0, enemyBase.hp - rawDmg); addLog('砲戦', `💥 【基地艦砲射撃】${aTf.name}（${bombShips.map(s => `${s.name}[残弾${s.gunAmmo}]`).join('・')}）が鉄底海峡(${Math.round(dBase)}nm)より${enemyBase.name}へ砲撃を実施！ 施設損害-${rawDmg}%(耐久${enemyBase.hp}%)${(wasOp && !isBaseOperational(enemyBase)) ? ' 🔥【基地制圧達成！】' : ''}`); }
        }
      }
    }
  }
}
function executeSideGunneryAndTorpedo(atkTf, defTf, rangeNm, tod, illumContext = {}) {
  const attackers = getAliveShips(atkTf), defenders = getAliveShips(defTf); if (!attackers.length || !defenders.length) return [];
  const { atkIllumMult = 1.0, enemySpotlightShipId = null } = illumContext, rBand = getRangeBandInfo(rangeNm), isPlunging = rBand.plunging, lineMult = atkTf.formation === 'line' ? 1.2 : 1.0;
  const targetWeight = s => (s.type === 'BB' ? 32 : (isCarrierShip(s) ? 30 : (s.type === 'AP' ? 28 : (s.type === 'AV' ? 26 : (s.type === 'CA' ? 24 : (s.type === 'CL' ? 18 : 14)))))) * (enemySpotlightShipId && s.id === enemySpotlightShipId ? 2.6 : 1.0);
  const pickTarget = () => { const alive = getAliveShips(defTf); if (!alive.length) return null; let r = Math.random() * alive.reduce((a, s) => a + targetWeight(s), 0); for (const s of alive) { r -= targetWeight(s); if (r <= 0) return s; } return alive[0]; };
  const events = [];
  for (const shooter of attackers) {
    if (shooter.hp <= 0) continue; addShipFatigue(shooter, 7); shooter._combatTurn = gameState.turn;
    const fatAccMult = getFatigueTier(shooter.fatigue).accMult * atkIllumMult, gSpec = GUN_SPECS[shooter.gunKey] || GUN_SPECS['12.7cm'], gunRatio = Math.max(getShipMainBatteryRatio(shooter), (shooter.subsystems.guns / 100) * 0.45), curAmmo = shooter.gunAmmo ?? shooter.maxGunAmmo ?? 16;
    if (gunRatio >= 0.2 && rangeNm <= gSpec.maxRangeNm) {
      if (curAmmo <= 0) { if (atkTf.side === 'allied') events.push(`${shooter.name}(${gSpec.label}弾薬枯渇・射撃不能)`); }
      else {
        const target = pickTarget();
        if (target) {
          shooter.gunAmmo = Math.max(0, curAmmo - 1); const lowAmmoPenalty = curAmmo <= 3 ? 0.72 : 1.0, ammoOutTag = shooter.gunAmmo === 0 ? '[最終弾]' : '';
          const armorProf = target.armorProfile || buildShipArmorProfile(target), effArmor = isPlunging ? armorProf.deck : armorProf.belt, effPen = gSpec.pen * rBand.penMult * (0.9 + Math.random() * 0.2), evasion = getShipEvasionFactor(target);
          const rawShot = (shooter.firepower * gunRatio * lineMult * lowAmmoPenalty * fatAccMult * rBand.hitMult / evasion) * (0.14 + Math.random() * 0.08), vuln = HULL_VULNERABILITY[target.type] || HULL_VULNERABILITY.CA;
          if (isCarrierShip(target) && ['14cm', '12.7cm', '10cm', 'sec'].includes(shooter.gunKey)) { const supDmg = Math.max(2, Math.min(6, Math.round(rawShot * 0.35))), hitInfo = applySurfaceGunDamage(target, supDmg, 'nonpen', isPlunging, shooter.name); events.push(`${shooter.name}(${gSpec.label}${ammoOutTag})→「${target.name}」${hitInfo ? `[${hitInfo.comp.label}]` : ''}弾片損傷(${supDmg})`); }
          else if (effPen < effArmor * 0.82) { const supDmg = Math.max(1, Math.min(5, Math.round(rawShot * 0.22 * Math.max(0.8, vuln.shell * 0.65)))), hitInfo = applySurfaceGunDamage(target, supDmg, 'nonpen', isPlunging, shooter.name); events.push(`${shooter.name}(${gSpec.label}${ammoOutTag})→「${target.name}」${isPlunging ? '水平装甲弾かれ' : '舷側装甲弾かれ'}${hitInfo ? `[${hitInfo.comp.label}]` : ''}軽損(${supDmg})`); }
          else { const penDmg = Math.max(4, Math.round(rawShot * (effPen >= effArmor * 1.15 ? 1.25 : 0.90) * (effPen / Math.max(24, effArmor)) * vuln.shell)), hitInfo = applySurfaceGunDamage(target, penDmg, 'pen', isPlunging, shooter.name); events.push(`${shooter.name}(${gSpec.label}${ammoOutTag})→「${target.name}」${isPlunging ? '大落角甲板貫通' : '舷側貫通'}${hitInfo ? `[${hitInfo.comp.label}${hitInfo.cascadeNotes.length ? '・' + hitInfo.cascadeNotes[0] : ''}]` : ''}(${penDmg})`); }
        }
      }
    }
    const torp = shooter.torpedo, torpMount = getCompartmentById(shooter, 'torp_mount');
    if (torp && torp.loaded && (!torpMount || torpMount.hp >= 30) && gunRatio >= 0.25 && rangeNm <= torp.rangeNm) {
      const torpTarget = pickTarget();
      if (torpTarget) {
        torp.loaded = false; if (torp.reloads > 0) { torp.reloads -= 1; torp.reloadTimer = 1; }
        const evasion = getShipEvasionFactor(torpTarget);
        if (Math.random() < Math.min(0.68, Math.max(0.14, ((0.34 - rangeNm * 0.014) * (torpTarget.type === 'DD' ? 0.55 : (torpTarget.type === 'CL' ? 0.85 : 1.18)) * ((tod.key === 'night' && torp.isOxygen) ? 1.25 : 1.0) * fatAccMult) / evasion))) {
          const hits = Math.random() < 0.28 ? 2 : 1, vuln = HULL_VULNERABILITY[torpTarget.type] || HULL_VULNERABILITY.CA, armorProf = torpTarget.armorProfile || buildShipArmorProfile(torpTarget), torpDmg = Math.max(15, Math.round(hits * torp.power * (0.85 + Math.random() * 0.35) * vuln.torp * Math.max(0.68, 1 - (armorProf.torpedoBelt / 260)))), hitInfo = applySurfaceTorpedoDamage(torpTarget, torpDmg, hits, shooter.name);
          events.push(`🔥${shooter.name}の${torp.name}${hits}本が「${torpTarget.name}」に命中${hitInfo ? `[${hitInfo.comp.label}${hitInfo.cascadeNotes.length ? '・' + hitInfo.cascadeNotes[0] : ''}]` : ''}(浸水・大破損害${torpDmg})`);
        } else events.push(`${shooter.name}が${torp.name}発射(回避・外れ)`);
      }
    }
  }
  return events;
}
function resolveSurfaceBattle(aTf, eTf, rangeNm, tod) {
  if (!getAliveShips(aTf).length || !getAliveShips(eTf).length) return;
  for (const s of getAliveShips(eTf)) { addShipFatigue(s, 7); s._combatTurn = gameState.turn; }
  const isNight = tod.key === 'night', slMode = aTf.searchlightMode || 'auto', slShip = (isNight && slMode !== 'off') ? resolveSearchlightShip(aTf) : null, rBand = getRangeBandInfo(rangeNm);
  let alliedIllumMult = 1.0, enemyIllumMult = 1.0, illumNote = '';
  if (isNight) { if (slShip) { const isActive = slMode === 'active'; alliedIllumMult = isActive ? 1.28 : 1.16; enemyIllumMult = isActive ? 1.15 : 1.06; illumNote = ` ／ 🔦${slShip.name}が${isActive ? '積極探照灯照射' : '自動探照灯・照明弾照射'}`; } else if (slMode === 'off') { alliedIllumMult = 0.88; illumNote = ' ／ 🌑無照射・暗夜隠密戦'; } }
  const aEvents = executeSideGunneryAndTorpedo(aTf, eTf, rangeNm, tod, { atkIllumMult: alliedIllumMult }), eEvents = executeSideGunneryAndTorpedo(eTf, aTf, rangeNm, tod, { atkIllumMult: enemyIllumMult, enemySpotlightShipId: slShip ? slShip.id : null });
  const summaryParts = [];
  if (aEvents.length) summaryParts.push(`味方射撃: ${aEvents.slice(0, 3).join('／')}${aEvents.length > 3 ? ` 他${aEvents.length - 3}艦` : ''}`);
  if (eEvents.length) summaryParts.push(`敵反撃: ${eEvents.slice(0, 3).join('／')}${eEvents.length > 3 ? ` 他${eEvents.length - 3}艦` : ''}`);
  addLog('砲戦', `【水上戦闘 ${rBand.label}／${rBand.plunging ? '大落角甲板戦' : '水平舷側・雷撃戦'}${illumNote}】${aTf.name} vs ${eTf.name}！ ${summaryParts.join(' ｜ ') || '双方が射程外で牽制'}`);
  if (!getAliveShips(eTf).length) { delete gameState.contacts[eTf.id]; clearStrikeTargetIfMatches(eTf.id, '敵目標が撃滅されたため航空攻撃目標を解除。'); for (const m of gameState.activeReconMissions) if (m.mode === 'shadow' && m.shadowTargetId === eTf.id) releaseMissionToReturn(m, `【触接終了】${m.planeType} は目標艦隊が撃滅されたため触接を終了し帰投を開始。`); }
}
function applySurfaceGunDamage(ship, dmg, mode, isPlunging, attackerName = '敵艦砲') {
  if (ship.hp <= 0) return null; ship.hp = Math.max(0, ship.hp - dmg); let hitInfo = null;
  if (mode === 'nonpen') { hitInfo = applyCompartmentDamage(ship, dmg, { preferredCats: ['bridge', 'guns'], isPenetrating: false, sourceLabel: attackerName }); if (Math.random() < 0.55) applyAaMountDamage(ship, 0.75, { preferLight: true, hitsCount: 1 }); if (Math.random() < 0.25) igniteShipFire(ship, 7 + Math.floor(Math.random() * 6)); }
  else {
    const prefIds = isPlunging ? (isCarrierShip(ship) ? ['deck_fwd', 'deck_mid', 'deck_aft', 'hangar', 'boiler_1', 'boiler_2', 'engine_1', 'engine_2'] : ['boiler_1', 'boiler_2', 'engine_1', 'engine_2', 'mag_fwd', 'mag_aft', 'turret_1', 'turret_2']) : ['turret_1', 'turret_2', 'sec_guns', 'bridge', 'funnel', 'boiler_1', 'boiler_2', 'engine_1', 'engine_2', 'rudder', 'mag_fwd', 'mag_aft'];
    hitInfo = applyCompartmentDamage(ship, dmg, { preferredIds, isPenetrating: true, sourceLabel: attackerName });
    if (Math.random() < 0.35) applyAaMountDamage(ship, 0.85, { preferLight: false, hitsCount: 1 });
    if (Math.random() < 0.35) { ship.flooding = Math.min(100, ship.flooding + Math.round(dmg * 0.4)); ship.listAngle = Math.min(35, Math.round(ship.flooding * 0.30)); }
    if (Math.random() < 0.58) igniteShipFire(ship, 12 + Math.floor(Math.random() * 12));
    if (ship.torpedo?.isOxygen && ship.torpedo.reloadTimer > 0 && Math.random() < 0.25) { const detDmg = 22 + Math.floor(Math.random() * 14); ship.hp = Math.max(0, ship.hp - detDmg); applyCompartmentDamage(ship, 35, { preferredIds: ['torp_mount', 'boiler_1', 'engine_1'], isPenetrating: true, sourceLabel: '酸素魚雷誘爆' }); ship.torpedo.reloadTimer = 0; igniteShipFire(ship, 24); addLog('砲戦', `💥【酸素魚雷誘爆！】次発装填中の「${ship.name}」の魚雷発射管に被弾引火し大爆発（追加損害${detDmg}）！`); }
  }
  syncShipCompartmentsToLegacy(ship); if (ship.hp > 0 && isCarrierShip(ship) && mode === 'pen') triggerCarrierSecondaryExplosion(ship, '徹甲弾貫通'); if (ship.hp === 0) addLog('砲戦', `【沈没】${ship.name} が大破沈没！`); return hitInfo;
}
function applySurfaceTorpedoDamage(ship, dmg, hits, attackerName = '敵魚雷') {
  if (ship.hp <= 0) return null; ship.hp = Math.max(0, ship.hp - dmg); const vuln = HULL_VULNERABILITY[ship.type] || HULL_VULNERABILITY.CA;
  const hitInfo = applyCompartmentDamage(ship, dmg, { preferredIds: ['boiler_1', 'boiler_2', 'engine_1', 'engine_2', 'rudder', 'mag_fwd', 'mag_aft', 'avgas'], isTorpedo: true, isPenetrating: true, sourceLabel: attackerName });
  ship.flooding = Math.min(100, ship.flooding + Math.round(hits * (16 + Math.floor(Math.random() * 10)) * Math.max(0.8, vuln.torp * 0.65))); ship.listAngle = Math.min(35, Math.round(ship.flooding * 0.34));
  if (Math.random() < 0.42) igniteShipFire(ship, 11 + Math.floor(Math.random() * 10)); if (ship.hp > 0 && ship.type === 'DD' && Math.random() < (hits >= 2 ? 0.90 : 0.45)) ship.hp = 0;
  syncShipCompartmentsToLegacy(ship); if (ship.hp > 0 && isCarrierShip(ship)) triggerCarrierSecondaryExplosion(ship, '魚雷命中'); if (ship.hp === 0) addLog('砲戦', `【${ship.type === 'DD' ? '轟沈' : '轟沈・大破沈没'}】${ship.name} が魚雷命中の浸水により沈没！`); return hitInfo;
}
function setShipDcMode(tfId, shipId, mode) {
  const tf = gameState.taskForces.find(t => t.id === tfId), ship = tf?.ships.find(s => s.id === shipId); if (!ship || ship.hp <= 0) return;
  if (mode === 'counterflood' && (ship.listAngle || 0) <= 0) { showToast(`${ship.name}: 傾斜がないため反対舷注水は不要です`); return; }
  ship.dcMode = mode; showToast(`${ship.name}: ${{ balanced: '標準応急（消火・排水均等）', fire: '🚒 消火注力（消火能力2倍）', counterflood: '⚖️ 反対舷注水（傾斜急速復元・浮力減）' }[mode] || mode}`); renderLeftPanel();
}
function phase5DamageControl() {
  let dcCount = 0, reloadedCount = 0; const reloadedNames = new Set();
  for (const tf of getActiveTaskForces()) {
    const isAllied = tf.side === 'allied';
    for (const s of getAliveShips(tf)) {
      if (!isAllied) s.dcMode = ((s.fire || 0) >= 35 && (s.listAngle || 0) < 12) ? 'fire' : ((s.listAngle || 0) >= 14 ? 'counterflood' : 'balanced');
      else if (s.dcMode === 'counterflood' && (s.listAngle || 0) <= 0) s.dcMode = 'balanced';
      const mode = s.dcMode || 'balanced', dcMult = getFatigueTier(s.fatigue).dcMult; let acted = false;
      if ((s.fire || 0) > 0) {
        acted = true; const spread = s.fire >= 60 ? 11 : (s.fire >= 30 ? 7 : 4), fireDmg = Math.max(2, Math.round(s.fire * 0.14)); s.hp = Math.max(0, s.hp - fireDmg);
        applyCompartmentDamage(s, Math.max(2, Math.round(fireDmg * 1.1)), { preferredCats: isCarrierShip(s) ? ['deck', 'vital'] : ['guns', 'engine', 'bridge'], isPenetrating: false, sourceLabel: '火災延焼' });
        if (s.hp <= 0) { addLog('応急', `🔥【火災延焼・沈没】${s.name} は猛火の延焼により大爆発・沈没！`); continue; }
        if (isCarrierShip(s) && s.fire >= 55 && Math.random() < 0.22) { triggerCarrierSecondaryExplosion(s, '大火災延焼'); if (s.hp <= 0) continue; }
        s.fire = Math.max(0, Math.min(100, s.fire + spread - Math.max(5, Math.round((mode === 'fire' ? 24 : (mode === 'counterflood' ? 7 : 14)) * dcMult))));
        if (isAllied && s.fire === 0) addLog('応急', `🧯 【鎮火完了】${s.name} の応急工作班が火災を完全に鎮火！`);
      }
      if ((s.flooding || 0) > 0 || (s.listAngle || 0) > 0) {
        acted = true;
        if (mode === 'counterflood') { if (s.listAngle > 0) { const listDrop = Math.min(s.listAngle, Math.max(4, Math.round((9 + Math.floor(Math.random() * 5)) * dcMult))); s.listAngle = Math.max(0, s.listAngle - listDrop); s.flooding = Math.min(100, s.flooding + Math.max(2, Math.round(listDrop * 0.75))); if (isAllied) addLog('応急', `⚖️ 【反対舷注水】${s.name} が反対舷区画へ注水を実施し傾斜を復元（傾斜${s.listAngle}° / 総浸水${s.flooding}%）。`); if (s.listAngle === 0) s.dcMode = 'balanced'; } else { s.flooding = Math.max(0, s.flooding - Math.max(3, Math.round(5 * dcMult))); s.dcMode = 'balanced'; } }
        else { s.flooding = Math.max(0, s.flooding - Math.max(3, Math.round((mode === 'fire' ? 4 : 8) * dcMult))); s.listAngle = Math.max(0, Math.min(s.listAngle, Math.round(s.flooding * 0.28))); }
        if (s.flooding >= 100 || s.listAngle >= 35) { s.hp = 0; addLog('応急', `🌊【${s.listAngle >= 35 ? `大傾斜(${s.listAngle}°)による転覆` : '浮力喪失'}・沈没】${s.name} は浸水制御不能となり沈没！`); continue; }
      }
      const prevDeck = s.subsystems.deck;
      if (s.compartments && (s.fire || 0) < 30 && (s.fatigue || 0) < 85) {
        for (const c of s.compartments) { const repairAmt = (c.cat === 'deck' && isCarrierShip(s) && !isAllied) ? 5 : 2; if (c.hp > 0 && c.hp < c.maxHp) c.hp = Math.min(c.maxHp, c.hp + repairAmt); if (c.flooding > 0) c.flooding = Math.max(0, c.flooding - 6); }
        if (s.aaMounts && Math.random() < 0.28) for (const m of s.aaMounts) if (m.activeBarrels > 0 && m.activeBarrels < m.maxBarrels) { m.activeBarrels++; break; }
        syncShipCompartmentsToLegacy(s);
        const contact = !isAllied ? gameState.contacts[tf.id] : null;
        if (isCarrierShip(s) && !isAllied && prevDeck < 40 && s.subsystems.deck >= 40 && contact?.isLive) addLog('索敵', `📡【敵空母甲板応急復旧】${contact.level >= 2 ? `敵空母「${s.name}」` : '視認中の敵空母'}の飛行甲板応急補修が完了し、艦載機の発着艦が再開された模様！`);
      }
      if (s.torpedo && !s.torpedo.loaded && s.torpedo.reloadTimer > 0 && (s.torpedo.reloadTimer = Math.max(0, s.torpedo.reloadTimer - 1)) === 0) { s.torpedo.loaded = true; if (isAllied) { reloadedCount++; reloadedNames.add(s.torpedo.name || '魚雷'); } }
      if (isAllied && acted) dcCount++;
    }
  }
  if (dcCount > 0) addLog('応急', `損傷艦 ${dcCount}隻の応急工作班が消火・排水・傾斜復元作業を実施。`);
  if (reloadedCount > 0) addLog('砲戦', `🔧 【次発装填完了】${reloadedCount}隻の水上艦が${Array.from(reloadedNames).join('・')}の次発装填を完了。`);
}
function checkConvoyLandingAndBattleStatus() {
  const henderson = getBaseById('BASE_HENDERSON'), hendersonSuppressed = henderson ? !isBaseOperational(henderson) : true;
  if (gameState.landingStatus === 'in_progress') {
    const aliveAps = getAlliedAliveTransports();
    if (!aliveAps.length) { gameState.landingStatus = 'failed_sunk'; addLog('司令', '🚨【揚陸作戦失敗・輸送船団喪失】一木支隊第2梯団・横須賀第五特別陸戦隊の輸送船（金龍丸・ぼすとん丸・大福丸）が揚陸前に全艦撃沈・離脱となり、ガダルカナル増援揚陸作戦は頓挫！'); showToast('🚨 輸送船団喪失により揚陸作戦失敗！'); }
    else if (gameState.turn > LUNGA_LANDING_ZONE.deadlineTurn) { gameState.landingStatus = 'failed_timeout'; addLog('司令', '⏰【揚陸作戦失敗・揚陸期限超過】8月25日23:00の揚陸期限内にルンガ・タイボ岬沖へ到達できず、輸送船団の突入作戦は時間切れ失敗！（以後、艦隊決戦および撤退戦へ移行）'); showToast('⏰ 揚陸期限超過（以後は艦隊決戦・撤退戦へ移行）'); }
    else {
      for (const tf of getActiveTaskForces('allied')) {
        const tfAps = getAliveShips(tf).filter(s => s.type === 'AP'); if (!tfAps.length) continue;
        const dZone = calcDist(tf.x, tf.y, LUNGA_LANDING_ZONE.x, LUNGA_LANDING_ZONE.y);
        if (dZone <= LUNGA_LANDING_ZONE.radiusNm) {
          if (!hendersonSuppressed) { if (!tf._warnedHendersonActive) { tf._warnedHendersonActive = true; addLog('司令', `⚠️【揚陸待機・飛行場未制圧】${tf.name} は${LUNGA_LANDING_ZONE.name}（距離${Math.round(dZone)}nm）に到達するも、ヘンダーソン飛行場が稼働中（未舗装滑走路${henderson.runwayHp}%）のため強行揚陸を実施できず！ 艦砲射撃または航空攻撃で滑走路耐久を40%未満へ制圧せよ！`); showToast('⚠️ ヘンダーソン飛行場を40%未満に制圧しないと揚陸できません！'); } }
          else { gameState.landingStatus = 'succeeded'; gameState.landingTurn = gameState.turn; if (henderson?.intel) Object.assign(henderson.intel, { knownRunwayHp: henderson.runwayHp, lastReconTurn: gameState.turn, lastReconClock: formatClock(gameState.hour), lastReconSource: '揚陸部隊突入確認' }); addLog('司令', `🎉【第一目標達成！ルンガ・タイボ岬沖揚陸成功】ヘンダーソン飛行場制圧下（滑走路${henderson ? henderson.runwayHp : 0}%）において、${tf.name}（残存輸送船${tfAps.length}隻：${tfAps.map(s => s.name).join('・')}）が${LUNGA_LANDING_ZONE.name}へ突入し揚陸作戦に成功！ 残存艦隊を北方トラック／ショートランドへ離脱保全せよ（8/26 04:00の米増援ワスプ隊に警戒）！`); showToast('🎉 ルンガ沖揚陸成功！艦隊を撤退海域へ離脱保全せよ'); break; }
        }
      }
    }
  }
  const activeAllies = getActiveTaskForces('allied'), retreatedAllies = gameState.taskForces.filter(t => t.side === 'allied' && t.retreated);
  if (activeAllies.length === 0 && !gameState.operationEnded) {
    gameState.operationEnded = true; const retShips = retreatedAllies.reduce((a, t) => a + getAliveShips(t).length, 0);
    if (retreatedAllies.length > 0) { addLog('司令', `${gameState.landingStatus === 'succeeded' ? '🎉【作戦完全勝利・全艦隊離脱完了】揚陸作戦を完遂し、残存全艦隊が無事戦場離脱に成功しました！' : '🏳️【作戦終了・全艦隊撤退完了】在戦場全艦隊が撤退海域より離脱し戦力を保全しました。'}（無事帰投艦艇: ${retShips}隻）`); showToast(gameState.landingStatus === 'succeeded' ? '🎉 作戦完全勝利！全艦隊離脱完了' : '🏳️ 全艦隊が戦場離脱を完了しました'); }
    else { addLog('司令', '【作戦失敗】味方全艦隊が戦闘不能・喪失となりました。'); showToast('⚠️ 味方全艦隊が戦闘不能となりました'); }
    return;
  }
  if (gameState.waspSpawned && getActiveTaskForces('enemy').length === 0 && !gameState.operationEnded) { gameState.operationEnded = true; addLog('司令', '🎉【作戦完全勝利・敵機動部隊撃滅/撃退】増援の米第18任務群（ワスプ隊）を含む敵第61任務部隊をすべて撃滅・撃退しました！'); showToast('🎉 作戦完全勝利！敵艦隊を撃滅・撃退しました'); return; }
  if (gameState.turn >= OPERATION_MAX_TURN && !gameState.operationEnded) { gameState.operationEnded = true; addLog('司令', gameState.landingStatus === 'succeeded' ? '🎉【作戦終了（8/27 05:00）・作戦勝利】ルンガ沖揚陸作戦を成功させ、8月27日05:00の作戦期限を迎えました！' : '⏰【作戦終了（8/27 05:00）・時間切れ】作戦終了期限に到達しました。'); showToast('⏰ 8/27 05:00 作戦終了期限に到達'); }
}
