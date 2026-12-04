(function(global) {
  const AIRCRAFT_TYPES = {
    zero_21:  { name: '零戦二一型', short: '零戦', owner: 'JP', category: 'fighter', isSeaplane: false, isLarge: false, speedKt: 180, rangeNm: 550, airCombat: 28, defense: 14, reconPower: 4, reconWidthNm: 14, attackKind: 'bomb', bombPower: 14, penetration: 2, antiShipHit: 0.18 },
    val_11:   { name: '九九艦爆一一型', short: '九九艦爆', owner: 'JP', category: 'diveBomber', isSeaplane: false, isLarge: false, speedKt: 160, rangeNm: 420, airCombat: 8, defense: 12, reconPower: 5, reconWidthNm: 16, attackKind: 'bomb', bombPower: 42, penetration: 9, antiShipHit: 0.44 },
    kate_12:  { name: '九七艦攻一二型', short: '九七艦攻', owner: 'JP', category: 'torpedoBomber', isSeaplane: false, isLarge: false, speedKt: 150, rangeNm: 480, airCombat: 5, defense: 11, reconPower: 5, reconWidthNm: 16, attackKind: 'torpedo', bombPower: 54, penetration: 12, antiShipHit: 0.36 },
    betty_11: { name: '一式陸攻一一型', short: '一式陸攻', owner: 'JP', category: 'levelBomber', isSeaplane: false, isLarge: true, speedKt: 170, rangeNm: 850, airCombat: 6, defense: 9, reconPower: 7, reconWidthNm: 20, attackKind: 'torpedo', bombPower: 56, penetration: 12, antiShipHit: 0.30 },
    rufe_2:   { name: '二式水上戦闘機', short: '二式水戦', owner: 'JP', category: 'fighter', isSeaplane: true, isLarge: false, speedKt: 160, rangeNm: 380, airCombat: 22, defense: 13, reconPower: 5, reconWidthNm: 15, attackKind: 'bomb', bombPower: 12, penetration: 2, antiShipHit: 0.15 },
    jake_0:   { name: '零式三座水偵', short: '零式水偵', owner: 'JP', category: 'recon', isSeaplane: true, isLarge: false, speedKt: 130, rangeNm: 520, airCombat: 3, defense: 10, reconPower: 16, reconWidthNm: 24, attackKind: 'bomb', bombPower: 10, penetration: 1, antiShipHit: 0.12 },
    mavis_97: { name: '九七式飛行艇', short: '九七大艇', owner: 'JP', category: 'recon', isSeaplane: true, isLarge: true, speedKt: 120, rangeNm: 1100, airCombat: 4, defense: 12, reconPower: 20, reconWidthNm: 32, attackKind: 'bomb', bombPower: 24, penetration: 4, antiShipHit: 0.14 },
    f4f_4:    { name: 'F4F-4 ワイルドキャット', short: 'F4F', owner: 'US', category: 'fighter', isSeaplane: false, isLarge: false, speedKt: 175, rangeNm: 420, airCombat: 27, defense: 18, reconPower: 4, reconWidthNm: 14, attackKind: 'bomb', bombPower: 12, penetration: 2, antiShipHit: 0.16 },
    sbd_3:    { name: 'SBD-3 ドーントレス', short: 'SBD', owner: 'US', category: 'diveBomber', isSeaplane: false, isLarge: false, speedKt: 160, rangeNm: 480, airCombat: 10, defense: 16, reconPower: 7, reconWidthNm: 18, attackKind: 'bomb', bombPower: 58, penetration: 14, antiShipHit: 0.46 },
    tbf_1:    { name: 'TBF-1 アベンジャー', short: 'TBF', owner: 'US', category: 'torpedoBomber', isSeaplane: false, isLarge: false, speedKt: 155, rangeNm: 520, airCombat: 7, defense: 16, reconPower: 6, reconWidthNm: 16, attackKind: 'torpedo', bombPower: 48, penetration: 10, antiShipHit: 0.22 },
    b17_e:    { name: 'B-17E フライングフォートレス', short: 'B-17E', owner: 'US', category: 'levelBomber', isSeaplane: false, isLarge: true, speedKt: 185, rangeNm: 950, airCombat: 14, defense: 26, reconPower: 9, reconWidthNm: 22, attackKind: 'bomb', bombPower: 46, penetration: 11, antiShipHit: 0.12 },
    os2u_3:   { name: 'OS2U キングフィッシャー', short: 'OS2U', owner: 'US', category: 'recon', isSeaplane: true, isLarge: false, speedKt: 115, rangeNm: 360, airCombat: 2, defense: 10, reconPower: 14, reconWidthNm: 22, attackKind: 'bomb', bombPower: 8, penetration: 1, antiShipHit: 0.10 },
    pby_5:    { name: 'PBY-5 カタリナ', short: 'PBY', owner: 'US', category: 'recon', isSeaplane: true, isLarge: true, speedKt: 110, rangeNm: 1050, airCombat: 3, defense: 13, reconPower: 19, reconWidthNm: 32, attackKind: 'bomb', bombPower: 22, penetration: 4, antiShipHit: 0.12 }
  };

  const RECON_PRIORITY = ['mavis_97', 'pby_5', 'jake_0', 'os2u_3', 'sbd_3', 'kate_12', 'tbf_1', 'betty_11', 'b17_e', 'zero_21', 'f4f_4', 'rufe_2'];

  const INITIAL_SHIP_AIR = {
    shokaku_cv: { zero_21: 27, val_11: 27, kate_12: 18 }, ryujo_cv: { zero_21: 24, kate_12: 9 },
    kongo_bb: { jake_0: 3 }, nagato_bb: { jake_0: 3 }, takao_ca: { jake_0: 3 }, myoko_ca: { jake_0: 3 }, mogami_ca: { jake_0: 3 },
    tone_ca: { jake_0: 5 }, chokai_ca: { jake_0: 3 }, aoba_ca: { jake_0: 2 }, furutaka_ca: { jake_0: 2 }, nagara_cl: { jake_0: 1 }, sendai_cl: { jake_0: 1 },
    lexington_cv: { f4f_4: 29, sbd_3: 36, tbf_1: 15 }, yorktown_cv: { f4f_4: 28, sbd_3: 36, tbf_1: 14 }, wasp_cv: { f4f_4: 29, sbd_3: 36, tbf_1: 12 },
    nc_bb: { os2u_3: 3 }, neworleans_ca: { os2u_3: 4 }, portland_ca: { os2u_3: 4 }, pensacola_ca: { os2u_3: 4 }
  };

  const INITIAL_BASE_AIR = {
    rabaul: { zero_21: 36, betty_11: 48, mavis_97: 6 }, buin_shortland: { rufe_2: 6, jake_0: 12 }, santa_isabel: { rufe_2: 6, jake_0: 4 },
    tulagi: { pby_5: 8 }, guadalcanal: { f4f_4: 19, sbd_3: 12 }, espiritu_santo: { b17_e: 18, pby_5: 12, f4f_4: 12 }
  };

  let flightSeq = 1;
  const sumSquadrons = (sq) => Object.values(sq || {}).reduce((a, b) => a + b, 0);

  function initAirMap(obj, table, key) {
    if (!obj || obj.airUnits) return;
    obj.airUnits = {};
    Object.entries(table[key] || {}).forEach(([k, cnt]) => { if (cnt > 0) obj.airUnits[k] = cnt; });
  }
  const initShipAirUnits = (sh) => initAirMap(sh, INITIAL_SHIP_AIR, sh?.classKey);
  const initBaseAirUnits = (b) => initAirMap(b, INITIAL_BASE_AIR, b?.id);

  function getReadyAirMap(sourceType, unit) {
    const out = {};
    if (!unit) return out;
    if (sourceType === 'base') {
      initBaseAirUnits(unit);
      Object.entries(unit.airUnits || {}).forEach(([k, v]) => { if (v > 0) out[k] = v; });
      return out;
    }
    const shipApi = global.SolomonShips;
    (unit.ships || []).forEach((sh) => {
      if (sh.sunk) return;
      initShipAirUnits(sh);
      if (shipApi && !shipApi.getShipEffectiveStats(sh).canOperateAircraft) return;
      Object.entries(sh.airUnits || {}).forEach(([k, v]) => { if (v > 0) out[k] = (out[k] || 0) + v; });
    });
    return out;
  }

  function getReconCapability(sourceType, unit) {
    const ready = getReadyAirMap(sourceType, unit);
    const totalReconPlanes = RECON_PRIORITY.reduce((acc, k) => acc + (ready[k] || 0), 0);
    const primaryKey = RECON_PRIORITY.find((k) => (ready[k] || 0) > 0) || null;
    const sp = primaryKey ? AIRCRAFT_TYPES[primaryKey] : null;
    return { maxLines: Math.min(5, totalReconPlanes), totalReconPlanes, primaryKey, primarySpec: sp, maxRangeNm: sp ? sp.rangeNm : 380, reconWidthNm: sp ? (sp.reconWidthNm || 20) : 20 };
  }

  const formatAirSummary = (airMap) => {
    const entries = Object.entries(airMap || {}).filter(([, c]) => c > 0);
    return entries.length ? entries.map(([k, c]) => `${AIRCRAFT_TYPES[k]?.short || k}${c}`).join('・') : '稼働機なし';
  };
  const activeAirKeys = (fl) => Object.keys(fl?.squadrons || {}).filter((k) => fl.squadrons[k] > 0);
  const getFlightReconPower = (fl) => { const ks = activeAirKeys(fl); return ks.length ? Math.max(...ks.map((k) => AIRCRAFT_TYPES[k]?.reconPower || 4)) : 4; };
  const getFlightReconWidthNm = (fl, phase = 'day') => {
    const ks = activeAirKeys(fl), baseW = ks.length ? Math.max(...ks.map((k) => AIRCRAFT_TYPES[k]?.reconWidthNm || 18)) : 18;
    return Math.max(8, Math.round(baseW * (phase === 'night' ? 0.35 : phase === 'twilight' ? 0.70 : 1.0)));
  };

  function consumeAirFromSource(sourceType, unit, reqMap) {
    if (sourceType === 'base') {
      initBaseAirUnits(unit);
      Object.entries(reqMap).forEach(([k, need]) => { unit.airUnits[k] = Math.max(0, (unit.airUnits[k] || 0) - need); });
      return;
    }
    const shipApi = global.SolomonShips;
    Object.entries(reqMap).forEach(([k, need]) => {
      let rem = need;
      (unit.ships || []).forEach((sh) => {
        if (rem <= 0 || sh.sunk || (shipApi && !shipApi.getShipEffectiveStats(sh).canOperateAircraft)) return;
        initShipAirUnits(sh);
        const take = Math.min(sh.airUnits[k] || 0, rem);
        if (take > 0) { sh.airUnits[k] -= take; rem -= take; }
      });
    });
  }

  function returnAirToSource(sourceType, unit, squadrons) {
    if (!unit) return false;
    if (sourceType === 'base') {
      if ((unit.airbaseLv || 0) <= 0) return false;
      initBaseAirUnits(unit);
      Object.entries(squadrons || {}).forEach(([k, cnt]) => { if (cnt > 0) { unit.airUnits[k] = (unit.airUnits[k] || 0) + cnt; squadrons[k] = 0; } });
      return true;
    }
    const shipApi = global.SolomonShips;
    const activeShips = (unit.ships || []).filter((sh) => !sh.sunk && (!shipApi || shipApi.getShipEffectiveStats(sh).canOperateAircraft));
    if (!activeShips.length) return false;
    const cvList = activeShips.filter((sh) => shipApi?.SHIP_CLASSES[sh.classKey]?.role === 'CV');
    const seaList = activeShips.filter((sh) => ['BB', 'CA', 'CL'].includes(shipApi?.SHIP_CLASSES[sh.classKey]?.role));

    let allLanded = true;
    Object.entries(squadrons || {}).forEach(([k, cnt]) => {
      if (cnt <= 0) return;
      const destList = AIRCRAFT_TYPES[k]?.isSeaplane ? seaList : cvList;
      if (!destList.length) { allLanded = false; return; }
      let rem = cnt;
      destList.forEach((sh, idx) => { initShipAirUnits(sh); const share = idx === destList.length - 1 ? rem : Math.ceil(rem / (destList.length - idx)); sh.airUnits[k] = (sh.airUnits[k] || 0) + share; rem -= share; });
      squadrons[k] = 0;
    });
    return allLanded;
  }

  function computeReconSectorLines(originLat, originLon, bearingDeg, rangeNm, spreadDeg, lineCount) {
    const logistics = global.SolomonLogistics;
    if (!logistics?.calcDestinationPoint) return [];
    const n = Math.max(1, Math.min(5, Math.floor(lineCount || 1))), spread = Math.max(0, Math.min(180, Number(spreadDeg) || 0));
    const center = ((Number(bearingDeg) % 360) + 360) % 360, dist = Math.max(40, Number(rangeNm) || 250), stepDeg = n > 1 ? spread / (n - 1) : 0;
    return Array.from({ length: n }, (_, i) => {
      const deg = (center + (n === 1 ? 0 : (-spread * 0.5 + stepDeg * i)) + 360) % 360;
      const turnPt = logistics.calcDestinationPoint(originLat, originLon, deg, dist);
      const crossDeg = (deg + (i < n - 1 ? 90 : -90) + 360) % 360;
      const crossNm = n > 1 ? Math.min(35, Math.round(dist * ((stepDeg * Math.PI) / 180) * 0.32)) : 20;
      const crossPt = logistics.calcDestinationPoint(turnPt[0], turnPt[1], crossDeg, crossNm);
      return { lineIndex: i + 1, bearingDeg: Math.round(deg), turnLat: turnPt[0], turnLon: turnPt[1], crossLat: crossPt[0], crossLon: crossPt[1] };
    });
  }

  function validateLaunchSource(sourceType, sourceUnit, phase) {
    if (!sourceUnit) return '発進元ユニットが見つかりません。';
    if (phase === 'night') return '夜間のため航空機を発進できません。';
    if (sourceType === 'fleet' && sourceUnit.radioSilence !== false) return `${sourceUnit.short}は「無線封止中」のため発進できません（先に無線封止を解除してください）。`;
    if (sourceType === 'base') {
      const airSpec = global.SolomonLogistics?.getBaseAirSpec(sourceUnit);
      if (!airSpec?.canLaunch || (sourceUnit.airbaseLv || 0) <= 0) return `${sourceUnit.short}からは航空機を発進できません。`;
    }
    return null;
  }

  function launchReconSector(sourceType, sourceUnit, params, phase = 'day') {
    const err = validateLaunchSource(sourceType, sourceUnit, phase);
    if (err) return { ok: false, reason: err };

    const reqLines = Math.max(1, Math.min(5, Math.floor(params?.lineCount || 3))), tempReady = { ...getReadyAirMap(sourceType, sourceUnit) }, pickedPerLine = [];
    for (let i = 0; i < reqLines; i++) {
      const k = RECON_PRIORITY.find((key) => (tempReady[key] || 0) > 0);
      if (!k) break;
      pickedPerLine.push(k); tempReady[k] -= 1;
    }
    if (!pickedPerLine.length) return { ok: false, reason: '発進可能な偵察機・索敵機がありません。' };

    const actualLines = pickedPerLine.length, minRange = Math.min(...pickedPerLine.map((k) => AIRCRAFT_TYPES[k]?.rangeNm || 380));
    const rangeNm = Math.max(40, Math.min(minRange, Math.round(params?.rangeNm || 250))), bearingDeg = ((Number(params?.bearingDeg) % 360) + 360) % 360;
    const spreadDeg = actualLines === 1 ? 0 : Math.max(10, Math.min(180, Number(params?.spreadDeg) || 60));

    const sectorLines = computeReconSectorLines(sourceUnit.lat, sourceUnit.lon, bearingDeg, rangeNm, spreadDeg, actualLines);
    const totalConsume = {};
    pickedPerLine.forEach((k) => { totalConsume[k] = (totalConsume[k] || 0) + 1; });
    consumeAirFromSource(sourceType, sourceUnit, totalConsume);

    const flights = sectorLines.map((ln, idx) => {
      const k = pickedPerLine[idx], sp = AIRCRAFT_TYPES[k];
      return {
        id: `air_${flightSeq++}`, name: `${sourceUnit.short}索敵${ln.lineIndex}番線`, shortName: `${sourceUnit.short}索敵${ln.lineIndex}`,
        owner: sourceUnit.owner, mission: 'recon', status: 'outbound', shadowTurns: 0, lineIndex: ln.lineIndex, totalLines: actualLines, sectorBearingDeg: ln.bearingDeg,
        originType: sourceType, originId: sourceUnit.id, prevLat: sourceUnit.lat, prevLon: sourceUnit.lon, lat: sourceUnit.lat, lon: sourceUnit.lon,
        targetLat: ln.turnLat, targetLon: ln.turnLon, crossLat: ln.crossLat, crossLon: ln.crossLon, targetFleetId: null,
        speedKt: sp?.speedKt || 130, maxRangeNm: sp?.rangeNm || 450, flownNm: 0, squadrons: { [k]: 1 }, knownBy: { JP: sourceUnit.owner === 'JP', US: sourceUnit.owner === 'US' }
      };
    });
    return { ok: true, flights, actualLines, bearingDeg: Math.round(bearingDeg), spreadDeg: Math.round(spreadDeg), rangeNm, summary: formatAirSummary(totalConsume) };
  }

  function launchAirMission(sourceType, sourceUnit, mission, targetLat, targetLon, targetFleetId = null, phase = 'day', sectorParams = null) {
    if (mission === 'recon') {
      const l = global.SolomonLogistics;
      return launchReconSector(sourceType, sourceUnit, {
        bearingDeg: sectorParams?.bearingDeg ?? (l ? l.calcBearingDeg(sourceUnit.lat, sourceUnit.lon, targetLat, targetLon) : 90),
        rangeNm: sectorParams?.rangeNm ?? (l ? l.calcNauticalMiles(sourceUnit.lat, sourceUnit.lon, targetLat, targetLon) : 250),
        spreadDeg: sectorParams?.spreadDeg ?? 60, lineCount: sectorParams?.lineCount ?? 3
      }, phase);
    }
    const err = validateLaunchSource(sourceType, sourceUnit, phase);
    if (err) return { ok: false, reason: err };

    const ready = getReadyAirMap(sourceType, sourceUnit), sq = {};
    let strikeCount = 0, fCount = 0;
    ['val_11', 'kate_12', 'betty_11', 'sbd_3', 'tbf_1', 'b17_e'].forEach((k) => { const t = Math.min(ready[k] || 0, 24 - strikeCount); if (t > 0) { sq[k] = t; strikeCount += t; } });
    if (!strikeCount) return { ok: false, reason: '発進可能な攻撃機（艦爆・艦攻・陸攻・重爆）がありません。' };
    ['zero_21', 'f4f_4', 'rufe_2'].forEach((k) => { const a = ready[k] || 0, t = Math.min(a, Math.min(12 - fCount, Math.max(4, Math.floor(a * 0.45)))); if (t > 0) { sq[k] = (sq[k] || 0) + t; fCount += t; } });

    const keys = Object.keys(sq), minSpeed = Math.min(...keys.map((k) => AIRCRAFT_TYPES[k]?.speedKt || 140)), minRange = Math.min(...keys.map((k) => AIRCRAFT_TYPES[k]?.rangeNm || 380));
    const dist = global.SolomonLogistics?.calcNauticalMiles(sourceUnit.lat, sourceUnit.lon, targetLat, targetLon) || 0;
    if (dist > minRange) return { ok: false, reason: `目標まで${Math.round(dist)}nmあり、行動半径(${minRange}nm)を超えています。` };

    consumeAirFromSource(sourceType, sourceUnit, sq);
    const flight = {
      id: `air_${flightSeq++}`, name: `${sourceUnit.short}攻撃隊`, shortName: `${sourceUnit.short}攻撃`,
      owner: sourceUnit.owner, mission: 'strike', status: 'outbound', shadowTurns: 0, originType: sourceType, originId: sourceUnit.id,
      prevLat: sourceUnit.lat, prevLon: sourceUnit.lon, lat: sourceUnit.lat, lon: sourceUnit.lon,
      targetLat, targetLon, targetFleetId, speedKt: minSpeed, maxRangeNm: minRange, flownNm: 0, squadrons: sq, knownBy: { JP: sourceUnit.owner === 'JP', US: sourceUnit.owner === 'US' }
    };
    return { ok: true, flight, flights: [flight], totalPlanes: sumSquadrons(sq), summary: formatAirSummary(sq) };
  }

  function resolveAirStrike(flight, targetFleet, originUnit, phase = 'day') {
    const logs = [], shipApi = global.SolomonShips, logistics = global.SolomonLogistics;
    const targetShips = (targetFleet?.ships || []).filter((sh) => !sh.sunk);
    if (!targetShips.length) return [`${flight.name}が目標海域に到達しましたが、敵艦隊はすでに存在しません。`];

    const form = shipApi?.getFormationSpec ? shipApi.getFormationSpec(targetFleet.formation) : { name: '複縦陣', capMul: 1.0, evasionMul: 1.0 };
    const bearing = logistics?.bearingToCompass ? logistics.bearingToCompass(logistics.calcBearingDeg(targetFleet.lat, targetFleet.lon, originUnit ? originUnit.lat : flight.lat, originUnit ? originUnit.lon : flight.lon)) : '不明';
    logs.push(`✈【空襲発生】${bearing}方向より${flight.name}（${formatAirSummary(flight.squadrons)}）が${targetFleet.name}（${form.name}）へ突入！`);

    const capReady = getReadyAirMap('fleet', targetFleet), capFighters = ['zero_21', 'f4f_4'].filter((k) => (capReady[k] || 0) > 0);
    const capCount = capFighters.reduce((a, k) => a + Math.min(capReady[k], 12), 0);
    if (capCount > 0 && phase !== 'night') {
      const airRadarNm = shipApi ? (shipApi.summarizeFleetShips(targetFleet).maxAirRadarNm || 0) : 0;
      const radarBonus = airRadarNm >= 50 ? 1.28 : airRadarNm > 0 ? 1.12 : 1.0;
      const escortPower = Object.entries(flight.squadrons).reduce((a, [k, c]) => a + (AIRCRAFT_TYPES[k]?.category === 'fighter' ? c * AIRCRAFT_TYPES[k].airCombat : 0), 0);
      const capPower = capCount * 26 * radarBonus * (form.capMul || 1.0);
      const attRate = Math.min(0.48, (capPower / Math.max(80, capPower + escortPower)) * 0.44);
      const capLoss = Math.min(capCount, Math.floor((escortPower / Math.max(100, capPower + escortPower)) * capCount * 0.45));
      let lostTotal = 0;
      Object.keys(flight.squadrons).forEach((k) => { const cur = flight.squadrons[k] || 0, loss = Math.min(cur, Math.round(cur * attRate * (0.7 + Math.random() * 0.6))); flight.squadrons[k] = cur - loss; lostTotal += loss; });
      if (capLoss > 0 && capFighters[0]) consumeAirFromSource('fleet', targetFleet, { [capFighters[0]]: capLoss });
      logs.push(`⚔ ${airRadarNm >= 50 ? '対空電探警戒下の' : ''}直衛戦闘機（${capCount}機）が迎撃！攻撃隊${lostTotal}機撃墜・直衛機${capLoss}機喪失。`);
    }

    const totalAa = shipApi ? shipApi.summarizeFleetShips(targetFleet).totalAa || 30 : 40;
    let aaShotDown = 0;
    Object.keys(flight.squadrons).forEach((k) => {
      const cur = flight.squadrons[k] || 0, sp = AIRCRAFT_TYPES[k];
      if (cur <= 0 || sp?.category === 'fighter') return;
      const loss = Math.min(cur, Math.round(cur * Math.min(0.40, (totalAa / 380) * Math.max(0.5, 16 / Math.max(8, sp?.defense || 12))) * (0.6 + Math.random() * 0.8)));
      flight.squadrons[k] = cur - loss; aaShotDown += loss;
    });
    if (aaShotDown > 0) logs.push(`💥 ${targetFleet.short}（${form.name}）の対空砲火により攻撃機${aaShotDown}機を撃墜！`);

    const weightedTargets = [];
    targetShips.forEach((sh) => {
      const role = shipApi?.SHIP_CLASSES[sh.classKey]?.role || 'DD', w = role === 'CV' ? 6 : role === 'BB' ? 4 : role === 'CA' || role === 'TP' ? 3 : 1;
      for (let i = 0; i < w; i++) weightedTargets.push(sh);
    });

    const hitDivisor = Math.max(0.75, form.evasionMul || 1.0);
    let totalHits = 0;
    Object.entries(flight.squadrons).forEach(([k, cnt]) => {
      const sp = AIRCRAFT_TYPES[k];
      if (cnt <= 0 || !sp || sp.category === 'fighter') return;
      for (let i = 0; i < cnt; i++) {
        if (Math.random() < (sp.antiShipHit / hitDivisor)) {
          totalHits++;
          const victim = weightedTargets[Math.floor(Math.random() * weightedTargets.length)];
          if (victim && !victim.sunk && shipApi?.applyHitToShip) shipApi.applyHitToShip(victim, { kind: sp.attackKind, penetration: sp.penetration, power: sp.bombPower }).forEach((m) => logs.push(m));
        }
      }
    });

    if (!totalHits) logs.push(`🌊 ${flight.name}の投弾・雷撃はすべて回避され有効弾なし。`);
    if (sumSquadrons(flight.squadrons) > 0) logs.push(`🧭 攻撃終了後、敵編隊の残存機は${bearing}方向へ退避しました。`);
    return logs;
  }

  function processAirFlightsTurn(airFlights, fleets, bases, phase = 'day', playerSide = 'JP') {
    const logistics = global.SolomonLogistics, logs = [], remaining = [];
    const findRescueBase = (fl, extraNm = 0) => (bases || [])
      .filter((b) => b.owner === fl.owner && (b.airbaseLv || 0) > 0 && ['airfield', 'seaplane', 'emergency'].includes(b.airType))
      .map((b) => ({ base: b, d: logistics.calcNauticalMiles(fl.lat, fl.lon, b.lat, b.lon) }))
      .filter((x) => x.d <= (logistics.getBaseAirSpec(x.base)?.rangeNm || 60) + extraNm)
      .sort((a, b) => a.d - b.d)[0]?.base;

    const tryStartShadowing = (fl, origin, radiusNm, msg) => {
      if (phase === 'night') return false;
      const target = (fleets || []).filter((f) => f.owner !== fl.owner && (f.ships || []).some((s) => !s.sunk))
        .map((f) => ({ f, d: logistics.calcNauticalMiles(fl.lat, fl.lon, f.lat, f.lon) })).filter((x) => x.d <= radiusNm).sort((a, b) => a.d - b.d)[0]?.f;
      const retDist = origin ? logistics.calcNauticalMiles(fl.lat, fl.lon, origin.lat, origin.lon) : 120;
      if (!target || fl.flownNm + retDist + fl.speedKt * 0.7 > (fl.maxRangeNm || 400) * 2.0) return false;
      fl.status = 'shadowing'; fl.targetFleetId = target.id; fl.lat = target.lat; fl.lon = target.lon;
      if (fl.owner === playerSide) logs.push(msg);
      return true;
    };

    (airFlights || []).forEach((fl) => {
      if (sumSquadrons(fl.squadrons) <= 0) { logs.push(`💀 ${fl.name}は全機未帰還となりました。`); return; }
      fl.prevLat = fl.lat; fl.prevLon = fl.lon;

      const isPlayer = fl.owner === playerSide;
      const origin = fl.originType === 'fleet'
        ? (fleets || []).find((f) => f.id === fl.originId && (f.ships || []).some((s) => !s.sunk))
        : (bases || []).find((b) => b.id === fl.originId && b.owner === fl.owner);

      if (fl.status === 'shadowing') {
        const target = (fleets || []).find((f) => f.id === fl.targetFleetId && (f.ships || []).some((s) => !s.sunk));
        fl.shadowTurns = (fl.shadowTurns || 0) + 1; fl.flownNm = (fl.flownNm || 0) + Math.round(fl.speedKt * 0.65);
        const fuelLow = fl.flownNm + (origin ? logistics.calcNauticalMiles(fl.lat, fl.lon, origin.lat, origin.lon) : 120) > (fl.maxRangeNm || 400) * 1.95;

        if (!target || phase === 'night' || fuelLow || fl.shadowTurns > 2) {
          fl.status = 'returning';
          if (isPlayer) logs.push(`📡 ${fl.name}は${fuelLow ? '燃料限界のため' : '日没/予定時間到達により'}触接を終了し帰投を開始。`);
        } else {
          fl.lat = target.lat; fl.lon = target.lon;
          const capReady = getReadyAirMap('fleet', target), airRadarNm = global.SolomonShips ? (global.SolomonShips.summarizeFleetShips(target).maxAirRadarNm || 0) : 0;
          const interceptProb = airRadarNm >= 50 ? 0.46 : airRadarNm > 0 ? 0.34 : 0.18;
          if (['zero_21', 'f4f_4'].some((k) => (capReady[k] || 0) > 0) && Math.random() < interceptProb) {
            const k0 = activeAirKeys(fl)[0];
            if (k0) fl.squadrons[k0] -= 1;
            if (sumSquadrons(fl.squadrons) <= 0) { if (isPlayer) logs.push(`💥 触接中の${fl.name}は敵直衛戦闘機に撃墜され消息を絶ちました！`); return; }
            fl.status = 'returning';
            if (isPlayer) logs.push(`⚔ ${fl.name}は敵直衛戦闘機の追撃を受け被弾、触接を打ち切り離脱！`);
          } else if (isPlayer) logs.push(`👁【触接継続】${fl.name}が敵艦隊の上空で追尾監視を継続中（位置・針路を打電中）。`);
          remaining.push(fl); return;
        }
      }

      let destLat = fl.targetLat, destLon = fl.targetLon, targetFleet = null;
      if (fl.status === 'outbound' && fl.targetFleetId) {
        const cand = (fleets || []).find((f) => f.id === fl.targetFleetId && (f.ships || []).some((s) => !s.sunk));
        if (cand && (cand.intel?.[fl.owner]?.visible || logistics.calcNauticalMiles(fl.lat, fl.lon, cand.lat, cand.lon) <= 35)) {
          targetFleet = cand; destLat = fl.targetLat = cand.lat; destLon = fl.targetLon = cand.lon;
        }
      } else if (fl.status === 'crossleg') { destLat = fl.crossLat; destLon = fl.crossLon; }
      else if (fl.status === 'returning' && origin) { destLat = origin.lat; destLon = origin.lon; }

      const dist = logistics.calcNauticalMiles(fl.lat, fl.lon, destLat, destLon), stepNm = fl.speedKt;
      fl.flownNm = (fl.flownNm || 0) + Math.min(dist, stepNm);

      if (fl.flownNm > (fl.maxRangeNm || 400) * 2.35) {
        const left = sumSquadrons(fl.squadrons), rb = findRescueBase(fl, 0);
        if (rb) {
          if (rb.airType !== 'emergency') returnAirToSource('base', rb, fl.squadrons);
          if (isPlayer) logs.push(`✚ ${fl.name}（${left}機）は燃料限界のため${rb.short}（${logistics.getBaseAirSpec(rb).label}）へ不時着回収されました。`);
        } else if (isPlayer) logs.push(`⛽ ${fl.name}（${left}機）は燃料切れにより海上不時着（全損）しました。`);
        return;
      }

      if (dist <= stepNm) {
        fl.lat = destLat; fl.lon = destLon;
        if (fl.status === 'outbound') {
          if (fl.mission === 'recon') {
            if (typeof fl.crossLat === 'number' && typeof fl.crossLon === 'number') fl.status = 'crossleg';
            else { if (isPlayer) logs.push(`👁 ${fl.name}が折り返し地点に到達し帰投を開始。`); fl.status = 'returning'; }
          } else {
            const strikeTarget = (targetFleet && logistics.calcNauticalMiles(fl.lat, fl.lon, targetFleet.lat, targetFleet.lon) <= 30) ? targetFleet
              : (fleets || []).filter((f) => f.owner !== fl.owner && (f.ships || []).some((s) => !s.sunk))
                .map((f) => ({ f, d: logistics.calcNauticalMiles(fl.lat, fl.lon, f.lat, f.lon) })).filter((x) => x.d <= 30).sort((a, b) => a.d - b.d)[0]?.f;
            if (strikeTarget) {
              const sLogs = resolveAirStrike(fl, strikeTarget, origin, phase);
              if (isPlayer || strikeTarget.owner === playerSide) sLogs.forEach((m) => logs.push(m));
            } else if (isPlayer) logs.push(`🔍 ${fl.name}が目標海域（${fl.lat.toFixed(2)}, ${fl.lon.toFixed(2)}）を捜索しましたが敵影なく帰投。`);
            fl.status = 'returning';
          }
          if (sumSquadrons(fl.squadrons) <= 0) { if (isPlayer) logs.push(`💀 ${fl.name}は攻撃隊全機喪失により帰還機なし。`); return; }
        } else if (fl.status === 'crossleg') {
          if (!tryStartShadowing(fl, origin, 28, `👁【触接開始】${fl.name}が敵艦隊に接近し、上空で触接（追尾監視）を開始！`)) fl.status = 'returning';
        } else {
          const left = sumSquadrons(fl.squadrons);
          if (origin && returnAirToSource(fl.originType, origin, fl.squadrons)) { if (isPlayer) logs.push(`🛬 ${fl.name}（残存${left}機）が${origin.short}へ無事帰還しました。`); return; }
          const rb = findRescueBase(fl, 60);
          if (rb) {
            if (rb.airType !== 'emergency') returnAirToSource('base', rb, fl.squadrons);
            if (isPlayer) logs.push(`✚ ${fl.name}（${left}機）は母艦着艦不能のため${rb.short}（${logistics.getBaseAirSpec(rb).label}）へ退避着陸しました。`);
          } else if (isPlayer) logs.push(`🌊 ${fl.name}（${left}機）は帰投先を失い海上不時着（喪失）しました。`);
          return;
        }
      } else {
        const r = stepNm / Math.max(1, dist);
        fl.lat += (destLat - fl.lat) * r; fl.lon += (destLon - fl.lon) * r;
      }

      if (fl.mission === 'recon' && (fl.status === 'outbound' || fl.status === 'crossleg')) {
        tryStartShadowing(fl, origin, 25, `👁【触接開始】${fl.name}が敵艦隊上空へ肉薄し、触接（追尾監視）を開始！`);
      }
      remaining.push(fl);
    });

    (logistics?.checkWatchtowerDetections?.(remaining, bases) || []).forEach((rep) => {
      if (rep.reporterOwner === playerSide) logs.push(`👁【監視哨通報】${rep.watchtowerName}が敵編隊「${rep.targetName}」の上空通過を探知（距離${rep.distanceNm}nm / ${rep.headingText}）！`);
    });
    return { flights: remaining, logs };
  }

  global.SolomonAircraft = {
    AIRCRAFT_TYPES, INITIAL_SHIP_AIR, INITIAL_BASE_AIR,
    initShipAirUnits, initBaseAirUnits, getReadyAirMap, getReconCapability,
    formatAirSummary, getFlightReconPower, getFlightReconWidthNm,
    computeReconSectorLines, launchReconSector, launchAirMission, processAirFlightsTurn
  };
})(window);