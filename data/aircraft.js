(function(global) {
  const AIRCRAFT_TYPES = {
    // === 日本軍（7機種） ===
    zero_21: {
      name: '零戦二一型', short: '零戦', owner: 'JP', category: 'fighter', isSeaplane: false, isLarge: false,
      speedKt: 180, rangeNm: 550, airCombat: 28, defense: 14, reconPower: 4,
      attackKind: 'bomb', bombPower: 14, penetration: 2, antiShipHit: 0.18
    },
    val_11: {
      name: '九九艦爆一一型', short: '九九艦爆', owner: 'JP', category: 'diveBomber', isSeaplane: false, isLarge: false,
      speedKt: 160, rangeNm: 420, airCombat: 8, defense: 12, reconPower: 5,
      attackKind: 'bomb', bombPower: 42, penetration: 9, antiShipHit: 0.44
    },
    kate_12: {
      name: '九七艦攻一二型', short: '九七艦攻', owner: 'JP', category: 'torpedoBomber', isSeaplane: false, isLarge: false,
      speedKt: 150, rangeNm: 480, airCombat: 5, defense: 11, reconPower: 5,
      attackKind: 'torpedo', bombPower: 54, penetration: 12, antiShipHit: 0.36
    },
    betty_11: {
      name: '一式陸攻一一型', short: '一式陸攻', owner: 'JP', category: 'levelBomber', isSeaplane: false, isLarge: true,
      speedKt: 170, rangeNm: 850, airCombat: 6, defense: 9, reconPower: 7,
      attackKind: 'torpedo', bombPower: 56, penetration: 12, antiShipHit: 0.30
    },
    rufe_2: {
      name: '二式水上戦闘機', short: '二式水戦', owner: 'JP', category: 'fighter', isSeaplane: true, isLarge: false,
      speedKt: 160, rangeNm: 380, airCombat: 22, defense: 13, reconPower: 5,
      attackKind: 'bomb', bombPower: 12, penetration: 2, antiShipHit: 0.15
    },
    jake_0: {
      name: '零式三座水偵', short: '零式水偵', owner: 'JP', category: 'recon', isSeaplane: true, isLarge: false,
      speedKt: 130, rangeNm: 520, airCombat: 3, defense: 10, reconPower: 16,
      attackKind: 'bomb', bombPower: 10, penetration: 1, antiShipHit: 0.12
    },
    mavis_97: {
      name: '九七式飛行艇', short: '九七大艇', owner: 'JP', category: 'recon', isSeaplane: true, isLarge: true,
      speedKt: 120, rangeNm: 1100, airCombat: 4, defense: 12, reconPower: 20,
      attackKind: 'bomb', bombPower: 24, penetration: 4, antiShipHit: 0.14
    },

    // === 米軍（6機種） ===
    f4f_4: {
      name: 'F4F-4 ワイルドキャット', short: 'F4F', owner: 'US', category: 'fighter', isSeaplane: false, isLarge: false,
      speedKt: 175, rangeNm: 420, airCombat: 27, defense: 18, reconPower: 4,
      attackKind: 'bomb', bombPower: 12, penetration: 2, antiShipHit: 0.16
    },
    sbd_3: {
      name: 'SBD-3 ドーントレス', short: 'SBD', owner: 'US', category: 'diveBomber', isSeaplane: false, isLarge: false,
      speedKt: 160, rangeNm: 480, airCombat: 10, defense: 16, reconPower: 7,
      attackKind: 'bomb', bombPower: 58, penetration: 14, antiShipHit: 0.46
    },
    tbf_1: {
      name: 'TBF-1 アベンジャー', short: 'TBF', owner: 'US', category: 'torpedoBomber', isSeaplane: false, isLarge: false,
      speedKt: 155, rangeNm: 520, airCombat: 7, defense: 16, reconPower: 6,
      attackKind: 'torpedo', bombPower: 48, penetration: 10, antiShipHit: 0.22
    },
    b17_e: {
      name: 'B-17E フライングフォートレス', short: 'B-17E', owner: 'US', category: 'levelBomber', isSeaplane: false, isLarge: true,
      speedKt: 185, rangeNm: 950, airCombat: 14, defense: 26, reconPower: 9,
      attackKind: 'bomb', bombPower: 46, penetration: 11, antiShipHit: 0.12
    },
    os2u_3: {
      name: 'OS2U キングフィッシャー', short: 'OS2U', owner: 'US', category: 'recon', isSeaplane: true, isLarge: false,
      speedKt: 115, rangeNm: 360, airCombat: 2, defense: 10, reconPower: 14,
      attackKind: 'bomb', bombPower: 8, penetration: 1, antiShipHit: 0.10
    },
    pby_5: {
      name: 'PBY-5 カタリナ', short: 'PBY', owner: 'US', category: 'recon', isSeaplane: true, isLarge: true,
      speedKt: 110, rangeNm: 1050, airCombat: 3, defense: 13, reconPower: 19,
      attackKind: 'bomb', bombPower: 22, penetration: 4, antiShipHit: 0.12
    }
  };

  const INITIAL_SHIP_AIR = {
    shokaku_cv:    { zero_21: 27, val_11: 27, kate_12: 18 },
    ryujo_cv:      { zero_21: 24, kate_12: 9 },
    kongo_bb:      { jake_0: 3 },
    nagato_bb:     { jake_0: 3 },
    takao_ca:      { jake_0: 3 },
    myoko_ca:      { jake_0: 3 },
    mogami_ca:     { jake_0: 3 },
    tone_ca:       { jake_0: 5 },
    chokai_ca:     { jake_0: 3 },
    aoba_ca:       { jake_0: 2 },
    furutaka_ca:   { jake_0: 2 },
    nagara_cl:     { jake_0: 1 },
    sendai_cl:     { jake_0: 1 },
    lexington_cv:  { f4f_4: 34, sbd_3: 36, tbf_1: 15 },
    yorktown_cv:   { f4f_4: 34, sbd_3: 36, tbf_1: 14 },
    wasp_cv:       { f4f_4: 29, sbd_3: 36, tbf_1: 12 },
    nc_bb:         { os2u_3: 3 },
    neworleans_ca: { os2u_3: 4 },
    portland_ca:   { os2u_3: 4 },
    pensacola_ca:  { os2u_3: 4 }
  };

  const INITIAL_BASE_AIR = {
    rabaul:         { zero_21: 36, betty_11: 48, mavis_97: 6 },
    buin_shortland: { rufe_2: 6, jake_0: 12 },
    santa_isabel:   { rufe_2: 6, jake_0: 4 },
    tulagi:         { pby_5: 8 },
    guadalcanal:    { f4f_4: 24, sbd_3: 12 },
    espiritu_santo: { b17_e: 18, pby_5: 12, f4f_4: 12 }
  };

  let flightSeq = 1;

  function initShipAirUnits(ship) {
    if (!ship) return;
    if (!ship.airUnits) {
      const tpl = INITIAL_SHIP_AIR[ship.classKey] || {};
      ship.airUnits = {};
      Object.entries(tpl).forEach(([k, cnt]) => { if (cnt > 0) ship.airUnits[k] = cnt; });
    }
  }

  function initBaseAirUnits(base) {
    if (!base) return;
    if (!base.airUnits) {
      const tpl = INITIAL_BASE_AIR[base.id] || {};
      base.airUnits = {};
      Object.entries(tpl).forEach(([k, cnt]) => { if (cnt > 0) base.airUnits[k] = cnt; });
    }
  }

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
      const canOp = shipApi ? shipApi.getShipEffectiveStats(sh).canOperateAircraft : true;
      if (!canOp) return;
      Object.entries(sh.airUnits || {}).forEach(([k, v]) => {
        if (v > 0) out[k] = (out[k] || 0) + v;
      });
    });
    return out;
  }

  function formatAirSummary(airMap) {
    const entries = Object.entries(airMap || {}).filter(([, c]) => c > 0);
    if (!entries.length) return '稼働機なし';
    return entries.map(([k, c]) => `${AIRCRAFT_TYPES[k]?.short || k}${c}`).join('・');
  }

  function getFlightReconPower(flight) {
    const entries = Object.entries(flight?.squadrons || {}).filter(([, c]) => c > 0);
    if (!entries.length) return 4;
    return Math.max(...entries.map(([k]) => AIRCRAFT_TYPES[k]?.reconPower || 4));
  }

  function consumeAirFromSource(sourceType, unit, reqMap) {
    if (sourceType === 'base') {
      initBaseAirUnits(unit);
      Object.entries(reqMap).forEach(([k, need]) => {
        const take = Math.min(unit.airUnits[k] || 0, need);
        unit.airUnits[k] = Math.max(0, (unit.airUnits[k] || 0) - take);
      });
      return;
    }
    const shipApi = global.SolomonShips;
    Object.entries(reqMap).forEach(([k, need]) => {
      let rem = need;
      (unit.ships || []).forEach((sh) => {
        if (rem <= 0 || sh.sunk) return;
        initShipAirUnits(sh);
        if (shipApi && !shipApi.getShipEffectiveStats(sh).canOperateAircraft) return;
        const have = sh.airUnits[k] || 0;
        if (have > 0) {
          const take = Math.min(have, rem);
          sh.airUnits[k] = have - take;
          rem -= take;
        }
      });
    });
  }

  function returnAirToSource(sourceType, unit, squadrons) {
    if (!unit) return false;
    if (sourceType === 'base') {
      if ((unit.airbaseLv || 0) <= 0) return false;
      initBaseAirUnits(unit);
      Object.entries(squadrons || {}).forEach(([k, cnt]) => {
        if (cnt > 0) {
          unit.airUnits[k] = (unit.airUnits[k] || 0) + cnt;
          squadrons[k] = 0;
        }
      });
      return true;
    }
    const shipApi = global.SolomonShips;
    const activeShips = (unit.ships || []).filter((sh) => !sh.sunk && (!shipApi || shipApi.getShipEffectiveStats(sh).canOperateAircraft));
    if (!activeShips.length) return false;

    const cvList = activeShips.filter((sh) => shipApi?.SHIP_CLASSES[sh.classKey]?.role === 'CV');
    const seaplaneList = activeShips.filter((sh) => ['BB', 'CA', 'CL'].includes(shipApi?.SHIP_CLASSES[sh.classKey]?.role));

    let allLanded = true;
    Object.entries(squadrons || {}).forEach(([k, cnt]) => {
      if (cnt <= 0) return;
      const spec = AIRCRAFT_TYPES[k];
      const destList = spec?.isSeaplane ? seaplaneList : cvList;
      if (!destList.length) {
        allLanded = false;
        return;
      }
      let rem = cnt;
      destList.forEach((sh, idx) => {
        initShipAirUnits(sh);
        const share = idx === destList.length - 1 ? rem : Math.ceil(rem / (destList.length - idx));
        sh.airUnits[k] = (sh.airUnits[k] || 0) + share;
        rem -= share;
      });
      squadrons[k] = 0;
    });
    return allLanded;
  }

  // 偵察隊または攻撃隊の編成・発進
  function launchAirMission(sourceType, sourceUnit, mission, targetLat, targetLon, targetFleetId = null, phase = 'day') {
    if (!sourceUnit) return { ok: false, reason: '発進元ユニットが見つかりません。' };
    if (phase === 'night') return { ok: false, reason: '夜間のため航空機を発進できません。' };

    if (sourceType === 'fleet' && sourceUnit.radioSilence !== false) {
      return { ok: false, reason: `${sourceUnit.short}は「無線封止中」のため航空機を発進できません（先に無線封止を解除してください）。` };
    }

    if (sourceType === 'base') {
      const airSpec = global.SolomonLogistics?.getBaseAirSpec(sourceUnit);
      if (!airSpec || !airSpec.canLaunch || (sourceUnit.airbaseLv || 0) <= 0) {
        return { ok: false, reason: `${sourceUnit.short}からは航空機を発進できません。` };
      }
    }

    const ready = getReadyAirMap(sourceType, sourceUnit);
    const sq = {};
    if (mission === 'recon') {
      const reconOrder = ['jake_0', 'mavis_97', 'os2u_3', 'pby_5', 'sbd_3', 'kate_12', 'tbf_1', 'zero_21', 'f4f_4'];
      const picked = reconOrder.find((k) => (ready[k] || 0) > 0);
      if (!picked) return { ok: false, reason: '発進可能な偵察機・索敵機がありません。' };
      sq[picked] = Math.min(ready[picked], picked === 'mavis_97' || picked === 'pby_5' ? 1 : 2);
    } else {
      const strikeOrder = ['val_11', 'kate_12', 'betty_11', 'sbd_3', 'tbf_1', 'b17_e'];
      const fighterOrder = ['zero_21', 'f4f_4', 'rufe_2'];
      let strikeCount = 0;
      strikeOrder.forEach((k) => {
        if (strikeCount >= 24) return;
        const avail = ready[k] || 0;
        if (avail > 0) {
          const take = Math.min(avail, 24 - strikeCount);
          sq[k] = take;
          strikeCount += take;
        }
      });
      if (strikeCount === 0) return { ok: false, reason: '発進可能な攻撃機（艦爆・艦攻・陸攻・重爆）がありません。' };

      let fCount = 0;
      fighterOrder.forEach((k) => {
        if (fCount >= 12) return;
        const avail = ready[k] || 0;
        if (avail > 0) {
          const take = Math.min(avail, Math.min(12 - fCount, Math.max(4, Math.floor(avail * 0.45))));
          sq[k] = (sq[k] || 0) + take;
          fCount += take;
        }
      });
    }

    const keys = Object.keys(sq);
    const minSpeed = Math.min(...keys.map((k) => AIRCRAFT_TYPES[k]?.speedKt || 140));
    const minRange = Math.min(...keys.map((k) => AIRCRAFT_TYPES[k]?.rangeNm || 380));
    const dist = global.SolomonLogistics?.calcNauticalMiles(sourceUnit.lat, sourceUnit.lon, targetLat, targetLon) || 0;
    if (dist > minRange) {
      return { ok: false, reason: `目標まで${Math.round(dist)}nmあり、行動半径(${minRange}nm)を超えています。` };
    }

    consumeAirFromSource(sourceType, sourceUnit, sq);
    const totalPlanes = Object.values(sq).reduce((a, b) => a + b, 0);
    const labelHead = mission === 'recon' ? '索敵機' : '攻撃隊';
    const flight = {
      id: `air_${flightSeq++}`,
      name: `${sourceUnit.short}${labelHead}`,
      owner: sourceUnit.owner,
      mission,
      status: 'outbound', // outbound | shadowing | returning
      shadowTurns: 0,
      originType: sourceType,
      originId: sourceUnit.id,
      lat: sourceUnit.lat,
      lon: sourceUnit.lon,
      targetLat,
      targetLon,
      targetFleetId,
      speedKt: minSpeed,
      maxRangeNm: minRange,
      flownNm: 0,
      squadrons: sq,
      knownBy: { JP: sourceUnit.owner === 'JP', US: sourceUnit.owner === 'US' }
    };

    return { ok: true, flight, totalPlanes, summary: formatAirSummary(sq) };
  }

  // 空襲戦闘解決（来襲・退避方位ログ付き）
  function resolveAirStrike(flight, targetFleet, originUnit, phase = 'day') {
    const logs = [];
    const shipApi = global.SolomonShips;
    const logistics = global.SolomonLogistics;
    const targetShips = (targetFleet?.ships || []).filter((sh) => !sh.sunk);
    if (!targetShips.length) {
      logs.push(`${flight.name}が目標海域に到達しましたが、敵艦隊はすでに存在しません。`);
      return logs;
    }

    const originLat = originUnit ? originUnit.lat : flight.lat;
    const originLon = originUnit ? originUnit.lon : flight.lon;
    const bearingFromTarget = logistics?.bearingToCompass
      ? logistics.bearingToCompass(logistics.calcBearingDeg(targetFleet.lat, targetFleet.lon, originLat, originLon))
      : '不明';

    logs.push(`✈【空襲発生】${bearingFromTarget}方向より${flight.name}（${formatAirSummary(flight.squadrons)}）が${targetFleet.name}へ突入！`);

    // 1. 目標艦隊の直衛戦闘機（CAP）による迎撃
    const capReady = getReadyAirMap('fleet', targetFleet);
    const capFighters = ['zero_21', 'f4f_4'].filter((k) => (capReady[k] || 0) > 0);
    let capCount = capFighters.reduce((a, k) => a + Math.min(capReady[k], 12), 0);
    if (capCount > 0 && phase !== 'night') {
      let escortPower = 0;
      Object.entries(flight.squadrons).forEach(([k, cnt]) => {
        const sp = AIRCRAFT_TYPES[k];
        if (sp?.category === 'fighter') escortPower += cnt * sp.airCombat;
      });
      const capPower = capCount * 26;
      const attackerLossRate = Math.min(0.45, (capPower / Math.max(80, capPower + escortPower)) * 0.42);
      const capLoss = Math.min(capCount, Math.floor((escortPower / Math.max(100, capPower + escortPower)) * capCount * 0.45));

      let lostTotal = 0;
      Object.keys(flight.squadrons).forEach((k) => {
        const cur = flight.squadrons[k] || 0;
        const loss = Math.min(cur, Math.round(cur * attackerLossRate * (0.7 + Math.random() * 0.6)));
        flight.squadrons[k] = cur - loss;
        lostTotal += loss;
      });
      if (capLoss > 0 && capFighters[0]) {
        consumeAirFromSource('fleet', targetFleet, { [capFighters[0]]: capLoss });
      }
      logs.push(`⚔ 直衛戦闘機（${capCount}機）が迎撃！攻撃隊${lostTotal}機撃墜・直衛機${capLoss}機喪失。`);
    }

    // 2. 艦隊対空砲火による損害
    const fleetSum = shipApi ? shipApi.summarizeFleetShips(targetFleet) : { totalAa: 40 };
    const totalAa = fleetSum.totalAa || 30;
    let aaShotDown = 0;
    Object.keys(flight.squadrons).forEach((k) => {
      const cur = flight.squadrons[k] || 0;
      if (cur <= 0) return;
      const sp = AIRCRAFT_TYPES[k];
      if (sp?.category === 'fighter') return;
      const defFactor = Math.max(0.5, 16 / Math.max(8, sp?.defense || 12));
      const aaRate = Math.min(0.40, (totalAa / 380) * defFactor);
      const loss = Math.min(cur, Math.round(cur * aaRate * (0.6 + Math.random() * 0.8)));
      flight.squadrons[k] = cur - loss;
      aaShotDown += loss;
    });
    if (aaShotDown > 0) logs.push(`💥 ${targetFleet.short}の対空砲火により攻撃機${aaShotDown}機を撃墜！`);

    // 3. 残存攻撃機による爆撃・雷撃
    const weightedTargets = [];
    targetShips.forEach((sh) => {
      const role = shipApi?.SHIP_CLASSES[sh.classKey]?.role || 'DD';
      const w = role === 'CV' ? 6 : role === 'BB' ? 4 : role === 'CA' ? 3 : role === 'TP' ? 3 : 1;
      for (let i = 0; i < w; i++) weightedTargets.push(sh);
    });

    let totalHits = 0;
    Object.entries(flight.squadrons).forEach(([k, cnt]) => {
      if (cnt <= 0) return;
      const sp = AIRCRAFT_TYPES[k];
      if (!sp || sp.category === 'fighter') return;
      for (let i = 0; i < cnt; i++) {
        if (Math.random() < sp.antiShipHit) {
          totalHits += 1;
          const victim = weightedTargets[Math.floor(Math.random() * weightedTargets.length)];
          if (victim && !victim.sunk && shipApi?.applyHitToShip) {
            const hitLogs = shipApi.applyHitToShip(victim, {
              kind: sp.attackKind,
              penetration: sp.penetration,
              power: sp.bombPower
            });
            hitLogs.forEach((m) => logs.push(m));
          }
        }
      }
    });

    if (totalHits === 0) logs.push(`🌊 ${flight.name}の投弾・雷撃はすべて回避され有効弾なし。`);
    const survivors = Object.values(flight.squadrons).reduce((a, b) => a + b, 0);
    if (survivors > 0) {
      logs.push(`🧭 攻撃終了後、敵編隊の残存機は${bearingFromTarget}方向へ退避しました。`);
    }
    return logs;
  }

  // 毎ターンの全飛行隊移動・触接継続・空襲・帰還・燃料切れ不時着回収処理
  function processAirFlightsTurn(airFlights, fleets, bases, phase = 'day', playerSide = 'JP', turn = 1) {
    const logistics = global.SolomonLogistics;
    const logs = [];
    const remainingFlights = [];

    (airFlights || []).forEach((fl) => {
      const totalPlanes = Object.values(fl.squadrons || {}).reduce((a, b) => a + b, 0);
      if (totalPlanes <= 0) {
        logs.push(`💀 ${fl.name}は全機未帰還となりました。`);
        return;
      }

      const origin = fl.originType === 'fleet'
        ? (fleets || []).find((f) => f.id === fl.originId && (f.ships || []).some((s) => !s.sunk))
        : (bases || []).find((b) => b.id === fl.originId && b.owner === fl.owner);

      // === 触接（シャドウイング）継続中の偵察機 ===
      if (fl.status === 'shadowing') {
        const shadowTarget = (fleets || []).find((f) => f.id === fl.targetFleetId && (f.ships || []).some((s) => !s.sunk));
        fl.shadowTurns = (fl.shadowTurns || 0) + 1;
        fl.flownNm = (fl.flownNm || 0) + Math.round(fl.speedKt * 0.65);

        const returnDist = origin ? logistics.calcNauticalMiles(fl.lat, fl.lon, origin.lat, origin.lon) : 120;
        const fuelLow = fl.flownNm + returnDist > (fl.maxRangeNm || 400) * 1.95;

        if (!shadowTarget || phase === 'night' || fuelLow || fl.shadowTurns > 2) {
          fl.status = 'returning';
          if (fl.owner === playerSide) {
            logs.push(`📡 ${fl.name}は${fuelLow ? '燃料限界のため' : '日没/予定時間到達により'}触接を終了し帰投を開始。`);
          }
        } else {
          fl.lat = shadowTarget.lat;
          fl.lon = shadowTarget.lon;
          // 敵直衛戦闘機（CAP）による触接機妨害判定
          const capReady = getReadyAirMap('fleet', shadowTarget);
          const hasCap = ['zero_21', 'f4f_4'].some((k) => (capReady[k] || 0) > 0);
          if (hasCap && Math.random() < 0.28) {
            const firstKey = Object.keys(fl.squadrons).find((k) => fl.squadrons[k] > 0);
            if (firstKey) fl.squadrons[firstKey] -= 1;
            const left = Object.values(fl.squadrons).reduce((a, b) => a + b, 0);
            if (left <= 0) {
              if (fl.owner === playerSide) logs.push(`💥 触接中の${fl.name}は敵直衛戦闘機に撃墜され消息を絶ちました！`);
              return;
            }
            fl.status = 'returning';
            if (fl.owner === playerSide) logs.push(`⚔ ${fl.name}は敵直衛戦闘機の追撃を受け被弾、触接を打ち切り離脱！`);
          } else if (fl.owner === playerSide) {
            logs.push(`👁【触接継続】${fl.name}が敵艦隊の上空で追尾監視を継続中（位置・針路を打電中）。`);
          }
          remainingFlights.push(fl);
          return;
        }
      }

      let destLat = fl.targetLat, destLon = fl.targetLon;
      let targetFleet = null;
      if (fl.status === 'outbound' && fl.targetFleetId) {
        const cand = (fleets || []).find((f) => f.id === fl.targetFleetId && (f.ships || []).some((s) => !s.sunk));
        if (cand && (cand.intel?.[fl.owner]?.visible || logistics.calcNauticalMiles(fl.lat, fl.lon, cand.lat, cand.lon) <= 35)) {
          targetFleet = cand;
          destLat = targetFleet.lat;
          destLon = targetFleet.lon;
          fl.targetLat = destLat;
          fl.targetLon = destLon;
        }
      } else if (fl.status === 'returning' && origin) {
        destLat = origin.lat;
        destLon = origin.lon;
      }

      const dist = logistics.calcNauticalMiles(fl.lat, fl.lon, destLat, destLon);
      const stepNm = fl.speedKt;
      fl.flownNm = (fl.flownNm || 0) + Math.min(dist, stepNm);

      // 航続距離（往復限界）超過チェック
      if (fl.flownNm > (fl.maxRangeNm || 400) * 2.35) {
        const planesLeft = Object.values(fl.squadrons || {}).reduce((a, b) => a + b, 0);
        const rescueBase = (bases || [])
          .filter((b) => b.owner === fl.owner && (b.airbaseLv || 0) > 0 && ['airfield', 'seaplane', 'emergency'].includes(b.airType))
          .map((b) => ({ base: b, d: logistics.calcNauticalMiles(fl.lat, fl.lon, b.lat, b.lon) }))
          .filter((x) => x.d <= (logistics.getBaseAirSpec(x.base)?.rangeNm || 60))
          .sort((a, b) => a.d - b.d)[0]?.base;
        if (rescueBase) {
          if (rescueBase.airType !== 'emergency') returnAirToSource('base', rescueBase, fl.squadrons);
          if (fl.owner === playerSide) {
            logs.push(`✚ ${fl.name}（${planesLeft}機）は燃料限界のため${rescueBase.short}（${logistics.getBaseAirSpec(rescueBase).label}）へ不時着回収されました。`);
          }
        } else if (fl.owner === playerSide) {
          logs.push(`⛽ ${fl.name}（${planesLeft}機）は燃料切れにより海上不時着（全損）しました。`);
        }
        return;
      }

      if (dist <= stepNm) {
        fl.lat = destLat;
        fl.lon = destLon;
        if (fl.status === 'outbound') {
          if (fl.mission === 'recon') {
            const nearEnemy = (fleets || [])
              .filter((f) => f.owner !== fl.owner && (f.ships || []).some((s) => !s.sunk))
              .map((f) => ({ f, d: logistics.calcNauticalMiles(fl.lat, fl.lon, f.lat, f.lon) }))
              .filter((x) => x.d <= 55)
              .sort((a, b) => a.d - b.d)[0]?.f;

            const returnDist = origin ? logistics.calcNauticalMiles(fl.lat, fl.lon, origin.lat, origin.lon) : 120;
            const canShadow = nearEnemy && phase !== 'night' && (fl.flownNm + returnDist + fl.speedKt * 0.7 <= (fl.maxRangeNm || 400) * 2.0);

            if (canShadow) {
              fl.status = 'shadowing';
              fl.targetFleetId = nearEnemy.id;
              fl.lat = nearEnemy.lat;
              fl.lon = nearEnemy.lon;
              if (fl.owner === playerSide) {
                logs.push(`👁【触接開始】${fl.name}が目標海域で敵艦隊を捕捉し、上空で触接（追尾監視）を開始！`);
              }
              remainingFlights.push(fl);
              return;
            } else {
              if (fl.owner === playerSide) {
                logs.push(`👁 ${fl.name}が目標海域（${fl.lat.toFixed(2)}, ${fl.lon.toFixed(2)}）の偵察を完了し帰投を開始。`);
              }
              fl.status = 'returning';
            }
          } else {
            const strikeTarget = (targetFleet && logistics.calcNauticalMiles(fl.lat, fl.lon, targetFleet.lat, targetFleet.lon) <= 30)
              ? targetFleet
              : (fleets || [])
                  .filter((f) => f.owner !== fl.owner && (f.ships || []).some((s) => !s.sunk))
                  .map((f) => ({ f, d: logistics.calcNauticalMiles(fl.lat, fl.lon, f.lat, f.lon) }))
                  .filter((x) => x.d <= 30)
                  .sort((a, b) => a.d - b.d)[0]?.f;

            if (strikeTarget) {
              const strikeLogs = resolveAirStrike(fl, strikeTarget, origin, phase);
              if (fl.owner === playerSide || strikeTarget.owner === playerSide) {
                strikeLogs.forEach((m) => logs.push(m));
              }
            } else if (fl.owner === playerSide) {
              logs.push(`🔍 ${fl.name}が目標海域（${fl.lat.toFixed(2)}, ${fl.lon.toFixed(2)}）を捜索しましたが敵影なく帰投。`);
            }
            fl.status = 'returning';
          }

          const planesLeft = Object.values(fl.squadrons || {}).reduce((a, b) => a + b, 0);
          if (planesLeft <= 0) {
            if (fl.owner === playerSide) logs.push(`💀 ${fl.name}は攻撃隊全機喪失により帰還機なし。`);
            return;
          }
        } else {
          const planesLeft = Object.values(fl.squadrons || {}).reduce((a, b) => a + b, 0);
          if (origin && returnAirToSource(fl.originType, origin, fl.squadrons)) {
            if (fl.owner === playerSide) logs.push(`🛬 ${fl.name}（残存${planesLeft}機）が${origin.short}へ無事帰還しました。`);
            return;
          }
          const remPlanes = Object.values(fl.squadrons || {}).reduce((a, b) => a + b, 0);
          const rescueBase = (bases || [])
            .filter((b) => b.owner === fl.owner && (b.airbaseLv || 0) > 0 && ['airfield', 'seaplane', 'emergency'].includes(b.airType))
            .map((b) => ({ base: b, d: logistics.calcNauticalMiles(fl.lat, fl.lon, b.lat, b.lon) }))
            .filter((x) => x.d <= (logistics.getBaseAirSpec(x.base)?.rangeNm || 80) + 60)
            .sort((a, b) => a.d - b.d)[0]?.base;

          if (rescueBase) {
            if (rescueBase.airType !== 'emergency') returnAirToSource('base', rescueBase, fl.squadrons);
            if (fl.owner === playerSide) {
              logs.push(`✚ ${fl.name}（${remPlanes}機）は母艦着艦不能のため${rescueBase.short}（${logistics.getBaseAirSpec(rescueBase).label}）へ退避着陸しました。`);
            }
          } else if (fl.owner === playerSide) {
            logs.push(`🌊 ${fl.name}（${remPlanes}機）は帰投先を失い海上不時着（喪失）しました。`);
          }
          return;
        }
      } else {
        const r = stepNm / Math.max(1, dist);
        fl.lat += (destLat - fl.lat) * r;
        fl.lon += (destLon - fl.lon) * r;
      }

      remainingFlights.push(fl);
    });

    // 監視哨による敵飛行隊の早期警戒探知（方位情報付き）
    if (logistics?.checkWatchtowerDetections) {
      const wtReports = logistics.checkWatchtowerDetections(remainingFlights, bases);
      wtReports.forEach((rep) => {
        if (rep.reporterOwner === playerSide) {
          logs.push(`👁【監視哨通報】${rep.watchtowerName}が敵編隊「${rep.targetName}」の上空通過を探知（距離${rep.distanceNm}nm / ${rep.headingText}）！`);
        }
      });
    }

    return { flights: remainingFlights, logs };
  }

  global.SolomonAircraft = {
    AIRCRAFT_TYPES,
    INITIAL_SHIP_AIR,
    INITIAL_BASE_AIR,
    initShipAirUnits,
    initBaseAirUnits,
    getReadyAirMap,
    formatAirSummary,
    getFlightReconPower,
    launchAirMission,
    processAirFlightsTurn
  };
})(window);