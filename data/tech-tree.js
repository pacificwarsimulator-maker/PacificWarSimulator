(function(global) {
  const TREE_TABS = [
    { key: 'weapon_naval', label: '[海兵] 海軍兵器開発', cols: 8, desc: '艦艇・魚雷の設計→試作→量産と、造船・対潜・防空など海軍基礎技術（1935〜1948）' },
    { key: 'weapon_army',  label: '[陸兵] 陸軍兵器開発', cols: 8, desc: '戦車・火砲・舟艇・高射砲の設計→試作→量産と、歩兵・設営・要塞など陸軍基礎技術（1935〜1948）' },
    { key: 'weapon_air',   label: '[空兵] 航空兵器開発', cols: 8, desc: '航空機の派生型系譜・if改修を含む設計→試作→量産と、航続・防弾など航空基礎技術（1935〜1948）' },
    { key: 'science',  label: '[科] 科学・工業力ツリー',   cols: 8, desc: '基礎工業力(I〜IV)・民需工業力(I〜IV)・電子工学・レーダー・暗号戦・決戦兵器（1935〜1948）' },
    { key: 'doctrine', label: '[訓] 戦訓ツリー',           cols: 8, desc: '訓練（演習）・実戦・歴史イベントで得た戦訓ポイントによる独自ドクトリン確立' }
  ];

  // [key, name, minYear, requiredDays, tier, col, prereq, mutuallyExclusive, effect, desc]
  const JP_TECH_ROWS = {
    naval: [
      // Tier 0 (1935)
      ['jp_nav_treaty_exit', '条約脱退建艦研究・艦政本部拡張', 1935, 140, 0, 2, [], [], { researchSlotsBonus: 1, buildSpeedMul: 1.03 }, 'ワシントン・ロンドン軍縮条約失効に備えた大型艦艇設計基盤の拡充（研究枠+1・建艦速度+3%）'],
      ['jp_nav_oxygen_torp', '九三式酸素魚雷（艦載61cm）制式化', 1933, 145, 0, 6, [], [], {}, '無航跡・長射程の重雷装水雷戦隊戦力を確立（航空魚雷改二・特殊潜航艇の開発基盤。魚雷威力そのものは艦級諸元に含む）'],

      // Tier 1 (1936〜1937)
      ['jp_nav_hull_strength', '艦体強度・復原性改善（第四艦隊教訓）', 1936, 155, 1, 0, ['jp_nav_treaty_exit'], [], { buildSpeedMul: 1.04 }, '電気溶接見直しと船体補強による荒天耐性・造船効率向上'],
      ['jp_yamato_design', '大和型超弩級戦艦基本設計（マル三計画）', 1937, 220, 1, 2, ['jp_nav_treaty_exit'], ['jp_nav_cv_mass_plan'], { unlockHulls: ['yamato_bb'] }, '排他分岐（><）：46cm砲搭載の超大型戦艦「大和型」建造計画を承認する大艦巨砲路線'],
      ['jp_nav_cv_mass_plan', '大型正規空母量産・航空優先建艦', 1937, 210, 1, 4, ['jp_nav_treaty_exit'], ['jp_yamato_design'], { unlockHulls: ['shokaku_cv'], buildSpeedMul: 1.07 }, '排他分岐（><）：翔鶴型正規空母の建造を最優先し機動部隊を拡充する航空主兵路線'],
      ['jp_nav_torp_reload', '次発装填装置・九二式四連装発射管量産', 1937, 165, 1, 6, ['jp_nav_oxygen_torp'], [], {}, '水雷戦隊の連続雷撃能力と艦隊夜戦火力を標準化（特殊潜航艇開発の前提）'],

      // Tier 2 (1938〜1940)
      ['jp_asw_sonar93', '九三式水中聴音機・探信儀', 1936, 190, 2, 0, ['jp_nav_hull_strength'], [], { shipAswMul: 1.10 }, '駆逐艦・軽巡の潜水艦探知能力を向上'],
      ['jp_nav_shokaku_std', '翔鶴型大型空母設計標準化', 1939, 200, 2, 2, ['jp_yamato_design'], [], { unlockHulls: ['shokaku_cv'] }, '大艦巨砲路線下でも新型正規空母（翔鶴型）の建造を承認'],
      ['jp_nav_taiho_armored', '大鳳型装甲空母・飛行甲板防御設計', 1940, 230, 2, 4, ['jp_nav_cv_mass_plan'], [], { unlockHulls: ['taiho_cv'] }, '急降下爆撃に耐える装甲飛行甲板を備えた重防御正規空母を実用化'],
      ['jp_midget_sub', '特殊潜航艇（甲標的）実戦化', 1940, 195, 2, 5, ['jp_nav_torp_reload'], [], { unlockUnits: ['kohyoteki_ss'] }, '母潜・基地発進による泊地隠密奇襲が可能'],
      ['jp_torp_mod2', '九一式航空魚雷 改二', 1938, 190, 2, 7, ['jp_nav_oxygen_torp'], [], { torpedoKey: 'type91_mod2' }, '安定枠板と浅深度航走機構の完成'],

      // Tier 3 (1940〜1942)
      ['jp_nav_akizuki_plan', '乙型（秋月型）防空駆逐艦設計', 1940, 210, 3, 1, ['jp_asw_sonar93'], [], { unlockHulls: ['akizuki_dd'], shipAaMul: 1.06 }, '長10cm連装高角砲搭載の艦隊防空駆逐艦を実用化'],
      ['jp_nav_unryu_plan', '雲龍型戦時標準空母（改⑤計画）', 1942, 540, 3, 3, ['jp_nav_hull_strength'], [], { unlockHulls: ['unryu_cv'], buildSpeedMul: 1.09 }, '翔鶴型の船体設計を簡略化した量産型正規空母（排他分岐のどちらを選んでも到達可能）'],
      ['jp_nav_type3_dc', '二式爆雷・三式爆雷投射機整備', 1942, 220, 3, 0, ['jp_asw_sonar93'], [], { shipAswMul: 1.17 }, '深深度潜航する米新鋭潜水艦への爆雷攻撃力を強化'],
      ['jp_torp_mod3', '九一式航空魚雷 改三（炸薬増量）', 1941, 235, 3, 7, ['jp_torp_mod2'], [], { torpedoKey: 'type91_mod3' }, '大型艦の装甲帯突破力を強化'],

      // Tier 4 (1943〜1944)
      ['jp_nav_escort_kaibokan', '海防艦量産・戦時標準船建造体制', 1944, 230, 4, 0, ['jp_nav_type3_dc'], [], { shipAswMul: 1.18, shipAaMul: 1.09, unlockHulls: ['ao_tl2', 'tp_2a_standard', 'tp_aa_escort_ship'] }, '海上護衛総司令部向けの対潜・対空護衛強化と、戦時標準船（TL2型油槽船・2A型輸送船・防空基幹船）の建造体制'],
      ['jp_nav_shinano_conv', '大和型改装・超大型装甲空母群整備', 1943, 270, 4, 3, ['jp_yamato_design'], [], { unlockHulls: ['shinano_cv'], buildSpeedMul: 1.11 }, '大型船体を転用した超大型航空母艦の建造能力を獲得'],
      ['jp_i400_seiran', '伊400型潜特型（水中空母）建造計画', 1943, 285, 4, 5, ['jp_midget_sub'], [], { unlockUnits: ['i400_ss'] }, '特殊攻撃機「晴嵐」3機搭載の超大型潜水艦'],
      ['jp_torp_mod7', '九一式航空魚雷 改七（高高度投下）', 1944, 280, 4, 7, ['jp_torp_mod3'], [], { torpedoKey: 'type91_mod7' }, '420kg大型炸薬・高速高高度雷撃対応型'],

      // Tier 5 (1945〜1947)
      ['jp_nav_super_yamato', '超大和型（51cm砲）最終決戦戦艦計画', 1946, 320, 5, 2, ['jp_yamato_design'], [], { unlockHulls: ['super_yamato_bb'] }, '九四式51cm連装砲搭載・基準排水量7万トン級の究極戦艦'],
      ['jp_nav_i201_highspeed', '伊201型潜高型・水中高速潜水艦隊', 1945, 260, 5, 5, ['jp_i400_seiran'], [], { unlockUnits: ['i201_ss'] }, '水中速力19ノットを誇る高出力蓄電池潜水艦の実用化'],
      ['jp_nav_koryu_midget', '蛟龍（丁型）・沿岸防備量産潜航艇', 1945, 220, 5, 6, ['jp_midget_sub'], [], { unlockUnits: ['koryu_ss'] }, '自己充電発電機を備えた量産型特殊潜航艇による本土沿岸防衛網']
    ],

    army: [
      // Tier 0 (1935)
      ['jp_arm_inf_1936', '歩兵装備刷新・九二式重機関銃増備', 1935, 135, 0, 3, [], [], { amphibPrepEffMul: 1.03, groundAttackMul: 1.03 }, '歩兵連隊の九二式重機関銃・歩兵砲配備を標準化'],

      // Tier 1 (1937〜1938)
      ['jp_army_1937', '機甲・重砲整備体制（九七式中戦車・九六式15cm榴弾砲量産）', 1937, 180, 1, 1, ['jp_arm_inf_1936'], [], { groundAttackMul: 1.06 }, '大陸戦線および陣地突破に向けた機甲・重砲火力刷新'],
      ['jp_arm_landing_1937', '大発動艇量産・特種船（神州丸）運用', 1937, 175, 1, 3, ['jp_arm_inf_1936'], [], { amphibPrepEffMul: 1.06 }, '敵前強襲上陸と泊地揚陸能力を強化'],
      ['jp_arm_aa_1938', '八八式7.5cm野戦高射砲・陣地防空網', 1938, 170, 1, 5, ['jp_arm_inf_1936'], [], { baseAaMul: 1.05 }, '野戦および重要拠点の初期防空火力を底上げ'],
      ['jp_arm_eng_corps_38', '海軍建築部・土木機械研究', 1938, 165, 1, 7, ['jp_arm_inf_1936'], [], { machineryMul: 1.06 }, '前線飛行場・泊地の設営を担う建築部と土木機械の研究（特設設営隊の編成は1941〜42年）'],

      // Tier 2 (1940〜1941)
      ['jp_arm_heavy_armor', '機動砲兵旅団強化路線（一式中戦車量産）', 1940, 220, 2, 0, ['jp_army_1937'], ['jp_arm_amphib_special'], { groundAttackMul: 1.11, amphibPrepEffMul: 1.07 }, '排他分岐（><）：大陸・要塞攻略を重視した中戦車・重砲火力路線'],
      ['jp_arm_amphib_special', '水陸両用戦車・陸戦隊装備刷新路線（特二式内火艇）', 1940, 220, 2, 2, ['jp_arm_landing_1937'], ['jp_arm_heavy_armor'], { amphibPrepEffMul: 1.12, groundAttackMul: 1.07 }, '排他分岐（><）：島嶼強襲上陸と水陸両用戦車を重視する南方作戦路線'],
      ['jp_arm_aa_1940', '八九式12.7cm高角砲・基地防空網拡充', 1940, 200, 2, 5, ['jp_arm_aa_1938'], [], { baseAaMul: 1.09 }, '重要拠点の対空砲台・高射砲陣地を強化'],
      ['jp_arm_eng_mechanized', '特設設営隊編成・飛行場設営機械化', 1941, 210, 2, 7, ['jp_arm_eng_corps_38'], [], { machineryMul: 1.13 }, '特設設営班・設営隊の編成と設営機械の導入（ブルドーザー中心の機械化設営の前線投入は1943年下半期）'],

      // Tier 3 (1943)
      ['jp_arm_chi_nu_1943', '対戦車火力強化体制（三式中戦車・一式機動47mm速射砲）', 1943, 230, 3, 0, ['jp_arm_heavy_armor'], [], { groundAttackMul: 1.15, groundDefenseMul: 1.08 }, '連合軍M4戦車に対抗しうる75mm戦車砲搭載中戦車・対戦車火砲'],
      ['jp_maruyu_transport', '三式潜航輸送艇（まるゆ）陸軍独自建造', 1943, 210, 3, 3, ['jp_arm_amphib_special'], [], { unlockUnits: ['maruyu_ss'] }, '制海権喪失下の孤島へ隠密潜航輸送（モグラ輸送）を実施'],
      ['jp_arm_fortress_1943', '島嶼洞窟要塞・水際重砲陣地化技術', 1943, 240, 3, 5, ['jp_arm_aa_1940'], [], { baseAaMul: 1.13, groundDefenseMul: 1.13 }, '艦砲射撃に耐える地下掩体壕と水際防御網を構築'],

      // Tier 4 (1944〜1945)
      ['jp_arm_chi_ri_1945', '機甲師団決戦体制（四式・五式中戦車・自走砲団）', 1945, 270, 4, 1, ['jp_arm_chi_nu_1943'], [], { groundAttackMul: 1.21, groundDefenseMul: 1.16 }, '長砲身75mm砲搭載の重中戦車と機甲師団編成'],
      ['jp_arm_aa_15cm_45', '五式15cm高射砲・電波標定機連動防空網', 1945, 260, 4, 5, ['jp_arm_fortress_1943'], [], { baseAaMul: 1.17, groundDefenseMul: 1.17 }, 'B-29の高高度戦略爆撃を迎撃する大口径高射砲網'],

      // Tier 5 (1946〜1947)
      ['jp_arm_rocket_artillery', '陸軍噴進砲兵団・本土決戦要塞砲網', 1946, 290, 5, 3, ['jp_arm_aa_15cm_45', 'jp_arm_chi_ri_1945'], [], { baseAaMul: 1.21, groundDefenseMul: 1.23, amphibPrepEffMul: 1.16 }, '多連装ロケット砲と地下要塞による鉄壁の島嶼・本土防衛網']
    ],

    air: [
      // Tier 0 (1936)
      ['jp_air_1936', '全金属単葉機実用化（九六艦戦・九六陸攻）', 1936, 150, 0, 3, [], [], { unlockAir: ['a5m_96', 'g3m_96'] }, '複葉機時代を終わらせる単葉艦上戦闘機と渡洋爆撃陸攻の制式採用'],

      // Tier 1 (1937〜1939)
      ['jp_air_kate_mavis', '九七式大型飛行艇・艦上攻撃機基盤', 1937, 195, 1, 2, ['jp_air_1936'], [], { unlockAir: ['mavis_97'] }, '超長距離洋上哨戒飛行艇を実用化し、低翼単葉艦上攻撃機の開発基盤を整える（九七艦攻自体は兵器開発で解禁）'],
      ['jp_air_seaplane_1939', '水上観測機・三座水偵基盤（零式水観・零式水偵）', 1939, 185, 1, 6, ['jp_air_1936'], [], { unlockAir: ['jake_0', 'f1m2_pete', 'rufe_2'] }, '艦隊索敵と前線水上機基地防空を担う高性能水上機群'],

      // Tier 2 (1939〜1941)

      // Tier 3 (1942〜1943)
      ['jp_air_range_agile', '軽量高機動・超長距離翼内タンク路線', 1942, 240, 3, 1, ['jp_wpn_zero_21'], ['jp_air_armor_heavy'], { airRangeMul: 1.08, airEvasionMul: 1.06 }, '排他分岐（><）：格闘戦性能と航続距離を極限まで追求する伝統的航空設計（航続+8%・回避+6%）'],
      ['jp_air_armor_heavy', '防弾鋼板・自動防漏タンク標準装備路線', 1942, 240, 3, 3, ['jp_wpn_zero_21'], ['jp_air_range_agile'], { airSurvivabilityMul: 1.11, bombHitMul: 1.04 }, '排他分岐（><）：被弾生残性と急降下耐性を重視する重防御航空設計（生残+11%・爆撃命中+4%）'],
      ['jp_air_emily', '二式大型飛行艇実用化', 1942, 225, 3, 6, ['jp_air_seaplane_1939'], [], { unlockAir: ['emily_2'] }, '重武装・防弾タンクを備えた世界最高峰の超長距離偵察飛行艇'],
      ['jp_air_seiran_tech', '特殊攻撃機「晴嵐」開発', 1943, 250, 3, 7, ['jp_air_emily'], [], { unlockAir: ['seiran_m6a'] }, '潜水艦格納筒収容・800kg爆弾/魚雷搭載の奇襲水上攻撃機'],
      ['jp_air_carrier_recon', '艦上偵察機運用・索敵線増強', 1943, 230, 3, 5, ['jp_wpn_zero_21'], [], { recon: { detectionMul: 1.04, shadowTurnsBonus: 1 } }, 'ミッドウェーの戦訓を踏まえ二式艦上偵察機・彩雲系の艦隊索敵運用を体系化（発見率+4%・触接持続+1時間）'],

      // Tier 4 (1944)

      // Tier 5 (1945〜1946)
      ['jp_air_kikka_shusui', '噴進・ロケット航空機（橘花・秋水）', 1945, 310, 5, 1, ['jp_wpn_a7m'], [], { unlockAir: ['kikka_jet', 'j8m_shusui'], airEvasionMul: 1.09 }, 'ジェット攻撃機「橘花」とロケット局地戦闘機「秋水」の実戦投入'],
      ['jp_air_renzan', '四発重爆撃機「連山」・超長距離戦略航空隊', 1946, 320, 5, 4, ['jp_wpn_p1y'], [], { unlockAir: ['g8n_renzan'], airRangeMul: 1.11 }, '防弾重武装を備えた日本初の本格四発大型陸上攻撃機']
    ],

    science: [
      // Tier 0 (1935)
      ['jp_ind_basic_1', '基礎工業力強化 I（製鉄拡充・工作機械国産化）', 1935, 145, 0, 0, [], [], { buildSpeedMul: 1.03, machineryMul: 1.04 }, '日本製鉄合同と工作機械国産化により造船・重工業の生産基盤を強化（建艦+3%・重機+4%）'],
      ['jp_ind_civil_1', '民需工業力強化 I（軽工業輸出・国内資源開発）', 1935, 145, 0, 2, [], [], { industryProdMul: 1.04 }, '紡績・化学工業の振興と国内鉱山開発により全拠点の15種類の物資供給を底上げ（生産+4%）'],
      ['jp_sci_base_eng', '基礎工学・航空研究所拡充', 1935, 150, 0, 5, [], [], { researchSlotsBonus: 1 }, '官民研究機関の統合により同時並行研究能力を強化（研究枠+1）'],

      // Tier 1 (1936〜1938)
      ['jp_ind_basic_2', '基礎工業力強化 II（生産力拡充五ヶ年計画・造船台増設）', 1938, 190, 1, 0, ['jp_ind_basic_1'], [], { buildSpeedMul: 1.07, machineryMul: 1.08 }, '大型艦船建造ドックと重機工作設備の増設により建艦・設営効率を強化（建艦+7%・重機+8%）'],
      ['jp_ind_civil_2', '民需工業力強化 II（戦時物資備蓄・化学工業拡充）', 1938, 190, 1, 2, ['jp_ind_civil_1'], [], { industryProdMul: 1.08 }, '燃料精製・肥料・セメント生産網の拡充により全拠点の補給生産力を強化（生産+8%）'],
      ['jp_25mm_aa_net', '九六式25mm機銃量産・光学測距儀改良', 1936, 165, 1, 4, ['jp_sci_base_eng'], [], { shipAaMul: 1.04, baseAaMul: 1.04 }, '艦艇・基地の対空火器管制と連装・三連装機銃量産'],
      ['jp_sci_crypto_1', '暗号通信網・無線方位測定局整備', 1937, 180, 1, 6, ['jp_sci_base_eng'], [], { sigintBonus: 0.06 }, '短波無線傍受と交差方位測定による敵艦隊探知精度を向上'],

      // Tier 2 (1941)
      ['jp_ind_basic_3', '基礎工業力強化 III（重工業重点配分・ブロック建造導入）', 1941, 235, 2, 0, ['jp_ind_basic_2'], [], { buildSpeedMul: 1.11, machineryMul: 1.12 }, '造船工程の標準化と鉄鋼・工作機械の重点投入により建艦速度を大幅向上（建艦+11%）'],
      ['jp_ind_civil_3_preserve', '民需工業力強化 III（持久経済・人造石油プラント）', 1941, 240, 2, 1, ['jp_ind_civil_2'], ['jp_ind_civil_3_mobilize'], { industryProdMul: 1.14 }, '排他分岐（><）：民需・資源産業の生産余力を維持し長期戦の物資供給を最大化（生産+14%）'],
      ['jp_ind_civil_3_mobilize', '民需工業力転換 III（企業整備・戦時総動員研究）', 1941, 240, 2, 3, ['jp_ind_civil_2'], ['jp_ind_civil_3_preserve'], { industryProdMul: 1.10, researchSlotsBonus: 1, buildSpeedMul: 1.09 }, '排他分岐（><）：民需工場を軍需・研究機関へ全面転換し同時研究枠と建艦を加速（研究枠+1・生産+10%）'],
      ['jp_sci_vhf_magnetron', '超短波・分割陽極磁電管（マグネトロン）研究', 1941, 200, 2, 4, ['jp_sci_base_eng'], [], { airRadarBonusNm: 10 }, '艦載・陸上レーダー実用化に向けたマイクロ波発振管の基礎確立'],
      ['jp_sci_crypto_2', '九七式印字機運用・通信保安強化', 1941, 220, 2, 6, ['jp_sci_crypto_1'], [], { sigintBonus: 0.09, antiSigintBonus: 0.08 }, '味方通信の解読防止と敵任務部隊の呼出符号解析を強化'],

      // Tier 3 (1942〜1944)
      ['jp_radar_mark21', '二一号対空電探・二二号水上電探実用化', 1942, 255, 3, 4, ['jp_sci_vhf_magnetron'], [], { shipAaMul: 1.08, shipAswMul: 1.04, surfaceRadarBonusNm: 14, airRadarBonusNm: 35 }, '艦載レーダーの戦列配備（全戦闘艦へ電探測距能力を付与）'],
      ['jp_sci_igo_guided', 'イ号無線誘導爆弾（一型甲・乙）開発（if実戦投入）', 1944, 275, 3, 6, ['jp_sci_vhf_magnetron'], [], { guidedMunitionMul: 1.11 }, '母機から無線誘導される対艦誘導爆弾により大型艦命中率を向上'],
      ['jp_sci_airborne_radar', '航空機用電探・夜間索敵', 1944, 285, 3, 5, ['jp_radar_mark21'], [], { recon: { nightRecon: true, detectionMul: 1.05, airDefenseDetectBonusNm: 25 } }, '三式空六号電探等の航空機搭載により夜間・悪天候索敵と防空探知を可能化（夜間索敵可・発見率+5%・防空探知+25nm）'],
      ['jp_sci_recon_info_center', '情報集約・電探哨戒網', 1944, 290, 3, 7, ['jp_radar_mark21', 'jp_sci_crypto_2'], [], { recon: { contactDetailBonus: 1, lastContactTurns: 8, scrambleMul: 1.08 } }, '電探・見張り・通信傍受の情報を司令部で集約し接触精度と迎撃指揮を向上（接触精度+1・残像8ターン・迎撃+8%）'],

      // Tier 4 (1944〜1945)
      ['jp_ind_basic_4', '基礎工業力維持 IV（地下軍需工場網・疎開造船体制）', 1944, 275, 4, 0, ['jp_ind_basic_3'], [], { buildSpeedMul: 1.14, machineryMul: 1.17 }, '空襲下でも建艦・滑走路復旧・軍需生産を維持する地下疎開工業網（建艦+14%・重機+17%）'],
      ['jp_ind_civil_4', '民需工業力維持 IV（疎開・代替資源による生産維持）', 1944, 275, 4, 2, ['jp_ind_civil_2'], [], { industryProdMul: 1.18 }, '国内全土の資源回収と代替燃料・食糧増産体制による総力戦生産網（生産+18%）'],
      ['jp_12cm_rocket_aa', '12cm噴進砲・三式焼霰弾対空網', 1944, 265, 4, 4, ['jp_radar_mark21'], [], { shipAaMul: 1.14, baseAaMul: 1.12, }, '艦隊防空火力および対地ロケット弾幕の濃密化'],
      ['jp_sci_centimeter_radar', 'センチ波精密射撃電探・電探連動高射砲（if）', 1945, 300, 4, 5, ['jp_radar_mark21'], [], { shipAaMul: 1.20, baseAaMul: 1.17, surfaceRadarBonusNm: 20, airRadarBonusNm: 50 }, 'センチ波電探による夜間・悪天候精密射撃管制'],

      // Tier 5 (1947)
      ['jp_sci_nigo_atomic', 'ニ号研究・F研究（ウラン濃縮・原子爆弾開発）', 1947, 360, 5, 4, ['jp_sci_igo_guided', 'jp_ind_basic_4'], [], { nukeUnlocked: true }, '熱拡散法によるウラン濃縮を完了し、決戦兵器「原子爆弾」を研究（現在は封印中：生産・配備・実戦使用不可）']
    ]
  };

  const US_TECH_ROWS = {
    naval: [
      ['us_vinson_trammell', 'ヴィンソン＝トランメル法・条約型艦艇整備', 1934, 140, 0, 2, [], [], { buildSpeedMul: 1.04 }, '軍縮条約上限までの艦艇更新と造船所設備近代化を開始'],
      ['us_nc_bb_design', 'ノースカロライナ級新戦艦設計（条約エスカレーター条項）', 1937, 195, 1, 1, ['us_vinson_trammell'], [], { buildSpeedMul: 1.06 }, '16インチ三連装砲9門と27ノット速力を備えた新世代高速戦艦の建造体制確立'],
      ['us_5in38_fcs', '5インチ38口径両用砲＆Mk37射撃盤', 1938, 200, 1, 3, ['us_vinson_trammell'], [], { shipAaMul: 1.08, baseAaMul: 1.05, amphibPrepEffMul: 1.06 }, '高精度対空・対地射撃指揮装置の配備（レーダー連動は1941年以降）'],
      ['us_mk13_early_dev', 'Mk13航空魚雷・大型潜水艦（ガトー級）設計', 1939, 190, 1, 6, ['us_vinson_trammell'], [], { unlockUnits: ['gato_ss'] }, '長距離航洋型潜水艦と航空魚雷の標準配備'],
      ['us_two_ocean_act', '両洋艦隊法（Two-Ocean Navy Act）成立', 1940, 230, 2, 2, ['us_nc_bb_design', 'us_5in38_fcs'], [], { unlockHulls: ['essex_cv', 'fletcher_dd'], buildSpeedMul: 1.11, researchSlotsBonus: 1 }, 'エセックス級空母・フレッチャー級駆逐艦の空前の大規模同時建造を開始（研究枠+1）'],
      ['us_iowa_bb_plan', 'アイオワ級超高速戦艦（33ノット）計画', 1940, 240, 2, 0, ['us_nc_bb_design'], [], { unlockHulls: ['iowa_bb'] }, '長砲身50口径16インチ砲と高速空母機動部隊に随伴可能な33ノット速力を実現'],
      ['us_damage_control', 'ダメージコントロール（応急工作）体系化', 1942, 210, 2, 4, ['us_5in38_fcs'], [], {}, '不燃化・注排水システム・消火班訓練の標準化（護衛駆逐艦開発の前提。生残性は損傷統制戦訓で表す）'],
      ['us_mk13_improved', 'Mk13航空魚雷 安定尾翼・長帽改良', 1942, 210, 2, 6, ['us_mk13_early_dev'], [], { torpedoKey: 'mk13_improved' }, '高速・高高度投下時の不発と深度暴走を解消'],
      ['us_hedgehog_asw', 'ヘッジホッグ前方投射対潜弾＆護衛駆逐艦(DE)', 1943, 240, 3, 1, ['us_damage_control'], [], { unlockHulls: ['buckley_de'], shipAswMul: 1.19 }, '船団護衛用DEと前方投射対潜弾による対潜掃討能力の確立'],
      ['us_midway_cv_plan', 'ミッドウェイ級大型装甲空母計画', 1943, 280, 3, 3, ['us_two_ocean_act'], [], { unlockHulls: ['midway_cv'] }, '100機以上の艦載機と重装甲飛行甲板を持つ超大型空母を建造'],
      ['us_mk14_torp_fix', 'Mk14潜水艦魚雷 磁気信管・深度改良', 1943, 220, 3, 5, ['us_mk13_early_dev'], [], { subTorpFix: true }, '潜水艦用Mk14魚雷の早期爆発・深度過深不具合を解消'],
      ['us_mk13_late', 'Mk13航空魚雷 後期完成型', 1944, 250, 3, 7, ['us_mk13_improved'], [], { torpedoKey: 'mk13_late' }, '信頼性と雷速を極限まで高めた後期型'],
      ['us_balao_fleet_sub', 'バラオ級高張力鋼潜水艦＆Mk18電動魚雷', 1943, 245, 4, 5, ['us_mk14_torp_fix'], [], { unlockUnits: ['balao_ss'] }, '試験潜航深度120m超の深深度潜航能力と無航跡電動魚雷を実用化'],
      ['us_des_moines_ca', 'デモイン級自動装填8インチ重巡洋艦', 1945, 290, 4, 2, ['us_two_ocean_act'], [], { unlockHulls: ['desmoines_ca'] }, '毎分10発の高速自動装填20.3cm砲と全自動対空火器を搭載'],
      ['us_nuclear_sub_plan', '原子力推進機関研究（if・ノーチラス計画の前段階）', 1947, 340, 5, 4, ['us_balao_fleet_sub', 'us_midway_cv_plan'], [], {}, '史実のノーチラス起工は1952年。本作では推進機関の研究段階までで、原子力潜水艦の建造・配備は行わない']
    ],

    army: [
      ['us_amphib_doctrine_dev', '海兵隊水陸両用戦研究（ヒギンズボート・LVT）', 1936, 150, 0, 3, [], [], { amphibPrepEffMul: 1.05 }, '上陸用舟艇（LCVP）と水陸両用装軌車（LVT）の基礎開発'],
      ['us_m1_garand_inf', 'M1ガーランド半自動小銃・海兵隊編成拡充', 1939, 175, 1, 1, ['us_amphib_doctrine_dev'], [], { groundAttackMul: 1.06 }, '全兵士への半自動小銃標準配備による歩兵火力の圧倒的優位'],
      ['us_seabees_heavy', '海軍建設大隊（シービーズ）重機工兵', 1941, 180, 1, 4, ['us_amphib_doctrine_dev'], [], { machineryMul: 1.19, amphibPrepEffMul: 1.09 }, 'ブルドーザー・グレーダーによる滑走路急速設営・復旧'],
      ['us_m4_sherman_tank', '機甲師団量産体制（M4シャーマン・M7自走榴弾砲）', 1942, 220, 2, 1, ['us_m1_garand_inf'], [], { groundAttackMul: 1.12 }, '高い機械的信頼性と大量生産性を誇る機甲・自走砲戦力'],
      ['us_bofors_oerlikon', 'ボフォース40mm＆エリコン20mm大量配備', 1942, 220, 2, 5, ['us_seabees_heavy'], [], { shipAaMul: 1.16, baseAaMul: 1.13 }, '艦隊・基地の近接防空火網の飛躍的強化'],
      ['us_lvta_lst_mass', '水陸両用戦車(LVT-A)・強襲揚陸艦(LST)量産', 1943, 240, 3, 2, ['us_m4_sherman_tank', 'us_seabees_heavy'], [], { amphibPrepEffMul: 1.16, groundAttackMul: 1.15 }, '戦車・重砲を直接海岸へ揚陸する大規模強襲上陸能力'],
      ['us_m26_pershing', '重戦車・無反動砲部隊編成（M26パーシング）', 1945, 280, 4, 1, ['us_lvta_lst_mass'], [], { groundAttackMul: 1.21, groundDefenseMul: 1.15 }, '90mm高初速砲搭載の重戦車と歩兵携行無反動砲の投入'],
      ['us_airborne_corps_46', '戦略空挺軍団・全天候機動工兵部隊', 1946, 300, 5, 3, ['us_lvta_lst_mass'], [], { amphibPrepEffMul: 1.23, machineryMul: 1.28 }, '空挺降下と重機空輸を組み合わせた高速拠点奪取能力']
    ],

    air: [
      ['us_air_monoplane_37', '単葉艦載機世代（F2A・TBD）', 1937, 165, 0, 3, [], [], { unlockAir: ['f2a_buffalo', 'tbd_devastator'] }, '全金属単葉艦上機の実用化（SBD・PBYは兵器開発で解禁）'],
      ['us_air_grumman_iron', '防弾設計・自動防漏タンク基盤（OS2U）', 1940, 215, 1, 2, ['us_air_monoplane_37'], [], { unlockAir: ['os2u_3'], airSurvivabilityMul: 1.08 }, '防弾鋼板・自動防漏タンクの設計基盤（F4F・TBF自体は兵器開発で解禁）'],
      ['us_air_patrol_recon', '哨戒偵察飛行隊拡充（VS・PBY哨戒線）', 1942, 215, 1, 7, ['us_air_grumman_iron'], [], { recon: { maxLinesBonus: 1, detectionMul: 1.04, shadowTurnsBonus: 1 } }, '偵察爆撃飛行隊とPBY哨戒飛行隊の索敵線を増強（索敵線上限+1・発見率+4%・触接持続+1時間）'],
      ['us_air_navy_priority', '海軍機動部隊・艦上機最優先路線（F6F・F4U・SB2C）', 1943, 250, 2, 1, ['us_air_grumman_iron'], ['us_air_usaaf_priority'], { airSurvivabilityMul: 1.12, bombHitMul: 1.06 }, '排他分岐（><）：2000馬力級新型艦載機（ヘルキャット・コルセア・ヘルダイバー）を最優先配備'],
      ['us_air_usaaf_priority', '陸軍航空軍・超重爆戦略爆撃路線（B-29・P-51）', 1943, 250, 2, 4, ['us_wpn_b17e'], ['us_air_navy_priority'], { airRangeMul: 1.11, bombHitMul: 1.07 }, '排他分岐（><）：超長距離重爆B-29と護衛戦闘機P-51による戦略爆撃・制空を最優先'],
      ['us_air_std_44', '全軍新型機標準化（未選択系統の補完配備）', 1944, 260, 3, 3, ['us_air_grumman_iron'], [], { airSurvivabilityMul: 1.09, bombHitMul: 1.03 }, '巨大工業力により陸海軍双方の新型主力機を戦列へ供給'],
      ['us_air_p80_jet', 'ジェット戦闘機P-80シューティングスター', 1945, 290, 4, 2, ['us_air_std_44'], [], { unlockAir: ['p80_shootingstar'], airEvasionMul: 1.10 }, '時速900km級の実用ジェット戦闘機部隊を編成'],
      ['us_air_fh1_phantom', '艦上ジェット戦闘機（FHファントム・F9Fパンサー）', 1947, 330, 5, 3, ['us_air_p80_jet'], [], { unlockAir: ['f9f_panther'], airEvasionMul: 1.13, airSurvivabilityMul: 1.15 }, '空母から発艦・着艦可能な全天候艦上ジェット戦闘機隊']
    ],

    science: [
      ['us_ind_basic_1', '基礎工業力強化 I（重工業設備・大規模造船ドック整備）', 1935, 145, 0, 0, [], [], { buildSpeedMul: 1.05, machineryMul: 1.06 }, '全米の製鉄・重機械設備の近代化により造船基盤を強化（建艦+5%・重機+6%）'],
      ['us_ind_civil_1', '民需工業力強化 I（大量生産ライン・石油化学基盤）', 1935, 145, 0, 2, [], [], { industryProdMul: 1.06 }, '自動車・化学・石油精製産業の生産力により全拠点の物資供給を底上げ（生産+6%）'],
      ['us_sci_base_eng', 'MIT・海軍研究所(NRL)産学連携拡張', 1935, 150, 0, 5, [], [], { researchSlotsBonus: 1 }, '大規模研究開発体制の確立（研究枠+1）'],
      ['us_ind_basic_2', '基礎工業力強化 II（海洋委員会商船拡充・造船網整備）', 1939, 195, 1, 0, ['us_ind_basic_1'], [], { buildSpeedMul: 1.09, machineryMul: 1.11 }, '大型船台の増設と溶接工法の標準化により建艦速度を強化（建艦+9%・重機+11%）'],
      ['us_ind_civil_2', '民需工業力強化 II（連合国向け生産基盤・石油化学網）', 1940, 195, 1, 2, ['us_ind_civil_1'], [], { industryProdMul: 1.11 }, '連合国への軍需供給網構築により全拠点の15種類の物資生産を拡大（生産+11%）'],
      ['us_sci_early_radar', 'CXAMパルス対空レーダー実用化', 1940, 185, 1, 4, ['us_sci_base_eng'], [], { airRadarBonusNm: 35 }, '主力空母・戦艦への早期警戒対空レーダー配備'],
      ['us_sci_qc_sonar', 'QCソナー・対潜聴音機整備', 1938, 170, 1, 3, ['us_sci_base_eng'], [], { shipAswMul: 1.06 }, '駆逐艦へのQCソナー装備と対潜聴音員の養成体系を整備（対潜+6%）'],
      ['us_sci_magic_crypto', '暗号解読機（マジック・パープル解読網）', 1940, 210, 1, 6, ['us_sci_base_eng'], [], { sigintBonus: 0.20, antiSigintBonus: 0.25 }, '日本軍暗号電文の解読と通信解析局による敵艦隊動静把握'],
      ['us_sci_liberty_prod', '基礎工業力強化 III（リバティ船ブロック工法大量生産）', 1941, 220, 2, 0, ['us_ind_basic_2'], [], { buildSpeedMul: 1.14, machineryMul: 1.16 }, '完全ブロック工法と流れ作業による圧倒的建艦スピード（建艦+14%・重機+16%）'],
      ['us_sci_war_mobilization', '民需工業力転換 III（戦時生産局WPB・軍事研究庁OSRD）', 1942, 245, 2, 2, ['us_ind_civil_2'], [], { industryProdMul: 1.18, researchSlotsBonus: 1 }, '全米自動車・民需工場の戦時転換と国家科学動員（生産+18%・研究枠+1）'],
      ['us_cxam_sg_radar', 'SGマイクロ波水上電探＆Mk4射撃レーダー', 1942, 245, 2, 4, ['us_sci_early_radar'], [], { shipAaMul: 1.11, shipAswMul: 1.06, surfaceRadarBonusNm: 20, airRadarBonusNm: 55 }, '夜間・悪天候下での精密水上測距と盲目射撃を実現'],
      ['us_sci_cic_system', 'CIC（戦闘情報センター）艦隊統合管制', 1942, 230, 2, 6, ['us_sci_early_radar'], [], { shipAaMul: 1.13, shipAswMul: 1.09, recon: { contactDetailBonus: 1, lastContactTurns: 8, detectionMul: 1.04 } }, '電探・聴音・味方機情報を艦内CICで一元化し防空・対潜指揮を高速化（接触精度+1・残像8ターン・発見率+4%）'],
      ['us_sci_fighter_direction', '戦闘機管制（FDO）・レーダー誘導迎撃', 1941, 205, 2, 5, ['us_sci_early_radar'], [], { recon: { airDefenseDetectBonusNm: 30, scrambleMul: 1.10 } }, 'FDOによるレーダー誘導迎撃の教義・教育体系を確立（防空探知+30nm・迎撃+10%）'],
      ['us_sci_airborne_radar', '航空機用電探・夜間哨戒', 1943, 240, 3, 5, ['us_cxam_sg_radar'], [], { recon: { nightRecon: true, detectionMul: 1.06, airDefenseDetectBonusNm: 35 } }, '哨戒機へのマイクロ波電探搭載により夜間・悪天候哨戒を実用化（夜間索敵可・発見率+6%・防空探知+35nm）'],
      ['us_vt_fuze', 'VT信管（近接信管）実用配備', 1943, 285, 3, 4, ['us_sci_base_eng'], [], { shipAaMulVt: 1.26, baseAaMul: 1.19 }, '12.7cm/38・54口径両用砲艦の対空砲弾が自動近接起爆し迎撃効率が劇的向上（12.7cm/25・7.6cm/50主体艦には効かない）'],
      ['us_sci_bat_guided', 'ASM-N-2バット自動レーダー誘導滑空爆弾', 1944, 275, 3, 6, ['us_cxam_sg_radar'], [], { guidedMunitionMul: 1.14, bombHitMul: 1.09 }, '世界初の自律型レーダー誘導対艦滑空爆弾を実戦投入'],
      ['us_ind_basic_4', '基礎工業力強化 IV（自動化生産ライン・超大型ドック網）', 1944, 275, 4, 0, ['us_sci_liberty_prod'], [], { buildSpeedMul: 1.18, machineryMul: 1.21 }, '戦時標準造船所の完全自動化により超大艦隊の連続建造を実現（建艦+18%）'],
      ['us_ind_civil_4', '民需工業力強化 IV（太平洋全域兵站・石油パイプライン網）', 1944, 275, 4, 2, ['us_sci_war_mobilization'], [], { industryProdMul: 1.24 }, '前線基地への無尽蔵の燃料・弾薬・糧食供給網を確立（生産+24%）'],
      ['us_sci_manhattan', 'マンハッタン計画（原子爆弾研究・封印中）', 1945, 340, 4, 5, ['us_sci_war_mobilization'], [], { nukeUnlocked: true }, 'ロスアラモス・テネシー・ハンフォード計画を完了し原子爆弾を研究（現在は封印中：生産・配備・実戦使用不可）'],
      ['us_sci_early_warn_net', '統合防空レーダー網・誘導ミサイル基礎研究', 1947, 330, 5, 4, ['us_vt_fuze', 'us_sci_bat_guided'], [], { shipAaMul: 1.33, baseAaMul: 1.25, surfaceRadarBonusNm: 26, airRadarBonusNm: 75 }, '艦対空・地対空誘導ミサイルと広域早期警戒ネットワーク']
    ]
  };

  // 兵器開発ツリー（陸海空独立）: 兵器ノードは各兵器カタログの build.dev から生成する。
  // build.dev = [seq, 設計開始年, 開発日数, tier, col, 前提キー, 上書き{key,name,desc,exclusive}?]
  //   seq は生成前（手書き表）の定義順で、AI自動研究の同点時順序を保存するための通し番号。
  //   ノードキー・名称・説明は原則カタログから導出し、例外のみ上書きに書く。
  // 手書きに残すもの: 兵器カタログに対応物がない基礎技術・魚雷・原子爆弾・排他分岐は
  //   上の JP/US_TECH_ROWS 側に置く（兵器タブへは isWeaponNode で振り分けられる）。
  //   if改修キットも改修型兵器の build.dev から生成し、効果に modKit を付ける。
  const WEAPON_CATALOG_SOURCES = [
    ['weapon_naval', 'unlockHulls', () => global.SolomonShips?.SHIP_CLASSES],
    ['weapon_army', 'unlockUnits', () => global.SolomonGround?.GROUND_WEAPON_TYPES],
    ['weapon_air', 'unlockAir', () => global.SolomonAircraft?.AIRCRAFT_TYPES]
  ];
  function generateWeaponRows(side) {
    const rows = { weapon_naval: [], weapon_army: [], weapon_air: [] };
    const seen = new Set();
    for (const [tab, unlockKey, getCatalog] of WEAPON_CATALOG_SOURCES) {
      for (const [itemKey, item] of Object.entries(getCatalog() || {})) {
        const dev = item?.build?.dev;
        if (!dev || item.owner !== side) continue;
        const [seq, minYear, requiredDays, tier, col, prereqKey, overrides = {}] = dev;
        const key = overrides.key || item.build.reqTech;
        if (!key || seen.has(key)) continue;
        seen.add(key);
        const effect = { [unlockKey]: [itemKey] };
        if (key.includes('_mod_')) effect.modKit = key;
        // 2026-12-16精査で追加した型式違い・派生型（seq>=146）は、基幹兵器と
        // 同じ研究負担にするとAI・プレイヤー双方で基幹開発を押しのけるため、
        // 派生開発として日数を圧縮する（生産工期・解禁年はカタログ側で別途制御）。
        const adjustedDays = seq >= 146
          ? Math.max(18, Math.min(90, Math.round(requiredDays * 0.20)))
          : (requiredDays > 450 ? Math.round(450 + (requiredDays - 450) * 0.5) : requiredDays);
        rows[tab].push({ seq, row: [
          key,
          overrides.name || `${item.name} 開発`,
          minYear, adjustedDays, tier, col,
          prereqKey ? [prereqKey] : [],
          overrides.exclusive || [],
          effect,
          overrides.desc || `${item.name}の設計・試作・量産体制を確立`
        ] });
      }
    }
    for (const tab of Object.keys(rows)) {
      rows[tab].sort((a, b) => a.seq - b.seq);
      rows[tab] = rows[tab].map((entry) => entry.row);
    }
    return rows;
  }
  Object.assign(JP_TECH_ROWS, generateWeaponRows('JP'));
  Object.assign(US_TECH_ROWS, generateWeaponRows('US'));

  // [key, name, minYear, costPts, branch, tier, col, prereq, mutuallyExclusive, extra, desc]
  // 戦訓ツリー拡充（2026-12-17）: 日本22→35件。序盤は1935年・10pt級を4件置き、
  // 効果は項目別max合成の階段式（既存最大を超えない）。列の意味は
  // col0砲雷・夜戦 / col1索敵 / col2航空 / col3艦隊運用・航空支援 / col4潜水・護衛 /
  // col5護衛・補給 / col6上陸 / col7陸戦・通信。記録 docs/doctrine-tree-expansion-2026-12-17.md。
  const JP_DOCTRINE_ROWS = [
    ['jp_doc_night_torp', '夜間水雷強襲・梯形陣突撃戦術', 1935, 30, 'naval_doc', 0, 0, [], [], { formationKey: 'echelon', bonus: { torpMul: 1.06, nightHitMul: 1.06 }, amphibPrep: { nightLandingBonus: 1.13 } }, '夜間梯形陣での魚雷一斉射撃と夜襲練度を強化'],
    ['jp_doc_floatplane_search', '水上偵察機艦隊索敵', 1935, 25, 'recon_doc', 0, 1, [], [], { recon: { detectionMul: 1.03 } }, '巡洋艦・戦艦の水上偵察機を艦隊索敵の主軸とする運用を体系化（発見率+3%。水偵艦隊の索敵線+1は基礎運用）'],
    ['jp_doc_long_range_gunnery_35', '連合艦隊遠距離砲撃訓練', 1935, 10, 'naval_doc', 0, 3, [], [], { formationKey: 'line_ahead', bonus: { gunMul: 1.03 } }, '方位盤射撃と測距訓練により単縦陣の遠距離砲撃を底上げする序盤戦訓（砲撃+3%）'],
    ['jp_doc_minesweeping_35', '防備隊掃海・航路啓開訓練', 1935, 10, 'amphib_doc', 0, 5, [], [], { amphibPrep: { mineClearProb: 0.08 } }, '鎮守府防備隊・掃海隊の訓練を上陸作戦へ転用し、随伴艦の機雷掃海を可能にする序盤戦訓（掃海率8%）'],
    ['jp_doc_night_infiltration', '夜襲浸透戦術・夜間強襲揚陸訓練', 1935, 25, 'amphib_doc', 0, 6, [], [], { amphibPrep: { nightLandingBonus: 1.16, efficiencyMul: 1.02 } }, '月明・闇夜を利用した奇襲上陸と陸軍歩兵の夜襲白兵戦練度を向上'],
    ['jp_doc_landing_craft_35', '神州丸・大発舟艇泛水訓練', 1935, 10, 'amphib_doc', 0, 7, [], [], { amphibPrep: { efficiencyMul: 0.95 } }, '陸軍特殊船「神州丸」と大発動艇による舟艇泛水・揚陸手順を標準化する序盤戦訓（上陸準備効率0.95）'],
    ['jp_doc_asw_listening_35', '水測員養成・防備隊対潜訓練', 1935, 10, 'naval_doc', 1, 5, [], [], { formationKey: 'double_column', bonus: { aswMul: 1.03 } }, '聴音機・探信儀の操作員養成と防備隊の対潜訓練を整備する序盤戦訓（複縦陣の対潜+3%。船団護衛の体系化はまだ先）'],
    ['jp_doc_carrier_div_36', '航空戦隊協同発艦・攻撃隊編制演習', 1936, 30, 'air_doc', 0, 2, [], [], { formationKey: 'double_column', bonus: { capMul: 1.03, evasionMul: 1.03 } }, '複数空母による攻撃隊編制・発着艦管制の基礎戦訓'],
    ['jp_doc_sub_screen', '潜水艦散開線哨戒・漸減邀撃', 1936, 30, 'naval_doc', 0, 4, [], [], { formationKey: 'dispersed', bonus: { evasionMul: 1.03 } }, '単艦広域散開による敵主力艦隊の早期捕捉と一撃離脱雷撃'],
    ['jp_doc_damage_control_36', '荒天・損傷時隊形維持訓練', 1936, 20, 'naval_doc', 1, 3, ['jp_doc_long_range_gunnery_35'], [], { formationKey: 'line_ahead', bonus: { evasionMul: 1.03 } }, '友鶴・第四艦隊事件の教訓から、損傷・荒天時の注排水・応急修理と隊形維持を訓練（単縦陣の回避+3%。訓練体系化はやや前倒しの軽いif）'],
    ['jp_doc_comms_reporting_37', '通信統制・方位測定報告網', 1937, 20, 'recon_doc', 1, 7, [], [], { recon: { lastContactTurns: 6 } }, '無線方位測定と報告手順の統制により接触情報の残像を長く保持（残像6ターン）'],
    ['jp_doc_big_gun_decisive', '艦隊決戦・大艦巨砲集中砲撃戦訓', 1938, 45, 'naval_doc', 1, 0, ['jp_doc_night_torp'], ['jp_doc_carrier_mass'], { formationKey: 'line_ahead', bonus: { gunMul: 1.08, nightHitMul: 1.05 } }, '排他分岐（><）：戦艦主砲による昼夜艦隊決戦の砲撃命中・威力を強化（史実では航空路線と両建てだったが本作では路線選択）'],
    ['jp_doc_two_stage_search', '二段索敵研究・索敵線配分', 1938, 40, 'recon_doc', 1, 1, ['jp_doc_floatplane_search'], [], { recon: { twoStageSearch: true } }, '総機数を配分し、第一波は遠距離、第二波（約1/3・2時間遅れ）は近距離を索敵して見逃しを減らす（戦前の索敵研究の体系化）'],
    ['jp_doc_china_landing', '大陸渡洋爆撃・敵前強襲上陸戦訓', 1938, 40, 'amphib_doc', 1, 6, ['jp_doc_night_infiltration'], [], { amphibPrep: { efficiencyMul: 1.04, suppressHours: 4 } }, '日中戦争の実戦経験に基づく上陸船団護衛と対地爆撃協同'],
    ['jp_doc_flying_boat_patrol_38', '大型飛行艇哨戒線', 1938, 35, 'recon_doc', 2, 3, ['jp_doc_floatplane_search'], [], { recon: { maxLinesBonus: 1 } }, '横浜航空隊の大型飛行艇による外洋哨戒線を艦隊索敵へ組み込む（索敵線上限+1）'],
    ['jp_doc_army_artillery_38', '歩砲協同・河川艦砲観測戦訓', 1938, 30, 'amphib_doc', 2, 7, ['jp_doc_china_landing'], [], { effect: { groundAttackMul: 1.04 } }, '大陸戦線の歩砲協同と揚子江遡航作戦の艦砲観測を陸戦へ転用（地上攻勢+4%）'],
    ['jp_doc_carrier_mass', '航空艦隊集中運用・攻撃隊同時発進戦法', 1939, 45, 'air_doc', 1, 2, ['jp_doc_carrier_div_36'], ['jp_doc_big_gun_decisive'], { formationKey: 'double_column', bonus: { capMul: 1.05, evasionMul: 1.04 } }, '排他分岐（><）：複数空母の攻撃隊同時発進と機動部隊運用を体系化（第一航空艦隊編成1941年の前倒しif。史実では大艦巨砲と両建て）'],
    ['jp_doc_sub_recon_39', '航空機搭載潜水艦・隠密泊地偵察戦訓', 1939, 40, 'naval_doc', 1, 4, ['jp_doc_sub_screen'], [], { formationKey: 'dispersed', bonus: { evasionMul: 1.04 } }, '巡潜型潜水艦による敵根拠地偵察と哨戒線構築戦訓（散開陣回避+4%）'],
    ['jp_doc_torpedo_cruiser_41', '水雷戦隊・遠距離酸素魚雷斉射戦訓', 1941, 55, 'naval_doc', 2, 0, ['jp_doc_night_torp'], [], { formationKey: 'echelon', bonus: { torpMul: 1.09, nightHitMul: 1.08 } }, '軽巡・駆逐艦の九三式酸素魚雷による20km級遠距離一斉雷撃戦法（重雷装艦はその一例）'],
    ['jp_doc_underway_replenishment_41', '洋上給油・補給隊随伴訓練', 1941, 40, 'naval_doc', 3, 5, ['jp_doc_carrier_div_36'], [], { formationKey: 'dispersed', bonus: { evasionMul: 1.05 } }, '給油艦の随伴と洋上給油手順を訓練し、補給隊を含む艦隊の散開航行練度を向上（散開陣の回避+5%）'],
    ['jp_doc_shadow_contact', '触接交代・強硬偵察', 1942, 55, 'recon_doc', 2, 1, ['jp_doc_two_stage_search'], [], { recon: { shadowTurnsBonus: 2, shadowEscapeMul: 0.90, maxLinesBonus: 1 } }, '触接機の交代と低空強硬偵察により追尾監視を持続（触接+2時間・被撃墜-10%・索敵線上限+1）'],
    ['jp_doc_ring_aa', '輪型陣対空防御・直掩管制改善', 1942, 65, 'air_doc', 2, 2, ['jp_doc_carrier_div_36'], [], { formationKey: 'ring', bonus: { aaMul: 1.08, capMul: 1.07 } }, '空母戦の戦訓から輪型陣防空・直掩機誘導を改善（史実の本格採用は1944年でやや前倒し）'],
    ['jp_doc_sub_attrition', '艦隊決戦漸減・大型艦狙撃ドクトリン', 1942, 55, 'naval_doc', 2, 4, ['jp_doc_sub_recon_39'], ['jp_doc_wolfpack'], { formationKey: 'dispersed', bonus: { evasionMul: 1.06, torpMul: 1.08 } }, '排他分岐（><）：空母・戦艦など主力艦への単艦隠密雷撃精度を重視（散開陣回避+6%・魚雷+8%）'],
    ['jp_doc_wolfpack', '通商破壊・潜水艦群狼戦術（if路線）', 1942, 60, 'naval_doc', 2, 5, ['jp_doc_sub_recon_39'], ['jp_doc_sub_attrition'], { maxSubmarines: 3 }, '排他分岐（><）：最大3隻までの潜水隊編成と船団包囲雷撃を解禁'],
    ['jp_doc_amphib_support', '逆上陸支援射撃・戦艦対地砲撃戦訓', 1942, 55, 'amphib_doc', 2, 6, ['jp_doc_china_landing'], [], { amphibPrep: { allowedRoles: ['DD', 'CL', 'CA', 'BB'], efficiencyMul: 1.05 } }, '飛行場・水際陣地砲撃の戦訓により、戦艦を含む支援砲撃と水際制圧を体系化（戦艦の事前準備砲撃は史実例が少なくややif）'],
    ['jp_doc_escort_force_42', '第一・第二海上護衛隊 船団護衛戦訓', 1942, 45, 'naval_doc', 3, 4, ['jp_doc_asw_listening_35'], [], { formationKey: 'double_column', bonus: { aswMul: 1.06 } }, '海上護衛隊の編成により船団護衛の手順と対潜警戒を標準化（複縦陣の対潜+6%。兵力は老朽艦中心で不足気味）'],
    ['jp_doc_night_air_torp_43', '夜間雷撃・吊光弾協同戦訓', 1943, 60, 'air_doc', 3, 0, ['jp_doc_ring_aa'], [], { formationKey: 'ring', bonus: { nightHitMul: 1.07, capMul: 1.08 } }, '吊光弾で敵艦を浮かび上がらせ低空雷撃する夜間航空攻撃を体系化（輪型陣の夜戦命中+7%・直掩+8%）'],
    ['jp_doc_air_defense_warning', '防空見張り・電探警戒', 1943, 65, 'recon_doc', 3, 1, ['jp_doc_shadow_contact'], [], { recon: { airDefenseDetectBonusNm: 15, scrambleMul: 1.08 } }, '見張り・電探・通信の警戒網整備で空襲探知と迎撃発進を高速化（防空探知+15nm・迎撃+8%）'],
    ['jp_doc_asw_convoy', '海上護衛総司令部・対潜掃討戦訓', 1943, 75, 'naval_doc', 3, 2, ['jp_doc_escort_force_42'], [], { formationKey: 'dispersed', bonus: { aswMul: 1.10, evasionMul: 1.05 }, unlockHulls: ['ao_tl2', 'tp_2a_standard', 'tp_aa_escort_ship'] }, '海上護衛総司令部の創設により船団散開・対潜制圧ドクトリンを確立し、戦時急造TL2型油槽船・2A型輸送船および防空基幹船型重武装輸送船（史実の陸軍防空基幹船を下敷きにした抽象化）の建造を解禁'],
    ['jp_doc_air_asw_patrol_43', '九〇一空 対潜哨戒・船団上空護衛', 1943, 55, 'air_doc', 3, 3, ['jp_doc_escort_force_42'], [], { formationKey: 'double_column', bonus: { aswMul: 1.09 } }, '護衛専門航空隊による対潜哨戒と船団上空護衛を体系化（複縦陣の対潜+9%）'],
    ['jp_doc_island_fortress', '島嶼縦深陣地・洞窟防衛戦訓', 1944, 65, 'amphib_doc', 3, 6, ['jp_doc_amphib_support'], [], { effect: { groundDefenseMul: 1.08 }, amphibPrep: { efficiencyMul: 1.07, suppressHours: 5 } }, '水際撃滅から縦深・洞窟陣地への転換と統合火力支援を確立（地上防御+8%・逆上陸支援効率1.07）'],
    ['jp_doc_joint_air_sea_45', '基地・機動部隊連動「あ」号作戦アウトレンジ戦訓', 1944, 85, 'air_doc', 4, 3, ['jp_doc_carrier_div_36'], [], { formationKey: 'ring', bonus: { aaMul: 1.11, capMul: 1.10 } }, '前線基地航空隊と空母艦載機の波状攻撃連携ドクトリン（1944年マリアナ沖の構想）'],
    ['jp_doc_influence_minesweep_44', '感応機雷掃海・航路啓開戦訓', 1944, 60, 'amphib_doc', 4, 6, ['jp_doc_minesweeping_35', 'jp_doc_amphib_support'], [], { amphibPrep: { mineClearProb: 0.18, efficiencyMul: 1.06 } }, '感応機雷への掃海手順と航路啓開を整備し、上陸・補給航路の安全を確保（掃海率18%・上陸準備効率1.06。組織化はやや前倒しの軽いif）'],
    ['jp_doc_radar_night_1945', '電探連動夜間砲雷撃戦・全天候機動戦訓', 1945, 85, 'naval_doc', 4, 1, ['jp_doc_torpedo_cruiser_41', 'jp_doc_asw_convoy'], [], { formationKey: 'echelon', bonus: { nightHitMul: 1.12, gunMul: 1.09, torpMul: 1.11 }, radarFirstStrikeProb: 0.20 }, '電探測距と伝統の夜間水雷戦術を融合させた新世代夜戦ドクトリン（体系化は史実より進んだif寄り）'],
    ['jp_doc_decisive_homeland', '立体防空・海空特攻統合邀撃ドクトリン（if路線）', 1946, 95, 'air_doc', 5, 3, ['jp_doc_radar_night_1945', 'jp_doc_island_fortress'], [], { formationKey: 'ring', bonus: { aaMul: 1.15, capMul: 1.12, aswMul: 1.12 } }, '基地航空隊・要塞防空網・潜水艦隊を一体化した最終防衛戦訓（史実にはない継続if路線）']
  ];

  // 米国18→32件。序盤は1935年・10pt級を4件（戦術令・損傷統制・上陸教範・哨戒飛行隊）。
  // 列の意味は col0砲撃・夜戦 / col1索敵 / col2航空 / col3指揮・通信・補給 /
  // col4損傷統制・潜水艦 / col5護衛・対潜 / col6上陸 / col7哨戒・触接。
  const US_DOCTRINE_ROWS = [
    ['us_doc_battleline_gun', '大艦戦列砲撃・オレンジ計画渡洋進攻戦訓', 1935, 30, 'naval_doc', 0, 0, [], [], { formationKey: 'line_ahead', bonus: { gunMul: 1.06 } }, '戦艦戦列による遠距離砲撃と中部太平洋渡洋進攻計画の標準戦術'],
    ['us_doc_ftp142_tactical_orders', '艦隊戦術令・信号通信標準化', 1935, 10, 'naval_doc', 0, 3, [], [], { formationKey: 'double_column', bonus: { gunMul: 1.02 }, recon: { lastContactTurns: 6 } }, '共通の戦術用語・信号・戦闘計画で艦隊運動と接触報告を標準化する序盤戦訓（複縦陣砲撃+2%・接触残像6ターン）'],
    ['us_doc_damage_control_35', '損傷統制・水密区画訓練', 1935, 10, 'naval_doc', 0, 4, [], [], { formationKey: 'double_column', bonus: { evasionMul: 1.03 } }, '水密区画・注排水・応急修理班の配置と訓練を艦内組織として標準化する序盤戦訓（複縦陣回避+3%。被弾後の生残・戦闘継続の代替表現）'],
    ['us_doc_landing_manual_flex', '陸戦隊上陸教範・艦隊上陸演習', 1935, 10, 'amphib_doc', 0, 5, [], [], { amphibPrep: { efficiencyMul: 1.10 } }, '上陸作戦の指揮・揚陸・支援を教範化し、艦隊上陸演習で検証する序盤戦訓（上陸準備効率1.10）'],
    ['us_doc_patrol_wing_forward', '哨戒飛行隊・水上機母艦前方展開', 1935, 10, 'recon_doc', 0, 7, [], [], { recon: { detectionMul: 1.02, shadowEscapeMul: 0.97 } }, '哨戒飛行隊を水上機母艦とともに前方展開し、広域哨戒と触接を担わせる序盤戦訓（発見率+2%・触接機の被撃墜-3%）'],
    ['us_doc_scout_bombing', '偵察爆撃飛行隊索敵', 1936, 25, 'recon_doc', 0, 1, [], [], { recon: { maxLinesBonus: 1, detectionMul: 1.03 } }, '空母偵察爆撃飛行隊（VS）による扇形索敵を標準化（索敵線上限+1・発見率+3%）'],
    ['us_doc_sub_fleet_scout', '潜水艦独立哨戒・艦隊偵察', 1936, 15, 'naval_doc', 1, 7, ['us_doc_ftp142_tactical_orders'], [], { formationKey: 'dispersed', bonus: { evasionMul: 1.02 }, recon: { shadowTurnsBonus: 1 } }, '潜水艦を艦隊前方へ独立展開し、偵察と接触報告を担わせる（触接+1時間・散開陣回避+2%。戦前の米国潜水艦思想は通商破壊より艦隊偵察）'],
    ['us_doc_fleet_problem_cv', 'フリート・プロブレム演習・空母独立運用戦訓', 1937, 35, 'air_doc', 0, 2, [], [], { formationKey: 'double_column', bonus: { capMul: 1.04 } }, '戦艦戦列から空母機動部隊を分離運用する大演習戦訓'],
    ['us_doc_destroyer_screen', '駆逐艦スクリーン警戒幕', 1937, 20, 'naval_doc', 1, 5, ['us_doc_ftp142_tactical_orders'], [], { formationKey: 'double_column', bonus: { aswMul: 1.04, aaMul: 1.03 } }, '駆逐艦の警戒幕配置と対潜・対空警戒、艦隊運動への追随を標準化（複縦陣対潜+4%・対空+3%）'],
    ['us_doc_amphib_fire', '海兵隊水陸両用・事前艦砲支援ドクトリン', 1938, 35, 'amphib_doc', 0, 6, [], [], { amphibPrep: { efficiencyMul: 1.11, mineClearProb: 0.18, suppressHours: 5 } }, '観測機連携による戦艦・巡洋艦の事前準備砲撃と掃海艦随伴を標準化（上陸準備効率1.11・掃海率18%）'],
    ['us_doc_underway_replenishment', '洋上給油・艦隊随伴補給', 1939, 25, 'naval_doc', 1, 3, ['us_doc_ftp142_tactical_orders'], [], { formationKey: 'double_column', bonus: { evasionMul: 1.04 } }, '給油艦との並行給油を艦隊運用に組み込み、補給中も隊形を保つ（複縦陣回避+4%）'],
    ['us_doc_carrier_deck_cycle', '空母甲板作業循環・直掩交代', 1939, 25, 'air_doc', 2, 2, ['us_doc_fleet_problem_cv'], [], { formationKey: 'double_column', bonus: { capMul: 1.06 } }, '発艦・収容・再武装・給油の甲板作業を循環させ、直掩の交代を途切れさせない（複縦陣直掩+6%）'],
    ['us_doc_two_stage_search', '哨戒線交代・再索敵', 1941, 40, 'recon_doc', 1, 1, ['us_doc_scout_bombing'], [], { recon: { twoStageSearch: true } }, '総機数を配分し、第一波は遠距離、第二波（約1/3・2時間遅れ）は近距離を索敵する哨戒線交代で見逃しを減らす'],
    ['us_doc_fdo_ring', 'FDO戦闘機管制・輪型陣防空', 1942, 40, 'air_doc', 1, 2, ['us_doc_fleet_problem_cv'], [], { formationKey: 'ring', bonus: { aaMul: 1.08, capMul: 1.10 } }, 'レーダー誘導による直掩戦闘機管制と空母輪型陣防空の確立'],
    ['us_doc_sub_war_patrol', '無制限潜水艦作戦・通商路封鎖ドクトリン', 1942, 45, 'naval_doc', 1, 4, [], [], { formationKey: 'dispersed', bonus: { evasionMul: 1.03 } }, '日本本土〜南方資源航路への長距離潜水艦哨戒ドクトリン'],
    ['us_doc_convoy_escort_system', '船団護衛・航路統制体制', 1942, 35, 'naval_doc', 2, 5, ['us_doc_destroyer_screen'], [], { formationKey: 'double_column', bonus: { aswMul: 1.10, evasionMul: 1.04 } }, '船団編成・航路統制・護衛群と航空哨戒の連携を制度化（複縦陣対潜+10%・回避+4%。1942年前半の被害を経た制度）'],
    ['us_doc_shadow_contact', '触接・報告統制', 1942, 50, 'recon_doc', 2, 7, ['us_doc_two_stage_search'], [], { recon: { shadowTurnsBonus: 2 } }, '触接報告の標準化と交代運用で追尾監視を持続（触接+2時間）'],
    ['us_doc_radar_gunnery', 'Mk8射撃電探・夜間先制射撃ドクトリン', 1943, 55, 'naval_doc', 1, 0, ['us_doc_battleline_gun'], [], { formationKey: 'line_ahead', bonus: { gunMul: 1.07, nightHitMul: 1.12 }, radarFirstStrikeProb: 0.35 }, '夜戦の戦訓を反映し、射撃用電探測距による夜間先制砲撃を徹底'],
    ['us_doc_taskforce_multi', '高速空母任務部隊集中打撃', 1943, 70, 'air_doc', 2, 1, ['us_doc_fdo_ring'], ['us_doc_dispersed_raids'], { formationKey: 'ring', bonus: { aaMul: 1.14, capMul: 1.13, evasionMul: 1.04 } }, '排他分岐（><）：空母群を集中運用し、圧倒的防空傘と同時集中打撃を行う主力決戦ドクトリン（史実では分散運用と両立したif的選択）'],
    ['us_doc_dispersed_raids', '分散機動部隊・広域同時制圧ドクトリン', 1943, 70, 'air_doc', 2, 3, ['us_doc_fdo_ring'], ['us_doc_taskforce_multi'], { formationKey: 'dispersed', bonus: { capMul: 1.09, evasionMul: 1.07 } }, '排他分岐（><）：複数海域へ機動部隊を分散展開し、敵の防衛網を同時に麻痺させる広域制圧ドクトリン（史実では集中運用と両立したif的選択）'],
    ['us_doc_wolfpack', '協同攻撃群（Coordinated Attack Group）潜水艦作戦', 1943, 60, 'naval_doc', 2, 4, ['us_doc_sub_war_patrol'], [], { maxSubmarines: 3 }, 'レーダー連携による最大3隻までの潜水隊編成・同時集中雷撃を解禁'],
    ['us_doc_sfcp_assault', '統合火力支援班（SFCP）・要塞破砕戦訓', 1943, 70, 'amphib_doc', 2, 6, ['us_doc_amphib_fire'], [], { amphibPrep: { allowedRoles: ['DD', 'CL', 'CA', 'BB', 'APD'], efficiencyMul: 1.12, mineClearProb: 0.30, suppressHours: 6 } }, '上陸戦の戦訓によりトーチカ直接射撃と近接火力制圧を確立（ロケット弾近接制圧の本格化は1944年以降）'],
    ['us_doc_night_dd_torp', '駆逐戦隊レーダー雷撃戦術（アーレイ・バーク戦訓）', 1943, 65, 'naval_doc', 3, 0, ['us_doc_radar_gunnery'], [], { formationKey: 'echelon', bonus: { torpMul: 1.10, nightHitMul: 1.14 } }, '電探誘導による駆逐戦隊の夜間先制魚雷斉射と高速離脱戦法'],
    ['us_doc_hunter_killer', 'ハンターキラー対潜掃討ドクトリン', 1943, 65, 'naval_doc', 3, 4, ['us_doc_convoy_escort_system'], [], { formationKey: 'double_column', bonus: { aswMul: 1.16 } }, '護衛空母・護衛駆逐艦と哨戒機の連携による潜水艦包囲撃滅戦術'],
    ['us_doc_tenth_fleet_asw', '第十艦隊・対潜情報一元化', 1943, 45, 'naval_doc', 3, 5, ['us_doc_convoy_escort_system'], [], { formationKey: 'double_column', bonus: { aswMul: 1.13 }, recon: { lastContactTurns: 7 } }, '対潜情報・船団航路・護衛配分を一元統制する（複縦陣対潜+13%・接触残像7ターン。大西洋起源の制度を太平洋へ転用）'],
    ['us_doc_combat_loading_beach', '戦闘積載・揚陸班・浜辺統制', 1943, 45, 'amphib_doc', 3, 6, ['us_doc_landing_manual_flex', 'us_doc_sfcp_assault'], [], { amphibPrep: { efficiencyMul: 1.14 } }, '戦闘積載と揚陸班・浜辺統制で、船から浜への物量の流れを組織化する（上陸準備効率1.14）'],
    ['us_doc_black_cat_night_patrol', 'ブラックキャット夜間哨戒', 1943, 35, 'recon_doc', 3, 7, ['us_doc_shadow_contact'], [], { recon: { nightRecon: true, shadowEscapeMul: 0.94 } }, '夜間哨戒機による敵輸送路の監視と触接を持続する（夜間索敵可・触接機の被撃墜-6%）'],
    ['us_doc_damage_control_schools', '損傷統制学校・実戦教訓還元', 1943, 40, 'naval_doc', 4, 4, ['us_doc_damage_control_35'], [], { formationKey: 'double_column', bonus: { evasionMul: 1.05 } }, '損傷統制・消火の学校教育と実戦教訓の還元を全艦隊へ広げる（複縦陣回避+5%）'],
    ['us_doc_radar_picket', 'レーダーピケット早期警戒', 1944, 70, 'recon_doc', 3, 1, ['us_doc_shadow_contact'], [], { recon: { airDefenseDetectBonusNm: 30, scrambleMul: 1.10, lastContactTurns: 8 } }, '前方哨戒艦とレーダー網による早期警戒（防空探知+30nm・迎撃+10%・残像8ターン。本格化は1945年沖縄戦）'],
    ['us_doc_tbs_voice_net', 'TBS艦隊内音声通信・戦術回線統制', 1944, 50, 'naval_doc', 3, 3, ['us_doc_ftp142_tactical_orders'], [], { formationKey: 'double_column', bonus: { gunMul: 1.04, aaMul: 1.05 } }, '艦隊内の短距離音声回線で運動・砲撃・対空警戒の協同を高速化する（複縦陣砲撃+4%・対空+5%）'],
    ['us_doc_joint_amphib_45', '海空陸統合上陸作戦（ダウンフォール型作戦計画）', 1945, 85, 'amphib_doc', 4, 6, ['us_doc_sfcp_assault'], [], { amphibPrep: { allowedRoles: ['DD', 'CL', 'CA', 'BB', 'APD', 'CV'], efficiencyMul: 1.17, mineClearProb: 0.45, suppressHours: 8 } }, '艦上機近接航空支援と大規模艦砲射撃を完全同期させた最終強襲上陸体系（ダウンフォールは未実施の作戦計画）'],
    ['us_doc_strategic_deterrence', '統合艦隊防空・制海ドクトリン', 1946, 95, 'air_doc', 5, 3, ['us_doc_hunter_killer', 'us_doc_joint_amphib_45'], [], { formationKey: 'ring', bonus: { aaMul: 1.18, capMul: 1.16, gunMul: 1.10 } }, '制海権・制空権・戦略爆撃を統合した戦後米国統合参謀本部ドクトリン']
  ];

  const expandTechTable = (table) => Object.entries(table).flatMap(([tab, rows]) =>
    rows.map(([key, name, minYear, requiredDays, tier, col, prereq, mutuallyExclusive, effect, desc]) => ({
      key, name, minYear, requiredDays, tab, tier, col, prereq: prereq || [], mutuallyExclusive: mutuallyExclusive || [], effect: effect || {}, desc
    }))
  );

  const expandDocRows = (rows) => rows.map(([key, name, minYear, costPts, branch, tier, col, prereq, mutuallyExclusive, extra, desc]) => ({
    key, name, minYear, costPts, tab: 'doctrine', branch: branch || 'naval_doc', tier, col, prereq: prereq || [], mutuallyExclusive: mutuallyExclusive || [], ...extra, desc
  }));

  const TECH_TREE_DEFS = { JP: expandTechTable(JP_TECH_ROWS), US: expandTechTable(US_TECH_ROWS) };
  const DOCTRINE_TREE_DEFS = { JP: expandDocRows(JP_DOCTRINE_ROWS), US: expandDocRows(US_DOCTRINE_ROWS) };

  // 陣営別研究速度（大国1.0前後・小国0.3〜0.5）と原爆開発可能な大国の限定
  const RESEARCH_SPEED = { JP: 1.0, US: 1.05, UK: 0.95, DE: 0.95, SU: 0.9, IT: 0.7, FR: 0.65, AU: 0.55, NL: 0.5, CN: 0.4, CCP: 0.35, MAN: 0.35, TH: 0.35 };
  // 年代係数は陣営別（ツリー基礎で決めるとSU上昇・TH低下等の副作用が出るため）
  const RESEARCH_ERA_MUL = { JP: [1.15, 1943, 1.0], US: [1.02, 1942, 1.18], UK: [1.0, 1940, 1.08], DE: [1.05, 1943, 0.95], SU: [0.9, 1942, 1.08], IT: [1.0, 1943, 0.9], FR: [1.0, 1940, 0.85] };
  const researchEraMul = (side, eraYear) => { const r = RESEARCH_ERA_MUL[side]; return r ? (eraYear >= r[1] ? r[2] : r[0]) : 1.0; };
  const NUKE_ALLOWED_SIDES = ['JP', 'US', 'UK', 'DE', 'IT'];
  // 原爆封印: ノードと研究は残すが、実戦配備効果（nukeUnlocked）は付与しない。解禁は aircraft.js の ATOMIC_BOMB_SEALED と連動。
  const atomicBombSealed = () => global.SolomonAircraft?.ATOMIC_BOMB_SEALED !== false;
  const getTreeBaseSide = (side = 'JP') => TECH_TREE_DEFS[side] ? side : (['JP', 'IT', 'DE', 'MAN', 'TH'].includes(side) ? 'JP' : 'US');

  function isNodeLockedByExclusion(factionState, node) {
    if (!factionState || !node || !node.mutuallyExclusive?.length) return false;
    const unlocked = new Set([...(factionState.unlockedTechs || []), ...(factionState.unlockedDoctrines || [])]);
    return node.mutuallyExclusive.some((exKey) => unlocked.has(exKey));
  }

  const isWeaponNode = (n) => { const e = n?.effect || {}; return Boolean(e.unlockHulls?.length || e.unlockAir?.length || e.unlockUnits?.length || e.torpedoKey || e.nukeUnlocked || e.modKit) || String(n?.tab || '').startsWith('weapon_'); };
  const WEAPON_TAB_OF = { naval: 'weapon_naval', army: 'weapon_army', air: 'weapon_air' }; // 旧陸海空基礎技術は兵器開発タブへ統合（内部tab値は旧セーブ・前提参照のため保持）
  function getTreeNodesByTab(side = 'JP', tabKey = 'weapon_naval') {
    const baseSide = getTreeBaseSide(side);
    let list;
    if (tabKey === 'doctrine') list = (DOCTRINE_TREE_DEFS[baseSide] || []).map((n) => ({ ...n, nodeType: 'doctrine' }));
    else if (String(tabKey).startsWith('weapon_')) list = (TECH_TREE_DEFS[baseSide] || []).filter((n) => n.tab === tabKey || WEAPON_TAB_OF[n.tab] === tabKey).map((n) => ({ ...n, nodeType: 'tech', weapon: isWeaponNode(n), foundation: !isWeaponNode(n) }));
    else list = (TECH_TREE_DEFS[baseSide] || []).filter((n) => n.tab === tabKey).map((n) => ({ ...n, nodeType: 'tech' })); // 科学タブは原爆研究ノード（封印中）も含む
    if (String(tabKey).startsWith('weapon_')) {
      // 兵器ノードは設計開始年で段を決め、同段内を列へ順送りする。
      // 同一セルに複数入る場合は stackIndex で縦積み表示し、表示漏れを防ぐ。
      list.sort((a, b) => (a.minYear - b.minYear) || a.key.localeCompare(b.key));
      const perTier = {};
      list.forEach((n) => {
        n.tier = Math.max(0, Math.min(7, Math.floor(((n.minYear || 1935) - 1935) / 2)));
        const idx = perTier[n.tier] || 0; perTier[n.tier] = idx + 1;
        n.col = idx % 8; n.stackIndex = Math.floor(idx / 8);
      });
    }
    return list.sort((a, b) => (a.tier - b.tier) || (a.col - b.col) || ((a.stackIndex || 0) - (b.stackIndex || 0)));
  }
  function getWeaponStage(factionState, node) {
    if (!node) return { key: 'none', label: '―', pct: 0 };
    if ((factionState?.unlockedTechs || []).includes(node.key)) return { key: 'production', label: '量産', pct: 100 };
    const pct = Math.min(99, Math.floor(((factionState?.techProgress?.[node.key] || 0) / Math.max(1, node.requiredDays || 1)) * 100));
    if (pct <= 0) return { key: 'design', label: '設計前', pct: 0 };
    if (pct < 34) return { key: 'design', label: '設計', pct };
    if (pct < 67) return { key: 'prototype', label: '試作', pct };
    return { key: 'preproduction', label: '量産準備', pct };
  }
  const WEAPON_LINEAGES = {
    zero: ['a5m_96', 'a5m4_96', 'zero_11', 'zero_21', 'zero_22', 'zero_32', 'zero_52', 'zero_52a', 'zero_52c', 'zero_53', 'zero_62'],
    ki43: ['type91_fighter', 'ki10_95', 'ki27_97', 'ki43_1', 'ki43_2', 'ki43_3'],
    ki44: ['ki44_1', 'ki44_2', 'ki44_3'], ki61: ['ki61_1', 'ki61_2', 'ki100_5', 'ki100_2'],
    ki84: ['ki44_2', 'ki84_1', 'ki84_1b'], shiden: ['n1k1_kyofu', 'n1k2_shiden', 'n1k2_shidenkai', 'n1k3_j'],
    raiden: ['j2m2_11', 'j2m_raiden', 'j2m5_33'],
    val: ['d1a1_94', 'd3a_96', 'val_11', 'val_22', 'd4y_1', 'd4y_2', 'd4y_3', 'd4y_4'],
    kate: ['b2m_89', 'kate_11', 'kate_12', 'b6n_1', 'b6n_2', 'b7a1', 'b7a_ryusei'],
    betty: ['g3m_96', 'g3m_23', 'betty_11', 'betty_22', 'betty_24'],
    ki21: ['ki21_1', 'ki21_2', 'ki49', 'ki49_2', 'ki67'], ki48: ['ki48', 'ki48_2'],
    wildcat: ['f4b_4', 'f3f', 'f2a1', 'f2a_buffalo', 'f4f_3', 'f4f_3a', 'f4f_4', 'fm2'],
    hellcat: ['f6f_3', 'f6f_3n', 'f6f_hellcat', 'f6f_5n', 'f8f_1'],
    corsair: ['f4u_1', 'f4u_2', 'f4u_corsair', 'fg1d', 'f4u_4', 'f4u_5'],
    sbd: ['sbu_1', 'sbd_1', 'sbd_2', 'sbd_3', 'sbd_4', 'sbd_5', 'sbd_6', 'sb2c_1', 'sb2c_helldiver', 'sb2c_3', 'sb2c_5'],
    tbf: ['tbd_devastator', 'tbf_1', 'tbf_1c', 'tbm_1', 'tbm_3', 'ad1'],
    pby: ['p2y_1', 'pby_5', 'pby_5a', 'pbm_3', 'pbm_5'],
    b17: ['b18', 'b17_e', 'b17_f', 'b17_g'], b24: ['b24_d', 'b24_j', 'b24_h', 'b24_m'],
    b25: ['b25_c', 'b25_h', 'b25_j', 'pbj_1'], b26: ['b26_b', 'b26_f'], b29: ['b29_superfortress', 'b29_a', 'b29_b', 'b32'],
    mustang: ['p51_a', 'p51_b', 'p51_c', 'p51_mustang', 'p51_h'],
    p38: ['p38_h', 'p38_j', 'p38_l'], p47: ['p47_c', 'p47_d', 'p47_n'],
    p40: ['p35', 'p36', 'p40_c', 'p40_e', 'p40_k', 'p40_n'], p39: ['p39', 'p400', 'p63'],
    ki46: ['ki15', 'ki46_1', 'ki46_2', 'ki46_3'],
    chiha: ['type89_iro', 'type97_chiha', 'type97_shinhoto', 'type1_chihe', 'type3_chinu', 'type4_chito'],
    sherman: ['m3_lee', 'm3_grant', 'm4_sherman', 'm4a1_sherman', 'm4a2_sherman', 'm4_105_sherman', 'm4a3_76', 'm4a3e8_sherman'],
    stuart: ['m1_combat_car', 'm2_light_tank', 'm3_stuart', 'm5_stuart', 'm24_chaffee'],
    tankDestroyer: ['m10_wolverine', 'm36_jackson']
  };
  const WEAPON_MOD_KITS = {
    jp_mod_zero_armor: { reqTech: 'jp_wpn_zero_52', ironPerUnit: 6, aluminumPerUnit: 14, from: 'zero_52', to: 'zero_armor', kind: 'air', label: '零戦 防弾・機銃増強', tradeoff: '防御増／速度・航続減' },
    jp_mod_zero_engine: { reqTech: 'jp_wpn_zero_52', ironPerUnit: 6, aluminumPerUnit: 16, from: 'zero_52', to: 'zero_engine', kind: 'air', label: '零戦 エンジン換装', tradeoff: '速度・空戦増／航続減' },
    jp_mod_chiha_long: { reqTech: 'jp_wpn_chiha', ironPerUnit: 18, aluminumPerUnit: 2, from: 'type97_chiha', to: 'type97_longgun', kind: 'ground', label: '九七式中戦車 長砲身換装', tradeoff: '対装甲増／機動性減' },
    us_mod_f4u_rocket: { reqTech: 'us_wpn_f4u1d', ironPerUnit: 8, aluminumPerUnit: 16, from: 'f4u_corsair', to: 'f4u_rocket', kind: 'air', label: 'F4U ロケット・爆装強化', tradeoff: '対地・対艦増／速度減' },
    us_mod_b29_inc: { reqTech: 'us_wpn_b29', ironPerUnit: 12, aluminumPerUnit: 28, from: 'b29_superfortress', to: 'b29_incendiary', kind: 'air', label: 'B-29 焼夷特化', tradeoff: '爆装増／防御減' },
    us_mod_m4_jumbo: { reqTech: 'us_wpn_sherman', ironPerUnit: 26, aluminumPerUnit: 2, from: 'm4_sherman', to: 'm4_jumbo', kind: 'ground', label: 'M4 装甲増強', tradeoff: '装甲増／機動性減' }
  };
  // 現地改修: 旧型を改修型へ変換。鉄鋼・アルミを自軍拠点備蓄から消費し、
  // 1回最大24・同一キットは5ターンに1回まで。対象は備蓄/拠点/部隊装備/艦載機/積載装備。
  const FIELD_REFIT_COOLDOWN_TURNS = 5;
  function applyFieldRefit(state, side, kitKey, maxCount = 24) {
    const kit = WEAPON_MOD_KITS[kitKey];
    if (!state || !kit) return { ok: false, reason: '改修キットが見つかりません。' };
    if (state.playerSide && side !== state.playerSide) return { ok: false, reason: '現地改修は自軍（プレイヤー陣営）の装備にのみ実施できます。' };
    const f = state.factions?.[side];
    if (!(f?.unlockedTechs || []).includes(kitKey)) return { ok: false, reason: '改修キットが未開発です。' };
    if (kit.reqTech && !(f?.unlockedTechs || []).includes(kit.reqTech)) return { ok: false, reason: '改修元となる旧型兵器が未開発です。' };
    const turn = Math.floor(state.currentTurn || 1);
    state.fieldRefitCooldowns = state.fieldRefitCooldowns || {};
    const cdKey = `${side}:${kitKey}`;
    const lastTurn = state.fieldRefitCooldowns[cdKey] || 0;
    if (lastTurn > 0 && turn - lastTurn < FIELD_REFIT_COOLDOWN_TURNS) {
      return { ok: false, reason: `現地改修の工廠整備期間中です（あと${FIELD_REFIT_COOLDOWN_TURNS - (turn - lastTurn)}ターン後に再実施可能）。` };
    }
    const bags = [];
    const addBag = (bag) => { if (bag && typeof bag === 'object') bags.push(bag); };
    if (state.stockpile) addBag(kit.kind === 'air' ? state.stockpile.aircraft : state.stockpile.weapons);
    (state.bases || []).filter((b) => b.owner === side).forEach((b) => {
      addBag(kit.kind === 'air' ? b.airUnits : null);
      (b.groundUnits || []).filter((u) => u.owner === side).forEach((u) => addBag(u.equipment));
    });
    (state.fleets || []).filter((fl) => fl.owner === side).forEach((fl) => {
      (fl.ships || []).filter((sh) => !sh.sunk).forEach((sh) => { if (kit.kind === 'air') addBag(sh.airUnits); });
      if (kit.kind === 'ground') {
        addBag(fl.equipmentCargo);
        (fl.troopLoad?.units || []).filter((u) => !u.owner || u.owner === side).forEach((u) => addBag(u.equipment));
      }
    });
    const available = bags.reduce((a, bag) => a + Math.max(0, Math.floor(bag[kit.from] || 0)), 0);
    if (!available) return { ok: false, reason: '改修対象の旧型が備蓄・拠点・部隊・艦載機にありません。' };
    const ownBases = (state.bases || []).filter((b) => b.owner === side);
    const ironTotal = ownBases.reduce((a, b) => a + Math.max(0, Math.floor(b.iron || 0)), 0);
    const aluTotal = ownBases.reduce((a, b) => a + Math.max(0, Math.floor(b.aluminum || 0)), 0);
    const affordable = Math.min(
      kit.ironPerUnit ? Math.floor(ironTotal / kit.ironPerUnit) : Infinity,
      kit.aluminumPerUnit ? Math.floor(aluTotal / kit.aluminumPerUnit) : Infinity
    );
    let budget = Math.max(0, Math.min(24, Math.floor(maxCount) || 0, available, affordable));
    if (!budget) return { ok: false, reason: `現地改修に必要な資材が不足しています（1単位あたり鉄鋼${kit.ironPerUnit}・アルミ${kit.aluminumPerUnit}、自軍拠点合計 鉄鋼${ironTotal}・アルミ${aluTotal}）。` };
    const cost = { iron: budget * (kit.ironPerUnit || 0), aluminum: budget * (kit.aluminumPerUnit || 0) };
    let remIron = cost.iron, remAlu = cost.aluminum;
    ownBases.forEach((b) => {
      const di = Math.min(Math.max(0, Math.floor(b.iron || 0)), remIron); b.iron = (b.iron || 0) - di; remIron -= di;
      const da = Math.min(Math.max(0, Math.floor(b.aluminum || 0)), remAlu); b.aluminum = (b.aluminum || 0) - da; remAlu -= da;
    });
    let done = 0;
    bags.forEach((bag) => {
      if (budget <= 0) return;
      const n = Math.min(budget, Math.max(0, Math.floor(bag[kit.from] || 0)));
      if (n > 0) { bag[kit.from] = Math.floor(bag[kit.from]) - n; bag[kit.to] = Math.floor(bag[kit.to] || 0) + n; budget -= n; done += n; }
    });
    state.fieldRefitCooldowns[cdKey] = turn;
    return { ok: true, converted: done, cost, summary: `【現地改修】${kit.label}: ${done}${kit.kind === 'air' ? '機' : '門・両'}を改修型へ変換（鉄鋼-${cost.iron}・アルミ-${cost.aluminum}／${kit.tradeoff}）` };
  }

  function getMaxResearchSlots(factionState, side = 'JP') {
    // 基礎枠は陣営プロファイル（JP3/US3/UK2/DE2/SU2/他1）＋研究ボーナス、最大5枠。
    // 最低1枠を保証する（仏印も基礎1枠）。
    const profileSlots = global.SolomonStrategicWorld?.STRATEGIC_FACTION_PROFILES?.[side]?.researchSlots;
    const baseSlots = Number.isFinite(profileSlots) ? profileSlots : (getTreeBaseSide(side) === 'US' ? 3 : 2);
    return Math.max(1, Math.min(5, baseSlots + (factionState?.techBonuses?.researchSlotsBonus || 0)));
  }

  function ensureFactionProgression(factionState, side = 'JP', eraYear = 1942) {
    if (!factionState || typeof factionState !== 'object') return;
    const baseSide = getTreeBaseSide(side);
    if (!factionState.techBonuses) factionState.techBonuses = {};
    if (!factionState.doctrine) factionState.doctrine = { formationBonuses: {} };
    if (!factionState.doctrine.formationBonuses) factionState.doctrine.formationBonuses = {};

    const hadUnlockedTechs = Array.isArray(factionState.unlockedTechs);
    if (!hadUnlockedTechs) {
      factionState.unlockedTechs = (TECH_TREE_DEFS[baseSide] || [])
        .filter((t) => t.minYear < eraYear && !t.mutuallyExclusive?.length)
        .map((t) => t.key);
    }
    // 戦訓は欠落セーブでも一括無料付与しない（空配列から通常取得）。
    if (!Array.isArray(factionState.unlockedDoctrines)) factionState.unlockedDoctrines = [];
    {
      const docDefs = DOCTRINE_TREE_DEFS[baseSide] || [];
      const docByKey = new Map(docDefs.map((n) => [n.key, n]));
      const keptDocExclusive = new Set();
      factionState.unlockedDoctrines = docDefs
        .filter((n) => factionState.unlockedDoctrines.includes(n.key))
        .map((n) => n.key)
        .filter((k) => {
          if ((docByKey.get(k).mutuallyExclusive || []).some((ex) => keptDocExclusive.has(ex))) return false;
          keptDocExclusive.add(k); return true;
        });
    }
    if (!factionState.techProgress || typeof factionState.techProgress !== 'object') factionState.techProgress = {};
    if (!Array.isArray(factionState.activeResearchKeys)) factionState.activeResearchKeys = [];
    if (!Number.isFinite(factionState.doctrinePoints) || factionState.doctrinePoints < 0) factionState.doctrinePoints = eraYear >= 1942 ? 30 : 0;
    if (!Number.isFinite(factionState.trainingDoctrinePointsEarned) || factionState.trainingDoctrinePointsEarned < 0) factionState.trainingDoctrinePointsEarned = 0;
    // 旧セーブ移行: 基礎ノードで解禁されていた系譜兵器は新設の兵器ノードへ引き継ぐ。
    const LEGACY_GRANTS = {
      jp_air_kate_mavis: ['jp_wpn_kate'], jp_air_val_1939: ['jp_wpn_val'], jp_air_1940: ['jp_wpn_zero_21', 'jp_wpn_betty'],
      jp_air_reppu_ryusei: ['jp_wpn_a7m', 'jp_wpn_b7a', 'jp_wpn_c6n'], jp_air_ginga: ['jp_wpn_p1y'], jp_army_1937: ['jp_wpn_chiha'],
      us_air_monoplane_37: ['us_wpn_sbd3', 'us_wpn_pby'], us_air_grumman_iron: ['us_wpn_f4f4', 'us_wpn_tbf'],
      us_air_b17_fortress: ['us_wpn_b17e'], us_air_navy_priority: ['us_wpn_f6f5', 'us_wpn_f4u1d', 'us_wpn_sb2c'],
      us_air_usaaf_priority: ['us_wpn_b29', 'us_wpn_p51d'], us_air_std_44: ['us_wpn_f6f5', 'us_wpn_sb2c', 'us_wpn_b29'],
      us_m4_sherman_tank: ['us_wpn_sherman']
    };
    const defs = TECH_TREE_DEFS[baseSide] || [];
    const defByKey = new Map(defs.map((n) => [n.key, n]));
    const unlockedSet = new Set(factionState.unlockedTechs);
    // 移行付与は一度だけ（通常研究で基礎ノードを取るたびに兵器が無料解禁される
    // カスケードを停止）。設計開始年到達後のみ付与し、前提閉包も移行時かつ
    // 前提の設計開始年到達分に限る。既に解禁済みの分はそのまま保持する。
    // 2026-12-17 技術ツリー再編で廃止した重複ノード（兵器名のみ・効果なし）は、
    // 対応する兵器開発ノードへ常時移行する（legacyGrantsApplied 済みセーブでも有効）。
    const REMOVED_NODE_GRANTS = {
      jp_air_val_1939: ['jp_wpn_val'], jp_air_1940: ['jp_wpn_zero_21', 'jp_wpn_betty'],
      jp_air_reppu_ryusei: ['jp_wpn_a7m', 'jp_wpn_b7a', 'jp_wpn_c6n'], jp_air_ginga: ['jp_wpn_p1y'],
      us_air_b17_fortress: ['us_wpn_b17e'],
      // 長鯨は迅鯨型へ統合（2026-12-19）。旧セーブの解禁・研究進捗を引き継ぐ
      jp_wpn_chogei_as: ['jp_wpn_jingei_as'],
      // 改装専用艦級の派生開発ノード削除（2026-12-24 改装経路第3段階）。
      // 研究しても改装には不要だったため、前提技術へ寄せて掃除する。
      jp_wpn_chitose_cvl: ['jp_wpn_zuiho'],
      jp_wpn_ise_hybrid_bb: ['jp_nav_hull_strength'],
      jp_wpn_mogami_aviation_ca: ['jp_nav_treaty_exit'],
      jp_wpn_maya_aa_ca: ['jp_25mm_aa_net'],
      jp_wpn_kitakami_torpedo_cl: ['jp_nav_torp_reload'],
      jp_wpn_tama_aa_cl: ['jp_25mm_aa_net'],
      jp_wpn_isuzu_aa_cl: ['jp_25mm_aa_net']
    };
    Object.entries(REMOVED_NODE_GRANTS).forEach(([oldKey, grants]) => {
      if (unlockedSet.has(oldKey)) grants.forEach((g) => {
        // 対応兵器とその前提閉包を付与する（前提欠落で後段の是正に消されないため）
        const stack = [g];
        while (stack.length) { const k = stack.pop(); if (!defByKey.has(k) || unlockedSet.has(k)) continue; unlockedSet.add(k); (defByKey.get(k).prereq || []).forEach((pk) => stack.push(pk)); }
      });
      const prog = factionState.techProgress?.[oldKey];
      if (typeof prog === 'number' && prog > 0) {
        grants.forEach((g) => { if (defByKey.has(g)) factionState.techProgress[g] = Math.max(factionState.techProgress[g] || 0, prog); });
      }
      if (factionState.techProgress) delete factionState.techProgress[oldKey];
      if (Array.isArray(factionState.activeResearchKeys) && factionState.activeResearchKeys.includes(oldKey)) {
        factionState.activeResearchKeys = [...new Set(factionState.activeResearchKeys.flatMap((k) => k === oldKey ? grants.filter((g) => defByKey.has(g) && !unlockedSet.has(g)).slice(0, 1) : [k]))];
      }
      if (Array.isArray(factionState.researchPrevActiveKeys) && factionState.researchPrevActiveKeys.includes(oldKey)) {
        factionState.researchPrevActiveKeys = [...new Set(factionState.researchPrevActiveKeys.flatMap((k) => k === oldKey ? grants.filter((g) => defByKey.has(g)) : [k]))];
      }
    });
    const legacyMigration =!factionState.legacyGrantsApplied;
    if (legacyMigration) {
    [...unlockedSet].forEach((k) => (LEGACY_GRANTS[k] || []).forEach((g) => { const gn = defByKey.get(g); if (gn && eraYear >= (gn.minYear || 0)) unlockedSet.add(g);}));
    let grew = true;
    while (grew) {
    grew = false;
    [...unlockedSet].forEach((k) => (defByKey.get(k)?.prereq || []).forEach((pk) => {
    if (defByKey.has(pk) &&!unlockedSet.has(pk) && (defByKey.get(pk).minYear || 0) < eraYear) { unlockedSet.add(pk); grew = true;}
    }));
    }
    factionState.legacyGrantsApplied = true;
    }
    void hadUnlockedTechs;
    // 排他分岐を両方取得した旧セーブは、定義順で先の路線を残して是正する。
    const keptExclusive = new Set();
    factionState.unlockedTechs = defs.filter((n) => unlockedSet.has(n.key)).map((n) => n.key).filter((k) => {
      const node = defByKey.get(k);
      if ((node.mutuallyExclusive || []).some((ex) => keptExclusive.has(ex))) return false;
      keptExclusive.add(k); return true;
    });
    // 前提が欠けた解禁ノードを反復除去する（初期付与で前提未達の九五式戦闘機が
    // 解禁され九七式研究が枠を先取りする問題、排他分岐の子孫だけ残る問題の是正）。
    let pruned = true;
    while (pruned) {
      pruned = false;
      const have = new Set(factionState.unlockedTechs);
      factionState.unlockedTechs = factionState.unlockedTechs.filter((k) => {
        // 設計開始年未到達の解禁（後年セーブ等）は前提欠落でも保持する
        if ((defByKey.get(k)?.minYear || 0) > eraYear) return true;
        const missing = (defByKey.get(k)?.prereq || []).some((pk) => defByKey.has(pk) && !have.has(pk));
        if (missing) pruned = true;
        return !missing;
      });
    }
    // 繰越正規化: 旧 researchOverflowDays（単一値）は失効させ、枠別キューへ一本化
    if (!Array.isArray(factionState.researchCarryQueue)) factionState.researchCarryQueue = [];
    factionState.researchCarryQueue = factionState.researchCarryQueue
    .filter((e) => e && Number.isFinite(e.days) && e.days > 0 && Number.isFinite(e.forTurn))
    .map((e) => ({ days: Math.min(30, Math.max(0, e.days)), forTurn: Math.round(e.forTurn), slot: Number.isFinite(e.slot)? Math.max(0, Math.round(e.slot)): 0}))
    .slice(-10);
    delete factionState.researchOverflowDays;
    if (!Array.isArray(factionState.researchPrevActiveKeys)) factionState.researchPrevActiveKeys = [...(factionState.activeResearchKeys || [])];
    factionState.researchPrevActiveKeys = factionState.researchPrevActiveKeys.filter((k) => typeof k === 'string');
    recalculateFactionModifiers(factionState, side);
    // 凍結・無効な研究指定は枠を占有しないよう除去する。
    const maxSlots = getMaxResearchSlots(factionState, side);
    const activeKept = [];
    (factionState.activeResearchKeys || []).forEach((k) => {
      const node = defByKey.get(k);
      if (!node || factionState.unlockedTechs.includes(k) || activeKept.length >= maxSlots) return;
      if (isNodeLockedByExclusion(factionState, node)) return;
      if ((node.prereq || []).some((pk) => !factionState.unlockedTechs.includes(pk))) return;
      if ((node.mutuallyExclusive || []).some((ex) => activeKept.includes(ex))) return;
      if (!activeKept.includes(k)) activeKept.push(k);
    });
    factionState.activeResearchKeys = activeKept;
  }

  // 戦訓・技術倍率の圧縮原則（2026-12-17再編）: 陣形・技術・戦訓は層間で乗算されるため、
  // 各ノードの超過分は従来の約半分に抑えた（定義表の数値に反映済み）。
  // 基礎値と上限はここに集約する。根拠は docs/tech-tree-reorganization-2026-12-17.md。
  const DOCTRINE_BALANCE = {
    excessScale: 0.5,
    // 戦訓拡充（2026-12-17）: 序盤ノードは1935年・10pt級、陣形ボーナス上限は
    // 圧縮後の既存最大1.18を超えない。効果は項目別max合成の階段式で、
    // 全部取る必要はなく経路選択になる。記録 docs/doctrine-tree-expansion-2026-12-17.md。
    earlyCostPts: 10,
    maxFormationBonus: 1.18,
    baseRadarFirstStrikeProb: { US: 0.15, JP: 0.05 },
    baseAmphibEfficiency: { US: 1.08, JP: 0.92 },
    maxReconLinesBonus: 2
  };
  // 戦訓ノードの effect（陸戦攻防など能力値系）は技術効果と同じ項目別max合成で
  // techBonuses へ入れる。研究枠・原爆・魚雷型式は戦訓では扱わない。
  const DOCTRINE_STAT_KEYS = [
    'shipAaMul', 'shipAaMulVt', 'shipAswMul', 'baseAaMul', 'machineryMul', 'amphibPrepEffMul',
    'buildSpeedMul', 'industryProdMul', 'surfaceRadarBonusNm', 'airRadarBonusNm',
    'sigintBonus', 'antiSigintBonus', 'groundAttackMul', 'groundDefenseMul',
    'airRangeMul', 'airEvasionMul', 'airSurvivabilityMul', 'bombHitMul', 'guidedMunitionMul'
  ];

  // industryProdMul の取得はここに一本化する（生産量には線形、工期短縮には sqrt で効く）。
  function industryProdMulOf(factions, side) {
    return factions?.[side]?.techBonuses?.industryProdMul || 1.0;
  }
  function recalculateFactionModifiers(factionState, side = 'JP') {
    if (!factionState) return;
    const baseSide = getTreeBaseSide(side);
    const tb = {
      shipAaMul: 1, shipAaMulVt: 1, shipAswMul: 1, baseAaMul: 1, machineryMul: 1, amphibPrepEffMul: 1,
      buildSpeedMul: 1, industryProdMul: 1, researchSlotsBonus: 0,
      surfaceRadarBonusNm: 0, airRadarBonusNm: 0, sigintBonus: 0, antiSigintBonus: 0,
      groundAttackMul: 1, groundDefenseMul: 1,
      airRangeMul: 1, airEvasionMul: 1, airSurvivabilityMul: 1, bombHitMul: 1, guidedMunitionMul: 1,
      nukeUnlocked: false, nukeSealed: false
    };
    let torpKey = baseSide === 'JP' ? 'type91_mod1' : 'mk13_early';

    (TECH_TREE_DEFS[baseSide] || []).forEach((node) => {
      if (!(factionState.unlockedTechs || []).includes(node.key)) return;
      const ef = node.effect || {};
      [
        'shipAaMul', 'shipAaMulVt', 'shipAswMul', 'baseAaMul', 'machineryMul', 'amphibPrepEffMul',
        'buildSpeedMul', 'industryProdMul', 'surfaceRadarBonusNm', 'airRadarBonusNm',
        'sigintBonus', 'antiSigintBonus', 'groundAttackMul', 'groundDefenseMul',
        'airRangeMul', 'airEvasionMul', 'airSurvivabilityMul', 'bombHitMul', 'guidedMunitionMul'
      ].forEach((k) => {
        if (ef[k]) tb[k] = Math.max(tb[k], ef[k]);
      });
      if (ef.researchSlotsBonus) tb.researchSlotsBonus += ef.researchSlotsBonus;
      if (ef.nukeUnlocked && NUKE_ALLOWED_SIDES.includes(side) && !atomicBombSealed()) tb.nukeUnlocked = true;
      if (ef.nukeUnlocked && NUKE_ALLOWED_SIDES.includes(side) && atomicBombSealed()) tb.nukeSealed = true;
      if (ef.torpedoKey) torpKey = ef.torpedoKey;
    });

    const fb = {};
    // 偵察ドクトリン集約値: 初期差（日本=水偵艦隊索敵、米=艦上機中心で索敵線上限+1）を基礎に
    // 技術効果 effect.recon と戦訓効果 node.recon を合成する。基礎発見率は現行通り（弱体化しない）。
    const recon = {
      detectionMul: 1, shadowTurnsBonus: 0, shadowEscapeMul: 1,
      maxLinesBonus: baseSide === 'US' ? 1 : 0,
      twoStageSearch: false, nightRecon: false,
      floatplaneSearch: baseSide === 'JP',
      contactDetailBonus: 0, lastContactTurns: 5,
      airDefenseDetectBonusNm: 0, scrambleMul: 1
    };
    const applyRecon = (r) => {
      if (!r) return;
      if (r.detectionMul) recon.detectionMul = Math.max(recon.detectionMul, r.detectionMul);
      if (r.shadowTurnsBonus) recon.shadowTurnsBonus = Math.max(recon.shadowTurnsBonus, r.shadowTurnsBonus);
      if (r.shadowEscapeMul) recon.shadowEscapeMul = Math.min(recon.shadowEscapeMul, r.shadowEscapeMul);
      if (r.maxLinesBonus) recon.maxLinesBonus += r.maxLinesBonus;
      if (r.twoStageSearch) recon.twoStageSearch = true;
      if (r.nightRecon) recon.nightRecon = true;
      if (r.floatplaneSearch) recon.floatplaneSearch = true;
      if (r.contactDetailBonus) recon.contactDetailBonus = Math.max(recon.contactDetailBonus, r.contactDetailBonus);
      if (r.lastContactTurns) recon.lastContactTurns = Math.max(recon.lastContactTurns, r.lastContactTurns);
      if (r.airDefenseDetectBonusNm) recon.airDefenseDetectBonusNm = Math.max(recon.airDefenseDetectBonusNm, r.airDefenseDetectBonusNm);
      if (r.scrambleMul) recon.scrambleMul = Math.max(recon.scrambleMul, r.scrambleMul);
    };
    (TECH_TREE_DEFS[baseSide] || []).forEach((node) => {
      if ((factionState.unlockedTechs || []).includes(node.key)) applyRecon(node.effect?.recon);
    });
    let radarProb = DOCTRINE_BALANCE.baseRadarFirstStrikeProb[baseSide] ?? 0.05, maxSubs = 1;
    const amphibPrep = baseSide === 'US'
      ? { allowedRoles: ['DD', 'CL', 'CA', 'BB'], efficiencyMul: DOCTRINE_BALANCE.baseAmphibEfficiency.US, mineClearProb: 0.15, suppressHours: 4, nightLandingBonus: 1.0 }
      : { allowedRoles: ['DD', 'CL', 'CA'], efficiencyMul: DOCTRINE_BALANCE.baseAmphibEfficiency.JP, mineClearProb: 0.0, suppressHours: 3, nightLandingBonus: 1.11 };

    (DOCTRINE_TREE_DEFS[baseSide] || []).forEach((node) => {
      if (!(factionState.unlockedDoctrines || []).includes(node.key)) return;
      if (node.formationKey && node.bonus) {
        const cur = fb[node.formationKey] || {}, next = { ...cur };
        Object.entries(node.bonus).forEach(([bk, val]) => { next[bk] = Math.min(DOCTRINE_BALANCE.maxFormationBonus, Math.max(cur[bk] || 1, val)); });
        fb[node.formationKey] = next;
      }
      if (node.amphibPrep) {
        if (Array.isArray(node.amphibPrep.allowedRoles)) amphibPrep.allowedRoles = Array.from(new Set([...amphibPrep.allowedRoles, ...node.amphibPrep.allowedRoles]));
        ['efficiencyMul', 'mineClearProb', 'suppressHours', 'nightLandingBonus'].forEach((k) => {
          if (typeof node.amphibPrep[k] === 'number') amphibPrep[k] = Math.max(amphibPrep[k], node.amphibPrep[k]);
        });
      }
      applyRecon(node.recon);
      if (node.effect) DOCTRINE_STAT_KEYS.forEach((k) => {
        if (node.effect[k]) tb[k] = Math.max(tb[k], node.effect[k]);
      });
      if (typeof node.radarFirstStrikeProb === 'number') radarProb = Math.max(radarProb, node.radarFirstStrikeProb);
      if (typeof node.maxSubmarines === 'number') maxSubs = Math.max(maxSubs, node.maxSubmarines);
    });


    const defaultTorpKey = baseSide === 'JP' ? 'type91_mod1' : 'mk13_early';
    const developedTorpKeys = new Set([defaultTorpKey, ...(TECH_TREE_DEFS[baseSide] || [])
      .filter((n) => (factionState.unlockedTechs || []).includes(n.key) && n.effect?.torpedoKey)
      .map((n) => n.effect.torpedoKey)]);
    if (factionState.manualTorpedoKey && !developedTorpKeys.has(factionState.manualTorpedoKey)) {
      factionState.manualTorpedoKey = defaultTorpKey; // 旧セーブの未開発指定は初期型へ戻す
    }
    factionState.torpedoKey = factionState.manualTorpedoKey || torpKey;
    factionState.techBonuses = { ...factionState.techBonuses, ...tb, torpedoKey: factionState.torpedoKey };

    amphibPrep.efficiencyMul = Number((amphibPrep.efficiencyMul * (tb.amphibPrepEffMul || 1)).toFixed(2));
    factionState.amphibPrep = amphibPrep;
    recon.maxLinesBonus = Math.min(DOCTRINE_BALANCE.maxReconLinesBonus, recon.maxLinesBonus);
    recon.stage = Math.min(4, 1
      + ((recon.twoStageSearch || recon.shadowTurnsBonus > 0) ? 1 : 0)
      + (recon.nightRecon ? 1 : 0)
      + (recon.contactDetailBonus > 0 ? 1 : 0));
    recon.stageLabel = ['初期索敵', '戦訓索敵', '電探索敵', '情報集約索敵'][recon.stage - 1] || '初期索敵';
    factionState.reconDoctrine = recon;
    factionState.doctrine = { ...(factionState.doctrine || {}), formationBonuses: fb, radarFirstStrikeProb: radarProb, maxSubmarines: maxSubs, amphibPrep, recon };
  }

  // 技術ツリーおよび戦訓ツリーのいずれか1つでも習得済みであればアンロックと判定
  function isItemUnlockedByNodes(reqEntries, factionState, eraYear = 1942) {
    if (!reqEntries.length) return true;
    if (factionState && (Array.isArray(factionState.unlockedTechs) || Array.isArray(factionState.unlockedDoctrines))) {
      return reqEntries.some(({ node, isDoctrine }) => isDoctrine
        ? Boolean(factionState.unlockedDoctrines?.includes(node.key))
        : Boolean(factionState.unlockedTechs?.includes(node.key)));
    }
    return reqEntries.some(({ node }) => eraYear >= node.minYear);
  }

  function isUnlockedByEffect(factionState, side, itemKey, effectKey, eraYear, includeDoctrine) {
    if (!itemKey) return true;
    const baseSide = getTreeBaseSide(side);
    const reqEntries = [
      ...(TECH_TREE_DEFS[baseSide] || [])
        .filter((n) => Array.isArray(n.effect?.[effectKey]) && n.effect[effectKey].includes(itemKey))
        .map((node) => ({ node, isDoctrine: false })),
      ...(includeDoctrine ? (DOCTRINE_TREE_DEFS[baseSide] || [])
        .filter((n) => Array.isArray(n[effectKey]) && n[effectKey].includes(itemKey))
        .map((node) => ({ node, isDoctrine: true })) : [])
    ];
    return isItemUnlockedByNodes(reqEntries, factionState, eraYear);
  }

  // 解禁判定の一本化（提案3）: カタログ側 build.reqTech（単一ノード必須）と
  // ノード側 effect.unlock*（複数ノードのOR。排他分岐の代替経路・戦訓解禁を含む）を
  // ここで合成する。呼び出し側は reqTech と unlock* を個別に判定しないこと。
  // kind: 'ship'（unlockHulls と unlockUnits の両方）/ 'air' / 'ground'（reqTech のみ。
  // 陸上装備は従来 unlockUnits 判定対象外だったため現行挙動を維持）。
  // options.strictReqTech=false の場合、陣営状態が無いときは reqTech 未達とみなさない
  // （識別図譜の従来挙動）。既定は生産カタログの従来挙動（状態なし＝未解禁）。
  const ITEM_GATE_DEFS = {
    ship: { effectKeys: [['unlockHulls', true], ['unlockUnits', true]], catalog: () => global.SolomonShips?.SHIP_CLASSES },
    air: { effectKeys: [['unlockAir', false]], catalog: () => global.SolomonAircraft?.AIRCRAFT_TYPES },
    ground: { effectKeys: [], catalog: () => global.SolomonGround?.GROUND_WEAPON_TYPES }
  };
  function isItemUnlocked(factionState, side, kind, itemKey, eraYear = 1942, options = null) {
    if (!itemKey) return true;
    const def = ITEM_GATE_DEFS[kind];
    if (!def) return true;
    for (const [effectKey, includeDoctrine] of def.effectKeys) {
      if (!isUnlockedByEffect(factionState, side, itemKey, effectKey, eraYear, includeDoctrine)) return false;
    }
    const reqTech = def.catalog()?.[itemKey]?.build?.reqTech || null;
    if (!reqTech) return true;
    const hasTechList = Array.isArray(factionState?.unlockedTechs);
    if (!hasTechList) return options?.strictReqTech === false;
    return factionState.unlockedTechs.includes(reqTech);
  }

  const TECH_STAT_META = {
    buildSpeedMul:       { label: '新造艦建艦速度', kind: 'pctMul', group: '造船・工業' },
    industryProdMul:     { label: '全拠点の15種類の物資・精製生産量', kind: 'pctMul', group: '造船・工業' },
    machineryMul:        { label: '設営重機・滑走路復旧効率', kind: 'pctMul', group: '造船・工業' },
    shipAaMul:           { label: '全艦艇 対空火力', kind: 'pctMul', group: '海軍戦闘' },
    shipAaMulVt:         { label: 'VT信管対応艦（12.7cm/38・54口径両用砲）対空火力', kind: 'pctMul', group: '海軍戦闘' },
    shipAswMul:          { label: '全艦艇 対潜攻撃力', kind: 'pctMul', group: '海軍戦闘' },
    surfaceRadarBonusNm: { label: '戦闘艦 水上電探測距保証値', kind: 'nm', group: 'レーダー・情報' },
    airRadarBonusNm:     { label: '戦闘艦 対空電探警戒保証値', kind: 'nm', group: 'レーダー・情報' },
    sigintBonus:         { label: '敵無線通信の傍受・方位特定率', kind: 'pctAdd', group: 'レーダー・情報' },
    antiSigintBonus:     { label: '味方通信の暗号保安・解読耐性', kind: 'pctAdd', group: 'レーダー・情報' },
    baseAaMul:           { label: '全拠点 基地防空火力', kind: 'pctMul', group: '陸戦・拠点' },
    amphibPrepEffMul:    { label: '水際陣地制圧・上陸準備効率', kind: 'pctMul', group: '陸戦・拠点' },
    groundAttackMul:     { label: '地上部隊 攻勢戦闘力', kind: 'pctMul', group: '陸戦・拠点' },
    groundDefenseMul:    { label: '地上部隊 陣地防御力', kind: 'pctMul', group: '陸戦・拠点' },
    airRangeMul:         { label: '全航空機 航続距離・行動半径', kind: 'pctMul', group: '航空性能' },
    airEvasionMul:       { label: '全航空機 空戦機動・対空回避', kind: 'pctMul', group: '航空性能' },
    airSurvivabilityMul: { label: '全航空機 防弾生残・火災耐性', kind: 'pctMul', group: '航空性能' },
    bombHitMul:          { label: '爆撃機 対艦・対地爆撃命中精度', kind: 'pctMul', group: '航空性能' },
    guidedMunitionMul:   { label: '誘導爆弾 対艦攻撃威力・命中', kind: 'pctMul', group: '航空性能' }
  };

  const DOC_BONUS_LABELS = {
    gunMul: '砲撃火力',
    torpMul: '魚雷威力',
    nightHitMul: '夜間命中率',
    aaMul: '艦隊対空火力',
    capMul: '直掩戦闘機迎撃力',
    evasionMul: '敵弾回避率',
    aswMul: '対潜攻撃力'
  };

  const AIR_CAT_LABELS = {
    fighter: '戦闘機',
    diveBomber: '急降下爆撃機',
    torpedoBomber: '艦上攻撃機',
    levelBomber: '陸上攻撃機/重爆',
    recon: '偵察機/飛行艇'
  };

  // getNodeEffectDetails の内訳生成（戦訓／技術／能力値）を分割したもの。ctx は呼び出し側で組み立てる。
  function appendDoctrineEffectDetails(ctx) {
    const { node, badges, lines, formations, roleDefs, appendHullUnlockDetails } = ctx;
    if (node.formationKey && node.bonus) {
      const formName = formations[node.formationKey]?.name || node.formationKey;
      const bTexts = Object.entries(node.bonus).map(([bk, val]) => `${DOC_BONUS_LABELS[bk] || bk} +${Math.round((val - 1) * 100)}%`);
      badges.push(`[戦訓] 【${formName}】${bTexts.slice(0, 2).join('・')}`);
      lines.push({
        cat: '陣形戦術補正',
        label: `艦隊陣形「${formName}」選択時の戦闘補正`,
        detail: `${bTexts.join(' / ')}（戦闘時の基準値から上書き強化）`,
        isUpgrade: true
      });
    }
    if (node.amphibPrep) {
      const ap = node.amphibPrep;
      if (Array.isArray(ap.allowedRoles) && ap.allowedRoles.length) {
        const roleNames = ap.allowedRoles.map((r) => roleDefs[r]?.short || r).join('・');
        badges.push(`[上陸] 準備砲撃艦種: ${roleNames}`);
        lines.push({
          cat: '上陸作戦解禁',
          label: '上陸準備砲撃への参加可能艦種拡大',
          detail: `対応艦種: ${roleNames}（この戦訓で参加可能になる艦種を含む）`,
          isUpgrade: true
        });
      }
      const apParts = [];
      if (ap.efficiencyMul) apParts.push(`水際制圧効率 ×${ap.efficiencyMul.toFixed(2)}`);
      if (ap.mineClearProb) apParts.push(`随伴艦の機雷掃海率 ${Math.round(ap.mineClearProb * 100)}%`);
      if (ap.suppressHours) apParts.push(`陣地制圧持続 ${ap.suppressHours}時間`);
      if (ap.nightLandingBonus) apParts.push(`夜間強襲上陸の被害軽減 +${Math.round((ap.nightLandingBonus - 1) * 100)}%`);
      if (apParts.length) {
        if (!ap.allowedRoles) badges.push(`[揚陸] ${apParts[0]}`);
        lines.push({ cat: '強襲上陸ドクトリン', label: '上陸準備砲撃・強襲揚陸能力', detail: apParts.join(' / '), isUpgrade: true });
      }
    }
    if (typeof node.radarFirstStrikeProb === 'number') {
      badges.push(`[電探] 夜間電探先制 ${Math.round(node.radarFirstStrikeProb * 100)}%`);
      lines.push({
        cat: '夜間砲雷撃戦',
        label: '電探測距による夜間先制射撃確率',
        detail: `水上電探搭載艦隊の夜間遭遇戦における先制攻撃発動率が ${Math.round(node.radarFirstStrikeProb * 100)}% に向上`,
        isUpgrade: true
      });
    }
    if (typeof node.maxSubmarines === 'number') {
      badges.push(`[潜] 潜水隊編成上限 ${node.maxSubmarines}隻`);
      lines.push({
        cat: '潜水艦隊編成',
        label: '1潜水艦隊あたりの同時編成上限隻数',
        detail: node.maxSubmarines > 1
          ? `単艦行動制限を解除し、最大 ${node.maxSubmarines}隻 までの潜水隊（協同同時雷撃）を編成可能`
          : '単艦広域散開哨戒ドクトリンを確立（上限1隻）',
        isUpgrade: node.maxSubmarines > 1
      });
    }
    if (node.recon) {
      const r = node.recon, parts = [];
      if (r.detectionMul) parts.push(`発見率 +${Math.round((r.detectionMul - 1) * 100)}%`);
      if (r.maxLinesBonus) parts.push(`索敵線上限 +${r.maxLinesBonus}`);
      if (r.floatplaneSearch) parts.push('水偵艦隊の索敵線 +1');
      if (r.twoStageSearch) parts.push('二波索敵（第一波遠距離・第二波近距離）');
      if (r.shadowTurnsBonus) parts.push(`触接持続 +${r.shadowTurnsBonus}時間`);
      if (r.shadowEscapeMul) parts.push(`触接機の被撃墜 ${Math.round((r.shadowEscapeMul - 1) * 100)}%`);
      if (r.nightRecon) parts.push('夜間索敵可');
      if (r.contactDetailBonus) parts.push(`接触精度 +${r.contactDetailBonus}`);
      if (r.lastContactTurns) parts.push(`接触残像 ${r.lastContactTurns}ターン`);
      if (r.airDefenseDetectBonusNm) parts.push(`防空探知 +${r.airDefenseDetectBonusNm}nm`);
      if (r.scrambleMul) parts.push(`迎撃発進 +${Math.round((r.scrambleMul - 1) * 100)}%`);
      if (parts.length) {
        badges.push(`[索敵] ${parts.slice(0, 2).join('・')}`);
        lines.push({ cat: '偵察ドクトリン', label: '索敵・触接・防空警戒の改善', detail: parts.join(' / '), isUpgrade: true });
      }
    }
    if (node.effect) appendStatEffectDetails({ ...ctx, ef: node.effect });
    const docHulls = Array.from(new Set([...(node.unlockHulls || []), ...(node.unlockUnits || [])]));
    if (docHulls.length) appendHullUnlockDetails(docHulls);
  }

  function appendTechEffectDetails(ctx) {
    const { node, side, factionState, isUnlocked, badges, lines, appendHullUnlockDetails, buildCatalog, airCatalog, groundCatalog, airTypes, groundTypes, torpProfiles } = ctx;
    const ef = node.effect || {};
    if (ef.researchSlotsBonus) {
      const curSlots = getMaxResearchSlots(factionState, side);
      badges.push(`[研究] 同時研究枠 +${ef.researchSlotsBonus}`);
      lines.push({
        cat: '研究機関拡張',
        label: `同時並行研究枠 +${ef.researchSlotsBonus}枠`,
        detail: isUnlocked ? `適用済（現在 ${curSlots}/5枠）` : `現在 ${curSlots}枠 → 習得後 ${Math.min(5, curSlots + ef.researchSlotsBonus)}枠（最大5枠）`,
        isUpgrade: true
      });
    }

    const extraReqHulls = buildCatalog.filter((c) => c.reqTech === node.key).map((c) => c.classKey);
    const hullKeys = Array.from(new Set([...(ef.unlockHulls || []), ...(ef.unlockUnits || []), ...extraReqHulls]));
    if (hullKeys.length) appendHullUnlockDetails(hullKeys);

    const extraReqAir = airCatalog.filter((c) => c.owner === side && c.reqTech === node.key).map((c) => c.airKey);
    const airKeys = Array.from(new Set([...(ef.unlockAir || []), ...extraReqAir]));
    airKeys.forEach((ak) => {
      const sp = airTypes[ak];
      if (!sp) {
        badges.push(`[機] 新機種: ${ak}`);
        return;
      }
      badges.push(`[機] ${sp.short || sp.name}`);
      const catLabel = AIR_CAT_LABELS[sp.category] || sp.category;
      const atkInfo = sp.category === 'fighter'
        ? `空戦 ${sp.airCombat} / 防御 ${sp.defense}`
        : sp.category === 'recon'
          ? `索敵力 ${sp.reconPower} / 索敵幅 ${sp.reconWidthNm}nm / 防御 ${sp.defense}`
          : `攻撃 ${sp.bombPower} / 貫通 ${sp.penetration}${sp.canTorpedo ? '（雷撃可）' : ''} / 防御 ${sp.defense}`;
      lines.push({
        cat: `新鋭航空機（${catLabel}）`,
        label: sp.name,
        detail: `速度 ${sp.speedKt}kt / 行動半径 ${sp.rangeNm}nm / ${atkInfo}（${sp.traitLabel}）`,
        isUpgrade: true
      });
    });

    const extraReqGround = Array.from(new Set(groundCatalog.filter((c) => c.owner === side && c.reqTech === node.key).map((c) => c.weaponKey)));
    extraReqGround.forEach((wk) => {
      const wp = groundTypes[wk];
      if (!wp) return;
      badges.push(`[兵] ${wp.name}`);
      lines.push({
        cat: '陸軍工廠生産解禁',
        label: wp.name,
        detail: wp.note || '陸軍工廠にて新規量産が可能になります',
        isUpgrade: true
      });
    });

    if (ef.torpedoKey) {
      const tv = torpProfiles[ef.torpedoKey];
      badges.push(`[魚雷] 魚雷: ${tv?.short || ef.torpedoKey}`);
      lines.push({
        cat: '航空魚雷開発',
        label: tv?.name || ef.torpedoKey,
        detail: tv ? `威力 ×${tv.powerMul.toFixed(2)} / 貫通 ×${tv.penMul.toFixed(2)} / 命中 ×${tv.hitMul.toFixed(2)}（${tv.detail}）` : '新型航空魚雷を標準配備に解禁',
        isUpgrade: true
      });
    }

    if (ef.subTorpFix) {
      badges.push('[改修] Mk14魚雷不具合解消');
      lines.push({
        cat: '潜水艦兵装改良',
        label: 'Mk14潜水艦魚雷の磁気信管・深度調整完了',
        detail: '米潜水艦の魚雷命中時に発生していた48%の不発・早期爆発不具合を完全に解消',
        isUpgrade: true
      });
    }
    if (ef.nukeUnlocked) {
      badges.push(atomicBombSealed() ? '[核] 原子爆弾（封印中）' : '[核] 原子爆弾実戦配備');
      lines.push({ cat: '戦略決戦兵器', label: atomicBombSealed() ? '原子爆弾研究（封印中）' : '原子爆弾（核兵器）開発完了', detail: atomicBombSealed() ? '技術ツリーの研究のみ可能。生産・配備・実戦使用は封印中です' : '戦略最終段階における決戦兵器能力を解禁', isUpgrade: true });
    }
    appendStatEffectDetails({ ...ctx, ef: node.effect || {} });
  }

  function appendStatEffectDetails(ctx) {
    const { badges, lines, curTb, isUnlocked, ef } = ctx;
    Object.entries(TECH_STAT_META).forEach(([statKey, meta]) => {
      const val = ef[statKey];
      if (!val) return;
      const curVal = curTb[statKey] || (meta.kind === 'pctMul' ? 1 : 0);
      if (meta.kind === 'pctMul') {
        const addPct = Math.round((val - 1) * 100);
        const curPct = Math.round((curVal - 1) * 100);
        const isBetter = val > curVal;
        badges.push(`[工] ${meta.label} +${addPct}%`);
        lines.push({
          cat: meta.group,
          label: `${meta.label} +${addPct}%`,
          detail: isUnlocked
            ? `適用中（現在 +${curPct}%）`
            : isBetter
              ? `現在 +${curPct}% → 習得後 +${addPct}% に上昇`
              : `現在すでに上位技術（+${curPct}%）適用中のため現行値を維持`,
          isUpgrade: isBetter || isUnlocked
        });
      } else if (meta.kind === 'nm') {
        const isBetter = val > curVal;
        badges.push(`[電探] ${meta.label} ${val}nm`);
        lines.push({
          cat: meta.group,
          label: `${meta.label} ${val}nm`,
          detail: isUnlocked
            ? `適用中（全戦闘艦の最小測距保証 ${curVal}nm）`
            : isBetter
              ? `電探未搭載の旧式艦を含む全戦闘艦に最低 ${val}nm の探知能力を付与（現在 ${curVal}nm）`
              : `現在すでに ${curVal}nm 適用中のため現行値を維持`,
          isUpgrade: isBetter || isUnlocked
        });
      } else if (meta.kind === 'pctAdd') {
        const addPct = Math.round(val * 100);
        const curPct = Math.round(curVal * 100);
        const isBetter = val > curVal;
        badges.push(`[通信] ${meta.label} +${addPct}%`);
        lines.push({
          cat: meta.group,
          label: `${meta.label} +${addPct}%`,
          detail: isUnlocked
            ? `適用中（現在 +${curPct}%）`
            : isBetter
              ? `現在 +${curPct}% → 習得後 +${addPct}% に向上`
              : `現在すでに +${curPct}% 適用中のため現行値を維持`,
          isUpgrade: isBetter || isUnlocked
        });
      }
    });
  }

  function getNodeEffectDetails(node, side = 'JP', factionState = null) {
    if (!node) return { badges: [], lines: [], exclusiveNames: [], leadsToNames: [] };
    const baseSide = getTreeBaseSide(side);
    const allNodes = [...(TECH_TREE_DEFS[baseSide] || []), ...(DOCTRINE_TREE_DEFS[baseSide] || [])];
    const shipClasses = global.SolomonShips?.SHIP_CLASSES || {};
    const roleDefs = global.SolomonShips?.SHIP_ROLE_DEFS || {};
    const formations = global.SolomonShips?.FLEET_FORMATIONS || {};
    const airTypes = global.SolomonAircraft?.AIRCRAFT_TYPES || {};
    const groundTypes = global.SolomonGround?.GROUND_WEAPON_TYPES || {};
    const torpProfiles = global.SolomonAircraft?.TORPEDO_PROFILES?.[baseSide]?.variants || {};
    const buildCatalog = global.SolomonStrategicWorld?.SHIP_BUILD_CATALOG || [];
    const airCatalog = global.SolomonStrategicWorld?.AIRCRAFT_BUILD_CATALOG || [];
    const groundCatalog = global.SolomonStrategicWorld?.GROUND_BUILD_CATALOG || [];

    const badges = [];
    const lines = [];
    const curTb = factionState?.techBonuses || {};
    const isUnlocked = node.nodeType === 'doctrine'
      ? (factionState?.unlockedDoctrines || []).includes(node.key)
      : (factionState?.unlockedTechs || []).includes(node.key);

    const appendHullUnlockDetails = (hullList) => {
      hullList.forEach((hk) => {
        const sc = shipClasses[hk];
        const catEntry = buildCatalog.find((c) => c.classKey === hk);
        if (!sc) {
          badges.push(`[艦] 新艦型: ${hk}`);
          return;
        }
        const roleLabel = roleDefs[sc.role]?.short || sc.role;
        badges.push(`[艦] ${sc.name}`);
        let specText = `最大速力 ${sc.maxKt}kt / 対空 ${sc.aa} / 予備浮力 ${sc.buoyancy}`;
        if (['CV', 'CVL', 'CVE'].includes(sc.role)) specText = `搭載機 ${sc.airCap}機 / 最大速力 ${sc.maxKt}kt / 対空 ${sc.aa}`;
        else if (sc.role === 'SS') specText = `水上${sc.maxKt}kt・潜航${sc.subCruiseKt || 7}kt / 魚雷${sc.torpCount || 0}本${sc.airCap > 0 ? ` / 搭載機${sc.airCap}機` : ''}`;
        else if (sc.gunPower > 0) specText = `${sc.armament?.main || `砲撃${sc.gunPower}`} / 最大速力 ${sc.maxKt}kt / 対空 ${sc.aa}`;

        let buildText = '【造船工廠での新規建造解禁】';
        if (catEntry) {
          const rc = catEntry.resourceCost;
          buildText = rc
            ? `【造船工廠解禁：工期${catEntry.buildDays}日・鉄鋼${rc.iron}/重油${rc.heavyOil}/弾薬${rc.ammo}/セメ${rc.cement}】`
            : `【造船工廠解禁：工期${catEntry.buildDays}日・燃${catEntry.cost.fuel}/弾${catEntry.cost.ammo}/セ${catEntry.cost.cement}】`;
        }
        lines.push({
          cat: `新造艦設計（${roleLabel}）`,
          label: sc.name,
          detail: `${specText} ${buildText}`,
          isUpgrade: true
        });
      });
    };

    if (node.foundation || (['naval', 'army', 'air'].includes(node.tab) && !isWeaponNode(node))) badges.push('[基礎] 基礎技術');
    const detailsCtx = { node, side, factionState, badges, lines, curTb, isUnlocked, formations, roleDefs, appendHullUnlockDetails, buildCatalog, airCatalog, groundCatalog, airTypes, groundTypes, torpProfiles };
    if (node.nodeType === 'doctrine') appendDoctrineEffectDetails(detailsCtx);
    else appendTechEffectDetails(detailsCtx);

    const exclusiveNames = (node.mutuallyExclusive || [])
      .map((ek) => allNodes.find((x) => x.key === ek)?.name)
      .filter(Boolean);

    const leadsToNames = allNodes
      .filter((x) => Array.isArray(x.prereq) && x.prereq.includes(node.key))
      .map((x) => x.name);

    if (!badges.length && leadsToNames.length) {
      badges.push(`[前提] 後続技術 ${leadsToNames.length}件の前提`);
    }
    if (!lines.length) {
      const tabLabel = TREE_TABS.find((t) => t.key === node.tab)?.label || '兵器開発';
      lines.push({
        cat: '前提技術',
        label: node.name,
        detail: leadsToNames.length
          ? `後続技術「${leadsToNames.slice(0, 3).join('・')}」${leadsToNames.length > 3 ? `ほか${leadsToNames.length - 3}件` : ''}の前提です。兵器の解禁は兵器開発タブ（${tabLabel}）の後続の開発項目を確認してください。`
          : `基礎研究です。兵器の解禁は兵器開発タブ（${tabLabel}）を確認してください。`,
        isUpgrade: false
      });
    }

    const unlockedItems = [...(node.effect?.unlockAir || []), ...(node.effect?.unlockUnits || []), ...(node.effect?.unlockHulls || [])];
    const lineageNames = Object.entries(WEAPON_LINEAGES)
      .filter(([, items]) => items.some((it) => unlockedItems.includes(it)))
      .map(([name, items]) => `${name}: ${items.join(' → ')}`);
    return { badges, lines, exclusiveNames, leadsToNames, lineageNames };
  }

  function getFactionActiveSummary(factionState, side = 'JP') {
    if (!factionState) return [];
    const baseSide = getTreeBaseSide(side);
    const tb = factionState.techBonuses || {};
    const doc = factionState.doctrine || {};
    const torpProfiles = global.SolomonAircraft?.TORPEDO_PROFILES?.[baseSide]?.variants || {};
    const items = [];

    const maxSlots = getMaxResearchSlots(factionState, side);
    items.push({ label: '同時研究枠', value: `${(factionState.activeResearchKeys || []).length}/${maxSlots}枠` });

    const torpSpec = torpProfiles[factionState.torpedoKey || tb.torpedoKey];
    if (torpSpec) items.push({ label: '配備航空魚雷', value: torpSpec.short });

    const fmtPct = (v) => `+${Math.round(((v || 1) - 1) * 100)}%`;
    if ((tb.buildSpeedMul || 1) > 1) items.push({ label: '建艦速度', value: fmtPct(tb.buildSpeedMul) });
    if ((tb.industryProdMul || 1) > 1) items.push({ label: '資源生産', value: fmtPct(tb.industryProdMul) });
    if ((tb.shipAaMul || 1) > 1 || (tb.shipAswMul || 1) > 1) {
      items.push({ label: '艦艇対空/対潜', value: `${fmtPct(tb.shipAaMul)} / ${fmtPct(tb.shipAswMul)}` });
    }
    if ((tb.shipAaMulVt || 1) > 1) {
      items.push({ label: 'VT信管対応艦対空', value: fmtPct(tb.shipAaMulVt) });
    }
    if ((tb.surfaceRadarBonusNm || 0) > 0 || (tb.airRadarBonusNm || 0) > 0) {
      items.push({ label: '艦載電探保証', value: `水上${tb.surfaceRadarBonusNm || 0}nm・対空${tb.airRadarBonusNm || 0}nm` });
    }
    if ((tb.airRangeMul || 1) > 1 || (tb.airEvasionMul || 1) > 1 || (tb.airSurvivabilityMul || 1) > 1) {
      items.push({ label: '航空航続/回避/生残', value: `${fmtPct(tb.airRangeMul)}/${fmtPct(tb.airEvasionMul)}/${fmtPct(tb.airSurvivabilityMul)}` });
    }
    if ((tb.groundAttackMul || 1) > 1 || (tb.groundDefenseMul || 1) > 1) {
      items.push({ label: '陸戦攻/防', value: `${fmtPct(tb.groundAttackMul)} / ${fmtPct(tb.groundDefenseMul)}` });
    }
    if ((doc.maxSubmarines || 1) > 1) items.push({ label: '潜水隊編成上限', value: `${doc.maxSubmarines}隻` });
    const rd = factionState.reconDoctrine || doc.recon;
    if (rd) items.push({ label: '偵察ドクトリン', value: `第${rd.stage || 1}段階 ${rd.stageLabel || '初期索敵'}（索敵線最大${5 + (rd.maxLinesBonus || 0) + (rd.floatplaneSearch ? 1 : 0)}線${rd.floatplaneSearch ? '・水偵艦隊含む' : ''}${rd.twoStageSearch ? '・二波索敵可' : ''}${rd.nightRecon ? '・夜間索敵可' : ''}）` });
    const fbMax = Math.max(1, ...Object.values(doc.formationBonuses || {}).flatMap((b) => Object.values(b || {})));
    if (fbMax > 1) items.push({ label: '戦訓陣形補正', value: `最大${fmtPct(fbMax)}` });
    if (doc.amphibPrep) items.push({ label: '上陸準備', value: `効率×${(doc.amphibPrep.efficiencyMul || 1).toFixed(2)}・掃海${Math.round((doc.amphibPrep.mineClearProb || 0) * 100)}%` });
    if ((doc.radarFirstStrikeProb || 0) > (DOCTRINE_BALANCE.baseRadarFirstStrikeProb[baseSide] ?? 0.05)) items.push({ label: '夜間電探先制', value: `${Math.round(doc.radarFirstStrikeProb * 100)}%` });
    if (tb.nukeUnlocked) items.push({ label: '決戦兵器', value: '原子爆弾配備済' });
    else if (tb.nukeSealed) items.push({ label: '決戦兵器', value: '原子爆弾は封印中（研究のみ）' });

    return items;
  }

  function unlockDoctrineByPlayer(factionState, side, docKey, eraYear = 1942) {
    if (!factionState) return { ok: false, reason: '陣営データが見つかりません。' };
    const baseSide = getTreeBaseSide(side);
    ensureFactionProgression(factionState, side, eraYear);
    const node = (DOCTRINE_TREE_DEFS[baseSide] || []).find((d) => d.key === docKey);
    if (!node) return { ok: false, reason: '指定された戦訓ドクトリンが見つかりません。' };
    if (factionState.unlockedDoctrines.includes(docKey)) return { ok: false, reason: 'すでに確立済みの戦訓ドクトリンです。' };
    if (isNodeLockedByExclusion(factionState, node)) return { ok: false, reason: '排他分岐の反対側ルートをすでに選択済みのためロックされています。' };
    if (eraYear < node.minYear) return { ok: false, reason: `${node.minYear}年以降に開放される戦訓です（現在${eraYear}年）。` };
    if ((node.prereq || []).some((pk) => !factionState.unlockedDoctrines.includes(pk))) return { ok: false, reason: '前提となる戦訓ドクトリンが未確立です。' };
    if ((factionState.doctrinePoints || 0) < node.costPts) {
      return { ok: false, reason: `戦訓ポイントが不足しています（必要: ${node.costPts}pt / 所持: ${Math.floor(factionState.doctrinePoints || 0)}pt）。` };
    }

    factionState.doctrinePoints = Math.max(0, Number((factionState.doctrinePoints - node.costPts).toFixed(2)));
    factionState.unlockedDoctrines.push(docKey);
    recalculateFactionModifiers(factionState, side);
    return { ok: true, node };
  }

  function isTorpedoUnlocked(factionState, side, torpKey) {
    const baseSide = getTreeBaseSide(side);
    const defaultTorpKey = baseSide === 'JP' ? 'type91_mod1' : 'mk13_early';
    if (torpKey === defaultTorpKey) return true;
    return (TECH_TREE_DEFS[baseSide] || []).some((n) => n.effect?.torpedoKey === torpKey && (factionState?.unlockedTechs || []).includes(n.key));
  }

  function setManualTorpedoType(factionState, side, torpKey) {
    if (!factionState) return { ok: false, reason: '陣営データが見つかりません。' };
    const profiles = global.SolomonAircraft?.TORPEDO_PROFILES?.[getTreeBaseSide(side)];
    if (!profiles?.variants?.[torpKey]) return { ok: false, reason: '指定された魚雷種別が見つかりません。' };
    if (!isTorpedoUnlocked(factionState, side, torpKey)) return { ok: false, reason: '未開発の航空魚雷は配備できません。先に兵器開発で実用化してください。' };
    factionState.manualTorpedoKey = torpKey;
    recalculateFactionModifiers(factionState, side);
    return { ok: true, spec: profiles.variants[torpKey] };
  }

  function toggleResearchFocus(factionState, side, techKey, eraYear = 1942) {
    if (!factionState) return { ok: false, reason: '陣営データが見つかりません。' };
    const baseSide = getTreeBaseSide(side);
    ensureFactionProgression(factionState, side, eraYear);
    const cur = new Set(factionState.activeResearchKeys || []);
    if (cur.has(techKey)) {
      cur.delete(techKey);
      factionState.activeResearchKeys = Array.from(cur);
      return { ok: true, activeResearchKeys: factionState.activeResearchKeys };
    }
    const maxSlots = getMaxResearchSlots(factionState, side);
    if (cur.size >= maxSlots) {
      return { ok: false, reason: `同時研究枠（最大${maxSlots}枠）が満杯です。先に進行中の研究を解除してください。` };
    }
    const n = (TECH_TREE_DEFS[baseSide] || []).find((t) => t.key === techKey);
    if (n?.effect?.nukeUnlocked && !NUKE_ALLOWED_SIDES.includes(side)) {
      return { ok: false, reason: '原子爆弾研究は日米英独伊のみ実施できます。' };
    }
    if (!n || factionState.unlockedTechs.includes(techKey) || isNodeLockedByExclusion(factionState, n) || eraYear < n.minYear || (n.prereq || []).some((pk) => !factionState.unlockedTechs.includes(pk))) {
      return { ok: false, reason: '年代または前提条件を満たしていないため研究開始できません。' };
    }
    const activeExclusive = (n.mutuallyExclusive || []).find((ex) => cur.has(ex));
    if (activeExclusive) {
      const exName = (TECH_TREE_DEFS[baseSide] || []).find((t) => t.key === activeExclusive)?.name || activeExclusive;
      return { ok: false, reason: `排他分岐の反対側「${exName}」を研究中のため、同時に研究開始できません。` };
    }
    cur.add(techKey);
    factionState.activeResearchKeys = Array.from(cur);
    return { ok: true, activeResearchKeys: factionState.activeResearchKeys };
  }

  // 15物資対応：基地訓練時の燃料減算を内訳（avgas / diesel / heavyOil）へ反映し合算値を同期する
  function consumeBaseTrainingFuel(base, amount) {
    if (!base || amount <= 0) return;
    if (typeof base.avgas === 'number' || typeof base.diesel === 'number' || typeof base.heavyOil === 'number') {
      const hasAir = Object.values(base.airUnits || {}).some((c) => (c || 0) > 0);
      let rem = amount;
      const takeFrom = (key) => {
        if (rem <= 0 || typeof base[key] !== 'number' || base[key] <= 0) return;
        const d = Math.min(base[key], rem);
        base[key] -= d;
        rem -= d;
      };
      if (hasAir) { takeFrom('avgas'); takeFrom('diesel'); takeFrom('heavyOil'); }
      else { takeFrom('diesel'); takeFrom('heavyOil'); takeFrom('avgas'); }
      base.fuel = Math.max(0, (base.fuel || 0) - (amount - rem));
      global.SolomonLogistics?.syncBaseFuelTotal?.(base);
    } else {
      base.fuel = Math.max(0, (base.fuel || 0) - amount);
    }
  }

  const TRAIN_COOLDOWN_TURNS = 5;
  const MAX_TRAINING_DOC_POINTS = 60;

  function getUnitTrainingStatus(strategicState, sourceType, unitId) {
    if (!strategicState) return { canTrain: false, reason: 'この操作は現在実行できません。', btnLabel: '訓練不可' };
    const turn = strategicState.currentTurn || 1, side = strategicState.playerSide || 'JP', fState = strategicState.factions?.[side];
    if (!fState) return { canTrain: false, reason: '陣営データが見つかりません。', btnLabel: '訓練不可' };
    ensureFactionProgression(fState, side, strategicState.eraYear || 1935);

    const earnedByDrill = fState.trainingDoctrinePointsEarned || 0;
    if (earnedByDrill >= MAX_TRAINING_DOC_POINTS) {
      return {
        canTrain: false,
        reason: `演習による戦訓獲得上限（累計${MAX_TRAINING_DOC_POINTS}pt）に達しています（以降は実戦・歴史イベントで獲得してください）。`,
        btnLabel: `演習上限到達(${MAX_TRAINING_DOC_POINTS}pt)`
      };
    }

    if (sourceType === 'fleet') {
      const fleet = (strategicState.fleets || []).find((f) => f.id === unitId && f.owner === side);
      const alive = (fleet?.ships || []).filter((sh) => !sh.sunk);
      if (!fleet || !alive.length) return { canTrain: false, reason: '稼働艦が存在しないため訓練を実施できません。', btnLabel: '艦艇不在' };
      const lastTurn = fleet.trainedTurn || 0;
      if (lastTurn > 0 && (turn - lastTurn) < TRAIN_COOLDOWN_TURNS) {
        const remT = TRAIN_COOLDOWN_TURNS - (turn - lastTurn);
        return { canTrain: false, reason: `${fleet.short}は演習後の整備期間中です（あと${remT}ターン／${remT * 3}日後に再実施可能）。`, btnLabel: `整備中(残${remT}T)` };
      }
      if (alive.some((sh) => sh.refitJob || sh.repairJob)) {
        return { canTrain: false, reason: '改装・修理入渠中の艦艇が含まれるため演習に出動できません。', btnLabel: '入渠中不可' };
      }
      if (alive.length < 3) {
        return { canTrain: false, reason: '艦隊演習には稼働艦3隻以上の編成が必要です。', btnLabel: '艦数不足(3隻〜)' };
      }
      return {
        canTrain: true,
        btnLabel: `艦隊演習（戦訓獲得・残枠${MAX_TRAINING_DOC_POINTS - earnedByDrill}pt）`
      };
    }

    if (sourceType === 'base') {
      const base = (strategicState.bases || []).find((b) => b.id === unitId);
      if (!base) return { canTrain: false, reason: '対象拠点が見つかりません。', btnLabel: '拠点不在' };
      // 同盟国資産方針: 基地訓練は自国拠点のみ（同盟国拠点の訓練は同盟国AIが担当）
      if (base.owner !== side) return { canTrain: false, reason: `${base.short}は同盟国の拠点です。基地・航空訓練は同盟国が担当します。`, btnLabel: '同盟国運用' };
      const lastTurn = base.trainedTurn || 0;
      if (lastTurn > 0 && (turn - lastTurn) < TRAIN_COOLDOWN_TURNS) {
        const remT = TRAIN_COOLDOWN_TURNS - (turn - lastTurn);
        return { canTrain: false, reason: `${base.short}は演習後の整備期間中です（あと${remT}ターン／${remT * 3}日後に再実施可能）。`, btnLabel: `整備中(残${remT}T)` };
      }
      const totalAir = Object.values(base.airUnits || {}).reduce((a, c) => a + (c || 0), 0);
      const totalMen = (base.groundUnits || []).filter((u) => u.owner === side).reduce((a, u) => a + (u.manpower || 0), 0);
      if (totalAir < 12 && totalMen < 1000) {
        return { canTrain: false, reason: `${base.short}には演習規模を満たす戦力（航空機12機以上または駐留部隊1,000名以上）が配備されていません。`, btnLabel: '兵力不足(12機/千名〜)' };
      }
      return {
        canTrain: true,
        btnLabel: `基地・航空訓練（戦訓獲得・残枠${MAX_TRAINING_DOC_POINTS - earnedByDrill}pt）`
      };
    }
    return { canTrain: false, reason: '不明な訓練対象種別です。', btnLabel: '訓練不可' };
  }

  function executeUnitTraining(strategicState, sourceType, unitId) {
    const status = getUnitTrainingStatus(strategicState, sourceType, unitId);
    if (!status.canTrain) return { ok: false, reason: status.reason };

    const turn = strategicState.currentTurn || 1, side = strategicState.playerSide || 'JP', fState = strategicState.factions[side];
    const remCap = Math.max(0, MAX_TRAINING_DOC_POINTS - (fState.trainingDoctrinePointsEarned || 0));

    if (sourceType === 'fleet') {
      const fleet = (strategicState.fleets || []).find((f) => f.id === unitId && f.owner === side);
      const alive = (fleet.ships || []).filter((sh) => !sh.sunk);
      const fuelCost = Math.max(45, alive.length * 20), ammoPctCost = Math.min(15, Math.max(5, Math.round(alive.length * 1.2)));
      if ((fleet.fuel || 0) < fuelCost) return { ok: false, reason: `訓練に必要な燃料が不足しています（必要: ${fuelCost} / 現在: ${Math.round(fleet.fuel || 0)}）。` };
      if ((fleet.ammoPct ?? 100) < ammoPctCost + 10) return { ok: false, reason: `演習弾薬が不足しています（現在弾薬: ${fleet.ammoPct ?? 100}%）。` };

      fleet.fuel = Math.max(0, Math.round((fleet.fuel || 0) - fuelCost));
      fleet.ammoPct = Math.max(0, (fleet.ammoPct ?? 100) - ammoPctCost);
      fleet.trainedTurn = turn;
      const rawPts = alive.length >= 8 ? 2 : 1;
      const gainedPts = Math.min(remCap, rawPts);
      fState.doctrinePoints = Number(((fState.doctrinePoints || 0) + gainedPts).toFixed(2));
      fState.trainingDoctrinePointsEarned = Number(((fState.trainingDoctrinePointsEarned || 0) + gainedPts).toFixed(2));
      return {
        ok: true, gainedPts,
        summary: `【艦隊演習実施】${fleet.short}（${alive.length}隻）が砲雷撃・艦隊運動演習を実施（燃料-${fuelCost}・弾薬-${ammoPctCost}%／戦訓ポイント +${gainedPts}pt 獲得・演習累計 ${fState.trainingDoctrinePointsEarned}/${MAX_TRAINING_DOC_POINTS}pt）。`
      };
    }

    if (sourceType === 'base') {
      const base = (strategicState.bases || []).find((b) => b.id === unitId && b.owner === side);
      if (!base) return { ok: false, reason: '同盟国の拠点では基地・航空訓練を実施できません（同盟国が担当します）。' };
      const totalAir = Object.values(base.airUnits || {}).reduce((a, c) => a + (c || 0), 0);
      const totalMen = (base.groundUnits || []).filter((u) => u.owner === side).reduce((a, u) => a + (u.manpower || 0), 0);
      const fuelCost = Math.max(40, Math.round(totalAir * 2.5 + totalMen * 0.018)), ammoCost = Math.max(35, Math.round(totalAir * 2.8 + totalMen * 0.022));
      if ((base.fuel || 0) < fuelCost || (base.ammo || 0) < ammoCost) return { ok: false, reason: `${base.short}の訓練用備蓄が不足しています（必要: 燃料${fuelCost}・弾薬${ammoCost}）。` };

      consumeBaseTrainingFuel(base, fuelCost);
      base.ammo -= ammoCost;
      base.trainedTurn = turn;
      const rawPts = (totalAir >= 24 && totalMen >= 1500) || totalAir >= 36 || totalMen >= 3000 ? 2 : 1;
      const gainedPts = Math.min(remCap, rawPts);
      fState.doctrinePoints = Number(((fState.doctrinePoints || 0) + gainedPts).toFixed(2));
      fState.trainingDoctrinePointsEarned = Number(((fState.trainingDoctrinePointsEarned || 0) + gainedPts).toFixed(2));
      const drillLabel = totalAir >= 12 && totalMen >= 1000 ? '航空隊爆撃演習・地上部隊水際演習' : totalAir >= 12 ? '基地航空隊 雷爆撃・編隊訓練' : '駐留部隊 陣地防御・上陸演習';
      return {
        ok: true, gainedPts,
        summary: `【基地訓練実施】${base.short}にて${drillLabel}を実施（燃料-${fuelCost}・弾薬-${ammoCost}／戦訓ポイント +${gainedPts}pt 獲得・演習累計 ${fState.trainingDoctrinePointsEarned}/${MAX_TRAINING_DOC_POINTS}pt）。`
      };
    }
    return { ok: false, reason: '不明な訓練対象種別です。' };
  }

  const LEADS_TO_COUNT = {};
  ['JP', 'US'].forEach((bs) => {
    LEADS_TO_COUNT[bs] = {};
    (TECH_TREE_DEFS[bs] || []).forEach((n) => (n.prereq || []).forEach((pk) => {
      LEADS_TO_COUNT[bs][pk] = (LEADS_TO_COUNT[bs][pk] || 0) + 1;
    }));
  });
  const NUKE_ANCESTORS = {};
  ['JP', 'US'].forEach((bs) => {
    const byKey = new Map((TECH_TREE_DEFS[bs] || []).map((n) => [n.key, n]));
    const set = new Set();
    const visit = (k) => { (byKey.get(k)?.prereq || []).forEach((pk) => { if (!set.has(pk)) { set.add(pk); visit(pk); } }); };
    (TECH_TREE_DEFS[bs] || []).filter((n) => n.effect?.nukeUnlocked).forEach((n) => visit(n.key));
    NUKE_ANCESTORS[bs] = set;
  });
  const CORE_WEAPON_NODES = new Set([
  'jp_wpn_zero_11', 'jp_wpn_zero_21', 'jp_wpn_zero_52', 'jp_wpn_val', 'jp_wpn_kate', 'jp_wpn_betty',
  'jp_wpn_ki27', 'jp_wpn_ki43', 'jp_wpn_ki84', 'jp_wpn_shidenkai', 'jp_wpn_a7m', 'jp_wpn_b7a',
  'jp_wpn_chiha', 'jp_wpn_soryu', 'jp_wpn_shimakaze',
  'us_wpn_f4f3', 'us_wpn_f4f4', 'us_wpn_f6f3', 'us_wpn_f6f5', 'us_wpn_f4u1', 'us_wpn_f4u1d', 'us_wpn_f8f',
  'us_wpn_sbd3', 'us_wpn_sbd5', 'us_wpn_sb2c', 'us_wpn_tbf',
  'us_wpn_b17e', 'us_wpn_b17g', 'us_wpn_b29', 'us_wpn_p51b', 'us_wpn_p51d',
  'us_wpn_sherman', 'us_wpn_m4a3_76', 'us_wpn_cleveland', 'us_wpn_baltimore'
  ]);
  // 優先路線の将来価値伝播: 子孫に基幹兵器を多く抱えるノード（路線ノード等）を評価する
  const CORE_DESCENDANTS = {};
  ['JP', 'US'].forEach((bs) => {
  const children = {};
  (TECH_TREE_DEFS[bs] || []).forEach((n) => (n.prereq || []).forEach((pk) => { (children[pk] = children[pk] || []).push(n.key);}));
  const memo = {};
  const countCore = (k, seen) => {
  if (memo[k]!== undefined) return memo[k];
  if (seen.has(k)) return 0;
  seen.add(k);
  let total = 0;
  (children[k] || []).forEach((c) => { total += (CORE_WEAPON_NODES.has(c)? 1: 0) + countCore(c, seen);});
  seen.delete(k);
  memo[k] = total;
  return total;
  };
  CORE_DESCENDANTS[bs] = {};
  (TECH_TREE_DEFS[bs] || []).forEach((n) => { CORE_DESCENDANTS[bs][n.key] = countCore(n.key, new Set());});
  });
  function scoreAiTechNode(node, baseSide, fState = null, eraYear = 1942, side = baseSide) {
    const isWeapon = String(node.tab || '').startsWith('weapon_') || isWeaponNode(node);
    let score = 100 - (node.tier || 0) * (isWeapon ? 2 : 6);
    const ef = node.effect || {};
    if (ef.researchSlotsBonus) score += 45;
    if (ef.industryProdMul || ef.buildSpeedMul) score += 30;
    if (ef.surfaceRadarBonusNm || ef.airRadarBonusNm) score += 35;
    if (ef.recon) score += 30;
    if (ef.groundAttackMul || ef.groundDefenseMul) score += 34; // 陸軍基礎の飢餓解消
    if (ef.baseAaMul || ef.shipAaMul || ef.shipAaMulVt) score += 34; // 防空基礎
    if (ef.shipAswMul || ef.aswMul) score += 36; // 対潜基礎
    if (ef.airAttackMul || ef.airDefenseMul || ef.navalAttackMul || ef.navalDefenseMul) score += 28;
    if (ef.supplyMul || ef.logisticsMul || ef.moraleMul || ef.trainingMul) score += 24;
    if (ef.subTorpFix || ef.torpedoKey) score += 32;
    if (Array.isArray(ef.unlockAir) && ef.unlockAir.length) score += 38;
    if (Array.isArray(ef.unlockUnits) && ef.unlockUnits.length) score += 38;
    if (Array.isArray(ef.unlockHulls) && ef.unlockHulls.length) score += 38;
    if (ef.nukeUnlocked && NUKE_ALLOWED_SIDES.includes(side) && !atomicBombSealed()) score += 500;
    if (!atomicBombSealed() && NUKE_ALLOWED_SIDES.includes(side) && NUKE_ANCESTORS[baseSide]?.has(node.key)) score += 130; // 原爆前提チェーンを途切れさせない
    if (ef.modKit) score += 8; // if改修キットは史実基幹兵器より優先しない
    // 史実基幹兵器（零戦・九九艦爆・九七艦攻・隼・F6F・SBD・B-29・シャーマン等）を優先
    if (CORE_WEAPON_NODES.has(node.key)) score += 110; // 400件追加後も基幹兵器が派生型に押しのけられないよう強化（2026-12-16監査）
    if (isWeapon) score += 42;
    score += Math.min(48, (LEADS_TO_COUNT[baseSide]?.[node.key] || 0) * 10); // 後続の将来価値を伝播
    score += Math.min(90, (CORE_DESCENDANTS[baseSide]?.[node.key] || 0) * 22); // 優先路線→基幹後継型の価値伝播
    // 派生型・基幹後継型の遅れは強く拾う（短期開発が何年も後回しにならないよう）
    const isDerivative = CORE_WEAPON_NODES.has(node.key) || (node.requiredDays || 999) <= 210;
    score += Math.min(isDerivative? 110: 80, Math.max(0, eraYear - (node.minYear || eraYear)) * (isDerivative? 16: 10));
    score += Math.max(0, 30 - (node.requiredDays || 300) / 30); // 派生型など短期開発を拾う
    const progress = fState?.techProgress?.[node.key] || 0;
    if (progress > 0) score += 25 + Math.min(35, (progress / Math.max(1, node.requiredDays || 1)) * 45); // 継続ボーナス
    if ((fState?.activeResearchKeys || []).includes(node.key)) score += 30;
    if (baseSide === 'US' && node.key === 'us_air_usaaf_priority') score -= 18;
    if (baseSide === 'JP' && node.key === 'jp_doc_wolfpack') score -= 15;
    return score;
  }

  function advanceFactionResearchAndDoctrine(battleState, elapsedDays = 1, isAI = true) {
    const logs = [];
    if (!battleState || elapsedDays <= 0 || battleState.mode !== 'strategic') return logs;
    const eraYear = battleState.eraYear || 1942, playerSide = battleState.playerSide || 'JP';
    const allFactions = global.SolomonLogistics?.ALL_FACTIONS || global.SolomonConstants.ALL_FACTIONS;

    allFactions.forEach((side) => {
      if ((isAI && side === playerSide) || (!isAI && side !== playerSide)) return;
      const fState = battleState.factions?.[side];
      if (!fState) return;
      const baseSide = getTreeBaseSide(side);
      ensureFactionProgression(fState, side, eraYear);

      const maxSlots = getMaxResearchSlots(fState, side);
      // 独伊への技術協力要請（第3段階）: プレイヤーの研究だけ小幅に速くなる。
      // 遠距離のため合計+8%で頭打ち（柳作戦型の限られた技術交流）。
      const allyTechMul = side === playerSide
        ? 1 + Math.min(0.08, 0.03 * (global.SolomonHistorical?.allyRequestEffect?.(battleState, 'DE', 'technology') || 0)
          + 0.015 * (global.SolomonHistorical?.allyRequestEffect?.(battleState, 'IT', 'technology') || 0))
        : 1;
      const effMul = researchEraMul(side, eraYear) * (RESEARCH_SPEED[side] ?? 0.4) * allyTechMul; // AI隠れ加速は廃止し容量は枠・日数で調整
      const availNodes = (TECH_TREE_DEFS[baseSide] || []).filter((n) =>
        !(n.effect?.nukeUnlocked && (!NUKE_ALLOWED_SIDES.includes(side) || atomicBombSealed())) && // 封印中はAI研究枠を原爆に割かない
        !(fState.unlockedTechs || []).includes(n.key) &&
        !isNodeLockedByExclusion(fState, n) &&
        eraYear >= n.minYear &&
        (n.prereq || []).every((pk) => (fState.unlockedTechs || []).includes(pk))
      );

      let targetNodes = [];
      const pickWithoutExclusiveConflict = (sorted) => {
        const picked = [];
        sorted.forEach((n) => {
          if (picked.length >= maxSlots) return;
          if ((n.mutuallyExclusive || []).some((ex) => picked.some((p) => p.key === ex))) return;
          picked.push(n);
        });
        return picked;
      };
      if (isAI) {
        const sorted = availNodes.slice().sort((a, b) => scoreAiTechNode(b, baseSide, fState, eraYear, side) - scoreAiTechNode(a, baseSide, fState, eraYear, side));
        targetNodes = pickWithoutExclusiveConflict(sorted);
        // カテゴリ枠（ソフト）: 2枠以上で基礎技術を最低1枠回す。空き枠へ追加し、
        // 進行中の研究は置換しない（新規に拾った最低位だけ差し替える）。
        if (maxSlots >= 2 && targetNodes.length && targetNodes.every((n) => isWeaponNode(n))) {
        const baseNode = sorted.find((n) =>!isWeaponNode(n) &&!targetNodes.includes(n)
        &&!(n.mutuallyExclusive || []).some((ex) => targetNodes.some((p) => p.key === ex)));
        if (baseNode) {
        if (targetNodes.length < maxSlots) targetNodes.push(baseNode);
        else {
        const prevActive = new Set(fState.researchPrevActiveKeys || []);
        for (let i = targetNodes.length - 1; i >= 0; i--) {
        if (!prevActive.has(targetNodes[i].key) &&!(fState.techProgress?.[targetNodes[i].key] > 0)) {
        targetNodes[i] = baseNode; break;
        }
        }
        }
        }
        }
        fState.activeResearchKeys = targetNodes.map((n) => n.key);
      } else if (Array.isArray(fState.activeResearchKeys) && fState.activeResearchKeys.length > 0) {
        const ordered = fState.activeResearchKeys.map((k) => availNodes.find((n) => n.key === k)).filter(Boolean);
        targetNodes = pickWithoutExclusiveConflict(ordered);
      }

      // 繰越は枠別キュー: 完了枠の超過分は次ターンの新規研究へ1件ずつ加算し、
      // 次ターンに新規指定がなければ失効する（継続研究への流用・上書き消失を防ぐ）。
      const turnNow = battleState.currentTurn || 1;
      const prevActiveKeys = new Set(fState.researchPrevActiveKeys || []);
      const usableCarry = (fState.researchCarryQueue || []).filter((e) => e.forTurn === turnNow)
        .sort((a, b) => (a.slot || 0) - (b.slot || 0));
      fState.researchCarryQueue = [];
      const carryByKey = {};
      targetNodes.filter((n) => !prevActiveKeys.has(n.key)).forEach((n, i) => {
        if (usableCarry[i]) carryByKey[n.key] = Math.min(30, usableCarry[i].days);
      });
      // 1件ずつ排他を再判定する（同ターンに排他両分岐が完了しない）。
      targetNodes.forEach((node, slotIdx) => {
        if (fState.unlockedTechs.includes(node.key) || isNodeLockedByExclusion(fState, node)) {
          fState.activeResearchKeys = (fState.activeResearchKeys || []).filter((k) => k !== node.key);
          return;
        }
        const carry = carryByKey[node.key] || 0;
        const curDays = (fState.techProgress[node.key] || 0) + elapsedDays * effMul + carry;
        fState.techProgress[node.key] = Number(curDays.toFixed(1));
        if (curDays >= node.requiredDays) {
          const overflow = Math.min(30, curDays - node.requiredDays);
          if (overflow > 0) fState.researchCarryQueue.push({ days: Number(overflow.toFixed(1)), forTurn: turnNow + 1, slot: slotIdx });
          fState.unlockedTechs.push(node.key);
          fState.activeResearchKeys = (fState.activeResearchKeys || []).filter((k) => k !== node.key && !(node.mutuallyExclusive || []).includes(k));
          recalculateFactionModifiers(fState, side);
          if (side === playerSide) logs.push(`【技術開発完了】${node.name}の実用化に成功しました（${node.desc}）！`);
        }
      });
      fState.researchPrevActiveKeys = targetNodes.map((n) => n.key);

      if (!isAI) fState.doctrinePoints = Number(((fState.doctrinePoints || 0) + elapsedDays * 0.04).toFixed(2)); // プレイヤーにも定常取得
      if (isAI) {
        fState.doctrinePoints = Number(((fState.doctrinePoints || 0) + elapsedDays * 0.18 * (RESEARCH_SPEED[side] ?? 0.4)).toFixed(2));
        // AI戦訓取得: 序盤10pt級は安い順に取りつつ、高額節目（65pt以上・艦艇解禁）へ
        // 貯蓄する。安い新規ノードの割り込みで節目が押し出されないよう、節目が
        // 取得可能条件を満たして未払いの間は、所持40pt以上で安い戦訓の購入を止める。
        const docCandidates = (DOCTRINE_TREE_DEFS[baseSide] || [])
          .filter((n) =>
            !(fState.unlockedDoctrines || []).includes(n.key) &&
            !isNodeLockedByExclusion(fState, n) &&
            !(side === 'JP' && (n.key === 'jp_doc_wolfpack' || n.key === 'jp_doc_big_gun_decisive')) &&
            eraYear >= n.minYear &&
            (n.prereq || []).every((pk) => (fState.unlockedDoctrines || []).includes(pk))
          );
        const isMilestone = (n) => n.costPts >= 65 || (n.unlockHulls || []).length > 0;
        const affordable = docCandidates.filter((n) => (fState.doctrinePoints || 0) >= n.costPts);
        const savingForMilestone = docCandidates.some((n) => isMilestone(n) && (fState.doctrinePoints || 0) < n.costPts)
          && (fState.doctrinePoints || 0) >= 40
          && !affordable.some(isMilestone);
        // 排他分岐の同点は陣営で割る（米は集中、英豪蘭仏中は分散を優先）。
        const exclusivePref = ['UK', 'AU', 'NL', 'FR', 'CN', 'CCP'].includes(side) ? 'us_doc_dispersed_raids' : 'us_doc_taskforce_multi';
        const nextDoc = savingForMilestone ? null : affordable
          .sort((a, b) => ((isMilestone(b) ? 1 : 0) - (isMilestone(a) ? 1 : 0))
            || ((b.key === exclusivePref ? 1 : 0) - (a.key === exclusivePref ? 1 : 0))
            || (a.costPts - b.costPts) || (a.tier - b.tier) || (a.minYear - b.minYear))[0];
        if (nextDoc) {
          fState.doctrinePoints = Math.max(0, Number((fState.doctrinePoints - nextDoc.costPts).toFixed(2)));
          fState.unlockedDoctrines.push(nextDoc.key);
          recalculateFactionModifiers(fState, side);
        }
      }
    });
    return logs;
  }

  global.SolomonTechTree = {
    TREE_TABS, TECH_TREE_DEFS, DOCTRINE_TREE_DEFS,
    getTreeBaseSide, RESEARCH_SPEED, NUKE_ALLOWED_SIDES, DOCTRINE_BALANCE, industryProdMulOf, isNodeLockedByExclusion, getTreeNodesByTab, getMaxResearchSlots, isWeaponNode, getWeaponStage, WEAPON_LINEAGES, WEAPON_MOD_KITS, applyFieldRefit,
    isItemUnlocked,
    getNodeEffectDetails, getFactionActiveSummary,
    ensureFactionProgression, recalculateFactionModifiers,
    unlockDoctrineByPlayer, setManualTorpedoType, isTorpedoUnlocked, toggleResearchFocus,
    getUnitTrainingStatus, executeUnitTraining, advanceFactionResearchAndDoctrine, };
})(window);