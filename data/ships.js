(function(global) {
  const AIRCRAFT_TYPES = {
    zero_21:  { name: '零戦二一型', short: '零戦', owner: 'JP', category: 'fighter', isStrike: false, isCapFighter: true, canRecon: false, reconFallbackOrder: 11, canTorpedo: false, isSeaplane: false, isLarge: false, speedKt: 180, rangeNm: 550, airCombat: 28, defense: 14, reconPower: 4, reconWidthNm: 14, attackKind: 'bomb', bombPower: 14, penetration: 2, antiShipHit: 0.18,
      traitLabel: '格闘戦優位・超長距離／防弾薄弱', traits: { dogfightBonus: 1.18, fragile: true } },
    val_11:   { name: '九九艦爆一一型', short: '九九艦爆', owner: 'JP', category: 'diveBomber', isStrike: true, isCapFighter: false, canRecon: false, reconFallbackOrder: 1, canTorpedo: false, isSeaplane: false, isLarge: false, speedKt: 160, rangeNm: 420, airCombat: 8, defense: 12, reconPower: 5, reconWidthNm: 16, attackKind: 'bomb', bombPower: 46, penetration: 10, antiShipHit: 0.45,
      traitLabel: '急降下精密爆撃（250kg爆弾・対重装甲やや弱）', traits: { diveAccuracy: 1.14, lightBombVsHeavyArmor: true } },
    kate_12:  { name: '九七艦攻一二型', short: '九七艦攻', owner: 'JP', category: 'torpedoBomber', isStrike: true, isCapFighter: false, canRecon: false, reconFallbackOrder: 2, canTorpedo: true, isSeaplane: false, isLarge: false, speedKt: 150, rangeNm: 480, airCombat: 5, defense: 11, reconPower: 5, reconWidthNm: 16, attackKind: 'torpedo', bombPower: 58, penetration: 13, antiShipHit: 0.38, levelBombPower: 54, levelBombPen: 10, levelBombHit: 0.25,
      traitLabel: '熟練雷撃適正／低速・防弾薄弱', traits: { torpSpecialist: 1.12, fragile: true } },
    seiran_m6a: { name: '晴嵐（M6A1）', short: '晴嵐', owner: 'JP', category: 'diveBomber', isStrike: true, isCapFighter: false, canRecon: false, reconFallbackOrder: 2, canTorpedo: true, isSeaplane: true, isLarge: false, speedKt: 195, rangeNm: 640, airCombat: 11, defense: 13, reconPower: 9, reconWidthNm: 20, attackKind: 'bomb', bombPower: 68, penetration: 15, antiShipHit: 0.46, levelBombPower: 64, levelBombPen: 13, levelBombHit: 0.35,
      traitLabel: '伊400型潜特型専用・800kg爆弾/魚雷搭載の隠密奇襲水上攻撃機', traits: { diveAccuracy: 1.15, torpSpecialist: 1.08, fragile: true } },
    betty_11: { name: '一式陸攻一一型', short: '一式陸攻', owner: 'JP', category: 'levelBomber', isStrike: true, isCapFighter: false, canRecon: false, reconFallbackOrder: 4, canTorpedo: true, isSeaplane: false, isLarge: true, speedKt: 170, rangeNm: 850, airCombat: 6, defense: 9, reconPower: 7, reconWidthNm: 20, attackKind: 'torpedo', bombPower: 60, penetration: 13, antiShipHit: 0.32, levelBombPower: 58, levelBombPen: 11, levelBombHit: 0.22,
      traitLabel: '超長距離雷爆撃／インテグラルタンク防弾欠如', traits: { highFireRisk: true, levelBombShipPenalty: 0.72 } },
    rufe_2:   { name: '二式水上戦闘機', short: '二式水戦', owner: 'JP', category: 'fighter', isStrike: false, isCapFighter: false, canRecon: false, reconFallbackOrder: 13, canTorpedo: false, isSeaplane: true, isLarge: false, speedKt: 160, rangeNm: 380, airCombat: 22, defense: 13, reconPower: 5, reconWidthNm: 15, attackKind: 'bomb', bombPower: 12, penetration: 2, antiShipHit: 0.15,
      traitLabel: '水上機基地運用可・局地防空／フロート抵抗あり', traits: { fragile: true } },
    e14y_glenn: { name: '零式小型水上偵察機', short: '零式小型水偵', owner: 'JP', category: 'recon', isStrike: false, isCapFighter: false, canRecon: true, reconPriority: 7, canTorpedo: false, isSeaplane: true, isLarge: false, speedKt: 105, rangeNm: 460, airCombat: 2, defense: 8, reconPower: 14, reconWidthNm: 20, attackKind: 'bomb', bombPower: 6, penetration: 1, antiShipHit: 0.10,
      traitLabel: '伊号潜水艦格納筒搭載専用・低速だが隠密長距離偵察が可能', traits: { shadowEscapeBonus: 0.85, fragile: true } },
    jake_0:   { name: '零式三座水偵', short: '零式水偵', owner: 'JP', category: 'recon', isStrike: false, isCapFighter: false, canRecon: true, reconPriority: 4, canTorpedo: false, isSeaplane: true, isLarge: false, speedKt: 130, rangeNm: 520, airCombat: 3, defense: 10, reconPower: 16, reconWidthNm: 24, attackKind: 'bomb', bombPower: 10, penetration: 1, antiShipHit: 0.12,
      traitLabel: '3座電信員搭乗・高精度索敵＆触接離脱適正', traits: { shadowEscapeBonus: 0.72 } },
    alf_94:   { name: '九四式水上偵察機', short: '九四水偵', owner: 'JP', category: 'recon', isStrike: false, isCapFighter: false, canRecon: true, reconPriority: 6, canTorpedo: false, isSeaplane: true, isLarge: false, speedKt: 110, rangeNm: 400, airCombat: 2, defense: 9, reconPower: 13, reconWidthNm: 20, attackKind: 'bomb', bombPower: 8, penetration: 1, antiShipHit: 0.10,
      traitLabel: '低速復葉機・軽巡搭載可／薄暮視認減衰小', traits: { twilightReconBonus: 1.18 } },
    mavis_97: { name: '九七式飛行艇', short: '九七大艇', owner: 'JP', category: 'recon', isStrike: false, isCapFighter: false, canRecon: true, reconPriority: 2, canTorpedo: false, isSeaplane: true, isLarge: true, speedKt: 120, rangeNm: 1100, airCombat: 4, defense: 12, reconPower: 20, reconWidthNm: 32, attackKind: 'bomb', bombPower: 24, penetration: 4, antiShipHit: 0.14,
      traitLabel: '超長距離洋上哨戒／低速・防弾未装備', traits: { fragile: true } },
    emily_2:  { name: '二式飛行艇一一型', short: '二式大艇', owner: 'JP', category: 'recon', isStrike: false, isCapFighter: false, canRecon: true, reconPriority: 1, canTorpedo: false, isSeaplane: true, isLarge: true, speedKt: 155, rangeNm: 1350, airCombat: 11, defense: 20, reconPower: 22, reconWidthNm: 34, attackKind: 'bomb', bombPower: 28, penetration: 5, antiShipHit: 0.16,
      traitLabel: '世界最高峰の大型飛行艇・20mm旋回機銃多数＆防弾装備', traits: { heavyGunner: true, rugged: true } },
    f4f_4:    { name: 'F4F-4 ワイルドキャット', short: 'F4F', owner: 'US', category: 'fighter', isStrike: false, isCapFighter: true, canRecon: false, reconFallbackOrder: 12, canTorpedo: false, isSeaplane: false, isLarge: false, speedKt: 175, rangeNm: 420, airCombat: 27, defense: 18, reconPower: 4, reconWidthNm: 14, attackKind: 'bomb', bombPower: 12, penetration: 2, antiShipHit: 0.16,
      traitLabel: '重武装6挺・頑丈な機体と防弾タンク（サッチウィーブ）', traits: { rugged: true } },
    p400:     { name: 'P-400 エアラコブラ', short: 'P-400', owner: 'US', category: 'fighter', isStrike: false, isCapFighter: true, canRecon: false, reconFallbackOrder: 10, canTorpedo: false, isSeaplane: false, isLarge: false, speedKt: 185, rangeNm: 360, airCombat: 20, defense: 16, reconPower: 4, reconWidthNm: 14, attackKind: 'bomb', bombPower: 18, penetration: 3, antiShipHit: 0.20,
      traitLabel: '高高度空戦苦手／20mm機関砲による低空掃射・哨戒適正', traits: { strafeBonus: 1.25 } },
    sbd_3:    { name: 'SBD-3 ドーントレス', short: 'SBD', owner: 'US', category: 'diveBomber', isStrike: true, isCapFighter: false, canRecon: false, reconFallbackOrder: 1, canTorpedo: false, isSeaplane: false, isLarge: false, speedKt: 160, rangeNm: 480, airCombat: 10, defense: 16, reconPower: 7, reconWidthNm: 18, attackKind: 'bomb', bombPower: 62, penetration: 15, antiShipHit: 0.47,
      traitLabel: '1000lb爆弾の急降下大威力＋後部連装機銃による高い自衛力', traits: { diveAccuracy: 1.12, heavyGunner: true, rugged: true } },
    tbf_1:    { name: 'TBF-1 アベンジャー', short: 'TBF', owner: 'US', category: 'torpedoBomber', isStrike: true, isCapFighter: false, canRecon: false, reconFallbackOrder: 3, canTorpedo: true, isSeaplane: false, isLarge: false, speedKt: 155, rangeNm: 520, airCombat: 7, defense: 16, reconPower: 6, reconWidthNm: 16, attackKind: 'torpedo', bombPower: 52, penetration: 11, antiShipHit: 0.24, levelBombPower: 52, levelBombPen: 11, levelBombHit: 0.26,
      traitLabel: '重装甲・防御銃座装備／初期Mk13魚雷の投下制約あり', traits: { rugged: true, heavyGunner: true } },
    b17_e:    { name: 'B-17E フライングフォートレス', short: 'B-17E', owner: 'US', category: 'levelBomber', isStrike: true, isCapFighter: false, canRecon: false, reconFallbackOrder: 5, canTorpedo: false, isSeaplane: false, isLarge: true, speedKt: 185, rangeNm: 950, airCombat: 14, defense: 26, reconPower: 9, reconWidthNm: 22, attackKind: 'bomb', bombPower: 48, penetration: 11, antiShipHit: 0.13,
      traitLabel: '重防御要塞・迎撃耐性極高／高高度水平爆撃のため対艦命中低', traits: { rugged: true, heavyGunner: true, levelBombShipPenalty: 0.55 } },
    os2u_3:   { name: 'OS2U キングフィッシャー', short: 'OS2U', owner: 'US', category: 'recon', isStrike: false, isCapFighter: false, canRecon: true, reconPriority: 5, canTorpedo: false, isSeaplane: true, isLarge: false, speedKt: 115, rangeNm: 360, airCombat: 2, defense: 10, reconPower: 14, reconWidthNm: 22, attackKind: 'bomb', bombPower: 8, penetration: 1, antiShipHit: 0.10,
      traitLabel: '艦載カタパルト観測機・低速短距離', traits: {} },
    pby_5:    { name: 'PBY-5 カタリナ', short: 'PBY', owner: 'US', category: 'recon', isStrike: false, isCapFighter: false, canRecon: true, reconPriority: 3, canTorpedo: false, isSeaplane: true, isLarge: true, speedKt: 110, rangeNm: 1050, airCombat: 3, defense: 13, reconPower: 19, reconWidthNm: 32, attackKind: 'bomb', bombPower: 22, penetration: 4, antiShipHit: 0.12,
      traitLabel: '超長距離哨戒飛行艇・夜間/薄暮レーダー哨戒適正', traits: { nightReconBonus: 1.35 } }
  };

  const TORPEDO_PROFILES = {
    JP: { defaultKey: 'type91_mod2', variants: {
      type91_mod2: { key: 'type91_mod2', name: '九一式航空魚雷 改二', short: '九一式改二', powerMul: 1.00, penMul: 1.00, hitMul: 1.08, rangeMul: 0.92, speedMul: 0.94, detail: '枠板付・浅深度発射可（信頼性・雷速ともに世界最高水準）' },
      type91_mod3: { key: 'type91_mod3', name: '九一式航空魚雷 改三', short: '九一式改三', powerMul: 1.15, penMul: 1.10, hitMul: 1.12, rangeMul: 0.90, speedMul: 0.93, detail: '炸薬増量・強雷速化型（大型艦への破壊力向上）' },
      type91_mod7: { key: 'type91_mod7', name: '九一式航空魚雷 改七', short: '九一式改七', powerMul: 1.32, penMul: 1.25, hitMul: 1.15, rangeMul: 0.88, speedMul: 0.92, detail: '420kg大型炸薬・高速高高度投下対応型' }
    }},
    US: { defaultKey: 'mk13_early', variants: {
      mk13_early:    { key: 'mk13_early', name: 'Mk13航空魚雷（初期型）', short: 'Mk13初期型', powerMul: 0.92, penMul: 0.95, hitMul: 0.68, rangeMul: 0.91, speedMul: 0.93, detail: '投下速度/高度制限が厳しく不発・深度暴走が多発（要改良）' },
      mk13_improved: { key: 'mk13_improved', name: 'Mk13航空魚雷（安定尾翼改良型）', short: 'Mk13改良型', powerMul: 1.05, penMul: 1.05, hitMul: 1.05, rangeMul: 0.91, speedMul: 0.94, detail: '木製安定尾翼・頭部長帽装着により高速投下と命中率が劇的改善' },
      mk13_late:     { key: 'mk13_late', name: 'Mk13航空魚雷（後期型）', short: 'Mk13後期型', powerMul: 1.18, penMul: 1.15, hitMul: 1.14, rangeMul: 0.90, speedMul: 0.94, detail: '信頼性・雷速を極限まで高めた完成型' }
    }}
  };

  const BOMB_PROFILES = {
    JP: {
      ap: { key: 'ap', label: '徹甲爆弾(AP)', detail: '80番5号／25番徹甲（高貫通・戦艦/重巡向け／重量増で脚やや短縮）', powerMul: 0.92, penMul: 1.45, hitMul: 0.90, fireBonus: -0.08, rangeMul: 0.95, speedMul: 0.97 },
      gp: { key: 'gp', label: '通常爆弾(GP)', detail: '80番通常／25番通常（高威力・空母/軽艦艇/基地向け／標準搭載）', powerMul: 1.15, penMul: 0.65, hitMul: 1.05, fireBonus: 0.18, rangeMul: 1.00, speedMul: 1.00 }
    },
    US: {
      ap: { key: 'ap', label: '徹甲爆弾(AP)', detail: '1000lb/500lb AP（高貫通・戦艦/重巡向け／重量増で脚やや短縮）', powerMul: 0.94, penMul: 1.40, hitMul: 0.92, fireBonus: -0.06, rangeMul: 0.95, speedMul: 0.97 },
      gp: { key: 'gp', label: '通常爆弾(GP)', detail: '1000lb/500lb GP（高威力・空母/軽艦艇/基地向け／標準搭載）', powerMul: 1.15, penMul: 0.68, hitMul: 1.05, fireBonus: 0.16, rangeMul: 1.00, speedMul: 1.00 }
    }
  };

  const getActiveTorpedoSpec = (owner = 'JP', fState = null) => {
    const g = TORPEDO_PROFILES[owner] || TORPEDO_PROFILES.JP;
    return g.variants[fState?.torpedoKey || fState?.techBonuses?.torpedoKey || g.defaultKey] || g.variants[g.defaultKey];
  };

  const isStrikeAircraft = (k) => Boolean(AIRCRAFT_TYPES[k]?.isStrike ?? ['diveBomber', 'torpedoBomber', 'levelBomber'].includes(AIRCRAFT_TYPES[k]?.category));
  const isTorpedoCapable = (k) => Boolean(AIRCRAFT_TYPES[k]?.canTorpedo);
  const isDedicatedRecon = (k) => Boolean(AIRCRAFT_TYPES[k]?.canRecon ?? (AIRCRAFT_TYPES[k]?.category === 'recon'));
  const isCapFighter = (k) => Boolean(AIRCRAFT_TYPES[k]?.isCapFighter ?? (AIRCRAFT_TYPES[k]?.category === 'fighter' && !AIRCRAFT_TYPES[k]?.isSeaplane));
  const isEscortFighter = (k) => AIRCRAFT_TYPES[k]?.category === 'fighter';
  const hasStrikeAircraft = (airMap) => Object.entries(airMap || {}).some(([k, v]) => v > 0 && isStrikeAircraft(k));
  const getReconKeys = (ded) => Object.keys(AIRCRAFT_TYPES).filter((k) => ded ? isDedicatedRecon(k) : !isDedicatedRecon(k)).sort((a, b) => (AIRCRAFT_TYPES[a][ded ? 'reconPriority' : 'reconFallbackOrder'] || 99) - (AIRCRAFT_TYPES[b][ded ? 'reconPriority' : 'reconFallbackOrder'] || 99));

  function getOrdnanceFlightModifiers(aircraftKey, owner, torpedoMode, bombType, fState = null) {
    const sp = AIRCRAFT_TYPES[aircraftKey];
    if (!sp) return { rangeMul: 1.0, speedMul: 1.0, aaVulnMul: 1.0 };
    if (sp.canTorpedo && torpedoMode === 'torpedo') {
      const t = getActiveTorpedoSpec(owner, fState);
      return { rangeMul: t.rangeMul || 0.92, speedMul: t.speedMul || 0.94, aaVulnMul: 1.12 };
    }
    if (isStrikeAircraft(aircraftKey)) {
      const b = BOMB_PROFILES[owner]?.[bombType || 'gp'] || BOMB_PROFILES.JP.gp;
      return { rangeMul: b.rangeMul || 1.0, speedMul: b.speedMul || 1.0, aaVulnMul: 0.96 };
    }
    return { rangeMul: 1.0, speedMul: 1.0, aaVulnMul: 1.0 };
  }

  const INITIAL_SHIP_AIR = {
    shokaku_cv: { zero_21: 27, val_11: 27, kate_12: 18 }, ryujo_cv: { zero_21: 24, kate_12: 9 },
    kongo_bb: { jake_0: 3 }, nagato_bb: { jake_0: 3 }, takao_ca: { jake_0: 3 }, myoko_ca: { jake_0: 3 }, mogami_ca: { jake_0: 3 },
    tone_ca: { jake_0: 5 }, chokai_ca: { jake_0: 3 }, aoba_ca: { jake_0: 2 }, furutaka_ca: { jake_0: 2 }, nagara_cl: { alf_94: 1 }, sendai_cl: { alf_94: 1 },
    i400_ss: { seiran_m6a: 3 },
    lexington_cv: { f4f_4: 29, sbd_3: 36, tbf_1: 15 }, yorktown_cv: { f4f_4: 28, sbd_3: 36, tbf_1: 14 }, wasp_cv: { f4f_4: 29, sbd_3: 36, tbf_1: 12 },
    nc_bb: { os2u_3: 3 }, neworleans_ca: { os2u_3: 4 }, portland_ca: { os2u_3: 4 }, pensacola_ca: { os2u_3: 4 }
  };

  const INITIAL_BASE_AIR = {
    rabaul: { zero_21: 36, betty_11: 48, emily_2: 3, mavis_97: 6 }, buin_shortland: { rufe_2: 6, jake_0: 10 }, santa_isabel: { jake_0: 4 },
    tulagi: { pby_5: 8 }, guadalcanal: { f4f_4: 19, p400: 14, sbd_3: 12 }, espiritu_santo: { b17_e: 18, pby_5: 12, f4f_4: 12 }
  };

  let flightSeq = 1;
  const sumSquadrons = (sq) => Object.values(sq || {}).reduce((a, b) => a + b, 0);
  const vulnFactor = (tr) => tr?.highFireRisk ? 1.36 : tr?.fragile ? 1.15 : tr?.rugged ? 0.76 : 1.0;

  function initAirMap(obj, table, key) {
    if (!obj) return;
    if (!obj.airUnits) {
      obj.airUnits = {};
      Object.entries(table[key] || {}).forEach(([k, cnt]) => { if (cnt > 0) obj.airUnits[k] = cnt; });
    }
    if (!obj.ordnanceState) obj.ordnanceState = { mode: 'torpedo', rearmTurnsLeft: 0 };
  }
  const initShipAirUnits = (sh) => initAirMap(sh, INITIAL_SHIP_AIR, sh?.classKey);
  const initBaseAirUnits = (b) => initAirMap(b, INITIAL_BASE_AIR, b?.id);

  function ensureUnitOrdnance(sourceType, unit) {
    if (!unit) return { mode: 'torpedo', rearmTurnsLeft: 0, capRatio: 0.5 };
    if (sourceType === 'base') initBaseAirUnits(unit);
    else if (!unit.ordnanceState) unit.ordnanceState = { mode: 'torpedo', rearmTurnsLeft: 0 };
    if (typeof unit.ordnanceState.capRatio !== 'number') unit.ordnanceState.capRatio = unit.owner === 'US' ? 0.6 : 0.5;
    return unit.ordnanceState;
  }

  function getCapAndEscortAllocation(sourceType, unit) {
    const ord = ensureUnitOrdnance(sourceType, unit), ready = getReadyAirMap(sourceType, unit, false);
    const totalFighters = Object.keys(ready).filter((k) => (ready[k] || 0) > 0 && isEscortFighter(k)).reduce((a, k) => a + ready[k], 0);
    const capRatio = Math.max(0, Math.min(1, ord.capRatio)), capReserved = Math.round(totalFighters * capRatio);
    return { capRatio, capPct: Math.round(capRatio * 100), escortPct: Math.round((1 - capRatio) * 100), totalFighters, capReserved, escortAvail: Math.max(0, totalFighters - capReserved) };
  }

  const hasTorpedoCapableAircraft = (sourceType, unit) => Object.entries(getReadyAirMap(sourceType, unit, true)).some(([k, v]) => v > 0 && isTorpedoCapable(k));

  function startOrdnanceConversion(sourceType, unit) {
    const ord = ensureUnitOrdnance(sourceType, unit);
    if (!hasTorpedoCapableAircraft(sourceType, unit)) return { ok: false, reason: '雷爆転換の対象機（艦攻・陸攻・晴嵐）が配備されていません。' };
    if (ord.rearmTurnsLeft > 0) return { ok: false, reason: '現在すでに兵装転換作業中です（次ターン完了）。' };
    if (sourceType === 'base') {
      if ((unit.ammo || 0) < 15) return { ok: false, reason: '基地の弾薬備蓄が不足しているため兵装転換できません（必要弾薬15）。' };
      unit.ammo = Math.max(0, unit.ammo - 15);
    } else if ((unit.ammoPct ?? 100) < 10) return { ok: false, reason: '艦隊の弾薬残量が不足しているため兵装転換できません。' };
    ord.mode = ord.mode === 'torpedo' ? 'bomb' : 'torpedo';
    ord.rearmTurnsLeft = 1;
    return { ok: true, nextMode: ord.mode, label: ord.mode === 'torpedo' ? '雷装（航空魚雷）' : '爆装（大型爆弾）' };
  }

  function advanceOrdnanceConversionTurn(fleets, bases, playerSide = 'JP') {
    const logs = [];
    [...(fleets || []), ...(bases || [])].forEach((u) => {
      if (u?.ordnanceState?.rearmTurnsLeft > 0 && --u.ordnanceState.rearmTurnsLeft === 0 && u.owner === playerSide) {
        logs.push(`【兵装転換完了】${u.short}の攻撃機（艦攻・陸攻・晴嵐）が「${u.ordnanceState.mode === 'torpedo' ? '雷装（航空魚雷）' : '爆装（大型爆弾）'}」への転換を完了しました。`);
      }
    });
    return logs;
  }

  function getReadyAirMap(sourceType, unit, includeRearming = false) {
    const out = {};
    if (!unit) return out;
    const isRearming = !includeRearming && ensureUnitOrdnance(sourceType, unit).rearmTurnsLeft > 0;
    if (sourceType === 'base') {
      initBaseAirUnits(unit);
      const rwDmg = unit.airType === 'airfield' ? (unit.runwayDamage || 0) : 0;
      if (rwDmg >= 80) return out;
      const mul = ((unit.food ?? 100) <= 0 ? 0.5 : 1.0) * (rwDmg >= 50 ? 0.5 : 1.0);
      Object.entries(unit.airUnits || {}).forEach(([k, v]) => {
        if (v > 0 && !(rwDmg >= 50 && AIRCRAFT_TYPES[k]?.isLarge) && !(isRearming && isTorpedoCapable(k))) out[k] = mul < 1.0 ? Math.max(1, Math.floor(v * mul)) : v;
      });
      return out;
    }
    const shipApi = global.SolomonShips;
    (unit.ships || []).forEach((sh) => {
      if (sh.sunk) return;
      initShipAirUnits(sh);
      if (shipApi && !shipApi.getShipEffectiveStats(sh).canOperateAircraft) return;
      Object.entries(sh.airUnits || {}).forEach(([k, v]) => { if (v > 0 && !(isRearming && isTorpedoCapable(k))) out[k] = (out[k] || 0) + v; });
    });
    return out;
  }

  function pickPlanesFromPool(readyMap, poolKeys, count) {
    const temp = { ...readyMap }, picked = [];
    for (let i = 0; i < count; i++) {
      const k = poolKeys.find((key) => (temp[key] || 0) > 0);
      if (!k) break;
      picked.push(k); temp[k] -= 1;
    }
    return picked;
  }

  function getReconCapability(sourceType, unit, desiredLines = 3) {
    const ready = getReadyAirMap(sourceType, unit, false), dedKeys = getReconKeys(true), fbKeys = getReconKeys(false);
    const dedicatedPlanes = dedKeys.reduce((a, k) => a + (ready[k] || 0), 0), fallbackPlanes = fbKeys.reduce((a, k) => a + (ready[k] || 0), 0);
    const useDedicated = dedicatedPlanes > 0, availablePlanes = useDedicated ? dedicatedPlanes : fallbackPlanes, maxLines = Math.min(5, availablePlanes);
    const picked = pickPlanesFromPool(ready, useDedicated ? dedKeys : fbKeys, Math.max(1, Math.min(maxLines, desiredLines || 1)));
    return {
      maxLines, dedicatedPlanes, fallbackPlanes, useDedicated, availablePlanes,
      primaryKey: picked[0] || null, primarySpec: picked[0] ? AIRCRAFT_TYPES[picked[0]] : null,
      maxRangeNm: picked.length ? Math.min(...picked.map((k) => AIRCRAFT_TYPES[k]?.rangeNm || 380)) : 380,
      reconWidthNm: picked.length ? Math.min(...picked.map((k) => AIRCRAFT_TYPES[k]?.reconWidthNm || 18)) : 18
    };
  }

  function buildStrikeWavePreview(sourceType, unit, strikeOrdnance = null, factions = null) {
    const ord = ensureUnitOrdnance(sourceType, unit), ready = getReadyAirMap(sourceType, unit, false), sq = {};
    const shipApi = global.SolomonShips;
    const rawCap = sourceType === 'fleet'
      ? Math.round((unit.ships || []).filter((sh) => !sh.sunk).reduce((a, sh) => a + (shipApi?.getShipEffectiveStats(sh).canOperateAircraft ? (shipApi.SHIP_CLASSES[sh.classKey]?.airCap || 0) : 0), 0) * 0.34)
      : (unit.airbaseLv || 1) * 6;
    const maxStrikeCap = sourceType === 'fleet'
      ? (unit.type === 'SS' ? Math.max(3, rawCap) : Math.max(12, Math.min(48, rawCap)))
      : Math.max(12, Math.min(30, rawCap));

    const allocateGroup = (pred, capLimit) => {
      let total = 0;
      const keys = Object.keys(ready).filter((k) => (ready[k] || 0) > 0 && pred(k)).sort((a, b) => ready[a] - ready[b]);
      keys.forEach((k, idx) => {
        const t = Math.min(ready[k], Math.ceil((capLimit - total) / (keys.length - idx)));
        if (t > 0) { sq[k] = (sq[k] || 0) + t; total += t; }
      });
      return total;
    };

    const strikeCount = allocateGroup(isStrikeAircraft, maxStrikeCap);
    const fCount = strikeCount > 0 ? allocateGroup(isEscortFighter, Math.min(24, getCapAndEscortAllocation(sourceType, unit).escortAvail)) : 0;
    const bombType = strikeOrdnance?.bombType === 'ap' ? 'ap' : 'gp', torpedoMode = ord.mode === 'torpedo' ? 'torpedo' : 'bomb';
    const fState = factions?.[unit.owner] || null, keys = Object.keys(sq);
    const minSpeed = keys.length ? Math.min(...keys.map((k) => Math.round((AIRCRAFT_TYPES[k]?.speedKt || 140) * getOrdnanceFlightModifiers(k, unit.owner, torpedoMode, bombType, fState).speedMul))) : 0;
    const minRange = keys.length ? Math.min(...keys.map((k) => Math.round((AIRCRAFT_TYPES[k]?.rangeNm || 380) * getOrdnanceFlightModifiers(k, unit.owner, torpedoMode, bombType, fState).rangeMul))) : 0;
    return { sq, strikeCount, fCount, bombType, torpedoMode, fState, minSpeed, minRange };
  }

  function getStrikeCapability(sourceType, unit, strikeOrdnance = null, factions = null) {
    if (!unit) return { canStrike: false, maxRangeNm: 0, speedKt: 0, totalPlanes: 0, strikeCount: 0, escortCount: 0, summary: '' };
    const wave = buildStrikeWavePreview(sourceType, unit, strikeOrdnance, factions);
    return {
      canStrike: wave.strikeCount > 0,
      maxRangeNm: wave.minRange,
      speedKt: wave.minSpeed,
      totalPlanes: sumSquadrons(wave.sq),
      strikeCount: wave.strikeCount,
      escortCount: wave.fCount,
      summary: wave.strikeCount > 0 ? formatAirSummary(wave.sq) : ''
    };
  }

  const formatAirSummary = (airMap) => { const e = Object.entries(airMap || {}).filter(([, c]) => c > 0); return e.length ? e.map(([k, c]) => `${AIRCRAFT_TYPES[k]?.short || k}${c}`).join('・') : '稼働機なし'; };
  const activeAirKeys = (fl) => Object.keys(fl?.squadrons || {}).filter((k) => fl.squadrons[k] > 0);
  const getFlightReconPower = (fl) => { const ks = activeAirKeys(fl); return ks.length ? Math.max(...ks.map((k) => AIRCRAFT_TYPES[k]?.reconPower || 4)) : 4; };
  const getFlightReconWidthNm = (fl, phase = 'day') => {
    const ks = activeAirKeys(fl), baseW = ks.length ? Math.max(...ks.map((k) => AIRCRAFT_TYPES[k]?.reconWidthNm || 18)) : 18;
    const traitMul = ks.length ? Math.max(...ks.map((k) => { const tr = AIRCRAFT_TYPES[k]?.traits || {}; return phase === 'night' ? (tr.nightReconBonus || 1.0) : phase === 'twilight' ? (tr.twilightReconBonus || tr.nightReconBonus || 1.0) : 1.0; })) : 1.0;
    return Math.max(8, Math.round(baseW * (phase === 'night' ? 0.35 : phase === 'twilight' ? 0.70 : 1.0) * traitMul));
  };

  function formatStrikeOrdnanceLabel(squadrons, owner, torpedoMode, bombType, fState = null) {
    const keys = activeAirKeys({ squadrons }), bombSpec = BOMB_PROFILES[owner]?.[bombType || 'gp'] || BOMB_PROFILES.JP.gp;
    if (keys.some(isTorpedoCapable) && torpedoMode === 'torpedo') {
      const torpSpec = getActiveTorpedoSpec(owner, fState);
      return keys.some((k) => isStrikeAircraft(k) && !isTorpedoCapable(k)) ? `${torpSpec.short}＋${bombSpec.label}` : torpSpec.name;
    }
    return bombSpec.label;
  }

  function consumeAirFromSource(sourceType, unit, reqMap) {
    if (sourceType === 'base') {
      initBaseAirUnits(unit);
      Object.entries(reqMap).forEach(([k, need]) => { unit.airUnits[k] = Math.max(0, (unit.airUnits[k] || 0) - need); });
      return;
    }
    const shipApi = global.SolomonShips;
    Object.entries(reqMap).forEach(([k, need]) => {
      let rem = need;
      (unit.ships || []).forEach((sh) => {
        if (rem <= 0 || sh.sunk || (shipApi && !shipApi.getShipEffectiveStats(sh).canOperateAircraft)) return;
        initShipAirUnits(sh);
        const take = Math.min(sh.airUnits[k] || 0, rem);
        if (take > 0) { sh.airUnits[k] -= take; rem -= take; }
      });
    });
  }

  function returnAirToSource(sourceType, unit, squadrons) {
    if (!unit) return false;
    if (sourceType === 'base') {
      if ((unit.airbaseLv || 0) <= 0 || (unit.airType === 'airfield' && (unit.runwayDamage || 0) >= 80)) return false;
      initBaseAirUnits(unit);
      Object.entries(squadrons || {}).forEach(([k, cnt]) => { if (cnt > 0) { unit.airUnits[k] = (unit.airUnits[k] || 0) + cnt; squadrons[k] = 0; } });
      return true;
    }
    const shipApi = global.SolomonShips;
    if (unit.type === 'SS' && unit.subDepth !== 'surface') return false;
    const activeShips = (unit.ships || []).filter((sh) => !sh.sunk && (!shipApi || shipApi.getShipEffectiveStats(sh).canOperateAircraft));
    if (!activeShips.length) return false;
    const cvList = activeShips.filter((sh) => shipApi?.SHIP_CLASSES[sh.classKey]?.role === 'CV');
    const seaList = activeShips.filter((sh) => ['BB', 'CA', 'CL', 'SS'].includes(shipApi?.SHIP_CLASSES[sh.classKey]?.role));
    let allLanded = true;
    Object.entries(squadrons || {}).forEach(([k, cnt]) => {
      if (cnt <= 0) return;
      const destList = AIRCRAFT_TYPES[k]?.isSeaplane ? seaList : cvList;
      if (!destList.length) { allLanded = false; return; }
      let rem = cnt;
      destList.forEach((sh, idx) => { initShipAirUnits(sh); const share = idx === destList.length - 1 ? rem : Math.ceil(rem / (destList.length - idx)); sh.airUnits[k] = (sh.airUnits[k] || 0) + share; rem -= share; });
      squadrons[k] = 0;
    });
    return allLanded;
  }

  function computeReconSectorLines(originLat, originLon, bearingDeg, rangeNm, spreadDeg, lineCount) {
    const logistics = global.SolomonLogistics;
    if (!logistics?.calcDestinationPoint) return [];
    const n = Math.max(1, Math.min(5, Math.floor(lineCount || 1))), spread = Math.max(0, Math.min(180, Number(spreadDeg) || 0));
    const center = ((Number(bearingDeg) % 360) + 360) % 360, dist = Math.max(40, Number(rangeNm) || 250), stepDeg = n > 1 ? spread / (n - 1) : 0;
    return Array.from({ length: n }, (_, i) => {
      const deg = (center + (n === 1 ? 0 : (-spread * 0.5 + stepDeg * i)) + 360) % 360;
      const turnPt = logistics.calcDestinationPoint(originLat, originLon, deg, dist);
      const crossPt = logistics.calcDestinationPoint(turnPt[0], turnPt[1], (deg + (i < n - 1 ? 90 : -90) + 360) % 360, n > 1 ? Math.min(35, Math.round(dist * ((stepDeg * Math.PI) / 180) * 0.32)) : 20);
      return { lineIndex: i + 1, bearingDeg: Math.round(deg), turnLat: turnPt[0], turnLon: turnPt[1], crossLat: crossPt[0], crossLon: crossPt[1] };
    });
  }

  function validateLaunchSource(sourceType, sourceUnit, phase) {
    if (!sourceUnit) return '発進元ユニットが見つかりません。';
    if (phase === 'night') return '夜間のため航空機を発進できません。';
    if (sourceType === 'fleet' && sourceUnit.type === 'SS' && sourceUnit.subDepth !== 'surface') {
      return `${sourceUnit.short}は潜航中のため搭載機を発進できません（先に「水上航行」へ浮上してください）。`;
    }
    if (sourceType === 'fleet' && sourceUnit.radioSilence !== false) return `${sourceUnit.short}は「無線封止中」のため発進できません（先に無線封止を解除してください）。`;
    if (sourceType === 'base') {
      const airSpec = global.SolomonLogistics?.getBaseAirSpec(sourceUnit);
      if (!airSpec?.canLaunch || (sourceUnit.airbaseLv || 0) <= 0) return `${sourceUnit.short}からは航空機を発進できません。`;
      if (sourceUnit.airType === 'airfield' && (sourceUnit.runwayDamage || 0) >= 80) return `${sourceUnit.short}は滑走路大破（被害${sourceUnit.runwayDamage}%）のため発進不能です。`;
    }
    return null;
  }

  function launchReconSector(sourceType, sourceUnit, params, phase = 'day') {
    const err = validateLaunchSource(sourceType, sourceUnit, phase);
    if (err) return { ok: false, reason: err };
    const cap = getReconCapability(sourceType, sourceUnit, params?.lineCount || 3);
    if (cap.maxLines <= 0) return { ok: false, reason: '発進可能な偵察機がありません。' };

    const reqLines = Math.max(1, Math.min(cap.maxLines, Math.floor(params?.lineCount || 3)));
    if (sourceType === 'base' && (sourceUnit.fuel || 0) < reqLines * 6) return { ok: false, reason: `${sourceUnit.short}の燃料が不足しています（必要燃料${reqLines * 6}）。` };

    const picked = pickPlanesFromPool(getReadyAirMap(sourceType, sourceUnit, false), getReconKeys(cap.useDedicated), reqLines);
    if (!picked.length) return { ok: false, reason: '発進可能な偵察機がありません。' };

    const actualLines = picked.length, minRange = Math.min(...picked.map((k) => AIRCRAFT_TYPES[k]?.rangeNm || 380));
    const rangeNm = Math.max(40, Math.min(minRange, Math.round(params?.rangeNm || 250)));
    const bearingDeg = ((Number(params?.bearingDeg) % 360) + 360) % 360, spreadDeg = actualLines === 1 ? 0 : Math.max(10, Math.min(180, Number(params?.spreadDeg) || 60));
    const sectorLines = computeReconSectorLines(sourceUnit.lat, sourceUnit.lon, bearingDeg, rangeNm, spreadDeg, actualLines);
    const totalConsume = {};
    picked.forEach((k) => { totalConsume[k] = (totalConsume[k] || 0) + 1; });
    consumeAirFromSource(sourceType, sourceUnit, totalConsume);
    if (sourceType === 'base') sourceUnit.fuel = Math.max(0, (sourceUnit.fuel || 0) - actualLines * 6);

    const flights = sectorLines.map((ln, idx) => {
      const k = picked[idx], sp = AIRCRAFT_TYPES[k];
      return {
        id: `air_${flightSeq++}`, name: `${sourceUnit.short}索敵${ln.lineIndex}番線`, shortName: `${sourceUnit.short}索敵${ln.lineIndex}`,
        owner: sourceUnit.owner, mission: 'recon', status: 'outbound', shadowTurns: 0, lineIndex: ln.lineIndex, totalLines: actualLines, sectorBearingDeg: ln.bearingDeg,
        originType: sourceType, originId: sourceUnit.id, prevLat: sourceUnit.lat, prevLon: sourceUnit.lon, lat: sourceUnit.lat, lon: sourceUnit.lon,
        targetLat: ln.turnLat, targetLon: ln.turnLon, crossLat: ln.crossLat, crossLon: ln.crossLon, targetFleetId: null, targetBaseId: null, targetShort: '',
        speedKt: sp?.speedKt || 130, maxRangeNm: sp?.rangeNm || 450, flownNm: 0, squadrons: { [k]: 1 }, knownBy: { JP: sourceUnit.owner === 'JP', US: sourceUnit.owner === 'US' }
      };
    });
    return { ok: true, flights, actualLines, bearingDeg: Math.round(bearingDeg), spreadDeg: Math.round(spreadDeg), rangeNm, summary: formatAirSummary(totalConsume) };
  }

  function launchAirMission(sourceType, sourceUnit, mission, targetLat, targetLon, targetFleetId = null, phase = 'day', sectorParams = null, strikeOrdnance = null, factions = null, targetShort = '', targetBaseId = null) {
    if (mission === 'recon') {
      const l = global.SolomonLogistics;
      return launchReconSector(sourceType, sourceUnit, {
        bearingDeg: sectorParams?.bearingDeg ?? (l ? l.calcBearingDeg(sourceUnit.lat, sourceUnit.lon, targetLat, targetLon) : 90),
        rangeNm: sectorParams?.rangeNm ?? (l ? l.calcNauticalMiles(sourceUnit.lat, sourceUnit.lon, targetLat, targetLon) : 250),
        spreadDeg: sectorParams?.spreadDeg ?? 60, lineCount: sectorParams?.lineCount ?? 3
      }, phase);
    }
    const err = validateLaunchSource(sourceType, sourceUnit, phase);
    if (err) return { ok: false, reason: err };

    const ord = ensureUnitOrdnance(sourceType, sourceUnit);
    const wave = buildStrikeWavePreview(sourceType, sourceUnit, strikeOrdnance, factions);
    const { sq, strikeCount, fCount, bombType, torpedoMode, fState, minSpeed, minRange } = wave;
    if (!strikeCount) return { ok: false, reason: ord.rearmTurnsLeft > 0 ? '艦攻・陸攻が兵装転換作業中のため発進可能な攻撃機がありません。' : '発進可能な攻撃機（艦爆・艦攻・陸攻・重爆・晴嵐）がありません。' };

    const dist = global.SolomonLogistics?.calcNauticalMiles(sourceUnit.lat, sourceUnit.lon, targetLat, targetLon) || 0;
    if (dist > minRange) return { ok: false, reason: `目標まで${Math.round(dist)}nmあり、現兵装の行動半径(${minRange}nm)を超えています。` };

    const fuelCost = Math.max(10, Math.round(sumSquadrons(sq) * 3.5)), ammoCost = Math.max(12, Math.round(strikeCount * 4 + fCount));
    if (sourceType === 'base') {
      if ((sourceUnit.fuel || 0) < fuelCost) return { ok: false, reason: `${sourceUnit.short}の燃料不足（必要燃料${fuelCost} / 現在${sourceUnit.fuel}）。` };
      if ((sourceUnit.ammo || 0) < ammoCost) return { ok: false, reason: `${sourceUnit.short}の弾薬不足（必要弾薬${ammoCost} / 現在${sourceUnit.ammo}）。` };
      sourceUnit.fuel = Math.max(0, sourceUnit.fuel - fuelCost); sourceUnit.ammo = Math.max(0, sourceUnit.ammo - ammoCost);
    } else if ((sourceUnit.ammoPct ?? 100) < 15) return { ok: false, reason: `${sourceUnit.short}の航空弾薬が欠乏しています（泊地補給が必要）。` };
    else sourceUnit.ammoPct = Math.max(0, (sourceUnit.ammoPct ?? 100) - Math.min(18, Math.round(strikeCount * 0.6)));

    consumeAirFromSource(sourceType, sourceUnit, sq);
    const baseStrikeMode = strikeOrdnance?.baseTargetMode === 'troops' ? 'troops' : 'airfield';
    const flight = {
      id: `air_${flightSeq++}`, name: `${sourceUnit.short}攻撃隊`, shortName: `${sourceUnit.short}攻撃`,
      owner: sourceUnit.owner, mission: 'strike', status: 'outbound', shadowTurns: 0, originType: sourceType, originId: sourceUnit.id,
      prevLat: sourceUnit.lat, prevLon: sourceUnit.lon, lat: sourceUnit.lat, lon: sourceUnit.lon,
      targetLat, targetLon, targetFleetId, targetBaseId, baseStrikeMode, targetShort: targetShort || '', speedKt: minSpeed, maxRangeNm: minRange, flownNm: 0, squadrons: sq,
      torpedoMode, bombType, knownBy: { JP: sourceUnit.owner === 'JP', US: sourceUnit.owner === 'US' }
    };
    return { ok: true, flight, flights: [flight], totalPlanes: sumSquadrons(sq), summary: `${formatAirSummary(sq)} [${formatStrikeOrdnanceLabel(sq, sourceUnit.owner, torpedoMode, bombType, fState)}]` };
  }

  function resolveBaseAirStrike(flight, targetBase, originUnit, phase = 'day', factions = null, intelCatalog = null) {
    const logs = [], logistics = global.SolomonLogistics;
    if (!targetBase || targetBase.owner === flight.owner) return [`${flight.name}が目標地点へ到達しましたが、攻撃対象の敵拠点が存在しません。`];

    const attFact = factions?.[flight.owner] || null, defFact = factions?.[targetBase.owner] || null;
    const defSpec = logistics?.summarizeBaseDefense ? logistics.summarizeBaseDefense(targetBase, defFact) : { aaPower: 20, bunkerBonus: 0, radarRangeNm: 0 };
    const bearing = logistics?.bearingToCompass ? logistics.bearingToCompass(logistics.calcBearingDeg(targetBase.lat, targetBase.lon, originUnit ? originUnit.lat : flight.lat, originUnit ? originUnit.lon : flight.lon)) : '不明';
    const hasAirFac = (targetBase.airType === 'airfield' || targetBase.airType === 'seaplane') && (targetBase.airbaseLv || 0) > 0;
    const mode = (flight.baseStrikeMode === 'troops' || !hasAirFac) ? 'troops' : 'airfield';

    logs.push(`【拠点空襲発生・${mode === 'airfield' ? '飛行場・駐機集中' : '港湾・守備陣地制圧'}】${bearing}方向より${flight.name}（${formatAirSummary(flight.squadrons)}）が${targetBase.name}上空へ突入！`);
    activeAirKeys(flight).forEach((k) => logistics?.recordCatalogIntel?.(intelCatalog, targetBase.owner, 'aircraft', k, 2, `${targetBase.short}防空戦時の目撃報告により飛来機種を確認`));

    // 拠点直掩戦闘機（CAP）による迎撃
    const capReady = getReadyAirMap('base', targetBase, false), targetOrd = ensureUnitOrdnance('base', targetBase);
    const capFighters = Object.keys(capReady).filter((k) => (capReady[k] || 0) > 0 && isEscortFighter(k));
    const rawCapAvail = capFighters.reduce((a, k) => a + capReady[k], 0);
    const capCount = Math.min(24, Math.round(rawCapAvail * Math.max(0, Math.min(1, targetOrd.capRatio))));
    if (capCount > 0 && phase !== 'night') {
      capFighters.forEach((k) => logistics?.recordCatalogIntel?.(intelCatalog, flight.owner, 'aircraft', k, 2, `${targetBase.short}上空で迎撃戦闘機として交戦を確認`));
      const radarBonus = (defSpec.radarRangeNm || 0) >= 50 ? 1.26 : (defSpec.radarRangeNm || 0) > 0 ? 1.12 : 1.0;
      const escortPower = Object.entries(flight.squadrons).reduce((a, [k, c]) => {
        const sp = AIRCRAFT_TYPES[k];
        if (!sp || c <= 0) return a;
        return a + (isEscortFighter(k) ? c * sp.airCombat * (sp.traits?.dogfightBonus || 1.0) : c * sp.airCombat * 0.45 * (sp.traits?.heavyGunner ? 1.45 : 1.0));
      }, 0);
      const capSkillBonus = capFighters.reduce((m, k) => Math.max(m, AIRCRAFT_TYPES[k]?.traits?.dogfightBonus || 1.0), 1.0);
      const capPower = capCount * 26 * capSkillBonus * radarBonus;
      const attRate = Math.min(0.46, (capPower / Math.max(80, capPower + escortPower)) * 0.42);
      const capToughness = capFighters.some((k) => AIRCRAFT_TYPES[k]?.traits?.rugged) ? 0.78 : 1.0;
      const capLoss = Math.min(capCount, Math.floor((escortPower / Math.max(100, capPower + escortPower)) * capCount * 0.44 * capToughness));

      let lostTotal = 0;
      Object.keys(flight.squadrons).forEach((k) => {
        const cur = flight.squadrons[k] || 0;
        if (cur <= 0) return;
        const loss = Math.min(cur, Math.round(cur * attRate * vulnFactor(AIRCRAFT_TYPES[k]?.traits) * (0.7 + Math.random() * 0.6)));
        flight.squadrons[k] = cur - loss; lostTotal += loss;
        if (loss >= 2) logistics?.recordCatalogIntel?.(intelCatalog, targetBase.owner, 'aircraft', k, 3, '防空空戦での撃墜戦果により機体防御・弱点を解明');
      });
      if (capLoss > 0 && capFighters.length > 0) {
        const lossMap = {};
        let remLoss = capLoss;
        capFighters.forEach((k) => {
          const avail = capReady[k] || 0;
          const share = Math.min(avail, remLoss, Math.round(capLoss * (avail / Math.max(1, rawCapAvail))));
          if (share > 0) { lossMap[k] = share; remLoss -= share; }
        });
        for (const k of capFighters) {
          if (remLoss <= 0) break;
          const add = Math.min(Math.max(0, (capReady[k] || 0) - (lossMap[k] || 0)), remLoss);
          if (add > 0) { lossMap[k] = (lossMap[k] || 0) + add; remLoss -= add; }
        }
        consumeAirFromSource('base', targetBase, lossMap);
      }
      logs.push(`・${(defSpec.radarRangeNm || 0) >= 35 ? '防空電探警戒下の' : ''}${targetBase.short}直掩戦闘機（${capCount}機）が迎撃！攻撃隊${lostTotal}機撃墜・直掩機${capLoss}機喪失。`);
    }

    // 拠点対空砲火・高射砲陣地による迎撃
    const baseAa = defSpec.aaPower || 15;
    let aaShotDown = 0;
    Object.keys(flight.squadrons).forEach((k) => {
      const cur = flight.squadrons[k] || 0, sp = AIRCRAFT_TYPES[k], tr = sp?.traits || {};
      if (cur <= 0 || (isEscortFighter(k) && !tr.strafeBonus)) return;
      const loss = Math.min(cur, Math.round(cur * Math.min(0.42, (baseAa / 340) * Math.max(0.45, 16 / Math.max(8, sp?.defense || 12)) * vulnFactor(tr)) * (0.6 + Math.random() * 0.8)));
      flight.squadrons[k] = cur - loss; aaShotDown += loss;
    });
    if (aaShotDown > 0) {
      targetBase.ammo = Math.max(0, (targetBase.ammo || 0) - Math.min(targetBase.ammo || 0, Math.max(4, aaShotDown * 3)));
      logs.push(`・${targetBase.short}の対空砲火により攻撃隊${aaShotDown}機を撃墜！`);
      (targetBase.groundUnits || []).forEach((u) => {
        Object.entries(u.equipment || {}).forEach(([wk, cnt]) => {
          if (cnt > 0 && logistics?.GROUND_WEAPON_TYPES?.[wk]?.category === 'antiAir') {
            logistics?.recordCatalogIntel?.(intelCatalog, flight.owner, 'weapons', wk, 2, `${targetBase.short}空襲時の対空弾幕を受け高射火器を確認`);
          }
        });
      });
    }

    // 残存攻撃機による対地爆撃・機銃掃射の総打撃力算出
    const bombSpec = BOMB_PROFILES[flight.owner]?.[flight.bombType || 'gp'] || BOMB_PROFILES.JP.gp;
    let totalBombPower = 0, strafePower = 0;
    Object.entries(flight.squadrons).forEach(([k, cnt]) => {
      const sp = AIRCRAFT_TYPES[k], tr = sp?.traits || {};
      if (cnt <= 0 || !sp) return;
      if (isEscortFighter(k)) {
        if (tr.strafeBonus) strafePower += cnt * sp.bombPower * tr.strafeBonus * 0.65;
        return;
      }
      const rawPow = sp.levelBombPower ?? sp.bombPower;
      const hitAcc = sp.category === 'diveBomber' ? 1.15 : sp.category === 'levelBomber' ? 0.95 : 0.90;
      totalBombPower += cnt * rawPow * (bombSpec.powerMul || 1.0) * hitAcc * (0.82 + Math.random() * 0.36);
    });

    const totalGroundStrike = totalBombPower + strafePower;
    if (totalGroundStrike <= 0) {
      logs.push(`・${flight.name}は迎撃により有効な爆撃を実施できず離脱しました。`);
      return logs;
    }

    const afMul = mode === 'airfield' ? 1.0 : 0.25;
    const troopMul = mode === 'troops' ? 1.55 : 0.45;
    const bunkerMit = 1 - Math.min(0.60, (defSpec.bunkerBonus || 0) * 0.80);

    if (targetBase.airType === 'airfield' && (targetBase.airbaseLv || 0) > 0) {
      const rwAdd = Math.min(55, Math.max(1, Math.round((totalBombPower / 24) * bunkerMit * afMul)));
      targetBase.runwayDamage = Math.min(100, (targetBase.runwayDamage || 0) + rwAdd);
      logs.push(`・爆弾が滑走路・誘導路へ着弾し、${targetBase.short}の滑走路被害+${rwAdd}%（累計被害: ${targetBase.runwayDamage}%）。`);
    } else if (targetBase.airType === 'seaplane' && (targetBase.airbaseLv || 0) > 0) {
      logs.push(`・${targetBase.short}は水上機基地のため滑走路破壊は無効（水上機係留施設・桟橋へ着弾）。`);
    }

    let destroyedPlanes = 0;
    const destroyedDetail = [];
    if (targetBase.airUnits) {
      const killProb = Math.min(0.45, (totalGroundStrike / 1350) * (1 - (defSpec.bunkerBonus || 0)) * (mode === 'airfield' ? 1.15 : 0.45));
      Object.entries(targetBase.airUnits).forEach(([k, cnt]) => {
        let lost = 0;
        for (let i = 0; i < cnt; i++) if (Math.random() < killProb) lost++;
        if (lost > 0) {
          targetBase.airUnits[k] = Math.max(0, cnt - lost); destroyedPlanes += lost;
          destroyedDetail.push(`${AIRCRAFT_TYPES[k]?.short || k}${lost}機`);
          logistics?.recordCatalogIntel?.(intelCatalog, flight.owner, 'aircraft', k, 2, `${targetBase.short}空襲時の地上炎上撃破報告により駐留機種を確認`);
        }
      });
    }
    if (destroyedPlanes > 0) logs.push(`・駐機場への爆撃・機銃掃射により敵駐機${destroyedPlanes}機（${destroyedDetail.join('・')}）を地上撃破！`);

    let totalCas = 0, destroyedEq = 0;
    if (Array.isArray(targetBase.groundUnits) && targetBase.groundUnits.length > 0) {
      const casRate = Math.min(0.28, (totalGroundStrike / 3200) * troopMul * bunkerMit);
      const orgDrop = Math.min(24, Math.max(2, Math.round((totalGroundStrike / 65) * troopMul * bunkerMit)));
      const weaponTypes = logistics?.GROUND_WEAPON_TYPES || {};
      targetBase.groundUnits.forEach((u) => {
        if ((u.manpower || 0) <= 0) return;
        const lostMen = Math.min(u.manpower, Math.max(1, Math.round(u.manpower * casRate * (0.75 + Math.random() * 0.5))));
        u.manpower = Math.max(0, u.manpower - lostMen);
        u.orgPct = Math.max(10, (u.orgPct ?? 100) - orgDrop);
        totalCas += lostMen;
        if (u.equipment) {
          Object.entries(u.equipment).forEach(([wk, cnt]) => {
            if (cnt <= 0 || !['coastalArtillery', 'antiAir', 'infantryWeapon', 'artillery'].includes(weaponTypes[wk]?.category)) return;
            let lostW = 0;
            for (let i = 0; i < cnt; i++) if (Math.random() < casRate * 1.1) lostW++;
            if (lostW > 0) { u.equipment[wk] = Math.max(0, cnt - lostW); destroyedEq += lostW; }
          });
        }
      });
      targetBase.groundUnits = targetBase.groundUnits.filter((u) => (u.manpower || 0) > 0);
    }
    if (totalCas > 0) {
      logs.push(`・地上施設・陣地への爆撃により守備部隊へ計${totalCas}名の損害（士気低下${destroyedEq > 0 ? `・火砲/機銃${destroyedEq}門破損` : ''}）。`);
    }

    const [burnFuel, burnAmmo, burnFood] = [0.32, 0.26, 0.20].map((r, i) => {
      const k = ['fuel', 'ammo', 'food'][i], v = Math.min(targetBase[k] || 0, Math.round(totalBombPower * r * bunkerMit));
      targetBase[k] = Math.max(0, (targetBase[k] || 0) - v); return v;
    });
    if (burnFuel + burnAmmo + burnFood > 0) logs.push(`・集積所・燃料タンクが被弾炎上（燃料-${burnFuel}・弾薬-${burnAmmo}・糧食-${burnFood}）。`);
    if (sumSquadrons(flight.squadrons) > 0) logs.push(`・爆撃終了後、攻撃隊の残存機は${bearing}方向へ離脱しました。`);
    return logs;
  }

  function resolveAirStrike(flight, targetFleet, originUnit, phase = 'day', factions = null, intelCatalog = null) {
    const logs = [], shipApi = global.SolomonShips, logistics = global.SolomonLogistics;
    const targetShips = (targetFleet?.ships || []).filter((sh) => !sh.sunk);
    if (!targetShips.length) return [`${flight.name}が目標海域に到達しましたが、敵艦隊はすでに存在しません。`];

    const attFact = factions?.[flight.owner] || null, defFact = factions?.[targetFleet.owner] || null;
    const bombSpec = BOMB_PROFILES[flight.owner]?.[flight.bombType || 'gp'] || BOMB_PROFILES.JP.gp;
    const torpSpec = getActiveTorpedoSpec(flight.owner, attFact);
    const ordLabel = formatStrikeOrdnanceLabel(flight.squadrons, flight.owner, flight.torpedoMode, flight.bombType, attFact);
    const fleetRearming = (targetFleet?.ordnanceState?.rearmTurnsLeft || 0) > 0;
    const form = shipApi?.getFormationSpec ? shipApi.getFormationSpec(targetFleet.formation, defFact?.doctrine) : { name: '複縦陣', capMul: 1.0, evasionMul: 1.0 };
    const bearing = logistics?.bearingToCompass ? logistics.bearingToCompass(logistics.calcBearingDeg(targetFleet.lat, targetFleet.lon, originUnit ? originUnit.lat : flight.lat, originUnit ? originUnit.lon : flight.lon)) : '不明';
    logs.push(`【空襲発生】${bearing}方向より${flight.name}（${formatAirSummary(flight.squadrons)} / ${ordLabel}）が${targetFleet.name}（${form.name}）へ突入！`);

    activeAirKeys(flight).forEach((k) => logistics?.recordCatalogIntel?.(intelCatalog, targetFleet.owner, 'aircraft', k, 2, '空襲迎撃時の目撃報告により飛来機種・兵装を確認'));
    targetShips.forEach((sh) => logistics?.recordCatalogIntel?.(intelCatalog, flight.owner, 'ships', sh.classKey, 2, '攻撃隊の突入時報告により艦型・対空陣形を確認'));

    const capReady = getReadyAirMap('fleet', targetFleet, false), targetOrd = ensureUnitOrdnance('fleet', targetFleet);
    const capFighters = Object.keys(capReady).filter((k) => (capReady[k] || 0) > 0 && isCapFighter(k));
    const rawCapAvail = capFighters.reduce((a, k) => a + capReady[k], 0);
    const capCount = Math.min(24, Math.round(rawCapAvail * Math.max(0, Math.min(1, targetOrd.capRatio))));
    if (capCount > 0 && phase !== 'night') {
      capFighters.forEach((k) => logistics?.recordCatalogIntel?.(intelCatalog, flight.owner, 'aircraft', k, 2, '攻撃隊への直衛迎撃機として交戦を確認'));
      const airRadarNm = shipApi ? (shipApi.summarizeFleetShips(targetFleet, defFact).maxAirRadarNm || 0) : 0;
      const radarBonus = airRadarNm >= 50 ? 1.28 : airRadarNm > 0 ? 1.12 : 1.0;
      const escortPower = Object.entries(flight.squadrons).reduce((a, [k, c]) => {
        const sp = AIRCRAFT_TYPES[k];
        if (!sp || c <= 0) return a;
        return a + (isEscortFighter(k) ? c * sp.airCombat * (sp.traits?.dogfightBonus || 1.0) : c * sp.airCombat * 0.45 * (sp.traits?.heavyGunner ? 1.45 : 1.0));
      }, 0);
      const capSkillBonus = capFighters.reduce((m, k) => Math.max(m, AIRCRAFT_TYPES[k]?.traits?.dogfightBonus || 1.0), 1.0);
      const capPower = capCount * 26 * capSkillBonus * radarBonus * (form.capMul || 1.0);
      const attRate = Math.min(0.48, (capPower / Math.max(80, capPower + escortPower)) * 0.44);
      const capToughness = capFighters.some((k) => AIRCRAFT_TYPES[k]?.traits?.rugged) ? 0.78 : 1.0;
      const capLoss = Math.min(capCount, Math.floor((escortPower / Math.max(100, capPower + escortPower)) * capCount * 0.45 * capToughness));

      let lostTotal = 0;
      Object.keys(flight.squadrons).forEach((k) => {
        const cur = flight.squadrons[k] || 0;
        if (cur <= 0) return;
        const loss = Math.min(cur, Math.round(cur * attRate * vulnFactor(AIRCRAFT_TYPES[k]?.traits) * (0.7 + Math.random() * 0.6)));
        flight.squadrons[k] = cur - loss; lostTotal += loss;
        if (loss >= 2) logistics?.recordCatalogIntel?.(intelCatalog, targetFleet.owner, 'aircraft', k, 3, '空戦での撃墜戦果により防弾性能・機体特性を解明');
      });

      if (capLoss > 0 && capFighters.length > 0) {
        const lossMap = {};
        let remLoss = capLoss;
        capFighters.forEach((k) => {
          const avail = capReady[k] || 0;
          const share = Math.min(avail, remLoss, Math.round(capLoss * (avail / Math.max(1, rawCapAvail))));
          if (share > 0) { lossMap[k] = share; remLoss -= share; }
        });
        for (const k of capFighters) {
          if (remLoss <= 0) break;
          const add = Math.min(Math.max(0, (capReady[k] || 0) - (lossMap[k] || 0)), remLoss);
          if (add > 0) { lossMap[k] = (lossMap[k] || 0) + add; remLoss -= add; }
        }
        Object.entries(lossMap).forEach(([k, lost]) => {
          if (lost >= 2) logistics?.recordCatalogIntel?.(intelCatalog, flight.owner, 'aircraft', k, 3, '護衛隊との空戦戦果により敵直衛戦闘機の空戦特性を解明');
        });
        consumeAirFromSource('fleet', targetFleet, lossMap);
      }
      logs.push(`・${airRadarNm >= 50 ? '対空電探警戒下の' : ''}直衛戦闘機（${capCount}機）が迎撃！攻撃隊${lostTotal}機撃墜・直衛機${capLoss}機喪失。`);
    }

    const totalAa = shipApi ? shipApi.summarizeFleetShips(targetFleet, defFact).totalAa || 30 : 40;
    let aaShotDown = 0;
    Object.keys(flight.squadrons).forEach((k) => {
      const cur = flight.squadrons[k] || 0, sp = AIRCRAFT_TYPES[k], tr = sp?.traits || {};
      if (cur <= 0 || (isEscortFighter(k) && !tr.strafeBonus)) return;
      const ordMod = getOrdnanceFlightModifiers(k, flight.owner, flight.torpedoMode, flight.bombType, attFact);
      const loss = Math.min(cur, Math.round(cur * Math.min(0.45, (totalAa / 380) * Math.max(0.45, 16 / Math.max(8, sp?.defense || 12)) * vulnFactor(tr) * ordMod.aaVulnMul) * (0.6 + Math.random() * 0.8)));
      flight.squadrons[k] = cur - loss; aaShotDown += loss;
      if (loss >= 2) logistics?.recordCatalogIntel?.(intelCatalog, targetFleet.owner, 'aircraft', k, 3, '艦隊対空砲火での撃墜戦果から防御・炎上耐性を解明');
    });
    if (aaShotDown > 0) {
      targetFleet.ammoPct = Math.max(0, (targetFleet.ammoPct ?? 100) - Math.min(8, Math.ceil(aaShotDown * 0.8)));
      logs.push(`・${targetFleet.short}（${form.name}）の対空砲火により攻撃隊${aaShotDown}機を撃墜！`);
    }

    const weightedTargets = [], strafeTargets = [];
    targetShips.forEach((sh) => {
      const role = shipApi?.SHIP_CLASSES[sh.classKey]?.role || 'DD';
      const w = role === 'CV' ? 6 : role === 'BB' ? 4 : role === 'CA' || role === 'TP' ? 3 : 1;
      const sw = ['TP', 'PB', 'APD', 'DD', 'SS'].includes(role) ? 5 : role === 'CL' || role === 'CV' ? 3 : 1;
      for (let i = 0; i < w; i++) weightedTargets.push(sh);
      for (let i = 0; i < sw; i++) strafeTargets.push(sh);
    });

    const hitDivisor = Math.max(0.75, (form.evasionMul || 1.0) * (targetFleet.zigzag ? 1.12 : 1.0));
    let totalHits = 0, totalStrafeHits = 0, tpHits = 0;
    Object.entries(flight.squadrons).forEach(([k, cnt]) => {
      const sp = AIRCRAFT_TYPES[k], tr = sp?.traits || {};
      const isStrafe = isEscortFighter(k) && Boolean(tr.strafeBonus);
      if (cnt <= 0 || !sp || (isEscortFighter(k) && !isStrafe)) return;

      if (isStrafe) {
        let unitStrafeHits = 0;
        for (let i = 0; i < cnt; i++) {
          if (Math.random() < (sp.antiShipHit * tr.strafeBonus) / hitDivisor) {
            unitStrafeHits++; totalStrafeHits++;
            const victim = strafeTargets[Math.floor(Math.random() * strafeTargets.length)];
            if (victim && !victim.sunk && shipApi?.applyHitToShip) shipApi.applyHitToShip(victim, { kind: 'shell', penetration: sp.penetration, power: sp.bombPower, fireBonus: 0.06 }).forEach((m) => logs.push(m));
          }
        }
        if (unitStrafeHits > 0) {
          logs.push(`・${sp.short}隊が低空から機関砲による機銃掃射を実施（${unitStrafeHits}機が有効掃射）！`);
          logistics?.recordCatalogIntel?.(intelCatalog, targetFleet.owner, 'aircraft', k, 3, '大口径機銃による低空掃射攻撃を確認');
        }
        return;
      }

      const useTorp = sp.canTorpedo && flight.torpedoMode === 'torpedo', kind = useTorp ? 'torpedo' : 'bomb';
      const baseHit = useTorp ? (sp.antiShipHit * torpSpec.hitMul * (tr.torpSpecialist || 1.0)) : ((sp.levelBombHit ?? sp.antiShipHit) * bombSpec.hitMul * (tr.diveAccuracy || 1.0) * (tr.levelBombShipPenalty || 1.0));
      const basePow = useTorp ? Math.round(sp.bombPower * torpSpec.powerMul) : Math.round((sp.levelBombPower ?? sp.bombPower) * bombSpec.powerMul);
      const basePen = useTorp ? Math.max(1, Math.round(sp.penetration * torpSpec.penMul)) : Math.max(1, Math.round((sp.levelBombPen ?? sp.penetration) * bombSpec.penMul));

      for (let i = 0; i < cnt; i++) {
        if (Math.random() < (baseHit / hitDivisor)) {
          totalHits++;
          const victim = weightedTargets[Math.floor(Math.random() * weightedTargets.length)];
          if (victim && !victim.sunk && shipApi?.applyHitToShip) {
            const victimRole = shipApi.SHIP_CLASSES[victim.classKey]?.role;
            if (victimRole === 'TP') tpHits++;
            const effPen = (!useTorp && tr.lightBombVsHeavyArmor && (victimRole === 'BB' || victimRole === 'CA')) ? Math.max(1, Math.round(basePen * 0.78)) : basePen;
            const victimHasTorpPlanes = victimRole === 'CV' && Object.entries(victim.airUnits || {}).some(([tk, tv]) => tv > 0 && isTorpedoCapable(tk));
            shipApi.applyHitToShip(victim, { kind, penetration: effPen, power: basePow, fireBonus: useTorp ? 0 : bombSpec.fireBonus, isRearming: fleetRearming && victimHasTorpPlanes }).forEach((m) => logs.push(m));
            if (victim.sunk) logistics?.recordCatalogIntel?.(intelCatalog, flight.owner, 'ships', victim.classKey, 3, '航空攻撃による撃沈戦果を通じ防空・装甲弱点を解明');
          }
        }
      }
    });

    if (tpHits > 0) shipApi?.applyConvoyCargoLoss?.(targetFleet, tpHits * 0.16, logs);
    if (!totalHits && !totalStrafeHits) logs.push(`・${flight.name}の攻撃はすべて回避され有効弾なし。`);
    if (sumSquadrons(flight.squadrons) > 0) logs.push(`・攻撃終了後、敵編隊の残存機は${bearing}方向へ退避しました。`);
    return logs;
  }

  function processAirFlightsTurn(airFlights, fleets, bases, phase = 'day', playerSide = 'JP', factions = null, intelCatalog = null, turn = 1) {
    const logistics = global.SolomonLogistics, shipApi = global.SolomonShips, logs = [], remaining = [], combatMarkers = [];
    const findRescueBase = (fl, extraNm = 0) => (bases || [])
      .filter((b) => b.owner === fl.owner && (b.airbaseLv || 0) > 0 && ['airfield', 'seaplane', 'emergency'].includes(b.airType) && !(b.airType === 'airfield' && (b.runwayDamage || 0) >= 80))
      .map((b) => ({ base: b, d: logistics.calcNauticalMiles(fl.lat, fl.lon, b.lat, b.lon) }))
      .filter((x) => x.d <= (logistics.getBaseAirSpec(x.base)?.rangeNm || 60) + extraNm)
      .sort((a, b) => a.d - b.d)[0]?.base;

    const tryStartShadowing = (fl, origin, radiusNm, msg) => {
      if (phase === 'night') return false;
      const target = (fleets || []).filter((f) => f.owner !== fl.owner && f.type !== 'SS' && (f.ships || []).some((s) => !s.sunk))
        .map((f) => ({ f, d: logistics.calcNauticalMiles(fl.lat, fl.lon, f.lat, f.lon) })).filter((x) => x.d <= radiusNm).sort((a, b) => a.d - b.d)[0]?.f;
      const retDist = origin ? logistics.calcNauticalMiles(fl.lat, fl.lon, origin.lat, origin.lon) : 120;
      if (!target || fl.flownNm + retDist + fl.speedKt * 0.7 > (fl.maxRangeNm || 400) * 2.15) return false;
      fl.status = 'shadowing'; fl.targetFleetId = target.id; fl.targetShort = target.short; fl.lat = target.lat; fl.lon = target.lon;
      activeAirKeys(fl).forEach((k) => logistics?.recordCatalogIntel?.(intelCatalog, target.owner, 'aircraft', k, 2, '艦隊上空での触接追尾時に機種を確認'));
      if (fl.owner === playerSide) logs.push(msg);
      return true;
    };

    const checkAirAswPatrol = (fl) => {
      if (phase === 'night') return;
      const keys = activeAirKeys(fl);
      const canAswDrop = keys.some((k) => ['recon', 'diveBomber', 'torpedoBomber'].includes(AIRCRAFT_TYPES[k]?.category));
      if (!canAswDrop) return;

      (fleets || []).filter((f) => f.owner !== fl.owner && f.type === 'SS' && (f.ships || []).some((s) => !s.sunk)).forEach((subF) => {
        if (subF.subDepth === 'deep') return;
        const d = logistics.calcPointToSegmentNm(subF.lat, subF.lon, fl.prevLat, fl.prevLon, fl.lat, fl.lon);
        if (d > 16) return;
        const aliveSubs = (subF.ships || []).filter((s) => !s.sunk);
        const subSh = aliveSubs[Math.floor(Math.random() * aliveSubs.length)];
        const stealthDiv = Math.max(0.85, shipApi?.SHIP_CLASSES[subSh?.classKey]?.stealthBonus || 1.0);
        const spotProb = (subF.subDepth === 'surface' ? 0.78 : 0.42) / stealthDiv;
        if (Math.random() > spotProb) return;

        logistics?.registerFleetSighting?.(fl.owner, subF, fl.shortName || fl.name, d, 18, 'flight', turn, phase, false, false, false, intelCatalog);
        if (subSh) logistics?.recordCatalogIntel?.(intelCatalog, fl.owner, 'ships', subSh.classKey, 2, `${fl.shortName || fl.name}による対潜哨戒発見で艦型を確認`);

        if (!fl.aswAttackedIds) fl.aswAttackedIds = [];
        if (fl.aswAttackedIds.includes(subF.id)) return;
        fl.aswAttackedIds.push(subF.id);

        const isPlayerSide = fl.owner === playerSide || subF.owner === playerSide;
        if (isPlayerSide) logs.push(`【対潜哨戒攻撃】${fl.shortName || fl.name}が${subF.subDepth === 'surface' ? '浮上航行中' : '潜望鏡深度'}の${subF.short}を発見し対潜爆弾を投下！`);

        if (subSh && Math.random() < (subF.subDepth === 'surface' ? 0.46 : 0.30) / stealthDiv) {
          const hitLogs = shipApi?.applyHitToShip ? shipApi.applyHitToShip(subSh, { kind: 'depthCharge', penetration: 10, power: 34 }) : [];
          if (isPlayerSide) {
            hitLogs.forEach((m) => logs.push(m));
            combatMarkers.push({ lat: subF.lat, lon: subF.lon, label: `対潜爆撃:${subF.short}`, kind: 'asw' });
          }
          if (subSh.sunk) logistics?.recordCatalogIntel?.(intelCatalog, fl.owner, 'ships', subSh.classKey, 3, '対潜哨戒機による爆撃撃沈で敵潜の弱点を解明');
        } else if (isPlayerSide) {
          logs.push(`・対潜爆弾は至近で水柱を上げ、${subF.short}は急速深々度潜航へ退避！`);
        }

        if ((subF.ships || []).some((s) => !s.sunk)) {
          subF.suppressedTurns = Math.max(subF.suppressedTurns || 0, 2);
          if ((subF.batteryPct ?? 100) > 10) {
            subF.subDepth = 'deep';
            subF.batteryPct = Math.max(0, (subF.batteryPct ?? 100) - 6);
          }
        }
      });
    };

    (airFlights || []).forEach((fl) => {
      if (sumSquadrons(fl.squadrons) <= 0) { if (fl.owner === playerSide) logs.push(`【未帰還】${fl.name}は全機未帰還となりました。`); return; }
      fl.prevLat = fl.lat; fl.prevLon = fl.lon;
      const isPlayer = fl.owner === playerSide;
      const origin = fl.originType === 'fleet'
        ? (fleets || []).find((f) => f.id === fl.originId && (f.ships || []).some((s) => !s.sunk))
        : (bases || []).find((b) => b.id === fl.originId && b.owner === fl.owner);

      if (fl.status === 'shadowing') {
        const target = (fleets || []).find((f) => f.id === fl.targetFleetId && (f.ships || []).some((s) => !s.sunk));
        fl.shadowTurns = (fl.shadowTurns || 0) + 1; fl.flownNm = (fl.flownNm || 0) + Math.round(fl.speedKt * 0.65);
        const fuelLow = fl.flownNm + (origin ? logistics.calcNauticalMiles(fl.lat, fl.lon, origin.lat, origin.lon) : 120) > (fl.maxRangeNm || 400) * 2.10;
        if (!target || phase === 'night' || fuelLow || fl.shadowTurns > 2) {
          fl.status = 'returning';
          if (isPlayer) logs.push(`・${fl.name}は${fuelLow ? '燃料限界のため' : '日没/予定時間到達により'}触接を終了し帰投を開始。`);
        } else {
          fl.lat = target.lat; fl.lon = target.lon;
          const capReady = getReadyAirMap('fleet', target, false), airRadarNm = global.SolomonShips ? (global.SolomonShips.summarizeFleetShips(target).maxAirRadarNm || 0) : 0;
          const k0 = activeAirKeys(fl)[0], tr0 = k0 ? (AIRCRAFT_TYPES[k0]?.traits || {}) : {};
          const escapeMul = (tr0.shadowEscapeBonus || 1.0) * (tr0.heavyGunner ? 0.72 : 1.0) * (tr0.rugged ? 0.80 : 1.0);
          if (Object.entries(capReady).some(([k, v]) => v > 0 && isCapFighter(k)) && Math.random() < (airRadarNm >= 50 ? 0.46 : airRadarNm > 0 ? 0.34 : 0.18) * escapeMul) {
            if (k0) { fl.squadrons[k0] -= 1; logistics?.recordCatalogIntel?.(intelCatalog, target.owner, 'aircraft', k0, 3, '触接機の撃墜により長距離偵察機の性能を解明'); }
            if (sumSquadrons(fl.squadrons) <= 0) { if (isPlayer) logs.push(`【未帰還】触接中の${fl.name}は敵直衛戦闘機に撃墜され消息を絶ちました！`); return; }
            fl.status = 'returning';
            if (isPlayer) logs.push(`・${fl.name}は敵直衛戦闘機の追撃を受け被弾、触接を打ち切り離脱！`);
          } else if (isPlayer) logs.push(`【触接継続】${fl.name}が敵艦隊の上空で追尾監視を継続中（位置・針路を打電中）。`);
          remaining.push(fl); return;
        }
      }

      let destLat = fl.targetLat, destLon = fl.targetLon, targetFleet = null, targetBase = null;
      if (fl.status === 'outbound' && fl.targetFleetId) {
        const cand = (fleets || []).find((f) => f.id === fl.targetFleetId && (f.ships || []).some((s) => !s.sunk));
        if (cand && (cand.intel?.[fl.owner]?.visible || logistics.calcNauticalMiles(fl.lat, fl.lon, cand.lat, cand.lon) <= 35)) {
          targetFleet = cand; destLat = fl.targetLat = cand.lat; destLon = fl.targetLon = cand.lon;
        }
      } else if (fl.status === 'outbound' && fl.targetBaseId) {
        const candB = (bases || []).find((b) => b.id === fl.targetBaseId && b.owner !== fl.owner);
        if (candB) { targetBase = candB; destLat = fl.targetLat = candB.lat; destLon = fl.targetLon = candB.lon; }
      } else if (fl.status === 'crossleg') { destLat = fl.crossLat; destLon = fl.crossLon; }
      else if (fl.status === 'returning' && origin) { destLat = origin.lat; destLon = origin.lon; }

      const dist = logistics.calcNauticalMiles(fl.lat, fl.lon, destLat, destLon), stepNm = fl.speedKt;
      fl.flownNm = (fl.flownNm || 0) + Math.min(dist, stepNm);

      if (fl.flownNm > (fl.maxRangeNm || 400) * 2.25) {
        const left = sumSquadrons(fl.squadrons), rb = findRescueBase(fl, 0);
        if (rb) {
          const recovered = rb.airType === 'emergency' ? (origin && returnAirToSource(fl.originType, origin, fl.squadrons)) : returnAirToSource('base', rb, fl.squadrons);
          if (isPlayer) logs.push(recovered ? `【不時着回収】${fl.name}（${left}機）は燃料限界のため${rb.short}（${logistics.getBaseAirSpec(rb).label}）経由で回収・帰還しました。` : `【燃料枯渇】${fl.name}（${left}機）は${rb.short}へ不時着するも収容先を失い機体放棄となりました。`);
        } else if (isPlayer) logs.push(`【燃料枯渇】${fl.name}（${left}機）は燃料切れにより海上不時着（全損）しました。`);
        return;
      }

      if (dist <= stepNm) {
        fl.lat = destLat; fl.lon = destLon;
        if (fl.status === 'outbound') {
          if (fl.mission === 'recon') {
            if (typeof fl.crossLat === 'number' && typeof fl.crossLon === 'number') fl.status = 'crossleg';
            else { if (isPlayer) logs.push(`・${fl.name}が折り返し地点に到達し帰投を開始。`); fl.status = 'returning'; }
          } else {
            const strikeFleet = (targetFleet && !(targetFleet.type === 'SS' && targetFleet.subDepth !== 'surface') && logistics.calcNauticalMiles(fl.lat, fl.lon, targetFleet.lat, targetFleet.lon) <= 30) ? targetFleet
              : (!fl.targetBaseId ? (fleets || []).filter((f) => f.owner !== fl.owner && !(f.type === 'SS' && f.subDepth !== 'surface') && (f.ships || []).some((s) => !s.sunk))
                .map((f) => ({ f, d: logistics.calcNauticalMiles(fl.lat, fl.lon, f.lat, f.lon) })).filter((x) => x.d <= 30).sort((a, b) => a.d - b.d)[0]?.f : null);
            const strikeBase = !strikeFleet ? (targetBase || (bases || []).filter((b) => b.owner !== fl.owner && b.owner !== 'NEUTRAL' && logistics.calcNauticalMiles(fl.lat, fl.lon, b.lat, b.lon) <= 22).sort((a, b) => logistics.calcNauticalMiles(fl.lat, fl.lon, a.lat, a.lon) - logistics.calcNauticalMiles(fl.lat, fl.lon, b.lat, b.lon))[0]) : null;

            if (strikeFleet) {
              logistics?.registerFleetSighting?.(fl.owner, strikeFleet, fl.shortName || fl.name, 5, 30, 'flight', turn, phase, false, false, true, intelCatalog);
              const sLogs = resolveAirStrike(fl, strikeFleet, origin, phase, factions, intelCatalog);
              if (isPlayer || strikeFleet.owner === playerSide) {
                sLogs.forEach((m) => logs.push(m));
                combatMarkers.push({ lat: strikeFleet.lat, lon: strikeFleet.lon, label: `空襲:${strikeFleet.short}`, kind: 'airstrike' });
              }
            } else if (strikeBase) {
              if (strikeBase.knownBy) strikeBase.knownBy[fl.owner] = true;
              const bLogs = resolveBaseAirStrike(fl, strikeBase, origin, phase, factions, intelCatalog);
              if (isPlayer || strikeBase.owner === playerSide) {
                bLogs.forEach((m) => logs.push(m));
                combatMarkers.push({ lat: strikeBase.lat, lon: strikeBase.lon, label: `拠点空襲:${strikeBase.short}`, kind: 'airstrike' });
              }
            } else if (isPlayer) {
              logs.push(`・${fl.name}が目標海域（${fl.lat.toFixed(2)}, ${fl.lon.toFixed(2)}）を捜索しましたが敵影なく帰投。`);
            }
            fl.status = 'returning';
          }
          if (sumSquadrons(fl.squadrons) <= 0) { if (isPlayer) logs.push(`【全機喪失】${fl.name}は攻撃隊全機喪失により帰還機なし。`); return; }
        } else if (fl.status === 'crossleg') {
          if (!tryStartShadowing(fl, origin, 28, `【触接開始】${fl.name}が敵艦隊に接近し、上空で触接（追尾監視）を開始！`)) fl.status = 'returning';
        } else {
          const left = sumSquadrons(fl.squadrons);
          if (origin && origin.type === 'SS' && origin.subDepth !== 'surface' && (origin.suppressedTurns || 0) <= 0) {
            origin.subDepth = 'surface';
            if (isPlayer) logs.push(`・${origin.short}が帰投機の収容作業のため一時浮上しました。`);
          }
          if (origin && returnAirToSource(fl.originType, origin, fl.squadrons)) { if (isPlayer) logs.push(`【帰還】${fl.name}（残存${left}機）が${origin.short}へ無事帰還しました。`); return; }
          const rb = findRescueBase(fl, 60);
          if (rb) {
            const recovered = rb.airType === 'emergency' ? false : returnAirToSource('base', rb, fl.squadrons);
            if (isPlayer) logs.push(recovered ? `【退避帰還】${fl.name}（${left}機）は帰投先発着不能のため${rb.short}（${logistics.getBaseAirSpec(rb).label}）へ退避着陸しました。` : `【未帰還】${fl.name}（${left}機）は帰投先発着不能のうえ収容可能な航空基地がなく海上不時着しました。`);
          } else if (isPlayer) logs.push(`【未帰還】${fl.name}（${left}機）は帰投先を失い海上不時着（喪失）しました。`);
          return;
        }
      } else {
        const r = stepNm / Math.max(1, dist);
        fl.lat += (destLat - fl.lat) * r; fl.lon += (destLon - fl.lon) * r;
      }

      checkAirAswPatrol(fl);
      if (fl.mission === 'recon' && (fl.status === 'outbound' || fl.status === 'crossleg')) {
        tryStartShadowing(fl, origin, 25, `【触接開始】${fl.name}が敵艦隊上空へ肉薄し、触接（追尾監視）を開始！`);
      }
      remaining.push(fl);
    });

    (logistics?.checkWatchtowerDetections?.(remaining, bases, phase) || []).forEach((rep) => {
      if (rep.reporterOwner === playerSide) logs.push(`【監視哨通報】${rep.watchtowerName}が敵編隊「${rep.targetName}」の上空通過を探知（距離${rep.distanceNm}nm / ${rep.headingText}）！`);
    });
    return { flights: remaining, logs, combatMarkers };
  }

  global.SolomonAircraft = {
    AIRCRAFT_TYPES, TORPEDO_PROFILES, BOMB_PROFILES, INITIAL_SHIP_AIR, INITIAL_BASE_AIR,
    getActiveTorpedoSpec, getOrdnanceFlightModifiers,
    isStrikeAircraft, isTorpedoCapable, isDedicatedRecon, isCapFighter, hasStrikeAircraft,
    initShipAirUnits, initBaseAirUnits, ensureUnitOrdnance, getCapAndEscortAllocation, hasTorpedoCapableAircraft,
    startOrdnanceConversion, advanceOrdnanceConversionTurn,
    getReadyAirMap, getReconCapability, getStrikeCapability,
    formatAirSummary, getFlightReconPower, getFlightReconWidthNm,
    computeReconSectorLines, launchReconSector, launchAirMission, resolveBaseAirStrike, processAirFlightsTurn
  };
})(window);