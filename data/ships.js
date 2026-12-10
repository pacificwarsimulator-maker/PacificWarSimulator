(function(global) {
  const FLEET_SIZE_RULES = { defaultMaxShips: 20, absoluteMaxShips: 25, eraLimits: { 1935: 12, 1939: 16, 1942: 20, 1945: 25 } };

  const SHIP_ROLE_DEFS = {
    CV:  { name: '航空母艦', short: '空母', catalogGroup: 'CV', canOperateSeaplanes: false, canCounterFlood: true },
    BB:  { name: '戦艦', short: '戦艦', catalogGroup: 'BB', canOperateSeaplanes: true, canCounterFlood: true },
    CA:  { name: '重巡洋艦', short: '重巡', catalogGroup: 'CA', canOperateSeaplanes: true, canCounterFlood: true },
    CL:  { name: '軽巡洋艦', short: '軽巡', catalogGroup: 'CL', canOperateSeaplanes: true, canCounterFlood: true },
    DD:  { name: '駆逐艦', short: '駆逐', catalogGroup: 'DD', canOperateSeaplanes: false, canCounterFlood: false },
    CS:  { name: '水上機母艦', short: '水母', catalogGroup: 'AUX', canOperateSeaplanes: true, canCounterFlood: true },
    AV:  { name: '飛行艇母艦', short: '飛母', catalogGroup: 'AUX', canOperateSeaplanes: true, canSupportFlyingBoats: true, canCounterFlood: true },
    AS:  { name: '潜水母艦', short: '潜母', catalogGroup: 'AUX', canOperateSeaplanes: false, canResupplySubs: true, canCounterFlood: true },
    AR:  { name: '工作艦', short: '工作艦', catalogGroup: 'AUX', canOperateSeaplanes: false, canCounterFlood: true },
    AO:  { name: '給油艦', short: '給油艦', catalogGroup: 'AUX', canOperateSeaplanes: false, canCounterFlood: false },
    APD: { name: '高速輸送艦', short: '高速輸送', catalogGroup: 'AUX', canOperateSeaplanes: false, canCounterFlood: false },
    PB:  { name: '哨戒艇', short: '哨戒艇', catalogGroup: 'AUX', canOperateSeaplanes: false, canCounterFlood: false },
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
    const base = FLEET_FORMATIONS[key] || FLEET_FORMATIONS.double_column;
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
    hull: { label: '船体・耐圧殻', zone: 'lower', fragility: 1.05 }, propulsion: { label: '推進・潜舵', zone: 'lower', fragility: 1.25 }
  };

  const RAW_LAYOUTS = {
    bb: 'mg1:1番主砲:mainGun:fore:center:28|mg2:2番主砲:mainGun:fore:center:28|brg:艦橋:bridge:fore:center:22|sec_p:左舷副砲・高角砲:secGun:mid:port:10|sec_s:右舷副砲・高角砲:secGun:mid:starboard:10|mg3:3番主砲:mainGun:aft:center:28|mg4:4番主砲:mainGun:aft:center:28|mag_f:前部弾薬庫:magazine:fore:center:30|hull_fp:前部左舷船体:hull:fore:port:12|hull_fs:前部右舷船体:hull:fore:starboard:12|eng1:第1機関室:engine:mid:port:30|eng2:第2機関室:engine:mid:starboard:30|gen1:第1発電機:generator:mid:port:25|gen2:第2発電機:generator:mid:starboard:25|mag_a:後部弾薬庫:magazine:aft:center:30|hull_ap:後部左舷船体:hull:aft:port:12|hull_as:後部右舷船体:hull:aft:starboard:12|prop:スクリュー・舵:propulsion:aft:center:14',
    cv: 'hng_f:前部甲板/格納:hangar:fore:center:6|brg:艦橋:bridge:fore:starboard:6|sec_fp:前部左舷高角砲:secGun:fore:port:4|sec_fs:前部右舷高角砲:secGun:fore:starboard:4|hng_a:後部甲板/格納:hangar:aft:center:6|sec_ap:後部左舷高角砲:secGun:aft:port:4|sec_as:後部右舷高角砲:secGun:aft:starboard:4|mag_f:前部弾薬庫:magazine:fore:center:15|hull_fp:前部左舷船体:hull:fore:port:5|hull_fs:前部右舷船体:hull:fore:starboard:5|eng1:第1機関室:engine:mid:port:12|eng2:第2機関室:engine:mid:starboard:12|gen1:第1発電機:generator:mid:port:10|gen2:第2発電機:generator:mid:starboard:10|mag_a:後部弾薬庫:magazine:aft:center:15|hull_ap:後部左舷船体:hull:aft:port:5|hull_as:後部右舷船体:hull:aft:starboard:5|prop:スクリュー・舵:propulsion:aft:center:6',
    cvl: 'hng_f:前部甲板/格納:hangar:fore:center:4|brg:艦橋:bridge:fore:starboard:4|sec_p:左舷高角砲群:secGun:mid:port:3|sec_s:右舷高角砲群:secGun:mid:starboard:3|hng_a:後部甲板/格納:hangar:aft:center:4|mag_f:弾薬庫:magazine:fore:center:10|hull_p:左舷船体:hull:mid:port:4|hull_s:右舷船体:hull:mid:starboard:4|eng1:第1機関室:engine:mid:port:8|eng2:第2機関室:engine:mid:starboard:8|gen1:発電機:generator:mid:center:7|prop:スクリュー・舵:propulsion:aft:center:5',
    ca: 'mg1:1・2番主砲群:mainGun:fore:center:6|mg2:3番主砲塔:mainGun:fore:center:6|brg:艦橋:bridge:fore:center:6|sec_p:左舷高角砲・機銃:secGun:mid:port:4|sec_s:右舷高角砲・機銃:secGun:mid:starboard:4|torp:魚雷発射管:torpedo:mid:center:3|mg3:後部主砲群:mainGun:aft:center:6|mag_f:前部弾薬庫:magazine:fore:center:13|hull_p:左舷船体:hull:mid:port:5|hull_s:右舷船体:hull:mid:starboard:5|eng1:第1機関室:engine:mid:port:12|eng2:第2機関室:engine:mid:starboard:12|gen1:第1発電機:generator:mid:port:10|gen2:第2発電機:generator:mid:starboard:10|mag_a:後部弾薬庫:magazine:aft:center:13|prop:スクリュー・舵:propulsion:aft:center:5',
    ca_tone: 'mg1:1・2番主砲群:mainGun:fore:center:6|mg2:3・4番主砲群:mainGun:fore:center:6|brg:艦橋:bridge:fore:center:6|sec_p:左舷高角砲・機銃:secGun:mid:port:4|sec_s:右舷高角砲・機銃:secGun:mid:starboard:4|torp:魚雷発射管:torpedo:mid:center:3|hng_a:水上機作業甲板:hangar:aft:center:3|mag_f:前部弾薬庫:magazine:fore:center:13|hull_p:左舷船体:hull:mid:port:5|hull_s:右舷船体:hull:mid:starboard:5|eng1:第1機関室:engine:mid:port:12|eng2:第2機関室:engine:mid:starboard:12|gen1:第1発電機:generator:mid:port:10|gen2:第2発電機:generator:mid:starboard:10|prop:スクリュー・舵:propulsion:aft:center:5',
    cl: 'mg1:前部主砲:mainGun:fore:center:3|brg:艦橋:bridge:fore:center:3|sec_p:左舷高角砲・機銃:secGun:mid:port:2|sec_s:右舷高角砲・機銃:secGun:mid:starboard:2|torp1:前部魚雷発射管:torpedo:mid:port:2|torp2:後部魚雷発射管:torpedo:mid:starboard:2|mg2:後部主砲:mainGun:aft:center:3|mag_f:弾薬庫:magazine:fore:center:6|eng1:機関室:engine:mid:center:6|gen1:発電機:generator:mid:center:5|hull_p:左舷船体:hull:mid:port:3|hull_s:右舷船体:hull:mid:starboard:3|prop:スクリュー・舵:propulsion:aft:center:3',
    cl_aa: 'mg1:前部両用砲群:mainGun:fore:center:4|brg:艦橋:bridge:fore:center:4|sec_p:左舷対空機銃群:secGun:mid:port:3|sec_s:右舷対空機銃群:secGun:mid:starboard:3|torp1:左舷魚雷発射管:torpedo:mid:port:2|torp2:右舷魚雷発射管:torpedo:mid:starboard:2|mg2:後部両用砲群:mainGun:aft:center:4|mag_f:弾薬庫:magazine:fore:center:7|eng1:機関室:engine:mid:center:7|gen1:発電機:generator:mid:center:6|hull_p:左舷船体:hull:mid:port:3|hull_s:右舷船体:hull:mid:starboard:3|prop:スクリュー・舵:propulsion:aft:center:3',
    dd: 'mg1:前部主砲:mainGun:fore:center:1|brg:艦橋:bridge:fore:center:1|sec_f:前部対空機銃:secGun:fore:center:1|sec_a:後部対空機銃:secGun:aft:center:1|torp1:1番魚雷発射管:torpedo:mid:center:1|torp2:2番魚雷発射管:torpedo:mid:center:1|mg2:後部主砲:mainGun:aft:center:1|mag_f:弾薬庫:magazine:fore:center:2|eng1:機関室:engine:mid:center:2|gen1:発電機:generator:mid:center:2|hull_p:左舷船体:hull:mid:port:1|hull_s:右舷船体:hull:mid:starboard:1|prop:スクリュー・舵:propulsion:aft:center:1',
    pb: 'mg1:1番12cm砲:mainGun:fore:center:1|brg:艦橋:bridge:fore:center:1|sec_m:25mm対空機銃:secGun:mid:center:1|mg2:2番12cm砲:mainGun:aft:center:1|mag_f:弾薬・爆雷庫:magazine:fore:center:2|eng1:機関室:engine:mid:center:2|gen1:発電機:generator:mid:center:1|hull_p:左舷船体:hull:mid:port:1|hull_s:右舷船体:hull:mid:starboard:1|hull_a:大発・揚陸区画:hull:aft:center:1|prop:スクリュー・舵:propulsion:aft:center:1',
    aux: 'brg:艦橋:bridge:fore:center:1|sec_m:自衛火器:secGun:mid:center:1|hull_p:左舷船倉:hull:mid:port:1|eng1:機関室:engine:mid:center:2|gen1:発電機:generator:mid:center:1|hull_s:右舷船倉:hull:mid:starboard:1|prop:スクリュー・舵:propulsion:aft:center:1',
    ss: 'torp:艦首魚雷発射管:torpedo:fore:center:2|brg:司令塔・潜望鏡:bridge:mid:center:3|mg1:甲板砲・機銃:mainGun:aft:center:1|mag_f:前部魚雷庫:magazine:fore:center:2|gen1:主蓄電池室:generator:mid:center:2|hull_p:耐圧船殻・バラスト:hull:mid:center:3|eng1:ディーゼル・電動機:engine:aft:center:2|prop:推進器・潜舵:propulsion:aft:center:1',
    ss_midget: 'torp:艦首魚雷/爆雷:torpedo:fore:center:1|brg:小型司令塔:bridge:mid:center:1|gen1:蓄電池区画:generator:mid:center:1|hull_p:小型耐圧殻:hull:mid:center:1|prop:電動推進・潜舵:propulsion:aft:center:1'
  };
  [['cv_us', 'cv'], ['bb_us', 'bb'], ['ca_mogami', 'ca'], ['ca_furutaka', 'ca'], ['ca_us', 'ca'], ['ca_us_4t', 'ca'], ['cl_sendai', 'cl'], ['cl_yubari', 'dd'], ['dd_us', 'dd'], ['dd_us_1f', 'dd']].forEach(([a, b]) => { RAW_LAYOUTS[a] = RAW_LAYOUTS[b]; });

  const LAYOUT_TEMPLATES = Object.fromEntries(
    Object.entries(RAW_LAYOUTS).map(([k, str]) => [k, str.split('|').map((row) => { const [id, label, type, pos, side, armor] = row.split(':'); return [id, label, type, pos, side, Number(armor)]; })])
  );

  const mkClass = (owner, name, role, layout, [ecoKt, cruiseKt, maxKt], [aa, asw, cargo, landingCraftCap], [buoyancy, torpedoDefense, airCap], [surfaceRadarNm, airRadarNm], [gunPower, gunPen, torpPower], refitOptions, note, armament, weaponLabels, extra = {}) => ({
    owner, name, role, layout, ecoKt, cruiseKt, maxKt, aa, asw, cargo, landingCraftCap, buoyancy, torpedoDefense, airCap, surfaceRadarNm, airRadarNm, gunPower, gunPen, torpPower, refitOptions, note, armament, weaponLabels, ...extra
  });

  // 造船工廠建造スペック定義ヘルパー: [minYear, buildDays, [fuel, ammo, cement], defaultPrefix, reqTech?]
  const mkBuild = (minYear, buildDays, cost, prefix, reqTech = null) => ({ minYear, buildDays, cost, prefix, ...(reqTech ? { reqTech } : {}) });

  const BASE_JP_CA = mkClass('JP', '', 'CA', 'ca', [16, 22, 31], [14, 2, 0, 0], [84, 2, 3], [0, 0], [44, 16, 62], ['aa_1944'], '',
    { main: '20.3cm連装砲×5基(10門)', aaGun: '12.7cm連装高角砲×4基(8門)', mg: '25mm連装機銃×4基(8挺)', torp: '61cm四連装魚雷×4基(16門)', depthCharge: 'なし' },
    { mg1: '1・2番20.3cm連装砲', mg2: '3番20.3cm連装砲', mg3: '後部20.3cm連装砲', sec_p: '12.7cm連装高角砲・25mm機銃', sec_s: '12.7cm連装高角砲・25mm機銃', torp: '61cm四連装魚雷' });
  const BASE_JP_CL5500 = mkClass('JP', '', 'CL', 'cl', [16, 22, 31], [10, 6, 1, 0], [46, 1, 1], [0, 0], [23, 7, 55], ['aa_1944', 'asw_upgrade'], '',
    { main: '14cm単装砲×7基(7門)', aaGun: '8cm単装高角砲×2基(2門)', mg: '25mm連装×2・13mm機銃', torp: '61cm連装魚雷×4基(8門)', depthCharge: '投射機×1・爆雷18個' },
    { mg1: '前部14cm単装砲', mg2: '後部14cm単装砲', sec_p: '8cm高角砲・25mm機銃', sec_s: '8cm高角砲・25mm機銃', torp1: '前部61cm連装魚雷', torp2: '後部61cm連装魚雷' });
  const BASE_JP_DD = mkClass('JP', '', 'DD', 'dd', [16, 22, 31], [8, 10, 1, 0], [24, 0, 0], [0, 0], [17, 5, 58], ['aa_1944', 'asw_upgrade'], '',
    { main: '12.7cm連装砲×3基(6門)', aaGun: 'なし(主砲両用限定的)', mg: '25mm連装機銃×2基(4挺)', torp: '61cm四連装魚雷×2基(8門)', depthCharge: '投射機×2・爆雷36個' },
    { mg1: '前部12.7cm連装砲', mg2: '後部12.7cm連装砲', sec_f: '前部25mm連装機銃', sec_a: '後部25mm連装機銃', torp1: '1番61cm四連装魚雷', torp2: '2番61cm四連装魚雷' });
  const BASE_US_CV = mkClass('US', '', 'CV', 'cv_us', [16, 22, 30], [22, 2, 0, 0], [106, 2, 80], [0, 65], [12, 4, 0], ['aa_1944'], '',
    { main: 'なし', aaGun: '12.7cm単装高角砲×8基(8門)', mg: '28mm四連装×4・20mm×24', torp: 'なし', depthCharge: 'なし' },
    { sec_fp: '12.7cm単装高角砲', sec_fs: '12.7cm単装高角砲', sec_ap: '28mm四連装・20mm機銃', sec_as: '28mm四連装・20mm機銃' });
  const BASE_US_CA = mkClass('US', '', 'CA', 'ca_us', [16, 22, 30], [18, 2, 0, 0], [80, 2, 4], [0, 45], [42, 16, 0], ['aa_1944'], '',
    { main: '20.3cm三連装砲×3基(9門)', aaGun: '12.7cm単装高角砲×8基(8門)', mg: '28mm四連装×4・20mm×12', torp: 'なし', depthCharge: 'なし' },
    { mg1: '1番20.3cm三連装砲', mg2: '2番20.3cm三連装砲', mg3: '後部20.3cm三連装砲', sec_p: '12.7cm高角砲・20mm機銃', sec_s: '12.7cm高角砲・20mm機銃' });
  const BASE_US_DD = mkClass('US', '', 'DD', 'dd_us', [16, 22, 31], [12, 12, 1, 0], [23, 0, 0], [0, 35], [16, 5, 46], ['aa_1944', 'asw_upgrade'], '',
    { main: '12.7cm単装両用砲×4基(4門)', aaGun: '主砲兼対空両用(4門)', mg: '20mm単装機銃×4挺', torp: '53cm四連装魚雷×2基(8門)', depthCharge: 'K砲×4・爆雷軌条2(約28個)' },
    { mg1: '前部12.7cm単装両用砲', mg2: '後部12.7cm単装両用砲', sec_f: '前部20mm対空機銃', sec_a: '後部20mm対空機銃', torp1: '1番53cm四連装魚雷', torp2: '2番53cm四連装魚雷' });

  const SHIP_CLASSES = {
    hosho_cv: mkClass('JP', '鳳翔型軽空母', 'CV', 'cvl', [14, 18, 23], [6, 1, 0, 0], [48, 1, 21], [0, 0], [8, 3, 0], ['aa_1943'], '世界で初めて最初から航空母艦として設計・竣工した日本海軍最初の空母。低速ながら艦上機運用とパイロット育成の中核を担う。', { main: '14cm単装砲×4基(4門)', aaGun: '8cm単装高角砲×2基(2門)', mg: '13mm機銃×2', torp: 'なし', depthCharge: 'なし' }, { sec_p: '14cm単装砲・8cm高角砲', sec_s: '14cm単装砲・8cm高角砲' }, { build: mkBuild(1935, 140, [300, 220, 420], '新造軽空母') }),
    akagi_3deck_cv: mkClass('JP', '赤城型空母（三段甲板時代）', 'CV', 'cv', [15, 20, 28], [10, 1, 0, 0], [104, 2, 60], [0, 0], [22, 8, 0], ['cv_flush_deck', 'aa_1944'], '巡洋戦艦から改装された三段飛行甲板時代の大型空母。中段甲板に20cm連装砲塔を備えるが、一段全通甲板への近代化大改装を予定。', { main: '20cm連装砲×2・単装×6(10門)', aaGun: '12cm連装高角砲×6基(12門)', mg: '13mm機銃多数', torp: 'なし', depthCharge: 'なし' }, { sec_fp: '20cm砲・12cm高角砲', sec_fs: '20cm砲・12cm高角砲', sec_ap: '12cm連装高角砲', sec_as: '12cm連装高角砲' }),
    kaga_3deck_cv: mkClass('JP', '加賀型空母（三段甲板時代）', 'CV', 'cv', [14, 18, 25], [10, 1, 0, 0], [108, 2, 60], [0, 0], [22, 8, 0], ['cv_flush_deck', 'aa_1944'], '戦艦から改装された三段飛行甲板時代の大型空母。1934〜35年にかけて一段全通甲板・大搭載機数への近代化大改装を実施。', { main: '20cm連装砲×2・単装×6(10門)', aaGun: '12cm連装高角砲×6基(12門)', mg: '13mm機銃多数', torp: 'なし', depthCharge: 'なし' }, { sec_fp: '20cm砲・12cm高角砲', sec_fs: '20cm砲・12cm高角砲', sec_ap: '12cm連装高角砲', sec_as: '12cm連装高角砲' }),
    akagi_cv: mkClass('JP', '赤城型正規空母（近代化改装後）', 'CV', 'cv', [16, 21, 29], [15, 2, 0, 0], [110, 3, 66], [0, 0], [14, 6, 0], ['aa_1944'], '一段全通甲板への近代化大改装を完了した第一航空戦隊旗艦。高速力と精鋭艦上機隊を擁する機動部隊の象徴。', { main: '20cm単装副砲×6門', aaGun: '12cm連装高角砲×6基(12門)', mg: '25mm連装機銃×14基(28挺)', torp: 'なし', depthCharge: 'なし' }, { sec_fp: '12cm連装高角砲・25mm機銃', sec_fs: '12cm連装高角砲・25mm機銃', sec_ap: '20cm副砲・25mm機銃', sec_as: '20cm副砲・25mm機銃' }),
    kaga_cv: mkClass('JP', '加賀型正規空母（近代化改装後）', 'CV', 'cv', [15, 20, 27], [16, 2, 0, 0], [116, 3, 75], [0, 0], [16, 6, 0], ['aa_1944'], '一段全通甲板化と機関換装により日本空母最大級の搭載機数を獲得した大型正規空母。', { main: '20cm単装副砲×10門', aaGun: '12.7cm連装高角砲×8基(16門)', mg: '25mm連装機銃×11基(22挺)', torp: 'なし', depthCharge: 'なし' }, { sec_fp: '12.7cm連装高角砲', sec_fs: '12.7cm連装高角砲', sec_ap: '20cm副砲・25mm機銃', sec_as: '20cm副砲・25mm機銃' }),
    shokaku_cv: mkClass('JP', '翔鶴型正規空母', 'CV', 'cv', [16, 22, 30], [16, 2, 0, 0], [112, 3, 72], [0, 0], [10, 4, 0], ['aa_1944'], '日本海軍機動部隊の中核を成す大型正規空母。高速力・大搭載機数・高い防御力を兼備する。', { main: 'なし', aaGun: '12.7cm連装高角砲×8基(16門)', mg: '25mm三連装機銃×10基(30挺)', torp: 'なし', depthCharge: 'なし' }, { sec_fp: '12.7cm連装高角砲', sec_fs: '12.7cm連装高角砲', sec_ap: '12.7cm連装高角砲・25mm機銃', sec_as: '12.7cm連装高角砲・25mm機銃' }, { build: mkBuild(1937, 270, [600, 450, 900], '新造正規空母') }),
    taiho_cv: mkClass('JP', '大鳳型装甲空母', 'CV', 'cv', [16, 22, 30], [24, 3, 0, 0], [126, 4, 60], [14, 45], [14, 5, 0], ['aa_1944'], '1000lb爆弾の急降下爆撃に耐える装甲飛行甲板と密閉式格納庫を備えた日本海軍初の重防御装甲空母。', { main: 'なし', aaGun: '10cm連装高角砲×6基(12門)', mg: '25mm三連装機銃×17基(51挺)', torp: 'なし', depthCharge: 'なし' }, { sec_fp: '10cm連装高角砲', sec_fs: '10cm連装高角砲', sec_ap: '10cm連装高角砲・25mm機銃', sec_as: '10cm連装高角砲・25mm機銃' }, { build: mkBuild(1940, 310, [720, 540, 1100], '大鳳型装甲空母') }),
    shinano_cv: mkClass('JP', '信濃型（改大鳳型）超大型装甲空母', 'CV', 'cv', [15, 20, 27], [30, 3, 2, 0], [168, 5, 51], [16, 50], [18, 6, 0], ['aa_1944'], '大和型船体を転用した排水量6万トン超の超大型装甲空母。重厚な装甲甲板と圧倒的な水雷防御・対空火力を誇る。', { main: 'なし', aaGun: '12.7cm連装高角砲×8基(16門)', mg: '25mm三連装機銃×35基(105挺)', torp: 'なし', depthCharge: 'なし' }, { sec_fp: '12.7cm連装高角砲', sec_fs: '12.7cm連装高角砲', sec_ap: '25mm三連装機銃群', sec_as: '25mm三連装機銃群' }, { build: mkBuild(1943, 360, [950, 720, 1450], '信濃型超大型空母') }),
    unryu_cv: mkClass('JP', '雲龍型戦時急造空母', 'CV', 'cv', [16, 22, 30], [18, 2, 0, 0], [94, 2, 60], [12, 35], [12, 4, 0], ['aa_1944'], '飛龍型をベースに生産性を高めた戦時標準型正規空母。新型艦上機「烈風」「流星」の運用に対応。', { main: 'なし', aaGun: '12.7cm連装高角砲×6基(12門)', mg: '25mm三連装機銃×16基(48挺)', torp: 'なし', depthCharge: 'なし' }, { sec_fp: '12.7cm連装高角砲', sec_fs: '12.7cm連装高角砲', sec_ap: '25mm三連装機銃', sec_as: '25mm三連装機銃' }, { build: mkBuild(1942, 220, [500, 380, 760], '雲龍型戦時空母') }),
    ryujo_cv: mkClass('JP', '龍驤型軽空母', 'CV', 'cvl', [15, 20, 27], [10, 2, 0, 0], [62, 1, 36], [0, 0], [6, 3, 0], ['aa_1943'], '二段格納庫による高い機数収容力を持つ平甲板型軽空母。艦橋は飛行甲板前端下に配置。', { main: 'なし', aaGun: '12.7cm連装高角砲×4基(8門)', mg: '25mm連装×4・13mm機銃', torp: 'なし', depthCharge: 'なし' }, { sec_p: '12.7cm連装高角砲・25mm機銃', sec_s: '12.7cm連装高角砲・25mm機銃' }, { build: mkBuild(1935, 180, [380, 280, 550], '新造軽空母') }),
    chitose_cs: mkClass('JP', '千歳型水上機母艦', 'CS', 'ca_tone', [15, 20, 26], [12, 2, 6, 4], [58, 1, 20], [0, 0], [14, 4, 0], ['aa_1944'], '多数の水上偵察機・観測機と大発動艇を搭載できる大型水上機母艦。前線での航空偵察支援や高速輸送任務に活躍する。', { main: '12.7cm連装高角砲×2基(4門)', aaGun: '主砲兼対空両用(4門)', mg: '25mm連装機銃×6基(12挺)', torp: 'なし', depthCharge: 'なし' }, { mg1: '1番12.7cm連装高角砲', mg2: '2番12.7cm連装高角砲', sec_p: '25mm連装機銃', sec_s: '25mm連装機銃' }, { build: mkBuild(1936, 165, [320, 240, 480], '新造水上機母艦', 'jp_nav_treaty_exit') }),
    fuso_bb: mkClass('JP', '扶桑型戦艦', 'BB', 'bb', [13, 18, 22], [14, 0, 0, 0], [148, 3, 2], [0, 0], [82, 28, 0], ['aa_1944'], '36cm連装砲塔6基12門を艦体中心線上に並べた超弩級戦艦。重厚な砲力を持つが速力は22ノット台に留まる。', { main: '36cm連装砲×6基(12門)', aaGun: '15cm単装副砲×14・12.7cm高角砲×4基(8門)', mg: '25mm連装機銃×8基(16挺)', torp: 'なし', depthCharge: 'なし' }, { mg1: '1・2番36cm連装砲', mg2: '3・4番36cm連装砲', mg3: '5番36cm連装砲', mg4: '6番36cm連装砲', sec_p: '15cm副砲・12.7cm高角砲', sec_s: '15cm副砲・12.7cm高角砲' }, { build: mkBuild(1935, 270, [740, 650, 1120], '新造旧式戦艦') }),
    ise_bb: mkClass('JP', '伊勢型戦艦', 'BB', 'bb', [14, 19, 23], [15, 0, 0, 0], [152, 3, 2], [0, 0], [84, 28, 0], ['aa_1944'], '扶桑型の主砲配置と防御を改善した36cm砲12門戦艦。主力戦艦部隊の一翼を担う。', { main: '36cm連装砲×6基(12門)', aaGun: '14cm単装副砲×16・12.7cm高角砲×4基(8門)', mg: '25mm連装機銃×10基(20挺)', torp: 'なし', depthCharge: 'なし' }, { mg1: '1・2番36cm連装砲', mg2: '3・4番36cm連装砲', mg3: '5番36cm連装砲', mg4: '6番36cm連装砲', sec_p: '14cm副砲・12.7cm高角砲', sec_s: '14cm副砲・12.7cm高角砲' }, { build: mkBuild(1935, 280, [760, 670, 1150], '新造戦艦') }),
    kongo_1935_bb: mkClass('JP', '金剛型戦艦（第一次改装後）', 'BB', 'bb', [14, 19, 25], [14, 0, 0, 0], [136, 3, 2], [0, 0], [72, 28, 0], ['bb_fast_refit', 'aa_1944'], '防御強化の第一次近代化改装を終えた状態。第二次改装（機関換装）を実施することで30ノット級の高速戦艦へ進化する。', { main: '36cm連装砲×4基(8門)', aaGun: '15cm単装副砲×16・12.7cm高角砲×4基(8門)', mg: '13mm機銃多数', torp: 'なし', depthCharge: 'なし' }, { mg1: '1番36cm連装砲', mg2: '2番36cm連装砲', mg3: '3番36cm連装砲', mg4: '4番36cm連装砲', sec_p: '15cm副砲・12.7cm高角砲', sec_s: '15cm副砲・12.7cm高角砲' }),
    kongo_bb: mkClass('JP', '金剛型高速戦艦', 'BB', 'bb', [16, 21, 28], [18, 0, 0, 0], [142, 3, 3], [0, 0], [72, 28, 0], ['aa_1944'], '空母機動部隊に随伴可能な唯一の戦艦群。高いパゴダ型艦橋と30ノット級の高速力を誇る。', { main: '36cm連装砲×4基(8門)', aaGun: '15cm単装副砲×14・12.7cm高角砲×4基(8門)', mg: '25mm連装機銃×10基(20挺)', torp: 'なし', depthCharge: 'なし' }, { mg1: '1番36cm連装砲', mg2: '2番36cm連装砲', mg3: '3番36cm連装砲', mg4: '4番36cm連装砲', sec_p: '15cm副砲・12.7cm高角砲', sec_s: '15cm副砲・12.7cm高角砲' }, { build: mkBuild(1937, 300, [800, 700, 1200], '新造高速戦艦', 'jp_nav_hull_strength') }),
    nagato_bb: mkClass('JP', '長門型戦艦', 'BB', 'bb', [14, 19, 24], [18, 0, 0, 0], [162, 4, 3], [0, 0], [86, 34, 0], ['aa_1944'], '41cm連装砲8門と重装甲を備えた主力戦艦。艦隊決戦における砲撃戦の要。', { main: '41cm連装砲×4基(8門)', aaGun: '14cm単装副砲×18・12.7cm高角砲×4基(8門)', mg: '25mm連装機銃×10基(20挺)', torp: 'なし', depthCharge: 'なし' }, { mg1: '1番41cm連装砲', mg2: '2番41cm連装砲', mg3: '3番41cm連装砲', mg4: '4番41cm連装砲', sec_p: '14cm副砲・12.7cm高角砲', sec_s: '14cm副砲・12.7cm高角砲' }, { build: mkBuild(1935, 330, [900, 800, 1350], '新造主力戦艦') }),
    yamato_bb: mkClass('JP', '大和型超弩級戦艦', 'BB', 'bb', [15, 20, 26], [28, 0, 0, 0], [220, 5, 6], [16, 45], [124, 46, 0], ['aa_1944'], '46cm三連装砲3基9門と舷側410mmの重装甲を備えた史上最大の超弩級戦艦。圧倒的な打撃力と生残性を誇る。', { main: '46cm三連装砲×3基(9門)', aaGun: '15.5cm三連装副砲×2・12.7cm高角砲×6基(12門)', mg: '25mm三連装機銃×12基(36挺)', torp: 'なし', depthCharge: 'なし' }, { mg1: '1番46cm三連装砲', mg2: '2番46cm三連装砲', mg3: '3番46cm三連装砲', mg4: '15.5cm三連装副砲', sec_p: '12.7cm高角砲・25mm機銃', sec_s: '12.7cm高角砲・25mm機銃' }, { build: mkBuild(1937, 420, [1300, 1150, 1950], '大和型超弩級戦艦') }),
    super_yamato_bb: mkClass('JP', '超大和型戦艦（改大和型）', 'BB', 'bb', [15, 20, 26], [38, 0, 0, 0], [248, 6, 6], [22, 60], [148, 54, 0], [], '九四式51cm連装砲3基6門と長10cm連装高角砲群を搭載した究極の決戦戦艦。あらゆる艦艇をアウトレンジから撃破する。', { main: '51cm連装砲×3基(6門)', aaGun: '10cm連装高角砲×10基(20門)', mg: '25mm三連装機銃×24基(72挺)', torp: 'なし', depthCharge: 'なし' }, { mg1: '1番51cm連装砲', mg2: '2番51cm連装砲', mg3: '3番51cm連装砲', mg4: '後部高射指揮所', sec_p: '10cm連装高角砲群', sec_s: '10cm連装高角砲群' }, { build: mkBuild(1946, 480, [1600, 1400, 2400], '超大和型戦艦') }),
    takao_ca: { ...BASE_JP_CA, name: '高雄型重巡（高雄・愛宕）', note: '開戦前に近代化改装を実施した高雄型1・2番艦。大型城郭型艦橋と12.7cm連装高角砲8門・61cm四連装魚雷4基16門を備える。', build: mkBuild(1935, 210, [470, 390, 690], '新造高雄型重巡') },
    takao_early_ca: { ...BASE_JP_CA, name: '高雄型重巡（鳥海・摩耶）', aa: 12, torpPower: 48, note: '近代化改装未実施の高雄型3・4番艦。12cm単装高角砲4基と61cm連装魚雷4基8門の竣工時兵装でソロモン戦線へ投入。', armament: { ...BASE_JP_CA.armament, aaGun: '12cm単装高角砲×4基(4門)', torp: '61cm連装魚雷×4基(8門)' }, weaponLabels: { ...BASE_JP_CA.weaponLabels, sec_p: '12cm単装高角砲・25mm機銃', sec_s: '12cm単装高角砲・25mm機銃', torp: '61cm連装魚雷' } },
    myoko_ca: { ...BASE_JP_CA, name: '妙高型重巡', note: '条約型一万トン重巡の完成形。1939〜41年の第二次改装により20.3cm連装砲5基10門と61cm四連装魚雷4基16門の重兵装を備える。', build: mkBuild(1935, 200, [450, 370, 660], '新造妙高型重巡') },
    mogami_cl: { ...BASE_JP_CA, name: '最上型軽巡（15.5cm砲・条約型）', role: 'CL', layout: 'ca_mogami', buoyancy: 78, gunPower: 36, gunPen: 11, torpPower: 54, refitOptions: ['ca_20cm_refit', 'aa_1944'], note: 'ロンドン軍縮条約の枠内で15.5cm三連装砲5基15門を搭載した大型軽巡。有事には20.3cm連装砲へ換装し重巡化できる設計。', armament: { ...BASE_JP_CA.armament, main: '15.5cm三連装砲×5基(15門)', torp: '61cm三連装魚雷×4基(12門)' }, weaponLabels: { ...BASE_JP_CA.weaponLabels, mg1: '1・2番15.5cm三連装砲', mg2: '3番15.5cm三連装砲', mg3: '後部15.5cm三連装砲', torp: '61cm三連装魚雷' }, build: mkBuild(1935, 180, [420, 350, 640], '新造大型軽巡') },
    mogami_ca: { ...BASE_JP_CA, name: '最上型重巡', layout: 'ca_mogami', buoyancy: 80, torpPower: 54, note: '当初15.5cm三連装砲搭載の軽巡として建造後、20.3cm砲へ換装。大型の集合1本煙突が識別点。', armament: { ...BASE_JP_CA.armament, torp: '61cm三連装魚雷×4基(12門)' }, weaponLabels: { ...BASE_JP_CA.weaponLabels, torp: '61cm三連装魚雷' }, build: mkBuild(1937, 195, [450, 380, 680], '新造重巡', 'jp_nav_treaty_exit') },
    tone_ca: { ...BASE_JP_CA, name: '利根型航空重巡', layout: 'ca_tone', asw: 4, airCap: 5, gunPower: 38, note: '全主砲4基を艦首側に集中し、後部を水上機作業甲板とした索敵重視の航空重巡。61cm四連装魚雷4基16門を搭載。', armament: { main: '20.3cm連装砲×4基(8門)', aaGun: '12.7cm連装高角砲×4基(8門)', mg: '25mm連装機銃×6基(12挺)', torp: '61cm四連装魚雷×4基(16門)', depthCharge: '投射機×1・爆雷12個' }, weaponLabels: { mg1: '1・2番20.3cm連装砲', mg2: '3・4番20.3cm連装砲', sec_p: '12.7cm連装高角砲・25mm機銃', sec_s: '12.7cm連装高角砲・25mm機銃', torp: '61cm四連装魚雷' }, build: mkBuild(1937, 210, [480, 400, 700], '新造航空重巡', 'jp_nav_treaty_exit') },
    aoba_ca: { ...BASE_JP_CA, name: '青葉型重巡', layout: 'ca_furutaka', cruiseKt: 21, maxKt: 30, aa: 12, buoyancy: 68, torpedoDefense: 1, airCap: 2, gunPower: 30, gunPen: 15, torpPower: 50, note: '古鷹型の改良型として最初から20.3cm連装砲3基（前2・後1）とカタパルトを搭載して竣工。', armament: { main: '20.3cm連装砲×3基(6門)', aaGun: '12cm単装高角砲×4基(4門)', mg: '25mm連装機銃×4基(8挺)', torp: '61cm四連装魚雷×2基(8門)', depthCharge: 'なし' }, weaponLabels: { mg1: '前部20.3cm連装砲', mg2: '2番20.3cm連装砲', mg3: '後部20.3cm連装砲', sec_p: '12cm単装高角砲・25mm機銃', sec_s: '12cm単装高角砲・25mm機銃', torp: '61cm四連装魚雷' }, build: mkBuild(1935, 175, [390, 320, 560], '新造青葉型重巡') },
    furutaka_ca: { ...BASE_JP_CA, name: '古鷹型重巡', layout: 'ca_furutaka', cruiseKt: 21, maxKt: 30, aa: 10, buoyancy: 68, torpedoDefense: 1, airCap: 2, gunPower: 30, gunPen: 15, torpPower: 50, note: '日本初の重巡洋艦。近代化改装により単装砲6基から20.3cm連装砲3基（前2・後1）へ換装。', armament: { main: '20.3cm連装砲×3基(6門)', aaGun: '12cm単装高角砲×4基(4門)', mg: '25mm連装×2・13mm機銃', torp: '61cm四連装魚雷×2基(8門)', depthCharge: 'なし' }, weaponLabels: { mg1: '前部20.3cm連装砲', mg2: '2番20.3cm連装砲', mg3: '後部20.3cm連装砲', sec_p: '12cm単装高角砲・機銃', sec_s: '12cm単装高角砲・機銃', torp: '61cm四連装魚雷' }, build: mkBuild(1935, 170, [380, 310, 540], '新造古鷹型重巡') },
    kuma_cl: { ...BASE_JP_CL5500, name: '球磨型軽巡', aa: 9, torpPower: 52, note: '日本海軍5500トン型軽巡の第一世代。53cm連装魚雷4基8門と14cm単装砲7門を備え、水雷戦隊旗艦や警備任務を担う。', armament: { ...BASE_JP_CL5500.armament, torp: '53cm連装魚雷×4基(8門)' }, weaponLabels: { ...BASE_JP_CL5500.weaponLabels, torp1: '前部53cm連装魚雷', torp2: '後部53cm連装魚雷' }, build: mkBuild(1935, 130, [260, 220, 390], '新造球磨型軽巡') },
    nagara_cl: { ...BASE_JP_CL5500, name: '長良型軽巡', note: '5500トン型軽巡の改良型。61cm魚雷発射管を装備し水雷戦隊旗艦として運用される。', build: mkBuild(1935, 135, [270, 230, 410], '新造長良型軽巡') },
    sendai_cl: { ...BASE_JP_CL5500, name: '川内型軽巡', layout: 'cl_sendai', note: '重油専焼缶と石炭混焼缶の併用により4本煙突を持つ5500トン型軽巡の最終発展型。', build: mkBuild(1935, 140, [280, 240, 420], '新造川内型軽巡') },
    tenryu_cl: mkClass('JP', '天龍型軽巡', 'CL', 'dd', [16, 21, 29], [8, 6, 1, 0], [36, 0, 0], [0, 0], [15, 6, 44], ['asw_upgrade'], '日本海軍初の軽巡洋艦。大型駆逐艦を拡大した軽快な船体で夜戦部隊を率いる。', { main: '14cm単装砲×4基(4門)', aaGun: '8cm単装高角砲×1基(1門)', mg: '25mm連装機銃×2基(4挺)', torp: '53cm三連装魚雷×2基(6門)', depthCharge: '投射機×1・爆雷18個' }, { mg1: '前部14cm単装砲', mg2: '後部14cm単装砲', sec_f: '前部25mm連装機銃', sec_a: '後部25mm連装機銃', torp1: '1番53cm三連装魚雷', torp2: '2番53cm三連装魚雷' }, { build: mkBuild(1935, 115, [220, 190, 340], '新造天龍型軽巡') }),
    yubari_cl: mkClass('JP', '夕張型軽巡', 'CL', 'cl_yubari', [16, 21, 29], [10, 6, 1, 0], [34, 0, 0], [0, 0], [17, 6, 46], ['aa_1944'], '3000トン級の小型船体に5500トン型並みの兵装を凝縮した実験的軽巡。大型集合煙突が特徴。', { main: '14cm連装砲×2基(4門)', aaGun: '12cm単装高角砲×1基(1門)', mg: '25mm連装機銃×2基(4挺)', torp: '61cm連装魚雷×2基(4門)', depthCharge: '投射機×1・爆雷18個' }, { mg1: '前部14cm連装砲', mg2: '後部14cm連装砲', sec_f: '12cm単装高角砲', sec_a: '25mm連装機銃', torp1: '1番61cm連装魚雷', torp2: '2番61cm連装魚雷' }, { build: mkBuild(1935, 115, [225, 195, 345], '新造夕張型軽巡') }),
    akizuki_dd: mkClass('JP', '秋月型駆逐艦', 'DD', 'dd', [16, 22, 31], [22, 12, 1, 0], [29, 0, 0], [0, 25], [19, 5, 52], ['aa_1944', 'asw_upgrade'], '長10cm連装高角砲4基8門と九四式高射装置を備えた防空駆逐艦。機動部隊の直衛に特化し、次発装填装置付の四連装魚雷発射管も備える。', { main: '10cm連装高角砲×4基(8門)', aaGun: '主砲兼対空両用(8門)', mg: '25mm連装機銃×2基(4挺)', torp: '61cm四連装魚雷×1基(4門・次発装填付)', depthCharge: '投射機×2・爆雷54個' }, { mg1: '前部10cm連装高角砲', mg2: '後部10cm連装高角砲', sec_f: '前部25mm連装機銃', sec_a: '後部25mm連装機銃', torp1: '61cm四連装発射管', torp2: '次発装填装置' }, { build: mkBuild(1940, 135, [240, 220, 360], '秋月型防空駆逐艦') }),
    yugumo_dd: { ...BASE_JP_DD, name: '夕雲型駆逐艦', aa: 10, asw: 11, buoyancy: 25, note: '仰角75度のD型砲塔と艦橋構造を洗練させた艦隊型駆逐艦の最新鋭。', armament: { ...BASE_JP_DD.armament, main: '12.7cm連装砲(D型)×3基(6門)', aaGun: '主砲兼対空(仰角75°・限定的)' }, weaponLabels: { ...BASE_JP_DD.weaponLabels, mg1: '前部12.7cm連装砲(D型)', mg2: '後部12.7cm連装砲(D型)' }, build: mkBuild(1940, 120, [210, 190, 320], '新造艦隊駆逐艦', 'jp_nav_torp_reload') },
    kagero_dd: { ...BASE_JP_DD, name: '陽炎型駆逐艦', note: '無条約時代に建造された理想の艦隊型駆逐艦。次発装填装置付きの酸素魚雷16本を搭載。', build: mkBuild(1938, 120, [200, 180, 310], '新造駆逐艦', 'jp_nav_torp_reload') },
    asashio_dd: { ...BASE_JP_DD, name: '朝潮型駆逐艦', maxKt: 30, buoyancy: 23, note: 'ロンドン軍縮条約脱退後に建造された艦隊型駆逐艦の原型。12.7cm連装砲6門と次発装填装置付61cm四連装魚雷2基を備える。', build: mkBuild(1937, 115, [190, 170, 290], '新造朝潮型駆逐艦', 'jp_nav_treaty_exit') },
    shiratsuyu_dd: { ...BASE_JP_DD, name: '白露型駆逐艦', maxKt: 30, buoyancy: 22, gunPower: 15, note: '初春型の復原力問題を改善し、初めて61cm四連装魚雷発射管を採用した駆逐艦。', armament: { main: '12.7cm連装×2・単装×1(5門)', aaGun: 'なし', mg: '13mm連装機銃×2基(4挺)', torp: '61cm四連装魚雷×2基(8門)', depthCharge: '投射機×2・爆雷36個' }, weaponLabels: { ...BASE_JP_DD.weaponLabels, mg2: '後部12.7cm連装・単装砲', sec_f: '前部13mm連装機銃', sec_a: '後部13mm連装機銃' }, build: mkBuild(1935, 110, [180, 160, 270], '新造白露型駆逐艦') },
    hatsuharu_dd: { ...BASE_JP_DD, name: '初春型駆逐艦', maxKt: 30, buoyancy: 21, gunPower: 15, torpPower: 50, note: 'ロンドン条約の排水量制限下で重武装を追求した駆逐艦。12.7cm砲5門と61cm三連装魚雷2基を備える。', armament: { main: '12.7cm連装×2・単装×1(5門)', aaGun: 'なし', mg: '13mm単装機銃×2挺', torp: '61cm三連装魚雷×2基(6門)', depthCharge: '投射機×2・爆雷18個' }, weaponLabels: { ...BASE_JP_DD.weaponLabels, mg2: '後部12.7cm連装・単装砲', sec_f: '前部13mm機銃', sec_a: '後部13mm機銃', torp1: '1番61cm三連装魚雷', torp2: '2番61cm三連装魚雷' }, build: mkBuild(1935, 105, [170, 150, 255], '新造初春型駆逐艦') },
    fubuki_dd: { ...BASE_JP_DD, name: '吹雪型駆逐艦（特型）', maxKt: 31, aa: 7, buoyancy: 22, torpPower: 54, note: '密閉式12.7cm連装砲塔3基6門と61cm三連装魚雷発射管3基9門を初めて装備し、世界の駆逐艦設計に衝撃を与えた特型駆逐艦。', armament: { main: '12.7cm連装砲×3基(6門)', aaGun: 'なし', mg: '13mm機銃×2挺', torp: '61cm三連装魚雷×3基(9門)', depthCharge: '投射機×2・爆雷18個' }, weaponLabels: { ...BASE_JP_DD.weaponLabels, sec_f: '前部13mm機銃', sec_a: '後部13mm機銃', torp1: '1・2番61cm三連装魚雷', torp2: '3番61cm三連装魚雷' }, build: mkBuild(1935, 105, [175, 155, 260], '新造吹雪型駆逐艦') },
    mutsuki_dd: { ...BASE_JP_DD, name: '睦月型駆逐艦', ecoKt: 15, cruiseKt: 21, maxKt: 29, aa: 6, asw: 8, cargo: 2, buoyancy: 19, gunPower: 12, gunPen: 4, torpPower: 48, refitOptions: ['apd_transport', 'asw_upgrade'], note: '初めて61cm魚雷を搭載した旧式駆逐艦。ソロモン戦線では高速輸送（鼠輸送）にも活躍。', armament: { main: '12cm単装砲×4基(4門)', aaGun: 'なし', mg: '7.7mm・13mm機銃×2', torp: '61cm三連装魚雷×2基(6門)', depthCharge: '投射機×2・爆雷18個' }, weaponLabels: { mg1: '前部12cm単装砲', mg2: '後部12cm単装砲', sec_f: '前部対空機銃', sec_a: '後部13mm対空機銃', torp1: '1番61cm三連装魚雷', torp2: '2番61cm三連装魚雷' }, build: mkBuild(1935, 90, [145, 125, 215], '新造睦月型駆逐艦') },
    kamikaze_dd: { ...BASE_JP_DD, name: '神風型駆逐艦', ecoKt: 15, cruiseKt: 21, maxKt: 29, aa: 6, asw: 8, cargo: 2, buoyancy: 19, gunPower: 12, gunPen: 4, torpPower: 42, refitOptions: ['apd_transport', 'asw_upgrade'], note: '大正末期建造の旧式駆逐艦。前線護衛や小規模輸送任務に従事する。', armament: { main: '12cm単装砲×4基(4門)', aaGun: 'なし', mg: '7.7mm・13mm機銃×2', torp: '53cm連装魚雷×3基(6門)', depthCharge: '投射機×2・爆雷18個' }, weaponLabels: { mg1: '前部12cm単装砲', mg2: '後部12cm単装砲', sec_f: '前部対空機銃', sec_a: '後部13mm対空機銃', torp1: '前部53cm連装魚雷', torp2: '後部53cm連装魚雷' }, build: mkBuild(1935, 85, [135, 115, 200], '新造神風型駆逐艦') },
    pb_patrol: mkClass('JP', '第一号型哨戒艇', 'PB', 'pb', [11, 15, 18], [6, 11, 4, 2], [18, 0, 0], [0, 0], [8, 4, 0], ['asw_upgrade'], '旧式駆逐艦（峯風型等）を改造し、艦尾に大発動艇2隻搭載用の傾斜スロープを設けた強行輸送・哨戒艇。', { main: '12cm単装砲×2基(2門)', aaGun: 'なし', mg: '25mm連装機銃×3基(6挺)', torp: 'なし', depthCharge: '投射機×2・爆雷36個' }, { mg1: '1番12cm単装砲', mg2: '2番12cm単装砲', sec_m: '25mm連装機銃' }, { build: mkBuild(1939, 60, [100, 90, 160], '新造哨戒艇', 'jp_asw_sonar93') }),
    aux_cruiser: mkClass('JP', '特設巡洋艦（報国丸級）', 'TP', 'aux', [13, 17, 20], [8, 6, 10, 2], [42, 0, 1], [0, 0], [15, 6, 30], ['aa_defense', 'asw_upgrade'], '優秀貨客船を武装化した仮装巡洋艦。14cm砲・魚雷・爆雷・水偵を備え、無護衛でも限定的な反撃が可能。', { main: '14cm単装砲×4基(4門)', aaGun: '8cm単装高角砲×2基(2門)', mg: '25mm連装機銃×2基(4挺)', torp: '53cm連装魚雷×2基(4門)', depthCharge: '爆雷投射機×1・爆雷12個' }, { sec_m: '14cm単装砲・25mm機銃' }),
    aux_gunboat: mkClass('JP', '特設砲艦・特設駆潜艇', 'PB', 'aux', [11, 14, 16], [6, 9, 4, 1], [22, 0, 0], [0, 0], [10, 4, 0], ['asw_upgrade'], '徴用捕鯨船や貨客船に12cm砲・爆雷を搭載した特設護衛艦艇。船団護衛や哨戒に投入される。', { main: '12cm単装砲×2基(2門)', aaGun: 'なし', mg: '25mm連装機銃×2基(4挺)', torp: 'なし', depthCharge: '爆雷投射機×2・爆雷24個' }, { sec_m: '12cm砲・25mm機銃' }),
    tp_transport: mkClass('JP', '特設輸送船', 'TP', 'aux', [10, 13, 16], [2, 0, 12, 2], [36, 0, 0], [0, 0], [2, 1, 0], ['aa_defense'], '徴用商船を改装した輸送船。大量の物資・兵員を搭載できるが、防御力・対空火力は極めて低い。', { main: 'なし', aaGun: 'なし', mg: '自衛用7.7mm単装機銃×2', torp: 'なし', depthCharge: 'なし' }, { sec_m: '自衛用7.7mm機銃' }, { build: mkBuild(1935, 45, [90, 40, 150], '特設輸送船') }),
    kaidai_ss: mkClass('JP', '海大型大型潜水艦（伊号海大1〜5型）', 'SS', 'ss', [12, 15, 20], [3, 0, 1, 0], [25, 0, 0], [0, 0], [7, 3, 62], ['asw_upgrade'], '艦隊随伴を目的として建造された日本海軍の主力大型潜水艦。高い水上速力と長大な航続力を誇る。', { main: '12cm単装甲板砲×1門', aaGun: 'なし', mg: '13mm機銃×1挺', torp: '53cm前後魚雷発射管×6〜8門（魚雷14〜16本）', depthCharge: 'なし' }, { mg1: '12cm単装甲板砲', torp: '53cm前後魚雷発射管' }, { subCruiseKt: 7, subDeepKt: 3, torpCount: 16, batteryMax: 95, midgetCap: 0, stealthBonus: 1.02, deepDiveBonus: 0.98, build: mkBuild(1935, 125, [200, 180, 290], '海大型大型潜水艦') }),
    i_boat_ss: mkClass('JP', '伊号大型潜水艦（巡潜甲・乙型）', 'SS', 'ss', [12, 16, 22], [4, 0, 2, 0], [28, 0, 1], [0, 0], [8, 4, 68], ['asw_upgrade'], '長大な航続力と九五式酸素魚雷を備える日本海軍主力大型潜水艦。艦首格納筒に零式小型水偵1機を搭載し広域索敵・雷撃を担う。', { main: '14cm単装甲板砲×1門', aaGun: 'なし', mg: '25mm連装機銃×1基(2挺)', torp: '53cm艦首魚雷発射管×6門（九五式魚雷17本）', depthCharge: 'なし' }, { mg1: '14cm単装甲板砲', torp: '53cm艦首魚雷発射管(6門)' }, { subCruiseKt: 7, subDeepKt: 3, torpCount: 17, batteryMax: 100, midgetCap: 0, stealthBonus: 1.0, deepDiveBonus: 1.0, build: mkBuild(1936, 135, [220, 200, 320], '伊号潜水艦', 'jp_nav_treaty_exit') }),
    i_boat_c_ss: mkClass('JP', '伊号大型潜水艦（巡潜丙型・甲標的母潜）', 'SS', 'ss', [12, 16, 22], [4, 0, 2, 0], [29, 0, 0], [0, 0], [8, 4, 68], ['asw_upgrade'], '水偵格納筒を廃して艦首魚雷発射管を8門へ増強し、後部甲板に特殊潜航艇（甲標的）1隻を搭載する雷撃・奇襲特化型。', { main: '14cm単装甲板砲×1門', aaGun: 'なし', mg: '25mm連装機銃×1基(2挺)', torp: '53cm艦首魚雷発射管×8門（九五式魚雷20本）', depthCharge: 'なし' }, { mg1: '14cm単装甲板砲', torp: '53cm艦首魚雷発射管(8門)' }, { subCruiseKt: 7, subDeepKt: 3, torpCount: 20, batteryMax: 100, midgetCap: 1, stealthBonus: 0.98, deepDiveBonus: 1.0, build: mkBuild(1940, 140, [230, 220, 330], '伊号丙型母潜', 'jp_midget_sub') }),
    ro_boat_ss: mkClass('JP', '呂号中型潜水艦（海中・呂百型）', 'SS', 'ss', [11, 14, 19], [3, 0, 1, 0], [20, 0, 0], [0, 0], [5, 3, 55], [], '小型で小回りが利き、沿岸・海峡での待ち伏せ雷撃や局地防衛に適した中型潜水艦。', { main: '8cm単装高角砲×1門', aaGun: 'なし', mg: '25mm単装機銃×1挺', torp: '53cm艦首魚雷発射管×4門（魚雷10本）', depthCharge: 'なし' }, { mg1: '8cm単装高角砲', torp: '53cm艦首魚雷発射管(4門)' }, { subCruiseKt: 7, subDeepKt: 3, torpCount: 10, batteryMax: 90, stealthBonus: 1.15, deepDiveBonus: 1.0, build: mkBuild(1935, 95, [150, 130, 220], '呂号中型潜水艦') }),
    i400_ss: mkClass('JP', '伊400型潜水艦（潜特型）', 'SS', 'ss', [13, 16, 19], [8, 0, 4, 0], [44, 0, 3], [14, 25], [9, 4, 68], [], '地球一周半の航続力と大型水密格納筒を備えた水中空母。特殊攻撃機「晴嵐」3機を搭載し隠密奇襲を行う。', { main: '14cm単装甲板砲×1門', aaGun: 'なし', mg: '25mm三連装×3・単装×1(10挺)', torp: '53cm艦首魚雷発射管×8門（魚雷20本）', depthCharge: 'なし' }, { mg1: '14cm単装甲板砲', torp: '53cm艦首魚雷発射管(8門)' }, { subCruiseKt: 7, subDeepKt: 3, torpCount: 20, batteryMax: 120, stealthBonus: 0.88, deepDiveBonus: 1.05, build: mkBuild(1943, 210, [360, 300, 520], '伊400型潜特型') }),
    i201_ss: mkClass('JP', '伊201型潜水艦（潜高型）', 'SS', 'ss', [12, 15, 16], [4, 0, 1, 0], [28, 0, 0], [14, 20], [4, 2, 70], [], '流線型船体と大容量蓄電池により水中速力19ノットを発揮する水中高速潜水艦。爆雷回避能力に極めて優れる。', { main: 'なし', aaGun: 'なし', mg: '25mm連装機銃×2基(4挺)', torp: '53cm艦首魚雷発射管×4門（魚雷10本）', depthCharge: 'なし' }, { torp: '53cm艦首魚雷発射管(4門)' }, { subCruiseKt: 13, subDeepKt: 6, torpCount: 10, batteryMax: 145, stealthBonus: 1.25, deepDiveBonus: 1.32, build: mkBuild(1945, 145, [240, 210, 340], '伊201型潜高型') }),
    maruyu_ss: mkClass('JP', '三式潜航輸送艇（まるゆ）', 'SS', 'ss_midget', [7, 9, 10], [1, 0, 4, 0], [14, 0, 0], [0, 0], [0, 0, 0], [], '陸軍が独自開発した隠密輸送専用の小型潜水艇。武装を持たないが極小の船体と低騒音で封鎖海域を潜航突破し物資を揚陸する。', { main: 'なし', aaGun: 'なし', mg: '自衛用7.7mm機銃×1', torp: 'なし（輸送専用）', depthCharge: 'なし' }, { torp: '前部物資格納区画' }, { isCargoSub: true, subCruiseKt: 5, subDeepKt: 3, torpCount: 0, batteryMax: 85, stealthBonus: 1.38, deepDiveBonus: 1.0, build: mkBuild(1943, 45, [70, 30, 110], 'まるゆ輸送艇') }),
    kohyoteki_ss: mkClass('JP', '甲標的（特殊潜航艇）', 'SS', 'ss_midget', [8, 12, 19], [0, 0, 0, 0], [9, 0, 0], [0, 0], [0, 0, 48], [], '母潜や前線基地から発進する2人乗り特殊潜航艇。電池容量が極めて短い反面、ソナーに映りにくく泊地・海峡への隠密奇襲に威力を発揮。', { main: 'なし', aaGun: 'なし', mg: 'なし', torp: '45cm艦首魚雷発射管×2門（九七式魚雷2本）', depthCharge: 'なし' }, { torp: '45cm魚雷発射管(2門)' }, { isMidget: true, subCruiseKt: 12, subDeepKt: 4, torpCount: 2, batteryMax: 42, stealthBonus: 1.48, deepDiveBonus: 0.90, build: mkBuild(1940, 36, [55, 65, 90], '甲標的特殊潜航艇') }),
    koryu_ss: mkClass('JP', '蛟龍（特殊潜航艇・丁型）', 'SS', 'ss_midget', [9, 12, 16], [0, 0, 0, 0], [11, 0, 0], [0, 0], [0, 0, 50], [], 'ディーゼル発電機による自己充電と1,000海里の航続力を備えた量産型特殊潜航艇。母艦なしで沿岸拠点から単独出撃可能。', { main: 'なし', aaGun: 'なし', mg: 'なし', torp: '45cm艦首魚雷発射管×2門（魚雷2本）', depthCharge: 'なし' }, { torp: '45cm魚雷発射管(2門)' }, { isMidget: true, canRecharge: true, subCruiseKt: 10, subDeepKt: 4, torpCount: 2, batteryMax: 85, stealthBonus: 1.38, deepDiveBonus: 1.0, build: mkBuild(1945, 48, [70, 80, 110], '蛟龍特殊潜航艇') }),

    lexington_cv: { ...BASE_US_CV, name: 'レキシントン級空母', aa: 24, buoyancy: 128, torpedoDefense: 3, airRadarNm: 70, note: '巡洋戦艦から改装された大型正規空母。1942年前半の改装で12.7cm連装・単装計16門の強力な対空砲座と高い抗堪性を備える。', armament: { main: 'なし', aaGun: '12.7cm連装×4・単装×8(計16門)', mg: '28mm四連装×4・20mm×30', torp: 'なし', depthCharge: 'なし' } },
    yorktown_cv: { ...BASE_US_CV, name: 'ヨークタウン級空母', aa: 24, airRadarNm: 70, note: '開放式格納庫と優れたダメージコントロール能力を備える米海軍主力正規空母。', build: mkBuild(1936, 240, [620, 480, 920], '新造正規空母', 'us_vinson_trammell') },
    wasp_cv: mkClass('US', 'ワスプ級空母', 'CV', 'cv_us', [15, 21, 28], [20, 2, 0, 0], [82, 1, 78], [0, 65], [10, 4, 0], [], '条約枠内で建造された中型正規空母。搭載機数は多いが水雷防御がやや脆弱。', { main: 'なし', aaGun: '12.7cm単装高角砲×8基(8門)', mg: '28mm四連装×4・20mm×24', torp: 'なし', depthCharge: 'なし' }, BASE_US_CV.weaponLabels, { build: mkBuild(1938, 210, [520, 420, 780], '新造中型空母', 'us_vinson_trammell') }),
    essex_cv: { ...BASE_US_CV, name: 'エセックス級正規空母', maxKt: 31, aa: 34, buoyancy: 122, torpedoDefense: 3, airCap: 90, surfaceRadarNm: 22, airRadarNm: 80, note: '両洋艦隊法により大量建造された米海軍の決定版正規空母。90機以上の搭載機数と濃密な40mmボフォース対空火網を備える。', armament: { main: 'なし', aaGun: '12.7cm連装×4・単装×4(計12門)', mg: '40mm四連装×8〜17・20mm×46', torp: 'なし', depthCharge: 'なし' }, build: mkBuild(1940, 260, [680, 540, 1020], 'エセックス級空母') },
    midway_cv: { ...BASE_US_CV, name: 'ミッドウェイ級大型装甲空母', maxKt: 31, aa: 44, buoyancy: 162, torpedoDefense: 4, airCap: 126, surfaceRadarNm: 26, airRadarNm: 90, note: '45,000トン級の巨体に重装甲飛行甲板と100機超の艦載機を搭載する戦後世代の超大型正規空母。', armament: { main: 'なし', aaGun: '12.7cm単装両用砲×18基(18門)', mg: '40mm四連装×21基(84門)', torp: 'なし', depthCharge: 'なし' }, build: mkBuild(1944, 340, [920, 740, 1380], 'ミッドウェイ級空母') },
    nc_bb: mkClass('US', 'ノースカロライナ級戦艦', 'BB', 'bb_us', [15, 21, 27], [32, 0, 0, 0], [156, 4, 3], [24, 70], [90, 35, 0], ['aa_1944'], '40.6cm三連装砲9門と圧倒的な対空両用砲・レーダー網を誇る米新鋭高速戦艦。', { main: '40.6cm三連装砲×3基(9門)', aaGun: '12.7cm連装両用砲×10基(20門)', mg: '28mm四連装×4・20mm×40', torp: 'なし', depthCharge: 'なし' }, { mg1: '1番40.6cm三連装砲', mg2: '2番40.6cm三連装砲', mg3: '3番40.6cm三連装砲', mg4: '後部副砲指揮所', sec_p: '12.7cm連装両用砲・機銃', sec_s: '12.7cm連装両用砲・機銃' }, { build: mkBuild(1939, 300, [880, 780, 1300], '新造高速戦艦', 'us_nc_bb_design') }),
    iowa_bb: mkClass('US', 'アイオワ級高速戦艦', 'BB', 'bb_us', [17, 23, 31], [42, 0, 0, 0], [182, 4, 3], [28, 80], [98, 38, 0], ['aa_1944'], '長砲身50口径40.6cm三連装砲9門と33ノットの高速力を兼ね備えた米海軍最高峰の高速戦艦。', { main: '40.6cm50口径三連装砲×3基(9門)', aaGun: '12.7cm連装両用砲×10基(20門)', mg: '40mm四連装×20・20mm×49', torp: 'なし', depthCharge: 'なし' }, { mg1: '1番40.6cm三連装砲', mg2: '2番40.6cm三連装砲', mg3: '3番40.6cm三連装砲', mg4: '後部射撃管制所', sec_p: '12.7cm両用砲・40mm機銃群', sec_s: '12.7cm両用砲・40mm機銃群' }, { build: mkBuild(1940, 360, [1100, 950, 1650], 'アイオワ級高速戦艦') }),
    neworleans_ca: { ...BASE_US_CA, name: 'ニューオーリンズ級重巡', note: '装甲防御を強化した条約型重巡。中央飛行機格納庫と前2・後1の三連装砲9門を装備。', build: mkBuild(1935, 195, [440, 380, 660], '新造重巡') },
    portland_ca: { ...BASE_US_CA, name: 'ポートランド級重巡', note: 'ノーザンプトン級を改良し防御力を高めた重巡。対空火器とレーダーの増設が進む。' },
    pensacola_ca: { ...BASE_US_CA, name: 'ペンサコーラ級重巡', layout: 'ca_us_4t', ecoKt: 15, cruiseKt: 21, maxKt: 29, aa: 16, buoyancy: 74, torpedoDefense: 1, airRadarNm: 40, gunPower: 45, note: '米海軍最初の条約型重巡。前部2基・後部2基の計4砲塔（連装＋三連装の背負い式）が特徴。', armament: { main: '20.3cm三連装×2・連装×2(10門)', aaGun: '12.7cm単装高角砲×8基(8門)', mg: '28mm四連装×4・20mm×8', torp: 'なし', depthCharge: 'なし' }, weaponLabels: { mg1: '前部20.3cm砲塔群', mg2: '3番20.3cm三連装砲', mg3: '後部20.3cm連装砲', sec_p: '12.7cm高角砲・20mm機銃', sec_s: '12.7cm高角砲・20mm機銃' }, build: mkBuild(1935, 180, [410, 350, 610], '新造ペンサコーラ級') },
    desmoines_ca: { ...BASE_US_CA, name: 'デモイン級重巡（自動装填砲）', maxKt: 31, aa: 32, buoyancy: 96, surfaceRadarNm: 26, airRadarNm: 75, gunPower: 64, gunPen: 19, note: '毎分10発の高速自動装填20.3cm三連装砲9門と3インチ両用速射砲群を搭載した戦後世代の重巡洋艦。', armament: { main: '20.3cm自動装填三連装砲×3基(9門)', aaGun: '12.7cm連装両用砲×6基(12門)', mg: '76mm連装速射砲×12基(24門)', torp: 'なし', depthCharge: 'なし' }, build: mkBuild(1945, 240, [560, 480, 840], 'デモイン級重巡') },
    atlanta_cl: mkClass('US', 'アトランタ級防空軽巡', 'CL', 'cl_aa', [16, 22, 30], [28, 8, 0, 0], [48, 1, 0], [22, 60], [27, 6, 44], ['aa_1944'], '前後ピラミッド状に12.7cm連装両用砲を計16門搭載した防空巡洋艦。', { main: '12.7cm連装両用砲×8基(16門)', aaGun: '主砲兼対空両用(16門)', mg: '28mm四連装×3・20mm×8', torp: '53cm四連装魚雷×2基(8門)', depthCharge: '投射機×2・爆雷24個' }, { mg1: '前部12.7cm連装両用砲', mg2: '後部12.7cm連装両用砲', sec_p: '28mm四連装・20mm機銃', sec_s: '28mm四連装・20mm機銃', torp1: '左舷53cm四連装魚雷', torp2: '右舷53cm四連装魚雷' }, { build: mkBuild(1940, 150, [310, 290, 460], '新造防空軽巡', 'us_5in38_fcs') }),
    porter_dd: { ...BASE_US_DD, name: 'ポーター級嚮導駆逐艦', maxKt: 32, aa: 14, buoyancy: 25, airRadarNm: 38, gunPower: 22, note: '水雷戦隊の旗艦として設計された大型嚮導駆逐艦。12.7cm連装砲4基8門の重砲装を持つ。', armament: { main: '12.7cm連装砲×4基(8門)', aaGun: 'なし（平射専用砲）', mg: '28mm四連装×2・20mm単装×6', torp: '53cm四連装魚雷×2基(8門)', depthCharge: 'K砲×4・爆雷軌条2(約36個)' }, weaponLabels: { mg1: '前部12.7cm連装砲', mg2: '後部12.7cm連装砲', sec_f: '28mm四連装機銃', sec_a: '20mm対空機銃', torp1: '1番53cm四連装魚雷', torp2: '2番53cm四連装魚雷' } },
    farragut_dd: { ...BASE_US_DD, name: 'ファラガット級駆逐艦', layout: 'dd_us_1f', ecoKt: 15, cruiseKt: 21, maxKt: 30, aa: 10, asw: 11, buoyancy: 20, airRadarNm: 32, note: '新型12.7cm単装両用砲を初めて採用した米近代駆逐艦の原型（1本煙突型）。', build: mkBuild(1935, 95, [175, 165, 265], '新造ファラガット級') },
    gridley_dd: { ...BASE_US_DD, name: 'グリッドレイ級駆逐艦', layout: 'dd_us_1f', maxKt: 32, aa: 10, buoyancy: 21, torpPower: 54, note: '機関出力強化と重雷装化を図った1本煙突の高速駆逐艦。' },
    benham_dd: { ...BASE_US_DD, name: 'ベンハム級駆逐艦', layout: 'dd_us_1f', maxKt: 31, aa: 11, buoyancy: 22, torpPower: 54, note: '高圧高温缶を採用した1本煙突駆逐艦。対空機銃と爆雷兵装を充実させている。' },
    benson_dd: { ...BASE_US_DD, name: 'ベンソン/グリーブス級', maxKt: 31, buoyancy: 23, surfaceRadarNm: 16, airRadarNm: 45, torpPower: 50, note: '缶室と機械室を交互配置し抗堪性を高めた2本煙突の主力艦隊駆逐艦。', armament: { main: '12.7cm単装両用砲×4基(4門)', aaGun: '主砲兼対空両用(4門)', mg: '20mm単装機銃×6挺', torp: '53cm五連装魚雷×2基(10門)', depthCharge: 'K砲×4・爆雷軌条2(約40個)' }, weaponLabels: { ...BASE_US_DD.weaponLabels, torp1: '1番53cm五連装魚雷', torp2: '2番53cm五連装魚雷' }, build: mkBuild(1939, 105, [190, 180, 290], '新造艦隊駆逐艦', 'us_5in38_fcs') },
    bagley_dd: { ...BASE_US_DD, name: 'バッグレイ級駆逐艦', layout: 'dd_us_1f', ecoKt: 15, cruiseKt: 21, maxKt: 30, aa: 10, buoyancy: 21, airRadarNm: 32, torpPower: 54, note: 'マハン級の機関とグリッドレイ級の雷装を組み合わせた1本煙突駆逐艦。' },
    fletcher_dd: { ...BASE_US_DD, name: 'フレッチャー級駆逐艦', maxKt: 32, aa: 16, asw: 14, buoyancy: 26, surfaceRadarNm: 20, airRadarNm: 50, gunPower: 19, torpPower: 50, note: '平甲板型船体と優れた対空・対潜・レーダー装備を誇る大戦後半の米標準駆逐艦。', armament: { main: '12.7cm単装両用砲×5基(5門)', aaGun: '主砲兼対空両用(5門)', mg: '40mm連装×2・20mm単装×6', torp: '53cm五連装魚雷×2基(10門)', depthCharge: 'K砲×6・爆雷軌条2(約50個)' }, weaponLabels: { ...BASE_US_DD.weaponLabels, sec_f: '前部40mm連装・20mm機銃', sec_a: '後部40mm連装・20mm機銃', torp1: '1番53cm五連装魚雷', torp2: '2番53cm五連装魚雷' }, build: mkBuild(1940, 105, [200, 190, 300], 'フレッチャー級駆逐艦') },
    buckley_de: mkClass('US', 'バックレイ級護衛駆逐艦(DE)', 'DD', 'pb', [13, 18, 22], [14, 20, 2, 0], [20, 0, 0], [18, 35], [11, 4, 24], ['asw_upgrade'], '船団護衛と潜水艦掃討に特化した量産型護衛駆逐艦。ヘッジホッグ前方投射対潜弾と高性能ソナーを備える。', { main: '7.6cm単装両用砲×3基(3門)', aaGun: '40mm連装×1・20mm×8', mg: '20mm単装機銃×8挺', torp: '53cm三連装魚雷×1基(3門)', depthCharge: 'ヘッジホッグ×1・K砲×8・爆雷軌条2' }, { mg1: '前部7.6cm両用砲', mg2: '後部7.6cm両用砲', sec_m: 'ヘッジホッグ・40mm機銃' }, { build: mkBuild(1943, 75, [145, 135, 220], 'バックレイ級護衛駆逐艦') }),
    apd_us: mkClass('US', '高速輸送艦(APD)', 'APD', 'pb', [15, 20, 25], [8, 8, 5, 4], [19, 0, 0], [0, 20], [9, 3, 0], ['aa_1944'], '旧式平甲板駆逐艦を改造し、上陸用舟艇4隻を搭載して海兵隊の奇襲揚陸を担う高速輸送艦。', { main: '10.2cm単装砲×4基(4門)', aaGun: 'なし', mg: '20mm単装機銃×5挺', torp: 'なし', depthCharge: 'K砲×2・爆雷軌条2(約24個)' }, { mg1: '前部10.2cm単装砲', mg2: '後部10.2cm単装砲', sec_m: '20mm対空機銃' }, { build: mkBuild(1941, 75, [140, 120, 210], '新造高速輸送艦', 'us_seabees_heavy') }),
    gato_ss: mkClass('US', 'ガトー級潜水艦', 'SS', 'ss', [12, 16, 21], [6, 0, 1, 0], [26, 0, 0], [18, 30], [7, 3, 58], [], 'SJ水上レーダー・優秀なソナー・大深度潜航耐圧殻を備えた米海軍主力艦隊潜水艦。魚雷24本を搭載。', { main: '7.6cm単装甲板砲×1門', aaGun: 'なし', mg: '20mm・12.7mm機銃×2', torp: '53cm魚雷発射管×10門（Mk14魚雷24本）', depthCharge: 'なし' }, { mg1: '7.6cm単装甲板砲', torp: '53cm前後魚雷発射管(10門)' }, { subCruiseKt: 8, subDeepKt: 3, torpCount: 24, batteryMax: 105, stealthBonus: 1.05, deepDiveBonus: 1.25, build: mkBuild(1939, 120, [210, 200, 300], 'ガトー級潜水艦') }),
    balao_ss: mkClass('US', 'バラオ級潜水艦', 'SS', 'ss', [12, 16, 21], [8, 0, 1, 0], [29, 0, 0], [20, 35], [9, 4, 60], [], '高張力鋼（HTS）の採用により試験潜航深度120m超を実現した米潜水艦の完成型。爆雷への耐性が極めて高い。', { main: '12.7cm単装甲板砲×1門', aaGun: 'なし', mg: '40mm・20mm機関砲×2', torp: '53cm魚雷発射管×10門（Mk18電動魚雷24本）', depthCharge: 'なし' }, { mg1: '12.7cm単装甲板砲', torp: '53cm前後魚雷発射管(10門)' }, { subCruiseKt: 8, subDeepKt: 4, torpCount: 24, batteryMax: 110, stealthBonus: 1.08, deepDiveBonus: 1.40, build: mkBuild(1943, 120, [220, 210, 310], 'バラオ級潜水艦') }),
    nautilus_ssn: mkClass('US', 'ノーチラス級原子力潜水艦', 'SS', 'ss', [16, 20, 23], [8, 0, 2, 0], [38, 0, 0], [24, 40], [0, 0, 74], [], '原子力推進機関により潜航状態のまま20ノット超の高速連続航行が可能な世界初の原子力潜水艦。', { main: 'なし', aaGun: 'なし', mg: 'なし', torp: '53cm艦首魚雷発射管×6門（音響誘導魚雷26本）', depthCharge: 'なし' }, { torp: '53cm艦首魚雷発射管(6門)' }, { subCruiseKt: 18, subDeepKt: 12, torpCount: 26, batteryMax: 999, stealthBonus: 1.18, deepDiveBonus: 1.55, build: mkBuild(1947, 260, [480, 360, 720], 'ノーチラス級原潜') }),
    s_boat_ss: mkClass('US', 'S級潜水艦（Sボート）', 'SS', 'ss', [10, 13, 15], [3, 0, 0, 0], [18, 0, 0], [0, 0], [6, 3, 46], [], '第一次大戦後に建造された旧式小型潜水艦。ソロモン戦線初期にはラバウル〜ブイン航路の哨戒・襲撃の主力を担った。', { main: '10.2cm単装甲板砲×1門', aaGun: 'なし', mg: '12.7mm機銃×1挺', torp: '53cm艦首魚雷発射管×4門（Mk10魚雷12本）', depthCharge: 'なし' }, { mg1: '10.2cm単装甲板砲', torp: '53cm艦首魚雷発射管(4門)' }, { subCruiseKt: 6, subDeepKt: 3, torpCount: 12, batteryMax: 80, stealthBonus: 1.12, deepDiveBonus: 0.92, build: mkBuild(1935, 90, [145, 130, 215], '新造S級潜水艦') }),
    maiale_ss: mkClass('IT', 'マイアーレ（人間魚雷SLC）', 'SS', 'ss_midget', [4, 5, 5], [0, 0, 0, 0], [5, 0, 0], [0, 0], [0, 0, 82], [], 'イタリア海軍第10軽艇隊（デチマ・マス）が運用する低速人間魚雷。敵泊地へ潜入し停泊艦の艦底へ300kg時限式吸着爆雷を仕掛ける。', { main: 'なし', aaGun: 'なし', mg: 'なし', torp: '300kg時限式吸着爆雷×1基', depthCharge: 'なし' }, { torp: '300kg時限式吸着爆雷' }, { isMidget: true, isLimpet: true, subCruiseKt: 4, subDeepKt: 2, torpCount: 1, batteryMax: 40, stealthBonus: 1.60, deepDiveBonus: 0.85, build: mkBuild(1939, 30, [45, 60, 80], 'マイアーレ人間魚雷', 'jp_midget_sub') })
  };

  const REFIT_PRESETS = {
    cv_flush_deck: { label: '一段全通甲板大改装（正規空母化）', kind: 'refit', deltaCruiseKt: 2, deltaMaxKt: 2, deltaAa: 6, deltaAsw: 1, deltaCargo: 0, deltaAirCap: 12, secGunLabel: '12.7cm連装高角砲・25mm機銃', convertMap: { akagi_3deck_cv: 'akagi_cv', kaga_3deck_cv: 'kaga_cv' } },
    bb_fast_refit: { label: '第二次近代化改装（機関換装・高速戦艦化）', kind: 'refit', deltaCruiseKt: 2, deltaMaxKt: 3, deltaAa: 4, deltaAsw: 0, deltaCargo: 0, deltaAirCap: 1, convertMap: { kongo_1935_bb: 'kongo_bb' } },
    ca_20cm_refit: { label: '20.3cm主砲換装（重巡洋艦化）', kind: 'refit', deltaCruiseKt: 0, deltaMaxKt: 0, deltaAa: 0, deltaAsw: 0, deltaCargo: 0, deltaGunPower: 8, deltaGunPen: 5, convertMap: { mogami_cl: 'mogami_ca' } },
    apd_transport: { label: '高速輸送艦改装(APD)', kind: 'refit', deltaCruiseKt: -1, deltaMaxKt: -5, deltaAa: 2, deltaAsw: 0, deltaCargo: 4, deltaLandingCraft: 3 },
    aa_1943: { label: '1943年型対空兵装強化', kind: 'refit', deltaCruiseKt: 0, deltaAa: 6, deltaAsw: 0, deltaCargo: 0, secGunLabel: '25mm三連装機銃増設' },
    aa_1944: { label: '1944年型対空機銃増設', kind: 'refit', deltaCruiseKt: 0, deltaAa: 10, deltaAsw: 0, deltaCargo: 0, secGunLabel: '25mm三連装機銃群' },
    asw_upgrade: { label: '対潜爆雷・電探強化', kind: 'refit', deltaCruiseKt: 0, deltaAa: 2, deltaAsw: 8, deltaCargo: 0 },
    aa_defense: { label: '自衛用対空機銃装備', kind: 'fieldMod', deltaCruiseKt: 0, deltaAa: 4, deltaAsw: 0, deltaCargo: -1, secGunLabel: '25mm連装機銃' }
  };

  const getShipAppliedMods = (ship) => Array.from(new Set([...(ship?.mods || []), ...(ship?.refits || []), ...(ship?.fieldMods || [])]));

  function createShipParts(classKey, mods = []) {
    const base = SHIP_CLASSES[classKey], tpl = LAYOUT_TEMPLATES[base?.layout || 'dd'] || LAYOUT_TEMPLATES.dd;
    const wLabels = base?.weaponLabels || {}, refitSec = (mods || []).map((mk) => REFIT_PRESETS[mk]?.secGunLabel).find(Boolean);
    return tpl.map(([id, fallback, type, pos, side, armor]) => ({ id, label: type === 'secGun' && refitSec ? refitSec : (wLabels[id] || fallback), type, pos, side, armor, hp: 100, fire: 0, flood: 0, submerged: false }));
  }

  function ensureShipState(ship) {
    if (!ship) return null;
    if (!Array.isArray(ship.refits)) ship.refits = (ship.mods || []).filter((m) => REFIT_PRESETS[m]?.kind !== 'fieldMod');
    if (!Array.isArray(ship.fieldMods)) ship.fieldMods = (ship.mods || []).filter((m) => REFIT_PRESETS[m]?.kind === 'fieldMod');
    ship.mods = getShipAppliedMods(ship);
    if (!ship.equipment || typeof ship.equipment !== 'object') {
      ship.equipment = { surfaceRadar: ship.surfaceRadarNm !== undefined ? { rangeNm: ship.surfaceRadarNm } : null, airRadar: ship.airRadarNm !== undefined ? { rangeNm: ship.airRadarNm } : null };
    }
    ship.parts = Array.isArray(ship.parts) && ship.parts.length ? ship.parts.map((p) => ({ ...p })) : createShipParts(ship.classKey, ship.mods);
    const sc = SHIP_CLASSES[ship.classKey];
    if (sc?.role === 'SS') {
      if (typeof ship.torpCount !== 'number') ship.torpCount = sc.torpCount ?? 12;
      if (typeof ship.midgetCount !== 'number') ship.midgetCount = ship.hasMidget ? 1 : 0;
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

  const INITIAL_FLEET_DEFS = [
    fDef('jp_3rd_fleet', '第三艦隊（空母機動部隊本隊）', '機動部隊本隊', 'JP', 'CV', 'ring', -4.85, 158.60, 'cruise', true, 1600, 1900, 13, 1.8,
      [s('翔鶴', 'shokaku_cv', [], { airRadarNm: 30, airUnits: { zero_21: 27, val_11: 27, kate_12: 18 } }), s('瑞鶴', 'shokaku_cv', [], { airUnits: { zero_21: 27, val_11: 26, kate_12: 18 } }), s('秋雲', 'kagero_dd'), s('夕雲', 'yugumo_dd'), s('巻雲', 'yugumo_dd'), s('風雲', 'yugumo_dd'), s('初風', 'kagero_dd'), s('秋月', 'akizuki_dd')]),
    fDef('jp_3rd_vanguard', '第三艦隊（前衛部隊）', '機動前衛部隊', 'JP', 'BB', 'line_ahead', -5.25, 158.95, 'cruise', true, 1800, 2100, 14, 1.8,
      [s('比叡', 'kongo_bb'), s('霧島', 'kongo_bb'), s('熊野', 'mogami_ca'), s('鈴谷', 'mogami_ca'), s('筑摩', 'tone_ca'), s('長良', 'nagara_cl'), s('野分', 'kagero_dd'), s('舞風', 'kagero_dd'), s('谷風', 'kagero_dd')]),
    fDef('jp_ryujo_det', '機動部隊支隊（龍驤分派隊）', '龍驤分派隊', 'JP', 'CV', 'double_column', -6.15, 159.35, 'cruise', true, 1100, 1300, 9, 1.8,
      [s('龍驤', 'ryujo_cv', [], { airUnits: { zero_21: 24, kate_12: 9 } }), s('利根', 'tone_ca'), s('天津風', 'kagero_dd'), s('時津風', 'kagero_dd')]),
    fDef('jp_2nd_fleet', '第二艦隊（前進部隊）', '前進部隊', 'JP', 'CA', 'line_ahead', -5.55, 157.85, 'cruise', true, 2500, 2950, 18, 1.8,
      [s('愛宕', 'takao_ca'), s('高雄', 'takao_ca'), s('妙高', 'myoko_ca'), s('羽黒', 'myoko_ca'), s('摩耶', 'takao_early_ca'), s('由良', 'nagara_cl'), s('千歳', 'chitose_cs', [], { airUnits: { jake_0: 8, f1m2_pete: 8 } }), s('黒潮', 'kagero_dd'), s('親潮', 'kagero_dd'), s('早潮', 'kagero_dd'), s('峯雲', 'asashio_dd'), s('夏雲', 'asashio_dd'), s('朝雲', 'asashio_dd'), s('村雨', 'shiratsuyu_dd'), s('五月雨', 'shiratsuyu_dd'), s('春雨', 'shiratsuyu_dd')]),
    fDef('jp_mutsu_support', '支援隊（戦艦陸奥隊）', '陸奥支援隊', 'JP', 'BB', 'double_column', -4.45, 157.60, 'eco', true, 900, 1300, 9, 1.8,
      [s('陸奥', 'nagato_bb'), s('嵐', 'kagero_dd'), s('萩風', 'kagero_dd')], { waterPct: 92 }),
    fDef('jp_reinforce', 'ガダルカナル増援船団', '増援船団', 'JP', 'TP', 'double_column', -6.40, 157.20, 'cruise', true, 1650, 1900, 12, 1.7,
      [s('ぼすとん丸', 'tp_transport'), s('大福丸', 'tp_transport'), s('金龍丸', 'tp_transport'), s('神通', 'sendai_cl'), s('陽炎', 'kagero_dd'), s('磯風', 'kagero_dd'), s('海風', 'shiratsuyu_dd'), s('江風', 'shiratsuyu_dd'), s('涼風', 'shiratsuyu_dd'), s('睦月', 'mutsuki_dd'), s('弥生', 'mutsuki_dd'), s('卯月', 'mutsuki_dd'), s('哨戒艇1号', 'pb_patrol'), s('哨戒艇2号', 'pb_patrol'), s('哨戒艇34号', 'pb_patrol'), s('哨戒艇35号', 'pb_patrol')],
      { cargoLoad: { fuel: 200, ammo: 450, food: 500, water: 200, cement: 350 } }),
    fDef('jp_8th_fleet', '第八艦隊（外南洋部隊主隊）', '第八艦隊', 'JP', 'CA', 'echelon', -7.02, 156.22, 'cruise', true, 1050, 1250, 8, 1.8,
      [s('鳥海', 'takao_early_ca'), s('天龍', 'tenryu_cl'), s('夕張', 'yubari_cl'), s('追風', 'kamikaze_dd')]),
    fDef('jp_cruiser_div6', '第六戦隊（機動支援隊）', '第六戦隊', 'JP', 'CA', 'line_ahead', -6.72, 156.55, 'cruise', true, 1100, 1300, 8, 1.8,
      [s('青葉', 'aoba_ca'), s('衣笠', 'aoba_ca'), s('古鷹', 'furutaka_ca')]),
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
    fDef('jp_sub_i25', '伊25潜水艦（先遣支隊・南方哨戒）', '伊25潜', 'JP', 'SS', 'double_column', -12.20, 164.30, 'cruise', true, 900, 1000, 4, 1.6,
      [s('伊25', 'i_boat_ss', [], { airUnits: { e14y_glenn: 1 } })], { subDepth: 'periscope', batteryPct: 95 }),
    fDef('us_tf11', '第11任務部隊（TF11・サラトガ基幹）', 'TF11', 'US', 'CV', 'ring', -9.35, 163.20, 'cruise', true, 2200, 2600, 16, 1.8,
      [s('サラトガ', 'lexington_cv', [], { airUnits: { f4f_4: 31, sbd_3: 36, tbf_1: 15 } }), s('ミネアポリス', 'neworleans_ca'), s('ニューオーリンズ', 'neworleans_ca'), s('フェルプス', 'porter_dd'), s('ファラガット', 'farragut_dd'), s('ウォーデン', 'farragut_dd'), s('マクドノー', 'farragut_dd'), s('デール', 'farragut_dd')]),
    fDef('us_tf16', '第16任務部隊（TF16・エンタープライズ基幹）', 'TF16', 'US', 'CV', 'ring', -9.85, 163.75, 'cruise', false, 2300, 2700, 17, 1.8,
      [s('エンタープライズ', 'yorktown_cv', [], { airUnits: { f4f_4: 27, sbd_3: 36, tbf_1: 14 } }), s('ノースカロライナ', 'nc_bb'), s('ポートランド', 'portland_ca'), s('アトランタ', 'atlanta_cl'), s('バルチ', 'porter_dd'), s('モーリー', 'gridley_dd'), s('エルレット', 'benham_dd'), s('ベンハム', 'benham_dd'), s('モンセン', 'benson_dd'), s('グレイソン', 'benson_dd')]),
    fDef('us_tf18', '第18任務部隊（TF18・ワスプ基幹・エファテ回航中）', 'TF18', 'US', 'CV', 'ring', -13.60, 165.40, 'cruise', true, 1250, 2500, 17, 1.8,
      [s('ワスプ', 'wasp_cv', [], { airUnits: { f4f_4: 29, sbd_3: 36, tbf_1: 12 } }), s('サンフランシスコ', 'neworleans_ca'), s('ソルトレイクシティ', 'pensacola_ca'), s('サンフアン', 'atlanta_cl'), s('ファーレンホルト', 'benson_dd'), s('アーロン・ワード', 'benson_dd'), s('ブキャナン', 'benson_dd'), s('ラング', 'benham_dd'), s('スタック', 'benham_dd'), s('スターット', 'benham_dd'), s('セルフリッジ', 'porter_dd')],
      { waterPct: 78, waypoints: [[-15.10, 166.65], [-16.55, 168.00]], withdrawDest: 'エファテ・ヌメア方面' }),
    fDef('us_tf62_screen', 'ガダルカナル警戒部隊', 'ガ島警戒隊', 'US', 'DD', 'line_ahead', -9.28, 160.02, 'cruise', false, 800, 1000, 7, 1.8,
      [s('ブルー', 'bagley_dd'), s('ヘンリー', 'bagley_dd'), s('コルホーン', 'apd_us'), s('リトル', 'apd_us')]),
    fDef('us_sub_s38', 'S-38潜水艦（第42潜水隊）', 'S-38潜', 'US', 'SS', 'double_column', -7.45, 156.45, 'cruise', true, 550, 650, 3, 1.5,
      [s('S-38', 's_boat_ss')], { subDepth: 'periscope', batteryPct: 90 }),
    fDef('us_sub_s44', 'S-44潜水艦（第42潜水隊）', 'S-44潜', 'US', 'SS', 'double_column', -5.45, 153.20, 'cruise', true, 550, 650, 3, 1.5,
      [s('S-44', 's_boat_ss')], { subDepth: 'periscope', batteryPct: 90 })
  ];

  const canRoleCounterFlood = (role) => Boolean(SHIP_ROLE_DEFS[role]?.canCounterFlood);
  const isAdjacentPos = (a, b) => (a === 'fore' && b === 'mid') || (a === 'mid' && (b === 'fore' || b === 'aft')) || (a === 'aft' && b === 'mid');
  const getStructuralSinkThreshold = (buoyancy) => (buoyancy || 35) <= 30 ? 60 : (buoyancy || 35) <= 55 ? 48 : 38;
  const getAliveShips = (fleet) => (fleet?.ships || []).filter((sh) => !sh.sunk);
  const pickRandomShip = (ships) => { const c = (ships || []).filter((sh) => !sh.sunk); return c.length ? c[Math.floor(Math.random() * c.length)] : null; };
  const pickWeightedShip = (ships, weightFn) => {
    const pool = [];
    (ships || []).forEach((sh) => { if (!sh.sunk) { const w = weightFn(SHIP_CLASSES[sh.classKey]?.role || 'DD'); for (let i = 0; i < w; i++) pool.push(sh); } });
    return pool[Math.floor(Math.random() * pool.length)] || null;
  };

  function inferFleetTypeFromShips(ships) {
    const roles = (ships || []).filter((sh) => !sh.sunk).map((sh) => SHIP_CLASSES[sh.classKey]?.role || 'DD');
    if (!roles.length) return 'DD';
    if (roles.every((r) => r === 'SS')) return 'SS';
    for (const r of ['CV', 'TP', 'BB', 'CA', 'CL', 'CS', 'AV', 'APD', 'PB', 'DD']) {
      if (roles.includes(r)) return r === 'CS' || r === 'AV' ? 'CA' : r === 'APD' || r === 'PB' ? 'DD' : r;
    }
    return 'DD';
  }

  let splitSeq = 1;
  function splitFleet(sourceFleet, selectedIndices, battleState = null) {
    if (!sourceFleet) return { ok: false, reason: '分離元の艦隊が見つかりません。' };
    if (sourceFleet.withdrawDest) return { ok: false, reason: '戦域離脱指令中の艦隊は分離できません。' };
    const alive = getAliveShips(sourceFleet);
    if (alive.length < 2) return { ok: false, reason: '稼働艦が1隻のみの艦隊は分離できません。' };
    const idxSet = new Set((selectedIndices || []).map(Number).filter((i) => Number.isInteger(i) && i >= 0 && i < alive.length));
    if (idxSet.size <= 0) return { ok: false, reason: '分派する艦艇を1隻以上選択してください。' };
    if (idxSet.size >= alive.length) return { ok: false, reason: '本隊にも最低1隻の艦艇を残す必要があります。' };

    const detachedShips = [], keptShips = [];
    alive.forEach((sh, idx) => (idxSet.has(idx) ? detachedShips : keptShips).push(sh));
    const sunkShips = (sourceFleet.ships || []).filter((sh) => sh.sunk);
    sourceFleet.ships = [...keptShips, ...sunkShips];

    const ratio = detachedShips.length / alive.length;
    const detMaxFuel = Math.max(120, Math.round((sourceFleet.maxFuel || 1000) * ratio));
    const detFuel = Math.min(detMaxFuel, Math.round((sourceFleet.fuel || 0) * ratio));
    sourceFleet.maxFuel = Math.max(120, (sourceFleet.maxFuel || 1000) - detMaxFuel);
    sourceFleet.fuel = Math.max(0, Math.min(sourceFleet.maxFuel, (sourceFleet.fuel || 0) - detFuel));

    const detBaseFuelPerHour = Math.max(1, Math.round((sourceFleet.baseFuelPerHour || 10) * ratio));
    sourceFleet.baseFuelPerHour = Math.max(1, (sourceFleet.baseFuelPerHour || 10) - detBaseFuelPerHour);

    let detCargo = null;
    if (sourceFleet.cargoLoad) {
      detCargo = {};
      Object.entries(sourceFleet.cargoLoad).forEach(([k, val]) => {
        const moveAmt = Math.round((val || 0) * ratio);
        detCargo[k] = moveAmt;
        sourceFleet.cargoLoad[k] = Math.max(0, (val || 0) - moveAmt);
      });
    }

    let detTroops = null;
    if (Array.isArray(sourceFleet.troopLoad) && sourceFleet.troopLoad.length > 0) {
      const moveCount = Math.max(1, Math.round(sourceFleet.troopLoad.length * ratio));
      if (moveCount < sourceFleet.troopLoad.length) {
        detTroops = sourceFleet.troopLoad.splice(0, moveCount);
      }
    }

    const safeOff = [[0.03, 0.03], [-0.03, 0.03], [0.03, -0.03], [-0.03, -0.03], [0.05, 0], [0, 0]].find(([dLat, dLon]) => !global.SolomonMap?.isPointOnLand?.(sourceFleet.lat + dLat, sourceFleet.lon + dLon, battleState?.bases)) || [0, 0];
    const detType = inferFleetTypeFromShips(detachedShips);
    const detNum = splitSeq++;
    const detShort = `${sourceFleet.short}分派${detNum}`;
    const detName = `${sourceFleet.name}（分遣隊#${detNum}）`;
    const newFleet = fDef(
      `${sourceFleet.id}_split_${Date.now()}_${detNum}`, detName, detShort, sourceFleet.owner, detType,
      detType === 'CV' ? 'ring' : 'double_column',
      Number((sourceFleet.lat + safeOff[0]).toFixed(4)), Number((sourceFleet.lon + safeOff[1]).toFixed(4)),
      sourceFleet.speedMode || 'cruise', sourceFleet.radioSilence !== false,
      detFuel, detMaxFuel, detBaseFuelPerHour, sourceFleet.maxFuelMultiplier || 1.8, detachedShips,
      {
        maxShips: sourceFleet.maxShips || FLEET_SIZE_RULES.defaultMaxShips,
        ammoPct: sourceFleet.ammoPct ?? 100,
        waterPct: sourceFleet.waterPct ?? 100,
        cargoLoad: detCargo,
        troopLoad: detTroops,
        waypoints: [],
        collisionIsland: null
      }
    );
    if (detType === 'SS') {
      newFleet.subDepth = sourceFleet.subDepth || 'periscope';
      newFleet.batteryPct = sourceFleet.batteryPct ?? 100;
      newFleet.batteryMax = sourceFleet.batteryMax || 100;
    }
    global.SolomonLogistics?.ensureFleetIntel?.(newFleet);
    if (Array.isArray(battleState?.fleets)) battleState.fleets.push(newFleet);

    return { ok: true, newFleet, detachedNames: detachedShips.map((sh) => sh.name) };
  }

  function mergeFleets(targetFleet, donorFleet, battleState = null) {
    if (!targetFleet || !donorFleet || targetFleet.id === donorFleet.id) return { ok: false, reason: '統合対象の艦隊が正しく選択されていません。' };
    if (targetFleet.owner !== donorFleet.owner) return { ok: false, reason: '異なる陣営の艦隊とは統合できません。' };
    if (targetFleet.withdrawDest || donorFleet.withdrawDest) return { ok: false, reason: '戦域離脱指令中の艦隊は統合できません。' };

    const targetAlive = getAliveShips(targetFleet), donorAlive = getAliveShips(donorFleet);
    if (!targetAlive.length || !donorAlive.length) return { ok: false, reason: '稼働艦が存在しない艦隊は統合できません。' };

    const isTargetSub = targetFleet.type === 'SS', isDonorSub = donorFleet.type === 'SS';
    if (isTargetSub !== isDonorSub) return { ok: false, reason: '水上艦隊と潜水艦部隊は統合できません。' };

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
      if (!targetFleet.cargoLoad) targetFleet.cargoLoad = { fuel: 0, ammo: 0, food: 0, water: 0, cement: 0 };
      Object.entries(donorFleet.cargoLoad).forEach(([k, v]) => { targetFleet.cargoLoad[k] = (targetFleet.cargoLoad[k] || 0) + (v || 0); });
    }
    if (Array.isArray(donorFleet.troopLoad) && donorFleet.troopLoad.length) {
      if (!Array.isArray(targetFleet.troopLoad)) targetFleet.troopLoad = [];
      targetFleet.troopLoad.push(...donorFleet.troopLoad);
    }

    targetFleet.ships = [...(targetFleet.ships || []), ...(donorFleet.ships || [])];
    targetFleet.type = inferFleetTypeFromShips(targetFleet.ships);

    if (Array.isArray(battleState?.airFlights)) {
      battleState.airFlights.forEach((fl) => {
        if (fl.originType === 'fleet' && fl.originId === donorFleet.id) fl.originId = targetFleet.id;
      });
    }
    if (Array.isArray(battleState?.fleets)) {
      battleState.fleets = battleState.fleets.filter((fl) => fl.id !== donorFleet.id);
    }
    return { ok: true, mergedCount: donorAlive.length, donorName: donorFleet.short };
  }

  function getShipEffectiveStats(ship, factionState = null) {
    if (!ship.parts?.length) ensureShipState(ship);
    const base = SHIP_CLASSES[ship?.classKey] || { name: '不明艦', role: 'DD', ecoKt: 14, cruiseKt: 18, maxKt: 24, aa: 4, asw: 4, cargo: 0, landingCraftCap: 0, buoyancy: 24, torpedoDefense: 0, airCap: 0, surfaceRadarNm: 0, airRadarNm: 0, gunPower: 12, gunPen: 4, torpPower: 0 };
    const mods = getShipAppliedMods(ship);
    let aa = base.aa || 0, asw = base.asw || 0, cargo = base.cargo || 0, landingCraftCap = base.landingCraftCap || 0, airCap = base.airCap || 0, dKtMod = 0, dMaxKtMod = 0, dGunPower = 0, dGunPen = 0;
    mods.forEach((mk) => {
      const m = REFIT_PRESETS[mk]; if (!m) return;
      const dKt = m.deltaCruiseKt || 0;
      dKtMod += dKt; dMaxKtMod += m.deltaMaxKt !== undefined ? m.deltaMaxKt : dKt;
      aa += m.deltaAa || 0; asw += m.deltaAsw || 0; cargo += m.deltaCargo || 0; landingCraftCap += m.deltaLandingCraft || 0; airCap += m.deltaAirCap || 0;
      dGunPower += m.deltaGunPower || 0; dGunPen += m.deltaGunPen || 0;
    });
    landingCraftCap = Math.max(0, landingCraftCap - (ship.landingCraftLost || 0));
    if (factionState?.techBonuses) {
      aa = Math.round(aa * (factionState.techBonuses.shipAaMul || 1));
      asw = Math.round(asw * (factionState.techBonuses.shipAswMul || 1));
    }

    const parts = ship.parts, byType = (t) => parts.filter((p) => p.type === t);
    const engines = byType('engine'), gens = byType('generator'), propPart = byType('propulsion')[0];
    const mainGuns = byType('mainGun'), secGuns = byType('secGun'), torps = byType('torpedo'), hangars = byType('hangar'), bridges = byType('bridge');

    const engineRatio = engines.length ? engines.reduce((a, p) => a + (p.hp > 0 ? Math.max(0.25, p.hp / 100) : 0), 0) / engines.length : 1;
    const powerRatio = gens.length ? gens.reduce((a, p) => a + (!p.submerged && p.hp > 0 ? (p.hp >= 50 ? 1 : 0.5) : 0), 0) / gens.length : 1;
    const rudderBroken = Boolean(propPart && propPart.hp <= 0);
    const propFactor = rudderBroken ? 0.35 : (propPart && propPart.hp <= 60 ? 0.72 : 1);

    let portFlood = 0, stbdFlood = 0, totalFlood = 0, fireCount = 0, destroyedCount = 0;
    parts.forEach((p) => {
      if (p.hp <= 0) destroyedCount++;
      if (p.fire > 0) fireCount += p.fire;
      if (p.flood > 0) { const fVal = p.flood * 9; totalFlood += fVal; if (p.side === 'port') portFlood += fVal; else if (p.side === 'starboard') stbdFlood += fVal; }
    });

    const maxBuoyancy = base.buoyancy || 35;
    const remainingBuoyancy = Math.max(0, Math.round(maxBuoyancy - totalFlood - (ship.counterFloodCount || 0) * (maxBuoyancy * 0.14)));
    const effectiveList = Math.round(((((stbdFlood - portFlood) / Math.max(15, maxBuoyancy)) * 45) / (1 + (ship.counterFloodCount || 0) * 1.1)) * 10) / 10;
    ship.listDeg = effectiveList;
    const absList = Math.abs(effectiveList);

    const speedFactor = engineRatio * propFactor * Math.max(0.4, 1 - (totalFlood / Math.max(20, maxBuoyancy)) * 0.65);
    const nominalMax = Math.max(4, (base.maxKt || 24) + dMaxKtMod), nominalCruise = Math.max(4, (base.cruiseKt || 18) + dKtMod), nominalEco = Math.max(3, (base.ecoKt || 14) + dKtMod);
    const curMaxKt = engineRatio <= 0 ? 0 : Math.max(2, Math.round(nominalMax * speedFactor));
    const curCruiseKt = engineRatio <= 0 ? 0 : Math.max(2, Math.min(curMaxKt, Math.round(nominalCruise * speedFactor)));
    const curEcoKt = engineRatio <= 0 ? 0 : Math.max(2, Math.min(curCruiseKt, Math.round(nominalEco * speedFactor)));
    const subCruiseKt = engineRatio <= 0 ? 0 : Math.max(2, Math.round((base.subCruiseKt || 7) * speedFactor));
    const subDeepKt = engineRatio <= 0 ? 0 : Math.max(1, Math.round((base.subDeepKt || 3) * speedFactor));

    const gunBlockedByList = absList >= 12;
    const deckParts = hangars.length ? hangars : byType('hull');
    const canOperateAircraft = airCap > 0 && absList < 12 && deckParts.some((p) => p.hp > 20 && p.fire < 2);
    const activeMainGuns = mainGuns.filter((p) => p.hp > 0).length, activeSecGuns = secGuns.filter((p) => p.hp > 0).length, activeTorps = torps.filter((p) => p.hp > 0).length;

    const effectiveAa = gunBlockedByList ? Math.round(aa * 0.25) : Math.max(0, Math.round(aa * (secGuns.length ? activeSecGuns / secGuns.length : 1) * (0.55 + powerRatio * 0.45)));
    const mainRatio = mainGuns.length ? activeMainGuns / mainGuns.length : (secGuns.length ? activeSecGuns / secGuns.length : 0);
    const effectiveGunPower = gunBlockedByList ? 0 : Math.round(((base.gunPower || 10) + dGunPower) * mainRatio * (0.65 + powerRatio * 0.35));
    const torpStockOk = base.role !== 'SS' || (ship.torpCount ?? 0) > 0;
    const effectiveTorpPower = (!gunBlockedByList && torps.length && activeTorps > 0 && torpStockOk) ? Math.round((base.torpPower || 45) * (activeTorps / torps.length)) : 0;

    const bridgeDamaged = bridges.some((p) => p.hp <= 40), radarActive = !bridgeDamaged && powerRatio >= 0.5;
    const rawSurfaceRadar = ship.equipment?.surfaceRadar?.rangeNm ?? ship.surfaceRadarNm ?? base.surfaceRadarNm ?? 0;
    const rawAirRadar = ship.equipment?.airRadar?.rangeNm ?? ship.airRadarNm ?? base.airRadarNm ?? 0;

    const baseArm = base.armament || { main: 'なし', aaGun: 'なし', mg: 'なし', torp: 'なし', depthCharge: 'なし' };
    const armament = {
      ...baseArm,
      mg: mods.includes('aa_1944') || mods.includes('aa_1943') ? `${baseArm.mg}＋機銃増設` : baseArm.mg,
      depthCharge: mods.includes('asw_upgrade') ? (baseArm.depthCharge === 'なし' ? '爆雷投射機・爆雷増備' : `${baseArm.depthCharge}＋爆雷増備`) : baseArm.depthCharge
    };

    const [condition, severity] = ship.sunk ? ['撃沈', 4]
      : (fireCount >= 3 || absList >= 15 || remainingBuoyancy <= maxBuoyancy * 0.28 || engineRatio <= 0.3 || rudderBroken) ? ['大破', 3]
      : (fireCount > 0 || totalFlood > 0 || destroyedCount > 0 || absList >= 8) ? ['中破', 2]
      : parts.some((p) => p.hp < 100) ? ['小破', 1] : ['無傷', 0];

    return {
      name: ship.name || base.name, className: base.name, role: base.role, layout: base.layout || 'dd',
      isSub: base.role === 'SS', isMidget: Boolean(base.isMidget), isCargoSub: Boolean(base.isCargoSub), isLimpet: Boolean(base.isLimpet),
      nominalMaxKt: nominalMax, ecoKt: curEcoKt, cruiseKt: curCruiseKt, maxKt: curMaxKt, subCruiseKt, subDeepKt,
      aa: effectiveAa, asw, cargo, landingCraftCap, airCap, surfaceRadarNm: radarActive ? rawSurfaceRadar : 0, airRadarNm: radarActive ? rawAirRadar : 0,
      gunPower: effectiveGunPower, gunPen: (base.gunPen || 5) + dGunPen, torpPower: effectiveTorpPower, torpCount: ship.torpCount ?? 0,
      stealthBonus: base.stealthBonus || 1.0, deepDiveBonus: base.deepDiveBonus || 1.0,
      listDeg: effectiveList, absList, gunBlockedByList, rudderBroken, powerRatio, engineRatio, fireCount, totalFlood, remainingBuoyancy, maxBuoyancy,
      activeMainGuns, totalMainGuns: mainGuns.length, activeSecGuns, totalSecGuns: secGuns.length,
      activeTorps, totalTorps: torps.length, canOperateAircraft, armament, condition, severity, bridgeDamaged
    };
  }

  function checkAndApplySinking(ship, base, stats, logs, pastTense = true) {
    const avgHp = ship.parts.reduce((a, p) => a + p.hp, 0) / Math.max(1, ship.parts.length);
    const sinkThreshold = getStructuralSinkThreshold(base.buoyancy);
    if (stats.remainingBuoyancy > 0 && stats.absList < 26 && avgHp >= sinkThreshold) return false;
    ship.sunk = true;
    ship.sunkReason = base.role === 'SS' ? '耐圧殻破壊により圧壊沈没' : (avgHp < sinkThreshold ? '船体構造破壊により大破沈没' : stats.absList >= 26 ? '大傾斜により転覆沈没' : '予備浮力喪失により沈没');
    logs.push(`【${pastTense ? '撃沈' : '沈没'}】${ship.name}は${ship.sunkReason}しました${pastTense ? '！' : '。'}`);
    return true;
  }

  function updateGeneratorsByFlooding(ship, base, logs, allowRecovery = false) {
    const floodThreshold = ['BB', 'CV', 'CA'].includes(base.role) ? 3 : 2;
    const midFlood = ship.parts.filter((p) => p.pos === 'mid').reduce((a, p) => a + p.flood, 0);
    ship.parts.filter((p) => p.type === 'generator').forEach((g) => {
      if (!g.submerged && midFlood >= floodThreshold) { g.submerged = true; logs.push(`・${ship.name}の${g.label}が浸水により水没停止！`); }
      else if (allowRecovery && g.submerged && midFlood <= 1 && Math.random() < 0.25) { g.submerged = false; logs.push(`・${ship.name}の${g.label}が排水により復旧。`); }
    });
  }

  function applyHitToShip(ship, hitSpec) {
    if (!ship.parts?.length) ensureShipState(ship);
    if (ship.sunk) return [];
    const base = SHIP_CLASSES[ship.classKey] || { role: 'DD', torpedoDefense: 0, buoyancy: 28 };
    const logs = [], kind = hitSpec?.kind || 'bomb', pen = hitSpec?.penetration || 8, power = hitSpec?.power || 35;
    const hullScale = Math.max(0.72, Math.min(1.95, 56 / Math.max(20, base.buoyancy || 38)));
    const isUnderwater = ['torpedo', 'nearMiss', 'depthCharge', 'limpet'].includes(kind);
    const candidates = ship.parts.filter((p) => !isUnderwater || ['hull', 'engine', 'magazine', 'propulsion', 'generator'].includes(p.type));
    const activeCands = candidates.filter((p) => p.hp > 0);
    const target = pickRandomShip(activeCands.length ? activeCands : candidates) || ship.parts[0];
    if (!target) return logs;

    const partFragility = PART_TYPES[target.type]?.fragility || 1.0;
    const spreadBlast = (baseDmg) => {
      const splash = pickRandomShip(ship.parts.filter((p) => p !== target && p.pos === target.pos && p.hp > 0));
      if (!splash) return;
      splash.hp = Math.max(0, splash.hp - Math.max(6, Math.round(baseDmg * (0.28 + Math.random() * 0.20) * (PART_TYPES[splash.type]?.fragility || 1.0))));
      if (splash.hp === 0) logs.push(`・爆風・破片により${ship.name}の${splash.label}も破壊！`);
    };

    if (kind === 'torpedo' || kind === 'limpet') {
      const dmg = Math.max(24, Math.round(power * (1 - (base.torpedoDefense || 0) * 0.11) * hullScale * partFragility));
      target.hp = Math.max(0, target.hp - dmg);
      target.flood = Math.min(2, target.flood + (dmg >= 36 ? 2 : 1));
      logs.push(`${ship.name}の${target.label}に${kind === 'limpet' ? '吸着爆雷が炸裂' : '魚雷命中'}（浸水発生・健全度${target.hp}%）！`);
      spreadBlast(dmg);
      if (target.type === 'magazine' && dmg >= 44 && Math.random() < 0.48) {
        ship.sunk = true; ship.sunkReason = '弾薬庫誘爆（雷撃）';
        return [...logs, `【轟沈】${ship.name}の${target.label}が誘爆し大爆発！`];
      }
    } else if (kind === 'depthCharge') {
      const dmg = Math.max(20, Math.round(power * hullScale * partFragility));
      target.hp = Math.max(0, target.hp - dmg);
      target.flood = Math.min(2, target.flood + (dmg >= 34 ? 2 : 1));
      logs.push(`${ship.name}の${target.label}付近で爆雷が至近炸裂（耐圧殻損傷・浸水発生／健全度${target.hp}%）！`);
      spreadBlast(dmg);
    } else if (kind === 'nearMiss') {
      if (target.armor <= 5) {
        target.flood = Math.min(2, target.flood + 1);
        target.hp = Math.max(0, target.hp - Math.round(power * 0.48 * hullScale * partFragility));
        logs.push(`${ship.name}の${target.label}付近に至近弾（破口より浸水・健全度${target.hp}%）！`);
      }
    } else if (pen < target.armor * 0.65) {
      target.hp = Math.max(0, target.hp - 6);
      logs.push(`${ship.name}の${target.label}に${kind === 'shell' ? '砲弾命中' : '命中'}するも装甲が弾き返した。`);
    } else {
      const isOverPen = kind === 'shell' && pen >= 25 && target.armor <= 4;
      const dmg = Math.max(14, Math.round(power * (isOverPen ? 0.65 : (pen >= target.armor ? 1.05 : 0.62)) * hullScale * partFragility));
      target.hp = Math.max(0, target.hp - dmg);
      logs.push(`${ship.name}の${target.label}に${isOverPen ? '大口径弾が過貫通' : kind === 'shell' ? '徹甲弾が貫通' : '直撃貫通'}（健全度${target.hp}%）！`);
      spreadBlast(dmg);

      const zone = PART_TYPES[target.type]?.zone || 'upper';
      const canCauseFlood = kind === 'shell'
        ? (zone === 'lower' && pen >= 12 && (dmg >= 28 || (base.buoyancy || 35) <= 65) && Math.random() < 0.64)
        : (zone === 'lower' && (dmg >= 26 || (base.buoyancy || 35) <= 85) && Math.random() < 0.76);
      if (canCauseFlood) {
        target.flood = Math.min(2, target.flood + (dmg >= 55 ? 2 : 1));
        logs.push(`・被弾の衝撃で${ship.name}の${target.label}外板に破口が生じ浸水！`);
      }

      const isRearming = Boolean(hitSpec?.isRearming);
      const baseFireProb = target.type === 'hangar' ? (isRearming ? 0.96 : 0.80) : target.type === 'torpedo' ? 0.62 : (kind === 'shell' && pen < 14 ? 0.48 : 0.38);
      if (Math.random() < Math.min(0.98, baseFireProb + (hitSpec?.fireBonus || 0))) {
        target.fire = Math.min(2, target.fire + (isRearming && target.type === 'hangar' ? 2 : 1));
        logs.push(isRearming && target.type === 'hangar' ? `【兵装誘爆】${ship.name}の${target.label}で転換作業中の魚雷・爆弾が誘爆し大火災！` : `・${ship.name}の${target.label}で火災発生！`);
      }
      if (target.type === 'torpedo' && dmg >= 28 && Math.random() < 0.34) {
        ship.sunk = true; ship.sunkReason = '甲板魚雷誘爆による船体切断';
        return [...logs, `【轟沈】${ship.name}の${target.label}に被弾し${['JP', 'IT', 'DE', 'MAN', 'TH'].includes(base.owner) ? '搭載酸素魚雷' : '搭載魚雷'}が誘爆！`];
      }
      if (target.type === 'magazine' && target.hp <= 48 && Math.random() < 0.54) {
        ship.sunk = true; ship.sunkReason = '弾薬庫被弾大爆発';
        return [...logs, `【爆沈】${ship.name}の${target.label}に直撃弾が貫通し大爆発！`];
      }
    }

    if (checkAndApplySinking(ship, base, getShipEffectiveStats(ship), logs, true)) return logs;
    updateGeneratorsByFlooding(ship, base, logs, false);
    return logs;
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
        p.hp = Math.max(0, p.hp - p.fire * 12);
        if (Math.random() < 0.18 && --p.fire === 0) logs.push(`・${ship.name}の${p.label}の火災を鎮火。`);
      } else if (snapshotFires.some((f) => f.fire > 0 && (f.pos === p.pos || isAdjacentPos(f.pos, p.pos))) && Math.random() < 0.13) {
        p.fire = 1; logs.push(`・${ship.name}の${p.label}へ火災が延焼！`);
        if (p.type === 'magazine' && Math.random() < 0.40) {
          ship.sunk = true; ship.sunkReason = '火災延焼による弾薬庫大爆発';
          logs.push(`【大爆発】${ship.name}の${p.label}に火災が延焼し大爆発！`);
        }
      }
    });
    if (ship.sunk) return logs;

    parts.forEach((p) => {
      if (p.flood > 0) {
        p.hp = Math.max(0, p.hp - p.flood * 5);
        if (Math.random() < (0.06 + powerRatio * 0.18) && --p.flood === 0) logs.push(`・${ship.name}の${p.label}の応急止水・排水完了。`);
      }
    });

    let stats = getShipEffectiveStats(ship);
    if (canRoleCounterFlood(base.role) && stats.absList >= 9 && (ship.counterFloodCount || 0) < 2 && stats.remainingBuoyancy > stats.maxBuoyancy * 0.25) {
      ship.counterFloodCount = (ship.counterFloodCount || 0) + 1; stats = getShipEffectiveStats(ship);
      logs.push(`・${ship.name}が反対舷注水を実施（傾斜を${Math.abs(stats.listDeg)}°へ復元）。`);
    }
    if (checkAndApplySinking(ship, base, stats, logs, false)) return logs;
    updateGeneratorsByFlooding(ship, base, logs, true);

    const prop = parts.find((p) => p.type === 'propulsion');
    if (prop && prop.hp === 0 && Math.random() < 0.18) { prop.hp = 25; logs.push(`・${ship.name}の舵・推進器の応急修理に成功（低速航行可能）。`); }
    return logs;
  }

  function summarizeFleetShips(fleet, factionState = null) {
    const list = getAliveShips(fleet), maxShips = fleet?.maxShips || FLEET_SIZE_RULES.defaultMaxShips;
    const form = getFormationSpec(fleet?.formation, factionState?.doctrine), subState = ensureSubmarineState(fleet, list[0]);
    if (!list.length) return { count: 0, maxShips, ecoKt: 0, cruiseKt: 0, maxKt: 0, totalAa: 0, totalAsw: 0, totalCargo: 0, totalLandingCraft: 0, totalTorpCount: 0, maxSurfaceRadarNm: 0, maxAirRadarNm: 0, damagedCount: 0, roleCounts: {}, roleSummary: '全滅', shipNames: [], formation: form, isSubFleet: Boolean(subState) };

    let minEco = Infinity, minCruise = Infinity, minMax = Infinity, totalAa = 0, totalAsw = 0, totalCargo = 0, totalLandingCraft = 0, totalTorpCount = 0, maxSurfaceRadarNm = 0, maxAirRadarNm = 0, damagedCount = 0;
    const roleCounts = {}, shipNames = [];
    list.forEach((sh) => {
      const st = getShipEffectiveStats(sh, factionState);
      if (subState && fleet.subDepth !== 'surface') {
        const subKt = fleet.subDepth === 'deep' ? st.subDeepKt : st.subCruiseKt;
        if (subKt === 0) minEco = minCruise = minMax = 0;
        else { minEco = Math.min(minEco, Math.max(1, subKt - 1)); minCruise = Math.min(minCruise, subKt); minMax = Math.min(minMax, subKt + 1); }
      } else if (st.ecoKt === 0) {
        minEco = minCruise = minMax = 0;
      } else {
        minEco = Math.min(minEco, st.ecoKt); minCruise = Math.min(minCruise, st.cruiseKt); minMax = Math.min(minMax, st.maxKt);
      }
      if (st.severity >= 2) damagedCount++;
      totalAa += (subState && fleet.subDepth !== 'surface') ? 0 : st.aa;
      totalAsw += st.asw; totalCargo += st.cargo; totalLandingCraft += st.landingCraftCap || 0; totalTorpCount += st.torpCount || 0;
      if (!subState || fleet.subDepth === 'surface') {
        maxSurfaceRadarNm = Math.max(maxSurfaceRadarNm, st.surfaceRadarNm || 0);
        maxAirRadarNm = Math.max(maxAirRadarNm, st.airRadarNm || 0);
      }
      roleCounts[st.role] = (roleCounts[st.role] || 0) + 1; shipNames.push(st.name);
    });
    const spdScale = (subState ? 1.0 : form.speedMul) * ((fleet?.waterPct ?? 100) < 35 ? 0.88 : 1.0) * (fleet?.zigzag ? 0.88 : 1.0);
    const applySpd = (v) => v <= 0 ? 0 : Math.max(1, Math.round(v * spdScale));
    const ammoPenalty = (fleet?.ammoPct ?? 100) <= 0 ? 0.25 : (fleet?.ammoPct ?? 100) < 30 ? 0.65 : 1.0;

    return {
      count: list.length, maxShips, ecoKt: minEco === Infinity ? 0 : applySpd(minEco), cruiseKt: minCruise === Infinity ? 0 : applySpd(minCruise), maxKt: minMax === Infinity ? 0 : applySpd(minMax),
      totalAa: Math.max(0, Math.round(totalAa * form.aaMul * ammoPenalty)), totalAsw: Math.round(totalAsw * form.aswMul), totalCargo, totalLandingCraft, totalTorpCount, maxSurfaceRadarNm, maxAirRadarNm, damagedCount, roleCounts, formation: form,
      roleSummary: Object.entries(roleCounts).map(([r, c]) => `${SHIP_ROLE_DEFS[r]?.short || r}${c}`).join('・'), shipNames, isSubFleet: Boolean(subState)
    };
  }

  let midgetSeq = 1;
  function launchMidgetFromSub(fleet) {
    if (!ensureSubmarineState(fleet)) return { ok: false, reason: '潜水艦部隊ではありません。' };
    if (fleet.subDepth === 'deep') return { ok: false, reason: '深々度潜航中は甲標的を発進できません（潜望鏡深度または浮上が必要）。' };
    const carrier = getAliveShips(fleet).find((sh) => (sh.midgetCount || 0) > 0);
    if (!carrier) return { ok: false, reason: '搭載中の特殊潜航艇（甲標的）がありません。' };

    carrier.midgetCount -= 1;
    const mName = `甲標的(${carrier.name}搭載#${midgetSeq++})`, mShip = ensureShipState(s(mName, 'kohyoteki_ss'));
    const safeOff = [[0.02, 0.02], [-0.02, 0.02], [0.02, -0.02], [-0.02, -0.02], [0, 0]].find(([dLat, dLon]) => !global.SolomonMap?.isPointOnLand?.(fleet.lat + dLat, fleet.lon + dLon)) || [0, 0];
    const childFleet = ensureSubmarineState(fDef(
      `jp_midget_${Date.now()}_${midgetSeq}`, `${mName}隊`, `${carrier.name}甲標的`, fleet.owner, 'SS', 'double_column',
      Number((fleet.lat + safeOff[0]).toFixed(4)), Number((fleet.lon + safeOff[1]).toFixed(4)), 'cruise', true, 120, 120, 1, 1.4, [mShip],
      { subDepth: 'periscope', batteryPct: 100, batteryMax: 42, ecoFuelMultiplier: 0.7, parentFleetId: fleet.id, waypoints: [], collisionIsland: null }
    ), mShip);
    global.SolomonLogistics?.ensureFleetIntel?.(childFleet);
    return { ok: true, childFleet, carrierName: carrier.name, midgetName: mName };
  }

  function recoverMidgetToSub(midgetFleet, carrierFleet) {
    if (!midgetFleet || !carrierFleet) return { ok: false, reason: '収容対象の母潜が見つかりません。' };
    const mShip = getAliveShips(midgetFleet).find((sh) => SHIP_CLASSES[sh.classKey]?.isMidget && !SHIP_CLASSES[sh.classKey]?.canRecharge);
    if (!mShip) return { ok: false, reason: '母潜へ収容可能な甲標的ではありません。' };
    if (carrierFleet.subDepth !== 'surface') return { ok: false, reason: `母潜（${carrierFleet.short}）が潜航中のため収容できません（母潜を「水上航行」へ浮上させてください）。` };
    if ((carrierFleet.suppressedTurns || 0) > 0) return { ok: false, reason: `母潜（${carrierFleet.short}）は爆雷制圧中のため収容作業を行えません。` };

    const hostSub = getAliveShips(carrierFleet).find((sh) => {
      const cap = SHIP_CLASSES[sh.classKey]?.midgetCap || 0;
      return cap > 0 && (sh.midgetCount || 0) < cap;
    });
    if (!hostSub) return { ok: false, reason: `${carrierFleet.short}の甲標的搭載架台に空きがありません。` };

    const dist = global.SolomonLogistics?.calcNauticalMiles?.(midgetFleet.lat, midgetFleet.lon, carrierFleet.lat, carrierFleet.lon) ?? 999;
    if (dist > 10) return { ok: false, reason: `母潜まで距離${Math.round(dist)}nm離れています（10nm以内に接近してください）。` };

    hostSub.midgetCount = (hostSub.midgetCount || 0) + 1;
    mShip.sunk = true;
    mShip.sunkReason = '母潜へ収容完了';
    return { ok: true, carrierName: carrierFleet.short, hostSubName: hostSub.name, midgetName: mShip.name };
  }

  function applyConvoyCargoLoss(targetFleet, hitRatio, logs) {
    if (!targetFleet) return;
    const lossFrac = Math.min(0.65, Math.max(0.08, hitRatio));
    if (targetFleet.cargoLoad) {
      const lostItems = [];
      [['fuel', '燃料'], ['ammo', '弾薬'], ['food', '糧食'], ['water', '真水'], ['cement', 'セメント']].forEach(([k, lbl]) => {
        const cur = targetFleet.cargoLoad[k] || 0;
        if (cur > 0) { const drop = Math.max(1, Math.round(cur * lossFrac)); targetFleet.cargoLoad[k] = Math.max(0, cur - drop); lostItems.push(`${lbl}-${drop}`); }
      });
      if (lostItems.length) logs.push(`・輸送船の被弾・浸水により積載物資が海没喪失（${lostItems.join('・')}）！`);
    }
    if (Array.isArray(targetFleet.troopLoad) && targetFleet.troopLoad.length) {
      const casLogs = [];
      targetFleet.troopLoad.forEach((u) => {
        if ((u.manpower || 0) > 0) { const lostMen = Math.max(5, Math.round(u.manpower * lossFrac * 0.85)); u.manpower = Math.max(0, u.manpower - lostMen); casLogs.push(`${u.name}-${lostMen}名`); }
      });
      targetFleet.troopLoad = targetFleet.troopLoad.filter((u) => (u.manpower || 0) > 0);
      if (casLogs.length) logs.push(`・船団被弾により便乗中の揚陸部隊にも海没損害発生（${casLogs.join('・')}）！`);
    }
  }

  function resolveSubmarineAttack(subFleet, targetFleet, distanceNm, phase = 'day', factions = null, intelCatalog = null) {
    const logs = [], logistics = global.SolomonLogistics;
    ensureSubmarineState(subFleet);
    const activeSubs = getAliveShips(subFleet).filter((sh) => (sh.torpCount ?? 0) > 0), targetShips = getAliveShips(targetFleet);
    if (!activeSubs.length || !targetShips.length || subFleet.subDepth === 'deep' || (subFleet.subStrikeCooldown || 0) > 0) return logs;

    const attFact = factions?.[subFleet.owner] || null, defForm = getFormationSpec(targetFleet.formation, factions?.[targetFleet.owner]?.doctrine);
    const isWolfpack = activeSubs.length >= 2, isLimpet = activeSubs.some((sh) => SHIP_CLASSES[sh.classKey]?.isLimpet);
    logs.push(`【潜水艦奇襲${isWolfpack ? '・群狼一斉雷撃' : ''}】${subFleet.name}が距離${Math.max(1, Math.round(distanceNm))}nmから${targetFleet.name}${targetFleet.zigzag ? '（之字運動中）' : ''}へ${isLimpet ? '水中潜入・吸着爆雷攻撃' : '隠密雷撃'}を実施！`);
    activeSubs.forEach((sh) => logistics?.recordCatalogIntel?.(intelCatalog, targetFleet.owner, 'ships', sh.classKey, 2, '雷撃襲撃時の雷跡・聴音報告により敵潜艦型を確認'));

    const subWeight = (r) => r === 'TP' ? 7 : r === 'CV' ? 6 : r === 'BB' || r === 'CA' ? 4 : r === 'APD' ? 3 : 1;
    const isUsEarlyMk14 = ['US', 'UK', 'AU', 'NL'].includes(subFleet.owner) && !(attFact?.unlockedTechs || []).includes('us_mk14_torp_fix');
    let totalTorpsFired = 0, totalHits = 0, dudCount = 0, tpHits = 0;

    activeSubs.forEach((sh) => {
      const st = getShipEffectiveStats(sh, attFact);
      if (st.torpPower <= 0 || (sh.torpCount || 0) <= 0) return;
      const salvo = Math.min(sh.torpCount, SHIP_CLASSES[sh.classKey]?.isMidget ? 2 : 4);
      sh.torpCount -= salvo; totalTorpsFired += salvo;
      const baseHitProb = Math.min(0.46, (0.20 + (isWolfpack ? 0.06 : 0)) * (['JP', 'IT', 'DE'].includes(subFleet.owner) ? 1.15 : 1.0) * (phase === 'night' && subFleet.subDepth === 'surface' ? 1.12 : 1.0) * (targetFleet.zigzag ? 0.72 : 1.0) / Math.max(0.8, defForm.evasionMul || 1.0));
      for (let i = 0; i < salvo; i++) {
        if (Math.random() < baseHitProb) {
          if (isUsEarlyMk14 && Math.random() < 0.48) { dudCount++; continue; }
          totalHits++;
          const victim = pickWeightedShip(targetShips, subWeight);
          if (victim) {
            if (SHIP_CLASSES[victim.classKey]?.role === 'TP') tpHits++;
            applyHitToShip(victim, { kind: isLimpet ? 'limpet' : 'torpedo', penetration: 22, power: st.torpPower }).forEach((m) => logs.push(m));
            if (victim.sunk) logistics?.recordCatalogIntel?.(intelCatalog, subFleet.owner, 'ships', victim.classKey, 3, '潜水艦雷撃による撃沈戦果を通じ水雷防御を解明');
          }
        }
      }
    });

    if (dudCount > 0) { logs.push(`【Mk14魚雷不具合】命中コースに乗った魚雷のうち${dudCount}本が磁気信管の早期爆発または深度過深により不発！`); if (factions?.[subFleet.owner]) factions[subFleet.owner].doctrinePoints = (factions[subFleet.owner].doctrinePoints || 0) + 4; }
    if (totalHits > 0) { logs.push(`・${subFleet.short}の${isLimpet ? '吸着爆雷' : `魚雷${totalHits}本`}が${targetFleet.short}へ命中！`); if (tpHits > 0) applyConvoyCargoLoss(targetFleet, tpHits * 0.22, logs); }
    else if (!dudCount) logs.push(isLimpet ? `・${subFleet.short}は敵艦底への吸着爆雷工作に失敗し離脱した。` : `・${subFleet.short}が魚雷${totalTorpsFired}本を発射するもすべて回避された。`);

    subFleet.subStrikeCooldown = 2;
    if (!['JP', 'IT', 'DE'].includes(subFleet.owner) && subFleet.subDepth === 'surface') { subFleet.subDepth = 'periscope'; logs.push(`・${subFleet.short}は雷撃後に潜望鏡深度へ潜航。`); }
    return logs;
  }

  function resolveAswCounterAttack(escortFleet, subFleet, distanceNm, phase = 'day', factions = null, intelCatalog = null, isSweep = false) {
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

    if (isSurfaced) {
      const gunEscorts = escorts.filter((sh) => getShipEffectiveStats(sh, escFact).gunPower > 0);
      if (gunEscorts.length > 0 && distanceNm <= 12) {
        logs.push(`【対潜水上砲撃】${escortFleet.short}の護衛・自衛火器が浮上中の${subFleet.short}へ射撃開始！`);
        let hits = 0;
        gunEscorts.slice(0, 4).forEach((sh) => {
          const st = getShipEffectiveStats(sh, escFact), gunTarget = pickRandomShip(subShips);
          if (gunTarget && Math.random() < Math.min(0.45, 0.22 / stealthDiv)) { hits++; applyHitToShip(gunTarget, { kind: 'shell', penetration: st.gunPen, power: Math.round(st.gunPower * 0.85) }).forEach((m) => logs.push(m)); }
        });
        if (!hits) logs.push(`・砲弾は水柱を上げるのみで命中せず、${subFleet.short}は急速潜航を開始！`);
        if (getAliveShips(subFleet).length && (subFleet.batteryPct ?? 100) > 10) { subFleet.subDepth = 'periscope'; subFleet.suppressedTurns = Math.max(subFleet.suppressedTurns || 0, 1); logs.push(`・${subFleet.short}は急速潜航で水没退避！`); }
      }
      return logs;
    }

    const aswPower = (escSum.totalAsw || 0) * (isSweep ? 1.32 : 1.0);
    if (aswPower <= 0) return logs;
    const deepAvoidMul = isDeep ? (hasDeepAswTech ? 0.54 : 0.24) / (subStats.deepDiveBonus || 1.0) : 1.0;
    logs.push(`【対潜爆雷攻撃${isSweep ? '・掃討' : ''}】${escortFleet.short}（対潜値${aswPower}）が水中聴音で${subFleet.short}を捕捉し爆雷を投下！`);

    const subTarget = pickRandomShip(subShips);
    if (subTarget && Math.random() < Math.min(0.62, ((aswPower / 75) * 0.34 * deepAvoidMul) / stealthDiv)) {
      applyHitToShip(subTarget, { kind: 'depthCharge', penetration: 12, power: Math.round((28 + Math.min(34, aswPower * 0.45)) * (hasDeepAswTech ? 1.2 : 1.0)) }).forEach((m) => logs.push(m));
      if (subTarget.sunk) logistics?.recordCatalogIntel?.(intelCatalog, escortFleet.owner, 'ships', subTarget.classKey, 3, '爆雷攻撃による撃沈戦果を通じ敵潜の耐圧深度・構造を解明');
    } else logs.push(`・爆雷は至近で炸裂するも致命傷を与えず（${subFleet.short}を制圧・深々度へ退避強制）。`);

    if (getAliveShips(subFleet).length) {
      subFleet.suppressedTurns = Math.max(subFleet.suppressedTurns || 0, isSweep ? 3 : 2);
      if ((subFleet.batteryPct ?? 100) > 12 && subFleet.subDepth !== 'deep') { subFleet.subDepth = 'deep'; subFleet.batteryPct = Math.max(0, (subFleet.batteryPct ?? 100) - 8); logs.push(`・${subFleet.short}は爆雷回避のため深々度潜航へ退避（電池消耗・雷撃不能）。`); }
    }
    return logs;
  }

  function resolveSurfaceBattle(fleetA, fleetB, distanceNm, phase = 'day', factions = null, intelCatalog = null) {
    const logs = [], logistics = global.SolomonLogistics;
    if (!getAliveShips(fleetA).length || !getAliveShips(fleetB).length) return logs;

    const isNight = phase === 'night', isTwilight = phase === 'twilight', dist = Math.max(1, Math.round(distanceNm));
    const formA = getFormationSpec(fleetA.formation, factions?.[fleetA.owner]?.doctrine), formB = getFormationSpec(fleetB.formation, factions?.[fleetB.owner]?.doctrine);
    logs.push(`${isNight ? '【夜間砲雷撃戦】' : '【水上砲雷撃戦】'}${fleetA.name}（${formA.name}）と${fleetB.name}（${formB.name}）が距離${dist}nmで交戦！`);

    const targetWeight = (r) => dist <= 8 ? (r === 'BB' || r === 'CA' ? 5 : r === 'CV' || r === 'TP' ? 4 : 3) : (r === 'BB' || r === 'CA' ? 6 : r === 'CL' || r === 'DD' ? 3 : 1);

    const executeSalvo = (attacker, defender, attForm, defForm) => {
      const attShips = getAliveShips(attacker), defShips = getAliveShips(defender);
      if (!attShips.length || !defShips.length) return;
      const ammoPct = attacker.ammoPct ?? 100;
      if (ammoPct <= 0) { logs.push(`・${attacker.short}は砲雷撃弾薬が尽きており反撃不能！`); return; }

      const ammoMul = ammoPct < 30 ? 0.55 : 1.0, attFact = factions?.[attacker.owner] || null;
      const hasSurfaceRadar = (summarizeFleetShips(attacker, attFact).maxSurfaceRadarNm || 0) >= dist;
      const isAxis = ['JP', 'IT', 'DE', 'MAN', 'TH'].includes(attacker.owner);
      const nightSkillMul = isNight ? (isAxis ? 1.25 : (hasSurfaceRadar ? 1.15 : 0.72)) * (attForm.nightHitMul || 1.0) : (isTwilight ? 0.92 : 1.0);
      const distAccFactor = Math.max(0.28, Math.min(1.15, (24 - dist * 0.55) / 14));
      const evasionDiv = Math.max(0.75, (defForm.evasionMul || 1.0) * (defender.zigzag ? 1.12 : 1.0));

      if (isNight && hasSurfaceRadar) {
        logs.push(`・${attacker.short}は水上電探によるレーダー照準射撃を実施！`);
        attShips.forEach((sh) => { if ((SHIP_CLASSES[sh.classKey]?.surfaceRadarNm || 0) >= dist) logistics?.recordCatalogIntel?.(intelCatalog, defender.owner, 'ships', sh.classKey, 3, '夜間交戦にて高精度な水上射撃電探の運用を確認'); });
      }

      let gunHits = 0, outOfRangeCount = 0, tpHits = 0;
      attShips.forEach((sh) => {
        const st = getShipEffectiveStats(sh, attFact);
        if (st.gunPower <= 0 || st.gunBlockedByList) return;
        if (dist > (st.role === 'BB' ? 25 : st.role === 'CA' ? 21 : 15)) { outOfRangeCount++; return; }
        logistics?.recordCatalogIntel?.(intelCatalog, defender.owner, 'ships', sh.classKey, 2, `${isNight ? '夜間' : '水上'}砲撃戦にて交戦し主砲口径・火力を確認`);

        const salvos = st.role === 'BB' || st.role === 'CA' ? 2 : 1;
        const baseHitProb = Math.min(0.65, 0.24 * distAccFactor * nightSkillMul * (hasSurfaceRadar ? (isNight ? 1.38 : 1.15) : 1.0) * (attForm.gunMul || 1.0) * ammoMul / evasionDiv);
        const shellPower = Math.round(st.gunPower * (attForm.gunMul || 1.0) * (0.85 + Math.random() * 0.3));
        for (let i = 0; i < salvos; i++) {
          if (Math.random() < baseHitProb) {
            const target = pickWeightedShip(defShips, targetWeight);
            if (target) {
              gunHits++;
              if (SHIP_CLASSES[target.classKey]?.role === 'TP') tpHits++;
              applyHitToShip(target, { kind: 'shell', penetration: st.gunPen, power: shellPower, fireBonus: st.role === 'BB' || st.role === 'CA' ? 0.08 : 0.03 }).forEach((m) => logs.push(m));
              if (target.sunk) logistics?.recordCatalogIntel?.(intelCatalog, attacker.owner, 'ships', target.classKey, 3, '砲撃戦による撃沈戦果を通じ装甲厚・予備浮力を解明');
            }
          }
        }
      });
      if (!gunHits) logs.push(outOfRangeCount === attShips.length ? `・${attacker.short}は距離${dist}nmで主砲射程外のため発砲できず。` : `・${attacker.short}の砲撃は水柱を上げるのみで命中弾なし。`);

      if (dist <= (isAxis ? 15 : 11)) {
        let torpLaunched = 0, torpHits = 0;
        attShips.forEach((sh) => {
          const st = getShipEffectiveStats(sh, attFact);
          if (st.torpPower <= 0 || st.activeTorps <= 0) return;
          if (isAxis && dist > 10) logistics?.recordCatalogIntel?.(intelCatalog, defender.owner, 'ships', sh.classKey, 3, '10nm以遠からの長射程・無航跡の新型酸素魚雷攻撃を確認');
          const launchCount = Math.max(1, Math.min(2, st.activeTorps));
          torpLaunched += launchCount;
          const torpHitProb = Math.min(0.55, 0.22 * (isAxis ? 1.25 : 0.90) * (attForm.torpMul || 1.0) * (isNight ? 1.20 : 0.85) * ammoMul / evasionDiv);
          for (let t = 0; t < launchCount; t++) {
            if (Math.random() < torpHitProb) {
              const target = pickWeightedShip(defShips, targetWeight);
              if (target) {
                torpHits++;
                if (SHIP_CLASSES[target.classKey]?.role === 'TP') tpHits++;
                applyHitToShip(target, { kind: 'torpedo', penetration: 20, power: Math.round(st.torpPower * (attForm.torpMul || 1.0)) }).forEach((m) => logs.push(m));
                if (target.sunk) logistics?.recordCatalogIntel?.(intelCatalog, attacker.owner, 'ships', target.classKey, 3, '雷撃による撃沈戦果を通じ水雷防御・船体構造を解明');
              }
            }
          }
        });
        if (torpLaunched > 0) logs.push(torpHits > 0 ? `・${attacker.short}の雷撃隊が魚雷${torpHits}本を敵艦隊へ命中させた！` : `・${attacker.short}が魚雷を発射するもすべて回避された。`);
      }
      if (tpHits > 0) applyConvoyCargoLoss(defender, tpHits * 0.18, logs);
      attacker.ammoPct = Math.max(0, ammoPct - Math.min(ammoPct, Math.max(6, Math.round((8 + attShips.length * 0.8) * (attForm.gunMul || 1.0)))));
    };

    const radarStrikeSide = !['JP', 'IT', 'DE', 'MAN', 'TH'].includes(fleetA.owner) ? fleetA : fleetB;
    const rFact = factions?.[radarStrikeSide.owner];
    const aFirst = isNight
      ? ((fleetA.id === radarStrikeSide.id) === (((summarizeFleetShips(radarStrikeSide, rFact).maxSurfaceRadarNm || 0) >= dist) && Math.random() < (rFact?.doctrine?.radarFirstStrikeProb ?? 0.25)))
      : Math.random() < 0.5;
    if (aFirst) { executeSalvo(fleetA, fleetB, formA, formB); executeSalvo(fleetB, fleetA, formB, formA); }
    else { executeSalvo(fleetB, fleetA, formB, formA); executeSalvo(fleetA, fleetB, formA, formB); }
    return logs;
  }

  function bombardBase(fleet, base, phase = 'day', turn = 1, factions = null, targetMode = 'airfield', intelCatalog = null) {
    if (!fleet || !base || fleet.owner === base.owner) return { ok: false, reason: '砲撃可能な敵拠点がありません。' };
    if (base.owner === 'NEUTRAL') return { ok: false, reason: `${base.short}は未占領の中立拠点のため艦砲射撃は不要です。` };
    if (fleet.portOpDoneTurn === turn) return { ok: false, reason: 'このターンはすでに泊地・砲撃作戦を実施済みです（次ターン再実行可）。' };
    const aliveShips = getAliveShips(fleet);
    if (!aliveShips.length) return { ok: false, reason: '艦隊に稼働艦が存在しません。' };
    const ammoPct = fleet.ammoPct ?? 100;
    if (ammoPct < 20) return { ok: false, reason: `${fleet.short}の砲撃弾薬が不足しています（必要弾薬20%以上）。` };

    const isPrepMode = targetMode === 'amphib_prep';
    if (isPrepMode && base.canLand === false) return { ok: false, reason: `${base.short}は内陸拠点のため上陸準備砲撃の対象外です（飛行場・陣地砲撃を選択してください）。` };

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
    const afMul = mode === 'airfield' ? 1.0 : mode === 'amphib_prep' ? 0.15 : Number((0.10 + Math.random() * 0.35).toFixed(2));
    const troopMul = mode === 'amphib_prep' ? Number((1.45 * (prepSpec.efficiencyMul || 1.0)).toFixed(2)) : mode === 'troops' ? Number((1.95 + Math.random() * 0.50).toFixed(2)) : Number((0.15 + Math.random() * 0.40).toFixed(2));
    const modeTitle = mode === 'amphib_prep' ? '上陸準備砲撃・水際陣地制圧' : mode === 'airfield' ? '飛行場・施設集中' : '駐留兵力・陣地制圧';
    const logs = [`【${phase === 'night' ? '夜間艦砲射撃' : phase === 'twilight' ? '薄暮・黎明艦砲射撃' : '白昼強行艦砲射撃'}・${modeTitle}】${fleet.name}（${form.name}）が${base.name}へ接近し艦砲射撃を開始！`];
    if (ineligibleBigGuns > 0) logs.push(`・※現ドクトリン制約により戦艦${ineligibleBigGuns}隻は対地観測射撃に参加せず待機。`);

    const fireCounterAttack = (shots, prob, hitSpec, onHitMsg) => {
      for (let i = 0; i < shots; i++) {
        if (Math.random() < prob) {
          const target = pickRandomShip(aliveShips);
          if (target) { if (onHitMsg) logs.push(onHitMsg(target)); applyHitToShip(target, hitSpec).forEach((m) => logs.push(m)); }
        }
      }
    };

    if (mode === 'amphib_prep' && sweeperCount > 0 && (base.facilities?.mines?.lv || 0) > 0 && (prepSpec.mineClearProb || 0) > 0 && Math.random() < Math.min(0.75, prepSpec.mineClearProb * (1 + sweeperCount * 0.1))) {
      base.facilities.mines.lv = Math.max(0, base.facilities.mines.lv - 1);
      logs.push(`・随伴駆逐艦隊の掃海作業により${base.short}沖の機雷原を一部啓開（機雷Lv→${base.facilities.mines.lv}）！`);
    }
    if ((defSpec.mineThreat || 0) > 0) fireCounterAttack(1, Math.min(0.65, defSpec.mineThreat), { kind: 'torpedo', penetration: 18, power: 46 }, (t) => `・接近中の${t.name}が${base.short}沖の機雷原に触雷！`);

    const totalBombardPower = (heavySalvo * 1.15 + lightSalvo * 0.45) * Math.min(1.0, ammoPct / 65) * (0.85 + Math.random() * 0.30);
    const bunkerMit = 1 - Math.min(0.55, (defSpec.bunkerBonus || 0) * (mode === 'amphib_prep' ? 0.55 : 0.75));

    let runwayDelta = 0;
    if (base.airType === 'airfield' && (base.airbaseLv || 0) > 0 && mode !== 'amphib_prep') {
      runwayDelta = Math.min(65, Math.max(1, Math.round((totalBombardPower / 11.5) * bunkerMit * afMul)));
      base.runwayDamage = Math.min(100, (base.runwayDamage || 0) + runwayDelta);
      logs.push(`・${mode === 'airfield' ? '砲弾が滑走路・誘導路へ集中着弾！' : '流れ弾が滑走路にも波及し、'}${base.short}の滑走路被害+${runwayDelta}%（累計被害: ${base.runwayDamage}%）。`);
    } else if (base.airType === 'seaplane' && (base.airbaseLv || 0) > 0 && mode === 'airfield') {
      logs.push(`・${base.short}は水上機基地のため滑走路破壊は無効（水上機係留施設・桟橋へ着弾）。`);
    }

    let destroyedPlanes = 0;
    const destroyedDetail = [];
    if (base.airUnits && mode !== 'amphib_prep') {
      const killProb = Math.min(0.45, (totalBombardPower / 850) * (1 - (defSpec.bunkerBonus || 0)) * afMul);
      Object.entries(base.airUnits).forEach(([k, cnt]) => {
        let lost = 0;
        for (let i = 0; i < cnt; i++) if (Math.random() < killProb) lost++;
        if (lost > 0) {
          base.airUnits[k] = Math.max(0, cnt - lost); destroyedPlanes += lost;
          destroyedDetail.push(`${global.SolomonAircraft?.AIRCRAFT_TYPES[k]?.short || k} ${lost}機`);
          logistics?.recordCatalogIntel?.(intelCatalog, fleet.owner, 'aircraft', k, 2, `${base.short}への艦砲射撃により地上炎上した残骸から機種を確認`);
        }
      });
    }
    if (destroyedPlanes > 0) logs.push(`・駐機場・掩体壕への砲撃により敵駐機${destroyedPlanes}機（${destroyedDetail.join('・')}）を地上炎上撃破！`);

    let totalCasualties = 0, destroyedWeapons = 0, friendlyFireCas = 0;
    const unitDamages = [];
    if (Array.isArray(base.groundUnits) && base.groundUnits.length > 0) {
      const troopMit = 1 - Math.min(0.65, (defSpec.bunkerBonus || 0) * (mode === 'amphib_prep' ? 0.60 : 0.85));
      const rawCasRate = Math.min(0.32, (totalBombardPower / 2400) * troopMul * troopMit);
      const orgDrop = Math.min(34, Math.max(3, Math.round((totalBombardPower / 36) * troopMul * troopMit)));
      const weaponTypes = logistics?.GROUND_WEAPON_TYPES || {};

      base.groundUnits.forEach((u) => {
        if ((u.manpower || 0) <= 0) return;
        if (u.owner === fleet.owner) {
          if (Math.random() < 0.35) { const ffLost = Math.min(u.manpower, Math.max(1, Math.round(u.manpower * rawCasRate * 0.22))); u.manpower = Math.max(0, u.manpower - ffLost); friendlyFireCas += ffLost; }
          return;
        }
        const unitRate = rawCasRate * (0.75 + Math.random() * 0.5), lostMen = Math.min(u.manpower, Math.max(1, Math.round(u.manpower * unitRate)));
        u.manpower = Math.max(0, u.manpower - lostMen); u.orgPct = Math.max(10, (u.orgPct ?? 100) - orgDrop);
        totalCasualties += lostMen; unitDamages.push(`${u.name}-${lostMen}名`);
        Object.entries(u.equipment || {}).forEach(([wk, cnt]) => {
          if (cnt <= 0 || !['coastalArtillery', 'antiAir', 'infantryWeapon', 'artillery'].includes(weaponTypes[wk]?.category)) return;
          let lostW = 0;
          for (let i = 0; i < cnt; i++) if (Math.random() < unitRate * (mode === 'amphib_prep' ? 1.45 : 1.15)) lostW++;
          if (lostW > 0) { u.equipment[wk] = Math.max(0, cnt - lostW); destroyedWeapons += lostW; }
        });
      });
      base.groundUnits = base.groundUnits.filter((u) => (u.manpower || 0) > 0);
    }
    if (totalCasualties > 0) {
      const eqNote = destroyedWeapons > 0 ? `・沿岸砲/機関銃${destroyedWeapons}門破壊` : '';
      logs.push(mode === 'amphib_prep' ? `・水際陣地への集中制圧砲撃により敵守備部隊へ計${totalCasualties}名の損害・指揮混乱（${unitDamages.join('・')}${eqNote}）！` : mode === 'troops' ? `・陣地・野営地への集中砲撃により駐留部隊へ計${totalCasualties}名の損害・混乱を与えた（${unitDamages.join('・')}${eqNote}）！` : `・飛行場周辺への弾片・爆風により駐留部隊にも計${totalCasualties}名の副次損害（${unitDamages.join('・')}${eqNote}）。`);
    }
    if (friendlyFireCas > 0) logs.push(`・※地上混戦中のため友軍上陸部隊にも流れ弾による誤射損害（-${friendlyFireCas}名）が発生。`);

    if (mode === 'amphib_prep') {
      const supPower = Math.min(72, Math.max(18, Math.round(totalBombardPower * 0.14 * (prepSpec.efficiencyMul || 1.0))));
      base.prepSuppressTurns = Math.max(base.prepSuppressTurns || 0, prepSpec.suppressHours || 3);
      base.prepSuppressPower = Math.max(base.prepSuppressPower || 0, supPower);
      logs.push(`【水際陣地制圧完了】${base.short}の水際防御・沿岸砲火力を向こう${base.prepSuppressTurns}時間、約${Math.min(68, Math.round((supPower / 110) * 100))}%制圧しました（強襲上陸の好機）！`);
    }

    const supMul = mode === 'airfield' ? 1.0 : Number((0.45 + Math.random() * 0.25).toFixed(2));
    const [burnFuel, burnAmmo, burnFood] = [0.55, 0.45, 0.35].map((r, i) => {
      const k = ['fuel', 'ammo', 'food'][i], v = Math.min(base[k] || 0, Math.round(totalBombardPower * r * bunkerMit * supMul));
      base[k] = Math.max(0, (base[k] || 0) - v); return v;
    });
    if (burnFuel + burnAmmo + burnFood > 0) logs.push(`・集積所が炎上し物資焼失（燃料-${burnFuel}・弾薬-${burnAmmo}・糧食-${burnFood}）。`);

    const isDay = phase === 'day', coastalPower = (defSpec.coastalDefense || 0) * (isDay ? 1.45 : 0.75) * (mode === 'troops' || mode === 'amphib_prep' ? 0.80 : 1.0);
    let sawCoastalFire = false;
    if (coastalPower > 10) {
      sawCoastalFire = true;
      (base.groundUnits || []).forEach((u) => Object.entries(u.equipment || {}).forEach(([wk, cnt]) => {
        if (cnt > 0 && ['coastalArtillery', 'antiAir'].includes(logistics?.GROUND_WEAPON_TYPES?.[wk]?.category)) logistics?.recordCatalogIntel?.(intelCatalog, fleet.owner, 'weapons', wk, isDay ? 3 : 2, `${base.short}沖での艦砲射撃時に反撃砲火を受け砲種・射程を確認`);
      }));
      fireCounterAttack(isDay ? 3 : 2, Math.min(0.65, (coastalPower / 260) / Math.max(0.8, form.evasionMul || 1.0)), { kind: 'shell', penetration: 12, power: Math.round(22 + coastalPower * 0.14), fireBonus: 0.08 }, (t) => `・${base.short}の沿岸砲台が反撃！${t.name}に反撃弾命中！`);
    }
    if (isDay && (base.runwayDamage || 0) < 80 && base.airUnits && Object.entries(base.airUnits).some(([k, v]) => v > 0 && ['diveBomber', 'torpedoBomber'].includes(global.SolomonAircraft?.AIRCRAFT_TYPES[k]?.category))) {
      logs.push(`【白昼砲撃の代償】${base.short}から緊急発進した敵急降下爆撃隊が至近距離の${fleet.short}へ殺到！`);
      Object.entries(base.airUnits).forEach(([k, v]) => { if (v > 0 && ['diveBomber', 'torpedoBomber'].includes(global.SolomonAircraft?.AIRCRAFT_TYPES[k]?.category)) logistics?.recordCatalogIntel?.(intelCatalog, fleet.owner, 'aircraft', k, 2, `${base.short}からの緊急発進急降下爆撃を受け機種を確認`); });
      fireCounterAttack(2, 1.0, { kind: 'bomb', penetration: 12, power: 48, fireBonus: 0.15 }, null);
    }

    const battleNotes = [
      mode === 'amphib_prep' ? `水際陣地制圧実施(${base.prepSuppressTurns}h有効)` : '',
      runwayDelta > 0 ? `滑走路被害+${runwayDelta}%（累計${base.runwayDamage}%）` : '',
      destroyedPlanes > 0 ? `地上機${destroyedPlanes}機炎上` : '',
      totalCasualties > 0 ? '守備陣地へ砲撃損害確認' : '',
      burnFuel + burnAmmo + burnFood > 0 ? '集積所炎上確認' : '',
      sawCoastalFire ? '沿岸砲台の反撃を確認' : ''
    ].filter(Boolean);
    logistics?.recordBaseIntelSnapshot?.(base, fleet.owner, { turn, phase, spotterName: `${fleet.short}(艦砲射撃)`, detailLevel: isDay ? 2 : 1, isCombatReport: true, runwayDamageKnown: runwayDelta > 0 ? base.runwayDamage : null, combatReportText: battleNotes.length ? battleNotes.join('・') : '砲撃実施（戦果詳細不明）' });

    const spentAmmo = Math.min(ammoPct, Math.max(18, Math.round(24 * (form.gunMul || 1.0))));
    fleet.ammoPct = Math.max(0, ammoPct - spentAmmo); fleet.portOpDoneTurn = turn; fleet.waypoints = []; fleet.collisionIsland = null;
    logistics?.registerFleetSighting?.(base.owner, fleet, base.short, 5, 25, 'base', turn, phase, false, false, true, intelCatalog);
    return { ok: true, logs, runwayDelta, destroyedPlanes, totalCasualties, destroyedWeapons, spentAmmo, combatMarker: { lat: base.lat, lon: base.lon, label: mode === 'amphib_prep' ? `${base.short}準備砲撃` : `${base.short}砲撃`, kind: 'bombard' } };
  }

  function executeAmphibiousLanding(fleet, base, phase = 'day', turn = 1, factions = null, intelCatalog = null, battleState = null) {
    if (!fleet || !base || fleet.owner === base.owner) return { ok: false, reason: '強襲上陸の対象拠点がありません。' };
    if (base.canLand === false) return { ok: false, reason: `${base.short}は断崖・内陸拠点のため海上から直接上陸できません（タサファロンガまたはタイボ岬から上陸し陸路進撃してください）。` };
    if (fleet.portOpDoneTurn === turn) return { ok: false, reason: 'このターンはすでに泊地・砲撃作戦を実施済みです（次ターン再実行可）。' };
    const aliveShips = getAliveShips(fleet);
    if (!aliveShips.length) return { ok: false, reason: '艦隊に稼働艦が存在しません。' };

    const troops = Array.isArray(fleet.troopLoad) ? fleet.troopLoad.filter((u) => (u.manpower || 0) > 0) : [];
    const load = fleet.cargoLoad || null, totalSupply = load ? ['fuel', 'ammo', 'food', 'water', 'cement'].reduce((a, k) => a + (load[k] || 0), 0) : 0;
    const hasFriendlyBeachhead = (base.groundUnits || []).some((u) => u.owner === fleet.owner && !u.marching && (u.manpower || 0) > 0);
    if (!troops.length && !hasFriendlyBeachhead) return { ok: false, reason: base.owner === 'NEUTRAL' ? `${fleet.short}に占領用の陸戦隊・設営部隊が積載されていません（物資のみでは占領不可）。` : `${fleet.short}に揚陸部隊が積載されておらず、${base.short}に友軍橋頭堡も確保されていないため強襲上陸できません。` };
    if (!troops.length && totalSupply <= 0) return { ok: false, reason: `${fleet.short}に揚陸可能な部隊・補給物資が積載されていません。` };

    const logistics = global.SolomonLogistics, fact = factions?.[fleet.owner] || null, prepSpec = fact?.amphibPrep || { nightLandingBonus: 1.0 }, sum = summarizeFleetShips(fleet, fact);

    if (base.owner === 'NEUTRAL') {
      const logs = [`【無血上陸・拠点占領】${fleet.name}が未占領の${base.name}へ接岸し、揚陸作業を開始！`];
      if (!base.groundUnits) base.groundUnits = [];
      troops.forEach((u) => { base.groundUnits.push(u); logs.push(`・${u.name}（${u.manpower}名）が上陸完了。`); });
      fleet.troopLoad = null;
      if (load) {
        const landedSup = [];
        [['fuel', '燃料'], ['ammo', '弾薬'], ['food', '糧食'], ['water', '真水'], ['cement', 'セメント']].forEach(([k, lbl]) => {
          if ((load[k] || 0) > 0) { base[k] = (base[k] || 0) + load[k]; landedSup.push(`${lbl}+${load[k]}`); load[k] = 0; }
        });
        if (landedSup.length) logs.push(`・物資揚陸完了（${landedSup.join('・')}）。`);
      }
      logistics?.captureBase?.(base, fleet.owner, battleState, logs);
      fleet.portOpDoneTurn = turn; fleet.waypoints = []; fleet.collisionIsland = null;
      return { ok: true, logs, combatMarker: null };
    }

    const isAxis = ['JP', 'IT', 'DE', 'MAN', 'TH'].includes(fleet.owner);
    const craftTypeKey = !isAxis ? 'lvt_amtrac' : 'daihatsu_lc', craftLabel = !isAxis ? 'LVT水陸両用車' : '大発動艇（大発）';
    const troopCraftCount = troops.reduce((a, u) => a + (u.equipment?.[craftTypeKey] || 0), 0), totalCraft = troopCraftCount + (sum.totalLandingCraft || 0);
    const maxLiftMen = Math.max(250, Math.round((totalCraft * 55 + (sum.totalCargo || 4) * 35) * ((base.portLv || 0) > 0 ? (1 + base.portLv * 0.35) : 0.70)));
    const defSpec = logistics?.summarizeBaseDefense ? logistics.summarizeBaseDefense(base, factions?.[base.owner]) : { coastalDefense: 0, bunkerBonus: 0, mineThreat: 0, isSuppressed: false };
    const isNight = phase === 'night', nightMul = isNight ? (1 / (prepSpec.nightLandingBonus || 1.0)) : 1.0;

    const logs = [`【強襲上陸作戦・${base.name}】${fleet.name}（${craftLabel}計${totalCraft}隻稼働／1回揚陸上限${maxLiftMen}名）が${isNight ? '闇夜に紛れて' : '白昼強行にて'}水際へ突入開始！`];
    if (defSpec.isSuppressed) logs.push('・事前準備砲撃により敵水際陣地は制圧状態（反撃火力大幅低下中）！');
    else if ((defSpec.coastalDefense || 0) > 25) logs.push('・【警戒】敵水際陣地・沿岸砲台が健在のため激しい水際迎撃が予想されます！');

    const escortSuppress = aliveShips.reduce((a, sh) => { const st = getShipEffectiveStats(sh, fact); return (st.gunPower > 0 && ['DD', 'CL', 'CA', 'BB', 'PB', 'APD'].includes(st.role)) ? a + st.gunPower * 0.5 : a; }, 0);
    if (escortSuppress > 0 && (fleet.ammoPct ?? 100) >= 10) {
      fleet.ammoPct = Math.max(0, (fleet.ammoPct ?? 100) - Math.min(12, Math.max(3, Math.round(escortSuppress / 18))));
      logs.push('・随伴護衛艦艇が接岸援護射撃を実施（敵水際火点を牽制）。');
    }

    if ((defSpec.mineThreat || 0) > 0 && Math.random() < Math.min(0.60, defSpec.mineThreat)) {
      const victimShip = pickWeightedShip(aliveShips, (r) => ['TP', 'APD', 'PB'].includes(r) ? 5 : 2);
      if (victimShip) { logs.push(`・上陸船団の${victimShip.name}が${base.short}沖の機雷に触雷！`); applyHitToShip(victimShip, { kind: 'torpedo', penetration: 18, power: 44 }).forEach((m) => logs.push(m)); }
    }

    const effectiveDefense = Math.max(0, ((defSpec.coastalDefense || 0) * (1 + (defSpec.bunkerBonus || 0)) - escortSuppress * 0.45) * nightMul);
    let lostCraft = 0;
    if (effectiveDefense > 8 && totalCraft > 0) {
      const craftLossRate = Math.min(0.45, (effectiveDefense / 280) * (isNight ? 0.72 : 1.15));
      for (let i = 0; i < totalCraft; i++) if (Math.random() < craftLossRate) lostCraft++;
      if (lostCraft > 0) {
        let remDestroy = lostCraft;
        troops.forEach((u) => { if (remDestroy > 0 && u.equipment?.[craftTypeKey]) { const d = Math.min(u.equipment[craftTypeKey], remDestroy); u.equipment[craftTypeKey] -= d; remDestroy -= d; } });
        aliveShips.forEach((sh) => { if (remDestroy > 0) { const cap = getShipEffectiveStats(sh, fact).landingCraftCap || 0; if (cap > 0) { const d = Math.min(cap, remDestroy); sh.landingCraftLost = (sh.landingCraftLost || 0) + d; remDestroy -= d; } } });
        logs.push(`・敵トーチカ・機関銃の十字砲火により${craftLabel}${lostCraft}隻が炎上・撃破された！`);
      }
    }

    const waterCasRate = Math.min(0.38, (effectiveDefense / 360) * (isNight ? 0.75 : 1.18));
    let remainingLift = maxLiftMen, totalLandedMen = 0, totalWaterCas = 0;
    const landedUnitNames = [], remainingTroops = [];
    if (!base.groundUnits) base.groundUnits = [];

    troops.forEach((u) => {
      if (remainingLift <= 0 || (u.manpower || 0) <= 0) { if ((u.manpower || 0) > 0) remainingTroops.push(u); return; }
      const boardingMen = Math.min(u.manpower, remainingLift); remainingLift -= boardingMen;
      const cas = waterCasRate > 0.01 ? Math.min(boardingMen - 1, Math.max(0, Math.round(boardingMen * waterCasRate * (0.75 + Math.random() * 0.5)))) : 0;
      const survivedMen = Math.max(1, boardingMen - cas); totalWaterCas += cas; totalLandedMen += survivedMen;

      if (boardingMen >= u.manpower) {
        u.manpower = survivedMen; u.orgPct = Math.max(35, (u.orgPct ?? 100) - Math.min(28, Math.round(waterCasRate * 65)));
        base.groundUnits.push(u); landedUnitNames.push(`${u.name}(${survivedMen}名)`);
      } else {
        u.manpower -= boardingMen; remainingTroops.push(u);
        const splitEq = {};
        Object.entries(u.equipment || {}).forEach(([wk, cnt]) => { const mc = Math.floor(cnt * (boardingMen / (boardingMen + u.manpower))); if (mc > 0) { splitEq[wk] = mc; u.equipment[wk] -= mc; } });
        base.groundUnits.push({ id: `${u.id}_ech_${turn}`, name: `${u.name}(先遣波)`, owner: u.owner, category: u.category, manpower: survivedMen, orgPct: Math.max(40, (u.orgPct ?? 100) - Math.min(25, Math.round(waterCasRate * 60))), equipment: splitEq });
        landedUnitNames.push(`${u.name}先遣波(${survivedMen}名)`);
      }
    });
    fleet.troopLoad = remainingTroops.length ? remainingTroops : null;

    if (totalWaterCas > 0) logs.push(`・水際突破時の敵砲火により揚陸部隊に計${totalWaterCas}名の水際死傷者が発生！`);
    if (landedUnitNames.length > 0) logs.push(`【橋頭堡確保】${landedUnitNames.join('・')}が${base.short}の海岸へ強行上陸に成功！`);

    if (load && totalSupply > 0) {
      let supCap = Math.max(40, Math.round((totalCraft - lostCraft) * 28 + (sum.totalCargo || 4) * 14));
      const landedSup = [];
      [['ammo', '弾薬'], ['food', '糧食'], ['water', '真水'], ['fuel', '燃料'], ['cement', 'セメント']].forEach(([k, lbl]) => {
        if (supCap > 0 && load[k] > 0) { const take = Math.min(load[k], supCap); load[k] -= take; supCap -= take; base[k] = (base[k] || 0) + take; landedSup.push(`${lbl}+${take}`); }
      });
      if (landedSup.length) logs.push(`・橋頭堡へ初期作戦物資を揚陸（${landedSup.join('・')}）。`);
    }

    base.knownBy = { ...(base.knownBy || {}), [fleet.owner]: true };
    const defenders = (base.groundUnits || []).filter((u) => u.owner === base.owner && !u.marching && (u.manpower || 0) > 0);
    if (!defenders.length) {
      logs.push(`・${base.short}には組織的な敵守備隊が存在せず、上陸部隊が直ちに拠点を制圧！`);
      logistics?.captureBase?.(base, fleet.owner, battleState, logs);
    } else {
      const defMen = defenders.reduce((a, u) => a + u.manpower, 0);
      base.groundBattle = { active: true, attackerSide: fleet.owner, defenderSide: base.owner, attPct: Math.max(15, Math.min(85, Math.round((totalLandedMen / Math.max(1, totalLandedMen + defMen)) * 100))), defPct: 50 };
      logs.push(`・${base.short}の敵守備隊（約${defMen}名）との間で拠点内地上戦に突入（以後3時間ごとに戦況が進行します）！`);
    }

    fleet.portOpDoneTurn = turn; fleet.waypoints = []; fleet.collisionIsland = null;
    if (factions?.[fleet.owner]) factions[fleet.owner].doctrinePoints = (factions[fleet.owner].doctrinePoints || 0) + 14;
    logistics?.registerFleetSighting?.(base.owner, fleet, base.short, 2, 25, 'base', turn, phase, false, false, true, intelCatalog);
    logistics?.recordBaseIntelSnapshot?.(base, fleet.owner, { turn, phase, spotterName: `${fleet.short}(強襲上陸)`, detailLevel: 2, isCombatReport: true, combatReportText: `強襲上陸実施（${landedUnitNames.join('・') || '物資揚陸'}／橋頭堡確保）` });
    return { ok: true, logs, totalLandedMen, totalWaterCas, lostCraft, combatMarker: { lat: base.lat, lon: base.lon, label: `強襲上陸:${base.short}`, kind: 'amphib' } };
  }

  global.SolomonShips = {
    FLEET_SIZE_RULES, SHIP_ROLE_DEFS, FLEET_FORMATIONS, getFormationSpec, PART_TYPES, SHIP_CLASSES, REFIT_PRESETS, INITIAL_FLEET_DEFS,
    getShipAppliedMods, createShipParts, ensureShipState, ensureSubmarineState, setSubmarineDepth, launchMidgetFromSub, recoverMidgetToSub, applyConvoyCargoLoss,
    splitFleet, mergeFleets,
    getShipEffectiveStats, applyHitToShip, processShipTurnDamage, summarizeFleetShips,
    resolveSubmarineAttack, resolveAswCounterAttack, resolveSurfaceBattle, bombardBase, executeAmphibiousLanding
  };
})(window);