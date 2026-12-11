(function(global) {
  const STRATEGIC_TIME_CONFIG = { startYear: 1935, startMonth: 1, startDay: 1, endYear: 1948, daysPerTurn: 3 };
  const BASE_MS = Date.UTC(1935, 0, 1);

  const dateToStrategicTurn = (year, month, day, daysPerTurn = 3) =>
    Math.floor(Math.max(0, Math.floor((Date.UTC(year, month - 1, day) - BASE_MS) / 86400000)) / daysPerTurn) + 1;

  function getStrategicDateInfo(turn = 1, daysPerTurn = 3) {
    const safeTurn = Math.max(1, Math.floor(turn || 1));
    const cur = new Date(BASE_MS + (safeTurn - 1) * daysPerTurn * 86400000);
    const year = cur.getUTCFullYear(), month = cur.getUTCMonth() + 1, day = cur.getUTCDate();
    return {
      turn: safeTurn, daysPerTurn, year, month, day,
      dateText: `${year}年${month}月${day}日`,
      shortDate: `${year}/${String(month).padStart(2, '0')}/${String(day).padStart(2, '0')}`
    };
  }

  // === 12物資カテゴリー＆マスタ定義 ===
  const RESOURCE_CATEGORIES = [
    { key: 'fuel', label: '燃料・石油', keys: ['crudeOil', 'heavyOil', 'diesel', 'avgas'] },
    { key: 'industry', label: '鉱物・工業資材', keys: ['ironOre', 'iron', 'bauxite', 'aluminum', 'cement'] },
    { key: 'logistics', label: '兵站・作戦物資', keys: ['ammo', 'food', 'water'] }
  ];

  const RESOURCE_TYPES = [
    { key: 'crudeOil',  label: '原油',         short: '原油',   cat: 'fuel',      refined: false, icon: '🛢' },
    { key: 'heavyOil',  label: '重油',         short: '重油',   cat: 'fuel',      refined: true,  icon: '⬛' },
    { key: 'diesel',    label: '軽油',         short: '軽油',   cat: 'fuel',      refined: true,  icon: '🟫' },
    { key: 'avgas',     label: '航空機燃料',   short: '航燃',   cat: 'fuel',      refined: true,  icon: '⛽' },
    { key: 'ironOre',   label: '鉄鉱石',       short: '鉄鉱',   cat: 'industry',  refined: false, icon: '🪨' },
    { key: 'iron',      label: '鉄（鋼材）',   short: '鉄鋼',   cat: 'industry',  refined: true,  icon: '⚙' },
    { key: 'bauxite',   label: 'ボーキサイト', short: 'ボ鉱',   cat: 'industry',  refined: false, icon: '🧱' },
    { key: 'aluminum',  label: 'アルミニウム', short: 'アルミ', cat: 'industry',  refined: true,  icon: '🛡' },
    { key: 'cement',    label: 'セメント',     short: 'セメ',   cat: 'industry',  refined: false, icon: '🏗' },
    { key: 'ammo',      label: '弾薬',         short: '弾薬',   cat: 'logistics', refined: true,  icon: '▲' },
    { key: 'food',      label: '糧食',         short: '糧食',   cat: 'logistics', refined: false, icon: '●' },
    { key: 'water',     label: '真水',         short: '真水',   cat: 'logistics', refined: false, icon: '◆' }
  ];

  const RESOURCE_KEY_SET = new Set(RESOURCE_TYPES.map((r) => r.key));

  // === 産業施設マスタ＆精製・加工レシピ ===
  const INDUSTRIAL_FACILITY_TYPES = {
    oilField:        { key: 'oilField',        label: '油田・採油施設',       short: '油田',   desc: '毎ターン原油を採掘する（一部良質油田は重油も直接産出）。' },
    refinery:        { key: 'refinery',        label: '精油所',               short: '精油',   desc: '原油を精製し、重油・軽油・航空機燃料を生成する。' },
    syntheticFuel:   { key: 'syntheticFuel',   label: '人造石油・炭鉱施設',   short: '人造油', desc: '石炭液化により原油なしで重油・軽油・航空機燃料を直接合成する。' },
    ironMine:        { key: 'ironMine',        label: '鉄鉱山',               short: '鉄鉱山', desc: '毎ターン鉄鉱石を採掘する。' },
    steelWorks:      { key: 'steelWorks',      label: '製鉄所（高炉）',       short: '製鉄所', desc: '鉄鉱石を製錬し、艦船・兵器・弾薬の原料となる鉄（鋼材）を生産する。' },
    bauxiteMine:     { key: 'bauxiteMine',     label: 'ボーキサイト鉱山',     short: 'ボ鉱山', desc: '毎ターン航空機用アルミニウムの原料となるボーキサイトを採掘する。' },
    aluminumSmelter: { key: 'aluminumSmelter', label: 'アルミ精錬所',         short: 'アルミ', desc: 'ボーキサイトを電解精錬し、航空機生産に不可欠なアルミニウムを生産する。' },
    ammoFactory:     { key: 'ammoFactory',     label: '弾薬工場（火薬廠）',   short: '弾薬廠', desc: '鉄（鋼材）を加工し、艦隊・航空隊・陸戦部隊が消費する弾薬を製造する。' },
    cementPlant:     { key: 'cementPlant',     label: 'セメント工場',         short: 'セメ廠', desc: '港湾・飛行場・要塞・産業施設の建設および空襲被害復旧用セメントを生産する。' },
    militaryFactory: { key: 'militaryFactory', label: '軍需工場（航空・兵器）', short: '軍需廠', desc: '航空機・戦車・火砲・艦載兵装の生産ライン稼働枠と生産速度を決定する。' },
    civilianFactory: { key: 'civilianFactory', label: '民需工場',             short: '民需廠', desc: '拠点インフラ建設・空襲被害復旧および戦時軍需転換の母体となる工業基盤。' }
  };

  const REFINING_RECIPES = {
    refinery: {
      facilityKey: 'refinery',
      inputKey: 'crudeOil',
      inputPerLv: 90,
      outputsPerLv: { heavyOil: 48, diesel: 24, avgas: 18 }
    },
    syntheticFuel: {
      facilityKey: 'syntheticFuel',
      inputKey: null,
      inputPerLv: 0,
      outputsPerLv: { heavyOil: 22, diesel: 14, avgas: 10 }
    },
    steelWorks: {
      facilityKey: 'steelWorks',
      inputKey: 'ironOre',
      inputPerLv: 100,
      outputsPerLv: { iron: 72 }
    },
    aluminumSmelter: {
      facilityKey: 'aluminumSmelter',
      inputKey: 'bauxite',
      inputPerLv: 80,
      outputsPerLv: { aluminum: 52 }
    },
    ammoFactory: {
      facilityKey: 'ammoFactory',
      inputKey: 'iron',
      inputPerLv: 55,
      outputsPerLv: { ammo: 95 }
    },
    cementPlant: {
      facilityKey: 'cementPlant',
      inputKey: null,
      inputPerLv: 0,
      outputsPerLv: { cement: 75 }
    }
  };

  const STRATEGIC_SCENARIOS = [
    { id: 'long_1935_01_01', kind: 'long', disabled: false, badge: 'ロングシナリオ（1935〜1948）', title: '1935年1月1日 — 無条約時代前夜・軍備拡張', startYear: 1935, startMonth: 1, startDay: 1, playableFactions: ['JP'], plannedFactions: ['US'], summary: 'ワシントン・ロンドン軍縮条約の失効を目前に控えた1935年元日から開始。日本本土・朝鮮・満州の重工業と12物資の資源精製網を運用し、艦艇建造・改装・技術開発・演練を進めます。' },
    { id: 'long_1941_12_07', kind: 'long', disabled: true, badge: 'ロングシナリオ（今後対応予定）', title: '1941年12月7日 — 太平洋戦争開戦（準備中）', startYear: 1941, startMonth: 12, startDay: 7, playableFactions: ['JP'], plannedFactions: ['US'], summary: '日米英蘭開戦前夜から開始するシナリオです（1935年キャンペーンの基盤整備完了後に開放予定）。' },
    { id: 'short_1942_08_24', kind: 'short', disabled: false, badge: 'ショートシナリオ（全72ターン・1ターン=1時間）', title: '1942年8月24日 — 第二次ソロモン海戦', startYear: 1942, startMonth: 8, startDay: 24, playableFactions: ['JP'], plannedFactions: ['US'], summary: 'ガダルカナル島ヘンダーソン飛行場奪回を巡る72時間の戦術海戦シナリオ。戦略パートを介さず、ソロモン諸島戦術戦闘マップで直接艦隊・航空隊を指揮します。' }
  ];

  const mkFp = (code, name, short, alliance, activeFromYear, baseIndustry, dockyardSlots, researchSlots, [fuel, ammo, food, water, cement], note, extra = {}) => ({
    code, name, short, alliance, activeFromYear, baseIndustry, dockyardSlots, researchSlots,
    initialStock: {
      crudeOil: Math.round(fuel * 0.5), heavyOil: Math.round(fuel * 0.55), diesel: Math.round(fuel * 0.25), avgas: Math.round(fuel * 0.2),
      ironOre: Math.round(cement * 0.7), iron: Math.round(cement * 0.6), bauxite: Math.round(cement * 0.35), aluminum: Math.round(cement * 0.25), cement,
      ammo, food, water, fuel
    },
    note, ...extra
  });

  const STRATEGIC_FACTION_PROFILES = {
    JP:  mkFp('JP',  '大日本帝国', '日本軍', 'AXIS', 1935, 110, 6, 2, [18000, 14000, 15000, 12000, 9000], '精強な機動部隊・夜戦水雷戦隊を擁するが、原油・鉄鉱石・ボーキサイトの海上輸送と精製能力に制約がある。', { warWithAlliesYear: 1941, warWithChinaYear: 1937 }),
    US:  mkFp('US',  'アメリカ合衆国', '米軍', 'ALLIES', 1935, 260, 12, 3, [45000, 35000, 38000, 30000, 25000], '圧倒的な造船能力と資源自給・工業生産力を背景に、大戦中盤以降に物量と新技術で反攻する。', { warWithAxisYear: 1941 }),
    UK:  mkFp('UK',  '大英帝国（東洋艦隊）', '英軍', 'ALLIES', 1935, 135, 5, 2, [20000, 16000, 18000, 15000, 11000], 'シンガポール・セイロンを拠点にインド洋・南シナ海防衛を担う伝統の海軍国。', { warWithGermanyYear: 1939, warWithJapanYear: 1941 }),
    NL:  mkFp('NL',  'オランダ領東インド軍', '蘭軍', 'ALLIES', 1935, 35, 2, 1, [16000, 5000, 7000, 6000, 3500], 'パレンバン・バリクパパンの豊富な油田とジャワ島のABDA艦隊を擁する。', { warWithGermanyYear: 1940, warWithJapanYear: 1941 }),
    AU:  mkFp('AU',  'オーストラリア連邦軍', '豪軍', 'ALLIES', 1935, 55, 3, 1, [11000, 9000, 14000, 10000, 6500], 'ポートモレスビー・ソロモン方面の防衛と米軍反攻の前進基地を支える。', { warWithGermanyYear: 1939, warWithJapanYear: 1941 }),
    IT:  mkFp('IT',  'イタリア王国海軍', 'イタリア軍', 'AXIS', 1935, 75, 4, 1, [9500, 10000, 11000, 9000, 7000], '遠征技術供与および特務艦隊派遣により枢軸陣営を支援（欧州方面はオフマップ）。', { warWithAlliesYear: 1940, armisticeYear: 1943 }),
    DE:  mkFp('DE',  'ドイツ国防軍海軍', '独軍', 'AXIS', 1935, 150, 5, 2, [11000, 15000, 14000, 12000, 10000], 'インド洋派遣Uボート群（モンスーン戦隊）と技術供与で枢軸を支援。', { warWithAlliesYear: 1939, surrenderYear: 1945 }),
    CN:  mkFp('CN',  '中華民国国民革命軍', '中華民国軍', 'ALLIES', 1935, 45, 1, 1, [4000, 7500, 12000, 10000, 4000], '広大な大陸戦線で日本軍の陸戦兵力を牽制し、連合軍の支援ルートを維持する。', { warWithJapanYear: 1937 }),
    CCP: mkFp('CCP', '中国共産党軍（八路軍・新四軍）', '中共軍', 'ALLIES', 1935, 25, 0, 1, [2500, 5500, 9500, 9000, 2500], '華北・華中の後方地域で遊撃戦を展開し、日本軍の補給線を攪乱する。', { warWithJapanYear: 1937 }),
    MAN: mkFp('MAN', '満州国軍', '満州国軍', 'AXIS', 1935, 40, 1, 1, [6000, 6000, 11000, 9000, 5500], '鞍山製鉄・撫順炭鉱人造石油・奉天造兵廠など満州の重工業で日満経済ブロックを支える。', { warWithAlliesYear: 1941 }),
    TH:  mkFp('TH',  'タイ王国軍', 'タイ軍', 'AXIS', 1935, 28, 1, 1, [5000, 4500, 10000, 8000, 3500], '東南アジアの要衝バンコク・クラ地峡を押さえ、ビルマ・マレー方面の兵站を担う。', { warWithAlliesYear: 1942 })
  };

  // [id, name, short, owner, lat, lon, zoneId, tier, terrainSize, airType, airLv, portLv, isDockyard, prodArr[fuel, ammo, food, water, cement], routes, industryObj]
  const STRATEGIC_BASE_ROWS = [
    // === 日本本土（京浜・中京・阪神・呉・北九州・佐世保・舞鶴・新潟・釜石・大湊・室蘭・宇部・沖縄・小笠原） ===
    ['tokyo', '京浜工業地帯・東京横浜港', '京浜', 'JP', 35.62, 139.78, 'zone_home_islands', 1, 'major_island', 'airfield', 5, 5, true, [220, 280, 260, 260, 280], ['yokosuka', 'nagoya', 'kamaishi'],
      { refinery: 2, steelWorks: 2, aluminumSmelter: 1, ammoFactory: 3, cementPlant: 2, militaryFactory: 4, civilianFactory: 4 }],
    ['yokosuka', '横須賀軍港・東京湾要塞', '横須賀', 'JP', 35.28, 139.67, 'zone_home_islands', 1, 'major_island', 'airfield', 5, 5, true, [180, 260, 220, 240, 220], ['tokyo', 'kure', 'ominato', 'chichijima', 'saipan', 'truk'],
      { refinery: 1, ammoFactory: 2, militaryFactory: 2, civilianFactory: 1 }],
    ['nagoya', '中京工業地帯・名古屋港', '中京', 'JP', 35.08, 136.88, 'zone_home_islands', 2, 'major_island', 'airfield', 4, 4, false, [150, 220, 220, 220, 210], ['tokyo', 'osaka'],
      { refinery: 1, aluminumSmelter: 2, ammoFactory: 2, cementPlant: 1, militaryFactory: 4, civilianFactory: 3 }],
    ['osaka', '阪神工業地帯・大阪神戸港', '阪神', 'JP', 34.67, 135.25, 'zone_home_islands', 1, 'major_island', 'airfield', 4, 5, true, [190, 250, 230, 240, 250], ['nagoya', 'kure', 'maizuru'],
      { refinery: 2, steelWorks: 2, aluminumSmelter: 1, ammoFactory: 2, cementPlant: 2, militaryFactory: 3, civilianFactory: 4 }],
    ['kure', '呉軍港・瀬戸内工廠', '呉', 'JP', 34.22, 132.52, 'zone_home_islands', 1, 'major_island', 'airfield', 4, 5, true, [160, 280, 210, 220, 230], ['osaka', 'yokosuka', 'ube', 'sasebo', 'maizuru', 'shanghai'],
      { refinery: 1, steelWorks: 1, ammoFactory: 3, militaryFactory: 3, civilianFactory: 2 }],
    ['ube', '宇部・徳山燃料廠（周防灘）', '宇部', 'JP', 33.95, 131.25, 'zone_home_islands', 3, 'major_island', 'airfield', 2, 3, false, [180, 120, 160, 180, 220], ['kure', 'kitakyushu'],
      { refinery: 2, syntheticFuel: 2, cementPlant: 3, civilianFactory: 1 }],
    ['kitakyushu', '北九州工業地帯・八幡製鉄所', '北九州', 'JP', 33.88, 130.82, 'zone_home_islands', 2, 'major_island', 'airfield', 3, 4, true, [170, 240, 210, 210, 240], ['ube', 'sasebo', 'busan'],
      { syntheticFuel: 1, steelWorks: 4, aluminumSmelter: 1, ammoFactory: 2, cementPlant: 2, militaryFactory: 3, civilianFactory: 3 }],
    ['sasebo', '佐世保軍港・長崎造船所', '佐世保', 'JP', 33.16, 129.72, 'zone_east_china_sea', 1, 'major_island', 'airfield', 4, 4, true, [130, 190, 180, 190, 170], ['kitakyushu', 'kure', 'busan', 'shanghai', 'naha', 'takao_tw'],
      { steelWorks: 1, ammoFactory: 2, militaryFactory: 2, civilianFactory: 2 }],
    ['maizuru', '舞鶴軍港・日本海要港', '舞鶴', 'JP', 35.52, 135.33, 'zone_sea_of_japan', 2, 'major_island', 'airfield', 3, 4, true, [110, 150, 160, 170, 150], ['osaka', 'kure', 'niigata', 'ominato', 'busan', 'seishin'],
      { ammoFactory: 1, militaryFactory: 1, civilianFactory: 1 }],
    ['niigata', '新潟港・秋田八橋油田地帯', '新潟', 'JP', 37.92, 139.04, 'zone_sea_of_japan', 3, 'major_island', 'airfield', 2, 3, false, [160, 100, 220, 210, 130], ['maizuru', 'ominato'],
      { oilField: 2, refinery: 2, aluminumSmelter: 1, civilianFactory: 1 }],
    ['kamaishi', '釜石製鉄所・三陸要港', '釜石', 'JP', 39.27, 141.88, 'zone_home_islands', 3, 'major_island', 'seaplane', 2, 3, false, [95, 130, 140, 160, 150], ['tokyo', 'ominato'],
      { ironMine: 2, steelWorks: 2, cementPlant: 1, civilianFactory: 1 }],
    ['ominato', '大湊要港・津軽防備隊', '大湊', 'JP', 41.24, 141.12, 'zone_kurils', 2, 'major_island', 'airfield', 3, 3, false, [95, 120, 140, 150, 110], ['yokosuka', 'kamaishi', 'niigata', 'maizuru', 'muroran', 'paramushiro'],
      { ammoFactory: 1, civilianFactory: 1 }],
    ['muroran', '室蘭製鉄所・夕張炭鉱（北海道）', '室蘭', 'JP', 42.32, 140.98, 'zone_kurils', 2, 'major_island', 'airfield', 2, 4, false, [150, 160, 210, 200, 180], ['ominato', 'paramushiro'],
      { syntheticFuel: 2, ironMine: 1, steelWorks: 3, ammoFactory: 1, cementPlant: 1, militaryFactory: 1, civilianFactory: 1 }],
    ['paramushiro', '幌筵島・千島前進基地', '幌筵', 'JP', 50.35, 155.90, 'zone_kurils', 3, 'medium_island', 'airfield', 2, 2, false, [50, 65, 60, 80, 50], ['ominato', 'muroran', 'attu'], {}],
    ['naha', '那覇・中城湾泊地（沖縄）', '那覇', 'JP', 26.21, 127.68, 'zone_east_china_sea', 2, 'medium_island', 'airfield', 3, 3, false, [80, 95, 110, 110, 85], ['sasebo', 'shanghai', 'takao_tw', 'chichijima'], {}],
    ['chichijima', '父島・小笠原要塞', '父島', 'JP', 27.09, 142.19, 'zone_marianas', 3, 'small_island', 'seaplane', 2, 2, false, [55, 70, 65, 75, 55], ['yokosuka', 'naha', 'saipan'], {}],
    ['iwo_jima', '硫黄島航空基地', '硫黄島', 'JP', 24.78, 141.32, 'zone_marianas', 3, 'small_island', 'airfield', 1, 1, false, [40, 55, 45, 40, 45], ['chichijima', 'saipan'], {}],

    // === 朝鮮半島（釜山・京城/仁川・平壌・興南・清津/茂山） ===
    ['busan', '釜山・鎮海要港（朝鮮南端）', '釜山', 'JP', 35.10, 129.04, 'zone_sea_of_japan', 1, 'major_island', 'airfield', 3, 4, false, [115, 145, 220, 180, 140], ['kitakyushu', 'sasebo', 'maizuru', 'keijo', 'dalian'],
      { civilianFactory: 2, cementPlant: 1 }],
    ['keijo', '京城・仁川港（朝鮮中枢）', '京城', 'JP', 37.52, 126.85, 'zone_yellow_sea', 2, 'major_island', 'airfield', 3, 3, false, [110, 150, 240, 200, 160], ['busan', 'pyongyang', 'konan', 'dalian'],
      { ammoFactory: 1, militaryFactory: 2, civilianFactory: 2, cementPlant: 1 }],
    ['pyongyang', '平壌・鎮南浦（大同江工業圏）', '平壌', 'JP', 38.95, 125.62, 'zone_yellow_sea', 2, 'major_island', 'airfield', 3, 3, false, [120, 170, 210, 190, 170], ['keijo', 'dalian', 'anzan'],
      { syntheticFuel: 1, steelWorks: 1, aluminumSmelter: 1, ammoFactory: 2, militaryFactory: 2, civilianFactory: 1 }],
    ['konan', '興南・咸興（朝鮮窒素・軽金属）', '興南', 'JP', 39.84, 127.54, 'zone_sea_of_japan', 2, 'major_island', 'airfield', 2, 3, false, [140, 160, 170, 190, 160], ['keijo', 'seishin'],
      { syntheticFuel: 2, aluminumSmelter: 3, ammoFactory: 1, civilianFactory: 1 }],
    ['seishin', '清津港・茂山鉄山（北鮮重工業）', '清津', 'JP', 41.79, 129.78, 'zone_sea_of_japan', 2, 'major_island', 'airfield', 2, 4, false, [130, 150, 160, 180, 150], ['konan', 'maizuru'],
      { ironMine: 3, steelWorks: 2, syntheticFuel: 1, civilianFactory: 1 }],

    // === 満州国（大連・鞍山・奉天・撫順・新京・ハルビン・牡丹江・チチハル） ===
    ['dalian', '大連・旅順要港（関東州）', '大連', 'MAN', 38.92, 121.63, 'zone_yellow_sea', 1, 'major_island', 'airfield', 3, 4, true, [140, 190, 240, 180, 210], ['busan', 'keijo', 'pyongyang', 'qingdao'],
      { refinery: 1, steelWorks: 1, ammoFactory: 1, cementPlant: 2, militaryFactory: 2, civilianFactory: 3 }],
    ['anzan', '鞍山（昭和製鋼所・鞍山鉄山）', '鞍山', 'MAN', 41.11, 122.99, 'zone_manchuria', 2, 'major_island', 'airfield', 1, 0, false, [140, 180, 190, 170, 180], [],
      { ironMine: 4, steelWorks: 4, cementPlant: 1, civilianFactory: 1 }],
    ['mukden', '奉天（奉天陸軍造兵廠・満州重工業）', '奉天', 'MAN', 41.80, 123.43, 'zone_manchuria', 2, 'major_island', 'airfield', 3, 0, false, [150, 230, 240, 190, 200], [],
      { steelWorks: 1, aluminumSmelter: 1, ammoFactory: 3, militaryFactory: 4, civilianFactory: 2 }],
    ['fushun', '撫順（撫順炭鉱・人造石油工場）', '撫順', 'MAN', 41.88, 123.92, 'zone_manchuria', 3, 'major_island', 'emergency', 1, 0, false, [220, 110, 160, 160, 150], [],
      { syntheticFuel: 4, aluminumSmelter: 1, cementPlant: 1 }],
    ['hsinking', '新京（満州国首都・中枢行政）', '新京', 'MAN', 43.88, 125.32, 'zone_manchuria', 1, 'major_island', 'airfield', 3, 0, false, [130, 160, 260, 190, 210], [],
      { ammoFactory: 1, militaryFactory: 2, civilianFactory: 3, cementPlant: 1 }],
    ['harbin', 'ハルビン（北満鉄道ハブ・穀倉）', 'ハルビン', 'MAN', 45.75, 126.65, 'zone_manchuria', 2, 'major_island', 'airfield', 3, 0, false, [110, 130, 300, 210, 160], [],
      { militaryFactory: 1, civilianFactory: 2 }],
    ['botanko', '牡丹江（東満国境要塞・林産）', '牡丹江', 'MAN', 44.58, 129.60, 'zone_manchuria', 3, 'major_island', 'airfield', 2, 0, false, [85, 115, 180, 170, 130], [],
      { civilianFactory: 1 }],
    ['tsitsihar', 'チチハル（西満戦略拠点）', 'チチハル', 'MAN', 47.35, 123.92, 'zone_manchuria', 3, 'major_island', 'airfield', 2, 0, false, [80, 100, 190, 160, 110], [],
      { civilianFactory: 1 }],

    // === 中国大陸・台湾 ===
    ['qingdao', '青島・膠州湾泊地', '青島', 'CN', 36.07, 120.38, 'zone_yellow_sea', 2, 'major_island', 'airfield', 2, 3, false, [75, 100, 150, 140, 95], ['dalian', 'shanghai', 'yanan'],
      { civilianFactory: 1 }],
    ['shanghai', '上海・舟山泊地', '上海', 'JP', 31.28, 121.62, 'zone_east_china_sea', 1, 'major_island', 'airfield', 4, 4, true, [110, 150, 200, 180, 150], ['sasebo', 'qingdao', 'nanjing', 'naha', 'takao_tw'],
      { refinery: 1, ammoFactory: 1, militaryFactory: 2, civilianFactory: 3, cementPlant: 1 }],
    ['nanjing', '南京・長江要衝', '南京', 'CN', 32.06, 118.79, 'zone_china_inland', 1, 'major_island', 'airfield', 3, 2, false, [60, 