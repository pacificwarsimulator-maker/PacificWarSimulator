(function(global) {
  const RAD = Math.PI / 180;
  function calcNauticalMiles(lat1, lon1, lat2, lon2) {
    const dLat = (lat2 - lat1) * RAD, dLon = (lon2 - lon1) * RAD;
    const h = Math.sin(dLat * 0.5) ** 2 + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(dLon * 0.5) ** 2;
    return 3440.065 * 2 * Math.atan2(Math.sqrt(Math.min(1, Math.max(0, h))), Math.sqrt(Math.max(0, 1 - h)));
  }

  function calcDestinationPoint(lat, lon, bearingDeg, distNm) {
    const brng = (((Number(bearingDeg) % 360) + 360) % 360) * RAD, angDist = Math.max(0, Number(distNm) || 0) / 3440.065;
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

  const bearingToCompass = (deg) => ['北', '北東', '東', '南東', '南', '南西', '西', '北西'][Math.round((((deg % 360) + 360) % 360) / 45) % 8];
  const phaseScale = (phase) => phase === 'night' ? 0.35 : phase === 'twilight' ? 0.70 : 1.0;

  // 11陣営・同盟グループ定義
  const ALL_FACTIONS = ['JP', 'US', 'UK', 'NL', 'AU', 'IT', 'DE', 'CN', 'CCP', 'MAN', 'TH'];
  const FACTION_ALLIANCES = { AXIS: ['JP', 'IT', 'DE', 'MAN', 'TH'], ALLIES: ['US', 'UK', 'NL', 'AU', 'CN', 'CCP'] };
  const isPlayableFaction = (o) => ALL_FACTIONS.includes(o);
  const getAllianceKey = (side = 'JP') => FACTION_ALLIANCES.AXIS.includes(side) ? 'AXIS' : FACTION_ALLIANCES.ALLIES.includes(side) ? 'ALLIES' : 'NEUTRAL';
  const getAlliedOwners = (side = 'JP') => { const ak = getAllianceKey(side); return ak === 'NEUTRAL' ? [] : (FACTION_ALLIANCES[ak] || []).filter((o) => o !== side); };
  const getEnemyOwners = (side = 'JP') => { const ak = getAllianceKey(side); return ak === 'NEUTRAL' ? [] : [...(FACTION_ALLIANCES[ak === 'AXIS' ? 'ALLIES' : 'AXIS'] || [])]; };
  const isAlliedFaction = (a, b) => Boolean(a && b && a !== 'NEUTRAL' && b !== 'NEUTRAL' && getAllianceKey(a) === getAllianceKey(b));
  const isEnemyFaction = (a, b) => Boolean(a && b && a !== 'NEUTRAL' && b !== 'NEUTRAL' && getAllianceKey(a) !== getAllianceKey(b));

  function areFactionsAtWar(sideA, sideB, eraYear = 1942, eraMonth = 8) {
    if (!isEnemyFaction(sideA, sideB)) return false;
    const pair = [sideA, sideB];
    const hasChina = pair.includes('CN') || pair.includes('CCP');
    const hasAxisAsia = pair.includes('JP') || pair.includes('MAN') || pair.includes('TH');
    const hasWesternAllies = pair.includes('US') || pair.includes('UK') || pair.includes('NL') || pair.includes('AU');
    const hasEuropeanAxis = pair.includes('DE') || pair.includes('IT');

    if (hasChina && hasAxisAsia) return eraYear > 1937 || (eraYear === 1937 && eraMonth >= 7);
    if (hasEuropeanAxis && hasWesternAllies) {
      if (pair.includes('US')) return eraYear > 1941 || (eraYear === 1941 && eraMonth >= 12);
      if (pair.includes('IT')) return eraYear > 1940 || (eraYear === 1940 && eraMonth >= 6);
      return eraYear > 1939 || (eraYear === 1939 && eraMonth >= 9);
    }
    if (hasAxisAsia && hasWesternAllies) return eraYear > 1941 || (eraYear === 1941 && eraMonth >= 12);
    return eraYear >= 1941;
  }

  const DEFAULT_WITHDRAWAL_ZONES = [
    { id: 'jp_truk_exit', owner: 'JP', name: 'トラック泊地方面離脱海域', short: 'トラック方面', lat: -3.00, lon: 154.50, radiusNm: 32, targetBaseId: 'truk' },
    { id: 'jp_kavieng_exit', owner: 'JP', name: 'カビエン・アドミラルティ方面離脱海域', short: 'カビエン方面', lat: -2.85, lon: 150.50, radiusNm: 32, targetBaseId: 'kavieng' },
    { id: 'us_efate_exit', owner: 'US', name: 'エファテ・ヌメア方面離脱海域', short: 'エファテ方面', lat: -16.55, lon: 168.00, radiusNm: 35, targetBaseId: 'efate' },
    { id: 'us_coral_west_exit', owner: 'US', name: 'ブリスベン・珊瑚海西方離脱海域', short: '珊瑚海西方', lat: -15.80, lon: 151.00, radiusNm: 35, targetBaseId: 'brisbane' }
  ];

  function findWithdrawalZoneForFleet(fleet, zones = DEFAULT_WITHDRAWAL_ZONES) {
    if (!fleet) return null;
    const zList = Array.isArray(zones) && zones.length ? zones : DEFAULT_WITHDRAWAL_ZONES;
    return zList.filter((z) => z.owner === fleet.owner || isAlliedFaction(z.owner, fleet.owner))
      .map((z) => ({ zone: z, distNm: calcNauticalMiles(fleet.lat, fleet.lon, z.lat, z.lon) }))
      .filter((x) => x.distNm <= (x.zone.radiusNm || 32)).sort((a, b) => a.distNm - b.distNm)[0] || null;
  }

  function withdrawFleetFromTheater(fleet, battleState, zone = null, reasonText = '') {
    if (!fleet || !battleState) return { ok: false, reason: '艦隊または戦場データが見つかりません。' };
    const aliveShips = (fleet.ships || []).filter((sh) => !sh.sunk);
    if (!aliveShips.length) return { ok: false, reason: '稼働艦が存在しないため離脱できません。' };

    const targetZone = zone || findWithdrawalZoneForFleet(fleet, battleState.withdrawalZones)?.zone;
    if (!targetZone && !fleet.withdrawDest) return { ok: false, reason: '自軍の戦域離脱海域（破線サークル内）へ到達していません。' };
    const destLabel = targetZone?.short || fleet.withdrawDest || '後方根拠地';

    const redirectedAir = [];
    if (Array.isArray(battleState.airFlights)) {
      const friendlyAirBases = (battleState.bases || []).filter((b) => (b.owner === fleet.owner || isAlliedFaction(b.owner, fleet.owner)) && (b.airbaseLv || 0) > 0 && (b.runwayDamage || 0) < 85);
      battleState.airFlights.forEach((fl) => {
        if (fl.originType === 'fleet' && fl.originId === fleet.id) {
          const nearestB = friendlyAirBases.sort((a, b) => calcNauticalMiles(fl.lat, fl.lon, a.lat, a.lon) - calcNauticalMiles(fl.lat, fl.lon, b.lat, b.lon))[0];
          if (nearestB) { fl.originType = 'base'; fl.originId = nearestB.id; redirectedAir.push(`${fl.shortName || fl.name}→${nearestB.short}`); }
        }
      });
    }

    if (!Array.isArray(battleState.withdrawnFleets)) battleState.withdrawnFleets = [];
    const archived = JSON.parse(JSON.stringify(fleet));
    Object.assign(archived, { withdrawnTurn: battleState.currentTurn || 1, withdrawnZoneId: targetZone?.id || null, withdrawnDestName: destLabel, withdrawnTargetBaseId: targetZone?.targetBaseId || null, withdrawReason: reasonText || '戦域離脱', waypoints: [] });
    battleState.withdrawnFleets.push(archived);
    battleState.fleets = (battleState.fleets || []).filter((fl) => fl.id !== fleet.id);
    return { ok: true, destLabel, shipCount: aliveShips.length, shipNames: aliveShips.map((sh) => sh.name), redirectedAir };
  }

  const SUPPLY_TYPES = [
    { key: 'fuel', label: '燃料', icon: '■' }, { key: 'ammo', label: '弾薬', icon: '▲' },
    { key: 'food', label: '糧食', icon: '●' }, { key: 'water', label: '真水', icon: '◆' },
    { key: 'cement', label: 'セメント', icon: '▪' }
  ];

  const WATER_SOURCES = {
    river:  { key: 'river', label: '河川あり（人員水自給）', dailyWaterUse: 0 },
    spring: { key: 'spring', label: '湧水・雨水貯留', dailyWaterUse: 25 },
    none:   { key: 'none', label: '水源なし（環礁・要給水）', dailyWaterUse: 65 }
  };

  const AIRBASE_TYPES = {
    airfield:   { key: 'airfield', label: '飛行場', shortIcon: '[飛]', rangePerLv: 85, ringLabel: '航空行動圏', ringStroke: 'rgba(255,224,130,0.30)', ringFill: 'rgba(255,224,130,0.04)', ringText: 'rgba(255,224,130,0.85)', ringDash: [6, 4], canLaunch: true, summary: '全機種運用可（Lv3以上で大型機解禁）・攻撃隊発進/補給/退避受入' },
    seaplane:   { key: 'seaplane', label: '水上機基地', shortIcon: '[水]', rangePerLv: 110, ringLabel: '水上機哨戒圏', ringStroke: 'rgba(77,208,225,0.34)', ringFill: 'rgba(77,208,225,0.04)', ringText: 'rgba(128,222,234,0.88)', ringDash: [6, 4], canLaunch: true, summary: '水上機・飛行艇専用・広域哨戒・滑走路破壊無効' },
    emergency:  { key: 'emergency', label: '不時着場', shortIcon: '[救]', rangePerLv: 60, ringLabel: '不時着回収圏', ringStroke: 'rgba(129,199,132,0.34)', ringFill: 'rgba(129,199,132,0.04)', ringText: 'rgba(165,214,167,0.88)', ringDash: [3, 4], canLaunch: false, summary: '攻撃発進不可・圏内で燃料切れ/被弾帰還中の味方機を回収し全損防止' },
    watchtower: { key: 'watchtower', label: '監視哨', shortIcon: '[哨]', rangePerLv: 18, ringLabel: '早期警戒監視圏', ringStroke: 'rgba(186,104,200,0.36)', ringFill: 'rgba(186,104,200,0.04)', ringText: 'rgba(206,147,216,0.88)', ringDash: [2, 4], canLaunch: false, summary: '航空機発着不可・付近を通過する敵機/敵艦を探知し司令部へ即時通報' }
  };

  const TERRAIN_SIZES = {
    atoll:         { key: 'atoll', label: '環礁・孤島', maxTotalSlots: 6, maxAirfieldLv: 1, maxPortLv: 1, maxBunkerLv: 2, maxCoastalLv: 2 },
    small_island:  { key: 'small_island', label: '小島', maxTotalSlots: 12, maxAirfieldLv: 2, maxPortLv: 2, maxBunkerLv: 3, maxCoastalLv: 3 },
    medium_island: { key: 'medium_island', label: '中規模島', maxTotalSlots: 20, maxAirfieldLv: 4, maxPortLv: 4, maxBunkerLv: 4, maxCoastalLv: 4 },
    major_island:  { key: 'major_island', label: '大島・要塞拠点', maxTotalSlots: 32, maxAirfieldLv: 5, maxPortLv: 5, maxBunkerLv: 5, maxCoastalLv: 5 }
  };

  const BASE_FACILITY_TYPES = {
    airfield: { key: 'airfield', label: '飛行場', cementPerLv: 120 }, seaplane: { key: 'seaplane', label: '水上機基地', cementPerLv: 60 },
    port: { key: 'port', label: '港湾・泊地', cementPerLv: 100 }, aa: { key: 'aa', label: '対空砲陣地', cementPerLv: 50 },
    bunker: { key: 'bunker', label: 'トーチカ・掩体壕', cementPerLv: 70 }, coastal: { key: 'coastal', label: '水際防御陣地', cementPerLv: 65 },
    mines: { key: 'mines', label: '機雷原', cementPerLv: 20 }, radar: { key: 'radar', label: '対空・水上電探網', cementPerLv: 45 }
  };

  const getGroundApi = () => global.SolomonGround || {};
  const getTreeApi = () => global.SolomonTechTree || {};
  const getTreeBaseSide = (side = 'JP') => getTreeApi().getTreeBaseSide ? getTreeApi().getTreeBaseSide(side) : (getAllianceKey(side) === 'AXIS' ? 'JP' : 'US');

  function getEraDoctrineProfile(aiSide, eraYear = 1942, factionState = null) {
    const isAllies = getAllianceKey(aiSide) === 'ALLIES', unlockedTechs = factionState?.unlockedTechs || [], unlockedDocs = factionState?.unlockedDoctrines || [];
    if (eraYear <= 1938) return isAllies
      ? { eraStage: 'prewar_gunline', capBaseRatio: 0.40, capAlertRatio: 0.52, cvStandOffMinNm: 120, cvStandOffMaxNm: 200, nightAggression: false, seekSurfaceDay: true, strictRadioSilence: false, strikeConfidenceMinLv: 1, retreatFuelThreshold: 0.35, preferBigGunSurface: true }
      : { eraStage: 'prewar_decisive', capBaseRatio: 0.32, capAlertRatio: 0.42, cvStandOffMinNm: 115, cvStandOffMaxNm: 195, nightAggression: true, seekSurfaceDay: true, strictRadioSilence: false, strikeConfidenceMinLv: 1, retreatFuelThreshold: 0.32, preferBigGunSurface: true };
    if (eraYear <= 1941) return isAllies
      ? { eraStage: 'early_carrier', capBaseRatio: 0.48, capAlertRatio: 0.62, cvStandOffMinNm: 145, cvStandOffMaxNm: 225, nightAggression: false, seekSurfaceDay: true, strictRadioSilence: false, strikeConfidenceMinLv: 1, retreatFuelThreshold: 0.35, preferBigGunSurface: false }
      : { eraStage: 'kidobutai_peak', capBaseRatio: 0.35, capAlertRatio: 0.48, cvStandOffMinNm: 150, cvStandOffMaxNm: 245, nightAggression: true, seekSurfaceDay: false, strictRadioSilence: true, strikeConfidenceMinLv: 1, retreatFuelThreshold: 0.30, preferBigGunSurface: false };

    const hasFdoRing = unlockedDocs.includes('us_doc_fdo_ring') || unlockedDocs.includes('us_doc_taskforce_multi');
    const hasJpRing = unlockedDocs.includes('jp_doc_ring_aa');
    const hasRadarDoctrine = unlockedDocs.includes('us_doc_radar_gunnery') || unlockedTechs.includes('us_cxam_sg_radar');
    return isAllies
      ? { eraStage: eraYear >= 1944 ? 'late_fast_carrier' : 'solomon_attrition', capBaseRatio: hasFdoRing ? 0.64 : 0.56, capAlertRatio: eraYear >= 1944 ? 0.78 : (hasFdoRing ? 0.74 : 0.66), cvStandOffMinNm: 170, cvStandOffMaxNm: 255, nightAggression: false, nightRadarEngage: hasRadarDoctrine, seekSurfaceDay: true, strictRadioSilence: false, strikeConfidenceMinLv: 1, retreatFuelThreshold: 0.36, preferBigGunSurface: false }
      : { eraStage: eraYear >= 1944 ? 'late_defensive' : 'solomon_night_attrition', capBaseRatio: hasJpRing ? 0.46 : 0.38, capAlertRatio: hasJpRing ? 0.60 : 0.50, cvStandOffMinNm: 155, cvStandOffMaxNm: 245, nightAggression: true, nightRadarEngage: unlockedTechs.includes('jp_radar_mark21'), seekSurfaceDay: false, strictRadioSilence: true, strikeConfidenceMinLv: 1, retreatFuelThreshold: 0.32, preferBigGunSurface: false };
  }

  function getBaseMaxStock(base) {
    if (base?.maxStock) return base.maxStock;
    const p = Math.max(1, base?.portLv || 1), a = Math.max(0, base?.airbaseLv || 0);
    return { fuel: p * 1200 + a * 500, ammo: p * 1000 + a * 450, food: p * 900 + a * 350, water: p * 800 + a * 300, cement: p * 600 + a * 200 };
  }

  function createDefaultFacilities(b) {
    const t = TERRAIN_SIZES[b.terrainSize] || TERRAIN_SIZES.medium_island, isAf = b.airType === 'airfield', isSp = b.airType === 'seaplane', d = b.initDef || {};
    return {
      airfield: { lv: isAf ? (b.airbaseLv || 0) : 0, maxLv: b.maxAirType === 'airfield' ? Math.min(t.maxAirfieldLv, b.maxAirbaseLv || t.maxAirfieldLv) : 0, progress: 0 },
      seaplane: { lv: isSp ? (b.airbaseLv || 0) : 0, maxLv: (isSp || b.maxAirType === 'seaplane') ? Math.max(b.airbaseLv || 0, b.maxAirbaseLv || 2) : 2, progress: 0 },
      port:     { lv: b.portLv || 0, maxLv: Math.max(b.portLv || 0, t.maxPortLv), progress: 0 },
      aa:       { lv: d.aa || 0, maxLv: Math.min(5, Math.ceil(t.maxTotalSlots / 6)), progress: 0 },
      bunker:   { lv: d.bunker || 0, maxLv: t.maxBunkerLv, progress: 0 },
      coastal:  { lv: d.coastal || 0, maxLv: t.maxCoastalLv, progress: 0 },
      mines:    { lv: d.mines || 0, maxLv: 3, progress: 0 },
      radar:    { lv: d.radar || 0, maxLv: t.maxAirfieldLv >= 3 ? 3 : 1, progress: 0 }
    };
  }

  const createEmptyBaseIntel = () => ({ everInspected: false, lastTurn: 0, lastDateText: '', spotterName: '', detailLevel: 0, runwayStatus: '未確認', runwayDamageKnown: null, estAirCount: null, confirmedAirKeys: [], observedDefenses: [], combatReportText: '' });

  function ensureBaseIntel(base) {
    if (!base) return;
    if (!base.intel || typeof base.intel !== 'object') base.intel = {};
    ALL_FACTIONS.forEach((side) => { if (!base.intel[side]) base.intel[side] = createEmptyBaseIntel(); });
  }

  function recordBaseIntelSnapshot(base, observer, opts = {}) {
    if (!base || !observer || !isEnemyFaction(base.owner, observer)) return null;
    ensureBaseIntel(base);
    const prev = base.intel[observer], turn = opts.turn || 1, lv = Math.max(1, Math.min(2, opts.detailLevel || 1));
    const snap = { ...prev, everInspected: true, lastTurn: turn, lastDateText: getTurnInfo(turn).dateText, spotterName: opts.spotterName || prev.spotterName || '偵察部隊', detailLevel: Math.max(prev.detailLevel || 0, lv) };
    const rwDmg = base.airType === 'airfield' ? (base.runwayDamage || 0) : 0;

    if (base.airType === 'airfield' && (base.airbaseLv || 0) > 0) {
      if (typeof opts.runwayDamageKnown === 'number') {
        snap.runwayDamageKnown = opts.runwayDamageKnown;
        snap.runwayStatus = opts.runwayDamageKnown >= 90 ? `使用不能（被害約${opts.runwayDamageKnown}%）` : opts.runwayDamageKnown >= 80 ? `閉鎖・戦闘機のみ可（被害約${opts.runwayDamageKnown}%）` : opts.runwayDamageKnown >= 45 ? `大破・制限中（被害約${opts.runwayDamageKnown}%）` : opts.runwayDamageKnown > 0 ? `一部損傷（被害約${opts.runwayDamageKnown}%）` : '発着支障なし';
      } else if (!opts.isCombatReport) {
        snap.runwayDamageKnown = lv >= 2 ? rwDmg : null;
        snap.runwayStatus = rwDmg >= 90 ? (lv >= 2 ? `使用不能（被害約${rwDmg}%）` : '滑走路使用不能') : rwDmg >= 80 ? (lv >= 2 ? `閉鎖・戦闘機のみ可（被害約${rwDmg}%）` : '滑走路大破（戦闘機のみ発進可）') : rwDmg >= 45 ? (lv >= 2 ? `半壊・大型機不可（被害約${rwDmg}%）` : '滑走路損傷・発着制限') : rwDmg > 0 ? (lv >= 2 ? `軽微損傷（被害約${rwDmg}%）` : '滑走路に一部弾痕あり') : '滑走路異常なし';
      }
    } else if ((base.airbaseLv || 0) > 0) snap.runwayStatus = `${(AIRBASE_TYPES[base.airType] || AIRBASE_TYPES.seaplane).label}稼働中`;
    else snap.runwayStatus = '航空施設なし';

    if (!opts.isCombatReport) {
      const actualAir = Object.values(base.airUnits || {}).reduce((a, c) => a + c, 0);
      snap.estAirCount = actualAir === 0 ? 0 : Math.max(1, Math.round(actualAir * (1 + (Math.random() * 2 - 1) * (lv >= 2 ? 0.15 : 0.32))));
      const keys = Object.keys(base.airUnits || {}).filter((k) => (base.airUnits[k] || 0) > 0);
      snap.confirmedAirKeys = lv >= 2 ? keys.slice(0, 3) : [];
      if (lv >= 2) {
        const fac = base.facilities || {};
        snap.observedDefenses = [['aa', 2, '高射砲陣地'], ['radar', 1, '防空電探施設'], ['coastal', 2, '沿岸砲台'], ['bunker', 2, '掩体壕・トーチカ群'], ['mines', 1, '泊地機雷原警戒']].filter(([fk, minLv]) => (fac[fk]?.lv || 0) >= minLv).map(([, , lbl]) => lbl);
      }
    }
    if (opts.combatReportText) snap.combatReportText = opts.combatReportText;
    base.intel[observer] = snap;
    return snap;
  }

  const BASE_ROWS = [
    ['rabaul', 'ラバウル航空基地', 'ラバウル', 'JP', -4.20, 152.17, 'right', 'major_island', 'river', [5000, 4500, 4000, 3500, 2500], 'airfield', 5, 'airfield', 5, 5, { aa: 4, bunker: 3, coastal: 3, mines: 2, radar: 0 },
      [{ id: 'jp_rabaul_eng', name: '第17軍・海軍第14設営隊', owner: 'JP', category: 'engineer', manpower: 1200, orgPct: 100, equipment: { bulldozer: 2, grader: 1, daihatsu_lc: 12 } }, { id: 'jp_rabaul_aa', name: '第8根拠地隊防空・要塞砲隊', owner: 'JP', category: 'coastalArtillery', manpower: 950, orgPct: 100, equipment: { type88_75mm_aa: 18, jp_127mm_aa: 6, jp_15cm_coastal: 4, type96_25mm: 16 } }],
      { JP: true, US: true }, 'ニューブリテン島北東端シンプソン湾の南東方面最大航空・補給要塞（一式陸攻・二式大艇運用可）', [['buin_shortland', [[-4.28, 152.26], [-4.42, 152.48], [-5.05, 153.05], [-5.82, 154.08], [-6.55, 154.95]]]], true, []],
    ['buin_shortland', 'ショートランド泊地', 'ショートランド', 'JP', -6.85, 155.78, 'right', 'medium_island', 'river', [2400, 2000, 1800, 1600, 800], 'seaplane', 2, 'airfield', 4, 4, { aa: 2, bunker: 1, coastal: 1, mines: 1, radar: 0 },
      [{ id: 'jp_buin_eng', name: 'ブイン設営隊', owner: 'JP', category: 'engineer', manpower: 600, orgPct: 100, equipment: { daihatsu_lc: 16 } }, { id: 'jp_buin_snlf', name: '呉鎮守府第3特別陸戦隊', owner: 'JP', category: 'coastalArtillery', manpower: 480, orgPct: 100, equipment: { jp_14cm_coastal: 4, type96_25mm: 8, type92_hmg: 8 } }],
      { JP: true, US: true }, 'ブーゲンビル南端〜ショートランド諸島の前進泊地・水上機基地（戦略マップで飛行場拡張可）', [['rabaul', [[-6.55, 154.95], [-5.82, 154.08], [-5.05, 153.05], [-4.42, 152.48], [-4.28, 152.26]]], ['new_georgia', [[-7.28, 156.20], [-7.82, 156.68], [-8.38, 157.05]]], ['santa_isabel', [[-7.12, 156.78], [-7.35, 157.88], [-7.75, 158.65]]]], true, []],
    ['santa_isabel', 'レカタ水上機基地', 'レカタ', 'JP', -7.95, 158.92, 'right', 'small_island', 'river', [280, 180, 220, 350, 60], 'seaplane', 1, 'seaplane', 2, 1, { aa: 1 },
      [{ id: 'jp_rekata_gar', name: 'レカタ基地警備隊', owner: 'JP', category: 'infantry', manpower: 250, orgPct: 95, equipment: { type92_hmg: 6 } }],
      { JP: true, US: true }, 'サンタイサベル島北東岸レカタ湾の設営直後の水上機前線基地（山岳地形のため飛行場化は不可）', [['buin_shortland', [[-7.75, 158.65], [-7.35, 157.88], [-7.12, 156.78]]], ['new_georgia', [[-7.42, 158.35], [-7.28, 157.92], [-7.82, 157.48], [-8.36, 157.08]]], ['tulagi', [[-8.38, 159.52], [-8.86, 159.88], [-9.08, 159.92]]]], true, []],
    ['new_georgia', 'ムンダ監視哨（沿岸監視員）', 'ムンダ', 'US', -8.33, 157.26, 'left', 'medium_island', 'river', [80, 40, 120, 200, 20], 'watchtower', 1, 'airfield', 4, 1, {},
      [{ id: 'us_munda_cw', name: '連合軍沿岸監視員（コーストウォッチャーズ）', owner: 'US', category: 'infantry', manpower: 40, orgPct: 100, equipment: {} }],
      { JP: false, US: true }, 'ニュージョージア島南西端に潜伏する連合軍沿岸監視哨（8/24時点では日本軍未発見／通過部隊をガ島へ無線通報）', [['buin_shortland', [[-8.38, 157.05], [-7.82, 156.68], [-7.28, 156.20]]], ['santa_isabel', [[-8.36, 157.08], [-7.82, 157.48], [-7.28, 157.92], [-7.42, 158.35]]], ['tassafaronga', [[-8.92, 158.25], [-9.18, 159.15]]]], true, []],
    ['tulagi', 'ツラギ水上機基地', 'ツラギ', 'US', -9.10, 160.15, 'right', 'small_island', 'spring', [900, 750, 600, 450, 200], 'seaplane', 2, 'seaplane', 2, 3, { aa: 2, bunker: 1, coastal: 1, mines: 1, radar: 0 },
      [{ id: 'us_tulagi_marines', name: '第2海兵連隊第1大隊・第1海兵挺身大隊', owner: 'US', category: 'infantry', manpower: 820, orgPct: 100, equipment: { lvt_amtrac: 8 } }, { id: 'us_tulagi_def', name: '第3海兵防御大隊ツラギ分遣隊', owner: 'US', category: 'coastalArtillery', manpower: 240, orgPct: 100, equipment: { us_5in51_coastal: 2, us_90mm_aa: 4 } }],
      { JP: true, US: true }, 'フロリダ諸島南岸・鉄底海峡北側の泊地・カタリナ飛行艇哨戒拠点', [['santa_isabel', [[-9.08, 159.92], [-8.86, 159.88], [-8.38, 159.52]]], ['guadalcanal', [[-9.26, 160.06]]]], true, []],
    ['tassafaronga', 'タサファロンガ泊地', 'タサファロンガ', 'JP', -9.36, 159.84, 'left', 'small_island', 'river', [160, 120, 180, 260, 30], 'emergency', 0, 'emergency', 1, 0, { bunker: 1 },
      [{ id: 'jp_tassa_gar', name: '第84警備隊・海軍第11/13設営隊残余', owner: 'JP', category: 'infantry', manpower: 280, orgPct: 88, equipment: { type92_hmg: 4, daihatsu_lc: 2 } }],
      { JP: true, US: true }, 'ガダルカナル島北西岸の日本軍支配揚陸拠点（沿岸道15nmでヘンダーソン飛行場へ連結／鼠輸送の揚陸点）', [['new_georgia', [[-9.18, 159.15], [-8.92, 158.25]]], ['guadalcanal', []]], true, [['guadalcanal', 'coastal_track', 15]]],
    ['guadalcanal', 'ヘンダーソン飛行場', 'ヘンダーソン', 'US', -9.44, 160.05, 'left', 'medium_island', 'river', [1500, 1100, 950, 1200, 350], 'airfield', 2, 'airfield', 4, 2, { aa: 3, bunker: 2, coastal: 2, radar: 1 },
      [{ id: 'us_1st_mar_div', name: '第1海兵師団（第1・第5海兵連隊基幹）', owner: 'US', category: 'infantry', manpower: 10800, orgPct: 95, equipment: { lvt_amtrac: 24 } }, { id: 'us_3rd_def_bn', name: '第3海兵防御大隊主力', owner: 'US', category: 'coastalArtillery', manpower: 850, orgPct: 100, equipment: { us_5in51_coastal: 6, us_90mm_aa: 12 } }, { id: 'us_6th_seabees', name: '第6海軍建設大隊（シービーズ）', owner: 'US', category: 'engineer', manpower: 950, orgPct: 100, equipment: { bulldozer: 10, grader: 6 } }],
      { JP: true, US: true }, 'ルンガ岬内陸の最重要飛行場（直接上陸不可／タサファロンガまたはタイボ岬からの陸路進撃で攻略）', [['tulagi', [[-9.26, 160.06]]], ['san_cristobal', [[-9.36, 160.42], [-9.65, 161.08]]], ['espiritu_santo', [[-11.35, 162.85], [-13.45, 164.95]]]], false, [['tassafaronga', 'coastal_track', 15], ['taivu_point', 'jungle', 20]]],
    ['taivu_point', 'タイボ岬上陸拠点', 'タイボ岬', 'NEUTRAL', -9.43, 160.38, 'right', 'small_island', 'river', [40, 20, 60, 180, 0], 'emergency', 0, 'emergency', 1, 0, {}, [],
      { JP: true, US: true }, 'ガダルカナル島北東岸タイボ岬の上陸可能拠点（8/24時点は無人／密林悪路20nmでヘンダーソン飛行場へ連結）', [['san_cristobal', [[-9.65, 161.08]]]], true, [['guadalcanal', 'jungle', 20]]],
    ['san_cristobal', 'サンクリストバル', 'サンクリストバル', 'NEUTRAL', -10.45, 161.92, 'right', 'small_island', 'spring', [0, 0, 0, 0, 0], 'emergency', 0, 'emergency', 2, 1, {}, [],
      { JP: true, US: true }, 'ソロモン諸島南東端（8/24時点は未設営・戦略マップで不時着場Lv2まで整備可）', [['guadalcanal', [[-9.65, 161.08], [-9.36, 160.42]]], ['espiritu_santo', [[-12.15, 163.65], [-13.85, 165.35]]]], true, []],
    ['espiritu_santo', 'エスピリトゥサント（ルガンビル）', 'エスピリトゥサント', 'US', -15.52, 167.18, 'left', 'major_island', 'river', [4800, 4500, 4500, 4000, 3000], 'airfield', 4, 'airfield', 5, 4, { aa: 4, bunker: 2, coastal: 2, mines: 2, radar: 2 },
      [{ id: 'us_santo_def_bn', name: '第4海兵防御大隊（沿岸・防空砲）', owner: 'US', category: 'coastalArtillery', manpower: 1100, orgPct: 100, equipment: { us_5in38_dp: 8, us_155mm_gpf: 6, us_90mm_aa: 16 } }, { id: 'us_santo_seabees', name: '第1海軍建設大隊群', owner: 'US', category: 'engineer', manpower: 1800, orgPct: 100, equipment: { bulldozer: 18, grader: 10 } }],
      { JP: true, US: true }, 'ニューヘブリディーズ諸島・連合軍の後方一大航空補給拠点（B-17重爆撃機運用可）', [['guadalcanal', [[-13.45, 164.95], [-11.35, 162.85]]], ['san_cristobal', [[-13.85, 165.35], [-12.15, 163.65]]]], true, []]
  ];

  const baseCoordMap = new Map(BASE_ROWS.map((r) => [r[0], [r[4], r[5]]]));
  const cloneGroundUnits = (units) => getGroundApi().cloneGroundUnits ? getGroundApi().cloneGroundUnits(units) : (units || []).map((u) => ({ ...u, equipment: u.equipment ? { ...u.equipment } : {}, marching: u.marching ? { ...u.marching } : null }));

  const createInitialBases = () => BASE_ROWS.map(([id, name, short, owner, lat, lon, labelSide, terrainSize, waterSource, [fuel, ammo, food, water, cement], airType, airbaseLv, maxAirType, maxAirbaseLv, portLv, initDef, initGround, knownBy, note, routeTargets, canLand, landRouteTargets]) => {
    const b = {
      id, name, short, owner, lat, lon, labelSide, terrainSize: terrainSize || 'medium_island', waterSource: waterSource || 'river', canLand: canLand !== false,
      fuel, ammo, food, water, cement, airType, airbaseLv, maxAirType, maxAirbaseLv, portLv, runwayDamage: 0, initDef,
      prepSuppressTurns: 0, prepSuppressPower: 0, groundBattle: null, groundUnits: cloneGroundUnits(initGround), note,
      knownBy: knownBy ? { ...knownBy } : { JP: true, US: true },
      routes: (routeTargets || []).map(([to, waypoints]) => { const dst = baseCoordMap.get(to); return { to, waypoints, nm: dst ? calcSeaRouteNm(lat, lon, waypoints, dst[0], dst[1]) : 0 }; }),
      landRoutes: (landRouteTargets || []).map(([to, terrain, nm]) => ({ to, terrain: terrain || 'coastal_track', nm: nm || 15 }))
    };
    b.facilities = createDefaultFacilities(b); b.maxStock = getBaseMaxStock(b); ensureBaseIntel(b); global.SolomonAircraft?.initBaseAirUnits(b);
    return b;
  });

  const bases = createInitialBases();
  const isBaseKnownTo = (base, side = 'JP') => !base ? false : (base.owner === side || isAlliedFaction(base.owner, side)) ? true : (base.knownBy?.[side] !== false && base.knownBy?.[getTreeBaseSide(side)] !== false);

  const PREWAR_KNOWN_SHIPS = {
    JP: ['lexington_cv', 'yorktown_cv', 'wasp_cv', 'neworleans_ca', 'portland_ca', 'pensacola_ca', 'porter_dd', 'farragut_dd', 'gridley_dd', 'benham_dd', 'benson_dd', 'bagley_dd', 'gato_ss', 's_boat_ss'],
    US: ['hosho_cv', 'akagi_3deck_cv', 'kaga_3deck_cv', 'ryujo_cv', 'chitose_cs', 'fuso_bb', 'ise_bb', 'kongo_1935_bb', 'kongo_bb', 'nagato_bb', 'takao_ca', 'takao_early_ca', 'myoko_ca', 'mogami_cl', 'mogami_ca', 'aoba_ca', 'furutaka_ca', 'kuma_cl', 'nagara_cl', 'sendai_cl', 'tenryu_cl', 'yubari_cl', 'fubuki_dd', 'hatsuharu_dd', 'kagero_dd', 'asashio_dd', 'shiratsuyu_dd', 'mutsuki_dd', 'kamikaze_dd', 'tp_transport', 'kaidai_ss', 'i_boat_ss', 'i_boat_c_ss', 'ro_boat_ss']
  };
  const PREWAR_KNOWN_AIR = { JP: ['hawk_3', 'f2a_buffalo', 'tbd_devastator', 'f4f_4', 'sbd_3', 'os2u_3', 'pby_5'], US: ['a2n_90', 'a5m_96', 'd1a1_94', 'b2m_89', 'g2h_95', 'g3m_96', 'h4h_91', 'zero_21', 'val_11', 'kate_12', 'f1m2_pete', 'alf_94', 'mavis_97'] };

  function createDefaultIntelCatalog() {
    const cat = {};
    ALL_FACTIONS.forEach((obs) => {
      cat[obs] = { ships: {}, aircraft: {}, weapons: {} };
      const bObs = getTreeBaseSide(obs);
      (PREWAR_KNOWN_SHIPS[bObs] || []).forEach((k) => { cat[obs].ships[k] = { lv: 1, notes: ['開戦前より艦型・概略諸元を把握（改装後の電探・対空・潜航性能は未確認）'] }; });
      (PREWAR_KNOWN_AIR[bObs] || []).forEach((k) => { cat[obs].aircraft[k] = { lv: 1, notes: ['開戦前情報により機体概要を把握（実戦の装甲・武装詳細は交戦待ち）'] }; });
    });
    return cat;
  }

  function ensureIntelCatalog(raw) {
    const base = createDefaultIntelCatalog();
    if (!raw || typeof raw !== 'object') return base;
    ALL_FACTIONS.forEach((obs) => ['ships', 'aircraft', 'weapons'].forEach((grp) => {
      Object.entries(raw[obs]?.[grp] || {}).forEach(([k, val]) => {
        const prev = base[obs][grp][k] || { lv: 0, notes: [] };
        base[obs][grp][k] = { lv: Math.max(prev.lv, Number(val?.lv) || 0), notes: Array.from(new Set([...prev.notes, ...(Array.isArray(val?.notes) ? val.notes : [])])) };
      });
    }));
    return base;
  }

  function recordCatalogIntel(catalog, observer, category, key, targetLv = 1, note = null) {
    if (!catalog?.[observer]?.[category]) return false;
    const cur = catalog[observer][category][key] || { lv: 0, notes: [] };
    let changed = false;
    if (targetLv > cur.lv) { cur.lv = Math.min(3, targetLv); changed = true; }
    if (note && !cur.notes.includes(note)) { cur.notes.push(note); changed = true; }
    catalog[observer][category][key] = cur;
    return changed;
  }

  function cloneBaseObj(rawBase) {
    const b = {
      ...rawBase, terrainSize: rawBase.terrainSize || 'medium_island', canLand: rawBase.canLand !== false,
      prepSuppressTurns: rawBase.prepSuppressTurns || 0, prepSuppressPower: rawBase.prepSuppressPower || 0,
      groundBattle: rawBase.groundBattle ? { ...rawBase.groundBattle } : null,
      airUnits: rawBase.airUnits ? { ...rawBase.airUnits } : undefined, ordnanceState: rawBase.ordnanceState ? { ...rawBase.ordnanceState } : undefined,
      groundUnits: cloneGroundUnits(rawBase.groundUnits),
      facilities: rawBase.facilities ? JSON.parse(JSON.stringify(rawBase.facilities)) : createDefaultFacilities(rawBase),
      intel: rawBase.intel ? JSON.parse(JSON.stringify(rawBase.intel)) : undefined,
      knownBy: rawBase.knownBy ? { ...rawBase.knownBy } : { JP: true, US: true },
      routes: Array.isArray(rawBase.routes) ? rawBase.routes.map((r) => ({ ...r, waypoints: (r.waypoints || []).map((w) => [...w]) })) : [],
      landRoutes: Array.isArray(rawBase.landRoutes) ? rawBase.landRoutes.map((lr) => ({ ...lr })) : []
    };
    b.maxStock = getBaseMaxStock(b); ensureBaseIntel(b); global.SolomonAircraft?.initBaseAirUnits(b);
    return b;
  }

  function summarizeBaseDefense(base, factionState = null) {
    if (!base) return { aaPower: 0, bunkerBonus: 0, coastalDefense: 0, mineThreat: 0, radarRangeNm: 0, buildPower: 0, totalManpower: 0, landingCraftCount: 0, isSuppressed: false };
    const fac = base.facilities || createDefaultFacilities(base);
    const ammoFactor = (base.ammo || 0) <= 0 ? 0.15 : (base.ammo || 0) < 50 ? 0.6 : 1.0, foodFactor = (base.food || 0) <= 0 ? 0.5 : 1.0, fuelFactor = (base.fuel || 0) <= 0 ? 0.2 : 1.0;
    const isSuppressed = (base.prepSuppressTurns || 0) > 0, suppressMul = isSuppressed ? Math.max(0.28, 1 - Math.min(0.68, (base.prepSuppressPower || 30) / 110)) : 1.0;
    const weaponTypes = getGroundApi().GROUND_WEAPON_TYPES || {};

    let groundAa = 0, groundCoastal = 0, groundMgDef = 0, groundBuild = 0, totalManpower = 0, landingCraftCount = 0;
    (base.groundUnits || []).forEach((u) => {
      if ((u.owner !== base.owner && !isAlliedFaction(u.owner, base.owner)) || u.marching) return;
      totalManpower += u.manpower || 0;
      const orgMul = ((u.orgPct ?? 100) / 100) * foodFactor;
      if (u.category === 'engineer') groundBuild += Math.round((u.manpower || 0) * 0.02 * orgMul);
      Object.entries(u.equipment || {}).forEach(([wk, cnt]) => {
        const sp = weaponTypes[wk]; if (!sp || cnt <= 0) return;
        if (sp.category === 'landingCraft') landingCraftCount += cnt;
        if (sp.airAttack) groundAa += sp.airAttack * cnt * orgMul;
        if (sp.coastalAttack) groundCoastal += sp.coastalAttack * cnt * orgMul;
        if (sp.defense) groundMgDef += sp.defense * cnt * orgMul;
        if (sp.buildPower) groundBuild += sp.buildPower * cnt * fuelFactor * (factionState?.techBonuses?.machineryMul || 1);
      });
    });

    return {
      aaPower: Math.round(((fac.aa?.lv || 0) * 28 + groundAa) * ammoFactor * (factionState?.techBonuses?.baseAaMul || 1)),
      bunkerBonus: Math.min(0.65, ((fac.bunker?.lv || 0) * 0.12 + Math.min(0.15, groundMgDef * 0.001)) * suppressMul),
      coastalDefense: Math.round(((fac.coastal?.lv || 0) * 35 + groundCoastal + totalManpower * 0.015) * ammoFactor * suppressMul),
      mineThreat: (base.ammo || 0) > 0 ? (fac.mines?.lv || 0) * 0.16 : 0, radarRangeNm: (fac.radar?.lv || 0) * 35,
      buildPower: Math.max(1, Math.round(groundBuild)), totalManpower, landingCraftCount, isSuppressed
    };
  }

  function getBaseAirSpec(base) {
    if (!base) return null;
    const cur = AIRBASE_TYPES[base.airType] || AIRBASE_TYPES.airfield, max = AIRBASE_TYPES[base.maxAirType] || cur;
    const lv = Math.max(0, base.airbaseLv || 0), maxLv = Math.max(lv, base.maxAirbaseLv || 0), hasExpansion = lv < maxLv || base.airType !== base.maxAirType;
    const rwDmg = base.airType === 'airfield' ? (base.runwayDamage || 0) : 0;
    const rwSuffix = rwDmg >= 90 ? ` [滑走路使用不能:${rwDmg}%]` : rwDmg >= 80 ? ` [滑走路閉鎖・戦闘機のみ可:${rwDmg}%]` : rwDmg >= 50 ? ` [滑走路半壊:${rwDmg}%]` : rwDmg > 0 ? ` [滑走路損傷:${rwDmg}%]` : '';
    return { ...cur, lv, maxLv, runwayDamage: rwDmg, rangeNm: lv > 0 ? lv * cur.rangePerLv : 0, isHeavyCapable: base.airType === 'airfield' && lv >= 3 && rwDmg < 50, hasExpansion, expansionLabel: hasExpansion ? `${max.label} Lv${maxLv}まで` : '最大拡張済', statusText: lv > 0 ? `${cur.label} Lv${lv}${rwSuffix}` : `未設営（予定: ${cur.label}）` };
  }

  function processDailyBaseLogistics(baseList = bases, playerSide = 'JP') {
    const logs = [];
    (baseList || []).forEach((b) => {
      if (!isPlayableFaction(b.owner)) return;
      const airCount = Object.values(b.airUnits || {}).reduce((a, c) => a + c, 0);
      const groundManpower = (b.groundUnits || []).filter((u) => u.owner === b.owner || isAlliedFaction(u.owner, b.owner)).reduce((a, u) => a + (u.manpower || 0), 0);
      const dailyFood = Math.max(10, (b.portLv || 1) * 18 + (b.airbaseLv || 0) * 22 + Math.round(airCount * 1.2 + groundManpower * 0.008));
      const ws = WATER_SOURCES[b.waterSource] || WATER_SOURCES.river;
      const dailyWater = ws.dailyWaterUse + (b.waterSource === 'none' ? Math.round(airCount * 0.8 + groundManpower * 0.005) : 0);

      b.food = Math.max(0, (b.food || 0) - dailyFood);
      if (dailyWater > 0) b.water = Math.max(0, (b.water || 0) - dailyWater);
      if (b.owner === playerSide) {
        if (b.food <= 0) logs.push(`【糧食欠乏】${b.name}の糧食が底をつきました！駐留部隊の士気・航空整備効率が50%に低下します。`);
        else if (b.food < dailyFood * 2) logs.push(`【糧食逼迫】${b.name}の糧食残量が残りわずかです（残${b.food}）。`);
        if (dailyWater > 0 && b.water <= 0) logs.push(`【真水欠乏】${b.name}の真水が枯渇しました！早急な給水輸送が必要です。`);
      }
    });
    return logs;
  }

  function processHourlyBaseRepairs(baseList = bases, playerSide = 'JP', factions = null) {
    const logs = [];
    (baseList || []).forEach((b) => {
      if ((b.prepSuppressTurns || 0) > 0 && --b.prepSuppressTurns === 0) { b.prepSuppressPower = 0; if (b.owner === playerSide) logs.push(`・${b.short}の水際防御陣地が艦砲準備砲撃による制圧状態から復旧しました。`); }
      if ((b.runwayDamage || 0) <= 0) return;
      const hasCement = (b.cement || 0) > 0, repairPts = hasCement ? Math.max(2, Math.round(summarizeBaseDefense(b, factions?.[b.owner]).buildPower * 0.14)) : 1;
      if (hasCement) b.cement = Math.max(0, b.cement - Math.min(b.cement, Math.max(2, Math.round(repairPts * 1.5))));
      const prev = b.runwayDamage;
      b.runwayDamage = Math.max(0, prev - repairPts);
      if (b.owner === playerSide) {
        if (b.runwayDamage === 0) logs.push(`【滑走路復旧完了】${b.name}の設営隊が滑走路の修復を完了しました！`);
        else if (prev >= 90 && b.runwayDamage < 90) logs.push(`【滑走路応急復旧】${b.name}の滑走路被害が${b.runwayDamage}%まで回復し、戦闘機のみ緊急発進が可能になりました。`);
        else if (prev >= 80 && b.runwayDamage < 80) logs.push(`【滑走路応急復旧】${b.name}の滑走路被害が${b.runwayDamage}%まで回復し、小型攻撃機・偵察機の発着が可能になりました。`);
      }
    });
    return logs;
  }

  function processSubmarineHourlyCycle(fleets, playerSide = 'JP') {
    const logs = [], shipApi = global.SolomonShips;
    (fleets || []).forEach((f) => {
      if (f.type !== 'SS' || !(f.ships || []).some((sh) => !sh.sunk)) return;
      shipApi?.ensureSubmarineState?.(f);
      if ((f.suppressedTurns || 0) > 0) f.suppressedTurns -= 1;
      if ((f.subStrikeCooldown || 0) > 0) f.subStrikeCooldown -= 1;
      const canRecharge = (f.ships || []).filter((sh) => !sh.sunk).every((sh) => { const sc = shipApi?.SHIP_CLASSES[sh.classKey]; return !sc?.isMidget || Boolean(sc?.canRecharge); });
      if (f.subDepth === 'surface') { if (canRecharge && (f.batteryPct ?? 100) < 100) f.batteryPct = Math.min(100, (f.batteryPct ?? 100) + 8); }
      else {
        const drain = f.subDepth === 'deep' ? 7 : 3;
        f.batteryPct = Math.max(0, (f.batteryPct ?? 100) - drain);
        if (f.batteryPct === 0) { f.subDepth = 'surface'; if (f.owner === playerSide) logs.push(`【強制浮上】${f.short}は蓄電池残量が枯渇したため海上へ強制浮上しました！`); }
        else if (f.batteryPct <= 15 && f.owner === playerSide && f.batteryPct + drain > 15) logs.push(`【電池低下警告】${f.short}の蓄電池残量が${f.batteryPct}%に低下しています（夜間または敵圏外での浮上充電を推奨）。`);
      }
    });
    return logs;
  }

  const findNearbyBase = (fleet, maxNm, baseList, pred) => !fleet ? null : (baseList || []).filter(pred).map((b) => ({ base: b, nm: calcNauticalMiles(fleet.lat, fleet.lon, b.lat, b.lon) })).filter((x) => x.nm <= maxNm).sort((a, b) => a.nm - b.nm)[0] || null;
  const findNearbyFriendlyBase = (fleet, maxNm = 15, baseList = bases) => findNearbyBase(fleet, maxNm, baseList, (b) => b.owner === fleet.owner || isAlliedFaction(b.owner, fleet.owner));
  const findNearbyEnemyBase = (fleet, maxNm = 15, baseList = bases, observerSide = 'JP') => findNearbyBase(fleet, maxNm, baseList, (b) => isEnemyFaction(b.owner, fleet.owner) && isBaseKnownTo(b, observerSide));
  const findNearbyLandingTarget = (fleet, maxNm = 15, baseList = bases, observerSide = 'JP') => findNearbyBase(fleet, maxNm, baseList, (b) => !isAlliedFaction(b.owner, fleet.owner) && b.owner !== fleet.owner && b.canLand !== false && (b.owner === 'NEUTRAL' || isBaseKnownTo(b, observerSide)));

  function findNearbyMergeableFleets(fleet, fleets, maxNm = 15) {
    if (!fleet || fleet.withdrawDest) return [];
    const isSub = fleet.type === 'SS', myDock = fleet.dockedBaseId || null;
    return (fleets || []).filter((f) => f.id !== fleet.id && f.owner === fleet.owner && !f.withdrawDest && (f.type === 'SS') === isSub && (f.dockedBaseId || null) === myDock && (f.ships || []).some((sh) => !sh.sunk))
      .map((f) => ({ fleet: f, nm: calcNauticalMiles(fleet.lat, fleet.lon, f.lat, f.lon) })).filter((x) => x.nm <= maxNm).sort((a, b) => a.nm - b.nm);
  }

  function findNearbyCarrierSub(midgetFleet, fleets, maxNm = 10) {
    const shipApi = global.SolomonShips;
    if (!midgetFleet || !shipApi || !(midgetFleet.ships || []).some((sh) => !sh.sunk && shipApi.SHIP_CLASSES[sh.classKey]?.isMidget && !shipApi.SHIP_CLASSES[sh.classKey]?.canRecharge)) return null;
    return (fleets || []).filter((f) => f.id !== midgetFleet.id && f.owner === midgetFleet.owner && f.type === 'SS' && (f.ships || []).some((sh) => !sh.sunk && (shipApi.SHIP_CLASSES[sh.classKey]?.midgetCap || 0) > (sh.midgetCount || 0)))
      .map((f) => ({ fleet: f, nm: calcNauticalMiles(midgetFleet.lat, midgetFleet.lon, f.lat, f.lon) })).filter((x) => x.nm <= maxNm)
      .sort((a, b) => (a.fleet.id === midgetFleet.parentFleetId ? -1 : b.fleet.id === midgetFleet.parentFleetId ? 1 : a.nm - b.nm))[0] || null;
  }

  function hasConvoyEscortShip(fleet) {
    const shipApi = global.SolomonShips;
    return Boolean(fleet && shipApi && (fleet.ships || []).some((sh) => !sh.sunk && (shipApi.SHIP_CLASSES[sh.classKey]?.role || 'TP') !== 'TP'));
  }

  function setConvoyTacticalFlag(fleet, enabled) {
    if (!fleet) return { ok: false, reason: '艦隊が見つかりません。' };
    if (fleet.type !== 'TP') return { ok: true, tacticalCommand: true };
    if (!enabled) { fleet.tacticalCommand = false; return { ok: true, tacticalCommand: false }; }
    if (!hasConvoyEscortShip(fleet)) { fleet.tacticalCommand = false; return { ok: false, reason: '戦術指揮フラグを有効化するには、船団内に護衛戦闘艦（駆逐艦・哨戒艇・巡洋艦等）が最低1隻以上必要です。' }; }
    fleet.tacticalCommand = true;
    return { ok: true, tacticalCommand: true };
  }

  function getFleetCargoCapacity(fleet) {
    const sum = global.SolomonShips?.summarizeFleetShips(fleet);
    if (!sum) return { maxSupply: 0, maxTroops: 0 };
    return fleet.type === 'SS' ? { maxSupply: Math.max(0, (sum.totalCargo || 0) * 15), maxTroops: 0 }
      : { maxSupply: Math.max(0, (sum.totalCargo || 0) * 45), maxTroops: Math.max(0, (sum.totalCargo || 0) * 120 + (sum.totalLandingCraft || 0) * 60) };
  }

  // 分解梱包された航空機（1機=容量8）と陸戦兵器（1門/両=容量5）を含む貨物積載量を計算
  function getFleetUsedCargoWeight(fleet) {
    const supWeight = SUPPLY_TYPES.reduce((a, t) => a + (fleet?.cargoLoad?.[t.key] || 0), 0);
    const airWeight = Object.values(fleet?.equipmentCargo?.aircraft || {}).reduce((a, c) => a + (c || 0) * 8, 0);
    const wpWeight = Object.values(fleet?.equipmentCargo?.weapons || {}).reduce((a, c) => a + (c || 0) * 5, 0);
    return supWeight + airWeight + wpWeight;
  }

  function loadCargoAndTroopsToFleet(fleet, base, cargoReq = null, troopIds = []) {
    if (!fleet || !base || (fleet.owner !== base.owner && !isAlliedFaction(fleet.owner, base.owner))) return { ok: false, reason: '積載可能な自軍・同盟軍拠点がありません。' };
    if (fleet.dockedBaseId && fleet.dockedBaseId !== base.id) return { ok: false, reason: '別の泊地に入港中のため積載できません。' };
    if (!fleet.dockedBaseId && calcNauticalMiles(fleet.lat, fleet.lon, base.lat, base.lon) > 30) return { ok: false, reason: '拠点の泊地圏内に接岸していません。' };

    const cap = getFleetCargoCapacity(fleet);
    if (!fleet.cargoLoad) fleet.cargoLoad = { fuel: 0, ammo: 0, food: 0, water: 0, cement: 0 };
    if (!Array.isArray(fleet.troopLoad)) fleet.troopLoad = [];

    let curSupply = getFleetUsedCargoWeight(fleet);
    const loadedSummary = [];
    if (cargoReq && typeof cargoReq === 'object') {
      SUPPLY_TYPES.forEach(({ key, label }) => {
        const req = Math.max(0, Math.round(cargoReq[key] || 0)); if (req <= 0) return;
        const take = Math.min(req, base[key] || 0, Math.max(0, cap.maxSupply - curSupply));
        if (take > 0) { base[key] -= take; fleet.cargoLoad[key] = (fleet.cargoLoad[key] || 0) + take; curSupply += take; loadedSummary.push(`${label}+${take}`); }
      });
    }
    if (Array.isArray(troopIds) && troopIds.length && Array.isArray(base.groundUnits)) {
      let curMen = fleet.troopLoad.reduce((a, u) => a + (u.manpower || 0), 0);
      base.groundUnits = base.groundUnits.filter((u) => {
        if (!troopIds.includes(u.id) || (u.owner !== fleet.owner && !isAlliedFaction(u.owner, fleet.owner)) || u.marching || curMen + (u.manpower || 0) > cap.maxTroops) return true;
        fleet.troopLoad.push(u); curMen += u.manpower || 0; loadedSummary.push(`${u.name}(${u.manpower}名)`);
        return false;
      });
    }
    return loadedSummary.length ? { ok: true, summaryText: loadedSummary.join('・'), curSupply, maxSupply: cap.maxSupply } : { ok: false, reason: '積載容量上限または拠点備蓄不足のため積み込みできませんでした。' };
  }

  function resupplyFleetAtBase(fleet, base, turn = 1) {
    if (!fleet || !base || (fleet.owner !== base.owner && !isAlliedFaction(fleet.owner, base.owner))) return { ok: false, reason: '補給可能な自軍・同盟軍拠点がありません。' };
    if (fleet.portOpDoneTurn === turn) return { ok: false, reason: 'このターンはすでに泊地・砲撃作戦を実施済みです（次ターン再実行可）。' };
    const aliveShips = (fleet.ships || []).filter((s) => !s.sunk);
    if (!aliveShips.length) return { ok: false, reason: '艦隊に艦艇が存在しません。' };

    const shipApi = global.SolomonShips, isSub = fleet.type === 'SS', isMidget = isSub && aliveShips.every((sh) => shipApi?.SHIP_CLASSES[sh.classKey]?.isMidget);
    const needTorps = isSub ? aliveShips.reduce((a, sh) => { const maxT = shipApi?.SHIP_CLASSES[sh.classKey]?.torpCount ?? 0; return a + Math.max(0, maxT - (sh.torpCount ?? maxT)); }, 0) : 0;
    const lostCraftTotal = !isSub ? aliveShips.reduce((a, sh) => a + (sh.landingCraftLost || 0), 0) : 0;
    const curAmmoPct = fleet.ammoPct ?? 100, curWaterPct = fleet.waterPct ?? 100, curBat = fleet.batteryPct ?? 100;
    const needFuel = Math.max(0, Math.ceil((fleet.maxFuel || 1000) - (fleet.fuel || 0)));
    const needAmmo = (curAmmoPct < 100 || needTorps > 0) ? Math.max(1, Math.ceil(((100 - curAmmoPct) / 100) * aliveShips.length * (isMidget ? 4 : 22) + needTorps * 2)) : 0;
    const needWater = isMidget ? 0 : (curWaterPct < 100 ? Math.max(1, Math.ceil(((100 - curWaterPct) / 100) * aliveShips.length * 16)) : 0);
    const needFood = isMidget ? 2 : Math.max(5, Math.round(aliveShips.length * 4));
    if (!needFuel && !needAmmo && !needWater && lostCraftTotal <= 0 && (!isSub || curBat >= 100)) return { ok: false, reason: `${fleet.short}はすでに燃料・弾薬・缶水・舟艇ともに満タンです。` };

    const gotFuel = Math.min(base.fuel || 0, needFuel), gotAmmo = Math.min(base.ammo || 0, needAmmo), gotWater = Math.min(base.water || 0, needWater), gotFood = Math.min(base.food || 0, needFood);
    if (!gotFuel && !gotAmmo && !gotWater && lostCraftTotal <= 0 && (!isSub || curBat >= 100)) return { ok: false, reason: `${base.short}に補給可能な燃料・弾薬・真水の備蓄がありません。` };

    base.fuel -= gotFuel; base.ammo -= gotAmmo; base.water -= gotWater; base.food -= gotFood;
    fleet.fuel = Math.min(fleet.maxFuel, Math.round((fleet.fuel || 0) + gotFuel));
    if (needAmmo > 0) {
      fleet.ammoPct = gotAmmo >= needAmmo ? 100 : Math.min(100, Math.round(curAmmoPct + (100 - curAmmoPct) * (gotAmmo / needAmmo)));
      if (isSub && gotAmmo > 0) aliveShips.forEach((sh) => { const maxT = shipApi?.SHIP_CLASSES[sh.classKey]?.torpCount ?? 0; sh.torpCount = gotAmmo >= needAmmo ? maxT : Math.min(maxT, (sh.torpCount ?? 0) + Math.ceil((maxT - (sh.torpCount ?? 0)) * (gotAmmo / needAmmo))); });
    }
    if (!isSub && (base.portLv || 0) > 0) aliveShips.forEach((sh) => { sh.landingCraftLost = 0; });
    if (isSub) fleet.batteryPct = 100;
    if (needWater > 0) fleet.waterPct = gotWater >= needWater ? 100 : Math.min(100, Math.round(curWaterPct + (100 - curWaterPct) * (gotWater / needWater)));
    fleet.portOpDoneTurn = turn;
    return { ok: true, gotFuel, gotAmmo, gotWater, gotFood, restoredCraft: (base.portLv || 0) > 0 ? lostCraftTotal : 0 };
  }

  function unloadFleetCargoToBase(fleet, base, turn = 1) {
    if (!fleet || !base || (fleet.owner !== base.owner && !isAlliedFaction(fleet.owner, base.owner))) return { ok: false, reason: '揚陸可能な自軍・同盟軍拠点がありません。' };
    if (base.canLand === false) return { ok: false, reason: `${base.short}は内陸拠点のため海上から直接揚陸できません（隣接する上陸拠点から陸路輸送してください）。` };
    if (fleet.portOpDoneTurn === turn) return { ok: false, reason: 'このターンはすでに泊地・砲撃作戦を実施済みです（次ターン再実行可）。' };
    const load = fleet.cargoLoad, troops = Array.isArray(fleet.troopLoad) ? fleet.troopLoad : [];
    const eqAir = fleet.equipmentCargo?.aircraft || {}, eqWp = fleet.equipmentCargo?.weapons || {};
    const totalSupply = load ? SUPPLY_TYPES.reduce((a, t) => a + (load[t.key] || 0), 0) : 0;
    const totalEqAir = Object.values(eqAir).reduce((a, c) => a + (c || 0), 0);
    const totalEqWp = Object.values(eqWp).reduce((a, c) => a + (c || 0), 0);
    if (totalSupply <= 0 && !troops.length && totalEqAir <= 0 && totalEqWp <= 0) return { ok: false, reason: '積載物資・揚陸部隊・輸送機材がありません。' };

    const maxStock = getBaseMaxStock(base), sum = global.SolomonShips?.summarizeFleetShips(fleet);
    let remCap = fleet.type === 'SS' ? Math.max(35, (sum?.totalCargo || 2) * 14) : Math.max(60, Math.round((sum?.totalCargo || 10) * 18 * ((base.portLv || 0) > 0 ? (1 + base.portLv * 0.25) : 0.75)));
    const unloaded = {};
    if (load) SUPPLY_TYPES.forEach(({ key }) => {
      if (remCap <= 0 || !(load[key] > 0)) return;
      const take = Math.min(load[key], remCap, Math.max(0, (maxStock[key] || 99999) - (base[key] || 0)));
      if (take > 0) { load[key] -= take; base[key] = (base[key] || 0) + take; unloaded[key] = take; remCap -= take; }
    });

    const landedUnitNames = [];
    if (troops.length) {
      if (!base.groundUnits) base.groundUnits = [];
      troops.splice(0, troops.length).forEach((u) => { base.groundUnits.push(u); landedUnitNames.push(u.name); });
      fleet.troopLoad = null;
    }

    // 分解梱包輸送されていた航空機・陸戦兵器の揚陸配備
    const eqSummary = [];
    const airApi = global.SolomonAircraft, groundApi = getGroundApi();
    if (totalEqAir > 0) {
      airApi?.initBaseAirUnits?.(base);
      const airCap = (base.airbaseLv || 0) * (base.airType === 'airfield' ? 24 : base.airType === 'seaplane' ? 12 : 0);
      Object.entries(eqAir).forEach(([ak, cnt]) => {
        if (cnt <= 0) return;
        const sp = airApi?.AIRCRAFT_TYPES?.[ak];
        if (!['airfield', 'seaplane'].includes(base.airType) || airCap <= 0) return;
        if (base.airType === 'seaplane' && !sp?.isSeaplane) return;
        const curAir = Object.values(base.airUnits || {}).reduce((a, c) => a + (c || 0), 0);
        const take = Math.min(cnt, Math.max(0, airCap - curAir));
        if (take > 0) {
          base.airUnits[ak] = (base.airUnits[ak] || 0) + take;
          eqAir[ak] -= take;
          if (eqAir[ak] <= 0) delete eqAir[ak];
          eqSummary.push(`${sp?.short || ak}+${take}機`);
        }
      });
    }
    if (totalEqWp > 0) {
      if (!Array.isArray(base.groundUnits)) base.groundUnits = [];
      let gUnit = base.groundUnits.find((u) => (u.owner === fleet.owner || isAlliedFaction(u.owner, fleet.owner)) && !u.marching);
      if (!gUnit) {
        gUnit = { id: `${base.id}_garrison_${Date.now()}`, name: `${base.short}守備隊`, owner: base.owner, category: 'infantry', manpower: 600, orgPct: 100, equipment: {} };
        base.groundUnits.push(gUnit);
      }
      if (!gUnit.equipment) gUnit.equipment = {};
      Object.entries(eqWp).forEach(([wk, cnt]) => {
        if (cnt <= 0) return;
        gUnit.equipment[wk] = (gUnit.equipment[wk] || 0) + cnt;
        delete eqWp[wk];
        eqSummary.push(`${groundApi?.GROUND_WEAPON_TYPES?.[wk]?.name || wk}+${cnt}`);
      });
    }

    const summaryText = [
      ...SUPPLY_TYPES.filter((t) => unloaded[t.key] > 0).map((t) => `${t.label}+${unloaded[t.key]}`),
      ...(landedUnitNames.length ? [`部隊揚陸(${landedUnitNames.join('・')})`] : []),
      ...eqSummary
    ].join('・');
    if (!summaryText) return { ok: false, reason: `${base.short}の備蓄庫または飛行場収容枠が満杯（または対応施設なし）のため揚陸できません。` };
    fleet.portOpDoneTurn = turn;
    return { ok: true, unloaded, landedUnitNames, summaryText, leftTotal: getFleetUsedCargoWeight(fleet) };
  }

  function captureBase(base, winnerSide, battleState = null, logs = []) {
    const prevOwner = base.owner, airApi = global.SolomonAircraft, baseList = battleState?.bases || bases;
    if (prevOwner !== 'NEUTRAL' && base.airUnits && Object.values(base.airUnits).some((v) => v > 0)) {
      const rwDmg = base.airType === 'airfield' ? (base.runwayDamage || 0) : 0;
      const rescueBase = rwDmg < 85 ? baseList.filter((b) => b.id !== base.id && (b.owner === prevOwner || isAlliedFaction(b.owner, prevOwner)) && (b.airbaseLv || 0) > 0 && (b.runwayDamage || 0) < 85)
        .map((b) => ({ b, d: calcNauticalMiles(base.lat, base.lon, b.lat, b.lon) })).filter((x) => x.d <= (getBaseAirSpec(x.b)?.rangeNm || 120) + 180).sort((a, b) => a.d - b.d)[0]?.b : null;
      let escaped = 0, destroyed = 0;
      Object.entries(base.airUnits).forEach(([k, cnt]) => {
        if (cnt <= 0) return;
        const escCnt = rescueBase ? Math.floor(cnt * 0.55) : 0;
        if (escCnt > 0 && rescueBase) { airApi?.initBaseAirUnits?.(rescueBase); rescueBase.airUnits[k] = (rescueBase.airUnits[k] || 0) + escCnt; escaped += escCnt; }
        destroyed += cnt - escCnt; base.airUnits[k] = 0;
      });
      if (escaped > 0) logs.push(`・${base.short}の残存航空機${escaped}機が${rescueBase.short}へ緊急脱出しました。`);
      if (destroyed > 0) logs.push(`・逃げ遅れた敵機${destroyed}機は地上自爆・破壊されました。`);
    }

    if (prevOwner !== 'NEUTRAL') {
      const capturedItems = [];
      SUPPLY_TYPES.forEach(({ key, label }) => { if ((base[key] || 0) > 0) { const kept = Math.round(base[key] * 0.55); base[key] = kept; capturedItems.push(`${label}${kept}`); } });
      if (capturedItems.length) logs.push(`・拠点内の集積物資を接収（${capturedItems.join('・')}）。`);
      if (base.airType === 'airfield' && (base.airbaseLv || 0) > 0) base.runwayDamage = Math.min(95, (base.runwayDamage || 0) + 18);
    }

    const keptUnits = [];
    (base.groundUnits || []).forEach((u) => {
      if ((u.manpower || 0) <= 0) return;
      if (u.owner === winnerSide || isAlliedFaction(u.owner, winnerSide)) keptUnits.push(u);
      else if (u.marching) { const dst = baseList.find((x) => x.id === u.marching.toBaseId); if (dst) (dst.groundUnits = dst.groundUnits || []).push(u); }
    });

    Object.assign(base, { owner: winnerSide, knownBy: { ...(base.knownBy || {}), [winnerSide]: true, ...(prevOwner !== 'NEUTRAL' ? { [prevOwner]: true } : {}) }, groundUnits: keptUnits, groundBattle: null, prepSuppressTurns: 0, prepSuppressPower: 0, ordnanceState: { mode: 'torpedo', rearmTurnsLeft: 0, capRatio: getAllianceKey(winnerSide) === 'ALLIES' ? 0.6 : 0.5 } });
    if (battleState?.factions?.[winnerSide]) battleState.factions[winnerSide].doctrinePoints = (battleState.factions[winnerSide].doctrinePoints || 0) + 18;
    logs.push(`【拠点占領】${ownerLabel(winnerSide)}部隊が${base.name}を完全に占領しました！`);
  }

  function evaluateHiddenBaseDiscovery(fleets, airFlights, baseList = bases, playerSide = 'JP', phase = 'day') {
    const logs = [], hiddenBases = (baseList || []).filter((b) => isEnemyFaction(b.owner, playerSide) && !isBaseKnownTo(b, playerSide));
    if (!hiddenBases.length) return logs;
    const fFleets = (fleets || []).filter((f) => (f.owner === playerSide || isAlliedFaction(f.owner, playerSide)) && (f.ships || []).some((s) => !s.sunk));
    const fFlights = (airFlights || []).filter((fl) => fl.owner === playerSide || isAlliedFaction(fl.owner, playerSide));
    const sigintBases = (baseList || []).filter((b) => (b.owner === playerSide || isAlliedFaction(b.owner, playerSide)) && ((b.airbaseLv || 0) >= 2 || (b.facilities?.radar?.lv || 0) >= 1));

    hiddenBases.forEach((hb) => {
      const nearFlight = phase === 'day' ? fFlights.find((fl) => calcPointToSegmentNm(hb.lat, hb.lon, fl.prevLat, fl.prevLon, fl.lat, fl.lon) <= 8) : null;
      if (nearFlight) { hb.knownBy = { ...(hb.knownBy || {}), [playerSide]: true }; logs.push(`【秘密監視哨発見】${nearFlight.shortName || nearFlight.name}が${hb.short}上空で偽装された敵沿岸監視哨のアンテナ・幕舎を視認しました！`); return; }
      const watchRange = getBaseAutoGuardRange(hb, phase), airWatchRange = Math.round((getBaseAirSpec(hb)?.rangeNm || 18) * phaseScale(phase));
      const observedUnit = fFleets.find((f) => !(f.type === 'SS' && f.subDepth !== 'surface') && calcNauticalMiles(f.lat, f.lon, hb.lat, hb.lon) <= watchRange) || fFlights.find((fl) => calcPointToSegmentNm(hb.lat, hb.lon, fl.prevLat, fl.prevLon, fl.lat, fl.lon) <= airWatchRange);
      if (observedUnit && sigintBases.length) {
        const dfHits = sigintBases.filter((sb) => calcNauticalMiles(sb.lat, sb.lon, hb.lat, hb.lon) <= 320 && Math.random() < 0.30);
        if (dfHits.length >= 2) { hb.knownBy = { ...(hb.knownBy || {}), [playerSide]: true }; logs.push(`【無線逆探知】${dfHits.map((b) => b.short).join('・')}の交差方位測定により、${hb.short}から発せられた敵沿岸監視員の秘密無線発信源を特定しました！`); }
        else if (dfHits.length === 1 && Math.random() < 0.45) logs.push(`【怪電波傍受】${dfHits[0].short}が${bearingToCompass(calcBearingDeg(dfHits[0].lat, dfHits[0].lon, hb.lat, hb.lon))}方位の島嶼部から発せられる正体不明の短波無線を傍受（発信源未特定）。`);
      }
    });
    return logs;
  }

  function checkWatchtowerDetections(airFlights, baseList = bases, phase = 'day') {
    const reports = [], watchtowers = (baseList || []).filter((b) => b.airType === 'watchtower' && b.airbaseLv > 0 && isPlayableFaction(b.owner)), mul = phaseScale(phase);
    (airFlights || []).forEach((fl) => watchtowers.forEach((wt) => {
      if (!isEnemyFaction(wt.owner, fl.owner)) return;
      const dist = calcPointToSegmentNm(wt.lat, wt.lon, fl.prevLat, fl.prevLon, fl.lat, fl.lon);
      if (dist <= Math.round(getBaseAirSpec(wt).rangeNm * mul)) reports.push({ watchtowerId: wt.id, watchtowerName: wt.name, reporterOwner: wt.owner, targetName: fl.name || '敵編隊', distanceNm: Math.round(dist), headingText: `${bearingToCompass(calcBearingDeg(wt.lat, wt.lon, fl.targetLat, fl.targetLon))}進中` });
    }));
    return reports;
  }

  function getFleetMovementSpec(fleet, factionState = null) {
    const summary = global.SolomonShips?.summarizeFleetShips(fleet, factionState) || null;
    const form = global.SolomonShips?.getFormationSpec ? global.SolomonShips.getFormationSpec(fleet?.formation, factionState?.doctrine) : { fuelMul: 1.0, name: '複縦陣' };
    const ecoKt = summary?.ecoKt ?? 15, cruiseKt = summary?.cruiseKt ?? 20, maxKt = summary?.maxKt ?? 26;
    const mode = fleet?.speedMode === 'eco' ? 'eco' : fleet?.speedMode === 'max' ? 'max' : 'cruise';
    const speedKt = mode === 'eco' ? ecoKt : mode === 'max' ? maxKt : cruiseKt;
    const isSubmerged = fleet?.type === 'SS' && fleet?.subDepth !== 'surface';
    const mul = isSubmerged ? 0.15 : (mode === 'eco' ? (fleet?.ecoFuelMultiplier || 0.55) : mode === 'max' ? (fleet?.maxFuelMultiplier || 1.8) : 1.0);
    return { mode, speedKt, ecoKt, cruiseKt, maxKt, summary, formation: form, fuelPerHour: (fleet?.baseFuelPerHour || 18) * mul * (fleet?.type === 'SS' ? 1.0 : (form.fuelMul || 1.0)), modeLabel: mode === 'eco' ? '経済航行' : mode === 'max' ? '最大船速' : '通常航行' };
  }

  const getEraMaxShips = (eraYear = 1942, isSubFleet = false, factionState = null) => isSubFleet ? (factionState?.doctrine?.maxSubmarines || 1) : (global.SolomonShips?.FLEET_SIZE_RULES?.eraLimits?.[eraYear] || 20);
  const createEmptyIntel = () => ({ visible: false, everSpotted: false, lastLat: null, lastLon: null, lastTurn: 0, lastDateText: '', headingDeg: null, headingText: '針路不明', estSpeedKt: null, detailLevel: 0, spotterName: '', estimatedCount: 0, estimatedRoles: '', misidentifiedNote: '', unreportedSilentSighting: false });

  function ensureFleetIntel(fleet) {
    if (!fleet) return;
    if (typeof fleet.radioSilence !== 'boolean') fleet.radioSilence = true;
    if (!fleet.formation) fleet.formation = getAllianceKey(fleet.owner) === 'ALLIES' && fleet.type === 'CV' ? 'ring' : 'double_column';
    if (typeof fleet.ammoPct !== 'number') fleet.ammoPct = 100;
    if (typeof fleet.waterPct !== 'number') fleet.waterPct = 100;
    fleet.zigzag = Boolean(fleet.zigzag); fleet.aswSweepMode = Boolean(fleet.aswSweepMode);
    if (fleet.type === 'TP') fleet.tacticalCommand = Boolean(fleet.tacticalCommand) && hasConvoyEscortShip(fleet);
    else if (typeof fleet.tacticalCommand !== 'boolean') fleet.tacticalCommand = true;
    global.SolomonShips?.ensureSubmarineState?.(fleet);
    if (!fleet.intel) fleet.intel = {};
    if (!fleet.knownBy) fleet.knownBy = {};
    ALL_FACTIONS.forEach((side) => {
      if (!fleet.intel[side]) fleet.intel[side] = createEmptyIntel();
      if (fleet.owner === side || isAlliedFaction(fleet.owner, side)) { Object.assign(fleet.intel[side], { visible: true, everSpotted: true, detailLevel: 3 }); fleet.knownBy[side] = true; }
    });
  }

  const DEFAULT_TROOP_LOADS = {
    jp_reinforce: [
      { id: 'jp_ichiki_2nd', name: '一木支隊第二梯団（歩兵第28連隊主力）', owner: 'JP', category: 'infantry', manpower: 1480, orgPct: 100, equipment: { type92_hmg: 12, daihatsu_lc: 6 } },
      { id: 'jp_yokosuka_5th', name: '横須賀鎮守府第5特別陸戦隊', owner: 'JP', category: 'infantry', manpower: 650, orgPct: 100, equipment: { type92_hmg: 6, type96_25mm: 4, daihatsu_lc: 6 } }
    ]
  };

  const cloneFleetDef = (def, maxShips) => {
    const ships = (def.ships || []).map((sh) => {
      const c = { ...sh, mods: [...(sh.mods || [])], refits: Array.isArray(sh.refits) ? [...sh.refits] : undefined, fieldMods: Array.isArray(sh.fieldMods) ? [...sh.fieldMods] : undefined, equipment: sh.equipment ? JSON.parse(JSON.stringify(sh.equipment)) : undefined, airUnits: sh.airUnits ? { ...sh.airUnits } : undefined, parts: (sh.parts || []).map((p) => ({ ...p })) };
      global.SolomonShips?.ensureShipState(c); global.SolomonAircraft?.initShipAirUnits(c);
      return c;
    });
    const rawTroops = def.troopLoad !== undefined ? def.troopLoad : DEFAULT_TROOP_LOADS[def.id];
    const f = { ...def, maxShips, formation: def.formation || 'double_column', radioSilence: def.radioSilence !== undefined ? Boolean(def.radioSilence) : true, ammoPct: def.ammoPct ?? 100, waterPct: def.waterPct ?? 100, zigzag: Boolean(def.zigzag), aswSweepMode: Boolean(def.aswSweepMode), cargoLoad: def.cargoLoad ? { ...def.cargoLoad } : null, equipmentCargo: def.equipmentCargo ? JSON.parse(JSON.stringify(def.equipmentCargo)) : null, troopLoad: rawTroops ? cloneGroundUnits(rawTroops) : null, ordnanceState: def.ordnanceState ? { ...def.ordnanceState } : undefined, intel: def.intel ? JSON.parse(JSON.stringify(def.intel)) : undefined, knownBy: def.knownBy ? { ...def.knownBy } : {}, ships, waypoints: Array.isArray(def.waypoints) ? def.waypoints.map((w) => [...w]) : [], collisionIsland: def.collisionIsland || null, withdrawDest: def.withdrawDest || null, dockedBaseId: def.dockedBaseId || null };
    ensureFleetIntel(f);
    return f;
  };

  const createInitialFleets = (eraYear = 1942, factions = null) => (global.SolomonShips?.INITIAL_FLEET_DEFS || []).filter((f) => (f.spawnTurn || 1) <= 1).map((f) => cloneFleetDef(f, getEraMaxShips(eraYear, f.type === 'SS', factions?.[f.owner])));
  const spawnReinforcementFleets = (turn, existing = [], eraYear = 1942, factions = null) => {
    const ids = new Set((existing || []).map((f) => f.id));
    return (global.SolomonShips?.INITIAL_FLEET_DEFS || []).filter((f) => (f.spawnTurn || 1) === turn && !ids.has(f.id)).map((f) => cloneFleetDef(f, getEraMaxShips(eraYear, f.type === 'SS', factions?.[f.owner])));
  };

  function createBattleState(options = {}) {
    const eraYear = options.eraYear || 1942, eraMonth = options.eraMonth || 8, playerSide = options.playerSide || 'JP', currentTurn = options.currentTurn || 1;
    const nextBases = Array.isArray(options.bases) ? options.bases.map(cloneBaseObj) : createInitialBases();
    bases.splice(0, bases.length, ...nextBases);
    const factions = {};
    ALL_FACTIONS.forEach((side) => {
      factions[side] = { techBonuses: {}, doctrine: { formationBonuses: {} }, ...(options.factions?.[side] || {}) };
      getTreeApi().ensureFactionProgression?.(factions[side], side, eraYear);
    });

    return {
      version: 2, mode: options.mode || 'tactical', scenarioId: options.scenarioId || 'solomon_1942_08', sourceZoneId: options.sourceZoneId || null,
      eraYear, eraMonth, playerSide, strategicTurnDays: options.strategicTurnDays || 3, currentTurn, maxTurn: options.maxTurn || 72, factions,
      intelCatalog: ensureIntelCatalog(options.intelCatalog), bases,
      withdrawalZones: Array.isArray(options.withdrawalZones) ? JSON.parse(JSON.stringify(options.withdrawalZones)) : JSON.parse(JSON.stringify(DEFAULT_WITHDRAWAL_ZONES)),
      fleets: options.fleets ? options.fleets.map((f) => cloneFleetDef(f, f.maxShips || getEraMaxShips(eraYear, f.type === 'SS', factions[f.owner]))) : createInitialFleets(eraYear, factions),
      withdrawnFleets: Array.isArray(options.withdrawnFleets) ? JSON.parse(JSON.stringify(options.withdrawnFleets)) : [],
      airFlights: Array.isArray(options.airFlights) ? JSON.parse(JSON.stringify(options.airFlights)) : [],
      combatMarkers: Array.isArray(options.combatMarkers) ? JSON.parse(JSON.stringify(options.combatMarkers)) : [],
      aiMemory: options.aiMemory ? JSON.parse(JSON.stringify(options.aiMemory)) : {}
    };
  }

  const exportBattleState = (state) => JSON.parse(JSON.stringify(state));
  const importBattleState = (raw) => createBattleState(typeof raw === 'string' ? JSON.parse(raw) : raw);

  function getTurnInfo(turn, maxTurn = 72) {
    const safeTurn = Math.max(1, Math.min(maxTurn, Math.floor(turn || 1))), totalHours = 6 + (safeTurn - 1), hour = totalHours % 24;
    const dateText = `8/${24 + Math.floor(totalHours / 24)} ${String(hour).padStart(2, '0')}:00`;
    if (hour === 5 || hour === 18) return { turn: safeTurn, maxTurn, dateText, hour, phase: 'twilight', phaseLabel: hour === 5 ? '黎明' : '薄暮', phaseIcon: hour === 5 ? '黎明' : '薄暮' };
    if (hour >= 19 || hour <= 4) return { turn: safeTurn, maxTurn, dateText, hour, phase: 'night', phaseLabel: '夜間', phaseIcon: '夜' };
    return { turn: safeTurn, maxTurn, dateText, hour, phase: 'day', phaseLabel: '昼間', phaseIcon: '昼' };
  }

  function getFleetSensors(fleet, phase = 'day', factionState = null) {
    const sum = global.SolomonShips?.summarizeFleetShips(fleet, factionState);
    const techSurfBonus = factionState?.techBonuses?.surfaceRadarBonusNm || 0;
    const techAirBonus = factionState?.techBonuses?.airRadarBonusNm || 0;
    const hasCombatShip = (fleet?.ships || []).some((sh) => !sh.sunk && !['TP', 'SS'].includes(global.SolomonShips?.SHIP_CLASSES?.[sh.classKey]?.role || 'DD'));
    const effSurfRadar = Math.max(sum?.maxSurfaceRadarNm || 0, hasCombatShip ? techSurfBonus : 0);
    const effAirRadar = Math.max(sum?.maxAirRadarNm || 0, hasCombatShip ? techAirBonus : 0);

    if (fleet?.type === 'SS') {
      if (fleet.subDepth === 'surface') {
        const visualNm = phase === 'day' ? 14 : phase === 'twilight' ? 10 : 8;
        return { visualNm, surfaceRadarNm: sum?.maxSurfaceRadarNm || 0, airRadarNm: sum?.maxAirRadarNm || 0, sonarNm: 6, surfaceEffNm: Math.max(visualNm, sum?.maxSurfaceRadarNm || 0), airEffNm: Math.max(visualNm, sum?.maxAirRadarNm || 0) };
      }
      const sonarNm = fleet.subDepth === 'deep' ? 4 : 7;
      return { visualNm: sonarNm, surfaceRadarNm: 0, airRadarNm: 0, sonarNm, surfaceEffNm: sonarNm, airEffNm: 0 };
    }
    const visualNm = phase === 'day' ? 24 : phase === 'twilight' ? 16 : (getAllianceKey(fleet?.owner) === 'AXIS' ? 13 : 9);
    const aswVal = sum?.totalAsw || 0, baseSonar = aswVal > 0 ? Math.min(11, 4 + Math.floor(aswVal / 18)) : 2;
    const sonarNm = fleet?.aswSweepMode ? Math.min(14, baseSonar + 3) : baseSonar;
    return { visualNm, surfaceRadarNm: effSurfRadar, airRadarNm: effAirRadar, sonarNm, surfaceEffNm: Math.max(visualNm, effSurfRadar), airEffNm: Math.max(visualNm, effAirRadar) };
  }

  function getBaseAutoGuardRange(base, phase = 'day') {
    if (!base || (base.airbaseLv || 0) <= 0) return 0;
    const radarBonus = (base.facilities?.radar?.lv || 0) * 20;
    if (base.airType === 'watchtower') return getBaseAirSpec(base).rangeNm + radarBonus;
    const baseGuard = base.airType === 'airfield' ? (32 + base.airbaseLv * 5) : base.airType === 'seaplane' ? (28 + base.airbaseLv * 6) : 20;
    return Math.max(radarBonus, Math.round(baseGuard * (phase === 'night' ? 0.55 : phase === 'twilight' ? 0.78 : 1.0)));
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

  const getDetailLevelLabel = (lv) => lv >= 3 ? '精密識別（全艦名・損傷判別）' : lv === 2 ? '艦種・規模概算（誤認の可能性あり）' : '艦影/電探/聴音反応（艦種・規模不明）';

  function generateEstimatedReport(targetFleet, detailLevel) {
    const sum = global.SolomonShips?.summarizeFleetShips(targetFleet), roleDefs = global.SolomonShips?.SHIP_ROLE_DEFS || {};
    if (!sum) return { count: 0, roles: '不明', note: '' };
    if (detailLevel >= 3) return { count: sum.count, roles: sum.roleSummary, note: '' };
    const est = { ...(sum.roleCounts || {}) };
    let note = '遠距離視認のため隻数・艦種に誤差を含む可能性あり';
    if (targetFleet.type === 'SS') note = '水中聴音・潜望鏡視認による推定（隻数・艦型に誤差あり）';
    else if (Math.random() < 0.45) {
      if ((est.CA || 0) >= 2 && !est.CV && Math.random() < 0.5) { est.CA--; est.CV = 1; note = '大型巡洋艦の艦影を空母と誤認している可能性あり'; }
      else if ((est.TP || 0) >= 2 && !est.CV && Math.random() < 0.4) { est.TP--; est.CV = 1; note = '大型輸送船を空母と誤認している可能性あり'; }
      else if ((est.DD || 0) >= 2) est.DD = Math.max(1, est.DD + (Math.random() < 0.6 ? 1 : -1));
    }
    return { count: Object.values(est).reduce((a, b) => a + b, 0), roles: Object.entries(est).filter(([, c]) => c > 0).map(([r, c]) => `${roleDefs[r]?.short || r}${c}`).join('・'), note };
  }

  function registerFleetSighting(observer, targetFleet, spotterName, distNm, maxRangeNm, sourceType, turn, phase, isRadarOnly = false, isSilent = false, isShadowing = false, intelCatalog = null) {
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
    const sightData = { visible: true, everSpotted: true, lastLat: targetFleet.lat, lastLon: targetFleet.lon, lastTurn: turn, lastDateText: getTurnInfo(turn).dateText, headingDeg, headingText: typeof headingDeg === 'number' ? `${bearingToCompass(headingDeg)}進` : '停泊/針路不明', estSpeedKt: getFleetMovementSpec(targetFleet).speedKt, detailLevel: finalLv, spotterName, unreportedSilentSighting: Boolean(isSilent) };
    Object.assign(intel, sightData);
    targetFleet.knownBy[observer] = true;
    getAlliedOwners(observer).forEach((ally) => { if (targetFleet.intel[ally]) Object.assign(targetFleet.intel[ally], sightData); targetFleet.knownBy[ally] = true; });
    if (intelCatalog && !isRadarOnly && finalLv >= 2) (targetFleet.ships || []).filter((sh) => !sh.sunk).forEach((sh) => recordCatalogIntel(intelCatalog, observer, 'ships', sh.classKey, finalLv >= 3 ? 2 : 1, finalLv >= 3 ? `${spotterName}による肉薄精密視認で艦型・兵装配置を確認` : null));
    return { isNewDiscovery: !wasVis, isUpgraded: wasVis && finalLv > prevLv, detailLevel: finalLv, isRadarOnly, isSilentSpotter: isSilent };
  }

  function evaluateSigintInterceptions(fleets, baseList = bases, playerSide = 'JP', factions = null) {
    const reports = [], intelBases = (baseList || []).filter((b) => (b.owner === playerSide || isAlliedFaction(b.owner, playerSide)) && ((b.airbaseLv || 0) >= 2 || (b.facilities?.radar?.lv || 0) >= 1));
    if (!intelBases.length) return reports;
    const sigintProb = Math.min(0.88, 0.55 + (factions?.[playerSide]?.techBonuses?.sigintBonus || 0));
    (fleets || []).filter((f) => isEnemyFaction(f.owner, playerSide) && f.radioSilence === false && !f.intel?.[playerSide]?.visible).forEach((ef) => {
      const antiSigint = factions?.[ef.owner]?.techBonuses?.antiSigintBonus || 0;
      const effProb = Math.max(0.15, sigintProb - antiSigint * 0.5);
      const hits = intelBases.map((b) => ({ b, d: calcNauticalMiles(b.lat, b.lon, ef.lat, ef.lon) })).filter((x) => x.d <= 360 + (x.b.airbaseLv || 2) * 80 && Math.random() < effProb).map((x) => `${x.b.short}より${bearingToCompass(calcBearingDeg(x.b.lat, x.b.lon, ef.lat, ef.lon))}方位`);
      if (hits.length) reports.push(`【通信傍受】${hits.join('・')}に${ef.type === 'SS' ? `${ownerLabel(ef.owner)}潜水艦` : `${ownerLabel(ef.owner)}艦隊`}の通信電波を傍受${hits.length >= 2 ? '（交差方位測定により概略海域を特定）' : '（単一局傍受のため距離不明）'}！`);
    });
    return reports;
  }

  function evaluateReconVisibility(fleets, baseList = bases, phase = 'day', turn = 1, airFlights = [], intelCatalog = null, factions = null) {
    const events = [], airApi = global.SolomonAircraft, shipApi = global.SolomonShips;
    (fleets || []).forEach(ensureFleetIntel);
    const activeObservers = new Set();
    (fleets || []).forEach((f) => { if ((f.ships || []).some((s) => !s.sunk)) activeObservers.add(f.owner); });
    (baseList || []).forEach((b) => { if (isPlayableFaction(b.owner)) activeObservers.add(b.owner); });

    activeObservers.forEach((observer) => {
      const fBases = (baseList || []).filter((b) => b.owner === observer || isAlliedFaction(b.owner, observer));
      const fFleets = (fleets || []).filter((f) => f.owner === observer || isAlliedFaction(f.owner, observer));
      const fFlights = (airFlights || []).filter((fl) => fl.owner === observer || isAlliedFaction(fl.owner, observer));

      (fleets || []).filter((f) => isEnemyFaction(f.owner, observer)).forEach((ef) => {
        const intel = ef.intel[observer], prevVis = Boolean(intel.visible);
        let best = null;
        const isSubmerged = ef.type === 'SS' && ef.subDepth !== 'surface', subSh = isSubmerged ? (ef.ships || []).find((s) => !s.sunk) : null;
        const stealthDiv = Math.max(0.85, shipApi?.SHIP_CLASSES[subSh?.classKey]?.stealthBonus || 1.0);
        const shadower = !isSubmerged ? fFlights.find((af) => af.status === 'shadowing' && af.targetFleetId === ef.id) : null;

        if (shadower) best = { name: shadower.shortName || shadower.name, dist: 0, rangeNm: 32, srcType: 'flight', lv: 3, isRadar: false, isSilent: false, isShadowing: true };
        else if (isSubmerged) {
          const depthScale = ef.subDepth === 'deep' ? 0.38 : 1.0;
          fFleets.forEach((fl) => {
            if (fl.type === 'SS' || (ef.subDepth === 'deep' && (shipApi?.summarizeFleetShips?.(fl, factions?.[fl.owner])?.totalAsw || 0) <= 0)) return;
            const s = getFleetSensors(fl, phase, factions?.[fl.owner]), effSonar = Math.max(ef.subDepth === 'deep' ? 1 : 2, Math.round((s.sonarNm * depthScale) / stealthDiv)), d = calcNauticalMiles(fl.lat, fl.lon, ef.lat, ef.lon);
            if (d <= effSonar && Math.random() < (prevVis ? 0.85 : 0.65)) { const lv = d <= 3 ? 2 : 1; if (!best || lv > best.lv || d < best.dist) best = { name: `${fl.short}(聴音)`, dist: d, rangeNm: effSonar, srcType: 'fleet', lv, isRadar: false, isSilent: fl.radioSilence !== false, isShadowing: false }; }
          });
          if (phase !== 'night' && ef.subDepth === 'periscope') fFlights.forEach((af) => { const d = calcPointToSegmentNm(ef.lat, ef.lon, af.prevLat, af.prevLon, af.lat, af.lon); if (d <= 12 && Math.random() < 0.35 / stealthDiv && (!best || 2 > best.lv)) best = { name: af.shortName || af.name, dist: d, rangeNm: 14, srcType: 'flight', lv: 2, isRadar: false, isSilent: false, isShadowing: false }; });
        } else {
          const subSizeMul = ef.type === 'SS' ? 0.62 : 1.0;
          const consider = (name, lat, lon, visualNm, srcType, rp = 12, surfaceRadarNm = 0, isSilent = false, prevLat = null, prevLon = null) => {
            const effRange = Math.max(Math.round(visualNm * subSizeMul), Math.round(surfaceRadarNm * (ef.type === 'SS' ? 0.72 : 1.0)));
            if (effRange <= 0) return;
            const d = (srcType === 'flight' && typeof prevLat === 'number') ? calcPointToSegmentNm(ef.lat, ef.lon, prevLat, prevLon, lat, lon) : calcNauticalMiles(lat, lon, ef.lat, ef.lon);
            if (d > effRange) return;
            const isRadar = surfaceRadarNm > 0 && d <= surfaceRadarNm && d > visualNm * subSizeMul;
            if (Math.random() > (prevVis ? 0.92 : calcDetectionChance(d, effRange, srcType, phase, rp, isRadar))) return;
            let lv = computeDetailLevel(d, effRange, srcType, phase, isRadar);
            if (isSilent && lv > 2) lv = 2;
            if (!best || lv > best.lv || (lv === best.lv && !isSilent && best.isSilent) || (lv === best.lv && d < best.dist)) best = { name, dist: d, rangeNm: effRange, srcType, lv, isRadar, isSilent, isShadowing: false };
          };
          fBases.forEach((b) => consider(b.short, b.lat, b.lon, getBaseAutoGuardRange(b, phase), 'base', 14, 0, false));
          fFleets.forEach((fl) => { const s = getFleetSensors(fl, phase, factions?.[fl.owner]); consider(fl.short, fl.lat, fl.lon, s.visualNm, 'fleet', 12, s.surfaceRadarNm, fl.radioSilence !== false); });
          fFlights.forEach((af) => consider(af.shortName || af.name, af.lat, af.lon, airApi?.getFlightReconWidthNm ? airApi.getFlightReconWidthNm(af, phase) : (phase === 'night' ? 10 : 24), 'flight', airApi?.getFlightReconPower?.(af) || 12, 0, false, af.prevLat, af.prevLon));
        }

        if (best) {
          const res = registerFleetSighting(observer, ef, best.name, best.dist, best.rangeNm, best.srcType, turn, phase, best.isRadar, best.isSilent, best.isShadowing, intelCatalog);
          if (res.isNewDiscovery || res.isUpgraded) events.push({ type: res.isNewDiscovery ? 'discovered' : 'upgraded', observer, targetFleet: ef, spotterName: best.name, distanceNm: Math.round(best.dist), detailLevel: res.detailLevel, isRadar: best.isRadar, isSilentSpotter: best.isSilent });
        } else {
          if (prevVis) events.push({ type: 'lost', observer, targetFleet: ef, lastLat: intel.lastLat, lastLon: intel.lastLon, headingText: intel.headingText });
          intel.visible = false; intel.unreportedSilentSighting = false; ef.knownBy[observer] = false;
        }
      });
    });
    return events;
  }

  function evaluateSurfaceEngagements(fleets, phase = 'day', turn = 1, playerSide = 'JP', factions = null, intelCatalog = null, eraYear = 1942, eraMonth = 8) {
    const logs = [], combatMarkers = [], shipApi = global.SolomonShips;
    if (!shipApi?.resolveSurfaceBattle) return { logs, combatMarkers };

    const axisFleets = (fleets || []).filter((f) => getAllianceKey(f.owner) === 'AXIS' && (f.ships || []).some((sh) => !sh.sunk));
    const alliesFleets = (fleets || []).filter((f) => getAllianceKey(f.owner) === 'ALLIES' && (f.ships || []).some((sh) => !sh.sunk));
    const isNight = phase === 'night';

    axisFleets.forEach((jf) => {
      if (!(jf.ships || []).some((sh) => !sh.sunk)) return;
      const sensJ = getFleetSensors(jf, phase, factions?.[jf.owner]);
      alliesFleets.forEach((uf) => {
        if (!(jf.ships || []).some((sh) => !sh.sunk) || !(uf.ships || []).some((sh) => !sh.sunk) || (jf.type === 'SS' && uf.type === 'SS') || !areFactionsAtWar(jf.owner, uf.owner, eraYear, eraMonth)) return;
        const dist = calcNauticalMiles(jf.lat, jf.lon, uf.lat, uf.lon), sensU = getFleetSensors(uf, phase, factions?.[uf.owner]);
        const involvesPlayer = jf.owner === playerSide || uf.owner === playerSide || isAlliedFaction(jf.owner, playerSide) || isAlliedFaction(uf.owner, playerSide);

        if (jf.type === 'SS' || uf.type === 'SS') {
          const subF = jf.type === 'SS' ? jf : uf, surfF = jf.type === 'SS' ? uf : jf, surfSens = jf.type === 'SS' ? sensU : sensJ;
          const subRange = subF.subDepth === 'surface' ? 8 : subF.subDepth === 'periscope' ? 6 : 0;
          const sonarRange = surfF.aswSweepMode ? Math.max(8, surfSens.sonarNm) : surfSens.sonarNm, maxContact = Math.max(subRange, sonarRange);
          if (dist > maxContact) return;

          let subAttacked = false;
          if (subRange > 0 && dist <= subRange && (subF.subStrikeCooldown || 0) <= 0 && (subF.ships || []).some((sh) => !sh.sunk && (sh.torpCount || 0) > 0) && shipApi.resolveSubmarineAttack) {
            if (subF.waypoints?.length) { subF.waypoints = []; subF.collisionIsland = null; }
            registerFleetSighting(surfF.owner, subF, surfF.short, dist, maxContact, 'fleet', turn, phase, false, false, false, intelCatalog);
            const subLogs = shipApi.resolveSubmarineAttack(subF, surfF, dist, phase, factions, intelCatalog);
            subAttacked = true;
            if (factions?.[subF.owner]) factions[subF.owner].doctrinePoints = (factions[subF.owner].doctrinePoints || 0) + 10;
            if (involvesPlayer) { logs.push(...subLogs); combatMarkers.push({ lat: surfF.lat, lon: surfF.lon, label: `雷撃:${subF.short}→${surfF.short}`, kind: 'submarine' }); }
          }

          if ((surfF.ships || []).some((sh) => !sh.sunk) && (subF.ships || []).some((sh) => !sh.sunk) && (subAttacked || subF.subDepth === 'surface' || (dist <= sonarRange && Math.random() < (surfF.aswSweepMode ? 0.85 : 0.65))) && shipApi.resolveAswCounterAttack) {
            registerFleetSighting(surfF.owner, subF, surfF.short, dist, maxContact, 'fleet', turn, phase, false, false, false, intelCatalog);
            const aswLogs = shipApi.resolveAswCounterAttack(surfF, subF, dist, phase, factions, intelCatalog, Boolean(surfF.aswSweepMode));
            if (aswLogs.length) {
              if (factions?.[surfF.owner]) factions[surfF.owner].doctrinePoints = (factions[surfF.owner].doctrinePoints || 0) + 8;
              if (involvesPlayer) { logs.push(...aswLogs); if (!subAttacked) combatMarkers.push({ lat: subF.lat, lon: subF.lon, label: `対潜:${surfF.short}→${surfF.short}`, kind: 'asw' }); }
            }
          }
          return;
        }

        const engageLimit = isNight ? Math.max(14, Math.min(24, Math.max(sensJ.surfaceEffNm, sensU.surfaceEffNm))) : Math.max(22, Math.min(26, Math.max(sensJ.surfaceEffNm, sensU.surfaceEffNm)));
        if (dist <= engageLimit) {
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
    if (!battleState || battleState.mode !== 'strategic') return { logs: [], reports: [] };
    const shipApi = global.SolomonShips, logs = [], reports = [];
    (seaZones || []).forEach((zone) => {
      const raiders = (battleState.fleets || []).filter((f) => !f.dockedBaseId && f.strategicMission === 'commerce_raiding' && f.strategicZoneId === zone.id && (f.ships || []).some((sh) => !sh.sunk));
      const convoys = (battleState.fleets || []).filter((f) => !f.dockedBaseId && f.type === 'TP' && f.strategicZoneId === zone.id && (f.ships || []).some((sh) => !sh.sunk));
      raiders.forEach((raider) => {
        const targetConvoy = convoys.find((c) => areFactionsAtWar(c.owner, raider.owner, eraYear, eraMonth) && (c.ships || []).some((sh) => !sh.sunk));
        if (!targetConvoy) return;
        const combined = raider.type === 'SS'
          ? [...(shipApi?.resolveSubmarineAttack?.(raider, targetConvoy, 4, 'night', battleState.factions, battleState.intelCatalog) || []), ...(shipApi?.resolveAswCounterAttack?.(targetConvoy, raider, 4, 'day', battleState.factions, battleState.intelCatalog, false) || [])]
          : (shipApi?.resolveSurfaceBattle?.(raider, targetConvoy, 10, 'day', battleState.factions, battleState.intelCatalog) || []);
        logs.push(...combined);
        reports.push({ zoneId: zone.id, zoneName: zone.name || zone.id, raiderName: raider.name, convoyName: targetConvoy.name, tacticalCommand: Boolean(targetConvoy.tacticalCommand && hasConvoyEscortShip(targetConvoy)), logs: combined });
      });
    });
    return { logs, reports };
  }

  function startShipRefit(ship, presetKey, base) {
    const shipApi = global.SolomonShips;
    if (!ship || !base || !shipApi) return { ok: false, reason: '艦艇または泊地データが見つかりません。' };
    if (ship.sunk) return { ok: false, reason: '撃沈された艦艇は改装できません。' };
    if (ship.refitJob) return { ok: false, reason: `${ship.name}はすでに改装工事中です（残${ship.refitJob.daysLeft}日）。` };
    if (ship.repairJob) return { ok: false, reason: `${ship.name}は現在修理ドックに入渠中です。` };

    const sc = shipApi.SHIP_CLASSES[ship.classKey], preset = shipApi.REFIT_PRESETS[presetKey];
    if (!sc || !preset) return { ok: false, reason: '指定された改装プリセットが見つかりません。' };
    if (!(sc.refitOptions || []).includes(presetKey)) return { ok: false, reason: `${ship.name}（${sc.name}）はこの改装に対応していません。` };
    if (shipApi.getShipAppliedMods(ship).includes(presetKey)) return { ok: false, reason: 'すでに施工済みの改装です。' };

    const isFieldMod = preset.kind === 'fieldMod', reqPortLv = isFieldMod ? 2 : 4;
    if ((base.portLv || 0) < reqPortLv) return { ok: false, reason: `この改装には港湾Lv${reqPortLv}以上の${isFieldMod ? '前線泊地' : '軍港・工廠'}が必要です。` };
    const isMajorConversion = Boolean(preset.convertMap);
    const cementCost = isMajorConversion ? 320 : isFieldMod ? 40 : 140;
    const ammoCost = isMajorConversion ? 180 : isFieldMod ? 30 : 90;
    const days = isMajorConversion ? 180 : isFieldMod ? 6 : 18;
    if ((base.cement || 0) < cementCost || (base.ammo || 0) < ammoCost) return { ok: false, reason: `${base.short}の資材が不足しています（必要: セメント${cementCost}・弾薬${ammoCost}）。` };

    base.cement -= cementCost; base.ammo -= ammoCost;
    ship.refitJob = { presetKey, label: preset.label, kind: preset.kind || 'refit', daysLeft: days, baseId: base.id };
    return { ok: true, label: preset.label, days };
  }

  function startShipRepair(ship, base) {
    const shipApi = global.SolomonShips;
    if (!ship || !base || !shipApi) return { ok: false, reason: '艦艇または港湾が見つかりません。' };
    if (ship.sunk) return { ok: false, reason: '撃沈艦は修理できません。' };
    if (ship.repairJob || ship.refitJob) return { ok: false, reason: 'すでに入渠・工事中です。' };
    const st = shipApi.getShipEffectiveStats(ship);
    if (st.severity === 0 && (ship.landingCraftLost || 0) <= 0) return { ok: false, reason: `${ship.name}に修理が必要な損傷箇所はありません。` };
    if ((base.portLv || 0) < 2) return { ok: false, reason: '損傷修理には港湾Lv2以上の施設が必要です。' };

    const cementCost = Math.max(20, st.severity * 45), fuelCost = Math.max(15, st.severity * 30);
    if ((base.cement || 0) < cementCost || (base.fuel || 0) < fuelCost) return { ok: false, reason: `修理資材が不足しています（セメント${cementCost}・燃料${fuelCost}）。` };
    base.cement -= cementCost; base.fuel -= fuelCost;
    const days = Math.max(3, st.severity * 6);
    ship.repairJob = { daysLeft: days, baseId: base.id };
    return { ok: true, days };
  }

  function startShipConstruction(strategicState, base, classKey, customName = '') {
    const world = global.SolomonStrategicWorld, shipApi = global.SolomonShips;
    if (!strategicState || !base || !world || !shipApi) return { ok: false, reason: '造船システムが初期化されていません。' };
    if (!base.isDockyard || (base.portLv || 0) < 4) return { ok: false, reason: `${base.short}には大型造船ドックがありません。` };

    const eraYear = strategicState.eraYear || 1942;
    const entry = (world.SHIP_BUILD_CATALOG || []).find((c) => c.classKey === classKey && (c.owner === base.owner || isAlliedFaction(c.owner, base.owner)));
    if (!entry) return { ok: false, reason: '該当艦級の建造設計図がありません。' };
    if (eraYear < entry.minYear) return { ok: false, reason: `${entry.minYear}年以降に建造可能となる艦級です。` };
    if (world.isCatalogEntryUnlocked && !world.isCatalogEntryUnlocked(entry, strategicState.factions, eraYear)) {
      return { ok: false, reason: '対応する海軍・陸軍技術ツリーの設計研究が未完了のため起工できません。' };
    }

    if (!Array.isArray(strategicState.buildQueue)) strategicState.buildQueue = [];
    if (strategicState.buildQueue.filter((q) => q.baseId === base.id).length >= 3) return { ok: false, reason: `${base.short}の建造船台（最大3隻同時）が満杯です。` };

    const { fuel = 0, ammo = 0, cement = 0 } = entry.cost || {};
    if ((base.fuel || 0) < fuel || (base.ammo || 0) < ammo || (base.cement || 0) < cement) return { ok: false, reason: `${base.short}の建造資材が不足しています（燃料${fuel}・弾薬${ammo}・セメント${cement}）。` };

    base.fuel -= fuel; base.ammo -= ammo; base.cement -= cement;
    const buildSpeedMul = strategicState.factions?.[base.owner]?.techBonuses?.buildSpeedMul || 1.0;
    const effectiveDays = Math.max(15, Math.round(entry.buildDays / buildSpeedMul));
    const seq = (strategicState.buildSeq = (strategicState.buildSeq = (strategicState.buildSeq || 1) + 1));
    const shipName = (customName || '').trim() || `${entry.defaultPrefix}${seq}号`;
    const job = { id: `build_${Date.now()}_${seq}`, baseId: base.id, baseShort: base.short, owner: base.owner, classKey, shipName, daysLeft: effectiveDays, totalDays: effectiveDays };
    strategicState.buildQueue.push(job);
    return { ok: true, job };
  }

  // === 国家備蓄プール＆航空機・陸戦兵器工場生産ロジック ===
  function ensureStrategicStockpile(strategicState) {
    if (!strategicState) return { aircraft: {}, weapons: {} };
    if (!strategicState.stockpile || typeof strategicState.stockpile !== 'object') {
      const world = global.SolomonStrategicWorld;
      strategicState.stockpile = world?.createInitialStockpile
        ? world.createInitialStockpile(strategicState.playerSide || 'JP', strategicState.eraYear || 1935)
        : { aircraft: {}, weapons: {} };
    }
    if (!strategicState.stockpile.aircraft) strategicState.stockpile.aircraft = {};
    if (!strategicState.stockpile.weapons) strategicState.stockpile.weapons = {};
    if (!Array.isArray(strategicState.factoryQueue)) strategicState.factoryQueue = [];
    return strategicState.stockpile;
  }

  function startFactoryProduction(strategicState, base, kind, itemKey) {
    const world = global.SolomonStrategicWorld, airApi = global.SolomonAircraft, groundApi = getGroundApi();
    if (!strategicState || !base || !world) return { ok: false, reason: '工場生産システムが初期化されていません。' };
    const playerSide = strategicState.playerSide || 'JP';
    if (!world.isHomelandBase?.(base, playerSide)) {
      return { ok: false, reason: '航空機工場・陸軍工廠の生産発注は日本本土の工業拠点でのみ実施できます。' };
    }
    ensureStrategicStockpile(strategicState);

    const eraYear = strategicState.eraYear || 1935;
    const catalog = kind === 'aircraft' ? (world.AIRCRAFT_BUILD_CATALOG || []) : (world.GROUND_BUILD_CATALOG || []);
    const entry = catalog.find((c) => (kind === 'aircraft' ? c.airKey === itemKey : c.weaponKey === itemKey) && c.owner === playerSide);
    if (!entry) return { ok: false, reason: '生産対象の設計図が見つかりません。' };
    if (eraYear < entry.minYear || (world.isCatalogEntryUnlocked && !world.isCatalogEntryUnlocked(entry, strategicState.factions, eraYear))) {
      return { ok: false, reason: '技術研究が未完了のため量産開始できません。' };
    }

    if (strategicState.factoryQueue.filter((q) => q.baseId === base.id).length >= 4) {
      return { ok: false, reason: `${base.short}の軍需工場ライン（最大4ライン同時）が満杯です。` };
    }

    const { fuel = 0, ammo = 0, cement = 0 } = entry.cost || {};
    if ((base.fuel || 0) < fuel || (base.ammo || 0) < ammo || (base.cement || 0) < cement) {
      return { ok: false, reason: `${base.short}の生産資材が不足しています（燃料${fuel}・弾薬${ammo}・セメント${cement}）。` };
    }

    base.fuel -= fuel; base.ammo -= ammo; base.cement -= cement;
    const prodMul = strategicState.factions?.[playerSide]?.techBonuses?.industryProdMul || 1.0;
    const effectiveDays = Math.max(6, Math.round(entry.buildDays / Math.sqrt(prodMul)));
    const itemName = kind === 'aircraft'
      ? (airApi?.AIRCRAFT_TYPES?.[itemKey]?.name || itemKey)
      : (groundApi?.GROUND_WEAPON_TYPES?.[itemKey]?.name || itemKey);
    const unitLabel = kind === 'aircraft' ? '機' : '門/両';

    const job = {
      id: `fac_${Date.now()}_${Math.floor(Math.random() * 9999)}`,
      baseId: base.id, baseShort: base.short, owner: playerSide,
      kind, itemKey, itemName, lotSize: entry.lotSize, unitLabel,
      daysLeft: effectiveDays, totalDays: effectiveDays
    };
    strategicState.factoryQueue.push(job);
    return { ok: true, job };
  }

  function deployFromStockpile(strategicState, base, kind, itemKey, targetSpec = 'base', countOverride = null) {
    const world = global.SolomonStrategicWorld, airApi = global.SolomonAircraft, groundApi = getGroundApi(), shipApi = global.SolomonShips;
    if (!strategicState || !base || !world) return { ok: false, reason: 'システムが初期化されていません。' };
    const playerSide = strategicState.playerSide || 'JP';
    if (!world.isHomelandBase?.(base, playerSide)) {
      return { ok: false, reason: '国家備蓄プールからの出し入れは日本本土の拠点（横須賀・呉・佐世保・舞鶴・大湊）内でのみ実施できます。' };
    }

    const pool = ensureStrategicStockpile(strategicState);
    const bucket = kind === 'aircraft' ? pool.aircraft : pool.weapons;
    const avail = bucket[itemKey] || 0;
    if (avail <= 0) return { ok: false, reason: '国家備蓄プールに該当機材の在庫がありません。' };

    if (kind === 'aircraft') {
      const sp = airApi?.AIRCRAFT_TYPES?.[itemKey];
      if (!sp) return { ok: false, reason: '不明な航空機種です。' };
      const reqCount = Math.min(avail, Math.max(1, countOverride || 6));

      if (targetSpec === 'base') {
        if ((base.airbaseLv || 0) <= 0 || !['airfield', 'seaplane'].includes(base.airType)) {
          return { ok: false, reason: `${base.short}には航空機を配備できる飛行場・水上機基地施設がありません。` };
        }
        if (base.airType === 'seaplane' && !sp.isSeaplane) return { ok: false, reason: `${base.short}は水上機基地のため陸上機・艦上機は配備できません。` };
        airApi?.initBaseAirUnits?.(base);
        const cap = (base.airbaseLv || 0) * (base.airType === 'airfield' ? 24 : 12);
        const curTotal = Object.values(base.airUnits || {}).reduce((a, c) => a + (c || 0), 0);
        const room = Math.max(0, cap - curTotal);
        if (room <= 0) return { ok: false, reason: `${base.short}の基地航空隊収容上限（${cap}機）に達しています。` };

        const moveCnt = Math.min(reqCount, room);
        bucket[itemKey] = Math.max(0, avail - moveCnt);
        if (bucket[itemKey] === 0) delete bucket[itemKey];
        base.airUnits[itemKey] = (base.airUnits[itemKey] || 0) + moveCnt;
        return { ok: true, moved: moveCnt, summary: `【備蓄配備】国家備蓄プールから「${sp.name}」${moveCnt}機を${base.short}基地航空隊へ配備しました。` };
      }

      if (String(targetSpec).startsWith('ship:')) {
        const [, fleetId, shipName] = String(targetSpec).split(':');
        const fleet = (strategicState.fleets || []).find((f) => f.id === fleetId && f.owner === playerSide && f.dockedBaseId === base.id);
        const ship = fleet?.ships?.find((sh) => !sh.sunk && sh.name === shipName);
        if (!fleet || !ship || !shipApi) return { ok: false, reason: '対象艦艇がこの本土泊地に入港していません。' };

        const sc = shipApi.SHIP_CLASSES[ship.classKey];
        const st = shipApi.getShipEffectiveStats(ship);
        const airCap = st.airCap || sc?.airCap || 0;
        if (airCap <= 0) return { ok: false, reason: `${ship.name}は航空機を搭載できません。` };
        if (sp.isLarge) return { ok: false, reason: `大型機（${sp.name}）は艦艇に搭載できません。` };
        if (sc?.role === 'CV' && sp.isSeaplane) return { ok: false, reason: `正規空母・軽空母（${ship.name}）には水上機を配備できません。` };
        if (sc?.role !== 'CV' && !sp.isSeaplane) return { ok: false, reason: `${ship.name}（${sc?.name}）には水上偵察機・観測機のみ搭載可能です。` };

        airApi?.initShipAirUnits?.(ship);
        const curTotal = Object.values(ship.airUnits || {}).reduce((a, c) => a + (c || 0), 0);
        const room = Math.max(0, airCap - curTotal);
        if (room <= 0) return { ok: false, reason: `${ship.name}の搭載機定数（${airCap}機）が満杯です（先に旧式機をプールへ回収してください）。` };

        const moveCnt = Math.min(reqCount, room);
        bucket[itemKey] = Math.max(0, avail - moveCnt);
        if (bucket[itemKey] === 0) delete bucket[itemKey];
        ship.airUnits[itemKey] = (ship.airUnits[itemKey] || 0) + moveCnt;
        return { ok: true, moved: moveCnt, summary: `【艦載機配備】国家備蓄プールから「${sp.name}」${moveCnt}機を${base.short}在泊中の${ship.name}へ搭載しました。` };
      }
      return { ok: false, reason: '配備先が正しく指定されていません。' };
    }

    // 陸戦兵器の本土駐留部隊への配備
    const wp = groundApi?.GROUND_WEAPON_TYPES?.[itemKey];
    if (!wp) return { ok: false, reason: '不明な陸戦兵器です。' };
    const moveCnt = Math.min(avail, Math.max(1, countOverride || 4));
    if (!Array.isArray(base.groundUnits)) base.groundUnits = [];
    let unit = base.groundUnits.find((u) => u.owner === playerSide && !u.marching);
    if (!unit) {
      unit = { id: `${base.id}_garrison_${Date.now()}`, name: `${base.short}防衛部隊`, owner: playerSide, category: 'infantry', manpower: 800, orgPct: 100, equipment: {} };
      base.groundUnits.push(unit);
    }
    if (!unit.equipment) unit.equipment = {};
    bucket[itemKey] = Math.max(0, avail - moveCnt);
    if (bucket[itemKey] === 0) delete bucket[itemKey];
    unit.equipment[itemKey] = (unit.equipment[itemKey] || 0) + moveCnt;
    return { ok: true, moved: moveCnt, summary: `【陸戦兵器配備】国家備蓄プールから「${wp.name}」${moveCnt}門/両を${base.short}の${unit.name}へ配備しました。` };
  }

  function retrieveToStockpile(strategicState, base, kind, itemKey, sourceSpec = 'base', countOverride = null) {
    const world = global.SolomonStrategicWorld, airApi = global.SolomonAircraft, groundApi = getGroundApi();
    if (!strategicState || !base || !world) return { ok: false, reason: 'システムが初期化されていません。' };
    const playerSide = strategicState.playerSide || 'JP';
    if (!world.isHomelandBase?.(base, playerSide)) {
      return { ok: false, reason: '国家備蓄プールからの出し入れは日本本土の拠点（横須賀・呉・佐世保・舞鶴・大湊）内でのみ実施できます。' };
    }

    const pool = ensureStrategicStockpile(strategicState);
    if (kind === 'aircraft') {
      const sp = airApi?.AIRCRAFT_TYPES?.[itemKey];
      if (!sp) return { ok: false, reason: '不明な航空機種です。' };

      if (sourceSpec === 'base') {
        const cur = base.airUnits?.[itemKey] || 0;
        if (cur <= 0) return { ok: false, reason: `${base.short}に該当機体が配備されていません。` };
        const take = Math.min(cur, Math.max(1, countOverride || cur));
        base.airUnits[itemKey] = Math.max(0, cur - take);
        if (base.airUnits[itemKey] === 0) delete base.airUnits[itemKey];
        pool.aircraft[itemKey] = (pool.aircraft[itemKey] || 0) + take;
        return { ok: true, moved: take, summary: `【備蓄回収】${base.short}基地航空隊から「${sp.name}」${take}機を国家備蓄プールへ回収しました。` };
      }

      if (String(sourceSpec).startsWith('ship:')) {
        const [, fleetId, shipName] = String(sourceSpec).split(':');
        const fleet = (strategicState.fleets || []).find((f) => f.id === fleetId && f.owner === playerSide && f.dockedBaseId === base.id);
        const ship = fleet?.ships?.find((sh) => !sh.sunk && sh.name === shipName);
        if (!fleet || !ship) return { ok: false, reason: '対象艦艇がこの本土泊地に入港していません。' };
        const cur = ship.airUnits?.[itemKey] || 0;
        if (cur <= 0) return { ok: false, reason: `${ship.name}に該当機体が搭載されていません。` };
        const take = Math.min(cur, Math.max(1, countOverride || cur));
        ship.airUnits[itemKey] = Math.max(0, cur - take);
        if (ship.airUnits[itemKey] === 0) delete ship.airUnits[itemKey];
        pool.aircraft[itemKey] = (pool.aircraft[itemKey] || 0) + take;
        return { ok: true, moved: take, summary: `【艦載機回収】${ship.name}から「${sp.name}」${take}機を国家備蓄プールへ回収しました。` };
      }
      return { ok: false, reason: '回収元が正しく指定されていません。' };
    }

    const wp = groundApi?.GROUND_WEAPON_TYPES?.[itemKey];
    if (!wp) return { ok: false, reason: '不明な陸戦兵器です。' };
    const unit = (base.groundUnits || []).find((u) => u.owner === playerSide && !u.marching && (u.equipment?.[itemKey] || 0) > 0);
    if (!unit) return { ok: false, reason: `${base.short}の駐留部隊に該当装備がありません。` };
    const cur = unit.equipment[itemKey] || 0;
    const take = Math.min(cur, Math.max(1, countOverride || Math.min(cur, 4)));
    unit.equipment[itemKey] = Math.max(0, cur - take);
    if (unit.equipment[itemKey] === 0) delete unit.equipment[itemKey];
    pool.weapons[itemKey] = (pool.weapons[itemKey] || 0) + take;
    return { ok: true, moved: take, summary: `【装備回収】${base.short}駐留部隊から「${wp.name}」${take}門/両を国家備蓄プールへ回収しました。` };
  }

  function scrapFromStockpile(strategicState, base, kind, itemKey, countOverride = null) {
    const world = global.SolomonStrategicWorld, airApi = global.SolomonAircraft, groundApi = getGroundApi();
    if (!strategicState || !base || !world) return { ok: false, reason: 'システムが初期化されていません。' };
    const playerSide = strategicState.playerSide || 'JP';
    if (!world.isHomelandBase?.(base, playerSide)) {
      return { ok: false, reason: '国家備蓄プールの機材解体・資源化は日本本土の拠点内でのみ実施できます。' };
    }

    const pool = ensureStrategicStockpile(strategicState);
    const bucket = kind === 'aircraft' ? pool.aircraft : pool.weapons;
    const avail = bucket[itemKey] || 0;
    if (avail <= 0) return { ok: false, reason: '備蓄プールに解体対象の在庫がありません。' };

    const catalog = kind === 'aircraft' ? (world.AIRCRAFT_BUILD_CATALOG || []) : (world.GROUND_BUILD_CATALOG || []);
    const entry = catalog.find((c) => (kind === 'aircraft' ? c.airKey === itemKey : c.weaponKey === itemKey));
    const lotSize = entry?.lotSize || 6;
    const scrapCnt = Math.min(avail, Math.max(1, countOverride || lotSize));
    const ratio = scrapCnt / Math.max(1, lotSize);
    const gain = entry?.scrapGain || { fuel: 20, ammo: 25, cement: 30 };

    const addFuel = Math.max(5, Math.round((gain.fuel || 20) * ratio));
    const addAmmo = Math.max(5, Math.round((gain.ammo || 25) * ratio));
    const addCement = Math.max(5, Math.round((gain.cement || 30) * ratio));

    bucket[itemKey] = Math.max(0, avail - scrapCnt);
    if (bucket[itemKey] === 0) delete bucket[itemKey];

    const maxS = getBaseMaxStock(base);
    base.fuel = Math.min(maxS.fuel || 99999, (base.fuel || 0) + addFuel);
    base.ammo = Math.min(maxS.ammo || 99999, (base.ammo || 0) + addAmmo);
    base.cement = Math.min(maxS.cement || 99999, (base.cement || 0) + addCement);

    const itemName = kind === 'aircraft'
      ? (airApi?.AIRCRAFT_TYPES?.[itemKey]?.name || itemKey)
      : (groundApi?.GROUND_WEAPON_TYPES?.[itemKey]?.name || itemKey);
    return {
      ok: true,
      summary: `【機材解体・資源回収】国家備蓄プールの「${itemName}」${scrapCnt}${kind === 'aircraft' ? '機' : '門/両'}を解体し、${base.short}へ資源還元（燃料+${addFuel}・弾薬+${addAmmo}・セメント+${addCement}）。`
    };
  }

  function donateFromStockpile(strategicState, base, targetSide, kind, itemKey, countOverride = null) {
    const world = global.SolomonStrategicWorld, airApi = global.SolomonAircraft, groundApi = getGroundApi();
    if (!strategicState || !base || !world) return { ok: false, reason: 'システムが初期化されていません。' };
    const playerSide = strategicState.playerSide || 'JP';
    if (!world.isHomelandBase?.(base, playerSide)) {
      return { ok: false, reason: '他国への機材供与は日本本土の拠点内でのみ手続き可能です。' };
    }
    if (!targetSide || targetSide === playerSide || !isAlliedFaction(targetSide, playerSide)) {
      return { ok: false, reason: '供与先は同盟・友好陣営（満州国・タイ・ドイツ・イタリア）のみ選択できます。' };
    }

    const pool = ensureStrategicStockpile(strategicState);
    const bucket = kind === 'aircraft' ? pool.aircraft : pool.weapons;
    const avail = bucket[itemKey] || 0;
    if (avail <= 0) return { ok: false, reason: '備蓄プールに供与対象の在庫がありません。' };

    const catalog = kind === 'aircraft' ? (world.AIRCRAFT_BUILD_CATALOG || []) : (world.GROUND_BUILD_CATALOG || []);
    const entry = catalog.find((c) => (kind === 'aircraft' ? c.airKey === itemKey : c.weaponKey === itemKey));
    const donateCnt = Math.min(avail, Math.max(1, countOverride || (entry?.lotSize || 6)));

    bucket[itemKey] = Math.max(0, avail - donateCnt);
    if (bucket[itemKey] === 0) delete bucket[itemKey];

    const allyBases = (strategicState.bases || []).filter((b) => b.owner === targetSide);
    const dstBase = allyBases.sort((a, b) => (b.portLv || 0) - (a.portLv || 0))[0] || null;
    if (dstBase) {
      if (kind === 'aircraft') {
        airApi?.initBaseAirUnits?.(dstBase);
        dstBase.airUnits[itemKey] = (dstBase.airUnits[itemKey] || 0) + donateCnt;
      } else {
        if (!Array.isArray(dstBase.groundUnits)) dstBase.groundUnits = [];
        let u = dstBase.groundUnits.find((x) => x.owner === targetSide);
        if (!u) {
          u = { id: `${dstBase.id}_aid_${Date.now()}`, name: `${ownerLabel(targetSide)} 供与装備隊`, owner: targetSide, category: 'infantry', manpower: 900, orgPct: 100, equipment: {} };
          dstBase.groundUnits.push(u);
        }
        if (!u.equipment) u.equipment = {};
        u.equipment[itemKey] = (u.equipment[itemKey] || 0) + donateCnt;
      }
    }

    const gainedDocPts = Math.min(6, Math.max(2, Math.round(donateCnt * 0.35)));
    if (strategicState.factions?.[playerSide]) {
      strategicState.factions[playerSide].doctrinePoints = Number(((strategicState.factions[playerSide].doctrinePoints || 0) + gainedDocPts).toFixed(2));
    }

    const itemName = kind === 'aircraft'
      ? (airApi?.AIRCRAFT_TYPES?.[itemKey]?.name || itemKey)
      : (groundApi?.GROUND_WEAPON_TYPES?.[itemKey]?.name || itemKey);
    return {
      ok: true,
      gainedDocPts,
      summary: `【同盟国供与】国家備蓄プールから「${itemName}」${donateCnt}${kind === 'aircraft' ? '機' : '門/両'}を${ownerLabel(targetSide)}${dstBase ? `（${dstBase.short}配備）` : ''}へ供与しました（軍事顧問報告により戦訓ポイント +${gainedDocPts}pt 獲得）。`
    };
  }

  // === 海上輸送（分解梱包積載・揚陸配備・空母片道発進補充）＆基地間空輸（フェリー移動） ===
  function loadPoolEquipmentToFleet(strategicState, fleet, base, kind, itemKey, count = 6) {
    const world = global.SolomonStrategicWorld, airApi = global.SolomonAircraft, groundApi = getGroundApi();
    if (!strategicState || !fleet || !base || !world) return { ok: false, reason: '輸送システムが初期化されていません。' };
    const playerSide = strategicState.playerSide || 'JP';
    if (!world.isHomelandBase?.(base, playerSide)) {
      return { ok: false, reason: '国家備蓄プールからの機材積載は日本本土の拠点（横須賀・呉・佐世保・舞鶴・大湊）でのみ実施できます。' };
    }
    if (fleet.dockedBaseId !== base.id) return { ok: false, reason: `${fleet.short}を先に${base.short}へ入港させてください。` };

    const pool = ensureStrategicStockpile(strategicState);
    const bucket = kind === 'aircraft' ? pool.aircraft : pool.weapons;
    const avail = bucket[itemKey] || 0;
    if (avail <= 0) return { ok: false, reason: '国家備蓄プールに在庫がありません。' };

    const cap = getFleetCargoCapacity(fleet);
    const used = getFleetUsedCargoWeight(fleet);
    const unitWeight = kind === 'aircraft' ? 8 : 5;
    const maxByCap = Math.floor(Math.max(0, cap.maxSupply - used) / unitWeight);
    if (maxByCap <= 0) return { ok: false, reason: `${fleet.short}の貨物積載容量（${used}/${cap.maxSupply}）に空きがありません（輸送船や水上機母艦を編入してください）。` };

    const moveCnt = Math.min(avail, maxByCap, Math.max(1, count));
    bucket[itemKey] = Math.max(0, avail - moveCnt);
    if (bucket[itemKey] === 0) delete bucket[itemKey];

    if (!fleet.equipmentCargo) fleet.equipmentCargo = { aircraft: {}, weapons: {} };
    if (!fleet.equipmentCargo.aircraft) fleet.equipmentCargo.aircraft = {};
    if (!fleet.equipmentCargo.weapons) fleet.equipmentCargo.weapons = {};
    const dstBucket = kind === 'aircraft' ? fleet.equipmentCargo.aircraft : fleet.equipmentCargo.weapons;
    dstBucket[itemKey] = (dstBucket[itemKey] || 0) + moveCnt;

    const itemName = kind === 'aircraft'
      ? (airApi?.AIRCRAFT_TYPES?.[itemKey]?.name || itemKey)
      : (groundApi?.GROUND_WEAPON_TYPES?.[itemKey]?.name || itemKey);
    return {
      ok: true,
      moved: moveCnt,
      summary: `【輸送機材積載】国家備蓄プールから「${itemName}」${moveCnt}${kind === 'aircraft' ? '機（分解梱包）' : '門/両'}を${fleet.short}へ積載しました。`
    };
  }

  function unloadFleetEquipmentToBase(strategicState, fleet, base) {
    const world = global.SolomonStrategicWorld, airApi = global.SolomonAircraft, groundApi = getGroundApi();
    if (!strategicState || !fleet || !base) return { ok: false, reason: '輸送データが見つかりません。' };
    if (!fleet.dockedBaseId && calcNauticalMiles(fleet.lat, fleet.lon, base.lat, base.lon) > 45) {
      return { ok: false, reason: `${base.short}へ接岸または近接（45nm以内）していません。` };
    }
    if (base.owner !== fleet.owner && !isAlliedFaction(base.owner, fleet.owner)) {
      return { ok: false, reason: '自軍・同盟軍の拠点にのみ揚陸できます。' };
    }

    const eqAir = fleet.equipmentCargo?.aircraft || {}, eqWp = fleet.equipmentCargo?.weapons || {};
    const airKeys = Object.keys(eqAir).filter((k) => (eqAir[k] || 0) > 0);
    const wpKeys = Object.keys(eqWp).filter((k) => (eqWp[k] || 0) > 0);
    if (!airKeys.length && !wpKeys.length) return { ok: false, reason: `${fleet.short}に積載中の航空機・陸戦兵器がありません。` };

    const isHomeland = Boolean(world?.isHomelandBase?.(base, fleet.owner));
    const pool = ensureStrategicStockpile(strategicState);
    const unloadedNotes = [];

    if (airKeys.length) {
      const hasAirFac = ['airfield', 'seaplane'].includes(base.airType) && (base.airbaseLv || 0) > 0;
      const airCap = hasAirFac ? (base.airbaseLv || 0) * (base.airType === 'airfield' ? 24 : 12) : 0;
      airApi?.initBaseAirUnits?.(base);

      airKeys.forEach((ak) => {
        const cnt = eqAir[ak] || 0;
        const sp = airApi?.AIRCRAFT_TYPES?.[ak];
        if (hasAirFac && !(base.airType === 'seaplane' && !sp?.isSeaplane)) {
          const curAir = Object.values(base.airUnits || {}).reduce((a, c) => a + (c || 0), 0);
          const take = Math.min(cnt, Math.max(0, airCap - curAir));
          if (take > 0) {
            base.airUnits[ak] = (base.airUnits[ak] || 0) + take;
            eqAir[ak] -= take;
            unloadedNotes.push(`${sp?.short || ak} ${take}機（現地組立・配備）`);
          }
        }
        if ((eqAir[ak] || 0) > 0 && isHomeland) {
          const rem = eqAir[ak];
          pool.aircraft[ak] = (pool.aircraft[ak] || 0) + rem;
          eqAir[ak] = 0;
          unloadedNotes.push(`${sp?.short || ak} ${rem}機（国家備蓄プールへ返納）`);
        }
        if ((eqAir[ak] || 0) <= 0) delete eqAir[ak];
      });
    }

    if (wpKeys.length) {
      if (isHomeland) {
        wpKeys.forEach((wk) => {
          const cnt = eqWp[wk] || 0;
          pool.weapons[wk] = (pool.weapons[wk] || 0) + cnt;
          delete eqWp[wk];
          unloadedNotes.push(`${groundApi?.GROUND_WEAPON_TYPES?.[wk]?.name || wk} ${cnt}門/両（備蓄プール返納）`);
        });
      } else {
        if (!Array.isArray(base.groundUnits)) base.groundUnits = [];
        let gUnit = base.groundUnits.find((u) => (u.owner === fleet.owner || isAlliedFaction(u.owner, fleet.owner)) && !u.marching);
        if (!gUnit) {
          gUnit = { id: `${base.id}_garrison_${Date.now()}`, name: `${base.short}防衛部隊`, owner: base.owner, category: 'infantry', manpower: 600, orgPct: 100, equipment: {} };
          base.groundUnits.push(gUnit);
        }
        if (!gUnit.equipment) gUnit.equipment = {};
        wpKeys.forEach((wk) => {
          const cnt = eqWp[wk] || 0;
          gUnit.equipment[wk] = (gUnit.equipment[wk] || 0) + cnt;
          delete eqWp[wk];
          unloadedNotes.push(`${groundApi?.GROUND_WEAPON_TYPES?.[wk]?.name || wk} ${cnt}門/両（守備隊配備）`);
        });
      }
    }

    if (!unloadedNotes.length) {
      return { ok: false, reason: `${base.short}には航空機を受け入れる飛行場施設がないか、収容上限に達しています。` };
    }
    return {
      ok: true,
      summary: `【輸送機材揚陸】${fleet.short}から${base.short}へ揚陸完了（${unloadedNotes.join('・')}）。`
    };
  }

  // 空母・水上機母艦からの完成機片道発進補充（外地拠点への艦載機移管）
  function transferCarrierAirToBase(fleet, base, airKey, count = 6) {
    const airApi = global.SolomonAircraft, shipApi = global.SolomonShips;
    if (!fleet || !base || !airApi || !shipApi) return { ok: false, reason: '艦隊または拠点が見つかりません。' };
    if (base.owner !== fleet.owner && !isAlliedFaction(base.owner, fleet.owner)) return { ok: false, reason: '自軍・同盟軍の拠点にのみ補充できます。' };
    if (!fleet.dockedBaseId && calcNauticalMiles(fleet.lat, fleet.lon, base.lat, base.lon) > 85) {
      return { ok: false, reason: `${base.short}の航空発進圏内（85nm以内）に接近していません。` };
    }
    const sp = airApi.AIRCRAFT_TYPES?.[airKey];
    if (!sp) return { ok: false, reason: '不明な機種です。' };
    if (!['airfield', 'seaplane'].includes(base.airType) || (base.airbaseLv || 0) <= 0) {
      return { ok: false, reason: `${base.short}には航空機を受け入れる飛行場・水上機基地がありません。` };
    }
    if (base.airType === 'seaplane' && !sp.isSeaplane) return { ok: false, reason: `${base.short}は水上機基地のため艦上機は着陸できません。` };

    airApi.initBaseAirUnits?.(base);
    const airCap = (base.airbaseLv || 0) * (base.airType === 'airfield' ? 24 : 12);
    const curBaseAir = Object.values(base.airUnits || {}).reduce((a, c) => a + (c || 0), 0);
    const room = Math.max(0, airCap - curBaseAir);
    if (room <= 0) return { ok: false, reason: `${base.short}の基地航空隊収容上限（${airCap}機）が満杯です。` };

    let availOnFleet = 0;
    (fleet.ships || []).forEach((sh) => { if (!sh.sunk) availOnFleet += sh.airUnits?.[airKey] || 0; });
    if (availOnFleet <= 0) return { ok: false, reason: `${fleet.short}に該当機種が搭載されていません。` };

    const moveCnt = Math.min(availOnFleet, room, Math.max(1, count));
    let rem = moveCnt;
    (fleet.ships || []).forEach((sh) => {
      if (rem <= 0 || sh.sunk || !(sh.airUnits?.[airKey] > 0)) return;
      const take = Math.min(sh.airUnits[airKey], rem);
      sh.airUnits[airKey] -= take;
      if (sh.airUnits[airKey] <= 0) delete sh.airUnits[airKey];
      rem -= take;
    });
    base.airUnits[airKey] = (base.airUnits[airKey] || 0) + moveCnt;
    return {
      ok: true,
      moved: moveCnt,
      summary: `【艦載機空輸補充】${fleet.short}から「${sp.name}」${moveCnt}機が発艦し、${base.short}基地航空隊へ着陸・編入しました。`
    };
  }

  // 基地間自力空輸（フェリー移動：増槽装備2倍航続距離内、燃料消費＆長距離洋上損耗リスクあり）
  function ferryAircraftBetweenBases(strategicState, fromBase, toBase, airKey, count = 6) {
    const airApi = global.SolomonAircraft;
    if (!strategicState || !fromBase || !toBase || !airApi) return { ok: false, reason: '空輸システムが初期化されていません。' };
    if (fromBase.id === toBase.id) return { ok: false, reason: '出発拠点と到着拠点が同じです。' };
    if (fromBase.owner !== toBase.owner && !isAlliedFaction(fromBase.owner, toBase.owner)) {
      return { ok: false, reason: '自軍・同盟軍の航空基地間でのみ空輸できます。' };
    }
    const sp = airApi.AIRCRAFT_TYPES?.[airKey];
    if (!sp) return { ok: false, reason: '不明な機種です。' };

    const curFrom = fromBase.airUnits?.[airKey] || 0;
    if (curFrom <= 0) return { ok: false, reason: `${fromBase.short}に該当機体が配備されていません。` };

    if (!['airfield', 'seaplane'].includes(toBase.airType) || (toBase.airbaseLv || 0) <= 0) {
      return { ok: false, reason: `${toBase.short}には着陸可能な飛行場・水上機基地がありません。` };
    }
    if (toBase.airType === 'seaplane' && !sp.isSeaplane) {
      return { ok: false, reason: `${toBase.short}は水上機基地のため陸上機・艦上機は空輸着陸できません。` };
    }
    if (toBase.airType === 'airfield' && (toBase.runwayDamage || 0) >= 85) {
      return { ok: false, reason: `${toBase.short}は滑走路大破のため空輸着陸できません。` };
    }

    const techRangeMul = strategicState.factions?.[fromBase.owner]?.techBonuses?.airRangeMul || 1.0;
    const maxFerryNm = Math.round((sp.rangeNm || 350) * 2.0 * techRangeMul);
    const distNm = Math.round(calcNauticalMiles(fromBase.lat, fromBase.lon, toBase.lat, toBase.lon));
    if (distNm > maxFerryNm) {
      return { ok: false, reason: `距離${distNm}nmは「${sp.short}」の増槽フェリー航続限界（${maxFerryNm}nm）を超えています。途中の島嶼基地へ中継するか輸送船団で運んでください。` };
    }

    airApi.initBaseAirUnits?.(toBase);
    const toCap = (toBase.airbaseLv || 0) * (toBase.airType === 'airfield' ? 24 : 12);
    const curTo = Object.values(toBase.airUnits || {}).reduce((a, c) => a + (c || 0), 0);
    const room = Math.max(0, toCap - curTo);
    if (room <= 0) return { ok: false, reason: `${toBase.short}の基地航空隊収容上限（${toCap}機）が満杯です。` };

    const sendCnt = Math.min(curFrom, room, Math.max(1, count));
    const fuelCost = Math.max(10, Math.round(sendCnt * (distNm / 120) * (sp.isLarge ? 4.5 : 2.5)));
    if ((fromBase.fuel || 0) < fuelCost) {
      return { ok: false, reason: `${fromBase.short}の空輸用燃料が不足しています（必要燃料: ${fuelCost} / 現在: ${fromBase.fuel}）。` };
    }

    // 長距離洋上空輸時の天候・航法事故判定（600nm超で発生、大型機・飛行艇は半減）
    let lostCnt = 0;
    if (distNm > 600 && !sp.isSeaplane && !sp.isLarge) {
      const riskPerPlane = Math.min(0.14, ((distNm - 600) / 1000) * 0.11);
      for (let i = 0; i < sendCnt; i++) {
        if (Math.random() < riskPerPlane) lostCnt++;
      }
      if (lostCnt >= sendCnt) lostCnt = Math.max(0, sendCnt - 1);
    }

    const arrivedCnt = sendCnt - lostCnt;
    fromBase.fuel -= fuelCost;
    fromBase.airUnits[airKey] = Math.max(0, curFrom - sendCnt);
    if (fromBase.airUnits[airKey] <= 0) delete fromBase.airUnits[airKey];
    toBase.airUnits[airKey] = (toBase.airUnits[airKey] || 0) + arrivedCnt;

    const lossNote = lostCnt > 0 ? `（⚠ 長距離洋上空輸中の悪天候・航法失宜により${lostCnt}機が未着・喪失）` : '';
    return {
      ok: true,
      arrivedCnt,
      lostCnt,
      summary: `【基地間空輸完了】${fromBase.short}から${toBase.short}（${distNm}nm）へ「${sp.name}」${sendCnt}機が空輸発進し、${arrivedCnt}機が到着配備されました（燃料-${fuelCost}）${lossNote}。`
    };
  }

  function processStrategicTurn(strategicState) {
    const logs = [], world = global.SolomonStrategicWorld, shipApi = global.SolomonShips, treeApi = getTreeApi();
    if (!strategicState || !world) return { logs, pendingEncounters: [], triggeredEvents: [] };

    const days = strategicState.strategicTurnDays || 3, nextTurn = (strategicState.currentTurn || 1) + 1;
    strategicState.currentTurn = nextTurn;
    const dateInfo = world.getStrategicDateInfo(nextTurn, days);
    strategicState.eraYear = dateInfo.year; strategicState.eraMonth = dateInfo.month;
    const playerSide = strategicState.playerSide || 'JP', triggeredEvents = [];
    ensureStrategicStockpile(strategicState);

    if (!Array.isArray(strategicState.triggeredEventIds)) strategicState.triggeredEventIds = [];
    (world.STRATEGIC_TIMELINE_EVENTS || []).forEach((ev) => {
      if (!strategicState.triggeredEventIds.includes(ev.id) && (dateInfo.year > ev.year || (dateInfo.year === ev.year && dateInfo.month >= ev.month))) {
        strategicState.triggeredEventIds.push(ev.id); triggeredEvents.push(ev);
        const rewardPts = ev.doctrinePoints || 0;
        if (rewardPts > 0 && strategicState.factions?.[playerSide]) {
          strategicState.factions[playerSide].doctrinePoints = Number(((strategicState.factions[playerSide].doctrinePoints || 0) + rewardPts).toFixed(2));
        }
        if (ev.id === 'ev_1935_4th_fleet' && shipApi) {
          const targetFleet = (strategicState.fleets || []).find((f) => f.owner === 'JP' && (f.ships || []).some((sh) => !sh.sunk));
          const victim = targetFleet?.ships?.find((sh) => !sh.sunk && ['DD', 'CA', 'CL'].includes(shipApi.SHIP_CLASSES[sh.classKey]?.role));
          if (victim) {
            shipApi.ensureShipState(victim);
            const hullPart = victim.parts.find((p) => p.type === 'hull');
            if (hullPart) hullPart.hp = Math.max(45, hullPart.hp - 35);
          }
        }
        const ptsSuffix = rewardPts > 0 ? `（戦訓ポイント +${rewardPts}pt 獲得）` : '';
        logs.push(`【歴史イベント・${ev.year}年${ev.month}月】${ev.title} — ${ev.desc}${ptsSuffix}`);
      }
    });

    (strategicState.bases || []).forEach((b) => {
      if (b.owner === 'NEUTRAL' || !b.prodPerTurn) return;
      const maxS = getBaseMaxStock(b);
      const prodMul = strategicState.factions?.[b.owner]?.techBonuses?.industryProdMul || 1.0;
      SUPPLY_TYPES.forEach(({ key }) => {
        const add = Math.round((b.prodPerTurn[key] || 0) * prodMul);
        if (add > 0) b[key] = Math.min(maxS[key] || 99999, (b[key] || 0) + add);
      });
    });

    if (treeApi.advanceFactionResearchAndDoctrine) {
      logs.push(...treeApi.advanceFactionResearchAndDoctrine(strategicState, days, false));
      treeApi.advanceFactionResearchAndDoctrine(strategicState, days, true);
    }

    // 航空機工場・陸軍工廠の生産進行（完了時は国家備蓄プールへ保管）
    if (Array.isArray(strategicState.factoryQueue) && strategicState.factoryQueue.length > 0) {
      const doneFac = [];
      strategicState.factoryQueue.forEach((job) => { job.daysLeft = Math.max(0, job.daysLeft - days); if (job.daysLeft === 0) doneFac.push(job); });
      strategicState.factoryQueue = strategicState.factoryQueue.filter((j) => j.daysLeft > 0);
      doneFac.forEach((job) => {
        const pool = ensureStrategicStockpile(strategicState);
        const bucket = job.kind === 'aircraft' ? pool.aircraft : pool.weapons;
        bucket[job.itemKey] = (bucket[job.itemKey] || 0) + job.lotSize;
        if (job.owner === playerSide) {
          logs.push(`【工場生産完了】${job.baseShort}工場にて「${job.itemName}」${job.lotSize}${job.unitLabel}が竣工し、国家備蓄プールへ入庫しました。`);
        }
      });
    }

    // 新造艦建造進行（竣工時は国家備蓄プールではなく工廠のある港湾へ直接格納）
    if (Array.isArray(strategicState.buildQueue)) {
      const doneJobs = [];
      strategicState.buildQueue.forEach((job) => { job.daysLeft = Math.max(0, job.daysLeft - days); if (job.daysLeft === 0) doneJobs.push(job); });
      strategicState.buildQueue = strategicState.buildQueue.filter((j) => j.daysLeft > 0);
      doneJobs.forEach((job) => {
        const homeBase = (strategicState.bases || []).find((b) => b.id === job.baseId);
        if (!homeBase || !shipApi) return;
        const sc = shipApi.SHIP_CLASSES[job.classKey];
        const newShip = shipApi.ensureShipState({ name: job.shipName, classKey: job.classKey, mods: [], airUnits: {} });
        const isSub = sc?.role === 'SS';
        strategicState.fleets.push(cloneFleetDef({
          id: `commissioned_${Date.now()}_${Math.floor(Math.random() * 999)}`, name: `${job.shipName}隊`, short: job.shipName, owner: job.owner,
          type: isSub ? 'SS' : (sc?.role || 'DD'), formation: 'double_column', lat: homeBase.lat, lon: homeBase.lon,
          strategicZoneId: homeBase.zoneId || 'zone_home_islands', dockedBaseId: homeBase.id, speedMode: 'cruise', radioSilence: true,
          fuel: 1200, maxFuel: 1200, baseFuelPerHour: 10, maxFuelMultiplier: 1.8, ships: [newShip]
        }, getEraMaxShips(dateInfo.year, isSub, strategicState.factions?.[job.owner])));
        if (job.owner === playerSide) {
          const airNote = (sc?.airCap || 0) > 0 ? '（艦載機未搭載・本土泊地にて備蓄プールから配備可）' : '';
          logs.push(`【新造艦竣工】${homeBase.short}工廠にて「${job.shipName}」が竣工・入港就役しました${airNote}！`);
        }
      });
    }

    (strategicState.fleets || []).forEach((f) => {
      (f.ships || []).forEach((sh) => {
        if (sh.sunk) return;
        if (sh.refitJob && (sh.refitJob.daysLeft = Math.max(0, sh.refitJob.daysLeft - days)) === 0) {
          const { presetKey: pk, label: lbl, kind } = sh.refitJob;
          const preset = shipApi.REFIT_PRESETS?.[pk];
          if (preset?.convertMap?.[sh.classKey]) {
            sh.classKey = preset.convertMap[sh.classKey];
            sh.refits = (sh.refits || []).filter((m) => m !== pk);
            sh.mods = shipApi.getShipAppliedMods(sh);
            sh.parts = shipApi.createShipParts(sh.classKey, sh.mods);
            if (!sh.airUnits) sh.airUnits = {};
          } else {
            if (kind === 'fieldMod') sh.fieldMods = Array.from(new Set([...(sh.fieldMods || []), pk]));
            else sh.refits = Array.from(new Set([...(sh.refits || []), pk]));
            sh.mods = shipApi.getShipAppliedMods(sh);
            sh.parts = shipApi.createShipParts(sh.classKey, sh.mods);
          }
          sh.refitJob = null;
          if (f.owner === playerSide) logs.push(`【兵装改装完了】${sh.name}の「${lbl}」工事が完了しました！`);
        }
        if (sh.repairJob && (sh.repairJob.daysLeft = Math.max(0, sh.repairJob.daysLeft - days)) === 0) {
          (sh.parts || []).forEach((p) => Object.assign(p, { hp: 100, fire: 0, flood: 0, submerged: false }));
          sh.listDeg = 0; sh.counterFloodCount = 0; sh.landingCraftLost = 0; sh.repairJob = null;
          if (f.owner === playerSide) logs.push(`【修理完了】${sh.name}の損傷復旧工事が完了し戦列へ復帰しました！`);
        }
      });
      f.type = shipApi.inferFleetTypeFromShips ? shipApi.inferFleetTypeFromShips(f.ships) : f.type;

      const hasBusyShip = (f.ships || []).some((sh) => !sh.sunk && (sh.refitJob || sh.repairJob));
      if (f.waypoints?.length && !hasBusyShip) {
        if (f.dockedBaseId) f.dockedBaseId = null;
        let remNm = getFleetMovementSpec(f, strategicState.factions?.[f.owner]).speedKt * 72;
        while (remNm > 1 && f.waypoints.length) {
          const wp = f.waypoints[0], dist = calcNauticalMiles(f.lat, f.lon, wp[0], wp[1]);
          if (dist <= remNm) { f.lat = wp[0]; f.lon = wp[1]; f.waypoints.shift(); remNm -= dist; }
          else { const r = remNm / dist; f.lat += (wp[0] - f.lat) * r; f.lon += (wp[1] - f.lon) * r; remNm = 0; }
        }
        const nearestZone = (world.STRATEGIC_SEA_ZONES || []).map((z) => ({ z, d: calcNauticalMiles(f.lat, f.lon, z.lat, z.lon) })).sort((a, b) => a.d - b.d)[0]?.z;
        if (nearestZone) f.strategicZoneId = nearestZone.id;
      }

      if (f.dockedBaseId) {
        const dockBase = (strategicState.bases || []).find((b) => b.id === f.dockedBaseId && (b.owner === f.owner || isAlliedFaction(b.owner, f.owner)));
        if (dockBase && (dockBase.portLv || 0) >= 1) { f.lat = dockBase.lat; f.lon = dockBase.lon; resupplyFleetAtBase(f, dockBase, nextTurn); }
        else f.dockedBaseId = null;
      }
    });

    const pendingEncounters = [];
    (world.STRATEGIC_SEA_ZONES || []).forEach((zone) => {
      const zoneFleets = (strategicState.fleets || []).filter((f) => !f.dockedBaseId && f.strategicZoneId === zone.id && (f.ships || []).some((sh) => !sh.sunk));
      const axisFleets = zoneFleets.filter((f) => getAllianceKey(f.owner) === 'AXIS'), alliesFleets = zoneFleets.filter((f) => getAllianceKey(f.owner) === 'ALLIES');
      if (!axisFleets.length || !alliesFleets.length || !axisFleets.some((af) => alliesFleets.some((bf) => areFactionsAtWar(af.owner, bf.owner, dateInfo.year, dateInfo.month)))) return;

      const isActionable = (f) => { if (f.type !== 'TP') return true; ensureFleetIntel(f); return Boolean(f.tacticalCommand && hasConvoyEscortShip(f)); };
      if (axisFleets.some(isActionable) && alliesFleets.some(isActionable)) {
        pendingEncounters.push({ zoneId: zone.id, zoneName: zone.name, tacticalTheaterId: zone.tacticalTheaterId, axisFleets: axisFleets.map((f) => f.id), alliesFleets: alliesFleets.map((f) => f.id) });
      } else {
        logs.push(...resolveStrategicCommerceRaiding(strategicState, [zone], dateInfo.year, dateInfo.month).logs);
      }
    });

    return { logs, dateInfo, pendingEncounters, triggeredEvents };
  }

  function resolveDelegatedBattle(strategicState, zoneId) {
    const tacticalState = extractTacticalScenarioFromStrategic(strategicState, zoneId);
    if (!tacticalState) return { ok: false, reason: '対象海域の戦術データ生成に失敗しました。' };

    for (let h = 1; h <= 24; h++) {
      const info = getTurnInfo(h, 24);
      runEnemyAI(tacticalState, info);
      if (global.SolomonAircraft?.processAirFlightsTurn && tacticalState.airFlights.length) {
        tacticalState.airFlights = global.SolomonAircraft.processAirFlightsTurn(tacticalState.airFlights, tacticalState.fleets, tacticalState.bases, info.phase, tacticalState.playerSide, tacticalState.factions, tacticalState.intelCatalog, h).flights;
      }
      evaluateSurfaceEngagements(tacticalState.fleets, info.phase, h, tacticalState.playerSide, tacticalState.factions, tacticalState.intelCatalog, tacticalState.eraYear, tacticalState.eraMonth);
      getGroundApi().processHourlyGroundOperations?.(tacticalState);
      if (global.SolomonShips?.processShipTurnDamage) {
        tacticalState.fleets.forEach((f) => { (f.ships || []).forEach((sh) => { if (!sh.sunk) global.SolomonShips.processShipTurnDamage(sh); }); f.ships = (f.ships || []).filter((sh) => !sh.sunk); });
        tacticalState.fleets = tacticalState.fleets.filter((f) => f.ships.length > 0);
      }
    }

    const outcome = evaluateScenarioOutcome(tacticalState);
    applyTacticalOutcomeToStrategic(strategicState, tacticalState);
    return { ok: true, outcome };
  }

  function findOpenSeaCoord(lat, lon, baseList = []) {
    const mapApi = global.SolomonMap;
    if (!mapApi?.isPointOnLand || !mapApi.isPointOnLand(lat, lon, baseList)) return [Number(lat.toFixed(3)), Number(lon.toFixed(3))];
    for (let step = 1; step <= 18; step++) {
      const d = step * 0.08;
      for (const [dLat, dLon] of [[d, 0], [-d, 0], [0, d], [0, -d], [d, d], [-d, d], [d, -d], [-d, -d]]) {
        const cLat = lat + dLat, cLon = lon + dLon;
        if (!mapApi.isPointOnLand(cLat, cLon, baseList)) return [Number(cLat.toFixed(3)), Number(cLon.toFixed(3))];
      }
    }
    return [Number(lat.toFixed(3)), Number(lon.toFixed(3))];
  }

  function extractTacticalScenarioFromStrategic(strategicState, zoneId) {
    const world = global.SolomonStrategicWorld;
    const zone = (world?.STRATEGIC_SEA_ZONES || []).find((z) => z.id === zoneId) || { id: zoneId, lat: -8.55, lon: 158.45, tacticalTheaterId: 'solomon_1942_08' };
    const isSolomons = zone.tacticalTheaterId === 'solomon_1942_08';
    if (isSolomons && !strategicState?.fleets?.length) return createBattleState({ eraYear: strategicState?.eraYear || 1942, eraMonth: strategicState?.eraMonth || 8, playerSide: strategicState?.playerSide || 'JP', mode: 'tactical', sourceZoneId: zone.id });

    const theaterBases = isSolomons ? undefined : [];
    const localFleets = (strategicState?.fleets || []).filter((f) => !f.dockedBaseId && f.strategicZoneId === zone.id && (f.ships || []).some((sh) => !sh.sunk)).map((f, idx) => {
      const c = JSON.parse(JSON.stringify(f)), isAxis = getAllianceKey(c.owner) === 'AXIS';
      const [safeLat, safeLon] = findOpenSeaCoord((isAxis ? -8.65 : -9.15) + (idx % 4) * 0.06, (isAxis ? 159.45 : 159.95) + Math.floor(idx / 4) * 0.08, theaterBases || bases);
      return Object.assign(c, { lat: safeLat, lon: safeLon, waypoints: [], collisionIsland: null });
    });

    return createBattleState({ mode: 'tactical', scenarioId: zone.tacticalTheaterId || zone.id, sourceZoneId: zone.id, eraYear: strategicState?.eraYear || 1942, eraMonth: strategicState?.eraMonth || 8, playerSide: strategicState?.playerSide || 'JP', currentTurn: 1, maxTurn: 72, factions: strategicState?.factions, intelCatalog: strategicState?.intelCatalog, bases: theaterBases, fleets: localFleets });
  }

  function applyTacticalOutcomeToStrategic(strategicState, tacticalState) {
    if (!strategicState || !tacticalState) return { zoneId: null, survivingCount: 0, lostCount: 0 };
    const sourceZoneId = tacticalState.sourceZoneId || 'zone_solomons';
    const allTacFleets = [...(tacticalState.fleets || []), ...(tacticalState.withdrawnFleets || [])], tacMap = new Map(allTacFleets.map((f) => [f.id, f]));
    const participatedIds = new Set((strategicState.fleets || []).filter((sf) => (!sf.dockedBaseId && sf.strategicZoneId === sourceZoneId) || tacMap.has(sf.id)).map((sf) => sf.id));

    let survivingCount = 0, lostCount = 0;
    const updatedFleets = [];
    (strategicState.fleets || []).forEach((sf) => {
      if (!participatedIds.has(sf.id)) { updatedFleets.push(sf); return; }
      const tf = tacMap.get(sf.id);
      if (!tf) { lostCount += (sf.ships || []).filter((sh) => !sh.sunk).length; return; }
      const prevAlive = (sf.ships || []).filter((sh) => !sh.sunk).length, alive = (tf.ships || []).filter((sh) => !sh.sunk);
      lostCount += Math.max(0, prevAlive - alive.length); survivingCount += alive.length;
      if (!alive.length) return;
      Object.assign(sf, { ships: alive, fuel: tf.fuel, ammoPct: tf.ammoPct, waterPct: tf.waterPct, cargoLoad: tf.cargoLoad, troopLoad: tf.troopLoad, dockedBaseId: null });
      if (tf.type === 'TP') sf.tacticalCommand = Boolean(sf.tacticalCommand) && hasConvoyEscortShip(sf);
      ensureFleetIntel(sf); updatedFleets.push(sf);
    });

    allTacFleets.forEach((tf) => {
      if (updatedFleets.some((sf) => sf.id === tf.id)) return;
      const alive = (tf.ships || []).filter((sh) => !sh.sunk);
      if (!alive.length) return;
      const c = Object.assign(JSON.parse(JSON.stringify(tf)), { ships: alive, strategicZoneId: sourceZoneId, dockedBaseId: null, waypoints: [], withdrawDest: null });
      ensureFleetIntel(c); updatedFleets.push(c); survivingCount += alive.length;
    });
    strategicState.fleets = updatedFleets;

    if (Array.isArray(tacticalState.bases) && tacticalState.bases.length && Array.isArray(strategicState.bases)) {
      const tacBaseMap = new Map(tacticalState.bases.map((b) => [b.id, b]));
      strategicState.bases.forEach((sb) => { const tb = tacBaseMap.get(sb.id); if (tb) { sb.owner = tb.owner; sb.runwayDamage = tb.runwayDamage || 0; if (tb.airUnits) sb.airUnits = { ...tb.airUnits }; } });
    }
    if (tacticalState.factions) strategicState.factions = JSON.parse(JSON.stringify(tacticalState.factions));
    if (tacticalState.intelCatalog) strategicState.intelCatalog = JSON.parse(JSON.stringify(tacticalState.intelCatalog));
    strategicState.pendingEncounters = (strategicState.pendingEncounters || []).filter((e) => e.zoneId !== sourceZoneId);
    return { zoneId: sourceZoneId, survivingCount, lostCount };
  }

  function calcFleetRouteStats(fleet, waypointsOverride, factionState = null) {
    const wps = waypointsOverride !== undefined ? waypointsOverride : (fleet?.waypoints || []);
    if (!fleet || !wps.length) return { nm: 0, hours: 0, fuelCost: 0, outOfFuel: false };
    const { speedKt, fuelPerHour } = getFleetMovementSpec(fleet, factionState), nm = calcSeaRouteNm(fleet.lat, fleet.lon, wps), rawHours = nm / Math.max(1, speedKt), fuelCost = Math.round(rawHours * fuelPerHour);
    return { nm, hours: nm > 0 ? Math.max(0.1, Number(rawHours.toFixed(1))) : 0, fuelCost, outOfFuel: fuelCost > fleet.fuel };
  }

  const SUB_PATROL_ANCHORS = {
    us_sub_s38: [-7.25, 156.25], us_sub_s44: [-5.60, 153.45],
    jp_sub_i11: [-10.35, 162.55], jp_sub_i15: [-10.60, 162.70], jp_sub_i17: [-10.10, 162.25],
    jp_sub_i19: [-10.85, 162.85], jp_sub_i26: [-11.45, 163.55], jp_sub_i25: [-12.20, 164.30]
  };

  function runEnemyAI(battleState, info = null) {
    const airApi = global.SolomonAircraft, shipApi = global.SolomonShips, mapApi = global.SolomonMap, treeApi = getTreeApi(), logs = [], combatMarkers = [];
    if (!battleState || !airApi || !shipApi) return { logs, combatMarkers };

    const playerSide = battleState.playerSide || 'JP', turn = battleState.currentTurn || 1, eraYear = battleState.eraYear || 1942, eraMonth = battleState.eraMonth || 8;
    const phase = info?.phase || getTurnInfo(turn, battleState.maxTurn).phase, isDayOrTwilight = phase !== 'night';
    if (battleState.mode === 'strategic') treeApi.advanceFactionResearchAndDoctrine?.(battleState, 1 / 24, true);

    ALL_FACTIONS.filter((s) => isEnemyFaction(s, playerSide)).forEach((aiSide) => {
      const aiBases = (battleState.bases || []).filter((b) => b.owner === aiSide);
      const aiFleets = (battleState.fleets || []).filter((f) => f.owner === aiSide && (f.ships || []).some((sh) => !sh.sunk));
      if (!aiBases.length && !aiFleets.length) return;

      const aiFact = battleState.factions?.[aiSide] || null, isAllies = getAllianceKey(aiSide) === 'ALLIES';
      if (aiFact) treeApi.ensureFactionProgression?.(aiFact, aiSide, eraYear);
      if (!battleState.aiMemory) battleState.aiMemory = {};
      if (!battleState.aiMemory[aiSide]) battleState.aiMemory[aiSide] = { lastSigintBearing: null, lastSigintOrigin: null, lastSigintTurn: -99, strikeCooldownUntil: 0, alertLevel: 0 };
      const mem = battleState.aiMemory[aiSide], doctrine = getEraDoctrineProfile(aiSide, eraYear, aiFact);

      const enemyAirBases = (battleState.bases || []).filter((b) => areFactionsAtWar(b.owner, aiSide, eraYear, eraMonth) && isBaseKnownTo(b, aiSide) && (b.airbaseLv || 0) > 0 && (b.runwayDamage || 0) < 85);
      const allEnemyFleets = (battleState.fleets || []).filter((f) => areFactionsAtWar(f.owner, aiSide, eraYear, eraMonth) && (f.ships || []).some((sh) => !sh.sunk));
      const activeAiFlights = (battleState.airFlights || []).filter((fl) => fl.owner === aiSide);
      const keyBase = aiBases.find((b) => b.id === (isAllies ? 'guadalcanal' : 'buin_shortland')) || aiBases[0] || null;

      const sigintBases = aiBases.filter((b) => (b.airbaseLv || 0) >= 2 || (b.facilities?.radar?.lv || 0) >= 1), sigintFixes = [];
      const aiSigintProb = Math.min(0.88, 0.55 + (aiFact?.techBonuses?.sigintBonus || 0));
      allEnemyFleets.forEach((ef) => {
        if (ef.radioSilence !== false || ef.intel?.[aiSide]?.visible) return;
        const hits = sigintBases.map((b) => ({ b, d: calcNauticalMiles(b.lat, b.lon, ef.lat, ef.lon) })).filter((x) => x.d <= 360 + (x.b.airbaseLv || 2) * 80 && Math.random() < aiSigintProb);
        if (hits.length) {
          const origin = hits[0].b, brg = calcBearingDeg(origin.lat, origin.lon, ef.lat, ef.lon);
          const estPt = calcDestinationPoint(origin.lat, origin.lon, brg, hits.length >= 2 ? Math.min(340, Math.max(90, hits[0].d + (Math.random() - 0.5) * 45)) : 240);
          sigintFixes.push({ origin, bearingDeg: brg, estLat: estPt[0], estLon: estPt[1], crossFixed: hits.length >= 2 });
          Object.assign(mem, { lastSigintBearing: brg, lastSigintOrigin: { lat: origin.lat, lon: origin.lon }, lastSigintTurn: turn });
        }
      });

      const watchtowerAlerts = checkWatchtowerDetections(battleState.airFlights, battleState.bases, phase).filter((rep) => rep.reporterOwner === aiSide);
      const detectedIncomingAir = (battleState.airFlights || []).some((fl) => areFactionsAtWar(fl.owner, aiSide, eraYear, eraMonth) && fl.mission === 'strike' && (aiBases.some((b) => (b.airbaseLv || 0) > 0 && calcNauticalMiles(b.lat, b.lon, fl.lat, fl.lon) <= (getBaseAirSpec(b)?.rangeNm || 0)) || aiFleets.some((f) => calcNauticalMiles(f.lat, f.lon, fl.lat, fl.lon) <= getFleetSensors(f, phase, aiFact).airEffNm)));
      mem.alertLevel = (detectedIncomingAir || watchtowerAlerts.length > 0) ? 3 : Math.max(0, (mem.alertLevel || 0) - 1);

      const perceivedContacts = allEnemyFleets.map((ef) => {
        const intel = ef.intel?.[aiSide];
        if (!intel || (!intel.visible && !intel.everSpotted)) return null;
        const lv = intel.detailLevel || 1, rolesStr = intel.estimatedRoles || '', ageTurns = Math.max(0, turn - (intel.lastTurn || turn));
        let estLat = intel.lastLat, estLon = intel.lastLon;
        if (!intel.visible && ageTurns > 0 && typeof intel.headingDeg === 'number') [estLat, estLon] = calcDestinationPoint(intel.lastLat, intel.lastLon, intel.headingDeg, Math.min(180, ageTurns * (intel.estSpeedKt || 18)));
        const perceivesCv = lv >= 2 && rolesStr.includes('空母'), perceivesBb = lv >= 2 && rolesStr.includes('戦艦'), perceivesCa = lv >= 2 && rolesStr.includes('重巡'), perceivesTp = lv >= 2 && (rolesStr.includes('輸送') || rolesStr.includes('高速輸送'));
        const estCount = lv >= 2 ? (intel.estimatedCount || 3) : 3;
        return { fleetRef: ef, visible: Boolean(intel.visible), ageTurns, lv, estLat, estLon, headingDeg: intel.headingDeg, perceivesCv, perceivesBb, perceivesCa, perceivesTp, perceivesSub: ef.type === 'SS' || (lv >= 2 && rolesStr.includes('潜水')), hasHeavyArmor: perceivesBb || perceivesCa, estCount, threatScore: (perceivesCv ? 130 : 0) + (perceivesBb ? 80 : 0) + (perceivesTp ? 65 : 0) + (perceivesCa ? 50 : 0) + estCount * 7 };
      }).filter(Boolean);

      const visibleContacts = perceivedContacts.filter((c) => c.visible), recentGhostContacts = perceivedContacts.filter((c) => !c.visible && c.ageTurns <= 5);
      const enemyCvPerceived = perceivedContacts.some((c) => c.perceivesCv && (c.visible || c.ageTurns <= 4)), enemySubPerceived = perceivedContacts.some((c) => c.perceivesSub && (c.visible || c.ageTurns <= 3));

      const trySetRouteTo = (fleet, lat, lon) => {
        const cLat = Math.max(-16.65, Math.min(-2.80, Number(lat.toFixed(3)))), cLon = Math.max(149.0, Math.min(168.5, Number(lon.toFixed(3))));
        if (calcNauticalMiles(fleet.lat, fleet.lon, cLat, cLon) < 8) { fleet.waypoints = []; fleet.collisionIsland = null; return true; }
        if (mapApi?.buildAvoidanceWaypoints) {
          const res = mapApi.buildAvoidanceWaypoints([fleet.lat, fleet.lon], [cLat, cLon], battleState.bases);
          if (!res.blockedByLand && res.waypoints.length && !mapApi.checkRouteLandCollision([[fleet.lat, fleet.lon], ...res.waypoints], battleState.bases).islandName) { fleet.waypoints = res.waypoints; fleet.collisionIsland = null; return true; }
        }
        if (!mapApi?.checkRouteLandCollision?.([[fleet.lat, fleet.lon], [cLat, cLon]], battleState.bases).islandName) { fleet.waypoints = [[cLat, cLon]]; fleet.collisionIsland = null; return true; }
        return false;
      };

      const assignSeaRoute = (fleet, targetLat, targetLon) => {
        if (trySetRouteTo(fleet, targetLat, targetLon)) return;
        const baseBrg = calcBearingDeg(fleet.lat, fleet.lon, targetLat, targetLon), distNm = Math.max(20, Math.min(120, calcNauticalMiles(fleet.lat, fleet.lon, targetLat, targetLon)));
        for (const delta of [30, -30, 60, -60, 90, -90]) { const alt = calcDestinationPoint(fleet.lat, fleet.lon, (baseBrg + delta + 360) % 360, distNm); if (trySetRouteTo(fleet, alt[0], alt[1])) return; }
        fleet.waypoints = []; fleet.collisionIsland = null;
      };

      const pickStrikeTargetFromIntel = (originUnit, maxRangeNm, fighterSweepOnly = false) => {
        let best = null;
        visibleContacts.forEach((c) => {
          if (c.lv < doctrine.strikeConfidenceMinLv || c.perceivesSub || (fighterSweepOnly && (c.hasHeavyArmor || c.perceivesCv))) return;
          const d = calcNauticalMiles(originUnit.lat, originUnit.lon, c.estLat, c.estLon);
          if (d <= maxRangeNm) { const score = c.threatScore - d * 0.14; if (!best || score > best.score) best = { kind: 'fleet', contact: c, dist: d, score }; }
        });
        if (!best) enemyAirBases.forEach((eb) => { const d = calcNauticalMiles(originUnit.lat, originUnit.lon, eb.lat, eb.lon); if (d <= maxRangeNm) { const score = (eb.airbaseLv || 1) * 24 - d * 0.12; if (!best || score > best.score) best = { kind: 'base', base: eb, dist: d, score }; } });
        return best;
      };

      const chooseSearchBearing = (oLat, oLon, defBrg) => {
        if (recentGhostContacts.length) return calcBearingDeg(oLat, oLon, recentGhostContacts[0].estLat, recentGhostContacts[0].estLon);
        if (sigintFixes.length) return calcBearingDeg(oLat, oLon, sigintFixes[0].estLat, sigintFixes[0].estLon);
        if (mem.lastSigintOrigin && (turn - mem.lastSigintTurn) <= 4 && typeof mem.lastSigintBearing === 'number') { const proj = calcDestinationPoint(mem.lastSigintOrigin.lat, mem.lastSigintOrigin.lon, mem.lastSigintBearing, 220); return calcBearingDeg(oLat, oLon, proj[0], proj[1]); }
        return (defBrg + (((turn * 29 + Math.round(Math.abs(oLat * 10))) % 50) - 25) + 360) % 360;
      };

      aiBases.forEach((b) => {
        if (!isDayOrTwilight) return;
        const airSpec = getBaseAirSpec(b);
        if (!airSpec?.canLaunch || (b.airbaseLv || 0) <= 0 || (b.airType === 'airfield' && (b.runwayDamage || 0) >= 90)) return;
        const ord = airApi.ensureUnitOrdnance('base', b);
        ord.capRatio = mem.alertLevel > 0 || enemyCvPerceived ? doctrine.capAlertRatio : doctrine.capBaseRatio;

        const stCap = airApi.getStrikeCapability('base', b, { bombType: 'gp' }, battleState.factions);
        const alreadyStriking = activeAiFlights.some((fl) => fl.originType === 'base' && fl.originId === b.id && fl.mission === 'strike');

        if (stCap.canStrike && !alreadyStriking && turn >= mem.strikeCooldownUntil && (b.fuel || 0) >= 65 && (b.ammo || 0) >= 65) {
          const targetPick = pickStrikeTargetFromIntel(b, stCap.maxRangeNm, false);
          if (targetPick?.kind === 'fleet') {
            const c = targetPick.contact;
            if (airApi.hasTorpedoCapableAircraft('base', b) && ord.mode !== 'torpedo' && ord.rearmTurnsLeft === 0 && (c.hasHeavyArmor || c.perceivesCv)) { airApi.startOrdnanceConversion('base', b); return; }
            const launchRes = airApi.launchAirMission('base', b, 'strike', c.estLat, c.estLon, c.fleetRef.id, phase, null, { bombType: c.hasHeavyArmor ? 'ap' : 'gp' }, battleState.factions, c.lv >= 2 ? c.fleetRef.short : '敵艦影');
            if (launchRes.ok && launchRes.flight) { battleState.airFlights.push(launchRes.flight); activeAiFlights.push(launchRes.flight); b.aiLastStrikeTurn = turn; if (stCap.strikeCount <= 6) mem.strikeCooldownUntil = turn + 2; return; }
          } else if (targetPick?.kind === 'base' && (turn - (b.aiLastBaseStrikeTurn || -9)) >= 4) {
            if (airApi.hasTorpedoCapableAircraft('base', b) && ord.mode !== 'bomb' && ord.rearmTurnsLeft === 0) { airApi.startOrdnanceConversion('base', b); return; }
            const launchRes = airApi.launchAirMission('base', b, 'strike', targetPick.base.lat, targetPick.base.lon, null, phase, null, { bombType: 'gp', baseTargetMode: 'airfield' }, battleState.factions, targetPick.base.short, targetPick.base.id);
            if (launchRes.ok && launchRes.flight) { battleState.airFlights.push(launchRes.flight); activeAiFlights.push(launchRes.flight); b.aiLastBaseStrikeTurn = turn; return; }
          }
        } else if (!stCap.canStrike && !alreadyStriking && b.airType === 'airfield' && (turn - (b.aiLastBaseStrikeTurn || -9)) >= 4 && (b.fuel || 0) >= 40 && (b.ammo || 0) >= 30) {
          const ftrCap = airApi.getStrikeCapability('base', b, { waveType: 'fighter_only' }, battleState.factions);
          if (ftrCap.canStrike && ftrCap.strikeCount >= 4 && ftrCap.maxRangeNm >= 120) {
            const targetPick = pickStrikeTargetFromIntel(b, Math.min(ftrCap.maxRangeNm, 180), true);
            if (targetPick?.kind === 'base') {
              const launchRes = airApi.launchAirMission('base', b, 'strike', targetPick.base.lat, targetPick.base.lon, null, phase, null, { waveType: 'fighter_only', baseTargetMode: 'airfield' }, battleState.factions, targetPick.base.short, targetPick.base.id);
              if (launchRes.ok && launchRes.flight) { battleState.airFlights.push(launchRes.flight); activeAiFlights.push(launchRes.flight); b.aiLastBaseStrikeTurn = turn; return; }
            }
          }
        }

        const reconCap = airApi.getReconCapability('base', b, 3, battleState.factions);
        if (reconCap.useDedicated && reconCap.maxLines > 0 && !activeAiFlights.some((fl) => fl.originType === 'base' && fl.originId === b.id && fl.mission === 'recon') && (turn - (b.aiLastReconTurn || -9)) >= 4 && (b.fuel || 0) >= 40) {
          const bearing = chooseSearchBearing(b.lat, b.lon, keyBase && calcNauticalMiles(b.lat, b.lon, keyBase.lat, keyBase.lon) > 25 ? calcBearingDeg(b.lat, b.lon, keyBase.lat, keyBase.lon) : (isAllies ? 315 : 135));
          const lines = Math.min(reconCap.maxLines, b.airType === 'seaplane' ? 3 : 2);
          const recRes = airApi.launchReconSector('base', b, { bearingDeg: bearing, rangeNm: Math.min(reconCap.maxRangeNm, Math.max(200, Math.round(reconCap.maxRangeNm * 0.74))), spreadDeg: lines > 1 ? 65 : 0, lineCount: lines }, phase, battleState.factions);
          if (recRes.ok && recRes.flights?.length) { battleState.airFlights.push(...recRes.flights); activeAiFlights.push(...recRes.flights); b.aiLastReconTurn = turn; }
        }
      });

      const aiExitZones = (battleState.withdrawalZones || DEFAULT_WITHDRAWAL_ZONES).filter((z) => z.owner === aiSide || isAlliedFaction(z.owner, aiSide));
      aiFleets.forEach((f) => {
        if (f.withdrawDest) return;
        ensureFleetIntel(f);

        const fuelRatio = (f.fuel || 0) / Math.max(1, f.maxFuel || 1000), ammoLow = (f.ammoPct ?? 100) < 35;
        const damagedShips = (f.ships || []).filter((sh) => !sh.sunk && shipApi.getShipEffectiveStats(sh, aiFact).severity >= 3);
        const nearestPort = aiBases.filter((b) => (b.portLv || 0) >= 2).sort((a, b) => calcNauticalMiles(f.lat, f.lon, a.lat, a.lon) - calcNauticalMiles(f.lat, f.lon, b.lat, b.lon))[0] || aiBases[0] || null;
        const nearestExit = aiExitZones.sort((a, b) => calcNauticalMiles(f.lat, f.lon, a.lat, a.lon) - calcNauticalMiles(f.lat, f.lon, b.lat, b.lon))[0] || null;
        const nearBaseInfo = findNearbyFriendlyBase(f, 15, battleState.bases);

        if (f.type === 'SS') {
          shipApi.ensureSubmarineState?.(f);
          const hasTorps = (f.ships || []).some((sh) => !sh.sunk && (sh.torpCount || 0) > 0);
          if (nearBaseInfo && (!hasTorps || fuelRatio < 0.45)) resupplyFleetAtBase(f, nearBaseInfo.base, turn);
          if ((!hasTorps || fuelRatio < 0.25 || damagedShips.length > 0) && nearestPort) { f.subDepth = phase === 'night' ? 'surface' : 'periscope'; f.speedMode = 'cruise'; assignSeaRoute(f, nearestPort.lat, nearestPort.lon); return; }
          const nearEnemy = [...visibleContacts, ...recentGhostContacts].map((c) => ({ c, d: calcNauticalMiles(f.lat, f.lon, c.estLat, c.estLon) })).sort((a, b) => a.d - b.d)[0] || null;
          const batPct = f.batteryPct ?? 100;
          f.subDepth = batPct <= 8 ? 'surface' : (f.suppressedTurns || 0) > 0 ? 'deep' : ((batPct <= 22 && (!nearEnemy || nearEnemy.d > 28)) || (phase === 'night' && (!nearEnemy || nearEnemy.d > 24) && batPct < 85)) ? 'surface' : 'periscope';
          f.radioSilence = true;
          if (nearEnemy && nearEnemy.d <= 75) { f.speedMode = 'cruise'; assignSeaRoute(f, nearEnemy.c.estLat, nearEnemy.c.estLon); }
          else if (!f.waypoints?.length) { const ambushPt = SUB_PATROL_ANCHORS[f.id] || (isAllies ? [-7.25, 156.25] : [-10.50, 162.60]); assignSeaRoute(f, ambushPt[0] + Math.sin(turn * 0.4) * 0.25, ambushPt[1] + Math.cos(turn * 0.4) * 0.25); }
          return;
        }

        const cvShips = (f.ships || []).filter((sh) => !sh.sunk && shipApi.SHIP_CLASSES[sh.classKey]?.role === 'CV');
        const cvInoperable = cvShips.length > 0 && cvShips.every((sh) => !shipApi.getShipEffectiveStats(sh, aiFact).canOperateAircraft);
        if (nearBaseInfo && (fuelRatio < 0.85 || (f.ammoPct ?? 100) < 85 || (f.waterPct ?? 100) < 80)) resupplyFleetAtBase(f, nearBaseInfo.base, turn);

        const isLatePhaseRetreat = turn >= 58 && (f.type === 'CV' || fuelRatio < 0.48);
        if ((fuelRatio < doctrine.retreatFuelThreshold || ammoLow || damagedShips.length > 0 || cvInoperable || isLatePhaseRetreat) && (nearestPort || nearestExit)) {
          f.speedMode = damagedShips.length > 0 ? 'eco' : 'cruise'; f.formation = 'ring'; f.radioSilence = true;
          const preferExit = nearestExit && (cvInoperable || damagedShips.length >= 2 || isLatePhaseRetreat || !nearestPort || calcNauticalMiles(f.lat, f.lon, nearestExit.lat, nearestExit.lon) < calcNauticalMiles(f.lat, f.lon, nearestPort.lat, nearestPort.lon));
          if (preferExit) {
            if (calcNauticalMiles(f.lat, f.lon, nearestExit.lat, nearestExit.lon) <= (nearestExit.radiusNm || 32)) {
              const wRes = withdrawFleetFromTheater(f, battleState, nearestExit, damagedShips.length > 0 || cvInoperable ? '損傷退避' : '作戦完了帰投');
              if (wRes.ok) logs.push(`【敵艦隊戦域離脱】${f.name}は${wRes.destLabel}方面へ離脱しました。`);
            } else assignSeaRoute(f, nearestExit.lat, nearestExit.lon);
          } else if (nearestPort) {
            if (calcNauticalMiles(f.lat, f.lon, nearestPort.lat, nearestPort.lon) > 12) assignSeaRoute(f, nearestPort.lat, nearestPort.lon);
            else { f.waypoints = []; f.collisionIsland = null; }
          }
          return;
        }

        let launchedAirThisTurn = false;
        if (isDayOrTwilight && f.type === 'CV' && !cvInoperable) {
          const ord = airApi.ensureUnitOrdnance('fleet', f);
          ord.capRatio = mem.alertLevel > 0 || enemyCvPerceived ? doctrine.capAlertRatio : doctrine.capBaseRatio;
          const stCap = airApi.getStrikeCapability('fleet', f, { bombType: 'gp' }, battleState.factions);
          if (stCap.canStrike && !activeAiFlights.some((fl) => fl.originType === 'fleet' && fl.originId === f.id && fl.mission === 'strike') && turn >= mem.strikeCooldownUntil && (f.ammoPct ?? 100) >= 25) {
            const targetPick = pickStrikeTargetFromIntel(f, stCap.maxRangeNm, false);
            if (targetPick?.kind === 'fleet') {
              const c = targetPick.contact;
              if (airApi.hasTorpedoCapableAircraft('fleet', f) && ord.mode !== 'torpedo' && ord.rearmTurnsLeft === 0 && (c.hasHeavyArmor || c.perceivesCv)) airApi.startOrdnanceConversion('fleet', f);
              else {
                const prevSilence = f.radioSilence; f.radioSilence = false;
                const launchRes = airApi.launchAirMission('fleet', f, 'strike', c.estLat, c.estLon, c.fleetRef.id, phase, null, { bombType: c.hasHeavyArmor ? 'ap' : 'gp' }, battleState.factions, c.lv >= 2 ? c.fleetRef.short : '敵艦影');
                if (launchRes.ok && launchRes.flight) { battleState.airFlights.push(launchRes.flight); activeAiFlights.push(launchRes.flight); launchedAirThisTurn = true; if (stCap.strikeCount <= 8) mem.strikeCooldownUntil = turn + 2; }
                else f.radioSilence = prevSilence;
              }
            }
          }
          const reconCap = airApi.getReconCapability('fleet', f, 3, battleState.factions);
          if (!launchedAirThisTurn && reconCap.maxLines > 0 && !activeAiFlights.some((fl) => fl.originType === 'fleet' && fl.originId === f.id && fl.mission === 'recon') && !visibleContacts.length && (turn - (f.aiLastReconTurn || -9)) >= 3) {
            const prevSilence = f.radioSilence; f.radioSilence = false;
            const bearing = chooseSearchBearing(f.lat, f.lon, keyBase && calcNauticalMiles(f.lat, f.lon, keyBase.lat, keyBase.lon) > 30 ? calcBearingDeg(f.lat, f.lon, keyBase.lat, keyBase.lon) : (isAllies ? 315 : 135));
            const lines = Math.min(reconCap.maxLines, 3);
            const recRes = airApi.launchReconSector('fleet', f, { bearingDeg: bearing, rangeNm: Math.min(reconCap.maxRangeNm, 290), spreadDeg: lines > 1 ? 60 : 0, lineCount: lines }, phase, battleState.factions);
            if (recRes.ok && recRes.flights?.length) { battleState.airFlights.push(...recRes.flights); activeAiFlights.push(...recRes.flights); f.aiLastReconTurn = turn; launchedAirThisTurn = true; }
            else f.radioSilence = prevSilence;
          }
        }

        if (!launchedAirThisTurn && (doctrine.strictRadioSilence || turn % 2 === 1)) f.radioSilence = true;
        const nearestContact = [...visibleContacts, ...recentGhostContacts].filter((c) => !c.perceivesSub).map((c) => ({ c, d: calcNauticalMiles(f.lat, f.lon, c.estLat, c.estLon) })).sort((a, b) => (a.c.visible === b.c.visible ? a.d - b.d : a.c.visible ? -1 : 1))[0] || null;
        const nearestSubContact = [...visibleContacts, ...recentGhostContacts].filter((c) => c.perceivesSub).map((c) => ({ c, d: calcNauticalMiles(f.lat, f.lon, c.estLat, c.estLon) })).sort((a, b) => a.d - b.d)[0] || null;
        f.zigzag = Boolean(enemySubPerceived && (f.type === 'CV' || f.type === 'TP'));
        f.aswSweepMode = Boolean(nearestSubContact && nearestSubContact.d <= 25 && (f.type === 'DD' || f.type === 'CL'));

        if (f.type === 'CV') {
          f.formation = eraYear <= 1938 ? 'double_column' : 'ring';
          if (nearestContact) {
            const d = nearestContact.d, brgToEnemy = calcBearingDeg(f.lat, f.lon, nearestContact.c.estLat, nearestContact.c.estLon);
            if (d < doctrine.cvStandOffMinNm) { f.speedMode = 'max'; const pt = calcDestinationPoint(f.lat, f.lon, (brgToEnemy + 180) % 360, 80); assignSeaRoute(f, pt[0], pt[1]); }
            else if (d > doctrine.cvStandOffMaxNm && nearestContact.c.visible) { f.speedMode = 'cruise'; const pt = calcDestinationPoint(f.lat, f.lon, brgToEnemy, Math.min(70, d - (doctrine.cvStandOffMinNm + 30))); assignSeaRoute(f, pt[0], pt[1]); }
            else { f.speedMode = 'cruise'; if (!f.waypoints?.length) { const pt = calcDestinationPoint(f.lat, f.lon, (brgToEnemy + (turn % 2 === 0 ? 90 : 270)) % 360, 45); assignSeaRoute(f, pt[0], pt[1]); } }
          } else {
            f.speedMode = 'cruise';
            if (!f.waypoints?.length) { const anchor = isAllies ? (f.id === 'us_tf11' ? [-9.20, 162.40] : [-10.10, 163.00]) : [-5.40, 158.80]; assignSeaRoute(f, anchor[0] + Math.sin(turn * 0.45) * 0.55, anchor[1] + Math.cos(turn * 0.45) * 0.55); }
          }
        } else if (f.type === 'TP') {
          f.formation = eraYear >= 1943 ? 'dispersed' : 'double_column';
          const hasTroops = Array.isArray(f.troopLoad) && f.troopLoad.some((u) => (u.manpower || 0) > 0), hasSupply = f.cargoLoad && SUPPLY_TYPES.some((t) => (f.cargoLoad[t.key] || 0) > 0);
          const enemyLandingTarget = (battleState.bases || []).find((b) => ['taivu_point', 'tassafaronga'].includes(b.id) && areFactionsAtWar(b.owner, aiSide, eraYear, eraMonth) && b.canLand !== false) || (battleState.bases || []).find((b) => areFactionsAtWar(b.owner, aiSide, eraYear, eraMonth) && b.canLand !== false && isBaseKnownTo(b, aiSide));
          const friendlyBeachhead = (battleState.bases || []).find((b) => ['taivu_point', 'tassafaronga'].includes(b.id) && (b.owner === aiSide || isAlliedFaction(b.owner, aiSide)));

          if (nearestContact && nearestContact.d < 65 && isDayOrTwilight) { f.speedMode = 'max'; const pt = calcDestinationPoint(f.lat, f.lon, (calcBearingDeg(f.lat, f.lon, nearestContact.c.estLat, nearestContact.c.estLon) + 180) % 360, 50); assignSeaRoute(f, pt[0], pt[1]); }
          else if (hasTroops && enemyLandingTarget) {
            if (calcNauticalMiles(f.lat, f.lon, enemyLandingTarget.lat, enemyLandingTarget.lon) <= 14 && shipApi.executeAmphibiousLanding) {
              const res = shipApi.executeAmphibiousLanding(f, enemyLandingTarget, phase, turn, battleState.factions, battleState.intelCatalog, battleState);
              if (res.ok) { logs.push(...(res.logs || [])); if (res.combatMarker) combatMarkers.push(res.combatMarker); }
              f.waypoints = []; f.collisionIsland = null;
            } else { f.speedMode = 'cruise'; assignSeaRoute(f, enemyLandingTarget.lat, enemyLandingTarget.lon); }
          } else if ((hasTroops || hasSupply) && friendlyBeachhead) {
            if (calcNauticalMiles(f.lat, f.lon, friendlyBeachhead.lat, friendlyBeachhead.lon) <= 14) {
              if (unloadFleetCargoToBase(f, friendlyBeachhead, turn).ok && (friendlyBeachhead.owner === playerSide || isAlliedFaction(friendlyBeachhead.owner, playerSide))) logs.push(`・${f.short}が${friendlyBeachhead.short}へ増援物資を揚陸。`);
              f.waypoints = []; f.collisionIsland = null;
            } else { f.speedMode = 'cruise'; assignSeaRoute(f, friendlyBeachhead.lat, friendlyBeachhead.lon); }
          } else if (nearestPort) {
            f.speedMode = 'cruise';
            if (calcNauticalMiles(f.lat, f.lon, nearestPort.lat, nearestPort.lon) > 12) assignSeaRoute(f, nearestPort.lat, nearestPort.lon);
            else { f.waypoints = []; f.collisionIsland = null; }
          }
        } else {
          const hasSurfaceRadar = (getFleetSensors(f, phase, aiFact).surfaceRadarNm || 0) > 0;
          const willingToEngage = phase === 'night' ? (doctrine.nightAggression || (doctrine.nightRadarEngage && hasSurfaceRadar)) : (doctrine.seekSurfaceDay || doctrine.preferBigGunSurface || !enemyCvPerceived);

          if (f.aswSweepMode && nearestSubContact) { f.speedMode = 'cruise'; f.formation = 'double_column'; assignSeaRoute(f, nearestSubContact.c.estLat, nearestSubContact.c.estLon); }
          else if (nearestContact && nearestContact.d <= 150 && willingToEngage) {
            f.speedMode = nearestContact.d <= 60 ? 'max' : 'cruise';
            f.formation = phase === 'night' ? (isAllies || eraYear <= 1938 ? 'line_ahead' : 'echelon') : (doctrine.preferBigGunSurface ? 'line_ahead' : (mem.alertLevel > 0 || enemyCvPerceived ? 'ring' : 'line_ahead'));
            assignSeaRoute(f, nearestContact.c.estLat, nearestContact.c.estLon);
          } else if (nearestContact && nearestContact.d < 90 && !willingToEngage) {
            f.speedMode = 'cruise'; f.formation = eraYear <= 1938 ? 'double_column' : 'ring';
            const pt = calcDestinationPoint(f.lat, f.lon, (calcBearingDeg(f.lat, f.lon, nearestContact.c.estLat, nearestContact.c.estLon) + 180) % 360, 55);
            assignSeaRoute(f, pt[0], pt[1]);
          } else {
            f.speedMode = 'cruise'; f.formation = (mem.alertLevel > 0 || enemyCvPerceived) && eraYear >= 1939 ? 'ring' : 'double_column';
            if (!f.waypoints?.length) { const c = isAllies ? [-9.20, 160.02] : [-7.18, 155.98]; assignSeaRoute(f, c[0] + Math.sin(turn * 0.6) * 0.14, c[1] + Math.cos(turn * 0.6) * 0.14); }
          }
        }
      });
    });

    (battleState.fleets || []).slice().forEach((f) => {
      if (!f.withdrawDest || !(f.ships || []).some((sh) => !sh.sunk)) return;
      ensureFleetIntel(f);
      Object.assign(f, { speedMode: 'cruise', formation: 'ring', radioSilence: true, zigzag: false, aswSweepMode: false });
      const ownZones = (battleState.withdrawalZones || DEFAULT_WITHDRAWAL_ZONES).filter((z) => z.owner === f.owner || isAlliedFaction(z.owner, f.owner));
      const targetZone = ownZones.sort((a, b) => calcNauticalMiles(f.lat, f.lon, a.lat, a.lon) - calcNauticalMiles(f.lat, f.lon, b.lat, b.lon))[0] || { lat: -16.55, lon: 168.00, radiusNm: 35, short: f.withdrawDest };
      if (!f.waypoints?.length && calcNauticalMiles(f.lat, f.lon, targetZone.lat, targetZone.lon) > (targetZone.radiusNm || 32) && mapApi?.buildAvoidanceWaypoints) {
        const res = mapApi.buildAvoidanceWaypoints([f.lat, f.lon], [targetZone.lat, targetZone.lon], battleState.bases);
        if (!res.blockedByLand && res.waypoints.length) f.waypoints = res.waypoints;
      }
      if (calcNauticalMiles(f.lat, f.lon, targetZone.lat, targetZone.lon) <= (targetZone.radiusNm || 32)) {
        const wRes = withdrawFleetFromTheater(f, battleState, targetZone, `戦域離脱指令（${f.withdrawDest}）`);
        if (wRes.ok) logs.push(`【戦域離脱】${f.name}は${wRes.destLabel}へ向けて戦域から離脱しました（生還${wRes.shipCount}隻）。`);
      }
    });

    return { logs, combatMarkers };
  }

  function evaluateScenarioOutcome(battleState) {
    const shipApi = global.SolomonShips, rolePoints = { CV: 120, BB: 110, CA: 55, CS: 45, AV: 40, CL: 32, DD: 18, APD: 16, TP: 24, PB: 12, SS: 22 };
    const mkStat = () => ({ sunk: [], heavyDamaged: [], withdrawn: [], active: [], lossPts: 0, basePts: 0 });
    const stats = { AXIS: mkStat(), ALLIES: mkStat() };
    ALL_FACTIONS.forEach((code) => { stats[code] = mkStat(); });

    const inspectFleetList = (list, isWithdrawn) => (list || []).forEach((f) => {
      const side = f.owner, ak = getAllianceKey(side);
      if (!stats[side] || !stats[ak]) return;
      (f.ships || []).forEach((sh) => {
        const sc = shipApi?.SHIP_CLASSES?.[sh.classKey] || { role: 'DD' }, pts = rolePoints[sc.role] || 15;
        if (sh.sunk) {
          if (sh.sunkReason === '母潜へ収容完了') return;
          const entry = `${sh.name}(${shipApi?.SHIP_ROLE_DEFS?.[sc.role]?.short || sc.role})`;
          stats[side].sunk.push(entry); stats[side].lossPts += pts; stats[ak].sunk.push(entry); stats[ak].lossPts += pts;
        } else if (isWithdrawn) {
          stats[side].withdrawn.push(sh.name); stats[ak].withdrawn.push(sh.name);
        } else if ((shipApi?.getShipEffectiveStats ? shipApi.getShipEffectiveStats(sh) : { severity: 0 }).severity >= 3) {
          stats[side].heavyDamaged.push(sh.name); stats[side].lossPts += Math.round(pts * 0.45); stats[ak].heavyDamaged.push(sh.name); stats[ak].lossPts += Math.round(pts * 0.45);
        } else {
          stats[side].active.push(sh.name); stats[ak].active.push(sh.name);
        }
      });
    });

    inspectFleetList(battleState?.fleets, false); inspectFleetList(battleState?.withdrawnFleets, true);
    const hasTheaterBases = Array.isArray(battleState?.bases) && battleState.bases.length > 0;
    const keyBaseWeights = { guadalcanal: 140, tulagi: 60, tassafaronga: 35, taivu_point: 35, buin_shortland: 70, santa_isabel: 30 };
    if (hasTheaterBases) battleState.bases.forEach((b) => { const ak = getAllianceKey(b.owner); if ((ak === 'AXIS' || ak === 'ALLIES') && keyBaseWeights[b.id]) { stats[b.owner].basePts += keyBaseWeights[b.id]; stats[ak].basePts += keyBaseWeights[b.id]; } });

    const axisNet = stats.AXIS.basePts + stats.ALLIES.lossPts - stats.AXIS.lossPts, alliesNet = stats.ALLIES.basePts + stats.AXIS.lossPts - stats.ALLIES.lossPts;
    const playerSide = battleState?.playerSide || 'JP', playerDiff = (getAllianceKey(playerSide) === 'AXIS' ? 1 : -1) * (axisNet - alliesNet);
    const verdict = playerDiff >= 140 ? `${ownerLabel(playerSide)} 決定的大勝利` : playerDiff >= 55 ? `${ownerLabel(playerSide)} 戦術的勝利` : playerDiff <= -140 ? `${ownerLabel(playerSide)} 戦略的敗北` : playerDiff <= -55 ? `${ownerLabel(playerSide)} 戦術的敗北` : '戦略的引き分け（戦線膠着）';
    return { playerSide, verdict, jpNet: axisNet, usNet: alliesNet, axisNet, alliesNet, stats, hasTheaterBases, hendersonOwner: (hasTheaterBases && battleState.bases.find((b) => b.id === 'guadalcanal')?.owner) || 'US' };
  }

  const FACTION_META = {
    JP: ['日本軍', '#ff6b6b'], US: ['米軍', '#5ca8ff'], IT: ['イタリア軍', '#4ade80'], UK: ['英軍', '#38bdf8'],
    NL: ['蘭軍', '#fb923c'], DE: ['独軍', '#a3a3a3'], AU: ['豪軍', '#34d399'], CN: ['中華民国軍', '#60a5fa'],
    CCP: ['中共軍', '#f87171'], MAN: ['満州国軍', '#facc15'], TH: ['タイ軍', '#c084fc']
  };
  const ownerLabel = (o) => FACTION_META[o]?.[0] || '未占領／中立';
  const ownerColor = (o) => FACTION_META[o]?.[1] || '#93a8bd';

  global.SolomonLogistics = {
    ALL_FACTIONS, FACTION_ALLIANCES, isPlayableFaction, getAllianceKey, getAlliedOwners, getEnemyOwners, isAlliedFaction, isEnemyFaction, areFactionsAtWar,
    DEFAULT_WITHDRAWAL_ZONES, findWithdrawalZoneForFleet, withdrawFleetFromTheater,
    SUPPLY_TYPES, WATER_SOURCES, AIRBASE_TYPES, TERRAIN_SIZES, BASE_FACILITY_TYPES,
    get LAND_TERRAIN_TYPES() { return getGroundApi().LAND_TERRAIN_TYPES || {}; },
    get GROUND_WEAPON_TYPES() { return getGroundApi().GROUND_WEAPON_TYPES || {}; },
    get TECH_TREE_DEFS() { return getTreeApi().TECH_TREE_DEFS || {}; },
    get DOCTRINE_TREE_DEFS() { return getTreeApi().DOCTRINE_TREE_DEFS || {}; },
    isNodeLockedByExclusion: (...a) => getTreeApi().isNodeLockedByExclusion?.(...a),
    getTreeNodesByTab: (...a) => getTreeApi().getTreeNodesByTab?.(...a) || [],
    getMaxResearchSlots: (...a) => getTreeApi().getMaxResearchSlots?.(...a) || 2,
    ensureFactionProgression: (...a) => getTreeApi().ensureFactionProgression?.(...a),
    recalculateFactionModifiers: (...a) => getTreeApi().recalculateFactionModifiers?.(...a),
    unlockDoctrineByPlayer: (...a) => getTreeApi().unlockDoctrineByPlayer?.(...a),
    setManualTorpedoType: (...a) => getTreeApi().setManualTorpedoType?.(...a),
    toggleResearchFocus: (...a) => getTreeApi().toggleResearchFocus?.(...a),
    executeUnitTraining: (...a) => getTreeApi().executeUnitTraining?.(...a),
    advanceFactionResearchAndDoctrine: (...a) => getTreeApi().advanceFactionResearchAndDoctrine?.(...a) || [],
    getEraDoctrineProfile, getEraMaxShips,
    bases, isBaseKnownTo, getBaseMaxStock, getBaseById: (id, baseList = bases) => baseList.find((b) => b.id === id),
    ensureBaseIntel, recordBaseIntelSnapshot,
    getBaseAirSpec, summarizeBaseDefense, getBaseAutoGuardRange, getFleetSensors, evaluateHiddenBaseDiscovery, checkWatchtowerDetections,
    processDailyBaseLogistics, processHourlyBaseRepairs, processSubmarineHourlyCycle,
    findNearbyFriendlyBase, findNearbyEnemyBase, findNearbyLandingTarget, findNearbyMergeableFleets, findNearbyCarrierSub,
    hasConvoyEscortShip, setConvoyTacticalFlag, getFleetCargoCapacity, getFleetUsedCargoWeight, loadCargoAndTroopsToFleet,
    resupplyFleetAtBase, unloadFleetCargoToBase,
    startShipRefit, startShipRepair, startShipConstruction,
    ensureStrategicStockpile, startFactoryProduction, deployFromStockpile, retrieveToStockpile, scrapFromStockpile, donateFromStockpile,
    loadPoolEquipmentToFleet, unloadFleetEquipmentToBase, transferCarrierAirToBase, ferryAircraftBetweenBases,
    processStrategicTurn,
    resolveDelegatedBattle, extractTacticalScenarioFromStrategic, applyTacticalOutcomeToStrategic,
    startLandMarch: (...a) => getGroundApi().startLandMarch?.(...a),
    transferLandSupply: (...a) => getGroundApi().transferLandSupply?.(...a),
    captureBase,
    resolveBaseGroundBattle: (...a) => getGroundApi().resolveBaseGroundBattle?.(...a),
    processHourlyGroundOperations: (...a) => getGroundApi().processHourlyGroundOperations?.(...a),
    createInitialBases, createInitialFleets, spawnReinforcementFleets,
    createDefaultIntelCatalog, ensureIntelCatalog, recordCatalogIntel,
    createBattleState, exportBattleState, importBattleState,
    ensureFleetIntel, getDetailLevelLabel, evaluateSigintInterceptions, getFleetMovementSpec, getTurnInfo, getEffectiveReconRange, evaluateReconVisibility, evaluateSurfaceEngagements,
    resolveStrategicCommerceRaiding, calcFleetRouteStats, runEnemyAI, evaluateScenarioOutcome,
    ownerLabel, ownerColor,
    calcNauticalMiles, calcDestinationPoint, calcPointToSegmentNm, calcSeaRouteNm, calcBearingDeg, bearingToCompass
  };
})(window);