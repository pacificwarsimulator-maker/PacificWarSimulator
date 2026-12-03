(function(global) {
  function calcNauticalMiles(lat1, lon1, lat2, lon2) {
    const r = Math.PI / 180;
    const dLat = (lat2 - lat1) * r;
    const dLon = (lon2 - lon1) * r;
    const h = Math.sin(dLat * 0.5) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon * 0.5) ** 2;
    const c = Math.min(1, Math.max(0, h));
    return 3440.065 * 2 * Math.atan2(Math.sqrt(c), Math.sqrt(1 - c));
  }

  function calcSeaRouteNm(startLat, startLon, waypoints, endLat, endLon) {
    const pts = [[startLat, startLon], ...(waypoints || [])];
    if (typeof endLat === 'number' && typeof endLon === 'number') pts.push([endLat, endLon]);
    let total = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      total += calcNauticalMiles(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
    }
    return Math.round(total);
  }

  // 航空・監視施設種別マスター
  const AIRBASE_TYPES = {
    airfield: {
      key: 'airfield',
      label: '飛行場',
      shortIcon: '✈',
      rangePerLv: 85,
      ringLabel: '航空行動圏',
      ringStroke: 'rgba(255, 224, 130, 0.30)',
      ringFill: 'rgba(255, 224, 130, 0.04)',
      ringText: 'rgba(255, 224, 130, 0.85)',
      ringDash: [6, 4],
      canLaunch: true,
      summary: '全機種運用可（Lv3以上で大型機解禁）・攻撃隊発進/補給/退避受入'
    },
    seaplane: {
      key: 'seaplane',
      label: '水上機基地',
      shortIcon: '🌊',
      rangePerLv: 110,
      ringLabel: '水上機哨戒圏',
      ringStroke: 'rgba(77, 208, 225, 0.34)',
      ringFill: 'rgba(77, 208, 225, 0.04)',
      ringText: 'rgba(128, 222, 234, 0.88)',
      ringDash: [6, 4],
      canLaunch: true,
      summary: '水上機・飛行艇専用・広域/夜間索敵ボーナス・滑走路破壊無効'
    },
    emergency: {
      key: 'emergency',
      label: '不時着場',
      shortIcon: '✚',
      rangePerLv: 60,
      ringLabel: '不時着回収圏',
      ringStroke: 'rgba(129, 199, 132, 0.34)',
      ringFill: 'rgba(129, 199, 132, 0.04)',
      ringText: 'rgba(165, 214, 167, 0.88)',
      ringDash: [3, 4],
      canLaunch: false,
      summary: '攻撃発進不可・圏内で燃料切れ/被弾帰還中の味方機を回収し全損防止'
    },
    watchtower: {
      key: 'watchtower',
      label: '監視哨',
      shortIcon: '👁',
      rangePerLv: 18,
      ringLabel: '早期警戒監視圏',
      ringStroke: 'rgba(186, 104, 200, 0.36)',
      ringFill: 'rgba(186, 104, 200, 0.04)',
      ringText: 'rgba(206, 147, 216, 0.88)',
      ringDash: [2, 4],
      canLaunch: false,
      summary: '航空機発着不可・付近を通過する敵機/敵艦を探知し司令部へ即時通報'
    }
  };

  // [id, name, short, owner, lat, lon, labelSide, fuel, supply, airType, airbaseLv, maxAirType, maxAirbaseLv, portLv, note, routeTargets]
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

  const bases = BASE_ROWS.map(([id, name, short, owner, lat, lon, labelSide, fuel, supply, airType, airbaseLv, maxAirType, maxAirbaseLv, portLv, note, routeTargets]) => ({
    id, name, short, owner, lat, lon, labelSide, fuel, supply,
    airType, airbaseLv, maxAirType, maxAirbaseLv, portLv, note,
    knownBy: { JP: true, US: true },
    routes: routeTargets.map(([to, waypoints]) => {
      const dst = baseCoordMap.get(to);
      return { to, waypoints, nm: dst ? calcSeaRouteNm(lat, lon, waypoints, dst[0], dst[1]) : 0 };
    })
  }));

  function getBaseAirSpec(base) {
    if (!base) return null;
    const curSpec = AIRBASE_TYPES[base.airType] || AIRBASE_TYPES.airfield;
    const maxSpec = AIRBASE_TYPES[base.maxAirType] || curSpec;
    const lv = Math.max(0, base.airbaseLv || 0);
    const maxLv = Math.max(lv, base.maxAirbaseLv || 0);
    const rangeNm = lv > 0 ? lv * curSpec.rangePerLv : 0;
    const isHeavyCapable = base.airType === 'airfield' && lv >= 3;
    const hasExpansion = lv < maxLv || base.airType !== base.maxAirType;
    const expansionLabel = hasExpansion ? `${maxSpec.label} Lv${maxLv}まで` : '最大拡張済';
    return {
      ...curSpec,
      lv,
      maxLv,
      rangeNm,
      isHeavyCapable,
      hasExpansion,
      expansionLabel,
      statusText: lv > 0 ? `${curSpec.label} Lv${lv}` : `未設営（予定: ${curSpec.label}）`
    };
  }

  function checkWatchtowerDetections(airFlights, baseList = bases) {
    const reports = [];
    const watchtowers = (baseList || []).filter(
      (b) => b.airType === 'watchtower' && b.airbaseLv > 0 && (b.owner === 'JP' || b.owner === 'US')
    );
    (airFlights || []).forEach((flight) => {
      watchtowers.forEach((wt) => {
        if (wt.owner === flight.owner) return;
        const spec = getBaseAirSpec(wt);
        const dist = calcNauticalMiles(wt.lat, wt.lon, flight.lat, flight.lon);
        if (dist <= spec.rangeNm) {
          reports.push({
            watchtowerId: wt.id,
            watchtowerName: wt.name,
            reporterOwner: wt.owner,
            targetName: flight.name || '敵編隊',
            distanceNm: Math.round(dist)
          });
        }
      });
    });
    return reports;
  }

  // 艦隊の3段階速力仕様（eco: 経済航行 / cruise: 通常航行 / max: 最大船速）
  function getFleetMovementSpec(fleet) {
    const shipApi = global.SolomonShips;
    const summary = shipApi ? shipApi.summarizeFleetShips(fleet) : null;
    const ecoKt = summary ? summary.ecoKt : 15;
    const cruiseKt = summary ? summary.cruiseKt : 20;
    const maxKt = summary ? summary.maxKt : 26;
    const mode = fleet?.speedMode === 'eco' ? 'eco' : fleet?.speedMode === 'max' ? 'max' : 'cruise';

    const speedKt = mode === 'eco' ? ecoKt : mode === 'max' ? maxKt : cruiseKt;
    const baseFuel = fleet?.baseFuelPerHour || 18;
    const mul = mode === 'eco' ? (fleet?.ecoFuelMultiplier || 0.55) : mode === 'max' ? (fleet?.maxFuelMultiplier || 1.8) : 1.0;
    const fuelPerHour = baseFuel * mul;
    const modeLabel = mode === 'eco' ? '経済航行' : mode === 'max' ? '最大船速' : '通常航行';

    return { mode, speedKt, ecoKt, cruiseKt, maxKt, fuelPerHour, modeLabel, summary };
  }

  function cloneFleetDef(def, maxShips) {
    return {
      ...def,
      maxShips,
      knownBy: { JP: Boolean(def.knownBy?.JP), US: Boolean(def.knownBy?.US) },
      ships: (def.ships || []).map((sh) => ({
        ...sh,
        mods: [...(sh.mods || [])],
        parts: (sh.parts || []).map((p) => ({ ...p }))
      })),
      waypoints: [],
      collisionIsland: null
    };
  }

  function createInitialFleets(eraYear = 1942) {
    const shipApi = global.SolomonShips;
    const defs = shipApi?.INITIAL_FLEET_DEFS || [];
    const maxShips = shipApi?.FLEET_SIZE_RULES?.eraLimits?.[eraYear] || shipApi?.FLEET_SIZE_RULES?.defaultMaxShips || 20;
    return defs
      .filter((f) => (f.spawnTurn || 1) <= 1)
      .map((f) => cloneFleetDef(f, maxShips));
  }

  // 指定ターンに出現する増援艦隊を生成
  function spawnReinforcementFleets(turn, existingFleets = [], eraYear = 1942) {
    const shipApi = global.SolomonShips;
    const defs = shipApi?.INITIAL_FLEET_DEFS || [];
    const maxShips = shipApi?.FLEET_SIZE_RULES?.eraLimits?.[eraYear] || shipApi?.FLEET_SIZE_RULES?.defaultMaxShips || 20;
    const existingIds = new Set((existingFleets || []).map((f) => f.id));
    return defs
      .filter((f) => (f.spawnTurn || 1) === turn && !existingIds.has(f.id))
      .map((f) => cloneFleetDef(f, maxShips));
  }

  function getTurnInfo(turn) {
    const safeTurn = Math.max(1, Math.min(72, Math.floor(turn || 1)));
    const totalHours = 6 + (safeTurn - 1);
    const dayNum = 24 + Math.floor(totalHours / 24);
    const hour = totalHours % 24;
    const dateText = `8/${dayNum} ${String(hour).padStart(2, '0')}:00`;

    if (hour === 5 || hour === 18) {
      return { turn: safeTurn, maxTurn: 72, dateText, hour, phase: 'twilight', phaseLabel: hour === 5 ? '黎明' : '薄暮', phaseIcon: '🌅' };
    }
    if (hour >= 19 || hour <= 4) {
      return { turn: safeTurn, maxTurn: 72, dateText, hour, phase: 'night', phaseLabel: '夜間', phaseIcon: '🌙' };
    }
    return { turn: safeTurn, maxTurn: 72, dateText, hour, phase: 'day', phaseLabel: '昼間', phaseIcon: '☀' };
  }

  function getEffectiveReconRange(sourceType, unit, phase = 'day') {
    const nightMul = phase === 'night' ? 0.30 : phase === 'twilight' ? 0.65 : 1.0;
    if (sourceType === 'fleet') {
      const baseRecon = unit?.reconNm || 90;
      return Math.max(28, Math.round(baseRecon * nightMul));
    }
    const spec = getBaseAirSpec(unit);
    if (!spec || spec.rangeNm <= 0) return 0;
    if (unit.airType === 'watchtower') return spec.rangeNm;
    const airMul = unit.airType === 'seaplane' && phase === 'night' ? 0.50 : nightMul;
    return Math.round(spec.rangeNm * airMul);
  }

  function evaluateReconVisibility(fleets, baseList = bases, phase = 'day') {
    const discoveries = [];
    const sides = ['JP', 'US'];

    sides.forEach((observer) => {
      const enemy = observer === 'JP' ? 'US' : 'JP';
      const friendlyBases = (baseList || []).filter((b) => b.owner === observer);
      const friendlyFleets = (fleets || []).filter((f) => f.owner === observer);
      const enemyFleets = (fleets || []).filter((f) => f.owner === enemy);

      enemyFleets.forEach((ef) => {
        if (!ef.knownBy) ef.knownBy = { JP: ef.owner === 'JP', US: ef.owner === 'US' };
        let spotterName = null;
        let spotDist = Infinity;

        friendlyBases.forEach((fb) => {
          const r = getEffectiveReconRange('base', fb, phase);
          if (r <= 0) return;
          const d = calcNauticalMiles(fb.lat, fb.lon, ef.lat, ef.lon);
          if (d <= r && d < spotDist) { spotDist = d; spotterName = fb.short; }
        });

        friendlyFleets.forEach((ff) => {
          const r = getEffectiveReconRange('fleet', ff, phase);
          if (r <= 0) return;
          const d = calcNauticalMiles(ff.lat, ff.lon, ef.lat, ef.lon);
          if (d <= r && d < spotDist) { spotDist = d; spotterName = ff.short; }
        });

        if (spotterName && !ef.knownBy[observer]) {
          ef.knownBy[observer] = true;
          discoveries.push({
            observer,
            targetFleet: ef,
            spotterName,
            distanceNm: Math.round(spotDist)
          });
        }
      });
    });

    return discoveries;
  }

  function calcFleetRouteStats(fleet, waypointsOverride) {
    const wps = waypointsOverride !== undefined ? waypointsOverride : (fleet?.waypoints || []);
    if (!fleet || wps.length === 0) return { nm: 0, hours: 0, fuelCost: 0, outOfFuel: false };
    const { speedKt, fuelPerHour } = getFleetMovementSpec(fleet);
    const nm = calcSeaRouteNm(fleet.lat, fleet.lon, wps);
    const rawHours = nm / Math.max(1, speedKt);
    const hours = nm > 0 ? Math.max(0.1, Number(rawHours.toFixed(1))) : 0;
    const fuelCost = Math.round(rawHours * fuelPerHour);
    return { nm, hours, fuelCost, outOfFuel: fuelCost > fleet.fuel };
  }

  global.SolomonLogistics = {
    AIRBASE_TYPES,
    bases,
    getBaseById: (id) => bases.find((b) => b.id === id),
    getBaseAirSpec,
    checkWatchtowerDetections,
    createInitialFleets,
    spawnReinforcementFleets,
    getFleetMovementSpec,
    getTurnInfo,
    getEffectiveReconRange,
    evaluateReconVisibility,
    calcFleetRouteStats,
    ownerLabel: (o) => o === 'JP' ? '日本軍' : o === 'US' ? '米軍' : '未占領／中立',
    ownerColor: (o) => o === 'JP' ? '#ff6b6b' : o === 'US' ? '#5ca8ff' : '#93a8bd',
    calcNauticalMiles,
    calcSeaRouteNm
  };
})(window);