(function(global) {
  const rngRandom = () => global.SolomonRng ? global.SolomonRng.random() : Math.random();
  // 陸軍工廠生産・備蓄プール解体スペック定義ヘルパー: [minYear, lotSize, buildDays, [fuel, ammo, cement], [scrapFuel, scrapAmmo, scrapCement], reqTech?]
  const mkGroundBuild = (minYear, lotSize, buildDays, cost, scrap, reqTech = null) => ({
    minYear, lotSize, buildDays, cost, scrap, ...(reqTech ? { reqTech } : {})
  });

  const LAND_TERRAIN_TYPES = {
    road:          { key: 'road', label: '整備道路', speedMul: 1.0, heavySpeedMul: 0.90, supplyEff: 1.0, heavyWeaponAllowed: true, armorAttrition: 0, note: '車両・重砲の通行が容易で補給効率100%' },
    coastal_track: { key: 'coastal_track', label: '沿岸道・軽易路', speedMul: 0.65, heavySpeedMul: 0.45, supplyEff: 0.75, heavyWeaponAllowed: true, armorAttrition: 0.03, note: '移動速度65%・補給効率75%・重砲は半速' },
    jungle:        { key: 'jungle', label: '密林・山岳路', speedMul: 0.35, heavySpeedMul: 0.0, supplyEff: 0.40, heavyWeaponAllowed: false, armorAttrition: 0.08, note: '悪路（速度35%・補給効率40%・重要塞砲通行不可・車両損耗大）' }
  };

  // [key, name, category, cargoWeight, extra]
  // 将来の11陣営（JP, US, UK, NL, AU, IT, DE, CN, CCP, MAN, TH）拡張を見据え owners 配列にも対応
  const GROUND_WEAPON_ROWS = [
    ['bulldozer', '大型ブルドーザー', 'heavyMachinery', 4, { owner: 'BOTH', buildPower: 18, fuelUsePerDay: 4, note: '飛行場・陣地の急速設営に不可欠な重機（燃料消費あり）', build: mkGroundBuild(1935, 4, 18, [85, 40, 120], [25, 15, 45]) }],
    ['grader', 'ロードグレーダー・転圧機', 'heavyMachinery', 4, { owner: 'BOTH', buildPower: 14, fuelUsePerDay: 3, note: '滑走路の整地・転圧を担う土木機械', build: mkGroundBuild(1935, 4, 18, [80, 35, 115], [25, 10, 40]) }],
    ['daihatsu_lc', '大発動艇（大発）', 'landingCraft', 3, { owner: 'JP', landingCap: 45, landingBonus: 0.25, note: '日本軍の主力上陸用舟艇・泊地揚陸と強襲上陸を支援', build: mkGroundBuild(1937, 6, 21, [100, 60, 145], [35, 20, 55], 'jp_arm_landing_1937') }],
    ['lvt_amtrac', 'LVT水陸両用車', 'landingCraft', 3, { owner: 'US', landingCap: 40, landingBonus: 0.40, softAttack: 4, armor: 2, note: '米海兵隊の水陸両用装軌車・珊瑚礁を越えて上陸可能' }],
    ['type92_hmg', '九二式重機関銃', 'infantryWeapon', 1, { owner: 'JP', softAttack: 6, defense: 8, note: '日本陸海軍陸戦隊の標準重機関銃・水際防御と拠点防衛の要', build: mkGroundBuild(1935, 12, 15, [45, 80, 70], [15, 25, 25]) }],
    ['type96_25mm', '九六式25mm連装機銃', 'antiAir', 1, { owner: 'JP', airAttack: 10, softAttack: 6, coastalAttack: 4, defense: 6, note: '海軍陸戦隊・基地防空の主力機関砲（上陸舟艇への水平射撃も可）', build: mkGroundBuild(1936, 10, 18, [60, 110, 95], [20, 35, 35], 'jp_25mm_aa_net') }],
    ['type91_10cm', '九一式十糎榴弾砲', 'artillery', 2, { owner: 'JP', softAttack: 13, hardAttack: 5, coastalAttack: 6, note: '1935年時点の日本陸軍師団砲兵の主力軽榴弾砲', build: mkGroundBuild(1935, 6, 18, [65, 110, 95], [20, 35, 35]) }],
    ['type96_15cm', '九六式十五糎榴弾砲', 'artillery', 3, { owner: 'JP', softAttack: 18, hardAttack: 8, coastalAttack: 10, note: '日本陸軍の主力重榴弾砲・地上陣地制圧に絶大な威力', build: mkGroundBuild(1937, 4, 24, [95, 150, 135], [30, 50, 50], 'jp_army_1937') }],
    ['jp_14cm_coastal', '三年式14cm単装沿岸砲', 'coastalArtillery', 3, { owner: 'JP', rangeClass: 'light', softAttack: 12, hardAttack: 12, coastalAttack: 18, note: '軽巡洋艦の主砲を転用した海軍陸戦隊の主力沿岸砲（輸送・据付容易）', build: mkGroundBuild(1938, 4, 24, [90, 145, 140], [30, 45, 50], 'jp_arm_landing_1937') }],
    ['jp_127mm_aa', '八九式12.7cm連装高角砲', 'antiAir', 3, { owner: 'JP', rangeClass: 'light', airAttack: 18, softAttack: 10, hardAttack: 10, coastalAttack: 14, note: '主要要塞・航空基地に配備される高射・対艦両用の重高角砲', build: mkGroundBuild(1940, 4, 27, [110, 175, 165], [35, 55, 60], 'jp_arm_aa_1940') }],
    ['jp_15cm_coastal', '四五式15cm加農砲（要塞砲）', 'coastalArtillery', 5, { owner: 'JP', rangeClass: 'heavy', needsEmplacement: true, softAttack: 15, hardAttack: 18, coastalAttack: 25, note: '重巡・軽巡にも有効打を与える重沿岸砲（要塞陣地・セメント据付必須）', build: mkGroundBuild(1943, 2, 30, [120, 190, 210], [40, 60, 75], 'jp_arm_fortress_1943') }],
    ['jp_20cm_coastal', '三年式20cm単装沿岸砲', 'coastalArtillery', 7, { owner: 'JP', rangeClass: 'heavy', needsEmplacement: true, softAttack: 18, hardAttack: 26, coastalAttack: 34, note: '旧式装甲巡洋艦の主砲を転用した最大級の要塞巨砲（大重量・要塞化必須）', build: mkGroundBuild(1943, 2, 36, [150, 230, 260], [50, 75, 95], 'jp_arm_fortress_1943') }],
    ['type88_75mm_aa', '八八式七糎野戦高射砲', 'antiAir', 2, { owner: 'JP', airAttack: 12, hardAttack: 7, coastalAttack: 5, note: '陸海軍共通の標準高射砲・移動と展開が比較的容易', build: mkGroundBuild(1938, 6, 21, [80, 130, 115], [25, 45, 40], 'jp_arm_aa_1938') }],
    ['us_5in51_coastal', '5インチ51口径単装沿岸砲', 'coastalArtillery', 3, { owner: 'US', rangeClass: 'light', softAttack: 13, hardAttack: 14, coastalAttack: 20, note: '米海兵防御大隊の主力平射沿岸砲・高い発射速度で駆逐艦・輸送船を阻止' }],
    ['us_5in38_dp', '5インチ38口径単装両用砲', 'coastalArtillery', 4, { owner: 'US', rangeClass: 'light', airAttack: 18, softAttack: 12, hardAttack: 13, coastalAttack: 19, note: '対空・対艦の双方に極めて高い性能を発揮する米軍最優秀両用砲' }],
    ['us_155mm_gpf', '155mmカノン砲 M1918(GPF)', 'coastalArtillery', 5, { owner: 'US', rangeClass: 'heavy', needsEmplacement: true, softAttack: 18, hardAttack: 18, coastalAttack: 24, note: '長射程・大威力の重カノン砲・大型艦の艦砲射撃にも対抗可能' }],
    ['us_90mm_aa', '90mm高射砲 M1', 'antiAir', 3, { owner: 'US', airAttack: 16, softAttack: 10, hardAttack: 14, coastalAttack: 10, note: 'B-17級の高高度爆撃機にも届く強力高射砲（対艦・対戦車水平射撃も可）' }],
    ['bofors_40mm', 'ボフォース40mm機関砲', 'antiAir', 2, { owner: 'US', airAttack: 16, softAttack: 7, coastalAttack: 5, defense: 6, note: '低空襲撃機に対して絶大な弾幕を張る高性能対空機関砲' }],
    ['cn_75mm_field', 'ボフォース／クルップ75mm野砲', 'artillery', 2, { owner: 'CN', softAttack: 11, hardAttack: 5, coastalAttack: 6, note: '中華民国国民革命軍の主力師団野砲・陣地防衛に広く配備' }],
    ['cn_20mm_aa', 'ゾロターン20mm対空機関砲', 'antiAir', 1, { owner: 'CN', airAttack: 8, softAttack: 5, defense: 5, note: '中華民国軍の主要都市・飛行場防空を担う20mm機関砲' }],
    ['type89_iro', '八九式中戦車（イ号）', 'armor', 3, { owner: 'JP', softAttack: 10, hardAttack: 6, armor: 4, fuelUsePerDay: 2, note: '1935年時点の日本陸軍主力戦車・歩兵直協と陣地突破を担う', build: mkGroundBuild(1935, 6, 21, [95, 105, 130], [30, 35, 45]) }],
    ['type97_chiha', '九七式中戦車（チハ）', 'armor', 4, { owner: 'JP', softAttack: 14, hardAttack: 10, armor: 6, fuelUsePerDay: 3, note: '日本軍の主力中戦車・歩兵支援と陣地突破に有効', build: mkGroundBuild(1937, 6, 24, [125, 140, 175], [40, 45, 65], 'jp_army_1937') }],
    ['truck', '軍用トラック（輜重自動車）', 'logistics', 2, { owner: 'BOTH', speedMul: 1.8, supplyCap: 30, towCap: 2, fuelUsePerDay: 2, note: '後方輸送と砲牽引を担う。道路で高速、保有糧食量が増えるが燃料を消費', build: mkGroundBuild(1935, 12, 15, [70, 40, 90], [20, 10, 30]) }],
    ['horse', '軍馬・輜重馬', 'logistics', 1, { owner: 'BOTH', speedMul: 1.25, supplyCap: 12, towCap: 1, note: '燃料不要の後方輸送と砲牽引。悪路に強いが速度と積載はトラックに劣る', build: mkGroundBuild(1935, 20, 12, [30, 20, 40], [10, 5, 15]) }],
    ['type38_75mm', '三八式75mm野砲', 'artillery', 2, { owner: 'JP', softAttack: 10, hardAttack: 4, coastalAttack: 5, towWeight: 1, note: '日本陸軍の標準師団野砲。馬匹牽引が基本', build: mkGroundBuild(1935, 8, 18, [55, 95, 80], [18, 30, 28]) }],
    ['type94_37mm_at', '九四式37mm速射砲', 'artillery', 1, { owner: 'JP', softAttack: 5, hardAttack: 8, towWeight: 1, note: '歩兵連隊の対戦車砲', build: mkGroundBuild(1936, 10, 15, [50, 85, 70], [15, 28, 22]) }],
    ['type89_150mm', '八九式15cm加農砲', 'artillery', 4, { owner: 'JP', softAttack: 16, hardAttack: 12, coastalAttack: 12, towWeight: 2, note: '重砲兵連隊の長射程加農砲。トラック牽引が望ましい', build: mkGroundBuild(1935, 3, 27, [105, 165, 150], [35, 55, 50]) }],
    ['jp_cavalry', '騎兵連隊装備', 'infantryWeapon', 1, { owner: 'JP', softAttack: 7, defense: 5, speedMul: 1.4, note: '機動偵察と追撃を担う騎兵', build: mkGroundBuild(1935, 6, 18, [45, 60, 60], [15, 20, 20]) }],
    ['cn_82mm_mortar', '82mm迫撃砲', 'artillery', 1, { owner: 'CN', softAttack: 8, defense: 6, towWeight: 0, note: '中華民国軍歩兵の主力迫撃砲' }],
    ['cn_150mm_howitzer', '150mm榴弾砲（ドイツ製sFH18）', 'artillery', 4, { owner: 'CN', softAttack: 17, hardAttack: 8, coastalAttack: 9, towWeight: 2, note: '中央軍精鋭師団の重榴弾砲' }],
    ['cn_37mm_at', '37mm対戦車砲（PaK36）', 'artillery', 1, { owner: 'CN', softAttack: 4, hardAttack: 9, towWeight: 1, note: 'ドイツ製対戦車砲' }],
    ['cn_armored_car', '装甲車（Sd.Kfz.222等）', 'armor', 2, { owner: 'CN', softAttack: 8, hardAttack: 6, armor: 3, fuelUsePerDay: 2, note: '中央軍の偵察装甲車' }],
    ['cn_cavalry', '騎兵師装備', 'infantryWeapon', 1, { owner: 'CN', softAttack: 6, defense: 4, speedMul: 1.35, note: '華北・西北の騎兵部隊' }],
    ['m4_sherman', 'M4中戦車（シャーマン）', 'armor', 5, { owner: 'US', softAttack: 20, hardAttack: 22, armor: 14, fuelUsePerDay: 4, note: '厚い傾斜装甲と75mm砲を備える連合軍主力中戦車' }]
  ];

  const GROUND_WEAPON_TYPES = Object.fromEntries(
    GROUND_WEAPON_ROWS.map(([k, name, category, cargoWeight, extra]) => [k, { name, category, cargoWeight, ...extra }])
  );

  const cloneGroundUnits = (units) => (units || []).map((u) => ({
    ...u,
    equipment: u.equipment ? { ...u.equipment } : {},
    marching: u.marching ? { ...u.marching } : null
  }));

  function startLandMarch(fromBase, toBaseId, unitIds = null, battleState = null) {
    const logistics = global.SolomonLogistics;
    if (!fromBase) return { ok: false, reason: '出発拠点が見つかりません。' };
    const route = (fromBase.landRoutes || []).find((lr) => lr.to === toBaseId);
    if (!route) return { ok: false, reason: `${fromBase.short}から指定拠点への陸路がありません。` };
    const destBase = (battleState?.bases || logistics?.bases || []).find((b) => b.id === toBaseId);
    if (!destBase) return { ok: false, reason: '進撃先の拠点が見つかりません。' };

    const terrain = LAND_TERRAIN_TYPES[route.terrain] || LAND_TERRAIN_TYPES.coastal_track;
    const isFriendlyUnit = (u) => u.owner === fromBase.owner || logistics?.isAlliedFaction?.(u.owner, fromBase.owner);
    const candidates = (fromBase.groundUnits || []).filter((u) => isFriendlyUnit(u) && !u.marching && (!unitIds || unitIds.includes(u.id)));
    if (!candidates.length) return { ok: false, reason: '陸路進撃可能な駐留部隊がありません（すでに移動中か部隊不在）。' };

    const movedNames = [], blockedWeapons = [];
    candidates.forEach((u) => {
      const heavyKeys = Object.entries(u.equipment || {}).filter(([wk, cnt]) => cnt > 0 && GROUND_WEAPON_TYPES[wk]?.needsEmplacement);
      if (heavyKeys.length && !terrain.heavyWeaponAllowed) {
        heavyKeys.forEach(([wk, cnt]) => blockedWeapons.push(`${GROUND_WEAPON_TYPES[wk].name}×${cnt}`));
        return;
      }
      u.marching = { toBaseId: destBase.id, toBaseName: destBase.short, progressNm: 0, totalNm: route.nm || 15, terrain: terrain.key };
      movedNames.push(u.name);
    });
    if (!movedNames.length) return { ok: false, reason: `${terrain.label}のため重要塞砲装備部隊（${blockedWeapons.join('・')}）は陸路移動できません。` };
    return {
      ok: true,
      movedNames,
      destName: destBase.short,
      terrainLabel: terrain.label,
      distNm: route.nm,
      estHours: Math.max(2, Math.round((route.nm || 15) / Math.max(0.25, 1.45 * terrain.speedMul)))
    };
  }

  function transferLandSupply(fromBase, toBaseId, supplyKey, amount, battleState = null) {
    const logistics = global.SolomonLogistics;
    if (!fromBase) return { ok: false, reason: '輸送元拠点が見つかりません。' };
    const route = (fromBase.landRoutes || []).find((lr) => lr.to === toBaseId);
    if (!route) return { ok: false, reason: '隣接する陸路がありません。' };
    const destBase = (battleState?.bases || logistics?.bases || []).find((b) => b.id === toBaseId);
    const sameSide = destBase && (destBase.owner === fromBase.owner || logistics?.isAlliedFaction?.(destBase.owner, fromBase.owner));
    if (!sameSide) return { ok: false, reason: '陸路物資輸送は自軍・同盟軍の隣接拠点間でのみ実施できます。' };

    const terrain = LAND_TERRAIN_TYPES[route.terrain] || LAND_TERRAIN_TYPES.coastal_track, avail = fromBase[supplyKey] || 0;
    const sendAmt = Math.min(avail, Math.max(10, Math.round(amount || 100)));
    if (sendAmt <= 0) return { ok: false, reason: '輸送可能な物資備蓄がありません。' };

    const maxStock = logistics?.getBaseMaxStock ? logistics.getBaseMaxStock(destBase) : {};
    const room = Math.max(0, (maxStock[supplyKey] || 99999) - (destBase[supplyKey] || 0));
    if (room <= 0) return { ok: false, reason: `${destBase.short}の保管庫が満杯です。` };

    const actualSend = Math.min(sendAmt, Math.ceil(room / Math.max(0.2, terrain.supplyEff)));
    const arrivedAmt = Math.min(room, Math.max(1, Math.round(actualSend * terrain.supplyEff)));
    fromBase[supplyKey] = Math.max(0, avail - actualSend);
    destBase[supplyKey] = (destBase[supplyKey] || 0) + arrivedAmt;
    const sLabel = logistics?.SUPPLY_TYPES?.find((t) => t.key === supplyKey)?.label || supplyKey;
    return { ok: true, sLabel, sent: actualSend, arrived: arrivedAmt, terrainLabel: terrain.label, destName: destBase.short };
  }

  function calcGroundForceCombatPower(units, base, isDefender, factions = null) {
    const logistics = global.SolomonLogistics;
    let totalMen = 0, softPwr = 0, hardPwr = 0, armorRating = 0, avgOrg = 0, weightedTechMul = 0;
    units.forEach((u) => {
      const men = u.manpower || 0;
      if (men <= 0) return;
      const org = (u.orgPct ?? 100) / 100;
      const tb = factions?.[u.owner]?.techBonuses || {};
      const uTechMul = isDefender ? (tb.groundDefenseMul || 1.0) : (tb.groundAttackMul || 1.0);
      totalMen += men;
      avgOrg += (u.orgPct ?? 100) * men;
      weightedTechMul += uTechMul * men;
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
    const ammoFactor = isDefender ? ((base.ammo || 0) <= 0 ? 0.35 : (base.ammo || 0) < 60 ? 0.72 : 1.0) : 0.85;
    const foodFactor = isDefender ? ((base.food || 0) <= 0 ? 0.55 : 1.0) : 0.88;
    const defInfo = isDefender && logistics?.summarizeBaseDefense ? logistics.summarizeBaseDefense(base, factions?.[base.owner]) : null;
    const bunkerMul = isDefender ? (1 + ((defInfo?.bunkerBonus || 0) * 1.35)) : 1.0;
    const techMul = weightedTechMul / totalMen;
    return {
      totalMen,
      power: Math.max(1, (softPwr + hardPwr * 0.75 + armorRating * 0.6) * ammoFactor * foodFactor * bunkerMul * techMul),
      armorRating,
      avgOrg: Math.round(avgOrg / totalMen)
    };
  }

  function resolveBaseGroundBattle(base, battleState = null, playerSide = 'JP', timeSpanHours = 3) {
    const logistics = global.SolomonLogistics;
    const ownerLabel = logistics?.ownerLabel || ((s) => s);
    const getAlliance = logistics?.getAllianceKey || ((s) => (['JP', 'IT', 'DE', 'MAN', 'TH'].includes(s) ? 'AXIS' : 'ALLIES'));
    const isAllied = logistics?.isAlliedFaction || ((a, b) => a === b || getAlliance(a) === getAlliance(b));
    const logs = [], combatMarkers = [];
    if (!base || !Array.isArray(base.groundUnits)) return { logs, combatMarkers };

    const activeUnits = base.groundUnits.filter((u) => !u.marching && (u.manpower || 0) > 0);
    const axisUnits = activeUnits.filter((u) => getAlliance(u.owner) === 'AXIS');
    const alliesUnits = activeUnits.filter((u) => getAlliance(u.owner) === 'ALLIES');

    if (base.owner === 'NEUTRAL' && (axisUnits.length > 0 || alliesUnits.length > 0)) {
      const winnerSide = axisUnits.length > 0 ? axisUnits[0].owner : alliesUnits[0].owner;
      logistics?.captureBase?.(base, winnerSide, battleState, logs);
      return { logs, combatMarkers };
    }
    if (!axisUnits.length || !alliesUnits.length) { base.groundBattle = null; return { logs, combatMarkers }; }

    const baseAlliance = getAlliance(base.owner);
    const defUnits = baseAlliance === 'AXIS' ? axisUnits : alliesUnits;
    const attUnits = baseAlliance === 'AXIS' ? alliesUnits : axisUnits;
    const defSide = base.owner !== 'NEUTRAL' ? base.owner : defUnits[0].owner;
    const attSide = attUnits[0].owner;

    const scale = Math.min(8, Math.max(0.5, timeSpanHours / 3)); // 戦略ターン(72h)でも損害が暴走しないよう上限を設ける
    const attStat = calcGroundForceCombatPower(attUnits, base, false, battleState?.factions);
    const defStat = calcGroundForceCombatPower(defUnits, base, true, battleState?.factions);
    const frontPct = Math.max(5, Math.min(95, Math.round((attStat.power / Math.max(1, attStat.power + defStat.power)) * 100)));

    const applyCasualties = (units, enemyPower, ownPower, isDef) => {
      const totalMen = units.reduce((a, u) => a + (u.manpower || 0), 0);
      if (totalMen <= 0) return { lostMen: 0 };
      const rawLoss = Math.min(totalMen * 0.24, Math.max(6, Math.round((enemyPower / Math.max(20, ownPower)) * 28 * scale * (0.8 + rngRandom() * 0.4))));
      const orgLoss = Math.min(18, Math.max(2, Math.round((enemyPower / Math.max(25, ownPower)) * 7 * scale)));
      let lostMen = 0;
      units.forEach((u) => {
        if ((u.manpower || 0) <= 0) return;
        const share = Math.min(u.manpower, Math.max(1, Math.round(rawLoss * (u.manpower / totalMen))));
        u.manpower = Math.max(0, u.manpower - share); u.orgPct = Math.max(5, (u.orgPct ?? 100) - orgLoss); lostMen += share;
        Object.entries(u.equipment || {}).forEach(([wk, cnt]) => { if (cnt > 0 && rngRandom() < 0.08 * scale) u.equipment[wk] = cnt - 1; });
      });
      if (isDef && (base.ammo || 0) > 0) base.ammo = Math.max(0, base.ammo - Math.min(base.ammo, Math.max(4, Math.round(totalMen * 0.008 * scale))));
      return { lostMen };
    };

    const defLoss = applyCasualties(defUnits, attStat.power, defStat.power, true);
    const attLoss = applyCasualties(attUnits, defStat.power, attStat.power, false);
    base.groundUnits = base.groundUnits.filter((u) => (u.manpower || 0) > 0);

    const summarizeGroup = (allianceKey) => {
      const us = base.groundUnits.filter((u) => !u.marching && getAlliance(u.owner) === allianceKey && (u.manpower || 0) > 0);
      const men = us.reduce((a, u) => a + u.manpower, 0);
      return { units: us, men, org: men > 0 ? us.reduce((a, u) => a + (u.orgPct ?? 100) * u.manpower, 0) / men : 0 };
    };
    const remDef = summarizeGroup(baseAlliance === 'AXIS' ? 'AXIS' : 'ALLIES');
    const remAtt = summarizeGroup(baseAlliance === 'AXIS' ? 'ALLIES' : 'AXIS');
    base.groundBattle = { active: true, attackerSide: attSide, defenderSide: defSide, attPct: frontPct, defPct: 100 - frontPct, attMen: remAtt.men, defMen: remDef.men };

    const showLog = isAllied(attSide, playerSide) || isAllied(defSide, playerSide) || (logistics?.isBaseKnownTo ? logistics.isBaseKnownTo(base, playerSide) : true);
    if (showLog) {
      logs.push(`【拠点地上戦・${base.short}】${ownerLabel(attSide)}攻勢隊(${remAtt.men}名) vs ${ownerLabel(defSide)}守備隊(${remDef.men}名) が交戦（戦線優勢度 ${ownerLabel(attSide)}${frontPct}% / 損害: ${ownerLabel(attSide)}-${attLoss.lostMen}名・${ownerLabel(defSide)}-${defLoss.lostMen}名）。`);
      combatMarkers.push({ lat: base.lat, lon: base.lon, label: `地上戦:${base.short}`, kind: 'ground' });
    }

    if (remDef.men <= 0 || (remDef.org <= 14 && remAtt.men > remDef.men * 1.8)) {
      if (remDef.men > 0 && showLog) logs.push(`・${base.short}の${ownerLabel(defSide)}守備隊は組織的抵抗力を喪失し壊走・投降しました！`);
      logistics?.captureBase?.(base, attSide, battleState, logs);
    } else if (remAtt.men <= 0 || (remAtt.org <= 12 && remDef.men > remAtt.men * 2.0)) {
      const baseList = battleState?.bases || logistics?.bases || [];
      const retreatRoute = (base.landRoutes || []).map((lr) => ({ lr, dst: baseList.find((x) => x.id === lr.to && isAllied(x.owner, attSide)) })).find((x) => x.dst);
      if (remAtt.men > 0 && retreatRoute) {
        remAtt.units.forEach((u) => { u.marching = { toBaseId: retreatRoute.dst.id, toBaseName: retreatRoute.dst.short, progressNm: 0, totalNm: retreatRoute.lr.nm || 15, terrain: retreatRoute.lr.terrain || 'coastal_track' }; });
        base.groundBattle = null;
        if (showLog) logs.push(`【攻勢頓挫・陸路後退】${base.short}への攻撃部隊は損耗により攻勢を断念し、${retreatRoute.dst.short}へ後退を開始しました。`);
      } else {
        base.groundUnits = base.groundUnits.filter((u) => !(!u.marching && isAllied(u.owner, attSide)));
        base.groundBattle = null;
        if (showLog) logs.push(`【攻勢頓挫】${base.short}へ突入した${ownerLabel(attSide)}上陸・攻撃部隊は損耗により撃退されました。`);
      }
    }
    return { logs, combatMarkers };
  }

  function processHourlyGroundOperations(battleState) {
    const logistics = global.SolomonLogistics;
    const isAllied = logistics?.isAlliedFaction || ((a, b) => a === b);
    const logs = [], combatMarkers = [];
    if (!battleState) return { logs, combatMarkers };
    const playerSide = battleState.playerSide || 'JP', turn = battleState.currentTurn || 1, baseList = battleState.bases || logistics?.bases || [];

    baseList.forEach((b) => {
      if (!Array.isArray(b.groundUnits)) return;
      const arrivingIds = [];
      b.groundUnits.forEach((u) => {
        if (!u.marching) return;
        const terrain = LAND_TERRAIN_TYPES[u.marching.terrain] || LAND_TERRAIN_TYPES.coastal_track;
        const hasHeavy = Object.entries(u.equipment || {}).some(([wk, cnt]) => cnt > 0 && GROUND_WEAPON_TYPES[wk]?.needsEmplacement);
        const eq = Object.entries(u.equipment || {});
        const towCap = eq.reduce((a, [wk, c]) => a + (GROUND_WEAPON_TYPES[wk]?.towCap || 0) * c, 0);
        const towNeed = eq.reduce((a, [wk, c]) => a + (GROUND_WEAPON_TYPES[wk]?.towWeight || 0) * c, 0);
        const logiMul = Math.max(1, ...eq.filter(([, c]) => c > 0).map(([wk]) => GROUND_WEAPON_TYPES[wk]?.speedMul || 1));
        const towMul = towNeed > towCap ? 0.55 : 1;
        u.marching.progressNm = Number(((u.marching.progressNm || 0) + 1.45 * (hasHeavy ? terrain.heavySpeedMul : terrain.speedMul) * logiMul * towMul).toFixed(2));
        if (terrain.armorAttrition > 0 && u.equipment && rngRandom() < terrain.armorAttrition) {
          const armorKey = Object.keys(u.equipment).find((wk) => (u.equipment[wk] || 0) > 0 && ['armor', 'heavyMachinery'].includes(GROUND_WEAPON_TYPES[wk]?.category));
          if (armorKey) {
            u.equipment[armorKey] -= 1;
            if (isAllied(u.owner, playerSide)) logs.push(`・悪路行軍により${u.name}の${GROUND_WEAPON_TYPES[armorKey].name}1両が故障・落伍しました。`);
          }
        }
        if (u.marching.progressNm >= (u.marching.totalNm || 15)) arrivingIds.push(u.id);
      });

      if (arrivingIds.length) {
        b.groundUnits = b.groundUnits.filter((u) => {
          if (!arrivingIds.includes(u.id)) return true;
          const dst = baseList.find((x) => x.id === u.marching.toBaseId);
          u.marching = null;
          if (!dst) return true;
          (dst.groundUnits = dst.groundUnits || []).push(u);
          if (isAllied(u.owner, playerSide) || isAllied(dst.owner, playerSide)) logs.push(`【陸路到着】${u.name}（${u.manpower}名）が${dst.name}へ到達しました！`);
          if (dst.owner === 'NEUTRAL') logistics?.captureBase?.(dst, u.owner, battleState, logs);
          else if (!isAllied(dst.owner, u.owner)) {
            dst.knownBy = { ...(dst.knownBy || {}), [u.owner]: true };
            dst.groundBattle = { active: true, attackerSide: u.owner, defenderSide: dst.owner, attPct: 50, defPct: 50 };
            if (isAllied(u.owner, playerSide) || isAllied(dst.owner, playerSide)) logs.push(`【拠点突入】${u.name}が${dst.short}の敵防衛線へ接触し地上戦が勃発！`);
            if (u.owner === playerSide && battleState) { (battleState.pendingGroundAlerts = battleState.pendingGroundAlerts || []).push({ baseId: dst.id, baseName: dst.name, unitName: u.name }); }
          }
          return false;
        });
      }
    });

    if (turn % 3 === 0) {
      baseList.forEach((b) => {
        const res = resolveBaseGroundBattle(b, battleState, playerSide, 3);
        logs.push(...res.logs);
        combatMarkers.push(...res.combatMarkers);
      });
    }
    return { logs, combatMarkers };
  }

  // 兵科ごとに分割: 歩兵/砲兵/機甲/対空/後方
  function splitUnitByBranch(base, unitId) {
    const idx = (base.groundUnits||[]).findIndex(u=>u.id===unitId); if (idx<0) return {ok:false,reason:'部隊が見つかりません'};
    const u = base.groundUnits[idx];
    const branches = { infantryWeapon:'歩兵', artillery:'砲兵', coastalArtillery:'沿岸砲兵', armor:'機甲', antiAir:'対空', logistics:'輜重', heavyMachinery:'工兵', landingCraft:'上陸舟艇' };
    const groups = {};
    Object.entries(u.equipment||{}).forEach(([k,c])=>{ const cat = GROUND_WEAPON_TYPES[k]?.category||'infantryWeapon'; (groups[cat]=groups[cat]||{})[k]=c; });
    const cats = Object.keys(groups); if (cats.length<2) return {ok:false,reason:'分割できる兵科が1つしかありません'};
    const totalEq = Object.values(u.equipment||{}).reduce((a,c)=>a+c,0)||1;
    const newUnits = cats.map((cat,i)=>{ const eq = groups[cat]; const share = Object.values(eq).reduce((a,c)=>a+c,0)/totalEq; return { ...u, id: u.id+'_'+cat, name: u.name+' '+(branches[cat]||cat)+'隊', manpower: Math.max(100, Math.round(u.manpower*share)), equipment: eq }; });
    base.groundUnits.splice(idx,1,...newUnits);
    return {ok:true, names:newUnits.map(x=>x.name)};
  }
  global.SolomonGround = { splitUnitByBranch,
    LAND_TERRAIN_TYPES,
    GROUND_WEAPON_ROWS,
    GROUND_WEAPON_TYPES,
    cloneGroundUnits,
    startLandMarch,
    transferLandSupply,
    calcGroundForceCombatPower,
    resolveBaseGroundBattle,
    processHourlyGroundOperations
  };
})(window);