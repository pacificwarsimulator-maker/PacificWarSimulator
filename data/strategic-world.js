(function(global) {
  // 1ターン = 3日間（1935年1月1日〜1948年12月31日）
  const STRATEGIC_TIME_CONFIG = {
    startYear: 1935,
    startMonth: 1,
    startDay: 1,
    endYear: 1948,
    daysPerTurn: 3
  };

  function dateToStrategicTurn(year, month, day, daysPerTurn = 3) {
    const baseMs = Date.UTC(STRATEGIC_TIME_CONFIG.startYear, STRATEGIC_TIME_CONFIG.startMonth - 1, STRATEGIC_TIME_CONFIG.startDay);
    const targetMs = Date.UTC(year, month - 1, day);
    const diffDays = Math.max(0, Math.floor((targetMs - baseMs) / 86400000));
    return Math.floor(diffDays / daysPerTurn) + 1;
  }

  function getStrategicDateInfo(turn = 1, daysPerTurn = 3) {
    const safeTurn = Math.max(1, Math.floor(turn || 1));
    const totalDays = (safeTurn - 1) * daysPerTurn;
    const baseMs = Date.UTC(STRATEGIC_TIME_CONFIG.startYear, STRATEGIC_TIME_CONFIG.startMonth - 1, STRATEGIC_TIME_CONFIG.startDay);
    const cur = new Date(baseMs + totalDays * 86400000);
    const year = cur.getUTCFullYear();
    const month = cur.getUTCMonth() + 1;
    const day = cur.getUTCDate();
    return {
      turn: safeTurn,
      daysPerTurn,
      year,
      month,
      day,
      dateText: `${year}年${month}月${day}日`,
      shortDate: `${year}/${String(month).padStart(2, '0')}/${String(day).padStart(2, '0')}`
    };
  }

  // プレイ可能なシナリオ定義
  const STRATEGIC_SCENARIOS = [
    {
      id: 'long_1935_01_01',
      kind: 'long',
      badge: 'ロングシナリオ（1935〜1948）',
      title: '1935年1月1日 — 無条約時代前夜・軍備拡張',
      startYear: 1935,
      startMonth: 1,
      startDay: 1,
      playableFactions: ['JP'],
      plannedFactions: ['US'],
      summary: 'ワシントン・ロンドン軍縮条約の失効を目前に控えた1935年元日から開始。技術開発と造船工廠での新造艦建造・兵装改装を長期計画で進め、来るべき大戦へ備えます。'
    },
    {
      id: 'long_1941_12_07',
      kind: 'long',
      badge: 'ロングシナリオ（1941〜1948）',
      title: '1941年12月7日 — 太平洋戦争開戦（南方作戦・真珠湾）',
      startYear: 1941,
      startMonth: 12,
      startDay: 7,
      playableFactions: ['JP'],
      plannedFactions: ['US'],
      summary: '日米英蘭開戦前夜から開始。第一航空艦隊・南方部隊・南洋部隊を指揮し、マニラ・シンガポール・蘭印油田地帯の攻略と防衛圏確立を目指します。'
    },
    {
      id: 'short_1942_08_24',
      kind: 'short',
      badge: 'ショートシナリオ（全72ターン・1ターン=1時間）',
      title: '1942年8月24日 — 第二次ソロモン海戦',
      startYear: 1942,
      startMonth: 8,
      startDay: 24,
      playableFactions: ['JP'],
      plannedFactions: ['US'],
      summary: 'ガダルカナル島ヘンダーソン飛行場奪回を巡る72時間の戦術海戦シナリオ。戦略パートを介さず、ソロモン諸島戦術戦闘マップで直接艦隊・航空隊を指揮します。'
    }
  ];

  // 11陣営の戦略工業・外交・時代別参戦マスタ
  const STRATEGIC_FACTION_PROFILES = {
    JP: {
      code: 'JP', name: '大日本帝国', short: '日本軍', alliance: 'AXIS',
      activeFromYear: 1935, warWithAlliesYear: 1941, warWithChinaYear: 1937,
      baseIndustry: 110, dockyardSlots: 6, researchSlots: 2,
      initialStock: { fuel: 18000, ammo: 14000, food: 15000, water: 12000, cement: 9000 },
      note: '精強な機動部隊・夜戦水雷戦隊を擁するが、石油・資源備蓄と工業力に制約がある。'
    },
    US: {
      code: 'US', name: 'アメリカ合衆国', short: '米軍', alliance: 'ALLIES',
      activeFromYear: 1935, warWithAxisYear: 1941,
      baseIndustry: 260, dockyardSlots: 12, researchSlots: 3,
      initialStock: { fuel: 45000, ammo: 35000, food: 38000, water: 30000, cement: 25000 },
      note: '圧倒的な造船能力と工業生産力を背景に、大戦中盤以降に物量と新技術で反攻する。'
    },
    UK: {
      code: 'UK', name: '大英帝国（東洋艦隊）', short: '英軍', alliance: 'ALLIES',
      activeFromYear: 1935, warWithGermanyYear: 1939, warWithJapanYear: 1941,
      baseIndustry: 135, dockyardSlots: 5, researchSlots: 2,
      initialStock: { fuel: 20000, ammo: 16000, food: 18000, water: 15000, cement: 11000 },
      note: 'シンガポール・セイロンを拠点にインド洋・南シナ海防衛を担う伝統の海軍国。'
    },
    NL: {
      code: 'NL', name: 'オランダ領東インド軍', short: '蘭軍', alliance: 'ALLIES',
      activeFromYear: 1935, warWithGermanyYear: 1940, warWithJapanYear: 1941,
      baseIndustry: 35, dockyardSlots: 2, researchSlots: 1,
      initialStock: { fuel: 16000, ammo: 5000, food: 7000, water: 6000, cement: 3500 },
      note: 'パレンバン・バリクパパンの豊富な油田とジャワ島のABDA艦隊を擁する。'
    },
    AU: {
      code: 'AU', name: 'オーストラリア連邦軍', short: '豪軍', alliance: 'ALLIES',
      activeFromYear: 1935, warWithGermanyYear: 1939, warWithJapanYear: 1941,
      baseIndustry: 55, dockyardSlots: 3, researchSlots: 1,
      initialStock: { fuel: 11000, ammo: 9000, food: 14000, water: 10000, cement: 6500 },
      note: 'ポートモレスビー・ソロモン方面の防衛と米軍反攻の前進基地を支える。'
    },
    IT: {
      code: 'IT', name: 'イタリア王国海軍', short: 'イタリア軍', alliance: 'AXIS',
      activeFromYear: 1935, warWithAlliesYear: 1940, armisticeYear: 1943,
      baseIndustry: 75, dockyardSlots: 4, researchSlots: 1,
      initialStock: { fuel: 9500, ammo: 10000, food: 11000, water: 9000, cement: 7000 },
      note: '高速戦艦・重巡および人間魚雷マイアーレ等の特殊作戦部隊を擁する枢軸海軍。'
    },
    DE: {
      code: 'DE', name: 'ドイツ国防軍海軍', short: '独軍', alliance: 'AXIS',
      activeFromYear: 1935, warWithAlliesYear: 1939, surrenderYear: 1945,
      baseIndustry: 150, dockyardSlots: 5, researchSlots: 2,
      initialStock: { fuel: 11000, ammo: 15000, food: 14000, water: 12000, cement: 10000 },
      note: 'Uボート群狼作戦と仮装巡洋艦による通商破壊、ならびに技術供与で枢軸を支援。'
    },
    CN: {
      code: 'CN', name: '中華民国国民革命軍', short: '中華民国軍', alliance: 'ALLIES',
      activeFromYear: 1935, warWithJapanYear: 1937,
      baseIndustry: 45, dockyardSlots: 1, researchSlots: 1,
      initialStock: { fuel: 4000, ammo: 7500, food: 12000, water: 10000, cement: 4000 },
      note: '広大な大陸戦線で日本軍の陸戦兵力を牽制し、連合軍の支援ルートを維持する。'
    },
    CCP: {
      code: 'CCP', name: '中国共産党軍（八路軍・新四軍）', short: '中共軍', alliance: 'ALLIES',
      activeFromYear: 1935, warWithJapanYear: 1937,
      baseIndustry: 25, dockyardSlots: 0, researchSlots: 1,
      initialStock: { fuel: 2500, ammo: 5500, food: 9500, water: 9000, cement: 2500 },
      note: '華北・華中の後方地域で遊撃戦を展開し、日本軍の補給線を攪乱する。'
    },
    MAN: {
      code: 'MAN', name: '満州国軍', short: '満州国軍', alliance: 'AXIS',
      activeFromYear: 1935, warWithAlliesYear: 1941,
      baseIndustry: 40, dockyardSlots: 1, researchSlots: 1,
      initialStock: { fuel: 6000, ammo: 6000, food: 11000, water: 9000, cement: 5500 },
      note: '満州の重工業・石炭・鉄鋼生産で日本の軍需工業と関東軍の兵站を支える。'
    },
    TH: {
      code: 'TH', name: 'タイ王国軍', short: 'タイ軍', alliance: 'AXIS',
      activeFromYear: 1935, warWithAlliesYear: 1942,
      baseIndustry: 28, dockyardSlots: 1, researchSlots: 1,
      initialStock: { fuel: 5000, ammo: 4500, food: 10000, water: 8000, cement: 3500 },
      note: '東南アジアの要衝バンコク・クラ地峡を押さえ、ビルマ・マレー方面の兵站を担う。'
    }
  };

  // 戦略マップ広域拠点マスタ（基準: 1941〜1942年時点）
  // [id, name, short, owner, lat, lon, zoneId, terrainSize, airType, airLv, portLv, isDockyard, prodPerTurn, routes]
  const STRATEGIC_BASE_ROWS = [
    ['yokosuka', '横須賀軍港・東京湾要塞', '横須賀', 'JP', 35.28, 139.67, 'zone_home_islands', 'major_island', 'airfield', 5, 5, true, { fuel: 180, ammo: 260, food: 220, water: 240, cement: 220 }, ['kure', 'truk', 'saipan', 'shanghai']],
    ['kure', '呉軍港・瀬戸内工廠', '呉', 'JP', 34.23, 132.56, 'zone_home_islands', 'major_island', 'airfield', 4, 5, true, { fuel: 160, ammo: 280, food: 210, water: 220, cement: 230 }, ['yokosuka', 'shanghai', 'takao_tw', 'dalian']],
    ['dalian', '大連・旅順要港（関東州）', '大連', 'MAN', 38.92, 121.63, 'zone_yellow_sea', 'major_island', 'airfield', 3, 4, true, { fuel: 140, ammo: 190, food: 240, water: 180, cement: 210 }, ['kure', 'shanghai', 'hsinking']],
    ['hsinking', '新京（満州国首都・重工業地帯）', '新京', 'MAN', 43.88, 125.32, 'zone_manchuria', 'major_island', 'airfield', 3, 0, false, { fuel: 150, ammo: 180, food: 260, water: 190, cement: 220 }, ['dalian']],
    ['shanghai', '上海・舟山泊地', '上海', 'JP', 31.23, 121.48, 'zone_east_china_sea', 'major_island', 'airfield', 4, 4, true, { fuel: 110, ammo: 150, food: 200, water: 180, cement: 150 }, ['kure', 'dalian', 'takao_tw', 'nanjing']],
    ['nanjing', '南京・長江要衝', '南京', 'CN', 32.06, 118.79, 'zone_china_inland', 'major_island', 'airfield', 3, 2, false, { fuel: 60, ammo: 110, food: 180, water: 170, cement: 90 }, ['shanghai', 'chongqing', 'yanan']],
    ['chongqing', '重慶（国民政府戦時首都）', '重慶', 'CN', 29.56, 106.55, 'zone_china_inland', 'major_island', 'airfield', 3, 0, false, { fuel: 55, ammo: 120, food: 190, water: 180, cement: 85 }, ['nanjing', 'yanan', 'bangkok']],
    ['yanan', '延安（陝甘寧辺区根拠地）', '延安', 'CCP', 36.59, 109.49, 'zone_china_inland', 'major_island', 'airfield', 1, 0, false, { fuel: 35, ammo: 85, food: 130, water: 120, cement: 50 }, ['nanjing', 'chongqing']],
    ['takao_tw', '高雄・馬公要港（台湾）', '高雄', 'JP', 22.62, 120.28, 'zone_south_china_sea', 'medium_island', 'airfield', 4, 4, false, { fuel: 120, ammo: 160, food: 210, water: 180, cement: 140 }, ['kure', 'shanghai', 'manila', 'saipan', 'bangkok']],
    ['saipan', 'サイパン・テニアン航空基地', 'サイパン', 'JP', 15.18, 145.75, 'zone_marianas', 'medium_island', 'airfield', 4, 3, false, { fuel: 90, ammo: 110, food: 120, water: 110, cement: 100 }, ['yokosuka', 'takao_tw', 'truk', 'kwajalein']],
    ['truk', 'トラック諸島環礁（連合艦隊泊地）', 'トラック', 'JP', 7.42, 151.85, 'zone_carolines', 'medium_island', 'airfield', 4, 5, true, { fuel: 150, ammo: 180, food: 140, water: 130, cement: 130 }, ['yokosuka', 'saipan', 'rabaul', 'kwajalein']],
    ['kwajalein', 'クェゼリン環礁（マーシャル方面）', 'クェゼリン', 'JP', 8.72, 167.73, 'zone_marshalls', 'atoll', 'airfield', 3, 3, false, { fuel: 70, ammo: 85, food: 70, water: 50, cement: 60 }, ['saipan', 'truk', 'pearl_harbor']],
    ['rabaul', 'ラバウル要塞・シンプソン湾', 'ラバウル', 'JP', -4.20, 152.17, 'zone_solomons', 'major_island', 'airfield', 5, 5, false, { fuel: 130, ammo: 160, food: 150, water: 150, cement: 120 }, ['truk', 'guadalcanal', 'port_moresby', 'soerabaja']],
    ['guadalcanal', 'ガダルカナル・ツラギ泊地', 'ガダルカナル', 'US', -9.44, 160.05, 'zone_solomons', 'medium_island', 'airfield', 2, 3, false, { fuel: 80, ammo: 100, food: 110, water: 120, cement: 80 }, ['rabaul', 'espiritu_santo', 'port_moresby']],
    ['espiritu_santo', 'エスピリトゥサント・ヌメア', 'サント', 'US', -15.52, 167.18, 'zone_coral_sea', 'major_island', 'airfield', 4, 4, false, { fuel: 160, ammo: 190, food: 180, water: 170, cement: 150 }, ['guadalcanal', 'brisbane', 'pearl_harbor']],
    ['port_moresby', 'ポートモレスビー基地', 'モレスビー', 'AU', -9.45, 147.15, 'zone_coral_sea', 'medium_island', 'airfield', 3, 3, false, { fuel: 95, ammo: 120, food: 140, water: 130, cement: 100 }, ['rabaul', 'guadalcanal', 'darwin', 'brisbane']],
    ['brisbane', 'ブリスベン・シドニー軍港', 'ブリスベン', 'AU', -27.47, 153.03, 'zone_tasman', 'major_island', 'airfield', 4, 5, true, { fuel: 190, ammo: 220, food: 260, water: 230, cement: 200 }, ['port_moresby', 'espiritu_santo', 'darwin', 'pearl_harbor']],
    ['darwin', 'ポートダーウィン基地', 'ダーウィン', 'AU', -12.46, 130.84, 'zone_timor_sea', 'medium_island', 'airfield', 3, 3, false, { fuel: 110, ammo: 130, food: 140, water: 130, cement: 110 }, ['port_moresby', 'brisbane', 'soerabaja']],
    ['manila', 'マニラ・カビテ軍港（フィリピン）', 'マニラ', 'US', 14.58, 120.97, 'zone_philippines', 'major_island', 'airfield', 4, 4, true, { fuel: 130, ammo: 160, food: 180, water: 170, cement: 140 }, ['takao_tw', 'singapore', 'soerabaja', 'saipan']],
    ['soerabaja', 'スラバヤ・パレンバン油田地帯', 'スラバヤ', 'NL', -7.25, 112.75, 'zone_java_sea', 'major_island', 'airfield', 3, 4, true, { fuel: 340, ammo: 120, food: 170, water: 160, cement: 130 }, ['singapore', 'manila', 'darwin', 'rabaul']],
    ['singapore', 'シンガポール・セレター軍港', 'シンガポール', 'UK', 1.29, 103.85, 'zone_malacca', 'major_island', 'airfield', 5, 5, true, { fuel: 220, ammo: 240, food: 210, water: 200, cement: 190 }, ['bangkok', 'manila', 'soerabaja', 'colombo']],
    ['bangkok', 'バンコク・サッタヒープ軍港', 'バンコク', 'TH', 13.75, 100.50, 'zone_gulf_of_thailand', 'major_island', 'airfield', 3, 3, false, { fuel: 110, ammo: 120, food: 240, water: 180, cement: 110 }, ['singapore', 'takao_tw', 'chongqing']],
    ['colombo', 'コロンボ・トリンコマリー軍港', 'コロンボ', 'UK', 6.93, 79.85, 'zone_indian_ocean', 'major_island', 'airfield', 4, 5, true, { fuel: 210, ammo: 230, food: 210, water: 200, cement: 180 }, ['singapore', 'taranto_med']],
    ['pearl_harbor', '真珠湾・オアフ島統合基地', '真珠湾', 'US', 21.35, -157.95, 'zone_central_pacific', 'major_island', 'airfield', 5, 5, true, { fuel: 420, ammo: 450, food: 420, water: 380, cement: 380 }, ['kwajalein', 'espiritu_santo', 'brisbane']],
    ['taranto_med', 'タラント・地中海/欧州派遣連絡港', 'タラント', 'IT', 40.47, 17.23, 'zone_europe_axis', 'major_island', 'airfield', 4, 5, true, { fuel: 180, ammo: 220, food: 200, water: 190, cement: 190 }, ['colombo']]
  ];

  // 海域ゾーン定義（制海権・通商破壊・戦術マップ切り出し判定用）
  const STRATEGIC_SEA_ZONES = [
    { id: 'zone_home_islands', name: '日本本土近海', lat: 34.5, lon: 136.5, radiusNm: 380, tacticalTheaterId: 'home_defense' },
    { id: 'zone_yellow_sea', name: '黄海・渤海湾', lat: 37.5, lon: 123.0, radiusNm: 260, tacticalTheaterId: 'yellow_sea' },
    { id: 'zone_manchuria', name: '満州内陸戦区', lat: 43.8, lon: 125.3, radiusNm: 220, tacticalTheaterId: 'manchuria' },
    { id: 'zone_east_china_sea', name: '東シナ海・台湾海峡', lat: 28.0, lon: 122.0, radiusNm: 340, tacticalTheaterId: 'east_china' },
    { id: 'zone_china_inland', name: '中国大陸内陸戦線', lat: 32.0, lon: 112.0, radiusNm: 450, tacticalTheaterId: 'china_front' },
    { id: 'zone_south_china_sea', name: '南シナ海', lat: 16.5, lon: 115.0, radiusNm: 420, tacticalTheaterId: 'south_china' },
    { id: 'zone_philippines', name: 'フィリピン諸島海域', lat: 13.5, lon: 122.5, radiusNm: 360, tacticalTheaterId: 'philippines' },
    { id: 'zone_marianas', name: 'マリアナ諸島海域', lat: 15.2, lon: 145.7, radiusNm: 340, tacticalTheaterId: 'marianas' },
    { id: 'zone_carolines', name: 'カロリン諸島・トラック海域', lat: 7.4, lon: 151.8, radiusNm: 380, tacticalTheaterId: 'carolines' },
    { id: 'zone_marshalls', name: 'マーシャル諸島海域', lat: 8.7, lon: 167.7, radiusNm: 360, tacticalTheaterId: 'marshalls' },
    { id: 'zone_solomons', name: 'ソロモン諸島・鉄底海峡戦域', lat: -8.55, lon: 158.45, radiusNm: 420, tacticalTheaterId: 'solomon_1942_08' },
    { id: 'zone_coral_sea', name: '珊瑚海・ニューギニア南東海域', lat: -12.5, lon: 157.0, radiusNm: 440, tacticalTheaterId: 'coral_sea' },
    { id: 'zone_tasman', name: '豪州東岸・タスマン海', lat: -27.0, lon: 154.0, radiusNm: 380, tacticalTheaterId: 'tasman' },
    { id: 'zone_timor_sea', name: 'チモール海・アラフラ海', lat: -11.5, lon: 131.0, radiusNm: 340, tacticalTheaterId: 'timor' },
    { id: 'zone_java_sea', name: 'ジャワ海・蘭印油田海域', lat: -6.5, lon: 113.0, radiusNm: 380, tacticalTheaterId: 'java_sea' },
    { id: 'zone_malacca', name: 'マラッカ海峡・マレー沖', lat: 2.0, lon: 103.5, radiusNm: 320, tacticalTheaterId: 'malaya' },
    { id: 'zone_gulf_of_thailand', name: 'タイ湾・インドシナ沖', lat: 12.5, lon: 101.0, radiusNm: 280, tacticalTheaterId: 'siam_gulf' },
    { id: 'zone_indian_ocean', name: 'ベンガル湾・インド洋', lat: 7.0, lon: 83.0, radiusNm: 480, tacticalTheaterId: 'indian_ocean' },
    { id: 'zone_central_pacific', name: '中部太平洋・ハワイ海域', lat: 21.3, lon: -158.0, radiusNm: 520, tacticalTheaterId: 'midway_hawaii' },
    { id: 'zone_europe_axis', name: '地中海・欧州連絡海域', lat: 38.0, lon: 18.0, radiusNm: 420, tacticalTheaterId: 'mediterranean' }
  ];

  // 造船所新造艦カタログ（1935〜1948年）
  const SHIP_BUILD_CATALOG = [
    { classKey: 'shokaku_cv', owner: 'JP', minYear: 1937, buildDays: 270, cost: { fuel: 600, ammo: 450, cement: 900 }, defaultPrefix: '新造正規空母' },
    { classKey: 'ryujo_cv', owner: 'JP', minYear: 1935, buildDays: 180, cost: { fuel: 380, ammo: 280, cement: 550 }, defaultPrefix: '新造軽空母' },
    { classKey: 'chitose_cs', owner: 'JP', minYear: 1936, buildDays: 165, cost: { fuel: 320, ammo: 240, cement: 480 }, defaultPrefix: '新造水上機母艦' },
    { classKey: 'kongo_bb', owner: 'JP', minYear: 1935, buildDays: 300, cost: { fuel: 800, ammo: 700, cement: 1200 }, defaultPrefix: '新造高速戦艦' },
    { classKey: 'nagato_bb', owner: 'JP', minYear: 1935, buildDays: 330, cost: { fuel: 900, ammo: 800, cement: 1350 }, defaultPrefix: '新造主力戦艦' },
    { classKey: 'tone_ca', owner: 'JP', minYear: 1937, buildDays: 210, cost: { fuel: 480, ammo: 400, cement: 700 }, defaultPrefix: '新造航空重巡' },
    { classKey: 'mogami_ca', owner: 'JP', minYear: 1935, buildDays: 195, cost: { fuel: 450, ammo: 380, cement: 680 }, defaultPrefix: '新造重巡' },
    { classKey: 'akizuki_dd', owner: 'JP', minYear: 1941, buildDays: 135, cost: { fuel: 240, ammo: 220, cement: 360 }, defaultPrefix: '新造防空駆逐艦' },
    { classKey: 'yugumo_dd', owner: 'JP', minYear: 1940, buildDays: 120, cost: { fuel: 210, ammo: 190, cement: 320 }, defaultPrefix: '新造艦隊駆逐艦' },
    { classKey: 'kagero_dd', owner: 'JP', minYear: 1938, buildDays: 120, cost: { fuel: 200, ammo: 180, cement: 310 }, defaultPrefix: '新造駆逐艦' },
    { classKey: 'pb_patrol', owner: 'JP', minYear: 1939, buildDays: 60, cost: { fuel: 100, ammo: 90, cement: 160 }, defaultPrefix: '新造哨戒艇' },
    { classKey: 'tp_transport', owner: 'JP', minYear: 1935, buildDays: 45, cost: { fuel: 90, ammo: 40, cement: 150 }, defaultPrefix: '特設輸送船' },
    { classKey: 'i_boat_ss', owner: 'JP', minYear: 1936, buildDays: 135, cost: { fuel: 220, ammo: 200, cement: 320 }, defaultPrefix: '伊号潜水艦' },
    { classKey: 'i_boat_c_ss', owner: 'JP', minYear: 1940, buildDays: 140, cost: { fuel: 230, ammo: 220, cement: 330 }, defaultPrefix: '伊号丙型母潜' },
    { classKey: 'i400_ss', owner: 'JP', minYear: 1944, buildDays: 210, cost: { fuel: 360, ammo: 300, cement: 520 }, defaultPrefix: '伊400型潜特型' },
    { classKey: 'maruyu_ss', owner: 'JP', minYear: 1943, buildDays: 45, cost: { fuel: 70, ammo: 30, cement: 110 }, defaultPrefix: 'まるゆ輸送艇' },
    { classKey: 'yorktown_cv', owner: 'US', minYear: 1936, buildDays: 240, cost: { fuel: 620, ammo: 480, cement: 920 }, defaultPrefix: '新造正規空母' },
    { classKey: 'wasp_cv', owner: 'US', minYear: 1938, buildDays: 210, cost: { fuel: 520, ammo: 420, cement: 780 }, defaultPrefix: '新造中型空母' },
    { classKey: 'nc_bb', owner: 'US', minYear: 1939, buildDays: 300, cost: { fuel: 880, ammo: 780, cement: 1300 }, defaultPrefix: '新造高速戦艦' },
    { classKey: 'neworleans_ca', owner: 'US', minYear: 1935, buildDays: 195, cost: { fuel: 440, ammo: 380, cement: 660 }, defaultPrefix: '新造重巡' },
    { classKey: 'atlanta_cl', owner: 'US', minYear: 1940, buildDays: 150, cost: { fuel: 310, ammo: 290, cement: 460 }, defaultPrefix: '新造防空軽巡' },
    { classKey: 'fletcher_dd', owner: 'US', minYear: 1942, buildDays: 105, cost: { fuel: 200, ammo: 190, cement: 300 }, defaultPrefix: '新造フレッチャー級' },
    { classKey: 'benson_dd', owner: 'US', minYear: 1939, buildDays: 105, cost: { fuel: 190, ammo: 180, cement: 290 }, defaultPrefix: '新造艦隊駆逐艦' },
    { classKey: 'apd_us', owner: 'US', minYear: 1941, buildDays: 75, cost: { fuel: 140, ammo: 120, cement: 210 }, defaultPrefix: '新造高速輸送艦' },
    { classKey: 'gato_ss', owner: 'US', minYear: 1940, buildDays: 120, cost: { fuel: 210, ammo: 200, cement: 300 }, defaultPrefix: 'ガトー級潜水艦' },
    { classKey: 'balao_ss', owner: 'US', minYear: 1943, buildDays: 120, cost: { fuel: 220, ammo: 210, cement: 310 }, defaultPrefix: 'バラオ級潜水艦' },
    { classKey: 'maiale_ss', owner: 'IT', minYear: 1939, buildDays: 30, cost: { fuel: 45, ammo: 60, cement: 80 }, defaultPrefix: 'マイアーレ人間魚雷' }
  ];

  // 1935〜1948年 史実・戦略タイムラインイベント
  const STRATEGIC_TIMELINE_EVENTS = [
    { id: 'ev_1936_london', year: 1936, month: 1, title: '第二次ロンドン海軍軍縮条約脱退・無条約時代突入', desc: '主要海軍国の建艦制限が撤廃され、大型空母・新鋭戦艦・重雷装駆逐艦の建艦競争が本格化。' },
    { id: 'ev_1937_marco_polo', year: 1937, month: 7, title: '盧溝橋事件・日中全面戦争勃発', desc: '日本軍と中華民国・中共軍の全面衝突が開始。大陸沿岸封鎖と内陸補給戦が激化。' },
    { id: 'ev_1939_ww2_eu', year: 1939, month: 9, title: '第二次世界大戦（欧州戦線）勃発', desc: '独英仏が交戦状態に突入。英東洋艦隊・豪州軍の戦時動員とUボート通商破壊が開始。' },
    { id: 'ev_1940_tripartite', year: 1940, month: 9, title: '日独伊三国同盟締結・北部仏印進駐', desc: '日独伊の枢軸陣営が連携を強化。技術交流および東南アジア資源地帯への圧力が高まる。' },
    { id: 'ev_1941_pacific_war', year: 1941, month: 12, title: '太平洋戦争開戦（真珠湾・マレー沖・比島進攻）', desc: '日本軍と米・英・蘭・豪連合軍が全面開戦。南方の油田・航空基地を巡る大海戦時代へ突入。' },
    { id: 'ev_1942_solomons', year: 1942, month: 8, title: 'ソロモン諸島攻防戦（ガダルカナル・第二次ソロモン海戦）', desc: '南東太平洋の制空権を巡り日米機動部隊と水雷戦隊が激突する消耗戦が展開。' },
    { id: 'ev_1943_italy_armistice', year: 1943, month: 9, title: 'イタリア休戦・連合軍の反攻本格化', desc: '欧州戦線の転換に伴い、太平洋戦線でも米軍の新鋭空母機動部隊・VT信管・群狼作戦が猛威を振るう。' },
    { id: 'ev_1944_marianas_leyte', year: 1944, month: 6, title: '絶対国防圏攻防戦（マリアナ・レイテ沖海戦）', desc: '日米最後の主力艦隊決戦。伊400型潜特型や新鋭防空火器が投入される総力戦段階。' },
    { id: 'ev_1945_endgame', year: 1945, month: 5, title: 'ドイツ降伏・本土決戦および終戦工作段階', desc: '欧州戦線終結により連合軍の全戦力が太平洋へ集中。1948年までの最終戦略判定フェーズへ移行。' }
  ];

  function createStrategicBases(scenarioId = 'long_1941_12_07') {
    const logistics = global.SolomonLogistics;
    return STRATEGIC_BASE_ROWS.map(([id, rawName, rawShort, rawOwner, lat, lon, zoneId, terrainSize, rawAirType, rawAirLv, rawPortLv, isDockyard, prodPerTurn, routeIds]) => {
      let name = rawName, short = rawShort, owner = rawOwner, airType = rawAirType, airLv = rawAirLv, portLv = rawPortLv;

      // シナリオ年代に応じた史実拠点支配・設営状態の補正
      if (scenarioId === 'long_1935_01_01') {
        if (id === 'shanghai') { owner = 'CN'; name = '上海（中華民国・国際都市）'; }
        if (id === 'guadalcanal') { owner = 'NEUTRAL'; name = 'ガダルカナル島（未開発）'; short = 'ガダルカナル'; airLv = 0; portLv = 1; }
        if (id === 'rabaul') { owner = 'AU'; name = 'ラバウル（豪州委任統治領）'; airLv = 1; portLv = 3; }
        if (id === 'kwajalein' || id === 'saipan') { airLv = Math.max(1, airLv - 2); portLv = Math.max(1, portLv - 1); }
      } else if (scenarioId === 'long_1941_12_07') {
        if (id === 'guadalcanal') { owner = 'NEUTRAL'; name = 'ガダルカナル・ツラギ（未設営）'; airLv = 0; portLv = 1; }
        if (id === 'rabaul') { owner = 'AU'; name = 'ラバウル（豪州軍守備隊）'; airLv = 2; portLv = 3; }
      }

      const b = {
        id, name, short, owner, lat, lon, zoneId,
        terrainSize: terrainSize || 'major_island',
        waterSource: terrainSize === 'atoll' ? 'none' : 'river',
        canLand: portLv > 0,
        fuel: prodPerTurn.fuel * 12,
        ammo: prodPerTurn.ammo * 12,
        food: prodPerTurn.food * 12,
        water: prodPerTurn.water * 12,
        cement: prodPerTurn.cement * 10,
        airType, airbaseLv: airLv, maxAirType: airType, maxAirbaseLv: 5, portLv,
        isDockyard: Boolean(isDockyard),
        prodPerTurn: { ...prodPerTurn },
        runwayDamage: 0,
        groundUnits: owner === 'NEUTRAL' ? [] : [
          {
            id: `${id}_garrison`,
            name: `${short}守備・設営隊`,
            owner,
            category: 'infantry',
            manpower: portLv >= 4 ? 2400 : 900,
            orgPct: 100,
            equipment: owner === 'JP' ? { type92_hmg: 10, type96_25mm: 8, daihatsu_lc: 6 } : { us_90mm_aa: 8, bofors_40mm: 8, lvt_amtrac: 6 }
          }
        ],
        knownBy: { JP: true, US: true },
        routes: (routeIds || []).map((toId) => {
          const dstRow = STRATEGIC_BASE_ROWS.find((r) => r[0] === toId);
          const nm = (dstRow && logistics?.calcNauticalMiles) ? Math.round(logistics.calcNauticalMiles(lat, lon, dstRow[4], dstRow[5])) : 600;
          return { to: toId, waypoints: [], nm };
        }),
        landRoutes: []
      };
      if (logistics?.getBaseMaxStock) b.maxStock = logistics.getBaseMaxStock(b);
      if (logistics?.ensureBaseIntel) logistics.ensureBaseIntel(b);
      return b;
    });
  }

  function createScenarioInitialFleets(scenarioId, stratBases, factions) {
    const logistics = global.SolomonLogistics;
    const shipApi = global.SolomonShips;
    const airApi = global.SolomonAircraft;
    if (!logistics || !shipApi) return [];

    const mkShip = (name, classKey, airUnits = null) => {
      const sh = shipApi.ensureShipState({ name, classKey, mods: [], airUnits: airUnits ? { ...airUnits } : undefined });
      if (!airUnits) airApi?.initShipAirUnits?.(sh);
      return sh;
    };

    const mkFleet = (id, name, short, owner, type, formation, baseId, fuel, ships) => {
      const anchor = stratBases.find((b) => b.id === baseId) || stratBases[0];
      const f = {
        id, name, short, owner, type, formation,
        lat: anchor.lat, lon: anchor.lon,
        strategicZoneId: anchor.zoneId || 'zone_home_islands',
        speedMode: 'cruise', radioSilence: true,
        fuel, maxFuel: fuel, ammoPct: 100, waterPct: 100,
        baseFuelPerHour: Math.max(4, ships.length * 2),
        ecoFuelMultiplier: 0.55, maxFuelMultiplier: 1.8,
        ships, waypoints: [], collisionIsland: null
      };
      logistics.ensureFleetIntel(f);
      return f;
    };

    if (scenarioId === 'long_1935_01_01') {
      return [
        mkFleet('jp_1935_1st_fleet', '連合艦隊第一艦隊（主力戦艦部隊）', '第一艦隊', 'JP', 'BB', 'line_ahead', 'kure', 3200, [
          mkShip('長門', 'nagato_bb'), mkShip('陸奥', 'nagato_bb'), mkShip('金剛', 'kongo_bb'), mkShip('比叡', 'kongo_bb'),
          mkShip('妙高', 'myoko_ca'), mkShip('那智', 'myoko_ca'), mkShip('睦月', 'mutsuki_dd'), mkShip('如月', 'mutsuki_dd'),
          mkShip('神風', 'kamikaze_dd'), mkShip('朝風', 'kamikaze_dd')
        ]),
        mkFleet('jp_1935_2nd_fleet', '第二艦隊（条約型重巡・軽空母部隊）', '第二艦隊', 'JP', 'CV', 'double_column', 'yokosuka', 2600, [
          mkShip('龍驤', 'ryujo_cv'), mkShip('高雄', 'takao_ca'), mkShip('愛宕', 'takao_ca'), mkShip('古鷹', 'furutaka_ca'),
          mkShip('青葉', 'aoba_ca'), mkShip('長良', 'nagara_cl'), mkShip('川内', 'sendai_cl'), mkShip('白露', 'shiratsuyu_dd')
        ]),
        mkFleet('jp_1935_south_seas', '第四艦隊（南洋警備・輸送船団）', '南洋警備隊', 'JP', 'TP', 'double_column', 'truk', 1800, [
          mkShip('天龍', 'tenryu_cl'), mkShip('夕張', 'yubari_cl'), mkShip('追風', 'kamikaze_dd'),
          mkShip('特設輸送船1号', 'tp_transport'), mkShip('特設輸送船2号', 'tp_transport')
        ]),
        mkFleet('us_1935_pacific', '米合衆国艦隊（真珠湾駐留部隊）', '米太平洋艦隊', 'US', 'CV', 'double_column', 'pearl_harbor', 3400, [
          mkShip('レキシントン', 'lexington_cv'), mkShip('サラトガ', 'lexington_cv'),
          mkShip('ペンサコーラ', 'pensacola_ca'), mkShip('ポートランド', 'portland_ca'),
          mkShip('ファラガット', 'farragut_dd'), mkShip('ポーター', 'porter_dd')
        ]),
        mkFleet('uk_1935_china_station', '英東洋艦隊（シンガポール警備隊）', '英東洋艦隊', 'UK', 'CA', 'double_column', 'singapore', 2200, [
          mkShip('ケント', 'neworleans_ca'), mkShip('サフォーク', 'neworleans_ca'), mkShip('テネドス', 'farragut_dd')
        ])
      ];
    }

    // デフォルト: 1941年12月7日 開戦時配置
    return [
      mkFleet('jp_1941_kido_butai', '第一航空艦隊（ハワイ作戦機動部隊）', '第一航空艦隊', 'JP', 'CV', 'ring', 'kwajalein', 3600, [
        mkShip('翔鶴', 'shokaku_cv'), mkShip('瑞鶴', 'shokaku_cv'),
        mkShip('比叡', 'kongo_bb'), mkShip('霧島', 'kongo_bb'),
        mkShip('利根', 'tone_ca'), mkShip('筑摩', 'tone_ca'),
        mkShip('秋雲', 'kagero_dd'), mkShip('陽炎', 'kagero_dd'), mkShip('不知火', 'kagero_dd'), mkShip('谷風', 'kagero_dd')
      ]),
      mkFleet('jp_1941_malaya_force', '南遣艦隊・マレー攻略部隊', '馬来部隊', 'JP', 'BB', 'line_ahead', 'takao_tw', 3200, [
        mkShip('金剛', 'kongo_bb'), mkShip('榛名', 'kongo_bb'),
        mkShip('鳥海', 'takao_early_ca'), mkShip('最上', 'mogami_ca'), mkShip('三隈', 'mogami_ca'),
        mkShip('川内', 'sendai_cl'), mkShip('吹雪', 'asashio_dd'), mkShip('白雪', 'asashio_dd'), mkShip('初雪', 'asashio_dd')
      ]),
      mkFleet('jp_1941_philippines_force', '第三艦隊・比島攻略部隊', '比島攻略部隊', 'JP', 'CV', 'double_column', 'takao_tw', 2800, [
        mkShip('龍驤', 'ryujo_cv'), mkShip('千歳', 'chitose_cs'),
        mkShip('妙高', 'myoko_ca'), mkShip('羽黒', 'myoko_ca'), mkShip('長良', 'nagara_cl'),
        mkShip('黒潮', 'kagero_dd'), mkShip('親潮', 'kagero_dd'),
        mkShip('ぼすとん丸', 'tp_transport'), mkShip('金龍丸', 'tp_transport')
      ]),
      mkFleet('jp_1941_south_seas', '第四艦隊（南洋部隊・ラバウル攻略隊）', '第四艦隊', 'JP', 'CA', 'echelon', 'truk', 2200, [
        mkShip('青葉', 'aoba_ca'), mkShip('衣笠', 'aoba_ca'), mkShip('古鷹', 'furutaka_ca'),
        mkShip('天龍', 'tenryu_cl'), mkShip('夕張', 'yubari_cl'),
        mkShip('睦月', 'mutsuki_dd'), mkShip('如月', 'mutsuki_dd'), mkShip('哨戒艇1号', 'pb_patrol')
      ]),
      mkFleet('jp_1941_sub_sq1', '先遣部隊（伊号潜水戦隊）', '先遣潜水隊', 'JP', 'SS', 'double_column', 'kwajalein', 1100, [
        mkShip('伊19', 'i_boat_ss')
      ]),
      mkFleet('us_1941_pac_tf', '米太平洋艦隊・空母任務部隊', '米空母機動隊', 'US', 'CV', 'ring', 'pearl_harbor', 3400, [
        mkShip('エンタープライズ', 'yorktown_cv'), mkShip('レキシントン', 'lexington_cv'),
        mkShip('ニューオーリンズ', 'neworleans_ca'), mkShip('ポートランド', 'portland_ca'),
        mkShip('ベンソン', 'benson_dd'), mkShip('フェルプス', 'porter_dd')
      ]),
      mkFleet('us_1941_asiatic', '米アジア艦隊（マニラ防衛部隊）', '米アジア艦隊', 'US', 'CA', 'line_ahead', 'manila', 2000, [
        mkShip('ヒューストン', 'portland_ca'), mkShip('ブルー', 'bagley_dd'), mkShip('S-38', 's_boat_ss')
      ]),
      mkFleet('uk_1941_force_z', '英東洋艦隊・Z部隊（シンガポール）', '英Z部隊', 'UK', 'BB', 'line_ahead', 'singapore', 2600, [
        mkShip('プリンス・オブ・ウェールズ', 'nc_bb'), mkShip('レパルス', 'kongo_bb'),
        mkShip('エレクトラ', 'benson_dd'), mkShip('エクスプレス', 'benson_dd')
      ]),
      mkFleet('nl_1941_abda', '蘭印艦隊（スラバヤ防衛部隊）', '蘭印艦隊', 'NL', 'CL', 'double_column', 'soerabaja', 1800, [
        mkShip('デ・ロイテル', 'nagara_cl'), mkShip('ジャワ', 'sendai_cl'), mkShip('コルテノール', 'farragut_dd')
      ])
    ];
  }

  function createStrategicScenarioState(scenarioId = 'long_1941_12_07', playerSide = 'JP') {
    const logistics = global.SolomonLogistics;
    const sc = STRATEGIC_SCENARIOS.find((s) => s.id === scenarioId) || STRATEGIC_SCENARIOS[1];
    const startTurn = dateToStrategicTurn(sc.startYear, sc.startMonth, sc.startDay, 3);
    const stratBases = createStrategicBases(sc.id);

    const factions = {};
    (logistics?.ALL_FACTIONS || ['JP', 'US']).forEach((code) => {
      factions[code] = { techBonuses: {}, doctrine: { formationBonuses: {} } };
      logistics?.ensureFactionProgression?.(factions[code], code, sc.startYear);
    });

    const initialFleets = createScenarioInitialFleets(sc.id, stratBases, factions);
    const triggeredEventIds = STRATEGIC_TIMELINE_EVENTS
      .filter((ev) => sc.startYear > ev.year || (sc.startYear === ev.year && sc.startMonth >= ev.month))
      .map((ev) => ev.id);

    return {
      mode: 'strategic',
      scenarioId: sc.id,
      scenarioTitle: sc.title,
      eraYear: sc.startYear,
      playerSide,
      strategicTurnDays: 3,
      currentTurn: startTurn,
      bases: stratBases,
      fleets: initialFleets,
      factions,
      intelCatalog: logistics?.createDefaultIntelCatalog ? logistics.createDefaultIntelCatalog() : {},
      buildQueue: [],
      pendingEncounters: [],
      triggeredEventIds
    };
  }

  global.SolomonStrategicWorld = {
    STRATEGIC_TIME_CONFIG,
    dateToStrategicTurn,
    getStrategicDateInfo,
    STRATEGIC_SCENARIOS,
    STRATEGIC_FACTION_PROFILES,
    STRATEGIC_BASE_ROWS,
    STRATEGIC_SEA_ZONES,
    SHIP_BUILD_CATALOG,
    STRATEGIC_TIMELINE_EVENTS,
    createStrategicBases,
    createStrategicScenarioState
  };
})(window);