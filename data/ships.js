(function(global) {
  const rngRandom = global.SolomonRng.randomOrFallback;
  // 被弾内訳の厳密記録: 艦ごとの累積台帳 damageLedger[category]={hits,dmg}。
  // 作戦報告は戦闘前スナップショットとの差分で内訳を出す（ログ推定は使わない）。
  // カテゴリ: gun砲撃 torp魚雷 bomb爆弾 strafe機銃掃射 depth爆雷 mine機雷
  //           fire火災 flood浸水 explosion誘爆・爆発 otherその他
  const DAMAGE_CATEGORIES = global.SolomonConstants.DAMAGE_CATEGORIES; // 正本: game/constants.js
  const HIT_KIND_CATEGORY = { shell:'gun', torpedo:'torp', limpet:'torp', bomb:'bomb', nearMiss:'bomb', depthCharge:'depth', strafe:'strafe', mine:'mine' };
  function recordShipDamage(ship, category, hits, dmg) {
    if (!ship) return;
    const cat = DAMAGE_CATEGORIES.includes(category) ? category : 'other';
    if (!ship.damageLedger || typeof ship.damageLedger !== 'object') ship.damageLedger = {};
    const rec = ship.damageLedger[cat] || (ship.damageLedger[cat] = { hits: 0, dmg: 0 });
    rec.hits += Math.max(0, Math.round(hits || 0));
    rec.dmg += Math.max(0, Math.round(dmg || 0));
  }
  const partsHpTotal = (ship) => (ship.parts || []).reduce((a, x) => a + Math.max(0, x.hp || 0), 0);
  const FLEET_SIZE_RULES = { defaultMaxShips: 20, absoluteMaxShips: 25, eraLimits: { 1935: 12, 1939: 16, 1942: 20, 1945: 25 } };

  const SHIP_ROLE_DEFS = {
    CV:  { name: '航空母艦', short: '空母', catalogGroup: 'CV', canOperateSeaplanes: false, canCounterFlood: true },
    CVL: { name: '軽空母', short: '軽空母', catalogGroup: 'CV', canOperateSeaplanes: false, canCounterFlood: true },
    CVE: { name: '護衛空母', short: '護衛空母', catalogGroup: 'CV', canOperateSeaplanes: false, canCounterFlood: false },
    DE:  { name: '護衛駆逐艦', short: '護衛駆逐', catalogGroup: 'DD', canOperateSeaplanes: false, canCounterFlood: false },
    BB:  { name: '戦艦', short: '戦艦', catalogGroup: 'BB', canOperateSeaplanes: true, canCounterFlood: true },
    CA:  { name: '重巡洋艦', short: '重巡', catalogGroup: 'CA', canOperateSeaplanes: true, canCounterFlood: true },
    CL:  { name: '軽巡洋艦', short: '軽巡', catalogGroup: 'CL', canOperateSeaplanes: true, canCounterFlood: true },
    DD:  { name: '駆逐艦', short: '駆逐', catalogGroup: 'DD', canOperateSeaplanes: false, canCounterFlood: false },
    CS:  { name: '水上機母艦', short: '水母', catalogGroup: 'AUX', canOperateSeaplanes: true, canCounterFlood: true },
    AV:  { name: '飛行艇・特設水母', short: '特水母', catalogGroup: 'AUX', canOperateSeaplanes: true, canSupportFlyingBoats: true, canCounterFlood: true },
    AS:  { name: '潜水母艦', short: '潜母', catalogGroup: 'AUX', canOperateSeaplanes: false, canResupplySubs: true, canCounterFlood: true },
    AR:  { name: '工作艦', short: '工作艦', catalogGroup: 'AUX', canOperateSeaplanes: false, canCounterFlood: true },
    AO:  { name: '油槽船・給油艦', short: '油槽船', catalogGroup: 'AUX', canOperateSeaplanes: false, canCounterFlood: false },
    AF:  { name: '給糧艦', short: '給糧艦', catalogGroup: 'AUX', canOperateSeaplanes: false, canCounterFlood: false },
    LSV: { name: '陸軍特殊船', short: '特殊船', catalogGroup: 'AUX', canOperateSeaplanes: false, canCounterFlood: false },
    AMC: { name: '特設巡洋艦', short: '特設巡', catalogGroup: 'AUX', canOperateSeaplanes: true, canCounterFlood: false },
    APD: { name: '高速輸送艦', short: '高速輸送', catalogGroup: 'AUX', canOperateSeaplanes: false, canCounterFlood: false },
    PB:  { name: '哨戒・砲艦艇', short: '哨戒・砲艦', catalogGroup: 'AUX', canOperateSeaplanes: false, canCounterFlood: false },
    TP:  { name: '輸送船', short: '輸送船', catalogGroup: 'AUX', canOperateSeaplanes: false, canCounterFlood: false },
    SS:  { name: '潜水艦・潜航艇', short: '潜水艦', catalogGroup: 'SS', canOperateSeaplanes: true, canCounterFlood: false }
  };

  const FORMATION_ROWS = [
    ['ring', '輪型陣', '輪型', 0.90, 1.05, 1.30, 1.15, 1.00, 0.75, 0.75, 0.85, 1.10, '対空防御重視（対空+30%・直掩+15%／速力-10%・砲雷撃-25%）'],
    ['line_ahead', '単縦陣', '単縦', 1.00, 1.00, 0.85, 0.95, 0.95, 1.25, 1.20, 1.10, 0.90, '砲雷撃決戦重視（砲撃+25%・魚雷+20%／対空-15%）'],
    ['double_column', '複縦陣', '複縦', 1.00, 1.00, 1.00, 1.00, 1.00, 1.00, 1.00, 1.00, 1.15, '標準警戒航行（バランス型・対潜警戒+15%）'],
    ['echelon', '梯形陣', '梯形', 1.05, 1.10, 0.80, 0.90, 1.00, 1.10, 1.30, 1.25, 0.85, '夜戦・強襲突撃（魚雷+30%・夜戦命中+25%・速力+5%／対空-20%）'],
    ['dispersed', '散開陣', '散開', 0.95, 1.05, 0.75, 0.95, 1.25, 0.70, 0.70, 0.75, 1.20, '空襲・雷撃回避（被弾率-25%・対潜+20%／対空-25%・砲雷撃-30%）']
  ];
  const FLEET_FORMATIONS = Object.fromEntries(FORMATION_ROWS.map(([key, name, short, speedMul, fuelMul, aaMul, capMul, evasionMul, gunMul, torpMul, nightHitMul, aswMul, desc]) => [
    key, { key, name, short, speedMul, fuelMul, aaMul, capMul, evasionMul, gunMul, torpMul, nightHitMul, aswMul, desc }
  ]));

  function getFormationSpec(key, doctrineState = null) {
    // 改竄セーブの formation='toString' 等で継承プロパティを陣形と誤認し
    // aswMul 等が undefined→NaN になるのを防ぐ（未知陣形は複縦陣）
    const base = (key && Object.hasOwn(FLEET_FORMATIONS, key)
      ? FLEET_FORMATIONS[key] : null) || FLEET_FORMATIONS.double_column;
    const b = doctrineState?.formationBonuses?.[base.key];
    if (!b) return base;
    const mul = (v, m) => Number((v * (m || 1)).toFixed(3));
    return { ...base, aaMul: mul(base.aaMul, b.aaMul), capMul: mul(base.capMul, b.capMul), gunMul: mul(base.gunMul, b.gunMul), torpMul: mul(base.torpMul, b.torpMul), nightHitMul: mul(base.nightHitMul, b.nightHitMul), evasionMul: mul(base.evasionMul, b.evasionMul), aswMul: mul(base.aswMul, b.aswMul) };
  }

  const PART_TYPES = {
    bridge: { label: '艦橋・司令塔', zone: 'upper', fragility: 1.35 }, mainGun: { label: '主砲・甲板砲', zone: 'upper', fragility: 0.95 },
    secGun: { label: '副砲・高角', zone: 'upper', fragility: 1.40 }, torpedo: { label: '魚雷発射管', zone: 'upper', fragility: 1.50 },
    hangar: { label: '甲板・格納', zone: 'upper', fragility: 1.35 }, magazine: { label: '弾薬・魚雷庫', zone: 'lower', fragility: 0.95 },
    engine: { label: '機関室', zone: 'lower', fragility: 0.92 }, generator: { label: '発電・蓄電池', zone: 'lower', fragility: 1.15 },
    hull: { label: '船体・耐圧殻', zone: 'lower', fragility: 1.05 }, propulsion: { label: '推進・潜舵', zone: 'lower', fragility: 1.25 },
    boiler: { label: '缶室', zone: 'lower', fragility: 1.05 }, fuel: { label: '燃料タンク', zone: 'lower', fragility: 1.20 },
    steering: { label: '舵取機室', zone: 'lower', fragility: 1.10 }, comms: { label: '通信・射撃指揮', zone: 'upper', fragility: 1.45 },
    damageControl: { label: '応急指揮所', zone: 'upper', fragility: 1.30 }
  };

  const RAW_LAYOUTS = {
    bb: 'mg1:1番主砲:mainGun:fore:center:28|mg2:2番主砲:mainGun:fore:center:28|brg:艦橋:bridge:fore:center:22|sec_p:左舷副砲・高角砲:secGun:mid:port:10|sec_s:右舷副砲・高角砲:secGun:mid:starboard:10|mg3:3番主砲:mainGun:aft:center:28|mg4:4番主砲:mainGun:aft:center:28|mag_f:前部弾薬庫:magazine:fore:center:30|hull_fp:前部左舷船体:hull:fore:port:12|hull_fs:前部右舷船体:hull:fore:starboard:12|eng1:第1機関室:engine:mid:port:30|eng2:第2機関室:engine:mid:starboard:30|gen1:第1発電機:generator:mid:port:25|gen2:第2発電機:generator:mid:starboard:25|mag_a:後部弾薬庫:magazine:aft:center:30|hull_ap:後部左舷船体:hull:aft:port:12|hull_as:後部右舷船体:hull:aft:starboard:12|prop:スクリュー・舵:propulsion:aft:center:14|blr1:第1缶室:boiler:mid:port:24|blr2:第2缶室:boiler:mid:starboard:24|fuel1:前部燃料タンク:fuel:fore:center:14|fuel2:後部燃料タンク:fuel:aft:center:14|steer:舵取機室:steering:aft:center:16|comms:通信・射撃指揮所:comms:fore:center:18|dc:応急指揮所:damageControl:mid:center:14',
    cv: 'hng_f:前部甲板/格納:hangar:fore:center:6|brg:艦橋:bridge:fore:starboard:6|sec_fp:前部左舷高角砲:secGun:fore:port:4|sec_fs:前部右舷高角砲:secGun:fore:starboard:4|hng_a:後部甲板/格納:hangar:aft:center:6|sec_ap:後部左舷高角砲:secGun:aft:port:4|sec_as:後部右舷高角砲:secGun:aft:starboard:4|mag_f:前部弾薬庫:magazine:fore:center:15|hull_fp:前部左舷船体:hull:fore:port:5|hull_fs:前部右舷船体:hull:fore:starboard:5|eng1:第1機関室:engine:mid:port:12|eng2:第2機関室:engine:mid:starboard:12|gen1:第1発電機:generator:mid:port:10|gen2:第2発電機:generator:mid:starboard:10|mag_a:後部弾薬庫:magazine:aft:center:15|hull_ap:後部左舷船体:hull:aft:port:5|hull_as:後部右舷船体:hull:aft:starboard:5|prop:スクリュー・舵:propulsion:aft:center:6|blr1:第1缶室:boiler:mid:port:9|blr2:第2缶室:boiler:mid:starboard:9|fuel1:航空燃料タンク:fuel:mid:center:6|fuel2:艦用燃料タンク:fuel:aft:center:7|steer:舵取機室:steering:aft:center:6|comms:通信・発着艦指揮:comms:fore:starboard:5|dc:応急指揮所:damageControl:mid:center:5',
    cvl: 'hng_f:前部甲板/格納:hangar:fore:center:4|brg:艦橋:bridge:fore:starboard:4|sec_p:左舷高角砲群:secGun:mid:port:3|sec_s:右舷高角砲群:secGun:mid:starboard:3|hng_a:後部甲板/格納:hangar:aft:center:4|mag_f:弾薬庫:magazine:fore:center:10|hull_p:左舷船体:hull:mid:port:4|hull_s:右舷船体:hull:mid:starboard:4|eng1:第1機関室:engine:mid:port:8|eng2:第2機関室:engine:mid:starboard:8|gen1:発電機:generator:mid:center:7|prop:スクリュー・舵:propulsion:aft:center:5',
    ca: 'mg1:1・2番主砲群:mainGun:fore:center:6|mg2:3番主砲塔:mainGun:fore:center:6|brg:艦橋:bridge:fore:center:6|sec_p:左舷高角砲・機銃:secGun:mid:port:4|sec_s:右舷高角砲・機銃:secGun:mid:starboard:4|torp:魚雷発射管:torpedo:mid:center:3|mg3:後部主砲群:mainGun:aft:center:6|mag_f:前部弾薬庫:magazine:fore:center:13|hull_p:左舷船体:hull:mid:port:5|hull_s:右舷船体:hull:mid:starboard:5|eng1:第1機関室:engine:mid:port:12|eng2:第2機関室:engine:mid:starboard:12|gen1:第1発電機:generator:mid:port:10|gen2:第2発電機:generator:mid:starboard:10|mag_a:後部弾薬庫:magazine:aft:center:13|prop:スクリュー・舵:propulsion:aft:center:5|blr1:缶室:boiler:mid:center:10|fuel1:燃料タンク:fuel:mid:center:6|steer:舵取機室:steering:aft:center:6|comms:通信・射撃指揮:comms:fore:center:5|dc:応急指揮所:damageControl:mid:center:5',
    ca_tone: 'mg1:1・2番主砲群:mainGun:fore:center:6|mg2:3・4番主砲群:mainGun:fore:center:6|brg:艦橋:bridge:fore:center:6|sec_p:左舷高角砲・機銃:secGun:mid:port:4|sec_s:右舷高角砲・機銃:secGun:mid:starboard:4|torp:魚雷発射管:torpedo:mid:center:3|hng_a:水上機作業甲板:hangar:aft:center:3|mag_f:前部弾薬庫:magazine:fore:center:13|hull_p:左舷船体:hull:mid:port:5|hull_s:右舷船体:hull:mid:starboard:5|eng1:第1機関室:engine:mid:port:12|eng2:第2機関室:engine:mid:starboard:12|gen1:第1発電機:generator:mid:port:10|gen2:第2発電機:generator:mid:starboard:10|prop:スクリュー・舵:propulsion:aft:center:5',
    cl: 'mg1:前部主砲:mainGun:fore:center:3|brg:艦橋:bridge:fore:center:3|sec_p:左舷高角砲・機銃:secGun:mid:port:2|sec_s:右舷高角砲・機銃:secGun:mid:starboard:2|torp1:前部魚雷発射管:torpedo:mid:port:2|torp2:後部魚雷発射管:torpedo:mid:starboard:2|mg2:後部主砲:mainGun:aft:center:3|mag_f:弾薬庫:magazine:fore:center:6|eng1:機関室:engine:mid:center:6|gen1:発電機:generator:mid:center:5|hull_p:左舷船体:hull:mid:port:3|hull_s:右舷船体:hull:mid:starboard:3|prop:スクリュー・舵:propulsion:aft:center:3|blr1:缶室:boiler:mid:center:5|fuel1:燃料タンク:fuel:mid:center:4|steer:舵取機室:steering:aft:center:4|comms:通信・射撃指揮:comms:fore:center:3',
    cl_aa: 'mg1:前部両用砲群:mainGun:fore:center:4|brg:艦橋:bridge:fore:center:4|sec_p:左舷対空機銃群:secGun:mid:port:3|sec_s:右舷対空機銃群:secGun:mid:starboard:3|torp1:左舷魚雷発射管:torpedo:mid:port:2|torp2:右舷魚雷発射管:torpedo:mid:starboard:2|mg2:後部両用砲群:mainGun:aft:center:4|mag_f:弾薬庫:magazine:fore:center:7|eng1:機関室:engine:mid:center:7|gen1:発電機:generator:mid:center:6|hull_p:左舷船体:hull:mid:port:3|hull_s:右舷船体:hull:mid:starboard:3|prop:スクリュー・舵:propulsion:aft:center:3',
    dd: 'mg1:前部主砲:mainGun:fore:center:1|brg:艦橋:bridge:fore:center:1|sec_f:前部対空機銃:secGun:fore:center:1|sec_a:後部対空機銃:secGun:aft:center:1|torp1:1番魚雷発射管:torpedo:mid:center:1|torp2:2番魚雷発射管:torpedo:mid:center:1|mg2:後部主砲:mainGun:aft:center:1|mag_f:弾薬庫:magazine:fore:center:2|eng1:機関室:engine:mid:center:2|gen1:発電機:generator:mid:center:2|hull_p:左舷船体:hull:mid:port:1|hull_s:右舷船体:hull:mid:starboard:1|prop:スクリュー・舵:propulsion:aft:center:1|blr1:缶室:boiler:mid:center:2|fuel1:燃料タンク:fuel:mid:center:2|steer:舵取機室:steering:aft:center:2',
    pb: 'mg1:1番12cm砲:mainGun:fore:center:1|brg:艦橋:bridge:fore:center:1|sec_m:25mm対空機銃:secGun:mid:center:1|mg2:2番12cm砲:mainGun:aft:center:1|mag_f:弾薬・爆雷庫:magazine:fore:center:2|eng1:機関室:engine:mid:center:2|gen1:発電機:generator:mid:center:1|hull_p:左舷船体:hull:mid:port:1|hull_s:右舷船体:hull:mid:starboard:1|hull_a:大発・揚陸区画:hull:aft:center:1|prop:スクリュー・舵:propulsion:aft:center:1',
    aux: 'brg:艦橋:bridge:fore:center:1|sec_m:自衛火器:secGun:mid:center:1|hull_p:左舷船倉:hull:mid:port:1|eng1:機関室:engine:mid:center:2|gen1:発電機:generator:mid:center:1|hull_s:右舷船倉:hull:mid:starboard:1|prop:スクリュー・舵:propulsion:aft:center:1',
    lsv: 'brg:艦橋:bridge:fore:center:2|sec_p:左舷高角・機銃:secGun:mid:port:2|sec_s:右舷高角・機銃:secGun:mid:starboard:2|hng_a:格納甲板・大発庫:hangar:aft:center:2|hull_p:左舷船体:hull:mid:port:2|eng1:機関室:engine:mid:center:2|gen1:発電機:generator:mid:center:1|hull_s:右舷船体:hull:mid:starboard:2|prop:スクリュー・舵:propulsion:aft:center:1',
    ss: 'torp:艦首魚雷発射管:torpedo:fore:center:2|brg:司令塔・潜望鏡:bridge:mid:center:3|mg1:甲板砲・機銃:mainGun:aft:center:1|mag_f:前部魚雷庫:magazine:fore:center:2|gen1:主蓄電池室:generator:mid:center:2|hull_p:耐圧船殻・バラスト:hull:mid:center:3|eng1:ディーゼル・電動機:engine:aft:center:2|prop:推進器・潜舵:propulsion:aft:center:1',
    ss_midget: 'torp:艦首魚雷/爆雷:torpedo:fore:center:1|brg:小型司令塔:bridge:mid:center:1|gen1:蓄電池区画:generator:mid:center:1|hull_p:小型耐圧殻:hull:mid:center:1|prop:電動推進・潜舵:propulsion:aft:center:1'
  };
  [['cv_us', 'cv'], ['bb_us', 'bb'], ['bb_uk', 'bb'], ['ca_mogami', 'ca'], ['ca_furutaka', 'ca'], ['ca_us', 'ca'], ['ca_us_4t', 'ca'], ['cl_sendai', 'cl'], ['cl_yubari', 'dd'], ['dd_us', 'dd'], ['dd_us_1f', 'dd']].forEach(([a, b]) => { RAW_LAYOUTS[a] = RAW_LAYOUTS[b]; });

  const LAYOUT_TEMPLATES = Object.fromEntries(
    Object.entries(RAW_LAYOUTS).map(([k, str]) => [k, str.split('|').map((row) => { const [id, label, type, pos, side, armor] = row.split(':'); return [id, label, type, pos, side, Number(armor)]; })])
  );

  const mkClass = (owner, name, role, layout, [ecoKt, cruiseKt, maxKt], [aa, asw, cargo, landingCraftCap], [buoyancy, torpedoDefense, airCap], [surfaceRadarNm, airRadarNm], [gunPower, gunPen, torpPower], refitOptions, note, armament, weaponLabels, extra = {}) => ({
    owner, name, role, layout, ecoKt, cruiseKt, maxKt, aa, asw, cargo, landingCraftCap, buoyancy, torpedoDefense, airCap, surfaceRadarNm, airRadarNm, gunPower, gunPen, torpPower, refitOptions, note, armament, weaponLabels, ...extra
  });

  const AUX_LABELS = { brg: '艦橋', sec_m: '自衛・防空火器', hull_p: '左舷船倉/タンク', hull_s: '右舷船倉/タンク', eng1: '機関室' };
  // dev = 兵器開発ノード生成仕様 [seq, 設計開始年, 開発日数, tier, col, 前提キー, 上書き{key,name,desc,exclusive}?]（data/tech-tree.js が生成）
  // extra.catalogYear: 建造解禁年（minYear）と識別図譜への掲載年がずれる既存艦用
  // （例: イーグルは1935年実在だが極東再派遣は1937年のため建造解禁のみ1937年）
  const mkBuild = (minYear, buildDays, cost, prefix, reqTech = null, dev = null, extra = null) => ({ minYear, buildDays, cost, prefix, ...(reqTech ? { reqTech } : {}), ...(dev ? { dev } : {}), ...(extra || {}) });
  // 派生艦級の生成（全体点検2026-12-29: ships-jp/ships-alliesの2重複を集約）。
  // 土台の掲載年・改装後イラスト切替条件は継承しない。改装専用（noDev）は
  // 開発ノードを作らない（研究しても何も解禁しない無駄遣い先になるため）。
  const deriveShipVariantFrom = (table, baseKey, name, note, overrides, buildSpec) => {
    const base = table[baseKey];
    const { buildCostScale = 1, buildDays, ...rest } = overrides || {};
    const out = { ...base, name, note,
      armament: { ...(base.armament || {}) }, weaponLabels: { ...(base.weaponLabels || {}) },
      refitOptions: [...(base.refitOptions || [])] };
    for (const [k, v] of Object.entries(rest)) {
      if (v === null) delete out[k]; else out[k] = v;
    }
    if (rest.catalogYear == null && out.catalogYear && out.catalogYear < buildSpec.minYear) delete out.catalogYear;
    if (rest.artRefitMod == null) delete out.artRefitMod;
    if (rest.artEraSwitchYear == null) delete out.artEraSwitchYear;
    const bb = base.build || {};
    out.build = buildSpec.noDev
      ? mkBuild(buildSpec.minYear, buildDays || bb.buildDays || 120,
        (bb.cost || [200, 180, 320]).map((x) => Math.round(x * buildCostScale)), name)
      : mkBuild(buildSpec.minYear, buildDays || bb.buildDays || 120,
        (bb.cost || [200, 180, 320]).map((x) => Math.round(x * buildCostScale)), name, buildSpec.reqTech,
        [buildSpec.seq, buildSpec.designYear, buildSpec.devDays, buildSpec.tier, buildSpec.col, buildSpec.prereq]);
    return out;
  };

  // プロトタイプなし辞書: 改竄セーブの classKey='toString'/'__proto__' 等が
  // 継承プロパティを艦級と誤認され、個別電探99nm等が有効化されるのを防ぎ、
  // 未知艦級（基礎値・電探なし）として扱う
  const SHIP_CLASSES = Object.create(null);
  function registerShipClasses(mapObj) {
    if (!mapObj || typeof mapObj !== 'object') return;
    Object.entries(mapObj).forEach(([key, cls]) => {
      if (cls && typeof cls === 'object') normalizeAaConsistency(key, cls);
    });
    Object.assign(SHIP_CLASSES, mapObj);
  }

  const REFIT_PRESETS = {
    cv_flush_deck: { label: '一段全通甲板大改装（正規空母化）', kind: 'refit', minYear: 1935, days: 540, deltaCruiseKt: 2, deltaMaxKt: 2, deltaAa: 6, deltaAsw: 1, deltaCargo: 0, deltaAirCap: 12, secGunLabel: '高角砲・25mm機銃', convertMap: { akagi_3deck_cv: 'akagi_cv', kaga_3deck_cv: 'kaga_cv' } },
    bb_fast_refit: { label: '第二次近代化改装（機関換装・高速戦艦化）', kind: 'refit', minYear: 1935, days: 450, deltaCruiseKt: 2, deltaMaxKt: 3, deltaAa: 4, deltaAsw: 0, deltaCargo: 0, deltaAirCap: 1, convertMap: { kongo_1935_bb: 'kongo_bb' } },
    ca_20cm_refit: { label: '20.3cm主砲換装（重巡洋艦化）', kind: 'refit', minYear: 1938, reqTech: 'jp_nav_treaty_exit', deltaCruiseKt: 0, deltaMaxKt: 0, deltaAa: 0, deltaAsw: 0, deltaCargo: 0, deltaGunPower: 8, deltaGunPen: 5, convertMap: { mogami_cl: 'mogami_ca' } },
    apd_transport: { label: '高速輸送艦改装(APD)', kind: 'refit', minYear: 1940, reqTech: ['jp_arm_landing_1937', 'us_amphib_doctrine_dev'], deltaCruiseKt: -1, deltaMaxKt: -5, deltaAa: 2, deltaAsw: 0, deltaCargo: 4, deltaLandingCraft: 3 },
    // 米英艦向け1942年中間対空増備（2026-12-25 判断1）: 1942年の20mm
    // エリコン大量搭載と40mmボフォース換装開始を表す中間段階。後段の
    // 1943年型・1944年型を施工するとその到達値へ吸収され、到達値は
    // 従来と変わらない（getShipEffectiveStats の吸収計算が正本）。
    aa_1942: { label: '対空機銃増備（1942年中間段階）', kind: 'refit', minYear: 1942, reqTech: ['us_bofors_oerlikon'], deltaCruiseKt: 0, deltaAa: 4, deltaAsw: 0, deltaCargo: 0, secGunLabel: '20mm機銃増設' },
    // レキシントン級専用1942年改装（2026-12-28）: 汎用中間増備（18日）では
    // 20.3cm連装砲塔4基8門の撤去と12.7cm/38連装・単装計16門への換装を
    // 表せないため専用化する。工期60日はサラトガの工廠滞在（雷撃修理込み
    // 約3か月半）から修理分を除いた抽象化。効果は対空16→20で、後段の
    // 1943年型・1944年型施工時はその到達値へ吸収される（到達32は不変）。
    // 1943年型・1944年型はこの改装を前提条件とし、60日工事を迂回できない
    // （REFIT_PREREQUISITES_BY_CLASS が正本）。
    lexington_aa_refit_1942: { label: '20.3cm砲塔撤去・12.7cm両用砲換装（1942年改装）', kind: 'refit', minYear: 1942, days: 60, reqTech: ['us_bofors_oerlikon'], deltaCruiseKt: 0, deltaAa: 4, deltaAsw: 0, deltaCargo: 0, secGunLabel: '12.7cm連装・単装両用砲・28mm／20mm機銃', cost: { iron: 180, cement: 100, ammo: 140, skilled: 650 } },
    aa_1943: { label: '対空兵装強化（第一段階）', kind: 'refit', minYear: 1943, reqTech: ['jp_25mm_aa_net', 'us_bofors_oerlikon'], deltaCruiseKt: 0, deltaAa: 6, deltaAsw: 0, deltaCargo: 0, secGunLabel: '25mm三連装機銃増設' },
    aa_1944: { label: '対空機銃増設（第二段階）', kind: 'refit', minYear: 1944, reqTech: ['jp_25mm_aa_net', 'us_bofors_oerlikon'], deltaCruiseKt: 0, deltaAa: 10, deltaAsw: 0, deltaCargo: 0, secGunLabel: '25mm三連装機銃群' },
    asw_upgrade: { label: '対潜爆雷・電探強化', kind: 'refit', minYear: 1942, reqTech: ['jp_nav_type3_dc', 'us_hedgehog_asw'], deltaCruiseKt: 0, deltaAa: 2, deltaAsw: 0, deltaCargo: 0 }, // deltaAswは艦種別表 ASW_REFIT_DELTA_BY_ROLE が正本
    aa_defense: { label: '対空機銃換装・増設（中間増備）', kind: 'fieldMod', minYear: 1938, deltaCruiseKt: 0, deltaAa: 4, deltaAsw: 0, deltaCargo: -1, secGunLabel: '25mm連装機銃' },
    // 年代別艦級（改装前仕様）から改装後仕様への大改装
    ise_modernize: { label: '近代化大改装（機関換装・対空兵装増備）', kind: 'refit', minYear: 1935, days: 540, deltaCruiseKt: 1, deltaMaxKt: 2, deltaAa: 7, deltaAsw: 0, deltaCargo: 0, deltaAirCap: 1, secGunLabel: '14cm単装副砲・12.7cm高角砲・25mm機銃', convertMap: { ise_1935_bb: 'ise_bb' } },
    fuso_aa_refit: { label: '対空兵装増備改装', kind: 'refit', minYear: 1936, days: 270, deltaCruiseKt: 1, deltaMaxKt: 1, deltaAa: 6, deltaAsw: 0, deltaCargo: 0, deltaAirCap: 1, secGunLabel: '15cm単装副砲・12.7cm高角砲・25mm機銃', convertMap: { fuso_1935_bb: 'fuso_bb' } },
    // 扶桑型対空強化（2026-12-20）: ②→③の変換。汎用aa_1944は扶桑型
    // 3時期とも refitOptions から外し二重計上を防ぐ。工期45日・費用は
    // 機銃・電探の増設に見合う個別指定（大改装固定費より軽い）。
    fuso_aa_refit_1944: { label: '対空強化改装（25mm機銃大量増設・電探装備）', kind: 'refit', minYear: 1944, days: 45, reqTech: 'jp_25mm_aa_net', deltaCruiseKt: 0, deltaMaxKt: 0, deltaAa: 12, deltaAsw: 0, deltaCargo: 0, secGunLabel: '15cm単装副砲・12.7cm高角砲・25mm機銃群', cost: { iron: 120, cement: 80, ammo: 90, skilled: 450 }, convertMap: { fuso_bb: 'fuso_1944_bb' } },
    // 香取型対潜掃討艦改装（2026-12-23）: 鹿島・香椎が1944年に爆雷約300個・
    // 片舷式投射機8基・投下軌道2条を装備し、魚雷発射管を撤去して高角砲と
    // 22号電探を増備した史実改装。汎用 asw_upgrade（1942年・艦種別逓減）では
    // 時期・規模・魚雷撤去を表せないため変換型艦級 katori_asw_cl へ移す。
    // 工期60日・費用は個別指定。delta は変換前後の差分（対潜0→14・対空+4）。
    katori_asw_refit: { label: '対潜掃討艦改装（爆雷約300個・魚雷撤去）', kind: 'refit', minYear: 1944, days: 60, reqTech: 'jp_nav_type3_dc', deltaCruiseKt: 0, deltaMaxKt: 0, deltaAa: 4, deltaAsw: 14, deltaCargo: 0, secGunLabel: '12.7cm連装高角砲・25mm機銃', cost: { iron: 140, cement: 90, ammo: 120, skilled: 550 }, convertMap: { katori_cl: 'katori_asw_cl' } },
    // 鳳翔の飛行甲板延長（2026-12-23）: 1944年3月27日〜4月26日に
    // 168.25mから180.8mへ延長し、昇降機・着艦制動装置・滑走制止装置を
    // 更新した史実工事。格納庫は増えないため搭載機21は維持し、1940〜42年に
    // 撤去済みの14cm砲・8cm高角砲と25mm機銃群への換装を変換先諸元へ吸収する。
    // deltaは変換前後の差分（対空6→12・砲撃8→0）。工期31日・費用は個別指定。
    hosho_deck_extension_1944: { label: '飛行甲板延長改装（180.8m・昇降機／着艦装置更新）', kind: 'refit', minYear: 1944, days: 31, deltaCruiseKt: 0, deltaMaxKt: 0, deltaAa: 6, deltaAsw: 0, deltaCargo: 0, deltaAirCap: 0, deltaGunPower: -8, secGunLabel: '25mm機銃群', cost: { iron: 110, cement: 70, ammo: 40, skilled: 420 }, convertMap: { hosho_cv: 'hosho_1944_cv' } },
    // 伊勢型航空戦艦化（2026-12-23 改装経路第1段階）: 伊勢は1942年12月23日〜
    // 1943年9月5日（256日）、日向は1943年5月2日〜11月30日（212日）に
    // 5・6番砲塔を撤去し後部飛行甲板・射出機2基を増設した。
    // 工期256日は伊勢の実工期で、180日以上のため船台を占有する。
    // 解禁1943年は年単位の抽象化（1942年解禁だとミッドウェー前着手になる）。
    // 搭載22機は瑞雲・彗星の計画値で、史実では実戦搭載がなかったため
    // 実戦投入できる抽象化として図鑑に明記する。生涯上限2隻（cappedTarget）。
    // deltaは変換前後の差分（対空15→24・搭載2→22・砲撃84→56）。
    ise_hybrid_refit: { label: '航空戦艦化大改装（後部砲塔撤去・飛行甲板／射出機増設）', kind: 'refit', minYear: 1943, days: 256, deltaCruiseKt: 0, deltaMaxKt: 0, deltaAa: 9, deltaAsw: 0, deltaCargo: 0, deltaAirCap: 20, deltaGunPower: -28, secGunLabel: '12.7cm連装高角砲・25mm機銃', cost: { iron: 480, cement: 280, ammo: 200, skilled: 1600 }, cappedTarget: true, convertMap: { ise_bb: 'ise_hybrid_bb' } },
    // 北上型重雷装改装（2026-12-23 改装経路第1段階）: 北上・大井は1941年に
    // 61cm四連装魚雷10基40門の重雷装艦へ改装された（実工期は北上約125日・
    // 大井約76日。工期90日はその中間の抽象化）。変換元は球磨型汎用艦級で、
    // 艦名では縛らず生涯上限2隻（cappedTarget）で史実隻数を守る。
    // deltaは変換前後の差分（対空9→12・魚雷52→92・砲撃23→14・搭載1→0）。
    kitakami_torpedo_refit: { label: '重雷装巡洋艦改装（61cm四連装魚雷10基40門）', kind: 'refit', minYear: 1941, days: 90, deltaCruiseKt: 0, deltaMaxKt: 0, deltaAa: 3, deltaAsw: 0, deltaCargo: 0, deltaAirCap: -1, deltaGunPower: -9, secGunLabel: '25mm連装機銃', cost: { iron: 160, cement: 90, ammo: 140, skilled: 600 }, cappedTarget: true, convertMap: { kuma_cl: 'kitakami_torpedo_cl' } },
    myoko_2nd_refit: { label: '第一次・第二次改装一括（20.3cm砲・四連装魚雷16門）', kind: 'refit', minYear: 1935, days: 360, deltaCruiseKt: 0, deltaMaxKt: 0, deltaAa: 5, deltaAsw: 0, deltaCargo: 0, deltaGunPower: 4, secGunLabel: '12.7cm連装高角砲・25mm機銃', convertMap: { myoko_1935_ca: 'myoko_ca' } },
    takao_modernize: { label: '近代化改装（高角砲・四連装魚雷換装）', kind: 'refit', minYear: 1937, days: 360, deltaCruiseKt: 0, deltaMaxKt: 0, deltaAa: 5, deltaAsw: 0, deltaCargo: 0, secGunLabel: '12.7cm連装高角砲・25mm機銃', convertMap: { takao_early_ca: 'takao_ca' } },
    // 大和型3時期（2026-12-20）: ②90日・③45日は本人の指定。汎用aa_1944は
    // 3時期とも refitOptions から外し、変換後も+10が残る二重計上を防ぐ。
    // 変換型プリセットの delta は表示・推定には使われず、完了時に mods へ
    // 残らないため実効値にも加算されない（到達値は変換先艦級の諸元が正本。
    // delta は①から変換した場合の差分として置く）。
    yamato_aa_refit_1944: { label: '対空兵装大改装（両舷副砲撤去・高角砲／機銃増備・13号電探追加）', kind: 'refit', minYear: 1944, days: 90, reqTech: 'jp_25mm_aa_net', deltaCruiseKt: 0, deltaMaxKt: 0, deltaAa: 14, deltaAsw: 0, deltaCargo: 0, deltaGunPower: -2, secGunLabel: '12.7cm高角砲・25mm機銃群', convertMap: { yamato_bb: 'yamato_1944_bb' } },
    yamato_final_refit_1945: { label: '最終対空増備（25mm機銃大量増設・水上偵察機ほぼ降ろす）', kind: 'refit', minYear: 1945, days: 45, deltaCruiseKt: 0, deltaMaxKt: 0, deltaAa: 4, deltaAsw: 0, deltaCargo: 0, deltaAirCap: -6, secGunLabel: '12.7cm高角砲・25mm機銃群', convertMap: { yamato_1944_bb: 'yamato_1945_bb' } },
    // 大和型の空母化（信濃型への転換）: 信濃は1940年起工・1942年半ばに空母化決定、
    // 1944年10月進水・11月竣工（未完成）で、船体が未完成の段階からの転換でも
    // 約2年半を要した。完成済み戦艦からの転換は主砲塔撤去・格納庫／飛行甲板新設を
    // 含むため900日（約2年半）とし、費用も大改装固定費ではなく個別指定する。
    // 必須技術 jp_nav_shinano_conv は1943年ノードのため minYear も1943に揃える。
    yamato_carrier_conversion: { label: '空母化大改装（信濃型装甲空母への転換）', kind: 'refit', minYear: 1943, days: 900, reqTech: 'jp_nav_shinano_conv', deltaCruiseKt: 0, deltaMaxKt: 0, deltaAa: 10, deltaAsw: 3, deltaCargo: 2, deltaAirCap: 45, deltaGunPower: -106, secGunLabel: '12.7cm高角砲・25mm機銃群', cost: { iron: 720, cement: 360, ammo: 210, skilled: 2400 }, requiresDockyard: true, uniqueTarget: true, convertMap: { yamato_bb: 'shinano_cv', yamato_1944_bb: 'shinano_cv', yamato_1945_bb: 'shinano_cv' } },
    // 長門型近代化・対空強化（2026-12-23 改装経路第2段階）: ①改装前→②近代化後
    // （1934〜36年の機関換装・防御強化・高角砲換装。工期540日は伊勢型近代化と同格の
    // 抽象化）、②→③1944年対空増備（25mm機銃大量増設・電探増備、
    // 工期60日・費用個別指定）。汎用aa_1944は長門型3時期とも外し二重計上を防ぐ。
    // deltaは変換前後の差分（①→② 対空13→18・搭載2→3、②→③ 対空18→28・砲撃86維持）。
    nagato_modernize: { label: '近代化大改装（機関換装・防御強化・主砲仰角増大）', kind: 'refit', minYear: 1935, days: 540, deltaCruiseKt: 0, deltaMaxKt: 0, deltaAa: 5, deltaAsw: 0, deltaCargo: 0, deltaAirCap: 1, secGunLabel: '14cm単装副砲・12.7cm高角砲・機銃', convertMap: { nagato_1935_bb: 'nagato_bb' } },
    nagato_aa_refit_1944: { label: '対空強化改装（25mm機銃大量増設・電探増備）', kind: 'refit', minYear: 1944, days: 60, reqTech: 'jp_25mm_aa_net', deltaCruiseKt: 0, deltaMaxKt: 0, deltaAa: 10, deltaAsw: 0, deltaCargo: 0, deltaGunPower: 0, secGunLabel: '14cm単装副砲・12.7cm高角砲・25mm機銃群', cost: { iron: 120, cement: 80, ammo: 90, skilled: 450 }, convertMap: { nagato_bb: 'nagato_1944_bb' } },
    // 金剛型③対空形態（2026-12-23 改装経路第2段階）: 1944年に金剛・榛名が
    // 副砲の一部を撤去し25mm機銃を大量増設した姿。工期60日・費用個別指定。
    // 汎用aa_1944は金剛型3時期とも外す。deltaは対空18→28・砲撃72→68。
    kongo_aa_refit_1944: { label: '対空強化改装（25mm機銃大量増設・副砲一部撤去・電探増備）', kind: 'refit', minYear: 1944, days: 60, reqTech: 'jp_25mm_aa_net', deltaCruiseKt: 0, deltaMaxKt: 0, deltaAa: 10, deltaAsw: 0, deltaCargo: 0, deltaGunPower: -4, secGunLabel: '15cm単装副砲・12.7cm高角砲・25mm機銃群', cost: { iron: 120, cement: 80, ammo: 90, skilled: 450 }, convertMap: { kongo_bb: 'kongo_1944_bb' } },
    // 青葉型・古鷹型近代化（2026-12-23 改装経路第2段階、2026-12-24第3段階で分離）:
    // 20.3cm連装砲・四連装魚雷へ換装し射出機を換装した史実改装。
    // 古鷹型は1936〜39年、青葉型は1938〜40年と時期がずれ、対空の伸びも
    // 古鷹型+6（6→12）・青葉型+5（7→12）と異なるため型別プリセットにする。
    // 改装後の対空兵装は両型とも12cm高角砲4門・25mm連装4基で同水準
    // （監査2026-12-24に古鷹型の機銃基数・対空・最高速力を是正）。
    // 工期300日（船台占有）・費用は共通。到達値は変換先艦級の諸元が正本。
    furutaka_modernize: { label: '近代化改装（20.3cm連装砲・四連装魚雷・射出機換装）', kind: 'refit', minYear: 1936, days: 300, deltaCruiseKt: 0, deltaMaxKt: 0, deltaAa: 6, deltaAsw: 0, deltaCargo: 0, deltaAirCap: 1, deltaGunPower: 4, secGunLabel: '12cm単装高角砲・25mm機銃', cost: { iron: 300, cement: 180, ammo: 120, skilled: 900 }, convertMap: { furutaka_early_ca: 'furutaka_ca' } },
    aoba_modernize: { label: '近代化改装（20.3cm砲換装・四連装魚雷・射出機換装）', kind: 'refit', minYear: 1938, days: 300, deltaCruiseKt: 0, deltaMaxKt: 0, deltaAa: 5, deltaAsw: 0, deltaCargo: 0, deltaAirCap: 1, deltaGunPower: 4, secGunLabel: '12cm単装高角砲・25mm機銃', cost: { iron: 300, cement: 180, ammo: 120, skilled: 900 }, convertMap: { aoba_early_ca: 'aoba_ca' } },
    // 多摩・木曾型防空軽巡改装（2026-12-23 改装経路第2段階）: 1943〜44年に
    // 14cm砲2門を撤去し12.7cm高角砲・25mm機銃を増備し爆雷投下軌道を整備した北方護衛艦。
    // 変換元は球磨型汎用艦級で艦名では縛らず、生涯上限2隻（cappedTarget）。
    // deltaは対空9→20・対潜6→14・砲撃23→18・搭載1→0。
    tama_aa_refit: { label: '防空・対潜改装（高角砲・機銃・爆雷増備）', kind: 'refit', minYear: 1943, days: 90, reqTech: 'jp_25mm_aa_net', deltaCruiseKt: 0, deltaMaxKt: 0, deltaAa: 11, deltaAsw: 8, deltaCargo: 0, deltaAirCap: -1, deltaGunPower: -5, secGunLabel: '12.7cm連装高角砲・25mm機銃', cost: { iron: 140, cement: 90, ammo: 120, skilled: 550 }, cappedTarget: true, convertMap: { kuma_cl: 'tama_aa_cl' } },
    // 改装形態の到達経路是正（2026-12-24全体チェック）: 千歳型軽空母・
    // 最上型航空巡・摩耶型防空重巡・五十鈴型防空軽巡は変換プリセットが
    // 無く、千歳型は上限合算で到達不能、他3型は元艦と重複して新造できた。
    // 史実改装として変換型プリセットを追加し、変換先は改装専用にする
    // （REFIT_ONLY_SHIPS）。工期は史実の骨格（千歳1943〜44年約1年、
    // 最上1942〜43年約7か月、摩耶1943〜44年約5か月、五十鈴1944年約4か月）
    // の抽象化。deltaは変換前後の差分表示で、到達値は変換先諸元が正本。
    chitose_carrier_refit: { label: '軽空母化大改装（飛行甲板・格納庫新設）', kind: 'refit', minYear: 1943, days: 330, deltaCruiseKt: 1, deltaMaxKt: 2, deltaAa: 6, deltaAsw: 0, deltaCargo: -6, deltaAirCap: 10, deltaGunPower: -4, secGunLabel: '12.7cm連装高角砲・25mm機銃群', cost: { iron: 420, cement: 260, ammo: 160, skilled: 1400 }, cappedTarget: true, convertMap: { chitose_cs: 'chitose_cvl' } },
    mogami_aviation_refit: { label: '航空巡洋艦改装（後部砲塔撤去・水上機甲板化）', kind: 'refit', minYear: 1943, days: 210, deltaCruiseKt: 0, deltaMaxKt: -4, deltaAa: 6, deltaAsw: 0, deltaCargo: 0, deltaAirCap: 8, deltaGunPower: -14, secGunLabel: '12.7cm連装高角砲・25mm機銃', cost: { iron: 260, cement: 160, ammo: 110, skilled: 800 }, cappedTarget: true, convertMap: { mogami_ca: 'mogami_aviation_ca' } },
    maya_aa_refit: { label: '防空巡洋艦改装（3番砲塔撤去・高角砲／機銃増備）', kind: 'refit', minYear: 1944, days: 150, reqTech: 'jp_25mm_aa_net', deltaCruiseKt: 0, deltaMaxKt: -3, deltaAa: 21, deltaAsw: 0, deltaCargo: 0, deltaAirCap: -2, deltaGunPower: -2, secGunLabel: '12.7cm連装高角砲・25mm機銃群', cost: { iron: 220, cement: 140, ammo: 140, skilled: 700 }, cappedTarget: true, convertMap: { takao_early_ca: 'maya_aa_ca' } },
    isuzu_aa_refit: { label: '防空・対潜改装（高角砲換装・機銃／爆雷増備）', kind: 'refit', minYear: 1944, days: 120, reqTech: 'jp_25mm_aa_net', deltaCruiseKt: 0, deltaMaxKt: -5, deltaAa: 18, deltaAsw: 12, deltaCargo: 0, deltaAirCap: -1, deltaGunPower: -5, secGunLabel: '12.7cm連装高角砲・25mm機銃群', cost: { iron: 180, cement: 110, ammo: 130, skilled: 600 }, cappedTarget: true, convertMap: { nagara_cl: 'isuzu_aa_cl' } },
    ryujo_reinforce: { label: '船体補強改装（友鶴・第四艦隊事件の教訓）', kind: 'refit', minYear: 1936, days: 180, deltaCruiseKt: 0, deltaMaxKt: 0, deltaAa: 4, deltaAsw: 0, deltaCargo: 0, deltaAirCap: 4, secGunLabel: '12.7cm連装高角砲・25mm機銃', convertMap: { ryujo_1935_cv: 'ryujo_cv' } }
  };

  // 汎用対空改装の整合（2026-12-20）:
  // 1943年型（+6）と1944年型（+10）は、大型艦では段階的な増備として
  // 累積できる。ただし基礎諸元がすでに1942〜44年姿の艦や、小型艦へ
  // 一律に積むと、アイオワ級42を上回るような二重計上になる。
  // そのため (1) 効果は艦種別に逓減し、(2) 両方施工できるのは基礎が
  // 早期姿で、史実の最終形まで大きな増分がある大型艦だけに限り、
  // (3) 就役時から後期対空兵装を持つ艦級は基礎諸元へ寄せて改装を外す。
  const AA_REFIT_DELTA_BY_ROLE = {
    // 1942年中間増備は1943年型より一段小さい（大型艦+4）。後段施工時は
    // 吸収されるため、到達値は1943年型+6／1944年型+10の従来配分のまま。
    aa_1942: { BB: 4, CV: 4, CA: 4, CL: 4, CVL: 3, CVE: 3, CS: 3, AV: 2, AS: 2, AR: 2, AO: 2, AF: 2, LSV: 3, AMC: 3, APD: 2, DD: 3, DE: 2, PB: 1, TP: 1, SS: 0 },
    aa_1943: { BB: 6, CV: 6, CA: 6, CL: 6, CVL: 4, CVE: 4, CS: 4, AV: 4, AS: 3, AR: 3, AO: 3, AF: 3, LSV: 4, AMC: 4, APD: 3, DD: 4, DE: 3, PB: 2, TP: 2, SS: 0 },
    aa_1944: { BB: 10, CV: 10, CA: 10, CL: 10, CVL: 7, CVE: 7, CS: 7, AV: 6, AS: 5, AR: 5, AO: 5, AF: 5, LSV: 7, AMC: 7, APD: 5, DD: 6, DE: 5, PB: 4, TP: 4, SS: 0 },
    // PB・LSVは2026-12-24日本補助艦切り分けで追加（特設砲艦・神州丸）。
    // 表に無い艦種へ付けると既定値+4になるため、候補を持つ艦種は必ず載せる。
    aa_defense: { TP: 3, AO: 3, AS: 3, AR: 3, AF: 3, AMC: 3, AV: 3, PB: 2, LSV: 3,
      // 日本戦闘艦の年代粒度（2026-12-24）: 1938〜42年の13mm→25mm換装・増設。
      // BB/CV・CA/CL +3、CVL/CVE・DD +2、SS +1。表に無い艦種は既定値+4へ
      // 落ちるため、候補を持つ艦種は必ず載せる。
      BB: 3, CV: 3, CA: 3, CL: 3, CVL: 2, CVE: 2, DD: 2, SS: 1 }
  };
  // 汎用対潜改装の整合（2026-12-23）: 対空改装と同じく艦種別に逓減する。
  // 一律+8では爆雷36個の第十三号型駆潜艇が27となり、爆雷120個の日振型
  // 海防艦18やヘッジホッグ装備の米護衛駆逐艦24を上回っていた。護衛艦・
  // 駆逐艦を最も伸ばし、巡洋艦・護衛空母・特設巡洋艦・水上機母艦は控えめに、
  // 重巡洋艦は爆雷装備自体が確認できないため対象外とする。
  const ASW_REFIT_DELTA_BY_ROLE = { DE: 6, PB: 6, DD: 6, CL: 4, CVE: 4, AMC: 3, AV: 2 };
  // 汎用改装の費用・工期の艦種係数（2026-12-24 改装経路第3段階）。
  // 対空・対潜・高速輸送・自衛機銃のような汎用改装は、積める機銃・爆雷の
  // 量も工事規模も艦の大きさで変わるため、基準値（大型艦相当）へ係数を
  // 掛ける。変換型の大改装は史実工期・個別費用が正本なので対象外。
  // 軽空母・水上機母艦・特設巡洋艦は巡洋艦級、護衛空母は商船改装のため
  // 補助艦級として扱う。
  const REFIT_ROLE_FACTOR = {
    BB: 1.0, CV: 1.0,
    CA: 0.6, CL: 0.6, CVL: 0.6, CS: 0.6, AMC: 0.6,
    DD: 0.35, DE: 0.35
  };
  const REFIT_ROLE_FACTOR_DEFAULT = 0.3; // 補助艦・護衛空母・潜水艦ほか
  // 1943年型と1944年型の両方を施工できる艦級。いずれも基礎諸元を
  // 就役時／解禁時相当へ戻し、到達値が既存序列（アイオワ42・
  // ミッドウェイ44・大和③38・扶桑③26）を超えないものだけを残す。
  const AA_BOTH_ALLOWED = new Set([
    'pennsylvania_bb', 'newmexico_bb', 'colorado_bb', 'nevada_bb', 'tennessee_bb',
    'newyork_bb', 'arkansas_bb', 'wyoming_bb', 'nc_bb', 'southdakota_bb',
    'lexington_cv', 'yorktown_cv', 'pensacola_ca', 'northampton_ca', 'portland_ca',
    'neworleans_ca', 'wichita_ca', 'brooklyn_cl', 'st_louis_cl', 'sangamon_cve'
  ]);
  // 艦級別の対空改装delta上書き（2026-12-25 判断3）: 基礎値を1935年姿へ
  // 戻した標準型戦艦は、大改装（12.7cm/38連装・40mm四連装化）の伸びを
  // 1944年型deltaへ寄せて到達値の序列を守る。テネシー級は2隻とも
  // 大改装を受けたため最も大きく、ニューメキシコ／コロラド級は
  // 12.7cm/25を残した艦が多く控えめ。サウスダコタ級は基礎値を就役時
  // （40mm装備）へ上げた分、1944年型deltaを絞ってアイオワ級42の
  // 一段下41に置く。レンジャー級は基礎10・1944年型delta12で到達22
  // （1942年中間増備は吸収されるため、到達値は基礎+1944年型delta）。
  const AA_REFIT_DELTA_BY_CLASS = {
    // 日本旧式軽巡・駆逐艦（2027-01-01 カタログ残り第1段階）: 中間増備
    // （aa_defense）＋1944年型の累積が、阿賀野型・多摩木曾型防空（20）や
    // 陽炎型（15）を上回る小逆転を、艦級別deltaで到達値へ寄せて解消する。
    // 到達値は対潜改装の対空+1込みで 5500トン型・夕張・最上型軽巡20、
    // 天龍19、朝潮・吹雪・暁15、白露・初春16、陽炎は逆に艦級別8で17
    // （夕雲17と同値）。松型は13+4=17で橘17と同値。
    kuma_cl: { aa_1944: 7 }, nagara_cl: { aa_1944: 6 }, sendai_cl: { aa_1944: 6 },
    tenryu_cl: { aa_1944: 7 }, yubari_cl: { aa_1944: 7 }, mogami_cl: { aa_1944: 6 },
    asashio_dd: { aa_1944: 5 }, shiratsuyu_dd: { aa_1944: 5 },
    hatsuharu_dd: { aa_1944: 5 }, fubuki_dd: { aa_1944: 5 }, akatsuki_dd: { aa_1944: 5 },
    kagero_dd: { aa_1944: 8 }, matsu_dd: { aa_1944: 4 },
    southdakota_bb: { aa_1944: 7 },
    pennsylvania_bb: { aa_1944: 13 }, nevada_bb: { aa_1944: 13 },
    tennessee_bb: { aa_1944: 17 },
    newmexico_bb: { aa_1944: 11 }, colorado_bb: { aa_1944: 11 },
    newyork_bb: { aa_1944: 11 }, arkansas_bb: { aa_1944: 11 },
    wyoming_bb: { aa_1944: 11 },
    ranger_cv: { aa_1944: 12 }
  };
  // 1942年中間増備の対象外（2026-12-25 判断1）: 基礎諸元がすでに
  // 40mmボフォース装備の就役時姿で、中間段階を重ねると二重計上になる艦級。
  // 1942年以降解禁の艦級も基礎諸元へ1942年増備を含む扱いで対象外
  // （normalizeAaConsistency の解禁年フィルタ）。
  const AA_1942_EXCLUDED = new Set(['essex_cv', 'cleveland_cl', 'fletcher_dd']);
  // VT信管対応艦級（2026-12-25 判断5）: VT信管は12.7cm/38口径・54口径
  // 両用砲の砲弾用で、12.7cm/25口径や7.6cm/50口径主体の艦には効かない。
  // 対応は艦級フラグ vtCapable が正本で、技術ボーナス shipAaMulVt は
  // 対応艦にだけ適用する（getShipEffectiveStats）。標準型戦艦は
  // 大改装で12.7cm/38連装化したペンシルベニア／ネバダ／テネシー級のみ
  // 対応とし、12.7cm/25を残したニューメキシコ／コロラド級等は非対応。
  // ポーター級等の平射専用12.7cm砲、40mm機銃のみの軽空母、英4.5/5.25
  // インチ両用砲艦も非対応（英艦へのVT供与は抽象化しない）。
  const VT_CAPABLE_CLASSES = new Set([
    'lexington_cv', 'yorktown_cv', 'wasp_cv', 'essex_cv', 'midway_cv',
    'nc_bb', 'southdakota_bb', 'iowa_bb', 'montana_bb',
    'pennsylvania_bb', 'nevada_bb', 'tennessee_bb',
    'wichita_ca', 'baltimore_ca', 'oregon_city_ca', 'desmoines_ca', 'alaska_ca',
    'atlanta_cl', 'juneau_cl', 'oakland_cl', 'cleveland_cl', 'fargo_cl',
    'farragut_dd', 'gridley_dd', 'benham_dd', 'bagley_dd', 'benson_dd',
    'gleaves_dd', 'mahan_dd', 'sims_dd', 'fletcher_dd',
    'allen_sumner_dd', 'gearing_dd',
    'bogue_cve', 'sangamon_cve', 'casablanca_cve', 'commencement_bay_cve',
    'rudderow_de', 'john_butler_de',
    'dixie_ad', 'barnegat_avp', 'mount_mckinley_agc', 'lsd_tp', 'casa_grande_lsd'
  ]);
  // VT対応が改装後の換装を前提とする艦級（監査2026-12-25 A2）:
  // 基礎姿は12.7cm/25主体で、12.7cm/38連装化（標準型大改装）・
  // サラトガの/38換装・護衛空母の後期換装が済むまでVTは効かない。
  const VT_REQUIRES_MODS = {
    pennsylvania_bb: ['aa_1944'], nevada_bb: ['aa_1944'], tennessee_bb: ['aa_1944'],
    lexington_cv: ['lexington_aa_refit_1942', 'aa_1942', 'aa_1943', 'aa_1944'],
    bogue_cve: ['aa_1943', 'aa_1944'], sangamon_cve: ['aa_1943', 'aa_1944']
  };
  function isVtEffective(classKey, mods = []) {
    const cls = SHIP_CLASSES[classKey];
    if (!cls?.vtCapable) return false;
    const req = VT_REQUIRES_MODS[classKey];
    return !req || (Array.isArray(mods) ? mods : []).some((mk) => req.includes(mk));
  }
  // 基礎諸元・兵装文面・改装可否の是正表。派生艦級が基底から継承した
  // 後期諸元や死んだ改装候補も、登録時にここで最終形へ揃える。
  const AA_CONSISTENCY_OVERRIDES = {
    // 日本: 両方累積の解消、後期姿の分離艦級、護衛空母・水母・特殊船の基礎是正
    hiyo_cv: { aa: 14 },
    taiyo_cve: { aa: 8, armament: { aaGun: '12cm単装高角砲×4門', mg: '25mm連装機銃×2基・13mm四連装機銃×2基（竣工時）' } },
    kaiyo_cve: { aa: 13, refitOptions: [], armament: { aaGun: '12.7cm連装高角砲×4基(8門)', mg: '25mm三連装機銃×8基（竣工時）' } },
    shinyo_cve: { aa: 14, refitOptions: [], armament: { aaGun: '12.7cm連装高角砲×4基(8門)', mg: '25mm三連装機銃×10基（竣工時）' } },
    unyo_cve: { aa: 9, armament: { aaGun: '12cm単装高角砲×4門', mg: '25mm連装機銃×4基（竣工時）' } },
    chuyo_cve: { aa: 14, refitOptions: [], armament: { aaGun: '12.7cm連装高角砲×4基(8門)', mg: '25mm三連装機銃×10基（竣工時）' } },
    tachibana_dd: { aa: 17, armament: { main: '12.7cm連装高角砲×1基・単装高角砲×1基(3門)', aaGun: '主砲兼対空両用(3門)', mg: '25mm三連装機銃×4基・単装×12挺級（竣工時）' } },
    agano_cl: { aa: 13, refitOptions: ['aa_1943', 'asw_upgrade'] },
    oyodo_cl: { aa: 17, refitOptions: ['aa_1943', 'asw_upgrade'] },
    shimakaze_dd: { aa: 11, armament: { main: '12.7cm連装砲×3基(6門)', aaGun: '主砲兼対空（限定的）', mg: '25mm連装機銃×2基(4挺)・13mm機銃（竣工時）' } },
    matsu_dd: { aa: 13, armament: { main: '12.7cm連装高角砲×1基・単装高角砲×1基(3門)', aaGun: '主砲兼対空両用(3門)', mg: '25mm三連装機銃×4基・単装×8挺級（竣工時）' } },
    ise_hybrid_bb: { refitOptions: [] },
    mogami_aviation_ca: { refitOptions: [] },
    // 瑞穂型・日進型は2026-12-24日本補助艦切り分けで竣工時兵装を
    // 派生上書きへ移し、一律10の上書きから外した（瑞穂12・日進11）。
    chitose_cs: { aa: 10 },
    lsv_akitsumaru: { aa: 10 }, lsv_nigitsumaru: { aa: 10, airCap: 0 },
    akitsushima_av: { weaponLabels: { mg1: '前部12.7cm連装高角砲', mg2: '後部12.7cm連装高角砲', sec_p: '12.7cm連装高角砲・25mm機銃', sec_s: '12.7cm連装高角砲・25mm機銃' } },
    hayasui_ao: { refitOptions: [] },
    // 米国主力艦・空母・巡洋艦: 基礎を就役時へ戻し、改装で後期値へ到達させる
    // 2026-12-25 米英主力艦照合: 基礎姿は1935年姿（20.3cm連装砲塔×4・
    // 12.7cm/25単装×12・12.7mm）へ戻す。28mm四連装は1941年末〜42年の装備で、
    // サラトガの12.7cm/38連装×4＋単装×8への換装は対空改装側で表す。
    lexington_cv: { aa: 16, maxKt: 33, surfaceRadarNm: 16, refitOptions: ['lexington_aa_refit_1942', 'aa_1943', 'aa_1944'],
      note: '巡洋戦艦の巨体に飛行甲板を載せた、米海軍最初の本格的艦隊空母。巨大なアイランドを挟んで並ぶ20.3cm砲塔が、空母の姿をまだ模索していた時代を物語る。',
      armament: { main: '20.3cm連装砲×4基(8門、1942年撤去)', aaGun: '12.7cm単装高角砲×12基(12門)', mg: '12.7mm機銃' } },
    yorktown_cv: { aa: 16, maxKt: 32, refitOptions: ['aa_1943', 'aa_1944'],
      armament: { mg: '28mm四連装×4・12.7mm機銃×24挺' } },
    wasp_cv: { aa: 16, maxKt: 29, refitOptions: ['aa_1944'], note: '条約制限下でヨークタウン級を縮小した中型空母。マルタへ戦闘機を輸送し、ガダルカナル支援中に沈没した。', armament: { mg: '28mm四連装×4・12.7mm機銃' } },
    independence_cvl: { aa: 22, airCap: 34, refitOptions: [],
      armament: { main: 'なし', aaGun: '40mm四連装×2基・連装×8基(計26門)', mg: '20mm機銃' } },
    saipan_cvl: { armament: { main: 'なし', aaGun: '40mm四連装×10基(40門)', mg: 'なし' } },
    casablanca_cve: { refitOptions: ['aa_1943'],
      armament: { main: '12.7cm単装両用砲×1基(1門)', aaGun: '主砲兼対空両用(1門)', mg: '40mm連装×4基(8門)・20mm×12挺' } },
    commencement_bay_cve: { aa: 20, refitOptions: [],
      armament: { main: '12.7cm単装両用砲×2基(2門)', aaGun: '主砲兼対空両用(2門)', mg: '40mm四連装×3基・連装×12基・20mm機銃' } },
    // 護衛空母の兵装文面分離（2026-12-25）: ボーグ級文面の流用をやめ、
    // 初期姿（12.7cm/51単装・20mm）と艦級ごとの差を明記する。
    bogue_cve: { aa: 10, armament: { main: '12.7cm単装砲×2基(2門)', aaGun: '12.7cm単装砲×2門（後期は/38口径両用砲）', mg: '20mm機銃（後期は40mm連装増備）' } },
    sangamon_cve: { aa: 8, refitOptions: ['aa_1943', 'aa_1944'], armament: { main: '12.7cm単装砲×2基(2門)', aaGun: '12.7cm単装砲×2門（1943年に/38口径へ換装）', mg: '40mm連装×4基・20mm機銃' } },
    charger_cve: { aa: 10, airCap: 21, refitOptions: [],
      armament: { main: '12.7cm単装砲×1基・7.6cm単装砲×2基', aaGun: '7.6cm単装高角砲×2基', mg: '20mm機銃' } },
    long_island_cve: { aa: 10, refitOptions: [],
      armament: { main: '12.7cm単装砲×1基・7.6cm単装砲×2基', aaGun: '7.6cm単装高角砲×2基', mg: '20mm機銃' } },
    nc_bb: { aa: 24, refitOptions: ['aa_1943', 'aa_1944'],
      armament: { mg: '28mm四連装×4・12.7mm機銃' } },
    southdakota_bb: { aa: 28, refitOptions: ['aa_1943', 'aa_1944'],
      armament: { main: '40.6cm三連装砲×3基(9門)', aaGun: '12.7cm連装両用砲×8〜10基(16〜20門)', mg: '40mm・28mm・20mm機銃混在' } },
    iowa_bb: { refitOptions: [] },
    montana_bb: { refitOptions: [],
      armament: { main: '40.6cm三連装砲×4基(12門)', aaGun: '12.7cm54口径連装両用砲×10基(20門)', mg: '40mm四連装・20mm機銃' } },
    // aa相対順序の是正（2026-12-25 判断3）: ノースカロライナ級基礎24
    // （就役時28mm四連装）で到達40、サウスダコタ級基礎28（就役時から
    // 40mm装備の姉妹艦）で到達41、アイオワ級42の順。標準型基礎13は
    // 1935年姿（12.7cm/25単装×8）で長門型改装前13と並び、大改装の
    // 伸びは艦級別1944年型delta（AA_REFIT_DELTA_BY_CLASS）で表す。
    // レンジャー級基礎10・到達22、サンガモン級基礎8・到達19。
    // 標準型・旧式戦艦の電探到達値（2026-12-25）: 1940年ゲートはあるのに
    // 値0で最後まで有効化されなかった。CXAM/SC/SK＋SG装備後の到達値として
    // ノースカロライナ級（24/70）より一段下に置く。
    pennsylvania_bb: { aa: 13, surfaceRadarNm: 16, airRadarNm: 60, refitOptions: ['aa_1943', 'aa_1944'],
      armament: { aaGun: '12.7cm単装副砲×12門・12.7cm単装高角砲×8基' } },
    newmexico_bb: { aa: 13, surfaceRadarNm: 16, airRadarNm: 60, refitOptions: ['aa_1943', 'aa_1944'],
      note: '35.6cm三連装砲12門の標準型戦艦。ターボ・エレクトリック推進はネームシップのみで、1930年代近代化で換装された。',
      armament: { aaGun: '12.7cm単装副砲×12門・12.7cm単装高角砲×8基' } },
    colorado_bb: { aa: 13, surfaceRadarNm: 16, airRadarNm: 60, refitOptions: ['aa_1943', 'aa_1944'],
      armament: { aaGun: '12.7cm単装副砲×12門・12.7cm単装高角砲×8基' } },
    nevada_bb: { aa: 13, surfaceRadarNm: 16, airRadarNm: 60, refitOptions: ['aa_1943', 'aa_1944'],
      armament: { aaGun: '12.7cm単装副砲×12門・12.7cm単装高角砲×8基' },
      weaponLabels: { mg1: '1番35.6cm三連装砲', mg2: '2番35.6cm連装砲', mg3: '3番35.6cm連装砲', mg4: '4番35.6cm三連装砲' } },
    tennessee_bb: { aa: 13, surfaceRadarNm: 16, airRadarNm: 60, refitOptions: ['aa_1943', 'aa_1944'],
      armament: { aaGun: '12.7cm単装副砲×12門・12.7cm単装高角砲×8基' } },
    newyork_bb: { aa: 11, surfaceRadarNm: 16, airRadarNm: 60, refitOptions: ['aa_1943', 'aa_1944'],
      armament: { aaGun: '12.7cm単装副砲×14門・7.6cm単装高角砲×8基', mg: '12.7mm機銃' },
      weaponLabels: { mg1: '1番35.6cm連装砲', mg2: '2番35.6cm連装砲', mg3: '3番35.6cm連装砲', mg4: '4・5番35.6cm連装砲' } },
    arkansas_bb: { aa: 11, surfaceRadarNm: 16, airRadarNm: 60, refitOptions: ['aa_1943', 'aa_1944'],
      armament: { aaGun: '12.7cm単装副砲×12門・7.6cm単装高角砲×8基', mg: '12.7mm機銃' },
      weaponLabels: { mg1: '1・2番30.5cm連装砲', mg2: '3・4番30.5cm連装砲', mg3: '5番30.5cm連装砲', mg4: '6番30.5cm連装砲' } },
    // ワイオミングは1931年に練習艦化し主砲塔半数・舷側装甲を撤去済み。
    // 建造不可・訓練艦として残す（2026-12-25 判断4。建造不可は
    // strategic-world の NO_NEW_BUILD_SHIPS が正本で、既存艦はそのまま残る）。
    wyoming_bb: { aa: 9, surfaceRadarNm: 16, airRadarNm: 60, refitOptions: ['aa_1943', 'aa_1944'],
      note: '主砲を残した練習艦化前の姿。史実では条約により練習・対空訓練艦へ転じ、太平洋戦争の前線には出なかった。',
      armament: { aaGun: '12.7cm単装副砲×12門・7.6cm単装高角砲', mg: '12.7mm機銃' },
      weaponLabels: { mg1: '1・2番30.5cm連装砲', mg2: '3・4番30.5cm連装砲', mg3: '5番30.5cm連装砲', mg4: '6番30.5cm連装砲' } },
    pensacola_ca: { aa: 10, refitOptions: ['aa_1943', 'aa_1944'],
      armament: { aaGun: '12.7cm単装高角砲×4基(4門)', mg: '12.7mm機銃' } },
    northampton_ca: { aa: 10,
      armament: { aaGun: '12.7cm単装高角砲×4基(4門)', mg: '12.7mm機銃' } },
    portland_ca: { aa: 10, refitOptions: ['aa_1943', 'aa_1944'],
      armament: { aaGun: '12.7cm単装高角砲×4基(4門)', mg: '12.7mm機銃' } },
    neworleans_ca: { aa: 12, refitOptions: ['aa_1943', 'aa_1944'],
      armament: { aaGun: '12.7cm単装高角砲×8基(8門)', mg: '12.7mm機銃' } },
    wichita_ca: { aa: 12, catalogYear: 1939,
      armament: { aaGun: '12.7cm単装両用砲×8基(8門)', mg: '12.7mm機銃' } },
    baltimore_ca: { aa: 28, refitOptions: [],
      armament: { aaGun: '12.7cm連装両用砲×6基(12門)', mg: '40mm四連装×12基(48門)・20mm機銃' } },
    brooklyn_cl: { aa: 12, catalogYear: 1937,
      armament: { aaGun: '12.7cm単装高角砲×8基(8門)', mg: '12.7mm機銃' } },
    st_louis_cl: { aa: 14, airRadarNm: 45,
      armament: { aaGun: '12.7cm単装高角砲×8基(8門)', mg: '12.7mm機銃' } },
    atlanta_cl: { refitOptions: ['aa_1943'] },
    cleveland_cl: { aa: 22, refitOptions: ['aa_1944'],
      armament: { aaGun: '12.7cm連装両用砲×6基(12門)', mg: '40mm機銃・20mm機銃' } },
    omaha_cl: { refitOptions: ['aa_1944'], armament: { aaGun: '7.6cm単装高角砲×4門' } },
    mahan_dd: { armament: { aaGun: '主砲兼対空両用', mg: '12.7mm機銃' } },
    sims_dd: { armament: { aaGun: '主砲兼対空両用', mg: '12.7mm機銃' } },
    gleaves_dd: { armament: { aaGun: '主砲兼対空両用', mg: '12.7mm機銃' } },
    alaska_ca: { buoyancy: 140, surfaceRadarNm: 24, airRadarNm: 70 },
    oregon_city_ca: { armament: { aaGun: '12.7cm連装両用砲×6基(12門)', mg: '40mm四連装・20mm機銃' } },
    fargo_cl: { armament: { aaGun: '12.7cm連装両用砲×6基(12門)', mg: '40mm・20mm機銃' } },
    sargo_ss: { armament: { aaGun: 'なし', mg: '12.7mm機銃' } },
    tambor_ss: { armament: { aaGun: 'なし', mg: '12.7mm機銃', torp: '53cm魚雷発射管×10門（艦首6・艦尾4）' } },
    gar_ss: { armament: { aaGun: 'なし', mg: '12.7mm機銃', torp: '53cm魚雷発射管×10門（艦首6・艦尾4）' } },
    porpoise_ss: { armament: { aaGun: 'なし', mg: '12.7mm機銃', torp: '53cm魚雷発射管×6門（艦首4・艦尾2）' } },
    salmon_ss: { armament: { aaGun: 'なし', mg: '12.7mm機銃', torp: '53cm魚雷発射管×8門（艦首4・艦尾4）' } },
    farragut_dd: { armament: { mg: '12.7mm機銃' } },
    gridley_dd: { armament: { mg: '12.7mm機銃', torp: '53cm四連装魚雷×4基(16門)' } },
    benham_dd: { armament: { mg: '12.7mm機銃', torp: '53cm四連装魚雷×4基(16門)' } },
    bagley_dd: { armament: { mg: '12.7mm機銃', torp: '53cm四連装魚雷×4基(16門)' } },
    benson_dd: { armament: { mg: '12.7mm機銃' } },
    vestal_ar: { armament: { mg: '12.7mm機銃' } },
    holland_as: { armament: { mg: '12.7mm機銃' } },
    dobbin_ad: { armament: { mg: '12.7mm機銃' } },
    wright_av: { armament: { mg: '12.7mm機銃' } },
    neches_ao: { armament: { mg: '12.7mm機銃' } },
    dixie_ad: { armament: { mg: '20mm機銃' } },
    barnegat_avp: { aa: 12, armament: { mg: '20mm機銃' } },
    // 英・豪・仏・蘭: 配備時点の姿へ基礎を戻し、1944年型で後期値へ進める
    uk_king_george_v_bb: { aa: 26, surfaceRadarNm: 16, airRadarNm: 50,
      armament: { mg: '40mm八連装ポンポン×6基（後期6〜8基）・20mm機銃' },
      weaponLabels: { sec_p: '13.3cm連装両用砲×4基(8門)（左舷）', sec_s: '13.3cm連装両用砲×4基(8門)（右舷）' } },
    // 2026-12-25 米英主力艦照合: 副砲の明記、部位ラベルの片舷基数統一、
    // 電探相対値の統一（KGV/QE/レナウン/ネルソン16/50、リヴェンジ10/35）。
    // 艦級分割（2026-12-25 判断2）: QE級はウォースパイト型（1942年派遣・
    // 対空17→1944年型で27）とQE／ヴァリアント型（1944年派遣・基礎31）に
    // 分け、リナウン級はレパルス1941年形態（対空13・1942年中間増備可・
    // 1944年型で23）と大改装後レナウン（1944年派遣・基礎30）に分けた。
    // 1944年派遣の2型は基礎諸元が1944年姿そのもので、1942年中間増備も
    // 1944年型も二重計上になるため付かない（解禁年フィルタ）。
    // ウォースパイト型は1942年解禁のため1942年中間増備は付かず、基礎に
    // 1942年増備（20mm）を含む扱い。レパルス型だけ1941年解禁で中間増備が付く。
    uk_queen_elizabeth_bb: { aa: 31, surfaceRadarNm: 16, airRadarNm: 50,
      note: '大改装で両用砲化されたクイーン・エリザベスとヴァリアント。アレクサンドリアで着底した後に東洋艦隊へ回った。',
      armament: { aaGun: '11.4cm連装両用砲×10基(20門)・八連装ポンポン×4基', mg: '20mm機銃' },
      weaponLabels: { sec_p: '11.4cm連装両用砲×5基・ポンポン砲（左舷）', sec_s: '11.4cm連装両用砲×5基・ポンポン砲（右舷）' } },
    uk_warspite_bb: { aa: 17, surfaceRadarNm: 16, airRadarNm: 50,
      note: '大改装が早く両用砲化されず副砲を残したウォースパイト。東洋艦隊旗艦としてインド洋へ進出した1942年の姿。',
      armament: { aaGun: '15.2cm単装副砲×8門・10.2cm連装高角砲×4基(8門)・八連装ポンポン砲×4基(32門)', mg: '20mm機銃' },
      weaponLabels: { sec_p: '10.2cm連装高角砲×2基・ポンポン砲（左舷）', sec_s: '10.2cm連装高角砲×2基・ポンポン砲（右舷）' } },
    uk_renown_bc: { aa: 30, surfaceRadarNm: 16, airRadarNm: 50,
      note: '大改装で上部構造と対空兵装を一新したレナウン。姉妹艦レパルスを失った後も高速艦として各地を駆けた。',
      armament: { aaGun: '11.4cm連装両用砲×10基(20門)・八連装ポンポン×3基', mg: '20mm機銃' } },
    uk_repulse_bc: { aa: 13, surfaceRadarNm: 8, airRadarNm: 0,
      note: '部分的改装のみで対空・電探が姉妹艦に劣った1941年のレパルス。Z部隊として出撃しマレー沖で沈んだ。',
      armament: { aaGun: '10.2cm高角砲・八連装ポンポン砲', mg: '20mm機銃・12.7mm機銃' },
      weaponLabels: { sec_p: '10.2cm高角砲・ポンポン砲（左舷）', sec_s: '10.2cm高角砲・ポンポン砲（右舷）' } },
    uk_revenge_bb: { aa: 12, note: '旧式15インチ戦艦4隻が1941年末に極東派遣へ回され、1942〜43年東洋艦隊Force Bとしてインド洋護衛に従事',
      armament: { aaGun: '15.2cm単装副砲×12門・10.2cm連装高角砲×4基(8門)・八連装ポンポン×2基', mg: '12.7mm・20mm機銃' },
      weaponLabels: { sec_p: '10.2cm連装高角砲×2基・ポンポン砲（左舷）', sec_s: '10.2cm連装高角砲×2基・ポンポン砲（右舷）' } },
    uk_nelson_bb: { aa: 28, surfaceRadarNm: 16, airRadarNm: 50,
      armament: { aaGun: '15.2cm連装副砲×6基(12門)・12cm単装高角砲×6基・八連装ポンポン×6基・40mmボフォース四連装×4基（ネルソン1945年）', mg: '20mm機銃×61挺', torp: '62.2cm水中魚雷発射管×2門（ロドニーはビスマルク戦で発射。水中発射管のため魚雷攻撃力には数えない）' },
      weaponLabels: { sec_p: '12cm単装高角砲×3基・ポンポン砲（左舷）', sec_s: '12cm単装高角砲×3基・ポンポン砲（右舷）' } },
    // ハーミーズは1944年型を外した判断を維持する（2026-12-25 判断9）。
    // 到達値がコロッサス級・ユニコーンを上回る逆転になるためで、ワスプ・
    // イーグルへの仮想改装許可とは分ける。
    uk_hermes_cv: { refitOptions: [], torpedoDefense: 1 },
    uk_eagle_cv: { note: 'チリ向け戦艦から改装された初期空母。地中海・大西洋で船団護衛を担い、マルタ救援作戦で沈没した。' },
    uk_attacker_cve: { aa: 14, airCap: 24, refitOptions: [],
      armament: { aaGun: '40mm連装×4基(8門)', mg: '20mm機銃' } },
    uk_ruler_cve: { aa: 16, note: '米カサブランカ級を供与された英護衛空母。アミーア・ベガム等が東洋で護衛・航空機輸送・対地支援を担った。',
      armament: { main: '12.7cm単装両用砲×2基(2門)', aaGun: '主砲兼対空両用・40mm連装×8基(16門)', mg: '20mm機銃' } },
    uk_illustrious_cv: { aa: 24, armament: { mg: '40mm八連装ポンポン×6基・20mm機銃' } },
    uk_indomitable_cv: { aa: 24, armament: { mg: '40mm八連装ポンポン×6基・20mm機銃' } },
    uk_town_southampton_cl: { aa: 16, surfaceRadarNm: 10, airRadarNm: 35,
      armament: { mg: '12.7mm機銃' } },
    uk_county_london_ca: { aa: 14, surfaceRadarNm: 0, airRadarNm: 0,
      armament: { aaGun: '10.2cm単装高角砲×4基・ポンポン砲', mg: '12.7mm機銃' } },
    uk_hawkins_ca: { aa: 10, surfaceRadarNm: 0, airRadarNm: 0, armament: { mg: '12.7mm機銃' } },
    uk_emerald_cl: { aa: 10, surfaceRadarNm: 0, airRadarNm: 0, armament: { mg: '12.7mm機銃', torp: '53cm三連装魚雷×4基(12門)' } },
    uk_dragonfly_gunboat: { surfaceRadarNm: 0, airRadarNm: 0 },
    uk_op_dd: { refitOptions: [] },
    uk_qr_dd: { refitOptions: [] },
    uk_river_ff: { refitOptions: [] },
    au_leander_cl: { aa: 11, surfaceRadarNm: 0, airRadarNm: 0 },
    au_n_dd: { aa: 12, surfaceRadarNm: 12, airRadarNm: 35,
      armament: { main: '12cm連装砲×3基(6門)', aaGun: '10.2cm単装高角砲×1基・四連装ポンポン砲×1基', mg: '20mm機銃' } },
    au_tribal_dd: { aa: 14, surfaceRadarNm: 14, airRadarNm: 40,
      armament: { main: '12cm連装砲×3基(6門)', aaGun: '10.2cm連装高角砲×1基(2門)・四連装ポンポン砲×1基', mg: '20mm機銃' } },
    elan_aviso: { aa: 7 },
    // 監査是正（2026-12-20）: 1943年解禁艦の後期姿への上積み・序列逆転・文面追随
    taiho_cv: { aa: 26 },
    unryu_cv: { aa: 24, armament: { mg: '25mm三連装機銃×13基・単装24挺級（雲龍竣工時。天城以降は三連装21基級）' } },
    fuyutsuki_dd: { aa: 27, armament: { mg: '25mm三連装機銃×5基級（竣工時）' } },
    tenryu_cl: { refitOptions: ['aa_defense', 'aa_1944', 'asw_upgrade'] },
    allen_sumner_dd: { aa: 20, refitOptions: [], armament: { main: '12.7cm連装両用砲×3基(6門)', aaGun: '主砲兼対空両用', mg: '40mm連装・20mm機銃' } },
    gearing_dd: { refitOptions: [], armament: { main: '12.7cm連装両用砲×3基(6門)', aaGun: '主砲兼対空両用', mg: '40mm連装・20mm機銃' } },
    cannon_de: { role: 'DE', refitOptions: ['asw_upgrade'], armament: { aaGun: '主砲兼対空両用', mg: '40mm連装×1・20mm×8' } },
    buckley_de: { role: 'DE', armament: { aaGun: '主砲兼対空両用', mg: '40mm連装×1・20mm×8' } },
    edsall_de: { armament: { aaGun: '主砲兼対空両用', mg: '40mm連装×1・20mm×8' } },
    evarts_de: { armament: { aaGun: '主砲兼対空両用', mg: '40mm連装×1・20mm×8' } },
    tacoma_pf: { armament: { aaGun: '主砲兼対空両用', mg: '40mm連装×2・20mm×9' } },
    lsd_tp: { refitOptions: [] },
    admirable_minesweeper: { refitOptions: ['asw_upgrade'] },
    uk_implacable_cv: { aa: 34, armament: { mg: '40mm八連装ポンポン×5基・四連装×1基・20mm機銃' } },
    uk_colossus_cv: { armament: { aaGun: '40mmポンポン砲（後期はボフォースへ換装）', mg: '20mm機銃' } },
    uk_unicorn_cv: { armament: { mg: '40mm四連装ポンポン×4基・20mm機銃' } },
    uk_dido_cl: { aa: 20, surfaceRadarNm: 16, airRadarNm: 50 },
    mount_mckinley_agc: { refitOptions: [], surfaceRadarNm: 16, airRadarNm: 55,
      armament: { main: '12.7cm単装両用砲×2門', aaGun: '主砲兼対空両用', mg: '40mm連装×4基・20mm機銃' } },
    nautilus_ssn: { aa: 2 },
    essex_cv: { aa: 30, armament: { mg: '40mm四連装×8基(32門)・20mm×46挺' },
      weaponLabels: { sec_ap: '40mm・20mm機銃', sec_as: '40mm・20mm機銃' } },
    midway_cv: { maxKt: 33, armament: { aaGun: '12.7cm54口径単装両用砲×18基(18門)', mg: '40mm四連装×21基(84門)・20mm機銃' },
      weaponLabels: { sec_ap: '40mm・20mm機銃', sec_as: '40mm・20mm機銃' } },
    juneau_cl: { weaponLabels: { sec_p: '40mm・20mm機銃', sec_s: '40mm・20mm機銃' } },
    oakland_cl: { refitOptions: [], weaponLabels: { sec_p: '40mm・20mm機銃', sec_s: '40mm・20mm機銃' } },
    langley_cvl: { aa: 6, note: '給炭艦を改装した米海軍最初の空母。発着艦実験の場となり、後に水上機母艦へ転じた。',
      armament: { main: '12.7cm単装砲×4門', aaGun: 'なし', mg: '12.7mm機銃' },
      weaponLabels: { sec_ap: '12.7mm機銃', sec_as: '12.7mm機銃' } },
    ranger_cv: { aa: 10, surfaceRadarNm: 10, airRadarNm: 65, refitOptions: ['aa_1944'],
      armament: { aaGun: '12.7cm単装高角砲×8基(8門、1944年撤去)', mg: '12.7mm機銃×40挺' },
      weaponLabels: { sec_ap: '12.7mm機銃', sec_as: '12.7mm機銃' } },
    // 歴史考証是正（2026-12-20 全体考証）: テンプレート継承で平坦化した
    // 速力を設計速力へ戻す（docs/ship-historical-audit.md の是正値と整合）。
    takao_ca: { maxKt: 34 }, takao_early_ca: { maxKt: 34 },
    myoko_ca: { maxKt: 34 }, myoko_1935_ca: { maxKt: 34,
      armament: { main: '20cm連装砲×5基(10門)', torp: '61cm三連装魚雷×4基(12門)' } },
    mogami_cl: { maxKt: 35 }, mogami_ca: { maxKt: 35 }, tone_ca: { maxKt: 35 },
    kuma_cl: { maxKt: 36 }, nagara_cl: { maxKt: 36 }, sendai_cl: { maxKt: 35 },
    kagero_dd: { maxKt: 35 }, yugumo_dd: { maxKt: 35 },
    asashio_dd: { maxKt: 35 }, shiratsuyu_dd: { maxKt: 34 }, hatsuharu_dd: { maxKt: 36 },
    // タンカー速力（T2は約15kt級、1TLは航海16.5kt級）
    t2_tanker_ao: { cruiseKt: 14, maxKt: 16 },
    ao_tl1: { cruiseKt: 16, maxKt: 19 },
    // 兵装文面の確定誤り
    desmoines_ca: { armament: { aaGun: '12.7cm連装両用砲×6基(12門)・76mm連装速射砲×12基(24門)' } },
    minelayer_tsugaru: { armament: { depthCharge: '爆雷投射機・機雷600個' } },
    // 識別図譜・図鑑の掲載年（起工年ではなく就役・配備寄りへ）
    maiale_ss: { catalogYear: 1940 },
    soryu_cv: { catalogYear: 1937 },
    uk_danae_cl: { catalogYear: 1935 }, uk_cd_dd: { catalogYear: 1935 },
    kaga_3deck_cv: { catalogYear: 1928 }, akagi_3deck_cv: { catalogYear: 1927 }
  };
  function normalizeAaConsistency(key, cls) {
    const override = AA_CONSISTENCY_OVERRIDES[key];
    if (override) {
      Object.entries(override).forEach(([field, value]) => {
        if (field === 'armament' || field === 'weaponLabels') cls[field] = { ...(cls[field] || {}), ...value };
        else if (field === 'refitOptions') cls.refitOptions = [...value];
        else cls[field] = value;
      });
    }
    const buildMin = cls.build?.minYear;
    let refs = [...(cls.refitOptions || [])];
    // 建造解禁年が改装年以降の艦級は、諸元へ後期兵装が入っているため
    // 見積りで遮断される死んだ候補を残さない（信濃・大鳳・雲龍の前例）。
    // 例外: バサースト級RIN型は基礎値が豪型の改装前値と同値（後期仕様を
    // 含まない）ため、1942年解禁でも対潜改装候補を残し到達値を揃える
    // （2026-12-26 カタログ整合監査）。
    refs = refs.filter((rk) => !(['aa_1942', 'aa_1943', 'aa_1944', 'asw_upgrade', 'aa_defense'].includes(rk)
      && !(key === 'rin_bathurst_corvette' && rk === 'asw_upgrade')
      && Number.isFinite(buildMin) && buildMin >= (REFIT_PRESETS[rk]?.minYear || 0)));
    // 潜水艦へ対空・対潜の汎用改装を付けると、対潜値まで生えて意味が通らない。
    if (cls.role === 'SS') refs = refs.filter((rk) => !['aa_1942', 'aa_1943', 'aa_1944', 'asw_upgrade'].includes(rk));
    // 重巡洋艦は爆雷装備が確認できないため汎用対潜改装の対象外（2026-12-23）。
    if (cls.role === 'CA') refs = refs.filter((rk) => rk !== 'asw_upgrade');
    // 変換型改装は変換元艦級だけが候補に持てる。派生艦級が土台から
    // 継承すると（瑞穂型・日進型の軽空母化、摩耶型・五十鈴型の自艦級への
    // 変換）、艦級が変わらないまま delta だけ付く工事になるため落とす
    // （2026-12-24 間宮対空是正のバグチェックで同種検索して発見）。
    refs = refs.filter((rk) => {
      const preset = REFIT_PRESETS[rk];
      return !preset?.convertMap || Boolean(preset.convertMap[key]);
    });
    // 両方累積は許可艦級だけ。それ以外は1944年型だけを残す。
    if (refs.includes('aa_1943') && refs.includes('aa_1944') && !AA_BOTH_ALLOWED.has(key)) {
      refs = refs.filter((rk) => rk !== 'aa_1943');
    }
    // 中間増備（aa_defense）＋1943＋1944の三重累積はさせない
    // （2026-12-24 日本戦闘艦の年代粒度。中間＋1944の2段まで）。
    if (refs.includes('aa_defense') && refs.includes('aa_1943') && refs.includes('aa_1944')) {
      refs = refs.filter((rk) => rk !== 'aa_1943');
    }
    // 米英豪艦向け1942年中間対空増備（2026-12-25 判断1）: 1943年型・
    // 1944年型のどちらかを持つ艦級へ中間段階を足す。1942年以降解禁の
    // 艦級は基礎諸元に1942年増備を含む扱いで付けず、基礎が40mm装備の
    // 就役時姿の艦級（AA_1942_EXCLUDED）も二重計上になるため除く。
    if (['US', 'UK', 'AU'].includes(cls.owner) && cls.role !== 'SS'
      && (refs.includes('aa_1943') || refs.includes('aa_1944'))
      && !AA_1942_EXCLUDED.has(key) && key !== 'lexington_cv'
      && !(Number.isFinite(buildMin) && buildMin >= 1942)
      && !refs.includes('aa_1942')) {
      const at = refs.findIndex((rk) => rk === 'aa_1943' || rk === 'aa_1944');
      refs.splice(at < 0 ? refs.length : at, 0, 'aa_1942');
    }
    cls.refitOptions = [...new Set(refs)];
    // 艦級キーとVT信管対応フラグ（判断5）。艦級別delta・VT判定の正本。
    cls.classKey = key;
    if (typeof cls.vtCapable !== 'boolean') cls.vtCapable = VT_CAPABLE_CLASSES.has(key);
    return cls;
  }
  // 国別「徴用輸送船」（2026-12-20）: 1935年時点で各国が持っていた
  // 徴用商船の平均像。新造カタログには載せず（buildなし）、抽象船腹から
  // 1隻分を引き出して艤装する転換経路でのみ得られる。戦時標準船
  // （リバティ船・ビクトリー船・1A/2A型・T2タンカー）より積載・対空・
  // 揚陸艇で劣るよう上限を置き、1941年以降の量産船への移行を残す。
  // fuelUseMul は標準的な輸送船を1.0とした燃料消費の傾向、crewNeed は
  // 船型に応じた乗員数。諸元・転換条件の単一正本はこの表であり、
  // game/historical-systems.js の REQUISITIONED_TRANSPORT はここから作る。
  const REQUISITIONED_TRANSPORT_DEFS = {
    JP: { classKey: 'jp_requisitioned_tp', name: '日本徴用輸送船', speeds: [8, 10, 13], aa: 1, cargo: 10, landing: 2, buoyancy: 34, tonnage: 6000, days: 30, cost: { iron: 20, cement: 10, ammo: 10 }, skilled: 120, crewNeed: 150, fuelUseMul: 1.15,
      note: '民間貨物船を徴用・傭船した輸送船。老朽船と新しい高速貨物船が混ざり、南方・島嶼作戦の輸送を支えた。' },
    US: { classKey: 'us_requisitioned_tp', name: '米国徴用輸送船', speeds: [8, 10, 13], aa: 1, cargo: 12, landing: 1, buoyancy: 35, tonnage: 7500, days: 36, cost: { iron: 23, cement: 12, ammo: 12 }, skilled: 138, crewNeed: 180, fuelUseMul: 1.05,
      note: '民間貨物船を徴用した大型輸送船。船腹は大きいが老朽船が多く、後の量産標準船とは別物だった。' },
    UK: { classKey: 'uk_requisitioned_tp', name: '英国徴用輸送船', speeds: [8, 10, 13], aa: 1, cargo: 12, landing: 1, buoyancy: 35, tonnage: 7000, days: 27, cost: { iron: 20, cement: 10, ammo: 10 }, skilled: 110, crewNeed: 170, fuelUseMul: 1.0,
      note: '英国の定期船・不定期船を徴用した輸送船。世界最大級の商船隊を背景に中型以上の船を揃えやすく、艤装も比較的速い。ただし1隻ごとに大きな船腹を軍へ回すことになる。' },
    NL: { classKey: 'nl_requisitioned_tp', name: '蘭印徴用輸送船', speeds: [9, 11, 14], aa: 1, cargo: 8, landing: 2, buoyancy: 29, tonnage: 5000, days: 24, cost: { iron: 17, cement: 9, ammo: 9 }, skilled: 108, crewNeed: 120, fuelUseMul: 0.92,
      note: '蘭印の島嶼間貨客船を徴用した輸送船。大型ではないが、小さな港への出入りと荷役に慣れ、速力と燃費、艤装の速さに優れる。' },
    AU: { classKey: 'au_requisitioned_tp', name: '豪州徴用輸送船', speeds: [7.5, 9.5, 12], aa: 0, cargo: 7, landing: 1, buoyancy: 26, tonnage: 4500, days: 33, cost: { iron: 18, cement: 9, ammo: 9 }, skilled: 132, crewNeed: 110, fuelUseMul: 1.08,
      note: '豪州の州際・沿岸航路船を徴用した中小型輸送船。遠洋輸送は英国船への依存が大きく、自国船だけでは大型輸送船を揃えにくい。' },
    IT: { classKey: 'it_requisitioned_tp', name: 'イタリア徴用輸送船', speeds: [8, 10, 13], aa: 1, cargo: 10, landing: 1, buoyancy: 31, tonnage: 6500, days: 36, cost: { iron: 21, cement: 11, ammo: 11 }, skilled: 132, crewNeed: 150, fuelUseMul: 1.08,
      note: 'イタリアの貨物船・貨客船を徴用した輸送船。客船は一流でも貨物船隊の更新は遅れ気味で、老朽船や外国中古船を整えるのに時間がかかる。' },
    DE: { classKey: 'de_requisitioned_tp', name: 'ドイツ徴用輸送船', speeds: [9, 11, 14], aa: 1, cargo: 11, landing: 1, buoyancy: 33, tonnage: 7000, days: 27, cost: { iron: 22, cement: 11, ammo: 11 }, skilled: 114, crewNeed: 160, fuelUseMul: 0.9,
      note: 'ドイツの定期船・貨物船を徴用した輸送船。第一次大戦後に再建された船隊は比較的新しく、ディーゼル化が進み、速力と燃費に優れる船が多い。' },
    CN: { classKey: 'cn_requisitioned_tp', name: '中華民国徴用輸送船', speeds: [6.5, 8.5, 11], aa: 0, cargo: 5, landing: 1, buoyancy: 22, tonnage: 3000, days: 36, cost: { iron: 16, cement: 8, ammo: 8 }, skilled: 144, crewNeed: 90, fuelUseMul: 1.18,
      note: '中華民国の沿岸・長江航路船を徴用した小型輸送船。中小型で老朽船が多く、遠洋・沿岸の重要部分を外国船に頼っていたため、軍用輸送への転用にも限界がある。' },
    CCP: { classKey: 'ccp_requisitioned_tp', name: '中国共産党軍徴用輸送船', speeds: [5.5, 7.5, 9.5], aa: 0, cargo: 3, landing: 0, buoyancy: 16, tonnage: 2000, days: 45, cost: { iron: 14, cement: 7, ammo: 7 }, skilled: 156, crewNeed: 60, fuelUseMul: 1.25,
      note: '河川船・小型沿岸船を集めて輸送に転用した船。1935年時点では外洋商船隊はほぼ存在せず、港を確保してからでなければ本格的な海上輸送には使えない。' },
    MAN: { classKey: 'man_requisitioned_tp', name: '満州国徴用輸送船', speeds: [8, 10, 12.5], aa: 1, cargo: 8, landing: 1, buoyancy: 29, tonnage: 5000, days: 27, cost: { iron: 18, cement: 9, ammo: 9 }, skilled: 114, crewNeed: 120, fuelUseMul: 1.05,
      note: '満州国の渤海・黄海航路の石炭船・貨客船を徴用した輸送船。日本系資本と整備の影響で、沿岸船としては比較的整っている。' },
    TH: { classKey: 'th_requisitioned_tp', name: 'タイ徴用輸送船', speeds: [7, 8.5, 11], aa: 0, cargo: 4, landing: 1, buoyancy: 20, tonnage: 2500, days: 36, cost: { iron: 15, cement: 8, ammo: 8 }, skilled: 144, crewNeed: 80, fuelUseMul: 1.15,
      note: 'タイの沿岸・河川輸送船を徴用した小型輸送船。自国商船隊はごく小さく、バンコクの外航輸送は外国船への依存が強かった。' },
    FR: { classKey: 'fr_requisitioned_tp', name: '仏印徴用輸送船', speeds: [8.5, 10.5, 13.5], aa: 1, cargo: 10, landing: 1, buoyancy: 32, tonnage: 6500, days: 30, cost: { iron: 21, cement: 11, ammo: 11 }, skilled: 126, crewNeed: 150, fuelUseMul: 0.98,
      note: '仏印へ寄港する本国定期船とサイゴン・ハイフォン中心の沿岸船を徴用した輸送船。定期船の質は悪くないが、数は限られる。' },
    SU: { classKey: 'su_requisitioned_tp', name: 'ソ連徴用輸送船', speeds: [6.5, 8.5, 11.5], aa: 0, cargo: 8, landing: 1, buoyancy: 28, tonnage: 5000, days: 39, cost: { iron: 19, cement: 10, ammo: 10 }, skilled: 138, crewNeed: 130, fuelUseMul: 1.15,
      note: 'ソ連の国営商船を徴用した輸送船。海域ごとに分散した中小型・沿岸船と老朽化した中古船が多く、太平洋方面の船腹は特に薄い。' }
  };
    // 追加の徴用艦級（2026-12-20 英国輸送船）: 国別平均像とは別枠の
  // 特殊な徴用船。英国の大型客船は1939年の開戦後に徴用されたため
  // 解禁年を持ち、隻数も史実艦名プールの6隻で生涯上限を切る。
  // エンプレス・オブ・アジア等カナディアン・パシフィックの客船は
  // 英海軍省の兵員輸送体系に入っていたため英国陣営で扱う。
  // エンプレス・オブ・ブリテン（42,348総トン）は1940年に失われたため
  // プールに入れず、図鑑エピソードでの言及に留める。
  // 艦名は徴用時期の早い順（オーストラリア1939年9月、ジャパン・カナダ
  // 1939年11月、アジア1941年1月。ロシアは時期未確認のため中間に置く）。
  const EXTRA_REQUISITION_DEFS = [
    { owner: 'UK', classKey: 'uk_hmt_liner_tp', name: '徴用兵員輸送船（客船）',
      speeds: [14, 17, 20], aa: 4, cargo: 16, landing: 1, buoyancy: 50,
      tonnage: 15000, days: 45, cost: { iron: 30, cement: 15, ammo: 20 },
      skilled: 200, crewNeed: 400, fuelUseMul: 1.6, minYear: 1939, lifetimeCap: 6, refitOptions: [],
      namePool: ['エンプレス・オブ・オーストラリア', 'エンプレス・オブ・ジャパン',
        'エンプレス・オブ・カナダ', 'エンプレス・オブ・ロシア',
        'エンプレス・オブ・アジア', 'アクィタニア'],
      note: '大型客船を徴用した高速兵員輸送船。数千名を速く運べるが重装備の揚陸には向かず、失えば戻らない貴重船だった。' },
    // インド・セイロン・海峡植民地沿岸徴用船（2026-12-26）: インド沿岸・ベンガル湾・
    // セイロン・マレー方面の小型沿岸船を現地で徴用する別枠。通常の英国
    // 徴用輸送船より小さい代わりに船腹引き出しも小さい。徴用できる港は
    // インド・セイロン・シンガポール方面に限定し、シンガポール陥落後は
    // 同港では徴用できずインド側の港でのみ続行できる。生涯12隻。
    { owner: 'UK', classKey: 'uk_india_coastal_tp', name: 'インド・セイロン・海峡植民地沿岸徴用船',
      speeds: [7, 9, 11.5], aa: 1, cargo: 6, landing: 1, buoyancy: 24,
      tonnage: 3000, days: 24, cost: { iron: 14, cement: 7, ammo: 7 },
      skilled: 90, crewNeed: 80, fuelUseMul: 0.95, minYear: 1939, lifetimeCap: 12, refitOptions: ['aa_defense'],
      allowedBaseIds: ['bombay', 'karachi', 'calcutta', 'madras', 'chittagong',
        'colombo', 'trincomalee', 'penang', 'singapore'],
      note: 'インド沿岸・ベンガル湾・セイロン・マレーで現地徴用された小型沿岸船。浅い港への出入りに重宝したが積載と速力は限られた。' }
  ];
  const requisitionClassFromDef = (owner, def) => mkClass(owner, def.name, 'TP', 'aux', def.speeds,
    [def.aa, 0, def.cargo, def.landing], [def.buoyancy, 0, 0], [0, 0],
    [def.aa ? 1 : 0, 1, 0], def.refitOptions || ['aa_defense'], def.note,
    { main: 'なし', aaGun: def.aa >= 4 ? '7.6cm高角砲・20mm機銃' : 'なし',
      mg: def.aa ? '自衛用機銃' : 'なし', torp: 'なし', depthCharge: 'なし' }, AUX_LABELS,
    { catalogYear: def.minYear || 1935, owners: [owner], crewNeed: def.crewNeed, fuelUseMul: def.fuelUseMul,
      requisition: { owner, tonnage: def.tonnage, days: def.days, cost: { ...def.cost }, skilled: def.skilled,
        ...(def.minYear ? { minYear: def.minYear } : {}),
        ...(def.lifetimeCap ? { lifetimeCap: def.lifetimeCap } : {}),
        ...(def.namePool ? { namePool: [...def.namePool] } : {}),
        ...(def.allowedBaseIds ? { allowedBaseIds: [...def.allowedBaseIds] } : {}) } });
  registerShipClasses(Object.fromEntries([
    ...Object.entries(REQUISITIONED_TRANSPORT_DEFS).map(([owner, def]) => [def.classKey, requisitionClassFromDef(owner, def)]),
    ...EXTRA_REQUISITION_DEFS.map((def) => [def.classKey, requisitionClassFromDef(def.owner, def)])
  ]));
  // 艦級別の改装前提条件（2026-12-28）: レキシントン級の1943年型・
  // 1944年型は、20.3cm砲塔撤去・両用砲換装の専用1942年改装（60日）を
  // 施工済みでなければ着工できない。見積もり（quoteShipRefit）が
  // この表を読み、UI表示・AI自発改装とも同じ判定を通る。
  const REFIT_PREREQUISITES_BY_CLASS = {
    lexington_cv: {
      aa_1943: ['lexington_aa_refit_1942'],
      aa_1944: ['lexington_aa_refit_1942']
    }
  };
  function getRefitPrerequisites(classKey, presetKey) {
    return REFIT_PREREQUISITES_BY_CLASS[classKey]?.[presetKey] || [];
  }
  function getRefitRoleFactor(shipClass) {
    const cls = typeof shipClass === 'string' ? SHIP_CLASSES[shipClass] : shipClass;
    return REFIT_ROLE_FACTOR[cls?.role] ?? REFIT_ROLE_FACTOR_DEFAULT;
  }
  function getRefitAaDelta(presetKey, shipClass) {
    const preset = REFIT_PRESETS[presetKey];
    if (!preset) return 0;
    const cls = typeof shipClass === 'string' ? SHIP_CLASSES[shipClass] : shipClass;
    const role = cls?.role || '';
    if (presetKey === 'asw_upgrade') return (role === 'SS' || ['BB', 'CV', 'CA'].includes(role)) ? 0 : 1;
    const classKey = typeof shipClass === 'string' ? shipClass : cls?.classKey;
    const byClass = AA_REFIT_DELTA_BY_CLASS[classKey]?.[presetKey];
    if (typeof byClass === 'number') return byClass;
    const byRole = AA_REFIT_DELTA_BY_ROLE[presetKey];
    if (byRole && Object.prototype.hasOwnProperty.call(byRole, role)) return byRole[role];
    return preset.deltaAa || 0;
  }
  // 汎用改装の対空delta合計（図鑑の到達値表示用）。1942年中間増備は
  // 1943年型・1944年型のどちらかがあれば到達値へ吸収され、二重に
  // 数えない（2026-12-25 判断1。実効値側の吸収計算と対になる）。
  function getAaRefitDeltaTotal(shipClass, mods = []) {
    const applied = modArray(mods);
    const hasLater = applied.includes('aa_1943') || applied.includes('aa_1944');
    const absorbed1942 = applied.includes('aa_1942') && hasLater;
    // レキシントン級専用1942年改装も汎用中間増備と同じく後段へ吸収される
    const absorbedLex = applied.includes('lexington_aa_refit_1942') && hasLater;
    return ['aa_1942', 'lexington_aa_refit_1942', 'aa_1943', 'aa_1944', 'asw_upgrade', 'aa_defense', 'apd_transport']
      .filter((rk) => applied.includes(rk)
        && !(rk === 'aa_1942' && absorbed1942)
        && !(rk === 'lexington_aa_refit_1942' && absorbedLex))
      .reduce((sum, rk) => sum + getRefitAaDelta(rk, shipClass), 0);
  }
  function getRefitAswDelta(presetKey, shipClass) {
    const preset = REFIT_PRESETS[presetKey];
    if (!preset) return 0;
    if (presetKey === 'asw_upgrade') {
      const cls = typeof shipClass === 'string' ? SHIP_CLASSES[shipClass] : shipClass;
      return ASW_REFIT_DELTA_BY_ROLE[cls?.role] || 0;
    }
    return preset.deltaAsw || 0;
  }
  function getRefitEffectText(presetKey, shipClass, appliedMods = []) {
    const delta = getRefitAaDelta(presetKey, shipClass);
    if (presetKey === 'aa_1942') {
      if (appliedMods.includes('aa_1943') || appliedMods.includes('aa_1944')) {
        return '対空+0（後段の対空改装へ吸収済み）';
      }
      return `対空+${delta}（1943年型・1944年型の施工時はその到達値へ吸収）`;
    }
    if (presetKey === 'lexington_aa_refit_1942') {
      if (appliedMods.includes('aa_1943') || appliedMods.includes('aa_1944')) {
        return '対空+0（後段の対空改装へ吸収済み）';
      }
      return `対空+${delta}（20.3cm砲塔撤去・12.7cm両用砲16門へ換装。1943年型・1944年型の前提）`;
    }
    if (presetKey === 'aa_1943' || presetKey === 'aa_1944') {
      const otherKey = presetKey === 'aa_1943' ? 'aa_1944' : 'aa_1943';
      const otherDelta = appliedMods.includes(otherKey) ? getRefitAaDelta(otherKey, shipClass) : 0;
      if (otherDelta) return `対空+${delta}（${otherKey === 'aa_1943' ? '第一段階' : '第二段階'}と合わせて対空+${delta + otherDelta}）`;
      // 1942年中間増備施工済みでは、その分が到達値へ吸収されるため
      // 実増分は差し引きで示す（2026-12-25 判断1）。
      if (appliedMods.includes('aa_1942')) {
        const midDelta = getRefitAaDelta('aa_1942', shipClass);
        return `対空+${delta - midDelta}（1942年中間増備と合わせて対空+${delta}）`;
      }
      if (appliedMods.includes('lexington_aa_refit_1942')) {
        const midDelta = getRefitAaDelta('lexington_aa_refit_1942', shipClass);
        return `対空+${delta - midDelta}（1942年改装と合わせて対空+${delta}）`;
      }
      return `対空+${delta}`;
    }
    if (presetKey === 'asw_upgrade') return `対潜+${getRefitAswDelta(presetKey, shipClass)}・対空+${delta}`;
    if (presetKey === 'katori_asw_refit') return '対潜14・対空+4・魚雷撤去';
    if (presetKey === 'ise_hybrid_refit') {
      // 汎用対空改装施工済み（対空25）では変換先諸元24へ吸収され対空は下がる。
      return appliedMods.includes('aa_1943') || appliedMods.includes('aa_1944')
        ? '主砲8門・搭載機22機・対空24（施工済み対空改装は吸収）'
        : '主砲8門・搭載機22機・対空+9';
    }
    if (presetKey === 'kitakami_torpedo_refit') {
      return appliedMods.includes('aa_1943') || appliedMods.includes('aa_1944') || appliedMods.includes('asw_upgrade')
        ? '61cm魚雷40門・対空12（施工済み汎用改装は吸収）・搭載機なし・最高速力31kt'
        : '61cm魚雷40門・対空+3・搭載機なし・最高速力31kt';
    }
    if (presetKey === 'hosho_deck_extension_1944') {
      // 汎用対空改装施工済み（対空12）では変換先諸元12へ吸収され対空は変わらない。
      // 固定の「対空+6」表示は実結果と食い違うため施工状態で出し分ける（監査2026-12-23、対空12決定）。
      return appliedMods.includes('aa_1943') || appliedMods.includes('aa_1944')
        ? '飛行甲板180.8m・対空12（施工済み対空改装は吸収）・砲撃なし・搭載機21機維持'
        : '飛行甲板180.8m・対空+6・砲撃なし・搭載機21機維持';
    }
    if (presetKey === 'nagato_aa_refit_1944' || presetKey === 'kongo_aa_refit_1944') {
      return appliedMods.includes('aa_1943') || appliedMods.includes('aa_1944')
        ? '対空28（施工済み対空改装は吸収）・25mm機銃大量増設・電探増備'
        : '対空+10（対空28）・25mm機銃大量増設・電探増備';
    }
    if (presetKey === 'maya_aa_refit') {
      return appliedMods.includes('aa_defense') || appliedMods.includes('aa_1943') || appliedMods.includes('aa_1944')
        ? '主砲8門・対空30・搭載機1機（施工済み汎用改装は吸収）'
        : '主砲8門・対空+21（対空30）・搭載機1機';
    }
    if (presetKey === 'tama_aa_refit') {
      return appliedMods.includes('aa_1943') || appliedMods.includes('aa_1944') || appliedMods.includes('asw_upgrade')
        ? '対空20・対潜14（施工済み汎用改装は吸収）・搭載機なし'
        : '対空+11（対空20）・対潜+8（対潜14）・搭載機なし';
    }
    if (presetKey === 'aoba_modernize' || presetKey === 'furutaka_modernize') return '20.3cm連装砲6門・四連装魚雷8門・水上機2機搭載可';
    if (presetKey === 'aa_defense') {
      // 戦闘艦は積載-1を付けない（積載0〜1の艦級で負数になるため）
      const role = (typeof shipClass === 'string' ? SHIP_CLASSES[shipClass] : shipClass)?.role;
      return ['CV', 'CVL', 'CVE', 'BB', 'CA', 'CL', 'DD', 'SS'].includes(role)
        ? `対空+${delta}` : `対空+${delta}・積載-1`;
    }
    if (presetKey === 'apd_transport') return '対空+2・積載+4・揚陸艇+3';
    return null;
  }
  function aaModLabel(owner, presetKey, classKey) {
    // 陸軍特殊船（神州丸・あきつ丸・にぎつ丸）の増備は海軍の25mmでなく
    // 陸軍の九八式20mm高射機関砲（熊野丸は25mm装備のため除く）。
    // aa_1944単独・併用でも25mm表示にならないよう全段階で出し分ける
    // （2026-12-25神州丸監査。従来は aa_defense のみ対応していた）。
    if (['lsv_shinshumaru', 'lsv_akitsumaru', 'lsv_nigitsumaru'].includes(classKey)) {
      return presetKey === 'aa_defense' ? '九八式20mm高射機関砲増設'
        : '九八式20mm高射機関砲・高射砲増設';
    }
    if (presetKey === 'aa_defense') {
      if (owner === 'JP') return '25mm連装機銃増設';
      if (owner === 'UK' || owner === 'AU') return '20mmエリコン機銃増設';
      return '20mm機銃増設';
    }
    if (presetKey === 'lexington_aa_refit_1942') return '12.7cm両用砲16門・28mm／20mm機銃';
    if (presetKey === 'aa_1942') {
      if (owner === 'UK' || owner === 'AU') return '20mmエリコン機銃大量増設';
      return '20mm機銃大量搭載・40mm換装開始';
    }
    if (owner === 'JP') return presetKey === 'aa_1944' ? '25mm三連装機銃群増設' : '25mm三連装機銃増設';
    if (owner === 'UK' || owner === 'AU') return 'ポンポン／ボフォース・20mm機銃増設';
    if (owner === 'FR' || owner === 'NL') return 'ボフォース40mm・20mm機銃増設';
    return '40mm・20mm機銃増設';
  }
  function secGunLabelForClass(base, mods, originalLabel, classKey) {
    const applied = modArray(mods);
    const conversion = applied.find((mk) => REFIT_PRESETS[mk]?.convertMap && REFIT_PRESETS[mk]?.secGunLabel);
    if (conversion) return REFIT_PRESETS[conversion].secGunLabel;
    const generic = ['aa_1944', 'aa_1943', 'lexington_aa_refit_1942', 'aa_1942', 'aa_defense'].find((mk) => applied.includes(mk));
    if (!generic) return originalLabel;
    const label = aaModLabel(base?.owner, generic, classKey);
    return originalLabel.includes(label) ? originalLabel : `${originalLabel}＋${label}`;
  }

  const modArray = (v) => (Array.isArray(v) ? v : (typeof v === 'string' && v ? [v] : []));
  // 軽量化: Set/スプレッド確保を避け、出現順・重複除去は従来どおり手作業で集める
  const getShipAppliedMods = (ship) => {
    const out = [];
    const addAll = (v) => {
      if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) if (!out.includes(v[i])) out.push(v[i]); }
      else if (typeof v === 'string' && v && !out.includes(v)) out.push(v);
    };
    addAll(ship?.mods); addAll(ship?.refits); addAll(ship?.fieldMods);
    return out;
  };

  // 艦級別装甲係数（史実の舷側・甲板全体の防御に基づく相対値。1.0=艦種標準）。
  // 飛行甲板装甲だけの順序ではない: レキシントン級1.35は巡洋戦艦船体の
  // 舷側・甲板全体、イラストリアス級1.3は装甲飛行甲板を含む全体の防御
  // （2026-12-25 判断10。現行順序を維持する）。
  const CLASS_ARMOR_SCALE = {
    yamato_bb: 1.35, yamato_1944_bb: 1.35, yamato_1945_bb: 1.35, super_yamato_bb: 1.5, nagato_bb: 1.1, nagato_1935_bb: 1.05, nagato_1944_bb: 1.1, fuso_bb: 0.95, fuso_1935_bb: 0.95, fuso_1944_bb: 0.95, ise_bb: 0.95, ise_1935_bb: 0.95, kongo_bb: 0.8, kongo_1935_bb: 0.75, kongo_1944_bb: 0.8,
    akagi_cv: 1.25, akagi_3deck_cv: 1.25, kaga_cv: 1.2, kaga_3deck_cv: 1.2, shokaku_cv: 1.0, taiho_cv: 1.45, shinano_cv: 1.4,
    hosho_cv: 0.45, hosho_1944_cv: 0.45, ryujo_cv: 0.55, ryujo_1935_cv: 0.5, unryu_cv: 0.85, chitose_cs: 0.7,
    takao_ca: 1.05, takao_early_ca: 1.05, myoko_ca: 1.0, myoko_1935_ca: 1.0, mogami_ca: 1.0, mogami_cl: 1.0, tone_ca: 1.0, aoba_ca: 0.85, furutaka_ca: 0.85, aoba_early_ca: 0.85, furutaka_early_ca: 0.85,
    kuma_cl: 0.9, nagara_cl: 0.9, sendai_cl: 0.9, tenryu_cl: 0.8, yubari_cl: 0.75,
    lexington_cv: 1.35, yorktown_cv: 1.0, wasp_cv: 0.8, essex_cv: 1.0, midway_cv: 1.5,
    nc_bb: 1.15, iowa_bb: 1.2, neworleans_ca: 1.05, portland_ca: 1.0, pensacola_ca: 0.9, desmoines_ca: 1.1, atlanta_cl: 0.85,
    // 2026-12-16精査追加艦のうち、改装前艦・同型艦と装甲水準が明らかなもの（未登録=1.0のままにしない）
    ise_hybrid_bb: 0.95, maya_aa_ca: 1.05, kitakami_torpedo_cl: 0.9, isuzu_aa_cl: 0.9, tama_aa_cl: 0.9, chitose_cvl: 0.7, hiyo_cv: 0.7,
    alaska_ca: 0.9, southdakota_bb: 1.2, montana_bb: 1.3,
    pennsylvania_bb: 1.05, newmexico_bb: 1.05, colorado_bb: 1.05, newyork_bb: 1.05, arkansas_bb: 1.05, wyoming_bb: 1.05,
    ranger_cv: 0.8, langley_cvl: 0.6, independence_cvl: 0.8, saipan_cvl: 0.8,
    bogue_cve: 0.55, casablanca_cve: 0.55, sangamon_cve: 0.55, charger_cve: 0.55, long_island_cve: 0.55, commencement_bay_cve: 0.6, juneau_cl: 0.85, oakland_cl: 0.85, nevada_bb: 1.05, tennessee_bb: 1.05, armored_cruiser: 0.9,
    uk_queen_elizabeth_bb: 1.15, uk_warspite_bb: 1.15, uk_revenge_bb: 1.05, uk_renown_bc: 0.7, uk_repulse_bc: 0.55, uk_king_george_v_bb: 1.2, uk_nelson_bb: 1.2, uk_hermes_cv: 0.6, uk_illustrious_cv: 1.3, uk_indomitable_cv: 1.25, uk_implacable_cv: 1.25, uk_colossus_cv: 0.6, uk_unicorn_cv: 0.7, uk_attacker_cve: 0.5, uk_ruler_cve: 0.5, uk_roberts_monitor: 1.0, uk_eagle_cv: 0.65, uk_amc: 0.5, uk_glen_lsi: 0.6, uk_lst2: 0.55, uk_sub_depot: 0.6, uk_dale_tanker: 0.55, uk_abdiel_ml: 0.6, o21_class: 1.0, zwaardvisch_class: 1.0, uk_county_kent_ca: 0.75, uk_county_london_ca: 0.8, uk_exeter_ca: 0.8, uk_hawkins_ca: 0.85, uk_town_southampton_cl: 0.9, uk_town_edinburgh_cl: 0.95, uk_fiji_cl: 0.9, uk_dido_cl: 0.85, uk_leander_cl: 0.85, uk_arethusa_cl: 0.8, uk_swiftsure_cl: 0.9, uk_emerald_cl: 0.8, uk_danae_cl: 0.75, uk_c_class_cl: 0.75, de_ruyter: 0.8, java_class: 0.8, tromp_class: 0.7, soerabaia: 1.0, karel_doorman_qh1: 0.6, duguay_trouin_cl: 0.7, suffren_ca: 0.85, richelieu_bb: 1.25, la_galissonniere_cl: 0.9, dixmude_cve: 0.5, arromanches_cv: 0.6, duquesne_ca: 0.65
  };

  function createShipParts(classKey, mods = []) {
    const base = SHIP_CLASSES[classKey], tpl = LAYOUT_TEMPLATES[base?.layout || 'dd'] || LAYOUT_TEMPLATES.dd;
    const wLabels = base?.weaponLabels || {};
    // classKey='toString' 等で継承プロパティを装甲係数と誤認し armor が
    // NaN になるのを防ぐ（未知艦級は係数1.0）
    const armorScale = (classKey && Object.hasOwn(CLASS_ARMOR_SCALE, classKey)
      ? CLASS_ARMOR_SCALE[classKey] : null) || 1.0;
    const parts = tpl.map(([id, fallback, type, pos, side, armor]) => {
      const originalLabel = wLabels[id] || fallback;
      return { id, label: type === 'secGun' ? secGunLabelForClass(base, mods, originalLabel, classKey) : originalLabel,
        type, pos, side, armor: Math.max(1, Math.round(armor * armorScale)), hp: 100, fire: 0, flood: 0, submerged: false };
    });
    // torpPower>0 なのに魚雷区画が無い艦級（レナウン級・PT艇・米護衛
    // 駆逐艦等17件）は、図鑑に魚雷威力が出るのに戦闘で撃てない死に値に
    // なっていた（監査2026-12-25 C1）。レイアウトに無い場合は魚雷区画を
    // 補い、「torpPower>0 ⇔ 魚雷区画あり」を成立させる。
    if ((base?.torpPower || 0) > 0 && !parts.some((p) => p.type === 'torpedo')) {
      const armor = Math.max(1, Math.min(8, Math.round((base.buoyancy || 30) / 12)));
      parts.push({ id: 'torp1', label: wLabels.torp1 || wLabels.torp || '魚雷発射管',
        type: 'torpedo', pos: 'mid', side: 'center', armor, hp: 100, fire: 0, flood: 0, submerged: false });
    }
    return parts;
  }

  function ensureShipState(ship) {
    if (!ship) return null;
    if (!Array.isArray(ship.refits)) ship.refits = modArray(ship.mods).filter((m) => REFIT_PRESETS[m]?.kind !== 'fieldMod');
    if (!Array.isArray(ship.fieldMods)) ship.fieldMods = modArray(ship.mods).filter((m) => REFIT_PRESETS[m]?.kind === 'fieldMod');
    ship.mods = getShipAppliedMods(ship);
    if (!ship.equipment || typeof ship.equipment !== 'object') {
      ship.equipment = { surfaceRadar: ship.surfaceRadarNm !== undefined ? { rangeNm: ship.surfaceRadarNm } : null, airRadar: ship.airRadarNm !== undefined ? { rangeNm: ship.airRadarNm } : null };
    }
    ship.parts = Array.isArray(ship.parts) && ship.parts.length ? ship.parts.map((p) => ({ ...p })) : createShipParts(ship.classKey, ship.mods);
    // 旧セーブ艦に魚雷区画が無く torpPower>0 の場合は補う（監査2026-12-25 C1）
    if ((SHIP_CLASSES[ship.classKey]?.torpPower || 0) > 0
      && !ship.parts.some((p) => p.type === 'torpedo')) {
      ship.parts.push(...createShipParts(ship.classKey, ship.mods).filter((p) => p.type === 'torpedo'));
    }
    const sc = SHIP_CLASSES[ship.classKey];
    if (sc?.role === 'SS') {
      if (typeof ship.torpCount !== 'number') ship.torpCount = sc.torpCount ?? 12;
      if (typeof ship.midgetCount !== 'number') ship.midgetCount = ship.hasMidget ? 1 : (sc.midgetCap || 0);
    }
    ship.landingCraftLost = typeof ship.landingCraftLost === 'number' ? ship.landingCraftLost : 0;
    ship.listDeg = typeof ship.listDeg === 'number' ? ship.listDeg : 0;
    ship.counterFloodCount = typeof ship.counterFloodCount === 'number' ? ship.counterFloodCount : 0;
    ship.sunk = Boolean(ship.sunk);
    ship.sunkReason = ship.sunkReason || null;
    return ship;
  }

  function ensureSubmarineState(fleet, sampleShip = null) {
    if (!fleet) return null;
    const sh = sampleShip || (fleet.ships || []).find((x) => !x.sunk) || (fleet.ships || [])[0];
    const sc = sh ? SHIP_CLASSES[sh.classKey] : null;
    if (fleet.type !== 'SS' && sc?.role !== 'SS') return null;
    fleet.type = 'SS';
    if (!['surface', 'periscope', 'deep'].includes(fleet.subDepth)) fleet.subDepth = 'periscope';
    if (typeof fleet.batteryMax !== 'number') fleet.batteryMax = sc?.batteryMax || 100;
    if (typeof fleet.batteryPct !== 'number') fleet.batteryPct = 100;
    if (typeof fleet.suppressedTurns !== 'number') fleet.suppressedTurns = 0;
    if (typeof fleet.subStrikeCooldown !== 'number') fleet.subStrikeCooldown = 0;
    return fleet;
  }

  function setSubmarineDepth(fleet, nextDepth) {
    if (!ensureSubmarineState(fleet)) return { ok: false, reason: '潜水艦部隊ではありません。' };
    if (!['surface', 'periscope', 'deep'].includes(nextDepth)) return { ok: false, reason: '無効な深度指定です。' };
    if (nextDepth !== 'surface' && (fleet.batteryPct ?? 100) <= 5) return { ok: false, reason: '蓄電池残量が限界（5%以下）のため潜航できません（浮上充電が必要）。' };
    if (nextDepth === 'periscope' && (fleet.suppressedTurns || 0) > 0) return { ok: false, reason: `爆雷制圧を受けているため潜望鏡深度へ浮上できません（残${fleet.suppressedTurns}時間）。` };
    fleet.subDepth = nextDepth;
    if (nextDepth !== 'surface') fleet.radioSilence = true;
    return { ok: true, depth: nextDepth, label: { surface: '水上航行（高速・充電可）', periscope: '潜望鏡深度（隠密・雷撃可）', deep: '深々度潜航（極低速・爆雷回避）' }[nextDepth] };
  }

  const s = (name, classKey, mods = [], extra = {}) => ({ name, classKey, mods, ...extra });
  const fDef = (id, name, short, owner, type, formation, lat, lon, speedMode, radioSilence, fuel, maxFuel, baseFuelPerHour, maxFuelMultiplier, ships, extra = {}) => ({
    id, name, short, owner, type, formation, spawnTurn: 1, lat, lon, speedMode, radioSilence, fuel, maxFuel, ammoPct: 100, waterPct: 100,
    baseFuelPerHour, ecoFuelMultiplier: 0.55, maxFuelMultiplier, knownBy: { JP: owner === 'JP', US: owner === 'US' }, ships, ...extra
  });

  // ソロモンショート（1942年8月24日06:00開始・8月27日06:00終了）初期配備。
  // 搭載機数は配属ではなく出撃可能な稼働機数で表す（サラトガ72機＝
  // VF-5 27＋VB-3/VS-3 32＋VT-8 13。2027-01-01初期配置同時是正）。
  // TF11は8月24日時点の12隻（豪巡洋艦2隻・駆逐艦7隻を含む）、TF18は
  // 8月23日夕に補給分離して海戦に参加しない。秋月・照月は二一号電探を
  // 搭載しなかったため、秋月には電探0を明示する。米艦の対空増備は
  // 1943年型ではなく1942年中間増備（aa_1942）で表す（2026-12-25 判断1。
  // サラトガ・エンタープライズと随伴巡洋艦・ノースカロライナ）。
  // 艦載水偵は汎用初期配備
  // （1935年想定の九四式・九五式水偵）ではなく、1942年時点の零式水偵／
  // 零式水上観測機・OS2Uを明示する（2026-12-23監査）。
  // 朝潮型3隻（峯雲・夏雲・朝雲）の中間増備（25mm化）は、1942年8月時点で
  // 済んでいたか艦ごとに未確定で、初期mod付与は推測扱い（wikiにも明記）。
  // 摩耶・鳥海の中間増備は、改装前形態の基礎対空を竣工時へ戻した分を
  // 1942年姿へ戻すもので、機銃増備の小規模な実施を前提とする。
  // 翔鶴21号電探: 搭載時期は資料が割れる（1942年6月修理時説と9月説）。
  // 本作は6月説を採り翔鶴のみ30nm、瑞鶴には付けない（2027-01-01記録）。
  const INITIAL_FLEET_DEFS = [
    fDef('jp_3rd_fleet', '第三艦隊（空母機動部隊本隊）', '機動部隊本隊', 'JP', 'CV', 'ring', -4.85, 158.60, 'cruise', true, 1600, 1900, 13, 1.8,
      [s('翔鶴', 'shokaku_cv', [], { airRadarNm: 30, airUnits: { zero_21: 27, val_11: 27, kate_12: 18 } }), s('瑞鶴', 'shokaku_cv', [], { airUnits: { zero_21: 27, val_11: 26, kate_12: 18 } }), s('秋雲', 'kagero_dd'), s('夕雲', 'yugumo_dd'), s('巻雲', 'yugumo_dd'), s('風雲', 'yugumo_dd'), s('初風', 'kagero_dd'), s('秋月', 'akizuki_dd', [], { airRadarNm: 0, surfaceRadarNm: 0 })]),
    fDef('jp_3rd_vanguard', '第三艦隊（前衛部隊）', '機動前衛部隊', 'JP', 'BB', 'line_ahead', -5.25, 158.95, 'cruise', true, 1800, 2100, 14, 1.8,
      [s('比叡', 'kongo_bb', [], { airUnits: { jake_0: 1, f1m2_pete: 2 } }), s('霧島', 'kongo_bb', [], { airUnits: { jake_0: 1, f1m2_pete: 2 } }), s('熊野', 'mogami_ca', [], { airUnits: { jake_0: 2, f1m2_pete: 1 } }), s('鈴谷', 'mogami_ca', [], { airUnits: { jake_0: 2, f1m2_pete: 1 } }), s('筑摩', 'tone_ca', [], { airUnits: { jake_0: 3, f1m2_pete: 2 } }), s('長良', 'nagara_cl', [], { airUnits: { f1m2_pete: 1 } }), s('野分', 'kagero_dd'), s('舞風', 'kagero_dd'), s('谷風', 'kagero_dd')]),
    fDef('jp_ryujo_det', '機動部隊支隊（龍驤分派隊）', '龍驤分派隊', 'JP', 'CV', 'double_column', -6.15, 159.35, 'cruise', true, 1100, 1300, 9, 1.8,
      [s('龍驤', 'ryujo_cv', [], { airUnits: { zero_21: 24, kate_12: 9 } }), s('利根', 'tone_ca', [], { airUnits: { jake_0: 3, f1m2_pete: 2 } }), s('天津風', 'kagero_dd'), s('時津風', 'kagero_dd')]),
    fDef('jp_2nd_fleet', '第二艦隊（前進部隊）', '前進部隊', 'JP', 'CA', 'line_ahead', -5.55, 157.85, 'cruise', true, 2500, 2950, 18, 1.8,
      [s('愛宕', 'takao_ca', [], { airUnits: { jake_0: 2, f1m2_pete: 1 } }), s('高雄', 'takao_ca', [], { airUnits: { jake_0: 2, f1m2_pete: 1 } }), s('妙高', 'myoko_ca', [], { airUnits: { jake_0: 2, f1m2_pete: 1 } }), s('羽黒', 'myoko_ca', [], { airUnits: { jake_0: 2, f1m2_pete: 1 } }), s('摩耶', 'takao_early_ca', ['aa_defense'], { airUnits: { jake_0: 2, f1m2_pete: 1 } }), s('由良', 'nagara_cl', [], { airUnits: { f1m2_pete: 1 } }), s('千歳', 'chitose_cs', [], { airUnits: { jake_0: 8, f1m2_pete: 8 } }), s('黒潮', 'kagero_dd'), s('親潮', 'kagero_dd'), s('早潮', 'kagero_dd'), s('峯雲', 'asashio_dd', ['aa_defense']), s('夏雲', 'asashio_dd', ['aa_defense']), s('朝雲', 'asashio_dd', ['aa_defense']), s('村雨', 'shiratsuyu_dd'), s('五月雨', 'shiratsuyu_dd'), s('春雨', 'shiratsuyu_dd')]),
    fDef('jp_mutsu_support', '支援隊（戦艦陸奥隊）', '陸奥支援隊', 'JP', 'BB', 'double_column', -4.45, 157.60, 'eco', true, 900, 1300, 9, 1.8,
      [s('陸奥', 'nagato_bb', [], { airUnits: { jake_0: 1, f1m2_pete: 2 } }), s('嵐', 'kagero_dd'), s('萩風', 'kagero_dd')], { waterPct: 92 }),
    fDef('jp_reinforce', 'ガダルカナル増援船団', '増援船団', 'JP', 'TP', 'double_column', -6.40, 157.20, 'cruise', true, 1650, 1900, 12, 1.7,
      [s('ぼすとん丸', 'tp_transport'), s('大福丸', 'tp_transport'), s('金龍丸', 'tp_transport'), s('神通', 'sendai_cl', [], { airUnits: { f1m2_pete: 1 } }), s('陽炎', 'kagero_dd'), s('磯風', 'kagero_dd'), s('海風', 'shiratsuyu_dd'), s('江風', 'shiratsuyu_dd'), s('涼風', 'shiratsuyu_dd'), s('睦月', 'mutsuki_dd'), s('弥生', 'mutsuki_dd'), s('卯月', 'mutsuki_dd'), s('哨戒艇1号', 'pb_patrol'), s('哨戒艇2号', 'pb_patrol'), s('哨戒艇34号', 'pb_patrol'), s('哨戒艇35号', 'pb_patrol')],
      { cargoLoad: { fuel: 200, ammo: 450, food: 500, water: 200, cement: 350 } }),
    fDef('jp_8th_fleet', '第八艦隊（外南洋部隊主隊）', '第八艦隊', 'JP', 'CA', 'echelon', -7.02, 156.22, 'cruise', true, 1050, 1250, 8, 1.8,
      [s('鳥海', 'takao_early_ca', ['aa_defense'], { airUnits: { jake_0: 2, f1m2_pete: 1 } }), s('天龍', 'tenryu_cl'), s('夕張', 'yubari_cl'), s('追風', 'kamikaze_dd')]),
    // 旧位置(-6.72,156.55)はチョイセル島ポリゴン上で、AI・手動とも
    // どの進路も陸地接触となり1nmも動けなかった。島北の海上へ最小移動
    // （2026-12-28ソロモン再点検）。
    fDef('jp_cruiser_div6', '第六戦隊（機動支援隊）', '第六戦隊', 'JP', 'CA', 'line_ahead', -6.50, 156.55, 'cruise', true, 1100, 1300, 8, 1.8,
      [s('青葉', 'aoba_ca', [], { airUnits: { jake_0: 1, f1m2_pete: 1 } }), s('衣笠', 'aoba_ca', [], { airUnits: { jake_0: 1, f1m2_pete: 1 } }), s('古鷹', 'furutaka_ca', [], { airUnits: { jake_0: 1, f1m2_pete: 1 } })]),
    fDef('jp_sub_i11', '伊11潜水艦（第一潜水戦隊旗艦）', '伊11潜', 'JP', 'SS', 'double_column', -10.35, 162.55, 'cruise', true, 920, 1050, 4, 1.6,
      [s('伊11', 'i_boat_ss', [], { airUnits: { e14y_glenn: 1 } })], { subDepth: 'periscope', batteryPct: 95 }),
    fDef('jp_sub_i15', '伊15潜水艦（先遣支隊）', '伊15潜', 'JP', 'SS', 'double_column', -10.60, 162.70, 'cruise', true, 900, 1000, 4, 1.6,
      [s('伊15', 'i_boat_ss', [], { airUnits: { e14y_glenn: 1 } })], { subDepth: 'periscope', batteryPct: 95 }),
    fDef('jp_sub_i17', '伊17潜水艦（先遣支隊）', '伊17潜', 'JP', 'SS', 'double_column', -10.10, 162.25, 'cruise', true, 900, 1000, 4, 1.6,
      [s('伊17', 'i_boat_ss', [], { airUnits: { e14y_glenn: 1 } })], { subDepth: 'periscope', batteryPct: 95 }),
    fDef('jp_sub_i19', '伊19潜水艦（先遣支隊）', '伊19潜', 'JP', 'SS', 'double_column', -10.85, 162.85, 'cruise', true, 900, 1000, 4, 1.6,
      [s('伊19', 'i_boat_ss', [], { airUnits: { e14y_glenn: 1 } })], { subDepth: 'periscope', batteryPct: 95 }),
    fDef('jp_sub_i26', '伊26潜水艦（先遣支隊）', '伊26潜', 'JP', 'SS', 'double_column', -11.45, 163.55, 'cruise', true, 900, 1000, 4, 1.6,
      [s('伊26', 'i_boat_ss', [], { airUnits: { e14y_glenn: 1 } })], { subDepth: 'periscope', batteryPct: 95 }),
    // 伊33: 1942年8月24日にソロモン東方哨戒線（09°21′S 163°35′E付近で
    // エンタープライズ機に攻撃された）。伊25は米西海岸へ向かい9月9日に
    // オレゴン空襲を行ったため同日にソロモンにはいない（2026-12-28再点検）。
    // 伊33は艦載水偵を持たないため airUnits を空で明示する（省略すると
    // 艦級既定の零式小型水偵が付く）。
    fDef('jp_sub_i33', '伊33潜水艦（先遣支隊・ソロモン東方哨戒線）', '伊33潜', 'JP', 'SS', 'double_column', -9.35, 163.58, 'cruise', true, 900, 1000, 4, 1.6,
      [s('伊33', 'i_boat_ss', [], { airUnits: {} })], { subDepth: 'periscope', batteryPct: 95 }),
    fDef('us_tf11', '第11任務部隊（TF11・サラトガ基幹）', 'TF11', 'US', 'CV', 'ring', -9.35, 163.20, 'cruise', true, 2200, 2600, 16, 1.8,
      [s('サラトガ', 'lexington_cv', ['lexington_aa_refit_1942'], { airUnits: { f4f_4: 27, sbd_3: 32, tbf_1: 13 } }), s('ミネアポリス', 'neworleans_ca', ['aa_1942'], { airUnits: { os2u_3: 2 } }), s('ニューオーリンズ', 'neworleans_ca', ['aa_1942'], { airUnits: { os2u_3: 2 } }), s('オーストラリア', 'au_county_ca', [], { airUnits: { os2u_3: 1 } }), s('ホバート', 'au_leander_cl', [], { airUnits: { os2u_3: 1 } }), s('フェルプス', 'porter_dd'), s('ファラガット', 'farragut_dd'), s('ウォーデン', 'farragut_dd'), s('マクドノー', 'farragut_dd'), s('デューイ', 'farragut_dd'), s('バグレイ', 'bagley_dd'), s('パターソン', 'bagley_dd')]),
    fDef('us_tf16', '第16任務部隊（TF16・エンタープライズ基幹）', 'TF16', 'US', 'CV', 'ring', -9.85, 163.75, 'cruise', true, 2300, 2700, 17, 1.8,
      [s('エンタープライズ', 'yorktown_cv', ['aa_1942'], { airUnits: { f4f_4: 27, sbd_3: 36, tbf_1: 14 } }), s('ノースカロライナ', 'nc_bb', ['aa_1942']), s('ポートランド', 'portland_ca', ['aa_1942'], { airUnits: { os2u_3: 2 } }), s('アトランタ', 'atlanta_cl'), s('バルチ', 'porter_dd'), s('モーリー', 'gridley_dd'), s('エルレット', 'benham_dd'), s('ベンハム', 'benham_dd'), s('モンセン', 'benson_dd'), s('グレイソン', 'benson_dd')]),
    fDef('us_tf18', '第18任務部隊（TF18・ワスプ基幹・8月23日夕に補給分離し海戦不参加）', 'TF18', 'US', 'CV', 'ring', -13.60, 165.40, 'cruise', true, 1250, 2500, 17, 1.8,
      [s('ワスプ', 'wasp_cv', ['aa_1942'], { airUnits: { f4f_4: 29, sbd_3: 36, tbf_1: 12 } }), s('サンフランシスコ', 'neworleans_ca', ['aa_1942'], { airUnits: { os2u_3: 2 } }), s('ソルトレイクシティ', 'pensacola_ca', ['aa_1942'], { airUnits: { os2u_3: 2 } }), s('サンフアン', 'atlanta_cl'), s('ファーレンホルト', 'benson_dd'), s('アーロン・ワード', 'benson_dd'), s('ブキャナン', 'benson_dd'), s('ラング', 'benham_dd'), s('スタック', 'benham_dd'), s('スタレット', 'benham_dd'), s('セルフリッジ', 'porter_dd')],
      { waterPct: 78, waypoints: [[-15.10, 166.65], [-16.55, 168.00]], withdrawDest: 'エファテ・ヌメア方面' }),
    fDef('us_tf62_screen', 'ガダルカナル警戒部隊', 'ガ島警戒隊', 'US', 'DD', 'line_ahead', -9.28, 160.02, 'cruise', true, 800, 1000, 7, 1.8,
      [s('ブルー', 'bagley_dd'), s('ヘンリー', 'bagley_dd'), s('コルホーン', 'apd_us'), s('リトル', 'apd_us')]),
    fDef('us_sub_s38', 'S-38潜水艦（第42潜水隊）', 'S-38潜', 'US', 'SS', 'double_column', -7.45, 156.45, 'cruise', true, 550, 650, 3, 1.5,
      [s('S-38', 's_boat_ss')], { subDepth: 'periscope', batteryPct: 90 }),
    fDef('us_sub_s44', 'S-44潜水艦（第42潜水隊）', 'S-44潜', 'US', 'SS', 'double_column', -5.45, 153.20, 'cruise', true, 550, 650, 3, 1.5,
      [s('S-44', 's_boat_ss')], { subDepth: 'periscope', batteryPct: 90 })
  ];

  const isAxisSide = (owner) => {
    const ak = global.SolomonLogistics?.getAllianceKey?.(owner);
    return ak ? ak === 'AXIS' : global.SolomonConstants.FALLBACK_ALLIANCE_AXIS.includes(owner);
  };
  const canRoleCounterFlood = (role) => Boolean(SHIP_ROLE_DEFS[role]?.canCounterFlood);
  const CARRIER_ROLES = global.SolomonConstants.CARRIER_ROLES; // 正本: game/constants.js
  const isCarrierRole = (role) => CARRIER_ROLES.includes(role);
  const isAdjacentPos = (a, b) => (a === 'fore' && b === 'mid') || (a === 'mid' && (b === 'fore' || b === 'aft')) || (a === 'aft' && b === 'mid');
  const getStructuralSinkThreshold = (buoyancy) => (buoyancy || 35) <= 30 ? 60 : (buoyancy || 35) <= 55 ? 48 : 38;
  const getAliveShips = (fleet) => (fleet?.ships || []).filter((sh) => !sh.sunk);
  const pickRandomShip = (ships) => { const c = (ships || []).filter((sh) => !sh.sunk); return c.length ? c[Math.floor(rngRandom() * c.length)] : null; };
  const pickWeightedShip = (ships, weightFn) => {
    const pool = [];
    (ships || []).forEach((sh) => { if (!sh.sunk) { const w = weightFn(SHIP_CLASSES[sh.classKey]?.role || 'DD'); for (let i = 0; i < w; i++) pool.push(sh); } });
    return pool[Math.floor(rngRandom() * pool.length)] || null;
  };

  const AUX_SHIP_ROLES = new Set(['TP', 'AO', 'AR', 'AF', 'LSV']);
  const isAuxiliaryShipRole = (role) => AUX_SHIP_ROLES.has(role);

  function inferFleetTypeFromShips(ships) {
    const roles = (ships || []).filter((sh) => !sh.sunk).map((sh) => SHIP_CLASSES[sh.classKey]?.role || 'DD');
    if (!roles.length) return 'DD';
    if (roles.every((r) => r === 'SS')) return 'SS';
    for (const r of ['CV', 'CVL', 'CVE', 'TP', 'LSV', 'AO', 'BB', 'CA', 'CL', 'AMC', 'CS', 'AV', 'AR', 'AF', 'APD', 'PB', 'DE', 'DD']) {
      if (roles.includes(r)) {
        if (['LSV', 'AO', 'AR', 'AF'].includes(r)) return 'TP';
        if (['AMC', 'CS', 'AV'].includes(r)) return 'CA';
        if (isCarrierRole(r)) return 'CV';
        if (['APD', 'PB', 'DE'].includes(r)) return 'DD';
        return r;
      }
    }
    return 'DD';
  }

  let splitSeq = 1;
  function splitFleet(sourceFleet, selectedIndices, battleState = null, opts = null) {
    if (!sourceFleet) return { ok: false, reason: '分離元の艦隊が見つかりません。' };
    if (sourceFleet.withdrawDest) return { ok: false, reason: '戦域離脱指令中の艦隊は分離できません。' };
    // 離脱済み艦隊の復活防止（2026-12-28ソロモン再点検）: 状態が渡された
    // 場合は現存艦隊でなければ分離できない。
    if (battleState && (Array.isArray(battleState.withdrawnFleets) && battleState.withdrawnFleets.some((fl) => fl.id === sourceFleet.id)
      || Array.isArray(battleState.fleets) && !battleState.fleets.some((fl) => fl.id === sourceFleet.id))) {
      return { ok: false, reason: 'すでに戦域から離脱した艦隊は分離できません。' };
    }
    if (sourceFleet.ratTransport || sourceFleet.aiEvacuation) return { ok: false, reason: '鼠輸送・撤収作戦中の艦隊は分離できません。任務完了か中止後に分離してください。' };
    if ((battleState?.autoConvoys || []).some((ac) => ac.fleetId === sourceFleet.id && (ac.active || ac.suspended))) {
      return { ok: false, reason: '定期・都度航路の船団は分離できません。先に航路配備を解除してください。' };
    }
    const alive = getAliveShips(sourceFleet);
    if (alive.length < 2) return { ok: false, reason: '稼働艦が1隻のみの艦隊は分離できません。' };
    const idxSet = new Set((selectedIndices || []).map(Number).filter((i) => Number.isInteger(i) && i >= 0 && i < alive.length));
    if (idxSet.size <= 0) return { ok: false, reason: '分派する艦艇を1隻以上選択してください。' };
    if (idxSet.size >= alive.length) return { ok: false, reason: '本隊にも最低1隻の艦艇を残す必要があります。' };

    const detachedShips = [], keptShips = [];
    // 修理・改装中の艦は分離して戦闘投入できない（工期完了の全回復を洋上で受けないため）
    if (alive.some((sh, idx) => idxSet.has(idx) && (sh.repairJob || sh.refitJob))) {
      return { ok: false, reason: '修理・改装中の艦艇は分離できません。工事完了後に出港してください。' };
    }
    alive.forEach((sh, idx) => (idxSet.has(idx) ? detachedShips : keptShips).push(sh));
    // 分離後の貨物・部隊が容量を超える分離は拒否する
    const capOf = (ships) => global.SolomonLogistics?.getFleetCargoCapacity?.({ ...sourceFleet, ships });
    const usedCargo = global.SolomonLogistics?.getFleetUsedCargoWeight?.(sourceFleet) || 0;
    const troops = (sourceFleet.troopLoad || []).reduce((a, u) => a + (u.manpower || 0), 0);
    const ratio0 = detachedShips.length / alive.length;
    // 移す部隊の明示指定（2027-01-01ソロモンの残り）: 指定があれば1部隊でも移せる
    if (sourceFleet.troopLoad != null && !Array.isArray(sourceFleet.troopLoad)) return { ok: false, reason: '積載部隊データが壊れているため分離できません。' };
    if ((sourceFleet.troopLoad || []).some((u) => !Number.isFinite(u?.manpower) || u.manpower < 0)) return { ok: false, reason: '積載部隊の人数データが異常なため分離できません。' };
    const troopIdSet = Array.isArray(opts?.troopIds) ? new Set(opts.troopIds.map(String)) : null;
    if (troopIdSet && [...troopIdSet].some((id) => !(sourceFleet.troopLoad || []).some((u) => String(u.id) === id))) return { ok: false, reason: '指定された積載部隊が見つかりません。' };
    const moveTroopsMen = troopIdSet ? (sourceFleet.troopLoad || []).filter((u) => troopIdSet.has(String(u.id))).reduce((a, u) => a + (u.manpower || 0), 0) : null;
    const keptCap = capOf(keptShips), detCap = capOf(detachedShips);
    if (keptCap && detCap && (usedCargo * (1 - ratio0) > (keptCap.maxSupply || 0)
      || usedCargo * ratio0 > (detCap.maxSupply || 0)
      || (moveTroopsMen === null ? troops * (1 - ratio0) : troops - moveTroopsMen) > (keptCap.maxTroops || 0)
      || (moveTroopsMen === null ? troops * ratio0 : moveTroopsMen) > (detCap.maxTroops || 0))) {
      return { ok: false, reason: '分離後の輸送容量を超える貨物・部隊を積載中のため分離できません。先に揚陸してください。' };
    }
    sourceFleet.ships = [...keptShips, ...(sourceFleet.ships || []).filter((sh) => sh.sunk)];

    const ratio = detachedShips.length / alive.length;
    // 燃料容量・消費率は分離前後で合計を保存する（下限の二重適用で水増ししない）
    const totalMaxFuel = Math.max(0, sourceFleet.maxFuel || 1000);
    const detMaxFuel = totalMaxFuel >= 2
      ? Math.max(1, Math.min(totalMaxFuel - 1, Math.round(totalMaxFuel * ratio)))
      : Math.min(totalMaxFuel, Math.max(1, Math.round(totalMaxFuel * ratio)));
    const detFuel = Math.max(0, Math.min(detMaxFuel, Math.round((sourceFleet.fuel || 0) * ratio)));
    sourceFleet.maxFuel = totalMaxFuel - detMaxFuel;
    sourceFleet.fuel = Math.max(0, Math.min(sourceFleet.maxFuel, (sourceFleet.fuel || 0) - detFuel));

    const totalBaseFuelPerHour = Math.max(0, sourceFleet.baseFuelPerHour || 10);
    const detBaseFuelPerHour = totalBaseFuelPerHour >= 2
      ? Math.max(1, Math.min(totalBaseFuelPerHour - 1, Math.round(totalBaseFuelPerHour * ratio)))
      : Math.min(totalBaseFuelPerHour, Math.max(1, Math.round(totalBaseFuelPerHour * ratio)));
    sourceFleet.baseFuelPerHour = totalBaseFuelPerHour - detBaseFuelPerHour;

    let detCargo = null;
    if (sourceFleet.cargoLoad) {
      detCargo = {};
      Object.entries(sourceFleet.cargoLoad).forEach(([k, val]) => {
        const moveAmt = Math.round((val || 0) * ratio);
        detCargo[k] = moveAmt;
        sourceFleet.cargoLoad[k] = Math.max(0, (val || 0) - moveAmt);
      });
    }

    let detEquipmentCargo = null;
    if (sourceFleet.equipmentCargo) {
      detEquipmentCargo = {};
      ['aircraft', 'weapons'].forEach((bucket) => {
        if (!sourceFleet.equipmentCargo[bucket]) return;
        detEquipmentCargo[bucket] = {};
        Object.entries(sourceFleet.equipmentCargo[bucket]).forEach(([k, val]) => {
          const moveAmt = Math.round((val || 0) * ratio);
          if (moveAmt > 0) detEquipmentCargo[bucket][k] = moveAmt;
          sourceFleet.equipmentCargo[bucket][k] = Math.max(0, (val || 0) - moveAmt);
          if (sourceFleet.equipmentCargo[bucket][k] <= 0) delete sourceFleet.equipmentCargo[bucket][k];
        });
      });
    }

    let detTroops = null;
    if (Array.isArray(sourceFleet.troopLoad) && sourceFleet.troopLoad.length > 0) {
      if (troopIdSet) {
        detTroops = sourceFleet.troopLoad.filter((u) => troopIdSet.has(String(u.id)));
        sourceFleet.troopLoad = sourceFleet.troopLoad.filter((u) => !troopIdSet.has(String(u.id)));
        if (!detTroops.length) detTroops = null;
      } else {
        const moveCount = Math.max(1, Math.round(sourceFleet.troopLoad.length * ratio));
        if (moveCount < sourceFleet.troopLoad.length) detTroops = sourceFleet.troopLoad.splice(0, moveCount);
      }
    }

    const safeOff = [[0.03, 0.03], [-0.03, 0.03], [0.03, -0.03], [-0.03, -0.03], [0.05, 0], [0, 0]].find(([dLat, dLon]) => !global.SolomonMap?.isPointOnLand?.(sourceFleet.lat + dLat, sourceFleet.lon + dLon, battleState?.bases)) || [0, 0];
    const detType = inferFleetTypeFromShips(detachedShips), detNum = splitSeq++;
    const newFleet = fDef(
      `${sourceFleet.id}_split_${Date.now()}_${detNum}`, `${sourceFleet.name}（分遣隊#${detNum}）`, `${sourceFleet.short}分派${detNum}`, sourceFleet.owner, detType,
      detType === 'CV' ? 'ring' : 'double_column',
      Number((sourceFleet.lat + safeOff[0]).toFixed(4)), Number((sourceFleet.lon + safeOff[1]).toFixed(4)),
      sourceFleet.speedMode || 'cruise', sourceFleet.radioSilence !== false,
      detFuel, detMaxFuel, detBaseFuelPerHour, sourceFleet.maxFuelMultiplier || 1.8, detachedShips,
      { maxShips: sourceFleet.maxShips || FLEET_SIZE_RULES.defaultMaxShips, ammoPct: sourceFleet.ammoPct ?? 100, waterPct: sourceFleet.waterPct ?? 100, cargoLoad: detCargo, equipmentCargo: detEquipmentCargo, troopLoad: detTroops, waypoints: [], collisionIsland: null }
    );
    // 発進刻印は分派へも引き継ぐ（分離直後に「第1波」として即時発進し
    // 甲板サイクルを迂回しないため。監査2026-12-29）
    ['aiLastStrikeTurn', 'aiLastReconTurn', 'aiLastBaseStrikeTurn', 'aiLastLongBaseStrikeTurn']
      .forEach((k) => { if (Number.isFinite(sourceFleet[k])) newFleet[k] = sourceFleet[k]; });
    if (detType === 'SS') {
      newFleet.subDepth = sourceFleet.subDepth || 'periscope';
      newFleet.batteryPct = sourceFleet.batteryPct ?? 100;
      newFleet.batteryMax = sourceFleet.batteryMax || 100;
    }
    // 索敵推定の写し（2026-12-23判断待ち）: 分離前の推定隻数を隻数比で
    // 按分して両艦隊へ写す（本隊に全量が残る／分派が無記録になる
    // どちらも推定の水増し・消失になるため）。役割・誤認は再索敵で更新。
    if (sourceFleet.intel) {
      newFleet.intel = JSON.parse(JSON.stringify(sourceFleet.intel));
      newFleet.knownBy = { ...(sourceFleet.knownBy || {}) };
      // 現在接触していない観測者へは分離を漏らさない（第4段階監査
      // 2026-12-29）: 未探知・ゴースト状態の敵分離でゴーストが増え、
      // 推定隻数が真の分離比で書き換わる真値漏れを止める。接触中の
      // 観測者だけ従来どおり按分する。
      const visibleObservers = new Set(Object.entries(sourceFleet.intel)
        .filter(([, intel]) => intel && intel.visible).map(([obs]) => obs));
      Object.keys(newFleet.intel).forEach((obs) => {
        if (!visibleObservers.has(obs)) { delete newFleet.intel[obs]; delete newFleet.knownBy[obs]; }
      });
      const scaleIntel = (fl, share) => Object.entries(fl.intel || {})
        .filter(([obs]) => visibleObservers.has(obs))
        .forEach(([, intel]) => {
        if (!intel || typeof intel !== 'object') return;
        if (Number.isFinite(intel.estimatedCount) && intel.estimatedCount > 0) {
          intel.estimatedCount = Math.max(1, Math.round(intel.estimatedCount * share));
        }
        intel.estimatedRoles = '';
        intel.misidentifiedNote = '';
        intel.estimatedTopCategory = null; intel.estimatedTopLabel = '';
        intel.closeVisual = false;
        if (intel.estimatedCount > 0) {
          intel.estimatedSizeBand = global.SolomonLogistics?.fleetSizeBand?.(intel.estimatedCount)?.label
            || intel.estimatedSizeBand || '中';
          // 精度1は按分後の規模帯代表値だけを残す（按分比から隻数を逆算させない）
          if ((intel.detailLevel || 0) <= 1) {
            intel.estimatedCount = { '小': 2, '中': 7, '大': 15, '特大': 24 }[intel.estimatedSizeBand] || intel.estimatedCount;
            intel.headingDeg = null; intel.headingText = '針路不明';
            intel.estSpeedKt = null; intel.estSpeedBand = '';
          }
        }
      });
      scaleIntel(newFleet, ratio);
      scaleIntel(sourceFleet, 1 - ratio);
    }
    // 本隊の型も残存編成で再判定する（空母を分離した本隊がCVのまま
    // 残る食い違いの防止。監査2026-12-29）
    sourceFleet.type = inferFleetTypeFromShips(keptShips);
    global.SolomonLogistics?.ensureFleetIntel?.(newFleet);
    global.SolomonLogistics?.ensureFleetIntel?.(sourceFleet);
    if (Array.isArray(battleState?.fleets)) battleState.fleets.push(newFleet);

    return { ok: true, newFleet, detachedNames: detachedShips.map((sh) => sh.name) };
  }

  function mergeFleets(targetFleet, donorFleet, battleState = null) {
    if (!targetFleet || !donorFleet || targetFleet.id === donorFleet.id) return { ok: false, reason: '統合対象の艦隊が正しく選択されていません。' };
    if (targetFleet.owner !== donorFleet.owner) return { ok: false, reason: '異なる陣営の艦隊とは統合できません。' };
    if (targetFleet.withdrawDest || donorFleet.withdrawDest) return { ok: false, reason: '戦域離脱指令中の艦隊は統合できません。' };
    if (targetFleet.aiRiverBlockade || donorFleet.aiRiverBlockade
      || targetFleet.aiInvasionTargetId || donorFleet.aiInvasionTargetId
      || targetFleet.ratTransport || donorFleet.ratTransport
      || targetFleet.aiEvacuation || donorFleet.aiEvacuation) {
      return { ok: false, reason: '作戦実行中の艦隊は統合できません。' };
    }
    if ((battleState?.autoConvoys || []).some((ac) => (ac.fleetId === targetFleet.id || ac.fleetId === donorFleet.id) && (ac.active || ac.suspended))) {
      return { ok: false, reason: '定期・都度航路の船団とは統合できません。先に航路配備を解除してください。' };
    }

    const targetAlive = getAliveShips(targetFleet), donorAlive = getAliveShips(donorFleet);
    if (!targetAlive.length || !donorAlive.length) return { ok: false, reason: '稼働艦が存在しない艦隊は統合できません。' };
    if ((targetFleet.type === 'SS') !== (donorFleet.type === 'SS')) return { ok: false, reason: '水上艦隊と潜水艦部隊は統合できません。' };

    const maxShips = targetFleet.maxShips || FLEET_SIZE_RULES.defaultMaxShips;
    if (targetAlive.length + donorAlive.length > maxShips) {
      return { ok: false, reason: `統合後の合計隻数（${targetAlive.length + donorAlive.length}隻）が編成上限（${maxShips}隻）を超過します。` };
    }

    const dist = global.SolomonLogistics?.calcNauticalMiles?.(targetFleet.lat, targetFleet.lon, donorFleet.lat, donorFleet.lon) ?? 999;
    if (dist > 15) return { ok: false, reason: `友軍艦隊まで距離${Math.round(dist)}nm離れています（15nm以内に接近してください）。` };

    const totCnt = targetAlive.length + donorAlive.length;
    targetFleet.ammoPct = Math.round(((targetFleet.ammoPct ?? 100) * targetAlive.length + (donorFleet.ammoPct ?? 100) * donorAlive.length) / totCnt);
    targetFleet.waterPct = Math.round(((targetFleet.waterPct ?? 100) * targetAlive.length + (donorFleet.waterPct ?? 100) * donorAlive.length) / totCnt);
    targetFleet.maxFuel = (targetFleet.maxFuel || 1000) + (donorFleet.maxFuel || 1000);
    targetFleet.fuel = Math.min(targetFleet.maxFuel, Math.round((targetFleet.fuel || 0) + (donorFleet.fuel || 0)));
    targetFleet.baseFuelPerHour = (targetFleet.baseFuelPerHour || 10) + (donorFleet.baseFuelPerHour || 10);

    if (donorFleet.cargoLoad) {
      if (!targetFleet.cargoLoad) targetFleet.cargoLoad = {};
      Object.entries(donorFleet.cargoLoad).forEach(([k, v]) => { targetFleet.cargoLoad[k] = (targetFleet.cargoLoad[k] || 0) + (v || 0); });
    }
    if (Array.isArray(donorFleet.troopLoad) && donorFleet.troopLoad.length) {
      if (!Array.isArray(targetFleet.troopLoad)) targetFleet.troopLoad = [];
      targetFleet.troopLoad.push(...donorFleet.troopLoad);
    }
    if (donorFleet.equipmentCargo) {
      targetFleet.equipmentCargo = targetFleet.equipmentCargo || { aircraft: {}, weapons: {} };
      ['aircraft', 'weapons'].forEach((cat) => {
        targetFleet.equipmentCargo[cat] = targetFleet.equipmentCargo[cat] || {};
        Object.entries(donorFleet.equipmentCargo[cat] || {}).forEach(([k, v]) => {
          targetFleet.equipmentCargo[cat][k] = (targetFleet.equipmentCargo[cat][k] || 0) + (v || 0);
        });
      });
    }
    (donorFleet.ships || []).forEach((sh) => { delete sh.pendingConvoyRouteId; delete sh.pendingDetach; });

    targetFleet.ships = [...(targetFleet.ships || []), ...(donorFleet.ships || [])];
    targetFleet.type = inferFleetTypeFromShips(targetFleet.ships);
    // 索敵推定の合算（監査2026-12-26）: 合流前の両推定を足し、内訳・最上位区分は
    // 再索敵まで伏せる（本隊の旧推定だけ残ると隻数が過小に固定されるため）。
    if (targetFleet.intel && donorFleet.intel) {
      Object.keys(targetFleet.intel).forEach((side) => {
        const a = targetFleet.intel[side], b = donorFleet.intel[side];
        if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return;
        const sumEst = (a.estimatedCount > 0 ? a.estimatedCount : 0)
          + (b.estimatedCount > 0 ? b.estimatedCount : 0);
        if (sumEst > 0) {
          a.estimatedCount = sumEst;
          a.estimatedSizeBand = global.SolomonLogistics?.fleetSizeBand?.(sumEst)?.label || a.estimatedSizeBand || '中';
          if ((a.detailLevel || 0) <= 1 && (b.detailLevel || 0) <= 1) {
            a.estimatedCount = { '小': 2, '中': 7, '大': 15, '特大': 24 }[a.estimatedSizeBand] || sumEst;
          }
        }
        a.estimatedRoles = ''; a.misidentifiedNote = '';
        a.estimatedTopCategory = null; a.estimatedTopLabel = ''; a.closeVisual = false;
        a.detailLevel = Math.max(a.detailLevel || 0, b.detailLevel || 0);
        a.visible = Boolean(a.visible || b.visible);
        a.everSpotted = Boolean(a.everSpotted || b.everSpotted);
        if ((b.lastTurn || 0) > (a.lastTurn || 0)) {
          a.lastTurn = b.lastTurn; a.lastLat = b.lastLat; a.lastLon = b.lastLon;
          a.posEstimated = b.posEstimated === true;
          a.posErrBearingDeg = Number.isFinite(b.posErrBearingDeg) ? b.posErrBearingDeg : null;
          a.posErrNm = Number.isFinite(b.posErrNm) ? b.posErrNm : null;
        }
      });
      targetFleet.knownBy = { ...(donorFleet.knownBy || {}), ...(targetFleet.knownBy || {}) };
      // 引き継いだ旧記録の真座標・改竄値をここで無害化する（監査2027-01-01）
      global.SolomonLogistics?.ensureFleetIntel?.(targetFleet);
    }

    if (Array.isArray(battleState?.airFlights)) {
      battleState.airFlights.forEach((fl) => { if (fl.originType === 'fleet' && fl.originId === donorFleet.id) fl.originId = targetFleet.id; });
    }
    if (Array.isArray(battleState?.fleets)) {
      battleState.fleets = battleState.fleets.filter((fl) => fl.id !== donorFleet.id);
    }
    return { ok: true, mergedCount: donorAlive.length, donorName: donorFleet.short };
  }

  // 電探の年代ゲート（2026-12-20 全体歴史考証、2026-12-24 正本化）:
  // 艦級諸元の電探値は後期姿の到達値であり、1935年時点から常時有効に
  // すると米英艦が史実より早く電探索敵を得て、技術ツリーの電探ノードと
  // 二重計上になる。電探の有効年はここ radarFromYear が唯一の正本で、
  // 艦影描画（ui/ship-parametric-art.js）もこの判定を参照する。
  // 陣営×艦種別の実用化・普及年で止め、1935年は全艦なし。範囲で示される
  // 普及過程（例: 日本駆逐1943-44）は「電探性能値を持つ新鋭艦級が先行年、
  // 一般艦級が後年」で表す。補助艦・哨戒艇は性能値を持つ艦級のみ
  // （米工作艦・潜水母艦は艦隊補助艦として例外）。軽空母（CVL）は空母扱い、
  // 護衛空母（CVE）は護衛空母扱い。蘭印は原則なしで亡命艦のみ、
  // デ・ロイテル級等1942年2月時点で無装備のまま失われた艦級は
  // RADAR_NEVER で明示除外する。現在年代はシナリオ生成・ターン進行・
  // 戦術状態生成・セーブ読込で setEraYear により同期する。
  // 未同期（図鑑等の単体参照）では後期値をそのまま返すため既定は1945年。
  const RADAR_ERA_TABLE = {
    JP: { capital: 1943, carrier: 1943, escortCarrier: 1943, cruiser: 1943, destroyer: 1944, escort: 1944, submarine: 1944, aviation: 1943, auxiliary: 1944 },
    US: { capital: 1940, carrier: 1940, escortCarrier: 1942, cruiser: 1940, destroyer: 1942, escort: 1943, submarine: 1942, aviation: 1942, auxiliary: 1943 },
    // 英主力艦は281型の量産が1941年1月からのため1941年へ後倒し
    // （2026-12-25 判断13。空母・巡洋艦は従来どおり1940年）。
    UK: { capital: 1941, carrier: 1940, escortCarrier: 1942, cruiser: 1940, destroyer: 1941, escort: 1941, submarine: 1943, aviation: 1942, auxiliary: 1943 },
    AU: { capital: 1942, carrier: 1942, escortCarrier: 1942, cruiser: 1942, destroyer: 1942, escort: 1942, submarine: null, aviation: 1942, auxiliary: 1942 },
    NL: { capital: null, carrier: null, escortCarrier: 1943, cruiser: null, destroyer: 1942, escort: 1943, submarine: 1943, aviation: null, auxiliary: null },
    FR: { capital: 1943, carrier: 1943, escortCarrier: 1943, cruiser: 1943, destroyer: 1943, escort: 1943, submarine: 1943, aviation: 1943, auxiliary: 1943 },
    SU: { capital: 1943, carrier: null, escortCarrier: null, cruiser: 1943, destroyer: 1944, escort: 1944, submarine: 1944, aviation: null, auxiliary: null },
    IT: { capital: 1942, carrier: 1942, escortCarrier: 1942, cruiser: 1942, destroyer: 1942, escort: 1942, submarine: 1942, aviation: 1942, auxiliary: 1943 },
    TH: {}, CN: {}, CCP: {}, MAN: {}, DE: { capital: 1941, carrier: 1941, escortCarrier: 1941, cruiser: 1941, destroyer: 1942, escort: 1942, submarine: 1942, aviation: 1942, auxiliary: 1943 }
  };
  // 艦級例外（表より優先）。null は電探なし（改装前・新造時の形態）。
  // 翔鶴型は艦級一般1943年で、1942年の翔鶴個別装備（21号）は個別艦の
  // 明示装備として別途扱う。扶桑・大和の対空強化形態は形態の年から。
  // 香取型対潜掃討艦は22号電探、鳳翔延長後は最終時の電探装備。
  // 大和型新造時形態は武蔵1942年9月・大和1943年7月の21号初装備を受け
  // 艦級一般1943年（性能値0でアンテナのみ。武蔵の1942年は個別装備で表す）。
  // ラングレー（1937年水上機母艦化・1942年沈没）・ハーミーズ（1942年沈没）は
  // 電探装備の確認が取れないため、軽空母の空母扱いから外して電探なし。
  const RADAR_CLASS_YEAR = { richelieu_bb: 1941, tromp_class: 1943, pt_boat: 1943,
    langley_cvl: null, uk_hermes_cv: null,
    yamato_bb: 1943, yamato_1944_bb: 1944, yamato_1945_bb: 1945,
    fuso_1935_bb: null, fuso_1944_bb: 1944,
    nagato_1935_bb: null, aoba_early_ca: null, furutaka_early_ca: null,
    katori_asw_cl: 1944, hosho_1944_cv: 1944, nagato_1944_bb: 1944, kongo_1944_bb: 1944, tama_aa_cl: 1943 };
  const RADAR_NEVER = new Set(['de_ruyter', 'java_class', 'soerabaia', 'admiralen_group1', 'admiralen_group2',
    'prins_van_oranje_class', 'maruyu_ss', 'kohyoteki_ss', 'koryu_ss', 'kaiten_ss', 'kairyu_ss',
    'maiale_ss', 'uk_xe_midget', 'shinyo_boat', 'type1_torpedo_boat', 'chidori_tb', 'otori_tb',
    'tm_mtb', 'seta_gunboat', 'sacramento_gunboat',
    'ataka_gunboat', 'uji_gunboat', 'fushimi_gunboat', 'luzon_gunboat', 'panay_gunboat', 'guam_gunboat',
    'uk_falcon_gunboat', 'doudart_gunboat', 'yongsui_gunboat', 'minsheng_gunboat', 'shkval_monitor', 'bka1124_gunboat']);
  const RADAR_ASW_REFIT_FLOOR = { JP: 1943, US: 1942, UK: 1942, AU: 1942, NL: 1943, FR: 1943 };
  let currentEraYear = 1945;
  function setEraYear(year) {
    const y = Math.round(Number(year));
    if (Number.isFinite(y)) currentEraYear = Math.max(1935, Math.min(1949, y));
    return currentEraYear;
  }
  function radarCategoryOf(base) {
    const role = base?.role || '';
    if (role === 'BB') return 'capital';
    if (role === 'CV' || role === 'CVL') return 'carrier';
    if (role === 'CVE') return 'escortCarrier';
    if (role === 'CA' || role === 'CL') return 'cruiser';
    if (role === 'DD') return 'destroyer';
    if (role === 'DE' || role === 'PB' || role === 'APD') return 'escort';
    if (role === 'SS') return 'submarine';
    if (role === 'CS' || role === 'AV') return 'aviation';
    return 'auxiliary';
  }
  // その艦級・改装状態で電探が有効になる最初の年（null=有効にならない）。
  // 艦影描画もこの戻り値で電探アンテナの有無を決める（正本はここだけ）。
  function radarFromYear(classKey, mods = []) {
    const base = SHIP_CLASSES[classKey];
    if (!base || RADAR_NEVER.has(classKey)) return null;
    const category = radarCategoryOf(base);
    const capable = (Number(base.airRadarNm) || 0) > 0 || (Number(base.surfaceRadarNm) || 0) > 0;
    let fromYear = classKey in RADAR_CLASS_YEAR
      ? RADAR_CLASS_YEAR[classKey]
      : (RADAR_ERA_TABLE[base.owner]?.[category] ?? null);
    if (fromYear != null) {
      // 補助艦・哨戒艇は性能値を持つ艦級のみ（米工作艦・潜水母艦を除く）。
      // 性能値0の艦級に年代だけで電探を付けると、艦影と性能が食い違う。
      if (category === 'auxiliary' && !capable
        && !(base.owner === 'US' && (base.role === 'AR' || base.role === 'AS'))) fromYear = null;
      else if (base.role === 'PB' && !capable) fromYear = null;
      // 普及範囲の先行組: 性能値を持つ新鋭艦級は一般普及の1年前に出る。
      // 日本駆逐（秋月・島風等1943年）と日本補助（防空基幹船・熊野丸は
      // 船団防空の抽象化で史実の先行装備ではない）、米哨戒（PC等1942年）。
      // 米駆逐はSC電探の量産装備が1942年からのため先行させず一般普及1942年。
      // 艦級例外の年（PTボート1943年等）には先行を重ねない。
      else if (capable && !(classKey in RADAR_CLASS_YEAR) && (
        (base.owner === 'JP' && (category === 'destroyer' || category === 'auxiliary'))
        || (base.owner === 'US' && base.role === 'PB'))) fromYear -= 1;
    }
    // 改装による前倒し: asw_upgrade のみ。陣営（下限なしは不可）、艦種
    // （主力・空母・潜水艦は対象外で表どおり）、改装可否（艦級の
    // refitOptions にあること）をすべて検証する。aa_1943/aa_1944 だけでは
    // 電探にならない。日本補助艦は改装でも1944年から（一般普及の後年側）。
    if (modArray(mods).includes('asw_upgrade')
      && (base.refitOptions || []).includes('asw_upgrade')) {
      const floor = RADAR_ASW_REFIT_FLOOR[base.owner];
      const refitCategoryOk = ['cruiser', 'destroyer', 'escort', 'aviation'].includes(category)
        || (category === 'auxiliary' && capable);
      // 蘭印巡洋艦のように表で対象外の艦種は、例外艦級以外は改装でも出さない。
      const tableOk = fromYear != null
        || (classKey in RADAR_CLASS_YEAR && RADAR_CLASS_YEAR[classKey] != null)
        || (category === 'escort' && base.role === 'PB');
      if (floor != null && refitCategoryOk && tableOk) {
        let refitYear = Math.max(floor, 1942);
        if (base.owner === 'JP' && category === 'auxiliary') refitYear = Math.max(refitYear, 1944);
        fromYear = fromYear == null ? refitYear : Math.min(fromYear, refitYear);
      }
    }
    return fromYear;
  }
  function radarActiveInEra(classKey, mods = [], year = currentEraYear) {
    const fromYear = radarFromYear(classKey, mods);
    return fromYear != null && year >= fromYear;
  }

  // 対潜値の年代粒度（2026-12-25）: 艦級諸元の asw は1944年水準の到達値で、
  // 1935年から常時有効にすると爆雷搭載数の増備・ソナーの普及・前方投射
  // 兵器（ヘッジホッグ1942年実用化、スクイッド1943年実用化）を先取りする。
  // 電探年代ゲートと同じく currentEraYear による年代係数を陣営×艦種別に
  // 基礎値へ掛ける。改装デルタ（asw_upgrade 等）と技術 shipAswMul は
  // 係数の後に加算・乗算し、二重計上を避ける。
  // 史実の骨格: 英はASDICが戦前から護衛艦の標準装備で1935年水準が最も高く、
  // 米はQCソナー（1930年代後半）とK砲大量装備（1940〜41年）で追い上げ、
  // 日は九三式水中聴音機・探信儀（ともに1933年制式）の装備が1930年代
  // 後半に進み、二式爆雷・三式爆雷投射機と三式爆雷（1943年）で到達する。1944年以降解禁の艦級は
  // 就役時装備が到達値そのものなので係数1.0（解禁前に存在しない）。
  // 段階年は [1935, 1938, 1940, 1941, 1942, 1943, 1944, 1945]。
  const ASW_ERA_YEARS = [1935, 1938, 1940, 1941, 1942, 1943, 1944, 1945];
  const ASW_ERA_TABLE = {
    JP: { escort: [0.50, 0.65, 0.75, 0.85, 0.90, 0.95, 1, 1], other: [0.50, 0.65, 0.75, 0.80, 0.85, 0.95, 1, 1] },
    US: { escort: [0.50, 0.70, 0.85, 0.90, 0.95, 1, 1, 1], other: [0.55, 0.70, 0.80, 0.85, 0.90, 0.95, 1, 1] },
    UK: { escort: [0.75, 0.80, 0.85, 0.90, 0.95, 1, 1, 1], other: [0.60, 0.75, 0.85, 0.90, 0.95, 1, 1, 1] },
    AU: { escort: [0.75, 0.80, 0.85, 0.90, 0.95, 1, 1, 1], other: [0.60, 0.75, 0.85, 0.90, 0.95, 1, 1, 1] },
    NL: { escort: [0.60, 0.70, 0.80, 0.85, 0.90, 0.95, 1, 1], other: [0.60, 0.70, 0.80, 0.85, 0.90, 0.95, 1, 1] },
    DE: { escort: [0.60, 0.75, 0.85, 0.90, 0.95, 1, 1, 1], other: [0.55, 0.70, 0.80, 0.85, 0.90, 0.95, 1, 1] },
    IT: { escort: [0.60, 0.70, 0.80, 0.85, 0.90, 0.95, 1, 1], other: [0.55, 0.65, 0.75, 0.80, 0.85, 0.90, 0.95, 1] },
    FR: { escort: [0.55, 0.65, 0.75, 0.80, 0.85, 0.90, 0.95, 1], other: [0.50, 0.60, 0.70, 0.75, 0.80, 0.85, 0.90, 0.95] },
    SU: { escort: [0.50, 0.60, 0.70, 0.75, 0.80, 0.90, 0.95, 1], other: [0.50, 0.60, 0.65, 0.70, 0.75, 0.85, 0.90, 0.95] }
  };
  const ASW_ERA_DEFAULT = { escort: [0.50, 0.60, 0.70, 0.75, 0.80, 0.85, 0.90, 0.95], other: [0.50, 0.60, 0.65, 0.70, 0.75, 0.80, 0.85, 0.90] };
  function aswEraFactor(classKey, year = currentEraYear, mods = []) {
    const base = SHIP_CLASSES[classKey];
    if (!base || !(base.asw > 0)) return 1;
    // 1944年以降解禁の艦級は就役時装備が到達値（ロッホ級スクイッド等）。
    if ((base.catalogYear || base.build?.minYear || 0) >= 1944) return 1;
    const y = Number.isFinite(Number(year)) ? Math.round(Number(year)) : currentEraYear;
    // 対潜改装（1942年以降）の効果は改装デルタ側で数えるため、基礎値側の
    // 年代係数は前倒ししない（二重計上回避）。
    void mods;
    if (y >= 1946) return 1;
    const category = ['DD', 'DE', 'PB', 'APD'].includes(base.role) ? 'escort' : 'other';
    const table = (ASW_ERA_TABLE[base.owner] || ASW_ERA_DEFAULT)[category];
    let idx = 0;
    for (let i = 0; i < ASW_ERA_YEARS.length; i++) if (y >= ASW_ERA_YEARS[i]) idx = i;
    return table[idx];
  }
  // その年代・改装状態での対潜実効値（基礎値の年代係数＋改装デルタ。
  // 技術倍率は含まない）。図鑑・カタログ表示の正本。
  function aswValueInYear(classKey, year = currentEraYear, mods = []) {
    const base = SHIP_CLASSES[classKey];
    if (!base) return 0;
    const scaled = base.asw > 0 ? Math.max(1, Math.round(base.asw * aswEraFactor(classKey, year, mods))) : 0;
    const refitDelta = modArray(mods).reduce((sum, mk) => sum + getRefitAswDelta(mk, base), 0);
    return scaled + refitDelta;
  }

  function getShipEffectiveStats(ship, factionState = null) {
    if (!ship || typeof ship !== 'object') ship = { classKey: '' };
    if (!ship.parts?.length) ensureShipState(ship);
    const base = SHIP_CLASSES[ship?.classKey] || { name: '不明艦', role: 'DD', ecoKt: 14, cruiseKt: 18, maxKt: 24, aa: 4, asw: 4, cargo: 0, landingCraftCap: 0, buoyancy: 24, torpedoDefense: 0, airCap: 0, surfaceRadarNm: 0, airRadarNm: 0, gunPower: 12, gunPen: 4, torpPower: 0 };
    const mods = getShipAppliedMods(ship);
    let aa = base.aa || 0, aswRefitDelta = 0, cargo = base.cargo || 0, landingCraftCap = base.landingCraftCap || 0, airCap = base.airCap || 0, dKtMod = 0, dMaxKtMod = 0, dGunPower = 0, dGunPen = 0;
    // 機銃増設・対潜改装の有無も同じ走査で拾い、後の includes/find 反復をなくす
    // （genericAaMod の優先順位は aa_1944 > aa_1943 > aa_1942 > aa_defense）
    let hasAa1944 = false, hasAa1943 = false, hasAa1942 = false, hasLexRefit = false, hasAaDefense = false, hasAswUpgrade = false;
    for (let i = 0; i < mods.length; i++) {
      const mk = mods[i];
      if (mk === 'aa_1944') hasAa1944 = true;
      else if (mk === 'aa_1943') hasAa1943 = true;
      else if (mk === 'aa_1942') hasAa1942 = true;
      else if (mk === 'lexington_aa_refit_1942') hasLexRefit = true;
      else if (mk === 'aa_defense') hasAaDefense = true;
      else if (mk === 'asw_upgrade') hasAswUpgrade = true;
      const m = REFIT_PRESETS[mk]; if (!m) continue;
      const dKt = m.deltaCruiseKt || 0;
      dKtMod += dKt; dMaxKtMod += m.deltaMaxKt !== undefined ? m.deltaMaxKt : dKt;
      aa += getRefitAaDelta(mk, base); aswRefitDelta += getRefitAswDelta(mk, base);
      // aa_defense の積載-1は補助艦のみ（戦闘艦は2026-12-24年代粒度で対象外）
      cargo += (mk === 'aa_defense' && ['CV', 'CVL', 'CVE', 'BB', 'CA', 'CL', 'DD', 'SS'].includes(base.role)) ? 0 : (m.deltaCargo || 0); landingCraftCap += m.deltaLandingCraft || 0; airCap += m.deltaAirCap || 0;
      dGunPower += m.deltaGunPower || 0; dGunPen += m.deltaGunPen || 0;
    }
    landingCraftCap = Math.max(0, landingCraftCap - (ship.landingCraftLost || 0));
    // 対潜基礎値は到達値のため年代係数を掛け、改装デルタはその後に足す
    // （2026-12-25 対潜値の年代粒度）。
    let asw = aswValueInYear(ship.classKey, currentEraYear, mods);
    if (!SHIP_CLASSES[ship.classKey]) asw = (base.asw || 0) + aswRefitDelta;
    // 1942年中間増備は1943年型・1944年型の到達値へ吸収される
    // （2026-12-25 判断1。到達値を従来配分のまま保つ）。
    if (hasAa1942 && (hasAa1943 || hasAa1944)) aa -= getRefitAaDelta('aa_1942', base);
    if (hasLexRefit && (hasAa1943 || hasAa1944)) aa -= getRefitAaDelta('lexington_aa_refit_1942', base);
    const techBonuses = factionState?.techBonuses;
    if (techBonuses) {
      // VT信管ボーナス（shipAaMulVt）は12.7cm/38・54口径両用砲艦
      // （vtCapable）にだけ効く（2026-12-25 判断5）。非対応艦は
      // 通常の艦艇対空倍率（ボフォース等）のまま。
      const aaMul = isVtEffective(ship.classKey, mods)
        ? Math.max(techBonuses.shipAaMul || 1, techBonuses.shipAaMulVt || 1)
        : (techBonuses.shipAaMul || 1);
      aa = Math.round(aa * aaMul);
      asw = Math.round(asw * (techBonuses.shipAswMul || 1));
    }

    const parts = ship.parts;
    // 軽量化: 区画配列を作らず1回の走査で全集計を行う。各集計値への加算順序は
    // 従来の複数走査と同じ区画順。機関出力だけは従来「機関→缶」の順で合計していたため、
    // 缶の寄与を小さな配列に退避して後から同じ順序で加える（浮動小数点の丸めまで一致させる）。
    let engineSum = 0, engineCount = 0, boilerCount = 0;
    const boilerVals = [];
    let genSum = 0, genCount = 0;
    let totalMainGuns = 0, activeMainGuns = 0, totalSecGuns = 0, activeSecGuns = 0, totalTorps = 0, activeTorps = 0;
    let hangarCount = 0, hangarOperable = false, hullOperable = false, bridgeDamagedPart = false;
    let propPart = null, steerPart = null, commsDamaged = false;
    let portFlood = 0, stbdFlood = 0, totalFlood = 0, foreFlood = 0, aftFlood = 0;
    let fireCount = 0, destroyedCount = 0, partialFloodCount = 0, anyDamaged = false;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (p.hp <= 0) destroyedCount++;
      if (p.hp < 100) anyDamaged = true;
      if (p.fire > 0) fireCount += p.fire;
      if (p.flood === 1) partialFloodCount++;
      if (p.flood > 0) {
        const fVal = p.flood * 13;
        totalFlood += fVal;
        if (p.side === 'port') portFlood += fVal; else if (p.side === 'starboard') stbdFlood += fVal;
        if (p.pos === 'fore') foreFlood += fVal; else if (p.pos === 'aft') aftFlood += fVal;
      }
      switch (p.type) {
        case 'engine': engineCount++; engineSum += p.hp > 0 ? Math.max(0.25, p.hp / 100) : 0; break;
        case 'boiler': boilerCount++; boilerVals.push(p.hp > 0 ? Math.max(0.25, p.hp / 100) : 0); break;
        case 'generator': genCount++; genSum += !p.submerged && p.hp > 0 ? (p.hp >= 50 ? 1 : 0.5) : 0; break;
        case 'propulsion': if (!propPart) propPart = p; break;
        case 'steering': if (!steerPart) steerPart = p; break;
        case 'comms': if (p.hp <= 40) commsDamaged = true; break;
        case 'mainGun': totalMainGuns++; if (p.hp > 0) activeMainGuns++; break;
        case 'secGun': totalSecGuns++; if (p.hp > 0) activeSecGuns++; break;
        case 'torpedo': totalTorps++; if (p.hp > 0) activeTorps++; break;
        case 'hangar': hangarCount++; if (p.hp > 20 && p.fire < 2) hangarOperable = true; break;
        case 'bridge': if (p.hp <= 40) bridgeDamagedPart = true; break;
        case 'hull': if (p.hp > 20 && p.fire < 2) hullOperable = true; break;
        default: break;
      }
    }
    for (let i = 0; i < boilerVals.length; i++) engineSum += boilerVals[i];
    const enginePartCount = engineCount + boilerCount;
    const engineRatio = enginePartCount ? engineSum / enginePartCount : 1;
    const powerRatio = genCount ? genSum / genCount : 1;
    const rudderBroken = Boolean((propPart && propPart.hp <= 0) || (steerPart && steerPart.hp <= 0));
    const propFactor = rudderBroken ? 0.35 : (propPart && propPart.hp <= 60 ? 0.72 : 1);

    const maxBuoyancy = base.buoyancy || 35;
    const remainingBuoyancy = Math.max(0, Math.round(maxBuoyancy - totalFlood - (ship.counterFloodCount || 0) * (maxBuoyancy * 0.14)));
    // 自由表面効果: 部分浸水区画が多いほど復原力が低下し傾斜が増幅
    const freeSurfaceMul = 1 + partialFloodCount * 0.12;
    const effectiveList = Math.round(((((stbdFlood - portFlood) / Math.max(15, maxBuoyancy)) * 45 * freeSurfaceMul) / (1 + (ship.counterFloodCount || 0) * 1.1)) * 10) / 10;
    // トリム: 前部/後部浸水の偏り（艦首・艦尾沈下）
    const trimDeg = Math.round(((foreFlood - aftFlood) / Math.max(15, maxBuoyancy)) * 18 * 10) / 10;
    ship.listDeg = effectiveList;
    const absList = Math.abs(effectiveList);

    const speedFactor = engineRatio * propFactor * Math.max(0.4, 1 - (totalFlood / Math.max(20, maxBuoyancy)) * 0.65) * Math.max(0.7, 1 - Math.abs(trimDeg) * 0.03);
    const nominalMax = Math.max(4, (base.maxKt || 24) + dMaxKtMod), nominalCruise = Math.max(4, (base.cruiseKt || 18) + dKtMod), nominalEco = Math.max(3, (base.ecoKt || 14) + dKtMod);
    const curMaxKt = engineRatio <= 0 ? 0 : Math.max(2, Math.round(nominalMax * speedFactor));
    const curCruiseKt = engineRatio <= 0 ? 0 : Math.max(2, Math.min(curMaxKt, Math.round(nominalCruise * speedFactor)));
    const curEcoKt = engineRatio <= 0 ? 0 : Math.max(2, Math.min(curCruiseKt, Math.round(nominalEco * speedFactor)));
    const subCruiseKt = engineRatio <= 0 ? 0 : Math.max(2, Math.round((base.subCruiseKt || 7) * speedFactor));
    const subDeepKt = engineRatio <= 0 ? 0 : Math.max(1, Math.round((base.subDeepKt || 3) * speedFactor));

    const gunBlockedByList = absList >= 12;
    const canOperateAircraft = airCap > 0 && absList < 12 && (hangarCount ? hangarOperable : hullOperable);

    const effectiveAa = gunBlockedByList ? Math.round(aa * 0.25) : Math.max(0, Math.round(aa * (totalSecGuns ? activeSecGuns / totalSecGuns : 1) * (0.55 + powerRatio * 0.45)));
    const mainRatio = totalMainGuns ? activeMainGuns / totalMainGuns : (totalSecGuns ? activeSecGuns / totalSecGuns : 0);
    const effectiveGunPower = gunBlockedByList ? 0 : Math.max(0, Math.round(((base.gunPower ?? 10) + dGunPower) * mainRatio * (0.65 + powerRatio * 0.35))); // 明示値0（砲撤去艦）は既定10へ戻さない
    const torpStockOk = base.role !== 'SS' || (ship.torpCount ?? 0) > 0;
    // torpPower 0は「魚雷なし」の明示値。既定45へ化けさせると香取型対潜掃討艦・海防艦・米巡洋艦等が魚雷を撃つ（監査2026-12-23）。
    const effectiveTorpPower = (!gunBlockedByList && totalTorps && activeTorps > 0 && torpStockOk) ? Math.round((base.torpPower || 0) * (activeTorps / totalTorps)) : 0;

    const bridgeDamaged = bridgeDamagedPart || commsDamaged, radarActive = !bridgeDamaged && powerRatio >= 0.5;
    // 個別艦に電探装備が明示されている場合（翔鶴1942年の21号等、艦級値0に
    // 対して艦側だけ値を持つ）は、艦級一般の普及年より前でも実装備として
    // 有効にする。1935年には出さず、電探なし艦級（特殊潜航艇等）も除く。
    // 個別装備は種別ごとに解放する（水上だけの個別値で対空の艦級値まで
    // 前倒ししない）。異常値（文字列・NaN・負値）は無効化し、未知艦級と
    // 電探なし艦級では解放しない（艦影側 judgeRadar と対になる）。
    const radarNmOf = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };
    const individualOk = Boolean(SHIP_CLASSES[ship.classKey])
      && !RADAR_NEVER.has(ship.classKey) && currentEraYear >= 1940;
    const individualSurface = individualOk
      ? radarNmOf(ship.equipment?.surfaceRadar?.rangeNm ?? ship.surfaceRadarNm) : 0;
    const individualAir = individualOk
      ? radarNmOf(ship.equipment?.airRadar?.rangeNm ?? ship.airRadarNm) : 0;
    const radarEraOk = radarActiveInEra(ship.classKey, mods);
    const rawSurfaceRadar = Math.max(
      radarEraOk ? radarNmOf(ship.equipment?.surfaceRadar?.rangeNm ?? ship.surfaceRadarNm ?? base.surfaceRadarNm) : 0,
      individualSurface);
    const rawAirRadar = Math.max(
      radarEraOk ? radarNmOf(ship.equipment?.airRadar?.rangeNm ?? ship.airRadarNm ?? base.airRadarNm) : 0,
      individualAir);

    const baseArm = base.armament || { main: 'なし', aaGun: 'なし', mg: 'なし', torp: 'なし', depthCharge: 'なし' };
    const genericAaMod = hasAa1944 ? 'aa_1944' : hasAa1943 ? 'aa_1943' : hasLexRefit ? 'lexington_aa_refit_1942' : hasAa1942 ? 'aa_1942' : hasAaDefense ? 'aa_defense' : undefined;
    const mgWithRefit = genericAaMod && !String(baseArm.mg || '').includes('機銃増設')
      ? `${baseArm.mg}＋${aaModLabel(base.owner, genericAaMod, ship.classKey)}` : baseArm.mg;
    const armament = {
      ...baseArm,
      // レキシントン級専用改装後は20.3cm砲塔が無く、両用砲16門姿になる
      ...(hasLexRefit ? { main: 'なし（20.3cm連装砲塔は1942年改装で撤去）',
        aaGun: '12.7cm連装×4・単装×8(計16門)' } : {}),
      mg: mgWithRefit,
      depthCharge: hasAswUpgrade ? (baseArm.depthCharge === 'なし' ? '爆雷投射機・爆雷増備' : `${baseArm.depthCharge}＋爆雷増備`) : baseArm.depthCharge
    };

    let condition, severity;
    if (ship.sunk) { condition = '撃沈'; severity = 4; }
    else if (fireCount >= 3 || absList >= 15 || remainingBuoyancy <= maxBuoyancy * 0.28 || engineRatio <= 0.3 || rudderBroken) { condition = '大破'; severity = 3; }
    else if (fireCount > 0 || totalFlood > 0 || destroyedCount > 0 || absList >= 8) { condition = '中破'; severity = 2; }
    else if (anyDamaged) { condition = '小破'; severity = 1; }
    else { condition = '無傷'; severity = 0; }

    return {
      name: ship.name || base.name, className: base.name, role: base.role, layout: base.layout || 'dd',
      isSub: base.role === 'SS', isMidget: Boolean(base.isMidget), isCargoSub: Boolean(base.isCargoSub), isLimpet: Boolean(base.isLimpet),
      isTanker: base.role === 'AO', isRepairShip: base.role === 'AR', isProvisionShip: base.role === 'AF', isAssaultShip: base.role === 'LSV',
      fuelCargoCap: base.fuelCargoCap || (base.role === 'AO' ? cargo * 60 : 0),
      fuelUseMul: Number.isFinite(base.fuelUseMul) ? base.fuelUseMul : 1,
      crewNeed: Number.isFinite(base.crewNeed) ? base.crewNeed : null,
      nominalMaxKt: nominalMax, ecoKt: curEcoKt, cruiseKt: curCruiseKt, maxKt: curMaxKt, subCruiseKt, subDeepKt,
      aa: effectiveAa, asw, cargo, landingCraftCap, airCap, surfaceRadarNm: radarActive ? rawSurfaceRadar : 0, airRadarNm: radarActive ? rawAirRadar : 0,
      gunPower: effectiveGunPower, gunPen: Math.max(0, (base.gunPen ?? 5) + dGunPen), torpPower: effectiveTorpPower, torpCount: ship.torpCount ?? 0,
      stealthBonus: base.stealthBonus || 1.0, deepDiveBonus: base.deepDiveBonus || 1.0,
      listDeg: effectiveList, absList, trimDeg, gunBlockedByList, rudderBroken, powerRatio, engineRatio, fireCount, totalFlood, remainingBuoyancy, maxBuoyancy,
      activeMainGuns, totalMainGuns, activeSecGuns, totalSecGuns,
      activeTorps, totalTorps, canOperateAircraft, armament, condition, severity, bridgeDamaged
    };
  }

  // 艦単位の搭載上限（2026-12-27 保守性・軽量化: 上限参照経路の一本化）。
  // 運用系は艦級 airCap を直接読まず必ずここを通す。改装デルタ込みの
  // 実効値を返し、実効0（大和型1945年最終形等）や負値（旧セーブで
  // 変換プリセットが残った場合）でも艦級値へ戻らない。
  // 図鑑・技術ツリー・AIの艦級評価は艦級仕様として class 値を読む（意図的）。
  function shipAirCap(ship) {
    return Math.max(0, getShipEffectiveStats(ship).airCap || 0);
  }

  function checkAndApplySinking(ship, base, stats, logs, _pastTense = true, reportFriendly = undefined) {
    const avgHp = ship.parts.reduce((a, p) => a + p.hp, 0) / Math.max(1, ship.parts.length);
    const sinkThreshold = getStructuralSinkThreshold(base.buoyancy);
    if (stats.remainingBuoyancy > 0 && stats.absList < 26 && avgHp >= sinkThreshold) return false;
    ship.sunk = true;
    ship.sunkReason = base.role === 'SS' ? '耐圧殻破壊により圧壊沈没' : (avgHp < sinkThreshold ? '船体構造破壊により大破沈没' : stats.absList >= 26 ? '大傾斜により転覆沈没' : '予備浮力喪失により沈没');
    logs.push(reportFriendly === false ? `【撃沈と報告】${ship.name}は沈没した模様。` : `【沈没】${ship.name}は${ship.sunkReason}した。`);
    return true;
  }

  function updateGeneratorsByFlooding(ship, base, logs, allowRecovery = false, reportFriendly = true) {
    const floodThreshold = ['BB', 'CV', 'CA'].includes(base.role) ? 3 : 2;
    const midFlood = ship.parts.filter((p) => p.pos === 'mid').reduce((a, p) => a + p.flood, 0);
    ship.parts.filter((p) => p.type === 'generator').forEach((g) => {
      if (!g.submerged && midFlood >= floodThreshold) { g.submerged = true; if (reportFriendly) logs.push(`・${ship.name}の${g.label}が浸水により水没停止！`); }
      else if (allowRecovery && g.submerged && midFlood <= 1 && rngRandom() < 0.25) { g.submerged = false; if (reportFriendly) logs.push(`・${ship.name}の${g.label}が排水により復旧。`); }
    });
  }

  // 格納火災の搭載機被害文（2026-12-28 戦況報告精査）。
  // 自軍・同盟は非ゼロの内訳だけを正確に、敵は概数申告＋損傷の有無まで。
  function deckFireDamageText(shipName, deck, friendly, claimOpts = null) {
    if (!deck || !(deck.destroyed > 0 || deck.damaged > 0 || deck.scrapped > 0 || deck.queueWorsened > 0)) return '';
    if (friendly) {
      const parts = [];
      if (deck.destroyed > 0) parts.push(`搭載機${deck.destroyed}機が炎上`);
      if (deck.scrapped > 0) parts.push(`廃棄${deck.scrapped}機（修理不能）`);
      if (deck.damaged > 0) parts.push(`損傷${deck.damaged}機が修理へ回りました`);
      if (deck.queueWorsened > 0) parts.push(`修理中の機${deck.queueWorsened}機の損傷が悪化しました`);
      return `・${shipName}の格納火災により${parts.join('・')}。`;
    }
    if (deck.destroyed > 0) return `・${shipName}の格納火災により搭載機${global.SolomonLogistics?.approxAirLossText?.(deck.destroyed, claimOpts || undefined) || '数機'}が炎上したと報告${deck.damaged + (deck.scrapped || 0) + (deck.queueWorsened || 0) > 0 ? '。損傷機もある模様' : ''}。`;
    return `・${shipName}の格納火災で搭載機の炎上は確認されなかったが、損傷機もある模様。`;
  }

  function applyHitToShip(ship, hitSpec) {
    if (!ship.parts?.length) ensureShipState(ship);
    if (ship.sunk) return [];
    const base = SHIP_CLASSES[ship.classKey] || { role: 'DD', torpedoDefense: 0, buoyancy: 28 };
    const logs = [], kind = hitSpec?.kind || 'bomb', pen = hitSpec?.penetration || 8, power = hitSpec?.power || 35;
    const hpBefore = partsHpTotal(ship);
    const hitCategory = hitSpec?.category || HIT_KIND_CATEGORY[kind] || 'other';
    // 敵艦への個別命中行は出さない（艦名漏れ＋行数で命中数が数えられるため。
    // 真値漏れ是正第2段階2027-01-01）。呼び出し側が集約行を1行出す。
    // ダメージ計算・乱数消費は従来どおりで、文面だけを止める。
    const finalizeHit = (out) => { recordShipDamage(ship, hitCategory, 1, Math.max(0, hpBefore - partsHpTotal(ship))); if (ship.sunk && /誘爆|大爆発/.test(ship.sunkReason || '')) recordShipDamage(ship, 'explosion', 1, partsHpTotal(ship)); return hitSpec?.reportFriendly === false ? [] : out; };
    const hullScale = Math.max(0.72, Math.min(1.95, 56 / Math.max(20, base.buoyancy || 38)));
    const isUnderwater = ['torpedo', 'nearMiss', 'depthCharge', 'limpet'].includes(kind);
    const candidates = ship.parts.filter((p) => !isUnderwater || ['hull', 'engine', 'boiler', 'fuel', 'steering', 'magazine', 'propulsion', 'generator'].includes(p.type));
    const activeCands = candidates.filter((p) => p.hp > 0);
    const target = pickRandomShip(activeCands.length ? activeCands : candidates) || ship.parts[0];
    if (!target) return logs;

    const partFragility = PART_TYPES[target.type]?.fragility || 1.0;
    const spreadBlast = (baseDmg) => {
      const splash = pickRandomShip(ship.parts.filter((p) => p !== target && p.pos === target.pos && p.hp > 0));
      if (!splash) return;
      splash.hp = Math.max(0, splash.hp - Math.max(6, Math.round(baseDmg * (0.28 + rngRandom() * 0.20) * (PART_TYPES[splash.type]?.fragility || 1.0))));
      if (splash.hp === 0) logs.push(`・爆風・破片により${ship.name}の船体各部にも被害拡大！`);
    };

    if (kind === 'torpedo' || kind === 'limpet') {
      const dmg = Math.max(24, Math.round(power * (1 - (base.torpedoDefense || 0) * 0.11) * hullScale * partFragility));
      target.hp = Math.max(0, target.hp - dmg);
      target.flood = Math.min(3, target.flood + (dmg >= 30 ? 2 : 1));
      logs.push(`${ship.name}に${kind === 'limpet' ? '吸着爆雷が炸裂' : '魚雷が命中'}した${hitSpec?.reportFriendly === false ? '模様（浸水した模様）' : '（浸水が発生）'}！`);
      spreadBlast(dmg);
      if (target.type === 'magazine' && dmg >= 44 && rngRandom() < 0.48) {
        ship.sunk = true; ship.sunkReason = '弾薬庫誘爆（雷撃）';
        return finalizeHit([...logs, `【轟沈】${ship.name}で誘爆・大爆発を確認！`]);
      }
    } else if (kind === 'depthCharge') {
      const dmg = Math.max(20, Math.round(power * hullScale * partFragility));
      target.hp = Math.max(0, target.hp - dmg);
      target.flood = Math.min(2, target.flood + (dmg >= 34 ? 2 : 1));
      logs.push(`${ship.name}付近で爆雷が至近炸裂（損傷・浸水の可能性）！`);
      spreadBlast(dmg);
    } else if (kind === 'nearMiss') {
      if (target.armor <= 5) {
        target.flood = Math.min(2, target.flood + 1);
        target.hp = Math.max(0, target.hp - Math.round(power * 0.48 * hullScale * partFragility));
        logs.push(`${ship.name}付近に至近弾（破口・浸水の可能性）！`);
      }
    } else if (kind === 'shell' && hitSpec?.rangeNm !== undefined && (() => {
      // 免疫圏モデル: 近距離は舷側貫通力が高く、遠距離は落角で甲板貫通力が増す
      const rangeNm = hitSpec.rangeNm, zone = PART_TYPES[target.type]?.zone || 'upper';
      const beltPen = pen * Math.max(0.45, 1.25 - rangeNm * 0.035);
      const deckPen = pen * Math.max(0.15, (rangeNm - 8) * 0.055);
      const effPen = zone === 'lower' ? beltPen : Math.max(beltPen * 0.8, deckPen);
      hitSpec._effPen = effPen; hitSpec._rangeNm = rangeNm;
      return effPen < target.armor * 0.65;
    })()) {
      target.hp = Math.max(0, target.hp - 6);
      logs.push(`${ship.name}に砲弾が命中したが、厚い装甲が弾き返した。`);
    } else if (pen < target.armor * 0.65) {
      target.hp = Math.max(0, target.hp - 6);
      logs.push(`${ship.name}に${kind === 'shell' ? '砲弾命中' : '命中'}するも装甲が弾き返した。`);
    } else {
      const isOverPen = kind === 'shell' && pen >= 25 && target.armor <= 4;
      const effPenRatio = hitSpec?._effPen !== undefined ? hitSpec._effPen / Math.max(1, target.armor) : (pen >= target.armor ? 1.05 : 0.62);
      const dmg = Math.max(14, Math.round(power * (isOverPen ? 0.65 : Math.min(1.2, Math.max(0.5, effPenRatio))) * hullScale * partFragility));
      target.hp = Math.max(0, target.hp - dmg);
      logs.push(`${ship.name}に${isOverPen ? '大口径弾が過貫通' : kind === 'shell' ? '徹甲弾が貫通' : '直撃弾が貫通'}した${hitSpec?.reportFriendly === false ? '模様（損傷と推定）' : ''}！`);
      spreadBlast(dmg);

      const zone = PART_TYPES[target.type]?.zone || 'upper';
      const canCauseFlood = kind === 'shell'
        ? (zone === 'lower' && pen >= 12 && (dmg >= 28 || (base.buoyancy || 35) <= 65) && rngRandom() < 0.64)
        : (zone === 'lower' && (dmg >= 26 || (base.buoyancy || 35) <= 85) && rngRandom() < 0.76);
      if (canCauseFlood) {
        target.flood = Math.min(2, target.flood + (dmg >= 55 ? 2 : 1));
        logs.push(hitSpec?.reportFriendly === false ? `・${ship.name}は浸水した模様。` : `・被弾の衝撃で${ship.name}の外板に破口が生じ、浸水した！`);
      }

      const isRearming = Boolean(hitSpec?.isRearming);
      const isTankerFire = base.role === 'AO' ? 0.25 : 0;
      const baseFireProb = target.type === 'hangar' ? (isRearming ? 0.96 : 0.80) : target.type === 'fuel' ? 0.78 : target.type === 'torpedo' ? 0.62 : (kind === 'shell' && pen < 14 ? 0.48 : 0.38);
      if (rngRandom() < Math.min(0.98, baseFireProb + isTankerFire + (hitSpec?.fireBonus || 0))) {
        const fireBefore = target.fire;
        target.fire = Math.min(2, target.fire + (isRearming && target.type === 'hangar' ? 2 : 1));
        logs.push(isRearming && target.type === 'hangar' ? `【兵装誘爆】${ship.name}で転換作業中の魚雷・爆弾が誘爆し大火災！` : `・${ship.name}で火災発生！`);
        // 甲板・格納被弾（第2段階）: 格納火災が進んだ時点で艦内搭載機へ被害
        if (target.type === 'hangar' && target.fire > fireBefore) {
          const deck = global.SolomonLogistics?.applyCarrierDeckDamage?.(ship, target.fire, rngRandom);
          if (deck && (deck.destroyed > 0 || deck.damaged > 0 || deck.scrapped > 0 || deck.queueWorsened > 0)) {
            // 甲板格納火災の過大寄せ配線（2027-01-01）: 敵側は個別行を出さず、
            // 呼び出し側の集約先へ積んで集約行1行で申告する（行数で数えられない）。
            if (hitSpec?.reportFriendly === false && hitSpec?.claimSink) {
              hitSpec.claimSink.destroyed = (hitSpec.claimSink.destroyed || 0) + (deck.destroyed || 0);
              hitSpec.claimSink.damaged = (hitSpec.claimSink.damaged || 0)
                + (deck.damaged || 0) + (deck.scrapped || 0) + (deck.queueWorsened || 0);
            } else {
              logs.push(deckFireDamageText(ship.name, deck,
                hitSpec?.reportFriendly !== false, hitSpec?.claimOpts || null));
            }
          }
        }
      }
      if (target.type === 'torpedo' && dmg >= 28 && rngRandom() < 0.16) {
        ship.sunk = true; ship.sunkReason = '甲板魚雷誘爆による船体切断';
        return finalizeHit([...logs, `【轟沈】${ship.name}に被弾し${isAxisSide(base.owner) ? '搭載酸素魚雷' : '搭載魚雷'}が誘爆！`]);
      }
      if (target.type === 'magazine' && target.hp <= 48 && rngRandom() < 0.54) {
        ship.sunk = true; ship.sunkReason = '弾薬庫被弾大爆発';
        return finalizeHit([...logs, `【爆沈】${ship.name}に直撃弾が貫通し大爆発！`]);
      }
    }

    if (checkAndApplySinking(ship, base, getShipEffectiveStats(ship), logs, true, hitSpec?.reportFriendly)) return finalizeHit(logs);
    updateGeneratorsByFlooding(ship, base, logs, false, hitSpec?.reportFriendly !== false);
    return finalizeHit(logs);
  }

  function processShipTurnDamage(ship) {
    if (!ship.parts?.length) ensureShipState(ship);
    if (ship.sunk) return [];
    const base = SHIP_CLASSES[ship.classKey] || { role: 'DD', buoyancy: 35 }, logs = [], parts = ship.parts;
    const gens = parts.filter((p) => p.type === 'generator');
    const powerRatio = gens.length ? gens.reduce((a, p) => a + (!p.submerged && p.hp > 0 ? 1 : 0), 0) / gens.length : 1;
    const snapshotFires = parts.map((p) => ({ pos: p.pos, fire: p.fire }));

    parts.forEach((p) => {
      if (p.fire > 0) {
        { const beforeHp = p.hp; p.hp = Math.max(0, p.hp - p.fire * 12); if (beforeHp > p.hp) recordShipDamage(ship, 'fire', 0, beforeHp - p.hp); }
        if (rngRandom() < (ship.dcPriority === 'fire' ? 0.38 : ship.dcPriority === 'flood' || ship.dcPriority === 'repair' ? 0.08 : 0.18) && --p.fire === 0) logs.push(`・${ship.name}の${p.label}の火災を鎮火。`);
      } else if (snapshotFires.some((f) => f.fire > 0 && (f.pos === p.pos || isAdjacentPos(f.pos, p.pos))) && rngRandom() < 0.13) {
        p.fire = 1; logs.push(`・${ship.name}の${p.label}へ火災が延焼！`);
        if (p.type === 'hangar') {
          const deck = global.SolomonLogistics?.applyCarrierDeckDamage?.(ship, 1, rngRandom);
          if (deck && (deck.destroyed > 0 || deck.damaged > 0 || deck.scrapped > 0 || deck.queueWorsened > 0)) logs.push(deckFireDamageText(ship.name, deck, true)); // この経路のログは呼び出し側で自軍・同盟のみ表示
        }
        if (p.type === 'magazine' && rngRandom() < 0.40) {
          ship.sunk = true; ship.sunkReason = '火災延焼による弾薬庫大爆発'; recordShipDamage(ship, 'explosion', 1, partsHpTotal(ship));
          logs.push(`【大爆発】${ship.name}の${p.label}に火災が延焼し大爆発！`);
        }
      }
    });
    if (!parts.some((p) => p.type === 'hangar' && p.fire > 0)) delete ship.airDeckFireStageApplied;
    if (ship.sunk) return logs;

    // 浸水の区画伝播: 水密隔壁を越えて隣接区画へ漏水（応急指揮所が生きていれば抑制）
    const dcAlive = parts.some((p) => p.type === 'damageControl' && p.hp > 30);
    const floodSnapshot = parts.filter((p) => p.flood >= 2 && PART_TYPES[p.type]?.zone === 'lower');
    floodSnapshot.forEach((src) => {
      const neighbor = parts.find((p) => p !== src && p.flood === 0 && PART_TYPES[p.type]?.zone === 'lower' && (p.pos === src.pos || isAdjacentPos(p.pos, src.pos)) && (p.side === src.side || p.side === 'center' || src.side === 'center'));
      if (neighbor && rngRandom() < (dcAlive ? 0.10 : 0.22)) {
        neighbor.flood = 1;
        logs.push(`・${ship.name}の${src.label}から${neighbor.label}へ浸水が伝播！${dcAlive ? '' : '（応急指揮機能低下）'}`);
      }
    });
    parts.forEach((p) => {
      if (p.flood > 0) {
        { const beforeHp = p.hp; p.hp = Math.max(0, p.hp - p.flood * 5); if (beforeHp > p.hp) recordShipDamage(ship, 'flood', 0, beforeHp - p.hp); }
        if (rngRandom() < (0.02 + powerRatio * 0.08 + (dcAlive ? 0.04 : 0) + (ship.dcPriority === 'flood' ? 0.20 : ship.dcPriority === 'fire' || ship.dcPriority === 'repair' ? -0.04 : 0)) && --p.flood === 0) logs.push(`・${ship.name}の${p.label}の応急止水・排水完了。`);
      }
    });

    let stats = getShipEffectiveStats(ship);
    if (canRoleCounterFlood(base.role) && stats.absList >= 9 && (ship.counterFloodCount || 0) < 2 && stats.remainingBuoyancy > stats.maxBuoyancy * 0.25) {
      ship.counterFloodCount = (ship.counterFloodCount || 0) + 1; stats = getShipEffectiveStats(ship);
      logs.push(`・${ship.name}が反対舷注水を実施（傾斜を${Math.abs(stats.listDeg)}°へ復元）。`);
    }
    if (checkAndApplySinking(ship, base, stats, logs, false)) return logs;
    updateGeneratorsByFlooding(ship, base, logs, true);

    if (ship.dcPriority === 'repair') {
      const damaged = parts.filter((p) => p.hp > 0 && p.hp < 100 && p.fire === 0 && p.flood === 0).sort((a, b) => a.hp - b.hp)[0];
      if (damaged && rngRandom() < 0.7) { damaged.hp = Math.min(100, damaged.hp + 12); logs.push(`・${ship.name}の${damaged.label}を応急修理した。`); }
    }
    const prop = parts.find((p) => p.type === 'propulsion');
    if (prop && prop.hp === 0 && rngRandom() < 0.18) { prop.hp = 25; logs.push(`・${ship.name}の舵・推進器の応急修理に成功（低速航行可能）。`); }
    return logs;
  }

  function summarizeFleetShips(fleet, factionState = null) {
    const list = getAliveShips(fleet), maxShips = fleet?.maxShips || FLEET_SIZE_RULES.defaultMaxShips;
    const form = getFormationSpec(fleet?.formation, factionState?.doctrine), subState = ensureSubmarineState(fleet, list[0]);
    if (!list.length) return { count: 0, maxShips, ecoKt: 0, cruiseKt: 0, maxKt: 0, totalAa: 0, totalAsw: 0, totalCargo: 0, totalFuelCargoCap: 0, totalLandingCraft: 0, totalTorpCount: 0, maxSurfaceRadarNm: 0, maxAirRadarNm: 0, damagedCount: 0, hasTanker: false, hasRepairShip: false, hasProvisionShip: false, hasAssaultShip: false, fuelUseMul: 1, roleCounts: {}, roleSummary: '全滅', shipNames: [], formation: form, isSubFleet: Boolean(subState) };

    let minEco = Infinity, minCruise = Infinity, minMax = Infinity, totalAa = 0, totalAsw = 0, totalCargo = 0, totalFuelCargoCap = 0, totalLandingCraft = 0, totalTorpCount = 0, maxSurfaceRadarNm = 0, maxAirRadarNm = 0, damagedCount = 0;
    let hasTanker = false, hasRepairShip = false, hasProvisionShip = false, hasAssaultShip = false;
    let fuelUseWeighted = 0, fuelUseWeight = 0;
    const roleCounts = {}, shipNames = [];
    // 潜航中かどうかは集計中に変わらないため一度だけ判定する（加算順序は従来どおり）
    const submerged = Boolean(subState) && fleet.subDepth !== 'surface';
    const deep = fleet?.subDepth === 'deep';
    for (let i = 0; i < list.length; i++) {
      const st = getShipEffectiveStats(list[i], factionState);
      if (submerged) {
        const subKt = deep ? st.subDeepKt : st.subCruiseKt;
        if (subKt === 0) minEco = minCruise = minMax = 0;
        else { minEco = Math.min(minEco, Math.max(1, subKt - 1)); minCruise = Math.min(minCruise, subKt); minMax = Math.min(minMax, subKt + 1); }
      } else if (st.ecoKt === 0) {
        minEco = minCruise = minMax = 0;
      } else {
        minEco = Math.min(minEco, st.ecoKt); minCruise = Math.min(minCruise, st.cruiseKt); minMax = Math.min(minMax, st.maxKt);
      }
      if (st.severity >= 2) damagedCount++;
      if (st.isTanker) hasTanker = true;
      if (st.isRepairShip) hasRepairShip = true;
      if (st.isProvisionShip) hasProvisionShip = true;
      if (st.isAssaultShip) hasAssaultShip = true;
      const fuelWeight = Math.max(1, st.maxBuoyancy || 1);
      fuelUseWeighted += (Number.isFinite(st.fuelUseMul) ? st.fuelUseMul : 1) * fuelWeight;
      fuelUseWeight += fuelWeight;
      totalAa += submerged ? 0 : st.aa;
      totalAsw += st.asw; totalCargo += st.cargo; totalFuelCargoCap += st.fuelCargoCap || 0; totalLandingCraft += st.landingCraftCap || 0; totalTorpCount += st.torpCount || 0;
      if (!submerged) {
        maxSurfaceRadarNm = Math.max(maxSurfaceRadarNm, st.surfaceRadarNm || 0);
        maxAirRadarNm = Math.max(maxAirRadarNm, st.airRadarNm || 0);
      }
      roleCounts[st.role] = (roleCounts[st.role] || 0) + 1; shipNames.push(st.name);
    }
    const spdScale = (subState ? 1.0 : form.speedMul) * ((fleet?.waterPct ?? 100) < 35 ? 0.88 : 1.0) * (fleet?.zigzag ? 0.88 : 1.0);
    const applySpd = (v) => v <= 0 ? 0 : Math.max(1, Math.round(v * spdScale));
    const ammoPenalty = (fleet?.ammoPct ?? 100) <= 0 ? 0.25 : (fleet?.ammoPct ?? 100) < 30 ? 0.65 : 1.0;
    let roleSummary = '';
    for (const r in roleCounts) roleSummary += `${roleSummary ? '・' : ''}${SHIP_ROLE_DEFS[r]?.short || r}${roleCounts[r]}`;

    return {
      count: list.length, maxShips, ecoKt: minEco === Infinity ? 0 : applySpd(minEco), cruiseKt: minCruise === Infinity ? 0 : applySpd(minCruise), maxKt: minMax === Infinity ? 0 : applySpd(minMax),
      totalAa: Math.max(0, Math.round(totalAa * form.aaMul * ammoPenalty)), totalAsw: Math.round(totalAsw * form.aswMul), totalCargo, totalFuelCargoCap, totalLandingCraft, totalTorpCount, maxSurfaceRadarNm, maxAirRadarNm, damagedCount,
      hasTanker, hasRepairShip, hasProvisionShip, hasAssaultShip,
      fuelUseMul: fuelUseWeight ? fuelUseWeighted / fuelUseWeight : 1,
      roleCounts, formation: form,
      roleSummary, shipNames, isSubFleet: Boolean(subState)
    };
  }

  // 索敵センサー軽量集計: summarizeFleetShips のうち対潜合計・電探最大値と、
  // logistics 側で別走査していた戦闘艦有無だけを、艦ごとの実効諸元
  // オブジェクト（兵装文面・速力・状態判定等）を作らずに集計する。
  // 値と副作用は現行経路（summarizeFleetShips＋getShipEffectiveStats）と
  // 一致させる: ensureSubmarineState の初期化と潜航中判定（潜航中は電探0・
  // 対潜は加算）、陣形 aswMul、年代係数＋改装デルタ（aswValueInYear）と
  // 技術 shipAswMul の艦ごと丸め、未知艦級の基礎4＋改装デルタ、電探年代
  // ゲートと個別装備の優先順位（equipment ?? 艦値 ?? 艦級値、異常値0）、
  // RADAR_NEVER、1940年未満の個別装備無効、艦橋/通信 hp≤40 または発電
  // 出力比<0.5 での電探停止、ensureShipState と ship.listDeg の更新。
  const UNKNOWN_SHIP_SENSOR_BASE = { role: 'DD', asw: 4, buoyancy: 24 };
  function summarizeFleetSensorStats(fleet, factionState = null) {
    const list = getAliveShips(fleet);
    const form = getFormationSpec(fleet?.formation, factionState?.doctrine);
    const subState = ensureSubmarineState(fleet, list[0]);
    let totalAsw = 0, maxSurfaceRadarNm = 0, maxAirRadarNm = 0, hasCombatShip = false;
    if (!list.length) return { totalAsw, maxSurfaceRadarNm, maxAirRadarNm, hasCombatShip };
    const submerged = Boolean(subState) && fleet.subDepth !== 'surface';
    const techBonuses = factionState?.techBonuses;
    const radarNmOf = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };
    for (let i = 0; i < list.length; i++) {
      const ship = list[i];
      if (!ship.parts?.length) ensureShipState(ship);
      const base = SHIP_CLASSES[ship.classKey] || UNKNOWN_SHIP_SENSOR_BASE;
      if (!hasCombatShip && !['TP', 'SS'].includes(base.role || 'DD')) hasCombatShip = true;
      const mods = getShipAppliedMods(ship);
      let asw;
      if (SHIP_CLASSES[ship.classKey]) asw = aswValueInYear(ship.classKey, currentEraYear, mods);
      else {
        asw = base.asw || 0;
        for (let j = 0; j < mods.length; j++) asw += getRefitAswDelta(mods[j], base);
      }
      if (techBonuses) asw = Math.round(asw * (techBonuses.shipAswMul || 1));
      totalAsw += asw;
      // 区画走査は電探停止条件（艦橋/通信・発電）と傾斜（浸水）だけに絞る。
      // 加算順序と判定閾値は getShipEffectiveStats と同じ区画順・同じ式。
      let genSum = 0, genCount = 0, bridgeDamaged = false;
      let portFlood = 0, stbdFlood = 0, partialFloodCount = 0;
      const parts = ship.parts;
      for (let j = 0; j < parts.length; j++) {
        const p = parts[j];
        if (p.flood === 1) partialFloodCount++;
        if (p.flood > 0) {
          const fVal = p.flood * 13;
          if (p.side === 'port') portFlood += fVal;
          else if (p.side === 'starboard') stbdFlood += fVal;
        }
        if (p.type === 'generator') { genCount++; genSum += !p.submerged && p.hp > 0 ? (p.hp >= 50 ? 1 : 0.5) : 0; }
        else if ((p.type === 'bridge' || p.type === 'comms') && p.hp <= 40) bridgeDamaged = true;
      }
      const maxBuoyancy = base.buoyancy || 35;
      const freeSurfaceMul = 1 + partialFloodCount * 0.12;
      ship.listDeg = Math.round(((((stbdFlood - portFlood) / Math.max(15, maxBuoyancy)) * 45 * freeSurfaceMul) / (1 + (ship.counterFloodCount || 0) * 1.1)) * 10) / 10;
      if (submerged) continue;
      const powerRatio = genCount ? genSum / genCount : 1;
      if (bridgeDamaged || powerRatio < 0.5) continue;
      const individualOk = Boolean(SHIP_CLASSES[ship.classKey])
        && !RADAR_NEVER.has(ship.classKey) && currentEraYear >= 1940;
      const individualSurface = individualOk
        ? radarNmOf(ship.equipment?.surfaceRadar?.rangeNm ?? ship.surfaceRadarNm) : 0;
      const individualAir = individualOk
        ? radarNmOf(ship.equipment?.airRadar?.rangeNm ?? ship.airRadarNm) : 0;
      const radarEraOk = radarActiveInEra(ship.classKey, mods);
      const rawSurfaceRadar = Math.max(
        radarEraOk ? radarNmOf(ship.equipment?.surfaceRadar?.rangeNm ?? ship.surfaceRadarNm ?? base.surfaceRadarNm) : 0,
        individualSurface);
      const rawAirRadar = Math.max(
        radarEraOk ? radarNmOf(ship.equipment?.airRadar?.rangeNm ?? ship.airRadarNm ?? base.airRadarNm) : 0,
        individualAir);
      if (rawSurfaceRadar > maxSurfaceRadarNm) maxSurfaceRadarNm = rawSurfaceRadar;
      if (rawAirRadar > maxAirRadarNm) maxAirRadarNm = rawAirRadar;
    }
    return { totalAsw: Math.round(totalAsw * form.aswMul), maxSurfaceRadarNm, maxAirRadarNm, hasCombatShip };
  }

  const isFriendlyToViewer = (owner, viewerSide) => Boolean(viewerSide)
    && (owner === viewerSide || global.SolomonLogistics?.isAlliedFaction?.(owner, viewerSide));
  // 観測者別ラベル（真値漏れ是正第2段階）: 自軍・同盟だけ実名、敵は
  // 「敵艦隊」等の集約名。観測者未指定でも敵名は出さない側へ寄せる。
  const fleetNameForViewer = (fleet, viewerSide, enemyLabel = '敵艦隊') =>
    isFriendlyToViewer(fleet?.owner, viewerSide) ? (fleet.name || fleet.short) : enemyLabel;
  const fleetShortForViewer = (fleet, viewerSide, enemyLabel = '敵艦隊') =>
    isFriendlyToViewer(fleet?.owner, viewerSide) ? fleet.short : enemyLabel;
  const approxCountForLog = (n, observer, key, kind, unit) =>
    global.SolomonLogistics?.approxCountText?.(n, { observer, key, kind }, unit) || `数${unit}`;
  const approxDistForLog = (nm, observer, key) =>
    global.SolomonLogistics?.approxDistanceText?.(nm, { observer, key, kind: 'distance' }) || '概数距離';

  function applyConvoyCargoLoss(targetFleet, hitRatio, logs, reportFriendly = true) {
    if (!targetFleet) return;
    const lossFrac = Math.min(0.65, Math.max(0.08, hitRatio));
    if (targetFleet.cargoLoad) {
      const lostItems = [];
      Object.entries(targetFleet.cargoLoad).forEach(([k, cur]) => {
        if ((cur || 0) > 0) {
          const drop = Math.max(1, Math.round(cur * lossFrac));
          targetFleet.cargoLoad[k] = Math.max(0, cur - drop);
          lostItems.push(`${global.SolomonLogistics?.getResourceLabel?.(k) || k}-${drop}`);
        }
      });
      if (lostItems.length) logs.push(reportFriendly ? `・${targetFleet.short}の輸送船・油槽船が被弾・浸水し、積載物資を失った（${lostItems.slice(0, 5).join('・')}）。` : '・敵輸送船団に火災・浸水を確認した（積載損害は不明）。');
    }
    if (Array.isArray(targetFleet.troopLoad) && targetFleet.troopLoad.length) {
      const casLogs = [];
      targetFleet.troopLoad.forEach((u) => {
        if ((u.manpower || 0) > 0) { const lostMen = Math.max(5, Math.round(u.manpower * lossFrac * 0.85)); const casRate = lostMen / Math.max(1, u.manpower); u.manpower = Math.max(0, u.manpower - lostMen); global.SolomonHistorical?.applyEquipmentAttrition?.(u, casRate); casLogs.push(`${u.name}-${lostMen}名`); }
      });
      targetFleet.troopLoad = targetFleet.troopLoad.filter((u) => (u.manpower || 0) > 0);
      if (casLogs.length && reportFriendly) logs.push(`・${targetFleet.short}に便乗中の揚陸部隊にも損害が出た（${casLogs.join('・')}）。`);
      else if (casLogs.length) logs.push('・敵揚陸部隊にも損害が出た模様（内訳は不明）。');
    }
  }

  function resolveSubmarineAttack(subFleet, targetFleet, distanceNm, phase = 'day', factions = null, intelCatalog = null, opts = null) {
    const logs = [], logistics = global.SolomonLogistics;
    ensureSubmarineState(subFleet);
    const activeSubs = getAliveShips(subFleet).filter((sh) => (sh.torpCount ?? 0) > 0), targetShips = getAliveShips(targetFleet);
    if (!activeSubs.length || !targetShips.length || subFleet.subDepth === 'deep' || (subFleet.subStrikeCooldown || 0) > 0) return logs;

    const attFact = factions?.[subFleet.owner] || null, defForm = getFormationSpec(targetFleet.formation, factions?.[targetFleet.owner]?.doctrine);
    const isWolfpack = activeSubs.length >= 2, isLimpet = activeSubs.some((sh) => SHIP_CLASSES[sh.classKey]?.isLimpet);
    const viewerSide = opts?.playerSide || null;
    const attFriendly = isFriendlyToViewer(subFleet.owner, viewerSide);
    const defFriendly = isFriendlyToViewer(targetFleet.owner, viewerSide);
    if (attFriendly) logs.push(`【潜水艦奇襲${isWolfpack ? '・協同一斉雷撃' : ''}】${subFleet.name}が距離${approxDistForLog(distanceNm, viewerSide, subFleet.id)}から${fleetNameForViewer(targetFleet, viewerSide)}へ${isLimpet ? '水中潜入・吸着爆雷攻撃' : '隠密雷撃'}を実施した！`);
    else if (defFriendly) logs.push(`【魚雷攻撃】${targetFleet.name}が魚雷攻撃を受けた（発射源は潜水艦と推定）。`);
    else logs.push('【魚雷攻撃】敵艦隊同士で魚雷攻撃があった模様（詳細不明）。');
    activeSubs.forEach((sh) => logistics?.recordCatalogIntel?.(intelCatalog, targetFleet.owner, 'ships', sh.classKey, 2, '雷撃襲撃時の雷跡・聴音報告により敵潜艦型を確認'));

    const subWeight = (r) => ['TP', 'AO', 'LSV'].includes(r) ? 7 : isCarrierRole(r) ? 6 : r === 'BB' || r === 'CA' ? 4 : r === 'APD' ? 3 : 1;
    const isUsEarlyMk14 = !isAxisSide(subFleet.owner) && !(attFact?.unlockedTechs || []).includes('us_mk14_torp_fix');
    let totalTorpsFired = 0, totalHits = 0, dudCount = 0, auxHits = 0, sunkSeen = 0;

    activeSubs.forEach((sh) => {
      const st = getShipEffectiveStats(sh, attFact);
      if (st.torpPower <= 0 || (sh.torpCount || 0) <= 0) return;
      const salvo = Math.min(sh.torpCount, SHIP_CLASSES[sh.classKey]?.isMidget ? 2 : 4);
      sh.torpCount -= salvo; totalTorpsFired += salvo;
      const baseHitProb = Math.min(0.46, (0.20 + (isWolfpack ? 0.06 : 0)) * (['JP', 'IT', 'DE'].includes(subFleet.owner) ? 1.15 : 1.0) * (phase === 'night' && subFleet.subDepth === 'surface' ? 1.12 : 1.0) * (targetFleet.zigzag ? 0.72 : 1.0) / Math.max(0.8, defForm.evasionMul || 1.0));
      for (let i = 0; i < salvo; i++) {
        if (rngRandom() < baseHitProb) {
          if (isUsEarlyMk14 && rngRandom() < 0.48) { dudCount++; continue; }
          totalHits++;
          const victim = pickWeightedShip(targetShips, subWeight);
          if (victim) {
            if (isAuxiliaryShipRole(SHIP_CLASSES[victim.classKey]?.role)) auxHits++;
            const wasSunk = victim.sunk;
            applyHitToShip(victim, { kind: isLimpet ? 'limpet' : 'torpedo', penetration: 22, power: st.torpPower, reportFriendly: defFriendly }).forEach((m) => logs.push(m));
            if (!wasSunk && victim.sunk) sunkSeen++;
            if (victim.sunk) logistics?.recordCatalogIntel?.(intelCatalog, subFleet.owner, 'ships', victim.classKey, 3, '潜水艦雷撃による撃沈戦果を通じ水雷防御を解明');
          }
        }
      }
    });

    if (dudCount > 0) { if (attFriendly) logs.push(`【Mk14魚雷不具合】命中コースに乗った魚雷のうち${approxCountForLog(dudCount, viewerSide, subFleet.id, 'claimDud', '本')}が磁気信管の早期爆発または深度過深により不発となった模様！`); if (factions?.[subFleet.owner]) factions[subFleet.owner].doctrinePoints = (factions[subFleet.owner].doctrinePoints || 0) + 4; }
    if (totalHits > 0) {
      // 敵への命中は集約行のみ（正確な命中数・敵艦隊名を出さない）
      if (!defFriendly) logs.push(`・${fleetShortForViewer(subFleet, viewerSide, '敵潜水艦隊')}の${isLimpet ? '吸着爆雷' : `魚雷${approxCountForLog(totalHits, viewerSide, targetFleet.id, 'claimTorpHit', '本')}`}が${fleetShortForViewer(targetFleet, viewerSide)}へ命中した模様${sunkSeen > 0 ? '（沈没した艦もある模様）' : ''}！`);
      if (auxHits > 0) applyConvoyCargoLoss(targetFleet, auxHits * 0.22, logs, defFriendly);
    } else if (!dudCount && totalTorpsFired > 0 && attFriendly) {
      logs.push(isLimpet ? `・${subFleet.short}は敵艦底への吸着爆雷工作に失敗し離脱した。` : `・${subFleet.short}が魚雷を発射したが、すべて回避された。`);
    }

    subFleet.subStrikeCooldown = 2;
    if (!['JP', 'IT', 'DE'].includes(subFleet.owner) && subFleet.subDepth === 'surface') { subFleet.subDepth = 'periscope'; if (attFriendly) logs.push(`・${subFleet.short}は雷撃後に潜望鏡深度へ潜航した。`); }
    return logs;
  }

  function resolveAswCounterAttack(escortFleet, subFleet, distanceNm, _phase = 'day', factions = null, intelCatalog = null, isSweep = false, opts = null) {
    const logs = [], logistics = global.SolomonLogistics;
    ensureSubmarineState(subFleet);
    const subShips = getAliveShips(subFleet), escorts = getAliveShips(escortFleet);
    if (!subShips.length || !escorts.length) return logs;

    const escFact = factions?.[escortFleet.owner] || null, escSum = summarizeFleetShips(escortFleet, escFact);
    const isSurfaced = subFleet.subDepth === 'surface', isDeep = subFleet.subDepth === 'deep';
    if (!isSurfaced && (escSum.totalAsw || 0) <= 0) return logs;

    const subStats = getShipEffectiveStats(subShips[0], factions?.[subFleet.owner] || null);
    const hasDeepAswTech = (escFact?.unlockedTechs || []).some((k) => ['jp_asw_sonar93', 'jp_nav_type3_dc', 'us_cxam_sg_radar', 'us_hedgehog_asw'].includes(k));
    const stealthDiv = Math.max(0.85, subStats.stealthBonus || 1.0);

    const viewerSide0 = opts?.playerSide || null;
    const subFriendly0 = isFriendlyToViewer(subFleet.owner, viewerSide0);
    if (isSurfaced) {
      const gunEscorts = escorts.filter((sh) => getShipEffectiveStats(sh, escFact).gunPower > 0);
      if (gunEscorts.length > 0 && distanceNm <= 12) {
        logs.push(`【対潜水上砲撃】${fleetShortForViewer(escortFleet, viewerSide0, '敵護衛艦隊')}の護衛・自衛火器が浮上中の${fleetShortForViewer(subFleet, viewerSide0, '敵潜水艦')}へ射撃開始！`);
        let hits = 0, sunkSeen0 = 0;
        gunEscorts.slice(0, 4).forEach((sh) => {
          const st = getShipEffectiveStats(sh, escFact), gunTarget = pickRandomShip(subShips);
          if (gunTarget && rngRandom() < Math.min(0.45, 0.22 / stealthDiv)) { hits++; const wasSunk = gunTarget.sunk; applyHitToShip(gunTarget, { kind: 'shell', penetration: st.gunPen, power: Math.round(st.gunPower * 0.85), reportFriendly: subFriendly0 }).forEach((m) => logs.push(m)); if (!wasSunk && gunTarget.sunk) sunkSeen0++; }
        });
        if (!hits) logs.push('・砲弾は水柱を上げるのみで命中しなかった。');
        else if (!subFriendly0) logs.push(`・浮上中の敵潜水艦へ砲弾${approxCountForLog(hits, viewerSide0, subFleet.id, 'claimGunHit', '発')}が命中した模様${sunkSeen0 > 0 ? '（沈没した模様）' : ''}。`);
        if (getAliveShips(subFleet).length && (subFleet.batteryPct ?? 100) > 10) { subFleet.subDepth = 'periscope'; subFleet.suppressedTurns = Math.max(subFleet.suppressedTurns || 0, 1); if (subFriendly0) logs.push(`・${subFleet.short}は急速潜航で水没退避！`); }
      }
      return logs;
    }

    const aswPower = ((escSum.totalAsw || 0) + (escortFleet.aswAirCoverBonus || 0)) * (isSweep ? 1.32 : 1.0);
    if (aswPower <= 0) return logs;
    const deepAvoidMul = isDeep ? (hasDeepAswTech ? 0.54 : 0.24) / (subStats.deepDiveBonus || 1.0) : 1.0;
    // 対潜合計値は艦艇構成・改装・技術・陣形・航空支援の複合真値のため、
    // 自軍・同盟の護衛艦隊だけ正確表示し、敵側は決定的誤差込みの帯表示にする
    // （真値漏れ4〜6、2026-12-26）。観測条件未指定時は定性表示へ落とす。
    const viewerSide = opts?.playerSide || null;
    const escortFriendly = Boolean(viewerSide) && (escortFleet.owner === viewerSide
      || logistics?.isAlliedFaction?.(escortFleet.owner, viewerSide));
    let aswLabel;
    if (escortFriendly) aswLabel = `対潜戦力は${aswPower >= 90 ? '非常に大きい' : aswPower >= 50 ? '大きい' : aswPower >= 25 ? '中程度' : '小さい'}`;
    else {
      const errModel = logistics?.estimateErrorModel ? logistics.estimateErrorModel({
        eraYear: opts?.eraYear, detailLevel: 1, observer: viewerSide || subFleet.owner,
        reconDoctrine: factions?.[viewerSide || subFleet.owner]?.reconDoctrine,
        sigintBonus: factions?.[viewerSide || subFleet.owner]?.techBonuses?.sigintBonus || 0
      }) : { airRate: 0.6 };
      // 種は護衛艦隊ID＋観測者で固定し、ターンで引き直して平均化
      // できないようにする（監査2026-12-26）
      const noise = logistics?.intelEstimateNoise
        ? logistics.intelEstimateNoise(escortFleet.id || escortFleet.short, viewerSide || subFleet.owner,
          0, 'aswPower') : 0;
      const estPower = aswPower * (1 + noise * (errModel.airRate || 0));
      aswLabel = `対潜戦力は${estPower >= 90 ? '非常に大きい' : estPower >= 50 ? '大きい' : estPower >= 25 ? '中程度' : '小さい'}と推定`;
    }
    logs.push(`【対潜爆雷攻撃${isSweep ? '・掃討' : ''}】${fleetShortForViewer(escortFleet, viewerSide, '敵護衛艦隊')}（${aswLabel}）が水中聴音で${fleetShortForViewer(subFleet, viewerSide, '敵潜水艦')}を捕捉し爆雷を投下！`);

    const subTarget = pickRandomShip(subShips);
    if (subTarget && rngRandom() < Math.min(0.62, ((aswPower / 75) * 0.34 * deepAvoidMul) / stealthDiv)) {
      const wasSunkDc = subTarget.sunk;
      applyHitToShip(subTarget, { kind: 'depthCharge', penetration: 12, power: Math.round((28 + Math.min(34, aswPower * 0.45)) * (hasDeepAswTech ? 1.2 : 1.0)), reportFriendly: isFriendlyToViewer(subFleet.owner, viewerSide) }).forEach((m) => logs.push(m));
      if (!isFriendlyToViewer(subFleet.owner, viewerSide)) logs.push(`・爆雷が敵潜水艦の至近で炸裂し、損傷を与えた模様${!wasSunkDc && subTarget.sunk ? '（沈没した模様）' : ''}。`);
      if (subTarget.sunk) logistics?.recordCatalogIntel?.(intelCatalog, escortFleet.owner, 'ships', subTarget.classKey, 3, '爆雷攻撃による撃沈戦果を通じ敵潜の耐圧深度・構造を解明');
    } else logs.push(`・爆雷は至近で炸裂したが、致命傷は確認されなかった。`);

    if (getAliveShips(subFleet).length) {
      subFleet.suppressedTurns = Math.max(subFleet.suppressedTurns || 0, isSweep ? 3 : 2);
      if ((subFleet.batteryPct ?? 100) > 12 && subFleet.subDepth !== 'deep') { subFleet.subDepth = 'deep'; subFleet.batteryPct = Math.max(0, (subFleet.batteryPct ?? 100) - 8); if (isFriendlyToViewer(subFleet.owner, viewerSide)) logs.push(`・${subFleet.short}は爆雷回避のため深々度へ潜航した（電池消耗・雷撃不能）。`); }
    }
    return logs;
  }

  function resolveSurfaceBattle(fleetA, fleetB, distanceNm, phase = 'day', factions = null, intelCatalog = null, opts = null) {
    const logs = [], logistics = global.SolomonLogistics;
    if (!getAliveShips(fleetA).length || !getAliveShips(fleetB).length) return logs;

    const isNight = phase === 'night', isTwilight = phase === 'twilight', dist = Math.max(1, Math.round(distanceNm));
    const formA = getFormationSpec(fleetA.formation, factions?.[fleetA.owner]?.doctrine), formB = getFormationSpec(fleetB.formation, factions?.[fleetB.owner]?.doctrine);
    const viewerSide = opts?.playerSide || null;
    const formText = (fleet, form) => isFriendlyToViewer(fleet.owner, viewerSide) ? `（${form.name}）` : '';
    logs.push(`${isNight ? '【夜間砲雷撃戦】' : '【水上砲雷撃戦】'}${fleetNameForViewer(fleetA, viewerSide)}${formText(fleetA, formA)}と${fleetNameForViewer(fleetB, viewerSide)}${formText(fleetB, formB)}が距離${approxDistForLog(dist, viewerSide, `${fleetA.id}|${fleetB.id}`)}で交戦した！`);

    const targetWeight = (r) => dist <= 8 ? (r === 'BB' || r === 'CA' ? 5 : [...CARRIER_ROLES, 'TP', 'AO', 'LSV'].includes(r) ? 4 : 3) : (r === 'BB' || r === 'CA' ? 6 : r === 'CL' || r === 'DD' ? 3 : 1);

    const executeSalvo = (attacker, defender, attForm, defForm) => {
      const attShips = getAliveShips(attacker), defShips = getAliveShips(defender);
      if (!attShips.length || !defShips.length) return;
      const ammoPct = attacker.ammoPct ?? 100;
      if (ammoPct <= 0) { logs.push(isFriendlyToViewer(attacker.owner, viewerSide) ? `・${attacker.short}は砲雷撃弾薬が尽きており、射撃できない！` : '・敵艦隊の砲火が途絶えた模様。'); return; }

      const ammoMul = ammoPct < 30 ? 0.55 : 1.0, attFact = factions?.[attacker.owner] || null;
      const hasSurfaceRadar = (summarizeFleetShips(attacker, attFact).maxSurfaceRadarNm || 0) >= dist;
      const isAxis = isAxisSide(attacker.owner);
      const nightSkillMul = isNight ? (isAxis ? 1.25 : (hasSurfaceRadar ? 1.15 : 0.72)) * (attForm.nightHitMul || 1.0) : (isTwilight ? 0.92 : 1.0);
      const distAccFactor = Math.max(0.28, Math.min(1.15, (24 - dist * 0.55) / 14));
      const evasionDiv = Math.max(0.75, (defForm.evasionMul || 1.0) * (defender.zigzag ? 1.12 : 1.0));

      if (isNight && hasSurfaceRadar) {
        logs.push(isFriendlyToViewer(attacker.owner, viewerSide) ? `・${attacker.short}は水上電探による照準射撃を実施した！` : '・敵艦隊は電探照準とみられる精密な射撃を行った模様。');
        attShips.forEach((sh) => { if ((getShipEffectiveStats(sh, attFact).surfaceRadarNm || 0) >= dist) logistics?.recordCatalogIntel?.(intelCatalog, defender.owner, 'ships', sh.classKey, 3, '夜間交戦にて高精度な水上射撃電探の運用を確認'); });
      }

      let gunHits = 0, auxHits = 0, firedShips = 0, gunSunkSeen = 0;
      const deckClaim = { destroyed: 0, damaged: 0 };
      attShips.forEach((sh) => {
        const st = getShipEffectiveStats(sh, attFact);
        if (st.gunPower <= 0 || st.gunBlockedByList) return;
        if (dist > (st.role === 'BB' ? 25 : st.role === 'CA' ? 21 : 15)) return;
        logistics?.recordCatalogIntel?.(intelCatalog, defender.owner, 'ships', sh.classKey, 2, `${isNight ? '夜間' : '水上'}砲撃戦にて交戦し主砲口径・火力を確認`);

        firedShips++;
        const salvos = st.role === 'BB' || st.role === 'CA' ? 2 : 1;
        const baseHitProb = Math.min(0.65, 0.24 * distAccFactor * nightSkillMul * (hasSurfaceRadar ? (isNight ? 1.38 : 1.15) : 1.0) * (attForm.gunMul || 1.0) * ammoMul / evasionDiv);
        const shellPower = Math.round(st.gunPower * (attForm.gunMul || 1.0) * (0.85 + rngRandom() * 0.3));
        for (let i = 0; i < salvos; i++) {
          if (rngRandom() < baseHitProb) {
            const target = pickWeightedShip(defShips, targetWeight);
            if (target) {
              gunHits++;
              if (isAuxiliaryShipRole(SHIP_CLASSES[target.classKey]?.role)) auxHits++;
              const wasSunkGun = target.sunk;
              applyHitToShip(target, { kind: 'shell', penetration: st.gunPen, rangeNm: dist, power: shellPower, fireBonus: st.role === 'BB' || st.role === 'CA' ? 0.08 : 0.03, reportFriendly: isFriendlyToViewer(defender.owner, viewerSide), claimSink: deckClaim }).forEach((m) => logs.push(m));
              if (!wasSunkGun && target.sunk) gunSunkSeen++;
              if (target.sunk) logistics?.recordCatalogIntel?.(intelCatalog, attacker.owner, 'ships', target.classKey, 3, '砲撃戦による撃沈戦果を通じ装甲厚・予備浮力を解明');
            }
          }
        }
      });
      if (!gunHits) logs.push(!firedShips ? `・${fleetShortForViewer(attacker, viewerSide)}は有効な砲撃を行えなかった。` : `・${fleetShortForViewer(attacker, viewerSide)}の砲撃は水柱を上げるのみで、命中弾はなかった。`);
      else if (!isFriendlyToViewer(defender.owner, viewerSide)) logs.push(`・${fleetShortForViewer(attacker, viewerSide)}の砲弾${approxCountForLog(gunHits, viewerSide, defender.id, 'claimGunHit', '発')}が敵艦隊へ命中した模様${gunSunkSeen > 0 ? '（沈没した艦もある模様）' : ''}。`);

      if (dist <= (isAxis ? 15 : 11)) {
        let torpLaunched = 0, torpHits = 0, torpSunkSeen = 0;
        attShips.forEach((sh) => {
          const st = getShipEffectiveStats(sh, attFact);
          if (st.torpPower <= 0 || st.activeTorps <= 0) return;
          if (isAxis && dist > 10) logistics?.recordCatalogIntel?.(intelCatalog, defender.owner, 'ships', sh.classKey, 3, '10nm以遠からの長射程・無航跡の新型酸素魚雷攻撃を確認');
          const launchCount = Math.max(1, Math.min(2, st.activeTorps));
          torpLaunched += launchCount;
          const torpHitProb = Math.min(0.55, 0.22 * (isAxis ? 1.25 : 0.90) * (attForm.torpMul || 1.0) * (isNight ? 1.20 : 0.85) * ammoMul / evasionDiv);
          for (let t = 0; t < launchCount; t++) {
            if (rngRandom() < torpHitProb) {
              const target = pickWeightedShip(defShips, targetWeight);
              if (target) {
                torpHits++;
                if (isAuxiliaryShipRole(SHIP_CLASSES[target.classKey]?.role)) auxHits++;
                const wasSunkTorp = target.sunk;
                applyHitToShip(target, { kind: 'torpedo', penetration: 20, power: Math.round(st.torpPower * (attForm.torpMul || 1.0)), reportFriendly: isFriendlyToViewer(defender.owner, viewerSide), claimSink: deckClaim }).forEach((m) => logs.push(m));
                if (!wasSunkTorp && target.sunk) torpSunkSeen++;
                if (target.sunk) logistics?.recordCatalogIntel?.(intelCatalog, attacker.owner, 'ships', target.classKey, 3, '雷撃による撃沈戦果を通じ水雷防御・船体構造を解明');
              }
            }
          }
        });
        if (torpLaunched > 0 && torpHits > 0 && !isFriendlyToViewer(defender.owner, viewerSide)) logs.push(`・${fleetShortForViewer(attacker, viewerSide)}の雷撃隊が魚雷${approxCountForLog(torpHits, viewerSide, defender.id, 'claimTorpHit', '本')}を敵艦隊へ命中させた模様${torpSunkSeen > 0 ? '（沈没した艦もある模様）' : ''}！`);
        else if (torpLaunched > 0 && !torpHits && isFriendlyToViewer(attacker.owner, viewerSide)) logs.push(`・${attacker.short}が魚雷を発射したが、すべて回避された。`);
      }
      if ((deckClaim.destroyed > 0 || deckClaim.damaged > 0)
        && !isFriendlyToViewer(defender.owner, viewerSide)) {
        logs.push(deckClaim.destroyed > 0
          ? `・敵艦隊の格納火災により搭載機${logistics?.approxAirLossText?.(deckClaim.destroyed, { observer: attacker.owner, eraYear: opts?.eraYear, turn: opts?.turn, key: defender.id, kind: 'claimDeckFire' }) || '数機'}が炎上したと報告${deckClaim.damaged > 0 ? '。損傷機もある模様' : ''}。`
          : '・敵艦隊の格納火災で搭載機の炎上は確認されなかったが、損傷機もある模様。');
      }
      if (auxHits > 0) applyConvoyCargoLoss(defender, auxHits * 0.18, logs, isFriendlyToViewer(defender.owner, viewerSide));
      attacker.ammoPct = Math.max(0, ammoPct - Math.min(ammoPct, Math.max(6, Math.round((8 + attShips.length * 0.8) * (attForm.gunMul || 1.0)))));
    };

    const radarStrikeSide = !isAxisSide(fleetA.owner) ? fleetA : fleetB;
    const rFact = factions?.[radarStrikeSide.owner];
    const aFirst = isNight
      ? ((fleetA.id === radarStrikeSide.id) === (((summarizeFleetShips(radarStrikeSide, rFact).maxSurfaceRadarNm || 0) >= dist) && rngRandom() < (rFact?.doctrine?.radarFirstStrikeProb ?? 0.25)))
      : rngRandom() < 0.5;
    if (aFirst) { executeSalvo(fleetA, fleetB, formA, formB); executeSalvo(fleetB, fleetA, formB, formA); }
    else { executeSalvo(fleetB, fleetA, formB, formA); executeSalvo(fleetA, fleetB, formA, formB); }
    return logs;
  }


  // === 上陸準備度（共有・期限つき）と揚陸能力 ===
  // 準備砲撃の成果は艦隊単独ではなく「その拠点への作戦準備」として共有され、
  // 別艦隊（同盟含む）の上陸にも効く。ただし無期限ではなく、期限を過ぎると
  // 1ターンごとに1点ずつ薄れる（守備側の陣地復旧・再配置）。旧セーブの
  // 期限なし記録は初回参照時に期限を付け直す前提でそのまま有効とする。
  const LANDING_PREP_TTL_TURNS = 8;
  const LANDING_CRAFT_FALLBACK_KEYS = new Set(['daihatsu_lc', 'toku_daihatsu', 'ka_tsu', 'lvt_amtrac', 'lvt4', 'lcvp', 'lcm']);
  const clampPrep = (v) => Math.max(0, Math.min(5, Math.round(Number(v) || 0)));
  function freshPrepPoints(rec, turn) {
    if (!rec) return 0;
    const pts = clampPrep(rec.points);
    if (rec.expiresTurn == null) return pts; // 旧セーブ互換（期限なし記録）
    const t = Number(turn) || 1;
    if (t <= rec.expiresTurn) return pts;
    return Math.max(0, pts - (t - rec.expiresTurn));
  }
  function prepSideMatches(owner, fleetOwner) {
    return owner === fleetOwner || Boolean(global.SolomonLogistics?.isAlliedFaction?.(owner, fleetOwner));
  }
  function getLandingPrepPoints(fleet, base, turn = 1) {
    if (!fleet || !base) return 0;
    // 拠点記録が正本（波ごと消費を交互艦隊で迂回できないよう艦隊記録は補助のみ）
    if (base.amphibPrepState && prepSideMatches(base.amphibPrepState.owner, fleet.owner)) {
      return clampPrep(freshPrepPoints(base.amphibPrepState, turn));
    }
    if (fleet.amphibPrep?.baseId === base.id) return clampPrep(freshPrepPoints(fleet.amphibPrep, turn));
    return 0;
  }
  function recordSharedLandingPrep(fleet, base, points = 2, turn = 1) {
    global.SolomonHistorical?.recordLandingPreparation?.(fleet, base, points);
    if (fleet.amphibPrep?.baseId === base.id) {
      fleet.amphibPrep.updatedTurn = turn;
      fleet.amphibPrep.expiresTurn = turn + LANDING_PREP_TTL_TURNS;
    }
    const cur = base.amphibPrepState;
    const sameSide = cur && prepSideMatches(cur.owner, fleet.owner);
    const basePts = sameSide ? freshPrepPoints(cur, turn) : 0;
    // 準備度の増加は1ターン合計+2まで（複数艦隊の同ターン準備完了を防止）
    const gainedThisTurn = (sameSide && (cur.gainTurn === turn || (cur.gainWindowEndTurn && turn <= cur.gainWindowEndTurn))) ? (cur.gainThisTurn || 0) : 0;
    const gain = Math.max(0, Math.min(points, 2 - gainedThisTurn));
    base.amphibPrepState = {
      owner: fleet.owner,
      points: clampPrep(basePts + gain),
      updatedTurn: turn,
      expiresTurn: turn + LANDING_PREP_TTL_TURNS,
      gainTurn: turn,
      gainThisTurn: gainedThisTurn + gain,
      gainWindowEndTurn: sameSide ? (cur.gainWindowEndTurn || null) : null
    };
    return base.amphibPrepState.points;
  }
  // 上陸波ごとに準備度は1点消費される（水際陣地の再編・予備の前進）。
  // 波状揚陸でも準備の恩恵は続くが、無限には効かない。
  function consumeLandingPrep(fleet, base, turn = 1) {
    const next = Math.max(0, getLandingPrepPoints(fleet, base, turn) - 1);
    if (base.amphibPrepState && prepSideMatches(base.amphibPrepState.owner, fleet.owner)) {
      base.amphibPrepState = { ...base.amphibPrepState, points: next, updatedTurn: turn, expiresTurn: turn + LANDING_PREP_TTL_TURNS };
    }
    if (fleet.amphibPrep?.baseId === base.id) {
      fleet.amphibPrep.points = next;
      fleet.amphibPrep.updatedTurn = turn;
      fleet.amphibPrep.expiresTurn = turn + LANDING_PREP_TTL_TURNS;
    }
    return next;
  }
  function countTroopLandingCraft(troops) {
    const types = global.SolomonLogistics?.GROUND_WEAPON_TYPES || global.SolomonGround?.GROUND_WEAPON_TYPES || {};
    let total = 0;
    const byKey = {};
    (troops || []).forEach((u) => Object.entries(u.equipment || {}).forEach(([wk, cnt]) => {
      if (!(cnt > 0)) return;
      if (types[wk]?.category === 'landingCraft' || LANDING_CRAFT_FALLBACK_KEYS.has(wk)) {
        total += cnt; byKey[wk] = (byKey[wk] || 0) + cnt;
      }
    }));
    return { total, byKey };
  }
  // 1回の揚陸上限。輸送船・特殊船・高速輸送艦と上陸用舟艇が主役で、
  // 戦闘艦だけの即席上陸は小規模な奇襲（下限枠）に留まる。
  // 浜辺処理能力（beachThroughput）は1ターン（3日）の共有受入上限の基礎値で、
  // beachBase×2×準備度係数が上限になる。準備度で受入効率が上がる。
  const throughputActive = (base, turn) => Boolean(base) && (base.landingThroughputUsedTurn === turn
    || (base.landingThroughputWindowEndTurn && turn <= base.landingThroughputWindowEndTurn && (base.landingThroughputUsedTurn || 0) <= turn));
  function computeLandingLift(fleet, base, factions = null, turn = 1, extraTroops = null, prepOverride = null) {
    // 河川港（canLand=false）は限定版河川揚陸の対象。受入量は港Lv×150名/
    // ターンの共有上限で、浜辺処理（beachThroughput=0）とは別に数える。
    // 下流港確保・遡航区分の可否は logistics.riverLandingCheck が判定し、
    // ここでは量だけを返す（友好河川港の荷下ろし見積りにも使う）。
    const riverLanding = Boolean(base?.riverPort);
    if (base && base.canLand === false && !riverLanding) return { maxLiftMen: 0, beachCap: 0, beachCapTotal: 0, beachUsedMen: 0, prepPoints: 0, liftMul: 0, defenseMul: 1, throughputMul: 0, totalCraft: 0, troopCraftByKey: {}, shipCraft: 0, transportShips: 0, hasAssaultShip: false, escortGunPower: 0, weatherLabel: null, weatherLandingMul: 1, cannotLand: true, riverLanding: false, riverCapMen: 0 };
    const aliveShips = getAliveShips(fleet || {});
    const fact = factions?.[fleet?.owner] || null;
    const sum = summarizeFleetShips(fleet || {}, fact);
    const troops = extraTroops || (Array.isArray(fleet?.troopLoad) ? fleet.troopLoad.filter((u) => (u.manpower || 0) > 0) : []);
    const troopCraft = countTroopLandingCraft(troops);
    let shipLift = 0, transportShips = 0, escortGunPower = 0;
    aliveShips.forEach((sh) => {
      const st = getShipEffectiveStats(sh, fact);
      const craft = st.landingCraftCap || 0, cargo = st.cargo || 0;
      if (st.role === 'TP') { shipLift += 380 + cargo * 22 + craft * 55; transportShips++; }
      else if (st.role === 'LSV') { shipLift += 520 + cargo * 22 + craft * 55; transportShips++; }
      else if (st.role === 'APD') { shipLift += 260 + cargo * 18 + craft * 55; transportShips++; }
      else shipLift += cargo * 10 + craft * 55;
      if (st.gunPower > 0 && ['DD', 'CL', 'CA', 'BB', 'PB', 'APD', 'AMC', 'LSV'].includes(st.role)) escortGunPower += st.gunPower * 0.5;
    });
    const totalCraft = troopCraft.total + (sum.totalLandingCraft || 0);
    const rawLift = shipLift + troopCraft.total * 45;
    const prepPoints = prepOverride == null ? getLandingPrepPoints(fleet, base, turn) : clampPrep(prepOverride);
    const liftMul = 0.72 + prepPoints * 0.11;
    const defenseMul = Math.max(0.45, 1 - prepPoints * 0.11);
    const throughputMul = 0.70 + prepPoints * 0.10;
    const portLv = base?.portLv || 0;
    const portMul = portLv > 0 ? 0.78 + portLv * 0.09 : 0.62;
    const beachBase = Number.isFinite(base?.beachThroughput) ? base.beachThroughput : Math.round(650 + portLv * 260);
    const weather = global.SolomonWeather?.getWeatherAt?.(base?.lat, base?.lon) || { landingMul: 1, label: '好天', intensity: 0 };
    // 河川揚陸の受入量は港Lv×150名/ターン固定（準備度・天候で増えない。
    // 狭い河岸と桟橋の処理能力が上限になるため）
    const riverCapMen = riverLanding ? Math.max(0, Math.floor(portLv)) * 150 : 0;
    const beachCapTotal = riverLanding ? riverCapMen
      : Math.max(120, Math.round(beachBase * 2.0 * throughputMul * (weather.landingMul ?? 1)));
    // 浜辺処理は拠点・ターン単位で共有（艦隊分割で上限を突破できない）
    const usedMen = throughputActive(base, turn) ? Math.max(0, base.landingThroughputUsedMen || 0) : 0;
    const beachCap = Math.max(0, beachCapTotal - usedMen);
    const assaultMul = sum.hasAssaultShip ? 1.18 : 1.0;
    const improvisedFloor = Math.min(360, 90 * aliveShips.length);
    let maxLiftMen = aliveShips.length
      ? Math.min(beachCap, Math.max(Math.min(improvisedFloor, beachCap), Math.round(rawLift * portMul * liftMul * assaultMul)))
      : 0;
    // 輸送系不在の即席上陸は総量360名まで（戦闘艦・舟艇のみの大規模揚陸を防止）
    if (transportShips === 0) maxLiftMen = Math.min(360, maxLiftMen);
    return {
      maxLiftMen, beachCap, beachCapTotal, beachUsedMen: usedMen, prepPoints, liftMul, defenseMul, throughputMul,
      totalCraft, troopCraftByKey: troopCraft.byKey, shipCraft: sum.totalLandingCraft || 0,
      transportShips, hasAssaultShip: Boolean(sum.hasAssaultShip), escortGunPower, weatherLabel: weather.intensity > 0 ? weather.label : null, weatherLandingMul: weather.landingMul ?? 1,
      totalCargo: sum.totalCargo || 0, aliveShips: aliveShips.length, riverLanding, riverCapMen
    };
  }

  function bombardBase(fleet, base, phase = 'day', turn = 1, factions = null, targetMode = 'airfield', intelCatalog = null, battleState = null) {
    if (fleet?.withdrawDest) return { ok: false, reason: `${fleet.short}は帰投指令中のため艦砲射撃できません。` };
    if (!fleet || !base || fleet.owner === base.owner) return { ok: false, reason: '砲撃可能な敵拠点がありません。' };
    if (global.SolomonLogistics?.isAlliedFaction?.(fleet.owner, base.owner)) return { ok: false, reason: `${base.short}は同盟国の拠点のため艦砲射撃できません。` };
    if (base.owner === 'NEUTRAL') return { ok: false, reason: `${base.short}は未占領の中立拠点のため艦砲射撃は不要です。` };
    const atWar = battleState && global.SolomonHistorical?.isWarPair
      ? global.SolomonHistorical.isWarPair(fleet.owner, base.owner, battleState)
      : global.SolomonLogistics?.areFactionsAtWar?.(fleet.owner, base.owner, battleState?.eraYear || 1942, battleState?.eraMonth || 8);
    if (atWar === false) return { ok: false, reason: `${base.short}は非交戦国の拠点です。艦砲射撃には先に宣戦布告が必要です。` };
    if (fleet.portOpDoneTurn === turn) return { ok: false, reason: 'このターンはすでに泊地・砲撃作戦を実施済みです（次ターン再実行可）。' };
    const aliveShips = getAliveShips(fleet);
    if (!aliveShips.length) return { ok: false, reason: '艦隊に稼働艦が存在しません。' };
    const ammoPct = fleet.ammoPct ?? 100;
    if (ammoPct < 20) return { ok: false, reason: `${fleet.short}の砲撃弾薬が不足しています（必要弾薬20%以上）。` };

    const isPrepMode = targetMode === 'amphib_prep';
    if (isPrepMode && base.canLand === false && !base.riverPort) return { ok: false, reason: `${base.short}は内陸拠点のため上陸準備砲撃の対象外です（飛行場・陣地砲撃を選択してください）。` };
    // 河川港への準備砲撃は河川揚陸の前提（下流港確保・遡航区分）を満たす場合のみ
    if (isPrepMode && base.riverPort) {
      const riverChk = global.SolomonLogistics?.riverLandingCheck?.(battleState, fleet, base);
      if (!riverChk?.ok) return { ok: false, reason: riverChk?.reason || `${base.short}への河川揚陸条件を満たしていないため、準備砲撃の対象外です。` };
    }

    const fact = factions?.[fleet.owner] || null, form = getFormationSpec(fleet.formation, fact?.doctrine), logistics = global.SolomonLogistics;
    const prepSpec = fact?.amphibPrep || { allowedRoles: ['DD', 'CL', 'CA'], efficiencyMul: 1.0, mineClearProb: 0, suppressHours: 3 };
    const defSpec = logistics?.summarizeBaseDefense ? logistics.summarizeBaseDefense(base, factions?.[base.owner]) : { bunkerBonus: 0, coastalDefense: 0, mineThreat: 0 };

    let heavySalvo = 0, lightSalvo = 0, shooterCount = 0, ineligibleBigGuns = 0, sweeperCount = 0;
    aliveShips.forEach((sh) => {
      const st = getShipEffectiveStats(sh, fact);
      if (st.gunPower <= 0 || st.gunBlockedByList) return;
      if (['DD', 'PB', 'APD'].includes(st.role)) sweeperCount++;
      if (isPrepMode && Array.isArray(prepSpec.allowedRoles) && !prepSpec.allowedRoles.includes(st.role)) { if (st.role === 'BB') ineligibleBigGuns++; return; }
      shooterCount++;
      const pwr = st.gunPower * (form.gunMul || 1.0);
      if (st.role === 'BB' || st.role === 'CA') heavySalvo += pwr * (st.gunPen / 16); else lightSalvo += pwr * 0.42;
    });
    if (shooterCount <= 0) {
      return { ok: false, reason: ineligibleBigGuns > 0 ? '現在のドクトリンでは戦艦による上陸準備砲撃が未開放です（巡洋艦・駆逐艦の随伴または戦訓開放が必要）。' : `${fleet.short}に砲撃可能な主砲がありません。` };
    }

    const hasAirFacility = ['airfield', 'seaplane'].includes(base.airType) && (base.airbaseLv || 0) > 0;
    const mode = isPrepMode ? 'amphib_prep' : ((targetMode === 'troops' || !hasAirFacility) ? 'troops' : 'airfield');
    const afMul = mode === 'airfield' ? 1.0 : mode === 'amphib_prep' ? 0.15 : Number((0.10 + rngRandom() * 0.35).toFixed(2));
    const troopMul = mode === 'amphib_prep' ? Number((1.45 * (prepSpec.efficiencyMul || 1.0)).toFixed(2)) : mode === 'troops' ? Number((1.95 + rngRandom() * 0.50).toFixed(2)) : Number((0.15 + rngRandom() * 0.40).toFixed(2));
    const modeTitle = mode === 'amphib_prep' ? '上陸準備砲撃・水際陣地制圧' : mode === 'airfield' ? '飛行場・施設集中' : '駐留兵力・陣地制圧';
    const viewerSide = battleState?.playerSide || null;
    const attFriendly = isFriendlyToViewer(fleet.owner, viewerSide);
    const defFriendly = isFriendlyToViewer(base.owner, viewerSide);
    const attLabel = attFriendly ? fleet.name : '敵艦隊';
    const logs = [`【${phase === 'night' ? '夜間艦砲射撃' : phase === 'twilight' ? '薄暮・黎明艦砲射撃' : '白昼強行艦砲射撃'}・${modeTitle}】${attLabel}${attFriendly ? `（${form.name}）` : ''}が${base.name}へ接近し、艦砲射撃を開始した！`];
    if (ineligibleBigGuns > 0 && attFriendly) logs.push('・現ドクトリンの制約により、戦艦の一部は対地観測射撃に参加せず待機した。');

    const fireCounterAttack = (shots, prob, hitSpec, onHitMsg) => {
      let counterHits = 0, counterSunk = 0;
      for (let i = 0; i < shots; i++) {
        if (rngRandom() < prob) {
          const target = pickRandomShip(aliveShips);
          if (target) {
            counterHits++;
            if (attFriendly && onHitMsg) logs.push(onHitMsg(target));
            const wasSunkC = target.sunk;
            applyHitToShip(target, { ...hitSpec, reportFriendly: attFriendly }).forEach((m) => logs.push(m));
            if (!wasSunkC && target.sunk) counterSunk++;
          }
        }
      }
      if (counterHits > 0 && !attFriendly) logs.push(`・敵艦隊へ反撃弾${approxCountForLog(counterHits, viewerSide, fleet.id, 'claimCounterHit', '発')}が命中した模様${counterSunk > 0 ? '（沈没した艦もある模様）' : ''}。`);
    };

    if (mode === 'amphib_prep' && sweeperCount > 0 && (base.facilities?.mines?.lv || 0) > 0 && (prepSpec.mineClearProb || 0) > 0 && rngRandom() < Math.min(0.75, prepSpec.mineClearProb * (1 + sweeperCount * 0.1))) {
      base.facilities.mines.lv = Math.max(0, base.facilities.mines.lv - 1);
      logs.push(attFriendly ? `・随伴駆逐艦隊の掃海作業により、${base.short}沖の機雷原を一部啓開した！` : `・${base.short}沖の機雷原が一部啓開された模様。`);
    }
    if ((defSpec.mineThreat || 0) > 0) fireCounterAttack(1, Math.min(0.65, defSpec.mineThreat), { kind: 'torpedo', category: 'mine', penetration: 18, power: 46 }, (t) => `・接近中の${attFriendly ? t.name : '敵艦'}が${base.short}沖の機雷原に触雷！`);

    const traitShellingMul = logistics?.getBaseTerrainTrait?.(base)?.shellingMul || 1;
    const totalBombardPower = (heavySalvo * 1.15 + lightSalvo * 0.45) * Math.min(1.0, ammoPct / 65) * (0.85 + rngRandom() * 0.30)
      * traitShellingMul;
    const bunkerMit = 1 - Math.min(0.55, (defSpec.bunkerBonus || 0) * (mode === 'amphib_prep' ? 0.55 : 0.75));

    let runwayDelta = 0;
    if (base.airType === 'airfield' && (base.airbaseLv || 0) > 0 && mode !== 'amphib_prep') {
      runwayDelta = Math.min(65, Math.max(1, Math.round(((totalBombardPower / Math.min(1, traitShellingMul)) / 11.5) * bunkerMit * afMul)));
      base.runwayDamage = Math.min(100, (base.runwayDamage || 0) + runwayDelta);
      logs.push(defFriendly ? `・${mode === 'airfield' ? '砲弾が滑走路・誘導路へ集中着弾した。' : '流れ弾が滑走路にも波及した。'}${base.short}の滑走路は「${logistics?.runwayDamageBandLabel?.(base.runwayDamage) || '損傷'}」の状態になった。` : `・${mode === 'airfield' ? '砲弾が滑走路・誘導路へ集中着弾した模様で、' : '流れ弾が滑走路にも波及した模様で、'}${base.short}の滑走路は「${logistics?.runwayDamageBandLabel?.(base.runwayDamage) || '損傷'}」と推定される。`);
    } else if (base.airType === 'seaplane' && (base.airbaseLv || 0) > 0 && mode === 'airfield') {
      logs.push(`・${base.short}は水上機基地のため、砲弾は水上機係留施設・桟橋周辺へ着弾した${defFriendly ? '' : '模様'}。`);
    }

    // 駐機被害は案A分割型（2026-12-27）: 空襲と同じ分け方を適用し、
    // 上限は空襲と揃え第5段階（2026-12-29）に0.38。損傷機は修理キューへ。
    const parkedProb = mode !== 'amphib_prep'
      ? Math.min(0.38, ((totalBombardPower / Math.min(1, traitShellingMul)) / 850) * (1 - (defSpec.bunkerBonus || 0)) * afMul) : 0;
    const parkedDmg = logistics?.applyParkedAirDamage
      ? logistics.applyParkedAirDamage(base, parkedProb, rngRandom)
      : { destroyed: 0, damaged: 0, light: 0, heavy: 0, parkedBefore: 0, destroyedByKey: {}, damagedByKey: {} };
    const destroyedPlanes = parkedDmg.destroyed, damagedPlanes = parkedDmg.damaged, scrappedPlanes = parkedDmg.scrapped || 0, worsenedPlanes = parkedDmg.queueWorsened || 0;
    Object.keys(parkedDmg.destroyedByKey).forEach((k) => logistics?.recordCatalogIntel?.(intelCatalog, fleet.owner, 'aircraft', k, 2, `${base.short}への艦砲射撃により地上炎上した残骸から機種を確認`));
    const defenderIsPlayerSide = Boolean(battleState?.playerSide)
      && (base.owner === battleState.playerSide || logistics?.isAlliedFaction?.(base.owner, battleState.playerSide));
    if (destroyedPlanes > 0 || damagedPlanes > 0 || scrappedPlanes > 0 || worsenedPlanes > 0) {
      if (defenderIsPlayerSide) {
        const det = (byKey) => Object.entries(byKey).map(([k, v]) => `${global.SolomonAircraft?.AIRCRAFT_TYPES[k]?.short || k} ${v}機`).join('、');
        if (destroyedPlanes > 0) logs.push(`・駐機場・掩体壕への砲撃により自軍駐機${destroyedPlanes}機（${det(parkedDmg.destroyedByKey)}）を地上で喪失しました。`);
        if (damagedPlanes > 0) logs.push(`・損傷機${damagedPlanes}機（${det(parkedDmg.damagedByKey)}・小破${parkedDmg.light}機／中破${parkedDmg.heavy}機）は修理へ回りました。`);
        if (worsenedPlanes > 0) logs.push(`・修理中の機${worsenedPlanes}機の損傷が悪化しました。`);
        if (scrappedPlanes > 0) logs.push(`・廃棄${scrappedPlanes}機（${det(parkedDmg.scrappedByKey || {})}・修理不能）となりました。`);
      } else {
        if (destroyedPlanes > 0) logs.push(`・駐機場・掩体壕への砲撃により敵駐機${logistics?.approxAirLossText?.(destroyedPlanes, { observer: fleet.owner, eraYear: battleState?.eraYear, turn, key: base.id, kind: 'claimAir' }) || '数機'}を地上炎上撃破と報告（機種内訳は未確認）！`);
        if (damagedPlanes + scrappedPlanes + worsenedPlanes > 0) logs.push(destroyedPlanes > 0
          ? '・損傷を与えた機体もある模様（機数・修理状況は未確認）。'
          : '・駐機場・掩体壕への砲撃による撃破は確認されず、損傷を与えた機体もある模様（機数・修理状況は未確認）。');
      }
    }

    let totalCasualties = 0, destroyedWeapons = 0, friendlyFireCas = 0;
    const unitDamages = [];
    if (Array.isArray(base.groundUnits) && base.groundUnits.length > 0) {
      const troopMit = 1 - Math.min(0.65, (defSpec.bunkerBonus || 0) * (mode === 'amphib_prep' ? 0.60 : 0.85));
      const rawCasRate = Math.min(0.32, (totalBombardPower / 2400) * troopMul * troopMit);
      const orgDrop = Math.min(34, Math.max(3, Math.round((totalBombardPower / 36) * troopMul * troopMit)));
      const weaponTypes = logistics?.GROUND_WEAPON_TYPES || {};

      base.groundUnits.forEach((u) => {
        if ((u.manpower || 0) <= 0 || u.marching) return; // 行軍中部隊は拠点砲撃の対象外
        if (u.owner === fleet.owner || logistics?.isAlliedFaction?.(fleet.owner, u.owner)) {
          // 自軍・同盟軍は敵損害にせず、流れ弾の誤射損害のみ
          if (rngRandom() < 0.35) { const ffLost = Math.min(u.manpower, Math.max(1, Math.round(u.manpower * rawCasRate * 0.22))); const ffRate = ffLost / Math.max(1, u.manpower); u.manpower = Math.max(0, u.manpower - ffLost); global.SolomonHistorical?.applyEquipmentAttrition?.(u, ffRate); friendlyFireCas += ffLost; }
          return;
        }
        // 非交戦の第三国部隊は敵損害にしない
        const unitAtWar = battleState && global.SolomonHistorical?.isWarPair
          ? global.SolomonHistorical.isWarPair(fleet.owner, u.owner, battleState)
          : u.owner === base.owner;
        if (!unitAtWar) return;
        const unitRate = rawCasRate * (0.75 + rngRandom() * 0.5), lostMen = Math.min(u.manpower, Math.max(1, Math.round(u.manpower * unitRate)));
        u.manpower = Math.max(0, u.manpower - lostMen); u.orgPct = Math.max(10, (u.orgPct ?? 100) - orgDrop);
        global.SolomonHistorical?.applyEquipmentAttrition?.(u, lostMen / Math.max(1, u.manpower + lostMen));
        totalCasualties += lostMen; unitDamages.push(`${u.name}-${lostMen}名`);
        Object.entries(u.equipment || {}).forEach(([wk, cnt]) => {
          if (cnt <= 0 || !['coastalArtillery', 'antiAir', 'infantryWeapon', 'artillery'].includes(weaponTypes[wk]?.category)) return;
          let lostW = 0;
          for (let i = 0; i < cnt; i++) if (rngRandom() < unitRate * (mode === 'amphib_prep' ? 1.45 : 1.15)) lostW++;
          if (lostW > 0) { u.equipment[wk] = Math.max(0, cnt - lostW); destroyedWeapons += lostW; }
        });
      });
      base.groundUnits = base.groundUnits.filter((u) => (u.manpower || 0) > 0 || u.marching);
    }
    if (totalCasualties > 0) {
      if (defFriendly) {
        logs.push(`・${mode === 'amphib_prep' ? '水際陣地への集中制圧砲撃' : mode === 'troops' ? '陣地・野営地への集中砲撃' : '飛行場周辺への弾片・爆風'}により、自軍守備部隊に${totalCasualties.toLocaleString()}名の損害が出た${destroyedWeapons > 0 ? '（火器の破損もあり）' : ''}。`);
      } else {
        const eqNote = destroyedWeapons > 0 ? '・火器の破壊も推定' : '';
        const approx = logistics?.approxMenText?.(totalCasualties, { observer: fleet.owner, eraYear: battleState?.eraYear, turn, key: base.id, kind: 'claimMen' }) || '多数';
        logs.push(mode === 'amphib_prep' ? `・水際陣地への集中制圧砲撃により、敵守備部隊へ${approx}の損害・指揮混乱を与えたと推定（部隊別内訳は未確認${eqNote}）！` : mode === 'troops' ? `・陣地・野営地への集中砲撃により、敵守備部隊へ${approx}の損害・混乱を与えたと推定（部隊別内訳は未確認${eqNote}）！` : `・飛行場周辺への弾片・爆風により、敵守備部隊にも${approx}の副次損害を与えたと推定（部隊別内訳は未確認${eqNote}）。`);
      }
    }
    if (friendlyFireCas > 0) logs.push(attFriendly ? `・地上混戦中のため、友軍上陸部隊にも流れ弾による誤射損害（${friendlyFireCas}名）が出た。` : '・敵上陸部隊にも流れ弾による誤射損害が出た模様。');

    if (mode === 'amphib_prep') {
      const supPower = Math.min(72, Math.max(18, Math.round(totalBombardPower * 0.14 * (prepSpec.efficiencyMul || 1.0))));
      base.prepSuppressTurns = Math.max(base.prepSuppressTurns || 0, prepSpec.suppressHours || 3);
      base.prepSuppressPower = Math.max(base.prepSuppressPower || 0, supPower);
      logs.push(defFriendly ? `【水際陣地制圧砲撃】${base.short}の自軍水際陣地が集中制圧砲撃を受けた。` : `【水際陣地制圧砲撃】${base.short}の水際防御・沿岸砲火力を制圧したと推定（強襲上陸の好機）！`);
    }

    // 工業・資源の個性: 海岸の製鉄所・精油所・油田の集積は燃え広がりやすい
    const supMul = (mode === 'airfield' ? 1.0 : Number((0.45 + rngRandom() * 0.25).toFixed(2)))
      * (logistics?.getBaseIndustryTrait?.(base)?.burnMul || 1);
    let burnFuel = 0;
    if (typeof base.avgas === 'number') {
      global.SolomonConstants.FUEL_KEYS.forEach((fk) => {
        const v = Math.min(base[fk] || 0, Math.round(totalBombardPower * 0.16 * bunkerMit * supMul));
        if (v > 0) { base[fk] = Math.max(0, base[fk] - v); burnFuel += v; }
      });
      global.SolomonLogistics?.syncBaseFuelTotal?.(base);
    } else {
      burnFuel = Math.min(base.fuel || 0, Math.round(totalBombardPower * 0.55 * bunkerMit * supMul));
      base.fuel = Math.max(0, (base.fuel || 0) - burnFuel);
    }
    const burnAmmo = Math.min(base.ammo || 0, Math.round(totalBombardPower * 0.45 * bunkerMit * supMul));
    const burnFood = Math.min(base.food || 0, Math.round(totalBombardPower * 0.35 * bunkerMit * supMul));
    base.ammo = Math.max(0, (base.ammo || 0) - burnAmmo);
    base.food = Math.max(0, (base.food || 0) - burnFood);
    if (burnFuel + burnAmmo + burnFood > 0) logs.push(defFriendly ? '・集積所が炎上し、自軍物資が焼失した。' : '・集積所が炎上し、物資が焼失した模様（焼失量は未確認）。');

    const isDay = phase === 'day', coastalPower = (defSpec.coastalDefense || 0) * (isDay ? 1.45 : 0.75) * (mode === 'troops' || mode === 'amphib_prep' ? 0.80 : 1.0);
    let sawCoastalFire = false;
    if (coastalPower > 10) {
      sawCoastalFire = true;
      (base.groundUnits || []).forEach((u) => Object.entries(u.equipment || {}).forEach(([wk, cnt]) => {
        if (cnt > 0 && ['coastalArtillery', 'antiAir'].includes(logistics?.GROUND_WEAPON_TYPES?.[wk]?.category)) logistics?.recordCatalogIntel?.(intelCatalog, fleet.owner, 'weapons', wk, 2, `${base.short}沖での艦砲射撃時に反撃砲火を受け砲種・射程を確認`);
      }));
      fireCounterAttack(isDay ? 3 : 2, Math.min(0.65, (coastalPower / 260) / Math.max(0.8, form.evasionMul || 1.0)), { kind: 'shell', penetration: 12, power: Math.round(22 + coastalPower * 0.14), fireBonus: 0.08 }, (t) => `・${base.short}の沿岸砲台が反撃！${attFriendly ? t.name : '敵艦'}に反撃弾命中！`);
    }
    if (isDay && (base.runwayDamage || 0) < 80 && base.airUnits && Object.entries(base.airUnits).some(([k, v]) => v > 0 && ['diveBomber', 'torpedoBomber'].includes(global.SolomonAircraft?.AIRCRAFT_TYPES[k]?.category))) {
      logs.push(defFriendly ? `【緊急発進】${base.short}から自軍攻撃隊が緊急発進し、至近距離の敵艦隊へ向かった！` : `【白昼砲撃の代償】${base.short}から緊急発進した敵攻撃隊が、至近距離の${fleet.short}へ殺到した！`);
      Object.entries(base.airUnits).forEach(([k, v]) => { if (v > 0 && ['diveBomber', 'torpedoBomber'].includes(global.SolomonAircraft?.AIRCRAFT_TYPES[k]?.category)) logistics?.recordCatalogIntel?.(intelCatalog, fleet.owner, 'aircraft', k, 2, `${base.short}からの緊急発進急降下爆撃を受け機種を確認`); });
      fireCounterAttack(2, 1.0, { kind: 'bomb', penetration: 12, power: 48, fireBonus: 0.15 }, null);
    }

    const battleNotes = [
      mode === 'amphib_prep' ? `水際陣地制圧実施(${base.prepSuppressTurns}h有効)` : '',
      runwayDelta > 0 ? `滑走路は${logistics?.runwayDamageBandLabel?.(base.runwayDamage) || '損傷'}と推定` : '',
      destroyedPlanes > 0 ? `地上機${logistics?.approxAirLossText?.(destroyedPlanes, { observer: fleet.owner, eraYear: battleState?.eraYear, turn, key: base.id, kind: 'claimAir' }) || '数機'}炎上と報告${damagedPlanes + scrappedPlanes + worsenedPlanes > 0 ? '・損傷機もある模様' : ''}` : damagedPlanes + scrappedPlanes + worsenedPlanes > 0 ? '地上機の撃破は確認されず・損傷機もある模様' : '',
      totalCasualties > 0 ? '守備陣地へ砲撃損害確認' : '',
      burnFuel + burnAmmo + burnFood > 0 ? '集積所炎上確認' : '',
      sawCoastalFire ? '沿岸砲台の反撃を確認' : ''
    ].filter(Boolean);
    logistics?.recordBaseIntelSnapshot?.(base, fleet.owner, { turn, intelTurn: global.SolomonConstants.strategicTurnFromHourBase(battleState?.timeBaseHour, turn), eraYear: battleState?.eraYear, reconDoctrine: factions?.[fleet.owner]?.reconDoctrine || null, sigintBonus: factions?.[fleet.owner]?.techBonuses?.sigintBonus || 0, phase, spotterName: `${fleet.short}(艦砲射撃)`, detailLevel: isDay ? 2 : 1, isCombatReport: true, runwayDamageKnown: runwayDelta > 0 ? base.runwayDamage : null, combatReportText: battleNotes.length ? battleNotes.join('・') : '砲撃実施（戦果詳細不明）' });

    const spentAmmo = Math.min(ammoPct, Math.max(18, Math.round(24 * (form.gunMul || 1.0))));
    if (mode === 'amphib_prep') {
      const prepPts = recordSharedLandingPrep(fleet, base, 2, turn);
      if (attFriendly) logs.push(`・上陸準備度が${prepPts}/5になりました（同盟艦隊と共有・${LANDING_PREP_TTL_TURNS}ターン有効、期限後は徐々に低下）。`);
    }
    fleet.ammoPct = Math.max(0, ammoPct - spentAmmo); fleet.portOpDoneTurn = turn; fleet.waypoints = []; fleet.collisionIsland = null;
    logistics?.registerFleetSighting?.(base.owner, fleet, base.short, 5, 25, 'base', turn, phase, false, false, false, intelCatalog, null, { eraYear: battleState?.eraYear, closeVisual: true });
    return { ok: true, logs, runwayDelta, destroyedPlanes, damagedPlanes, totalCasualties, destroyedWeapons, spentAmmo, combatMarker: { lat: base.lat, lon: base.lon, label: mode === 'amphib_prep' ? `${base.short}準備砲撃` : `${base.short}砲撃`, kind: 'bombard' } };
  }

  function executeAmphibiousLanding(fleet, base, phase = 'day', turn = 1, factions = null, intelCatalog = null, battleState = null) {
    if (fleet?.withdrawDest) return { ok: false, reason: `${fleet.short}は帰投指令中のため上陸作戦はできません。` };
    if (!fleet || !base || fleet.owner === base.owner) return { ok: false, reason: '強襲上陸の対象拠点がありません。' };
    if (global.SolomonLogistics?.isAlliedFaction?.(fleet.owner, base.owner)) return { ok: false, reason: `${base.short}は同盟国の拠点のため強襲上陸できません。` };
    if (base.owner !== 'NEUTRAL' && global.SolomonHistorical?.isWarPair && !global.SolomonHistorical.isWarPair(fleet.owner, base.owner, battleState)) return { ok: false, reason: `${base.short}は非交戦国の拠点です。強襲上陸には先に宣戦布告が必要です。` };
    if (base.canLand === false && !base.riverPort) return { ok: false, reason: `${base.short}は内陸拠点のため海上から直接上陸できません（近隣拠点から陸路進撃してください）。` };
    // 河川揚陸・限定版: 遡航区分（全艦）と下流河川港の確保が前提。
    // 状態（拠点一覧）が無い呼び出しでは下流確保を確認できないため不可。
    const riverLanding = Boolean(base.riverPort);
    if (riverLanding) {
      const riverChk = global.SolomonLogistics?.riverLandingCheck?.(battleState, fleet, base);
      if (!riverChk?.ok) return { ok: false, reason: riverChk?.reason || `${base.short}への河川揚陸条件（下流河川港の確保・遡航区分）を確認できません。` };
    }
    if (fleet.portOpDoneTurn === turn) return { ok: false, reason: 'このターンはすでに泊地・砲撃作戦を実施済みです（次ターン再実行可）。' };
    const aliveShips = getAliveShips(fleet);
    if (!aliveShips.length) return { ok: false, reason: '艦隊に稼働艦が存在しません。' };

    const logistics = global.SolomonLogistics;
    const resKeys = ['ammo', 'food', 'water', 'heavyOil', 'diesel', 'avgas', 'crudeOil', 'iron', 'ironOre', 'scrapIron', 'machineTools', 'coal', 'aluminum', 'bauxite', 'cement', 'fuel'];
    const troops = Array.isArray(fleet.troopLoad) ? fleet.troopLoad.filter((u) => (u.manpower || 0) > 0) : [];
    const load = fleet.cargoLoad || null, totalSupply = load ? resKeys.reduce((a, k) => a + (load[k] || 0), 0) : 0;
    // 初期駐屯軍（天津の支那駐屯軍等）は橋頭堡ではない。物資のみの艦隊で占領戦力を迂回できないよう除外する
    const hasFriendlyBeachhead = (base.groundUnits || []).some((u) => u.owner === fleet.owner && !u.marching && u.initialGarrison === false && (u.manpower || 0) > 0);
    if (!troops.length && !hasFriendlyBeachhead) return { ok: false, reason: base.owner === 'NEUTRAL' ? `${fleet.short}に占領用の陸戦隊・設営部隊が積載されていません（物資のみでは占領不可）。` : `${fleet.short}に揚陸部隊が積載されておらず、${base.short}に友軍橋頭堡も確保されていないため強襲上陸できません。` };
    if (!troops.length && totalSupply <= 0) return { ok: false, reason: `${fleet.short}に揚陸可能な部隊・補給物資が積載されていません。` };

    const fact = factions?.[fleet.owner] || null, prepSpec = fact?.amphibPrep || { nightLandingBonus: 1.0 };
    const lift = computeLandingLift(fleet, base, factions, turn);
    const maxLiftMen = lift.maxLiftMen;
    // 揚陸上限0（浜辺処理能力の枯渇等）で部隊を揚陸できない場合は成功扱いにしない。
    // 物資だけが敵拠点備蓄へ入る事故も防ぐ（副作用の前に理由付きで失敗させる）。
    if (troops.length && maxLiftMen <= 0) {
      return { ok: false, code: 'throughput', reason: riverLanding
        ? `${base.short}の河川揚陸受入量が尽きており、このターンは部隊を揚陸できません（次ターン以降に再試行してください）。`
        : `${base.short}の浜辺処理能力が尽きており、このターンは部隊を揚陸できません（次ターン以降に再試行してください）。` };
    }
    const isNeutral = base.owner === 'NEUTRAL';
    const logs = [];
    const viewerSide = battleState?.playerSide || null;
    const attFriendly = isFriendlyToViewer(fleet.owner, viewerSide);
    const defFriendly = isFriendlyToViewer(base.owner, viewerSide);
    const showAttDetail = attFriendly; // 観測者未指定でも敵詳細は出さない（第2段階）

    const unloadBeachSupplies = (capLimit, labelPrefix) => {
      if (!load) return 0;
      let rem = capLimit, moved = 0;
      const landedSup = [];
      resKeys.forEach((k) => {
        if (rem > 0 && load[k] > 0) {
          const take = Math.min(load[k], rem);
          const dstKey = (k === 'fuel' && typeof base.heavyOil === 'number') ? 'heavyOil' : k;
          load[k] -= take; rem -= take; moved += take;
          base[dstKey] = (base[dstKey] || 0) + take;
          landedSup.push(`${logistics?.getResourceLabel?.(dstKey) || dstKey}+${take}`);
        }
      });
      logistics?.syncBaseFuelTotal?.(base);
      if (landedSup.length) logs.push(showAttDetail ? `${labelPrefix}（${landedSup.join('・')}）。` : '・敵上陸部隊が物資を揚陸した模様（内訳は不明）。');
      return moved;
    };
    // 物資の浜辺処理も揚陸能力に比例する（無制限揚陸の防止）
    const supplyUsed = throughputActive(base, turn) ? Math.max(0, base.landingThroughputUsedSupply || 0) : 0;
    const supplyCap = Math.max(0, Math.round(lift.beachCapTotal * 0.30) + 60 - supplyUsed);

    const defSpec = (!isNeutral && logistics?.summarizeBaseDefense)
      ? logistics.summarizeBaseDefense(base, factions?.[base.owner])
      : { coastalDefense: 0, bunkerBonus: 0, mineThreat: 0, isSuppressed: false };
    const isNight = phase === 'night', nightMul = isNight ? (1 / (prepSpec.nightLandingBonus || 1.0)) : 1.0;

    if (isNeutral) {
      logs.push(showAttDetail ? `【無血上陸】${fleet.name}が未占領の${base.name}へ接岸し、揚陸作業を開始した（1回揚陸上限${maxLiftMen}名・${riverLanding ? `河川揚陸受入量 ${lift.beachCap}名/ターン` : `浜辺処理能力 約${lift.beachCap}名`}）！` : `【無血上陸】敵艦隊が未占領の${base.name}へ接岸し、揚陸作業を開始した模様。`);
    } else {
      if (showAttDetail) logs.push(riverLanding
        ? `・上陸準備度${lift.prepPoints}/5、河川揚陸受入量 約${lift.beachCap}名/ターン。狭い河岸では機雷・沿岸砲の水際損害が通常上陸より重くなります。`
        : `・上陸準備度${lift.prepPoints}/5、浜辺処理能力 約${lift.beachCap}名。準備不足では水際損害と揚陸遅延が増えます。`);
      const craftDetail = [lift.totalCraft > 0 ? `上陸用舟艇計${lift.totalCraft}隻稼働` : '', lift.transportShips > 0 ? `輸送・特殊船${lift.transportShips}隻` : '', `1回揚陸上限${maxLiftMen}名`, lift.hasAssaultShip ? '特殊船ウェルドック高速揚陸' : ''].filter(Boolean).join('／');
      logs.push(showAttDetail
        ? `【${riverLanding ? '河川揚陸作戦' : '強襲上陸作戦'}・${base.name}】${fleet.name}（${craftDetail}）が${isNight ? '闇夜に紛れて' : '白昼強行にて'}水際へ突入を開始した！`
        : `【${riverLanding ? '河川揚陸' : '強襲上陸'}・${base.name}】敵艦隊が${isNight ? '闇夜に紛れて' : '白昼に'}${base.short}の水際へ突入を開始した！`);
      if (defSpec.isSuppressed) logs.push(defFriendly ? '・事前の準備砲撃により、自軍水際陣地は制圧状態にある（反撃火力が大幅に低下中）。' : '・事前準備砲撃により、敵水際陣地は制圧状態にある模様（反撃火力が大幅に低下中）！');
      else if ((defSpec.coastalDefense || 0) > 60) logs.push(defFriendly ? '・自軍水際陣地・沿岸砲台が健在で、水際迎撃を行っている。' : '・【警戒】敵水際陣地・沿岸砲台が健在のため、激しい水際迎撃が予想されます！');
      if (showAttDetail && lift.transportShips === 0 && (defSpec.coastalDefense || 0) > 40) logs.push('・【警告】輸送船・上陸用舟艇が不足した即席上陸です。守備の固い拠点では水際で撃退される恐れがあります。');
    }

    if (!isNeutral && lift.escortGunPower > 0 && (fleet.ammoPct ?? 100) >= 10) {
      fleet.ammoPct = Math.max(0, (fleet.ammoPct ?? 100) - Math.min(12, Math.max(3, Math.round(lift.escortGunPower / 18))));
      logs.push(defFriendly && !showAttDetail ? '・敵随伴護衛艦艇が接岸援護射撃を実施している。' : '・随伴護衛艦艇が接岸援護射撃を実施した（敵水際火点を牽制）。');
    }

    // 河川は航路が狭く機雷原を迂回できないため、触雷確率と威力を上げる
    // （馬当・田家鎮型の閉塞線。2026-12-23 河川港第3段階3c）
    const mineProb = riverLanding ? Math.min(0.75, (defSpec.mineThreat || 0) * 1.5) : Math.min(0.60, defSpec.mineThreat || 0);
    if (!isNeutral && (defSpec.mineThreat || 0) > 0 && rngRandom() < mineProb) {
      const victimShip = pickWeightedShip(aliveShips, (r) => ['TP', 'APD', 'PB', 'LSV'].includes(r) ? 5 : 2);
      if (victimShip) { logs.push(showAttDetail ? `・上陸船団の${victimShip.name}が${base.short}${riverLanding ? 'の河川機雷原' : '沖の機雷'}に触雷した！` : `・敵上陸船団の1隻が${base.short}${riverLanding ? 'の河川機雷原' : '沖の機雷'}に触雷した模様。`); applyHitToShip(victimShip, { kind: 'torpedo', category: 'mine', penetration: 18, power: riverLanding ? 52 : 44, reportFriendly: attFriendly }).forEach((m) => logs.push(m)); }
    }

    // 水際防御は飽和曲線で評価する。守備兵力・沿岸砲が増えるほど損害は増えるが、
    // 準備砲撃・護衛射撃・夜間・特殊船で実効防御を下げれば大規模上陸は可能になる。
    // 河川揚陸は両岸から射撃を受け逃げ場が無いため実効防御を1.5倍で数える。
    const rawDefense = isNeutral ? 0 : Math.max(0,
      ((defSpec.coastalDefense || 0) * (1 + (defSpec.bunkerBonus || 0) * 0.7) - lift.escortGunPower * 0.55)
      * nightMul * (lift.hasAssaultShip ? 0.85 : 1.0) * lift.defenseMul * (riverLanding ? 1.5 : 1.0));
    const effectiveDefense = 190 * rawDefense / (rawDefense + 190);
    let lostCraft = 0;
    if (effectiveDefense > 8 && lift.totalCraft > 0) {
      const craftLossRate = Math.min(riverLanding ? 0.55 : 0.45, 0.42 * effectiveDefense / (effectiveDefense + 160) * (isNight ? 0.72 : 1.12) * (riverLanding ? 1.25 : 1.0));
      for (let i = 0; i < lift.totalCraft; i++) if (rngRandom() < craftLossRate) lostCraft++;
      if (lostCraft > 0) {
        let remDestroy = lostCraft;
        // 部隊保有の舟艇（大発・特大発・LCVP・LVT等すべて）から先に損耗する
        troops.forEach((u) => {
          Object.keys(lift.troopCraftByKey).forEach((wk) => {
            if (remDestroy > 0 && u.equipment?.[wk]) {
              const d = Math.min(u.equipment[wk], remDestroy);
              u.equipment[wk] -= d; remDestroy -= d;
            }
          });
        });
        aliveShips.forEach((sh) => { if (remDestroy > 0) { const cap = getShipEffectiveStats(sh, fact).landingCraftCap || 0; if (cap > 0) { const d = Math.min(cap, remDestroy); sh.landingCraftLost = (sh.landingCraftLost || 0) + d; remDestroy -= d; } } });
        logs.push(showAttDetail ? `・敵トーチカ・機関銃の十字砲火により、上陸用舟艇${lostCraft}隻が炎上・撃破された！` : '・自軍トーチカ・機関銃の十字砲火により、敵上陸用舟艇数隻が炎上・撃破された模様。');
      }
    }

    const waterCasRate = isNeutral ? 0
      : Math.min(riverLanding ? 0.48 : 0.38, (riverLanding ? 0.46 : 0.36) * effectiveDefense / (effectiveDefense + 170) * (isNight ? 0.75 : 1.12));
    const orgDrop = Math.min(45, Math.round(waterCasRate * 90 + (isNeutral ? 0 : (5 - lift.prepPoints) * 2)));
    let remainingLift = maxLiftMen, totalLandedMen = 0, totalWaterCas = 0, waveSeq = 0;
    const landedUnitNames = [], remainingTroops = [], landedUnits = [];
    if (!base.groundUnits) base.groundUnits = [];

    troops.forEach((u) => {
      if (remainingLift <= 0 || (u.manpower || 0) <= 0) { if ((u.manpower || 0) > 0) remainingTroops.push(u); return; }
      const boardingMen = Math.min(u.manpower, remainingLift); remainingLift -= boardingMen;
      const cas = waterCasRate > 0.01 ? Math.min(boardingMen - 1, Math.max(0, Math.round(boardingMen * waterCasRate * (0.75 + rngRandom() * 0.5)))) : 0;
      const survivedMen = Math.max(1, boardingMen - cas); totalWaterCas += cas; totalLandedMen += survivedMen;

      if (boardingMen >= u.manpower) {
        u.supplyDays = 3 + lift.prepPoints;
        u.manpower = survivedMen;
        u.orgPct = Math.max(30, (u.orgPct ?? 100) - orgDrop);
        base.groundUnits.push(u); landedUnits.push(u);
        landedUnitNames.push(`${u.name}(${survivedMen}名)`);
      } else {
        const totalBefore = u.manpower;
        u.manpower -= boardingMen; remainingTroops.push(u);
        const splitEq = {};
        Object.entries(u.equipment || {}).forEach(([wk, cnt]) => { const mc = Math.floor(cnt * (boardingMen / totalBefore)); if (mc > 0) { splitEq[wk] = mc; u.equipment[wk] -= mc; } });
        waveSeq++;
        let waveId = `${u.id}_ech_${turn}_${waveSeq}`;
        while (base.groundUnits.some((x) => x.id === waveId)) { waveSeq++; waveId = `${u.id}_ech_${turn}_${waveSeq}`; }
        const waveUnit = {
          id: waveId, name: `${u.name}(先遣波)`, owner: u.owner, category: u.category,
          manpower: survivedMen, orgPct: Math.max(30, (u.orgPct ?? 100) - orgDrop),
          equipment: splitEq, supplyDays: 3 + lift.prepPoints
        };
        base.groundUnits.push(waveUnit); landedUnits.push(waveUnit);
        landedUnitNames.push(`${u.name}先遣波(${survivedMen}名)`);
      }
    });
    fleet.troopLoad = remainingTroops.length ? remainingTroops : null;
    // 浜辺処理の使用量を拠点へ記録（同ターンの他艦隊と共有）
    const boardedMen = maxLiftMen - remainingLift;
    if (!throughputActive(base, turn)) { base.landingThroughputUsedTurn = turn; base.landingThroughputUsedMen = 0; base.landingThroughputUsedSupply = 0; delete base.landingThroughputWindowEndTurn; } else base.landingThroughputUsedTurn = turn;
    base.landingThroughputUsedMen = (base.landingThroughputUsedMen || 0) + boardedMen;
    const remainingMen = remainingTroops.reduce((a, u) => a + (u.manpower || 0), 0);
    if (remainingMen > 0 && showAttDetail) logs.push(`・揚陸上限のため${remainingMen}名が船上に残留している（次ターン以降に波状揚陸可能）。`);

    if (totalWaterCas > 0) logs.push(showAttDetail ? `・水際突破時の敵砲火により、揚陸部隊に計${totalWaterCas}名の水際死傷者が出た！` : `・自軍の水際砲火により、敵揚陸部隊に${logistics?.approxMenText?.(totalWaterCas, { observer: base.owner, eraYear: battleState?.eraYear, turn, key: base.id, kind: 'claimMen' }) || '多数'}の死傷者が出たと推定。`);
    if (landedUnitNames.length > 0) logs.push(showAttDetail
      ? (isNeutral ? `・${landedUnitNames.join('・')}が${base.short}へ上陸を完了した。` : `【橋頭堡確保】${landedUnitNames.join('・')}が${base.short}の${riverLanding ? '河岸' : '海岸'}へ強行上陸に成功した！`)
      : `【橋頭堡】敵上陸部隊（${logistics?.approxMenText?.(totalLandedMen, { observer: base.owner, eraYear: battleState?.eraYear, turn, key: base.id, kind: 'claimMen' }) || '規模不明'}と推定）が${base.short}の${riverLanding ? '河岸' : '海岸'}に橋頭堡を確保した模様。`);

    // 物資揚陸は実際に上陸した部隊か既存の友軍橋頭堡がある場合のみ（失敗時に敵備蓄へ入れない）
    if (load && totalSupply > 0 && (landedUnits.length > 0 || hasFriendlyBeachhead)) {
      const movedSup = unloadBeachSupplies(supplyCap, isNeutral ? '・物資揚陸' : '・橋頭堡へ初期作戦物資を揚陸');
      base.landingThroughputUsedSupply = (base.landingThroughputUsedSupply || 0) + movedSup;
    }

    // 占領には歩兵・機甲などの占領戦力が一定数必要（砲兵・後方部隊のみでは不可）
    const screenMenOf = (list) => list.reduce((a, u) => {
      const prof = global.SolomonGround?.getUnitBranchProfile?.(u);
      const isScreen = prof ? prof.isScreenBranch : !['artillery', 'coastalArtillery', 'antiAir', 'logistics'].includes(u.category);
      return a + (isScreen ? (u.manpower || 0) : 0);
    }, 0);
    const friendlyAtBase = (base.groundUnits || []).filter((u) => prepSideMatches(u.owner, fleet.owner) && !u.marching && (u.manpower || 0) > 0);
    const occupationMen = screenMenOf(friendlyAtBase);
    base.knownBy = { ...(base.knownBy || {}), [fleet.owner]: true };
    const defenders = isNeutral ? [] : (base.groundUnits || []).filter((u) => prepSideMatches(u.owner, base.owner) && !u.marching && (u.manpower || 0) > 0);
    let captured = false;
    if (!defenders.length) {
      if (occupationMen >= 250) {
        logs.push(isNeutral
          ? `・${base.short}は無抵抗のまま制圧され、拠点占領が完了した。`
          : defFriendly ? `・${base.short}には組織的な自軍守備隊が存在せず、敵上陸部隊が直ちに拠点を制圧した。` : `・${base.short}には組織的な敵守備隊が存在せず、上陸部隊が直ちに拠点を制圧した！`);
        logistics?.captureBase?.(base, fleet.owner, battleState, logs);
        captured = base.owner === fleet.owner;
      } else {
        base.groundBattle = {
          active: true, attackerSide: fleet.owner, defenderSide: base.owner,
          attPct: 100, defPct: 0,
          awaitingOccupation: true, breakthrough: 0, phase: 'stalemate', phaseLabel: '占領部隊不足',
          battleTerrain: global.SolomonGround?.getBattleTerrain?.(base)?.key || base.battleTerrain || 'plain'
        };
        logs.push(showAttDetail ? `【占領部隊不足】${base.short}に上陸したが、占領戦力（歩兵・機甲）が250名未満のため拠点占領は完了していない。増援の揚陸が必要です。` : `・敵上陸部隊は${base.short}の占領を完了できていない模様。`);
      }
    } else {
      const defMen = defenders.reduce((a, u) => a + u.manpower, 0);
      const attMen = friendlyAtBase.reduce((a, u) => a + (u.manpower || 0), 0);
      const prevBattle = base.groundBattle;
      const sameAttacker = prevBattle?.attackerSide && prepSideMatches(prevBattle.attackerSide, fleet.owner);
      const attPct0 = Math.max(10, Math.min(90, Math.round((attMen / Math.max(1, attMen + defMen)) * 100)));
      base.groundBattle = {
        active: true, attackerSide: fleet.owner, defenderSide: base.owner,
        attPct: attPct0,
        defPct: 100 - attPct0,
        breakthrough: sameAttacker ? (prevBattle.breakthrough || 0) : 0,
        phase: sameAttacker ? prevBattle.phase : 'stalemate',
        phaseLabel: sameAttacker ? prevBattle.phaseLabel : '膠着',
        battleTerrain: global.SolomonGround?.getBattleTerrain?.(base)?.key || base.battleTerrain || 'plain'
      };
      logs.push(defFriendly && !showAttDetail ? `・${base.short}の自軍守備隊（${defMen.toLocaleString()}名）と敵上陸部隊との間で、拠点内の地上戦が始まった。` : `・${base.short}の敵守備隊（${logistics?.approxMenText?.(defMen, { observer: fleet.owner, eraYear: battleState?.eraYear, turn, key: base.id, kind: 'claimMen' }) || '規模不明'}と推定）との間で、拠点内の地上戦に突入した！`);
    }

    if (!isNeutral) consumeLandingPrep(fleet, base, turn);
    fleet.portOpDoneTurn = turn; fleet.waypoints = []; fleet.collisionIsland = null;
    if (factions?.[fleet.owner]) factions[fleet.owner].doctrinePoints = (factions[fleet.owner].doctrinePoints || 0) + 14;
    if (!isNeutral) {
      logistics?.registerFleetSighting?.(base.owner, fleet, base.short, 2, 25, 'base', turn, phase, false, false, false, intelCatalog, null, { eraYear: battleState?.eraYear, closeVisual: true });
      logistics?.recordBaseIntelSnapshot?.(base, fleet.owner, { turn, intelTurn: global.SolomonConstants.strategicTurnFromHourBase(battleState?.timeBaseHour, turn), eraYear: battleState?.eraYear, reconDoctrine: factions?.[fleet.owner]?.reconDoctrine || null, sigintBonus: factions?.[fleet.owner]?.techBonuses?.sigintBonus || 0, phase, spotterName: `${fleet.short}(${riverLanding ? '河川揚陸' : '強襲上陸'})`, detailLevel: 2, isCombatReport: true, combatReportText: `${riverLanding ? '河川揚陸' : '強襲上陸'}実施（${landedUnitNames.join('・') || '物資揚陸'}／橋頭堡確保）` });
    }
    return {
      ok: true, logs, totalLandedMen, totalWaterCas, lostCraft, captured,
      maxLiftMen, beachCap: lift.beachCap, prepPoints: lift.prepPoints, remainingMen,
      transportShips: lift.transportShips, totalCraft: lift.totalCraft, riverLanding, riverCapMen: lift.riverCapMen || 0, waterCasRate,
      combatMarker: isNeutral ? null : { lat: base.lat, lon: base.lon, label: `${riverLanding ? '河川揚陸' : '強襲上陸'}:${base.short}`, kind: 'amphib' }
    };
  }


  // 甲標的発進: 母潜（midgetCap>0）の搭載艇で敵泊地を奇襲（1隻につき搭載数まで消費）
  // 再搭載は友軍港湾Lv3以上で replenishMidgets により資材を消費して行う（無償補充なし）。
  const midgetDistanceNm = (a, b) => {
    const logi = global.SolomonLogistics;
    if (logi?.calcNauticalMiles) return logi.calcNauticalMiles(a.lat, a.lon, b.lat, b.lon);
    const rad = Math.PI / 180, dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
    return 3440.065 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
  };
  function launchMidgetStrike(fleet, targetBase, state = null) {
    if (!fleet || !targetBase) return { ok: false, reason: '対象がありません。' };
    if (!fleet.owner) return { ok: false, reason: '母潜艦隊の所属が不明です。' };
    if (targetBase.owner && (targetBase.owner === fleet.owner || global.SolomonLogistics?.isAlliedFaction?.(targetBase.owner, fleet.owner))) {
      return { ok: false, reason: '自軍・同盟軍の拠点へは甲標的を発進できません。' };
    }
    if (state?.factions) {
      const fState = state.factions[fleet.owner];
      if (!(fState?.unlockedTechs || []).includes('jp_midget_sub')) return { ok: false, reason: '特殊潜航艇（甲標的）が未開発です。' };
      const atWar = Boolean(global.SolomonHistorical?.isWarPair?.(fleet.owner, targetBase.owner, state));
      if (targetBase.owner && targetBase.owner !== 'NEUTRAL' && !atWar) return { ok: false, reason: '非交戦国の拠点へは発進できません（先に宣戦布告が必要です）。' };
    } else if (!state?.hostileConfirmed) {
      return { ok: false, reason: '交戦状態・技術開発の確認情報がないため発進できません。' };
    }
    if (typeof fleet.lat === 'number' && typeof targetBase.lat === 'number') {
      const dist = midgetDistanceNm(fleet, targetBase);
      if (dist > 60) return { ok: false, reason: `目標泊地まで${Math.round(dist)}nmあり、甲標的の発進可能距離（60nm以内）を超えています。` };
    }
    const mother = (fleet.ships || []).find((sh) => !sh.sunk && (SHIP_CLASSES[sh.classKey]?.midgetCap || 0) > 0 && (ensureShipState(sh).midgetCount || 0) > 0);
    if (!mother) return { ok: false, reason: '甲標的を搭載した母潜がいません（搭載艇は消費済みか未搭載。再搭載は友軍港湾Lv3以上で資材消費）。' };
    mother.midgetCount -= 1;
    const hit = rngRandom() < 0.55;
    const logs = [`【甲標的発進】${mother.name}から特殊潜航艇が${targetBase.name}泊地へ隠密侵入。`];
    if (hit) {
      targetBase.ammo = Math.max(0, (targetBase.ammo || 0) - 60);
      targetBase.fuel = Math.max(0, (targetBase.fuel || 0) - 60);
      logs.push(`・甲標的の魚雷が泊地施設・係留船舶に命中し、${targetBase.short}の弾薬・燃料備蓄に被害。`);
    } else logs.push('・甲標的は防潜網・哨戒艇に阻まれ、戦果なく自沈。');
    return { ok: true, hit, logs };
  }
  function replenishMidgets(fleet, base, state = null) {
    if (!fleet || !base) return { ok: false, reason: '艦隊または港湾がありません。' };
    if (base.owner !== fleet.owner && !global.SolomonLogistics?.isAlliedFaction?.(base.owner, fleet.owner)) return { ok: false, reason: '自軍・同盟軍の港湾でのみ再搭載できます。' };
    if ((base.portLv || 0) < 3) return { ok: false, reason: '甲標的の再搭載には港湾Lv3以上が必要です。' };
    if (state?.factions && !(state.factions[fleet.owner]?.unlockedTechs || []).includes('jp_midget_sub')) return { ok: false, reason: '特殊潜航艇（甲標的）が未開発です。' };
    const mothers = (fleet.ships || []).filter((sh) => !sh.sunk && (SHIP_CLASSES[sh.classKey]?.midgetCap || 0) > 0);
    const need = mothers.reduce((a, sh) => a + Math.max(0, (SHIP_CLASSES[sh.classKey].midgetCap || 0) - (ensureShipState(sh).midgetCount || 0)), 0);
    if (!need) return { ok: false, reason: '再搭載が必要な母潜がいません。' };
    const cost = { iron: need * 45, aluminum: need * 25, ammo: need * 30 };
    if ((base.iron || 0) < cost.iron || (base.aluminum || 0) < cost.aluminum || (base.ammo || 0) < cost.ammo) {
      return { ok: false, reason: `${base.short}の資材が不足しています（必要: 鉄鋼${cost.iron}・アルミ${cost.aluminum}・弾薬${cost.ammo}）。` };
    }
    base.iron -= cost.iron; base.aluminum -= cost.aluminum; base.ammo -= cost.ammo;
    mothers.forEach((sh) => { sh.midgetCount = SHIP_CLASSES[sh.classKey].midgetCap || 0; });
    return { ok: true, replenished: need, cost, summary: `【甲標的再搭載】${base.short}で特殊潜航艇${need}隻を再搭載（鉄鋼-${cost.iron}・アルミ-${cost.aluminum}・弾薬-${cost.ammo}）。` };
  }

  global.SolomonShips = {
    FLEET_SIZE_RULES, SHIP_ROLE_DEFS, isCarrierRole, FLEET_FORMATIONS, getFormationSpec, PART_TYPES, SHIP_CLASSES, REFIT_PRESETS, INITIAL_FLEET_DEFS,
    mkClass, mkBuild, deriveShipVariantFrom, registerShipClasses, AUX_LABELS, REQUISITIONED_TRANSPORT_DEFS, EXTRA_REQUISITION_DEFS,
    getShipAppliedMods, getRefitAaDelta, getAaRefitDeltaTotal, getRefitAswDelta, getRefitEffectText, getRefitRoleFactor, getRefitPrerequisites, REFIT_PREREQUISITES_BY_CLASS, REFIT_ROLE_FACTOR, createShipParts, ensureShipState, ensureSubmarineState, setSubmarineDepth, applyConvoyCargoLoss,
    vtCapableKeys: [...VT_CAPABLE_CLASSES], isVtEffective,
    splitFleet, mergeFleets,
    getShipEffectiveStats, shipAirCap, setEraYear, radarFromYear, radarActiveInEra, radarCategoryOf, aswEraFactor, aswValueInYear,
    radarNeverKeys: [...RADAR_NEVER],
    applyHitToShip, processShipTurnDamage, summarizeFleetShips, summarizeFleetSensorStats, recordShipDamage, resolveSubmarineAttack, resolveAswCounterAttack, resolveSurfaceBattle, bombardBase, executeAmphibiousLanding, computeLandingLift, getLandingPrepPoints, recordSharedLandingPrep, launchMidgetStrike, replenishMidgets
  };
})(window);