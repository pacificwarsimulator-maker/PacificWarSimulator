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
    { key: 'crudeOil',  label: '原油',       short: '原油', cat: 'fuel',      refined: false, icon: '🛢' },
    { key: 'heavyOil',  label: '重油',       short: '重油', cat: 'fuel',      refined: true,  icon: '⬛' },
    { key: 'diesel',    label: '軽油',       short: '軽油', cat: 'fuel',      refined: true,  icon: '🟫' },
    { key: 'avgas',     label: '航空機燃料', short: '航燃', cat: 'fuel',      refined: true,  icon: '⛽' },
    { key: 'ironOre',   label: '鉄鉱石',     short: '鉄鉱', cat: 'industry',  refined: false, icon: '🪨' },
    { key: 'iron',      label: '鉄（鋼材）', short: '鉄鋼', cat: 'industry',  refined: true,  icon: '⚙' },
    { key: 'bauxite',   label: 'ボーキサイト', short: 'ボ鉱', cat: 'industry', refined: false, icon: '🧱' },
    { key: 'aluminum',  label: 'アルミニウム', short: 'アルミ', cat: 'industry', refined: true, icon: '🛡' },
    { key: 'cement',    label: 'セメント',   short: 'セメ', cat: 'industry',  refined: false, icon: '🏗' },
    { key: 'ammo',      label: '弾薬',       short: '弾薬', cat: 'logistics', refined: true,  icon: '▲' },
    { key: 'food',      label: '糧食',       short: '糧食', cat: 'logistics', refined: false, icon: '●' },
    { key: 'water',     label: '真水',       short: '真水', cat: 'logistics', refined: false, icon: '◆' }
  ];

  const RESOURCE_KEY_SET = new Set(RESOURCE_TYPES.map((r) => r.key));

  // === 産業施設マスタ＆精製・加工レシピ ===
  const INDUSTRIAL_FACILITY_TYPES = {
    oilField:        { key: 'oilField',        label: '油田・採油施設',     short: '油田',   desc: '毎ターン原油を採掘する（一部良質油田は重油も直接産出）。' },
    refinery:        { key: 'refinery',        label: '精油所',             short: '精油',   desc: '原油を精製し、重油・軽油・航空機燃料を生成する。' },
    syntheticFuel:   { key: 'syntheticFuel',   label: '人造石油・炭鉱施設', short: '人造油', desc: '石炭液化により原油なしで重油・軽油・航空機燃料を直接合成する。' },
    ironMine:        { key: 'ironMine',        label: '鉄鉱山',             short: '鉄鉱山', desc: '毎ターン鉄鉱石を採掘する。' },
    steelWorks:      { key: 'steelWorks',      label: '製鉄所（高炉）',     short: '製鉄所', desc: '鉄鉱石を製錬し、艦船・兵器・弾薬の原料となる鉄（鋼材）を生産する。' },
    bauxiteMine:     { key: 'bauxiteMine',     label: 'ボーキサイト鉱山',   short: 'ボ鉱山', desc: '毎ターン航空機用アルミニウムの原料となるボーキサイトを採掘する。' },
    aluminumSmelter: { key: 'aluminumSmelter', label: 'アルミ精錬所',       short: 'アルミ', desc: 'ボーキサイトを電解精錬し、航空機生産に不可欠なアルミニウムを生産する。' },
    ammoFactory:     { key: 'ammoFactory',     label: '弾薬工場（火薬廠）', short: '弾薬廠', desc: '鉄（鋼材）を加工し、艦隊・航空隊・陸戦部隊が消費する弾薬を製造する。' },
    cementPlant:     { key: 'cementPlant',     label: 'セメント工場',       short: 'セメ廠', desc: '港湾・飛行場・要塞・産業施設の建設および空襲被害復旧用セメントを生産する。' },
    militaryFactory: { key: 'militaryFactory', label: '軍需工場（航空・兵器）', short: '軍需廠', desc: '航空機・戦車・火砲・艦載兵装の生産ライン稼働枠と生産速度を決定する。' },
    civilianFactory: { key: 'civilianFactory', label: '民需工場',           short: '民需廠', desc: '拠点インフラ建設・空襲被害復旧および戦時軍需転換の母体となる工業基盤。' }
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
  // tier: 1=基本ズーム表示, 2=中拡大表示, 3=最大拡大表示（鉱山・内陸小拠点・離島）
  // portLv === 0 の内陸拠点は自動的に isPort: false, canLand: false となる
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
    ['nanjing', '南京・長江要衝', '南京', 'CN', 32.06, 118.79, 'zone_china_inland', 1, 'major_island', 'airfield', 3, 2, false, [60, 110, 180, 170, 90], ['shanghai', 'wuhan', 'yanan'],
      { ammoFactory: 1, militaryFactory: 1, civilianFactory: 2 }],
    ['wuhan', '武漢・漢口・大冶鉄山', '武漢', 'CN', 30.58, 114.27, 'zone_china_inland', 2, 'major_island', 'airfield', 3, 1, false, [55, 105, 175, 165, 80], ['nanjing', 'chongqing', 'hong_kong'],
      { ironMine: 3, steelWorks: 2, ammoFactory: 1, militaryFactory: 1, civilianFactory: 1 }],
    ['chongqing', '重慶（国民政府戦時首都）', '重慶', 'CN', 29.56, 106.55, 'zone_china_inland', 1, 'major_island', 'airfield', 3, 0, false, [55, 120, 190, 180, 85], ['wuhan', 'yanan', 'hanoi'],
      { ammoFactory: 2, militaryFactory: 2, civilianFactory: 2 }],
    ['yanan', '延安（陝甘寧辺区根拠地）', '延安', 'CCP', 36.59, 109.49, 'zone_china_inland', 2, 'major_island', 'airfield', 1, 0, false, [35, 85, 130, 120, 50], ['qingdao', 'nanjing', 'chongqing'],
      { ammoFactory: 1, civilianFactory: 1 }],
    ['hong_kong', '香港・九龍軍港', '香港', 'UK', 22.28, 114.17, 'zone_south_china_sea', 2, 'medium_island', 'airfield', 3, 4, true, [110, 135, 140, 130, 120], ['takao_tw', 'wuhan', 'hanoi', 'manila'],
      { refinery: 1, militaryFactory: 1, civilianFactory: 2 }],
    ['takao_tw', '高雄・馬公要港（台湾）', '高雄', 'JP', 22.62, 120.28, 'zone_south_china_sea', 1, 'medium_island', 'airfield', 4, 4, false, [120, 160, 240, 190, 140], ['shanghai', 'naha', 'hong_kong', 'manila', 'saipan'],
      { refinery: 1, aluminumSmelter: 1, cementPlant: 1, civilianFactory: 1 }],

    // === 東南アジア・インド洋 ===
    ['hanoi', 'ハイフォン・ハノイ（仏印）', 'ハイフォン', 'TH', 20.84, 106.78, 'zone_gulf_of_thailand', 3, 'major_island', 'airfield', 2, 3, false, [80, 90, 160, 140, 85], ['hong_kong', 'chongqing', 'saigon'],
      { ironMine: 1, cementPlant: 1 }],
    ['saigon', 'サイゴン・カムラン湾泊地', 'カムラン湾', 'TH', 11.88, 109.25, 'zone_south_china_sea', 2, 'major_island', 'airfield', 3, 4, false, [105, 115, 180, 150, 100], ['hanoi', 'bangkok', 'singapore', 'manila'],
      { civilianFactory: 1 }],
    ['bangkok', 'バンコク・サッタヒープ軍港', 'バンコク', 'TH', 13.52, 100.62, 'zone_gulf_of_thailand', 1, 'major_island', 'airfield', 3, 3, false, [110, 120, 260, 180, 110], ['saigon', 'singapore', 'rangoon'],
      { ammoFactory: 1, civilianFactory: 2 }],
    ['singapore', 'シンガポール・セレター軍港（マレー資源圏）', 'シンガポール', 'UK', 1.29, 103.85, 'zone_malacca', 1, 'major_island', 'airfield', 5, 5, true, [220, 240, 210, 200, 190], ['bangkok', 'saigon', 'batavia', 'rangoon', 'colombo'],
      { refinery: 2, ironMine: 2, bauxiteMine: 3, militaryFactory: 1, civilianFactory: 2 }],
    ['rangoon', 'ラングーン・ビルマ要衝', 'ラングーン', 'UK', 16.80, 96.15, 'zone_indian_ocean', 2, 'major_island', 'airfield', 3, 3, false, [95, 110, 210, 160, 100], ['bangkok', 'singapore', 'calcutta'],
      { oilField: 1, civilianFactory: 1 }],
    ['calcutta', 'カルカッタ（ベンガル湾拠点）', 'カルカッタ', 'UK', 22.15, 88.45, 'zone_indian_ocean', 2, 'major_island', 'airfield', 3, 4, false, [130, 150, 210, 180, 140], ['rangoon', 'colombo'],
      { ironMine: 2, steelWorks: 2, ammoFactory: 1, militaryFactory: 2, civilianFactory: 2 }],
    ['colombo', 'コロンボ・トリンコマリー軍港', 'コロンボ', 'UK', 6.93, 79.85, 'zone_indian_ocean', 1, 'major_island', 'airfield', 4, 5, true, [210, 230, 210, 200, 180], ['singapore', 'calcutta', 'bombay'],
      { refinery: 1, civilianFactory: 1 }],
    ['bombay', 'ボンベイ（インド西岸軍港）', 'ボンベイ', 'UK', 18.94, 72.83, 'zone_indian_ocean', 2, 'major_island', 'airfield', 4, 5, true, [200, 220, 200, 190, 180], ['colombo'],
      { refinery: 1, ammoFactory: 1, militaryFactory: 2, civilianFactory: 2 }],

    // === フィリピン・蘭印・豪州 ===
    ['manila', 'マニラ・カビテ軍港（フィリピン）', 'マニラ', 'US', 14.55, 120.85, 'zone_philippines', 1, 'major_island', 'airfield', 4, 4, true, [130, 160, 180, 170, 140], ['takao_tw', 'hong_kong', 'saigon', 'davao', 'palau'],
      { ironMine: 1, refinery: 1, civilianFactory: 2 }],
    ['davao', 'ダバオ・ミンダナオ基地', 'ダバオ', 'US', 7.07, 125.61, 'zone_philippines', 3, 'medium_island', 'airfield', 2, 3, false, [75, 85, 110, 110, 75], ['manila', 'palau', 'balikpapan'], {}],
    ['batavia', 'バタビア・パレンバン油田地帯', 'パレンバン', 'NL', -2.85, 104.92, 'zone_java_sea', 1, 'major_island', 'airfield', 3, 3, false, [360, 110, 160, 150, 120], ['singapore', 'soerabaja'],
      { oilField: 5, refinery: 3, bauxiteMine: 2, civilianFactory: 1 }],
    ['soerabaja', 'スラバヤ軍港（ジャワ島）', 'スラバヤ', 'NL', -7.25, 112.75, 'zone_java_sea', 1, 'major_island', 'airfield', 3, 4, true, [260, 130, 170, 160, 130], ['batavia', 'balikpapan', 'darwin'],
      { oilField: 2, refinery: 2, ammoFactory: 1, civilianFactory: 2 }],
    ['balikpapan', 'バリクパパン・タラカン油田', 'バリクパパン', 'NL', -1.27, 116.83, 'zone_java_sea', 2, 'major_island', 'airfield', 2, 3, false, [320, 90, 120, 120, 95], ['soerabaja', 'davao', 'darwin'],
      { oilField: 4, refinery: 2 }],
    ['darwin', 'ポートダーウィン基地', 'ダーウィン', 'AU', -12.46, 130.84, 'zone_timor_sea', 2, 'medium_island', 'airfield', 3, 3, false, [110, 130, 140, 130, 110], ['soerabaja', 'balikpapan', 'port_moresby', 'brisbane'], {}],
    ['port_moresby', 'ポートモレスビー基地', 'モレスビー', 'AU', -9.45, 147.15, 'zone_coral_sea', 2, 'medium_island', 'airfield', 3, 3, false, [95, 120, 140, 130, 100], ['darwin', 'rabaul', 'guadalcanal', 'brisbane'], {}],
    ['brisbane', 'ブリスベン・シドニー軍港', 'ブリスベン', 'AU', -27.47, 153.03, 'zone_tasman', 1, 'major_island', 'airfield', 4, 5, true, [190, 220, 260, 230, 200], ['darwin', 'port_moresby', 'espiritu_santo'],
      { ironMine: 2, steelWorks: 2, bauxiteMine: 2, aluminumSmelter: 1, ammoFactory: 2, militaryFactory: 2, civilianFactory: 3 }],

    // === 中部太平洋・南洋諸島・ハワイ・米西海岸 ===
    ['palau', 'パラオ・コロール泊地', 'パラオ', 'JP', 7.34, 134.48, 'zone_carolines', 2, 'medium_island', 'seaplane', 3, 3, false, [85, 100, 95, 95, 85], ['manila', 'davao', 'saipan', 'truk'],
      { bauxiteMine: 2 }],
    ['saipan', 'サイパン・テニアン航空基地', 'サイパン', 'JP', 15.18, 145.75, 'zone_marianas', 2, 'medium_island', 'airfield', 4, 3, false, [90, 110, 120, 110, 100], ['yokosuka', 'chichijima', 'iwo_jima', 'takao_tw', 'palau', 'truk', 'wake'], {}],
    ['truk', 'トラック諸島環礁（連合艦隊泊地）', 'トラック', 'JP', 7.42, 151.85, 'zone_carolines', 1, 'medium_island', 'airfield', 4, 5, true, [150, 180, 140, 130, 130], ['yokosuka', 'saipan', 'palau', 'rabaul', 'kwajalein'],
      { ammoFactory: 1 }],
    ['wake', 'ウェーク島航空基地', 'ウェーク', 'US', 19.29, 166.65, 'zone_marshalls', 3, 'atoll', 'airfield', 2, 1, false, [45, 60, 50, 35, 45], ['saipan', 'kwajalein', 'midway'], {}],
    ['kwajalein', 'クェゼリン環礁（マーシャル方面）', 'クェゼリン', 'JP', 8.72, 167.73, 'zone_marshalls', 2, 'atoll', 'airfield', 3, 3, false, [70, 85, 70, 50, 60], ['truk', 'wake', 'pearl_harbor'], {}],
    ['rabaul', 'ラバウル要塞・シンプソン湾', 'ラバウル', 'JP', -4.20, 152.17, 'zone_solomons', 1, 'major_island', 'airfield', 5, 5, false, [130, 160, 150, 150, 120], ['truk', 'guadalcanal', 'port_moresby'], {}],
    ['guadalcanal', 'ガダルカナル・ツラギ泊地', 'ガダルカナル', 'US', -9.44, 160.05, 'zone_solomons', 2, 'medium_island', 'airfield', 2, 3, false, [80, 100, 110, 120, 80], ['rabaul', 'espiritu_santo', 'port_moresby'], {}],
    ['espiritu_santo', 'エスピリトゥサント・ヌメア', 'サント', 'US', -15.52, 167.18, 'zone_coral_sea', 2, 'major_island', 'airfield', 4, 4, false, [160, 190, 180, 170, 150], ['guadalcanal', 'brisbane', 'pearl_harbor'], {}],
    ['midway', 'ミッドウェー環礁基地', 'ミッドウェー', 'US', 28.21, -177.37, 'zone_central_pacific', 2, 'atoll', 'airfield', 3, 2, false, [65, 80, 70, 55, 60], ['wake', 'pearl_harbor', 'attu'], {}],
    ['pearl_harbor', '真珠湾・オアフ島統合基地', '真珠湾', 'US', 21.35, -157.95, 'zone_central_pacific', 1, 'major_island', 'airfield', 5, 5, true, [420, 450, 420, 380, 380], ['midway', 'kwajalein', 'espiritu_santo', 'san_francisco', 'san_diego'],
      { refinery: 2, ammoFactory: 2, militaryFactory: 2, civilianFactory: 2 }],
    ['attu', 'アッツ島・キスカ島（アリューシャン）', 'アッツ島', 'US', 52.88, 173.15, 'zone_aleutians', 3, 'small_island', 'airfield', 1, 1, false, [40, 50, 50, 65, 40], ['paramushiro', 'midway', 'dutch_harbor'], {}],
    ['dutch_harbor', 'ダッチハーバー海軍基地', 'ダッチハーバー', 'US', 53.88, -166.54, 'zone_aleutians', 2, 'medium_island', 'airfield', 3, 3, false, [110, 130, 130, 140, 110], ['attu', 'seattle'], {}],
    ['seattle', 'シアトル・ブレマートン軍港', 'シアトル', 'US', 47.60, -122.33, 'zone_us_west_coast', 2, 'major_island', 'airfield', 4, 5, true, [340, 380, 380, 350, 340], ['dutch_harbor', 'san_francisco'],
      { ironMine: 2, steelWorks: 3, bauxiteMine: 2, aluminumSmelter: 4, ammoFactory: 3, militaryFactory: 5, civilianFactory: 4 }],
    ['san_francisco', 'サンフランシスコ・メアアイランド軍港', 'サンフランシスコ', 'US', 37.78, -122.50, 'zone_us_west_coast', 1, 'major_island', 'airfield', 5, 5, true, [480, 520, 500, 450, 460], ['seattle', 'san_diego', 'pearl_harbor'],
      { oilField: 3, refinery: 4, ironMine: 3, steelWorks: 4, bauxiteMine: 3, aluminumSmelter: 3, ammoFactory: 4, cementPlant: 3, militaryFactory: 6, civilianFactory: 6 }],
    ['san_diego', 'サンディエゴ軍港（米太平洋艦隊母港）', 'サンディエゴ', 'US', 32.71, -117.16, 'zone_us_west_coast', 1, 'major_island', 'airfield', 5, 5, true, [460, 500, 480, 440, 440], ['san_francisco', 'pearl_harbor'],
      { oilField: 4, refinery: 4, steelWorks: 2, aluminumSmelter: 3, ammoFactory: 4, cementPlant: 2, militaryFactory: 6, civilianFactory: 5 }]
  ];

  // === 鉄道・主要陸路ネットワーク（zoom拡大時に描画＆同盟内陸路物資自動融通に使用） ===
  const STRATEGIC_RAILWAYS = [
    // 満州鉄道網（南満州鉄道・京図線・浜洲線・浜綏線）
    ['dalian', 'anzan', '満鉄本線（大連—鞍山）'],
    ['anzan', 'mukden', '満鉄本線（鞍山—奉天）'],
    ['mukden', 'fushun', '撫順線（奉天—撫順）'],
    ['mukden', 'hsinking', '満鉄連京線（奉天—新京）'],
    ['hsinking', 'harbin', '京浜線（新京—ハルビン）'],
    ['hsinking', 'botanko', '京図線（新京—牡丹江）'],
    ['harbin', 'botanko', '浜綏線（ハルビン—牡丹江）'],
    ['harbin', 'tsitsihar', '浜洲線（ハルビン—チチハル）'],
    // 朝鮮鉄道網（京釜線・京義線・咸鏡線・満鮮連絡）
    ['busan', 'keijo', '京釜線（釜山—京城）'],
    ['keijo', 'pyongyang', '京義線（京城—平壌）'],
    ['pyongyang', 'mukden', '安奉線（平壌—安東—奉天）'],
    ['keijo', 'konan', '京元・咸鏡線（京城—興南）'],
    ['konan', 'seishin', '咸鏡線（興南—清津）'],
    ['seishin', 'botanko', '図佳線（清津—牡丹江）'],
    // 日本本土鉄道網（東海道・山陽・東北・奥羽・室蘭本線）
    ['kitakyushu', 'ube', '山陽本線（北九州—宇部）'],
    ['ube', 'kure', '山陽本線（宇部—呉）'],
    ['kure', 'osaka', '山陽本線（呉—阪神）'],
    ['osaka', 'nagoya', '東海道本線（阪神—中京）'],
    ['nagoya', 'tokyo', '東海道本線（中京—京浜）'],
    ['osaka', 'maizuru', '福知山・舞鶴線（阪神—舞鶴）'],
    ['maizuru', 'niigata', '北陸本線（舞鶴—新潟）'],
    ['niigata', 'tokyo', '上越線（新潟—京浜）'],
    ['tokyo', 'kamaishi', '東北・釜石線（京浜—釜石）'],
    ['kamaishi', 'ominato', '東北・大湊線（釜石—大湊）'],
    ['niigata', 'ominato', '奥羽本線（新潟—大湊）'],
    ['ominato', 'muroran', '青函連絡・室蘭本線（大湊—室蘭）'],
    // 中国大陸・東南アジア鉄道網
    ['shanghai', 'nanjing', '京滬鉄道（上海—南京）'],
    ['nanjing', 'qingdao', '津浦・膠済鉄道（南京—青島）'],
    ['nanjing', 'wuhan', '長江・沿江連絡（南京—武漢）'],
    ['bangkok', 'saigon', 'インドシナ連絡鉄道（バンコク—サイゴン）'],
    ['bangkok', 'singapore', 'マレー縦貫鉄道（バンコク—シンガポール）']
  ].map(([from, to, name]) => ({ from, to, name }));

  // 日本本土拠点判定（国家備蓄プールからの出し入れは日本本土の拠点内でのみ許可）
  const JP_HOMELAND_BASE_IDS = new Set([
    'tokyo', 'yokosuka', 'nagoya', 'osaka', 'kure', 'ube', 'kitakyushu', 'sasebo', 'maizuru', 'niigata', 'kamaishi', 'ominato', 'muroran'
  ]);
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

  // 新造艦建造カタログ（iron: 鉄鋼, heavyOil: 重油, ammo: 弾薬, cement: セメント）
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
  ].map(([classKey, owner, minYear, buildDays, [fuel, ammo, cement], defaultPrefix]) => ({
    classKey, owner, minYear, buildDays,
    cost: { fuel, ammo, cement },
    resourceCost: {
      iron: Math.round(cement * 0.85),
      heavyOil: Math.round(fuel * 0.45),
      ammo: Math.round(ammo * 0.35),
      cement: Math.round(cement * 0.35)
    },
    defaultPrefix
  }));

  // 航空機工場生産カタログ（完了すると国家備蓄プールへ保管される・アルミニウム必須）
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
    airKey, owner, minYear, lotSize, buildDays,
    cost: { fuel, ammo, cement },
    resourceCost: {
      aluminum: Math.round(cement * 0.65),
      iron: Math.round(cement * 0.25),
      avgas: Math.round(fuel * 0.45),
      ammo: Math.round(ammo * 0.45)
    },
    scrapGain: { fuel: sf, ammo: sa, cement: sc, aluminum: Math.round(sc * 0.55), iron: Math.round(sc * 0.2) }
  }));

  // 陸軍工廠生産カタログ（完了すると国家備蓄プールへ保管される・鉄鋼必須）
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
    weaponKey, owner, minYear, lotSize, buildDays, reqTech,
    cost: { fuel, ammo, cement },
    resourceCost: {
      iron: Math.round(cement * 0.75),
      diesel: Math.round(fuel * 0.45),
      ammo: Math.round(ammo * 0.45)
    },
    scrapGain: { fuel: sf, ammo: sa, cement: sc, iron: Math.round(sc * 0.65) }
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
    ['ev_1941_pacific_war', 1941, 12, 25, '太平洋戦争開戦（真珠湾・マレー沖・比島進攻）', '日本軍と米・英・蘭・豪連合軍が全面開戦。南方の油田・ボーキサイト・鉄鉱石資源を巡る大海戦時代へ突入。'],
    ['ev_1942_solomons', 1942, 8, 20, 'ソロモン諸島攻防戦（ガダルカナル・第二次ソロモン海戦）', '南東太平洋の制空権を巡り日米機動部隊と水雷戦隊が激突する消耗戦が展開。'],
    ['ev_1943_italy_armistice', 1943, 9, 15, 'イタリア休戦・連合軍の反攻本格化', '欧州戦線の転換に伴い、太平洋戦線でも米軍の新鋭空母機動部隊・VT信管・群狼作戦が猛威を振るう。'],
    ['ev_1944_marianas_leyte', 1944, 6, 20, '絶対国防圏攻防戦（マリアナ・レイテ沖海戦）', '日米最後の主力艦隊決戦。伊400型潜特型や新鋭防空火器が投入される総力戦段階。'],
    ['ev_1945_endgame', 1945, 5, 15, 'ドイツ降伏・本土決戦および終戦工作段階', '欧州戦線終結により連合軍の全戦力が太平洋へ集中。1948年までの最終戦略判定フェーズへ移行。']
  ].map(([id, year, month, doctrinePoints, title, desc]) => ({ id, year, month, doctrinePoints, title, desc }));

  // 産業施設レベルと既存産出値から12物資の初期備蓄＆基礎産出を生成
  function buildBaseResourcesAndIndustry(rawIndustry, [pf, pa, pfo, pw, pc], portLv, airLv, isDockyard, owner) {
    const ind = {
      oilField: 0, refinery: 0, syntheticFuel: 0,
      ironMine: 0, steelWorks: 0, bauxiteMine: 0, aluminumSmelter: 0,
      ammoFactory: 0, cementPlant: 0, militaryFactory: 0, civilianFactory: 0,
      ...(rawIndustry || {})
    };

    const p = Math.max(1, portLv || 1);
    const hasHeavyInd = (ind.steelWorks + ind.refinery + ind.militaryFactory + ind.aluminumSmelter) > 0;

    // 初期備蓄（12物資）
    const stock = {
      crudeOil: ind.oilField > 0 ? ind.oilField * 900 : (ind.refinery > 0 ? ind.refinery * 650 : 0),
      heavyOil: Math.round(pf * (portLv > 0 ? 7 : 1.5)),
      diesel:   Math.round(pf * (portLv > 0 ? 3.5 : 2)),
      avgas:    Math.round(pf * (airLv > 0 ? 3.0 : 1.2)),
      ironOre:  ind.ironMine > 0 ? ind.ironMine * 850 : (ind.steelWorks > 0 ? ind.steelWorks * 600 : 0),
      iron:     ind.steelWorks > 0 ? ind.steelWorks * 520 : (isDockyard || hasHeavyInd ? 420 : 120),
      bauxite:  ind.bauxiteMine > 0 ? ind.bauxiteMine * 700 : (ind.aluminumSmelter > 0 ? ind.aluminumSmelter * 480 : 0),
      aluminum: ind.aluminumSmelter > 0 ? ind.aluminumSmelter * 360 : (hasHeavyInd ? 180 : 40),
      cement:   pc * 10 + ind.cementPlant * 350,
      ammo:     pa * 12 + ind.ammoFactory * 400,
      food:     pfo * 12,
      water:    pw * 12
    };
    // 後方互換用 fuel 合算値
    stock.fuel = stock.heavyOil + stock.diesel + stock.avgas;

    // 毎ターン基礎産出（一次資源・食料・真水・セメント。精製系はREFINING_RECIPESで施設が原料消費して生産）
    const baseProd = {
      crudeOil: ind.oilField * 130,
      heavyOil: ind.oilField >= 4 ? 35 : 0, // タラカン・パレンバン等の良質重油分
      diesel: 0,
      avgas: 0,
      ironOre: ind.ironMine * 120,
      iron: 0,
      bauxite: ind.bauxiteMine * 105,
      aluminum: 0,
      cement: Math.max(15, Math.round(pc * 0.25)) + ind.cementPlant * 75,
      ammo: 0,
      food: pfo,
      water: pw,
      fuel: pf // 旧式参照互換用
    };

    const maxStock = {
      crudeOil: p * 1200 + ind.oilField * 1500 + ind.refinery * 1200,
      heavyOil: p * 1100 + airLv * 250 + ind.refinery * 900,
      diesel:   p * 750 + airLv * 180 + ind.refinery * 600,
      avgas:    p * 650 + airLv * 450 + ind.refinery * 600,
      ironOre:  p * 1100 + ind.ironMine * 1500 + ind.steelWorks * 1200,
      iron:     p * 950 + (isDockyard ? 1200 : 0) + ind.steelWorks * 1000 + ind.militaryFactory * 500,
      bauxite:  p * 950 + ind.bauxiteMine * 1400 + ind.aluminumSmelter * 1100,
      aluminum: p * 750 + ind.aluminumSmelter * 900 + ind.militaryFactory * 450,
      cement:   p * 850 + ind.cementPlant * 900,
      ammo:     p * 1100 + airLv * 450 + ind.ammoFactory * 900,
      food:     p * 1000 + airLv * 350,
      water:    p * 900 + airLv * 300,
      fuel:     p * 1800 + airLv * 600
    };

    return { industry: ind, stock, baseProd, maxStock };
  }

  function createStrategicBases(scenarioId = 'long_1935_01_01') {
    const logi = global.SolomonLogistics, rowMap = new Map(STRATEGIC_BASE_ROWS.map((r) => [r[0], r]));
    return STRATEGIC_BASE_ROWS.map(([id, rawName, rawShort, rawOwner, lat, lon, zoneId, tier, terrainSize, airType, rawAirLv, rawPortLv, isDockyard, prodArr, routeIds, rawIndustry]) => {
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
          if (is1935 && ['dalian', 'busan', 'keijo'].includes(id)) {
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
        else if (id === 'tokyo') initAirUnits = { a2n_90: 12 };
        else if (id === 'kure') initAirUnits = { a2n_90: 12, b2m_89: 12 };
        else if (id === 'sasebo') initAirUnits = { a2n_90: 12, g2h_95: 9, h4h_91: 4 };
        else if (id === 'takao_tw') initAirUnits = { a2n_90: 12, g2h_95: 12 };
        else if (id === 'dalian') initAirUnits = { a2n_90: 9, g2h_95: 6 };
        else if (id === 'mukden') initAirUnits = { a2n_90: 9 };
        else if (id === 'nanjing') initAirUnits = { hawk_3: 18 };
        else if (id === 'shanghai') initAirUnits = { hawk_3: 15 };
        else if (id === 'wuhan') initAirUnits = { hawk_3: 12 };
        else if (id === 'pearl_harbor') initAirUnits = { pby_5: 6 };
        else if (id === 'singapore') initAirUnits = { pby_5: 4 };
      }

      const { industry, stock, baseProd, maxStock } = buildBaseResourcesAndIndustry(rawIndustry, prodArr, portLv, airLv, isDockyard, owner);
      const isPort = (portLv || 0) > 0;

      // 鉄道網からこの拠点の landRoutes を自動構築
      const landRoutes = STRATEGIC_RAILWAYS
        .filter((rw) => rw.from === id || rw.to === id)
        .map((rw) => {
          const peerId = rw.from === id ? rw.to : rw.from;
          const d = rowMap.get(peerId);
          return {
            to: peerId,
            terrain: 'railway',
            name: rw.name,
            nm: (d && logi?.calcNauticalMiles) ? Math.round(logi.calcNauticalMiles(lat, lon, d[4], d[5])) : 120
          };
        });

      const b = {
        id, name, short, owner, lat, lon, zoneId, tier: tier || 2, terrainSize: terrainSize || 'major_island',
        waterSource: terrainSize === 'atoll' ? 'none' : 'river',
        isPort,
        canLand: isPort,
        ...stock,
        airType, airbaseLv: airLv, maxAirType: airType, maxAirbaseLv: 5, portLv, isDockyard: Boolean(isDockyard),
        industry,
        industryDamage: {},
        prodPerTurn: baseProd,
        maxStock,
        runwayDamage: 0,
        airUnits: initAirUnits,
        groundUnits: buildInitialGround(),
        knownBy: { JP: true, US: true, CN: true },
        routes: (routeIds || []).map((toId) => {
          const d = rowMap.get(toId);
          return { to: toId, waypoints: [], nm: (d && logi?.calcNauticalMiles) ? Math.round(logi.calcNauticalMiles(lat, lon, d[4], d[5])) : 600 };
        }),
        landRoutes
      };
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
        mkFleet('jp_1935_manchu_convoy', '日満連絡輸送船団（大連—北九州航路）', '日満輸送船団', 'JP', 'TP', 'double_column', 'dalian', 1500, [
          mkShip('特設輸送船3号', 'tp_transport'),
          mkShip('特設輸送船4号', 'tp_transport'),
          mkShip('特設輸送船5号', 'tp_transport')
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

    // 初期自動輸送航路（大連→北九州：鉄鉱石・鉄鋼・糧食の還送ルート）
    const initialAutoConvoys = sc.id === 'long_1935_01_01' && playerSide === 'JP'
      ? [{
          id: 'auto_convoy_dalian_kitakyushu',
          name: '日満資源還送航路（大連⇔北九州）',
          owner: 'JP',
          fleetId: 'jp_1935_manchu_convoy',
          fromBaseId: 'dalian',
          toBaseId: 'kitakyushu',
          outboundResources: ['ironOre', 'iron', 'food'],
          returnResources: ['ammo', 'cement', 'heavyOil'],
          phase: 'outbound',
          active: true
        }]
      : [];

    return {
      mode: 'strategic', scenarioId: sc.id, scenarioTitle: sc.title, eraYear: sc.startYear, eraMonth: sc.startMonth, playerSide,
      strategicTurnDays: 3, currentTurn: startTurn, bases: stratBases, fleets: createScenarioInitialFleets(sc.id, stratBases), factions,
      stockpile: createInitialStockpile(playerSide, sc.startYear),
      factoryQueue: [],
      autoConvoys: initialAutoConvoys,
      intelCatalog: logi?.createDefaultIntelCatalog ? logi.createDefaultIntelCatalog() : {}, buildQueue: [], pendingEncounters: [],
      triggeredEventIds: STRATEGIC_TIMELINE_EVENTS.filter((ev) => sc.startYear > ev.year || (sc.startYear === ev.year && sc.startMonth >= ev.month)).map((ev) => ev.id)
    };
  }

  global.SolomonStrategicWorld = {
    STRATEGIC_TIME_CONFIG, dateToStrategicTurn, getStrategicDateInfo,
    RESOURCE_CATEGORIES, RESOURCE_TYPES, RESOURCE_KEY_SET, INDUSTRIAL_FACILITY_TYPES, REFINING_RECIPES,
    STRATEGIC_SCENARIOS, STRATEGIC_FACTION_PROFILES,
    STRATEGIC_BASE_ROWS, STRATEGIC_RAILWAYS, JP_HOMELAND_BASE_IDS, isHomelandBase,
    STRATEGIC_SEA_ZONES, SHIP_BUILD_CATALOG, AIRCRAFT_BUILD_CATALOG, GROUND_BUILD_CATALOG,
    createInitialStockpile, isCatalogEntryUnlocked, getAvailableBuildCatalog, getAvailableAircraftCatalog, getAvailableGroundCatalog,
    STRATEGIC_TIMELINE_EVENTS, buildBaseResourcesAndIndustry, createStrategicBases, createScenarioInitialFleets, createStrategicScenarioState
  };
})(window);