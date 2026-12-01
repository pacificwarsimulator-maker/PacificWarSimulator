// === [MODULE 1: MASTER DATA & SCENARIO (v3.7.0)] ===
const CV_RECON_DEDUCTION_PER_PLANE = 1;
const LUNGA_LANDING_ZONE = { name: 'ルンガ・タイボ岬沖揚陸泊地', x: 14, y: 24, radiusNm: 15, deadlineTurn: 43 };
const OPERATION_MAX_TURN = 73, WASP_SPAWN_TURN = 48;
const RETREAT_ZONES = {
  allied: [
    { id: 'RET_SHORTLAND', name: 'ショートランド泊地帰投圏', shortName: 'ショートランド帰投圏', kind: 'circle', x: -252, y: -146, radiusNm: 18 },
    { id: 'RET_TRUK', name: '北方トラック諸島帰投海域', shortName: '北方トラック帰投海域', kind: 'north_band', maxY: -215, focusX: -115, focusY: -225 }
  ],
  enemy: [{ id: 'RET_EFATE', name: '南東エファテ・ヌーメア帰投海域', shortName: '南東エファテ帰投海域', kind: 'se_corner', minX: 162, minY: 148, focusX: 175, focusY: 160 }]
};
const mkCatalog = (rows, mapFn) => Object.fromEntries(rows.map(r => [r[0], mapFn(...r)]));
const CARRIER_AIRCRAFT_CATALOG = mkCatalog([
  ['零戦21型','零戦','vf',88,0,0,320],['九九艦爆','艦爆','vb',18,74,0,260],['九七艦攻','艦攻','vt',14,0,86,280],
  ['F4F-4','F4F','vf',82,0,0,260],['SBD-3','SBD','vb',24,84,0,270],['TBF-1','TBF','vt',20,0,82,280],['P-400','P-400','fb',35,42,0,80]
], (name, shortName, role, airCombat, diveAtk, torpAtk, rangeNm) => ({ name, shortName, role, airCombat, diveAtk, torpAtk, rangeNm }));
const GUN_SPECS = mkCatalog([['40.6cm','40.6cm砲',108,26],['36cm','36cm砲',92,24],['20.3cm','20.3cm砲',64,18],['14cm','14cm砲',42,14],['12.7cm','12.7cm砲',35,12],['10cm','10cm高角',28,11],['sec','12.7cm副',26,10]], (k, label, pen, maxRangeNm) => ({ label, pen, maxRangeNm }));
const HULL_VULNERABILITY = mkCatalog([['DD',3.8,2.2,1.5,2.4],['CL',1.8,1.4,1.0,1.4],['CVL',1.8,1.4,1.0,1.3],['AV',2.0,1.6,1.2,1.5],['CA',1.1,1.0,0.8,1.0],['CV',1.1,1.0,0.8,1.0],['BB',0.75,0.8,0.5,0.75],['AP',2.4,1.8,1.3,1.8]], (k, torp, bomb, strafe, shell) => ({ torp, bomb, strafe, shell }));
const FUEL_PROFILE_BY_TYPE = mkCatalog([['DD',1.8,2.4],['CL',1.4,2.0],['CA',1.2,1.8],['CVL',1.2,1.8],['AV',1.1,1.7],['CV',1.0,1.65],['BB',1.1,1.75],['AP',0.9,1.5]], (k, cruiseBurn, highMult) => ({ cruiseBurn, highMult }));
const GUN_AMMO_SALVO_BY_TYPE = mkCatalog([['BB',16],['CA',18],['CL',20],['DD',18],['AV',14],['CV',14],['CVL',14],['AP',12]], (k, max) => ({ max, burn: 1 }));
function getDefaultArmament(type, className) {
  const isIjn = className.includes('型') || type === 'AP';
  const gunKey = type === 'BB' ? (isIjn ? '36cm' : '40.6cm') : type === 'CA' ? '20.3cm' : type === 'CL' ? (isIjn ? '14cm' : '12.7cm') : type === 'DD' ? (className === '秋月型' ? '10cm' : '12.7cm') : type === 'AV' ? '12.7cm' : 'sec';
  let torpedo = null;
  if (isIjn && ['CA', 'CL', 'DD'].includes(type)) torpedo = { name: '九三式酸素魚雷', isOxygen: true, tubes: type === 'CA' ? (className === '利根型' ? 12 : 16) : 8, rangeNm: 14, power: 28, loaded: true, reloads: 1, maxReloads: 1, reloadTimer: 0 };
  else if (!isIjn && ['DD', 'CL'].includes(type)) torpedo = { name: 'Mk15魚雷', isOxygen: false, tubes: ['グリッドレイ級', 'ベンハム級'].includes(className) ? 12 : 8, rangeNm: 9, power: 19, loaded: true, reloads: 0, maxReloads: 0, reloadTimer: 0 };
  return { gunKey, torpedo };
}

// === [STEP 1-3: SHIP COMPARTMENTS, AA MOUNTS, ARMOR ZONES & CREW SKILL] ===
const RANGE_BAND_MATRIX = {
  close: { key: 'close', label: '近距離 (0〜8nm)', minNm: 0, maxNm: 8, hitMult: 1.35, penMult: 1.24, plunging: false },
  medium: { key: 'medium', label: '中距離 (9〜16nm)', minNm: 9, maxNm: 16, hitMult: 1.00, penMult: 1.00, plunging: false },
  long: { key: 'long', label: '遠距離 (17〜26nm)', minNm: 17, maxNm: 26, hitMult: 0.72, penMult: 1.12, plunging: true }
};
const SHIP_SKILL_OVERRIDES = { SHOKAKU:[88,72,92], ZUIKAKU:[87,72,91], AKIZUKI:[84,85,80], HIEI:[84,86,60], KIRISHIMA:[85,87,60], KUMANO:[84,88,65], SUZUYA:[86,90,65], CHIKUMA:[86,88,74], CHITOSE:[78,74,84], NAGARA:[82,89,65], RYUJO:[83,70,86], TONE:[86,88,76], AMATSUKAZE:[86,94,68], JINTSU:[85,93,68], KINRYU_MARU:[68,70,50], BOSTON_MARU:[62,64,45], DAIFUKU_MARU:[62,64,45], SARATOGA:[86,72,89], MINNEAPOLIS:[83,80,70], NEW_ORLEANS:[83,80,70], ENTERPRISE:[88,74,92], NORTH_CAROLINA:[90,84,85], PORTLAND:[84,82,72], ATLANTA:[85,84,88], WASP:[84,72,86] };
function getDefaultShipProfile(ship) {
  const ov = SHIP_SKILL_OVERRIDES[ship.id];
  if (ov) return { daySkill: ov[0], nightSkill: ov[1], airSkill: ov[2] };
  const isIjn = ship.className.includes('型') || ship.type === 'AP';
  return { daySkill: isIjn ? 80 : 81, nightSkill: isIjn ? 88 : 78, airSkill: 65 };
}
function buildShipArmorProfile(ship) {
  const b = ship.armor, isCv = isCarrierShip(ship);
  return {
    belt: b,
    deck: ship.type === 'BB' ? Math.round(b * 0.62) : isCv ? Math.round(b * 0.55) : ship.type === 'CA' ? Math.round(b * 0.52) : ship.type === 'CL' ? Math.round(b * 0.46) : Math.max(8, Math.round(b * 0.42)),
    torpedoBelt: ship.type === 'BB' ? Math.round(b * 0.88) : isCv ? Math.round(b * 0.72) : ship.type === 'CA' ? Math.round(b * 0.62) : Math.max(6, Math.round(b * 0.35))
  };
}
function buildShipCompartments(ship) {
  const b = ship.armor, d = Math.max(8, Math.round(b * 0.52));
  const mapRows = rows => rows.map(([id, label, cat, mult, fixed]) => ({ id, label, cat, hp: 100, maxHp: 100, armor: fixed ?? Math.round((cat === 'deck' || id === 'sec_guns' || id === 'funnel' ? d : b) * mult), fire: 0, flooding: 0 }));
  if (isCarrierShip(ship)) return mapRows([['deck_fwd','前部飛行甲板','deck',.9],['deck_mid','中部飛行甲板','deck',.9],['deck_aft','後部飛行甲板','deck',.9],['hangar','格納庫区画','vital',.75],['avgas','航空燃料庫','vital',.95],['bridge','艦橋・発着艦指揮所','bridge',.65],['sec_guns','両舷高角砲群','guns',.7],['boiler_1','前部缶室','engine',.85],['boiler_2','後部缶室','engine',.85],['engine_1','左舷機械室','engine',.9],['engine_2','右舷機械室','engine',.9],['rudder','舵機室','vital',.75]]);
  if (ship.type === 'BB' || ship.type === 'CA') return mapRows([['turret_1','前部主砲塔群','guns',1.15],['turret_2','後部主砲塔群','guns',1.15],['sec_guns','副砲・高角砲群','guns',.85],['bridge','艦橋・射撃指揮所','bridge',.85],['funnel','煙突・吸排気路','engine',.75],['mag_fwd','前部弾薬庫','vital',1.2],['mag_aft','後部弾薬庫','vital',1.2],['boiler_1','前部缶室','engine',.95],['boiler_2','後部缶室','engine',.95],['engine_1','前部機械室','engine',1],['engine_2','後部機械室','engine',1],['rudder','舵機室','vital',.85]]);
  if (ship.type === 'CL' || ship.type === 'AV') return mapRows([['turret_1',ship.type==='AV'?'前部高角砲':'前部主砲群','guns',.9],['turret_2',ship.type==='AV'?'水上機作業甲板':'後部主砲群',ship.type==='AV'?'vital':'guns',.85],['bridge','艦橋・電探室','bridge',.75],['mag_fwd','弾薬庫','vital',1],['boiler_1','缶室','engine',.9],['engine_1','機械室','engine',.9],['rudder','舵機室','vital',.75]]);
  if (ship.type === 'AP') return mapRows([['hold_fwd','前部船倉（人員・機材）','vital',1,10],['hold_aft','後部船倉（弾薬・糧食）','vital',1,10],['bridge','船橋・無線室','bridge',1,12],['guns','自衛火砲・機銃座','guns',1,8],['engine_1','主機関室','engine',1,12],['rudder','操舵室','vital',1,10]]);
  return mapRows([['turret_1','1番主砲塔','guns',.8],['turret_2','2番主砲塔','guns',.8],['torp_mount','魚雷発射管区画','guns',.7],['bridge','艦橋・羅針盤室','bridge',.75],['boiler_1','缶室','engine',.85],['engine_1','機械室','engine',.85],['rudder','舵機室','vital',.7]]);
}
function buildShipAaMounts(ship) {
  const isIjn = ship.className.includes('型') || ship.type === 'AP';
  const mapM = rows => rows.map(([id, label, kind, weaponName, maxBarrels, powerPerBarrel, maxAmmo]) => ({ id, label, kind, weaponName, maxBarrels, activeBarrels: maxBarrels, powerPerBarrel, rangeBand: kind === 'heavy_aa' ? 'long' : 'close', ammo: maxAmmo, maxAmmo }));
  if (isIjn) {
    if (isCarrierShip(ship)) { const ha = ship.type === 'CV' ? 6 : 4, mg = ship.type === 'CV' ? 14 : 8; return mapM([['aa_ha_port','左舷12.7cm高角砲','heavy_aa','12.7cm連装高角砲',ha,3.2,24],['aa_ha_stbd','右舷12.7cm高角砲','heavy_aa','12.7cm連装高角砲',ha,3.2,24],['aa_mg_fwd','前部25mm機銃群','light_aa','九六式25mm機銃',mg,1.8,20],['aa_mg_mid','中部25mm機銃群','light_aa','九六式25mm機銃',mg,1.8,20],['aa_mg_aft','後部25mm機銃群','light_aa','九六式25mm機銃',mg,1.8,20]]); }
    if (ship.type === 'BB') return mapM([['aa_ha_port','左舷12.7cm高角砲','heavy_aa','12.7cm連装高角砲',4,3.2,24],['aa_ha_stbd','右舷12.7cm高角砲','heavy_aa','12.7cm連装高角砲',4,3.2,24],['aa_mg_fwd','艦橋周辺25mm機銃','light_aa','九六式25mm機銃',8,1.8,20],['aa_mg_aft','後部煙突25mm機銃','light_aa','九六式25mm機銃',12,1.8,20]]);
    if (ship.type === 'CA' || ship.type === 'AV') return mapM([['aa_ha_port','左舷12.7cm高角砲','heavy_aa','12.7cm連装高角砲',4,3.2,22],['aa_ha_stbd','右舷12.7cm高角砲','heavy_aa','12.7cm連装高角砲',4,3.2,22],['aa_mg_fwd','前部25mm機銃群','light_aa','九六式25mm機銃',6,1.8,18],['aa_mg_aft','後部25mm機銃群','light_aa','九六式25mm機銃',6,1.8,18]]);
    if (ship.type === 'CL') return mapM([['aa_ha_mid','12.7cm高角砲座','heavy_aa','12.7cm連装高角砲',2,3.0,20],['aa_mg_fwd','前部25mm機銃座','light_aa','九六式25mm機銃',4,1.8,18],['aa_mg_aft','後部25mm機銃座','light_aa','九六式25mm機銃',4,1.8,18]]);
    if (ship.type === 'DD') {
      if (ship.className === '秋月型') return mapM([['aa_ha_fwd','前部長10cm高角砲','heavy_aa','九八式10cm連装高角砲',4,4.2,26],['aa_ha_aft','後部長10cm高角砲','heavy_aa','九八式10cm連装高角砲',4,4.2,26],['aa_mg_mid','中央25mm機銃群','light_aa','九六式25mm機銃',12,1.8,20]]);
      const mgCnt = ['陽炎型', '夕雲型', '白露型'].includes(ship.className) ? 4 : 2;
      return mapM([['aa_mg_fwd','艦橋前25mm機銃座','light_aa','九六式25mm機銃',mgCnt,1.8,16],['aa_mg_aft','後部25mm機銃座','light_aa','九六式25mm機銃',mgCnt,1.8,16]]);
    }
    return mapM([['aa_mg_fwd','船首機銃座','light_aa','25mm/13mm機銃',4,1.6,14],['aa_mg_aft','船尾機銃座','light_aa','25mm/13mm機銃',4,1.6,14]]);
  }
  if (isCarrierShip(ship)) return mapM([['aa_ha_port','左舷5インチ高角砲','heavy_aa','12.7cm(5in)両用砲',6,3.8,28],['aa_ha_stbd','右舷5インチ高角砲','heavy_aa','12.7cm(5in)両用砲',6,3.8,28],['aa_bofors_fwd','前部40mmボフォース','light_aa','40mm四連装機関砲',12,2.6,24],['aa_bofors_aft','後部40mmボフォース','light_aa','40mm四連装機関砲',12,2.6,24],['aa_oerlikon','両舷20mmエリコン群','light_aa','20mm単装機銃',32,1.4,24]]);
  if (ship.type === 'BB') return mapM([['aa_ha_port','左舷5インチ両用砲','heavy_aa','12.7cm(5in)連装両用砲',10,4.0,30],['aa_ha_stbd','右舷5インチ両用砲','heavy_aa','12.7cm(5in)連装両用砲',10,4.0,30],['aa_bofors_fwd','前部40mm機関砲群','light_aa','40mm四連装機関砲',8,2.6,24],['aa_bofors_aft','後部40mm機関砲群','light_aa','40mm四連装機関砲',8,2.6,24],['aa_oerlikon','20mm機銃群','light_aa','20mm単装機銃',36,1.4,24]]);
  if (ship.type === 'CA') return mapM([['aa_ha_port','左舷5インチ高角砲','heavy_aa','12.7cm(5in)単装高角砲',4,3.6,24],['aa_ha_stbd','右舷5インチ高角砲','heavy_aa','12.7cm(5in)単装高角砲',4,3.6,24],['aa_mg_fwd','前部40mm/1.1in機銃','light_aa','40mm/28mm四連装機銃',8,2.3,22],['aa_oerlikon','20mmエリコン機銃群','light_aa','20mm単装機銃',16,1.4,22]]);
  if (ship.type === 'CL') return mapM([['aa_ha_fwd','前部5インチ両用砲','heavy_aa','12.7cm(5in)連装両用砲',8,4.0,28],['aa_ha_aft','後部5インチ両用砲','heavy_aa','12.7cm(5in)連装両用砲',8,4.0,28],['aa_mg_mid','40mm/28mm機関砲群','light_aa','28mm四連装機銃',12,2.2,22],['aa_oerlikon','20mmエリコン機銃群','light_aa','20mm単装機銃',12,1.4,22]]);
  return mapM([['aa_ha_mid','5インチ両用主砲','heavy_aa','12.7cm(5in)両用砲',4,3.5,22],['aa_mg_fwd','前部20mm機銃座','light_aa','20mm単装機銃',4,1.4,20],['aa_mg_aft','後部20mm機銃座','light_aa','20mm単装機銃',4,1.4,20]]);
}
function syncShipCompartmentsToLegacy(ship) {
  if (!ship?.compartments?.length) return;
  const avgCat = cat => { const l = ship.compartments.filter(c => c.cat === cat); return l.length ? Math.round(l.reduce((a, c) => a + Math.max(0, Math.min(100, c.hp)), 0) / l.length) : 100; };
  if (isCarrierShip(ship)) {
    const decks = ship.compartments.filter(c => c.cat === 'deck');
    if (decks.length) {
      const avgD = avgCat('deck'), minD = Math.min(...decks.map(d => d.hp)), aftD = decks.find(d => d.id === 'deck_aft');
      const capped = (aftD && aftD.hp < 35) ? Math.min(avgD, 36) : avgD;
      ship.subsystems.deck = minD < 35 ? Math.min(capped, minD + 12) : capped;
    }
  }
  for (const k of ['bridge', 'guns', 'engine', 'vital']) ship.subsystems[k] = avgCat(k);
  if (ship.aaMounts?.length && ship.baseAa) {
    const maxS = ship.aaMounts.reduce((a, m) => a + m.maxBarrels * m.powerPerBarrel, 0), curS = ship.aaMounts.reduce((a, m) => a + m.activeBarrels * m.powerPerBarrel, 0);
    if (maxS > 0) ship.aa = Math.max(0, Math.round(ship.baseAa * (curS / maxS)));
  }
}
function getShipAaBarrelSummary(ship) {
  if (!ship?.aaMounts) return { heavyMax: 0, heavyActive: 0, lightMax: 0, lightActive: 0, totalMax: 0, totalActive: 0, ammoPct: 100 };
  let heavyMax = 0, heavyActive = 0, lightMax = 0, lightActive = 0, ammoCur = 0, ammoMax = 0;
  for (const m of ship.aaMounts) {
    if (m.kind === 'heavy_aa') { heavyMax += m.maxBarrels; heavyActive += m.activeBarrels; } else { lightMax += m.maxBarrels; lightActive += m.activeBarrels; }
    ammoCur += (m.ammo ?? m.maxAmmo ?? 20); ammoMax += (m.maxAmmo ?? 20);
  }
  return { heavyMax, heavyActive, lightMax, lightActive, totalMax: heavyMax + lightMax, totalActive: heavyActive + lightActive, ammoPct: ammoMax > 0 ? Math.round((ammoCur / ammoMax) * 100) : 100 };
}
function applyAaMountDamage(ship, severity = 1, opt = {}) {
  if (!ship || ship.hp <= 0 || !ship.aaMounts?.length) return null;
  const { preferLight = false, hitsCount = 1 } = opt;
  let cands = ship.aaMounts.filter(m => m.activeBarrels > 0);
  if (preferLight) { const lights = cands.filter(m => m.kind === 'light_aa'); if (lights.length) cands = lights; }
  if (!cands.length) return null;
  const affected = [], rolls = Math.max(1, Math.min(cands.length, hitsCount));
  for (let i = 0; i < rolls; i++) {
    const avail = cands.filter(m => m.activeBarrels > 0); if (!avail.length) break;
    const mount = avail[Math.floor(Math.random() * avail.length)], loss = Math.min(mount.activeBarrels, Math.max(1, Math.round(mount.maxBarrels * (0.18 + Math.random() * 0.22) * severity)));
    mount.activeBarrels = Math.max(0, mount.activeBarrels - loss);
    affected.push(`${mount.label}(${mount.maxBarrels}:${mount.activeBarrels})`);
  }
  syncShipCompartmentsToLegacy(ship);
  return affected.length ? affected.join('・') : null;
}
function evaluateFleetTwoStageAa(tf, targets, defFatMult = 1.0) {
  const ringMult = tf.formation === 'ring' ? 1.32 : 1.0, radarAaMult = hasSharedRadar(tf) ? 1.18 : 1.0;
  let heavyScore = 0, lightScore = 0, heavyActiveSum = 0, lightActiveSum = 0, ammoDepletedMounts = 0;
  for (const s of targets) {
    if (s.hp <= 0) continue;
    const bridgeMult = Math.max(0.45, (s.subsystems.bridge || 100) / 100);
    if (s.aaMounts?.length) {
      for (const m of s.aaMounts) {
        if (m.activeBarrels <= 0) continue;
        const curAmmo = m.ammo ?? m.maxAmmo ?? 20, ammoMult = curAmmo > 0 ? (curAmmo <= 3 ? 0.65 : 1.0) : 0.25;
        if (curAmmo > 0) m.ammo = Math.max(0, curAmmo - 1); else ammoDepletedMounts++;
        const rawP = m.activeBarrels * m.powerPerBarrel * ammoMult * bridgeMult;
        if (m.kind === 'heavy_aa') { heavyScore += rawP; heavyActiveSum += m.activeBarrels; } else { lightScore += rawP; lightActiveSum += m.activeBarrels; }
      }
    } else { heavyScore += s.aa * 0.45 * bridgeMult; lightScore += s.aa * 0.55 * bridgeMult; }
  }
  heavyScore *= ringMult * radarAaMult * defFatMult; lightScore *= (tf.formation === 'ring' ? 1.22 : 1.0) * defFatMult;
  return { heavyScore, lightScore, totalScore: heavyScore + lightScore, heavyActiveSum, lightActiveSum, ammoDepletedMounts };
}

// === [STEP 2: RANGE BAND MATRIX & COMPARTMENT HIT/CASCADE ENGINE] ===
const getRangeBandInfo = r => r <= 8 ? RANGE_BAND_MATRIX.close : (r <= 16 ? RANGE_BAND_MATRIX.medium : RANGE_BAND_MATRIX.long);
const getCompartmentById = (ship, id) => ship?.compartments?.find(c => c.id === id) || null;
function getShipPropulsionRatio(ship) {
  if (!ship?.compartments?.length) return Math.max(0.15, (ship?.subsystems?.engine ?? 100) / 100);
  const propComps = ship.compartments.filter(c => ['boiler_1', 'boiler_2', 'engine_1', 'engine_2', 'funnel'].includes(c.id));
  if (!propComps.length) return Math.max(0.15, ship.subsystems.engine / 100);
  const avg = propComps.reduce((a, c) => a + Math.max(0, c.hp), 0) / (propComps.length * 100), rudder = getCompartmentById(ship, 'rudder');
  return Math.max(0.15, avg * ((rudder && rudder.hp < 40) ? 0.82 : 1.0));
}
function getShipMainBatteryRatio(ship) {
  if (!ship?.compartments?.length) return (ship?.subsystems?.guns ?? 100) / 100;
  const turrets = ship.compartments.filter(c => c.id === 'turret_1' || c.id === 'turret_2');
  return turrets.length ? turrets.reduce((a, t) => a + (t.hp >= 25 ? t.hp / 100 : 0), 0) / turrets.length : ship.subsystems.guns / 100;
}
function getShipEvasionFactor(ship) {
  const spdRatio = getShipEffectiveSpeed(ship) / Math.max(12, ship.maxSpeed || 30), rudder = getCompartmentById(ship, 'rudder');
  return Math.max(0.55, Math.min(1.25, (0.78 + spdRatio * 0.32) * ((rudder && rudder.hp < 40) ? 0.72 : 1.0)));
}
function applyCompartmentDamage(ship, compDmg, opt = {}) {
  if (!ship || ship.hp <= 0 || !ship.compartments?.length) return null;
  const { preferredCats = null, preferredIds = null, isTorpedo = false, isPenetrating = true, sourceLabel = '被弾' } = opt;
  let pool = preferredIds?.length ? ship.compartments.filter(c => preferredIds.includes(c.id) && c.hp > 0) : [];
  if (!pool.length && preferredCats?.length) pool = ship.compartments.filter(c => preferredCats.includes(c.cat) && c.hp > 0);
  if (!pool.length) pool = ship.compartments.filter(c => c.hp > 0);
  if (!pool.length) return null;
  const targetComp = pool[Math.floor(Math.random() * pool.length)], prevHp = targetComp.hp;
  targetComp.hp = Math.max(0, targetComp.hp - Math.max(3, Math.round(compDmg * (isTorpedo ? 1.25 : (isPenetrating ? 1.15 : 0.75)))));
  const cascadeNotes = [];
  if (prevHp >= 25 && targetComp.hp < 25 && (targetComp.id === 'turret_1' || targetComp.id === 'turret_2')) {
    const otherT = getCompartmentById(ship, targetComp.id === 'turret_1' ? 'turret_2' : 'turret_1');
    cascadeNotes.push(otherT && otherT.hp >= 25 ? `${targetComp.label}沈黙（${otherT.label}のみで半減射撃続行）` : `${targetComp.label}沈黙（主砲火力喪失）`);
  }
  if (prevHp >= 40 && targetComp.hp < 40 && targetComp.id === 'rudder') cascadeNotes.push('舵機室損傷・操舵不良（回避低下・速力制限）');
  if (prevHp >= 35 && targetComp.hp < 35 && targetComp.id === 'deck_aft') cascadeNotes.push('後部飛行甲板大破（着艦収容不能）');
  if (isPenetrating && (targetComp.id === 'mag_fwd' || targetComp.id === 'mag_aft') && targetComp.hp < 55 && Math.random() < 0.24) {
    const detDmg = 26 + Math.floor(Math.random() * 18); ship.hp = Math.max(0, ship.hp - detDmg); targetComp.hp = 0; igniteShipFire(ship, 28);
    addLog('砲戦', `💥【弾薬庫誘爆！】${sourceLabel}が「${ship.name}」の${targetComp.label}を貫通し大誘爆（追加損害${detDmg}）！`); cascadeNotes.push('弾薬庫誘爆');
  }
  if (isPenetrating && targetComp.id === 'avgas' && targetComp.hp < 65 && Math.random() < 0.34) {
    const gasDmg = 20 + Math.floor(Math.random() * 14); ship.hp = Math.max(0, ship.hp - gasDmg); targetComp.hp = Math.max(0, targetComp.hp - 30); igniteShipFire(ship, 26);
    addLog('航空', `💥【航空燃料気化爆発！】${sourceLabel}により空母「${ship.name}」の航空燃料庫が引火爆発（追加損害${gasDmg}・大火災発生）！`); cascadeNotes.push('航空燃料誘爆');
  }
  if (isTorpedo && ['boiler_1', 'boiler_2', 'engine_1', 'engine_2'].includes(targetComp.id)) targetComp.flooding = Math.min(100, (targetComp.flooding || 0) + 25);
  syncShipCompartmentsToLegacy(ship);
  return { comp: targetComp, cascadeNotes };
}
const RECON_CATALOG = mkCatalog([
  ['九七式飛行艇','float',125,1150,34,0,null],['零式三座水偵','float',115,650,26,0,null],['零式水上観測機','float',120,480,24,0,null],['二式艦上偵察機','cv',185,850,32,0,'vb'],
  ['九七式艦攻[索]','cv',145,720,28,0,'vt'],['SOC シーガル','float',110,520,24,0,null],['SBD-3 索敵隊','cv',155,750,28,0,'vb'],['PBY カタリナ','float',105,900,30,1,null]
], (name, cat, cruiseKt, maxRangeNm, visWidthNm, radar, cvRole) => ({ name, cat, cruiseKt, maxRangeNm, visWidthNm, radar: !!radar, cvRole }));
const MISID_CLASSES = { enemy: { CV: ['エンタープライズ級','サラトガ級','ワスプ級','ホーネット級'], CVL: ['インディペンデンス級','レンジャー級'], BB: ['ノースカロライナ級','サウスダコタ級','コロラド級'], CA: ['ニューオーリンズ級','ノーザンプトン級','ペンサコーラ級','ポートランド級'], CL: ['アトランタ級','ブルックリン級','オマハ級'], DD: ['フレッチャー級','ベンソン級','シムス級','ファラガット級'], AP: ['プレジデント級輸送船','大型貨物船'] } };
const ISLANDS_RAW = `ブーゲンビル島|BOUGAINVILLE|0|3|3|0.24|-352,-242,14,-2,16,6,14,6,14,10,12,12,11,14,8,14,8,12,2,11,-8,6,-11,-3,-9,-6,-11,-2,-12,-7,-6,-9,3,-8,-9,-6,-12,-8,-10,-12,-9,-12,-7,-9
ショートランド諸島|SHORTLAND IS.|1|0|2|0.28|-261,-151,8,1,7,3,3,5,-5,4,-7,-2,-6,-5
チョイセル島|CHOISEUL|0|3|3|0.24|-239,-154,12,1,13,7,13,8,13,7,13,8,12,8,3,7,-6,5,-10,-3,-12,-7,-13,-7,-13,-8,-12,-8,-11,-7,-5,-6
ベララベラ島|VELLA LAVELLA|1|3|3|0.25|-199,-86,9,-1,8,5,6,8,2,8,-5,5,-8,-2,-7,-6,-5,-8
コロンバンガラ島|KOLOMBANGARA|1|7|2|0.14|-165,-73,7,0,5,5,1,6,-4,5,-7,0,-5,-5,-1,-6
ニュージョージア島|NEW GEORGIA|0|3|3|0.26|-151,-55,6,-1,1,7,4,1,2,-6,9,4,9,6,9,7,9,6,3,6,-5,5,-8,-2,-8,-5,-9,-5,-9,-4,-8,-5,-6,-4,-3,-5
レンドバ島|RENDOVA|1|3|2|0.22|-150,-39,7,1,4,6,-2,8,-5,3,-5,-5,-1,-7
バングヌ諸島|VANGUNU I.|2|3|3|0.25|-132,-28,10,3,10,5,11,5,7,4,-4,5,-10,-2,-10,-5,-10,-5,-7,-5
サンタイサベル島|SANTA ISABEL|0|3|3|0.23|-138,-88,10,1,12,7,13,8,12,9,4,5,5,1,10,7,12,9,12,9,8,6,-3,4,-6,-3,-3,4,5,4,-8,-1,-11,-8,-12,-9,-14,-10,-14,-10,-14,-10,-12,-9,-9,-8
ラッセル諸島|RUSSELL IS.|1|0|2|0.28|-57,14,7,-2,6,3,0,5,-6,2,-6,-3
サボ島|SAVO I.|2|7|2|0.16|-23,14,4,-1,4,2,0,3,-4,2,-4,-2
フロリダ諸島|FLORIDA IS.|1|1|2|0.26|-11,5,7,-3,7,1,2,5,-3,5,-7,0,-5,-3
フロリダ東島|NGGELA PILE|2|1|2|0.26|6,4,7,2,5,5,-4,4,-7,-1,-2,-5
ガダルカナル島|GUADALCANAL|0|3|3|0.22|-47,25,8,-1,8,1,9,2,10,1,10,1,9,-2,6,2,7,3,8,4,8,6,8,6,8,5,2,5,-6,1,3,4,-8,4,-11,-2,-12,-2,-12,-2,-12,-3,-12,-3,-11,-5,-9,-6,-7,-7,-3,-7
マライタ島|MALAITA|0|3|3|0.24|35,-35,8,2,8,7,8,8,8,9,8,10,6,9,-5,5,-6,-2,-7,-6,-7,-6,-5,-6,-6,-6,-6,-7,-6,-7,-2,-6
南マライタ島|SOUTH MALAITA|2|3|3|0.24|73,16,9,-3,7,6,7,7,-4,7,-8,-1,-7,-7,-5,-5
サンクリストバル島|SAN CRISTOBAL|0|3|3|0.24|91,66,11,-1,12,4,12,5,13,5,13,6,8,7,-6,8,-12,-1,-13,-4,-13,-5,-13,-5,-11,-6,-5,-7
レンネル島|RENNELL I.|0|7|2|0.18|-21,135,11,-1,13,3,14,4,14,5,10,5,-5,7,-14,-2,-14,-4,-14,-4,-13,-5,-5,-4`;
function seededNoise2D(x1, y1, x2, y2, pass) { const s = Math.sin(x1 * 12.9898 + y1 * 78.233 + x2 * 37.719 + y2 * 91.137 + pass * 19.31) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; }
function buildFractalIsland(raw) {
  const [name, enName, tierIdx, flags, fractalDepth, roughness, deltaStr] = raw, deltaArr = deltaStr.split(',').map(Number), tier = ['major','medium','minor'][tierIdx] || 'medium', coarsePts = [[deltaArr[0], deltaArr[1]]];
  for (let i = 2; i < deltaArr.length; i += 2) { const prev = coarsePts[coarsePts.length - 1]; coarsePts.push([prev[0] + deltaArr[i], prev[1] + deltaArr[i + 1]]); }
  let pts = coarsePts.map(p => [p[0], p[1]]);
  const depth = Math.min(3, Math.max(1, fractalDepth || 2)), rough = roughness || 0.22;
  for (let pass = 0; pass < depth; pass++) {
    const nextPts = [], scale = rough * Math.pow(0.56, pass);
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length]; nextPts.push(a);
      const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
      if (len > 1.2) { const disp = seededNoise2D(a[0], a[1], b[0], b[1], pass) * len * scale; nextPts.push([Math.round(((a[0] + b[0]) * 0.5 + (-dy / len) * disp) * 100) / 100, Math.round(((a[1] + b[1]) * 0.5 + (dx / len) * disp) * 100) / 100]); }
    }
    pts = nextPts;
  }
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, sumX = 0, sumY = 0;
  for (const p of pts) { if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0]; if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1]; sumX += p[0]; sumY += p[1]; }
  return { name, enName, tier, blockLos: !!(flags & 1), hasRidges: !!(flags & 2), isCaldera: !!(flags & 4), coarsePts, pts, bbox: { minX, maxX, minY, maxY }, centroid: { x: sumX / pts.length, y: sumY / pts.length } };
}
const SOLOMON_ISLANDS = ISLANDS_RAW.split('\n').map(l => { const p = l.split('|'); return buildFractalIsland([p[0], p[1], +p[2], +p[3], +p[4], +p[5], p[6]]); });
const LABELS_RAW = `鉄底海峡|IRONBOTTOM SOUND|-12|19|10|medium|0
ニュージョージア海峡|THE SLOT|-118|-58|11|medium|0
インディスペンサブル海峡|INDISPENSABLE STRAIT|38|12|10|medium|0
ソロモン海|SOLOMON SEA|-125|65|12|medium|0
エスペランス岬|C. ESPERANCE|-49|24|9|detail|1
ルンガ岬|LUNGA PT.|7|26|9|detail|1
タイボ岬|TAIVU PT.|19|27|9|detail|1
マラウ湾|MARAU SOUND|54|62|9|detail|1
クラ湾|KULA GULF|-145|-58|9|detail|0
ベラ湾|VELLA GULF|-171|-74|9|detail|0
ロヴィアナ礁湖|ROVIANA LAGOON|-134|-39|8|detail|1
サウザンド・シップス湾|THOUSAND SHIPS BAY|-46|-17|8|detail|1
マラマシケ水道|MARAMASIKE PASSAGE|75|14|8|detail|0
シーラーク水道|SEALARK CHANNEL|6|21|9|detail|0`;
const SEA_AND_TACTICAL_LABELS = LABELS_RAW.split('\n').map(l => { const [ja, en, x, y, size, level, isL] = l.split('|'); return { ja, en, x: +x, y: +y, size: +size, level, isLandmark: isL === '1' }; });
const STRATEGIC_BASES = [
  ['BASE_HENDERSON','ヘンダーソン飛行場','ヘンダーソン飛行場','180nm 航空行動圏','カクタス航空部隊（突貫工事中の未舗装前進滑走路・無蓋掩体・野戦燃料集積所／F4F・SBD・P-400[80nm低空襲撃]）','enemy','airfield',8,33,180,{ vf: 19, vb: 12, vt: 0, fb: 5 },54,0,'',150,3],
  ['BASE_TULAGI','ツラギ基地','ツラギ水上機基地','120nm 哨戒行動圏','VP-14 / VP-23 前進中継・係留拠点（揚収スロープ・桟橋・水上機係留ブイ／PBYカタリナ飛行艇 4機配備・夜間ASV電探/雷撃哨戒）','enemy','seaplane',0,10,120,null,22,0,'TL_PBY:PBY カタリナ:4',120,2],
  ['BASE_SHORTLAND','ショートランド泊地','ショートランド泊地','150nm 哨戒・補給圏','第十一航空戦隊・東港航空隊（九七式飛行艇・零式三座水偵／特設給油艦・工作艦錨泊）','allied','anchorage',-252,-146,150,{ vf: 12, vb: 0, vt: 18, fb: 0 },38,1,'SH_H6K:九七式飛行艇:3,SH_E13A:零式三座水偵:3',240,3],
  ['BASE_REKATA','レカタ湾基地','レカタ湾水上機基地','120nm 水偵哨戒圏','第十一航空戦隊・R方面航空部隊（零式三座水偵・零式水上観測機／二式水戦 9 / 零観爆装 6）','allied','seaplane',-85,-58,120,{ vf: 9, vb: 6, vt: 0, fb: 0 },26,0,'RK_E13A:零式三座水偵:3,RK_F1M:零式水上観測機:3',150,2],
  ['BASE_MUNDA','ムンダ監視哨','ムンダ監視哨（沿岸見張り・救難所）','20nm 沿岸監視・救難圏','海軍沿岸見張り哨・不時着搭乗員救難所（1942年8月時点では飛行場未建設／大型双眼鏡による沿岸監視およびロヴィアナ礁湖周辺の不時着機救助を担当）','allied','outpost',-147,-45,20,null,8,0,'',120,2]
].map(([id, shortName, name, ringLabel, capability, side, kind, x, y, radiusNm, airSpec, aa, canRefuel, reconSpec, defaultReconRad, defaultReconLines]) => ({
  id, shortName, name, ringLabel, capability, side, kind, x, y, radiusNm, canRefuel: !!canRefuel,
  airGroup: airSpec ? { vf: airSpec.vf, vfMax: airSpec.vf, vb: airSpec.vb, vbMax: airSpec.vb, vt: airSpec.vt, vtMax: airSpec.vt, fb: airSpec.fb || 0, fbMax: airSpec.fb || 0 } : null,
  reconPlanes: parseReconSpec(reconSpec, id),
  reconPlan: (side === 'allied' && reconSpec) ? { category: 'flying_boat_first', planesPerLine: 1, bearingMode: 'manual', manualBearing: 135, fanAngle: 90, radiusNm: defaultReconRad || 150, lines: defaultReconLines || 2, shadowOnDetect: true } : null,
  aa
}));
const createInitialBases = () => STRATEGIC_BASES.map(b => ({
  ...b, hp: 100, maxHp: 100, runwayHp: 100, rampHp: b.id === 'BASE_TULAGI' ? 100 : null,
  airGroup: b.airGroup ? { ...b.airGroup } : null, reconPlanes: (b.reconPlanes || []).map(p => ({ ...p })), reconPlan: b.reconPlan ? { ...b.reconPlan } : null,
  intel: b.id === 'BASE_HENDERSON' ? { knownRunwayHp: null, knownAirCount: null, knownAirDetail: null, lastReconTurn: 0, lastReconClock: null, lastReconSource: null, lastReconAccuracy: 0 }
    : (b.id === 'BASE_TULAGI' ? { knownRampHp: null, knownFuelHp: null, knownPbyCount: null, lastReconTurn: 0, lastReconClock: null, lastReconSource: null, lastReconAccuracy: 0 } : null),
  strikeTargetId: null, strikeLaunchTurn: 0, strikeCooldown: 0, nightPatrolCooldown: 0
}));
function parseAirSpec(airSpec) {
  if (!airSpec) return null;
  const ag = { vf: null, vb: null, vt: null };
  for (const token of airSpec.split(',')) { const [role, type, cntStr] = token.split(':'), cnt = parseInt(cntStr, 10) || 0; if (role === 'vf' || role === 'vb' || role === 'vt') ag[role] = { type, count: cnt, max: cnt }; }
  return ag;
}
function parseReconSpec(reconSpec, shipId) {
  if (!reconSpec) return [];
  const list = [];
  for (const entry of reconSpec.split(',')) {
    const [rawId, ptype, cntStr] = entry.split(':'), cnt = Math.max(1, parseInt(cntStr, 10) || 1);
    for (let i = 0; i < cnt; i++) list.push({ id: rawId ? (cnt > 1 ? `${rawId}_${i + 1}` : rawId) : `${shipId}_R${list.length + 1}`, type: ptype, status: 'standby', maintTurns: 0 });
  }
  return list;
}
const getAirGroupTotalCount = ag => ag ? (ag.vf ? ag.vf.count : 0) + (ag.vb ? ag.vb.count : 0) + (ag.vt ? ag.vt.count : 0) : 0;
const getAirGroupTotalMax = ag => ag ? (ag.vf ? ag.vf.max : 0) + (ag.vb ? ag.vb.max : 0) + (ag.vt ? ag.vt.max : 0) : 0;
function buildCarrierMagazine(type, airGroup) {
  if (!airGroup || (type !== 'CV' && type !== 'CVL')) return null;
  const vbCnt = airGroup.vb ? airGroup.vb.max : 0, vtCnt = airGroup.vt ? airGroup.vt.max : 0, torpMax = vtCnt > 0 ? Math.max(9, Math.round(vtCnt * (type === 'CVL' ? 2.0 : 2.5))) : 0, bombMax = Math.max(18, Math.round((vbCnt + vtCnt) * 2.5));
  return { torp: torpMax, torpMax, bomb: bombMax, bombMax };
}
function mkShip(id, name, type, className, maxSpeed, armor, firepower, aa, radar, airSpec, reconSpec, initOrd) {
  const isCv = (type === 'CV' || type === 'CVL'), airGroup = isCv ? parseAirSpec(airSpec) : null, strikeMax = getAirGroupTotalMax(airGroup);
  const reconPlanes = parseReconSpec(reconSpec, id), isIjn = className.includes('型') || type === 'AP';
  const defaultOrd = isCv ? (initOrd || 'torpedo') : null, arm = getDefaultArmament(type, className);
  const initFuel = isIjn ? (type === 'DD' ? 84 : (['BB','CV','CVL','AP'].includes(type) ? 90 : 87)) : (type === 'DD' ? 92 : 95);
  const initFatigue = isIjn ? (type === 'DD' ? 14 : (type === 'AP' ? 8 : 10)) : (type === 'DD' ? 10 : 8);
  const salvoSpec = GUN_AMMO_SALVO_BY_TYPE[type] || GUN_AMMO_SALVO_BY_TYPE.CA;
  const shipObj = { id, name, type, className, maxSpeed, armor, firepower, aa, baseAa: aa, radar: !!radar, gunKey: arm.gunKey, gunAmmo: salvoSpec.max, maxGunAmmo: salvoSpec.max, torpedo: arm.torpedo, airMagazine: isCv ? buildCarrierMagazine(type, airGroup) : null, hp: 100, maxHp: 100, fuel: initFuel, maxFuel: 100, fatigue: initFatigue, _combatTurn: 0, flooding: 0, listAngle: 0, fire: 0, dcMode: 'balanced', subsystems: { deck: isCv ? 100 : 0, bridge: 100, guns: 100, engine: 100, vital: 100 }, airGroup, strikeReady: strikeMax, strikeMax, reconPlanes, vtOrdnance: defaultOrd, targetOrdnance: defaultOrd, deckStatus: isCv ? 'ready' : null, deckTimer: 0 };
  shipObj.armorProfile = buildShipArmorProfile(shipObj); shipObj.compartments = buildShipCompartments(shipObj); shipObj.aaMounts = buildShipAaMounts(shipObj); shipObj.crewProfile = getDefaultShipProfile(shipObj);
  syncShipCompartmentsToLegacy(shipObj);
  return shipObj;
}
function mkTaskForce(cfg) {
  const [id, side, name, shortName, x, y, heading, wp, opt, shipRows] = cfg, { arriveAction = 'standby', formation = 'ring', capRatio = 0, rPlan = null, searchlightMode = 'auto', searchlightShipId = 'auto' } = opt || {};
  const tf = { id, side, name, shortName, x, y, heading, waypoint: wp ? { x: wp[0], y: wp[1] } : null, detourWaypoint: null, arriveAction, inStandby: false, formation, capRatio, searchlightMode, searchlightShipId, strikeTargetId: null, strikeLaunchTurn: 0, retreated: false, retreatZoneName: null, ships: shipRows.map(r => mkShip(...r)) };
  if (side === 'allied' || rPlan) { const [open = 0, radiusNm = 200, lines = 4, category = 'float_first', planesPerLine = 1, bearingMode = 'heading', fanAngle = 90] = rPlan || []; tf.reconPlan = { open: false, category, planesPerLine, bearingMode, manualBearing: heading, fanAngle, radiusNm, lines, shadowOnDetect: true }; }
  return tf;
}
const parseShipStr = s => { const [id, name, type, cls, spd, arm, fp, aa, rad = '0', air = '', rec = '', ord = ''] = s.split('|'); return [id, name, type, cls, +spd, +arm, +fp, +aa, +rad, air, rec, ord || undefined]; };
const SCENARIO_TFS_RAW = [
  ['TF_IJN_1','allied','第一機動部隊','第三艦隊本隊',-128,-148,145,[-45,-55],{capRatio:40,rPlan:[0,200,4]},'SHOKAKU|翔鶴|CV|翔鶴型|34|65|15|85|1|vf:零戦21型:27,vb:九九艦爆:21,vt:九七艦攻:18|SK_R1:九七式艦攻[索],SK_R2:九七式艦攻[索];ZUIKAKU|瑞鶴|CV|翔鶴型|34|65|15|85|0|vf:零戦21型:27,vb:九九艦爆:21,vt:九七艦攻:18|ZK_R1:九七式艦攻[索],ZK_R2:九七式艦攻[索];AKIZUKI|秋月|DD|秋月型|33|22|36|78;KAGERO|陽炎|DD|陽炎型|35|18|35|28;AKIGUMO|秋雲|DD|夕雲型|35|18|35|30;KAZAGUMO|風雲|DD|夕雲型|35|18|35|30;MAKIGUMO|巻雲|DD|夕雲型|35|18|35|30;YUGUMO|夕雲|DD|夕雲型|35|18|35|30'],
  ['TF_IJN_2','allied','前衛部隊','前衛部隊',-78,-95,140,[-16,-15],{formation:'line',rPlan:[0,220,6]},'HIEI|比叡|BB|金剛型|30|85|92|58|0||HE_R1:零式水上観測機,HE_R2:零式三座水偵;KIRISHIMA|霧島|BB|金剛型|30|85|92|58|0||KR_R1:零式水上観測機,KR_R2:零式三座水偵;KUMANO|熊野|CA|最上型|35|55|65|48|0||KM_R1:零式三座水偵;SUZUYA|鈴谷|CA|最上型|35|55|65|48|0||SZ_R1:零式三座水偵;CHIKUMA|筑摩|CA|利根型|35|56|64|50|0||CK_R1:零式三座水偵;CHITOSE|千歳|AV|千歳型|28|28|22|42|0||CT_OBS:零式水上観測機:11,CT_REC:零式三座水偵:7;NAGARA|長良|CL|長良型|36|30|40|36|0||NG_R1:零式水上観測機;NOWAKI|野分|DD|陽炎型|35|18|35|28;MAIKAZE|舞風|DD|陽炎型|35|18|35|28;HATSUKAZE|初風|DD|陽炎型|35|18|35|28'],
  ['TF_IJN_3','allied','支隊（龍驤隊）','龍驤支隊',-68,-48,145,[-12,8],{capRatio:30,rPlan:[0,180,2]},'RYUJO|龍驤|CVL|龍驤型|29|38|10|62|0|vf:零戦21型:24,vt:九七艦攻:9||bomb;TONE|利根|CA|利根型|35|56|64|50|0||TN_R1:零式三座水偵,TN_R2:零式三座水偵;AMATSUKAZE|天津風|DD|陽炎型|35|18|35|30;TOKITSUKAZE|時津風|DD|陽炎型|35|18|35|30'],
  ['TF_IJN_4','allied','一木支隊輸送船団','二水戦・船団',-92,-165,148,[14,24],{formation:'ring',rPlan:[0,150,2]},'JINTSU|神通|CL|川内型|35|30|42|38|0||JT_R1:零式水上観測機;MUTSUKI|睦月|DD|睦月型|34|14|26|22;YAYOI|弥生|DD|睦月型|34|14|26|22;UZUKI|卯月|DD|睦月型|34|14|26|22;KAWAKAZE|江風|DD|白露型|34|18|34|28;SUZUKAZE|涼風|DD|白露型|34|18|35|28;ISOKAZE|磯風|DD|陽炎型|35|18|35|28;KINRYU_MARU|金龍丸|AP|特設巡洋艦型|16|12|12|18;BOSTON_MARU|ぼすとん丸|AP|改T型貨物船|15|10|8|14;DAIFUKU_MARU|大福丸|AP|貨物船型|15|10|8|14'],
  ['TF_USN_11','enemy','米第11任務群','TG61.1',52,38,300,[8,18],{capRatio:45},'SARATOGA|サラトガ|CV|レキシントン級|33|65|18|92|1|vf:F4F-4:34,vb:SBD-3:37,vt:TBF-1:17|SR_R1:SBD-3 索敵隊,SR_R2:SBD-3 索敵隊;MINNEAPOLIS|ミネアポリス|CA|ニューオーリンズ級|32|58|68|68|1||MN_R1:SOC シーガル,MN_R2:SOC シーガル;NEW_ORLEANS|ニューオーリンズ|CA|ニューオーリンズ級|32|58|68|68|1||NO_R1:SOC シーガル,NO_R2:SOC シーガル;PHELPS|フェルプス|DD|ポーター級|35|18|34|55|1;FARRAGUT|ファラガット|DD|ファラガット級|36|18|34|50|1;WORDEN|ウォーデン|DD|ファラガット級|36|18|34|50|1;MACDONOUGH|マクドノー|DD|ファラガット級|36|18|34|50|1;DALE|デール|DD|ファラガット級|36|18|34|50|1'],
  ['TF_USN_16','enemy','米第16任務群','TG61.2',96,88,315,[48,42],{arriveAction:'continue',capRatio:45},'ENTERPRISE|エンタープライズ|CV|ヨークタウン級|32|60|15|95|1|vf:F4F-4:36,vb:SBD-3:37,vt:TBF-1:15|EN_R1:SBD-3 索敵隊,EN_R2:SBD-3 索敵隊;NORTH_CAROLINA|ノースカロライナ|BB|ノースカロライナ級|28|92|98|96|1||NC_R1:SOC シーガル,NC_R2:SOC シーガル;PORTLAND|ポートランド|CA|ポートランド級|32|55|64|72|1||PT_R1:SOC シーガル,PT_R2:SOC シーガル;ATLANTA|アトランタ|CL|アトランタ級|33|32|45|98|1;BALCH|バルチ|DD|ポーター級|35|18|34|55|1;MAURY|モーリー|DD|グリッドレイ級|36|18|34|50|1;BENHAM|ベンハム|DD|ベンハム級|36|18|34|52|1;ELLET|エレット|DD|ベンハム級|36|18|34|52|1;GRAYSON|グレイソン|DD|グリーブス級|35|18|34|52|1;MONSSEN|モンセン|DD|グリーブス級|35|18|34|52|1']
].map(r => [...r.slice(0, 9), r[9].split(';').map(parseShipStr)]);
const WASP_TF_RAW = ['TF_USN_18','enemy','米第18任務群','TG61.3',162,144,315,[65,55],{arriveAction:'continue',capRatio:40},'WASP|ワスプ|CV|ワスプ級|29|46|14|84|1|vf:F4F-4:29,vb:SBD-3:34,vt:TBF-1:15|WS_R1:SBD-3 索敵隊,WS_R2:SBD-3 索敵隊;SAN_FRANCISCO|サンフランシスコ|CA|ニューオーリンズ級|32|58|68|68|1||SF_R1:SOC シーガル,SF_R2:SOC シーガル;SALT_LAKE_CITY|ソルトレイクシティ|CA|ペンサコーラ級|32|50|66|64|1||SL_R1:SOC シーガル,SL_R2:SOC シーガル;SAN_JUAN|サンフアン|CL|アトランタ級|33|32|45|96|1;FARENHOLT|ファレンホルト|DD|ベンソン級|36|18|34|52|1;AARON_WARD|アーロン・ワード|DD|グリーブス級|35|18|34|52|1;STACK|スタック|DD|ベンハム級|36|18|34|52|1;SELFRIDGE|セルフリッジ|DD|ポーター級|35|18|34|55|1;LANG|ラング|DD|ベンハム級|35|18|34|52|1;STERETT|ステレット|DD|ベンハム級|35|18|34|52|1'.split(';').map(parseShipStr)];
const SOLOMON_SCENARIO_PAYLOAD = { turn: 1, hour: 5, fogOfWar: true, taskForces: SCENARIO_TFS_RAW, waspReinforcement: WASP_TF_RAW };
