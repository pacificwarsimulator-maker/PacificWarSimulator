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
  const phaseScale = (phase) => phase === 'night' ? 0.35 : phase === 'twilight' ? 0.70 : 1.0;

  // 11陣営・同盟グループ定義（AXIS: 枢軸陣営 / ALLIES: 連合陣営）
  const ALL_FACTIONS = ['JP', 'US', 'UK', 'NL', 'AU', 'IT', 'DE', 'CN', 'CCP', 'MAN', 'TH'];
  const FACTION_ALLIANCES = { AXIS: ['JP', 'IT', 'DE', 'MAN', 'TH'], ALLIES: ['US', 'UK', 'NL', 'AU', 'CN', 'CCP'] };
  const isPlayableFaction = (o) => ALL_FACTIONS.includes(o);
  const getAllianceKey = (side = 'JP') => FACTION_ALLIANCES.AXIS.includes(side) ? 'AXIS' : FACTION_ALLIANCES.ALLIES.includes(side) ? 'ALLIES' : 'NEUTRAL';
  const getAlliedOwners = (side = 'JP') => {
    const ak = getAllianceKey(side);
    return ak === 'NEUTRAL' ? [] : (FACTION_ALLIANCES[ak] || []).filter((o) => o !== side);
  };
  const getEnemyOwners = (side = 'JP') => {
    const ak = getAllianceKey(side);
    return ak === 'NEUTRAL' ? [] : [...(FACTION_ALLIANCES[ak === 'AXIS' ? 'ALLIES' : 'AXIS'] || [])];
  };
  const isAlliedFaction = (a, b) => Boolean(a && b && a !== 'NEUTRAL' && b !== 'NEUTRAL' && getAllianceKey(a) === getAllianceKey(b));
  const isEnemyFaction = (a, b) => Boolean(a && b && a !== 'NEUTRAL' && b !== 'NEUTRAL' && getAllianceKey(a) !== getAllianceKey(b));

  // 年代・月に応じた陣営間の交戦状態判定（平時期間中の誤交戦を防止）
  function areFactionsAtWar(sideA, sideB, eraYear = 1942, eraMonth = 8) {
    if (!isEnemyFaction(sideA, sideB)) return false;
    const pair = [sideA, sideB];
    const hasChina = pair.includes('CN') || pair.includes('CCP');
    const hasAxisAsia = pair.includes('JP') || pair.includes('MAN') || pair.includes('TH');
    const hasWesternAllies = pair.includes('US') || pair.includes('UK') || pair.includes('NL') || pair.includes('AU');
    const hasEuropeanAxis = pair.includes('DE') || pair.includes('IT');

    if (hasChina && hasAxisAsia) {
      return eraYear > 1937 || (eraYear === 1937 && eraMonth >= 7);
    }
    if (hasEuropeanAxis && hasWesternAllies) {
      if (pair.includes('US')) return eraYear > 1941 || (eraYear === 1941 && eraMonth >= 12);
      if (pair.includes('IT')) return eraYear > 1940 || (eraYear === 1940 && eraMonth >= 6);
      return eraYear > 1939 || (eraYear === 1939 && eraMonth >= 9);
    }
    if (hasAxisAsia && hasWesternAllies) {
      return eraYear > 1941 || (eraYear === 1941 && eraMonth >= 12);
    }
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
    return zList
      .filter((z) => z.owner === fleet.owner || isAlliedFaction(z.owner, fleet.owner))
      .map((z) => ({ zone: z, distNm: calcNauticalMiles(fleet.lat, fleet.lon, z.lat, z.lon) }))
      .filter((x) => x.distNm <= (x.zone.radiusNm || 32))
      .sort((a, b) => a.distNm - b.distNm)[0] || null;
  }

  function withdrawFleetFromTheater(fleet, battleState, zone = null, reasonText = '') {
    if (!fleet || !battleState) return { ok: false, reason: '艦隊または戦場データが見つかりません。' };
    const aliveShips = (fleet.ships || []).filter((sh) => !sh.sunk);
    if (!aliveShips.length) return { ok: false, reason: '稼働艦が存在しないため離脱できません。' };

    const targetZone = zone || findWithdrawalZoneForFleet(fleet, battleState.withdrawalZones)?.zone;
    if (!targetZone && !fleet.withdrawDest) {
      return { ok: false, reason: '自軍の戦域離脱海域（破線サークル内）へ到達していません。' };
    }
    const destLabel = targetZone?.short || fleet.withdrawDest || '後方根拠地';

    const redirectedAir = [];
    if (Array.isArray(battleState.airFlights)) {
      const friendlyAirBases = (battleState.bases || []).filter((b) => (b.owner === fleet.owner || isAlliedFaction(b.owner, fleet.owner)) && (b.airbaseLv || 0) > 0 && (b.runwayDamage || 0) < 85);
      battleState.airFlights.forEach((fl) => {
        if (fl.originType === 'fleet' && fl.originId === fleet.id) {
          const nearestB = friendlyAirBases.sort((a, b) => calcNauticalMiles(fl.lat, fl.lon, a.lat, a.lon) - calcNauticalMiles(fl.lat, fl.lon, b.lat, b.lon))[0];
          if (nearestB) {
            fl.originType = 'base';
            fl.originId = nearestB.id;
            redirectedAir.push(`${fl.shortName || fl.name}→${nearestB.short}`);
          }
        }
      });
    }

    if (!Array.isArray(battleState.withdrawnFleets)) battleState.withdrawnFleets = [];
    const archived = JSON.parse(JSON.stringify(fleet));
    archived.withdrawnTurn = battleState.currentTurn || 1;
    archived.withdrawnZoneId = targetZone?.id || null;
    archived.withdrawnDestName = destLabel;
    archived.withdrawnTargetBaseId = targetZone?.targetBaseId || null;
    archived.withdrawReason = reasonText || '戦域離脱';
    archived.waypoints = [];
    battleState.withdrawnFleets.push(archived);

    battleState.fleets = (battleState.fleets || []).filter((fl) => fl.id !== fleet.id);
    return {
      ok: true,
      destLabel,
      shipCount: aliveShips.length,
      shipNames: aliveShips.map((sh) => sh.name),
      redirectedAir
    };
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

  const mkTech = (key, name, minYear, requiredDays, prereq, effect, desc) => ({ key, name, minYear, requiredDays, prereq, effect, desc });
  const mkDoc = (key, name, minYear, costPts, prereq, extra, desc) => ({ key, name, minYear, costPts, prereq, ...extra, desc });

  const TECH_TREE_DEFS = {
    JP: [
      mkTech('jp_torp_mod2', '九一式航空魚雷 改二実用化', 1938, 210, [], { torpedoKey: 'type91_mod2' }, '安定枠板と浅深度航走機構の完成'),
      mkTech('jp_25mm_aa_net', '九六式25mm機銃量産・対空弾幕網', 1937, 180, [], { shipAaMul: 1.08, baseAaMul: 1.10 }, '艦艇・基地の対空機関砲配備を拡充'),
      mkTech('jp_midget_sub', '特殊潜航艇（甲標的）実戦化', 1941, 200, [], { unlockUnit: 'kohyoteki_ss' }, '母潜・基地発進による泊地隠密奇襲が可能'),
      mkTech('jp_radar_mark21', '二一号・二二号電探開発', 1941, 270, ['jp_25mm_aa_net'], { shipAaMul: 1.14, shipAswMul: 1.08 }, '艦載対空・水上警戒電探の戦列配備'),
      mkTech('jp_torp_mod3', '九一式航空魚雷 改三（炸薬増量）', 1942, 240, ['jp_torp_mod2'], { torpedoKey: 'type91_mod3' }, '大型艦の装甲帯突破力を強化'),
      mkTech('jp_asw_sonar93', '九三式水中聴音機・三式爆雷', 1941, 210, [], { shipAswMul: 1.24 }, '駆逐艦・海防艦の深深度対潜探知と爆雷威力を向上'),
      mkTech('jp_maruyu_transport', '三式潜航輸送艇（まるゆ）量産', 1943, 210, [], { unlockUnit: 'maruyu_ss' }, '封鎖孤島への隠密潜航物資輸送（モグラ輸送）を実現'),
      mkTech('jp_i400_seiran', '伊400型潜特型＆特殊攻撃機「晴嵐」', 1944, 320, ['jp_midget_sub'], { unlockUnit: 'i400_ss' }, '晴嵐3機搭載の水中空母による超長距離隠密奇襲'),
      mkTech('jp_torp_mod7', '九一式航空魚雷 改七（高高度高速投下）', 1944, 300, ['jp_torp_mod3'], { torpedoKey: 'type91_mod7' }, '420kg炸薬・高速雷撃対応型'),
      mkTech('jp_12cm_rocket_aa', '12cm噴進砲・三式焼霰弾対空網', 1944, 270, ['jp_radar_mark21'], { shipAaMul: 1.28, baseAaMul: 1.24, amphibPrepEffMul: 1.15 }, '艦隊防空火力および対地支援弾幕の濃密化')
    ],
    US: [
      mkTech('us_5in38_fcs', '5インチ38口径両用砲＆Mk37射撃盤', 1938, 210, [], { shipAaMul: 1.12, baseAaMul: 1.10, amphibPrepEffMul: 1.12 }, '高精度対空・対地レーダー連動射撃指揮装置の配備'),
      mkTech('us_cxam_sg_radar', 'CXAM対空電探＆SGマイクロ波水上電探', 1941, 260, ['us_5in38_fcs'], { shipAaMul: 1.20, shipAswMul: 1.12 }, '夜間・悪天候下での精密水上測距と早期警戒を実現'),
      mkTech('us_seabees_heavy', '海軍建設大隊（シービーズ）重機設営工兵', 1941, 180, [], { machineryMul: 1.35 }, 'ブルドーザー・グレーダーによる滑走路急速設営・復旧'),
      mkTech('us_bofors_oerlikon', 'ボフォース40mm＆エリコン20mm大量配備', 1942, 220, ['us_5in38_fcs'], { shipAaMul: 1.32, baseAaMul: 1.25 }, '近接防空火網の飛躍的強化'),
      mkTech('us_mk13_improved', 'Mk13航空魚雷 安定尾翼・長帽改良', 1942, 210, [], { torpedoKey: 'mk13_improved' }, '高速・高高度投下時の不発と深度暴走を解消'),
      mkTech('us_mk14_torp_fix', 'Mk14潜水艦魚雷 磁気信管・深度調整改良', 1943, 220, [], { subTorpFix: true }, '潜水艦用Mk14魚雷の早期爆発・深度過深不具合を解消'),
      mkTech('us_hedgehog_asw', 'ヘッジホッグ前方投射対潜弾＆対潜電探', 1943, 240, ['us_cxam_sg_radar'], { shipAswMul: 1.35 }, 'ソナー探知を維持したまま深々度潜水艦へ集中対潜弾投射'),
      mkTech('us_vt_fuze', 'VT信管（近接信管）実用配備', 1943, 300, ['us_cxam_sg_radar', 'us_bofors_oerlikon'], { shipAaMul: 1.52, baseAaMul: 1.38 }, '対空砲弾の自動近接起爆により迎撃効率が劇的向上'),
      mkTech('us_mk13_late', 'Mk13航空魚雷 後期完成型', 1944, 260, ['us_mk13_improved'], { torpedoKey: 'mk13_late' }, '信頼性と雷速を極限まで高めた後期型')
    ]
  };

  const DOCTRINE_TREE_DEFS = {
    JP: [
      mkDoc('jp_doc_night_torp', '夜間水雷強襲・梯形陣突撃戦術', 1937, 35, [], { formationKey: 'echelon', bonus: { torpMul: 1.12, nightHitMul: 1.12 }, amphibPrep: { nightLandingBonus: 1.25 } }, '夜間梯形陣での酸素魚雷一斉射撃と夜間奇襲揚陸練度を強化'),
      mkDoc('jp_doc_sub_screen', '潜水艦散開線哨戒・漸減邀撃ドクトリン', 1938, 30, [], { maxSubmarines: 1 }, '単艦広域散開による敵機動部隊の早期捕捉と一撃離脱雷撃'),
      mkDoc('jp_doc_carrier_mass', '航空艦隊集中運用・アウトレンジ戦法', 1940, 45, [], { formationKey: 'double_column', bonus: { capMul: 1.08, evasionMul: 1.06 } }, '複数空母の攻撃隊同時発進と艦隊運動を体系化'),
      mkDoc('jp_doc_ring_aa', '輪型陣対空防御・直掩管制改善', 1942, 65, ['jp_doc_carrier_mass'], { formationKey: 'ring', bonus: { aaMul: 1.15, capMul: 1.12 } }, '米機動部隊との空母戦の戦訓から輪型陣防空を改善'),
      mkDoc('jp_doc_amphib_support', '逆上陸支援射撃・戦艦対地砲撃戦訓', 1942, 55, [], { amphibPrep: { allowedRoles: ['DD', 'CL', 'CA', 'BB'], efficiencyMul: 1.15, suppressHours: 4 } }, '飛行場・水際陣地砲撃の戦訓により、戦艦を含む支援砲撃と水際制圧を体系化'),
      mkDoc('jp_doc_wolfpack', '通商破壊・潜水艦群狼戦術（ウルフパック）', 1942, 60, [], { maxSubmarines: 3 }, 'IF戦訓分岐：最大3隻までの潜水隊編成と船団包囲雷撃を解禁'),
      mkDoc('jp_doc_asw_convoy', '海上護衛総司令部・対潜掃討戦訓', 1943, 75, [], { formationKey: 'dispersed', bonus: { aswMul: 1.24, evasionMul: 1.08 } }, '通商破壊戦の戦訓に基づく船団散開・対潜制圧')
    ],
    US: [
      mkDoc('us_doc_fdo_ring', 'FDO戦闘機管制・輪型陣防空ドクトリン', 1941, 35, [], { formationKey: 'ring', bonus: { aaMul: 1.16, capMul: 1.18 } }, 'レーダー誘導による直掩戦闘機管制と空母輪型陣の確立'),
      mkDoc('us_doc_amphib_fire', '海兵隊水陸両用・事前艦砲支援ドクトリン', 1941, 40, [], { amphibPrep: { allowedRoles: ['DD', 'CL', 'CA', 'BB'], efficiencyMul: 1.22, mineClearProb: 0.25, suppressHours: 5 } }, '観測機連携による戦艦・巡洋艦の事前準備砲撃と駆逐艦の機雷掃海を標準化'),
      mkDoc('us_doc_radar_gunnery', 'SG水上電探夜間先制射撃ドクトリン', 1942, 55, [], { formationKey: 'line_ahead', bonus: { gunMul: 1.12, nightHitMul: 1.22 }, radarFirstStrikeProb: 0.58 }, '夜戦の戦訓を反映し、電探測距による夜間先制砲撃を徹底'),
      mkDoc('us_doc_wolfpack', '群狼作戦（Coordinated Attack Group）', 1943, 60, [], { maxSubmarines: 3 }, 'レーダー連携による最大3隻までの潜水隊編成・同時集中雷撃を解禁'),
      mkDoc('us_doc_sfcp_assault', '統合火力支援班（SFCP）・要塞破砕戦訓', 1943, 70, ['us_doc_amphib_fire'], { amphibPrep: { allowedRoles: ['DD', 'CL', 'CA', 'BB', 'APD'], efficiencyMul: 1.48, mineClearProb: 0.45, suppressHours: 6 } }, '上陸戦の戦訓によりトーチカ直接射撃とロケット弾近接制圧を確立'),
      mkDoc('us_doc_taskforce_multi', '高速空母任務部隊（TF38/58型）輪型統合', 1943, 75, ['us_doc_fdo_ring'], { formationKey: 'ring', bonus: { aaMul: 1.28, capMul: 1.25, evasionMul: 1.08 } }, '複数空母群の相互防空傘と集中打撃ドクトリン'),
      mkDoc('us_doc_hunter_killer', 'ハンターキラー対潜掃討ドクトリン', 1943, 65, [], { formationKey: 'double_column', bonus: { aswMul: 1.30 } }, '護衛駆逐艦と哨戒機の連携による潜水艦包囲撃滅戦術')
    ]
  };

  const getTreeBaseSide = (side = 'JP') => TECH_TREE_DEFS[side] ? side : (getAllianceKey(side) === 'AXIS' ? 'JP' : 'US');

  function ensureFactionProgression(factionState, side = 'JP', eraYear = 1942) {
    if (!factionState || typeof factionState !== 'object') return;
    const baseSide = getTreeBaseSide(side);
    if (!factionState.techBonuses) factionState.techBonuses = {};
    if (!factionState.doctrine) factionState.doctrine = { formationBonuses: {} };
    if (!factionState.doctrine.formationBonuses) factionState.doctrine.formationBonuses = {};
    if (!Array.isArray(factionState.unlockedTechs)) factionState.unlockedTechs = (TECH_TREE_DEFS[baseSide] || []).filter((t) => t.minYear < eraYear).map((t) => t.key);
    if (!Array.isArray(factionState.unlockedDoctrines)) factionState.unlockedDoctrines = (DOCTRINE_TREE_DEFS[baseSide] || []).filter((d) => d.minYear < eraYear && d.key !== 'jp_doc_wolfpack').map((d) => d.key);
    if (!factionState.techProgress || typeof factionState.techProgress !== 'object') factionState.techProgress = {};
    if (!Array.isArray(factionState.activeResearchKeys)) factionState.activeResearchKeys = [];
    if (typeof factionState.doctrinePoints !== 'number') factionState.doctrinePoints = eraYear >= 1942 ? 25 : 5;
    recalculateFactionModifiers(factionState, side);
  }

  function recalculateFactionModifiers(factionState, side = 'JP') {
    if (!factionState) return;
    const baseSide = getTreeBaseSide(side);
    const tb = { shipAaMul: 1, shipAswMul: 1, baseAaMul: 1, machineryMul: 1, amphibPrepEffMul: 1, subTorpFix: false };
    let torpKey = baseSide === 'JP' ? 'type91_mod2' : 'mk13_early';
    (TECH_TREE_DEFS[baseSide] || []).forEach((node) => {
      if (!(factionState.unlockedTechs || []).includes(node.key)) return;
      const ef = node.effect || {};
      ['shipAaMul', 'shipAswMul', 'baseAaMul', 'machineryMul', 'amphibPrepEffMul'].forEach((k) => { if (ef[k]) tb[k] = Math.max(tb[k], ef[k]); });
      if (ef.subTorpFix) tb.subTorpFix = true;
      if (ef.torpedoKey) torpKey = ef.torpedoKey;
    });
    factionState.torpedoKey = factionState.manualTorpedoKey || torpKey;
    factionState.techBonuses = { ...factionState.techBonuses, ...tb, torpedoKey: factionState.torpedoKey };

    const fb = {};
    let radarProb = baseSide === 'US' ? 0.25 : 0.10, maxSubs = 1;
    const amphibPrep = baseSide === 'US'
      ? { allowedRoles: ['DD', 'CL', 'CA', 'BB'], efficiencyMul: 1.15, mineClearProb: 0.20, suppressHours: 4, nightLandingBonus: 1.0 }
      : { allowedRoles: ['DD', 'CL', 'CA'], efficiencyMul: 0.85, mineClearProb: 0.0, suppressHours: 3, nightLandingBonus: 1.22 };

    (DOCTRINE_TREE_DEFS[baseSide] || []).forEach((node) => {
      if (!(factionState.unlockedDoctrines || []).includes(node.key)) return;
      if (node.formationKey && node.bonus) {
        const cur = fb[node.formationKey] || {}, next = { ...cur };
        Object.entries(node.bonus).forEach(([bk, val]) => { next[bk] = Math.max(cur[bk] || 1, val); });
        fb[node.formationKey] = next;
      }
      if (node.amphibPrep) {
        if (Array.isArray(node.amphibPrep.allowedRoles)) amphibPrep.allowedRoles = Array.from(new Set([...amphibPrep.allowedRoles, ...node.amphibPrep.allowedRoles]));
        ['efficiencyMul', 'mineClearProb', 'suppressHours', 'nightLandingBonus'].forEach((k) => { if (typeof node.amphibPrep[k] === 'number') amphibPrep[k] = Math.max(amphibPrep[k], node.amphibPrep[k]); });
      }
      if (typeof node.radarFirstStrikeProb === 'number') radarProb = Math.max(radarProb, node.radarFirstStrikeProb);
      if (typeof node.maxSubmarines === 'number') maxSubs = Math.max(maxSubs, node.maxSubmarines);
    });
    amphibPrep.efficiencyMul = Number((amphibPrep.efficiencyMul * (tb.amphibPrepEffMul || 1)).toFixed(2));
    factionState.amphibPrep = amphibPrep;
    factionState.doctrine = { ...(factionState.doctrine || {}), formationBonuses: fb, radarFirstStrikeProb: radarProb, maxSubmarines: maxSubs, amphibPrep };
  }

  function unlockDoctrineByPlayer(factionState, side, docKey, eraYear = 1942) {
    if (!factionState) return { ok: false, reason: '陣営データが見つかりません。' };
    const baseSide = getTreeBaseSide(side);
    ensureFactionProgression(factionState, side, eraYear);
    const node = (DOCTRINE_TREE_DEFS[baseSide] || []).find((d) => d.key === docKey);
    if (!node) return { ok: false, reason: '指定された戦訓ドクトリンが見つかりません。' };
    if (factionState.unlockedDoctrines.includes(docKey)) return { ok: false, reason: 'すでに確立済みの戦訓ドクトリンです。' };
    if (eraYear < node.minYear) return { ok: false, reason: `${node.minYear}年以降に開放される戦訓です（現在${eraYear}年）。` };
    const missing = (node.prereq || []).filter((pk) => !factionState.unlockedDoctrines.includes(pk));
    if (missing.length) return { ok: false, reason: '前提となる戦訓ドクトリンが未確立です。' };
    if ((factionState.doctrinePoints || 0) < node.costPts) return { ok: false, reason: `戦訓ポイントが不足しています（必要: ${node.costPts}pt / 所持: ${Math.floor(factionState.doctrinePoints || 0)}pt）。` };

    factionState.doctrinePoints = Math.max(0, Number((factionState.doctrinePoints - node.costPts).toFixed(2)));
    factionState.unlockedDoctrines.push(docKey);
    recalculateFactionModifiers(factionState, side);
    return { ok: true, node };
  }

  function setManualTorpedoType(factionState, side, torpKey) {
    if (!factionState) return { ok: false, reason: '陣営データが見つかりません。' };
    const baseSide = getTreeBaseSide(side);
    const profiles = global.SolomonAircraft?.TORPEDO_PROFILES?.[baseSide];
    if (!profiles?.variants?.[torpKey]) return { ok: false, reason: '指定された魚雷種別が見つかりません。' };
    factionState.manualTorpedoKey = torpKey;
    recalculateFactionModifiers(factionState, side);
    return { ok: true, spec: profiles.variants[torpKey] };
  }

  function setResearchFocus(factionState, side, techKeys = [], eraYear = 1942) {
    if (!factionState) return { ok: false, reason: '陣営データが見つかりません。' };
    const baseSide = getTreeBaseSide(side);
    ensureFactionProgression(factionState, side, eraYear);
    const valid = (techKeys || []).filter((k) => {
      const n = (TECH_TREE_DEFS[baseSide] || []).find((t) => t.key === k);
      return n && !factionState.unlockedTechs.includes(k) && eraYear >= n.minYear && (n.prereq || []).every((pk) => factionState.unlockedTechs.includes(pk));
    }).slice(0, 2);
    factionState.activeResearchKeys = valid;
    return { ok: true, activeResearchKeys: valid };
  }

  function advanceFactionResearchAndDoctrine(battleState, elapsedDays = 1, isAI = true) {
    const logs = [];
    if (!battleState || elapsedDays <= 0 || battleState.mode !== 'strategic') return logs;
    const eraYear = battleState.eraYear || 1942, playerSide = battleState.playerSide || 'JP';

    ALL_FACTIONS.forEach((side) => {
      if ((isAI && side === playerSide) || (!isAI && side !== playerSide)) return;
      const fState = battleState.factions?.[side];
      if (!fState) return;
      const baseSide = getTreeBaseSide(side);
      ensureFactionProgression(fState, side, eraYear);

      const cat = battleState.intelCatalog?.[side] || { ships: {}, aircraft: {} };
      const intelCount = Object.values(cat.ships || {}).filter((x) => (x?.lv || 0) >= 2).length + Object.values(cat.aircraft || {}).filter((x) => (x?.lv || 0) >= 2).length;
      fState.doctrinePoints = Number(((fState.doctrinePoints || 0) + elapsedDays * (0.35 + Math.min(0.65, intelCount * 0.04))).toFixed(2));

      const effMul = baseSide === 'US' ? (eraYear >= 1942 ? 1.15 : 1.0) : (eraYear >= 1943 ? 0.92 : 1.05);
      const availNodes = (TECH_TREE_DEFS[baseSide] || []).filter((n) => !(fState.unlockedTechs || []).includes(n.key) && eraYear >= n.minYear && (n.prereq || []).every((pk) => (fState.unlockedTechs || []).includes(pk)));
      let targetNodes = availNodes.slice(0, 2);
      if (!isAI && Array.isArray(fState.activeResearchKeys) && fState.activeResearchKeys.length > 0) {
        const picked = availNodes.filter((n) => fState.activeResearchKeys.includes(n.key)).slice(0, 2);
        if (picked.length) targetNodes = picked;
      }

      targetNodes.forEach((node) => {
        const curDays = (fState.techProgress[node.key] || 0) + elapsedDays * effMul;
        fState.techProgress[node.key] = Number(curDays.toFixed(1));
        if (curDays >= node.requiredDays) {
          fState.unlockedTechs.push(node.key);
          fState.activeResearchKeys = (fState.activeResearchKeys || []).filter((k) => k !== node.key);
          recalculateFactionModifiers(fState, side);
          if (side === playerSide) logs.push(`【技術開発完了】${node.name}の実用化に成功しました（${node.desc}）！`);
        }
      });

      if (isAI) {
        const nextDoc = (DOCTRINE_TREE_DEFS[baseSide] || []).find((n) => !(fState.unlockedDoctrines || []).includes(n.key) && !(baseSide === 'JP' && n.key === 'jp_doc_wolfpack') && eraYear >= n.minYear && (n.prereq || []).every((pk) => (fState.unlockedDoctrines || []).includes(pk)) && (fState.doctrinePoints || 0) >= n.costPts);
        if (nextDoc) {
          fState.doctrinePoints = Math.max(0, Number((factionState.doctrinePoints - nextDoc.costPts).toFixed(2)));
          fState.unlockedDoctrines.push(nextDoc.key);
          recalculateFactionModifiers(fState, side);
        }
      }
    });
    return logs;
  }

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
    ['taivu_point', 'タイボ岬上陸拠点', 'タイボ岬', 'NEUTRAL', -9.43, 160.38, 'right', 'small_island', 'river', [40, 20, 60, 180, 0], 'emergency', 0, 'emergency', 1, 0, {},
      [],
      { JP: true, US: true }, 'ガダルカナル島北東岸タイボ岬の上陸可能拠点（8/24時点は無人／密林悪路20nmでヘンダーソン飛行場へ連結）', [['san_cristobal', [[-9.65, 161.08]]]], true, [['guadalcanal', 'jungle', 20]]],
    ['san_cristobal', 'サンクリストバル', 'サンクリストバル', 'NEUTRAL', -10.45, 161.92, 'right', 'small_island', 'spring', [0, 0, 0, 0, 0], 'emergency', 0, 'emergency', 2, 1, {}, [],
      { JP: true, US: true }, 'ソロモン諸島南東端（8/24時点は未設営・戦略マップで不時着場Lv2まで整備可）', [['guadalcanal', [[-9.65, 161.08], [-9.36, 160.42]]], ['espiritu_santo', [[-12.15, 163.65], [-13.85, 165.35]]]], true, []],
    ['espiritu_santo', 'エスピリトゥサント（ルガンビル）', 'エスピリトゥサント', 'US', -15.52, 167.18, 'left', 'major_island', 'river', [4800, 4500, 4500, 4000, 3000], 'airfield', 4, 'airfield', 5, 4, { aa: 4, bunker: 2, coastal: 2, mines: 2, radar: 2 },
      [{ id: 'us_santo_def_bn', name: '第4海兵防御大隊（沿岸・防空砲）', owner: 'US', category: 'coastalArtillery', manpower: 1100, orgPct: 100, equipment: { us_5in38_dp: 8, us_155mm_gpf: 6, us_90mm_aa: 16 } }, { id: 'us_santo_seabees', name: '第1海軍建設大隊群', owner: 'US', category: 'engineer', manpower: 1800, orgPct: 100, equipment: { bulldozer: 18, grader: 10 } }],
      { JP: true, US: true }, 'ニューヘブリディーズ諸島・連合軍の後方一大航空補給拠点（B-17重爆撃機運用可）', [['guadalcanal', [[-13.45, 164.95], [-11.35, 162.85]]], ['san_cristobal', [[-13.85, 165.35], [-12.15, 163.65]]]], true, []]
  ];

  const baseCoordMap = new Map(BASE_ROWS.map((r) => [r[0], [r[4], r[5]]]));
  const cloneGroundUnits = (units) => getGroundApi().cloneGroundUnits
    ? getGroundApi().cloneGroundUnits(units)
    : (units || []).map((u) => ({ ...u, equipment: u.equipment ? { ...u.equipment } : {}, marching: u.marching ? { ...u.marching } : null }));

  const createInitialBases = () => BASE_ROWS.map(([id, name, short, owner, lat, lon, labelSide, terrainSize, waterSource, [fuel, ammo, food, water, cement], airType, airbaseLv, maxAirType, maxAirbaseLv, portLv, initDef, initGround, knownBy, note, routeTargets, canLand, landRouteTargets]) => {
    const b = {
      id, name, short, owner, lat, lon, labelSide, terrainSize: terrainSize || 'medium_island', waterSource: waterSource || 'river', canLand: canLand !== false,
      fuel, ammo, food, water, cement, airType, airbaseLv, maxAirType, maxAirbaseLv, portLv, runwayDamage: 0, initDef,
      prepSuppressTurns: 0, prepSuppressPower: 0, groundBattle: null, groundUnits: cloneGroundUnits(initGround), note,
      knownBy: knownBy ? { ...knownBy } : { JP: true, US: true },
      routes: (routeTargets || []).map(([to, waypoints]) => { const dst = baseCoordMap.get(to); return { to, waypoints, nm: dst ? calcSeaRouteNm(lat, lon, waypoints, dst[0], dst[1]) : 0 }; }),
      landRoutes: (landRouteTargets || []).map(([to, terrain, nm]) => ({ to, terrain: terrain || 'coastal_track', nm: nm || 15 }))
    };
    b.facilities = createDefaultFacilities(b);
    b.maxStock = getBaseMaxStock(b);
    ensureBaseIntel(b);
    global.SolomonAircraft?.initBaseAirUnits(b);
    return b;
  });

  const bases = createInitialBases();
  const isBaseKnownTo = (base, side = 'JP') => {
    if (!base) return false;
    if (base.owner === side || isAlliedFaction(base.owner, side)) return true;
    const baseSide = getTreeBaseSide(side);
    return base.knownBy?.[side] !== false && base.knownBy?.[baseSide] !== false;
  };

  const PREWAR_KNOWN_SHIPS = {
    JP: ['lexington_cv', 'yorktown_cv', 'wasp_cv', 'neworleans_ca', 'portland_ca', 'pensacola_ca', 'porter_dd', 'farragut_dd', 'gridley_dd', 'benham_dd', 'benson_dd', 'bagley_dd', 'gato_ss', 's_boat_ss'],
    US: ['ryujo_cv', 'chitose_cs', 'kongo_bb', 'nagato_bb', 'takao_ca', 'takao_early_ca', 'myoko_ca', 'mogami_ca', 'aoba_ca', 'furutaka_ca', 'nagara_cl', 'sendai_cl', 'tenryu_cl', 'yubari_cl', 'kagero_dd', 'asashio_dd', 'shiratsuyu_dd', 'mutsuki_dd', 'kamikaze_dd', 'tp_transport', 'i_boat_ss', 'i_boat_c_ss', 'ro_boat_ss']
  };
  const PREWAR_KNOWN_AIR = { JP: ['f4f_4', 'sbd_3', 'os2u_3', 'pby_5'], US: ['zero_21', 'val_11', 'kate_12', 'f1m2_pete', 'alf_94', 'mavis_97'] };

  function createDefaultIntelCatalog() {
    const cat = {};
    ALL_FACTIONS.forEach((obs) => {
      cat[obs] = { ships: {}, aircraft: {}, weapons: {} };
      const baseObs = getTreeBaseSide(obs);
      (PREWAR_KNOWN_SHIPS[baseObs] || []).forEach((k) => { cat[obs].ships[k] = { lv: 1, notes: ['開戦前より艦型・概略諸元を把握（改装後の電探・対空・潜航性能は未確認）'] }; });
      (PREWAR_KNOWN_AIR[baseObs] || []).forEach((k) => { cat[obs].aircraft[k] = { lv: 1, notes: ['開戦前情報により機体概要を把握（実戦の装甲・武装詳細は交戦待ち）'] }; });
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
      airUnits: rawBase.airUnits ? { ...rawBase.airUnits } : undefined,
      ordnanceState: rawBase.ordnanceState ? { ...rawBase.ordnanceState } : undefined,
      groundUnits: cloneGroundUnits(rawBase.groundUnits),
      facilities: rawBase.facilities ? JSON.parse(JSON.stringify(rawBase.facilities)) : createDefaultFacilities(rawBase),
      intel: rawBase.intel ? JSON.parse(JSON.stringify(rawBase.intel)) : undefined,
      knownBy: rawBase.knownBy ? { ...rawBase.knownBy } : { JP: true, US: true },
      routes: Array.isArray(rawBase.routes) ? rawBase.routes.map((r) => ({ ...r, waypoints: (r.waypoints || []).map((w) => [...w]) })) : [],
      landRoutes: Array.isArray(rawBase.landRoutes) ? rawBase.landRoutes.map((lr) => ({ ...lr })) : []
    };
    b.maxStock = getBaseMaxStock(b);
    ensureBaseIntel(b);
    global.SolomonAircraft?.initBaseAirUnits(b);
    return b;
  }

  function summarizeBaseDefense(base, factionState = null) {
    if (!base) return { aaPower: 0, bunkerBonus: 0, coastalDefense: 0, mineThreat: 0, radarRangeNm: 0, buildPower: 0, totalManpower: 0, landingCraftCount: 0, isSuppressed: false };
    const fac = base.facilities || createDefaultFacilities(base);
    const ammoFactor = (base.ammo || 0) <= 0 ? 0.15 : (base.ammo || 0) < 50 ? 0.6 : 1.0;
    const foodFactor = (base.food || 0) <= 0 ? 0.5 : 1.0, fuelFactor = (base.fuel || 0) <= 0 ? 0.2 : 1.0;
    const isSuppressed = (base.prepSuppressTurns || 0) > 0;
    const suppressMul = isSuppressed ? Math.max(0.28, 1 - Math.min(0.68, (base.prepSuppressPower || 30) / 110)) : 1.0;
    const weaponTypes = getGroundApi().GROUND_WEAPON_TYPES || {};

    let groundAa = 0, groundCoastal = 0, groundMgDef = 0, groundBuild = 0, totalManpower = 0, landingCraftCount = 0;
    (base.groundUnits || []).forEach((u) => {
      if ((u.owner !== base.owner && !isAlliedFaction(u.owner, base.owner)) || u.marching) return;
      totalManpower += u.manpower || 0;
      const orgMul = ((u.orgPct ?? 100) / 100) * foodFactor;
      if (u.category === 'engineer') groundBuild += Math.round((u.manpower || 0) * 0.02 * orgMul);
      Object.entries(u.equipment || {}).forEach(([wk, cnt]) => {
        const sp = weaponTypes[wk];
        if (!sp || cnt <= 0) return;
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
      mineThreat: (base.ammo || 0) > 0 ? (fac.mines?.lv || 0) * 0.16 : 0,
      radarRangeNm: (fac.radar?.lv || 0) * 35,
      buildPower: Math.max(1, Math.round(groundBuild)),
      totalManpower, landingCraftCount, isSuppressed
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
      if ((b.prepSuppressTurns || 0) > 0 && --b.prepSuppressTurns === 0) {
        b.prepSuppressPower = 0;
        if (b.owner === playerSide) logs.push(`・${b.short}の水際防御陣地が艦砲準備砲撃による制圧状態から復旧しました。`);
      }
      if ((b.runwayDamage || 0) <= 0) return;
      const hasCement = (b.cement || 0) > 0;
      const repairPts = hasCement ? Math.max(2, Math.round(summarizeBaseDefense(b, factions?.[b.owner]).buildPower * 0.14)) : 1;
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
      if (f.subDepth === 'surface') {
        if (canRecharge && (f.batteryPct ?? 100) < 100) f.batteryPct = Math.min(100, (f.batteryPct ?? 100) + 8);
      } else {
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
    const isSub = fleet.type === 'SS';
    const myDock = fleet.dockedBaseId || null;
    return (fleets || [])
      .filter((f) => f.id !== fleet.id && f.owner === fleet.owner && !f.withdrawDest && (f.type === 'SS') === isSub && (f.dockedBaseId || null) === myDock && (f.ships || []).some((sh) => !sh.sunk))
      .map((f) => ({ fleet: f, nm: calcNauticalMiles(fleet.lat, fleet.lon, f.lat, f.lon) }))
      .filter((x) => x.nm <= maxNm)
      .sort((a, b) => a.nm - b.nm);
  }

  function findNearbyCarrierSub(midgetFleet, fleets, maxNm = 10) {
    const shipApi = global.SolomonShips;
    if (!midgetFleet || !shipApi || !(midgetFleet.ships || []).some((sh) => !sh.sunk && shipApi.SHIP_CLASSES[sh.classKey]?.isMidget && !shipApi.SHIP_CLASSES[sh.classKey]?.canRecharge)) return null;
    const cands = (fleets || []).filter((f) => f.id !== midgetFleet.id && f.owner === midgetFleet.owner && f.type === 'SS' && (f.ships || []).some((sh) => !sh.sunk && (shipApi.SHIP_CLASSES[sh.classKey]?.midgetCap || 0) > (sh.midgetCount || 0)))
      .map((f) => ({ fleet: f, nm: calcNauticalMiles(midgetFleet.lat, midgetFleet.lon, f.lat, f.lon) })).filter((x) => x.nm <= maxNm);
    return cands.sort((a, b) => (a.fleet.id === midgetFleet.parentFleetId ? -1 : b.fleet.id === midgetFleet.parentFleetId ? 1 : a.nm - b.nm))[0] || null;
  }

  function hasConvoyEscortShip(fleet) {
    const shipApi = global.SolomonShips;
    if (!fleet || !shipApi) return false;
    return (fleet.ships || []).some((sh) => {
      if (sh.sunk) return false;
      const role = shipApi.SHIP_CLASSES[sh.classKey]?.role || 'TP';
      return role !== 'TP';
    });
  }

  function setConvoyTacticalFlag(fleet, enabled) {
    if (!fleet) return { ok: false, reason: '艦隊が見つかりません。' };
    if (fleet.type !== 'TP') return { ok: true, tacticalCommand: true };
    if (!enabled) {
      fleet.tacticalCommand = false;
      return { ok: true, tacticalCommand: false };
    }
    if (!hasConvoyEscortShip(fleet)) {
      fleet.tacticalCommand = false;
      return { ok: false, reason: '戦術指揮フラグを有効化するには、船団内に護衛戦闘艦（駆逐艦・哨戒艇・巡洋艦等）が最低1隻以上必要です。' };
    }
    fleet.tacticalCommand = true;
    return { ok: true, tacticalCommand: true };
  }

  function getFleetCargoCapacity(fleet) {
    const sum = global.SolomonShips?.summarizeFleetShips(fleet);
    if (!sum) return { maxSupply: 0, maxTroops: 0 };
    if (fleet.type === 'SS') {
      return { maxSupply: Math.max(0, (sum.totalCargo || 0) * 15), maxTroops: 0 };
    }
    return {
      maxSupply: Math.max(0, (sum.totalCargo || 0) * 45),
      maxTroops: Math.max(0, (sum.totalCargo || 0) * 120 + (sum.totalLandingCraft || 0) * 60)
    };
  }

  function loadCargoAndTroopsToFleet(fleet, base, cargoReq = null, troopIds = []) {
    if (!fleet || !base || (fleet.owner !== base.owner && !isAlliedFaction(fleet.owner, base.owner))) return { ok: false, reason: '積載可能な自軍・同盟軍拠点がありません。' };
    const dist = calcNauticalMiles(fleet.lat, fleet.lon, base.lat, base.lon);
    if (fleet.dockedBaseId && fleet.dockedBaseId !== base.id) return { ok: false, reason: '別の泊地に入港中のため積載できません。' };
    if (!fleet.dockedBaseId && dist > 30) return { ok: false, reason: '拠点の泊地圏内に接岸していません。' };

    const cap = getFleetCargoCapacity(fleet);
    if (!fleet.cargoLoad) fleet.cargoLoad = { fuel: 0, ammo: 0, food: 0, water: 0, cement: 0 };
    if (!Array.isArray(fleet.troopLoad)) fleet.troopLoad = [];

    let curSupply = SUPPLY_TYPES.reduce((a, t) => a + (fleet.cargoLoad[t.key] || 0), 0);
    const loadedSummary = [];

    if (cargoReq && typeof cargoReq === 'object') {
      SUPPLY_TYPES.forEach(({ key, label }) => {
        const req = Math.max(0, Math.round(cargoReq[key] || 0));
        if (req <= 0) return;
        const room = Math.max(0, cap.maxSupply - curSupply);
        const take = Math.min(req, base[key] || 0, room);
        if (take > 0) {
          base[key] -= take;
          fleet.cargoLoad[key] = (fleet.cargoLoad[key] || 0) + take;
          curSupply += take;
          loadedSummary.push(`${label}+${take}`);
        }
      });
    }

    if (Array.isArray(troopIds) && troopIds.length && Array.isArray(base.groundUnits)) {
      let curMen = fleet.troopLoad.reduce((a, u) => a + (u.manpower || 0), 0);
      base.groundUnits = base.groundUnits.filter((u) => {
        if (!troopIds.includes(u.id) || (u.owner !== fleet.owner && !isAlliedFaction(u.owner, fleet.owner)) || u.marching) return true;
        if (curMen + (u.manpower || 0) > cap.maxTroops) return true;
        fleet.troopLoad.push(u);
        curMen += u.manpower || 0;
        loadedSummary.push(`${u.name}(${u.manpower}名)`);
        return false;
      });
    }

    if (!loadedSummary.length) return { ok: false, reason: '積載容量上限または拠点備蓄不足のため積み込みできませんでした。' };
    return { ok: true, summaryText: loadedSummary.join('・'), curSupply, maxSupply: cap.maxSupply };
  }

  function resupplyFleetAtBase(fleet, base, turn = 1) {
    if (!fleet || !base || (fleet.owner !== base.owner && !isAlliedFaction(fleet.owner, base.owner))) return { ok: false, reason: '補給可能な自軍・同盟軍拠点がありません。' };
    if (fleet.portOpDoneTurn === turn) return { ok: false, reason: 'このターンはすでに泊地・砲撃作戦を実施済みです（次ターン再実行可）。' };
    const aliveShips = (fleet.ships || []).filter((s) => !s.sunk);
    if (!aliveShips.length) return { ok: false, reason: '艦隊に艦艇が存在しません。' };

    const shipApi = global.SolomonShips, isSub = fleet.type === 'SS';
    const isMidget = isSub && aliveShips.every((sh) => shipApi?.SHIP_CLASSES[sh.classKey]?.isMidget);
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
    const totalSupply = load ? SUPPLY_TYPES.reduce((a, t) => a + (load[t.key] || 0), 0) : 0;
    if (totalSupply <= 0 && !troops.length) return { ok: false, reason: '積載物資・揚陸部隊がありません。' };

    const maxStock = getBaseMaxStock(base), sum = global.SolomonShips?.summarizeFleetShips(fleet);
    let remCap = fleet.type === 'SS' ? Math.max(35, (sum?.totalCargo || 2) * 14) : Math.max(60, Math.round((sum?.totalCargo || 10) * 18 * ((base.portLv || 0) > 0 ? (1 + base.portLv * 0.25) : 0.75)));
    const unloaded = {};
    if (load) SUPPLY_TYPES.forEach(({ key }) => {
      if (remCap <= 0 || !(load[key] > 0)) return;
      const room = Math.max(0, (maxStock[key] || 99999) - (base[key] || 0));
      if (room <= 0) return;
      const take = Math.min(load[key], remCap, room);
      load[key] -= take; base[key] = (base[key] || 0) + take; unloaded[key] = take; remCap -= take;
    });

    const landedUnitNames = [];
    if (troops.length) {
      if (!base.groundUnits) base.groundUnits = [];
      troops.splice(0, troops.length).forEach((u) => { base.groundUnits.push(u); landedUnitNames.push(u.name); });
      fleet.troopLoad = null;
    }

    const summaryText = [...SUPPLY_TYPES.filter((t) => unloaded[t.key] > 0).map((t) => `${t.label}+${unloaded[t.key]}`), ...(landedUnitNames.length ? [`部隊揚陸(${landedUnitNames.join('・')})`] : [])].join('・');
    if (!summaryText) return { ok: false, reason: `${base.short}の物資備蓄庫が満杯のためこれ以上揚陸できません。` };
    fleet.portOpDoneTurn = turn;
    return { ok: true, unloaded, landedUnitNames, summaryText, leftTotal: load ? SUPPLY_TYPES.reduce((a, t) => a + (load[t.key] || 0), 0) : 0 };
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
      if (u.owner === winnerSide || isAlliedFaction(u.owner, winnerSide)) { keptUnits.push(u); return; }
      if (u.marching) {
        const dst = baseList.find((x) => x.id === u.marching.toBaseId);
        if (dst) { (dst.groundUnits = dst.groundUnits || []).push(u); return; }
      }
    });

    base.owner = winnerSide;
    base.knownBy = { ...(base.knownBy || {}), [winnerSide]: true, ...(prevOwner !== 'NEUTRAL' ? { [prevOwner]: true } : {}) };
    base.groundUnits = keptUnits;
    base.groundBattle = null; base.prepSuppressTurns = 0; base.prepSuppressPower = 0;
    base.ordnanceState = { mode: 'torpedo', rearmTurnsLeft: 0, capRatio: getAllianceKey(winnerSide) === 'ALLIES' ? 0.6 : 0.5 };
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
      const observedUnit = fFleets.find((f) => !(f.type === 'SS' && f.subDepth !== 'surface') && calcNauticalMiles(f.lat, f.lon, hb.lat, hb.lon) <= watchRange)
        || fFlights.find((fl) => calcPointToSegmentNm(hb.lat, hb.lon, fl.prevLat, fl.prevLon, fl.lat, fl.lon) <= airWatchRange);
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
    if (fleet.type === 'TP') {
      fleet.tacticalCommand = Boolean(fleet.tacticalCommand) && hasConvoyEscortShip(fleet);
    } else if (typeof fleet.tacticalCommand !== 'boolean') {
      fleet.tacticalCommand = true;
    }
    global.SolomonShips?.ensureSubmarineState?.(fleet);
    if (!fleet.intel) fleet.intel = {};
    ALL_FACTIONS.forEach((side) => {
      if (!fleet.intel[side]) fleet.intel[side] = createEmptyIntel();
      if (fleet.owner === side || isAlliedFaction(fleet.owner, side)) Object.assign(fleet.intel[side], { visible: true, everSpotted: true, detailLevel: 3 });
    });
    if (!fleet.knownBy) fleet.knownBy = {};
    ALL_FACTIONS.forEach((side) => {
      if (fleet.owner === side || isAlliedFaction(fleet.owner, side)) fleet.knownBy[side] = true;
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
    const f = { ...def, maxShips, formation: def.formation || 'double_column', radioSilence: def.radioSilence !== undefined ? Boolean(def.radioSilence) : true, ammoPct: def.ammoPct ?? 100, waterPct: def.waterPct ?? 100, zigzag: Boolean(def.zigzag), aswSweepMode: Boolean(def.aswSweepMode), cargoLoad: def.cargoLoad ? { ...def.cargoLoad } : null, troopLoad: rawTroops ? cloneGroundUnits(rawTroops) : null, ordnanceState: def.ordnanceState ? { ...def.ordnanceState } : undefined, intel: def.intel ? JSON.parse(JSON.stringify(def.intel)) : undefined, knownBy: def.knownBy ? { ...def.knownBy } : {}, ships, waypoints: Array.isArray(def.waypoints) ? def.waypoints.map((w) => [...w]) : [], collisionIsland: def.collisionIsland || null, withdrawDest: def.withdrawDest || null, dockedBaseId: def.dockedBaseId || null };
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
      ensureFactionProgression(factions[side], side, eraYear);
    });

    const wZones = Array.isArray(options.withdrawalZones)
      ? JSON.parse(JSON.stringify(options.withdrawalZones))
      : JSON.parse(JSON.stringify(DEFAULT_WITHDRAWAL_ZONES));

    return {
      version: 2, mode: options.mode || 'tactical', scenarioId: options.scenarioId || 'solomon_1942_08',
      sourceZoneId: options.sourceZoneId || null,
      eraYear, eraMonth, playerSide,
      strategicTurnDays: options.strategicTurnDays || 3, currentTurn, maxTurn: options.maxTurn || 72, factions,
      intelCatalog: ensureIntelCatalog(options.intelCatalog), bases,
      withdrawalZones: wZones,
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
    return { visualNm, surfaceRadarNm: sum?.maxSurfaceRadarNm || 0, airRadarNm: sum?.maxAirRadarNm || 0, sonarNm, surfaceEffNm: Math.max(visualNm, sum?.maxSurfaceRadarNm || 0), airEffNm: Math.max(visualNm, sum?.maxAirRadarNm || 0) };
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

    getAlliedOwners(observer).forEach((ally) => {
      if (targetFleet.intel[ally]) Object.assign(targetFleet.intel[ally], sightData);
      targetFleet.knownBy[ally] = true;
    });

    if (intelCatalog && !isRadarOnly && finalLv >= 2) (targetFleet.ships || []).filter((sh) => !sh.sunk).forEach((sh) => recordCatalogIntel(intelCatalog, observer, 'ships', sh.classKey, finalLv >= 3 ? 2 : 1, finalLv >= 3 ? `${spotterName}による肉薄精密視認で艦型・兵装配置を確認` : null));
    return { isNewDiscovery: !wasVis, isUpgraded: wasVis && finalLv > prevLv, detailLevel: finalLv, isRadarOnly, isSilentSpotter: isSilent };
  }

  function evaluateSigintInterceptions(fleets, baseList = bases, playerSide = 'JP') {
    const reports = [];
    const intelBases = (baseList || []).filter((b) => (b.owner === playerSide || isAlliedFaction(b.owner, playerSide)) && ((b.airbaseLv || 0) >= 2 || (b.facilities?.radar?.lv || 0) >= 1));
    if (!intelBases.length) return reports;

    (fleets || []).filter((f) => isEnemyFaction(f.owner, playerSide) && f.radioSilence === false && !f.intel?.[playerSide]?.visible).forEach((ef) => {
      const hits = intelBases.map((b) => ({ b, d: calcNauticalMiles(b.lat, b.lon, ef.lat, ef.lon) })).filter((x) => x.d <= 360 + (x.b.airbaseLv || 2) * 80 && Math.random() < 0.55).map((x) => `${x.b.short}より${bearingToCompass(calcBearingDeg(x.b.lat, x.b.lon, ef.lat, ef.lon))}方位`);
      if (hits.length) {
        const fName = ownerLabel(ef.owner);
        reports.push(`【通信傍受】${hits.join('・')}に${ef.type === 'SS' ? `${fName}潜水艦` : `${fName}艦隊`}の通信電波を傍受${hits.length >= 2 ? '（交差方位測定により概略海域を特定）' : '（単一局傍受のため距離不明）'}！`);
      }
    });
    return reports;
  }

  function evaluateReconVisibility(fleets, baseList = bases, phase = 'day', turn = 1, airFlights = [], intelCatalog = null) {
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
            if (fl.type === 'SS' || (ef.subDepth === 'deep' && (shipApi?.summarizeFleetShips?.(fl)?.totalAsw || 0) <= 0)) return;
            const s = getFleetSensors(fl, phase), effSonar = Math.max(ef.subDepth === 'deep' ? 1 : 2, Math.round((s.sonarNm * depthScale) / stealthDiv)), d = calcNauticalMiles(fl.lat, fl.lon, ef.lat, ef.lon);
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
          fFleets.forEach((fl) => { const s = getFleetSensors(fl, phase); consider(fl.short, fl.lat, fl.lon, s.visualNm, 'fleet', 12, s.surfaceRadarNm, fl.radioSilence !== false); });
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
        if (!(jf.ships || []).some((sh) => !sh.sunk) || !(uf.ships || []).some((sh) => !sh.sunk) || (jf.type === 'SS' && uf.type === 'SS')) return;
        if (!areFactionsAtWar(jf.owner, uf.owner, eraYear, eraMonth)) return;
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

          if ((surfF.ships || []).some((sh) => !sh.sunk) && (subF.ships || []).some((sh) => !sh.sunk)) {
            if ((subAttacked || subF.subDepth === 'surface' || (dist <= sonarRange && Math.random() < (surfF.aswSweepMode ? 0.85 : 0.65))) && shipApi.resolveAswCounterAttack) {
              registerFleetSighting(surfF.owner, subF, surfF.short, dist, maxContact, 'fleet', turn, phase, false, false, false, intelCatalog);
              const aswLogs = shipApi.resolveAswCounterAttack(surfF, subF, dist, phase, factions, intelCatalog, Boolean(surfF.aswSweepMode));
              if (aswLogs.length) {
                if (factions?.[surfF.owner]) factions[surfF.owner].doctrinePoints = (factions[surfF.owner].doctrinePoints || 0) + 8;
                if (involvesPlayer) { logs.push(...aswLogs); if (!subAttacked) combatMarkers.push({ lat: subF.lat, lon: subF.lon, label: `対潜:${surfF.short}→${surfF.short}`, kind: 'asw' }); }
              }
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

    const sc = shipApi.SHIP_CLASSES[ship.classKey];
    const preset = shipApi.REFIT_PRESETS[presetKey];
    if (!sc || !preset) return { ok: false, reason: '指定された改装プリセットが見つかりません。' };
    if (!(sc.refitOptions || []).includes(presetKey)) return { ok: false, reason: `${ship.name}（${sc.name}）はこの改装に対応していません。` };
    if (shipApi.getShipAppliedMods(ship).includes(presetKey)) return { ok: false, reason: 'すでに施工済みの改装です。' };

    const isFieldMod = preset.kind === 'fieldMod';
    const reqPortLv = isFieldMod ? 2 : 4;
    if ((base.portLv || 0) < reqPortLv) return { ok: false, reason: `この改装には港湾Lv${reqPortLv}以上の${isFieldMod ? '前線泊地' : '軍港・工廠'}が必要です。` };

    const cementCost = isFieldMod ? 40 : 140;
    const ammoCost = isFieldMod ? 30 : 90;
    const days = isFieldMod ? 6 : 18;
    if ((base.cement || 0) < cementCost || (base.ammo || 0) < ammoCost) {
      return { ok: false, reason: `${base.short}の資材が不足しています（必要: セメント${cementCost}・弾薬${ammoCost}）。` };
    }

    base.cement -= cementCost;
    base.ammo -= ammoCost;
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

    const cementCost = Math.max(20, st.severity * 45);
    const fuelCost = Math.max(15, st.severity * 30);
    if ((base.cement || 0) < cementCost || (base.fuel || 0) < fuelCost) return { ok: false, reason: `修理資材が不足しています（セメント${cementCost}・燃料${fuelCost}）。` };

    base.cement -= cementCost;
    base.fuel -= fuelCost;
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

    if (!Array.isArray(strategicState.buildQueue)) strategicState.buildQueue = [];
    const activeAtBase = strategicState.buildQueue.filter((q) => q.baseId === base.id).length;
    if (activeAtBase >= 3) return { ok: false, reason: `${base.short}の建造船台（最大3隻同時）が満杯です。` };

    const { fuel = 0, ammo = 0, cement = 0 } = entry.cost || {};
    if ((base.fuel || 0) < fuel || (base.ammo || 0) < ammo || (base.cement || 0) < cement) {
      return { ok: false, reason: `${base.short}の建造資材が不足しています（燃料${fuel}・弾薬${ammo}・セメント${cement}）。` };
    }

    base.fuel -= fuel;
    base.ammo -= ammo;
    base.cement -= cement;
    const seq = (strategicState.buildSeq = (strategicState.buildSeq || 1) + 1);
    const shipName = (customName || '').trim() || `${entry.defaultPrefix}${seq}号`;
    const job = {
      id: `build_${Date.now()}_${seq}`,
      baseId: base.id,
      baseShort: base.short,
      owner: base.owner,
      classKey,
      shipName,
      daysLeft: entry.buildDays,
      totalDays: entry.buildDays
    };
    strategicState.buildQueue.push(job);
    return { ok: true, job };
  }

  function processStrategicTurn(strategicState) {
    const logs = [];
    const world = global.SolomonStrategicWorld, shipApi = global.SolomonShips, airApi = global.SolomonAircraft;
    if (!strategicState || !world) return { logs, pendingEncounters: [], triggeredEvents: [] };

    const days = strategicState.strategicTurnDays || 3;
    const nextTurn = (strategicState.currentTurn || 1) + 1;
    strategicState.currentTurn = nextTurn;
    const dateInfo = world.getStrategicDateInfo(nextTurn, days);
    strategicState.eraYear = dateInfo.year;
    strategicState.eraMonth = dateInfo.month;
    const playerSide = strategicState.playerSide || 'JP';

    const triggeredEvents = [];
    if (!Array.isArray(strategicState.triggeredEventIds)) strategicState.triggeredEventIds = [];
    (world.STRATEGIC_TIMELINE_EVENTS || []).forEach((ev) => {
      if (strategicState.triggeredEventIds.includes(ev.id)) return;
      if (dateInfo.year > ev.year || (dateInfo.year === ev.year && dateInfo.month >= ev.month)) {
        strategicState.triggeredEventIds.push(ev.id);
        triggeredEvents.push(ev);
        logs.push(`【歴史イベント・${ev.year}年${ev.month}月】${ev.title} — ${ev.desc}`);
      }
    });

    (strategicState.bases || []).forEach((b) => {
      if (b.owner === 'NEUTRAL' || !b.prodPerTurn) return;
      const maxS = getBaseMaxStock(b);
      SUPPLY_TYPES.forEach(({ key }) => {
        const add = b.prodPerTurn[key] || 0;
        if (add > 0) b[key] = Math.min(maxS[key] || 99999, (b[key] || 0) + add);
      });
    });

    logs.push(...advanceFactionResearchAndDoctrine(strategicState, days, false));
    advanceFactionResearchAndDoctrine(strategicState, days, true);

    if (Array.isArray(strategicState.buildQueue)) {
      const doneJobs = [];
      strategicState.buildQueue.forEach((job) => {
        job.daysLeft = Math.max(0, job.daysLeft - days);
        if (job.daysLeft === 0) doneJobs.push(job);
      });
      strategicState.buildQueue = strategicState.buildQueue.filter((j) => j.daysLeft > 0);
      doneJobs.forEach((job) => {
        const homeBase = (strategicState.bases || []).find((b) => b.id === job.baseId);
        if (!homeBase || !shipApi) return;
        const newShip = shipApi.ensureShipState({ name: job.shipName, classKey: job.classKey, mods: [] });
        airApi?.initShipAirUnits?.(newShip);
        const isSub = shipApi.SHIP_CLASSES[job.classKey]?.role === 'SS';
        const newFleet = cloneFleetDef({
          id: `commissioned_${Date.now()}_${Math.floor(Math.random() * 999)}`,
          name: `${job.shipName}隊`,
          short: job.shipName,
          owner: job.owner,
          type: isSub ? 'SS' : (shipApi.SHIP_CLASSES[job.classKey]?.role || 'DD'),
          formation: 'double_column',
          lat: homeBase.lat,
          lon: homeBase.lon,
          strategicZoneId: homeBase.zoneId || 'zone_home_islands',
          dockedBaseId: homeBase.id,
          speedMode: 'cruise',
          radioSilence: true,
          fuel: 1200,
          maxFuel: 1200,
          baseFuelPerHour: 10,
          maxFuelMultiplier: 1.8,
          ships: [newShip]
        }, getEraMaxShips(dateInfo.year, isSub, strategicState.factions?.[job.owner]));
        strategicState.fleets.push(newFleet);
        if (job.owner === playerSide) logs.push(`【新造艦竣工】${homeBase.short}工廠にて「${job.shipName}」が竣工・入港就役しました！`);
      });
    }

    (strategicState.fleets || []).forEach((f) => {
      (f.ships || []).forEach((sh) => {
        if (sh.sunk) return;
        if (sh.refitJob) {
          sh.refitJob.daysLeft = Math.max(0, sh.refitJob.daysLeft - days);
          if (sh.refitJob.daysLeft === 0) {
            const pk = sh.refitJob.presetKey, lbl = sh.refitJob.label, kind = sh.refitJob.kind;
            if (kind === 'fieldMod') sh.fieldMods = Array.from(new Set([...(sh.fieldMods || []), pk]));
            else sh.refits = Array.from(new Set([...(sh.refits || []), pk]));
            sh.mods = shipApi.getShipAppliedMods(sh);
            sh.parts = shipApi.createShipParts(sh.classKey, sh.mods);
            sh.refitJob = null;
            if (f.owner === playerSide) logs.push(`【兵装改装完了】${sh.name}の「${lbl}」工事が完了しました！`);
          }
        }
        if (sh.repairJob) {
          sh.repairJob.daysLeft = Math.max(0, sh.repairJob.daysLeft - days);
          if (sh.repairJob.daysLeft === 0) {
            (sh.parts || []).forEach((p) => { p.hp = 100; p.fire = 0; p.flood = 0; p.submerged = false; });
            sh.listDeg = 0;
            sh.counterFloodCount = 0;
            sh.landingCraftLost = 0;
            sh.repairJob = null;
            if (f.owner === playerSide) logs.push(`【修理完了】${sh.name}の損傷復旧工事が完了し戦列へ復帰しました！`);
          }
        }
      });
    });

    (strategicState.fleets || []).forEach((f) => {
      const hasBusyShip = (f.ships || []).some((sh) => !sh.sunk && (sh.refitJob || sh.repairJob));
      if (f.waypoints?.length && !hasBusyShip) {
        if (f.dockedBaseId) f.dockedBaseId = null;
        const spec = getFleetMovementSpec(f, strategicState.factions?.[f.owner]);
        let remNm = spec.speedKt * 72;
        while (remNm > 1 && f.waypoints.length) {
          const wp = f.waypoints[0];
          const dist = calcNauticalMiles(f.lat, f.lon, wp[0], wp[1]);
          if (dist <= remNm) {
            f.lat = wp[0];
            f.lon = wp[1];
            f.waypoints.shift();
            remNm -= dist;
          } else {
            const r = remNm / dist;
            f.lat += (wp[0] - f.lat) * r;
            f.lon += (wp[1] - f.lon) * r;
            remNm = 0;
          }
        }
        const nearestZone = (world.STRATEGIC_SEA_ZONES || []).map((z) => ({ z, d: calcNauticalMiles(f.lat, f.lon, z.lat, z.lon) })).sort((a, b) => a.d - b.d)[0]?.z;
        if (nearestZone) f.strategicZoneId = nearestZone.id;
      }

      if (f.dockedBaseId) {
        const dockBase = (strategicState.bases || []).find((b) => b.id === f.dockedBaseId && (b.owner === f.owner || isAlliedFaction(b.owner, f.owner)));
        if (dockBase && (dockBase.portLv || 0) >= 1) {
          f.lat = dockBase.lat;
          f.lon = dockBase.lon;
          resupplyFleetAtBase(f, dockBase, nextTurn);
        } else {
          f.dockedBaseId = null;
        }
      }
    });

    const pendingEncounters = [];
    (world.STRATEGIC_SEA_ZONES || []).forEach((zone) => {
      // 港湾入港中の艦隊（dockedBaseId あり）は拠点内に格納されており外洋遭遇戦から除外
      const zoneFleets = (strategicState.fleets || []).filter((f) => !f.dockedBaseId && f.strategicZoneId === zone.id && (f.ships || []).some((sh) => !sh.sunk));
      const axisFleets = zoneFleets.filter((f) => getAllianceKey(f.owner) === 'AXIS');
      const alliesFleets = zoneFleets.filter((f) => getAllianceKey(f.owner) === 'ALLIES');
      if (!axisFleets.length || !alliesFleets.length) return;

      const hasHostility = axisFleets.some((af) => alliesFleets.some((bf) => areFactionsAtWar(af.owner, bf.owner, dateInfo.year, dateInfo.month)));
      if (!hasHostility) return;

      const isActionableFleet = (f) => {
        if (f.type !== 'TP') return true;
        ensureFleetIntel(f);
        return Boolean(f.tacticalCommand && hasConvoyEscortShip(f));
      };

      const axisActionable = axisFleets.filter(isActionableFleet);
      const alliesActionable = alliesFleets.filter(isActionableFleet);

      if (axisActionable.length > 0 && alliesActionable.length > 0) {
        pendingEncounters.push({
          zoneId: zone.id,
          zoneName: zone.name,
          tacticalTheaterId: zone.tacticalTheaterId,
          axisFleets: axisFleets.map((f) => f.id),
          alliesFleets: alliesFleets.map((f) => f.id)
        });
      } else {
        const raidRes = resolveStrategicCommerceRaiding(strategicState, [zone], dateInfo.year, dateInfo.month);
        logs.push(...raidRes.logs);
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
        const aRes = global.SolomonAircraft.processAirFlightsTurn(tacticalState.airFlights, tacticalState.fleets, tacticalState.bases, info.phase, tacticalState.playerSide, tacticalState.factions, tacticalState.intelCatalog, h);
        tacticalState.airFlights = aRes.flights;
      }
      evaluateSurfaceEngagements(tacticalState.fleets, info.phase, h, tacticalState.playerSide, tacticalState.factions, tacticalState.intelCatalog, tacticalState.eraYear, tacticalState.eraMonth);
      getGroundApi().processHourlyGroundOperations?.(tacticalState);
      if (global.SolomonShips?.processShipTurnDamage) {
        tacticalState.fleets.forEach((f) => {
          (f.ships || []).forEach((sh) => { if (!sh.sunk) global.SolomonShips.processShipTurnDamage(sh); });
          f.ships = (f.ships || []).filter((sh) => !sh.sunk);
        });
        tacticalState.fleets = tacticalState.fleets.filter((f) => f.ships.length > 0);
      }
    }

    const outcome = evaluateScenarioOutcome(tacticalState);
    applyTacticalOutcomeToStrategic(strategicState, tacticalState);
    return { ok: true, outcome };
  }

  function findOpenSeaCoord(lat, lon, baseList = []) {
    const mapApi = global.SolomonMap;
    if (!mapApi?.isPointOnLand || !mapApi.isPointOnLand(lat, lon, baseList)) {
      return [Number(lat.toFixed(3)), Number(lon.toFixed(3))];
    }
    for (let step = 1; step <= 18; step++) {
      const d = step * 0.08;
      for (const [dLat, dLon] of [[d, 0], [-d, 0], [0, d], [0, -d], [d, d], [-d, d], [d, -d], [-d, -d]]) {
        const cLat = lat + dLat, cLon = lon + dLon;
        if (!mapApi.isPointOnLand(cLat, cLon, baseList)) {
          return [Number(cLat.toFixed(3)), Number(cLon.toFixed(3))];
        }
      }
    }
    return [Number(lat.toFixed(3)), Number(lon.toFixed(3))];
  }

  function extractTacticalScenarioFromStrategic(strategicState, zoneId) {
    const world = global.SolomonStrategicWorld;
    const zone = (world?.STRATEGIC_SEA_ZONES || []).find((z) => z.id === zoneId) || { id: zoneId, lat: -8.55, lon: 158.45, tacticalTheaterId: 'solomon_1942_08' };
    const isSolomonsTheater = zone.tacticalTheaterId === 'solomon_1942_08';

    if (isSolomonsTheater && !strategicState?.fleets?.length) {
      return createBattleState({ eraYear: strategicState?.eraYear || 1942, eraMonth: strategicState?.eraMonth || 8, playerSide: strategicState?.playerSide || 'JP', mode: 'tactical', sourceZoneId: zone.id });
    }

    const theaterBases = isSolomonsTheater ? undefined : [];
    const zoneFleets = (strategicState?.fleets || []).filter((f) => !f.dockedBaseId && f.strategicZoneId === zone.id && (f.ships || []).some((sh) => !sh.sunk));
    const localFleets = zoneFleets.map((f, idx) => {
      const c = JSON.parse(JSON.stringify(f));
      const isAxis = getAllianceKey(c.owner) === 'AXIS';
      const rawLat = (isAxis ? -8.65 : -9.15) + (idx % 4) * 0.06;
      const rawLon = (isAxis ? 159.45 : 159.95) + Math.floor(idx / 4) * 0.08;
      const [safeLat, safeLon] = findOpenSeaCoord(rawLat, rawLon, theaterBases || bases);
      c.lat = safeLat;
      c.lon = safeLon;
      c.waypoints = [];
      c.collisionIsland = null;
      return c;
    });

    return createBattleState({
      mode: 'tactical',
      scenarioId: zone.tacticalTheaterId || zone.id,
      sourceZoneId: zone.id,
      eraYear: strategicState?.eraYear || 1942,
      eraMonth: strategicState?.eraMonth || 8,
      playerSide: strategicState?.playerSide || 'JP',
      currentTurn: 1,
      maxTurn: 72,
      factions: strategicState?.factions,
      intelCatalog: strategicState?.intelCatalog,
      bases: theaterBases,
      fleets: localFleets
    });
  }

  function applyTacticalOutcomeToStrategic(strategicState, tacticalState) {
    if (!strategicState || !tacticalState) return { zoneId: null, survivingCount: 0, lostCount: 0 };
    const sourceZoneId = tacticalState.sourceZoneId || 'zone_solomons';
    const allTacFleets = [...(tacticalState.fleets || []), ...(tacticalState.withdrawnFleets || [])];
    const tacMap = new Map(allTacFleets.map((f) => [f.id, f]));
    const participatedIds = new Set(
      (strategicState.fleets || [])
        .filter((sf) => (!sf.dockedBaseId && sf.strategicZoneId === sourceZoneId) || tacMap.has(sf.id))
        .map((sf) => sf.id)
    );

    let survivingCount = 0;
    let lostCount = 0;
    const updatedFleets = [];

    (strategicState.fleets || []).forEach((sf) => {
      if (!participatedIds.has(sf.id)) {
        updatedFleets.push(sf);
        return;
      }
      const tf = tacMap.get(sf.id);
      if (!tf) {
        lostCount += (sf.ships || []).filter((sh) => !sh.sunk).length;
        return;
      }
      const prevAlive = (sf.ships || []).filter((sh) => !sh.sunk).length;
      const alive = (tf.ships || []).filter((sh) => !sh.sunk);
      lostCount += Math.max(0, prevAlive - alive.length);
      survivingCount += alive.length;
      if (!alive.length) return;

      sf.ships = alive;
      sf.fuel = tf.fuel;
      sf.ammoPct = tf.ammoPct;
      sf.waterPct = tf.waterPct;
      sf.cargoLoad = tf.cargoLoad;
      sf.troopLoad = tf.troopLoad;
      sf.dockedBaseId = null;
      if (tf.type === 'TP') sf.tacticalCommand = Boolean(sf.tacticalCommand) && hasConvoyEscortShip(sf);
      ensureFleetIntel(sf);
      updatedFleets.push(sf);
    });

    allTacFleets.forEach((tf) => {
      if (updatedFleets.some((sf) => sf.id === tf.id)) return;
      const alive = (tf.ships || []).filter((sh) => !sh.sunk);
      if (!alive.length) return;
      const c = JSON.parse(JSON.stringify(tf));
      c.ships = alive;
      c.strategicZoneId = sourceZoneId;
      c.dockedBaseId = null;
      c.waypoints = [];
      c.withdrawDest = null;
      ensureFleetIntel(c);
      updatedFleets.push(c);
      survivingCount += alive.length;
    });

    strategicState.fleets = updatedFleets;

    if (Array.isArray(tacticalState.bases) && tacticalState.bases.length > 0 && Array.isArray(strategicState.bases)) {
      const tacBaseMap = new Map(tacticalState.bases.map((b) => [b.id, b]));
      strategicState.bases.forEach((sb) => {
        const tb = tacBaseMap.get(sb.id);
        if (!tb) return;
        sb.owner = tb.owner;
        sb.runwayDamage = tb.runwayDamage || 0;
        if (tb.airUnits) sb.airUnits = { ...tb.airUnits };
      });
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
    const airApi = global.SolomonAircraft, shipApi = global.SolomonShips, mapApi = global.SolomonMap;
    const logs = [], combatMarkers = [];
    if (!battleState || !airApi || !shipApi) return { logs, combatMarkers };

    const playerSide = battleState.playerSide || 'JP';
    const turn = battleState.currentTurn || 1, eraYear = battleState.eraYear || 1942, eraMonth = battleState.eraMonth || 8;
    const phase = info?.phase || getTurnInfo(turn, battleState.maxTurn).phase, isDayOrTwilight = phase !== 'night';

    if (battleState.mode === 'strategic') advanceFactionResearchAndDoctrine(battleState, 1 / 24, true);

    const enemySides = ALL_FACTIONS.filter((s) => isEnemyFaction(s, playerSide));
    enemySides.forEach((aiSide) => {
      const aiBases = (battleState.bases || []).filter((b) => b.owner === aiSide);
      const aiFleets = (battleState.fleets || []).filter((f) => f.owner === aiSide && (f.ships || []).some((sh) => !sh.sunk));
      if (!aiBases.length && !aiFleets.length) return;

      const aiFact = battleState.factions?.[aiSide] || null;
      const isAllies = getAllianceKey(aiSide) === 'ALLIES';
      if (aiFact) ensureFactionProgression(aiFact, aiSide, eraYear);

      if (!battleState.aiMemory) battleState.aiMemory = {};
      if (!battleState.aiMemory[aiSide]) battleState.aiMemory[aiSide] = { lastSigintBearing: null, lastSigintOrigin: null, lastSigintTurn: -99, strikeCooldownUntil: 0, alertLevel: 0 };
      const mem = battleState.aiMemory[aiSide], doctrine = getEraDoctrineProfile(aiSide, eraYear, aiFact);

      const enemyAirBases = (battleState.bases || []).filter((b) => areFactionsAtWar(b.owner, aiSide, eraYear, eraMonth) && isBaseKnownTo(b, aiSide) && (b.airbaseLv || 0) > 0 && (b.runwayDamage || 0) < 85);
      const allEnemyFleets = (battleState.fleets || []).filter((f) => areFactionsAtWar(f.owner, aiSide, eraYear, eraMonth) && (f.ships || []).some((sh) => !sh.sunk));
      const activeAiFlights = (battleState.airFlights || []).filter((fl) => fl.owner === aiSide);
      const keyBase = aiBases.find((b) => b.id === (isAllies ? 'guadalcanal' : 'buin_shortland')) || aiBases[0] || null;

      const sigintBases = aiBases.filter((b) => (b.airbaseLv || 0) >= 2 || (b.facilities?.radar?.lv || 0) >= 1), sigintFixes = [];
      allEnemyFleets.forEach((ef) => {
        if (ef.radioSilence !== false || ef.intel?.[aiSide]?.visible) return;
        const hits = sigintBases.map((b) => ({ b, d: calcNauticalMiles(b.lat, b.lon, ef.lat, ef.lon) })).filter((x) => x.d <= 360 + (x.b.airbaseLv || 2) * 80 && Math.random() < 0.55);
        if (hits.length) {
          const origin = hits[0].b, brg = calcBearingDeg(origin.lat, origin.lon, ef.lat, ef.lon);
          const estPt = calcDestinationPoint(origin.lat, origin.lon, brg, hits.length >= 2 ? Math.min(340, Math.max(90, hits[0].d + (Math.random() - 0.5) * 45)) : 240);
          sigintFixes.push({ origin, bearingDeg: brg, estLat: estPt[0], estLon: estPt[1], crossFixed: hits.length >= 2 });
          mem.lastSigintBearing = brg; mem.lastSigintOrigin = { lat: origin.lat, lon: origin.lon }; mem.lastSigintTurn = turn;
        }
      });

      const watchtowerAlerts = checkWatchtowerDetections(battleState.airFlights, battleState.bases, phase).filter((rep) => rep.reporterOwner === aiSide);
      const detectedIncomingEnemyAir = (battleState.airFlights || []).some((fl) => areFactionsAtWar(fl.owner, aiSide, eraYear, eraMonth) && fl.mission === 'strike' && (aiBases.some((b) => (b.airbaseLv || 0) > 0 && calcNauticalMiles(b.lat, b.lon, fl.lat, fl.lon) <= (getBaseAirSpec(b)?.rangeNm || 0)) || aiFleets.some((f) => calcNauticalMiles(f.lat, f.lon, fl.lat, fl.lon) <= getFleetSensors(f, phase).airEffNm)));
      mem.alertLevel = (detectedIncomingEnemyAir || watchtowerAlerts.length > 0) ? 3 : Math.max(0, (mem.alertLevel || 0) - 1);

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
        const clampLat = Math.max(-16.65, Math.min(-2.80, Number(lat.toFixed(3)))), clampLon = Math.max(149.0, Math.min(168.5, Number(lon.toFixed(3))));
        if (calcNauticalMiles(fleet.lat, fleet.lon, clampLat, clampLon) < 8) { fleet.waypoints = []; fleet.collisionIsland = null; return true; }
        if (mapApi?.buildAvoidanceWaypoints) {
          const res = mapApi.buildAvoidanceWaypoints([fleet.lat, fleet.lon], [clampLat, clampLon], battleState.bases);
          if (!res.blockedByLand && res.waypoints.length && !mapApi.checkRouteLandCollision([[fleet.lat, fleet.lon], ...res.waypoints], battleState.bases).islandName) { fleet.waypoints = res.waypoints; fleet.collisionIsland = null; return true; }
        }
        if (!mapApi?.checkRouteLandCollision?.([[fleet.lat, fleet.lon], [clampLat, clampLon]], battleState.bases).islandName) { fleet.waypoints = [[clampLat, clampLon]]; fleet.collisionIsland = null; return true; }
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

      const chooseSearchBearing = (originLat, originLon, defaultBrg) => {
        if (recentGhostContacts.length) return calcBearingDeg(originLat, originLon, recentGhostContacts[0].estLat, recentGhostContacts[0].estLon);
        if (sigintFixes.length) return calcBearingDeg(originLat, originLon, sigintFixes[0].estLat, sigintFixes[0].estLon);
        if (mem.lastSigintOrigin && (turn - mem.lastSigintTurn) <= 4 && typeof mem.lastSigintBearing === 'number') { const proj = calcDestinationPoint(mem.lastSigintOrigin.lat, mem.lastSigintOrigin.lon, mem.lastSigintBearing, 220); return calcBearingDeg(originLat, originLon, proj[0], proj[1]); }
        return (defaultBrg + (((turn * 29 + Math.round(Math.abs(originLat * 10))) % 50) - 25) + 360) % 360;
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

        const reconCap = airApi.getReconCapability('base', b, 3);
        if (reconCap.useDedicated && reconCap.maxLines > 0 && !activeAiFlights.some((fl) => fl.originType === 'base' && fl.originId === b.id && fl.mission === 'recon') && (turn - (b.aiLastReconTurn || -9)) >= 4 && (b.fuel || 0) >= 40) {
          const bearing = chooseSearchBearing(b.lat, b.lon, keyBase && calcNauticalMiles(b.lat, b.lon, keyBase.lat, keyBase.lon) > 25 ? calcBearingDeg(b.lat, b.lon, keyBase.lat, keyBase.lon) : (isAllies ? 315 : 135));
          const lines = Math.min(reconCap.maxLines, b.airType === 'seaplane' ? 3 : 2);
          const recRes = airApi.launchReconSector('base', b, { bearingDeg: bearing, rangeNm: Math.min(reconCap.maxRangeNm, Math.max(200, Math.round(reconCap.maxRangeNm * 0.74))), spreadDeg: lines > 1 ? 65 : 0, lineCount: lines }, phase);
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
            } else {
              assignSeaRoute(f, nearestExit.lat, nearestExit.lon);
            }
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

          const reconCap = airApi.getReconCapability('fleet', f, 3);
          if (!launchedAirThisTurn && reconCap.maxLines > 0 && !activeAiFlights.some((fl) => fl.originType === 'fleet' && fl.originId === f.id && fl.mission === 'recon') && !visibleContacts.length && (turn - (f.aiLastReconTurn || -9)) >= 3) {
            const prevSilence = f.radioSilence; f.radioSilence = false;
            const bearing = chooseSearchBearing(f.lat, f.lon, keyBase && calcNauticalMiles(f.lat, f.lon, keyBase.lat, keyBase.lon) > 30 ? calcBearingDeg(f.lat, f.lon, keyBase.lat, keyBase.lon) : (isAllies ? 315 : 135));
            const lines = Math.min(reconCap.maxLines, 3);
            const recRes = airApi.launchReconSector('fleet', f, { bearingDeg: bearing, rangeNm: Math.min(reconCap.maxRangeNm, 290), spreadDeg: lines > 1 ? 60 : 0, lineCount: lines }, phase);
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
          const hasSurfaceRadar = (getFleetSensors(f, phase).surfaceRadarNm || 0) > 0;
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
      f.speedMode = 'cruise'; f.formation = 'ring'; f.radioSilence = true; f.zigzag = false; f.aswSweepMode = false;
      const ownZones = (battleState.withdrawalZones || DEFAULT_WITHDRAWAL_ZONES).filter((z) => z.owner === f.owner || isAlliedFaction(z.owner, f.owner));
      const targetZone = ownZones.sort((a, b) => calcNauticalMiles(f.lat, f.lon, a.lat, a.lon) - calcNauticalMiles(f.lat, f.lon, b.lat, b.lon))[0] || { lat: -16.55, lon: 168.00, radiusNm: 35, short: f.withdrawDest };
      if (!f.waypoints?.length && calcNauticalMiles(f.lat, f.lon, targetZone.lat, targetZone.lon) > (targetZone.radiusNm || 32)) {
        if (mapApi?.buildAvoidanceWaypoints) {
          const res = mapApi.buildAvoidanceWaypoints([f.lat, f.lon], [targetZone.lat, targetZone.lon], battleState.bases);
          if (!res.blockedByLand && res.waypoints.length) f.waypoints = res.waypoints;
        }
      }
      if (calcNauticalMiles(f.lat, f.lon, targetZone.lat, targetZone.lon) <= (targetZone.radiusNm || 32)) {
        const wRes = withdrawFleetFromTheater(f, battleState, targetZone, `戦域離脱指令（${f.withdrawDest}）`);
        if (wRes.ok) logs.push(`【戦域離脱】${f.name}は${wRes.destLabel}へ向けて戦域から離脱しました（生還${wRes.shipCount}隻）。`);
      }
    });

    return { logs, combatMarkers };
  }

  function evaluateScenarioOutcome(battleState) {
    const shipApi = global.SolomonShips;
    const rolePoints = { CV: 120, BB: 110, CA: 55, CS: 45, AV: 40, CL: 32, DD: 18, APD: 16, TP: 24, PB: 12, SS: 22 };
    const mkStat = () => ({ sunk: [], heavyDamaged: [], withdrawn: [], active: [], lossPts: 0, basePts: 0 });
    const stats = { AXIS: mkStat(), ALLIES: mkStat() };
    ALL_FACTIONS.forEach((code) => { stats[code] = mkStat(); });

    const inspectFleetList = (list, isWithdrawn) => {
      (list || []).forEach((f) => {
        const side = f.owner;
        const ak = getAllianceKey(side);
        if (!stats[side] || !stats[ak]) return;
        (f.ships || []).forEach((sh) => {
          const sc = shipApi?.SHIP_CLASSES?.[sh.classKey] || { role: 'DD' };
          const pts = rolePoints[sc.role] || 15;
          if (sh.sunk) {
            if (sh.sunkReason === '母潜へ収容完了') return;
            const entry = `${sh.name}(${shipApi?.SHIP_ROLE_DEFS?.[sc.role]?.short || sc.role})`;
            stats[side].sunk.push(entry);
            stats[side].lossPts += pts;
            stats[ak].sunk.push(entry);
            stats[ak].lossPts += pts;
          } else if (isWithdrawn) {
            stats[side].withdrawn.push(sh.name);
            stats[ak].withdrawn.push(sh.name);
          } else {
            const eff = shipApi?.getShipEffectiveStats ? shipApi.getShipEffectiveStats(sh) : { severity: 0 };
            if (eff.severity >= 3) {
              stats[side].heavyDamaged.push(sh.name);
              stats[side].lossPts += Math.round(pts * 0.45);
              stats[ak].heavyDamaged.push(sh.name);
              stats[ak].lossPts += Math.round(pts * 0.45);
            } else {
              stats[side].active.push(sh.name);
              stats[ak].active.push(sh.name);
            }
          }
        });
      });
    };

    inspectFleetList(battleState?.fleets, false);
    inspectFleetList(battleState?.withdrawnFleets, true);

    const hasTheaterBases = Array.isArray(battleState?.bases) && battleState.bases.length > 0;
    const keyBaseWeights = { guadalcanal: 140, tulagi: 60, tassafaronga: 35, taivu_point: 35, buin_shortland: 70, santa_isabel: 30 };
    if (hasTheaterBases) {
      battleState.bases.forEach((b) => {
        const ak = getAllianceKey(b.owner);
        if ((ak === 'AXIS' || ak === 'ALLIES') && keyBaseWeights[b.id]) {
          stats[b.owner].basePts += keyBaseWeights[b.id];
          stats[ak].basePts += keyBaseWeights[b.id];
        }
      });
    }

    const axisNet = stats.AXIS.basePts + stats.ALLIES.lossPts - stats.AXIS.lossPts;
    const alliesNet = stats.ALLIES.basePts + stats.AXIS.lossPts - stats.ALLIES.lossPts;
    const diff = axisNet - alliesNet;

    const playerSide = battleState?.playerSide || 'JP';
    const playerIsAxis = getAllianceKey(playerSide) === 'AXIS';
    const playerDiff = playerIsAxis ? diff : -diff;
    let verdict = '戦略的引き分け（戦線膠着）';
    if (playerDiff >= 140) verdict = `${ownerLabel(playerSide)} 決定的大勝利`;
    else if (playerDiff >= 55) verdict = `${ownerLabel(playerSide)} 戦術的勝利`;
    else if (playerDiff <= -140) verdict = `${ownerLabel(playerSide)} 戦略的敗北`;
    else if (playerDiff <= -55) verdict = `${ownerLabel(playerSide)} 戦術的敗北`;

    const henderson = hasTheaterBases ? battleState.bases.find((b) => b.id === 'guadalcanal') : null;
    return {
      playerSide,
      verdict,
      jpNet: axisNet,
      usNet: alliesNet,
      axisNet,
      alliesNet,
      stats,
      hasTheaterBases,
      hendersonOwner: henderson?.owner || 'US'
    };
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
    TECH_TREE_DEFS, DOCTRINE_TREE_DEFS, ensureFactionProgression, recalculateFactionModifiers,
    unlockDoctrineByPlayer, setManualTorpedoType, setResearchFocus, advanceFactionResearchAndDoctrine,
    getEraDoctrineProfile, getEraMaxShips,
    bases, isBaseKnownTo, getBaseMaxStock, getBaseById: (id, baseList = bases) => baseList.find((b) => b.id === id),
    ensureBaseIntel, recordBaseIntelSnapshot,
    getBaseAirSpec, summarizeBaseDefense, getBaseAutoGuardRange, getFleetSensors, evaluateHiddenBaseDiscovery, checkWatchtowerDetections,
    processDailyBaseLogistics, processHourlyBaseRepairs, processSubmarineHourlyCycle,
    findNearbyFriendlyBase, findNearbyEnemyBase, findNearbyLandingTarget, findNearbyMergeableFleets, findNearbyCarrierSub,
    hasConvoyEscortShip, setConvoyTacticalFlag, getFleetCargoCapacity, loadCargoAndTroopsToFleet,
    resupplyFleetAtBase, unloadFleetCargoToBase,
    startShipRefit, startShipRepair, startShipConstruction, processStrategicTurn,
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