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

  const FACTION_ALLIANCES = {
    AXIS: ['JP', 'IT', 'DE', 'MAN', 'TH'],
    ALLIES: ['US', 'UK', 'NL', 'AU', 'CN', 'CCP']
  };

  function getAllianceKey(side = 'JP') {
    return FACTION_ALLIANCES.AXIS.includes(side) ? 'AXIS' : 'ALLIES';
  }

  function getAlliedOwners(side = 'JP') {
    const grp = FACTION_ALLIANCES[getAllianceKey(side)] || [];
    return grp.filter((o) => o !== side);
  }

  function getEnemyOwners(side = 'JP') {
    const enemyKey = getAllianceKey(side) === 'AXIS' ? 'ALLIES' : 'AXIS';
    return [...(FACTION_ALLIANCES[enemyKey] || [])];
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

  const LAND_TERRAIN_TYPES = {
    road:          { key: 'road', label: '整備道路', speedMul: 1.0, heavySpeedMul: 0.90, supplyEff: 1.0, heavyWeaponAllowed: true, armorAttrition: 0, note: '車両・重砲の通行が容易で補給効率100%' },
    coastal_track: { key: 'coastal_track', label: '沿岸道・軽易路', speedMul: 0.65, heavySpeedMul: 0.45, supplyEff: 0.75, heavyWeaponAllowed: true, armorAttrition: 0.03, note: '移動速度65%・補給効率75%・重砲は半速' },
    jungle:        { key: 'jungle', label: '密林・山岳路', speedMul: 0.35, heavySpeedMul: 0.0, supplyEff: 0.40, heavyWeaponAllowed: false, armorAttrition: 0.08, note: '悪路（速度35%・補給効率40%・重要塞砲通行不可・車両損耗大）' }
  };

  const BASE_FACILITY_TYPES = {
    airfield: { key: 'airfield', label: '飛行場', cementPerLv: 120 }, seaplane: { key: 'seaplane', label: '水上機基地', cementPerLv: 60 },
    port: { key: 'port', label: '港湾・泊地', cementPerLv: 100 }, aa: { key: 'aa', label: '対空砲陣地', cementPerLv: 50 },
    bunker: { key: 'bunker', label: 'トーチカ・掩体壕', cementPerLv: 70 }, coastal: { key: 'coastal', label: '水際防御陣地', cementPerLv: 65 },
    mines: { key: 'mines', label: '機雷原', cementPerLv: 20 }, radar: { key: 'radar', label: '対空・水上電探網', cementPerLv: 45 }
  };

  const GROUND_WEAPON_ROWS = [
    ['bulldozer', '大型ブルドーザー', 'heavyMachinery', 4, { owner: 'BOTH', buildPower: 18, fuelUsePerDay: 4, note: '飛行場・陣地の急速設営に不可欠な重機（燃料消費あり）' }],
    ['grader', 'ロードグレーダー・転圧機', 'heavyMachinery', 4, { owner: 'BOTH', buildPower: 14, fuelUsePerDay: 3, note: '滑走路の整地・転圧を担う土木機械' }],
    ['daihatsu_lc', '大発動艇（大発）', 'landingCraft', 3, { owner: 'JP', landingCap: 45, landingBonus: 0.25, note: '日本軍の主力上陸用舟艇・泊地揚陸と強襲上陸を支援' }],
    ['lvt_amtrac', 'LVT水陸両用車', 'landingCraft', 3, { owner: 'US', landingCap: 40, landingBonus: 0.40, softAttack: 4, armor: 2, note: '米海兵隊の水陸両用装軌車・珊瑚礁を越えて上陸可能' }],
    ['type92_hmg', '九二式重機関銃', 'infantryWeapon', 1, { owner: 'JP', softAttack: 6, defense: 8, note: '日本陸海軍陸戦隊の標準重機関銃・水際防御と拠点防衛の要' }],
    ['type96_25mm', '九六式25mm連装機銃', 'antiAir', 1, { owner: 'JP', airAttack: 10, softAttack: 6, coastalAttack: 4, defense: 6, note: '海軍陸戦隊・基地防空の主力機関砲（上陸舟艇への水平射撃も可）' }],
    ['type96_15cm', '九六式十五糎榴弾砲', 'artillery', 3, { owner: 'JP', softAttack: 18, hardAttack: 8, coastalAttack: 10, note: '日本陸軍の主力重榴弾砲・地上陣地制圧に絶大な威力' }],
    ['jp_14cm_coastal', '三年式14cm単装沿岸砲', 'coastalArtillery', 3, { owner: 'JP', rangeClass: 'light', softAttack: 12, hardAttack: 12, coastalAttack: 18, note: '軽巡洋艦の主砲を転用した海軍陸戦隊の主力沿岸砲（輸送・据付容易）' }],
    ['jp_127mm_aa', '八九式12.7cm連装高角砲', 'antiAir', 3, { owner: 'JP', rangeClass: 'light', airAttack: 18, softAttack: 10, hardAttack: 10, coastalAttack: 14, note: '主要要塞・航空基地に配備される高射・対艦両用の重高角砲' }],
    ['jp_15cm_coastal', '四五式15cm加農砲（要塞砲）', 'coastalArtillery', 5, { owner: 'JP', rangeClass: 'heavy', needsEmplacement: true, softAttack: 15, hardAttack: 18, coastalAttack: 25, note: '重巡・軽巡にも有効打を与える重沿岸砲（要塞陣地・セメント据付必須）' }],
    ['jp_20cm_coastal', '三年式20cm単装沿岸砲', 'coastalArtillery', 7, { owner: 'JP', rangeClass: 'heavy', needsEmplacement: true, softAttack: 18, hardAttack: 26, coastalAttack: 34, note: '旧式装甲巡洋艦の主砲を転用した最大級の要塞巨砲（大重量・要塞化必須）' }],
    ['type88_75mm_aa', '八八式七糎野戦高射砲', 'antiAir', 2, { owner: 'JP', airAttack: 12, hardAttack: 7, coastalAttack: 5, note: '陸海軍共通の標準高射砲・移動と展開が比較的容易' }],
    ['us_5in51_coastal', '5インチ51口径単装沿岸砲', 'coastalArtillery', 3, { owner: 'US', rangeClass: 'light', softAttack: 13, hardAttack: 14, coastalAttack: 20, note: '米海兵防御大隊の主力平射沿岸砲・高い発射速度で駆逐艦・輸送船を阻止' }],
    ['us_5in38_dp', '5インチ38口径単装両用砲', 'coastalArtillery', 4, { owner: 'US', rangeClass: 'light', airAttack: 18, softAttack: 12, hardAttack: 13, coastalAttack: 19, note: '対空・対艦の双方に極めて高い性能を発揮する米軍最優秀両用砲' }],
    ['us_155mm_gpf', '155mmカノン砲 M1918(GPF)', 'coastalArtillery', 5, { owner: 'US', rangeClass: 'heavy', needsEmplacement: true, softAttack: 18, hardAttack: 18, coastalAttack: 24, note: '長射程・大威力の重カノン砲・大型艦の艦砲射撃にも対抗可能' }],
    ['us_90mm_aa', '90mm高射砲 M1', 'antiAir', 3, { owner: 'US', airAttack: 16, softAttack: 10, hardAttack: 14, coastalAttack: 10, note: 'B-17級の高高度爆撃機にも届く強力高射砲（対艦・対戦車水平射撃も可）' }],
    ['bofors_40mm', 'ボフォース40mm機関砲', 'antiAir', 2, { owner: 'US', airAttack: 16, softAttack: 7, coastalAttack: 5, defense: 6, note: '低空襲撃機に対して絶大な弾幕を張る高性能対空機関砲' }],
    ['type97_chiha', '九七式中戦車（チハ）', 'armor', 4, { owner: 'JP', softAttack: 14, hardAttack: 10, armor: 6, fuelUsePerDay: 3, note: '日本軍の主力中戦車・歩兵支援と陣地突破に有効' }],
    ['m4_sherman', 'M4中戦車（シャーマン）', 'armor', 5, { owner: 'US', softAttack: 20, hardAttack: 22, armor: 14, fuelUsePerDay: 4, note: '厚い傾斜装甲と75mm砲を備える連合軍主力中戦車' }]
  ];
  const GROUND_WEAPON_TYPES = Object.fromEntries(GROUND_WEAPON_ROWS.map(([k, name, category, cargoWeight, extra]) => [k, { name, category, cargoWeight, ...extra }]));

  const TECH_TREE_DEFS = {
    JP: [
      { key: 'jp_torp_mod2', name: '九一式航空魚雷 改二実用化', minYear: 1938, requiredDays: 210, prereq: [], effect: { torpedoKey: 'type91_mod2' }, desc: '安定枠板と浅深度航走機構の完成' },
      { key: 'jp_25mm_aa_net', name: '九六式25mm機銃量産・対空弾幕網', minYear: 1937, requiredDays: 180, prereq: [], effect: { shipAaMul: 1.08, baseAaMul: 1.10 }, desc: '艦艇・基地の対空機関砲配備を拡充' },
      { key: 'jp_midget_sub', name: '特殊潜航艇（甲標的）実戦化', minYear: 1941, requiredDays: 200, prereq: [], effect: { unlockUnit: 'kohyoteki_ss' }, desc: '母潜・基地発進による泊地隠密奇襲が可能' },
      { key: 'jp_radar_mark21', name: '二一号・二二号電探開発', minYear: 1941, requiredDays: 270, prereq: ['jp_25mm_aa_net'], effect: { shipAaMul: 1.14, shipAswMul: 1.08 }, desc: '艦載対空・水上警戒電探の戦列配備' },
      { key: 'jp_torp_mod3', name: '九一式航空魚雷 改三（炸薬増量）', minYear: 1942, requiredDays: 240, prereq: ['jp_torp_mod2'], effect: { torpedoKey: 'type91_mod3' }, desc: '大型艦の装甲帯突破力を強化' },
      { key: 'jp_asw_sonar93', name: '九三式水中聴音機・三式爆雷', minYear: 1941, requiredDays: 210, prereq: [], effect: { shipAswMul: 1.24 }, desc: '駆逐艦・海防艦の深深度対潜探知と爆雷威力を向上' },
      { key: 'jp_maruyu_transport', name: '三式潜航輸送艇（まるゆ）量産', minYear: 1943, requiredDays: 210, prereq: [], effect: { unlockUnit: 'maruyu_ss' }, desc: '封鎖孤島への隠密潜航物資輸送（モグラ輸送）を実現' },
      { key: 'jp_i400_seiran', name: '伊400型潜特型＆特殊攻撃機「晴嵐」', minYear: 1944, requiredDays: 320, prereq: ['jp_midget_sub'], effect: { unlockUnit: 'i400_ss' }, desc: '晴嵐3機搭載の水中空母による超長距離隠密奇襲' },
      { key: 'jp_torp_mod7', name: '九一式航空魚雷 改七（高高度高速投下）', minYear: 1944, requiredDays: 300, prereq: ['jp_torp_mod3'], effect: { torpedoKey: 'type91_mod7' }, desc: '420kg炸薬・高速雷撃対応型' },
      { key: 'jp_12cm_rocket_aa', name: '12cm噴進砲・三式焼霰弾対空網', minYear: 1944, requiredDays: 270, prereq: ['jp_radar_mark21'], effect: { shipAaMul: 1.28, baseAaMul: 1.24, amphibPrepEffMul: 1.15 }, desc: '艦隊防空火力および対地支援弾幕の濃密化' }
    ],
    US: [
      { key: 'us_5in38_fcs', name: '5インチ38口径両用砲＆Mk37射撃盤', minYear: 1938, requiredDays: 210, prereq: [], effect: { shipAaMul: 1.12, baseAaMul: 1.10, amphibPrepEffMul: 1.12 }, desc: '高精度対空・対地レーダー連動射撃指揮装置の配備' },
      { key: 'us_cxam_sg_radar', name: 'CXAM対空電探＆SGマイクロ波水上電探', minYear: 1941, requiredDays: 260, prereq: ['us_5in38_fcs'], effect: { shipAaMul: 1.20, shipAswMul: 1.12 }, desc: '夜間・悪天候下での精密水上測距と早期警戒を実現' },
      { key: 'us_seabees_heavy', name: '海軍建設大隊（シービーズ）重機設営工兵', minYear: 1941, requiredDays: 180, prereq: [], effect: { machineryMul: 1.35 }, desc: 'ブルドーザー・グレーダーによる滑走路急速設営・復旧' },
      { key: 'us_bofors_oerlikon', name: 'ボフォース40mm＆エリコン20mm大量配備', minYear: 1942, requiredDays: 220, prereq: ['us_5in38_fcs'], effect: { shipAaMul: 1.32, baseAaMul: 1.25 }, desc: '近接防空火網の飛躍的強化' },
      { key: 'us_mk13_improved', name: 'Mk13航空魚雷 安定尾翼・長帽改良', minYear: 1942, requiredDays: 210, prereq: [], effect: { torpedoKey: 'mk13_improved' }, desc: '高速・高高度投下時の不発と深度暴走を解消' },
      { key: 'us_mk14_torp_fix', name: 'Mk14潜水艦魚雷 磁気信管・深度調整改良', minYear: 1943, requiredDays: 220, prereq: [], effect: { subTorpFix: true }, desc: '潜水艦用Mk14魚雷の早期爆発・深度過深不具合を解消' },
      { key: 'us_hedgehog_asw', name: 'ヘッジホッグ前方投射対潜弾＆対潜電探', minYear: 1943, requiredDays: 240, prereq: ['us_cxam_sg_radar'], effect: { shipAswMul: 1.35 }, desc: 'ソナー探知を維持したまま深々度潜水艦へ集中対潜弾投射' },
      { key: 'us_vt_fuze', name: 'VT信管（近接信管）実用配備', minYear: 1943, requiredDays: 300, prereq: ['us_cxam_sg_radar', 'us_bofors_oerlikon'], effect: { shipAaMul: 1.52, baseAaMul: 1.38 }, desc: '対空砲弾の自動近接起爆により迎撃効率が劇的向上' },
      { key: 'us_mk13_late', name: 'Mk13航空魚雷 後期完成型', minYear: 1944, requiredDays: 260, prereq: ['us_mk13_improved'], effect: { torpedoKey: 'mk13_late' }, desc: '信頼性と雷速を極限まで高めた後期型' }
    ]
  };

  const DOCTRINE_TREE_DEFS = {
    JP: [
      { key: 'jp_doc_night_torp', name: '夜間水雷強襲・梯形陣突撃戦術', minYear: 1937, costPts: 35, prereq: [], formationKey: 'echelon', bonus: { torpMul: 1.12, nightHitMul: 1.12 }, amphibPrep: { nightLandingBonus: 1.25 }, desc: '夜間梯形陣での酸素魚雷一斉射撃と夜間奇襲揚陸練度を強化' },
      { key: 'jp_doc_sub_screen', name: '潜水艦散開線哨戒・漸減邀撃ドクトリン', minYear: 1938, costPts: 30, prereq: [], maxSubmarines: 1, desc: '単艦広域散開による敵機動部隊の早期捕捉と一撃離脱雷撃' },
      { key: 'jp_doc_carrier_mass', name: '航空艦隊集中運用・アウトレンジ戦法', minYear: 1940, costPts: 45, prereq: [], formationKey: 'double_column', bonus: { capMul: 1.08, evasionMul: 1.06 }, desc: '複数空母の攻撃隊同時発進と艦隊運動を体系化' },
      { key: 'jp_doc_ring_aa', name: '輪型陣対空防御・直掩管制改善', minYear: 1942, costPts: 65, prereq: ['jp_doc_carrier_mass'], formationKey: 'ring', bonus: { aaMul: 1.15, capMul: 1.12 }, desc: '米機動部隊との空母戦の戦訓から輪型陣防空を改善' },
      { key: 'jp_doc_amphib_support', name: '逆上陸支援射撃・戦艦対地砲撃戦訓', minYear: 1942, costPts: 55, prereq: [], amphibPrep: { allowedRoles: ['DD', 'CL', 'CA', 'BB'], efficiencyMul: 1.15, suppressHours: 4 }, desc: '飛行場・水際陣地砲撃の戦訓により、戦艦を含む支援砲撃と水際制圧を体系化' },
      { key: 'jp_doc_wolfpack', name: '通商破壊・潜水艦群狼戦術（ウルフパック）', minYear: 1942, costPts: 60, prereq: [], maxSubmarines: 3, desc: 'IF戦訓分岐：最大3隻までの潜水隊編成と船団包囲雷撃を解禁' },
      { key: 'jp_doc_asw_convoy', name: '海上護衛総司令部・対潜掃討戦訓', minYear: 1943, costPts: 75, prereq: [], formationKey: 'dispersed', bonus: { aswMul: 1.24, evasionMul: 1.08 }, desc: '通商破壊戦の戦訓に基づく船団散開・対潜制圧' }
    ],
    US: [
      { key: 'us_doc_fdo_ring', name: 'FDO戦闘機管制・輪型陣防空ドクトリン', minYear: 1941, costPts: 35, prereq: [], formationKey: 'ring', bonus: { aaMul: 1.16, capMul: 1.18 }, desc: 'レーダー誘導による直掩戦闘機管制と空母輪型陣の確立' },
      { key: 'us_doc_amphib_fire', name: '海兵隊水陸両用・事前艦砲支援ドクトリン', minYear: 1941, costPts: 40, prereq: [], amphibPrep: { allowedRoles: ['DD', 'CL', 'CA', 'BB'], efficiencyMul: 1.22, mineClearProb: 0.25, suppressHours: 5 }, desc: '観測機連携による戦艦・巡洋艦の事前準備砲撃と駆逐艦の機雷掃海を標準化' },
      { key: 'us_doc_radar_gunnery', name: 'SG水上電探夜間先制射撃ドクトリン', minYear: 1942, costPts: 55, prereq: [], formationKey: 'line_ahead', bonus: { gunMul: 1.12, nightHitMul: 1.22 }, radarFirstStrikeProb: 0.58, desc: '夜戦の戦訓を反映し、電探測距による夜間先制砲撃を徹底' },
      { key: 'us_doc_wolfpack', name: '群狼作戦（Coordinated Attack Group）', minYear: 1943, costPts: 60, prereq: [], maxSubmarines: 3, desc: 'レーダー連携による最大3隻までの潜水隊編成・同時集中雷撃を解禁' },
      { key: 'us_doc_sfcp_assault', name: '統合火力支援班（SFCP）・要塞破砕戦訓', minYear: 1943, costPts: 70, prereq: ['us_doc_amphib_fire'], amphibPrep: { allowedRoles: ['DD', 'CL', 'CA', 'BB', 'APD'], efficiencyMul: 1.48, mineClearProb: 0.45, suppressHours: 6 }, desc: '上陸戦の戦訓によりトーチカ直接射撃とロケット弾近接制圧を確立' },
      { key: 'us_doc_taskforce_multi', name: '高速空母任務部隊（TF38/58型）輪型統合', minYear: 1943, costPts: 75, prereq: ['us_doc_fdo_ring'], formationKey: 'ring', bonus: { aaMul: 1.28, capMul: 1.25, evasionMul: 1.08 }, desc: '複数空母群の相互防空傘と集中打撃ドクトリン' },
      { key: 'us_doc_hunter_killer', name: 'ハンターキラー対潜掃討ドクトリン', minYear: 1943, costPts: 65, prereq: [], formationKey: 'double_column', bonus: { aswMul: 1.30 }, desc: '護衛駆逐艦と哨戒機の連携による潜水艦包囲撃滅戦術' }
    ]
  };

  function ensureFactionProgression(factionState, side = 'JP', eraYear = 1942) {
    if (!factionState || typeof factionState !== 'object') return;
    if (!factionState.techBonuses) factionState.techBonuses = {};
    if (!factionState.doctrine) factionState.doctrine = { formationBonuses: {} };
    if (!factionState.doctrine.formationBonuses) factionState.doctrine.formationBonuses = {};
    if (!Array.isArray(factionState.unlockedTechs)) factionState.unlockedTechs = (TECH_TREE_DEFS[side] || []).filter((t) => t.minYear < eraYear).map((t) => t.key);
    if (!Array.isArray(factionState.unlockedDoctrines)) factionState.unlockedDoctrines = (DOCTRINE_TREE_DEFS[side] || []).filter((d) => d.minYear < eraYear && d.key !== 'jp_doc_wolfpack').map((d) => d.key);
    if (!factionState.techProgress || typeof factionState.techProgress !== 'object') factionState.techProgress = {};
    if (typeof factionState.doctrinePoints !== 'number') factionState.doctrinePoints = eraYear >= 1942 ? 25 : 5;
    recalculateFactionModifiers(factionState, side);
  }

  function recalculateFactionModifiers(factionState, side = 'JP') {
    if (!factionState) return;
    const tb = { shipAaMul: 1, shipAswMul: 1, baseAaMul: 1, machineryMul: 1, amphibPrepEffMul: 1, subTorpFix: false };
    let torpKey = side === 'JP' ? 'type91_mod2' : 'mk13_early';
    (TECH_TREE_DEFS[side] || []).forEach((node) => {
      if (!(factionState.unlockedTechs || []).includes(node.key)) return;
      const ef = node.effect || {};
      ['shipAaMul', 'shipAswMul', 'baseAaMul', 'machineryMul', 'amphibPrepEffMul'].forEach((k) => { if (ef[k]) tb[k] = Math.max(tb[k], ef[k]); });
      if (ef.subTorpFix) tb.subTorpFix = true;
      if (ef.torpedoKey) torpKey = ef.torpedoKey;
    });
    factionState.torpedoKey = factionState.manualTorpedoKey || torpKey;
    factionState.techBonuses = { ...factionState.techBonuses, ...tb, torpedoKey: factionState.torpedoKey };

    const fb = {};
    let radarProb = side === 'US' ? 0.25 : 0.10, maxSubs = 1;
    const amphibPrep = side === 'US'
      ? { allowedRoles: ['DD', 'CL', 'CA', 'BB'], efficiencyMul: 1.15, mineClearProb: 0.20, suppressHours: 4, nightLandingBonus: 1.0 }
      : { allowedRoles: ['DD', 'CL', 'CA'], efficiencyMul: 0.85, mineClearProb: 0.0, suppressHours: 3, nightLandingBonus: 1.22 };

    (DOCTRINE_TREE_DEFS[side] || []).forEach((node) => {
      if (!(factionState.unlockedDoctrines || []).includes(node.key)) return;
      if (node.formationKey && node.bonus) {
        const cur = fb[node.formationKey] || {}, next = { ...cur };
        Object.entries(node.bonus).forEach(([bk, val]) => { next[bk] = Math.max(cur[bk] || 1, val); });
        fb[node.formationKey] = next;
      }
      if (node.amphibPrep) {
        if (Array.isArray(node.amphibPrep.allowedRoles)) amphibPrep.allowedRoles = Array.from(new Set([...amphibPrep.allowedRoles, ...node.amphibPrep.allowedRoles]));
        if (typeof node.amphibPrep.efficiencyMul === 'number') amphibPrep.efficiencyMul = Math.max(amphibPrep.efficiencyMul, node.amphibPrep.efficiencyMul);
        if (typeof node.amphibPrep.mineClearProb === 'number') amphibPrep.mineClearProb = Math.max(amphibPrep.mineClearProb, node.amphibPrep.mineClearProb);
        if (typeof node.amphibPrep.suppressHours === 'number') amphibPrep.suppressHours = Math.max(amphibPrep.suppressHours, node.amphibPrep.suppressHours);
        if (typeof node.amphibPrep.nightLandingBonus === 'number') amphibPrep.nightLandingBonus = Math.max(amphibPrep.nightLandingBonus, node.amphibPrep.nightLandingBonus);
      }
      if (typeof node.radarFirstStrikeProb === 'number') radarProb = Math.max(radarProb, node.radarFirstStrikeProb);
      if (typeof node.maxSubmarines === 'number') maxSubs = Math.max(maxSubs, node.maxSubmarines);
    });
    amphibPrep.efficiencyMul = Number((amphibPrep.efficiencyMul * (tb.amphibPrepEffMul || 1)).toFixed(2));
    factionState.amphibPrep = amphibPrep;
    factionState.doctrine = { ...(factionState.doctrine || {}), formationBonuses: fb, radarFirstStrikeProb: radarProb, maxSubmarines: maxSubs, amphibPrep };
  }

  function advanceFactionResearchAndDoctrine(battleState, elapsedDays = 1, isAI = true) {
    const logs = [];
    if (!battleState || elapsedDays <= 0) return logs;
    const eraYear = battleState.eraYear || 1942, playerSide = battleState.playerSide || 'JP';

    ['JP', 'US'].forEach((side) => {
      if ((isAI && side === playerSide) || (!isAI && side !== playerSide)) return;
      const fState = battleState.factions?.[side];
      if (!fState) return;
      ensureFactionProgression(fState, side, eraYear);

      const cat = battleState.intelCatalog?.[side] || { ships: {}, aircraft: {} };
      const intelCount = Object.values(cat.ships || {}).filter((x) => (x?.lv || 0) >= 2).length + Object.values(cat.aircraft || {}).filter((x) => (x?.lv || 0) >= 2).length;
      fState.doctrinePoints = Number(((fState.doctrinePoints || 0) + elapsedDays * (0.35 + Math.min(0.65, intelCount * 0.04))).toFixed(2));

      const effMul = side === 'US' ? (eraYear >= 1942 ? 1.15 : 1.0) : (eraYear >= 1943 ? 0.92 : 1.05);
      (TECH_TREE_DEFS[side] || []).filter((n) => !(fState.unlockedTechs || []).includes(n.key) && eraYear >= n.minYear && (n.prereq || []).every((pk) => (fState.unlockedTechs || []).includes(pk))).slice(0, 2).forEach((node) => {
        const curDays = (fState.techProgress[node.key] || 0) + elapsedDays * effMul;
        fState.techProgress[node.key] = Number(curDays.toFixed(1));
        if (curDays >= node.requiredDays) {
          fState.unlockedTechs.push(node.key);
          recalculateFactionModifiers(fState, side);
          if (side === playerSide) logs.push(`【技術開発完了】${node.name}の実用化に成功しました（${node.desc}）！`);
        }
      });

      const nextDoc = (DOCTRINE_TREE_DEFS[side] || []).find((n) => !(fState.unlockedDoctrines || []).includes(n.key) && !(isAI && side === 'JP' && n.key === 'jp_doc_wolfpack') && eraYear >= n.minYear && (n.prereq || []).every((pk) => (fState.unlockedDoctrines || []).includes(pk)) && (fState.doctrinePoints || 0) >= n.costPts);
      if (nextDoc) {
        fState.doctrinePoints = Math.max(0, Number((fState.doctrinePoints - nextDoc.costPts).toFixed(2)));
        fState.unlockedDoctrines.push(nextDoc.key);
        recalculateFactionModifiers(fState, side);
        if (side === playerSide) logs.push(`【戦訓ドクトリン確立】「${nextDoc.name}」を採用しました（${nextDoc.desc}）！`);
      }
    });
    return logs;
  }

  function getEraDoctrineProfile(aiSide, eraYear = 1942, factionState = null) {
    const isUS = aiSide === 'US', unlockedTechs = factionState?.unlockedTechs || [], unlockedDocs = factionState?.unlockedDoctrines || [];
    if (eraYear <= 1938) return isUS
      ? { eraStage: 'prewar_gunline', capBaseRatio: 0.40, capAlertRatio: 0.52, cvStandOffMinNm: 120, cvStandOffMaxNm: 200, nightAggression: false, seekSurfaceDay: true, strictRadioSilence: false, strikeConfidenceMinLv: 1, retreatFuelThreshold: 0.35, preferBigGunSurface: true }
      : { eraStage: 'prewar_decisive', capBaseRatio: 0.32, capAlertRatio: 0.42, cvStandOffMinNm: 115, cvStandOffMaxNm: 195, nightAggression: true, seekSurfaceDay: true, strictRadioSilence: false, strikeConfidenceMinLv: 1, retreatFuelThreshold: 0.32, preferBigGunSurface: true };
    if (eraYear <= 1941) return isUS
      ? { eraStage: 'early_carrier', capBaseRatio: 0.48, capAlertRatio: 0.62, cvStandOffMinNm: 145, cvStandOffMaxNm: 225, nightAggression: false, seekSurfaceDay: true, strictRadioSilence: false, strikeConfidenceMinLv: 1, retreatFuelThreshold: 0.35, preferBigGunSurface: false }
      : { eraStage: 'kidobutai_peak', capBaseRatio: 0.35, capAlertRatio: 0.48, cvStandOffMinNm: 150, cvStandOffMaxNm: 245, nightAggression: true, seekSurfaceDay: false, strictRadioSilence: true, strikeConfidenceMinLv: 1, retreatFuelThreshold: 0.30, preferBigGunSurface: false };

    const hasFdoRing = unlockedDocs.includes('us_doc_fdo_ring') || unlockedDocs.includes('us_doc_taskforce_multi');
    const hasJpRing = unlockedDocs.includes('jp_doc_ring_aa');
    const hasRadarDoctrine = unlockedDocs.includes('us_doc_radar_gunnery') || unlockedTechs.includes('us_cxam_sg_radar');
    return isUS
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
    if (!base.intel || typeof base.intel !== 'object') base.intel = { JP: createEmptyBaseIntel(), US: createEmptyBaseIntel() };
    ['JP', 'US'].forEach((side) => {
      if (!base.intel[side]) base.intel[side] = createEmptyBaseIntel();
    });
  }

  function recordBaseIntelSnapshot(base, observer, opts = {}) {
    if (!base || !observer || base.owner === observer || base.owner === 'NEUTRAL') return null;
    ensureBaseIntel(base);
    const prev = base.intel[observer], turn = opts.turn || 1, lv = Math.max(1, Math.min(2, opts.detailLevel || 1));
    const snap = {
      ...prev,
      everInspected: true,
      lastTurn: turn,
      lastDateText: getTurnInfo(turn).dateText,
      spotterName: opts.spotterName || prev.spotterName || '偵察部隊',
      detailLevel: Math.max(prev.detailLevel || 0, lv)
    };

    const rwDmg = base.airType === 'airfield' ? (base.runwayDamage || 0) : 0;
    if (base.airType === 'airfield' && (base.airbaseLv || 0) > 0) {
      if (typeof opts.runwayDamageKnown === 'number') {
        snap.runwayDamageKnown = opts.runwayDamageKnown;
        snap.runwayStatus = opts.runwayDamageKnown >= 90 ? `使用不能（被害約${opts.runwayDamageKnown}%）` : opts.runwayDamageKnown >= 80 ? `閉鎖・戦闘機のみ可（被害約${opts.runwayDamageKnown}%）` : opts.runwayDamageKnown >= 45 ? `大破・制限中（被害約${opts.runwayDamageKnown}%）` : opts.runwayDamageKnown > 0 ? `一部損傷（被害約${opts.runwayDamageKnown}%）` : '発着支障なし';
      } else if (!opts.isCombatReport) {
        snap.runwayDamageKnown = lv >= 2 ? rwDmg : null;
        snap.runwayStatus = rwDmg >= 90 ? (lv >= 2 ? `使用不能（被害約${rwDmg}%）` : '滑走路使用不能') : rwDmg >= 80 ? (lv >= 2 ? `閉鎖・戦闘機のみ可（被害約${rwDmg}%）` : '滑走路大破（戦闘機のみ発進可）') : rwDmg >= 45 ? (lv >= 2 ? `半壊・大型機不可（被害約${rwDmg}%）` : '滑走路損傷・発着制限') : rwDmg > 0 ? (lv >= 2 ? `軽微損傷（被害約${rwDmg}%）` : '滑走路に一部弾痕あり') : '滑走路異常なし';
      }
    } else if ((base.airbaseLv || 0) > 0) {
      snap.runwayStatus = `${(AIRBASE_TYPES[base.airType] || AIRBASE_TYPES.seaplane).label}稼働中`;
    } else {
      snap.runwayStatus = '航空施設なし';
    }

    if (!opts.isCombatReport) {
      const actualAir = Object.values(base.airUnits || {}).reduce((a, c) => a + c, 0);
      const errRate = lv >= 2 ? 0.15 : 0.32;
      snap.estAirCount = actualAir === 0 ? 0 : Math.max(1, Math.round(actualAir * (1 + (Math.random() * 2 - 1) * errRate)));
      const keys = Object.keys(base.airUnits || {}).filter((k) => (base.airUnits[k] || 0) > 0);
      snap.confirmedAirKeys = lv >= 2 ? keys.slice(0, 3) : [];
      if (lv >= 2) {
        const fac = base.facilities || {};
        const defs = [];
        if ((fac.aa?.lv || 0) >= 2) defs.push('高射砲陣地');
        if ((fac.radar?.lv || 0) >= 1) defs.push('防空電探施設');
        if ((fac.coastal?.lv || 0) >= 2) defs.push('沿岸砲台');
        if ((fac.bunker?.lv || 0) >= 2) defs.push('掩体壕・トーチカ群');
        if ((fac.mines?.lv || 0) >= 1) defs.push('泊地機雷原警戒');
        snap.observedDefenses = defs;
      }
    }
    if (opts.combatReportText) snap.combatReportText = opts.combatReportText;
    base.intel[observer] = snap;
    return snap;
  }

  const BASE_ROWS = [
    ['rabaul', 'ラバウル航空基地', 'ラバウル', 'JP', -4.20, 152.17, 'right', 'major_island', 'river', [5000, 4500, 4000, 3500, 2500], 'airfield', 5, 'airfield', 5, 5, { aa: 4, bunker: 3, coastal: 3, mines: 2, radar: 1 },
      [{ id: 'jp_rabaul_eng', name: '第8方面軍設営隊', owner: 'JP', category: 'engineer', manpower: 1200, orgPct: 100, equipment: { bulldozer: 2, grader: 1, daihatsu_lc: 12 } }, { id: 'jp_rabaul_aa', name: 'ラバウル防空・要塞砲隊', owner: 'JP', category: 'coastalArtillery', manpower: 950, orgPct: 100, equipment: { type88_75mm_aa: 18, jp_127mm_aa: 6, jp_15cm_coastal: 4, type96_25mm: 16 } }],
      { JP: true, US: true }, 'ニューブリテン島北東端シンプソン湾の南東方面最大航空・補給要塞（一式陸攻・二式大艇運用可）', [['buin_shortland', [[-4.28, 152.26], [-4.42, 152.48], [-5.05, 153.05], [-5.82, 154.08], [-6.55, 154.95]]]], true, []],
    ['buin_shortland', 'ショートランド泊地', 'ショートランド', 'JP', -6.85, 155.78, 'right', 'medium_island', 'river', [2400, 2000, 1800, 1600, 800], 'seaplane', 2, 'airfield', 4, 4, { aa: 2, bunker: 1, coastal: 1, mines: 1, radar: 0 },
      [{ id: 'jp_buin_eng', name: 'ブイン設営隊', owner: 'JP', category: 'engineer', manpower: 600, orgPct: 100, equipment: { daihatsu_lc: 16 } }, { id: 'jp_buin_snlf', name: '佐世保鎮守府特別陸戦隊分遣隊', owner: 'JP', category: 'coastalArtillery', manpower: 420, orgPct: 100, equipment: { jp_14cm_coastal: 4, type96_25mm: 8, type92_hmg: 8 } }],
      { JP: true, US: true }, 'ブーゲンビル南端〜ショートランド諸島の前進泊地・水上機基地（戦略マップで飛行場拡張可）', [['rabaul', [[-6.55, 154.95], [-5.82, 154.08], [-5.05, 153.05], [-4.42, 152.48], [-4.28, 152.26]]], ['new_georgia', [[-7.28, 156.20], [-7.82, 156.68], [-8.38, 157.05]]], ['santa_isabel', [[-7.12, 156.78], [-7.35, 157.88], [-7.75, 158.65]]]], true, []],
    ['santa_isabel', 'レカタ水上機基地', 'レカタ', 'JP', -7.95, 158.92, 'right', 'small_island', 'river', [280, 180, 220, 350, 60], 'seaplane', 1, 'seaplane', 2, 1, { aa: 1 },
      [{ id: 'jp_rekata_gar', name: 'レカタ基地警備隊', owner: 'JP', category: 'infantry', manpower: 250, orgPct: 95, equipment: { type92_hmg: 6 } }],
      { JP: true, US: true }, 'サンタイサベル島北東岸レカタ湾の設営直後の水上機前線基地（山岳地形のため飛行場化は不可）', [['buin_shortland', [[-7.75, 158.65], [-7.35, 157.88], [-7.12, 156.78]]], ['new_georgia', [[-7.42, 158.35], [-7.28, 157.92], [-7.82, 157.48], [-8.36, 157.08]]], ['tulagi', [[-8.38, 159.52], [-8.86, 159.88], [-9.08, 159.92]]]], true, []],
    ['new_georgia', 'ムンダ監視哨（沿岸監視員）', 'ムンダ', 'US', -8.33, 157.26, 'left', 'medium_island', 'river', [80, 40, 120, 200, 20], 'watchtower', 1, 'airfield', 4, 1, {},
      [{ id: 'us_munda_cw', name: '連合軍沿岸監視員（コーストウォッチャーズ）', owner: 'US', category: 'infantry', manpower: 40, orgPct: 100, equipment: {} }],
      { JP: false, US: true }, 'ニュージョージア島南西端に潜伏する連合軍沿岸監視哨（8/24時点では日本軍未発見／通過部隊をガ島へ無線通報）', [['buin_shortland', [[-8.38, 157.05], [-7.82, 156.68], [-7.28, 156.20]]], ['santa_isabel', [[-8.36, 157.08], [-7.82, 157.48], [-7.28, 157.92], [-7.42, 158.35]]], ['tassafaronga', [[-8.92, 158.25], [-9.18, 159.15]]]], true, []],
    ['tulagi', 'ツラギ水上機基地', 'ツラギ', 'US', -9.10, 160.15, 'right', 'small_island', 'spring', [900, 750, 600, 450, 200], 'seaplane', 2, 'seaplane', 2, 3, { aa: 2, bunker: 1, coastal: 1, mines: 1, radar: 1 },
      [{ id: 'us_tulagi_marines', name: '第1海兵挺身大隊・防御分遣隊', owner: 'US', category: 'infantry', manpower: 950, orgPct: 100, equipment: { us_5in51_coastal: 2, us_90mm_aa: 4, bofors_40mm: 4, lvt_amtrac: 8 } }],
      { JP: true, US: true }, 'フロリダ諸島南岸・鉄底海峡北側の泊地・カタリナ飛行艇哨戒拠点', [['santa_isabel', [[-9.08, 159.92], [-8.86, 159.88], [-8.38, 159.52]]], ['guadalcanal', [[-9.26, 160.06]]]], true, []],
    ['tassafaronga', 'タサファロンガ泊地', 'タサファロンガ', 'US', -9.31, 159.84, 'left', 'small_island', 'river', [180, 140, 220, 280, 40], 'emergency', 0, 'emergency', 1, 0, { aa: 1, coastal: 1 },
      [{ id: 'us_tassa_picket', name: '第1海兵師団西翼警戒隊', owner: 'US', category: 'infantry', manpower: 240, orgPct: 95, equipment: { bofors_40mm: 2 } }],
      { JP: true, US: true }, 'ガダルカナル島北西岸の上陸可能拠点（沿岸道15nmでヘンダーソン飛行場へ連結／大発揚陸に適する）', [['new_georgia', [[-9.18, 159.15], [-8.92, 158.25]]], ['guadalcanal', []]], true, [['guadalcanal', 'coastal_track', 15]]],
    ['guadalcanal', 'ヘンダーソン飛行場', 'ヘンダーソン', 'US', -9.44, 160.05, 'left', 'medium_island', 'river', [1500, 1100, 950, 1200, 350], 'airfield', 2, 'airfield', 4, 2, { aa: 3, bunker: 2, coastal: 2, radar: 1 },
      [{ id: 'us_1st_mar_div', name: '第1海兵師団基幹', owner: 'US', category: 'infantry', manpower: 11000, orgPct: 95, equipment: { lvt_amtrac: 24 } }, { id: 'us_3rd_def_bn', name: '第3海兵防御大隊（沿岸・防空砲）', owner: 'US', category: 'coastalArtillery', manpower: 850, orgPct: 100, equipment: { us_5in51_coastal: 6, us_90mm_aa: 12, bofors_40mm: 10 } }, { id: 'us_6th_seabees', name: '第6海軍建設大隊（シービーズ）', owner: 'US', category: 'engineer', manpower: 950, orgPct: 100, equipment: { bulldozer: 10, grader: 6 } }],
      { JP: true, US: true }, 'ルンガ岬内陸の最重要飛行場（直接上陸不可／タサファロンガまたはタイボ岬からの陸路進撃で攻略）', [['tulagi', [[-9.26, 160.06]]], ['san_cristobal', [[-9.36, 160.42], [-9.65, 161.08]]], ['espiritu_santo', [[-11.35, 162.85], [-13.45, 164.95]]]], false, [['tassafaronga', 'coastal_track', 15], ['taivu_point', 'jungle', 20]]],
    ['taivu_point', 'タイボ岬上陸拠点', 'タイボ岬', 'US', -9.43, 160.38, 'right', 'small_island', 'river', [120, 90, 160, 220, 20], 'emergency', 0, 'emergency', 1, 0, { coastal: 0 },
      [{ id: 'us_taivu_patrol', name: '米海兵東部偵察前哨', owner: 'US', category: 'infantry', manpower: 70, orgPct: 90, equipment: {} }],
      { JP: true, US: true }, 'ガダルカナル島北東岸タイボ岬の上陸可能拠点（密林悪路20nmでヘンダーソン飛行場へ連結）', [['san_cristobal', [[-9.65, 161.08]]]], true, [['guadalcanal', 'jungle', 20]]],
    ['san_cristobal', 'サンクリストバル', 'サンクリストバル', 'NEUTRAL', -10.45, 161.92, 'right', 'small_island', 'spring', [0, 0, 0, 0, 0], 'emergency', 0, 'emergency', 2, 1, {}, [],
      { JP: true, US: true }, 'ソロモン諸島南東端（8/24時点は未設営・戦略マップで不時着場Lv2まで整備可）', [['guadalcanal', [[-9.65, 161.08], [-9.36, 160.42]]], ['espiritu_santo', [[-12.15, 163.65], [-13.85, 165.35]]]], true, []],
    ['espiritu_santo', 'エスピリトゥサント（ルガンビル）', 'エスピリトゥサント', 'US', -15.52, 167.18, 'left', 'major_island', 'river', [4800, 4500, 4500, 4000, 3000], 'airfield', 4, 'airfield', 5, 4, { aa: 4, bunker: 2, coastal: 2, mines: 2, radar: 2 },
      [{ id: 'us_santo_def_bn', name: '第4海兵防御大隊（沿岸・防空砲）', owner: 'US', category: 'coastalArtillery', manpower: 1100, orgPct: 100, equipment: { us_5in38_dp: 8, us_155mm_gpf: 6, us_90mm_aa: 16, bofors_40mm: 20 } }, { id: 'us_santo_seabees', name: '第1海軍建設大隊群', owner: 'US', category: 'engineer', manpower: 1800, orgPct: 100, equipment: { bulldozer: 18, grader: 10 } }],
      { JP: true, US: true }, 'ニューヘブリディーズ諸島・連合軍の後方一大航空補給拠点（B-17重爆撃機運用可）', [['guadalcanal', [[-13.45, 164.95], [-11.35, 162.85]]], ['san_cristobal', [[-13.85, 165.35], [-12.15, 163.65]]]], true, []]
  ];

  const baseCoordMap = new Map(BASE_ROWS.map((r) => [r[0], [r[4], r[5]]]));
  const cloneGroundUnits = (units) => (units || []).map((u) => ({
    ...u,
    equipment: u.equipment ? { ...u.equipment } : {},
    marching: u.marching ? { ...u.marching } : null
  }));

  const createInitialBases = () => BASE_ROWS.map(([id, name, short, owner, lat, lon, labelSide, terrainSize, waterSource, [fuel, ammo, food, water, cement], airType, airbaseLv, maxAirType, maxAirbaseLv, portLv, initDef, initGround, knownBy, note, routeTargets, canLand, landRouteTargets]) => {
    const b = {
      id, name, short, owner, lat, lon, labelSide, terrainSize: terrainSize || 'medium_island', waterSource: waterSource || 'river',
      canLand: canLand !== false,
      fuel, ammo, food, water, cement, airType, airbaseLv, maxAirType, maxAirbaseLv, portLv, runwayDamage: 0, initDef,
      prepSuppressTurns: 0, prepSuppressPower: 0,
      groundBattle: null,
      groundUnits: cloneGroundUnits(initGround), note, knownBy: knownBy ? { ...knownBy } : { JP: true, US: true },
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
  const isBaseKnownTo = (base, side = 'JP') => Boolean(base && (base.owner === side || base.knownBy?.[side] !== false));

  const PREWAR_KNOWN_SHIPS = {
    JP: ['lexington_cv', 'yorktown_cv', 'wasp_cv', 'neworleans_ca', 'portland_ca', 'pensacola_ca', 'porter_dd', 'farragut_dd', 'gridley_dd', 'benham_dd', 'benson_dd', 'bagley_dd', 'gato_ss', 's_boat_ss'],
    US: ['ryujo_cv', 'chitose_cs', 'kongo_bb', 'nagato_bb', 'takao_ca', 'myoko_ca', 'mogami_ca', 'chokai_ca', 'aoba_ca', 'furutaka_ca', 'nagara_cl', 'sendai_cl', 'tenryu_cl', 'yubari_cl', 'kagero_dd', 'asashio_dd', 'shiratsuyu_dd', 'mutsuki_dd', 'kamikaze_dd', 'tp_transport', 'i_boat_ss', 'ro_boat_ss']
  };
  const PREWAR_KNOWN_AIR = { JP: ['f4f_4', 'sbd_3', 'os2u_3', 'pby_5'], US: ['zero_21', 'val_11', 'kate_12', 'alf_94', 'mavis_97'] };

  function createDefaultIntelCatalog() {
    const cat = { JP: { ships: {}, aircraft: {}, weapons: {} }, US: { ships: {}, aircraft: {}, weapons: {} } };
    ['JP', 'US'].forEach((obs) => {
      (PREWAR_KNOWN_SHIPS[obs] || []).forEach((k) => { cat[obs].ships[k] = { lv: 1, notes: ['開戦前より艦型・概略諸元を把握（改装後の電探・対空・潜航性能は未確認）'] }; });
      (PREWAR_KNOWN_AIR[obs] || []).forEach((k) => { cat[obs].aircraft[k] = { lv: 1, notes: ['開戦前情報により機体概要を把握（実戦の装甲・武装詳細は交戦待ち）'] }; });
    });
    return cat;
  }

  function ensureIntelCatalog(raw) {
    const base = createDefaultIntelCatalog();
    if (!raw || typeof raw !== 'object') return base;
    ['JP', 'US'].forEach((obs) => ['ships', 'aircraft', 'weapons'].forEach((grp) => {
      Object.entries(raw[obs]?.[grp] || {}).forEach(([k, val]) => {
        const prev = base[obs][grp][k] || { lv: 0, notes: [] };
        base[obs][grp][k] = { lv: Math.max(prev.lv, Number(val?.lv) || 0), notes: Array.from(new Set([...prev.notes, ...(Array.isArray(val?.notes) ? val.notes : [])])) };
      });
    }));
    return base;
  }

  function recordCatalogIntel(catalog, observer, category, key, targetLv = 1, note = null) {
    if (!catalog?.[observer]?.[category]?.[key] && !catalog?.[observer]?.[category]) return false;
    const cur = catalog[observer][category][key] || { lv: 0, notes: [] };
    let changed = false;
    if (targetLv > cur.lv) { cur.lv = Math.min(3, targetLv); changed = true; }
    if (note && !cur.notes.includes(note)) { cur.notes.push(note); changed = true; }
    catalog[observer][category][key] = cur;
    return changed;
  }

  function cloneBaseObj(rawBase) {
    const b = {
      ...rawBase, terrainSize: rawBase.terrainSize || 'medium_island',
      canLand: rawBase.canLand !== false,
      prepSuppressTurns: rawBase.prepSuppressTurns || 0,
      prepSuppressPower: rawBase.prepSuppressPower || 0,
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

    let groundAa = 0, groundCoastal = 0, groundMgDef = 0, groundBuild = 0, totalManpower = 0, landingCraftCount = 0;
    (base.groundUnits || []).forEach((u) => {
      if (u.owner !== base.owner || u.marching) return;
      totalManpower += u.manpower || 0;
      const orgMul = ((u.orgPct ?? 100) / 100) * foodFactor;
      if (u.category === 'engineer') groundBuild += Math.round((u.manpower || 0) * 0.02 * orgMul);
      Object.entries(u.equipment || {}).forEach(([wk, cnt]) => {
        const sp = GROUND_WEAPON_TYPES[wk];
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
      totalManpower,
      landingCraftCount,
      isSuppressed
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
      if (b.owner !== 'JP' && b.owner !== 'US') return;
      const airCount = Object.values(b.airUnits || {}).reduce((a, c) => a + c, 0);
      const groundManpower = (b.groundUnits || []).filter((u) => u.owner === b.owner).reduce((a, u) => a + (u.manpower || 0), 0);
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
      if ((b.prepSuppressTurns || 0) > 0) {
        b.prepSuppressTurns -= 1;
        if (b.prepSuppressTurns === 0) {
          b.prepSuppressPower = 0;
          if (b.owner === playerSide) logs.push(`・${b.short}の水際防御陣地が艦砲準備砲撃による制圧状態から復旧しました。`);
        }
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
        if (f.batteryPct === 0) {
          f.subDepth = 'surface';
          if (f.owner === playerSide) logs.push(`【強制浮上】${f.short}は蓄電池残量が枯渇したため海上へ強制浮上しました！`);
        } else if (f.batteryPct <= 15 && f.owner === playerSide && f.batteryPct + drain > 15) {
          logs.push(`【電池低下警告】${f.short}の蓄電池残量が${f.batteryPct}%に低下しています（夜間または敵圏外での浮上充電を推奨）。`);
        }
      }
    });
    return logs;
  }

  const findNearbyBase = (fleet, maxNm, baseList, pred) => !fleet ? null : (baseList || []).filter(pred).map((b) => ({ base: b, nm: calcNauticalMiles(fleet.lat, fleet.lon, b.lat, b.lon) })).filter((x) => x.nm <= maxNm).sort((a, b) => a.nm - b.nm)[0] || null;
  const findNearbyFriendlyBase = (fleet, maxNm = 15, baseList = bases) => findNearbyBase(fleet, maxNm, baseList, (b) => b.owner === fleet.owner);
  const findNearbyEnemyBase = (fleet, maxNm = 15, baseList = bases, observerSide = 'JP') => findNearbyBase(fleet, maxNm, baseList, (b) => b.owner !== fleet.owner && b.owner !== 'NEUTRAL' && isBaseKnownTo(b, observerSide));
  const findNearbyLandingTarget = (fleet, maxNm = 15, baseList = bases, observerSide = 'JP') => findNearbyBase(fleet, maxNm, baseList, (b) => b.owner !== fleet.owner && b.canLand !== false && (b.owner === 'NEUTRAL' || isBaseKnownTo(b, observerSide)));

  function findNearbyCarrierSub(midgetFleet, fleets, maxNm = 10) {
    const shipApi = global.SolomonShips;
    if (!midgetFleet || !shipApi) return null;
    const isRecoverableMidget = (midgetFleet.ships || []).some((sh) => !sh.sunk && shipApi.SHIP_CLASSES[sh.classKey]?.isMidget && !shipApi.SHIP_CLASSES[sh.classKey]?.canRecharge);
    if (!isRecoverableMidget) return null;

    const cands = (fleets || []).filter((f) => f.id !== midgetFleet.id && f.owner === midgetFleet.owner && f.type === 'SS' && (f.ships || []).some((sh) => {
      if (sh.sunk) return false;
      const cap = shipApi.SHIP_CLASSES[sh.classKey]?.midgetCap || 0;
      return cap > 0 && (sh.midgetCount || 0) < cap;
    })).map((f) => ({ fleet: f, nm: calcNauticalMiles(midgetFleet.lat, midgetFleet.lon, f.lat, f.lon) })).filter((x) => x.nm <= maxNm);

    return cands.sort((a, b) => (a.fleet.id === midgetFleet.parentFleetId ? -1 : b.fleet.id === midgetFleet.parentFleetId ? 1 : a.nm - b.nm))[0] || null;
  }

  function resupplyFleetAtBase(fleet, base, turn = 1) {
    if (!fleet || !base || fleet.owner !== base.owner) return { ok: false, reason: '補給可能な自軍拠点がありません。' };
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
      if (isSub && gotAmmo > 0) aliveShips.forEach((sh) => {
        const maxT = shipApi?.SHIP_CLASSES[sh.classKey]?.torpCount ?? 0;
        sh.torpCount = gotAmmo >= needAmmo ? maxT : Math.min(maxT, (sh.torpCount ?? 0) + Math.ceil((maxT - (sh.torpCount ?? 0)) * (gotAmmo / needAmmo)));
      });
    }
    if (!isSub && (base.portLv || 0) > 0) aliveShips.forEach((sh) => { sh.landingCraftLost = 0; });
    if (isSub) fleet.batteryPct = 100;
    if (needWater > 0) fleet.waterPct = gotWater >= needWater ? 100 : Math.min(100, Math.round(curWaterPct + (100 - curWaterPct) * (gotWater / needWater)));
    fleet.portOpDoneTurn = turn;
    return { ok: true, gotFuel, gotAmmo, gotWater, gotFood, restoredCraft: (base.portLv || 0) > 0 ? lostCraftTotal : 0 };
  }

  function unloadFleetCargoToBase(fleet, base, turn = 1) {
    if (!fleet || !base || fleet.owner !== base.owner) return { ok: false, reason: '揚陸可能な自軍拠点がありません。' };
    if (base.canLand === false) return { ok: false, reason: `${base.short}は内陸拠点のため海上から直接揚陸できません（隣接する上陸拠点から陸路輸送してください）。` };
    if (fleet.portOpDoneTurn === turn) return { ok: false, reason: 'このターンはすでに泊地・砲撃作戦を実施済みです（次ターン再実行可）。' };
    const load = fleet.cargoLoad, troops = Array.isArray(fleet.troopLoad) ? fleet.troopLoad : [];
    const totalSupply = load ? SUPPLY_TYPES.reduce((a, t) => a + (load[t.key] || 0), 0) : 0;
    if (totalSupply <= 0 && !troops.length) return { ok: false, reason: '積載物資・揚陸部隊がありません。' };

    const maxStock = getBaseMaxStock(base), sum = global.SolomonShips?.summarizeFleetShips(fleet);
    const portBonus = (base.portLv || 0) > 0 ? (1 + base.portLv * 0.25) : 0.75;
    let remCap = fleet.type === 'SS' ? Math.max(35, (sum?.totalCargo || 2) * 14) : Math.max(60, Math.round((sum?.totalCargo || 10) * 18 * portBonus));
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

  function startLandMarch(fromBase, toBaseId, unitIds = null, battleState = null) {
    if (!fromBase) return { ok: false, reason: '出発拠点が見つかりません。' };
    const route = (fromBase.landRoutes || []).find((lr) => lr.to === toBaseId);
    if (!route) return { ok: false, reason: `${fromBase.short}から指定拠点への陸路がありません。` };
    const destBase = (battleState?.bases || bases).find((b) => b.id === toBaseId);
    if (!destBase) return { ok: false, reason: '進撃先の拠点が見つかりません。' };

    const terrain = LAND_TERRAIN_TYPES[route.terrain] || LAND_TERRAIN_TYPES.coastal_track;
    const candidates = (fromBase.groundUnits || []).filter((u) => u.owner === fromBase.owner && !u.marching && (!unitIds || unitIds.includes(u.id)));
    if (!candidates.length) return { ok: false, reason: '陸路進撃可能な駐留部隊がありません（すでに移動中か部隊不在）。' };

    const movedNames = [], blockedWeapons = [];
    candidates.forEach((u) => {
      if (!terrain.heavyWeaponAllowed && u.equipment) {
        Object.entries(u.equipment).forEach(([wk, cnt]) => {
          if (cnt > 0 && GROUND_WEAPON_TYPES[wk]?.needsEmplacement) blockedWeapons.push(`${GROUND_WEAPON_TYPES[wk].name}×${cnt}`);
        });
      }
      const hasHeavy = Object.entries(u.equipment || {}).some(([wk, cnt]) => cnt > 0 && GROUND_WEAPON_TYPES[wk]?.needsEmplacement);
      if (hasHeavy && !terrain.heavyWeaponAllowed) return;
      u.marching = { toBaseId: destBase.id, toBaseName: destBase.short, progressNm: 0, totalNm: route.nm || 15, terrain: terrain.key };
      movedNames.push(u.name);
    });

    if (!movedNames.length) {
      return { ok: false, reason: `${terrain.label}のため重要塞砲装備部隊（${blockedWeapons.join('・')}）は陸路移動できません。` };
    }
    const estHours = Math.max(2, Math.round((route.nm || 15) / Math.max(0.25, 1.45 * terrain.speedMul)));
    return { ok: true, movedNames, destName: destBase.short, terrainLabel: terrain.label, distNm: route.nm, estHours };
  }

  function transferLandSupply(fromBase, toBaseId, supplyKey, amount, battleState = null) {
    if (!fromBase) return { ok: false, reason: '輸送元拠点が見つかりません。' };
    const route = (fromBase.landRoutes || []).find((lr) => lr.to === toBaseId);
    if (!route) return { ok: false, reason: '隣接する陸路がありません。' };
    const destBase = (battleState?.bases || bases).find((b) => b.id === toBaseId);
    if (!destBase || destBase.owner !== fromBase.owner) return { ok: false, reason: '陸路物資輸送は同一陣営の隣接拠点間でのみ実施できます。' };

    const terrain = LAND_TERRAIN_TYPES[route.terrain] || LAND_TERRAIN_TYPES.coastal_track;
    const avail = fromBase[supplyKey] || 0;
    const sendAmt = Math.min(avail, Math.max(10, Math.round(amount || 100)));
    if (sendAmt <= 0) return { ok: false, reason: '輸送可能な物資備蓄がありません。' };

    const maxStock = getBaseMaxStock(destBase);
    const room = Math.max(0, (maxStock[supplyKey] || 99999) - (destBase[supplyKey] || 0));
    if (room <= 0) return { ok: false, reason: `${destBase.short}の保管庫が満杯です。` };

    const actualSend = Math.min(sendAmt, Math.ceil(room / Math.max(0.2, terrain.supplyEff)));
    const arrivedAmt = Math.min(room, Math.max(1, Math.round(actualSend * terrain.supplyEff)));
    fromBase[supplyKey] = Math.max(0, avail - actualSend);
    destBase[supplyKey] = (destBase[supplyKey] || 0) + arrivedAmt;
    const sLabel = SUPPLY_TYPES.find((t) => t.key === supplyKey)?.label || supplyKey;
    return { ok: true, sLabel, sent: actualSend, arrived: arrivedAmt, terrainLabel: terrain.label, destName: destBase.short };
  }

  function captureBase(base, winnerSide, battleState = null, logs = []) {
    const prevOwner = base.owner;
    const airApi = global.SolomonAircraft;
    if (prevOwner !== 'NEUTRAL' && base.airUnits && Object.values(base.airUnits).some((v) => v > 0)) {
      const rwDmg = base.airType === 'airfield' ? (base.runwayDamage || 0) : 0;
      const rescueBase = rwDmg < 85 ? (battleState?.bases || bases).filter((b) => b.id !== base.id && b.owner === prevOwner && (b.airbaseLv || 0) > 0 && (b.runwayDamage || 0) < 85)
        .map((b) => ({ b, d: calcNauticalMiles(base.lat, base.lon, b.lat, b.lon) }))
        .filter((x) => x.d <= (getBaseAirSpec(x.b)?.rangeNm || 120) + 180)
        .sort((a, b) => a.d - b.d)[0]?.b : null;

      let escaped = 0, destroyed = 0;
      Object.entries(base.airUnits).forEach(([k, cnt]) => {
        if (cnt <= 0) return;
        const escCnt = rescueBase ? Math.floor(cnt * 0.55) : 0;
        const dstCnt = cnt - escCnt;
        if (escCnt > 0 && rescueBase) {
          airApi?.initBaseAirUnits?.(rescueBase);
          rescueBase.airUnits[k] = (rescueBase.airUnits[k] || 0) + escCnt;
          escaped += escCnt;
        }
        destroyed += dstCnt;
        base.airUnits[k] = 0;
      });
      if (escaped > 0) logs.push(`・${base.short}の残存航空機${escaped}機が${rescueBase.short}へ緊急脱出しました。`);
      if (destroyed > 0) logs.push(`・逃げ遅れた敵機${destroyed}機は地上自爆・破壊されました。`);
    }

    if (prevOwner !== 'NEUTRAL') {
      const capturedItems = [];
      SUPPLY_TYPES.forEach(({ key, label }) => {
        const cur = base[key] || 0;
        if (cur > 0) {
          const kept = Math.round(cur * 0.55);
          base[key] = kept;
          capturedItems.push(`${label}${kept}`);
        }
      });
      if (capturedItems.length) logs.push(`・拠点内の集積物資を接収（${capturedItems.join('・')}）。`);
      if (base.airType === 'airfield' && (base.airbaseLv || 0) > 0) base.runwayDamage = Math.min(95, (base.runwayDamage || 0) + 18);
    }

    base.owner = winnerSide;
    base.knownBy = { ...(base.knownBy || {}), [winnerSide]: true, JP: true, US: true };
    base.groundUnits = (base.groundUnits || []).filter((u) => u.owner === winnerSide && (u.manpower || 0) > 0);
    base.groundBattle = null;
    base.prepSuppressTurns = 0;
    base.prepSuppressPower = 0;
    base.ordnanceState = { mode: 'torpedo', rearmTurnsLeft: 0, capRatio: winnerSide === 'US' ? 0.6 : 0.5 };
    if (battleState?.factions?.[winnerSide]) battleState.factions[winnerSide].doctrinePoints = (battleState.factions[winnerSide].doctrinePoints || 0) + 18;
    logs.push(`【拠点占領】${ownerLabel(winnerSide)}部隊が${base.name}を完全に占領しました！`);
  }

  function calcGroundForceCombatPower(units, base, isDefender, factions = null) {
    let totalMen = 0, softPwr = 0, hardPwr = 0, armorRating = 0, avgOrg = 0;
    units.forEach((u) => {
      const men = u.manpower || 0;
      if (men <= 0) return;
      const org = (u.orgPct ?? 100) / 100;
      totalMen += men;
      avgOrg += (u.orgPct ?? 100) * men;
      softPwr += men * 0.045 * org;
      Object.entries(u.equipment || {}).forEach(([wk, cnt]) => {
        const sp = GROUND_WEAPON_TYPES[wk];
        if (!sp || cnt <= 0) return;
        softPwr += (sp.softAttack || 0) * cnt * org;
        hardPwr += (sp.hardAttack || 0) * cnt * org;
        armorRating += (sp.armor || 0) * cnt;
        if (isDefender && sp.defense) softPwr += sp.defense * cnt * 0.65 * org;
      });
    });
    if (totalMen <= 0) return { totalMen: 0, power: 0, armorRating: 0, avgOrg: 0 };
    avgOrg = Math.round(avgOrg / totalMen);

    const ammoFactor = isDefender ? ((base.ammo || 0) <= 0 ? 0.35 : (base.ammo || 0) < 60 ? 0.72 : 1.0) : 0.85;
    const foodFactor = isDefender ? ((base.food || 0) <= 0 ? 0.55 : 1.0) : 0.88;
    const defSpec = isDefender ? summarizeBaseDefense(base, factions?.[base.owner]) : { bunkerBonus: 0 };
    const bunkerMul = isDefender ? (1 + (defSpec.bunkerBonus || 0) * 1.35) : 1.0;

    return {
      totalMen,
      power: Math.max(1, (softPwr + hardPwr * 0.75 + armorRating * 0.6) * ammoFactor * foodFactor * bunkerMul),
      armorRating,
      avgOrg
    };
  }

  function resolveBaseGroundBattle(base, battleState = null, playerSide = 'JP', timeSpanHours = 3) {
    const logs = [], combatMarkers = [];
    if (!base || !Array.isArray(base.groundUnits)) return { logs, combatMarkers };

    const activeUnits = base.groundUnits.filter((u) => !u.marching && (u.manpower || 0) > 0);
    const jpUnits = activeUnits.filter((u) => u.owner === 'JP');
    const usUnits = activeUnits.filter((u) => u.owner === 'US');

    if (base.owner === 'NEUTRAL' && (jpUnits.length > 0 || usUnits.length > 0)) {
      const winner = jpUnits.length > 0 ? 'JP' : 'US';
      captureBase(base, winner, battleState, logs);
      return { logs, combatMarkers };
    }

    if (!jpUnits.length || !usUnits.length) {
      base.groundBattle = null;
      return { logs, combatMarkers };
    }

    const defSide = base.owner === 'JP' || base.owner === 'US' ? base.owner : 'US';
    const attSide = defSide === 'JP' ? 'US' : 'JP';
    const defUnits = defSide === 'JP' ? jpUnits : usUnits;
    const attUnits = attSide === 'JP' ? jpUnits : usUnits;

    const scale = Math.max(0.5, timeSpanHours / 3);
    const attStat = calcGroundForceCombatPower(attUnits, base, false, battleState?.factions);
    const defStat = calcGroundForceCombatPower(defUnits, base, true, battleState?.factions);
    const ratio = attStat.power / Math.max(1, attStat.power + defStat.power);
    const frontPct = Math.max(5, Math.min(95, Math.round(ratio * 100)));

    const applyCasualties = (units, enemyPower, ownPower, isDef) => {
      const totalMen = units.reduce((a, u) => a + (u.manpower || 0), 0);
      if (totalMen <= 0) return { lostMen: 0, lostEq: 0 };
      const rawLoss = Math.min(totalMen * 0.24, Math.max(6, Math.round((enemyPower / Math.max(20, ownPower)) * 28 * scale * (0.8 + Math.random() * 0.4))));
      const orgLoss = Math.min(18, Math.max(2, Math.round((enemyPower / Math.max(25, ownPower)) * 7 * scale)));
      let lostMen = 0, lostEq = 0;

      units.forEach((u) => {
        if ((u.manpower || 0) <= 0) return;
        const share = Math.min(u.manpower, Math.max(1, Math.round(rawLoss * (u.manpower / totalMen))));
        u.manpower = Math.max(0, u.manpower - share);
        u.orgPct = Math.max(5, (u.orgPct ?? 100) - orgLoss);
        lostMen += share;
        if (u.equipment) {
          Object.entries(u.equipment).forEach(([wk, cnt]) => {
            if (cnt > 0 && Math.random() < 0.08 * scale) {
              u.equipment[wk] = cnt - 1;
              lostEq++;
            }
          });
        }
      });
      if (isDef && (base.ammo || 0) > 0) base.ammo = Math.max(0, base.ammo - Math.min(base.ammo, Math.max(4, Math.round(totalMen * 0.008 * scale))));
      return { lostMen, lostEq };
    };

    const defLoss = applyCasualties(defUnits, attStat.power, defStat.power, true);
    const attLoss = applyCasualties(attUnits, defStat.power, attStat.power, false);
    base.groundUnits = base.groundUnits.filter((u) => (u.manpower || 0) > 0);

    const remDefUnits = base.groundUnits.filter((u) => !u.marching && u.owner === defSide && (u.manpower || 0) > 0);
    const remAttUnits = base.groundUnits.filter((u) => !u.marching && u.owner === attSide && (u.manpower || 0) > 0);
    const remDefMen = remDefUnits.reduce((a, u) => a + u.manpower, 0);
    const remAttMen = remAttUnits.reduce((a, u) => a + u.manpower, 0);
    const remDefOrg = remDefMen > 0 ? remDefUnits.reduce((a, u) => a + (u.orgPct ?? 100) * u.manpower, 0) / remDefMen : 0;
    const remAttOrg = remAttMen > 0 ? remAttUnits.reduce((a, u) => a + (u.orgPct ?? 100) * u.manpower, 0) / remAttMen : 0;

    base.groundBattle = {
      active: true,
      attackerSide: attSide,
      defenderSide: defSide,
      attPct: frontPct,
      defPct: 100 - frontPct,
      attMen: remAttMen,
      defMen: remDefMen
    };

    const showLog = attSide === playerSide || defSide === playerSide || isBaseKnownTo(base, playerSide);
    if (showLog) {
      logs.push(`【拠点地上戦・${base.short}】${ownerLabel(attSide)}攻勢隊(${remAttMen}名) vs ${ownerLabel(defSide)}守備隊(${remDefMen}名) が交戦（戦線優勢度 ${ownerLabel(attSide)}${frontPct}% / 損害: ${ownerLabel(attSide)}-${attLoss.lostMen}名・${ownerLabel(defSide)}-${defLoss.lostMen}名）。`);
      combatMarkers.push({ lat: base.lat, lon: base.lon, label: `地上戦:${base.short}`, kind: 'ground' });
    }

    if (remDefMen <= 0 || (remDefOrg <= 14 && remAttMen > remDefMen * 1.8)) {
      if (remDefMen > 0 && showLog) logs.push(`・${base.short}の${ownerLabel(defSide)}守備隊は組織的抵抗力を喪失し壊走・投降しました！`);
      captureBase(base, attSide, battleState, logs);
    } else if (remAttMen <= 0 || (remAttOrg <= 12 && remDefMen > remAttMen * 2.0)) {
      const retreatRoute = (base.landRoutes || []).map((lr) => ({ lr, dst: (battleState?.bases || bases).find((x) => x.id === lr.to && x.owner === attSide) })).find((x) => x.dst);
      if (remAttMen > 0 && retreatRoute) {
        remAttUnits.forEach((u) => {
          u.marching = { toBaseId: retreatRoute.dst.id, toBaseName: retreatRoute.dst.short, progressNm: 0, totalNm: retreatRoute.lr.nm || 15, terrain: retreatRoute.lr.terrain || 'coastal_track' };
        });
        base.groundBattle = null;
        if (showLog) logs.push(`【攻勢頓挫・陸路後退】${base.short}への攻撃部隊は損耗により攻勢を断念し、${retreatRoute.dst.short}へ後退を開始しました。`);
      } else {
        base.groundUnits = base.groundUnits.filter((u) => !(!u.marching && u.owner === attSide));
        base.groundBattle = null;
        if (showLog) logs.push(`【攻勢頓挫】${base.short}へ突入した${ownerLabel(attSide)}上陸・攻撃部隊は損耗により撃退されました。`);
      }
    }

    return { logs, combatMarkers };
  }

  function processHourlyGroundOperations(battleState, info = null) {
    const logs = [], combatMarkers = [];
    if (!battleState) return { logs, combatMarkers };
    const playerSide = battleState.playerSide || 'JP', turn = battleState.currentTurn || 1;
    const baseList = battleState.bases || bases;

    baseList.forEach((b) => {
      if (!Array.isArray(b.groundUnits)) return;
      const arrivingIds = [];
      b.groundUnits.forEach((u) => {
        if (!u.marching) return;
        const terrain = LAND_TERRAIN_TYPES[u.marching.terrain] || LAND_TERRAIN_TYPES.coastal_track;
        const hasHeavy = Object.entries(u.equipment || {}).some(([wk, cnt]) => cnt > 0 && GROUND_WEAPON_TYPES[wk]?.needsEmplacement);
        const effSpeed = 1.45 * (hasHeavy ? terrain.heavySpeedMul : terrain.speedMul);
        u.marching.progressNm = Number(((u.marching.progressNm || 0) + effSpeed).toFixed(2));

        if (terrain.armorAttrition > 0 && u.equipment && Math.random() < terrain.armorAttrition) {
          const armorKey = Object.keys(u.equipment).find((wk) => (u.equipment[wk] || 0) > 0 && ['armor', 'heavyMachinery'].includes(GROUND_WEAPON_TYPES[wk]?.category));
          if (armorKey) {
            u.equipment[armorKey] -= 1;
            if (u.owner === playerSide) logs.push(`・悪路行軍により${u.name}の${GROUND_WEAPON_TYPES[armorKey].name}1両が故障・落伍しました。`);
          }
        }
        if (u.marching.progressNm >= (u.marching.totalNm || 15)) arrivingIds.push(u.id);
      });

      if (arrivingIds.length) {
        const remaining = [];
        b.groundUnits.forEach((u) => {
          if (!arrivingIds.includes(u.id)) { remaining.push(u); return; }
          const dst = baseList.find((x) => x.id === u.marching.toBaseId);
          u.marching = null;
          if (!dst) { remaining.push(u); return; }
          if (!dst.groundUnits) dst.groundUnits = [];
          dst.groundUnits.push(u);
          if (u.owner === playerSide || dst.owner === playerSide) {
            logs.push(`【陸路到着】${u.name}（${u.manpower}名）が${dst.name}へ到達しました！`);
          }
          if (dst.owner === 'NEUTRAL') {
            captureBase(dst, u.owner, battleState, logs);
          } else if (dst.owner !== u.owner) {
            dst.knownBy = { ...(dst.knownBy || {}), [u.owner]: true };
            dst.groundBattle = { active: true, attackerSide: u.owner, defenderSide: dst.owner, attPct: 50, defPct: 50 };
            if (u.owner === playerSide || dst.owner === playerSide) logs.push(`【拠点突入】${u.name}が${dst.short}の敵防衛線へ接触し地上戦が勃発！`);
          }
        });
        b.groundUnits = remaining;
      }
    });

    if (turn % 3 === 0) {
      baseList.forEach((b) => {
        const res = resolveBaseGroundBattle(b, battleState, playerSide, 3);
        if (res.logs?.length) logs.push(...res.logs);
        if (res.combatMarkers?.length) combatMarkers.push(...res.combatMarkers);
      });
    }

    return { logs, combatMarkers };
  }

  function evaluateHiddenBaseDiscovery(fleets, airFlights, baseList = bases, playerSide = 'JP', phase = 'day') {
    const logs = [];
    const hiddenBases = (baseList || []).filter((b) => b.owner !== playerSide && b.owner !== 'NEUTRAL' && !isBaseKnownTo(b, playerSide));
    if (!hiddenBases.length) return logs;

    const fFleets = (fleets || []).filter((f) => f.owner === playerSide && (f.ships || []).some((s) => !s.sunk));
    const fFlights = (airFlights || []).filter((fl) => fl.owner === playerSide);
    const sigintBases = (baseList || []).filter((b) => b.owner === playerSide && ((b.airbaseLv || 0) >= 2 || (b.facilities?.radar?.lv || 0) >= 1));

    hiddenBases.forEach((hb) => {
      const nearFlight = phase === 'day' ? fFlights.find((fl) => calcPointToSegmentNm(hb.lat, hb.lon, fl.prevLat, fl.prevLon, fl.lat, fl.lon) <= 8) : null;
      if (nearFlight) {
        hb.knownBy = { ...(hb.knownBy || {}), [playerSide]: true };
        logs.push(`【秘密監視哨発見】${nearFlight.shortName || nearFlight.name}が${hb.short}上空で偽装された敵沿岸監視哨のアンテナ・幕舎を視認しました！`);
        return;
      }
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
    const reports = [], watchtowers = (baseList || []).filter((b) => b.airType === 'watchtower' && b.airbaseLv > 0 && (b.owner === 'JP' || b.owner === 'US')), mul = phaseScale(phase);
    (airFlights || []).forEach((fl) => watchtowers.forEach((wt) => {
      if (wt.owner === fl.owner) return;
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
    if (!fleet.formation) fleet.formation = fleet.owner === 'US' && fleet.type === 'CV' ? 'ring' : 'double_column';
    if (typeof fleet.ammoPct !== 'number') fleet.ammoPct = 100;
    if (typeof fleet.waterPct !== 'number') fleet.waterPct = 100;
    fleet.zigzag = Boolean(fleet.zigzag);
    fleet.aswSweepMode = Boolean(fleet.aswSweepMode);
    global.SolomonShips?.ensureSubmarineState?.(fleet);
    if (!fleet.intel) fleet.intel = { JP: createEmptyIntel(), US: createEmptyIntel() };
    ['JP', 'US'].forEach((side) => {
      if (!fleet.intel[side]) fleet.intel[side] = createEmptyIntel();
      if (fleet.owner === side) Object.assign(fleet.intel[side], { visible: true, everSpotted: true, detailLevel: 3 });
    });
    if (!fleet.knownBy) fleet.knownBy = { JP: fleet.owner === 'JP', US: fleet.owner === 'US' };
  }

  const DEFAULT_TROOP_LOADS = {
    jp_reinforce: [
      { id: 'jp_ichiki_1st', name: '一木支隊先遣隊', owner: 'JP', category: 'infantry', manpower: 916, orgPct: 100, equipment: { type92_hmg: 8, daihatsu_lc: 8 } },
      { id: 'jp_11_eng', name: '第11設営隊先遣班', owner: 'JP', category: 'engineer', manpower: 350, orgPct: 100, equipment: { bulldozer: 2, grader: 1, daihatsu_lc: 4 } }
    ]
  };

  const cloneFleetDef = (def, maxShips) => {
    const ships = (def.ships || []).map((sh) => {
      const c = {
        ...sh, mods: [...(sh.mods || [])],
        refits: Array.isArray(sh.refits) ? [...sh.refits] : undefined,
        fieldMods: Array.isArray(sh.fieldMods) ? [...sh.fieldMods] : undefined,
        equipment: sh.equipment ? JSON.parse(JSON.stringify(sh.equipment)) : undefined,
        airUnits: sh.airUnits ? { ...sh.airUnits } : undefined,
        parts: (sh.parts || []).map((p) => ({ ...p }))
      };
      global.SolomonShips?.ensureShipState(c);
      global.SolomonAircraft?.initShipAirUnits(c);
      return c;
    });
    const rawTroops = def.troopLoad !== undefined ? def.troopLoad : DEFAULT_TROOP_LOADS[def.id];
    const f = {
      ...def, maxShips, formation: def.formation || 'double_column',
      radioSilence: def.radioSilence !== undefined ? Boolean(def.radioSilence) : true,
      ammoPct: def.ammoPct ?? 100, waterPct: def.waterPct ?? 100,
      zigzag: Boolean(def.zigzag), aswSweepMode: Boolean(def.aswSweepMode),
      cargoLoad: def.cargoLoad ? { ...def.cargoLoad } : null,
      troopLoad: rawTroops ? cloneGroundUnits(rawTroops) : null,
      ordnanceState: def.ordnanceState ? { ...def.ordnanceState } : undefined,
      intel: def.intel ? JSON.parse(JSON.stringify(def.intel)) : undefined,
      knownBy: { JP: Boolean(def.knownBy?.JP), US: Boolean(def.knownBy?.US) },
      ships, waypoints: Array.isArray(def.waypoints) ? def.waypoints.map((w) => [...w]) : [], collisionIsland: def.collisionIsland || null
    };
    ensureFleetIntel(f);
    return f;
  };

  const createInitialFleets = (eraYear = 1942, factions = null) => (global.SolomonShips?.INITIAL_FLEET_DEFS || []).filter((f) => (f.spawnTurn || 1) <= 1).map((f) => cloneFleetDef(f, getEraMaxShips(eraYear, f.type === 'SS', factions?.[f.owner])));
  const spawnReinforcementFleets = (turn, existing = [], eraYear = 1942, factions = null) => {
    const ids = new Set((existing || []).map((f) => f.id));
    return (global.SolomonShips?.INITIAL_FLEET_DEFS || []).filter((f) => (f.spawnTurn || 1) === turn && !ids.has(f.id)).map((f) => cloneFleetDef(f, getEraMaxShips(eraYear, f.type === 'SS', factions?.[f.owner])));
  };

  function createBattleState(options = {}) {
    const eraYear = options.eraYear || 1942, playerSide = options.playerSide || 'JP', currentTurn = options.currentTurn || 1;
    const nextBases = options.bases ? options.bases.map(cloneBaseObj) : createInitialBases();
    bases.splice(0, bases.length, ...nextBases);
    const factions = { JP: { techBonuses: {}, doctrine: { formationBonuses: {} }, ...(options.factions?.JP || {}) }, US: { techBonuses: {}, doctrine: { formationBonuses: {} }, ...(options.factions?.US || {}) } };
    ensureFactionProgression(factions.JP, 'JP', eraYear);
    ensureFactionProgression(factions.US, 'US', eraYear);

    return {
      version: 2, mode: options.mode || 'tactical', scenarioId: options.scenarioId || 'solomon_1942_08', eraYear, playerSide,
      strategicTurnDays: options.strategicTurnDays || 3, currentTurn, maxTurn: options.maxTurn || 72, factions,
      intelCatalog: ensureIntelCatalog(options.intelCatalog), bases,
      fleets: options.fleets ? options.fleets.map((f) => cloneFleetDef(f, f.maxShips || getEraMaxShips(eraYear, f.type === 'SS', factions[f.owner]))) : createInitialFleets(eraYear, factions),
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
    const visualNm = phase === 'day' ? 24 : phase === 'twilight' ? 16 : (fleet?.owner === 'JP' ? 13 : 9);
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
    Object.assign(intel, {
      visible: true, everSpotted: true, lastLat: targetFleet.lat, lastLon: targetFleet.lon, lastTurn: turn, lastDateText: getTurnInfo(turn).dateText,
      headingDeg, headingText: typeof headingDeg === 'number' ? `${bearingToCompass(headingDeg)}進` : '停泊/針路不明',
      estSpeedKt: getFleetMovementSpec(targetFleet).speedKt, detailLevel: finalLv, spotterName, unreportedSilentSighting: Boolean(isSilent)
    });
    targetFleet.knownBy[observer] = true;

    if (intelCatalog && !isRadarOnly && finalLv >= 2) {
      (targetFleet.ships || []).filter((sh) => !sh.sunk).forEach((sh) => recordCatalogIntel(intelCatalog, observer, 'ships', sh.classKey, finalLv >= 3 ? 2 : 1, finalLv >= 3 ? `${spotterName}による肉薄精密視認で艦型・兵装配置を確認` : null));
    }
    return { isNewDiscovery: !wasVis, isUpgraded: wasVis && finalLv > prevLv, detailLevel: finalLv, isRadarOnly, isSilentSpotter: isSilent };
  }

  function evaluateSigintInterceptions(fleets, baseList = bases, playerSide = 'JP') {
    const reports = [];
    ['JP', 'US'].forEach((observer) => {
      const enemy = observer === 'JP' ? 'US' : 'JP', intelBases = (baseList || []).filter((b) => b.owner === observer && ((b.airbaseLv || 0) >= 2 || (b.facilities?.radar?.lv || 0) >= 1));
      (fleets || []).filter((f) => f.owner === enemy && f.radioSilence === false && !f.intel?.[observer]?.visible).forEach((ef) => {
        const hits = intelBases.map((b) => ({ b, d: calcNauticalMiles(b.lat, b.lon, ef.lat, ef.lon) }))
          .filter((x) => x.d <= 360 + (x.b.airbaseLv || 2) * 80 && Math.random() < 0.55)
          .map((x) => `${x.b.short}より${bearingToCompass(calcBearingDeg(x.b.lat, x.b.lon, ef.lat, ef.lon))}方位`);
        if (hits.length && observer === playerSide) {
          const targetDesc = ef.type === 'SS' ? `${enemy === 'JP' ? '日本' : '米'}潜水艦` : `${enemy === 'JP' ? '日本' : '米'}艦隊`;
          reports.push(`【通信傍受】${hits.join('・')}に${targetDesc}の通信電波を傍受${hits.length >= 2 ? '（交差方位測定により概略海域を特定）' : '（単一局傍受のため距離不明）'}！`);
        }
      });
    });
    return reports;
  }

  function evaluateReconVisibility(fleets, baseList = bases, phase = 'day', turn = 1, airFlights = [], intelCatalog = null) {
    const events = [], airApi = global.SolomonAircraft, shipApi = global.SolomonShips;
    (fleets || []).forEach(ensureFleetIntel);

    ['JP', 'US'].forEach((observer) => {
      const enemy = observer === 'JP' ? 'US' : 'JP';
      const fBases = (baseList || []).filter((b) => b.owner === observer), fFleets = (fleets || []).filter((f) => f.owner === observer), fFlights = (airFlights || []).filter((fl) => fl.owner === observer);

      (fleets || []).filter((f) => f.owner === enemy).forEach((ef) => {
        const intel = ef.intel[observer], prevVis = Boolean(intel.visible);
        let best = null;
        const isSubmerged = ef.type === 'SS' && ef.subDepth !== 'surface';
        const subSh = isSubmerged ? (ef.ships || []).find((s) => !s.sunk) : null;
        const stealthDiv = Math.max(0.85, shipApi?.SHIP_CLASSES[subSh?.classKey]?.stealthBonus || 1.0);

        const shadower = !isSubmerged ? fFlights.find((af) => af.status === 'shadowing' && af.targetFleetId === ef.id) : null;
        if (shadower) {
          best = { name: shadower.shortName || shadower.name, dist: 0, rangeNm: 32, srcType: 'flight', lv: 3, isRadar: false, isSilent: false, isShadowing: true };
        } else if (isSubmerged) {
          const depthScale = ef.subDepth === 'deep' ? 0.38 : 1.0;
          fFleets.forEach((fl) => {
            if (fl.type === 'SS' || (ef.subDepth === 'deep' && (shipApi?.summarizeFleetShips?.(fl)?.totalAsw || 0) <= 0)) return;
            const s = getFleetSensors(fl, phase), effSonar = Math.max(ef.subDepth === 'deep' ? 1 : 2, Math.round((s.sonarNm * depthScale) / stealthDiv));
            const d = calcNauticalMiles(fl.lat, fl.lon, ef.lat, ef.lon);
            if (d <= effSonar && Math.random() < (prevVis ? 0.85 : 0.65)) {
              const lv = d <= 3 ? 2 : 1;
              if (!best || lv > best.lv || d < best.dist) best = { name: `${fl.short}(聴音)`, dist: d, rangeNm: effSonar, srcType: 'fleet', lv, isRadar: false, isSilent: fl.radioSilence !== false, isShadowing: false };
            }
          });
          if (phase !== 'night' && ef.subDepth === 'periscope') {
            fFlights.forEach((af) => {
              const d = calcPointToSegmentNm(ef.lat, ef.lon, af.prevLat, af.prevLon, af.lat, af.lon);
              if (d <= 12 && Math.random() < 0.35 / stealthDiv && (!best || 2 > best.lv)) best = { name: af.shortName || af.name, dist: d, rangeNm: 14, srcType: 'flight', lv: 2, isRadar: false, isSilent: false, isShadowing: false };
            });
          }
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

  function evaluateSurfaceEngagements(fleets, phase = 'day', turn = 1, playerSide = 'JP', factions = null, intelCatalog = null) {
    const logs = [], combatMarkers = [], shipApi = global.SolomonShips;
    if (!shipApi?.resolveSurfaceBattle) return { logs, combatMarkers };

    const jpFleets = (fleets || []).filter((f) => f.owner === 'JP' && (f.ships || []).some((sh) => !sh.sunk));
    const usFleets = (fleets || []).filter((f) => f.owner === 'US' && (f.ships || []).some((sh) => !sh.sunk));
    const isNight = phase === 'night';

    jpFleets.forEach((jf) => {
      if (!(jf.ships || []).some((sh) => !sh.sunk)) return;
      const sensJ = getFleetSensors(jf, phase, factions?.JP);
      usFleets.forEach((uf) => {
        if (!(jf.ships || []).some((sh) => !sh.sunk) || !(uf.ships || []).some((sh) => !sh.sunk) || (jf.type === 'SS' && uf.type === 'SS')) return;
        const dist = calcNauticalMiles(jf.lat, jf.lon, uf.lat, uf.lon), sensU = getFleetSensors(uf, phase, factions?.US);

        if (jf.type === 'SS' || uf.type === 'SS') {
          const subF = jf.type === 'SS' ? jf : uf, surfF = jf.type === 'SS' ? uf : jf, surfSens = jf.type === 'SS' ? sensU : sensJ;
          const subRange = subF.subDepth === 'surface' ? 8 : subF.subDepth === 'periscope' ? 6 : 0;
          const sonarRange = surfF.aswSweepMode ? Math.max(8, surfSens.sonarNm) : surfSens.sonarNm;
          const maxContact = Math.max(subRange, sonarRange);
          if (dist > maxContact) return;

          let subAttacked = false;
          if (subRange > 0 && dist <= subRange && (subF.subStrikeCooldown || 0) <= 0 && (subF.ships || []).some((sh) => !sh.sunk && (sh.torpCount || 0) > 0) && shipApi.resolveSubmarineAttack) {
            if (subF.waypoints?.length) { subF.waypoints = []; subF.collisionIsland = null; }
            registerFleetSighting(surfF.owner, subF, surfF.short, dist, maxContact, 'fleet', turn, phase, false, false, false, intelCatalog);
            const subLogs = shipApi.resolveSubmarineAttack(subF, surfF, dist, phase, factions, intelCatalog);
            subAttacked = true;
            if (factions?.[subF.owner]) factions[subF.owner].doctrinePoints = (factions[subF.owner].doctrinePoints || 0) + 10;
            if (subF.owner === playerSide || surfF.owner === playerSide) { subLogs.forEach((m) => logs.push(m)); combatMarkers.push({ lat: surfF.lat, lon: surfF.lon, label: `雷撃:${subF.short}→${surfF.short}`, kind: 'submarine' }); }
          }

          if ((surfF.ships || []).some((sh) => !sh.sunk) && (subF.ships || []).some((sh) => !sh.sunk)) {
            const detectedForAsw = subAttacked || subF.subDepth === 'surface' || (dist <= sonarRange && Math.random() < (surfF.aswSweepMode ? 0.85 : 0.65));
            if (detectedForAsw && shipApi.resolveAswCounterAttack) {
              registerFleetSighting(surfF.owner, subF, surfF.short, dist, maxContact, 'fleet', turn, phase, false, false, false, intelCatalog);
              const aswLogs = shipApi.resolveAswCounterAttack(surfF, subF, dist, phase, factions, intelCatalog, Boolean(surfF.aswSweepMode));
              if (aswLogs.length) {
                if (factions?.[surfF.owner]) factions[surfF.owner].doctrinePoints = (factions[surfF.owner].doctrinePoints || 0) + 8;
                if (subF.owner === playerSide || surfF.owner === playerSide) { aswLogs.forEach((m) => logs.push(m)); if (!subAttacked) combatMarkers.push({ lat: subF.lat, lon: subF.lon, label: `対潜:${surfF.short}→${subF.short}`, kind: 'asw' }); }
              }
            }
          }
          return;
        }

        const engageLimit = isNight ? Math.max(14, Math.min(24, Math.max(sensJ.surfaceEffNm, sensU.surfaceEffNm))) : Math.max(22, Math.min(26, Math.max(sensJ.surfaceEffNm, sensU.surfaceEffNm)));
        if (dist <= engageLimit) {
          jf.waypoints = []; jf.collisionIsland = null; uf.waypoints = []; uf.collisionIsland = null;
          registerFleetSighting('JP', uf, jf.short, dist, engageLimit, 'fleet', turn, phase, false, false, true, intelCatalog);
          registerFleetSighting('US', jf, uf.short, dist, engageLimit, 'fleet', turn, phase, false, false, true, intelCatalog);
          const battleLogs = shipApi.resolveSurfaceBattle(jf, uf, dist, phase, factions, intelCatalog);
          if (factions?.JP) factions.JP.doctrinePoints = (factions.JP.doctrinePoints || 0) + 12;
          if (factions?.US) factions.US.doctrinePoints = (factions.US.doctrinePoints || 0) + 12;
          if (jf.owner === playerSide || uf.owner === playerSide || jf.intel?.[playerSide]?.visible || uf.intel?.[playerSide]?.visible) {
            battleLogs.forEach((m) => logs.push(m));
            combatMarkers.push({ lat: Number(((jf.lat + uf.lat) * 0.5).toFixed(3)), lon: Number(((jf.lon + uf.lon) * 0.5).toFixed(3)), label: isNight ? `夜戦:${jf.short}×${uf.short}` : `砲雷撃戦:${jf.short}×${uf.short}`, kind: 'surface' });
          }
        }
      });
    });
    return { logs, combatMarkers };
  }

  function resolveStrategicCommerceRaiding(battleState, seaZones = []) {
    if (!battleState || battleState.mode !== 'strategic') return { logs: [], reports: [] };
    const shipApi = global.SolomonShips, logs = [], reports = [];
    (seaZones || []).forEach((zone) => {
      const raiders = (battleState.fleets || []).filter((f) => f.strategicMission === 'commerce_raiding' && f.strategicZoneId === zone.id && (f.ships || []).some((sh) => !sh.sunk));
      const convoys = (battleState.fleets || []).filter((f) => f.type === 'TP' && f.strategicZoneId === zone.id && (f.ships || []).some((sh) => !sh.sunk));
      raiders.forEach((raider) => {
        const targetConvoy = convoys.find((c) => c.owner !== raider.owner && (c.ships || []).some((sh) => !sh.sunk));
        if (!targetConvoy) return;
        const combined = raider.type === 'SS'
          ? [...(shipApi?.resolveSubmarineAttack?.(raider, targetConvoy, 4, 'night', battleState.factions, battleState.intelCatalog) || []), ...(shipApi?.resolveAswCounterAttack?.(targetConvoy, raider, 4, 'day', battleState.factions, battleState.intelCatalog, false) || [])]
          : (shipApi?.resolveSurfaceBattle?.(raider, targetConvoy, 10, 'day', battleState.factions, battleState.intelCatalog) || []);
        combined.forEach((m) => logs.push(m));
        reports.push({ zoneId: zone.id, zoneName: zone.name || zone.id, raiderName: raider.name, convoyName: targetConvoy.name, logs: combined });
      });
    });
    return { logs, reports };
  }

  function calcFleetRouteStats(fleet, waypointsOverride, factionState = null) {
    const wps = waypointsOverride !== undefined ? waypointsOverride : (fleet?.waypoints || []);
    if (!fleet || !wps.length) return { nm: 0, hours: 0, fuelCost: 0, outOfFuel: false };
    const { speedKt, fuelPerHour } = getFleetMovementSpec(fleet, factionState), nm = calcSeaRouteNm(fleet.lat, fleet.lon, wps), rawHours = nm / Math.max(1, speedKt), fuelCost = Math.round(rawHours * fuelPerHour);
    return { nm, hours: nm > 0 ? Math.max(0.1, Number(rawHours.toFixed(1))) : 0, fuelCost, outOfFuel: fuelCost > fleet.fuel };
  }

  function runEnemyAI(battleState, info = null) {
    const airApi = global.SolomonAircraft, shipApi = global.SolomonShips, mapApi = global.SolomonMap;
    const logs = [], combatMarkers = [];
    if (!battleState || !airApi || !shipApi) return { logs, combatMarkers };

    const playerSide = battleState.playerSide || 'JP', aiSide = playerSide === 'JP' ? 'US' : 'JP', turn = battleState.currentTurn || 1, eraYear = battleState.eraYear || 1942;
    const phase = info?.phase || getTurnInfo(turn, battleState.maxTurn).phase, isDayOrTwilight = phase !== 'night';
    const aiFact = battleState.factions?.[aiSide] || null, isUS = aiSide === 'US';

    if (aiFact) ensureFactionProgression(aiFact, aiSide, eraYear);
    advanceFactionResearchAndDoctrine(battleState, 1 / 24, true);

    if (!battleState.aiMemory) battleState.aiMemory = {};
    if (!battleState.aiMemory[aiSide]) battleState.aiMemory[aiSide] = { lastSigintBearing: null, lastSigintOrigin: null, lastSigintTurn: -99, strikeCooldownUntil: 0, alertLevel: 0 };
    const mem = battleState.aiMemory[aiSide], doctrine = getEraDoctrineProfile(aiSide, eraYear, aiFact);

    const aiBases = (battleState.bases || []).filter((b) => b.owner === aiSide);
    const enemyAirBases = (battleState.bases || []).filter((b) => b.owner === playerSide && isBaseKnownTo(b, aiSide) && (b.airbaseLv || 0) > 0 && (b.runwayDamage || 0) < 85);
    const aiFleets = (battleState.fleets || []).filter((f) => f.owner === aiSide && (f.ships || []).some((sh) => !sh.sunk));
    const allEnemyFleets = (battleState.fleets || []).filter((f) => f.owner === playerSide && (f.ships || []).some((sh) => !sh.sunk));
    const activeAiFlights = (battleState.airFlights || []).filter((fl) => fl.owner === aiSide);
    const keyBase = aiBases.find((b) => b.id === (isUS ? 'guadalcanal' : 'buin_shortland')) || aiBases[0] || null;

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
    const detectedIncomingEnemyAir = (battleState.airFlights || []).some((fl) => fl.owner === playerSide && fl.mission === 'strike' && (
      aiBases.some((b) => (b.airbaseLv || 0) > 0 && calcNauticalMiles(b.lat, b.lon, fl.lat, fl.lon) <= (getBaseAirSpec(b)?.rangeNm || 0)) ||
      aiFleets.some((f) => calcNauticalMiles(f.lat, f.lon, fl.lat, fl.lon) <= getFleetSensors(f, phase).airEffNm)
    ));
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

    const visibleContacts = perceivedContacts.filter((c) => c.visible);
    const recentGhostContacts = perceivedContacts.filter((c) => !c.visible && c.ageTurns <= 5);
    const enemyCvPerceived = perceivedContacts.some((c) => c.perceivesCv && (c.visible || c.ageTurns <= 4));
    const enemySubPerceived = perceivedContacts.some((c) => c.perceivesSub && (c.visible || c.ageTurns <= 3));

    const trySetRouteTo = (fleet, lat, lon) => {
      const clampLat = Math.max(-16.2, Math.min(-3.0, Number(lat.toFixed(3)))), clampLon = Math.max(149.0, Math.min(168.0, Number(lon.toFixed(3))));
      if (calcNauticalMiles(fleet.lat, fleet.lon, clampLat, clampLon) < 8) { fleet.waypoints = []; fleet.collisionIsland = null; return true; }
      if (mapApi?.buildAvoidanceWaypoints) {
        const res = mapApi.buildAvoidanceWaypoints([fleet.lat, fleet.lon], [clampLat, clampLon], battleState.bases);
        if (!res.blockedByLand && res.waypoints.length && !mapApi.checkRouteLandCollision([[fleet.lat, fleet.lon], ...res.waypoints], battleState.bases).islandName) {
          fleet.waypoints = res.waypoints; fleet.collisionIsland = null; return true;
        }
      }
      if (!mapApi?.checkRouteLandCollision?.([[fleet.lat, fleet.lon], [clampLat, clampLon]], battleState.bases).islandName) { fleet.waypoints = [[clampLat, clampLon]]; fleet.collisionIsland = null; return true; }
      return false;
    };

    const assignSeaRoute = (fleet, targetLat, targetLon) => {
      if (trySetRouteTo(fleet, targetLat, targetLon)) return;
      const baseBrg = calcBearingDeg(fleet.lat, fleet.lon, targetLat, targetLon), distNm = Math.max(20, Math.min(120, calcNauticalMiles(fleet.lat, fleet.lon, targetLat, targetLon)));
      for (const delta of [30, -30, 60, -60, 90, -90]) {
        const alt = calcDestinationPoint(fleet.lat, fleet.lon, (baseBrg + delta + 360) % 360, distNm);
        if (trySetRouteTo(fleet, alt[0], alt[1])) return;
      }
      fleet.waypoints = []; fleet.collisionIsland = null;
    };

    const pickStrikeTargetFromIntel = (originUnit, maxRangeNm, fighterSweepOnly = false) => {
      let best = null;
      visibleContacts.forEach((c) => {
        if (c.lv < doctrine.strikeConfidenceMinLv || c.perceivesSub) return;
        if (fighterSweepOnly && (c.hasHeavyArmor || c.perceivesCv)) return;
        const d = calcNauticalMiles(originUnit.lat, originUnit.lon, c.estLat, c.estLon);
        if (d <= maxRangeNm) { const score = c.threatScore - d * 0.14; if (!best || score > best.score) best = { kind: 'fleet', contact: c, dist: d, score }; }
      });
      if (!best) enemyAirBases.forEach((eb) => {
        const d = calcNauticalMiles(originUnit.lat, originUnit.lon, eb.lat, eb.lon);
        if (d <= maxRangeNm) { const score = (eb.airbaseLv || 1) * 24 - d * 0.12; if (!best || score > best.score) best = { kind: 'base', base: eb, dist: d, score }; }
      });
      return best;
    };

    const chooseSearchBearing = (originLat, originLon, defaultBrg) => {
      if (recentGhostContacts.length) return calcBearingDeg(originLat, originLon, recentGhostContacts[0].estLat, recentGhostContacts[0].estLon);
      if (sigintFixes.length) return calcBearingDeg(originLat, originLon, sigintFixes[0].estLat, sigintFixes[0].estLon);
      if (mem.lastSigintOrigin && (turn - mem.lastSigintTurn) <= 4 && typeof mem.lastSigintBearing === 'number') {
        const proj = calcDestinationPoint(mem.lastSigintOrigin.lat, mem.lastSigintOrigin.lon, mem.lastSigintBearing, 220);
        return calcBearingDeg(originLat, originLon, proj[0], proj[1]);
      }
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
        if (targetPick) {
          if (targetPick.kind === 'fleet') {
            const c = targetPick.contact;
            if (airApi.hasTorpedoCapableAircraft('base', b) && ord.mode !== 'torpedo' && ord.rearmTurnsLeft === 0 && (c.hasHeavyArmor || c.perceivesCv)) { airApi.startOrdnanceConversion('base', b); return; }
            const launchRes = airApi.launchAirMission('base', b, 'strike', c.estLat, c.estLon, c.fleetRef.id, phase, null, { bombType: c.hasHeavyArmor ? 'ap' : 'gp' }, battleState.factions, c.lv >= 2 ? c.fleetRef.short : '敵艦影');
            if (launchRes.ok && launchRes.flight) { battleState.airFlights.push(launchRes.flight); activeAiFlights.push(launchRes.flight); b.aiLastStrikeTurn = turn; if (stCap.strikeCount <= 6) mem.strikeCooldownUntil = turn + 2; return; }
          } else if (targetPick.kind === 'base' && (turn - (b.aiLastBaseStrikeTurn || -9)) >= 4) {
            if (airApi.hasTorpedoCapableAircraft('base', b) && ord.mode !== 'bomb' && ord.rearmTurnsLeft === 0) { airApi.startOrdnanceConversion('base', b); return; }
            const launchRes = airApi.launchAirMission('base', b, 'strike', targetPick.base.lat, targetPick.base.lon, null, phase, null, { bombType: 'gp', baseTargetMode: 'airfield' }, battleState.factions, targetPick.base.short, targetPick.base.id);
            if (launchRes.ok && launchRes.flight) { battleState.airFlights.push(launchRes.flight); activeAiFlights.push(launchRes.flight); b.aiLastBaseStrikeTurn = turn; return; }
          }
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
        const bearing = chooseSearchBearing(b.lat, b.lon, keyBase && calcNauticalMiles(b.lat, b.lon, keyBase.lat, keyBase.lon) > 25 ? calcBearingDeg(b.lat, b.lon, keyBase.lat, keyBase.lon) : (isUS ? 315 : 135));
        const lines = Math.min(reconCap.maxLines, b.airType === 'seaplane' ? 3 : 2);
        const recRes = airApi.launchReconSector('base', b, { bearingDeg: bearing, rangeNm: Math.min(reconCap.maxRangeNm, Math.max(200, Math.round(reconCap.maxRangeNm * 0.74))), spreadDeg: lines > 1 ? 65 : 0, lineCount: lines }, phase);
        if (recRes.ok && recRes.flights?.length) { battleState.airFlights.push(...recRes.flights); activeAiFlights.push(...recRes.flights); b.aiLastReconTurn = turn; }
      }
    });

    aiFleets.forEach((f) => {
      ensureFleetIntel(f);
      const fuelRatio = (f.fuel || 0) / Math.max(1, f.maxFuel || 1000), ammoLow = (f.ammoPct ?? 100) < 35;
      const damagedShips = (f.ships || []).filter((sh) => !sh.sunk && shipApi.getShipEffectiveStats(sh, aiFact).severity >= 3);
      const nearestPort = aiBases.filter((b) => (b.portLv || 0) >= 2).sort((a, b) => calcNauticalMiles(f.lat, f.lon, a.lat, a.lon) - calcNauticalMiles(f.lat, f.lon, b.lat, b.lon))[0] || aiBases[0] || null;
      const nearBaseInfo = findNearbyFriendlyBase(f, 15, battleState.bases);

      if (f.type === 'SS') {
        shipApi.ensureSubmarineState?.(f);
        const hasTorps = (f.ships || []).some((sh) => !sh.sunk && (sh.torpCount || 0) > 0);
        if (nearBaseInfo && (!hasTorps || fuelRatio < 0.45)) resupplyFleetAtBase(f, nearBaseInfo.base, turn);
        if ((!hasTorps || fuelRatio < 0.25 || damagedShips.length > 0) && nearestPort) {
          f.subDepth = phase === 'night' ? 'surface' : 'periscope'; f.speedMode = 'cruise'; assignSeaRoute(f, nearestPort.lat, nearestPort.lon); return;
        }
        const nearEnemy = [...visibleContacts, ...recentGhostContacts].map((c) => ({ c, d: calcNauticalMiles(f.lat, f.lon, c.estLat, c.estLon) })).sort((a, b) => a.d - b.d)[0] || null;
        const batPct = f.batteryPct ?? 100;
        f.subDepth = batPct <= 8 ? 'surface' : (f.suppressedTurns || 0) > 0 ? 'deep' : ((batPct <= 22 && (!nearEnemy || nearEnemy.d > 28)) || (phase === 'night' && (!nearEnemy || nearEnemy.d > 24) && batPct < 85)) ? 'surface' : 'periscope';
        f.radioSilence = true;
        if (nearEnemy && nearEnemy.d <= 75) { f.speedMode = 'cruise'; assignSeaRoute(f, nearEnemy.c.estLat, nearEnemy.c.estLon); }
        else if (!f.waypoints?.length) {
          const ambushPt = isUS ? (f.id === 'us_sub_s38' ? [-7.25, 156.25] : [-5.60, 153.45]) : [-10.20, 162.20];
          assignSeaRoute(f, ambushPt[0] + Math.sin(turn * 0.4) * 0.25, ambushPt[1] + Math.cos(turn * 0.4) * 0.25);
        }
        return;
      }

      const cvShips = (f.ships || []).filter((sh) => !sh.sunk && shipApi.SHIP_CLASSES[sh.classKey]?.role === 'CV');
      const cvInoperable = cvShips.length > 0 && cvShips.every((sh) => !shipApi.getShipEffectiveStats(sh, aiFact).canOperateAircraft);
      if (nearBaseInfo && (fuelRatio < 0.85 || (f.ammoPct ?? 100) < 85 || (f.waterPct ?? 100) < 80)) {
        if (resupplyFleetAtBase(f, nearBaseInfo.base, turn).ok && f.id === 'us_tf18') f.aiRefueledOnce = true;
      }

      const tf18InitialRefuel = f.id === 'us_tf18' && !f.aiRefueledOnce && ((f.fuel || 0) / Math.max(1, f.maxFuel || 1000)) < 0.85;
      if ((((f.fuel || 0) / Math.max(1, f.maxFuel || 1000)) < doctrine.retreatFuelThreshold || tf18InitialRefuel || ammoLow || damagedShips.length > 0 || cvInoperable) && nearestPort) {
        f.speedMode = damagedShips.length > 0 ? 'eco' : 'cruise'; f.formation = 'ring'; f.radioSilence = true;
        if (calcNauticalMiles(f.lat, f.lon, nearestPort.lat, nearestPort.lon) > 12) assignSeaRoute(f, nearestPort.lat, nearestPort.lon);
        else { f.waypoints = []; f.collisionIsland = null; }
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
          const bearing = chooseSearchBearing(f.lat, f.lon, keyBase && calcNauticalMiles(f.lat, f.lon, keyBase.lat, keyBase.lon) > 30 ? calcBearingDeg(f.lat, f.lon, keyBase.lat, keyBase.lon) : (isUS ? 315 : 135));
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
          if (!f.waypoints?.length) {
            const anchor = isUS ? (f.id === 'us_tf61_1' ? [-9.20, 162.40] : [-10.10, 163.00]) : [-5.40, 158.80];
            assignSeaRoute(f, anchor[0] + Math.sin(turn * 0.45) * 0.55, anchor[1] + Math.cos(turn * 0.45) * 0.55);
          }
        }
      } else if (f.type === 'TP') {
        f.formation = eraYear >= 1943 ? 'dispersed' : 'double_column';
        const hasTroops = Array.isArray(f.troopLoad) && f.troopLoad.some((u) => (u.manpower || 0) > 0);
        const hasSupply = f.cargoLoad && SUPPLY_TYPES.some((t) => (f.cargoLoad[t.key] || 0) > 0);
        const enemyLandingTarget = (battleState.bases || []).find((b) => (b.id === 'taivu_point' || b.id === 'tassafaronga') && b.owner !== aiSide && b.canLand !== false)
          || (battleState.bases || []).find((b) => b.owner !== aiSide && b.owner !== 'NEUTRAL' && b.canLand !== false && isBaseKnownTo(b, aiSide));
        const friendlyBeachhead = (battleState.bases || []).find((b) => (b.id === 'taivu_point' || b.id === 'tassafaronga') && b.owner === aiSide);

        if (nearestContact && nearestContact.d < 65 && isDayOrTwilight) {
          f.speedMode = 'max'; const pt = calcDestinationPoint(f.lat, f.lon, (calcBearingDeg(f.lat, f.lon, nearestContact.c.estLat, nearestContact.c.estLon) + 180) % 360, 50); assignSeaRoute(f, pt[0], pt[1]);
        } else if (hasTroops && enemyLandingTarget) {
          const distToTarget = calcNauticalMiles(f.lat, f.lon, enemyLandingTarget.lat, enemyLandingTarget.lon);
          if (distToTarget <= 14 && shipApi.executeAmphibiousLanding) {
            const res = shipApi.executeAmphibiousLanding(f, enemyLandingTarget, phase, turn, battleState.factions, battleState.intelCatalog, battleState);
            if (res.ok) {
              if (res.logs?.length) logs.push(...res.logs);
              if (res.combatMarker) combatMarkers.push(res.combatMarker);
            }
            f.waypoints = []; f.collisionIsland = null;
          } else {
            f.speedMode = 'cruise';
            assignSeaRoute(f, enemyLandingTarget.lat, enemyLandingTarget.lon);
          }
        } else if ((hasTroops || hasSupply) && friendlyBeachhead) {
          const distToBeach = calcNauticalMiles(f.lat, f.lon, friendlyBeachhead.lat, friendlyBeachhead.lon);
          if (distToBeach <= 14) {
            const uRes = unloadFleetCargoToBase(f, friendlyBeachhead, turn);
            if (uRes.ok && friendlyBeachhead.owner === playerSide) logs.push(`・${f.short}が${friendlyBeachhead.short}へ増援物資を揚陸。`);
            f.waypoints = []; f.collisionIsland = null;
          } else {
            f.speedMode = 'cruise';
            assignSeaRoute(f, friendlyBeachhead.lat, friendlyBeachhead.lon);
          }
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
          f.formation = phase === 'night' ? (isUS || eraYear <= 1938 ? 'line_ahead' : 'echelon') : (doctrine.preferBigGunSurface ? 'line_ahead' : (mem.alertLevel > 0 || enemyCvPerceived ? 'ring' : 'line_ahead'));
          assignSeaRoute(f, nearestContact.c.estLat, nearestContact.c.estLon);
        } else if (nearestContact && nearestContact.d < 90 && !willingToEngage) {
          f.speedMode = 'cruise'; f.formation = eraYear <= 1938 ? 'double_column' : 'ring';
          const pt = calcDestinationPoint(f.lat, f.lon, (calcBearingDeg(f.lat, f.lon, nearestContact.c.estLat, nearestContact.c.estLon) + 180) % 360, 55);
          assignSeaRoute(f, pt[0], pt[1]);
        } else {
          f.speedMode = 'cruise'; f.formation = (mem.alertLevel > 0 || enemyCvPerceived) && eraYear >= 1939 ? 'ring' : 'double_column';
          if (!f.waypoints?.length) {
            const c = isUS ? [-9.20, 160.02] : [-7.18, 155.98];
            assignSeaRoute(f, c[0] + Math.sin(turn * 0.6) * 0.14, c[1] + Math.cos(turn * 0.6) * 0.14);
          }
        }
      }
    });
    return { logs, combatMarkers };
  }

  const OWNER_LABELS = { JP: '日本軍', US: '米軍', IT: 'イタリア軍', UK: '英軍', NL: '蘭軍', DE: '独軍', AU: '豪軍', CN: '中華民国軍', CCP: '中共軍', MAN: '満州国軍', TH: 'タイ軍' };
  const OWNER_COLORS = { JP: '#ff6b6b', US: '#5ca8ff', IT: '#4ade80', UK: '#38bdf8', NL: '#fb923c', DE: '#a3a3a3', AU: '#34d399', CN: '#60a5fa', CCP: '#f87171', MAN: '#facc15', TH: '#c084fc' };
  const ownerLabel = (o) => OWNER_LABELS[o] || '未占領／中立';
  const ownerColor = (o) => OWNER_COLORS[o] || '#93a8bd';

  global.SolomonLogistics = {
    FACTION_ALLIANCES, getAllianceKey, getAlliedOwners, getEnemyOwners,
    SUPPLY_TYPES, WATER_SOURCES, AIRBASE_TYPES, TERRAIN_SIZES, LAND_TERRAIN_TYPES, BASE_FACILITY_TYPES, GROUND_WEAPON_TYPES,
    TECH_TREE_DEFS, DOCTRINE_TREE_DEFS, ensureFactionProgression, recalculateFactionModifiers, advanceFactionResearchAndDoctrine, getEraDoctrineProfile, getEraMaxShips,
    bases, isBaseKnownTo, getBaseMaxStock, getBaseById: (id, baseList = bases) => baseList.find((b) => b.id === id),
    ensureBaseIntel, recordBaseIntelSnapshot,
    getBaseAirSpec, summarizeBaseDefense, getBaseAutoGuardRange, getFleetSensors, evaluateHiddenBaseDiscovery, checkWatchtowerDetections,
    processDailyBaseLogistics, processHourlyBaseRepairs, processSubmarineHourlyCycle,
    findNearbyFriendlyBase, findNearbyEnemyBase, findNearbyLandingTarget, findNearbyCarrierSub, resupplyFleetAtBase, unloadFleetCargoToBase,
    startLandMarch, transferLandSupply, captureBase, resolveBaseGroundBattle, processHourlyGroundOperations,
    createInitialBases, createInitialFleets, spawnReinforcementFleets,
    createDefaultIntelCatalog, ensureIntelCatalog, recordCatalogIntel,
    createBattleState, exportBattleState, importBattleState,
    ensureFleetIntel, getDetailLevelLabel, evaluateSigintInterceptions, getFleetMovementSpec, getTurnInfo, getEffectiveReconRange, evaluateReconVisibility, evaluateSurfaceEngagements,
    resolveStrategicCommerceRaiding, calcFleetRouteStats, runEnemyAI,
    ownerLabel, ownerColor,
    calcNauticalMiles, calcDestinationPoint, calcPointToSegmentNm, calcSeaRouteNm, calcBearingDeg, bearingToCompass
  };
})(window);