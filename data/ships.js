(function(global) {
  // 艦隊編成上限ルール（1942年基準20隻・将来スキル/戦訓ツリーで最大25隻、1935年開始時は12隻等へ可変）
  const FLEET_SIZE_RULES = {
    defaultMaxShips: 20,
    absoluteMaxShips: 25,
    eraLimits: { 1935: 12, 1939: 16, 1942: 20, 1945: 25 }
  };

  // パーツ種別マスター（全10種別）
  const PART_TYPES = {
    bridge:     { label: '艦橋',       zone: 'upper' },
    mainGun:    { label: '主砲塔',     zone: 'upper' },
    secGun:     { label: '副砲・高角', zone: 'upper' },
    torpedo:    { label: '魚雷発射管', zone: 'upper' },
    hangar:     { label: '甲板・格納', zone: 'upper' },
    magazine:   { label: '弾薬庫',     zone: 'lower' },
    engine:     { label: '機関室',     zone: 'lower' },
    generator:  { label: '発電機',     zone: 'lower' },
    hull:       { label: '船体・居住', zone: 'lower' },
    propulsion: { label: '推進・舵',   zone: 'lower' }
  };

  // 艦型別パーツレイアウト定義 [id, label, type, pos('fore'|'mid'|'aft'), side('port'|'center'|'starboard'), armor]
  const LAYOUT_TEMPLATES = {
    bb: [
      ['mg1', '1番主砲', 'mainGun', 'fore', 'center', 28],
      ['mg2', '2番主砲', 'mainGun', 'fore', 'center', 28],
      ['brg', '艦橋', 'bridge', 'fore', 'center', 22],
      ['sec_p', '左舷副砲・高角砲', 'secGun', 'mid', 'port', 10],
      ['sec_s', '右舷副砲・高角砲', 'secGun', 'mid', 'starboard', 10],
      ['mg3', '3番主砲', 'mainGun', 'aft', 'center', 28],
      ['mg4', '4番主砲', 'mainGun', 'aft', 'center', 28],
      ['mag_f', '前部弾薬庫', 'magazine', 'fore', 'center', 30],
      ['hull_fp', '前部左舷船体', 'hull', 'fore', 'port', 12],
      ['hull_fs', '前部右舷船体', 'hull', 'fore', 'starboard', 12],
      ['eng1', '第1機関室', 'engine', 'mid', 'port', 30],
      ['eng2', '第2機関室', 'engine', 'mid', 'starboard', 30],
      ['gen1', '第1発電機', 'generator', 'mid', 'port', 25],
      ['gen2', '第2発電機', 'generator', 'mid', 'starboard', 25],
      ['mag_a', '後部弾薬庫', 'magazine', 'aft', 'center', 30],
      ['hull_ap', '後部左舷船体', 'hull', 'aft', 'port', 12],
      ['hull_as', '後部右舷船体', 'hull', 'aft', 'starboard', 12],
      ['prop', 'スクリュー・舵', 'propulsion', 'aft', 'center', 14]
    ],
    cv: [
      ['hng_f', '前部甲板/格納', 'hangar', 'fore', 'center', 6],
      ['sec_fp', '前部左舷高角砲', 'secGun', 'fore', 'port', 4],
      ['sec_fs', '前部右舷高角砲', 'secGun', 'fore', 'starboard', 4],
      ['brg', '艦橋', 'bridge', 'mid', 'starboard', 6],
      ['hng_a', '後部甲板/格納', 'hangar', 'aft', 'center', 6],
      ['sec_ap', '後部左舷高角砲', 'secGun', 'aft', 'port', 4],
      ['sec_as', '後部右舷高角砲', 'secGun', 'aft', 'starboard', 4],
      ['mag_f', '前部弾薬庫', 'magazine', 'fore', 'center', 15],
      ['hull_fp', '前部左舷船体', 'hull', 'fore', 'port', 5],
      ['hull_fs', '前部右舷船体', 'hull', 'fore', 'starboard', 5],
      ['eng1', '第1機関室', 'engine', 'mid', 'port', 12],
      ['eng2', '第2機関室', 'engine', 'mid', 'starboard', 12],
      ['gen1', '第1発電機', 'generator', 'mid', 'port', 10],
      ['gen2', '第2発電機', 'generator', 'mid', 'starboard', 10],
      ['mag_a', '後部弾薬庫', 'magazine', 'aft', 'center', 15],
      ['hull_ap', '後部左舷船体', 'hull', 'aft', 'port', 5],
      ['hull_as', '後部右舷船体', 'hull', 'aft', 'starboard', 5],
      ['prop', 'スクリュー・舵', 'propulsion', 'aft', 'center', 6]
    ],
    cvl: [
      ['hng_f', '前部甲板/格納', 'hangar', 'fore', 'center', 4],
      ['brg', '艦橋', 'bridge', 'fore', 'starboard', 4],
      ['sec_p', '左舷高角砲群', 'secGun', 'mid', 'port', 3],
      ['sec_s', '右舷高角砲群', 'secGun', 'mid', 'starboard', 3],
      ['hng_a', '後部甲板/格納', 'hangar', 'aft', 'center', 4],
      ['mag_f', '弾薬庫', 'magazine', 'fore', 'center', 10],
      ['hull_p', '左舷船体', 'hull', 'fore', 'port', 4],
      ['eng1', '第1機関室', 'engine', 'mid', 'port', 8],
      ['eng2', '第2機関室', 'engine', 'mid', 'starboard', 8],
      ['gen1', '発電機', 'generator', 'mid', 'center', 7],
      ['hull_s', '右舷船体', 'hull', 'aft', 'starboard', 4],
      ['prop', 'スクリュー・舵', 'propulsion', 'aft', 'center', 5]
    ],
    ca: [
      ['mg1', '前部主砲群', 'mainGun', 'fore', 'center', 6],
      ['brg', '艦橋', 'bridge', 'fore', 'center', 6],
      ['sec_p', '左舷高角砲・機銃', 'secGun', 'mid', 'port', 4],
      ['sec_s', '右舷高角砲・機銃', 'secGun', 'mid', 'starboard', 4],
      ['torp', '魚雷発射管', 'torpedo', 'mid', 'center', 3],
      ['mg2', '後部主砲群', 'mainGun', 'aft', 'center', 6],
      ['mag_f', '前部弾薬庫', 'magazine', 'fore', 'center', 13],
      ['hull_p', '左舷船体', 'hull', 'fore', 'port', 5],
      ['eng1', '第1機関室', 'engine', 'mid', 'port', 12],
      ['eng2', '第2機関室', 'engine', 'mid', 'starboard', 12],
      ['gen1', '第1発電機', 'generator', 'mid', 'port', 10],
      ['gen2', '第2発電機', 'generator', 'mid', 'starboard', 10],
      ['mag_a', '後部弾薬庫', 'magazine', 'aft', 'center', 13],
      ['hull_s', '右舷船体', 'hull', 'aft', 'starboard', 5],
      ['prop', 'スクリュー・舵', 'propulsion', 'aft', 'center', 5]
    ],
    ca_tone: [
      ['mg1', '1・2番主砲群', 'mainGun', 'fore', 'center', 6],
      ['mg2', '3・4番主砲群', 'mainGun', 'fore', 'center', 6],
      ['brg', '艦橋', 'bridge', 'fore', 'center', 6],
      ['sec_p', '左舷高角砲・機銃', 'secGun', 'mid', 'port', 4],
      ['sec_s', '右舷高角砲・機銃', 'secGun', 'mid', 'starboard', 4],
      ['torp', '魚雷発射管', 'torpedo', 'mid', 'center', 3],
      ['hng_a', '水上機作業甲板', 'hangar', 'aft', 'center', 3],
      ['mag_f', '前部弾薬庫', 'magazine', 'fore', 'center', 13],
      ['hull_p', '左舷船体', 'hull', 'fore', 'port', 5],
      ['eng1', '第1機関室', 'engine', 'mid', 'port', 12],
      ['eng2', '第2機関室', 'engine', 'mid', 'starboard', 12],
      ['gen1', '第1発電機', 'generator', 'mid', 'port', 10],
      ['gen2', '第2発電機', 'generator', 'mid', 'starboard', 10],
      ['hull_s', '右舷船体', 'hull', 'aft', 'starboard', 5],
      ['prop', 'スクリュー・舵', 'propulsion', 'aft', 'center', 5]
    ],
    cl: [
      ['mg1', '前部主砲', 'mainGun', 'fore', 'center', 3],
      ['brg', '艦橋', 'bridge', 'fore', 'center', 3],
      ['sec_p', '左舷高角砲・機銃', 'secGun', 'mid', 'port', 2],
      ['sec_s', '右舷高角砲・機銃', 'secGun', 'mid', 'starboard', 2],
      ['torp', '魚雷発射管', 'torpedo', 'mid', 'center', 2],
      ['mg2', '後部主砲', 'mainGun', 'aft', 'center', 3],
      ['mag_f', '弾薬庫', 'magazine', 'fore', 'center', 6],
      ['eng1', '機関室', 'engine', 'mid', 'center', 6],
      ['gen1', '発電機', 'generator', 'mid', 'center', 5],
      ['hull_p', '左舷船体', 'hull', 'mid', 'port', 3],
      ['hull_s', '右舷船体', 'hull', 'mid', 'starboard', 3],
      ['prop', 'スクリュー・舵', 'propulsion', 'aft', 'center', 3]
    ],
    cl_aa: [
      ['mg1', '前部両用砲群', 'mainGun', 'fore', 'center', 4],
      ['brg', '艦橋', 'bridge', 'fore', 'center', 4],
      ['sec_p', '左舷対空機銃群', 'secGun', 'mid', 'port', 3],
      ['sec_s', '右舷対空機銃群', 'secGun', 'mid', 'starboard', 3],
      ['torp', '魚雷発射管', 'torpedo', 'mid', 'center', 2],
      ['mg2', '後部両用砲群', 'mainGun', 'aft', 'center', 4],
      ['mag_f', '弾薬庫', 'magazine', 'fore', 'center', 7],
      ['eng1', '機関室', 'engine', 'mid', 'center', 7],
      ['gen1', '発電機', 'generator', 'mid', 'center', 6],
      ['hull_p', '左舷船体', 'hull', 'mid', 'port', 3],
      ['hull_s', '右舷船体', 'hull', 'mid', 'starboard', 3],
      ['prop', 'スクリュー・舵', 'propulsion', 'aft', 'center', 3]
    ],
    dd: [
      ['mg1', '前部主砲', 'mainGun', 'fore', 'center', 1],
      ['brg', '艦橋', 'bridge', 'fore', 'center', 1],
      ['sec_m', '対空機銃', 'secGun', 'mid', 'center', 1],
      ['torp', '魚雷発射管', 'torpedo', 'mid', 'center', 1],
      ['mg2', '後部主砲', 'mainGun', 'aft', 'center', 1],
      ['mag_f', '弾薬庫', 'magazine', 'fore', 'center', 2],
      ['eng1', '機関室', 'engine', 'mid', 'center', 2],
      ['gen1', '発電機', 'generator', 'mid', 'center', 2],
      ['hull_p', '左舷船体', 'hull', 'mid', 'port', 1],
      ['hull_s', '右舷船体', 'hull', 'mid', 'starboard', 1],
      ['prop', 'スクリュー・舵', 'propulsion', 'aft', 'center', 1]
    ],
    pb: [
      ['mg1', '1番12cm砲', 'mainGun', 'fore', 'center', 1],
      ['brg', '艦橋', 'bridge', 'fore', 'center', 1],
      ['sec_m', '25mm対空機銃', 'secGun', 'mid', 'center', 1],
      ['mg2', '2番12cm砲', 'mainGun', 'aft', 'center', 1],
      ['mag_f', '弾薬・爆雷庫', 'magazine', 'fore', 'center', 2],
      ['eng1', '機関室', 'engine', 'mid', 'center', 2],
      ['gen1', '発電機', 'generator', 'mid', 'center', 1],
      ['hull_p', '左舷船体', 'hull', 'mid', 'port', 1],
      ['hull_s', '右舷船体', 'hull', 'mid', 'starboard', 1],
      ['hull_a', '大発・揚陸区画', 'hull', 'aft', 'center', 1],
      ['prop', 'スクリュー・舵', 'propulsion', 'aft', 'center', 1]
    ],
    aux: [
      ['brg', '艦橋', 'bridge', 'fore', 'center', 1],
      ['sec_m', '自衛火器', 'secGun', 'mid', 'center', 1],
      ['hull_p', '左舷船倉', 'hull', 'mid', 'port', 1],
      ['eng1', '機関室', 'engine', 'mid', 'center', 2],
      ['gen1', '発電機', 'generator', 'mid', 'center', 1],
      ['hull_s', '右舷船倉', 'hull', 'mid', 'starboard', 1],
      ['prop', 'スクリュー・舵', 'propulsion', 'aft', 'center', 1]
    ]
  };

  // 艦種・兵装マスター（weaponLabelsで区画ごとの実兵装名を指定）
  const SHIP_CLASSES = {
    // 日本軍艦艇
    shokaku_cv: {
      name: '翔鶴型正規空母', role: 'CV', layout: 'cv', ecoKt: 16, cruiseKt: 22, maxKt: 30, aa: 16, asw: 2, cargo: 0, buoyancy: 130, torpedoDefense: 3, airCap: 72,
      mainGunName: '12.7cm連装高角砲×8', torpName: null, refitOptions: ['aa_1944'],
      weaponLabels: {
        sec_fp: '12.7cm連装高角砲', sec_fs: '12.7cm連装高角砲',
        sec_ap: '12.7cm連装高角砲・25mm機銃', sec_as: '12.7cm連装高角砲・25mm機銃'
      }
    },
    ryujo_cv: {
      name: '龍驤型軽空母', role: 'CV', layout: 'cvl', ecoKt: 15, cruiseKt: 20, maxKt: 27, aa: 10, asw: 2, cargo: 0, buoyancy: 75, torpedoDefense: 1, airCap: 36,
      mainGunName: '12.7cm連装高角砲×4', torpName: null, refitOptions: ['aa_1943'],
      weaponLabels: { sec_p: '12.7cm連装高角砲・25mm機銃', sec_s: '12.7cm連装高角砲・25mm機銃' }
    },
    kongo_bb: {
      name: '金剛型高速戦艦', role: 'BB', layout: 'bb', ecoKt: 16, cruiseKt: 21, maxKt: 28, aa: 18, asw: 0, cargo: 0, buoyancy: 160, torpedoDefense: 3, airCap: 3,
      mainGunName: '36cm連装砲×4', torpName: null, refitOptions: ['aa_1944'],
      weaponLabels: {
        mg1: '1番36cm連装砲', mg2: '2番36cm連装砲', mg3: '3番36cm連装砲', mg4: '4番36cm連装砲',
        sec_p: '15cm副砲・12.7cm高角砲', sec_s: '15cm副砲・12.7cm高角砲'
      }
    },
    nagato_bb: {
      name: '長門型戦艦', role: 'BB', layout: 'bb', ecoKt: 14, cruiseKt: 19, maxKt: 24, aa: 18, asw: 0, cargo: 0, buoyancy: 180, torpedoDefense: 4, airCap: 3,
      mainGunName: '41cm連装砲×4', torpName: null, refitOptions: ['aa_1944'],
      weaponLabels: {
        mg1: '1番41cm連装砲', mg2: '2番41cm連装砲', mg3: '3番41cm連装砲', mg4: '4番41cm連装砲',
        sec_p: '14cm副砲・12.7cm高角砲', sec_s: '14cm副砲・12.7cm高角砲'
      }
    },
    takao_ca: {
      name: '高雄型重巡', role: 'CA', layout: 'ca', ecoKt: 16, cruiseKt: 22, maxKt: 31, aa: 14, asw: 2, cargo: 0, buoyancy: 95, torpedoDefense: 2, airCap: 3,
      mainGunName: '20.3cm連装砲×5', torpName: '61cm四連装魚雷×4', refitOptions: ['aa_1944'],
      weaponLabels: { mg1: '前部20.3cm連装砲', mg2: '後部20.3cm連装砲', sec_p: '12.7cm連装高角砲', sec_s: '12.7cm連装高角砲・25mm機銃', torp: '61cm四連装魚雷' }
    },
    myoko_ca: {
      name: '妙高型重巡', role: 'CA', layout: 'ca', ecoKt: 16, cruiseKt: 22, maxKt: 31, aa: 14, asw: 2, cargo: 0, buoyancy: 95, torpedoDefense: 2, airCap: 3,
      mainGunName: '20.3cm連装砲×5', torpName: '61cm四連装魚雷×4', refitOptions: ['aa_1944'],
      weaponLabels: { mg1: '前部20.3cm連装砲', mg2: '後部20.3cm連装砲', sec_p: '12.7cm連装高角砲', sec_s: '12.7cm連装高角砲・25mm機銃', torp: '61cm四連装魚雷' }
    },
    mogami_ca: {
      name: '最上型重巡', role: 'CA', layout: 'ca', ecoKt: 16, cruiseKt: 22, maxKt: 31, aa: 14, asw: 2, cargo: 0, buoyancy: 92, torpedoDefense: 2, airCap: 3,
      mainGunName: '20.3cm連装砲×5', torpName: '61cm三連装魚雷×4', refitOptions: ['aa_1944'],
      weaponLabels: { mg1: '前部20.3cm連装砲', mg2: '後部20.3cm連装砲', sec_p: '12.7cm連装高角砲', sec_s: '12.7cm連装高角砲・25mm機銃', torp: '61cm三連装魚雷' }
    },
    tone_ca: {
      name: '利根型航空重巡', role: 'CA', layout: 'ca_tone', ecoKt: 16, cruiseKt: 22, maxKt: 31, aa: 14, asw: 4, cargo: 0, buoyancy: 95, torpedoDefense: 2, airCap: 5,
      mainGunName: '20.3cm連装砲×4', torpName: '61cm三連装魚雷×4', refitOptions: ['aa_1944'],
      weaponLabels: { mg1: '1・2番20.3cm連装砲', mg2: '3・4番20.3cm連装砲', sec_p: '12.7cm連装高角砲', sec_s: '12.7cm連装高角砲・25mm機銃', torp: '61cm三連装魚雷' }
    },
    chokai_ca: {
      name: '鳥海型重巡', role: 'CA', layout: 'ca', ecoKt: 16, cruiseKt: 22, maxKt: 31, aa: 12, asw: 2, cargo: 0, buoyancy: 95, torpedoDefense: 2, airCap: 3,
      mainGunName: '20.3cm連装砲×5', torpName: '61cm四連装魚雷×4', refitOptions: ['aa_1944'],
      weaponLabels: { mg1: '前部20.3cm連装砲', mg2: '後部20.3cm連装砲', sec_p: '12cm単装高角砲', sec_s: '12cm単装高角砲・25mm機銃', torp: '61cm四連装魚雷' }
    },
    aoba_ca: {
      name: '青葉型重巡', role: 'CA', layout: 'ca', ecoKt: 16, cruiseKt: 21, maxKt: 30, aa: 12, asw: 2, cargo: 0, buoyancy: 80, torpedoDefense: 1, airCap: 2,
      mainGunName: '20.3cm連装砲×3', torpName: '61cm四連装魚雷×2', refitOptions: ['aa_1944'],
      weaponLabels: { mg1: '前部20.3cm連装砲', mg2: '後部20.3cm連装砲', sec_p: '12cm単装高角砲', sec_s: '12cm単装高角砲・25mm機銃', torp: '61cm四連装魚雷' }
    },
    furutaka_ca: {
      name: '古鷹型重巡', role: 'CA', layout: 'ca', ecoKt: 16, cruiseKt: 21, maxKt: 30, aa: 10, asw: 2, cargo: 0, buoyancy: 80, torpedoDefense: 1, airCap: 2,
      mainGunName: '20.3cm連装砲×3', torpName: '61cm四連装魚雷×2', refitOptions: ['aa_1944'],
      weaponLabels: { mg1: '前部20.3cm連装砲', mg2: '後部20.3cm連装砲', sec_p: '12cm単装高角砲', sec_s: '12cm単装高角砲・機銃', torp: '61cm四連装魚雷' }
    },
    nagara_cl: {
      name: '長良型軽巡', role: 'CL', layout: 'cl', ecoKt: 16, cruiseKt: 22, maxKt: 31, aa: 10, asw: 6, cargo: 1, buoyancy: 55, torpedoDefense: 1, airCap: 1,
      mainGunName: '14cm単装砲×7', torpName: '61cm連装魚雷×4', refitOptions: ['aa_1944', 'asw_upgrade'],
      weaponLabels: { mg1: '前部14cm単装砲', mg2: '後部14cm単装砲', sec_p: '8cm高角砲・13mm機銃', sec_s: '25mm連装機銃', torp: '61cm連装魚雷' }
    },
    sendai_cl: {
      name: '川内型軽巡', role: 'CL', layout: 'cl', ecoKt: 16, cruiseKt: 22, maxKt: 31, aa: 10, asw: 6, cargo: 1, buoyancy: 55, torpedoDefense: 1, airCap: 1,
      mainGunName: '14cm単装砲×7', torpName: '61cm連装魚雷×4', refitOptions: ['aa_1944', 'asw_upgrade'],
      weaponLabels: { mg1: '前部14cm単装砲', mg2: '後部14cm単装砲', sec_p: '8cm高角砲・13mm機銃', sec_s: '25mm連装機銃', torp: '61cm連装魚雷' }
    },
    tenryu_cl: {
      name: '天龍型軽巡', role: 'CL', layout: 'dd', ecoKt: 16, cruiseKt: 21, maxKt: 29, aa: 8, asw: 6, cargo: 1, buoyancy: 45, torpedoDefense: 0, airCap: 0,
      mainGunName: '14cm単装砲×4', torpName: '53cm三連装魚雷×2', refitOptions: ['asw_upgrade'],
      weaponLabels: { mg1: '前部14cm単装砲', mg2: '後部14cm単装砲', sec_m: '25mm連装機銃', torp: '53cm三連装魚雷' }
    },
    yubari_cl: {
      name: '夕張型軽巡', role: 'CL', layout: 'dd', ecoKt: 16, cruiseKt: 21, maxKt: 29, aa: 10, asw: 6, cargo: 1, buoyancy: 42, torpedoDefense: 0, airCap: 0,
      mainGunName: '14cm連装砲×2', torpName: '61cm連装魚雷×2', refitOptions: ['aa_1944'],
      weaponLabels: { mg1: '前部14cm連装砲', mg2: '後部14cm連装砲', sec_m: '12cm高角砲・25mm機銃', torp: '61cm連装魚雷' }
    },
    yugumo_dd: {
      name: '夕雲型駆逐艦', role: 'DD', layout: 'dd', ecoKt: 16, cruiseKt: 22, maxKt: 31, aa: 10, asw: 11, cargo: 1, buoyancy: 33, torpedoDefense: 0, airCap: 0,
      mainGunName: '12.7cm連装砲×3', torpName: '61cm四連装魚雷×2', refitOptions: ['aa_1944', 'asw_upgrade'],
      weaponLabels: { mg1: '前部12.7cm連装砲', mg2: '後部12.7cm連装砲', sec_m: '25mm連装機銃', torp: '61cm四連装魚雷' }
    },
    kagero_dd: {
      name: '陽炎型駆逐艦', role: 'DD', layout: 'dd', ecoKt: 16, cruiseKt: 22, maxKt: 31, aa: 8, asw: 10, cargo: 1, buoyancy: 32, torpedoDefense: 0, airCap: 0,
      mainGunName: '12.7cm連装砲×3', torpName: '61cm四連装魚雷×2', refitOptions: ['aa_1944', 'asw_upgrade'],
      weaponLabels: { mg1: '前部12.7cm連装砲', mg2: '後部12.7cm連装砲', sec_m: '25mm連装機銃', torp: '61cm四連装魚雷' }
    },
    shiratsuyu_dd: {
      name: '白露型駆逐艦', role: 'DD', layout: 'dd', ecoKt: 16, cruiseKt: 22, maxKt: 30, aa: 8, asw: 10, cargo: 1, buoyancy: 30, torpedoDefense: 0, airCap: 0,
      mainGunName: '12.7cm連装砲×2・単装×1', torpName: '61cm四連装魚雷×2', refitOptions: ['aa_1944', 'asw_upgrade'],
      weaponLabels: { mg1: '前部12.7cm連装砲', mg2: '後部12.7cm連装・単装砲', sec_m: '13mm・25mm機銃', torp: '61cm四連装魚雷' }
    },
    mutsuki_dd: {
      name: '睦月型旧式駆逐', role: 'DD', layout: 'dd', ecoKt: 15, cruiseKt: 21, maxKt: 29, aa: 6, asw: 8, cargo: 2, buoyancy: 26, torpedoDefense: 0, airCap: 0,
      mainGunName: '12cm単装砲×4', torpName: '61cm三連装魚雷×2', refitOptions: ['apd_transport', 'asw_upgrade'],
      weaponLabels: { mg1: '前部12cm単装砲', mg2: '後部12cm単装砲', sec_m: '13mm対空機銃', torp: '61cm三連装魚雷' }
    },
    kamikaze_dd: {
      name: '神風型旧式駆逐', role: 'DD', layout: 'dd', ecoKt: 15, cruiseKt: 21, maxKt: 29, aa: 6, asw: 8, cargo: 2, buoyancy: 26, torpedoDefense: 0, airCap: 0,
      mainGunName: '12cm単装砲×4', torpName: '53cm連装魚雷×3', refitOptions: ['apd_transport', 'asw_upgrade'],
      weaponLabels: { mg1: '前部12cm単装砲', mg2: '後部12cm単装砲', sec_m: '13mm対空機銃', torp: '53cm連装魚雷' }
    },
    pb_patrol: {
      name: '第一号型哨戒艇', role: 'PB', layout: 'pb', ecoKt: 11, cruiseKt: 15, maxKt: 18, aa: 6, asw: 11, cargo: 4, buoyancy: 24, torpedoDefense: 0, airCap: 0,
      mainGunName: '12cm単装砲×2', torpName: null, refitOptions: ['asw_upgrade'],
      weaponLabels: { mg1: '1番12cm単装砲', mg2: '2番12cm単装砲', sec_m: '25mm連装機銃' }
    },
    tp_transport: {
      name: '特設輸送船', role: 'TP', layout: 'aux', ecoKt: 10, cruiseKt: 13, maxKt: 16, aa: 2, asw: 0, cargo: 12, buoyancy: 48, torpedoDefense: 0, airCap: 0,
      mainGunName: '自衛機銃のみ', torpName: null, refitOptions: ['aa_defense'],
      weaponLabels: { sec_m: '自衛用7.7mm機銃' }
    },

    // 米軍艦艇
    lexington_cv: {
      name: 'レキシントン級空母', role: 'CV', layout: 'cv', ecoKt: 16, cruiseKt: 22, maxKt: 30, aa: 22, asw: 2, cargo: 0, buoyancy: 150, torpedoDefense: 3, airCap: 80,
      mainGunName: '12.7cm単装高角砲×12', torpName: null, refitOptions: ['aa_1944'],
      weaponLabels: {
        sec_fp: '12.7cm単装高角砲', sec_fs: '12.7cm単装高角砲',
        sec_ap: '28mm四連装・20mm機銃', sec_as: '28mm四連装・20mm機銃'
      }
    },
    yorktown_cv: {
      name: 'ヨークタウン級空母', role: 'CV', layout: 'cv', ecoKt: 16, cruiseKt: 22, maxKt: 30, aa: 24, asw: 2, cargo: 0, buoyancy: 125, torpedoDefense: 2, airCap: 80,
      mainGunName: '12.7cm単装高角砲×8', torpName: null, refitOptions: ['aa_1944'],
      weaponLabels: {
        sec_fp: '12.7cm単装高角砲', sec_fs: '12.7cm単装高角砲',
        sec_ap: '28mm四連装・20mm機銃', sec_as: '28mm四連装・20mm機銃'
      }
    },
    wasp_cv: {
      name: 'ワスプ級空母', role: 'CV', layout: 'cvl', ecoKt: 15, cruiseKt: 21, maxKt: 28, aa: 20, asw: 2, cargo: 0, buoyancy: 100, torpedoDefense: 1, airCap: 72,
      mainGunName: '12.7cm単装高角砲×8', torpName: null, refitOptions: [],
      weaponLabels: { sec_p: '12.7cm高角砲・28mm機銃', sec_s: '12.7cm高角砲・20mm機銃' }
    },
    nc_bb: {
      name: 'ノースカロライナ級戦艦', role: 'BB', layout: 'bb', ecoKt: 15, cruiseKt: 21, maxKt: 27, aa: 32, asw: 0, cargo: 0, buoyancy: 175, torpedoDefense: 4, airCap: 3,
      mainGunName: '40.6cm三連装砲×3', torpName: null, refitOptions: ['aa_1944'],
      weaponLabels: {
        mg1: '1番40.6cm三連装砲', mg2: '2番40.6cm三連装砲', mg3: '3番40.6cm三連装砲', mg4: '後部副砲指揮所',
        sec_p: '12.7cm連装両用砲・機銃', sec_s: '12.7cm連装両用砲・機銃'
      }
    },
    neworleans_ca: {
      name: 'ニューオーリンズ級重巡', role: 'CA', layout: 'ca', ecoKt: 16, cruiseKt: 22, maxKt: 30, aa: 18, asw: 2, cargo: 0, buoyancy: 90, torpedoDefense: 2, airCap: 4,
      mainGunName: '20.3cm三連装砲×3', torpName: null, refitOptions: ['aa_1944'],
      weaponLabels: { mg1: '前部20.3cm三連装砲', mg2: '後部20.3cm三連装砲', sec_p: '12.7cm単装高角砲', sec_s: '12.7cm高角砲・20mm機銃' }
    },
    portland_ca: {
      name: 'ポートランド級重巡', role: 'CA', layout: 'ca', ecoKt: 16, cruiseKt: 22, maxKt: 30, aa: 18, asw: 2, cargo: 0, buoyancy: 90, torpedoDefense: 2, airCap: 4,
      mainGunName: '20.3cm三連装砲×3', torpName: null, refitOptions: ['aa_1944'],
      weaponLabels: { mg1: '前部20.3cm三連装砲', mg2: '後部20.3cm三連装砲', sec_p: '12.7cm単装高角砲', sec_s: '12.7cm高角砲・20mm機銃' }
    },
    pensacola_ca: {
      name: 'ペンサコーラ級重巡', role: 'CA', layout: 'ca', ecoKt: 15, cruiseKt: 21, maxKt: 29, aa: 16, asw: 2, cargo: 0, buoyancy: 85, torpedoDefense: 1, airCap: 4,
      mainGunName: '20.3cm連装/三連装×4', torpName: null, refitOptions: ['aa_1944'],
      weaponLabels: { mg1: '前部20.3cm砲塔群', mg2: '後部20.3cm砲塔群', sec_p: '12.7cm単装高角砲', sec_s: '12.7cm高角砲・20mm機銃' }
    },
    atlanta_cl: {
      name: 'アトランタ級防空軽巡', role: 'CL', layout: 'cl_aa', ecoKt: 16, cruiseKt: 22, maxKt: 30, aa: 28, asw: 8, cargo: 0, buoyancy: 58, torpedoDefense: 1, airCap: 0,
      mainGunName: '12.7cm連装両用砲×8', torpName: '53cm四連装魚雷×2', refitOptions: ['aa_1944'],
      weaponLabels: { mg1: '前部12.7cm連装両用砲', mg2: '後部12.7cm連装両用砲', sec_p: '28mm四連装機銃', sec_s: '28mm四連装・20mm機銃', torp: '53cm四連装魚雷' }
    },
    fletcher_dd: {
      name: 'フレッチャー級駆逐艦', role: 'DD', layout: 'dd', ecoKt: 16, cruiseKt: 22, maxKt: 32, aa: 14, asw: 14, cargo: 1, buoyancy: 34, torpedoDefense: 0, airCap: 0,
      mainGunName: '12.7cm単装砲×5', torpName: '53cm五連装魚雷×2', refitOptions: ['aa_1944', 'asw_upgrade'],
      weaponLabels: { mg1: '前部12.7cm単装砲', mg2: '後部12.7cm単装砲', sec_m: '28mm・20mm対空機銃', torp: '53cm五連装魚雷' }
    },
    benson_dd: {
      name: 'ベンソン級駆逐艦', role: 'DD', layout: 'dd', ecoKt: 16, cruiseKt: 22, maxKt: 31, aa: 12, asw: 12, cargo: 1, buoyancy: 30, torpedoDefense: 0, airCap: 0,
      mainGunName: '12.7cm単装砲×4', torpName: '53cm五連装魚雷×2', refitOptions: ['aa_1944', 'asw_upgrade'],
      weaponLabels: { mg1: '前部12.7cm単装砲', mg2: '後部12.7cm単装砲', sec_m: '20mm対空機銃', torp: '53cm五連装魚雷' }
    },
    bagley_dd: {
      name: 'バッグレイ級駆逐艦', role: 'DD', layout: 'dd', ecoKt: 15, cruiseKt: 21, maxKt: 30, aa: 10, asw: 12, cargo: 1, buoyancy: 28, torpedoDefense: 0, airCap: 0,
      mainGunName: '12.7cm単装砲×4', torpName: '53cm四連装魚雷×4', refitOptions: ['aa_1944'],
      weaponLabels: { mg1: '前部12.7cm単装砲', mg2: '後部12.7cm単装砲', sec_m: '20mm対空機銃', torp: '53cm四連装魚雷' }
    },
    apd_us: {
      name: '高速輸送艦(APD)', role: 'APD', layout: 'pb', ecoKt: 15, cruiseKt: 20, maxKt: 25, aa: 8, asw: 8, cargo: 5, buoyancy: 26, torpedoDefense: 0, airCap: 0,
      mainGunName: '10.2cm単装砲×3', torpName: null, refitOptions: ['aa_1944'],
      weaponLabels: { mg1: '前部10.2cm単装砲', mg2: '後部10.2cm単装砲', sec_m: '20mm対空機銃' }
    }
  };

  // 将来実装する改装メニュー定義
  const REFIT_PRESETS = {
    apd_transport: { label: '高速輸送艦改装(APD)', deltaCruiseKt: -1, deltaMaxKt: -5, deltaAa: 2,  deltaAsw: 0, deltaCargo: 4 },
    aa_1943:       { label: '1943年型対空兵装強化', deltaCruiseKt: 0,  deltaAa: 6,  deltaAsw: 0, deltaCargo: 0, secGunLabel: '25mm三連装機銃増設' },
    aa_1944:       { label: '1944年型対空機銃増設', deltaCruiseKt: 0,  deltaAa: 10, deltaAsw: 0, deltaCargo: 0, secGunLabel: '25mm三連装機銃群' },
    asw_upgrade:   { label: '対潜爆雷・電探強化',   deltaCruiseKt: 0,  deltaAa: 2,  deltaAsw: 8, deltaCargo: 0 },
    aa_defense:    { label: '自衛用対空機銃装備',   deltaCruiseKt: 0,  deltaAa: 4,  deltaAsw: 0, deltaCargo: -1, secGunLabel: '25mm連装機銃' }
  };

  // パーツ配列の初期化（艦級別実兵装ラベル＋改装適用）
  function createShipParts(classKey, mods = []) {
    const base = SHIP_CLASSES[classKey];
    const tpl = LAYOUT_TEMPLATES[base?.layout || 'dd'] || LAYOUT_TEMPLATES.dd;
    const wLabels = base?.weaponLabels || {};
    let refitSecLabel = null;
    (mods || []).forEach((mk) => {
      if (REFIT_PRESETS[mk]?.secGunLabel) refitSecLabel = REFIT_PRESETS[mk].secGunLabel;
    });

    return tpl.map(([id, fallbackLabel, type, pos, side, armor]) => {
      let label = wLabels[id] || fallbackLabel;
      if (type === 'secGun' && refitSecLabel) label = refitSecLabel;
      return {
        id,
        label,
        type,
        pos,
        side,
        armor,
        hp: 100,
        fire: 0,
        flood: 0,
        submerged: false
      };
    });
  }

  // 個別艦艇データの生成＆パーツ状態の保証（ディープコピー対応）
  function ensureShipState(ship) {
    if (!ship) return null;
    if (!Array.isArray(ship.parts) || !ship.parts.length) {
      ship.parts = createShipParts(ship.classKey, ship.mods || []);
    } else {
      ship.parts = ship.parts.map((p) => ({ ...p }));
    }
    if (typeof ship.listDeg !== 'number') ship.listDeg = 0;
    if (typeof ship.counterFloodCount !== 'number') ship.counterFloodCount = 0;
    if (typeof ship.sunk !== 'boolean') ship.sunk = false;
    if (!ship.sunkReason) ship.sunkReason = null;
    return ship;
  }

  const s = (name, classKey, mods = []) => ({ name, classKey, mods });

  // 1942年8月24日 06:00時点 日米全9艦隊初期データ（TF18は8/26 04:00増援出現）
  const INITIAL_FLEET_DEFS = [
    // === 日本軍（5艦隊） ===
    {
      id: 'jp_3rd_fleet',
      name: '第三艦隊主隊',
      short: '第三艦隊主隊',
      owner: 'JP',
      type: 'CV',
      spawnTurn: 1,
      lat: -4.85,
      lon: 158.60,
      speedMode: 'cruise',
      fuel: 2600,
      maxFuel: 3100,
      baseFuelPerHour: 20,
      ecoFuelMultiplier: 0.55,
      maxFuelMultiplier: 1.8,
      reconNm: 140,
      knownBy: { JP: true, US: false },
      ships: [
        s('翔鶴', 'shokaku_cv'), s('瑞鶴', 'shokaku_cv'),
        s('陸奥', 'nagato_bb'), s('比叡', 'kongo_bb'), s('霧島', 'kongo_bb'),
        s('熊野', 'mogami_ca'), s('筑摩', 'tone_ca'), s('長良', 'nagara_cl'),
        s('秋雲', 'kagero_dd'), s('夕雲', 'yugumo_dd'), s('巻雲', 'yugumo_dd'),
        s('風雲', 'yugumo_dd'), s('初風', 'kagero_dd'), s('舞風', 'kagero_dd')
      ]
    },
    {
      id: 'jp_ryujo_det',
      name: '機動部隊支隊（龍驤支隊）',
      short: '龍驤支隊',
      owner: 'JP',
      type: 'CV',
      spawnTurn: 1,
      lat: -6.15,
      lon: 159.35,
      speedMode: 'cruise',
      fuel: 1100,
      maxFuel: 1300,
      baseFuelPerHour: 9,
      ecoFuelMultiplier: 0.55,
      maxFuelMultiplier: 1.8,
      reconNm: 115,
      knownBy: { JP: true, US: false },
      ships: [
        s('龍驤', 'ryujo_cv'), s('利根', 'tone_ca'),
        s('天津風', 'kagero_dd'), s('時津風', 'kagero_dd')
      ]
    },
    {
      id: 'jp_2nd_fleet',
      name: '第二艦隊（前進部隊）',
      short: '前進部隊',
      owner: 'JP',
      type: 'CA',
      spawnTurn: 1,
      lat: -5.55,
      lon: 157.85,
      speedMode: 'cruise',
      fuel: 1900,
      maxFuel: 2300,
      baseFuelPerHour: 14,
      ecoFuelMultiplier: 0.55,
      maxFuelMultiplier: 1.8,
      reconNm: 95,
      knownBy: { JP: true, US: false },
      ships: [
        s('愛宕', 'takao_ca'), s('高雄', 'takao_ca'), s('摩耶', 'takao_ca'),
        s('妙高', 'myoko_ca'), s('羽黒', 'myoko_ca'),
        s('由良', 'nagara_cl'),
        s('黒潮', 'kagero_dd'), s('親潮', 'kagero_dd'), s('早潮', 'kagero_dd'), s('峰雲', 'shiratsuyu_dd')
      ]
    },
    {
      id: 'jp_reinforce',
      name: 'ガダルカナル増援船団',
      short: '増援船団',
      owner: 'JP',
      type: 'TP',
      spawnTurn: 1,
      lat: -6.40,
      lon: 157.20,
      speedMode: 'cruise',
      fuel: 1400,
      maxFuel: 1600,
      baseFuelPerHour: 10,
      ecoFuelMultiplier: 0.55,
      maxFuelMultiplier: 1.7,
      reconNm: 65,
      knownBy: { JP: true, US: false },
      ships: [
        s('ぼすとん丸', 'tp_transport'), s('大福丸', 'tp_transport'), s('金龍丸', 'tp_transport'),
        s('神通', 'sendai_cl'),
        s('海風', 'shiratsuyu_dd'), s('江風', 'shiratsuyu_dd'), s('涼風', 'shiratsuyu_dd'),
        s('睦月', 'mutsuki_dd'), s('弥生', 'mutsuki_dd'),
        s('哨戒艇1号', 'pb_patrol'), s('哨戒艇2号', 'pb_patrol'),
        s('哨戒艇34号', 'pb_patrol'), s('哨戒艇35号', 'pb_patrol')
      ]
    },
    {
      id: 'jp_8th_fleet',
      name: '第八艦隊（外南洋部隊）',
      short: '第八艦隊',
      owner: 'JP',
      type: 'CA',
      spawnTurn: 1,
      lat: -6.95,
      lon: 156.10,
      speedMode: 'cruise',
      fuel: 1500,
      maxFuel: 1800,
      baseFuelPerHour: 12,
      ecoFuelMultiplier: 0.55,
      maxFuelMultiplier: 1.8,
      reconNm: 90,
      knownBy: { JP: true, US: false },
      ships: [
        s('鳥海', 'chokai_ca'), s('青葉', 'aoba_ca'), s('衣笠', 'aoba_ca'), s('古鷹', 'furutaka_ca'),
        s('天龍', 'tenryu_cl'), s('夕張', 'yubari_cl'), s('追風', 'kamikaze_dd')
      ]
    },

    // === 米軍（初期3艦隊＋8/26 04:00増援1艦隊） ===
    {
      id: 'us_tf61_1',
      name: '第61任務部隊 第1群（サラトガ基幹）',
      short: 'TF61.1',
      owner: 'US',
      type: 'CV',
      spawnTurn: 1,
      lat: -9.35,
      lon: 163.20,
      speedMode: 'cruise',
      fuel: 2200,
      maxFuel: 2600,
      baseFuelPerHour: 16,
      ecoFuelMultiplier: 0.55,
      maxFuelMultiplier: 1.8,
      reconNm: 145,
      knownBy: { JP: false, US: true },
      ships: [
        s('サラトガ', 'lexington_cv'),
        s('ミネアポリス', 'neworleans_ca'), s('ニューオーリンズ', 'neworleans_ca'),
        s('フェルプス', 'benson_dd'), s('ファラガット', 'bagley_dd'),
        s('ウォーデン', 'bagley_dd'), s('マクドノー', 'bagley_dd'), s('デール', 'bagley_dd')
      ]
    },
    {
      id: 'us_tf61_2',
      name: '第61任務部隊 第2群（エンタープライズ基幹）',
      short: 'TF61.2',
      owner: 'US',
      type: 'CV',
      spawnTurn: 1,
      lat: -9.85,
      lon: 163.75,
      speedMode: 'cruise',
      fuel: 2300,
      maxFuel: 2700,
      baseFuelPerHour: 17,
      ecoFuelMultiplier: 0.55,
      maxFuelMultiplier: 1.8,
      reconNm: 145,
      knownBy: { JP: false, US: true },
      ships: [
        s('エンタープライズ', 'yorktown_cv'),
        s('ノースカロライナ', 'nc_bb'),
        s('ポートランド', 'portland_ca'), s('アトランタ', 'atlanta_cl'),
        s('バルチ', 'benson_dd'), s('モーリー', 'bagley_dd'), s('エルレット', 'benson_dd'),
        s('ベンハム', 'bagley_dd'), s('グウィン', 'benson_dd'), s('グレイソン', 'benson_dd')
      ]
    },
    {
      id: 'us_tf18',
      name: '第18任務部隊（ワスプ基幹）',
      short: 'TF18',
      owner: 'US',
      type: 'CV',
      spawnTurn: 47, // 8/26 04:00 南方補給完了後に戦場南東から増援出現
      lat: -13.60,
      lon: 164.20,
      speedMode: 'cruise',
      fuel: 2500,
      maxFuel: 2500,
      baseFuelPerHour: 16,
      ecoFuelMultiplier: 0.55,
      maxFuelMultiplier: 1.8,
      reconNm: 135,
      knownBy: { JP: false, US: true },
      ships: [
        s('ワスプ', 'wasp_cv'),
        s('サンフランシスコ', 'neworleans_ca'), s('ソルトレイクシティ', 'pensacola_ca'),
        s('サンフアン', 'atlanta_cl'),
        s('ファレンホルト', 'benson_dd'), s('アーロン・ワード', 'benson_dd'), s('ブキャナン', 'benson_dd'),
        s('ランズダウン', 'benson_dd'), s('ラフィー', 'benson_dd'), s('スタレット', 'benson_dd')
      ]
    },
    {
      id: 'us_tf62_screen',
      name: 'ガダルカナル警戒部隊',
      short: 'ガ島警戒隊',
      owner: 'US',
      type: 'DD',
      spawnTurn: 1,
      lat: -9.28,
      lon: 160.02,
      speedMode: 'cruise',
      fuel: 800,
      maxFuel: 1000,
      baseFuelPerHour: 7,
      ecoFuelMultiplier: 0.55,
      maxFuelMultiplier: 1.8,
      reconNm: 55,
      knownBy: { JP: false, US: true },
      ships: [
        s('ブルー', 'bagley_dd'), s('ヘンリー', 'bagley_dd'),
        s('コルホーン', 'apd_us'), s('リトル', 'apd_us')
      ]
    }
  ];

  const isLightCruiserOrLarger = (role) => ['CL', 'CA', 'BB', 'CV'].includes(role);
  const isAdjacentPos = (a, b) => (a === 'fore' && b === 'mid') || (a === 'mid' && (b === 'fore' || b === 'aft')) || (a === 'aft' && b === 'mid');

  // 個別艦艇の最終性能計算（改装補正＋パーツ損傷・浸水・傾斜・電力・推進器連動）
  function getShipEffectiveStats(ship) {
    if (!ship.parts || !ship.parts.length) ensureShipState(ship);
    const base = SHIP_CLASSES[ship?.classKey] || {
      name: '不明艦', role: 'DD', ecoKt: 14, cruiseKt: 18, maxKt: 24, aa: 4, asw: 4, cargo: 0, buoyancy: 30, torpedoDefense: 0, airCap: 0
    };
    const baseCruise = base.cruiseKt || 18;
    const baseMax = base.maxKt || Math.round(baseCruise * 1.35);
    const baseEco = base.ecoKt || Math.round(baseCruise * 0.75);

    let aa = base.aa || 0;
    let asw = base.asw || 0;
    let cargo = base.cargo || 0;
    let dKtMod = 0, dMaxKtMod = 0;

    (ship?.mods || []).forEach((modKey) => {
      const m = REFIT_PRESETS[modKey];
      if (!m) return;
      const dKt = m.deltaCruiseKt || 0;
      dKtMod += dKt;
      dMaxKtMod += m.deltaMaxKt !== undefined ? m.deltaMaxKt : dKt;
      aa += m.deltaAa || 0;
      asw += m.deltaAsw || 0;
      cargo += m.deltaCargo || 0;
    });

    const parts = ship.parts || [];
    const engines = parts.filter((p) => p.type === 'engine');
    const gens = parts.filter((p) => p.type === 'generator');
    const props = parts.filter((p) => p.type === 'propulsion');
    const mainGuns = parts.filter((p) => p.type === 'mainGun');
    const secGuns = parts.filter((p) => p.type === 'secGun');
    const torps = parts.filter((p) => p.type === 'torpedo');
    const hangars = parts.filter((p) => p.type === 'hangar');
    const bridges = parts.filter((p) => p.type === 'bridge');

    const engineRatio = engines.length
      ? engines.reduce((acc, p) => acc + (p.hp > 0 ? Math.max(0.25, p.hp / 100) : 0), 0) / engines.length
      : 1.0;

    const powerRatio = gens.length
      ? gens.reduce((acc, p) => acc + (!p.submerged && p.hp > 0 ? (p.hp >= 50 ? 1 : 0.5) : 0), 0) / gens.length
      : 1.0;

    const propPart = props[0];
    let propFactor = 1.0;
    let rudderBroken = false;
    if (propPart) {
      if (propPart.hp <= 0) { propFactor = 0.35; rudderBroken = true; }
      else if (propPart.hp <= 60) { propFactor = 0.72; }
    }

    let portFlood = 0, stbdFlood = 0, totalFlood = 0, fireCount = 0, destroyedCount = 0;
    parts.forEach((p) => {
      if (p.hp <= 0) destroyedCount += 1;
      if (p.fire > 0) fireCount += p.fire;
      if (p.flood > 0) {
        const fVal = p.flood * 8;
        totalFlood += fVal;
        if (p.side === 'port') portFlood += fVal;
        else if (p.side === 'starboard') stbdFlood += fVal;
      }
    });

    const maxBuoyancy = base.buoyancy || 40;
    const counterFloodPenalty = (ship.counterFloodCount || 0) * (maxBuoyancy * 0.14);
    const remainingBuoyancy = Math.max(0, Math.round(maxBuoyancy - totalFlood - counterFloodPenalty));

    const rawList = ((stbdFlood - portFlood) / Math.max(15, maxBuoyancy)) * 45;
    const effectiveList = Math.round((rawList / (1 + (ship.counterFloodCount || 0) * 1.1)) * 10) / 10;
    ship.listDeg = effectiveList;
    const absList = Math.abs(effectiveList);

    const floodSpeedFactor = Math.max(0.4, 1 - (totalFlood / Math.max(20, maxBuoyancy)) * 0.65);
    const speedFactor = engineRatio * propFactor * floodSpeedFactor;
    const nominalMax = Math.max(10, baseMax + dMaxKtMod);
    const nominalCruise = Math.max(8, baseCruise + dKtMod);
    const nominalEco = Math.max(6, baseEco + dKtMod);

    const curMaxKt = engineRatio <= 0 ? 0 : Math.max(4, Math.round(nominalMax * speedFactor));
    const curCruiseKt = engineRatio <= 0 ? 0 : Math.max(4, Math.min(curMaxKt, Math.round(nominalCruise * speedFactor)));
    const curEcoKt = engineRatio <= 0 ? 0 : Math.max(3, Math.min(curCruiseKt, Math.round(nominalEco * speedFactor)));

    const gunBlockedByList = absList >= 12;
    const activeMainGuns = mainGuns.filter((p) => p.hp > 0).length;
    const activeSecGuns = secGuns.filter((p) => p.hp > 0).length;
    const activeTorps = torps.filter((p) => p.hp > 0).length;

    const airCap = base.airCap || 0;
    const hullIntactForSeaplane = parts.filter((p) => p.type === 'hull').every((p) => p.hp > 25 && p.fire === 0);
    const canOperateAircraft = airCap > 0 && absList < 10 && (
      hangars.length > 0
        ? hangars.every((p) => p.hp > 30 && p.fire === 0)
        : hullIntactForSeaplane
    );

    const powerGunMul = 0.55 + powerRatio * 0.45;
    const secRatio = secGuns.length ? activeSecGuns / secGuns.length : 1;
    const effectiveAa = gunBlockedByList ? Math.round(aa * 0.25) : Math.max(1, Math.round(aa * secRatio * powerGunMul));

    let condition = '無傷';
    let severity = 0;
    if (ship.sunk) { condition = '撃沈'; severity = 4; }
    else if (fireCount >= 3 || absList >= 15 || remainingBuoyancy <= maxBuoyancy * 0.25 || engineRatio <= 0.3 || rudderBroken) {
      condition = '大破'; severity = 3;
    } else if (fireCount > 0 || totalFlood > 0 || destroyedCount > 0 || absList >= 8) {
      condition = '中破'; severity = 2;
    } else if (parts.some((p) => p.hp < 100)) {
      condition = '小破'; severity = 1;
    }

    return {
      name: ship.name || base.name,
      className: base.name,
      role: base.role,
      layout: base.layout || 'dd',
      nominalMaxKt: nominalMax,
      ecoKt: curEcoKt,
      cruiseKt: curCruiseKt,
      maxKt: curMaxKt,
      aa: effectiveAa,
      asw,
      cargo,
      listDeg: effectiveList,
      absList,
      gunBlockedByList,
      rudderBroken,
      powerRatio,
      engineRatio,
      fireCount,
      totalFlood,
      remainingBuoyancy,
      maxBuoyancy,
      activeMainGuns,
      totalMainGuns: mainGuns.length,
      activeSecGuns,
      totalSecGuns: secGuns.length,
      activeTorps,
      totalTorps: torps.length,
      canOperateAircraft,
      mainGunName: base.mainGunName || 'なし',
      torpName: base.torpName || 'なし',
      condition,
      severity,
      bridgeDamaged: bridges.some((p) => p.hp <= 40)
    };
  }

  // 艦艇への被弾・ダメージ適用（艦型規模による区画耐性補正付き）
  function applyHitToShip(ship, hitSpec) {
    if (!ship.parts || !ship.parts.length) ensureShipState(ship);
    if (ship.sunk) return [];
    const base = SHIP_CLASSES[ship.classKey] || { role: 'DD', torpedoDefense: 0, buoyancy: 35 };
    const logs = [];
    const kind = hitSpec?.kind || 'bomb';
    const pen = hitSpec?.penetration || 8;
    const power = hitSpec?.power || 35;

    const hullScale = Math.max(0.55, Math.min(1.25, 45 / Math.max(22, base.buoyancy || 45)));

    const isUnderwater = kind === 'torpedo' || kind === 'nearMiss';
    const candidates = ship.parts.filter((p) =>
      isUnderwater ? ['hull', 'engine', 'magazine', 'propulsion', 'generator'].includes(p.type) : true
    );
    const target = candidates[Math.floor(Math.random() * candidates.length)] || ship.parts[0];
    if (!target) return logs;

    if (kind === 'torpedo') {
      const td = base.torpedoDefense || 0;
      const dmg = Math.max(15, Math.round(power * (1 - td * 0.14) * hullScale));
      target.hp = Math.max(0, target.hp - dmg);
      target.flood = Math.min(2, target.flood + (dmg >= 45 ? 2 : 1));
      logs.push(`${ship.name}の${target.label}に魚雷命中（浸水発生）！`);

      if (target.type === 'magazine' && dmg >= 55 && Math.random() < 0.35) {
        ship.sunk = true;
        ship.sunkReason = '弾薬庫誘爆（雷撃）';
        logs.push(`💥【轟沈】${ship.name}の${target.label}が誘爆し大爆発！`);
        return logs;
      }
    } else if (kind === 'nearMiss') {
      if (target.armor <= 4) {
        target.flood = Math.min(2, target.flood + 1);
        target.hp = Math.max(0, target.hp - Math.round(power * 0.35 * hullScale));
        logs.push(`${ship.name}の${target.label}付近に至近弾（破口より浸水）！`);
      }
    } else {
      if (pen < target.armor * 0.7) {
        target.hp = Math.max(0, target.hp - 4);
        logs.push(`${ship.name}の${target.label}に命中するも装甲が弾き返した。`);
      } else {
        const ratio = pen >= target.armor ? 1.0 : 0.55;
        const dmg = Math.max(10, Math.round(power * ratio * hullScale));
        target.hp = Math.max(0, target.hp - dmg);
        logs.push(`${ship.name}の${target.label}に直撃貫通（健全度${target.hp}%）！`);

        const fireChance = target.type === 'hangar' ? 0.75 : target.type === 'torpedo' ? 0.55 : 0.38;
        if (Math.random() < fireChance) {
          target.fire = Math.min(2, target.fire + 1);
          logs.push(`🔥 ${ship.name}の${target.label}で火災発生！`);
        }

        if (target.type === 'magazine' && target.hp <= 35 && Math.random() < 0.45) {
          ship.sunk = true;
          ship.sunkReason = '弾薬庫被弾大爆発';
          logs.push(`💥【爆沈】${ship.name}の${target.label}に直撃弾が貫通し大爆発！`);
          return logs;
        }
      }
    }

    const floodThreshold = ['BB', 'CV', 'CA'].includes(base.role) ? 3 : 2;
    const midFlood = ship.parts.filter((p) => p.pos === 'mid').reduce((a, p) => a + p.flood, 0);
    ship.parts.filter((p) => p.type === 'generator').forEach((g) => {
      if (!g.submerged && midFlood >= floodThreshold) {
        g.submerged = true;
        logs.push(`⚡ ${ship.name}の${g.label}が浸水により水没停止！`);
      }
    });

    return logs;
  }

  // 毎ターンのダメージ進行・延焼・弾薬庫誘爆・自動注水・排水処理
  function processShipTurnDamage(ship) {
    if (!ship.parts || !ship.parts.length) ensureShipState(ship);
    if (ship.sunk) return [];
    const base = SHIP_CLASSES[ship.classKey] || { role: 'DD', buoyancy: 40 };
    const logs = [];
    const parts = ship.parts;

    const gens = parts.filter((p) => p.type === 'generator');
    const powerRatio = gens.length
      ? gens.reduce((acc, p) => acc + (!p.submerged && p.hp > 0 ? 1 : 0), 0) / gens.length
      : 1.0;

    // 1. 火災ダメージ・隣接区画への延焼（fore⇔mid⇔aft）・弾薬庫誘爆・消火判定
    const snapshotFires = parts.map((p) => ({ pos: p.pos, fire: p.fire }));
    parts.forEach((p) => {
      if (p.fire > 0) {
        p.hp = Math.max(0, p.hp - p.fire * 10);
        if (Math.random() < 0.24) {
          p.fire = Math.max(0, p.fire - 1);
          if (p.fire === 0) logs.push(`🧯 ${ship.name}の${p.label}の火災を鎮火。`);
        }
      } else {
        const adjFire = snapshotFires.some((f) => f.fire > 0 && (f.pos === p.pos || isAdjacentPos(f.pos, p.pos)));
        if (adjFire && Math.random() < 0.10) {
          p.fire = 1;
          logs.push(`🔥 ${ship.name}の${p.label}へ火災が延焼！`);
          if (p.type === 'magazine' && Math.random() < 0.35) {
            ship.sunk = true;
            ship.sunkReason = '火災延焼による弾薬庫大爆発';
            logs.push(`💥【大爆発】${ship.name}の${p.label}に火災が延焼し大爆発！`);
          }
        }
      }
    });
    if (ship.sunk) return logs;

    // 2. 浸水進行と排水ポンプ処理
    parts.forEach((p) => {
      if (p.flood > 0) {
        p.hp = Math.max(0, p.hp - p.flood * 4);
        const pumpChance = 0.08 + powerRatio * 0.26;
        if (Math.random() < pumpChance) {
          p.flood = Math.max(0, p.flood - 1);
          if (p.flood === 0) logs.push(`💧 ${ship.name}の${p.label}の応急止水・排水完了。`);
        }
      }
    });

    // 3. 発電機の水没・推進器の応急復旧
    const floodThreshold = ['BB', 'CV', 'CA'].includes(base.role) ? 3 : 2;
    const midFlood = parts.filter((p) => p.pos === 'mid').reduce((a, p) => a + p.flood, 0);
    parts.filter((p) => p.type === 'generator').forEach((g) => {
      if (!g.submerged && midFlood >= floodThreshold) {
        g.submerged = true;
        logs.push(`⚡ ${ship.name}の${g.label}が浸水で水没停止！`);
      } else if (g.submerged && midFlood <= 1 && Math.random() < 0.35) {
        g.submerged = false;
        logs.push(`⚡ ${ship.name}の${g.label}が排水により復旧。`);
      }
    });

    const prop = parts.find((p) => p.type === 'propulsion');
    if (prop && prop.hp === 0 && Math.random() < 0.22) {
      prop.hp = 25;
      logs.push(`🔧 ${ship.name}の舵・推進器の応急修理に成功（低速航行可能）。`);
    }

    // 4. 傾斜・予備浮力チェック＆軽巡以上の自動反対舷注水
    let stats = getShipEffectiveStats(ship);
    if (isLightCruiserOrLarger(base.role) && stats.absList >= 9 && (ship.counterFloodCount || 0) < 2) {
      if (stats.remainingBuoyancy > stats.maxBuoyancy * 0.25) {
        ship.counterFloodCount = (ship.counterFloodCount || 0) + 1;
        stats = getShipEffectiveStats(ship);
        logs.push(`⚖ ${ship.name}が反対舷注水を実施（傾斜を${Math.abs(stats.listDeg)}°へ復元）。`);
      }
    }

    if (stats.remainingBuoyancy <= 0 || stats.absList >= 28) {
      ship.sunk = true;
      ship.sunkReason = stats.absList >= 28 ? '大傾斜による転覆沈没' : '予備浮力喪失による沈没';
      logs.push(`🌊【沈没】${ship.name}は${ship.sunkReason}しました。`);
    }

    return logs;
  }

  // 艦隊の編成集計（艦数・上限・3段階艦隊速力・対空/対潜合計・損傷数）
  function summarizeFleetShips(fleet) {
    const list = (fleet?.ships || []).filter((sh) => !sh.sunk);
    const maxShips = fleet?.maxShips || FLEET_SIZE_RULES.defaultMaxShips;
    if (!list.length) {
      return { count: 0, maxShips, ecoKt: 0, cruiseKt: 0, maxKt: 0, totalAa: 0, totalAsw: 0, totalCargo: 0, damagedCount: 0, roleSummary: '全滅', shipNames: [] };
    }
    let minEco = Infinity, minCruise = Infinity, minMax = Infinity, totalAa = 0, totalAsw = 0, totalCargo = 0, damagedCount = 0;
    const roleCounts = {};
    const shipNames = [];
    list.forEach((sh) => {
      const st = getShipEffectiveStats(sh);
      if (st.ecoKt > 0 && st.ecoKt < minEco) minEco = st.ecoKt;
      if (st.cruiseKt > 0 && st.cruiseKt < minCruise) minCruise = st.cruiseKt;
      if (st.maxKt > 0 && st.maxKt < minMax) minMax = st.maxKt;
      if (st.ecoKt === 0) { minEco = 0; minCruise = 0; minMax = 0; }
      if (st.severity >= 2) damagedCount += 1;
      totalAa += st.aa;
      totalAsw += st.asw;
      totalCargo += st.cargo;
      roleCounts[st.role] = (roleCounts[st.role] || 0) + 1;
      shipNames.push(st.name);
    });
    const roleLabelMap = { CV: '空母', BB: '戦艦', CA: '重巡', CL: '軽巡', DD: '駆逐', APD: '高速輸送', PB: '哨戒艇', TP: '輸送船' };
    const roleSummary = Object.entries(roleCounts).map(([r, c]) => `${roleLabelMap[r] || r}${c}`).join('・');
    return {
      count: list.length,
      maxShips,
      ecoKt: minEco === Infinity ? 0 : minEco,
      cruiseKt: minCruise === Infinity ? 0 : minCruise,
      maxKt: minMax === Infinity ? 0 : minMax,
      totalAa,
      totalAsw,
      totalCargo,
      damagedCount,
      roleSummary,
      shipNames
    };
  }

  global.SolomonShips = {
    FLEET_SIZE_RULES,
    PART_TYPES,
    SHIP_CLASSES,
    REFIT_PRESETS,
    INITIAL_FLEET_DEFS,
    ensureShipState,
    getShipEffectiveStats,
    applyHitToShip,
    processShipTurnDamage,
    summarizeFleetShips
  };
})(window);