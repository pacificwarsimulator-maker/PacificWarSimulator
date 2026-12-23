(function(global) {
  const rngRandom = global.SolomonRng.randomOrFallback;
  const getLogi = () => global.SolomonLogistics || {};

  function evaluateHiddenBaseDiscovery(fleets, airFlights, baseList = null, playerSide = 'JP', phase = 'day') {
    const logi = getLogi();
    const list = baseList || logi.bases || [];
    const logs = [];
    const hiddenBases = list.filter((b) => logi.isEnemyFaction?.(b.owner, playerSide) && !logi.isBaseKnownTo?.(b, playerSide));
    if (!hiddenBases.length) return logs;

    const fFleets = (fleets || []).filter((f) => (f.owner === playerSide || logi.isAlliedFaction?.(f.owner, playerSide)) && (f.ships || []).some((s) => !s.sunk));
    const fFlights = (airFlights || []).filter((fl) => (fl.delayTurns || 0) <= 0 && (fl.owner === playerSide || logi.isAlliedFaction?.(fl.owner, playerSide))); // 発進待ち（二段索敵第二波）はセンサーにしない
    const sigintBases = list.filter((b) => (b.owner === playerSide || logi.isAlliedFaction?.(b.owner, playerSide)) && ((b.airbaseLv || 0) >= 2 || (b.facilities?.radar?.lv || 0) >= 1));
    const pScale = phase === 'night' ? 0.35 : phase === 'twilight' ? 0.70 : 1.0;

    hiddenBases.forEach((hb) => {
      const nearFlight = phase === 'day' ? fFlights.find((fl) => logi.calcPointToSegmentNm(hb.lat, hb.lon, fl.prevLat, fl.prevLon, fl.lat, fl.lon) <= 8) : null;
      if (nearFlight) {
        hb.knownBy = { ...(hb.knownBy || {}), [playerSide]: true };
        logs.push(`【秘密監視哨発見】${nearFlight.shortName || nearFlight.name}が${hb.short}上空で偽装された敵沿岸監視哨のアンテナ・幕舎を視認しました！`);
        return;
      }
      const watchRange = logi.getBaseAutoGuardRange?.(hb, phase) || 20;
      const airWatchRange = Math.round((logi.getBaseAirSpec?.(hb)?.rangeNm || 18) * pScale);
      const observedUnit = fFleets.find((f) => !(f.type === 'SS' && f.subDepth !== 'surface') && logi.calcNauticalMiles(f.lat, f.lon, hb.lat, hb.lon) <= watchRange)
        || fFlights.find((fl) => logi.calcPointToSegmentNm(hb.lat, hb.lon, fl.prevLat, fl.prevLon, fl.lat, fl.lon) <= airWatchRange);

      if (observedUnit && sigintBases.length) {
        const dfHits = sigintBases.filter((sb) => logi.calcNauticalMiles(sb.lat, sb.lon, hb.lat, hb.lon) <= 320 && rngRandom() < 0.30);
        if (dfHits.length >= 2) {
          hb.knownBy = { ...(hb.knownBy || {}), [playerSide]: true };
          logs.push(`【無線逆探知】${dfHits.map((b) => b.short).join('・')}の交差方位測定により、${hb.short}から発せられた敵沿岸監視員の秘密無線発信源を特定しました！`);
        } else if (dfHits.length === 1 && rngRandom() < 0.45) {
          logs.push(`【怪電波傍受】${dfHits[0].short}が${logi.bearingToCompass(logi.calcBearingDeg(dfHits[0].lat, dfHits[0].lon, hb.lat, hb.lon))}方位の島嶼部から発せられる正体不明の短波無線を傍受（発信源未特定）。`);
        }
      }
    });
    return logs;
  }

  function checkWatchtowerDetections(airFlights, baseList = null, phase = 'day') {
    const logi = getLogi();
    const list = baseList || logi.bases || [];
    const reports = [];
    const watchtowers = list.filter((b) => b.airType === 'watchtower' && b.airbaseLv > 0 && logi.isPlayableFaction?.(b.owner));
    const mul = phase === 'night' ? 0.35 : phase === 'twilight' ? 0.70 : 1.0;

    (airFlights || []).filter((fl) => (fl.delayTurns || 0) <= 0).forEach((fl) => watchtowers.forEach((wt) => {
      if (!logi.isEnemyFaction?.(wt.owner, fl.owner)) return;
      const dist = logi.calcPointToSegmentNm(wt.lat, wt.lon, fl.prevLat, fl.prevLon, fl.lat, fl.lon);
      if (dist <= Math.round((logi.getBaseAirSpec?.(wt)?.rangeNm || 18) * mul)) {
        reports.push({
          watchtowerId: wt.id,
          watchtowerName: wt.name,
          reporterOwner: wt.owner,
          targetName: fl.name || '敵編隊',
          distanceNm: Math.round(dist),
          headingText: `${logi.bearingToCompass(logi.calcBearingDeg(wt.lat, wt.lon, fl.targetLat, fl.targetLon))}進中`
        });
      }
    }));
    return reports;
  }

  function calcDetectionChance(distNm, maxRangeNm, srcType, phase, reconPower = 12, isRadar = false) {
    if (isRadar) return 0.98;
    const ratio = distNm / Math.max(1, maxRangeNm);
    if (ratio <= 0.45) return 0.96;
    let p = Math.max(0.32, 1.0 - ratio * 0.62) * (srcType === 'flight' ? Math.max(0.68, Math.min(1.25, 0.74 + reconPower / 32)) : srcType === 'base' ? 0.90 : 1.0);
    if (phase !== 'day') p *= phase === 'night' ? 0.82 : 0.90;
    return Math.max(0.25, Math.min(0.98, p));
  }

  function computeDetailLevel(distNm, maxRangeNm, sourceType, phase, isRadarOnly = false) {
    if (isRadarOnly) return 1;
    if (phase === 'night') return distNm <= 10 ? 2 : 1;
    const r = distNm / Math.max(1, maxRangeNm);
    const [t3, t2] = sourceType === 'flight' ? [0.48, 0.82] : [0.45, 0.80];
    return r <= t3 ? 3 : r <= t2 ? 2 : 1;
  }

  const getDetailLevelLabel = (lv) => lv >= 3
    ? '精密識別（全艦名・損傷判別）'
    : lv === 2
      ? '艦種・規模概算（誤認の可能性あり）'
      : '艦影/電探/聴音反応（艦種・規模不明）';

  function generateEstimatedReport(targetFleet, detailLevel) {
    const sum = global.SolomonShips?.summarizeFleetShips(targetFleet);
    const roleDefs = global.SolomonShips?.SHIP_ROLE_DEFS || {};
    if (!sum) return { count: 0, roles: '不明', note: '' };
    if (detailLevel >= 3) return { count: sum.count, roles: sum.roleSummary, note: '' };
    if (detailLevel <= 1) {
      const rough = sum.count <= 2 ? '少数' : sum.count <= 6 ? '数隻' : sum.count <= 15 ? '十数隻' : '大部隊';
      return { count: Math.max(1, Math.round(sum.count / 3) * 3), roles: `艦影のみ（艦種不明・${rough}）`, note: '遠距離の艦影／電探反応のため艦種・隻数は不明' };
    }

    const est = { ...(sum.roleCounts || {}) };
    let note = '遠距離視認のため隻数・艦種に誤差を含む可能性あり';
    if (targetFleet.type === 'SS') {
      note = '水中聴音・潜望鏡視認による推定（隻数・艦型に誤差あり）';
    } else if (rngRandom() < 0.45) {
      if ((est.CA || 0) >= 2 && !est.CV && rngRandom() < 0.5) { est.CA--; est.CV = 1; note = '大型巡洋艦の艦影を空母と誤認している可能性あり'; }
      else if ((est.TP || 0) >= 2 && !est.CV && rngRandom() < 0.4) { est.TP--; est.CV = 1; note = '大型輸送船を空母と誤認している可能性あり'; }
      else if ((est.DD || 0) >= 2) est.DD = Math.max(1, est.DD + (rngRandom() < 0.6 ? 1 : -1));
    }
    return {
      count: Object.values(est).reduce((a, b) => a + b, 0),
      roles: Object.entries(est).filter(([, c]) => c > 0).map(([r, c]) => `${roleDefs[r]?.short || r}${c}`).join('・'),
      note
    };
  }

  function registerFleetSighting(observer, targetFleet, spotterName, distNm, maxRangeNm, sourceType, turn, phase, isRadarOnly = false, isSilent = false, isShadowing = false, intelCatalog = null, lvOverride = null) {
    const logi = getLogi();
    logi.ensureFleetIntel?.(targetFleet);
    const intel = targetFleet.intel[observer], wasVis = intel.visible, prevLv = intel.detailLevel;
    let headingDeg = intel.headingDeg;
    if (targetFleet.waypoints?.length) {
      headingDeg = logi.calcBearingDeg(targetFleet.lat, targetFleet.lon, targetFleet.waypoints[0][0], targetFleet.waypoints[0][1]);
    } else if (intel.everSpotted && typeof intel.lastLat === 'number' && logi.calcNauticalMiles(intel.lastLat, intel.lastLon, targetFleet.lat, targetFleet.lon) > 1.5) {
      headingDeg = logi.calcBearingDeg(intel.lastLat, intel.lastLon, targetFleet.lat, targetFleet.lon);
    }

    let newLv = isShadowing ? 3 : (Number.isFinite(lvOverride) ? lvOverride : computeDetailLevel(distNm, maxRangeNm, sourceType, phase, isRadarOnly));
    if (isRadarOnly) newLv = Math.min(newLv, 1);
    if (isSilent && newLv > 2) newLv = 2;
    const finalLv = Math.max(1, Math.min(3, newLv));

    if (!wasVis || finalLv !== prevLv || intel.estimatedCount === 0) {
      const est = generateEstimatedReport(targetFleet, finalLv);
      intel.estimatedCount = est.count;
      intel.estimatedRoles = est.roles;
      intel.misidentifiedNote = est.note;
    }
    const sightData = {
      visible: true, everSpotted: true,
      lastLat: targetFleet.lat, lastLon: targetFleet.lon,
      lastTurn: turn, lastDateText: turn <= 72 ? (logi.getTurnInfo?.(turn)?.dateText || '') : '',
      headingDeg, headingText: typeof headingDeg === 'number' ? `${logi.bearingToCompass(headingDeg)}進` : '停泊/針路不明',
      estSpeedKt: logi.getFleetMovementSpec?.(targetFleet)?.speedKt || 18,
      detailLevel: finalLv, spotterName
    };
    Object.assign(intel, sightData);
    targetFleet.knownBy[observer] = true;
    (logi.getAlliedOwners?.(observer) || []).forEach((ally) => {
      if (targetFleet.intel[ally]) Object.assign(targetFleet.intel[ally], sightData, { estimatedCount: intel.estimatedCount, estimatedRoles: intel.estimatedRoles, misidentifiedNote: intel.misidentifiedNote });
      targetFleet.knownBy[ally] = true;
    });
    if (intelCatalog && !isRadarOnly && finalLv >= 2) {
      (targetFleet.ships || []).filter((sh) => !sh.sunk).forEach((sh) =>
        logi.recordCatalogIntel?.(intelCatalog, observer, 'ships', sh.classKey, finalLv >= 3 ? 2 : 1, finalLv >= 3 ? `${spotterName}による肉薄精密視認で艦型・兵装配置を確認` : null)
      );
    }
    return { isNewDiscovery: !wasVis, isUpgraded: wasVis && finalLv > prevLv, detailLevel: finalLv, isRadarOnly, isSilentSpotter: isSilent };
  }

  function evaluateSigintInterceptions(fleets, baseList = null, playerSide = 'JP', factions = null) {
    const logi = getLogi();
    const list = baseList || logi.bases || [];
    const reports = [];
    const intelBases = list.filter((b) => (b.owner === playerSide || logi.isAlliedFaction?.(b.owner, playerSide)) && ((b.airbaseLv || 0) >= 2 || (b.facilities?.radar?.lv || 0) >= 1));
    if (!intelBases.length) return reports;

    const sigintProb = Math.min(0.88, 0.55 + (factions?.[playerSide]?.techBonuses?.sigintBonus || 0));
    (fleets || []).filter((f) => logi.isEnemyFaction?.(f.owner, playerSide) && f.radioSilence === false && !f.intel?.[playerSide]?.visible).forEach((ef) => {
      const antiSigint = factions?.[ef.owner]?.techBonuses?.antiSigintBonus || 0;
      const effProb = Math.max(0.15, sigintProb - antiSigint * 0.5);
      const hits = intelBases
        .map((b) => ({ b, d: logi.calcNauticalMiles(b.lat, b.lon, ef.lat, ef.lon) }))
        .filter((x) => x.d <= 360 + (x.b.airbaseLv || 2) * 80 && rngRandom() < effProb)
        .map((x) => `${x.b.short}より${logi.bearingToCompass(logi.calcBearingDeg(x.b.lat, x.b.lon, ef.lat, ef.lon))}方位`);
      if (hits.length) {
        reports.push(`【通信傍受】${hits.join('・')}に${ef.type === 'SS' ? `${logi.ownerLabel(ef.owner)}潜水艦` : `${logi.ownerLabel(ef.owner)}艦隊`}の通信電波を傍受${hits.length >= 2 ? '（交差方位測定により概略海域を特定）' : '（単一局傍受のため距離不明）'}！`);
      }
    });
    return reports;
  }

  function formatReconEventText(ev) {
    const name = (ev.detailLevel || 1) >= 2 ? (ev.targetFleet?.name || ev.targetFleet?.short || '敵艦隊') : '正体不明の敵反応';
    if (ev.type === 'lost') return `【接触喪失】${name}を見失いました（最終確認位置・${ev.headingText || '針路不明'}）。`;
    if (ev.type === 'upgraded') return `【識別精度向上】${ev.spotterName || '索敵部隊'}が${name}を${ev.distanceNm}nmで確認（${getDetailLevelLabel(ev.detailLevel)}）。`;
    return `【敵発見】${ev.spotterName || '索敵部隊'}が${name}を${ev.distanceNm}nmで発見（${getDetailLevelLabel(ev.detailLevel)}）。`;
  }

  function evaluateReconVisibility(fleets, baseList = null, phase = 'day', turn = 1, airFlights = [], intelCatalog = null, factions = null, options = null) {
    const logi = getLogi();
    const list = baseList || logi.bases || [];
    const events = [], airApi = global.SolomonAircraft, shipApi = global.SolomonShips;
    // 同一戦略ターン内の72時間ループでは外交関係が変わらないため、初期化済み艦隊は再初期化しない
    const ensured = options?.sharedCache?.ensuredFleets;
    const fleetList = fleets || [], flightList = airFlights || [];
    for (let i = 0; i < fleetList.length; i++) {
      const f = fleetList[i];
      if (ensured?.has(f) && f.intel && f.knownBy) continue;
      logi.ensureFleetIntel?.(f); ensured?.add(f);
    }

    const activeObservers = new Set();
    for (let i = 0; i < fleetList.length; i++) {
      const ships = fleetList[i].ships || [];
      for (let j = 0; j < ships.length; j++) if (!ships[j].sunk) { activeObservers.add(fleetList[i].owner); break; }
    }
    for (let i = 0; i < list.length; i++) if (logi.isPlayableFaction?.(list[i].owner)) activeObservers.add(list[i].owner);
    if (options?.observers) { const keep = new Set(options.observers); for (const o of activeObservers) if (!keep.has(o)) activeObservers.delete(o); }
    const sensorCache = new Map();
    const fleetSensors = (fl) => { if (!sensorCache.has(fl)) sensorCache.set(fl, logi.getFleetSensors(fl, phase, factions?.[fl.owner])); return sensorCache.get(fl); };
    // 軽量化: 同盟・敵対判定は呼び出し内で不変のため、観測者ごとに「同盟陣営の集合」
    // 「敵対陣営の集合」を事前構築し、判定は集合参照だけにする（文字列キー連結と
    // 拠点×観測者×毎時の再判定を避ける）。判定結果・走査順・乱数消費は従来どおり。
    const owners = new Set(), fleetOwners = new Set();
    for (let i = 0; i < fleetList.length; i++) { owners.add(fleetList[i].owner); fleetOwners.add(fleetList[i].owner); }
    for (let i = 0; i < list.length; i++) owners.add(list[i].owner);
    for (let i = 0; i < flightList.length; i++) owners.add(flightList[i].owner);
    const alliedByObserver = new Map(), enemyByObserver = new Map();
    for (const observer of activeObservers) {
      const allied = new Set(), enemy = new Set();
      for (const owner of owners) if (owner === observer || logi.isAlliedFaction?.(owner, observer)) allied.add(owner);
      for (const owner of fleetOwners) if (logi.isEnemyFaction?.(owner, observer)) enemy.add(owner);
      alliedByObserver.set(observer, allied);
      enemyByObserver.set(observer, enemy);
    }
    // 基地警戒範囲は同盟拠点でだけ必要になるため、初回参照時に計算して保持する。
    // 戦略ターンの72時間ループでは sharedCache 経由で時間帯を跨いで保持する
    // （2026-12-24軽量化）。警戒範囲の入力（飛行場Lv・種別・電探Lv）が
    // 変わった拠点は再計算するため、72時間内の損傷・拡張でも結果は不変。
    const baseGuard = options?.sharedCache?.baseGuard instanceof Map
      ? options.sharedCache.baseGuard : new Map();
    const guardOf = (b) => {
      const airbaseLv = b.airbaseLv || 0, airType = b.airType || null;
      const radarLv = b.facilities?.radar?.lv || 0;
      let entry = baseGuard.get(b);
      if (!entry || entry.airbaseLv !== airbaseLv || entry.airType !== airType || entry.radarLv !== radarLv) {
        entry = { airbaseLv, airType, radarLv, day: undefined, twilight: undefined, night: undefined };
        baseGuard.set(b, entry);
      }
      if (entry[phase] === undefined) entry[phase] = logi.getBaseAutoGuardRange(b, phase);
      return entry[phase];
    };
    const flightSensor = new Map();
    for (let i = 0; i < flightList.length; i++) {
      const af = flightList[i];
      flightSensor.set(af, {
        width: airApi?.getFlightReconWidthNm ? airApi.getFlightReconWidthNm(af, phase) : (phase === 'night' ? 10 : 24),
        power: airApi?.getFlightReconPower?.(af) || 12
      });
    }
    // 距離プリフィルタ: 緯度経度差だけで確実に圏外と言える候補を三角関数なしで弾く
    const beyondRange = (lat1, lon1, lat2, lon2, rangeNm) => {
      const dLatDeg = rangeNm / 59;
      if (Math.abs(lat2 - lat1) > dLatDeg) return true;
      const cosLat = Math.max(0.15, Math.cos(Math.min(89, Math.abs(lat1) + dLatDeg) * Math.PI / 180));
      const dLon = Math.abs(((lon2 - lon1 + 540) % 360) - 180);
      return dLon > rangeNm / (59 * cosLat);
    };

    for (const observer of activeObservers) {
      // センサー・敵艦隊の絞り込みは元の配列順を保つ（判定順＝乱数消費順を変えない）
      const alliedOwners = alliedByObserver.get(observer), enemyOwners = enemyByObserver.get(observer);
      const fBases = [], fFleets = [], fFlights = [], enemyFleets = [];
      for (let i = 0; i < list.length; i++) if (alliedOwners.has(list[i].owner) && guardOf(list[i]) > 0) fBases.push(list[i]);
      for (let i = 0; i < fleetList.length; i++) {
        if (alliedOwners.has(fleetList[i].owner)) fFleets.push(fleetList[i]);
        if (enemyOwners.has(fleetList[i].owner)) enemyFleets.push(fleetList[i]);
      }
      for (let i = 0; i < flightList.length; i++) if ((flightList[i].delayTurns || 0) <= 0 && alliedOwners.has(flightList[i].owner)) fFlights.push(flightList[i]);
      // 観測者単位で不変の値は候補判定のたびに引き直さない
      const rdObs = factions?.[observer]?.reconDoctrine || null;
      // 独伊への情報協力要請（第3段階）: 自軍の発見率だけ小幅に上がる（上限は呼び出し側）
      const allyIntelMul = observer === options?.playerSide ? (options?.allyIntelMul || 1) : 1;

      for (let efi = 0; efi < enemyFleets.length; efi++) {
        const ef = enemyFleets[efi];
        const intel = ef.intel[observer], prevVis = Boolean(intel.visible);
        let best = null;
        const isSubmerged = ef.type === 'SS' && ef.subDepth !== 'surface';
        let subSh = null;
        if (isSubmerged) { const efShips = ef.ships || []; for (let i = 0; i < efShips.length; i++) if (!efShips[i].sunk) { subSh = efShips[i]; break; } }
        const stealthDiv = Math.max(0.85, shipApi?.SHIP_CLASSES[subSh?.classKey]?.stealthBonus || 1.0);
        let shadower = null;
        if (!isSubmerged) for (let i = 0; i < fFlights.length; i++) if (fFlights[i].status === 'shadowing' && fFlights[i].targetFleetId === ef.id) { shadower = fFlights[i]; break; }

        if (shadower) {
          best = { name: shadower.shortName || shadower.name, dist: 0, rangeNm: 32, srcType: 'flight', lv: 3, isRadar: false, isSilent: false, isShadowing: true };
        } else if (isSubmerged) {
          const depthScale = ef.subDepth === 'deep' ? 0.38 : 1.0;
          for (let i = 0; i < fFleets.length; i++) {
            const fl = fFleets[i];
            if (fl.type === 'SS' || (ef.subDepth === 'deep' && (shipApi?.summarizeFleetShips?.(fl, factions?.[fl.owner])?.totalAsw || 0) <= 0)) continue;
            const s = fleetSensors(fl);
            const effSonar = Math.max(ef.subDepth === 'deep' ? 1 : 2, Math.round((s.sonarNm * depthScale) / stealthDiv));
            if (beyondRange(fl.lat, fl.lon, ef.lat, ef.lon, effSonar)) continue;
            const d = logi.calcNauticalMiles(fl.lat, fl.lon, ef.lat, ef.lon);
            if (d <= effSonar && rngRandom() < (prevVis ? 0.85 : 0.65)) {
              const lv = d <= 3 ? 2 : 1;
              if (!best || lv > best.lv || d < best.dist) best = { name: `${fl.short}(聴音)`, dist: d, rangeNm: effSonar, srcType: 'fleet', lv, isRadar: false, isSilent: fl.radioSilence !== false, isShadowing: false };
            }
          }
          if (phase !== 'night' && ef.subDepth === 'periscope') {
            for (let i = 0; i < fFlights.length; i++) {
              const af = fFlights[i];
              if (beyondRange(af.lat, af.lon, ef.lat, ef.lon, 12 + Math.abs(af.lat - (af.prevLat ?? af.lat)) * 60 + Math.abs(((af.lon - (af.prevLon ?? af.lon) + 540) % 360) - 180) * 60)) continue;
              const d = logi.calcPointToSegmentNm(ef.lat, ef.lon, af.prevLat, af.prevLon, af.lat, af.lon);
              if (d <= 12 && rngRandom() < 0.35 / stealthDiv && (!best || 2 > best.lv)) best = { name: af.shortName || af.name, dist: d, rangeNm: 14, srcType: 'flight', lv: 2, isRadar: false, isSilent: false, isShadowing: false };
            }
          }
        } else {
          const subSizeMul = ef.type === 'SS' ? 0.62 : 1.0;
          // 天候は対象艦隊の位置だけで決まるため、最初の目視候補で1回だけ引いて使い回す
          let wxMulCache;
          const consider = (name, lat, lon, visualNm, srcType, rp = 12, surfaceRadarNm = 0, isSilent = false, prevLat = null, prevLon = null) => {
            const effRange = Math.max(Math.round(visualNm * subSizeMul), Math.round(surfaceRadarNm * (ef.type === 'SS' ? 0.72 : 1.0)));
            if (effRange <= 0) return;
            // 飛行隊は線分判定のため、線分長ぶん範囲を広げてから弾く（中点接近の取りこぼし防止）
            const segLenNm = (srcType === 'flight' && typeof prevLat === 'number')
              ? Math.hypot((lat - prevLat) * 60, (((lon - prevLon + 540) % 360) - 180) * 60) : 0;
            if (beyondRange(lat, lon, ef.lat, ef.lon, effRange + segLenNm)) return;
            const d = (srcType === 'flight' && typeof prevLat === 'number') ? logi.calcPointToSegmentNm(ef.lat, ef.lon, prevLat, prevLon, lat, lon) : logi.calcNauticalMiles(lat, lon, ef.lat, ef.lon);
            if (d > effRange) return;
            const isRadar = surfaceRadarNm > 0 && d <= surfaceRadarNm && d > visualNm * subSizeMul;
            const wxMul = isRadar ? 1 : (wxMulCache ??= (global.SolomonWeather?.getWeatherAt?.(ef.lat, ef.lon)?.reconMul ?? 1)); // 悪天候は目視索敵のみ低下（電探は不変）
            const detP = prevVis ? 0.92 : Math.min(0.98, calcDetectionChance(d, effRange, srcType, phase, rp, isRadar) * (rdObs?.detectionMul || 1) * wxMul * allyIntelMul);
            if (rngRandom() > detP) return;
            let lv = computeDetailLevel(d, effRange, srcType, phase, isRadar);
            if (!isRadar && rdObs?.contactDetailBonus) lv = Math.min(3, lv + rdObs.contactDetailBonus);
            if (isSilent && lv > 2) lv = 2;
            if (!best || lv > best.lv || (lv === best.lv && !isSilent && best.isSilent) || (lv === best.lv && d < best.dist)) {
              best = { name, dist: d, rangeNm: effRange, srcType, lv, isRadar, isSilent, isShadowing: false };
            }
          };
          for (let i = 0; i < fBases.length; i++) { const b = fBases[i]; consider(b.short, b.lat, b.lon, guardOf(b), 'base', 14, 0, false); }
          for (let i = 0; i < fFleets.length; i++) { const fl = fFleets[i], s = fleetSensors(fl); consider(fl.short, fl.lat, fl.lon, s.visualNm, 'fleet', 12, s.surfaceRadarNm, fl.radioSilence !== false); }
          for (let i = 0; i < fFlights.length; i++) { const af = fFlights[i], fs = flightSensor.get(af); consider(af.shortName || af.name, af.lat, af.lon, fs.width, 'flight', fs.power, 0, false, af.prevLat, af.prevLon); }
        }

        if (best) {
          const res = registerFleetSighting(observer, ef, best.name, best.dist, best.rangeNm, best.srcType, turn, phase, best.isRadar, best.isSilent, best.isShadowing, intelCatalog, best.lv);
          if (res.isNewDiscovery || res.isUpgraded) {
            const ev = { type: res.isNewDiscovery ? 'discovered' : 'upgraded', observer, targetFleet: ef, spotterName: best.name, distanceNm: Math.round(best.dist), detailLevel: res.detailLevel, isRadar: best.isRadar, isSilentSpotter: best.isSilent };
            ev.text = formatReconEventText(ev);
            events.push(ev);
          }
        } else {
          if (prevVis) { const ev = { type: 'lost', observer, targetFleet: ef, lastLat: intel.lastLat, lastLon: intel.lastLon, headingText: intel.headingText, detailLevel: intel.detailLevel || 1 }; ev.text = formatReconEventText(ev); events.push(ev); }
          intel.visible = false; ef.knownBy[observer] = false;
        }
      }
    }
    return events;
  }

  function evaluateSurfaceEngagements(fleets, phase = 'day', turn = 1, playerSide = 'JP', factions = null, intelCatalog = null, eraYear = 1942, eraMonth = 8) {
    const logi = getLogi();
    const logs = [], combatMarkers = [], shipApi = global.SolomonShips;
    if (!shipApi?.resolveSurfaceBattle) return { logs, combatMarkers };

    // 交戦ペアは外交状態（isWarPair）で判定する。AXIS/ALLIES二分法では中立陣営（ソ連・仏印等）が除外されていた
    const activeFleets = (fleets || []).filter((f) => !f.dockedBaseId && (f.ships || []).some((sh) => !sh.sunk));
    const engagedFleetIds = new Set();
    const isNight = phase === 'night';
    const sensorCache = new Map();
    const sensorsOf = (f) => { if (!sensorCache.has(f.id)) sensorCache.set(f.id, logi.getFleetSensors(f, phase, factions?.[f.owner])); return sensorCache.get(f.id); };

    activeFleets.forEach((jf, ji) => {
      if (!(jf.ships || []).some((sh) => !sh.sunk)) return;
      const sensJ = sensorsOf(jf);
      activeFleets.slice(ji + 1).forEach((uf) => {
        if (engagedFleetIds.has(jf.id) || engagedFleetIds.has(uf.id)) return;
        if (!(jf.ships || []).some((sh) => !sh.sunk) || !(uf.ships || []).some((sh) => !sh.sunk) || (jf.type === 'SS' && uf.type === 'SS') || !logi.areFactionsAtWar(jf.owner, uf.owner, eraYear, eraMonth)) return;
        const dist = logi.calcNauticalMiles(jf.lat, jf.lon, uf.lat, uf.lon);
        const sensU = sensorsOf(uf);
        const involvesPlayer = jf.owner === playerSide || uf.owner === playerSide || logi.isAlliedFaction(jf.owner, playerSide) || logi.isAlliedFaction(uf.owner, playerSide);

        if (jf.type === 'SS' || uf.type === 'SS') {
          const subF = jf.type === 'SS' ? jf : uf, surfF = jf.type === 'SS' ? uf : jf, surfSens = jf.type === 'SS' ? sensU : sensJ;
          const subRange = (subF.subDepth === 'surface' ? 8 : subF.subDepth === 'periscope' ? 6 : 0) * (subF.mission === 'raiding' ? 1.4 : 1);
          const sonarRange = (surfF.aswSweepMode ? Math.max(8, surfSens.sonarNm) : surfSens.sonarNm) * (surfF.mission === 'escort' ? 1.5 : 1);
          const maxContact = Math.max(subRange, sonarRange);
          if (dist > maxContact) return;
          engagedFleetIds.add(jf.id); engagedFleetIds.add(uf.id);

          let subAttacked = false;
          if (subRange > 0 && dist <= subRange && (subF.subStrikeCooldown || 0) <= 0 && (subF.ships || []).some((sh) => !sh.sunk && (sh.torpCount || 0) > 0) && shipApi.resolveSubmarineAttack) {
            if (subF.waypoints?.length) { subF.waypoints = []; subF.collisionIsland = null; }
            registerFleetSighting(surfF.owner, subF, surfF.short, dist, maxContact, 'fleet', turn, phase, false, false, false, intelCatalog);
            const subLogs = shipApi.resolveSubmarineAttack(subF, surfF, dist, phase, factions, intelCatalog);
            subAttacked = true;
            if (factions?.[subF.owner]) factions[subF.owner].doctrinePoints = (factions[subF.owner].doctrinePoints || 0) + 10;
            if (involvesPlayer) { logs.push(...subLogs); combatMarkers.push({ lat: surfF.lat, lon: surfF.lon, label: `雷撃:${subF.short}→${surfF.short}`, kind: 'submarine' }); }
          }

          if ((surfF.ships || []).some((sh) => !sh.sunk) && (subF.ships || []).some((sh) => !sh.sunk) && (subAttacked || subF.subDepth === 'surface' || (dist <= sonarRange && rngRandom() < (surfF.aswSweepMode ? 0.85 : 0.65))) && shipApi.resolveAswCounterAttack) {
            registerFleetSighting(surfF.owner, subF, surfF.short, dist, maxContact, 'fleet', turn, phase, false, false, false, intelCatalog);
            const aswLogs = shipApi.resolveAswCounterAttack(surfF, subF, dist, phase, factions, intelCatalog, Boolean(surfF.aswSweepMode));
            if (aswLogs.length) {
              if (factions?.[surfF.owner]) factions[surfF.owner].doctrinePoints = (factions[surfF.owner].doctrinePoints || 0) + 8;
              if (involvesPlayer) { logs.push(...aswLogs); if (!subAttacked) combatMarkers.push({ lat: subF.lat, lon: subF.lon, label: `対潜:${surfF.short}→${surfF.short}`, kind: 'asw' }); }
            }
          }
          return;
        }

        let engageLimit = isNight ? Math.max(14, Math.min(24, Math.max(sensJ.surfaceEffNm, sensU.surfaceEffNm))) : Math.max(22, Math.min(26, Math.max(sensJ.surfaceEffNm, sensU.surfaceEffNm)));
        if (jf.mission === 'decisive' || uf.mission === 'decisive' || jf.stance === 'aggressive' || uf.stance === 'aggressive') engageLimit *= 1.35;
        if (jf.mission === 'patrol' || uf.mission === 'patrol') engageLimit *= 1.15;
        const avoidChance = (f) => f.mission === 'avoid' || f.stance === 'avoid' ? 0.6 : f.stance === 'cautious' ? 0.25 : 0;
        if (dist <= engageLimit && (rngRandom() < avoidChance(jf) || rngRandom() < avoidChance(uf))) {
          if (involvesPlayer) logs.push(`【交戦回避】${jf.short}と${uf.short}は接触したが、回避姿勢のため砲雷撃戦には至らなかった。`);
          engagedFleetIds.add(jf.id); engagedFleetIds.add(uf.id);
        } else if (dist <= engageLimit) {
          engagedFleetIds.add(jf.id); engagedFleetIds.add(uf.id);
          jf.waypoints = []; jf.collisionIsland = null; uf.waypoints = []; uf.collisionIsland = null;
          registerFleetSighting(jf.owner, uf, jf.short, dist, engageLimit, 'fleet', turn, phase, false, false, true, intelCatalog);
          registerFleetSighting(uf.owner, jf, uf.short, dist, engageLimit, 'fleet', turn, phase, false, false, true, intelCatalog);
          const battleLogs = shipApi.resolveSurfaceBattle(jf, uf, dist, phase, factions, intelCatalog);
          if (factions?.[jf.owner]) factions[jf.owner].doctrinePoints = (factions[jf.owner].doctrinePoints || 0) + 12;
          if (factions?.[uf.owner]) factions[uf.owner].doctrinePoints = (factions[uf.owner].doctrinePoints || 0) + 12;
          if (involvesPlayer || jf.intel?.[playerSide]?.visible || uf.intel?.[playerSide]?.visible) {
            logs.push(...battleLogs);
            combatMarkers.push({ lat: Number(((jf.lat + uf.lat) * 0.5).toFixed(3)), lon: Number(((jf.lon + uf.lon) * 0.5).toFixed(3)), label: isNight ? `夜戦:${jf.short}×${uf.short}` : `砲雷撃戦:${jf.short}×${uf.short}`, kind: 'surface' });
          }
        }
      });
    });
    return { logs, combatMarkers };
  }

  function resolveStrategicCommerceRaiding(battleState, seaZones = [], eraYear = 1942, eraMonth = 8) {
    const logi = getLogi();
    if (!battleState || battleState.mode !== 'strategic') return { logs: [], reports: [] };
    const shipApi = global.SolomonShips, logs = [], reports = [];
    (seaZones || []).forEach((zone) => {
      const raiders = (battleState.fleets || []).filter((f) => !f.dockedBaseId && f.strategicMission === 'commerce_raiding' && f.strategicZoneId === zone.id && (f.ships || []).some((sh) => !sh.sunk));
      const encounterFleetIds = new Set((battleState.pendingEncounters || []).flatMap((e) => e.fleetIds || []));
      const convoys = (battleState.fleets || []).filter((f) => !f.dockedBaseId && f.type === 'TP' && f.strategicZoneId === zone.id && !encounterFleetIds.has(f.id) && (f.ships || []).some((sh) => !sh.sunk));
      const usedConvoyIds = new Set();
      raiders.forEach((raider) => {
        const targetConvoy = convoys.find((c) => !usedConvoyIds.has(c.id) && logi.areFactionsAtWar(c.owner, raider.owner, eraYear, eraMonth) && (c.ships || []).some((sh) => !sh.sunk));
        if (!targetConvoy) return;
        usedConvoyIds.add(targetConvoy.id);
        const combined = raider.type === 'SS'
          ? [...(shipApi?.resolveSubmarineAttack?.(raider, targetConvoy, 4, 'night', battleState.factions, battleState.intelCatalog) || []), ...(shipApi?.resolveAswCounterAttack?.(targetConvoy, raider, 4, 'day', battleState.factions, battleState.intelCatalog, false) || [])]
          : (shipApi?.resolveSurfaceBattle?.(raider, targetConvoy, 10, 'day', battleState.factions, battleState.intelCatalog) || []);
        const playerSide = battleState.playerSide || 'JP';
        const involved = [raider.owner, targetConvoy.owner].some((o) => o === playerSide || logi.isAlliedFaction?.(o, playerSide));
        if (involved) logs.push(...combined);
        reports.push({
          zoneId: zone.id, zoneName: zone.name || zone.id,
          raiderName: raider.name, convoyName: targetConvoy.name,
          tacticalCommand: Boolean(targetConvoy.tacticalCommand && logi.hasConvoyEscortShip?.(targetConvoy)),
          logs: combined
        });
      });
    });
    return { logs, reports };
  }

  const reconCombatExports = {
    evaluateHiddenBaseDiscovery,
    checkWatchtowerDetections,
    getDetailLevelLabel,
    registerFleetSighting,
    evaluateSigintInterceptions,
    evaluateReconVisibility,
    formatReconEventText,
    generateEstimatedReport,
    evaluateSurfaceEngagements,
    resolveStrategicCommerceRaiding
  };

  global.SolomonReconCombat = reconCombatExports;
  if (global.SolomonLogistics) Object.assign(global.SolomonLogistics, reconCombatExports);
})(window);
