(function(global) {
  const rngRandom = global.SolomonRng.randomOrFallback;
  // 陸軍工廠生産・備蓄在庫解体スペック定義ヘルパー: [minYear, lotSize, buildDays, [fuel, ammo, cement], [scrapFuel, scrapAmmo, scrapCement], reqTech?, dev?]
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
    ['bulldozer', '大型ブルドーザー', 'heavyMachinery', 4, { owner: 'BOTH', buildPower: 18, speedMul: 0.70, note: '飛行場や陣地を切り開く装甲付きもあった大型土木車両', build: mkGroundBuild(1935, 4, 18, [85, 40, 120], [25, 15, 45]) }],
    ['grader', 'ロードグレーダー・転圧機', 'heavyMachinery', 4, { owner: 'BOTH', buildPower: 14, speedMul: 0.70, note: '滑走路の整地・転圧を担う土木機械', build: mkGroundBuild(1935, 4, 18, [80, 35, 115], [25, 10, 40]) }],
    ['daihatsu_lc', '大発動艇（大発）', 'landingCraft', 3, { owner: 'JP', speedMul: 0.80, note: '日本軍の主力上陸用舟艇・泊地揚陸と強襲上陸を支援', build: mkGroundBuild(1937, 6, 21, [100, 60, 145], [35, 20, 55], 'jp_arm_landing_1937') }],
    ['lvt_amtrac', 'LVT水陸両用車', 'landingCraft', 3, { owner: 'US', softAttack: 4, armor: 2, speedMul: 0.80, note: '米海兵隊の水陸両用装軌車・珊瑚礁を越えて上陸可能' , build: mkGroundBuild(1941, 6, 21, [105, 70, 150], [35, 25, 55], 'us_amphib_doctrine_dev') }],
    ['type92_hmg', '九二式重機関銃', 'infantryWeapon', 1, { owner: 'JP', softAttack: 6, defense: 8, speedMul: 1.0, note: '7.7mm空冷式・30発保弾板給弾の日本陸海軍陸戦隊の標準重機関銃・水際防御と拠点防衛の要', build: mkGroundBuild(1935, 12, 15, [45, 80, 70], [15, 25, 25]) }],
    ['type96_25mm', '九六式25mm連装機銃', 'antiAir', 1, { owner: 'JP', airAttack: 10, softAttack: 6, coastalAttack: 4, defense: 6, towWeight: 1, speedMul: 0.85, note: '海軍陸戦隊・基地防空の主力機関砲（上陸舟艇への水平射撃も可）', build: mkGroundBuild(1936, 10, 18, [60, 110, 95], [20, 35, 35], 'jp_25mm_aa_net') }],
    ['type91_10cm', '九一式十糎榴弾砲', 'artillery', 2, { owner: 'JP', softAttack: 13, hardAttack: 5, coastalAttack: 6, towWeight: 1, speedMul: 0.85, note: '1935年時点の日本陸軍師団砲兵の主力軽榴弾砲', build: mkGroundBuild(1935, 6, 18, [65, 110, 95], [20, 35, 35]) }],
    ['type96_15cm', '九六式十五糎榴弾砲', 'artillery', 3, { owner: 'JP', softAttack: 18, hardAttack: 8, coastalAttack: 10, towWeight: 2, speedMul: 0.85, note: '日本陸軍の主力重榴弾砲・地上陣地制圧に絶大な威力', build: mkGroundBuild(1937, 4, 24, [95, 150, 135], [30, 50, 50], 'jp_army_1937') }],
    ['jp_14cm_coastal', '三年式14cm単装沿岸砲', 'coastalArtillery', 3, { owner: 'JP', softAttack: 12, hardAttack: 12, coastalAttack: 18, towWeight: 2, speedMul: 0.85, note: '軽巡洋艦の主砲を転用した防備隊・警備隊の主力沿岸砲（20cm級より輸送・据付が容易）', build: mkGroundBuild(1938, 4, 24, [90, 145, 140], [30, 45, 50], 'jp_arm_landing_1937') }],
    ['jp_127mm_aa', '八九式12.7cm連装高角砲', 'antiAir', 3, { owner: 'JP', airAttack: 18, softAttack: 10, hardAttack: 10, coastalAttack: 14, towWeight: 2, speedMul: 0.85, note: '主要要塞・航空基地に配備される高射・対艦両用の重高角砲', build: mkGroundBuild(1940, 4, 27, [110, 175, 165], [35, 55, 60], 'jp_arm_aa_1940') }],
    ['jp_15cm_coastal', '四五式15cm加農砲（要塞砲）', 'coastalArtillery', 5, { owner: 'JP', needsEmplacement: true, softAttack: 15, hardAttack: 18, coastalAttack: 25, towWeight: 4, speedMul: 0.85, note: '1912年制式の固定式重沿岸砲。牽引式の八九式15cm加農砲とは別物', build: mkGroundBuild(1943, 2, 30, [120, 190, 210], [40, 60, 75], 'jp_arm_fortress_1943') }],
    ['jp_20cm_coastal', '四一式20cm単装沿岸砲', 'coastalArtillery', 7, { owner: 'JP', needsEmplacement: true, softAttack: 18, hardAttack: 26, coastalAttack: 34, towWeight: 6, speedMul: 0.85, note: '明治期の装甲巡洋艦から降ろした45口径四一式20cm砲を転用した最大級の要塞巨砲（大重量・要塞化必須）', build: mkGroundBuild(1943, 2, 36, [150, 230, 260], [50, 75, 95], 'jp_arm_fortress_1943') }],
    ['type88_75mm_aa', '八八式七糎野戦高射砲', 'antiAir', 2, { owner: 'JP', airAttack: 12, hardAttack: 7, coastalAttack: 5, towWeight: 1, speedMul: 0.85, note: '陸海軍共通の標準高射砲・移動と展開が比較的容易', build: mkGroundBuild(1935, 6, 21, [80, 130, 115], [25, 45, 40]) }],
    ['us_5in51_coastal', '5インチ51口径単装沿岸砲', 'coastalArtillery', 3, { owner: 'US', softAttack: 13, hardAttack: 14, coastalAttack: 20, towWeight: 2, speedMul: 0.85, note: '米海兵防御大隊の主力平射沿岸砲・高い発射速度で駆逐艦・輸送船を阻止' , build: mkGroundBuild(1935, 4, 24, [95, 150, 145], [30, 50, 50]) }],
    ['us_5in38_dp', '5インチ38口径単装両用砲', 'coastalArtillery', 4, { owner: 'US', airAttack: 18, softAttack: 12, hardAttack: 13, coastalAttack: 19, towWeight: 3, speedMul: 0.85, note: '対空・対艦の双方に極めて高い性能を発揮する米軍最優秀両用砲' , build: mkGroundBuild(1938, 4, 27, [115, 180, 170], [38, 60, 62], 'us_5in38_fcs') }],
    ['us_155mm_gpf', '155mmカノン砲 M1918(GPF)', 'coastalArtillery', 5, { owner: 'US', needsEmplacement: true, softAttack: 18, hardAttack: 18, coastalAttack: 24, towWeight: 4, speedMul: 0.85, note: '長射程・大威力の重カノン砲・大型艦の艦砲射撃にも対抗可能' , build: mkGroundBuild(1935, 2, 30, [125, 195, 215], [42, 65, 78]) }],
    ['us_90mm_aa', '90mm高射砲 M1', 'antiAir', 3, { owner: 'US', airAttack: 16, softAttack: 10, hardAttack: 14, coastalAttack: 10, towWeight: 2, speedMul: 0.85, note: 'B-17級の高高度爆撃機にも届く強力高射砲（対艦・対戦車水平射撃も可）' , build: mkGroundBuild(1940, 4, 24, [100, 160, 150], [33, 53, 55]) }],
    ['bofors_40mm', 'ボフォース40mm機関砲', 'antiAir', 2, { owner: 'US', airAttack: 16, softAttack: 7, coastalAttack: 5, defense: 6, towWeight: 1, speedMul: 0.85, note: '低空襲撃機に対して絶大な弾幕を張る高性能対空機関砲' , build: mkGroundBuild(1942, 8, 18, [75, 130, 110], [25, 43, 40], 'us_bofors_oerlikon') }],
    ['su_maxim_hmg', 'マキシム重機関銃', 'infantryWeapon', 1, { owner: 'SU', softAttack: 6, defense: 8, speedMul: 1.0, note: '7.62mm水冷式・ベルト給弾のソ連軍標準重機関銃（M1910）', build: mkGroundBuild(1935, 12, 15, [45, 80, 70], [15, 25, 25]) }],
    ['su_76mm_field', '76mm野砲 M1902/30', 'artillery', 2, { owner: 'SU', softAttack: 11, hardAttack: 5, coastalAttack: 6, towWeight: 1, speedMul: 0.85, note: '馬に引かれて師団の列を進む野砲は、歩兵の少し後ろから平らな弾道で敵陣を叩くのが仕事だった。', build: mkGroundBuild(1935, 8, 18, [58, 98, 84], [19, 32, 29]) }],
    ['su_122mm_howitzer', '122mm榴弾砲 M1910/30', 'artillery', 3, { owner: 'SU', softAttack: 16, hardAttack: 7, coastalAttack: 9, towWeight: 2, speedMul: 0.85, note: '歩兵の頭上を越えて飛ぶ重い砲弾は、見えない敵陣の奥を揺さぶる。ソ連軍の師団や軍団が頼る曲射火力だった。', build: mkGroundBuild(1935, 4, 22, [85, 135, 125], [28, 44, 42]) }],
    ['su_t26', 'T-26軽戦車', 'armor', 3, { owner: 'SU', softAttack: 11, hardAttack: 7, armor: 3, speedMul: 0.95, note: 'ソ連軍の主力軽戦車（45mm砲）', build: mkGroundBuild(1935, 6, 21, [98, 108, 134], [32, 36, 46]) }],
    ['su_bt5', 'BT-5快速戦車', 'armor', 3, { owner: 'SU', softAttack: 11, hardAttack: 7, armor: 2, speedMul: 1.05, note: 'クリスティー式快速戦車・機動戦重視', build: mkGroundBuild(1935, 6, 21, [100, 110, 136], [33, 37, 47]) }],
    // T-34系（2027-01-01）: BT-5/T-26の後継が未収録で1942〜43年と1946年以降に
    // ソ連機甲の新規生産が止まっていたため追加。性能は同世代中戦車の並びに置く
    // （76mm型はM3リーとM4の間、85mm型は76mmシャーマンと同格）。
    ['su_t34_76', 'T-34/76中戦車', 'armor', 5, { owner: 'SU', softAttack: 18, hardAttack: 20, airAttack: 0, coastalAttack: 0, armor: 13, speedMul: 0.98, note: '傾斜装甲と太い履帯で雪と泥を押し分けて進む、ソ連機甲部隊の主力中戦車', build: { ...mkGroundBuild(1941, 6, 24, [140, 155, 200], [45, 50, 65]), maxYear: 1944, successorKey: 'su_t34_85' } }],
    ['su_t34_85', 'T-34-85中戦車', 'armor', 5, { owner: 'SU', softAttack: 20, hardAttack: 27, airAttack: 0, coastalAttack: 0, armor: 15, speedMul: 0.98, note: '大きな砲塔に85mm砲を積んだ後期型。満洲へ進むソ連戦車部隊の先頭に立った', build: mkGroundBuild(1944, 6, 24, [150, 170, 215], [45, 55, 70]) }],
    // エムチャ（2026-12-26）: レンドリースのM4A2(76)。性能は76mmシャーマン原機同値20/28/14、
    // 国差は工期30日・コスト+10%・生涯上限240（極東配分の天井）・1944〜45年のみ。
    // procurement.ownerを書くと国内生産カタログから除外され入手不能になるため省略し、
    // 自軍工場発注＝供与到着の抽象化とする。reqTech/devは付けない（SU兵器ノードは生成されない）。
    ['su_m4a2_76_sherman', 'M4A2(76)シャーマン「エムチャ」（米供与）', 'armor', 5, { owner: 'SU', softAttack: 20, hardAttack: 28, airAttack: 0, coastalAttack: 0, armor: 14, speedMul: 0.95, note: 'レンドリースのディーゼル機関型76mm砲シャーマン。ソ連軍の愛称はエムチャ', procurement: { mode: 'aid', supplier: '米供与（レンドリース）', from: [1944, 1], weight: 1 }, build: { ...mkGroundBuild(1944, 6, 30, [165, 193, 237], [40, 45, 60]), maxYear: 1945 } }],
    ['su_37mm_aa', '37mm高射機関砲 M1939', 'antiAir', 2, { owner: 'SU', airAttack: 13, softAttack: 7, defense: 6, towWeight: 1, speedMul: 0.85, note: 'ボフォース系の流れを汲むソ連の標準軽高射砲。低空の独機を迎え撃ち、時には対戦車射撃にも使われた。', build: mkGroundBuild(1939, 8, 18, [70, 120, 105], [23, 40, 36]) }],
    ['cn_75mm_field', 'クルップ75mm野砲', 'artillery', 2, { owner: 'CN', softAttack: 11, hardAttack: 5, coastalAttack: 6, towWeight: 1, speedMul: 0.85, note: '中華民国国民革命軍の師団野砲（中央直轄砲兵が主体、地方師団は砲兵なしが普通）', procurement: { mode: 'import', supplier: 'ドイツ（クルップ）', from: [1935, 1], until: [1938, 6], weight: 2, totalCap: 220 }, build: mkGroundBuild(1935, 6, 18, [60, 100, 88], [20, 32, 30]) }],
    ['cn_20mm_aa', '20mm対空機関砲（ゾロターン／マドセン／ブレダ）', 'antiAir', 1, { owner: 'CN', airAttack: 8, softAttack: 5, defense: 5, towWeight: 1, speedMul: 0.85, note: '中華民国軍の主要都市・飛行場防空を担う20mm機関砲', procurement: { mode: 'import', supplier: 'スイス／デンマーク／イタリア', from: [1935, 1], until: [1938, 6], weight: 2, totalCap: 160 }, build: mkGroundBuild(1935, 8, 18, [55, 100, 85], [18, 33, 28]) }],
    ['type89_iro', '八九式中戦車（イ号）', 'armor', 3, { owner: 'JP', softAttack: 10, hardAttack: 6, armor: 4, speedMul: 0.95, note: '1935年時点の日本陸軍主力戦車・歩兵直協と陣地突破を担う', build: mkGroundBuild(1935, 6, 21, [95, 105, 130], [30, 35, 45]) }],
    ['type97_chiha', '九七式中戦車（チハ）', 'armor', 4, { owner: 'JP', softAttack: 14, hardAttack: 10, armor: 6, speedMul: 0.95, note: '日本軍の主力中戦車・歩兵支援と陣地突破に有効', build: mkGroundBuild(1937, 6, 24, [125, 140, 175], [40, 45, 65], 'jp_wpn_chiha', [27,1936,540,1,0,'jp_arm_inf_1936',{'desc':'九七式中戦車の設計・量産体制を確立（チハ系譜の起点）'}]) }],
    ['us_gmc_truck', 'GMC 1.5tトラック', 'logistics', 2, { owner: 'US', speedMul: 1.8, towCap: 2, note: '開戦前の米軍標準級1.5tトラック。後方輸送と砲牽引を担う', build: { ...mkGroundBuild(1935, 12, 15, [70, 40, 90], [20, 10, 30]), successorKey: 'cckw_truck' } }],
    ['su_zis5_truck', 'ZIS-5軍用トラック', 'logistics', 2, { owner: 'SU', speedMul: 1.8, towCap: 2, note: 'ソ連軍の標準3tトラック。後方輸送と砲牽引を担う', build: mkGroundBuild(1935, 12, 15, [70, 40, 90], [20, 10, 30]) }],
    ['fr_renault_truck', 'ルノー軍用トラック', 'logistics', 2, { owner: 'FR', speedMul: 1.8, towCap: 2, note: '仏印軍の輸送・牽引車両。保有数は限られた', build: mkGroundBuild(1935, 12, 15, [70, 40, 90], [20, 10, 30]) }],
    ['uk_morris_truck', 'モリス軍用トラック', 'logistics', 2, { owner: 'UK', speedMul: 1.8, towCap: 2, note: '英印軍の戦前型輸送・牽引車両。CMP普及前の主力', build: { ...mkGroundBuild(1935, 12, 15, [70, 40, 90], [20, 10, 30]), successorKey: 'uk_cmp_truck' } }],
    ['au_ford_truck', 'フォード軍用トラック（豪州）', 'logistics', 2, { owner: 'AU', speedMul: 1.8, towCap: 2, note: '豪州軍の戦前型輸送・牽引車両。CMP普及前の主力', build: { ...mkGroundBuild(1935, 12, 15, [70, 40, 90], [20, 10, 30]), successorKey: 'au_cmp_truck' } }],
    ['horse', '軍馬・輜重馬', 'logistics', 1, { owner: 'BOTH', owners: ['JP','US','UK','NL','AU','FR','DE','IT','CN','CCP','MAN','TH','SU'], speedMul: 1.25, towCap: 1, note: '燃料不要の後方輸送と砲牽引。悪路に強いが速度と積載はトラックに劣る', procurement: { mode: 'domestic', owner: 'CN', supplier: '国内徴発（軍馬）', from: [1935, 1] }, build: mkGroundBuild(1935, 20, 12, [30, 20, 40], [10, 5, 15]) }],
    ['type38_75mm', '三八式75mm野砲', 'artillery', 2, { owner: 'JP', softAttack: 10, hardAttack: 4, coastalAttack: 5, towWeight: 1, speedMul: 0.85, note: '日本陸軍の標準師団野砲。馬匹牽引が基本', build: mkGroundBuild(1935, 8, 18, [55, 95, 80], [18, 30, 28]) }],
    ['type94_37mm_at', '九四式37mm速射砲', 'artillery', 1, { owner: 'JP', softAttack: 5, hardAttack: 8, towWeight: 1, speedMul: 0.85, note: '歩兵が馬や人力で引いて回せる小さな砲で、戦車の出現に慌てた連隊の答えだった。軽戦車相手なら頼もしく、陣地の陰から静かに狙う姿が似合う。', build: mkGroundBuild(1936, 10, 15, [50, 85, 70], [15, 28, 22]) }],
    ['type89_150mm', '八九式15cm加農砲', 'artillery', 4, { owner: 'JP', softAttack: 16, hardAttack: 12, coastalAttack: 12, towWeight: 2, speedMul: 0.85, note: '重砲兵連隊の長射程加農砲。トラック牽引が望ましい', build: mkGroundBuild(1935, 3, 27, [105, 165, 150], [35, 55, 50]) }],
    ['jp_cavalry', '騎兵連隊装備', 'infantryWeapon', 1, { owner: 'JP', softAttack: 7, defense: 5, speedMul: 1.4, note: '軍刀・騎兵銃と軽・重機関銃を備え、機動偵察と追撃を担う騎兵', build: mkGroundBuild(1935, 6, 18, [45, 60, 60], [15, 20, 20]) }],
    ['cn_82mm_mortar', '二十式82mm迫撃砲', 'artillery', 1, { owner: 'CN', softAttack: 8, defense: 6, towWeight: 0, speedMul: 0.85, note: 'ブラント81mmのコピー・金陵兵工廠生産。中国歩兵の主力支援火器', procurement: { mode: 'domestic', supplier: '金陵兵工廠等', from: [1935, 1], weight: 3 }, build: mkGroundBuild(1935, 8, 18, [40, 75, 55], [13, 25, 18]) }],
    ['cn_150mm_howitzer', '150mm榴弾砲（ドイツ製sFH18）', 'artillery', 4, { owner: 'CN', softAttack: 17, hardAttack: 8, coastalAttack: 9, towWeight: 2, speedMul: 0.85, note: '1934年24門購入・中央軍直轄砲兵連隊の重榴弾砲（輸入総数48門級）', procurement: { mode: 'import', supplier: 'ドイツ', from: [1935, 1], until: [1938, 6], weight: 1, totalCap: 48 }, build: mkGroundBuild(1935, 2, 30, [115, 175, 165], [38, 58, 55]) }],
    ['cn_37mm_at', '37mm対戦車砲（PaK36）', 'artillery', 1, { owner: 'CN', softAttack: 4, hardAttack: 9, towWeight: 1, speedMul: 0.85, note: 'ドイツ製対戦車砲（中国供給は1936〜38年・約124門）', procurement: { mode: 'import', supplier: 'ドイツ', from: [1936, 1], until: [1938, 6], weight: 2, totalCap: 124 }, build: mkGroundBuild(1936, 6, 18, [55, 90, 75], [18, 30, 25]) }],
    ['cn_armored_car', '装甲車（Sd.Kfz.221/222）', 'armor', 2, { owner: 'CN', softAttack: 7, hardAttack: 5, armor: 2, speedMul: 0.95, note: '1936年約15両購入・中央軍の偵察装甲車', procurement: { mode: 'import', supplier: 'ドイツ', from: [1936, 1], until: [1937, 12], weight: 1, totalCap: 18 }, build: mkGroundBuild(1936, 4, 27, [95, 90, 125], [30, 30, 42]) }],
    ['cn_cavalry', '騎兵師装備', 'infantryWeapon', 1, { owner: 'CN', softAttack: 6, defense: 4, speedMul: 1.35, note: '華北・西北の騎兵部隊。小銃・機関銃・軽砲を備える', procurement: { mode: 'domestic', supplier: '国内編成', from: [1935, 1], weight: 1 }, build: mkGroundBuild(1935, 6, 18, [45, 60, 60], [15, 20, 20]) }],
    ['m4_sherman', 'M4中戦車（シャーマン）', 'armor', 5, { owner: 'US', softAttack: 20, hardAttack: 22, armor: 14, speedMul: 0.95, note: '厚い傾斜装甲と75mm砲を備える連合軍主力中戦車', build: mkGroundBuild(1942, 6, 24, [150, 165, 210], [50, 55, 75], 'us_wpn_sherman', [106,1941,540,6,0,'us_wpn_m3_lee',{'name':'M4シャーマン中戦車 開発','desc':'M4シャーマンの設計・量産体制を確立（シャーマン系譜の起点）'}]) }],
    ['type95_hago', '九五式軽戦車（ハ号）', 'armor', 2, { owner: 'JP', softAttack: 9, hardAttack: 5, airAttack: 0, coastalAttack: 0, armor: 3, speedMul: 0.95, note: '軽い車体で道を駆け、歩兵の横で顔を出す軽戦車は、偵察にも直協にも使われる身軽な相棒だった。', build: mkGroundBuild(1935, 6, 24, [95, 110, 135], [40, 45, 60]) }],
    ['type98_ke_ni', '九八式軽戦車（ケニ）', 'armor', 2, { owner: 'JP', softAttack: 10, hardAttack: 7, airAttack: 0, coastalAttack: 0, armor: 4, speedMul: 0.95, note: '37mm砲搭載軽戦車（量産は1942年から）', build: mkGroundBuild(1942, 6, 24, [135, 160, 195], [40, 45, 60], 'jp_wpn_type98', [26,1938,720,5,2,'jp_sci_base_eng']) }],
    ['type97_shinhoto', '九七式中戦車 新砲塔（チハ改）', 'armor', 4, { owner: 'JP', softAttack: 14, hardAttack: 14, airAttack: 0, coastalAttack: 0, armor: 6, speedMul: 0.95, note: '敵戦車と向き合うため、砲塔を新しくして出直したチハ。歩兵の陰から狙う一撃に、乗員たちは望みを託した。', build: mkGroundBuild(1942, 6, 24, [135, 160, 195], [40, 45, 60], 'jp_wpn_chiha_kai', [17,1941,150,7,1,'jp_wpn_chiha']) }],
    ['type1_chihe', '一式中戦車（チヘ）', 'armor', 4, { owner: 'JP', softAttack: 15, hardAttack: 15, airAttack: 0, coastalAttack: 0, armor: 8, speedMul: 0.95, note: 'チハ車体に47mm砲を載せた中戦車。配備は遅れ本土に留まった', build: mkGroundBuild(1943, 6, 24, [145, 170, 205], [40, 45, 60], 'jp_wpn_chihe', [18,1941,540,7,2,'jp_wpn_chiha_kai']) }],
    ['type3_chinu', '三式中戦車（チヌ）', 'armor', 5, { owner: 'JP', softAttack: 16, hardAttack: 20, airAttack: 0, coastalAttack: 0, armor: 9, speedMul: 0.95, note: '75mm砲を積んだチヌは本土決戦に備えて温存された。実戦の機会なく、戦争は終わった。', build: mkGroundBuild(1944, 6, 24, [150, 175, 215], [40, 45, 60], 'jp_wpn_chinu', [19,1943,360,7,3,'jp_wpn_chihe']) }],
    ['type4_chito', '四式中戦車（チト）', 'armor', 5, { owner: 'JP', softAttack: 17, hardAttack: 24, airAttack: 0, coastalAttack: 0, armor: 11, speedMul: 0.95, note: '溶接車体と長砲身で生まれ変わろうとした四式中戦車。試作の域を出ず、本土に残された。', build: mkGroundBuild(1945, 6, 24, [160, 185, 225], [40, 45, 60], 'jp_wpn_chito', [20,1944,540,7,4,'jp_wpn_chinu']) }],
    ['type1_honi', '一式砲戦車（ホニ）', 'armor', 4, { owner: 'JP', softAttack: 16, hardAttack: 12, airAttack: 0, coastalAttack: 6, armor: 5, speedMul: 0.95, note: '戦車の車体に野砲を載せ、歩兵の進撃に火力を添える自走砲。数は少なく、戦場で見かける機会は限られた。', build: mkGroundBuild(1942, 6, 24, [135, 160, 195], [40, 45, 60], 'jp_wpn_honi', [21,1941,360,7,5,'jp_wpn_chiha']) }],
    ['type3_honi', '三式砲戦車（ホニIII）', 'armor', 4, { owner: 'JP', softAttack: 15, hardAttack: 20, airAttack: 0, coastalAttack: 6, armor: 6, speedMul: 0.95, note: '対戦車砲を載せた砲戦車ホニIII。本土決戦に備えて造られ、実戦の機会はなかった。', build: mkGroundBuild(1944, 6, 24, [150, 175, 215], [40, 45, 60], 'jp_wpn_honi3', [22,1943,180,7,6,'jp_wpn_honi']) }],
    ['ka_mi', '特二式内火艇（カミ）', 'armor', 3, { owner: 'JP', softAttack: 10, hardAttack: 8, airAttack: 0, coastalAttack: 0, armor: 4, speedMul: 0.95, note: '浮舟をまとい波を切って進み、浜に上がればそれを外して戦う。海から来る戦車という発想を形にした一両だ。', build: mkGroundBuild(1942, 6, 24, [135, 160, 195], [40, 45, 60], 'jp_wpn_kami', [23,1941,540,7,7,'jp_arm_landing_1937']) }],
    ['ka_tsu', '特四式内火艇（カツ）', 'landingCraft', 4, { owner: 'JP', softAttack: 8, hardAttack: 6, airAttack: 0, coastalAttack: 0, armor: 3, speedMul: 0.80, note: '潜水艦で運んで上陸させる大型水陸両用車。補給を浜へ届けるため、終盤に生まれた。', build: mkGroundBuild(1944, 6, 24, [150, 175, 215], [40, 45, 60], 'jp_wpn_katsu', [24,1943,360,7,0,'jp_wpn_kami']) }],
    ['type1_47at', '一式機動47mm速射砲', 'artillery', 2, { owner: 'JP', softAttack: 8, hardAttack: 16, airAttack: 0, coastalAttack: 4, armor: 0, towWeight: 1, speedMul: 0.85, note: '待ち伏せて敵戦車の横腹を狙う、歩兵の切り札。牽引車で素早く陣地を変え、近づく履帯の音に耳を澄ました。', build: mkGroundBuild(1941, 6, 24, [130, 150, 185], [40, 45, 60], 'jp_wpn_47at', [13,1940,540,6,4,'jp_wpn_chiha']) }],
    ['type97_20at', '九七式20mm対戦車銃', 'infantryWeapon', 1, { owner: 'JP', softAttack: 7, hardAttack: 7, airAttack: 4, coastalAttack: 2, armor: 0, speedMul: 1.0, note: '「銃」と呼ぶには大きく、砲と呼ぶには小さい、担架のように担いで運ぶ対戦車火器。軽装甲車両を近距離で仕留めるための、苦肉の発明だった。', build: mkGroundBuild(1937, 6, 24, [100, 120, 145], [40, 45, 60], 'jp_wpn_20at', [11,1936,540,3,2,'jp_sci_base_eng']) }],
    ['type99_105', '九九式十糎山砲', 'artillery', 3, { owner: 'JP', softAttack: 13, hardAttack: 6, airAttack: 0, coastalAttack: 7, armor: 0, towWeight: 1, speedMul: 0.9, note: '山道を馬や人の背で運べるよう、分解できる工夫を凝らした山砲。険しい地形でも砲兵の火力を届けようとした。', build: mkGroundBuild(1940, 6, 24, [120, 145, 175], [40, 45, 60], 'jp_wpn_99_105', [16,1939,540,5,0,'jp_sci_base_eng']) }],
    ['type92_105', '九二式105mm加農砲', 'artillery', 3, { owner: 'JP', softAttack: 15, hardAttack: 12, airAttack: 0, coastalAttack: 12, armor: 0, towWeight: 2, speedMul: 0.85, note: '1932年制式の長射程加農（既存装備）', build: mkGroundBuild(1935, 4, 24, [105, 150, 145], [35, 50, 50]) }],
    ['type5_15cm_aa', '五式15cm高射砲', 'antiAir', 4, { owner: 'JP', softAttack: 12, hardAttack: 14, airAttack: 24, coastalAttack: 12, armor: 0, towWeight: 3, speedMul: 0.85, note: 'B-29を高くから撃つための重高射砲。数がそろわず、本土上空の防空は苦しかった。', build: mkGroundBuild(1945, 6, 24, [160, 185, 225], [40, 45, 60], 'jp_wpn_5_15aa', [14,1943,720,7,5,'jp_wpn_3_12aa']) }],
    ['type98_20mm_aa', '九八式20mm高射機関砲', 'antiAir', 1, { owner: 'JP', softAttack: 6, hardAttack: 4, airAttack: 9, coastalAttack: 3, armor: 0, towWeight: 1, speedMul: 0.85, note: '陸軍の低空防空を担った20mm高射機関砲。分解して運べる代わりに、重量は決して軽くはなかった。', build: mkGroundBuild(1938, 6, 24, [110, 125, 155], [40, 45, 60], 'jp_wpn_98_20aa', [15,1937,360,3,7,'jp_sci_base_eng']) }],
    ['type2_20mm_aa', '二式20mm高射機関砲', 'antiAir', 1, { owner: 'JP', softAttack: 7, hardAttack: 5, airAttack: 11, coastalAttack: 3, armor: 0, towWeight: 1, speedMul: 0.85, note: '低く飛び込む敵機へ、弾の幕を張るための機関砲。飛行場や陣地の片隅で、空を見上げる兵たちの頼りだった。', build: mkGroundBuild(1942, 6, 24, [135, 160, 195], [40, 45, 60], 'jp_wpn_2_20aa', [12,1941,360,7,3,'jp_wpn_98_20aa']) }],
    ['toku_daihatsu', '特大発動艇（特大発）', 'landingCraft', 4, { owner: 'JP', softAttack: 0, hardAttack: 0, airAttack: 0, coastalAttack: 0, armor: 0, speedMul: 0.80, note: '戦車を載せたまま浜へ乗り上げ、道板を倒して降ろせる大型舟艇。島々への揚陸を担う、頼もしい運び屋だ。', build: mkGroundBuild(1941, 6, 24, [130, 150, 185], [40, 45, 60], 'jp_wpn_toku_daihatsu', [25,1940,360,6,1,'jp_arm_landing_1937']) }],
    ['m3_stuart', 'M3軽戦車（スチュアート）', 'armor', 3, { owner: 'US', softAttack: 13, hardAttack: 11, airAttack: 0, coastalAttack: 0, armor: 7, speedMul: 0.95, note: '軽快に走り回って敵を探り、歩兵のそばで盾にもなる軽戦車。密林の細い道でも、機動力で存在感を示した。', build: mkGroundBuild(1941, 6, 24, [130, 150, 185], [40, 45, 60], 'us_wpn_m3_stuart', [102,1940,540,6,6,'us_sci_base_eng']) }],
    ['m5_stuart', 'M5軽戦車（スチュアート）', 'armor', 3, { owner: 'US', softAttack: 13, hardAttack: 12, airAttack: 0, coastalAttack: 0, armor: 8, speedMul: 0.95, note: '静かで扱いやすくなった軽戦車の改良型。敵戦車との正面勝負は避け、偵察と歩兵支援で素早く動き回った。', build: mkGroundBuild(1942, 6, 24, [135, 160, 195], [40, 45, 60], 'us_wpn_m5_stuart', [104,1941,180,7,0,'us_wpn_m3_stuart']) }],
    ['m24_chaffee', 'M24軽戦車（チャーフィー）', 'armor', 3, { owner: 'US', softAttack: 16, hardAttack: 16, airAttack: 0, coastalAttack: 0, armor: 8, speedMul: 0.95, note: '75mm砲を積みながら軽く仕上げたチャーフィー。偵察と機動戦で、終盤の前線を駆けた。', build: mkGroundBuild(1944, 6, 24, [150, 175, 215], [40, 45, 60], 'us_wpn_m24', [98,1943,540,7,2,'us_wpn_m5_stuart']) }],
    ['m3_lee', 'M3中戦車（リー）', 'armor', 5, { owner: 'US', softAttack: 18, hardAttack: 16, airAttack: 0, coastalAttack: 0, armor: 11, speedMul: 0.95, note: '車体と砲塔に砲を分けて載せた、背の高い中戦車。急ごしらえながら、歩兵や陣地を叩く火力は頼りにされた。', build: mkGroundBuild(1941, 6, 24, [130, 150, 185], [40, 45, 60], 'us_wpn_m3_lee', [101,1940,540,6,5,'us_sci_base_eng']) }],
    ['m4a3_76', 'M4A3(76)W シャーマン', 'armor', 5, { owner: 'US', softAttack: 20, hardAttack: 28, airAttack: 0, coastalAttack: 0, armor: 14, speedMul: 0.95, note: '長砲身でドイツ戦車に挑んだシャーマン。欧州の前線で、機甲部隊の打撃力を支えた。', build: mkGroundBuild(1944, 6, 24, [150, 175, 215], [40, 45, 60], 'us_wpn_m4a3_76', [103,1943,180,7,7,'us_wpn_sherman']) }],
    // M4A3(75)W（2027-01-01）: 米陸軍後期の主力75mm型。性能は無印M4と同値
    // （カタログ整合A案）。湿式弾薬庫と大型ハッチの改良は数値化せず、
    // 無印M4の後継として1944年から生産できる形で表す。開発ノードは新設せず
    // シャーマン系譜の解禁に乗せる（上限は設けない。量産型のため）。
    ['m4a3_75w', 'M4A3(75)Wシャーマン', 'armor', 5, { owner: 'US', softAttack: 20, hardAttack: 22, airAttack: 0, coastalAttack: 0, armor: 14, speedMul: 0.95, note: '湿式弾薬庫で火災に強くなった後期型シャーマン。75mm砲のまま歩兵直協の主力として戦い続けた', build: mkGroundBuild(1944, 6, 24, [150, 165, 210], [50, 55, 75], 'us_wpn_sherman') }],
    ['m4a3e2_jumbo', 'M4A3E2シャーマン（ジャンボ）', 'armor', 6, { owner: 'US', softAttack: 20, hardAttack: 22, airAttack: 0, coastalAttack: 0, armor: 20, speedMul: 0.90, note: '1944年生産254両の重装甲突撃戦車・重量増で機動性低下', build: { ...mkGroundBuild(1944, 6, 24, [175, 190, 245], [40, 45, 60], 'us_wpn_m4a3e2', [91,1944,120,7,3,'us_wpn_sherman',{'name':'M4A3E2ジャンボ 開発','desc':'重装甲突撃戦車M4A3E2の設計・限定生産体制を確立'}]), maxYear: 1944 } }],
    ['m26_pershing', 'M26重戦車（パーシング）', 'armor', 6, { owner: 'US', softAttack: 22, hardAttack: 34, airAttack: 0, coastalAttack: 0, armor: 18, speedMul: 0.95, note: '1945年2月に欧州へ到着した米軍の新型重戦車', build: mkGroundBuild(1945, 6, 24, [160, 185, 225], [40, 45, 60], 'us_m26_pershing') }],
    ['m10_wolverine', 'M10駆逐戦車（ウルヴァリン）', 'armor', 4, { owner: 'US', softAttack: 14, hardAttack: 26, airAttack: 0, coastalAttack: 0, armor: 9, speedMul: 0.95, note: 'シャーマン車体に開放式砲塔を載せた米軍駆逐戦車', build: mkGroundBuild(1942, 6, 24, [135, 160, 195], [40, 45, 60], 'us_wpn_m10', [96,1941,540,7,0,'us_wpn_m3_lee']) }],
    ['m18_hellcat', 'M18駆逐戦車（ヘルキャット）', 'armor', 3, { owner: 'US', softAttack: 13, hardAttack: 28, airAttack: 0, coastalAttack: 0, armor: 6, speedMul: 0.95, note: '速さで回り込んで撃つ駆逐戦車ヘルキャット。装甲の薄さを機動力で補って戦った。', build: mkGroundBuild(1944, 6, 24, [150, 175, 215], [40, 45, 60], 'us_wpn_m18', [97,1943,540,7,1,'us_wpn_m10']) }],
    ['m7_priest', 'M7自走榴弾砲（プリースト）', 'armor', 4, { owner: 'US', softAttack: 20, hardAttack: 9, airAttack: 0, coastalAttack: 8, armor: 7, speedMul: 0.95, note: '戦車の足回りに榴弾砲を載せ、部隊の進撃に付いて行ける自走砲。撃っては移動する砲兵の新しい形だ。', build: mkGroundBuild(1942, 6, 24, [135, 160, 195], [40, 45, 60], 'us_m4_sherman_tank') }],
    ['m8_greyhound', 'M8装甲車（グレイハウンド）', 'armor', 2, { owner: 'US', softAttack: 11, hardAttack: 9, airAttack: 0, coastalAttack: 0, armor: 4, speedMul: 0.95, note: '快速の6輪装甲車グレイハウンド。装甲は薄く地雷に弱い反面、静かで機動力が高く、先遣偵察や連絡に走り回った。', build: mkGroundBuild(1943, 6, 24, [145, 170, 205], [40, 45, 60], 'us_wpn_m8', [105,1942,540,7,1,'us_sci_base_eng']) }],
    ['m3_halftrack', 'M3ハーフトラック', 'logistics', 3, { owner: 'US', softAttack: 8, hardAttack: 4, airAttack: 4, coastalAttack: 0, armor: 3, speedMul: 1.6, towCap: 2, note: '前は車輪、後ろは履帯。歩兵を載せて戦車の後を追い、荒れた道でも部隊の足並みをそろえる装甲車だ。', build: mkGroundBuild(1941, 6, 24, [130, 150, 185], [40, 45, 60], 'us_wpn_m3_half', [100,1940,540,6,4,'us_sci_base_eng']) }],
    ['us_105_how', '105mm榴弾砲 M2', 'artillery', 3, { owner: 'US', softAttack: 18, hardAttack: 8, airAttack: 0, coastalAttack: 10, armor: 0, towWeight: 2, speedMul: 0.85, note: '師団の砲兵が頼りにする、扱いやすい榴弾砲。無線で呼び集めた集中射撃が、歩兵の進路を切り開いた。', build: mkGroundBuild(1940, 6, 24, [120, 145, 175], [40, 45, 60], 'us_wpn_105how', [92,1939,540,5,4,'us_sci_base_eng']) }],
    ['us_155_how', '155mm榴弾砲 M1', 'artillery', 4, { owner: 'US', softAttack: 22, hardAttack: 10, airAttack: 0, coastalAttack: 13, armor: 0, towWeight: 3, speedMul: 0.85, note: '重い弾を遠くまで正確に送り込む、師団や軍団の頼れる榴弾砲。堅い陣地を崩す場面で真価を発揮する。', build: mkGroundBuild(1942, 6, 24, [135, 160, 195], [40, 45, 60], 'us_wpn_155how', [93,1940,720,7,5,'us_wpn_105how']) }],
    ['us_57at', '57mm対戦車砲 M1', 'artillery', 2, { owner: 'US', softAttack: 8, hardAttack: 17, airAttack: 0, coastalAttack: 4, armor: 0, towWeight: 1, speedMul: 0.85, note: '英国の6ポンド砲を米国で生産した対戦車砲。重戦車には力不足でも、軽くて運びやすく歩兵部隊に行き渡った。', build: mkGroundBuild(1943, 6, 24, [145, 170, 205], [40, 45, 60], 'us_wpn_57at', [94,1942,360,7,6,'us_sci_base_eng']) }],
    ['us_76at', '76mm対戦車砲 M5', 'artillery', 2, { owner: 'US', softAttack: 9, hardAttack: 24, airAttack: 0, coastalAttack: 5, armor: 0, towWeight: 1, speedMul: 0.85, note: '軽くて速射の利く対戦車砲。歩兵と一緒に前へ出て、敵戦車を待ち伏せした。', build: mkGroundBuild(1944, 6, 24, [150, 175, 215], [40, 45, 60], 'us_wpn_76at', [95,1943,360,7,7,'us_wpn_57at']) }],
    ['us_quad50', '四連装12.7mm対空機関銃 M45', 'antiAir', 1, { owner: 'US', softAttack: 9, hardAttack: 5, airAttack: 12, coastalAttack: 4, armor: 0, towWeight: 1, speedMul: 0.85, note: '四挺の重機関銃を束ね、弾幕で低空の敵機を払う対空機関銃。地上目標への掃射でも恐れられた。', build: mkGroundBuild(1943, 6, 24, [145, 170, 205], [40, 45, 60], 'us_bofors_oerlikon') }],
    ['lcvp', 'LCVP上陸用舟艇（ヒギンズボート）', 'landingCraft', 2, { owner: 'US', softAttack: 0, hardAttack: 0, airAttack: 0, coastalAttack: 0, armor: 0, speedMul: 0.80, note: '浜に乗り上げ、前扉を倒せば兵士が一斉に駆け出せる上陸用舟艇。波打ち際の数分が作戦の成否を分けた。', build: mkGroundBuild(1942, 6, 24, [135, 160, 195], [40, 45, 60], 'us_amphib_doctrine_dev') }],
    ['lcm', 'LCM上陸用舟艇', 'landingCraft', 3, { owner: 'US', softAttack: 0, hardAttack: 0, airAttack: 0, coastalAttack: 0, armor: 0, speedMul: 0.80, note: '戦車やトラックを載せたまま浜へ運ぶ、車両専用の上陸用舟艇。重い装備を早く陸に上げるための働き者だ。', build: mkGroundBuild(1942, 6, 24, [135, 160, 195], [40, 45, 60], 'us_amphib_doctrine_dev') }],
    ['lvt4', 'LVT-4水陸両用車', 'landingCraft', 3, { owner: 'US', softAttack: 6, hardAttack: 4, airAttack: 0, coastalAttack: 0, armor: 3, speedMul: 0.80, note: '後部ランプを備え1944年から硫黄島・沖縄の上陸を支えた水陸両用車', build: mkGroundBuild(1943, 6, 24, [145, 170, 205], [40, 45, 60], 'us_lvta_lst_mass') }],
    ['type3_75at', '三式75mm対戦車砲（牽引型・if）', 'artillery', 3, { owner: 'JP', softAttack: 9, hardAttack: 24, airAttack: 0, coastalAttack: 6, armor: 0, towWeight: 2, speedMul: 0.85, note: 'ホニIII・チヌの75mm戦車砲を牽引式に転じた想定の対戦車砲', build: mkGroundBuild(1944, 4, 27, [110, 165, 160], [35, 55, 55], 'jp_wpn_3_75at', [28,1943,540,7,0,'jp_wpn_47at',{'desc':'三式75mm対戦車砲の設計・量産体制を確立'}]) }],
    ['type3_12cm_aa', '三式12cm高射砲', 'antiAir', 4, { owner: 'JP', softAttack: 11, hardAttack: 12, airAttack: 20, coastalAttack: 11, armor: 0, towWeight: 3, speedMul: 0.80, note: '高高度爆撃機を狙う本土防空用の重高射砲', build: mkGroundBuild(1943, 4, 30, [125, 190, 190], [40, 65, 65], 'jp_wpn_3_12aa', [29,1942,540,7,0,'jp_wpn_98_20aa',{'desc':'三式12cm高射砲の設計・量産体制を確立（五式15cm高射砲の前提）'}]) }],
    ['m36_jackson', 'M36駆逐戦車（ジャクソン）', 'armor', 5, { owner: 'US', softAttack: 16, hardAttack: 34, airAttack: 0, coastalAttack: 0, armor: 10, speedMul: 0.95, note: '90mm砲を載せた駆逐戦車ジャクソン。重い敵戦車にも正面から挑める火力を持った。', build: mkGroundBuild(1944, 6, 27, [170, 185, 235], [55, 60, 80], 'us_wpn_m36', [107,1944,180,7,0,'us_wpn_m10',{'desc':'M36駆逐戦車の設計・量産体制を確立'}]) }],
    ['m29_weasel', 'M29ウィーゼル水陸両用車', 'logistics', 2, { owner: 'US', softAttack: 4, hardAttack: 2, airAttack: 0, coastalAttack: 0, armor: 2, speedMul: 1.3, note: '雪上作戦を想定して生まれた小型装軌車。泥や雪、浅い川を越えて物資や負傷者を運ぶ身軽さが買われた。', build: mkGroundBuild(1943, 6, 24, [145, 170, 205], [40, 45, 60], 'us_wpn_m29', [99,1942,540,7,3,'us_sci_base_eng']) }],
    // === 2026-12-16精査追加: 日米陸上戦力の型式違い・役割欠落（優先度A/B） ===
    ['type38_rifle_set', '三八式歩兵銃装備セット', 'infantryWeapon', 1, { owner: 'JP', softAttack: 3, defense: 4, speedMul: 1.0, note: '6.5mm小銃を中核とする歩兵分隊装備。1935年時点の標準小火器', build: mkGroundBuild(1935, 20, 12, [32, 58, 48], [11, 19, 16], 'jp_wpn_type38_rifle_set', [146,1934,60,0,2,null]) }],
    ['type99_rifle_set', '九九式小銃装備セット', 'infantryWeapon', 1, { owner: 'JP', softAttack: 4, defense: 4, speedMul: 1.0, note: '7.7mm化で威力を高めた歩兵分隊装備', build: mkGroundBuild(1940, 20, 12, [45, 82, 68], [15, 27, 23], 'jp_wpn_type99_rifle_set', [147,1939,150,2,3,'jp_wpn_type38_rifle_set']) }],
    ['type11_lmg', '十一年式軽機関銃', 'infantryWeapon', 1, { owner: 'JP', softAttack: 4, defense: 5, speedMul: 1.0, note: '1935年時点の分隊支援火器。ホッパー給弾で故障に弱い', build: mkGroundBuild(1935, 12, 15, [32, 58, 48], [11, 19, 16], 'jp_wpn_type11_lmg', [148,1934,60,0,4,null]) }],
    ['type96_lmg', '九六式軽機関銃', 'infantryWeapon', 1, { owner: 'JP', softAttack: 5, defense: 6, speedMul: 1.0, note: '分隊の真ん中で短い連射を刻む、日本軍歩兵の頼みの綱。弾倉を差し替える合間にも、射手の目は敵陣から離れなかった。', build: mkGroundBuild(1936, 12, 15, [45, 82, 68], [15, 27, 23], 'jp_wpn_type96_lmg', [149,1935,150,0,5,'jp_wpn_type11_lmg']) }],
    ['type99_lmg', '九九式軽機関銃', 'infantryWeapon', 1, { owner: 'JP', softAttack: 5, defense: 7, speedMul: 1.0, note: '7.7mm化した後期主力軽機関銃', build: mkGroundBuild(1939, 12, 15, [45, 82, 68], [15, 27, 23], 'jp_wpn_type99_lmg', [150,1938,150,1,6,'jp_wpn_type96_lmg']) }],
    ['type100_smg', '百式機関短銃', 'infantryWeapon', 1, { owner: 'JP', softAttack: 5, defense: 3, speedMul: 1.0, note: '落下傘・特殊部隊向け短機関銃。近距離火力に優れる', build: mkGroundBuild(1942, 12, 15, [45, 82, 68], [15, 27, 23], 'jp_wpn_type100_smg', [151,1940,180,2,7,'jp_wpn_type99_rifle_set']) }],
    ['type10_grenade_discharger', '十年式擲弾筒', 'infantryWeapon', 1, { owner: 'JP', softAttack: 3, defense: 4, speedMul: 1.0, note: '分隊直協の小型擲弾筒。射程は短い', build: mkGroundBuild(1935, 12, 12, [32, 58, 48], [11, 19, 16], 'jp_wpn_type10_grenade_discharger', [152,1934,60,0,0,null]) }],
    ['type89_grenade_discharger', '八九式重擲弾筒', 'infantryWeapon', 1, { owner: 'JP', softAttack: 5, defense: 6, speedMul: 1.0, note: '分隊支援火器の主力。曲射で遮蔽物越しを攻撃', build: mkGroundBuild(1935, 12, 12, [32, 58, 48], [11, 19, 16], 'jp_wpn_type89_grenade_discharger', [153,1934,60,0,1,null]) }],
    ['type98_50_mortar', '九八式50mm迫撃砲', 'artillery', 1, { owner: 'JP', softAttack: 5, hardAttack: 1, defense: 4, towWeight: 0, speedMul: 0.85, note: '口径に似合わない大きな弾を撃ち出す異色の軽迫撃砲。射程は短く、工兵が鉄条網や野戦陣地を壊すために使った。', build: mkGroundBuild(1938, 10, 15, [32, 58, 48], [11, 19, 16], 'jp_wpn_type98_50_mortar', [154,1937,150,1,2,'jp_wpn_type89_grenade_discharger']) }],
    ['type99_81_mortar', '九九式81mm迫撃砲', 'artillery', 1, { owner: 'JP', softAttack: 7, hardAttack: 2, defense: 5, towWeight: 0, speedMul: 0.85, note: '分解して背負える小型軽量の迫撃砲。歩兵の突撃支援と空挺部隊の携行を狙い、短い砲身で弾を落とした。', build: mkGroundBuild(1939, 10, 15, [45, 82, 68], [15, 27, 23], 'jp_wpn_type99_81_mortar', [155,1938,150,1,3,'jp_wpn_type97_81_mortar']) }],
    ['type97_81_mortar', '九七式81mm迫撃砲', 'artillery', 1, { owner: 'JP', softAttack: 8, hardAttack: 2, defense: 6, towWeight: 0, speedMul: 0.85, note: '分解して兵士の背で運べる中迫撃砲で、山道の先でも曲射の火力を届けた。見えない敵陣へ、弧を描いて榴弾を落とし込むのが仕事だった。', build: mkGroundBuild(1937, 8, 18, [45, 82, 68], [15, 27, 23], 'jp_wpn_type97_81_mortar', [156,1936,180,0,4,'jp_wpn_type89_grenade_discharger']) }],
    ['type94_90_mortar', '九四式90mm迫撃砲', 'artillery', 2, { owner: 'JP', softAttack: 9, hardAttack: 3, coastalAttack: 2, defense: 5, towWeight: 1, speedMul: 0.85, note: '重迫撃砲。化学弾運用も想定された', build: mkGroundBuild(1935, 6, 18, [72, 112, 96], [24, 37, 32], 'jp_wpn_type94_90_mortar', [157,1934,60,0,5,null]) }],
    ['type97_90_mortar', '九七式90mm迫撃砲', 'artillery', 2, { owner: 'JP', softAttack: 10, hardAttack: 3, coastalAttack: 2, defense: 5, towWeight: 1, speedMul: 0.85, note: '中迫撃砲より大きな榴弾を、歩兵の手の届く範囲から撃ち込む重迫撃砲。重い床板を据える手間と引き換えに、陣地戦で頼れる破壊力を得た。', build: mkGroundBuild(1937, 6, 18, [72, 112, 96], [24, 37, 32], 'jp_wpn_type97_90_mortar', [158,1936,150,0,6,'jp_wpn_type94_90_mortar']) }],
    ['type96_150_mortar', '九六式150mm迫撃砲', 'artillery', 3, { owner: 'JP', softAttack: 13, hardAttack: 5, coastalAttack: 4, defense: 4, towWeight: 2, speedMul: 0.85, note: '少数配備の重迫撃砲。要塞・陣地攻撃向け', build: mkGroundBuild(1936, 4, 24, [108, 152, 142], [36, 51, 47], 'jp_wpn_type96_150_mortar', [159,1935,180,0,7,'jp_wpn_type94_90_mortar']) }],
    ['type2_120_mortar', '二式120mm迫撃砲', 'artillery', 2, { owner: 'JP', softAttack: 12, hardAttack: 4, coastalAttack: 3, defense: 5, towWeight: 1, speedMul: 0.85, note: '後期の主力重迫撃砲。島嶼防御でも多用', build: mkGroundBuild(1942, 6, 21, [72, 112, 96], [24, 37, 32], 'jp_wpn_type2_120_mortar', [160,1941,210,3,0,'jp_wpn_type97_90_mortar']) }],
    ['type92_battalion_gun', '九二式歩兵砲', 'artillery', 1, { owner: 'JP', softAttack: 8, hardAttack: 3, coastalAttack: 2, defense: 4, towWeight: 0, speedMul: 0.85, note: '70mm大隊砲。分解搬送でき山岳・密林に強い', build: mkGroundBuild(1935, 8, 18, [45, 82, 68], [15, 27, 23], 'jp_wpn_type92_battalion_gun', [161,1934,60,0,1,null]) }],
    ['type41_mountain_gun', '四一式山砲', 'artillery', 2, { owner: 'JP', softAttack: 9, hardAttack: 3, coastalAttack: 4, towWeight: 1, speedMul: 0.85, note: '1935年時点で多数残る旧式山砲・連隊砲', build: mkGroundBuild(1935, 8, 18, [45, 82, 68], [15, 27, 23], 'jp_wpn_type41_mountain_gun', [162,1934,60,0,2,null]) }],
    ['type94_mountain_gun', '九四式山砲', 'artillery', 2, { owner: 'JP', softAttack: 10, hardAttack: 4, coastalAttack: 5, towWeight: 1, speedMul: 0.85, note: '南方・中国戦線の主力山砲。分解搬送可', build: mkGroundBuild(1935, 8, 18, [72, 112, 96], [24, 37, 32], 'jp_wpn_type94_mountain_gun', [163,1934,60,0,3,null]) }],
    ['type90_field_gun', '九〇式野砲', 'artillery', 2, { owner: 'JP', softAttack: 11, hardAttack: 5, coastalAttack: 6, towWeight: 1, speedMul: 0.85, note: '長射程の野砲。通常型は木製車輪で馬匹牽引が基本', build: mkGroundBuild(1935, 6, 21, [72, 112, 96], [24, 37, 32], 'jp_wpn_type90_field_gun', [164,1934,60,0,4,null]) }],
    ['type90_motorized_field_gun', '機動九〇式野砲', 'artillery', 2, { owner: 'JP', softAttack: 11, hardAttack: 5, coastalAttack: 6, towWeight: 0.5, speedMul: 0.95, note: 'ゴムタイヤで自動車牽引に対応した九〇式野砲の機動型', build: mkGroundBuild(1942, 6, 21, [83, 129, 110], [28, 43, 37], 'jp_wpn_type90_motorized_field_gun', [546,1941,210,3,4,'jp_wpn_type90_field_gun']) }],
    ['type95_field_gun', '九五式野砲', 'artillery', 2, { owner: 'JP', softAttack: 10, hardAttack: 4, coastalAttack: 5, towWeight: 1, speedMul: 0.85, note: '九〇式野砲を軽量化した野砲。生産数は限定的', build: mkGroundBuild(1936, 6, 21, [72, 112, 96], [24, 37, 32], 'jp_wpn_type95_field_gun', [165,1935,150,0,5,'jp_wpn_type90_field_gun']) }],
    ['type38_105_field_gun', '三八式10cm加農砲', 'artillery', 3, { owner: 'JP', softAttack: 13, hardAttack: 6, coastalAttack: 7, towWeight: 2, speedMul: 0.85, note: '口径105mmの旧式加農砲（射程約10.8km）。要塞・重砲部隊に残存', build: mkGroundBuild(1935, 4, 24, [72, 112, 96], [24, 37, 32], 'jp_wpn_type38_105_field_gun', [166,1934,60,0,6,null]) }],
    ['type14_10cm_cannon', '十四年式10cm加農砲', 'artillery', 3, { owner: 'JP', softAttack: 14, hardAttack: 9, coastalAttack: 9, towWeight: 2, speedMul: 0.85, note: '前線のずっと後ろから、敵の砲兵陣地や補給路を狙う長距離の加農砲。重くて扱いは楽ではないが、遠くまで届く一撃が軍レベルの戦いを左右した。', build: mkGroundBuild(1935, 4, 24, [108, 152, 142], [36, 51, 47], 'jp_wpn_type14_10cm_cannon', [167,1934,60,0,7,null]) }],
    ['type4_15cm_howitzer', '四年式15cm榴弾砲', 'artillery', 3, { owner: 'JP', softAttack: 16, hardAttack: 7, coastalAttack: 8, towWeight: 2, speedMul: 0.85, note: '旧式重榴弾砲。九六式配備後も残存', build: mkGroundBuild(1935, 4, 24, [108, 152, 142], [36, 51, 47], 'jp_wpn_type4_15cm_howitzer', [168,1934,60,0,0,null]) }],
    ['type45_24cm_howitzer', '四五式24cm榴弾砲', 'artillery', 5, { owner: 'JP', softAttack: 20, hardAttack: 10, coastalAttack: 12, towWeight: 4, speedMul: 0.85, note: '要塞攻略用の旧式重榴弾砲。機動性は低い', build: mkGroundBuild(1935, 2, 36, [142, 192, 196], [47, 64, 65], 'jp_wpn_type45_24cm_howitzer', [169,1934,60,0,1,null]) }],
    ['type7_30cm_howitzer', '七年式30cm榴弾砲', 'artillery', 6, { owner: 'JP', softAttack: 23, hardAttack: 12, coastalAttack: 14, towWeight: 5, speedMul: 0.85, note: '最大級の攻城榴弾砲。分解輸送と据付が必要', build: mkGroundBuild(1935, 2, 42, [178, 242, 262], [59, 81, 87], 'jp_wpn_type7_30cm_howitzer', [170,1934,60,0,2,null]) }],
    ['type96_24cm_howitzer', '九六式24cm榴弾砲', 'artillery', 5, { owner: 'JP', softAttack: 22, hardAttack: 11, coastalAttack: 13, towWeight: 4, speedMul: 0.85, note: '分解輸送可能な後期重榴弾砲。生産数は少ない', build: mkGroundBuild(1936, 2, 36, [142, 192, 196], [47, 64, 65], 'jp_wpn_type96_24cm_howitzer', [171,1935,240,0,3,'jp_wpn_type45_24cm_howitzer']) }],
    ['type1_37at', '一式37mm対戦車砲', 'artillery', 1, { owner: 'JP', softAttack: 5, hardAttack: 10, towWeight: 1, speedMul: 0.85, note: '九四式37mm速射砲の長砲身改良型。1941年制式・部隊配備は1943年から', build: mkGroundBuild(1943, 8, 18, [72, 112, 96], [24, 37, 32], 'jp_wpn_type1_37at', [172,1941,180,2,4,'jp_arm_inf_1936']) }],
    ['type4_70_rocket_at', '四式70mm対戦車ロケット', 'infantryWeapon', 1, { owner: 'JP', softAttack: 4, defense: 3, hardAttack: 14, speedMul: 1.0, note: '歩兵携行ロケット砲。少数生産で本土決戦向け', build: mkGroundBuild(1944, 8, 21, [72, 112, 96], [24, 37, 32], 'jp_wpn_type4_70_rocket_at', [173,1943,240,4,5,'jp_wpn_47at']) }],
    ['type93_13mm_twin_aa', '九三式13.2mm連装機銃', 'antiAir', 1, { owner: 'JP', airAttack: 7, softAttack: 5, hardAttack: 2, coastalAttack: 2, defense: 5, towWeight: 1, speedMul: 0.85, note: '甲板の片隅や陣地の土嚢の陰から、低く迫る飛行機や舟艇へ弾幕を張る。大きな砲ではないが、間近に迫った脅威を追い払う最後の手として重宝された。', build: mkGroundBuild(1935, 10, 15, [45, 82, 68], [15, 27, 23], 'jp_wpn_type93_13mm_twin_aa', [174,1934,60,0,6,null]) }],
    ['type96_25_single_aa', '九六式25mm単装機銃', 'antiAir', 1, { owner: 'JP', airAttack: 6, softAttack: 4, hardAttack: 2, coastalAttack: 2, defense: 4, towWeight: 1, speedMul: 0.85, note: '基地・舟艇防空の基本型単装機関砲', build: mkGroundBuild(1936, 12, 15, [45, 82, 68], [15, 27, 23], 'jp_wpn_type96_25_single_aa', [175,1935,150,0,7,'jp_wpn_type93_13mm_twin_aa']) }],
    ['type96_25_triple_aa', '九六式25mm三連装機銃', 'antiAir', 2, { owner: 'JP', airAttack: 14, softAttack: 8, hardAttack: 3, coastalAttack: 5, defense: 7, towWeight: 1, speedMul: 0.85, note: '艦艇・基地防空の三連装型。連装型より重い', build: mkGroundBuild(1941, 8, 21, [72, 112, 96], [24, 37, 32], 'jp_wpn_type96_25_triple_aa', [176,1940,210,2,0,'jp_25mm_aa_net']) }],
    ['type11_75_aa', '十一年式75mm高射砲', 'antiAir', 2, { owner: 'JP', airAttack: 10, softAttack: 6, hardAttack: 5, coastalAttack: 4, defense: 4, towWeight: 1, speedMul: 0.85, note: '空を睨む砲口は勇ましいが、相手の飛行機は年ごとに速く、高くなっていく。陸軍が初めて本気で空と向き合った頃の、少し時代遅れの野戦高射砲である。', build: mkGroundBuild(1935, 6, 21, [72, 112, 96], [24, 37, 32], 'jp_wpn_type11_75_aa', [177,1934,60,0,1,null]) }],
    ['type14_10cm_aa', '十四年式10cm高射砲', 'antiAir', 3, { owner: 'JP', airAttack: 15, softAttack: 8, hardAttack: 8, coastalAttack: 8, defense: 4, towWeight: 2, speedMul: 0.85, note: '都市や要塞の空を守るため、据え付けた場所から重い砲弾を高く撃ち上げる。動く戦場にはついていけないが、守るべき場所の上空には欠かせない存在だった。', build: mkGroundBuild(1935, 4, 27, [108, 152, 142], [36, 51, 47], 'jp_wpn_type14_10cm_aa', [178,1934,60,0,2,null]) }],
    ['type10_12cm_aa', '十式12cm高角砲', 'antiAir', 3, { owner: 'JP', airAttack: 16, softAttack: 9, hardAttack: 9, coastalAttack: 10, defense: 5, towWeight: 2, speedMul: 0.85, note: '海軍基地・沿岸防空の主力単装高角砲', build: mkGroundBuild(1935, 4, 27, [108, 152, 142], [36, 51, 47], 'jp_wpn_type10_12cm_aa', [179,1934,60,0,3,null]) }],
    ['type99_88_aa', '九九式88mm高射砲', 'antiAir', 3, { owner: 'JP', airAttack: 17, softAttack: 10, hardAttack: 12, coastalAttack: 8, defense: 5, towWeight: 2, speedMul: 0.85, note: '高射高と対戦車性能を持つ重高射砲。1939年制式・量産は1942年から（約946門）', build: mkGroundBuild(1942, 4, 27, [108, 152, 142], [36, 51, 47], 'jp_wpn_type99_88_aa', [180,1938,240,1,4,'jp_arm_aa_1938']) }],
    ['type4_75_aa', '四式75mm高射砲', 'antiAir', 2, { owner: 'JP', airAttack: 15, softAttack: 8, hardAttack: 7, coastalAttack: 6, defense: 5, towWeight: 1, speedMul: 0.85, note: 'ボフォース系を参考にした後期高射砲', build: mkGroundBuild(1944, 6, 24, [108, 152, 142], [36, 51, 47], 'jp_wpn_type4_75_aa', [181,1943,240,4,5,'jp_wpn_type99_88_aa']) }],
    ['type4_20_twin_aa', '四式20mm連装高射機関砲', 'antiAir', 1, { owner: 'JP', airAttack: 12, softAttack: 7, hardAttack: 4, coastalAttack: 3, defense: 6, towWeight: 1, speedMul: 0.85, note: '連装にした20mm高射機関砲。低く来る敵機へ、弾幕を張って応戦した。', build: mkGroundBuild(1944, 8, 21, [72, 112, 96], [24, 37, 32], 'jp_wpn_type4_20_twin_aa', [182,1943,210,4,6,'jp_wpn_2_20aa']) }],
    ['type92_tankette', '九二式重装甲車', 'armor', 2, { owner: 'JP', softAttack: 6, hardAttack: 3, armor: 2, speedMul: 0.95, note: '豆戦車。13.2mm機関砲と6.5mm車載機銃。騎兵・偵察部隊で使用', build: mkGroundBuild(1935, 6, 21, [72, 112, 96], [24, 37, 32], 'jp_wpn_type92_tankette', [183,1934,60,0,7,null]) }],
    ['type94_tankette', '九四式軽装甲車', 'armor', 2, { owner: 'JP', softAttack: 6, hardAttack: 2, armor: 2, speedMul: 0.95, note: '量産豆戦車。車載機銃のみ。中国戦線の偵察・輜重護衛に多用', build: mkGroundBuild(1935, 8, 18, [72, 112, 96], [24, 37, 32], 'jp_wpn_type94_tankette', [184,1934,60,0,0,null]) }],
    ['type93_armored_car', '九三式装甲自動車', 'armor', 2, { owner: 'JP', softAttack: 6, hardAttack: 2, armor: 2, speedMul: 0.95, note: '上海海軍特別陸戦隊向けに少数生産された六輪装甲自動車', build: mkGroundBuild(1935, 4, 24, [72, 112, 96], [24, 37, 32], 'jp_wpn_type93_armored_car', [185,1934,60,0,1,null]) }],
    ['type97_teke', '九七式軽装甲車テケ', 'armor', 2, { owner: 'JP', softAttack: 8, hardAttack: 6, armor: 3, speedMul: 0.95, note: '戦車と呼ぶには小さすぎる車体で、偵察隊の先頭をちょこまか走る軽装甲車。狭い道や集落の路地にも入り込める身軽さが、現場では重宝された。', build: mkGroundBuild(1938, 6, 21, [72, 112, 96], [24, 37, 32], 'jp_wpn_type97_teke', [186,1937,210,1,2,'jp_wpn_type94_tankette']) }],
    ['type2_ke_to', '二式軽戦車ケト', 'armor', 2, { owner: 'JP', softAttack: 9, hardAttack: 7, armor: 4, speedMul: 0.95, note: '九八式系の軽戦車。生産数は少ない', build: mkGroundBuild(1943, 4, 24, [108, 152, 142], [36, 51, 47], 'jp_wpn_type2_ke_to', [187,1942,240,3,3,'jp_wpn_type98']) }],
    ['type4_ke_nu', '四式軽戦車ケヌ', 'armor', 3, { owner: 'JP', softAttack: 11, hardAttack: 8, armor: 3, speedMul: 0.95, note: '九五式車体に57mm砲を載せた後期軽戦車', build: mkGroundBuild(1944, 6, 24, [108, 152, 142], [36, 51, 47], 'jp_wpn_type4_ke_nu', [188,1943,240,4,4,'jp_wpn_type97_teke']) }],
    ['type2_ho_i', '二式砲戦車ホイ', 'armor', 3, { owner: 'JP', softAttack: 13, hardAttack: 7, coastalAttack: 4, armor: 4, speedMul: 0.95, note: '75mm山砲搭載の歩兵直協自走砲', build: mkGroundBuild(1943, 4, 27, [108, 152, 142], [36, 51, 47], 'jp_wpn_type2_ho_i', [189,1942,240,3,5,'jp_wpn_honi']) }],
    ['type1_honi2', '一式砲戦車ホニII', 'armor', 4, { owner: 'JP', softAttack: 17, hardAttack: 8, coastalAttack: 7, armor: 5, speedMul: 0.95, note: '中戦車の車体に榴弾砲を開放式戦闘室へ載せた自走砲。歩兵支援と陣地破壊を担い、後には対戦車戦も求められた。', build: mkGroundBuild(1943, 4, 27, [142, 192, 196], [47, 64, 65], 'jp_wpn_type1_honi2', [190,1942,240,3,6,'jp_wpn_honi']) }],
    ['type4_ho_ro', '四式砲戦車ホロ', 'armor', 4, { owner: 'JP', softAttack: 19, hardAttack: 9, coastalAttack: 9, armor: 6, speedMul: 0.95, note: '150mm榴弾砲搭載の重自走砲。少数生産', build: mkGroundBuild(1944, 4, 30, [142, 192, 196], [47, 64, 65], 'jp_wpn_type4_ho_ro', [191,1943,270,4,7,'jp_wpn_honi3']) }],
    ['type3_ka_chi', '三式内火艇カチ', 'armor', 5, { owner: 'JP', softAttack: 12, hardAttack: 9, armor: 7, speedMul: 0.95, note: '47mm砲搭載の大型水陸両用戦車（約28.7t・正面装甲50mm）。少数生産', build: mkGroundBuild(1943, 4, 30, [142, 192, 196], [47, 64, 65], 'jp_wpn_type3_ka_chi', [192,1942,270,3,0,'jp_wpn_kami']) }],
    ['type1_ho_ki', '一式装甲兵車ホキ', 'logistics', 3, { owner: 'JP', softAttack: 6, hardAttack: 3, airAttack: 2, armor: 3, speedMul: 1.35, towCap: 1, note: '装甲兵員輸送車。歩兵を防護下で前進させる', build: mkGroundBuild(1942, 6, 24, [108, 152, 142], [36, 51, 47], 'jp_wpn_type1_ho_ki', [193,1941,240,3,1,'jp_arm_landing_1937']) }],
    ['type1_ho_ha', '一式半装軌装甲兵車ホハ', 'logistics', 3, { owner: 'JP', softAttack: 5, hardAttack: 2, airAttack: 2, armor: 3, speedMul: 1.45, towCap: 2, note: '半装軌式装甲兵員輸送・牽引車。少数生産', build: mkGroundBuild(1942, 4, 27, [108, 152, 142], [36, 51, 47], 'jp_wpn_type1_ho_ha', [194,1941,240,3,2,'jp_wpn_type1_ho_ki']) }],
    ['type98_so_da', '九八式装甲運搬車ソダ', 'logistics', 2, { owner: 'JP', softAttack: 3, hardAttack: 1, armor: 2, speedMul: 1.25, towCap: 1, note: 'テケ系装軌運搬車。弾薬・兵員輸送用', build: mkGroundBuild(1941, 6, 21, [72, 112, 96], [24, 37, 32], 'jp_wpn_type98_so_da', [195,1940,210,2,3,'jp_wpn_type97_teke']) }],
    ['type100_te_re', '一〇〇式観測挺進車テレ', 'armor', 2, { owner: 'JP', softAttack: 2, hardAttack: 1, armor: 2, speedMul: 0.95, note: '砲兵弾着観測車（装甲6mm・固定武装なし）。少数配備', build: mkGroundBuild(1940, 4, 24, [72, 112, 96], [24, 37, 32], 'jp_wpn_type100_te_re', [196,1940,210,2,4,'jp_wpn_type97_teke']) }],
    ['kurogane_car', '九五式小型乗用車くろがね', 'logistics', 1, { owner: 'JP', softAttack: 2, armor: 1, speedMul: 1.9, towCap: 1, note: '四輪駆動偵察車。連絡・偵察に多用', build: mkGroundBuild(1936, 12, 15, [45, 82, 68], [15, 27, 23], 'jp_wpn_kurogane_car', [197,1935,150,0,5,'jp_sci_base_eng']) }],
    ['type94_truck', '九四式六輪自動貨車', 'logistics', 2, { owner: 'JP', speedMul: 1.7, towCap: 2, note: '1.5t級軍用トラック。輜重輸送の主力の一つ', build: mkGroundBuild(1935, 12, 15, [45, 82, 68], [15, 27, 23], 'jp_wpn_type94_truck', [198,1934,60,0,6,null]) }],
    ['type97_truck', '九七式自動貨車', 'logistics', 2, { owner: 'JP', speedMul: 1.8, towCap: 2, note: '南方作戦期の標準トラックの一つ', build: mkGroundBuild(1937, 12, 15, [72, 112, 96], [24, 37, 32], 'jp_wpn_type97_truck', [199,1936,150,0,7,'jp_wpn_type94_truck']) }],
    ['shohatsu_lc', '小発動艇', 'landingCraft', 2, { owner: 'JP', softAttack: 2, speedMul: 0.8, note: '歩兵を乗せて波打ち際へ突っ込み、浜に乗り上げて兵を降ろす小型発動艇。上陸の最初の数分を担う、荒っぽくも頼もしい舟だった。', build: mkGroundBuild(1935, 8, 18, [45, 82, 68], [15, 27, 23], 'jp_wpn_shohatsu_lc', [200,1934,60,0,0,null]) }],
    ['chuhatsu_lc', '中発動艇', 'landingCraft', 3, { owner: 'JP', softAttack: 3, speedMul: 0.8, note: '艦の傍らから兵員や荷物を浜へ運ぶ、中型の発動艇。大きな上陸作戦の陰で、泊地と陸地をつなぐ細かな往復を繰り返していた。', build: mkGroundBuild(1935, 6, 21, [72, 112, 96], [24, 37, 32], 'jp_wpn_chuhatsu_lc', [201,1934,60,0,1,null]) }],
    ['wooden_daihatsu_lc', '木製大発動艇', 'landingCraft', 3, { owner: 'JP', softAttack: 2, speedMul: 0.8, note: '鋼材不足に対応した木製大発。防御は弱い', build: mkGroundBuild(1943, 8, 18, [72, 112, 96], [24, 37, 32], 'jp_wpn_wooden_daihatsu_lc', [202,1942,210,3,2,'jp_wpn_toku_daihatsu']) }],
    ['armored_landing_boat', '特種発動艇・装甲舟艇', 'landingCraft', 3, { owner: 'JP', softAttack: 7, hardAttack: 4, armor: 3, speedMul: 0.8, note: '機銃・軽砲を備えた火力支援舟艇', build: mkGroundBuild(1942, 4, 27, [108, 152, 142], [36, 51, 47], 'jp_wpn_armored_landing_boat', [203,1941,240,3,3,'jp_arm_landing_1937']) }],
    ['m1903_rifle_set', 'M1903小銃装備セット', 'infantryWeapon', 1, { owner: 'US', softAttack: 3, defense: 4, speedMul: 1.0, note: '1935年時点の標準小銃装備。海兵隊は開戦初期まで主力', build: mkGroundBuild(1935, 20, 12, [32, 58, 48], [11, 19, 16], 'us_wpn_m1903_rifle_set', [204,1934,60,0,4,null]) }],
    ['m1_garand_set', 'M1ガーランド装備セット', 'infantryWeapon', 1, { owner: 'US', softAttack: 5, defense: 5, speedMul: 1.0, note: '半自動小銃を中核とする歩兵分隊装備', build: mkGroundBuild(1937, 20, 12, [45, 82, 68], [15, 27, 23], 'us_wpn_m1_garand_set', [205,1936,210,0,5,'us_wpn_m1903_rifle_set']) }],
    ['m1_carbine_set', 'M1カービン装備セット', 'infantryWeapon', 1, { owner: 'US', softAttack: 4, defense: 3, speedMul: 1.0, note: '軽量半自動カービン。後方・特殊部隊にも大量配備', build: mkGroundBuild(1942, 20, 12, [45, 82, 68], [15, 27, 23], 'us_wpn_m1_carbine_set', [206,1941,180,3,6,'us_wpn_m1_garand_set']) }],
    ['bar_m1918a2', 'M1918A2 BAR', 'infantryWeapon', 1, { owner: 'US', softAttack: 5, defense: 5, speedMul: 1.0, note: '二脚を備えて分隊の支援火器となった自動小銃。弾倉はすぐ空になるのが悩みでも、歩兵火力の中核であり続けた。', build: mkGroundBuild(1938, 12, 15, [45, 82, 68], [15, 27, 23], 'us_wpn_bar_m1918a2', [207,1937,180,1,7,'us_wpn_m1903_rifle_set']) }],
    ['m1917a1_hmg', 'M1917A1重機関銃', 'infantryWeapon', 1, { owner: 'US', softAttack: 6, defense: 8, speedMul: 1.0, note: '7.62mm（.30-06）水冷式・ベルト給弾の重機関銃。陣地防御に強い', build: mkGroundBuild(1935, 12, 15, [45, 82, 68], [15, 27, 23], 'us_wpn_m1917a1_hmg', [208,1934,60,0,0,null]) }],
    ['m1919a4_mg', 'M1919A4機関銃', 'infantryWeapon', 1, { owner: 'US', softAttack: 6, defense: 6, speedMul: 1.0, note: '空冷式機関銃。歩兵・車載の主力', build: mkGroundBuild(1935, 12, 15, [45, 82, 68], [15, 27, 23], 'us_wpn_m1919a4_mg', [209,1934,60,0,1,null]) }],
    ['m2hb_hmg', 'M2HB 12.7mm重機関銃', 'infantryWeapon', 1, { owner: 'US', softAttack: 7, defense: 6, hardAttack: 5, airAttack: 6, speedMul: 1.0, note: '対空・対軽装甲・車載に使える重機関銃', build: mkGroundBuild(1935, 12, 18, [72, 112, 96], [24, 37, 32], 'us_wpn_m2hb_hmg', [210,1934,60,0,2,null]) }],
    ['thompson_smg', 'トンプソン短機関銃', 'infantryWeapon', 1, { owner: 'US', softAttack: 6, defense: 3, speedMul: 1.0, note: 'ずっしり重いが、近距離では圧倒的な弾幕を張れる短機関銃。密林や市街の至近戦で歩兵の心強い相棒となった。', build: mkGroundBuild(1940, 12, 15, [45, 82, 68], [15, 27, 23], 'us_wpn_thompson_smg', [211,1939,180,2,3,'us_wpn_m1903_rifle_set']) }],
    ['m3_grease_gun', 'M3短機関銃', 'infantryWeapon', 1, { owner: 'US', softAttack: 5, defense: 3, speedMul: 1.0, note: 'プレス加工で量産された短機関銃', build: mkGroundBuild(1943, 16, 12, [45, 82, 68], [15, 27, 23], 'us_wpn_m3_grease_gun', [212,1942,180,3,4,'us_wpn_thompson_smg']) }],
    ['bazooka_m1', 'M1／M9バズーカ', 'infantryWeapon', 1, { owner: 'US', softAttack: 4, defense: 3, hardAttack: 15, speedMul: 1.0, note: '肩に担いでロケット弾を撃ち出す、歩兵携行の対戦車火器。生身の兵が戦車に立ち向かう道を開いた。', build: mkGroundBuild(1942, 12, 18, [72, 112, 96], [24, 37, 32], 'us_wpn_bazooka_m1', [213,1941,210,3,5,'us_sci_base_eng']) }],
    ['us_flamethrower', 'M1／M2火炎放射器', 'infantryWeapon', 1, { owner: 'US', softAttack: 8, defense: 2, hardAttack: 3, speedMul: 1.0, note: '洞窟・陣地攻撃用の携行火炎放射器', build: mkGroundBuild(1943, 8, 21, [72, 112, 96], [24, 37, 32], 'us_wpn_us_flamethrower', [214,1942,210,3,6,'us_sci_base_eng']) }],
    ['us_60_mortar', '60mm迫撃砲 M2', 'artillery', 1, { owner: 'US', softAttack: 6, hardAttack: 1, defense: 4, towWeight: 0, speedMul: 0.85, note: '数人で運んで素早く据えられる、小さな迫撃砲。丘の向こうへ曲射で弾を落とし、中隊の手の届く火力となった。', build: mkGroundBuild(1940, 12, 15, [32, 58, 48], [11, 19, 16], 'us_wpn_us_60_mortar', [215,1938,180,1,7,'us_sci_base_eng']) }],
    ['us_81_mortar', '81mm迫撃砲 M1', 'artillery', 1, { owner: 'US', softAttack: 9, hardAttack: 2, defense: 6, towWeight: 0, speedMul: 0.85, note: '歩兵のすぐ後ろから、山なりの一発を遮蔽物の裏側へ落とす。分解して担いで進める手軽さと、頭上から降る爆弾の重さが、大隊の頼れる火力になった。', build: mkGroundBuild(1935, 10, 18, [45, 82, 68], [15, 27, 23], 'us_wpn_us_81_mortar', [216,1934,60,0,0,null]) }],
    ['us_42_mortar', '4.2インチ迫撃砲 M2', 'artillery', 2, { owner: 'US', softAttack: 13, hardAttack: 4, coastalAttack: 3, defense: 5, towWeight: 1, speedMul: 0.85, note: '煙幕や化学弾の投射から生まれ、通常榴弾でも威力を発揮した重迫撃砲。施条砲身で重い弾を正確に落とした。', build: mkGroundBuild(1943, 6, 21, [72, 112, 96], [24, 37, 32], 'us_wpn_us_42_mortar', [217,1942,240,3,1,'us_wpn_us_81_mortar']) }],
    ['us_75_m1897', '75mm野砲 M1897', 'artillery', 2, { owner: 'US', softAttack: 10, hardAttack: 4, coastalAttack: 5, towWeight: 1, speedMul: 0.85, note: '1935年時点の師団砲兵主力野砲', build: mkGroundBuild(1935, 8, 18, [45, 82, 68], [15, 27, 23], 'us_wpn_us_75_m1897', [218,1934,60,0,2,null]) }],
    ['us_75_pack_how', '75mmパック榴弾砲 M1', 'artillery', 2, { owner: 'US', softAttack: 10, hardAttack: 4, coastalAttack: 5, towWeight: 1, speedMul: 0.85, note: '分解搬送可能な山砲。海兵隊・山岳部隊の主力', build: mkGroundBuild(1935, 8, 18, [72, 112, 96], [24, 37, 32], 'us_wpn_us_75_pack_how', [219,1934,60,0,3,null]) }],
    ['us_105_m3_how', '105mm榴弾砲 M3', 'artillery', 2, { owner: 'US', softAttack: 15, hardAttack: 6, coastalAttack: 7, towWeight: 1, speedMul: 0.85, note: '軽量型105mm榴弾砲。空挺・山岳向け', build: mkGroundBuild(1943, 6, 21, [108, 152, 142], [36, 51, 47], 'us_wpn_us_105_m3_how', [220,1942,210,3,4,'us_wpn_105how']) }],
    ['us_155_m1918_how', '155mm榴弾砲 M1918', 'artillery', 4, { owner: 'US', softAttack: 19, hardAttack: 8, coastalAttack: 10, towWeight: 3, speedMul: 0.85, note: '旧式155mm榴弾砲。開戦初期の重砲', build: mkGroundBuild(1935, 4, 27, [108, 152, 142], [36, 51, 47], 'us_wpn_us_155_m1918_how', [221,1934,60,0,5,null]) }],
    ['us_155_long_tom', '155mmカノン砲 M1／M2ロングトム', 'artillery', 5, { owner: 'US', softAttack: 21, hardAttack: 14, coastalAttack: 15, towWeight: 4, speedMul: 0.85, note: '長い砲身で敵の後方まで届く、軍団直轄の重砲。重くて扱いは大変だが、遠距離射撃の正確さが自慢だ。', build: mkGroundBuild(1940, 3, 33, [142, 192, 196], [47, 64, 65], 'us_wpn_us_155_long_tom', [222,1938,300,1,6,'us_sci_base_eng']) }],
    ['us_45in_gun', '4.5インチ砲 M1', 'artillery', 4, { owner: 'US', softAttack: 16, hardAttack: 10, coastalAttack: 11, towWeight: 3, speedMul: 0.85, note: '遠くを狙う軍団砲として生まれたが、弾の威力で大型砲に譲った。数は限られ、静かに戦線を支えた一門だ。', build: mkGroundBuild(1941, 4, 27, [108, 152, 142], [36, 51, 47], 'us_wpn_us_45in_gun', [223,1940,240,2,7,'us_wpn_us_155_long_tom']) }],
    ['us_8in_how', '8インチ榴弾砲 M1', 'artillery', 5, { owner: 'US', softAttack: 24, hardAttack: 11, coastalAttack: 14, towWeight: 4, speedMul: 0.85, note: '大きな砲弾で堅い陣地を叩き潰す、軍団の重榴弾砲。弾を運ぶ補給が続く限り、その一撃は別格だった。', build: mkGroundBuild(1942, 3, 36, [142, 192, 196], [47, 64, 65], 'us_wpn_us_8in_how', [224,1940,300,2,0,'us_wpn_us_155_long_tom']) }],
    ['us_8in_gun', '8インチ砲 M1', 'artillery', 6, { owner: 'US', softAttack: 23, hardAttack: 17, coastalAttack: 19, towWeight: 5, speedMul: 0.85, note: '米野戦砲最長射程級の重カノン砲', build: mkGroundBuild(1944, 2, 42, [178, 242, 262], [59, 81, 87], 'us_wpn_us_8in_gun', [225,1943,300,4,1,'us_wpn_us_8in_how']) }],
    ['us_240_how', '240mm榴弾砲 M1', 'artillery', 6, { owner: 'US', softAttack: 27, hardAttack: 13, coastalAttack: 16, towWeight: 5, speedMul: 0.85, note: '最大級の野戦重榴弾砲。要塞破砕向け', build: mkGroundBuild(1943, 2, 42, [178, 242, 262], [59, 81, 87], 'us_wpn_us_240_how', [226,1942,300,3,2,'us_wpn_us_8in_how']) }],
    ['us_37at_m3', '37mm対戦車砲 M3', 'artillery', 1, { owner: 'US', softAttack: 5, hardAttack: 9, towWeight: 1, speedMul: 0.85, note: '歩兵連隊対戦車砲。開戦初期の主力', build: mkGroundBuild(1940, 10, 18, [72, 112, 96], [24, 37, 32], 'us_wpn_us_37at_m3', [227,1939,210,2,3,'us_sci_base_eng']) }],
    ['us_37aa_m1', '37mm高射機関砲 M1', 'antiAir', 2, { owner: 'US', airAttack: 12, softAttack: 6, hardAttack: 5, coastalAttack: 4, defense: 5, towWeight: 1, speedMul: 0.85, note: 'ボフォースが行き渡る前に米軍が採用した軽高射砲。開戦初期のフィリピンや北アフリカで低空防空を担った。', build: mkGroundBuild(1939, 8, 21, [72, 112, 96], [24, 37, 32], 'us_wpn_us_37aa_m1', [228,1938,210,1,4,'us_sci_base_eng']) }],
    ['us_3in_aa_m3', '3インチ高射砲 M3', 'antiAir', 3, { owner: 'US', airAttack: 13, softAttack: 8, hardAttack: 8, coastalAttack: 7, defense: 4, towWeight: 2, speedMul: 0.85, note: '1930年代のアメリカの空を守る標準の高射砲として、各地の陣地に並んだ。航空機の高性能化に追われながらも、都市や基地の上空を睨む役目を担い続ける。', build: mkGroundBuild(1935, 4, 27, [108, 152, 142], [36, 51, 47], 'us_wpn_us_3in_aa_m3', [229,1934,60,0,5,null]) }],
    ['us_120_aa_m1', '120mm高射砲 M1', 'antiAir', 4, { owner: 'US', airAttack: 21, softAttack: 11, hardAttack: 13, coastalAttack: 11, defense: 4, towWeight: 3, speedMul: 0.85, note: '高高度迎撃用の重高射砲。固定・半固定運用', build: mkGroundBuild(1942, 3, 36, [142, 192, 196], [47, 64, 65], 'us_wpn_us_120_aa_m1', [230,1940,300,2,6,'us_wpn_us_3in_aa_m3']) }],
    ['us_20_oerlikon_land', '20mmエリコン機関砲・陸上型', 'antiAir', 1, { owner: 'US', airAttack: 9, softAttack: 6, hardAttack: 3, coastalAttack: 3, defense: 5, towWeight: 1, speedMul: 0.85, note: '海兵防御大隊・基地防空の単装機関砲', build: mkGroundBuild(1942, 10, 18, [72, 112, 96], [24, 37, 32], 'us_wpn_us_20_oerlikon_land', [231,1941,210,3,7,'us_bofors_oerlikon']) }],
    ['us_6in_coastal', '6インチ沿岸砲 M1903／M1', 'coastalArtillery', 4, { owner: 'US', softAttack: 15, hardAttack: 16, coastalAttack: 24, needsEmplacement: true, towWeight: 3, speedMul: 0.85, note: '要塞・港湾防衛の主力中口径沿岸砲', build: mkGroundBuild(1935, 3, 33, [108, 152, 142], [36, 51, 47], 'us_wpn_us_6in_coastal', [232,1934,60,0,0,null]) }],
    ['us_8in_coastal', '8インチ沿岸砲 Mk.VI', 'coastalArtillery', 5, { owner: 'US', softAttack: 18, hardAttack: 21, coastalAttack: 30, needsEmplacement: true, towWeight: 4, speedMul: 0.85, note: '鉄道・固定砲として再配置された重沿岸砲', build: mkGroundBuild(1935, 2, 42, [142, 192, 196], [47, 64, 65], 'us_wpn_us_8in_coastal', [233,1934,60,0,1,null]) }],
    ['us_12in_coastal', '12インチ沿岸砲 M1895', 'coastalArtillery', 7, { owner: 'US', softAttack: 21, hardAttack: 28, coastalAttack: 38, needsEmplacement: true, towWeight: 6, speedMul: 0.85, note: '砲身を隠しては撃ち、撃っては隠れる沈下式の要塞砲。前世紀の設計ながら、島や港の入口に居座るその姿は、近づく艦隊への無言の警告だった。', build: mkGroundBuild(1935, 2, 48, [178, 242, 262], [59, 81, 87], 'us_wpn_us_12in_coastal', [234,1934,60,0,2,null]) }],
    ['us_16in_coastal', '16インチ沿岸砲 M1919', 'coastalArtillery', 8, { owner: 'US', softAttack: 24, hardAttack: 36, coastalAttack: 48, needsEmplacement: true, towWeight: 7, speedMul: 0.85, note: '戦艦の主砲にも匹敵する巨砲を海岸の砲台に据え、敵艦隊が近づくことをためらわせる。撃たずとも相手を遠ざける、その威圧感こそが仕事である。', build: mkGroundBuild(1935, 1, 60, [178, 242, 262], [59, 81, 87], 'us_wpn_us_16in_coastal', [235,1934,60,0,3,null]) }],
    ['m1_combat_car', 'M1戦闘車', 'armor', 2, { owner: 'US', softAttack: 7, hardAttack: 3, armor: 3, speedMul: 0.95, note: '馬の代わりにエンジンで駆ける騎兵のための、小さな装甲車。機関銃を抱えて草原を走る姿には、機甲部隊がまだ手探りだった頃の試行錯誤がにじむ。', build: mkGroundBuild(1937, 6, 24, [72, 112, 96], [24, 37, 32], 'us_wpn_m1_combat_car', [236,1936,240,0,4,'us_sci_base_eng']) }],
    ['m2_light_tank', 'M2A4軽戦車', 'armor', 3, { owner: 'US', softAttack: 10, hardAttack: 8, armor: 4, speedMul: 0.95, note: '37mm砲搭載型（初期M2系は機銃のみ）。1940年から375両生産', build: mkGroundBuild(1940, 6, 24, [108, 152, 142], [36, 51, 47], 'us_wpn_m2_light_tank', [237,1935,240,0,5,'us_sci_base_eng']) }],
    ['m2_medium_tank', 'M2中戦車', 'armor', 4, { owner: 'US', softAttack: 12, hardAttack: 9, armor: 6, speedMul: 0.95, note: '37mm砲と多数の機銃を持つ開戦前中戦車', build: mkGroundBuild(1939, 4, 30, [108, 152, 142], [36, 51, 47], 'us_wpn_m2_medium_tank', [238,1938,270,1,6,'us_wpn_m2_light_tank']) }],
    ['m3_grant', 'M3グラント中戦車', 'armor', 5, { owner: 'US', softAttack: 18, hardAttack: 16, armor: 11, speedMul: 0.95, note: '英国向けに砲塔を改めた中戦車。背の高さは目立ったが、車体の砲は砂漠の戦いで歓迎される火力だった。', build: mkGroundBuild(1941, 6, 24, [142, 192, 196], [47, 64, 65], 'us_wpn_m3_grant', [239,1940,210,2,7,'us_wpn_m3_lee']) }],
    ['m4a1_sherman', 'M4A1シャーマン', 'armor', 5, { owner: 'US', softAttack: 20, hardAttack: 22, armor: 14, speedMul: 0.95, note: '丸みのある鋳造車体が目印の、初期のシャーマン。壊れにくく直しやすい性格が、連合軍の進撃を支えた。', build: mkGroundBuild(1942, 6, 24, [142, 192, 196], [47, 64, 65], 'us_wpn_m4a1_sherman', [240,1941,180,3,0,'us_wpn_sherman']) }],
    ['m4a2_sherman', 'M4A2シャーマン', 'armor', 5, { owner: 'US', softAttack: 20, hardAttack: 22, armor: 14, speedMul: 0.95, note: 'ディーゼル機関型シャーマン。海兵隊・供与で多用', build: mkGroundBuild(1942, 6, 24, [142, 192, 196], [47, 64, 65], 'us_wpn_m4a2_sherman', [241,1941,180,3,1,'us_wpn_sherman']) }],
    ['m4_105_sherman', 'M4 105mm榴弾砲型シャーマン', 'armor', 5, { owner: 'US', softAttack: 23, hardAttack: 10, coastalAttack: 8, armor: 14, speedMul: 0.95, note: '歩兵直協用の105mm榴弾砲搭載型', build: mkGroundBuild(1944, 6, 24, [142, 192, 196], [47, 64, 65], 'us_wpn_m4_105_sherman', [242,1943,240,4,2,'us_wpn_sherman']) }],
    ['m4a3e8_sherman', 'M4A3E8シャーマン', 'armor', 5, { owner: 'US', softAttack: 20, hardAttack: 28, armor: 15, speedMul: 0.95, note: 'HVSS懸架と76mm砲の後期型シャーマン', build: mkGroundBuild(1944, 6, 27, [142, 192, 196], [47, 64, 65], 'us_wpn_m4a3e8_sherman', [243,1943,240,4,3,'us_wpn_m4a3_76']) }],
    ['m8_scott', 'M8 75mm自走榴弾砲スコット', 'armor', 3, { owner: 'US', softAttack: 16, hardAttack: 6, coastalAttack: 6, armor: 6, speedMul: 0.95, note: 'M5車体に75mm榴弾砲を載せた自走砲', build: mkGroundBuild(1942, 6, 24, [108, 152, 142], [36, 51, 47], 'us_wpn_m8_scott', [244,1941,240,3,4,'us_wpn_m5_stuart']) }],
    ['m3_75_spg', 'M3 75mm自走砲', 'armor', 3, { owner: 'US', softAttack: 14, hardAttack: 8, coastalAttack: 5, armor: 4, speedMul: 0.95, note: 'ハーフトラックに75mm野砲を載せた自走砲', build: mkGroundBuild(1941, 6, 24, [108, 152, 142], [36, 51, 47], 'us_wpn_m3_75_spg', [245,1940,210,2,5,'us_wpn_m3_half']) }],
    ['m6_37_spg', 'M6 37mm自走対戦車砲', 'armor', 2, { owner: 'US', softAttack: 8, hardAttack: 10, armor: 2, speedMul: 0.95, note: 'ダッジ小型トラックの荷台に37mm砲を後ろ向きに載せた軽自走対戦車砲', build: mkGroundBuild(1942, 8, 18, [72, 112, 96], [24, 37, 32], 'us_wpn_m6_37_spg', [246,1941,210,3,6,'us_wpn_us_37at_m3']) }],
    ['m12_spg', 'M12 155mm自走砲', 'armor', 5, { owner: 'US', softAttack: 22, hardAttack: 15, coastalAttack: 7, armor: 10, speedMul: 0.95, note: 'M3車体に155mmカノン砲を載せた重自走砲（開放式戦闘室）', build: mkGroundBuild(1942, 4, 33, [142, 192, 196], [47, 64, 65], 'us_wpn_m12_spg', [247,1941,300,3,7,'us_wpn_m3_lee']) }],
    ['m40_spg', 'M40 155mm自走砲', 'armor', 5, { owner: 'US', softAttack: 23, hardAttack: 16, coastalAttack: 7, armor: 11, speedMul: 0.95, note: 'M4車体ベースの155mm自走砲（開放式戦闘室）', build: mkGroundBuild(1945, 4, 33, [142, 192, 196], [47, 64, 65], 'us_wpn_m40_spg', [248,1944,300,4,0,'us_wpn_m12_spg']) }],
    ['m43_spg', 'M43 8インチ自走榴弾砲', 'armor', 5, { owner: 'US', softAttack: 26, hardAttack: 12, coastalAttack: 8, armor: 11, speedMul: 0.95, note: 'M4車体ベースの8インチ自走榴弾砲（開放式戦闘室）', build: mkGroundBuild(1945, 4, 36, [142, 192, 196], [47, 64, 65], 'us_wpn_m43_spg', [249,1944,300,4,1,'us_wpn_m40_spg']) }],
    ['m37_spg', 'M37 105mm自走榴弾砲', 'armor', 3, { owner: 'US', softAttack: 19, hardAttack: 8, coastalAttack: 7, armor: 8, speedMul: 0.95, note: 'M24車体ベースの105mm自走榴弾砲', build: mkGroundBuild(1945, 6, 27, [142, 192, 196], [47, 64, 65], 'us_wpn_m37_spg', [250,1944,270,4,2,'us_wpn_m24']) }],
    ['m16_mgmc', 'M16対空ハーフトラック', 'armor', 3, { owner: 'US', softAttack: 10, hardAttack: 5, airAttack: 15, coastalAttack: 4, armor: 3, speedMul: 1.45, note: '四連装12.7mmを載せた機動防空車両', build: mkGroundBuild(1943, 6, 24, [108, 152, 142], [36, 51, 47], 'us_wpn_m16_mgmc', [251,1942,240,3,3,'us_wpn_m3_half']) }],
    ['m15_mgmc', 'M15対空ハーフトラック', 'armor', 3, { owner: 'US', softAttack: 9, hardAttack: 6, airAttack: 16, coastalAttack: 5, armor: 3, speedMul: 1.4, note: '37mm機関砲と12.7mm連装の対空車両', build: mkGroundBuild(1943, 6, 24, [108, 152, 142], [36, 51, 47], 'us_wpn_m15_mgmc', [252,1942,240,3,4,'us_wpn_m16_mgmc']) }],
    ['m19_spaa', 'M19対空自走砲', 'armor', 3, { owner: 'US', softAttack: 10, hardAttack: 6, airAttack: 19, coastalAttack: 6, armor: 5, speedMul: 0.95, note: 'M24車体に40mm連装機関砲を載せた対空自走砲', build: mkGroundBuild(1944, 6, 27, [142, 192, 196], [47, 64, 65], 'us_wpn_m19_spaa', [253,1943,270,4,5,'us_wpn_m24']) }],
    ['m4_mortar_carrier', 'M4 81mm迫撃砲搭載車', 'logistics', 3, { owner: 'US', softAttack: 11, hardAttack: 3, airAttack: 3, armor: 3, speedMul: 1.45, towCap: 1, note: 'ハーフトラック搭載81mm迫撃砲', build: mkGroundBuild(1942, 6, 24, [108, 152, 142], [36, 51, 47], 'us_wpn_m4_mortar_carrier', [254,1941,210,3,6,'us_wpn_m3_half']) }],
    ['m21_mortar_carrier', 'M21 81mm迫撃砲搭載車', 'logistics', 3, { owner: 'US', softAttack: 12, hardAttack: 3, airAttack: 3, armor: 3, speedMul: 1.45, towCap: 1, note: '前方射撃可能な改良型迫撃砲搭載車', build: mkGroundBuild(1944, 6, 24, [108, 152, 142], [36, 51, 47], 'us_wpn_m21_mortar_carrier', [255,1943,210,4,7,'us_wpn_m4_mortar_carrier']) }],
    ['m3_scout_car', 'M3偵察装甲車', 'armor', 2, { owner: 'US', softAttack: 8, hardAttack: 4, armor: 3, speedMul: 0.95, note: '大量生産された偵察・指揮用装甲車', build: mkGroundBuild(1941, 8, 21, [72, 112, 96], [24, 37, 32], 'us_wpn_m3_scout_car', [256,1940,210,2,0,'us_sci_base_eng']) }],
    ['m20_armored_car', 'M20装甲汎用車', 'armor', 2, { owner: 'US', softAttack: 9, hardAttack: 5, armor: 4, speedMul: 0.95, note: 'グレイハウンドの砲塔を下ろした指揮・偵察用装甲車。開放式の車体で路上を走り、前線と後方を結んだ。', build: mkGroundBuild(1943, 6, 24, [108, 152, 142], [36, 51, 47], 'us_wpn_m20_armored_car', [257,1942,210,3,1,'us_wpn_m8']) }],
    ['m22_locust', 'M22空挺戦車ローカスト', 'armor', 2, { owner: 'US', softAttack: 11, hardAttack: 9, armor: 3, speedMul: 0.95, note: 'グライダー搭載可能な空挺軽戦車', build: mkGroundBuild(1943, 4, 27, [108, 152, 142], [36, 51, 47], 'us_wpn_m22_locust', [258,1942,270,3,2,'us_wpn_m3_stuart']) }],
    ['m4_dd_sherman', 'M4シャーマンDD', 'armor', 5, { owner: 'US', softAttack: 19, hardAttack: 21, armor: 13, speedMul: 0.95, note: '浮航スクリーン装備の水陸両用シャーマン', build: mkGroundBuild(1944, 4, 30, [142, 192, 196], [47, 64, 65], 'us_wpn_m4_dd_sherman', [259,1943,270,4,3,'us_wpn_sherman']) }],
    ['m4_flame_sherman', 'M4シャーマン火炎放射型', 'armor', 5, { owner: 'US', softAttack: 24, hardAttack: 12, armor: 14, speedMul: 0.95, note: '海兵隊の陣地攻撃用火炎放射戦車', build: mkGroundBuild(1944, 4, 30, [142, 192, 196], [47, 64, 65], 'us_wpn_m4_flame_sherman', [260,1943,270,4,4,'us_wpn_sherman']) }],
    ['m4_calliope', 'M4シャーマン・カリオペ', 'armor', 5, { owner: 'US', softAttack: 25, hardAttack: 14, coastalAttack: 8, armor: 14, speedMul: 0.95, note: '114mmロケット60連装を載せた火力支援型', build: mkGroundBuild(1943, 4, 30, [142, 192, 196], [47, 64, 65], 'us_wpn_m4_calliope', [261,1942,270,3,5,'us_wpn_sherman']) }],
    ['m32_recovery', 'M32戦車回収車', 'logistics', 4, { owner: 'US', softAttack: 6, hardAttack: 3, airAttack: 3, armor: 13, speedMul: 1.0, towCap: 3, note: 'クレーン・ウインチ装備の戦車回収車', build: mkGroundBuild(1943, 4, 30, [142, 192, 196], [47, 64, 65], 'us_wpn_m32_recovery', [262,1942,240,3,6,'us_wpn_sherman']) }],
    ['m2_halftrack', 'M2ハーフトラック', 'logistics', 3, { owner: 'US', softAttack: 7, hardAttack: 3, airAttack: 4, armor: 3, speedMul: 1.55, towCap: 2, note: '兵員輸送・砲牽引用ハーフトラック', build: mkGroundBuild(1941, 6, 24, [108, 152, 142], [36, 51, 47], 'us_wpn_m2_halftrack', [263,1940,240,2,7,'us_sci_base_eng']) }],
    ['jeep_willys', 'ジープ', 'logistics', 1, { owner: 'US', softAttack: 2, speedMul: 2.0, towCap: 1, note: '偵察・連絡・軽牽引の万能四輪駆動車', build: mkGroundBuild(1941, 16, 12, [45, 82, 68], [15, 27, 23], 'us_wpn_jeep_willys', [264,1940,210,2,0,'us_sci_base_eng']) }],
    ['cckw_truck', 'GMC CCKW 2.5tトラック', 'logistics', 2, { owner: 'US', speedMul: 1.85, towCap: 3, note: '何でも積んでどこへでも行く、米軍輸送の主力トラック。弾薬も食料も負傷者も、この荷台が運んだ。', build: mkGroundBuild(1941, 12, 15, [72, 112, 96], [24, 37, 32], 'us_wpn_cckw_truck', [265,1940,210,2,1,'us_sci_base_eng']) }],
    ['dodge_wc', 'ダッジWCシリーズ', 'logistics', 2, { owner: 'US', softAttack: 2, speedMul: 1.9, towCap: 2, note: '兵員や武器を運ぶ、四輪駆動の汎用車両。救急車や指揮車にも姿を変え、日常の足として戦線を回した。', build: mkGroundBuild(1941, 12, 15, [72, 112, 96], [24, 37, 32], 'us_wpn_dodge_wc', [266,1940,180,2,2,'us_wpn_jeep_willys']) }],
    ['dukw', 'DUKW水陸両用トラック', 'logistics', 3, { owner: 'US', softAttack: 3, armor: 1, speedMul: 1.35, towCap: 2, note: '2.5t積載の水陸両用輸送車。揚陸補給の主力', build: mkGroundBuild(1942, 8, 21, [108, 152, 142], [36, 51, 47], 'us_wpn_dukw', [267,1941,240,3,3,'us_amphib_doctrine_dev']) }],
    ['m6_tractor', 'M6高速牽引車', 'logistics', 3, { owner: 'US', softAttack: 2, armor: 2, speedMul: 1.35, towCap: 4, note: '重砲を引くためだけに造られた装軌式高速牽引車。砲そのものより目立たないが、重砲兵の足回りを支えた。', build: mkGroundBuild(1943, 6, 24, [108, 152, 142], [36, 51, 47], 'us_wpn_m6_tractor', [268,1942,240,3,4,'us_sci_base_eng']) }],
    ['lvt2', 'LVT-2水陸両用車', 'landingCraft', 3, { owner: 'US', softAttack: 5, hardAttack: 2, armor: 2, speedMul: 0.8, note: 'LVT-1改良型。兵員約24名を運搬', build: mkGroundBuild(1942, 6, 24, [108, 152, 142], [36, 51, 47], 'us_wpn_lvt2', [269,1941,240,3,5,'us_amphib_doctrine_dev']) }],
    ['lvt3', 'LVT-3水陸両用車', 'landingCraft', 3, { owner: 'US', softAttack: 6, hardAttack: 3, armor: 3, speedMul: 0.8, note: '機関配置を改めて後部ランプを設け、1945年沖縄で初投入された水陸両用車', build: mkGroundBuild(1944, 6, 24, [142, 192, 196], [47, 64, 65], 'us_wpn_lvt3', [270,1943,270,4,6,'us_lvta_lst_mass']) }],
    ['lvta1', 'LVT(A)-1水陸両用戦車', 'landingCraft', 3, { owner: 'US', softAttack: 10, hardAttack: 8, armor: 4, speedMul: 0.8, note: '水陸両用輸送車に軽戦車の砲塔を載せた水陸両用戦車。海から上がる上陸部隊と一緒に、火力支援を行う想定だった。', build: mkGroundBuild(1943, 6, 27, [142, 192, 196], [47, 64, 65], 'us_wpn_lvta1', [271,1942,270,3,7,'us_lvta_lst_mass']) }],
    ['lvta4', 'LVT(A)-4水陸両用戦車', 'landingCraft', 3, { owner: 'US', softAttack: 15, hardAttack: 6, armor: 4, speedMul: 0.8, note: '75mm榴弾砲搭載の火力支援型水陸両用戦車', build: mkGroundBuild(1944, 6, 27, [142, 192, 196], [47, 64, 65], 'us_wpn_lvta4', [272,1943,270,4,0,'us_wpn_lvta1']) }],
    ['lcp_landing_craft', 'LCP／LCPR上陸用舟艇', 'landingCraft', 2, { owner: 'US', softAttack: 2, speedMul: 0.8, note: '前扉のない初期の上陸用舟艇で、兵士は舷側を乗り越えて浜へ降りた。後の名艇が生まれる前の過渡期の一隻だ。', build: mkGroundBuild(1940, 8, 18, [72, 112, 96], [24, 37, 32], 'us_wpn_lcp_landing_craft', [273,1939,210,2,1,'us_amphib_doctrine_dev']) }],
    ['lcs_support_craft', 'LCS(L)支援舟艇', 'landingCraft', 3, { owner: 'US', softAttack: 12, hardAttack: 6, airAttack: 10, coastalAttack: 6, armor: 3, speedMul: 0.85, note: '40mm・20mm・ロケット装備の火力支援舟艇', build: mkGroundBuild(1944, 4, 30, [142, 192, 196], [47, 64, 65], 'us_wpn_lcs_support_craft', [274,1943,270,4,2,'us_lvta_lst_mass']) }],
    // === 中華民国軍（国民党軍）: 国内生産系と輸入系。輸入装備はlot小・工期長で調達ペースを絞る（総数上限の近似） ===
    ['cn_zb26_lmg', 'ZB26軽機関銃', 'infantryWeapon', 1, { owner: 'CN', softAttack: 4, defense: 5, speedMul: 1.0, note: '1934年制式の主力軽機関銃・輸入と国内コピー', procurement: { mode: 'domestic', supplier: '国内兵工廠（捷克式コピー）', from: [1935, 1], weight: 3 }, build: mkGroundBuild(1935, 8, 18, [40, 70, 60], [12, 22, 20]) }],
    ['cn_type24_hmg', '二四式重機関銃', 'infantryWeapon', 1, { owner: 'CN', softAttack: 6, defense: 8, speedMul: 1.0, note: '7.92mm水冷式・ベルト給弾、MG08コピーの重機関銃・1935年生産開始', procurement: { mode: 'domestic', supplier: '国内兵工廠', from: [1935, 1], weight: 3 }, build: mkGroundBuild(1935, 8, 18, [45, 80, 70], [15, 25, 25]) }],
    ['cn_75mm_mountain', 'ボフォース75mm山砲', 'artillery', 2, { owner: 'CN', softAttack: 10, hardAttack: 4, coastalAttack: 5, towWeight: 1, speedMul: 0.85, note: '中央軍砲兵連隊の主力山砲・分解搬送可', procurement: { mode: 'import', supplier: 'スウェーデン輸入＋国内コピー（山砲）', from: [1935, 1], until: [1938, 12], weight: 2, totalCap: 140, domesticCopy: true, domesticFrom: [1937, 1], domesticCap: 120 }, build: mkGroundBuild(1935, 5, 24, [55, 95, 80], [18, 30, 28]) }],
    ['cn_105mm_lefh18', '10.5cm榴弾砲 leFH18', 'artillery', 3, { owner: 'CN', softAttack: 14, hardAttack: 6, coastalAttack: 8, towWeight: 2, speedMul: 0.85, note: 'ドイツ製軽榴弾砲・砲兵第11/13連隊（1936〜38年約40門）', procurement: { mode: 'import', supplier: 'ドイツ', from: [1936, 1], until: [1938, 6], weight: 1, totalCap: 44 }, build: mkGroundBuild(1936, 4, 22, [85, 135, 120], [28, 44, 40]) }],
    ['cn_75mm_aa', 'ボフォース75mm高射砲 M1929', 'antiAir', 2, { owner: 'CN', airAttack: 13, softAttack: 8, hardAttack: 7, coastalAttack: 6, towWeight: 2, speedMul: 0.85, note: '1937年28門納入・南京/重慶等の都市防空', procurement: { mode: 'import', supplier: 'スウェーデン（ボフォース）', from: [1937, 1], until: [1938, 12], weight: 1, totalCap: 32 }, build: mkGroundBuild(1937, 4, 24, [90, 140, 125], [30, 45, 42]) }],
    ['cn_vickers_6ton', 'ヴィッカース6トン戦車', 'armor', 3, { owner: 'CN', softAttack: 10, hardAttack: 8, armor: 3, speedMul: 0.95, note: '47mm砲搭載・1935〜36年20両輸入、上海戦投入', procurement: { mode: 'import', supplier: '英国（ヴィッカース）', from: [1935, 1], until: [1936, 12], weight: 1, totalCap: 20 }, build: mkGroundBuild(1935, 4, 30, [110, 110, 150], [35, 35, 50]) }],
    ['cn_vickers_amphibious', 'ヴィッカース水陸両用戦車', 'armor', 2, { owner: 'CN', softAttack: 6, hardAttack: 3, armor: 2, speedMul: 0.95, note: '機関銃のみ・1935年29両納入、第1戦車大隊', procurement: { mode: 'import', supplier: '英国（ヴィッカース）', from: [1935, 1], until: [1936, 12], weight: 1, totalCap: 29 }, build: mkGroundBuild(1935, 4, 30, [95, 85, 125], [30, 28, 42]) }],
    ['cn_carden_loyd', 'カーデン・ロイド豆戦車', 'armor', 2, { owner: 'CN', softAttack: 5, hardAttack: 2, armor: 2, speedMul: 0.95, note: '1929年に24両購入された英国製機関銃豆戦車', procurement: { mode: 'import', supplier: '英国', from: [1935, 1], until: [1936, 12], weight: 1, totalCap: 24 }, build: mkGroundBuild(1935, 4, 27, [85, 75, 110], [28, 25, 37]) }],
    ['cn_panzer1', 'I号戦車 Ausf.A', 'armor', 2, { owner: 'CN', softAttack: 6, hardAttack: 3, armor: 3, speedMul: 0.95, note: '1937年15両輸入・南京第3戦車大隊', procurement: { mode: 'import', supplier: 'ドイツ', from: [1937, 6], until: [1938, 6], weight: 1, totalCap: 15 }, build: mkGroundBuild(1937, 3, 30, [100, 90, 135], [33, 30, 45]) }],
    ['cn_cv35', 'CV-35豆戦車（フィアット）', 'armor', 2, { owner: 'CN', softAttack: 5, hardAttack: 2, armor: 2, speedMul: 0.95, note: 'イタリア製豆戦車・南京配備20両', procurement: { mode: 'import', supplier: 'イタリア', from: [1937, 1], until: [1938, 6], weight: 1, totalCap: 20 }, build: mkGroundBuild(1937, 4, 27, [85, 75, 110], [28, 25, 37]) }],
    ['cn_t26', 'T-26軽戦車（ソ連供与）', 'armor', 3, { owner: 'CN', softAttack: 11, hardAttack: 7, armor: 3, speedMul: 0.95, note: '1938年82両供与・第200師の基幹', procurement: { mode: 'aid', supplier: 'ソ連供与', from: [1938, 3], until: [1941, 6], routes: ['aid_northwest'], weight: 2, totalCap: 82 }, build: mkGroundBuild(1938, 6, 36, [120, 120, 160], [40, 40, 53]) }],
    ['cn_ba_armored_car', 'BA-10/20装甲車（ソ連供与）', 'armor', 2, { owner: 'CN', softAttack: 8, hardAttack: 7, armor: 3, speedMul: 0.95, note: '45mm砲搭載BA-10含む・第200師装甲車連隊', procurement: { mode: 'aid', supplier: 'ソ連供与', from: [1938, 1], until: [1941, 6], routes: ['aid_northwest'], weight: 1, totalCap: 50 }, build: mkGroundBuild(1938, 4, 30, [100, 95, 135], [33, 32, 45]) }],
    ['cn_45mm_at', '45mm対戦車砲（ソ連供与）', 'artillery', 1, { owner: 'CN', softAttack: 5, hardAttack: 11, towWeight: 1, speedMul: 0.85, note: 'ソ連から遠路運ばれてきた対戦車砲が、中国軍の陣地に据えられた。日本軍の軽戦車に対しても、従来の小口径砲より余裕を持って対抗できる火力だった。', procurement: { mode: 'aid', supplier: 'ソ連供与', from: [1938, 1], until: [1941, 6], routes: ['aid_northwest'], weight: 2, totalCap: 160 }, build: mkGroundBuild(1938, 6, 21, [60, 100, 85], [20, 33, 28]) }],
    ['cn_76mm_field', '76mm野砲（ソ連供与）', 'artillery', 2, { owner: 'CN', softAttack: 11, hardAttack: 5, coastalAttack: 6, towWeight: 1, speedMul: 0.85, note: '1938年以降ソ連供与の師団野砲', procurement: { mode: 'aid', supplier: 'ソ連供与', from: [1938, 1], until: [1941, 6], routes: ['aid_northwest'], weight: 2, totalCap: 200 }, build: mkGroundBuild(1938, 6, 24, [70, 115, 100], [23, 38, 33]) }],
    ['cn_122mm_howitzer', '122mm榴弾砲（ソ連供与）', 'artillery', 3, { owner: 'CN', softAttack: 16, hardAttack: 7, coastalAttack: 9, towWeight: 2, speedMul: 0.85, note: '1938年以降ソ連供与の軍団重榴弾砲', procurement: { mode: 'aid', supplier: 'ソ連供与', from: [1938, 1], until: [1941, 6], routes: ['aid_northwest'], weight: 1, totalCap: 80 }, build: mkGroundBuild(1938, 4, 30, [90, 140, 130], [30, 46, 43]) }],
    ['cn_76mm_aa', '76mm高射砲（ソ連供与）', 'antiAir', 2, { owner: 'CN', airAttack: 14, softAttack: 8, hardAttack: 7, coastalAttack: 6, towWeight: 2, speedMul: 0.85, note: '1938年以降ソ連供与・重慶等の都市防空', procurement: { mode: 'aid', supplier: 'ソ連供与', from: [1938, 1], until: [1941, 6], routes: ['aid_northwest'], weight: 1, totalCap: 60 }, build: mkGroundBuild(1938, 4, 27, [85, 135, 120], [28, 45, 40]) }],
    ['cn_maxim_hmg', 'マキシム重機関銃（ソ連供与）', 'infantryWeapon', 1, { owner: 'CN', softAttack: 6, defense: 8, speedMul: 1.0, note: '1938年以降ソ連供与の水冷重機関銃', procurement: { mode: 'aid', supplier: 'ソ連供与', from: [1938, 1], until: [1941, 6], routes: ['aid_northwest'], weight: 2, totalCap: 400 }, build: mkGroundBuild(1938, 8, 18, [45, 80, 70], [15, 25, 25]) }],
    ['cn_su_truck', '輸入軍用トラック（ソ連供与）', 'logistics', 2, { owner: 'CN', speedMul: 1.8, towCap: 2, note: '西北ルート経由のソ連供与トラック（ZIS-5等）', procurement: { mode: 'aid', supplier: 'ソ連供与', from: [1938, 1], until: [1941, 6], routes: ['aid_northwest'], weight: 2, totalCap: 400 }, build: mkGroundBuild(1938, 6, 24, [90, 50, 110], [30, 15, 37]) }],
    ['cn_m4_sherman', 'M4中戦車（米供与）', 'armor', 5, { owner: 'CN', softAttack: 20, hardAttack: 22, armor: 14, speedMul: 0.95, note: '1944年からレンドリースで渡り、インド・ビルマの中国軍装甲部隊が運用した中戦車', procurement: { mode: 'aid', supplier: '米供与（レンドリース）', from: [1944, 1], routes: ['aid_burma_road'], weight: 1, totalCap: 60, burmaIndiaOnly: true, heavy: true }, build: mkGroundBuild(1944, 4, 36, [150, 165, 210], [50, 55, 75]) }],
    ['cn_60mm_mortar', '三一式60mm迫撃砲', 'artillery', 1, { owner: 'CN', softAttack: 5, defense: 4, towWeight: 0, speedMul: 0.85, note: '1942年〜国内最量産の歩兵迫撃砲', procurement: { mode: 'domestic', supplier: '国内兵工廠', from: [1942, 1], weight: 3 }, build: mkGroundBuild(1942, 8, 18, [35, 65, 50], [12, 22, 17]) }],
    ['cn_75mm_pack_howitzer', 'M1 75mm山砲（米供与）', 'artillery', 2, { owner: 'CN', softAttack: 10, hardAttack: 4, coastalAttack: 5, towWeight: 1, speedMul: 0.85, note: 'レンドリース山砲・主にビルマ/インドの中国軍部隊', procurement: { mode: 'aid', supplier: '米供与（レンドリース）', from: [1942, 1], routes: ['aid_burma_road', 'aid_hump_airlift'], weight: 2, totalCap: 240, burmaIndiaOnly: true }, build: mkGroundBuild(1942, 6, 27, [80, 120, 110], [27, 40, 37]) }],
    ['cn_m3_stuart', 'M3軽戦車（米供与）', 'armor', 3, { owner: 'CN', softAttack: 13, hardAttack: 11, armor: 7, speedMul: 0.95, note: '1943年〜レンドリース・ビルマ戦線の中国軍装甲部隊', procurement: { mode: 'aid', supplier: '米供与（レンドリース）', from: [1943, 1], routes: ['aid_burma_road'], weight: 1, totalCap: 120, burmaIndiaOnly: true, heavy: true }, build: mkGroundBuild(1943, 4, 36, [130, 135, 180], [43, 45, 60]) }],
    ['cn_import_truck', '輸入軍用トラック', 'logistics', 2, { owner: 'CN', speedMul: 1.8, towCap: 2, note: '国内生産なし・独ソ米からの輸入に依存', procurement: { mode: 'import', supplier: 'ドイツ／米国等', from: [1935, 1], until: [1941, 12], weight: 2, totalCap: 600 }, build: mkGroundBuild(1935, 6, 24, [90, 50, 110], [30, 15, 37]) }],
    ['cn_152mm_coastal', '15.2cm沿岸砲（要塞砲）', 'coastalArtillery', 4, { owner: 'CN', needsEmplacement: true, softAttack: 12, hardAttack: 12, coastalAttack: 20, towWeight: 3, speedMul: 0.85, note: '呉淞・江陰・虎門要塞に据えられた新旧混在の沿岸砲', procurement: { mode: 'domestic', supplier: '既存要塞砲（新規生産なし）', from: [1935, 1] } }],
    ['cn_203mm_coastal', '20.3cm沿岸砲（要塞重砲）', 'coastalArtillery', 6, { owner: 'CN', needsEmplacement: true, softAttack: 15, hardAttack: 18, coastalAttack: 28, towWeight: 5, speedMul: 0.85, note: '長江要塞に据えられた口径・年代不統一の重沿岸砲', procurement: { mode: 'domestic', supplier: '既存要塞砲（新規生産なし）', from: [1935, 1] } }],
    // === 共産党軍（紅軍・八路軍・新四軍）: 軽装備のみ。戦車・高射砲・対戦車砲・トラックは原則なし ===
    ['ccp_rifle_set', '雑式小銃・手榴弾セット', 'infantryWeapon', 1, { owner: 'CCP', softAttack: 2, defense: 3, speedMul: 1.0, note: '漢陽88・三八式鹵獲等混在、口径不統一・辺区兵工廠の手榴弾', procurement: { mode: 'domestic', supplier: '辺区兵工廠・鹵獲混在', from: [1935, 1], weight: 3 }, build: mkGroundBuild(1935, 12, 20, [25, 45, 35], [8, 15, 12]) }],
    ['ccp_lmg', '軽機関銃（ZB26/DP・鹵獲）', 'infantryWeapon', 1, { owner: 'CCP', softAttack: 3, defense: 4, speedMul: 1.0, note: '鹵獲した軽機関銃が一挺あるだけで、待ち伏せの迫力はまるで違った。共産党軍ではそれほど貴重な火器だった。', procurement: { mode: 'capture', supplier: '鹵獲・限定的供与', from: [1935, 1], weight: 2 }, build: mkGroundBuild(1935, 4, 30, [45, 70, 60], [15, 23, 20]) }],
    ['ccp_hmg', '重機関銃（二四式等・少数）', 'infantryWeapon', 1, { owner: 'CCP', softAttack: 5, defense: 7, speedMul: 1.0, note: '数えるほどしかない重機関銃は、部隊にとって切り札そのもの。どこに据えるかで、その日の戦い方が決まった。', procurement: { mode: 'capture', supplier: '鹵獲', from: [1935, 1], weight: 1 }, build: mkGroundBuild(1935, 2, 36, [55, 85, 75], [18, 28, 25]) }],
    ['ccp_82mm_mortar', '迫撃砲（自製・鹵獲81/82mm）', 'artillery', 1, { owner: 'CCP', softAttack: 7, defense: 5, towWeight: 0, speedMul: 0.85, note: '貴重な支援火器・水平射撃でトーチカ攻撃も', procurement: { mode: 'domestic', supplier: '辺区兵工廠自製・鹵獲', from: [1935, 1], weight: 2 }, build: mkGroundBuild(1935, 4, 30, [40, 75, 55], [13, 25, 18]) }],
    ['ccp_mountain_gun', '山砲・歩兵砲（鹵獲・少数）', 'artillery', 2, { owner: 'CCP', softAttack: 8, hardAttack: 3, coastalAttack: 3, towWeight: 1, speedMul: 0.85, note: '工場で作られた砲ではなく、戦場で奪い取った山砲や歩兵砲が頼りだった。砲弾も鹵獲品次第という綱渡りの中で、山道を担ぎ上げて撃つ一発が貴重だった。', procurement: { mode: 'capture', supplier: '鹵獲', from: [1937, 1], weight: 1 }, build: mkGroundBuild(1937, 2, 45, [70, 110, 95], [23, 37, 32]) }],
    ['ccp_cavalry', '騎兵小部隊', 'infantryWeapon', 1, { owner: 'CCP', softAttack: 5, defense: 3, speedMul: 1.35, note: '偵察・連絡・追撃用小部隊。小銃中心で重火器は乏しい', procurement: { mode: 'domestic', supplier: '国内編成', from: [1935, 1], weight: 1 }, build: mkGroundBuild(1935, 4, 24, [40, 55, 55], [13, 18, 18]) }],
    ['ccp_pack_horse', '駄馬・担架輸送', 'logistics', 1, { owner: 'CCP', speedMul: 1.15, towCap: 1, note: '燃料不要の駄載輸送・人力輸送が主体', procurement: { mode: 'domestic', supplier: '現地徴発・自製', from: [1935, 1], weight: 2 }, build: mkGroundBuild(1935, 10, 18, [25, 15, 35], [8, 5, 12]) }],
    // === 英蘭仏 太平洋・東南アジア派遣陸上装備（2026-12-16追加、minYear=派遣・配備開始年） ===
    ["uk_lee_enfield_set", "リー・エンフィールド小銃装備セット", "infantryWeapon", 1, { owner: "UK", softAttack: 4, defense: 4, speedMul: 1, note: "No.1 Mk III*を中核とする歩兵分隊装備。インド・マレー・ビルマの標準小銃", build: mkGroundBuild(1935, 20, 12, [35, 60, 50], [12, 20, 17]) }],
    ["uk_lee_enfield_no4_set", "リー・エンフィールドNo.4装備セット", "infantryWeapon", 1, { owner: "UK", softAttack: 4, defense: 5, speedMul: 1, note: "照準器改良型No.4を中核とする分隊装備。ビルマの英軍部隊に配備", build: mkGroundBuild(1943, 20, 12, [42, 72, 60], [14, 24, 20]) }],
    ["uk_bren_lmg", "ブレン軽機関銃", "infantryWeapon", 1, { owner: "UK", softAttack: 5, defense: 6, speedMul: 1, note: "分隊の火力を担う英軍の軽機関銃で、上に突き出た弾倉がひと目で分かる。歩兵が地に伏せて撃つ、その真ん中にいつもこの銃があった。", build: mkGroundBuild(1937, 12, 15, [48, 85, 72], [16, 29, 24]) }],
    ["uk_vickers_mmg", "ヴィッカース重機関銃", "infantryWeapon", 1, { owner: "UK", softAttack: 6, defense: 8, speedMul: 1, note: "水冷持続射撃の重機関銃。マレー・ビルマ・香港の機関銃大隊装備", build: mkGroundBuild(1935, 12, 15, [50, 88, 75], [17, 30, 26]) }],
    ["uk_lewis_lmg", "ルイス軽機関銃", "infantryWeapon", 1, { owner: "UK", softAttack: 5, defense: 5, speedMul: 1, note: "1935年英印軍・植民地部隊の軽機関銃", build: mkGroundBuild(1935, 12, 12, [38, 68, 58], [13, 23, 19]) }],
    ["uk_45in_howitzer", "BL 4.5インチ榴弾砲", "artillery", 2, { owner: "UK", softAttack: 12, hardAttack: 5, coastalAttack: 6, towWeight: 1, speedMul: 0.85, note: "1935年英印軍師団砲兵の榴弾砲", build: mkGroundBuild(1935, 6, 18, [60, 105, 88], [20, 35, 30]) }],
    ["uk_vickers_berthier", "ヴィッカース＝ベルティエ軽機関銃", "infantryWeapon", 1, { owner: "UK", softAttack: 5, defense: 5, speedMul: 1, note: "インド生産の軽機関銃。インド軍標準LMG", build: mkGroundBuild(1935, 12, 15, [45, 80, 68], [15, 27, 23]) }],
    ["uk_sten_smg", "ステン短機関銃", "infantryWeapon", 1, { owner: "UK", softAttack: 5, defense: 4, speedMul: 1, note: "鋼管とプレス部品で量産された英軍短機関銃。ビルマのチンディットにも配備", build: mkGroundBuild(1943, 12, 12, [40, 70, 60], [14, 24, 20]) }],
    ["uk_thompson_smg", "トンプソン短機関銃", "infantryWeapon", 1, { owner: "UK", softAttack: 6, defense: 3, speedMul: 1, note: "ビルマ・チンディット1943〜44年に配備", build: mkGroundBuild(1943, 10, 15, [58, 92, 78], [14, 24, 20]) }],
    ["uk_piat", "PIAT対戦車擲弾発射器", "infantryWeapon", 1, { owner: "UK", softAttack: 4, hardAttack: 8, defense: 4, speedMul: 1, note: "成形炸薬弾の歩兵対戦車兵器。ビルマ1944〜45年", build: mkGroundBuild(1944, 12, 15, [46, 80, 68], [16, 27, 23]) }],
    ["uk_boys_at", "ボーイズ対戦車ライフル", "infantryWeapon", 1, { owner: "UK", softAttack: 3, hardAttack: 5, defense: 4, speedMul: 1, note: "マレー・ビルマ1941〜42年の歩兵対戦車兵器", build: mkGroundBuild(1937, 12, 15, [46, 80, 68], [16, 27, 23]) }],
    ["uk_2in_mortar", "2インチ迫撃砲", "artillery", 1, { owner: "UK", softAttack: 6, defense: 5, towWeight: 0, speedMul: 0.85, note: "小隊支援火器。マレー・ビルマに配備", build: mkGroundBuild(1938, 10, 15, [40, 72, 60], [14, 24, 20]) }],
    ["uk_3in_mortar", "3インチ迫撃砲", "artillery", 1, { owner: "UK", softAttack: 9, hardAttack: 2, defense: 6, towWeight: 0, speedMul: 0.85, note: "分解して背負い、ジャングルの斜面でも組み立てられる迫撃砲は、英国歩兵大隊が自前で呼べる火力だった。", build: mkGroundBuild(1935, 8, 18, [48, 85, 72], [16, 29, 24]) }],
    ["uk_42in_mortar", "4.2インチ迫撃砲", "artillery", 2, { owner: "UK", softAttack: 12, hardAttack: 3, defense: 6, speedMul: 0.85, towWeight: 1, note: "ビルマ1944〜45年の重迫撃砲中隊装備", build: mkGroundBuild(1944, 6, 21, [70, 115, 95], [14, 24, 20]) }],
    ["uk_18pdr", "18ポンド野砲", "artillery", 2, { owner: "UK", softAttack: 11, hardAttack: 5, coastalAttack: 6, speedMul: 0.85, towWeight: 1, note: "前大戦の面影を残す野砲は、インドやマレーの砲兵連隊でなお現役として列に並んでいた。", build: mkGroundBuild(1935, 8, 18, [60, 102, 86], [20, 35, 29]) }],
    ["uk_18_25pdr", "18/25ポンド砲", "artillery", 2, { owner: "UK", softAttack: 12, hardAttack: 6, coastalAttack: 6, speedMul: 0.85, towWeight: 1, note: "マレー1941〜42年の過渡期主力野砲", build: mkGroundBuild(1938, 8, 18, [62, 106, 90], [21, 36, 31]) }],
    ["uk_25pdr", "25ポンド砲", "artillery", 2, { owner: "UK", softAttack: 14, hardAttack: 7, coastalAttack: 7, speedMul: 0.85, towWeight: 1, note: "マレー・ビルマ1941〜45年の師団砲兵絶対的主力", build: mkGroundBuild(1940, 8, 18, [66, 112, 94], [22, 38, 32]) }],
    ["uk_37in_mountain", "3.7インチ山砲", "artillery", 2, { owner: "UK", softAttack: 10, hardAttack: 4, coastalAttack: 5, speedMul: 0.85, towWeight: 1, note: "インド北西辺境・ビルマ山岳の分解運搬山砲", build: mkGroundBuild(1935, 8, 18, [60, 102, 86], [20, 35, 29]) }],
    ["uk_55in_gun", "5.5インチ中砲", "artillery", 3, { owner: "UK", softAttack: 18, hardAttack: 9, coastalAttack: 10, towWeight: 2, speedMul: 0.85, note: "ビルマ1944〜45年の軍団砲兵主力", build: mkGroundBuild(1942, 6, 24, [95, 155, 130], [32, 53, 44]) }],
    ["uk_37in_aa", "3.7インチ高射砲", "antiAir", 3, { owner: "UK", airAttack: 19, softAttack: 9, coastalAttack: 8, defense: 6, towWeight: 2, speedMul: 0.85, note: "シンガポール・ビルマ・インドの重高射主力", build: mkGroundBuild(1938, 6, 24, [112, 178, 150], [38, 61, 51]) }],
    ["uk_bofors_40mm", "ボフォース40mm機関砲（英仕様）", "antiAir", 2, { owner: "UK", airAttack: 16, softAttack: 7, coastalAttack: 5, defense: 6, speedMul: 0.85, towWeight: 1, note: "マレー・ビルマの軽高射主力（英仕様は1939年から配備）", build: mkGroundBuild(1939, 8, 18, [75, 130, 110], [26, 44, 37]) }],
    ["uk_oerlikon_20mm", "エリコン／ポールステン20mm機関砲", "antiAir", 1, { owner: "UK", airAttack: 10, softAttack: 5, defense: 5, speedMul: 0.85, towWeight: 1, note: "ビルマ1944〜45年の軽高射機関砲", build: mkGroundBuild(1942, 8, 18, [58, 98, 82], [20, 33, 28]) }],
    ["uk_2pdr_at", "2ポンド対戦車砲", "artillery", 1, { owner: "UK", softAttack: 5, hardAttack: 9, defense: 5, speedMul: 0.85, towWeight: 1, note: "マレー・ビルマ1941〜42年の対戦車主力", build: mkGroundBuild(1936, 8, 18, [58, 98, 82], [20, 33, 28]) }],
    ["uk_6pdr_at", "6ポンド対戦車砲", "artillery", 2, { owner: "UK", softAttack: 6, hardAttack: 16, defense: 5, speedMul: 0.85, towWeight: 1, note: "ビルマ1943〜45年の対戦車砲", build: mkGroundBuild(1942, 8, 21, [76, 126, 105], [26, 43, 36]) }],
    ["uk_17pdr_at", "17ポンド対戦車砲", "artillery", 3, { owner: "UK", softAttack: 8, hardAttack: 24, defense: 5, towWeight: 2, speedMul: 0.85, note: "ビルマ1944〜45年に数量限定で配備された重対戦車砲", build: mkGroundBuild(1944, 6, 24, [100, 162, 136], [34, 55, 46]) }],
    ["uk_15in_coastal", "BL 15インチ沿岸砲", "coastalArtillery", 6, { owner: "UK", softAttack: 18, hardAttack: 22, coastalAttack: 44, towWeight: 5, speedMul: 0.85, needsEmplacement: true, note: "シンガポール・ジョホール砲台の要塞砲", build: mkGroundBuild(1935, 2, 45, [248, 340, 310], [84, 116, 105]) }],
    ["uk_92in_coastal", "BL 9.2インチ沿岸砲", "coastalArtillery", 5, { owner: "UK", softAttack: 15, hardAttack: 16, coastalAttack: 30, towWeight: 4, speedMul: 0.85, needsEmplacement: true, note: "シンガポール・香港・コロンボ要塞の沿岸砲", build: mkGroundBuild(1935, 3, 36, [176, 248, 226], [60, 84, 77]) }],
    ["uk_6in_coastal", "BL 6インチ沿岸砲", "coastalArtillery", 4, { owner: "UK", softAttack: 12, hardAttack: 11, coastalAttack: 22, towWeight: 3, speedMul: 0.85, needsEmplacement: true, note: "シンガポール・香港・ペナン・トリンコマリーの沿岸砲", build: mkGroundBuild(1935, 4, 30, [118, 172, 156], [40, 58, 53]) }],
    ["uk_light_tank_mk6", "軽戦車Mk V／VIB", "armor", 2, { owner: "UK", softAttack: 7, hardAttack: 4, armor: 3, speedMul: 0.95, note: "インド1938〜42年に配備された軽戦車", build: mkGroundBuild(1937, 6, 18, [88, 112, 126], [30, 38, 43]) }],
    ["uk_valentine_3", "ヴァレンタインIII歩兵戦車", "armor", 4, { owner: "UK", softAttack: 10, hardAttack: 9, armor: 11, speedMul: 0.95, note: "インド第50戦車旅団。アラカン1943年ドンバイク攻撃に参加", build: mkGroundBuild(1941, 6, 24, [124, 146, 178], [42, 50, 61]) }],
    ["uk_stuart_1", "スチュアートI（M3）英仕様", "armor", 3, { owner: "UK", softAttack: 13, hardAttack: 11, armor: 7, speedMul: 0.95, note: "ビルマ1942年第7機甲旅団の主力軽戦車", build: mkGroundBuild(1941, 6, 24, [130, 150, 185], [44, 51, 63]) }],
    ["uk_stuart_5", "スチュアートIII／V英仕様", "armor", 3, { owner: "UK", softAttack: 13, hardAttack: 11, armor: 8, speedMul: 0.95, note: "ビルマ1943〜45年の偵察・歩兵直協軽戦車", build: mkGroundBuild(1942, 6, 24, [135, 160, 195], [46, 54, 66]) }],
    ["uk_lee_grant", "リーI／グラントI（M3）英仕様", "armor", 5, { owner: "UK", softAttack: 18, hardAttack: 16, armor: 11, speedMul: 0.95, note: "ビルマ1944〜45年インパール・メイクテーラの主力中戦車", build: mkGroundBuild(1942, 6, 24, [146, 162, 206], [50, 55, 70]) }],
    ["uk_sherman_5", "シャーマンII／III／V英仕様", "armor", 5, { owner: "UK", softAttack: 20, hardAttack: 22, armor: 14, speedMul: 0.95, note: "ビルマ1944〜45年アラカン・ラングーン進攻の主力中戦車", build: mkGroundBuild(1943, 6, 24, [150, 165, 210], [51, 56, 71]) }],
    ["uk_priest_sp", "105mm自走砲プリースト（M7）", "armor", 4, { owner: "UK", softAttack: 20, hardAttack: 9, coastalAttack: 8, armor: 7, speedMul: 0.95, note: "ビルマ1945年メイクテーラ・ペグーの自走野砲", build: mkGroundBuild(1945, 6, 24, [135, 160, 195], [46, 54, 66]) }],
    ["uk_universal_carrier", "ユニバーサル・キャリア", "armor", 2, { owner: "UK", softAttack: 6, hardAttack: 3, armor: 2, defense: 5, speedMul: 0.95, note: "マレー・ビルマの歩兵輸送・偵察主力装軌車両", build: mkGroundBuild(1940, 8, 18, [68, 90, 102], [23, 31, 35]) }],
    ["uk_morris_cs9_ac", "モリスCS9軽装甲車", "armor", 2, { owner: "UK", softAttack: 6, hardAttack: 4, armor: 2, speedMul: 0.95, note: "マレー1941〜42年の軽装甲車", build: mkGroundBuild(1937, 6, 18, [88, 112, 126], [30, 38, 43]) }],
    ["uk_marmon_herrington_ac", "マーモン・ヘリントン装甲車", "armor", 2, { owner: "UK", softAttack: 6, hardAttack: 4, armor: 3, speedMul: 0.95, note: "マレー・ビルマ・インド1941〜43年の装甲車", build: mkGroundBuild(1940, 6, 18, [88, 112, 126], [30, 38, 43]) }],
    ["uk_humber_ac", "ハンバー装甲車", "armor", 2, { owner: "UK", softAttack: 7, hardAttack: 5, armor: 3, speedMul: 0.95, note: "ビルマ1943〜45年の装甲車", build: mkGroundBuild(1942, 6, 21, [92, 116, 132], [31, 39, 45]) }],
    ["uk_daimler_ac", "ダイムラー装甲車", "armor", 2, { owner: "UK", softAttack: 7, hardAttack: 8, armor: 3, speedMul: 0.95, note: "2ポンド砲搭載。ビルマ1944〜45年の偵察装甲車", build: mkGroundBuild(1944, 6, 21, [92, 116, 132], [31, 39, 45]) }],
    ["uk_staghound_ac", "スタッグハウンド装甲車", "armor", 3, { owner: "UK", softAttack: 9, hardAttack: 9, armor: 5, speedMul: 0.95, note: "インド・ビルマ1944〜45年の重装甲車", build: mkGroundBuild(1944, 6, 21, [104, 128, 146], [35, 44, 50]) }],
    ["uk_cmp_truck", "CMP軍用トラック", "logistics", 2, { owner: "UK", speedMul: 1.8, towCap: 2, note: "インド・ビルマ輸送主力（カナダ生産）", build: mkGroundBuild(1940, 12, 15, [70, 45, 90], [24, 15, 31]) }],
    ["uk_morris_quad", "モリスC8クアッド砲牽引車", "logistics", 2, { owner: "UK", speedMul: 1.6, towCap: 2, note: "ビルマ・マレーの25ポンド砲牽引車", build: mkGroundBuild(1939, 12, 15, [66, 48, 86], [22, 16, 29]) }],
    ["uk_jeep", "ウィリスMBジープ英仕様", "logistics", 1, { owner: "UK", softAttack: 2, speedMul: 2, towCap: 1, note: "航空輸送でジャングル奥地へ運ばれた英軍仕様の小型四輪駆動車", build: mkGroundBuild(1942, 16, 12, [45, 82, 68], [15, 28, 23]) }],
    ["uk_dukw", "DUKW水陸両用トラック", "logistics", 3, { owner: "UK", softAttack: 3, armor: 1, speedMul: 1.35, towCap: 2, note: "アラカン1944〜45年の水陸両用輸送車", build: mkGroundBuild(1943, 8, 21, [108, 152, 142], [37, 52, 48]) }],
    ["uk_lvt4_buffalo", "LVT-4バッファロー英仕様", "landingCraft", 3, { owner: "UK", softAttack: 6, hardAttack: 4, armor: 3, speedMul: 0.8, note: "アラカン1945年の河川横断用水陸両用装甲車", build: mkGroundBuild(1944, 6, 24, [145, 170, 205], [49, 58, 70]) }],
    ["mannlicher_m95_set", "マンナイザーM.95小銃装備セット", "infantryWeapon", 1, { owner: "NL", softAttack: 3, defense: 4, speedMul: 1, note: "KNIL標準小銃を中核とする分隊装備", build: mkGroundBuild(1935, 12, 15, [46, 80, 68], [16, 27, 23]) }],
    ["johnson_m1941_rifle_set", "ジョンソンM1941半自動小銃装備セット", "infantryWeapon", 1, { owner: "NL", softAttack: 5, defense: 4, speedMul: 1, note: "蘭印向けに発注され、陥落までに約2,000挺が送られた半自動小銃", build: mkGroundBuild(1941, 8, 18, [58, 100, 85], [12, 20, 17]) }],
    ["mp28_smg", "MP28 II短機関銃", "infantryWeapon", 1, { owner: "NL", softAttack: 5, defense: 4, speedMul: 1, note: "KNILが約2,500挺購入した下士官用短機関銃", build: mkGroundBuild(1938, 12, 12, [40, 70, 60], [14, 24, 20]) }],
    ["madsen_lmg", "マドセン軽機関銃", "infantryWeapon", 1, { owner: "NL", softAttack: 5, defense: 5, speedMul: 1, note: "蘭印専用の軽機関銃。歩兵中隊の火力中核", build: mkGroundBuild(1935, 12, 15, [45, 80, 68], [15, 27, 23]) }],
    ["vickers_m23_hmg", "ヴィッカースM23重機関銃", "infantryWeapon", 1, { owner: "NL", softAttack: 6, defense: 8, speedMul: 1, note: "水冷重機関銃。1927年からシュワルツローゼを置換", build: mkGroundBuild(1935, 12, 15, [50, 88, 75], [17, 30, 26]) }],
    ["schwarzlose_m12", "シュワルツローゼM12重機関銃", "infantryWeapon", 1, { owner: "NL", softAttack: 5, defense: 7, speedMul: 1, note: "旧式水冷重機関銃。外領・守備部隊に残存", build: mkGroundBuild(1935, 12, 15, [45, 80, 68], [15, 27, 23]) }],
    ["colt_browning_m30_127", "コルト・ブローニングM30 12.7mm重機関銃", "infantryWeapon", 1, { owner: "NL", softAttack: 7, hardAttack: 4, airAttack: 6, defense: 6, speedMul: 1, note: "1937〜38年に約170挺配備。車載対空にも使用", build: mkGroundBuild(1937, 8, 18, [58, 100, 85], [20, 34, 29]) }],
    ["stokes_brandt_81", "ストークス・ブラント81mm迫撃砲", "artillery", 1, { owner: "NL", softAttack: 8, hardAttack: 2, defense: 6, towWeight: 0, speedMul: 0.85, note: "連隊重火器中隊装備。1941年蘭印ライセンス生産", build: mkGroundBuild(1935, 8, 18, [60, 102, 86], [20, 35, 29]) }],
    ["solothurn_s18_1000", "ゾロトゥルンS18-1000 20mm対戦車銃", "infantryWeapon", 1, { owner: "NL", softAttack: 4, hardAttack: 6, defense: 4, speedMul: 1, note: "スイス製20mm対戦車銃は蘭印軍へ十分な数が届かず、大隊へ集中配備される傾向にあった。分散の理想は果たせなかった。", build: mkGroundBuild(1938, 12, 15, [46, 80, 68], [16, 27, 23]) }],
    ["krupp_75_vd", "クルップ75mm野砲", "artillery", 2, { owner: "NL", softAttack: 11, hardAttack: 5, coastalAttack: 6, speedMul: 0.85, towWeight: 1, note: "ジャワの防衛線で野砲大隊の中心に置かれたクルップ製の野砲は、植民地軍の火力そのものを映していた。", build: mkGroundBuild(1935, 8, 18, [60, 102, 86], [20, 35, 29]) }],
    ["bofors_75_m21_mountain", "ボフォース75mm山砲M21", "artillery", 2, { owner: "NL", softAttack: 10, hardAttack: 4, coastalAttack: 5, speedMul: 0.85, towWeight: 1, note: "分解して駄馬に載せ、道路のないジャワの山地へも運び込める山砲は、蘭印軍の砲兵を地形に縛らなかった。", build: mkGroundBuild(1935, 8, 18, [60, 102, 86], [20, 35, 29]) }],
    ["bofors_105_howitzer", "ボフォース105mm榴弾砲", "artillery", 3, { owner: "NL", softAttack: 14, hardAttack: 7, coastalAttack: 8, towWeight: 2, speedMul: 0.85, note: "1929年導入のKNIL重榴弾砲", build: mkGroundBuild(1935, 8, 21, [82, 136, 114], [28, 46, 39]) }],
    ["bofors_40_aa_nl", "ボフォース40mm高射機関砲（蘭仕様）", "antiAir", 2, { owner: "NL", airAttack: 16, softAttack: 7, coastalAttack: 5, defense: 6, speedMul: 0.85, towWeight: 1, note: "1941年時点で固定12門＋機動28門を配備", build: mkGroundBuild(1936, 8, 18, [75, 130, 110], [26, 44, 37]) }],
    ["bofors_80_aa", "ボフォース80mm高射砲", "antiAir", 3, { owner: "NL", airAttack: 20, softAttack: 8, coastalAttack: 7, defense: 6, towWeight: 2, speedMul: 0.85, note: "蘭印軍が80mm口径で採用したボフォース製重高射砲", build: mkGroundBuild(1936, 6, 21, [92, 150, 126], [31, 51, 43]) }],
    ["rheinmetall_20_aa", "ラインメタル20mm高射機関砲", "antiAir", 1, { owner: "NL", airAttack: 10, softAttack: 5, defense: 5, speedMul: 0.85, towWeight: 1, note: "飛行場・港湾防空用に約30門配備", build: mkGroundBuild(1936, 8, 18, [58, 98, 82], [20, 33, 28]) }],
    ["bohler_47_at", "ベーラー47mm対戦車砲", "artillery", 1, { owner: "NL", softAttack: 5, hardAttack: 11, defense: 5, speedMul: 0.85, towWeight: 1, note: "75門発注中30門到着で途絶したKNIL対戦車砲", build: mkGroundBuild(1939, 8, 21, [66, 110, 92], [22, 37, 31]) }],
    ["vickers_carden_loyd_m1936", "ヴィッカース・カーデンロイド軽戦車M1936", "armor", 2, { owner: "NL", softAttack: 6, hardAttack: 2, armor: 2, speedMul: 0.95, note: "24両受領したKNIL戦車大隊主力", build: mkGroundBuild(1937, 6, 18, [78, 100, 112], [27, 34, 38]) }],
    ["marmon_herrington_ctls", "マーモン・ハリントンCTLS軽戦車", "armor", 2, { owner: "NL", softAttack: 6, hardAttack: 3, armor: 3, speedMul: 0.95, note: "機関銃だけを頼りにする小さな軽戦車。ジャワに届いた頃には戦況が動き、訓練もままならぬまま前線へ出た。", build: mkGroundBuild(1941, 6, 18, [78, 100, 112], [27, 34, 38]) }],
    ["alvis_straussler_ac3d", "アルヴィス・シュトラウスラーAC3D装甲車", "armor", 3, { owner: "NL", softAttack: 6, hardAttack: 3, armor: 3, speedMul: 0.95, note: "蘭印軍騎兵部隊に配備された英国製装甲車。ジャワ防衛戦では日本軍の攻勢の前に多くが失われた。", build: mkGroundBuild(1938, 6, 18, [88, 112, 126], [30, 38, 43]) }],
    ["overvalwagen", "オーバーワルヴァーゲン装甲兵員輸送車", "armor", 2, { owner: "NL", softAttack: 5, hardAttack: 2, armor: 2, defense: 5, speedMul: 0.95, note: "蘭印現地生産約90両の装甲兵員輸送車", build: mkGroundBuild(1940, 8, 18, [68, 90, 102], [23, 31, 35]) }],
    ["m3a1_white_scout", "M3A1ホワイト・スカウトカー", "armor", 2, { owner: "NL", softAttack: 6, hardAttack: 3, armor: 2, speedMul: 0.95, note: "開放式の車体に機銃を載せ、道を駆けて警戒と連絡を担う装甲車。薄い装甲ゆえ、戦い方は慎重さが求められた。", build: mkGroundBuild(1941, 6, 18, [88, 112, 126], [30, 38, 43]) }],
    ["chevrolet_15t_truck", "シボレー1.5tトラック", "logistics", 2, { owner: "NL", speedMul: 1.8, towCap: 2, note: "KNIL機動化の基盤となる輸送・牽引車両（GMジャワ組立）", build: mkGroundBuild(1935, 12, 15, [70, 45, 90], [24, 15, 31]) }],
    ["kust_150", "沿岸砲150mm L/40", "coastalArtillery", 4, { owner: "NL", softAttack: 12, hardAttack: 12, coastalAttack: 20, towWeight: 3, speedMul: 0.85, needsEmplacement: true, note: "旧海軍砲転用の沿岸砲。スラバヤ等に配備", build: mkGroundBuild(1935, 4, 30, [140, 200, 182], [48, 68, 62]) }],
    ["kust_120", "沿岸砲120mm L/37〜40", "coastalArtillery", 4, { owner: "NL", softAttack: 11, hardAttack: 10, coastalAttack: 16, towWeight: 3, speedMul: 0.85, needsEmplacement: true, note: "油田と港を見下ろす砲台から、近づく軍艦へ睨みを利かせる蘭印の沿岸砲。普段は静かな海辺にあっても、その存在が島の守りの要になっていた。", build: mkGroundBuild(1935, 4, 30, [122, 178, 162], [41, 61, 55]) }],
    ["kust_75", "沿岸砲75mm", "coastalArtillery", 3, { owner: "NL", softAttack: 9, hardAttack: 7, coastalAttack: 11, towWeight: 2, speedMul: 0.85, needsEmplacement: true, note: "港の入口や小島の岸辺に置かれ、上陸舟艇の接近を許さないための小口径砲。大きな艦隊戦より、波打ち際の攻防でこそ出番が待っていた。", build: mkGroundBuild(1935, 4, 24, [85, 128, 116], [29, 44, 39]) }],
    ["fr_rifle_set", "仏印軍小銃装備セット", "infantryWeapon", 1, { owner: "FR", softAttack: 3, defense: 4, speedMul: 1, note: "ベルティエ・ルベル小銃を中核とする植民地軍分隊装備", build: mkGroundBuild(1935, 20, 12, [35, 60, 50], [12, 20, 17]) }],
    ["fr_fm2429", "FM24/29軽機関銃", "infantryWeapon", 1, { owner: "FR", softAttack: 5, defense: 5, speedMul: 1, note: "上から弾倉を差す姿が目立つフランス式の軽機関銃で、仏印の歩兵分隊では小銃手たちに囲まれる相棒だった。", build: mkGroundBuild(1935, 12, 15, [45, 80, 68], [15, 27, 23]) }],
    ["fr_hotchkiss_m1914", "ホチキスMle1914重機関銃", "infantryWeapon", 1, { owner: "FR", softAttack: 6, defense: 8, speedMul: 1, note: "保弾板を差し替える音とともに撃ち続ける古参の重機関銃で、仏印の大隊が守りに入るときの頼みの綱だった。", build: mkGroundBuild(1935, 12, 15, [50, 88, 75], [17, 30, 26]) }],
    ["fr_60_mortar", "ブラント60mm迫撃砲Mle1935", "artillery", 1, { owner: "FR", softAttack: 6, defense: 5, towWeight: 0, speedMul: 0.85, note: "歩兵が分解して背負い、物陰から山なりの弾を落とすブラントの迫撃砲。中隊の手の届くところに、すぐ使える曲射火力をもたらした。", build: mkGroundBuild(1935, 10, 15, [40, 72, 60], [14, 24, 20]) }],
    ["fr_81_mortar", "ブラント81mm迫撃砲Mle1927/31", "artillery", 1, { owner: "FR", softAttack: 8, hardAttack: 2, defense: 6, towWeight: 0, speedMul: 0.85, note: "密林の向こうが見えなくても、頭越しに弾を落とせる。仏印の歩兵大隊にとって身近な曲射火力だった。", build: mkGroundBuild(1935, 8, 18, [48, 85, 72], [16, 29, 24]) }],
    ["fr_65_mountain", "65mm山砲Mle1906", "artillery", 1, { owner: "FR", softAttack: 8, hardAttack: 3, coastalAttack: 4, speedMul: 0.85, towWeight: 1, note: "旧式だが仏印では現役の分解駄載山砲", build: mkGroundBuild(1935, 8, 18, [50, 88, 74], [17, 30, 25]) }],
    ["fr_75_mountain", "75mm山砲Mle1919/28シュナイダー", "artillery", 2, { owner: "FR", softAttack: 11, hardAttack: 5, coastalAttack: 6, speedMul: 0.85, towWeight: 1, note: "山道では部品に分かれて馬の背に揺られ、峠を越えれば一門の砲に戻る。仏印砲兵の山岳戦向けの道具である。", build: mkGroundBuild(1935, 8, 18, [60, 102, 86], [20, 35, 29]) }],
    ["fr_105_mountain", "105mm山砲Mle1919/28シュナイダー", "artillery", 3, { owner: "FR", softAttack: 14, hardAttack: 7, coastalAttack: 8, towWeight: 2, speedMul: 0.85, note: "分解駄載できるシュナイダー製105mm山砲。泰仏紛争でも使用", build: mkGroundBuild(1935, 8, 21, [82, 136, 114], [28, 46, 39]) }],
    ["fr_75_m1897", "75mm野砲Mle1897", "artillery", 2, { owner: "FR", softAttack: 11, hardAttack: 5, coastalAttack: 6, speedMul: 0.85, towWeight: 1, note: "馬に引かれて進む姿は古風でも、撃ち始めれば前線の歩兵を間断なく支える速射砲。仏印の駐屯地でも、長年慣れ親しんだ頼れる相棒として扱われた。", build: mkGroundBuild(1935, 8, 18, [60, 102, 86], [20, 35, 29]) }],
    ["fr_25_at", "25mm対戦車砲SA-L Mle1934", "artillery", 1, { owner: "FR", softAttack: 4, hardAttack: 8, defense: 5, speedMul: 0.85, towWeight: 1, note: "仏印には少数配備された対戦車砲", build: mkGroundBuild(1936, 8, 18, [52, 90, 76], [18, 31, 26]) }],
    ["fr_75_aa", "75mm高射砲", "antiAir", 2, { owner: "FR", airAttack: 16, softAttack: 8, coastalAttack: 7, defense: 6, speedMul: 0.85, towWeight: 1, note: "仏印DCA中隊の主力高射砲（自走型含む）", build: mkGroundBuild(1935, 6, 21, [92, 150, 126], [31, 51, 43]) }],
    ["fr_renault_ft", "ルノーFT軽戦車", "armor", 2, { owner: "FR", softAttack: 6, hardAttack: 4, armor: 4, speedMul: 0.6, note: "1919年から仏印配備。1940年時点で約20両（多くは稼働不良）", build: mkGroundBuild(1935, 6, 18, [72, 94, 106], [24, 32, 36]) }],
    ["fr_white_laffly", "ホワイト／ラフリー50AM装甲車", "armor", 2, { owner: "FR", softAttack: 6, hardAttack: 3, armor: 2, speedMul: 0.95, note: "ハノイ装甲車中隊・サイゴン小隊装備", build: mkGroundBuild(1935, 6, 18, [88, 112, 126], [30, 38, 43]) }],
    ["fr_138_coastal", "138.6mm沿岸砲", "coastalArtillery", 4, { owner: "FR", softAttack: 12, hardAttack: 11, coastalAttack: 18, towWeight: 3, speedMul: 0.85, needsEmplacement: true, note: "カムラン湾・ハイフォン・サンジャック岬の固定砲台", build: mkGroundBuild(1935, 4, 30, [132, 190, 172], [45, 65, 58]) }],
    ["fr_240_coastal", "240mm沿岸砲", "coastalArtillery", 6, { owner: "FR", softAttack: 16, hardAttack: 18, coastalAttack: 30, towWeight: 5, speedMul: 0.85, needsEmplacement: true, note: "サイゴンへ続く河口を望む岬に据えられ、遡ろうとする敵艦を威圧する固定重砲。撃つ日を待つ静けさそのものが、仏印の門番らしさだった。", build: mkGroundBuild(1935, 2, 45, [248, 340, 310], [84, 116, 105]) }],
    ["fr_155_position", "155mm陣地砲", "artillery", 4, { owner: "FR", softAttack: 15, hardAttack: 9, coastalAttack: 10, towWeight: 3, speedMul: 0.85, note: "ランソン等の155mm長砲身・榴弾砲混成陣地砲", build: mkGroundBuild(1935, 6, 24, [105, 170, 142], [36, 58, 48]) }],
    ["fr_90_aa", "90mm高射砲Mle1939", "antiAir", 3, { owner: "FR", airAttack: 21, softAttack: 9, coastalAttack: 8, defense: 6, towWeight: 2, speedMul: 0.85, note: "ハイフォンに2門のみ配備された新型高射砲", build: mkGroundBuild(1939, 2, 24, [112, 178, 150], [38, 61, 51]) }],
    ["fr_20_oerlikon", "20mmエリコン高射機関砲", "antiAir", 1, { owner: "FR", airAttack: 10, softAttack: 5, defense: 5, speedMul: 0.85, towWeight: 1, note: "低空の敵機を迎え撃つ、最後の砦となる高射機関砲。配備は少なく、仏印の空を守るには心もとなかった。", build: mkGroundBuild(1940, 8, 18, [58, 98, 82], [20, 33, 28]) }],
    ["fr_13_2_aa", "13.2mmホチキス高射機関銃", "antiAir", 1, { owner: "FR", airAttack: 7, softAttack: 5, defense: 5, speedMul: 0.85, towWeight: 1, note: "飛行場や陣地から、低く迫る航空機へ弾幕を張るホチキスの高射機関銃。防空が急速に重みを増す時代の、身近な備えだった。", build: mkGroundBuild(1935, 8, 15, [45, 78, 65], [15, 27, 22]) }],
    ["renault_ue", "ルノーUE装甲輸送車", "armor", 1, { owner: "FR", softAttack: 3, hardAttack: 1, armor: 2, defense: 4, speedMul: 0.95, note: "弾薬や物資を前線へ運ぶ、小さな装甲輸送車。戦う車ではないが、砲弾が絶えれば火力も止まってしまう。", build: mkGroundBuild(1940, 8, 15, [58, 78, 88], [20, 27, 30]) }],
    ["panhard_178b", "パナール178B装甲車", "armor", 2, { owner: "FR", softAttack: 8, hardAttack: 9, armor: 4, speedMul: 0.95, note: "戦後生産型。数十両が仏印へ派遣", build: mkGroundBuild(1946, 6, 21, [98, 122, 138], [33, 41, 47]) }],
    ["au_lee_enfield_set","リー・エンフィールド小銃装備セット（豪州）","infantryWeapon",1,{owner:"AU",softAttack:4,defense:4,speedMul:1,note:"豪州市民軍・AIF歩兵の標準小銃装備",build:mkGroundBuild(1935,20,12,[35,60,50],[12,20,17])}],
    ["au_vickers_mmg","ヴィッカース重機関銃（豪州）","infantryWeapon",1,{owner:"AU",softAttack:6,defense:8,speedMul:1,note:"三脚と冷却水を担いで泥道を進むのは重労働だが、陣地に着けば豪州歩兵はこの銃を中心に守りを固めた。",build:mkGroundBuild(1935,12,15,[50,88,75],[17,30,26])}],
    ["au_bren_lmg","ブレン軽機関銃（豪州）","infantryWeapon",1,{owner:"AU",softAttack:5,defense:6,speedMul:1,note:"分隊の火力はこの一挺にかかっている、と言えるほど豪州歩兵に馴染んだ軽機関銃。上に突き出た弾倉と安定した伏射が、ジャングルの近距離戦で頼りになった。",build:mkGroundBuild(1938,12,15,[45,80,68],[15,27,23])}],
    ["au_25pdr","25ポンド砲（豪州）","artillery",2,{owner:"AU",softAttack:14,hardAttack:7,coastalAttack:7,towWeight:1,speedMul:0.85,note:"AIF師団砲兵の主力。豪州でも生産",build:mkGroundBuild(1940,8,18,[72,118,100],[24,40,34])}],
    ["au_2pdr_at","2ポンド対戦車砲（豪州）","artillery",1,{owner:"AU",softAttack:5,hardAttack:9,defense:5,towWeight:1,speedMul:0.85,note:"豪州対戦車連隊の初期装備で、国内でも生産された2ポンド砲。装甲の厚い相手には早々に力不足となった。",build:mkGroundBuild(1938,8,18,[52,90,76],[18,31,26])}],
    ["au_bofors_40","ボフォース40mm機関砲（豪州）","antiAir",2,{owner:"AU",airAttack:16,softAttack:7,coastalAttack:5,defense:6,towWeight:1,speedMul:0.85,note:"豪州軽高射砲連隊の主力で、国内生産も行われた。ダーウィン空襲以降、本土と前進基地の低空防空を担った。",build:mkGroundBuild(1939,6,21,[92,150,126],[31,51,43])}],
    ["au_matilda_2","マチルダII歩兵戦車（豪州）","armor",4,{owner:"AU",softAttack:12,hardAttack:10,armor:12,speedMul:0.7,note:"ニューギニア・ブーゲンビルで歩兵支援に活躍",build:mkGroundBuild(1943,6,24,[150,170,215],[50,57,74])}],
    ["au_sentinel","センチネル巡航戦車AC1","armor",3,{owner:"AU",softAttack:13,hardAttack:11,armor:8,speedMul:0.95,note:"豪州国産巡航戦車。実戦投入は限定的",build:mkGroundBuild(1943,6,24,[140,160,200],[47,54,69])}],
    ["au_owen_smg","オーウェン短機関銃","infantryWeapon",1,{owner:"AU",softAttack:5,defense:4,speedMul:1,note:"豪州国産短機関銃。ジャングル戦で重用",build:mkGroundBuild(1943,16,12,[40,68,58],[14,23,20])}],
    ["au_cmp_truck","CMP軍用トラック（豪州）","logistics",2,{owner:"AU",speedMul:1.8,towCap:2,note:"共通設計で大量に作られた軍用トラック。砂漠でも泥濘でも、豪州軍の補給と砲の牽引を黙々と担った。",build:mkGroundBuild(1940,12,15,[70,45,90],[24,15,31])}],
    ["in_lee_enfield_set","リー・エンフィールド小銃装備セット（英印軍）","infantryWeapon",1,{owner:"UK",softAttack:4,defense:4,speedMul:1,note:"インド陸軍歩兵の標準小銃装備。インド兵器廠でも生産",build:mkGroundBuild(1935,20,12,[35,60,50],[12,20,17])}],
    ["in_vickers_berthier","ヴィッカース＝ベルティエ軽機関銃（英印軍）","infantryWeapon",1,{owner:"UK",softAttack:5,defense:5,speedMul:1,note:"インド人兵士の分隊に寄り添い、伏せた射手の傍らで途切れぬ火力を送る軽機関銃。行軍の荷としては重くても、前線では心強い存在だった。",build:mkGroundBuild(1935,12,15,[45,80,68],[15,27,23])}],
    ["in_25pdr","25ポンド砲（英印軍）","artillery",2,{owner:"UK",softAttack:14,hardAttack:7,coastalAttack:7,towWeight:1,speedMul:0.85,note:"英印軍師団砲兵の主力。本土経由で到着",build:mkGroundBuild(1940,8,18,[72,118,100],[24,40,34])}],
    ["in_37in_mountain","3.7インチ山砲（英印軍）","artillery",2,{owner:"UK",softAttack:10,hardAttack:4,coastalAttack:5,towWeight:1,speedMul:0.85,note:"騾馬の背に分解して載せ、道なき山道を越えて歩兵についていく英印軍の山砲。谷を渡るたび、砲兵と動物の息の合った仕事が試された。",build:mkGroundBuild(1935,8,18,[60,102,86],[20,35,29])}],
    ["in_universal_carrier","ユニバーサル・キャリア（英印軍）","armor",2,{owner:"UK",softAttack:6,hardAttack:3,armor:2,defense:5,speedMul:0.95,note:"小さな装軌車両ながら、偵察から負傷者の後送までこなす万能の足。歩兵に寄り添い、悪路の小道を進んだ。",build:mkGroundBuild(1940,8,18,[78,100,112],[27,34,38])}],
    ["in_valentine","ヴァレンタイン歩兵戦車（英印軍）","armor",4,{owner:"UK",softAttack:10,hardAttack:9,armor:11,speedMul:0.95,note:"厚い装甲で歩兵に付いて行く英国の歩兵戦車。速さは控えめで、インドでは部隊を育てる訓練の場でも働いた。",build:mkGroundBuild(1942,6,24,[145,165,210],[49,56,72])}],
    ["in_sherman","シャーマン中戦車（英印軍）","armor",5,{owner:"UK",softAttack:20,hardAttack:22,armor:14,speedMul:0.95,note:"ビルマ反攻に回った英印軍のシャーマン。ジャングルと平原を進み、反攻の先頭に立った。",build:mkGroundBuild(1944,6,24,[150,165,210],[51,56,71])}],
    ["th_rifle_set","タイ軍小銃装備セット","infantryWeapon",1,{owner:"TH",softAttack:4,defense:4,speedMul:1,note:"マウザー系小銃を中核とするタイ陸軍分隊装備",build:mkGroundBuild(1935,20,12,[35,60,50],[12,20,17])}],
    ["th_madsen_lmg","マドセン軽機関銃（タイ）","infantryWeapon",1,{owner:"TH",softAttack:5,defense:5,speedMul:1,note:"曲がった弾倉を頭に載せたデンマーク生まれの軽機関銃は、タイの国境や歩兵部隊で早くから顔を見せていた。",build:mkGroundBuild(1935,12,15,[45,80,68],[15,27,23])}],
    ["th_vickers_hmg","ヴィッカース重機関銃（タイ）","infantryWeapon",1,{owner:"TH",softAttack:6,defense:8,speedMul:1,note:"国境の陣地に据え付けさえすれば長く撃ち続けられる水冷式の重機関銃は、タイ陸軍の大隊で重宝された。",build:mkGroundBuild(1935,12,15,[50,88,75],[17,30,26])}],
    ["th_81_mortar","81mm迫撃砲（タイ）","artillery",1,{owner:"TH",softAttack:8,hardAttack:2,defense:6,towWeight:0,speedMul:0.85,note:"砲兵を待たずに大隊だけで撃てる迫撃砲は、タイの歩兵にとって手の届く火力の代表格だった。",build:mkGroundBuild(1935,8,18,[48,85,72],[16,29,24])}],
    ["th_bofors_75_mountain","ボフォース75mm山砲（タイ）","artillery",2,{owner:"TH",softAttack:10,hardAttack:4,coastalAttack:5,towWeight:1,speedMul:0.85,note:"タイ砲兵の主力山砲。仏タイ紛争で使用",build:mkGroundBuild(1935,8,18,[60,102,86],[20,35,29])}],
    ["th_krupp_105_howitzer","クルップ105mm榴弾砲（タイ）","artillery",3,{owner:"TH",softAttack:14,hardAttack:7,coastalAttack:8,towWeight:2,speedMul:0.85,note:"ボフォース製105mm軽榴弾砲（八〇式）。泰仏紛争で使用",build:mkGroundBuild(1935,6,21,[82,136,114],[28,46,39])}],
    ["th_bofors_40_aa","ボフォース40mm機関砲（タイ）","antiAir",2,{owner:"TH",airAttack:16,softAttack:7,coastalAttack:5,defense:6,towWeight:1,speedMul:0.85,note:"試験用に1門のみ輸入された高射機関砲（量産配備なし）",build:mkGroundBuild(1938,6,21,[92,150,126],[31,51,43])}],
    ["th_vickers_6ton","ヴィッカース6トン戦車（タイ）","armor",3,{owner:"TH",softAttack:10,hardAttack:8,armor:3,speedMul:0.95,note:"タイ機甲部隊の主力軽戦車。仏タイ紛争に投入",build:mkGroundBuild(1935,4,30,[110,110,150],[35,35,50])}],
    ["th_carden_loyd","カーデン・ロイド豆戦車（タイ）","armor",2,{owner:"TH",softAttack:6,hardAttack:2,armor:2,speedMul:0.95,note:"小さな車体で街道や原野を偵察するタイ軍の豆戦車。砲を持たない分、速さと身軽さで騎兵の目となる役目を引き受けていた。",build:mkGroundBuild(1935,6,18,[78,98,112],[27,33,38])}],
    ["th_truck","軍用トラック（タイ）","logistics",2,{owner:"TH",speedMul:1.8,towCap:2,note:"兵員を運び、砲を引くトラックは貴重品で、タイ軍の移動は鉄道や川の流れに頼る場面が多かった。",build:mkGroundBuild(1935,12,15,[70,45,90],[24,15,31])}],
    // === 満州国軍（2026-12-26実装。考証 docs/manchukuo-army-equipment-2026-12-26.md）===
    // 性能は日本原機同値、国差は解禁年・lot・工期・コスト・上限。調達は奉天現地生産
    // （domestic）／日本供与（aid、owner:'MAN'で工場生産不可）／初期保有のみ（buildなし）。
    ['man_liao13_rifle_set', '遼十三式歩槍装備セット', 'infantryWeapon', 1, { owner: 'MAN', softAttack: 4, defense: 4, speedMul: 1.0, note: '7.92mmモーゼル系・旧東北軍継承の主力小銃。奉天兵工廠製で日本式統一に伴い1938年で生産終了', procurement: { mode: 'domestic', supplier: '奉天造兵所', from: [1935, 1], until: [1938, 12], weight: 2 }, build: { ...mkGroundBuild(1935, 12, 15, [35, 60, 50], [12, 20, 17]), maxYear: 1938, successorKey: 'man_type38_rifle_set' } }],
    ['man_type38_rifle_set', '三八式歩兵銃・騎銃装備セット', 'infantryWeapon', 1, { owner: 'MAN', softAttack: 3, defense: 4, speedMul: 1.0, note: '日本式統一の標準小火器。奉天で現地生産され騎兵には騎銃が配備された', procurement: { mode: 'domestic', supplier: '奉天造兵所', from: [1935, 1], weight: 3 }, build: mkGroundBuild(1935, 12, 15, [32, 58, 48], [11, 19, 16]) }],
    ['man_type11_lmg', '十一年式軽機関銃（満州国軍）', 'infantryWeapon', 1, { owner: 'MAN', softAttack: 4, defense: 5, speedMul: 1.0, note: '満州国軍の標準軽機関銃。奉天造兵所で現地生産', procurement: { mode: 'domestic', supplier: '奉天造兵所', from: [1935, 1], weight: 2 }, build: mkGroundBuild(1935, 8, 18, [32, 58, 48], [11, 19, 16]) }],
    ['man_type3_hmg', '三年式重機関銃（満州国軍）', 'infantryWeapon', 1, { owner: 'MAN', softAttack: 6, defense: 8, speedMul: 1.0, note: '満州国軍の標準重機関銃。奉天造兵所で現地生産され九二式重機関銃の供与後も並行使用された', procurement: { mode: 'domestic', supplier: '奉天造兵所', from: [1935, 1], weight: 2 }, build: { ...mkGroundBuild(1935, 8, 18, [45, 80, 70], [15, 25, 25]), maxYear: 1945, successorKey: 'man_type92_hmg' } }],
    ['man_type10_grenade_discharger', '十年式擲弾筒（満州国軍）', 'infantryWeapon', 1, { owner: 'MAN', softAttack: 3, defense: 4, speedMul: 1.0, note: '分隊直協の小型擲弾筒。奉天で現地生産', procurement: { mode: 'domestic', supplier: '奉天造兵所', from: [1935, 1], weight: 2 }, build: mkGroundBuild(1935, 8, 15, [32, 58, 48], [11, 19, 16]) }],
    ['man_70mm_mortar', '中国系7cm迫撃砲', 'artillery', 1, { owner: 'MAN', softAttack: 8, hardAttack: 2, defense: 6, towWeight: 0, speedMul: 0.85, note: '旧東北軍継承の軽迫撃砲。歩兵団の迫撃砲連に配備された', procurement: { mode: 'domestic', supplier: '奉天造兵所', from: [1935, 1], weight: 2 }, build: mkGroundBuild(1935, 6, 18, [40, 75, 55], [13, 25, 18]) }],
    ['man_liao14_mountain_gun', '遼十四式山砲', 'artillery', 2, { owner: 'MAN', softAttack: 9, hardAttack: 3, coastalAttack: 4, towWeight: 1, speedMul: 0.85, note: '四一式山砲の模倣品として奉天で生産された中国系75mm山砲。日本式統一で漸減', procurement: { mode: 'domestic', supplier: '奉天造兵所', from: [1935, 1], until: [1938, 12], weight: 1 }, build: { ...mkGroundBuild(1935, 6, 21, [45, 82, 68], [15, 27, 23]), maxYear: 1938, successorKey: 'man_type41_mountain_gun' } }],
    ['man_type38_75mm_field', '三八式75mm野砲（満州国軍）', 'artillery', 2, { owner: 'MAN', softAttack: 10, hardAttack: 4, coastalAttack: 5, towWeight: 1, speedMul: 0.85, note: '日本化後の標準野砲。日本供与と奉天現地生産を併用し馬匹牽引が基本', procurement: { mode: 'domestic', supplier: '奉天造兵所・日本供与', from: [1935, 1], weight: 2 }, build: mkGroundBuild(1935, 6, 21, [55, 95, 80], [18, 30, 28]) }],
    ['man_type41_mountain_gun', '四一式75mm山砲（満州国軍）', 'artillery', 2, { owner: 'MAN', softAttack: 9, hardAttack: 3, coastalAttack: 4, towWeight: 1, speedMul: 0.85, note: '日本化後の標準山砲。九四式山砲への全面更新はなかった', procurement: { mode: 'domestic', supplier: '奉天造兵所・日本供与', from: [1935, 1], weight: 2 }, build: mkGroundBuild(1935, 6, 21, [45, 82, 68], [15, 27, 23]) }],
    ['man_type88_75mm_aa', '八八式75mm高射砲（満州国軍）', 'antiAir', 2, { owner: 'MAN', airAttack: 12, hardAttack: 7, coastalAttack: 5, towWeight: 1, speedMul: 0.85, note: '日本供与の主力高射砲。1940年に復員部隊返納兵器から本格供与された', procurement: { mode: 'aid', owner: 'MAN', supplier: 'JP', from: [1937, 1], weight: 1, totalCap: 176 }, build: mkGroundBuild(1937, 4, 27, [80, 130, 115], [25, 45, 40]) }],
    ['man_type89_grenade_discharger', '八九式重擲弾筒（満州国軍）', 'infantryWeapon', 1, { owner: 'MAN', softAttack: 5, defense: 6, speedMul: 1.0, note: '日本供与の分隊支援火器。1937年以降少量、1940年以降に一般化した', procurement: { mode: 'aid', owner: 'MAN', supplier: 'JP', from: [1937, 1], weight: 2, totalCap: 240 }, build: mkGroundBuild(1937, 8, 15, [32, 58, 48], [11, 19, 16]) }],
    ['man_type92_battalion_gun', '九二式歩兵砲（満州国軍）', 'artillery', 1, { owner: 'MAN', softAttack: 8, hardAttack: 3, coastalAttack: 2, defense: 4, towWeight: 0, speedMul: 0.85, note: '70mm大隊砲。奉天造兵所で生産され1940年以降に一般化した', procurement: { mode: 'domestic', supplier: '奉天造兵所', from: [1940, 1], weight: 2 }, build: mkGroundBuild(1940, 6, 21, [45, 82, 68], [15, 27, 23]) }],
    ['man_type92_hmg', '九二式重機関銃（満州国軍）', 'infantryWeapon', 1, { owner: 'MAN', softAttack: 6, defense: 8, speedMul: 1.0, note: '日本供与の重機関銃。十分な数は供与されず1940年以降も少数配備にとどまった', procurement: { mode: 'aid', owner: 'MAN', supplier: 'JP', from: [1940, 1], weight: 1, totalCap: 120 }, build: mkGroundBuild(1940, 8, 18, [45, 80, 70], [15, 25, 25]) }],
    ['man_type94_37mm_at', '九四式37mm対戦車砲（満州国軍）', 'artillery', 1, { owner: 'MAN', softAttack: 5, hardAttack: 8, towWeight: 1, speedMul: 0.85, note: '日本供与の37mm級対戦車砲。型式同定は二次的推定で数量も数十門規模', procurement: { mode: 'aid', owner: 'MAN', supplier: 'JP', from: [1940, 1], weight: 1, totalCap: 56 }, build: mkGroundBuild(1940, 6, 18, [50, 85, 70], [15, 28, 22]) }],
    ['man_renault_ft', 'ルノーFT軽戦車（満州国軍）', 'armor', 2, { owner: 'MAN', softAttack: 6, hardAttack: 4, armor: 4, speedMul: 0.6, note: '旧東北軍から継承した少数・低稼働率の旧式軽戦車', procurement: { mode: 'import', owner: 'MAN', supplier: '旧東北軍継承', from: [1935, 1], until: [1935, 1], totalCap: 12 } }],
    ['man_type92_tankette', '九二式重装甲車（満州国軍）', 'armor', 2, { owner: 'MAN', softAttack: 6, hardAttack: 3, armor: 2, speedMul: 0.95, note: '日本供与の豆戦車。軍官学校装甲科を中心に訓練・警備用として少数配備', procurement: { mode: 'aid', owner: 'MAN', supplier: 'JP', from: [1935, 1], weight: 1, totalCap: 30 }, build: { ...mkGroundBuild(1935, 4, 27, [72, 112, 96], [24, 37, 32]), maxYear: 1938, successorKey: 'man_type94_tankette' } }],
    ['man_type94_tankette', '九四式軽装甲車TK（満州国軍）', 'armor', 2, { owner: 'MAN', softAttack: 6, hardAttack: 2, armor: 2, speedMul: 0.95, note: '1943年に日本から10輌供与され装甲中隊1個を編成した豆戦車', procurement: { mode: 'aid', owner: 'MAN', supplier: 'JP', from: [1943, 1], weight: 1, totalCap: 10 }, build: mkGroundBuild(1943, 5, 21, [45, 70, 60], [15, 23, 20]) }],
    ['man_cavalry', '満州国軍騎兵装備', 'infantryWeapon', 1, { owner: 'MAN', softAttack: 6, defense: 4, speedMul: 1.35, note: '騎銃・軍刀と随伴機関銃・迫撃砲を備える騎兵。満州国軍の主力機動兵科', procurement: { mode: 'domestic', supplier: '国内編成', from: [1935, 1], weight: 2 }, build: mkGroundBuild(1935, 4, 21, [45, 60, 60], [15, 20, 20]) }],
    ['man_truck', '軍用トラック（同和自動車）', 'logistics', 2, { owner: 'MAN', speedMul: 1.7, towCap: 2, note: '同和自動車工業が部品輸入でノックダウン組立した輸送・牽引車両。輜重は馬匹中心で数量は限られた', procurement: { mode: 'domestic', supplier: '同和自動車工業', from: [1935, 1], weight: 1 }, build: mkGroundBuild(1935, 6, 21, [70, 45, 90], [24, 15, 31]) }],
    // 風船爆弾（2027-01-01）: 兵器図鑑の読み物として載せる。生産定義を
    // 持たないため生産・配備はできず、放球は技術開発後のイベントで処理する。
    ['jp_balloon_bomb', '風船爆弾（ふ号兵器）', 'specialWeapon', 1, { owner: 'JP', catalogYear: 1944, note: '女学生たちが糊を塗って貼り合わせた和紙の大きな気球に、焼夷弾と対人爆弾を吊り、冬の偏西風へ預けて太平洋を渡らせる。茨城県大津の海岸から放たれたその一部が、やがて北米の森や送電線の上へ落ちていった' }]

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
    // 牽引砲・戦車など速度倍率1未満の装備は部隊全体の行軍をその分だけ
    // 遅らせる（上陸用舟艇は陸路行軍の足を引っ張らないため除外）。
    // これにより機動九〇式野砲（0.95）と通常型（0.85）の差が実処理に出る。
    const slowMul = eq.reduce((a, [wk]) => {
      const sp = GROUND_WEAPON_TYPES[wk];
      return sp && sp.category !== 'landingCraft' && (sp.speedMul || 1) < 1
        ? Math.min(a, sp.speedMul) : a;
    }, 1);
    return 1.45 * terrainMul * logiMul * slowMul * (towNeed > towCap ? 0.55 : 1);
  }

  // 行軍見積もり: ボタン・確認表示と実行で同じ渋滞・所要時間を使う（表示と実行の一致）
  function landMarchQuote(fromBase, toBaseId, unitIds = null, battleState = null, actorSide = null, routeOverride = null) {
  const logistics = global.SolomonLogistics;
  if (!fromBase) return { ok: false, reason: '出発拠点が見つかりません。'};
  // 同一拠点対に複数陸路（鉄道と水運など）がある場合は、利用可能な
  // 全ルートを評価して最短を選ぶ（先頭が未開通・不通でも代替路を使う）。
  if (!routeOverride) {
    const routes = (fromBase.landRoutes || []).filter((lr) => lr.to === toBaseId);
    if (routes.length > 1) {
      const quotes = routes.map((lr) => landMarchQuote(
        fromBase, toBaseId, unitIds, battleState, actorSide, lr));
      const okQuotes = quotes.filter((q) => q.ok)
        .sort((a, b) => (a.estHours - b.estHours) || (a.congestion - b.congestion));
      if (okQuotes.length) return okQuotes[0];
      return quotes[0];
    }
  }
  const route = routeOverride || (fromBase.landRoutes || []).find((lr) => lr.to === toBaseId);
  if (!route) return { ok: false, reason: `${fromBase.short}から指定拠点への陸路がありません。`};
  if ((route.openedYear || 0) > (battleState?.eraYear || 1935)) return { ok: false, reason: `${route.name}は${route.openedYear}年開通のため、まだ利用できません。`};
  // 鉄道でない陸路（ソロモン沿岸道など）では歴史システムの初期化を
  // 誘発しない。初期化は外交・拠点正規化まで行うため、見積もりを
  // 呼ぶだけで戦術シナリオの前提が変わってしまう（2026-12-31監査）。
  const railCond = route.railwayId
    ? (global.SolomonHistorical?.railwayCondition?.(battleState, route.railwayId) ?? 100)
    : 100;
  if (railCond <= 0) return { ok: false, reason: `${route.name}は不通のため行軍できません。工兵で復旧してください。`};
  const destBase = (battleState?.bases || logistics?.bases || []).find((b) => b.id === toBaseId);
  if (!destBase) return { ok: false, reason: '進撃先の拠点が見つかりません。'};
  const terrain = LAND_TERRAIN_TYPES[route.terrain] || LAND_TERRAIN_TYPES.coastal_track;
  const isFriendlyUnit = (u) => actorSide? u.owner === actorSide: (u.owner === fromBase.owner || logistics?.isAlliedFaction?.(u.owner, fromBase.owner));
  const candidates = (fromBase.groundUnits || []).filter((u) => isFriendlyUnit(u) &&!u.marching && (!unitIds || unitIds.includes(u.id)));
  if (!candidates.length) return { ok: false, reason: '陸路進撃可能な駐留部隊がありません（すでに移動中か部隊不在）。'};
  // 友好・交戦判定は出発拠点の所有者ではなく部隊所有者（actorSide）基準。
  // 同盟拠点に駐留する自軍部隊が、出発拠点所有者の交戦相手へ宣戦なしに
  // 進撃できる経路（およびその逆）を塞ぐ。actorSide省略時は候補部隊の所有者から導く。
  const candidateOwners = [...new Set(candidates.map((u) => u.owner).filter(Boolean))];
  const effectiveActorSide = actorSide || (candidateOwners.length === 1? candidateOwners[0]: fromBase.owner);
  const destPassesFor = (side) => destBase.owner === side || destBase.owner === 'NEUTRAL'
  || destBase.accessOwner === side
  || logistics?.isAlliedFaction?.(destBase.owner, side)
  || logistics?.areFactionsAtWar?.(side, destBase.owner, battleState?.eraYear || 1935, battleState?.eraMonth || 1);
  if (!candidateOwners.every(destPassesFor)) {
  return { ok: false, reason: `${destBase.short}は${logistics?.ownerLabel?.(destBase.owner) || destBase.owner}領で、交戦状態にありません。陸路進撃には宣戦が必要です。`};
  }
  const movable = [], blockedWeapons = [];
  candidates.forEach((u) => {
  const heavyKeys = Object.entries(u.equipment || {}).filter(([wk, cnt]) => cnt > 0 && GROUND_WEAPON_TYPES[wk]?.needsEmplacement);
  if (heavyKeys.length &&!terrain.heavyWeaponAllowed) {
  heavyKeys.forEach(([wk, cnt]) => blockedWeapons.push(`${GROUND_WEAPON_TYPES[wk].name}×${cnt}`));
  return;
  }
  movable.push(u);
  });
  if (!movable.length) return { ok: false, reason: `${terrain.label}のため重要塞砲装備部隊（${blockedWeapons.join('・')}）は陸路移動できません。`};
  const demand = Math.round(movable.reduce((a, u) => a + (u.manpower || 0), 0) / 20);
  // 鉄道容量の所有者も部隊所有者に揃える（見積もり・予約で同じ基準を使う）
  // 非鉄道陸路の渋滞係数は従来値2.5を明示して行軍時間を変えない
  // （従来は容量0扱いの計算で偶然2.5になっていた）。
  const congestion = route.railwayId
    ? (global.SolomonHistorical?.railCongestionFactor?.(battleState, route, demand, effectiveActorSide) || 1)
    : 2.5;
  // 交通結節・軌間系の個性（第2段階）: 積替え駅では滞留し、結節では
  // 仕分けが進む。出発・到着両端の平均偏差で小さく効かせる。
  const transportHoursMul = 1
    + ((logistics?.getBaseTransportTrait?.(fromBase)?.marchHoursMul || 1) - 1) / 2
    + ((logistics?.getBaseTransportTrait?.(destBase)?.marchHoursMul || 1) - 1) / 2;
  const totalNm = (route.nm || 15) * (railCond < 50? 2: 1) * congestion * transportHoursMul;
  const slowest = Math.min(...movable.map((u) => marchSpeedPerHour(u, terrain)));
  return {
  ok: true, route, destBase, terrain, railCond, movable, blockedWeapons, demand, congestion,
  movableMen: movable.reduce((a, u) => a + (u.manpower || 0), 0),
  actorSide: effectiveActorSide,
  distNm: route.nm, totalNm, estHours: Math.max(2, Math.round(totalNm / Math.max(0.05, slowest))),
  capacity: route.railwayId
    ? (global.SolomonHistorical?.effectiveRailCapacity?.(battleState, route, effectiveActorSide) ?? null)
    : null,
  remainingCapacity: route.railwayId
    ? (global.SolomonHistorical?.railRemainingCapacity?.(battleState, route.railwayId, effectiveActorSide, (battleState?.currentTurn || 1) + 1) ?? null)
    : null
  };
  }

  function startLandMarch(fromBase, toBaseId, unitIds = null, battleState = null, actorSide = null) {
  const quote = landMarchQuote(fromBase, toBaseId, unitIds, battleState, actorSide);
  if (!quote.ok) return quote;
  const { route, destBase, terrain, congestion} = quote;
  const movedNames = [], movedUnits = [];
  quote.movable.forEach((u) => {
  u.marching = { toBaseId: destBase.id, toBaseName: destBase.short, progressNm: 0, totalNm: quote.totalNm, terrain: terrain.key, railwayId: route.railwayId, congestion};
  movedNames.push(u.name); movedUnits.push(u);
  });
  // 鉄道容量の予約は移動確定後に実移動兵力分だけ行う（後退行軍と対称・所有者は部隊所有者）
  global.SolomonHistorical?.reserveRailCapacity?.(battleState, route.railwayId, quote.demand, quote.actorSide || actorSide || fromBase.owner, (battleState?.currentTurn || 1) + 1);
  return {
  ok: true, movedNames, destName: destBase.short, terrainLabel: terrain.label,
  movedMen: movedUnits.reduce((a, u) => a + (u.manpower || 0), 0),
  blockedWeapons: quote.blockedWeapons || [],
  distNm: route.nm, estHours: quote.estHours, congestion, demand: quote.demand
  };
  }

  // 地上進撃AIの共通判断（戦術・戦略共通、両陣営同一規則。2026-12-31）。
  // 入力は自軍状態（兵力・補給・組織率）と推定守備・行軍見積もりだけ。
  // 敵の正確な兵力は受け取らない。ミスは推定守備の偏り（呼び出し側で
  // 個性ぶん寄せた計画値）と、ここでの必要兵力比の個性ぶんの振れで起こす。
  // 判定式や特定陣営だけの強化はしない。
  function evaluateGroundAdvancePlan(rawInput = {}) {
    const input = rawInput && typeof rawInput === 'object' ? rawInput : {};
    const finite = (v, dflt) => (Number.isFinite(v) ? v : dflt);
    const ownMen = Math.max(0, Math.round(finite(input.ownMen, 0)));
    // 推定が取れない（NaN等）場合は守備0と誤認せず中規模とみなす
    const estimatedDefMen = Math.max(0, Math.round(finite(input.estimatedDefMen, 1000)));
    const estHours = Math.max(1, Math.round(finite(input.estHours, 24)));
    const remainingHours = Number.isFinite(input.remainingHours)
      ? Math.max(0, input.remainingHours) : null;
    const supplyEff = Math.max(0.2, Math.min(1, finite(input.supplyEff, 1)));
    const orgPct = Math.max(0, Math.min(100, finite(input.orgPct, 100)));
    const p = input.personality && typeof input.personality === 'object'
      ? input.personality : {};
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    // 守備残留: 橋頭堡を空にして進まない。残留は同盟軍で水増しせず
    // 自軍兵力だけで数える（呼び出し側が自軍のみを渡す前提）。
    const reserveMen = Math.min(ownMen, Math.max(600, Math.round(ownMen * 0.35)));
    const availableMen = Math.max(0, ownMen - reserveMen);
    const personalityMul = clamp(1 + (p.caution || 0) * 0.04
      - (p.aggression || 0) * 0.02 - (p.overconfidence || 0) * 0.015, 0.9, 1.15);
    // 補給効率の悪い地形（密林など）と長い行軍は、同じ兵力比でも
    // 途中で痩せるため必要比率を上げる。
    const terrainMul = 1 + Math.max(0, 0.85 - supplyEff) * 0.35;
    const timeMul = estHours > 72 ? 1.1 : estHours > 48 ? 1.05 : 1;
    const requiredRatio = 1.45 * personalityMul * terrainMul * timeMul;
    const needMen = Math.max(800, Math.round(estimatedDefMen * requiredRatio));
    // 投入上限: 推定守備に対して過剰な兵力を注ぎ込まない（各個投入と
    // 橋頭堡の空洞化の防止）。上限は必要兵力と守備の2.2倍の大きい方。
    const marchMenCap = Math.min(availableMen,
      Math.max(needMen, Math.round(estimatedDefMen * 2.2)));
    const ratio = availableMen / Math.max(1, estimatedDefMen);
    // 補給: 行軍時間と地形の補給効率に見合う糧食・弾薬の備蓄を要求する。
    const supplyFactor = (1 + estHours / 96) / supplyEff;
    const foodNeed = Math.max(60, Math.round(ownMen * 0.02 * supplyFactor));
    const ammoNeed = Math.max(45, Math.round(ownMen * 0.015 * supplyFactor));
    const food = Math.max(0, finite(input.food, 0));
    const ammo = Math.max(0, finite(input.ammo, 0));
    const supplyOk = food >= foodNeed && ammo >= ammoNeed;
    // 進撃準備時間: 新しい地上攻勢は即日発動しない。慎重で補給を
    // 重く見る国ほど準備に時間をかけ、攻勢意欲の強い国ほど早い。
    const preparationHours = clamp(Math.round(30
      + 20 * Math.max(0, (p.caution || 0) + (p.logisticsCare || 0))
      - 10 * Math.max(0, p.aggression || 0) + estHours * 0.15), 24, 72);
    // 残り時間は準備の残り＋行軍＋到着後の戦闘時間で見る
    // （準備を数えないと、間に合わない進撃の準備だけ始めて無言で消える）
    const preparationRemainingHours = Math.max(0,
      preparationHours - Math.max(0, finite(input.preparationElapsedHours, 0)));
    const reasons = [];
    // 撤収: 隣接する敵の推定兵力が圧倒的で、補給か組織が崩れている
    // 場合だけ、退路があるときに選ぶ。維持固執の強い国は粘る。
    const adjacentThreatMen = Math.max(0, Math.round(finite(input.adjacentThreatMen, 0)));
    const holdfastMul = 1 + Math.max(0, p.holdfast || 0) * 0.5;
    const collapsing = food < foodNeed * 0.5 || ammo < ammoNeed * 0.5 || orgPct < 40;
    if (input.hasRetreatRoute && ownMen > 0
      && adjacentThreatMen > ownMen * 1.8 * holdfastMul && collapsing) {
      reasons.push('敵の推定兵力が圧倒的で、補給または組織が崩れているため撤収します');
      return { decision: 'withdraw', ownMen, estimatedDefMen, reserveMen,
        availableMen, needMen, marchMenCap, requiredRatio, ratio,
        foodNeed, ammoNeed, supplyOk, preparationHours, preparationRemainingHours, estHours, reasons };
    }
    if (availableMen < needMen) {
      reasons.push(`守備を残すと投入できる兵力が推定守備に対して不足しています（必要約${needMen}名）`);
    }
    if (!supplyOk) reasons.push('行軍に見合う糧食・弾薬の備蓄が足りません');
    if (orgPct < 45) reasons.push('部隊の組織が崩れており、進撃できる状態ではありません');
    if (remainingHours !== null
      && preparationRemainingHours + estHours + 6 > remainingHours) {
      reasons.push('残り時間では準備と到着後の戦闘が間に合いません');
    }
    const decision = reasons.length ? 'hold' : 'advance';
    if (decision === 'advance') {
      reasons.push('守備を残しても推定守備を上回る兵力と補給があり、進撃できます');
    }
    return { decision, ownMen, estimatedDefMen, reserveMen, availableMen,
      needMen, marchMenCap, requiredRatio, ratio, foodNeed, ammoNeed,
      supplyOk, preparationHours, preparationRemainingHours, estHours, reasons };
  }

  // 派遣隊の分割（戦術・戦略共通）。装備・抽象保有・熟練投資・装備充足
  // クレジットを兵力比で按分し、残留側と合計が保存されるようにする。
  let groundDetachmentSeq = 0;
  const restoredDetachments = new WeakSet();
  function splitGroundDetachment(unit, men, turn = 1, suffix = 'adv') {
    const take = Math.max(0, Math.min(unit?.manpower || 0, Math.round(men || 0)));
    if (!unit || take <= 0) return null;
    if (take >= (unit.manpower || 0)) return { unit, whole: true };
    const ratio = take / Math.max(1, unit.manpower);
    // 充足の種付けは分割前に行う（装備を減らしてから種付けすると
    // 残留・派遣隊とも充足が水増しされる）
    global.SolomonHistorical?.ensureEquipmentFill?.(unit);
    const eq = {}, abstractEq = {};
    Object.entries(unit.equipment || {}).forEach(([wk, cnt]) => {
      const mc = Math.floor((cnt || 0) * ratio);
      if (mc > 0) { eq[wk] = mc; unit.equipment[wk] = cnt - mc; }
      const abs = Math.min(eq[wk] || 0,
        Math.floor((unit.abstractEquipment?.[wk] || 0) * ratio));
      if (abs > 0) { abstractEq[wk] = abs; unit.abstractEquipment[wk] -= abs; }
    });
    const skilledTake = Math.floor((unit.skilledInvested || 0) * ratio);
    if (skilledTake > 0) unit.skilledInvested -= skilledTake;
    const creditTake = {};
    Object.entries(unit.equipmentCreditByCat || {}).forEach(([cat, n]) => {
      if (!Number.isFinite(n) || n <= 0) return;
      // 丸め残差は残留側へ寄せ、合計が保存されるようにする
      const move = Number((n * ratio).toFixed(2));
      if (move > 0) {
        creditTake[cat] = move;
        unit.equipmentCreditByCat[cat] = Number(Math.max(0, n - move).toFixed(2));
      }
    });
    unit.manpower -= take;
    global.SolomonHistorical?.computeEquipmentFill?.(unit);
    // 元部隊を複写してから按分し、編成テンプレート・経験・属性を保つ
    const detachment = {
      ...unit,
      id: `${unit.id}_${suffix}_${turn}_${++groundDetachmentSeq}_${take}_${
        (unit.manpower + take)}`,
      name: `${unit.name}（派遣隊）`,
      manpower: take,
      equipment: eq, abstractEquipment: abstractEq, skilledInvested: skilledTake,
      equipmentCreditByCat: creditTake,
      establishment: Math.max(take, Math.round((unit.establishment || unit.manpower + take) * ratio)),
      garrisonBaseEst: Number.isFinite(unit.garrisonBaseEst)
        ? Math.round(unit.garrisonBaseEst * ratio) : unit.garrisonBaseEst,
      initialGarrison: false,
      marching: undefined
    };
    delete detachment.marching;
    if (unit.equipmentNeedProfile) {
      detachment.equipmentNeedProfile = { ...unit.equipmentNeedProfile };
    }
    global.SolomonHistorical?.computeEquipmentFill?.(detachment);
    return { whole: false, unit: detachment };
  }
  // 分割の取り消し（行軍開始に失敗した場合の復元）。兵力・装備・抽象保有・
  // 熟練投資・充足クレジットを元の部隊へ戻す。二重復元では増やさない。
  function restoreGroundDetachment(from, det) {
    if (!from || !det || from === det || restoredDetachments.has(det)) return;
    restoredDetachments.add(det);
    from.manpower = (from.manpower || 0) + (det.manpower || 0);
    Object.entries(det.equipment || {}).forEach(([wk, cnt]) => {
      from.equipment = from.equipment || {};
      from.equipment[wk] = (from.equipment[wk] || 0) + cnt;
    });
    if (det.abstractEquipment) {
      from.abstractEquipment = from.abstractEquipment || {};
      Object.entries(det.abstractEquipment).forEach(([wk, cnt]) => {
        from.abstractEquipment[wk] = (from.abstractEquipment[wk] || 0) + cnt;
      });
    }
    from.skilledInvested = (from.skilledInvested || 0) + (det.skilledInvested || 0);
    if (det.equipmentCreditByCat) {
      from.equipmentCreditByCat = from.equipmentCreditByCat || {};
      Object.entries(det.equipmentCreditByCat).forEach(([cat, n]) => {
        from.equipmentCreditByCat[cat] = Number(
          ((from.equipmentCreditByCat[cat] || 0) + n).toFixed(2));
      });
    }
    global.SolomonHistorical?.computeEquipmentFill?.(from);
  }

  // 行軍取消・帰還: 進捗0なら即時取消（所属は出発拠点のままなので無副作用）。
  // 進捗がある場合は瞬間移動させず、来た道を戻る帰還行軍へ変換する
  // （防衛への瞬間増援の悪用防止）。帰還分も翌ターン容量を再予約する。
  // 既存の渋滞予約は解放関数がなく翌ターンで自然失効するため解放しない。
  function cancelLandMarch(battleState, baseId, unitId, actorSide = null) {
    const base = (battleState?.bases || []).find((b) => b.id === baseId);
    if (!base) return { ok: false, reason: '出発拠点が見つかりません。' };
    const unit = (base.groundUnits || []).find((u) => u.id === unitId);
    if (!unit) return { ok: false, reason: '部隊が見つかりません。' };
    if (actorSide && unit.owner !== actorSide) return { ok: false, reason: '同盟国の部隊の行軍取消は同盟国が担当します。' };
    if (!unit.marching) return { ok: false, reason: `${unit.name}は行軍中ではありません。` };
    const m = unit.marching;
    const progress = Math.max(0, m.progressNm || 0);
    const destName = m.toBaseName || m.toBaseId;
    const wasRetreat = Boolean(m.retreat);
    const wasReturning = Boolean(m.returning);
    // 出発拠点が敵所有化している場合は即時取消で敵拠点内に出現させない
    const originHostile = base.owner !== unit.owner
      && !(global.SolomonLogistics?.isAlliedFaction?.(base.owner, unit.owner))
      && base.accessOwner !== unit.owner;
    // 帰還行軍中は進捗0でも即時取消しない（物理的には途中にいるため
    // 駐留へ戻すと瞬間移動になる）。帰還の完了を待つ。
    if (wasReturning) return { ok: false, reason: `${unit.name}はすでに帰還行軍中です。` };
    if (progress <= 0 && !originHostile) {
      unit.marching = null;
      return { ok: true, cancelled: true, unitName: unit.name,
        summary: `${unit.name}の${destName}への行軍を取り消し、${base.short}の駐留へ戻しました。` };
    }
    const backNm = Math.max(1, progress);
    unit.marching = { toBaseId: base.id, toBaseName: base.short, progressNm: 0,
      totalNm: backNm, terrain: m.terrain, railwayId: m.railwayId,
      congestion: m.congestion, returning: true };
    const demand = Math.round(Math.max(0, unit.manpower || 0) / 20);
    if (m.railwayId) global.SolomonHistorical?.reserveRailCapacity?.(battleState, m.railwayId, demand, unit.owner, (battleState?.currentTurn || 1) + 1);
    const terrain = LAND_TERRAIN_TYPES[m.terrain] || LAND_TERRAIN_TYPES.coastal_track;
    const estHours = Math.max(1, Math.round(backNm / Math.max(0.05, marchSpeedPerHour(unit, terrain))));
    return { ok: true, returning: true, unitName: unit.name, estHours, wasRetreat,
      summary: `${unit.name}は${destName}への${wasRetreat ? '後退' : '行軍'}を中止し、${base.short}へ帰還行軍を開始しました（約${estHours}時間）。` };
  }

  // 後退行軍: 前進と同じ渋滞（路線容量）と容量予約を適用する。
  // 退路は同盟拠点への開通・通行可能路線から、渋滞込み所要距離が最短のものを選ぶ
  // （敵前後退で無条件に最悪の隘路へ突っ込ませず、既存バランスを大きく壊さない）。
  function planRetreatRoute(base, baseList, battleState, side, isAllied, men) {
  const demand = Math.round(Math.max(0, men || 0) / 20);
  const options = (base.landRoutes || [])
  .filter((lr) => (lr.openedYear || 0) <= (battleState?.eraYear || 1935)
  && (!lr.railwayId || (global.SolomonHistorical?.railwayCondition?.(battleState, lr.railwayId) ?? 100) > 0))
  // 後退先は同盟拠点に加え使用権拠点（accessOwner===side。仏印進駐・日泰同盟等）も含める
  .map((lr) => ({ lr, dst: baseList.find((x) => x.id === lr.to && (isAllied(x.owner, side) || x.accessOwner === side))}))
  .filter((x) => x.dst)
  .map((x) => {
  const cond = x.lr.railwayId
    ? (global.SolomonHistorical?.railwayCondition?.(battleState, x.lr.railwayId) ?? 100) : 100;
  const congestion = x.lr.railwayId
    ? (global.SolomonHistorical?.railCongestionFactor?.(battleState, x.lr, demand, side) || 1) : 2.5;
  // 交通結節・軌間系の個性（第2段階）: 後退行軍も前進と同じ扱い
  const transportHoursMul = 1
    + ((global.SolomonLogistics?.getBaseTransportTrait?.(base)?.marchHoursMul || 1) - 1) / 2
    + ((global.SolomonLogistics?.getBaseTransportTrait?.(x.dst)?.marchHoursMul || 1) - 1) / 2;
  const totalNm = (x.lr.nm || 15) * (cond < 50? 2: 1) * congestion * transportHoursMul;
  return {...x, cond, congestion, totalNm, demand};
  })
  .sort((a, b) => a.totalNm - b.totalNm);
  return options[0] || null;
  }
  function applyRetreatMarch(units, route, battleState, side) {
  if (!route) return null;
  units.filter((u) => (u.manpower || 0) > 0).forEach((u) => {
  u.marching = { toBaseId: route.dst.id, toBaseName: route.dst.short, progressNm: 0, totalNm: route.totalNm, terrain: route.lr.terrain || 'coastal_track', railwayId: route.lr.railwayId, congestion: route.congestion, retreat: true};
  });
  // 前進と同じく翌ターン容量を実後退兵力分だけ予約する
  const demand = Math.round(units.filter((u) => (u.manpower || 0) > 0).reduce((a, u) => a + (u.manpower || 0), 0) / 20);
  global.SolomonHistorical?.reserveRailCapacity?.(battleState, route.lr.railwayId, demand, side, (battleState?.currentTurn || 1) + 1);
  return route;
  }

  // 未使用（呼び出しゼロ）。手動陸路輸送UIを作る場合の基盤として保持する判断事項。
  // 非鉄道陸路では現状 railRemainingCapacity が容量0を返し輸送できない点に注意。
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
    const room = Math.max(0, (global.SolomonLogistics?.capOf ? global.SolomonLogistics.capOf(maxStock, supplyKey) : global.SolomonConstants.STOCK_CAP_FALLBACK) - (destBase[supplyKey] || 0));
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
    const terrainTraitMul = isDefender ? (logistics?.getBaseTerrainTrait?.(base)?.defenderMul || 1) : 1.0;
    const techMul = weightedTechMul / totalMen;
    return {
      totalMen,
      power: Math.max(1, (softPwr + hardPwr * 0.75 + armorRating * 0.6) * ammoFactor * foodFactor * bunkerMul * terrainTraitMul * techMul),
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
    hong_kong: 'urban', hanoi: 'river', haiphong: 'river', saigon: 'urban', cam_ranh: 'plain', bangkok: 'river', singapore: 'urban', rangoon: 'jungle', calcutta: 'urban', colombo: 'plain', bombay: 'plain', delhi: 'urban', madras: 'urban', karachi: 'plain', lahore: 'urban', ahmedabad: 'urban', nagpur: 'plain', hyderabad: 'plain', bangalore: 'plain', trincomalee: 'jungle', dibrugarh: 'jungle', imphal: 'mountain', manila: 'urban', davao: 'jungle', batavia: 'jungle', soerabaja: 'plain', balikpapan: 'jungle',
    jakarta: 'urban', medan: 'jungle', tarakan: 'jungle', banjarmasin: 'jungle', makassar: 'plain', menado: 'jungle', kupang: 'plain', ambon: 'jungle', sorong: 'jungle',
    kuala_lumpur: 'jungle', ipoh: 'jungle', penang: 'jungle', kuching: 'jungle', miri: 'jungle', sandakan: 'jungle',
    mandalay: 'river', myitkyina: 'jungle', toungoo: 'jungle', moulmein: 'river',
    vientiane: 'river', luang_prabang: 'mountain', da_nang: 'plain', chiang_mai: 'mountain', khorat: 'plain', hat_yai: 'jungle', kanchanaburi: 'jungle',
    baguio: 'mountain', legazpi: 'jungle', cebu: 'plain', iloilo: 'plain', zamboanga: 'jungle', puerto_princesa: 'jungle',
    darwin: 'plain', port_moresby: 'jungle', brisbane: 'plain', rabaul: 'jungle', guadalcanal: 'jungle', espiritu_santo: 'jungle',
    tinian: 'island', rota: 'island', yap: 'island', ulithi: 'island', ponape: 'island', kusaie: 'island', eniwetok: 'island', jaluit: 'island', wotje: 'island', maloelap: 'island', mili: 'island',
    bougainville: 'jungle', tulagi: 'island', new_georgia: 'jungle', admiralty: 'jungle', kavieng: 'island', santa_cruz: 'island',
    // 拠点拡充第4段階A（zone既定と異なる地形を明示）
    etorofu: 'island', amami_oshima: 'island', guisui: 'plain', bengbu: 'river', yueyang: 'river', lang_son: 'mountain',
    savannakhet: 'river', meiktila: 'plain', padang: 'jungle', labuan: 'island', jesselton: 'jungle',
    santa_isabel: 'jungle', port_blair: 'jungle', kokoda: 'mountain',
    tarawa: 'island', makin: 'island', funafuti: 'island', suva: 'island', apia: 'island', tongatapu: 'island', noumea: 'island',
    lae: 'jungle', wewak: 'jungle', hollandia: 'jungle', madang: 'jungle', milne_bay: 'jungle', buna: 'jungle',
    guam: 'island', johnston: 'island', palmyra: 'island', canton: 'island',
    townsville: 'plain', sydney: 'urban', perth: 'plain', auckland: 'plain', pearl_harbor: 'island', midway: 'island', wake: 'island', kwajalein: 'island', truk: 'island', saipan: 'island', palau: 'island', iwo_jima: 'island', chichijima: 'island', paramushiro: 'island', attu: 'island', dutch_harbor: 'island',
    hefei: 'plain', xiangyang: 'river', yichang: 'mountain', hengyang: 'plain', shaoguan: 'mountain', ganzhou: 'mountain', wenzhou: 'mountain', baoji: 'plain', yinchuan: 'plain', urumqi: 'mountain', dali: 'mountain', zhanjiang: 'plain',
    jilin: 'plain', jiamusi: 'plain', yanji: 'mountain', tonghua: 'mountain', chifeng: 'plain', hailar: 'plain', andong: 'river', yingkou: 'plain',
    ussuriysk: 'plain', blagoveshchensk: 'river', svobodny: 'plain', ulan_ude: 'mountain', irkutsk: 'mountain', krasnoyarsk: 'river', novosibirsk: 'river', omsk: 'river', kemerovo: 'plain', magadan: 'mountain', yakutsk: 'river', anadyr: 'plain', nome: 'plain', komsomolsk: 'plain', nikolaevsk: 'river', toyohara: 'mountain',
    botanko: 'mountain', tsitsihar: 'plain', fushun: 'mountain', anzan: 'plain', konan: 'mountain', seishin: 'mountain', pyongyang: 'river', busan: 'plain', dalian: 'plain', takao_tw: 'plain', naha: 'island',
    hakodate: 'mountain', asahikawa: 'plain', aomori: 'plain', akita: 'plain', kanazawa: 'plain', kyoto: 'urban', kobe: 'urban', okayama: 'plain', takamatsu: 'plain', moji: 'plain', nagasaki: 'urban', kumamoto: 'plain',
    incheon: 'plain', daejeon: 'plain', daegu: 'plain', jeonju: 'plain', gwangju: 'plain', wonsan: 'mountain', hamhung: 'plain', rajin: 'mountain', sinuiju: 'river',
    benxi: 'mountain', fuxin: 'plain', jixi: 'mountain', heihe: 'river', manzhouli: 'plain', ulanhot: 'plain', siping: 'plain', liaoyang: 'plain', suifenhe: 'mountain',
    buin: 'jungle', biak: 'jungle', morotai: 'jungle', efate: 'island', pago_pago: 'island', nauru: 'island', majuro: 'island', roi_namur: 'island', cape_gloucester: 'jungle', woleai: 'island',
    phnom_penh: 'river', kota_bharu: 'jungle', songkhla: 'plain', prachuap: 'plain', chumphon: 'jungle', akyab: 'plain', clark: 'plain', lingayen: 'plain', kendari: 'jungle', pontianak: 'river',
    sarmi_wakde: 'jungle', aitape: 'jungle', finschhafen: 'jungle', kiriwina: 'island', merauke: 'river', green_island: 'island', emirau: 'island', vella_lavella: 'island', abemama: 'island', peleliu: 'island',
    yenangyaung: 'river', pekanbaru: 'river', kalewa: 'river', kuantan: 'jungle', pattani: 'plain', tavoy: 'jungle', aparri: 'plain', tacloban: 'island', semarang: 'plain', bali: 'island',
    sanya: 'plain', haikou: 'plain', taipei: 'urban', tianjin: 'urban', okha: 'plain', bandung: 'mountain', bintan: 'jungle', alor_setar: 'plain', sabang: 'jungle', jolo: 'jungle', chittagong: 'river', dimapur: 'jungle',
    xiamen: 'island', jiujiang: 'river', lianyungang: 'plain', tangshan: 'plain', yumen: 'mountain', baoshan: 'mountain', hanzhong: 'mountain', miyako: 'island', ishigaki: 'island', mokpo: 'plain',
    adak: 'island', kiska: 'island', kodiak: 'island', thursday_island: 'island', manokwari: 'jungle', alice_springs: 'plain', qui_nhon: 'plain', ternate: 'island', kolombangara: 'island',
    // 拠点拡充第4段階B
    los_angeles: 'urban', portland: 'river', sitka: 'island', cold_bay: 'plain',
    sovetskaya_gavan: 'mountain', posyet: 'mountain', iman: 'river', borzya: 'plain',
    alexandrovsk_sakhalinsky: 'mountain', birobidzhan: 'plain',
    // 拠点追加第2段階
    barnaul: 'river', karaganda: 'plain', alma_ata: 'mountain', tashkent: 'plain', tahiti: 'island', kalgoorlie: 'plain', geraldton: 'plain', patna: 'river', christmas_island: 'island', kabul: 'mountain',
    // デンバー・エルパソ追加2027-01-01（デンバーは山麓の平原、エルパソは砂漠の平原）
    denver: 'plain', el_paso: 'plain',
    // 日本本土7拠点追加2027-01-01
    hamamatsu: 'plain', matsuyama: 'plain', miyazaki: 'plain', kushiro: 'plain', obihiro: 'plain', wakkanai: 'mountain', rumoi: 'mountain',
    // 第1候補群8件2027-01-01（哈密・喀什はオアシス平原、江陵は太白山脈東麓、シブはラジャン川）
    hami: 'plain', kashgar: 'plain', tongliao: 'plain', gangneung: 'mountain', sibu: 'river', visakhapatnam: 'plain', mount_isa: 'plain', albuquerque: 'plain',
    // 中国本土推し8件2027-01-01（伊寧・阿克蘇はオアシス平原、西寧・個旧は山地、梧州・百色・万県は河川）
    yining: 'plain', aksu: 'plain', xining: 'mountain', yantai: 'plain', wuzhou: 'river', baise: 'river', wanxian: 'river', gejiu: 'mountain',
    kuqa: 'plain', hotan: 'plain', tacheng: 'plain', altay: 'mountain', dunhuang: 'plain', wuwei: 'plain', duolun: 'plain', beihai: 'plain', yibin: 'river', simao: 'mountain', xingyi: 'mountain', linfen: 'plain', xinyang: 'plain', shangrao: 'mountain', zhijiang: 'mountain'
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
      const casualtyRate = share / Math.max(1, (u.manpower || 0));
      u.manpower = Math.max(0, (u.manpower || 0) - share);
      u.orgPct = Math.max(0, Math.min(100, (u.orgPct ?? 100) - orgLoss));
      lost += share;
      lostByOwner[u.owner] = (lostByOwner[u.owner] || 0) + share;
      Object.entries(u.equipment || {}).forEach(([wk, cnt]) => {
        if (cnt > 0 && share > 0 && rngRandom() < Math.min(0.35, 0.04 * scale + share / Math.max(500, u.manpower + share))) {
          u.equipment[wk] = cnt - 1;
          if (u.abstractEquipment?.[wk] > u.equipment[wk]) u.abstractEquipment[wk] = u.equipment[wk];
        }
      });
      if (share > 0) global.SolomonHistorical?.applyEquipmentAttrition?.(u, casualtyRate);
      else global.SolomonHistorical?.computeEquipmentFill?.(u);
    });
    base.groundUnits = (base.groundUnits || []).filter((u) => (u.manpower || 0) > 0 || u.marching);
    if (lost > 0 && battleState?.historical) {
      // 衛生後送は陣営ごとの実損耗に対してのみ計上する（全損耗を各陣営へ計上する二重計上防止）
      Object.entries(lostByOwner).forEach(([owner,ownerLost])=>{
        const medical=global.SolomonHistorical?.supportManpower?.(base,owner,'medical')||0;
        if(medical>0&&ownerLost>0){const MB=global.SolomonHistorical?.SUPPORT_BALANCE?.medical||{evacRate:0.25,fullMen:500,returnTurns:6};const back=Math.round(ownerLost*MB.evacRate*Math.min(1,medical/MB.fullMen));if(back>0){if(!Array.isArray(battleState.historical.medicalReturns))battleState.historical.medicalReturns=[];battleState.historical.medicalReturns.push({side:owner,men:back,readyTurn:currentTurn+MB.returnTurns});}}
      });
    }
    return lost;
  };
  }

  function createRetreatSide(ctx) {
    const { base, baseList, battleState, damageUnits, isAllied, logs, menOf, orderOf, ownerLabel, scale, showLog, terrain, playerSide } = ctx;
    const menText = (side, n, kind = 'claimMenGround') => side === playerSide ? `${n.toLocaleString()}名` : (global.SolomonLogistics?.approxMenText?.(n, kind ? { observer: playerSide, eraYear: battleState?.eraYear, turn: battleState?.currentTurn, key: base?.id, kind } : undefined) || '多数');
    return (list, side, enemyList) => {
    const retreating = list.filter((u) => orderOf.get(u) === 'retreat');
    if (!retreating.length) return;
    const route = planRetreatRoute(base, baseList, battleState, side, isAllied, menOf(retreating));
    const pursuers = enemyList.filter((u) => ['attack', 'encircle'].includes(orderOf.get(u)));
    if (pursuers.length) {
      const pursuitLoss = Math.round(menOf(retreating) * 0.035 * terrain.retreatLoss * scale * (0.8 + rngRandom() * 0.4));
      const lost = damageUnits(retreating, pursuitLoss, 5 * scale, { retreat: 1 });
      if (showLog && lost > 0) logs.push(`【追撃】後退する${ownerLabel(side)}部隊は追撃を受け、${menText(side, lost, 'claimMenPursuit')}を失った${side === playerSide ? '' : 'と推定'}。`);
    }
    retreating.filter((u) => (u.manpower || 0) > 0).forEach((u) => {
      u.operationOrder = 'wait'; u.operationOrderSource = 'auto'; u.reserve = false;
    });
    applyRetreatMarch(retreating, route, battleState, side);
    if (showLog) logs.push(route
      ? `【後退】${ownerLabel(side)}部隊は${isAllied(side, playerSide) ? `${route.dst.short}へ` : '後方へ'}後退を開始した${isAllied(side, playerSide) && route.congestion > 1.05 ? `（退路は混雑気味）` : isAllied(side, playerSide) ? '' : '模様'}。`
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
    const { base, battleState, logistics, ownerLabel, isAllied, isEnemy, logs, terrain, report, scale, activeUnits, attUnitsAll, defUnitsAll, attSide, defSide, showLog, orderOf, menOf, profileOf, artilleryPowerOf, screenMenOf, damageUnits, playerSide } = ctx;
    const menText = (side, n, kind = 'claimMenGround') => side === playerSide ? `${n.toLocaleString()}名` : (global.SolomonLogistics?.approxMenText?.(n, kind ? { observer: playerSide, eraYear: battleState?.eraYear, turn: battleState?.currentTurn, key: base?.id, kind } : undefined) || '多数');
    // 1. 後退と追撃
    const baseList = battleState?.bases || logistics?.bases || [];
    const retreatSide = createRetreatSide({ base, baseList, battleState, damageUnits, isAllied, logs, menOf, orderOf, ownerLabel, scale, showLog, terrain, playerSide: ctx.playerSide });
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
      const traitShellingMul = global.SolomonLogistics?.getBaseTerrainTrait?.(base)?.shellingMul || 1;
      const fortProtection = plan.isAttacker ? (1 + getEffectiveFortLevel(base) * 0.16 + (base.minefields || 0) * 0.015) / traitShellingMul : 1;
      const enemyMen = menOf(plan.enemy);
      const rawLoss = Math.min(enemyMen * 0.14, effectivePower * 0.52 * scale / fortProtection * (0.85 + rngRandom() * 0.3));
      const orgLoss = Math.min(16, (2.5 + effectivePower / 55) * scale / Math.sqrt(fortProtection));
      const lost = damageUnits(plan.enemy, Math.round(rawLoss), orgLoss, { attack: 0.9, defense: 0.75, bombard: 1.15, encircle: 0.9, wait: 1, retreat: 0.4 });
      let baseDamage = { destroyed: [], fortText: '', mineText: '' };
      if (plan.isAttacker) { baseDamage = destroyBaseByBombardment(effectivePower * terrain.baseDamage * traitShellingMul); const railText=global.SolomonHistorical?.damageRailwaysByBombardment?.(battleState,base,effectivePower,scale); if(railText) baseDamage.destroyed.push(railText); }
      const detail = {
        side: plan.side, power: Math.round(plan.power), effectivePower: Math.round(effectivePower),
        ammoNeed, ammoRatio, enemyLoss: lost, destroyed: baseDamage.destroyed,
        fortText: baseDamage.fortText, mineText: baseDamage.mineText
      };
      report.bombardment.push(detail);
      if (showLog) {
        // 敵拠点の施設・資源真値は定性化し、弾薬消費は自軍砲撃時のみ
        // （視点のないログからの真値漏れ防止。監査2026-12-26）
        const ownBase = isAllied(defSide, playerSide);
        const extras = ownBase ? [...baseDamage.destroyed, baseDamage.fortText, baseDamage.mineText].filter(Boolean)
          : [baseDamage.destroyed.length ? '集積所・施設へ被害確認' : '', baseDamage.fortText ? '要塞へ被害確認' : '', baseDamage.mineText ? '地雷原へ被害確認' : ''].filter(Boolean);
        const ammoText = plan.side === playerSide ? `弾薬消費${Math.round(ammoNeed * ammoRatio)}/${ammoNeed}${ammoRatio < 1 ? '（不足で効果低下）' : ''}。` : '';
        logs.push(`【砲撃・${base.short}】${ownerLabel(plan.side)}砲兵が直接戦闘を避けて砲撃した。${lost > 0 ? `${ownerLabel(enemySide)}側に${menText(enemySide, lost, 'claimMenBombard')}の損害${enemySide === playerSide ? '' : '（推定）'}と部隊の混乱` : `${ownerLabel(enemySide)}側の損害は確認されなかった`}${extras.length ? `、${extras.join('・')}` : ''}。${ammoText}`);
      }

      if (enemyCounterPower <= 0 && bombardPlans.some((p) => p.side === enemySide) && showLog) {
        // 敵砲兵自身が砲撃命令で応射している場合、その火力は敵側の砲撃計画で解決済み（二重発砲させない）
        logs.push(`【対抗射撃】${ownerLabel(enemySide)}砲兵も砲撃で応射している。`);
      }
      if (enemyCounterPower > 0) {
        const counterLossRaw = Math.min(menOf(plan.units) * 0.12, enemyCounterPower * 0.30 * scale * (0.85 + rngRandom() * 0.3));
        const counterLost = damageUnits(plan.units, Math.round(counterLossRaw), Math.min(12, (2 + enemyCounterPower / 70) * scale), { bombard: 1 });
        report.counterBattery.push({ side: enemySide, targetSide: plan.side, power: Math.round(enemyCounterPower), loss: counterLost });
        if (showLog) logs.push(counterLost > 0 ? `【対抗射撃】${ownerLabel(enemySide)}砲兵が砲撃部隊へ反撃し、${ownerLabel(plan.side)}側に${menText(plan.side, counterLost, 'claimMenCounter')}の損害${isAllied(plan.side, playerSide) ? '' : '（推定）'}を与えた。` : `【対抗射撃】${ownerLabel(enemySide)}砲兵が砲撃部隊へ反撃したが、${ownerLabel(plan.side)}側の損害は確認されなかった。`);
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
        if (showLog) logs.push(lostCounter > 0 ? `【逆襲】掩護歩兵が不足する${ownerLabel(plan.side)}砲兵へ${ownerLabel(enemySide)}歩兵・機甲が逆襲し、${menText(plan.side, lostCounter, 'claimMenCounterattack')}の損害${isAllied(plan.side, playerSide) ? '' : '（推定）'}を与えた。砲撃には歩兵などの掩護が必要。` : `【逆襲】掩護歩兵が不足する${ownerLabel(plan.side)}砲兵へ${ownerLabel(enemySide)}歩兵・機甲が逆襲したが、損害は確認されなかった。砲撃には歩兵などの掩護が必要。`);
      }
    });

    return { attNow, defNow, attackerBombardEffectivePower, bombardPlans, currentSides };
  }

  function battlePhaseDirectAndBreakthrough(ctx, st) {
    const { base, battleState, ownerLabel, logs, terrain, currentTurn, report, scale, attSide, defSide, showLog, orderOf, menOf, orgOf, profileOf, screenMenOf, damageUnits, playerSide } = ctx;
    const menText = (side, n, kind = 'claimMenGround') => side === playerSide ? `${n.toLocaleString()}名` : (global.SolomonLogistics?.approxMenText?.(n, kind ? { observer: playerSide, eraYear: battleState?.eraYear, turn: battleState?.currentTurn, key: base?.id, kind } : undefined) || '多数');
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
        let mul = (u.templateQuality || global.SolomonHistorical?.assignUnitTemplate?.(u,base)?.templateQuality || 1) * (global.SolomonHistorical?.equipmentCombatFactor?.(u) ?? 1) * (order === 'attack' ? 1 : order === 'encircle' ? 0.88 : order === 'defense' ? 0.78 : order === 'bombard' ? 0.28 : order === 'wait' ? 0.42 : 0.15);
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
      if (showLog) logs.push(`【直接戦闘・${base.short}】${ownerLabel(attSide)}側の損害は${attLost > 0 ? `${menText(attSide, attLost, 'claimMenDirectAtt')}${attSide === playerSide ? '' : '（推定）'}` : '確認されず'}、${ownerLabel(defSide)}側の損害は${defLost > 0 ? `${menText(defSide, defLost, 'claimMenDirectDef')}${defSide === playerSide ? '' : '（推定）'}` : '確認されなかった'}（地形:${terrain.label}${encircleFactor ? '・包囲圧力あり' : ''}${mineLoss ? `・うち地雷損害${menText(attSide, mineLoss, 'claimMenMine')}` : ''}）。`);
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
      logs.push(`【戦況・${base.short}】${base.short}の戦況は「${phase.label}」と推定される。`);
    }

    return { breakthrough, breakthroughDelta, directOrders };
  }

  function battlePhaseReserve(ctx, st) {
    const { base, ownerLabel, logs, terrain, currentTurn, report, scale, attSide, defSide, showLog, orderOf, menOf, orgOf, profileOf, damageUnits, playerSide } = ctx;
    const menText = (side, n, kind = 'claimMenGround') => side === playerSide ? `${n.toLocaleString()}名` : (global.SolomonLogistics?.approxMenText?.(n, kind ? { observer: playerSide, eraYear: ctx.battleState?.eraYear, turn: currentTurn, key: ctx.base?.id, kind } : undefined) || '多数');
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
      const reserveTargetSide = isDefenderSide ? attSide : defSide;
      if (showLog) logs.push(`【予備隊投入】${ownerLabel(side)}予備隊${menText(side, reserveMen, null)}が逆襲し、${lost > 0 ? `${ownerLabel(reserveTargetSide)}側に${menText(reserveTargetSide, lost, 'claimMenReserve')}の損害${reserveTargetSide === playerSide ? '' : '（推定）'}を与えた` : `${ownerLabel(reserveTargetSide)}側の損害は確認されなかった`}。${base.short}の戦況は「${getBreakthroughPhase(breakthrough).label}」と推定される。`);
      return true;
    };
    ({ att: attNow, def: defNow } = currentSides());
    commitReserve(defNow, attNow, defSide, true);
    ({ att: attNow, def: defNow } = currentSides());
    commitReserve(attNow, defNow, attSide, false);

    return { breakthrough, attackerReserveCommitted };
  }

  function battlePhaseRecoveryAndCapture(ctx, st) {
    const { base, battleState, logistics, ownerLabel, isAllied, logs, combatMarkers, terrain, currentTurn, report, scale, attSide, defSide, showLog, orderOf, menOf, orgOf, occupationMenOf, playerSide } = ctx;
    let breakthrough = st.breakthrough;
    const { currentSides, breakthroughDelta, attackerReserveCommitted } = st;
    const baseList = battleState?.bases || logistics?.bases || [];
    let attNow, defNow;
    // 6. 回復・崩壊・占領
    ({ att: attNow, def: defNow } = currentSides());
    [...attNow, ...defNow].forEach((u) => {
      const order = orderOf.get(u);
      const sig=(global.SolomonHistorical?.signalsFactor?.(base,u.owner)||1)*(['jungle','island'].includes(terrain.key)&&((global.SolomonHistorical?.supportManpower?.(base,u.owner,'medical')||0)>=(global.SolomonHistorical?.SUPPORT_BALANCE?.medical?.jungleThresholdMen??500))?(global.SolomonHistorical?.SUPPORT_BALANCE?.medical?.jungleOrgMul??1.3):1)*Math.min(1.20,(global.SolomonLogistics?.getBaseClimateTrait?.(base)?.orgRecoveryMul ?? 1)*(global.SolomonLogistics?.getBaseProvisionTrait?.(base)?.orgRecoveryMul ?? 1)*(global.SolomonLogistics?.getBaseHistoryTrait?.(base)?.orgRecoveryMul ?? 1)*(global.SolomonLogistics?.getBaseCivicTrait?.(base)?.orgRecoveryMul ?? 1));if (order === 'wait') u.orgPct = Math.min(100, (u.orgPct ?? 100) + 9 * scale * sig); // 気候・医療保養・歴史象徴の個性: マラリア地帯は鈍く療養地と首都は速い（衛生隊補助とは別チャネル、合成上限1.20）
      else if (order === 'defense') u.orgPct = Math.min(100, (u.orgPct ?? 100) + (isReserveActive(u, order, currentTurn) ? 5 : 3) * scale * sig);
      else if (order === 'bombard') u.orgPct = Math.max(0, (u.orgPct ?? 100) - 1.5 * scale);
    });

    const attMen = menOf(attNow), defMen = menOf(defNow);
    const attOrg = orgOf(attNow), defOrg = orgOf(defNow);
    const frontPct = attMen + defMen > 0 ? Math.max(0, Math.min(100, Math.round(attMen / (attMen + defMen) * 10) * 10)) : 0; // 兵力比は10刻み帯で保存（監査2026-12-28）
    const phase = getBreakthroughPhase(breakthrough);
    base.groundBattle = attNow.length && defNow.length
      ? { active: true, attackerSide: attSide, defenderSide: defSide, attPct: frontPct, defPct: 100 - frontPct, breakthrough: Math.round(breakthrough), phase: phase.key, phaseLabel: phase.label, battleTerrain: terrain.key }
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
        base.groundBattle = { active: true, attackerSide: attSide, defenderSide: defSide, attPct: 100, defPct: 0, awaitingOccupation: true, breakthrough: Math.round(breakthrough), phase: getBreakthroughPhase(breakthrough).key, phaseLabel: getBreakthroughPhase(breakthrough).label, battleTerrain: terrain.key };
        if (showLog) logs.push(`【占領部隊不足】${base.short}の守備隊は壊滅・崩壊したが、砲撃部隊だけでは占領できない。歩兵・機甲などの占領戦力が必要。`);
      }
    } else if (attNow.length && !attackerReserveCommitted && ((attOrg <= 12 && defMen > attMen * 1.8) || (attOrg <= 22 && defMen > attMen * 3.5))) {
      const route = planRetreatRoute(base, baseList, battleState, attSide, isAllied, menOf(attNow));
      const encircled = defNow.some((u) => orderOf.get(u) === 'encircle');
      if (route && !encircled) {
        applyRetreatMarch(attNow, route, battleState, attSide);
        base.groundBattle = null;
        if (showLog) logs.push(`【攻勢頓挫・後退】${ownerLabel(attSide)}部隊は組織の混乱により${isAllied(attSide, playerSide) ? `${route.dst.short}へ` : '後方へ'}後退した${isAllied(attSide, playerSide) && route.congestion > 1.05 ? '（退路が混雑し、所要時間が増えている）' : ''}。`);
      } else {
        base.groundUnits = (base.groundUnits || []).filter((u) => !attNow.includes(u));
        base.groundBattle = null;
        if (showLog) logs.push(encircled
          ? `【包囲殲滅】${base.short}の${ownerLabel(attSide)}部隊は退路を遮断され投降・壊滅した。`
          : `【攻勢頓挫】${base.short}の${ownerLabel(attSide)}部隊は撃退された。`);
      }
    }

    // 潜在記録の保持方針（真値漏れ残課題2026-12-28）: 表示用報告には
    // ログと局面名だけを残し、正確な兵力・要塞・地雷原・突破度は保存しない。
    // 非関与戦闘のログも残さない
    base.lastOperationReport = {
      turn: battleState?.currentTurn || null,
      logs: showLog ? logs.slice(-12) : [],
      battleTerrain: terrain.key,
      phaseLabel: getBreakthroughPhase(breakthrough).label
    };
    return { logs, combatMarkers, report };
  }

  function resolveBaseGroundBattle(base, battleState = null, playerSide = 'JP', timeSpanHours = global.SolomonConstants.STRATEGIC_TURN_HOURS, options = {}) {
    const logistics = global.SolomonLogistics;
    const ownerLabel = logistics?.ownerLabel || ((s) => s);
    const getAlliance = logistics?.getAllianceKey || ((s) => (global.SolomonConstants.FALLBACK_ALLIANCE_AXIS.includes(s) ? 'AXIS' : 'ALLIES'));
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
    const scale = Math.max(0.02, Math.min(1, timeSpanHours / global.SolomonConstants.STRATEGIC_TURN_HOURS));
    const activeUnits = () => (base.groundUnits || []).filter((u) => !u.marching && (u.manpower || 0) > 0);
    (base.groundUnits || []).forEach((u) => {
      if (!Number.isFinite(u.manpower) || u.manpower < 0) u.manpower = 0;
      if (!Number.isFinite(u.orgPct)) u.orgPct = 100;
      u.orgPct = Math.max(0, Math.min(100, u.orgPct));
    });
    let units = activeUnits();
    if (!units.length) { base.groundBattle = null; return { logs, combatMarkers, report }; }

    if (base.owner === 'NEUTRAL') {
      // 判断5＋監査修正2026-12-25: NEUTRAL守備隊（モンゴル軍・チベット軍）は
      // 守備側として扱う。使用権保持陣営（accessOwner）とその同盟も守備側で、
      // 現地守備隊とは交戦しない（ソ連使用権下ウランバートルでソ連実部隊と
      // モンゴル守備隊が戦う欠陥の是正）。守備側だけなら戦闘も占領も起きず、
      // 第三国の侵入部隊が来れば中立侵犯として交戦状態でなくても双方に
      // 損害が出る。守備側が壊滅・崩壊して初めて占領できる。
      const accessSide = base.accessOwner && base.accessOwner !== 'NEUTRAL' ? base.accessOwner : null;
      const isAccessSide = (u) => Boolean(accessSide && (u.owner === accessSide || isAllied(u.owner, accessSide)));
      const neutralDefenders = units.filter((u) => u.owner === 'NEUTRAL');
      const defenders = units.filter((u) => u.owner === 'NEUTRAL' || isAccessSide(u));
      const invaders = units.filter((u) => u.owner !== 'NEUTRAL' && !isAccessSide(u));
      if (!invaders.length) { base.groundBattle = null; return { logs, combatMarkers, report }; }
      const winnerSide = invaders[0].owner;
      const occupiers = invaders.filter((u) => isAllied(u.owner, winnerSide));
      // 中立侵犯ペナルティは占領完了時ではなく、守備隊との交戦開始＝初回侵入で発火
      logistics?.applyNeutralViolationPenalty?.(base, winnerSide, battleState, logs);
      let others = units.filter((u) => !occupiers.includes(u));
      // 守備側が現地守備隊のみで組織崩壊し、侵入側が大きく優勢なら守備隊は
      // 壊走・投降する（通常戦闘の崩壊判定と同趣旨。使用権側の実部隊は対象外）
      if (others.length && others.every((u) => u.owner === 'NEUTRAL')) {
        const attMen0 = occupiers.reduce((a, u) => a + Math.max(0, u.manpower || 0), 0);
        const defMen0 = others.reduce((a, u) => a + Math.max(0, u.manpower || 0), 0);
        const defOrg0 = defMen0 > 0
          ? others.reduce((a, u) => a + (u.orgPct ?? 100) * Math.max(0, u.manpower || 0), 0) / defMen0 : 0;
        if ((defOrg0 <= 14 && attMen0 > defMen0 * 1.55) || (defOrg0 <= 24 && attMen0 > defMen0 * 3.5)) {
          base.groundUnits = (base.groundUnits || []).filter((u) => u.owner !== 'NEUTRAL' || u.marching);
          if (isAllied(winnerSide, playerSide)) logs.push(`【守備隊崩壊】${base.short}の現地守備隊は組織的抵抗力を喪失し壊走・投降しました。`);
          others = (base.groundUnits || []).filter((u) => !u.marching && (u.manpower || 0) > 0 && !occupiers.includes(u));
        }
      }
      if (others.length) {
        // 敵対部隊同居中は先頭陣営が即占領しない。交戦中なら双方に損害を与え contested とする
        const otherInvader = others.find((u) => u.owner !== 'NEUTRAL' && !isAccessSide(u));
        const otherSide = defenders.length ? (accessSide || 'NEUTRAL') : (otherInvader?.owner || others[0].owner);
        const atWar = defenders.length > 0
          || (otherInvader && logistics?.areFactionsAtWar?.(winnerSide, otherInvader.owner, battleState?.eraYear || 1935, battleState?.eraMonth || 1));
        if (atWar) {
          const lossRate = 0.03 * scale;
          [[occupiers, others], [others, occupiers]].forEach(([mine, enemy]) => {
            const enemyMen = enemy.reduce((a, u) => a + Math.max(0, u.manpower || 0), 0);
            const myMen = mine.reduce((a, u) => a + Math.max(0, u.manpower || 0), 0);
            const lost = Math.min(myMen, Math.round(enemyMen * lossRate));
            mine.forEach((u) => {
              const share = myMen > 0 ? Math.round(lost * Math.max(0, u.manpower || 0) / myMen) : 0;
              const casualtyRate = share / Math.max(1, u.manpower || 0);
              u.manpower = Math.max(0, (u.manpower || 0) - share);
              u.orgPct = Math.max(10, (u.orgPct ?? 100) - 4 * scale);
              if (share > 0) global.SolomonHistorical?.applyEquipmentAttrition?.(u, casualtyRate);
            });
          });
          base.groundUnits = (base.groundUnits || []).filter((u) => u.marching || (u.manpower || 0) > 0);
        }
        const attMen = occupiers.reduce((a, u) => a + Math.max(0, u.manpower || 0), 0);
        const defMen = others.reduce((a, u) => a + Math.max(0, u.manpower || 0), 0);
        const frontPct = attMen + defMen > 0 ? Math.round(attMen / (attMen + defMen) * 10) * 10 : 50;
        base.groundBattle = { active: true, contested: true, attackerSide: winnerSide, defenderSide: otherSide, attPct: frontPct, defPct: 100 - frontPct, breakthrough: Math.round(breakthrough), phase: 'stalemate', phaseLabel: '中立拠点で対峙', battleTerrain: terrain.key };
        if (isAllied(winnerSide, playerSide) || isAllied(otherSide, playerSide)) logs.push(neutralDefenders.length
          ? `【中立侵犯・守備隊抵抗】${base.short}の現地守備隊が抵抗しており、占領は完了していません。`
          : `【中立拠点対峙】${base.short}では敵対部隊が同居しているため占領できず、${atWar ? '交戦が続いています' : '対峙状態です'}。`);
        return { logs, combatMarkers, report };
      }
      // 占領判定では組織率低下による自動retreat扱いを外す（監査修正: 守備壊滅後も
      // 攻撃側org下限で占領戦力0となり占領できないデッドロックの是正）。
      // プレイヤーが明示的に後退・待機・砲撃を命じた部隊だけ占領戦力に数えない。
      const occupationMen = occupiers.reduce((a, u) => {
        if (!getUnitBranchProfile(u).isScreenBranch) return a;
        const explicit = u.owner === playerSide && u.operationOrderSource === 'player' ? u.operationOrder : null;
        if (explicit && !['attack', 'defense', 'encircle'].includes(explicit)) return a;
        return a + Math.max(0, u.manpower || 0);
      }, 0);
      if (occupationMen >= 250) {
        logistics?.captureBase?.(base, winnerSide, battleState, logs);
        report.captured = base.owner === winnerSide;
      } else {
        base.groundBattle = { active: true, attackerSide: winnerSide, defenderSide: 'NEUTRAL', attPct: 100, defPct: 0, awaitingOccupation: true, breakthrough: Math.round(breakthrough), phase: getBreakthroughPhase(breakthrough).key, phaseLabel: getBreakthroughPhase(breakthrough).label, battleTerrain: terrain.key };
        if (isAllied(winnerSide, playerSide)) logs.push(`【占領部隊不足】${base.short}は無人だが、砲兵・後方部隊だけでは占領できない。歩兵・機甲などの占領戦力が必要。`);
      }
      return { logs, combatMarkers, report };
    }

    // 攻守は外交ペア基準: 守備=拠点所有者と同盟、攻撃=所有者と敵対・交戦（中立第三者は不参加）。
    // ただし占領は交戦中のみ（captureBase側でゲート。ノモンハン限定紛争では戦闘のみで占領不可）
    const isEnemy = logistics?.isEnemyFaction || ((a, b) => a !== b && getAlliance(a) !== getAlliance(b));
    const defUnitsAll = units.filter((u) => isAllied(u.owner, base.owner));
    // 平時の条約駐屯（支那駐屯軍の北平・天津・唐山・山海関分遣隊など初期配置の外国部隊）は
    // 敵対関係だけでは攻撃側にならない。交戦中、増派・進撃した非初期部隊、または
    // プレイヤーが明示的に攻撃・砲撃・包囲を命じた場合のみ地上戦になる。
    const atWarWithOwner = (side) => Boolean(global.SolomonHistorical?.isWarPair?.(side, base.owner, battleState));
    const attTriggerSides = new Set(units.filter((u) => isEnemy(u.owner, base.owner)
      && (atWarWithOwner(u.owner) || u.initialGarrison === false
        || (u.operationOrderSource === 'player' && ['attack', 'bombard', 'encircle'].includes(u.operationOrder)))).map((u) => u.owner));
    // 攻撃が成立した陣営は、防御命令の掩護歩兵なども含めて全員が戦闘参加する
    // （掩護が orderOf に入らず逆襲判定で数えられない欠陥の防止）
    const attUnitsAll = units.filter((u) => isEnemy(u.owner, base.owner) && attTriggerSides.has(u.owner));
    const attSide = attUnitsAll[0]?.owner || null;
    const defSide = base.owner;
    if (base.groundBattle?.attackerSide && attSide && !isAllied(base.groundBattle.attackerSide, attSide)) {
      breakthrough = 0;
      report.breakthroughBefore = 0;
      report.breakthroughAfter = 0;
    }
    const showLog = attSide ? (isAllied(attSide, playerSide) || isAllied(defSide, playerSide)) : isAllied(defSide, playerSide); // 遠方AI同士の詳細は表示しない（占領結果は別途公開）

    const orderOf = new Map();
    attUnitsAll.forEach((u) => orderOf.set(u, getEffectiveOperationOrder(u, false, playerSide)));
    defUnitsAll.forEach((u) => orderOf.set(u, getEffectiveOperationOrder(u, true, playerSide)));
    const menOf = (list) => list.reduce((a, u) => a + Math.max(0, u.manpower || 0), 0);
    const orgOf = (list) => { const men = menOf(list); return men > 0 ? list.reduce((a, u) => a + (u.orgPct ?? 100) * Math.max(0, u.manpower || 0), 0) / men : 0; };
    const profileOf = (u) => getUnitBranchProfile(u);
    const aiCtx = { base, breakthrough, currentTurn, orderOf, playerSide };
    prepareAiOperationOrders(aiCtx, attUnitsAll, false);
    prepareAiOperationOrders(aiCtx, defUnitsAll, true);
    const artilleryPowerOf = (list) => list.reduce((a, u) => a + profileOf(u).artilleryPower * ((u.orgPct ?? 100) / 100) * (global.SolomonHistorical?.equipmentCombatFactor?.(u) ?? 1), 0);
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
        base.groundBattle = { active: true, attackerSide: attSide, defenderSide: defSide, attPct: 100, defPct: 0, awaitingOccupation: true, breakthrough: Math.round(breakthrough), phase: getBreakthroughPhase(breakthrough).key, phaseLabel: getBreakthroughPhase(breakthrough).label, battleTerrain: terrain.key };
        if (showLog) logs.push(`【占領部隊不足】${base.short}の守備隊はいないが、砲兵・後方部隊だけでは占領できない。歩兵・機甲などの占領戦力が必要。`);
      }
      return { logs, combatMarkers, report };
    }
    if (!attUnitsAll.length) { base.groundBattle = null; return { logs, combatMarkers, report }; }

    if (showLog) {
      const orderSummary = (list, side) => isAllied(side, playerSide)
        ? list.map((u) => `${u.name}:${OPERATION_ORDERS[orderOf.get(u)].label}`).join('・')
        : (side === attSide ? '攻撃態勢と推定（部隊・命令詳細は不明）' : '防御態勢と推定（部隊・命令詳細は不明）');
      logs.push(`【作戦命令・${base.short}】${ownerLabel(attSide)}側 ${orderSummary(attUnitsAll, attSide)} ／ ${ownerLabel(defSide)}側 ${orderSummary(defUnitsAll, defSide)}`);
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
              if (detail.length) { global.SolomonHistorical?.computeEquipmentFill?.(u); if (isAllied(u.owner, playerSide)) logs.push(`・悪路行軍により${u.name}の${detail.join('・')}が故障・落伍しました。`); }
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
          // 帰還行軍の到着先は所属拠点そのもの。同一配列へ push して filter で
          // 除去すると部隊が消滅するため、移動せず駐留へ戻す（敵所有化していた
          // 場合は下の突入・占領判定をそのまま通す）。
          const sameBase = dst === b;
          if (!sameBase) (dst.groundUnits = dst.groundUnits || []).push(u);
          // 敵部隊の正確な部隊名・兵員数は出さない（真値漏れ。全体点検2026-12-29）
          if (isAllied(u.owner, playerSide)) logs.push(`【陸路到着】${u.name}（${u.manpower}名）が${dst.name}へ到達しました！`);
          else if (isAllied(dst.owner, playerSide)) logs.push(`【敵部隊到達】敵陸上部隊が${dst.name}へ到達しました（規模不明）。`);
          if (dst.owner === 'NEUTRAL') {
            // 使用権保持陣営とその同盟は守備側で、現地守備隊と交戦せず占領もしない
            const isAccessSide = (owner) => Boolean(dst.accessOwner && dst.accessOwner !== 'NEUTRAL'
              && (owner === dst.accessOwner || isAllied(owner, dst.accessOwner)));
            if (isAccessSide(u.owner)) {
              dst.groundBattle = null;
            } else {
              // 中立侵犯ペナルティは到着＝初回侵入時点で発火（占領完了を待たない）
              logistics?.applyNeutralViolationPenalty?.(dst, u.owner, battleState, logs);
              const hostileHere = (dst.groundUnits || []).some((x) => x !== u && !x.marching && (x.manpower || 0) > 0 && !isAllied(x.owner, u.owner));
              // 中立拠点の占領には歩兵・機甲の占領戦力250名以上が必要（上陸占領と同条件）。
              // 組織率低下による自動retreat扱いは占領判定から外す（デッドロック是正）。
              const occupationMen = (dst.groundUnits || [])
                .filter((x) => !x.marching && (x.owner === u.owner || isAllied(x.owner, u.owner)) && !isAccessSide(x.owner))
                .reduce((a, x) => {
                  if (!getUnitBranchProfile(x).isScreenBranch) return a;
                  const explicit = x.owner === playerSide && x.operationOrderSource === 'player' ? x.operationOrder : null;
                  if (explicit && !['attack', 'defense', 'encircle'].includes(explicit)) return a;
                  return a + Math.max(0, x.manpower || 0);
                }, 0);
              if (hostileHere) {
                dst.groundBattle = { active: true, contested: true, attackerSide: u.owner, defenderSide: dst.accessOwner || (dst.groundUnits || []).find((x) => x !== u && !isAllied(x.owner, u.owner))?.owner || 'NEUTRAL', attPct: 50, defPct: 50, breakthrough: 0, phase: 'stalemate', phaseLabel: '中立拠点で対峙', battleTerrain: getBattleTerrain(dst).key };
                if (isAllied(u.owner, playerSide)) logs.push(`【中立拠点対峙】${dst.short}には敵対部隊がいるため占領できません。`);
              }
              else if (occupationMen >= 250) logistics?.captureBase?.(dst, u.owner, battleState, logs);
              else {
                dst.groundBattle = { active: true, attackerSide: u.owner, defenderSide: 'NEUTRAL', attPct: 100, defPct: 0, awaitingOccupation: true, breakthrough: 0, phase: 'stalemate', phaseLabel: '占領部隊不足', battleTerrain: getBattleTerrain(dst).key };
                if (isAllied(u.owner, playerSide)) logs.push(`【占領部隊不足】${dst.short}へ到達したが占領戦力（歩兵・機甲）が250名未満のため、拠点占領は完了していません。`);
              }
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
          return sameBase;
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
        // 装備充足: 必要数は兵力配分で割り戻し、抽象保有はカテゴリごと引き継ぐ（参照共有しない）
        equipmentNeedProfile: { [cat]: ((u.equipmentNeedProfile?.[cat]
          || global.SolomonHistorical?.EQUIPMENT_FILL_BALANCE?.unitProfiles?.[cat === 'infantryWeapon' ? 'infantry' : cat]?.[cat]
          || 6) * totalMen / Math.max(1, menAlloc[i])) },
        equipmentCreditByCat: (u.equipmentCreditByCat?.[cat] > 0
          ? { [cat]: u.equipmentCreditByCat[cat] } : {}),
        equipmentFillBaseline: u.equipmentFillBaseline,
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
      Object.entries(orphanEquipment).forEach(([k]) => {
        const cat = GROUND_WEAPON_TYPES[k]?.category || 'infantryWeapon';
        if (u.equipmentCreditByCat?.[cat] > 0) {
          largest.equipmentCreditByCat = largest.equipmentCreditByCat || {};
          largest.equipmentCreditByCat[cat] = (largest.equipmentCreditByCat[cat] || 0) + u.equipmentCreditByCat[cat];
        }
      });
    }
    newUnits.forEach((nu) => global.SolomonHistorical?.ensureEquipmentFill?.(nu, base));
    base.groundUnits.splice(idx, 1, ...newUnits);
    return { ok: true, names: newUnits.map((x) => x.name) };
  }
  global.SolomonGround = { splitUnitByBranch, OPERATION_ORDERS, getBattleTerrain, getBreakthroughPhase, setReserve, getUnitBranchProfile, getDefaultOperationOrder, getEffectiveOperationOrder, setOperationOrder, getEffectiveFortLevel,
    LAND_TERRAIN_TYPES,
    GROUND_WEAPON_TYPES,
    cloneGroundUnits,
    startLandMarch,
    cancelLandMarch,
    landMarchQuote,
    evaluateGroundAdvancePlan,
    splitGroundDetachment,
    restoreGroundDetachment,
    transferLandSupply,
    calcGroundForceCombatPower,
    resolveBaseGroundBattle,
    processHourlyGroundOperations
  };
})(window);