(function(global) {
  function calcNauticalMiles(lat1, lon1, lat2, lon2) {
    const r = Math.PI / 180;
    const dLat = (lat2 - lat1) * r, dLon = (lon2 - lon1) * r;
    const h = Math.sin(dLat * 0.5) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon * 0.5) ** 2;
    const c = Math.min(1, Math.max(0, h));
    return 3440.065 * 2 * Math.atan2(Math.sqrt(c), Math.sqrt(1 - c));
  }

  function calcSeaRouteNm(startLat, startLon, waypoints, endLat, endLon) {
    const pts = [[startLat, startLon], ...(waypoints || [])];
    if (typeof endLat === 'number' && typeof endLon === 'number') pts.push([endLat, endLon]);
    let total = 0;
    for (let i = 0; i < pts.length - 1; i++) total += calcNauticalMiles(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
    return Math.round(total);
  }

  function calcBearingDeg(lat1, lon1, lat2, lon2) {
    const r = Math.PI / 180;
    const dLon = (lon2 - lon1) * r;
    const y = Math.sin(dLon) * Math.cos(lat2 * r);
    const x = Math.cos(lat1 * r) * Math.sin(lat2 * r) - Math.sin(lat1 * r) * Math.cos(lat2 * r) * Math.cos(dLon);
    return (Math.atan2(y, x) * (180 / Math.PI) + 360) % 360;
  }

  function bearingToCompass(deg) {
    const dirs = ['北', '北東', '東', '南東', '南', '南西', '西', '北西'];
    return dirs[Math.round(((deg % 360) + 360) % 360 / 45) % 8];
  }

  const AIRBASE_TYPES = {
    airfield: {
      key: 'airfield', label: '飛行場', shortIcon: '✈', rangePerLv: 85, ringLabel: '航空行動圏',
      ringStroke: 'rgba(255, 224, 130, 0.30)', ringFill: 'rgba(255, 224, 130, 0.04)', ringText: 'rgba(255, 224, 130, 0.85)', ringDash: [6, 4],
      canLaunch: true, summary: '全機種運用可（Lv3以上で大型機解禁）・攻撃隊発進/補給/退避受入'
    },
    seaplane: {
      key: 'seaplane', label: '水上機基地', shortIcon: '🌊', rangePerLv: 110, ringLabel: '水上機哨戒圏',
      ringStroke: 'rgba(77, 208, 225, 0.34)', ringFill: 'rgba(77, 208, 225, 0.04)', ringText: 'rgba(128, 222, 234, 0.88)', ringDash: [6, 4],
      canLaunch: true, summary: '水上機・飛行艇専用・広域/夜間索敵ボーナス・滑走路破壊無効'
    },
    emergency: {
      key: 'emergency', label: '不時着場', shortIcon: '✚', rangePerLv: 60, ringLabel: '不時着回収圏',
      ringStroke: 'rgba(129, 199, 132, 0.34)', ringFill: 'rgba(129, 199, 132, 0.04)', ringText: 'rgba(165, 214, 167, 0.88)', ringDash: [3, 4],
      canLaunch: false, summary: '攻撃発進不可・圏内で燃料切れ/被弾帰還中の味方機を回収し全損防止'
    },
    watchtower: {
      key: 'watchtower', label: '監視哨', shortIcon: '👁', rangePerLv: 18, ringLabel: '早期警戒監視圏',
      ringStroke: 'rgba(186, 104, 200, 0.36)', ringFill: 'rgba(186, 104, 200, 0.04)', ringText: 'rgba(206, 147, 216, 0.88)', ringDash: [2, 4],
      canLaunch: false, summary: '航空機発着不可・付近を通過する敵機/敵艦を探知し司令部へ即時通報'
    }
  };

  const BASE_ROWS = [
    ['rabaul', 'ラバウル航空基地', 'ラバウル', 'JP', -4.20, 152.17, 'right', 5000, 5000, 'airfield', 5, 'airfield', 5, 5,
      'ニューブリテン島北東端シンプソン湾の南東方面最大航空・補給要塞（一式陸攻運用可）',
      [['buin_shortland', [[-4.28, 152.26], [-4.42, 152.48], [-5.05, 153.05], [-5.82, 154.08], [-6.55, 154.95]]]]],
    ['buin_shortland', 'ショートランド泊地', 'ショートランド', 'JP', -6.85, 155.78, 'right', 2400, 2200, 'seaplane', 2, 'airfield', 4, 4,
      'ブーゲンビル南端〜ショートランド諸島の前進泊地・水上機基地（戦略マップで飛行場拡張可）',
      [['rabaul', [[-6.55, 154.95], [-5.82, 154.08], [-5.05, 153.05], [-4.42, 152.48], [-4.28, 152.26]]],
       ['new_georgia', [[-7.28, 156.20], [-7.82, 156.68], [-8.38, 157.05]]],
       ['santa_isabel', [[-7.12, 156.78], [-7.35, 157.88], [-7.75, 158.65]]]]],
    ['santa_isabel', 'レカタ水上機基地', 'レカタ', 'JP', -7.95, 158.92, 'right', 450, 450, 'seaplane', 1, 'seaplane', 2, 1,
      'サンタイサベル島北東岸レカタ湾の水上機前線基地（山岳地形のため飛行場化は不可）',
      [['buin_shortland', [[-7.75, 158.65], [-7.35, 157.88], [-7.12, 156.78]]],
       ['new_georgia', [[-7.42, 158.35], [-7.28, 157.92], [-7.82, 157.48], [-8.36, 157.08]]],
       ['tulagi', [[-8.38, 159.52], [-8.86, 159.88], [-9.08, 159.92]]]]],
    ['new_georgia', 'ムンダ監視哨', 'ムンダ', 'JP', -8.33, 157.26, 'left', 120, 150, 'watchtower', 1, 'airfield', 4, 1,
      'ニュージョージア島南西端の見張所（航空機発着不可・通過敵機を通報／戦略マップで飛行場建設可）',
      [['buin_shortland', [[-8.38, 157.05], [-7.82, 156.68], [-7.28, 156.20]]],
       ['santa_isabel', [[-8.36, 157.08], [-7.82, 157.48], [-7.28, 157.92], [-7.42, 158.35]]],
       ['guadalcanal', [[-8.92, 158.25], [-9.20, 159.18]]]]],
    ['tulagi', 'ツラギ水上機基地', 'ツラギ', 'US', -9.10, 160.15, 'right', 900, 1000, 'seaplane', 2, 'seaplane', 2, 3,
      'フロリダ諸島南岸・鉄底海峡北側の泊地・カタリナ飛行艇哨戒拠点',
      [['santa_isabel', [[-9.08, 159.92], [-8.86, 159.88], [-8.38, 159.52]]],
       ['guadalcanal', [[-9.26, 160.06]]]]],
    ['guadalcanal', 'ヘンダーソン飛行場', 'ヘンダーソン', 'US', -9.43, 160.05, 'left', 1500, 1600, 'airfield', 2, 'airfield', 4, 2,
      'ルンガ岬の最重要飛行場（8/24時点は小型機のみ運用可・Lv3以上でB-17解禁）',
      [['new_georgia', [[-9.20, 159.18], [-8.92, 158.25]]],
       ['tulagi', [[-9.26, 160.06]]],
       ['san_cristobal', [[-9.36, 160.42], [-9.65, 161.08]]],
       ['espiritu_santo', [[-11.35, 162.85], [-13.45, 164.95]]]]],
    ['san_cristobal', 'サンクリストバル', 'サンクリストバル', 'NEUTRAL', -10.45, 161.92, 'right', 0, 0, 'emergency', 0, 'emergency', 2, 1,
      'ソロモン諸島南東端（8/24時点は未設営・戦略マップで不時着場Lv2まで整備可）',
      [['guadalcanal', [[-9.65, 161.08], [-9.36, 160.42]]],
       ['espiritu_santo', [[-12.15, 163.65], [-13.85, 165.35]]]]],
    ['espiritu_santo', 'エスピリトゥサント（ルガンビル）', 'エスピリトゥサント', 'US', -15.52, 167.18, 'left', 4800, 4800, 'airfield', 4, 'airfield', 5, 4,
      'ニューヘブリディーズ諸島・連合軍の後方一大航空補給拠点（B-17重爆撃機運用可）',
      [['guadalcanal', [[-13.45, 164.95], [-11.35, 162.85]]],
       ['san_cristobal', [[-13.85, 165.35], [-12.15, 163.65]]]]]
  ];

  const baseCoordMap = new Map(BASE_ROWS.map((r) => [r[0], [r[4], r[5]]]));

  const bases = BASE_ROWS.map(([id, name, short, owner, lat, lon, labelSide, fuel, supply, airType, airbaseLv, maxAirType, maxAirbaseLv, portLv, note, routeTargets]) => {
    const b = {
      id, name, short, owner, lat, lon, labelSide, fuel, supply, airType, airbaseLv, maxAirType, maxAirbaseLv, portLv, note,
      knownBy: { JP: true, US: true },
      routes: routeTargets.map(([to, waypoints]) => {
        const dst = baseCoordMap.get(to);
        return { to, waypoints, nm: dst ? calcSeaRouteNm(lat, lon, waypoints, dst[0], dst[1]) : 0 };
      })
    };
    global.SolomonAircraft?.initBaseAirUnits(b);
    return b;
  });

  function getBaseAirSpec(base) {
    if (!base) return null;
    const cur = AIRBASE_TYPES[base.airType] || AIRBASE_TYPES.airfield;
    const max = AIRBASE_TYPES[base.maxAirType] || cur;
    const lv = Math.max(0, base.airbaseLv || 0);
    const maxLv = Math.max(lv, base.maxAirbaseLv || 0);
    const hasExpansion = lv < maxLv || base.airType !== base.maxAirType;
    return {
      ...cur, lv, maxLv,
      rangeNm: lv > 0 ? lv * cur.rangePerLv : 0,
      isHeavyCapable: base.airType === 'airfield' && lv >= 3,
      hasExpansion,
      expansionLabel: hasExpansion ? `${max.label} Lv${maxLv}まで` : '最大拡張済',
      statusText: lv > 0 ? `${cur.label} Lv${lv}` : `未設営（予定: ${cur.label}）`
    };
  }

  function checkWatchtowerDetections(airFlights, baseList = bases) {
    const reports = [];
    const watchtowers = (baseList || []).filter((b) => b.airType === 'watchtower' && b.airbaseLv > 0 && (b.owner === 'JP' || b.owner === 'US'));
    (airFlights || []).forEach((flight) => {
      watchtowers.forEach((wt) => {
        if (wt.owner === flight.owner) return;
        const dist = calcNauticalMiles(wt.lat, wt.lon, flight.lat, flight.lon);
        if (dist <= getBaseAirSpec(wt).rangeNm) {
          const deg = calcBearingDeg(wt.lat, wt.lon, flight.targetLat, flight.targetLon);
          reports.push({
            watchtowerId: wt.id,
            watchtowerName: wt.name,
            reporterOwner: wt.owner,
            targetName: flight.name || '敵編隊',
            distanceNm: Math.round(dist),
            headingText: `${bearingToCompass(deg)}進中`
          });
        }
      });
    });
    return reports;
  }

  function getFleetMovementSpec(fleet) {
    const summary = global.SolomonShips?.summarizeFleetShips(fleet) || null;
    const ecoKt = summary ? summary.ecoKt : 15, cruiseKt = summary ? summary.cruiseKt : 20, maxKt = summary ? summary.maxKt : 26;
    const mode = fleet?.speedMode === 'eco' ? 'eco' : fleet?.speedMode === 'max' ? 'max' : 'cruise';
    const speedKt = mode === 'eco' ? ecoKt : mode === 'max' ? maxKt : cruiseKt;
    const mul = mode === 'eco' ? (fleet?.ecoFuelMultiplier || 0.55) : mode === 'max' ? (fleet?.maxFuelMultiplier || 1.8) : 1.0;
    return {
      mode, speedKt, ecoKt, cruiseKt, maxKt, summary,
      fuelPerHour: (fleet?.baseFuelPerHour || 18) * mul,
      modeLabel: mode === 'eco' ? '経済航行' : mode === 'max' ? '最大船速' : '通常航行'
    };
  }

  const getEraMaxShips = (eraYear = 1942) => {
    const rules = global.SolomonShips?.FLEET_SIZE_RULES;
    return rules?.eraLimits?.[eraYear] || rules?.defaultMaxShips || 20;
  };

  function createEmptyIntel() {
    return {
      visible: false,
      everSpotted: false,
      lastLat: null,
      lastLon: null,
      lastTurn: 0,
      lastDateText: '',
      headingDeg: null,
      headingText: '針路不明',
      estSpeedKt: null,
      detailLevel: 0,
      spotterName: '',
      estimatedCount: 0,
      estimatedRoles: '',
      misidentifiedNote: '',
      unreportedSilentSighting: false
    };
  }

  function ensureFleetIntel(fleet) {
    if (!fleet) return;
    if (typeof fleet.radioSilence !== 'boolean') fleet.radioSilence = true;
    if (!fleet.intel) {
      fleet.intel = { JP: createEmptyIntel(), US: createEmptyIntel() };
    }
    ['JP', 'US'].forEach((side) => {
      if (!fleet.intel[side]) fleet.intel[side] = createEmptyIntel();
      if (fleet.owner === side) {
        fleet.intel[side].visible = true;
        fleet.intel[side].everSpotted = true;
        fleet.intel[side].detailLevel = 3;
      }
    });
    if (!fleet.knownBy) {
      fleet.knownBy = { JP: fleet.owner === 'JP', US: fleet.owner === 'US' };
    }
  }

  const cloneFleetDef = (def, maxShips) => {
    const ships = (def.ships || []).map((sh) => {
      const copy = { ...sh, mods: [...(sh.mods || [])], parts: (sh.parts || []).map((p) => ({ ...p })) };
      global.SolomonAircraft?.initShipAirUnits(copy);
      return copy;
    });
    const f = {
      ...def, maxShips,
      radioSilence: def.radioSilence !== undefined ? Boolean(def.radioSilence) : true,
      knownBy: { JP: Boolean(def.knownBy?.JP), US: Boolean(def.knownBy?.US) },
      ships,
      waypoints: [], collisionIsland: null
    };
    ensureFleetIntel(f);
    return f;
  };

  function createInitialFleets(eraYear = 1942) {
    const maxShips = getEraMaxShips(eraYear);
    return (global.SolomonShips?.INITIAL_FLEET_DEFS || []).filter((f) => (f.spawnTurn || 1) <= 1).map((f) => cloneFleetDef(f, maxShips));
  }

  function spawnReinforcementFleets(turn, existingFleets = [], eraYear = 1942) {
    const maxShips = getEraMaxShips(eraYear);
    const ids = new Set((existingFleets || []).map((f) => f.id));
    return (global.SolomonShips?.INITIAL_FLEET_DEFS || []).filter((f) => (f.spawnTurn || 1) === turn && !ids.has(f.id)).map((f) => cloneFleetDef(f, maxShips));
  }

  function getTurnInfo(turn) {
    const safeTurn = Math.max(1, Math.min(72, Math.floor(turn || 1)));
    const totalHours = 6 + (safeTurn - 1);
    const dateText = `8/${24 + Math.floor(totalHours / 24)} ${String(totalHours % 24).padStart(2, '0')}:00`;
    const hour = totalHours % 24;
    if (hour === 5 || hour === 18) return { turn: safeTurn, maxTurn: 72, dateText, hour, phase: 'twilight', phaseLabel: hour === 5 ? '黎明' : '薄暮', phaseIcon: '🌅' };
    if (hour >= 19 || hour <= 4) return { turn: safeTurn, maxTurn: 72, dateText, hour, phase: 'night', phaseLabel: '夜間', phaseIcon: '🌙' };
    return { turn: safeTurn, maxTurn: 72, dateText, hour, phase: 'day', phaseLabel: '昼間', phaseIcon: '☀' };
  }

  // 日米の非対称性（日本軍は夜間見張り優位・米軍はSG/CXAM電探による夜間/全天候探知）
  function getEffectiveReconRange(sourceType, unit, phase = 'day') {
    const isJp = unit?.owner === 'JP';
    const nightMul = phase === 'night' ? (isJp ? 0.42 : 0.30) : phase === 'twilight' ? (isJp ? 0.72 : 0.65) : 1.0;

    if (sourceType === 'fleet') {
      const sum = global.SolomonShips?.summarizeFleetShips(unit);
      const visualNm = Math.max(isJp ? 34 : 26, Math.round((unit?.reconNm || 90) * nightMul));
      const radarNm = sum?.maxRadarNm || 0;
      return Math.max(visualNm, radarNm);
    }

    const spec = getBaseAirSpec(unit);
    if (!spec || spec.rangeNm <= 0) return 0;
    if (unit.airType === 'watchtower') return spec.rangeNm;
    return Math.round(spec.rangeNm * (unit.airType === 'seaplane' && phase === 'night' ? 0.52 : nightMul));
  }

  // 索敵確率判定（距離・機種のreconPower・米軍電探を考慮）
  function calcDetectionChance(distNm, maxRangeNm, srcType, phase, reconPower = 12, isRadarContact = false) {
    if (isRadarContact) return 0.98;
    const ratio = distNm / Math.max(1, maxRangeNm);
    if (ratio <= 0.35) return 0.96;

    let baseProb = Math.max(0.28, 1.0 - ratio * 0.68);
    if (srcType === 'flight') {
      const airFactor = Math.max(0.65, Math.min(1.25, 0.72 + (reconPower / 32)));
      baseProb *= airFactor;
    } else if (srcType === 'base') {
      baseProb *= 0.88;
    }
    if (phase === 'night') baseProb *= 0.78;
    else if (phase === 'twilight') baseProb *= 0.88;

    return Math.max(0.22, Math.min(0.98, baseProb));
  }

  function computeDetailLevel(distNm, maxRangeNm, sourceType, phase, isRadarOnly = false) {
    if (isRadarOnly) return 1;
    if (phase === 'night') return distNm <= 14 ? 2 : 1;
    const ratio = distNm / Math.max(1, maxRangeNm);
    if (sourceType === 'flight') {
      if (ratio <= 0.45) return 3;
      if (ratio <= 0.80) return 2;
      return 1;
    }
    if (sourceType === 'fleet') {
      if (ratio <= 0.35) return 3;
      if (ratio <= 0.72) return 2;
      return 1;
    }
    if (ratio <= 0.30) return 3;
    if (ratio <= 0.65) return 2;
    return 1;
  }

  function getDetailLevelLabel(lv) {
    if (lv >= 3) return '精密識別（全艦名・損傷判別）';
    if (lv === 2) return '艦種・規模概算（誤認の可能性あり）';
    return '艦影/電探反応（艦種・規模不明）';
  }

  // 史実準拠の艦種・隻数誤認レポート生成（Lv2段階で発生、Lv3で確定）
  function generateEstimatedReport(targetFleet, detailLevel) {
    const sum = global.SolomonShips?.summarizeFleetShips(targetFleet);
    if (!sum) return { count: 0, roles: '不明', note: '' };
    if (detailLevel >= 3) {
      return { count: sum.count, roles: sum.roleSummary, note: '' };
    }
    const roleLabels = { CV: '空母', BB: '戦艦', CA: '重巡', CL: '軽巡', DD: '駆逐', APD: '高速輸送', PB: '哨戒艇', TP: '輸送船' };
    const estCounts = { ...(sum.roleCounts || {}) };
    let note = '遠距離視認のため隻数・艦種に誤差を含む可能性あり';

    if (Math.random() < 0.45) {
      if ((estCounts.CA || 0) >= 2 && !estCounts.CV && Math.random() < 0.5) {
        estCounts.CA -= 1;
        estCounts.CV = (estCounts.CV || 0) + 1;
        note = '大型巡洋艦の艦影を空母と誤認している可能性あり';
      } else if ((estCounts.TP || 0) >= 2 && !estCounts.CV && Math.random() < 0.4) {
        estCounts.TP -= 1;
        estCounts.CV = (estCounts.CV || 0) + 1;
        note = '大型輸送船を空母と誤認している可能性あり';
      } else if ((estCounts.DD || 0) >= 2) {
        const delta = Math.random() < 0.6 ? 1 : -1;
        estCounts.DD = Math.max(1, estCounts.DD + delta);
      }
    }

    const count = Object.values(estCounts).reduce((a, b) => a + b, 0);
    const roles = Object.entries(estCounts).filter(([, c]) => c > 0).map(([r, c]) => `${roleLabels[r] || r}${c}`).join('・');
    return { count, roles, note };
  }

  function registerFleetSighting(observer, targetFleet, spotterName, distNm, maxRangeNm, sourceType, turn, phase, isRadarOnly = false, isSilentSpotter = false, isShadowing = false) {
    ensureFleetIntel(targetFleet);
    const intel = targetFleet.intel[observer];
    const info = getTurnInfo(turn);
    const wasVisible = intel.visible;
    const prevDetail = intel.detailLevel;

    let headingDeg = intel.headingDeg;
    if (targetFleet.waypoints && targetFleet.waypoints.length > 0) {
      headingDeg = calcBearingDeg(targetFleet.lat, targetFleet.lon, targetFleet.waypoints[0][0], targetFleet.waypoints[0][1]);
    } else if (intel.everSpotted && typeof intel.lastLat === 'number' && typeof intel.lastLon === 'number') {
      const movedNm = calcNauticalMiles(intel.lastLat, intel.lastLon, targetFleet.lat, targetFleet.lon);
      if (movedNm > 1.5) headingDeg = calcBearingDeg(intel.lastLat, intel.lastLon, targetFleet.lat, targetFleet.lon);
    }

    let newLevel = isShadowing ? 3 : computeDetailLevel(distNm, maxRangeNm, sourceType, phase, isRadarOnly);
    // 無線封止中の艦隊単独での視認は、司令部との情報照合ができないため識別精度Lv2が上限
    if (isSilentSpotter && newLevel > 2) {
      newLevel = 2;
    }
    const finalLevel = Math.max(wasVisible ? prevDetail : 1, newLevel);
    const mov = getFleetMovementSpec(targetFleet);

    if (!wasVisible || finalLevel > prevDetail || intel.estimatedCount === 0) {
      const est = generateEstimatedReport(targetFleet, finalLevel);
      intel.estimatedCount = est.count;
      intel.estimatedRoles = est.roles;
      intel.misidentifiedNote = est.note;
    }

    intel.visible = true;
    intel.everSpotted = true;
    intel.lastLat = targetFleet.lat;
    intel.lastLon = targetFleet.lon;
    intel.lastTurn = turn;
    intel.lastDateText = info.dateText;
    intel.headingDeg = headingDeg;
    intel.headingText = typeof headingDeg === 'number' ? `${bearingToCompass(headingDeg)}進` : '停泊/針路不明';
    intel.estSpeedKt = mov.speedKt;
    intel.detailLevel = finalLevel;
    intel.spotterName = spotterName;
    intel.unreportedSilentSighting = Boolean(isSilentSpotter);
    targetFleet.knownBy[observer] = true;

    return {
      isNewDiscovery: !wasVisible,
      isUpgraded: wasVisible && finalLevel > prevDetail,
      detailLevel: finalLevel,
      isRadarOnly,
      isSilentSpotter
    };
  }

  // 無線封止解除中の艦隊に対する電信傍受・方位測定（HF/DF）
  function evaluateSigintInterceptions(fleets, baseList = bases, playerSide = 'JP') {
    const reports = [];
    ['JP', 'US'].forEach((observer) => {
      const enemy = observer === 'JP' ? 'US' : 'JP';
      const intelBases = (baseList || []).filter((b) => b.owner === observer && (b.airbaseLv || 0) >= 2);
      const activeEnemyFleets = (fleets || []).filter((f) => f.owner === enemy && f.radioSilence === false);

      activeEnemyFleets.forEach((ef) => {
        if (ef.intel?.[observer]?.visible) return;
        const hits = [];
        intelBases.forEach((b) => {
          const d = calcNauticalMiles(b.lat, b.lon, ef.lat, ef.lon);
          const listenRange = 360 + (b.airbaseLv || 2) * 80;
          if (d <= listenRange && Math.random() < 0.55) {
            const deg = calcBearingDeg(b.lat, b.lon, ef.lat, ef.lon);
            hits.push({ station: b.short, bearing: bearingToCompass(deg), dist: Math.round(d) });
          }
        });
        if (hits.length > 0 && observer === playerSide) {
          const bearingsStr = hits.map((h) => `${h.station}より${h.bearing}方位`).join('・');
          const fixNote = hits.length >= 2 ? '（交差方位測定により概略海域を特定）' : '（単一局傍受のため距離不明）';
          reports.push(`📡【通信傍受】${bearingsStr}に米艦隊の通信電波を傍受${fixNote}！`);
        }
      });
    });
    return reports;
  }

  function evaluateReconVisibility(fleets, baseList = bases, phase = 'day', turn = 1, airFlights = []) {
    const events = [];
    const airApi = global.SolomonAircraft;
    (fleets || []).forEach(ensureFleetIntel);

    ['JP', 'US'].forEach((observer) => {
      const enemy = observer === 'JP' ? 'US' : 'JP';
      const fBases = (baseList || []).filter((b) => b.owner === observer);
      const fFleets = (fleets || []).filter((f) => f.owner === observer);
      const fFlights = (airFlights || []).filter((fl) => fl.owner === observer);

      (fleets || []).filter((f) => f.owner === enemy).forEach((ef) => {
        const intel = ef.intel[observer];
        const prevVisible = Boolean(intel.visible);
        let bestSpotter = null;

        // 触接（shadowing）継続中の味方偵察機がいる場合は確定視認・精密識別（Lv3）を維持
        const shadower = fFlights.find((af) => af.status === 'shadowing' && af.targetFleetId === ef.id);
        if (shadower) {
          bestSpotter = {
            name: shadower.shortName || shadower.name,
            dist: 0,
            rangeNm: 65,
            srcType: 'flight',
            lv: 3,
            isRadarContact: false,
            isSilentSpotter: false,
            isShadowing: true
          };
        } else {
          const consider = (name, lat, lon, rangeNm, srcType, reconPower = 12, radarNm = 0, isSilentSpotter = false) => {
            const effRange = Math.max(rangeNm, radarNm);
            if (effRange <= 0) return;
            const d = calcNauticalMiles(lat, lon, ef.lat, ef.lon);
            if (d > effRange) return;

            const isRadarContact = radarNm > 0 && d <= radarNm && (phase === 'night' || d > rangeNm);
            const chance = prevVisible ? 0.90 : calcDetectionChance(d, effRange, srcType, phase, reconPower, isRadarContact);
            if (Math.random() > chance) return;

            let lv = computeDetailLevel(d, effRange, srcType, phase, isRadarContact);
            if (isSilentSpotter && lv > 2) lv = 2;

            if (!bestSpotter || lv > bestSpotter.lv || (lv === bestSpotter.lv && !isSilentSpotter && bestSpotter.isSilentSpotter) || (lv === bestSpotter.lv && d < bestSpotter.dist)) {
              bestSpotter = { name, dist: d, rangeNm: effRange, srcType, lv, isRadarContact, isSilentSpotter, isShadowing: false };
            }
          };

          fBases.forEach((b) => consider(b.short, b.lat, b.lon, getEffectiveReconRange('base', b, phase), 'base', 14, 0, false));
          fFleets.forEach((fl) => {
            const sum = global.SolomonShips?.summarizeFleetShips(fl);
            const radarNm = sum?.maxRadarNm || 0;
            const nightMul = phase === 'night' ? (fl.owner === 'JP' ? 0.42 : 0.30) : phase === 'twilight' ? (fl.owner === 'JP' ? 0.72 : 0.65) : 1.0;
            const visualNm = Math.max(fl.owner === 'JP' ? 34 : 26, Math.round((fl.reconNm || 90) * nightMul));
            const isSilent = fl.radioSilence !== false;
            consider(fl.short, fl.lat, fl.lon, visualNm, 'fleet', 12, radarNm, isSilent);
          });
          const flightRadius = phase === 'night' ? 18 : 65;
          fFlights.forEach((af) => {
            const rp = airApi?.getFlightReconPower ? airApi.getFlightReconPower(af) : 12;
            consider(af.shortName || af.name, af.lat, af.lon, flightRadius, 'flight', rp, 0, false);
          });
        }

        if (bestSpotter) {
          const res = registerFleetSighting(
            observer, ef, bestSpotter.name, bestSpotter.dist, bestSpotter.rangeNm, bestSpotter.srcType, turn, phase,
            bestSpotter.isRadarContact, bestSpotter.isSilentSpotter, bestSpotter.isShadowing
          );
          if (res.isNewDiscovery) {
            events.push({
              type: 'discovered',
              observer,
              targetFleet: ef,
              spotterName: bestSpotter.name,
              distanceNm: Math.round(bestSpotter.dist),
              detailLevel: res.detailLevel,
              isRadar: bestSpotter.isRadarContact,
              isSilentSpotter: bestSpotter.isSilentSpotter
            });
          } else if (res.isUpgraded) {
            events.push({
              type: 'upgraded',
              observer,
              targetFleet: ef,
              spotterName: bestSpotter.name,
              distanceNm: Math.round(bestSpotter.dist),
              detailLevel: res.detailLevel,
              isRadar: false,
              isSilentSpotter: bestSpotter.isSilentSpotter
            });
          }
        } else {
          if (prevVisible) {
            intel.visible = false;
            intel.unreportedSilentSighting = false;
            ef.knownBy[observer] = false;
            events.push({
              type: 'lost',
              observer,
              targetFleet: ef,
              lastLat: intel.lastLat,
              lastLon: intel.lastLon,
              headingText: intel.headingText
            });
          } else {
            intel.visible = false;
            intel.unreportedSilentSighting = false;
          }
        }
      });
    });
    return events;
  }

  function calcFleetRouteStats(fleet, waypointsOverride) {
    const wps = waypointsOverride !== undefined ? waypointsOverride : (fleet?.waypoints || []);
    if (!fleet || !wps.length) return { nm: 0, hours: 0, fuelCost: 0, outOfFuel: false };
    const { speedKt, fuelPerHour } = getFleetMovementSpec(fleet);
    const nm = calcSeaRouteNm(fleet.lat, fleet.lon, wps);
    const rawHours = nm / Math.max(1, speedKt);
    const fuelCost = Math.round(rawHours * fuelPerHour);
    return { nm, hours: nm > 0 ? Math.max(0.1, Number(rawHours.toFixed(1))) : 0, fuelCost, outOfFuel: fuelCost > fleet.fuel };
  }

  global.SolomonLogistics = {
    AIRBASE_TYPES, bases, getBaseById: (id) => bases.find((b) => b.id === id),
    getBaseAirSpec, checkWatchtowerDetections, createInitialFleets, spawnReinforcementFleets,
    ensureFleetIntel, getDetailLevelLabel, evaluateSigintInterceptions,
    getFleetMovementSpec, getTurnInfo, getEffectiveReconRange, evaluateReconVisibility, calcFleetRouteStats,
    ownerLabel: (o) => o === 'JP' ? '日本軍' : o === 'US' ? '米軍' : '未占領／中立',
    ownerColor: (o) => o === 'JP' ? '#ff6b6b' : o === 'US' ? '#5ca8ff' : '#93a8bd',
    calcNauticalMiles, calcSeaRouteNm, calcBearingDeg, bearingToCompass
  };
})(window);