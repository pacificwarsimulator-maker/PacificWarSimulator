(function(global) {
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

  // === 15物資カテゴリー＆マスタ定義（屑鉄・工作機械を含む） ===
  const RESOURCE_CATEGORIES = [
    { key: 'fuel', label: '燃料・石油', keys: [...global.SolomonConstants.FUEL_KEYS] },
    { key: 'industry', label: '鉱物・工業資材', keys: ['ironOre', 'scrapIron', 'iron', 'bauxite', 'aluminum', 'cement', 'coal', 'machineTools'] },
    { key: 'logistics', label: '兵站・作戦物資', keys: ['ammo', 'food', 'water'] }
  ];

  const RESOURCE_TYPES = [
    ['crudeOil', '原油', '原油', 'fuel', false, '■'],
    ['heavyOil', '重油', '重油', 'fuel', true, '▪'],
    ['diesel', '軽油', '軽油', 'fuel', true, '▫'],
    ['avgas', '航空機燃料', '航燃', 'fuel', true, '◆'],
    ['ironOre', '鉄鉱石', '鉄鉱', 'industry', false, '▲'],
    ['scrapIron', '屑鉄', '屑鉄', 'industry', false, '◇'],
    ['iron', '鉄（鋼材）', '鉄鋼', 'industry', true, '△'],
    ['bauxite', 'ボーキサイト', 'ボ鉱', 'industry', false, '●'],
    ['aluminum', 'アルミニウム', 'アルミ', 'industry', true, '○'],
    ['cement', 'セメント', 'セメント', 'industry', false, '□'],
    ['coal', '石炭', '石炭', 'industry', false, '◆'],
    ['machineTools', '工作機械', '工作機械', 'industry', true, '⚙'],
    ['ammo', '弾薬', '弾薬', 'logistics', true, '▲'],
    ['food', '糧食', '糧食', 'logistics', false, '●'],
    ['water', '真水', '真水', 'logistics', false, '◆']
  ].map(([key, label, short, cat, refined, icon]) => ({ key, label, short, cat, refined, icon }));


  // === 産業施設マスタ＆建設・増築スペック ===
  const INDUSTRIAL_FACILITY_TYPES = Object.fromEntries([
    ['oilField', '油田・採油施設', '油田', 'primary', 'crudeOil', false, 0, 150, 90, 240, 180, '毎ターン原油を採掘する（既存油田の埋蔵上限まで増築可・大鉱床発見で大幅拡張）。'],
    ['refinery', '精油所', '精油', 'secondary', null, true, 8, 210, 135, 320, 260, '原油を精製し、重油・軽油・航空機燃料を生成する。'],
    ['syntheticFuel', '人造石油・炭鉱施設', '人造油', 'secondary', null, true, 6, 240, 150, 360, 300, '石炭液化により原油なしで重油・軽油・航空機燃料を直接合成する。'],
    ['coalMine', '炭鉱', '炭鉱', 'primary', 'coal', false, 0, 120, 75, 180, 130, '毎ターン石炭を採掘する。製鉄・人造石油・鉄道・石炭艦艇の燃料になる。'],
    ['ironMine', '鉄鉱山', '鉄鉱山', 'primary', 'ironOre', false, 0, 135, 84, 200, 150, '毎ターン鉄鉱石を採掘する（既存鉄鉱山の埋蔵上限まで増築可）。'],
    ['steelWorks', '製鉄所（高炉）', '製鉄所', 'secondary', null, true, 8, 225, 144, 350, 280, '鉄鉱石を製錬し、艦船・兵器・弾薬の原料となる鉄（鋼材）を生産する。'],
    ['bauxiteMine', 'ボーキサイト鉱山', 'ボ鉱山', 'primary', 'bauxite', false, 0, 135, 84, 200, 140, '毎ターン航空機用アルミニウムの原料となるボーキサイトを採掘する。'],
    ['aluminumSmelter', 'アルミ精錬所', 'アルミ', 'secondary', null, true, 8, 195, 126, 300, 240, 'ボーキサイトを電解精錬し、航空機生産に不可欠なアルミニウムを生産する。'],
    ['ammoFactory', '弾薬工場（火薬廠）', '弾薬廠', 'secondary', null, true, 8, 120, 75, 220, 180, '鉄（鋼材）を加工し、艦隊・航空隊・陸戦部隊が消費する弾薬を製造する。'],
    ['cementPlant', 'セメント工場', 'セメ廠', 'secondary', null, true, 8, 105, 66, 160, 140, '港湾・飛行場・要塞・産業施設の建設および空襲被害復旧用セメントを生産する。'],
    ['militaryFactory', '軍需工場（航空・兵器）', '軍需廠', 'secondary', null, true, 8, 135, 90, 250, 220, '航空機・戦車・火砲・艦載兵装の生産ライン稼働枠と生産速度を決定する。'],
    ['civilianFactory', '民需工場', '民需廠', 'secondary', null, true, 8, 114, 72, 200, 160, '拠点の産業施設建設・増築の同時施工枠および空襲被害復旧の基盤となる工業力。']
  ].map(([key, label, short, category, resourceKey, canBuildNew, maxLv, buildDays, expandDays, cement, iron, desc]) => [
    key,
    { key, label, short, category, resourceKey, canBuildNew, ...(maxLv ? { maxLv } : {}), buildDays, expandDays, cost: { cement, iron }, desc }
  ]));

  // === 大規模鉱床・未発見油田の潜在埋蔵定義 ===
  const POTENTIAL_MAJOR_DEPOSITS = Object.fromEntries([
    ['tsitsihar', 'daqing_oil_field', '大慶油田（松遼盆地大油田群）', 'oilField', 1938, 2, 16, 120, [180, 160, 120], '北満州・松遼盆地深部の巨大背斜構造に眠る世界屈指の大油田。発見・開発により日満経済圏の原油自給を一変させる。'],
    ['harbin', 'harbin_oil_basin', '北満松花江油田（大慶南翼鉱区）', 'oilField', 1938, 1, 12, 105, [150, 140, 100], 'ハルビン西方の松花江流域に広がる大規模油田地帯。鉄道ハブと直結し原油輸送に優れる。'],
    ['akita', 'akita_yabase_deep', '八橋・院内深部油田層', 'oilField', 1937, 3, 6, 90, [140, 120, 80], '秋田・新潟油田地帯の深部掘削による国産原油増産計画。'],
    ['anzan', 'anzan_deep_iron', '鞍山・本渓湖大鉄鉱脈', 'ironMine', 1936, 5, 12, 90, [180, 150, 90], '満州最大の鉄鉱石埋蔵量を誇る露天掘り・深部鉱脈の全面開発。'],
    ['yumen', 'yumen_oil_field', '玉門・老君廟油田', 'oilField', 1939, 1, 3, 105, [160, 140, 100], '甘粛省玉門・老君廟で1938年に試掘され1939年に生産を開始する中国初の近代油田。西北ルートの燃料自給を支える。'],
    ['pekanbaru', 'sumatra_minas_oil', 'スマトラ・ミナス超大型油田', 'oilField', 1944, 3, 16, 180, [200, 160, 100], 'ドゥリ（1941年発見）・ミナス（1944年12月発見）油田地帯の試掘・初期開発。量産・輸出基盤の整備は戦後。']
  ].map(([baseId, id, name, facilityKey, minYear, unlockLv, newMaxLv, surveyDays, [cement, iron, diesel], desc]) => [
    baseId,
    { id, name, facilityKey, minYear, unlockLv, newMaxLv, surveyDays, surveyCost: { cement, iron, diesel }, desc }
  ]));

  const REFINING_RECIPES = {
    refinery:        { facilityKey: 'refinery',        inputKey: 'crudeOil', inputPerLv: 90,  outputsPerLv: { heavyOil: 44, diesel: 22, avgas: 16 } }, // 歩留まり約91%（残りは自家消費・損失）
    syntheticFuel:   { facilityKey: 'syntheticFuel',   inputKey: null,       inputPerLv: 0,   coalPerLv: 100, outputsPerLv: { heavyOil: 22, diesel: 14, avgas: 10 } }, // 石炭100/Lvを消費（レシピ外後付けを廃し単価の正本をここに置く）
    steelWorks:      { facilityKey: 'steelWorks',      inputKey: 'ironOre',  inputPerLv: 100, coalPerLv: 70, scrapPerLv: 50, scrapSubstitutePerLv: 40, scrapEffFloor: 0.55, outputsPerLv: { iron: 72 } }, // 石炭70/Lv・屑鉄50/Lvで鉄鉱石消費を最大40/Lv代替し、屑鉄不足時は製鉄効率が最大45%低下
    aluminumSmelter: { facilityKey: 'aluminumSmelter', inputKey: 'bauxite',  inputPerLv: 80,  outputsPerLv: { aluminum: 36 } },
    ammoFactory:     { facilityKey: 'ammoFactory',     inputKey: 'iron',     inputPerLv: 70,  outputsPerLv: { ammo: 70 } }, // 判断10（2026-12-25）: 鉄鋼70→弾薬70。火薬分の無償増量を解消
    cementPlant:     { facilityKey: 'cementPlant',     inputKey: null,       inputPerLv: 0,   coalPerLv: 10, outputsPerLv: { cement: 40 } } // 窯の石炭を消費し過剰産出を是正
  };

  // === 貿易: 各国の輸出可能量（1ターンあたり上限）と価格係数 ===
  // 史実の供給シェアを基礎にする（1935年日本の原油輸入は米国67%・蘭印・英領など）
  // 1935年供給シェア: 屑鉄・工作機械は米国中心（日本の屑鉄輸入は大半が米国、工作機械も米国が最大で独が次ぐ）
  // 屑鉄は米国が日本の輸入の大半を占めた史実に合わせ米国中心とし、蘭印にも小枠を置く。
  // 工作機械も米国最大・独が次ぐ（独仏枠は経路遮断で1939年以降細り途絶する）。
  const TRADE_EXPORT_CAPACITY = {
    US: { crudeOil: 850, ironOre: 300, iron: 250, bauxite: 140, coal: 199, scrapIron: 549, machineTools: 180 }, // 判断1: ボーキサイト（アーカンソー等）・石炭（アパラチア等）は地図外産地のため輸出枠側へ移し、初期補充量を保つ。デンバー炭鉱・製鉄追加（2027-01-01）で地図内産出が増えた分、石炭230→199・屑鉄550→549へ相殺し初期補充量（石炭188・屑鉄452/T）を保つ
    NL: { crudeOil: 450, bauxite: 250, scrapIron: 30, machineTools: 30 },
    UK: { crudeOil: 150, ironOre: 350, bauxite: 100, food: 150, scrapIron: 80, machineTools: 20, coal: 100 }, // 判断8: 本土・帝国全体の輸出余力。東洋補充の原資（東洋配分のみ）とは別勘定で全面統一しない
    AU: { ironOre: 300, bauxite: 20, food: 200, scrapIron: 25 },
    FR: { ironOre: 30, food: 200, machineTools: 20 }, // 鉄鉱・工作機械は仏印分のみ（本土分は混入させない）
    MAN: { ironOre: 450, food: 350, iron: 150, coal: 300, scrapIron: 50, machineTools: 20 },
    TH: { food: 250 },
    CN: { ironOre: 150, food: 200, coal: 150, scrapIron: 50 },
    DE: { iron: 150, scrapIron: 40, machineTools: 80 }, IT: { iron: 30, machineTools: 15 },
    SU: { crudeOil: 100, ironOre: 50, iron: 30, coal: 100, food: 200, scrapIron: 50, machineTools: 30 } // 原油は北樺太石油（日本側利権）の対日輸出枠
  };
  const TRADE_PRICES = { crudeOil: 1.0, ironOre: 0.6, bauxite: 0.8, iron: 1.2, food: 0.5, coal: 0.4, scrapIron: 0.7, machineTools: 2.2 };
  // 地図外・後方からの資源流入（2026-12-25 判断1・4）。地図内の需要施設
  // （弾薬工場・アルミ精錬）の投入量から地図内供給施設の名目産出を差し引いた
  // 不足分だけを、coverage（輸入・供与で賄える割合）×情勢係数で補う。
  // 不足分方式のため、旧セーブに残る旧施設Lvと二重計上せず、施設を増設すれば
  // 需要に応じて流入も増える。処理は game/strategic-economy.js
  // processOffmapResourceInflow（ターン処理で産業処理の前に1回だけ）。
  // 援蒋ルートの鉄鋼供給分は中国分から差し引く（二重計上防止）。
  // capPerTurn は絶対上限（初期流入の約1.5倍）。弾薬工場を全拠点Lv8化しても
  // 流入は上限で止まり、施設転用による二重取りもできない。stockTargetTurns は
  // 需要拠点の在庫が需要の何ターン分までなら満額かで、超えると逓減し
  // 2倍で止まる（鉄鋼・石炭は10ターン、初期国家備蓄が大きい米ボーキサイト・
  // セメントは備蓄を急に切り捨てないよう45〜50ターン）。
  const OFFMAP_RESOURCE_INFLOW = {
    US: [
      { resourceKey: 'iron', needFacility: 'ammoFactory', supplyFacility: 'steelWorks', coverage: 0.9, capPerTurn: 737, stockTargetTurns: 10, label: '東海岸・中西部製鉄の鉄道／パナマ経由流入' },
      { resourceKey: 'bauxite', needFacility: 'aluminumSmelter', supplyFacility: 'bauxiteMine', coverage: 1, capPerTurn: 480, stockTargetTurns: 45, label: 'アーカンソー等地図外ボーキサイト流入' },
      // 米国セメントは世界最大級だが西海岸集約に東部・中西部産が無い。
      // 建設需要はレシピ投入量で表せないため固定量＋上限で補い、合計は日本807/Tに
      // 近づく水準（約403+260=663/T）に抑える。配分はセメント工場Lv比例。
      // デンバー追加（2027-01-01）でコロラド産セメント工場1Lv（40/T）を地図内化した分、
      // 固定流入300→260/T・上限450→390/Tへ相殺し総量を保つ。
      { resourceKey: 'cement', fixedPerTurn: 260, needFacility: 'cementPlant', needPerLv: 0, weightPerLv: 40, coverage: 1, capPerTurn: 390, stockTargetTurns: 56, label: '東部・中西部セメントの鉄道／パナマ経由流入' }, // 備蓄目標はデンバー追加で工場9Lvへ分散した分50→56ターン（初期流入260/Tを保つ）
      // 米国石炭も世界最大級だが地図内炭鉱はシアトル1Lv・デンバー1Lv（コロラド炭田）。
      // 製鉄・セメント窯の石炭需要（580/T）と商船石炭の地図内分（34/T）から地図内
      // 炭鉱産出（160/T）を差し引いた不足分だけをアパラチア等から補う（初期454/Tで
      // デンバー追加前と同量。需要+80と産出+80が相殺。常時流入・遮断なし）。
      { resourceKey: 'coal', needs: [['steelWorks', 70], ['cementPlant', 10]], fixedNeedPerTurn: 34, supplyFacility: 'coalMine', coverage: 1, capPerTurn: 681, stockTargetTurns: 10, label: 'アパラチア等地図外石炭流入' }
    ],
    SU: [{ resourceKey: 'iron', needFacility: 'ammoFactory', supplyFacility: 'steelWorks', coverage: 1, capPerTurn: 315, stockTargetTurns: 10, label: 'シベリア鉄道流入（ウラル・西シベリア製鉄）' }],
    // 中国弾薬の名目700/Tは過大で、輸入・供与で賄える実効は250〜350級。
    // 充足率0.40で初期流入251/T（援蒋鉄鋼分は差し引く）。
    CN: [{ resourceKey: 'iron', needFacility: 'ammoFactory', supplyFacility: 'steelWorks', coverage: 0.4, capPerTurn: 377, stockTargetTurns: 10, label: '輸入・供与（沿岸輸入／援蒋ルート）' }],
    TH: [{ resourceKey: 'iron', needFacility: 'ammoFactory', supplyFacility: 'steelWorks', coverage: 0.85, capPerTurn: 90, stockTargetTurns: 10, label: '鉄鋼輸入（日本・欧米）' }],
    AU: [{ resourceKey: 'iron', needFacility: 'ammoFactory', supplyFacility: 'steelWorks', coverage: 1, capPerTurn: 99, stockTargetTurns: 10, label: '鉄鋼輸入（英米）' }],
    UK: [{ resourceKey: 'iron', needFacility: 'ammoFactory', supplyFacility: 'steelWorks', coverage: 1, capPerTurn: 99, stockTargetTurns: 10, label: '英国本土・帝国からの鉄鋼流入' }],
    NL: [{ resourceKey: 'iron', needFacility: 'ammoFactory', supplyFacility: 'steelWorks', coverage: 1, capPerTurn: 105, stockTargetTurns: 10, label: 'オランダ本国からの鉄鋼輸入' }]
  };
  // 1935年開始時点の既存契約（日本の輸入）と外交関係値（-100〜+100）
  const INITIAL_TRADE_CONTRACTS = [
    ['US', 'crudeOil', 730], ['NL', 'crudeOil', 200], ['UK', 'crudeOil', 80],
    ['UK', 'ironOre', 300], ['AU', 'ironOre', 50], ['MAN', 'ironOre', 150],
    ['NL', 'bauxite', 200], ['UK', 'bauxite', 100], ['MAN', 'food', 150],
    ['US', 'scrapIron', 200], ['UK', 'scrapIron', 50], ['US', 'machineTools', 50], ['DE', 'machineTools', 50],
    ['MAN', 'coal', 250], ['CN', 'coal', 100], ['SU', 'crudeOil', 60] // 北樺太石油の対日輸出
  ].map(([partner, resourceKey, amountPerTurn], i) => ({
    id: `trade_init_${i}`, owner: 'JP', partner, resourceKey, amountPerTurn, status: 'active'
  }));
  const INITIAL_DIPLOMACY = {
    MAN: 80, TH: 5, DE: 0, IT: 0, US: 0, NL: 0, FR: 0, UK: -10, AU: -10, CN: -30, CCP: -50, SU: -20
  };

  const STRATEGIC_SCENARIOS = [
    { id: 'long_1935_01_01', kind: 'long', disabled: false, badge: 'ロングシナリオ（1935〜1948）', title: '1935年1月1日 — 無条約時代前夜・軍備拡張', startYear: 1935, startMonth: 1, startDay: 1, playableFactions: ['JP'], plannedFactions: ['US'], summary: 'ワシントン・ロンドン軍縮条約の失効を目前に控えた1935年元日から開始。日本本土・朝鮮・満州の重工業と15物資の資源精製網を運用し、艦艇建造・改装・技術開発・演練を進めます。' },
    { id: 'long_1941_12_07', kind: 'long', disabled: true, badge: 'ロングシナリオ（今後対応予定）', title: '1941年12月7日 — 太平洋戦争開戦（準備中）', startYear: 1941, startMonth: 12, startDay: 7, playableFactions: ['JP'], plannedFactions: ['US'], summary: '日米英蘭開戦前夜から開始するシナリオ（準備中）。' },
    { id: 'short_1941_12_07_pearl_harbor', kind: 'short', disabled: false, badge: 'ショートシナリオ（日本側のみ・甲標的21＋航空27ターン・1ターン=5分）', title: '1941年12月7日 — 真珠湾攻撃', startYear: 1941, startMonth: 12, startDay: 7, playableFactions: ['JP'], plannedFactions: [], summary: '日本側のみプレイ可能です。甲標的5隻の湾内侵入（06:00〜）から始まり、日本軍航空部隊（最大9機の中隊単位・2波350機）が真珠湾在泊艦艇（巡洋艦・駆逐艦含む）と基地航空隊（カネオヘ等マップ外含む）を攻撃するショートシナリオ。攻撃本体は約110分で、接近・離脱まで含めると航空全27ターンです。史実では未実施の第3波も条件付きで選べます。中隊ごとに目標・攻撃時刻を指定し（兵装は史実配分で固定）、戦果で大勝利〜敗北を判定します。' },
    { id: 'short_1942_08_24', kind: 'short', disabled: false, badge: 'ショートシナリオ（全72ターン・1ターン=1時間）', title: '1942年8月24日 — 第二次ソロモン海戦', startYear: 1942, startMonth: 8, startDay: 24, playableFactions: ['JP'], plannedFactions: ['US'], summary: '1942年8月24日06:00から8月27日06:00までの72時間（全72ターン・1ターン=1時間）、ガダルカナル島ヘンダーソン飛行場奪回を巡る戦術海戦シナリオ。戦略パートを介さず、ソロモン諸島戦術戦闘マップで直接艦隊・航空隊を指揮します。' }
  ];

  const mkFp = (code, name, short, alliance, activeFromYear, baseIndustry, dockyardSlots, researchSlots, [fuel, ammo, food, water, cement], note, extra = {}) => ({
    code, name, short, alliance, activeFromYear, baseIndustry, dockyardSlots, researchSlots,
    initialStock: {
      crudeOil: Math.round(fuel * 0.5), heavyOil: Math.round(fuel * 0.55), diesel: Math.round(fuel * 0.25), avgas: Math.round(fuel * 0.2),
      ironOre: Math.round(cement * 0.7), iron: Math.round(cement * 0.6), bauxite: Math.round(cement * 0.35), aluminum: Math.round(cement * 0.25), cement,
      ammo, food, water, fuel, coal: Math.round(cement * 0.8), scrapIron: Math.round(cement * 0.45), machineTools: Math.round(cement * 0.3)
    },
    note, ...extra
  });

  const STRATEGIC_FACTION_PROFILES = {
    JP:  mkFp('JP',  '大日本帝国', '日本軍', 'AXIS', 1935, 110, 6, 3, [18000, 14000, 15000, 12000, 9000], '精強な機動部隊・夜戦水雷戦隊を擁するが、原油・鉄鉱石・ボーキサイトの海上輸送と精製能力に制約がある。', { warWithAlliesYear: 1941, warWithChinaYear: 1937 }),
    US:  mkFp('US',  'アメリカ合衆国', '米軍', 'ALLIES', 1935, 260, 12, 3, [45000, 35000, 38000, 30000, 25000], '圧倒的な造船能力と資源自給・工業生産力を擁する大国。平時体制から戦時動員への移行余地が大きい。', { warWithAxisYear: 1941 }),
    UK:  mkFp('UK',  '大英帝国（東洋艦隊）', '英軍', 'ALLIES', 1935, 135, 5, 2, [20000, 16000, 18000, 15000, 11000], 'シンガポール・セイロンを拠点にインド洋・南シナ海防衛を担う伝統の海軍国。', { warWithGermanyYear: 1939, warWithJapanYear: 1941 }),
    NL:  mkFp('NL',  'オランダ領東インド軍', '蘭軍', 'ALLIES', 1935, 35, 2, 1, [16000, 5000, 7000, 6000, 3500], 'パレンバン・バリクパパンの豊富な油田とジャワ島の蘭印艦隊を擁する。', { warWithGermanyYear: 1940, warWithJapanYear: 1941 }),
    AU:  mkFp('AU',  'オーストラリア連邦軍', '豪軍', 'ALLIES', 1935, 55, 3, 1, [11000, 9000, 14000, 10000, 6500], 'ポートモレスビー・ソロモン方面など南西太平洋の防衛を担う。', { warWithGermanyYear: 1939, warWithJapanYear: 1941 }),
    IT:  mkFp('IT',  'イタリア王国海軍', 'イタリア軍', 'AXIS', 1935, 75, 4, 1, [9500, 10000, 11000, 9000, 7000], '地中海を本拠とする海軍国。極東では技術供与・貿易中心の関与にとどまる。', { warWithAlliesYear: 1940, armisticeYear: 1943 }),
    DE:  mkFp('DE',  'ドイツ国防軍海軍', '独軍', 'AXIS', 1935, 150, 5, 2, [11000, 15000, 14000, 12000, 10000], '欧州を本拠とする工業国。極東では技術供与・貿易中心の関与にとどまる。', { warWithAlliesYear: 1939, surrenderYear: 1945 }),
    CN:  mkFp('CN',  '中華民国国民革命軍', '中華民国軍', 'ALLIES', 1935, 45, 1, 1, [4000, 7500, 12000, 10000, 4000], '広大な大陸を抱えるが、工業基盤と統一された指揮系統には制約がある。', { warWithJapanYear: 1937 }),
    CCP: mkFp('CCP', '中国共産党紅軍', '紅軍', 'ALLIES', 1935, 25, 0, 1, [2500, 5500, 9500, 9000, 2500], '華北・華中の後方地域に根拠地を持つ遊撃勢力。', { warWithJapanYear: 1937 }),
    MAN: mkFp('MAN', '満州国軍', '満州国軍', 'AXIS', 1935, 40, 1, 1, [6000, 6000, 11000, 9000, 5500], '鞍山製鉄・撫順炭鉱人造石油・奉天造兵廠など満州の重工業で日満経済ブロックを支える。', { warWithAlliesYear: 1941 }),
    TH:  mkFp('TH',  'シャム王国軍（タイ）', 'シャム軍', 'AXIS', 1935, 28, 1, 1, [5000, 4500, 10000, 8000, 3500], 'バンコク・クラ地峡を押さえる要衝の独立国。', { warWithAlliesYear: 1942 }),
    FR: mkFp('FR', 'フランス領インドシナ', '仏印軍', 'ALLIES', 1935, 22, 0, 1, [4000, 3500, 7000, 6000, 3000], 'ハノイ総督府とサイゴン・カムラン湾を擁する仏領インドシナ。援蒋ルート（滇越鉄道）の入口を押さえる。', { warWithJapanYear: 1941 }),
    SU:  mkFp('SU',  'ソビエト連邦（極東軍・太平洋艦隊）', 'ソ連軍', 'NEUTRAL', 1935, 120, 3, 2, [12000, 11000, 16000, 14000, 9000], 'ウラジオストク・ハバロフスクを拠点とする極東軍と太平洋艦隊。北方国境の動向が注視される。', { warWithJapanYear: 1945 })
  };

  // [id, name, short, owner, lat, lon, zoneId, tier, terrainSize, airType, airLv, portLv, isDockyard, prodArr[fuel, ammo, food, water, cement], routes, industryObj]
  const STRATEGIC_BASE_ROWS = [
    ['tokyo', '京浜工業地帯・東京横浜港', '京浜', 'JP', 35.62, 139.78, 'zone_home_islands', 1, 'major_island', 'airfield', 5, 5, true, [220, 280, 260, 260, 280], ['yokosuka', 'nagoya', 'kamaishi'], { refinery: 2, steelWorks: 2, aluminumSmelter: 1, ammoFactory: 3, cementPlant: 2, militaryFactory: 4, civilianFactory: 4 }],
    ['sapporo', '札幌（北海道庁・都市）', '札幌', 'JP', 43.06, 141.35, 'zone_home_islands', 3, 'major_island', 'airfield', 1, 0, false, [80, 60, 140, 140, 60], [], {}],
    ['sendai', '仙台（東北の都市・塩釜港）', '仙台', 'JP', 38.27, 141.02, 'zone_home_islands', 3, 'major_island', 'airfield', 1, 2, false, [80, 60, 140, 140, 60], ['tokyo', 'kamaishi', 'ominato'], { civilianFactory: 1 }],
    ['hiroshima', '広島（都市・宇品港）', '広島', 'JP', 34.39, 132.46, 'zone_home_islands', 3, 'major_island', 'airfield', 1, 2, false, [80, 60, 130, 130, 60], ['kure', 'osaka'], { civilianFactory: 1, militaryFactory: 1 }],
    ['kagoshima', '鹿児島（南九州の都市）', '鹿児島', 'JP', 31.59, 130.56, 'zone_east_china_sea', 3, 'major_island', 'airfield', 1, 2, false, [55, 40, 95, 95, 40], ['sasebo'], {}],
    ['yokosuka', '横須賀軍港・東京湾要塞', '横須賀', 'JP', 35.28, 139.67, 'zone_home_islands', 1, 'major_island', 'airfield', 5, 5, true, [180, 260, 220, 240, 220], ['tokyo', 'kure', 'ominato', 'chichijima', 'saipan', 'truk'], { refinery: 1, ammoFactory: 2, militaryFactory: 2, civilianFactory: 1 }],
    ['nagoya', '中京工業地帯・名古屋港', '中京', 'JP', 35.08, 136.88, 'zone_home_islands', 2, 'major_island', 'airfield', 4, 4, false, [150, 220, 220, 220, 210], ['tokyo', 'osaka'], { refinery: 1, aluminumSmelter: 2, ammoFactory: 2, cementPlant: 1, militaryFactory: 4, civilianFactory: 3 }],
    ['osaka', '大阪工業地帯・大阪港', '大阪', 'JP', 34.67, 135.25, 'zone_home_islands', 1, 'major_island', 'airfield', 4, 5, true, [190, 250, 230, 240, 250], ['nagoya', 'kure', 'maizuru'], { refinery: 2, steelWorks: 1, aluminumSmelter: 1, ammoFactory: 2, cementPlant: 2, militaryFactory: 2, civilianFactory: 2 }],
    ['kure', '呉軍港・瀬戸内工廠', '呉', 'JP', 34.22, 132.52, 'zone_home_islands', 1, 'major_island', 'airfield', 4, 5, true, [160, 280, 210, 220, 230], ['osaka', 'yokosuka', 'ube', 'sasebo', 'maizuru', 'shanghai'], { refinery: 1, steelWorks: 1, ammoFactory: 3, militaryFactory: 3, civilianFactory: 1 }],
    ['ube', '宇部・徳山燃料廠（周防灘）', '宇部', 'JP', 33.95, 131.25, 'zone_home_islands', 3, 'major_island', 'airfield', 2, 3, false, [180, 120, 160, 180, 220], ['kure', 'kitakyushu'], { refinery: 2, syntheticFuel: 2, cementPlant: 3, civilianFactory: 1 }],
    ['kitakyushu', '北九州工業地帯・八幡製鉄所', '北九州', 'JP', 33.88, 130.82, 'zone_home_islands', 2, 'major_island', 'airfield', 3, 4, true, [170, 240, 210, 210, 240], ['ube', 'sasebo', 'busan'], { syntheticFuel: 1, steelWorks: 4, aluminumSmelter: 1, ammoFactory: 2, cementPlant: 2, militaryFactory: 3, civilianFactory: 2 }],
    ['sasebo', '佐世保軍港', '佐世保', 'JP', 33.16, 129.72, 'zone_east_china_sea', 1, 'major_island', 'airfield', 4, 4, true, [115, 175, 170, 180, 160], ['kitakyushu', 'kure', 'busan', 'shanghai', 'naha', 'takao_tw'], { steelWorks: 1, ammoFactory: 2, militaryFactory: 1, civilianFactory: 1 }],
    ['maizuru', '舞鶴軍港・日本海要港', '舞鶴', 'JP', 35.52, 135.33, 'zone_sea_of_japan', 2, 'major_island', 'airfield', 3, 4, true, [110, 150, 160, 170, 150], ['osaka', 'kure', 'niigata', 'ominato', 'busan', 'seishin'], { ammoFactory: 1, militaryFactory: 1, civilianFactory: 1 }],
    ['niigata', '新潟港（北陸・日本海貿易港）', '新潟', 'JP', 37.92, 139.04, 'zone_sea_of_japan', 3, 'major_island', 'airfield', 2, 3, false, [110, 100, 220, 210, 130], ['maizuru', 'ominato'], { oilField: 1, refinery: 2, aluminumSmelter: 1 }],
    ['kamaishi', '釜石製鉄所・三陸要港', '釜石', 'JP', 39.27, 141.88, 'zone_home_islands', 3, 'major_island', 'seaplane', 2, 3, false, [95, 130, 140, 160, 150], ['tokyo', 'ominato'], { ironMine: 2, steelWorks: 2, cementPlant: 1, civilianFactory: 1 }],
    ['ominato', '大湊要港・津軽防備隊', '大湊', 'JP', 41.24, 141.12, 'zone_kurils', 2, 'major_island', 'airfield', 3, 3, false, [95, 120, 140, 150, 110], ['yokosuka', 'kamaishi', 'niigata', 'maizuru', 'muroran'], { ammoFactory: 1, civilianFactory: 1 }],
    ['muroran', '室蘭製鉄所・夕張炭鉱（北海道）', '室蘭', 'JP', 42.32, 140.98, 'zone_kurils', 2, 'major_island', 'airfield', 2, 4, false, [150, 160, 210, 200, 180], ['ominato'], { syntheticFuel: 2, ironMine: 1, steelWorks: 3, ammoFactory: 1, cementPlant: 1, militaryFactory: 1, civilianFactory: 1 }],
    ['paramushiro', '幌筵島・千島前進基地', '幌筵', 'JP', 50.35, 155.90, 'zone_kurils', 3, 'medium_island', 'airfield', 2, 2, false, [40, 55, 45, 65, 40], ['attu'], {}],
    ['naha', '那覇・中城湾泊地（沖縄）', '那覇', 'JP', 26.21, 127.68, 'zone_east_china_sea', 2, 'medium_island', 'airfield', 3, 3, false, [55, 70, 65, 65, 60], ['sasebo', 'shanghai', 'takao_tw', 'chichijima', 'miyako'], {}],
    ['miyako', '宮古島・平良泊地（宮古群島）', '宮古島', 'JP', 24.80, 125.28, 'zone_east_china_sea', 3, 'small_island', 'airfield', 2, 1, false, [15, 15, 25, 25, 15], ['naha', 'ishigaki'], {}],
    ['ishigaki', '石垣島・石垣港（八重山群島）', '石垣島', 'JP', 24.34, 124.16, 'zone_east_china_sea', 3, 'small_island', 'airfield', 2, 1, false, [10, 10, 20, 20, 10], ['miyako', 'taipei'], {}],
    ['chichijima', '父島・小笠原要塞', '父島', 'JP', 27.09, 142.19, 'zone_marianas', 3, 'small_island', 'seaplane', 2, 2, false, [55, 70, 65, 75, 55], ['yokosuka', 'naha', 'saipan'], {}],
    ['iwo_jima', '硫黄島航空基地', '硫黄島', 'JP', 24.78, 141.32, 'zone_marianas', 3, 'small_island', 'airfield', 1, 1, false, [40, 55, 45, 40, 45], ['chichijima', 'saipan'], {}],
    ['busan', '釜山・鎮海要港（朝鮮南端）', '釜山', 'JP', 35.10, 129.04, 'zone_sea_of_japan', 1, 'major_island', 'airfield', 3, 4, false, [115, 145, 220, 180, 140], ['kitakyushu', 'sasebo', 'maizuru', 'dalian', 'mokpo'], { civilianFactory: 2, cementPlant: 1 }],
    ['keijo', '京城（朝鮮総督府・朝鮮軍司令部）', '京城', 'JP', 37.52, 126.85, 'zone_yellow_sea', 2, 'major_island', 'airfield', 3, 0, false, [110, 150, 240, 200, 160], [], { ammoFactory: 1, militaryFactory: 2, civilianFactory: 1, cementPlant: 1 }],
    ['pyongyang', '平壌・鎮南浦・兼二浦（大同江工業圏）', '平壌', 'JP', 38.95, 125.62, 'zone_yellow_sea', 2, 'major_island', 'airfield', 3, 3, false, [120, 170, 210, 190, 170], ['keijo', 'dalian', 'anzan'], { syntheticFuel: 1, steelWorks: 1, aluminumSmelter: 1, ammoFactory: 2, militaryFactory: 2, civilianFactory: 1 }],
    ['konan', '興南（朝鮮窒素・軽金属）', '興南', 'JP', 39.84, 127.54, 'zone_sea_of_japan', 2, 'major_island', 'airfield', 2, 3, false, [140, 160, 170, 190, 160], ['keijo', 'seishin'], { syntheticFuel: 2, aluminumSmelter: 3, ammoFactory: 1, civilianFactory: 1 }],
    ['seishin', '清津港（北鮮重工業）', '清津', 'JP', 41.79, 129.78, 'zone_sea_of_japan', 2, 'major_island', 'airfield', 2, 4, false, [130, 150, 160, 180, 150], ['konan', 'maizuru'], { ironMine: 3, steelWorks: 2, syntheticFuel: 1, civilianFactory: 1 }],
    ['dalian', '大連・旅順要港（関東州）', '大連', 'MAN', 38.92, 121.63, 'zone_yellow_sea', 1, 'major_island', 'airfield', 3, 4, true, [140, 190, 240, 180, 210], ['busan', 'incheon', 'pyongyang', 'tianjin', 'qingdao'], { refinery: 1, steelWorks: 1, ammoFactory: 1, cementPlant: 2, militaryFactory: 2, civilianFactory: 3 }],
    ['anzan', '鞍山（昭和製鋼所）', '鞍山', 'MAN', 41.11, 122.99, 'zone_manchuria', 2, 'major_island', 'airfield', 1, 0, false, [140, 180, 190, 170, 180], [], { ironMine: 2, steelWorks: 3, cementPlant: 1, civilianFactory: 1 }],
    ['mukden', '奉天（奉天陸軍造兵廠・満州重工業）', '奉天', 'MAN', 41.80, 123.43, 'zone_manchuria', 2, 'major_island', 'airfield', 3, 0, false, [150, 230, 240, 190, 200], [], { steelWorks: 1, aluminumSmelter: 1, ammoFactory: 3, militaryFactory: 4, civilianFactory: 1 }],
    ['fushun', '撫順（撫順炭鉱・人造石油工場）', '撫順', 'MAN', 41.88, 123.92, 'zone_manchuria', 3, 'major_island', 'emergency', 1, 0, false, [220, 110, 160, 160, 150], [], { syntheticFuel: 4, aluminumSmelter: 1, cementPlant: 1 }],
    ['hsinking', '新京（満州国首都・中枢行政）', '新京', 'MAN', 43.88, 125.32, 'zone_manchuria', 1, 'major_island', 'airfield', 3, 0, false, [130, 160, 260, 190, 210], [], { ammoFactory: 1, militaryFactory: 2, civilianFactory: 2, cementPlant: 1 }],
    ['harbin', 'ハルビン（北満鉄道ハブ・穀倉）', 'ハルビン', 'MAN', 45.75, 126.65, 'zone_manchuria', 2, 'major_island', 'airfield', 3, 0, false, [110, 130, 300, 210, 160], [], { militaryFactory: 1, civilianFactory: 2 }],
    ['botanko', '牡丹江（東満国境要塞・林産）', '牡丹江', 'MAN', 44.58, 129.60, 'zone_manchuria', 3, 'major_island', 'airfield', 2, 0, false, [85, 115, 180, 170, 130], [], { civilianFactory: 1 }],
    ['vladivostok', 'ウラジオストク（太平洋艦隊司令部・要塞）', 'ウラジオストク', 'SU', 43.12, 131.89, 'zone_sea_of_japan', 1, 'major_island', 'airfield', 3, 4, true, [135, 175, 205, 185, 165], ['maizuru', 'petropavlovsk'], { ammoFactory: 1, militaryFactory: 1, civilianFactory: 2, cementPlant: 1 }],
    ['khabarovsk', 'ハバロフスク（極東軍司令部・シベリア鉄道・アムール川河川港）', 'ハバロフスク', 'SU', 48.48, 135.07, 'zone_manchuria', 2, 'major_island', 'airfield', 3, 1, false, [110, 155, 215, 195, 180], [], { ammoFactory: 1, militaryFactory: 2, civilianFactory: 2 }],
    ['chita', 'チタ（ザバイカル軍管区・シベリア鉄道）', 'チタ', 'SU', 52.03, 113.50, 'zone_manchuria', 2, 'major_island', 'airfield', 2, 0, false, [55, 80, 70, 70, 60], [], { militaryFactory: 1, civilianFactory: 1 }], // 判断2: チタ弾薬は地図外（ウラル等）生産＋鉄道流入へ寄せ、極東の名目弾薬を削減
    ['petropavlovsk', 'ペトロパブロフスク（カムチャツカ軍港）', 'ペトロパブロフスク', 'SU', 53.02, 158.65, 'zone_kurils', 3, 'major_island', 'airfield', 1, 2, false, [80, 90, 180, 180, 110], ['vladivostok', 'paramushiro'], {}], // 判断2: 辺境小港の民需名目を削減
    ['tsitsihar', 'チチハル（西満戦略拠点・嫩江沿岸）', 'チチハル', 'MAN', 47.35, 123.92, 'zone_manchuria', 3, 'major_island', 'airfield', 2, 0, false, [80, 100, 190, 160, 110], [], { civilianFactory: 1 }],

    // === 中国大陸・ビルマ国境拠点（華北・華中・華南・西北・西南） ===
    ['jinzhou', '錦州（遼西回廊・満州西端）', '錦州', 'MAN', 41.10, 121.13, 'zone_manchuria', 3, 'major_island', 'airfield', 1, 1, false, [70, 100, 150, 140, 90], ['dalian'], { civilianFactory: 1 }],
    ['chengde', '承徳（熱河省都・長城北側）', '承徳', 'MAN', 40.95, 117.96, 'zone_manchuria', 3, 'major_island', 'airfield', 1, 0, false, [45, 80, 130, 120, 65], [], { civilianFactory: 1 }],
    ['shanhaiguan', '山海関・秦皇島（長城東端・関門）', '山海関', 'CN', 40.00, 119.77, 'zone_yellow_sea', 3, 'major_island', 'airfield', 1, 2, false, [60, 90, 150, 140, 80], ['dalian', 'qingdao'], { civilianFactory: 1 }],
    ['zhangjiakou', '張家口（察哈爾・平綏線要衝）', '張家口', 'CN', 40.82, 114.89, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [50, 90, 150, 140, 75], [], {}],
    ['baotou', '包頭（綏遠・平綏線終着）', '包頭', 'CN', 40.66, 109.84, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [35, 65, 105, 100, 55], [], {}],
    ['kaifeng', '開封（河南・隴海線）', '開封', 'CN', 34.80, 114.31, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [50, 90, 175, 155, 75], [], {}],
    ['beiping', '北平（平津政治・交通中枢）', '北平', 'CN', 39.90, 116.40, 'zone_yellow_sea', 1, 'major_island', 'airfield', 2, 0, false, [25, 40, 140, 120, 30], [], { ironMine: 1, ammoFactory: 1, civilianFactory: 1 }],
    ['tangshan', '唐山・開灤炭鉱・啓新洋灰（冀東工業都市）', '唐山', 'CN', 39.63, 118.18, 'zone_yellow_sea', 3, 'major_island', 'airfield', 1, 0, false, [20, 25, 35, 35, 30], [], { cementPlant: 1 }],
    ['tianjin', '天津・塘沽（華北最大の海港・租界）', '天津', 'CN', 39.13, 117.20, 'zone_yellow_sea', 1, 'major_island', 'airfield', 2, 3, false, [70, 90, 160, 140, 80], ['dalian', 'qingdao'], { civilianFactory: 3 }],
    ['taiyuan', '太原（山西兵工廠・鉄鉱地帯）', '太原', 'CN', 37.87, 112.55, 'zone_china_inland', 2, 'major_island', 'airfield', 2, 0, false, [60, 120, 140, 140, 85], [], { ironMine: 1, steelWorks: 1, ammoFactory: 2, militaryFactory: 1, civilianFactory: 1 }],
    ['qingdao', '青島・膠州湾泊地', '青島', 'CN', 36.07, 120.38, 'zone_yellow_sea', 2, 'major_island', 'airfield', 2, 4, false, [75, 100, 150, 140, 95], ['dalian', 'tianjin', 'shanghai', 'lianyungang', 'mokpo'], { civilianFactory: 2 }],
    ['xuzhou', '徐州（隴海・津浦線戦略十字路）', '徐州', 'CN', 34.26, 117.18, 'zone_china_inland', 2, 'major_island', 'airfield', 2, 0, false, [35, 70, 150, 120, 55], [], { civilianFactory: 1 }],
    ['lianyungang', '連雲港・海州（隴海線東端港）', '連雲港', 'CN', 34.75, 119.45, 'zone_yellow_sea', 3, 'major_island', 'airfield', 1, 2, false, [20, 25, 40, 40, 25], ['qingdao', 'shanghai'], {}],
    ['shanghai', '上海・舟山泊地', '上海', 'JP', 31.28, 121.62, 'zone_east_china_sea', 1, 'major_island', 'airfield', 4, 5, true, [110, 150, 200, 180, 150], ['sasebo', 'qingdao', 'hangzhou', 'naha', 'takao_tw', 'lianyungang'], { refinery: 1, ammoFactory: 1, militaryFactory: 2, civilianFactory: 3, cementPlant: 1 }],
    ['hangzhou', '杭州・寧波（浙江沿岸要港）', '杭州', 'CN', 30.25, 120.16, 'zone_east_china_sea', 2, 'major_island', 'airfield', 2, 3, false, [65, 90, 170, 160, 85], ['shanghai', 'fuzhou'], { militaryFactory: 1, civilianFactory: 1 }],
    ['nanjing', '南京・長江要衝', '南京', 'CN', 32.06, 118.79, 'zone_china_inland', 1, 'major_island', 'airfield', 3, 3, false, [60, 110, 180, 170, 90], ['shanghai'], { ammoFactory: 1, militaryFactory: 1, civilianFactory: 2 }],
    ['nanchang', '南昌（江西省都・贛江沿岸）', '南昌', 'CN', 28.68, 115.88, 'zone_china_inland', 2, 'major_island', 'airfield', 2, 0, false, [30, 60, 120, 100, 45], [], { civilianFactory: 1 }],
    ['jiujiang', '九江（長江・鄱陽湖口河川港）', '九江', 'CN', 29.71, 116.00, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 2, false, [25, 35, 60, 60, 30], [], {}],
    ['wuhan', '武漢・漢口・大冶鉄山', '武漢', 'CN', 30.58, 114.27, 'zone_china_inland', 1, 'major_island', 'airfield', 3, 3, false, [55, 105, 175, 165, 80], ['chongqing'], { ironMine: 2, ammoFactory: 2, militaryFactory: 1, civilianFactory: 2 }],
    ['changsha', '長沙（湖南穀倉・粤漢線）', '長沙', 'CN', 28.22, 112.94, 'zone_china_inland', 2, 'major_island', 'airfield', 3, 0, false, [50, 90, 220, 160, 70], [], { ammoFactory: 1, civilianFactory: 1 }],
    ['chongqing', '重慶（国民政府戦時首都）', '重慶', 'CN', 29.56, 106.55, 'zone_china_inland', 2, 'major_island', 'airfield', 3, 2, false, [55, 120, 190, 180, 85], ['wuhan'], { ammoFactory: 2, militaryFactory: 2, civilianFactory: 2 }],
    ['yanan', '延安（陝甘寧辺区根拠地）', '延安', 'CCP', 36.59, 109.49, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [35, 85, 130, 120, 50], [], { ammoFactory: 1, civilianFactory: 1, militaryFactory: 1 }],
    ['xian', '西安（陝西省都・関中）', '西安', 'CN', 34.26, 108.94, 'zone_china_inland', 2, 'major_island', 'airfield', 3, 0, false, [35, 70, 120, 105, 55], [], { ammoFactory: 1, civilianFactory: 1 }],
    ['hanzhong', '漢中・南鄭（漢水上流・秦嶺南麓）', '漢中', 'CN', 33.07, 107.02, 'zone_china_inland', 3, 'major_island', 'airfield', 2, 0, false, [20, 30, 55, 50, 25], [], {}],
    ['lanzhou', '蘭州（甘粛省都・黄河上流）', '蘭州', 'CN', 36.06, 103.83, 'zone_china_inland', 2, 'major_island', 'airfield', 1, 0, false, [55, 80, 115, 115, 50], [], { civilianFactory: 1 }],
    ['yumen', '玉門（河西回廊西部）', '玉門', 'CN', 39.88, 97.03, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [10, 10, 15, 15, 15], [], { oilField: 1, refinery: 1 }],
    ['fuzhou', '福州（福建省都・閩江口）', '福州', 'CN', 26.07, 119.30, 'zone_east_china_sea', 3, 'major_island', 'airfield', 1, 2, false, [25, 40, 85, 85, 40], ['hangzhou', 'takao_tw', 'xiamen'], { civilianFactory: 1 }],
    ['xiamen', '厦門（福建南部・条約港）', '厦門', 'CN', 24.48, 118.09, 'zone_east_china_sea', 3, 'medium_island', 'airfield', 1, 3, false, [35, 40, 55, 55, 35], ['fuzhou', 'shantou', 'takao_tw', 'hong_kong'], {}],
    ['guangzhou', '広州・黄埔（華南中枢・粤漢線起点）', '広州', 'CN', 23.13, 113.26, 'zone_south_china_sea', 1, 'major_island', 'airfield', 3, 4, false, [60, 95, 130, 115, 70], ['hong_kong', 'haiphong', 'haikou'], { ammoFactory: 1, militaryFactory: 1, civilianFactory: 2 }],
    ['haikou', '海口（海南島北端・島都）', '海口', 'CN', 20.03, 110.32, 'zone_south_china_sea', 3, 'major_island', 'airfield', 2, 2, false, [20, 20, 35, 30, 20], ['sanya', 'guangzhou', 'zhanjiang', 'hong_kong'], {}],
    ['sanya', '三亜・楡林湾（海南島南端泊地）', '三亜', 'CN', 18.22, 109.57, 'zone_south_china_sea', 3, 'major_island', 'airfield', 2, 1, false, [15, 15, 25, 25, 15], ['haikou', 'guangzhou', 'cam_ranh'], {}],
    ['nanning', '南寧・鎮南関（広西・仏印国境）', '南寧', 'CN', 22.82, 108.32, 'zone_china_inland', 2, 'major_island', 'airfield', 2, 1, false, [50, 85, 150, 150, 70], [], { civilianFactory: 1 }], // 邕江の河川港Lv1（百色追加に伴い明示、中国本土推し8件2027-01-01）
    ['jinan', '済南（山東省都・津浦膠済線）', '済南', 'CN', 36.65, 116.99, 'zone_china_inland', 2, 'major_island', 'airfield', 2, 0, false, [60, 95, 190, 160, 80], [], { ammoFactory: 1, civilianFactory: 1 }],
    ['shijiazhuang', '石家荘（平漢・正太線要衝）', '石家荘', 'CN', 38.04, 114.51, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [55, 90, 170, 150, 75], [], {}],
    ['zhengzhou', '鄭州（平漢・隴海線十字路）', '鄭州', 'CN', 34.75, 113.63, 'zone_china_inland', 2, 'major_island', 'airfield', 2, 0, false, [55, 95, 200, 165, 80], [], { ammoFactory: 1, civilianFactory: 1 }],
    ['luoyang', '洛陽（隴海線・河南西部）', '洛陽', 'CN', 34.62, 112.45, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [50, 85, 175, 150, 70], [], {}],
    ['datong', '大同（山西北部・平綏線）', '大同', 'CN', 40.08, 113.30, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [55, 100, 150, 140, 75], [], {}],
    ['chengdu', '成都（四川省都）', '成都', 'CN', 30.67, 104.06, 'zone_china_inland', 2, 'major_island', 'airfield', 2, 0, false, [55, 100, 210, 175, 80], [], { ammoFactory: 1, militaryFactory: 1, civilianFactory: 2 }],
    ['guiyang', '貴陽（貴州省都・滇黔公路）', '貴陽', 'CN', 26.65, 106.63, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [45, 80, 160, 145, 65], [], {}],
    ['guilin', '桂林（広西・湘桂線）', '桂林', 'CN', 25.27, 110.29, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [50, 85, 175, 155, 70], [], {}],
    ['liuzhou', '柳州（広西・黔桂線）', '柳州', 'CN', 24.33, 109.43, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [50, 85, 170, 150, 70], [], {}],
    ['shantou', '汕頭（広東東部沿岸港）', '汕頭', 'CN', 23.35, 116.68, 'zone_south_china_sea', 3, 'major_island', 'airfield', 1, 2, false, [60, 85, 160, 145, 75], ['xiamen', 'guangzhou'], {}],
    ['kunming', '昆明（雲南・滇緬公路終着拠点）', '昆明', 'CN', 25.04, 102.71, 'zone_china_inland', 2, 'major_island', 'airfield', 4, 0, false, [45, 70, 120, 110, 55], [], { ammoFactory: 2, militaryFactory: 2, civilianFactory: 2 }],
    ['lashio', 'ラシオ（ビルマ鉄道終点・滇緬公路起点）', 'ラシオ', 'UK', 22.94, 97.75, 'zone_indian_ocean', 3, 'major_island', 'airfield', 2, 0, false, [75, 95, 150, 140, 80], [], {}],

    // === 拠点拡充（中国12・満州8・ソ連7・南樺太1） ===
    ['hefei', '合肥（安徽・淮南炭鉱圏）', '合肥', 'CN', 31.86, 117.28, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [30, 60, 120, 110, 50], [], { civilianFactory: 1 }],
    ['xiangyang', '襄陽（漢水・鄂西北要衝）', '襄陽', 'CN', 32.01, 112.12, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 1, false, [45, 85, 160, 150, 65], [], { civilianFactory: 1 }],
    ['yichang', '宜昌（長江三峡入口・川江門戸）', '宜昌', 'CN', 30.69, 111.29, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 2, false, [45, 85, 150, 150, 65], [], { civilianFactory: 1 }], // 重慶への旧直通海路は万県分割で廃止（監査2027-01-01）
    ['hengyang', '衡陽（湘南・粤漢湘桂分岐）', '衡陽', 'CN', 26.90, 112.57, 'zone_china_inland', 2, 'major_island', 'airfield', 1, 0, false, [50, 95, 190, 160, 70], [], { civilianFactory: 2 }],
    ['shaoguan', '韶関（粤北・粤漢線山地門戸）', '韶関', 'CN', 24.81, 113.59, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [45, 80, 145, 140, 65], [], {}],
    ['ganzhou', '贛州（江西南部・贛江上流）', '贛州', 'CN', 25.83, 114.93, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [45, 80, 155, 145, 65], [], {}],
    ['wenzhou', '温州（浙江南部沿岸港）', '温州', 'CN', 27.99, 120.70, 'zone_east_china_sea', 3, 'major_island', 'airfield', 1, 2, false, [55, 80, 150, 145, 70], ['hangzhou', 'fuzhou'], {}],
    ['baoji', '宝鶏（関中西部・隴海線西進拠点）', '宝鶏', 'CN', 34.36, 107.24, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [45, 85, 150, 140, 65], [], {}],
    ['yinchuan', '銀川（寧夏・黄河上流）', '銀川', 'CN', 38.49, 106.23, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [40, 80, 145, 135, 60], [], {}],
    ['urumqi', '迪化（新疆省都）', '迪化', 'CN', 43.83, 87.62, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [45, 90, 140, 130, 65], [], { civilianFactory: 1 }],
    ['dali', '大理（雲南西部・滇西の要衝）', '大理', 'CN', 25.61, 100.27, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [25, 55, 100, 95, 40], [], {}],
    ['baoshan', '保山（滇西・怒江東岸）', '保山', 'CN', 25.11, 99.16, 'zone_china_inland', 3, 'major_island', 'airfield', 2, 0, false, [15, 25, 45, 45, 20], [], {}],
    ['zhanjiang', '広州湾（仏租借地）', '広州湾', 'FR', 21.27, 110.36, 'zone_south_china_sea', 3, 'major_island', 'airfield', 1, 2, false, [55, 80, 145, 140, 70], ['guangzhou', 'haiphong'], { civilianFactory: 1 }],
    ['jilin', '吉林（松花江・京図線）', '吉林', 'MAN', 43.84, 126.55, 'zone_manchuria', 2, 'major_island', 'airfield', 1, 0, false, [70, 100, 190, 160, 100], [], { civilianFactory: 1 }],
    ['jiamusi', '佳木斯（三江平原・松花江下流）', '佳木斯', 'MAN', 46.81, 130.32, 'zone_manchuria', 3, 'major_island', 'airfield', 1, 1, false, [60, 90, 200, 160, 80], [], { civilianFactory: 1 }],
    ['yanji', '延吉（間島・図們江国境）', '延吉', 'MAN', 42.89, 129.51, 'zone_manchuria', 3, 'major_island', 'airfield', 1, 0, false, [50, 90, 150, 145, 70], [], { civilianFactory: 1 }],
    ['tonghua', '通化（東辺道・鴨緑江上流）', '通化', 'MAN', 41.73, 125.94, 'zone_manchuria', 3, 'major_island', 'airfield', 1, 0, false, [55, 95, 160, 150, 75], [], { civilianFactory: 1 }],
    ['chifeng', '赤峰（熱河東部・草原門戸）', '赤峰', 'MAN', 42.26, 118.89, 'zone_manchuria', 3, 'major_island', 'airfield', 1, 0, false, [45, 85, 155, 140, 65], [], { civilianFactory: 1 }],
    ['hailar', 'ハイラル（呼倫貝爾・西満国境）', 'ハイラル', 'MAN', 49.21, 119.77, 'zone_manchuria', 2, 'major_island', 'airfield', 1, 0, false, [50, 95, 160, 150, 70], [], {}],
    ['andong', '安東（鴨緑江口・安奉線）', '安東', 'MAN', 40.13, 124.35, 'zone_yellow_sea', 2, 'major_island', 'airfield', 1, 2, false, [70, 110, 190, 160, 100], ['dalian', 'pyongyang'], { civilianFactory: 1 }],
    ['yingkou', '営口（遼河口港）', '営口', 'MAN', 40.67, 122.24, 'zone_yellow_sea', 3, 'major_island', 'airfield', 1, 2, false, [65, 95, 180, 155, 90], ['dalian'], { civilianFactory: 1 }],
    ['ussuriysk', 'ヴォロシーロフ（沿海州内陸・ウスリー線）', 'ヴォロシーロフ', 'SU', 43.80, 131.95, 'zone_manchuria', 3, 'major_island', 'airfield', 2, 0, false, [55, 90, 169, 159, 70], [], { militaryFactory: 1, civilianFactory: 1 }],
    ['blagoveshchensk', 'ブラゴヴェシチェンスク（アムール川国境）', 'ブラゴヴェシチェンスク', 'SU', 50.26, 127.54, 'zone_manchuria', 3, 'major_island', 'airfield', 1, 1, false, [60, 100, 180, 165, 80], [], { civilianFactory: 1 }],
    ['svobodny', 'スヴォボードヌイ（シベリア鉄道・アムール支線）', 'スヴォボードヌイ', 'SU', 51.38, 128.13, 'zone_manchuria', 3, 'major_island', 'airfield', 1, 0, false, [55, 95, 165, 155, 75], [], { civilianFactory: 1 }],
    ['ulan_ude', 'ウラン・ウデ（バイカル東岸・シベリア鉄道）', 'ウラン・ウデ', 'SU', 51.83, 107.61, 'zone_manchuria', 3, 'major_island', 'airfield', 1, 0, false, [70, 110, 190, 170, 95], [], { militaryFactory: 1, civilianFactory: 1 }],
    ['irkutsk', 'イルクーツク（東シベリア中枢）', 'イルクーツク', 'SU', 52.29, 104.28, 'zone_manchuria', 2, 'major_island', 'airfield', 2, 0, false, [90, 140, 230, 200, 130], [], { ammoFactory: 1, militaryFactory: 1, civilianFactory: 2 }],
    // クラスノヤルスク追加（374→375、2027-01-01。docs/krasnoyarsk-base-addition-2027-01-01.md）。
    // エニセイ川河川港Lv1・上流区分（下流側に拠点が無いため河川辺は張らない単独河川港。
    // フェアバンクス型）。飛行場Lv2・潜在上限Lv3（ALSIB終点、1942年秋にLv3化）、
    // 港上限Lv2。総量は相殺なしの純増（本人が許可）。西側（西方シベリア）へは辺を張らない。
    ['krasnoyarsk', 'クラスノヤルスク（エニセイ川・シベリア鉄道結節）', 'クラスノヤルスク', 'SU', 56.02, 92.87, 'zone_manchuria', 2, 'major_island', 'airfield', 2, 1, false, [85, 130, 210, 185, 140], [], { militaryFactory: 1, civilianFactory: 2 }],
    // 拠点追加第1段階（375→382、2027-01-01。docs/base-addition-stage1-2027-01-01.md）。
    // シベリア鉄道西部3件（tier2）とALSIB経路・マガダン・ヤクーツク（tier3）。
    // 総量は相殺なし純増（本人判断）。tier3は工業ゼロ。河川港3件は下流拠点なしの単独河川港。
    ['novosibirsk', 'ノボシビルスク（オビ川・シベリア鉄道結節）', 'ノボシビルスク', 'SU', 55.03, 82.92, 'zone_manchuria', 2, 'major_island', 'airfield', 2, 1, false, [100, 150, 260, 230, 160], ['barnaul'], { militaryFactory: 1, civilianFactory: 2 }],
    ['omsk', 'オムスク（イルティシュ川・シベリア鉄道結節）', 'オムスク', 'SU', 54.99, 73.37, 'zone_manchuria', 2, 'major_island', 'airfield', 2, 1, false, [90, 135, 220, 195, 145], [], { militaryFactory: 1, civilianFactory: 2 }],
    ['kemerovo', 'ケメロヴォ（クズバス炭田・スターリンスク集約）', 'ケメロヴォ', 'SU', 55.35, 86.08, 'zone_manchuria', 2, 'major_island', 'airfield', 1, 0, false, [75, 105, 175, 155, 115], [], { militaryFactory: 1, civilianFactory: 1 }],
    ['magadan', 'マガダン（ダリストロイ・コリマ金鉱玄関口）', 'マガダン', 'SU', 59.56, 150.80, 'zone_kurils', 3, 'major_island', 'airfield', 1, 2, false, [15, 25, 45, 45, 20], ['okha', 'petropavlovsk'], {}],
    ['yakutsk', 'ヤクーツク（レナ川港・ALSIB司令部）', 'ヤクーツク', 'SU', 62.03, 129.73, 'zone_manchuria', 3, 'major_island', 'airfield', 1, 1, false, [20, 30, 60, 60, 30], [], {}],
    ['anadyr', 'アナディリ（チュクチ・ALSIB予備飛行場）', 'アナディリ', 'SU', 64.73, 177.51, 'zone_kurils', 3, 'major_island', 'airfield', 0, 1, false, [5, 10, 20, 20, 10], ['nome', 'attu'], {}],
    ['nome', 'ノーム（アラスカ西部・ALSIB最終給油地）', 'ノーム', 'US', 64.50, -165.41, 'zone_aleutians', 3, 'major_island', 'airfield', 0, 1, false, [10, 15, 25, 25, 15], ['anadyr', 'dutch_harbor'], {}],
    // 拠点追加第2段階（382→392、2027-01-01。docs/base-addition-stage2-2027-01-01.md）。
    // 中央アジア4件・タヒチ・カルグーリー・ジェラルトン・パトナ・クリスマス島（太平洋）・
    // カブール。総量は相殺なし純増。tier3は工業ゼロ。人口は1935年概数。
    ['barnaul', 'バルナウル（アルタイ・オビ川・アルタイ鉄道）', 'バルナウル', 'SU', 53.35, 83.77, 'zone_manchuria', 3, 'major_island', 'airfield', 1, 1, false, [60, 85, 150, 135, 95], ['novosibirsk'], {}],
    ['karaganda', 'カラガンダ（カザフ炭田）', 'カラガンダ', 'SU', 49.80, 73.09, 'zone_manchuria', 2, 'major_island', 'airfield', 1, 0, false, [75, 105, 175, 155, 115], [], { civilianFactory: 1 }],
    ['alma_ata', 'アルマ・アタ（カザフ自治共和国首都）', 'アルマ・アタ', 'SU', 43.24, 76.89, 'zone_manchuria', 2, 'major_island', 'airfield', 2, 0, false, [80, 120, 210, 185, 140], [], { civilianFactory: 1 }],
    ['tashkent', 'タシュケント（中央アジア最大都市・綿花と鉄道の結節）', 'タシュケント', 'SU', 41.31, 69.24, 'zone_manchuria', 2, 'major_island', 'airfield', 2, 0, false, [100, 150, 260, 230, 160], [], { militaryFactory: 1, civilianFactory: 2 }],
    ['tahiti', 'タヒチ・パペーテ（仏領オセアニア都）', 'タヒチ', 'FR', -17.54, -149.57, 'zone_south_pacific', 3, 'medium_island', 'seaplane', 1, 2, false, [30, 40, 60, 55, 35], ['pago_pago', 'christmas_island'], {}],
    ['kalgoorlie', 'カルグーリー（西豪州金鉱都市）', 'カルグーリー', 'AU', -30.75, 121.47, 'zone_indian_ocean', 3, 'major_island', 'airfield', 1, 0, false, [20, 25, 40, 40, 25], [], {}],
    ['geraldton', 'ジェラルトン（西豪州沿岸港）', 'ジェラルトン', 'AU', -28.78, 114.60, 'zone_indian_ocean', 3, 'major_island', 'airfield', 1, 2, false, [25, 30, 50, 45, 30], ['fremantle', 'port_hedland'], {}],
    ['patna', 'パトナ（ビハール・オリッサ州都・ガンジス川沿い）', 'パトナ', 'UK', 25.61, 85.14, 'zone_indian_ocean', 3, 'major_island', 'airfield', 1, 1, false, [55, 75, 140, 125, 80], ['calcutta'], {}],
    ['christmas_island', 'クリスマス島（太平洋・英領ギルバート・エリス諸島、環礁）', 'クリスマス島', 'UK', 1.87, -157.40, 'zone_central_pacific', 3, 'atoll', 'seaplane', 0, 1, false, [15, 20, 30, 30, 15], ['palmyra', 'tahiti'], {}],
    ['kabul', 'カブール（アフガニスタン首都）', 'カブール', 'NEUTRAL', 34.53, 69.17, 'zone_indian_ocean', 3, 'major_island', 'airfield', 1, 0, false, [40, 55, 90, 85, 50], [], {}],
    ['komsomolsk', 'コムソモリスク・ナ・アムーレ（造船建設地）', 'コムソモリスク', 'SU', 50.55, 137.01, 'zone_manchuria', 3, 'major_island', 'airfield', 1, 1, false, [45, 80, 160, 155, 75], ['nikolaevsk'], { civilianFactory: 1 }],
    ['nikolaevsk', 'ニコラエフスク・ナ・アムーレ（アムール河口港）', 'ニコラエフスク', 'SU', 53.14, 140.73, 'zone_kurils', 3, 'major_island', 'airfield', 1, 2, false, [25, 50, 119, 119, 40], ['komsomolsk', 'petropavlovsk', 'okha'], {}], // 判断2: 辺境小港の民需名目を削減
    ['okha', 'オハ・モスカリヴォ（北樺太油田・日本側利権）', 'オハ', 'SU', 53.59, 142.95, 'zone_kurils', 3, 'major_island', 'airfield', 1, 1, false, [20, 20, 40, 40, 20], ['nikolaevsk'], { oilField: 1 }],
    ['toyohara', '豊原・大泊（南樺太・樺太庁）', '豊原', 'JP', 46.96, 142.73, 'zone_kurils', 3, 'major_island', 'airfield', 1, 2, false, [60, 85, 150, 155, 80], ['seishin', 'ominato'], { civilianFactory: 1 }],

    // === 拠点拡充（本土12・朝鮮9・満州9）工業・資源は集約拠点から分割し総量を抑える ===
    ['hakodate', '函館港（渡島・青函連絡・上磯セメント集約）', '函館', 'JP', 41.77, 140.73, 'zone_home_islands', 3, 'major_island', 'airfield', 1, 3, false, [70, 70, 150, 150, 70], ['ominato', 'muroran'], { civilianFactory: 1, cementPlant: 1 }],
    ['asahikawa', '旭川（上川・第7師団衛戍地）', '旭川', 'JP', 43.77, 142.36, 'zone_home_islands', 3, 'major_island', 'airfield', 1, 0, false, [50, 80, 150, 150, 60], [], { civilianFactory: 1 }],
    ['aomori', '青森港（津軽・青函連絡）', '青森', 'JP', 40.82, 140.74, 'zone_home_islands', 3, 'major_island', 'airfield', 1, 3, false, [70, 80, 150, 150, 70], ['hakodate', 'ominato'], { civilianFactory: 1 }],
    ['akita', '秋田・八橋油田（日本海沿岸）', '秋田', 'JP', 39.72, 140.10, 'zone_sea_of_japan', 3, 'major_island', 'airfield', 1, 2, false, [110, 70, 150, 150, 70], ['niigata'], { oilField: 1 }],
    ['kanazawa', '金沢（加賀・第9師団衛戍地）', '金沢', 'JP', 36.56, 136.66, 'zone_sea_of_japan', 3, 'major_island', 'airfield', 1, 1, false, [60, 90, 170, 160, 80], ['maizuru', 'niigata'], { civilianFactory: 1 }],
    ['kyoto', '京都（古都・内陸交通中枢）', '京都', 'JP', 35.01, 135.77, 'zone_home_islands', 2, 'major_island', 'airfield', 1, 0, false, [70, 100, 220, 190, 100], [], { civilianFactory: 1 }],
    ['kobe', '神戸港・川崎造船所（阪神西部）', '神戸', 'JP', 34.68, 135.19, 'zone_home_islands', 2, 'major_island', 'airfield', 2, 4, true, [120, 150, 200, 190, 150], ['osaka', 'kure'], { steelWorks: 1, militaryFactory: 1, civilianFactory: 1 }],
    ['okayama', '岡山（山陽交通・児島湾）', '岡山', 'JP', 34.66, 133.92, 'zone_home_islands', 3, 'major_island', 'airfield', 1, 2, false, [60, 90, 180, 170, 80], ['hiroshima', 'osaka'], { civilianFactory: 1 }],
    ['takamatsu', '高松（讃岐・第11師団衛戍地）', '高松', 'JP', 34.34, 134.04, 'zone_home_islands', 3, 'major_island', 'airfield', 1, 2, false, [60, 90, 160, 160, 70], ['kure', 'osaka'], { civilianFactory: 1 }],
    ['moji', '門司港（関門海峡・北九州門戸）', '門司', 'JP', 33.95, 130.96, 'zone_home_islands', 2, 'major_island', 'airfield', 1, 4, false, [100, 120, 190, 180, 120], ['kitakyushu', 'busan', 'ube'], { civilianFactory: 1 }],
    ['nagasaki', '長崎港・三菱造船所', '長崎', 'JP', 32.75, 129.87, 'zone_home_islands', 2, 'major_island', 'airfield', 1, 3, true, [90, 130, 170, 170, 110], ['sasebo', 'shanghai'], { militaryFactory: 1, civilianFactory: 1 }],
    ['kumamoto', '熊本（肥後・第6師団衛戍地）', '熊本', 'JP', 32.80, 130.71, 'zone_home_islands', 3, 'major_island', 'airfield', 1, 1, false, [60, 100, 180, 170, 80], ['kagoshima', 'nagasaki'], { civilianFactory: 1 }],
    ['incheon', '仁川港（京城外港）', '仁川', 'JP', 37.46, 126.62, 'zone_yellow_sea', 2, 'major_island', 'airfield', 1, 3, false, [80, 100, 190, 170, 100], ['dalian', 'qingdao', 'mokpo'], { civilianFactory: 1 }],
    ['daejeon', '大田（忠清・京釜湖南分岐）', '大田', 'JP', 36.35, 127.38, 'zone_yellow_sea', 3, 'major_island', 'airfield', 1, 0, false, [50, 80, 160, 150, 70], [], {}],
    ['daegu', '大邱（慶尚北道・京釜線）', '大邱', 'JP', 35.87, 128.60, 'zone_sea_of_japan', 3, 'major_island', 'airfield', 1, 0, false, [50, 80, 170, 150, 70], [], { civilianFactory: 1 }],
    ['jeonju', '全州（全羅北道）', '全州', 'JP', 35.82, 127.15, 'zone_yellow_sea', 3, 'major_island', 'airfield', 1, 0, false, [45, 75, 165, 150, 65], [], {}],
    ['gwangju', '光州（全羅南道・湖南線）', '光州', 'JP', 35.16, 126.85, 'zone_yellow_sea', 3, 'major_island', 'airfield', 1, 0, false, [30, 50, 115, 105, 45], [], { civilianFactory: 1 }],
    ['mokpo', '木浦港（全羅南道・湖南線終点）', '木浦', 'JP', 34.79, 126.39, 'zone_yellow_sea', 3, 'major_island', 'airfield', 1, 2, false, [25, 30, 55, 50, 25], ['incheon', 'qingdao', 'busan'], {}],
    ['wonsan', '元山港（朝鮮東海岸）', '元山', 'JP', 39.15, 127.44, 'zone_sea_of_japan', 3, 'major_island', 'airfield', 1, 2, false, [65, 90, 160, 160, 80], ['konan', 'maizuru'], {}],
    ['hamhung', '咸興（咸鏡南道・興南背後地）', '咸興', 'JP', 39.92, 127.54, 'zone_sea_of_japan', 3, 'major_island', 'airfield', 1, 0, false, [70, 100, 170, 160, 90], [], {}],
    ['rajin', '羅津・雄基港（北鮮国境港）', '羅津', 'JP', 42.34, 130.30, 'zone_sea_of_japan', 3, 'major_island', 'airfield', 1, 2, false, [70, 100, 150, 150, 90], ['seishin'], {}],
    ['sinuiju', '新義州（鴨緑江国境・京義線終点）', '新義州', 'JP', 40.10, 124.40, 'zone_yellow_sea', 3, 'major_island', 'airfield', 1, 1, false, [60, 90, 160, 150, 80], ['andong', 'dalian'], { civilianFactory: 1 }],
    ['benxi', '本渓湖（本渓湖煤鉄公司・鉄鉱地帯）', '本渓湖', 'MAN', 41.30, 123.77, 'zone_manchuria', 3, 'major_island', 'airfield', 1, 0, false, [90, 130, 160, 150, 110], [], { ironMine: 1, steelWorks: 1 }],
    ['fuxin', '阜新炭鉱（遼西炭田）', '阜新', 'MAN', 42.02, 121.67, 'zone_manchuria', 3, 'major_island', 'airfield', 1, 0, false, [110, 80, 150, 140, 90], [], {}],
    ['jixi', '密山炭田・鶏西街（東満炭田）', '鶏西', 'MAN', 45.30, 130.97, 'zone_manchuria', 3, 'major_island', 'airfield', 1, 0, false, [90, 80, 150, 150, 80], [], {}],
    ['heihe', '黒河（アムール川国境）', '黒河', 'MAN', 50.25, 127.53, 'zone_manchuria', 3, 'major_island', 'airfield', 1, 1, false, [50, 80, 150, 155, 70], [], {}],
    ['manzhouli', '満洲里（西満国境・外満州線）', '満洲里', 'MAN', 49.60, 117.45, 'zone_manchuria', 3, 'major_island', 'airfield', 1, 0, false, [50, 90, 150, 150, 70], [], { civilianFactory: 1 }],
    ['ulanhot', '王爺廟（興安東部）', '王爺廟', 'MAN', 46.08, 122.07, 'zone_manchuria', 3, 'major_island', 'airfield', 1, 0, false, [45, 85, 155, 145, 65], [], {}],
    ['siping', '四平街（京哈線・満州中部）', '四平街', 'MAN', 43.17, 124.35, 'zone_manchuria', 3, 'major_island', 'airfield', 1, 0, false, [60, 100, 190, 160, 90], [], { civilianFactory: 1 }],
    ['liaoyang', '遼陽（南満・満鉄沿線）', '遼陽', 'MAN', 41.27, 123.24, 'zone_manchuria', 3, 'major_island', 'airfield', 1, 0, false, [65, 100, 180, 160, 90], [], { civilianFactory: 1 }],
    ['suifenhe', '綏芬河（東満国境・浜綏線）', '綏芬河', 'MAN', 44.39, 131.16, 'zone_manchuria', 3, 'major_island', 'airfield', 1, 0, false, [50, 90, 150, 155, 70], [], {}],


    // === 拠点拡充（南方資源圏32: 蘭印9・英領マレー/ボルネオ6・ビルマ4・仏印/タイ7・フィリピン6） ===
    // 資源は既存の集約拠点（パレンバン・シンガポール等）から分割し、総量はほぼ不変
    ['jakarta', 'バタビア（蘭印総督府・タンジュンプリオク港）', 'バタビア', 'NL', -6.10, 106.85, 'zone_java_sea', 1, 'major_island', 'airfield', 3, 4, false, [60, 60, 90, 85, 10], ['singapore', 'batavia', 'semarang', 'medan', 'makassar'], { militaryFactory: 1, civilianFactory: 1 }],
    ['bandung', 'バンドン（蘭印軍司令部・アンディール飛行場）', 'バンドン', 'NL', -6.91, 107.61, 'zone_java_sea', 3, 'major_island', 'airfield', 2, 0, false, [30, 35, 50, 45, 5], [], { civilianFactory: 1 }],
    ['medan', 'メダン（北スマトラ油田・精油所）', 'メダン', 'NL', 3.59, 98.67, 'zone_malacca', 2, 'major_island', 'airfield', 2, 3, false, [60, 35, 80, 65, 30], ['singapore', 'penang', 'jakarta', 'sabang'], { oilField: 1, refinery: 1, civilianFactory: 1 }],
    ['sabang', 'サバン（ウェー島・マラッカ海峡西口給炭港）', 'サバン', 'NL', 5.89, 95.32, 'zone_malacca', 3, 'medium_island', 'airfield', 1, 2, false, [25, 15, 25, 25, 20], ['medan', 'penang', 'colombo'], {}],
    ['tarakan', 'タラカン油田（北ボルネオ東岸）', 'タラカン', 'NL', 3.30, 117.58, 'zone_java_sea', 3, 'medium_island', 'airfield', 2, 2, false, [220, 70, 90, 100, 70], ['balikpapan', 'davao', 'sandakan', 'menado'], { oilField: 2, refinery: 1 }],
    ['banjarmasin', 'バンジャルマシン（南ボルネオ・バリト川口）', 'バンジャルマシン', 'NL', -3.32, 114.59, 'zone_java_sea', 3, 'major_island', 'airfield', 1, 2, false, [40, 20, 45, 45, 40], ['balikpapan', 'soerabaja', 'makassar'], { civilianFactory: 1 }],
    ['makassar', 'マカッサル（セレベス南端・東部諸島中継港）', 'マカッサル', 'NL', -5.15, 119.43, 'zone_java_sea', 2, 'major_island', 'airfield', 2, 3, false, [55, 45, 85, 65, 40], ['soerabaja', 'jakarta', 'balikpapan', 'ambon', 'kupang'], { civilianFactory: 1 }],
    ['menado', 'メナド（セレベス北端・ミナハサ）', 'メナド', 'NL', 1.47, 124.84, 'zone_philippines', 3, 'major_island', 'airfield', 2, 2, false, [80, 85, 140, 140, 80], ['davao', 'tarakan', 'morotai', 'palau'], {}],
    ['kupang', 'クパン（ティモール島西端）', 'クパン', 'NL', -10.16, 123.58, 'zone_timor_sea', 3, 'medium_island', 'airfield', 2, 2, false, [45, 50, 75, 65, 40], ['soerabaja', 'makassar', 'darwin'], {}],
    ['ambon', 'アンボン（モルッカ諸島・水上機基地）', 'アンボン', 'NL', -3.70, 128.17, 'zone_java_sea', 3, 'medium_island', 'seaplane', 2, 2, false, [25, 25, 35, 35, 25], ['makassar', 'morotai', 'sorong', 'darwin', 'ternate'], {}],
    ['sorong', 'ソロン（ニューギニア西端・フォーゲルコップ）', 'ソロン', 'NL', -0.88, 131.25, 'zone_coral_sea', 3, 'major_island', 'seaplane', 1, 2, false, [45, 25, 35, 45, 20], ['ambon', 'palau', 'manokwari', 'ternate'], { oilField: 1 }],
    ['kuala_lumpur', 'クアラルンプール（マレー連合州都・錫鉱地帯／ジョホール・ボーキサイト集約）', 'クアラルンプール', 'UK', 3.14, 101.69, 'zone_malacca', 2, 'major_island', 'airfield', 2, 0, false, [25, 25, 50, 40, 15], [], { bauxiteMine: 1, civilianFactory: 1 }],
    ['ipoh', 'イポー（ペラ州・キンタ渓谷錫鉱）', 'イポー', 'UK', 4.60, 101.08, 'zone_malacca', 3, 'major_island', 'airfield', 1, 0, false, [70, 90, 170, 150, 85], [], { civilianFactory: 1 }],
    ['penang', 'ペナン・ジョージタウン（海峡植民地）', 'ペナン', 'UK', 5.41, 100.33, 'zone_malacca', 2, 'medium_island', 'airfield', 2, 3, false, [75, 90, 135, 120, 80], ['singapore', 'medan', 'rangoon', 'alor_setar'], { civilianFactory: 1 }],
    ['alor_setar', 'アロースター・クアラケダー（ケダー州都・ケパラバタス飛行場）', 'アロースター', 'UK', 6.12, 100.37, 'zone_malacca', 3, 'major_island', 'airfield', 1, 1, false, [20, 20, 35, 30, 20], ['penang'], {}],
    ['kuching', 'クチン（英保護国サラワク王国都）', 'クチン', 'UK', 1.55, 110.36, 'zone_java_sea', 3, 'major_island', 'airfield', 1, 2, false, [80, 85, 150, 150, 80], ['singapore', 'miri'], { civilianFactory: 1 }],
    ['miri', 'ミリ油田（サラワク・ルートン精油所）', 'ミリ', 'UK', 4.40, 113.99, 'zone_south_china_sea', 3, 'major_island', 'airfield', 1, 2, false, [145, 55, 85, 95, 60], ['kuching', 'singapore'], { oilField: 1, refinery: 1 }],
    ['sandakan', 'サンダカン（英領北ボルネオ都）', 'サンダカン', 'UK', 5.84, 118.12, 'zone_philippines', 3, 'major_island', 'airfield', 1, 2, false, [60, 65, 100, 100, 60], ['tarakan', 'davao', 'zamboanga'], { civilianFactory: 1 }],
    ['mandalay', 'マンダレー（上ビルマ・イラワジ川河川港）', 'マンダレー', 'UK', 21.96, 96.08, 'zone_indian_ocean', 2, 'major_island', 'airfield', 2, 2, false, [50, 75, 155, 120, 60], [], { civilianFactory: 1 }],
    ['myitkyina', 'ミートキーナ（ビルマ北部・カチン州）', 'ミートキーナ', 'UK', 25.38, 97.40, 'zone_indian_ocean', 3, 'major_island', 'airfield', 2, 0, false, [50, 85, 140, 140, 65], [], {}],
    ['toungoo', 'タウングー（中部ビルマ・シッタン川）', 'タウングー', 'UK', 18.93, 96.43, 'zone_indian_ocean', 3, 'major_island', 'airfield', 2, 0, false, [40, 65, 135, 115, 50], [], {}],
    ['moulmein', 'モールメイン（テナセリム・サルウィン川口）', 'モールメイン', 'UK', 16.49, 97.63, 'zone_indian_ocean', 3, 'major_island', 'airfield', 1, 2, false, [55, 65, 135, 115, 60], ['rangoon', 'tavoy'], { civilianFactory: 1 }],
    ['vientiane', 'ヴィエンチャン（仏領ラオス都・メコン川）', 'ヴィエンチャン', 'FR', 17.97, 102.63, 'zone_gulf_of_thailand', 3, 'major_island', 'airfield', 1, 0, false, [35, 60, 110, 105, 45], [], { civilianFactory: 1 }],
    ['luang_prabang', 'ルアンプラバン（ラオス王都・メコン上流）', 'ルアンプラバン', 'FR', 19.89, 102.13, 'zone_gulf_of_thailand', 3, 'major_island', 'airfield', 1, 0, false, [45, 75, 140, 140, 60], [], {}],
    ['da_nang', 'トゥーラン（ダナン・安南中部港）', 'トゥーラン', 'FR', 16.05, 108.22, 'zone_south_china_sea', 3, 'major_island', 'airfield', 2, 2, false, [50, 70, 120, 105, 60], ['haiphong', 'qui_nhon', 'hong_kong'], { civilianFactory: 1 }],
    ['chiang_mai', 'チェンマイ（シャム北部・ピン川）', 'チェンマイ', 'TH', 18.79, 98.98, 'zone_gulf_of_thailand', 3, 'major_island', 'airfield', 2, 0, false, [60, 90, 180, 155, 40], [], { civilianFactory: 1 }],
    ['khorat', 'コラート（ナコンラチャシマ・東北シャム門戸）', 'コラート', 'TH', 14.97, 102.10, 'zone_gulf_of_thailand', 3, 'major_island', 'airfield', 1, 0, false, [30, 45, 125, 80, 40], [], { civilianFactory: 1 }],
    ['hat_yai', 'ハジャイ（南シャム・マレー国境鉄道結節）', 'ハジャイ', 'TH', 6.99, 100.47, 'zone_malacca', 3, 'major_island', 'airfield', 1, 0, false, [45, 55, 100, 85, 50], [], {}],
    ['kanchanaburi', 'カンチャナブリ（クウェー川・泰緬国境門戸）', 'カンチャナブリ', 'TH', 14.02, 99.53, 'zone_gulf_of_thailand', 3, 'major_island', 'airfield', 1, 0, false, [50, 85, 150, 145, 65], [], {}],
    ['baguio', 'バギオ（ルソン山地・キャンプ・ジョン・ヘイ）', 'バギオ', 'US', 16.41, 120.60, 'zone_philippines', 3, 'major_island', 'airfield', 1, 0, false, [25, 40, 60, 60, 40], [], {}],
    ['legazpi', 'レガスピ（南ルソン・アルバイ湾／ビコール鉄鉱集約）', 'レガスピ', 'US', 13.14, 123.73, 'zone_philippines', 3, 'major_island', 'airfield', 1, 2, false, [70, 90, 170, 150, 80], ['manila', 'cebu'], { ironMine: 1, civilianFactory: 1 }],
    ['cebu', 'セブ（ビサヤ中枢港・セブ・ポルトランド）', 'セブ', 'US', 10.32, 123.90, 'zone_philippines', 2, 'medium_island', 'airfield', 2, 3, false, [65, 80, 145, 120, 70], ['manila', 'legazpi', 'iloilo', 'davao'], { civilianFactory: 1, cementPlant: 1 }],
    ['iloilo', 'イロイロ（パナイ島・砂糖積出港）', 'イロイロ', 'US', 10.72, 122.56, 'zone_philippines', 3, 'medium_island', 'airfield', 1, 2, false, [80, 95, 200, 160, 90], ['manila', 'cebu', 'zamboanga'], { civilianFactory: 1 }],
    ['zamboanga', 'サンボアンガ（ミンダナオ西端）', 'サンボアンガ', 'US', 6.92, 122.08, 'zone_philippines', 3, 'major_island', 'airfield', 2, 2, false, [55, 75, 125, 115, 60], ['iloilo', 'sandakan', 'jolo'], {}],
    ['jolo', 'ホロ島（スールー諸島要衝）', 'ホロ島', 'US', 6.05, 121.00, 'zone_philippines', 3, 'medium_island', 'airfield', 2, 1, false, [20, 20, 35, 35, 20], ['zamboanga', 'sandakan'], {}],
    ['puerto_princesa', 'プエルト・プリンセサ（パラワン島）', 'プエルト・プリンセサ', 'US', 9.74, 118.74, 'zone_south_china_sea', 3, 'medium_island', 'airfield', 1, 1, false, [60, 80, 130, 135, 65], ['manila', 'sandakan'], {}],
    // === 拠点拡充（太平洋島嶼38: 内南洋11・ソロモン/ビスマルク6・ギルバート/南太平洋7・ニューギニア6・米領4・豪州/NZ4） ===
    // 1935年時点は小規模守備・警備隊規模を基本とし、大規模要塞化・飛行場整備は後年（プレイヤー/AIの建設で表現）
    ['tinian', 'テニアン島（南洋庁サイパン支庁・製糖集落）', 'テニアン', 'JP', 15.00, 145.63, 'zone_marianas', 3, 'small_island', 'emergency', 0, 1, false, [45, 55, 80, 70, 45], ['saipan', 'rota', 'guam'], {}],
    ['rota', 'ロタ島（南洋庁サイパン支庁）', 'ロタ', 'JP', 14.15, 145.20, 'zone_marianas', 3, 'small_island', 'emergency', 0, 1, false, [40, 50, 70, 65, 40], ['tinian', 'guam'], {}],
    ['yap', 'ヤップ島（南洋庁ヤップ支庁・海底電線中継）', 'ヤップ', 'JP', 9.51, 138.13, 'zone_carolines', 3, 'small_island', 'seaplane', 1, 2, false, [35, 45, 40, 40, 35], ['palau', 'ulithi', 'woleai'], {}],
    ['ulithi', 'ウルシー環礁（カロリン西部・未開発泊地）', 'ウルシー', 'JP', 10.02, 139.68, 'zone_carolines', 3, 'atoll', 'seaplane', 0, 1, false, [40, 50, 55, 40, 40], ['yap', 'palau', 'guam'], {}],
    ['ponape', 'ポナペ島（南洋庁ポナペ支庁）', 'ポナペ', 'JP', 6.96, 158.21, 'zone_carolines', 3, 'small_island', 'seaplane', 1, 2, false, [55, 65, 90, 90, 50], ['truk', 'kusaie', 'eniwetok'], {}],
    ['kusaie', 'クサイ島（カロリン東端）', 'クサイ', 'JP', 5.32, 162.98, 'zone_carolines', 3, 'small_island', 'emergency', 0, 1, false, [40, 50, 70, 70, 40], ['ponape', 'jaluit', 'nauru'], {}],
    ['eniwetok', 'エニウェトク環礁（マーシャル北西端・未開発）', 'エニウェトク', 'JP', 11.50, 162.35, 'zone_marshalls', 3, 'atoll', 'seaplane', 0, 1, false, [40, 50, 55, 40, 40], ['ponape', 'kwajalein', 'wake'], {}],
    ['jaluit', 'ヤルート環礁（南洋庁ヤルート支庁）', 'ヤルート', 'JP', 5.92, 169.64, 'zone_marshalls', 3, 'atoll', 'seaplane', 1, 2, false, [35, 45, 30, 50, 35], ['kusaie', 'kwajalein', 'mili', 'tarawa'], {}],
    ['wotje', 'ウォッジェ環礁（マーシャル北部・未開発）', 'ウォッジェ', 'JP', 9.45, 170.24, 'zone_marshalls', 3, 'atoll', 'seaplane', 0, 1, false, [40, 50, 55, 40, 40], ['roi_namur', 'maloelap', 'wake'], {}],
    ['maloelap', 'マロエラップ環礁（マーシャル中部・未開発）', 'マロエラップ', 'JP', 8.68, 171.22, 'zone_marshalls', 3, 'atoll', 'seaplane', 0, 1, false, [40, 50, 55, 40, 40], ['wotje', 'majuro', 'kwajalein'], {}],
    ['mili', 'ミリ環礁（マーシャル南東端・未開発）', 'ミリ環礁', 'JP', 6.14, 171.92, 'zone_marshalls', 3, 'atoll', 'seaplane', 0, 1, false, [40, 50, 55, 40, 40], ['majuro', 'jaluit', 'tarawa'], {}],
    ['bougainville', 'ブーゲンビル島・キエタ（豪州委任統治領）', 'ブーゲンビル', 'AU', -6.22, 155.63, 'zone_solomons', 3, 'medium_island', 'emergency', 0, 2, false, [25, 30, 35, 35, 25], ['rabaul', 'new_georgia'], {}],
    ['tulagi', 'ツラギ島（英領ソロモン諸島保護領都）', 'ツラギ', 'UK', -9.10, 160.15, 'zone_solomons', 3, 'small_island', 'seaplane', 1, 2, false, [50, 60, 80, 80, 45], ['guadalcanal', 'new_georgia', 'santa_cruz'], {}],
    ['new_georgia', 'ニュージョージア島・ムンダ（英領ソロモン）', 'ニュージョージア', 'UK', -8.33, 157.27, 'zone_solomons', 3, 'medium_island', 'emergency', 0, 1, false, [20, 25, 35, 35, 15], ['bougainville', 'tulagi', 'guadalcanal', 'kolombangara'], {}],
    ['admiralty', 'アドミラルティ諸島・マヌス島（豪州委任統治領）', 'アドミラルティ', 'AU', -2.02, 147.27, 'zone_solomons', 3, 'medium_island', 'seaplane', 1, 2, false, [35, 30, 90, 90, 50], ['rabaul', 'kavieng', 'wewak', 'madang'], {}],
    ['kavieng', 'カビエン（ニューアイルランド島・豪州委任統治領）', 'カビエン', 'AU', -2.57, 150.80, 'zone_solomons', 3, 'medium_island', 'airfield', 1, 2, false, [35, 40, 55, 55, 25], ['rabaul', 'admiralty', 'bougainville'], {}],
    ['santa_cruz', 'サンタクルーズ諸島（英領ソロモン南東端）', 'サンタクルーズ', 'UK', -10.72, 165.80, 'zone_solomons', 3, 'small_island', 'emergency', 0, 1, false, [40, 50, 70, 70, 40], ['tulagi', 'espiritu_santo', 'funafuti'], {}],
    ['tarawa', 'タラワ環礁（英領ギルバート諸島）', 'タラワ', 'UK', 1.43, 173.00, 'zone_marshalls', 3, 'atoll', 'seaplane', 0, 1, false, [20, 25, 30, 25, 20], ['mili', 'jaluit', 'makin', 'funafuti'], {}],
    ['makin', 'マキン環礁（英領ギルバート北部）', 'マキン', 'UK', 3.07, 172.99, 'zone_marshalls', 3, 'atoll', 'seaplane', 0, 1, false, [40, 50, 60, 45, 40], ['tarawa', 'jaluit'], {}],
    ['funafuti', 'フナフティ環礁（英領エリス諸島）', 'フナフティ', 'UK', -8.52, 179.20, 'zone_south_pacific', 3, 'atoll', 'seaplane', 0, 1, false, [40, 50, 60, 45, 40], ['tarawa', 'santa_cruz', 'suva'], {}],
    ['suva', 'スバ（英領フィジー植民地都）', 'スバ', 'UK', -18.14, 178.44, 'zone_south_pacific', 2, 'medium_island', 'seaplane', 1, 3, false, [70, 80, 50, 45, 70], ['funafuti', 'espiritu_santo', 'noumea', 'tongatapu', 'auckland'], { civilianFactory: 1 }],
    ['apia', 'アピア（西サモア・NZ委任統治領）', 'アピア', 'AU', -13.83, -171.77, 'zone_south_pacific', 3, 'medium_island', 'seaplane', 1, 2, false, [40, 50, 70, 70, 45], ['tongatapu', 'suva', 'pago_pago'], {}],
    ['tongatapu', 'トンガタプ島・ヌクアロファ（英保護領トンガ）', 'トンガタプ', 'UK', -21.14, -175.20, 'zone_south_pacific', 3, 'small_island', 'seaplane', 0, 2, false, [50, 60, 110, 90, 50], ['suva', 'apia', 'auckland'], {}],
    ['noumea', 'ヌメア（仏領ニューカレドニア都）', 'ヌメア', 'FR', -22.27, 166.45, 'zone_south_pacific', 2, 'medium_island', 'seaplane', 1, 3, false, [70, 80, 120, 110, 70], ['efate', 'suva', 'brisbane', 'auckland'], { civilianFactory: 1 }],
    ['lae', 'ラエ・サラモア（豪州委任統治領ニューギニア）', 'ラエ', 'AU', -6.72, 147.00, 'zone_coral_sea', 3, 'major_island', 'airfield', 1, 2, false, [25, 35, 40, 40, 30], ['madang', 'buna', 'port_moresby', 'rabaul'], {}],
    ['wewak', 'ウェワク（ニューギニア北岸・豪州委任統治領）', 'ウェワク', 'AU', -3.55, 143.63, 'zone_coral_sea', 3, 'major_island', 'emergency', 0, 1, false, [25, 30, 50, 50, 20], ['hollandia', 'madang', 'admiralty'], {}],
    ['hollandia', 'ホーランジア（蘭領ニューギニア北岸）', 'ホーランジア', 'NL', -2.55, 140.70, 'zone_coral_sea', 3, 'major_island', 'emergency', 0, 1, false, [15, 15, 35, 30, 40], ['biak', 'wewak', 'palau'], {}],
    ['madang', 'マダン（ニューギニア北岸・豪州委任統治領）', 'マダン', 'AU', -5.22, 145.79, 'zone_coral_sea', 3, 'major_island', 'seaplane', 1, 2, false, [45, 50, 80, 80, 40], ['wewak', 'lae', 'admiralty'], {}],
    ['milne_bay', 'ミルン湾（パプア南東端・豪州領）', 'ミルン湾', 'AU', -10.32, 150.42, 'zone_coral_sea', 3, 'major_island', 'seaplane', 0, 1, false, [30, 35, 55, 60, 25], ['port_moresby', 'buna', 'townsville'], {}],
    ['buna', 'ブナ（パプア北岸・豪州領）', 'ブナ', 'AU', -8.67, 148.40, 'zone_coral_sea', 3, 'major_island', 'emergency', 0, 1, false, [40, 50, 80, 80, 40], ['lae', 'milne_bay'], {}],
    ['guam', 'グアム島・アプラ港（米領マリアナ）', 'グアム', 'US', 13.44, 144.79, 'zone_marianas', 2, 'small_island', 'seaplane', 1, 2, false, [35, 35, 30, 25, 40], ['rota', 'ulithi', 'saipan', 'wake'], {}],
    ['johnston', 'ジョンストン環礁（米領・水上機中継地）', 'ジョンストン', 'US', 16.73, -169.53, 'zone_central_pacific', 3, 'atoll', 'seaplane', 1, 1, false, [40, 50, 55, 40, 40], ['pearl_harbor', 'palmyra', 'wake'], {}],
    ['palmyra', 'パルミラ環礁（米領・未開発）', 'パルミラ', 'US', 5.88, -162.08, 'zone_central_pacific', 3, 'atoll', 'seaplane', 0, 1, false, [40, 50, 55, 40, 40], ['pearl_harbor', 'johnston', 'canton', 'christmas_island'], {}],
    ['canton', 'カントン島（英領フェニックス諸島・未開発）', 'カントン', 'UK', -2.81, -171.67, 'zone_central_pacific', 3, 'atoll', 'seaplane', 0, 1, false, [35, 45, 52, 38, 35], ['palmyra', 'pago_pago', 'funafuti'], {}],
    ['townsville', 'タウンズビル（クイーンズランド北部港）', 'タウンズビル', 'AU', -19.26, 146.77, 'zone_coral_sea', 3, 'major_island', 'airfield', 1, 3, false, [80, 90, 150, 140, 80], ['brisbane', 'port_moresby', 'milne_bay', 'cairns', 'rockhampton'], { civilianFactory: 1 }],
    ['sydney', 'シドニー軍港（ニューサウスウェールズ州都・ポートケンブラ集約）', 'シドニー', 'AU', -33.87, 151.21, 'zone_tasman', 1, 'major_island', 'airfield', 3, 5, true, [150, 170, 260, 220, 90], ['brisbane', 'auckland', 'newcastle_au', 'melbourne', 'hobart', 'wellington'], { steelWorks: 1, ammoFactory: 1, cementPlant: 1, militaryFactory: 1, civilianFactory: 2 }],
    ['perth', 'パース（西オーストラリア州都・スワン川沿い、外港はフリーマントル）', 'パース', 'AU', -31.95, 115.86, 'zone_indian_ocean', 2, 'major_island', 'airfield', 1, 0, false, [100, 110, 200, 170, 100], [], { civilianFactory: 1 }],
    ['auckland', 'オークランド（ニュージーランド最大都市・ワンガレイ方面セメント集約）', 'オークランド', 'AU', -36.85, 174.76, 'zone_south_pacific', 2, 'major_island', 'airfield', 2, 4, false, [100, 110, 220, 190, 110], ['sydney', 'suva', 'tongatapu', 'noumea', 'wellington', 'christchurch'], { cementPlant: 1, civilianFactory: 2 }],
    // === 拠点拡充（インド11・豪州10・NZ2） ===
    // 工業・資源はカルカッタ/ボンベイ/コロンボ/シドニー/パース/オークランド等の集約拠点から分割し総量を抑える
    ['delhi', 'デリー（英領インド首都・総督府）', 'デリー', 'UK', 28.61, 77.21, 'zone_indian_ocean', 1, 'major_island', 'airfield', 3, 0, false, [90, 130, 240, 190, 120], [], { ammoFactory: 1, militaryFactory: 1, civilianFactory: 1, cementPlant: 1 }],
    ['madras', 'マドラス（英領インド南東岸港）', 'マドラス', 'UK', 13.08, 80.27, 'zone_indian_ocean', 2, 'major_island', 'airfield', 2, 4, false, [100, 110, 230, 180, 110], ['calcutta', 'colombo', 'trincomalee'], { civilianFactory: 1 }],
    ['karachi', 'カラチ（英領インド北西岸港）', 'カラチ', 'UK', 24.86, 67.00, 'zone_indian_ocean', 2, 'major_island', 'airfield', 2, 4, false, [110, 110, 210, 170, 100], ['bombay', 'colombo'], { civilianFactory: 1 }],
    ['lahore', 'ラホール（パンジャーブ州都）', 'ラホール', 'UK', 31.55, 74.34, 'zone_indian_ocean', 2, 'major_island', 'airfield', 2, 0, false, [80, 120, 240, 190, 100], [], { civilianFactory: 1 }],
    ['ahmedabad', 'アーメダバード（グジャラート綿業都市）', 'アーメダバード', 'UK', 23.03, 72.59, 'zone_indian_ocean', 3, 'major_island', 'airfield', 1, 0, false, [70, 90, 220, 170, 110], [], { civilianFactory: 1 }],
    ['nagpur', 'ナーグプル（中央州・インド中部鉄道結節）', 'ナーグプル', 'UK', 21.15, 79.09, 'zone_indian_ocean', 3, 'major_island', 'airfield', 2, 0, false, [80, 100, 220, 170, 100], [], { civilianFactory: 1 }],
    ['hyderabad', 'ハイデラバード（ニザーム藩王国都）', 'ハイデラバード', 'UK', 17.39, 78.49, 'zone_indian_ocean', 2, 'major_island', 'airfield', 2, 0, false, [80, 110, 240, 190, 100], [], { civilianFactory: 1 }],
    ['bangalore', 'バンガロール（マイソール藩王国・高原都市）', 'バンガロール', 'UK', 12.97, 77.59, 'zone_indian_ocean', 3, 'major_island', 'airfield', 1, 0, false, [70, 90, 220, 180, 90], [], { civilianFactory: 1 }],
    ['trincomalee', 'トリンコマリー軍港（セイロン東岸）', 'トリンコマリー', 'UK', 8.59, 81.23, 'zone_indian_ocean', 2, 'major_island', 'airfield', 2, 4, true, [110, 130, 50, 50, 100], ['colombo', 'madras', 'calcutta', 'singapore'], {}],
    ['dibrugarh', 'ディブルガル（アッサム・ブラマプトラ川上流／ディグボイ油田・精油所集約）', 'ディブルガル', 'UK', 27.47, 94.91, 'zone_indian_ocean', 3, 'major_island', 'airfield', 2, 0, false, [90, 90, 190, 170, 80], [], { oilField: 1, refinery: 1, civilianFactory: 1 }],
    ['imphal', 'インパール（マニプル藩王国・ビルマ国境門戸）', 'インパール', 'UK', 24.82, 93.95, 'zone_indian_ocean', 3, 'major_island', 'airfield', 1, 0, false, [50, 90, 180, 160, 70], [], {}],
    ['melbourne', 'メルボルン（ヴィクトリア州都・フィヤンズフォード方面セメント集約）', 'メルボルン', 'AU', -37.81, 144.96, 'zone_tasman', 1, 'major_island', 'airfield', 3, 5, true, [130, 150, 260, 220, 140], ['sydney', 'adelaide', 'hobart', 'wellington'], { ammoFactory: 1, militaryFactory: 1, civilianFactory: 2, cementPlant: 1 }],
    ['adelaide', 'アデレード（南オーストラリア州都）', 'アデレード', 'AU', -34.93, 138.60, 'zone_tasman', 2, 'major_island', 'airfield', 2, 4, false, [100, 110, 240, 200, 110], ['melbourne', 'fremantle'], { civilianFactory: 1 }],
    ['canberra', 'キャンベラ（豪州連邦首都）', 'キャンベラ', 'AU', -35.28, 149.13, 'zone_tasman', 3, 'major_island', 'airfield', 1, 0, false, [60, 90, 190, 180, 80], [], { civilianFactory: 1 }],
    ['hobart', 'ホバート（タスマニア州都）', 'ホバート', 'AU', -42.88, 147.33, 'zone_tasman', 3, 'medium_island', 'airfield', 1, 3, false, [70, 80, 180, 180, 80], ['melbourne', 'sydney'], { civilianFactory: 1 }],
    ['cairns', 'ケアンズ（クイーンズランド北部港）', 'ケアンズ', 'AU', -16.92, 145.77, 'zone_coral_sea', 3, 'major_island', 'airfield', 1, 2, false, [50, 60, 140, 140, 55], ['townsville', 'port_moresby', 'thursday_island'], {}],
    ['rockhampton', 'ロックハンプトン（クイーンズランド中部）', 'ロックハンプトン', 'AU', -23.38, 150.51, 'zone_coral_sea', 3, 'major_island', 'airfield', 1, 2, false, [80, 90, 210, 180, 90], ['townsville', 'brisbane'], { civilianFactory: 1 }],
    ['newcastle_au', 'ニューカッスル（ニューサウスウェールズ石炭・製鉄港）', 'ニューカッスル', 'AU', -32.93, 151.77, 'zone_tasman', 2, 'major_island', 'airfield', 2, 4, true, [110, 140, 210, 190, 120], ['brisbane', 'sydney'], { steelWorks: 1, civilianFactory: 1, cementPlant: 1 }],
    ['fremantle', 'フリーマントル港（西オーストラリア外港）', 'フリーマントル', 'AU', -32.05, 115.75, 'zone_indian_ocean', 3, 'major_island', 'airfield', 0, 4, false, [100, 110, 200, 180, 100], ['adelaide', 'colombo', 'darwin', 'port_hedland', 'geraldton'], {}],
    ['broome', 'ブルーム（西オーストラリア北西部港）', 'ブルーム', 'AU', -17.96, 122.24, 'zone_timor_sea', 3, 'major_island', 'airfield', 1, 2, false, [60, 70, 140, 150, 65], ['darwin', 'port_hedland'], {}],
    ['port_hedland', 'ポートヘッドランド（ピルバラ沿岸港・鉄鉱床は未開発）', 'ポートヘッドランド', 'AU', -20.31, 118.58, 'zone_indian_ocean', 3, 'major_island', 'airfield', 1, 2, false, [80, 80, 150, 160, 75], ['broome', 'fremantle', 'darwin', 'geraldton'], {}],
    ['wellington', 'ウェリントン（ニュージーランド首都・英連邦）', 'ウェリントン', 'AU', -41.29, 174.78, 'zone_south_pacific', 2, 'major_island', 'airfield', 0, 4, false, [90, 110, 220, 200, 100], ['auckland', 'sydney', 'melbourne', 'christchurch'], { civilianFactory: 1 }],
    ['christchurch', 'クライストチャーチ（カンタベリー・リトルトン港）', 'クライストチャーチ', 'AU', -43.53, 172.64, 'zone_south_pacific', 3, 'major_island', 'airfield', 1, 3, false, [80, 90, 220, 200, 90], ['wellington', 'auckland'], { civilianFactory: 1 }],
    // === 拠点拡充 第1段階（太平洋島嶼10・東南アジア10、257→277） ===
    // 全てtier3・工業ゼロ。1935年に無い飛行場は下の1935年上書きでLv0/1へ抑え、守備は無守備・警備隊規模を明示する。
    // 基礎産出・人口・守備は集約側（ブーゲンビル/ラバウル/ホーランジア/アンボン/エスピリトゥサント/アピア/タラワ/ヤルート/クェゼリン/ヤップ、
    // サイゴン/クアラルンプール/ハジャイ/バンコク/ラングーン/マニラ/マカッサル/バンジャルマシン等）から分割し総量を抑える。
    ['buin', 'ブイン・ショートランド泊地（ブーゲンビル南端・豪州委任統治領）', 'ブイン', 'AU', -6.85, 155.78, 'zone_solomons', 3, 'medium_island', 'emergency', 0, 1, false, [25, 35, 45, 45, 30], ['bougainville', 'new_georgia'], {}],
    ['biak', 'ビアク島（蘭領ニューギニア北岸沖）', 'ビアク', 'NL', -1.18, 136.05, 'zone_coral_sea', 3, 'medium_island', 'emergency', 0, 1, false, [35, 45, 60, 65, 40], ['manokwari', 'hollandia'], {}],
    ['morotai', 'モロタイ島（ハルマヘラ北端沖・蘭領モルッカ）', 'モロタイ', 'NL', 2.05, 128.32, 'zone_java_sea', 3, 'medium_island', 'emergency', 0, 1, false, [35, 45, 60, 65, 40], ['ambon', 'menado', 'davao', 'ternate'], {}],
    ['efate', 'エファテ島・ポートビラ（英仏共同統治ニューヘブリディーズ都）', 'エファテ', 'NEUTRAL', -17.74, 168.31, 'zone_south_pacific', 3, 'medium_island', 'seaplane', 1, 1, false, [40, 50, 70, 65, 45], ['espiritu_santo', 'noumea', 'suva'], {}],
    ['pago_pago', 'パゴパゴ（米領サモア海軍基地・トゥトゥイラ島）', 'パゴパゴ', 'US', -14.28, -170.70, 'zone_south_pacific', 3, 'small_island', 'seaplane', 1, 2, false, [45, 55, 70, 60, 45], ['apia', 'tongatapu', 'canton', 'tahiti'], {}],
    ['nauru', 'ナウル島（豪州委任統治領・燐鉱石積出地）', 'ナウル', 'AU', -0.52, 166.92, 'zone_marshalls', 3, 'small_island', 'emergency', 0, 2, false, [40, 50, 55, 40, 45], ['tarawa', 'jaluit', 'kusaie'], {}],
    ['majuro', 'マジュロ環礁（マーシャル南東部・南洋庁ヤルート支庁管内）', 'マジュロ', 'JP', 7.12, 171.27, 'zone_marshalls', 3, 'atoll', 'seaplane', 0, 1, false, [35, 45, 50, 35, 35], ['jaluit', 'mili', 'maloelap'], {}],
    ['roi_namur', 'ロイ島・ナムル島（クェゼリン環礁北端・南洋庁）', 'ロイ・ナムル', 'JP', 9.39, 167.47, 'zone_marshalls', 3, 'atoll', 'emergency', 0, 1, false, [35, 45, 50, 35, 35], ['kwajalein', 'wotje', 'eniwetok'], {}],
    ['cape_gloucester', 'ケープグロスター（ニューブリテン西端・豪州委任統治領）', 'ケープグロスター', 'AU', -5.45, 148.42, 'zone_solomons', 3, 'major_island', 'emergency', 0, 1, false, [40, 50, 65, 65, 40], ['rabaul', 'lae', 'admiralty'], {}],
    ['woleai', 'ウォレアイ環礁（カロリン中部・南洋庁ヤップ支庁）', 'ウォレアイ', 'JP', 7.35, 143.90, 'zone_carolines', 3, 'atoll', 'seaplane', 0, 1, false, [35, 45, 50, 40, 35], ['yap', 'truk', 'ulithi'], {}],
    ['phnom_penh', 'プノンペン（カンボジア都・メコン河川港）', 'プノンペン', 'FR', 11.55, 104.92, 'zone_gulf_of_thailand', 3, 'major_island', 'airfield', 1, 2, false, [55, 65, 110, 90, 55], [], { civilianFactory: 1 }],
    ['kota_bharu', 'コタバル（英領マレー・ケランタン州都）', 'コタバル', 'UK', 6.12, 102.24, 'zone_gulf_of_thailand', 3, 'major_island', 'airfield', 2, 1, false, [45, 60, 100, 85, 50], ['kuantan', 'pattani', 'songkhla'], {}],
    ['songkhla', 'ソンクラー（南シャム・シャム湾岸港）', 'ソンクラー', 'TH', 7.19, 100.59, 'zone_gulf_of_thailand', 3, 'major_island', 'airfield', 2, 2, false, [35, 40, 90, 75, 40], ['singapore', 'kota_bharu'], {}],
    ['prachuap', 'プラチュアップキーリーカン（クラ地峡北部・シャム湾岸）', 'プラチュアップキーリーカン', 'TH', 11.81, 99.80, 'zone_gulf_of_thailand', 3, 'major_island', 'airfield', 2, 1, false, [40, 50, 85, 75, 45], ['bangkok', 'chumphon'], {}],
    ['chumphon', 'チュンポン（クラ地峡最狭部・シャム湾岸）', 'チュンポン', 'TH', 10.49, 99.18, 'zone_gulf_of_thailand', 3, 'major_island', 'airfield', 1, 1, false, [40, 50, 90, 80, 45], ['prachuap'], {}],
    ['akyab', 'アキャブ（英領ビルマ・アラカン沿岸港）', 'アキャブ', 'UK', 20.15, 92.90, 'zone_indian_ocean', 3, 'major_island', 'airfield', 2, 2, false, [45, 60, 110, 90, 55], ['rangoon', 'calcutta'], {}],
    ['clark', 'クラーク飛行場（ルソン中部・米陸軍航空）', 'クラーク', 'US', 15.19, 120.56, 'zone_philippines', 3, 'major_island', 'airfield', 3, 0, false, [50, 70, 90, 85, 55], [], {}],
    ['lingayen', 'リンガエン湾（ルソン北西部・パンガシナン）', 'リンガエン', 'US', 16.03, 120.23, 'zone_philippines', 3, 'major_island', 'airfield', 1, 1, false, [45, 55, 95, 85, 50], ['manila'], {}],
    ['kendari', 'ケンダリ（セレベス東岸・蘭領）', 'ケンダリ', 'NL', -4.05, 122.45, 'zone_java_sea', 3, 'major_island', 'airfield', 2, 2, false, [45, 55, 85, 85, 50], ['makassar', 'ambon'], {}],
    ['pontianak', 'ポンティアナック（西ボルネオ・カプアス川口）', 'ポンティアナック', 'NL', -0.03, 109.34, 'zone_java_sea', 3, 'major_island', 'seaplane', 1, 2, false, [50, 60, 95, 95, 55], ['kuching', 'singapore', 'banjarmasin'], {}],
    // === 拠点拡充 第2段階（太平洋島嶼10・東南アジア10、277→297） ===
    // 原則tier3・工業ゼロ。例外はイェナンジャウン油田（ラングーンから移転、総量不変）のみ。
    // 1935年に無い飛行場は下の1935年上書きでLv0/1へ抑え、守備は無守備・警備隊規模を明示する。
    // 基礎産出・人口・守備は集約側から分割し総量を抑える（セメント最低15/Tと固定初期在庫の残差は記録文書参照）。
    ['sarmi_wakde', 'サルミ・ワクデ島（蘭領ニューギニア北岸）', 'サルミ', 'NL', -1.90, 138.85, 'zone_coral_sea', 3, 'medium_island', 'emergency', 2, 1, false, [25, 30, 40, 40, 30], ['hollandia', 'biak'], {}],
    ['aitape', 'アイタペ（豪州委任統治領ニューギニア北岸）', 'アイタペ', 'AU', -3.13, 142.35, 'zone_coral_sea', 3, 'medium_island', 'emergency', 2, 1, false, [25, 30, 45, 45, 30], ['wewak', 'hollandia'], {}],
    ['finschhafen', 'フィンシュハーフェン（フオン半島東端・豪州委任統治領）', 'フィンシュハーフェン', 'AU', -6.60, 147.85, 'zone_coral_sea', 3, 'medium_island', 'emergency', 2, 1, false, [25, 30, 40, 40, 30], ['lae', 'madang', 'cape_gloucester'], {}],
    ['kiriwina', 'キリウィナ島（トロブリアンド諸島・パプア）', 'キリウィナ', 'AU', -8.53, 151.07, 'zone_coral_sea', 3, 'medium_island', 'emergency', 2, 1, false, [20, 25, 40, 35, 25], ['milne_bay', 'buna'], {}],
    ['merauke', 'メラウケ（蘭領ニューギニア南岸・マロ川河口）', 'メラウケ', 'NL', -8.49, 140.40, 'zone_timor_sea', 3, 'medium_island', 'emergency', 2, 1, false, [25, 30, 45, 45, 30], ['darwin', 'thursday_island'], {}],
    ['green_island', 'グリーン島（ニッサン島・豪州委任統治領）', 'グリーン島', 'AU', -4.45, 154.18, 'zone_solomons', 3, 'small_island', 'emergency', 2, 1, false, [20, 25, 35, 35, 25], ['bougainville', 'kavieng'], {}],
    ['emirau', 'エミラウ島（セントマサイアス諸島・豪州委任統治領）', 'エミラウ', 'AU', -1.65, 150.08, 'zone_solomons', 3, 'small_island', 'emergency', 2, 1, false, [20, 25, 35, 35, 25], ['kavieng', 'admiralty'], {}],
    ['vella_lavella', 'ベララベラ島（英領ソロモン諸島）', 'ベララベラ', 'UK', -7.73, 156.63, 'zone_solomons', 3, 'medium_island', 'emergency', 2, 1, false, [20, 25, 40, 40, 25], ['kolombangara', 'buin'], {}],
    ['abemama', 'アベママ環礁（英領ギルバート諸島）', 'アベママ', 'UK', 0.40, 173.85, 'zone_marshalls', 3, 'atoll', 'seaplane', 1, 1, false, [20, 25, 30, 20, 20], ['tarawa', 'funafuti'], {}],
    ['peleliu', 'ペリリュー・アングアウル島（南洋庁パラオ支庁）', 'ペリリュー', 'JP', 6.99, 134.25, 'zone_carolines', 3, 'small_island', 'emergency', 2, 1, false, [20, 25, 35, 25, 25], ['palau', 'davao'], {}],
    ['yenangyaung', 'イェナンジャウン・チャウク油田地帯（イラワジ川）', 'イェナンジャウン', 'UK', 20.45, 94.87, 'zone_indian_ocean', 3, 'major_island', 'emergency', 1, 1, false, [25, 25, 40, 30, 20], [], { oilField: 1 }],
    ['pekanbaru', 'ペカンバル（中部スマトラ・シアク川遡航港）', 'ペカンバル', 'NL', 0.51, 101.45, 'zone_malacca', 3, 'major_island', 'emergency', 2, 2, false, [30, 25, 45, 40, 25], ['singapore', 'medan'], {}],
    ['kalewa', 'カレワ（チンドウィン川河川港・カボウ渓谷門戸）', 'カレワ', 'UK', 23.20, 94.30, 'zone_indian_ocean', 3, 'major_island', 'emergency', 1, 1, false, [20, 25, 45, 40, 25], [], {}],
    ['kuantan', 'クアンタン（英領マレー・パハン東海岸／東海岸鉄鉱集約）', 'クアンタン', 'UK', 3.81, 103.33, 'zone_south_china_sea', 3, 'major_island', 'airfield', 2, 1, false, [20, 25, 40, 35, 25], ['kota_bharu', 'singapore'], { ironMine: 1 }],
    ['pattani', 'パッタニー（南シャム・マレー国境）', 'パッタニー', 'TH', 6.86, 101.20, 'zone_gulf_of_thailand', 3, 'major_island', 'emergency', 1, 1, false, [20, 25, 40, 35, 25], ['songkhla', 'kota_bharu'], {}],
    ['tavoy', 'タボイ（英領ビルマ・テナセリム沿岸）', 'タボイ', 'UK', 14.08, 98.20, 'zone_indian_ocean', 3, 'major_island', 'airfield', 2, 1, false, [25, 25, 45, 40, 25], ['moulmein', 'penang'], {}],
    ['aparri', 'アパリ（ルソン北端・カガヤン川口）', 'アパリ', 'US', 18.35, 121.64, 'zone_philippines', 3, 'major_island', 'airfield', 2, 2, false, [20, 25, 45, 40, 25], ['takao_tw', 'lingayen'], {}],
    ['tacloban', 'タクロバン（レイテ島・サンペドロ湾）', 'タクロバン', 'US', 11.24, 125.00, 'zone_philippines', 3, 'medium_island', 'emergency', 2, 2, false, [20, 25, 45, 40, 25], ['legazpi', 'cebu'], {}],
    ['semarang', 'スマラン（中部ジャワ・スマラン港）', 'スマラン', 'NL', -6.97, 110.42, 'zone_java_sea', 3, 'major_island', 'airfield', 2, 3, false, [30, 35, 60, 50, 30], ['jakarta', 'soerabaja'], { civilianFactory: 1 }],
    ['bali', 'バリ島・デンパサール（トゥバン飛行場）', 'バリ', 'NL', -8.70, 115.20, 'zone_java_sea', 3, 'medium_island', 'airfield', 2, 1, false, [20, 25, 40, 35, 25], ['soerabaja', 'makassar'], {}],
    ['hong_kong', '香港・九龍軍港', '香港', 'UK', 22.28, 114.17, 'zone_south_china_sea', 2, 'medium_island', 'airfield', 3, 4, true, [110, 135, 80, 75, 120], ['takao_tw', 'xiamen', 'guangzhou', 'haiphong', 'manila'], { refinery: 1, militaryFactory: 1, civilianFactory: 2 }],
    ['takao_tw', '高雄・馬公要港（台湾）', '高雄', 'JP', 22.62, 120.28, 'zone_south_china_sea', 2, 'medium_island', 'airfield', 4, 4, false, [55, 65, 80, 75, 50], ['shanghai', 'naha', 'fuzhou', 'xiamen', 'hong_kong', 'manila', 'saipan', 'taipei'], { refinery: 1, aluminumSmelter: 1, cementPlant: 1, civilianFactory: 1 }],
    ['taipei', '台北・基隆（台湾総督府・基隆港）', '台北', 'JP', 25.08, 121.65, 'zone_east_china_sea', 2, 'medium_island', 'airfield', 3, 3, false, [60, 70, 140, 130, 70], ['takao_tw', 'ishigaki', 'fuzhou', 'shanghai'], { civilianFactory: 1 }],
    // 仏印分割（297→299）: 既存IDは都市側へ移し、新規IDは旧集約座標の外港・泊地を担う
    ['hanoi', 'ハノイ（仏領インドシナ総督府・トンキン師団司令部）', 'ハノイ', 'FR', 21.03, 105.85, 'zone_gulf_of_thailand', 2, 'major_island', 'airfield', 2, 0, false, [55, 75, 150, 135, 60], [], { civilianFactory: 1 }],
    ['haiphong', 'ハイフォン（トンキン外港・滇越鉄道海側終点）', 'ハイフォン', 'FR', 20.84, 106.78, 'zone_gulf_of_thailand', 3, 'major_island', 'airfield', 1, 3, false, [35, 35, 65, 60, 25], ['hong_kong', 'guangzhou', 'zhanjiang', 'da_nang', 'cam_ranh'], { cementPlant: 1 }],
    ['saigon', 'サイゴン・チョロン（コーチシナ都・サイゴン川河川港）', 'サイゴン', 'FR', 10.78, 106.70, 'zone_south_china_sea', 2, 'major_island', 'airfield', 3, 4, false, [35, 35, 110, 95, 25], ['bangkok', 'singapore', 'cam_ranh'], { civilianFactory: 1 }],
    ['cam_ranh', 'カムラン湾（バーニョイ泊地・潜水艦基地）', 'カムラン湾', 'FR', 11.88, 109.25, 'zone_south_china_sea', 3, 'major_island', 'seaplane', 1, 2, false, [15, 15, 20, 20, 15], ['haiphong', 'qui_nhon', 'saigon', 'singapore', 'manila'], {}],
    ['bangkok', 'バンコク・サッタヒープ軍港', 'バンコク', 'TH', 13.52, 100.62, 'zone_gulf_of_thailand', 1, 'major_island', 'airfield', 3, 2, false, [30, 35, 130, 100, 5], ['saigon', 'singapore', 'rangoon'], { ammoFactory: 1, civilianFactory: 2, cementPlant: 1 }],
    ['singapore', 'シンガポール・セレター軍港（マレー資源圏）', 'シンガポール', 'UK', 1.29, 103.85, 'zone_malacca', 1, 'major_island', 'airfield', 5, 5, true, [220, 240, 110, 100, 40], ['bangkok', 'saigon', 'cam_ranh', 'batavia', 'jakarta', 'penang', 'kuching', 'rangoon', 'colombo', 'bintan'], { refinery: 2, ironMine: 1, bauxiteMine: 1, militaryFactory: 1, civilianFactory: 2 }],
    ['rangoon', 'ラングーン・シリアム精油所（ビルマ要衝）', 'ラングーン', 'UK', 16.80, 96.15, 'zone_indian_ocean', 2, 'major_island', 'airfield', 3, 3, false, [20, 20, 130, 110, 15], ['bangkok', 'singapore'], { civilianFactory: 1 }],
    ['calcutta', 'カルカッタ（ベンガル湾拠点・ジャムシェードプル製鉄集約）', 'カルカッタ', 'UK', 22.15, 88.45, 'zone_indian_ocean', 1, 'major_island', 'airfield', 3, 4, false, [90, 140, 230, 180, 90], ['colombo', 'madras', 'trincomalee', 'chittagong', 'patna'], { ironMine: 1, steelWorks: 2, ammoFactory: 1, militaryFactory: 1, civilianFactory: 1 }],
    ['chittagong', 'チッタゴン（ベンガル東部・アラカン方面補給港）', 'チッタゴン', 'UK', 22.36, 91.78, 'zone_indian_ocean', 3, 'major_island', 'airfield', 2, 3, false, [25, 25, 45, 40, 30], ['calcutta', 'akyab'], {}],
    ['dimapur', 'ディマプル（アッサム鉄道・インパール補給門戸）', 'ディマプル', 'UK', 25.91, 93.73, 'zone_indian_ocean', 3, 'major_island', 'airfield', 2, 0, false, [10, 10, 25, 25, 15], [], {}],
    ['colombo', 'コロンボ（セイロン植民地都・商業港）', 'コロンボ', 'UK', 6.93, 79.85, 'zone_indian_ocean', 2, 'major_island', 'airfield', 3, 4, false, [160, 180, 200, 190, 160], ['singapore', 'calcutta', 'bombay', 'madras', 'trincomalee', 'karachi', 'fremantle'], { refinery: 1, civilianFactory: 1 }],
    ['bombay', 'ボンベイ（インド西岸軍港）', 'ボンベイ', 'UK', 18.94, 72.83, 'zone_indian_ocean', 2, 'major_island', 'airfield', 4, 5, true, [200, 220, 200, 190, 180], ['colombo', 'karachi'], { refinery: 1, ammoFactory: 1, militaryFactory: 1, civilianFactory: 1 }],
    ['manila', 'マニラ・カビテ軍港（フィリピン・リサールセメント集約）', 'マニラ', 'US', 14.55, 120.85, 'zone_philippines', 1, 'major_island', 'airfield', 4, 4, true, [15, 30, 108, 98, 5], ['takao_tw', 'hong_kong', 'cam_ranh', 'davao', 'palau'], { refinery: 1, civilianFactory: 2, cementPlant: 1 }],
    ['davao', 'ダバオ・ミンダナオ基地', 'ダバオ', 'US', 7.07, 125.61, 'zone_philippines', 3, 'medium_island', 'airfield', 2, 3, false, [75, 85, 110, 110, 75], ['manila', 'palau', 'balikpapan'], {}],
    ['batavia', 'パレンバン油田・プラジュ精油所（南スマトラ）', 'パレンバン', 'NL', -2.85, 104.92, 'zone_java_sea', 1, 'major_island', 'airfield', 3, 3, false, [280, 95, 130, 120, 60], ['singapore', 'jakarta', 'medan', 'bintan'], { oilField: 4, refinery: 2, civilianFactory: 1 }],
    ['bintan', 'ビンタン島（タンジュンピナン・キジャン積出港）', 'ビンタン島', 'NL', 0.92, 104.55, 'zone_malacca', 3, 'medium_island', 'airfield', 2, 1, false, [20, 15, 30, 30, 20], ['singapore', 'batavia'], { bauxiteMine: 1 }],
    ['soerabaja', 'スラバヤ軍港（ジャワ島）', 'スラバヤ', 'NL', -7.25, 112.75, 'zone_java_sea', 1, 'major_island', 'airfield', 3, 4, true, [240, 105, 130, 125, 15], ['semarang', 'bali', 'balikpapan', 'banjarmasin', 'makassar', 'kupang', 'darwin'], { oilField: 2, refinery: 2, ammoFactory: 1, civilianFactory: 2 }],
    ['balikpapan', 'バリクパパン油田・精油所（東ボルネオ）', 'バリクパパン', 'NL', -1.27, 116.83, 'zone_java_sea', 2, 'major_island', 'airfield', 2, 3, false, [280, 90, 120, 120, 95], ['soerabaja', 'davao', 'tarakan', 'banjarmasin', 'makassar'], { oilField: 2, refinery: 1 }],
    ['darwin', 'ポートダーウィン基地', 'ダーウィン', 'AU', -12.46, 130.84, 'zone_timor_sea', 2, 'medium_island', 'airfield', 3, 3, false, [110, 130, 45, 45, 110], ['soerabaja', 'balikpapan', 'port_moresby', 'brisbane', 'broome', 'port_hedland', 'fremantle'], {}],
    ['port_moresby', 'ポートモレスビー基地', 'モレスビー', 'AU', -9.45, 147.15, 'zone_coral_sea', 2, 'medium_island', 'airfield', 3, 3, false, [95, 120, 50, 50, 100], ['darwin', 'rabaul', 'guadalcanal', 'brisbane'], {}],
    ['brisbane', 'ブリスベン軍港（クイーンズランド州都）', 'ブリスベン', 'AU', -27.47, 153.03, 'zone_tasman', 2, 'major_island', 'airfield', 2, 4, true, [150, 170, 210, 190, 100], ['darwin', 'port_moresby', 'espiritu_santo', 'townsville', 'sydney', 'rockhampton', 'newcastle_au'], { ammoFactory: 1, militaryFactory: 1, civilianFactory: 1 }],
    ['palau', 'パラオ・コロール泊地', 'パラオ', 'JP', 7.34, 134.48, 'zone_carolines', 2, 'medium_island', 'seaplane', 3, 3, false, [40, 20, 60, 70, 20], ['manila', 'davao', 'saipan', 'truk'], { bauxiteMine: 2 }],
    ['saipan', 'サイパン島・ガラパン（南洋庁サイパン支庁）', 'サイパン', 'JP', 15.18, 145.75, 'zone_marianas', 2, 'medium_island', 'airfield', 4, 3, false, [90, 110, 120, 110, 40], ['yokosuka', 'chichijima', 'iwo_jima', 'takao_tw', 'palau', 'truk', 'wake'], {}],
    ['truk', 'トラック諸島環礁（連合艦隊泊地）', 'トラック', 'JP', 7.42, 151.85, 'zone_carolines', 1, 'medium_island', 'airfield', 4, 5, true, [105, 135, 70, 60, 60], ['yokosuka', 'saipan', 'palau', 'rabaul', 'kwajalein'], { ammoFactory: 1 }],
    ['wake', 'ウェーク島航空基地', 'ウェーク', 'US', 19.29, 166.65, 'zone_marshalls', 3, 'atoll', 'airfield', 2, 1, false, [45, 60, 50, 35, 45], ['saipan', 'kwajalein', 'midway'], {}],
    ['kwajalein', 'クェゼリン環礁（マーシャル方面）', 'クェゼリン', 'JP', 8.72, 167.73, 'zone_marshalls', 3, 'atoll', 'airfield', 3, 3, false, [70, 85, 70, 50, 60], ['truk', 'wake', 'pearl_harbor'], {}],
    ['rabaul', 'ラバウル要塞・シンプソン湾', 'ラバウル', 'JP', -4.20, 152.17, 'zone_solomons', 1, 'major_island', 'airfield', 5, 5, false, [90, 115, 45, 45, 60], ['truk', 'guadalcanal', 'port_moresby'], {}],
    ['guadalcanal', 'ガダルカナル・ツラギ泊地', 'ガダルカナル', 'US', -9.44, 160.05, 'zone_solomons', 3, 'medium_island', 'airfield', 2, 3, false, [80, 100, 110, 120, 80], ['rabaul', 'espiritu_santo', 'port_moresby'], {}],
    ['espiritu_santo', 'エスピリトゥサント島（英仏共同統治ニューヘブリディーズ）', 'エスピリトゥサント', 'US', -15.52, 167.18, 'zone_coral_sea', 3, 'major_island', 'airfield', 4, 1, false, [120, 140, 110, 105, 60], ['guadalcanal', 'brisbane', 'pearl_harbor'], {}],
    ['midway', 'ミッドウェー環礁基地', 'ミッドウェー', 'US', 28.21, -177.37, 'zone_central_pacific', 2, 'atoll', 'airfield', 3, 2, false, [65, 80, 25, 25, 60], ['wake', 'pearl_harbor', 'attu'], {}],
    ['pearl_harbor', '真珠湾・オアフ島統合基地', '真珠湾', 'US', 21.35, -157.95, 'zone_central_pacific', 1, 'major_island', 'airfield', 5, 5, true, [400, 430, 140, 130, 290], ['midway', 'kwajalein', 'espiritu_santo', 'san_francisco', 'san_diego'], { refinery: 2, ammoFactory: 2, militaryFactory: 2, civilianFactory: 2 }],
    ['attu', 'アッツ島（アリューシャン西部）', 'アッツ島', 'US', 52.88, 173.15, 'zone_aleutians', 3, 'small_island', 'airfield', 1, 1, false, [25, 30, 30, 40, 25], ['paramushiro', 'midway'], {}],
    ['dutch_harbor', 'ダッチハーバー海軍基地', 'ダッチハーバー', 'US', 53.88, -166.54, 'zone_aleutians', 2, 'medium_island', 'airfield', 3, 3, false, [95, 115, 27, 32, 95], ['adak'], {}],
    ['seattle', 'シアトル・ブレマートン軍港（北西岸工業集約）', 'シアトル', 'US', 47.60, -122.33, 'zone_us_west_coast', 2, 'major_island', 'airfield', 4, 5, true, [300, 340, 362, 332, 300], [], { ironMine: 1, steelWorks: 2, aluminumSmelter: 2, ammoFactory: 3, militaryFactory: 5, civilianFactory: 4 }], // 判断1: ボーキサイト産地（アーカンソー等）は地図外流入へ。鉄鉱・製鉄は北西岸分のみ残し東部・中西部集約分は流入で補う
    ['san_francisco', 'サンフランシスコ・メアアイランド軍港（東海岸・中西部工業の西海岸集約）', 'サンフランシスコ', 'US', 37.78, -122.50, 'zone_us_west_coast', 1, 'major_island', 'airfield', 5, 5, true, [480, 520, 472, 422, 460], ['pearl_harbor', 'seattle'], { oilField: 2, refinery: 4, steelWorks: 2, aluminumSmelter: 2, ammoFactory: 4, cementPlant: 3, militaryFactory: 5, civilianFactory: 4 }], // 判断1: 精油はカリフォルニア実産地。油田は米国本土追加（2026-12-25）でカーン郡分1Lvをベーカーズフィールドへ移転し総量不変。鉄鉱（五大湖等）・ボーキサイト（アーカンソー等）は地図外流入へ。デンバー追加（2027-01-01）で集約分（鉄鉱1・軍需1・民需2）をデンバーへ移転し総量不変
    ['san_diego', 'サンディエゴ軍港（戦闘部隊母港・南西岸工業集約）', 'サンディエゴ', 'US', 32.71, -117.16, 'zone_us_west_coast', 1, 'major_island', 'airfield', 5, 5, true, [420, 460, 472, 432, 400], ['pearl_harbor'], { refinery: 2, steelWorks: 1, ammoFactory: 4, cementPlant: 2, militaryFactory: 5, civilianFactory: 4 }], // エルパソ追加（2027-01-01）で集約分（軍需1・民需1）をエルパソへ移転し総量不変
    // 拠点拡充第3段階8件（321→329、全件tier3・工業なし。1935年施設は上書きで史実値へ）
    ['adak', 'アダック島（アリューシャン中部）', 'アダック', 'US', 51.88, -176.65, 'zone_aleutians', 3, 'small_island', 'airfield', 2, 1, false, [15, 15, 20, 25, 15], ['kiska', 'dutch_harbor'], {}],
    ['kiska', 'キスカ島（アリューシャン西部）', 'キスカ', 'US', 51.97, 177.58, 'zone_aleutians', 3, 'small_island', 'seaplane', 1, 1, false, [15, 20, 20, 25, 15], ['adak'], {}],
    ['kodiak', 'コディアック島（アラスカ湾）', 'コディアック', 'US', 57.79, -152.41, 'zone_aleutians', 3, 'small_island', 'airfield', 2, 2, false, [15, 15, 20, 25, 15], [], {}],
    ['thursday_island', '木曜島・ホーン島（トレス海峡）', '木曜島', 'AU', -10.58, 142.22, 'zone_timor_sea', 3, 'small_island', 'airfield', 2, 1, false, [20, 20, 30, 30, 20], ['merauke', 'port_moresby', 'cairns'], {}],
    ['manokwari', 'マノクワリ（蘭領ニューギニア北岸）', 'マノクワリ', 'NL', -0.86, 134.06, 'zone_coral_sea', 3, 'major_island', 'emergency', 2, 1, false, [20, 15, 25, 25, 15], ['sorong', 'biak'], {}],
    ['alice_springs', 'アリススプリングス（豪州中央部）', 'アリススプリングス', 'AU', -23.81, 133.88, 'zone_timor_sea', 3, 'major_island', 'airfield', 1, 0, false, [10, 10, 15, 15, 15], [], {}],
    ['qui_nhon', 'クイニョン（安南沿岸）', 'クイニョン', 'FR', 13.77, 109.25, 'zone_south_china_sea', 3, 'major_island', 'airfield', 1, 2, false, [25, 20, 50, 45, 25], ['da_nang', 'cam_ranh'], {}],
    ['ternate', 'テルナテ島（北モルッカ）', 'テルナテ', 'NL', 0.79, 127.38, 'zone_java_sea', 3, 'small_island', 'seaplane', 1, 2, false, [15, 15, 25, 20, 15], ['morotai', 'menado', 'ambon', 'sorong'], {}],
    // ディリ後追い（329→330、NEUTRAL＋イベント連動。行定義は潜在港2・飛行場1、1935年は港1・飛行場0）
    ['dili', 'ディリ（ポルトガル領ティモール）', 'ディリ', 'NEUTRAL', -8.56, 125.57, 'zone_timor_sea', 3, 'medium_island', 'airfield', 1, 2, false, [15, 20, 25, 25, 15], ['kupang', 'darwin', 'ambon'], {}],
    // コロンバンガラ後追い（330→331、推し案A: 正式名ラベル・ヴィラ実地座標。行定義は潜在飛行場1・港1、1935年は飛行場0）
    // 基礎産出係数はニュージョージアから小分けし総量相殺。海路はベララベラ―ニュージョージア直通を分割して廃止
    ['kolombangara', 'コロンバンガラ島・ヴィラ（英領ソロモン）', 'コロンバンガラ', 'UK', -8.13, 157.14, 'zone_solomons', 3, 'small_island', 'airfield', 1, 1, false, [5, 5, 10, 10, 5], ['new_georgia', 'vella_lavella'], {}],
    // 拠点拡充第4段階A（331→345、2026-12-25）: 全件tier3・工業ゼロ（パダンのセメント工場1Lvのみ
    // メダン集約分からの移転）。行定義は潜在施設で、1935年・1941年の実在値へは下の上書きで抑える。
    // 人口・守備・prodArrは集約側から分割し総量を膨らませない（docs/base-expansion-stage4a-2026-12-25.md）。
    ['etorofu', '択捉島・単冠湾（紗那・漁業集落）', '択捉島', 'JP', 44.92, 147.77, 'zone_kurils', 3, 'medium_island', 'airfield', 1, 1, false, [10, 10, 15, 15, 10], ['ominato', 'toyohara', 'paramushiro'], {}],
    ['amami_oshima', '奄美大島・古仁屋泊地（名瀬・大島要塞）', '奄美大島', 'JP', 28.14, 129.31, 'zone_east_china_sea', 3, 'medium_island', 'airfield', 1, 2, false, [15, 10, 25, 25, 10], ['kagoshima', 'naha'], {}],
    ['guisui', '帰綏（綏遠省都・平綏線）', '帰綏', 'CN', 40.84, 111.75, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [15, 25, 40, 35, 20], [], {}],
    ['bengbu', '蚌埠（津浦線・淮河河川港）', '蚌埠', 'CN', 32.92, 117.36, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 1, false, [15, 20, 45, 40, 20], [], {}],
    ['yueyang', '岳陽（洞庭湖口・粤漢線河川港）', '岳陽', 'CN', 29.37, 113.13, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 2, false, [10, 15, 20, 20, 10], [], {}],
    ['lang_son', '諒山（ランソン・仏印国境要塞）', '諒山', 'FR', 21.85, 106.76, 'zone_gulf_of_thailand', 3, 'major_island', 'airfield', 1, 0, false, [10, 10, 20, 15, 5], [], {}],
    ['savannakhet', 'サワンナケート（仏領ラオス中南部・メコン河港／国道9号）', 'サワンナケート', 'FR', 16.56, 104.75, 'zone_gulf_of_thailand', 3, 'major_island', 'airfield', 1, 1, false, [15, 20, 40, 40, 20], [], {}],
    ['meiktila', 'メイッティーラ（中部ビルマ鉄道結節）', 'メイッティーラ', 'UK', 20.88, 95.86, 'zone_indian_ocean', 3, 'major_island', 'airfield', 2, 0, false, [20, 25, 45, 40, 25], [], {}],
    ['padang', 'パダン・エマハーフェン港（西スマトラ／オンビリン炭・インダルン・セメント）', 'パダン', 'NL', -0.95, 100.35, 'zone_indian_ocean', 3, 'major_island', 'airfield', 1, 3, false, [25, 15, 20, 20, 15], ['sabang', 'jakarta'], { cementPlant: 1 }],
    ['labuan', 'ラブアン島・ヴィクトリア港（英領泊地）', 'ラブアン', 'UK', 5.28, 115.24, 'zone_south_china_sea', 3, 'small_island', 'airfield', 1, 2, false, [15, 15, 25, 25, 15], ['miri', 'jesselton'], {}],
    ['jesselton', 'ジェッセルトン（英領北ボルネオ西岸港・鉄道起点）', 'ジェッセルトン', 'UK', 5.98, 116.07, 'zone_south_china_sea', 3, 'major_island', 'airfield', 1, 2, false, [20, 20, 40, 40, 20], ['labuan', 'sandakan'], {}],
    ['santa_isabel', 'サンタイサベル島・レカタ湾（英領ソロモン）', 'サンタイサベル', 'UK', -7.58, 158.69, 'zone_solomons', 3, 'medium_island', 'seaplane', 1, 1, false, [5, 5, 10, 10, 5], ['buin', 'new_georgia', 'tulagi'], {}],
    ['port_blair', 'ポートブレア（英領インド・アンダマン諸島）', 'ポートブレア', 'UK', 11.67, 92.75, 'zone_indian_ocean', 3, 'medium_island', 'airfield', 2, 2, false, [5, 5, 10, 10, 5], ['rangoon', 'calcutta', 'madras', 'sabang'], {}],
    ['kokoda', 'ココダ（パプア・オーウェン・スタンレー山脈）', 'ココダ', 'AU', -8.88, 147.74, 'zone_coral_sea', 3, 'major_island', 'airfield', 1, 0, false, [5, 5, 10, 10, 5], [], {}],
    // 拠点拡充第4段階B（345→355、2026-12-25）: ロサンゼルス以外はtier3・工業ゼロ。
    // ロサンゼルスは同日にtier2化（人口・港・工業の純増を認める。東海岸・中西部が
    // オフマップ抽象化されているため。造船は緊急造船枠の移転で船台純増なし・工廠なし）。
    // ポートランドの造船も緊急造船枠の移転。行定義は潜在施設で1935年・1941年の
    // 実在値へ上書きで抑える（docs/base-expansion-stage4b-2026-12-25.md、
    // docs/los-angeles-tier2-2026-12-25.md）。
    ['los_angeles', 'ロサンゼルス・ロングビーチ港（サンペドロ湾・航空機工業集約）', 'ロサンゼルス', 'US', 33.73, -118.28, 'zone_us_west_coast', 2, 'major_island', 'airfield', 2, 4, false, [180, 160, 260, 240, 120], ['san_diego', 'san_francisco', 'pearl_harbor'], { oilField: 2, refinery: 2, steelWorks: 1, ammoFactory: 2, cementPlant: 1, militaryFactory: 4, civilianFactory: 4 }],
    ['portland', 'ポートランド（コロンビア川河港）', 'ポートランド', 'US', 45.52, -122.68, 'zone_us_west_coast', 3, 'major_island', 'airfield', 1, 2, false, [30, 30, 18, 18, 30], ['seattle', 'san_francisco'], { civilianFactory: 1 }],
    ['sitka', 'シトカ（アラスカ南東部）', 'シトカ', 'US', 57.05, -135.33, 'zone_aleutians', 3, 'medium_island', 'seaplane', 2, 1, false, [10, 10, 8, 8, 10], ['seattle', 'kodiak'], {}],
    ['cold_bay', 'コールドベイ（アラスカ半島）', 'コールドベイ', 'US', 55.20, -162.72, 'zone_aleutians', 3, 'major_island', 'airfield', 3, 1, false, [10, 10, 8, 8, 10], ['dutch_harbor', 'kodiak'], {}],
    ['sovetskaya_gavan', 'ソヴェツカヤ・ガヴァン／ワニノ（タタール海峡）', 'ソヴェツカヤ・ガヴァン', 'SU', 48.97, 140.28, 'zone_kurils', 3, 'major_island', 'airfield', 1, 3, false, [10, 10, 8, 8, 10], ['nikolaevsk', 'vladivostok', 'alexandrovsk_sakhalinsky'], {}],
    ['posyet', 'ポシェット・ハサン（沿海州南端・国境港）', 'ポシェット', 'SU', 42.65, 130.81, 'zone_sea_of_japan', 3, 'major_island', 'airfield', 1, 1, false, [15, 15, 9, 9, 5], ['vladivostok', 'rajin'], {}],
    ['iman', 'イマン（ウスリー線・ウスリー川）', 'イマン', 'SU', 45.93, 133.73, 'zone_manchuria', 3, 'major_island', 'airfield', 2, 0, false, [15, 20, 9, 9, 20], [], {}],
    ['borzya', 'ボルジャ・ダウリヤ（ザバイカル国境駅地帯）', 'ボルジャ', 'SU', 50.38, 116.52, 'zone_manchuria', 3, 'major_island', 'airfield', 2, 0, false, [15, 20, 9, 9, 20], [], {}],
    ['alexandrovsk_sakhalinsky', 'アレクサンドロフスク・サハリンスキー（北樺太行政中心）', 'アレクサンドロフスク', 'SU', 50.90, 142.16, 'zone_kurils', 3, 'major_island', 'airfield', 1, 2, false, [10, 15, 9, 9, 15], ['nikolaevsk', 'toyohara'], {}],
    ['birobidzhan', 'ビロビジャン（ユダヤ自治州・シベリア鉄道）', 'ビロビジャン', 'SU', 48.79, 132.92, 'zone_manchuria', 3, 'major_island', 'airfield', 2, 0, false, [20, 25, 9, 9, 0], [], {}],
    // 全拠点点検 判断5（2026-12-25、355→357）: モンゴル・チベットは陣営追加なしの
    // NEUTRAL拠点1件ずつで表す（tier3・工業ゼロ・港0）。モンゴル人口は1935年国勢
    // 調査73.8万人、首都圏は約8万人として人口8。ラサは市街約3万人で人口3。
    // 飛行場は潜在Lv2（ウランバートル）・Lv1（ラサ）まで、1935年は未設営Lv0。
    ['ulaanbaatar', 'ウランバートル（モンゴル人民共和国首都）', 'ウランバートル', 'NEUTRAL', 47.92, 106.92, 'zone_manchuria', 3, 'major_island', 'airfield', 1, 0, false, [15, 20, 40, 40, 10], [], {}],
    ['lhasa', 'ラサ（チベット政府所在地）', 'ラサ', 'NEUTRAL', 29.65, 91.10, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [10, 15, 25, 25, 5], [], {}],
    // アメリカ本土拠点10件（357→367、2026-12-25。docs/us-mainland-expansion-2026-12-25.md）。
    // サクラメントのみtier2（州都・鉄道工場・中央渓谷農業・河川港）、他はtier3。
    // 工業はサクラメント（民需2・軍需1）とベーカーズフィールド油田1（サンフランシスコ
    // 集約分からの移転で原油総量不変）のみ。銅（アリゾナ・ユタ）は未モデル化資源のため
    // 既存物資へ抽象化しない（鉄鋼・屑鉄へ寄せると産地錯誤になるため）。
    // 行定義は1935年値で、飛行場・港の上限は下のcap表、1941年値は上書きで表す。
    // 監査（2026-12-25担当2）: 1935年飛行場Lv1は全件民間飛行場で説明できる
    // （スカイハーバー1928年・ソルトレイク郵便飛行場1920年・メリル1929年・
    // ウィークス1923年・サタヴィル1930年・カーン郡1927年・ブース1926年・
    // フェルツ1920年・ハバード1929年・ラスベガス1929年。軍用飛行場の先取りではない）。
    // ボイシは現空港の用地取得が1936年だが旧ブース市営飛行場が1926年から実在する
    // ためLv1（旧実装のLv0は是正）。サクラメント軍需1はSP鉄道工場（平均約3,000名）の
    // 軍民両用分で、マクレラン（サクラメント航空補給廠・入居1938年）の先取りではない。
    ['phoenix', 'フェニックス（アリゾナ州都・航空訓練潜在地）', 'フェニックス', 'US', 33.45, -112.07, 'zone_us_west_coast', 3, 'major_island', 'airfield', 1, 0, false, [10, 10, 20, 10, 10], [], {}],
    ['salt_lake_city', 'ソルトレイクシティ（ユタ州都・オグデン兵器廠集約）', 'ソルトレイクシティ', 'US', 40.76, -111.89, 'zone_us_west_coast', 3, 'major_island', 'airfield', 1, 0, false, [15, 15, 30, 25, 15], [], {}],
    ['anchorage', 'アンカレッジ（アラスカ鉄道・クック湾）', 'アンカレッジ', 'US', 61.22, -149.90, 'zone_aleutians', 3, 'major_island', 'airfield', 1, 1, false, [10, 10, 8, 10, 10], ['kodiak', 'sitka'], {}],
    ['fairbanks', 'フェアバンクス（アラスカ内陸・タナナ川河川港）', 'フェアバンクス', 'US', 64.84, -147.72, 'zone_aleutians', 3, 'major_island', 'airfield', 1, 1, false, [10, 10, 8, 10, 10], [], {}], // タナナ川河川港Lv1・上流区分（外輪船ネナナ号等がネナナで鉄道と接続しユーコン川へ運航。ただし下流のネナナ・ユーコン河口に拠点が無いため河川辺は張らず、入港制限・結氷・受入量だけモデル化。アンカレッジとは河川で繋がらない）
    ['sacramento', 'サクラメント（カリフォルニア州都・サザン・パシフィック鉄道工場）', 'サクラメント', 'US', 38.58, -121.49, 'zone_us_west_coast', 2, 'major_island', 'airfield', 1, 1, false, [20, 20, 80, 70, 30], ['san_francisco'], { militaryFactory: 1, civilianFactory: 2 }],
    ['bakersfield', 'ベーカーズフィールド（カーン郡油田）', 'ベーカーズフィールド', 'US', 35.37, -119.02, 'zone_us_west_coast', 3, 'major_island', 'airfield', 1, 0, false, [15, 10, 20, 15, 10], [], { oilField: 1 }],
    ['boise', 'ボイシ（アイダホ州都）', 'ボイシ', 'US', 43.62, -116.21, 'zone_us_west_coast', 3, 'major_island', 'airfield', 1, 0, false, [10, 10, 20, 15, 10], [], {}],
    ['spokane', 'スポケーン（ワシントン東部鉄道結節）', 'スポケーン', 'US', 47.66, -117.43, 'zone_us_west_coast', 3, 'major_island', 'airfield', 1, 0, false, [15, 15, 30, 25, 15], [], {}],
    ['reno', 'リノ（ネバダ州・シエラ山脈東麓）', 'リノ', 'US', 39.53, -119.81, 'zone_us_west_coast', 3, 'major_island', 'airfield', 1, 0, false, [10, 10, 15, 12, 10], [], {}],
    ['las_vegas', 'ラスベガス（ネバダ州・ボルダーダム近郊）', 'ラスベガス', 'US', 36.17, -115.14, 'zone_us_west_coast', 3, 'major_island', 'airfield', 1, 0, false, [10, 10, 12, 6, 10], [], {}],
    // デンバー・エルパソ追加（392→394、2027-01-01。docs/us-denver-elpaso-addition-2027-01-01.md）。
    // 地図東端を103°Wへ広げ実座標で置く。工業は西海岸集約分（SF・サンディエゴ）と
    // 地図外流入（鉄鋼・石炭・セメント）から相殺し総量を膨らませない。人口・糧食・
    // 真水は未表現だった内陸都市分として純増（米国人口は現実の約3%の圧縮のまま）。
    // デンバー: 1930年国勢調査28.8万人。デンバー市営空港1929年開港（後のステープルトン）（Lv1。
    // ローリー飛行場1938年開設で1941年Lv2）。軍需1は鉄道工場・ゴム製品等の軍民両用、
    // 民需2は食肉加工・製粉・鉱山用品、製鉄1はプエブロのCF&I製鉄所（コロラド唯一の
    // 一貫製鉄所）を集約、鉄鉱1は西部鉱山（ユタ・ワイオミング等）、セメント1は
    // コロラド産、炭鉱1はコロラド炭田（COAL_MINES表）。
    ['denver', 'デンバー（コロラド州都・プエブロ製鉄集約）', 'デンバー', 'US', 39.74, -104.99, 'zone_us_west_coast', 2, 'major_island', 'airfield', 1, 0, false, [50, 70, 140, 120, 70], [], { ironMine: 1, steelWorks: 1, cementPlant: 1, militaryFactory: 1, civilianFactory: 2 }],
    // エルパソ: 1930年国勢調査10.2万人。ビッグス飛行場（フォート・ブリス、1920年代から
    // 実在。1941年Lv2）。軍需1はSP・テキサス＆パシフィック鉄道工場の軍民両用、
    // 民需1はASARCO製錬所・精錬と綿花。守備はフォート・ブリス騎兵駐屯地。
    ['el_paso', 'エルパソ（フォート・ブリス・リオグランデ国境）', 'エルパソ', 'US', 31.76, -106.49, 'zone_us_west_coast', 2, 'major_island', 'airfield', 1, 0, false, [25, 35, 60, 50, 40], [], { militaryFactory: 1, civilianFactory: 1 }],
    // 日本本土7拠点追加（394→401、2027-01-01。docs/japan-mainland-base-addition-2027-01-01.md）。
    // 全件tier3・相殺なし純増。工業は浜松民需1・松山民需1・釧路炭鉱1のみ
    // （留萌は積出港として炭鉱なし、浜松に軍需は置かない。航空機工場は1941年以降）。
    ['hamamatsu', '浜松（遠州・陸軍浜松飛行場）', '浜松', 'JP', 34.71, 137.73, 'zone_home_islands', 3, 'major_island', 'airfield', 2, 1, false, [75, 85, 185, 175, 85], ['nagoya', 'tokyo'], { civilianFactory: 1 }],
    ['matsuyama', '松山（伊予・三津浜港）', '松山', 'JP', 33.84, 132.77, 'zone_home_islands', 3, 'major_island', 'airfield', 1, 2, false, [55, 65, 160, 150, 65], ['takamatsu', 'hiroshima', 'kure'], { civilianFactory: 1 }],
    ['miyazaki', '宮崎（日向・県都）', '宮崎', 'JP', 31.91, 131.42, 'zone_home_islands', 3, 'major_island', 'airfield', 1, 1, false, [40, 50, 140, 140, 50], ['saiki', 'kagoshima'], {}],
    ['kushiro', '釧路（道東・太平洋炭礦）', '釧路', 'JP', 42.98, 144.38, 'zone_kurils', 3, 'major_island', 'airfield', 1, 3, false, [80, 90, 165, 160, 70], ['muroran', 'etorofu', 'ominato'], {}],
    ['obihiro', '帯広（十勝平野・帯広飛行場）', '帯広', 'JP', 42.92, 143.20, 'zone_home_islands', 3, 'major_island', 'airfield', 1, 0, false, [40, 50, 160, 160, 50], [], {}], // 帯広飛行場は1932年完成、陸軍帯広第一飛行場となるのは1940年（歴史考証2027-01-01）
    ['wakkanai', '稚内（宗谷海峡・稚泊連絡船）', '稚内', 'JP', 45.42, 141.67, 'zone_kurils', 3, 'major_island', 'airfield', 1, 2, false, [50, 60, 120, 120, 50], ['toyohara', 'rumoi'], {}],
    ['rumoi', '留萌（留萌炭田積出港）', '留萌', 'JP', 43.94, 141.64, 'zone_sea_of_japan', 3, 'major_island', 'airfield', 0, 2, false, [50, 70, 120, 115, 50], ['wakkanai', 'akita', 'niigata'], {}],
    // 追加拠点候補 第1候補群8件（401→409、2027-01-01。docs/base-addition-first-group-2027-01-01.md）。
    // 全件tier3・工業ゼロ・相殺なし純増。行定義の飛行場は潜在値を含み、1935年・1941年の
    // 実在値へは下の上書きで抑える（哈密・喀什・マウントアイザ・アルバカーキは1935年Lv1実在。歴史考証2027-01-01）。
    ['hami', '哈密（新疆東部・西北公路要衝）', '哈密', 'CN', 42.83, 93.52, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [15, 15, 25, 20, 10], [], {}],
    ['kashgar', '喀什（カシュガル・新疆南西部）', '喀什', 'CN', 39.47, 75.99, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [15, 15, 30, 25, 10], [], {}],
    ['tongliao', '通遼（満州西部鉄道結節）', '通遼', 'MAN', 43.65, 122.24, 'zone_manchuria', 3, 'major_island', 'airfield', 1, 0, false, [20, 20, 40, 35, 15], [], {}],
    ['gangneung', '江陵（朝鮮東海岸中部・注文津港）', '江陵', 'JP', 37.75, 128.88, 'zone_sea_of_japan', 3, 'major_island', 'airfield', 1, 1, false, [20, 20, 35, 30, 15], ['wonsan', 'busan'], {}],
    ['sibu', 'シブ（サラワク中部・ラジャン川河川港）', 'シブ', 'UK', 2.29, 111.83, 'zone_south_china_sea', 3, 'major_island', 'airfield', 1, 2, false, [15, 15, 30, 30, 10], ['kuching', 'miri'], {}],
    ['visakhapatnam', 'ヴィザガパタム（英領インド東海岸港）', 'ヴィザガパタム', 'UK', 17.69, 83.22, 'zone_indian_ocean', 3, 'major_island', 'airfield', 1, 3, false, [30, 30, 50, 45, 20], ['calcutta', 'madras'], {}],
    ['mount_isa', 'マウントアイザ（クイーンズランド内陸鉱山町）', 'マウントアイザ', 'AU', -20.73, 139.49, 'zone_coral_sea', 3, 'major_island', 'airfield', 1, 0, false, [10, 10, 15, 10, 10], [], {}],
    ['albuquerque', 'アルバカーキ（ニューメキシコ鉄道結節）', 'アルバカーキ', 'US', 35.08, -106.65, 'zone_us_west_coast', 3, 'major_island', 'airfield', 1, 0, false, [15, 15, 30, 20, 15], [], {}],
    // 中国本土追加拠点推し8件（409→417、2027-01-01。docs/china-mainland-base-addition-2027-01-01.md）。
    // 全件tier3・工業ゼロ・相殺なし純増。行定義の飛行場は潜在値で、西寧（1931年開設）
    // 以外は1935年・1941年ともLv0へ上書きで抑える。新疆2件は迪化型でCN所有。
    ['yining', '伊寧（グルジャ・イリ地方）', '伊寧', 'CN', 43.98, 81.32, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [10, 10, 20, 20, 10], [], {}],
    ['aksu', '阿克蘇（タリム盆地北縁）', '阿克蘇', 'CN', 41.17, 80.26, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [10, 10, 20, 15, 10], [], {}],
    ['xining', '西寧（青海省都）', '西寧', 'CN', 36.62, 101.78, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [10, 15, 25, 20, 10], [], {}],
    ['yantai', '煙台（芝罘・山東半島北岸）', '煙台', 'CN', 37.46, 121.45, 'zone_yellow_sea', 3, 'major_island', 'airfield', 1, 2, false, [15, 15, 35, 30, 15], ['dalian', 'qingdao'], {}],
    ['wuzhou', '梧州（西江・桂江合流点）', '梧州', 'CN', 23.48, 111.28, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 2, false, [15, 15, 35, 30, 15], ['guangzhou'], {}],
    ['baise', '百色（右江沿岸・広西西部）', '百色', 'CN', 23.90, 106.62, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 1, false, [10, 10, 25, 25, 10], ['nanning'], {}],
    ['wanxian', '万県（長江上流・三峡西端）', '万県', 'CN', 30.81, 108.41, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 2, false, [15, 15, 40, 35, 15], ['yichang', 'chongqing'], {}],
    ['gejiu', '個旧・蒙自（碧色寨回廊・雲南南部錫鉱山）', '個旧', 'CN', 23.36, 103.15, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [10, 10, 25, 20, 10], [], {}],
    // 中国本土第2群15件（417→432、2027-01-01。docs/china-mainland-base-addition-stage2-2027-01-01.md）。
    // 全件tier3・工業ゼロ・相殺なし純増。行定義の飛行場は潜在値で1935年は全件Lv0、
    // 1941年は芷江（1936年以降整備）のみLv1。昌都・シガツェはNEUTRAL判断待ちで入れない。
    ['kuqa', '庫車（天山南路）', '庫車', 'CN', 41.72, 82.90, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [10, 10, 20, 15, 10], [], {}],
    ['hotan', '和田（タリム盆地南縁）', '和田', 'CN', 37.11, 79.92, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [10, 10, 20, 15, 10], [], {}],
    ['tacheng', '塔城（新疆北西部国境）', '塔城', 'CN', 46.75, 82.98, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [10, 10, 20, 15, 10], [], {}],
    ['altay', '阿勒泰（アルタイ山麓）', '阿勒泰', 'CN', 47.85, 88.13, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [10, 10, 15, 15, 10], [], {}],
    ['dunhuang', '敦煌（河西回廊西端）', '敦煌', 'CN', 40.14, 94.66, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [10, 10, 20, 15, 10], [], {}],
    ['wuwei', '武威（涼州・河西回廊）', '武威', 'CN', 37.93, 102.63, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [10, 15, 25, 20, 10], [], {}],
    ['duolun', '多倫（察東特別自治区）', '多倫', 'MAN', 42.20, 116.48, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [10, 10, 25, 20, 10], [], {}],
    ['beihai', '北海（広西沿岸・条約港）', '北海', 'CN', 21.48, 109.12, 'zone_south_china_sea', 3, 'major_island', 'airfield', 1, 2, false, [15, 15, 30, 25, 15], ['zhanjiang', 'haikou'], {}],
    ['yibin', '宜賓（長江・岷江合流点）', '宜賓', 'CN', 28.75, 104.64, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 2, false, [15, 15, 35, 30, 15], ['chongqing'], {}],
    ['simao', '思茅（雲南南部・茶集散地）', '思茅', 'CN', 22.79, 100.97, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [10, 10, 20, 20, 10], [], {}],
    ['xingyi', '興義（貴州南西部）', '興義', 'CN', 25.09, 104.90, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [10, 10, 25, 20, 10], [], {}],
    ['linfen', '臨汾（山西南部）', '臨汾', 'CN', 36.09, 111.52, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [10, 15, 30, 25, 10], [], {}],
    ['xinyang', '信陽（平漢線沿線）', '信陽', 'CN', 32.13, 114.06, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [10, 15, 30, 25, 10], [], {}],
    ['shangrao', '上饒（浙贛線沿線）', '上饒', 'CN', 28.45, 117.94, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [10, 15, 30, 25, 10], [], {}],
    ['zhijiang', '芷江（湘西・湘黔公路）', '芷江', 'CN', 27.45, 109.68, 'zone_china_inland', 3, 'major_island', 'airfield', 2, 0, false, [10, 10, 25, 20, 10], [], {}],
    ['kochi', '高知（土佐湾・浦戸港）', '高知', 'JP', 33.56, 133.53, 'zone_home_islands', 3, 'major_island', 'airfield', 0, 2, true, [20, 20, 35, 30, 15], ['matsuyama', 'okayama'], {}],
    ['matsue', '松江（宍道湖・島根県庁所在地）', '松江', 'JP', 35.47, 133.05, 'zone_home_islands', 3, 'major_island', 'airfield', 0, 1, true, [15, 15, 30, 25, 10], ['maizuru', 'hiroshima'], {}],
    ['nagano', '長野（信越本線要衝・善光寺門前町）', '長野', 'JP', 36.65, 138.19, 'zone_home_islands', 3, 'major_island', 'airfield', 0, 0, false, [20, 20, 35, 30, 15], [], {}],
    ['abashiri', '網走（オホーツク海沿岸・流氷の港）', '網走', 'JP', 44.02, 144.27, 'zone_home_islands', 3, 'major_island', 'airfield', 0, 2, true, [10, 10, 20, 15, 10], ['kushiro', 'wakkanai'], {}],
    ['nemuro', '根室（根室半島・納沙布岬）', '根室', 'JP', 43.33, 145.58, 'zone_home_islands', 3, 'major_island', 'airfield', 0, 2, true, [10, 10, 20, 15, 10], ['kushiro', 'etorofu'], {}],
    ['minamitorishima', '南鳥島（マーカス島・最東端の孤島）', '南鳥島', 'JP', 24.29, 153.98, 'zone_central_pacific', 3, 'small_island', 'airfield', 0, 1, true, [5, 5, 10, 10, 5], ['chichijima', 'wake'], {}],
    ['nuku_hiva', 'ヌクヒバ（マルケサス諸島・仏領）', 'ヌクヒバ', 'FR', -8.91, -140.10, 'zone_south_pacific', 3, 'medium_island', 'seaplane', 0, 1, true, [5, 5, 10, 10, 5], ['tahiti', 'pearl_harbor'], {}],
    ['christmas_island_indian', 'クリスマス島（インド洋・英領リン鉱石島）', 'クリスマス島', 'UK', -10.45, 105.69, 'zone_indian_ocean', 3, 'small_island', 'airfield', 0, 1, true, [5, 5, 10, 10, 5], ['jakarta', 'fremantle'], {}],
    ['provideniya', 'プロヴィデニヤ（チュクチ半島・ベーリング海峡港）', 'プロヴィデニヤ', 'SU', 64.42, -173.23, 'zone_aleutians', 3, 'major_island', 'airfield', 0, 1, true, [5, 5, 10, 10, 5], ['nome', 'anadyr'], {}],
    ['ust_kut', 'ウスチクート（レナ川上流・河川港）', 'ウスチクート', 'SU', 56.79, 105.77, 'zone_manchuria', 3, 'major_island', 'airfield', 0, 1, true, [10, 10, 20, 15, 10], ['yakutsk'], {}],
    ['aldan', 'アルダン（レナ公路中継・金鉱地帯）', 'アルダン', 'SU', 58.60, 125.39, 'zone_manchuria', 3, 'major_island', 'airfield', 0, 0, false, [10, 10, 20, 15, 10], [], {}],
    ['okhotsk', 'オホーツク（オホーツク海沿岸・旧ロシア太平洋拠点）', 'オホーツク', 'SU', 59.37, 143.24, 'zone_kurils', 3, 'major_island', 'airfield', 0, 1, true, [5, 5, 10, 10, 5], ['magadan', 'nikolaevsk'], {}],
    ['semipalatinsk', 'セミパラチンスク（イルティシュ河畔・トルクスィブ要衝）', 'セミパラチンスク', 'SU', 50.41, 80.23, 'zone_manchuria', 3, 'major_island', 'airfield', 1, 0, false, [20, 20, 40, 35, 15], [], {}],
    ['pavlodar', 'パヴロダル（イルティシュ河畔・河川港）', 'パヴロダル', 'SU', 52.29, 76.95, 'zone_manchuria', 3, 'major_island', 'airfield', 0, 1, true, [15, 15, 30, 25, 10], ['omsk'], {}],
    ['frunze', 'フルンゼ（キルギス共和国首都・旧ピシュペク）', 'フルンゼ', 'SU', 42.87, 74.59, 'zone_manchuria', 3, 'major_island', 'airfield', 1, 0, false, [20, 20, 40, 35, 15], [], {}],
    ['samarkand', 'サマルカンド（中央アジア鉄道要衝・古都）', 'サマルカンド', 'SU', 39.65, 66.96, 'zone_manchuria', 3, 'major_island', 'airfield', 1, 0, false, [25, 25, 45, 40, 20], [], {}],
    ['choibalsan', 'チョイバルサン（モンゴル東部・ヘルレン河畔）', 'チョイバルサン', 'NEUTRAL', 48.07, 114.53, 'zone_manchuria', 3, 'major_island', 'airfield', 0, 0, false, [10, 10, 20, 15, 10], [], {}],
    ['juneau', 'ジュノー（アラスカ準州都・インサイドパッセージ）', 'ジュノー', 'US', 58.30, -134.42, 'zone_aleutians', 3, 'major_island', 'airfield', 0, 2, true, [10, 10, 20, 15, 10], ['sitka'], {}] /* アンカレッジ直行はインサイドパッセージ迂回が過大なためシトカ経由 */,
    // 拠点拡充第4段階C（367→374、2026-12-26。docs/base-expansion-stage4c-2026-12-26.md）。
    // 全件tier3・工業ゼロ。行定義は潜在施設で、1935年・1941年の実在値へ上書きで抑える。
    // 人口・守備・prodArrは集約側（佐世保・蘭州・バンコク・マニラ・ダッチハーバー・
    // 真珠湾・カントン）から分割し総量を膨らませない。クラスノヤルスクは西方シベリアを
    // 地図内経済圏へ広げる判断とセットのため入れない（判断事項として記録文書に残す）。
    ['saiki', '佐伯（佐伯海軍航空隊・豊後水道）', '佐伯', 'JP', 32.96, 131.90, 'zone_home_islands', 3, 'major_island', 'airfield', 2, 1, false, [15, 15, 10, 10, 10], ['kure'], {}],
    ['zhangye', '張掖（河西回廊・甘州）', '張掖', 'CN', 38.93, 100.45, 'zone_china_inland', 3, 'major_island', 'airfield', 1, 0, false, [10, 15, 10, 10, 10], [], {}],
    ['nakhon_si_thammarat', 'ナコンシータマラート（シャム南部・シャム湾岸）', 'ナコンシータマラート', 'TH', 8.43, 99.96, 'zone_gulf_of_thailand', 3, 'major_island', 'airfield', 2, 1, false, [10, 10, 10, 10, 10], ['chumphon', 'songkhla'], {}],
    ['cagayan_de_oro', 'カガヤン・デ・オロ（ミンダナオ北岸港）', 'カガヤン・デ・オロ', 'US', 8.48, 124.64, 'zone_philippines', 3, 'major_island', 'airfield', 2, 2, false, [15, 15, 12, 12, 10], ['zamboanga', 'davao'], {}],
    ['shemya', 'シェミヤ島（アリューシャン西部・無人島）', 'シェミヤ島', 'US', 52.72, 174.11, 'zone_aleutians', 3, 'small_island', 'airfield', 3, 1, false, [5, 5, 8, 8, 5], ['attu', 'kiska'], {}],
    ['hilo', 'ヒロ（ハワイ島・ヒロ港）', 'ヒロ', 'US', 19.72, -155.07, 'zone_central_pacific', 3, 'major_island', 'airfield', 2, 2, false, [20, 20, 10, 10, 10], ['pearl_harbor'], {}],
    ['howland_baker', 'ハウランド・ベーカー島（米領・植民地化事業）', 'ハウランド・ベーカー', 'US', 0.50, -176.55, 'zone_central_pacific', 3, 'atoll', 'airfield', 2, 1, false, [5, 5, 3, 2, 5], ['canton', 'tarawa'], {}]
  ];

  // === 鉄道・主要陸路ネットワーク（日満鮮・中国大陸幹線鉄道・援蒋公路） ===
  const STRATEGIC_RAILWAYS_RAW = [
    ['dalian', 'anzan', '満鉄本線（大連—鞍山）'], ['anzan', 'liaoyang', '満鉄本線（鞍山—遼陽）'], ['liaoyang', 'mukden', '満鉄本線（遼陽—奉天）'], ['mukden', 'fushun', '撫順線（奉天—撫順）'],
    ['mukden', 'siping', '満鉄連京線（奉天—四平街）'], ['siping', 'hsinking', '満鉄連京線（四平街—新京）'], ['hsinking', 'harbin', '京哈線（新京—ハルビン）'], 
    ['harbin', 'botanko', '浜綏線（ハルビン—牡丹江）'], ['harbin', 'tsitsihar', '浜洲線（ハルビン—チチハル）'], ['busan', 'daegu', '京釜線（釜山—大邱）'], ['daegu', 'daejeon', '京釜線（大邱—大田）'], ['daejeon', 'keijo', '京釜線（大田—京城）'],
    ['keijo', 'pyongyang', '京義線（京城—平壌）'], ['pyongyang', 'sinuiju', '京義線（平壌—新義州）'], ['sinuiju', 'andong', '鴨緑江橋梁連絡（新義州—安東）'], ['andong', 'benxi', '安奉線（安東—本渓湖）'], ['keijo', 'wonsan', '京元線（京城—元山）'], ['wonsan', 'hamhung', '咸鏡線（元山—咸興）'], ['hamhung', 'konan', '咸鏡線（咸興—興南）'],
    ['konan', 'seishin', '咸鏡線（興南—羅南—清津）'], ['seishin', 'yanji', '京図線（清津—図們—延吉）'], 
    
     ['xuzhou', 'bengbu', '津浦線（徐州—蚌埠）'], ['bengbu', 'nanjing', '津浦線南段（蚌埠—浦口—南京）'], ['hefei', 'bengbu', '淮南連絡路（合肥—淮南—蚌埠）'],
    ['mukden', 'jinzhou', '奉山線（奉天—錦州）'], ['jinzhou', 'shanhaiguan', '奉山線（錦州—山海関）'],
    ['shanhaiguan', 'tangshan', '北寧線（山海関—昌黎—灤県—唐山）'], ['tangshan', 'tianjin', '北寧線（唐山—蘆台—天津）'], ['tianjin', 'beiping', '北寧線（天津—北平）'], ['jinzhou', 'chengde', '錦承線（錦州—承徳、1936年開通）'],
    ['chengde', 'beiping', '熱河連絡路（承徳—古北口—北平）'], ['beiping', 'zhangjiakou', '平綏線（北平—張家口）'],
    ['zhangjiakou', 'datong', '平綏線（張家口—大同）'], ['datong', 'guisui', '平綏線（大同—帰綏）'], ['guisui', 'baotou', '平綏線（帰綏—包頭）'],
    ['lianyungang', 'xuzhou', '隴海線東段（連雲港—海州—邳州—徐州）'], ['xuzhou', 'kaifeng', '隴海線（徐州—開封）'], ['kaifeng', 'zhengzhou', '隴海線（開封—鄭州）'],
    ['tianjin', 'jinan', '津浦線（天津—済南）'], ['jinan', 'xuzhou', '津浦線（済南—徐州）'], ['jinan', 'qingdao', '膠済線（済南—青島）'],
    ['beiping', 'shijiazhuang', '平漢線北段（北平—石家荘）'], ['shijiazhuang', 'taiyuan', '正太線（石家荘—太原）'], ['shijiazhuang', 'zhengzhou', '平漢線（石家荘—鄭州）'],
    ['zhengzhou', 'luoyang', '隴海線（鄭州—洛陽）'], ['luoyang', 'xian', '隴海線西段（洛陽—西安）'],
    ['zhengzhou', 'xinyang', '平漢線南段（鄭州—漯河—信陽）'], ['xinyang', 'wuhan', '平漢線南段（信陽—孝感—武漢）'], ['datong', 'taiyuan', '同蒲線（大同—太原、1939年開通）'],
    ['chengdu', 'chongqing', '成渝公路（成都—重慶）'], ['chengdu', 'kunming', '川滇公路（成都—昆明）'], ['guiyang', 'chongqing', '川黔公路（貴陽—重慶）'],
    ['guiyang', 'kunming', '滇黔公路（貴陽—昆明）'], ['guilin', 'liuzhou', '湘桂線（桂林—柳州、1939年開通）'],
    ['liuzhou', 'nanning', '桂南公路（柳州—南寧）'], ['liuzhou', 'guiyang', '黔桂公路（柳州—貴陽）'],
     ['xian', 'lanzhou', '西蘭公路（西安—蘭州）'],
    ['hanzhong', 'chengdu', '川陝公路（漢中—広元—綿陽—成都、1936年開通）'], ['hanzhong', 'chongqing', '川陝連絡路（漢中—巴中—達県—重慶、1937年開通）'], ['yanan', 'xian', '陝甘寧連絡路（延安—西安）'],
    ['yanan', 'taiyuan', '晋陝連絡路（延安—太原）'], ['shanghai', 'nanjing', '京滬鉄道（上海—南京）'],
    ['shanghai', 'hangzhou', '滬杭線（上海—杭州）'], ['hangzhou', 'shangrao', '浙贛線（杭州—金華—玉山—上饒、1936年開通）'], ['shangrao', 'nanchang', '浙贛線（上饒—鷹潭—南昌、1936年開通）'], ['shangrao', 'nanchang', '浙贛連絡路（上饒—鷹潭—南昌）'],
    ['nanchang', 'jiujiang', '南潯鉄道（南昌—永修—徳安—九江）'], ['jiujiang', 'wuhan', '長江水運（九江—黄石—武漢）'], ['jiujiang', 'nanjing', '長江水運（九江—安慶—蕪湖—南京）'], ['nanchang', 'changsha', '浙贛西線（南昌—株洲—長沙、1937年開通）'],
     ['wuhan', 'yueyang', '粤漢線北段（武漢—岳陽）'], ['yueyang', 'changsha', '粤漢線北段（岳陽—長沙）'], ['yueyang', 'wuhan', '長江水運（岳陽—武漢）'],
    ['changsha', 'hengyang', '粤漢線（長沙—衡陽、1936年開通）'], ['hengyang', 'shaoguan', '粤漢線南段（衡陽—韶関、1936年開通）'], ['shaoguan', 'guangzhou', '粤漢線（韶関—広州）'], ['guangzhou', 'hong_kong', '広九鉄道（広州—九龍・香港）'],
     ['nanning', 'lang_son', '鎮南関公路（南寧—諒山）'], ['lang_son', 'hanoi', 'ハノイ—ランソン鉄道（仏印北部メートル軌）'],
    ['hanoi', 'gejiu', '滇越鉄道（ハノイ—老街—碧色寨—蒙自・個旧）'], ['gejiu', 'kunming', '滇越鉄道・個碧石鉄道（個旧—碧色寨—開遠—宜良—昆明）'], ['nanning', 'baise', '桂滇公路（南寧—平果—田東—百色）'], ['baise', 'kunming', '桂滇公路（百色—富寧—硯山—昆明）'],
    ['kunming', 'chongqing', '川滇公路（昆明—貴陽—重慶）'], ['rangoon', 'toungoo', 'ビルマ鉄道（ラングーン—タウングー）'], ['toungoo', 'meiktila', 'ビルマ鉄道（タウングー—ピンマナ—タジー—メイッティーラ）'], ['meiktila', 'mandalay', 'ビルマ鉄道（メイッティーラ—タジー—マンダレー）'], ['mandalay', 'lashio', 'ビルマ鉄道（マンダレー—ラシオ）'], ['mandalay', 'myitkyina', 'ビルマ鉄道北線（マンダレー—ミートキーナ）'], ['rangoon', 'moulmein', 'ビルマ鉄道テナセリム線（ラングーン—モールメイン）'], ['rangoon', 'yenangyaung', 'イラワジ川水運（ラングーン—プローム—イェナンジャウン）'], ['yenangyaung', 'mandalay', 'イラワジ川水運（イェナンジャウン—マンダレー）'], ['yenangyaung', 'meiktila', 'チャウク連絡路（イェナンジャウン—チャウク—ミンジャン—メイッティーラ）'], ['imphal', 'kalewa', 'カボウ渓谷連絡路（インパール—タム—カレワ）'], ['kalewa', 'mandalay', 'チンドウィン川水運（カレワ—モンユワ—マンダレー）'], ['myitkyina', 'lashio', 'ビルマ北部連絡路（ミートキーナ—ラシオ）'],
    ['lashio', 'baoshan', '滇緬公路・ビルマルート（ラシオ—畹町—龍陵—保山、1938年開通）'], ['baoshan', 'dali', '滇緬公路（保山—永平—大理、1938年開通）'], ['dali', 'kunming', '滇緬公路（大理—昆明、1938年開通）'],
    ['ube', 'kure', '山陽本線（宇部—呉）'],
    ['osaka', 'kyoto', '東海道本線（大阪—京都）'], ['kyoto', 'nagoya', '東海道本線（京都—中京）'],
    ['nagoya', 'hamamatsu', '東海道本線（中京—浜松）'], ['hamamatsu', 'tokyo', '東海道本線（浜松—京浜）'], ['osaka', 'maizuru', '福知山・舞鶴線（阪神—舞鶴）'],
    ['maizuru', 'kanazawa', '北陸本線（舞鶴—金沢）'], ['kanazawa', 'niigata', '北陸本線（金沢—新潟）'], ['niigata', 'tokyo', '上越線（新潟—京浜）'],
    ['tokyo', 'kamaishi', '東北本線・岩手軽便鉄道連絡（京浜—花巻—遠野—釜石）'], ['kamaishi', 'ominato', '東北本線・大湊線連絡（釜石—盛岡—野辺地—大湊）'],
    ['niigata', 'akita', '羽越本線（新潟—秋田）'], ['akita', 'aomori', '奥羽本線（秋田—青森）'], ['aomori', 'ominato', '東北本線・大湊線（青森—大湊）'], ['aomori', 'hakodate', '青函連絡船（青森—函館）'], ['hakodate', 'muroran', '函館本線（函館—室蘭）'],
    ['guangzhou','shantou','潮汕連絡路（広州—汕頭）'],
    ['bangkok', 'prachuap', 'シャム南線鉄道（バンコク—プラチュアップ）'], ['prachuap', 'chumphon', 'シャム南線鉄道（プラチュアップ—チュンポン）'], ['chumphon', 'nakhon_si_thammarat', 'シャム南線鉄道（チュンポン—ナコンシータマラート）'], ['nakhon_si_thammarat', 'hat_yai', 'シャム南線鉄道（ナコンシータマラート—ハジャイ）'], ['hat_yai', 'songkhla', 'シャム南線ソンクラー支線鉄道（ハジャイ—ソンクラー）'], ['kota_bharu', 'kuala_lumpur', 'マレー半島東岸線鉄道（トゥンパット—グマス—クアラルンプール）'], ['hat_yai', 'alor_setar', 'マレー縦貫鉄道（ハジャイ—パダンブサール—アロースター）'], ['alor_setar', 'ipoh', 'マレー縦貫鉄道（アロースター—バターワース—イポー）'], ['ipoh', 'kuala_lumpur', 'マレー縦貫鉄道（イポー—クアラルンプール）'], ['kuala_lumpur', 'singapore', 'マレー縦貫鉄道（クアラルンプール—シンガポール）'], ['ipoh', 'penang', 'マレー鉄道ペナン渡船連絡船（イポー—バターワース—ペナン）'],
    ['bangkok', 'chiang_mai', 'シャム北線鉄道（バンコク—チェンマイ）'], ['bangkok', 'khorat', 'シャム東北線鉄道（バンコク—コラート）'], ['bangkok', 'kanchanaburi', '泰緬国境連絡路（バンコク—カンチャナブリ）'], ['khorat', 'vientiane', 'メコン連絡路（コラート—ノンカーイ—ヴィエンチャン）'], ['bangkok', 'phnom_penh', 'カンボジア連絡路（バンコク—アランヤプラテート—バッタンバン—プノンペン）'], ['phnom_penh', 'saigon', 'カンボジア連絡路（プノンペン—サイゴン）'], ['chiang_mai', 'lashio', 'シャン連絡路（チェンマイ—チェンライ—ケントゥン—ラシオ）'],
    ['hanoi', 'haiphong', '滇越鉄道東端（ハノイ—ハイフォン）'], ['hanoi', 'da_nang', '仏印縦貫鉄道北半分（ハノイ—ヴィン—ドンハ—フエ—トゥーラン、1927年開通）'], ['da_nang', 'qui_nhon', '仏印縦貫鉄道南半分（トゥーラン—クイニョン、1936年開通）'], ['qui_nhon', 'cam_ranh', '仏印縦貫鉄道南半分（クイニョン—ニャチャン—カムラン湾、1936年開通）'], ['cam_ranh', 'saigon', '仏印縦貫鉄道南端（カムラン湾—タップチャム—ファンティエット—サイゴン、1913年開通）'],
    ['hanoi', 'vientiane', 'ラオス連絡路（ハノイ—ヴィエンチャン）'], ['vientiane', 'luang_prabang', 'メコン上流連絡路（ヴィエンチャン—ルアンプラバン）'], ['vientiane', 'savannakhet', 'メコン連絡路（ヴィエンチャン—タケーク—サワンナケート）'], ['savannakhet', 'da_nang', '国道9号連絡路（サワンナケート—ラオバオ—ドンハ—トゥーラン）'], ['savannakhet', 'khorat', 'メコン渡船・東北シャム連絡路（サワンナケート—ムクダーハーン—コンケン—コラート）'],
    ['jakarta', 'bandung', 'ジャワ縦貫鉄道（バタビア—バンドン）'], ['bandung', 'semarang', '南ジャワ線鉄道（バンドン—タシクマラヤ—クロヤ—ジョグジャカルタ—スマラン）'], ['taipei', 'takao_tw', '台湾縦貫鉄道（基隆—台北—台中—高雄）'], ['haikou', 'sanya', '海南島連絡路（海口—三亜）'], ['jakarta', 'semarang', 'ジャワ縦貫鉄道（バタビア—スマラン）'], ['semarang', 'soerabaja', 'ジャワ縦貫鉄道（スマラン—スラバヤ）'], ['jakarta', 'batavia', 'スンダ海峡連絡船（バタビア—パレンバン）'], ['medan', 'pekanbaru', 'スマトラ縦貫連絡路（メダン—ペカンバル）'], ['pekanbaru', 'batavia', 'スマトラ縦貫連絡路（ペカンバル—パレンバン）'], ['kuala_lumpur', 'kuantan', 'マレー東海岸連絡路（ベントン—ベンタ経由）'], ['hat_yai', 'pattani', '南シャム連絡路（ハジャイ—パッタニー）'], ['pattani', 'kota_bharu', '南シャム・マレー連絡路（スンガイコロク—ランタウパンジャン経由）'], ['moulmein', 'tavoy', 'テナセリム連絡路（モールメイン—イェー—タボイ）'], ['aparri', 'lingayen', 'ルソン北岸連絡路（ラオアグ—ビガン経由）'],
    ['balikpapan', 'banjarmasin', 'ボルネオ東岸連絡路（バリクパパン—バンジャルマシン）'], ['sibu', 'miri', 'サラワク沿岸連絡路（シブ—ビントゥル—ミリ）'], // クチン—シブ自動車道は1960年代まで無くラジャン川河川辺で接続。シブ—ミリ連絡路も自動車道ではなく沿岸の小道・沿岸移動の低容量抽象（縦貫道は1985年全通、歴史考証2027-01-01）
    ['miri', 'jesselton', '北ボルネオ連絡路（ミリ—ブルネイ—ボーフォート—ジェッセルトン）'], ['jesselton', 'sandakan', '北ボルネオ連絡路（ジェッセルトン—ラナウ—サンダカン）'],
    ['makassar', 'menado', 'セレベス縦貫連絡路（マカッサル—メナド）'], ['makassar', 'kendari', 'セレベス南東連絡路（マカッサル—コラカ—ケンダリ）'],
    ['manila', 'clark', 'ルソン北線鉄道（マニラ—クラーク）'], ['clark', 'lingayen', 'ルソン北線鉄道（クラーク—ダグパン—リンガエン）'], ['lingayen', 'baguio', 'ルソン山地連絡路（リンガエン—バギオ）'], ['buin', 'bougainville', 'ブーゲンビル島沿岸連絡路（ブイン—キエタ）'], ['cape_gloucester', 'rabaul', 'ニューブリテン北岸連絡路（ケープグロスター—ラバウル）'], ['manila', 'legazpi', 'ルソン南線鉄道（マニラ—レガスピ、1938年開通）'], ['zamboanga', 'cagayan_de_oro', 'ミンダナオ連絡路（サンボアンガ—カガヤン・デ・オロ）'], ['cagayan_de_oro', 'davao', 'ミンダナオ連絡路（カガヤン・デ・オロ—ダバオ）'],
    ['sapporo', 'muroran', '室蘭本線（札幌—室蘭）'], ['sendai', 'tokyo', '東北本線（仙台—京浜）'],
    ['hiroshima', 'kure', '山陽本線（広島—呉）'], ['hiroshima', 'okayama', '山陽本線（広島—岡山）'], ['okayama', 'kobe', '山陽本線（岡山—神戸）'], ['kobe', 'osaka', '東海道本線（神戸—大阪）'],
    ['kagoshima', 'kumamoto', '鹿児島本線（鹿児島—熊本）'], ['saiki', 'miyazaki', '日豊本線（佐伯—宮崎）'], ['miyazaki', 'kagoshima', '日豊本線（宮崎—鹿児島）'], ['kumamoto', 'kitakyushu', '鹿児島本線（熊本—北九州）'], ['sasebo', 'kitakyushu', '長崎・佐世保線（佐世保—北九州）'],
    ['yokosuka', 'tokyo', '横須賀線（横須賀—京浜）'],
    ['vladivostok', 'ussuriysk', 'ウスリー線（ウラジオストク—ヴォロシーロフ）'], ['ussuriysk', 'iman', 'ウスリー線（ヴォロシーロフ—イマン）'], ['iman', 'khabarovsk', 'ウスリー線（イマン—ハバロフスク）'], ['khabarovsk', 'birobidzhan', 'シベリア鉄道アムール線（ハバロフスク—ビロビジャン）'], ['birobidzhan', 'svobodny', 'シベリア鉄道アムール線（ビロビジャン—スヴォボードヌイ）'], ['svobodny', 'chita', 'シベリア鉄道（スヴォボードヌイ—チタ）'], ['chita', 'ulan_ude', 'シベリア鉄道（チタ—ウラン・ウデ）'], ['ulan_ude', 'irkutsk', 'シベリア鉄道（ウラン・ウデ—イルクーツク）'], ['krasnoyarsk', 'irkutsk', 'シベリア鉄道（クラスノヤルスク—カンスク—タイシェト—ニジネウジンスク—トゥルン—ジマ—チェレムホヴォ—イルクーツク）'], ['novosibirsk', 'krasnoyarsk', 'シベリア鉄道（ノボシビルスク—タイガ—マリインスク—アチンスク—クラスノヤルスク）'], ['omsk', 'novosibirsk', 'シベリア鉄道（オムスク—バラビンスク—ノボシビルスク）'], ['novosibirsk', 'kemerovo', 'シベリア鉄道支線（ノボシビルスク—ユルガ—トプキ—ケメロヴォ）'], ['yakutsk', 'aldan', 'レナ公路連絡路（ヤクーツク—ハンディガ—アルダン）'],
    ['aldan', 'svobodny', 'レナ公路連絡路（アルダン—ティンダ—スヴォボードヌイ）'],
    // 拠点追加第2段階: アルタイ鉄道・トルクスィブ経路（経由点都市は拠点化しない）とカラガンダ接続、
    // カイバル峠陸路。カラガンダ—アルマ・アタ直通鉄道は1953年（モインティ—チュー）のため張らない。
    ['novosibirsk', 'barnaul', 'アルタイ鉄道（ノボシビルスク—チョレパノヴォ—バルナウル）'],
    ['barnaul', 'semipalatinsk', 'アルタイ鉄道（バルナウル—ルブツォフスク—セミパラチンスク）'],
    ['semipalatinsk', 'alma_ata', 'トルクスィブ鉄道（セミパラチンスク—アヤゴズ—アクトガイ—ウシュトベ—アルマ・アタ）'],
    ['alma_ata', 'tashkent', 'トルクスィブ鉄道・中央アジア鉄道（アルマ・アタ—チュー—ルゴヴァーヤ—ジャンブール—チムケント—タシュケント）'],
    ['omsk', 'karaganda', 'カザフ鉄道（オムスク—ペトロパブロフスク—コクシェタウ—アクモリンスク—カラガンダ）'],
    ['lahore', 'kabul', 'カイバル峠連絡路（ラホール—ラーワルピンディー—ペシャーワル—カイバル峠—ジャラーラーバード—カブール）'],
    ['chita', 'borzya', '外満州線（チタ—ボルジャ）'], ['borzya', 'manzhouli', '外満州線（ボルジャ—ダウリヤ—満洲里）'], ['manzhouli', 'hailar', '浜洲線西端（満洲里—ハイラル）'], ['hailar', 'tsitsihar', '浜洲線西段（ハイラル—チチハル）'], ['suifenhe', 'botanko', '浜綏線（綏芬河—牡丹江）'],
    ['vladivostok', 'posyet', '沿岸連絡路（ウラジオストク—ハサン—ポシェット、1941年開通）'],
    // 拠点拡充第4段階B: 国境連絡路・樺太縦貫・米国西海岸鉄道（容量は連絡路既定160、
    // 渡河・峠は要衝で減衰。ソヴェツカヤ・ガヴァン鉄道は1945年開通で年代制御）
    ['posyet', 'rajin', '国境連絡路（ポシェット—豆満江—羅津）'], ['posyet', 'yanji', '琿春連絡路（ポシェット—琿春—延吉）'],
    ['iman', 'jixi', '国境連絡路（イマン—ウスリー川—密山—鶏西）'],
    ['borzya', 'hailar', 'ステップ連絡路（ボルジャ—ハイラル）'],
    // 判断5: モンゴル・チベットへの連絡路（鉄道なし。容量はステップ70・高原35）
    ['ulan_ude', 'ulaanbaatar', 'ステップ連絡路（ウラン・ウデ—キャフタ—ウランバートル）'],
    ['ulaanbaatar', 'zhangjiakou', 'ステップ連絡路（ウランバートル—サインシャンド—エレンホト—張家口）'],
    ['borzya', 'choibalsan', 'ステップ連絡路（ボルジャ—チョイバルサン）'],
    ['choibalsan', 'ulaanbaatar', 'ステップ連絡路（チョイバルサン—ウンドルハーン—ウランバートル）'],
    ['lanzhou', 'xining', '甘青公路（蘭州—西寧）'], ['xining', 'lhasa', 'チベット高原連絡路（西寧—玉樹—ナクチュ—ラサ）'], ['xining', 'zhangye', '青海連絡路（西寧—門源—祁連—張掖）'],
    ['chengdu', 'lhasa', 'チベット高原連絡路（成都—康定—巴塘—ニンティ—ラサ）'],
    ['birobidzhan', 'jiamusi', 'アムール渡河連絡路（ビロビジャン—同江—佳木斯）'],
    ['komsomolsk', 'sovetskaya_gavan', 'シベリア鉄道バム線東端（コムソモリスク—ソヴェツカヤ・ガヴァン、1945年開通）'],
    ['alexandrovsk_sakhalinsky', 'toyohara', '樺太縦貫連絡路（アレクサンドロフスク—50度線—豊原）'],
    ['seattle', 'portland', '米西海岸鉄道（シアトル—ポートランド）'],
    // アメリカ本土追加（2026-12-25）: ポートランド—サンフランシスコ直通は
    // サクラメント経由へ分割。内陸網は実在幹線（GN/NP・UP・SP・ATSF）に寄せ、
    // 鉄道の無い区間（ボイシ—リノ、ベーカーズフィールド—ラスベガス、
    // フェニックス—ラスベガス、リノ—ラスベガス）は公路連絡路（容量160）とする。
    ['portland', 'sacramento', '米西海岸鉄道（ポートランド—ユージーン—レディング—サクラメント）'],
    ['sacramento', 'san_francisco', '米西海岸鉄道（サクラメント—マルティネス—サンフランシスコ）'],
    ['san_francisco', 'los_angeles', '米西海岸鉄道（サンフランシスコ—ロサンゼルス）'], ['los_angeles', 'san_diego', '米西海岸鉄道（ロサンゼルス—サンディエゴ）'],
    ['seattle', 'spokane', '米北部鉄道（シアトル—ウェナッチー—スポケーン）'],
    ['spokane', 'portland', '米北部鉄道（スポケーン—パスコ—コロンビア峡谷—ポートランド）'],
    ['portland', 'boise', '米オレゴン・ショートライン（ポートランド—ペンドルトン—ボイシ）'],
    ['boise', 'salt_lake_city', '米オレゴン・ショートライン（ボイシ—ポカテッロ—オグデン—ソルトレイクシティ）'],
    ['boise', 'reno', '米内陸公路連絡路（ボイシ—ウィネマッカ—リノ）'],
    ['salt_lake_city', 'reno', '米ユタ・ネバダ鉄道（ソルトレイクシティ—オグデン—ウィネマッカ—リノ）'],
    ['reno', 'sacramento', '米シエラ越え鉄道（リノ—トラッキー—ドナー峠—サクラメント）'],
    ['sacramento', 'bakersfield', '米サン・ホアキン鉄道（サクラメント—ストックトン—フレズノ—ベーカーズフィールド）'],
    ['bakersfield', 'los_angeles', '米テハチャピ鉄道（ベーカーズフィールド—テハチャピ峠—ロサンゼルス）'],
    ['bakersfield', 'las_vegas', '米内陸公路連絡路（ベーカーズフィールド—バーストウ—ラスベガス）'],
    ['las_vegas', 'los_angeles', '米南西鉄道（ラスベガス—バーストウ—ロサンゼルス）'],
    ['las_vegas', 'salt_lake_city', '米南西鉄道（ラスベガス—カリエンテ—プロボ—ソルトレイクシティ）'],
    ['phoenix', 'las_vegas', '米砂漠公路連絡路（フェニックス—キングマン—ボルダーダム—ラスベガス）'],
    ['phoenix', 'los_angeles', '米南西鉄道（フェニックス—ユマ—インディオ—ロサンゼルス）'],
    // デンバー・エルパソ追加（2027-01-01）。東方（カンザスシティ・シカゴ・テキサス）へは
    // 地図外のため辺を張らない（流入は地図外流入のまま）。
    ['salt_lake_city', 'denver', '米ユニオン・パシフィック鉄道（ソルトレイクシティ—オグデン—エバンストン—ローリンズ—シャイアン—デンバー）'],
    ['denver', 'albuquerque', '米コロラド＆サザン／アッチソン・トピカ＆サンタフェ鉄道（デンバー—プエブロ—トリニダード—ラトン峠—ラスベガス（NM）—アルバカーキ）'], ['albuquerque', 'el_paso', '米アッチソン・トピカ＆サンタフェ鉄道（アルバカーキ—ラス・クルーセス—エルパソ）'],
    ['phoenix', 'el_paso', '米サザン・パシフィック鉄道（フェニックス—ツーソン—ローズバーグ—デミング—エルパソ）'],
    ['reno', 'las_vegas', '米内陸公路連絡路（リノ—トノパー—ラスベガス）'],
    ['anchorage', 'fairbanks', 'アラスカ鉄道（アンカレッジ—タルキートナ—デナリ—ネナナ—フェアバンクス）'],
    ['nanjing', 'hefei', '寧合公路（南京—合肥）'], ['hefei', 'wuhan', '合漢公路（合肥—武漢）'],
    ['xinyang', 'xiangyang', '平漢線連絡路（信陽—隨州—襄陽）'], ['xiangyang', 'wuhan', '漢襄公路（襄陽—武漢）'], ['xiangyang', 'yichang', '襄宜公路（襄陽—宜昌）'],
    ['yichang', 'yueyang', '長江水運（宜昌—岳陽）'], ['yichang', 'wanxian', '長江水運・三峡航路（宜昌—万県）'], ['wanxian', 'chongqing', '長江水運（万県—重慶）'],
    ['hengyang', 'guilin', '湘桂線（衡陽—桂林、1938年開通）'], ['nanchang', 'ganzhou', '贛江連絡路（南昌—贛州）'],
    ['ganzhou', 'shaoguan', '贛粤連絡路（贛州—韶関）'], ['hangzhou', 'wenzhou', '浙東沿岸連絡路（杭州—温州）'], ['wenzhou', 'fuzhou', '閩浙沿岸連絡路（温州—福州）'], ['fuzhou', 'xiamen', '福厦公路（福州—莆田—泉州—厦門、厦門島渡船含む）'],
    ['xian', 'baoji', '隴海線西段（西安—宝鶏、1936年開通）'], ['baoji', 'lanzhou', '西蘭公路西段（宝鶏—蘭州）'], ['baoji', 'hanzhong', '川陝公路・宝漢段（宝鶏—鳳県—留壩—漢中、1936年開通）'],
    ['lanzhou', 'yinchuan', '寧蘭公路（蘭州—銀川）'], ['yinchuan', 'baotou', '綏寧連絡路（銀川—包頭）'], ['yinchuan', 'yanan', '陝寧連絡路（銀川—延安）'],
    ['urumqi', 'hami', '西北公路・西北ルート（迪化—吐魯番—哈密）'], ['hami', 'dunhuang', '西北公路・西北ルート（哈密—星星峡—安西—敦煌）'], ['dunhuang', 'yumen', '西北公路・西北ルート（敦煌—安西—玉門）'], ['kashgar', 'aksu', '新疆公路（喀什—巴楚—阿克蘇）'], ['aksu', 'kuqa', '新疆公路（阿克蘇—庫車）'], ['kuqa', 'urumqi', '新疆公路（庫車—庫爾勒—吐魯番—迪化）'], ['kashgar', 'hotan', '新疆公路（喀什—莎車—和田）'], ['tacheng', 'yining', '新疆公路（塔城—博楽—伊寧）'], ['tacheng', 'urumqi', '新疆公路（塔城—克拉瑪依—石河子—迪化）'], ['altay', 'urumqi', '新疆公路（阿勒泰—富蘊—阜康—迪化）'], ['yining', 'alma_ata', '新疆公路（伊寧—ホルゴス—ジャルケント—アルマ・アタ）'], ['yining', 'urumqi', '新疆公路（伊寧—精河—奎屯—石河子—迪化）'], ['kashgar', 'alma_ata', '新疆公路（喀什—トルガルト峠—ナルイン—フルンゼ—アルマ・アタ）'], ['yumen', 'zhangye', '西北公路・西北ルート（玉門—嘉峪関—酒泉—張掖）'], ['zhangye', 'wuwei', '西北公路・西北ルート（張掖—山丹—武威）'], ['wuwei', 'lanzhou', '西北公路・西北ルート（武威—古浪—蘭州）'],
    ['zhanjiang', 'nanning', '桂南沿岸連絡路（広州湾—南寧）'], ['zhanjiang', 'guangzhou', '粤西沿岸連絡路（広州湾—広州）'],
    ['hsinking', 'jilin', '京図線（新京—吉林）'], ['jilin', 'yanji', '京図線（吉林—延吉）'],
    ['yanji', 'botanko', '図佳線（延吉—牡丹江、1937年開通）'],
    ['harbin', 'jiamusi', '綏佳線（ハルビン—綏化—佳木斯、1940年開通）'], ['jiamusi', 'botanko', '図佳線（佳木斯—牡丹江、1937年開通）'], ['jiamusi', 'harbin', '松花江水運（佳木斯—ハルビン）'],
    ['mukden', 'tonghua', '東辺道公路（奉天—通化）'], ['tonghua', 'jilin', '吉海公路（通化—吉林）'], ['tonghua', 'andong', '安東連絡路（通化—安東）'],
    ['chengde', 'chifeng', '葉峰線（承徳—葉柏寿—赤峰、1936年開通）'], ['chifeng', 'jinzhou', '錦赤連絡路（赤峰—錦州）'], ['chifeng', 'hsinking', '鄭通連絡路（赤峰—鄭家屯—新京）'],
    ['anzan', 'yingkou', '営口線（鞍山—営口）'], ['yingkou', 'jinzhou', '遼西沿岸連絡路（営口—錦州）'],
    ['svobodny', 'blagoveshchensk', 'アムール支線（スヴォボードヌイ—ベロゴルスク—ブラゴヴェシチェンスク）'], ['blagoveshchensk', 'heihe', 'アムール連絡船（ブラゴヴェシチェンスク—黒河・渡船）'], ['heihe', 'tsitsihar', '北黒連絡路（黒河—チチハル）'],
    ['khabarovsk', 'komsomolsk', 'ヴォロチャーエフカ・ジョムギ鉄道（ハバロフスク—コムソモリスク、1940年開通）'], ['komsomolsk', 'khabarovsk', 'アムール水運（コムソモリスク—ハバロフスク）'], ['komsomolsk', 'nikolaevsk', 'アムール水運（コムソモリスク—ニコラエフスク）'],
    ['ussuriysk', 'suifenhe', '東清鉄道浜綏線東端（ヴォロシーロフ—ポグラニチナヤ—綏芬河）'], ['toyohara', 'wakkanai', '稚泊連絡船・樺太東線（豊原—大泊—稚内）'], ['hailar', 'chifeng', '西満連絡路（ハイラル—赤峰）'], ['chifeng', 'mukden', '熱河・遼西連絡路（赤峰—奉天）'],
    // 稚泊連絡船は1923年開航の大泊—稚内航路で、大泊—豊原は樺太東線。稚内—大湊の直行連絡路は史実に無いため張らない（本州へは宗谷本線—函館本線—青函連絡船経由。歴史考証2027-01-01）
    ['sapporo', 'asahikawa', '函館本線（札幌—旭川）'], ['sapporo', 'hakodate', '函館本線（札幌—小樽—函館）'],
    // 日本本土7拠点追加（2027-01-01）: 予讃線連絡・根室本線・宗谷本線・留萌本線
    ['takamatsu', 'matsuyama', '予讃本線（高松—松山）'], ['sapporo', 'obihiro', '函館本線・根室本線（札幌—滝川—富良野—帯広）'], ['obihiro', 'kushiro', '根室本線（帯広—釧路）'],
    ['asahikawa', 'wakkanai', '宗谷本線（旭川—稚内）'], ['sapporo', 'rumoi', '函館本線・留萠本線（札幌—深川—留萠）'], // 予讃本線は1933年改称（予讃線は1988年）、留萠本線は1931年改称で表記も留萠（1997年に留萌へ。歴史考証2027-01-01）
    ['sendai', 'aomori', '東北本線（仙台—青森）'], ['kyoto', 'maizuru', '山陰本線・舞鶴線（京都—舞鶴）'],
    ['okayama', 'takamatsu', '宇高連絡船（岡山—高松）'], ['takamatsu', 'hiroshima', '瀬戸内連絡船（高松—広島）'],
    ['ube', 'moji', '関門連絡船（宇部—下関—門司）'], ['moji', 'kitakyushu', '鹿児島本線（門司—北九州）'],
    ['kitakyushu', 'nagasaki', '長崎本線（北九州—長崎）'], ['nagasaki', 'kumamoto', '島原連絡船（長崎—熊本）'],
    ['keijo', 'incheon', '京仁線（京城—仁川）'], ['daejeon', 'gwangju', '湖南線（大田—光州）'], ['gwangju', 'mokpo', '湖南線（光州—羅州—木浦）'],
    ['daejeon', 'jeonju', '全羅線（大田—裡里—全州）'], ['jeonju', 'gwangju', '全羅・松麗線（全州—順天—光州、1937年開通）'],
    ['pyongyang', 'wonsan', '平元線（平壌—高原—元山、1941年開通）'], ['seishin', 'rajin', '北鮮東部・雄羅線（清津—雄基—羅津、1935年開通）'],
    ['benxi', 'mukden', '安奉線（本渓湖—奉天）'],
    ['jinzhou', 'fuxin', '新義・錦承線（錦州—義県—阜新、1938年開通）'], ['fuxin', 'mukden', '阜新—新立屯連絡路（奉山線接続）'],
    ['siping', 'tonghua', '平梅・梅輯線（四平街—梅河口—通化、1938年開通）'], ['ulanhot', 'tsitsihar', '洮索・洮昂線（王爺廟—白城—洮南—昂昂渓—チチハル）'],
    ['ulanhot', 'siping', '興安連絡路（王爺廟—四平街）'], ['botanko', 'jixi', '林密線（牡丹江—林口—密山炭田、1937年開通）'],
    // インド鉄道（広軌幹線が主、ラジプターナ・アッサム・南インドはメートル軌）・セイロン鉄道
    ['calcutta', 'patna', '東インド鉄道（カルカッタ—アサンソル—パトナ）'], ['patna', 'delhi', '東インド鉄道（パトナ—アラーハーバード—カーンプル—デリー）'], ['delhi', 'lahore', '北西鉄道（デリー—アンバーラー—ラホール）'],
    ['lahore', 'karachi', '北西鉄道（ラホール—ムルターン—カラチ）'], ['delhi', 'ahmedabad', 'ラジプターナ鉄道（デリー—ジャイプル—アーメダバード）'],
    ['ahmedabad', 'bombay', 'ボンベイ・バローダ鉄道（アーメダバード—スーラト—ボンベイ）'], ['ahmedabad', 'karachi', 'ラジプターナ鉄道（アーメダバード—ハイデラバード・シンド—カラチ）'],
    ['bombay', 'nagpur', 'グレート・インディアン半島鉄道（ボンベイ—ブサワル—ナーグプル）'], ['nagpur', 'calcutta', 'ベンガル・ナーグプル鉄道（ナーグプル—ラーイプル—カルカッタ）'],
    ['delhi', 'nagpur', 'グレート・インディアン半島鉄道（デリー—ボーパール—ナーグプル）'], ['nagpur', 'hyderabad', 'インド中部鉄道（ナーグプル—カジペート—ハイデラバード）'],
    ['hyderabad', 'madras', 'マドラス・南方マラータ鉄道（ハイデラバード—ベズワーダ—マドラス）'], ['madras', 'bangalore', 'マドラス・南方マラータ鉄道（マドラス—ジョーラールペット—バンガロール）'],
    ['calcutta', 'dimapur', 'アッサム・ベンガル鉄道（カルカッタ—パンドゥ渡船—グワーハーティー—ディマプル）'],
    ['calcutta', 'visakhapatnam', '東海岸鉄道（ベンガル・ナーグプル鉄道、カルカッタ—カタック—ヴィザガパタム）'], ['visakhapatnam', 'madras', '東海岸鉄道（マドラス・南方マラータ鉄道、ヴィザガパタム—ベズワーダ—マドラス）'], ['bombay', 'madras', 'グレート・インディアン半島鉄道（ボンベイ—プーナ—ソーラープル—ライチュール—グンタカル—マドラス）'],
    ['dimapur', 'imphal', 'アッサム連絡路（ディマプル—コヒマ—インパール）'], ['calcutta', 'chittagong', 'アッサム・ベンガル鉄道（カルカッタ—ゴールンド渡船—チャンドプール—チッタゴン）'], ['chittagong', 'dimapur', 'アッサム・ベンガル鉄道（チッタゴン—ルムディング—ディマプル）'], ['dimapur', 'dibrugarh', 'アッサム・ベンガル鉄道（ディマプル—ディブルガル）'], ['colombo', 'trincomalee', 'セイロン鉄道（コロンボ—トリンコマリー）'],
    ['madras', 'colombo', 'マドラス—コロンボ連絡船（ボート・メール、ダヌシュコディ—タライマンナール）'],
    // 豪州鉄道（州別軌間: QLD狭軌・NSW標準軌・VIC/SA広軌・WA狭軌・大陸横断は標準軌+WA狭軌）・NZ狭軌
    ['cairns', 'townsville', 'クイーンズランド鉄道（ケアンズ—タウンズビル）'], ['townsville', 'rockhampton', 'クイーンズランド鉄道（タウンズビル—ロックハンプトン）'],
    ['rockhampton', 'brisbane', 'クイーンズランド鉄道（ロックハンプトン—ブリスベン）'], ['brisbane', 'newcastle_au', '豪州東岸鉄道（ブリスベン—カジノ—ニューカッスル）'],
    ['newcastle_au', 'sydney', 'ニューサウスウェールズ鉄道（ニューカッスル—シドニー）'], ['sydney', 'canberra', 'ニューサウスウェールズ鉄道（シドニー—キャンベラ）'],
    ['sydney', 'melbourne', '豪州南東鉄道（シドニー—オールバリー—メルボルン）'], ['melbourne', 'adelaide', 'ヴィクトリア鉄道（メルボルン—アデレード）'],
    ['adelaide', 'kalgoorlie', '大陸横断鉄道（アデレード—テロウィー—クォーン—ポートオーガスタ—クック—カルグーリー）'], ['kalgoorlie', 'perth', '西オーストラリア鉄道イースタン線（カルグーリー—メレディン—ノーサム—パース）'], ['adelaide', 'alice_springs', '中央豪州鉄道（アデレード—ポートオーガスタ—マリー—アリススプリングス）'], ['alice_springs', 'darwin', 'スチュアート・ハイウェイ連絡路（アリススプリングス—テナントクリーク—キャサリン—ダーウィン、1940年開通）'], ['perth', 'fremantle', '西オーストラリア鉄道（パース—フリーマントル）'],
    ['perth', 'geraldton', '西オーストラリア鉄道ミッドランド線（パース—モーラ—ジェラルトン）'], ['geraldton', 'port_hedland', '西豪州連絡路（ジェラルトン—カーナーボン—ポートヘッドランド）'], ['port_hedland', 'broome', 'ピルバラ連絡路（ポートヘッドランド—ブルーム）'],
    ['auckland', 'wellington', 'ニュージーランド鉄道（オークランド—ウェリントン）'], ['wellington', 'christchurch', 'クック海峡連絡船（ウェリントン—リトルトン—クライストチャーチ）'], ['buna', 'kokoda', 'ココダ道連絡路（ブナ—ココダ）'], ['kokoda', 'port_moresby', 'ココダ道連絡路（ココダ—ポートモレスビー）'],
    // 第1候補群8件（2027-01-01）: 通遼鉄道結節・江陵陸路・マウントアイザ鉄道
    ['siping', 'tongliao', '四鄭線・大鄭線（四平街—鄭家屯—通遼）'], ['tongliao', 'jinzhou', '大鄭線・奉山線（通遼—彰武—大虎山—錦州）'],
    ['keijo', 'gangneung', '江原連絡路（京城—原州—大関嶺峠—江陵）'],
    ['townsville', 'mount_isa', 'クイーンズランド鉄道グレート・ノーザン線（タウンズビル—チャーターズタワーズ—ヒューエンデン—ジュリアクリーク—クロンカリー—ダッチェス—マウントアイザ、1929年開通）'],
    // 中国本土推し8件（2027-01-01）: 煙台は鉄道なし（1956年まで）で公路、梧州は西江河川辺＋柳州公路
    ['yantai', 'jinan', '山東連絡路（煙台—濰県—青州—済南）'], ['duolun', 'zhangjiakou', '内モンゴル連絡路（多倫—沽源—張家口）'], ['duolun', 'chengde', '内モンゴル連絡路（多倫—圍場—承徳）'], ['beihai', 'nanning', '広西沿岸連絡路（北海—欽州—南寧）'], ['yibin', 'chengdu', '川南連絡路（宜賓—楽山—成都）'], ['yibin', 'kunming', '川滇連絡路（宜賓—昭通—曲靖—昆明）'], ['simao', 'kunming', '滇南連絡路（思茅—元江—玉渓—昆明）'], ['simao', 'dali', '滇西連絡路（思茅—景東—南澗—大理）'], ['xingyi', 'kunming', '黔滇連絡路（興義—曲靖—昆明）'], ['xingyi', 'guiyang', '黔西南連絡路（興義—安順—貴陽）'], ['xingyi', 'baise', '黔桂連絡路（興義—田林—百色）'], ['linfen', 'taiyuan', '同蒲線南段（臨汾—介休—太原、1935年開通）'], ['linfen', 'luoyang', '晋豫連絡路（臨汾—運城—三門峡—洛陽）'], ['zhijiang', 'changsha', '湘黔公路（芷江—黔陽—常徳—長沙）'], ['zhijiang', 'guiyang', '湘黔公路（芷江—銅仁—遵義—貴陽）'],
    ['kochi', 'matsuyama', '土讃線（高知—須崎—宇和島—松山、1935年開通）'],
    ['kochi', 'okayama', '四国連絡船（高知—徳島—高松—岡山）'],
    ['matsue', 'maizuru', '山陰本線（松江—米子—鳥取—舞鶴）'],
    ['matsue', 'hiroshima', '山陰・芸備連絡路（松江—三次—広島）'],
    ['nagano', 'tokyo', '信越本線（長野—軽井沢—高崎—京浜）'],
    ['nagano', 'niigata', '信越本線（長野—直江津—新潟）'],
    ['nagano', 'kanazawa', '北陸連絡路（長野—糸魚川—富山—金沢）'],
    ['abashiri', 'asahikawa', '石北本線（網走—北見—旭川）'],
    ['abashiri', 'kushiro', '釧網本線（網走—標茶—釧路）'],
    ['nemuro', 'kushiro', '根室本線（根室—厚岸—釧路）'],
    ['ust_kut', 'irkutsk', 'レナ公路連絡路（ウスチクート—ジガロヴォ—イルクーツク）'],
    ['ust_kut', 'yakutsk', 'レナ公路連絡路（ウスチクート—キレンスク—オレクミンスク—ヤクーツク）'],
    ['pavlodar', 'omsk', 'カザフ鉄道（パヴロダル—オムスク）'],
    ['pavlodar', 'karaganda', 'カザフ草原連絡路（パヴロダル—エキバストゥズ—カラガンダ）'],
    ['frunze', 'alma_ata', 'トルクスィブ鉄道（フルンゼ—チュー—アルマ・アタ）'],
    ['frunze', 'tashkent', 'トルクスィブ鉄道・中央アジア鉄道（フルンゼ—ジャンブール—チムケント—タシュケント）'],
    ['samarkand', 'tashkent', '中央アジア鉄道（サマルカンド—ジザク—タシュケント）'],
    ['choibalsan', 'hailar', 'ステップ連絡路（チョイバルサン—ハイラル）'],
    ['wuzhou', 'liuzhou', '広西連絡路（梧州—藤県—桂平—来賓—柳州）'],
  ];
  const RAIL_VIA = {
    'mukden|jinzhou':[[41.5,122.6],[41.2,121.9]],
    'jinzhou|shanhaiguan':[[40.7,120.9],[40.3,120.3]],
    'shanhaiguan|tangshan':[[39.72,119.17],[39.75,118.70]], 'tangshan|tianjin':[[39.32,117.83]], 'tianjin|beiping':[[39.6,116.85]], 'tianjin|jinan':[[38.3,116.84],[37.45,116.31]], 'taipei|takao_tw':[[24.14,120.68],[23.48,120.45],[22.99,120.21]], 'jakarta|bandung':[[-6.6,106.8],[-6.8,107.2]], 'bandung|semarang':[[-7.32,108.22],[-7.63,109.25],[-7.8,110.37],[-7.35,110.45]], 'haikou|sanya':[[19.9,110.35],[19.0,110.45],[18.6,109.9]], 'hat_yai|alor_setar':[[6.7,100.4]], 'alor_setar|ipoh':[[5.6,100.5]], 'calcutta|chittagong':[[23.81,90.41],[23.46,91.18]], 'chittagong|dimapur':[[23.9,91.9],[24.9,92.9],[25.75,93.17]], 'dimapur|dibrugarh':[[26.5,94.2]], 'dimapur|imphal':[[25.7,94.1]],
    'jinzhou|chengde':[[41.3,120.2],[41.1,119.2],[40.9,118.6]],
    'chengde|beiping':[[40.7,117.5],[40.4,117.1],[40.1,116.8]],
    'beiping|zhangjiakou':[[40.2,115.9],[40.6,115.3]],
    'zhangjiakou|datong':[[40.6,114.2],[40.3,113.7]],
    'datong|guisui':[[40.4,112.2]], 'guisui|baotou':[[40.7,110.8]],
    'konan|seishin':[[40.2,128.2],[41.0,129.0],[41.6,129.6]],
    'keijo|pyongyang':[[37.9,126.7],[38.5,125.8]],
    'ube|kure':[[34.12,131.45],[34.15,132],[34.39,132.46]],
    'hamamatsu|nagoya':[[34.75,137.42],[34.85,137.15]], 'hamamatsu|tokyo':[[34.75,137.75],[35.02,138.42],[35.2,138.68],[35.15,138.9],[35.3,139.2],[35.45,139.6]], 'matsuyama|takamatsu':[[33.95,132.90],[33.95,133.05],[33.90,133.20],[33.92,133.38],[33.95,133.58],[34.05,133.75],[34.20,133.90]], 'obihiro|sapporo':[[43.08,142.83],[43.34,142.38],[43.56,141.91]], 'kushiro|obihiro':[[42.95,143.75]], 'asahikawa|wakkanai':[[44.35,142.35],[44.85,141.85]], 'rumoi|sapporo':[[43.72,142.05],[43.45,141.85]], // 予讃本線は今治—西条—新居浜—観音寺—丸亀の海岸沿い、根室本線は新得—富良野—滝川経由（歴史考証2027-01-01）
    'osaka|maizuru':[[35.0,135.4],[35.4,135.3]],
    'maizuru|kanazawa':[[35.49,135.75],[35.65,136.07],[36.06,136.22]], 'niigata|akita':[[38.22,139.65],[38.73,139.95],[39.2,140.1]], 'aomori|ominato':[[40.85,141.3],[41.05,141.35],[41.18,141.28]], 'okayama|kobe':[[34.80,134.40],[34.86,134.70],[34.78,135.00]], 'sendai|aomori':[[38.90,141.00],[39.70,141.10],[40.40,140.90]], 'chita|borzya':[[50.30,114.60]], 'borzya|manzhouli':[[49.93,116.85]], 'borzya|hailar':[[49.90,117.90],[49.50,118.80]],
    'krasnoyarsk|irkutsk':[[56.20,95.70],[55.93,98.03],[54.90,99.03],[54.57,100.57],[53.92,102.04],[53.16,103.07]], // カンスク・タイシェト・ニジネウジンスク・トゥルン・ジマ・チェレムホヴォ（実経路）
    'novosibirsk|krasnoyarsk':[[55.72,84.88],[56.07,85.62],[56.22,87.62],[56.20,89.53],[56.27,90.50]], 'omsk|novosibirsk':[[55.35,78.35],[55.20,80.95]], 'novosibirsk|kemerovo':[[55.72,84.88],[55.30,85.62]], 'yakutsk|svobodny':[[62.65,136.55],[58.60,125.40],[55.15,124.72]],
    'novosibirsk|barnaul':[[54.23,83.35]], 'barnaul|semipalatinsk':[[51.53,81.20]], 'semipalatinsk|alma_ata':[[47.97,80.43],[46.95,79.50],[45.50,77.50]], 'alma_ata|tashkent':[[43.60,73.75],[42.90,71.37],[42.32,69.59]], 'omsk|karaganda':[[54.87,69.15],[53.28,69.38],[51.17,71.43]], 'lahore|kabul':[[33.60,73.04],[34.01,71.58],[34.11,71.15],[34.43,70.45]], // チョレパノヴォ／ルブツォフスク・セミパラチンスク・アヤゴズ・アクトガイ・ウシュトベ／チュー・ジャンブール・チムケント／ペトロパブロフスク・コクシェタウ・アクモリンスク／ラーワルピンディー・ペシャーワル・カイバル峠・ジャラーラーバード（実経路） // ユルガ・タイガ・マリインスク・ボゴトル・アチンスク／バラビンスク・チュルイム／ユルガ・トプキ／ハンディガ・アルダン・ティンダ（実経路、監査2027-01-01）
    'ulan_ude|ulaanbaatar':[[50.35,106.45],[49.50,106.80]], 'ulaanbaatar|zhangjiakou':[[45.90,110.10],[43.70,112.00],[41.90,113.90]],
    'choibalsan|ulaanbaatar':[[47.32,110.65]], 'kochi|okayama':[[34.07,134.55],[34.35,134.05]], 'matsue|hiroshima':[[34.80,132.85]], 'nagano|kanazawa':[[36.70,137.21]], 'ust_kut|yakutsk':[[57.77,108.08],[60.37,120.43]], 'pavlodar|karaganda':[[51.72,75.32]],
    'lanzhou|xining':[[36.40,102.80]], 'xining|lhasa':[[34.60,100.90],[32.20,96.40],[30.60,93.50]], 'xining|zhangye':[[37.38,101.62],[38.18,100.25]],
    'chengdu|lhasa':[[30.00,101.90],[29.90,98.60],[29.70,95.00]], 'heihe|tsitsihar':[[49.20,126.00],[48.20,124.60]],
    'niigata|tokyo':[[37.4,138.9],[36.9,139.1],[36.4,139.6],[35.9,139.8]],
    'tokyo|kamaishi':[[36.56,139.88],[37.76,140.47],[38.27,141.02],[38.93,141.13],[39.39,141.12],[39.33,141.53]],
    'kamaishi|ominato':[[39.39,141.12],[39.7,141.15],[40.4,141.1],[40.85,141.3],[41.05,141.35],[41.18,141.28]],
    'bangkok|prachuap':[[13.82,100.06],[13.53,99.81],[13.11,99.94],[12.57,99.96]], 'prachuap|chumphon':[[11,99.35]], 'chumphon|nakhon_si_thammarat':[[9.8,98.95],[9.14,99.3]], 'nakhon_si_thammarat|hat_yai':[[7.62,100.07]], 'hat_yai|songkhla':[[7.1,100.55]], 'kota_bharu|kuala_lumpur':[[5.6,102.0],[4.9,102.0],[4.2,101.9],[3.6,101.8]], 'ipoh|kuala_lumpur':[[3.8,101.4]], 'kuala_lumpur|singapore':[[2.2,102.3],[1.8,103.4]],
    'bangkok|chiang_mai':[[15.7,100.1],[17.0,99.8]], 'bangkok|phnom_penh':[[13.7,101.4],[13.1,102.6],[13.1,103.2],[12.2,104.0]], 'phnom_penh|saigon':[[11.2,105.6],[11.0,106.7]], 'chiang_mai|lashio':[[19.9,99.8],[20.45,99.9],[21.3,99.6],[22.0,98.2]], 'bangkok|khorat':[[14.3,101.2]], 'rangoon|toungoo':[[17.8,96.2]], 'toungoo|meiktila':[[19.74,96.21],[20.85,96.03]], 'meiktila|mandalay':[[21.61,96.13]], 'mandalay|lashio':[[21.9,96.6],[22.6,97.2]], 'mandalay|myitkyina':[[23.6,96.2],[24.8,97.0]],
    'hanoi|da_nang':[[20.25,105.9],[19.81,105.7],[19.2,105.45],[18.68,105.65],[18,106.1],[17.47,106.45],[16.82,107],[16.46,107.45]], 'da_nang|qui_nhon':[[15.12,108.8],[14.3,109.0]], 'qui_nhon|cam_ranh':[[12.24,109.19]], 'cam_ranh|saigon':[[11.56,108.98],[10.93,108.10],[10.95,106.82]], 'hanoi|haiphong':[[20.94,106.3]], 'jakarta|semarang':[[-6.75,108.3],[-7.05,109.6]], 'semarang|soerabaja':[[-7.1,110.9],[-7.25,111.9]], 'medan|pekanbaru':[[1.8,100.2]], 'pekanbaru|batavia':[[-1.6,103.6]], 'kuala_lumpur|kuantan':[[3.5,102.0],[3.94,102.36]], 'pattani|kota_bharu':[[6.02,102.0]], 'moulmein|tavoy':[[15.25,97.85]], 'hat_yai|pattani':[[6.9,100.9]], 'aparri|lingayen':[[18.5,121.1],[18.55,120.85],[18.3,120.68],[17.65,120.48],[16.7,120.42],[16.45,120.46],[16.22,120.44]], 'imphal|kalewa':[[24.4,94.3],[24.0,94.3]], 'kalewa|mandalay':[[22.90,94.55],[22.11,95.13],[21.45,95.18],[21.87,95.98]], 'yenangyaung|meiktila':[[20.88,94.82],[21.46,95.39]],
    'guangzhou|shantou':[[23.4,114.5],[23.2,115.6]],
    'nanning|lang_son':[[22.10,106.75]], 'lang_son|hanoi':[[21.27,106.20]],
    'gejiu|hanoi':[[23.28,103.38],[22.48,103.97]], 'gejiu|kunming':[[23.28,103.38],[23.71,103.25],[24.92,103.14]],
    'vladivostok|posyet':[[43.18,131.55],[42.9,131.15]], 'posyet|rajin':[[42.42,130.65]], 'posyet|yanji':[[42.87,130.24]],
    'changsha|hengyang':[[27.2,112.8]], 'hengyang|shaoguan':[[26.3,113.0],[25.2,113.3]], 'shaoguan|guangzhou':[[24.3,113.4]],
    'lashio|baoshan':[[23.98,98.07],[24.59,98.69]], 'baoshan|dali':[[25.46,99.53]], 'dali|kunming':[[25.1,101.8]],
    'vladivostok|ussuriysk':[[43.4,132.0]], 'ussuriysk|iman':[[44.5,133.0]], 'iman|khabarovsk':[[47.2,134.6]], 'iman|jixi':[[45.60,132.40],[45.55,131.80]],
    'khabarovsk|birobidzhan':[[48.55,134.20]], 'birobidzhan|svobodny':[[49.0,131.80],[50.0,130.5]], 'birobidzhan|jiamusi':[[47.65,132.55]], 'svobodny|chita':[[51.5,122.5],[52.0,118.0]],
    'hailar|tsitsihar':[[48.5,121.5],[47.4,123.0]],
    'hangzhou|wenzhou':[[29.0,120.8]], 'wenzhou|fuzhou':[[27.35,120.25],[26.8,119.6],[26.35,119.45]],
    'yingkou|jinzhou':[[41.05,122],[40.95,121.55]], 'zhanjiang|guangzhou':[[21.9,111.8],[22.6,112.6]],
    'urumqi|hami':[[42.95,89.19]], 'aksu|kashgar':[[39.80,78.55]], 'aksu|kuqa':[], 'alma_ata|yining':[[44.16,80.00],[44.20,80.42]], 'urumqi|yining':[[44.31,86.05],[44.43,84.90],[44.60,82.89]], 'kashgar|alma_ata':[[40.58,75.42],[41.43,75.99],[42.87,74.59]], 'siping|tongliao':[[43.55,123.55]], 'tongliao|jinzhou':[[42.38,122.53],[41.48,121.55]], 'keijo|gangneung':[[37.34,127.94],[37.68,128.75]], 'townsville|mount_isa':[[-20.08,146.26],[-20.84,144.20],[-20.66,141.74],[-20.71,140.51],[-21.35,139.82]], 'sibu|miri':[[2.52,112.35],[3.10,113.10],[3.82,113.77]], 'jinan|yantai':[[36.68,118.48],[36.71,119.16]], 'liuzhou|wuzhou':[[23.73,109.22],[23.40,110.08],[23.37,110.90]], 'baise|nanning':[[23.60,107.12],[23.32,107.58]], 'baise|kunming':[[23.62,105.62],[23.62,104.35]], 'kuqa|urumqi':[[41.73,86.15],[42.95,89.19]], 'kashgar|hotan':[[38.42,77.25]], 'tacheng|yining':[[44.91,82.07]], 'tacheng|urumqi':[[45.58,84.87],[44.31,86.05]], 'altay|urumqi':[[46.99,89.52],[44.16,87.99]], 'hami|dunhuang':[[41.90,95.80],[40.53,95.78]], 'dunhuang|yumen':[[40.53,95.78]], 'zhangye|wuwei':[[38.78,101.09]], 'wuwei|lanzhou':[[37.47,102.89]], 'duolun|zhangjiakou':[[41.67,115.65]], 'duolun|chengde':[[41.94,117.76]], 'beihai|nanning':[[21.90,109.05],[21.98,108.65]], 'yibin|chengdu':[[29.55,103.77]], 'yibin|kunming':[[27.34,103.72],[25.49,103.80]], 'simao|kunming':[[23.60,101.99],[24.35,102.55]], 'simao|dali':[[24.45,100.83],[25.04,100.52]], 'xingyi|kunming':[[25.49,103.80]], 'xingyi|guiyang':[[26.25,105.95]], 'xingyi|baise':[[24.29,106.23]], 'linfen|taiyuan':[[37.03,111.92]], 'linfen|luoyang':[[35.03,111.01],[34.77,111.20]], 'zhengzhou|xinyang':[[33.58,114.02]], 'xinyang|wuhan':[[30.92,113.92]], 'xinyang|xiangyang':[[31.69,113.38]], 'hangzhou|shangrao':[[29.08,119.65],[28.68,118.24]], 'shangrao|nanchang':[[28.26,117.07]], 'zhijiang|changsha':[[27.20,110.13],[29.03,111.70]], 'zhijiang|guiyang':[[27.72,109.19],[27.73,106.93]], // 第1候補群: 吐魯番／星星峡・安西／阿克蘇・庫車・庫爾勒・吐魯番／トルガルト峠・ナルイン・フルンゼ／鄭家屯／彰武・大虎山／原州・大関嶺／チャーターズタワーズ以下実経路／ビントゥル（2027-01-01） 'yumen|zhangye':[[39.77,98.29],[39.73,98.49]], 'toyohara|wakkanai':[[45.65,141.85]],
    'ipoh|penang':[[5.0,100.6],[5.4,100.4]], 'aomori|hakodate':[[41.3,140.9]], 'okayama|takamatsu':[[34.5,134.0]], 'ube|moji':[[34.0,131.0]], 'nagasaki|kumamoto':[[32.7,130.2]], 'wonsan|hamhung':[[39.5,127.5]], 'seishin|rajin':[[42.0,130.0]], 'kyoto|nagoya':[[35.3,136.3]], 'kanazawa|niigata':[[36.72,137.25],[37.02,137.95],[37.22,138.48],[37.42,138.72],[37.62,138.95]], 'akita|aomori':[[40.3,140.3]], 
    'miri|jesselton':[[4.50,114.30],[4.60,114.70],[4.75,115.00],[4.85,115.40],[5.08,115.55],[5.35,115.75],[5.60,115.88]], 'jesselton|sandakan':[[5.97,116.67],[5.63,117.08]], 'balikpapan|banjarmasin':[[-1.45,116.45],[-1.9,116.19],[-2.5,115.7],[-3,115.2]],
    'makassar|menado':[[-4.6,119.85],[-4,119.85],[-3.2,120],[-2.4,120.2],[-1.6,120.5],[-1,120.2],[-0.4,119.92],[0.3,120.0],[0.75,120.8],[0.75,122],[0.8,123.6],[0.85,124.35],[1.35,124.7]], 'zamboanga|cagayan_de_oro':[[7.3,122.15],[7.55,122.25],[7.8,122.55],[7.85,123.4],[8.15,123.84],[8.02,124],[8.23,124.24]], 'cagayan_de_oro|davao':[[8.16,125.13]],
    'khorat|vientiane':[[16.4,102.8],[17.8,102.7]], 'hanoi|vientiane':[[19.8,105.0],[18.7,103.8]], 'vientiane|savannakhet':[[18.38,103.65],[17.40,104.80]], 'savannakhet|da_nang':[[16.62,106.60],[16.82,107.10]], 'savannakhet|khorat':[[16.43,103.51],[16.43,102.83]],
    'vientiane|luang_prabang':[[18.9,102.0],[19.4,101.9]], 'bangkok|kanchanaburi':[[13.8,100.0]],
    'manila|clark':[[14.9,120.75]], 'clark|lingayen':[[15.6,120.45]], 'lingayen|baguio':[[16.3,120.42]], 'buin|bougainville':[[-6.6,155.85],[-6.4,155.75]], 'cape_gloucester|rabaul':[[-5.6,148.8],[-5.75,149.5],[-5.75,150.5],[-5.6,151.2],[-5.3,151.6],[-4.9,151.9],[-4.5,152.05]], 'makassar|kendari':[[-4.5,119.7],[-3.8,120.0],[-3.0,120.2],[-2.6,120.6],[-2.6,121.3],[-3.0,121.6],[-3.5,121.9],[-3.9,122.2]], 'myitkyina|lashio':[[24.2,97.8],[23.4,97.9]],
    'rangoon|moulmein':[[17.33,96.48],[17.2,97.1],[16.92,97.37]], 'rangoon|yenangyaung':[[17.15,95.95],[17.64,95.46],[18.82,95.22],[20.15,94.92]], 'yenangyaung|mandalay':[[21.33,95.08]], 'jakarta|batavia':[[ -5.9,105.8],[-4.8,105.2],[-3.8,105.0]],
    'calcutta|patna':[[23.68,86.98],[24.79,84.99]], 'patna|delhi':[[25.44,81.85],[26.45,80.33],[27.18,78.02]], 'delhi|lahore':[[30.3,76.8]], 'lahore|karachi':[[30.2,71.5],[27.7,68.9]],
    'bombay|nagpur':[[20.9,75.6],[21.0,77.5]], 'nagpur|calcutta':[[21.2,81.6],[22.3,86.2]], 'hyderabad|madras':[[16.5,80.6],[15.51,80.05],[14.44,79.85],[14.15,79.85]],
    'calcutta|dimapur':[[25.2,89.7],[26.1,91.7],[26.2,92.8]], 'colombo|trincomalee':[[7.3,80.6]], 'madras|colombo':[[11.5,79.9],[9.3,79.3],[8.0,79.8]],
    'calcutta|visakhapatnam':[[22.32,88.05],[22.34,87.32],[20.46,85.88],[20.27,85.82],[19.9,85.2],[19.6,85.0],[19.31,84.79],[18.11,83.40]], 'visakhapatnam|madras':[[17.00,81.78],[16.51,80.65],[15.51,80.05],[14.44,79.85],[14.15,79.85]],
    'bombay|madras':[[18.52,73.86],[17.68,75.91],[16.21,77.36],[15.16,77.38],[13.64,79.51],[13.08,79.67]],
    'ahmedabad|karachi':[[24.17,72.43],[26.24,73.02],[25.75,71.40],[25.78,70.27],[25.38,68.37]],
    'delhi|ahmedabad':[[26.91,75.79],[26.45,74.64],[24.48,72.78],[24.17,72.43]],
    'delhi|nagpur':[[27.18,78.02],[25.45,78.57],[23.26,77.41],[22.61,77.76]],
    'nagpur|hyderabad':[[19.89,79.35],[17.97,79.51]], 'madras|bangalore':[[12.57,78.57]],
    'townsville|rockhampton':[[-19.7,147.5],[-20.05,148],[-21.15,148.85],[-22.2,149.2],[-23,150]], 'rockhampton|brisbane':[[-24.87,152.35],[-25.5,152.7],[-26.19,152.67]], 'brisbane|newcastle_au':[[-29.9,153.0],[-31.4,152.9]],
    'sydney|melbourne':[[-36.1,146.9]], 'melbourne|adelaide':[[-37.0,141.5],[-35.5,139.5]], 'adelaide|kalgoorlie':[[-33.21,138.92],[-32.98,138.83],[-32.35,138.04],[-32.49,137.77],[-30.71,134.57],[-30.62,130.42],[-30.85,125.31]], 'kalgoorlie|perth':[[-31.48,118.28],[-31.65,116.67]],
    'perth|geraldton':[[-31.35,116.05],[-30.63,116.02],[-29.78,115.03],[-29.19,115.44]], 'geraldton|port_hedland':[[-28.35,114.63],[-27.0,114.85],[-25.9,114.3],[-24.87,113.66],[-23.8,114.6],[-22.54,115.50],[-21.6,115.9],[-20.8,117.3]], 'port_hedland|broome':[[-20.05,119.6],[-19.85,120.8],[-19.3,121.6],[-18.5,122.05],[-18.35,122.15]], 'auckland|wellington':[[-39.0,175.8],[-40.3,175.6]],
    // 陸海整合修正: 海上区間を避け実在経路沿いに経由点を追加
    'cairns|townsville':[[-17.5,145.85],[-18.6,146],[-19.05,146.35]],
    'ahmedabad|bombay':[[22.31,73.18],[21.17,72.83],[20.61,72.93]],
    'pyongyang|sinuiju':[[39.62,125.66],[39.7,125.21]],
    'manila|legazpi':[[14.07,121.32],[13.95,121.65],[13.94,121.9],[13.92,122.15],[13.94,122.4],[13.98,122.54],[13.92,122.8],[13.77,122.98],[13.62,123.18]],
    'guangzhou|hong_kong':[[23.14,113.6],[22.8,113.95],[22.55,114.06]],
    'newcastle_au|sydney':[[-33.43,151.34],[-33.7,151.1]],
    'sapporo|hakodate':[[43.19,140.99],[42.9,140.75],[42.65,140.45],[42.52,140.35],[42.4,140.28],[42.25,140.28],[42.1,140.58]],
    'hakodate|muroran':[[42.1,140.58],[42.25,140.28],[42.4,140.28],[42.52,140.35],[42.57,140.5],[42.62,140.75],[42.55,140.95]],
    'kitakyushu|nagasaki':[[33.59,130.42],[33.28,130.28],[33.15,130.0],[32.9,130.05]],
    'yokosuka|tokyo':[[35.32,139.55],[35.45,139.62]],
    'jinan|qingdao':[[36.7,117.9],[36.4,119.1],[36.27,120.03]],
    'fuzhou|xiamen':[[25.43,119.01],[24.87,118.68]], 'nanchang|jiujiang':[[29.04,115.81],[29.33,115.75]],
    'jiujiang|wuhan':[[30.22,115.05]], 'jiujiang|nanjing':[[30.53,117.06],[31.35,118.43]],
    'lianyungang|xuzhou':[[34.60,119.22],[34.32,117.95]], 'baoji|hanzhong':[[33.91,106.52],[33.62,106.93]], 'hanzhong|chengdu':[[32.44,105.84],[31.47,104.68]],
    'hanzhong|chongqing':[[32.07,107.47],[31.21,107.47]], 'gwangju|mokpo':[[35.03,126.71]],
    'xuzhou|bengbu':[[33.65,116.96]], 'bengbu|nanjing':[[32.78,117.99],[32.30,118.32]], 'hefei|bengbu':[[32.63,117.02]], 'wuhan|yueyang':[[29.84,114.32]], 'yueyang|changsha':[[28.80,113.08]], 'yichang|yueyang':[[30.35,112.25],[29.85,112.85]], 'buna|kokoda':[[-8.95,148.05],[-9.05,147.85]], 'kokoda|port_moresby':[[-9.05,147.55],[-9.30,147.30]], 'adelaide|alice_springs':[[-34.5,138.7],[-33.8,138.6],[-33.2,138.2],[-32.49,137.77],[-31.5,137.9],[-30.5,137.8],[-29.65,138.06],[-28.5,136.8],[-27.55,135.45],[-26.5,135.0],[-25.58,134.58],[-24.7,134.2]], 'alice_springs|darwin':[[-19.65,134.19],[-14.46,132.26]],
    'komsomolsk|sovetskaya_gavan':[[50.20,138.50],[49.50,139.50]], 'alexandrovsk_sakhalinsky|toyohara':[[50.10,142.50],[49.20,142.50],[48.20,142.50],[47.50,142.50]],
    'seattle|portland':[[46.60,-122.75]],
    // アメリカ本土追加（2026-12-25）: 実在幹線の経由地
    'portland|sacramento':[[44.05,-123.09],[42.33,-122.87],[40.59,-122.39]],
    'sacramento|san_francisco':[[38.02,-122.13]],
    'seattle|spokane':[[47.42,-120.31],[47.32,-119.55]],
    'spokane|portland':[[46.24,-119.10],[45.60,-121.18]],
    'portland|boise':[[45.67,-118.79],[44.77,-117.83]],
    'boise|salt_lake_city':[[42.87,-112.45],[41.22,-111.97]],
    'boise|reno':[[42.10,-117.90],[40.97,-117.73]],
    'salt_lake_city|reno':[[41.22,-111.97],[40.97,-117.73]],
    'reno|sacramento':[[39.33,-120.18]],
    'sacramento|bakersfield':[[37.96,-121.29],[36.74,-119.79]],
    'bakersfield|los_angeles':[[35.13,-118.45]],
    'bakersfield|las_vegas':[[34.90,-117.02]],
    'las_vegas|los_angeles':[[34.90,-117.02]],
    'las_vegas|salt_lake_city':[[37.61,-114.51],[38.40,-112.98],[40.23,-111.66]],
    'phoenix|las_vegas':[[35.19,-114.05]],
    'phoenix|los_angeles':[[32.69,-114.62],[33.72,-116.22]],
    'salt_lake_city|denver':[[41.22,-111.97],[41.27,-110.96],[41.79,-107.24],[41.14,-104.82]], 'denver|albuquerque':[[38.27,-104.61],[37.17,-104.50],[36.99,-104.48],[35.59,-105.22]], 'albuquerque|el_paso':[[32.31,-106.78]], 'phoenix|el_paso':[[32.22,-110.97],[32.35,-108.71],[32.27,-107.76]], // オグデン・エバンストン・ローリンズ・シャイアン／プエブロ・トリニダード・ラトン峠・ラスベガス（NM）・アルバカーキ・ラス・クルーセス／ツーソン・ローズバーグ・デミング（実経路、2027-01-01）
    'reno|las_vegas':[[38.07,-117.23]],
    'anchorage|fairbanks':[[61.32,-149.57],[61.42,-149.45],[61.58,-149.44],[62.32,-150.11],[63.73,-148.91],[64.56,-149.09]], // クニック湾東岸（イーグルリバー・チュギアク）経由。直線だと湾を切る（統合2026-12-25）
    'miyazaki|saiki':[[32.55,131.67]], 'kagoshima|miyazaki':[[31.60,130.95]],
    'san_francisco|los_angeles':[[37.70,-122.10],[37.30,-121.90],[36.70,-121.50],[35.60,-120.60],[34.90,-120.20],[34.40,-119.30],[34.10,-118.30]], 'los_angeles|san_diego':[[33.70,-117.90],[33.35,-117.30]],
    // 河川水運辺のviaは geo-data.js の河川流路の該当点（直線で陸地を横切らない）
    'wanxian|yichang':[[30.95,109.90]], 'chongqing|wanxian':[[29.72,107.39],[30.05,107.60]],
    'harbin|jiamusi':[[46.63,126.97],[46.90,128.50]] // 綏佳線（鉄道側。松花江水運は下の水運表で分ける）
  };
  // 同一拠点ペアに鉄道と水運が並行する3件（武漢—岳陽・ハルビン—佳木斯・
  // ハバロフスク—コムソモリスク）は RAIL_VIA がペア単位で共有され、水運側が
  // 鉄道経由地（咸寧等）を辿って河川から外れていた。水運辺だけ河川流路viaへ分ける。
  const RAIL_VIA_WATER = {
    'wuhan|yueyang':[[30.05,113.75]], // 長江（鉄道側は咸寧経由 [[29.84,114.32]]）
    'harbin|jiamusi':[[46.35,128.85],[46.60,129.55]], // 松花江
    'khabarovsk|komsomolsk':[[49.55,136.65]], // アムール川
    'komsomolsk|nikolaevsk':[[52.05,138.85]] // アムール川下流
  };
  // 要衝分類の判定メモ（2026-12-26再判定）: 福厦公路の 'ferry' は全区間が渡船
  // という意味ではなく、厦門島への渡船（高集海堤は1955年完成で、それ以前は
  // 島への固定連絡なし）と閩江・九龍江等の河口渡船を1つの隘路として抽象化した
  // もの。沿岸公路本体は実在し kind='road' のまま、容量だけ要衝係数0.6で
  // 160→96へ落とす現行仕様が史実・ゲーム仕様とも妥当なため維持する。
  const RAIL_CHOKEPOINTS = {
    'tianjin|jinan':'bridge', 'jinan|xuzhou':'bridge', 'zhengzhou|xinyang':'bridge',
    'baoji|hanzhong':'pass', 'hanzhong|chongqing':'pass', 'fuzhou|xiamen':'ferry',
    'shijiazhuang|taiyuan':'pass', 'gejiu|hanoi':'pass', 'gejiu|kunming':'pass', 'bengbu|nanjing':'ferry', 'savannakhet|da_nang':'pass', 'savannakhet|khorat':'ferry', 'buna|kokoda':'pass', 'kokoda|port_moresby':'pass',
    'xining|lhasa':'pass', 'chengdu|lhasa':'pass', 'xining|zhangye':'pass',
    'reno|sacramento':'pass', 'bakersfield|los_angeles':'pass', // ドナー峠・テハチャピ峠（2026-12-25）
    'hengyang|guilin':'pass', 'guilin|liuzhou':'pass', 'wanxian|yichang':'pass', 'hengyang|shaoguan':'pass', 'toyohara|wakkanai':'ferry', 'mandalay|lashio':'pass', 'calcutta|chittagong':'ferry', 'jakarta|batavia':'ferry', 'rangoon|moulmein':'ferry', 'ipoh|penang':'ferry', 'aomori|hakodate':'ferry', 'okayama|takamatsu':'ferry', 'ube|moji':'ferry', 'nagasaki|kumamoto':'ferry', 'blagoveshchensk|heihe':'ferry', 'birobidzhan|jiamusi':'ferry', 'posyet|rajin':'ferry', 'alexandrovsk_sakhalinsky|toyohara':'pass', 'sinuiju|andong':'bridge', 'takamatsu|hiroshima':'ferry', 'wellington|christchurch':'ferry', 'sydney|melbourne':'pass', 'dimapur|imphal':'pass', 'calcutta|dimapur':'ferry', 'imphal|kalewa':'pass', 'lahore|kabul':'pass', 'denver|albuquerque':'pass', 'calcutta|visakhapatnam':'bridge', 'kashgar|alma_ata':'pass', 'keijo|gangneung':'pass', 'bombay|madras':'pass', 'madras|colombo':'ferry' // デンバー—エルパソはラトン峠（2027-01-01）
  };
  // 軌間係数: 広軌が大容量、メートル軌・狭軌は小容量（改軌で標準軌容量へ寄る）
  const RAIL_GAUGE_CAPACITY_MUL = { broad: 1.0, standard: 0.9, metre: 0.65, narrow: 0.7, light: 0.45 }; // light=762mm級軽便軌（岩手軽便鉄道区間）
  // 混合軌間辺（2026-12-26）: 1辺の中に軌間境界（積替）がある路線。単一ラベルで
  // 代表させると容量が過大/過小になるため、区間内の全軌間を mixedGauges に持ち、
  // gauge（容量係数・枕木ティック・改軌対象判定に使う代表値）は隘路側＝係数が
  // 最も小さい軌間とする。名称にも「軌間混在」を明記する。
  // インド東部（カルカッタ側広軌＋アッサム側メートル軌・渡船）、南ジャワ
  // （バンドン—クロヤ狭軌＋クロヤ—ジョグジャ—スマラン標準軌/三線軌）、
  // ジャワ北岸・スマラン—スラバヤ（NIS標準軌区間＋狭軌）、豪州（シドニー—
  // メルボルンはオールバリーで標準/広軌、アデレード—パースは広/標準/狭の三段、
  // アデレード—アリスは広/狭）、東京—釜石（東北本線狭軌＋岩手軽便762mm・索道）。
  const RAIL_MIXED_GAUGES = {
    'calcutta|dimapur': ['broad', 'metre'], 'calcutta|chittagong': ['broad', 'metre'],
    'bandung|semarang': ['narrow', 'standard'], 'jakarta|semarang': ['narrow', 'standard'],
    'semarang|soerabaja': ['standard', 'narrow'],
    'sydney|melbourne': ['standard', 'broad'],
    'adelaide|kalgoorlie': ['broad', 'narrow', 'standard'], // 1935年: アデレード—テロウィー広軌・テロウィー—ポートオーガスタ狭軌・ポートオーガスタ—カルグーリー標準軌（ポートピリー経由の広/標準直結は1937年）
    'adelaide|alice_springs': ['broad', 'narrow'],
    'tokyo|kamaishi': ['narrow', 'light']
  };
  // 軌間の年代変化（史実メモ。自動改軌の仕組みは未実装で、代表軌間の選び方と
  // プレイヤー改軌工事で吸収している。自動化する場合は historical-systems 側で
  // 年月到達時に rec.gauge と容量係数を切り替える設計が要る＝判断事項）。
  // 東清鉄道（浜綏・浜洲・京哈北段）は1935年3月買収後1935〜36年に広軌→標準軌へ
  // 改軌済みのため代表値は標準軌（1935年1月時点の広軌は数か月の先取り）。
  // 正太線はメートル軌→1939年標準軌、同蒲線（北同蒲）はメートル軌→1938〜40年
  // 標準軌で、どちらも代表値は改軌前のメートル軌とし改軌工事で寄せられる。
  // ジャワの標準軌区間は1942〜43年に狭軌へ改軌されたが隘路側は当初から狭軌。
  // シャムは1920年代に標準軌→メートル軌改軌完了、ブリスベン—シドニーは1930年に
  // 標準軌直通化済みで、どちらも開始時点で現行ラベルが正しい。
  const RAIL_GAUGE_HISTORY = {
    'hsinking|harbin': '1935年8月まで広軌（東清鉄道）→標準軌',
    'harbin|botanko': '1936年6月まで広軌（浜綏線）→標準軌',
    'suifenhe|botanko': '1936年6月まで広軌（浜綏線）→標準軌',
    'harbin|tsitsihar': '1936年8月まで広軌（浜洲線）→標準軌',
    'hailar|tsitsihar': '1936年8月まで広軌（浜洲線）→標準軌',
    'manzhouli|hailar': '1936年8月まで広軌（浜洲線）→標準軌',
    'shijiazhuang|taiyuan': 'メートル軌→1939年標準軌（正太線）',
    'datong|taiyuan': 'メートル軌→1938〜40年標準軌（北同蒲線）',
    'bandung|semarang': '標準軌区間は1942〜43年に狭軌へ改軌',
    'jakarta|semarang': '標準軌区間は1942〜43年に狭軌へ改軌',
    'semarang|soerabaja': '標準軌区間は1942〜43年に狭軌へ改軌'
  };
  // 軌間の年代変化（自動切替、2027-01-01実装）: 年月到達で rec.gauge と
  // 容量係数を切り替える。代表軌間（gauge）は切替後の値で容量もそれ基準。
  // プレイヤーが先に改軌工事を済ませた場合は工事側の容量調整と二重にしない。
  // ジャワの標準軌区間狭軌化は隘路側が当初から狭軌のため対象外。
  const RAIL_GAUGE_ERA_CHANGES = {
    'hsinking|harbin': { year: 1935, month: 9, from: 'broad', to: 'standard' },
    'harbin|botanko': { year: 1936, month: 7, from: 'broad', to: 'standard' },
    'suifenhe|botanko': { year: 1936, month: 7, from: 'broad', to: 'standard' },
    'harbin|tsitsihar': { year: 1936, month: 9, from: 'broad', to: 'standard' },
    'hailar|tsitsihar': { year: 1936, month: 9, from: 'broad', to: 'standard' },
    'manzhouli|hailar': { year: 1936, month: 9, from: 'broad', to: 'standard' },
    'shijiazhuang|taiyuan': { year: 1939, month: 1, from: 'metre', to: 'standard' },
    'datong|taiyuan': { year: 1940, month: 1, from: 'metre', to: 'standard' }
  };
  const STRATEGIC_RAILWAYS = STRATEGIC_RAILWAYS_RAW.map(([from, to, name]) => {
    const mixedGauges = RAIL_MIXED_GAUGES[`${from}|${to}`] || RAIL_MIXED_GAUGES[`${to}|${from}`] || null;
    const gaugeEraChange = RAIL_GAUGE_ERA_CHANGES[`${from}|${to}`] || RAIL_GAUGE_ERA_CHANGES[`${to}|${from}`] || null;
    const gauge = gaugeEraChange ? gaugeEraChange.to
      : mixedGauges
      ? mixedGauges.slice().sort((a, b) => RAIL_GAUGE_CAPACITY_MUL[a] - RAIL_GAUGE_CAPACITY_MUL[b])[0] // 隘路側の軌間を代表値にする
      : /同蒲/.test(name) ? 'metre' // 同蒲線は1,000mmメートル軌（762mm説は計画段階の話で、機関車・正太線接続ともメートル軌。2026-12-26是正）
      : /ウスリー線|シベリア鉄道|外満州線|アムール支線|ヴォロチャーエフカ|東清鉄道|東インド鉄道|北西鉄道|ボンベイ・バローダ鉄道|グレート・インディアン|ベンガル・ナーグプル鉄道|インド中部鉄道|マドラス・南方マラータ鉄道|セイロン鉄道|ヴィクトリア鉄道|東海岸鉄道|トルクスィブ鉄道|アルタイ鉄道|中央アジア鉄道|カザフ鉄道/.test(name) ? 'broad'
      : /台湾縦貫|東海道|山陽|北陸|上越|東北本線|奥羽|羽越|函館本線|山陰|宇高|関門|島原|福知山|岩手|大湊|青函|室蘭|鹿児島|日豊本線|長崎|佐世保線|横須賀線|予讃本線|根室本線|宗谷本線|留萠本線|クイーンズランド鉄道|西オーストラリア鉄道|ニュージーランド鉄道|中央豪州鉄道|ジャワ縦貫|南ジャワ線|ルソン|スマトラ縦貫/.test(name) ? 'narrow' // スマトラの鉄道も1067mm（鉄道化時にメートル軌で完成しないよう是正） // ジャワ・ルソンは1067mm狭軌（2026-12-22軌間監査でメートル軌から是正）
      : /マレー|滇越|仏印縦貫|ランソン|正太|ビルマ鉄道|シャム|ラジプターナ鉄道|アッサム・ベンガル鉄道|チャウパダウン|カボウ|チンドウィン|イラワジ|スマトラ|テナセリム/.test(name) ? 'metre' : 'standard';
    const kind = /公路|連絡路|水運|連絡船/.test(name) ? 'road' : 'railway';
    const chokepoint = RAIL_CHOKEPOINTS[`${from}|${to}`] || RAIL_CHOKEPOINTS[`${to}|${from}`] || null;
    const baseCapacity = /南潯鉄道/.test(name) ? 280 // 南潯は短距離支線で幹線並み495は過大（監査是正）
      : /新疆公路/.test(name) ? 50 // 新疆の長距離公路は容量で表現（喀什—迪化・アルマ・アタ、第1候補群2027-01-01）
      : /西北公路/.test(name) ? 80 // 迪化—玉門—蘭州の戈壁公路は距離減衰が無い分、容量で表現する
      : /長江水運/.test(name) ? 495 // 長江幹線は定期汽船の動脈で標準軌鉄道並み（三峡区間は要衝で減衰）
      : /東海道|満鉄本線|山陽本線/.test(name) ? 900
      : /アラスカ鉄道/.test(name) ? 120 // 単線・遠隔路線で本土幹線（550）並みにしない（2026-12-25）
      : /中央豪州鉄道/.test(name) ? 200 // 狭軌・単線の遠隔路線（容量は軌間係数0.7適用後140）
      : /スチュアート・ハイウェイ連絡路/.test(name) ? 70 // 未舗装の長距離連絡路。ダーウィン陸上補給は中継容量に限定
      : /大陸横断鉄道/.test(name) ? 330
      : /スマトラ縦貫連絡路/.test(name) ? 20
      : /ココダ道連絡路|チベット高原連絡路/.test(name) ? 35 // オーウェン・スタンレー峠越えの隘路（要衝passと合わせて実効21）
      : /カイバル峠連絡路/.test(name) ? 70 // 峠越え未舗装路（要衝passと合わせて実効42）
      : /イースタン線|ミッドランド線/.test(name) ? 330 // 西豪州狭軌単線（軌間係数0.7適用後231）
      : /レナ公路連絡路/.test(name) ? 35 // 未舗装長距離公路（アムール・ヤクーツク幹線、監査2027-01-01）
      : /ステップ連絡路|樺太縦貫連絡路/.test(name) ? 70
      : /海南島連絡路/.test(name) ? 35
      : /アッサム連絡路/.test(name) ? 85
      : /チンドウィン川水運/.test(name) ? 85
      : /カボウ渓谷連絡路/.test(name) ? 60
      : /ボルネオ東岸連絡路|サラワク沿岸連絡路|北ボルネオ連絡路|セレベス縦貫連絡路|セレベス南東連絡路|ミンダナオ連絡路|ラオス連絡路|メコン上流連絡路|ビルマ北部連絡路|ブーゲンビル島沿岸連絡路|ニューブリテン北岸連絡路|ルソン山地連絡路|ルソン北岸連絡路|マレー東海岸連絡路|チャウパダウン連絡路|テナセリム連絡路|国道9号連絡路|メコン渡船・東北シャム連絡路|チャウク連絡路/.test(name) ? 70
      : kind === 'road' ? 160 : 550;
    return { from, to, name: mixedGauges ? name.replace(/）$/, '・軌間混在）') : name,
      id: `${from}|${to}`,
      kind,
      chokepoint,
      capacity: Math.round(baseCapacity * (kind === 'railway' ? (RAIL_GAUGE_CAPACITY_MUL[gauge] || 0.9) : 1) * (chokepoint ? 0.6 : 1)),
      openedYear: Number((name.match(/(\d{4})年開通/) || [])[1] || 0),
      gauge,
      mixedGauges,
      gaugeHistory: RAIL_GAUGE_HISTORY[`${from}|${to}`] || RAIL_GAUGE_HISTORY[`${to}|${from}`] || null,
      gaugeEraChange,
      doubleTrack: /東海道|満鉄本線|山陽本線/.test(name),
      via: (/水運/.test(name) ? (RAIL_VIA_WATER[`${from}|${to}`] || RAIL_VIA_WATER[`${to}|${from}`]?.slice().reverse()) : null)
        || RAIL_VIA[`${from}|${to}`] || RAIL_VIA[`${to}|${from}`]?.slice().reverse() || [] };
  });

  // === 海路辺の種別化（2026-12-22 海路データ是正一括） ===
  // routes の各辺は kind を持つ。既定 'sea'（通常海路）、'river'（河川航路:
  // 河川ポリライン via を持ち、補給・封鎖グラフ専用で海洋艦隊の入港・定期輸送の
  // 対象外）、'ferry'（連絡船級の短距離辺で陸路並行）。保存 nm は実経路長を
  // tools/build-sea-route-nm.js で事前計算し data/sea-route-nm.js へ焼き込む
  // （ゲート・アプローチ・辺定義を変えたら再生成すること）。
  // 回航辺の削除基準: 経路長/直線が4倍超で陸路並行があり、直線20nm以上
  // （連絡船級の微小直線は除く）。該当は大阪—舞鶴のみで陸路へ一本化した。
  // 武漢—重慶直行とメダン—ペカンバル直行は河川辺の連鎖へ置換して削除した。
  const SEA_ROUTE_DELETED = new Set(['maizuru|osaka', 'chongqing|wuhan', 'medan|pekanbaru', 'andong|sinuiju']); // 安東—新義州は鴨緑江橋梁（陸路）であり海路辺ではない（2026-12-22監査）
  const SEA_ROUTE_FERRY = new Set([
    'tokyo|yokosuka', 'hiroshima|kure', 'kobe|osaka', 'moji|ube', 'kitakyushu|moji',
    'aomori|ominato', 'hakodate|muroran', 'rajin|seishin', 'andong|sinuiju',
    'aomori|hakodate', 'kumamoto|nagasaki' // ブーゲンビル—ブインは同一島内の沿岸航路で連絡船ではないため sea（2026-12-22監査）
  ]);
  // 河川辺: [from, to, via, seaSegment?, 遡航区分]。via は geo-data.js の河川流路から該当区間を写したもの。
  // 遡航区分（2026-12-22 河川港第1段階）: lower=軽巡以下、middle=駆逐艦以下、upper=哨戒艇・小型輸送船のみ。
  // 海路辺ゼロだった河川港9港（九江・襄陽・佳木斯・ブラゴヴェシチェンスク・黒河・
  // マンダレー・プノンペン・イェナンジャウン・カレワ）を河口・下流港へ接続する。
  const RIVER_ROUTE_EDGES = [
    // 長江・漢江
    ['shanghai', 'nanjing', [[31.55, 121.55], [31.98, 120.86], [32.05, 120.30], [32.20, 119.43]], 'lower'],
    ['nanjing', 'jiujiang', [[31.35, 118.43], [30.53, 117.06], [29.72, 116.22]], 'middle'],
    ['jiujiang', 'wuhan', [[30.22, 115.05]], 'middle'],
    ['wuhan', 'yueyang', [[30.05, 113.75]], 'upper'],
    ['yueyang', 'yichang', [[29.85, 112.85], [30.35, 112.25]], 'upper'],
    // 淮河—洪沢湖—運河（蚌埠は淮河河川港。上流区分）
    ['bengbu', 'nanjing', [[32.95, 118.20], [33.35, 118.95], [32.40, 119.42]], 'upper'],
    ['yichang', 'wanxian', [[30.95, 109.9]], 'upper'],
    ['wanxian', 'chongqing', [[30.05, 107.6], [29.72, 107.39]], 'upper'],
    ['yibin', 'chongqing', [[28.87, 105.44]], 'upper'], // 長江上流（宜賓—瀘州—重慶、中国本土第2群2027-01-01）
    ['xiangyang', 'wuhan', [[31.35, 113.15], [30.85, 113.85]], 'upper'],
    // メコン川
    ['saigon', 'phnom_penh', [[10.35, 105.85], [10.70, 105.12], [11.25, 105.32]], 'upper'], // メコン本流（カントー—チャウドック—ネアックルオン）沿い。末点がプノンペン座標そのものだったのを是正
    ['savannakhet', 'phnom_penh', [[15.12, 105.80], [13.95, 105.92], [13.52, 105.97], [12.49, 106.02], [12.00, 105.45]], 'upper'], // パクセ—コーン滝—ストゥントレン—クラチェ—カンポンチャム
    // イラワジ川・チンドウィン川
    ['rangoon', 'yenangyaung', [[17.15, 95.95], [17.64, 95.46], [18.82, 95.22], [20.15, 94.92]], 'middle'],
    ['yenangyaung', 'mandalay', [[21.33, 95.08]], 'upper'],
    ['mandalay', 'kalewa', [[21.45, 95.18], [22.11, 95.13], [22.9, 94.55]], 'upper'], // 末点がカレワ東方へ外れて陸上を斜行していたためチンドウィン川沿いへ是正
    // アムール川・松花江
    ['heihe', 'blagoveshchensk', [], 'upper'],
    ['blagoveshchensk', 'khabarovsk', [[48.87, 130.38], [47.65, 132.55], [48.36, 134.30]], 'upper'],
    ['jiamusi', 'khabarovsk', [[47.35, 131.75], [47.65, 132.55], [48.36, 134.30]], 'upper'],
    ['komsomolsk', 'khabarovsk', [[49.55, 136.65]], 'middle'],
    ['komsomolsk', 'nikolaevsk', [[52.05, 138.85], [53.14, 140.73]], 'middle'],
    // シアク川（ペカンバルは河川港。河口からマラッカ海峡経由でシンガポールへ）
    ['pekanbaru', 'singapore', [[0.85, 101.9], [1.47, 102.1], [1.3, 103.2]], true, 'middle'], // 第4要素=海峡区間を含む（seaSegment。封鎖で洋上艦隊圧・護衛が効く）
    // サクラメント川（2026-12-25）: サンフランシスコ湾—デルタ—サクラメントの河川航路。
    // 1935年は深水路（1963年）以前のため上流区分（小型輸送船のみ）・港Lv1に抑える
    ['san_francisco', 'sacramento', [[38.02, -122.13], [38.15, -121.85]], 'upper'],
    // 拠点追加第2段階: オビ川（バルナウル→ノボシビルスク下流）とガンジス川（パトナ→カルカッタ）
    ['barnaul', 'novosibirsk', [[53.80, 83.60], [54.40, 83.20]], 'upper'],
    ['patna', 'calcutta', [[25.30, 86.50], [24.80, 87.90], [23.90, 88.40]], 'upper'],
    // 第1候補群: ラジャン川（シブは河口から約60nm遡上。クチンまでは沿岸海区間を含む）
    ['sibu', 'kuching', [[2.18, 111.35], [1.80, 111.00], [1.60, 110.60]], true, 'middle'],
    // 中国本土推し8件: 西江（梧州—広州、中流区分）と右江（百色—南寧、上流区分）
    ['wuzhou', 'guangzhou', [[23.14, 111.77], [23.05, 112.47], [23.16, 112.90]], 'middle'],
    ['baise', 'nanning', [[23.60, 107.12], [23.32, 107.58]], 'upper'],
    ['nanning', 'wuzhou', [[23.73, 109.22], [23.40, 110.08], [23.37, 110.90]], 'middle'], // 邕江・鬱江・潯江（監査2027-01-01で追加）
    // 追加拠点残り18件: レナ川（ウスチクート→ヤクーツク）とイルティシュ川（パヴロダル→オムスク）
    ['ust_kut', 'yakutsk', [[57.77, 108.08], [58.50, 112.50], [60.37, 120.43], [61.50, 124.00]], 'upper'],
    ['pavlodar', 'omsk', [[53.00, 76.00], [54.00, 74.50]], 'upper']
  ];
  const seaRouteKeyOf = (a, b) => [a, b].sort().join('|');
  const riverRouteViaOf = (a, b) => {
    const e = RIVER_ROUTE_EDGES.find(([x, y]) => (x === a && y === b) || (x === b && y === a));
    if (!e) return null;
    return e[0] === a ? e[2].map((p) => p.slice()) : e[2].slice().reverse().map((p) => p.slice());
  };
  const riverRouteSeaSegmentOf = (a, b) => {
    const e = RIVER_ROUTE_EDGES.find(([x, y]) => (x === a && y === b) || (x === b && y === a));
    return Boolean(e && e[3] === true);
  };
  const riverRouteClassOf = (a, b) => {
    const e = RIVER_ROUTE_EDGES.find(([x, y]) => (x === a && y === b) || (x === b && y === a));
    return e ? (e[4] || e[3] || 'upper') : null;
  };
  // 河川港の入港上限（遡航区分）。下流港は軽巡以下、中流港は駆逐艦以下、上流港は哨戒艇・小型輸送船のみ。
  const RIVER_PORT_CLASS = { nanjing: 'lower', saigon: 'lower', jiujiang: 'middle', wuhan: 'middle',
    yenangyaung: 'middle', khabarovsk: 'middle', komsomolsk: 'middle', pekanbaru: 'middle', sibu: 'middle', wuzhou: 'middle' };
  const seaRouteKindOf = (a, b) => {
    const key = seaRouteKeyOf(a, b);
    if (RIVER_ROUTE_EDGES.some(([x, y]) => seaRouteKeyOf(x, y) === key)) return 'river';
    if (SEA_ROUTE_FERRY.has(key)) return 'ferry';
    return 'sea';
  };

  // === 援蒋ルート定義（戦況に応じた新設・遮断・諜報探知システム） ===
  const AID_CHIANG_ROUTES = [
    {
      id: 'aid_hk_canton',
      name: '香港・広州ルート（粤漢鉄道線）',
      short: '香港・広州線',
      startYear: 1937, startMonth: 7,
      endYear: 1938, endMonth: 10,
      initiallyKnown: true,
      autoRevealYear: 1937, autoRevealMonth: 7,
      chokepointIds: ['hong_kong', 'guangzhou', 'shaoguan', 'hengyang', 'changsha'],
      destBaseId: 'chongqing',
      pathNodeIds: ['hong_kong', 'guangzhou', 'shaoguan', 'hengyang', 'changsha', 'chongqing'],
      supplyPerTurn: { ammo: 110, heavyOil: 45, iron: 55, food: 65 },
      airSupportChance: 0.12, // 供与機種は procurement 定義（routes）から自動生成
      desc: '英領香港から広州・粤漢鉄道を経由する開戦初期最大の軍需物資流入路。広州または香港の占領で遮断可能。'
    },
    {
      id: 'aid_indochina',
      name: '仏印ルート（滇越鉄道）',
      short: '仏印ルート',
      startYear: 1937, startMonth: 10,
      endYear: 1940, endMonth: 6,
      initiallyKnown: false,
      autoRevealYear: 1938, autoRevealMonth: 11,
      chokepointIds: ['haiphong', 'hanoi', 'gejiu'], // 個旧は碧色寨回廊の集約拠点（監査2027-01-01）
      destBaseId: 'kunming',
      pathNodeIds: ['haiphong', 'hanoi', 'gejiu', 'kunming', 'chongqing'], // 個旧は滇越鉄道の中継（中国本土推し8件2027-01-01）
      supplyPerTurn: { ammo: 95, heavyOil: 40, diesel: 30, iron: 45 },
      airSupportChance: 0.10, // 供与機種は procurement 定義（routes）から自動生成
      desc: '仏領インドシナ（ハイフォン港・ハノイ）から滇越鉄道で昆明へ流入する補給路。1940年6月の輸送停止で遮断（北部仏印進駐はその追認）。'
    },
    {
      id: 'aid_burma_road',
      name: 'ビルマ・ルート（滇緬公路）',
      short: 'ビルマ・ルート',
      startYear: 1939, startMonth: 1,
      endYear: 1942, endMonth: 5,
      initiallyKnown: false,
      autoRevealYear: 1939, autoRevealMonth: 6,
      chokepointIds: ['rangoon', 'toungoo', 'meiktila', 'mandalay', 'lashio', 'baoshan', 'dali', 'kunming'],
      destBaseId: 'kunming',
      pathNodeIds: ['rangoon', 'toungoo', 'meiktila', 'mandalay', 'lashio', 'baoshan', 'dali', 'kunming', 'chongqing'],
      supplyPerTurn: { ammo: 135, heavyOil: 65, diesel: 45, avgas: 40, iron: 60 },
      airSupportChance: 0.16, // 供与機種は procurement 定義（routes）から自動生成
      desc: '英領ビルマのラングーン〜ラシオから険峻な雲南山岳地帯を越えて昆明へ至る大動脈。ラングーン・ラシオ占領で遮断。'
    },
    {
      id: 'aid_northwest',
      name: '西北ルート（ソ連・新疆〜蘭州線）',
      short: '西北ルート',
      startYear: 1937, startMonth: 8,
      endYear: 1941, endMonth: 7,
      initiallyKnown: false,
      autoRevealYear: 1938, autoRevealMonth: 5,
      chokepointIds: ['urumqi', 'hami', 'yumen', 'zhangye', 'wuwei', 'lanzhou', 'xian'], // 敦煌は支線側オアシスのためchokepoint外（監査2027-01-01）
      destBaseId: 'lanzhou',
      pathNodeIds: ['urumqi', 'hami', 'dunhuang', 'yumen', 'zhangye', 'wuwei', 'lanzhou', 'xian', 'chongqing'],
      supplyPerTurn: { ammo: 90, avgas: 45, diesel: 35, food: 40 },
      airSupportChance: 0.18, // 供与機種は procurement 定義（routes）から自動生成
      desc: 'ソ連から新疆・蘭州を経由して西安・重慶へ至る奥地陸上ルート（1941年独ソ戦勃発まで稼働）。沿岸封鎖では遮断不可。'
    },
    {
      id: 'aid_hump_airlift',
      name: 'ハンプ空輸（ヒマラヤ越え航空補給）',
      short: 'ハンプ空輸',
      startYear: 1942, startMonth: 5,
      endYear: 1945, endMonth: 9,
      initiallyKnown: false,
      autoRevealYear: 1942, autoRevealMonth: 8,
      chokepointIds: ['calcutta', 'dimapur', 'kunming'],
      destBaseId: 'kunming',
      pathNodeIds: ['calcutta', 'dimapur', 'kunming', 'chongqing'],
      supplyPerTurn: { ammo: 65, avgas: 55, iron: 25 },
      airSupportChance: 0.14, // 供与機種は procurement 定義（routes）から自動生成
      desc: 'ビルマ・ルート遮断後に米英軍がアッサム（ディブルガル）からヒマラヤ山脈を越えて昆明へ強行する空輸補給線。カルカッタ・ディブルガル占領で遮断。'
    }
  ];

  function createInitialAidRouteStates(eraYear = 1935) {
    const out = {};
    AID_CHIANG_ROUTES.forEach((r) => {
      out[r.id] = {
        id: r.id,
        discoveredByJP: Boolean(r.initiallyKnown || eraYear > (r.autoRevealYear || 1940)),
        blocked: false,
        active: false,
        totalDelivered: 0
      };
    });
    return out;
  }

  const JP_HOMELAND_BASE_IDS = new Set([
    'tokyo', 'yokosuka', 'nagoya', 'osaka', 'kure', 'ube', 'kitakyushu', 'sasebo', 'maizuru', 'niigata', 'kamaishi', 'ominato', 'muroran', 'toyohara', 'sapporo', 'sendai', 'hiroshima', 'kagoshima', 'hakodate', 'asahikawa', 'aomori', 'akita', 'kanazawa', 'kyoto', 'kobe', 'okayama', 'takamatsu', 'moji', 'nagasaki', 'kumamoto', 'etorofu', 'amami_oshima', 'saiki', 'hamamatsu', 'matsuyama', 'miyazaki', 'kushiro', 'obihiro', 'wakkanai', 'rumoi'
  ]);
  function isHomelandBase(base, side = 'JP') {
    if (!base || base.owner !== side) return false;
    if (side === 'JP') return JP_HOMELAND_BASE_IDS.has(base.id) || base.zoneId === 'zone_home_islands';
    if (side === 'US') return base.zoneId === 'zone_us_west_coast' || base.id === 'pearl_harbor' || base.id === 'hilo'; // ハワイ諸島（真珠湾・ヒロ）は米本土扱い
    // 本土は地域で明示する（tier流用だとシンガポール等の海外要衝まで本土扱いになる）
    // 豪州・NZ本土は拠点IDで明示（タウンズビル・ダーウィン・オークランド・パースの海域割り当てに依存しない）
    if (side === 'AU') return ['brisbane', 'sydney', 'perth', 'townsville', 'darwin', 'auckland', 'melbourne', 'adelaide', 'canberra', 'hobart', 'cairns', 'rockhampton', 'newcastle_au', 'fremantle', 'broome', 'port_hedland', 'wellington', 'christchurch', 'alice_springs', 'kalgoorlie', 'geraldton', 'mount_isa'].includes(base.id);
    const HOMELAND_ZONES = { UK: [], SU: [], CN: ['zone_china_inland'], CCP: ['zone_china_inland'], NL: [], FR: [], TH: ['zone_gulf_of_thailand'], MAN: ['zone_manchuria'], DE: [], IT: [] };
    const zones = HOMELAND_ZONES[side];
    if (zones) return zones.includes(base.zoneId);
    return false;
  }

  const STRATEGIC_SEA_ZONES = [
    ['zone_home_islands', '日本本土近海', 34.5, 136.5, 340, 'home_defense'], ['zone_sea_of_japan', '日本海・朝鮮海峡', 37.5, 133.5, 300, 'sea_of_japan'],
    ['zone_kurils', '千島列島・オホーツク海', 46.5, 150.0, 360, 'kurils'], ['zone_yellow_sea', '黄海・渤海湾', 37.5, 123.0, 260, 'yellow_sea'],
    ['zone_manchuria', '満州内陸戦区', 43.8, 125.3, 220, 'manchuria'], ['zone_east_china_sea', '東シナ海・沖縄近海', 28.5, 125.0, 340, 'east_china'],
    ['zone_china_inland', '中国大陸内陸戦線', 32.0, 112.0, 450, 'china_front'], ['zone_south_china_sea', '南シナ海', 16.5, 114.5, 420, 'south_china'],
    ['zone_philippines', 'フィリピン諸島海域', 12.5, 123.5, 360, 'philippines'], ['zone_marianas', 'マリアナ・小笠原海域', 20.0, 144.0, 360, 'marianas'],
    ['zone_carolines', 'カロリン諸島・トラック海域', 7.4, 145.0, 420, 'carolines'], ['zone_marshalls', 'マーシャル諸島海域', 11.5, 167.5, 380, 'marshalls'],
    ['zone_solomons', 'ソロモン諸島・鉄底海峡戦域', -8.55, 158.45, 400, 'solomon_1942_08'], ['zone_coral_sea', '珊瑚海・ニューギニア南東海域', -13.0, 157.0, 420, 'coral_sea'],
    ['zone_tasman', '豪州東岸・タスマン海', -27.0, 154.0, 380, 'tasman'], ['zone_timor_sea', 'ティモール海・アラフラ海', -11.5, 131.0, 340, 'timor'],
    ['zone_java_sea', 'ジャワ海・蘭印油田海域', -5.5, 111.5, 380, 'java_sea'], ['zone_malacca', 'マラッカ海峡・マレー沖', 2.0, 103.5, 320, 'malaya'],
    ['zone_gulf_of_thailand', 'シャム湾・インドシナ沖', 13.5, 103.0, 280, 'siam_gulf'], ['zone_indian_ocean', 'ベンガル湾・インド洋', 11.0, 84.0, 520, 'indian_ocean'],
    ['zone_central_pacific', '中部太平洋・ハワイ海域', 23.5, -165.0, 520, 'midway_hawaii'], ['zone_south_pacific', '南太平洋・フィジー・サモア海域', -17.0, 178.0, 460, 'south_pacific'], ['zone_aleutians', 'アリューシャン・北太平洋', 52.5, 179.0, 440, 'aleutians'],
    ['zone_us_west_coast', 'アメリカ西海岸・東太平洋', 38.0, -124.0, 480, 'us_west_coast']
  ].map(([id, name, lat, lon, radiusNm, tacticalTheaterId]) => ({ id, name, lat, lon, radiusNm, tacticalTheaterId }));

  // === 各マスタからの建造・生産カタログ自動抽出 ===
  const resolveOwnersList = (obj) => Array.isArray(obj?.owners) && obj.owners.length ? obj.owners : (obj?.owner === 'BOTH' ? ['JP', 'US'] : [obj?.owner || 'JP']);
  const parseTriple = (v, def) => Array.isArray(v) ? v : [v?.fuel || def[0], v?.ammo || def[1], v?.cement || def[2]];

  // 艦種別建造期間係数: 名目工期を史実の約55〜65%水準へ（戦時標準船は対象外）
  // 母艦類（AS/AF）は同規模の工作艦・水上機母艦（AR/AV）と同係数にする（既定1.4だと実工期が同格艦の半分以下になるため）
  const ROLE_BUILD_DAY_FACTOR = { BB: 2.6, CV: 2.6, CA: 2.6, CL: 3.0, DD: 2.2, DE: 1.8, PB: 1.8, SS: 2.6, CS: 2.2, CVL: 2.2, CVE: 2.2, AV: 2.2, AR: 2.2, AS: 2.2, AF: 2.2, AO: 1.6, TP: 1.6, LSV: 2.2 };
  const BUILD_DAY_FACTOR_EXEMPT = new Set(['liberty_tp', 'victory_tp', 't2_tanker_ao', 'tp_2a_standard', 'ao_tl2',
    // 英主力艦は新造でなく既存艦の東洋派遣のため、名目工期を派遣・回航
    // 準備期間として扱い艦種係数を掛けない（監査2026-12-25 B1。
    // 掛けると1941年発注でもForce Zに間に合わない）。
    'uk_repulse_bc', 'uk_renown_bc', 'uk_warspite_bb', 'uk_queen_elizabeth_bb',
    'uk_king_george_v_bb', 'uk_revenge_bb', 'uk_nelson_bb']);
  function buildShipCatalogFromMaster() {
    return Object.entries(global.SolomonShips?.SHIP_CLASSES || {}).filter(([, sc]) => Boolean(sc?.build)).map(([classKey, sc]) => {
      const b = sc.build, [fuel, ammo, cement] = parseTriple(b.cost, [100, 80, 120]);
      return {
        classKey, role: sc.role || 'DD', owner: b.owner || sc.owner || 'JP', minYear: b.minYear || 1935,
        buildDays: Math.round((b.buildDays || 120) * (BUILD_DAY_FACTOR_EXEMPT.has(classKey) ? 1 : (ROLE_BUILD_DAY_FACTOR[sc.role] || 1.4))), reqTech: b.reqTech || null,
        cost: { fuel, ammo, cement },
        resourceCost: b.resourceCost ? { ...b.resourceCost } : { iron: Math.round(cement * 0.85), heavyOil: Math.round(fuel * 0.45), ammo: Math.round(ammo * 0.35), cement: Math.round(cement * 0.35) },
        defaultPrefix: b.prefix || sc.name
      };
    });
  }

  function buildEquipmentCatalog(typesObj, isAir) {
    const keyName = isAir ? 'airKey' : 'weaponKey', roleName = isAir ? 'role' : 'category', defRole = isAir ? 'fighter' : 'artillery';
    return Object.entries(typesObj || {}).filter(([, sp]) => Boolean(sp?.build)).flatMap(([key, sp]) => {
      const b = sp.build, [fuel, ammo, cement] = parseTriple(b.cost, isAir ? [100, 100, 120] : [80, 80, 100]);
      const [sf, sa, sc] = parseTriple(b.scrap, isAir ? [30, 30, 40] : [25, 25, 35]);
      // 調達区分: 輸入・供与・鹵獲品は国内生産カタログに入れない（納入は strategic-transport の中国調達処理）。
      // procurement.owner が指定された場合はその陣営のみ、未指定は所有陣営（CN/CCP）で国内生産不可。
      return resolveOwnersList(sp).filter((owner) => !(sp.supplyOnlyOwners || []).includes(owner)
        && !(sp.procurement && sp.procurement.mode !== 'domestic' && !sp.procurement.domesticCopy && (sp.procurement.owner ? sp.procurement.owner === owner : ['CN', 'CCP'].includes(owner)))).map((owner) => ({
        [keyName]: key, [roleName]: sp[roleName] || defRole, owner, procurement: sp.procurement || null,
        minYear: b.minYear || 1935, lotSize: b.lotSize || (isAir ? 6 : 4), buildDays: b.buildDays || (isAir ? 24 : 21), reqTech: b.reqTech || null,
        cost: { fuel, ammo, cement },
        resourceCost: b.resourceCost ? { ...b.resourceCost } : (isAir
          ? { aluminum: Math.round(cement * 0.65), iron: Math.round(cement * 0.25), avgas: Math.round(fuel * 0.45), ammo: Math.round(ammo * 0.45) }
          : { iron: Math.round(cement * 0.75), diesel: Math.round(fuel * 0.45), ammo: Math.round(ammo * 0.45) }),
        scrapGain: b.scrapGain ? { ...b.scrapGain } : { fuel: sf, ammo: sa, cement: sc, ...(isAir ? { aluminum: Math.round(sc * 0.55), iron: Math.round(sc * 0.2) } : { iron: Math.round(sc * 0.65) }) }
      }));
    });
  }

  const SHIP_BUILD_CATALOG = buildShipCatalogFromMaster();
  // 少数配備機・唯一艦の総数上限（2026-12-16）。定数はここ一箇所。
  // mode:'lifetime'=累計納入上限（接収・一回限り配備・固有名艦。損失で枠は空かない）
  // mode:'holding'=保有上限（試作型のif少数生産。損失で枠が空く）
  // 根拠は docs/limited-caps-india-rail-shipping-2026-12-16.md。
  const LIMITED_UNIT_CAPS = {
    aircraft: {
      ms406:{total:19,mode:'lifetime'}, potez_631c:{total:3,mode:'lifetime'},
      farman_221:{total:4,mode:'lifetime'}, potez_542:{total:6,mode:'lifetime'},
      potez_540:{total:6,mode:'lifetime'}, loire_130:{total:12,mode:'lifetime'},
      cams_37:{total:4,mode:'lifetime'}, cams_55:{total:2,mode:'lifetime'},
      potez_452:{total:10,mode:'lifetime'}, gl_832:{total:6,mode:'lifetime'},
      potez_25:{total:54,mode:'lifetime'}, cw21b_demon:{total:24,mode:'lifetime'},
      curtiss_p6_hawk:{total:12,mode:'lifetime'}, g5n:{total:6,mode:'lifetime'},
      e15k:{total:15,mode:'lifetime'}, p59:{total:66,mode:'lifetime'}, b32:{total:118,mode:'lifetime'},
      ohka:{total:120,mode:'holding'}, ki44_3:{total:12,mode:'holding'},
      a7m1:{total:12,mode:'holding'}, n1k3_j:{total:12,mode:'holding'}, zero_53:{total:24,mode:'holding'},
      // 監査追加（2026-12-16）: 試作・少数生産機。holdingはif少数生産の天井、lifetimeは史実総数。
      kikka_jet:{total:6,mode:'holding'}, j8m_shusui:{total:12,mode:'holding'},
      g8n_renzan:{total:12,mode:'holding'}, ki74:{total:6,mode:'holding'},
      c6n2:{total:6,mode:'holding'}, seiran_m6a:{total:28,mode:'lifetime'},
      // 全体歴史考証（2026-12-20）: 試作・少数生産機の天井（holding=if少数生産）
      a7m_reppu:{total:24,mode:'holding'}, b7a_ryusei:{total:36,mode:'holding'},
      ki84_1c:{total:24,mode:'holding'}, ki84_1b:{total:48,mode:'holding'},
      betty_34:{total:60,mode:'holding'}, f1m1:{total:12,mode:'holding'}, ki102_b:{total:12,mode:'holding'},
      // 満州国軍航空（2026-12-26）: 供与総数の天井。九一戦・八八軽爆は初期供与分のみ、
      // 九八軽爆・九七戦は保有上限、隼は1945年供与の数機のみ。
      man_type91_fighter:{total:24,mode:'lifetime'}, man_type88_light_bomber:{total:24,mode:'lifetime'},
      man_ki32:{total:24,mode:'holding'}, man_ki27:{total:40,mode:'holding'},
      man_ki43:{total:6,mode:'lifetime'}
    },
    ground: {
      // 少数生産の陸上装備（保有上限。損失で枠が空く）
      type4_ho_ro:{total:24,mode:'holding'}, type3_ka_chi:{total:24,mode:'holding'},
      type93_armored_car:{total:48,mode:'holding'},
      // 全体歴史考証（2026-12-20）: 試作・少数生産の陸上装備
      type4_chito:{total:12,mode:'holding'}, type5_15cm_aa:{total:12,mode:'holding'},
      au_sentinel:{total:65,mode:'lifetime'}, th_bofors_40_aa:{total:1,mode:'lifetime'},
      type3_75at:{total:24,mode:'holding'},
      // 満州国軍（2026-12-26）: 日本供与の天井。TKは1943年供与10輌、37mmは数十門、
      // 八八式高射砲176門・九二式重機120・九二式重装甲30・八九式240は保有上限。
      // ルノーFTは初期保有のみ（lifetime=初期配備12輌）。
      man_renault_ft:{total:12,mode:'lifetime'}, man_type94_tankette:{total:10,mode:'lifetime'},
      man_type92_tankette:{total:30,mode:'holding'}, man_type94_37mm_at:{total:56,mode:'holding'},
      man_type88_75mm_aa:{total:176,mode:'holding'}, man_type92_hmg:{total:120,mode:'holding'},
      man_type89_grenade_discharger:{total:240,mode:'holding'}, man_truck:{total:240,mode:'holding'},
      // M4A3E2ジャンボ（2026-12-26 if改修から史実型式へ寄せ替え）: 1944年生産254両。
      m4a3e2_jumbo:{total:254,mode:'lifetime'},
      // エムチャ（2026-12-26）: 史実総量約4,100両のうち極東配分の天井として生涯240両。
      su_m4a2_76_sherman:{total:240,mode:'lifetime'}
    },
    ship: Object.fromEntries([...['uk_hermes_cv','uk_eagle_cv','uk_unicorn_cv','uk_indomitable_cv',
      'de_ruyter','soerabaia','pelikaan','karel_doorman_qh1','bearn_cv','dixmude_cve',
      'arromanches_cv','francis_garnier_gunboat','au_albatross_av','hosho_cv','hosho_1944_cv','ryujo_cv',
      'taiho_cv','shinano_cv','ryuho_cvl','kaiyo_cve','shinyo_cve','akitsushima_av','mizuho_cs',
      'nisshin_cs','yubari_cl','lsv_shinshumaru','lsv_kumanomaru','mamiya_af','irako_af',
      'wasp_cv','ranger_cv','langley_cvl','long_island_cve','wichita_ca',
      // 監査追加: 陸軍特殊船・護衛空母・潜水母艦・運送艦・敷設艦の単艦級（神州丸/熊野丸と同格）
      'lsv_akitsumaru','lsv_nigitsumaru','shimane_maru_cve','yamashio_maru_cve',
      'taigei_as','kashino_af','minelayer_okijima','minelayer_tsugaru',
      'taiyo_cve','unyo_cve','chuyo_cve']
      .map((k) => [k, { total: 1, mode: 'lifetime' }]),
      // 少数級（史実隻数）
      ...[['chitose_cs',2],['zuiho_cvl',2],['hiyo_cv',2],['av_kamikawa',4],['jingei_as',2],
        // 全体歴史考証（2026-12-20）: 改装形態の新造は史実隻数を天井にする
        ['ise_hybrid_bb',2],['mogami_aviation_ca',1],['maya_aa_ca',1],['kitakami_torpedo_cl',2],
        // 香取型（2026-12-23 改装経路第1段階）: 香取・鹿島・香椎の3隻。
        // 練習巡洋艦と対潜掃討艦は相互別名で合算し、合わせて3隻まで。
        ['katori_cl',3],['katori_asw_cl',3],
        // 青葉型・古鷹型・多摩木曾型（2026-12-23 改装経路第2段階）: 各2隻。
        // 青葉・古鷹は改装前後で相互別名合算し、合わせて2隻まで。
        ['aoba_early_ca',2],['aoba_ca',2],['furutaka_early_ca',2],['furutaka_ca',2],
        ['tama_aa_cl',2],
        // 英主力艦の艦級分割（2026-12-25 判断2）: 東洋派遣の史実隻数を
        // 生涯上限にする。QE／ヴァリアント型2隻、ウォースパイト型1隻、
        // 大改装後レナウン1隻、レパルス1941年形態1隻。旧セーブで上限を
        // 超えて保有している艦は消さず、新規派遣だけを止める。
        ['uk_queen_elizabeth_bb',2],['uk_warspite_bb',1],
        ['uk_renown_bc',1],['uk_repulse_bc',1],
        // 最上型・長門型・金剛型（2026-12-24 改装経路第3段階）: 史実隻数を
        // 時期・改装前後で相互別名合算する。最上型航空巡1隻は別枠のまま
        // （合計が異なる別名は合算できないため。船体総数は軽巡・重巡の
        // 合算4隻で守られ、航空巡化は船体を増やさない）。
        ['mogami_cl',4],['mogami_ca',4],
        ['nagato_1935_bb',2],['nagato_bb',2],['nagato_1944_bb',2],
        ['kongo_1935_bb',4],['kongo_bb',4],['kongo_1944_bb',4],
        ['isuzu_aa_cl',1],['chitose_cvl',2],['oyodo_cl',1],['shimakaze_dd',1],['java_class',2],
        ['ninghai_cl',2],['ao_high_speed',8],
        // 英国輸送船（2026-12-20）: 徴用客船は史実艦名プール6隻、
        // グレン級は史実4隻が生涯上限。デール級は東洋配分の同時保有上限。
        ['uk_hmt_liner_tp',6],['uk_glen_lsi',4],['uk_india_coastal_tp',12],
        // 河川艦艇（2026-12-22 河川港第1段階）: 史実隻数を生涯上限にする
        ['ataka_gunboat',1],['uji_gunboat',2],['fushimi_gunboat',2],['seta_gunboat',4],
        ['luzon_gunboat',2],['panay_gunboat',2],['guam_gunboat',2],['uk_falcon_gunboat',1],
        ['doudart_gunboat',1],['shkval_monitor',8],
        // 既存河川艦艇の上限漏れ是正（2026-12-23監査）: インセクト級は1935年残存11隻、
        // アルギュス級2隻、ドラゴンフライ級4隻（1938年就役開始・河川艦艇）
        ['uk_insect_gunboat',11],['argus_gunboat',2],['uk_dragonfly_gunboat',4],
        // 国境警備哨戒艦は太平洋方面の4隻のみ（建造不可・初期配備専用）
        ['su_patrol_ship',4],
        // 満州国軍 江防艦隊・海上警察隊（2026-12-26）: 史実隻数が生涯上限
        ['man_shuntian_pb',2],['man_dingbian_pb',2],['man_haiwei_dd',1],['gamble_dm',8]] /* 永綏・民生は建造不可・初期配備専用のため上限なし */
        .map(([k,total]) => [k, { total, mode: 'lifetime' }]),
      ['uk_dale_tanker', { total: 4, mode: 'holding' }],
      /* 1124型は史実総数150隻超のため、24はアムール方面の戦域配分上限 */
      ['bka1124_gunboat', { total: 24, mode: 'holding' }]])
  };
  const limitedCapOf = (kind, key) => LIMITED_UNIT_CAPS[kind]?.[key] || null;
  // 改装前クラスは変換先の上限に数える（龍驤1935年型→龍驤、大鯨→龍鳳）。
  // 別名で数えないと新造＋改装で同一艦が2隻並立する。
  const LIMITED_CAP_ALIASES = { ryujo_cv: ['ryujo_1935_cv'], ryuho_cvl: ['taigei_as'],
    hosho_cv: ['hosho_1944_cv'], hosho_1944_cv: ['hosho_cv'],
    chitose_cvl: ['chitose_cs'], chitose_cs: ['chitose_cvl'],
    katori_cl: ['katori_asw_cl'], katori_asw_cl: ['katori_cl'],
    aoba_early_ca: ['aoba_ca'], aoba_ca: ['aoba_early_ca'],
    furutaka_early_ca: ['furutaka_ca'], furutaka_ca: ['furutaka_early_ca'],
    mogami_cl: ['mogami_ca'], mogami_ca: ['mogami_cl'],
    nagato_1935_bb: ['nagato_bb', 'nagato_1944_bb'],
    nagato_bb: ['nagato_1935_bb', 'nagato_1944_bb'],
    nagato_1944_bb: ['nagato_1935_bb', 'nagato_bb'],
    kongo_1935_bb: ['kongo_bb', 'kongo_1944_bb'],
    kongo_bb: ['kongo_1935_bb', 'kongo_1944_bb'],
    kongo_1944_bb: ['kongo_1935_bb', 'kongo_bb'] }; // 千歳型は水母/軽空母、鳳翔は延長前後の同一1艦、香取型は練習/対潜掃討の同一3隻、青葉・古鷹は改装前後の同一2隻、最上型は軽巡/重巡の同一4隻、長門型・金剛型は全時期で同一2隻・4隻
  const limitedKeysOf = (kind, key) => [key, ...((kind === 'ship' && LIMITED_CAP_ALIASES[key]) || [])];
  const finiteCount = (v) => (Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0);
  // 保有カウント。side=null は全陣営合計（holding上限と唯一艦は陣営間移転で
  // 枠が空かないよう全体で数える）。includeQueues=false は納入済みのみ
  // （台帳種付け用。キュー分は納入時commitで台帳へ入るため二重計上しない）。
  function countLimitedHoldings(st, side, kind, key, includeQueues = true) {
    if (!st || !key) return 0;
    const keys = limitedKeysOf(kind, key);
    const mine = (owner) => side === null || owner === side;
    let n = 0;
    if (kind === 'aircraft') {
      // 修理中機も納入済みの保有機（生産キューではない）なので includeQueues によらず数える（監査2026-12-27）
      (st.bases || []).forEach((b) => { if (!b) return; if (mine(b.owner)) keys.forEach((k) => { n += finiteCount(b.airUnits?.[k]); });
        // 他所有の修理中機は元の所有者の保有（項目12）
        (b.airRepairQueue || []).forEach((e) => { if (keys.includes(e?.key) && mine(e?.owner || b.owner)) n += finiteCount(e.count); }); });
      (st.fleets || []).forEach((f) => {
        if (!f) return;
        (f.ships || []).forEach((sh) => { if (sh && !sh.sunk) { if (mine(f.owner)) keys.forEach((k) => { n += finiteCount(sh.airUnits?.[k]); });
          (sh.airRepairQueue || []).forEach((e) => { if (keys.includes(e?.key) && mine(e?.owner || f.owner)) n += finiteCount(e.count); }); } }); // 艦上修理中機も保有（他所有機は元の所有者へ）
        if (mine(f.owner)) keys.forEach((k) => { n += finiteCount(f.equipmentCargo?.aircraft?.[k]); });
      });
      // squadrons は {機種キー: 機数} オブジェクト（配列ではない）
      (st.airFlights || []).forEach((fl) => { if (fl && mine(fl.owner)) keys.forEach((k) => { n += finiteCount(fl.squadrons?.[k]) + finiteCount(fl.damagedSquadrons?.[k]); }); }); // 損傷帰還中も保有
    } else if (kind === 'ship') {
      const shipFleets = [...(st.fleets || []), ...(st.withdrawnFleets || []),
        ...(st.pendingReinforcements || []).map((r) => r?.fleet).filter(Boolean)];
      shipFleets.forEach((f) => { if (f && mine(f.owner)) n += (f.ships || []).filter((sh) => sh && !sh.sunk && keys.includes(sh.classKey)).length; });
    } else {
      (st.bases || []).forEach((b) => { if (!b) return; (b.groundUnits || []).forEach((u) => { if (u && mine(u.owner)) keys.forEach((k) => { n += finiteCount(u.equipment?.[k]); }); }); });
      (st.fleets || []).forEach((f) => {
        if (!f || !mine(f.owner)) return;
        keys.forEach((k) => { n += finiteCount(f.equipmentCargo?.weapons?.[k]); });
        (f.troopLoad || []).forEach((u) => { if (u) keys.forEach((k) => { n += finiteCount(u.equipment?.[k]); }); });
      });
      // 編成中ジョブへ引き当て済みの装備も保有に数える
      (st.facilityQueue || []).forEach((q) => {
        if (q && q.kind === 'unitFormation' && mine(q.owner)) keys.forEach((k) => { n += finiteCount(q.equipment?.[k]); });
      });
    }
    const pools = side === null
      ? [st.stockpile, ...Object.values(st.stockpileBySide || {})]
      : [st.stockpileBySide?.[side] || (side === (st.playerSide || 'JP') ? st.stockpile : null)];
    // stockpile 本体と stockpileBySide[プレイヤー] は同一参照のことがあるため重複排除
    [...new Set(pools.filter(Boolean))].forEach((pool) => {
      keys.forEach((k) => { n += finiteCount((kind === 'aircraft' ? pool.aircraft : pool.weapons)?.[k]); });
    });
    if (!includeQueues) return n;
    (st.factoryQueue || []).forEach((q) => { if (q && mine(q.owner) && q.kind === kind && keys.includes(q.itemKey)) n += finiteCount(q.lotSize); });
    (st.buildQueue || []).forEach((q) => { if (q && mine(q.owner) && kind === 'ship' && keys.includes(q.classKey)) n += 1; });
    // 唯一艦への変換工事中（大和型→信濃型の空母化等）も変換先キーで数える。
    // 数えないと並行工事・新造起工と重なって唯一艦が2隻出現する。
    // 台帳種付け（includeQueues=false）では数えない（完了時commitと二重になる）。
    if (kind === 'ship') {
      const presets = global.SolomonShips?.REFIT_PRESETS || {};
      // 保有カウントと同じ艦隊集合で数える（withdrawn/増援待ち内の工事も上限に含める）
      [...(st.fleets || []), ...(st.withdrawnFleets || []),
        ...(st.pendingReinforcements || []).map((r) => r?.fleet).filter(Boolean)].forEach((f) => {
        if (!f || !mine(f.owner)) return;
        (f.ships || []).forEach((sh) => {
          if (!sh || sh.sunk || !sh.refitJob) return;
          const preset = presets[sh.refitJob.presetKey];
          const to = (preset?.uniqueTarget || preset?.cappedTarget) ? preset.convertMap?.[sh.classKey] : null;
          if (to && keys.includes(to)) n += 1;
        });
      });
    }
    (st.ukOffmap?.queue || []).forEach((q) => {
      // 本土枠ジョブは航空・重装備とも itemKey で保存される（旧形式の airKey/weaponKey も拾う）
      if (q && (side === null || side === 'UK') && q.kind === kind
        && keys.includes(kind === 'ship' ? q.classKey : (q.itemKey || q.airKey || q.weaponKey))) {
        n += Math.max(1, finiteCount(q.lotSize) || 1);
      }
    });
    return n;
  }
  function ensureLimitedLedger(st, side, kind, key) {
    if (!st.limitedUnitLedger || typeof st.limitedUnitLedger !== 'object' || Array.isArray(st.limitedUnitLedger)) st.limitedUnitLedger = {};
    if (!st.limitedUnitLedger[side] || typeof st.limitedUnitLedger[side] !== 'object' || Array.isArray(st.limitedUnitLedger[side])) st.limitedUnitLedger[side] = {};
    const lk = `${kind}:${key}`;
    const cur = st.limitedUnitLedger[side][lk];
    { // 台帳が実保有＋沈没より小さい異常セーブでも、除籍で生涯枠が復活しないよう引き上げる
      // 旧セーブ移行・初期配備の種付け: 納入済み保有（キュー除く）を累計の初期値とする。
      // キュー分は納入時commitで加算されるため、ここで数えると二重計上になる。
      // 艦艇は沈没艦・沈没記録も含める（含めないと上限新設艦級の旧セーブで
      // 沈んだ分だけ生涯枠が復活する）。艦隊内残存と沈没記録の重複は除く。
      let seeded = countLimitedHoldings(st, side, kind, key, false);
      if (kind === 'ship') {
        const keys = limitedKeysOf(kind, key);
        const seenSunk = new Set();
        [...(st.fleets || []), ...(st.withdrawnFleets || [])].forEach((f) => {
          if (!f || f.owner !== side) return;
          (f.ships || []).forEach((sh) => {
            if (sh?.sunk && keys.includes(sh.classKey)) {
              const id = `${f.id}|${sh.name}|${sh.classKey}`;
              if (!seenSunk.has(id)) { seenSunk.add(id); seeded += 1; }
            }
          });
        });
        (st.sunkShipRecords || []).forEach((r) => {
          if (r?.owner !== side || !keys.includes(r?.ship?.classKey)) return;
          const id = `${r.fleetId || ''}|${r.ship?.name}|${r.ship?.classKey}`;
          if (!seenSunk.has(id)) { seenSunk.add(id); seeded += 1; }
        });
      }
      // 別名キー（鳳翔延長前後・千歳水母/軽空母等）の台帳は同一艦を
      // 両キーで数えた重複のため、合計でなく最大値で引き継ぐ。片側だけ
      // 台帳が残る異常セーブでも、もう片側の枠が復活しない（監査2026-12-23）。
      const aliasLedger = limitedKeysOf(kind, key)
        .reduce((a, k) => Math.max(a, finiteCount(st.limitedUnitLedger[side][`${kind}:${k}`])), 0);
      st.limitedUnitLedger[side][lk] = Math.max(Number.isFinite(cur) && cur > 0 ? Math.floor(cur) : 0, seeded, aliasLedger);
    }
    return st.limitedUnitLedger[side][lk];
  }
  // 全上限キー×全陣営の台帳を一括種付けする（シナリオ生成時・旧セーブ移行時）。
  // 初回参照時の遅延種付けだけだと、初期配備の損失が先に起きた場合に
  // lifetime枠が復活してしまう（沈んだ唯一艦の再建造等）。
  function seedLimitedUnitLedger(st) {
    if (!st) return st;
    const sides = new Set([st.playerSide || 'JP']);
    (st.bases || []).forEach((b) => { if (b?.owner) sides.add(b.owner); });
    (st.fleets || []).forEach((f) => { if (f?.owner) sides.add(f.owner); });
    Object.keys(st.stockpileBySide || {}).forEach((s) => sides.add(s));
    Object.keys(st.factions || {}).forEach((s) => sides.add(s));
    sides.forEach((side) => {
      Object.entries(LIMITED_UNIT_CAPS).forEach(([kind, table]) => {
        Object.entries(table).forEach(([key, cap]) => {
          if (cap.mode === 'lifetime') ensureLimitedLedger(st, side, kind, key);
        });
      });
    });
    return st;
  }
  function limitedCapRoom(st, side, kind, key) {
    const cap = limitedCapOf(kind, key);
    if (!cap) return Infinity;
    let used;
    if (cap.mode === 'holding') {
      // 保有上限は全陣営合計（供与・同盟基地配備で枠を空けられない）
      used = countLimitedHoldings(st, null, kind, key);
    } else if (kind === 'ship') {
      // 唯一艦・少数級は全陣営合計（満州国が日本艦級を建造する経路等を塞ぐ）
      // 陣営間は合計、別名キー間は同一艦の重複計上のため最大値
      const ledgerSum = Object.keys(st.limitedUnitLedger || {})
        .reduce((a, s) => a + limitedKeysOf(kind, key)
          .reduce((m, k) => Math.max(m, finiteCount(st.limitedUnitLedger[s]?.[`${kind}:${k}`])), 0), 0);
      // 生涯台帳＋未納入キューを合算する（台帳11・キュー1で13隻目を
      // 開始できないように。保有分は台帳に含まれるため二重計上しない）
      const queuedShips = cap.mode === 'lifetime'
        ? (st.buildQueue || []).filter((q) => q && q.kind !== 'merchantCargo'
          && q.kind !== 'merchantTanker' && limitedKeysOf(kind, key).includes(q.classKey)).length
        : 0;
      used = Math.max(ensureLimitedLedger(st, side, kind, key), ledgerSum,
        countLimitedHoldings(st, null, kind, key),
        cap.mode === 'lifetime' ? ledgerSum + queuedShips : 0);
    } else {
      const queuedItems = cap.mode === 'lifetime'
        ? (st.factoryQueue || []).filter((q) => q && q.kind === kind
          && limitedKeysOf(kind, key).includes(q.itemKey))
          .reduce((a, q) => a + finiteCount(q.lotSize), 0)
        : 0;
      used = Math.max(ensureLimitedLedger(st, side, kind, key),
        countLimitedHoldings(st, side, kind, key),
        cap.mode === 'lifetime'
          ? ensureLimitedLedger(st, side, kind, key) + queuedItems : 0);
    }
    return Math.max(0, cap.total - used);
  }
  function commitLimitedCap(st, side, kind, key, count) {
    const cap = limitedCapOf(kind, key);
    if (!cap || cap.mode !== 'lifetime' || !(count > 0)) return;
    ensureLimitedLedger(st, side, kind, key);
    st.limitedUnitLedger[side][`${kind}:${key}`] += Math.floor(count);
  }

  const AIRCRAFT_BUILD_CATALOG = buildEquipmentCatalog(global.SolomonAircraft?.AIRCRAFT_TYPES, true);
  const GROUND_BUILD_CATALOG = buildEquipmentCatalog(global.SolomonGround?.GROUND_WEAPON_TYPES, false);

  // === 陳腐化・生産終了年・後継置換（2026-12-21） ===
  // minYear=生産・建造を開始できる年（1935年は「1935年以前から作れる」への
  // クランプで設計年ではない）。maxYear=新規発注・起工できる最後の年。
  // 発注済みジョブは終了年をまたいでも完成し、既存在庫・配備・修理・改装は
  // 終了後も使える。導出はここ一箇所で、セーブ形式v3は不変。
  // 根拠と残課題は docs/production-obsolescence-2026-12-21.md。
  const PRODUCTION_SPAN_YEARS = {
    aircraft: { fighter: 6, diveBomber: 6, torpedoBomber: 6, levelBomber: 7, recon: 8 },
    ground: { armor: 7, antiAir: 9, landingCraft: 10, artillery: 12,
      coastalArtillery: 14, infantryWeapon: 14, logistics: 14, heavyMachinery: 14 },
    ship: { BB: 7, CV: 7, CVL: 7, CVE: 7, CA: 7, CL: 7, CS: 7, DD: 7, SS: 7,
      DE: 9, PB: 9, APD: 9, TP: 11, AO: 11, LSV: 11, AV: 9, AR: 9, AS: 9, AF: 9, AMC: 9 }
  };
  const SUCCESSOR_GRACE_YEARS = { aircraft: 1, ground: 2, ship: 2 };
  // 1935年クランプ型など、基本期間では遅すぎる旧式の終了年を明示する。
  // 長く生産された型（九五式軽戦車1943年まで等）は延ばす側もここに置く。
  const PRODUCTION_END_OVERRIDES = {
    aircraft: {
      a2n_90: 1937, type91_fighter: 1936, type92_fighter: 1937, d1a1_94: 1937,
      b2m_89: 1938, h4h_91: 1937, alf_94: 1938, e7k_95: 1940, type88_recon: 1937,
      type92_recon: 1938, ki3_93_light: 1938, ki2_93_twinlight: 1938, ki1_93_heavy: 1937,
      f4b_4: 1937, sbu_1: 1938, p2y_1: 1938, p26: 1938, singapore_3: 1938,
      uk_osprey: 1940, uk_vildebeest_3: 1940, uk_vincent: 1941, uk_hart_audax: 1941,
      in_wapiti: 1941, westland_wapiti: 1938, bristol_bulldog: 1937,
      i15: 1938, r5_recon: 1938, tb3: 1937, fokker_cv: 1938, curtiss_p6_hawk: 1937,
      fokker_t4: 1938, dornier_wal: 1937, potez_25: 1938, cams_37: 1938,
      vought_v93s: 1939, a5m_96: 1941, ki27_97: 1942, tbd_devastator: 1940,
      f2a_buffalo: 1942, uk_swordfish_2: 1944,
      // 同年開始の派生型を後継から外した結果、基本期間まで延びてしまう
      // 短命な初期型・後期型は明示で切る。
      zero_11: 1941, kate_11: 1940, d4y_2: 1945, ki45_kai_c: 1945,
      ki100_5: 1946, n1k2_shidenkai: 1946, ki84_1b: 1946,
      p40_b: 1941, p40_c: 1942
    },
    ground: {
      su_bt5: 1940, su_t26: 1941, type89_iro: 1939, type92_tankette: 1938,
      type94_tankette: 1940, type95_hago: 1943, type93_armored_car: 1939,
      // 九〇式野砲（通常型）は機動型の本格配備（1942年）後も移行期間を置いて1943年まで生産。
      type90_field_gun: 1943,
      // 無印M4は後継M4A3(75)W（1944年〜）へ寄せても生産終了は1945年のまま
      // （後継猶予で1946年まで延びるのを防ぐ。2027-01-01）。
      m4_sherman: 1945
    },
    ship: {
      minekaze_dd: 1937, wakatake_dd: 1937, momi_dd: 1937, kamikaze_dd: 1937,
      mutsuki_dd: 1937, fubuki_dd: 1939, hatsuharu_dd: 1939, shiratsuyu_dd: 1939,
      akatsuki_dd: 1939, asashio_dd: 1940, kagero_dd: 1942, yugumo_dd: 1945,
      kuma_cl: 1937, nagara_cl: 1937, sendai_cl: 1937, tenryu_cl: 1937,
      aoba_ca: 1937, furutaka_ca: 1937, aoba_early_ca: 1937, furutaka_early_ca: 1937, mogami_cl: 1937, mogami_ca: 1942,
      takao_ca: 1942, myoko_ca: 1942, tone_ca: 1941, nagato_bb: 1937, nagato_1935_bb: 1937,
      fuso_bb: 1941, ise_bb: 1941, kongo_bb: 1941, soryu_cv: 1938,
      kaidai_ss: 1938, ro_boat_ss: 1938, l_type_ss: 1938, junseisen1_ss: 1938,
      junseisen2_ss: 1938, kaichu3_ss: 1938, i121_ss: 1938, kaidai6_ss: 1940,
      jingei_as: 1938, shiretoko_ao: 1938,
      // 神川丸級は姉妹船4隻が特設水上機母艦化（国川丸は1942年改装）。
      av_kamikawa: 1942, chidori_tb: 1938,
      otori_tb: 1940, armored_cruiser: 1936, seta_gunboat: 1938,
      clemson_dd: 1937, wickes_dd: 1937, gamble_dm: 1938, omaha_cl: 1937, pensacola_ca: 1938,
      northampton_ca: 1938, s_boat_ss: 1938, wyoming_bb: 1938, arkansas_bb: 1938,
      newyork_bb: 1938, nevada_bb: 1938, pennsylvania_bb: 1938, newmexico_bb: 1938,
      tennessee_bb: 1938, colorado_bb: 1938, sacramento_gunboat: 1939,
      bird_minesweeper: 1939, uk_c_class_cl: 1938, uk_hawkins_ca: 1940,
      uk_emerald_cl: 1938, uk_county_kent_ca: 1940, uk_county_london_ca: 1940,
      uk_vw_dd: 1940, uk_insect_gunboat: 1940, uk_shoreham_sloop: 1941,
      uk_dragonfly_gunboat: 1941, uk_odin_ss: 1942, uk_parthian_ss: 1942,
      // 完成・戦域再派遣を表す固有艦の短い建造窓（生涯上限1隻と併用）。
      ryujo_cv: 1937, mamiya_af: 1937, taigei_as: 1937, lsv_shinshumaru: 1939,
      kamoi_ao: 1946, notoro_ao: 1946, uk_eagle_cv: 1941, ranger_cv: 1937,
      // 英主力艦の派遣窓（2026-12-25 判断2）: レパルスは1941年Z部隊、
      // ウォースパイトは1942〜43年東洋艦隊、QE／ヴァリアント型と
      // 大改装後レナウンは1944〜45年東洋艦隊の派遣として入手できる期間を切る。
      uk_repulse_bc: 1941, uk_warspite_bb: 1943,
      uk_queen_elizabeth_bb: 1945, uk_renown_bc: 1945,
      // ソ連潜水艦は後継（S級・K級等）が未収録だが、シチュカ級は1940年代
      // 半ばまで、レーニネツ級も1942年頃まで建造が続いたため延ばす。
      shchuka_ss: 1944, leninets_ss: 1942,
      wichita_ca: 1939, de_ruyter: 1938, karel_doorman_qh1: 1948,
      // 河川艦艇: 1935年在籍艦は短い建造窓（完成・配備の表現）、後年型は史実の建造期間
      ataka_gunboat: 1937, uji_gunboat: 1941, fushimi_gunboat: 1941,
      luzon_gunboat: 1938, panay_gunboat: 1938, guam_gunboat: 1938,
      uk_falcon_gunboat: 1938, doudart_gunboat: 1937, shkval_monitor: 1938, argus_gunboat: 1938, bka1124_gunboat: 1946,
      // 特設砲艦・特設駆潜艇（2026-12-23分割）: 徴用改装は終戦まで継続。
      // 後継（海防艦・第十三号型）解禁で自動的に切れないよう明示する。
      aux_gunboat: 1945, aux_subchaser: 1945,
      bearn_cv: 1947, dixmude_cve: 1949, arromanches_cv: 1950
    }
  };
  // 1935年時点で戦域に実在する固有艦は新規建造しない（総数上限1隻とは別に
  // 一覧へ出さない）。一方、龍驤・イーグル・レンジャー・ベアルンのように
  // 「建造＝完成・戦域再派遣」を表す艦は、生涯上限1隻のまま短い建造窓
  // （下の終了年上書き）でのみ入手できる。信濃・大鳳・島風等の試作・
  // 少数建造は従来どおり上限内で建造できる。
  const NO_NEW_BUILD_SHIPS = new Set([
    'hosho_cv', 'yubari_cl', 'uk_hermes_cv', 'langley_cvl', 'soerabaia',
    'pelikaan', 'francis_garnier_gunboat', 'au_albatross_av',
    // ワイオミング級（2026-12-25 判断4）: 1931年練習艦化のため建造不可。
    // 訓練艦としてカタログ・図鑑に残り、既存艦・旧セーブの艦はそのまま
    // 残る（初期編成には入っていない）。建造中ジョブは完成まで許可する。
    'wyoming_bb'
  ]);
  // 改装でのみ到達する変換先艦級（2026-12-23 改装経路第1段階）。
  // 新造は改装前の姿からとし、変換先の新規起工は止める。旧セーブで
  // 建造中のジョブは完成まで許可する（起工判定だけを止め、竣工処理は
  // 触らない）。図鑑・起工不可理由では固有艦と区別して表示する。
  const REFIT_ONLY_SHIPS = new Set([
    'ise_hybrid_bb', 'kitakami_torpedo_cl',
    'kongo_bb', 'ise_bb', 'fuso_bb', 'myoko_ca', 'takao_ca', 'mogami_ca',
    // 第2段階（2026-12-23）: 長門型②③・金剛型③・青葉型②・古鷹型②・多摩木曾型
    'nagato_bb', 'nagato_1944_bb', 'kongo_1944_bb', 'aoba_ca', 'furutaka_ca', 'tama_aa_cl',
    // 2026-12-24全体チェック: 千歳型軽空母・最上型航空巡・摩耶型防空重巡・五十鈴型防空軽巡
    'chitose_cvl', 'mogami_aviation_ca', 'maya_aa_ca', 'isuzu_aa_cl'
  ]);
  // 開発前提の系譜が無い代表的な後継（表示と終了年の前倒しに使う）。
  const SUCCESSOR_OVERRIDES = {
    aircraft: {
      a2n_90: 'a5m_96', a5m_96: 'zero_11', type91_fighter: 'ki10_95',
      type92_fighter: 'ki10_95', d1a1_94: 'd3a_96', b2m_89: 'kate_11',
      alf_94: 'e7k_95', h4h_91: 'mavis_97', f4b_4: 'f3f', sbu_1: 'sb2u',
      p2y_1: 'pby_5', i15: 'i16',
      // P-36の後継は短命なP-40Bではなく量産型P-40Eへ（P-40Bは1941年で
      // 生産終了し、後継が前任より先に終わる表示になっていた。2027-01-01）。
      p36: 'p40_e', i16: 'su_yak1', tb3: 'su_il4'
    },
    ground: {
      type89_iro: 'type97_chiha', type92_tankette: 'type94_tankette',
      type94_tankette: 'type97_teke',
      // 九五式野砲は軽量化した並行型で、九〇式の後継は機動型。
      type90_field_gun: 'type90_motorized_field_gun',
      // 無印M4の後継はカリオペ（派生型）ではなく後期主力のM4A3(75)W。
      // BT-5/T-26の後継はT-34/76（2027-01-01追加）。
      m4_sherman: 'm4a3_75w', su_bt5: 'su_t34_76', su_t26: 'su_t34_76'
    },
    ship: {
      minekaze_dd: 'fubuki_dd', wakatake_dd: 'fubuki_dd', momi_dd: 'fubuki_dd',
      kamikaze_dd: 'fubuki_dd', mutsuki_dd: 'fubuki_dd', fubuki_dd: 'asashio_dd',
      hatsuharu_dd: 'kagero_dd', shiratsuyu_dd: 'kagero_dd', akatsuki_dd: 'kagero_dd',
      asashio_dd: 'kagero_dd', kagero_dd: 'yugumo_dd',
      // 最上型軽巡の重巡化は改装であって後継建造ではないため後継にしない
      // （建造終了1937年は終了年上書きで維持。2026-12-23監査）。
      // 開発系譜だと改装型（伊勢型航空戦艦）が後継に拾われてしまうため明示する。
      kongo_bb: 'yamato_bb',
      // 神州丸は単艦の陸軍特殊船で、開発系譜の一等輸送艦（1944年〜）を
      // 後継と表示すると建造終了1939年との間に空白が生じる。後継なしを明示する。
      lsv_shinshumaru: null
    }
  };
  function annotateProductionWindow(catalog, kind, specs, keyField) {
    const categoryOf = (entry) => kind === 'ship' ? entry.role : (specs?.[entry[keyField]]?.category || entry.category);
    // 開発前提の系譜: 後継の dev 前提が前任の開発ノード（reqTech）を指す。
    const keyByReqTech = {};
    Object.entries(specs || {}).forEach(([key, spec]) => {
      if (spec?.build?.reqTech && !keyByReqTech[spec.build.reqTech]) keyByReqTech[spec.build.reqTech] = key;
    });
    const successorsByKey = {};
    Object.entries(specs || {}).forEach(([key, spec]) => {
      const prereq = spec?.build?.dev?.[5];
      const predecessor = prereq ? keyByReqTech[prereq] : null;
      if (predecessor && predecessor !== key) {
        (successorsByKey[predecessor] = successorsByKey[predecessor] || []).push(key);
      }
    });
    const entryOf = (key, owner) => catalog.find((c) => c[keyField] === key && c.owner === owner) || null;
    catalog.forEach((entry) => {
      const key = entry[keyField], spec = specs?.[key];
      const span = PRODUCTION_SPAN_YEARS[kind]?.[categoryOf(entry)] || 8;
      let maxYear = entry.minYear + span - 1;
      // 後継: 明示指定を優先し、次に開発系譜（同陣営・同種別・開始年が前任より後）。
      // 開始年が同じ型は派生型・並行型（P-47Dに対するP-47C、M4に対するM4A1、
      // ジープに対するダッジWC等）であり後継ではない。同年開始を後継にすると
      // 主力型の生産が開始翌年に切れてしまうため、系譜導出では除外する
      // （1935年クランプ型の明示後継＝若竹型→吹雪型等は明示指定で残す）。
      const successorOverride = SUCCESSOR_OVERRIDES[kind];
      const hasSuccessorOverride = Boolean(successorOverride)
        && Object.prototype.hasOwnProperty.call(successorOverride, key);
      let successorKey = spec?.build?.successorKey
        || (hasSuccessorOverride ? successorOverride[key] : null);
      if (!successorKey && !hasSuccessorOverride) {
        const candidates = (successorsByKey[key] || [])
          .map((candidateKey) => entryOf(candidateKey, entry.owner))
          .filter((candidate) => candidate && categoryOf(candidate) === categoryOf(entry)
            && candidate.minYear > entry.minYear)
          .sort((a, b) => a.minYear - b.minYear || String(a[keyField]).localeCompare(String(b[keyField])));
        successorKey = candidates[0]?.[keyField] || null;
      }
      const successorEntry = successorKey ? entryOf(successorKey, entry.owner) : null;
      if (successorEntry && successorEntry.minYear >= entry.minYear) {
        maxYear = Math.min(maxYear, successorEntry.minYear + (SUCCESSOR_GRACE_YEARS[kind] || 1));
      } else if (successorKey && !successorEntry) {
        successorKey = null; // その陣営では生産できない後継は表示しない
      }
      const override = Number.isFinite(spec?.build?.maxYear) ? spec.build.maxYear
        : PRODUCTION_END_OVERRIDES[kind]?.[key];
      // 明示上書きは終了年そのもの（九五式軽戦車のように延ばす場合も含む）。
      if (Number.isFinite(override)) maxYear = override;
      // 調達期間つき国内組立は調達終了年でも切る（ホーク系など）。
      // 同じ機体を他陣営が使うエントリ（タイのホーク等）には適用しない。
      const procurementUntil = entry.procurement?.mode === 'domestic'
        && (!entry.procurement.owner || entry.procurement.owner === entry.owner)
        ? entry.procurement.until?.[0] : null;
      if (Number.isFinite(procurementUntil)) maxYear = Math.min(maxYear, procurementUntil);
      if (kind === 'ship' && NO_NEW_BUILD_SHIPS.has(key)) {
        entry.noNewBuild = true;
        maxYear = entry.minYear - 1;
      }
      if (kind === 'ship' && REFIT_ONLY_SHIPS.has(key)) {
        entry.noNewBuild = true;
        entry.refitOnly = true;
        maxYear = entry.minYear - 1;
      }
      entry.maxYear = Math.max(entry.minYear - (entry.noNewBuild ? 1 : 0), maxYear);
      entry.successorKey = successorKey;
    });
    return catalog;
  }
  annotateProductionWindow(SHIP_BUILD_CATALOG, 'ship', global.SolomonShips?.SHIP_CLASSES, 'classKey');
  annotateProductionWindow(AIRCRAFT_BUILD_CATALOG, 'aircraft', global.SolomonAircraft?.AIRCRAFT_TYPES, 'airKey');
  annotateProductionWindow(GROUND_BUILD_CATALOG, 'ground', global.SolomonGround?.GROUND_WEAPON_TYPES, 'weaponKey');
  const isProductionOpen = (entry, eraYear) => Boolean(entry)
    && (eraYear || 1935) >= (entry.minYear || 1935)
    && (!Number.isFinite(entry.maxYear) || (eraYear || 1935) <= entry.maxYear);
  function getProductionWindow(kind, key, owner = null) {
    const catalog = kind === 'ship' ? SHIP_BUILD_CATALOG
      : kind === 'aircraft' ? AIRCRAFT_BUILD_CATALOG : GROUND_BUILD_CATALOG;
    const keyField = kind === 'ship' ? 'classKey' : kind === 'aircraft' ? 'airKey' : 'weaponKey';
    return catalog.find((c) => c[keyField] === key && (!owner || c.owner === owner)) || null;
  }

  function createInitialStockpile(side = 'JP', eraYear = 1935) {
    if (side !== 'JP') return { aircraft: {}, weapons: {} };
    return eraYear <= 1936
      ? { aircraft: { a2n_90: 24, d1a1_94: 18, b2m_89: 18, alf_94: 8, type91_fighter: 18, type88_recon: 12, ki3_93_light: 9, ...(eraYear >= 1936 ? { g2h_95: 9 } : {}) }, weapons: { type92_hmg: 24, type91_10cm: 12, type89_iro: 12, type94_truck: 12, bulldozer: 4 } }
      : { aircraft: { zero_21: 24, val_11: 18, kate_12: 18, betty_11: 12, jake_0: 8 }, weapons: { type92_hmg: 30, type96_25mm: 20, type97_chiha: 12, daihatsu_lc: 16, bulldozer: 6 } };
  }

  function isCatalogEntryUnlocked(entry, factions, eraYear, builderSide = null) {
    if (!entry || (eraYear || 1935) < entry.minYear) return false;
    const treeApi = global.SolomonTechTree;
    if (!treeApi) return true;
    const checkSide = builderSide || entry.owner, fState = factions?.[checkSide] || null;
    // 解禁判定は SolomonTechTree.isItemUnlocked に一本化（reqTech と unlock* の合成）。
    if (entry.classKey) return treeApi.isItemUnlocked(fState, checkSide, 'ship', entry.classKey, eraYear);
    if (entry.airKey) return treeApi.isItemUnlocked(fState, checkSide, 'air', entry.airKey, eraYear);
    if (entry.weaponKey) return treeApi.isItemUnlocked(fState, checkSide, 'ground', entry.weaponKey, eraYear);
    return true;
  }

  // 満州国軍への日本艦級共有は河川砲艦・特設砲艦・輸送船級のみ（2026-12-26監査で明示化。
  // 外洋艦隊としての満州国海軍は史実にないため、主力艦級の共有は打ち切る）。
  // role 'PB' には水雷艇・魚雷艇・掃海艇・駆潜艇・哨戒艇・特攻艇も混ざるため、
  // PB一括では共有せず、河川砲艦（riverine）と特設砲艦（aux_gunboat）だけを認める。
  // カタログ表示・起工実行API（strategic-economy／historical-systems）で同じ判定を使う。
  const manSharedShipClass = (c) => {
    const classKey = typeof c === 'string' ? c : c?.classKey;
    const sc = global.SolomonShips?.SHIP_CLASSES?.[classKey];
    return Boolean(sc && sc.owner === 'JP'
      && (sc.riverine || classKey === 'aux_gunboat' || sc.role === 'TP'));
  };
  const getAvailableBuildCatalog = (st, owner = 'JP') => SHIP_BUILD_CATALOG.filter((c) => (c.owner === owner || (c.owner === 'JP' && owner === 'MAN' && manSharedShipClass(c))) && isProductionOpen(c, st?.eraYear || 1935) && isCatalogEntryUnlocked(c, st?.factions, st?.eraYear || 1935, owner) && (!st || !limitedCapOf('ship', c.classKey) || limitedCapRoom(st, owner, 'ship', c.classKey) > 0));
  // 調達区分の国内生産枠: 組立（ホーク系）・国内コピー（ボフォース山砲）は until/domesticFrom と
  // 総数上限（deliveredByKey）で絞る。AIが太原等でホークを無制限量産しないための歯止め。
  const procurementProductionOpen = (entry, st) => {
    const pr = entry.procurement;
    if (!pr || (pr.mode !== 'domestic' && !pr.domesticCopy)) return true;
    const y = st?.eraYear || 1935, m = st?.eraMonth || 1;
    const before = (ym) => ym && (y < ym[0] || (y === ym[0] && m < ym[1]));
    const after = (ym) => ym && (y > ym[0] || (y === ym[0] && m > ym[1]));
    if (pr.domesticCopy) {
      if (before(pr.domesticFrom)) return false;
      const done = (st?.chinaProcurement?.deliveredByKey?.[`${entry.weaponKey || entry.airKey}_domestic`] || 0) + (st?.chinaProcurement?.reservedByKey?.[`${entry.weaponKey || entry.airKey}_domestic`] || 0);
      return !pr.domesticCap || done < pr.domesticCap;
    }
    if (after(pr.until)) return false;
    if (pr.totalCap) {
      const done = (st?.chinaProcurement?.deliveredByKey?.[entry.weaponKey || entry.airKey] || 0) + (st?.chinaProcurement?.reservedByKey?.[entry.weaponKey || entry.airKey] || 0);
      if (done >= pr.totalCap) return false;
    }
    return true;
  };
  const getAvailableAircraftCatalog = (st, owner = 'JP') => AIRCRAFT_BUILD_CATALOG.filter((c) => c.owner === owner && isProductionOpen(c, st?.eraYear || 1935) && isCatalogEntryUnlocked(c, st?.factions, st?.eraYear || 1935, owner) && procurementProductionOpen(c, st) && (!st || !limitedCapOf('aircraft', c.airKey) || limitedCapRoom(st, owner, 'aircraft', c.airKey) > 0));
  const getAvailableGroundCatalog = (st, owner = 'JP') => GROUND_BUILD_CATALOG.filter((c) => c.owner === owner && isProductionOpen(c, st?.eraYear || 1935) && isCatalogEntryUnlocked(c, st?.factions, st?.eraYear || 1935, owner) && procurementProductionOpen(c, st) && (!st || !limitedCapOf('ground', c.weaponKey) || limitedCapRoom(st, owner, 'ground', c.weaponKey) > 0));

  const STRATEGIC_TIMELINE_EVENTS = [
    ['ev_1935_4th_fleet', 1935, 9, 15, '第四艦隊事件（三陸沖猛台風遭遇）', '演習中の第四艦隊が中心気圧918hPaの猛台風に遭遇し、吹雪型駆逐艦・最上型等に船体損傷が発生。艦体強度・復原性改善の貴重な戦訓を獲得。'],
    ['ev_1936_london', 1936, 1, 10, '第二次ロンドン海軍軍縮条約脱退・無条約時代突入', '主要海軍国の建艦制限が撤廃され、大型空母・新鋭戦艦・重雷装駆逐艦の建艦競争と近代化大改装が本格化。'],
    ['ev_1937_marco_polo', 1937, 7, 20, '盧溝橋事件・日中全面戦争勃発', '日本軍と中華民国・中共軍の全面衝突が開始。中国沿岸封鎖・渡洋爆撃に加え、香港・広州ルート経由での援蒋物資流入が開始される。'],
    ['ev_1939_nomonhan', 1939, 5, 18, 'ノモンハン事件（満蒙国境紛争）', 'ソ連機械化部隊との激しい砲兵・機甲・航空戦から、対戦車火力・重砲支援および地上航空協同の戦訓を獲得。'],
    ['ev_1939_ww2_eu', 1939, 9, 10, '第二次世界大戦（欧州戦線）勃発', '独英仏が交戦状態に突入。英東洋艦隊・豪州軍の戦時動員とUボート通商破壊が開始。'],
    ['ev_1940_tripartite', 1940, 9, 12, '日独伊三国同盟締結・北部仏印進駐', '日独伊の枢軸陣営が連携を強化。北部仏印への進駐により仏印ルート経由の援蒋物資輸送が遮断される。'],
    ['ev_1941_pacific_war', 1941, 12, 25, '太平洋戦争開戦（真珠湾・マレー沖・比島進攻）', '日本軍と米・英・蘭・豪連合軍が全面開戦。南方の油田・ボーキサイト・鉄鉱石資源を巡る大海戦時代へ突入。'],
    ['ev_1942_solomons', 1942, 8, 20, 'ソロモン諸島攻防戦（ガダルカナル・第二次ソロモン海戦）', '南東太平洋の制空権を巡り日米機動部隊と水雷戦隊が激突する消耗戦が展開。'],
    ['ev_1943_italy_armistice', 1943, 9, 15, 'イタリア休戦・連合軍の反攻本格化', '欧州戦線の転換に伴い、太平洋戦線でも米軍の新鋭空母機動部隊・VT信管・協同攻撃群潜水艦作戦が猛威を振るう。'],
    ['ev_1944_marianas_leyte', 1944, 6, 20, '絶対国防圏攻防戦（マリアナ・レイテ沖海戦）', '日米最後の主力艦隊決戦。伊400型潜特型や新鋭防空火器が投入される総力戦段階。'],
    ['ev_1945_soviet_entry', 1945, 8, 18, 'ソ連対日参戦（満州進攻）', '日ソ中立条約を破棄したソ連が満州・朝鮮・南樺太へ進攻。北方戦線が開かれ、関東軍は崩壊の危機に直面する。'],
    ['ev_1945_endgame', 1945, 5, 15, 'ドイツ降伏・本土決戦および終戦工作段階', '欧州戦線終結により連合軍の全戦力が太平洋へ集中。1948年までの最終戦略判定フェーズへ移行。']
  ].map(([id, year, month, doctrinePoints, title, desc]) => ({
    id, year, month, doctrinePoints, title, desc,
    // 公知／内部区分（真値漏れ是正第3段階2027-01-01）: 第四艦隊事件の
    // 損傷詳細は日本内部情報、それ以外は公知の外交・戦局イベント。
    scope: id === 'ev_1935_4th_fleet' ? 'internal' : 'public',
    owner: id === 'ev_1935_4th_fleet' ? 'JP' : null
  }));

  const buildInitialResourceCaps = (ind) => ({
    oilField: (ind.oilField || 0) > 0 ? Math.max(2, ind.oilField * 2) : 0,
    ironMine: (ind.ironMine || 0) > 0 ? Math.max(2, ind.ironMine * 2) : 0,
    coalMine: (ind.coalMine || 0) > 0 ? Math.max(2, ind.coalMine * 2) : 0,
    bauxiteMine: (ind.bauxiteMine || 0) > 0 ? Math.max(2, ind.bauxiteMine * 2) : 0
  });

  // 拠点基礎産出の定数（2026-12-19 tier3生産ゼロ化）:
  // tier3（小拠点・前進基地）は工業系の固有産出を持たず、施設工事で初めて生産が始まる。
  // 糧食・真水だけは人口に応じた少量（後背地の自給）を残す。tier1/2は従来どおりだが、
  // セメントの最低基礎産出15/Tは廃止し、係数どおりの産出にする（拠点追加で総量が膨らまない）。
  const BASE_PRODUCTION_BALANCE = {
    tier3FoodWaterBase: 8,        // 人口0の大陸・大島拠点で守備隊規模を賄える下限
    tier3FoodWaterPer10k: 1,      // 人口1万人あたり（都市消費0.15/万人に対し後背地集約として十分）
    tier3AtollFoodBase: 3,        // 環礁・水源なし小島嶼の糧食自給（漁撈・椰子程度）
    tier3NoWaterProd: 2,          // 水源なし拠点の真水（雨水貯留程度。要給水）
    cementInnateRate: 0.02,       // tier1/2のセメント固有産出 = 係数pc × この率（最低保証なし。判断3: 0.12→0.02で日本の合計を1,174→800級へ）
    cementInnatePopBase: 5,       // 固有セメントの人口連動上限 = この値 + 人口(万人)（前進地が大都市を上回らない）
    urbanTier3PopThreshold: 20,   // 都市型tier3（人口20万人以上）は地方建材を少量産出
    urbanTier3CementCap: 6,       // 地方建材の上限（セメント工場1Lv=40/Tの1/6以下。判断3）
    urbanTier3CementPer10k: 1 / 6 // 都市型tier3の地方建材 = 人口(万人) × この率（上限6。判断3）
  };
  // 一次産出係数の正本（初期生成・再計算・損傷按分で共用。2026-12-19監査で3重複写を解消）
  const PRIMARY_PRODUCTION_RATES = {
    crudeOil:     { facilityKey: 'oilField',     perLv: 130 },
    heavyOil:     { facilityKey: 'oilField',     perLv: 9, minLv: 4 },
    ironOre:      { facilityKey: 'ironMine',     perLv: 120 },
    coal:         { facilityKey: 'coalMine',     perLv: 80 },
    bauxite:      { facilityKey: 'bauxiteMine',  perLv: 105 },
    scrapIron:    { perFacilityLv: { civilianFactory: 4, militaryFactory: 3, steelWorks: 2 } },
    machineTools: { perFacilityLv: { civilianFactory: 2, militaryFactory: 1 } }
  };
  function primaryProductionOf(ind) {
    const out = {};
    Object.entries(PRIMARY_PRODUCTION_RATES).forEach(([key, rate]) => {
      if (rate.perFacilityLv) {
        out[key] = Object.entries(rate.perFacilityLv).reduce((a, [fk, w]) => a + (ind?.[fk] || 0) * w, 0);
      } else {
        const lv = ind?.[rate.facilityKey] || 0;
        out[key] = (!rate.minLv || lv >= rate.minLv) ? lv * rate.perLv : 0;
      }
    });
    return out;
  }
  // 備蓄上限式の正本（初期生成・再計算・logisticsフォールバックで共用）
  function buildMaxStockOf(ind, portLv, airLv, isDockyard) {
    const p = Math.max(1, portLv || 1), a = Math.max(0, airLv || 0), i = ind || {};
    return {
      crudeOil: p * 1200 + (i.oilField || 0) * 1500 + (i.refinery || 0) * 1200,
      heavyOil: p * 1100 + a * 250 + (i.refinery || 0) * 900,
      diesel:   p * 750 + a * 180 + (i.refinery || 0) * 600,
      avgas:    p * 650 + a * 450 + (i.refinery || 0) * 600,
      ironOre:  p * 1100 + (i.ironMine || 0) * 1500 + (i.steelWorks || 0) * 1200,
      iron:     p * 950 + (isDockyard ? 1200 : 0) + (i.steelWorks || 0) * 1000 + (i.militaryFactory || 0) * 500,
      bauxite:  p * 950 + (i.bauxiteMine || 0) * 1400 + (i.aluminumSmelter || 0) * 1100,
      aluminum: p * 750 + (i.aluminumSmelter || 0) * 900 + (i.militaryFactory || 0) * 450,
      cement:   p * 850 + (i.cementPlant || 0) * 900,
      coal:     p * 1000 + (i.coalMine || 0) * 1600 + (i.steelWorks || 0) * 800,
      scrapIron: p * 800 + (i.steelWorks || 0) * 900 + (i.militaryFactory || 0) * 200,
      machineTools: p * 500 + (i.militaryFactory || 0) * 600 + (i.civilianFactory || 0) * 300 + (isDockyard ? 600 : 0),
      ammo:     p * 1100 + a * 450 + (i.ammoFactory || 0) * 900,
      food:     p * 1000 + a * 350,
      water:    p * 900 + a * 300,
      fuel:     p * 1800 + a * 600
    };
  }
  function buildBaseResourcesAndIndustry(rawIndustry, [pf, pa, pfo, pw, pc], portLv, airLv, isDockyard, tier = 2, population = 0, opts = {}) {
    const ind = {
      oilField: 0, refinery: 0, syntheticFuel: 0, ironMine: 0, coalMine: 0, steelWorks: 0, bauxiteMine: 0,
      aluminumSmelter: 0, ammoFactory: 0, cementPlant: 0, militaryFactory: 0, civilianFactory: 0, ...(rawIndustry || {})
    };
    const hasHeavyInd = (ind.steelWorks + ind.refinery + ind.militaryFactory + ind.aluminumSmelter + ind.ammoFactory) > 0 || ind.civilianFactory >= 2;
    const isTier3 = (tier || 2) >= 3;
    // tier3は原則ゼロ。ただし人口20万人以上の都市型でセメント工場が無い場合は
    // 煉瓦・石灰・木材等の地方建材を少量だけ認める（工場立地の代替ではない）。
    // tier1/2も人口連動上限を掛け、人口0の前進地が大都市を上回る逆転を防ぐ。
    const innateCementProd = isTier3
      ? ((population || 0) >= BASE_PRODUCTION_BALANCE.urbanTier3PopThreshold && !(ind.cementPlant > 0)
        ? Math.min(BASE_PRODUCTION_BALANCE.urbanTier3CementCap, Math.round((population || 0) * BASE_PRODUCTION_BALANCE.urbanTier3CementPer10k)) : 0)
      : Math.min(Math.round(pc * BASE_PRODUCTION_BALANCE.cementInnateRate),
          BASE_PRODUCTION_BALANCE.cementInnatePopBase + Math.round(population || 0));

    const stock = {
      crudeOil: ind.oilField > 0 ? ind.oilField * 900 : (ind.refinery > 0 ? ind.refinery * 650 : 0),
      heavyOil: Math.round(pf * (portLv > 0 ? 7 : 1.5)),
      diesel: Math.round(pf * (portLv > 0 ? 3.5 : 2)),
      avgas: Math.round(pf * (airLv > 0 ? 3.0 : 1.2)),
      ironOre: ind.ironMine > 0 ? ind.ironMine * 850 : (ind.steelWorks > 0 ? ind.steelWorks * 600 : 0),
      iron: ind.steelWorks > 0 ? ind.steelWorks * 520 : (isDockyard || hasHeavyInd ? 420 : ((tier || 2) <= 2 ? 200 : 120)), // tier2以下は施設着工（鉄鋼140）に届く初期在庫
      bauxite: ind.bauxiteMine > 0 ? ind.bauxiteMine * 700 : (ind.aluminumSmelter > 0 ? ind.aluminumSmelter * 480 : 0),
      aluminum: ind.aluminumSmelter > 0 ? ind.aluminumSmelter * 360 : (hasHeavyInd ? 180 : 40),
      cement: pc * 10 + ind.cementPlant * 350,
      coal: ind.coalMine > 0 ? ind.coalMine * 1000 : (ind.steelWorks > 0 ? ind.steelWorks * 500 : 200),
      scrapIron: ind.steelWorks * 400 + ind.militaryFactory * 60 + (isDockyard ? 150 : 30),
      machineTools: ind.militaryFactory * 120 + ind.civilianFactory * 50 + (isDockyard ? 150 : 20),
      ammo: pa * 12 + ind.ammoFactory * 400,
      food: pfo * 12,
      water: pw * 12
    };
    stock.fuel = stock.heavyOil + stock.diesel + stock.avgas;

    const baseProd = {
      ...primaryProductionOf(ind), diesel: 0, avgas: 0, iron: 0, aluminum: 0,
      cement: innateCementProd + ind.cementPlant * (REFINING_RECIPES.cementPlant.outputsPerLv.cement || 0),
      ammo: 0,
      food: isTier3 ? Math.min(pfo, (opts.noWater ? BASE_PRODUCTION_BALANCE.tier3AtollFoodBase : BASE_PRODUCTION_BALANCE.tier3FoodWaterBase) + Math.round((population || 0) * BASE_PRODUCTION_BALANCE.tier3FoodWaterPer10k)) : pfo,
      // 水源なし（環礁等）は雨水貯留程度のみ。真水は給水輸送に依存する
      water: isTier3 ? Math.min(pw, opts.noWater ? BASE_PRODUCTION_BALANCE.tier3NoWaterProd
        : BASE_PRODUCTION_BALANCE.tier3FoodWaterBase + Math.round((population || 0) * BASE_PRODUCTION_BALANCE.tier3FoodWaterPer10k)) : pw,
      fuel: 0 // 燃料の固有産出は全tierで持たない（実産出は精油所・人造石油・油田のみ）
    };

    const maxStock = buildMaxStockOf(ind, portLv, airLv, isDockyard);

    return { industry: ind, resourceCaps: buildInitialResourceCaps(ind), innateCementProd, stock, baseProd, maxStock };
  }

  // 都市人口（万人）。糧食・真水の都市消費に使う概数
  const POPULATION_1935 = {
    tokyo: 660, osaka: 320, nagoya: 110, yokosuka: 20, kure: 20, kitakyushu: 60, sasebo: 18,
    sapporo: 20, sendai: 20, hiroshima: 30, kagoshima: 12, niigata: 15, muroran: 10, naha: 7, ube: 10, maizuru: 8, kamaishi: 5, ominato: 3, chichijima: 0,
    busan: 20, keijo: 45, pyongyang: 18, dalian: 34, takao_tw: 10, taipei: 35, konan: 5, seishin: 8, miyako: 6, ishigaki: 3, mokpo: 6,
    mukden: 50, hsinking: 21, harbin: 45, anzan: 15, fushun: 15, botanko: 10, tsitsihar: 11, vladivostok: 19, khabarovsk: 17, chita: 9, petropavlovsk: 3,
    beiping: 150, tianjin: 135, tangshan: 11, lianyungang: 2, jiujiang: 7, xiamen: 15, jinzhou: 12, chengde: 5, shanhaiguan: 10, zhangjiakou: 12, baotou: 4, kaifeng: 25, taiyuan: 25, qingdao: 40, shanghai: 350, hangzhou: 50, nanjing: 100, xuzhou: 30, nanchang: 30, yanan: 5,
    wuhan: 120, changsha: 35, chongqing: 50, xian: 25, hanzhong: 5, lanzhou: 13, yumen: 1, fuzhou: 30, guangzhou: 115, haikou: 4, sanya: 1, kunming: 15, nanning: 12, jinan: 45, shijiazhuang: 15, zhengzhou: 25, luoyang: 15, datong: 10, chengdu: 45, guiyang: 12, guilin: 15, liuzhou: 15, shantou: 20,
    hanoi: 14, haiphong: 7, saigon: 25, cam_ranh: 0, bangkok: 63, singapore: 55, rangoon: 40, calcutta: 139, chittagong: 6, dimapur: 0, bombay: 120, colombo: 30, delhi: 45, madras: 65, karachi: 26, lahore: 43, ahmedabad: 38, nagpur: 20, hyderabad: 47, bangalore: 31, trincomalee: 1, dibrugarh: 2, imphal: 5, hong_kong: 85, lashio: 1,
    manila: 52, davao: 10, batavia: 9, bintan: 2, soerabaja: 33, balikpapan: 5, brisbane: 30, darwin: 0, port_moresby: 0,
    jakarta: 44, bandung: 17, medan: 8, sabang: 1, tarakan: 1, banjarmasin: 4, makassar: 9, menado: 4, kupang: 2, ambon: 1, sorong: 0, ternate: 2,
    kuala_lumpur: 11, ipoh: 5, penang: 13, alor_setar: 2, kuching: 4, miri: 1, sandakan: 2,
    mandalay: 15, myitkyina: 2, toungoo: 3, moulmein: 6,
    vientiane: 2, luang_prabang: 2, da_nang: 2, qui_nhon: 2, chiang_mai: 5, khorat: 6, hat_yai: 1, kanchanaburi: 3,
    baguio: 3, legazpi: 4, cebu: 12, iloilo: 10, zamboanga: 4, jolo: 1, puerto_princesa: 1,
    hefei: 7, xiangyang: 10, yichang: 10, hengyang: 15, shaoguan: 6, ganzhou: 10, wenzhou: 15, baoji: 6, yinchuan: 5, urumqi: 8, dali: 5, baoshan: 3, zhanjiang: 12,
    jilin: 20, jiamusi: 4, yanji: 6, tonghua: 8, chifeng: 8, hailar: 3, andong: 15, yingkou: 15,
    ussuriysk: 6, blagoveshchensk: 6, svobodny: 4, ulan_ude: 8, irkutsk: 20, krasnoyarsk: 16, novosibirsk: 32, omsk: 25, kemerovo: 11, magadan: 2, yakutsk: 4, anadyr: 0, nome: 0, komsomolsk: 2, nikolaevsk: 0, okha: 1, toyohara: 6,
    pearl_harbor: 13, seattle: 25, san_francisco: 45, san_diego: 15, saipan: 2,
    tinian: 1, rota: 0, yap: 0, ulithi: 0, ponape: 0, kusaie: 0, eniwetok: 0, jaluit: 0, wotje: 0, maloelap: 0, mili: 0,
    bougainville: 0, tulagi: 0, new_georgia: 0, admiralty: 0, kavieng: 0, santa_cruz: 0,
    tarawa: 0, makin: 0, funafuti: 0, suva: 2, apia: 0, tongatapu: 0, noumea: 1,
    lae: 0, wewak: 0, hollandia: 0, madang: 0, milne_bay: 0, buna: 0,
    guam: 2, johnston: 0, palmyra: 0, canton: 0,
    townsville: 3, sydney: 124, perth: 21, auckland: 21, melbourne: 99, adelaide: 31, canberra: 1, hobart: 6, cairns: 1, rockhampton: 3, newcastle_au: 11, fremantle: 3, broome: 0, port_hedland: 0, wellington: 15, christchurch: 13,
    hakodate: 19, asahikawa: 7, aomori: 10, akita: 8, kanazawa: 15, kyoto: 110, kobe: 91, okayama: 15, takamatsu: 8, moji: 10, nagasaki: 20, kumamoto: 15,
    incheon: 8, daejeon: 5, daegu: 11, jeonju: 5, gwangju: 6, wonsan: 6, hamhung: 6, rajin: 3, sinuiju: 6,
    benxi: 8, fuxin: 4, jixi: 2, heihe: 1, manzhouli: 2, ulanhot: 1, siping: 8, liaoyang: 10, suifenhe: 1,
    buin: 0, biak: 0, morotai: 0, efate: 0, dili: 0, pago_pago: 0, nauru: 0, majuro: 0, roi_namur: 0, cape_gloucester: 0, woleai: 0,
    phnom_penh: 10, kota_bharu: 2, songkhla: 2, prachuap: 1, chumphon: 1, akyab: 3, clark: 1, lingayen: 1, kendari: 1, pontianak: 4,
    sarmi_wakde: 0, aitape: 0, finschhafen: 0, kiriwina: 1, merauke: 0, green_island: 0, emirau: 0, vella_lavella: 0, abemama: 0, peleliu: 0, kolombangara: 0,
    yenangyaung: 2, pekanbaru: 1, kalewa: 0, kuantan: 1, pattani: 1, tavoy: 2, aparri: 2, tacloban: 3, semarang: 20, bali: 2,
    // 拠点拡充第4段階A（集約側から分割。人口0も明示）
    etorofu: 0, amami_oshima: 7, guisui: 6, bengbu: 8, yueyang: 5, lang_son: 1, savannakhet: 1,
    meiktila: 1, padang: 5, labuan: 0, jesselton: 1, santa_isabel: 0, port_blair: 1, kokoda: 0,
    // 拠点拡充第4段階B（ロサンゼルス70万はtier2化で純増、他は集約側から分割。人口0も明示）
    los_angeles: 70, portland: 30, sitka: 0, cold_bay: 0,
    sovetskaya_gavan: 0, posyet: 1, iman: 1, borzya: 1, alexandrovsk_sakhalinsky: 1, birobidzhan: 1,
    // 判断5（355→357）: ウランバートル市街約4万（1935年）、ラサ市街約3万
    ulaanbaatar: 4, lhasa: 3,
    // アメリカ本土追加（357→367、2026-12-25）: 1930年国勢調査の市人口を万人へ丸めた概数。
    // アンカレッジ約0.2万・フェアバンクス約0.2万は0として明示（都市消費は下限で賄う）
    phoenix: 5, salt_lake_city: 14, anchorage: 0, fairbanks: 0, sacramento: 9,
    bakersfield: 3, boise: 2, spokane: 11, reno: 2, las_vegas: 1,
    // 拠点拡充第4段階C（367→374、2026-12-26）: 集約側から分割。人口0も明示
    // （シェミヤ島は無人島、ハウランド・ベーカー島は植民地化事業の少人数のみ）
    saiki: 2, zhangye: 2, nakhon_si_thammarat: 2, cagayan_de_oro: 4,
    shemya: 0, hilo: 2, howland_baker: 0,
    // 拠点追加第2段階（382→392）: 1935年概数（1939年値を使わない）
    barnaul: 12, karaganda: 8, alma_ata: 20, tashkent: 50, tahiti: 1,
    kalgoorlie: 1, geraldton: 0, patna: 16, christmas_island: 0, kabul: 12,
    // デンバー・エルパソ追加（392→394、2027-01-01）: 1930年国勢調査の市人口
    // （デンバー28.8万・エルパソ10.2万）を1935年概数へ丸めた
    denver: 30, el_paso: 10,
    // 日本本土7拠点追加（394→401、2027-01-01）: 1935年概数
    hamamatsu: 17, matsuyama: 10, miyazaki: 6, kushiro: 7, obihiro: 3, wakkanai: 2, rumoi: 2,
    // 第1候補群8件（401→409、2027-01-01）: 1935年概数。マウントアイザは1933年3,241人で0万人。シブは1947年9,983人のため1935年は1万人（歴史考証2027-01-01）
    hami: 3, kashgar: 5, tongliao: 5, gangneung: 3, sibu: 1, visakhapatnam: 6, mount_isa: 0, albuquerque: 3,
    // 中国本土推し8件（409→417、2027-01-01）: 1935年概数、合計41万人
    yining: 4, aksu: 3, xining: 5, yantai: 8, wuzhou: 6, baise: 2, wanxian: 8, gejiu: 5,
    kuqa: 2, hotan: 3, tacheng: 2, altay: 2, dunhuang: 2, wuwei: 5, duolun: 3, beihai: 5, yibin: 8, simao: 2, xingyi: 3, linfen: 5, xinyang: 5, shangrao: 5, zhijiang: 3, kochi: 10, matsue: 7, nagano: 10, abashiri: 3, nemuro: 3, minamitorishima: 0, nuku_hiva: 0, christmas_island_indian: 0, provideniya: 0, ust_kut: 1, aldan: 1, okhotsk: 1, semipalatinsk: 10, pavlodar: 5, frunze: 10, samarkand: 15, choibalsan: 1, juneau: 0
  };

  function createStrategicBases(scenarioId = 'long_1935_01_01') {
    const logi = global.SolomonLogistics, rowMap = new Map(STRATEGIC_BASE_ROWS.map((r) => [r[0], r])), is1935 = scenarioId === 'long_1935_01_01';
    const COAL_MINES={hefei:1,ussuriysk:1,irkutsk:1,krasnoyarsk:1,kemerovo:3,karaganda:2,toyohara:1,vladivostok:1,khabarovsk:1,chita:1,ube:1,muroran:2,sapporo:1,kitakyushu:4,nagasaki:1,taipei:1,fushun:4,jixi:1,benxi:1,datong:1,taiyuan:2,jinan:2,xuzhou:2,tangshan:3,shijiazhuang:1,zhengzhou:1,luoyang:1,pyongyang:1,rajin:1,calcutta:3,nagpur:1,newcastle_au:2,brisbane:1,seattle:1,denver:1,kushiro:1,haiphong:1,padang:1,kuala_lumpur:1,liaoyang:1}; // 判断1・2: シアトル炭鉱2→1（アパラチア等は地図外）、中国炭鉱16→14（唐山4→3・大同2→1）、ソ連炭鉱7→5（チタ・イルクーツク各2→1。2027-01-01クラスノヤルスク追加で6）
    const createdBases = STRATEGIC_BASE_ROWS.map(([id, rawName, rawShort, rawOwner, lat, lon, zoneId, tier, terrainSize, airType, rawAirLv, rawPortLv, isDockyard, prodArr, routeIds, rawIndustry]) => {
      let name = rawName, short = rawShort, owner = rawOwner, airLv = rawAirLv, portLv = rawPortLv, dockyard = isDockyard;
      // 1935年1月1日時点の歴史考証修正（docs/historical-revision-1935.md A段階）
      const industryOverride1935 = {
        yumen: { oilField: 0, refinery: 0 },         // 玉門油田は1938年試掘・1939年生産開始（潜在鉱床へ）
        lashio: { oilField: 0 },                     // ラシオに油田なし
        rangoon: { oilField: 0, refinery: 1 },       // 油田はイェナンジャウン拠点へ移転。精油はシリアム（ラングーン）に残置
        singapore: { refinery: 0, bauxiteMine: 0, ironMine: 0 }, // 戦前シンガポールに製油所なし。ボーキサイトはジョホール実産地（クアラルンプール集約）へ、鉄鉱は東海岸（クアンタン集約）へ移転
        sorong: { oilField: 0 },                     // ソロン油田の本格開発は後年
        jakarta: { militaryFactory: 0 },             // バタビアの軍需生産は小規模
        hong_kong: { refinery: 0 },
        shanghai: { refinery: 0, ammoFactory: 0 }, // 判断2: 上海の弾薬名目は1935年分を落とし、実在兵工廠（漢陽・太原・南京・鞏県・済南・西安・成都・広州）へ集約
        palau: { bauxiteMine: 0 },                   // バベルダオブ島ボーキサイト採掘は1938年開始
        // B2: 人造石油は撫順1のみ、アルミ精錬は中京1のみ（1937年以降の国家事業）
        ube: { syntheticFuel: 0 }, muroran: { syntheticFuel: 0 }, kitakyushu: { syntheticFuel: 0, aluminumSmelter: 0 },
        pyongyang: { syntheticFuel: 0, aluminumSmelter: 0, steelWorks: 1, ammoFactory: 1, militaryFactory: 1, civilianFactory: 2 }, // 兼二浦製鉄所を含む
        konan: { syntheticFuel: 0, aluminumSmelter: 0, civilianFactory: 2 },
        seishin: { syntheticFuel: 0, ironMine: 0, steelWorks: 0 }, // 茂山鉄山開発・清津製鉄所は後年
        fushun: { syntheticFuel: 1, aluminumSmelter: 0 },
        tokyo: { aluminumSmelter: 1 }, osaka: { aluminumSmelter: 0 }, niigata: { aluminumSmelter: 0, oilField: 0 }, akita: { oilField: 1 }, // 国産原油は小規模（輸入依存を史実寄りに）
        mukden: { aluminumSmelter: 0 }, takao_tw: { aluminumSmelter: 0, refinery: 0, civilianFactory: 1 }, nagoya: { aluminumSmelter: 0 }, // 高雄は製糖民需1。アルミ精錬は東京（大町）集約のみ
        // B3: 北鮮・朝鮮
        keijo: { militaryFactory: 1 },
        // B4: 中国・シンガポール・真珠湾
        chongqing: { ammoFactory: 0, militaryFactory: 1 }, kunming: { ammoFactory: 0, militaryFactory: 0 }, changsha: { ammoFactory: 0 }, // 判断2: 重慶・昆明は兵工廠移転（1937年以降）前のため1935年は弾薬ゼロ、長沙の小規模名目も落として中国弾薬14→10Lv
        pearl_harbor: { refinery: 0 },
        taiyuan: { steelWorks: 1, ammoFactory: 2 }, wuhan: { ammoFactory: 2, steelWorks: 0 }, beiping: { ironMine: 0, ammoFactory: 0, civilianFactory: 2 }, // 漢陽鉄廠は1925年操業中止
        // B5: 蘭印・豪州・米国西海岸
        soerabaja: { oilField: 1, refinery: 1 }, brisbane: { aluminumSmelter: 0, steelWorks: 0, bauxiteMine: 0 }, // 製鉄はNSW（ニューカッスル・ポートケンブラ=シドニー集約）
        san_diego: { oilField: 0 },
        // 1935年に存在しない精油所・ボーキサイト鉱山
        colombo: { refinery: 0 }, bombay: { refinery: 0 }, manila: { refinery: 0 },
        // B1: トラックは未開発
        truk: { ammoFactory: 0 },
        // 延安は1935年時点で国民党支配下（紅軍到達は同年10月）。兵工廠は根拠地化後に付与
        yanan: { ammoFactory: 0, militaryFactory: 0 },
        haiphong: { coalMine: 1 }, // ホンガイ炭鉱（仏印の主要石炭産地）
        adelaide: { ironMine: 1 } // アイアンノブ／ワイアラ鉄鉱（1938年対日禁輸まで輸出）
      };
      const effectiveIndustry = { ...(is1935 && industryOverride1935[id] ? { ...(rawIndustry || {}), ...industryOverride1935[id] } : (rawIndustry || {})), ...(COAL_MINES[id] ? { coalMine: COAL_MINES[id] } : {}) };
      if (is1935) {
        if (id === 'shanghai') { owner = 'CN'; name = '上海（中華民国・国際都市）'; }
        else if (id === 'qingdao') owner = 'CN';
        else if (id === 'guadalcanal') { owner = 'NEUTRAL'; name = 'ガダルカナル島（英領ソロモン諸島・未開発）'; short = 'ガダルカナル'; airLv = 0; portLv = 1; } // 判断6: 英領だが未開発・無守備のためNEUTRAL抽象を維持し名称で明示
        else if (id === 'rabaul') { owner = 'AU'; name = 'ラバウル（豪州委任統治領）'; airLv = 1; portLv = 3; }
        else if (id === 'hanoi') { owner = 'FR'; name = 'ハノイ（仏領インドシナ総督府）'; }
        else if (id === 'haiphong') { owner = 'FR'; airLv = 0; } // カットビ飛行場は1939年建設
        else if (id === 'saigon') { owner = 'FR'; name = 'サイゴン・チョロン（仏領インドシナ）'; airLv = 2; }
        else if (id === 'cam_ranh') { owner = 'FR'; }
        else if (id === 'dalian') { owner = 'JP'; }   // 関東州は日本租借地
        else if (id === 'espiritu_santo') { owner = 'NEUTRAL'; name = 'エスピリトゥサント島（英仏共同統治ニューヘブリディーズ）'; airLv = 0; portLv = 2; }
        else if (id === 'yanan') { owner = 'CN'; name = '延安（陝北）'; airLv = 0; }  // 紅軍到達は1935年10月以降
        else if (id === 'attu') { airLv = 0; }        // アレウト村のみ、守備隊なし
        else if (id === 'truk') { portLv = 2; airLv = 0; dockyard = false; name = 'トラック環礁（南洋庁・未開発）'; }
        else if (id === 'kwajalein') { airLv = 0; portLv = 1; }
        else if (id === 'iwo_jima') { name = '硫黄島（民間集落）'; }
        else if (id === 'paramushiro') { airLv = 0; }
        else if (id === 'saipan') { airLv = 1; }
        else if (id === 'wake') { airLv = 0; name = 'ウェーク島（未開発）'; } // 1935年は水上機中継地の建設開始段階。陸上滑走路は1941年
        else if (id === 'midway') { airLv = 0; name = 'ミッドウェー環礁（未開発）'; }
        else if (id === 'dutch_harbor') { portLv = 2; airLv = 0; }
        else if (id === 'kodiak') { portLv = 1; airLv = 0; } // 1935年は小港のみ。海軍航空基地整備は1939年以降
        // 拠点拡充第4段階B 1935年: ワニノ港は1943年創設・シトカ水上機基地は1937年認可・
        // コールドベイ海軍航空基地は1942年のため潜在値を出さない
        else if (id === 'sovetskaya_gavan') { portLv = 1; airLv = 0; }
        else if (['posyet', 'alexandrovsk_sakhalinsky', 'sitka', 'cold_bay'].includes(id)) { airLv = 0; }
        else if (id === 'dili') { owner = 'NEUTRAL'; portLv = 1; airLv = 0; } // ポルトガル領。飛行場は連合軍進駐イベントでLv1
        else if (id === 'ulaanbaatar') { owner = 'NEUTRAL'; airLv = 0; portLv = 0; } // 判断5: 1935年は飛行場未設営（潜在Lv2）
        else if (id === 'lhasa') { owner = 'NEUTRAL'; airLv = 0; portLv = 0; } // 判断5: 同上（潜在Lv1）
        else if (id === 'port_moresby') { portLv = 2; airLv = 1; }
        else if (id === 'darwin') { portLv = 2; airLv = 1; }
        else if (id === 'naha') { airLv = 1; }
        else if (id === 'ominato') { airLv = 2; }
        else if (id === 'takao_tw') { airLv = 2; }
        else if (id === 'davao') { portLv = 2; airLv = 1; }
        else if (id === 'seishin') { portLv = 3; }
        else if (id === 'chongqing') { name = '重慶（四川）'; airLv = 2; } // 港Lv2は行定義（河川港第1段階で上書きを廃止）
        else if (id === 'kunming') { airLv = 2; name = '昆明（雲南・滇越鉄道終点）'; } // 滇緬公路開通は1938年
        else if (id === 'singapore') { portLv = 4; airLv = 1; } // 1935年はセレターのみLv1。センバワン1938年・テンガ1939年以降は増築（潜在Lv5）で上げる（年代自動昇格の仕組みは無い）
        else if (id === 'pearl_harbor') { portLv = 4; airLv = 4; }
        else if (['xian', 'changsha'].includes(id)) { airLv = 2; }
        else if (id === 'manila') { airLv = 3; }
        else if (id === 'hong_kong') { airLv = 2; }
        else if (id === 'rangoon') { airLv = 2; name = 'ラングーン・シリアム精油所（ビルマ要衝）'; }
        else if (id === 'bangkok') { name = 'バンコク（シャム王国首都・ドンムアン）'; }
        else if (id === 'batavia') { airLv = 1; name = 'パレンバン油田・プラジュ精油所（南スマトラ）'; }
        else if (id === 'jakarta') { name = 'バタビア（蘭印総督府・タンジュンプリオク港）'; airLv = 2; } // アンディール飛行場分はバンドンへ分割
        else if (['palau'].includes(id)) { airLv = Math.max(0, airLv - 2); portLv = Math.max(1, portLv - 1); }
        // 太平洋島嶼1935年: 大規模要塞化・飛行場整備は1930年代後半以降のため小規模に抑える
        else if (['tinian','rota','ulithi','kusaie','eniwetok','wotje','maloelap','mili','bougainville','new_georgia','santa_cruz','tarawa','makin','funafuti','tongatapu','wewak','hollandia','milne_bay','buna','palmyra','canton','yap','ponape','jaluit','tulagi','admiralty','kavieng','suva','apia','noumea','buin','biak','morotai','efate','pago_pago','nauru','majuro','roi_namur','cape_gloucester','woleai','kendari','kota_bharu','lingayen','chumphon','sarmi_wakde','aitape','finschhafen','kiriwina','merauke','green_island','emirau','vella_lavella','abemama','peleliu','yenangyaung','pekanbaru','kalewa','kuantan','pattani','tavoy','aparri','tacloban','sanya','haikou','taipei','bintan','sabang','jolo','chittagong','dimapur','tianjin','penang','tangshan','yumen','mokpo','miyako','jiujiang','adak','kiska','manokwari','qui_nhon','ternate','kolombangara','etorofu','amami_oshima','guisui','yueyang','lang_son','savannakhet','meiktila','labuan','jesselton','santa_isabel','port_blair','zhangye','nakhon_si_thammarat','cagayan_de_oro','shemya','howland_baker'].includes(id)) { airLv = 0; } // 第4段階C: 1935年に飛行場なし（佐伯は1934年12月開隊でLv2実在、ヒロは小飛行場Lv1） // 第4段階A: 1935年に飛行場・水上機基地なし（蚌埠・パダン・ココダは1935年実在のため除く） // 第3段階: 1935年に飛行場・水上機基地なし（行定義は潜在値） // 唐山・玉門・木浦・宮古島・九江は1935年に本格飛行場なし（九江の本格飛行場は戦後） // 天津は1935年11月に競馬場整地開始・張貴荘は1939年、ペナン（バヤン・レパス）は1935年9月開港 // 水上機・滑走路施設の整備は1930年代末〜1941年（1935年1月は未設営）
        else if (id === 'lianyungang') { airLv = 0; portLv = 1; } // 連雲港築港は1933年着工・1号碼頭完成1936年1月。1935年は旧港のみ
        // 日本本土7件 1935年飛行場（歴史考証2027-01-01）: 浜松（陸軍浜松飛行場1926年・飛行学校1933年）Lv2と
        // 帯広（帯広飛行場1932年完成）Lv1は実在。松山（海軍航空基地1941年着工・1943年使用開始）・
        // 宮崎（赤江飛行場1943年）・釧路（愛国飛行場1937年着工・1938年完成）・稚内（声問飛行場は戦時未成）は
        // 1935年に常設飛行場が無いためLv0（行定義Lv1は潜在値、上限cap表は維持）
        else if (['matsuyama', 'miyazaki', 'kushiro', 'wakkanai'].includes(id)) { airLv = 0; }
        // 第1候補群8件 1935年飛行場: 哈密（1932年完成・1934年民航站）・喀什
        // （ソ連建設の飛行場が1935年頃実在、1937年5月に攻撃対象）・マウントアイザ
        // （1934年10月に飛行場への着陸報道、1935年4月カンタス寄港）・アルバカーキ
        // （West Mesa空港1929年開港）はLv1実在。通遼・江陵（1939年頃開設）・
        // シブ（日本軍占領期Teku飛行場が最初）・ヴィザガパタムはLv0（歴史考証2027-01-01）
        else if (['tongliao', 'gangneung', 'sibu', 'visakhapatnam'].includes(id)) { airLv = 0; }
        // 中国本土推し8件 1935年飛行場: 西寧（1931年開設）のみLv1実在、他は常設飛行場なしLv0（潜在値）
        else if (['yining', 'aksu', 'yantai', 'wuzhou', 'baise', 'wanxian', 'gejiu', 'kuqa', 'hotan', 'tacheng', 'altay', 'dunhuang', 'wuwei', 'duolun', 'beihai', 'yibin', 'simao', 'xingyi', 'linfen', 'xinyang', 'shangrao', 'zhijiang'].includes(id)) { airLv = 0; }
        // 全拠点規模点検（2026-12-25）: 1935年に無い大規模飛行場・港の先取り是正
        else if (id === 'san_francisco') { airLv = 4; }
        else if (id === 'san_diego') { airLv = 4; portLv = 4; }
        else if (id === 'seattle') { airLv = 3; portLv = 4; }
        else if (id === 'johnston') { airLv = 0; }
        else if (['cebu', 'zamboanga', 'menado', 'kupang', 'tarakan'].includes(id)) { airLv = 1; }
        else if (['colombo', 'bangalore', 'ahmedabad', 'imphal'].includes(id)) { airLv = 0; }
        else if (id === 'bombay') { airLv = 3; }
        else if (id === 'delhi') { airLv = 2; }
        else if (id === 'hyderabad') { airLv = 1; }
        else if (['iman', 'borzya', 'birobidzhan', 'hilo'].includes(id)) { airLv = 1; } // ヒロは1935年小飛行場Lv1（潜在Lv2） // 第4段階B設計表の1935年Lv1（潜在上限2は維持）
        else if (['lashio', 'myitkyina', 'mandalay'].includes(id)) { airLv = 1; if (id === 'lashio') name = 'ラシオ（ビルマ鉄道終点）'; } // 本格飛行場網は1940〜41年建設。滇緬公路起点の呼称は1938年以降
        else if (id === 'toungoo') { airLv = 1; }
        else if (id === 'clark') { airLv = Math.min(airLv, 2); } // 1935年は小規模基地（拡張は1940〜41年）
        else if (['lae','madang','guam','johnston','trincomalee','dibrugarh','newcastle_au','akyab','songkhla','prachuap','semarang','bali','baoshan','hanzhong','ishigaki','thursday_island'].includes(id)) { airLv = Math.min(airLv, 1); } // 木曜島は1935年は小飛行場Lv1（潜在Lv2） // 保山・漢中（南鄭）・石垣島（平喜名）は1935年は小型飛行場Lv1
      } else if (scenarioId === 'long_1941_12_07') {
        if (id === 'guadalcanal') { owner = 'NEUTRAL'; name = 'ガダルカナル・ツラギ（英領ソロモン・未設営）'; airLv = 0; portLv = 1; }
        else if (id === 'dili') { owner = 'NEUTRAL'; airLv = 1; portLv = 1; } // 1941年は飛行場Lv1既設。12月17日の連合軍進駐は占拠のみ
        else if (id === 'ulaanbaatar') { owner = 'NEUTRAL'; airLv = 1; portLv = 0; } // 判断5: ソ連駐留期の小飛行場（潜在Lv2）
        else if (id === 'lhasa') { owner = 'NEUTRAL'; airLv = 0; portLv = 0; }
        else if (['kolombangara', 'new_georgia', 'vella_lavella'].includes(id)) { airLv = 0; portLv = 1; } // ヴィラ・ムンダ飛行場は1942年12月に日本軍が着工、バラコマは1943年に米軍が建設。1941年は未設営・無守備
        // 第4段階A: 1941年12月時点でも飛行場・水上機基地が無い件は潜在値を出さない
        // （メイッティーラ・ポートブレア・ラブアン・ジェッセルトン・サワンナケート・サンタイサベル・奄美・択捉）
        else if (['meiktila', 'port_blair', 'labuan', 'jesselton', 'savannakhet', 'santa_isabel', 'amami_oshima', 'etorofu'].includes(id)) { airLv = 0; }
        else if (id === 'rabaul') { owner = 'AU'; name = 'ラバウル（豪州軍守備隊）'; airLv = 2; portLv = 3; }
        // 拠点拡充第4段階B 1941年12月: ワニノ港・コールドベイ基地は未設営、
        // シトカは水上機基地Lv1（潜在Lv2は出さない）
        else if (id === 'sovetskaya_gavan') { portLv = 1; airLv = 0; }
        else if (['posyet', 'alexandrovsk_sakhalinsky', 'cold_bay'].includes(id)) { airLv = 0; }
        else if (id === 'sitka') { airLv = 1; }
        // アメリカ本土追加 1941年12月: エルメンドルフ／ラッド（1940年）、ルーク／
        // ウィリアムズ（1941年）、ヒル（1940年）、マクレラン／マザー、ミンター（1941年）、
        // ラスベガス陸軍飛行場（1941年。ネリス命名は1950年）、ガイガー（1941年）、
        // ガウエン（1941年命名・陸軍借用、滑走路は1938年完成）の訓練・防衛飛行場を
        // Lv2で表す。リノはハバード飛行場Lv1のまま（軍用ステッド飛行場は1942年）。
        // フェアチャイルド（スポケーン航空補給廠）は1942年建設のため上限Lv3で表し
        // 1941年には出さない
        else if (['anchorage', 'fairbanks', 'phoenix', 'salt_lake_city', 'sacramento', 'bakersfield', 'las_vegas', 'spokane', 'boise', 'denver', 'el_paso'].includes(id)) { airLv = 2; } // デンバーはローリー飛行場1938年開設、エルパソはビッグス飛行場の軍用拡張（2027-01-01追加）
        // 拠点拡充第4段階C 1941年12月: ナコン飛行場整備は日本軍上陸後（1942年）、
        // シェミヤ飛行場は1943年、ベーカー島飛行場は1943年のため潜在値を出さない。
        // 張掖は西北航空路（滬新線は蘭州の次が酒泉）・中ソ航空公司（東端は哈密）・
        // ソ連援蒋回送路（安西経由）のいずれの寄港地でもなく、常設飛行場の証拠が
        // 無いため1941年もLv0・潜在上限Lv1（2027-01-01歴史考証で是正）。
        // カガヤン・デ・オロ（ルンビア）は1941年整備でLv1
        else if (['nakhon_si_thammarat', 'shemya', 'howland_baker', 'zhangye'].includes(id)) { airLv = 0; }
        else if (id === 'cagayan_de_oro') { airLv = 1; }
        // 日本本土7件 1941年12月飛行場（歴史考証2027-01-01）: 松山は1941年着工で滑走路使用は1943年、
        // 宮崎赤江は1943年、稚内声問は戦時未成のためLv0。釧路愛国（1938年完成）・帯広・浜松は行定義どおり
        else if (['matsuyama', 'miyazaki', 'wakkanai'].includes(id)) { airLv = 0; }
        // 第1候補群8件 1941年12月飛行場: 哈密・喀什・マウントアイザ・江陵
        // （1939年頃開設）・ヴィザガパタム（1941年整備）・アルバカーキ
        // （市営空港1939年開港）はLv1〜2。通遼・シブ（Tekuは占領後建設）はLv0
        else if (['tongliao', 'sibu'].includes(id)) { airLv = 0; }
        // 中国本土推し8件 1941年飛行場: 西寧Lv1のまま、他は常設飛行場なしLv0。
        // 第2群は芷江（1936年以降整備）のみLv1、他はLv0
        else if (id === 'zhijiang') { airLv = 1; }
        else if (['yining', 'aksu', 'yantai', 'wuzhou', 'baise', 'wanxian', 'gejiu', 'kuqa', 'hotan', 'tacheng', 'altay', 'dunhuang', 'wuwei', 'duolun', 'beihai', 'yibin', 'simao', 'xingyi', 'linfen', 'xinyang', 'shangrao'].includes(id)) { airLv = 0; }
        else if (id === 'albuquerque') { airLv = 2; }
      }

      const buildInitialGround = () => {
        // 判断5: モンゴル軍・チベット軍の小規模守備はNEUTRAL部隊として置く
        // （陣営追加なし。占領にはこの守備の撃破が必要で、無血占領にならない）。
        if (id === 'ulaanbaatar') return [{ id: 'ulaanbaatar_garrison', name: 'モンゴル軍 ウランバートル守備隊', owner: 'NEUTRAL', category: 'infantry', manpower: 3000, establishment: 3000, orgPct: 85, equipment: { horse: 30 } }];
        if (id === 'lhasa') return [{ id: 'lhasa_garrison', name: 'チベット軍 ラサ守備隊', owner: 'NEUTRAL', category: 'infantry', manpower: 1000, establishment: 1000, orgPct: 80, equipment: { horse: 15 } }];
        if (id === 'choibalsan') return [{ id: 'choibalsan_garrison', name: 'モンゴル軍 チョイバルサン守備隊', owner: 'NEUTRAL', category: 'infantry', manpower: 1000, establishment: 1000, orgPct: 85, equipment: { horse: 20 } }]; // 追加拠点残り: モンゴル東部の小守備（無血占領防止）
        if (id === 'kabul') return [{ id: 'kabul_garrison', name: 'アフガン軍 カブール守備隊', owner: 'NEUTRAL', category: 'infantry', manpower: 4000, establishment: 4000, orgPct: 82, equipment: { horse: 40 } }]; // 拠点追加第2段階: 中立首都の守備（無血占領防止）
        if (owner === 'NEUTRAL') return [];
        if (scenarioId === 'long_1941_12_07' && ['kolombangara', 'new_georgia', 'vella_lavella', 'santa_isabel', 'kokoda', 'etorofu', 'cold_bay', 'shemya', 'howland_baker'].includes(id)) return []; // 第4段階Cのシェミヤ・ハウランドも1941年は無守備（基地設営は1943年） // 1941年12月の英領ソロモン中部に守備隊なし（沿岸監視哨程度）。第4段階Aのサンタイサベル・ココダ・択捉も常駐守備なし
        if (is1935 && ['attu', 'kwajalein', 'iwo_jima', 'paramushiro', 'wake', 'midway', 'ulithi', 'eniwetok', 'wotje', 'maloelap', 'mili', 'new_georgia', 'santa_cruz', 'makin', 'funafuti', 'milne_bay', 'buna', 'johnston', 'palmyra', 'canton', 'tongatapu','cape_gloucester','sarmi_wakde','kiriwina','green_island','emirau','vella_lavella','abemama','adak','kiska','kodiak','alice_springs','kolombangara','etorofu','santa_isabel','kokoda','cold_bay','shemya','howland_baker'].includes(id)) return []; // 第4段階Cのシェミヤ（無人島）・ハウランド・ベーカー（植民地化事業のみ）も無守備 // 第3段階の無守備4件＋第4段階Aの無守備3件＋第4段階Bのコールドベイ（1942年基地設営まで無守備）
        if (is1935 && ['dutch_harbor', 'darwin'].includes(id)) {
          return [{ id: `${id}_garrison`, name: `${short}警備隊`, owner, category: 'infantry', manpower: 200, orgPct: 100, equipment: {} }];
        }
        const HIST1935 = {
          // 関東軍総兵力は史実約40,000名規模（平時編制の師団・独立守備隊・騎兵集団）
          mukden: [{ id: 'kwantung_3div', name: '関東軍 第3師団', owner: 'JP', category: 'infantry', manpower: 8500, orgPct: 100, equipment: { type92_hmg: 17, type91_10cm: 17, type38_75mm: 25, horse: 42, type94_truck: 8 } },
                   { id: 'kwantung_indep_guard', name: '関東軍 独立守備隊（南満鉄道沿線）', owner: 'JP', category: 'infantry', manpower: 6000, orgPct: 100, equipment: { type92_hmg: 17, type38_75mm: 25, horse: 42 } },
                   // 靖安軍（日満混成の精鋭、約3,000名）。ルノーFT・九二式重装甲車はここに集約
                   { id: 'man_jingan_army', name: '満州国軍 靖安軍（精鋭・日満混成）', owner: 'MAN', category: 'infantry', manpower: 3000, orgPct: 95, equipment: { man_type38_rifle_set: 12, man_type11_lmg: 8, man_type3_hmg: 8, man_type10_grenade_discharger: 6, man_type38_75mm_field: 8, man_renault_ft: 12, man_type92_tankette: 12, horse: 20, man_truck: 6 } },
                   { id: 'man_mukden_guard', name: '満州国軍 奉天警備旅団', owner: 'MAN', category: 'infantry', manpower: 3500, orgPct: 88, equipment: { man_liao13_rifle_set: 8, man_type38_rifle_set: 8, man_type11_lmg: 6, man_type3_hmg: 6, man_70mm_mortar: 4, man_liao14_mountain_gun: 4, horse: 30 } }],
          hsinking: [{ id: 'kwantung_16div', name: '関東軍 第16師団', owner: 'JP', category: 'infantry', manpower: 8500, orgPct: 100, equipment: { type92_hmg: 17, type91_10cm: 17, type38_75mm: 25, horse: 42 } }, { id: 'tank_4reg', name: '戦車第4連隊（公主嶺・新京集約）', owner: 'JP', category: 'armor', manpower: 850, orgPct: 100, equipment: { type89_iro: 22, type95_hago: 4, type94_truck: 10 } },
                     { id: 'man_hsinking_guard', name: '満州国軍 首都警備旅団（新京）', owner: 'MAN', category: 'infantry', manpower: 6000, orgPct: 88, equipment: { man_liao13_rifle_set: 8, man_type38_rifle_set: 8, man_type11_lmg: 6, man_type3_hmg: 6, man_type38_75mm_field: 4, horse: 30, man_cavalry: 4 } }],
          tsitsihar: [{ id: 'kwantung_7div', name: '関東軍 第7師団', owner: 'JP', category: 'infantry', manpower: 8000, orgPct: 100, equipment: { type92_hmg: 14, type38_75mm: 25, horse: 56, jp_cavalry: 4 } }],
          botanko: [{ id: 'kwantung_cavalry_group', name: '関東軍 騎兵集団（牡丹江）', owner: 'JP', category: 'infantry', manpower: 2500, orgPct: 100, equipment: { type92_hmg: 8, type38_75mm: 8, horse: 120, jp_cavalry: 12 } },
                    { id: 'man_botanko_guard', name: '満州国軍 牡丹江警備隊（騎兵含む）', owner: 'MAN', category: 'infantry', manpower: 2000, orgPct: 86, equipment: { man_liao13_rifle_set: 6, man_type11_lmg: 4, man_type3_hmg: 4, man_type41_mountain_gun: 4, horse: 50, man_cavalry: 8 } }],
          beiping: [{ id: 'song_zheyuan_beiping', name: '宋哲元 第29軍一部（北平・平津進駐前集約）', owner: 'CN', category: 'infantry', manpower: 5200, orgPct: 88, equipment: { cn_82mm_mortar: 18, cn_type24_hmg: 8, horse: 30 } }, { id: 'china_garrison_beiping', name: '支那駐屯軍 北平分遣隊', owner: 'JP', category: 'infantry', manpower: 200, orgPct: 100, equipment: { type92_hmg: 4, type38_75mm: 4, horse: 7 } }],
          tangshan: [{ id: 'tangshan_security', name: '停戦区保安隊（唐山・開灤炭鉱警備）', owner: 'CN', category: 'infantry', manpower: 800, orgPct: 80, equipment: { horse: 20 } }, { id: 'china_garrison_tangshan', name: '支那駐屯軍 唐山分遣隊', owner: 'JP', category: 'infantry', manpower: 200, orgPct: 100, equipment: { type92_hmg: 2, horse: 5 } }],
          tianjin: [{ id: 'song_zheyuan_tianjin', name: '宋哲元 第29軍一部（天津・平津進駐前集約）', owner: 'CN', category: 'infantry', manpower: 4000, orgPct: 88, equipment: { cn_82mm_mortar: 12, cn_type24_hmg: 6, horse: 20 } }, { id: 'china_garrison', name: '支那駐屯軍（天津本隊）', owner: 'JP', category: 'infantry', manpower: 1100, orgPct: 100, equipment: { type92_hmg: 8, type38_75mm: 8, horse: 13 } }],
          nanjing: [{ id: 'central_87div', name: '中央軍 第87師', owner: 'CN', category: 'infantry', manpower: 10000, orgPct: 100, equipment: { cn_type24_hmg: 24, cn_zb26_lmg: 36, cn_82mm_mortar: 24, cn_75mm_field: 12, cn_75mm_mountain: 6, cn_20mm_aa: 6, cn_import_truck: 20 } },
                   { id: 'central_artillery_nanjing', name: '中央軍直轄砲兵（教導総隊・砲兵連隊）', owner: 'CN', category: 'artillery', manpower: 3500, orgPct: 100, equipment: { cn_150mm_howitzer: 12, cn_75mm_field: 24, cn_75mm_mountain: 24, cn_152mm_coastal: 4, cn_203mm_coastal: 2, cn_import_truck: 12 } }],
          shanghai: [{ id: 'central_88div', name: '上海保安隊・税警総団集約（停戦協定後）', owner: 'CN', category: 'infantry', manpower: 3000, orgPct: 100, equipment: { cn_type24_hmg: 24, cn_zb26_lmg: 36, cn_82mm_mortar: 24, cn_75mm_field: 12, cn_75mm_mountain: 6, cn_20mm_aa: 6, cn_152mm_coastal: 4, cn_import_truck: 16 } },
                   { id: 'cn_armor_shanghai', name: '装甲部隊（第1戦車大隊・税警総団戦車隊）', owner: 'CN', category: 'armor', manpower: 1200, orgPct: 95, equipment: { cn_vickers_amphibious: 16, cn_vickers_6ton: 8, cn_carden_loyd: 8 } }],
          wuhan: [{ id: 'central_wuhan_reserve', name: '中央軍 武漢警備・戦略予備（第2師集約）', owner: 'CN', category: 'infantry', manpower: 9000, orgPct: 95, equipment: { cn_type24_hmg: 18, cn_zb26_lmg: 24, cn_82mm_mortar: 18, cn_75mm_mountain: 12, horse: 30 } },
                   { id: 'cn_yangtze_gunboats_wuhan', name: '長江砲艦群 陸上警備隊（武漢）', owner: 'CN', category: 'infantry', manpower: 800, orgPct: 90, equipment: { cn_type24_hmg: 6 } }],
          xuzhou: [{ id: 'central_xuzhou', name: '中央軍 徐州方面部隊', owner: 'CN', category: 'infantry', manpower: 6400, orgPct: 92, equipment: { cn_type24_hmg: 12, cn_zb26_lmg: 18, cn_82mm_mortar: 12, cn_75mm_mountain: 8, horse: 30 } }],
          lianyungang: [{ id: 'lianyungang_guard', name: '海州・連雲港保安隊', owner: 'CN', category: 'infantry', manpower: 600, orgPct: 82, equipment: { cn_82mm_mortar: 4, horse: 10 } }],
          zhengzhou: [{ id: 'central_zhengzhou', name: '中央軍 鄭州方面部隊', owner: 'CN', category: 'infantry', manpower: 6000, orgPct: 90, equipment: { cn_type24_hmg: 12, cn_zb26_lmg: 18, cn_82mm_mortar: 12, horse: 30 } }],
          luoyang: [{ id: 'central_luoyang', name: '中央軍 洛陽分校・警備部隊', owner: 'CN', category: 'infantry', manpower: 4500, orgPct: 90, equipment: { cn_type24_hmg: 8, cn_82mm_mortar: 12, horse: 20 } }],
          nanchang: [{ id: 'central_nanchang', name: '中央軍 南昌行営警備部隊', owner: 'CN', category: 'infantry', manpower: 3800, orgPct: 92, equipment: { cn_type24_hmg: 12, cn_82mm_mortar: 12, cn_75mm_mountain: 6, horse: 20 } }],
          jiujiang: [{ id: 'jiujiang_guard', name: '九江警備隊（長江要塞・鄱陽湖口）', owner: 'CN', category: 'infantry', manpower: 1200, orgPct: 85, equipment: { cn_82mm_mortar: 6, cn_type24_hmg: 2, horse: 10 } }],
          fuzhou: [{ id: 'fuzhou_guard', name: '福建保安隊（福州）', owner: 'CN', category: 'infantry', manpower: 2400, orgPct: 82, equipment: { cn_82mm_mortar: 8, cn_type24_hmg: 2, horse: 10 } }],
          xiamen: [{ id: 'xiamen_naval_guard', name: '海軍要港司令部・海軍陸戦隊（厦門）', owner: 'CN', category: 'infantry', manpower: 1200, orgPct: 88, equipment: { cn_82mm_mortar: 6, cn_type24_hmg: 4, cn_152mm_coastal: 2 } }],
          changsha: [{ id: 'he_jian_changsha', name: '何鍵 湖南軍（長沙）', owner: 'CN', category: 'infantry', manpower: 5000, orgPct: 85, equipment: { cn_82mm_mortar: 15, cn_type24_hmg: 7, horse: 25 } }],
          yueyang: [{ id: 'he_jian_yueyang', name: '何鍵 湖南軍 岳陽守備隊', owner: 'CN', category: 'infantry', manpower: 1000, orgPct: 85, equipment: { cn_82mm_mortar: 3, cn_type24_hmg: 1, horse: 5 } }],
          chongqing: [{ id: 'liu_xiang_chongqing', name: '劉湘 川軍（重慶）', owner: 'CN', category: 'infantry', manpower: 7000, orgPct: 82, equipment: { cn_82mm_mortar: 18, cn_type24_hmg: 6, horse: 20 } }],
          guilin: [{ id: 'guangxi_guilin', name: '広西軍（桂林）', owner: 'CN', category: 'infantry', manpower: 5500, orgPct: 92, equipment: { cn_82mm_mortar: 18, cn_type24_hmg: 10, cn_75mm_mountain: 6, horse: 20 } }],
          liuzhou: [{ id: 'guangxi_liuzhou', name: '広西軍（柳州）', owner: 'CN', category: 'infantry', manpower: 4500, orgPct: 90, equipment: { cn_82mm_mortar: 12, cn_type24_hmg: 8, horse: 20 } }],
          jinan: [{ id: 'han_fuju', name: '韓復榘 第3集団軍', owner: 'CN', category: 'infantry', manpower: 12000, orgPct: 85, equipment: { cn_82mm_mortar: 36, cn_type24_hmg: 12, cn_zb26_lmg: 18, horse: 50 } }],
          taiyuan: [{ id: 'yan_xishan', name: '閻錫山 晋綏軍', owner: 'CN', category: 'infantry', manpower: 11000, orgPct: 88, equipment: { cn_75mm_mountain: 12, cn_82mm_mortar: 30, cn_type24_hmg: 12, horse: 40 } }],
          guangzhou: [{ id: 'chen_jitang', name: '陳済棠 広東軍', owner: 'CN', category: 'infantry', manpower: 8200, orgPct: 88, equipment: { cn_82mm_mortar: 18, cn_type24_hmg: 9, cn_20mm_aa: 8, cn_152mm_coastal: 4, cn_import_truck: 10 } }],
          haikou: [{ id: 'hainan_haikou_guard', name: '海南島保安隊（海口）', owner: 'CN', category: 'infantry', manpower: 1200, orgPct: 84, equipment: { cn_82mm_mortar: 4, cn_type24_hmg: 2 } }],
          sanya: [{ id: 'hainan_sanya_guard', name: '海南島保安隊（三亜・楡林）', owner: 'CN', category: 'infantry', manpower: 600, orgPct: 84, equipment: { cn_82mm_mortar: 2, cn_type24_hmg: 1 } }],
          nanning: [{ id: 'guangxi_army', name: '李宗仁・白崇禧 広西軍', owner: 'CN', category: 'infantry', manpower: 9000, orgPct: 92, equipment: { cn_75mm_field: 6, cn_82mm_mortar: 30, cn_type24_hmg: 12, cn_zb26_lmg: 18, horse: 30 } }],
          kunming: [{ id: 'long_yun', name: '龍雲 滇軍', owner: 'CN', category: 'infantry', manpower: 8000, orgPct: 88, equipment: { cn_82mm_mortar: 24, cn_type24_hmg: 8, horse: 40 } }],
          chengdu: [{ id: 'liu_xiang', name: '劉湘 川軍', owner: 'CN', category: 'infantry', manpower: 10000, orgPct: 82, equipment: { cn_82mm_mortar: 30, cn_type24_hmg: 8, horse: 30 } }],
          xian: [{ id: 'yang_hucheng', name: '楊虎城 陝西軍', owner: 'CN', category: 'infantry', manpower: 6500, orgPct: 85, equipment: { cn_82mm_mortar: 18, cn_type24_hmg: 8, horse: 40, cn_cavalry: 4 } },
                 { id: 'zhang_xueliang_ne', name: '張学良 東北軍一部（西安集約）', owner: 'CN', category: 'infantry', manpower: 5000, orgPct: 88, equipment: { cn_type24_hmg: 16, cn_zb26_lmg: 24, cn_82mm_mortar: 24, cn_75mm_field: 6, horse: 40, cn_cavalry: 4 } }],
          lanzhou: [{ id: 'ma_clique', name: '馬家軍（西北騎兵）', owner: 'CN', category: 'infantry', manpower: 6300, orgPct: 90, equipment: { cn_82mm_mortar: 12, horse: 120, cn_cavalry: 12 } }],
          zhangye: [{ id: 'ma_clique_zhangye', name: '馬家軍 張掖守備隊（河西回廊）', owner: 'CN', category: 'infantry', manpower: 500, orgPct: 90, equipment: { cn_82mm_mortar: 2, horse: 20, cn_cavalry: 2 } }],
          yumen: [{ id: 'yumen_guard', name: '玉門県保安隊（河西回廊）', owner: 'CN', category: 'infantry', manpower: 200, orgPct: 78, equipment: { horse: 20 } }],
          hanzhong: [{ id: 'sun_weiru_hanzhong', name: '孫蔚如 第38軍第50旅（漢中）', owner: 'CN', category: 'infantry', manpower: 3000, orgPct: 85, equipment: { cn_82mm_mortar: 12, cn_type24_hmg: 4, horse: 30 } }],
          jinzhou: [{ id: 'kwantung_jinzhou', name: '関東軍 錦州警備隊', owner: 'JP', category: 'infantry', manpower: 1800, orgPct: 100, equipment: { type92_hmg: 8, type38_75mm: 8, horse: 20 } },
                    { id: 'man_jinzhou_guard', name: '満州国軍 錦州警備旅団', owner: 'MAN', category: 'infantry', manpower: 2000, orgPct: 86, equipment: { man_liao13_rifle_set: 6, man_type38_rifle_set: 6, man_type11_lmg: 4, man_type3_hmg: 4, man_type38_75mm_field: 4, horse: 30 } }],
          chengde: [{ id: 'kwantung_chengde', name: '関東軍 熱河警備隊', owner: 'JP', category: 'infantry', manpower: 1200, orgPct: 100, equipment: { type92_hmg: 6, type38_75mm: 6, horse: 30, jp_cavalry: 4 } },
                    { id: 'man_chengde_guard', name: '満州国軍 熱河警備隊（騎兵含む）', owner: 'MAN', category: 'infantry', manpower: 2000, orgPct: 86, equipment: { man_liao13_rifle_set: 6, man_type11_lmg: 4, man_type3_hmg: 4, man_liao14_mountain_gun: 4, horse: 60, man_cavalry: 8 } }],
          shanhaiguan: [{ id: 'shanhaiguan_guard', name: '山海関保安隊（塘沽協定・非武装地帯）', owner: 'CN', category: 'infantry', manpower: 800, orgPct: 80, equipment: { horse: 20 } }, { id: 'china_garrison_shanhaiguan', name: '支那駐屯軍 山海関分遣隊', owner: 'JP', category: 'infantry', manpower: 300, orgPct: 100, equipment: { type92_hmg: 4, type38_75mm: 4, horse: 10 } }],
          zhangjiakou: [{ id: 'song_zheyuan_chahar', name: '宋哲元 第29軍（張家口・察哈爾）', owner: 'CN', category: 'infantry', manpower: 5000, orgPct: 88, equipment: { cn_82mm_mortar: 30, cn_type24_hmg: 12, horse: 40 } }],
          baotou: [{ id: 'fu_zuoyi', name: '傅作義 第35軍（包頭）', owner: 'CN', category: 'infantry', manpower: 5000, orgPct: 90, equipment: { cn_75mm_mountain: 4, cn_82mm_mortar: 16, horse: 40, cn_cavalry: 4 } }],
          guisui: [{ id: 'fu_zuoyi_guisui', name: '傅作義軍 帰綏守備隊', owner: 'CN', category: 'infantry', manpower: 2000, orgPct: 90, equipment: { cn_75mm_mountain: 2, cn_82mm_mortar: 8, horse: 20, cn_cavalry: 2 } }],
          kaifeng: [{ id: 'kaifeng_guard', name: '開封守備隊', owner: 'CN', category: 'infantry', manpower: 5000, orgPct: 85, equipment: { cn_82mm_mortar: 18, cn_type24_hmg: 6, horse: 20 } }],
          keijo: [{ id: 'korea_20div', name: '朝鮮軍 第20師団主力（龍山・隷下連隊は各地駐屯分を除く）', owner: 'JP', category: 'infantry', manpower: 8000, orgPct: 100, equipment: { type92_hmg: 24, type91_10cm: 24, type38_75mm: 36, horse: 60 } }],
          konan: [{ id: 'korea_19div', name: '朝鮮軍 第19師団主力（羅南・興南集約）', owner: 'JP', category: 'infantry', manpower: 6500, orgPct: 100, equipment: { type92_hmg: 18, type91_10cm: 18, type38_75mm: 27, horse: 50 } }],
          vladivostok: [{ id: 'su_primorsky_group', name: '沿海軍集団（ウラジオストク要塞）', owner: 'SU', category: 'infantry', manpower: 30500, orgPct: 95, equipment: { su_maxim_hmg: 36, su_76mm_field: 36, su_122mm_howitzer: 18, su_t26: 60, su_zis5_truck: 30, horse: 40 } }],
          khabarovsk: [{ id: 'su_far_east_army', name: '特別赤旗極東軍 主力（ハバロフスク）', owner: 'SU', category: 'infantry', manpower: 35500, orgPct: 95, equipment: { su_maxim_hmg: 44, su_76mm_field: 44, su_122mm_howitzer: 22, su_t26: 80, su_bt5: 60, su_zis5_truck: 40, horse: 50 } }],
          chita: [{ id: 'su_transbaikal', name: 'ザバイカル軍集団（チタ）', owner: 'SU', category: 'infantry', manpower: 17500, orgPct: 95, equipment: { su_maxim_hmg: 28, su_76mm_field: 28, su_122mm_howitzer: 14, su_bt5: 50, su_zis5_truck: 24, horse: 60 } }],
          petropavlovsk: [{ id: 'su_kamchatka_garrison', name: 'カムチャツカ警備隊', owner: 'SU', category: 'infantry', manpower: 1000, orgPct: 90, equipment: { su_maxim_hmg: 8, su_76mm_field: 6 } }],
          hailar: [{ id: 'kwantung_hailar', name: '関東軍 ハイラル警備隊', owner: 'JP', category: 'infantry', manpower: 800, orgPct: 100, equipment: { type92_hmg: 6, type38_75mm: 6, horse: 60, jp_cavalry: 6 } }],
          andong: [{ id: 'kwantung_andong', name: '関東軍 安東警備隊', owner: 'JP', category: 'infantry', manpower: 600, orgPct: 100, equipment: { type92_hmg: 6, type38_75mm: 6, horse: 20 } }],
          urumqi: [{ id: 'sheng_shicai', name: '盛世才 新疆軍', owner: 'CN', category: 'infantry', manpower: 6000, orgPct: 88, equipment: { cn_82mm_mortar: 12, horse: 80, cn_cavalry: 8 } }],
          hami: [{ id: 'hami_guard', name: '新疆軍 哈密守備隊（盛世才政権）', owner: 'CN', category: 'infantry', manpower: 800, orgPct: 88, equipment: { cn_82mm_mortar: 4, horse: 30, cn_cavalry: 4 } }],
          kashgar: [{ id: 'kashgar_guard', name: '新疆軍 喀什守備隊（馬木提部含む）', owner: 'CN', category: 'infantry', manpower: 2400, orgPct: 84, equipment: { cn_82mm_mortar: 6, horse: 60, cn_cavalry: 6 } }], // 1934年7月入城の省軍400名＋馬木提部2,000名。所有・外交は迪化（盛世才）型でCN
          yining: [{ id: 'yining_guard', name: '新疆軍 伊寧守備隊（盛世才政権）', owner: 'CN', category: 'infantry', manpower: 600, orgPct: 88, equipment: { cn_82mm_mortar: 4, horse: 30, cn_cavalry: 4 } }],
          aksu: [{ id: 'aksu_guard', name: '新疆軍 阿克蘇守備隊（盛世才政権）', owner: 'CN', category: 'infantry', manpower: 400, orgPct: 86, equipment: { cn_82mm_mortar: 4, horse: 30, cn_cavalry: 4 } }],
          kuqa: [{ id: 'kuqa_guard', name: '新疆軍 庫車守備隊（盛世才政権）', owner: 'CN', category: 'infantry', manpower: 300, orgPct: 86, equipment: { cn_82mm_mortar: 4, horse: 30, cn_cavalry: 4 } }],
          hotan: [{ id: 'hotan_guard', name: '新疆軍 和田守備隊（盛世才政権）', owner: 'CN', category: 'infantry', manpower: 300, orgPct: 84, equipment: { cn_82mm_mortar: 4, horse: 30, cn_cavalry: 4 } }],
          tacheng: [{ id: 'tacheng_guard', name: '新疆軍 塔城守備隊（盛世才政権）', owner: 'CN', category: 'infantry', manpower: 300, orgPct: 86, equipment: { cn_82mm_mortar: 4, horse: 30, cn_cavalry: 4 } }],
          altay: [{ id: 'altay_guard', name: '新疆軍 阿勒泰守備隊（盛世才政権）', owner: 'CN', category: 'infantry', manpower: 200, orgPct: 84, equipment: { cn_82mm_mortar: 4, horse: 30, cn_cavalry: 4 } }],
          xining: [{ id: 'xining_guard', name: '馬家軍 西寧守備隊（馬歩芳）', owner: 'CN', category: 'infantry', manpower: 1200, orgPct: 88, equipment: { cn_82mm_mortar: 8, cn_type24_hmg: 4, horse: 60, cn_cavalry: 6 } }],
          hengyang: [{ id: 'he_jian', name: '何鍵 湖南軍（長沙・衡陽）', owner: 'CN', category: 'infantry', manpower: 7000, orgPct: 85, equipment: { cn_82mm_mortar: 24, cn_type24_hmg: 8, horse: 30 } }],
          yinchuan: [{ id: 'ma_hongkui', name: '馬鴻逵 寧夏軍', owner: 'CN', category: 'infantry', manpower: 5000, orgPct: 85, equipment: { cn_82mm_mortar: 12, horse: 120, cn_cavalry: 10 } }],
          shaoguan: [{ id: 'chen_jitang_shaoguan', name: '陳済棠 広東軍（粤北）', owner: 'CN', category: 'infantry', manpower: 4500, orgPct: 86, equipment: { cn_82mm_mortar: 18, cn_type24_hmg: 6, horse: 20 } }],
          dali: [{ id: 'long_yun_dali', name: '龍雲 雲南軍（大理）', owner: 'CN', category: 'infantry', manpower: 2700, orgPct: 84, equipment: { cn_82mm_mortar: 12, horse: 60 } }],
          baoshan: [{ id: 'long_yun_baoshan', name: '龍雲 雲南軍（保山・国境警備）', owner: 'CN', category: 'infantry', manpower: 800, orgPct: 82, equipment: { cn_82mm_mortar: 6, horse: 30 } }],
          baoji: [{ id: 'yang_hucheng_baoji', name: '楊虎城 陝西軍（宝鶏）', owner: 'CN', category: 'infantry', manpower: 2500, orgPct: 85, equipment: { cn_82mm_mortar: 12, horse: 40 } }],
          irkutsk: [{ id: 'su_siberian', name: 'シベリア軍管区（イルクーツク）', owner: 'SU', category: 'infantry', manpower: 12000, orgPct: 92, equipment: { su_maxim_hmg: 20, su_76mm_field: 20, su_bt5: 30, su_zis5_truck: 20, horse: 40 } }],
          ussuriysk: [{ id: 'su_ussuri', name: '沿海軍集団 ヴォロシーロフ分遣隊', owner: 'SU', category: 'infantry', manpower: 6000, orgPct: 95, equipment: { su_maxim_hmg: 16, su_76mm_field: 16, su_t26: 40, su_zis5_truck: 16 } }],
          // 南方守備隊の史実規模化（1935年平時正規軍ベース。1940〜41年動員総数は初期値に入れない）
          // KNIL正規約35,000のうち地図拠点へ約26,550を集約（残りは小哨所・内陸分散）。ジャワ集中・外島薄手の勾配を再現
          jakarta: [{ id: 'knil_west_java', name: 'KNIL 西ジャワ軍管区主力（バタビア）', owner: 'NL', category: 'infantry', manpower: 6600, orgPct: 92, equipment: { mannlicher_m95_set: 22, madsen_lmg: 18, vickers_m23_hmg: 10, stokes_brandt_81: 12, krupp_75_vd: 9, bofors_75_m21_mountain: 6, bofors_105_howitzer: 4, horse: 30, chevrolet_15t_truck: 14 } }],
          bandung: [{ id: 'knil_bandung_hq', name: '蘭印軍司令部・バンドン守備隊', owner: 'NL', category: 'infantry', manpower: 2500, orgPct: 92, equipment: { mannlicher_m95_set: 8, madsen_lmg: 6, vickers_m23_hmg: 4, stokes_brandt_81: 4, krupp_75_vd: 3, bofors_75_m21_mountain: 2, bofors_105_howitzer: 2, horse: 10, chevrolet_15t_truck: 6 } }],
          soerabaja: [{ id: 'knil_east_java', name: 'KNIL 東ジャワ軍管区（スラバヤ海軍基地守備含む）', owner: 'NL', category: 'infantry', manpower: 7800, orgPct: 92, equipment: { mannlicher_m95_set: 24, madsen_lmg: 18, vickers_m23_hmg: 12, stokes_brandt_81: 12, krupp_75_vd: 10, kust_150: 4, horse: 30, chevrolet_15t_truck: 16 } }],
          batavia: [{ id: 'knil_palembang', name: 'KNIL パレンバン石油・飛行場守備隊', owner: 'NL', category: 'infantry', manpower: 1100, orgPct: 90, equipment: { mannlicher_m95_set: 4, madsen_lmg: 5, vickers_m23_hmg: 3, kust_75: 2, chevrolet_15t_truck: 8 } }],
          bintan: [{ id: 'knil_bintan_guard', name: 'KNIL ビンタン島守備隊', owner: 'NL', category: 'infantry', manpower: 100, orgPct: 88, equipment: { mannlicher_m95_set: 2, madsen_lmg: 1, vickers_m23_hmg: 1 } }],
          medan: [{ id: 'knil_north_sumatra', name: 'KNIL 北スマトラ管区（メダン）', owner: 'NL', category: 'infantry', manpower: 900, orgPct: 88, equipment: { mannlicher_m95_set: 3, madsen_lmg: 4, schwarzlose_m12: 2, bofors_75_m21_mountain: 3, horse: 15 } }],
          padang: [{ id: 'knil_padang', name: 'KNIL パダン守備隊（西スマトラ）', owner: 'NL', category: 'infantry', manpower: 300, orgPct: 88, equipment: { mannlicher_m95_set: 1, madsen_lmg: 1, schwarzlose_m12: 1, bofors_75_m21_mountain: 1, horse: 5 } }],
          sabang: [{ id: 'knil_sabang_guard', name: 'KNIL サバン給炭港守備隊', owner: 'NL', category: 'infantry', manpower: 200, orgPct: 88, equipment: { mannlicher_m95_set: 2, madsen_lmg: 1, schwarzlose_m12: 1 } }],
          balikpapan: [{ id: 'knil_balikpapan', name: 'KNIL バリクパパン石油守備大隊', owner: 'NL', category: 'infantry', manpower: 900, orgPct: 90, equipment: { mannlicher_m95_set: 5, madsen_lmg: 5, vickers_m23_hmg: 3, kust_120: 3 } }],
          tarakan: [{ id: 'knil_tarakan', name: 'KNIL タラカン石油守備大隊', owner: 'NL', category: 'infantry', manpower: 900, orgPct: 90, equipment: { mannlicher_m95_set: 5, madsen_lmg: 5, vickers_m23_hmg: 3, kust_120: 4 } }],
          banjarmasin: [{ id: 'knil_banjarmasin', name: 'KNIL バンジャルマシン管区守備隊', owner: 'NL', category: 'infantry', manpower: 400, orgPct: 85, equipment: {} }],
          makassar: [{ id: 'knil_makassar', name: 'KNIL マカッサル守備隊', owner: 'NL', category: 'infantry', manpower: 700, orgPct: 88, equipment: { mannlicher_m95_set: 5, madsen_lmg: 4, schwarzlose_m12: 3 } }],
          menado: [{ id: 'knil_menado', name: 'KNIL メナド守備隊（郷土防衛含む）', owner: 'NL', category: 'infantry', manpower: 1000, orgPct: 82, equipment: {} }],
          kupang: [{ id: 'knil_kupang', name: 'KNIL クパン守備隊（民兵中心）', owner: 'NL', category: 'infantry', manpower: 300, orgPct: 80, equipment: {} }],
          ambon: [{ id: 'knil_ambon', name: 'KNIL アンボン守備隊（モルッカ）', owner: 'NL', category: 'infantry', manpower: 900, orgPct: 88, equipment: { mannlicher_m95_set: 5, madsen_lmg: 4, schwarzlose_m12: 3, kust_75: 2 } }],
          sorong: [{ id: 'knil_sorong', name: 'KNIL ソロン小守備隊', owner: 'NL', category: 'infantry', manpower: 100, orgPct: 85, equipment: {} }],
          manokwari: [{ id: 'knil_manokwari', name: 'KNIL マノクワリ小守備隊', owner: 'NL', category: 'infantry', manpower: 50, orgPct: 85, equipment: {} }],
          ternate: [{ id: 'knil_ternate', name: 'KNIL テルナテ小守備隊', owner: 'NL', category: 'infantry', manpower: 100, orgPct: 85, equipment: { mannlicher_m95_set: 1, madsen_lmg: 1 } }],
          // 仏印軍は1939年初頭約30,000（歩兵29個大隊）。地図拠点へ25,000を集約し、トンキン・コーチシナへ重心を置く
          hanoi: [{ id: 'fr_tonkin_div', name: '仏印軍 トンキン師団（ハノイ司令部）', owner: 'FR', category: 'infantry', manpower: 6500, orgPct: 92, equipment: { fr_rifle_set: 18, fr_fm2429: 14, fr_hotchkiss_m1914: 8, fr_81_mortar: 10, fr_75_mountain: 8, fr_105_mountain: 5, fr_renault_ft: 6, fr_white_laffly: 4, horse: 25, fr_renault_truck: 10 } }],
          lang_son: [{ id: 'fr_lang_son', name: '仏印軍 諒山国境守備隊', owner: 'FR', category: 'infantry', manpower: 1500, orgPct: 92, equipment: { fr_rifle_set: 4, fr_fm2429: 3, fr_hotchkiss_m1914: 2, fr_81_mortar: 2, fr_75_mountain: 2, fr_105_mountain: 1, horse: 5, fr_renault_truck: 2 } }],
          haiphong: [{ id: 'fr_haiphong_garrison', name: '仏印軍 ハイフォン要港守備隊（沿岸砲群含む）', owner: 'FR', category: 'infantry', manpower: 3000, orgPct: 92, equipment: { fr_rifle_set: 8, fr_fm2429: 7, fr_hotchkiss_m1914: 4, fr_81_mortar: 4, fr_75_mountain: 4, fr_105_mountain: 2, fr_138_coastal: 2, horse: 10, fr_renault_truck: 4 } }],
          saigon: [{ id: 'fr_cochinchina_div', name: '仏印軍 コーチシナ師団（サイゴン司令部）', owner: 'FR', category: 'infantry', manpower: 6400, orgPct: 92, equipment: { fr_rifle_set: 21, fr_fm2429: 16, fr_hotchkiss_m1914: 10, fr_81_mortar: 10, fr_75_mountain: 8, fr_75_m1897: 7, fr_240_coastal: 3, fr_renault_ft: 6, fr_white_laffly: 4, horse: 26, fr_renault_truck: 14 } }],
          cam_ranh: [{ id: 'fr_cam_ranh_garrison', name: '仏印軍 カムラン湾泊地守備隊', owner: 'FR', category: 'infantry', manpower: 400, orgPct: 90, equipment: { fr_rifle_set: 3, fr_fm2429: 2, fr_hotchkiss_m1914: 2, fr_81_mortar: 2, fr_75_mountain: 2, fr_75_m1897: 1, fr_138_coastal: 2, horse: 4, fr_renault_truck: 2 } }],
          phnom_penh: [{ id: 'fr_cambodia_bde', name: '仏印軍 カンボジア守備隊（プノンペン）', owner: 'FR', category: 'infantry', manpower: 1200, orgPct: 88, equipment: { fr_rifle_set: 8, fr_fm2429: 6, fr_hotchkiss_m1914: 4, fr_65_mountain: 4, horse: 20 } }],
          da_nang: [{ id: 'fr_annam_bde', name: '仏印軍 アンナム旅団（フエ・トゥーラン集約）', owner: 'FR', category: 'infantry', manpower: 3000, orgPct: 90, equipment: { fr_rifle_set: 10, fr_fm2429: 8, fr_hotchkiss_m1914: 6, fr_65_mountain: 6, horse: 17 } }],
          qui_nhon: [{ id: 'fr_qui_nhon', name: '仏印軍 クイニョン守備隊', owner: 'FR', category: 'infantry', manpower: 500, orgPct: 90, equipment: { fr_rifle_set: 2, fr_fm2429: 2, horse: 3 } }],
          vientiane: [{ id: 'fr_laos_south', name: '仏印軍 ラオス守備隊（ヴィエンチャン）', owner: 'FR', category: 'infantry', manpower: 1100, orgPct: 85, equipment: { fr_rifle_set: 4, fr_fm2429: 4, fr_65_mountain: 3, horse: 14 } }],
          savannakhet: [{ id: 'fr_laos_central', name: '仏印軍 サワンナケート守備隊（ラオス中南部）', owner: 'FR', category: 'infantry', manpower: 400, orgPct: 85, equipment: { fr_rifle_set: 2, fr_fm2429: 1, fr_65_mountain: 1, horse: 6 } }],
          luang_prabang: [{ id: 'fr_laos_north', name: '仏印軍 北ラオス小守備隊', owner: 'FR', category: 'infantry', manpower: 700, orgPct: 82, equipment: {} }],
          zhanjiang: [{ id: 'fr_guangzhouwan', name: '仏印軍 広州湾租借地守備隊', owner: 'FR', category: 'infantry', manpower: 300, orgPct: 88, equipment: {} }],
          // シャム陸軍は1935年平時推定25,000〜30,000（再建・増強中）。地図拠点へ16,900を集約（改称は1939年）。南部ハジャイは1939〜40年まで薄手
          bangkok: [{ id: 'th_bangkok_cmd', name: 'シャム王国陸軍 バンコク司令部主力（近衛・砲兵・装甲集約）', owner: 'TH', category: 'infantry', manpower: 8100, orgPct: 94, equipment: { th_rifle_set: 28, th_madsen_lmg: 22, th_vickers_hmg: 12, th_81_mortar: 12, th_bofors_75_mountain: 16, th_krupp_105_howitzer: 8, th_vickers_6ton: 12, th_carden_loyd: 12, horse: 30, th_truck: 24 } }],
          khorat: [{ id: 'th_khorat_cmd', name: 'シャム王国陸軍 東北方面（コラート）', owner: 'TH', category: 'infantry', manpower: 3500, orgPct: 92, equipment: { th_rifle_set: 14, th_madsen_lmg: 10, th_vickers_hmg: 6, th_81_mortar: 6, th_bofors_75_mountain: 8, th_vickers_6ton: 4, horse: 30, th_truck: 10 } }],
          chiang_mai: [{ id: 'th_north_cmd', name: 'シャム王国陸軍 北部方面（チェンマイ集約）', owner: 'TH', category: 'infantry', manpower: 2500, orgPct: 92, equipment: { th_rifle_set: 10, th_madsen_lmg: 8, th_vickers_hmg: 4, th_bofors_75_mountain: 6, horse: 30 } }],
          kanchanaburi: [{ id: 'th_west_cmd', name: 'シャム王国陸軍 西部方面（カンチャナブリ集約）', owner: 'TH', category: 'infantry', manpower: 1500, orgPct: 90, equipment: { th_rifle_set: 6, th_madsen_lmg: 4, th_vickers_hmg: 2, th_bofors_75_mountain: 4, horse: 20 } }],
          nakhon_si_thammarat: [{ id: 'th_nakhon_guard', name: 'シャム王国陸軍 ナコンシータマラート守備隊', owner: 'TH', category: 'infantry', manpower: 300, orgPct: 88, equipment: { th_rifle_set: 3, th_madsen_lmg: 2 } }],
          hat_yai: [{ id: 'th_south_guard', name: 'シャム王国陸軍 南部警備隊（ハジャイ、1935年は薄手）', owner: 'TH', category: 'infantry', manpower: 400, orgPct: 88, equipment: { th_rifle_set: 4, th_madsen_lmg: 2 } }],
          takao_tw: [{ id: 'taiwan_mixed_bde', name: '台湾混成旅団（高雄）', owner: 'JP', category: 'infantry', manpower: 2000, orgPct: 100, equipment: { type92_hmg: 8, type38_75mm: 12, horse: 20, type94_truck: 5 } }],
          taipei: [{ id: 'taiwan_army_hq', name: '台湾軍司令部・歩兵第1連隊（台北）', owner: 'JP', category: 'infantry', manpower: 2500, orgPct: 100, equipment: { type92_hmg: 4, type38_75mm: 6, horse: 10, type94_truck: 3 } }],
          // 内地常備師団: 常備17個師団のうち1935年1月に内地在駐の12個（近衛・第1・2・4・5・6・8・9・10・11・12・14）。第3・7・16は関東軍、第19・20は朝鮮軍として派遣中
          tokyo: [{ id: 'home_guards', name: '近衛師団（東京）', owner: 'JP', category: 'infantry', manpower: 7000, orgPct: 100, equipment: { type92_hmg: 14, type91_10cm: 14, type38_75mm: 21, horse: 35, type94_truck: 14 } }, { id: 'home_1div', name: '第1師団（東京）', owner: 'JP', category: 'infantry', manpower: 7000, orgPct: 100, equipment: { type92_hmg: 14, type91_10cm: 14, type38_75mm: 21, horse: 35, type94_truck: 10 } }, { id: 'home_14div', name: '第14師団（宇都宮）', owner: 'JP', category: 'infantry', manpower: 7000, orgPct: 100, equipment: { type92_hmg: 14, type91_10cm: 14, type38_75mm: 21, horse: 35 } }, { id: 'tank_2reg', name: '戦車第2連隊（習志野・東京集約）', owner: 'JP', category: 'armor', manpower: 900, orgPct: 100, equipment: { type89_iro: 24, type95_hago: 4, type94_truck: 12 } }],
          sendai: [{ id: 'home_2div', name: '第2師団（仙台）', owner: 'JP', category: 'infantry', manpower: 7000, orgPct: 100, equipment: { type92_hmg: 14, type91_10cm: 14, type38_75mm: 21, horse: 35 } }],
          osaka: [{ id: 'home_4div', name: '第4師団（大阪）', owner: 'JP', category: 'infantry', manpower: 7000, orgPct: 100, equipment: { type92_hmg: 14, type91_10cm: 14, type38_75mm: 21, horse: 35, type94_truck: 10 } }, { id: 'home_10div', name: '第10師団（姫路）', owner: 'JP', category: 'infantry', manpower: 7000, orgPct: 100, equipment: { type92_hmg: 14, type91_10cm: 14, type38_75mm: 21, horse: 35 } }],
          hiroshima: [{ id: 'home_5div', name: '第5師団（広島）', owner: 'JP', category: 'infantry', manpower: 7000, orgPct: 100, equipment: { type92_hmg: 14, type91_10cm: 14, type38_75mm: 21, horse: 35 } }],
          kitakyushu: [{ id: 'home_12div', name: '第12師団（久留米）', owner: 'JP', category: 'infantry', manpower: 7000, orgPct: 100, equipment: { type92_hmg: 14, type91_10cm: 14, type38_75mm: 21, horse: 35 } }, { id: 'tank_1reg', name: '戦車第1連隊（久留米）', owner: 'JP', category: 'armor', manpower: 900, orgPct: 100, equipment: { type89_iro: 24, type95_hago: 4, type94_truck: 12 } }],
          takamatsu: [{ id: 'home_11div', name: '第11師団（善通寺）', owner: 'JP', category: 'infantry', manpower: 7000, orgPct: 100, equipment: { type92_hmg: 14, type91_10cm: 14, type38_75mm: 21, horse: 35 } }],
          kumamoto: [{ id: 'home_6div', name: '第6師団（熊本）', owner: 'JP', category: 'infantry', manpower: 7000, orgPct: 100, equipment: { type92_hmg: 14, type91_10cm: 14, type38_75mm: 21, horse: 35 } }],
          kanazawa: [{ id: 'home_9div', name: '第9師団（金沢）', owner: 'JP', category: 'infantry', manpower: 7000, orgPct: 100, equipment: { type92_hmg: 14, type91_10cm: 14, type38_75mm: 21, horse: 35 } }],
          asahikawa: [{ id: 'home_7div_depot', name: '留守第7師団（旭川・本隊は満州派遣中）', owner: 'JP', category: 'infantry', manpower: 1500, orgPct: 100, equipment: { type92_hmg: 4, type38_75mm: 6, horse: 20, jp_cavalry: 2 } }],
          aomori: [{ id: 'home_8div', name: '第8師団（弘前）', owner: 'JP', category: 'infantry', manpower: 7000, orgPct: 100, equipment: { type92_hmg: 14, type91_10cm: 14, type38_75mm: 21, horse: 35 } }],
          hakodate: [{ id: 'hakodate_guard', name: '函館要塞警備隊', owner: 'JP', category: 'infantry', manpower: 600, orgPct: 100, equipment: { type92_hmg: 6, type91_10cm: 4 } }],
          akita: [{ id: 'akita_guard', name: '秋田警備隊', owner: 'JP', category: 'infantry', manpower: 400, orgPct: 100, equipment: { type92_hmg: 4 } }],
          kyoto: [{ id: 'kyoto_guard', name: '京都警備隊（第16師団留守部隊）', owner: 'JP', category: 'infantry', manpower: 800, orgPct: 100, equipment: { type92_hmg: 6, type38_75mm: 6 } }],
          kobe: [{ id: 'kobe_guard', name: '神戸警備隊', owner: 'JP', category: 'infantry', manpower: 1000, orgPct: 100, equipment: { type92_hmg: 8, type91_10cm: 4 } }],
          okayama: [{ id: 'okayama_guard', name: '岡山警備隊', owner: 'JP', category: 'infantry', manpower: 500, orgPct: 100, equipment: { type92_hmg: 4 } }],
          moji: [{ id: 'moji_guard', name: '門司・下関要塞警備隊', owner: 'JP', category: 'infantry', manpower: 800, orgPct: 100, equipment: { type92_hmg: 6, type91_10cm: 6 } }],
          nagasaki: [{ id: 'nagasaki_guard', name: '長崎要塞警備隊', owner: 'JP', category: 'infantry', manpower: 800, orgPct: 100, equipment: { type92_hmg: 6, type91_10cm: 4 } }],
          sapporo: [{ id: 'sapporo_guard', name: '札幌警備隊', owner: 'JP', category: 'infantry', manpower: 600, orgPct: 100, equipment: { type92_hmg: 4 } }],
          kure: [{ id: 'kure_guard', name: '呉鎮守府警備隊', owner: 'JP', category: 'infantry', manpower: 1200, orgPct: 100, equipment: { type92_hmg: 8, type91_10cm: 4 } }],
          hefei: [{ id: 'cn_hefei_guard', name: '国民革命軍 合肥警備隊', owner: 'CN', category: 'infantry', manpower: 1400, orgPct: 84, equipment: { cn_82mm_mortar: 8, cn_type24_hmg: 4 } }],
          bengbu: [{ id: 'cn_bengbu_guard', name: '国民革命軍 蚌埠警備隊', owner: 'CN', category: 'infantry', manpower: 800, orgPct: 84, equipment: { cn_82mm_mortar: 4, cn_type24_hmg: 2 } }],
          sasebo: [{ id: 'sasebo_guard', name: '佐世保鎮守府警備隊', owner: 'JP', category: 'infantry', manpower: 2100, orgPct: 100, equipment: { type92_hmg: 10, type91_10cm: 4, type94_truck: 6 } }],
          saiki: [{ id: 'saiki_guard', name: '佐伯海軍航空隊警備隊', owner: 'JP', category: 'infantry', manpower: 300, orgPct: 100, equipment: { type92_hmg: 2 } }],
          kagoshima: [{ id: 'kagoshima_guard', name: '鹿児島警備隊', owner: 'JP', category: 'infantry', manpower: 300, orgPct: 100, equipment: { type92_hmg: 2 } }],
          amami_oshima: [{ id: 'amami_guard', name: '奄美大島要塞警備隊', owner: 'JP', category: 'infantry', manpower: 200, orgPct: 100, equipment: { type92_hmg: 2 } }],
          niigata: [{ id: 'niigata_guard', name: '新潟警備隊', owner: 'JP', category: 'infantry', manpower: 500, orgPct: 100, equipment: { type92_hmg: 4 } }],
          busan: [{ id: 'busan_fortress', name: '鎮海湾要塞・馬山重砲兵大隊', owner: 'JP', category: 'infantry', manpower: 1200, orgPct: 100, equipment: { type92_hmg: 8, type91_10cm: 8 } }],
          pyongyang: [{ id: 'korea_77reg', name: '歩兵第77連隊・第39旅団（平壌）', owner: 'JP', category: 'infantry', manpower: 2500, orgPct: 100, equipment: { type92_hmg: 10, type91_10cm: 8, type38_75mm: 12, horse: 20 } }],
          incheon: [{ id: 'incheon_guard', name: '仁川警備隊', owner: 'JP', category: 'infantry', manpower: 300, orgPct: 100, equipment: { type92_hmg: 4 } }],
          daejeon: [{ id: 'daejeon_guard', name: '大田駐屯（歩兵第80連隊第3大隊）', owner: 'JP', category: 'infantry', manpower: 700, orgPct: 100, equipment: { type92_hmg: 4 } }],
          daegu: [{ id: 'daegu_guard', name: '大邱駐屯（歩兵第80連隊）', owner: 'JP', category: 'infantry', manpower: 1500, orgPct: 100, equipment: { type92_hmg: 6 } }],
          jeonju: [{ id: 'jeonju_guard', name: '全州警備隊', owner: 'JP', category: 'infantry', manpower: 300, orgPct: 100, equipment: { type92_hmg: 4 } }],
          gwangju: [{ id: 'gwangju_guard', name: '光州警備隊', owner: 'JP', category: 'infantry', manpower: 250, orgPct: 100, equipment: { type92_hmg: 2 } }],
          mokpo: [{ id: 'mokpo_guard', name: '木浦憲兵・警察警備（湖南線終点・港湾警備）', owner: 'JP', category: 'infantry', manpower: 150, orgPct: 100, equipment: {} }],
          naha: [{ id: 'naha_guard', name: '沖縄警備隊（那覇・中城湾）', owner: 'JP', category: 'infantry', manpower: 800, orgPct: 100, equipment: { type92_hmg: 4, type38_75mm: 4 } }],
          miyako: [{ id: 'miyako_police', name: '宮古島警察・行政警備', owner: 'JP', category: 'infantry', manpower: 50, orgPct: 70, equipment: {} }],
          ishigaki: [{ id: 'ishigaki_police', name: '石垣島警察・行政警備', owner: 'JP', category: 'infantry', manpower: 50, orgPct: 70, equipment: {} }],
          wonsan: [{ id: 'wonsan_guard', name: '元山要塞警備隊', owner: 'JP', category: 'infantry', manpower: 600, orgPct: 100, equipment: { type92_hmg: 6, type91_10cm: 4 } }],
          hamhung: [{ id: 'hamhung_guard', name: '咸興駐屯（歩兵第74連隊）', owner: 'JP', category: 'infantry', manpower: 1800, orgPct: 100, equipment: { type92_hmg: 4 } }],
          rajin: [{ id: 'rajin_guard', name: '北鮮国境警備隊（羅津）', owner: 'JP', category: 'infantry', manpower: 400, orgPct: 100, equipment: { type92_hmg: 6, type91_10cm: 4 } }],
          sinuiju: [{ id: 'sinuiju_guard', name: '新義州警備隊', owner: 'JP', category: 'infantry', manpower: 600, orgPct: 100, equipment: { type92_hmg: 6, type38_75mm: 6 } }],
          // 英印軍（1935年平時。地図拠点へ集約し、藩王国軍は小規模）
          delhi: [{ id: 'uk_delhi_cmd', name: '英印軍 デリー地区司令部（近衛・砲兵集約）', owner: 'UK', category: 'infantry', manpower: 6000, orgPct: 94, equipment: { uk_lee_enfield_set: 20, uk_vickers_berthier: 16, uk_vickers_mmg: 10, uk_3in_mortar: 12, uk_18pdr: 12, horse: 40, uk_morris_truck: 16 } }],
          calcutta: [{ id: 'uk_calcutta_cmd', name: '英印軍 ベンガル地区（カルカッタ）', owner: 'UK', category: 'infantry', manpower: 6600, orgPct: 94, equipment: { uk_lee_enfield_set: 18, uk_vickers_berthier: 16, uk_vickers_mmg: 10, uk_3in_mortar: 10, uk_18pdr: 12, horse: 30, uk_morris_truck: 16 } }],
          chittagong: [{ id: 'uk_chittagong_guard', name: '英印軍 チッタゴン港守備隊', owner: 'UK', category: 'infantry', manpower: 350, orgPct: 92, equipment: { uk_lee_enfield_set: 3, uk_vickers_berthier: 2, uk_3in_mortar: 2 } }],
          nikolaevsk: [{ id: 'su_nikolaevsk_guard', name: 'ソ連軍 ニコラエフスク守備隊', owner: 'SU', category: 'infantry', manpower: 800, orgPct: 95, equipment: { su_maxim_hmg: 9, su_76mm_field: 10 } }],
          okha: [{ id: 'su_okha_guard', name: 'ソ連国境警備隊 オハ油田分遣隊', owner: 'SU', category: 'infantry', manpower: 150, orgPct: 92, equipment: { su_maxim_hmg: 2 } }],
          penang: [{ id: 'uk_penang_guard', name: '英軍 ペナン要塞守備隊', owner: 'UK', category: 'infantry', manpower: 900, orgPct: 94, equipment: { uk_lee_enfield_set: 4, uk_vickers_mmg: 2, uk_3in_mortar: 3 } }],
          alor_setar: [{ id: 'uk_alor_setar_guard', name: 'ケダー州軍・アロースター警備隊', owner: 'UK', category: 'infantry', manpower: 100, orgPct: 90, equipment: { uk_lee_enfield_set: 2 } }],
          zamboanga: [{ id: 'us_zamboanga_guard', name: '比島軍 サンボアンガ守備隊', owner: 'US', category: 'infantry', manpower: 600, orgPct: 90, equipment: {} }],
          jolo: [{ id: 'us_jolo_guard', name: '比島警察隊 ホロ島分遣隊', owner: 'US', category: 'infantry', manpower: 200, orgPct: 88, equipment: {} }],
          dimapur: [{ id: 'uk_dimapur_guard', name: 'アッサム・ライフルズ ディマプル分遣隊', owner: 'UK', category: 'infantry', manpower: 50, orgPct: 90, equipment: { uk_lee_enfield_set: 1 } }],
          bombay: [{ id: 'uk_bombay_cmd', name: '英印軍 ボンベイ地区（プーナ集約）', owner: 'UK', category: 'infantry', manpower: 6000, orgPct: 94, equipment: { uk_lee_enfield_set: 20, uk_vickers_berthier: 16, uk_vickers_mmg: 10, uk_3in_mortar: 10, uk_37in_mountain: 10, horse: 30, uk_morris_truck: 16 } }],
          madras: [{ id: 'uk_madras_cmd', name: '英印軍 マドラス地区', owner: 'UK', category: 'infantry', manpower: 5000, orgPct: 92, equipment: { uk_lee_enfield_set: 18, uk_vickers_berthier: 14, uk_vickers_mmg: 8, uk_18pdr: 8, horse: 30 } }],
          karachi: [{ id: 'uk_karachi_guard', name: '英印軍 カラチ守備隊', owner: 'UK', category: 'infantry', manpower: 3500, orgPct: 92, equipment: { uk_lee_enfield_set: 14, uk_vickers_berthier: 10, uk_vickers_mmg: 6, uk_37in_mountain: 8, horse: 20, uk_morris_truck: 8 } }],
          lahore: [{ id: 'uk_lahore_dist', name: '英印軍 ラホール地区（パンジャーブ）', owner: 'UK', category: 'infantry', manpower: 8000, orgPct: 94, equipment: { uk_lee_enfield_set: 24, uk_vickers_berthier: 18, uk_vickers_mmg: 12, uk_3in_mortar: 12, uk_37in_mountain: 12, horse: 80, uk_morris_truck: 16 } }],
          singapore: [{ id: 'uk_malaya_cmd', name: '英軍 マレー司令部（シンガポール要塞）', owner: 'UK', category: 'infantry', manpower: 3500, orgPct: 92, equipment: { uk_lee_enfield_set: 14, uk_vickers_mmg: 8, uk_lewis_lmg: 10, uk_15in_coastal: 2, uk_92in_coastal: 3, uk_6in_coastal: 4 } }],
          hong_kong: [{ id: 'uk_hongkong_cmd', name: '英軍 香港守備隊（要塞砲兵含む）', owner: 'UK', category: 'infantry', manpower: 2500, orgPct: 92, equipment: { uk_lee_enfield_set: 10, uk_vickers_mmg: 6, uk_lewis_lmg: 8, uk_92in_coastal: 2, uk_6in_coastal: 4 } }],
          rangoon: [{ id: 'uk_burma_cmd', name: '英印軍 ビルマ地区（ラングーン）', owner: 'UK', category: 'infantry', manpower: 2500, orgPct: 90, equipment: { uk_lee_enfield_set: 12, uk_vickers_berthier: 10, uk_vickers_mmg: 6, uk_37in_mountain: 6, horse: 20 } }],
          colombo: [{ id: 'uk_ceylon_cmd', name: '英軍 セイロン司令部（コロンボ）', owner: 'UK', category: 'infantry', manpower: 2500, orgPct: 92, equipment: { uk_lee_enfield_set: 10, uk_vickers_mmg: 6, uk_92in_coastal: 3, uk_6in_coastal: 4 } }],
          trincomalee: [{ id: 'uk_trinco_guard', name: '英軍 トリンコマリー要塞守備隊', owner: 'UK', category: 'infantry', manpower: 1500, orgPct: 92, equipment: { uk_lee_enfield_set: 6, uk_vickers_mmg: 4, uk_6in_coastal: 4 } }],
          // 豪州軍（1935年は市民軍中心・常備は小規模。大都市集約は市民軍を含む）
          sydney: [{ id: 'au_sydney_cmd', name: '豪州軍 東部司令部（シドニー市民軍集約）', owner: 'AU', category: 'infantry', manpower: 5900, orgPct: 88, equipment: { au_lee_enfield_set: 20, au_vickers_mmg: 10, horse: 30, au_ford_truck: 16 } }],
          melbourne: [{ id: 'au_melbourne_cmd', name: '豪州軍 南部司令部（メルボルン市民軍集約）', owner: 'AU', category: 'infantry', manpower: 6000, orgPct: 88, equipment: { au_lee_enfield_set: 20, au_vickers_mmg: 10, horse: 30, au_ford_truck: 16 } }],
          brisbane: [{ id: 'au_brisbane_cmd', name: '豪州軍 北部司令部（ブリスベン市民軍集約）', owner: 'AU', category: 'infantry', manpower: 4000, orgPct: 88, equipment: { au_lee_enfield_set: 14, au_vickers_mmg: 6, horse: 20, au_ford_truck: 8 } }],
          perth: [{ id: 'au_perth_cmd', name: '豪州軍 西部司令部（パース市民軍集約）', owner: 'AU', category: 'infantry', manpower: 3000, orgPct: 88, equipment: { au_lee_enfield_set: 10, au_vickers_mmg: 4, horse: 20 } }],
          auckland: [{ id: 'nz_auckland_cmd', name: 'NZ軍 北部軍管区（オークランド市民軍集約）', owner: 'AU', category: 'infantry', manpower: 3000, orgPct: 88, equipment: { au_lee_enfield_set: 10, au_vickers_mmg: 4, horse: 20 } }],
          wellington: [{ id: 'nz_wellington_cmd', name: 'NZ軍 司令部（ウェリントン市民軍集約）', owner: 'AU', category: 'infantry', manpower: 2500, orgPct: 88, equipment: { au_lee_enfield_set: 8, au_vickers_mmg: 4, horse: 20 } }],
          // 全拠点規模点検（2026-12-25）: 汎用プリセットの過大・過小是正
          lashio: [{ id: 'uk_lashio_guard', name: 'ビルマ辺境警備隊 ラシオ分遣隊', owner: 'UK', category: 'infantry', manpower: 300, orgPct: 88, equipment: { uk_lee_enfield_set: 2 } }],
          ipoh: [{ id: 'uk_ipoh_guard', name: 'マレー連合州軍 イポー警備隊', owner: 'UK', category: 'infantry', manpower: 400, orgPct: 88, equipment: { uk_lee_enfield_set: 2 } }],
          myitkyina: [{ id: 'uk_myitkyina_guard', name: 'ビルマ辺境警備隊 ミートキーナ分遣隊', owner: 'UK', category: 'infantry', manpower: 300, orgPct: 88, equipment: { uk_lee_enfield_set: 2 } }],
          baguio: [{ id: 'us_baguio_guard', name: '米陸軍 キャンプ・ジョン・ヘイ分遣隊', owner: 'US', category: 'infantry', manpower: 200, orgPct: 92, equipment: {} }],
          manila: [{ id: 'us_manila_cmd', name: '米陸軍 フィリピン部門・比島偵察隊集約（マニラ）', owner: 'US', category: 'infantry', manpower: 2700, orgPct: 94, equipment: {} }],
          pearl_harbor: [{ id: 'us_hawaii_cmd', name: '米陸軍 ハワイ部門（オアフ島）', owner: 'US', category: 'infantry', manpower: 2800, orgPct: 94, equipment: {} }],
          komsomolsk: [{ id: 'su_komsomolsk_guard', name: 'ソ連軍 コムソモリスク建設地警備隊', owner: 'SU', category: 'infantry', manpower: 1000, orgPct: 90, equipment: { su_maxim_hmg: 4 } }]
        };
        if (is1935 && HIST1935[id]) return HIST1935[id];
        if (owner === 'JP') {
          if (is1935 && ['tinian','rota','yap','ponape','kusaie','jaluit','truk','saipan','palau','majuro','roi_namur','woleai','peleliu'].includes(id)) {
            // 委任統治条項で軍事基地設置禁止。1935年は南洋庁の文民行政と警察のみ（基地化は1936〜37年以降）
            const mp = { tinian: 50, rota: 50, yap: 50, ponape: 100, kusaie: 50, jaluit: 50, truk: 50, saipan: 100, palau: 150, majuro: 0, roi_namur: 0, woleai: 0, peleliu: 0 }[id];
            if (mp === 0) return []; // 常駐行政・警察なし（1935年）
            return [{ id: `${id}_garrison`, name: `${short}南洋庁警察・行政警備`, owner: 'JP', category: 'infantry', manpower: mp, orgPct: 70, equipment: {} }];
          }
          if (is1935 && id === 'dalian') return [{ id: `${id}_garrison`, name: '関東軍 大連・旅順警備隊', owner: 'JP', category: 'infantry', manpower: 2500, orgPct: 100, equipment: { type92_hmg: 12, type91_10cm: 8, type94_truck: 6 } },
            { id: 'man_dalian_guard', name: '満州国軍 営口方面沿岸警備隊（大連に集約）', owner: 'MAN', category: 'infantry', manpower: 1500, orgPct: 86, equipment: { man_liao13_rifle_set: 6, man_type11_lmg: 4, man_type3_hmg: 4, man_type38_75mm_field: 4, horse: 20 } }];
          if (id === 'amami_oshima') return [{ id: `${id}_garrison`, name: '奄美大島要塞警備隊', owner: 'JP', category: 'infantry', manpower: 200, orgPct: 100, equipment: { type92_hmg: 2 } }]; // 1941年も小守備（1935年はHIST1935）
          // 日本本土7拠点追加（2027-01-01）: 地方都市の小守備（汎用900名にしない）
          const JP_SMALL_2027 = { hamamatsu: 800, matsuyama: 500, miyazaki: 300, kushiro: 400, obihiro: 400, wakkanai: 300, rumoi: 200, gangneung: 300, kochi: 300, matsue: 300, nagano: 300, abashiri: 200, nemuro: 200, minamitorishima: 50 }; // 江陵は第1候補群、残り18件の日本本土5件・南鳥島（2027-01-01）
          if (JP_SMALL_2027[id]) return [{ id: `${id}_garrison`, name: `${short}守備・設営隊`, owner: 'JP', category: 'infantry', manpower: JP_SMALL_2027[id], orgPct: 100, equipment: is1935 ? { type92_hmg: 4, type94_truck: 2 } : { type92_hmg: 4, type96_25mm: 4 } }];
          return is1935 && ['busan', 'keijo'].includes(id)
            ? [{ id: `${id}_garrison`, name: id === 'busan' ? '釜山・鎮海要塞警備隊' : `${short}駐屯師団`, owner: 'JP', category: 'infantry', manpower: 3200, orgPct: 100, equipment: { type92_hmg: 16, type91_10cm: 12, type94_truck: 8 } }]
            : [{ id: `${id}_garrison`, name: `${short}守備・設営隊`, owner: 'JP', category: 'infantry', manpower: portLv >= 4 ? 2400 : 900, orgPct: 100, equipment: is1935 ? { type92_hmg: 10, type91_10cm: 4, type94_truck: 6 } : { type92_hmg: 10, type96_25mm: 8, daihatsu_lc: 6 } }];
        }
        const presets = {
          CN:  [`国民革命軍 ${short}警備師団`, portLv >= 2 || tier === 1 ? 3600 : 2200, 84, { cn_82mm_mortar: 12, cn_type24_hmg: 6 }],
          CCP: [`紅軍 ${short}守備隊`, 1800, 90, { ccp_rifle_set: 24, ccp_lmg: 6, ccp_82mm_mortar: 4, ccp_pack_horse: 10 }],
          FR:  [`仏印軍 ${short}守備隊`, portLv >= 4 ? 1800 : 1200, 95, { fr_rifle_set: 6, fr_fm2429: 5, fr_hotchkiss_m1914: 3 }],
          UK:  [`英軍 ${short}守備隊`, portLv >= 4 ? 1800 : 1000, 94, { uk_lee_enfield_set: 6, uk_vickers_mmg: 3, uk_3in_mortar: 4 }],
          NL:  [`蘭印軍 ${short}守備隊`, portLv >= 4 ? 1600 : 900, 90, { mannlicher_m95_set: 6, madsen_lmg: 5, vickers_m23_hmg: 3 }],
          // 満州国軍は混成旅（1,500〜2,400名級）の集約として4,200名。装備は1935年の
          // 混成（遼十三式＋三八式＋十一年式＋三年式＋十年式＋7cm迫撃砲＋遼十四式／
          // 三八式野砲＋騎兵＋軍馬）。重機関銃は三年式、火砲は75mm級が標準。
          MAN: [`満州国軍 ${short}警備旅団`, 4300, 85, { man_liao13_rifle_set: 10, man_type38_rifle_set: 10, man_type11_lmg: 8, man_type3_hmg: 8, man_type10_grenade_discharger: 6, man_70mm_mortar: 6, man_liao14_mountain_gun: 4, man_type38_75mm_field: 4, man_type41_mountain_gun: 4, horse: 50, man_cavalry: 6 }],
          SU:  [`ソ連軍 ${short}守備隊`, portLv >= 4 ? 4000 : 2500, 95, { su_maxim_hmg: 12, su_76mm_field: 12 }]
        };
        const SMALL_GARRISON_1935 = { benxi: 800, fuxin: 600, jixi: 600, heihe: 400, manzhouli: 600, ulanhot: 400, siping: 800, liaoyang: 800, suifenhe: 400, sorong: 100, puerto_princesa: 200, legazpi: 300, kuching: 300, miri: 200, sandakan: 200, luang_prabang: 300, vientiane: 400, kanchanaburi: 400, hat_yai: 400, kupang: 400, ambon: 900, bougainville: 50, tulagi: 100, admiralty: 50, kavieng: 50, tarawa: 50, suva: 500, apia: 50, noumea: 600, lae: 100, wewak: 50, hollandia: 50, madang: 50, guam: 250, townsville: 250, rabaul: 50, port_moresby: 150, ahmedabad: 800, nagpur: 1200, hyderabad: 1500, bangalore: 1200, dibrugarh: 600, imphal: 400, adelaide: 1800, canberra: 400, hobart: 600, cairns: 250, thursday_island: 50, rockhampton: 600, newcastle_au: 1200, fremantle: 800, broome: 200, port_hedland: 200, christchurch: 1200, buin: 50, nauru: 50, biak: 50, morotai: 50, pago_pago: 100, kota_bharu: 100, songkhla: 100, prachuap: 200, chumphon: 100, akyab: 300, clark: 800, lingayen: 100, kendari: 100, pontianak: 300, kuala_lumpur: 600, manila: 1200, aitape: 50, finschhafen: 50, merauke: 100, yenangyaung: 100, pekanbaru: 100, kalewa: 50, kuantan: 100, pattani: 200, tavoy: 200, aparri: 100, tacloban: 100, semarang: 600, bali: 200, mandalay: 950, moulmein: 800, cebu: 700, toungoo: 700, meiktila: 300, labuan: 100, jesselton: 100, port_blair: 100, los_angeles: 600, portland: 400, sitka: 100, seattle: 1300, san_diego: 1200, phoenix: 100, salt_lake_city: 200, anchorage: 100, fairbanks: 100, sacramento: 300, bakersfield: 50, boise: 50, spokane: 100, reno: 50, las_vegas: 50, magadan: 400, yakutsk: 600, anadyr: 100, nome: 100, barnaul: 800, tahiti: 100, kalgoorlie: 100, geraldton: 100, patna: 800, christmas_island: 50, sovetskaya_gavan: 350, posyet: 1500, iman: 2000, borzya: 2500, alexandrovsk_sakhalinsky: 400, birobidzhan: 2500, komsomolsk: 2150, zhangye: 500, nakhon_si_thammarat: 300, cagayan_de_oro: 300, hilo: 200, denver: 800, el_paso: 2000, hamamatsu: 800, matsuyama: 500, miyazaki: 300, kushiro: 400, obihiro: 400, wakkanai: 300, rumoi: 200, tongliao: 300, sibu: 100, visakhapatnam: 300, mount_isa: 50, albuquerque: 100, yining: 600, aksu: 400, xining: 1200, yantai: 300, wuzhou: 300, baise: 200, wanxian: 300, gejiu: 300, kuqa: 300, hotan: 300, tacheng: 300, altay: 200, dunhuang: 200, wuwei: 500, duolun: 300, beihai: 300, yibin: 300, simao: 200, xingyi: 300, linfen: 500, xinyang: 500, shangrao: 300, zhijiang: 300, kochi: 300, matsue: 300, nagano: 300, abashiri: 200, nemuro: 200, minamitorishima: 50, nuku_hiva: 50, christmas_island_indian: 50, provideniya: 100, ust_kut: 200, aldan: 200, okhotsk: 100, semipalatinsk: 800, pavlodar: 500, frunze: 800, samarkand: 1000, juneau: 100 }; // 中国本土推し8件: 新疆2件は盛世才政権、西寧は馬家軍、他は地方警備級 // 第1候補群: 通遼300は満州国軍小守備2倍で600名、シブはブルック政権警察・レンジャー、ヴィザガパタム300は港湾警備級（海軍基地・沿岸砲台は1939〜40年以降、歴史考証2027-01-01）、アルバカーキは州兵級（2027-01-01） // デンバー800はフォート・ローガン等、エルパソ2,000はフォート・ブリス騎兵駐屯地（2027-01-01追加） // 第4段階Cの小守備（集約側から分割） // 第4段階B: 新拠点と集約側（シアトル・サンディエゴ・コムソモリスク）の分割守備
        // 汎用プリセットの1941年装備は所有国別にする（第4段階C監査2026-12-26:
        // タイ・豪州の守備隊に米軍の90mm高射砲・LVTが付いていた）
        const genericEq1941 = owner === 'TH' ? { th_rifle_set: 3, th_madsen_lmg: 2 }
          : owner === 'AU' ? { au_lee_enfield_set: 3, au_vickers_mmg: 2 }
            : { us_90mm_aa: 8, bofors_40mm: 8, lvt_amtrac: 6 };
        const [gName0, presetMp, org, eq] = presets[owner] || [`${short}守備・警備隊`, portLv >= 4 ? 1800 : 800, 100, is1935 ? (owner === 'US' && portLv >= 4 ? { us_5in51_coastal: 2 } : {}) : genericEq1941];
        const isSmallMan = is1935 && owner === 'MAN' && SMALL_GARRISON_1935[id];
        const gName = id === 'tahiti' ? '仏領オセアニア植民地歩兵分遣隊' : id === 'noumea' ? '仏領ニューカレドニア植民地歩兵大隊' : isSmallMan ? gName0.replace('警備旅団', '警備隊') : gName0;
        const NEW20_SMALL = ['buin','biak','morotai','pago_pago','nauru','kota_bharu','songkhla','prachuap','chumphon','akyab','clark','lingayen','kendari','pontianak','aitape','finschhafen','merauke','yenangyaung','pekanbaru','kalewa','kuantan','pattani','tavoy','aparri','tacloban','semarang','bali','thursday_island','toungoo','meiktila','labuan','jesselton','port_blair','miri','sandakan','los_angeles','portland','sitka','seattle','san_diego','phoenix','salt_lake_city','anchorage','fairbanks','sacramento','bakersfield','boise','spokane','reno','las_vegas','sovetskaya_gavan','posyet','iman','borzya','alexandrovsk_sakhalinsky','birobidzhan','komsomolsk','zhangye','nakhon_si_thammarat','cagayan_de_oro','hilo','magadan','yakutsk','anadyr','nome','barnaul','tahiti','kalgoorlie','geraldton','patna','christmas_island','denver','el_paso','hamamatsu','matsuyama','miyazaki','kushiro','obihiro','wakkanai','rumoi','tongliao','sibu','visakhapatnam','mount_isa','albuquerque','yining','aksu','xining','yantai','wuzhou','baise','wanxian','gejiu','kuqa','hotan','tacheng','altay','dunhuang','wuwei','duolun','beihai','yibin','simao','xingyi','linfen','xinyang','shangrao','zhijiang'].includes(id); // 第4段階A・Bと拠点追加第1・第2段階・デンバー／エルパソ・日本本土7件の小守備も1941年シナリオでプリセットへ戻さない
        const mp0 = (is1935 || NEW20_SMALL) && SMALL_GARRISON_1935[id] ? SMALL_GARRISON_1935[id] : presetMp;
        const mp = isSmallMan && !['heihe', 'manzhouli', 'suifenhe', 'jixi'].includes(id) ? mp0 * 2 : mp0; // 満州国軍小守備も混成旅団の分遣として2倍（国境駅は小守備のまま。総兵力7〜8万人規模）
        const units = [{ id: `${id}_garrison`, name: gName, owner, category: 'infantry', manpower: mp, orgPct: (is1935 && SMALL_GARRISON_1935[id] && (owner === 'UK' || owner === 'AU')) ? (owner === 'AU' ? 88 : 92) : org, equipment: isSmallMan ? { man_liao13_rifle_set: 6, man_type11_lmg: 4, man_type3_hmg: 4, man_type38_75mm_field: 2, horse: 30, man_cavalry: 4 } : eq }];
        // 興安軍（蒙古人騎兵中心の精鋭、約2,500名）は王爺廟（興安東部）に置く
        if (is1935 && id === 'ulanhot') units.push({ id: 'man_xingan_army', name: '満州国軍 興安軍（蒙古人騎兵・精鋭）', owner: 'MAN', category: 'infantry', manpower: 2500, orgPct: 92, equipment: { man_type38_rifle_set: 8, man_type11_lmg: 6, man_type3_hmg: 4, man_type41_mountain_gun: 4, horse: 80, man_cavalry: 16 } });
        return units;
      };

      // 1935年1月配備済みの機種のみ（九五陸攻・ホークIII・PBY-5は未登場）
      const initAir1935 = {
        yokosuka: { a2n_90: 18, d1a1_94: 12, h4h_91: 4 }, kure: { a2n_90: 12, b2m_89: 12 },
        sasebo: { a2n_90: 12, h4h_91: 4 },
        // 海軍水上偵察機の要港配備（九四式水偵）
        takao_tw: { alf_94: 6 }, ominato: { alf_94: 6 }, maizuru: { alf_94: 4 },
        palau: { alf_94: 4 }, chichijima: { alf_94: 4 },
        nanjing: { hawk_2: 9, douglas_o2mc: 6 }, shanghai: { hawk_2: 9, p26_peashooter: 6 }, wuhan: { hawk_2: 6, douglas_o2mc: 6 },
        beiping: { hawk_2: 6 }, guangzhou: { cr32_fiat: 9 }, kunming: { hawk_2: 6 }, chongqing: { douglas_o2mc: 3 },
        // 米海軍: サンディエゴ艦上機・哨戒機、マニラ哨戒分遣隊
        pearl_harbor: { p2y_1: 6 }, san_diego: { f4b_4: 12, sbu_1: 12 }, manila: { p2y_1: 6 },
        singapore: { singapore_3: 6, uk_vildebeest_3: 12 }, hong_kong: { uk_vildebeest_3: 6 },
        // 日本陸軍航空（飛行連隊抜粋）: 立川・所沢=tokyo、各務原・明野=nagoya、大刀洗=kitakyushu
        tokyo: { type91_fighter: 18, type88_recon: 12, ki1_93_heavy: 6 },
        nagoya: { type91_fighter: 12, type92_recon: 9, ki2_93_twinlight: 9 },
        kitakyushu: { type92_fighter: 12, ki3_93_light: 9 },
        // 奉天の日本機は関東軍機。基地所有者（MAN）計上を避け京城へ寄せる
        // （1935年時点で満州国軍飛行隊は存在しない。発足は1937年2月）
        keijo: { type92_recon: 6, type88_recon: 9, ki3_93_light: 6 },
        pyongyang: { type92_fighter: 9 },
        // 蘭印（陸軍アンディール=bandung、海軍モロクレンバンガン=soerabaja）
        jakarta: { fokker_cv: 6, curtiss_p6_hawk: 6 }, bandung: { fokker_cv: 6 },
        medan: { fokker_cv: 6 }, makassar: { dornier_wal: 3 }, ambon: { dornier_wal: 3 },
        da_nang: { potez_25: 6 }, vientiane: { potez_25: 3 },
        chiang_mai: { th_hawk_2: 6 }, khorat: { vought_v93s: 6 },
        soerabaja: { fokker_t4: 6, dornier_wal: 6 },
        balikpapan: { dornier_wal: 3 },
        // 豪州（リッチモンド=sydney、ポイントクック/ラバートン=melbourne）
        sydney: { westland_wapiti: 6 }, melbourne: { bristol_bulldog: 8, westland_wapiti: 6 }, karachi: { in_wapiti: 6 }, delhi: { in_wapiti: 6, uk_hart_audax: 6 }, calcutta: { uk_vincent: 6 },
        // 仏印（バクマイ=hanoi、ビエンホア・カットライ=saigon）
        hanoi: { potez_25: 9 },
        saigon: { potez_25: 6, cams_37: 4 }, phnom_penh: { potez_25: 3 },
        // タイ（ドンムアン=bangkok）
        bangkok: { th_hawk_2: 12, vought_v93s: 12 },
        // ソ連極東（ウラジオストク・ハバロフスク）
        vladivostok: { i15: 24, r5_recon: 9, mbr2: 6 },
        khabarovsk: { i15: 12, tb3: 6, r5_recon: 9 },
        chita: { i15: 9, r5_recon: 6 }
      };

      const { industry, resourceCaps, innateCementProd, stock, baseProd, maxStock } = buildBaseResourcesAndIndustry(effectiveIndustry, prodArr, portLv, airLv, dockyard, tier || 2, (is1935 ? POPULATION_1935[id] : POPULATION_1935[id] ? Math.round(POPULATION_1935[id] * 1.1) : 0) || 0, { noWater: terrainSize === 'atoll' || ['green_island','peleliu','emirau','kiriwina'].includes(id) });
      const isPort = (portLv || 0) > 0;
      const landRoutes = STRATEGIC_RAILWAYS.filter((rw) => rw.from === id || rw.to === id).map((rw) => {
        const peerId = rw.from === id ? rw.to : rw.from, d = rowMap.get(peerId);
        // nm は via 折れ線の実経路長（直線距離だと迂回路線の行軍・輸送・工事費が過小になる）
        let nm = 120;
        if (d && logi?.calcNauticalMiles) {
          const pts = [[lat, lon], ...(rw.from === id ? (rw.via || []) : [...(rw.via || [])].reverse()), [d[4], d[5]]];
          nm = Math.round(pts.reduce((acc, pt, i) => (i ? acc + logi.calcNauticalMiles(pts[i - 1][0], pts[i - 1][1], pt[0], pt[1]) : acc), 0));
        }
        return { to: peerId, terrain: rw.kind === 'road' ? 'coastal_track' : 'railway', name: rw.name, openedYear: rw.openedYear || 0, railwayId: rw.id, chokepoint: rw.chokepoint, capacity: rw.capacity, gauge: rw.gaugeEraChange ? rw.gaugeEraChange.from : rw.gauge, mixedGauges: rw.mixedGauges || null, gaugeHistory: rw.gaugeHistory || null, doubleTrack: rw.doubleTrack, kind: rw.kind, nm };
      });

      const b = {
        id, name, short, owner, lat, lon, zoneId, tier: tier || 2, terrainSize: terrainSize || 'major_island',
        waterSource: (terrainSize === 'atoll' || ['green_island','peleliu','emirau','kiriwina'].includes(id)) ? 'none' : 'river', isPort, riverPort: ['xiangyang','yichang','jiamusi','blagoveshchensk','komsomolsk','wuhan','chongqing','nanjing','jiujiang','mandalay','heihe','phnom_penh','yenangyaung','kalewa','saigon','pekanbaru','khabarovsk','bengbu','yueyang','savannakhet','sacramento','fairbanks','krasnoyarsk','novosibirsk','omsk','yakutsk','barnaul','patna','sibu','wuzhou','baise','wanxian','nanning','yibin','ust_kut','pavlodar'].includes(id), riverClass: RIVER_PORT_CLASS[id] || (['xiangyang','yichang','jiamusi','blagoveshchensk','chongqing','mandalay','heihe','phnom_penh','kalewa','bengbu','yueyang','savannakhet','sacramento','fairbanks','krasnoyarsk','novosibirsk','omsk','yakutsk','barnaul','patna','baise','wanxian','nanning','yibin','ust_kut','pavlodar'].includes(id) ? 'upper' : null), canLand: isPort && !['xiangyang','yichang','jiamusi','blagoveshchensk','komsomolsk','wuhan','chongqing','nanjing','jiujiang','mandalay','heihe','phnom_penh','kuala_lumpur','clark','hat_yai','yenangyaung','kalewa','hanoi','saigon','pekanbaru','khabarovsk','bengbu','yueyang','savannakhet','sacramento','fairbanks','krasnoyarsk','novosibirsk','omsk','yakutsk','barnaul','patna','sibu','wuzhou','baise','wanxian','nanning','yibin','ust_kut','pavlodar'].includes(id), ...stock, // ペカンバルはシアク川遡航港のため河川港（2026-12-22。海洋艦隊の直接入港・上陸は不可）
        airType, airbaseLv: airLv, maxAirType: ['ulithi', 'chichijima', 'tulagi', 'kiska', 'ternate', 'santa_isabel', 'sitka', 'tahiti', 'christmas_island'].includes(id) ? 'seaplane' : 'airfield', maxAirbaseLv: (() => { const cap = { adak: 2, kiska: 1, kodiak: 2, thursday_island: 2, manokwari: 2, alice_springs: 2, qui_nhon: 2, ternate: 1, dili: 1, kolombangara: 1, etorofu: 2, amami_oshima: 2, guisui: 2, bengbu: 2, yueyang: 2, lang_son: 2, savannakhet: 2, meiktila: 3, padang: 2, labuan: 2, jesselton: 2, santa_isabel: 1, port_blair: 2, kokoda: 1, los_angeles: 4, portland: 2, sitka: 2, cold_bay: 3, sovetskaya_gavan: 2, posyet: 2, iman: 2, borzya: 2, alexandrovsk_sakhalinsky: 2, birobidzhan: 2, ulaanbaatar: 2, lhasa: 1, phoenix: 3, salt_lake_city: 3, anchorage: 3, fairbanks: 3, sacramento: 3, bakersfield: 2, boise: 2, spokane: 3, reno: 2, las_vegas: 2, saiki: 3, zhangye: 1, nakhon_si_thammarat: 2, cagayan_de_oro: 2, shemya: 3, hilo: 2, howland_baker: 2, krasnoyarsk: 3, novosibirsk: 3, omsk: 3, kemerovo: 2, magadan: 2, yakutsk: 2, anadyr: 2, nome: 2, barnaul: 2, karaganda: 2, alma_ata: 3, tashkent: 3, tahiti: 2, kalgoorlie: 2, geraldton: 2, patna: 2, christmas_island: 1, kabul: 2, denver: 3, el_paso: 3, hamamatsu: 3, matsuyama: 3, miyazaki: 3, kushiro: 3, obihiro: 3, wakkanai: 2, rumoi: 2, hami: 2, kashgar: 1, tongliao: 2, gangneung: 2, sibu: 1, visakhapatnam: 2, mount_isa: 2, albuquerque: 3, yining: 2, aksu: 1, xining: 2, yantai: 2, wuzhou: 1, baise: 1, wanxian: 1, gejiu: 1, kuqa: 1, hotan: 1, tacheng: 1, altay: 1, dunhuang: 1, wuwei: 1, duolun: 1, beihai: 1, yibin: 1, simao: 1, xingyi: 1, linfen: 1, xinyang: 1, shangrao: 1, zhijiang: 2, kochi: 2, matsue: 2, nagano: 2, abashiri: 2, nemuro: 2, minamitorishima: 1, nuku_hiva: 1, christmas_island_indian: 1, provideniya: 2, ust_kut: 1, aldan: 1, okhotsk: 1, semipalatinsk: 2, pavlodar: 2, frunze: 2, samarkand: 2, choibalsan: 1, juneau: 2 }[id]; return cap != null ? Math.max(airLv, cap) : Math.max(airLv, { atoll: 1, small_island: 2, medium_island: 4, major_island: 5 }[terrainSize] || 4); })(), portLv, maxPortLv: (() => { const cap = { adak: 2, kiska: 2, kodiak: 2, thursday_island: 2, manokwari: 2, alice_springs: 0, qui_nhon: 3, ternate: 2, dili: 2, kolombangara: 1, etorofu: 2, amami_oshima: 3, guisui: 0, bengbu: 2, yueyang: 3, lang_son: 0, savannakhet: 2, meiktila: 0, padang: 3, labuan: 2, jesselton: 3, santa_isabel: 1, port_blair: 2, kokoda: 0, los_angeles: 5, portland: 3, sitka: 2, cold_bay: 2, sovetskaya_gavan: 3, posyet: 2, iman: 0, borzya: 0, alexandrovsk_sakhalinsky: 3, birobidzhan: 0, ulaanbaatar: 0, lhasa: 0, phoenix: 0, salt_lake_city: 0, anchorage: 2, fairbanks: 1, sacramento: 2, bakersfield: 0, boise: 0, spokane: 0, reno: 0, las_vegas: 0, saiki: 2, zhangye: 0, nakhon_si_thammarat: 2, cagayan_de_oro: 3, shemya: 2, hilo: 3, howland_baker: 1, krasnoyarsk: 2, novosibirsk: 2, omsk: 2, kemerovo: 0, magadan: 3, yakutsk: 2, anadyr: 2, nome: 2, barnaul: 2, karaganda: 0, alma_ata: 0, tashkent: 0, tahiti: 3, kalgoorlie: 0, geraldton: 3, patna: 2, christmas_island: 1, kabul: 0, denver: 0, el_paso: 0, hamamatsu: 2, matsuyama: 3, miyazaki: 2, kushiro: 4, obihiro: 0, wakkanai: 3, rumoi: 3, hami: 0, kashgar: 0, tongliao: 0, gangneung: 2, sibu: 3, visakhapatnam: 4, mount_isa: 0, albuquerque: 0, yining: 0, aksu: 0, xining: 0, yantai: 3, wuzhou: 3, baise: 2, wanxian: 3, gejiu: 0, nanning: 3, kuqa: 0, hotan: 0, tacheng: 0, altay: 0, dunhuang: 0, wuwei: 0, duolun: 0, beihai: 3, yibin: 3, simao: 0, xingyi: 0, linfen: 0, xinyang: 0, shangrao: 0, zhijiang: 0, kochi: 3, matsue: 2, nagano: 0, abashiri: 3, nemuro: 3, minamitorishima: 1, nuku_hiva: 2, christmas_island_indian: 2, provideniya: 2, ust_kut: 2, aldan: 0, okhotsk: 2, semipalatinsk: 0, pavlodar: 2, frunze: 0, samarkand: 0, choibalsan: 0, juneau: 3 }[id]; if (cap == null && rawPortLv === 0) return 0; // 内陸拠点に港上限を持たせない（全拠点点検2026-12-25）
          return cap != null ? Math.max(portLv, cap) : Math.max(portLv, { atoll: 1, small_island: 2, medium_island: 4, major_island: 5 }[terrainSize] || 4); })(), relayHub: id === 'alice_springs', isDockyard: Boolean(dockyard),
        industry, resourceCaps, innateCementProd, discoveredDepositIds: [], industryDamage: {}, industryStatus: {},
        prodPerTurn: baseProd, maxStock, runwayDamage: 0, airUnits: is1935 ? (initAir1935[id] || {}) : undefined,
        groundUnits: (()=>{ const us=buildInitialGround(); const tmp={owner,groundUnits:us}; us.slice().forEach(u=>global.SolomonGround?.splitUnitByBranch?.(tmp,u.id)); tmp.groundUnits.forEach(u=>{u.initialGarrison=true;}); if(is1935&&['tokyo','mukden','keijo','kure'].includes(id))tmp.groundUnits.push({id:`rail_eng_${id}`,owner:id==='mukden'?'JP':owner,name:'鉄道工兵隊',category:'engineer',manpower:800,orgPct:90,equipment:{},initialGarrison:true,operationOrder:owner==='JP'?'defense':'defense'}); return tmp.groundUnits; })(), knownBy: { JP: true, US: true, CN: true },
        population: (is1935 ? POPULATION_1935[id] : POPULATION_1935[id] ? Math.round(POPULATION_1935[id] * 1.1) : 0) || 0,
        routes: (routeIds || []).filter((toId) => !SEA_ROUTE_DELETED.has(seaRouteKeyOf(id, toId))).map((toId) => {
          const d = rowMap.get(toId);
          const kind = seaRouteKindOf(id, toId);
          // nm は実経路長の焼き込み表（data/sea-route-nm.js）。表に無い辺は直線距離へ
          // フォールバックする（表の再生成漏れをスモークで検出する）
          const baked = global.SolomonSeaRouteNm?.[seaRouteKeyOf(id, toId)];
          return { to: toId, kind, seaSegment: kind === 'river' ? riverRouteSeaSegmentOf(id, toId) : false, riverClass: kind === 'river' ? riverRouteClassOf(id, toId) : null, waypoints: kind === 'river' ? (riverRouteViaOf(id, toId) || []) : [],
            nm: typeof baked === 'number' ? baked : (d && logi?.calcNauticalMiles) ? Math.round(logi.calcNauticalMiles(lat, lon, d[4], d[5])) : 600 };
        }),
        landRoutes
      };
      b.battleTerrain = global.SolomonGround?.getBattleTerrain?.(b)?.key || 'plain';
      logi?.ensureBaseIntel?.(b);
      global.SolomonAircraft?.initBaseAirUnits?.(b);
      return b;
    });
    // 海路は双方向にし、港Lv0の内陸拠点への海路は除く
    const byId = new Map(createdBases.map((b) => [b.id, b]));
    createdBases.forEach((b) => { b.routes = (b.portLv || 0) > 0 ? (b.routes || []).filter((r) => (byId.get(r.to)?.portLv || 0) > 0) : []; });
    createdBases.forEach((b) => (b.routes || []).forEach((r) => {
      const peer = byId.get(r.to);
      if (peer && !peer.routes.some((x) => x.to === b.id)) {
        peer.routes.push({ to: b.id, kind: r.kind || 'sea', seaSegment: Boolean(r.seaSegment), riverClass: r.riverClass || null,
          waypoints: r.kind === 'river' ? (riverRouteViaOf(peer.id, b.id) || []) : [], nm: r.nm });
      }
    }));
    // 河川辺のうち拠点行の routes に無いものを補う（海路辺ゼロの河川港の接続）
    RIVER_ROUTE_EDGES.forEach(([x, y]) => {
      const a = byId.get(x), b = byId.get(y);
      if (!a || !b || (a.portLv || 0) <= 0 || (b.portLv || 0) <= 0) return;
      const baked = global.SolomonSeaRouteNm?.[seaRouteKeyOf(x, y)];
      const nm = typeof baked === 'number' ? baked
        : (logi?.calcNauticalMiles ? Math.round(logi.calcNauticalMiles(a.lat, a.lon, b.lat, b.lon)) : 600);
      if (!a.routes.some((r) => r.to === y)) a.routes.push({ to: y, kind: 'river', seaSegment: riverRouteSeaSegmentOf(x, y), riverClass: riverRouteClassOf(x, y), waypoints: riverRouteViaOf(x, y) || [], nm });
      if (!b.routes.some((r) => r.to === x)) b.routes.push({ to: x, kind: 'river', seaSegment: riverRouteSeaSegmentOf(y, x), riverClass: riverRouteClassOf(y, x), waypoints: riverRouteViaOf(y, x) || [], nm });
    });
    return createdBases;
  }

  function createScenarioInitialFleets(scenarioId, stratBases) {
    const logi = global.SolomonLogistics, shipApi = global.SolomonShips, airApi = global.SolomonAircraft;
    if (!logi || !shipApi) return [];

    const mkShip = (name, classKey, airUnits = null, extra = null) => {
      const sh = shipApi.ensureShipState({ name, classKey, mods: [], airUnits: airUnits ? { ...airUnits } : undefined });
      if (!airUnits) airApi?.initShipAirUnits?.(sh);
      if (extra) Object.assign(sh, extra);
      return sh;
    };

    const mkFleet = (id, name, short, owner, type, formation, baseId, fuel, ships) => {
      const anchor = stratBases.find((b) => b.id === baseId) || stratBases[0];
      const f = {
        id, name, short, owner, type, formation, lat: anchor.lat, lon: anchor.lon,
        strategicZoneId: anchor.zoneId || 'zone_home_islands', dockedBaseId: null, // 入港可否は下で canFleetDock（遡航区分）で判定
        speedMode: 'cruise', radioSilence: true, fuel, maxFuel: fuel, ammoPct: 100, waterPct: 100,
        baseFuelPerHour: Math.max(4, ships.length * 2), ecoFuelMultiplier: 0.55, maxFuelMultiplier: 1.8, ships, waypoints: [], collisionIsland: null
      };
      if (logi.canFleetDock ? logi.canFleetDock(f, anchor).ok : ((anchor.portLv || 0) > 0 && !anchor.riverPort && anchor.isPort !== false)) f.dockedBaseId = anchor.id;
      ships.forEach((sh) => airApi?.initShipAirUnits?.(sh, owner)); // 代理艦級の日本機を所有者基準で置換・除去
      logi.ensureFleetIntel(f);
      return f;
    };

    if (scenarioId === 'long_1935_01_01') {
      const fleets1935 = [
        // 1935年1月編成: 一航戦=龍驤・鳳翔、二航戦=赤城。比叡は練習艦、加賀・長門・陸奥・霧島・日向は大改装中（建造キュー）、最上・三隈は艤装中。
        // 抜粋率は劇場内戦力に対しBB/CV約40〜60%・CA/CL約1/3・DD/SS約1/10、蘭豪仏タイは地域配備をほぼ全隻。英蘭豪仏タイは代理艦級。
        mkFleet('jp_1935_1st_fleet', '連合艦隊第一艦隊（主力戦艦・一航戦）', '第一艦隊', 'JP', 'BB', 'line_ahead', 'kure', 3600, [
          mkShip('扶桑', 'fuso_1935_bb', { alf_94: 1 }), mkShip('山城', 'fuso_1935_bb', { alf_94: 1 }),
          mkShip('伊勢', 'ise_1935_bb', { alf_94: 1 }),
          mkShip('金剛', 'kongo_1935_bb', { alf_94: 2 }), mkShip('榛名', 'kongo_bb', { alf_94: 2 }) /* 榛名は第二次近代化改装を1934年に完了済みのため改装後型が史実 */,
          mkShip('龍驤', 'ryujo_1935_cv', { a2n_90: 12, d1a1_94: 9, b2m_89: 9 }), mkShip('鳳翔', 'hosho_cv', { a2n_90: 9, b2m_89: 9 }),
          mkShip('吹雪', 'fubuki_dd'), mkShip('白雪', 'fubuki_dd'), mkShip('初雪', 'fubuki_dd'), mkShip('叢雲', 'fubuki_dd')
        ]),
        mkFleet('jp_1935_2nd_fleet', '第二艦隊（二航戦・条約型巡洋艦隊）', '第二艦隊', 'JP', 'CV', 'double_column', 'yokosuka', 3400, [
          mkShip('赤城', 'akagi_3deck_cv', { a2n_90: 18, d1a1_94: 18, b2m_89: 24 }),
          mkShip('妙高', 'myoko_1935_ca', { alf_94: 2 }), mkShip('那智', 'myoko_1935_ca', { alf_94: 2 }),
          mkShip('高雄', 'takao_early_ca', { alf_94: 2 }), mkShip('愛宕', 'takao_early_ca', { alf_94: 2 }),
          mkShip('青葉', 'aoba_early_ca', { alf_94: 1 }), mkShip('加古', 'furutaka_early_ca', { alf_94: 1 }) /* 1935年時点は近代化改装前だが射出機装備済みで水上機1機 */,
          mkShip('球磨', 'kuma_cl'), mkShip('長良', 'nagara_cl'), mkShip('神通', 'sendai_cl', { alf_94: 1 }),
          mkShip('初春', 'hatsuharu_dd'), mkShip('子日', 'hatsuharu_dd')
        ]),
        // 夕張は1934年11月に横須賀鎮守府へ転籍し横須賀警備戦隊に編入（1935年11月に第5水雷戦隊旗艦）
        mkFleet('jp_1935_yokosuka_guard', '横須賀鎮守府警備隊', '横須賀警備隊', 'JP', 'CL', 'double_column', 'yokosuka', 1800, [
          mkShip('夕張', 'yubari_cl'), mkShip('那珂', 'sendai_cl'), mkShip('暁', 'fubuki_dd'), mkShip('若葉', 'hatsuharu_dd')
        ]),
        mkFleet('jp_1935_3rd_fleet', '第三艦隊（支那方面・上海駐留）', '第三艦隊', 'JP', 'CL', 'double_column', 'shanghai', 2100, [
          mkShip('出雲', 'armored_cruiser'),
          mkShip('天龍', 'tenryu_cl'), mkShip('龍田', 'tenryu_cl'), mkShip('睦月', 'mutsuki_dd'), mkShip('如月', 'mutsuki_dd'),
          mkShip('安宅', 'ataka_gunboat'), mkShip('勢多', 'seta_gunboat')
        ]),
        mkFleet('jp_1935_sub_ron', '呉鎮守府潜水隊（海大型潜水艦）', '呉潜水隊', 'JP', 'SS', 'double_column', 'kure', 1200, [mkShip('伊53', 'kaidai_ss')]),
        mkFleet('jp_1935_sub_i56', '呉鎮守府潜水隊（伊56）', '伊56潜水隊', 'JP', 'SS', 'double_column', 'kure', 1200, [mkShip('伊56', 'kaidai_ss')]),
        mkFleet('jp_1935_sub_ro33', '佐世保鎮守府潜水隊（呂33）', '呂33潜水隊', 'JP', 'SS', 'double_column', 'sasebo', 1000, [mkShip('呂33', 'ro_boat_ss')]),
        mkFleet('jp_1935_south_seas', '南洋警備隊（委任統治領警備・輸送船団）', '南洋警備隊', 'JP', 'TP', 'double_column', 'palau', 1800, [
          mkShip('神風', 'kamikaze_dd'), mkShip('特設輸送船1号', 'tp_transport'), mkShip('特設輸送船2号', 'tp_transport')
        ]),
        mkFleet('jp_1935_manchu_convoy', '日満連絡輸送船団（大連—北九州航路）', '日満輸送船団', 'JP', 'TP', 'double_column', 'dalian', 1500, [
          mkShip('特設輸送船3号', 'tp_transport'), mkShip('特設輸送船4号', 'tp_transport'), mkShip('特設輸送船5号', 'tp_transport')
        ]),
        mkFleet('cn_1935_1st_fleet', '中華民国海軍第一艦隊（上海・呉淞駐留）', '民国第一艦隊', 'CN', 'CL', 'double_column', 'shanghai', 1400, [
          mkShip('寧海', 'ninghai_cl'), mkShip('海容', 'haiyung_cl'), mkShip('逸仙', 'yatsen_cl'), mkShip('楚有', 'chuyou_pb'), mkShip('江元', 'jiangyuan_pb'), mkShip('永綏', 'yongsui_gunboat')
        ]),
        mkFleet('cn_1935_2nd_fleet', '中華民国海軍第二艦隊（長江・南京警備）', '民国第二艦隊', 'CN', 'CL', 'double_column', 'nanjing', 1200, [ /* 南京は下流河川港（軽巡以下入港可）のため南京停泊（2026-12-22 河川港第1段階） */
          mkShip('応瑞', 'yingswei_cl'), mkShip('肇和', 'yingswei_cl'), mkShip('永建', 'yongjian_pb'), mkShip('永績', 'yongjian_pb'), mkShip('中山', 'zhongshan_pb'), mkShip('民生', 'minsheng_gunboat'), mkShip('民権', 'minsheng_gunboat')
        ]),
        mkFleet('cn_1935_north_sqn', '中華民国第三艦隊（青島・膠州湾警備）', '民国第三艦隊', 'CN', 'CL', 'double_column', 'qingdao', 1100, [
          mkShip('海圻', 'haichi_cl'), mkShip('海琛', 'haiyung_cl'), mkShip('湖鵬', 'hupeng_tb')
        ]),
        mkFleet('cn_1935_4th_fleet', '中華民国海軍第四艦隊（広東・広州駐留）', '民国第四艦隊', 'CN', 'PB', 'double_column', 'guangzhou', 900, [
          mkShip('江大', 'jiangyuan_pb'), mkShip('海周', 'chuyou_pb')
        ]),
        // 米合衆国艦隊（戦艦部隊はサンペドロ＝ロサンゼルス停泊、空母部隊は
        // サンディエゴ母港。レンジャーは1935年1月時点でノーフォーク在泊、
        // 3月28日に太平洋へ出航し4月15日サンディエゴ到着のため建造キューで到着を表す）
        mkFleet('us_1935_battle_force', '米合衆国艦隊・戦艦部隊（サンペドロ母港）', '米戦艦部隊', 'US', 'BB', 'line_ahead', 'los_angeles', 3800, [
          mkShip('ペンシルベニア', 'pennsylvania_bb'), mkShip('アリゾナ', 'pennsylvania_bb'),
          mkShip('ニューメキシコ', 'newmexico_bb'), mkShip('カリフォルニア', 'newmexico_bb'),
          mkShip('コロラド', 'colorado_bb'), mkShip('ウェストバージニア', 'colorado_bb'),
          mkShip('オマハ', 'omaha_cl'), mkShip('リッチモンド', 'omaha_cl'),
          mkShip('クレムソン', 'clemson_dd'), mkShip('ウィップル', 'clemson_dd')
        ]),
        mkFleet('us_1935_pacific', '米合衆国艦隊・空母部隊（サンディエゴ母港）', '米戦闘部隊', 'US', 'CV', 'double_column', 'san_diego', 3600, [
          mkShip('レキシントン', 'lexington_cv', { f4b_4: 18, sbu_1: 18 }),
          mkShip('サラトガ', 'lexington_cv', { f4b_4: 18, sbu_1: 18 }),
          mkShip('ラングレー', 'langley_cvl', { f4b_4: 9, sbu_1: 9 }),
          mkShip('ペンサコーラ', 'pensacola_ca'), mkShip('ソルトレイクシティ', 'pensacola_ca'),
          mkShip('ルイビル', 'northampton_ca'), mkShip('アストリア', 'neworleans_ca'), mkShip('ポートランド', 'portland_ca'),
          mkShip('ファラガット', 'farragut_dd'), mkShip('デューイ', 'farragut_dd')
        ]),
        mkFleet('us_1935_asiatic', '米アジア艦隊（マニラ警備隊）', '米アジア警備', 'US', 'CA', 'double_column', 'manila', 1600, [
          mkShip('オーガスタ', 'northampton_ca'), mkShip('ピルズベリー', 'clemson_dd'), mkShip('ポープ', 'clemson_dd')
        ]),
        mkFleet('us_1935_yangtze', '米揚子江哨戒隊（上海駐留）', '米揚子江哨戒隊', 'US', 'PB', 'double_column', 'shanghai', 800, [
          mkShip('パナイ', 'panay_gunboat'), mkShip('ルソン', 'luzon_gunboat'), mkShip('グアム', 'guam_gunboat'), mkShip('トゥトゥイラ', 'guam_gunboat')
        ]),
        mkFleet('us_1935_asiatic_sub', '米アジア艦隊潜水隊（S-38）', 'S-38潜水隊', 'US', 'SS', 'double_column', 'manila', 900, [mkShip('S-38', 's_boat_ss')]),
        mkFleet('us_1935_asiatic_sub2', '米アジア艦隊潜水隊（S-40）', 'S-40潜水隊', 'US', 'SS', 'double_column', 'manila', 900, [mkShip('S-40', 's_boat_ss')]),
        // 英支那艦隊・第5巡洋戦隊（香港駐留）＋東インド艦隊（シンガポール駐留）。
        // イーグルは1934年末にハーミーズと交代して地中海へ帰還中（1935年2月到着、1936〜37年改装、
        // 1937年に極東へ再派遣）のため初期配置には入れず、1937年解禁の建造＝再派遣として表す
        mkFleet('uk_1935_china_station', '英支那艦隊（香港駐留）', '英支那艦隊', 'UK', 'CA', 'double_column', 'hong_kong', 2400, [
          mkShip('ケント', 'uk_county_kent_ca'), mkShip('サフォーク', 'uk_county_kent_ca'), mkShip('バーウィック', 'uk_county_kent_ca'),
          mkShip('コーンウォール', 'uk_county_kent_ca'), mkShip('ハーミーズ', 'uk_hermes_cv'),
          mkShip('カラドック', 'uk_c_class_cl'), mkShip('スカウト', 'uk_vw_dd'), mkShip('テネドス', 'uk_vw_dd'), mkShip('スラシアン', 'uk_vw_dd'),
          mkShip('モス', 'uk_insect_gunboat'), mkShip('シカラ', 'uk_insect_gunboat'), mkShip('ファルコン', 'uk_falcon_gunboat')
        ]),
        mkFleet('uk_1935_china_sub', '英第4潜水戦隊（香港）', '英潜水隊', 'UK', 'SS', 'double_column', 'hong_kong', 1000, [mkShip('オーディン', 'uk_odin_ss'), mkShip('オサイリス', 'uk_odin_ss')]),
        mkFleet('uk_1935_east_indies', '英東インド艦隊（トリンコマリー駐留）', '東インド艦隊', 'UK', 'CA', 'double_column', 'trincomalee', 2000, [
          mkShip('ノーフォーク', 'uk_county_london_ca'), mkShip('ホーキンス', 'uk_hawkins_ca'),
          mkShip('エメラルド', 'uk_emerald_cl'), mkShip('コロンボ', 'uk_c_class_cl'), mkShip('ショアハム', 'uk_shoreham_sloop')
        ]),
        // インド海軍（RIN）ボンベイ駐留。UK所有のまま英印軍海軍として識別する
        mkFleet('uk_1935_rin', 'インド海軍（RIN・ボンベイ駐留）', 'RIN', 'UK', 'PB', 'double_column', 'bombay', 1000, [
          mkShip('インダス', 'rin_sloop'), mkShip('クライヴ', 'rin_sloop')
        ]),
        // 蘭印艦隊（スラバヤ。スマトラは予備艦のため除外、デ・ロイテルは建造キュー）
        mkFleet('nl_1935_east_indies', '蘭印艦隊（スラバヤ駐留）', '蘭印艦隊', 'NL', 'CL', 'double_column', 'soerabaja', 1800, [
          mkShip('ジャワ', 'java_class'),
          mkShip('ファン・ガレン', 'admiralen_group2'),
          mkShip('ヴィッテ・デ・ヴィット', 'admiralen_group2'), mkShip('バンケルト', 'admiralen_group2'),
          mkShip('スンバ', 'soemba'), mkShip('ペリカーン', 'pelikaan')
        ]),
        // 海防艦デ・ゼーヴェン・プロヴィンシェンは1933年反乱後に除籍・練習艦へ改装中で、
        // 1936年にスーラバヤと改名し1937年3月に再就役。1935年1月時点では出撃不可のため、
        // 主力艦隊を足止めしないよう単独艦隊で修理中（repairJob・1935-01-01から790日で
        // 1937-03-01完了）としてスラバヤに置く。1935年1月時点の艦名で置く。
        mkFleet('nl_1935_soerabaia_refit', '蘭印艦隊（デ・ゼーヴェン・プロヴィンシェン改装中）', 'スーラバヤ改装中', 'NL', 'PB', 'double_column', 'soerabaja', 600, [
          mkShip('デ・ゼーヴェン・プロヴィンシェン', 'soerabaia', null,
            { repairJob: { daysLeft: 790, baseId: 'soerabaja', label: '練習艦改装・再就役準備' } })
        ]),
        mkFleet('nl_1935_sub', '蘭印潜水隊（K-XIV・K-XI）', '蘭潜水隊', 'NL', 'SS', 'double_column', 'soerabaja', 900, [mkShip('K-XIV', 'k_xiv_class'), mkShip('K-XI', 'k_xi_class')]),
        // 豪州艦隊（シドニー母港、カウンティ級・V/W級は代理艦級）
        mkFleet('au_1935_fleet', '豪州艦隊（シドニー駐留）', '豪州艦隊', 'AU', 'CA', 'double_column', 'sydney', 2000, [
          mkShip('オーストラリア', 'au_county_ca'), mkShip('キャンベラ', 'au_county_ca'),
          mkShip('スチュアート', 'au_vw_dd'), mkShip('ヴァンパイア', 'au_vw_dd'), mkShip('アルバトロス', 'au_albatross_av')
        ]),
        // 仏印艦隊（サイゴン。1935年1月の旗艦はプリモゲ、ラモット・ピケ就任は1936年1月。
        // 空母ベアルンは地中海・大西洋在泊で太平洋には来ず、1945年に航空機輸送艦として
        // 仏印へ派遣されるため初期配置には入れず1945年解禁のままにする）
        mkFleet('fr_1935_indochina', '仏印艦隊（サイゴン駐留）', '仏印艦隊', 'FR', 'CL', 'double_column', 'saigon', 1400, /* サイゴンは下流河川港（軽巡以下入港可）のためサイゴン停泊へ戻した（2026-12-22 河川港第1段階） */ [
          mkShip('プリモゲ', 'duguay_trouin_cl'), mkShip('アミラル・シャルネ', 'bougainville_aviso'),
          mkShip('タユール', 'tahure_aviso'), mkShip('マルヌ', 'marne_aviso'), mkShip('フランシス・ガルニエ', 'francis_garnier_gunboat'), mkShip('アルギュス', 'argus_gunboat'), mkShip('ドゥダール・ド・ラグレ', 'doudart_gunboat')
        ]),
        // シャム海軍（バンコク、旧英R級駆逐艦は代理艦級）
        mkFleet('th_1935_fleet', 'シャム海軍（バンコク駐留）', 'シャム艦隊', 'TH', 'TP', 'double_column', 'bangkok', 1000, [
          mkShip('ラタナコーシン', 'th_rattanakosin_gunboat'), mkShip('スコータイ', 'th_rattanakosin_gunboat'), mkShip('プラ・ルアン', 'th_phra_ruang_dd')
        ]),
        // ソ連太平洋艦隊（1932年創設）。1935年1月時点は巡洋艦・駆逐艦不在で、
        // 鉄道輸送で組み立てた哨戒艦と魚雷艇・潜水艦が中心（ヴォイコフ・スターリンの回航は1936年）
        mkFleet('su_1935_pacific', 'ソ連太平洋艦隊（ウラジオストク駐留）', '太平洋艦隊', 'SU', 'PB', 'double_column', 'vladivostok', 1200, [
          mkShip('ヴォロフスキー', 'su_patrol_ship', { mbr2: 1 }), mkShip('クラスヌイ・ヴィンペル', 'su_patrol_ship'),
          mkShip('ジェルジンスキー', 'su_patrol_ship'), mkShip('キーロフ', 'su_patrol_ship')
        ]),
        mkFleet('su_1935_amur', 'ソ連アムール小艦隊（ハバロフスク駐留）', 'アムール小艦隊', 'SU', 'PB', 'double_column', 'khabarovsk', 900, [
          mkShip('レーニン', 'shkval_monitor'), mkShip('スヴェルドロフ', 'shkval_monitor')
        ]),
        mkFleet('su_1935_sub', 'ソ連太平洋艦隊潜水隊（シチュカ級）', 'ソ連潜水隊', 'SU', 'SS', 'double_column', 'vladivostok', 1000, [
          mkShip('シチュカ', 'shchuka_ss'), mkShip('オークニ', 'shchuka_ss'), mkShip('パルトゥス', 'shchuka_ss'), mkShip('デルフィン', 'shchuka_ss')
        ]),
        mkFleet('su_1935_sub2', 'ソ連太平洋艦隊潜水隊（レーニネツ級）', 'ソ連潜水隊2', 'SU', 'SS', 'double_column', 'vladivostok', 1000, [
          mkShip('レーニネツ', 'leninets_ss'), mkShip('スタリネット', 'leninets_ss'), mkShip('カラシ', 'leninets_ss')
        ]),
        // 満州国軍 江防艦隊（順天級・定辺級砲艦4隻）。松花江・黒龍江・烏蘇里江の
        // 国境警備専用で冬季は凍結係留。佳木斯（松花江下流・河川港）に停泊
        mkFleet('man_1935_jiangfang', '満州国軍 江防艦隊（松花江・黒龍江警備）', '江防艦隊', 'MAN', 'PB', 'double_column', 'jiamusi', 600, [
          mkShip('順天', 'man_shuntian_pb'), mkShip('養民', 'man_shuntian_pb'),
          mkShip('定辺', 'man_dingbian_pb'), mkShip('親仁', 'man_dingbian_pb')
        ])
      ];
      return fleets1935;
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

  // 難易度（2026-12-27 ユーザーの決定）: NORMAL / EASY の2つ。
  // EASYはプレイヤー陣営の初期資源（15物資）が多い状態でスタートする。
  // 開始画面で選び途中変更不可。セーブへ保存し、旧セーブはNORMAL。
  const DIFFICULTY_MODES = ['NORMAL', 'EASY'];
  const EASY_INITIAL_RESOURCE_BONUS_RATE = 0.5; // 初期資源+50%
  const normalizeDifficulty = (v) => (v === 'EASY' ? 'EASY' : 'NORMAL');
  // EASY初期資源: プレイヤー所有拠点の各物資へ初期総量の+50%を、
  // 現在在庫の割合で配分し保管上限（maxStock）を超えない範囲で置く。
  // 上限で置き切れない分は余地のある拠点へ回す。他陣営は変えない。
  function applyEasyInitialResources(state) {
    const owned = (state.bases || []).filter((b) => b && b.owner === (state.playerSide || 'JP'));
    const added = {};
    RESOURCE_TYPES.forEach(({ key }) => {
      const total = owned.reduce((a, b) => a + (Number.isFinite(b[key]) ? Math.max(0, b[key]) : 0), 0);
      let remaining = Math.round(total * EASY_INITIAL_RESOURCE_BONUS_RATE);
      const target = remaining;
      for (let pass = 0; pass < 6 && remaining > 0; pass++) {
        const open = owned.filter((b) => (b[key] || 0) < (b.maxStock?.[key] || 0));
        if (!open.length) break;
        const weightOf = (b) => (pass === 0 ? Math.max(0, b[key] || 0) : (b.maxStock?.[key] || 0));
        const wTotal = open.reduce((a, b) => a + weightOf(b), 0);
        if (!wTotal) break;
        let placed = 0;
        open.forEach((b) => {
          const want = pass === 5 ? remaining : Math.round(remaining * weightOf(b) / wTotal);
          const add = Math.max(0, Math.min((b.maxStock?.[key] || 0) - (b[key] || 0), want, remaining - placed));
          if (add > 0) { b[key] = (b[key] || 0) + add; placed += add; }
        });
        if (!placed) break;
        remaining -= placed;
      }
      added[key] = target - remaining;
    });
    return added;
  }

  function createStrategicScenarioState(scenarioId = 'long_1935_01_01', playerSide = 'JP', difficulty = 'NORMAL') {
    const logi = global.SolomonLogistics;
    logi?.importPendingAirScrap?.([]); // 前ゲームの廃棄調整を持ち越さない
    // ショートシナリオ（ソロモン・真珠湾）は専用画面で扱い、戦略状態は作らない
    const sc = STRATEGIC_SCENARIOS.find((s) => s.id === scenarioId && !s.disabled && s.kind === 'long') || STRATEGIC_SCENARIOS[0];
    const startTurn = dateToStrategicTurn(sc.startYear, sc.startMonth, sc.startDay, 3);
    global.SolomonShips?.setEraYear?.(sc.startYear);
    const stratBases = createStrategicBases(sc.id), factions = {};
    // 初期備蓄の適正化: 原料系は数ヶ月分を国別テーブルで配分する（平時は輸入で補う前提）
    if (sc.id === 'long_1935_01_01') {
      const INITIAL_STOCK_TARGETS = {
        JP: { crudeOil: 45000, ironOre: 55000, bauxite: 5000, scrapIron: 12000, machineTools: 7000 },
        MAN: { ironOre: 20000 },
        US: { crudeOil: 60000, ironOre: 25000, bauxite: 20000, scrapIron: 20000, machineTools: 12000 },
        UK: { crudeOil: 20000, ironOre: 15000, bauxite: 12000 },
        NL: { crudeOil: 25000 },
        CN: { ironOre: 15000 }
      };
      // 地理配分: 備蓄は精製・製鉄・精錬拠点と大港湾へ集積させる（総量は不変）
      const STOCK_WEIGHT = {
        crudeOil: (b) => (b.industry?.refinery || 0) * 6 + ((b.portLv || 0) >= 4 ? 2 : 0),
        ironOre: (b) => (b.industry?.steelWorks || 0) * 6 + ((b.portLv || 0) >= 4 ? 2 : 0),
        bauxite: (b) => (b.industry?.aluminumSmelter || 0) * 6 + ((b.portLv || 0) >= 4 ? 2 : 0),
        scrapIron: (b) => (b.industry?.steelWorks || 0) * 6 + ((b.portLv || 0) >= 4 ? 2 : 0),
        machineTools: (b) => (b.industry?.militaryFactory || 0) * 4 + (b.industry?.civilianFactory || 0) * 2 + ((b.portLv || 0) >= 4 ? 2 : 0)
      };
      Object.entries(INITIAL_STOCK_TARGETS).forEach(([owner, targets]) => {
        const owned = stratBases.filter((b) => b.owner === owner);
        Object.entries(targets).forEach(([key, target]) => {
          owned.forEach((b) => { b[key] = 0; }); // 汎用初期在庫を置き換え、総量を目標値に一致させる
          const weightOf = STOCK_WEIGHT[key] || ((b) => b.maxStock?.[key] || 0);
          let remaining = target;
          for (let pass = 0; pass < 4 && remaining > 0; pass++) {
            const open = owned.filter((b) => (b[key] || 0) < (b.maxStock?.[key] || 0) && weightOf(b) > 0);
            const wTotal = open.reduce((a, b) => a + weightOf(b), 0);
            if (!open.length || !wTotal) break;
            let placed = 0;
            open.forEach((b) => {
              const want = Math.round(remaining * weightOf(b) / wTotal);
              const add = Math.min((b.maxStock?.[key] || 0) - (b[key] || 0), want);
              b[key] = (b[key] || 0) + add; placed += add;
            });
            if (!placed) break;
            remaining -= placed;
          }
        });
      });
    }
    (logi?.ALL_FACTIONS || ['JP', 'US']).forEach((code) => {
      factions[code] = { techBonuses: {}, doctrine: { formationBonuses: {} } };
      logi?.ensureFactionProgression?.(factions[code], code, sc.startYear);
    });

    const initialAutoConvoys = (sc.id === 'long_1935_01_01') && playerSide === 'JP'
      ? [{
          id: 'auto_convoy_dalian_kitakyushu', name: '日満資源還送航路（大連⇔北九州）', owner: 'JP',
          fleetId: 'jp_1935_manchu_convoy', fromBaseId: 'dalian', toBaseId: 'kitakyushu',
          outboundResources: ['ironOre', 'iron', 'food', 'coal', 'scrapIron'], returnResources: ['ammo', 'cement', 'heavyOil', 'machineTools'],
          phase: 'outbound', departedTurn: -1, active: true
        }]
      : [];

    const state = {
      mode: 'strategic', scenarioId: sc.id, scenarioTitle: sc.title, eraYear: sc.startYear, eraMonth: sc.startMonth, playerSide,
      difficulty: normalizeDifficulty(difficulty),
      strategicTurnDays: 3, currentTurn: startTurn, bases: stratBases, fleets: createScenarioInitialFleets(sc.id, stratBases), factions,
      stockpile: createInitialStockpile(playerSide, sc.startYear),
      factoryQueue: [], facilityQueue: [], autoConvoys: initialAutoConvoys, landConvoys: [],
      aidRoutes: createInitialAidRouteStates(sc.startYear),
      tradeContracts: (sc.id === 'long_1935_01_01') && playerSide === 'JP' ? INITIAL_TRADE_CONTRACTS.map((c) => ({ ...c })) : [],
      // 外交状態は historical.diplomacyPairs が正本（初期関係値は INITIAL_DIPLOMACY からペア生成時に取り込む）
      rngSeed: (Date.now() ^ 0x85ebca6b) >>> 0,
      // 天候第1段階: 個別ストーム生成用seed（個体は保存せず決定的に再生成）
      weatherSeed: (Date.now() ^ 0x51ab3c9d) >>> 0,
      intelCatalog: logi?.createDefaultIntelCatalog ? logi.createDefaultIntelCatalog() : {},
      // 1935年1月時点で工事中の艦（加賀=一段甲板化改装1935年6月竣工、最上・三隈=1935年夏竣工、平海=1936年6月完成）
      // 1935年1月時点で起工済み・改装中の艦（残日数は竣工日までの実日数。改装艦は改装後艦級で竣工）
      buildQueue: (sc.id === 'long_1935_01_01') ? [
        { id: 'build_init_kaga', baseId: 'sasebo', baseShort: '佐世保', owner: 'JP', classKey: 'kaga_cv', shipName: '加賀', daysLeft: 175, totalDays: 175 },
        { id: 'build_init_mogami', baseId: 'kure', baseShort: '呉', owner: 'JP', classKey: 'mogami_cl', shipName: '最上', daysLeft: 210, totalDays: 210 },
        { id: 'build_init_mikuma', baseId: 'sasebo', baseShort: '佐世保', owner: 'JP', classKey: 'mogami_cl', shipName: '三隈', daysLeft: 240, totalDays: 240 },
        { id: 'build_init_pinghai', baseId: 'shanghai', baseShort: '上海', owner: 'CN', classKey: 'ninghai_cl', shipName: '平海', daysLeft: 534, totalDays: 900 },
        { id: 'build_init_shinshumaru', baseId: 'kure', baseShort: '呉', owner: 'JP', classKey: 'lsv_shinshumaru', shipName: '神州丸', daysLeft: 56, totalDays: 56 },
        { id: 'build_init_ariake', baseId: 'kobe', baseShort: '神戸', owner: 'JP', classKey: 'hatsuharu_dd', shipName: '有明', daysLeft: 83, totalDays: 83 },
        { id: 'build_init_yugure', baseId: 'maizuru', baseShort: '舞鶴', owner: 'JP', classKey: 'hatsuharu_dd', shipName: '夕暮', daysLeft: 88, totalDays: 88 },
        { id: 'build_init_i6', baseId: 'kobe', baseShort: '神戸', owner: 'JP', classKey: 'kaidai_ss', shipName: '伊6', daysLeft: 134, totalDays: 134 },
        { id: 'build_init_ro34', baseId: 'kobe', baseShort: '神戸', owner: 'JP', classKey: 'ro_boat_ss', shipName: '呂34', daysLeft: 150, totalDays: 150 },
        { id: 'build_init_shiratsuyu', baseId: 'sasebo', baseShort: '佐世保', owner: 'JP', classKey: 'shiratsuyu_dd', shipName: '白露', daysLeft: 597, totalDays: 597 },
        { id: 'build_init_shigure', baseId: 'yokosuka', baseShort: '横須賀', owner: 'JP', classKey: 'shiratsuyu_dd', shipName: '時雨', daysLeft: 615, totalDays: 615 },
        { id: 'build_init_murasame', baseId: 'osaka', baseShort: '阪神', owner: 'JP', classKey: 'shiratsuyu_dd', shipName: '村雨', daysLeft: 737, totalDays: 737 },
        { id: 'build_init_yudachi', baseId: 'sasebo', baseShort: '佐世保', owner: 'JP', classKey: 'shiratsuyu_dd', shipName: '夕立', daysLeft: 737, totalDays: 737 },
        { id: 'build_init_suzuya', baseId: 'yokosuka', baseShort: '横須賀', owner: 'JP', classKey: 'mogami_cl', shipName: '鈴谷', daysLeft: 1034, totalDays: 1034 },
        { id: 'build_init_kumano', baseId: 'kobe', baseShort: '神戸', owner: 'JP', classKey: 'mogami_cl', shipName: '熊野', daysLeft: 1034, totalDays: 1034 },
        { id: 'build_init_soryu', baseId: 'kure', baseShort: '呉', owner: 'JP', classKey: 'soryu_cv', shipName: '蒼龍', daysLeft: 1093, totalDays: 1093 },
        { id: 'build_init_chitose', baseId: 'kure', baseShort: '呉', owner: 'JP', classKey: 'chitose_cs', shipName: '千歳', daysLeft: 1301, totalDays: 1301 },
        { id: 'build_init_chiyoda', baseId: 'kure', baseShort: '呉', owner: 'JP', classKey: 'chitose_cs', shipName: '千代田', daysLeft: 1460, totalDays: 1460 },
        { id: 'build_init_tone', baseId: 'sasebo', baseShort: '佐世保', owner: 'JP', classKey: 'tone_ca', shipName: '利根', daysLeft: 1419, totalDays: 1419 },
        { id: 'build_init_nagato', baseId: 'kure', baseShort: '呉', owner: 'JP', classKey: 'nagato_bb', shipName: '長門', daysLeft: 395, totalDays: 395 },
        { id: 'build_init_kirishima', baseId: 'sasebo', baseShort: '佐世保', owner: 'JP', classKey: 'kongo_bb', shipName: '霧島', daysLeft: 524, totalDays: 524 },
        { id: 'build_init_mutsu', baseId: 'yokosuka', baseShort: '横須賀', owner: 'JP', classKey: 'nagato_bb', shipName: '陸奥', daysLeft: 638, totalDays: 638 },
        { id: 'build_init_hyuga', baseId: 'kure', baseShort: '呉', owner: 'JP', classKey: 'ise_bb', shipName: '日向', daysLeft: 699, totalDays: 699 },
        // 米国東海岸建造艦（判断14）: 全6隻とも東海岸建造（フェルプス=ベスレヘム・
        // フォアリバー、クインシー／ヴィンセンス=ベスレヘム・クインシー、ポーター=
        // ニューヨーク・シップビルディング（カムデン）、ヨークタウン／エンタープライズ=
        // ニューポート・ニューズ）。西海岸船台を占有せず、レンジャーと同じ回航方式
        // （historicalArrival）で就役＋パナマ運河経由の太平洋回航までを表す。
        // daysLeftは従来の到着時期を維持。回航ジョブは建造消費・船台占有に数えない。
        { id: 'build_init_phelps', baseId: 'san_francisco', baseShort: 'サンフランシスコ', owner: 'US', classKey: 'porter_dd', shipName: 'フェルプス', daysLeft: 421, totalDays: 421, historicalArrival: { fromShipyard: 'ベスレヘム（フォアリバー）' } },
        { id: 'build_init_quincy', baseId: 'san_francisco', baseShort: 'サンフランシスコ', owner: 'US', classKey: 'neworleans_ca', shipName: 'クインシー', daysLeft: 525, totalDays: 525, historicalArrival: { fromShipyard: 'ベスレヘム（クインシー）' } },
        { id: 'build_init_porter', baseId: 'san_francisco', baseShort: 'サンフランシスコ', owner: 'US', classKey: 'porter_dd', shipName: 'ポーター', daysLeft: 604, totalDays: 604, historicalArrival: { fromShipyard: 'ニューヨーク・シップビルディング（カムデン）' } },
        { id: 'build_init_vincennes', baseId: 'san_francisco', baseShort: 'サンフランシスコ', owner: 'US', classKey: 'neworleans_ca', shipName: 'ヴィンセンス', daysLeft: 785, totalDays: 785, historicalArrival: { fromShipyard: 'ベスレヘム（クインシー）' } },
        { id: 'build_init_yorktown', baseId: 'san_francisco', baseShort: 'サンフランシスコ', owner: 'US', classKey: 'yorktown_cv', shipName: 'ヨークタウン', daysLeft: 1003, totalDays: 1003, historicalArrival: { fromShipyard: 'ニューポート・ニューズ', airUnits: { f3f: 18, sb2u: 18 } } },
        { id: 'build_init_enterprise', baseId: 'san_francisco', baseShort: 'サンフランシスコ', owner: 'US', classKey: 'yorktown_cv', shipName: 'エンタープライズ', daysLeft: 1227, totalDays: 1227, historicalArrival: { fromShipyard: 'ニューポート・ニューズ', airUnits: { f3f: 18, sb2u: 18 } } },
        // レンジャー: 1934年6月就役、1935年3月28日ノーフォーク出航→4月15日サンディエゴ到着（回航をキューで表す）
        { id: 'build_init_ranger', baseId: 'san_diego', baseShort: 'サンディエゴ', owner: 'US', classKey: 'ranger_cv', shipName: 'レンジャー', daysLeft: 104, totalDays: 104, historicalArrival: { preferredFleetId: 'us_1935_pacific', airUnits: { f4b_4: 18, sbu_1: 18 } } },
        { id: 'build_init_sydney', baseId: 'sydney', baseShort: 'シドニー', owner: 'AU', classKey: 'au_leander_cl', shipName: 'シドニー', daysLeft: 266, totalDays: 266 },
        { id: 'build_init_deruyter', baseId: 'soerabaja', baseShort: 'スラバヤ', owner: 'NL', classKey: 'de_ruyter', shipName: 'デ・ロイテル', daysLeft: 641, totalDays: 641 }
      ].map((q) => ({ ...q, historicalInit: true })) : [], pendingEncounters: [],
      triggeredEventIds: STRATEGIC_TIMELINE_EVENTS.filter((ev) => sc.startYear > ev.year || (sc.startYear === ev.year && sc.startMonth >= ev.month)).map((ev) => ev.id),
      // 満州国軍装備の旧セーブ移行マーカー（2026-12-26監査）。新規シナリオは
      // 移行済みとして始め、正規に取得した日本装備・奉天の日本機を
      // セーブ読込のたびに変換・転送しない。旧セーブは移行時に立てる。
      manArmyMigration20261226: true
    };
    if (state.difficulty === 'EASY') applyEasyInitialResources(state);
    global.SolomonHistorical?.ensureHistoricalSystems?.(state);
    seedLimitedUnitLedger(state); // 初期配備を原資として確定（損失でlifetime枠を復活させない）
    return state;
  }

  global.SolomonStrategicWorld = {
    getStrategicDateInfo,
    RESOURCE_CATEGORIES, RESOURCE_TYPES,
    INDUSTRIAL_FACILITY_TYPES, POTENTIAL_MAJOR_DEPOSITS, REFINING_RECIPES,
    STRATEGIC_SCENARIOS, STRATEGIC_FACTION_PROFILES, TRADE_EXPORT_CAPACITY, TRADE_PRICES, OFFMAP_RESOURCE_INFLOW, INITIAL_DIPLOMACY,
    STRATEGIC_BASE_ROWS, STRATEGIC_RAILWAYS, RIVER_ROUTE_EDGES, SEA_ROUTE_FERRY, SEA_ROUTE_DELETED, seaRouteKindOf, BASE_PRODUCTION_BALANCE, PRIMARY_PRODUCTION_RATES, primaryProductionOf, buildMaxStockOf, AID_CHIANG_ROUTES, createInitialAidRouteStates,
    isHomelandBase,
    STRATEGIC_SEA_ZONES, SHIP_BUILD_CATALOG, AIRCRAFT_BUILD_CATALOG, GROUND_BUILD_CATALOG,
    DIFFICULTY_MODES, EASY_INITIAL_RESOURCE_BONUS_RATE, normalizeDifficulty, applyEasyInitialResources,
    createInitialStockpile, isCatalogEntryUnlocked, manSharedShipClass, getAvailableBuildCatalog, getAvailableAircraftCatalog, getAvailableGroundCatalog,
    isProductionOpen, getProductionWindow, procurementProductionOpen,
    LIMITED_UNIT_CAPS, limitedCapOf, countLimitedHoldings, limitedCapRoom, commitLimitedCap, seedLimitedUnitLedger, limitedKeysOf,
    STRATEGIC_TIMELINE_EVENTS, buildInitialResourceCaps, createStrategicBases, createScenarioInitialFleets, createStrategicScenarioState
  };
})(window);