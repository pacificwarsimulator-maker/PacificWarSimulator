(function(global) {
  // 艦隊編成上限ルール（1942年基準20隻・将来スキル/戦訓ツリーで最大25隻、1935年開始時は12隻等へ可変）
  const FLEET_SIZE_RULES = {
    defaultMaxShips: 20,
    absoluteMaxShips: 25,
    eraLimits: { 1935: 12, 1939: 16, 1942: 20, 1945: 25 }
  };

  // 艦種・兵装マスター（将来の改装ツリー・兵装強化対応）
  const SHIP_CLASSES = {
    // 日本軍艦艇
    shokaku_cv:   { name: '翔鶴型正規空母', role: 'CV',  ecoKt: 16, cruiseKt: 22, maxKt: 30, aa: 16, asw: 2,  cargo: 0,  refitOptions: ['aa_1944'] },
    ryujo_cv:     { name: '龍驤型軽空母',   role: 'CV',  ecoKt: 15, cruiseKt: 20, maxKt: 27, aa: 10, asw: 2,  cargo: 0,  refitOptions: ['aa_1943'] },
    kongo_bb:     { name: '金剛型高速戦艦', role: 'BB',  ecoKt: 16, cruiseKt: 21, maxKt: 28, aa: 18, asw: 0,  cargo: 0,  refitOptions: ['aa_1944'] },
    nagato_bb:    { name: '長門型戦艦',     role: 'BB',  ecoKt: 14, cruiseKt: 19, maxKt: 24, aa: 18, asw: 0,  cargo: 0,  refitOptions: ['aa_1944'] },
    takao_ca:     { name: '高雄型重巡',     role: 'CA',  ecoKt: 16, cruiseKt: 22, maxKt: 31, aa: 14, asw: 2,  cargo: 0,  refitOptions: ['aa_1944'] },
    myoko_ca:     { name: '妙高型重巡',     role: 'CA',  ecoKt: 16, cruiseKt: 22, maxKt: 31, aa: 14, asw: 2,  cargo: 0,  refitOptions: ['aa_1944'] },
    tone_ca:      { name: '利根型重巡',     role: 'CA',  ecoKt: 16, cruiseKt: 22, maxKt: 31, aa: 14, asw: 4,  cargo: 0,  refitOptions: ['aa_1944'] },
    chokai_ca:    { name: '鳥海型重巡',     role: 'CA',  ecoKt: 16, cruiseKt: 22, maxKt: 31, aa: 12, asw: 2,  cargo: 0,  refitOptions: ['aa_1944'] },
    aoba_ca:      { name: '青葉型重巡',     role: 'CA',  ecoKt: 16, cruiseKt: 21, maxKt: 30, aa: 12, asw: 2,  cargo: 0,  refitOptions: ['aa_1944'] },
    furutaka_ca:  { name: '古鷹型重巡',     role: 'CA',  ecoKt: 16, cruiseKt: 21, maxKt: 30, aa: 10, asw: 2,  cargo: 0,  refitOptions: ['aa_1944'] },
    nagara_cl:    { name: '長良型軽巡',     role: 'CL',  ecoKt: 16, cruiseKt: 22, maxKt: 31, aa: 10, asw: 6,  cargo: 1,  refitOptions: ['aa_1944', 'asw_upgrade'] },
    sendai_cl:    { name: '川内型軽巡',     role: 'CL',  ecoKt: 16, cruiseKt: 22, maxKt: 31, aa: 10, asw: 6,  cargo: 1,  refitOptions: ['aa_1944', 'asw_upgrade'] },
    tenryu_cl:    { name: '天龍型軽巡',     role: 'CL',  ecoKt: 16, cruiseKt: 21, maxKt: 29, aa: 8,  asw: 6,  cargo: 1,  refitOptions: ['asw_upgrade'] },
    yubari_cl:    { name: '夕張型軽巡',     role: 'CL',  ecoKt: 16, cruiseKt: 21, maxKt: 29, aa: 10, asw: 6,  cargo: 1,  refitOptions: ['aa_1944'] },
    kagero_dd:    { name: '陽炎型駆逐艦',   role: 'DD',  ecoKt: 16, cruiseKt: 22, maxKt: 31, aa: 8,  asw: 10, cargo: 1,  refitOptions: ['aa_1944', 'asw_upgrade'] },
    shiratsuyu_dd:{ name: '白露型駆逐艦',   role: 'DD',  ecoKt: 16, cruiseKt: 22, maxKt: 30, aa: 8,  asw: 10, cargo: 1,  refitOptions: ['aa_1944', 'asw_upgrade'] },
    mutsuki_dd:   { name: '睦月型旧式駆逐', role: 'DD',  ecoKt: 15, cruiseKt: 21, maxKt: 29, aa: 6,  asw: 8,  cargo: 2,  refitOptions: ['apd_transport', 'asw_upgrade'] },
    kamikaze_dd:  { name: '神風型旧式駆逐', role: 'DD',  ecoKt: 15, cruiseKt: 21, maxKt: 29, aa: 6,  asw: 8,  cargo: 2,  refitOptions: ['apd_transport', 'asw_upgrade'] },
    pb_patrol:    { name: '第一号型哨戒艇', role: 'PB',  ecoKt: 11, cruiseKt: 14, maxKt: 17, aa: 4,  asw: 8,  cargo: 3,  refitOptions: ['asw_upgrade'] },
    tp_transport: { name: '特設輸送船',     role: 'TP',  ecoKt: 10, cruiseKt: 13, maxKt: 16, aa: 2,  asw: 0,  cargo: 12, refitOptions: ['aa_defense'] },

    // 米軍艦艇
    lexington_cv: { name: 'レキシントン級空母',   role: 'CV',  ecoKt: 16, cruiseKt: 22, maxKt: 30, aa: 22, asw: 2,  cargo: 0, refitOptions: ['aa_1944'] },
    yorktown_cv:  { name: 'ヨークタウン級空母',   role: 'CV',  ecoKt: 16, cruiseKt: 22, maxKt: 30, aa: 24, asw: 2,  cargo: 0, refitOptions: ['aa_1944'] },
    wasp_cv:      { name: 'ワスプ級空母',         role: 'CV',  ecoKt: 15, cruiseKt: 21, maxKt: 28, aa: 20, asw: 2,  cargo: 0, refitOptions: [] },
    nc_bb:        { name: 'ノースカロライナ級戦艦', role: 'BB',  ecoKt: 15, cruiseKt: 21, maxKt: 27, aa: 32, asw: 0,  cargo: 0, refitOptions: ['aa_1944'] },
    neworleans_ca:{ name: 'ニューオーリンズ級重巡', role: 'CA',  ecoKt: 16, cruiseKt: 22, maxKt: 30, aa: 18, asw: 2,  cargo: 0, refitOptions: ['aa_1944'] },
    portland_ca:  { name: 'ポートランド級重巡',   role: 'CA',  ecoKt: 16, cruiseKt: 22, maxKt: 30, aa: 18, asw: 2,  cargo: 0, refitOptions: ['aa_1944'] },
    pensacola_ca: { name: 'ペンサコーラ級重巡',   role: 'CA',  ecoKt: 15, cruiseKt: 21, maxKt: 29, aa: 16, asw: 2,  cargo: 0, refitOptions: ['aa_1944'] },
    atlanta_cl:   { name: 'アトランタ級防空軽巡', role: 'CL',  ecoKt: 16, cruiseKt: 22, maxKt: 30, aa: 28, asw: 8,  cargo: 0, refitOptions: ['aa_1944'] },
    fletcher_dd:  { name: 'フレッチャー級駆逐艦', role: 'DD',  ecoKt: 16, cruiseKt: 22, maxKt: 32, aa: 14, asw: 14, cargo: 1, refitOptions: ['aa_1944', 'asw_upgrade'] },
    benson_dd:    { name: 'ベンソン級駆逐艦',     role: 'DD',  ecoKt: 16, cruiseKt: 22, maxKt: 31, aa: 12, asw: 12, cargo: 1, refitOptions: ['aa_1944', 'asw_upgrade'] },
    bagley_dd:    { name: 'バッグレイ級駆逐艦',   role: 'DD',  ecoKt: 15, cruiseKt: 21, maxKt: 30, aa: 10, asw: 12, cargo: 1, refitOptions: ['aa_1944'] },
    apd_us:       { name: '高速輸送艦(APD)',      role: 'APD', ecoKt: 15, cruiseKt: 20, maxKt: 25, aa: 8,  asw: 8,  cargo: 5, refitOptions: ['aa_1944'] }
  };

  // 将来実装する改装メニュー定義（旧式駆逐艦の輸送艦化・対空/対潜強化など）
  const REFIT_PRESETS = {
    apd_transport: { label: '高速輸送艦改装(APD)', deltaCruiseKt: -1, deltaMaxKt: -5, deltaAa: 2,  deltaAsw: 0, deltaCargo: 4 },
    aa_1943:       { label: '1943年型対空兵装強化', deltaCruiseKt: 0,  deltaAa: 6,  deltaAsw: 0, deltaCargo: 0 },
    aa_1944:       { label: '1944年型対空機銃増設', deltaCruiseKt: 0,  deltaAa: 10, deltaAsw: 0, deltaCargo: 0 },
    asw_upgrade:   { label: '対潜爆雷・電探強化',   deltaCruiseKt: 0,  deltaAa: 2,  deltaAsw: 8, deltaCargo: 0 },
    aa_defense:    { label: '自衛用対空機銃装備',   deltaCruiseKt: 0,  deltaAa: 4,  deltaAsw: 0, deltaCargo: -1 }
  };

  const s = (name, classKey, mods = []) => ({ name, classKey, mods });

  // 1942年8月24日 06:00時点 日米全9艦隊初期データ
  const INITIAL_FLEET_DEFS = [
    // === 日本軍（5艦隊） ===
    {
      id: 'jp_3rd_fleet',
      name: '第三艦隊主隊',
      short: '第三艦隊主隊',
      owner: 'JP',
      type: 'CV',
      lat: -4.85,
      lon: 158.60,
      speedMode: 'cruise',
      fuel: 2400,
      maxFuel: 2800,
      baseFuelPerHour: 18,
      ecoFuelMultiplier: 0.55,
      maxFuelMultiplier: 1.8,
      reconNm: 140,
      knownBy: { JP: true, US: false },
      ships: [
        s('翔鶴', 'shokaku_cv'), s('瑞鶴', 'shokaku_cv'),
        s('比叡', 'kongo_bb'), s('霧島', 'kongo_bb'),
        s('筑摩', 'tone_ca'), s('長良', 'nagara_cl'),
        s('秋雲', 'kagero_dd'), s('夕雲', 'kagero_dd'), s('巻雲', 'kagero_dd'),
        s('風雲', 'kagero_dd'), s('初風', 'kagero_dd'), s('舞風', 'kagero_dd')
      ]
    },
    {
      id: 'jp_ryujo_det',
      name: '機動部隊支隊（龍驤支隊）',
      short: '龍驤支隊',
      owner: 'JP',
      type: 'CV',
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
      type: 'BB',
      lat: -5.55,
      lon: 157.85,
      speedMode: 'cruise',
      fuel: 2100,
      maxFuel: 2500,
      baseFuelPerHour: 16,
      ecoFuelMultiplier: 0.55,
      maxFuelMultiplier: 1.8,
      reconNm: 95,
      knownBy: { JP: true, US: false },
      ships: [
        s('陸奥', 'nagato_bb'),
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
      lat: -4.45,
      lon: 152.45,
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

    // === 米軍（4艦隊・初期は日本軍から未発見） ===
    {
      id: 'us_tf61_1',
      name: '第61任務部隊 第1群（サラトガ基幹）',
      short: 'TF61.1',
      owner: 'US',
      type: 'CV',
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
      lat: -12.40,
      lon: 162.80,
      speedMode: 'cruise',
      fuel: 1900,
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

  // 個別艦艇の最終性能計算（改装補正込み）
  function getShipEffectiveStats(ship) {
    const base = SHIP_CLASSES[ship?.classKey] || { name: '不明艦', role: 'DD', ecoKt: 14, cruiseKt: 18, maxKt: 24, aa: 4, asw: 4, cargo: 0 };
    const cruiseKt = base.cruiseKt || 18;
    const stat = {
      name: ship?.name || base.name,
      className: base.name,
      role: base.role,
      ecoKt: base.ecoKt || Math.round(cruiseKt * 0.75),
      cruiseKt,
      maxKt: base.maxKt || Math.round(cruiseKt * 1.35),
      aa: base.aa || 0,
      asw: base.asw || 0,
      cargo: base.cargo || 0
    };
    (ship?.mods || []).forEach((modKey) => {
      const m = REFIT_PRESETS[modKey];
      if (!m) return;
      const dKt = m.deltaCruiseKt || 0;
      const dMaxKt = m.deltaMaxKt !== undefined ? m.deltaMaxKt : dKt;
      stat.ecoKt = Math.max(6, stat.ecoKt + dKt);
      stat.cruiseKt = Math.max(8, stat.cruiseKt + dKt);
      stat.maxKt = Math.max(10, stat.maxKt + dMaxKt);
      stat.aa += m.deltaAa || 0;
      stat.asw += m.deltaAsw || 0;
      stat.cargo += m.deltaCargo || 0;
    });
    return stat;
  }

  // 艦隊の編成集計（艦数・上限・3段階艦隊速力・対空/対潜合計）
  function summarizeFleetShips(fleet) {
    const list = fleet?.ships || [];
    const maxShips = fleet?.maxShips || FLEET_SIZE_RULES.defaultMaxShips;
    if (!list.length) {
      return { count: 0, maxShips, ecoKt: 15, cruiseKt: 20, maxKt: 26, totalAa: 0, totalAsw: 0, totalCargo: 0, roleSummary: 'なし', shipNames: [] };
    }
    let minEco = Infinity, minCruise = Infinity, minMax = Infinity, totalAa = 0, totalAsw = 0, totalCargo = 0;
    const roleCounts = {};
    const shipNames = [];
    list.forEach((sh) => {
      const st = getShipEffectiveStats(sh);
      if (st.ecoKt < minEco) minEco = st.ecoKt;
      if (st.cruiseKt < minCruise) minCruise = st.cruiseKt;
      if (st.maxKt < minMax) minMax = st.maxKt;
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
      ecoKt: minEco === Infinity ? 15 : minEco,
      cruiseKt: minCruise === Infinity ? 20 : minCruise,
      maxKt: minMax === Infinity ? 26 : minMax,
      totalAa,
      totalAsw,
      totalCargo,
      roleSummary,
      shipNames
    };
  }

  global.SolomonShips = {
    FLEET_SIZE_RULES,
    SHIP_CLASSES,
    REFIT_PRESETS,
    INITIAL_FLEET_DEFS,
    getShipEffectiveStats,
    summarizeFleetShips
  };
})(window);