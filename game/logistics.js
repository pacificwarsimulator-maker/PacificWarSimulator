(function(global) {
  const RAD = Math.PI / 180;
  function calcNauticalMiles(lat1, lon1, lat2, lon2) {
    const dLat = (lat2 - lat1) * RAD, dLon = (lon2 - lon1) * RAD;
    const h = Math.sin(dLat * 0.5) ** 2 + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(dLon * 0.5) ** 2;
    return 3440.065 * 2 * Math.atan2(Math.sqrt(Math.min(1, Math.max(0, h))), Math.sqrt(Math.max(0, 1 - h)));
  }

  function calcDestinationPoint(lat, lon, bearingDeg, distNm) {
    const brng = ((Number(bearingDeg) % 360) + 360) % 360 * RAD, angDist = Math.max(0, Number(distNm) || 0) / 3440.065;
    const lat1 = lat * RAD, lon1 = lon * RAD;
    const lat2 = Math.asin(Math.sin(lat1) * Math.cos(angDist) + Math.cos(lat1) * Math.sin(angDist) * Math.cos(brng));
    const lon2 = lon1 + Math.atan2(Math.sin(brng) * Math.sin(angDist) * Math.cos(lat1), Math.cos(angDist) - Math.sin(lat1) * Math.sin(lat2));
    return [Number((lat2 / RAD).toFixed(4)), Number((lon2 / RAD).toFixed(4))];
  }

  function calcPointToSegmentNm(pLat, pLon, aLat, aLon, bLat, bLon) {
    if (typeof aLat !== 'number' || typeof bLat !== 'number') return calcNauticalMiles(pLat, pLon, bLat ?? aLat, bLon ?? aLon);
    const cosLat = Math.cos(((aLat + bLat) * 0.5) * RAD);
    const ax = aLon * cosLat, ay = aLat, dx = bLon * cosLat - ax, dy = bLat - ay, lenSq = dx * dx + dy * dy;
    const t = lenSq > 1e-12 ? Math.max(0, Math.min(1, ((pLon * cosLat - ax) * dx + (pLat - ay) * dy) / lenSq)) : 0;
    return calcNauticalMiles(pLat, pLon, aLat + t * (bLat - aLat), aLon + t * (bLon - aLon));
  }

  function calcSeaRouteNm(startLat, startLon, waypoints, endLat, endLon) {
    const pts = [[startLat, startLon], ...(waypoints || []), ...(typeof endLat === 'number' && typeof endLon === 'number' ? [[endLat, endLon]] : [])];
    let total = 0;
    for (let i = 0; i < pts.length - 1; i++) total += calcNauticalMiles(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
    return Math.round(total);
  }

  function calcBearingDeg(lat1, lon1, lat2, lon2) {
    const dLon = (lon2 - lon1) * RAD, y = Math.sin(dLon) * Math.cos(lat2 * RAD);
    const x = Math.cos(lat1 * RAD) * Math.sin(lat2 * RAD) - Math.sin(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.cos(dLon);
    return (Math.atan2(y, x) / RAD + 360) % 360;
  }

  const bearingToCompass = (deg) => ['北', '北東', '東', '南東', '南', '南西', '西', '北西'][Math.round(((deg % 360) + 360) % 360 / 45) % 8];

  const SUPPLY_TYPES = [
    { key: 'fuel', label: '燃料', icon: '⛽' },
    { key: 'ammo', label: '弾薬', icon: '💣' },
    { key: 'food', label: '糧食', icon: '🍚' },
    { key: 'water', label: '真水', icon: '💧' },
    { key: 'cement', label: 'セメント', icon: '🧱' }
  ];

  const WATER_SOURCES = {
    river:  { key: 'river', label: '河川あり（人員水自給）', dailyWaterUse: 0 },
    spring: { key: 'spring', label: '湧水・雨水貯留', dailyWaterUse: 25 },
    none:   { key: 'none', label: '水源なし（環礁・要給水）', dailyWaterUse: 65 }
  };

  const AIRBASE_TYPES = {
    airfield:   { key: 'airfield', label: '飛行場', shortIcon: '✈', rangePerLv: 85, ringLabel: '航空行動圏', ringStroke: 'rgba(255,224,130,0.30)', ringFill: 'rgba(255,224,130,0.04)', ringText: 'rgba(255,224,130,0.85)', ringDash: [6, 4], canLaunch: true, summary: '全機種運用可（Lv3以上で大型機解禁）・攻撃隊発進/補給/退避受入' },
    seaplane:   { key: 'seaplane', label: '水上機基地', shortIcon: '🌊', rangePerLv: 110, ringLabel: '水上機哨戒圏', ringStroke: 'rgba(77,208,225,0.34)', ringFill: 'rgba(77,208,225,0.04)', ringText: 'rgba(128,222,234,0.88)', ringDash: [6, 4], canLaunch: true, summary: '水上機・飛行艇専用・広域哨戒・滑走路破壊無効' },
    emergency:  { key: 'emergency', label: '不時着場', shortIcon: '✚', rangePerLv: 60, ringLabel: '不時着回収圏', ringStroke: 'rgba(129,199,132,0.34)', ringFill: 'rgba(129,199,132,0.04)', ringText: 'rgba(165,214,167,0.88)', ringDash: [3, 4], canLaunch: false, summary: '攻撃発進不可・圏内で燃料切れ/被弾帰還中の味方機を回収し全損防止' },
    watchtower: { key: 'watchtower', label: '監視哨', shortIcon: '👁', rangePerLv: 18, ringLabel: '早期警戒監視圏', ringStroke: 'rgba(186,104,200,0.36)', ringFill: 'rgba(186,104,200,0.04)', ringText: 'rgba(206,147,216,0.88)', ringDash: [2, 4], canLaunch: false, summary: '航空機発着不可・付近を通過する敵機/敵艦を探知し司令部へ即時通報' }
  };

  // [id, name, short, owner, lat, lon, labelSide, waterSource, stocks:{fuel,ammo,food,water,cement}, airType, airbaseLv, maxAirType, maxAirbaseLv, portLv, note, routeTargets]
  const BASE_ROWS = [
    ['rabaul', 'ラバウル航空基地', 'ラバウル', 'JP', -4.20, 152.17, 'right', 'river', { fuel: 5000, ammo: 4500, food: 4000, water: 3500, cement: 2500 }, 'airfield', 5, 'airfield', 5, 5, 'ニューブリテン島北東端シンプソン湾の南東方面最大航空・補給要塞（一式陸攻・二式大艇運用可）', [['buin_shortland', [[-4.28, 152.26], [-4.42, 152.48], [-5.05, 153.05], [-5.82, 154.08], [-6.55, 154.95]]]]],
    ['buin_shortland', 'ショートランド泊地', 'ショートランド', 'JP', -6.85, 155.78, 'right', 'river', { fuel: 2400, ammo: 2000, food: 1800, water: 1600, cement: 800 }, 'seaplane', 2, 'airfield', 4, 4, 'ブーゲンビル南端〜ショートランド諸島の前進泊地・水上機基地（戦略マップで飛行場拡張可）', [['rabaul', [[-6.55, 154.95], [-5.82, 154.08], [-5.05, 153.05], [-4.42, 152.48], [-4.28, 152.26]]], ['new_georgia', [[-7.28, 156.20], [-7.82, 156.68], [-8.38, 157.05]]], ['santa_isabel', [[-7.12, 156.78], [-7.35, 157.88], [-7.75, 158.65]]]]],
    ['santa_isabel', 'レカタ水上機基地', 'レカタ', 'JP', -7.95, 158.92, 'right', 'river', { fuel: 280, ammo: 180, food: 220, water: 350, cement: 60 }, 'seaplane', 1, 'seaplane', 2, 1, 'サンタイサベル島北東岸レカタ湾の設営直後の水上機前線基地（山岳地形のため飛行場化は不可）', [['buin_shortland', [[-7.75, 158.65], [-7.35, 157.88], [-7.12, 156.78]]], ['new_georgia', [[-7.42, 158.35], [-7.28, 157.92], [-7.82, 157.48], [-8.36, 157.08]]], ['tulagi', [[-8.38, 159.52], [-8.86, 159.88], [-9.08, 159.92]]]]],
    ['new_georgia', 'ムンダ監視哨', 'ムンダ', 'JP', -8.33, 157.26, 'left', 'river', { fuel: 120, ammo: 80, food: 150, water: 250, cement: 50 }, 'watchtower', 1, 'airfield', 4, 1, 'ニュージョージア島南西端の見張所（航空機発着不可・通過敵機を通報／戦略マップで飛行場建設可）', [['buin_shortland', [[-8.38, 157.05], [-7.82, 156.68], [-7.28, 156.20]]], ['santa_isabel', [[-8.36, 157.08], [-7.82, 157.48], [-7.28, 157.92], [-7.42, 158.35]]], ['guadalcanal', [[-8.92, 158.25], [-9.20, 159.18]]]]],
    ['tulagi', 'ツラギ水上機基地', 'ツラギ', 'US', -9.10, 160.15, 'right', 'spring', { fuel: 900, ammo: 750, food: 600, water: 450, cement: 200 }, 'seaplane', 2, 'seaplane', 2, 3, 'フロリダ諸島南岸・鉄底海峡北側の泊地・カタリナ飛行艇哨戒拠点', [['santa_isabel', [[-9.08, 159.92], [-8.86, 159.88], [-8.38, 159.52]]], ['guadalcanal', [[-9.26, 160.06]]]]],
    ['guadalcanal', 'ヘンダーソン飛行場', 'ヘンダーソン', 'US', -9.43, 160.05, 'left', 'river', { fuel: 1500, ammo: 1100, food: 950, water: 1200, cement: 350 }, 'airfield', 2, 'airfield', 4, 2, 'ルンガ岬の最重要飛行場（8/24時点は小型機のみ運用可・Lv3以上でB-17解禁）', [['new_georgia', [[-9.20, 159.18], [-8.92, 158.25]]], ['tulagi', [[-9.26, 160.06]]], ['san_cristobal', [[-9.36, 160.42], [-9.65, 161.08]]], ['espiritu_santo', [[-11.35, 162.85], [-13.45, 164.95]]]]],
    ['san_cristobal', 'サンクリストバル', 'サンクリストバル', 'NEUTRAL', -10.45, 161.92, 'right', 'spring', { fuel: 0, ammo: 0, food: 0, water: 0, cement: 0 }, 'emergency', 0, 'emergency', 2, 1, 'ソロモン諸島南東端（8/24時点は未設営・戦略マップで不時着場Lv2まで整備可）', [['guadalcanal', [[-9.65, 161.08], [-9.36, 160.42]]], ['espiritu_santo', [[-12.15, 163.65], [-13.85, 165.35]]]]],
    ['espiritu_santo', 'エスピリトゥサント（ルガンビル）', 'エスピリトゥサント', 'US', -15.52, 167.18, 'left', 'river', { fuel: 4800, ammo: 4500, food: 4500, water: 4000, cement: 3000 }, 'airfield', 4, 'airfield', 5, 4, 'ニューヘブリディーズ諸島・連合軍の後方一大航空補給拠点（B-17重爆撃機運用可）', [['guadalcanal', [[-13.45, 164.95], [-11.35, 162.85]]], ['san_cristobal', [[-13.85, 165.35], [-12.15, 163.65]]]]]
  ];

  const baseCoordMap = new Map(BASE_ROWS.map((r) => [r[0], [r[4], r[5]]]));
  const bases = BASE_ROWS.map(([id, name, short, owner, lat, lon, labelSide, waterSource, stocks, airType, airbaseLv, maxAirType, maxAirbaseLv, portLv, note, routeTargets]) => {
    const b = {
      id, name, short, owner, lat, lon, labelSide, waterSource: waterSource || 'river',
      fuel: stocks.fuel || 0, ammo: stocks.ammo || 0, food: stocks.food || 0, water: stocks.water || 0, cement: stocks.cement || 0,
      airType, airbaseLv, maxAirType, maxAirbaseLv, portLv, note, knownBy: { JP: true, US: true },
      routes: routeTargets.map(([to, waypoints]) => { const dst = baseCoordMap.get(to); return { to, waypoints, nm: dst ? calcSeaRouteNm(lat, lon, waypoints, dst[0], dst[1]) : 0 }; })
    };
    global.SolomonAircraft?.initBaseAirUnits(b);
    return b;
  });

  function getBaseAirSpec(base) {
    if (!base) return null;
    const cur = AIRBASE_TYPES[base.airType] || AIRBASE_TYPES.airfield, max = AIRBASE_TYPES[base.maxAirType] || cur;
    const lv = Math.max(0, base.airbaseLv || 0), maxLv = Math.max(lv, base.maxAirbaseLv || 0), hasExpansion = lv < maxLv || base.airType !== base.maxAirType;
    return { ...cur, lv, maxLv, rangeNm: lv > 0 ? lv * cur.rangePerLv : 0, isHeavyCapable: base.airType === 'airfield' && lv >= 3, hasExpansion, expansionLabel: hasExpansion ? `${max.label} Lv${maxLv}まで` : '最大拡張済', statusText: lv > 0 ? `${cur.label} Lv${lv}` : `未設営（予定: ${cur.label}）` };
  }

  function processDailyBaseLogistics(baseList = bases, playerSide = 'JP') {
    const logs = [];
    (baseList || []).forEach((b) => {
      if (b.owner !== 'JP' && b.owner !== 'US') return;
      const airCount = Object.values(b.airUnits || {}).reduce((a, c) => a + c, 0);
      const dailyFood = Math.max(10, (b.portLv || 1) * 18 + (b.airbaseLv || 0) * 22 + Math.round(airCount * 1.2));
      const ws = WATER_SOURCES[b.waterSource] || WATER_SOURCES.river;
      const dailyWater = ws.dailyWaterUse + (b.waterSource === 'none' ? Math.round(airCount * 0.8) : 0);

      b.food = Math.max(0, (b.food || 0) - dailyFood);
      if (dailyWater > 0) b.water = Math.max(0, (b.water || 0) - dailyWater);

      if (b.owner === playerSide) {
        if (b.food <= 0) logs.push(`🍚【糧食欠乏】${b.name}の糧食が底をつきました！駐留部隊の士気・航空整備効率が50%に低下します。`);
        else if (b.food < dailyFood * 2) logs.push(`⚠【糧食逼迫】${b.name}の糧食残量が残りわずかです（残${b.food}）。`);
        if (dailyWater > 0 && b.water <= 0) logs.push(`💧【真水欠乏】${b.name}の真水が枯渇しました！早急な給水輸送が必要です。`);
      }
    });
    return logs;
  }

  function findNearbyFriendlyBase(fleet, maxNm = 15, baseList = bases) {
    if (!fleet) return null;
    return (baseList || [])
      .filter((b) => b.owner === fleet.owner)
      .map((b) => ({ base: b, nm: calcNauticalMiles(fleet.lat, fleet.lon, b.lat, b.lon) }))
      .filter((x) => x.nm <= maxNm)
      .sort((a, b) => a.nm - b.nm)[0] || null;
  }

  function resupplyFleetAtBase(fleet, base, turn = 1) {
    if (!fleet || !base || fleet.owner !== base.owner) return { ok: false, reason: '補給可能な自軍拠点がありません。' };
    if (fleet.portOpDoneTurn === turn) return { ok: false, reason: 'このターンはすでに泊地作業（補給・揚陸）を実施済みです（次ターン再実行可）。' };
    const shipCount = (fleet.ships || []).filter((s) => !s.sunk).length;
    if (!shipCount) return { ok: false, reason: '艦隊に艦艇が存在しません。' };

    const curAmmoPct = fleet.ammoPct ?? 100;
    const curWaterPct = fleet.waterPct ?? 100;
    const needFuel = Math.max(0, Math.ceil((fleet.maxFuel || 1000) - (fleet.fuel || 0)));
    const needAmmo = curAmmoPct < 100 ? Math.max(1, Math.ceil(((100 - curAmmoPct) / 100) * shipCount * 22)) : 0;
    const needWater = curWaterPct < 100 ? Math.max(1, Math.ceil(((100 - curWaterPct) / 100) * shipCount * 16)) : 0;
    const needFood = Math.max(5, Math.round(shipCount * 4));

    if (needFuel === 0 && needAmmo === 0 && needWater === 0) {
      return { ok: false, reason: `${fleet.short}はすでに燃料・弾薬・缶水ともに満タンです。` };
    }

    const gotFuel = Math.min(base.fuel || 0, needFuel);
    const gotAmmo = Math.min(base.ammo || 0, needAmmo);
    const gotWater = Math.min(base.water || 0, needWater);
    const gotFood = Math.min(base.food || 0, needFood);

    if (gotFuel === 0 && gotAmmo === 0 && gotWater === 0) {
      return { ok: false, reason: `${base.short}に補給可能な燃料・弾薬・真水の備蓄がありません。` };
    }

    base.fuel -= gotFuel;
    base.ammo -= gotAmmo;
    base.water -= gotWater;
    base.food -= gotFood;

    fleet.fuel = Math.min(fleet.maxFuel, Math.round((fleet.fuel || 0) + gotFuel));
    if (needAmmo > 0) fleet.ammoPct = gotAmmo >= needAmmo ? 100 : Math.min(100, Math.round(curAmmoPct + (100 - curAmmoPct) * (gotAmmo / needAmmo)));
    if (needWater > 0) fleet.waterPct = gotWater >= needWater ? 100 : Math.min(100, Math.round(curWaterPct + (100 - curWaterPct) * (gotWater / needWater)));
    fleet.portOpDoneTurn = turn;

    return { ok: true, gotFuel, gotAmmo, gotWater, gotFood };
  }

  function unloadFleetCargoToBase(fleet, base, turn = 1) {
    if (!fleet || !base || fleet.owner !== base.owner) return { ok: false, reason: '揚陸可能な自軍拠点がありません。' };
    if (fleet.portOpDoneTurn === turn) return { ok: false, reason: 'このターンはすでに泊地作業（補給・揚陸）を実施済みです（次ターン再実行可）。' };
    const load = fleet.cargoLoad;
    if (!load) return { ok: false, reason: '積載物資がありません。' };
    const totalRemaining = SUPPLY_TYPES.reduce((a, t) => a + (load[t.key] || 0), 0);
    if (totalRemaining <= 0) return { ok: false, reason: '積載物資はすべて揚陸済みです。' };

    const sum = global.SolomonShips?.summarizeFleetShips(fleet);
    const capPerTurn = Math.max(60, (sum?.totalCargo || 10) * 18);
    let remCap = capPerTurn;
    const unloaded = {};

    SUPPLY_TYPES.forEach(({ key }) => {
      if (remCap <= 0 || !(load[key] > 0)) return;
      const take = Math.min(load[key], remCap);
      load[key] -= take;
      base[key] = (base[key] || 0) + take;
      unloaded[key] = take;
      remCap -= take;
    });

    fleet.portOpDoneTurn = turn;
    const summaryText = SUPPLY_TYPES.filter((t) => unloaded[t.key] > 0).map((t) => `${t.label}+${unloaded[t.key]}`).join('・');
    const leftTotal = SUPPLY_TYPES.reduce((a, t) => a + (load[t.key] || 0), 0);
    return { ok: true, unloaded, summaryText, leftTotal };
  }

  function checkWatchtowerDetections(airFlights, baseList = bases) {
    const reports = [], watchtowers = (baseList || []).filter((b) => b.airType === 'watchtower' && b.airbaseLv > 0 && (b.owner === 'JP' || b.owner === 'US'));
    (airFlights || []).forEach((fl) => watchtowers.forEach((wt) => {
      if (wt.owner === fl.owner) return;
      const dist = calcPointToSegmentNm(wt.lat, wt.lon, fl.prevLat, fl.prevLon, fl.lat, fl.lon);
      if (dist <= getBaseAirSpec(wt).rangeNm) reports.push({ watchtowerId: wt.id, watchtowerName: wt.name, reporterOwner: wt.owner, targetName: fl.name || '敵編隊', distanceNm: Math.round(dist), headingText: `${bearingToCompass(calcBearingDeg(wt.lat, wt.lon, fl.targetLat, fl.targetLon))}進中` });
    }));
    return reports;
  }

  function getFleetMovementSpec(fleet) {
    const summary = global.SolomonShips?.summarizeFleetShips(fleet) || null;
    const form = global.SolomonShips?.getFormationSpec ? global.SolomonShips.getFormationSpec(fleet?.formation) : { fuelMul: 1.0, name: '複縦陣' };
    const ecoKt = summary?.ecoKt ?? 15, cruiseKt = summary?.cruiseKt ?? 20, maxKt = summary?.maxKt ?? 26;
    const mode = fleet?.speedMode === 'eco' ? 'eco' : fleet?.speedMode === 'max' ? 'max' : 'cruise';
    const speedKt = mode === 'eco' ? ecoKt : mode === 'max' ? maxKt : cruiseKt;
    const mul = mode === 'eco' ? (fleet?.ecoFuelMultiplier || 0.55) : mode === 'max' ? (fleet?.maxFuelMultiplier || 1.8) : 1.0;
    return { mode, speedKt, ecoKt, cruiseKt, maxKt, summary, formation: form, fuelPerHour: (fleet?.baseFuelPerHour || 18) * mul * (form.fuelMul || 1.0), modeLabel: mode === 'eco' ? '経済航行' : mode === 'max' ? '最大船速' : '通常航行' };
  }

  const getEraMaxShips = (eraYear = 1942) => global.SolomonShips?.FLEET_SIZE_RULES?.eraLimits?.[eraYear] || 20;
  const createEmptyIntel = () => ({ visible: false, everSpotted: false, lastLat: null, lastLon: null, lastTurn: 0, lastDateText: '', headingDeg: null, headingText: '針路不明', estSpeedKt: null, detailLevel: 0, spotterName: '', estimatedCount: 0, estimatedRoles: '', misidentifiedNote: '', unreportedSilentSighting: false });

  function ensureFleetIntel(fleet) {
    if (!fleet) return;
    if (typeof fleet.radioSilence !== 'boolean') fleet.radioSilence = true;
    if (!fleet.formation) fleet.formation = fleet.owner === 'US' && fleet.type === 'CV' ? 'ring' : 'double_column';
    if (typeof fleet.ammoPct !== 'number') fleet.ammoPct = 100;
    if (typeof fleet.waterPct !== 'number') fleet.waterPct = 100;
    if (!fleet.intel) fleet.intel = { JP: createEmptyIntel(), US: createEmptyIntel() };
    ['JP', 'US'].forEach((side) => {
      if (!fleet.intel[side]) fleet.intel[side] = createEmptyIntel();
      if (fleet.owner === side) Object.assign(fleet.intel[side], { visible: true, everSpotted: true, detailLevel: 3 });
    });
    if (!fleet.knownBy) fleet.knownBy = { JP: fleet.owner === 'JP', US: fleet.owner === 'US' };
  }

  const cloneFleetDef = (def, maxShips) => {
    const ships = (def.ships || []).map((sh) => { const c = { ...sh, mods: [...(sh.mods || [])], parts: (sh.parts || []).map((p) => ({ ...p })) }; global.SolomonAircraft?.initShipAirUnits(c); return c; });
    const f = {
      ...def, maxShips, formation: def.formation || 'double_column',
      radioSilence: def.radioSilence !== undefined ? Boolean(def.radioSilence) : true,
      ammoPct: def.ammoPct ?? 100, waterPct: def.waterPct ?? 100,
      cargoLoad: def.cargoLoad ? { ...def.cargoLoad } : null,
      knownBy: { JP: Boolean(def.knownBy?.JP), US: Boolean(def.knownBy?.US) },
      ships, waypoints: [], collisionIsland: null
    };
    ensureFleetIntel(f);
    return f;
  };

  const createInitialFleets = (eraYear = 1942) => (global.SolomonShips?.INITIAL_FLEET_DEFS || []).filter((f) => (f.spawnTurn || 1) <= 1).map((f) => cloneFleetDef(f, getEraMaxShips(eraYear)));
  const spawnReinforcementFleets = (turn, existing = [], eraYear = 1942) => {
    const ids = new Set((existing || []).map((f) => f.id));
    return (global.SolomonShips?.INITIAL_FLEET_DEFS || []).filter((f) => (f.spawnTurn || 1) === turn && !ids.has(f.id)).map((f) => cloneFleetDef(f, getEraMaxShips(eraYear)));
  };

  function getTurnInfo(turn) {
    const safeTurn = Math.max(1, Math.min(72, Math.floor(turn || 1))), totalHours = 6 + (safeTurn - 1), hour = totalHours % 24;
    const dateText = `8/${24 + Math.floor(totalHours / 24)} ${String(hour).padStart(2, '0')}:00`;
    if (hour === 5 || hour === 18) return { turn: safeTurn, maxTurn: 72, dateText, hour, phase: 'twilight', phaseLabel: hour === 5 ? '黎明' : '薄暮', phaseIcon: '🌅' };
    if (hour >= 19 || hour <= 4) return { turn: safeTurn, maxTurn: 72, dateText, hour, phase: 'night', phaseLabel: '夜間', phaseIcon: '🌙' };
    return { turn: safeTurn, maxTurn: 72, dateText, hour, phase: 'day', phaseLabel: '昼間', phaseIcon: '☀' };
  }

  function getFleetSensors(fleet, phase = 'day') {
    const sum = global.SolomonShips?.summarizeFleetShips(fleet), visualNm = phase === 'day' ? 24 : phase === 'twilight' ? 16 : (fleet?.owner === 'JP' ? 13 : 9);
    const surfaceRadarNm = sum?.maxSurfaceRadarNm || 0, airRadarNm = sum?.maxAirRadarNm || 0;
    return { visualNm, surfaceRadarNm, airRadarNm, surfaceEffNm: Math.max(visualNm, surfaceRadarNm), airEffNm: Math.max(visualNm, airRadarNm) };
  }

  function getBaseAutoGuardRange(base, phase = 'day') {
    if (!base || (base.airbaseLv || 0) <= 0) return 0;
    if (base.airType === 'watchtower') return getBaseAirSpec(base).rangeNm;
    const baseGuard = base.airType === 'airfield' ? (32 + base.airbaseLv * 5) : base.airType === 'seaplane' ? (28 + base.airbaseLv * 6) : 20;
    return Math.round(baseGuard * (phase === 'night' ? 0.55 : phase === 'twilight' ? 0.78 : 1.0));
  }

  const getEffectiveReconRange = (sourceType, unit, phase = 'day') => sourceType === 'fleet' ? getFleetSensors(unit, phase).surfaceEffNm : getBaseAutoGuardRange(unit, phase);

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
    const r = distNm / Math.max(1, maxRangeNm), [t3, t2] = sourceType === 'flight' ? [0.48, 0.82] : [0.45, 0.80];
    return r <= t3 ? 3 : r <= t2 ? 2 : 1;
  }

  const getDetailLevelLabel = (lv) => lv >= 3 ? '精密識別（全艦名・損傷判別）' : lv === 2 ? '艦種・規模概算（誤認の可能性あり）' : '艦影/電探反応（艦種・規模不明）';

  function generateEstimatedReport(targetFleet, detailLevel) {
    const sum = global.SolomonShips?.summarizeFleetShips(targetFleet);
    if (!sum) return { count: 0, roles: '不明', note: '' };
    if (detailLevel >= 3) return { count: sum.count, roles: sum.roleSummary, note: '' };
    const roleLabels = { CV: '空母', BB: '戦艦', CA: '重巡', CL: '軽巡', DD: '駆逐', APD: '高速輸送', PB: '哨戒艇', TP: '輸送船' };
    const est = { ...(sum.roleCounts || {}) };
    let note = '遠距離視認のため隻数・艦種に誤差を含む可能性あり';
    if (Math.random() < 0.45) {
      if ((est.CA || 0) >= 2 && !est.CV && Math.random() < 0.5) { est.CA--; est.CV = 1; note = '大型巡洋艦の艦影を空母と誤認している可能性あり'; }
      else if ((est.TP || 0) >= 2 && !est.CV && Math.random() < 0.4) { est.TP--; est.CV = 1; note = '大型輸送船を空母と誤認している可能性あり'; }
      else if ((est.DD || 0) >= 2) est.DD = Math.max(1, est.DD + (Math.random() < 0.6 ? 1 : -1));
    }
    return { count: Object.values(est).reduce((a, b) => a + b, 0), roles: Object.entries(est).filter(([, c]) => c > 0).map(([r, c]) => `${roleLabels[r] || r}${c}`).join('・'), note };
  }

  function registerFleetSighting(observer, targetFleet, spotterName, distNm, maxRangeNm, sourceType, turn, phase, isRadarOnly = false, isSilent = false, isShadowing = false) {
    ensureFleetIntel(targetFleet);
    const intel = targetFleet.intel[observer], wasVis = intel.visible, prevLv = intel.detailLevel;
    let headingDeg = intel.headingDeg;
    if (targetFleet.waypoints?.length) headingDeg = calcBearingDeg(targetFleet.lat, targetFleet.lon, targetFleet.waypoints[0][0], targetFleet.waypoints[0][1]);
    else if (intel.everSpotted && typeof intel.lastLat === 'number' && calcNauticalMiles(intel.lastLat, intel.lastLon, targetFleet.lat, targetFleet.lon) > 1.5) headingDeg = calcBearingDeg(intel.lastLat, intel.lastLon, targetFleet.lat, targetFleet.lon);

    let newLv = isShadowing ? 3 : computeDetailLevel(distNm, maxRangeNm, sourceType, phase, isRadarOnly);
    if (isSilent && newLv > 2) newLv = 2;
    const finalLv = Math.max(wasVis ? prevLv : 1, newLv);

    if (!wasVis || finalLv > prevLv || intel.estimatedCount === 0) {
      const est = generateEstimatedReport(targetFleet, finalLv);
      intel.estimatedCount = est.count; intel.estimatedRoles = est.roles; intel.misidentifiedNote = est.note;
    }

    Object.assign(intel, {
      visible: true, everSpotted: true, lastLat: targetFleet.lat, lastLon: targetFleet.lon, lastTurn: turn, lastDateText: getTurnInfo(turn).dateText,
      headingDeg, headingText: typeof headingDeg === 'number' ? `${bearingToCompass(headingDeg)}進` : '停泊/針路不明',
      estSpeedKt: getFleetMovementSpec(targetFleet).speedKt, detailLevel: finalLv, spotterName, unreportedSilentSighting: Boolean(isSilent)
    });
    targetFleet.knownBy[observer] = true;
    return { isNewDiscovery: !wasVis, isUpgraded: wasVis && finalLv > prevLv, detailLevel: finalLv, isRadarOnly, isSilentSpotter: isSilent };
  }

  function evaluateSigintInterceptions(fleets, baseList = bases, playerSide = 'JP') {
    const reports = [];
    ['JP', 'US'].forEach((observer) => {
      const enemy = observer === 'JP' ? 'US' : 'JP', intelBases = (baseList || []).filter((b) => b.owner === observer && (b.airbaseLv || 0) >= 2);
      (fleets || []).filter((f) => f.owner === enemy && f.radioSilence === false && !f.intel?.[observer]?.visible).forEach((ef) => {
        const hits = intelBases.map((b) => ({ b, d: calcNauticalMiles(b.lat, b.lon, ef.lat, ef.lon) }))
          .filter((x) => x.d <= 360 + (x.b.airbaseLv || 2) * 80 && Math.random() < 0.55)
          .map((x) => `${x.b.short}より${bearingToCompass(calcBearingDeg(x.b.lat, x.b.lon, ef.lat, ef.lon))}方位`);
        if (hits.length && observer === playerSide) reports.push(`📡【通信傍受】${hits.join('・')}に米艦隊の通信電波を傍受${hits.length >= 2 ? '（交差方位測定により概略海域を特定）' : '（単一局傍受のため距離不明）'}！`);
      });
    });
    return reports;
  }

  function evaluateReconVisibility(fleets, baseList = bases, phase = 'day', turn = 1, airFlights = []) {
    const events = [], airApi = global.SolomonAircraft;
    (fleets || []).forEach(ensureFleetIntel);

    ['JP', 'US'].forEach((observer) => {
      const enemy = observer === 'JP' ? 'US' : 'JP';
      const fBases = (baseList || []).filter((b) => b.owner === observer), fFleets = (fleets || []).filter((f) => f.owner === observer), fFlights = (airFlights || []).filter((fl) => fl.owner === observer);

      (fleets || []).filter((f) => f.owner === enemy).forEach((ef) => {
        const intel = ef.intel[observer], prevVis = Boolean(intel.visible);
        let best = null;
        const shadower = fFlights.find((af) => af.status === 'shadowing' && af.targetFleetId === ef.id);
        if (shadower) {
          best = { name: shadower.shortName || shadower.name, dist: 0, rangeNm: 32, srcType: 'flight', lv: 3, isRadar: false, isSilent: false, isShadowing: true };
        } else {
          const consider = (name, lat, lon, visualNm, srcType, rp = 12, surfaceRadarNm = 0, isSilent = false, prevLat = null, prevLon = null) => {
            const effRange = Math.max(visualNm, surfaceRadarNm);
            if (effRange <= 0) return;
            const d = (srcType === 'flight' && typeof prevLat === 'number') ? calcPointToSegmentNm(ef.lat, ef.lon, prevLat, prevLon, lat, lon) : calcNauticalMiles(lat, lon, ef.lat, ef.lon);
            if (d > effRange) return;
            const isRadar = surfaceRadarNm > 0 && d <= surfaceRadarNm && d > visualNm;
            if (Math.random() > (prevVis ? 0.92 : calcDetectionChance(d, effRange, srcType, phase, rp, isRadar))) return;
            let lv = computeDetailLevel(d, effRange, srcType, phase, isRadar);
            if (isSilent && lv > 2) lv = 2;
            if (!best || lv > best.lv || (lv === best.lv && !isSilent && best.isSilent) || (lv === best.lv && d < best.dist)) {
              best = { name, dist: d, rangeNm: effRange, srcType, lv, isRadar, isSilent, isShadowing: false };
            }
          };
          fBases.forEach((b) => consider(b.short, b.lat, b.lon, getBaseAutoGuardRange(b, phase), 'base', 14, 0, false));
          fFleets.forEach((fl) => { const s = getFleetSensors(fl, phase); consider(fl.short, fl.lat, fl.lon, s.visualNm, 'fleet', 12, s.surfaceRadarNm, fl.radioSilence !== false); });
          fFlights.forEach((af) => consider(af.shortName || af.name, af.lat, af.lon, airApi?.getFlightReconWidthNm ? airApi.getFlightReconWidthNm(af, phase) : (phase === 'night' ? 10 : 24), 'flight', airApi?.getFlightReconPower?.(af) || 12, 0, false, af.prevLat, af.prevLon));
        }

        if (best) {
          const res = registerFleetSighting(observer, ef, best.name, best.dist, best.rangeNm, best.srcType, turn, phase, best.isRadar, best.isSilent, best.isShadowing);
          if (res.isNewDiscovery || res.isUpgraded) events.push({ type: res.isNewDiscovery ? 'discovered' : 'upgraded', observer, targetFleet: ef, spotterName: best.name, distanceNm: Math.round(best.dist), detailLevel: res.detailLevel, isRadar: best.isRadar, isSilentSpotter: best.isSilent });
        } else {
          if (prevVis) events.push({ type: 'lost', observer, targetFleet: ef, lastLat: intel.lastLat, lastLon: intel.lastLon, headingText: intel.headingText });
          intel.visible = false; intel.unreportedSilentSighting = false; ef.knownBy[observer] = false;
        }
      });
    });
    return events;
  }

  function calcFleetRouteStats(fleet, waypointsOverride) {
    const wps = waypointsOverride !== undefined ? waypointsOverride : (fleet?.waypoints || []);
    if (!fleet || !wps.length) return { nm: 0, hours: 0, fuelCost: 0, outOfFuel: false };
    const { speedKt, fuelPerHour } = getFleetMovementSpec(fleet), nm = calcSeaRouteNm(fleet.lat, fleet.lon, wps), rawHours = nm / Math.max(1, speedKt), fuelCost = Math.round(rawHours * fuelPerHour);
    return { nm, hours: nm > 0 ? Math.max(0.1, Number(rawHours.toFixed(1))) : 0, fuelCost, outOfFuel: fuelCost > fleet.fuel };
  }

  global.SolomonLogistics = {
    SUPPLY_TYPES, WATER_SOURCES, AIRBASE_TYPES, bases, getBaseById: (id) => bases.find((b) => b.id === id),
    getBaseAirSpec, getBaseAutoGuardRange, getFleetSensors, checkWatchtowerDetections,
    processDailyBaseLogistics, findNearbyFriendlyBase, resupplyFleetAtBase, unloadFleetCargoToBase,
    createInitialFleets, spawnReinforcementFleets,
    ensureFleetIntel, getDetailLevelLabel, evaluateSigintInterceptions, getFleetMovementSpec, getTurnInfo, getEffectiveReconRange, evaluateReconVisibility, calcFleetRouteStats,
    ownerLabel: (o) => o === 'JP' ? '日本軍' : o === 'US' ? '米軍' : '未占領／中立', ownerColor: (o) => o === 'JP' ? '#ff6b6b' : o === 'US' ? '#5ca8ff' : '#93a8bd',
    calcNauticalMiles, calcDestinationPoint, calcPointToSegmentNm, calcSeaRouteNm, calcBearingDeg, bearingToCompass
  };
})(window);