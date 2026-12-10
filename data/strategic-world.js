(function(global) {
  const STRATEGIC_TIME_CONFIG = { startYear: 1935, startMonth: 1, startDay: 1, endYear: 1948, daysPerTurn: 3 };
  const BASE_MS = Date.UTC(1935, 0, 1);

  const dateToStrategicTurn = (year, month, day, daysPerTurn = 3) =>
    Math.floor(Math.max(0, Math.floor((Date.UTC(year, month - 1, day) - BASE_MS) / 86400000)) / daysPerTurn) + 1;

  function getStrategicDateInfo(turn = 1, daysPerTurn = 3) {
    const safeTurn = Math.max(1, Math.floor(turn || 1));
    const cur = new Date(BASE_MS + (safeTurn - 1) * daysPerTurn * 86400000);
    const year = cur.getUTCFullYear(), month = cur.getUTCMonth() + 1, day = cur.getUTCDate();
    return { turn: safeTurn, daysPerTurn, year, month, day, dateText: `${year}年${month}月${day}日`, shortDate: `${year}/${String(month).padStart(2, '0')}/${String(day).padStart(2, '0')}` };
  }

  const STRATEGIC_SCENARIOS = [
    { id: 'long_1935_01_01', kind: 'long', disabled: false, badge: 'ロングシナリオ（1935〜1948）', title: '1935年1月1日 — 無条約時代前夜・軍備拡張', startYear: 1935, startMonth: 1, startDay: 1, playableFactions: ['JP'], plannedFactions: ['US'], summary: 'ワシントン・ロンドン軍縮条約の失効を目前に控えた1935年元日から開始。三段甲板空母や第一次改装戦艦の近代化改装、技術開発と工場生産・国家備蓄プール運用、艦隊・基地での演練による戦訓確立を進めます。' },
    { id: 'long_1941_12_07', kind: 'long', disabled: true, badge: 'ロングシナリオ（今後対応予定）', title: '1941年12月7日 — 太平洋戦争開戦（準備中）', startYear: 1941, startMonth: 12, startDay: 7, playableFactions: ['JP'], plannedFactions: ['US'], summary: '日米英蘭開戦前夜から開始するシナリオです（1935年キャンペーンの基盤整備完了後に開放予定）。' },
    { id: 'short_1942_08_24', kind: 'short', disabled: false, badge: 'ショートシナリオ（全72ターン・1ターン=1時間）', title: '1942年8月24日 — 第二次ソロモン海戦', startYear: 1942, startMonth: 8, startDay: 24, playableFactions: ['JP'], plannedFactions: ['US'], summary: 'ガダルカナル島ヘンダーソン飛行場奪回を巡る72時間の戦術海戦シナリオ。戦略パートを介さず、ソロモン諸島戦術戦闘マップで直接艦隊・航空隊を指揮します。' }
  ];

  const mkFp = (code, name, short, alliance, activeFromYear, baseIndustry, dockyardSlots, researchSlots, [fuel, ammo, food, water, cement], note, extra = {}) => ({
    code, name, short, alliance, activeFromYear, baseIndustry, dockyardSlots, researchSlots, initialStock: { fuel, ammo, food, water, cement }, note, ...extra
  });

  const STRATEGIC_FACTION_PROFILES = {
    JP:  mkFp('JP',  '大日本帝国', '日本軍', 'AXIS', 1935, 110, 6, 2, [18000, 14000, 15000, 12000, 9000], '精強な機動部隊・夜戦水雷戦隊を擁するが、石油・資源備蓄と工業力に制約がある。', { warWithAlliesYear: 1941, warWithChinaYear: 1937 }),
    US:  mkFp('US',  'アメリカ合衆国', '米軍', 'ALLIES', 1935, 260, 12, 3, [45000, 35000, 38000, 30000, 25000], '圧倒的な造船能力と工業生産力を背景に、大戦中盤以降に物量と新技術で反攻する。', { warWithAxisYear: 1941 }),
    UK:  mkFp('UK',  '大英帝国（東洋艦隊）', '英軍', 'ALLIES', 1935, 135, 5, 2, [20000, 16000, 18000, 15000, 11000], 'シンガポール・セイロンを拠点にインド洋・南シナ海防衛を担う伝統の海軍国。', { warWithGermanyYear: 1939, warWithJapanYear: 1941 }),
    NL:  mkFp('NL',  'オランダ領東インド軍', '蘭軍', 'ALLIES', 1935, 35, 2, 1, [16000, 5000, 7000, 6000, 3500], 'パレンバン・バリクパパンの豊富な油田とジャワ島のABDA艦隊を擁する。', { warWithGermanyYear: 1940, warWithJapanYear: 1941 }),
    AU:  mkFp('AU',  'オーストラリア連邦軍', '豪軍', 'ALLIES', 1935, 55, 3, 1, [11000, 9000, 14000, 10000, 6500], 'ポートモレスビー・ソロモン方面の防衛と米軍反攻の前進基地を支える。', { warWithGermanyYear: 1939, warWithJapanYear: 1941 }),
    IT:  mkFp('IT',  'イタリア王国海軍', 'イタリア軍', 'AXIS', 1935, 75, 4, 1, [9500, 10000, 11000, 9000, 7000], '遠征技術供与および特務艦隊派遣により枢軸陣営を支援（欧州方面はオフマップ）。', { warWithAlliesYear: 1940, armisticeYear: 1943 }),
    DE:  mkFp('DE',  'ドイツ国防軍海軍', '独軍', 'AXIS', 1935, 150, 5, 2, [11000, 15000, 14000, 12000, 10000], 'インド洋派遣Uボート群（モンスーン戦隊）と技術供与で枢軸を支援。', { warWithAlliesYear: 1939, surrenderYear: 1945 }),
    CN:  mkFp('CN',  '中華民国国民革命軍', '中華民国軍', 'ALLIES', 1935, 45, 1, 1, [4000, 7500, 12000, 10000, 4000], '広大な大陸戦線で日本軍の陸戦兵力を牽制し、連合軍の支援ルートを維持する。', { warWithJapanYear: 1937 }),
    CCP: mkFp('CCP', '中国共産党軍（八路軍・新四軍）', '中共軍', 'ALLIES', 1935, 25, 0, 1, [2500, 5500, 9500, 9000, 2500], '華北・華中の後方地域で遊撃戦を展開し、日本軍の補給線を攪乱する。', { warWithJapanYear: 1937 }),
    MAN: mkFp('MAN', '満州国軍', '満州国軍', 'AXIS', 1935, 40, 1, 1, [6000, 6000, 11000, 9000, 5500], '満州の重工業・石炭・鉄鋼生産で日本の軍需工業と関東軍の兵站を支える。', { warWithAlliesYear: 1941 }),
    TH:  mkFp('TH',  'タイ王国軍', 'タイ軍', 'AXIS', 1935, 28, 1, 1, [5000, 4500, 10000, 8000, 3500], '東南アジアの要衝バンコク・クラ地峡を押さえ、ビルマ・マレー方面の兵站を担う。', { warWithAlliesYear: 1942 })
  };

  // [id, name, short, owner, lat, lon, zoneId, tier, terrainSize, airType, airLv, portLv, isDockyard, prodArr, routes]
  const STRATEGIC_BASE_ROWS = [
    ['yokosuka', '横須賀軍港・東京湾要塞', '横須賀', 'JP', 35.28, 139.72, 'zone_home_islands', 1, 'major_island', 'airfield', 5, 5, true, [180, 260, 220, 240, 220], ['kure', 'ominato', 'chichijima', 'saipan', 'truk']],
    ['kure', '呉軍港・瀬戸内工廠', '呉', 'JP', 34.22, 132.52, 'zone_home_islands', 1, 'major_island', 'airfield', 4, 5, true, [160, 280, 210, 220, 230], ['yokosuka', 'sasebo', 'maizuru', 'shanghai']],
    ['sasebo', '佐世保軍港・九州基地', '佐世保', 'JP', 33.16, 129.72, 'zone_east_china_sea', 2, 'major_island', 'airfield', 4, 4, true, [130, 190, 180, 190, 170], ['kure', 'busan', 'shanghai', 'naha', 'takao_tw']],
    ['maizuru', '舞鶴軍港・日本海要港', '舞鶴', 'JP', 35.52, 135.33, 'zone_sea_of_japan', 2, 'major_island', 'airfield', 3, 4, true, [110, 150, 160, 170, 150], ['kure', 'ominato', 'busan']],
    ['ominato', '大湊要港・津軽防備隊', '大湊', 'JP', 41.24, 141.12, 'zone_kurils', 2, 'major_island', 'airfield', 3, 3, false, [95, 120, 140, 150, 110], ['yokosuka', 'maizuru', 'paramushiro']],
    ['paramushiro', '幌筵島・千島前進基地', '幌筵', 'JP', 50.35, 155.90, 'zone_kurils', 3, 'medium_island', 'airfield', 2, 2, false, [50, 65, 60, 80, 50], ['ominato', 'attu']],
    ['naha', '那覇・中城湾泊地（沖縄）', '那覇', 'JP', 26.21, 127.68, 'zone_east_china_sea', 2, 'medium_island', 'airfield', 3, 3, false, [80, 95, 110, 110, 85], ['sasebo', 'shanghai', 'takao_tw', 'chichijima']],
    ['chichijima', '父島・小笠原要塞', '父島', 'JP', 27.09, 142.19, 'zone_marianas', 3, 'small_island', 'seaplane', 2, 2, false, [55, 70, 65, 75, 55], ['yokosuka', 'naha', 'saipan']],
    ['iwo_jima', '硫黄島航空基地', '硫黄島', 'JP', 24.78, 141.32, 'zone_marianas', 3, 'small_island', 'airfield', 1, 1, false, [40, 55, 45, 40, 45], ['chichijima', 'saipan']],
    ['busan', '釜山・鎮海要港（朝鮮）', '釜山', 'JP', 35.10, 129.04, 'zone_sea_of_japan', 2, 'major_island', 'airfield', 3, 4, false, [115, 145, 180, 160, 140], ['sasebo', 'maizuru', 'dalian']],
    ['dalian', '大連・旅順要港（関東州）', '大連', 'MAN', 38.92, 121.63, 'zone_yellow_sea', 1, 'major_island', 'airfield', 3, 4, true, [140, 190, 240, 180, 210], ['busan', 'qingdao', 'hsinking']],
    ['hsinking', '新京（満州国首都・重工業）', '新京', 'MAN', 43.88, 125.32, 'zone_manchuria', 2, 'major_island', 'airfield', 3, 0, false, [150, 180, 260, 190, 220], ['dalian']],
    ['qingdao', '青島・膠州湾泊地', '青島', 'CN', 36.07, 120.38, 'zone_yellow_sea', 2, 'major_island', 'airfield', 2, 3, false, [75, 100, 150, 140, 95], ['dalian', 'shanghai', 'yanan']],
    ['shanghai', '上海・舟山泊地', '上海', 'JP', 31.28, 121.62, 'zone_east_china_sea', 1, 'major_island', 'airfield', 4, 4, true, [110, 150, 200, 180, 150], ['sasebo', 'qingdao', 'nanjing', 'naha', 'takao_tw']],
    ['nanjing', '南京・長江要衝', '南京', 'CN', 32.06, 118.79, 'zone_china_inland', 1, 'major_island', 'airfield', 3, 2, false, [60, 110, 180, 170, 90], ['shanghai', 'wuhan', 'yanan']],
    ['wuhan', '武漢・漢口要衝', '武漢', 'CN', 30.58, 114.27, 'zone_china_inland', 2, 'major_island', 'airfield', 3, 1, false, [55, 105, 175, 165, 80], ['nanjing', 'chongqing', 'hong_kong']],
    ['chongqing', '重慶（国民政府戦時首都）', '重慶', 'CN', 29.56, 106.55, 'zone_china_inland', 1, 'major_island', 'airfield', 3, 0, false, [55, 120, 190, 180, 85], ['wuhan', 'yanan', 'hanoi']],
    ['yanan', '延安（陝甘寧辺区根拠地）', '延安', 'CCP', 36.59, 109.49, 'zone_china_inland', 2, 'major_island', 'airfield', 1, 0, false, [35, 85, 130, 120, 50], ['qingdao', 'nanjing', 'chongqing']],
    ['hong_kong', '香港・九龍軍港', '香港', 'UK', 22.28, 114.17, 'zone_south_china_sea', 2, 'medium_island', 'airfield', 3, 4, true, [110, 135, 140, 130, 120], ['takao_tw', 'wuhan', 'hanoi', 'manila']],
    ['takao_tw', '高雄・馬公要港（台湾）', '高雄', 'JP', 22.62, 120.28, 'zone_south_china_sea', 2, 'medium_island', 'airfield', 4, 4, false, [120, 160, 210, 180, 140], ['shanghai', 'naha', 'hong_kong', 'manila', 'saipan']],
    ['hanoi', 'ハイフォン・ハノイ（仏印）', 'ハイフォン', 'TH', 20.84, 106.78, 'zone_gulf_of_thailand', 3, 'major_island', 'airfield', 2, 3, false, [80, 90, 160, 140, 85], ['hong_kong', 'chongqing', 'saigon']],
    ['saigon', 'サイゴン・カムラン湾泊地', 'カムラン湾', 'TH', 11.88, 109.25, 'zone_south_china_sea', 2, 'major_island', 'airfield', 3, 4, false, [105, 115, 180, 150, 100], ['hanoi', 'bangkok', 'singapore', 'manila']],
    ['bangkok', 'バンコク・サッタヒープ軍港', 'バンコク', 'TH', 13.52, 100.62, 'zone_gulf_of_thailand', 1, 'major_island', 'airfield', 3, 3, false, [110, 120, 240, 180, 110], ['saigon', 'singapore', 'rangoon']],
    ['singapore', 'シンガポール・セレター軍港', 'シンガポール', 'UK', 1.29, 103.85, 'zone_malacca', 1, 'major_island', 'airfield', 5, 5, true, [220, 240, 210, 200, 190], ['bangkok', 'saigon', 'batavia', 'rangoon', 'colombo']],
    ['rangoon', 'ラングーン・ビルマ要衝', 'ラングーン', 'UK', 16.80, 96.15, 'zone_indian_ocean', 2, 'major_island', 'airfield', 3, 3, false, [95, 110, 190, 160, 100], ['bangkok', 'singapore', 'calcutta']],
    ['calcutta', 'カルカッタ（ベンガル湾拠点）', 'カルカッタ', 'UK', 22.15, 88.45, 'zone_indian_ocean', 2, 'major_island', 'airfield', 3, 4, false, [130, 150, 210, 180, 140], ['rangoon', 'colombo']],
    ['colombo', 'コロンボ・トリンコマリー軍港', 'コロンボ', 'UK', 6.93, 79.85, 'zone_indian_ocean', 1, 'major_island', 'airfield', 4, 5, true, [210, 230, 210, 200, 180], ['singapore', 'calcutta', 'bombay']],
    ['bombay', 'ボンベイ（インド西岸軍港）', 'ボンベイ', 'UK', 18.94, 72.83, 'zone_indian_ocean', 2, 'major_island', 'airfield', 4, 5, true, [200, 220, 200, 190, 180], ['colombo']],
    ['manila', 'マニラ・カビテ軍港（フィリピン）', 'マニラ', 'US', 14.55, 120.85, 'zone_philippines', 1, 'major_island', 'airfield', 4, 4, true, [130, 160, 180, 170, 140], ['takao_tw', 'hong_kong', 'saigon', 'davao', 'palau']],
    ['davao', 'ダバオ・ミンダナオ基地', 'ダバオ', 'US', 7.07, 125.61, 'zone_philippines', 3, 'medium_island', 'airfield', 2, 3, false, [75, 85, 110, 110, 75], ['manila', 'palau', 'balikpapan']],
    ['batavia', 'バタビア・パレンバン油田地帯', 'パレンバン', 'NL', -2.85, 104.92, 'zone_java_sea', 2, 'major_island', 'airfield', 3, 3, false, [360, 110, 160, 150, 120], ['singapore', 'soerabaja']],
    ['soerabaja', 'スラバヤ軍港（ジャワ島）', 'スラバヤ', 'NL', -7.25, 112.75, 'zone_java_sea', 1, 'major_island', 'airfield', 3, 4, true, [260, 130, 170, 160, 130], ['batavia', 'balikpapan', 'darwin']],
    ['balikpapan', 'バリクパパン・タラカン油田', 'バリクパパン', 'NL', -1.27, 116.83, 'zone_java_sea', 3, 'major_island', 'airfield', 2, 3, false, [320, 90, 120, 120, 95], ['soerabaja', 'davao', 'darwin']],
    ['darwin', 'ポートダーウィン基地', 'ダーウィン', 'AU', -12.46, 130.84, 'zone_timor_sea', 2, 'medium_island', 'airfield', 3, 3, false, [110, 130, 140, 130, 110], ['soerabaja', 'balikpapan', 'port_moresby', 'brisbane']],
    ['port_moresby', 'ポートモレスビー基地', 'モレスビー', 'AU', -9.45, 147.15, 'zone_coral_sea', 2, 'medium_island', 'airfield', 3, 3, false, [95, 120, 140, 130, 100], ['darwin', 'rabaul', 'guadalcanal', 'brisbane']],
    ['brisbane', 'ブリスベン・シドニー軍港', 'ブリスベン', 'AU', -27.47, 153.03, 'zone_tasman', 1, 'major_island', 'airfield', 4, 5, true, [190, 220, 260, 230, 200], ['darwin', 'port_moresby', 'espiritu_santo']],
    ['palau', 'パラオ・コロール泊地', 'パラオ', 'JP', 7.34, 134.48, 'zone_carolines', 3, 'medium_island', 'seaplane', 3, 3, false, [85, 100, 95, 95, 85], ['manila', 'davao', 'saipan', 'truk']],
    ['saipan', 'サイパン・テニアン航空基地', 'サイパン', 'JP', 15.18, 145.75, 'zone_marianas', 2, 'medium_island', 'airfield', 4, 3, false, [90, 110, 120, 110, 100], ['yokosuka', 'chichijima', 'iwo_jima', 'takao_tw', 'palau', 'truk', 'wake']],
    ['truk', 'トラック諸島環礁（連合艦隊泊地）', 'トラック', 'JP', 7.42, 151.85, 'zone_carolines', 1, 'medium_island', 'airfield', 4, 5, true, [150, 180, 140, 130, 130], ['yokosuka', 'saipan', 'palau', 'rabaul', 'kwajalein']],
    ['wake', 'ウェーク島航空基地', 'ウェーク', 'US', 19.29, 166.65, 'zone_marshalls', 3, 'atoll', 'airfield', 2, 1, false, [45, 60, 50, 35, 45], ['saipan', 'kwajalein', 'midway']],
    ['kwajalein', 'クェゼリン環礁（マーシャル方面）', 'クェゼリン', 'JP', 8.72, 167.73, 'zone_marshalls', 2, 'atoll', 'airfield', 3, 3, false, [70, 85, 70, 50, 60], ['truk', 'wake', 'pearl_harbor']],
    ['rabaul', 'ラバウル要塞・シンプソン湾', 'ラバウル', 'JP', -4.20, 152.17, 'zone_solomons', 1, 'major_island', 'airfield', 5, 5, false, [130, 160, 150, 150, 120], ['truk', 'guadalcanal', 'port_moresby']],
    ['guadalcanal', 'ガダルカナル・ツラギ泊地', 'ガダルカナル', 'US', -9.44, 160.05, 'zone_solomons', 2, 'medium_island', 'airfield', 2, 3, false, [80, 100, 110, 120, 80], ['rabaul', 'espiritu_santo', 'port_moresby']],
    ['espiritu_santo', 'エスピリトゥサント・ヌメア', 'サント', 'US', -15.52, 167.18, 'zone_coral_sea', 2, 'major_island', 'airfield', 4, 4, false, [160, 190, 180, 170, 150], ['guadalcanal', 'brisbane', 'pearl_harbor']],
    ['midway', 'ミッドウェー環礁基地', 'ミッドウェー', 'US', 28.21, -177.37, 'zone_central_pacific', 2, 'atoll', 'airfield', 3, 2, false, [65, 80, 70, 55, 60], ['wake', 'pearl_harbor', 'attu']],
    ['pearl_harbor', '真珠湾・オアフ島統合基地', '真珠湾', 'US', 21.35, -157.95, 'zone_central_pacific', 1, 'major_island', 'airfield', 5, 5, true, [420, 450, 420, 380, 380], ['midway', 'kwajalein', 'espiritu_santo', 'san_francisco', 'san_diego']],
    ['attu', 'アッツ島・キスカ島（アリューシャン）', 'アッツ島', 'US', 52.88, 173.15, 'zone_aleutians', 3, 'small_island', 'airfield', 1, 1, false, [40, 50, 50, 65, 40], ['paramushiro', 'midway', 'dutch_harbor']],
    ['dutch_harbor', 'ダッチハーバー海軍基地', 'ダッチハーバー', 'US', 53.88, -166.54, 'zone_aleutians', 2, 'medium_island', 'airfield', 3, 3, false, [110, 130, 130, 140, 110], ['attu', 'seattle']],
    ['seattle', 'シアトル・ブレマートン軍港', 'シアトル', 'US', 47.60, -122.33, 'zone_us_west_coast', 2, 'major_island', 'airfield', 4, 5, true, [340, 380, 380, 350, 340], ['dutch_harbor', 'san_francisco']],
    ['san_francisco', 'サンフランシスコ・メアアイランド軍港', 'サンフランシスコ', 'US', 37.78, -122.50, 'zone_us_west_coast', 1, 'major_island', 'airfield', 5, 5, true, [480, 520, 500, 450, 460], ['seattle', 'san_diego', 'pearl_harbor']],
    ['san_diego', 'サンディエゴ軍港（米太平洋艦隊母港）', 'サンディエゴ', 'US', 32.71, -117.16, 'zone_us_west_coast', 1, 'major_island', 'airfield', 5, 5, true, [460, 500, 480, 440, 440], ['san_francisco', 'pearl_harbor']]
  ];

  // 日本本土拠点判定（国家備蓄プールからの出し入れは日本本土の拠点内でのみ許可）
  const JP_HOMELAND_BASE_IDS = new Set(['yokosuka', 'kure', 'sasebo', 'maizuru', 'ominato']);
  function isHomelandBase(base, side = 'JP') {
    if (!base || base.owner !== side) return false;
    if (side === 'JP') return JP_HOMELAND_BASE_IDS.has(base.id) || base.zoneId === 'zone_home_islands';
    if (side === 'US') return base.zoneId === 'zone_us_west_coast' || base.id === 'pearl_harbor';
    return base.tier === 1;
  }

  const STRATEGIC_SEA_ZONES = [
    ['zone_home_islands', '日本本土近海', 34.5, 136.5, 340, 'home_defense'], ['zone_sea_of_japan', '日本海・朝鮮海峡', 37.5, 133.5, 300, 'sea_of_japan'],
    ['zone_kurils', '千島列島・オホーツク海', 46.5, 150.0, 360, 'kurils'], ['zone_yellow_sea', '黄海・渤海湾', 37.5, 123.0, 260, 'yellow_sea'],
    ['zone_manchuria', '満州内陸戦区', 43.8, 125.3, 220, 'manchuria'], ['zone_east_china_sea', '東シナ海・沖縄近海', 28.5, 125.0, 340, 'east_china'],
    ['zone_china_inland', '中国大陸内陸戦線', 32.0, 112.0, 450, 'china_front'], ['zone_south_china_sea', '南シナ海', 16.5, 114.5, 420, 'south_china'],
    ['zone_philippines', 'フィリピン諸島海域', 12.5, 123.5, 360, 'philippines'], ['zone_marianas', 'マリアナ・小笠原海域', 20.0, 144.0, 360, 'marianas'],
    ['zone_carolines', 'カロリン諸島・トラック海域', 7.4, 145.0, 420, 'carolines'], ['zone_marshalls', 'マーシャル諸島海域', 11.5, 167.5, 380, 'marshalls'],
    ['zone_solomons', 'ソロモン諸島・鉄底海峡戦域', -8.55, 158.45, 400, 'solomon_1942_08'], ['zone_coral_sea', '珊瑚海・ニューギニア南東海域', -13.0, 157.0, 420, 'coral_sea'],
    ['zone_tasman', '豪州東岸・タスマン海', -27.0, 154.0, 380, 'tasman'], ['zone_timor_sea', 'チモール海・アラフラ海', -11.5, 131.0, 340, 'timor'],
    ['zone_java_sea', 'ジャワ海・蘭印油田海域', -5.5, 111.5, 380, 'java_sea'], ['zone_malacca', 'マラッカ海峡・マレー沖', 2.0, 103.5, 320, 'malaya'],
    ['zone_gulf_of_thailand', 'タイ湾・インドシナ沖', 13.5, 103.0, 280, 'siam_gulf'], ['zone_indian_ocean', 'ベンガル湾・インド洋', 11.0, 84.0, 520, 'indian_ocean'],
    ['zone_central_pacific', '中部太平洋・ハワイ海域', 23.5, -165.0, 520, 'midway_hawaii'], ['zone_aleutians', 'アリューシャン・北太平洋', 52.5, 179.0, 440, 'aleutians'],
    ['zone_us_west_coast', 'アメリカ西海岸・東太平洋', 38.0, -124.0, 480, 'us_west_coast']
  ].map(([id, name, lat, lon, radiusNm, tacticalTheaterId]) => ({ id, name, lat, lon, radiusNm, tacticalTheaterId }));

  const SHIP_BUILD_CATALOG = [
    // === 大日本帝国（JP） ===
    ['shokaku_cv', 'JP', 1937, 270, [600, 450, 900], '新造正規空母'], ['taiho_cv', 'JP', 1940, 310, [720, 540, 1100], '大鳳型装甲空母'],
    ['shinano_cv', 'JP', 1943, 360, [950, 720, 1450], '信濃型超大型空母'], ['unryu_cv', 'JP', 1942, 220, [500, 380, 760], '雲龍型戦時空母'],
    ['ryujo_cv', 'JP', 1935, 180, [380, 280, 550], '新造軽空母'], ['chitose_cs', 'JP', 1936, 165, [320, 240, 480], '新造水上機母艦'],
    ['kongo_bb', 'JP', 1937, 300, [800, 700, 1200], '新造高速戦艦'], ['nagato_bb', 'JP', 1935, 330, [900, 800, 1350], '新造主力戦艦'],
    ['yamato_bb', 'JP', 1937, 420, [1300, 1150, 1950], '大和型超弩級戦艦'], ['super_yamato_bb', 'JP', 1946, 480, [1600, 1400, 2400], '超大和型戦艦'],
    ['tone_ca', 'JP', 1937, 210, [480, 400, 700], '新造航空重巡'], ['mogami_cl', 'JP', 1935, 180, [420, 350, 640], '新造大型軽巡'],
    ['mogami_ca', 'JP', 1937, 195, [450, 380, 680], '新造重巡'], ['shiratsuyu_dd', 'JP', 1935, 110, [180, 160, 270], '新造白露型駆逐艦'],
    ['asashio_dd', 'JP', 1937, 115, [190, 170, 290], '新造朝潮型駆逐艦'], ['kagero_dd', 'JP', 1938, 120, [200, 180, 310], '新造駆逐艦'],
    ['yugumo_dd', 'JP', 1940, 120, [210, 190, 320], '新造艦隊駆逐艦'], ['akizuki_dd', 'JP', 1940, 135, [240, 220, 360], '秋月型防空駆逐艦'],
    ['pb_patrol', 'JP', 1939, 60, [100, 90, 160], '新造哨戒艇'], ['tp_transport', 'JP', 1935, 45, [90, 40, 150], '特設輸送船'],
    ['kaidai_ss', 'JP', 1935, 125, [200, 180, 290], '海大型大型潜水艦'], ['i_boat_ss', 'JP', 1936, 135, [220, 200, 320], '伊号潜水艦'],
    ['i_boat_c_ss', 'JP', 1940, 140, [230, 220, 330], '伊号丙型母潜'], ['kohyoteki_ss', 'JP', 1940, 36, [55, 65, 90], '甲標的特殊潜航艇'],
    ['koryu_ss', 'JP', 1945, 48, [70, 80, 110], '蛟龍特殊潜航艇'],
    ['i400_ss', 'JP', 1943, 210, [360, 300, 520], '伊400型潜特型'], ['i201_ss', 'JP', 1945, 145, [240, 210, 340], '伊201型潜高型'],
    ['maruyu_ss', 'JP', 1943, 45, [70, 30, 110], 'まるゆ輸送艇'],

    // === アメリカ合衆国・連合軍（US） ===
    ['yorktown_cv', 'US', 1936, 240, [620, 480, 920], '新造正規空母'], ['wasp_cv', 'US', 1938, 210, [520, 420, 780], '新造中型空母'],
    ['essex_cv', 'US', 1940, 260, [680, 540, 1020], 'エセックス級空母'], ['midway_cv', 'US', 1944, 340, [920, 740, 1380], 'ミッドウェイ級空母'],
    ['nc_bb', 'US', 1939, 300, [880, 780, 1300], '新造高速戦艦'], ['iowa_bb', 'US', 1940, 360, [1100, 950, 1650], 'アイオワ級高速戦艦'],
    ['neworleans_ca', 'US', 1935, 195, [440, 380, 660], '新造重巡'], ['desmoines_ca', 'US', 1945, 240, [560, 480, 840], 'デモイン級重巡'],
    ['atlanta_cl', 'US', 1940, 150, [310, 290, 460], '新造防空軽巡'], ['fletcher_dd', 'US', 1940, 105, [200, 190, 300], 'フレッチャー級駆逐艦'],
    ['benson_dd', 'US', 1939, 105, [190, 180, 290], '新造艦隊駆逐艦'], ['buckley_de', 'US', 1943, 75, [145, 135, 220], 'バックレイ級護衛駆逐艦'],
    ['apd_us', 'US', 1941, 75, [140, 120, 210], '新造高速輸送艦'], ['gato_ss', 'US', 1939, 120, [210, 200, 300], 'ガトー級潜水艦'],
    ['balao_ss', 'US', 1943, 120, [220, 210, 310], 'バラオ級潜水艦'], ['nautilus_ssn', 'US', 1947, 260, [480, 360, 720], 'ノーチラス級原潜'],

    // === イタリア（IT） ===
    ['maiale_ss', 'IT', 1939, 30, [45, 60, 80], 'マイアーレ人間魚雷']
  ].map(([classKey, owner, minYear, buildDays, [fuel, ammo, cement], defaultPrefix]) => ({ classKey, owner, minYear, buildDays, cost: { fuel, ammo, cement }, defaultPrefix }));

  // 航空機工場生産カタログ（完了すると国家備蓄プールへ保管される）
  // [airKey, owner, minYear, lotSize, buildDays, [fuel, ammo, cement], scrapGain[fuel, ammo, cement]]
  const AIRCRAFT_BUILD_CATALOG = [
    ['a2n_90',      'JP', 1935, 12, 18, [80, 90, 110],    [25, 30, 40]],
    ['d1a1_94',     'JP', 1935, 12, 18, [85, 95, 115],    [25, 30, 40]],
    ['b2m_89',      'JP', 1935, 12, 21, [90, 105, 120],   [30, 35, 45]],
    ['g2h_95',      'JP', 1935,  6, 24, [110, 120, 150],  [35, 40, 55]],
    ['h4h_91',      'JP', 1935,  6, 24, [115, 110, 160],  [35, 35, 60]],
    ['alf_94',      'JP', 1935,  6, 15, [60, 60, 80],     [20, 20, 30]],
    ['e14y_glenn',  'JP', 1938,  4, 18, [55, 55, 75],     [18, 18, 25]],
    ['a5m_96',      'JP', 1936, 12, 21, [100, 115, 140],  [35, 40, 50]],
    ['g3m_96',      'JP', 1936,  6, 27, [140, 155, 190],  [45, 50, 70]],
    ['kate_12',     'JP', 1937, 12, 24, [125, 140, 175],  [40, 45, 65]],
    ['mavis_97',    'JP', 1937,  4, 30, [150, 145, 220],  [50, 45, 80]],
    ['jake_0',      'JP', 1939,  6, 18, [80, 85, 115],    [25, 30, 40]],
    ['f1m2_pete',   'JP', 1939,  6, 18, [75, 80, 110],    [25, 25, 40]],
    ['rufe_2',      'JP', 1939,  9, 21, [105, 115, 150],  [35, 40, 55]],
    ['val_11',      'JP', 1939, 12, 24, [120, 135, 170],  [40, 45, 60]],
    ['zero_21',     'JP', 1940, 12, 24, [130, 150, 185],  [45, 50, 70]],
    ['betty_11',    'JP', 1940,  6, 30, [170, 185, 230],  [55, 60, 85]],
    ['emily_2',     'JP', 1942,  4, 33, [185, 180, 260],  [60, 60, 95]],
    ['seiran_m6a',  'JP', 1943,  6, 30, [145, 160, 200],  [45, 50, 75]],
    ['a7m_reppu',   'JP', 1944, 12, 30, [175, 195, 240],  [60, 65, 90]],
    ['b7a_ryusei',  'JP', 1944, 12, 30, [180, 200, 250],  [60, 65, 95]],
    ['c6n_saiun',   'JP', 1944,  6, 27, [135, 125, 185],  [45, 40, 70]],
    ['p1y_ginga',   'JP', 1944,  6, 33, [205, 220, 275],  [70, 75, 100]],
    ['kikka_jet',   'JP', 1945,  6, 36, [240, 250, 320],  [80, 85, 120]],
    ['j8m_shusui',  'JP', 1945,  6, 36, [230, 245, 310],  [75, 80, 115]],
    ['g8n_renzan',  'JP', 1946,  4, 42, [280, 300, 380],  [95, 100, 140]]
  ].map(([airKey, owner, minYear, lotSize, buildDays, [fuel, ammo, cement], [sf, sa, sc]]) => ({
    airKey, owner, minYear, lotSize, buildDays, cost: { fuel, ammo, cement }, scrapGain: { fuel: sf, ammo: sa, cement: sc }
  }));

  // 陸軍工廠生産カタログ（完了すると国家備蓄プールへ保管される）
  // [weaponKey, owner, minYear, lotSize, buildDays, reqTech, [fuel, ammo, cement], scrapGain[fuel, ammo, cement]]
  const GROUND_BUILD_CATALOG = [
    ['type92_hmg',       'JP', 1935, 12, 15, null,                    [45, 80, 70],    [15, 25, 25]],
    ['type91_10cm',      'JP', 1935,  6, 18, null,                    [65, 110, 95],   [20, 35, 35]],
    ['type89_iro',       'JP', 1935,  6, 21, null,                    [95, 105, 130],  [30, 35, 45]],
    ['bulldozer',        'JP', 1935,  4, 18, null,                    [85, 40, 120],   [25, 15, 45]],
    ['grader',           'JP', 1935,  4, 18, null,                    [80, 35, 115],   [25, 10, 40]],
    ['type96_25mm',      'JP', 1936, 10, 18, 'jp_25mm_aa_net',        [60, 110, 95],   [20, 35, 35]],
    ['type97_chiha',     'JP', 1937,  6, 24, 'jp_army_1937',          [125, 140, 175], [40, 45, 65]],
    ['type96_15cm',      'JP', 1937,  4, 24, 'jp_army_1937',          [95, 150, 135],  [30, 50, 50]],
    ['daihatsu_lc',      'JP', 1937,  6, 21, 'jp_arm_landing_1937',   [100, 60, 145],  [35, 20, 55]],
    ['type88_75mm_aa',   'JP', 1938,  6, 21, 'jp_arm_aa_1938',        [80, 130, 115],  [25, 45, 40]],
    ['jp_14cm_coastal',  'JP', 1938,  4, 24, 'jp_arm_landing_1937',   [90, 145, 140],  [30, 45, 50]],
    ['jp_127mm_aa',      'JP', 1940,  4, 27, 'jp_arm_aa_1940',        [110, 175, 165], [35, 55, 60]],
    ['jp_15cm_coastal',  'JP', 1943,  2, 30, 'jp_arm_fortress_1943',  [120, 190, 210], [40, 60, 75]],
    ['jp_20cm_coastal',  'JP', 1943,  2, 36, 'jp_arm_fortress_1943',  [150, 230, 260], [50, 75, 95]]
  ].map(([weaponKey, owner, minYear, lotSize, buildDays, reqTech, [fuel, ammo, cement], [sf, sa, sc]]) => ({
    weaponKey, owner, minYear, lotSize, buildDays, reqTech, cost: { fuel, ammo, cement }, scrapGain: { fuel: sf, ammo: sa, cement: sc }
  }));

  function createInitialStockpile(side = 'JP', eraYear = 1935) {
    if (side === 'JP') {
      return {
        aircraft: eraYear <= 1936
          ? { a2n_90: 24, d1a1_94: 18, b2m_89: 18, g2h_95: 9, alf_94: 8 }
          : { zero_21: 24, val_11: 18, kate_12: 18, betty_11: 12, jake_0: 8 },
        weapons: eraYear <= 1936
          ? { type92_hmg: 24, type91_10cm: 12, type89_iro: 12, daihatsu_lc: 12, bulldozer: 4 }
          : { type92_hmg: 30, type96_25mm: 20, type97_chiha: 12, daihatsu_lc: 16, bulldozer: 6 }
      };
    }
    return { aircraft: {}, weapons: {} };
  }

  function isCatalogEntryUnlocked(entry, factions, eraYear) {
    if (!entry) return false;
    if ((eraYear || 1935) < entry.minYear) return false;
    const treeApi = global.SolomonTechTree;
    if (!treeApi) return true;
    const fState = factions?.[entry.owner] || null;
    if (entry.classKey) {
      if (treeApi.isHullUnlocked && !treeApi.isHullUnlocked(fState, entry.owner, entry.classKey, eraYear)) return false;
      if (treeApi.isUnitUnlocked && !treeApi.isUnitUnlocked(fState, entry.owner, entry.classKey, eraYear)) return false;
    }
    if (entry.airKey) {
      if (treeApi.isAircraftUnlocked && !treeApi.isAircraftUnlocked(fState, entry.owner, entry.airKey, eraYear)) return false;
    }
    if (entry.reqTech) {
      if (fState && Array.isArray(fState.unlockedTechs)) return fState.unlockedTechs.includes(entry.reqTech);
    }
    return true;
  }

  function getAvailableBuildCatalog(strategicState, owner = 'JP') {
    const logi = global.SolomonLogistics;
    const eraYear = strategicState?.eraYear || 1935;
    const factions = strategicState?.factions || null;
    return SHIP_BUILD_CATALOG.filter((c) => {
      const sameOrAlly = c.owner === owner || Boolean(logi?.isAlliedFaction?.(c.owner, owner));
      return sameOrAlly && isCatalogEntryUnlocked(c, factions, eraYear);
    });
  }

  function getAvailableAircraftCatalog(strategicState, owner = 'JP') {
    const eraYear = strategicState?.eraYear || 1935;
    const factions = strategicState?.factions || null;
    return AIRCRAFT_BUILD_CATALOG.filter((c) => c.owner === owner && isCatalogEntryUnlocked(c, factions, eraYear));
  }

  function getAvailableGroundCatalog(strategicState, owner = 'JP') {
    const eraYear = strategicState?.eraYear || 1935;
    const factions = strategicState?.factions || null;
    return GROUND_BUILD_CATALOG.filter((c) => c.owner === owner && isCatalogEntryUnlocked(c, factions, eraYear));
  }

  // 歴史イベント定義（戦訓ポイント獲得条件に連動）
  const STRATEGIC_TIMELINE_EVENTS = [
    ['ev_1935_4th_fleet', 1935, 9, 15, '第四艦隊事件（三陸沖猛台風遭遇）', '演習中の第四艦隊が中心気圧918hPaの猛台風に遭遇し、吹雪型駆逐艦・最上型等に船体損傷が発生。艦体強度・復原性改善の貴重な戦訓を獲得。'],
    ['ev_1936_london', 1936, 1, 10, '第二次ロンドン海軍軍縮条約脱退・無条約時代突入', '主要海軍国の建艦制限が撤廃され、大型空母・新鋭戦艦・重雷装駆逐艦の建艦競争と近代化大改装が本格化。'],
    ['ev_1937_marco_polo', 1937, 7, 20, '盧溝橋事件・日中全面戦争勃発', '日本軍と中華民国・中共軍の全面衝突が開始。大陸沿岸封鎖、渡洋爆撃および敵前強襲上陸の実戦戦訓が蓄積される。'],
    ['ev_1939_nomonhan', 1939, 5, 18, 'ノモンハン事件（満蒙国境紛争）', 'ソ連機械化部隊との激しい砲兵・機甲・航空戦から、対戦車火力・重砲支援および地上航空協同の戦訓を獲得。'],
    ['ev_1939_ww2_eu', 1939, 9, 10, '第二次世界大戦（欧州戦線）勃発', '独英仏が交戦状態に突入。英東洋艦隊・豪州軍の戦時動員とUボート通商破壊が開始。'],
    ['ev_1940_tripartite', 1940, 9, 12, '日独伊三国同盟締結・北部仏印進駐', '日独伊の枢軸陣営が連携を強化。欧州からの技術供与および東南アジア資源地帯への圧力が高まる。'],
    ['ev_1941_pacific_war', 1941, 12, 25, '太平洋戦争開戦（真珠湾・マレー沖・比島進攻）', '日本軍と米・英・蘭・豪連合軍が全面開戦。南方の油田・航空基地を巡る大海戦時代へ突入。'],
    ['ev_1942_solomons', 1942, 8, 20, 'ソロモン諸島攻防戦（ガダルカナル・第二次ソロモン海戦）', '南東太平洋の制空権を巡り日米機動部隊と水雷戦隊が激突する消耗戦が展開。'],
    ['ev_1943_italy_armistice', 1943, 9, 15, 'イタリア休戦・連合軍の反攻本格化', '欧州戦線の転換に伴い、太平洋戦線でも米軍の新鋭空母機動部隊・VT信管・群狼作戦が猛威を振るう。'],
    ['ev_1944_marianas_leyte', 1944, 6, 20, '絶対国防圏攻防戦（マリアナ・レイテ沖海戦）', '日米最後の主力艦隊決戦。伊400型潜特型や新鋭防空火器が投入される総力戦段階。'],
    ['ev_1945_endgame', 1945, 5, 15, 'ドイツ降伏・本土決戦および終戦工作段階', '欧州戦線終結により連合軍の全戦力が太平洋へ集中。1948年までの最終戦略判定フェーズへ移行。']
  ].map(([id, year, month, doctrinePoints, title, desc]) => ({ id, year, month, doctrinePoints, title, desc }));

  function createStrategicBases(scenarioId = 'long_1935_01_01') {
    const logi = global.SolomonLogistics, rowMap = new Map(STRATEGIC_BASE_ROWS.map((r) => [r[0], r]));
    return STRATEGIC_BASE_ROWS.map(([id, rawName, rawShort, rawOwner, lat, lon, zoneId, tier, terrainSize, airType, rawAirLv, rawPortLv, isDockyard, [pf, pa, pfo, pw, pc], routeIds]) => {
      let name = rawName, short = rawShort, owner = rawOwner, airLv = rawAirLv, portLv = rawPortLv;
      if (scenarioId === 'long_1935_01_01') {
        if (id === 'shanghai') { owner = 'CN'; name = '上海（中華民国・国際都市）'; }
        else if (id === 'qingdao') owner = 'CN';
        else if (id === 'guadalcanal') { owner = 'NEUTRAL'; name = 'ガダルカナル島（未開発）'; short = 'ガダルカナル'; airLv = 0; portLv = 1; }
        else if (id === 'rabaul') { owner = 'AU'; name = 'ラバウル（豪州委任統治領）'; airLv = 1; portLv = 3; }
        else if (['kwajalein', 'saipan', 'iwo_jima', 'palau'].includes(id)) { airLv = Math.max(0, airLv - 2); portLv = Math.max(1, portLv - 1); }
      } else if (scenarioId === 'long_1941_12_07') {
        if (id === 'guadalcanal') { owner = 'NEUTRAL'; name = 'ガダルカナル・ツラギ（未設営）'; airLv = 0; portLv = 1; }
        else if (id === 'rabaul') { owner = 'AU'; name = 'ラバウル（豪州軍守備隊）'; airLv = 2; portLv = 3; }
      }

      const buildInitialGround = () => {
        if (owner === 'NEUTRAL') return [];
        const is1935 = scenarioId === 'long_1935_01_01';
        if (owner === 'JP') {
          if (is1935 && ['dalian', 'busan'].includes(id)) {
            return [{
              id: `${id}_garrison`, name: `${short}駐屯師団・戦車隊`, owner: 'JP', category: 'infantry', manpower: 3200, orgPct: 100,
              equipment: { type92_hmg: 16, type91_10cm: 12, type89_iro: 10, daihatsu_lc: 8 }
            }];
          }
          return [{
            id: `${id}_garrison`, name: `${short}守備・設営隊`, owner: 'JP', category: 'infantry', manpower: portLv >= 4 ? 2400 : 900, orgPct: 100,
            equipment: is1935 ? { type92_hmg: 10, type91_10cm: 4, daihatsu_lc: 6 } : { type92_hmg: 10, type96_25mm: 8, daihatsu_lc: 6 }
          }];
        }
        if (owner === 'CN') {
          return [{
            id: `${id}_garrison`, name: `国民革命軍 ${short}警備師団`, owner: 'CN', category: 'infantry', manpower: portLv >= 2 || tier === 1 ? 3600 : 2200, orgPct: 95,
            equipment: { cn_75mm_field: 10, cn_20mm_aa: 6 }
          }];
        }
        if (owner === 'CCP') {
          return [{
            id: `${id}_garrison`, name: `紅軍・八路軍 ${short}守備隊`, owner: 'CCP', category: 'infantry', manpower: 1800, orgPct: 95,
            equipment: { cn_75mm_field: 4 }
          }];
        }
        if (owner === 'MAN') {
          return [{
            id: `${id}_garrison`, name: `満州国軍 ${short}警備旅団`, owner: 'MAN', category: 'infantry', manpower: 1600, orgPct: 90,
            equipment: { type92_hmg: 6, type91_10cm: 4 }
          }];
        }
        return [{
          id: `${id}_garrison`, name: `${short}守備・警備隊`, owner, category: 'infantry', manpower: portLv >= 4 ? 1800 : 800, orgPct: 100,
          equipment: is1935 ? { us_5in51_coastal: 2 } : { us_90mm_aa: 8, bofors_40mm: 8, lvt_amtrac: 6 }
        }];
      };

      let initAirUnits;
      if (scenarioId === 'long_1935_01_01') {
        if (id === 'yokosuka') initAirUnits = { a2n_90: 18, d1a1_94: 12, h4h_91: 4 };
        else if (id === 'kure') initAirUnits = { a2n_90: 12, b2m_89: 12 };
        else if (id === 'sasebo') initAirUnits = { a2n_90: 12, g2h_95: 9, h4h_91: 4 };
        else if (id === 'takao_tw') initAirUnits = { a2n_90: 12, g2h_95: 12 };
        else if (id === 'dalian') initAirUnits = { a2n_90: 9, g2h_95: 6 };
        else if (id === 'nanjing') initAirUnits = { hawk_3: 18 };
        else if (id === 'shanghai') initAirUnits = { hawk_3: 15 };
        else if (id === 'wuhan') initAirUnits = { hawk_3: 12 };
        else if (id === 'pearl_harbor') initAirUnits = { pby_5: 6 };
        else if (id === 'singapore') initAirUnits = { pby_5: 4 };
      }

      const b = {
        id, name, short, owner, lat, lon, zoneId, tier: tier || 2, terrainSize: terrainSize || 'major_island',
        waterSource: terrainSize === 'atoll' ? 'none' : 'river', canLand: portLv > 0,
        fuel: pf * 12, ammo: pa * 12, food: pfo * 12, water: pw * 12, cement: pc * 10,
        airType, airbaseLv: airLv, maxAirType: airType, maxAirbaseLv: 5, portLv, isDockyard: Boolean(isDockyard),
        prodPerTurn: { fuel: pf, ammo: pa, food: pfo, water: pw, cement: pc }, runwayDamage: 0,
        airUnits: initAirUnits,
        groundUnits: buildInitialGround(),
        knownBy: { JP: true, US: true, CN: true },
        routes: (routeIds || []).map((toId) => { const d = rowMap.get(toId); return { to: toId, waypoints: [], nm: (d && logi?.calcNauticalMiles) ? Math.round(logi.calcNauticalMiles(lat, lon, d[4], d[5])) : 600 }; }),
        landRoutes: []
      };
      if (logi?.getBaseMaxStock) b.maxStock = logi.getBaseMaxStock(b);
      logi?.ensureBaseIntel?.(b);
      return b;
    });
  }

  function createScenarioInitialFleets(scenarioId, stratBases) {
    const logi = global.SolomonLogistics, shipApi = global.SolomonShips, airApi = global.SolomonAircraft;
    if (!logi || !shipApi) return [];

    const mkShip = (name, classKey, airUnits = null) => {
      const sh = shipApi.ensureShipState({ name, classKey, mods: [], airUnits: airUnits ? { ...airUnits } : undefined });
      if (!airUnits) airApi?.initShipAirUnits?.(sh);
      return sh;
    };

    const mkFleet = (id, name, short, owner, type, formation, baseId, fuel, ships) => {
      const anchor = stratBases.find((b) => b.id === baseId) || stratBases[0];
      const f = {
        id, name, short, owner, type, formation, lat: anchor.lat, lon: anchor.lon,
        strategicZoneId: anchor.zoneId || 'zone_home_islands', dockedBaseId: (anchor.portLv || 0) > 0 ? anchor.id : null,
        speedMode: 'cruise', radioSilence: true, fuel, maxFuel: fuel, ammoPct: 100, waterPct: 100,
        baseFuelPerHour: Math.max(4, ships.length * 2), ecoFuelMultiplier: 0.55, maxFuelMultiplier: 1.8, ships, waypoints: [], collisionIsland: null
      };
      logi.ensureFleetIntel(f);
      return f;
    };

    if (scenarioId === 'long_1935_01_01') {
      return [
        mkFleet('jp_1935_1st_fleet', '連合艦隊第一艦隊（主力戦艦・一航戦）', '第一艦隊', 'JP', 'BB', 'line_ahead', 'kure', 3600, [
          mkShip('扶桑', 'fuso_bb', { alf_94: 2 }),
          mkShip('伊勢', 'ise_bb', { alf_94: 2 }),
          mkShip('金剛', 'kongo_1935_bb', { alf_94: 2 }),
          mkShip('比叡', 'kongo_1935_bb', { alf_94: 2 }),
          mkShip('赤城', 'akagi_3deck_cv', { a2n_90: 18, d1a1_94: 18, b2m_89: 24 }),
          mkShip('鳳翔', 'hosho_cv', { a2n_90: 9, b2m_89: 9 }),
          mkShip('吹雪', 'fubuki_dd'), mkShip('白雪', 'fubuki_dd'), mkShip('初雪', 'fubuki_dd'), mkShip('叢雲', 'fubuki_dd')
        ]),
        mkFleet('jp_1935_2nd_fleet', '第二艦隊（二航戦・条約型巡洋艦隊）', '第二艦隊', 'JP', 'CV', 'double_column', 'yokosuka', 2900, [
          mkShip('加賀', 'kaga_3deck_cv', { a2n_90: 18, d1a1_94: 18, b2m_89: 24 }),
          mkShip('龍驤', 'ryujo_cv', { a2n_90: 18, b2m_89: 12 }),
          mkShip('妙高', 'myoko_ca', { alf_94: 2 }),
          mkShip('高雄', 'takao_ca', { alf_94: 2 }),
          mkShip('最上', 'mogami_cl', { alf_94: 2 }),
          mkShip('三隈', 'mogami_cl', { alf_94: 2 }),
          mkShip('初春', 'hatsuharu_dd'), mkShip('子日', 'hatsuharu_dd')
        ]),
        mkFleet('jp_1935_3rd_fleet', '第三艦隊（支那方面・佐世保警備隊）', '第三艦隊', 'JP', 'CL', 'double_column', 'sasebo', 2100, [
          mkShip('球磨', 'kuma_cl', { alf_94: 1 }),
          mkShip('多摩', 'kuma_cl', { alf_94: 1 }),
          mkShip('夕張', 'yubari_cl'),
          mkShip('天龍', 'tenryu_cl'),
          mkShip('睦月', 'mutsuki_dd'), mkShip('如月', 'mutsuki_dd')
        ]),
        mkFleet('jp_1935_sub_ron', '第一潜水戦隊（海大型潜水艦隊）', '第一潜戦', 'JP', 'SS', 'double_column', 'kure', 1200, [
          mkShip('伊53', 'kaidai_ss')
        ]),
        mkFleet('jp_1935_south_seas', '第四艦隊（南洋警備・輸送船団）', '南洋警備隊', 'JP', 'TP', 'double_column', 'truk', 1800, [
          mkShip('神通', 'sendai_cl', { alf_94: 1 }),
          mkShip('神風', 'kamikaze_dd'),
          mkShip('特設輸送船1号', 'tp_transport'),
          mkShip('特設輸送船2号', 'tp_transport')
        ]),
        mkFleet('cn_1935_1st_fleet', '中華民国海軍第一艦隊（上海・呉淞駐留）', '民国第一艦隊', 'CN', 'CL', 'double_column', 'shanghai', 1400, [
          mkShip('寧海', 'yubari_cl'),
          mkShip('平海', 'yubari_cl'),
          mkShip('海容', 'tenryu_cl'),
          mkShip('逸仙', 'pb_patrol')
        ]),
        mkFleet('cn_1935_2nd_fleet', '中華民国海軍第二艦隊（長江・南京警備）', '民国第二艦隊', 'CN', 'CL', 'double_column', 'nanjing', 1200, [
          mkShip('応瑞', 'tenryu_cl'),
          mkShip('肇和', 'tenryu_cl'),
          mkShip('永健', 'pb_patrol')
        ]),
        mkFleet('cn_1935_north_sqn', '中華民国第三艦隊（青島・膠州湾警備）', '民国第三艦隊', 'CN', 'CL', 'double_column', 'qingdao', 1100, [
          mkShip('海圻', 'kuma_cl'),
          mkShip('海琛', 'tenryu_cl')
        ]),
        mkFleet('us_1935_pacific', '米合衆国艦隊（真珠湾・西岸警備隊）', '米太平洋警備', 'US', 'CV', 'double_column', 'pearl_harbor', 3200, [
          mkShip('レキシントン', 'lexington_cv', { f4f_4: 12, sbd_3: 12 }),
          mkShip('ペンサコーラ', 'pensacola_ca'),
          mkShip('ファラガット', 'farragut_dd')
        ]),
        mkFleet('us_1935_asiatic', '米アジア艦隊（マニラ警備隊）', '米アジア警備', 'US', 'CA', 'double_column', 'manila', 1600, [
          mkShip('ヒューストン', 'neworleans_ca'),
          mkShip('S-38', 's_boat_ss')
        ]),
        mkFleet('uk_1935_china_station', '英支那艦隊（シンガポール警備隊）', '英極東警備', 'UK', 'CA', 'double_column', 'singapore', 1800, [
          mkShip('ケント', 'neworleans_ca'),
          mkShip('テネドス', 'farragut_dd')
        ])
      ];
    }

    return [
      mkFleet('jp_1941_kido_butai', '第一航空艦隊（ハワイ作戦機動部隊）', '第一航空艦隊', 'JP', 'CV', 'ring', 'kwajalein', 3600, [
        mkShip('翔鶴', 'shokaku_cv'), mkShip('瑞鶴', 'shokaku_cv'), mkShip('比叡', 'kongo_bb'), mkShip('霧島', 'kongo_bb'),
        mkShip('利根', 'tone_ca'), mkShip('筑摩', 'tone_ca'), mkShip('秋雲', 'kagero_dd'), mkShip('陽炎', 'kagero_dd')
      ]),
      mkFleet('jp_1941_malaya_force', '南遣艦隊・マレー攻略部隊', '馬来部隊', 'JP', 'BB', 'line_ahead', 'takao_tw', 3200, [
        mkShip('金剛', 'kongo_bb'), mkShip('榛名', 'kongo_bb'), mkShip('鳥海', 'takao_early_ca'), mkShip('最上', 'mogami_ca'),
        mkShip('川内', 'sendai_cl'), mkShip('吹雪', 'asashio_dd'), mkShip('白雪', 'asashio_dd')
      ])
    ];
  }

  function createStrategicScenarioState(scenarioId = 'long_1935_01_01', playerSide = 'JP') {
    const logi = global.SolomonLogistics;
    const sc = STRATEGIC_SCENARIOS.find((s) => s.id === scenarioId && !s.disabled) || STRATEGIC_SCENARIOS[0];
    const startTurn = dateToStrategicTurn(sc.startYear, sc.startMonth, sc.startDay, 3);
    const stratBases = createStrategicBases(sc.id), factions = {};
    (logi?.ALL_FACTIONS || ['JP', 'US']).forEach((code) => {
      factions[code] = { techBonuses: {}, doctrine: { formationBonuses: {} } };
      logi?.ensureFactionProgression?.(factions[code], code, sc.startYear);
    });

    return {
      mode: 'strategic', scenarioId: sc.id, scenarioTitle: sc.title, eraYear: sc.startYear, eraMonth: sc.startMonth, playerSide,
      strategicTurnDays: 3, currentTurn: startTurn, bases: stratBases, fleets: createScenarioInitialFleets(sc.id, stratBases), factions,
      stockpile: createInitialStockpile(playerSide, sc.startYear),
      factoryQueue: [],
      intelCatalog: logi?.createDefaultIntelCatalog ? logi.createDefaultIntelCatalog() : {}, buildQueue: [], pendingEncounters: [],
      triggeredEventIds: STRATEGIC_TIMELINE_EVENTS.filter((ev) => sc.startYear > ev.year || (sc.startYear === ev.year && sc.startMonth >= ev.month)).map((ev) => ev.id)
    };
  }

  global.SolomonStrategicWorld = {
    STRATEGIC_TIME_CONFIG, dateToStrategicTurn, getStrategicDateInfo, STRATEGIC_SCENARIOS, STRATEGIC_FACTION_PROFILES,
    STRATEGIC_BASE_ROWS, JP_HOMELAND_BASE_IDS, isHomelandBase,
    STRATEGIC_SEA_ZONES, SHIP_BUILD_CATALOG, AIRCRAFT_BUILD_CATALOG, GROUND_BUILD_CATALOG,
    createInitialStockpile, isCatalogEntryUnlocked, getAvailableBuildCatalog, getAvailableAircraftCatalog, getAvailableGroundCatalog,
    STRATEGIC_TIMELINE_EVENTS, createStrategicBases, createStrategicScenarioState
  };
})(window);