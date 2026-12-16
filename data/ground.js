(function(global) {
  const rngRandom = () => global.SolomonRng ? global.SolomonRng.random() : Math.random();
  // 陸軍工廠生産・備蓄プール解体スペック定義ヘルパー: [minYear, lotSize, buildDays, [fuel, ammo, cement], [scrapFuel, scrapAmmo, scrapCement], reqTech?, dev?]
  // dev = 兵器開発ノード生成仕様 [seq, 設計開始年, 開発日数, tier, col, 前提キー, 上書き{key,name,desc,exclusive}?]（data/tech-tree.js が生成）
  const mkGroundBuild = (minYear, lotSize, buildDays, cost, scrap, reqTech = null, dev = null) => ({
    minYear, lotSize, buildDays, cost, scrap, ...(reqTech ? { reqTech } : {}), ...(dev ? { dev } : {})
  });

  const LAND_TERRAIN_TYPES = {
    road:          { key: 'road', label: '整備道路', speedMul: 1.0, heavySpeedMul: 0.90, supplyEff: 1.0, heavyWeaponAllowed: true, armorAttrition: 0, note: '車両・重砲の通行が容易で補給効率100%' },
    coastal_track: { key: 'coastal_track', label: '沿岸道・軽易路', speedMul: 0.65, heavySpeedMul: 0.45, supplyEff: 0.75, heavyWeaponAllowed: true, armorAttrition: 0.03, note: '移動速度65%・補給効率75%・重砲は半速' },
    jungle:        { key: 'jungle', label: '密林・山岳路', speedMul: 0.35, heavySpeedMul: 0.0, supplyEff: 0.40, heavyWeaponAllowed: false, armorAttrition: 0.08, note: '悪路（速度35%・補給効率40%・重要塞砲通行不可・車両損耗大）' },
    railway:       { key: 'railway', label: '鉄道沿線', speedMul: 1.35, heavySpeedMul: 1.20, supplyEff: 1.0, heavyWeaponAllowed: true, armorAttrition: 0, note: '鉄道輸送・沿線行軍（速度135%・補給効率100%）' }
  };

  // [key, name, category, cargoWeight, extra]
  // 将来の11陣営（JP, US, UK, NL, AU, IT, DE, CN, CCP, MAN, TH）拡張を見据え owners 配列にも対応
  const GROUND_WEAPON_ROWS = [
    ['bulldozer', '大型ブルドーザー', 'heavyMachinery', 4, { owner: 'BOTH', buildPower: 18, speedMul: 0.70, note: '飛行場・陣地の急速設営に不可欠な重機（燃料消費あり）', build: mkGroundBuild(1935, 4, 18, [85, 40, 120], [25, 15, 45]) }],
    ['grader', 'ロードグレーダー・転圧機', 'heavyMachinery', 4, { owner: 'BOTH', buildPower: 14, speedMul: 0.70, note: '滑走路の整地・転圧を担う土木機械', build: mkGroundBuild(1935, 4, 18, [80, 35, 115], [25, 10, 40]) }],
    ['daihatsu_lc', '大発動艇（大発）', 'landingCraft', 3, { owner: 'JP', speedMul: 0.80, note: '日本軍の主力上陸用舟艇・泊地揚陸と強襲上陸を支援', build: mkGroundBuild(1937, 6, 21, [100, 60, 145], [35, 20, 55], 'jp_arm_landing_1937') }],
    ['lvt_amtrac', 'LVT水陸両用車', 'landingCraft', 3, { owner: 'US', softAttack: 4, armor: 2, speedMul: 0.80, note: '米海兵隊の水陸両用装軌車・珊瑚礁を越えて上陸可能' , build: mkGroundBuild(1941, 6, 21, [105, 70, 150], [35, 25, 55], 'us_amphib_doctrine_dev') }],
    ['type92_hmg', '九二式重機関銃', 'infantryWeapon', 1, { owner: 'JP', softAttack: 6, defense: 8, speedMul: 1.0, note: '日本陸海軍陸戦隊の標準重機関銃・水際防御と拠点防衛の要', build: mkGroundBuild(1935, 12, 15, [45, 80, 70], [15, 25, 25]) }],
    ['type96_25mm', '九六式25mm連装機銃', 'antiAir', 1, { owner: 'JP', airAttack: 10, softAttack: 6, coastalAttack: 4, defense: 6, towWeight: 1, speedMul: 0.85, note: '海軍陸戦隊・基地防空の主力機関砲（上陸舟艇への水平射撃も可）', build: mkGroundBuild(1936, 10, 18, [60, 110, 95], [20, 35, 35], 'jp_25mm_aa_net') }],
    ['type91_10cm', '九一式十糎榴弾砲', 'artillery', 2, { owner: 'JP', softAttack: 13, hardAttack: 5, coastalAttack: 6, towWeight: 1, speedMul: 0.85, note: '1935年時点の日本陸軍師団砲兵の主力軽榴弾砲', build: mkGroundBuild(1935, 6, 18, [65, 110, 95], [20, 35, 35]) }],
    ['type96_15cm', '九六式十五糎榴弾砲', 'artillery', 3, { owner: 'JP', softAttack: 18, hardAttack: 8, coastalAttack: 10, towWeight: 2, speedMul: 0.85, note: '日本陸軍の主力重榴弾砲・地上陣地制圧に絶大な威力', build: mkGroundBuild(1937, 4, 24, [95, 150, 135], [30, 50, 50], 'jp_army_1937') }],
    ['jp_14cm_coastal', '三年式14cm単装沿岸砲', 'coastalArtillery', 3, { owner: 'JP', softAttack: 12, hardAttack: 12, coastalAttack: 18, towWeight: 2, speedMul: 0.85, note: '軽巡洋艦の主砲を転用した海軍陸戦隊の主力沿岸砲（輸送・据付容易）', build: mkGroundBuild(1938, 4, 24, [90, 145, 140], [30, 45, 50], 'jp_arm_landing_1937') }],
    ['jp_127mm_aa', '八九式12.7cm連装高角砲', 'antiAir', 3, { owner: 'JP', airAttack: 18, softAttack: 10, hardAttack: 10, coastalAttack: 14, towWeight: 2, speedMul: 0.85, note: '主要要塞・航空基地に配備される高射・対艦両用の重高角砲', build: mkGroundBuild(1940, 4, 27, [110, 175, 165], [35, 55, 60], 'jp_arm_aa_1940') }],
    ['jp_15cm_coastal', '四五式15cm加農砲（要塞砲）', 'coastalArtillery', 5, { owner: 'JP', needsEmplacement: true, softAttack: 15, hardAttack: 18, coastalAttack: 25, towWeight: 4, speedMul: 0.85, note: '重巡・軽巡にも有効打を与える重沿岸砲（要塞陣地・セメント据付必須）', build: mkGroundBuild(1943, 2, 30, [120, 190, 210], [40, 60, 75], 'jp_arm_fortress_1943') }],
    ['jp_20cm_coastal', '三年式20cm単装沿岸砲', 'coastalArtillery', 7, { owner: 'JP', needsEmplacement: true, softAttack: 18, hardAttack: 26, coastalAttack: 34, towWeight: 6, speedMul: 0.85, note: '旧式装甲巡洋艦の主砲を転用した最大級の要塞巨砲（大重量・要塞化必須）', build: mkGroundBuild(1943, 2, 36, [150, 230, 260], [50, 75, 95], 'jp_arm_fortress_1943') }],
    ['type88_75mm_aa', '八八式七糎野戦高射砲', 'antiAir', 2, { owner: 'JP', airAttack: 12, hardAttack: 7, coastalAttack: 5, towWeight: 1, speedMul: 0.85, note: '陸海軍共通の標準高射砲・移動と展開が比較的容易', build: mkGroundBuild(1938, 6, 21, [80, 130, 115], [25, 45, 40], 'jp_arm_aa_1938') }],
    ['us_5in51_coastal', '5インチ51口径単装沿岸砲', 'coastalArtillery', 3, { owner: 'US', softAttack: 13, hardAttack: 14, coastalAttack: 20, towWeight: 2, speedMul: 0.85, note: '米海兵防御大隊の主力平射沿岸砲・高い発射速度で駆逐艦・輸送船を阻止' , build: mkGroundBuild(1935, 4, 24, [95, 150, 145], [30, 50, 50]) }],
    ['us_5in38_dp', '5インチ38口径単装両用砲', 'coastalArtillery', 4, { owner: 'US', airAttack: 18, softAttack: 12, hardAttack: 13, coastalAttack: 19, towWeight: 3, speedMul: 0.85, note: '対空・対艦の双方に極めて高い性能を発揮する米軍最優秀両用砲' , build: mkGroundBuild(1938, 4, 27, [115, 180, 170], [38, 60, 62], 'us_5in38_fcs') }],
    ['us_155mm_gpf', '155mmカノン砲 M1918(GPF)', 'coastalArtillery', 5, { owner: 'US', needsEmplacement: true, softAttack: 18, hardAttack: 18, coastalAttack: 24, towWeight: 4, speedMul: 0.85, note: '長射程・大威力の重カノン砲・大型艦の艦砲射撃にも対抗可能' , build: mkGroundBuild(1935, 2, 30, [125, 195, 215], [42, 65, 78]) }],
    ['us_90mm_aa', '90mm高射砲 M1', 'antiAir', 3, { owner: 'US', airAttack: 16, softAttack: 10, hardAttack: 14, coastalAttack: 10, towWeight: 2, speedMul: 0.85, note: 'B-17級の高高度爆撃機にも届く強力高射砲（対艦・対戦車水平射撃も可）' , build: mkGroundBuild(1940, 4, 24, [100, 160, 150], [33, 53, 55]) }],
    ['bofors_40mm', 'ボフォース40mm機関砲', 'antiAir', 2, { owner: 'US', airAttack: 16, softAttack: 7, coastalAttack: 5, defense: 6, towWeight: 1, speedMul: 0.85, note: '低空襲撃機に対して絶大な弾幕を張る高性能対空機関砲' , build: mkGroundBuild(1942, 8, 18, [75, 130, 110], [25, 43, 40], 'us_bofors_oerlikon') }],
    ['su_maxim_hmg', 'マキシム重機関銃', 'infantryWeapon', 1, { owner: 'SU', softAttack: 6, defense: 8, speedMul: 1.0, note: 'ソ連軍の標準重機関銃', build: mkGroundBuild(1935, 12, 15, [45, 80, 70], [15, 25, 25]) }],
    ['su_76mm_field', '76mm野砲 M1902/30', 'artillery', 2, { owner: 'SU', softAttack: 11, hardAttack: 5, coastalAttack: 6, towWeight: 1, speedMul: 0.85, note: 'ソ連軍師団砲兵の主力野砲', build: mkGroundBuild(1935, 8, 18, [58, 98, 84], [19, 32, 29]) }],
    ['su_122mm_howitzer', '122mm榴弾砲 M1910/30', 'artillery', 3, { owner: 'SU', softAttack: 16, hardAttack: 7, coastalAttack: 9, towWeight: 2, speedMul: 0.85, note: 'ソ連軍の師団・軍団重榴弾砲', build: mkGroundBuild(1935, 4, 22, [85, 135, 125], [28, 44, 42]) }],
    ['su_t26', 'T-26軽戦車', 'armor', 3, { owner: 'SU', softAttack: 11, hardAttack: 7, armor: 3, speedMul: 0.95, note: 'ソ連軍の主力軽戦車（45mm砲）', build: mkGroundBuild(1935, 6, 21, [98, 108, 134], [32, 36, 46]) }],
    ['su_bt5', 'BT-5快速戦車', 'armor', 3, { owner: 'SU', softAttack: 11, hardAttack: 7, armor: 2, speedMul: 1.05, note: 'クリスティー式快速戦車・機動戦重視', build: mkGroundBuild(1935, 6, 21, [100, 110, 136], [33, 37, 47]) }],
    ['su_37mm_aa', '37mm高射機関砲 M1939', 'antiAir', 2, { owner: 'SU', airAttack: 13, softAttack: 7, defense: 6, towWeight: 1, speedMul: 0.85, note: 'ソ連軍の標準軽高射砲', build: mkGroundBuild(1939, 8, 18, [70, 120, 105], [23, 40, 36]) }],
    ['cn_75mm_field', 'クルップ75mm野砲', 'artillery', 2, { owner: 'CN', softAttack: 11, hardAttack: 5, coastalAttack: 6, towWeight: 1, speedMul: 0.85, note: '中華民国国民革命軍の師団野砲（中央直轄砲兵が主体、地方師団は砲兵なしが普通）', procurement: { mode: 'import', supplier: 'ドイツ（クルップ）', from: [1935, 1], until: [1938, 6], weight: 2, totalCap: 220 }, build: mkGroundBuild(1935, 6, 18, [60, 100, 88], [20, 32, 30]) }],
    ['cn_20mm_aa', '20mm対空機関砲（ゾロターン／マドセン／ブレダ）', 'antiAir', 1, { owner: 'CN', airAttack: 8, softAttack: 5, defense: 5, towWeight: 1, speedMul: 0.85, note: '中華民国軍の主要都市・飛行場防空を担う20mm機関砲', procurement: { mode: 'import', supplier: 'スイス／デンマーク／イタリア', from: [1935, 1], until: [1938, 6], weight: 2, totalCap: 160 }, build: mkGroundBuild(1935, 8, 18, [55, 100, 85], [18, 33, 28]) }],
    ['type89_iro', '八九式中戦車（イ号）', 'armor', 3, { owner: 'JP', softAttack: 10, hardAttack: 6, armor: 4, speedMul: 0.95, note: '1935年時点の日本陸軍主力戦車・歩兵直協と陣地突破を担う', build: mkGroundBuild(1935, 6, 21, [95, 105, 130], [30, 35, 45]) }],
    ['type97_chiha', '九七式中戦車（チハ）', 'armor', 4, { owner: 'JP', softAttack: 14, hardAttack: 10, armor: 6, speedMul: 0.95, note: '日本軍の主力中戦車・歩兵支援と陣地突破に有効', build: mkGroundBuild(1937, 6, 24, [125, 140, 175], [40, 45, 65], 'jp_wpn_chiha', [27,1936,540,1,0,'jp_arm_inf_1936',{'desc':'九七式中戦車の設計・量産体制を確立（チハ系譜の起点）'}]) }],
    ['truck', '軍用トラック（輜重自動車）', 'logistics', 2, { owner: 'BOTH', speedMul: 1.8, towCap: 2, note: '後方輸送と砲牽引を担う。道路で高速、保有糧食量が増えるが燃料を消費', build: mkGroundBuild(1935, 12, 15, [70, 40, 90], [20, 10, 30]) }],
    ['horse', '軍馬・輜重馬', 'logistics', 1, { owner: 'BOTH', owners: ['JP','US','UK','NL','AU','FR','DE','IT','CN','CCP','MAN','TH','SU'], speedMul: 1.25, towCap: 1, note: '燃料不要の後方輸送と砲牽引。悪路に強いが速度と積載はトラックに劣る', procurement: { mode: 'domestic', owner: 'CN', supplier: '国内徴発（軍馬）', from: [1935, 1] }, build: mkGroundBuild(1935, 20, 12, [30, 20, 40], [10, 5, 15]) }],
    ['type38_75mm', '三八式75mm野砲', 'artillery', 2, { owner: 'JP', softAttack: 10, hardAttack: 4, coastalAttack: 5, towWeight: 1, speedMul: 0.85, note: '日本陸軍の標準師団野砲。馬匹牽引が基本', build: mkGroundBuild(1935, 8, 18, [55, 95, 80], [18, 30, 28]) }],
    ['type94_37mm_at', '九四式37mm速射砲', 'artillery', 1, { owner: 'JP', softAttack: 5, hardAttack: 8, towWeight: 1, speedMul: 0.85, note: '歩兵連隊の対戦車砲', build: mkGroundBuild(1936, 10, 15, [50, 85, 70], [15, 28, 22]) }],
    ['type89_150mm', '八九式15cm加農砲', 'artillery', 4, { owner: 'JP', softAttack: 16, hardAttack: 12, coastalAttack: 12, towWeight: 2, speedMul: 0.85, note: '重砲兵連隊の長射程加農砲。トラック牽引が望ましい', build: mkGroundBuild(1935, 3, 27, [105, 165, 150], [35, 55, 50]) }],
    ['jp_cavalry', '騎兵連隊装備', 'infantryWeapon', 1, { owner: 'JP', softAttack: 7, defense: 5, speedMul: 1.4, note: '機動偵察と追撃を担う騎兵', build: mkGroundBuild(1935, 6, 18, [45, 60, 60], [15, 20, 20]) }],
    ['cn_82mm_mortar', '二十式82mm迫撃砲', 'artillery', 1, { owner: 'CN', softAttack: 8, defense: 6, towWeight: 0, speedMul: 0.85, note: 'ブラント81mmのコピー・金陵兵工廠生産。中国歩兵の主力支援火器', procurement: { mode: 'domestic', supplier: '金陵兵工廠等', from: [1935, 1], weight: 3 }, build: mkGroundBuild(1935, 8, 18, [40, 75, 55], [13, 25, 18]) }],
    ['cn_150mm_howitzer', '150mm榴弾砲（ドイツ製sFH18）', 'artillery', 4, { owner: 'CN', softAttack: 17, hardAttack: 8, coastalAttack: 9, towWeight: 2, speedMul: 0.85, note: '1934年24門購入・中央軍直轄砲兵連隊の重榴弾砲（輸入総数48門級）', procurement: { mode: 'import', supplier: 'ドイツ', from: [1935, 1], until: [1938, 6], weight: 1, totalCap: 48 }, build: mkGroundBuild(1935, 2, 30, [115, 175, 165], [38, 58, 55]) }],
    ['cn_37mm_at', '37mm対戦車砲（PaK36）', 'artillery', 1, { owner: 'CN', softAttack: 4, hardAttack: 9, towWeight: 1, speedMul: 0.85, note: 'ドイツ製対戦車砲（中国供給は1936〜38年・約124門）', procurement: { mode: 'import', supplier: 'ドイツ', from: [1936, 1], until: [1938, 6], weight: 2, totalCap: 124 }, build: mkGroundBuild(1936, 6, 18, [55, 90, 75], [18, 30, 25]) }],
    ['cn_armored_car', '装甲車（Sd.Kfz.221/222）', 'armor', 2, { owner: 'CN', softAttack: 7, hardAttack: 5, armor: 2, speedMul: 0.95, note: '1936年約15両購入・中央軍の偵察装甲車', procurement: { mode: 'import', supplier: 'ドイツ', from: [1936, 1], until: [1937, 12], weight: 1, totalCap: 18 }, build: mkGroundBuild(1936, 4, 27, [95, 90, 125], [30, 30, 42]) }],
    ['cn_cavalry', '騎兵師装備', 'infantryWeapon', 1, { owner: 'CN', softAttack: 6, defense: 4, speedMul: 1.35, note: '華北・西北の騎兵部隊', procurement: { mode: 'domestic', supplier: '国内編成', from: [1935, 1], weight: 1 }, build: mkGroundBuild(1935, 6, 18, [45, 60, 60], [15, 20, 20]) }],
    ['m4_sherman', 'M4中戦車（シャーマン）', 'armor', 5, { owner: 'US', softAttack: 20, hardAttack: 22, armor: 14, speedMul: 0.95, note: '厚い傾斜装甲と75mm砲を備える連合軍主力中戦車', build: mkGroundBuild(1942, 6, 24, [150, 165, 210], [50, 55, 75], 'us_wpn_sherman', [106,1941,540,6,0,'us_wpn_m3_lee',{'name':'M4シャーマン中戦車 開発','desc':'M4シャーマンの設計・量産体制を確立（シャーマン系譜の起点）'}]) }],
    ['type95_hago', '九五式軽戦車（ハ号）', 'armor', 2, { owner: 'JP', softAttack: 9, hardAttack: 5, airAttack: 0, coastalAttack: 0, armor: 3, speedMul: 0.95, note: '高速軽戦車・偵察と歩兵直協', build: mkGroundBuild(1935, 6, 24, [95, 110, 135], [40, 45, 60]) }],
    ['type98_ke_ni', '九八式軽戦車（ケニ）', 'armor', 2, { owner: 'JP', softAttack: 10, hardAttack: 7, airAttack: 0, coastalAttack: 0, armor: 4, speedMul: 0.95, note: '37mm砲搭載軽戦車（量産は1942年から）', build: mkGroundBuild(1942, 6, 24, [135, 160, 195], [40, 45, 60], 'jp_wpn_type98', [26,1938,720,5,2,'jp_sci_base_eng']) }],
    ['type97_shinhoto', '九七式中戦車 新砲塔（チハ改）', 'armor', 4, { owner: 'JP', softAttack: 14, hardAttack: 14, airAttack: 0, coastalAttack: 0, armor: 6, speedMul: 0.95, note: '一式47mm砲換装', build: mkGroundBuild(1942, 6, 24, [135, 160, 195], [40, 45, 60], 'jp_wpn_chiha_kai', [17,1941,150,7,1,'jp_wpn_chiha']) }],
    ['type1_chihe', '一式中戦車（チヘ）', 'armor', 4, { owner: 'JP', softAttack: 15, hardAttack: 15, airAttack: 0, coastalAttack: 0, armor: 8, speedMul: 0.95, note: '装甲・火力強化', build: mkGroundBuild(1943, 6, 24, [145, 170, 205], [40, 45, 60], 'jp_wpn_chihe', [18,1941,540,7,2,'jp_wpn_chiha_kai']) }],
    ['type3_chinu', '三式中戦車（チヌ）', 'armor', 5, { owner: 'JP', softAttack: 16, hardAttack: 20, airAttack: 0, coastalAttack: 0, armor: 9, speedMul: 0.95, note: '75mm砲搭載・本土決戦用', build: mkGroundBuild(1944, 6, 24, [150, 175, 215], [40, 45, 60], 'jp_wpn_chinu', [19,1943,360,7,3,'jp_wpn_chihe']) }],
    ['type4_chito', '四式中戦車（チト）', 'armor', 5, { owner: 'JP', softAttack: 17, hardAttack: 24, airAttack: 0, coastalAttack: 0, armor: 11, speedMul: 0.95, note: '長砲身75mm・溶接車体', build: mkGroundBuild(1945, 6, 24, [160, 185, 225], [40, 45, 60], 'jp_wpn_chito', [20,1944,540,7,4,'jp_wpn_chinu']) }],
    ['type97_longgun', '九七式中戦車 長砲身換装型（if改修）', 'armor', 4, { owner: 'JP', softAttack: 14, hardAttack: 18, airAttack: 0, coastalAttack: 0, armor: 6, speedMul: 0.95, note: '長砲身47mm換装／機動性低下', build: mkGroundBuild(1943, 6, 24, [145, 160, 205], [40, 45, 60], 'jp_mod_chiha_long', [10,1943,120,7,1,'jp_wpn_chiha']) }],
    ['type1_honi', '一式砲戦車（ホニ）', 'armor', 4, { owner: 'JP', softAttack: 16, hardAttack: 12, airAttack: 0, coastalAttack: 6, armor: 5, speedMul: 0.95, note: '75mm野砲搭載自走砲', build: mkGroundBuild(1942, 6, 24, [135, 160, 195], [40, 45, 60], 'jp_wpn_honi', [21,1941,360,7,5,'jp_wpn_chiha']) }],
    ['type3_honi', '三式砲戦車（ホニIII）', 'armor', 4, { owner: 'JP', softAttack: 15, hardAttack: 20, airAttack: 0, coastalAttack: 6, armor: 6, speedMul: 0.95, note: '75mm対戦車砲搭載', build: mkGroundBuild(1944, 6, 24, [150, 175, 215], [40, 45, 60], 'jp_wpn_honi3', [22,1943,180,7,6,'jp_wpn_honi']) }],
    ['ka_mi', '特二式内火艇（カミ）', 'armor', 3, { owner: 'JP', softAttack: 10, hardAttack: 8, airAttack: 0, coastalAttack: 0, armor: 4, speedMul: 0.95, note: '水陸両用戦車', build: mkGroundBuild(1942, 6, 24, [135, 160, 195], [40, 45, 60], 'jp_wpn_kami', [23,1941,540,7,7,'jp_arm_landing_1937']) }],
    ['ka_tsu', '特四式内火艇（カツ）', 'landingCraft', 4, { owner: 'JP', softAttack: 8, hardAttack: 6, airAttack: 0, coastalAttack: 0, armor: 3, speedMul: 0.80, note: '大型水陸両用輸送車', build: mkGroundBuild(1944, 6, 24, [150, 175, 215], [40, 45, 60], 'jp_wpn_katsu', [24,1943,360,7,0,'jp_wpn_kami']) }],
    ['type1_47at', '一式機動47mm速射砲', 'artillery', 2, { owner: 'JP', softAttack: 8, hardAttack: 16, airAttack: 0, coastalAttack: 4, armor: 0, towWeight: 1, speedMul: 0.85, note: '対戦車速射砲', build: mkGroundBuild(1941, 6, 24, [130, 150, 185], [40, 45, 60], 'jp_wpn_47at', [13,1940,540,6,4,'jp_wpn_chiha']) }],
    ['type97_20at', '九七式20mm対戦車銃', 'infantryWeapon', 1, { owner: 'JP', softAttack: 7, hardAttack: 7, airAttack: 4, coastalAttack: 2, armor: 0, speedMul: 1.0, note: '自動砲・対軽装甲', build: mkGroundBuild(1937, 6, 24, [100, 120, 145], [40, 45, 60], 'jp_wpn_20at', [11,1936,540,3,2,'jp_sci_base_eng']) }],
    ['type99_105', '九九式105mm榴弾砲', 'artillery', 3, { owner: 'JP', softAttack: 16, hardAttack: 7, airAttack: 0, coastalAttack: 9, armor: 0, towWeight: 2, speedMul: 0.85, note: '師団重榴弾砲', build: mkGroundBuild(1940, 6, 24, [120, 145, 175], [40, 45, 60], 'jp_wpn_99_105', [16,1939,540,5,0,'jp_sci_base_eng']) }],
    ['type92_105', '九二式105mm加農砲', 'artillery', 3, { owner: 'JP', softAttack: 15, hardAttack: 12, airAttack: 0, coastalAttack: 12, armor: 0, towWeight: 2, speedMul: 0.85, note: '1932年制式の長射程加農（既存装備）', build: mkGroundBuild(1935, 4, 24, [105, 150, 145], [35, 50, 50]) }],
    ['type5_15cm_aa', '五式15cm高射砲', 'antiAir', 4, { owner: 'JP', softAttack: 12, hardAttack: 14, airAttack: 24, coastalAttack: 12, armor: 0, towWeight: 3, speedMul: 0.85, note: 'B-29迎撃用重高射砲', build: mkGroundBuild(1945, 6, 24, [160, 185, 225], [40, 45, 60], 'jp_wpn_5_15aa', [14,1943,720,7,5,'jp_wpn_3_12aa']) }],
    ['type98_20mm_aa', '九八式20mm高射機関砲', 'antiAir', 1, { owner: 'JP', softAttack: 6, hardAttack: 4, airAttack: 9, coastalAttack: 3, armor: 0, towWeight: 1, speedMul: 0.85, note: '陸軍高射機関砲', build: mkGroundBuild(1938, 6, 24, [110, 125, 155], [40, 45, 60], 'jp_wpn_98_20aa', [15,1937,360,3,7,'jp_sci_base_eng']) }],
    ['type2_20mm_aa', '二式20mm高射機関砲', 'antiAir', 1, { owner: 'JP', softAttack: 7, hardAttack: 5, airAttack: 11, coastalAttack: 3, armor: 0, towWeight: 1, speedMul: 0.85, note: '改良型高射機関砲', build: mkGroundBuild(1942, 6, 24, [135, 160, 195], [40, 45, 60], 'jp_wpn_2_20aa', [12,1941,360,7,3,'jp_wpn_98_20aa']) }],
    ['toku_daihatsu', '特大発動艇（特大発）', 'landingCraft', 4, { owner: 'JP', softAttack: 0, hardAttack: 0, airAttack: 0, coastalAttack: 0, armor: 0, speedMul: 0.80, note: '戦車揚陸可能な大型舟艇', build: mkGroundBuild(1941, 6, 24, [130, 150, 185], [40, 45, 60], 'jp_wpn_toku_daihatsu', [25,1940,360,6,1,'jp_arm_landing_1937']) }],
    ['m3_stuart', 'M3軽戦車（スチュアート）', 'armor', 3, { owner: 'US', softAttack: 13, hardAttack: 11, airAttack: 0, coastalAttack: 0, armor: 7, speedMul: 0.95, note: '高速軽戦車', build: mkGroundBuild(1941, 6, 24, [130, 150, 185], [40, 45, 60], 'us_wpn_m3_stuart', [102,1940,540,6,6,'us_sci_base_eng']) }],
    ['m5_stuart', 'M5軽戦車（スチュアート）', 'armor', 3, { owner: 'US', softAttack: 13, hardAttack: 12, airAttack: 0, coastalAttack: 0, armor: 8, speedMul: 0.95, note: '双発エンジン改良型', build: mkGroundBuild(1942, 6, 24, [135, 160, 195], [40, 45, 60], 'us_wpn_m5_stuart', [104,1941,180,7,0,'us_wpn_m3_stuart']) }],
    ['m24_chaffee', 'M24軽戦車（チャーフィー）', 'armor', 3, { owner: 'US', softAttack: 16, hardAttack: 16, airAttack: 0, coastalAttack: 0, armor: 8, speedMul: 0.95, note: '75mm砲搭載軽戦車', build: mkGroundBuild(1944, 6, 24, [150, 175, 215], [40, 45, 60], 'us_wpn_m24', [98,1943,540,7,2,'us_wpn_m5_stuart']) }],
    ['m3_lee', 'M3中戦車（リー）', 'armor', 5, { owner: 'US', softAttack: 18, hardAttack: 16, airAttack: 0, coastalAttack: 0, armor: 11, speedMul: 0.95, note: '車体75mm砲搭載', build: mkGroundBuild(1941, 6, 24, [130, 150, 185], [40, 45, 60], 'us_wpn_m3_lee', [101,1940,540,6,5,'us_sci_base_eng']) }],
    ['m4a3_76', 'M4A3(76)W シャーマン', 'armor', 5, { owner: 'US', softAttack: 20, hardAttack: 28, airAttack: 0, coastalAttack: 0, armor: 14, speedMul: 0.95, note: '76mm長砲身型', build: mkGroundBuild(1944, 6, 24, [150, 175, 215], [40, 45, 60], 'us_wpn_m4a3_76', [103,1943,180,7,7,'us_wpn_sherman']) }],
    ['m4_jumbo', 'M4シャーマン 装甲増強型（if改修）', 'armor', 6, { owner: 'US', softAttack: 20, hardAttack: 22, airAttack: 0, coastalAttack: 0, armor: 20, speedMul: 0.95, note: '増加装甲／機動性低下', build: mkGroundBuild(1944, 6, 24, [175, 190, 245], [40, 45, 60], 'us_mod_m4_jumbo', [91,1944,120,7,3,'us_wpn_sherman']) }],
    ['m26_pershing', 'M26重戦車（パーシング）', 'armor', 6, { owner: 'US', softAttack: 22, hardAttack: 34, airAttack: 0, coastalAttack: 0, armor: 18, speedMul: 0.95, note: '90mm砲搭載重戦車', build: mkGroundBuild(1945, 6, 24, [160, 185, 225], [40, 45, 60], 'us_m26_pershing') }],
    ['m10_wolverine', 'M10駆逐戦車（ウルヴァリン）', 'armor', 4, { owner: 'US', softAttack: 14, hardAttack: 26, airAttack: 0, coastalAttack: 0, armor: 9, speedMul: 0.95, note: '3インチ砲搭載', build: mkGroundBuild(1942, 6, 24, [135, 160, 195], [40, 45, 60], 'us_wpn_m10', [96,1941,540,7,0,'us_wpn_m3_lee']) }],
    ['m18_hellcat', 'M18駆逐戦車（ヘルキャット）', 'armor', 3, { owner: 'US', softAttack: 13, hardAttack: 28, airAttack: 0, coastalAttack: 0, armor: 6, speedMul: 0.95, note: '高速駆逐戦車', build: mkGroundBuild(1944, 6, 24, [150, 175, 215], [40, 45, 60], 'us_wpn_m18', [97,1943,540,7,1,'us_wpn_m10']) }],
    ['m7_priest', 'M7自走榴弾砲（プリースト）', 'armor', 4, { owner: 'US', softAttack: 20, hardAttack: 9, airAttack: 0, coastalAttack: 8, armor: 7, speedMul: 0.95, note: '105mm自走榴弾砲', build: mkGroundBuild(1942, 6, 24, [135, 160, 195], [40, 45, 60], 'us_m4_sherman_tank') }],
    ['m8_greyhound', 'M8装甲車（グレイハウンド）', 'armor', 2, { owner: 'US', softAttack: 11, hardAttack: 9, airAttack: 0, coastalAttack: 0, armor: 4, speedMul: 0.95, note: '偵察装甲車', build: mkGroundBuild(1943, 6, 24, [145, 170, 205], [40, 45, 60], 'us_wpn_m8', [105,1942,540,7,1,'us_sci_base_eng']) }],
    ['m3_halftrack', 'M3ハーフトラック', 'logistics', 3, { owner: 'US', softAttack: 8, hardAttack: 4, airAttack: 4, coastalAttack: 0, armor: 3, speedMul: 1.6, towCap: 2, note: '兵員輸送・牽引', build: mkGroundBuild(1941, 6, 24, [130, 150, 185], [40, 45, 60], 'us_wpn_m3_half', [100,1940,540,6,4,'us_sci_base_eng']) }],
    ['us_105_how', '105mm榴弾砲 M2', 'artillery', 3, { owner: 'US', softAttack: 18, hardAttack: 8, airAttack: 0, coastalAttack: 10, armor: 0, towWeight: 2, speedMul: 0.85, note: '師団主力榴弾砲', build: mkGroundBuild(1940, 6, 24, [120, 145, 175], [40, 45, 60], 'us_wpn_105how', [92,1939,540,5,4,'us_sci_base_eng']) }],
    ['us_155_how', '155mm榴弾砲 M1', 'artillery', 4, { owner: 'US', softAttack: 22, hardAttack: 10, airAttack: 0, coastalAttack: 13, armor: 0, towWeight: 3, speedMul: 0.85, note: '重榴弾砲', build: mkGroundBuild(1942, 6, 24, [135, 160, 195], [40, 45, 60], 'us_wpn_155how', [93,1940,720,7,5,'us_wpn_105how']) }],
    ['us_57at', '57mm対戦車砲 M1', 'artillery', 2, { owner: 'US', softAttack: 8, hardAttack: 17, airAttack: 0, coastalAttack: 4, armor: 0, towWeight: 1, speedMul: 0.85, note: '対戦車砲', build: mkGroundBuild(1943, 6, 24, [145, 170, 205], [40, 45, 60], 'us_wpn_57at', [94,1942,360,7,6,'us_sci_base_eng']) }],
    ['us_76at', '76mm対戦車砲 M5', 'artillery', 2, { owner: 'US', softAttack: 9, hardAttack: 24, airAttack: 0, coastalAttack: 5, armor: 0, towWeight: 1, speedMul: 0.85, note: '高速対戦車砲', build: mkGroundBuild(1944, 6, 24, [150, 175, 215], [40, 45, 60], 'us_wpn_76at', [95,1943,360,7,7,'us_wpn_57at']) }],
    ['us_quad50', '四連装12.7mm対空機関銃 M45', 'antiAir', 1, { owner: 'US', softAttack: 9, hardAttack: 5, airAttack: 12, coastalAttack: 4, armor: 0, towWeight: 1, speedMul: 0.85, note: '低空防空', build: mkGroundBuild(1943, 6, 24, [145, 170, 205], [40, 45, 60], 'us_bofors_oerlikon') }],
    ['lcvp', 'LCVP上陸用舟艇（ヒギンズボート）', 'landingCraft', 2, { owner: 'US', softAttack: 0, hardAttack: 0, airAttack: 0, coastalAttack: 0, armor: 0, speedMul: 0.80, note: '歩兵上陸用舟艇', build: mkGroundBuild(1942, 6, 24, [135, 160, 195], [40, 45, 60], 'us_amphib_doctrine_dev') }],
    ['lcm', 'LCM上陸用舟艇', 'landingCraft', 3, { owner: 'US', softAttack: 0, hardAttack: 0, airAttack: 0, coastalAttack: 0, armor: 0, speedMul: 0.80, note: '車両揚陸用舟艇', build: mkGroundBuild(1942, 6, 24, [135, 160, 195], [40, 45, 60], 'us_amphib_doctrine_dev') }],
    ['lvt4', 'LVT-4水陸両用車', 'landingCraft', 3, { owner: 'US', softAttack: 6, hardAttack: 4, airAttack: 0, coastalAttack: 0, armor: 3, speedMul: 0.80, note: '後部ランプ付き水陸両用車', build: mkGroundBuild(1943, 6, 24, [145, 170, 205], [40, 45, 60], 'us_lvta_lst_mass') }],
    ['type3_75at', '三式75mm対戦車砲', 'artillery', 3, { owner: 'JP', softAttack: 9, hardAttack: 24, airAttack: 0, coastalAttack: 6, armor: 0, towWeight: 2, speedMul: 0.85, note: 'M4戦車に対抗する長砲身対戦車砲', build: mkGroundBuild(1944, 4, 27, [110, 165, 160], [35, 55, 55], 'jp_wpn_3_75at', [28,1943,540,7,0,'jp_wpn_47at',{'desc':'三式75mm対戦車砲の設計・量産体制を確立'}]) }],
    ['type3_12cm_aa', '三式12cm高射砲', 'antiAir', 4, { owner: 'JP', softAttack: 11, hardAttack: 12, airAttack: 20, coastalAttack: 11, armor: 0, towWeight: 3, speedMul: 0.80, note: '高高度爆撃機迎撃用の重高射砲（五式15cmの前提）', build: mkGroundBuild(1943, 4, 30, [125, 190, 190], [40, 65, 65], 'jp_wpn_3_12aa', [29,1942,540,7,0,'jp_wpn_98_20aa',{'desc':'三式12cm高射砲の設計・量産体制を確立（五式15cm高射砲の前提）'}]) }],
    ['m36_jackson', 'M36駆逐戦車（ジャクソン）', 'armor', 5, { owner: 'US', softAttack: 16, hardAttack: 34, airAttack: 0, coastalAttack: 0, armor: 10, speedMul: 0.95, note: '90mm砲搭載駆逐戦車', build: mkGroundBuild(1944, 6, 27, [170, 185, 235], [55, 60, 80], 'us_wpn_m36', [107,1944,180,7,0,'us_wpn_m10',{'desc':'M36駆逐戦車の設計・量産体制を確立'}]) }],
    ['m29_weasel', 'M29ウィーゼル水陸両用車', 'logistics', 2, { owner: 'US', softAttack: 4, hardAttack: 2, airAttack: 0, coastalAttack: 0, armor: 2, speedMul: 1.3, note: '小型水陸両用輸送車', build: mkGroundBuild(1943, 6, 24, [145, 170, 205], [40, 45, 60], 'us_wpn_m29', [99,1942,540,7,3,'us_sci_base_eng']) }],
    // === 中華民国軍（国民党軍）: 国内生産系と輸入系。輸入装備はlot小・工期長で調達ペースを絞る（総数上限の近似） ===
    ['cn_zb26_lmg', 'ZB26軽機関銃', 'infantryWeapon', 1, { owner: 'CN', softAttack: 4, defense: 5, speedMul: 1.0, note: '1934年制式の主力軽機関銃・輸入と国内コピー', procurement: { mode: 'domestic', supplier: '国内兵工廠（捷克式コピー）', from: [1935, 1], weight: 3 }, build: mkGroundBuild(1935, 8, 18, [40, 70, 60], [12, 22, 20]) }],
    ['cn_type24_hmg', '二四式重機関銃', 'infantryWeapon', 1, { owner: 'CN', softAttack: 6, defense: 8, speedMul: 1.0, note: 'MG08コピーの水冷重機関銃・1935年生産開始', procurement: { mode: 'domestic', supplier: '国内兵工廠', from: [1935, 1], weight: 3 }, build: mkGroundBuild(1935, 8, 18, [45, 80, 70], [15, 25, 25]) }],
    ['cn_75mm_mountain', 'ボフォース75mm山砲', 'artillery', 2, { owner: 'CN', softAttack: 10, hardAttack: 4, coastalAttack: 5, towWeight: 1, speedMul: 0.85, note: '中央軍砲兵連隊の主力山砲・分解搬送可', procurement: { mode: 'import', supplier: 'スウェーデン輸入＋国内コピー（山砲）', from: [1935, 1], until: [1938, 12], weight: 2, totalCap: 140, domesticCopy: true, domesticFrom: [1937, 1], domesticCap: 120 }, build: mkGroundBuild(1935, 5, 24, [55, 95, 80], [18, 30, 28]) }],
    ['cn_105mm_lefh18', '10.5cm榴弾砲 leFH18', 'artillery', 3, { owner: 'CN', softAttack: 14, hardAttack: 6, coastalAttack: 8, towWeight: 2, speedMul: 0.85, note: 'ドイツ製軽榴弾砲・砲兵第11/13連隊（1936〜38年約40門）', procurement: { mode: 'import', supplier: 'ドイツ', from: [1936, 1], until: [1938, 6], weight: 1, totalCap: 44 }, build: mkGroundBuild(1936, 4, 22, [85, 135, 120], [28, 44, 40]) }],
    ['cn_75mm_aa', 'ボフォース75mm高射砲 M1929', 'antiAir', 2, { owner: 'CN', airAttack: 13, softAttack: 8, hardAttack: 7, coastalAttack: 6, towWeight: 2, speedMul: 0.85, note: '1937年28門納入・南京/重慶等の都市防空', procurement: { mode: 'import', supplier: 'スウェーデン（ボフォース）', from: [1937, 1], until: [1938, 12], weight: 1, totalCap: 32 }, build: mkGroundBuild(1937, 4, 24, [90, 140, 125], [30, 45, 42]) }],
    ['cn_vickers_6ton', 'ヴィッカース6トン戦車', 'armor', 3, { owner: 'CN', softAttack: 10, hardAttack: 8, armor: 3, speedMul: 0.95, note: '47mm砲搭載・1935〜36年20両輸入、上海戦投入', procurement: { mode: 'import', supplier: '英国（ヴィッカース）', from: [1935, 1], until: [1936, 12], weight: 1, totalCap: 20 }, build: mkGroundBuild(1935, 4, 30, [110, 110, 150], [35, 35, 50]) }],
    ['cn_vickers_amphibious', 'ヴィッカース水陸両用戦車', 'armor', 2, { owner: 'CN', softAttack: 6, hardAttack: 3, armor: 2, speedMul: 0.95, note: '機関銃のみ・1935年29両納入、第1戦車大隊', procurement: { mode: 'import', supplier: '英国（ヴィッカース）', from: [1935, 1], until: [1936, 12], weight: 1, totalCap: 29 }, build: mkGroundBuild(1935, 4, 30, [95, 85, 125], [30, 28, 42]) }],
    ['cn_carden_loyd', 'カーンデン・ロイド豆戦車', 'armor', 2, { owner: 'CN', softAttack: 5, hardAttack: 2, armor: 2, speedMul: 0.95, note: '機関銃豆戦車・1933年以降輸入', procurement: { mode: 'import', supplier: '英国', from: [1935, 1], until: [1936, 12], weight: 1, totalCap: 24 }, build: mkGroundBuild(1935, 4, 27, [85, 75, 110], [28, 25, 37]) }],
    ['cn_panzer1', 'I号戦車 Ausf.A', 'armor', 2, { owner: 'CN', softAttack: 6, hardAttack: 3, armor: 3, speedMul: 0.95, note: '1937年15両輸入・南京第3戦車大隊', procurement: { mode: 'import', supplier: 'ドイツ', from: [1937, 6], until: [1938, 6], weight: 1, totalCap: 15 }, build: mkGroundBuild(1937, 3, 30, [100, 90, 135], [33, 30, 45]) }],
    ['cn_cv35', 'CV-35豆戦車（フィアット）', 'armor', 2, { owner: 'CN', softAttack: 5, hardAttack: 2, armor: 2, speedMul: 0.95, note: 'イタリア製豆戦車・南京配備20両', procurement: { mode: 'import', supplier: 'イタリア', from: [1937, 1], until: [1938, 6], weight: 1, totalCap: 20 }, build: mkGroundBuild(1937, 4, 27, [85, 75, 110], [28, 25, 37]) }],
    ['cn_t26', 'T-26軽戦車（ソ連供与）', 'armor', 3, { owner: 'CN', softAttack: 11, hardAttack: 7, armor: 3, speedMul: 0.95, note: '1938年82両供与・第200師の基幹', procurement: { mode: 'aid', supplier: 'ソ連供与', from: [1938, 3], until: [1941, 6], routes: ['aid_northwest'], weight: 2, totalCap: 82 }, build: mkGroundBuild(1938, 6, 36, [120, 120, 160], [40, 40, 53]) }],
    ['cn_ba_armored_car', 'BA-10/20装甲車（ソ連供与）', 'armor', 2, { owner: 'CN', softAttack: 8, hardAttack: 7, armor: 3, speedMul: 0.95, note: '45mm砲搭載BA-10含む・第200師装甲車連隊', procurement: { mode: 'aid', supplier: 'ソ連供与', from: [1938, 1], until: [1941, 6], routes: ['aid_northwest'], weight: 1, totalCap: 50 }, build: mkGroundBuild(1938, 4, 30, [100, 95, 135], [33, 32, 45]) }],
    ['cn_45mm_at', '45mm対戦車砲（ソ連供与）', 'artillery', 1, { owner: 'CN', softAttack: 5, hardAttack: 11, towWeight: 1, speedMul: 0.85, note: '1938年以降ソ連供与', procurement: { mode: 'aid', supplier: 'ソ連供与', from: [1938, 1], until: [1941, 6], routes: ['aid_northwest'], weight: 2, totalCap: 160 }, build: mkGroundBuild(1938, 6, 21, [60, 100, 85], [20, 33, 28]) }],
    ['cn_76mm_field', '76mm野砲（ソ連供与）', 'artillery', 2, { owner: 'CN', softAttack: 11, hardAttack: 5, coastalAttack: 6, towWeight: 1, speedMul: 0.85, note: '1938年以降ソ連供与の師団野砲', procurement: { mode: 'aid', supplier: 'ソ連供与', from: [1938, 1], until: [1941, 6], routes: ['aid_northwest'], weight: 2, totalCap: 200 }, build: mkGroundBuild(1938, 6, 24, [70, 115, 100], [23, 38, 33]) }],
    ['cn_122mm_howitzer', '122mm榴弾砲（ソ連供与）', 'artillery', 3, { owner: 'CN', softAttack: 16, hardAttack: 7, coastalAttack: 9, towWeight: 2, speedMul: 0.85, note: '1938年以降ソ連供与の軍団重榴弾砲', procurement: { mode: 'aid', supplier: 'ソ連供与', from: [1938, 1], until: [1941, 6], routes: ['aid_northwest'], weight: 1, totalCap: 80 }, build: mkGroundBuild(1938, 4, 30, [90, 140, 130], [30, 46, 43]) }],
    ['cn_76mm_aa', '76mm高射砲（ソ連供与）', 'antiAir', 2, { owner: 'CN', airAttack: 14, softAttack: 8, hardAttack: 7, coastalAttack: 6, towWeight: 2, speedMul: 0.85, note: '1938年以降ソ連供与・重慶等の都市防空', procurement: { mode: 'aid', supplier: 'ソ連供与', from: [1938, 1], until: [1941, 6], routes: ['aid_northwest'], weight: 1, totalCap: 60 }, build: mkGroundBuild(1938, 4, 27, [85, 135, 120], [28, 45, 40]) }],
    ['cn_maxim_hmg', 'マキシム重機関銃（ソ連供与）', 'infantryWeapon', 1, { owner: 'CN', softAttack: 6, defense: 8, speedMul: 1.0, note: '1938年以降ソ連供与の水冷重機関銃', procurement: { mode: 'aid', supplier: 'ソ連供与', from: [1938, 1], until: [1941, 6], routes: ['aid_northwest'], weight: 2, totalCap: 400 }, build: mkGroundBuild(1938, 8, 18, [45, 80, 70], [15, 25, 25]) }],
    ['cn_su_truck', '輸入軍用トラック（ソ連供与）', 'logistics', 2, { owner: 'CN', speedMul: 1.8, towCap: 2, note: '西北ルート経由のソ連供与トラック（ZIS-5等）', procurement: { mode: 'aid', supplier: 'ソ連供与', from: [1938, 1], until: [1941, 6], routes: ['aid_northwest'], weight: 2, totalCap: 400 }, build: mkGroundBuild(1938, 6, 24, [90, 50, 110], [30, 15, 37]) }],
    ['cn_m4_sherman', 'M4中戦車（米供与）', 'armor', 5, { owner: 'CN', softAttack: 20, hardAttack: 22, armor: 14, speedMul: 0.95, note: '1944年〜レンドリース・ビルマ戦線の中国軍装甲部隊（ハンプ空輸不可）', procurement: { mode: 'aid', supplier: '米供与（レンドリース）', from: [1944, 1], routes: ['aid_burma_road'], weight: 1, totalCap: 60, burmaIndiaOnly: true, heavy: true }, build: mkGroundBuild(1944, 4, 36, [150, 165, 210], [50, 55, 75]) }],
    ['cn_60mm_mortar', '三一式60mm迫撃砲', 'artillery', 1, { owner: 'CN', softAttack: 5, defense: 4, towWeight: 0, speedMul: 0.85, note: '1942年〜国内最量産の歩兵迫撃砲', procurement: { mode: 'domestic', supplier: '国内兵工廠', from: [1942, 1], weight: 3 }, build: mkGroundBuild(1942, 8, 18, [35, 65, 50], [12, 22, 17]) }],
    ['cn_75mm_pack_howitzer', 'M1 75mm山砲（米供与）', 'artillery', 2, { owner: 'CN', softAttack: 10, hardAttack: 4, coastalAttack: 5, towWeight: 1, speedMul: 0.85, note: 'レンドリース山砲・主にビルマ/インドの中国軍部隊', procurement: { mode: 'aid', supplier: '米供与（レンドリース）', from: [1942, 1], routes: ['aid_burma_road', 'aid_hump_airlift'], weight: 2, totalCap: 240, burmaIndiaOnly: true }, build: mkGroundBuild(1942, 6, 27, [80, 120, 110], [27, 40, 37]) }],
    ['cn_m3_stuart', 'M3軽戦車（米供与）', 'armor', 3, { owner: 'CN', softAttack: 13, hardAttack: 11, armor: 7, speedMul: 0.95, note: '1943年〜レンドリース・ビルマ戦線の中国軍装甲部隊', procurement: { mode: 'aid', supplier: '米供与（レンドリース）', from: [1943, 1], routes: ['aid_burma_road'], weight: 1, totalCap: 120, burmaIndiaOnly: true, heavy: true }, build: mkGroundBuild(1943, 4, 36, [130, 135, 180], [43, 45, 60]) }],
    ['cn_import_truck', '輸入軍用トラック', 'logistics', 2, { owner: 'CN', speedMul: 1.8, towCap: 2, note: '国内生産なし・独ソ米からの輸入に依存', procurement: { mode: 'import', supplier: 'ドイツ／米国等', from: [1935, 1], until: [1941, 12], weight: 2, totalCap: 600 }, build: mkGroundBuild(1935, 6, 24, [90, 50, 110], [30, 15, 37]) }],
    ['cn_152mm_coastal', '15.2cm沿岸砲（要塞砲）', 'coastalArtillery', 4, { owner: 'CN', needsEmplacement: true, softAttack: 12, hardAttack: 12, coastalAttack: 20, towWeight: 3, speedMul: 0.85, note: '呉淞・江陰・虎門要塞の沿岸砲（既存要塞砲のため新規生産なし）', procurement: { mode: 'domestic', supplier: '既存要塞砲（新規生産なし）', from: [1935, 1] } }],
    ['cn_203mm_coastal', '20.3cm沿岸砲（要塞重砲）', 'coastalArtillery', 6, { owner: 'CN', needsEmplacement: true, softAttack: 15, hardAttack: 18, coastalAttack: 28, towWeight: 5, speedMul: 0.85, note: '長江要塞の重沿岸砲（既存要塞砲のため新規生産なし）', procurement: { mode: 'domestic', supplier: '既存要塞砲（新規生産なし）', from: [1935, 1] } }],
    // === 共産党軍（紅軍・八路軍・新四軍）: 軽装備のみ。戦車・高射砲・対戦車砲・トラックは原則なし ===
    ['ccp_rifle_set', '雑式小銃・手榴弾セット', 'infantryWeapon', 1, { owner: 'CCP', softAttack: 2, defense: 3, speedMul: 1.0, note: '漢陽88・三八式鹵獲等混在、口径不統一・辺区兵工廠の手榴弾', procurement: { mode: 'domestic', supplier: '辺区兵工廠・鹵獲混在', from: [1935, 1], weight: 3 }, build: mkGroundBuild(1935, 12, 20, [25, 45, 35], [8, 15, 12]) }],
    ['ccp_lmg', '軽機関銃（ZB26/DP・鹵獲）', 'infantryWeapon', 1, { owner: 'CCP', softAttack: 3, defense: 4, speedMul: 1.0, note: '絶対数が少なく鹵獲・供与頼み', procurement: { mode: 'capture', supplier: '鹵獲・限定的供与', from: [1935, 1], weight: 2 }, build: mkGroundBuild(1935, 4, 30, [45, 70, 60], [15, 23, 20]) }],
    ['ccp_hmg', '重機関銃（二四式等・少数）', 'infantryWeapon', 1, { owner: 'CCP', softAttack: 5, defense: 7, speedMul: 1.0, note: '師団級でも数挺程度', procurement: { mode: 'capture', supplier: '鹵獲', from: [1935, 1], weight: 1 }, build: mkGroundBuild(1935, 2, 36, [55, 85, 75], [18, 28, 25]) }],
    ['ccp_82mm_mortar', '迫撃砲（自製・鹵獲81/82mm）', 'artillery', 1, { owner: 'CCP', softAttack: 7, defense: 5, towWeight: 0, speedMul: 0.85, note: '貴重な支援火器・水平射撃でトーチカ攻撃も', procurement: { mode: 'domestic', supplier: '辺区兵工廠自製・鹵獲', from: [1935, 1], weight: 2 }, build: mkGroundBuild(1935, 4, 30, [40, 75, 55], [13, 25, 18]) }],
    ['ccp_mountain_gun', '山砲・歩兵砲（鹵獲・少数）', 'artillery', 2, { owner: 'CCP', softAttack: 8, hardAttack: 3, coastalAttack: 3, towWeight: 1, speedMul: 0.85, note: '鹵獲品のみ、砲弾も鹵獲頼み', procurement: { mode: 'capture', supplier: '鹵獲', from: [1937, 1], weight: 1 }, build: mkGroundBuild(1937, 2, 45, [70, 110, 95], [23, 37, 32]) }],
    ['ccp_cavalry', '騎兵小部隊', 'infantryWeapon', 1, { owner: 'CCP', softAttack: 5, defense: 3, speedMul: 1.35, note: '偵察・連絡・追撃用小部隊', procurement: { mode: 'domestic', supplier: '国内編成', from: [1935, 1], weight: 1 }, build: mkGroundBuild(1935, 4, 24, [40, 55, 55], [13, 18, 18]) }],
    ['ccp_pack_horse', '駄馬・担架輸送', 'logistics', 1, { owner: 'CCP', speedMul: 1.15, towCap: 1, note: '燃料不要の駄載輸送・人力輸送が主体', procurement: { mode: 'domestic', supplier: '現地徴発・自製', from: [1935, 1], weight: 2 }, build: mkGroundBuild(1935, 10, 18, [25, 15, 35], [8, 5, 12]) }]
  ];

  const GROUND_WEAPON_TYPES = Object.fromEntries(
    GROUND_WEAPON_ROWS.map(([k, name, category, cargoWeight, extra]) => [k, { name, category, cargoWeight, ...extra }])
  );

  const cloneGroundUnits = (units) => (units || []).map((u) => ({
    ...u,
    equipment: u.equipment ? { ...u.equipment } : {},
    marching: u.marching ? { ...u.marching } : null
  }));

  // 行軍速度（nm/h）: 輸送車両の高速化は輸送能力が部隊規模を賄う分だけ効く。
  // 重装備が通行不能地形でも最低限の前進を保証し永久停止させない。
  function marchSpeedPerHour(u, terrain) {
    const eq = Object.entries(u.equipment || {}).filter(([, c]) => c > 0);
    const towCap = eq.reduce((a, [wk, c]) => a + (GROUND_WEAPON_TYPES[wk]?.towCap || 0) * c, 0);
    const towNeed = eq.reduce((a, [wk, c]) => a + (GROUND_WEAPON_TYPES[wk]?.towWeight || 0) * c, 0);
    const fast = eq.filter(([wk]) => (GROUND_WEAPON_TYPES[wk]?.speedMul || 1) > 1);
    const maxFast = fast.length ? Math.max(...fast.map(([wk]) => GROUND_WEAPON_TYPES[wk].speedMul)) : 1;
    const transportCount = fast.reduce((a, [, c]) => a + c, 0);
    const coverage = Math.min(1, transportCount * 25 / Math.max(1, u.manpower || 1));
    const logiMul = 1 + (maxFast - 1) * coverage;
    const hasHeavy = eq.some(([wk]) => GROUND_WEAPON_TYPES[wk]?.needsEmplacement);
    const terrainMul = hasHeavy ? Math.max(terrain.heavySpeedMul, 0.08) : terrain.speedMul;
    return 1.45 * terrainMul * logiMul * (towNeed > towCap ? 0.55 : 1);
  }

  function startLandMarch(fromBase, toBaseId, unitIds = null, battleState = null) {
    const logistics = global.SolomonLogistics;
    if (!fromBase) return { ok: false, reason: '出発拠点が見つかりません。' };
    const route = (fromBase.landRoutes || []).find((lr) => lr.to === toBaseId);
    if (!route) return { ok: false, reason: `${fromBase.short}から指定拠点への陸路がありません。` };
    if ((route.openedYear || 0) > (battleState?.eraYear || 1935)) return { ok: false, reason: `${route.name}は${route.openedYear}年開通のため、まだ利用できません。` };
    const railCond = global.SolomonHistorical?.railwayCondition?.(battleState, route.railwayId) ?? 100;
    if (railCond <= 0) return { ok: false, reason: `${route.name}は不通のため行軍できません。工兵で復旧してください。` };
    const destBase = (battleState?.bases || logistics?.bases || []).find((b) => b.id === toBaseId);
    if (!destBase) return { ok: false, reason: '進撃先の拠点が見つかりません。' };
    // 非友好・非交戦の拠点への陸路進撃は禁止（宣戦なしの同居・事前配置防止）。
    // 交戦中、または自軍・同盟・使用権下の拠点への移動のみ許可する
    const destFriendly = destBase.owner === fromBase.owner || destBase.owner === 'NEUTRAL'
      || destBase.accessOwner === fromBase.owner
      || logistics?.isAlliedFaction?.(destBase.owner, fromBase.owner);
    const destAtWar = logistics?.areFactionsAtWar?.(fromBase.owner, destBase.owner, battleState?.eraYear || 1935, battleState?.eraMonth || 1);
    if (!destFriendly && !destAtWar) {
      return { ok: false, reason: `${destBase.short}は${logistics?.ownerLabel?.(destBase.owner) || destBase.owner}領で、交戦状態にありません。陸路進撃には宣戦が必要です。` };
    }

    const terrain = LAND_TERRAIN_TYPES[route.terrain] || LAND_TERRAIN_TYPES.coastal_track;
    const isFriendlyUnit = (u) => u.owner === fromBase.owner || logistics?.isAlliedFaction?.(u.owner, fromBase.owner);
    const candidates = (fromBase.groundUnits || []).filter((u) => isFriendlyUnit(u) && !u.marching && (!unitIds || unitIds.includes(u.id)));
    if (!candidates.length) return { ok: false, reason: '陸路進撃可能な駐留部隊がありません（すでに移動中か部隊不在）。' };

    const demand=Math.round(candidates.reduce((a,u)=>a+(u.manpower||0),0)/20);const congestion=global.SolomonHistorical?.railCongestionFactor?.(battleState,route,demand,fromBase.owner)||1;
    const movedNames = [], blockedWeapons = [], movedUnits = [];
    candidates.forEach((u) => {
      const heavyKeys = Object.entries(u.equipment || {}).filter(([wk, cnt]) => cnt > 0 && GROUND_WEAPON_TYPES[wk]?.needsEmplacement);
      if (heavyKeys.length && !terrain.heavyWeaponAllowed) {
        heavyKeys.forEach(([wk, cnt]) => blockedWeapons.push(`${GROUND_WEAPON_TYPES[wk].name}×${cnt}`));
        return;
      }
      u.marching = { toBaseId: destBase.id, toBaseName: destBase.short, progressNm: 0, totalNm: (route.nm || 15) * (railCond < 50 ? 2 : 1) * congestion, terrain: terrain.key, railwayId: route.railwayId };
      movedNames.push(u.name); movedUnits.push(u);
    });
    if (!movedNames.length) return { ok: false, reason: `${terrain.label}のため重要塞砲装備部隊（${blockedWeapons.join('・')}）は陸路移動できません。` };
    // 鉄道容量の予約は移動確定後に実移動兵力分だけ行う
    const movedDemand = Math.round(movedUnits.reduce((a, u) => a + (u.manpower || 0), 0) / 20);
    global.SolomonHistorical?.reserveRailCapacity?.(battleState, route.railwayId, movedDemand, fromBase.owner, (battleState?.currentTurn || 1) + 1);
    const slowest = Math.min(...movedUnits.map((u) => marchSpeedPerHour(u, terrain)));
    return {
      ok: true,
      movedNames,
      destName: destBase.short,
      terrainLabel: terrain.label,
      distNm: route.nm,
      estHours: Math.max(2, Math.round(((route.nm || 15) * (railCond < 50 ? 2 : 1) * congestion) / Math.max(0.05, slowest))), congestion
    };
  }

  function transferLandSupply(fromBase, toBaseId, supplyKey, amount, battleState = null) {
    const logistics = global.SolomonLogistics;
    if (!fromBase) return { ok: false, reason: '輸送元拠点が見つかりません。' };
    const route = (fromBase.landRoutes || []).find((lr) => lr.to === toBaseId);
    if (!route) return { ok: false, reason: '隣接する陸路がありません。' };
    const destBase = (battleState?.bases || logistics?.bases || []).find((b) => b.id === toBaseId);
    const sameSide = destBase && (destBase.owner === fromBase.owner || logistics?.isAlliedFaction?.(destBase.owner, fromBase.owner));
    if (!sameSide) return { ok: false, reason: '陸路物資輸送は自軍・同盟軍の隣接拠点間でのみ実施できます。' };

    if((route.openedYear||0)>(battleState?.eraYear||1935))return{ok:false,reason:`${route.name}は${route.openedYear}年開通のため、まだ利用できません。`};if((global.SolomonHistorical?.railwayCondition?.(battleState,route.railwayId)??100)<=0)return{ok:false,reason:`${route.name}は不通のため輸送できません。`};
    const terrain = LAND_TERRAIN_TYPES[route.terrain] || LAND_TERRAIN_TYPES.coastal_track, avail = fromBase[supplyKey] || 0;
    const sendAmt = Math.min(avail, Math.max(10, Math.round(Number.isFinite(amount)?amount:100)));
    if (sendAmt <= 0) return { ok: false, reason: '輸送可能な物資備蓄がありません。' };

    const maxStock = logistics?.getBaseMaxStock ? logistics.getBaseMaxStock(destBase) : {};
    const room = Math.max(0, (maxStock[supplyKey] || 99999) - (destBase[supplyKey] || 0));
    if (room <= 0) return { ok: false, reason: `${destBase.short}の保管庫が満杯です。` };

    const capacityLeft=global.SolomonHistorical?.railRemainingCapacity?.(battleState,route.railwayId,fromBase.owner)??99999;const actualSend = Math.min(sendAmt, Math.ceil(room / Math.max(0.2, terrain.supplyEff)),capacityLeft);if(actualSend<=0)return{ok:false,reason:'路線容量が満杯のため、今ターンは輸送できません。'};global.SolomonHistorical?.reserveRailCapacity?.(battleState,route.railwayId,actualSend,fromBase.owner);global.SolomonHistorical?.reserveRailCapacity?.(battleState,route.railwayId,actualSend,fromBase.owner,(battleState?.currentTurn||1)+1);
    const arrivedAmt = Math.min(room, Math.max(1, Math.round(actualSend * terrain.supplyEff)));
    fromBase[supplyKey] = Math.max(0, avail - actualSend);
    destBase[supplyKey] = (destBase[supplyKey] || 0) + arrivedAmt;
    const sLabel = logistics?.SUPPLY_TYPES?.find((t) => t.key === supplyKey)?.label || supplyKey;
    return { ok: true, sLabel, sent: actualSend, arrived: arrivedAmt, terrainLabel: terrain.label, destName: destBase.short };
  }

  function calcGroundForceCombatPower(units, base, isDefender, factions = null) {
    const logistics = global.SolomonLogistics;
    let totalMen = 0, softPwr = 0, hardPwr = 0, armorRating = 0, avgOrg = 0, weightedTechMul = 0;
    units.forEach((u) => {
      const men = u.manpower || 0;
      if (men <= 0) return;
      const org = (u.orgPct ?? 100) / 100;
      const tb = factions?.[u.owner]?.techBonuses || {};
      const uTechMul = isDefender ? (tb.groundDefenseMul || 1.0) : (tb.groundAttackMul || 1.0);
      totalMen += men;
      avgOrg += (u.orgPct ?? 100) * men;
      weightedTechMul += uTechMul * men;
      softPwr += men * 0.045 * org;
      Object.entries(u.equipment || {}).forEach(([wk, cnt]) => {
        const sp = GROUND_WEAPON_TYPES[wk];
        if (!sp || cnt <= 0) return;
        softPwr += (sp.softAttack || 0) * cnt * org;
        hardPwr += (sp.hardAttack || 0) * cnt * org;
        armorRating += (sp.armor || 0) * cnt;
        if (isDefender && sp.defense) softPwr += sp.defense * cnt * 0.65 * org;
      });
    });
    if (totalMen <= 0) return { totalMen: 0, power: 0, armorRating: 0, avgOrg: 0 };
    const ammoFactor = isDefender ? ((base.ammo || 0) <= 0 ? 0.35 : (base.ammo || 0) < 60 ? 0.72 : 1.0) : 0.85;
    const foodFactor = isDefender ? ((base.food || 0) <= 0 ? 0.55 : 1.0) : 0.88;
    const defInfo = isDefender && logistics?.summarizeBaseDefense ? logistics.summarizeBaseDefense(base, factions?.[base.owner]) : null;
    const bunkerMul = isDefender ? (1 + ((defInfo?.bunkerBonus || 0) * 1.35)) : 1.0;
    const techMul = weightedTechMul / totalMen;
    return {
      totalMen,
      power: Math.max(1, (softPwr + hardPwr * 0.75 + armorRating * 0.6) * ammoFactor * foodFactor * bunkerMul * techMul),
      armorRating,
      avgOrg: Math.round(avgOrg / totalMen)
    };
  }

  const OPERATION_ORDERS = {
    attack: { key: 'attack', label: '攻撃', desc: '直接戦闘して占領を目指す。損害は大きい。' },
    defense: { key: 'defense', label: '防御', desc: '陣地を保持し損害を抑える。' },
    bombard: { key: 'bombard', label: '砲撃', desc: '直接戦闘を回避し、敵兵力・要塞・資源を破壊する。占領はできない。' },
    encircle: { key: 'encircle', label: '包囲', desc: '敵組織率を下げ退路を遮断する。機動戦力で有効。' },
    retreat: { key: 'retreat', label: '後退', desc: '同盟拠点へ離脱する。' },
    wait: { key: 'wait', label: '待機', desc: '組織率を回復する。直接攻撃には弱い。' }
  };
  const BRANCH_LABELS = { infantryWeapon: '歩兵', artillery: '砲兵', coastalArtillery: '沿岸砲兵', armor: '機甲', antiAir: '対空', logistics: '輜重', heavyMachinery: '工兵', landingCraft: '上陸舟艇', recon:'偵察', signals:'通信', medical:'衛生', security:'治安' };

  const BATTLE_TERRAINS = {
    plain:  { key: 'plain', label: '平原', desc: '機甲・包囲・突破が有利', defenderPower: 1.0, defenderInfantry: 1.0, armor: 1.15, artillery: 1.0, encircle: 1.15, breakthrough: 1.10, baseDamage: 1.0, retreatLoss: 1.0, orgLoss: 1.0 },
    urban:  { key: 'urban', label: '市街', desc: '守備歩兵有利・機甲不利・突破しにくい', defenderPower: 1.05, defenderInfantry: 1.25, armor: 0.70, artillery: 0.85, encircle: 0.85, breakthrough: 0.75, baseDamage: 1.15, retreatLoss: 1.05, orgLoss: 1.08 },
    mountain:{ key: 'mountain', label: '山地', desc: '守備有利・機甲と砲撃が不利', defenderPower: 1.20, defenderInfantry: 1.08, armor: 0.60, artillery: 0.85, encircle: 0.75, breakthrough: 0.70, baseDamage: 0.9, retreatLoss: 1.20, orgLoss: 1.05 },
    jungle: { key: 'jungle', label: '密林', desc: '守備歩兵有利・砲撃と包囲が不利', defenderPower: 1.08, defenderInfantry: 1.15, armor: 0.65, artillery: 0.75, encircle: 0.80, breakthrough: 0.80, baseDamage: 0.85, retreatLoss: 1.10, orgLoss: 1.12 },
    river:  { key: 'river', label: '河川', desc: '突破しにくい・工兵で改善', defenderPower: 1.18, defenderInfantry: 1.05, armor: 0.80, artillery: 0.95, encircle: 0.90, breakthrough: 0.65, baseDamage: 1.0, retreatLoss: 1.10, orgLoss: 1.03 },
    island: { key: 'island', label: '島嶼・環礁', desc: '守備有利・後退困難・砲撃が効く', defenderPower: 1.15, defenderInfantry: 1.08, armor: 0.85, artillery: 1.10, encircle: 0.85, breakthrough: 0.85, baseDamage: 1.05, retreatLoss: 1.35, orgLoss: 1.05 }
  };
  const BATTLE_TERRAIN_OVERRIDES = {
    tokyo: 'urban', sapporo: 'plain', sendai: 'plain', hiroshima: 'plain', kagoshima: 'plain', nagoya: 'urban', osaka: 'urban', keijo: 'urban', mukden: 'urban', hsinking: 'urban', harbin: 'urban',
    beiping: 'urban', taiyuan: 'mountain', qingdao: 'plain', xuzhou: 'plain', shanghai: 'urban', hangzhou: 'river', nanjing: 'river', nanchang: 'river', wuhan: 'river', changsha: 'river', chongqing: 'mountain', yanan: 'mountain', xian: 'plain', lanzhou: 'mountain', fuzhou: 'mountain', guangzhou: 'urban', nanning: 'mountain',
    jinan: 'plain', shijiazhuang: 'plain', zhengzhou: 'plain', luoyang: 'plain', datong: 'mountain', chengdu: 'plain', guiyang: 'mountain', guilin: 'mountain', liuzhou: 'mountain', shantou: 'plain', kunming: 'mountain', lashio: 'jungle',
    hong_kong: 'urban', hanoi: 'river', saigon: 'jungle', bangkok: 'river', singapore: 'urban', rangoon: 'jungle', calcutta: 'urban', colombo: 'plain', bombay: 'plain', delhi: 'urban', madras: 'urban', karachi: 'plain', lahore: 'urban', ahmedabad: 'urban', nagpur: 'plain', hyderabad: 'plain', bangalore: 'plain', trincomalee: 'jungle', dibrugarh: 'jungle', imphal: 'mountain', manila: 'urban', davao: 'jungle', batavia: 'jungle', soerabaja: 'plain', balikpapan: 'jungle',
    jakarta: 'urban', medan: 'jungle', tarakan: 'jungle', banjarmasin: 'jungle', makassar: 'plain', menado: 'jungle', kupang: 'plain', ambon: 'jungle', sorong: 'jungle',
    kuala_lumpur: 'jungle', ipoh: 'jungle', penang: 'jungle', kuching: 'jungle', miri: 'jungle', sandakan: 'jungle',
    mandalay: 'river', myitkyina: 'jungle', toungoo: 'jungle', moulmein: 'river',
    vientiane: 'river', luang_prabang: 'mountain', da_nang: 'plain', chiang_mai: 'mountain', khorat: 'plain', hat_yai: 'jungle', kanchanaburi: 'jungle',
    baguio: 'mountain', legazpi: 'jungle', cebu: 'plain', iloilo: 'plain', zamboanga: 'jungle', puerto_princesa: 'jungle',
    darwin: 'plain', port_moresby: 'jungle', brisbane: 'plain', rabaul: 'jungle', guadalcanal: 'jungle', espiritu_santo: 'jungle',
    tinian: 'island', rota: 'island', yap: 'island', ulithi: 'island', ponape: 'island', kusaie: 'island', eniwetok: 'island', jaluit: 'island', wotje: 'island', maloelap: 'island', mili: 'island',
    bougainville: 'jungle', tulagi: 'island', new_georgia: 'jungle', admiralty: 'jungle', kavieng: 'island', santa_cruz: 'island',
    tarawa: 'island', makin: 'island', funafuti: 'island', suva: 'island', apia: 'island', tongatapu: 'island', noumea: 'island',
    lae: 'jungle', wewak: 'jungle', hollandia: 'jungle', madang: 'jungle', milne_bay: 'jungle', buna: 'jungle',
    guam: 'island', johnston: 'island', palmyra: 'island', canton: 'island',
    townsville: 'plain', sydney: 'urban', perth: 'plain', auckland: 'plain', pearl_harbor: 'island', midway: 'island', wake: 'island', kwajalein: 'island', truk: 'island', saipan: 'island', palau: 'island', iwo_jima: 'island', chichijima: 'island', paramushiro: 'island', attu: 'island', dutch_harbor: 'island',
    hefei: 'plain', xiangyang: 'river', yichang: 'mountain', hengyang: 'plain', shaoguan: 'mountain', ganzhou: 'mountain', wenzhou: 'mountain', baoji: 'plain', yinchuan: 'plain', urumqi: 'mountain', dali: 'mountain', zhanjiang: 'plain',
    jilin: 'plain', jiamusi: 'plain', yanji: 'mountain', tonghua: 'mountain', chifeng: 'plain', hailar: 'plain', andong: 'river', yingkou: 'plain',
    ussuriysk: 'plain', blagoveshchensk: 'river', svobodny: 'plain', ulan_ude: 'mountain', irkutsk: 'mountain', komsomolsk: 'plain', nikolaevsk: 'river', toyohara: 'mountain',
    botanko: 'mountain', tsitsihar: 'plain', fushun: 'mountain', anzan: 'plain', konan: 'mountain', seishin: 'mountain', pyongyang: 'river', busan: 'plain', dalian: 'plain', takao_tw: 'plain', naha: 'island',
    hakodate: 'mountain', asahikawa: 'plain', aomori: 'plain', akita: 'plain', kanazawa: 'plain', kyoto: 'urban', kobe: 'urban', okayama: 'plain', takamatsu: 'plain', moji: 'plain', nagasaki: 'urban', kumamoto: 'plain',
    incheon: 'plain', daejeon: 'plain', daegu: 'plain', jeonju: 'plain', gwangju: 'plain', wonsan: 'mountain', hamhung: 'plain', rajin: 'mountain', sinuiju: 'river',
    benxi: 'mountain', fuxin: 'plain', jixi: 'mountain', heihe: 'river', manzhouli: 'plain', ulanhot: 'plain', siping: 'plain', liaoyang: 'plain', suifenhe: 'mountain'
  };
  function getBattleTerrain(base) {
    if (base?.battleTerrain && BATTLE_TERRAINS[base.battleTerrain]) return BATTLE_TERRAINS[base.battleTerrain];
    const override = BATTLE_TERRAIN_OVERRIDES[base?.id];
    if (override) return BATTLE_TERRAINS[override];
    if (['atoll', 'small_island', 'medium_island'].includes(base?.terrainSize)) return BATTLE_TERRAINS.island;
    if (['zone_solomons', 'zone_coral_sea', 'zone_java_sea', 'zone_malacca', 'zone_gulf_of_thailand'].includes(base?.zoneId)) return BATTLE_TERRAINS.jungle;
    const name = `${base?.name || ''}${base?.short || ''}`;
    if (/都市|工業地帯|首都/.test(name) && (base?.tier || 2) <= 1) return BATTLE_TERRAINS.urban;
    if (/山|高原|辺区/.test(name)) return BATTLE_TERRAINS.mountain;
    if (/河|江|湖/.test(name)) return BATTLE_TERRAINS.river;
    return BATTLE_TERRAINS.plain;
  }
  function getBreakthroughPhase(value) {
    const v = Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0;
    if (v >= 100) return { key: 'collapsed', label: '防衛線崩壊' };
    if (v >= 75) return { key: 'critical', label: '崩壊寸前' };
    if (v >= 50) return { key: 'breach', label: '突破口形成' };
    if (v >= 25) return { key: 'pressure', label: '圧迫' };
    return { key: 'stalemate', label: '膠着' };
  }
  function isReserveEligible(unit) {
    return !!unit && getUnitBranchProfile(unit).isScreenBranch;
  }
  function isReserveActive(unit, order, currentTurn = 1) {
    return !!(unit?.reserve && order === 'defense' && isReserveEligible(unit) && (unit.reserveCooldownUntilTurn || 0) < currentTurn);
  }
  function setReserve(unit, enabled, currentTurn = 1) {
    if (!unit) return false;
    if (!enabled) { unit.reserve = false; return true; }
    if (!isReserveEligible(unit) || unit.operationOrder !== 'defense' || (unit.reserveCooldownUntilTurn || 0) >= currentTurn) return false;
    unit.reserve = true;
    return true;
  }

  function getUnitBranchProfile(unit) {
    const counts = {}, powerByBranch = {};
    let artilleryPower = 0, screenEquipmentPower = 0, mobilityPower = 0, equipmentCount = 0;
    Object.entries(unit?.equipment || {}).forEach(([wk, cnt]) => {
      const sp = GROUND_WEAPON_TYPES[wk];
      if (!sp || cnt <= 0) return;
      const cat = sp.category || 'infantryWeapon';
      counts[cat] = (counts[cat] || 0) + cnt;
      equipmentCount += cnt;
      const fire = ((sp.softAttack || 0) + (sp.hardAttack || 0) * 0.55 + (sp.defense || 0) * 0.35) * cnt;
      powerByBranch[cat] = (powerByBranch[cat] || 0) + fire;
      if (cat === 'artillery' || cat === 'coastalArtillery') {
        artilleryPower += ((sp.softAttack || 0) + (sp.hardAttack || 0) * 0.5 + (sp.coastalAttack || 0) * 0.3) * cnt;
      }
      if (cat === 'infantryWeapon' || cat === 'armor') screenEquipmentPower += fire + cnt * 2;
      if (cat === 'armor' || (sp.speedMul || 1) > 1.2) mobilityPower += cnt * (cat === 'armor' ? 8 : 3);
    });
    // 上陸用舟艇・軍馬・トラック等の輸送手段は戦闘兵科ではない。数が多くても
    // 未分割の師団が「輜重」扱いになって待機命令・占領不可にならないよう、
    // 明示された部隊カテゴリを優先し、輸送・支援装備は支配兵科の判定から外す。
    const explicitBranch = ({infantry:'infantryWeapon',engineer:'heavyMachinery',recon:'recon',signals:'signals',medical:'medical',security:'security',armor:'armor',artillery:'artillery',logistics:'logistics',antiAir:'antiAir'}[unit?.category] || null);
    const nonCombatCats = new Set(['landingCraft', 'logistics', 'heavyMachinery', 'recon', 'signals', 'medical', 'security']);
    const combatDominant = Object.entries(counts).filter(([cat]) => !nonCombatCats.has(cat)).sort((a, b) => b[1] - a[1])[0]?.[0];
    const dominantBranch = explicitBranch || combatDominant
      || Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'infantryWeapon';
    return {
      counts, powerByBranch, dominantBranch, branchLabel: BRANCH_LABELS[dominantBranch] || '歩兵',
      artilleryPower, screenEquipmentPower, mobilityPower, equipmentCount,
      hasArtillery: artilleryPower > 0,
      isScreenBranch: dominantBranch === 'infantryWeapon' || dominantBranch === 'armor'
    };
  }

  function getDefaultOperationOrder(unit, isDefender) {
    const profile = getUnitBranchProfile(unit);
    if ((unit?.orgPct ?? 100) <= 24) return 'retreat';
    if (profile.dominantBranch === 'artillery' || profile.dominantBranch === 'coastalArtillery') return 'bombard';
    if (profile.dominantBranch === 'armor') return isDefender ? 'defense' : 'encircle';
    if (profile.dominantBranch === 'antiAir') return 'defense';
    if (profile.dominantBranch === 'logistics' || profile.dominantBranch === 'heavyMachinery' || profile.dominantBranch === 'landingCraft') return 'wait';
    // 支援兵科を歩兵として突撃させない（偵察・通信・衛生は待機、治安は守備）
    if (['recon', 'signals', 'medical'].includes(profile.dominantBranch)) return 'wait';
    if (profile.dominantBranch === 'security') return 'defense';
    return isDefender ? 'defense' : 'attack';
  }

  function getEffectiveOperationOrder(unit, isDefender, playerSide = 'JP') {
    if (unit?.owner === playerSide && unit.operationOrderSource === 'player' && OPERATION_ORDERS[unit.operationOrder]) return unit.operationOrder;
    return getDefaultOperationOrder(unit, isDefender);
  }

  function setOperationOrder(unit, order) {
    if (!unit || !OPERATION_ORDERS[order]) return false;
    unit.operationOrder = order;
    unit.operationOrderSource = 'player';
    if (order !== 'defense') unit.reserve = false;
    return true;
  }

  function getEffectiveFortLevel(base) {
    const lv = Math.max(0, base?.fortLevel || 0);
    if (!lv) return 0;
    const integrity = base.fortIntegrity == null ? 100 : Math.max(0, Math.min(100, base.fortIntegrity));
    return lv * integrity / 100;
  }

  // AI運用: 守備側は強い歩兵・機甲を予備へ回し、攻撃側は突破口が開いたら歩兵を突入させる。
  function prepareAiOperationOrders(ctx, list, isDefenderSide) {
    const { base, breakthrough, currentTurn, orderOf, playerSide } = ctx;
    const profileOf = (u) => getUnitBranchProfile(u);
    const aiUnits = list.filter((u) => u.owner !== playerSide);
    if (!isDefenderSide && breakthrough >= 50) {
      aiUnits.forEach((u) => {
        if (profileOf(u).isScreenBranch && orderOf.get(u) === 'bombard') orderOf.set(u, 'attack');
      });
    }
    if (!isDefenderSide && breakthrough < 25 && (base.fortLevel || 0) >= 3 && aiUnits.some((u) => profileOf(u).hasArtillery)) {
      aiUnits.forEach((u) => {
        if (profileOf(u).isScreenBranch && orderOf.get(u) === 'attack') orderOf.set(u, 'defense');
      });
    }
    const screen = aiUnits.filter((u) => profileOf(u).isScreenBranch && ['attack', 'defense', 'encircle'].includes(orderOf.get(u)));
    const screenMen = screen.reduce((a, u) => a + (u.manpower || 0), 0);
    const candidates = screen.filter((u) => (u.orgPct ?? 100) >= 55 && (u.reserveCooldownUntilTurn || 0) < currentTurn && (u.manpower || 0) <= screenMen * 0.4)
      .sort((a, b) => (b.manpower || 0) - (a.manpower || 0));
    const mayReserve = isDefenderSide || breakthrough >= 50;
    if (mayReserve && screen.length >= 2 && candidates.length) {
      const reserveUnit = candidates[0];
      orderOf.set(reserveUnit, 'defense');
      reserveUnit.operationOrder = 'defense';
      reserveUnit.operationOrderSource = 'auto';
      reserveUnit.reserve = true;
    }
  }

  function createDamageUnits(ctx) {
    const { base, battleState, currentTurn, orderOf, scale } = ctx;
    return (list, totalLoss, orgLoss, exposure = {}) => {
    const targets = list.filter((u) => (u.manpower || 0) > 0);
    const weights = targets.map((u) => Math.max(1, (u.manpower || 0) * (exposure[orderOf.get(u)] ?? 1) * (isReserveActive(u, orderOf.get(u), currentTurn) ? 0.45 : 1)));
    const weightTotal = weights.reduce((a, v) => a + v, 0);
    let lost = 0;
    const lostByOwner = {};
    targets.forEach((u, i) => {
      if (totalLoss <= 0 && orgLoss <= 0) return;
      const share = totalLoss > 0 ? Math.min(u.manpower, Math.max(0, Math.round(totalLoss * weights[i] / Math.max(1, weightTotal)))) : 0;
      u.manpower = Math.max(0, (u.manpower || 0) - share);
      u.orgPct = Math.max(0, Math.min(100, (u.orgPct ?? 100) - orgLoss));
      lost += share;
      lostByOwner[u.owner] = (lostByOwner[u.owner] || 0) + share;
      Object.entries(u.equipment || {}).forEach(([wk, cnt]) => {
        if (cnt > 0 && share > 0 && rngRandom() < Math.min(0.35, 0.04 * scale + share / Math.max(500, u.manpower + share))) {
          u.equipment[wk] = cnt - 1;
        }
      });
    });
    base.groundUnits = (base.groundUnits || []).filter((u) => (u.manpower || 0) > 0 || u.marching);
    if (lost > 0 && battleState?.historical) {
      // 衛生後送は陣営ごとの実損耗に対してのみ計上する（全損耗を各陣営へ計上する二重計上防止）
      Object.entries(lostByOwner).forEach(([owner,ownerLost])=>{
        const medical=global.SolomonHistorical?.supportManpower?.(base,owner,'medical')||0;
        if(medical>0&&ownerLost>0){const back=Math.round(ownerLost*0.25*Math.min(1,medical/500));if(back>0){if(!Array.isArray(battleState.historical.medicalReturns))battleState.historical.medicalReturns=[];battleState.historical.medicalReturns.push({side:owner,men:back,readyTurn:currentTurn+6});}}
      });
    }
    return lost;
  };
  }

  function createRetreatSide(ctx) {
    const { base, baseList, battleState, damageUnits, isAllied, logs, menOf, orderOf, ownerLabel, scale, showLog, terrain } = ctx;
    return (list, side, enemyList) => {
    const retreating = list.filter((u) => orderOf.get(u) === 'retreat');
    if (!retreating.length) return;
    const route = (base.landRoutes || []).filter((lr)=>(lr.openedYear||0)<=(battleState?.eraYear||1935)&&(global.SolomonHistorical?.railwayCondition?.(battleState,lr.railwayId)??100)>0).map((lr) => ({ lr, dst: baseList.find((x) => x.id === lr.to && isAllied(x.owner, side)) })).find((x) => x.dst);
    const pursuers = enemyList.filter((u) => ['attack', 'encircle'].includes(orderOf.get(u)));
    if (pursuers.length) {
      const pursuitLoss = Math.round(menOf(retreating) * 0.035 * terrain.retreatLoss * scale * (0.8 + rngRandom() * 0.4));
      const lost = damageUnits(retreating, pursuitLoss, 5 * scale, { retreat: 1 });
      if (showLog && lost > 0) logs.push(`【追撃】後退する${ownerLabel(side)}部隊は追撃を受け、約${lost}名を失った。`);
    }
    retreating.filter((u) => (u.manpower || 0) > 0).forEach((u) => {
      u.operationOrder = 'wait'; u.operationOrderSource = 'auto'; u.reserve = false;
      if (route) u.marching = { toBaseId: route.dst.id, toBaseName: route.dst.short, progressNm: 0, totalNm: (route.lr.nm || 15)*(((global.SolomonHistorical?.railwayCondition?.(battleState,route.lr.railwayId)??100)<50)?2:1), terrain: route.lr.terrain || 'coastal_track' };
    });
    if (showLog) logs.push(route
      ? `【後退】${ownerLabel(side)}部隊は${route.dst.short}へ後退を開始した。`
      : `【後退不能】${ownerLabel(side)}部隊には同盟拠点への退路がない。`);
    if (!route) damageUnits(retreating, Math.round(menOf(retreating) * 0.08 * terrain.retreatLoss * scale), 12 * scale, { retreat: 1 });
  };
  }

  function createConsumeBombardAmmo(ctx) {
    const { base, baseList, battleState, isAllied } = ctx;
    return (side, need) => {
    if (need <= 0) return 1;
    const sources = [];
    if (isAllied(base.owner, side)) sources.push(base);
    (base.landRoutes || []).forEach((lr) => {
      const dst = baseList.find((x) => x.id === lr.to);
      if (dst && isAllied(dst.owner, side) && !sources.includes(dst) && (lr.openedYear||0)<=(battleState?.eraYear||1935) && (global.SolomonHistorical?.railwayCondition?.(battleState,lr.railwayId)??100)>0) sources.push(dst);
    });
    let remaining = need, paid = 0;
    sources.forEach((src) => {
      if (remaining <= 0) return;
      const available = Number.isFinite(src.ammo) ? Math.max(0, src.ammo) : 0;
      const take = Math.min(available, remaining);
      src.ammo = Math.max(0, available - take);
      paid += take; remaining -= take;
    });
    return paid / need;
  };
  }

  function createDestroyBaseByBombardment(ctx) {
    const { base, scale } = ctx;
    return (power) => {
    const destroyed = [];
    const resourceLabels = { crudeOil: '原油', heavyOil: '重油', diesel: '軽油', avgas: '航燃', ironOre: '鉄鉱', iron: '鉄鋼', bauxite: 'ボーキサイト', aluminum: 'アルミ', cement: 'セメント', coal: '石炭', scrapIron: '屑鉄', machineTools: '工作機械', ammo: '弾薬', food: '糧食', water: '真水' };
    let budget = Math.max(0, power * 1.15 * scale);
    const keys = Object.keys(resourceLabels).filter((k) => (base[k] || 0) > 0)
      .sort((a, b) => (base[b] || 0) - (base[a] || 0));
    keys.forEach((key) => {
      if (budget <= 0) return;
      const loss = Math.min(base[key] || 0, Math.max(1, Math.round(Math.min(budget, (base[key] || 0) * 0.08 * scale + power * 0.025))));
      if (loss <= 0) return;
      base[key] = Math.max(0, (base[key] || 0) - loss);
      budget -= loss;
      destroyed.push(`${resourceLabels[key]}-${loss}`);
    });
    global.SolomonLogistics?.syncBaseFuelTotal?.(base);
    let fortText = '';
    if ((base.fortLevel || 0) > 0) {
      if (!Number.isFinite(base.fortIntegrity) || base.fortIntegrity <= 0) base.fortIntegrity = 100;
      let damage = power * 0.055 * scale;
      const beforeLv = base.fortLevel;
      while (damage > 0 && base.fortLevel > 0) {
        const applied = Math.min(base.fortIntegrity, damage);
        base.fortIntegrity -= applied; damage -= applied;
        if (base.fortIntegrity <= 0) {
          base.fortLevel -= 1;
          base.fortIntegrity = base.fortLevel > 0 ? 72 : 0;
        }
      }
      fortText = base.fortLevel < beforeLv
        ? `要塞Lv${beforeLv}→${base.fortLevel}`
        : `要塞耐久${Math.round(base.fortIntegrity)}%`;
    }
    let mineText = '';
    if ((base.minefields || 0) > 0 && power > 35 && rngRandom() < Math.min(0.85, power / 260) * scale + 0.15) {
      const cleared = Math.min(base.minefields, power > 220 ? 2 : 1);
      base.minefields -= cleared;
      mineText = `地雷原-${cleared}区画`;
    }
    if ((base.airbaseLv || 0) > 0 && power > 45) {
      base.runwayDamage = Math.min(95, (base.runwayDamage || 0) + Math.max(1, Math.round(power * 0.018 * scale)));
    }
    return { destroyed, fortText, mineText };
  };
  }

  // resolveBaseGroundBattle のフェーズ分割: 逐語抽出し、解決順序・乱数消費順序は従来と同一に保つ。
  function battlePhaseRetreatAndBombard(ctx, _st) {
    const { base, battleState, logistics, ownerLabel, isAllied, isEnemy, logs, terrain, report, scale, activeUnits, attUnitsAll, defUnitsAll, attSide, defSide, showLog, orderOf, menOf, profileOf, artilleryPowerOf, screenMenOf, damageUnits } = ctx;
    // 1. 後退と追撃
    const baseList = battleState?.bases || logistics?.bases || [];
    const retreatSide = createRetreatSide({ base, baseList, battleState, damageUnits, isAllied, logs, menOf, orderOf, ownerLabel, scale, showLog, terrain });
    retreatSide(attUnitsAll, attSide, defUnitsAll);
    retreatSide(defUnitsAll, defSide, attUnitsAll);

    const currentSides = () => {
      const cur = activeUnits();
      return {
        att: cur.filter((u) => isEnemy(u.owner, base.owner)),
        def: cur.filter((u) => isAllied(u.owner, base.owner))
      };
    };

    const consumeBombardAmmo = createConsumeBombardAmmo({ base, baseList, battleState, isAllied });

    const destroyBaseByBombardment = createDestroyBaseByBombardment({ base, scale });

    // 2. 砲撃・対抗射撃・逆襲。両軍の砲撃力は開始時点で固定し、同時解決する。
    let { att: attNow, def: defNow } = currentSides();
    const bombardPlans = [
      { side: attSide, units: attNow.filter((u) => orderOf.get(u) === 'bombard'), enemy: defNow, isAttacker: true },
      { side: defSide, units: defNow.filter((u) => orderOf.get(u) === 'bombard'), enemy: attNow, isAttacker: false }
    ].map((plan) => ({ ...plan, power: artilleryPowerOf(plan.units) })).filter((plan) => plan.units.length);
    let attackerBombardEffectivePower = 0;
    // 対抗射撃は砲撃命令で既に発砲している砲兵を除く（同一砲兵の二重発砲防止）。
    // 防御・待機等の砲兵は従来通り対抗射撃できる。
    const counterArtillery = {
      [attSide]: artilleryPowerOf(attNow.filter((u) => !['retreat', 'bombard'].includes(orderOf.get(u)))),
      [defSide]: artilleryPowerOf(defNow.filter((u) => !['retreat', 'bombard'].includes(orderOf.get(u))))
    };

    bombardPlans.forEach((plan) => {
      const enemySide = plan.isAttacker ? defSide : attSide;
      if (plan.power <= 0) {
        if (showLog) logs.push(`【砲撃不可】${ownerLabel(plan.side)}側の砲撃命令部隊には有効な砲兵装備がない。`);
        return;
      }
      const ammoNeed = Math.max(4, Math.round(plan.power * 0.16 * scale));
      const ammoRatio = consumeBombardAmmo(plan.side, ammoNeed);
      const ammoFactor = 0.45 + 0.55 * ammoRatio;
      const enemyCounterPower = counterArtillery[enemySide] || 0;
      const suppression = enemyCounterPower > 0 ? Math.max(0.55, 1 - Math.min(0.45, enemyCounterPower / Math.max(1, plan.power + enemyCounterPower) * 0.65)) : 1;
      const effectivePower = plan.power * ammoFactor * suppression * terrain.artillery;
      if (plan.isAttacker) attackerBombardEffectivePower += effectivePower;
      const fortProtection = plan.isAttacker ? 1 + getEffectiveFortLevel(base) * 0.16 + (base.minefields || 0) * 0.015 : 1;
      const enemyMen = menOf(plan.enemy);
      const rawLoss = Math.min(enemyMen * 0.14, effectivePower * 0.52 * scale / fortProtection * (0.85 + rngRandom() * 0.3));
      const orgLoss = Math.min(16, (2.5 + effectivePower / 55) * scale / Math.sqrt(fortProtection));
      const lost = damageUnits(plan.enemy, Math.round(rawLoss), orgLoss, { attack: 0.9, defense: 0.75, bombard: 1.15, encircle: 0.9, wait: 1, retreat: 0.4 });
      let baseDamage = { destroyed: [], fortText: '', mineText: '' };
      if (plan.isAttacker) { baseDamage = destroyBaseByBombardment(effectivePower * terrain.baseDamage); const railText=global.SolomonHistorical?.damageRailwaysByBombardment?.(battleState,base,effectivePower,scale); if(railText) baseDamage.destroyed.push(railText); }
      const detail = {
        side: plan.side, power: Math.round(plan.power), effectivePower: Math.round(effectivePower),
        ammoNeed, ammoRatio, enemyLoss: lost, destroyed: baseDamage.destroyed,
        fortText: baseDamage.fortText, mineText: baseDamage.mineText
      };
      report.bombardment.push(detail);
      if (showLog) {
        const extras = [...baseDamage.destroyed, baseDamage.fortText, baseDamage.mineText].filter(Boolean);
        logs.push(`【砲撃・${base.short}】${ownerLabel(plan.side)}砲兵が直接戦闘を避けて砲撃。${ownerLabel(enemySide)}側に約${lost}名の損害と組織率低下${extras.length ? `、${extras.join('・')}` : ''}。弾薬消費${Math.round(ammoNeed * ammoRatio)}/${ammoNeed}${ammoRatio < 1 ? '（不足で効果低下）' : ''}。`);
      }

      if (enemyCounterPower <= 0 && bombardPlans.some((p) => p.side === enemySide) && showLog) {
        // 敵砲兵自身が砲撃命令で応射している場合、その火力は敵側の砲撃計画で解決済み（二重発砲させない）
        logs.push(`【対抗射撃】${ownerLabel(enemySide)}砲兵は砲撃命令で応射中（損害は${ownerLabel(enemySide)}側の砲撃として解決）。`);
      }
      if (enemyCounterPower > 0) {
        const counterLossRaw = Math.min(menOf(plan.units) * 0.12, enemyCounterPower * 0.30 * scale * (0.85 + rngRandom() * 0.3));
        const counterLost = damageUnits(plan.units, Math.round(counterLossRaw), Math.min(12, (2 + enemyCounterPower / 70) * scale), { bombard: 1 });
        report.counterBattery.push({ side: enemySide, targetSide: plan.side, power: Math.round(enemyCounterPower), loss: counterLost });
        if (showLog) logs.push(`【対抗射撃】${ownerLabel(enemySide)}砲兵が砲撃部隊へ反撃し、約${counterLost}名の損害と砲撃制圧を与えた。`);
      }

      const friendlyNow = plan.isAttacker ? attNow : defNow;
      const screenMen = screenMenOf(friendlyNow);
      const bombardMen = menOf(plan.units);
      const screenRatio = bombardMen > 0 ? screenMen / bombardMen : 1;
      const enemyInfantry = plan.enemy.filter((u) => profileOf(u).isScreenBranch && orderOf.get(u) !== 'retreat');
      if (screenRatio < 0.5 && menOf(enemyInfantry) >= 250) {
        const vulnerability = Math.max(0.15, 1 - screenRatio / 0.5);
        const counterattackPower = Math.min(menOf(enemyInfantry), bombardMen * 1.6);
        const lossRaw = Math.min(bombardMen * 0.20, counterattackPower * 0.045 * vulnerability * scale * (0.85 + rngRandom() * 0.3));
        const lostCounter = damageUnits(plan.units, Math.round(lossRaw), Math.min(18, (5 + vulnerability * 9) * scale), { bombard: 1 });
        report.counterattack.push({ side: enemySide, targetSide: plan.side, screenRatio, loss: lostCounter });
        if (showLog) logs.push(`【逆襲】掩護歩兵が不足する${ownerLabel(plan.side)}砲兵へ${ownerLabel(enemySide)}歩兵・機甲が逆襲し、約${lostCounter}名の損害を与えた。砲撃には歩兵などの掩護が必要。`);
      }
    });

    return { attNow, defNow, attackerBombardEffectivePower, bombardPlans, currentSides };
  }

  function battlePhaseDirectAndBreakthrough(ctx, st) {
    const { base, battleState, ownerLabel, logs, terrain, currentTurn, report, scale, attSide, defSide, showLog, orderOf, menOf, orgOf, profileOf, screenMenOf, damageUnits } = ctx;
    let { attNow, defNow, attackerBombardEffectivePower, bombardPlans, currentSides } = st;
    let breakthrough = st.breakthrough;
    // 3. 直接戦闘。砲撃だけの側は直接戦闘を起こさないが、敵の攻撃・包囲では被弾する。
    ({ att: attNow, def: defNow } = currentSides());
    const directOrders = ['attack', 'encircle'];
    const attDirect = attNow.filter((u) => directOrders.includes(orderOf.get(u)));
    const defDirect = defNow.filter((u) => directOrders.includes(orderOf.get(u)));
    const attAssault = attDirect.filter((u) => profileOf(u).isScreenBranch);
    let breakthroughDelta = 0;
    let directAttShare = null;
    let encircleFactor = 0;
    const orgBeforeAtt = orgOf(attNow), orgBeforeDef = orgOf(defNow);
    if ((attDirect.length || defDirect.length) && attNow.length && defNow.length) {
      const orderPower = (list, isDefender) => list.reduce((sum, u) => {
        const order = orderOf.get(u);
        const profile = profileOf(u);
        const stat = calcGroundForceCombatPower([u], base, isDefender, battleState?.factions);
        let mul = (u.templateQuality || global.SolomonHistorical?.assignUnitTemplate?.(u,base)?.templateQuality || 1) * (order === 'attack' ? 1 : order === 'encircle' ? 0.88 : order === 'defense' ? 0.78 : order === 'bombard' ? 0.28 : order === 'wait' ? 0.42 : 0.15);
        if (isReserveActive(u, order, currentTurn)) mul *= 0.5;
        if (profile.dominantBranch === 'armor') mul *= terrain.armor;
        if (order === 'encircle') mul *= terrain.encircle;
        if (isDefender && profile.dominantBranch === 'infantryWeapon') mul *= terrain.defenderInfantry;
        return sum + stat.power * mul;
      }, 0);
      let attPower = orderPower(attNow, false);
      let defPower = orderPower(defNow, true);
      const fortMul = 1 + getEffectiveFortLevel(base) * 0.13 + Math.min(0.18, (base.minefields || 0) * 0.018);
      const phaseMul = breakthrough >= 75 ? 0.75 : breakthrough >= 50 ? 0.88 : 1;
      defPower *= Math.min(1.75, fortMul * terrain.defenderPower) * phaseMul;
      const encircleUnits = attNow.filter((u) => orderOf.get(u) === 'encircle');
      const mobility = encircleUnits.reduce((a, u) => a + profileOf(u).mobilityPower + (profileOf(u).isScreenBranch ? (u.manpower || 0) / 350 : 0), 0);
      encircleFactor = encircleUnits.length ? Math.min(1, (0.35 + mobility / 90) * terrain.encircle) : 0;
      if (encircleFactor > 0) defPower *= 1 - encircleFactor * 0.16;
      const attShare = attPower / Math.max(1, attPower + defPower);
      directAttShare = attShare;
      const defShare = 1 - attShare;
      const attLossRate = Math.min(0.17, 0.006 + defShare * 0.088) * scale;
      const defLossRate = Math.min(0.18, 0.006 + attShare * 0.095) * scale;
      const mineLoss = attDirect.length ? Math.round(menOf(attDirect) * Math.min(0.035, (base.minefields || 0) * 0.0035) * scale) : 0;
      const phaseOrgMul = breakthrough >= 75 ? 1.25 : breakthrough >= 25 ? 1.10 : 1;
      const attLost = damageUnits(attNow, Math.round(menOf(attNow) * attLossRate) + mineLoss,
        Math.min(18, (3 + defShare * 11) * terrain.orgLoss * scale), { attack: 1, encircle: 0.82, defense: 0.62, bombard: 1.18, wait: 0.85, retreat: 0.4 });
      const defLost = damageUnits(defNow, Math.round(menOf(defNow) * defLossRate),
        Math.min(20, (3 + attShare * 11 + encircleFactor * 7) * phaseOrgMul * terrain.orgLoss * scale), { attack: 1, encircle: 0.85, defense: 0.68, bombard: 1.15, wait: 0.9, retreat: 0.4 });
      report.direct = { attPower: Math.round(attPower), defPower: Math.round(defPower), attLoss: attLost, defLoss: defLost, encircleFactor, attShare };
      if (showLog) logs.push(`【直接戦闘・${base.short}】${ownerLabel(attSide)}側損害約${attLost}名／${ownerLabel(defSide)}側損害約${defLost}名（戦力比 ${Math.round(attShare * 100)}:${Math.round(defShare * 100)}・地形:${terrain.label}${encircleFactor ? '・包囲圧力あり' : ''}${mineLoss ? `・地雷損害約${mineLoss}名` : ''}）。`);
      if (defNow.length && (base.ammo || 0) > 0) base.ammo = Math.max(0, base.ammo - Math.min(base.ammo, Math.max(3, Math.round(menOf(defNow) * 0.006 * scale))));
    } else if (showLog && bombardPlans.length) {
      logs.push(`【直接戦闘回避】${base.short}では砲撃戦のみが行われ、歩兵同士の直接戦闘は起きなかった。`);
    }

    // 4. 突破度の増減。砲撃だけでは突破口（50以上）を開けない。
    ({ att: attNow, def: defNow } = currentSides());
    const hasEngineer = attNow.some((u) => profileOf(u).dominantBranch === 'heavyMachinery' && orderOf.get(u) !== 'retreat');
    const terrainBreakthroughMul = terrain.key === 'river' && hasEngineer ? 0.85 : terrain.breakthrough;
    if (directAttShare != null && attAssault.length) {
      const defScreenMen = Math.max(1, screenMenOf(defNow));
      const assaultRatio = menOf(attAssault) / defScreenMen;
      const assaultBonus = Math.max(-4, Math.min(6, (assaultRatio - 1) * 4));
      const prepBonus = Math.min(10, attackerBombardEffectivePower / Math.max(300, menOf(defNow)) * 120 * (global.SolomonHistorical?.signalsFactor?.(base,attSide)||1));
      const orgBonus = Math.max(-5, Math.min(5, (orgBeforeAtt - orgBeforeDef) / 12));
      const resistance = getEffectiveFortLevel(base) * 1.4 + (base.minefields || 0) * 0.35;
      let delta = (directAttShare - 0.5) * 44 + assaultBonus + prepBonus + encircleFactor * 6 + orgBonus - resistance;
      if (delta > 0) delta *= terrainBreakthroughMul;
      breakthroughDelta = Math.max(-18, Math.min(22, delta * scale));
    } else if (attackerBombardEffectivePower > 0) {
      const prep = Math.min(4, attackerBombardEffectivePower / Math.max(300, menOf(defNow)) * 72);
      breakthroughDelta = (breakthrough >= 49 ? -3 : prep - 1) * scale;
    } else {
      breakthroughDelta = -8 * scale;
    }
    breakthrough = Math.max(0, Math.min(100, breakthrough + breakthroughDelta));
    if (!attAssault.length && breakthrough > 49 && report.breakthroughBefore <= 49) breakthrough = 49;
    if (showLog && (directAttShare != null || breakthroughDelta !== 0)) {
      const phase = getBreakthroughPhase(breakthrough);
      logs.push(`【戦況・${base.short}】${phase.label}（突破度${Math.round(breakthrough)}/100、前回比${Math.round(breakthroughDelta) >= 0 ? '+' : ''}${Math.round(breakthroughDelta)}）。`);
    }

    return { breakthrough, breakthroughDelta, directOrders };
  }

  function battlePhaseReserve(ctx, st) {
    const { ownerLabel, logs, terrain, currentTurn, report, scale, attSide, defSide, showLog, orderOf, menOf, orgOf, profileOf, damageUnits } = ctx;
    let breakthrough = st.breakthrough;
    const { currentSides, directOrders, breakthroughDelta } = st;
    let attNow, defNow;
    // 5. 予備隊の自動投入と逆襲。崩壊判定より前に処理する。
    let attackerReserveCommitted = false;
    const commitReserve = (list, enemyList, side, isDefenderSide) => {
      const reserves = list.filter((u) => isReserveActive(u, orderOf.get(u), currentTurn));
      if (!reserves.length || !enemyList.length) return false;
      const friendlyOrg = orgOf(list);
      const shouldCommit = isDefenderSide
        ? (breakthrough >= 50 || friendlyOrg <= 35 || breakthroughDelta >= 12)
        : (friendlyOrg <= 35 || breakthroughDelta <= -10);
      if (!shouldCommit) return false;
      const targets = enemyList.filter((u) => directOrders.includes(orderOf.get(u)) && profileOf(u).isScreenBranch);
      const targetList = targets.length ? targets : enemyList.filter((u) => orderOf.get(u) !== 'retreat');
      if (!targetList.length) return false;
      const reserveMen = menOf(reserves), targetMen = Math.max(1, menOf(targetList));
      const reserveOrg = orgOf(reserves) / 100;
      const terrainReserveMul = isDefenderSide ? Math.max(terrain.defenderInfantry, terrain.defenderPower) : (terrain.key === 'plain' ? 1.1 : 1);
      const ratio = reserveMen * reserveOrg * terrainReserveMul / targetMen;
      const lossRate = Math.min(0.12, 0.025 + ratio * 0.055) * scale;
      const lost = damageUnits(targetList, Math.round(targetMen * lossRate), Math.min(16, (5 + ratio * 8) * scale), { attack: 1, encircle: 0.9, defense: 0.7, bombard: 1.1, wait: 0.9, retreat: 0.4 });
      let breakthroughChange = 0;
      if (isDefenderSide) {
        breakthroughChange = -Math.max(8, Math.min(20, 8 + ratio * 14)) * scale;
        breakthrough = Math.max(0, breakthrough + breakthroughChange);
      } else {
        breakthroughChange = Math.min(Math.max(0, -breakthroughDelta), (5 + ratio * 5) * scale);
        breakthrough = Math.min(100, breakthrough + breakthroughChange);
        attackerReserveCommitted = true;
      }
      reserves.forEach((u) => {
        u.reserve = false;
        u.reserveCooldownUntilTurn = currentTurn + 1;
        u.orgPct = Math.max(0, (u.orgPct ?? 100) - 8 * scale);
      });
      report.reserve.push({ side, isDefender: isDefenderSide, men: reserveMen, enemyLoss: lost, breakthroughChange });
      if (showLog) logs.push(`【予備隊投入】${ownerLabel(side)}予備隊${reserveMen}名が逆襲し、敵に約${lost}名の損害を与えた。戦況は${getBreakthroughPhase(breakthrough).label}（突破度${Math.round(breakthrough)}）。`);
      return true;
    };
    ({ att: attNow, def: defNow } = currentSides());
    commitReserve(defNow, attNow, defSide, true);
    ({ att: attNow, def: defNow } = currentSides());
    commitReserve(attNow, defNow, attSide, false);

    return { breakthrough, attackerReserveCommitted };
  }

  function battlePhaseRecoveryAndCapture(ctx, st) {
    const { base, battleState, logistics, ownerLabel, isAllied, logs, combatMarkers, terrain, currentTurn, report, scale, attSide, defSide, showLog, orderOf, menOf, orgOf, occupationMenOf } = ctx;
    let breakthrough = st.breakthrough;
    const { currentSides, breakthroughDelta, attackerReserveCommitted } = st;
    const baseList = battleState?.bases || logistics?.bases || [];
    let attNow, defNow;
    // 6. 回復・崩壊・占領
    ({ att: attNow, def: defNow } = currentSides());
    [...attNow, ...defNow].forEach((u) => {
      const order = orderOf.get(u);
      const sig=(global.SolomonHistorical?.signalsFactor?.(base,u.owner)||1)*(['jungle','island'].includes(terrain.key)&&((global.SolomonHistorical?.supportManpower?.(base,u.owner,'medical')||0)>=500)?1.3:1);if (order === 'wait') u.orgPct = Math.min(100, (u.orgPct ?? 100) + 9 * scale * sig);
      else if (order === 'defense') u.orgPct = Math.min(100, (u.orgPct ?? 100) + (isReserveActive(u, order, currentTurn) ? 5 : 3) * scale * sig);
      else if (order === 'bombard') u.orgPct = Math.max(0, (u.orgPct ?? 100) - 1.5 * scale);
    });

    const attMen = menOf(attNow), defMen = menOf(defNow);
    const attOrg = orgOf(attNow), defOrg = orgOf(defNow);
    const frontPct = attMen + defMen > 0 ? Math.max(0, Math.min(100, Math.round(attMen / (attMen + defMen) * 100))) : 0;
    const phase = getBreakthroughPhase(breakthrough);
    base.groundBattle = attNow.length && defNow.length
      ? { active: true, attackerSide: attSide, defenderSide: defSide, attPct: frontPct, defPct: 100 - frontPct, attMen, defMen, breakthrough: Math.round(breakthrough), phase: phase.key, phaseLabel: phase.label, battleTerrain: terrain.key }
      : null;
    report.breakthroughAfter = Math.round(breakthrough);
    report.breakthroughDelta = Number(breakthroughDelta.toFixed(1));
    report.phase = phase.key;

    const defenderCollapsed = defMen <= 0 || breakthrough >= 100 || (breakthrough >= 75 && defOrg <= 35)
      || (defOrg <= 14 && attMen > defMen * 1.55) || (defOrg <= 24 && attMen > defMen * 3.5);
    if (defenderCollapsed && attNow.length) {
      if (occupationMenOf(attNow) >= 250) {
        if (defMen > 0 && showLog) logs.push(breakthrough >= 100
          ? `【防衛線崩壊】${base.short}の${ownerLabel(defSide)}防衛線は突破され、守備隊は後退・壊走・投降した。`
          : `・${base.short}の${ownerLabel(defSide)}守備隊は組織的抵抗力を喪失し壊走・投降した。`);
        logistics?.captureBase?.(base, attSide, battleState, logs);
        report.captured = base.owner === attSide;
      } else {
        breakthrough = Math.min(breakthrough, 85);
        report.breakthroughAfter = Math.round(breakthrough);
        base.groundBattle = { active: true, attackerSide: attSide, defenderSide: defSide, attPct: 100, defPct: 0, attMen, defMen, awaitingOccupation: true, breakthrough: Math.round(breakthrough), phase: getBreakthroughPhase(breakthrough).key, phaseLabel: getBreakthroughPhase(breakthrough).label, battleTerrain: terrain.key };
        if (showLog) logs.push(`【占領部隊不足】${base.short}の守備隊は壊滅・崩壊したが、砲撃部隊だけでは占領できない。歩兵・機甲などの占領戦力が必要。`);
      }
    } else if (attNow.length && !attackerReserveCommitted && ((attOrg <= 12 && defMen > attMen * 1.8) || (attOrg <= 22 && defMen > attMen * 3.5))) {
      const route = (base.landRoutes || []).filter((lr)=>(lr.openedYear||0)<=(battleState?.eraYear||1935)&&(global.SolomonHistorical?.railwayCondition?.(battleState,lr.railwayId)??100)>0).map((lr) => ({ lr, dst: baseList.find((x) => x.id === lr.to && isAllied(x.owner, attSide)) })).find((x) => x.dst);
      const encircled = defNow.some((u) => orderOf.get(u) === 'encircle');
      if (route && !encircled) {
        attNow.forEach((u) => { u.marching = { toBaseId: route.dst.id, toBaseName: route.dst.short, progressNm: 0, totalNm: route.lr.nm || 15, terrain: route.lr.terrain || 'coastal_track' }; });
        base.groundBattle = null;
        if (showLog) logs.push(`【攻勢頓挫・後退】${ownerLabel(attSide)}部隊は組織率低下により${route.dst.short}へ後退した。`);
      } else {
        base.groundUnits = (base.groundUnits || []).filter((u) => !attNow.includes(u));
        base.groundBattle = null;
        if (showLog) logs.push(encircled
          ? `【包囲殲滅】${base.short}の${ownerLabel(attSide)}部隊は退路を遮断され投降・壊滅した。`
          : `【攻勢頓挫】${base.short}の${ownerLabel(attSide)}部隊は撃退された。`);
      }
    }

    base.lastOperationReport = {
      turn: battleState?.currentTurn || null,
      logs: logs.slice(-12),
      attMen: menOf(currentSides().att), defMen: menOf(currentSides().def),
      fortLevel: base.fortLevel || 0, fortIntegrity: base.fortIntegrity == null ? 100 : Math.round(base.fortIntegrity),
      minefields: base.minefields || 0,
      battleTerrain: terrain.key, breakthrough: Math.round(breakthrough), phaseLabel: getBreakthroughPhase(breakthrough).label
    };
    return { logs, combatMarkers, report };
  }

  function resolveBaseGroundBattle(base, battleState = null, playerSide = 'JP', timeSpanHours = 72, options = {}) {
    const logistics = global.SolomonLogistics;
    const ownerLabel = logistics?.ownerLabel || ((s) => s);
    const getAlliance = logistics?.getAllianceKey || ((s) => (['JP', 'IT', 'DE', 'MAN', 'TH'].includes(s) ? 'AXIS' : 'ALLIES'));
    const isAllied = logistics?.isAlliedFaction || ((a, b) => a === b || getAlliance(a) === getAlliance(b));
    const logs = [], combatMarkers = [];
    const terrain = getBattleTerrain(base);
    const currentTurn = battleState?.currentTurn || 1;
    let breakthrough = Number.isFinite(base?.groundBattle?.breakthrough) ? Math.max(0, Math.min(100, base.groundBattle.breakthrough)) : 0;
    const report = { baseId: base?.id || null, baseName: base?.name || '', captured: false, bombardment: [], counterBattery: [], counterattack: [], reserve: [], direct: null, terrain: terrain.key, breakthroughBefore: breakthrough, breakthroughAfter: breakthrough, breakthroughDelta: 0 };
    if (!base || !Array.isArray(base.groundUnits)) return { logs, combatMarkers, report };
    if (options.skipIfResolvedForTurn != null && (base.operationResolvedTurn || 0) >= options.skipIfResolvedForTurn) {
      return { logs, combatMarkers, report, skipped: true };
    }

    if (!(timeSpanHours > 0)) return { logs, combatMarkers, report };
    const scale = Math.max(0.02, Math.min(1, timeSpanHours / 72));
    const activeUnits = () => (base.groundUnits || []).filter((u) => !u.marching && (u.manpower || 0) > 0);
    (base.groundUnits || []).forEach((u) => {
      if (!Number.isFinite(u.manpower) || u.manpower < 0) u.manpower = 0;
      if (!Number.isFinite(u.orgPct)) u.orgPct = 100;
      u.orgPct = Math.max(0, Math.min(100, u.orgPct));
    });
    let units = activeUnits();
    if (!units.length) { base.groundBattle = null; return { logs, combatMarkers, report }; }

    if (base.owner === 'NEUTRAL') {
      const winnerSide = units[0].owner;
      const occupiers = units.filter((u) => isAllied(u.owner, winnerSide));
      const others = units.filter((u) => !isAllied(u.owner, winnerSide));
      if (others.length) {
        // 敵対部隊同居中は先頭陣営が即占領しない。交戦中なら双方に損害を与え contested とする
        const otherSide = others[0].owner;
        const atWar = logistics?.areFactionsAtWar?.(winnerSide, otherSide, battleState?.eraYear || 1935, battleState?.eraMonth || 1);
        if (atWar) {
          const lossRate = 0.03 * scale;
          [[occupiers, others], [others, occupiers]].forEach(([mine, enemy]) => {
            const enemyMen = enemy.reduce((a, u) => a + Math.max(0, u.manpower || 0), 0);
            const myMen = mine.reduce((a, u) => a + Math.max(0, u.manpower || 0), 0);
            const lost = Math.min(myMen, Math.round(enemyMen * lossRate));
            mine.forEach((u) => {
              const share = myMen > 0 ? Math.round(lost * Math.max(0, u.manpower || 0) / myMen) : 0;
              u.manpower = Math.max(0, (u.manpower || 0) - share);
              u.orgPct = Math.max(10, (u.orgPct ?? 100) - 4 * scale);
            });
          });
          base.groundUnits = (base.groundUnits || []).filter((u) => u.marching || (u.manpower || 0) > 0);
        }
        const attMen = occupiers.reduce((a, u) => a + Math.max(0, u.manpower || 0), 0);
        const defMen = others.reduce((a, u) => a + Math.max(0, u.manpower || 0), 0);
        const frontPct = attMen + defMen > 0 ? Math.round(attMen / (attMen + defMen) * 100) : 50;
        base.groundBattle = { active: true, contested: true, attackerSide: winnerSide, defenderSide: otherSide, attPct: frontPct, defPct: 100 - frontPct, attMen, defMen, breakthrough: Math.round(breakthrough), phase: 'stalemate', phaseLabel: '中立拠点で対峙', battleTerrain: terrain.key };
        if (isAllied(winnerSide, playerSide) || isAllied(otherSide, playerSide)) logs.push(`【中立拠点対峙】${base.short}では敵対部隊が同居しているため占領できず、${atWar ? '交戦が続いています' : '対峙状態です'}。`);
        return { logs, combatMarkers, report };
      }
      const occupationMen = occupiers.reduce((a, u) => a + (getUnitBranchProfile(u).isScreenBranch && ['attack', 'defense', 'encircle'].includes(getEffectiveOperationOrder(u, false, playerSide)) ? Math.max(0, u.manpower || 0) : 0), 0);
      if (occupationMen >= 250) {
        logistics?.captureBase?.(base, winnerSide, battleState, logs);
        report.captured = base.owner === winnerSide;
      } else {
        base.groundBattle = { active: true, attackerSide: winnerSide, defenderSide: 'NEUTRAL', attPct: 100, defPct: 0, attMen: units.reduce((a, u) => a + Math.max(0, u.manpower || 0), 0), defMen: 0, awaitingOccupation: true, breakthrough: Math.round(breakthrough), phase: getBreakthroughPhase(breakthrough).key, phaseLabel: getBreakthroughPhase(breakthrough).label, battleTerrain: terrain.key };
        if (isAllied(winnerSide, playerSide)) logs.push(`【占領部隊不足】${base.short}は無人だが、砲兵・後方部隊だけでは占領できない。歩兵・機甲などの占領戦力が必要。`);
      }
      return { logs, combatMarkers, report };
    }

    // 攻守は外交ペア基準: 守備=拠点所有者と同盟、攻撃=所有者と敵対・交戦（中立第三者は不参加）。
    // ただし占領は交戦中のみ（captureBase側でゲート。ノモンハン限定紛争では戦闘のみで占領不可）
    const isEnemy = logistics?.isEnemyFaction || ((a, b) => a !== b && getAlliance(a) !== getAlliance(b));
    const defUnitsAll = units.filter((u) => isAllied(u.owner, base.owner));
    const attUnitsAll = units.filter((u) => isEnemy(u.owner, base.owner));
    const attSide = attUnitsAll[0]?.owner || null;
    const defSide = base.owner;
    if (base.groundBattle?.attackerSide && attSide && !isAllied(base.groundBattle.attackerSide, attSide)) {
      breakthrough = 0;
      report.breakthroughBefore = 0;
      report.breakthroughAfter = 0;
    }
    const showLog = attSide ? (isAllied(attSide, playerSide) || isAllied(defSide, playerSide) || (logistics?.isBaseKnownTo ? logistics.isBaseKnownTo(base, playerSide) : true)) : isAllied(defSide, playerSide);

    const orderOf = new Map();
    attUnitsAll.forEach((u) => orderOf.set(u, getEffectiveOperationOrder(u, false, playerSide)));
    defUnitsAll.forEach((u) => orderOf.set(u, getEffectiveOperationOrder(u, true, playerSide)));
    const menOf = (list) => list.reduce((a, u) => a + Math.max(0, u.manpower || 0), 0);
    const orgOf = (list) => { const men = menOf(list); return men > 0 ? list.reduce((a, u) => a + (u.orgPct ?? 100) * Math.max(0, u.manpower || 0), 0) / men : 0; };
    const profileOf = (u) => getUnitBranchProfile(u);
    const aiCtx = { base, breakthrough, currentTurn, orderOf, playerSide };
    prepareAiOperationOrders(aiCtx, attUnitsAll, false);
    prepareAiOperationOrders(aiCtx, defUnitsAll, true);
    const artilleryPowerOf = (list) => list.reduce((a, u) => a + profileOf(u).artilleryPower * ((u.orgPct ?? 100) / 100), 0);
    const screenMenOf = (list) => list.reduce((a, u) => {
      const order = orderOf.get(u), profile = profileOf(u);
      if (!profile.isScreenBranch) return a;
      if (['attack', 'defense', 'encircle'].includes(order)) return a + (u.manpower || 0) * (isReserveActive(u, order, currentTurn) ? 0.75 : 1);
      if (order === 'wait') return a + (u.manpower || 0) * 0.5;
      if (order === 'bombard') return a + (u.manpower || 0) * 0.25;
      return a;
    }, 0);
    const occupationMenOf = (list) => list.reduce((a, u) => {
      const order = orderOf.get(u);
      return a + (profileOf(u).isScreenBranch && ['attack', 'defense', 'encircle'].includes(order) ? (u.manpower || 0) : 0);
    }, 0);

    const damageUnits = createDamageUnits({ base, battleState, currentTurn, orderOf, scale });

    // 敵不在の敵拠点は、占領戦力がある場合だけ占領する。砲兵だけでは占領できない。
    if (attUnitsAll.length && !defUnitsAll.length) {
      if (occupationMenOf(attUnitsAll) >= 250) {
        logistics?.captureBase?.(base, attSide, battleState, logs);
        report.captured = base.owner === attSide;
      } else {
        base.groundBattle = { active: true, attackerSide: attSide, defenderSide: defSide, attPct: 100, defPct: 0, attMen: menOf(attUnitsAll), defMen: 0, awaitingOccupation: true, breakthrough: Math.round(breakthrough), phase: getBreakthroughPhase(breakthrough).key, phaseLabel: getBreakthroughPhase(breakthrough).label, battleTerrain: terrain.key };
        if (showLog) logs.push(`【占領部隊不足】${base.short}の守備隊はいないが、砲兵・後方部隊だけでは占領できない。歩兵・機甲などの占領戦力が必要。`);
      }
      return { logs, combatMarkers, report };
    }
    if (!attUnitsAll.length) { base.groundBattle = null; return { logs, combatMarkers, report }; }

    if (showLog) {
      const orderSummary = (list) => list.map((u) => `${u.name}:${OPERATION_ORDERS[orderOf.get(u)].label}`).join('・');
      logs.push(`【作戦命令・${base.short}】${ownerLabel(attSide)}側 ${orderSummary(attUnitsAll)} ／ ${ownerLabel(defSide)}側 ${orderSummary(defUnitsAll)}`);
      combatMarkers.push({ lat: base.lat, lon: base.lon, label: `陸戦:${base.short}`, kind: 'ground' });
    }

    const ctx = { base, battleState, playerSide, logistics, ownerLabel, isAllied, isEnemy, logs, combatMarkers,
      terrain, currentTurn, report, scale, activeUnits, attUnitsAll, defUnitsAll, attSide, defSide, showLog,
      orderOf, menOf, orgOf, profileOf, artilleryPowerOf, screenMenOf, occupationMenOf, damageUnits };
    const st1 = battlePhaseRetreatAndBombard(ctx);
    const st2 = battlePhaseDirectAndBreakthrough(ctx, { ...st1, breakthrough });
    const st3 = battlePhaseReserve(ctx, { ...st1, ...st2 });
    breakthrough = st3.breakthrough;
    return battlePhaseRecoveryAndCapture(ctx, { ...st1, ...st2, ...st3, breakthrough });
  }

  function processHourlyGroundOperations(battleState, info = null) {
    const logistics = global.SolomonLogistics;
    const isAllied = logistics?.isAlliedFaction || ((a, b) => a === b);
    const logs = [], combatMarkers = [];
    if (!battleState) return { logs, combatMarkers };
    const playerSide = battleState.playerSide || 'JP', baseList = battleState.bases || logistics?.bases || [];

    baseList.forEach((b) => {
      if (!Array.isArray(b.groundUnits)) return;
      const arrivingUnits = new Set();
      b.groundUnits.forEach((u) => {
        if (!u.marching) return;
        const terrain = LAND_TERRAIN_TYPES[u.marching.terrain] || LAND_TERRAIN_TYPES.coastal_track;
        const hasHeavy = Object.entries(u.equipment || {}).some(([wk, cnt]) => cnt > 0 && GROUND_WEAPON_TYPES[wk]?.needsEmplacement);
        if (hasHeavy && terrain.heavySpeedMul <= 0 && !u.marching.heavyWarned) {
          u.marching.heavyWarned = true;
          if (isAllied(u.owner, playerSide)) logs.push(`・${u.name}の重要塞砲は${terrain.label}を牽引できず、分解搬送で最低限の速度で前進しています。`);
        }
        u.marching.progressNm = Number(((u.marching.progressNm || 0) + marchSpeedPerHour(u, terrain)).toFixed(2));
        if (terrain.armorAttrition > 0 && u.equipment) {
          // 車両損耗は保有数に比例させる（従来は保有数によらず最大1両）。
          // 期待値=保有数×損耗率/10（毎時判定のため）、整数部＋端数確率で決め保有キーへ比例配分する。
          const vehicleKeys = Object.keys(u.equipment).filter((wk) => (u.equipment[wk] || 0) > 0 && ['armor', 'heavyMachinery'].includes(GROUND_WEAPON_TYPES[wk]?.category));
          const totalVehicles = vehicleKeys.reduce((a, wk) => a + u.equipment[wk], 0);
          if (totalVehicles > 0) {
            const expected = totalVehicles * terrain.armorAttrition / 10;
            let losses = Math.floor(expected) + (rngRandom() < (expected - Math.floor(expected)) ? 1 : 0);
            losses = Math.min(totalVehicles, losses);
            if (losses > 0) {
              let left = losses;
              const detail = [];
              vehicleKeys.forEach((wk, idx) => {
                if (left <= 0) return;
                const share = idx === vehicleKeys.length - 1 ? left
                  : Math.min(u.equipment[wk], Math.round(losses * u.equipment[wk] / totalVehicles));
                const take = Math.min(u.equipment[wk], share, left);
                if (take > 0) { u.equipment[wk] -= take; left -= take; detail.push(`${GROUND_WEAPON_TYPES[wk].name}${take}両`); }
              });
              if (detail.length && isAllied(u.owner, playerSide)) logs.push(`・悪路行軍により${u.name}の${detail.join('・')}が故障・落伍しました。`);
            }
          }
        }
        if (u.marching.progressNm >= (u.marching.totalNm || 15)) arrivingUnits.add(u);
      });

      if (arrivingUnits.size) {
        b.groundUnits = b.groundUnits.filter((u) => {
          if (!arrivingUnits.has(u)) return true;
          const dst = baseList.find((x) => x.id === u.marching.toBaseId);
          u.marching = null;
          if (!dst) return true;
          (dst.groundUnits = dst.groundUnits || []).push(u);
          if (isAllied(u.owner, playerSide) || isAllied(dst.owner, playerSide)) logs.push(`【陸路到着】${u.name}（${u.manpower}名）が${dst.name}へ到達しました！`);
          if (dst.owner === 'NEUTRAL') {
            const hostileHere = (dst.groundUnits || []).some((x) => !x.marching && (x.manpower || 0) > 0 && !isAllied(x.owner, u.owner));
            // 中立拠点の占領には歩兵・機甲の占領戦力250名以上が必要（上陸占領と同条件）
            const occupationMen = (dst.groundUnits || [])
              .filter((x) => !x.marching && (x.owner === u.owner || isAllied(x.owner, u.owner)))
              .reduce((a, x) => a + (getUnitBranchProfile(x).isScreenBranch && ['attack', 'defense', 'encircle'].includes(getEffectiveOperationOrder(x, false, playerSide)) ? Math.max(0, x.manpower || 0) : 0), 0);
            if (hostileHere) {
              dst.groundBattle = { active: true, contested: true, attackerSide: u.owner, defenderSide: (dst.groundUnits || []).find((x) => !isAllied(x.owner, u.owner))?.owner || 'NEUTRAL', attPct: 50, defPct: 50, breakthrough: 0, phase: 'stalemate', phaseLabel: '中立拠点で対峙', battleTerrain: getBattleTerrain(dst).key };
              if (isAllied(u.owner, playerSide)) logs.push(`【中立拠点対峙】${dst.short}には敵対部隊がいるため占領できません。`);
            }
            else if (occupationMen >= 250) logistics?.captureBase?.(dst, u.owner, battleState, logs);
            else {
              dst.groundBattle = { active: true, attackerSide: u.owner, defenderSide: 'NEUTRAL', attPct: 100, defPct: 0, awaitingOccupation: true, breakthrough: 0, phase: 'stalemate', phaseLabel: '占領部隊不足', battleTerrain: getBattleTerrain(dst).key };
              if (isAllied(u.owner, playerSide)) logs.push(`【占領部隊不足】${dst.short}へ到達したが占領戦力（歩兵・機甲）が250名未満のため、拠点占領は完了していません。`);
            }
          }
          else if (!isAllied(dst.owner, u.owner)) {
            dst.knownBy = { ...(dst.knownBy || {}), [u.owner]: true };
            const prevBattle = dst.groundBattle;
            const sameAttacker = prevBattle?.attackerSide && isAllied(prevBattle.attackerSide, u.owner);
            dst.groundBattle = { active: true, attackerSide: u.owner, defenderSide: dst.owner, attPct: prevBattle?.attPct ?? 50, defPct: prevBattle?.defPct ?? 50, breakthrough: sameAttacker ? (prevBattle.breakthrough || 0) : 0, phase: sameAttacker ? prevBattle.phase : 'stalemate', phaseLabel: sameAttacker ? prevBattle.phaseLabel : '膠着', battleTerrain: getBattleTerrain(dst).key };
            if (isAllied(u.owner, playerSide) || isAllied(dst.owner, playerSide)) logs.push(`【拠点突入】${u.name}が${dst.short}の敵防衛線へ接触し地上戦が勃発！`);
            if (u.owner === playerSide && battleState) { (battleState.pendingGroundAlerts = battleState.pendingGroundAlerts || []).push({ baseId: dst.id, baseName: dst.name, unitName: u.name }); }
          }
          return false;
        });
      }
    });

    // 戦略ターンでは行軍だけを72回進め、戦闘はターン末に1回解決する。
    // ショートシナリオ（infoあり）では3時間ごとに作戦命令を解決する。
    if (info?.turn && info.turn % 3 === 0) {
      baseList.forEach((b) => {
        const res = resolveBaseGroundBattle(b, battleState, playerSide, 3);
        logs.push(...res.logs);
        combatMarkers.push(...res.combatMarkers);
      });
    }
    return { logs, combatMarkers };
  }

  // 兵科ごとに分割: 歩兵/砲兵/機甲/対空/後方
  // 装備数だけでは小銃歩兵が消えてしまうため、兵科ごとの標準編成比率を基礎に配分する。
  function splitUnitByBranch(base, unitId) {
    const idx = (base.groundUnits || []).findIndex((u) => u.id === unitId);
    if (idx < 0) return { ok: false, reason: '部隊が見つかりません' };
    const u = base.groundUnits[idx];
    const groups = {};
    Object.entries(u.equipment || {}).forEach(([k, c]) => {
      if (c <= 0) return;
      const cat = GROUND_WEAPON_TYPES[k]?.category || 'infantryWeapon';
      (groups[cat] = groups[cat] || {})[k] = c;
    });
    // 歩兵師団・軍級部隊は、重機関銃などの装備がなくても小銃歩兵が主力。
    if ((u.category === 'infantry' || !u.category) && !groups.infantryWeapon) groups.infantryWeapon = {};
    const cats = Object.keys(groups);
    if (cats.length < 2) return { ok: false, reason: '分割できる兵科が1つしかありません' };

    if (u.marching) return { ok: false, reason: '行軍中の部隊は分割できません' };
    const branchPrior = {
      infantryWeapon: 0.62, artillery: 0.17, coastalArtillery: 0.08, armor: 0.09,
      antiAir: 0.05, logistics: 0.07, heavyMachinery: 0.04, landingCraft: 0.03
    };
    const scores = cats.map((cat) => {
      const eqCount = Object.values(groups[cat]).reduce((a, c) => a + c, 0);
      const equipmentFactor = 0.65 + 0.35 * Math.min(2, eqCount / 24);
      return (branchPrior[cat] || 0.05) * equipmentFactor;
    });
    const scoreTotal = scores.reduce((a, v) => a + v, 0) || 1;
    const totalMen = Math.max(0, Math.round(u.manpower || 0));
    const totalEst = Math.max(0, Math.round(u.establishment || totalMen));
    // 最大剰余法で比例配分し、合計が元兵力・定員と一致させる（最低保証による増殖なし）
    const allocate = (total) => {
      const raw = scores.map((sc) => total * sc / scoreTotal);
      const out = raw.map((v) => Math.floor(v));
      let rest = total - out.reduce((a, v) => a + v, 0);
      raw.map((v, i) => ({ i, frac: v - Math.floor(v) })).sort((a, b) => b.frac - a.frac)
        .forEach(({ i }) => { if (rest > 0) { out[i] += 1; rest -= 1; } });
      return out;
    };
    const menAlloc = allocate(totalMen);
    const estAlloc = allocate(totalEst);
    const baseEstAlloc = allocate(Math.max(0, Math.round(u.garrisonBaseEst || 0)));
    const skilledAlloc = allocate(Math.max(0, Math.round(u.skilledInvested || 0)));
    const abstractGroups = {};
    Object.entries(u.abstractEquipment || {}).forEach(([k, c]) => {
      if (c <= 0) return;
      const cat = GROUND_WEAPON_TYPES[k]?.category || 'infantryWeapon';
      (abstractGroups[cat] = abstractGroups[cat] || {})[k] = c;
    });
    const existingIds = new Set((base.groundUnits || []).map((x) => x.id));
    const newUnits = [];
    const orphanEquipment = {}, orphanAbstract = {};
    cats.forEach((cat, i) => {
      if (menAlloc[i] <= 0) {
        Object.assign(orphanEquipment, groups[cat]);
        Object.assign(orphanAbstract, abstractGroups[cat] || {});
        return;
      }
      let id = `${u.id}_${cat}`;
      let seq = 2;
      while (existingIds.has(id)) id = `${u.id}_${cat}_${seq++}`;
      existingIds.add(id);
      const nu = {
        ...u,
        id,
        name: `${u.name} ${BRANCH_LABELS[cat] || cat}隊`,
        category: cat === 'infantryWeapon' ? 'infantry' : cat,
        manpower: menAlloc[i],
        establishment: Math.max(menAlloc[i], estAlloc[i]),
        garrisonBaseEst: u.garrisonBaseEst !== undefined ? baseEstAlloc[i] : undefined,
        skilledInvested: u.skilledInvested !== undefined ? skilledAlloc[i] : undefined,
        equipment: groups[cat],
        abstractEquipment: abstractGroups[cat] || {},
        marching: null
      };
      nu.operationOrder = getDefaultOperationOrder(nu, base.owner === u.owner);
      nu.operationOrderSource = 'auto';
      nu.reserve = !!(u.reserve && nu.operationOrder === 'defense' && getUnitBranchProfile(nu).isScreenBranch);
      newUnits.push(nu);
    });
    if (!newUnits.length) return { ok: false, reason: '兵力が不足し分割できません' };
    if (Object.keys(orphanEquipment).length) {
      const largest = newUnits.reduce((a, b) => b.manpower > a.manpower ? b : a, newUnits[0]);
      Object.entries(orphanEquipment).forEach(([k, c]) => { largest.equipment[k] = (largest.equipment[k] || 0) + c; });
      Object.entries(orphanAbstract).forEach(([k, c]) => {
        largest.abstractEquipment[k] = Math.min(largest.equipment[k] || 0, (largest.abstractEquipment[k] || 0) + c);
      });
    }
    base.groundUnits.splice(idx, 1, ...newUnits);
    return { ok: true, names: newUnits.map((x) => x.name) };
  }
  global.SolomonGround = { splitUnitByBranch, OPERATION_ORDERS, getBattleTerrain, getBreakthroughPhase, setReserve, getUnitBranchProfile, getDefaultOperationOrder, getEffectiveOperationOrder, setOperationOrder, getEffectiveFortLevel,
    LAND_TERRAIN_TYPES,
    GROUND_WEAPON_TYPES,
    cloneGroundUnits,
    startLandMarch,
    transferLandSupply,
    resolveBaseGroundBattle,
    processHourlyGroundOperations
  };
})(window);