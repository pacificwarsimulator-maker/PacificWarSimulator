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
    // 日付変更線を跨ぐ線分・点でも壊れないよう経度差を正規化する（監査2026-12-28）
    const dLon = (a, b) => (((a - b + 540) % 360) - 180);
    const cosLat = Math.cos(((aLat + bLat) * 0.5) * RAD);
    const dx = dLon(bLon, aLon) * cosLat, dy = bLat - aLat, lenSq = dx * dx + dy * dy;
    const px = dLon(pLon, aLon) * cosLat, py = pLat - aLat;
    const t = lenSq > 1e-12 ? Math.max(0, Math.min(1, (px * dx + py * dy) / lenSq)) : 0;
    return calcNauticalMiles(pLat, pLon, aLat + t * (bLat - aLat), aLon + t * dLon(bLon, aLon));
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

  // 13陣営（ソ連SU含む）。FACTION_ALLIANCES は外交正本（SolomonHistorical）が
  // 不在・未初期化のときだけ使う静的フォールバックで、直下の getAllianceKey が
  // 同盟判定に使う（ALLIES側は従来どおり末尾にFRを含む）。
  const ALL_FACTIONS = global.SolomonConstants.ALL_FACTIONS; // 正本: game/constants.js
  const FACTION_ALLIANCES = { AXIS: global.SolomonConstants.FALLBACK_ALLIANCE_AXIS, ALLIES: Object.freeze([...global.SolomonConstants.FALLBACK_ALLIANCE_ALLIED, 'FR']) };
  const isPlayableFaction = (o) => ALL_FACTIONS.includes(o);
  const getAllianceKey = (side = 'JP') => global.SolomonHistorical?.getAllianceKey?.(side) || (FACTION_ALLIANCES.AXIS.includes(side) ? 'AXIS' : FACTION_ALLIANCES.ALLIES.includes(side) ? 'ALLIES' : 'NEUTRAL');
  const getAlliedOwners = (side = 'JP') => ALL_FACTIONS.filter((o) => o !== side && isAlliedFaction(side,o));
  const isAlliedFaction = (a, b) => Boolean(a && b && a !== 'NEUTRAL' && b !== 'NEUTRAL' && (a===b || global.SolomonHistorical?.isAlliedPair?.(a,b)));
  // 「自軍・同盟」判定の正本（全体点検2026-12-29: economy/stockpile/transportの3重複を集約）。
  // isAlliedFactionは同値・中立除外を含むため意味は同一。
  const isFriendlyFaction = isAlliedFaction;
  // 敵判定は外交ペア基準（外交モデル分離第一段階）。歴史システム未初期化時のみ二分法へフォールバック
  const isEnemyFaction = (a, b) => {
    if (!a || !b || a === b || a === 'NEUTRAL' || b === 'NEUTRAL' || isAlliedFaction(a, b)) return false;
    if (global.SolomonHistorical?.hasActiveState?.()) return global.SolomonHistorical.isHostilePair(a, b);
    return getAllianceKey(a) !== 'NEUTRAL' && getAllianceKey(b) !== 'NEUTRAL' && getAllianceKey(a) !== getAllianceKey(b);
  };
  const relationOf = (a, b) => global.SolomonHistorical?.relationOf ? global.SolomonHistorical.relationOf(a, b) : (isAlliedFaction(a, b) ? 'friendly' : isEnemyFaction(a, b) ? 'hostile' : 'neutral');

  function areFactionsAtWar(sideA, sideB, eraYear = 1942, eraMonth = 8) {
    if (global.SolomonHistorical?.hasActiveState?.()) return Boolean(global.SolomonHistorical.isWarPair(sideA, sideB));
    if (!sideA || !sideB || sideA === sideB || sideA === 'NEUTRAL' || sideB === 'NEUTRAL') return false;
    const pair = [sideA, sideB];
    const hasChina = pair.includes('CN') || pair.includes('CCP');
    const hasAxisAsia = pair.includes('JP') || pair.includes('MAN') || pair.includes('TH');
    const hasWesternAllies = pair.includes('US') || pair.includes('UK') || pair.includes('NL') || pair.includes('AU') || pair.includes('FR');
    const hasEuropeanAxis = pair.includes('DE') || pair.includes('IT');

    if (hasChina && hasAxisAsia) return eraYear > 1937 || (eraYear === 1937 && eraMonth >= 7);
    if (hasEuropeanAxis && hasWesternAllies) {
      if (pair.includes('US')) return eraYear > 1941 || (eraYear === 1941 && eraMonth >= 12);
      if (pair.includes('IT')) return eraYear > 1940 || (eraYear === 1940 && eraMonth >= 6);
      return eraYear > 1939 || (eraYear === 1939 && eraMonth >= 9);
    }
    if (hasAxisAsia && hasWesternAllies) return eraYear > 1941 || (eraYear === 1941 && eraMonth >= 12);
    if (pair.includes('SU') && (pair.includes('JP') || pair.includes('MAN'))) return eraYear > 1945 || (eraYear === 1945 && eraMonth >= 8);
    if (pair.includes('SU') && hasEuropeanAxis) return eraYear > 1941 || (eraYear === 1941 && eraMonth >= 6);
    return false;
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
    // 二重離脱防止（2026-12-28ソロモン再点検）: 離脱済み艦隊の残った
    // 詳細ボタン等から再実行されても withdrawnFleets へ重複登録しない。
    if ((battleState.withdrawnFleets || []).some((fl) => fl.id === fleet.id)
      || (Array.isArray(battleState.fleets) && !battleState.fleets.some((fl) => fl.id === fleet.id))) {
      return { ok: false, reason: `${fleet.short || fleet.name}はすでに戦域から離脱しています。` };
    }
    const aliveShips = (fleet.ships || []).filter((sh) => !sh.sunk);
    if (!aliveShips.length) return { ok: false, reason: '稼働艦が存在しないため離脱できません。' };

    const targetZone = zone || findWithdrawalZoneForFleet(fleet, battleState.withdrawalZones)?.zone;
    if (!targetZone && !fleet.withdrawDest) return { ok: false, reason: '自軍の戦域離脱海域（破線サークル内）へ到達していません。' };
    const destLabel = targetZone?.short || fleet.withdrawDest || '後方根拠地';

    const redirectedAir = [];
    if (Array.isArray(battleState.airFlights)) {
      const friendlyAirBases = (battleState.bases || []).filter((b) => (b.owner === fleet.owner || isAlliedFaction(b.owner, fleet.owner)) && airFacilityLvOf(b) > 0 && (b.runwayDamage || 0) < 85);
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

  // 旧5物資＆新15物資定義（後方互換維持）
  const SUPPLY_TYPES = [
    { key: 'fuel', label: '燃料', icon: '■' }, { key: 'ammo', label: '弾薬', icon: '▲' },
    { key: 'food', label: '糧食', icon: '●' }, { key: 'water', label: '真水', icon: '◆' },
    { key: 'cement', label: 'セメント', icon: '▪' }
  ];

  const getAllResourceTypes = () => global.SolomonStrategicWorld?.RESOURCE_TYPES || [
    { key: 'crudeOil', label: '原油', short: '原油', icon: '■' },
    { key: 'heavyOil', label: '重油', short: '重油', icon: '▪' },
    { key: 'diesel', label: '軽油', short: '軽油', icon: '▫' },
    { key: 'avgas', label: '航空機燃料', short: '航燃', icon: '◆' },
    { key: 'ironOre', label: '鉄鉱石', short: '鉄鉱', icon: '▲' },
    { key: 'scrapIron', label: '屑鉄', short: '屑鉄', icon: '◇' },
    { key: 'iron', label: '鉄（鋼材）', short: '鉄鋼', icon: '△' },
    { key: 'bauxite', label: 'ボーキサイト', short: 'ボ鉱', icon: '●' },
    { key: 'aluminum', label: 'アルミニウム', short: 'アルミ', icon: '○' },
    { key: 'cement', label: 'セメント', short: 'セメント', icon: '□' },
    { key: 'coal', label: '石炭', short: '石炭', icon: '◆' },
    { key: 'machineTools', label: '工作機械', short: '工作機械', icon: '⚙' },
    { key: 'ammo', label: '弾薬', short: '弾薬', icon: '▲' },
    { key: 'food', label: '糧食', short: '糧食', icon: '●' },
    { key: 'water', label: '真水', short: '真水', icon: '◆' }
  ];
  const getResourceLabel = (key) => getAllResourceTypes().find((r) => r.key === key)?.short || SUPPLY_TYPES.find((s) => s.key === key)?.label || key;
  const is12ResourceBase = (base) => Boolean(base && (typeof base.heavyOil === 'number' || typeof base.iron === 'number'));

  const WATER_SOURCES = {
    river:  { key: 'river', label: '河川あり（人員水自給）', dailyWaterUse: 0 },
    spring: { key: 'spring', label: '湧水・雨水貯留', dailyWaterUse: 25 },
    none:   { key: 'none', label: '水源なし（環礁・要給水）', dailyWaterUse: 65 }
  };

  const AIRBASE_TYPES = {
    airfield:   { key: 'airfield', label: '飛行場', shortIcon: '[飛]', rangePerLv: 85, ringLabel: '航空行動圏', ringStroke: 'rgba(255,224,130,0.30)', ringFill: 'rgba(255,224,130,0.04)', ringText: 'rgba(255,224,130,0.85)', ringDash: [6, 4], canLaunch: true, summary: '全機種運用可（Lv3以上で大型機解禁）・攻撃隊発進/補給/退避受入' },
    seaplane:   { key: 'seaplane', label: '水上機基地', shortIcon: '[水]', rangePerLv: 110, ringLabel: '水上機哨戒圏', ringStroke: 'rgba(77,208,225,0.34)', ringFill: 'rgba(77,208,225,0.04)', ringText: 'rgba(128,222,234,0.88)', ringDash: [6, 4], canLaunch: true, summary: '水上機・飛行艇専用・広域哨戒・滑走路破壊無効' },
    emergency:  { key: 'emergency', label: '不時着場', shortIcon: '[救]', rangePerLv: 60, ringLabel: '不時着回収圏', ringStroke: 'rgba(129,199,132,0.34)', ringFill: 'rgba(129,199,132,0.04)', ringText: 'rgba(165,214,167,0.88)', ringDash: [3, 4], canLaunch: false, summary: '攻撃発進不可・圏内で燃料切れ/被弾帰還中の味方機を回収し全損防止' },
    watchtower: { key: 'watchtower', label: '監視哨', shortIcon: '[哨]', rangePerLv: 18, ringLabel: '早期警戒監視圏', ringStroke: 'rgba(186,104,200,0.36)', ringFill: 'rgba(186,104,200,0.04)', ringText: 'rgba(206,147,216,0.88)', ringDash: [2, 4], canLaunch: false, summary: '航空機発着不可・付近を通過する敵機/敵艦を探知し司令部へ通報（遅延は監視網の整備で変わる）' }
  };
  // 航空施設として数えるのは飛行場・水上機基地だけ。監視哨のairbaseLvは
  // 監視レベル、不時着場のairbaseLvは回収圏の広さで、どちらも滑走路・駐機の
  // 規模ではない。偵察intel・事前推定・脅威判定はこの値だけを使う
  // （ムンダ監視哨を「滑走路・航空施設あり」と判定した。2026-12-28実プレイ指摘）。
  const airFacilityLvOf = (base) => (base && (base.airType === 'airfield' || base.airType === 'seaplane'))
    ? Math.max(0, base.airbaseLv || 0) : 0;

  const TERRAIN_SIZES = {
    atoll:         { key: 'atoll', label: '環礁・孤島', maxTotalSlots: 6, maxAirfieldLv: 1, maxPortLv: 1, maxBunkerLv: 2, maxCoastalLv: 2 },
    small_island:  { key: 'small_island', label: '小島', maxTotalSlots: 12, maxAirfieldLv: 2, maxPortLv: 2, maxBunkerLv: 3, maxCoastalLv: 3 },
    medium_island: { key: 'medium_island', label: '中規模島', maxTotalSlots: 20, maxAirfieldLv: 4, maxPortLv: 4, maxBunkerLv: 4, maxCoastalLv: 4 },
    major_island:  { key: 'major_island', label: '大島・要塞拠点', maxTotalSlots: 32, maxAirfieldLv: 5, maxPortLv: 5, maxBunkerLv: 5, maxCoastalLv: 5 }
  };


  const getGroundApi = () => global.SolomonGround || {};
  const getTreeApi = () => global.SolomonTechTree || {};
  const getTreeBaseSide = (side = 'JP') => getTreeApi().getTreeBaseSide ? getTreeApi().getTreeBaseSide(side) : (getAllianceKey(side) === 'AXIS' ? 'JP' : 'US');

  function getBaseMaxStock(base) {
    const world = global.SolomonStrategicWorld;
    const canonical = world?.buildMaxStockOf
      ? world.buildMaxStockOf(base?.industry || {}, base?.portLv, base?.airbaseLv, base?.isDockyard) : {};
    // 明示された上限（0含む）を優先し、欠落キーは正本式で補う
    return base?.maxStock ? { ...canonical, ...base.maxStock } : canonical;
  }
  // 備蓄上限の読み方（正本）: 明示0は0、欠落・非有限のみ無制限
  function capOf(maxStock, key) {
    const v = maxStock?.[key];
    return Number.isFinite(v) ? Math.max(0, v) : global.SolomonConstants.STOCK_CAP_FALLBACK;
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
      radar:    { lv: d.radar || 0, maxLv: t.maxAirfieldLv >= 3 ? 3 : 1, progress: 0 },
      // 方位測定局は戦前からある（日本1934年追跡・大和田1936年、米HF/DF 1937-38年）。
      // 主要拠点に初期配置し、増設は諜報画面から建設する（第4段階）
      df:       { lv: d.df ?? (['tokyo', 'yokosuka', 'kure', 'sasebo', 'singapore', 'hong_kong',
        'trincomalee', 'pearl_harbor', 'manila', 'san_francisco', 'seattle'].includes(b.id) ? 1 : 0), maxLv: 3, progress: 0 }
    };
  }

  // 情報公開範囲（2026-12-22）: 鮮度は半減期2ターン・既定5ターンで期限切れ。
  // 有名軍港・大造船所の所在は開戦前から公知として扱う（在泊艦艇・稼働状況は別情報で、偵察が要る）。
  const INTEL_FRESHNESS = { halfLifeTurns: 2, maxAgeTurns: 5 };
  const PUBLIC_DOCKYARD_IDS = new Set(['tokyo', 'yokosuka', 'osaka', 'kure', 'sasebo', 'maizuru', 'vladivostok',
    'shanghai', 'sydney', 'trincomalee', 'melbourne', 'hong_kong', 'singapore', 'bombay', 'manila',
    'soerabaja', 'pearl_harbor', 'seattle', 'san_francisco', 'san_diego']);
  const intelFreshnessWeight = (ageTurns) => {
    if (ageTurns == null || ageTurns === '') return 0;
    const age = Number(ageTurns);
    if (!Number.isFinite(age) || age < 0 || age > INTEL_FRESHNESS.maxAgeTurns) return 0;
    return Math.pow(0.5, age / INTEL_FRESHNESS.halfLifeTurns);
  };
  // 艦隊intelのlastTurnは戦略では時間刻み（ターン×72+時）で記録される場合があるため戦略ターンへ換算する
  function intelAgeTurns(lastTurn, currentTurn) {
    const last = Number(lastTurn) || 0, cur = Math.max(1, Math.floor(Number(currentTurn)) || 1);
    if (!Number.isFinite(last) || last <= 0) return Infinity;
    // 時間刻み（ターン×72+時）の記録だけ戦略ターンへ換算する。
    // 現在より先の未来記録（不正セーブ）は鮮度1にせず期限切れ扱いにする（監査）
    if (last > cur + INTEL_FRESHNESS.maxAgeTurns && last > global.SolomonConstants.strategicHourTurn(cur + 1)) return Infinity;
    const lastStrategic = (last > cur + INTEL_FRESHNESS.maxAgeTurns && last >= global.SolomonConstants.STRATEGIC_TURN_HOURS) ? Math.floor(last / global.SolomonConstants.STRATEGIC_TURN_HOURS) : last;
    return Math.max(0, cur - lastStrategic);
  }
  const createEmptyBaseIntel = () => ({ everInspected: false, lastTurn: 0, lastDateText: '', spotterName: '', detailLevel: 0, lastDetailLevel: 0, estGroundBattle: null, estGroundBattlePhase: '', groundBattleTurn: 0, runwayStatus: '未確認', runwayDamageKnown: null, estAirCount: null, estAirbaseLv: null, estPortLv: null, estDefenderMen: null, estCoastalDefense: null, estIndustryLv: null, estBerthedShips: null, estSupplyBand: null, estSupplyTurn: 0, estAirTurn: 0, dockyardKnown: null, dockyardCheckedTurn: 0, dockyardSource: '', dockyardActivityLv: null, dockyardActivityTurn: 0, runwayDamageTurn: 0, estBerthedTurn: 0, observedTurn: 0, confirmedAirKeys: [], observedDefenses: [], combatReportText: '', combatReportTurn: 0, claimCorrectionText: '', claimCorrectionTurn: 0, estFortBand: null, estFortTurn: 0, estMinefieldBand: null, estMinefieldTurn: 0, estDefenderTurn: 0, estIndustryTurn: 0, estSource: '', estConfidence: 0, estSourceTurn: 0, estScaleTurn: 0, detailReconTurn: 0 });
  // 情報公開範囲第3段階: 推定は正確値を残さず帯の中点だけを記録する。
  const intelBandMid = (value, bands) => {
    const v = Math.max(0, Number(value) || 0);
    for (const [limit, mid] of bands) if (v < limit) return mid;
    return bands[bands.length - 1][1];
  };
  const INTEL_BANDS = {
    defenderMen: [[1, 0], [300, 150], [800, 550], [1600, 1200], [3200, 2400], [6400, 4800], [12000, 9200], [20000, 16000], [32000, 26000], [Infinity, 40000]],
    airCount: [[1, 0], [6, 3], [15, 10], [30, 22], [60, 45], [120, 90], [Infinity, 150]],
    coastal: [[1, 0], [25, 13], [50, 37], [90, 70], [150, 120], [Infinity, 180]],
    industry: [[1, 0], [3, 2], [6, 4.5], [10, 8], [16, 13], [Infinity, 20]],
    berthed: [[1, 0], [4, 2], [9, 6], [18, 13], [Infinity, 24]],
    // 要塞Lv0〜5・地雷原0〜10区画の推定帯（2027-01-01）: 正確値は残さず帯中点のみ
    fort: [[1, 0], [2, 1], [4, 2.5], [Infinity, 4.5]],
    minefield: [[1, 0], [3, 1.5], [6, 4], [Infinity, 8]]
  };
  const fortBandLabel = (v) => !Number.isFinite(v) ? '不明（偵察で確認できます）'
    : v <= 0 ? '陣地は確認できず' : v < 2 ? '小規模な陣地と推定'
    : v < 4 ? '中規模の陣地と推定' : '大規模な要塞と推定';
  const minefieldBandLabel = (v) => !Number.isFinite(v) ? '不明（詳細偵察で確認できます）'
    : v <= 0 ? '地雷原は確認できず' : v < 3 ? '小規模な地雷原と推定'
    : v < 6 ? '中規模の地雷原と推定' : '大規模な地雷原と推定';
  const DOCKYARD_ACTIVITY_LABELS = ['停止中と推定', '低調と推定', '稼働中と推定', '活発と推定'];
  // 情報レイヤー第3段階: 敵補給は偵察時点の到達率を4帯へ落としてだけ記録する
  // （自軍到達帯と同じ閾値。正確な率・在庫は記録しない）。
  const SUPPLY_BAND_LABELS = ['充足', 'やや細い', '不足', '深刻な不足'];
  const supplyBandOfRate = (rate) => !Number.isFinite(rate) ? null
    : rate >= 0.85 ? 0 : rate >= 0.6 ? 1 : rate >= 0.35 ? 2 : 3;
  // 推定誤差（2026-12-26）: 帯化前の真値へノイズを加えてから帯化する。
  // 閾値近傍ほど帯がずれやすく、帯の中央ではずれにくい。振幅は年代アンカー
  // （1935年=1.0→1948年=0.36）×偵察ドクトリン段階×詳細度で決まり、
  // 1935年の粗い偵察では大きく、年代・ドクトリンが進むと小さくなる。
  // 日本は水偵による近距離目視（1942年未満・詳細偵察、1942年は逓減）で
  // 僅かに精度が上がる。米系CIC専用の係数は、偵察段階上昇・探知倍率と
  // 重なる三重取りになるため2026-12-28に外した（米優位はCIC到達時期の
  // 早さ・暗号・探知で表す）。暗号解読は諜報戦第1段階（2026-12-28）で
  // 相手別・系統別の解読度（cryptoLevel）へ置き換え、旧来の年代逓増は
  // 解読度上限カーブへ吸収して廃止した。誤差の引きは拠点・観測者・ターン・種別の
  // ハッシュで決定的に決めるため、表示のたび・セーブ/ロードで揺れず、
  // 同条件の再記録では同じ推定になる（詳細度やターンが変われば引き直す）。
  const ESTIMATE_ERROR_ERA_ANCHORS = [[1935, 1], [1938, 0.88], [1941, 0.72],
    [1942, 0.64], [1944, 0.5], [1946, 0.42], [1948, 0.36]];
  const estimateErrorEraFactor = (eraYear) => {
    const y = Number.isFinite(eraYear) ? eraYear : 1942;
    const a = ESTIMATE_ERROR_ERA_ANCHORS;
    if (y <= a[0][0]) return a[0][1];
    for (let i = 1; i < a.length; i++) {
      if (y <= a[i][0]) {
        const [y0, f0] = a[i - 1], [y1, f1] = a[i];
        return f0 + (f1 - f0) * (y - y0) / (y1 - y0);
      }
    }
    return a[a.length - 1][1];
  };
  function estimateErrorModel(opts = {}) {
    const eraYear = Number.isFinite(opts.eraYear) ? opts.eraYear : 1942;
    const detail = Math.max(1, Math.min(2, opts.detailLevel || 1));
    const stage = Math.max(1, Math.min(4,
      Math.floor(Number(opts.reconDoctrine?.stage)) || 1));
    let mul = estimateErrorEraFactor(eraYear)
      * [1, 0.85, 0.7, 0.55][stage - 1];
    const detectionMul = Number(opts.reconDoctrine?.detectionMul);
    if (Number.isFinite(detectionMul) && detectionMul > 1) {
      mul /= Math.sqrt(Math.min(1.44, detectionMul));
    }
    // 暗号解読（諜報戦第1段階）: 相手別解読度0〜100で最大-12%。
    // cryptoLevel未指定の戦術経路だけ、技術ボーナスを解読度換算で受ける。
    // 解読度と技術ボーナス換算の大きい方を使う（経路・初期化順で逆転させない）
    const crypto = Number(opts.cryptoLevel);
    const sigint = Number(opts.sigintBonus);
    const effCrypto = Math.max(Number.isFinite(crypto) ? crypto : 0,
      Number.isFinite(sigint) && sigint > 0 ? sigint * 200 : 0);
    if (effCrypto > 0) mul *= 1 - Math.min(0.12, effCrypto / 100 * 0.14);
    const treeSide = opts.observer ? getTreeBaseSide(opts.observer) : null;
    if (treeSide === 'JP' && detail >= 2 && eraYear < 1942) mul *= 0.9;
    else if (treeSide === 'JP' && detail >= 2 && eraYear < 1943) mul *= 0.95;
    return {
      eraYear, detailLevel: detail, stage, mul,
      // 補給: 到達率への加算ノイズ最大振幅。航空: 駐機数への乗算ノイズ最大率。
      supplyAmp: (detail >= 2 ? 0.18 : 0.30) * mul,
      airRate: (detail >= 2 ? 0.35 : 0.60) * mul
    };
  }
  // 決定的な一様乱数 [0,1)。FNV-1a＋xorshift仕上げで種別間の相関を避ける。
  function intelEstimateDraw(baseId, observer, turn, kind) {
    const s = `${kind}|${observer}|${baseId}|${turn}`;
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    h ^= h >>> 16; h = Math.imul(h, 0x21f0aaad);
    h ^= h >>> 15; h = Math.imul(h, 0x735a2d97);
    h ^= h >>> 15;
    return (h >>> 0) / 4294967296;
  }
  // 誤差ノイズ [-1,1]。一様乱数2つの和（三角分布）で中心寄りにし、
  // 極端なずれを稀にする（平時100%が大きく外れて見える頻度を抑える）。
  const intelEstimateNoise = (baseId, observer, turn, kind) =>
    intelEstimateDraw(baseId, observer, turn, kind)
    + intelEstimateDraw(baseId, observer, turn, `${kind}b`) - 1;
  // 接触位置の推定誤差（真値漏れ是正第1段階2027-01-01）: 記録・表示・
  // AI追尾に使う位置は真座標でなく、決定的誤差を加えた推定位置にする。
  // 誤差は艦隊・観測者・接触開始ターン・精度で決まり、継続接触中は
  // 誤差ベクトルを保持するため表示やセーブ/ロードで揺れず、ゲーム乱数も
  // 消費しない。上限は精度1で約45nm・精度2で約25nm・精度3で約12nm
  // （1935年基準。年代・偵察ドクトリンで estimateErrorModel により縮む）。
  function estimateFleetPositionOffset(fleetKey, observer, turn, detailLevel, opts = {}) {
    const lv = Math.max(1, Math.min(3, Math.floor(Number(detailLevel)) || 1));
    const maxNm = (lv <= 1 ? 45 : lv === 2 ? 25 : 12)
      * estimateErrorModel({ eraYear: opts.eraYear,
        detailLevel: lv >= 3 ? 2 : 1, observer,
        reconDoctrine: opts.reconDoctrine, sigintBonus: opts.sigintBonus }).mul;
    const seedTurn = Math.max(0, Math.floor(Number(turn)) || 0);
    const bearingDeg = intelEstimateDraw(fleetKey || 'fleet', observer || 'JP',
      seedTurn, `fleet:posBearing${lv}`) * 360;
    const distNm = Math.max(1.5, Math.min(maxNm,
      Math.abs(intelEstimateNoise(fleetKey || 'fleet', observer || 'JP',
        seedTurn, `fleet:posDist${lv}`)) * maxNm));
    return { bearingDeg: Number(bearingDeg.toFixed(3)),
      distNm: Number(distNm.toFixed(3)) };
  }
  function applyFleetPositionOffset(lat, lon, offset) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return [lat, lon];
    if (!offset || !Number.isFinite(offset.distNm) || offset.distNm <= 0) {
      return [lat, lon];
    }
    const [estLat, estLon] = calcDestinationPoint(lat, lon,
      offset.bearingDeg || 0, offset.distNm);
    return [estLat, ((estLon + 540) % 360) - 180];
  }
  // SIGINT方位・距離誤差（真値漏れ是正第3段階2027-01-01）: 方位測定の
  // 誤差は決定的ハッシュで決め、ゲーム乱数を消費しない。種は日単位
  // （戦術の時間ターン÷24／戦略ターン）に束ね、毎時引き直して平均化で
  // 真方位へ寄せる経路を作らない。誤差幅は年代・方位測定局Lv・
  // sigintBonus・交会（2局以上）で縮む。最小ずれを保証し真方位と
  // 一致させない。単局は方位のみで距離は不明（distNm=null）。
  function sigintBearingEstimate(opts = {}) {
    const observer = opts.observer || 'JP';
    const fleetKey = opts.fleetKey || 'fleet';
    const stationKey = opts.stationKey || 'df';
    const seedTurn = Number.isFinite(opts.seedTurn)
      ? Math.max(0, Math.floor(opts.seedTurn))
      : Math.floor(Math.max(0, Number(opts.turn) || 0) / 24);
    const dfLv = Math.max(0, Math.min(5, Number(opts.dfLv) || 0));
    const bonus = Math.max(0, Math.min(0.4, Number(opts.sigintBonus) || 0));
    const cross = Boolean(opts.crossFixed);
    const eraMul = estimateErrorModel({ eraYear: opts.eraYear,
      detailLevel: 1, observer, reconDoctrine: opts.reconDoctrine,
      sigintBonus: bonus }).mul;
    const widthMul = eraMul / (1 + dfLv * 0.35) * (1 - Math.min(0.35, bonus * 1.2));
    const maxBearingErrDeg = Math.max(1.2, (cross ? 7 : 16) * widthMul);
    const noise = intelEstimateNoise(fleetKey, observer, seedTurn,
      `sigint:bearing:${stationKey}`);
    const bearingErrDeg = Math.sign(noise || 1) * maxBearingErrDeg
      * (0.25 + 0.75 * Math.abs(noise));
    const trueBearing = Number.isFinite(opts.trueBearingDeg)
      ? opts.trueBearingDeg : 0;
    const bearingDeg = ((trueBearing + bearingErrDeg) % 360 + 360) % 360;
    let distNm = null, distErrNm = null, maxDistErrNm = null;
    if (cross && Number.isFinite(opts.trueDistNm)) {
      maxDistErrNm = Math.max(8, 55 * widthMul);
      const dNoise = intelEstimateNoise(fleetKey, observer, seedTurn,
        `sigint:dist:${stationKey}`);
      distErrNm = Math.sign(dNoise || 1) * maxDistErrNm
        * (0.25 + 0.75 * Math.abs(dNoise));
      distNm = Math.min(340, Math.max(60, opts.trueDistNm + distErrNm));
      // 上下限への張り付きで真距離と一致させない（監査2027-01-01）
      if (Math.abs(distNm - opts.trueDistNm) < 0.05) {
        distNm = opts.trueDistNm <= 200 ? distNm + 8 : distNm - 8;
      }
    }
    return { bearingDeg: Number(bearingDeg.toFixed(3)),
      bearingErrDeg: Number(bearingErrDeg.toFixed(3)),
      maxBearingErrDeg: Number(maxBearingErrDeg.toFixed(3)),
      distNm: distNm == null ? null : Number(distNm.toFixed(1)),
      distErrNm: distErrNm == null ? null : Number(distErrNm.toFixed(1)),
      maxDistErrNm: maxDistErrNm == null ? null
        : Number(maxDistErrNm.toFixed(1)),
      crossFixed: cross, seedTurn };
  }
  // 拠点開示区分の共通化（真値漏れ是正第3段階2027-01-01）:
  // 自軍のみ正確表示。同盟と使用権のみの拠点は概況・推定表示。
  // それ以外は偵察推定（既存経路）。分類を経路ごとにばらつかせない。
  function baseDisclosureForObserver(base, observer) {
    if (!base || !observer) return 'other';
    if (base.owner === observer) return 'own';
    if (isAlliedFaction(base.owner, observer)) return 'allied';
    if (base.accessOwner
      && (base.accessOwner === observer
        || isAlliedFaction(base.accessOwner, observer))) return 'access';
    return 'other';
  }
  const isOverviewDisclosure = (base, observer) => {
    const d = baseDisclosureForObserver(base, observer);
    return d === 'allied' || d === 'access';
  };
  // 使用権のみ友好の分類共通化（2027-01-01）: 自軍・同盟・使用権を
  // 「友好側」として一本化する。正確表示は自軍のみ、同盟・使用権は
  // 概況・推定という開示範囲は baseDisclosureForObserver が決める。
  const isFriendlyDisclosureBase = (base, observer) =>
    baseDisclosureForObserver(base, observer) !== 'other';
  // 概況・推定の数値（同盟開示用）: 決定的誤差込みで帯・概数へ落とす。
  // 種は戦略ターン単位で、表示のたびに揺れずゲーム乱数も消費しない。
  function overviewEstimateValue(value, opts = {}) {
    const v = Math.max(0, Number(value) || 0);
    if (v <= 0) return 0;
    const noise = intelEstimateNoise(opts.key || 'overview',
      opts.observer || 'JP',
      Math.max(0, Math.floor(Number(opts.turn)) || 0),
      opts.kind || 'overview');
    const rate = Number.isFinite(opts.rate) ? opts.rate : 0.22;
    return Math.max(1, Math.round(v * (1 + noise * rate)));
  }
  function overviewCountText(value, opts = {}, unit = '') {
    const v = Math.max(0, Number(value) || 0);
    if (v <= 0) return `なし`;
    const est = overviewEstimateValue(v, opts);
    if (est < 5) return `数${unit}`;
    if (est < 20) return `約${Math.max(5, Math.round(est / 5) * 5)}${unit}`;
    if (est < 200) return `約${Math.round(est / 10) * 10}${unit}`;
    if (est < 2000) return `約${(Math.round(est / 100) * 100).toLocaleString()}${unit}`;
    return `約${(Math.round(est / 500) * 500).toLocaleString()}${unit}`;
  }
  // イベント・ログの公知／内部／諜報分離（真値漏れ是正第3段階2027-01-01）。
  // scope: 'public'（公知・全員表示）／'internal'（他国内部。自軍のみ
  // 正確、同盟・使用権は概況文、他国は諜報経路の推定文のみ）／
  // 'intel'（諜報経路でのみ推定表示）。諜報経路の到達は決定的抽選で、
  // sigintBonusで上がる。ゲーム乱数は消費しない。
  const INFO_LOG_SCOPES = ['public', 'internal', 'intel'];
  function classifyInfoLogScope(entry = {}) {
    return INFO_LOG_SCOPES.includes(entry.scope) ? entry.scope : 'internal';
  }
  function pushScopedInfoLog(logs, state, entry = {}) {
    if (!Array.isArray(logs) || !entry || typeof entry.text !== 'string') {
      return false;
    }
    const scope = classifyInfoLogScope(entry);
    const playerSide = state?.playerSide || entry.observer || 'JP';
    if (scope === 'public') { logs.push(entry.text); return true; }
    const owner = entry.owner || null;
    if (scope === 'internal' && owner && owner === playerSide) {
      logs.push(entry.text); return true;
    }
    const allied = owner && (isAlliedFaction(owner, playerSide)
      || entry.accessOwner === playerSide
      || (entry.accessOwner
        && isAlliedFaction(entry.accessOwner, playerSide)));
    if (scope === 'internal' && allied) {
      const overview = entry.overviewText || entry.intelText;
      if (overview) { logs.push(overview); return true; }
      return false;
    }
    if (!entry.intelText) return false;
    const bonus = Math.max(0, Math.min(0.4,
      Number(state?.factions?.[playerSide]?.techBonuses?.sigintBonus) || 0));
    const chance = Math.max(0.15, Math.min(0.8, 0.35 + bonus * 1.2));
    const turn = Math.max(0, Math.floor(Number(state?.currentTurn)) || 0);
    const draw = intelEstimateDraw(entry.key || entry.text.slice(0, 24),
      playerSide, turn, `infoLog:${owner || 'unknown'}`);
    if (draw >= chance) return false;
    logs.push(entry.intelText.startsWith('【諜報】')
      ? entry.intelText : `【諜報】${entry.intelText}`);
    return true;
  }
  // 誤差の対称性（2026-12-28）: 史実の敵情推定は過大評価に偏るため、
  // ノイズの平均を振幅の2割だけ上へ寄せる（1935年詳細1の駐機で平均+12%、
  // 補給到達率で平均+0.06。年代・段階が進むと振幅とともに消える）。
  const ESTIMATE_OVER_BIAS = 0.2;
  // 真値到達率→誤差込み推定帯。noise省略時は誤差なし（真値の帯）。
  const supplyBandWithError = (rate, amp, noise) => !Number.isFinite(rate) ? null
    : supplyBandOfRate(Math.max(0, Math.min(1.15,
      rate + (Number.isFinite(noise)
        ? (noise + ESTIMATE_OVER_BIAS) * (amp || 0) : 0))));
  // 真値駐機数→誤差込み推定帯の中点。駐機0も完全確実にはしない
  // （偽装・分散・格納庫・ダミー機。監査2026-12-26）: 誤差率に比例した
  // 小確率で「1〜5機」帯（中点3）までだけ誤認し、脅威区分は上げない。
  // 逆に真値1〜5機が「駐機影なし」と読める経路も同程度入れる。
  // draw省略時は従来どおり（直接呼び出し互換）。
  const airCountWithError = (actualAir, rate, noise, draw) => {
    const n = Math.max(0, Number(actualAir) || 0);
    const falseP = Math.min(0.12, Math.max(0, Number(rate) || 0) / 6);
    if (n === 0) return Number.isFinite(draw) && draw < falseP ? 3 : 0;
    if (n <= 5 && Number.isFinite(draw) && draw < falseP / 2) return 0;
    const factor = Number.isFinite(noise)
      ? 1 + (noise + ESTIMATE_OVER_BIAS) * (rate || 0) : 1;
    // 帯閾値ちょうどの真値は帯中点からノイズを引く（符号だけで約50%が
    // 隣帯へ落ちる境界アーティファクト防止。監査2026-12-26）
    const exactIdx = INTEL_BANDS.airCount.findIndex(([limit]) => n === limit);
    const baseVal = exactIdx >= 0 ? INTEL_BANDS.airCount[exactIdx + 1][1] : n;
    return intelBandMid(Math.max(1, Math.round(baseVal * factor)), INTEL_BANDS.airCount);
  };
  // 拠点intel帯（守備・沿岸・工業・在泊）への誤差横展開（2026-12-26）。
  // 駐機数と同じ乗算ノイズ（airRate）で帯化前にずらす。真値0も完全確実には
  // せず、誤差率に比例した小確率で最小帯までだけ誤認する（偽装・分散・
  // 隠蔽。逆に最小帯の真値が「なし」と読める経路も同程度入れる）。
  // noise/draw省略時は誤差なし（真値の帯）。
  const intelBandWithError = (value, bands, rate, noise, draw) => {
    const v = Math.max(0, Number(value) || 0);
    const falseP = Math.min(0.12, Math.max(0, Number(rate) || 0) / 6);
    if (v === 0) return Number.isFinite(draw) && draw < falseP ? bands[1][1] : bands[0][1];
    if (v < bands[1][0] && Number.isFinite(draw) && draw < falseP / 2) return bands[0][1];
    const factor = Number.isFinite(noise)
      ? 1 + (noise + ESTIMATE_OVER_BIAS) * (rate || 0) : 1;
    const exactIdx = bands.findIndex(([limit]) => v === limit);
    const baseVal = exactIdx >= 0 && bands[exactIdx + 1] ? bands[exactIdx + 1][1] : v;
    return intelBandMid(Math.max(bands[1][0] > 1 ? 1 : 0.01, baseVal * factor), bands);
  };
  // 施設規模区分（0／1.5／3.5／5）への誤差。存在自体（0か否か）は
  // 観測で分かるため変えず、規模区分だけが隣へずれる場合がある。
  const scaleMidWithError = (lv, mul, noise) => {
    const v = Math.max(0, Number(lv) || 0);
    if (v <= 0) return 0;
    const shifted = Number.isFinite(noise) ? v + noise * 1.1 * (mul || 0) : v;
    return shifted < 2.5 ? 1.5 : shifted < 4.5 ? 3.5 : 5; // 閾値は区分中点（Lv2/4の約50%上ずれ防止）
  };
  // 読込・旧セーブのintel正規化（監査）: 観測者と項目を既知のものへ限定し、
  // 推定値は帯の中点へ寄せ、正確値・負数・巨大値・未知項目を残さない。
  const snapToBandMid = (value, bands) => {
    if (!Number.isFinite(value)) return null;
    let best = bands[0][1];
    bands.forEach(([, mid]) => { if (Math.abs(mid - value) < Math.abs(best - value)) best = mid; });
    return best;
  };
  const cleanIntelText = (v, max = 60) => typeof v === 'string'
    ? v.replace(/[<>&"']/g, '').slice(0, max) : '';
  function sanitizeBaseIntelSnap(raw) {
    const out = createEmptyBaseIntel();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    out.everInspected = raw.everInspected === true;
    const turnOf = (v) => Number.isFinite(v) && v > 0 ? Math.min(100000, Math.floor(v)) : 0;
    out.lastTurn = turnOf(raw.lastTurn);
    out.lastDateText = cleanIntelText(raw.lastDateText, 40);
    out.spotterName = cleanIntelText(raw.spotterName);
    out.detailLevel = Math.max(0, Math.min(2, Math.floor(Number(raw.detailLevel)) || 0));
    out.lastDetailLevel = Math.max(0, Math.min(2, Math.floor(Number(raw.lastDetailLevel)) || 0));
    out.estGroundBattle = raw.estGroundBattle === true ? true : raw.estGroundBattle === false ? false : null;
    out.estGroundBattlePhase = ['膠着', '圧迫', '突破口形成', '崩壊寸前', '防衛線崩壊'].includes(raw.estGroundBattlePhase) ? raw.estGroundBattlePhase : '';
    out.groundBattleTurn = turnOf(raw.groundBattleTurn);
    out.runwayStatus = cleanIntelText(raw.runwayStatus, 80) || '未確認';
    out.runwayDamageKnown = Number.isFinite(raw.runwayDamageKnown)
      ? snapToBandMid(Math.max(0, Math.min(100, raw.runwayDamageKnown)), [[1, 0], [45, 25], [80, 65], [90, 85], [Infinity, 95]]) : null;
    out.estAirCount = snapToBandMid(raw.estAirCount, INTEL_BANDS.airCount);
    out.estAirbaseLv = [0, 1.5, 3.5, 5].includes(raw.estAirbaseLv) ? raw.estAirbaseLv : null;
    out.estPortLv = [0, 1.5, 3.5, 5].includes(raw.estPortLv) ? raw.estPortLv : null;
    out.estDefenderMen = snapToBandMid(raw.estDefenderMen, INTEL_BANDS.defenderMen);
    out.estCoastalDefense = snapToBandMid(raw.estCoastalDefense, INTEL_BANDS.coastal);
    out.estIndustryLv = snapToBandMid(raw.estIndustryLv, INTEL_BANDS.industry);
    out.estBerthedShips = snapToBandMid(raw.estBerthedShips, INTEL_BANDS.berthed);
    out.estSupplyBand = Number.isInteger(raw.estSupplyBand)
      && raw.estSupplyBand >= 0 && raw.estSupplyBand <= 3 ? raw.estSupplyBand : null;
    out.estSupplyTurn = turnOf(raw.estSupplyTurn);
    out.estAirTurn = turnOf(raw.estAirTurn);
    out.dockyardKnown = raw.dockyardKnown === true ? true : raw.dockyardKnown === false ? false : null;
    out.dockyardCheckedTurn = turnOf(raw.dockyardCheckedTurn);
    out.dockyardSource = cleanIntelText(raw.dockyardSource);
    out.dockyardActivityLv = Number.isInteger(raw.dockyardActivityLv)
      && raw.dockyardActivityLv >= 0 && raw.dockyardActivityLv <= 3 ? raw.dockyardActivityLv : null;
    out.dockyardActivityTurn = turnOf(raw.dockyardActivityTurn);
    out.runwayDamageTurn = turnOf(raw.runwayDamageTurn);
    out.estBerthedTurn = turnOf(raw.estBerthedTurn);
    out.observedTurn = turnOf(raw.observedTurn);
    out.confirmedAirKeys = Array.isArray(raw.confirmedAirKeys)
      ? raw.confirmedAirKeys.filter((k) => typeof k === 'string').slice(0, 3) : [];
    out.observedDefenses = Array.isArray(raw.observedDefenses)
      ? raw.observedDefenses.filter((k) => typeof k === 'string').map((k) => cleanIntelText(k, 40)).slice(0, 8) : [];
    out.combatReportText = cleanIntelText(raw.combatReportText, 200);
    out.combatReportTurn = turnOf(raw.combatReportTurn);
    out.claimCorrectionText = cleanIntelText(raw.claimCorrectionText, 240);
    out.claimCorrectionTurn = turnOf(raw.claimCorrectionTurn);
    out.estFortBand = snapToBandMid(raw.estFortBand, INTEL_BANDS.fort);
    out.estFortTurn = turnOf(raw.estFortTurn);
    out.estMinefieldBand = snapToBandMid(raw.estMinefieldBand, INTEL_BANDS.minefield);
    out.estMinefieldTurn = turnOf(raw.estMinefieldTurn);
    out.estDefenderTurn = turnOf(raw.estDefenderTurn);
    out.estIndustryTurn = turnOf(raw.estIndustryTurn);
    out.estSource = cleanIntelText(raw.estSource);
    out.estConfidence = Math.max(0, Math.min(3, Math.floor(Number(raw.estConfidence)) || 0));
    out.estSourceTurn = turnOf(raw.estSourceTurn);
    out.estScaleTurn = turnOf(raw.estScaleTurn);
    out.detailReconTurn = turnOf(raw.detailReconTurn);
    return out;
  }
  function ensureBaseIntel(base) {
    if (!base) return;
    const raw = (base.intel && typeof base.intel === 'object' && !Array.isArray(base.intel)) ? base.intel : {};
    base.intel = {};
    ALL_FACTIONS.forEach((side) => { base.intel[side] = sanitizeBaseIntelSnap(raw[side]); });
    // 旧記録は監視哨・不時着場のLvを航空施設規模として残しているため、
    // 現在種別が発進不可なら規模と滑走路文面を実態へ寄せる（2026-12-28）
    if (airFacilityLvOf(base) <= 0) {
      Object.values(base.intel).forEach((snap) => {
        if (!snap.everInspected) return;
        snap.estAirbaseLv = 0;
        if (snap.runwayStatus === '航空施設稼働中と推定') {
          snap.runwayStatus = base.airType === 'emergency' && (base.airbaseLv || 0) > 0
            ? '不時着場程度' : '滑走路・航空施設なし';
        }
      });
    }
  }
  // 所有陣営が変わったら、旧所有者の補給網・駐機・守備・在泊・工廠稼働に
  // 基づく推定帯は新所有者の推定として残さない（占領直後の誤表示防止。
  // 監査2026-12-25、クリア範囲拡張2026-12-26）。
  // 施設規模・工業規模・滑走路被害・工廠所在など物理的に残る記録は残す。
  function clearBaseEstimateOnOwnerChange(base) {
    if (!base?.intel || typeof base.intel !== 'object') return;
    Object.values(base.intel).forEach((snap) => {
      if (!snap || typeof snap !== 'object') return;
      snap.estSupplyBand = null; snap.estAirCount = null; snap.confirmedAirKeys = [];
      snap.estSupplyTurn = 0; snap.estAirTurn = 0;
      snap.estDefenderMen = null; snap.estCoastalDefense = null;
      snap.estBerthedShips = null; snap.estBerthedTurn = 0;
      // 滑走路被害は占領時に増えるため旧推定を残さない。観測防衛施設は
      // 物理的に残るため保持する（監査2026-12-26）
      snap.runwayDamageKnown = null; snap.runwayDamageTurn = 0; snap.runwayStatus = '未確認';
      snap.dockyardActivityLv = null; snap.dockyardActivityTurn = 0;
      snap.estGroundBattle = null; snap.estGroundBattlePhase = ''; snap.groundBattleTurn = 0;
      snap.combatReportText = ''; snap.combatReportTurn = 0;
      snap.claimCorrectionText = ''; snap.claimCorrectionTurn = 0;
      snap.estFortBand = null; snap.estFortTurn = 0;
      snap.estMinefieldBand = null; snap.estMinefieldTurn = 0;
      snap.estDefenderTurn = 0; snap.estIndustryTurn = 0;
      snap.estSource = ''; snap.estConfidence = 0; snap.estSourceTurn = 0;
    });
  }
  // 造船工廠の所在が観測者に判明しているか。自軍・同盟は正確、公知の有名軍港は初期判明、
  // それ以外は拠点偵察（detailLevel2）等の確認記録がある場合のみ。未判明でも「無い」とは言わない。
  function dockyardIntelStatus(base, observer) {
    if (!base || !base.isDockyard) return { known: false, checked: false, source: '' };
    if (base.owner === observer) return { known: true, checked: true, source: '自軍' };
    if (isOverviewDisclosure(base, observer)) return { known: true, checked: true, source: '同盟・使用権の概況' };
    if (PUBLIC_DOCKYARD_IDS.has(base.id)) return { known: true, checked: true, source: '公知の軍港・造船所' };
    const snap = base.intel?.[observer];
    if (snap?.dockyardKnown === true) return { known: true, checked: true, source: snap.dockyardSource || '偵察' };
    return { known: false, checked: snap?.dockyardKnown === false, source: snap?.dockyardSource || '' };
  }
  const isDockyardKnownTo = (base, observer) => dockyardIntelStatus(base, observer).known;

  function recordBaseIntelSnapshot(base, observer, opts = {}) {
    if (!base || !observer || baseDisclosureForObserver(base, observer) !== 'other') return null;
    ensureBaseIntel(base);
    const prev = base.intel[observer], turn = Math.max(1, Math.floor(Number(opts.intelTurn ?? opts.turn)) || 1), lv = Math.max(1, Math.min(2, opts.detailLevel || 1));
    const snap = { ...prev, everInspected: true, lastTurn: turn, lastDateText: turn <= global.SolomonConstants.TACTICAL_MAX_TURN ? getTurnInfo(turn).dateText : '', spotterName: opts.spotterName || prev.spotterName || '偵察部隊', detailLevel: Math.max(prev.detailLevel || 0, lv), lastDetailLevel: lv,
      detailReconTurn: lv >= 2 ? turn : (prev.detailReconTurn || 0) };
    const rwDmg = base.airType === 'airfield' ? (base.runwayDamage || 0) : 0;
    const errModel = estimateErrorModel({
      eraYear: opts.eraYear, detailLevel: lv, observer,
      reconDoctrine: opts.reconDoctrine, sigintBonus: opts.sigintBonus, cryptoLevel: opts.cryptoLevel
    });
    const noiseOf = (kind) => opts.noRandomEstimate ? undefined
      : intelEstimateNoise(base.id, observer, turn, kind);
    const drawOf = (kind) => opts.noRandomEstimate ? undefined
      : intelEstimateDraw(base.id, observer, turn, kind);
    // 地上戦存在の推定記録（真値漏れ4〜6）: 現在真値を表示で直接読まず、
    // 偵察時点の推定だけを残す。見落とし・誤認・局面ずれは決定的誤差。
    {
      const gbActive = Boolean(base.groundBattle?.active);
      const missP = opts.noRandomEstimate ? 0 : Math.min(0.35, 0.30 * errModel.mul * (lv >= 2 ? 0.55 : 1));
      const falseP = opts.noRandomEstimate ? 0 : Math.min(0.12, errModel.airRate / 6);
      const draw = drawOf('groundBattle');
      snap.estGroundBattle = gbActive ? !(Number.isFinite(draw) && draw < missP)
        : Boolean(Number.isFinite(draw) && draw < falseP);
      const phases = ['膠着', '圧迫', '突破口形成', '崩壊寸前', '防衛線崩壊'];
      let phaseIdx = phases.indexOf(base.groundBattle?.phaseLabel);
      if (phaseIdx < 0) phaseIdx = 0;
      if (!opts.noRandomEstimate && snap.estGroundBattle) {
        const shiftP = Math.min(0.30, errModel.airRate * 0.45);
        const sd = drawOf('groundBattlePhase');
        if (Number.isFinite(sd) && sd < shiftP / 2) phaseIdx = Math.max(0, phaseIdx - 1);
        else if (Number.isFinite(sd) && sd > 1 - shiftP / 2) phaseIdx = Math.min(phases.length - 1, phaseIdx + 1);
      }
      snap.estGroundBattlePhase = snap.estGroundBattle ? phases[phaseIdx] : '';
      snap.groundBattleTurn = turn;
    }
    // 施設規模は正確値でなく概算区分の中点で記録する（制海レイヤーの敵飛行場入力など）。
    // 規模区分自体にも推定誤差が乗り、隣の区分へずれる場合がある（2026-12-26）。
    const scaleMid = (lv) => (lv || 0) <= 0 ? 0 : lv <= 2 ? 1.5 : lv <= 4 ? 3.5 : 5;
    snap.estAirbaseLv = opts.noRandomEstimate ? scaleMid(airFacilityLvOf(base))
      : scaleMidWithError(airFacilityLvOf(base), errModel.mul, noiseOf('airbaseScale'));
    snap.estPortLv = opts.noRandomEstimate ? scaleMid(base.portLv || 0)
      : scaleMidWithError(base.portLv || 0, errModel.mul, noiseOf('portScale'));
    snap.estScaleTurn = turn;
    // 通常偵察でも出所・信頼度を更新し、古い任務出所を残さない（監査2026-12-28）
    snap.estSource = opts.spotterName || '偵察部隊';
    snap.estConfidence = lv >= 2 ? 3 : 2;
    snap.estSourceTurn = turn;
    // 第3段階: 守備・沿岸防御・工業は帯の中点だけを記録する（正確値は残さない）。
    // 帯化前に推定誤差を加えるため、真値の帯とはずれる場合がある（2026-12-26）。
    const defenderMen = (base.groundUnits || [])
      .filter((u) => !u.marching && (u.manpower || 0) > 0
        && (u.owner === base.owner || isAlliedFaction(u.owner, base.owner)
          // 使用権保持者の駐留部隊も守備として帯へ反映する（2026-12-28）
          || (base.accessOwner && (u.owner === base.accessOwner
            || isAlliedFaction(u.owner, base.accessOwner)))))
      .reduce((a, u) => a + (u.manpower || 0), 0);
    snap.estDefenderMen = intelBandWithError(defenderMen, INTEL_BANDS.defenderMen,
      errModel.airRate, noiseOf('defender'), drawOf('defenderFalse'));
    snap.estCoastalDefense = intelBandWithError(summarizeBaseDefense(base).coastalDefense || 0,
      INTEL_BANDS.coastal, errModel.airRate, noiseOf('coastal'), drawOf('coastalFalse'));
    snap.estIndustryLv = intelBandWithError(
      Object.values(base.industry || {}).reduce((a, v) => a + Math.max(0, v || 0), 0),
      INTEL_BANDS.industry, errModel.airRate, noiseOf('industry'), drawOf('industryFalse'));
    snap.estDefenderTurn = turn; snap.estIndustryTurn = turn;
    // 要塞・地雷原の推定帯記録（2027-01-01）: 真値を表示・AI経路で直接
    // 読まず、偵察時点の帯だけを残す。要塞は詳細1でも概形が見えるが、
    // 地雷原は詳細2の確認でだけ更新する（詳細1で旧記録を消さない）。
    snap.estFortBand = intelBandWithError(base.fortLevel || 0, INTEL_BANDS.fort,
      errModel.airRate, noiseOf('fort'), drawOf('fortFalse'));
    snap.estFortTurn = turn;
    if (lv >= 2) {
      snap.estMinefieldBand = intelBandWithError(base.minefields || 0,
        INTEL_BANDS.minefield, errModel.airRate,
        noiseOf('minefield'), drawOf('minefieldFalse'));
      snap.estMinefieldTurn = turn;
    }
    if (Number.isFinite(opts.berthedShipCount)) {
      snap.estBerthedShips = intelBandWithError(opts.berthedShipCount, INTEL_BANDS.berthed,
        errModel.airRate, noiseOf('berthed'), drawOf('berthedFalse'));
      snap.estBerthedTurn = turn;
    }
    // 補給帯は偵察時点で渡された到達率へ推定誤差を加えてから帯だけを記録する
    // （真値の帯とは1帯ずれる場合がある。正確な率は記録しない）。渡されなければ
    // 前回の帯を新しい確認として持ち越さない（鮮度の水増し防止）。
    // supplyRate未指定（戦果報告・戦術航空偵察・平時）は既存帯を消さず、
    // 確認ターンも進めない（鮮度はestSupplyTurnで別管理。監査2026-12-26）
    if (Number.isFinite(opts.supplyRate)) {
      snap.estSupplyBand = opts.noRandomEstimate
        ? supplyBandOfRate(opts.supplyRate)
        : supplyBandWithError(opts.supplyRate, errModel.supplyAmp,
          intelEstimateNoise(base.id, observer, turn, 'supply'));
      snap.estSupplyTurn = turn;
    }
    if (PUBLIC_DOCKYARD_IDS.has(base.id) && base.isDockyard) {
      snap.dockyardKnown = true; snap.dockyardCheckedTurn = turn; snap.dockyardSource = '公知の軍港・造船所';
    } else if (lv >= 2) {
      snap.dockyardKnown = Boolean(base.isDockyard); snap.dockyardCheckedTurn = turn; snap.dockyardSource = opts.spotterName || '拠点偵察';
    }
    // 工廠稼働・船台の埋まり具合は、所在判明＋偵察記録がある場合だけ
    // 区分で記録する（正確な占有数・建造中艦名は記録しない）
    if (snap.dockyardKnown === true && Number.isFinite(opts.dockyardJobCount)) {
      const jobs = Math.max(0, opts.dockyardJobCount);
      let activityLv = jobs === 0 ? 0 : jobs <= 2 ? 1 : jobs <= 5 ? 2 : 3;
      // 稼働区分にも推定誤差が乗る（船台の埋まり具合は遠目では読み違える。
      // 2026-12-26）: 誤差率に比例した確率で隣の区分へずれる。
      if (!opts.noRandomEstimate) {
        const shiftP = Math.min(0.3, errModel.airRate * 0.45);
        const draw = drawOf('dockyardActivity');
        if (draw < shiftP / 2) activityLv = Math.max(0, activityLv - 1);
        else if (draw > 1 - shiftP / 2) activityLv = Math.min(3, activityLv + 1);
      }
      snap.dockyardActivityLv = activityLv;
      snap.dockyardActivityTurn = turn;
    }

    if (base.airType === 'airfield' && (base.airbaseLv || 0) > 0) {
      // 滑走路被害も正確な%でなく区分の中点だけを記録する（監査）
      const runwayBand = (dmg) => dmg >= 90 ? [95, '使用不能'] : dmg >= 80 ? [85, '閉鎖・戦闘機のみ可']
        : dmg >= 45 ? [65, '大破・制限中'] : dmg > 0 ? [25, '一部損傷'] : [0, '発着支障なし'];
      // 滑走路被害の推定にも誤差が乗る（2026-12-26）: 帯化前に
      // 詳細1最大±30／詳細2最大±18ポイント×誤差係数のノイズを加える。
      // 被害0が「一部損傷」と読める・軽微な被害を見落とす場合がある。
      const runwayWithError = (dmg) => {
        if (opts.noRandomEstimate) return dmg;
        const amp = (lv >= 2 ? 18 : 30) * errModel.mul;
        return Math.max(0, Math.min(100, dmg + noiseOf('runway') * amp));
      };
      // 誤差込み推定の帯判定は区分中点間で行う（被害0が約50%で
      // 「一部損傷」になる境界アーティファクト防止。監査2026-12-26）
      const runwayBandEst = (dmg) => opts.noRandomEstimate ? runwayBand(dmg)
        : dmg >= 90 ? [95, '使用不能'] : dmg >= 75 ? [85, '閉鎖・戦闘機のみ可']
        : dmg >= 45 ? [65, '大破・制限中'] : dmg >= 12.5 ? [25, '一部損傷'] : [0, '発着支障なし'];
      if (typeof opts.runwayDamageKnown === 'number' && Number.isFinite(opts.runwayDamageKnown)) {
        const [mid, label] = runwayBandEst(runwayWithError(Math.max(0, Math.min(100, opts.runwayDamageKnown))));
        snap.runwayDamageKnown = mid;
        snap.runwayDamageTurn = turn;
        snap.runwayStatus = mid > 0 ? `${label}（被害は概算区分）` : label;
      } else if (!opts.isCombatReport) {
        const estDmg = runwayWithError(rwDmg);
        // 詳細1では旧推定を消さない（定性表示のみ更新。監査2026-12-26）
        if (lv >= 2) { snap.runwayDamageKnown = runwayBandEst(estDmg)[0]; snap.runwayDamageTurn = turn; }
        snap.runwayStatus = estDmg >= 90 ? (lv >= 2 ? '使用不能（被害は概算区分）' : '滑走路使用不能') : estDmg >= 80 ? (lv >= 2 ? '閉鎖・戦闘機のみ可（被害は概算区分）' : '滑走路大破（戦闘機のみ発進可）') : estDmg >= 45 ? (lv >= 2 ? '大破・制限中（被害は概算区分）' : '滑走路損傷・発着制限') : estDmg > 0 ? (lv >= 2 ? '一部損傷（被害は概算区分）' : '滑走路に一部弾痕あり') : '滑走路異常なし';
      }
    } else if (base.airType === 'seaplane' && (base.airbaseLv || 0) > 0) snap.runwayStatus = '水上機施設は稼働中';
    else if (base.airType === 'emergency' && (base.airbaseLv || 0) > 0) snap.runwayStatus = '不時着場程度';
    else snap.runwayStatus = '滑走路・航空施設なし';

    if (!opts.isCombatReport) {
      const actualAir = Object.values(base.airUnits || {}).reduce((a, c) => a + c, 0);
      // 駐機数も正確値を残さず、推定誤差込みの帯の中点だけを記録する。
      // 従来の戦術偵察だけの乱数誤差（詳細±15%／粗±32%）を、年代×
      // ドクトリン連動の決定的誤差へ統一した（2026-12-26）。
      snap.estAirCount = airFacilityLvOf(base) <= 0 && actualAir <= 0 ? 0
        : opts.noRandomEstimate
        ? intelBandMid(actualAir, INTEL_BANDS.airCount)
        : airCountWithError(actualAir, errModel.airRate,
          intelEstimateNoise(base.id, observer, turn, 'air'),
          intelEstimateDraw(base.id, observer, turn, 'airFalse'));
      snap.estAirTurn = turn;
      // 確認済み機種・観測防衛施設は、存在しないものを作らない代わりに
      // 見落としが起こる（偽装・分散・写真判読の限界。2026-12-26）。
      // 見落とし率は誤差係数に比例し、年代・ドクトリンが進むと減る。
      const missP = opts.noRandomEstimate ? 0 : Math.min(0.35, 0.3 * errModel.mul);
      const keys = Object.keys(base.airUnits || {}).filter((k) => (base.airUnits[k] || 0) > 0);
      if (lv >= 2) {
        // 攻撃機を先に残す（キー順で4種目以降の攻撃機を見落とさない。監査2026-12-28）
        const airTypes = global.SolomonAircraft?.AIRCRAFT_TYPES || {};
        snap.confirmedAirKeys = keys.filter((k) => drawOf(`airKey:${k}`) >= missP)
          .sort((a, b) => (airTypes[b]?.isStrike ? 1 : 0) - (airTypes[a]?.isStrike ? 1 : 0))
          .slice(0, 3);
      }
      // 詳細1では確認済み機種を消さない（監査2026-12-26）
      if (lv >= 2) {
        snap.observedTurn = turn;
        const fac = base.facilities || {};
        snap.observedDefenses = [['aa', 2, '高射砲陣地'], ['radar', 1, '防空電探施設'], ['coastal', 2, '沿岸砲台'], ['bunker', 2, '掩体壕・トーチカ群'], ['mines', 1, '泊地機雷原警戒']].filter(([fk, minLv]) => (fac[fk]?.lv || 0) >= minLv && drawOf(`defense:${fk}`) >= missP).map(([, , lbl]) => lbl);
      }
    }
    if (opts.combatReportText) {
      // 記録時点で浄化する（部隊名等の記号を詳細表示へ持ち込まない。監査2027-01-01）
      snap.combatReportText = cleanIntelText(opts.combatReportText, 200);
      snap.combatReportTurn = turn;
      snap.claimCorrectionText = ''; snap.claimCorrectionTurn = 0;
    } else if (!opts.isCombatReport && prev.combatReportText
      && prev.combatReportTurn > 0 && turn > prev.combatReportTurn
      // 訂正は戦果申告を含む報告だけ（監査2027-01-01）: 上陸実施・襲撃未遂・
      // 「被害確認されず」等の報告に撃破訂正を付けない
      && /撃破と報告|炎上と報告|損害確認|集積所炎上確認|水際陣地制圧実施|滑走路は[^・]*と推定/.test(prev.combatReportText)) {
      // 戦果申告の後日訂正（2027-01-01）: 後日の偵察で確認した現在の
      // 推定帯を正とし、先の申告は未確認として扱う。真値は出さず、
      // 訂正文も推定帯・概算区分だけで作る。
      const airBandText = !Number.isFinite(snap.estAirCount) ? '駐機は不明'
        : snap.estAirCount <= 0 ? '駐機影なしと推定'
        : snap.estAirCount <= 3 ? '駐機1〜5機帯と推定'
        : snap.estAirCount <= 10 ? '駐機6〜14機帯と推定'
        : snap.estAirCount <= 22 ? '駐機15〜29機帯と推定'
        : snap.estAirCount <= 45 ? '駐機30〜59機帯と推定'
        : snap.estAirCount <= 90 ? '駐機60〜119機帯と推定' : '駐機120機以上帯と推定';
      snap.claimCorrectionText = `後日偵察による訂正: ${turn - prev.combatReportTurn}ターン前の戦果報告は未確認の申告です。現在の推定は${airBandText}、滑走路は${snap.runwayStatus || '未確認'}。申告は現在の推定と照らして扱ってください。`;
      snap.claimCorrectionTurn = turn;
    }
    base.intel[observer] = snap;
    return snap;
  }


  // 地上戦の表示・AI共用ビュー（真値漏れ4〜6＋第3段階）: 自軍が所有/
  // 交戦当事者/同居している場合だけ正確表示。同盟・使用権の関与は
  // 概況（局面のみ・突破率は出さない）。非関与は偵察推定だけ。
  function groundBattleViewForObserver(base, observer, turn = 1) {
    if (!base || !observer) return { visible: false, involved: false, estimated: false, phaseLabel: '', breakthrough: null, ageTurns: Infinity };
    const friendly = (own) => own === observer || isAlliedFaction(own, observer)
      || (base.accessOwner && (own === base.accessOwner
        || isAlliedFaction(own, base.accessOwner)));
    const gb = base.groundBattle;
    const involved = Boolean(gb?.active) && (friendly(base.owner)
      || friendly(gb.attackerSide) || friendly(gb.defenderSide)
      || (base.groundUnits || []).some((u) => friendly(u.owner) && !u.marching && (u.manpower || 0) > 0));
    if (involved) {
      const ownInvolved = base.owner === observer
        || gb.attackerSide === observer || gb.defenderSide === observer
        || (base.groundUnits || []).some((u) => u.owner === observer && !u.marching && (u.manpower || 0) > 0);
      return { visible: true, involved: true, estimated: !ownInvolved,
        phaseLabel: gb.phaseLabel || '膠着',
        breakthrough: ownInvolved && Number.isFinite(gb.breakthrough)
          ? Math.round(gb.breakthrough) : null,
        ageTurns: 0 };
    }
    const snap = base.intel?.[observer];
    const recTurn = snap?.groundBattleTurn || 0;
    const age = recTurn ? intelAgeTurns(recTurn, Math.max(1, Math.floor(Number(turn)) || 1)) : Infinity;
    if (snap?.estGroundBattle === true && age <= 5) {
      return { visible: true, involved: false, estimated: true,
        phaseLabel: snap.estGroundBattlePhase || '膠着', breakthrough: null, ageTurns: age };
    }
    return { visible: false, involved: false, estimated: false, phaseLabel: '', breakthrough: null, ageTurns: age };
  }

  // 情報公開範囲第3段階＋真値漏れ是正第3段階: 観測者から見た拠点ビュー。
  // 自軍のみ正確値。同盟・使用権は決定的誤差込みの概況・推定。
  // 非友好は偵察記録の推定帯を鮮度で重み付けし、
  // 未確認・期限切れ分は港湾・飛行場規模からの事前推定へ寄せる。
  // AI判断と表示はこの推定だけを使い、敵の正確値を読まない。
  function estimateBaseForObserver(base, observer, turn = 1) {
    if (!base) return null;
    turn = Math.max(1, Math.floor(Number(turn)) || 1);
    const disclosure = baseDisclosureForObserver(base, observer);
    const friendly = disclosure === 'own';
    const scaleMid = (lv) => (lv || 0) <= 0 ? 0 : lv <= 2 ? 1.5 : lv <= 4 ? 3.5 : 5;
    if (disclosure === 'allied' || disclosure === 'access') {
      const ov = (value, kind) => overviewEstimateValue(value,
        { key: base.id, observer, turn, kind });
      const defMenTrue = (base.groundUnits || [])
        .filter((u) => !u.marching && (u.manpower || 0) > 0 && (u.owner === base.owner || isAlliedFaction(u.owner, base.owner)
          || (base.accessOwner && (u.owner === base.accessOwner || isAlliedFaction(u.owner, base.accessOwner)))))
        .reduce((a, u) => a + (u.manpower || 0), 0);
      const airTrue = Object.values(base.airUnits || {})
        .reduce((a, c) => a + Math.max(0, c || 0), 0);
      const industryTrue = Object.values(base.industry || {})
        .reduce((a, v) => a + Math.max(0, v || 0), 0);
      const runwayTrue = base.airType === 'airfield' ? (base.runwayDamage || 0) : 0;
      return {
        friendly: true, disclosure, estimated: true, inspected: true,
        detailLevel: 2, ageTurns: 0, freshness: 1, uncertainty: 0.22,
        defMen: ov(defMenTrue, 'allyDefMen'),
        coastal: ov(summarizeBaseDefense(base).coastalDefense || 0, 'allyCoastal'),
        portLv: scaleMid(base.portLv || 0), airbaseLv: scaleMid(airFacilityLvOf(base)),
        estAirFacilityKind: airFacilityLvOf(base) > 0 ? base.airType : null,
        estPortCap: scaleMid(base.riverPort ? Math.max(3, base.portLv || 0) : (base.maxPortLv || base.portLv || 0)), // 河川港の拡張上限はLv3（再監査2027-01-01）
        estAirCap: (base.maxAirType === 'airfield' || base.maxAirType === 'seaplane'
          || airFacilityLvOf(base) > 0) ? scaleMid(base.maxAirbaseLv || airFacilityLvOf(base)) : 0,
        industrySum: ov(industryTrue, 'allyIndustry'),
        airCount: ov(airTrue, 'allyAir'),
        berthedShips: null, supplyBand: null, airThreatLevel: null,
        // 概況帯の種は10ターン単位に固定する（監査2027-01-01）: ターンごとに
        // 引き直すと帯が揺れて地図の要塞刻みが点滅し、平均化で真帯が読める。
        estFortBand: intelBandWithError(base.fortLevel || 0, INTEL_BANDS.fort, 0.35,
          intelEstimateNoise(base.id, observer, Math.floor(turn / 10), 'allyFort'),
          intelEstimateDraw(base.id, observer, Math.floor(turn / 10), 'allyFortFalse')),
        estMinefieldBand: intelBandWithError(base.minefields || 0, INTEL_BANDS.minefield, 0.35,
          intelEstimateNoise(base.id, observer, Math.floor(turn / 10), 'allyMinefield'),
          intelEstimateDraw(base.id, observer, Math.floor(turn / 10), 'allyMinefieldFalse')),
        bunkerObserved: (base.facilities?.bunker?.lv || 0) >= 2,
        runwayDamageEst: runwayTrue >= 90 ? 95 : runwayTrue >= 80 ? 85
          : runwayTrue >= 45 ? 65 : runwayTrue > 0 ? 25 : 0,
        dockyardKnown: Boolean(base.isDockyard), dockyardActivityLv: null,
        estAirRangeNm: (() => {
          const ranges = Object.entries(base.airUnits || {})
            .filter(([, c]) => (c || 0) > 0)
            .map(([k]) => { const t = global.SolomonAircraft?.AIRCRAFT_TYPES?.[k]; return t?.isStrike ? (t.rangeNm || 0) : 0; });
          const mx = ranges.length ? Math.max(...ranges) : 0;
          return mx > 0 ? Math.max(50, Math.round(mx / 50) * 50) : null;
        })()
      };
    }
    if (friendly) {
      const defMen = (base.groundUnits || [])
        .filter((u) => !u.marching && (u.manpower || 0) > 0 && (u.owner === base.owner || isAlliedFaction(u.owner, base.owner)))
        .reduce((a, u) => a + (u.manpower || 0), 0);
      return {
        friendly: true, disclosure: 'own', estimated: false, inspected: true, detailLevel: 3, ageTurns: 0, freshness: 1, uncertainty: 0,
        defMen, coastal: summarizeBaseDefense(base).coastalDefense || 0,
        portLv: base.portLv || 0, airbaseLv: airFacilityLvOf(base),
        estAirFacilityKind: airFacilityLvOf(base) > 0 ? base.airType : null,
        estPortCap: base.riverPort ? Math.max(3, base.portLv || 0) : (base.maxPortLv || base.portLv || 0), // 河川港の拡張上限はLv3（再監査2027-01-01）
        estAirCap: (base.maxAirType === 'airfield' || base.maxAirType === 'seaplane'
          || airFacilityLvOf(base) > 0) ? (base.maxAirbaseLv || airFacilityLvOf(base)) : 0,
        industrySum: Object.values(base.industry || {}).reduce((a, v) => a + Math.max(0, v || 0), 0),
        airCount: Object.values(base.airUnits || {}).reduce((a, c) => a + Math.max(0, c || 0), 0),
        berthedShips: null, supplyBand: null, airThreatLevel: null, estFortBand: base.fortLevel || 0, estMinefieldBand: base.minefields || 0, bunkerObserved: (base.facilities?.bunker?.lv || 0) >= 2,
        runwayDamageEst: base.airType === 'airfield' ? (base.runwayDamage || 0) : 0,
        dockyardKnown: Boolean(base.isDockyard), dockyardActivityLv: null,
        // 自軍は実在機の最大攻撃半径（長距離編隊込み）。敵側は確認済み機種のみ
        estAirRangeNm: Math.max(0, ...Object.entries(base.airUnits || {})
          .filter(([, c]) => (c || 0) > 0)
          .map(([k]) => { const t = global.SolomonAircraft?.AIRCRAFT_TYPES?.[k]; return t?.isStrike ? (t.rangeNm || 0) : 0; })) || null
      };
    }
    const snap = base.intel?.[observer];
    const inspected = Boolean(snap?.everInspected);
    const age = inspected ? intelAgeTurns(snap.lastTurn, turn) : Infinity;
    const freshness = inspected ? intelFreshnessWeight(age) : 0;
    const portScale = scaleMid(base.portLv || 0), airScale = scaleMid(airFacilityLvOf(base));
    // 事前推定: 規模の大きい港・飛行場ほど守備も厚いと保守的に見る。
    // 国軍を持つ中立首都（モンゴル・チベット）は港・飛行場規模だけでは
    // 250名級に過小推定するため、公知の国軍規模から1,000〜3,000名級の
    // 推定帯の中点へ寄せる（真値ではなく推定。無守備の中立島嶼は対象外）。
    const neutralCapitalPrior = base.owner === 'NEUTRAL'
      ? ({ ulaanbaatar: 2000, lhasa: 1500, kabul: 2500 }[base.id] || 0) : 0;
    const prior = {
      defMen: Math.max(250 + portScale * 450 + airScale * 350, neutralCapitalPrior),
      coastal: portScale * 10 + airScale * 4,
      // 工業の事前推定も規模区分から決め、正確な港Lv境界を漏らさない（監査）
      industrySum: portScale >= 5 ? 6 : portScale >= 3.5 ? 3 : portScale >= 1.5 ? 1 : 0,
      airCount: airScale * 8,
      berthedShips: portScale * 2
    };
    // 守備・工業は項目別確認ターンで鮮度を測る（諜報任務の範囲限定記録で
    // 他項目の鮮度を水増ししない。2026-12-28）
    const fieldFresh = (fieldTurn) => inspected
      ? intelFreshnessWeight(intelAgeTurns(fieldTurn || snap.lastTurn, turn)) : 0;
    const blendAt = (snapVal, priorVal, f) => Number.isFinite(snapVal)
      ? snapVal * f + priorVal * (1 - f) : priorVal;
    const detailLevel = inspected ? (snap.detailLevel || 0) : 0;
    const uncertainty = inspected
      ? Math.min(1, (1 - freshness) * 0.7 + (detailLevel >= 2 ? 0.12 : 0.25) * freshness)
      : 1;
    const activityAge = snap?.dockyardActivityTurn ? intelAgeTurns(snap.dockyardActivityTurn, turn) : Infinity;
    // 補給帯・駐機推定はそれぞれの確認ターンで鮮度を測る（旧記録はlastTurn）
    const supplyAge = inspected ? intelAgeTurns(snap.estSupplyTurn || snap.lastTurn, turn) : Infinity;
    const airAge = inspected ? intelAgeTurns(snap.estAirTurn || snap.lastTurn, turn) : Infinity;
    return {
      friendly: false, inspected, detailLevel, ageTurns: age, freshness, uncertainty,
      defMen: Math.round(blendAt(snap?.estDefenderMen, prior.defMen, fieldFresh(snap?.estDefenderTurn))),
      coastal: Math.round(blendAt(snap?.estCoastalDefense, prior.coastal, fieldFresh(snap?.estDefenderTurn))),
      portLv: blendAt(snap?.estPortLv, portScale, fieldFresh(snap?.estScaleTurn)),
      airbaseLv: blendAt(snap?.estAirbaseLv, airScale, fieldFresh(snap?.estScaleTurn)),
      // 施設種別（陸上飛行場／水上機基地）は既知拠点では観測可能な地理
      // 情報として推定帯に含める。AI判断は真値 airType を直接読まず
      // この帯だけを使う（監査2026-12-31 L1）。未知拠点では null。
      estAirFacilityKind: isBaseKnownTo(base, observer) && airFacilityLvOf(base) > 0
        ? base.airType : null,
      // 潜在上限も正確値でなく規模帯だけ（真値漏れ残課題2026-12-28）。
      // 水上機専用か否かは推定では持たず、飛行場化の余地あり得る側に倒す
      estPortCap: scaleMid(base.riverPort ? Math.max(3, base.portLv || 0) : (base.maxPortLv || base.portLv || 0)), // 河川港の拡張上限はLv3（再監査2027-01-01）
      estAirCap: (base.maxAirType === 'airfield' || base.maxAirType === 'seaplane'
        || airFacilityLvOf(base) > 0) ? scaleMid(base.maxAirbaseLv || airFacilityLvOf(base)) : 0,
      industrySum: blendAt(snap?.estIndustryLv, prior.industrySum, fieldFresh(snap?.estIndustryTurn)),
      // 駐機推定は項目別確認ターンで鮮度を測る（他項目の再偵察で
      // 古い駐機推定を新鮮扱いしない。監査2026-12-29）
      airCount: Math.round(blendAt(snap?.estAirCount, prior.airCount,
        intelFreshnessWeight(airAge))),
      berthedShips: Math.round(Number.isFinite(snap?.estBerthedShips)
        ? snap.estBerthedShips * intelFreshnessWeight(intelAgeTurns(snap.estBerthedTurn || snap.lastTurn, turn))
          + prior.berthedShips * (1 - intelFreshnessWeight(intelAgeTurns(snap.estBerthedTurn || snap.lastTurn, turn)))
        : prior.berthedShips),
      // 敵補給帯・航空脅威区分は鮮度が残る間だけ。失効後は事前推定へ寄せず
      // 不明に戻す。中立は軍事偵察の対象外のため、旧所有者時代の記録が
      // 残っていても出さない。航空脅威は推定駐機数の帯だけから決め、
      // 事前推定（現在の飛行場規模）へ寄せたairCountでは決めない
      // （推定駐機0でも古くなるほど脅威が湧く漏れの防止。監査2026-12-25）。
      supplyAgeTurns: supplyAge, airAgeTurns: airAge,
      supplyBand: supplyAge <= INTEL_FRESHNESS.maxAgeTurns && base.owner !== 'NEUTRAL'
        && Number.isInteger(snap?.estSupplyBand)
        && snap.estSupplyBand >= 0 && snap.estSupplyBand <= 3 ? snap.estSupplyBand : null,
      airThreatLevel: airAge <= INTEL_FRESHNESS.maxAgeTurns && base.owner !== 'NEUTRAL'
        && Number.isFinite(snap?.estAirCount) && snap.estAirCount > 0
        ? airThreatLevelOf(snap.estAirCount,
          intelAgeTurns(snap.observedTurn, turn) <= INTEL_FRESHNESS.maxAgeTurns
            ? snap.confirmedAirKeys : [])
        : null,
      // 未来ターンの記録（改竄セーブ）は鮮度ありにしない（監査2027-01-01）
      estFortBand: (snap?.estFortTurn || 0) <= turn
        && intelFreshnessWeight(intelAgeTurns(snap?.estFortTurn, turn)) > 0
        && Number.isFinite(snap?.estFortBand) ? snap.estFortBand : null,
      estMinefieldBand: (snap?.estMinefieldTurn || 0) <= turn
        && intelFreshnessWeight(intelAgeTurns(snap?.estMinefieldTurn, turn)) > 0
        && Number.isFinite(snap?.estMinefieldBand) ? snap.estMinefieldBand : null,
      bunkerObserved: intelFreshnessWeight(intelAgeTurns(snap?.observedTurn, turn)) > 0 && Array.isArray(snap?.observedDefenses)
        ? snap.observedDefenses.includes('掩体壕・トーチカ群') : null,
      // 滑走路被害推定は偵察記録の概算区分だけから決める。未偵察・期限切れは
      // 「被害なしとみなす」0ではなく不明（null）で、AIは未知として扱う
      // （真値の滑走路被害で目標を外す漏れの防止。2026-12-26）。
      runwayDamageEst: intelFreshnessWeight(intelAgeTurns(snap?.runwayDamageTurn, turn)) > 0 && Number.isFinite(snap?.runwayDamageKnown)
        ? snap.runwayDamageKnown : null,
      dockyardKnown: isDockyardKnownTo(base, observer),
      dockyardActivityLv: (isDockyardKnownTo(base, observer) && snap?.dockyardKnown === true && Number.isFinite(snap?.dockyardActivityLv)
        && activityAge <= INTEL_FRESHNESS.maxAgeTurns) ? snap.dockyardActivityLv : null,
      dockyardActivityAge: activityAge,
      // 推定攻撃半径（2026-12-29 第3段階）: 鮮度内の確認済み攻撃機種の最大航続だけ。
      // 未確認・失効はnull（真の駐機構成は読まない）。長距離編隊で陸攻・重爆が
      // 護衛航続を超えて届くため、推定航空圏もこれに追随させる。
      estAirRangeNm: airAge <= INTEL_FRESHNESS.maxAgeTurns && base.owner !== 'NEUTRAL'
        && Number.isFinite(snap?.estAirCount) && snap.estAirCount > 0
        && intelAgeTurns(snap?.observedTurn, turn) <= INTEL_FRESHNESS.maxAgeTurns
        ? Math.max(0, ...(snap?.confirmedAirKeys || []).map((k) => {
          const t = global.SolomonAircraft?.AIRCRAFT_TYPES?.[k];
          return t?.isStrike ? (t.rangeNm || 0) : 0;
        })) || null
        : null
    };
  }
  const dockyardActivityLabel = (lv) => DOCKYARD_ACTIVITY_LABELS[lv] || '';
  // 航空脅威区分（2026-12-28）: 機数だけでなく確認済み機種の構成も見る。
  // 未確認機種の真値構成は読まず、偵察で確認できた機種だけを使う。
  // 攻撃機（爆撃・雷撃）が確認できれば実効機数を3割増し、確認できたのが
  // 偵察・哨戒機だけなら4割減、戦闘機だけなら15%減として区分する。
  // 機種不明（確認なし）は従来どおり機数のみ。
  const airThreatLevelOf = (estAirCount, confirmedAirKeys) => {
    if (!(Number.isFinite(estAirCount) && estAirCount > 0)) return -1;
    const types = global.SolomonAircraft?.AIRCRAFT_TYPES || {};
    const known = (Array.isArray(confirmedAirKeys) ? confirmedAirKeys : [])
      .map((k) => types[k]).filter(Boolean);
    let effective = estAirCount;
    if (known.length) {
      if (known.some((t) => t.isStrike)) effective *= 1.3;
      else if (known.every((t) => !t.isCapFighter)) effective *= 0.6;
      else if (known.every((t) => t.isCapFighter || t.canRecon)) effective *= 0.85;
    }
    const level = effective >= 90 ? 3 : effective >= 45 ? 2 : effective >= 15 ? 1 : 0;
    // 推定駐機数は帯中点（3/10/22/45/90/150）しか来ないため、×1.3だけでは
    // どの帯でも区分が上がらない（監査2026-12-28）。攻撃機確認時は
    // 22機帯以上で1区分上げる（10機帯以下は小のまま）。
    if (known.some((t) => t.isStrike) && [22, 45, 90].includes(estAirCount)) return Math.min(3, level + 1);
    return level;
  };
  // 戦果報告の数値ぼかし（2026-12-26）: 敵損害は正確な機数・人数でなく
  // 概数で報告する（自軍損害は正確でよい）。滑走路被害は%でなく段階で示す。
  // 過大寄せ（2026-12-28）: 史実の戦果申告は系統的に過大だったため、報告側
  // （observer）と年代で決まる平均上振れを足す。誤差係数連動だけだと1944年に
  // 日米とも締まってしまうため、陣営×年代係数を別に持つ。引きは決定的
  // ハッシュで、同じ報告の再表示では揺れず、ゲーム乱数列は消費しない。
  // opts未指定時は従来どおり概数化のみ（敵戦力規模の推定表示などには
  // 上振れを足さない）。
  // 水準調整（2026-12-28）: 報告値は搭乗員・砲手の「生の申告」ではなく、
  // 参謀が重複申告等を篩にかけた報告値として位置づける（本関数は航空
  // 撃墜・駐機炎上・対空砲火・艦砲射撃・地上戦損害の混合値に使われ、
  // ラバウル周辺で実損失の3.5〜5倍超、台湾沖で空母11隻撃沈申告といった
  // 生申告をそのまま入れると作戦判断の材料にならない）。篩にかけた値でも
  // 日本系は後期ほど悪化し（1944年+48%: 損耗補充の遅れ・確認手段の喪失・
  // 願望的集計）、米系は写真判定・情報集約が整っても+2割前後に留まる
  // （1944年+20%: マリアナ沖の生申告約+33〜36%を篩にかけた水準）という
  // 史実の傾向を写す。陣営はツリー基礎の二分で抽象化する。
  const CLAIM_BIAS_ANCHORS = {
    JP: [[1935, 0.25], [1941, 0.28], [1942, 0.34], [1943, 0.42],
      [1944, 0.48], [1948, 0.50]],
    US: [[1935, 0.25], [1941, 0.22], [1942, 0.21], [1944, 0.20],
      [1948, 0.16]]
  };
  const claimBiasRate = (observer, eraYear) => {
    const anchors = CLAIM_BIAS_ANCHORS[getTreeBaseSide(observer || 'JP')]
      || CLAIM_BIAS_ANCHORS.JP;
    const y = Number.isFinite(eraYear) ? eraYear : 1942;
    if (y <= anchors[0][0]) return anchors[0][1];
    for (let i = 1; i < anchors.length; i++) {
      if (y <= anchors[i][0]) {
        const [y0, f0] = anchors[i - 1], [y1, f1] = anchors[i];
        return f0 + (f1 - f0) * (y - y0) / (y1 - y0);
      }
    }
    return anchors[anchors.length - 1][1];
  };
  // 報告値 = 真値 ×（1 + 平均上振れ + 非対称ノイズ）。
  // ノイズの下側圧縮（2026-12-28）: 篩にかけた報告でも真値を下回ることは
  // 稀なため、三角ノイズ[-1,1]の負側だけ係数を0.45→0.15へ圧縮する。
  // 平均がアンカーどおりになるよう、非対称化で生じる平均の上振れ
  // （(0.45-0.15)/6=0.05）を差し引く。これで平均上振れはアンカー値の
  // まま、真値割れは日本系・米系1944年までほぼ0%、米系1948年（+16%）
  // でも約4%に留まる（表示の概数丸めで真値未満に見えることはある）。
  const claimedLossValue = (n, opts) => {
    const v = Math.max(0, Number(n) || 0);
    if (!opts || !opts.observer || v <= 0) return v;
    const noise = intelEstimateNoise(opts.key || 'claim', opts.observer,
      Math.max(1, Math.floor(Number(opts.turn)) || 1), opts.kind || 'claim');
    const factor = 1 + claimBiasRate(opts.observer, opts.eraYear)
      + (noise >= 0 ? 0.45 : 0.15) * noise - 0.05;
    return Math.max(1, Math.round(v * Math.max(0.3, factor)));
  };
  const approxAirLossText = (n, opts) => {
    if (!Number.isFinite(Number(n))) return '不明';
    const v = Math.max(0, Math.round(claimedLossValue(n, opts)));
    if (v <= 0) return 'なし';
    if (v < 5) return '数機';
    if (v < 15) return `約${Math.max(5, Math.round(v / 5) * 5)}機`;
    return `約${Math.round(v / 10) * 10}機`;
  };
  const approxMenText = (n, opts) => {
    if (!Number.isFinite(Number(n))) return '不明';
    const v = Math.max(0, Math.round(claimedLossValue(n, opts)));
    if (v <= 0) return 'なし';
    if (v < 10) return '数名';
    if (v < 100) return '数十名';
    if (v < 1000) return `約${Math.max(100, Math.round(v / 100) * 100).toLocaleString()}名`;
    return `約${(Math.round(v / 250) * 250).toLocaleString()}名`;
  };
  // 戦闘中生ログ・作戦報告の概数化（真値漏れ是正第2段階2027-01-01）。
  // 敵への命中数・不発数・掃射機数などの正確値は、戦果申告の決定的
  // 誤差（claimedLossValue）を通してから概数バケットの文面にする。
  // 表示・セーブ/ロードで揺れず、ゲーム乱数は消費しない。
  const claimedCountBucket = (n, opts) => {
    const v = Math.max(0, Math.round(claimedLossValue(n, opts)));
    return v <= 0 ? 0 : v <= 3 ? 3 : v <= 6 ? 5 : v <= 12 ? 10 : 20;
  };
  const approxCountText = (n, opts, unit = '発') => {
    if (!Number.isFinite(Number(n)) || Number(n) <= 0) return 'なし';
    const b = claimedCountBucket(n, opts);
    return b <= 3 ? `数${unit}` : b >= 20 ? `多数の${unit}` : `約${b}${unit}`;
  };
  // 交戦距離も正確値で出さない。決定的誤差を加えて5nm刻みの概数にする。
  const approxDistanceText = (nm, opts) => {
    const d = Math.max(0, Number(nm) || 0);
    const noise = opts?.observer
      ? intelEstimateNoise(opts.key || 'distance', opts.observer,
        Math.max(1, Math.floor(Number(opts.turn)) || 1), opts.kind || 'distance')
      : 0;
    const est = Math.max(5, Math.round((d * (1 + noise * 0.22)) / 5) * 5);
    return `約${est}nm`;
  };
  // フェーズ文・旧ログ行の汎用マスク（敵名の置換は呼び出し側）。
  // 「うちN本」「N機が有効掃射」「敵○○隊」等の網羅漏れも塞ぐ。
  const maskCombatLogLine = (line) => String(line ?? '')
    .replace(/命中\d+発/g, '命中数発').replace(/\d+発命中/g, '数発命中')
    .replace(/魚雷\d+本/g, '魚雷数本').replace(/うち\d+本/g, 'うち数本')
    .replace(/\d+本が[^、。]*不発/g, '数本が不発')
    .replace(/\d+機が有効掃射/g, '数機が有効掃射')
    .replace(/有効掃射\d+機/g, '有効掃射数機')
    .replace(/掃射\d+機/g, '掃射数機')
    .replace(/距離約?\d+(?:\.\d+)?nm/g, '距離は概数')
    .replace(/\d+(?:\.\d+)?nm(?=から|で交戦|先)/g, '概数距離')
    .replace(/敵[^\s、。・（(]{1,12}?(?:飛行隊|攻撃隊|戦闘機隊|雷撃隊|爆撃隊)/g, '敵航空隊')
    .replace(/沈没理由[:：][^）)]*/g, '沈没推定')
    .replace(/砲雷撃弾薬が尽きており[^！。]*/g, '砲火が途絶えた模様')
    .replace(/潜望鏡深度へ潜航[^。]*/g, '潜航した模様')
    .replace(/深々度(?:潜航)?へ(?:退避|潜航)[^。]*/g, '潜航した模様')
    .replace(/積載物資が海没喪失（[^）]*）/g, '積載損害は不明')
    .replace(/便乗中の揚陸部隊にも海没損害発生（[^）]*）/g, '揚陸部隊の損害は不明')
    .replace(/（[^）]*陣）/g, '');
  // 作戦報告の無害化（旧セーブ読込・描画前）。敵行は艦名・艦隊名・
  // 正確な損傷/被弾数を残さず、同盟行も概況に留め（自軍のみ正確）、
  // 未知項目は落とす。最大12件。行の分類は owner で決め、改竄した
  // friendly フラグで敵行を自軍扱いにできないようにする（監査2027-01-01）。
  const sanitizeBattleReports = (reports, playerSide = 'JP') => {
    if (!Array.isArray(reports)) return [];
    const friendlyOwner = (o) => Boolean(o) && (o === playerSide || isAlliedFaction(o, playerSide));
    const rowClass = (row) => (row.owner === playerSide
      || (row.owner == null && row.friendly === true)) ? 'own'
      : friendlyOwner(row.owner) ? 'ally' : 'enemy';
    const cleanText = (v, max = 120) => typeof v === 'string'
      ? v.replace(/[<>&"']/g, '').slice(0, max) : '';
    const bucket = (n) => { const v = Math.max(0, Number(n) || 0);
      return v <= 0 ? 0 : v <= 3 ? 3 : v <= 6 ? 5 : v <= 12 ? 10 : 20; };
    const BANDS = ['沈没', '沈没推定', '大破級', '中破級', '小破級', '無傷'];
    return reports.filter((r) => r && typeof r === 'object' && !Array.isArray(r))
      .slice(-12).map((r) => {
        const rowsRaw = Array.isArray(r.shipRows) ? r.shipRows : [];
        const enemyNames = [];
        rowsRaw.forEach((row) => {
          if (!row || typeof row !== 'object') return;
          const cls = rowClass(row);
          if (cls === 'enemy') {
            if (row.name && !/不明艦/.test(row.name)) enemyNames.push([String(row.name), '不明艦']);
            if (row.fleetShort && !/敵艦隊/.test(row.fleetShort)) enemyNames.push([String(row.fleetShort), '敵艦隊']);
          } else if (cls === 'ally') {
            if (row.name && !/同盟艦/.test(row.name)) enemyNames.push([String(row.name), '同盟艦']);
            if (row.fleetShort && !/同盟艦隊/.test(row.fleetShort)) enemyNames.push([String(row.fleetShort), '同盟艦隊']);
          }
        });
        enemyNames.sort((a, b) => b[0].length - a[0].length);
        const maskLine = (line) => {
          let out = String(line ?? '');
          enemyNames.forEach(([name, rep]) => { if (name) out = out.split(name).join(rep); });
          if (/発電機|健全度\d|応急修理|浸水伝播/.test(out) && out.includes('不明艦')) return '';
          return maskCombatLogLine(out).slice(0, 300);
        };
        const phases = {};
        ['recon', 'air', 'surface', 'pursuit'].forEach((k) => {
          phases[k] = (Array.isArray(r.phases?.[k]) ? r.phases[k] : [])
            .map(maskLine).filter(Boolean).slice(0, 14);
        });
        const shipRows = rowsRaw.filter((row) => row && typeof row === 'object')
          .slice(0, 60).map((row) => {
            const cls = rowClass(row), friendly = cls === 'own';
            const hits = {};
            Object.entries(row.hits && typeof row.hits === 'object' ? row.hits : {})
              .forEach(([k, v]) => { if (/^[a-z]+$/.test(k)) hits[k] = friendly
                ? Math.max(0, Math.min(999, Math.round(Number(v) || 0))) : bucket(v); });
            const band = BANDS.includes(row.dmgBand) ? row.dmgBand
              : BANDS.includes(row.verdict) ? row.verdict : '小破級';
            if (!friendly) return {
              name: cls === 'ally' ? '同盟艦（概況）' : '不明艦（推定）',
              fleetShort: cls === 'ally' ? '同盟艦隊（概況）' : '敵艦隊（推定）',
              owner: cleanText(row.owner, 16), friendly: false,
              ally: cls === 'ally',
              dmgBand: cls === 'enemy' && band === '沈没' ? '沈没推定' : band,
              dmgBefore: null, dmgAfter: null, hits, damageBy: {},
              sunkReason: null, flood: false, fire: false, worstParts: [],
              verdict: band === '沈没' || band === '沈没推定'
                ? (cls === 'ally' ? '沈没（概況）' : '沈没推定')
                : band === '大破級' ? '大破' : band === '中破級' ? '中破' : '小破'
            };
            const damageBy = {};
            Object.entries(row.damageBy && typeof row.damageBy === 'object' ? row.damageBy : {})
              .forEach(([k, v]) => { if (/^[a-z]+$/.test(k)) damageBy[k] = Math.max(0, Math.min(999, Math.round(Number(v) || 0))); });
            return {
              name: cleanText(row.name, 60) || '不明艦',
              fleetShort: cleanText(row.fleetShort, 60),
              owner: cleanText(row.owner, 16), friendly: true,
              dmgBand: band,
              dmgBefore: Number.isFinite(row.dmgBefore) ? Math.max(0, Math.min(100, Math.round(row.dmgBefore))) : null,
              dmgAfter: Number.isFinite(row.dmgAfter) ? Math.max(0, Math.min(100, Math.round(row.dmgAfter))) : null,
              hits, damageBy,
              sunkReason: cleanText(row.sunkReason, 80) || null,
              flood: row.flood === true, fire: row.fire === true,
              worstParts: (Array.isArray(row.worstParts) ? row.worstParts : [])
                .map((x) => cleanText(x, 40)).filter(Boolean).slice(0, 4),
              verdict: cleanText(row.verdict, 20) || band
            };
          });
        const sum = r.summary && typeof r.summary === 'object' ? r.summary : {};
        const ownersOf = (v) => (Array.isArray(v) ? v : [])
          .filter((o) => typeof o === 'string').map((o) => cleanText(o, 16)).slice(0, 12);
        const sideAOwners = ownersOf(sum.sideAOwners), sideBOwners = ownersOf(sum.sideBOwners);
        // 集計の正確値は自軍が参加した側だけ。同盟のみの側は概数にする
        const tally = (owners, v) => owners.includes(playerSide)
          ? Math.max(0, Math.min(999, Math.round(Number(v) || 0))) : bucket(v);
        const airLossRaw = Math.max(0, Number(r.airLoss) || 0);
        return {
          battleName: cleanText(r.battleName, 80) || '海戦',
          zoneName: cleanText(r.zoneName, 80),
          verdict: cleanText(r.verdict, 80) || '戦闘終了',
          turn: Number.isFinite(r.turn) ? Math.max(0, Math.min(100000, Math.floor(r.turn))) : null,
          encounterId: cleanText(r.encounterId, 80) || null,
          phases, shipRows,
          airLoss: airLossRaw <= 0 ? 0 : Math.max(5, Math.round(airLossRaw / 5) * 5),
          summary: {
            axisSunk: tally(sideAOwners, sum.axisSunk),
            alliesSunk: tally(sideBOwners, sum.alliesSunk),
            axisHeavy: tally(sideAOwners, sum.axisHeavy),
            alliesHeavy: tally(sideBOwners, sum.alliesHeavy),
            sideAOwners, sideBOwners
          }
        };
      });
  };
  const runwayDamageBandLabel = (dmg) => {
    if (!Number.isFinite(Number(dmg))) return '不明';
    const v = Math.max(0, Math.min(100, Number(dmg) || 0));
    return v >= 90 ? '使用不能' : v >= 80 ? '閉鎖・戦闘機のみ可'
      : v >= 45 ? '大破・制限中' : v > 0 ? '一部損傷' : '発着支障なし';
  };

  // 戦略ターン末に、自軍・同盟の索敵圏（拠点・艦隊）に入った非友好拠点を偵察記録へ残す。
  // 圏外へ出た後は鮮度劣化で薄れ、期限切れで不明に戻る。乱数は消費しない。
  function updateStrategicBaseIntel(state, observer, turn, eraYear = 1935, eraMonth = 1) {
    if (!state || !observer) return 0;
    const bases = state.bases || [], fleets = state.fleets || [];
    const friendly = (owner) => owner === observer || isAlliedFaction(owner, observer);
    // 使用権拠点も索敵源にし、記録対象から外す（分類共通化の残り。監査2027-01-01）
    const friendlyBase = (b) => isFriendlyDisclosureBase(b, observer);
    const sources = [];
    bases.forEach((b) => {
      if (!friendlyBase(b)) return;
      sources.push({ lat: b.lat, lon: b.lon, airbaseLv: b.airbaseLv || 1, kind: 'base' });
    });
    fleets.forEach((f) => {
      if (!friendly(f.owner) || !(f.ships || []).some((sh) => !sh.sunk)) return;
      sources.push({ lat: f.lat, lon: f.lon, kind: 'fleet' });
    });
    // 在泊艦艇数・工廠ジョブ数は帯化して記録するため、拠点ごとに数える
    const berthedByBase = new Map(), jobsByBase = new Map();
    const baseById = new Map(bases.map((b) => [b.id, b]));
    // 在泊艦艇は拠点所有者・同盟側だけ、工廠ジョブは所有者側の船台占有
    // （軍艦・商船建造）だけを数える。条約港の自軍艦や徴用艤装・旧所有者の
    // 残ジョブを敵戦力・敵稼働として数えない（監査）
    fleets.forEach((f) => {
      if (!f.dockedBaseId) return;
      const home = baseById.get(f.dockedBaseId);
      if (!home || !(f.owner === home.owner || isAlliedFaction(f.owner, home.owner))) return;
      const n = (f.ships || []).filter((sh) => !sh.sunk).length;
      if (n > 0) berthedByBase.set(f.dockedBaseId, (berthedByBase.get(f.dockedBaseId) || 0) + n);
    });
    (state.buildQueue || []).forEach((q) => {
      if (!q?.baseId || q.kind === 'requisition' || q.kind === 'facility'
        || q.kind === 'survey' || q.kind === 'baseExpansion') return;
      const home = baseById.get(q.baseId);
      if (!home || !(q.owner === home.owner || isAlliedFaction(q.owner, home.owner))) return;
      jobsByBase.set(q.baseId, (jobsByBase.get(q.baseId) || 0) + 1);
    });
    let recorded = 0;
    // 敵補給帯の材料は所有陣営ごとの到達率（帯化して記録し正確値は残さない）。
    // 索敵圏内の敵拠点がある陣営だけ遅延計算する（署名キャッシュ共用）。
    const arrivalByOwner = new Map();
    const supplyRateOf = (b) => {
      if (!arrivalByOwner.has(b.owner)) {
        arrivalByOwner.set(b.owner,
          global.SolomonHistorical?.seaSupplyArrival?.(state, b.owner)?.byBase || null);
      }
      const rate = arrivalByOwner.get(b.owner)?.[b.id]?.rate;
      return Number.isFinite(rate) ? rate : undefined;
    };
    bases.forEach((b) => {
      if (friendlyBase(b) || b.owner === 'NEUTRAL') return;
      const war = areFactionsAtWar(b.owner, observer, eraYear, eraMonth);
      let best = Infinity;
      sources.forEach((src) => {
        const range = src.kind === 'base' ? Math.max(260, src.airbaseLv * (war ? 130 : 90)) : (war ? 360 : 280);
        // 距離プリフィルタ: 緯度経度差だけで確実に圏外と言える候補を弾く
        // （AI全陣営分を毎ターン記録するため。判定結果は不変）
        if (Math.abs(b.lat - src.lat) * 59 > range) return;
        const dLon = Math.abs(((b.lon - src.lon + 540) % 360) - 180);
        const cosLat = Math.max(0.15, Math.cos(Math.min(89, Math.abs(src.lat) + range / 59) * RAD));
        if (dLon * 59 * cosLat > range) return;
        best = Math.min(best, calcNauticalMiles(src.lat, src.lon, b.lat, b.lon) / range);
      });
      if (best <= 1 && recordBaseIntelSnapshot(b, observer, {
        turn, detailLevel: best <= 0.45 ? 2 : 1, spotterName: '索敵・偵察',
        eraYear, reconDoctrine: state.factions?.[observer]?.reconDoctrine || null,
        sigintBonus: state.factions?.[observer]?.techBonuses?.sigintBonus || 0,
        cryptoLevel: global.SolomonIntelligence?.estimateCryptoLevel?.(state, observer, b.owner) ?? undefined,
        berthedShipCount: berthedByBase.get(b.id) || 0, dockyardJobCount: jobsByBase.get(b.id) || 0,
        supplyRate: war ? supplyRateOf(b) : undefined // 平時は補給推定を出さない（監査2026-12-26）
      })) recorded++;
    });
    return recorded;
  }

  // 戦術マップ（1942年8月第二次ソロモン海戦）用拠点定義
  const BASE_ROWS = [
    ['rabaul', 'ラバウル航空基地', 'ラバウル', 'JP', -4.20, 152.17, 'right', 'major_island', 'river', [5000, 4500, 4000, 3500, 2500], 'airfield', 5, 'airfield', 5, 5, { aa: 4, bunker: 3, coastal: 3, mines: 2, radar: 0 },
      [{ id: 'jp_rabaul_eng', name: '第17軍・海軍第14設営隊', owner: 'JP', category: 'engineer', manpower: 1200, orgPct: 100, equipment: { bulldozer: 2, grader: 1, daihatsu_lc: 12 } }, { id: 'jp_rabaul_aa', name: '第8根拠地隊防空・要塞砲隊', owner: 'JP', category: 'coastalArtillery', manpower: 950, orgPct: 100, equipment: { type88_75mm_aa: 18, jp_127mm_aa: 6, jp_15cm_coastal: 4, type96_25mm: 16 } }],
      { JP: true, US: true }, 'ニューブリテン島北東端シンプソン湾の南東方面最大航空・補給要塞（一式陸攻・二式大艇運用可）', [['buin_shortland', [[-4.28, 152.26], [-4.42, 152.48], [-5.05, 153.05], [-5.82, 154.08], [-6.55, 154.95]]]], true, []],
    ['buin_shortland', 'ショートランド泊地', 'ショートランド', 'JP', -6.85, 155.78, 'right', 'medium_island', 'river', [2400, 2000, 1800, 1600, 800], 'seaplane', 2, 'airfield', 4, 4, { aa: 2, bunker: 1, coastal: 1, mines: 1, radar: 0 },
      [{ id: 'jp_buin_eng', name: 'ブイン設営隊', owner: 'JP', category: 'engineer', manpower: 600, orgPct: 100, equipment: { daihatsu_lc: 16 } }, { id: 'jp_buin_snlf', name: '呉鎮守府第3特別陸戦隊', owner: 'JP', category: 'coastalArtillery', manpower: 480, orgPct: 100, equipment: { jp_14cm_coastal: 4, type96_25mm: 8, type92_hmg: 8 } }],
      { JP: true, US: true }, 'ブーゲンビル南端〜ショートランド諸島の前進泊地・水上機基地（戦略マップで飛行場拡張可）', [['rabaul', [[-6.55, 154.95], [-5.82, 154.08], [-5.05, 153.05], [-4.42, 152.48], [-4.28, 152.26]]], ['new_georgia', [[-7.28, 156.20], [-7.82, 156.68], [-8.38, 157.05]]], ['santa_isabel', [[-7.12, 156.78], [-7.35, 157.88], [-7.75, 158.65]]]], true, []],
    ['santa_isabel', 'レカタ水上機基地', 'レカタ', 'JP', -7.95, 158.92, 'right', 'small_island', 'river', [280, 180, 220, 350, 60], 'seaplane', 1, 'seaplane', 2, 1, { aa: 1 },
      [{ id: 'jp_rekata_gar', name: 'レカタ基地警備隊', owner: 'JP', category: 'infantry', manpower: 250, orgPct: 95, equipment: { type92_hmg: 6 } }],
      { JP: true, US: true }, 'サンタイサベル島北東岸レカタ湾（8月24日時点では水上機前進基地は未設置で組織的配備なし。R方面航空部隊の編成は8月28日、レカタ前進基地の設置は9月5日。山岳地形のため飛行場化は不可）', [['buin_shortland', [[-7.75, 158.65], [-7.35, 157.88], [-7.12, 156.78]]], ['new_georgia', [[-7.42, 158.35], [-7.28, 157.92], [-7.82, 157.48], [-8.36, 157.08]]], ['tulagi', [[-8.38, 159.52], [-8.86, 159.88], [-9.08, 159.92]]]], true, []],
    ['new_georgia', 'ムンダ監視哨（沿岸監視員）', 'ムンダ', 'US', -8.33, 157.26, 'left', 'medium_island', 'river', [80, 40, 120, 200, 20], 'watchtower', 1, 'airfield', 4, 1, {},
      [{ id: 'us_munda_cw', name: '連合軍沿岸監視員（コーストウォッチャーズ）', owner: 'US', category: 'infantry', manpower: 40, orgPct: 100, equipment: {} }],
      { JP: false, US: true }, 'ニュージョージア島南西端に潜伏する連合軍沿岸監視哨（8/24時点では日本軍未発見／通過部隊をガ島へ無線通報）', [['buin_shortland', [[-8.38, 157.05], [-7.82, 156.68], [-7.28, 156.20]]], ['santa_isabel', [[-8.36, 157.08], [-7.82, 157.48], [-7.28, 157.92], [-7.42, 158.35]]], ['tassafaronga', [[-8.92, 158.25], [-9.18, 159.15]]]], true, []],
    ['tulagi', 'ツラギ水上機基地', 'ツラギ', 'US', -9.10, 160.15, 'right', 'small_island', 'spring', [900, 750, 600, 450, 200], 'seaplane', 2, 'seaplane', 2, 3, { aa: 2, bunker: 1, coastal: 1, mines: 1, radar: 0 },
      [{ id: 'us_tulagi_marines', name: '第2海兵連隊第1大隊・第1海兵挺身大隊', owner: 'US', category: 'infantry', manpower: 820, orgPct: 100, equipment: { lvt_amtrac: 8 } }, { id: 'us_tulagi_def', name: '第3海兵防御大隊ツラギ分遣隊', owner: 'US', category: 'coastalArtillery', manpower: 240, orgPct: 100, equipment: { us_5in51_coastal: 2, us_90mm_aa: 4 } }],
      { JP: true, US: true }, 'フロリダ諸島南岸・鉄底海峡北側の泊地・カタリナ飛行艇哨戒拠点', [['santa_isabel', [[-9.08, 159.92], [-8.86, 159.88], [-8.38, 159.52]]], ['guadalcanal', [[-9.26, 160.06]]]], true, []],
    ['tassafaronga', 'タサファロンガ泊地', 'タサファロンガ', 'JP', -9.36, 159.84, 'left', 'small_island', 'river', [160, 120, 180, 260, 30], 'emergency', 0, 'emergency', 1, 0, { bunker: 1 },
      [{ id: 'jp_tassa_gar', name: '第84警備隊・海軍第11/13設営隊残余', owner: 'JP', category: 'infantry', manpower: 280, orgPct: 88, equipment: { type92_hmg: 4, daihatsu_lc: 2 } }],
      { JP: true, US: true }, 'ガダルカナル島北西岸の日本軍支配揚陸拠点（沿岸道15nmでヘンダーソン飛行場へ連結／鼠輸送の揚陸点）', [['new_georgia', [[-9.18, 159.15], [-8.92, 158.25]]], ['guadalcanal', []]], true, [['guadalcanal', 'coastal_track', 15]]],
    ['guadalcanal', 'ヘンダーソン飛行場', 'ヘンダーソン', 'US', -9.44, 160.05, 'left', 'medium_island', 'river', [1500, 1100, 950, 1200, 350], 'airfield', 2, 'airfield', 4, 2, { aa: 3, bunker: 2, coastal: 2, radar: 0 },
      [{ id: 'us_1st_mar_div', name: '第1海兵師団（第1・第5海兵連隊基幹）', owner: 'US', category: 'infantry', manpower: 10800, orgPct: 95, equipment: { lvt_amtrac: 24 } }, { id: 'us_3rd_def_bn', name: '第3海兵防御大隊主力', owner: 'US', category: 'coastalArtillery', manpower: 850, orgPct: 100, equipment: { us_5in51_coastal: 6, us_90mm_aa: 12 } }, { id: 'us_6th_seabees', name: '第6海軍建設大隊（シービーズ）', owner: 'US', category: 'engineer', manpower: 950, orgPct: 100, equipment: { bulldozer: 10, grader: 6 } }],
      { JP: true, US: true }, 'ルンガ岬内陸の最重要飛行場（直接上陸不可／タサファロンガまたはタイボ岬からの陸路進撃で攻略。8月24日時点では電探はなく、SCR-270の稼働は9月2日からで、警戒は沿岸監視員と目視に依存）', [['tulagi', [[-9.26, 160.06]]], ['san_cristobal', [[-9.36, 160.42], [-9.65, 161.08]]], ['espiritu_santo', [[-11.35, 162.85], [-13.45, 164.95]]]], false, [['tassafaronga', 'coastal_track', 15], ['taivu_point', 'jungle', 20]]],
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
    b.battleTerrain = global.SolomonGround?.getBattleTerrain?.(b)?.key || 'plain';
    b.facilities = createDefaultFacilities(b); b.maxStock = getBaseMaxStock(b); ensureBaseIntel(b); global.SolomonAircraft?.initBaseAirUnits(b, true);
    return b;
  });

  const bases = createInitialBases();
  const isBaseKnownTo = (base, side = 'JP') => !base ? false : (base.owner === side || isAlliedFaction(base.owner, side)) ? true : (base.knownBy?.[side] !== false && base.knownBy?.[getTreeBaseSide(side)] !== false);

  const PREWAR_KNOWN_SHIPS = {
    JP: ['lexington_cv', 'neworleans_ca', 'portland_ca', 'pensacola_ca', 'porter_dd', 'farragut_dd', 's_boat_ss'],
    US: ['hosho_cv', 'akagi_3deck_cv', 'kaga_3deck_cv', 'ryujo_1935_cv', 'chitose_cs', 'fuso_1935_bb', 'ise_1935_bb', 'kongo_1935_bb', 'nagato_1935_bb', 'takao_early_ca', 'myoko_1935_ca', 'mogami_cl', 'aoba_early_ca', 'furutaka_early_ca', 'kuma_cl', 'nagara_cl', 'sendai_cl', 'tenryu_cl', 'yubari_cl', 'fubuki_dd', 'hatsuharu_dd', 'mutsuki_dd', 'kamikaze_dd', 'tp_transport', 'kaidai_ss']
  };
  const PREWAR_KNOWN_AIR = { JP: ['hawk_2', 'th_hawk_2', 'th_hawk_3', 'p2y_1', 'f4b_4', 'sbu_1'], US: ['a2n_90', 'd1a1_94', 'b2m_89', 'h4h_91', 'alf_94'] };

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

  // 改竄セーブの原型由来キー（constructor等）を継承プロパティとして
  // 拾うと notes が無く例外になるため、自前キーだけを見る。
  // __proto__ は代入で原型を差し替えるため記録対象から外す
  // （正規のカタログキーには存在しない。監査2027-01-01）。
  const isIntelCatalogKey = (k) => typeof k === 'string' && k !== '__proto__';
  function ensureIntelCatalog(raw) {
    const base = createDefaultIntelCatalog();
    if (!raw || typeof raw !== 'object') return base;
    ALL_FACTIONS.forEach((obs) => ['ships', 'aircraft', 'weapons'].forEach((grp) => {
      const rawGrp = raw[obs]?.[grp];
      if (!rawGrp || typeof rawGrp !== 'object') return;
      Object.entries(rawGrp).forEach(([k, val]) => {
        if (!isIntelCatalogKey(k)) return;
        const prev = Object.hasOwn(base[obs][grp], k) ? base[obs][grp][k] : { lv: 0, notes: [] };
        const rawLv = Number(val?.lv);
        const lv = Number.isFinite(rawLv) ? Math.max(0, Math.min(3, Math.floor(rawLv))) : 0;
        let notes = Array.from(new Set([...prev.notes, ...(Array.isArray(val?.notes) ? val.notes.filter((n) => typeof n === 'string') : [])]));
        let effLv = Math.max(prev.lv, lv);
        // 旧セーブ無害化（真値漏れ是正第3段階）: 精度3索敵で真艦級を
        // 記録していた旧記録は、交戦記録と区別できないため推定記録
        // （Lv1）へ寄せる。Lv3（撃沈等で解明）は交戦経由のため維持。
        if (grp === 'ships' && effLv === 2
          && notes.some((n) => n.includes('肉薄精密視認'))) {
          effLv = 1;
          notes = notes.map((n) => n.includes('肉薄精密視認')
            ? '索敵による推定艦級（誤認の可能性あり。正確な艦級は交戦時の近接目視で確認）' : n);
        }
        base[obs][grp][k] = { lv: effLv, notes };
      });
    }));
    return base;
  }

  function recordCatalogIntel(catalog, observer, category, key, targetLv = 1, note = null) {
    // category が '__proto__' 等だと bag が Object.prototype になり
    // 原型汚染するため、区分はホワイトリストで固定し、
    // observer も自前キーだけを見る（監査2027-01-01）。
    if (!['ships', 'aircraft', 'weapons'].includes(category)) return false;
    if (!catalog || typeof catalog !== 'object' || !Object.hasOwn(catalog, observer)) return false;
    const obsCat = catalog[observer];
    if (!obsCat || typeof obsCat !== 'object' || !Object.hasOwn(obsCat, category)) return false;
    const bag = obsCat[category];
    if (!bag || typeof bag !== 'object' || !isIntelCatalogKey(key)) return false;
    const rawCur = Object.hasOwn(bag, key) ? bag[key] : null;
    const cur = (rawCur && typeof rawCur === 'object')
      ? { lv: Number.isFinite(Number(rawCur.lv)) ? Math.max(0, Math.min(3, Math.floor(Number(rawCur.lv)))) : 0,
          notes: Array.isArray(rawCur.notes) ? rawCur.notes.filter((n) => typeof n === 'string') : [] }
      : { lv: 0, notes: [] };
    let changed = false;
    const wantLv = Number.isFinite(Number(targetLv)) ? Math.max(0, Math.min(3, Math.floor(Number(targetLv)))) : 0;
    if (wantLv > cur.lv) { cur.lv = wantLv; changed = true; }
    if (note && !cur.notes.includes(note)) { cur.notes.push(note); changed = true; }
    if (changed || rawCur !== cur) bag[key] = cur;
    return changed;
  }

  function cloneBaseObj(rawBase) {
    const b = {
      ...rawBase, terrainSize: rawBase.terrainSize || 'medium_island', canLand: rawBase.canLand !== false,
      prepSuppressTurns: rawBase.prepSuppressTurns || 0, prepSuppressPower: rawBase.prepSuppressPower || 0,
      groundBattle: rawBase.groundBattle ? { ...rawBase.groundBattle } : null,
      airUnits: rawBase.airUnits ? { ...rawBase.airUnits } : undefined, ordnanceState: rawBase.ordnanceState ? { ...rawBase.ordnanceState } : undefined,
      // 修理キューも複製する（スプレッドだけだと配列・項目が元拠点と共有され、
      // 戦術側の被害・正規化が戦略側へ漏れる。監査2026-12-27）
      airRepairQueue: Array.isArray(rawBase.airRepairQueue) ? rawBase.airRepairQueue.map((e) => (e && typeof e === 'object' ? { ...e } : e)) : undefined,
      groundUnits: cloneGroundUnits(rawBase.groundUnits),
      facilities: rawBase.facilities ? JSON.parse(JSON.stringify(rawBase.facilities)) : createDefaultFacilities(rawBase),
      intel: rawBase.intel ? JSON.parse(JSON.stringify(rawBase.intel)) : undefined,
      knownBy: rawBase.knownBy ? { ...rawBase.knownBy } : { JP: true, US: true },
      routes: Array.isArray(rawBase.routes) ? rawBase.routes.map((r) => ({ ...r, waypoints: (r.waypoints || []).map((w) => [...w]) })) : [],
      landRoutes: Array.isArray(rawBase.landRoutes) ? rawBase.landRoutes.map((lr) => ({ ...lr })) : []
    };
    if (!b.battleTerrain) b.battleTerrain = global.SolomonGround?.getBattleTerrain?.(b)?.key || 'plain';
    b.maxStock = getBaseMaxStock(b); ensureBaseIntel(b); global.SolomonAircraft?.initBaseAirUnits(b, Boolean(rawBase.seedInitialAir));
    normalizeAirRepairQueue(b); // 戦術ハンドオフ読込でも異常キューを持ち込まない
    return b;
  }

  // 拠点の個性・地形系試作（2027-01-01）: 代表18拠点だけに、史実・地理に
  // 根ざした小さな倍率を付ける。保存状態は増やさず拠点IDと要塞Lvから導く。
  // 既存の戦闘地形・要塞・掩体壕・地雷原とは別に、地形そのものの効きだけを表す。
  const BASE_TERRAIN_TRAITS = Object.freeze({
    iwo_jima: { label: '火山灰の台地', defenderMul: 1.00, defenderPerFortLv: 0.024, shellingMul: 1.00, shellingPerFortLv: -0.028, runwayRepairMul: 0.90, fortifyCostMul: 1.35, coastalMul: 1.00,
      text: '摺鉢山と台地の軟らかい火山灰は掘れば坑道になり、要塞化が進むほど地下陣地が艦砲と空爆をしのぎます。反面、掘削と資材輸送は重く、真水も乏しい島です。' },
    peleliu: { label: '石灰岩の洞窟稜線', defenderMul: 1.02, defenderPerFortLv: 0.012, shellingMul: 0.96, shellingPerFortLv: -0.016, runwayRepairMul: 0.90, fortifyCostMul: 1.25, coastalMul: 1.00,
      text: '石灰岩の稜線と洞窟は、要塞化して連絡路で結べば事前の砲爆撃でも残る陣地になります。岩盤の工事と真水の確保は重い負担です。' },
    truk: { label: '広い環礁泊地', defenderMul: 1.00, shellingMul: 0.94, runwayRepairMul: 1.00, fortifyCostMul: 1.15, coastalMul: 1.00,
      text: '大環礁の中に島と泊地が分散し、艦隊の停泊と被害の分散に適しています。島ごとの工事と連絡には手間がかかります。' },
    rabaul: { label: 'カルデラ港と火山灰', defenderMul: 1.06, shellingMul: 0.94, runwayRepairMul: 0.82, fortifyCostMul: 1.15, coastalMul: 1.06,
      text: '火山カルデラに抱かれたシンプソン湾は守りやすい良港です。火山灰と雨は滑走路と機材の整備を妨げます。' },
    tarawa: { label: '狭い環礁', defenderMul: 1.00, defenderPerFortLv: 0.008, shellingMul: 1.10, runwayRepairMul: 0.85, fortifyCostMul: 1.20, coastalMul: 1.00,
      text: '細長い環礁はコンクリート陣地で固められても縦深がなく、砲爆撃から逃げる場所がありません。淡水も薄いレンズに頼ります。' },
    saipan: { label: '石灰岩台地と洞窟', defenderMul: 1.02, defenderPerFortLv: 0.006, shellingMul: 0.98, shellingPerFortLv: -0.004, runwayRepairMul: 0.95, fortifyCostMul: 1.10, coastalMul: 1.00,
      text: 'タポチョ山と石灰岩の洞窟は、要塞化すれば防御の骨格になります。島が大きい分、施設は広がり、工事も広く薄くなります。' },
    guam: { label: 'アプラ港と起伏', defenderMul: 1.00, shellingMul: 1.00, runwayRepairMul: 1.05, fortifyCostMul: 1.05, coastalMul: 1.06,
      text: 'アプラ港の天然の入り江と島の起伏が港湾防御を助け、港からの資材輸送で滑走路の復旧も進めやすくなります。石灰岩台地と火山性地形の工事は一様には進みません。' },
    wake: { label: '小さな環礁', defenderMul: 1.00, shellingMul: 1.12, runwayRepairMul: 0.80, fortifyCostMul: 1.30, coastalMul: 1.08,
      text: '低く狭い環礁では礁と狭い接近路が上陸を阻みますが、縦深も真水もなく、空爆と砲撃に晒されます。' },
    midway: { label: '低い環礁', defenderMul: 1.00, shellingMul: 1.08, runwayRepairMul: 0.90, fortifyCostMul: 1.20, coastalMul: 1.04,
      text: '低い環礁の陸地に飛行場と施設が集中します。環礁内は浅く、被害を逃がす土地の余裕も小さい島です。' },
    attu: { label: '山地と霧', defenderMul: 1.05, shellingMul: 0.95, runwayRepairMul: 0.75, fortifyCostMul: 1.35, coastalMul: 1.00,
      text: '山がちで霧の多い島は、攻める側の観測と機動を鈍らせます。港湾と飛行場の整備は天候と地形に強く縛られます。' },
    kiska: { label: '火山島と霧', defenderMul: 1.04, shellingMul: 0.96, runwayRepairMul: 0.78, fortifyCostMul: 1.30, coastalMul: 1.00,
      text: '火山性の起伏と霧が守備と離脱を助けます。平地が限られ、建設と復旧は遅れがちです。' },
    guadalcanal: { label: '稜線と泥', defenderMul: 1.04, shellingMul: 0.96, runwayRepairMul: 0.82, fortifyCostMul: 1.15, coastalMul: 1.00,
      text: '北岸の平地を囲む稜線は防御に使えますが、雨と泥が滑走路と工事を傷めます。' },
    port_moresby: { label: '山脈の盾', defenderMul: 1.06, shellingMul: 0.95, runwayRepairMul: 0.90, fortifyCostMul: 1.15, coastalMul: 1.00,
      text: 'オーウェン・スタンレー山脈が内陸からの陸上進攻を阻みます。山地の輸送と整備は重い負担です。' },
    singapore: { label: '低地の軍港', defenderMul: 0.98, shellingMul: 1.05, runwayRepairMul: 1.10, fortifyCostMul: 0.95, coastalMul: 1.00,
      text: '軍港と修理・補給施設は大きい一方、島は低平で貯水池と海峡側が弱点になります。平地の工事と復旧は進めやすい土地です。' },
    hong_kong: { label: '急峻だが狭い', defenderMul: 1.05, shellingMul: 1.04, runwayRepairMul: 0.90, fortifyCostMul: 1.10, coastalMul: 1.00,
      text: '丘陵は防御に使えますが、島と九龍は狭く、港湾・市街・貯水池が集中して被害を受けやすくなります。' },
    pearl_harbor: { label: '入り組んだ軍港', defenderMul: 1.03, shellingMul: 1.06, runwayRepairMul: 1.12, fortifyCostMul: 0.95, coastalMul: 1.00,
      text: '入り江と周囲の山地が泊地を守り、修理施設も厚い軍港です。艦艇と飛行場と集積が集中する分、攻撃の的も集まります。' },
    naha: { label: '石灰岩の稜線', defenderMul: 1.00, defenderPerFortLv: 0.021, shellingMul: 1.00, shellingPerFortLv: -0.021, runwayRepairMul: 0.90, fortifyCostMul: 1.20, coastalMul: 1.00,
      text: '南部の石灰岩稜線と洞窟は、要塞化が進むほど縦深陣地として効いてきます。那覇拠点は沖縄本島を代表します。掘削と資材の集積には時間と費用がかかります。' },
    chichijima: { label: '急峻な火山島', defenderMul: 1.02, defenderPerFortLv: 0.008, shellingMul: 0.97, shellingPerFortLv: -0.006, runwayRepairMul: 0.85, fortifyCostMul: 1.25, coastalMul: 1.06,
      text: '二見港を囲む急峻な地形は防御に適し、要塞化すれば地下陣地も掘れます。平地と水が限られ、建設と復旧は進みにくい島です。' },
    // 第6段階（2027-01-02）: 地形系の拡張16拠点。気候系で使用済みの
    // クェゼリン・幌筵・択捉島・インパールは重ねない。洞窟・窑洞・
    // コンクリート陣地は要塞Lv連動とし、自然地形分は小さく置く
    // （地形系監査の扱い）。大都市型（京浜・大阪・中京）は入れない。
    eniwetok: { label: '狭い環礁', defenderMul: 1.00, defenderPerFortLv: 0.008, shellingMul: 1.10, runwayRepairMul: 0.85, fortifyCostMul: 1.20, coastalMul: 1.00,
      text: 'マーシャル北西端の細長い環礁は、コンクリート陣地で固められても縦深がなく、砲爆撃の被害が集まります。淡水も薄いレンズに頼る島です。' },
    ulithi: { label: '広い環礁泊地', defenderMul: 1.00, shellingMul: 0.94, runwayRepairMul: 1.00, fortifyCostMul: 1.15, coastalMul: 1.02,
      text: '大きな礁湖を持つ環礁で、艦隊の停泊と被害の分散に適しています。島ごとの工事と連絡には手間がかかります。' },
    tinian: { label: '平坦な石灰岩台地', defenderMul: 1.01, defenderPerFortLv: 0.004, shellingMul: 1.02, runwayRepairMul: 1.05, fortifyCostMul: 1.05, coastalMul: 1.00,
      text: 'サイパンより平坦な石灰岩台地で、飛行場の造成と復旧に適しています。平坦な分、施設は砲爆撃に晒されやすくなります。' },
    miyako: { label: '石灰岩の島', defenderMul: 1.00, defenderPerFortLv: 0.012, shellingMul: 1.00, shellingPerFortLv: -0.012, runwayRepairMul: 0.92, fortifyCostMul: 1.15, coastalMul: 1.00,
      text: '宮古島の石灰岩地形は、要塞化して洞窟陣地を結べば防御の骨格になります。掘削と資材の集積には時間と費用がかかります。' },
    ishigaki: { label: '起伏と入り江', defenderMul: 1.02, shellingMul: 0.97, runwayRepairMul: 0.90, fortifyCostMul: 1.15, coastalMul: 1.03,
      text: '於茂登岳をはじめ起伏のある島で、入り江と丘陵が防御を助けます。平地が限られ、建設と復旧は進みにくい土地です。' },
    amami_oshima: { label: '起伏と入り江', defenderMul: 1.03, shellingMul: 0.97, runwayRepairMul: 0.90, fortifyCostMul: 1.15, coastalMul: 1.03,
      text: '山がちで入り江の多い島は、泊地の防御に適しています。平地が限られ、建設と復旧は進みにくい土地です。' },
    chongqing: { label: '山と川に囲まれた地形', defenderMul: 1.05, shellingMul: 0.96, runwayRepairMul: 0.88, fortifyCostMul: 1.15, coastalMul: 1.00,
      text: '長江と嘉陵江に挟まれた山地の都市で、攻める側の機動と観測を鈍らせます。坂の多い地形は工事と復旧を重くします。' },
    yanan: { label: '黄土高原と窑洞', defenderMul: 1.02, defenderPerFortLv: 0.008, shellingMul: 0.98, shellingPerFortLv: -0.008, runwayRepairMul: 0.85, fortifyCostMul: 1.20, coastalMul: 1.00,
      text: '黄土高原の山地と窑洞（洞窟住居）は、要塞化して連絡路で結べば砲爆撃をしのぐ陣地になります。山地の工事と輸送は重い負担です。' },
    shanhaiguan: { label: '海と山の関門', defenderMul: 1.06, shellingMul: 0.98, runwayRepairMul: 0.95, fortifyCostMul: 1.10, coastalMul: 1.04,
      text: '長城の東端で海と山に挟まれた関門は、陸路と沿岸の両方を塞ぐ要衝です。狭い土地に施設が集まり、工事の余地は限られます。' },
    zhangjiakou: { label: '山地の要衝', defenderMul: 1.05, shellingMul: 0.97, runwayRepairMul: 0.90, fortifyCostMul: 1.15, coastalMul: 1.00,
      text: '山地に囲まれた張家口は、蒙古方面への峠道を押さえる要衝です。山地の輸送と工事は重い負担になります。' },
    kokoda: { label: '山脈の峠道', defenderMul: 1.07, shellingMul: 0.94, runwayRepairMul: 0.80, fortifyCostMul: 1.30, coastalMul: 1.00,
      text: 'オーウェン・スタンレー山脈を越える峠道は、攻める側の機動と補給を強く縛ります。山地の建設と復旧は極めて重い負担です。' },
    baguio: { label: '山岳都市', defenderMul: 1.05, shellingMul: 0.96, runwayRepairMul: 0.85, fortifyCostMul: 1.20, coastalMul: 1.00,
      text: 'ルソン山地のバギオは高地の都市で、山道が攻める側の機動を鈍らせます。山地の工事と復旧は重い負担です。' },
    nagano: { label: '山に囲まれた盆地', defenderMul: 1.05, shellingMul: 0.96, runwayRepairMul: 0.88, fortifyCostMul: 1.15, coastalMul: 1.00,
      text: '長野盆地は山々に囲まれ、峠道が攻める側の機動を鈍らせます。山地の工事と復旧は重い負担です。' },
    cam_ranh: { label: '入り江の軍港', defenderMul: 1.02, shellingMul: 0.97, runwayRepairMul: 0.95, fortifyCostMul: 1.10, coastalMul: 1.07,
      text: 'カムラン湾の入り江は天然の軍港で、湾口の地形が沿岸防御を助けます。後背地の基盤は薄く、工事には手間がかかります。' },
    port_blair: { label: '島嶼の泊地', defenderMul: 1.02, shellingMul: 1.04, runwayRepairMul: 0.88, fortifyCostMul: 1.15, coastalMul: 1.04,
      text: 'アンダマン諸島の泊地は入り江が沿岸防御を助けますが、施設は狭い土地に集中し、被害と復旧の負担が集まります。' },
    ponape: { label: '火山島の高地', defenderMul: 1.04, shellingMul: 0.96, runwayRepairMul: 0.85, fortifyCostMul: 1.20, coastalMul: 1.00,
      text: 'ポナペ島は山の多い火山島で、高地が防御を助けます。平地が限られ、建設と復旧は進みにくい島です。' }
  });
  const BASE_TERRAIN_TRAIT_DEFAULT = Object.freeze({ label: '', text: '', defenderMul: 1, shellingMul: 1,
    runwayRepairMul: 1, fortifyCostMul: 1, coastalMul: 1 });
  function getBaseTerrainTrait(base) {
    const raw = base?.id && Object.prototype.hasOwnProperty.call(BASE_TERRAIN_TRAITS, base.id)
      ? BASE_TERRAIN_TRAITS[base.id] : null;
    if (!raw) return { ...BASE_TERRAIN_TRAIT_DEFAULT, id: base?.id || null, hasTrait: false };
    // 要塞耐久が落ちた分は洞窟陣地の効きも落ちる（実効要塞Lvで導く）。
    const effFort = getGroundApi().getEffectiveFortLevel?.(base);
    const fortLv = Math.max(0, Math.min(5, Number.isFinite(effFort) ? effFort
      : (Number(base?.fortLevel) || 0)));
    const clampMul = (v, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : 1));
    return {
      id: base.id, hasTrait: true, label: raw.label, text: raw.text,
      defenderMul: clampMul(raw.defenderMul + (raw.defenderPerFortLv || 0) * fortLv, 0.90, 1.15),
      shellingMul: clampMul(raw.shellingMul + (raw.shellingPerFortLv || 0) * fortLv, 0.82, 1.15),
      runwayRepairMul: clampMul(raw.runwayRepairMul, 0.70, 1.15),
      fortifyCostMul: clampMul(raw.fortifyCostMul, 0.90, 1.40),
      coastalMul: clampMul(raw.coastalMul, 0.90, 1.10)
    };
  }

  // 拠点の個性・工業・資源系試作（2027-01-01）: 代表16拠点だけに、史実の
  // 工業・資源立地に根ざした小さな倍率を付ける。保存状態は増やさず拠点IDと
  // 現在の産業施設Lvから導く。施設が無い年代・状態では産出・焼失・復旧は
  // 効かない（1935年に存在しない施設を完成済み扱いしない）。
  // 事故・火災の「一時停止・長期停止」は停止タイマーを作らず、復旧の遅さ
  // （repairMul）と集積の燃えやすさ（burnMul）で表す。
  const BASE_INDUSTRY_TRAITS = Object.freeze({
    kamaishi: { label: '海沿いの製鉄所', publicKnown: true,
      outputMul: { steelWorks: 1.08 }, burnMul: 1.10,
      text: '釜石鉱山の鉄鉱石と港がすぐ近くにあり、製鉄所は原料と積出の両方に恵まれています。反面、製鉄所と集積が海岸に集中し、艦砲射撃と空襲の的になりやすい土地です。' },
    kitakyushu: { label: '八幡製鉄所と原料依存', publicKnown: true,
      outputMul: { steelWorks: 1.06 }, inputMul: { steelWorks: 1.05 },
      text: '八幡製鉄所は日本最大級の製鉄拠点で、筑豊の石炭も近いのですが、鉄鉱石は海の向こうからの輸入に頼ります。原料の船が止まれば高炉も細ります。' },
    muroran: { label: '製鉄所と炭鉱の港', publicKnown: true,
      outputMul: { steelWorks: 1.05 }, burnMul: 1.06,
      text: '室蘭の製鉄所と夕張の石炭が北海道の重工業を支えます。港と工場と集積が海岸に集まる分、艦砲と空襲には晒されます。' },
    anzan: { label: '昭和製鋼所と鉄鉱山', publicKnown: true,
      outputMul: { steelWorks: 1.07 }, inputMul: { steelWorks: 0.96 }, burnMul: 1.05,
      text: '鞍山の鉄鉱山に隣接する昭和製鋼所は、原料をすぐ隣から運べる満州最大の製鉄拠点です。大きな工場と集積は空襲の的にもなります。' },
    fushun: { label: '露天掘り炭鉱', publicKnown: true,
      outputMul: { coalMine: 1.08 }, repairMul: 0.85, buildDaysMul: 1.10,
      text: '撫順炭鉱は世界最大級の露天掘りで、石炭も油母頁岩も豊富です。大きな坑内はガスと事故の危険を抱え、止まると復旧と拡張に時間がかかります。' },
    kemerovo: { label: 'クズバス炭田', publicKnown: true,
      outputMul: { coalMine: 1.07 }, repairMul: 0.90, buildDaysMul: 1.12,
      text: 'クズネツク炭田はソ連最大級の石炭産地です。シベリア内陸のため、機材と労働力を運び込む拡張工事は重くなります。' },
    batavia: { label: 'プラジュ精油所', publicKnown: true,
      outputMul: { refinery: 1.08 }, burnMul: 1.12, repairMul: 0.80,
      text: '南スマトラの油田とプラジュの精油所は、蘭印最大の石油拠点です。精油装置と貯油が集中するため、火災が起きると燃え広がり、復旧も長引きます。' },
    balikpapan: { label: '東ボルネオの精油所', publicKnown: true,
      outputMul: { refinery: 1.06 }, burnMul: 1.10,
      text: '東ボルネオの油田とバリクパパンの精油所は、石油の積出に適した立地です。精油装置と貯油の集中は、攻撃を受けたときの火災の元にもなります。' },
    tarakan: { label: '小島の油田', publicKnown: true,
      outputMul: { oilField: 1.06 }, burnMul: 1.08,
      text: 'タラカン島の油田は良質の原油で知られます。小さな島に油井と貯油が集中し、被害を逃がす土地の余裕がありません。' },
    yenangyaung: { label: 'イラワジの油田', publicKnown: true,
      outputMul: { oilField: 1.06 }, burnMul: 1.10,
      text: 'イラワジ川沿いの油田地帯はビルマの石油の中心です。油井と貯油が川沿いに集まり、戦火が及ぶと破壊と火災の被害が大きくなります。' },
    konan: { label: '朝鮮窒素と軽金属', publicKnown: false,
      outputMul: { aluminumSmelter: 1.08 }, burnMul: 1.06,
      text: '興南では水力発電を背景に化学と軽金属の工場が集積します。アルミ精錬が建てば産出は伸びますが、大きな工場と集積は空襲の的になります。' },
    ube: { label: '燃料廠と人造石油', publicKnown: false,
      outputMul: { syntheticFuel: 1.06 }, burnMul: 1.10,
      text: '徳山の燃料廠と宇部の石炭工業は、燃料の製造と貯蔵の拠点です。人造石油の設備が建てば産出は伸びますが、燃料貯蔵の集中は火災に弱い面を持ちます。' },
    mukden: { label: '奉天陸軍造兵廠', publicKnown: true,
      outputMul: { ammoFactory: 1.06 }, burnMul: 1.06,
      text: '奉天の造兵廠は満州最大の兵器・弾薬の生産拠点です。工場と弾薬集積が集中する分、空襲の被害も集まります。' },
    palau: { label: 'ボーキサイト鉱山', publicKnown: false,
      outputMul: { bauxiteMine: 1.06 }, burnMul: 1.05, buildDaysMul: 1.15,
      text: 'バベルダオブ島のボーキサイトは航空機用アルミの原料になります。島の鉱山は機材と労働力の輸送が重く、拡張には時間がかかります。港と集積も島に集中します。' },
    newcastle_au: { label: '石炭と製鉄の港', publicKnown: true,
      outputMul: { coalMine: 1.06 }, burnMul: 1.05,
      text: 'ニューカッスルは石炭の積出港で製鉄所も抱えます。港と工場と集積が海岸に集まり、砲撃と空襲には晒されます。' },
    los_angeles: { label: 'カリフォルニア油田と精油', publicKnown: true,
      outputMul: { oilField: 1.06 }, burnMul: 1.05,
      text: 'ロサンゼルス盆地は世界有数の油田地帯で、精油所と貯油施設が沿岸に並びます。石油の集積が大きい分、火災の被害も大きくなります。' },
    // 第5段階（2027-01-02）: 工業系の拡張16拠点。港湾系で使用済みの
    // 大阪・神戸・武漢・シアトルと、競合する京浜は重ねない。錫・ゴム・金は
    // 現行物資に無いため扱わず残課題へ。航空機・造船集積は軍需工場の
    // 屑鉄回収・工作機械産出（一次産出の施設別重み）で表す。
    nagoya: { label: '航空機と機械の集積', publicKnown: true,
      outputMul: { militaryFactory: 1.06 }, burnMul: 1.07,
      text: '中京工業地帯は航空機と機械工業の集積で、部品と工作機械の供給網が厚い土地です。工場と集積が市街に広がる分、空襲では燃え広がりやすくなります。' },
    nagasaki: { label: '三菱の造船と兵器', publicKnown: true,
      outputMul: { militaryFactory: 1.05 }, burnMul: 1.06,
      text: '長崎は三菱の造船所と兵器工場を抱える港町で、艦艇と兵器の部品供給に恵まれます。狭い湾沿いに工場と集積が並ぶ分、攻撃の被害も集まります。' },
    benxi: { label: '本渓湖の煤鉄', publicKnown: true,
      outputMul: { steelWorks: 1.06 }, inputMul: { steelWorks: 0.97 }, burnMul: 1.05,
      text: '本渓湖は鉄鉱山と炭鉱に隣接する製鉄拠点で、原料をすぐ近くから運べます。大きな工場と集積は空襲の的にもなります。' },
    jixi: { label: '東満の炭田', publicKnown: true,
      outputMul: { coalMine: 1.06 }, repairMul: 0.90, buildDaysMul: 1.08,
      text: '鶏西・密山の炭田は東満州の石炭供給を担います。内陸の炭鉱は機材と労働力の輸送が重く、事故の復旧と拡張に時間がかかります。' },
    tangshan: { label: '開灤炭鉱', publicKnown: true,
      outputMul: { coalMine: 1.07 }, repairMul: 0.92, burnMul: 1.04,
      text: '開灤炭鉱は華北最大級の炭鉱で、セメント工場も抱える工業都市です。炭鉱と集積が集中する分、事故と戦火の被害が集まります。' },
    datong: { label: '大同炭田', publicKnown: true,
      outputMul: { coalMine: 1.06 }, repairMul: 0.92, buildDaysMul: 1.08,
      text: '大同は山西北部の炭田で、平綏線で石炭を運び出します。内陸の炭鉱は機材輸送が重く、復旧と拡張に時間がかかります。' },
    taiyuan: { label: '山西兵工廠', publicKnown: true,
      outputMul: { ammoFactory: 1.05 }, burnMul: 1.05,
      text: '太原の山西兵工廠は華北の兵器・弾薬生産の拠点で、鉄と石炭も近くにあります。工場と弾薬集積が集中する分、空襲の被害も集まります。' },
    yumen: { label: '老君廟油田', publicKnown: false,
      outputMul: { oilField: 1.07 }, burnMul: 1.06, repairMul: 0.85, buildDaysMul: 1.15,
      text: '玉門・老君廟の油田は西北の燃料自給を支える油田です。河西回廊の西端で機材輸送が重く、火災や事故の復旧と拡張には時間がかかります。' },
    karaganda: { label: 'カザフ炭田', publicKnown: true,
      outputMul: { coalMine: 1.07 }, repairMul: 0.90, buildDaysMul: 1.12,
      text: 'カラガンダ炭田はカザフスタンの石炭産地です。ステップの内陸のため、機材と労働力を運び込む拡張工事と復旧は重くなります。' },
    komsomolsk: { label: 'アムールの造船・製鉄', publicKnown: false,
      outputMul: { steelWorks: 1.05, militaryFactory: 1.04 }, burnMul: 1.04, buildDaysMul: 1.12,
      text: 'コムソモリスクはアムール川沿いに造船所と製鉄所を建設中の工業都市です。施設が建てば産出は伸びますが、遠隔地の建設工事は重く、工場と集積は攻撃の的になります。' },
    okha: { label: '北樺太の油田', publicKnown: true,
      outputMul: { oilField: 1.06 }, burnMul: 1.08,
      text: 'オハの北樺太油田は日本側の利権で開発された油田です。油井と貯油が集まる分、火災が起きると被害が大きくなります。' },
    toyohara: { label: '南樺太の炭鉱とパルプ', publicKnown: true,
      outputMul: { coalMine: 1.05 }, burnMul: 1.05,
      text: '豊原を中心とする南樺太は炭鉱とパルプ工場の土地で、石炭の積出に恵まれます。工場と集積が港に集まる分、火災と攻撃の被害も集まります。' },
    kushiro: { label: '太平洋炭礦', publicKnown: true,
      outputMul: { coalMine: 1.05 }, repairMul: 0.92,
      text: '釧路の太平洋炭礦は道東の石炭産地で、海に面した坑道から石炭を運び出します。海底炭鉱は事故の復旧に時間がかかります。' },
    miri: { label: 'サラワクの油田', publicKnown: true,
      outputMul: { oilField: 1.06 }, burnMul: 1.09,
      text: 'ミリの油田とルートンの精油所はサラワクの石油拠点です。油井と精油装置と貯油が集中するため、火災が起きると燃え広がります。' },
    san_diego: { label: '航空機工業の集積', publicKnown: true,
      outputMul: { militaryFactory: 1.05 }, burnMul: 1.05,
      text: 'サンディエゴは航空機工業と海軍基地の集積で、部品と工作機械の供給網が厚い土地です。工場と集積が沿岸に並ぶ分、攻撃の被害も集まります。' },
    pekanbaru: { label: '中部スマトラの油田', publicKnown: false,
      outputMul: { oilField: 1.05 }, burnMul: 1.06, buildDaysMul: 1.12,
      text: 'ペカンバル周辺の中部スマトラは、開発が進めば大きな油田地帯になる土地です。河川港からの機材輸送が重く、油井と貯油が集まれば火災の被害も大きくなります。' }
  });
  const BASE_INDUSTRY_TRAIT_DEFAULT = Object.freeze({ label: '', text: '', publicKnown: false,
    outputMul: Object.freeze({}), inputMul: Object.freeze({}), burnMul: 1, repairMul: 1, buildDaysMul: 1 });
  function getBaseIndustryTrait(base) {
    const raw = base?.id && Object.prototype.hasOwnProperty.call(BASE_INDUSTRY_TRAITS, base.id)
      ? BASE_INDUSTRY_TRAITS[base.id] : null;
    if (!raw) return { ...BASE_INDUSTRY_TRAIT_DEFAULT, id: base?.id || null, hasTrait: false, active: false };
    const clampMul = (v, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : 1));
    const facilityKeys = [...new Set([...Object.keys(raw.outputMul || {}), ...Object.keys(raw.inputMul || {})])];
    // 対象施設が1つも無い状態（1935年に未建設等）では産出・焼失・復旧は効かない。
    const active = facilityKeys.some((fk) => {
      const lv = Number(base?.industry?.[fk]);
      return Number.isFinite(lv) && lv > 0;
    });
    const scaleMap = (map) => Object.fromEntries(Object.entries(map || {})
      .map(([fk, v]) => [fk, active ? clampMul(v, 0.85, 1.15) : 1]));
    return {
      id: base.id, hasTrait: true, active, label: raw.label, text: raw.text,
      publicKnown: Boolean(raw.publicKnown), facilityKeys,
      outputMul: scaleMap(raw.outputMul), inputMul: scaleMap(raw.inputMul),
      burnMul: active ? clampMul(raw.burnMul, 0.85, 1.20) : 1,
      repairMul: active ? clampMul(raw.repairMul, 0.60, 1.20) : 1,
      // 増築工期は対象施設の見積もり側で施設キーと照合して使うため、
      // 施設の有無によらず返す（新規建設の見積もりにも効く）。
      buildDaysMul: clampMul(raw.buildDaysMul, 0.85, 1.30)
    };
  }

  // 拠点の個性・港湾・補給系試作（2027-01-01）: 代表16拠点だけに、史実の
  // 港湾・補給立地に根ざした小さな倍率を付ける。保存状態は増やさず拠点IDと
  // 現在の港湾Lv・造船工廠の有無から導く。地形系とはシンガポール・真珠湾
  // だけ重なるが、チャネル（荷役・艦艇修理・糧食維持・占領時接収・機雷
  // 脅威・港湾拡張工期）は地形系（守備・砲爆撃被害・滑走路復旧・要塞化
  // 費用）と重ならない。工業系16拠点とは対象を重ねない。
  // 占領直後の施設損傷は損傷タイマーを作らず、接収できる集積の目減り
  // （captureKeepMul）で表す。補給距離そのものは航路・船腹側で既に効いて
  // いるため、真珠湾等では現地調達の弱さ（supplyUseMul）だけを表す。
  const BASE_PORT_TRAITS = Object.freeze({
    singapore: { label: 'セレター軍港と中継港', throughputMul: 1.10, shipRepairMul: 1.08,
      repairMinPortLv: 5, supplyUseMul: 1.06, captureKeepMul: 0.82,
      text: '東南アジア最大級の中継港で、荷役と艦艇修理の基盤が厚い港です。セレター軍港の修理施設が整えば工廠としての力も発揮します。反面、島は食料を輸入に頼り、港湾と油槽の施設が集中するため、戦火が及ぶと集積の損傷も大きくなります。' },
    manila: { label: 'コレヒドールの湾口', throughputMul: 0.96, shipRepairMul: 1.07,
      mineThreatMul: 1.15, captureKeepMul: 0.85,
      text: 'マニラ湾口はコレヒドール島の要塞と機雷原で封鎖でき、敵艦の接近を阻みます。カビテの工廠は艦艇修理に使えますが、出入港は狭い水道に限られ、港湾施設が戦火を受けると集積の損傷も大きくなります。' },
    pearl_harbor: { label: '太平洋の修理拠点', throughputMul: 1.05, shipRepairMul: 1.12,
      supplyUseMul: 1.08,
      text: '真珠湾の乾ドックと修理施設は太平洋方面の要で、損傷艦を現地で直して再び送り出せます。反面、オアフ島は食料も燃料も本土からの輸送に頼り、維持の負担は重くなります。' },
    soerabaja: { label: '蘭印最大の軍港', throughputMul: 1.05, shipRepairMul: 1.08,
      captureKeepMul: 0.85,
      text: 'スラバヤは蘭印海軍の主基地で、造船と修理の施設が集まっています。港湾と工廠が集中する分、占領の際の破壊や戦火で集積が失われやすくなります。' },
    trincomalee: { label: '天然の良港', throughputMul: 1.05, shipRepairMul: 1.05,
      supplyUseMul: 1.03, portExpandDaysMul: 1.08,
      text: '世界有数の天然港で、艦隊の停泊と修理に適しています。東岸の乾燥地帯にあり後背地の基盤は薄いため、糧食の調達と港湾の拡張工事は重くなります。' },
    sydney: { label: 'ガーデン島の工廠', throughputMul: 1.06, shipRepairMul: 1.06,
      supplyUseMul: 1.04,
      text: '豪州最大の港で、ガーデン島の海軍工廠が艦艇修理を支えます。大都市の消費も大きく、糧食の維持負担は重くなります。' },
    vladivostok: { label: '太平洋艦隊の母港', throughputMul: 1.05, shipRepairMul: 1.05,
      supplyUseMul: 1.06, portExpandDaysMul: 1.10,
      text: '太平洋艦隊の母港で造船所を持ちます。物資はシベリア鉄道の長距離輸送に依存し、冬の結氷もあって、維持と拡張工事の負担は重くなります。' },
    shanghai: { label: '黄浦江の国際港', throughputMul: 1.10, shipRepairMul: 1.05,
      mineThreatMul: 1.08, supplyUseMul: 1.05, captureKeepMul: 0.90,
      text: '中国最大の貿易港で造船所もあり、長江河口は機雷封鎖の要地です。大都市の消費が大きく、戦火が及ぶと港湾施設と集積の損傷も大きくなります。' },
    saigon: { label: 'メコンの河川港', throughputMul: 1.06, supplyUseMul: 0.95,
      mineThreatMul: 1.10, portExpandDaysMul: 1.10,
      text: 'メコンデルタの米を積み出す河川港で、糧食の現地調達に恵まれます。水道は狭く機雷封鎖に適しますが、浚渫を伴う港湾拡張は重い工事になります。' },
    rangoon: { label: '米の積出港', throughputMul: 1.05, supplyUseMul: 0.94,
      captureKeepMul: 0.85,
      text: 'ビルマ米の輸出港で、糧食の現地調達に恵まれます。港湾と精油の施設が集まるため、撤退時の破壊や戦火で集積が失われやすくなります。' },
    calcutta: { label: 'フーグリー川の港', throughputMul: 1.06, supplyUseMul: 1.04,
      portExpandDaysMul: 1.12,
      text: 'インド東部の大貿易港で荷役能力は厚いのですが、フーグリー川の土砂堆積で浚渫が欠かせず、港湾拡張は重い工事になります。大都市の消費も大きくなります。' },
    jakarta: { label: 'タンジュンプリオク港', throughputMul: 1.07, supplyUseMul: 0.97,
      captureKeepMul: 0.88,
      text: 'タンジュンプリオクの近代的な港湾施設が荷役を支え、ジャワの米で糧食調達も軽くなります。港湾施設が集中する分、占領の際の破壊で集積が失われやすくなります。' },
    fremantle: { label: 'インド洋への門', throughputMul: 1.05, supplyUseMul: 1.05,
      text: '西豪州の主要港でインド洋航路の要衝です。内陸は乾燥し現地調達が限られるため、糧食の維持負担は重くなります。' },
    kure: { label: '瀬戸内の海軍工廠', throughputMul: 1.04, shipRepairMul: 1.10,
      supplyUseMul: 1.04,
      text: '呉海軍工廠は日本最大級の造船・修理拠点です。工廠都市として消費も大きく、糧食の維持負担は重くなります。' },
    san_francisco: { label: 'メアアイランド工廠', throughputMul: 1.08, shipRepairMul: 1.08,
      supplyUseMul: 1.03,
      text: 'メアアイランド海軍工廠と乾ドックを持つ西海岸最大級の港湾・修理拠点です。大都市の消費も大きくなります。' },
    bangkok: { label: 'チャオプラヤ川の浅い港', throughputMul: 0.95,
      throughputMaxPortLv: 3, supplyUseMul: 0.93, portExpandDaysMul: 1.10,
      text: '河口の砂州で大型船は遡れず、艀による積替えが荷役を細らせます。港湾を整備すればこの制約は解消します。米の産地で糧食調達は軽いのですが、浚渫を伴う拡張工事は重くなります。' },
    // 第4段階（2027-01-02）: 港湾系の拡張20拠点。前進泊地型は年代連動の
    // 判断が要るため入れない。既存4系統・交通系とは重ねない。
    osaka: { label: '阪神の大貿易港', throughputMul: 1.07, supplyUseMul: 1.05,
      captureKeepMul: 0.90,
      text: '阪神工業地帯を背負う大貿易港で荷役能力は厚いのですが、大都市の消費も大きく、港湾施設が集中する分だけ戦火の損傷も集まります。' },
    kobe: { label: '造船の港', throughputMul: 1.05, shipRepairMul: 1.06,
      supplyUseMul: 1.04,
      text: '川崎造船所をはじめ造船・修理の基盤が厚い港です。大都市の消費も大きく、糧食の維持負担は重くなります。' },
    moji: { label: '関門海峡の門戸', throughputMul: 1.05, mineThreatMul: 1.06,
      supplyUseMul: 1.03,
      text: '関門海峡に面する北九州の門戸で荷役が集まります。狭い海峡は機雷封鎖の要地でもあり、港湾都市の消費も大きくなります。' },
    yokosuka: { label: '鎮守府の工廠', throughputMul: 1.03, shipRepairMul: 1.09,
      supplyUseMul: 1.04,
      text: '横須賀海軍工廠は艦艇修理の要で、東京湾の守りと一体の軍港です。工廠都市として消費も大きく、糧食の維持負担は重くなります。' },
    sasebo: { label: '鎮守府の工廠', throughputMul: 1.03, shipRepairMul: 1.07,
      supplyUseMul: 1.03,
      text: '佐世保海軍工廠を持つ西海の鎮守府で、艦艇修理の基盤が厚い港です。軍港都市の消費も大きくなります。' },
    maizuru: { label: '日本海の鎮守府', throughputMul: 1.02, shipRepairMul: 1.05,
      supplyUseMul: 1.04, portExpandDaysMul: 1.06,
      text: '舞鶴海軍工廠を持つ日本海側の鎮守府です。狭い湾と後背地の基盤の薄さから、港湾の拡張工事と糧食調達は重くなります。' },
    dalian: { label: '満州の玄関口', throughputMul: 1.07, shipRepairMul: 1.05,
      supplyUseMul: 1.04, captureKeepMul: 0.90,
      text: '冬でも凍らない大連港は満州の玄関口で、荷役と修理の基盤が厚い港です。港湾施設が集中する分、占領の際の破壊や戦火で集積が失われやすくなります。' },
    busan: { label: '大陸への玄関口', throughputMul: 1.06, supplyUseMul: 1.03,
      text: '関釜連絡船が結ぶ朝鮮南端の玄関港で、本土と大陸の荷役が集まります。港湾都市の消費も大きくなります。' },
    incheon: { label: '干満差の大きい港', throughputMul: 0.96, mineThreatMul: 1.08,
      supplyUseMul: 0.98, portExpandDaysMul: 1.08,
      text: '京城の外港は干満差が大きく、閘門式ドックで船を出し入れする港です。荷役は潮に縛られ、拡張工事も重くなりますが、京畿の米で糧食調達は軽くなります。' },
    qingdao: { label: '膠州湾の良港', throughputMul: 1.04, supplyUseMul: 0.98,
      portExpandDaysMul: 1.04,
      text: '膠州湾の天然の良港で荷役に恵まれ、山東の農産物で糧食調達も軽くなります。港湾の拡張には湾岸の整備が要ります。' },
    tianjin: { label: '海河の土砂', throughputMul: 0.97, mineThreatMul: 1.05,
      supplyUseMul: 1.03, portExpandDaysMul: 1.12,
      text: '華北最大の海港ですが、海河の土砂堆積で浚渫が欠かせず、大型船は塘沽の外港に頼ります。港湾拡張は重い工事になります。' },
    guangzhou: { label: '珠江の河川港', throughputMul: 1.04, mineThreatMul: 1.08,
      supplyUseMul: 0.96, portExpandDaysMul: 1.08,
      text: '珠江デルタの米と物資が集まる河川港で、糧食の現地調達に恵まれます。水道は狭く機雷封鎖に適しますが、浚渫を伴う拡張工事は重くなります。' },
    haiphong: { label: '紅河デルタの外港', throughputMul: 1.03, mineThreatMul: 1.08,
      supplyUseMul: 0.96, portExpandDaysMul: 1.10,
      text: 'トンキンの外港で紅河デルタの米を積み出し、糧食の現地調達に恵まれます。河口の土砂で浚渫が欠かせず、拡張工事は重くなります。' },
    wuhan: { label: '長江中流の河川港', throughputMul: 1.04, supplyUseMul: 0.95,
      portExpandDaysMul: 1.10,
      text: '長江中流の要で、華中の米と物資が集まる河川港です。糧食の現地調達に恵まれますが、河岸の整備を伴う港湾拡張は重い工事になります。' },
    penang: { label: 'マラッカ海峡の中継港', throughputMul: 1.04, supplyUseMul: 0.97,
      captureKeepMul: 0.90,
      text: 'マラッカ海峡北口の中継港で荷役に恵まれ、マレー半島の産物で糧食調達も軽くなります。港湾施設が集中する分、占領の際の破壊で集積が失われやすくなります。' },
    colombo: { label: 'インド洋航路の要', throughputMul: 1.06, supplyUseMul: 1.04,
      portExpandDaysMul: 1.04,
      text: 'インド洋航路の要衝で中継の荷役が集まります。島は食料を輸入に頼る面があり、糧食の維持と港湾拡張の負担は重くなります。' },
    bombay: { label: 'インド西岸の軍港', throughputMul: 1.07, shipRepairMul: 1.06,
      supplyUseMul: 1.05,
      text: 'インド西岸最大の港で、海軍工廠と造船の基盤も厚い港です。大都市の消費も大きく、糧食の維持負担は重くなります。' },
    karachi: { label: '砂州の港', throughputMul: 1.04, supplyUseMul: 1.03,
      portExpandDaysMul: 1.06,
      text: 'インダス河口に近い北西岸の港で荷役は集まりますが、砂州と波浪のため港湾の拡張工事は重くなります。' },
    auckland: { label: '食料産地の港', throughputMul: 1.05, supplyUseMul: 0.96,
      portExpandDaysMul: 1.04,
      text: 'ニュージーランド最大の港で荷役に恵まれ、酪農と畜産の産地を背負うため糧食の現地調達が軽くなります。遠隔地のため港湾の拡張工事は機材輸送の分だけ重くなります。' },
    seattle: { label: 'ブレマートン軍港', throughputMul: 1.06, shipRepairMul: 1.07,
      supplyUseMul: 1.03,
      text: 'ピュージェット湾のブレマートン軍港とシアトルの港湾施設が、修理と荷役の基盤を支えます。大都市の消費も大きくなります。' }
  });
  const BASE_PORT_TRAIT_DEFAULT = Object.freeze({ label: '', text: '',
    throughputMul: 1, shipRepairMul: 1, supplyUseMul: 1, captureKeepMul: 1,
    mineThreatMul: 1, portExpandDaysMul: 1 });
  function getBasePortTrait(base) {
    const raw = base?.id && Object.prototype.hasOwnProperty.call(BASE_PORT_TRAITS, base.id)
      ? BASE_PORT_TRAITS[base.id] : null;
    if (!raw) return { ...BASE_PORT_TRAIT_DEFAULT, id: base?.id || null, hasTrait: false };
    const clampMul = (v, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : 1));
    const rawPortLv = Number(base?.portLv);
    const portLv = Number.isFinite(rawPortLv) ? Math.max(0, Math.min(5, Math.floor(rawPortLv))) : 0;
    // 荷役は港湾Lv2以上の施設があって初めて効く。バンコクの喫水制限は
    // 港湾Lv4以上への拡張（クロントーイ港整備の抽象）で解消する。
    const throughputActive = portLv >= 2
      && !(Number.isFinite(raw.throughputMaxPortLv) && portLv > raw.throughputMaxPortLv);
    // 艦艇修理は造船工廠＋港湾Lv4以上が前提。シンガポールはセレター軍港
    // 完成（1938年）に相当する港湾Lv5まで修理個性が効かない。
    const repairMinPortLv = Number.isFinite(raw.repairMinPortLv)
      ? Math.max(4, raw.repairMinPortLv) : 4;
    const repairActive = Boolean(base?.isDockyard) && portLv >= repairMinPortLv;
    return {
      id: base.id, hasTrait: true, label: raw.label, text: raw.text,
      throughputMul: throughputActive ? clampMul(raw.throughputMul, 0.85, 1.15) : 1,
      shipRepairMul: repairActive ? clampMul(raw.shipRepairMul, 0.85, 1.20) : 1,
      supplyUseMul: clampMul(raw.supplyUseMul, 0.85, 1.15),
      captureKeepMul: clampMul(raw.captureKeepMul, 0.70, 1.15),
      mineThreatMul: clampMul(raw.mineThreatMul, 0.85, 1.25),
      portExpandDaysMul: clampMul(raw.portExpandDaysMul, 0.85, 1.30)
    };
  }

  // 拠点の個性・気候系試作（2027-01-01）: 代表16拠点だけに、史実・地理に
  // 根ざした小さな倍率を付ける。保存状態は増やさず拠点IDと月から導く。
  // アッツ・キスカは地形系と重なるが、地形系は守備・砲爆撃被害・復旧・
  // 要塞化費用を担い、気候系は夏季の霧による出撃の細りと真水調達だけを
  // 担う（霧の隠蔽は地形系の被害減で既に表れているため索敵へは掛けない）。
  // 工業系・港湾系とは対象を重ねない。天候の出撃倍率とは掛け算せず
  // 小さい方だけを取る（呼び出し側でmin合成）。結氷期の河川揚陸停止
  // （riverPortFrozen）とは別チャネルで、荷役・通過率へは触れない。
  // 疾病は新しい損耗を作らず、組織率回復の遅さで表す。
  // 季節指定は { months: [...], mul } またはその配列（先勝ち）。
  // 数値だけの場合は通年。対象月以外は1（無効）。
  const FOG_SUMMER = Object.freeze({ months: Object.freeze([6, 7, 8, 9]), mul: 0.88 });
  const MALARIA_ORG = Object.freeze([
    Object.freeze({ months: Object.freeze([11, 12, 1, 2, 3, 4]), mul: 0.55 }),
    Object.freeze({ months: Object.freeze([5, 6, 7, 8, 9, 10]), mul: 0.70 })
  ]);
  const ARID_WATER_NORTH = Object.freeze([
    Object.freeze({ months: Object.freeze([6, 7, 8]), mul: 1.28 }),
    Object.freeze({ months: Object.freeze([1, 2, 3, 4, 5, 9, 10, 11, 12]), mul: 1.12 })
  ]);
  const SIBERIA_BUILD = Object.freeze([
    Object.freeze({ months: Object.freeze([11, 12, 1, 2, 3]), mul: 1.20 }),
    Object.freeze({ months: Object.freeze([6, 7, 8]), mul: 0.92 })
  ]);
  const SIBERIA_SORTIE = Object.freeze({ months: Object.freeze([11, 12, 1, 2, 3]), mul: 0.90 });
  // 第3段階（2027-01-02）横展開用の型: 大陸性気候はシベリア型より弱く、
  // モンスーン・雨季乾季・サイクロンは季節だけを表す。出撃は天候倍率と
  // min合成されるため、天候ゾーンの季節性と二重には掛からない。
  const CONTINENTAL_BUILD = Object.freeze([
    Object.freeze({ months: Object.freeze([11, 12, 1, 2, 3]), mul: 1.12 }),
    Object.freeze({ months: Object.freeze([6, 7, 8]), mul: 0.94 })
  ]);
  const CONTINENTAL_SORTIE = Object.freeze({ months: Object.freeze([12, 1, 2]), mul: 0.94 });
  const MONSOON_SORTIE = Object.freeze({ months: Object.freeze([6, 7, 8, 9]), mul: 0.90 });
  const MONSOON_ORG = Object.freeze({ months: Object.freeze([6, 7, 8, 9]), mul: 0.85 });
  const CYCLONE_SORTIE = Object.freeze({ months: Object.freeze([11, 12, 1, 2, 3, 4]), mul: 0.94 });
  const BASE_CLIMATE_TRAITS = Object.freeze({
    attu: { label: '夏の霧', sortieMul: FOG_SUMMER, waterUseMul: 0.92,
      text: '夏は海霧が島を包み、飛行場からの出撃が細ります。反面、雨と霧で真水には恵まれる島です。' },
    kiska: { label: '夏の霧', sortieMul: FOG_SUMMER, waterUseMul: 0.92,
      text: '夏の海霧は守備と離脱を助ける一方、自軍の航空運用も縛ります。雨と霧で真水には恵まれます。' },
    adak: { label: '夏の霧', sortieMul: FOG_SUMMER, waterUseMul: 0.92,
      text: 'アリューシャン中部の前進基地も夏は霧と雨に悩まされ、出撃が細ります。真水の調達は軽い土地です。' },
    new_georgia: { label: 'マラリアと雨', orgRecoveryMul: MALARIA_ORG, waterUseMul: 0.90,
      text: '密林と湿地のマラリアが駐留部隊の回復を鈍らせ、雨季には更に重くなります。雨量が多く真水の調達は軽い土地です。' },
    kolombangara: { label: 'マラリアと雨', orgRecoveryMul: MALARIA_ORG, waterUseMul: 0.90,
      text: '密林と湿地のマラリアが駐留部隊の回復を鈍らせます。雨量が多く真水の調達は軽い島です。' },
    buin: { label: 'マラリアと雨', orgRecoveryMul: MALARIA_ORG, waterUseMul: 0.90,
      text: '多雨の密林でマラリアが重く、長期駐留部隊の回復が鈍ります。真水の調達は軽い土地です。' },
    buna: { label: 'マラリアと湿地', waterUseMul: 0.94,
      orgRecoveryMul: Object.freeze([
        Object.freeze({ months: Object.freeze([11, 12, 1, 2, 3, 4]), mul: 0.48 }),
        Object.freeze({ months: Object.freeze([5, 6, 7, 8, 9, 10]), mul: 0.60 })
      ]),
      text: '湿地のマラリアと赤痢が両軍を苦しめた土地で、駐留部隊の回復は大きく鈍ります。水は多いものの飲用には難があり、真水の軽さは控えめです。' },
    lae: { label: 'マラリアと雨', orgRecoveryMul: MALARIA_ORG, waterUseMul: 0.90,
      text: 'ニューギニア北岸のマラリア常在地で、駐留部隊の回復が鈍ります。雨量が多く真水の調達は軽い土地です。' },
    tashkent: { label: '乾燥した大陸性気候', waterUseMul: ARID_WATER_NORTH,
      orgRecoveryMul: 1.12, buildDaysMul: 0.96,
      text: '中央アジアのオアシス都市で、夏は高温乾燥のため真水の需要が増えます。乾燥地は疾病が少なく、部隊の回復と工事は進めやすい土地です。' },
    alma_ata: { label: '山麓の乾燥気候', waterUseMul: ARID_WATER_NORTH,
      orgRecoveryMul: 1.12, buildDaysMul: 0.96,
      text: '天山山麓の乾燥した気候で、夏は真水の需要が増えます。乾燥地は疾病が少なく、回復と工事は進めやすい土地です。' },
    urumqi: { label: 'オアシスの乾燥', waterUseMul: ARID_WATER_NORTH,
      orgRecoveryMul: 1.12, buildDaysMul: 0.96,
      text: '新疆のオアシス都市で降水が少なく、真水は雪解け水と灌漑に依存します。乾燥地は疾病が少なく、回復と工事は進めやすい土地です。' },
    alice_springs: { label: '内陸の乾燥', orgRecoveryMul: 1.12, buildDaysMul: 0.96,
      waterUseMul: Object.freeze([
        Object.freeze({ months: Object.freeze([12, 1, 2]), mul: 1.30 }),
        Object.freeze({ months: Object.freeze([3, 4, 5, 6, 7, 8, 9, 10, 11]), mul: 1.12 })
      ]),
      text: '豪州中央部の乾燥地で井戸水に依存し、南半球の夏は真水の需要が増えます。乾燥地は疾病が少なく、回復と工事は進めやすい土地です。' },
    yakutsk: { label: '極寒と長い昼', sortieMul: Object.freeze({ months: Object.freeze([11, 12, 1, 2, 3]), mul: 0.88 }),
      buildDaysMul: Object.freeze([
        Object.freeze({ months: Object.freeze([11, 12, 1, 2, 3]), mul: 1.25 }),
        Object.freeze({ months: Object.freeze([6, 7, 8]), mul: 0.92 })
      ]),
      text: 'レナ川沿いの極寒地で、冬は工事も航空運用も厳しくなります。夏は昼が長く、工事が進む季節です。' },
    magadan: { label: '極東北部の冬', sortieMul: SIBERIA_SORTIE, buildDaysMul: SIBERIA_BUILD,
      text: 'オホーツク海北岸の厳しい冬は工事と航空運用を縛ります。短い夏は昼が長く、工事が進む季節です。' },
    anadyr: { label: 'チュクチの冬', sortieMul: SIBERIA_SORTIE, buildDaysMul: SIBERIA_BUILD,
      text: 'チュクチ半島の極寒地で、冬の工事と航空運用は厳しくなります。夏は昼が長く、工事が進む季節です。' },
    petropavlovsk: { label: 'カムチャツカの冬', sortieMul: SIBERIA_SORTIE, buildDaysMul: SIBERIA_BUILD,
      text: 'カムチャツカ半島の冬は降雪と寒さで工事と航空運用を縛ります。夏は昼が長く、工事が進む季節です。' },
    // 第3段階（2027-01-02）: 気候系の横展開21拠点。型ごとに代表だけを
    // 選び、既存4系統・交通系とは重ねない。
    paramushiro: { label: '夏の霧', sortieMul: FOG_SUMMER, waterUseMul: 0.92,
      text: '千島列島北部の前進基地は夏の海霧に包まれ、飛行場からの出撃が細ります。雨と霧で真水には恵まれる島です。' },
    etorofu: { label: '夏の霧', sortieMul: FOG_SUMMER, waterUseMul: 0.92,
      text: '単冠湾を抱える択捉島も夏は霧が多く、航空運用は天候に縛られます。真水の調達は軽い島です。' },
    shemya: { label: '夏の霧', sortieMul: FOG_SUMMER, waterUseMul: 0.92,
      text: 'アリューシャン西部の小島は夏の霧と雨に悩まされ、出撃が細ります。真水の調達は軽い土地です。' },
    nome: { label: 'ベーリング海峡の冬', sortieMul: SIBERIA_SORTIE, buildDaysMul: SIBERIA_BUILD,
      text: 'アラスカ西部の冬は厳寒と海氷で工事も航空運用も縛ります。夏は昼が長く、工事が進む季節です。' },
    provideniya: { label: 'チュクチの冬', sortieMul: SIBERIA_SORTIE, buildDaysMul: SIBERIA_BUILD,
      text: 'チュクチ半島東端の極寒地で、冬の工事と航空運用は厳しくなります。夏は昼が長く、工事が進む季節です。' },
    okhotsk: { label: 'オホーツク海北岸の冬', sortieMul: SIBERIA_SORTIE, buildDaysMul: SIBERIA_BUILD,
      text: 'オホーツク海北岸の冬は寒さと流氷で工事と航空運用を縛ります。短い夏は昼が長く、工事が進む季節です。' },
    khabarovsk: { label: '大陸性の寒暖差', sortieMul: CONTINENTAL_SORTIE,
      buildDaysMul: CONTINENTAL_BUILD, waterUseMul: 0.96,
      text: 'アムール川沿いの大陸性気候で、冬は厳しく夏は蒸し暑い土地です。冬季の工事と航空運用は鈍りますが、夏は工事が進み、川の水に恵まれます。' },
    irkutsk: { label: '大陸性の寒暖差', sortieMul: CONTINENTAL_SORTIE,
      buildDaysMul: CONTINENTAL_BUILD, waterUseMul: 0.96,
      text: 'バイカル湖に近いシベリアの大陸性気候で、冬の寒さが工事と航空運用を縛ります。夏は昼が長く工事が進み、水には恵まれます。' },
    hami: { label: 'オアシスの乾燥', waterUseMul: ARID_WATER_NORTH,
      orgRecoveryMul: 1.12, buildDaysMul: 0.96,
      text: '新疆東部のオアシスで降水が少なく、真水は天山の雪解け水と灌漑に依存します。乾燥地は疾病が少なく、回復と工事は進めやすい土地です。' },
    kashgar: { label: 'オアシスの乾燥', waterUseMul: ARID_WATER_NORTH,
      orgRecoveryMul: 1.12, buildDaysMul: 0.96,
      text: 'タリム盆地西縁のオアシス都市で、夏は真水の需要が増えます。乾燥地は疾病が少なく、回復と工事は進めやすい土地です。' },
    dunhuang: { label: '砂漠の縁のオアシス', waterUseMul: ARID_WATER_NORTH,
      orgRecoveryMul: 1.12, buildDaysMul: 0.96,
      text: '河西回廊西端、砂漠の縁のオアシスで真水は川と灌漑に依存します。乾燥地は疾病が少なく、回復と工事は進めやすい土地です。' },
    xining: { label: '高原の空気', orgRecoveryMul: 0.92, buildDaysMul: 1.08,
      sortieMul: 0.97, waterUseMul: 0.96,
      text: '青海高原の入口で標高が高く、薄い空気が部隊の順応と航空機の性能を縛ります。工事も重くなりますが、湟水の水には恵まれます。' },
    lhasa: { label: '高原の空気', orgRecoveryMul: 0.88, buildDaysMul: 1.12,
      sortieMul: 0.94, waterUseMul: 0.94,
      text: '標高の高いチベット高原の中心で、薄い空気への順応が部隊と航空運用を縛り、工事も重くなります。川の水には恵まれる土地です。' },
    imphal: { label: 'モンスーンの豪雨', sortieMul: MONSOON_SORTIE,
      orgRecoveryMul: MONSOON_ORG, waterUseMul: 0.90,
      text: 'マニプルの盆地はモンスーン期の豪雨と泥に沈み、出撃も部隊の回復も鈍ります。雨量が多く真水の調達は軽い土地です。' },
    wewak: { label: 'マラリアと雨', orgRecoveryMul: MALARIA_ORG, waterUseMul: 0.90,
      text: 'ニューギニア北岸のマラリア常在地で、駐留部隊の回復が鈍ります。雨量が多く真水の調達は軽い土地です。' },
    bougainville: { label: 'マラリアと雨', orgRecoveryMul: MALARIA_ORG, waterUseMul: 0.90,
      text: '密林と湿地のマラリアが駐留部隊の回復を鈍らせます。雨量が多く真水の調達は軽い島です。' },
    darwin: { label: '雨季と乾季', sortieMul: CYCLONE_SORTIE,
      orgRecoveryMul: Object.freeze({ months: Object.freeze([11, 12, 1, 2, 3, 4]), mul: 0.92 }),
      waterUseMul: Object.freeze([
        Object.freeze({ months: Object.freeze([11, 12, 1, 2, 3, 4]), mul: 0.90 }),
        Object.freeze({ months: Object.freeze([5, 6, 7, 8, 9, 10]), mul: 1.15 })
      ]),
      text: '豪州北部の熱帯は雨季の豪雨と乾季の水不足が対になります。雨季は出撃と回復が鈍る代わりに真水に恵まれ、乾季は真水の調達が重くなります。' },
    phoenix: { label: '砂漠の夏', orgRecoveryMul: 1.10, buildDaysMul: 0.96,
      waterUseMul: Object.freeze([
        Object.freeze({ months: Object.freeze([6, 7, 8]), mul: 1.30 }),
        Object.freeze({ months: Object.freeze([1, 2, 3, 4, 5, 9, 10, 11, 12]), mul: 1.10 })
      ]),
      text: 'アリゾナの砂漠都市で、夏の高温乾燥は真水の需要を押し上げます。乾燥地は疾病が少なく、回復と工事は進めやすい土地です。' },
    kwajalein: { label: '薄い淡水レンズ', waterUseMul: 1.18,
      orgRecoveryMul: 0.96, buildDaysMul: 0.97,
      text: '環礁の淡水は薄いレンズ状の地下水に限られ、真水の調達が重くなります。平坦な珊瑚島の工事は進めやすい反面、長期駐留の回復は鈍ります。' },
    nauru: { label: '薄い淡水レンズ', waterUseMul: 1.18,
      orgRecoveryMul: 0.96, buildDaysMul: 0.97,
      text: '隆起珊瑚島は真水に乏しく、雨水と地下水の管理が駐留を縛ります。平坦な島の工事は進めやすい土地です。' },
    suva: { label: 'サイクロンの季節', sortieMul: CYCLONE_SORTIE, waterUseMul: 0.92,
      text: '南太平洋のサイクロン季節には荒天で出撃が細ります。雨量が多く真水の調達は軽い土地です。' }
  });
  const BASE_CLIMATE_TRAIT_DEFAULT = Object.freeze({ label: '', text: '',
    sortieMul: 1, orgRecoveryMul: 1, waterUseMul: 1, buildDaysMul: 1 });
  function getBaseClimateTrait(base, month = null) {
    const raw = base?.id && Object.prototype.hasOwnProperty.call(BASE_CLIMATE_TRAITS, base.id)
      ? BASE_CLIMATE_TRAITS[base.id] : null;
    if (!raw) return { ...BASE_CLIMATE_TRAIT_DEFAULT, id: base?.id || null, hasTrait: false, month: null };
    // 月は呼び出し側の指定を優先し、省略時は天候モジュールの現在月。
    // 異常値（文字列・範囲外）は全倍率1へ寄せる（改竄耐性）。
    let m = month;
    if (m == null) m = global.SolomonWeather?.getCurrentDate?.()?.month;
    const validMonth = Number.isInteger(m) && m >= 1 && m <= 12;
    const clampMul = (v, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : 1));
    const seasonal = (spec) => {
      if (!validMonth || spec == null) return 1;
      if (typeof spec === 'number') return spec;
      const rows = Array.isArray(spec) ? spec : [spec];
      const hit = rows.find((r) => r && Array.isArray(r.months) && r.months.includes(m));
      return hit ? hit.mul : 1;
    };
    return {
      id: base.id, hasTrait: true, label: raw.label, text: raw.text,
      month: validMonth ? m : null,
      sortieMul: clampMul(seasonal(raw.sortieMul), 0.80, 1),
      orgRecoveryMul: clampMul(seasonal(raw.orgRecoveryMul), 0.40, 1.25),
      waterUseMul: clampMul(seasonal(raw.waterUseMul), 0.85, 1.40),
      buildDaysMul: clampMul(seasonal(raw.buildDaysMul), 0.85, 1.35)
    };
  }

  // 拠点の個性・交通結節・軌間系試作（推し順第2段階2027-01-01）: 代表13拠点
  // だけに、結節点での扱い（積替え・仕分け・滞留と倉庫集積）の小さな倍率を
  // 付ける。軌間そのものは路線容量（RAIL_GAUGE_CAPACITY_MUL）へ既に効いて
  // いるため、路線容量は増減させない。保存状態は増やさず拠点IDから導く。
  // 既存4系統とは対象を重ねない。
  const BASE_TRANSPORT_TRAITS = Object.freeze({
    manzhouli: { label: '国境の積替え駅', landThroughputMul: 0.94, marchHoursMul: 1.06, supplyUseMul: 0.97,
      text: '東清鉄道の西端で、満洲側が標準軌へ改軌されても国境の先はソ連の広軌のままです。貨物も車両もここで積替えが要り、輸送は滞ります。反面、国境駅の倉庫と集積が厚く、現地の糧食調達は軽くなります。' },
    suifenhe: { label: '国境の積替え駅', landThroughputMul: 0.94, marchHoursMul: 1.06, supplyUseMul: 0.97,
      text: '浜綏線の東端で、対岸はソ連の広軌です。国境を越える貨物は積替えを避けられず、陸路輸送の実効量が細ります。倉庫と集積の厚さが糧食調達を助けます。' },
    posyet: { label: '豆満江の積替え', landThroughputMul: 0.95, marchHoursMul: 1.05, supplyUseMul: 0.97,
      text: '沿海州南端の国境港で、ソ連の広軌と朝鮮側の標準軌の境にあたります。積替えと滞留で陸路輸送は細りますが、国境の集積が糧食調達を助けます。' },
    adelaide: { label: '三段の軌間を乗り継ぐ街', landThroughputMul: 0.94, marchHoursMul: 1.06, supplyUseMul: 0.97,
      text: '豪州の軌間不統一の縮図で、広軌・狭軌・標準軌の三つが集まります。方向が変わるたびに積替えが要り、輸送は滞ります。集積の厚さが糧食調達を助けます。' },
    melbourne: { label: '広軌網の中心', landThroughputMul: 0.96, marchHoursMul: 1.04, supplyUseMul: 0.98,
      text: 'ヴィクトリア州の広軌網の中心で、シドニー方面の標準軌とはオルベリーで積替えが要ります。州をまたぐ輸送は滞りますが、大きな集積が糧食調達を助けます。' },
    brisbane: { label: '狭軌と標準軌の境', landThroughputMul: 0.96, marchHoursMul: 1.04, supplyUseMul: 0.98,
      text: 'クイーンズランドの狭軌網の中心で、シドニーからの標準軌直通後も州内輸送との積替えが残ります。大きな集積が糧食調達を助けます。' },
    kunming: { label: 'メートル軌の終点', landThroughputMul: 0.95, marchHoursMul: 1.05, supplyUseMul: 0.97,
      text: '滇越鉄道のメートル軌の終点で、ビルマ公路の終着でもあります。軌間と輸送手段の両方の積替えが要り、輸送は滞ります。集積の厚さが糧食調達を助けます。' },
    xuzhou: { label: '津浦・隴海の十字路', landThroughputMul: 1.08, marchHoursMul: 0.96, supplyUseMul: 1.03,
      text: '津浦線と隴海線が交わる十字路で、南北と東西の輸送がここで仕分けられます。陸路輸送と部隊移動は進めやすくなりますが、結節都市の消費も大きくなります。' },
    zhengzhou: { label: '平漢・隴海の十字路', landThroughputMul: 1.08, marchHoursMul: 0.96, supplyUseMul: 1.03,
      text: '平漢線と隴海線が交わる十字路で、華北と華中の輸送の要です。陸路輸送と部隊移動は進めやすくなりますが、結節都市の消費も大きくなります。' },
    shijiazhuang: { label: '平漢・正太の結節', landThroughputMul: 1.04, marchHoursMul: 0.98, supplyUseMul: 1.02,
      text: '平漢線と正太線の結節です。正太線は長くメートル軌だったため、結節の便利さと軌間差の積替えが同居します。' },
    harbin: { label: '北満鉄道の中心', landThroughputMul: 1.07, marchHoursMul: 0.97, supplyUseMul: 1.03,
      text: '東清鉄道の中心で三方向の幹線が集まる北満の結節です。陸路輸送と部隊移動は進めやすくなりますが、大きな都市の消費も重くなります。' },
    delhi: { label: 'インド広軌網の結節', landThroughputMul: 1.07, marchHoursMul: 0.97, supplyUseMul: 1.03,
      text: '英領インドの広軌網が集まる結節で、各方面への輸送の仕分けが進みます。首都圏の消費も大きくなります。' },
    lahore: { label: 'パンジャーブの結節', landThroughputMul: 1.06, marchHoursMul: 0.97, supplyUseMul: 1.03,
      text: 'パンジャーブの広軌結節で、北西方面への輸送の要です。陸路輸送は進めやすくなりますが、都市の消費も大きくなります。' }
  });
  const BASE_TRANSPORT_TRAIT_DEFAULT = Object.freeze({ label: '', text: '',
    landThroughputMul: 1, marchHoursMul: 1, supplyUseMul: 1 });
  function getBaseTransportTrait(base) {
    const raw = base?.id && Object.prototype.hasOwnProperty.call(BASE_TRANSPORT_TRAITS, base.id)
      ? BASE_TRANSPORT_TRAITS[base.id] : null;
    if (!raw) return { ...BASE_TRANSPORT_TRAIT_DEFAULT, id: base?.id || null, hasTrait: false };
    const clampMul = (v, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : 1));
    return {
      id: base.id, hasTrait: true, label: raw.label, text: raw.text,
      landThroughputMul: clampMul(raw.landThroughputMul, 0.85, 1.15),
      marchHoursMul: clampMul(raw.marchHoursMul, 0.85, 1.20),
      supplyUseMul: clampMul(raw.supplyUseMul, 0.85, 1.15)
    };
  }

  // 拠点の個性・食料産地／医療保養系（推し順第7段階2027-01-02）: 代表16拠点
  // だけに、既存チャネル（糧食産出・組織回復・糧食／真水維持・占領時接収）
  // への相乗りで小さな倍率を付ける。新物資は追加せず保存状態も増やさない。
  // 食料産地10拠点は既存個性の無い拠点だけを選び、プラスは糧食産出に
  // 一本化する（同じ米を産出と現地調達の両方で数えない。港湾系で糧食維持
  // が軽い米積出港には重ねない）。医療保養6拠点は組織回復だけをプラスに
  // し、傷病兵の還流や後送の効果は付けない。1935年に無い戦時基地病院は
  // 先取りせず、戦前から保養地・病院・大学医学部があった土地だけを選ぶ。
  // バギオ（地形系）・大連／青島（港湾系）はチャネルが異なるため重ねるが、
  // 糧食維持の合成には上限を置く（呼び出し側）。
  const BASE_PROVISION_TRAITS = Object.freeze({
    changsha: { kind: 'food', label: '湖南の穀倉', foodProdMul: 1.07, waterUseMul: 1.04,
      text: '洞庭湖平原は中国の米どころで、「湖広熟すれば天下足る」と言われた穀倉です。糧食の産出に恵まれますが、水田と灌漑が真水の需要も押し上げます。' },
    chengdu: { kind: 'food', label: '四川の天府', foodProdMul: 1.07, waterUseMul: 1.03,
      text: '都江堰の灌漑が潤す四川盆地は「天府之国」と呼ばれる米作地帯です。糧食の産出に恵まれますが、灌漑用水の需要も大きくなります。' },
    taipei: { kind: 'food', label: '台湾米の産地', foodProdMul: 1.06, waterUseMul: 1.03,
      text: '台湾北部の平野は蓬萊米の産地で、本土への移出も多い米どころです。糧食の産出に恵まれますが、水田の灌漑が真水の需要を押し上げます。' },
    takao_tw: { kind: 'food', label: '嘉南平原の米と糖', foodProdMul: 1.06, waterUseMul: 1.04,
      text: '嘉南大圳の灌漑で拓けた嘉南平原は、米と砂糖の産地です。糧食の産出に恵まれますが、大きな灌漑網は真水の需要も押し上げます。' },
    hanoi: { kind: 'food', label: '紅河デルタの米', foodProdMul: 1.07, waterUseMul: 1.04,
      text: '紅河デルタはトンキンの米作の中心で、人口も密集しています。糧食の産出に恵まれますが、水田と灌漑が真水の需要も押し上げます。' },
    mandalay: { kind: 'food', label: 'イラワジ中流の米', foodProdMul: 1.06, waterUseMul: 1.03,
      text: '上ビルマの灌漑地帯と米の集散地で、糧食の産出に恵まれます。乾燥地帯の灌漑は真水の需要を押し上げます。' },
    hsinking: { kind: 'food', label: '満州穀物の集散', foodProdMul: 1.05, captureKeepMul: 0.94,
      text: '大豆・高粱・粟の満州農業の集散地で、糧食の産出と集積に恵まれます。反面、穀物の集積が集中する分、占領の際の接収は目減りします。' },
    omsk: { kind: 'food', label: 'シベリアの小麦とバター', foodProdMul: 1.06, captureKeepMul: 0.95,
      text: '西シベリアの小麦地帯と酪農の中心で、バターの輸出でも知られた土地です。糧食の産出に恵まれますが、集積が集中する分、占領の際の接収は目減りします。' },
    wellington: { kind: 'food', label: '畜産と酪農の港', foodProdMul: 1.06, supplyUseMul: 1.02,
      text: '羊肉と乳製品の輸出港で、ニュージーランドの畜産・酪農を背負います。糧食の産出に恵まれますが、首都としての消費も大きくなります。' },
    sacramento: { kind: 'food', label: 'カリフォルニアの農業', foodProdMul: 1.06, waterUseMul: 1.06,
      text: 'セントラルバレーの灌漑農業が果物と野菜を産み、糧食の産出に恵まれます。反面、灌漑への依存が真水の需要を大きく押し上げます。' },
    baguio: { kind: 'medical', label: '高原の保養地', orgRecoveryMul: 1.08, supplyUseMul: 1.03,
      text: 'ルソンの高原にある米国の避暑地・保養地で、キャンプ・ジョン・ヘイが置かれました。涼しい気候での療養が部隊の回復を助けますが、保養と病院の消費もかかります。' },
    dalian: { kind: 'medical', label: '関東州の保養と病院', orgRecoveryMul: 1.07, supplyUseMul: 1.03,
      text: '星ヶ浦などの保養地と満鉄病院で知られた土地です。療養と医療の基盤が部隊の回復を助けますが、病院と保養の消費もかかります。' },
    qingdao: { kind: 'medical', label: '海浜の保養地', orgRecoveryMul: 1.07, supplyUseMul: 1.03,
      text: 'ドイツ時代から続く海浜リゾートで、病院も整った土地です。療養の基盤が部隊の回復を助けますが、病院と保養の消費もかかります。' },
    matsuyama: { kind: 'medical', label: '道後温泉', orgRecoveryMul: 1.06, supplyUseMul: 1.02,
      text: '道後温泉は日本最古級の温泉地で、療養地として知られてきました。温泉での療養が部隊の回復を助けますが、保養の消費もかかります。' },
    sendai: { kind: 'medical', label: '東北の医療中心', orgRecoveryMul: 1.08, supplyUseMul: 1.03,
      text: '東北帝国大学医学部と附属病院を持つ東北の医療中心です。医療の基盤が部隊の回復を助けますが、病院の消費もかかります。' },
    kyoto: { kind: 'medical', label: '大学病院の街', orgRecoveryMul: 1.08, supplyUseMul: 1.03,
      text: '京都帝国大学医学部と附属病院を持つ医療と学術の中心です。医療の基盤が部隊の回復を助けますが、病院と大都市の消費もかかります。' }
  });
  const BASE_PROVISION_TRAIT_DEFAULT = Object.freeze({ kind: '', label: '', text: '',
    foodProdMul: 1, orgRecoveryMul: 1, supplyUseMul: 1, waterUseMul: 1, captureKeepMul: 1 });
  function getBaseProvisionTrait(base) {
    const raw = base?.id && Object.prototype.hasOwnProperty.call(BASE_PROVISION_TRAITS, base.id)
      ? BASE_PROVISION_TRAITS[base.id] : null;
    if (!raw) return { ...BASE_PROVISION_TRAIT_DEFAULT, id: base?.id || null, hasTrait: false };
    const clampMul = (v, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : 1));
    return {
      id: base.id, hasTrait: true, kind: raw.kind, label: raw.label, text: raw.text,
      foodProdMul: clampMul(raw.foodProdMul, 0.90, 1.10),
      orgRecoveryMul: clampMul(raw.orgRecoveryMul, 0.90, 1.15),
      supplyUseMul: clampMul(raw.supplyUseMul, 0.90, 1.10),
      waterUseMul: clampMul(raw.waterUseMul, 0.90, 1.15),
      captureKeepMul: clampMul(raw.captureKeepMul, 0.85, 1.05)
    };
  }

  // 拠点の個性・歴史・象徴系（推し順第8段階2027-01-02）: 1935年時点で既に
  // 首都・行政中枢だった土地の「行政・通信・補充の集積」だけを、組織回復と
  // 糧食維持の既存チャネルへ小さく置く。威信・士気・外交・占領時政治効果は
  // 付けない（象徴としての価値はAIの象徴拠点リスト側で数えるため二重計上
  // しない）。援蒋ルートの通過量は遮断要衝・開閉仕様と重なるため扱わない。
  // 戦役の節目・年代発火・敏感な史実の効果は保存状態と判断が要るため入れず、
  // 原爆関連効果も入れない（原爆封印）。保存状態は増やさず拠点IDから導く。
  // 対象は既存6系統の個性が無い首都だけを選ぶ（重なりゼロ）。
  const BASE_HISTORY_TRAITS = Object.freeze({
    tokyo: { label: '首都の行政と通信', orgRecoveryMul: 1.06, supplyUseMul: 1.04,
      text: '帝都として中央官庁と軍の中枢、通信網が集まる土地です。行政と補充の集積が部隊の再編成を助けますが、首都としての消費も大きくなります。' },
    keijo: { label: '総督府と軍司令部', orgRecoveryMul: 1.05, supplyUseMul: 1.03,
      text: '朝鮮総督府と朝鮮軍司令部の所在地で、鉄道と通信の結節でもあります。行政と補充の集積が再編成を助けますが、行政都市の消費もかかります。' },
    ulaanbaatar: { label: 'モンゴルの首都', orgRecoveryMul: 1.04, supplyUseMul: 1.02,
      text: 'モンゴル人民共和国の首都で、行政と補充の中心です。再編成の基盤はありますが、首都としての消費もかかります。' },
    kabul: { label: 'アフガニスタンの首都', orgRecoveryMul: 1.04, supplyUseMul: 1.02,
      text: 'アフガニスタンの首都で、行政と軍の中心です。再編成の基盤はありますが、首都としての消費もかかります。' },
    canberra: { label: '連邦首都', orgRecoveryMul: 1.03, supplyUseMul: 1.03,
      text: '議会が移ったばかりの計画首都で、規模はまだ小さい土地です。行政の集積は再編成をわずかに助けますが、象徴としての消費が先に立ちます。' },
    phnom_penh: { label: 'カンボジアの都', orgRecoveryMul: 1.04, supplyUseMul: 1.02,
      text: '仏領カンボジアの首府で行政の中心です。再編成の基盤はありますが、首府としての消費もかかります。' },
    vientiane: { label: 'ラオスの都', orgRecoveryMul: 1.03, supplyUseMul: 1.02,
      text: '仏領ラオスの首府で行政の中心です。再編成の基盤はありますが、首府としての消費もかかります。' }
  });
  const BASE_HISTORY_TRAIT_DEFAULT = Object.freeze({ label: '', text: '',
    orgRecoveryMul: 1, supplyUseMul: 1 });
  function getBaseHistoryTrait(base) {
    const raw = base?.id && Object.prototype.hasOwnProperty.call(BASE_HISTORY_TRAITS, base.id)
      ? BASE_HISTORY_TRAITS[base.id] : null;
    if (!raw) return { ...BASE_HISTORY_TRAIT_DEFAULT, id: base?.id || null, hasTrait: false };
    const clampMul = (v, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : 1));
    return {
      id: base.id, hasTrait: true, label: raw.label, text: raw.text,
      orgRecoveryMul: clampMul(raw.orgRecoveryMul, 0.90, 1.10),
      supplyUseMul: clampMul(raw.supplyUseMul, 0.90, 1.10)
    };
  }

  // 拠点の個性・通信／都市／火山／学術／漁業系（推し順第9段階2027-01-02）:
  // 代表22拠点だけに、既存チャネル（組織回復・糧食／真水維持・糧食産出・
  // 建設工期）への相乗りで小さな倍率を付ける。保存状態は増やさない。
  // 通信は海底ケーブル陸揚地・無線中継という通信インフラの実務だけを表し、
  // 傍受・方向探知・解読の能力は諜報戦・監視哨仕様側に任せて重ねない
  // （真値漏れと二重計上の回避）。都市は行政・交通基盤と都市消費だけを
  // 表し、治安回復・占領抵抗は既存security仕様に任せる。火山は災害の発生
  // そのものではなく、温泉療養・火山性土壌と工事の重さだけを決定的に置く。
  // 学術は研究速度・研究枠（国家単位）へ接続せず、技術者・医療・教育の
  // 基盤だけを表す。漁業は新物資を追加せず糧食産出へ小口で相乗りする。
  // 対象は既存7系統の個性が無い拠点だけを選ぶ（重なりゼロ）。
  const BASE_CIVIC_TRAITS = Object.freeze({
    dutch_harbor: { kind: 'comms', label: 'アラスカ海底ケーブルの陸揚地', orgRecoveryMul: 1.04, supplyUseMul: 1.03,
      text: 'アラスカ通信網の海底ケーブルが陸揚げされた中継点で、北太平洋の通信の要です。連絡網の厚さが部隊の再編成を助けますが、局舎と発電、駐在員の維持にも糧食がかかります。' },
    xiamen: { kind: 'comms', label: '海底ケーブルの陸揚地', orgRecoveryMul: 1.05, supplyUseMul: 1.02,
      text: '香港や上海方面への海底ケーブルが陸揚げされてきた条約港です。通信の結節が再編成の連絡を助けますが、局舎の維持にも糧食がかかります。' },
    noumea: { kind: 'comms', label: '太平洋ケーブルの陸揚地', orgRecoveryMul: 1.04, supplyUseMul: 1.02,
      text: 'ブリスベン方面への海底ケーブルが通じる仏領の通信中継点です。連絡網が再編成を助けますが、局舎の維持にも糧食がかかります。' },
    apia: { kind: 'comms', label: '無線局の島', orgRecoveryMul: 1.04, supplyUseMul: 1.03,
      text: '大出力の無線局が置かれた南太平洋の通信中継点です。連絡網が再編成を助けますが、発電と局舎の維持にも糧食がかかります。' },
    chita: { kind: 'comms', label: '電信と軍管区の通信', orgRecoveryMul: 1.05, supplyUseMul: 1.02,
      text: 'シベリア鉄道と電信線が集まるザバイカル軍管区の中心です。通信と司令部の集積が再編成を助けますが、軍管区都市の消費もかかります。' },
    kuala_lumpur: { kind: 'urban', label: '連合州の行政都市', orgRecoveryMul: 1.03, supplyUseMul: 1.06,
      text: 'マレー連合州の首都で、行政と鉄道と商業の中心です。行政基盤が再編成をわずかに助けますが、大都市の消費と治安維持の負担は重くなります。' },
    cebu: { kind: 'urban', label: 'ビサヤの中心都市', orgRecoveryMul: 1.03, supplyUseMul: 1.05,
      text: 'フィリピン中部の行政と商業の中心都市です。行政基盤が再編成をわずかに助けますが、都市の消費と治安維持の負担は重くなります。' },
    medan: { kind: 'urban', label: '北スマトラの中心都市', orgRecoveryMul: 1.02, supplyUseMul: 1.06,
      text: '農園地帯を背負う北スマトラ最大の都市です。行政基盤が再編成をわずかに助けますが、都市の消費と治安維持の負担は重くなります。' },
    makassar: { kind: 'urban', label: '東部諸島の中心都市', orgRecoveryMul: 1.02, supplyUseMul: 1.05,
      text: 'セレベス南端の行政と商業の中心で、東部諸島への門戸です。行政基盤が再編成をわずかに助けますが、都市の消費と治安維持の負担は重くなります。' },
    kagoshima: { kind: 'volcanic', label: '桜島の火山灰と温泉', orgRecoveryMul: 1.03, buildDaysMul: 1.05,
      text: '桜島を望む火山の街で、温泉も多い土地です。温泉での療養が部隊の回復を助けますが、降灰と地盤への備えが建設工事を重くします。' },
    kumamoto: { kind: 'volcanic', label: '阿蘇の火山と温泉', orgRecoveryMul: 1.03, buildDaysMul: 1.04,
      text: '阿蘇山麓の温泉地を背負う都市です。温泉での療養が部隊の回復を助けますが、火山地帯の地盤への備えが建設工事を重くします。' },
    hakodate: { kind: 'volcanic', label: '駒ヶ岳の火山と温泉', orgRecoveryMul: 1.02, buildDaysMul: 1.05,
      text: '北海道駒ヶ岳の噴火の記憶が新しい港町で、湯の川温泉があります。温泉での療養が回復をわずかに助けますが、地盤への備えが建設工事を重くします。' },
    bali: { kind: 'volcanic', label: 'アグン山の火山性土壌', foodProdMul: 1.04, buildDaysMul: 1.04,
      text: '火山性土壌と水利の仕組みが稲作を支える島です。糧食の産出に恵まれますが、山麓の地盤への備えが建設工事を重くします。' },
    beiping: { kind: 'academic', label: '大学の集まる古都', orgRecoveryMul: 1.05, supplyUseMul: 1.03,
      text: '大学と研究機関が集まる学術の中心です。技術者と医療と教育の基盤が部隊の再編成を助けますが、大学都市としての消費もかかります。' },
    sapporo: { kind: 'academic', label: '北海道帝国大学の街', orgRecoveryMul: 1.05, supplyUseMul: 1.02,
      text: '北海道帝国大学と農学・医学の研究基盤を持つ北の学術中心です。技術者と医療の基盤が再編成を助けますが、大学都市の消費もかかります。' },
    perth: { kind: 'academic', label: '西オーストラリア大学の街', orgRecoveryMul: 1.04, supplyUseMul: 1.02,
      text: '州立大学を持つ西オーストラリアの学術と行政の中心です。技術者と教育の基盤が再編成を助けますが、大学都市の消費もかかります。' },
    christchurch: { kind: 'academic', label: 'カンタベリーの学術都市', orgRecoveryMul: 1.04, supplyUseMul: 1.02,
      text: 'カンタベリー大学校を持つニュージーランド南島の学術中心です。技術者と教育の基盤が再編成を助けますが、大学都市の消費もかかります。' },
    abashiri: { kind: 'fishery', label: 'オホーツク海の漁港', foodProdMul: 1.05, waterUseMul: 1.03,
      text: '流氷の海の漁業と水産加工の港です。漁獲が糧食の産出を助けますが、加工と製氷が真水の需要を押し上げます。' },
    nemuro: { kind: 'fishery', label: '北方漁業の港', foodProdMul: 1.06, waterUseMul: 1.03,
      text: '根室海峡と太平洋の漁業と加工の港です。漁獲が糧食の産出を助けますが、加工と製氷が真水の需要を押し上げます。' },
    aomori: { kind: 'fishery', label: '津軽海峡の漁港', foodProdMul: 1.04, waterUseMul: 1.02,
      text: '津軽海峡と陸奥湾の漁業の港です。漁獲が糧食の産出を助けますが、加工と製氷が真水の需要を押し上げます。' },
    thursday_island: { kind: 'fishery', label: '真珠貝の島', foodProdMul: 1.04, waterUseMul: 1.02,
      text: 'トレス海峡の真珠貝採取の中心地です。海の恵みが糧食の産出をわずかに助けますが、加工と製氷が真水の需要を押し上げます。' },
    broome: { kind: 'fishery', label: '真珠貝の港', foodProdMul: 1.05, waterUseMul: 1.02,
      text: '西オーストラリア北西岸の真珠貝採取の中心港です。海の恵みが糧食の産出を助けますが、加工と製氷が真水の需要を押し上げます。' }
  });
  const BASE_CIVIC_TRAIT_DEFAULT = Object.freeze({ kind: '', label: '', text: '',
    orgRecoveryMul: 1, supplyUseMul: 1, foodProdMul: 1, waterUseMul: 1, buildDaysMul: 1 });
  function getBaseCivicTrait(base) {
    const raw = base?.id && Object.prototype.hasOwnProperty.call(BASE_CIVIC_TRAITS, base.id)
      ? BASE_CIVIC_TRAITS[base.id] : null;
    if (!raw) return { ...BASE_CIVIC_TRAIT_DEFAULT, id: base?.id || null, hasTrait: false };
    const clampMul = (v, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : 1));
    return {
      id: base.id, hasTrait: true, kind: raw.kind, label: raw.label, text: raw.text,
      orgRecoveryMul: clampMul(raw.orgRecoveryMul, 0.90, 1.10),
      supplyUseMul: clampMul(raw.supplyUseMul, 0.90, 1.10),
      foodProdMul: clampMul(raw.foodProdMul, 0.90, 1.10),
      waterUseMul: clampMul(raw.waterUseMul, 0.90, 1.15),
      buildDaysMul: clampMul(raw.buildDaysMul, 0.85, 1.20)
    };
  }

  // 拠点の個性・AI評価への接続（推し順第1段階2027-01-01）: 各系統の個性を
  // AI判断用の4係数へ圧縮する。保存状態は増やさない。
  // 自軍・同盟（friendly）は現在状態（実効要塞Lv・施設・港湾Lv・月）で導く。
  // 敵・中立は真値漏れを避けるため状態依存要素を落とし、公知の地理・気候・
  // 戦前から知られた工業地（publicKnown）だけを0.03刻みの帯で返す。
  // 要塞化の程度・施設の有無・港湾Lvを変えても敵側係数は変わらない。
  function getBasePersonalityAiFactors(base, opts = {}) {
    const friendly = Boolean(opts?.friendly);
    const month = opts?.month ?? null;
    const id = base?.id || null;
    const rawOf = (table) => (id && Object.prototype.hasOwnProperty.call(table, id) ? table[id] : null);
    const terrainRaw = rawOf(BASE_TERRAIN_TRAITS);
    const industryRaw = rawOf(BASE_INDUSTRY_TRAITS);
    const portRaw = rawOf(BASE_PORT_TRAITS);
    const climateRaw = rawOf(BASE_CLIMATE_TRAITS);
    const transportRaw = rawOf(BASE_TRANSPORT_TRAITS);
    const provisionRaw = rawOf(BASE_PROVISION_TRAITS);
    const historyRaw = rawOf(BASE_HISTORY_TRAITS);
    const civicRaw = rawOf(BASE_CIVIC_TRAITS);
    const hasTrait = Boolean(terrainRaw || industryRaw || portRaw || climateRaw || transportRaw || provisionRaw || historyRaw || civicRaw);
    const neutral = { id, hasTrait, friendly,
      attackDifficulty: 1, captureValue: 1, holdCost: 1, buildEase: 1 };
    if (!hasTrait) return neutral;
    const num = (v, dflt = 1) => (Number.isFinite(v) ? v : dflt);
    let attack = 0, capture = 0, hold = 0, build = 0;
    if (terrainRaw) {
      const t = friendly ? getBaseTerrainTrait(base) : {
        defenderMul: num(terrainRaw.defenderMul), shellingMul: num(terrainRaw.shellingMul),
        runwayRepairMul: num(terrainRaw.runwayRepairMul),
        fortifyCostMul: num(terrainRaw.fortifyCostMul), coastalMul: num(terrainRaw.coastalMul)
      };
      attack += (t.defenderMul - 1) * 0.8 + (1 - t.shellingMul) * 0.5 + (t.coastalMul - 1) * 0.5;
      capture += (t.runwayRepairMul - 1) * 0.3;
      hold += (t.fortifyCostMul - 1) * 0.2 + (1 - t.runwayRepairMul) * 0.2;
    }
    if (industryRaw && (friendly || industryRaw.publicKnown)) {
      const ind = friendly ? getBaseIndustryTrait(base) : null;
      const outVals = Object.values(friendly ? ind.outputMul : (industryRaw.outputMul || {}));
      const maxOut = outVals.length ? Math.max(...outVals.map((v) => num(v))) : 1;
      const burn = friendly ? ind.burnMul : num(industryRaw.burnMul);
      const buildDays = friendly ? ind.buildDaysMul : num(industryRaw.buildDaysMul);
      capture += (maxOut - 1) * 0.8 - (burn - 1) * 0.3;
      build += (maxOut - 1) * 0.8 - (buildDays - 1) * 0.5;
      hold += (burn - 1) * 0.2;
    }
    if (portRaw) {
      const p = friendly ? getBasePortTrait(base) : {
        throughputMul: num(portRaw.throughputMul), shipRepairMul: num(portRaw.shipRepairMul),
        supplyUseMul: num(portRaw.supplyUseMul), captureKeepMul: num(portRaw.captureKeepMul),
        mineThreatMul: num(portRaw.mineThreatMul), portExpandDaysMul: num(portRaw.portExpandDaysMul)
      };
      capture += (p.throughputMul - 1) * 0.7 + (p.shipRepairMul - 1) * 0.5
        - (p.supplyUseMul - 1) * 0.5 + (p.captureKeepMul - 1) * 0.3;
      attack += (p.mineThreatMul - 1) * 0.3;
      hold += (p.supplyUseMul - 1) * 0.8;
      build -= (p.portExpandDaysMul - 1) * 0.5;
    }
    if (climateRaw) {
      const c = getBaseClimateTrait(base, month);
      capture += (c.orgRecoveryMul - 1) * 0.2 + (c.sortieMul - 1) * 0.3 - (c.waterUseMul - 1) * 0.3;
      hold += (1 - c.orgRecoveryMul) * 0.2 + (c.waterUseMul - 1) * 0.4;
      build -= (c.buildDaysMul - 1) * 0.6;
    }
    if (transportRaw) {
      const tr = getBaseTransportTrait(base);
      capture += (tr.landThroughputMul - 1) * 0.7 - (tr.supplyUseMul - 1) * 0.3;
      hold += (tr.marchHoursMul - 1) * 0.4 + (tr.supplyUseMul - 1) * 0.5;
      attack += (tr.marchHoursMul - 1) * 0.2;
    }
    if (provisionRaw) {
      // 食料・医療の個性（第7段階）: 産地と保養地は戦前から公知の地理・
      // 施設として、敵側でも同じ値を0.03刻み帯でだけ渡す（状態依存なし）。
      const pv = getBaseProvisionTrait(base);
      capture += (pv.foodProdMul - 1) * 0.7 + (pv.orgRecoveryMul - 1) * 0.3
        - (pv.supplyUseMul - 1) * 0.3 + (pv.captureKeepMul - 1) * 0.3;
      hold += (pv.supplyUseMul - 1) * 0.6 + (pv.waterUseMul - 1) * 0.4
        - (pv.orgRecoveryMul - 1) * 0.2 - (pv.foodProdMul - 1) * 0.3;
    }
    if (historyRaw) {
      // 歴史・象徴の個性（第8段階）: 首都は戦前から公知の行政中枢として、
      // 敵側でも同じ値を0.03刻み帯でだけ渡す（状態依存なし）。象徴としての
      // 価値はAIの象徴拠点リスト側で数えるため、ここでは組織回復と糧食維持
      // の実務分だけを接続し、威信を二重に足さない。
      const ht = getBaseHistoryTrait(base);
      capture += (ht.orgRecoveryMul - 1) * 0.3 - (ht.supplyUseMul - 1) * 0.3;
      hold += (ht.supplyUseMul - 1) * 0.6 - (ht.orgRecoveryMul - 1) * 0.2;
    }
    if (civicRaw) {
      // 通信・都市・火山・学術・漁業の個性（第9段階）: ケーブル陸揚地・
      // 大学・漁港・火山は戦前から公知の地理・施設として、敵側でも同じ値を
      // 0.03刻み帯でだけ渡す（状態依存なし）。通信の価値として諜報能力は
      // 足さず、再編成・消費・産出・工期の実務分だけを接続する。
      const cv = getBaseCivicTrait(base);
      capture += (cv.orgRecoveryMul - 1) * 0.3 + (cv.foodProdMul - 1) * 0.7
        - (cv.supplyUseMul - 1) * 0.3 - (cv.buildDaysMul - 1) * 0.3;
      hold += (cv.supplyUseMul - 1) * 0.6 + (cv.waterUseMul - 1) * 0.4
        - (cv.orgRecoveryMul - 1) * 0.2 - (cv.foodProdMul - 1) * 0.3;
      build -= (cv.buildDaysMul - 1) * 0.6;
    }
    const finish = (dev) => {
      const clamped = Math.max(-0.12, Math.min(0.12, dev));
      // 敵側は0.03刻みの帯へ丸め、正確な倍率を判断へ渡さない
      return friendly ? 1 + clamped : 1 + Math.round(clamped / 0.03) * 0.03;
    };
    return { id, hasTrait, friendly,
      attackDifficulty: finish(attack), captureValue: finish(capture),
      holdCost: finish(hold), buildEase: finish(build) };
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
      if (u.category === 'engineer') groundBuild += Math.round((u.manpower || 0) * (global.SolomonHistorical?.SUPPORT_BALANCE?.engineer?.buildPowerPerMan ?? 0.02) * orgMul);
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
      bunkerBonus: Math.min(0.85, ((fac.bunker?.lv || 0) * 0.12 + Math.min(0.15, groundMgDef * 0.001) + (getGroundApi().getEffectiveFortLevel?.(base) || 0) * 0.055) * suppressMul),
      coastalDefense: Math.round(((fac.coastal?.lv || 0) * 35 + groundCoastal + totalManpower * 0.015) * ammoFactor * suppressMul * getBaseTerrainTrait(base).coastalMul),
      mineThreat: (((base.ammo || 0) > 0 ? (fac.mines?.lv || 0) * 0.16 : 0) + Math.min(0.35, (base.minefields || 0) * 0.035)) * getBasePortTrait(base).mineThreatMul, radarRangeNm: (fac.radar?.lv || 0) * 35,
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

  // 航空機の損傷・修理は game/air-damage-repair.js へ切り出し済み
  // （2026-12-30 巨大ファイル分割）。読み込み時の分割代入で同一参照を保つ。
  const { AIR_REPAIR_BALANCE, AIR_REPAIR_PARTS_TARGET, airRepairWaitingCount, airRepairPartsNeed,
    normalizeAirRepairQueue, airRepairQueueCount, baseAirHeldCount, airRepairCapacityOf,
    airRepairNextTurnReturnCount, applyParkedAirDamage, processAirRepairTurn,
    CARRIER_AIR_REPAIR_BALANCE, splitAirCombatLoss, splitAirCombatLossCount,
    enqueueAirRepairDamage, normalizeShipAirRepairQueue, shipAirHeldCount,
    shipAirRepairCapacityOf, shipAirSparePartsCap, replenishShipAirSpareParts,
    applyCarrierDeckDamage, processShipAirRepairTurn, shipAirRepairNextTurnReturnCount,
    shipAirRepairQueueMaxTotal, ensureShipAirSpareParts,
    takePendingAirScrap, exportPendingAirScrap, importPendingAirScrap, recordAirScrap,
    baseScrapShares, foreignAirRepairCountByOwner, shipAirRepairCapacityBonus } = global.SolomonAirDamageRepair;

  function processDailyBaseLogistics(baseList = bases, playerSide = 'JP', fleets = []) {
    const logs = [], shipApi = global.SolomonShips;
    (baseList || []).forEach((b) => {
      if (!isPlayableFaction(b.owner)) return;
      const airCount = Object.values(b.airUnits || {}).reduce((a, c) => a + c, 0);
      const groundManpower = (b.groundUnits || []).filter((u) => u.owner === b.owner || isAlliedFaction(u.owner, b.owner)).reduce((a, u) => a + (u.manpower || 0), 0);

      // 停泊中の給糧艦（間宮・伊良湖等 AF）による糧食・真水消費軽減ボーナス
      let provisionMul = 1.0;
      (fleets || []).forEach((f) => {
        if (f.dockedBaseId !== b.id || !(f.owner === b.owner || isAlliedFaction(f.owner, b.owner))) return;
        (f.ships || []).forEach((sh) => {
          if (sh.sunk) return;
          const sc = shipApi?.SHIP_CLASSES?.[sh.classKey];
          if (sc?.role === 'AF' && sc.supplySaveMul) provisionMul = Math.min(provisionMul, sc.supplySaveMul);
        });
      });

      // 港湾・補給の個性: 現地調達の弱い港は糧食維持が重く、米の産地は軽い
      const dailyFood = Math.max(6, Math.round(((b.portLv || 1) * 18 + (b.airbaseLv || 0) * 22 + airCount * 1.2 + groundManpower * 0.008) * provisionMul * Math.min(1.10, getBasePortTrait(b).supplyUseMul * getBaseProvisionTrait(b).supplyUseMul * getBaseHistoryTrait(b).supplyUseMul * getBaseCivicTrait(b).supplyUseMul))); // 食料・医療／歴史・象徴／通信・都市・学術の個性: 病院・首都・大都市の消費（港湾系との合成上限1.10）
      const ws = WATER_SOURCES[b.waterSource] || WATER_SOURCES.river;
      // 気候の個性: 乾燥地は真水消費が増え、多雨地は軽い（戦略側の維持消費と代替の時間尺度）
      const dailyWater = Math.round((ws.dailyWaterUse + (b.waterSource === 'none' ? (airCount * 0.8 + groundManpower * 0.005) : 0)) * provisionMul * getBaseClimateTrait(b).waterUseMul * getBaseProvisionTrait(b).waterUseMul * getBaseCivicTrait(b).waterUseMul); // 食料産地／漁業の個性: 灌漑・加工の真水需要（気候系と対象は重ならない）

      b.food = Math.max(0, (b.food || 0) - dailyFood);
      if (dailyWater > 0) b.water = Math.max(0, (b.water || 0) - dailyWater);
      if (b.owner === playerSide) {
        if (b.food <= 0) logs.push(`【糧食欠乏】${b.name}の糧食が底をつきました！駐留部隊の士気・航空整備効率が50%に低下します。`);
        else if (b.food < dailyFood * 2) logs.push(`【糧食逼迫】${b.name}の糧食残量が残りわずかです（残${b.food}）。`);
        if (dailyWater > 0 && b.water <= 0) logs.push(`【真水欠乏】${b.name}の真水が枯渇しました！早急な給水輸送が必要です。`);
      }
    });
    // 艦隊真水の消費（2027-01-01ソロモンの残り）: 洋上艦隊は1日8%消費し、
    // 給糧艦（AF）随伴で半減、停泊中は拠点在庫から補填されるため消費なし。
    // 両陣営共通。35%未満で速力低下、AI補給判断は80%未満。
    (fleets || []).forEach((f) => {
      if (!f || !(f.ships || []).some((sh) => !sh.sunk)) return;
      if (f.dockedBaseId) {
        const base = (baseList || []).find((b) => b.id === f.dockedBaseId);
        const cur = Math.max(0, Math.min(100, Number.isFinite(f.waterPct) ? f.waterPct : 100));
        if (base && cur < 100) {
          const need = Math.ceil(((100 - cur) / 100) * f.ships.filter((sh) => !sh.sunk).length * 16);
          const got = Math.min(base.water || 0, need);
          base.water = Math.max(0, (base.water || 0) - got);
          f.waterPct = need > 0 ? Math.min(100, Math.round(cur + (100 - cur) * (got / need))) : cur;
        }
        return;
      }
      const hasAF = (f.ships || []).some((sh) => !sh.sunk && shipApi?.SHIP_CLASSES?.[sh.classKey]?.role === 'AF');
      const before = Math.max(0, Math.min(100, Number.isFinite(f.waterPct) ? f.waterPct : 100));
      f.waterPct = Math.max(0, before - (hasAF ? 4 : 8));
      if (f.owner === playerSide && before >= 35 && f.waterPct < 35) logs.push(`【真水逼迫】${f.name}の真水が35%を切り、速力が低下しています。泊地補給が必要です。`);
    });
    return logs;
  }

  function processHourlyBaseRepairs(baseList = bases, playerSide = 'JP', factions = null, opts = null) {
    const logs = [];
    const hourStamp = Number.isFinite(opts?.hourStamp) ? opts.hourStamp : null;
    const damageFloors = (opts?.damageFloors && typeof opts.damageFloors === 'object') ? opts.damageFloors : null;
    (baseList || []).forEach((b) => {
      if ((b.prepSuppressTurns || 0) > 0 && --b.prepSuppressTurns === 0) { b.prepSuppressPower = 0; if (b.owner === playerSide) logs.push(`・${b.short}の水際防御陣地が艦砲準備砲撃による制圧状態から復旧しました。`); }
      // 異常値（改竄セーブ等）は0〜100へ丸める。NaN・文字列は被害なし扱い。
      const rawDamage = Number(b.runwayDamage);
      b.runwayDamage = Number.isFinite(rawDamage) ? Math.max(0, Math.min(100, rawDamage)) : 0;
      if (b.runwayDamage <= 0) return;
      // 戦略側で復旧済みの被害分（フロア）は戦術・委任側で二重に復旧しない。
      // 戦闘中に新たに受けた被害（フロア超過分）だけを復旧する（監査2026-12-29）。
      const floor = damageFloors ? Math.max(0, Math.min(100, Number(damageFloors[b.id]) || 0)) : 0;
      const repairable = b.runwayDamage - floor;
      if (repairable <= 0) return;
      // 滑走路復旧は設営隊の規模で速くなるが上限を付ける（第5段階2026-12-29）。
      // 従来は大拠点で毎時47pt超となり夜間砲撃の被害が1時間未満で消えていた。
      // 史実でも重砲撃後の応急復旧は数時間〜半日かかるため毎時4ptで頭打ちにする。
      const cement = Math.max(0, Number(b.cement) || 0);
      let repairPts = cement > 0 ? Math.max(2, Math.min(4, Math.round(summarizeBaseDefense(b, factions?.[b.owner]).buildPower * 0.14))) : 1;
      // セメント残量が満額に足りない時間は速度を落とす（微量で全速にしない）。
      if (cement > 0 && cement < repairPts * 1.5) repairPts = Math.max(1, Math.floor(cement / 1.5));
      // 地形の個性: 火山灰・泥・狭い環礁では復旧が遅く、軍港では速い。
      repairPts = Math.max(0.5, repairPts * getBaseTerrainTrait(b).runwayRepairMul);
      repairPts = Math.min(repairPts, repairable);
      if (cement > 0) b.cement = Math.max(0, cement - Math.min(cement, Math.ceil(repairPts * 1.5)));
      const prev = b.runwayDamage;
      b.runwayDamage = Math.max(floor, prev - repairPts);
      if (hourStamp != null) b.lastBaseRepairHour = hourStamp;
      if (b.owner === playerSide) {
        if (b.runwayDamage === 0) logs.push(`【滑走路復旧完了】${b.name}の設営隊が滑走路の修復を完了しました！`);
        else if (prev >= 90 && b.runwayDamage < 90) logs.push(`【滑走路応急復旧】${b.name}の滑走路は「${runwayDamageBandLabel(b.runwayDamage)}」まで回復し、戦闘機のみ緊急発進が可能になりました。`);
        else if (prev >= 80 && b.runwayDamage < 80) logs.push(`【滑走路応急復旧】${b.name}の滑走路は「${runwayDamageBandLabel(b.runwayDamage)}」まで回復し、小型攻撃機・偵察機の発着が可能になりました。`);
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

  const findNearbyBases = (fleet, maxNm, baseList, pred) => !fleet ? [] : (baseList || []).filter(pred).map((b) => ({ base: b, nm: calcNauticalMiles(fleet.lat, fleet.lon, b.lat, b.lon) })).filter((x) => x.nm <= maxNm).sort((a, b) => a.nm - b.nm);
  const findNearbyBase = (fleet, maxNm, baseList, pred) => findNearbyBases(fleet, maxNm, baseList, pred)[0] || null;
  // === 河川港の遡航区分と入港判定（2026-12-22 河川港まわり一括 第1段階） ===
  // 河川辺・河川港ごとに「遡航できる艦の上限」を持つ。下流は軽巡以下、
  // 中流は駆逐艦以下、上流は哨戒艇・小型輸送船のみ。判定は艦種ロール基準
  // （喫水データが無いため）。入港可否は canFleetDock に一本化し、
  // 手動入港・入港圏・初期停泊・積載・泊地補給・手動目的地経路探索が使う。
  // AI帰投・定期輸送など艦隊を特定しない港リストの接続は第2段階。
  const RIVER_CLASS_LABELS = { lower: '下流（軽巡洋艦以下）', middle: '中流（駆逐艦以下）', upper: '上流（哨戒艇・小型輸送船のみ）' };
  // 河川艦艇（riverine）が使える海路辺の上限は艦級別 coastalMaxNm
  // （2026-12-23 現地配備方式）。旧一律300nmは、区分未設定の旧データ・
  // 異常値へのフォールバックとして残す。渡船辺・河川辺は常時可。
  const RIVERINE_COASTAL_MAX_NM = 300;
  const RIVER_DEPLOY_LABELS = { kit: '分解輸送・現地組立', coastal: '沿岸自力回航',
    local: '現地専用（新規建造不可）', rail: '鉄道輸送・現地組立' };
  const shipClassOf = (sh) => global.SolomonShips?.SHIP_CLASSES?.[sh?.classKey] || null;
  function shipCanUseRiverClass(sc, riverClass) {
    if (!sc) return false;
    const role = sc.role || 'TP';
    if (riverClass === 'upper') return role === 'PB' || (role === 'TP' && (sc.cargo || 0) <= 8);
    if (riverClass === 'middle') return ['PB', 'DD', 'DE', 'APD'].includes(role) || (role === 'TP' && (sc.cargo || 0) <= 12);
    // lower（既定）: 戦艦・重巡・空母・陸軍特殊船は遡航不可
    return !['BB', 'CA', 'CV', 'CVL', 'CVE', 'LSV'].includes(role);
  }
  function fleetRiverBlockers(fleet, riverClass) {
    return (fleet?.ships || []).filter((sh) => !sh.sunk && !shipCanUseRiverClass(shipClassOf(sh), riverClass));
  }
  function canFleetDock(fleet, base) {
    if (!fleet || !base) return { ok: false, reason: '艦隊または拠点がありません。', blockers: [] };
    if (base.isPort === false || (base.portLv || 0) <= 0) return { ok: false, reason: `${base.short}には港がありません。`, blockers: [] };
    if (!base.riverPort) return { ok: true, reason: '', blockers: [] };
    const riverClass = base.riverClass || 'upper'; // 旧セーブ互換: 区分不明は最も厳しい上流扱い
    const blockers = fleetRiverBlockers(fleet, riverClass);
    if (!blockers.length) return { ok: true, reason: '', blockers: [] };
    return { ok: false, blockers,
      reason: `${base.short}は河川港（${RIVER_CLASS_LABELS[riverClass] || '遡航制限あり'}）のため、${blockers.map((sh) => sh.name).join('・')}は遡航できません。艦隊を分けてください。` };
  }
  const fleetRiverineShips = (fleet) => (fleet?.ships || []).filter((sh) => !sh.sunk && shipClassOf(sh)?.riverine);
  // === 河川揚陸・限定版（2026-12-23 河川港第3段階3c） ===
  // 敵河川港への揚陸は単純解禁しない。条件は (1) 遡航区分を全艦に適用
  // （上流はPB＋小型TPのみ）(2) 経路上の下流河川港が全て自軍・同盟
  // （南京→九江→武漢→宜昌→重慶の逐次性。宜昌確保なしに重慶へ行けない）
  // (3) 受入量は港Lv×150名/ターン（浜辺処理より小さい共有上限）。
  // 下流隣接港は河口・海側へ向かう次の河川港。null は河口側に河川港が
  // 無い最下流港（南京・サイゴン・イェナンジャウン・コムソモリスク・
  // ペカンバル）で、下流確保条件なしに揚陸できる。アムールは海側
  // （ニコラエフスク→コムソモリスク→ハバロフスク→各支流）から見た連鎖。
  // 連鎖の地理（2026-12-23監査で是正）: カレワ（チンドウィン川）は
  // マンダレーの下流でイラワジに合流するため下流はイェナンジャウン直結。
  // 黒河はブラゴヴェシチェンスクの対岸であり下流ではないため
  // ハバロフスク直結。プノンペンの下流サイゴンは別水系（メコン河口と
  // サイゴン川はデルタ運河・沿岸で接続）で、ゲーム上の抽象化として
  // 仏印の入口を確保条件にしている。
  const RIVER_DOWNSTREAM_PORT = {
    nanjing: null, jiujiang: 'nanjing', wuhan: 'jiujiang', yueyang: 'wuhan', yichang: 'yueyang', bengbu: 'nanjing',
    chongqing: 'wanxian', wanxian: 'yichang', xiangyang: 'wuhan', // 万県は三峡西端（中国本土推し8件2027-01-01）
    saigon: null, phnom_penh: 'saigon', savannakhet: 'phnom_penh',
    yenangyaung: null, mandalay: 'yenangyaung', kalewa: 'yenangyaung',
    komsomolsk: null, khabarovsk: 'komsomolsk',
    blagoveshchensk: 'khabarovsk', heihe: 'khabarovsk', jiamusi: 'khabarovsk',
    pekanbaru: null,
    // フェアバンクス（タナナ川）: 下流はネナナ（鉄道接続）→ユーコン川→ベーリング海
    // だが下流側に拠点が無いため連鎖なし（null）。河川辺も張らない（アンカレッジ
    // とは水系が違い、直結すると地理錯誤になる）。下流拠点を足す場合はここへ繋ぐ。
    fairbanks: null, sacramento: null,
    // クラスノヤルスク（エニセイ川）: 下流はエニセイスク→ドゥジンカ→カラ海だが
    // 下流側に拠点が無いため連鎖なし（null）。河川辺も張らない単独河川港。
    krasnoyarsk: null,
    // 拠点追加第1段階: オビ川・イルティシュ川・レナ川とも下流拠点なしの単独河川港
    novosibirsk: null, omsk: null, yakutsk: null,
    // 拠点追加第2段階: バルナウルはオビ川下流ノボシビルスク、パトナはガンジス川下流カルカッタ
    barnaul: 'novosibirsk', patna: 'calcutta', sibu: null, // シブはラジャン川河口が下流端（第1候補群2027-01-01）
    wuzhou: null, baise: 'nanning', nanning: 'wuzhou', yibin: 'chongqing',
    ust_kut: 'yakutsk', pavlodar: 'omsk' // レナ川・イルティシュ川の下流連鎖（追加拠点残り18件2027-01-01） // 右江→邕江→鬱江→潯江→西江。梧州の下流は広州（海港）のため連鎖なし（中国本土推し8件2027-01-01）
  };
  const riverLandingCapMen = (base) => (base?.riverPort
    ? Math.max(0, Math.floor(Number(base.portLv) || 0)) * 150 : 0);
  // 結氷期の河川揚陸制限（2026-12-23 判断待ち推し案）: アムール・松花江
  // 水系の河川港は結氷期（11〜4月）航行自体が止まるため、敵河川港への
  // 揚陸・友好河川港への荷下ろし・機材揚陸を止める（封鎖ミッションの
  // 結氷期除外・補給到達率の結氷低下と揃える物理的整合）。対象港は
  // 封鎖側 RIVER_FROZEN_EDGE_IDS と同じ水系の河川港。遡航・艦砲射撃・
  // 停泊維持は止めない（逐次性と同じく揚陸・荷役だけに効かせる）。
  const RIVER_FROZEN_PORT_IDS = new Set(['heihe', 'blagoveshchensk',
    'khabarovsk', 'jiamusi', 'komsomolsk', 'fairbanks', 'krasnoyarsk',
    'novosibirsk', 'omsk', 'yakutsk', 'barnaul', 'ust_kut', 'pavlodar']);
  // 結氷月は水系別: アムール・松花江は11〜4月、タナナ川（フェアバンクス）は
  // 航行期が概ね5月中旬〜10月初めのため10〜4月（外輪船ネナナ号の運航期）。
  const RIVER_FROZEN_MONTHS = { fairbanks: [10, 11, 12, 1, 2, 3, 4], yakutsk: [10, 11, 12, 1, 2, 3, 4, 5], ust_kut: [10, 11, 12, 1, 2, 3, 4, 5] }; // レナ川は航行6〜10月級（監査2027-01-01）
  function riverPortFrozen(state, base) {
    if (!base?.riverPort || !RIVER_FROZEN_PORT_IDS.has(base.id)) return false;
    const month = Number(state?.eraMonth);
    return (RIVER_FROZEN_MONTHS[base.id] || [11, 12, 1, 2, 3, 4]).includes(month);
  }
  const riverFrozenReason = (base) => (base.id === 'fairbanks'
    ? `${base.short}はタナナ川の結氷期（10〜4月）のため河川が凍結しており、揚陸・荷下ろしはできません。解氷後に再試行してください。`
    : ['krasnoyarsk', 'novosibirsk', 'omsk', 'yakutsk', 'barnaul'].includes(base.id)
      ? `${base.short}はシベリア河川の結氷期（${base.id === 'yakutsk' ? '10〜5月' : '11〜4月'}）のため河川が凍結しており、揚陸・荷下ろしはできません。解氷後に再試行してください。`
      : `${base.short}はアムール・松花江水系の結氷期（11〜4月）のため河川が凍結しており、揚陸・荷下ろしはできません。解氷後に再試行してください。`);
  function riverDownstreamChain(base, baseList) {
    if (!base?.riverPort) return [];
    const byId = new Map((baseList || []).map((b) => [b.id, b]));
    const chain = [], seen = new Set([base.id]);
    let nextId = RIVER_DOWNSTREAM_PORT[base.id];
    while (nextId && !seen.has(nextId)) {
      seen.add(nextId);
      const next = byId.get(nextId);
      if (!next) { chain.push({ id: nextId, short: '下流河川港（未確認）', owner: null, missing: true }); break; }
      chain.push(next);
      nextId = RIVER_DOWNSTREAM_PORT[next.id];
    }
    return chain;
  }
  function riverLandingCheck(state, fleet, base) {
    if (!base?.riverPort) return { ok: true, river: false, reason: '', blockers: [], chain: [], capMen: 0 };
    const capMen = riverLandingCapMen(base);
    if (!fleet) return { ok: false, river: true, reason: '揚陸艦隊がありません。', blockers: [], chain: [], capMen };
    const dock = canFleetDock(fleet, base);
    if (!dock.ok) return { ok: false, river: true, reason: dock.reason, blockers: dock.blockers, chain: [], capMen };
    if (riverPortFrozen(state, base)) {
      return { ok: false, river: true, frozen: true, blockers: [], chain: [], capMen,
        reason: riverFrozenReason(base) };
    }
    const chain = riverDownstreamChain(base, state?.bases || []);
    // 確保済みは自軍・同盟・使用権港で、地上戦が継続していないこと
    // （所有者だけ友好で戦闘中の港を確保扱いにしない。2026-12-23監査）
    const unsecured = chain.filter((b) => b.missing || b.groundBattle?.active
      || (b.owner !== fleet.owner && b.accessOwner !== fleet.owner
        && !isAlliedFaction(fleet.owner, b.owner)));
    if (unsecured.length) {
      // 確保すべき順序（下流側から）で示す
      const names = unsecured.slice().reverse().map((b) => b.short || b.id).join('→');
      return { ok: false, river: true, blockers: unsecured, chain, capMen,
        reason: `${base.short}への河川揚陸は、下流河川港（${names}）を自軍・同盟が確保してからでないとできません（河川の逐次遡航）。先に下流側から確保してください。` };
    }
    return { ok: true, river: true, reason: '', blockers: [], chain, capMen };
  }
  // === 条約港停泊（2026-12-23 小段階） ===
  // 1935年の上海（民国所有）に日本第三艦隊・米揚子江哨戒隊が停泊するが、
  // 非友好港のため停泊が毎ターン解除され補給もできず帰投してしまう問題への
  // 対処。上海だけの特例にせず、中国の条約港（開港場）へ小さく一般化する。
  // 対象は民国所有の天津・上海・杭州（寧波含む）・南京・九江・武漢（漢口）・
  // 宜昌・重慶・福州・厦門・汕頭・広州・海口（瓊州）・温州。青島（旧租借地）・
  // 連雲港（自開商埠）・長沙（港湾なし）・襄陽・三亜・広州湾（仏租借地）は含めない。
  // 平時（停泊先所有国と交戦していない）かつ河川艦艇を含む艦隊に限り、
  // 停泊維持と最低限の補給（燃料は最大の半分まで・弾薬50%まで・真水/糧食）
  // だけ認める。修理・改装・積載・揚陸・定期輸送宛先は認めない（各経路の
  // 友好判定をそのまま使う）。交戦開始・所有国変更・河川艦艇喪失で即失効し、
  // 通常の停泊解除・帰投判定へ戻る。判定はここに一本化し、ターン処理・
  // 艦隊詳細・入港候補・補給が共有する。
  const TREATY_PORT_IDS = ['tianjin', 'shanghai', 'hangzhou', 'nanjing', 'jiujiang',
    'wuhan', 'yueyang', 'yichang', 'chongqing', 'fuzhou', 'xiamen', 'shantou', 'guangzhou',
    'haikou', 'wenzhou']; // 岳陽は開港場（第4段階Aで追加）
  const isTreatyPortBase = (base) => Boolean(base && base.owner === 'CN'
    && TREATY_PORT_IDS.includes(base.id) && base.isPort !== false && (base.portLv || 0) >= 1);
  function canFleetTreatyDock(state, fleet, base) {
    if (!fleet || !base || !isTreatyPortBase(base)) return false;
    // 自軍・同盟港は通常の友好港扱い（条約港停泊の制限を重ねない）
    if (fleet.owner === base.owner || isAlliedFaction(fleet.owner, base.owner)) return false;
    if (!fleetRiverineShips(fleet).length) return false;
    if (!canFleetDock(fleet, base).ok) return false;
    const hist = global.SolomonHistorical;
    const atWar = state && hist?.isWarPair
      ? hist.isWarPair(fleet.owner, base.owner, state)
      : areFactionsAtWar(fleet.owner, base.owner, state?.eraYear || 1935, state?.eraMonth || 1);
    return !atWar;
  }

  // === 河川艦艇の現地配備方式（2026-12-23） ===
  // kit=分解輸送＋現地組立、coastal=沿岸自力（現地組立も選択可）、
  // local=現地専用（建造不可）、rail=鉄道輸送。伏見型・インセクト級は
  // 本人の指示で coastal。配備先候補は自軍・同盟河川港、河口の組立港
  // （香港・上海・ハイフォン・広州・ラングーンが友好な場合）、平時の
  // 条約港（上海など史実の組立地）。交戦開始で条約港候補は失効する。
  const RIVER_ASSEMBLY_PORT_IDS = ['hong_kong', 'shanghai', 'haiphong', 'guangzhou', 'rangoon', 'wuhan'];
  function shipCoastalMaxNm(sc) {
    const v = Number(sc?.coastalMaxNm);
    return Number.isFinite(v) && v > 0 ? v : RIVERINE_COASTAL_MAX_NM;
  }
  function fleetCoastalMaxNm(fleet) {
    const ships = fleetRiverineShips(fleet);
    if (!ships.length) return null;
    return Math.min(...ships.map((sh) => shipCoastalMaxNm(shipClassOf(sh))));
  }
  function riverDeployQuote(classKey) {
    const sc = global.SolomonShips?.SHIP_CLASSES?.[classKey] || null;
    if (!sc?.riverine) return null;
    const mode = RIVER_DEPLOY_LABELS[sc.riverDeploy] ? sc.riverDeploy : 'kit';
    // 組立・輸送の増分は規模（浮力）で決める。kit +20〜45日・費用+10〜20%、
    // rail +15日・+5%。沿岸自力艦が現地組立を選んだ場合も kit 増分を使う。
    const buoy = Math.max(0, sc.buoyancy || 0);
    const kitDays = Math.max(20, Math.min(45, Math.round(16 + buoy * 1.4)));
    const kitMul = Math.round((1.10 + Math.min(0.10, buoy * 0.006)) * 100) / 100;
    return { mode, label: sc.deployLabel || RIVER_DEPLOY_LABELS[mode], coastalMaxNm: shipCoastalMaxNm(sc),
      extraDays: mode === 'rail' ? 15 : kitDays,
      costMul: mode === 'rail' ? 1.05 : kitMul,
      requiresDeploy: mode === 'kit' || mode === 'rail',
      canDeploy: mode !== 'local' };
  }
  function riverDeployCandidates(state, owner, classKey, yardBase = null) {
    const sc = global.SolomonShips?.SHIP_CLASSES?.[classKey];
    if (!state || !owner || !sc?.riverine || sc.riverDeploy === 'local') return [];
    const probe = { owner, lat: yardBase?.lat || 0, lon: yardBase?.lon || 0,
      ships: [{ name: sc.name, classKey }] };
    const out = [];
    const mode = sc.riverDeploy || 'kit';
    (state.bases || []).forEach((b) => {
      if (b.isPort === false || (b.portLv || 0) < 1) return;
      // 単独河川港（クラスノヤルスク・フェアバンクス）は河川・海路の辺が
      // 無く配備しても他水系へ出られないため候補から外す（再監査2027-01-01）
      if (b.riverPort && !(b.routes || []).length) return;
      // 地上戦闘中・敵部隊同居の拠点では組立・就役できない（監査2026-12-23）
      if (b.groundBattle?.active
        || global.SolomonHistorical?.hostilePresentAt?.(state, b, owner)) return;
      if (!canFleetDock(probe, b).ok) return;
      const friendly = b.owner === owner || isAlliedFaction(owner, b.owner);
      let kind = null;
      // 方式別候補（監査2026-12-23）: railは陸続きの自軍・同盟河川港のみ
      // （鉄道で条約港・重慶へは送れない）。kit/coastalの条約港組立は
      // 造船設備のある組立港（上海・漢口・広州）に限る。
      if (mode === 'rail') {
        if (friendly && b.riverPort) kind = 'friendly';
      } else if (friendly && (b.riverPort || RIVER_ASSEMBLY_PORT_IDS.includes(b.id))) kind = 'friendly';
      else if (RIVER_ASSEMBLY_PORT_IDS.includes(b.id) && canFleetTreatyDock(state, probe, b)) kind = 'treaty';
      if (!kind) return;
      out.push({ base: b, baseId: b.id, kind,
        label: kind === 'treaty' ? `${b.short}（条約港・平時のみ組立可）` : b.short,
        nmFromYard: yardBase ? Math.round(calcNauticalMiles(yardBase.lat, yardBase.lon, b.lat, b.lon)) : null });
    });
    // 既定配備先は工廠から近い順（監査2026-12-23: 友好河川港最優先だと
    // 呉建造の勢多型の既定が佳木斯になり揚子江へ戻れなかった）。工廠が
    // 無い場合（英国本土枠）は組立港・上海を優先する。
    return out.sort((a, b) => {
      const rank = (x) => (x.baseId === 'shanghai' ? 0
        : RIVER_ASSEMBLY_PORT_IDS.includes(x.baseId) ? 1
        : x.kind === 'friendly' && x.base.riverPort ? 2 : 3);
      if (yardBase) {
        return (a.nmFromYard ?? Infinity) - (b.nmFromYard ?? Infinity)
          || rank(a) - rank(b) || String(a.baseId).localeCompare(String(b.baseId));
      }
      return rank(a) - rank(b) || String(a.baseId).localeCompare(String(b.baseId));
    });
  }
  function isRiverDeployCandidate(state, owner, classKey, baseId, yardBase = null) {
    return riverDeployCandidates(state, owner, classKey, yardBase).some((c) => c.baseId === baseId);
  }
  // 完成時の配備先解決。指定先が有効ならそこ、無効なら最寄りの自軍・同盟
  // 河川港／組立港へ振替（条約港へは振替しない）。無ければ null（工廠待機）。
  function resolveRiverDeployBase(state, owner, classKey, preferredId = null, yardBase = null) {
    const cands = riverDeployCandidates(state, owner, classKey, yardBase);
    if (preferredId) {
      const hit = cands.find((c) => c.baseId === preferredId);
      if (hit) return hit.base;
    }
    const friendly = cands.filter((c) => c.kind === 'friendly');
    if (!friendly.length) return null;
    if (!yardBase) return friendly[0].base;
    return friendly.slice().sort((a, b) => (a.nmFromYard ?? Infinity) - (b.nmFromYard ?? Infinity))[0].base;
  }
  function canFleetUseRouteEdge(fleet, edge) {
    if (!edge) return false;
    if (edge.kind === 'river') return fleetRiverBlockers(fleet, edge.riverClass || 'upper').length === 0;
    if (edge.kind === 'ferry') return true;
    // 海路辺: 河川艦艇を含む艦隊は艦級別上限（艦隊内最小値）以下の沿岸航路のみ。
    // nm欠落・異常値は上限不明として河川艦艇には通さない。
    const coastalMax = fleetCoastalMaxNm(fleet);
    if (coastalMax !== null
      && (!Number.isFinite(edge.nm) || edge.nm < 0 || edge.nm > coastalMax)) return false;
    return true;
  }
  // 海図タップ（海上目標）の河川艦艇判定。区間長と「目標が港から上限以内」
  // だけでは上限刻みのタップ連鎖で外洋を渡れるため（監査2026-12-23）、
  // 最後に寄港圏（45nm）へ入った地点からの累積距離を上限以内に限る。
  function riverineSeaTapCheck(state, fleet, dest) {
    const riverine = fleetRiverineShips(fleet);
    if (!riverine.length) return { ok: true, coastalMax: null };
    const coastalMax = fleetCoastalMaxNm(fleet) ?? RIVERINE_COASTAL_MAX_NM;
    const ports = (state?.bases || []).filter((b) => (b.portLv || 0) > 0 && b.isPort !== false);
    const nearPort = (pt) => ports.some((b) => calcNauticalMiles(pt[0], pt[1], b.lat, b.lon) <= 45);
    const pts = [[fleet.lat, fleet.lon], ...(fleet.waypoints || []), dest];
    let anchor = 0;
    pts.forEach((pt, i) => { if (i < pts.length - 1 && nearPort(pt)) anchor = i; });
    let cumulative = 0;
    for (let i = anchor; i < pts.length - 1; i++) {
      cumulative += calcNauticalMiles(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
    }
    const destNearPort = ports.some((b) => calcNauticalMiles(dest[0], dest[1], b.lat, b.lon) <= coastalMax);
    return { ok: cumulative <= coastalMax && destNearPort, coastalMax, cumulative: Math.round(cumulative) };
  }
  // 手動目的地（拠点指定）の経路探索。拠点の routes グラフを遡航区分と
  // 河川艦艇の外洋航行不可で絞り、河川辺は via ポリラインをそのまま航路にする。
  // 敵河川港への遡航（砲撃・封鎖圧・条件を満たす河川揚陸）も同じ経路で可。
  function planFleetRouteToBase(state, fleet, destBase) {
    const baseList = state?.bases || [];
    if (!fleet || !destBase) return { ok: false, reason: '艦隊または目的地がありません。' };
    if (destBase.isPort === false || (destBase.portLv || 0) <= 0) return { ok: false, reason: `${destBase.short}には港がないため艦隊は航行できません。` };
    if (destBase.riverPort) {
      const dock = canFleetDock(fleet, destBase);
      if (!dock.ok) return { ok: false, reason: dock.reason, blockers: dock.blockers };
    }
    const byId = new Map(baseList.map((b) => [b.id, b]));
    const riverine = fleetRiverineShips(fleet);
    // 仮想始点: 現在位置から各港への直接接続。河川港へは入港圏内（45nm）の
    // ときだけ直接接続し、河川辺を飛ばして内陸へ湧く経路を作らない。
    const startEdges = [];
    // 河川中途（河川ポリライン45nm以内）では始点接続をその河川辺の両端港に
    // 限る。海洋港への仮想直線辺を許すと、内陸から陸地を横切って最寄り
    // 海洋港へ湧く経路になる（2026-12-23監査）。
    let riverStart = null;
    baseList.forEach((b) => (b.routes || []).forEach((edge) => {
      if (edge.kind !== 'river' || !(edge.waypoints || []).length) return;
      const pts = [[b.lat, b.lon], ...edge.waypoints, [byId.get(edge.to)?.lat, byId.get(edge.to)?.lon]]
        .filter((p) => typeof p[0] === 'number' && typeof p[1] === 'number');
      for (let i = 0; i < pts.length - 1; i++) {
        const d = calcPointToSegmentNm(fleet.lat, fleet.lon, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
        if (d <= 45 && (!riverStart || d < riverStart.d)) {
          riverStart = { d, fromId: b.id, toId: edge.to, pts, seg: i, edgeNm: edge.nm || 0 };
        }
      }
    }));
    if (riverStart && canFleetUseRouteEdge(fleet, { kind: 'river', riverClass: (byId.get(riverStart.fromId)?.routes || []).find((e) => e.to === riverStart.toId && e.kind === 'river')?.riverClass })) {
      const along = (upto) => {
        let s = 0;
        for (let i = 0; i < upto; i++) s += calcNauticalMiles(riverStart.pts[i][0], riverStart.pts[i][1], riverStart.pts[i + 1][0], riverStart.pts[i + 1][1]);
        return s;
      };
      const total = along(riverStart.pts.length - 1);
      const pos = along(riverStart.seg) + calcNauticalMiles(riverStart.pts[riverStart.seg][0], riverStart.pts[riverStart.seg][1], fleet.lat, fleet.lon);
      const scaledPos = total > 0 && riverStart.edgeNm ? pos / total * riverStart.edgeNm : pos;
      startEdges.push({ to: riverStart.fromId, kind: 'sea', nm: Math.round(riverStart.d + scaledPos), virtual: true,
        riverPts: riverStart.pts.slice(0, riverStart.seg + 1).reverse() });
      startEdges.push({ to: riverStart.toId, kind: 'sea', nm: Math.round(riverStart.d + Math.max(0, (riverStart.edgeNm || total) - scaledPos)), virtual: true,
        riverPts: riverStart.pts.slice(riverStart.seg + 1) });
      // 入港圏内の港は始点として残す（停泊地から出る経路の path を従来どおりにする）
      baseList.forEach((b) => {
        if (b.isPort === false || (b.portLv || 0) <= 0) return;
        const nm = calcNauticalMiles(fleet.lat, fleet.lon, b.lat, b.lon);
        if (nm <= 45) startEdges.push({ to: b.id, kind: 'sea', nm: Math.round(nm), virtual: true });
      });
    } else {
      baseList.forEach((b) => {
        if (b.isPort === false || (b.portLv || 0) <= 0) return;
        const nm = calcNauticalMiles(fleet.lat, fleet.lon, b.lat, b.lon);
        if (b.riverPort && nm > 45) return;
        if (riverine.length && !b.riverPort && nm > (fleetCoastalMaxNm(fleet) ?? RIVERINE_COASTAL_MAX_NM)) return;
        startEdges.push({ to: b.id, kind: 'sea', nm: Math.round(nm), virtual: true });
      });
    }
    // Dijkstra（辺数約950・拠点345のため単純な線形探索で十分）
    const dist = new Map(), prev = new Map(), done = new Set();
    const relax = (fromId, edge) => {
      const nd = (fromId ? dist.get(fromId) : 0) + (edge.nm || 0);
      if (nd < (dist.get(edge.to) ?? Infinity)
        || (nd === dist.get(edge.to) && fromId && prev.get(edge.to)?.fromId === null)) {
        dist.set(edge.to, nd); prev.set(edge.to, { fromId, edge });
      }
    };
    startEdges.forEach((e) => relax(null, e));
    for (;;) {
      let cur = null, best = Infinity;
      dist.forEach((d, id) => { if (!done.has(id) && d < best) { best = d; cur = id; } });
      if (!cur || cur === destBase.id) break;
      done.add(cur);
      (byId.get(cur)?.routes || []).forEach((edge) => {
        if (canFleetUseRouteEdge(fleet, edge)) relax(cur, edge);
      });
    }
    if (!dist.has(destBase.id)) {
      // 混成艦隊では真因が遡航区分側の場合もあるため、河川艦艇だけのせいにしない
      const mixed = riverine.length && (fleet.ships || []).some((sh) => !sh.sunk && !shipClassOf(sh)?.riverine);
      const reason = riverine.length
        ? `${riverine.map((sh) => sh.name).join('・')}は河川艦艇のため外洋航行ができず、${destBase.short}への沿岸・河川経路がありません。${mixed ? '途中の河川の遡航区分を超える艦が含まれている可能性もあります。' : ''}艦隊を分けてください。`
        : `${destBase.short}への航路がありません（遡航区分を超える艦が含まれている可能性があります）。`;
      return { ok: false, reason };
    }
    const path = [];
    for (let id = destBase.id; id; id = prev.get(id)?.fromId) path.unshift(id);
    const waypoints = [];
    let fromPt = [fleet.lat, fleet.lon];
    path.forEach((id) => {
      const b = byId.get(id), edge = prev.get(id)?.edge;
      if (edge?.kind === 'river') {
        (edge.waypoints || []).forEach((p) => waypoints.push([p[0], p[1]]));
        waypoints.push([b.lat, b.lon]);
      } else if (edge?.riverPts?.length) {
        edge.riverPts.forEach((p) => waypoints.push([p[0], p[1]]));
        waypoints.push([b.lat, b.lon]);
      } else {
        const sea = global.SolomonSeaRoute?.buildSeaWaypoints?.(fromPt, [b.lat, b.lon]);
        (sea?.length ? sea : [[b.lat, b.lon]]).forEach((p) => waypoints.push([p[0], p[1]]));
      }
      fromPt = [b.lat, b.lon];
    });
    return { ok: true, waypoints, nm: Math.round(dist.get(destBase.id)), path };
  }
  const friendlyBasePred = (fleet) => (b) => canFleetDock(fleet, b).ok && (b.owner === fleet.owner || isAlliedFaction(b.owner, fleet.owner));
  const findNearbyFriendlyBase = (fleet, maxNm = 15, baseList = bases) => findNearbyBase(fleet, maxNm, baseList, friendlyBasePred(fleet));
  const findNearbyFriendlyBases = (fleet, maxNm = 15, baseList = bases) => findNearbyBases(fleet, maxNm, baseList, friendlyBasePred(fleet));
  // 揚陸先（2026-12-28ソロモン再点検）: 泊地補給は港Lv1以上（canFleetDock）
  // だが、揚陸本体 unloadFleetCargoToBase は港Lv0でも自軍・同盟・使用権で
  // canLand な拠点（タサファロンガ等）へ降ろせる。表示条件を実処理と
  // 一致させるため、揚陸専用の近傍判定を分ける。河川港は遡航区分内のみ、
  // 内陸（canLand=false・非河川）と isPort=false は本体どおり不可。
  const canUnloadAtFriendlyBase = (fleet, base) => Boolean(fleet && base
    && (base.owner === fleet.owner || base.accessOwner === fleet.owner || isAlliedFaction(base.owner, fleet.owner))
    && !(base.canLand === false && !base.riverPort) && base.isPort !== false
    && (!base.riverPort || canFleetDock(fleet, base).ok));
  const findNearbyFriendlyUnloadBase = (fleet, maxNm = 15, baseList = bases) => findNearbyBase(fleet, maxNm, baseList, (b) => canUnloadAtFriendlyBase(fleet, b));
  const findNearbyFriendlyUnloadBases = (fleet, maxNm = 15, baseList = bases) => findNearbyBases(fleet, maxNm, baseList, (b) => canUnloadAtFriendlyBase(fleet, b));
  // 艦砲射撃対象: 上陸可否（canLand）でなく「艦隊が近づける沿岸・河川拠点か」で
  // 判定する。直接上陸不可のヘンダーソン飛行場（港Lv2・非河川）も砲撃対象で、
  // 旧条件はこれを除外し戦術画面のボタン自体が出なかった（2026-12-28実プレイ指摘）。
  // canFleetDockは港なし内陸を不可、河川港は遡航区分内のみ可とするため、
  // 内陸拠点の海からの砲撃と遡航区分外の上流砲撃は引き続き防げる。
  // 揚陸条件（下流確保・結氷期）は砲撃には課さない（逐次性現行維持）。
  const enemyBasePred = (fleet, observerSide) => (b) => (b.canLand !== false || canFleetDock(fleet, b).ok) && isEnemyFaction(b.owner, fleet.owner) && isBaseKnownTo(b, observerSide);
  const findNearbyEnemyBase = (fleet, maxNm = 15, baseList = bases, observerSide = 'JP') => findNearbyBase(fleet, maxNm, baseList, enemyBasePred(fleet, observerSide));
  const findNearbyEnemyBases = (fleet, maxNm = 15, baseList = bases, observerSide = 'JP') => findNearbyBases(fleet, maxNm, baseList, enemyBasePred(fleet, observerSide));
  const landingTargetPred = (fleet, baseList, observerSide) => (b) => !isAlliedFaction(b.owner, fleet.owner) && b.owner !== fleet.owner
    && (b.canLand !== false || (b.riverPort && riverLandingCheck({ bases: baseList }, fleet, b).ok))
    && (b.owner === 'NEUTRAL' || isBaseKnownTo(b, observerSide));
  const findNearbyLandingTarget = (fleet, maxNm = 15, baseList = bases, observerSide = 'JP') => findNearbyBase(fleet, maxNm, baseList, landingTargetPred(fleet, baseList, observerSide));
  const findNearbyLandingTargets = (fleet, maxNm = 15, baseList = bases, observerSide = 'JP') => findNearbyBases(fleet, maxNm, baseList, landingTargetPred(fleet, baseList, observerSide));

  function findNearbyMergeableFleets(fleet, fleets, maxNm = 15) {
    if (!fleet || fleet.withdrawDest) return [];
    const isSub = fleet.type === 'SS', myDock = fleet.dockedBaseId || null;
    return (fleets || []).filter((f) => f.id !== fleet.id && f.owner === fleet.owner && !f.withdrawDest && (f.type === 'SS') === isSub && (f.dockedBaseId || null) === myDock && (f.ships || []).some((sh) => !sh.sunk))
      .map((f) => ({ fleet: f, nm: calcNauticalMiles(fleet.lat, fleet.lon, f.lat, f.lon) })).filter((x) => x.nm <= maxNm).sort((a, b) => a.nm - b.nm);
  }

  // 防空基幹船・特設巡洋艦等の護衛能力付き輸送船も護衛艦として判定
  function hasConvoyEscortShip(fleet) {
    const shipApi = global.SolomonShips;
    if (!fleet || !shipApi) return false;
    return (fleet.ships || []).some((sh) => {
      if (sh.sunk) return false;
      const sc = shipApi.SHIP_CLASSES[sh.classKey];
      const role = sc?.role || 'TP';
      // 護衛はDD/DE/PBと護衛能力付き補助艦のみ。AO/SS/主力艦/APDは護衛に数えない
      if (['DD', 'DE', 'PB'].includes(role)) return true;
      return Boolean(sc?.isConvoyEscortCapable);
    });
  }

  function setConvoyTacticalFlag(fleet, enabled) {
    if (!fleet) return { ok: false, reason: '艦隊が見つかりません。' };
    if (fleet.type !== 'TP') return { ok: true, tacticalCommand: true };
    if (!enabled) { fleet.tacticalCommand = false; return { ok: true, tacticalCommand: false }; }
    if (!hasConvoyEscortShip(fleet)) { fleet.tacticalCommand = false; return { ok: false, reason: '戦術指揮を有効にするには、船団内に護衛戦闘艦（駆逐艦・哨戒艇・防空基幹船・特設巡洋艦等）が最低1隻以上必要です。' }; }
    fleet.tacticalCommand = true;
    return { ok: true, tacticalCommand: true };
  }

  function getFleetCargoCapacity(fleet) {
    const sum = global.SolomonShips?.summarizeFleetShips(fleet);
    if (!sum) return { maxSupply: 0, maxTroops: 0 };
    return fleet.type === 'SS' ? { maxSupply: Math.max(0, (sum.totalCargo || 0) * 15), maxTroops: 0 }
      : { maxSupply: Math.max(0, (sum.totalCargo || 0) * 45), maxTroops: Math.max(0, (sum.totalCargo || 0) * 120 + (sum.totalLandingCraft || 0) * 60 + (sum.count || 0) * 90) }; // 戦闘艦も即席輸送（1隻90名）として数える
  }

  function getFleetUsedCargoWeight(fleet) {
    const supWeight = getAllResourceTypes().reduce((a, t) => a + (fleet?.cargoLoad?.[t.key] || 0), 0) + (fleet?.cargoLoad?.fuel || 0);
    const airWeight = Object.values(fleet?.equipmentCargo?.aircraft || {}).reduce((a, c) => a + (c || 0) * 8, 0);
    const wpWeight = Object.values(fleet?.equipmentCargo?.weapons || {}).reduce((a, c) => a + (c || 0) * 5, 0);
    return supWeight + airWeight + wpWeight;
  }

  // 沈没台帳の同期（監査2026-12-27）: 戦略側で沈んだ艦（空襲・火災進行等で
  // 艦隊内に sunk のまま残る艦）を state.sunkShipRecords へ軽量記録で追記する。
  // 同一艦隊・同名・同艦級は出現数で数え、記録済み分は二重に足さない。
  // 戦術海戦の沈没は applyOutcome が同じ台帳へ統合する。AI学習の損害検出と
  // 生涯上限・艦名プールの正本はこの台帳。
  function syncSunkShipRecords(state) {
    if (!state) return 0;
    if (!Array.isArray(state.sunkShipRecords)) state.sunkShipRecords = [];
    const keyOf = (owner, fleetId, name, classKey) => `${owner}|${fleetId || ''}|${name || ''}|${classKey || ''}`;
    const recorded = new Map();
    state.sunkShipRecords.forEach((r) => {
      const k = keyOf(r?.owner, r?.fleetId, r?.ship?.name, r?.ship?.classKey);
      recorded.set(k, (recorded.get(k) || 0) + 1);
    });
    let added = 0;
    [...(state.fleets || []), ...(state.withdrawnFleets || [])].forEach((f) => {
      if (!f) return;
      const sunkByKey = new Map();
      (f.ships || []).filter((sh) => sh?.sunk).forEach((sh) => {
        const k = keyOf(f.owner, f.id, sh.name, sh.classKey);
        if (!sunkByKey.has(k)) sunkByKey.set(k, []);
        sunkByKey.get(k).push(sh);
      });
      sunkByKey.forEach((ships, k) => {
        const missing = ships.length - (recorded.get(k) || 0);
        for (let i = 0; i < missing; i++) {
          const sh = ships[ships.length - 1 - i];
          state.sunkShipRecords.push({ owner: f.owner, fleetId: f.id, fleetShort: f.short,
            sunkTurn: state.currentTurn || 1,
            ship: { name: sh.name, classKey: sh.classKey, sunkReason: sh.sunkReason || null } });
          added += 1;
        }
        recorded.set(k, Math.max(recorded.get(k) || 0, ships.length));
      });
    });
    return added;
  }

  // === タンカー・油槽船（AO）および積載燃料による洋上補給・ランデブー給油 ===
  // 燃料会計の統一（2026-12-26）: 同一艦隊の移動で使えるのは艦隊燃料＋
  // 積載燃料（重油・軽油・燃料）だけ。随伴油槽船のタンク余剰
  // （fleet.fuel のうち maxFuel の25%を残した分）は艦隊燃料そのもの
  // なので同一艦隊移動へ加算しない（二重計上＝幻の75%の解消）。
  // タンク余剰は別艦隊への洋上給油（refuelFleetAtSea）でのみ供給余力になる。
  function getFleetAvailableOilerFuel(fleet) {
    if (!fleet) return { total: 0, cargoTotal: 0, cargoHeavy: 0, cargoDiesel: 0, cargoFuel: 0, tankFuel: 0, hasOiler: false };
    const shipApi = global.SolomonShips;
    const sum = shipApi?.summarizeFleetShips?.(fleet) || {};
    const cargoHeavy = Math.max(0, fleet.cargoLoad?.heavyOil || 0);
    const cargoDiesel = Math.max(0, fleet.cargoLoad?.diesel || 0);
    const cargoFuel = Math.max(0, fleet.cargoLoad?.fuel || 0);
    const hasOiler = Boolean(sum.hasTanker);
    // 油槽船が随伴している場合は、別艦隊へは自艦隊燃料のうち
    // maxFuelの25%を残した余剰分まで給油できる
    const tankSurplus = hasOiler ? Math.max(0, Math.round((fleet.fuel || 0) - (fleet.maxFuel || 1000) * 0.25)) : 0;
    const cargoTotal = cargoHeavy + cargoDiesel + cargoFuel;
    const total = cargoTotal + tankSurplus;
    return { total, cargoTotal, cargoHeavy, cargoDiesel, cargoFuel, tankFuel: tankSurplus, hasOiler };
  }

  // 同一艦隊移動の使用可能燃料 = 艦隊燃料 + 積載燃料×移送倍率。
  // 荒天中止域（移送倍率0.55未満）では積載分は使えない。潜航中も
  // 積載燃料の移送はできないため積載分0。opts.transferMul 指定時は
  // その倍率を使う（移動処理側が標本化した天候と揃えるため）。
  function fleetUsableFuel(fleet, opts = {}) {
    if (!fleet) return { total: 0, fleetFuel: 0, cargoFuel: 0, cargoUsable: 0, transferMul: 1, weatherAbort: false, hasOiler: false };
    const info = getFleetAvailableOilerFuel(fleet);
    const submerged = fleet.type === 'SS' && fleet.subDepth !== 'surface';
    let transferMul = Number.isFinite(opts.transferMul) ? opts.transferMul
      : (global.SolomonWeather?.getWeatherAt?.(fleet.lat, fleet.lon)?.transferMul ?? 1);
    transferMul = Math.max(0.1, Math.min(1, transferMul));
    const weatherAbort = submerged || transferMul < 0.55;
    const cargoUsable = weatherAbort ? 0 : Math.floor(info.cargoTotal * transferMul);
    const fleetFuel = Math.max(0, fleet.fuel || 0);
    return { total: fleetFuel + cargoUsable, fleetFuel, cargoFuel: info.cargoTotal,
      cargoUsable, transferMul, weatherAbort, hasOiler: info.hasOiler };
  }

  // 移動燃料の消費は積載燃料→艦隊燃料の順。積載分は使用可能量
  // （移送倍率・荒天中止を反映）までしか引かず、タンク余剰は
  // 艦隊燃料として一度だけ数える。
  function consumeFleetUsableFuel(fleet, amount, opts = {}) {
    if (!fleet || !(amount > 0)) return { spent: 0, fromCargo: 0, fromFleet: 0 };
    const usable = fleetUsableFuel(fleet, opts);
    let rem = Math.min(amount, usable.total);
    const want = rem;
    let fromCargo = 0;
    if (rem > 0 && usable.cargoUsable > 0 && fleet.cargoLoad) {
      let cargoLeft = Math.min(rem, usable.cargoUsable);
      for (const key of ['heavyOil', 'diesel', 'fuel']) {
        if (cargoLeft <= 0) break;
        const have = Math.max(0, fleet.cargoLoad[key] || 0);
        // 移送倍率は総量制限: 使える量1に対して積載からは 1/倍率 を引く
        // （反復消費で倍率分まで全量抽出できない。監査2026-12-27）
        const take = Math.min(have, cargoLeft / Math.max(0.1, usable.transferMul));
        if (take > 0) {
          fleet.cargoLoad[key] = Number((have - take).toFixed(2));
          const usablePart = Math.min(cargoLeft, take * Math.max(0.1, usable.transferMul));
          cargoLeft -= usablePart;
          fromCargo += usablePart;
        }
      }
      rem -= fromCargo;
    }
    let fromFleet = 0;
    if (rem > 0) {
      fromFleet = Math.min(Math.max(0, fleet.fuel || 0), rem);
      fleet.fuel = Number((Math.max(0, fleet.fuel || 0) - fromFleet).toFixed(2));
      rem -= fromFleet;
    }
    return { spent: Number((want - rem).toFixed(2)),
      fromCargo: Number(fromCargo.toFixed(2)), fromFleet: Number(fromFleet.toFixed(2)) };
  }

  function consumeFleetOilerFuel(fleet, amount) {
    if (!fleet || amount <= 0) return 0;
    let rem = Math.round(amount);
    const takeCargo = (key) => {
      if (rem <= 0 || !fleet.cargoLoad || (fleet.cargoLoad[key] || 0) <= 0) return;
      const d = Math.min(fleet.cargoLoad[key], rem);
      fleet.cargoLoad[key] -= d;
      rem -= d;
    };
    takeCargo('heavyOil');
    takeCargo('diesel');
    takeCargo('fuel');
    if (rem > 0) {
      const info = getFleetAvailableOilerFuel(fleet);
      if (info.tankFuel > 0) {
        const d = Math.min(info.tankFuel, rem);
        fleet.fuel = Math.max(0, Math.round((fleet.fuel || 0) - d));
        rem -= d;
      }
    }
    return Math.round(amount) - rem;
  }

  function findNearbyOilerFleets(targetFleet, fleets, maxNm = 45) {
    if (!targetFleet || targetFleet.dockedBaseId) return [];
    return (fleets || []).filter((f) => {
      if (f.id === targetFleet.id || f.dockedBaseId) return false;
      if (f.owner !== targetFleet.owner && !isAlliedFaction(f.owner, targetFleet.owner)) return false;
      if (!(f.ships || []).some((sh) => !sh.sunk)) return false;
      const info = getFleetAvailableOilerFuel(f);
      return info.total > 20 && (info.hasOiler || (info.cargoHeavy + info.cargoDiesel + info.cargoFuel) > 20);
    })
      .map((f) => ({ fleet: f, nm: calcNauticalMiles(targetFleet.lat, targetFleet.lon, f.lat, f.lon), avail: getFleetAvailableOilerFuel(f) }))
      .filter((x) => x.nm <= maxNm)
      .sort((a, b) => a.nm - b.nm);
  }

  // 天候第3段階監査: 荷役・給油の制限は1回量ではなくターン内累計で効かせる
  // （連打で漸近的に満載・満タン化できないようにする）。日付が変われば更新。
  function wxBudgetKey() {
    const d = global.SolomonWeather?.getCurrentDate?.();
    return d ? `${d.year}-${d.month}-${d.day}` : 'nodate';
  }
  function refuelFleetAtSea(oilerFleet, targetFleet, opts = {}) {
    if (!oilerFleet || !targetFleet || oilerFleet.id === targetFleet.id) return { ok: false, reason: '給油対象艦隊が見つかりません。' };
    if (oilerFleet.owner !== targetFleet.owner && !isAlliedFaction(oilerFleet.owner, targetFleet.owner)) {
      return { ok: false, reason: '友軍以外の艦隊には洋上給油できません。' };
    }
    if (oilerFleet.dockedBaseId || targetFleet.dockedBaseId) {
      return { ok: false, reason: '入港中の艦隊は港湾から直接補給してください。' };
    }
    const dist = calcNauticalMiles(oilerFleet.lat, oilerFleet.lon, targetFleet.lat, targetFleet.lon);
    if (dist > 45) return { ok: false, reason: `対象艦隊まで距離${Math.round(dist)}nm離れています（45nm以内に接近してください）。` };

    const needFuel = Math.max(0, Math.round((targetFleet.maxFuel || 1000) - (targetFleet.fuel || 0)));
    if (needFuel <= 0) return { ok: false, reason: `${targetFleet.short}はすでに燃料満タンです。` };

    const avail = getFleetAvailableOilerFuel(oilerFleet);
    if (avail.total <= 10) return { ok: false, reason: `${oilerFleet.short}に洋上給油可能な積載重油・軽油がありません。` };

    // 天候第3段階: 荒天では給油ホースを渡せず中止、中程度では移送量を絞る
    // （台風コブラで給油が中止された骨格）。中止時は燃料を消費しない。
    let midLon = (oilerFleet.lon + targetFleet.lon) / 2;
    if (Math.abs(oilerFleet.lon - targetFleet.lon) > 180) midLon += midLon < 0 ? 180 : -180;
    const wxTransfer = global.SolomonWeather?.getWeatherAt?.(
      (oilerFleet.lat + targetFleet.lat) / 2, midLon);
    const transferMul = Math.max(0.1, Math.min(1, wxTransfer?.transferMul ?? 1));
    if (transferMul < 0.55) {
      return { ok: false, weatherAbort: true, reason: `荒天のため洋上給油を中止しました（${wxTransfer?.label || '荒天'}。波浪が収まるか、暴風域を離れてから再実行してください）。` };
    }
    const budgetKey = opts.budgetKey || wxBudgetKey();
    if (!targetFleet.wxRefuel || targetFleet.wxRefuel.key !== budgetKey
      || !Number.isFinite(targetFleet.wxRefuel.cap) || !Number.isFinite(targetFleet.wxRefuel.used)) {
      // 戦術画面（1時間ターン）では opts.maxTransfer で1時間当たりの移送量を
      // 絞り、budgetKeyをターン単位にして連打で満タン化できないようにする
      const capByWeather = Math.max(1, Math.floor(needFuel * transferMul));
      const cap = Number.isFinite(opts.maxTransfer) && opts.maxTransfer > 0
        ? Math.max(1, Math.min(capByWeather, Math.floor(opts.maxTransfer))) : capByWeather;
      targetFleet.wxRefuel = { key: budgetKey, cap, used: 0 };
    }
    const budgetLeft = Math.max(0, targetFleet.wxRefuel.cap - targetFleet.wxRefuel.used);
    if (budgetLeft <= 0) return { ok: false, weatherAbort: true, reason: `荒天のためこのターンの洋上給油量は上限に達しています（${wxTransfer?.label || '荒天'}。次ターン以降に再実行してください）。` };
    const transferCap = Math.max(1, Math.min(budgetLeft, Math.floor(Math.min(needFuel, avail.total) * transferMul) || 1));
    const transferred = consumeFleetOilerFuel(oilerFleet, transferCap);
    if (transferred <= 0) return { ok: false, reason: '洋上給油できる燃料が不足しています。' };
    targetFleet.wxRefuel.used += transferred;
    targetFleet.fuel = Math.min(targetFleet.maxFuel || 1000, Math.round((targetFleet.fuel || 0) + transferred));
    return {
      ok: true,
      transferred,
      summary: `【洋上ランデブー給油】${oilerFleet.short}が外洋にて${targetFleet.short}へ洋上給油を実施（燃料 +${transferred} → ${Math.round(targetFleet.fuel)}/${targetFleet.maxFuel}${transferMul < 1 ? '。荒天のため移送量を制限' : ''}）。`
    };
  }

  // AI洋上給油（2026-12-26）: 燃料比が撤退・帰港閾値+0.10未満で、
  // 45nm以内に友軍給油艦隊が既にいる場合だけ、その場で給油を受ける。
  // 給油側を呼び寄せたり任務を変えたりはしない。河川艦艇を含む艦隊と
  // 潜航中の艦隊は対象外（給油側も同じ）。1回の移送は最大燃料の25%まで
  // とし、予算キーで同一ターン内の連打を防ぐ。ログは出さない
  // （敵艦隊の正確な燃料値を表示・ログへ漏らさない）。
  function aiRefuelFromNearbyOiler(fleet, fleets, opts = {}) {
    const threshold = Number.isFinite(opts.threshold) ? opts.threshold : 0.42;
    const maxFuel = Math.max(1, fleet?.maxFuel || 1000);
    const ratioBefore = Math.max(0, fleet?.fuel || 0) / maxFuel;
    const none = { ok: false, transferred: 0, ratioBefore, ratioAfter: ratioBefore };
    if (!fleet || fleet.dockedBaseId || fleet.withdrawDest) return none;
    if (ratioBefore >= threshold + 0.10) return none;
    const shipApi = global.SolomonShips;
    const hasRiverine = (f) => (f?.ships || []).some((sh) => !sh.sunk
      && shipApi?.SHIP_CLASSES?.[sh.classKey]?.riverine);
    const submerged = (f) => f?.type === 'SS' && f.subDepth !== 'surface';
    if (hasRiverine(fleet) || submerged(fleet)) return none;
    // プレイヤー所有（自軍でない場合）と任務中（定期航路・侵攻・鼠輸送・
    // 封鎖・撤収）の艦隊からは無断で吸わない（監査2026-12-27）
    const busyOiler = (f) => f.aiInvasionTargetId || f.ratTransport
      || f.aiRiverBlockade || f.aiEvacuation || f.aiRescueTargetId
      || (f.ships || []).some((sh) => sh.pendingConvoyRouteId || sh.pendingDetach);
    const candidates = findNearbyOilerFleets(fleet, fleets, 45)
      .filter((x) => !hasRiverine(x.fleet) && !submerged(x.fleet)
        && !x.fleet.withdrawDest
        && (!busyOiler(x.fleet) || x.fleet.aiRescueTargetId === fleet.id)
        && !(opts.playerSide && x.fleet.owner === opts.playerSide
          && fleet.owner !== opts.playerSide));
    let totalTransferred = 0;
    for (const { fleet: oiler } of candidates) {
      const r = refuelFleetAtSea(oiler, fleet, {
        maxTransfer: Math.ceil(maxFuel * 0.25),
        budgetKey: opts.budgetKey || undefined
      });
      if (r.ok) {
        totalTransferred += r.transferred;
        const ratioAfter = Math.max(0, fleet.fuel || 0) / maxFuel;
        // 小さい給油艦で閾値未回復なら次の候補も試す（予算上限は共通）
        if (ratioAfter >= threshold) {
          return { ok: true, transferred: totalTransferred, ratioBefore, ratioAfter };
        }
        continue;
      }
      if (r.weatherAbort) break; // 荒天中止は他艦隊でも同じ
    }
    if (totalTransferred > 0) {
      return { ok: true, transferred: totalTransferred, ratioBefore,
        ratioAfter: Math.max(0, fleet.fuel || 0) / maxFuel };
    }
    return none;
  }

  // 艦隊内の艦種に応じた重油（heavyOil）・軽油（diesel）の比率を計算
  function getFleetFuelRatio(fleet) {
    const shipApi = global.SolomonShips;
    const alive = (fleet?.ships || []).filter((s) => !s.sunk);
    if (!alive.length) return { heavyOilRatio: 1.0, dieselRatio: 0.0 };
    let dieselShips = 0, coalShare = 0;
    const COAL_MIX={kongo_1935_bb:0.4,tenryu_cl:0.5,kuma_cl:0.4,ninghai_cl:1,yatsen_cl:1,yingswei_cl:1,haiyung_cl:1,haichi_cl:1};
    alive.forEach((sh) => {
      const role = shipApi?.SHIP_CLASSES?.[sh.classKey]?.role || 'DD';
      if (['SS', 'PB', 'APD'].includes(role)) dieselShips++;
      coalShare += COAL_MIX[sh.classKey] || 0;
    });
    const dieselRatio = Number((dieselShips / alive.length).toFixed(2));
    const coalRatio = Number(Math.min(1, coalShare / alive.length).toFixed(2));
    return { heavyOilRatio: Number(Math.max(0, 1 - dieselRatio - coalRatio).toFixed(2)), dieselRatio, coalRatio };
  }

  function loadCargoAndTroopsToFleet(fleet, base, cargoReq = null, troopIds = []) {
    if (!fleet || !base || (fleet.owner !== base.owner && !isAlliedFaction(fleet.owner, base.owner))) return { ok: false, reason: '積載可能な自軍・同盟軍拠点がありません。' };
    const dockChk = canFleetDock(fleet, base);
    if (!dockChk.ok) return { ok: false, reason: dockChk.reason };
    if (fleet.dockedBaseId && fleet.dockedBaseId !== base.id) return { ok: false, reason: '別の泊地に入港中のため積載できません。' };
    if (!fleet.dockedBaseId && calcNauticalMiles(fleet.lat, fleet.lon, base.lat, base.lon) > 30) return { ok: false, reason: '拠点の泊地圏内に接岸していません。' };

    const cap = getFleetCargoCapacity(fleet);
    if (!fleet.cargoLoad) fleet.cargoLoad = {};
    if (!Array.isArray(fleet.troopLoad)) fleet.troopLoad = [];

    let curSupply = getFleetUsedCargoWeight(fleet);
    // 天候第3段階: 荒天港では荷役が細り、1回の積載量が港湾機能倍率で絞られる
    const wxPort = global.SolomonWeather?.getWeatherAt?.(base.lat, base.lon);
    const portMul = Math.max(0.1, Math.min(1, wxPort?.portMul ?? 1));
    // 港湾・補給の個性も荷役予算へ含める。制限の理由表示は天候と個性の
    // 合成倍率で判定し、個性だけが細らせる港で「備蓄不足」と誤表示しない
    const effPortMul = Math.round(portMul * getBasePortTrait(base).throughputMul * 1000) / 1000;
    const budgetKey = `${wxBudgetKey()}|${base.id}`;
    if (!fleet.wxPortLoad || fleet.wxPortLoad.key !== budgetKey) {
      fleet.wxPortLoad = { key: budgetKey,
        cap: Math.floor(Math.max(0, cap.maxSupply - curSupply) * effPortMul), used: 0,
        troopCap: Math.floor(Math.max(0, cap.maxTroops) * effPortMul), troopUsed: 0 };
    }
    let portBudget = Math.max(0, fleet.wxPortLoad.cap - fleet.wxPortLoad.used);
    const loadedSummary = [];
    let requestedTotal = 0, loadedTotal = 0;
    const resDefs = is12ResourceBase(base) ? getAllResourceTypes() : SUPPLY_TYPES;
    if (cargoReq && typeof cargoReq === 'object') {
      resDefs.forEach((t) => {
        const key = t.key, label = t.short || t.label;
        const req = Math.max(0, Math.round(cargoReq[key] || 0)); if (req <= 0) return;
        requestedTotal += req;
        const take = Math.min(req, base[key] || 0, Math.max(0, cap.maxSupply - curSupply), portBudget);
        if (take > 0) {
          base[key] -= take;
          fleet.cargoLoad[key] = (fleet.cargoLoad[key] || 0) + take;
          curSupply += take;
          portBudget -= take;
          fleet.wxPortLoad.used += take; loadedTotal += take;
          loadedSummary.push(`${label}+${take}`);
        }
      });
      syncBaseFuelTotal(base);
    }
    if (Array.isArray(troopIds) && troopIds.length && Array.isArray(base.groundUnits)) {
      let curMen = fleet.troopLoad.reduce((a, u) => a + (u.manpower || 0), 0);
      base.groundUnits = base.groundUnits.filter((u) => {
        if (!troopIds.includes(u.id) || u.owner !== fleet.owner || u.marching) return true;
        requestedTotal += (u.manpower || 0);
        const room = Math.min(cap.maxTroops - curMen,
          fleet.wxPortLoad.troopCap - fleet.wxPortLoad.troopUsed);
        if (room <= 0) return true;
        if ((u.manpower || 0) <= room) {
          fleet.troopLoad.push(u); curMen += u.manpower || 0;
          fleet.wxPortLoad.troopUsed += u.manpower || 0; loadedTotal += u.manpower || 0;
          loadedSummary.push(`${u.name}(${u.manpower}名)`);
          return false;
        }
        // 荒天で乗船枠が部隊規模未満なら先遣波として分割乗船させる
        const ratio = room / Math.max(1, u.manpower || 1);
        const part = JSON.parse(JSON.stringify(u));
        part.id = `${u.id}_wxpart_${budgetKey}`;
        part.name = `${u.name}（先遣波）`;
        part.manpower = room;
        Object.entries(part.equipment || {}).forEach(([wk, cnt]) => {
          const mc = Math.floor((cnt || 0) * ratio);
          part.equipment[wk] = mc;
          if (u.equipment) u.equipment[wk] = Math.max(0, (u.equipment[wk] || 0) - mc);
        });
        u.manpower -= room;
        fleet.troopLoad.push(part); curMen += room;
        fleet.wxPortLoad.troopUsed += room; loadedTotal += room;
        loadedSummary.push(`${part.name}(${room}名)`);
        return true;
      });
    }
    if (loadedSummary.length && effPortMul < 1 && loadedTotal < requestedTotal) {
      loadedSummary.push(`荷役制限（天候・港湾機能×${effPortMul}）`);
    }
    if (loadedSummary.length) return { ok: true, summaryText: loadedSummary.join('・'), curSupply, maxSupply: cap.maxSupply };
    const noRoom = curSupply >= cap.maxSupply
      && fleet.troopLoad.reduce((a, u) => a + (u.manpower || 0), 0) >= cap.maxTroops;
    return { ok: false, reason: noRoom
      ? '積載容量上限に達しているため積み込みできませんでした。'
      : (effPortMul < 1 && portBudget <= 0)
        ? `${base.short}のこのターンの荷役量は上限に達しています（天候・港湾機能×${effPortMul}。次ターンを待ってください）。`
        : '拠点備蓄不足のため積み込みできませんでした。' };
  }

  // 15物資拠点の燃料合計（重油+軽油+航燃）。戦略経済モジュールを読まない
  // 戦術画面（index.html）でも使えるよう、ここを正本とする
  function syncBaseFuelTotal(base) {
    if (!base) return;
    if (typeof base.heavyOil === 'number' || typeof base.diesel === 'number' || typeof base.avgas === 'number') {
      base.fuel = Math.max(0, Math.round((base.heavyOil || 0) + (base.diesel || 0) + (base.avgas || 0)));
    }
  }

  function resupplyFleetAtBase(fleet, base, turn = 1, state = null) {
    if (fleet?.withdrawDest) return { ok: false, reason: `${fleet.short}は帰投指令中のため泊地補給できません。` };
    // 条約港停泊では最低限の補給だけ認める（燃料は最大の半分まで・弾薬50%まで。
    // 揚陸艇補充・魚雷補充・蓄電池充電は修理に近いため行わない）
    // 使用権港（進駐先）は通常補給を認める。条約港の最低限補給とは別扱い
    // （2026-12-23判断待ち: 停泊維持・補給判定を使用権港へ統一）。
    const accessPort = Boolean(fleet && base && base.accessOwner === fleet.owner);
    const treaty = Boolean(fleet && base && !accessPort && fleet.owner !== base.owner
      && !isAlliedFaction(fleet.owner, base.owner) && canFleetTreatyDock(state, fleet, base));
    if (!fleet || !base || (!treaty && !accessPort && fleet.owner !== base.owner && !isAlliedFaction(fleet.owner, base.owner))) return { ok: false, reason: '補給可能な自軍・同盟軍拠点がありません。' };
    const dockChk = canFleetDock(fleet, base);
    if (!dockChk.ok) return { ok: false, reason: dockChk.reason };
    if (!fleet.dockedBaseId && calcNauticalMiles(fleet.lat, fleet.lon, base.lat, base.lon) > 30) return { ok: false, reason: '拠点の泊地圏内に接岸していません。' };
    if (fleet.portOpDoneTurn === turn) return { ok: false, reason: 'このターンはすでに泊地・砲撃作戦を実施済みです（次ターン再実行可）。' };
    const aliveShips = (fleet.ships || []).filter((s) => !s.sunk);
    if (!aliveShips.length) return { ok: false, reason: '艦隊に艦艇が存在しません。' };

    const shipApi = global.SolomonShips, isSub = fleet.type === 'SS', isMidget = isSub && aliveShips.every((sh) => shipApi?.SHIP_CLASSES[sh.classKey]?.isMidget);
    const hasProvisionShip = aliveShips.some((sh) => shipApi?.SHIP_CLASSES[sh.classKey]?.role === 'AF');
    const provisionMul = hasProvisionShip ? 0.72 : 1.0;
    // torpCount未定義級の上限は初期搭載12本（createShip既定）と一致させる
    // （0扱いだと補給で魚雷が0本に潰れ、二度と補充できなくなる）。
    const needTorps = !treaty && isSub ? aliveShips.reduce((a, sh) => { const maxT = shipApi?.SHIP_CLASSES[sh.classKey]?.torpCount ?? 12; return a + Math.max(0, maxT - (sh.torpCount ?? maxT)); }, 0) : 0;
    const lostCraftTotal = !treaty && !isSub ? aliveShips.reduce((a, sh) => a + (sh.landingCraftLost || 0), 0) : 0;
    const curAmmoPct = fleet.ammoPct ?? 100, curWaterPct = fleet.waterPct ?? 100, curBat = treaty ? 100 : (fleet.batteryPct ?? 100);
    const fuelCap = treaty ? Math.floor((fleet.maxFuel || 1000) / 2) : (fleet.maxFuel || 1000);
    const ammoCapPct = treaty ? 50 : 100;
    const needFuel = Math.max(0, Math.ceil(fuelCap - (fleet.fuel || 0)));
    const needAmmo = (curAmmoPct < ammoCapPct || needTorps > 0) ? Math.max(1, Math.ceil(((ammoCapPct - curAmmoPct) / 100) * aliveShips.length * (isMidget ? 4 : 22) + needTorps * 2)) : 0;
    const needWater = isMidget ? 0 : (curWaterPct < 100 ? Math.max(1, Math.ceil(((100 - curWaterPct) / 100) * aliveShips.length * 16 * provisionMul)) : 0);
    const needFood = isMidget ? 2 : Math.max(3, Math.round(aliveShips.length * 4 * provisionMul));
    if (!needFuel && !needAmmo && !needWater && lostCraftTotal <= 0 && (!isSub || curBat >= 100)) return { ok: false, reason: `${fleet.short}はすでに燃料・弾薬・缶水・舟艇ともに満タンです。` };

    // 天候第3段階: 荒天港では補給作業が細る（満タン化は次ターン以降へ）。
    // 港湾・補給の個性は荷役能力として荒天の細りを和らげるが、必要量を
    // 超えて在庫を引かないよう上限1で丸める。
    const wxPort = global.SolomonWeather?.getWeatherAt?.(base.lat, base.lon);
    const portMul = Math.round(Math.max(0.1, Math.min(1, (wxPort?.portMul ?? 1) * getBasePortTrait(base).throughputMul)) * 1000) / 1000;
    let gotFuel = 0;
    if (is12ResourceBase(base)) {
      const { heavyOilRatio, coalRatio } = getFleetFuelRatio(fleet);
      const wantCoal = Math.round(needFuel * portMul * (coalRatio || 0));
      const wantHeavy = Math.round(needFuel * portMul * heavyOilRatio), wantDiesel = Math.max(0, Math.round(needFuel * portMul) - wantHeavy - wantCoal);
      const takeHeavy = Math.min(base.heavyOil || 0, wantHeavy), takeDiesel = Math.min(base.diesel || 0, wantDiesel), takeCoal = Math.min(base.coal || 0, wantCoal);
      base.heavyOil = Math.max(0, (base.heavyOil || 0) - takeHeavy);
      base.diesel = Math.max(0, (base.diesel || 0) - takeDiesel);
      base.coal = Math.max(0, (base.coal || 0) - takeCoal);
      gotFuel = takeHeavy + takeDiesel + takeCoal;
      syncBaseFuelTotal(base);
    } else {
      gotFuel = Math.min(base.fuel || 0, Math.round(needFuel * portMul));
      base.fuel -= gotFuel;
    }

    const atLeast1 = (need, stock) => need > 0 && stock > 0
      ? Math.min(stock, Math.max(1, Math.round(need * portMul))) : 0;
    const gotAmmo = atLeast1(needAmmo, base.ammo || 0);
    const gotWater = atLeast1(needWater, base.water || 0);
    const gotFood = atLeast1(needFood, base.food || 0);
    if (!gotFuel && !gotAmmo && !gotWater && !gotFood && lostCraftTotal <= 0 && (!isSub || curBat >= 100)) {
      // 燃料は品目別丸めで0になることがあるため、備蓄有無で理由を切り分ける
      const hasStock = (base.fuel || 0) > 0 || (base.heavyOil || 0) > 0 || (base.diesel || 0) > 0
        || (base.ammo || 0) > 0 || (base.water || 0) > 0 || (base.food || 0) > 0;
      return { ok: false, reason: hasStock
        ? `${base.short}での補給作業が進みませんでした（天候・港湾機能×${portMul}。次ターン以降に再実行してください）。`
        : `${base.short}に補給可能な重油/軽油・弾薬・真水の備蓄がありません。` };
    }

    base.ammo -= gotAmmo; base.water -= gotWater; base.food -= gotFood;
    fleet.fuel = Math.min(fleet.maxFuel, Math.round((fleet.fuel || 0) + gotFuel));
    if (needAmmo > 0) {
      fleet.ammoPct = gotAmmo >= needAmmo ? ammoCapPct : Math.min(ammoCapPct, Math.round(curAmmoPct + (ammoCapPct - curAmmoPct) * (gotAmmo / needAmmo)));
      if (isSub && gotAmmo > 0) aliveShips.forEach((sh) => { const maxT = shipApi?.SHIP_CLASSES[sh.classKey]?.torpCount ?? 12; sh.torpCount = gotAmmo >= needAmmo ? maxT : Math.min(maxT, (sh.torpCount ?? 0) + Math.ceil((maxT - (sh.torpCount ?? 0)) * (gotAmmo / needAmmo))); });
    }
    let restoredCraft = 0;
    if (!treaty && !isSub && (base.portLv || 0) > 0) aliveShips.forEach((sh) => {
      const back = Math.ceil((sh.landingCraftLost || 0) * portMul);
      sh.landingCraftLost = Math.max(0, (sh.landingCraftLost || 0) - back);
      restoredCraft += back;
    });
    if (!treaty && isSub) fleet.batteryPct = Math.min(100, Math.round(curBat + (100 - curBat) * portMul));
    if (needWater > 0) fleet.waterPct = gotWater >= needWater ? 100 : Math.min(100, Math.round(curWaterPct + (100 - curWaterPct) * (gotWater / needWater)));
    fleet.portOpDoneTurn = turn;
    return { ok: true, treaty, gotFuel, gotAmmo, gotWater, gotFood, portMul, restoredCraft };
  }

  function unloadFleetCargoToBase(fleet, base, turn = 1, state = null) {
    if (fleet?.withdrawDest) return { ok: false, reason: `${fleet.short}は帰投指令中のため揚陸できません。` };
    if (!fleet || !base || (fleet.owner !== base.owner && base.accessOwner !== fleet.owner && !isAlliedFaction(fleet.owner, base.owner))) return { ok: false, reason: '揚陸可能な自軍・同盟軍拠点がありません。' };
    // 友好河川港への荷下ろしも結氷期は止める（敵港揚陸と物理的整合。
    // 状態が渡らない旧呼び出しでは月が分からないため判定しない）
    if (state && riverPortFrozen(state, base)) return { ok: false, frozen: true, reason: riverFrozenReason(base) };
    // 自軍・同盟の河川港への荷下ろしは積載と対になる基本操作として可
    // （敵河川港への強襲上陸不可とは別。2026-12-23監査: canLand=false一律拒否で
    // 重慶等へ入港しても降ろせなかった）。遡航区分超過艦は泊地圏からも降ろせない。
    if ((base.canLand === false && !base.riverPort) || base.isPort === false) return { ok: false, reason: `${base.short}は内陸拠点のため海上から直接揚陸できません（隣接する上陸拠点から陸路輸送してください）。` };
    if (base.riverPort) { const dockChk = canFleetDock(fleet, base); if (!dockChk.ok) return { ok: false, reason: dockChk.reason }; }
    if (fleet.portOpDoneTurn === turn) return { ok: false, reason: 'このターンはすでに泊地・砲撃作戦を実施済みです（次ターン再実行可）。' };
    const load = fleet.cargoLoad, troops = Array.isArray(fleet.troopLoad) ? fleet.troopLoad : [];
    const eqAir = fleet.equipmentCargo?.aircraft || {}, eqWp = fleet.equipmentCargo?.weapons || {};
    const resKeys = Array.from(new Set([...getAllResourceTypes().map((r) => r.key), ...SUPPLY_TYPES.map((s) => s.key)]));
    const totalSupply = load ? resKeys.reduce((a, k) => a + (load[k] || 0), 0) : 0;
    const totalEqAir = Object.values(eqAir).reduce((a, c) => a + (c || 0), 0);
    const totalEqWp = Object.values(eqWp).reduce((a, c) => a + (c || 0), 0);
    if (totalSupply <= 0 && !troops.length && totalEqAir <= 0 && totalEqWp <= 0) return { ok: false, reason: '積載物資・揚陸部隊・輸送機材がありません。' };

    const maxStock = getBaseMaxStock(base), sum = global.SolomonShips?.summarizeFleetShips(fleet);
    const assaultLiftMul = sum?.hasAssaultShip ? 1.35 : 1.0;
    // 天候第3段階: 友好港への荷下ろしも荒天で細る（強襲上陸の受入はlandingMul側）
    const wxPortUnload = global.SolomonWeather?.getWeatherAt?.(base.lat, base.lon);
    const portMulUnload = Math.max(0.1, Math.min(1, wxPortUnload?.portMul ?? 1));
    let remCap = Math.max(10, Math.round((fleet.type === 'SS' ? Math.max(35, (sum?.totalCargo || 2) * 14) : Math.max(60, Math.round((sum?.totalCargo || 10) * 18 * ((base.portLv || 0) > 0 ? (1 + base.portLv * 0.25) : 0.75) * assaultLiftMul))) * portMulUnload * getBasePortTrait(base).throughputMul));
    const unloaded = {};
    if (load) resKeys.forEach((key) => {
      if (remCap <= 0 || !(load[key] > 0)) return;
      const dstKey = (key === 'fuel' && is12ResourceBase(base)) ? 'heavyOil' : key;
      const take = Math.min(load[key], remCap, Math.max(0, capOf(maxStock, dstKey) - (base[dstKey] || 0)));
      if (take > 0) { load[key] -= take; base[dstKey] = (base[dstKey] || 0) + take; unloaded[dstKey] = (unloaded[dstKey] || 0) + take; remCap -= take; }
    });
    syncBaseFuelTotal(base);

    const landedUnitNames = [];
    if (troops.length) {
      if (!base.groundUnits) base.groundUnits = [];
      // 港湾設備の乏しい拠点（港湾Lv1以下）では友軍揚陸でも浜辺処理能力が上限になる。
      // 大港湾では接岸揚陸として全軍を降ろせる。ただし河川港は港Lvに
      // よらず受入量（港Lv×150名/ターン）の共有上限を適用し、使用量を
      // 記録する（占領同ターンの無制限増援で上限を迂回させない。監査）。
      let liftCap = Infinity;
      if ((base.riverPort || (base.portLv || 0) <= 1)
        && global.SolomonShips?.computeLandingLift) {
        liftCap = global.SolomonShips.computeLandingLift(fleet, base, null, turn).maxLiftMen;
      }
      const liftCapBefore = liftCap;
      const remainingTroops = [];
      troops.splice(0, troops.length).forEach((u) => {
        if (liftCap <= 0) { remainingTroops.push(u); return; }
        if ((u.manpower || 0) <= liftCap) {
          liftCap -= (u.manpower || 0);
          base.groundUnits.push(u); landedUnitNames.push(u.name);
        } else {
          const boardingMen = liftCap; liftCap = 0;
          const totalBefore = u.manpower;
          u.manpower -= boardingMen; remainingTroops.push(u);
          const splitEq = {};
          Object.entries(u.equipment || {}).forEach(([wk, cnt]) => {
            const mc = Math.floor(cnt * (boardingMen / Math.max(1, totalBefore)));
            if (mc > 0) { splitEq[wk] = mc; u.equipment[wk] -= mc; }
          });
          base.groundUnits.push({
            id: `${u.id}_ech_${turn}_port`, name: `${u.name}(先遣波)`, owner: u.owner, category: u.category,
            manpower: boardingMen, orgPct: u.orgPct ?? 100, equipment: splitEq
          });
          landedUnitNames.push(`${u.name}先遣波(${boardingMen}名)`);
        }
      });
      fleet.troopLoad = remainingTroops.length ? remainingTroops : null;
      if (base.riverPort && Number.isFinite(liftCapBefore)) {
        const landedMen = Math.max(0, liftCapBefore - Math.max(0, liftCap));
        if (landedMen > 0) {
          const active = base.landingThroughputUsedTurn === turn
            || (base.landingThroughputWindowEndTurn
              && turn <= base.landingThroughputWindowEndTurn
              && (base.landingThroughputUsedTurn || 0) <= turn);
          if (!active) {
            base.landingThroughputUsedTurn = turn;
            base.landingThroughputUsedMen = 0;
            base.landingThroughputUsedSupply = 0;
            delete base.landingThroughputWindowEndTurn;
          } else base.landingThroughputUsedTurn = turn;
          base.landingThroughputUsedMen = (base.landingThroughputUsedMen || 0) + landedMen;
        }
      }
    }

    const eqSummary = [];
    const airApi = global.SolomonAircraft, groundApi = getGroundApi();
    if (totalEqAir > 0) {
      airApi?.initBaseAirUnits?.(base);
      const airCap = global.SolomonStrategicStockpile?.effectiveAirCap?.(base) ?? ((base.airbaseLv || 0) * (base.airType === 'airfield' ? 24 : base.airType === 'seaplane' ? 12 : 0));
      Object.entries(eqAir).forEach(([ak, cnt]) => {
        if (cnt <= 0) return;
        const sp = airApi?.AIRCRAFT_TYPES?.[ak];
        if (!['airfield', 'seaplane'].includes(base.airType) || airCap <= 0 || (base.airType === 'seaplane' && !sp?.isSeaplane)) return;
        const curAir = baseAirHeldCount(base); // 修理中機も収容上限に数える（監査2026-12-27）
        const take = Math.min(cnt, Math.max(0, airCap - curAir), Math.floor(remCap / 8));
        if (take > 0) { remCap -= take * 8; base.airUnits[ak] = (base.airUnits[ak] || 0) + take; eqAir[ak] -= take; if (eqAir[ak] <= 0) delete eqAir[ak]; eqSummary.push(`${sp?.short || ak}+${take}機`); }
      });
    }
    if (totalEqWp > 0) {
      if (!Array.isArray(base.groundUnits)) base.groundUnits = [];
      let gUnit = base.groundUnits.find((u) => (u.owner === fleet.owner || isAlliedFaction(u.owner, fleet.owner)) && !u.marching);
      if (!gUnit) { const drawn = global.SolomonHistorical?.drawManpower ? global.SolomonHistorical.drawManpower(null, base.owner, 600) : 600; gUnit = { id: `${base.id}_garrison_${Date.now()}`, name: `${base.short}守備隊`, owner: base.owner, category: 'infantry', manpower: Math.max(50, drawn), orgPct: 100, equipment: {}, initialGarrison: false }; base.groundUnits.push(gUnit); }
      if (!gUnit.equipment) gUnit.equipment = {};
      Object.entries(eqWp).forEach(([wk, cnt]) => {
        const take = Math.min(cnt || 0, Math.floor(remCap / 5));
        if (take > 0) { remCap -= take * 5; gUnit.equipment[wk] = (gUnit.equipment[wk] || 0) + take;
          eqWp[wk] -= take; if (eqWp[wk] <= 0) delete eqWp[wk];
          eqSummary.push(`${groundApi?.GROUND_WEAPON_TYPES?.[wk]?.name || wk}+${take}`); }
      });
    }

    const summaryText = [
      ...Object.entries(unloaded).filter(([, v]) => v > 0).map(([k, v]) => `${getResourceLabel(k)}+${v}`),
      ...(landedUnitNames.length ? [`部隊揚陸(${landedUnitNames.join('・')})`] : []),
      ...eqSummary
    ].join('・');
    if (!summaryText) return { ok: false, reason: `${base.short}の備蓄庫または飛行場収容枠が満杯（または対応施設なし）のため揚陸できません。` };
    fleet.portOpDoneTurn = turn;
    return { ok: true, unloaded, landedUnitNames, summaryText, leftTotal: getFleetUsedCargoWeight(fleet) };
  }

  // === 鼠輸送の明示操作形（2026-12-24 封鎖第3段階） ===
  // 高速艦（駆逐艦・護衛駆逐艦・高速輸送艦・軽巡・潜水艦）が、封鎖で
  // 補給到達率の落ちた自軍・同盟拠点へ弾薬・糧食を少量運び、揚陸後に
  // 積出港へ帰投する明示任務。物理航行は止めず、接触と戦闘で裁かれる。
  // 定期輸送・前線補給の抽象配分とは別に、実艦隊の燃料と危険を払う形。
  const RAT_TRANSPORT_BALANCE = {
    maxRate: 0.85, maxDistNm: 1200, perShipSupply: 45, perSubSupply: 30,
    homeReserve: 100, timeoutTurns: 30
  };
  function ratTransportShips(fleet) {
    const shipApi = global.SolomonShips;
    return (fleet?.ships || []).filter((sh) => {
      if (!sh || sh.sunk || sh.repairJob || sh.refitJob) return false;
      const sc = shipApi?.SHIP_CLASSES?.[sh.classKey];
      if (!sc || sc.riverine) return false;
      if (sc.role === 'SS') return true;
      return ['DD', 'DE', 'APD', 'CL'].includes(sc.role) && (sc.cruiseKt || 0) >= 17;
    });
  }
  // 艦隊側前提（宛先に依らない条件）は候補判定でも先に共通判定する。
  // 適格でない艦隊には候補ゼロ理由を出さない（UI側でも eligibleFleet で絞る）。
  function ratTransportFleetPrereq(state, fleet) {
    const fail = (reasonCode, reason) => ({ ok: false, reasonCode, reason });
    if (!state || !fleet) return fail('no_fleet', '艦隊が見つかりません。');
    if (fleet.ratTransport) return fail('already_rat_transport', '既に鼠輸送任務中です。');
    if (fleet.aiInvasionTargetId || fleet.aiRiverBlockade || fleet.aiEvacuation || fleet.withdrawDest) return fail('busy_operation', '侵攻・封鎖・撤収作戦中の艦隊は鼠輸送に出せません。');
    if ((fleet.fuel || 0) < (fleet.maxFuel || 1000) * 0.35) return fail('low_fuel', '燃料が不足しています（最大燃料の35%以上が必要です）。先に補給してください。');
    if (Object.values(fleet.cargoLoad || {}).some((v) => (v || 0) > 0)
      || Object.values(fleet.equipmentCargo?.aircraft || {}).some((v) => (v || 0) > 0)
      || Object.values(fleet.equipmentCargo?.weapons || {}).some((v) => (v || 0) > 0)) {
      return fail('cargo_loaded', '既に物資・機材を積載中の艦隊は鼠輸送に出せません。先に揚陸してください。');
    }
    if ((state.autoConvoys || []).some((ac) => ac.fleetId === fleet.id && (ac.active || ac.suspended))) {
      return fail('convoy_route', '定期輸送航路の船団は鼠輸送に出せません。先に航路を閉じてください。');
    }
    const home = (state.bases || []).find((b) => b.id === fleet.dockedBaseId);
    if (!home || (home.owner !== fleet.owner && !isAlliedFaction(home.owner, fleet.owner))) {
      return fail('not_docked_friendly', '自軍・同盟軍の港に入港した状態で鼠輸送を開始してください。');
    }
    const alive = (fleet.ships || []).filter((sh) => !sh.sunk);
    const eligible = ratTransportShips(fleet);
    if (!alive.length || eligible.length !== alive.length) {
      return fail('ineligible_ships', '鼠輸送は駆逐艦・護衛駆逐艦・高速輸送艦・軽巡・潜水艦だけの高速艦隊で実施できます。');
    }
    if ((fleet.troopLoad || []).some((u) => (u.manpower || 0) > 0)) {
      return fail('troops_loaded', '部隊を積載中の艦隊は鼠輸送に出せません。先に揚陸してください。');
    }
    if (riverPortFrozen(state, home)) {
      return fail('home_frozen', riverFrozenReason(home));
    }
    return { ok: true, home, eligible };
  }
  function ratTransportQuote(state, fleet, targetId, opts = {}) {
    const fail = (reasonCode, reason) => ({ ok: false, reasonCode, reason });
    const prereq = ratTransportFleetPrereq(state, fleet);
    if (!prereq.ok) return prereq;
    const { home, eligible } = prereq;
    const target = (state.bases || []).find((b) => b.id === targetId);
    if (!target || target.id === home.id) return fail('target_not_found', '鼠輸送の宛先拠点が見つかりません。');
    if (target.owner !== fleet.owner && !isAlliedFaction(target.owner, fleet.owner)) {
      return fail('target_not_friendly', '鼠輸送の宛先は自軍・同盟軍の拠点に限ります。');
    }
    if ((target.portLv || 0) < 1 || target.isPort === false
      || (target.canLand === false && !target.riverPort)) {
      return fail('target_not_port', `${target.short}は海上から揚陸できる港ではありません。`);
    }
    if (target.riverPort && !canFleetDock(fleet, target).ok) {
      return fail('river_dock', canFleetDock(fleet, target).reason);
    }
    if (riverPortFrozen(state, target)) {
      return fail('target_frozen', riverFrozenReason(target));
    }
    const distNm = calcNauticalMiles(home.lat, home.lon, target.lat, target.lon);
    if (distNm > RAT_TRANSPORT_BALANCE.maxDistNm) {
      return fail('out_of_range', `鼠輸送の航続範囲（約${RAT_TRANSPORT_BALANCE.maxDistNm}nm）を超えています（約${Math.round(distNm)}nm）。中継港から出してください。`);
    }
    // 受け渡し到達率は [0,1] の有限値だけを信頼する。範囲外・null opts は
    // 再計算へ倒す（負値で到達率十分な宛先への鼠輸送を通さない）
    const handedRate = opts?.arrivalRate;
    const rate = Number.isFinite(handedRate) && handedRate >= 0 && handedRate <= 1
      ? handedRate
      : global.SolomonHistorical?.supplyArrivalRate?.(state, fleet.owner, target.id);
    if (!Number.isFinite(rate)) return fail('arrival_unknown', '宛先の補給到達率を確認できませんでした。');
    if (rate >= RAT_TRANSPORT_BALANCE.maxRate) {
      return fail('arrival_sufficient', `${target.short}への補給到達率は十分で、鼠輸送の必要がありません（定期輸送・前線補給で足ります）。`);
    }
    const cap = getFleetCargoCapacity(fleet);
    const room = Math.max(0, cap.maxSupply - getFleetUsedCargoWeight(fleet));
    const shipCap = eligible.reduce((a, sh) => a + (global.SolomonShips?.SHIP_CLASSES?.[sh.classKey]?.role === 'SS'
      ? RAT_TRANSPORT_BALANCE.perSubSupply : RAT_TRANSPORT_BALANCE.perShipSupply), 0);
    // 積載港の荒天荷役上限と宛先の揚陸上限も見積もりに含める
    // （見積もり全量が積めない・降ろせない常態化を防ぐ。2026-12-24監査）
    const homePortMul = Math.max(0.1, Math.min(1,
      global.SolomonWeather?.getWeatherAt?.(home.lat, home.lon)?.portMul ?? 1));
    const loadCap = Math.floor(room * homePortMul * getBasePortTrait(home).throughputMul);
    const sumShips = global.SolomonShips?.summarizeFleetShips?.(fleet);
    const targetPortMul = Math.max(0.1, Math.min(1,
      global.SolomonWeather?.getWeatherAt?.(target.lat, target.lon)?.portMul ?? 1));
    const unloadCap = Math.max(10, Math.round((fleet.type === 'SS'
      ? Math.max(35, (sumShips?.totalCargo || 2) * 14)
      : Math.max(60, Math.round((sumShips?.totalCargo || 10) * 18
        * ((target.portLv || 0) > 0 ? (1 + target.portLv * 0.25) : 0.75)
        * (sumShips?.hasAssaultShip ? 1.35 : 1.0)))) * targetPortMul * getBasePortTrait(target).throughputMul));
    const totalCap = Math.min(room, shipCap, loadCap, unloadCap);
    if (totalCap < 20) return fail('capacity_insufficient', '鼠輸送で運べる積載余力が不足しています。');
    // 宛先の不足が大きい品目を優先し、積出港の備蓄下限は残す
    const needAmmo = Math.max(0, 400 - (target.ammo || 0));
    const needFood = Math.max(0, 400 - (target.food || 0));
    const needTotal = needAmmo + needFood;
    let ammo = needTotal > 0 ? Math.round(totalCap * needAmmo / needTotal) : Math.round(totalCap / 2);
    ammo = Math.min(ammo, Math.max(0, (home.ammo || 0) - RAT_TRANSPORT_BALANCE.homeReserve));
    let food = Math.min(totalCap - ammo, Math.max(0, (home.food || 0) - RAT_TRANSPORT_BALANCE.homeReserve));
    if (ammo + food < totalCap) {
      ammo = Math.min(totalCap - food, Math.max(0, (home.ammo || 0) - RAT_TRANSPORT_BALANCE.homeReserve));
    }
    if (ammo + food < 20) return fail('home_stock_insufficient', `${home.short}の弾薬・糧食備蓄が鼠輸送に回せるほどありません。`);
    return { ok: true, home, target, distNm: Math.round(distNm), rate,
      cargo: { ammo, food }, total: ammo + food, shipCount: eligible.length };
  }
  // 候補ゼロ理由: 宛先集計は自軍・同盟港のみ（敵港名・敵到達率を理由へ入れない）。
  // 優先順位は 需要港があるのに出せない理由 ＞ 需要港が圏外 ＞ 圏内友好港は到達率十分で不要。
  function ratTransportCandidateInfo(state, fleet) {
    const prereq = ratTransportFleetPrereq(state, fleet);
    if (!prereq.ok) {
      return { candidates: [], totalCandidates: 0, eligibleFleet: false,
        zeroReason: { code: prereq.reasonCode, text: prereq.reason } };
    }
    const { home } = prereq;
    const arrival = global.SolomonHistorical?.seaSupplyArrival?.(state, fleet.owner);
    const friendlyPorts = (state.bases || [])
      .filter((b) => b.id !== home.id
        && (b.owner === fleet.owner || isAlliedFaction(b.owner, fleet.owner))
        && (b.portLv || 0) >= 1 && b.isPort !== false
        && !(b.canLand === false && !b.riverPort))
      .map((b) => ({ base: b,
        distNm: calcNauticalMiles(home.lat, home.lon, b.lat, b.lon),
        rate: arrival?.byBase?.[b.id]?.rate ?? 1 }));
    const evaluated = friendlyPorts
      .filter((x) => x.distNm <= RAT_TRANSPORT_BALANCE.maxDistNm)
      .map((x) => ({ ...x, quote: ratTransportQuote(state, fleet, x.base.id,
        { arrivalRate: x.rate }) }));
    const candidates = evaluated.filter((x) => x.quote.ok)
      .map((x) => ({ base: x.base, quote: x.quote }))
      .sort((a, b) => (a.quote.rate - b.quote.rate) || (a.quote.distNm - b.quote.distNm));
    if (candidates.length) {
      return { candidates, totalCandidates: candidates.length, eligibleFleet: true, zeroReason: null };
    }
    const demandInRange = evaluated.filter((x) => x.rate < RAT_TRANSPORT_BALANCE.maxRate)
      .sort((a, b) => (a.rate - b.rate) || (a.distNm - b.distNm));
    if (demandInRange.length) {
      const x = demandInRange[0];
      return { candidates, totalCandidates: 0, eligibleFleet: true,
        zeroReason: { code: 'demand_blocked', reasonCode: x.quote.reasonCode,
          targetId: x.base.id, targetShort: x.base.short, rate: x.rate,
          distNm: Math.round(x.distNm),
          text: `${x.base.short}は補給到達率${Math.round(x.rate * 100)}%で需要がありますが、${x.quote.reason}` } };
    }
    const demandOutRange = friendlyPorts
      .filter((x) => x.rate < RAT_TRANSPORT_BALANCE.maxRate
        && x.distNm > RAT_TRANSPORT_BALANCE.maxDistNm)
      .sort((a, b) => a.distNm - b.distNm);
    if (demandOutRange.length) {
      const x = demandOutRange[0];
      return { candidates, totalCandidates: 0, eligibleFleet: true,
        zeroReason: { code: 'demand_out_of_range',
          targetId: x.base.id, targetShort: x.base.short, rate: x.rate,
          distNm: Math.round(x.distNm),
          text: `需要のある最寄りの自軍・同盟港${x.base.short}まで約${Math.round(x.distNm)}nmで、鼠輸送の航続範囲（約${RAT_TRANSPORT_BALANCE.maxDistNm}nm）を超えています。中継港から出してください。` } };
    }
    const demandNotPort = (state.bases || [])
      .filter((b) => b.id !== home.id
        && (b.owner === fleet.owner || isAlliedFaction(b.owner, fleet.owner))
        && !((b.portLv || 0) >= 1 && b.isPort !== false && !(b.canLand === false && !b.riverPort))
        && ((b.groundUnits || []).some((u) => u && !u.marching && (u.manpower || 0) > 0)
          || Object.values(b.airUnits || {}).some((v) => (Number(v) || 0) > 0)))
      .map((b) => ({ base: b, distNm: calcNauticalMiles(home.lat, home.lon, b.lat, b.lon),
        rate: arrival?.byBase?.[b.id]?.rate ?? 1 }))
      .filter((x) => x.distNm <= RAT_TRANSPORT_BALANCE.maxDistNm
        && x.rate < RAT_TRANSPORT_BALANCE.maxRate)
      .sort((a, b) => (a.rate - b.rate) || (a.distNm - b.distNm));
    if (demandNotPort.length) {
      const x = demandNotPort[0];
      return { candidates, totalCandidates: 0, eligibleFleet: true,
        zeroReason: { code: 'demand_not_port', targetId: x.base.id,
          targetShort: x.base.short, rate: x.rate, distNm: Math.round(x.distNm),
          text: `${x.base.short}は補給到達率${Math.round(x.rate * 100)}%で需要がありますが、鼠輸送で直接補給できる港ではありません。近くの友好港へ運んでください。` } };
    }
    if (evaluated.length) {
      return { candidates, totalCandidates: 0, eligibleFleet: true,
        zeroReason: { code: 'no_demand_in_range',
          text: '圏内の自軍・同盟港は補給到達率が十分で、鼠輸送の必要がありません。' } };
    }
    return { candidates, totalCandidates: 0, eligibleFleet: true,
      zeroReason: { code: 'no_friendly_port_in_range',
        text: '圏内に自軍・同盟港がありません。' } };
  }
  function ratTransportCandidates(state, fleet) {
    return ratTransportCandidateInfo(state, fleet).candidates;
  }
  // opts.arrivalRate は呼び出し側が同一状態で判定済みの宛先到達率
  // （AI鼠輸送の候補判定）。渡された場合は到達率の再計算だけを省き、
  // 艦隊・宛先・積載などの前提は見積もり側で従来どおり再確認する。
  function startRatTransport(state, fleet, targetId, opts = {}) {
    const quote = ratTransportQuote(state, fleet, targetId, opts);
    if (!quote.ok) return quote;
    const beforeCargo = { ...(fleet.cargoLoad || {}) };
    const loaded = loadCargoAndTroopsToFleet(fleet, quote.home, quote.cargo, []);
    if (!loaded.ok) return { ok: false, reason: loaded.reason };
    const actualCargo = {
      ammo: Math.max(0, (fleet.cargoLoad?.ammo || 0) - (beforeCargo.ammo || 0)),
      food: Math.max(0, (fleet.cargoLoad?.food || 0) - (beforeCargo.food || 0))
    };
    if (actualCargo.ammo + actualCargo.food < 20) {
      // 実積載が僅少なら積出港へ戻して中止する
      quote.home.ammo = (quote.home.ammo || 0) + actualCargo.ammo;
      quote.home.food = (quote.home.food || 0) + actualCargo.food;
      if (fleet.cargoLoad) {
        fleet.cargoLoad.ammo = beforeCargo.ammo || 0;
        fleet.cargoLoad.food = beforeCargo.food || 0;
      }
      return { ok: false, reason: '荒天等の荷役制限で十分な物資を積めませんでした。天候の回復を待ってください。' };
    }
    quote.cargo = actualCargo;
    quote.total = actualCargo.ammo + actualCargo.food;
    fleet.ratTransport = {
      homeId: quote.home.id, targetId: quote.target.id, phase: 'outbound',
      launchedTurn: state.currentTurn || 1, cargo: { ...quote.cargo },
      prevMission: fleet.mission || 'patrol', prevSpeedMode: fleet.speedMode || 'cruise',
      prevStance: fleet.stance || 'cautious'
    };
    fleet.mission = 'avoid';
    fleet.stance = 'avoid';
    fleet.speedMode = 'max';
    fleet.dockedBaseId = null;
    fleet.waypoints = global.SolomonSeaRoute?.buildSeaWaypoints(
      [fleet.lat, fleet.lon], [quote.target.lat, quote.target.lon]) || [[quote.target.lat, quote.target.lon]];
    return { ok: true, quote, summary: `【鼠輸送】${fleet.short}が${quote.home.short}を出撃し、${quote.target.short}へ弾薬${quote.cargo.ammo}・糧食${quote.cargo.food}を運びます（高速・回避優先。揚陸後は自動で帰投します）。` };
  }
  function cancelRatTransport(fleet) {
    if (!fleet?.ratTransport) return { ok: false, reason: '鼠輸送任務中ではありません。' };
    fleet.mission = fleet.ratTransport.prevMission || 'patrol';
    fleet.speedMode = fleet.ratTransport.prevSpeedMode || 'cruise';
    fleet.stance = fleet.ratTransport.prevStance || 'cautious';
    fleet.ratTransport = null;
    fleet.waypoints = [];
    return { ok: true, summary: `【鼠輸送中止】${fleet.short}の鼠輸送を中止しました（積載物資は艦内に残ります）。` };
  }
  function processRatTransports(state, logs = []) {
    if (!state) return logs;
    const turn = state.currentTurn || 1;
    const playerSide = state.playerSide || 'JP';
    const visible = (owner) => owner === playerSide || isAlliedFaction(owner, playerSide);
    (state.fleets || []).forEach((fleet) => {
      const op = fleet?.ratTransport;
      if (!op) return;
      const alive = (fleet.ships || []).some((sh) => !sh.sunk);
      const home = (state.bases || []).find((b) => b.id === op.homeId);
      const target = (state.bases || []).find((b) => b.id === op.targetId);
      const finish = () => {
        fleet.mission = op.prevMission || 'patrol';
        fleet.speedMode = op.prevSpeedMode || 'cruise';
        fleet.stance = op.prevStance || 'cautious';
        fleet.ratTransport = null;
      };
      if (!alive || !home) { finish(); return; }
      if (turn - (op.launchedTurn || turn) > RAT_TRANSPORT_BALANCE.timeoutTurns) {
        if (!op.delivered && fleet.owner !== playerSide) global.SolomonStrategicAI?.recordAiLearning?.(state, fleet.owner, 'failure', 0.3);
        if (visible(fleet.owner)) logs.push(`【鼠輸送】${fleet.short}の鼠輸送は期限超過のため任務を解きました。`);
        fleet.waypoints = [];
        finish();
        return;
      }
      const sailTo = (base) => {
        fleet.dockedBaseId = null;
        fleet.waypoints = global.SolomonSeaRoute?.buildSeaWaypoints(
          [fleet.lat, fleet.lon], [base.lat, base.lon]) || [[base.lat, base.lon]];
      };
      if (op.phase === 'outbound') {
        if (!target || (target.owner !== fleet.owner && !isAlliedFaction(target.owner, fleet.owner))) {
          if (!op.delivered) { op.delivered = true; if (fleet.owner !== playerSide) global.SolomonStrategicAI?.recordAiLearning?.(state, fleet.owner, 'failure', 0.3); }
          op.phase = 'return';
          sailTo(home);
          if (visible(fleet.owner)) logs.push(`【鼠輸送】宛先を失ったため${fleet.short}は${home.short}へ帰投します。`);
          return;
        }
        if (calcNauticalMiles(fleet.lat, fleet.lon, target.lat, target.lon) > 45) {
          if (!fleet.waypoints?.length && (fleet.fuel || 0) > 0) sailTo(target);
          return;
        }
        fleet.waypoints = [];
        const r = unloadFleetCargoToBase(fleet, target, turn, state);
        if (!r.ok && fleet.portOpDoneTurn === turn) return; // 翌ターンに揚陸
        const leftCargo = (fleet.cargoLoad?.ammo || 0) + (fleet.cargoLoad?.food || 0);
        if (r.ok && leftCargo > 0) {
          // 部分揚陸: 任務を保持して翌ターンに残りを降ろす
          if (visible(fleet.owner)) logs.push(`【鼠輸送揚陸】${fleet.short}が${target.short}へ一部揚陸しました（${r.summaryText}。残りは翌ターンに揚陸）。`);
          return;
        }
        if (visible(fleet.owner)) {
          logs.push(r.ok
            ? `【鼠輸送揚陸】${fleet.short}が${target.short}へ揚陸しました（${r.summaryText}）。${home.short}へ帰投します。`
            : `【鼠輸送】${fleet.short}は${target.short}へ揚陸できず（${r.reason}）、${home.short}へ帰投します。`);
        }
        if (r.ok && !op.delivered) { op.delivered = true; if (fleet.owner !== playerSide) global.SolomonStrategicAI?.recordAiLearning?.(state, fleet.owner, 'doctrine', 0.4); }
        op.phase = 'return';
        sailTo(home);
        return;
      }
      // 帰投
      if (calcNauticalMiles(fleet.lat, fleet.lon, home.lat, home.lon) > 45) {
        if (!fleet.waypoints?.length && (fleet.fuel || 0) > 0) sailTo(home);
        return;
      }
      fleet.waypoints = [];
      if (home.owner === fleet.owner || isAlliedFaction(home.owner, fleet.owner)) {
        fleet.dockedBaseId = home.id;
        fleet.lat = home.lat; fleet.lon = home.lon;
        if (Object.values(fleet.cargoLoad || {}).some((v) => (v || 0) > 0)) {
          unloadFleetCargoToBase(fleet, home, turn, state);
          if (Object.values(fleet.cargoLoad || {}).some((v) => (v || 0) > 0)
            && fleet.portOpDoneTurn === turn) return; // 翌ターンに残りを降ろす
        }
        if (visible(fleet.owner)) logs.push(`【鼠輸送帰投】${fleet.short}が${home.short}へ帰投しました。`);
      } else if (visible(fleet.owner)) {
        logs.push(`【鼠輸送】積出港を失ったため${fleet.short}は${home.short}沖で任務を解きました（積載物資は艦内に残ります）。`);
      }
      finish();
    });
    return logs;
  }

  // 中立侵犯ペナルティ（監査修正2026-12-25）: 占領完了時ではなく、守備隊との
  // 交戦開始＝初回侵入時点で発火する。地上戦（data/ground.js）が侵入を検知した
  // 時点で呼び、占領経路（上陸等で地上戦を経ない場合）は captureBase が
  // フォールバックで呼ぶ。単発（フラグ）で、関係悪化は侵入者自身を除く。
  // 使用権保持陣営とその同盟（ウランバートルのソ連等）は侵犯者にならない。
  function applyNeutralViolationPenalty(base, invaderSide, battleState = null, logs = []) {
    if (!base || base.owner !== 'NEUTRAL' || !invaderSide || invaderSide === 'NEUTRAL' || !battleState) return false;
    if (!['dili', 'ulaanbaatar', 'lhasa', 'kabul'].includes(base.id)) return false;
    // 使用権で免除されるのはウランバートルのソ連使用権だけ。カブール・ラサ・
    // ディリに使用権が付いていても侵犯免除にしない（改竄耐性、監査2027-01-01）
    if (base.id === 'ulaanbaatar' && base.accessOwner === 'SU'
      && (invaderSide === 'SU' || isAlliedFaction(invaderSide, 'SU'))) return false;
    battleState.historical = battleState.historical || {};
    battleState.historical.flags = battleState.historical.flags || {};
    const flags = battleState.historical.flags;
    const pairs = battleState.historical.diplomacyPairs || {};
    const pairKeyOf = (a, b) => [a, b].sort().join('-');
    const dropRelation = (affected) => affected.forEach(([x, drop]) => {
      if (x === invaderSide) return; // 自国除外
      const rec = pairs[pairKeyOf(invaderSide, x)];
      if (rec && Number.isFinite(rec.relation)) rec.relation = Math.max(-100, rec.relation - drop);
    });
    if (base.id === 'dili') {
      // ディリ: 連合軍進駐前、英豪蘭の全てと交戦する前にポルトガル領へ侵入すると
      // 抗議と英米豪蘭の関係悪化・禁輸を招く（無償の前進基地化防止。1〜2国との
      // 交戦だけでは免除されない）。全3国交戦後の日本侵入は史実1942年2月21日の
      // サラザール政権の抗議に倣い抗議ログのみ（ペナルティなし・単発）。
      const hist = global.SolomonHistorical;
      const atWarAllWestern = ['UK', 'AU', 'NL'].every((x) => hist?.isWarPair
        ? hist.isWarPair('JP', x, battleState) : areFactionsAtWar('JP', x, battleState.eraYear || 1935, battleState.eraMonth || 1));
      if (atWarAllWestern && ['JP', 'MAN'].includes(invaderSide) && flags.diliPortugalProtest !== true) {
        flags.diliPortugalProtest = true;
        logs.push('【ポルトガル抗議】サラザール政権がディリへの侵入・占領は中立侵犯だと抗議しました。ただし英豪蘭との開戦後のため、関係悪化や禁輸などの追加措置はありません。');
        return true;
      }
      if (!atWarAllWestern && flags.diliAlliedOccupation !== true && flags.diliNeutralViolation !== true) {
        flags.diliNeutralViolation = true;
        dropRelation([['US', 20], ['UK', 20], ['AU', 20], ['NL', 20]]);
        if (['JP', 'MAN'].includes(invaderSide)) {
          battleState.historical.embargo = battleState.historical.embargo || {};
          ['US', 'UK', 'NL', 'AU'].forEach((x) => {
            battleState.historical.embargo[x] = Math.max(battleState.historical.embargo[x] || 0, 1);
          });
        }
        logs.push(['JP', 'MAN'].includes(invaderSide)
          ? '【中立侵犯】ポルトガル政府がディリへの侵入・占領に強く抗議しました。英米豪蘭との関係が悪化し、対日禁輸が強まります。'
          : '【中立侵犯】ポルトガル政府がディリへの侵入・占領に強く抗議しました。関係国との関係が悪化します。');
        return true;
      }
      return false;
    }
    // モンゴル・チベット: ウランバートル侵入はソ連（1936年相互援助議定書以降は
    // 特に）との関係を大きく悪化させ、ラサ侵入は中英の抗議を招く。
    const flagKey = base.id === 'ulaanbaatar' ? 'mongoliaNeutralViolation'
      : base.id === 'kabul' ? 'afghanistanNeutralViolation' : 'tibetNeutralViolation';
    // 単発フラグは真のbooleanだけを発火済みとみなす（文字列・数値の改竄で
    // ペナルティを回避できないようにする。監査2027-01-01）
    if (flags[flagKey] === true) return false;
    flags[flagKey] = true;
    dropRelation(base.id === 'ulaanbaatar' ? [['SU', 40], ['CN', 15]]
      : base.id === 'kabul' ? [['UK', 30], ['SU', 30]] : [['CN', 20], ['UK', 15]]);
    // ログの関係悪化先は自国除外後の実対象に合わせる（英・ソ自身の侵入で
    // 自国との関係悪化をうたわない）
    const kabulAffected = [['UK', '英国'], ['SU', 'ソ連']]
      .filter(([x]) => x !== invaderSide).map(([, label]) => label).join('・');
    logs.push(base.id === 'ulaanbaatar'
      ? '【中立侵犯】モンゴル人民共和国政府がウランバートルへの侵入に抗議しました。ソ連との関係が大きく悪化します。'
      : base.id === 'kabul'
        ? `【中立侵犯】アフガニスタン政府がカブールへの侵入に抗議しました。${kabulAffected}との関係が悪化します。`
        : '【中立侵犯】チベット政府がラサへの侵入に抗議しました。中国・英国との関係が悪化します。');
    return true;
  }

  function captureBase(base, winnerSide, battleState = null, logs = []) {
    if (!winnerSide || winnerSide === 'NEUTRAL') return; // 判断5: NEUTRAL守備隊が自拠点を「占領」しない
    const prevOwner = base.owner, airApi = global.SolomonAircraft, baseList = battleState?.bases || bases;
    // 占領付随ログ（脱出/破壊機数・接収量・鹵獲内訳）は自軍・同盟が
    // 関与する場合だけ概数で出す。占領完了自体の公開は既存意図として維持。
    const playerSideCap = battleState?.playerSide || 'JP';
    const winnerFriendly = winnerSide === playerSideCap || isAlliedFaction(winnerSide, playerSideCap);
    const prevFriendly = prevOwner === playerSideCap || isAlliedFaction(prevOwner, playerSideCap);
    const approxQty = (v) => v < 10 ? '少量' : `約${Math.round(v / 10) * 10}`;
    // 占領は交戦中（または無主拠点）のみ。敵対・平時進駐では所有権は移らない
    if (prevOwner !== 'NEUTRAL' && prevOwner !== winnerSide
      && !areFactionsAtWar(winnerSide, prevOwner, battleState?.eraYear || 1935, battleState?.eraMonth || 1)) return;
    if (prevOwner !== 'NEUTRAL' && base.airUnits && Object.values(base.airUnits).some((v) => v > 0)) {
      const rwDmg = base.airType === 'airfield' ? (base.runwayDamage || 0) : 0;
      const rescueBase = rwDmg < 85 ? baseList.filter((b) => b.id !== base.id && (b.owner === prevOwner || isAlliedFaction(b.owner, prevOwner)) && airFacilityLvOf(b) > 0 && (b.runwayDamage || 0) < 85)
        .map((b) => ({ b, d: calcNauticalMiles(base.lat, base.lon, b.lat, b.lon) })).filter((x) => x.d <= (getBaseAirSpec(x.b)?.rangeNm || 120) + 180).sort((a, b) => a.d - b.d)[0]?.b : null;
      let escaped = 0, destroyed = 0;
      Object.entries(base.airUnits).forEach(([k, cnt]) => {
        if (cnt <= 0) return;
        const escCnt = rescueBase ? Math.floor(cnt * 0.55) : 0;
        if (escCnt > 0 && rescueBase) { airApi?.initBaseAirUnits?.(rescueBase); rescueBase.airUnits[k] = (rescueBase.airUnits[k] || 0) + escCnt; escaped += escCnt; }
        destroyed += cnt - escCnt; base.airUnits[k] = 0;
      });
      if (escaped > 0 && prevFriendly) logs.push(`・${base.short}の自軍残存航空機${escaped}機が${rescueBase.short}へ緊急脱出した。`);
      else if (escaped > 0 && winnerFriendly) logs.push(`・${base.short}の敵残存航空機${approxAirLossText(escaped)}が緊急脱出した模様（脱出先は不明）。`);
      if (destroyed > 0 && prevFriendly) logs.push(`・逃げ遅れた自軍機${destroyed}機は、地上で自爆・破壊した。`);
      else if (destroyed > 0 && winnerFriendly) logs.push(`・逃げ遅れた敵機${approxAirLossText(destroyed)}は、地上で自爆・破壊された模様。`);
    }

    if (prevOwner !== 'NEUTRAL') {
      const capturedItems = [];
      const resKeys = is12ResourceBase(base) ? getAllResourceTypes().map((r) => r.key) : SUPPLY_TYPES.map((s) => s.key);
      // 港湾・補給の個性: 破壊工作・施設集中の港は接収できる集積が目減りする
      const captureKeepRatio = Math.max(0.35, Math.min(0.70, 0.55 * getBasePortTrait(base).captureKeepMul * getBaseProvisionTrait(base).captureKeepMul)); // 食料産地の個性: 穀倉集積の集中（港湾系と対象は重ならない）
      resKeys.forEach((key) => { if ((base[key] || 0) > 0) { const kept = Math.round(base[key] * captureKeepRatio); base[key] = kept; capturedItems.push(`${getResourceLabel(key)}${approxQty(kept)}`); } });
      syncBaseFuelTotal(base);
      if (capturedItems.length && winnerFriendly) logs.push(`・拠点内の集積物資を接収した（${capturedItems.join('・')}）。`);
      if (base.airType === 'airfield' && (base.airbaseLv || 0) > 0) base.runwayDamage = Math.min(95, (base.runwayDamage || 0) + 18);
    }

    // 共産党軍の鹵獲: 拠点占領時に敵装備の一部（合計35%）を鹵獲装備へ転換して接収する。
    // 転換表はキー単位で明示し、重砲・高射砲・騎兵・戦車・車両は運用基盤がないため対象外。
    // 行軍中部隊は二重取りしない（後段で目的地へ移るため）。年代ゲートと一意IDも守る。
    if (winnerSide === 'CCP' && prevOwner !== 'NEUTRAL' && prevOwner !== 'CCP') {
      const CAPTURE_MAP = {
        type92_hmg: 'ccp_hmg', cn_type24_hmg: 'ccp_hmg', su_maxim_hmg: 'ccp_hmg', cn_maxim_hmg: 'ccp_hmg',
        cn_zb26_lmg: 'ccp_lmg', type97_20at: 'ccp_lmg',
        cn_82mm_mortar: 'ccp_82mm_mortar', cn_60mm_mortar: 'ccp_82mm_mortar',
        cn_75mm_mountain: 'ccp_mountain_gun', cn_75mm_pack_howitzer: 'ccp_mountain_gun',
        type38_75mm: 'ccp_mountain_gun', type91_10cm: 'ccp_mountain_gun',
        cn_75mm_field: 'ccp_mountain_gun', cn_76mm_field: 'ccp_mountain_gun', su_76mm_field: 'ccp_mountain_gun',
        type94_37mm_at: 'ccp_mountain_gun', cn_37mm_at: 'ccp_mountain_gun', cn_45mm_at: 'ccp_mountain_gun',
        horse: 'ccp_pack_horse'
      };
      const groundTypes = global.SolomonGround?.GROUND_WEAPON_TYPES || {};
      const year = battleState?.eraYear || 1935, month = battleState?.eraMonth || 1;
      const rawByTarget = {};
      (base.groundUnits || []).filter((u) => u.owner !== 'CCP' && !u.marching && !isAlliedFaction(u.owner, 'CCP')).forEach((u) => {
        Object.entries(u.equipment || {}).forEach(([wk, cnt]) => {
          const target = CAPTURE_MAP[wk];
          if (!target || !(cnt > 0)) return;
          const pr = groundTypes[target]?.procurement;
          if (pr?.from && (year < pr.from[0] || (year === pr.from[0] && month < pr.from[1]))) return; // 年代ゲート（山砲は1937〜）
          rawByTarget[target] = (rawByTarget[target] || 0) + cnt;
        });
      });
      // 合計35%を一括で切り捨て配分（キーごとの切り捨てで目減りさせない）
      const rawTotal = Object.values(rawByTarget).reduce((a, v) => a + v, 0);
      const capturedEq = {};
      let budget = Math.floor(rawTotal * 0.35);
      Object.entries(rawByTarget).sort((x, y) => y[1] - x[1]).forEach(([target, cnt], i, arr) => {
        const share = i === arr.length - 1 ? budget : Math.min(budget, Math.round(cnt * 0.35));
        if (share > 0) { capturedEq[target] = share; budget -= share; }
      });
      // 少数上限: 部隊直接配分＋備蓄分を合わせて残枠で切り捨てる
      if (battleState && global.SolomonStrategicWorld?.limitedCapRoom) {
        Object.keys(capturedEq).forEach((k) => {
          capturedEq[k] = Math.max(0, Math.min(capturedEq[k],
            global.SolomonStrategicWorld.limitedCapRoom(battleState, 'CCP', 'ground', k)));
          if (!capturedEq[k]) delete capturedEq[k];
        });
      }
      const totalCaptured = Object.values(capturedEq).reduce((a, v) => a + v, 0);
      if (totalCaptured > 0) {
        // 受け皿は既存CCP部隊の空き枠まで。満杯なら備蓄在庫（プレイヤー時）か接収見送り。
        // 600名部隊を無料で湧かせない。
        const capOf = (u) => Math.max(24, Math.min(160, Math.round((u.manpower || 0) / 120)));
        const heldOf = (u) => Object.values(u.equipment || {}).reduce((a, v) => a + Math.max(0, v || 0), 0);
        let received = 0;
        const receivedEq = {};
        Object.entries(capturedEq).forEach(([k, v]) => {
          let left = v;
          (base.groundUnits || []).filter((u) => u.owner === 'CCP' && !u.marching && (u.manpower || 0) > 0)
            .sort((x, y) => (y.manpower || 0) - (x.manpower || 0)).forEach((host) => {
              if (left <= 0) return;
              if (!host.equipment) host.equipment = {};
              const add = Math.min(left, Math.max(0, capOf(host) - heldOf(host)));
              if (add > 0) { host.equipment[k] = (host.equipment[k] || 0) + add; left -= add; }
            });
          if (left > 0 && battleState) {
            const pool = global.SolomonStrategicStockpile?.getFactionStockpile?.(battleState, 'CCP');
            if (pool) {
              const add = Math.max(0, Math.min(left, 240 - Math.max(0, pool.weapons[k] || 0)));
              if (add > 0) { pool.weapons[k] = Math.max(0, pool.weapons[k] || 0) + add; left -= add; }
            }
          }
          const got = v - left;
          if (got > 0) { receivedEq[k] = got; received += got; }
        });
        if (received > 0 && battleState) {
          const cp = global.SolomonStrategicTransport?.ensureChinaProcurement
            ? global.SolomonStrategicTransport.ensureChinaProcurement(battleState)
            : (battleState.chinaProcurement = battleState.chinaProcurement || { totals: {}, deliveredByKey: {} });
          cp.totals.capture = Math.max(0, cp.totals.capture || 0) + received;
          cp.totals.captureGround = Math.max(0, cp.totals.captureGround || 0) + received;
          Object.entries(receivedEq).forEach(([k, v]) => { cp.deliveredByKey[k] = Math.max(0, cp.deliveredByKey[k] || 0) + v; });
        }
        if (received > 0 && battleState) {
          Object.entries(receivedEq).forEach(([k, v]) => global.SolomonStrategicWorld?.commitLimitedCap?.(battleState, 'CCP', 'ground', k, v));
        }
        if (received > 0 && winnerFriendly) logs.push(`・共産党軍が鹵獲装備${approxQty(received)}門/両（${Object.entries(receivedEq).map(([k, v]) => `${groundTypes[k]?.name || k}×${approxQty(v)}`).join('・')}）を接収しました。`);
      }
    }

    const keptUnits = [];
    (base.groundUnits || []).forEach((u) => {
      if ((u.manpower || 0) <= 0) return;
      if (u.owner === winnerSide || isAlliedFaction(u.owner, winnerSide)) keptUnits.push(u);
      else if (u.marching) keptUnits.push(u); // 行軍中部隊は目的地へ即時転送せず、出発拠点側で残行程を保持する
    });

    // 中立侵犯ペナルティは初回侵入時に発火済みのはずだが、地上戦を経ない
    // 占領経路（上陸等）でも漏れないよう、所有移転前にフォールバックで呼ぶ。
    if (prevOwner === 'NEUTRAL') applyNeutralViolationPenalty(base, winnerSide, battleState, logs);
    if (prevOwner !== winnerSide) clearBaseEstimateOnOwnerChange(base);
    // 占領時の修理中機は破棄する（整備途中の機体は戦利品にならない。2026-12-27）
    if (prevOwner !== winnerSide) delete base.airRepairQueue;
    // 占領で前所有者の航空常設命令・発進刻印を継承しない
    // （プレイヤーの攻撃命令を敵が実行する穴。監査2026-12-30）
    if (prevOwner !== winnerSide) {
      delete base.airStandingOrder;
      delete base.aiLastStrikeTurn;
      delete base.aiLastBaseStrikeTurn;
      delete base.aiLastLongBaseStrikeTurn;
      delete base.aiLastReconTurn;
    }
    base.accessOwner=null; base.security=winnerSide==='JP'?38:65; base.occupationResistance=winnerSide==='JP'?62:0;
    Object.assign(base, { owner: winnerSide, knownBy: { ...(base.knownBy || {}), [winnerSide]: true, ...(prevOwner !== 'NEUTRAL' ? { [prevOwner]: true } : {}) }, groundUnits: keptUnits, groundBattle: null, operationResolvedTurn: 0, operationExecutedTurn: 0, lastOperationReport: null, prepSuppressTurns: 0, prepSuppressPower: 0, ordnanceState: { mode: 'torpedo', rearmTurnsLeft: 0, capRatio: getAllianceKey(winnerSide) === 'ALLIES' ? 0.6 : 0.5 } });
    if (base.id === 'dili' && !['AU', 'NL', 'UK', 'US'].includes(winnerSide)) base.name = 'ディリ（ポルトガル領ティモール）';
    if (battleState?.factions?.[winnerSide]) battleState.factions[winnerSide].doctrinePoints = (battleState.factions[winnerSide].doctrinePoints || 0) + 18;
    logs.push(`【拠点占領】${ownerLabel(winnerSide)}部隊が${base.name}を完全に占領しました！`);
  }

  function getFleetMovementSpec(fleet, factionState = null) {
    const summary = global.SolomonShips?.summarizeFleetShips(fleet, factionState) || null;
    const form = global.SolomonShips?.getFormationSpec ? global.SolomonShips.getFormationSpec(fleet?.formation, factionState?.doctrine) : { fuelMul: 1.0, name: '複縦陣' };
    const ecoKt = summary?.ecoKt ?? 15, cruiseKt = summary?.cruiseKt ?? 20, maxKt = summary?.maxKt ?? 26;
    const mode = fleet?.speedMode === 'eco' ? 'eco' : fleet?.speedMode === 'max' ? 'max' : 'cruise';
    const speedKt = mode === 'eco' ? ecoKt : mode === 'max' ? maxKt : cruiseKt;
    const isSubmerged = fleet?.type === 'SS' && fleet?.subDepth !== 'surface';
    const mul = isSubmerged ? 0.15 : (mode === 'eco' ? (fleet?.ecoFuelMultiplier || 0.55) : mode === 'max' ? (fleet?.maxFuelMultiplier || 1.8) : 1.0);
    return { mode, speedKt, ecoKt, cruiseKt, maxKt, summary, formation: form, fuelPerHour: (fleet?.baseFuelPerHour || 18) * mul * (fleet?.type === 'SS' ? 1.0 : (form.fuelMul || 1.0)) * (Number.isFinite(summary?.fuelUseMul) ? summary.fuelUseMul : 1), modeLabel: mode === 'eco' ? '経済航行' : mode === 'max' ? '最大船速' : '通常航行' };
  }

  const getEraMaxShips = (eraYear = 1942, isSubFleet = false, factionState = null) => isSubFleet ? (factionState?.doctrine?.maxSubmarines || 1) : (global.SolomonShips?.FLEET_SIZE_RULES?.eraLimits?.[eraYear] || 20);
  const createEmptyIntel = () => ({ visible: false, everSpotted: false, lastLat: null, lastLon: null, lastTurn: 0, lastDateText: '', headingDeg: null, headingText: '針路不明', estSpeedKt: null, estSpeedBand: '', detailLevel: 0, spotterName: '', estimatedCount: 0, estimatedRoles: '', misidentifiedNote: '', estimatedSizeBand: '', estimatedTopCategory: null, estimatedTopLabel: '', closeVisual: false, posEstimated: false, posErrBearingDeg: null, posErrNm: null });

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
    if (!fleet.intel || typeof fleet.intel !== 'object'
      || Array.isArray(fleet.intel)) fleet.intel = {};
    if (!fleet.knownBy || typeof fleet.knownBy !== 'object'
      || Array.isArray(fleet.knownBy)) fleet.knownBy = {};
    ALL_FACTIONS.forEach((side) => {
      if (!fleet.intel[side] || typeof fleet.intel[side] !== 'object'
        || Array.isArray(fleet.intel[side])) {
        fleet.intel[side] = createEmptyIntel();
      }
      const intel = fleet.intel[side];
      // 旧セーブ補完（2026-12-26艦隊推定）: 追加項目を既定値で埋める。
      // 規模帯の記録が無い旧推定は正確値が残っている可能性があるため、
      // 非友好の既存推定は無効化して次回索敵で引き直す（セーブ形式v3不変）。
      const friendly = fleet.owner === side || isAlliedFaction(fleet.owner, side);
      if (!friendly && intel.everSpotted && !intel.estimatedSizeBand
        && (intel.estimatedCount > 0 || intel.estimatedRoles)) {
        intel.estimatedCount = 0; intel.estimatedRoles = ''; intel.misidentifiedNote = '';
        intel.estimatedTopCategory = null; intel.estimatedTopLabel = '';
        intel.headingDeg = null; intel.headingText = '針路不明';
        intel.estSpeedKt = null; intel.estSpeedBand = ''; intel.closeVisual = false;
      }
      // 精度1の記録に艦種・針路・速力の真値が残っていたら落とす（旧セーブ・
      // 部分破損対策。監査2026-12-26）。隻数は規模帯の代表値だけに寄せる。
      if (!friendly && (intel.detailLevel || 0) <= 1 && intel.everSpotted) {
        intel.estimatedTopCategory = null; intel.estimatedTopLabel = '';
        intel.headingDeg = null; intel.headingText = '針路不明';
        intel.estSpeedKt = null; intel.estSpeedBand = ''; intel.closeVisual = false;
        const bandMid = { '小': 2, '中': 7, '大': 15, '特大': 24 }[intel.estimatedSizeBand];
        if (bandMid) {
          intel.estimatedCount = bandMid;
          intel.estimatedRoles = `艦影のみ（規模：${intel.estimatedSizeBand}）`;
        }
      }
      // 改竄・破損セーブの接触記録を型・範囲で正規化する（巨大値・
      // 文字列化した数値・真偽値以外のフラグを表示・判断へ通さない。
      // 監査2027-01-01）
      intel.visible = intel.visible === true;
      intel.everSpotted = intel.everSpotted === true;
      intel.detailLevel = Number.isFinite(intel.detailLevel)
        ? Math.max(0, Math.min(3, Math.floor(intel.detailLevel))) : 0;
      intel.lastTurn = Number.isFinite(intel.lastTurn)
        ? Math.max(0, Math.min(1000000, Math.floor(intel.lastTurn))) : 0;
      intel.headingDeg = Number.isFinite(intel.headingDeg)
        ? ((intel.headingDeg % 360) + 360) % 360 : null;
      intel.estSpeedKt = Number.isFinite(intel.estSpeedKt)
        ? Math.max(0, Math.min(60, intel.estSpeedKt)) : null;
      if (typeof intel.headingText !== 'string' || !intel.headingText) {
        intel.headingText = '針路不明';
      } else intel.headingText = intel.headingText.slice(0, 24);
      intel.spotterName = typeof intel.spotterName === 'string'
        ? intel.spotterName.slice(0, 60) : '';
      intel.lastDateText = typeof intel.lastDateText === 'string'
        ? intel.lastDateText.slice(0, 40) : '';
      intel.estimatedCount = Number.isFinite(intel.estimatedCount)
        ? Math.max(0, Math.min(999, Math.floor(intel.estimatedCount))) : 0;
      // 艦種推定は文字列だけを有効とする（数値・オブジェクトの
      // 改竄値で .includes が例外になる欠陥の防止。監査2027-01-01）
      intel.estimatedRoles = typeof intel.estimatedRoles === 'string'
        ? intel.estimatedRoles.slice(0, 120) : '';
      intel.misidentifiedNote = typeof intel.misidentifiedNote === 'string'
        ? intel.misidentifiedNote.slice(0, 80) : '';
      if (!['小', '中', '大', '特大'].includes(intel.estimatedSizeBand)) intel.estimatedSizeBand = '';
      if (!['CV', 'BB', 'CA', 'DD', 'AUX', 'SS'].includes(intel.estimatedTopCategory)) intel.estimatedTopCategory = null;
      if (typeof intel.estimatedTopLabel !== 'string') intel.estimatedTopLabel = '';
      if (!['低速', '巡航', '高速'].includes(intel.estSpeedBand)) intel.estSpeedBand = '';
      if (!['空母', '戦艦', '巡洋艦', '駆逐艦', '補助艦', '潜水艦'].includes(intel.estimatedTopLabel)) intel.estimatedTopLabel = '';
      intel.closeVisual = intel.closeVisual === true;
      // 接触位置の推定化（真値漏れ是正第1段階2027-01-01）: 誤差項目を
      // 正規化し、推定化刻印の無い旧セーブの真座標記録は決定的誤差で
      // 推定位置へ変換して無害化する（二重変換は刻印で防ぐ）。
      intel.posEstimated = intel.posEstimated === true;
      intel.posErrBearingDeg = Number.isFinite(intel.posErrBearingDeg)
        ? ((intel.posErrBearingDeg % 360) + 360) % 360 : null;
      intel.posErrNm = Number.isFinite(intel.posErrNm)
        ? Math.max(0, Math.min(60, intel.posErrNm)) : null;
      if (!friendly && intel.everSpotted
        && Number.isFinite(intel.lastLat) && Math.abs(intel.lastLat) <= 90
        && Number.isFinite(intel.lastLon) && Math.abs(intel.lastLon) <= 180) {
        if (!intel.posEstimated) {
          const seedTurn = global.SolomonConstants
            ?.strategicTurnFromHourTurn?.(intel.lastTurn) || 0;
          const offset = estimateFleetPositionOffset(
            fleet.id || fleet.short || 'fleet', side, seedTurn,
            intel.detailLevel || 1, {});
          [intel.lastLat, intel.lastLon] = applyFleetPositionOffset(
            intel.lastLat, intel.lastLon, offset);
          intel.posErrBearingDeg = offset.bearingDeg;
          intel.posErrNm = offset.distNm;
          intel.posEstimated = true;
        }
      } else if (!friendly && intel.everSpotted) {
        intel.lastLat = null; intel.lastLon = null;
        intel.posEstimated = false;
        intel.posErrBearingDeg = null; intel.posErrNm = null;
      }
      if (friendly) { Object.assign(intel, { visible: true, everSpotted: true, detailLevel: 3 }); fleet.knownBy[side] = true; }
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
      const c = { ...sh, mods: [...(Array.isArray(sh.mods) ? sh.mods : (typeof sh.mods === 'string' && sh.mods ? [sh.mods] : []))], refits: Array.isArray(sh.refits) ? [...sh.refits] : undefined, fieldMods: Array.isArray(sh.fieldMods) ? [...sh.fieldMods] : undefined, equipment: sh.equipment ? JSON.parse(JSON.stringify(sh.equipment)) : undefined, airUnits: sh.airUnits ? { ...sh.airUnits } : undefined, airRepairQueue: Array.isArray(sh.airRepairQueue) ? sh.airRepairQueue.map((e) => ({ ...e })) : undefined, airSpareParts: sh.airSpareParts && typeof sh.airSpareParts === 'object' && !Array.isArray(sh.airSpareParts) ? { ...sh.airSpareParts } : (Array.isArray(sh.airSpareParts) ? { aluminum: 0, iron: 0 } : undefined), damageLedger: sh.damageLedger ? JSON.parse(JSON.stringify(sh.damageLedger)) : undefined, parts: (sh.parts || []).map((p) => ({ ...p })) };
      global.SolomonShips?.ensureShipState(c); global.SolomonAircraft?.initShipAirUnits(c, def.owner, def.seedInitialAir !== false); normalizeShipAirRepairQueue(c); if (c.airSpareParts) ensureShipAirSpareParts(c);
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

  // 旧セーブ移行群は game/save-migrations.js へ切り出し済み（2026-12-27）。
  // 読み込み時デストラクチャではなく呼び出し時アローにし、logistics を
  // 単体で読む tools/build-sea-route-nm.js でも壊れないようにする。
  // 読み込み漏れは非optional参照で例外として loud に出す。
  const migObject = (...a) => global.SolomonSaveMigrations.migObject(...a);
  const migrateRemovedShipClasses = (...a) => global.SolomonSaveMigrations.migrateRemovedShipClasses(...a);
  const migrateRemovedIfRefits = (...a) => global.SolomonSaveMigrations.migrateRemovedIfRefits(...a);
  const migrateRemovedZeroIfRefits = migrateRemovedIfRefits;
  const migrateYamatoArmamentStages = (...a) => global.SolomonSaveMigrations.migrateYamatoArmamentStages(...a);
  // 戦術ハンドオフの飛行中編隊・艦隊複製でも、セーブ読込と同じ正規化を通す。
  function normalizeAirFlightCounts(fl) {
    if (!fl || typeof fl !== 'object') return fl;
    const types = global.SolomonAircraft?.AIRCRAFT_TYPES || null;
    ['squadrons', 'damagedSquadrons'].forEach((field) => {
      const raw = fl[field];
      const out = {};
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        Object.entries(raw).forEach(([k, v]) => {
          if (types && !Object.hasOwn(types, k)) return;
          const n = Number(v);
          const count = Number.isFinite(n) ? Math.min(2000, Math.max(0, Math.floor(n))) : 0;
          if (count > 0) out[k] = count;
        });
      }
      fl[field] = out;
    });
    ['launchedCount', 'returnedCount'].forEach((field) => {
      if (fl[field] !== undefined) {
        const n = Number(fl[field]);
        fl[field] = Number.isFinite(n) ? Math.min(4000, Math.max(0, Math.floor(n))) : 0;
      }
    });
    return fl;
  }
  function createBattleState(options = {}) {
    // 旧ハンドオフの廃止艦級は、艦隊複製時の区画生成より前に移行する。
    // 先に複製すると、未知艦級として駆逐艦layoutの区画が作られてしまう。
    if (migObject(options)) {
      options = { ...options };
      ['fleets', 'withdrawnFleets', 'pendingReinforcements', 'sunkShipRecords',
        'beforeSnapshot', 'intelCatalog', 'buildQueue', 'ukOffmap',
        'limitedUnitLedger', 'bases', 'historical', 'stockpile', 'stockpileBySide',
        'factoryQueue', 'facilityQueue', 'airFlights', 'factions',
        'fieldRefitCooldowns'].forEach((k) => {
        if (options[k] !== undefined) options[k] = JSON.parse(JSON.stringify(options[k]));
      });
      migrateRemovedShipClasses(options);
    }
    // 改竄ハンドオフでも年・月が文字列等で表示や年代判定へ漏れないよう
    // 戦略セーブ側と揃えて整数へ丸め、範囲内に収める。
    const clampInt = (v, lo, hi, fallback) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n))) : fallback;
    };
    const eraYear = clampInt(options.eraYear, 1935, 1949, 1942);
    const eraMonth = clampInt(options.eraMonth, 1, 12, 8);
    // 改竄セーブ検証（2027-01-02）: 担当陣営は実在陣営のみ、ターンは
    // 整数へクランプする（maxTurnは正の整数、currentTurnは1〜maxTurn）
    const playerSide = ALL_FACTIONS.includes(options.playerSide) ? options.playerSide : 'JP';
    const maxTurnRaw = Number(options.maxTurn);
    const maxTurn = Number.isFinite(maxTurnRaw) && maxTurnRaw >= 1
      ? Math.floor(maxTurnRaw) : global.SolomonConstants.TACTICAL_MAX_TURN;
    const currentTurn = clampInt(options.currentTurn, 1, maxTurn, 1);
    global.SolomonShips?.setEraYear?.(eraYear);
    const nextBases = Array.isArray(options.bases) ? options.bases.map((b) => cloneBaseObj({ ...b, seedInitialAir: b.seedInitialAir === true })) : createInitialBases();
    bases.splice(0, bases.length, ...nextBases);
    // 旧ショートセーブは拠点intelを戦術時刻（1〜72）で記録している。
    // ショートは戦略ターン1相当のため、ターン系項目を1へ寄せて鮮度を揃える
    // （艦隊intelは戦術時刻が正なので触らない。2026-12-28）
    if (!options.encounter
      && ['short_1942_08_24', 'solomon_1942_08'].includes(options.scenarioId || 'solomon_1942_08')) {
      const turnFields = ['lastTurn', 'groundBattleTurn', 'estSupplyTurn', 'estAirTurn',
        'dockyardCheckedTurn', 'dockyardActivityTurn', 'runwayDamageTurn',
        'estBerthedTurn', 'observedTurn'];
      bases.forEach((b) => Object.values(b.intel || {}).forEach((snap) => {
        if (!snap || typeof snap !== 'object') return;
        turnFields.forEach((f) => { if (snap[f] > 1) snap[f] = 1; });
      }));
    }
    const factions = {};
    ALL_FACTIONS.forEach((side) => {
      factions[side] = { techBonuses: {}, doctrine: { formationBonuses: {} }, ...(options.factions?.[side] || {}) };
      getTreeApi().ensureFactionProgression?.(factions[side], side, eraYear);
    });

    const battleState = {
      version: 2, mode: options.mode || 'tactical', scenarioId: options.scenarioId || 'solomon_1942_08', sourceZoneId: options.sourceZoneId || null,
      eraYear, eraMonth, playerSide, strategicTurnDays: options.strategicTurnDays || 3, currentTurn, maxTurn, factions,
      intelCatalog: ensureIntelCatalog(options.intelCatalog), bases,
      withdrawalZones: Array.isArray(options.withdrawalZones) ? JSON.parse(JSON.stringify(options.withdrawalZones)) : JSON.parse(JSON.stringify(DEFAULT_WITHDRAWAL_ZONES)),
      fleets: options.fleets ? options.fleets.map((f) => cloneFleetDef({ ...f, seedInitialAir: f.seedInitialAir === true }, f.maxShips || getEraMaxShips(eraYear, f.type === 'SS', factions[f.owner]))) : createInitialFleets(eraYear, factions),
      withdrawnFleets: Array.isArray(options.withdrawnFleets) ? options.withdrawnFleets.map((f) => cloneFleetDef({ ...f, seedInitialAir: false }, f.maxShips || getEraMaxShips(eraYear, f.type === 'SS', factions[f.owner]))) : [],
      airFlights: Array.isArray(options.airFlights) ? JSON.parse(JSON.stringify(options.airFlights)).filter((fl) => fl && typeof fl === 'object' && !Array.isArray(fl)).map(normalizeAirFlightCounts) : [],
      combatMarkers: Array.isArray(options.combatMarkers) ? JSON.parse(JSON.stringify(options.combatMarkers)) : [],
      aiMemory: options.aiMemory ? JSON.parse(JSON.stringify(options.aiMemory)) : {},
      // 地上進撃AIの準備・間隔（再開で準備が消えないよう引き継ぐ。
      // 判断記録の正確な兵力は保存へ出さない＝export側で除去）
      aiGroundAdvance: (() => {
        const raw = options.aiGroundAdvance;
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
        const baseIds = new Set(nextBases.map((b) => b.id));
        const out = {};
        Object.keys(raw).forEach((side) => {
          if (!ALL_FACTIONS.includes(side)) return;
          const st = raw[side];
          if (!st || typeof st !== 'object' || Array.isArray(st)) return;
          const prep = {};
          Object.entries(st.prep || {}).slice(0, 100).forEach(([key, v]) => {
            const parts = String(key).split('>');
            if (parts.length !== 2 || !baseIds.has(parts[0]) || !baseIds.has(parts[1])
              || parts[0] === parts[1] || !Number.isFinite(v?.sinceTurn)) return;
            const clampTurn = (t) => Math.max(Math.max(1, currentTurn - 72),
              Math.min(currentTurn, Math.floor(t)));
            prep[key] = { sinceTurn: clampTurn(v.sinceTurn),
              lastSeenTurn: Number.isFinite(v.lastSeenTurn)
                ? clampTurn(v.lastSeenTurn) : clampTurn(v.sinceTurn) };
          });
          out[side] = {
            prep, decisions: {}, history: [],
            launched: (Array.isArray(st.launched) ? st.launched : []).slice(-50)
              .filter((x) => x && baseIds.has(x.fromId) && baseIds.has(x.toId))
              .map((x) => ({ kind: x.kind === 'withdraw' ? 'withdraw' : 'advance',
                fromId: x.fromId, toId: x.toId,
                turn: Number.isFinite(x.turn) ? Math.floor(x.turn) : currentTurn })),
            cooldownUntilTurn: Number.isFinite(st.cooldownUntilTurn)
              ? Math.max(0, Math.min(currentTurn + 72, Math.floor(st.cooldownUntilTurn))) : 0
          };
        });
        return out;
      })(),
      // 戦術マップ移行（docs/tactical-battle-transition-design.md）用。欠落しても動作する
      encounter: options.encounter ? JSON.parse(JSON.stringify(options.encounter)) : null,
      tacticalCenter: options.tacticalCenter ? { ...options.tacticalCenter } : null,
      pendingReinforcements: Array.isArray(options.pendingReinforcements) ? options.pendingReinforcements.map((f) => cloneFleetDef({ ...f, seedInitialAir: false }, f.maxShips || getEraMaxShips(eraYear, f.type === 'SS', factions[f.owner]))) : [],
      battleLog: Array.isArray(options.battleLog) ? options.battleLog.filter((x) => typeof x === 'string').slice(-2400) : [],
      beforeSnapshot: options.beforeSnapshot ? JSON.parse(JSON.stringify(options.beforeSnapshot)) : null,
      // 戦略時刻⇔戦術時刻の換算基準（戦略 currentTurn*72）と増援艦隊ID（作戦報告の除外用）。
      // 基準が無いスタンドアロン戦術（ソロモンショート）は戦略ターン1相当を既定にする。
      // nullのままだと偵察intelの記録側（戦術時刻）と表示側（鮮度判定不能）が
      // 食い違い、偵察しても左パネルに敵情報が出なかった（2026-12-28実プレイ指摘）。
      // 戦術72時間=戦略1ターンのため、ショート中は鮮度内のまま保たれる。
      timeBaseHour: Number.isFinite(options.timeBaseHour) && options.timeBaseHour > 0
        ? options.timeBaseHour
        : (!options.encounter
          && ['short_1942_08_24', 'solomon_1942_08'].includes(options.scenarioId || 'solomon_1942_08')
          ? global.SolomonConstants.strategicHourTurn(1) : null),
      reinforcementFleetIds: Array.isArray(options.reinforcementFleetIds) ? [...options.reinforcementFleetIds] : [],
      sunkShipRecords: Array.isArray(options.sunkShipRecords) ? JSON.parse(JSON.stringify(options.sunkShipRecords)) : [],
      // 戦略側の外交状態（diplomacyPairs 正本）を引き継ぐ（指揮経路で交戦判定が年次ルールへ落ちないように）
      historical: options.historical ? JSON.parse(JSON.stringify(options.historical)) : undefined,
      rngSeed: typeof options.rngSeed === 'number' ? options.rngSeed : undefined,
      // ソロモンショートは1942年8月24日開始。旧セーブは eraDay 未指定のまま
      // 既定値15日で保存されているため、ショート系シナリオの15日は24日へ寄せる
      // （天候評価日が表示日付と9日ずれる欠陥の移行。2026-12-23監査）。
      eraDay: (() => {
        const scenarioId = options.scenarioId || 'solomon_1942_08';
        const isSolomonShort = scenarioId === 'solomon_1942_08' || scenarioId === 'short_1942_08_24';
        if (typeof options.eraDay === 'number' && Number.isFinite(options.eraDay)) {
          const d = Math.min(31, Math.max(1, Math.floor(options.eraDay)));
          return isSolomonShort && eraYear === 1942 && eraMonth === 8 && d === 15 ? 24 : d;
        }
        return isSolomonShort ? 24 : 15;
      })(),
      weatherSeed: global.SolomonWeather?.normalizeSeed?.(options.weatherSeed) ?? 20261223,
      // 乱数内部状態（戦術途中状態の保存・再開で結果を引き直せないように。
      // 旧ハンドオフには無いため undefined のまま＝従来動作。2026-12-20）
      rngState: (() => { const n = typeof options.rngState === 'string' && options.rngState.trim() !== '' ? Number(options.rngState) : options.rngState; return Number.isFinite(n) ? Math.floor(n) >>> 0 : undefined; })(),
      // 戦術画面の選択部隊・操作モード（2026-12-25 保守性: 再開時に戻す）。
      // 索敵諸元・兵装も任意項目として含める（2026-12-27 保守性・軽量化）。
      // 戦略セーブ形式v3とは別形式の戦術ハンドオフ内の任意項目で、欠落・不正は
      // null（従来の初期選択・初期諸元）。旧版が読んでも未知項目として落ちる。
      // 距離・線数の上限は部隊依存のため保存側は粗い範囲でクランプし、
      // 描画時に ui/air-panel.js が部隊上限へ再クランプする。
      tacticalUi: (() => {
        const u = options.tacticalUi;
        if (!u || typeof u !== 'object' || Array.isArray(u)) return null;
        const type = ['fleet', 'base', 'none'].includes(u.selectedType) ? u.selectedType : null;
        const id = typeof u.selectedId === 'string' && u.selectedId ? u.selectedId : null;
        if (!type || (type !== 'none' && !id)) return null;
        const mode = ['inspect', 'waypoint', 'air_recon', 'air_strike'].includes(u.activeMode)
          ? u.activeMode : 'inspect';
        const out = { selectedType: type, selectedId: type === 'none' ? null : id, activeMode: mode };
        const rp = u.reconParams;
        if (rp && typeof rp === 'object' && !Array.isArray(rp)) {
          const clampNum = (v, lo, hi, dflt) => (Number.isFinite(v)
            ? Math.min(hi, Math.max(lo, Math.round(v))) : dflt);
          out.reconParams = {
            bearingDeg: Number.isFinite(rp.bearingDeg)
              ? ((Math.round(rp.bearingDeg) % 360) + 360) % 360 : 135,
            rangeNm: clampNum(rp.rangeNm, 60, 3000, 300),
            spreadDeg: clampNum(rp.spreadDeg, 0, 180, 60),
            lineCount: clampNum(rp.lineCount, 1, 8, 3),
            twoStage: rp.twoStage === true
          };
        }
        const so = u.strikeOrdnance;
        if (so && typeof so === 'object' && !Array.isArray(so)) {
          out.strikeOrdnance = {
            waveType: so.waveType === 'fighter_only' ? 'fighter_only' : 'standard',
            bombType: so.bombType === 'ap' ? 'ap' : 'gp',
            baseTargetMode: so.baseTargetMode === 'troops' ? 'troops' : 'airfield',
            ordnance: so.ordnance === 'bomb' ? 'bomb' : 'torpedo'
          };
        }
        return out;
      })()
    };
    // 旧形式の戦術セーブ（declaredWars/diplomacy のみ）は正本へ取り込んで削除する
    if (Array.isArray(options.declaredWars) || options.diplomacy) {
      if (!battleState.historical) battleState.historical = {};
      battleState.declaredWars = Array.isArray(options.declaredWars) ? JSON.parse(JSON.stringify(options.declaredWars)) : undefined;
      battleState.diplomacy = options.diplomacy ? JSON.parse(JSON.stringify(options.diplomacy)) : undefined;
    }
    if (battleState.historical) global.SolomonHistorical?.ensureHistoricalSystems?.(battleState);
    // 旧版の戦術ハンドオフ／結果に残る廃止艦級を移行する（戦略側への
    // 帰還適用で旧キーが復活しないように）
    migrateRemovedShipClasses(battleState);
    return battleState;
  }

  // 保存時点の乱数内部状態を埋め込む（戦略→戦術ハンドオフ、戦術途中保存、
  // 戦術結果のいずれでも、再開・帰還後に同じ乱数列の続きから進む）
  const exportBattleState = (state) => {
    const out = JSON.parse(JSON.stringify(state));
    // 地上進撃の判断記録（敵の正確な兵力を含む）は保存へ出さない。
    // 準備・間隔だけを残し、再開後も準備が続くようにする。
    Object.values(out.aiGroundAdvance || {}).forEach((st) => {
      if (!st || typeof st !== 'object') return;
      delete st.decisions; delete st.history;
      (st.launched || []).forEach((x) => { if (x) delete x.men; });
    });
    if (global.SolomonRng?.getState) out.rngState = global.SolomonRng.getState();
    return out;
  };
  const importBattleState = (raw) => {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    // JSONとしては正しくても戦闘データでないもの（{}等）を初期状態の
    // 新規戦闘として黙って始めない。旧ハンドオフも fleets/bases を持つ。
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)
      || !Array.isArray(parsed.fleets) || !Array.isArray(parsed.bases)) {
      throw new Error('戦術データの形式が正しくありません。');
    }
    const battleState = createBattleState(parsed);
    if (Number.isFinite(battleState.rngState)) global.SolomonRng?.setState?.(battleState.rngState);
    else {
      // 旧ハンドオフ（内部状態なし）は時刻由来にせず決定的に再開する
      const seedBase = Number.isFinite(battleState.rngSeed) ? battleState.rngSeed : 20261216;
      global.SolomonRng?.setSeed?.((seedBase + (battleState.currentTurn || 1) * 7919) >>> 0);
    }
    return battleState;
  };

  // ソロモンショートの時刻定義: 第1ターン=1942年8月24日06:00開始、
  // 第72ターン=8月27日05:00〜06:00で、期間は8月27日06:00に終了する
  // （2027-01-01初期配置同時是正で確定）。
  // era（{eraYear, eraMonth, eraDay} または battleState）を渡すと開始日から
  // 経過日を数えて暦日を作る。未指定時はソロモンショート互換で1942年8月24日。
  // 従来は日付が8/24固定で、他月の戦略海戦でも戦術画面に8/24と出ていた。
  function getTurnInfo(turn, maxTurn = global.SolomonConstants.TACTICAL_MAX_TURN, era = null) {
    const safeTurn = Math.max(1, Math.min(maxTurn, Math.floor(turn || 1))), totalHours = 6 + (safeTurn - 1), hour = totalHours % 24;
    const dayOffset = Math.floor(totalHours / 24);
    const start = new Date(Date.UTC(era?.eraYear || 1942, (era?.eraMonth || 8) - 1, era?.eraDay || 24));
    start.setUTCDate(start.getUTCDate() + dayOffset);
    const year = start.getUTCFullYear(), month = start.getUTCMonth() + 1, day = start.getUTCDate();
    const dateText = `${month}/${day} ${String(hour).padStart(2, '0')}:00`;
    const base = { turn: safeTurn, maxTurn, dateText, hour, dayOffset, year, month, day };
    if (hour === 5 || hour === 18) return { ...base, phase: 'twilight', phaseLabel: hour === 5 ? '黎明' : '薄暮', phaseIcon: hour === 5 ? '黎明' : '薄暮' };
    if (hour >= 19 || hour <= 4) return { ...base, phase: 'night', phaseLabel: '夜間', phaseIcon: '夜' };
    return { ...base, phase: 'day', phaseLabel: '昼間', phaseIcon: '昼' };
  }

  // 天候第3段階の1時間刻み版（戦術画面・委任解決用）。戦略移動の
  // applyStormDamage（72時間塊）と同じ考え方で、判定は艦隊・ターン・個体から
  // 決定的に導き本体乱数を消費しない。沈没は入れず区画HPに下限45を残し、
  // 火災・浸水も起こさない。停泊中と潜航中は対象外。
  function weatherHash01(key) {
    let h = 2166136261 >>> 0;
    const str = String(key);
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13;
    return (h >>> 0) / 4294967296;
  }
  function processHourlyWeatherHazard(battleState, playerSide = 'JP') {
    const logs = [];
    const weather = global.SolomonWeather;
    if (!weather?.getWeatherAt || !battleState) return logs;
    const shipApi = global.SolomonShips;
    const turn = battleState.currentTurn || 1;
    (battleState.fleets || []).forEach((f) => {
      if (!f || f.dockedBaseId) return;
      if (f.type === 'SS' && f.subDepth !== 'surface') return;
      if (!(f.ships || []).some((sh) => !sh.sunk)) return;
      const wx = weather.getWeatherAt(f.lat, f.lon);
      const hazard = wx?.hazard || 0;
      if (hazard < 0.3) return;
      // 戦略側の72時間判定（severity = min(1, exposure/18) * hazard）を
      // 1時間あたりの確率へ換算する。exposure は (hazard-0.3)*滞在時間。
      const severity72 = Math.min(1, ((hazard - 0.3) * global.SolomonConstants.STRATEGIC_TURN_HOURS) / 18) * hazard;
      const damaged = [];
      let aircraftLost = 0;
      (f.ships || []).forEach((sh, shipIdx) => {
        if (!sh || sh.sunk) return;
        const role = shipApi?.SHIP_CLASSES?.[sh.classKey]?.role || 'DD';
        const sizeK = ['DD', 'DE', 'PB', 'TP', 'APD'].includes(role) ? 1
          : ['CL', 'CA', 'AMC', 'AO', 'AF', 'LSV', 'CVE', 'CS', 'AV', 'AS', 'AR'].includes(role) ? 0.7
          : role === 'CVL' ? 0.6
          : role === 'SS' ? 0.8 : 0.45;
        const p72 = Math.min(0.8, severity72 * sizeK);
        const pHour = 1 - Math.pow(1 - p72, 1 / global.SolomonConstants.STRATEGIC_TURN_HOURS);
        const shipKey = `${sh.name}|${sh.classKey}|${shipIdx}`;
        const roll = weatherHash01(`storm-dmg-h|${f.id}|${turn}|${wx.hazardStormId || wx.stormId || ''}|${shipKey}`);
        if (roll >= pHour) return;
        if (!Array.isArray(sh.parts) || !sh.parts.length) {
          if (shipApi?.createShipParts) sh.parts = shipApi.createShipParts(sh.classKey, sh.mods);
          else return;
        }
        const candidates = sh.parts.filter((pt) => ['bridge', 'secGun', 'hangar', 'hull', 'propulsion', 'steering', 'comms'].includes(pt.type) && (pt.hp ?? 100) > 45);
        if (!candidates.length) return;
        const buoyancy = shipApi?.SHIP_CLASSES?.[sh.classKey]?.buoyancy || 35;
        const sinkThr = buoyancy <= 30 ? 60 : buoyancy <= 55 ? 48 : 38;
        const avgHp = sh.parts.reduce((a, pt) => a + (pt.hp ?? 100), 0) / Math.max(1, sh.parts.length);
        let dmgBudget = Math.max(0, Math.floor((avgHp - (sinkThr + 2)) * sh.parts.length));
        const pt = candidates[Math.floor(weatherHash01(`storm-part-h|${f.id}|${turn}|${shipKey}`) * candidates.length)];
        const amt = Math.round((2 + severity72 * 6) * (0.7 + weatherHash01(`storm-amt-h|${f.id}|${turn}|${shipKey}`) * 0.6));
        const before = pt.hp ?? 100;
        pt.hp = Math.max(45, before - Math.min(amt, dmgBudget));
        const dealt = Math.max(0, before - pt.hp);
        if (dealt > 0) {
          shipApi?.recordShipDamage?.(sh, 'other', 1, dealt);
          damaged.push(sh.name);
        }
        if (sh.airUnits && typeof sh.airUnits === 'object' && severity72 > 0.45
          && weatherHash01(`storm-air-h|${f.id}|${turn}|${shipKey}`) < 0.02) {
          Object.keys(sh.airUnits).forEach((ak) => {
            const cnt = Math.max(0, sh.airUnits[ak] || 0);
            if (cnt > 0) { sh.airUnits[ak] = cnt - 1; aircraftLost += 1; }
          });
        }
      });
      if ((damaged.length || aircraftLost) && (f.owner === playerSide || isAlliedFaction(f.owner, playerSide))) {
        logs.push(`【荒天損傷】${f.short}は${wx.hazardStormLabel || wx.stormLabel || '台風'}の暴風域中心付近を航行した。${damaged.length ? `${damaged.slice(0, 4).join('・')}${damaged.length > 4 ? `ほか${damaged.length - 4}隻` : ''}が損傷した` : '艦艇の損傷はなかった'}${aircraftLost ? `。艦載機${aircraftLost}機を損耗した` : ''}（荒天だけで沈没はしません。修理が必要です）。`);
      }
    });
    return logs;
  }

  function getFleetSensors(fleet, phase = 'day', factionState = null) {
    // 索敵に必要な集計だけを軽量経路で取る（戦闘艦有無も同じ走査に含む）。
    // 軽量APIが無い旧モジュール構成では従来集計＋別走査へフォールバックする。
    const shipApi = global.SolomonShips;
    const sum = shipApi?.summarizeFleetSensorStats
      ? shipApi.summarizeFleetSensorStats(fleet, factionState)
      : shipApi?.summarizeFleetShips?.(fleet, factionState);
    const techSurfBonus = factionState?.techBonuses?.surfaceRadarBonusNm || 0;
    const techAirBonus = factionState?.techBonuses?.airRadarBonusNm || 0;
    const hasCombatShip = sum?.hasCombatShip ?? (fleet?.ships || []).some((sh) => !sh.sunk && !['TP', 'SS'].includes(global.SolomonShips?.SHIP_CLASSES?.[sh.classKey]?.role || 'DD'));
    const effSurfRadar = Math.max(sum?.maxSurfaceRadarNm || 0, hasCombatShip ? techSurfBonus : 0);
    const effAirRadar = Math.max(sum?.maxAirRadarNm || 0, hasCombatShip ? techAirBonus : 0);
    const totalAsw = sum?.totalAsw || 0;

    if (fleet?.type === 'SS') {
      if (fleet.subDepth === 'surface') {
        const visualNm = phase === 'day' ? 14 : phase === 'twilight' ? 10 : 8;
        return { visualNm, surfaceRadarNm: sum?.maxSurfaceRadarNm || 0, airRadarNm: sum?.maxAirRadarNm || 0, sonarNm: 6, surfaceEffNm: Math.max(visualNm, sum?.maxSurfaceRadarNm || 0), airEffNm: Math.max(visualNm, sum?.maxAirRadarNm || 0), totalAsw };
      }
      const sonarNm = fleet.subDepth === 'deep' ? 4 : 7;
      return { visualNm: sonarNm, surfaceRadarNm: 0, airRadarNm: 0, sonarNm, surfaceEffNm: sonarNm, airEffNm: 0, totalAsw };
    }
    const visualNm = phase === 'day' ? 24 : phase === 'twilight' ? 16 : (getAllianceKey(fleet?.owner) === 'AXIS' ? 13 : 9);
    const aswVal = totalAsw, baseSonar = aswVal > 0 ? Math.min(11, 4 + Math.floor(aswVal / 18)) : 2;
    const sonarNm = fleet?.aswSweepMode ? Math.min(14, baseSonar + 3) : baseSonar;
    return { visualNm, surfaceRadarNm: effSurfRadar, airRadarNm: effAirRadar, sonarNm, surfaceEffNm: Math.max(visualNm, effSurfRadar), airEffNm: Math.max(visualNm, effAirRadar), totalAsw };
  }

  function getBaseAutoGuardRange(base, phase = 'day') {
    if (!base || (base.airbaseLv || 0) <= 0) return 0;
    const radarBonus = (base.facilities?.radar?.lv || 0) * 20;
    if (base.airType === 'watchtower') return getBaseAirSpec(base).rangeNm + radarBonus;
    const baseGuard = base.airType === 'airfield' ? (32 + base.airbaseLv * 5) : base.airType === 'seaplane' ? (28 + base.airbaseLv * 6) : 20;
    return Math.max(radarBonus, Math.round(baseGuard * (phase === 'night' ? 0.55 : phase === 'twilight' ? 0.78 : 1.0)));
  }

  const getEffectiveReconRange = (sourceType, unit, phase = 'day') => sourceType === 'fleet' ? getFleetSensors(unit, phase).surfaceEffNm : getBaseAutoGuardRange(unit, phase);

  // 警戒圏の年代・電探分離（2026-12-28）: 接近する敵航空隊を警戒・緊急
  // 発進の対象にする圏。従来は基地=哨戒圏+60nm・艦隊=対空センサー+40nm・
  // 防空=昼60nmが全年代共通で、1935年の目視・聴音網でも電探時代と同じ
  // 約50分の警告になっていた。目視網の基礎圏は年代アンカーで狭く始め、
  // 電探（基地施設／艦載対空電探）がある場合だけ電探到達圏を主にする。
  // CIC・戦闘機管制等のドクトリンボーナスは電探なしでは半分だけ効く
  // （管制組織だけでは探知距離は伸びない）。哨戒機が実際に飛んでいれば
  // 外周哨戒として上乗せする。入力は自軍センサー性能だけで、敵の任務
  // 種別・真の目標・編隊名は読まない。
  const WARNING_ERA_ANCHORS = {
    visualNetNm: [[1935, 20], [1939, 23], [1941, 25], [1942, 27], [1944, 30], [1948, 35]],
    fleetVisualNm: [[1935, 45], [1941, 50], [1942, 52], [1944, 55], [1948, 60]],
    radarEraMul: [[1935, 0.3], [1938, 0.5], [1940, 0.75], [1941, 0.9], [1942, 1.0], [1944, 1.15], [1948, 1.3]],
    picketNm: [[1935, 15], [1941, 18], [1942, 20], [1944, 30], [1948, 38]]
  };
  const warningEraValue = (eraYear, anchors) => {
    const y = Number.isFinite(eraYear) ? eraYear : 1942;
    if (y <= anchors[0][0]) return anchors[0][1];
    for (let i = 1; i < anchors.length; i++) {
      if (y <= anchors[i][0]) {
        const [y0, v0] = anchors[i - 1], [y1, v1] = anchors[i];
        return v0 + (v1 - v0) * (y - y0) / (y1 - y0);
      }
    }
    return anchors[anchors.length - 1][1];
  };
  const warningRadarEraMul = (eraYear) =>
    warningEraValue(Number.isFinite(eraYear) ? eraYear : 1942, WARNING_ERA_ANCHORS.radarEraMul);
  // opts: { eraYear, phase, factionState, patrolAir (哨戒機が飛んでいるか) }
  // 監査2026-12-28: 夜間目視は昼の約1/3（電探なし夜間警戒は実質崩壊）、
  // 監視哨は専用圏のみ、電探フロアの二重計上を除去、CIC満額条件を
  // 基地・艦隊で「電探圏＞目視圏」に統一、潜航SS・空艦隊は0。
  function airWarningRangeNm(sourceType, unit, opts = {}) {
    if (!unit) return 0;
    const eraYear = Number.isFinite(opts.eraYear) ? opts.eraYear : 1942;
    const phase = opts.phase || 'day';
    const phaseMul = phase === 'night' ? 0.35 : phase === 'twilight' ? 0.65 : 1.0;
    const doctrineBonus = Math.min(60, Math.max(0,
      Number(opts.factionState?.reconDoctrine?.airDefenseDetectBonusNm) || 0));
    const patrolBonus = opts.patrolAir ? (phase === 'night' ? 5 : 10) : 0;
    if (sourceType === 'base') {
      const radarLv = Math.min(5, Math.max(0, unit.facilities?.radar?.lv || 0));
      if (unit.airType === 'watchtower') {
        // 監視哨は目視報告が基本で、電探分にも年代係数を掛ける
        return Math.round(Math.max((getBaseAirSpec(unit)?.rangeNm || 18) * phaseMul,
          radarLv * 20 * warningRadarEraMul(eraYear)));
      }
      if ((unit.airbaseLv || 0) <= 0) return 0;
      const baseGuard = unit.airType === 'airfield' ? (32 + unit.airbaseLv * 5)
        : unit.airType === 'seaplane' ? (28 + unit.airbaseLv * 6) : 20;
      const visualNm = (baseGuard
        + warningEraValue(eraYear, WARNING_ERA_ANCHORS.visualNetNm)) * phaseMul;
      // 基地電探は施設Lv×35nmが到達値。年代係数で初期型の短さを表し、
      // 前進配置・中継分を上乗せする。夜間も電探は縮まない。
      const radarNm = radarLv > 0
        ? radarLv * 35 * warningRadarEraMul(eraYear) + baseGuard * 0.45
        : 0;
      const bonus = doctrineBonus * (radarNm > visualNm ? 1 : 0.5);
      return Math.round(Math.max(visualNm, radarNm) + bonus + patrolBonus);
    }
    if (!(unit.ships || []).some((sh) => sh && !sh.sunk)) return 0;
    if (unit.type === 'SS' && unit.subDepth !== 'surface') return 0;
    const sensors = getFleetSensors(unit, phase, opts.factionState || null);
    const visualNm = Math.max(sensors.visualNm * phaseMul,
      warningEraValue(eraYear, WARNING_ERA_ANCHORS.fleetVisualNm) * phaseMul);
    // 艦載電探は年代ゲート済みだが、eraYear指定と大域年代がずれた場合の
    // 先取り防止に1940年未満は電探分を数えない
    const shipRadarNm = eraYear >= 1940 ? sensors.airRadarNm : 0;
    const radarNm = shipRadarNm > 0
      ? shipRadarNm * warningRadarEraMul(eraYear)
        + warningEraValue(eraYear, WARNING_ERA_ANCHORS.picketNm)
      : 0;
    const bonus = doctrineBonus * (radarNm > visualNm ? 1 : 0.5);
    return Math.round(Math.max(visualNm, radarNm) + bonus + patrolBonus);
  }
  // 自軍・同盟の哨戒／索敵飛行隊が近傍を飛んでいるか（外周哨戒の有無）。
  // 敵飛行隊の情報は読まない。
  function hasPatrolAirNear(flights, owner, unit, radiusNm = 180) {
    if (!unit || !Array.isArray(flights)) return false;
    return flights.some((fl) => fl && (fl.mission === 'recon' || fl.mission === 'asw')
      && (fl.status === 'outbound' || fl.status === 'crossleg')
      && Object.values(fl.squadrons || {}).reduce((a, c) => a + Math.max(0, Number(c) || 0), 0) > 0
      && (fl.delayTurns || 0) <= 0
      && (fl.owner === owner || isAlliedFaction(fl.owner, owner))
      && Number.isFinite(fl.lat) && Number.isFinite(fl.lon)
      && calcNauticalMiles(unit.lat, unit.lon, fl.lat, fl.lon) <= radiusNm);
  }

  function calcFleetRouteStats(fleet, waypointsOverride, factionState = null, opts = {}) {
    const wps = waypointsOverride !== undefined ? waypointsOverride : (fleet?.waypoints || []);
    if (!fleet || !wps.length) return { nm: 0, hours: 0, fuelCost: 0, outOfFuel: false };
    const { speedKt, fuelPerHour: rawFuelPerHour } = getFleetMovementSpec(fleet, factionState), nm = calcSeaRouteNm(fleet.lat, fleet.lon, wps);
    // 戦略移動の実消費は0.35倍＋随伴油槽船燃料込み。戦術画面は全額基準。
    const fuelPerHour = opts?.strategic ? rawFuelPerHour * 0.35 : rawFuelPerHour;
    // 天候第2段階: 経路を標本化して所要時間・燃料へ荒天の遅れを反映する
    // （現在の天候が続く前提の見積もり。潜航中の潜水艦は影響なし）。
    const submerged = fleet.type === 'SS' && fleet.subDepth !== 'surface';
    let rawHours = 0, fuelRaw = 0, worstNavMul = 1;
    let prev = [fleet.lat, fleet.lon];
    wps.forEach((wp) => {
      const dist = calcNauticalMiles(prev[0], prev[1], wp[0], wp[1]);
      const steps = Math.max(1, Math.ceil(dist / 150));
      for (let i = 0; i < steps; i++) {
        const t = (i + 0.5) / steps;
        const wx = submerged ? null
          : global.SolomonWeather?.getWeatherAt?.(prev[0] + (wp[0] - prev[0]) * t, global.SolomonConstants.interpLon(prev[1], wp[1], t));
        const navMul = Math.max(0.1, wx?.navMul ?? 1);
        worstNavMul = Math.min(worstNavMul, navMul);
        const segHours = (dist / steps) / Math.max(1, speedKt * navMul);
        rawHours += segHours;
        fuelRaw += segHours * fuelPerHour * Math.max(0.5, wx?.fuelMul ?? 1);
      }
      prev = wp;
    });
    const fuelCost = Math.round(fuelRaw);
    // 見積もりも実移動と同じ燃料会計（艦隊燃料＋積載燃料×移送倍率、
    // 荒天中止域は積載分0、タンク余剰は加算しない）で判定する
    const usable = fleetUsableFuel(fleet);
    return { nm, hours: nm > 0 ? Math.max(0.1, Number(rawHours.toFixed(1))) : 0, fuelCost,
      usableFuel: usable.total, cargoFuel: usable.cargoFuel,
      outOfFuel: fuelCost > usable.total, weatherNavMul: Number(worstNavMul.toFixed(3)) };
  }

  const FACTION_META = {
    JP: ['日本軍', '#ff6b6b'], US: ['米軍', '#5ca8ff'], IT: ['イタリア軍', '#4ade80'], UK: ['英軍', '#38bdf8'],
    NL: ['蘭軍', '#fb923c'], DE: ['独軍', '#a3a3a3'], AU: ['豪軍', '#34d399'], CN: ['中華民国軍', '#60a5fa'],
    CCP: ['中共軍', '#f87171'], MAN: ['満州国軍', '#facc15'], TH: ['タイ軍', '#c084fc'], FR: ['仏印軍', '#e879f9'], SU: ['ソ連軍', '#dc2626']
  };
  const ownerLabel = (o) => FACTION_META[o]?.[0] || '未占領／中立';
  const ownerColor = (o) => FACTION_META[o]?.[1] || '#93a8bd';

  global.SolomonLogistics = {
    ALL_FACTIONS, isPlayableFaction, getAllianceKey, getAlliedOwners, isAlliedFaction, isFriendlyFaction, isEnemyFaction, areFactionsAtWar, relationOf,
    DEFAULT_WITHDRAWAL_ZONES, findWithdrawalZoneForFleet, withdrawFleetFromTheater,
    SUPPLY_TYPES, getAllResourceTypes, getResourceLabel, is12ResourceBase, getFleetFuelRatio,
    getFleetAvailableOilerFuel, consumeFleetOilerFuel, findNearbyOilerFleets, refuelFleetAtSea,
    syncSunkShipRecords,
    fleetUsableFuel, consumeFleetUsableFuel, aiRefuelFromNearbyOiler,
    AIRBASE_TYPES, get LAND_TERRAIN_TYPES() { return getGroundApi().LAND_TERRAIN_TYPES || {}; },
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
    getEraMaxShips, bases, isBaseKnownTo, getBaseMaxStock, capOf, getBaseById: (id, baseList = bases) => baseList.find((b) => b.id === id),
    ensureBaseIntel, clearBaseEstimateOnOwnerChange, recordBaseIntelSnapshot, groundBattleViewForObserver, updateStrategicBaseIntel, estimateBaseForObserver, dockyardActivityLabel, approxAirLossText, approxMenText, claimedCountBucket, approxCountText, approxDistanceText, maskCombatLogLine, sanitizeBattleReports, claimBiasRate, claimedLossValue, airThreatLevelOf, runwayDamageBandLabel, SUPPLY_BAND_LABELS, supplyBandOfRate, estimateErrorModel, intelEstimateDraw, intelEstimateNoise, estimateFleetPositionOffset, applyFleetPositionOffset, sigintBearingEstimate, baseDisclosureForObserver, isOverviewDisclosure, isFriendlyDisclosureBase, fortBandLabel, minefieldBandLabel, INTEL_BANDS, overviewEstimateValue, overviewCountText, INFO_LOG_SCOPES, classifyInfoLogScope, pushScopedInfoLog, ESTIMATE_OVER_BIAS, supplyBandWithError, airCountWithError, intelBandWithError, scaleMidWithError, INTEL_FRESHNESS, PUBLIC_DOCKYARD_IDS, intelFreshnessWeight, intelAgeTurns, dockyardIntelStatus, isDockyardKnownTo, getBaseAirSpec, summarizeBaseDefense, BASE_TERRAIN_TRAITS, getBaseTerrainTrait, BASE_INDUSTRY_TRAITS, getBaseIndustryTrait, BASE_PORT_TRAITS, getBasePortTrait, BASE_CLIMATE_TRAITS, getBaseClimateTrait, BASE_TRANSPORT_TRAITS, getBaseTransportTrait, BASE_PROVISION_TRAITS, getBaseProvisionTrait, BASE_HISTORY_TRAITS, getBaseHistoryTrait, BASE_CIVIC_TRAITS, getBaseCivicTrait, getBasePersonalityAiFactors, getBaseAutoGuardRange, getFleetSensors, airWarningRangeNm, hasPatrolAirNear, warningRadarEraMul,
    processDailyBaseLogistics, processHourlyBaseRepairs, processSubmarineHourlyCycle, processHourlyWeatherHazard, syncBaseFuelTotal,
    AIR_REPAIR_BALANCE, AIR_REPAIR_PARTS_TARGET, airRepairWaitingCount, airRepairPartsNeed, normalizeAirRepairQueue, airRepairQueueCount, baseAirHeldCount, airRepairCapacityOf, airRepairNextTurnReturnCount, applyParkedAirDamage, processAirRepairTurn, CARRIER_AIR_REPAIR_BALANCE, splitAirCombatLoss, splitAirCombatLossCount, enqueueAirRepairDamage, normalizeShipAirRepairQueue, shipAirHeldCount, shipAirRepairCapacityOf, shipAirSparePartsCap, replenishShipAirSpareParts, applyCarrierDeckDamage, processShipAirRepairTurn, shipAirRepairNextTurnReturnCount, shipAirRepairQueueMaxTotal, normalizeAirFlightCounts, ensureShipAirSpareParts, takePendingAirScrap, exportPendingAirScrap, importPendingAirScrap, recordAirScrap, baseScrapShares, foreignAirRepairCountByOwner, shipAirRepairCapacityBonus,
    airFacilityLvOf, findNearbyFriendlyBase, findNearbyFriendlyBases, canUnloadAtFriendlyBase, findNearbyFriendlyUnloadBase, findNearbyFriendlyUnloadBases, findNearbyEnemyBase, findNearbyEnemyBases, findNearbyLandingTarget, findNearbyLandingTargets, findNearbyMergeableFleets,
    RIVER_CLASS_LABELS, RIVERINE_COASTAL_MAX_NM, RIVER_DEPLOY_LABELS, RIVER_ASSEMBLY_PORT_IDS, shipCanUseRiverClass, canFleetDock, fleetRiverineShips, shipCoastalMaxNm, fleetCoastalMaxNm, riverDeployQuote, riverDeployCandidates, isRiverDeployCandidate, resolveRiverDeployBase, canFleetUseRouteEdge, riverineSeaTapCheck, planFleetRouteToBase,
    RIVER_DOWNSTREAM_PORT, riverLandingCapMen, riverDownstreamChain, riverLandingCheck, riverPortFrozen, riverFrozenReason,
    TREATY_PORT_IDS, isTreatyPortBase, canFleetTreatyDock,
    hasConvoyEscortShip, setConvoyTacticalFlag, getFleetCargoCapacity, getFleetUsedCargoWeight, loadCargoAndTroopsToFleet,
    resupplyFleetAtBase, unloadFleetCargoToBase, captureBase, applyNeutralViolationPenalty,
    RAT_TRANSPORT_BALANCE, ratTransportQuote, ratTransportCandidates, ratTransportCandidateInfo,
    startRatTransport, cancelRatTransport, processRatTransports,
    startLandMarch: (...a) => getGroundApi().startLandMarch?.(...a),
    landMarchQuote: (...a) => getGroundApi().landMarchQuote?.(...a),
    resolveBaseGroundBattle: (...a) => getGroundApi().resolveBaseGroundBattle?.(...a),
    getUnitBranchProfile: (...a) => getGroundApi().getUnitBranchProfile?.(...a),
    getEffectiveOperationOrder: (...a) => getGroundApi().getEffectiveOperationOrder?.(...a),
    setOperationOrder: (...a) => getGroundApi().setOperationOrder?.(...a),
    getBattleTerrain: (...a) => getGroundApi().getBattleTerrain?.(...a),
    getBreakthroughPhase: (...a) => getGroundApi().getBreakthroughPhase?.(...a),
    setReserve: (...a) => getGroundApi().setReserve?.(...a),
    processHourlyGroundOperations: (...a) => getGroundApi().processHourlyGroundOperations?.(...a),
    spawnReinforcementFleets, cloneFleetDef,
    createDefaultIntelCatalog, ensureIntelCatalog, recordCatalogIntel,
    createBattleState, exportBattleState, importBattleState, migrateRemovedShipClasses, migrateRemovedIfRefits, migrateRemovedZeroIfRefits, migrateYamatoArmamentStages,
    ensureFleetIntel, getFleetMovementSpec, getTurnInfo, getEffectiveReconRange, calcFleetRouteStats,
    ownerLabel, ownerColor,
    calcNauticalMiles, calcDestinationPoint, calcPointToSegmentNm, calcBearingDeg, bearingToCompass
  };

  // 分割モジュールが先に読み込まれていた場合も統合
  if (global.SolomonReconCombat) Object.assign(global.SolomonLogistics, global.SolomonReconCombat);
  if (global.SolomonTacticalAI) Object.assign(global.SolomonLogistics, global.SolomonTacticalAI);
  if (global.SolomonStrategicEconomy) Object.assign(global.SolomonLogistics, global.SolomonStrategicEconomy);
})(window);