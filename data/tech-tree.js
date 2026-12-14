(function(global) {
  const TREE_TABS = [
    { key: 'weapon_naval', label: '[海兵] 海軍兵器開発', cols: 8, desc: '艦艇・魚雷・決戦兵器の設計→試作→量産（1935〜1948）' },
    { key: 'weapon_army',  label: '[陸兵] 陸軍兵器開発', cols: 8, desc: '戦車・火砲・舟艇・高射砲の設計→試作→量産（1935〜1948）' },
    { key: 'weapon_air',   label: '[空兵] 航空兵器開発', cols: 8, desc: '航空機の派生型系譜・if改修を含む設計→試作→量産（1935〜1948）' },
    { key: 'naval',    label: '[海] 海軍基礎技術',   cols: 8, desc: '造船・電探・対潜など海軍基礎技術（兵器は海軍兵器開発タブ）' },
    { key: 'army',     label: '[陸] 陸軍基礎技術',   cols: 8, desc: '戦車・野戦重砲・要塞沿岸砲・高射砲・上陸用舟艇・機械化設営隊の近代化（1935〜1948）' },
    { key: 'air',      label: '[空] 航空基礎技術', cols: 8, desc: '艦上戦闘機・艦爆・艦攻・陸上攻撃機・飛行艇・噴進機の世代更新（1935〜1948）' },
    { key: 'science',  label: '[科] 科学・工業力ツリー',   cols: 8, desc: '基礎工業力(I〜IV)・民需工業力(I〜IV)・電子工学・レーダー・暗号戦・決戦兵器（1935〜1948）' },
    { key: 'doctrine', label: '[訓] 戦訓ツリー',           cols: 8, desc: '訓練（演習）・実戦・歴史イベントで得た戦訓ポイントによる独自ドクトリン確立' }
  ];

  // [key, name, minYear, requiredDays, tier, col, prereq, mutuallyExclusive, effect, desc]
  const JP_TECH_ROWS = {
    naval: [
      // Tier 0 (1935)
      ['jp_nav_treaty_exit', '条約脱退建艦研究・艦政本部拡張', 1935, 140, 0, 2, [], [], { researchSlotsBonus: 1, buildSpeedMul: 1.05 }, 'ワシントン・ロンドン軍縮条約失効に備えた大型艦艇設計基盤の拡充（研究枠+1・建艦速度+5%）'],
      ['jp_nav_oxygen_torp', '九三式酸素魚雷（艦載61cm）制式化', 1935, 145, 0, 6, [], [], {}, '無航跡・長射程の重雷装水雷戦隊戦力を確立（航空魚雷改二・特殊潜航艇の開発基盤）'],

      // Tier 1 (1936〜1937)
      ['jp_nav_hull_strength', '艦体強度・復原性改善（第四艦隊教訓）', 1936, 155, 1, 0, ['jp_nav_treaty_exit'], [], { buildSpeedMul: 1.08 }, '電気溶接見直しと船体補強による荒天耐性・造船効率向上'],
      ['jp_yamato_design', '大和型超弩級戦艦基本設計（マル三計画）', 1937, 220, 1, 2, ['jp_nav_treaty_exit'], ['jp_nav_cv_mass_plan'], { unlockHulls: ['yamato_bb'] }, '排他分岐（><）：46cm砲搭載の超大型戦艦「大和型」建造計画を承認する大艦巨砲路線'],
      ['jp_nav_cv_mass_plan', '大型正規空母量産・航空優先建艦', 1937, 210, 1, 4, ['jp_nav_treaty_exit'], ['jp_yamato_design'], { unlockHulls: ['shokaku_cv'], buildSpeedMul: 1.14 }, '排他分岐（><）：翔鶴型正規空母の建造を最優先し機動部隊を拡充する航空主兵路線'],
      ['jp_nav_torp_reload', '次発装填装置・九二式四連装発射管量産', 1937, 165, 1, 6, ['jp_nav_oxygen_torp'], [], { buildSpeedMul: 1.06 }, '水雷戦隊の連続雷撃能力と艦隊夜戦火力を標準化'],

      // Tier 2 (1938〜1940)
      ['jp_asw_sonar93', '九三式水中聴音機・探信儀', 1938, 190, 2, 0, ['jp_nav_hull_strength'], [], { shipAswMul: 1.20 }, '駆逐艦・軽巡の潜水艦探知能力を向上'],
      ['jp_nav_shokaku_std', '翔鶴型大型空母設計標準化', 1939, 200, 2, 2, ['jp_yamato_design'], [], { unlockHulls: ['shokaku_cv'] }, '大艦巨砲路線下でも新型正規空母（翔鶴型）の建造を承認'],
      ['jp_nav_taiho_armored', '大鳳型装甲空母・飛行甲板防御設計', 1940, 230, 2, 4, ['jp_nav_cv_mass_plan'], [], { unlockHulls: ['taiho_cv'] }, '急降下爆撃に耐える装甲飛行甲板を備えた重防御正規空母を実用化'],
      ['jp_midget_sub', '特殊潜航艇（甲標的）実戦化', 1940, 195, 2, 5, ['jp_nav_torp_reload'], [], { unlockUnits: ['kohyoteki_ss'] }, '母潜・基地発進による泊地隠密奇襲が可能'],
      ['jp_torp_mod2', '九一式航空魚雷 改二', 1938, 190, 2, 7, ['jp_nav_oxygen_torp'], [], { torpedoKey: 'type91_mod2' }, '安定枠板と浅深度航走機構の完成'],

      // Tier 3 (1940〜1942)
      ['jp_nav_akizuki_plan', '乙型（秋月型）防空駆逐艦設計', 1940, 210, 3, 1, ['jp_asw_sonar93'], [], { unlockHulls: ['akizuki_dd'], shipAaMul: 1.12 }, '長10cm連装高角砲搭載の艦隊防空駆逐艦を実用化'],
      ['jp_nav_unryu_plan', '雲龍型戦時標準空母（改⑤計画）', 1942, 215, 3, 3, ['jp_nav_shokaku_std', 'jp_nav_taiho_armored'], [], { unlockHulls: ['unryu_cv'], buildSpeedMul: 1.18 }, 'ミッドウェー海戦後の急造計画に基づく量産型正規空母'],
      ['jp_nav_type3_dc', '三式爆雷・二式爆雷投射機整備', 1942, 220, 3, 0, ['jp_asw_sonar93'], [], { shipAswMul: 1.34 }, '深深度潜航する米新鋭潜水艦への爆雷攻撃力を強化'],
      ['jp_torp_mod3', '九一式航空魚雷 改三（炸薬増量）', 1941, 235, 3, 7, ['jp_torp_mod2'], [], { torpedoKey: 'type91_mod3' }, '大型艦の装甲帯突破力を強化'],

      // Tier 4 (1943〜1944)
      ['jp_nav_escort_kaibokan', '海防艦量産・船団護衛電探装備標準化', 1943, 230, 4, 0, ['jp_nav_type3_dc'], [], { shipAswMul: 1.44, shipAaMul: 1.18 }, '海上護衛総司令部向けの対潜・対空護衛強化'],
      ['jp_nav_shinano_conv', '改大鳳型・超大型装甲空母群整備', 1943, 270, 4, 3, ['jp_nav_taiho_armored'], [], { unlockHulls: ['shinano_cv'], buildSpeedMul: 1.22 }, '大型船体を転用した超大型航空母艦の建造能力を獲得'],
      ['jp_i400_seiran', '伊400型潜特型（水中空母）建造計画', 1943, 285, 4, 5, ['jp_midget_sub'], [], { unlockUnits: ['i400_ss'] }, '特殊攻撃機「晴嵐」3機搭載の超大型潜水艦'],
      ['jp_torp_mod7', '九一式航空魚雷 改七（高高度投下）', 1944, 280, 4, 7, ['jp_torp_mod3'], [], { torpedoKey: 'type91_mod7' }, '420kg大型炸薬・高速高高度雷撃対応型'],

      // Tier 5 (1945〜1947)
      ['jp_nav_super_yamato', '超大和型（51cm砲）最終決戦戦艦計画', 1946, 320, 5, 2, ['jp_yamato_design'], [], { unlockHulls: ['super_yamato_bb'] }, '九四式51cm連装砲搭載・基準排水量7万トン級の究極戦艦'],
      ['jp_nav_i201_highspeed', '伊201型潜高型・水中高速潜水艦隊', 1945, 260, 5, 5, ['jp_i400_seiran'], [], { unlockUnits: ['i201_ss'], shipAswMul: 1.50 }, '水中速力19ノットを誇る高出力蓄電池潜水艦の実用化'],
      ['jp_nav_koryu_midget', '蛟龍（丁型）・沿岸防備量産潜航艇', 1945, 220, 5, 6, ['jp_midget_sub'], [], { unlockUnits: ['koryu_ss'] }, '自己充電発電機を備えた量産型特殊潜航艇による本土沿岸防衛網']
    ],

    army: [
      // Tier 0 (1935)
      ['jp_arm_inf_1936', '歩兵装備刷新・九二式重機関銃増備', 1935, 135, 0, 3, [], [], { amphibPrepEffMul: 1.05, groundAttackMul: 1.05 }, '歩兵連隊の九二式重機関銃・歩兵砲配備を標準化'],

      // Tier 1 (1937〜1938)
      ['jp_army_1937', '九七式中戦車（チハ）＆九六式15cm榴弾砲', 1937, 180, 1, 1, ['jp_arm_inf_1936'], [], { groundModernized: true, groundAttackMul: 1.12 }, '大陸戦線および陣地突破に向けた機甲・重砲火力刷新'],
      ['jp_arm_landing_1937', '大発動艇量産・特種船（神州丸）運用', 1937, 175, 1, 3, ['jp_arm_inf_1936'], [], { amphibPrepEffMul: 1.12 }, '敵前強襲上陸と泊地揚陸能力を強化'],
      ['jp_arm_aa_1938', '八八式7.5cm野戦高射砲・陣地防空網', 1938, 170, 1, 5, ['jp_arm_inf_1936'], [], { baseAaMul: 1.10 }, '野戦および重要拠点の初期防空火力を底上げ'],
      ['jp_arm_eng_corps_38', '海軍設営隊編成・土木重機導入', 1938, 165, 1, 7, ['jp_arm_inf_1936'], [], { machineryMul: 1.12 }, '前線飛行場・泊地の急速設営を担う設営隊の標準化'],

      // Tier 2 (1940〜1941)
      ['jp_arm_heavy_armor', '一式中戦車・機動砲兵旅団強化路線', 1940, 220, 2, 0, ['jp_army_1937'], ['jp_arm_amphib_special'], { groundAttackMul: 1.22, amphibPrepEffMul: 1.14 }, '排他分岐（><）：大陸・要塞攻略を重視した中戦車・重砲火力路線'],
      ['jp_arm_amphib_special', '特二式内火艇（カミ車）・陸戦隊装備刷新', 1940, 220, 2, 2, ['jp_arm_landing_1937'], ['jp_arm_heavy_armor'], { amphibPrepEffMul: 1.24, groundAttackMul: 1.14 }, '排他分岐（><）：島嶼強襲上陸と水陸両用戦車を重視する南方作戦路線'],
      ['jp_arm_aa_1940', '八九式12.7cm高角砲・基地防空網拡充', 1940, 200, 2, 5, ['jp_arm_aa_1938'], [], { baseAaMul: 1.18 }, '重要拠点の対空砲台・高射砲陣地を強化'],
      ['jp_arm_eng_mechanized', '機械化設営隊・ブルドーザー急速飛行場構築', 1941, 210, 2, 7, ['jp_arm_eng_corps_38'], [], { machineryMul: 1.26 }, '南方戦線での急速飛行場設営と滑走路復旧速度を向上'],

      // Tier 3 (1943)
      ['jp_arm_chi_nu_1943', '三式中戦車（チヌ）・一式機動47mm速射砲', 1943, 230, 3, 0, ['jp_arm_heavy_armor'], [], { groundAttackMul: 1.30, groundDefenseMul: 1.15 }, '連合軍M4戦車に対抗しうる75mm戦車砲搭載中戦車・対戦車火砲'],
      ['jp_maruyu_transport', '三式潜航輸送艇（まるゆ）陸軍独自建造', 1943, 210, 3, 3, ['jp_arm_amphib_special'], [], { unlockUnits: ['maruyu_ss'] }, '制海権喪失下の孤島へ隠密潜航輸送（モグラ輸送）を実施'],
      ['jp_arm_fortress_1943', '島嶼洞窟要塞・水際重砲陣地化技術', 1943, 240, 3, 5, ['jp_arm_aa_1940'], [], { baseAaMul: 1.26, groundDefenseMul: 1.25 }, '艦砲射撃に耐える地下掩体壕と水際防御網を構築'],

      // Tier 4 (1944〜1945)
      ['jp_arm_chi_ri_1945', '四式・五式中戦車（チト・チリ）＆自走砲団', 1945, 270, 4, 1, ['jp_arm_chi_nu_1943'], [], { groundAttackMul: 1.42, groundDefenseMul: 1.32 }, '長砲身75mm砲搭載の重中戦車と機甲師団編成'],
      ['jp_arm_aa_15cm_45', '五式15cm高射砲・電波標定機連動防空網', 1945, 260, 4, 5, ['jp_arm_fortress_1943'], [], { baseAaMul: 1.34, groundDefenseMul: 1.34 }, 'B-29の高高度戦略爆撃を迎撃する大口径高射砲網'],

      // Tier 5 (1946〜1947)
      ['jp_arm_rocket_artillery', '陸軍噴進砲兵団・本土決戦要塞砲網', 1946, 290, 5, 3, ['jp_arm_aa_15cm_45', 'jp_arm_chi_ri_1945'], [], { baseAaMul: 1.42, groundDefenseMul: 1.46, amphibPrepEffMul: 1.32 }, '多連装ロケット砲と地下要塞による鉄壁の島嶼・本土防衛網']
    ],

    air: [
      // Tier 0 (1936)
      ['jp_air_1936', '全金属単葉機実用化（九六艦戦・九六陸攻）', 1936, 150, 0, 3, [], [], { unlockAir: ['a5m_96', 'g3m_96'] }, '複葉機時代を終わらせる単葉艦上戦闘機と渡洋爆撃陸攻の制式採用'],

      // Tier 1 (1937〜1939)
      ['jp_air_kate_mavis', '九七式艦上攻撃機＆九七式大型飛行艇', 1937, 195, 1, 2, ['jp_air_1936'], [], { unlockAir: ['kate_12', 'mavis_97'] }, '低翼単葉・引込脚の近代的艦攻と超長距離洋上哨戒飛行艇を実用化'],
      ['jp_air_seaplane_1939', '水上観測機・三座水偵（零式水観・零式水偵）', 1939, 185, 1, 6, ['jp_air_1936'], [], { unlockAir: ['jake_0', 'f1m2_pete', 'rufe_2'] }, '艦隊索敵と前線水上機基地防空を担う高性能水上機群'],

      // Tier 2 (1939〜1941)
      ['jp_air_val_1939', '九九式艦上爆撃機（一一型）制式採用', 1939, 190, 2, 1, ['jp_air_kate_mavis'], [], { unlockAir: ['val_11'] }, '急降下制動板を備えた全金属単葉急降下爆撃機の実用化'],
      ['jp_air_1940', '零戦二一型＆一式陸攻一一型実用化', 1940, 235, 2, 3, ['jp_air_kate_mavis'], [], { unlockAir: ['zero_21', 'betty_11'] }, '超長距離制空戦闘機と高速陸上攻撃機の戦列配備'],

      // Tier 3 (1942〜1943)
      ['jp_air_range_agile', '軽量高機動・超長距離翼内タンク路線', 1942, 240, 3, 1, ['jp_air_1940'], ['jp_air_armor_heavy'], { airRangeMul: 1.15, airEvasionMul: 1.12 }, '排他分岐（><）：格闘戦性能と航続距離を極限まで追求する伝統的航空設計（航続+15%・回避+12%）'],
      ['jp_air_armor_heavy', '防弾鋼板・自動防漏タンク標準装備路線', 1942, 240, 3, 3, ['jp_air_1940'], ['jp_air_range_agile'], { airSurvivabilityMul: 1.22, bombHitMul: 1.08 }, '排他分岐（><）：被弾生残性と急降下耐性を重視する重防御航空設計（生残+22%・爆撃命中+8%）'],
      ['jp_air_emily', '二式大型飛行艇実用化', 1942, 225, 3, 6, ['jp_air_seaplane_1939'], [], { unlockAir: ['emily_2'] }, '重武装・防弾タンクを備えた世界最高峰の超長距離偵察飛行艇'],
      ['jp_air_seiran_tech', '特殊攻撃機「晴嵐」開発', 1943, 250, 3, 7, ['jp_air_emily'], [], { unlockAir: ['seiran_m6a'] }, '潜水艦格納筒収容・800kg爆弾/魚雷搭載の奇襲水上攻撃機'],
      ['jp_air_carrier_recon', '艦上偵察機運用・索敵線増強', 1942, 230, 3, 5, ['jp_air_1940'], [], { recon: { detectionMul: 1.08, shadowTurnsBonus: 1 } }, 'ミッドウェーの戦訓を踏まえ二式艦上偵察機・彩雲系の艦隊索敵運用を体系化（発見率+8%・触接持続+1時間）'],

      // Tier 4 (1944)
      ['jp_air_reppu_ryusei', '次期主力艦上機（烈風・流星・彩雲）', 1944, 280, 4, 2, ['jp_air_1940'], [], { unlockAir: ['a7m_reppu', 'b7a_ryusei', 'c6n_saiun'] }, '2000馬力級「誉」エンジン搭載の次世代艦上機群'],
      ['jp_air_ginga', '双発高速爆撃機「銀河」実用化', 1944, 250, 4, 4, ['jp_air_1940'], [], { unlockAir: ['p1y_ginga'] }, '急降下爆撃と雷撃をこなす高速双発陸上爆撃機'],

      // Tier 5 (1945〜1946)
      ['jp_air_kikka_shusui', '噴進・ロケット航空機（橘花・秋水）', 1945, 310, 5, 1, ['jp_air_reppu_ryusei'], [], { unlockAir: ['kikka_jet', 'j8m_shusui'], airEvasionMul: 1.18 }, 'ジェット攻撃機「橘花」とロケット局地戦闘機「秋水」の実戦投入'],
      ['jp_air_renzan', '四発重爆撃機「連山」・超長距離戦略航空隊', 1946, 320, 5, 4, ['jp_air_ginga'], [], { unlockAir: ['g8n_renzan'], airRangeMul: 1.22 }, '防弾重武装を備えた日本初の本格四発大型陸上攻撃機']
    ],

    science: [
      // Tier 0 (1935)
      ['jp_ind_basic_1', '基礎工業力強化 I（製鉄拡充・工作機械国産化）', 1935, 145, 0, 0, [], [], { buildSpeedMul: 1.06, machineryMul: 1.08 }, '日本製鉄合同と工作機械国産化により造船・重工業の生産基盤を強化（建艦+6%・重機+8%）'],
      ['jp_ind_civil_1', '民需工業力強化 I（軽工業輸出・国内資源開発）', 1935, 145, 0, 2, [], [], { industryProdMul: 1.08 }, '紡績・化学工業の振興と国内鉱山開発により全拠点の13物資供給を底上げ（生産+8%）'],
      ['jp_sci_base_eng', '基礎工学・航空研究所拡充', 1935, 150, 0, 5, [], [], { researchSlotsBonus: 1 }, '官民研究機関の統合により同時並行研究能力を強化（研究枠+1）'],

      // Tier 1 (1936〜1938)
      ['jp_ind_basic_2', '基礎工業力強化 II（生産力拡充五ヶ年計画・造船台増設）', 1938, 190, 1, 0, ['jp_ind_basic_1'], [], { buildSpeedMul: 1.13, machineryMul: 1.16 }, '大型艦船建造ドックと重機工作設備の増設により建艦・設営効率を強化（建艦+13%・重機+16%）'],
      ['jp_ind_civil_2', '民需工業力強化 II（戦時物資備蓄・化学工業拡充）', 1938, 190, 1, 2, ['jp_ind_civil_1'], [], { industryProdMul: 1.16 }, '燃料精製・肥料・セメント生産網の拡充により全拠点の補給生産力を強化（生産+16%）'],
      ['jp_25mm_aa_net', '九六式25mm機銃量産・光学測距儀改良', 1936, 165, 1, 4, ['jp_sci_base_eng'], [], { shipAaMul: 1.08, baseAaMul: 1.08 }, '艦艇・基地の対空火器管制と連装・三連装機銃量産'],
      ['jp_sci_crypto_1', '暗号通信網・無線方位測定局整備', 1937, 180, 1, 6, ['jp_sci_base_eng'], [], { sigintBonus: 0.12 }, '短波無線傍受と交差方位測定による敵艦隊探知精度を向上'],

      // Tier 2 (1941)
      ['jp_ind_basic_3', '基礎工業力強化 III（重工業重点配分・ブロック建造導入）', 1941, 235, 2, 0, ['jp_ind_basic_2'], [], { buildSpeedMul: 1.21, machineryMul: 1.24 }, '造船工程の標準化と鉄鋼・工作機械の重点投入により建艦速度を大幅向上（建艦+21%）'],
      ['jp_ind_civil_3_preserve', '民需工業力強化 III（持久経済・人造石油プラント）', 1941, 240, 2, 1, ['jp_ind_civil_2'], ['jp_ind_civil_3_mobilize'], { industryProdMul: 1.28 }, '排他分岐（><）：民需・資源産業の生産余力を維持し長期戦の物資供給を最大化（生産+28%）'],
      ['jp_ind_civil_3_mobilize', '民需工業力転換 III（企業整備令・戦時総動員研究）', 1941, 240, 2, 3, ['jp_ind_civil_2'], ['jp_ind_civil_3_preserve'], { industryProdMul: 1.20, researchSlotsBonus: 1, buildSpeedMul: 1.18 }, '排他分岐（><）：民需工場を軍需・研究機関へ全面転換し同時研究枠と建艦を加速（研究枠+1・生産+20%）'],
      ['jp_sci_vhf_magnetron', '超短波・分割陽極磁電管（マグネトロン）研究', 1941, 200, 2, 4, ['jp_25mm_aa_net'], [], { airRadarBonusNm: 20 }, '艦載・陸上レーダー実用化に向けたマイクロ波発振管の基礎確立'],
      ['jp_sci_crypto_2', '九七式印字機改良・通信保安強化', 1941, 220, 2, 6, ['jp_sci_crypto_1'], [], { sigintBonus: 0.18, antiSigintBonus: 0.25 }, '味方通信の解読防止と敵任務部隊の呼出符号解析を強化'],

      // Tier 3 (1942〜1944)
      ['jp_radar_mark21', '二一号対空電探・二二号水上電探実用化', 1942, 255, 3, 4, ['jp_sci_vhf_magnetron'], [], { shipAaMul: 1.16, shipAswMul: 1.08, surfaceRadarBonusNm: 14, airRadarBonusNm: 35 }, '艦載レーダーの戦列配備（全戦闘艦へ電探測距能力を付与）'],
      ['jp_sci_igo_guided', 'イ号無線誘導爆弾（一型甲・乙）実用化', 1944, 275, 3, 6, ['jp_sci_crypto_2'], [], { guidedMunitionMul: 1.22, bombHitMul: 1.15 }, '母機から無線誘導される対艦誘導爆弾により大型艦命中率を向上'],
      ['jp_sci_airborne_radar', '航空機用電探・夜間索敵', 1944, 285, 3, 5, ['jp_radar_mark21'], [], { recon: { nightRecon: true, detectionMul: 1.10, airDefenseDetectBonusNm: 25 } }, '三式空六号電探等の航空機搭載により夜間・悪天候索敵と防空探知を可能化（夜間索敵可・発見率+10%・防空探知+25nm）'],
      ['jp_sci_recon_info_center', '情報集約・電探哨戒網', 1944, 290, 3, 7, ['jp_radar_mark21', 'jp_sci_crypto_2'], [], { recon: { contactDetailBonus: 1, lastContactTurns: 8, scrambleMul: 1.15 } }, '電探・見張り・通信傍受の情報を司令部で集約し接触精度と迎撃指揮を向上（接触精度+1・残像8ターン・迎撃+15%）'],

      // Tier 4 (1944〜1945)
      ['jp_ind_basic_4', '基礎工業力強化 IV（地下軍需工場網・疎開造船体制）', 1944, 275, 4, 0, ['jp_ind_basic_3'], [], { buildSpeedMul: 1.28, machineryMul: 1.34 }, '空襲下でも建艦・滑走路復旧・軍需生産を維持する地下疎開工業網（建艦+28%・重機+34%）'],
      ['jp_ind_civil_4', '民需工業力強化 IV（決戦非常生産・松根油/代替資源網）', 1944, 275, 4, 2, ['jp_ind_civil_3_preserve', 'jp_ind_civil_3_mobilize'], [], { industryProdMul: 1.36 }, '国内全土の資源回収と代替燃料・食糧増産体制による総力戦生産網（生産+36%）'],
      ['jp_12cm_rocket_aa', '12cm噴進砲・三式焼霰弾対空網', 1944, 265, 4, 4, ['jp_radar_mark21'], [], { shipAaMul: 1.28, baseAaMul: 1.24, amphibPrepEffMul: 1.15 }, '艦隊防空火力および対地ロケット弾幕の濃密化'],
      ['jp_sci_centimeter_radar', 'センチ波精密射撃電探・電探連動高射砲', 1945, 300, 4, 5, ['jp_radar_mark21'], [], { shipAaMul: 1.40, baseAaMul: 1.34, surfaceRadarBonusNm: 20, airRadarBonusNm: 50 }, 'センチ波電探による夜間・悪天候精密射撃管制'],

      // Tier 5 (1947)
      ['jp_sci_nigo_atomic', 'ニ号研究・F研究（ウラン濃縮・原子爆弾開発）', 1947, 360, 5, 4, ['jp_sci_igo_guided', 'jp_ind_basic_4'], [], { nukeUnlocked: true }, '熱拡散法によるウラン濃縮を完了し、決戦兵器「原子爆弾」を実戦配備']
    ]
  };

  const US_TECH_ROWS = {
    naval: [
      ['us_vinson_trammell', 'ヴィンソン＝トランメル法・条約型艦艇整備', 1935, 140, 0, 2, [], [], { buildSpeedMul: 1.08 }, '軍縮条約上限までの艦艇更新と造船所設備近代化を開始'],
      ['us_nc_bb_design', 'ノースカロライナ級新戦艦設計（条約エスカレーター条項）', 1937, 195, 1, 1, ['us_vinson_trammell'], [], { buildSpeedMul: 1.12 }, '16インチ三連装砲9門と27ノット速力を備えた新世代高速戦艦の建造体制確立'],
      ['us_5in38_fcs', '5インチ38口径両用砲＆Mk37射撃盤', 1938, 200, 1, 3, ['us_vinson_trammell'], [], { shipAaMul: 1.15, baseAaMul: 1.10, amphibPrepEffMul: 1.12 }, '高精度対空・対地レーダー連動射撃指揮装置の配備'],
      ['us_mk13_early_dev', 'Mk13航空魚雷・大型潜水艦（ガトー級）設計', 1939, 190, 1, 6, ['us_vinson_trammell'], [], { unlockUnits: ['gato_ss'] }, '長距離航洋型潜水艦と航空魚雷の標準配備'],
      ['us_two_ocean_act', '両洋艦隊法（Two-Ocean Navy Act）成立', 1940, 230, 2, 2, ['us_nc_bb_design', 'us_5in38_fcs'], [], { unlockHulls: ['essex_cv', 'fletcher_dd'], buildSpeedMul: 1.22, researchSlotsBonus: 1 }, 'エセックス級空母・フレッチャー級駆逐艦の空前の大規模同時建造を開始（研究枠+1）'],
      ['us_iowa_bb_plan', 'アイオワ級超高速戦艦（33ノット）計画', 1941, 240, 2, 0, ['us_nc_bb_design'], [], { unlockHulls: ['iowa_bb'] }, '長砲身50口径16インチ砲と高速空母機動部隊に随伴可能な33ノット速力を実現'],
      ['us_damage_control', 'ダメージコントロール（応急工作）体系化', 1942, 210, 2, 4, ['us_5in38_fcs'], [], { buildSpeedMul: 1.26 }, '不燃化・注排水システム・消火班訓練の標準化により艦艇生残性を向上'],
      ['us_mk13_improved', 'Mk13航空魚雷 安定尾翼・長帽改良', 1942, 210, 2, 6, ['us_mk13_early_dev'], [], { torpedoKey: 'mk13_improved' }, '高速・高高度投下時の不発と深度暴走を解消'],
      ['us_hedgehog_asw', 'ヘッジホッグ前方投射対潜弾＆護衛駆逐艦(DE)', 1943, 240, 3, 1, ['us_damage_control'], [], { unlockHulls: ['buckley_de'], shipAswMul: 1.38 }, '船団護衛用DEと前方投射対潜弾による対潜掃討能力の確立'],
      ['us_midway_cv_plan', 'ミッドウェイ級大型装甲空母計画', 1944, 280, 3, 3, ['us_two_ocean_act'], [], { unlockHulls: ['midway_cv'] }, '100機以上の艦載機と重装甲飛行甲板を持つ超大型空母を建造'],
      ['us_mk14_torp_fix', 'Mk14潜水艦魚雷 磁気信管・深度改良', 1943, 220, 3, 5, ['us_mk13_early_dev'], [], { subTorpFix: true }, '潜水艦用Mk14魚雷の早期爆発・深度過深不具合を解消'],
      ['us_mk13_late', 'Mk13航空魚雷 後期完成型', 1944, 250, 3, 7, ['us_mk13_improved'], [], { torpedoKey: 'mk13_late' }, '信頼性と雷速を極限まで高めた後期型'],
      ['us_balao_fleet_sub', 'バラオ級高張力鋼潜水艦＆Mk18電動魚雷', 1944, 245, 4, 5, ['us_mk14_torp_fix'], [], { unlockUnits: ['balao_ss'], shipAswMul: 1.42 }, '試験潜航深度120m超の深深度潜航能力と無航跡電動魚雷を実用化'],
      ['us_des_moines_ca', 'デモイン級自動装填8インチ重巡洋艦', 1945, 290, 4, 2, ['us_midway_cv_plan'], [], { unlockHulls: ['desmoines_ca'], shipAaMul: 1.45 }, '毎分10発の高速自動装填20.3cm砲と全自動対空火器を搭載'],
      ['us_nuclear_sub_plan', '原子力潜水艦（ノーチラス計画）推進機関研究', 1947, 340, 5, 4, ['us_balao_fleet_sub', 'us_midway_cv_plan'], [], { unlockUnits: ['nautilus_ssn'], shipAswMul: 1.52 }, '無制限の水中航続力を持つ世界初の原子力推進潜水艦']
    ],

    army: [
      ['us_amphib_doctrine_dev', '海兵隊水陸両用戦研究（ヒギンズボート・LVT）', 1936, 150, 0, 3, [], [], { amphibPrepEffMul: 1.10 }, '上陸用舟艇（LCVP）と水陸両用装軌車（LVT）の基礎開発'],
      ['us_m1_garand_inf', 'M1ガーランド半自動小銃・海兵隊編成拡充', 1939, 175, 1, 1, ['us_amphib_doctrine_dev'], [], { groundAttackMul: 1.12 }, '全兵士への半自動小銃標準配備による歩兵火力の圧倒的優位'],
      ['us_seabees_heavy', '海軍建設大隊（シービーズ）重機工兵', 1941, 180, 1, 4, ['us_amphib_doctrine_dev'], [], { machineryMul: 1.38, amphibPrepEffMul: 1.18 }, 'ブルドーザー・グレーダーによる滑走路急速設営・復旧'],
      ['us_m4_sherman_tank', 'M4シャーマン中戦車・M7自走榴弾砲量産', 1942, 220, 2, 1, ['us_m1_garand_inf'], [], { groundModernized: true, groundAttackMul: 1.24 }, '高い機械的信頼性と大量生産性を誇る機甲・自走砲戦力'],
      ['us_bofors_oerlikon', 'ボフォース40mm＆エリコン20mm大量配備', 1942, 220, 2, 5, ['us_seabees_heavy'], [], { shipAaMul: 1.32, baseAaMul: 1.26 }, '艦隊・基地の近接防空火網の飛躍的強化'],
      ['us_lvta_lst_mass', '水陸両用戦車(LVT-A)・強襲揚陸艦(LST)量産', 1943, 240, 3, 2, ['us_m4_sherman_tank', 'us_seabees_heavy'], [], { amphibPrepEffMul: 1.32, groundAttackMul: 1.30 }, '戦車・重砲を直接海岸へ揚陸する大規模強襲上陸能力'],
      ['us_m26_pershing', 'M26パーシング重戦車・無反動砲部隊', 1945, 280, 4, 1, ['us_lvta_lst_mass'], [], { groundAttackMul: 1.42, groundDefenseMul: 1.30 }, '90mm高初速砲搭載の重戦車と歩兵携行無反動砲の投入'],
      ['us_airborne_corps_46', '戦略空挺軍団・全天候機動工兵部隊', 1946, 300, 5, 3, ['us_lvta_lst_mass'], [], { amphibPrepEffMul: 1.45, machineryMul: 1.55 }, '空挺降下と重機空輸を組み合わせた高速拠点奪取能力']
    ],

    air: [
      ['us_air_monoplane_37', '単葉艦載機世代（F2A・TBD・SBD・PBYカタリナ）', 1937, 165, 0, 3, [], [], { unlockAir: ['f2a_buffalo', 'tbd_devastator', 'sbd_3', 'pby_5'] }, '全金属単葉艦上機と長距離哨戒飛行艇PBYカタリナの実用化'],
      ['us_air_grumman_iron', 'グラマン防弾設計（F4Fワイルドキャット・TBF・OS2U）', 1940, 215, 1, 2, ['us_air_monoplane_37'], [], { unlockAir: ['f4f_4', 'tbf_1', 'os2u_3'], airSurvivabilityMul: 1.15 }, '防弾鋼板・自動防漏タンクを備えた頑強な艦上戦闘機・雷撃機'],
      ['us_air_b17_fortress', 'B-17Eフライングフォートレス四発重爆撃機', 1941, 220, 1, 5, ['us_air_monoplane_37'], [], { unlockAir: ['b17_e'] }, '高高度精密爆撃と重防御尾銃座を備えた戦略四発重爆'],
      ['us_air_patrol_recon', '哨戒偵察飛行隊拡充（VS・PBY哨戒線）', 1942, 215, 1, 7, ['us_air_grumman_iron'], [], { recon: { maxLinesBonus: 1, detectionMul: 1.08, shadowTurnsBonus: 1 } }, '偵察爆撃飛行隊とPBY哨戒飛行隊の索敵線を増強（索敵線上限+1・発見率+8%・触接持続+1時間）'],
      ['us_air_navy_priority', '海軍機動部隊・艦上機最優先路線（F6F・F4U・SB2C）', 1943, 250, 2, 1, ['us_air_grumman_iron'], ['us_air_usaaf_priority'], { unlockAir: ['f6f_hellcat', 'f4u_corsair', 'sb2c_helldiver'], airSurvivabilityMul: 1.24, bombHitMul: 1.12 }, '排他分岐（><）：2000馬力級新型艦載機（ヘルキャット・コルセア・ヘルダイバー）を最優先配備'],
      ['us_air_usaaf_priority', '陸軍航空軍・超重爆戦略爆撃路線（B-29・P-51）', 1943, 250, 2, 4, ['us_air_b17_fortress'], ['us_air_navy_priority'], { unlockAir: ['b29_superfortress', 'p51_mustang'], airRangeMul: 1.22, bombHitMul: 1.14 }, '排他分岐（><）：超長距離重爆B-29と護衛戦闘機P-51による戦略爆撃・制空を最優先'],
      ['us_air_std_44', '全軍新型機標準化（未選択系統の補完配備）', 1944, 260, 3, 3, ['us_air_grumman_iron'], [], { unlockAir: ['f6f_hellcat', 'sb2c_helldiver', 'b29_superfortress'] }, '巨大工業力により陸海軍双方の新型主力機を戦列へ供給'],
      ['us_air_p80_jet', 'ジェット戦闘機P-80シューティングスター', 1945, 290, 4, 2, ['us_air_std_44'], [], { unlockAir: ['p80_shootingstar'], airEvasionMul: 1.20 }, '時速900km級の実用ジェット戦闘機部隊を編成'],
      ['us_air_fh1_phantom', '艦上ジェット戦闘機（FHファントム・F9Fパンサー）', 1947, 330, 5, 3, ['us_air_p80_jet'], [], { unlockAir: ['f9f_panther'], airEvasionMul: 1.26, airSurvivabilityMul: 1.30 }, '空母から発艦・着艦可能な全天候艦上ジェット戦闘機隊']
    ],

    science: [
      ['us_ind_basic_1', '基礎工業力強化 I（重工業設備・大規模造船ドック整備）', 1935, 145, 0, 0, [], [], { buildSpeedMul: 1.10, machineryMul: 1.12 }, '全米の製鉄・重機械設備の近代化により造船基盤を強化（建艦+10%・重機+12%）'],
      ['us_ind_civil_1', '民需工業力強化 I（大量生産ライン・石油化学基盤）', 1935, 145, 0, 2, [], [], { industryProdMul: 1.12 }, '自動車・化学・石油精製産業の生産力により全拠点の物資供給を底上げ（生産+12%）'],
      ['us_sci_base_eng', 'MIT・海軍研究所(NRL)産学連携拡張', 1935, 150, 0, 5, [], [], { researchSlotsBonus: 1 }, '大規模研究開発体制の確立（研究枠+1）'],
      ['us_ind_basic_2', '基礎工業力強化 II（海洋委員会商船拡充・カイザー造船網）', 1939, 195, 1, 0, ['us_ind_basic_1'], [], { buildSpeedMul: 1.18, machineryMul: 1.22 }, '大型船台の増設と溶接工法の標準化により建艦速度を強化（建艦+18%・重機+22%）'],
      ['us_ind_civil_2', '民需工業力強化 II（武器貸与法生産基盤・合成ゴム/石油網）', 1940, 195, 1, 2, ['us_ind_civil_1'], [], { industryProdMul: 1.22 }, '連合国への軍需供給網構築により全拠点の13物資生産を拡大（生産+22%）'],
      ['us_sci_early_radar', 'CXAMパルス対空レーダー実用化', 1940, 185, 1, 4, ['us_sci_base_eng'], [], { airRadarBonusNm: 35 }, '主力空母・戦艦への早期警戒対空レーダー配備'],
      ['us_sci_magic_crypto', '暗号解読機（マジック・パープル解読網）', 1940, 210, 1, 6, ['us_sci_base_eng'], [], { sigintBonus: 0.24, antiSigintBonus: 0.20 }, '日本軍暗号電文の解読と通信解析局による敵艦隊動静把握'],
      ['us_sci_liberty_prod', '基礎工業力強化 III（リバティ船ブロック工法大量生産）', 1941, 220, 2, 0, ['us_ind_basic_2'], [], { buildSpeedMul: 1.28, machineryMul: 1.32 }, '完全ブロック工法と流れ作業による圧倒的建艦スピード（建艦+28%・重機+32%）'],
      ['us_sci_war_mobilization', '民需工業力転換 III（戦時生産局WPB・軍事研究庁OSRD）', 1942, 245, 2, 2, ['us_ind_civil_2'], [], { industryProdMul: 1.35, researchSlotsBonus: 1 }, '全米自動車・民需工場の戦時転換と国家科学動員（生産+35%・研究枠+1）'],
      ['us_cxam_sg_radar', 'SGマイクロ波水上電探＆Mk4射撃レーダー', 1942, 245, 2, 4, ['us_sci_early_radar'], [], { shipAaMul: 1.22, shipAswMul: 1.12, surfaceRadarBonusNm: 20, airRadarBonusNm: 55 }, '夜間・悪天候下での精密水上測距と盲目射撃を実現'],
      ['us_sci_cic_system', 'CIC（戦闘情報センター）艦隊統合管制', 1942, 230, 2, 6, ['us_sci_magic_crypto', 'us_sci_early_radar'], [], { shipAaMul: 1.26, shipAswMul: 1.18, recon: { contactDetailBonus: 1, lastContactTurns: 8, detectionMul: 1.08 } }, '電探・聴音・味方機情報を艦内CICで一元化し防空・対潜指揮を高速化（接触精度+1・残像8ターン・発見率+8%）'],
      ['us_sci_fighter_direction', '戦闘機管制（FDO）・レーダー誘導迎撃', 1941, 205, 2, 5, ['us_sci_early_radar'], [], { recon: { airDefenseDetectBonusNm: 30, scrambleMul: 1.20 } }, 'FDOによるレーダー誘導迎撃の教義・教育体系を確立（防空探知+30nm・迎撃+20%）'],
      ['us_sci_airborne_radar', '航空機用電探・夜間哨戒', 1943, 240, 3, 5, ['us_cxam_sg_radar'], [], { recon: { nightRecon: true, detectionMul: 1.12, airDefenseDetectBonusNm: 35 } }, '哨戒機へのマイクロ波電探搭載により夜間・悪天候哨戒を実用化（夜間索敵可・発見率+12%・防空探知+35nm）'],
      ['us_vt_fuze', 'VT信管（近接信管）実用配備', 1943, 285, 3, 4, ['us_cxam_sg_radar'], [], { shipAaMul: 1.52, baseAaMul: 1.38 }, '対空砲弾の自動近接起爆により迎撃効率が劇的向上'],
      ['us_sci_bat_guided', 'ASM-N-2バット自動レーダー誘導滑空爆弾', 1944, 275, 3, 6, ['us_sci_cic_system'], [], { guidedMunitionMul: 1.28, bombHitMul: 1.18 }, '世界初の自律型レーダー誘導対艦滑空爆弾を実戦投入'],
      ['us_ind_basic_4', '基礎工業力強化 IV（自動化生産ライン・超大型ドック網）', 1944, 275, 4, 0, ['us_sci_liberty_prod'], [], { buildSpeedMul: 1.36, machineryMul: 1.42 }, '戦時標準造船所の完全自動化により超大艦隊の連続建造を実現（建艦+36%）'],
      ['us_ind_civil_4', '民需工業力強化 IV（太平洋全域兵站・石油パイプライン網）', 1944, 275, 4, 2, ['us_sci_war_mobilization'], [], { industryProdMul: 1.48 }, '前線基地への無尽蔵の燃料・弾薬・糧食供給網を確立（生産+48%）'],
      ['us_sci_manhattan', 'マンハッタン計画（原子爆弾実戦配備）', 1945, 340, 4, 5, ['us_sci_war_mobilization', 'us_vt_fuze'], [], { nukeUnlocked: true }, 'ロスアラモス・テネシー・ハンフォード計画を完了し原子爆弾を実戦配備'],
      ['us_sci_early_warn_net', '統合防空レーダー網・誘導ミサイル基礎', 1947, 330, 5, 4, ['us_vt_fuze', 'us_sci_bat_guided'], [], { shipAaMul: 1.65, baseAaMul: 1.50, surfaceRadarBonusNm: 26, airRadarBonusNm: 75 }, '艦対空・地対空誘導ミサイルと広域早期警戒ネットワーク']
    ]
  };

  // 兵器開発ツリー（陸海空独立）: カタログの reqTech に対応する兵器ノード
  const JP_WEAPON_ROWS = {
    weapon_naval: [
      ['jp_wpn_agano', '阿賀野型軽巡洋艦 開発', 1941, 270, 6, 1, ['jp_sci_base_eng'], [], {'unlockHulls': ['agano_cl']}, '阿賀野型軽巡洋艦の設計・試作・量産体制を確立'],
      ['jp_wpn_kaibokan', '海防艦（丙・丁型） 開発', 1943, 295, 7, 2, ['jp_sci_base_eng'], [], {'unlockHulls': ['kaibokan_de']}, '海防艦（丙・丁型）の設計・試作・量産体制を確立'],
      ['jp_wpn_matsu', '松型駆逐艦 開発', 1943, 295, 7, 3, ['jp_sci_base_eng'], [], {'unlockHulls': ['matsu_dd']}, '松型駆逐艦の設計・試作・量産体制を確立'],
      ['jp_wpn_oyodo', '大淀型軽巡洋艦 開発', 1942, 295, 7, 4, ['jp_sci_base_eng'], [], {'unlockHulls': ['oyodo_cl']}, '大淀型軽巡洋艦の設計・試作・量産体制を確立'],
      ['jp_wpn_ro35', '呂三五型潜水艦 開発', 1942, 295, 7, 5, ['jp_sci_base_eng'], [], {'unlockHulls': ['ro35_ss']}, '呂三五型潜水艦の設計・試作・量産体制を確立'],
      ['jp_wpn_shimakaze', '島風型駆逐艦 開発', 1942, 295, 7, 6, ['jp_sci_base_eng'], [], {'unlockHulls': ['shimakaze_dd']}, '島風型駆逐艦の設計・試作・量産体制を確立'],
      ['jp_wpn_taiyo', '大鷹型護衛空母 開発', 1941, 270, 6, 7, ['jp_sci_base_eng'], [], {'unlockHulls': ['taiyo_cve']}, '大鷹型護衛空母の設計・試作・量産体制を確立'],
      ['jp_wpn_zuiho', '瑞鳳型軽空母 開発', 1939, 220, 4, 0, ['jp_sci_base_eng'], [], {'unlockHulls': ['zuiho_cvl']}, '瑞鳳型軽空母の設計・試作・量産体制を確立'],
    ],
    weapon_army: [
      ['jp_mod_chiha_long', '九七式中戦車 長砲身換装型（if改修） 開発', 1943, 295, 7, 1, ['jp_sci_base_eng'], [], {'unlockUnits': ['type97_longgun'], 'modKit': 'jp_mod_chiha_long'}, '九七式中戦車 長砲身換装型（if改修）の設計・試作・量産体制を確立'],
      ['jp_wpn_20at', '九七式20mm対戦車銃 開発', 1938, 195, 3, 2, ['jp_sci_base_eng'], [], {'unlockUnits': ['type97_20at']}, '九七式20mm対戦車銃の設計・試作・量産体制を確立'],
      ['jp_wpn_2_20aa', '二式20mm高射機関砲 開発', 1942, 295, 7, 3, ['jp_sci_base_eng'], [], {'unlockUnits': ['type2_20mm_aa']}, '二式20mm高射機関砲の設計・試作・量産体制を確立'],
      ['jp_wpn_47at', '一式機動47mm速射砲 開発', 1941, 270, 6, 4, ['jp_sci_base_eng'], [], {'unlockUnits': ['type1_47at']}, '一式機動47mm速射砲の設計・試作・量産体制を確立'],
      ['jp_wpn_5_15aa', '五式15cm高射砲 開発', 1944, 295, 7, 5, ['jp_sci_base_eng'], [], {'unlockUnits': ['type5_15cm_aa']}, '五式15cm高射砲の設計・試作・量産体制を確立'],
      ['jp_wpn_92_105', '九二式105mm加農砲 開発', 1936, 145, 1, 6, ['jp_sci_base_eng'], [], {'unlockUnits': ['type92_105']}, '九二式105mm加農砲の設計・試作・量産体制を確立'],
      ['jp_wpn_98_20aa', '九八式20mm高射機関砲 開発', 1938, 195, 3, 7, ['jp_sci_base_eng'], [], {'unlockUnits': ['type98_20mm_aa']}, '九八式20mm高射機関砲の設計・試作・量産体制を確立'],
      ['jp_wpn_99_105', '九九式105mm榴弾砲 開発', 1940, 245, 5, 0, ['jp_sci_base_eng'], [], {'unlockUnits': ['type99_105']}, '九九式105mm榴弾砲の設計・試作・量産体制を確立'],
      ['jp_wpn_chiha_kai', '九七式中戦車 新砲塔（チハ改） 開発', 1942, 295, 7, 1, ['jp_sci_base_eng'], [], {'unlockUnits': ['type97_shinhoto']}, '九七式中戦車 新砲塔（チハ改）の設計・試作・量産体制を確立'],
      ['jp_wpn_chihe', '一式中戦車（チヘ） 開発', 1943, 295, 7, 2, ['jp_wpn_chiha_kai'], [], {'unlockUnits': ['type1_chihe']}, '一式中戦車（チヘ）の設計・試作・量産体制を確立'],
      ['jp_wpn_chinu', '三式中戦車（チヌ） 開発', 1944, 295, 7, 3, ['jp_wpn_chihe'], [], {'unlockUnits': ['type3_chinu']}, '三式中戦車（チヌ）の設計・試作・量産体制を確立'],
      ['jp_wpn_chito', '四式中戦車（チト） 開発', 1945, 295, 7, 4, ['jp_wpn_chinu'], [], {'unlockUnits': ['type4_chito']}, '四式中戦車（チト）の設計・試作・量産体制を確立'],
      ['jp_wpn_honi', '一式砲戦車（ホニ） 開発', 1942, 295, 7, 5, ['jp_sci_base_eng'], [], {'unlockUnits': ['type1_honi']}, '一式砲戦車（ホニ）の設計・試作・量産体制を確立'],
      ['jp_wpn_honi3', '三式砲戦車（ホニIII） 開発', 1944, 295, 7, 6, ['jp_sci_base_eng'], [], {'unlockUnits': ['type3_honi']}, '三式砲戦車（ホニIII）の設計・試作・量産体制を確立'],
      ['jp_wpn_kami', '特二式内火艇（カミ） 開発', 1942, 295, 7, 7, ['jp_sci_base_eng'], [], {'unlockUnits': ['ka_mi']}, '特二式内火艇（カミ）の設計・試作・量産体制を確立'],
      ['jp_wpn_katsu', '特四式内火艇（カツ） 開発', 1944, 295, 7, 0, ['jp_sci_base_eng'], [], {'unlockUnits': ['ka_tsu']}, '特四式内火艇（カツ）の設計・試作・量産体制を確立'],
      ['jp_wpn_toku_daihatsu', '特大発動艇（特大発） 開発', 1941, 270, 6, 1, ['jp_sci_base_eng'], [], {'unlockUnits': ['toku_daihatsu']}, '特大発動艇（特大発）の設計・試作・量産体制を確立'],
      ['jp_wpn_type98', '九八式軽戦車（ケニ） 開発', 1940, 245, 5, 2, ['jp_sci_base_eng'], [], {'unlockUnits': ['type98_ke_ni']}, '九八式軽戦車（ケニ）の設計・試作・量産体制を確立'],
    ],
    weapon_air: [
      ['jp_mod_zero_armor', '零戦 防弾・機銃増強型（if改修） 開発', 1943, 295, 7, 1, ['jp_wpn_zero_52'], [], {'unlockAir': ['zero_armor'], 'modKit': 'jp_mod_zero_armor'}, '零戦 防弾・機銃増強型（if改修）の設計・試作・量産体制を確立'],
      ['jp_mod_zero_engine', '零戦 エンジン換装型（if改修） 開発', 1944, 295, 7, 2, ['jp_wpn_zero_52'], [], {'unlockAir': ['zero_engine'], 'modKit': 'jp_mod_zero_engine'}, '零戦 エンジン換装型（if改修）の設計・試作・量産体制を確立'],
      ['jp_wpn_b6n', '天山一二型（B6N2） 開発', 1943, 295, 7, 3, ['jp_sci_base_eng'], [], {'unlockAir': ['b6n_2']}, '天山一二型（B6N2）の設計・試作・量産体制を確立'],
      ['jp_wpn_betty22', '一式陸攻二二型 開発', 1943, 295, 7, 4, ['jp_sci_base_eng'], [], {'unlockAir': ['betty_22']}, '一式陸攻二二型の設計・試作・量産体制を確立'],
      ['jp_wpn_d3a96', '九六式艦上爆撃機 開発', 1937, 170, 2, 5, ['jp_sci_base_eng'], [], {'unlockAir': ['d3a_96']}, '九六式艦上爆撃機の設計・試作・量産体制を確立'],
      ['jp_wpn_d4y', '彗星一一型（D4Y1） 開発', 1943, 295, 7, 6, ['jp_sci_base_eng'], [], {'unlockAir': ['d4y_1']}, '彗星一一型（D4Y1）の設計・試作・量産体制を確立'],
      ['jp_wpn_d4y2c', '二式艦上偵察機（D4Y2-C） 開発', 1943, 295, 7, 7, ['jp_sci_base_eng'], [], {'unlockAir': ['d4y2_saiun2']}, '二式艦上偵察機（D4Y2-C）の設計・試作・量産体制を確立'],
      ['jp_wpn_e7k', '九五式水上偵察機 開発', 1936, 145, 1, 0, ['jp_sci_base_eng'], [], {'unlockAir': ['e7k_95']}, '九五式水上偵察機の設計・試作・量産体制を確立'],
      ['jp_wpn_j2m', '雷電二一型（J2M3） 開発', 1944, 295, 7, 1, ['jp_sci_base_eng'], [], {'unlockAir': ['j2m_raiden']}, '雷電二一型（J2M3）の設計・試作・量産体制を確立'],
      ['jp_wpn_ki100', '五式戦闘機 開発', 1945, 295, 7, 2, ['jp_sci_base_eng'], [], {'unlockAir': ['ki100_5']}, '五式戦闘機の設計・試作・量産体制を確立'],
      ['jp_wpn_ki102', '五式双発襲撃機 開発', 1945, 295, 7, 3, ['jp_sci_base_eng'], [], {'unlockAir': ['ki102']}, '五式双発襲撃機の設計・試作・量産体制を確立'],
      ['jp_wpn_ki21', '九七式重爆撃機二型 開発', 1938, 195, 3, 4, ['jp_sci_base_eng'], [], {'unlockAir': ['ki21_2']}, '九七式重爆撃機二型の設計・試作・量産体制を確立'],
      ['jp_wpn_ki27', '九七式戦闘機 開発', 1937, 170, 2, 5, ['jp_sci_base_eng'], [], {'unlockAir': ['ki27_97']}, '九七式戦闘機の設計・試作・量産体制を確立'],
      ['jp_wpn_ki43', '一式戦闘機 隼一型 開発', 1941, 270, 6, 6, ['jp_wpn_ki27'], [], {'unlockAir': ['ki43_1']}, '一式戦闘機 隼一型の設計・試作・量産体制を確立'],
      ['jp_wpn_ki43_2', '一式戦闘機 隼二型 開発', 1943, 295, 7, 7, ['jp_wpn_ki43'], [], {'unlockAir': ['ki43_2']}, '一式戦闘機 隼二型の設計・試作・量産体制を確立'],
      ['jp_wpn_ki44', '二式単座戦闘機 鍾馗二型 開発', 1942, 295, 7, 0, ['jp_sci_base_eng'], [], {'unlockAir': ['ki44_2']}, '二式単座戦闘機 鍾馗二型の設計・試作・量産体制を確立'],
      ['jp_wpn_ki45', '二式複座戦闘機 屠龍 開発', 1942, 295, 7, 1, ['jp_sci_base_eng'], [], {'unlockAir': ['ki45']}, '二式複座戦闘機 屠龍の設計・試作・量産体制を確立'],
      ['jp_wpn_ki46', '一〇〇式司令部偵察機三型 開発', 1943, 295, 7, 2, ['jp_sci_base_eng'], [], {'unlockAir': ['ki46_3']}, '一〇〇式司令部偵察機三型の設計・試作・量産体制を確立'],
      ['jp_wpn_ki48', '九九式双発軽爆撃機 開発', 1940, 245, 5, 3, ['jp_sci_base_eng'], [], {'unlockAir': ['ki48']}, '九九式双発軽爆撃機の設計・試作・量産体制を確立'],
      ['jp_wpn_ki49', '一〇〇式重爆撃機 呑龍 開発', 1941, 270, 6, 4, ['jp_wpn_ki21'], [], {'unlockAir': ['ki49']}, '一〇〇式重爆撃機 呑龍の設計・試作・量産体制を確立'],
      ['jp_wpn_ki61', '三式戦闘機 飛燕一型 開発', 1943, 295, 7, 5, ['jp_sci_base_eng'], [], {'unlockAir': ['ki61_1']}, '三式戦闘機 飛燕一型の設計・試作・量産体制を確立'],
      ['jp_wpn_ki67', '四式重爆撃機 飛龍 開発', 1944, 295, 7, 6, ['jp_wpn_ki49'], [], {'unlockAir': ['ki67']}, '四式重爆撃機 飛龍の設計・試作・量産体制を確立'],
      ['jp_wpn_ki84', '四式戦闘機 疾風一型 開発', 1944, 295, 7, 7, ['jp_wpn_ki43_2'], [], {'unlockAir': ['ki84_1']}, '四式戦闘機 疾風一型の設計・試作・量産体制を確立'],
      ['jp_wpn_n1k1', '強風一一型（N1K1） 開発', 1943, 295, 7, 0, ['jp_sci_base_eng'], [], {'unlockAir': ['n1k1_kyofu']}, '強風一一型（N1K1）の設計・試作・量産体制を確立'],
      ['jp_wpn_n1k2', '紫電一一型（N1K1-J） 開発', 1944, 295, 7, 1, ['jp_wpn_n1k1'], [], {'unlockAir': ['n1k2_shiden']}, '紫電一一型（N1K1-J）の設計・試作・量産体制を確立'],
      ['jp_wpn_shidenkai', '紫電改（N1K2-J） 開発', 1945, 295, 7, 2, ['jp_wpn_n1k2'], [], {'unlockAir': ['n1k2_shidenkai']}, '紫電改（N1K2-J）の設計・試作・量産体制を確立'],
      ['jp_wpn_zero_11', '零式艦上戦闘機一一型 開発', 1940, 245, 5, 3, ['jp_sci_base_eng'], [], {'unlockAir': ['zero_11']}, '零式艦上戦闘機一一型の設計・試作・量産体制を確立'],
      ['jp_wpn_zero_22', '零式艦上戦闘機二二型 開発', 1942, 295, 7, 4, ['jp_wpn_zero_32'], [], {'unlockAir': ['zero_22']}, '零式艦上戦闘機二二型の設計・試作・量産体制を確立'],
      ['jp_wpn_zero_32', '零式艦上戦闘機三二型 開発', 1942, 295, 7, 5, ['jp_wpn_zero_11'], [], {'unlockAir': ['zero_32']}, '零式艦上戦闘機三二型の設計・試作・量産体制を確立'],
      ['jp_wpn_zero_52', '零式艦上戦闘機五二型 開発', 1943, 295, 7, 6, ['jp_wpn_zero_22'], [], {'unlockAir': ['zero_52']}, '零式艦上戦闘機五二型の設計・試作・量産体制を確立'],
      ['jp_wpn_zero_52c', '零式艦上戦闘機五二丙型 開発', 1944, 295, 7, 7, ['jp_wpn_zero_52'], [], {'unlockAir': ['zero_52c']}, '零式艦上戦闘機五二丙型の設計・試作・量産体制を確立'],
      ['jp_wpn_zero_62', '零式艦上戦闘機六二型 開発', 1945, 295, 7, 0, ['jp_wpn_zero_52c'], [], {'unlockAir': ['zero_62']}, '零式艦上戦闘機六二型の設計・試作・量産体制を確立'],
    ],
  };
  const US_WEAPON_ROWS = {
    weapon_naval: [
      ['us_wpn_baltimore', 'ボルチモア級重巡洋艦 開発', 1941, 270, 6, 1, ['us_sci_base_eng'], [], {'unlockHulls': ['baltimore_ca']}, 'ボルチモア級重巡洋艦の設計・試作・量産体制を確立'],
      ['us_wpn_brooklyn', 'ブルックリン級軽巡洋艦 開発', 1936, 145, 1, 2, ['us_sci_base_eng'], [], {'unlockHulls': ['brooklyn_cl']}, 'ブルックリン級軽巡洋艦の設計・試作・量産体制を確立'],
      ['us_wpn_casablanca', 'カサブランカ級護衛空母 開発', 1942, 295, 7, 3, ['us_sci_base_eng'], [], {'unlockHulls': ['casablanca_cve']}, 'カサブランカ級護衛空母の設計・試作・量産体制を確立'],
      ['us_wpn_cleveland', 'クリーブランド級軽巡洋艦 開発', 1940, 245, 5, 4, ['us_sci_base_eng'], [], {'unlockHulls': ['cleveland_cl']}, 'クリーブランド級軽巡洋艦の設計・試作・量産体制を確立'],
      ['us_wpn_gearing', 'ギアリング級駆逐艦 開発', 1944, 295, 7, 5, ['us_sci_base_eng'], [], {'unlockHulls': ['gearing_dd']}, 'ギアリング級駆逐艦の設計・試作・量産体制を確立'],
      ['us_wpn_gleaves', 'グリーブス級駆逐艦 開発', 1939, 220, 4, 6, ['us_sci_base_eng'], [], {'unlockHulls': ['gleaves_dd']}, 'グリーブス級駆逐艦の設計・試作・量産体制を確立'],
      ['us_wpn_indep', 'インディペンデンス級軽空母 開発', 1942, 295, 7, 7, ['us_sci_base_eng'], [], {'unlockHulls': ['independence_cvl']}, 'インディペンデンス級軽空母の設計・試作・量産体制を確立'],
      ['us_wpn_montana', 'モンタナ級戦艦（if） 開発', 1944, 295, 7, 0, ['us_sci_base_eng'], [], {'unlockHulls': ['montana_bb']}, 'モンタナ級戦艦（if）の設計・試作・量産体制を確立'],
      ['us_wpn_sargo', 'サルゴ級潜水艦 開発', 1937, 170, 2, 1, ['us_sci_base_eng'], [], {'unlockHulls': ['sargo_ss']}, 'サルゴ級潜水艦の設計・試作・量産体制を確立'],
      ['us_wpn_sims', 'シムス級駆逐艦 開発', 1938, 195, 3, 2, ['us_sci_base_eng'], [], {'unlockHulls': ['sims_dd']}, 'シムス級駆逐艦の設計・試作・量産体制を確立'],
      ['us_wpn_sodak', 'サウスダコタ級戦艦 開発', 1939, 220, 4, 3, ['us_sci_base_eng'], [], {'unlockHulls': ['southdakota_bb']}, 'サウスダコタ級戦艦の設計・試作・量産体制を確立'],
      ['us_wpn_sumner', 'アレン・M・サムナー級駆逐艦 開発', 1943, 295, 7, 4, ['us_sci_base_eng'], [], {'unlockHulls': ['allen_sumner_dd']}, 'アレン・M・サムナー級駆逐艦の設計・試作・量産体制を確立'],
      ['us_wpn_tench', 'テンチ級潜水艦 開発', 1944, 295, 7, 5, ['us_sci_base_eng'], [], {'unlockHulls': ['tench_ss']}, 'テンチ級潜水艦の設計・試作・量産体制を確立'],
      ['us_wpn_wichita', 'ウィチタ重巡洋艦 開発', 1937, 170, 2, 6, ['us_sci_base_eng'], [], {'unlockHulls': ['wichita_ca']}, 'ウィチタ重巡洋艦の設計・試作・量産体制を確立'],
    ],
    weapon_army: [
      ['us_mod_m4_jumbo', 'M4シャーマン 装甲増強型（if改修） 開発', 1944, 295, 7, 3, ['us_sci_base_eng'], [], {'unlockUnits': ['m4_jumbo'], 'modKit': 'us_mod_m4_jumbo'}, 'M4シャーマン 装甲増強型（if改修）の設計・試作・量産体制を確立'],
      ['us_wpn_105how', '105mm榴弾砲 M2 開発', 1940, 245, 5, 4, ['us_sci_base_eng'], [], {'unlockUnits': ['us_105_how']}, '105mm榴弾砲 M2の設計・試作・量産体制を確立'],
      ['us_wpn_155how', '155mm榴弾砲 M1 開発', 1942, 295, 7, 5, ['us_sci_base_eng'], [], {'unlockUnits': ['us_155_how']}, '155mm榴弾砲 M1の設計・試作・量産体制を確立'],
      ['us_wpn_57at', '57mm対戦車砲 M1 開発', 1943, 295, 7, 6, ['us_sci_base_eng'], [], {'unlockUnits': ['us_57at']}, '57mm対戦車砲 M1の設計・試作・量産体制を確立'],
      ['us_wpn_76at', '76mm対戦車砲 M5 開発', 1944, 295, 7, 7, ['us_sci_base_eng'], [], {'unlockUnits': ['us_76at']}, '76mm対戦車砲 M5の設計・試作・量産体制を確立'],
      ['us_wpn_m10', 'M10駆逐戦車（ウルヴァリン） 開発', 1942, 295, 7, 0, ['us_sci_base_eng'], [], {'unlockUnits': ['m10_wolverine']}, 'M10駆逐戦車（ウルヴァリン）の設計・試作・量産体制を確立'],
      ['us_wpn_m18', 'M18駆逐戦車（ヘルキャット） 開発', 1944, 295, 7, 1, ['us_sci_base_eng'], [], {'unlockUnits': ['m18_hellcat']}, 'M18駆逐戦車（ヘルキャット）の設計・試作・量産体制を確立'],
      ['us_wpn_m24', 'M24軽戦車（チャーフィー） 開発', 1944, 295, 7, 2, ['us_wpn_m5_stuart'], [], {'unlockUnits': ['m24_chaffee']}, 'M24軽戦車（チャーフィー）の設計・試作・量産体制を確立'],
      ['us_wpn_m29', 'M29ウィーゼル水陸両用車 開発', 1943, 295, 7, 3, ['us_sci_base_eng'], [], {'unlockUnits': ['m29_weasel']}, 'M29ウィーゼル水陸両用車の設計・試作・量産体制を確立'],
      ['us_wpn_m3_half', 'M3ハーフトラック 開発', 1941, 270, 6, 4, ['us_sci_base_eng'], [], {'unlockUnits': ['m3_halftrack']}, 'M3ハーフトラックの設計・試作・量産体制を確立'],
      ['us_wpn_m3_lee', 'M3中戦車（リー） 開発', 1941, 270, 6, 5, ['us_sci_base_eng'], [], {'unlockUnits': ['m3_lee']}, 'M3中戦車（リー）の設計・試作・量産体制を確立'],
      ['us_wpn_m3_stuart', 'M3軽戦車（スチュアート） 開発', 1941, 270, 6, 6, ['us_sci_base_eng'], [], {'unlockUnits': ['m3_stuart']}, 'M3軽戦車（スチュアート）の設計・試作・量産体制を確立'],
      ['us_wpn_m4a3_76', 'M4A3(76)W シャーマン 開発', 1944, 295, 7, 7, ['us_sci_base_eng'], [], {'unlockUnits': ['m4a3_76']}, 'M4A3(76)W シャーマンの設計・試作・量産体制を確立'],
      ['us_wpn_m5_stuart', 'M5軽戦車（スチュアート） 開発', 1942, 295, 7, 0, ['us_wpn_m3_stuart'], [], {'unlockUnits': ['m5_stuart']}, 'M5軽戦車（スチュアート）の設計・試作・量産体制を確立'],
      ['us_wpn_m8', 'M8装甲車（グレイハウンド） 開発', 1943, 295, 7, 1, ['us_sci_base_eng'], [], {'unlockUnits': ['m8_greyhound']}, 'M8装甲車（グレイハウンド）の設計・試作・量産体制を確立'],
    ],
    weapon_air: [
      ['us_mod_b29_inc', 'B-29 焼夷特化型（if改修） 開発', 1945, 295, 7, 1, ['us_sci_base_eng'], [], {'unlockAir': ['b29_incendiary'], 'modKit': 'us_mod_b29_inc'}, 'B-29 焼夷特化型（if改修）の設計・試作・量産体制を確立'],
      ['us_mod_f4u_rocket', 'F4U ロケット・爆装強化型（if改修） 開発', 1944, 295, 7, 2, ['us_sci_base_eng'], [], {'unlockAir': ['f4u_rocket'], 'modKit': 'us_mod_f4u_rocket'}, 'F4U ロケット・爆装強化型（if改修）の設計・試作・量産体制を確立'],
      ['us_wpn_a20', 'A-20 ハボック 開発', 1942, 295, 7, 3, ['us_sci_base_eng'], [], {'unlockAir': ['a20']}, 'A-20 ハボックの設計・試作・量産体制を確立'],
      ['us_wpn_ad1', 'AD-1 スカイレイダー 開発', 1946, 295, 7, 4, ['us_wpn_tbm3'], [], {'unlockAir': ['ad1']}, 'AD-1 スカイレイダーの設計・試作・量産体制を確立'],
      ['us_wpn_b17g', 'B-17G フライングフォートレス 開発', 1943, 295, 7, 5, ['us_sci_base_eng'], [], {'unlockAir': ['b17_g']}, 'B-17G フライングフォートレスの設計・試作・量産体制を確立'],
      ['us_wpn_b24', 'B-24J リベレーター 開発', 1943, 295, 7, 6, ['us_sci_base_eng'], [], {'unlockAir': ['b24_j']}, 'B-24J リベレーターの設計・試作・量産体制を確立'],
      ['us_wpn_b25', 'B-25J ミッチェル 開発', 1943, 295, 7, 7, ['us_sci_base_eng'], [], {'unlockAir': ['b25_j']}, 'B-25J ミッチェルの設計・試作・量産体制を確立'],
      ['us_wpn_b26', 'B-26B マローダー 開発', 1942, 295, 7, 0, ['us_sci_base_eng'], [], {'unlockAir': ['b26_b']}, 'B-26B マローダーの設計・試作・量産体制を確立'],
      ['us_wpn_f4f3', 'F4F-3 ワイルドキャット 開発', 1940, 245, 5, 1, ['us_sci_base_eng'], [], {'unlockAir': ['f4f_3']}, 'F4F-3 ワイルドキャットの設計・試作・量産体制を確立'],
      ['us_wpn_f4u1', 'F4U-1 コルセア 開発', 1943, 295, 7, 2, ['us_sci_base_eng'], [], {'unlockAir': ['f4u_1']}, 'F4U-1 コルセアの設計・試作・量産体制を確立'],
      ['us_wpn_f4u4', 'F4U-4 コルセア 開発', 1945, 295, 7, 3, ['us_sci_base_eng'], [], {'unlockAir': ['f4u_4']}, 'F4U-4 コルセアの設計・試作・量産体制を確立'],
      ['us_wpn_f6f3', 'F6F-3 ヘルキャット 開発', 1943, 295, 7, 4, ['us_sci_base_eng'], [], {'unlockAir': ['f6f_3']}, 'F6F-3 ヘルキャットの設計・試作・量産体制を確立'],
      ['us_wpn_f7f', 'F7F-1 タイガーキャット 開発', 1944, 295, 7, 5, ['us_sci_base_eng'], [], {'unlockAir': ['f7f_1']}, 'F7F-1 タイガーキャットの設計・試作・量産体制を確立'],
      ['us_wpn_f8f', 'F8F-1 ベアキャット 開発', 1945, 295, 7, 6, ['us_sci_base_eng'], [], {'unlockAir': ['f8f_1']}, 'F8F-1 ベアキャットの設計・試作・量産体制を確立'],
      ['us_wpn_fm2', 'FM-2 ワイルドキャット 開発', 1943, 295, 7, 7, ['us_sci_base_eng'], [], {'unlockAir': ['fm2']}, 'FM-2 ワイルドキャットの設計・試作・量産体制を確立'],
      ['us_wpn_p38', 'P-38J ライトニング 開発', 1943, 295, 7, 0, ['us_sci_base_eng'], [], {'unlockAir': ['p38_j']}, 'P-38J ライトニングの設計・試作・量産体制を確立'],
      ['us_wpn_p40', 'P-40N ウォーホーク 開発', 1943, 295, 7, 1, ['us_sci_base_eng'], [], {'unlockAir': ['p40_n']}, 'P-40N ウォーホークの設計・試作・量産体制を確立'],
      ['us_wpn_p47', 'P-47D サンダーボルト 開発', 1943, 295, 7, 2, ['us_sci_base_eng'], [], {'unlockAir': ['p47_d']}, 'P-47D サンダーボルトの設計・試作・量産体制を確立'],
      ['us_wpn_p51b', 'P-51B マスタング 開発', 1943, 295, 7, 3, ['us_sci_base_eng'], [], {'unlockAir': ['p51_b']}, 'P-51B マスタングの設計・試作・量産体制を確立'],
      ['us_wpn_p61', 'P-61 ブラックウィドウ 開発', 1944, 295, 7, 4, ['us_sci_base_eng'], [], {'unlockAir': ['p61']}, 'P-61 ブラックウィドウの設計・試作・量産体制を確立'],
      ['us_wpn_pb4y', 'PB4Y-2 プライバティア 開発', 1944, 295, 7, 5, ['us_sci_base_eng'], [], {'unlockAir': ['pb4y_2']}, 'PB4Y-2 プライバティアの設計・試作・量産体制を確立'],
      ['us_wpn_pbm', 'PBM-3 マリナー 開発', 1942, 295, 7, 6, ['us_sci_base_eng'], [], {'unlockAir': ['pbm_3']}, 'PBM-3 マリナーの設計・試作・量産体制を確立'],
      ['us_wpn_sbd5', 'SBD-5 ドーントレス 開発', 1943, 295, 7, 7, ['us_sci_base_eng'], [], {'unlockAir': ['sbd_5']}, 'SBD-5 ドーントレスの設計・試作・量産体制を確立'],
      ['us_wpn_tbm3', 'TBM-3 アベンジャー 開発', 1944, 295, 7, 0, ['us_sci_base_eng'], [], {'unlockAir': ['tbm_3']}, 'TBM-3 アベンジャーの設計・試作・量産体制を確立'],
    ],
  };
  Object.assign(JP_TECH_ROWS, JP_WEAPON_ROWS); Object.assign(US_TECH_ROWS, US_WEAPON_ROWS);

  // [key, name, minYear, costPts, branch, tier, col, prereq, mutuallyExclusive, extra, desc]
  const JP_DOCTRINE_ROWS = [
    ['jp_doc_night_torp', '夜間水雷強襲・梯形陣突撃戦術', 1935, 30, 'naval_doc', 0, 0, [], [], { formationKey: 'echelon', bonus: { torpMul: 1.12, nightHitMul: 1.12 }, amphibPrep: { nightLandingBonus: 1.20 } }, '夜間梯形陣での魚雷一斉射撃と夜襲練度を強化'],
    ['jp_doc_carrier_div_36', '第一・第二航空戦隊 協同発艦演習戦訓', 1936, 30, 'air_doc', 0, 2, [], [], { formationKey: 'double_column', bonus: { capMul: 1.06, evasionMul: 1.05 } }, '2隻の空母による攻撃隊編制・発着艦管制の基礎戦訓'],
    ['jp_doc_sub_screen', '潜水艦散開線哨戒・漸減邀撃', 1936, 30, 'naval_doc', 0, 4, [], [], { maxSubmarines: 1 }, '単艦広域散開による敵主力艦隊の早期捕捉と一撃離脱雷撃'],
    ['jp_doc_night_infiltration', '夜襲浸透戦術・夜間強襲揚陸訓練', 1935, 25, 'amphib_doc', 0, 6, [], [], { amphibPrep: { nightLandingBonus: 1.32, efficiencyMul: 1.08 } }, '月明・闇夜を利用した奇襲上陸と陸軍歩兵の夜襲白兵戦練度を向上'],
    ['jp_doc_big_gun_decisive', '艦隊決戦・大艦巨砲集中砲撃戦訓', 1938, 45, 'naval_doc', 1, 0, ['jp_doc_night_torp'], ['jp_doc_carrier_mass'], { formationKey: 'line_ahead', bonus: { gunMul: 1.16, nightHitMul: 1.10 } }, '排他分岐（><）：戦艦主砲による昼夜艦隊決戦の砲撃命中・威力を極限強化'],
    ['jp_doc_carrier_mass', '航空艦隊集中運用・アウトレンジ戦法', 1939, 45, 'air_doc', 1, 2, ['jp_doc_carrier_div_36'], ['jp_doc_big_gun_decisive'], { formationKey: 'double_column', bonus: { capMul: 1.10, evasionMul: 1.08 } }, '排他分岐（><）：複数空母の攻撃隊同時発進と機動部隊運用を体系化'],
    ['jp_doc_sub_recon_39', '航空機搭載潜水艦・隠密泊地偵察戦訓', 1939, 40, 'naval_doc', 1, 4, ['jp_doc_sub_screen'], [], { formationKey: 'dispersed', bonus: { evasionMul: 1.05 } }, '巡潜型潜水艦による敵根拠地偵察と哨戒線構築戦訓'],
    ['jp_doc_china_landing', '大陸渡洋爆撃・敵前強襲上陸戦訓', 1938, 40, 'amphib_doc', 1, 6, ['jp_doc_night_infiltration'], [], { amphibPrep: { efficiencyMul: 1.14, suppressHours: 4 } }, '日中戦争の実戦経験に基づく上陸船団護衛と対地爆撃協同'],
    ['jp_doc_torpedo_cruiser_41', '重雷装艦隊・遠距離酸素魚雷斉射戦訓', 1941, 55, 'naval_doc', 2, 0, ['jp_doc_night_torp'], [], { formationKey: 'echelon', bonus: { torpMul: 1.18, nightHitMul: 1.16 } }, '軽巡・駆逐艦の九三式酸素魚雷による20km級遠距離一斉雷撃戦法'],
    ['jp_doc_ring_aa', '輪型陣対空防御・直掩管制改善', 1942, 65, 'air_doc', 2, 2, ['jp_doc_carrier_mass'], [], { formationKey: 'ring', bonus: { aaMul: 1.15, capMul: 1.14 } }, '空母戦の戦訓から輪型陣防空・直掩機誘導を改善'],
    ['jp_doc_sub_attrition', '艦隊決戦漸減・大型艦狙撃ドクトリン', 1942, 55, 'naval_doc', 2, 4, ['jp_doc_sub_recon_39'], ['jp_doc_wolfpack'], { formationKey: 'dispersed', bonus: { evasionMul: 1.08 } }, '排他分岐（><）：空母・戦艦など主力艦への単艦隠密雷撃精度を重視'],
    ['jp_doc_wolfpack', '通商破壊・潜水艦群狼戦術（ウルフパック）', 1942, 60, 'naval_doc', 2, 5, ['jp_doc_sub_recon_39'], ['jp_doc_sub_attrition'], { maxSubmarines: 3 }, '排他分岐（><）：最大3隻までの潜水隊編成と船団包囲雷撃を解禁'],
    ['jp_doc_amphib_support', '逆上陸支援射撃・戦艦対地砲撃戦訓', 1942, 55, 'amphib_doc', 2, 6, ['jp_doc_china_landing'], [], { amphibPrep: { allowedRoles: ['DD', 'CL', 'CA', 'BB'], efficiencyMul: 1.20, suppressHours: 4 } }, '飛行場・水際陣地砲撃の戦訓により、戦艦を含む支援砲撃と水際制圧を体系化'],
    ['jp_doc_asw_convoy', '海上護衛総司令部・対潜掃討戦訓', 1943, 75, 'naval_doc', 3, 2, ['jp_doc_ring_aa'], [], { formationKey: 'dispersed', bonus: { aswMul: 1.28, evasionMul: 1.10 }, unlockHulls: ['ao_tl2', 'tp_2a_standard', 'tp_aa_escort_ship'] }, '海上護衛総司令部の創設により船団散開・対潜制圧ドクトリンを確立し、戦時急造TL2型油槽船・2A型輸送船および防空基幹船の建造を解禁'],
    ['jp_doc_island_fortress', '島嶼縦深陣地・水際撃滅防衛戦訓', 1943, 65, 'amphib_doc', 3, 6, ['jp_doc_amphib_support'], [], { amphibPrep: { efficiencyMul: 1.26, suppressHours: 5 } }, 'ガダルカナル以降の戦訓に基づく洞窟陣地構築と統合火力支援の確立'],
    ['jp_doc_radar_night_1945', '電探連動夜間砲雷撃戦・全天候機動戦訓', 1944, 85, 'naval_doc', 4, 1, ['jp_doc_torpedo_cruiser_41', 'jp_doc_asw_convoy'], [], { formationKey: 'echelon', bonus: { nightHitMul: 1.24, gunMul: 1.18, torpMul: 1.22 }, radarFirstStrikeProb: 0.45 }, '電探測距と伝統の夜間水雷戦術を融合させた新世代夜戦ドクトリン'],
    ['jp_doc_joint_air_sea_45', '基地・機動部隊連動アウトレンジ打撃戦訓', 1945, 85, 'air_doc', 4, 3, ['jp_doc_asw_convoy'], [], { formationKey: 'ring', bonus: { aaMul: 1.22, capMul: 1.20 } }, '前線基地航空隊と空母艦載機の波状攻撃連携ドクトリン'],
    ['jp_doc_decisive_homeland', '立体防空・海空特攻統合邀撃ドクトリン', 1946, 95, 'air_doc', 5, 3, ['jp_doc_radar_night_1945', 'jp_doc_island_fortress'], [], { formationKey: 'ring', bonus: { aaMul: 1.30, capMul: 1.24, aswMul: 1.36 } }, '基地航空隊・要塞防空網・潜水艦隊を一体化した最終防衛戦訓'],
    ['jp_doc_floatplane_search', '水上偵察機艦隊索敵', 1935, 25, 'recon_doc', 0, 1, [], [], { recon: { floatplaneSearch: true, detectionMul: 1.05 } }, '巡洋艦・戦艦の水上偵察機を艦隊索敵の主軸とする運用を体系化（水偵艦隊の索敵線上限+1・発見率+5%）'],
    ['jp_doc_two_stage_search', '二段索敵', 1938, 40, 'recon_doc', 1, 1, ['jp_doc_floatplane_search'], [], { recon: { twoStageSearch: true } }, '総機数を配分し、第一波は遠距離、第二波（約1/3・2時間遅れ）は近距離を索敵して見逃しを減らす'],
    ['jp_doc_shadow_contact', '触接交代・強硬偵察', 1942, 55, 'recon_doc', 2, 1, ['jp_doc_two_stage_search'], [], { recon: { shadowTurnsBonus: 2, shadowEscapeMul: 0.80, maxLinesBonus: 1 } }, '触接機の交代と低空強硬偵察により追尾監視を持続（触接+2時間・被撃墜-20%・索敵線上限+1）'],
    ['jp_doc_air_defense_warning', '防空見張り・電探警戒', 1943, 65, 'recon_doc', 3, 1, ['jp_doc_shadow_contact'], [], { recon: { airDefenseDetectBonusNm: 25, scrambleMul: 1.15 } }, '見張り・電探・通信の警戒網整備で空襲探知と迎撃発進を高速化（防空探知+25nm・迎撃+15%）']
  ];

  const US_DOCTRINE_ROWS = [
    ['us_doc_battleline_gun', '大艦戦列砲撃・オレンジ計画渡洋進攻戦訓', 1935, 30, 'naval_doc', 0, 0, [], [], { formationKey: 'line_ahead', bonus: { gunMul: 1.12 } }, '戦艦戦列による遠距離砲撃と中部太平洋渡洋進攻計画の標準戦術'],
    ['us_doc_fleet_problem_cv', 'フリート・プロブレム演習・空母独立運用戦訓', 1937, 35, 'air_doc', 0, 2, [], [], { formationKey: 'double_column', bonus: { capMul: 1.08 } }, '戦艦戦列から空母機動部隊を分離運用する大演習戦訓'],
    ['us_doc_amphib_fire', '海兵隊水陸両用・事前艦砲支援ドクトリン', 1938, 35, 'amphib_doc', 0, 6, [], [], { amphibPrep: { allowedRoles: ['DD', 'CL', 'CA', 'BB'], efficiencyMul: 1.22, mineClearProb: 0.25, suppressHours: 5 } }, '観測機連携による戦艦・巡洋艦の事前準備砲撃と駆逐艦の機雷掃海を標準化'],
    ['us_doc_radar_gunnery', 'SG水上電探夜間先制射撃ドクトリン', 1942, 55, 'naval_doc', 1, 0, ['us_doc_battleline_gun'], [], { formationKey: 'line_ahead', bonus: { gunMul: 1.14, nightHitMul: 1.24 }, radarFirstStrikeProb: 0.60 }, '夜戦の戦訓を反映し、マイクロ波電探測距による夜間先制砲撃を徹底'],
    ['us_doc_fdo_ring', 'FDO戦闘機管制・輪型陣防空（サッチウィーブ）', 1941, 40, 'air_doc', 1, 2, ['us_doc_fleet_problem_cv'], [], { formationKey: 'ring', bonus: { aaMul: 1.16, capMul: 1.20 } }, 'レーダー誘導による直掩戦闘機管制と空母輪型陣・二機編隊空戦戦法の確立'],
    ['us_doc_sub_war_patrol', '無制限潜水艦作戦・通商路封鎖ドクトリン', 1942, 45, 'naval_doc', 1, 4, [], [], { maxSubmarines: 1, formationKey: 'dispersed', bonus: { evasionMul: 1.06 } }, '日本本土〜南方資源航路への長距離潜水艦哨戒ドクトリン'],
    ['us_doc_taskforce_multi', '高速空母任務部隊（TF38/58型）集中打撃', 1943, 70, 'air_doc', 2, 1, ['us_doc_fdo_ring'], ['us_doc_dispersed_raids'], { formationKey: 'ring', bonus: { aaMul: 1.28, capMul: 1.26, evasionMul: 1.08 } }, '排他分岐（><）：4個空母群を集中運用し、圧倒的防空傘と同時集中打撃を行う主力決戦ドクトリン'],
    ['us_doc_dispersed_raids', '分散機動部隊・広域同時制圧ドクトリン', 1943, 70, 'air_doc', 2, 3, ['us_doc_fdo_ring'], ['us_doc_taskforce_multi'], { formationKey: 'dispersed', bonus: { capMul: 1.18, evasionMul: 1.14 } }, '排他分岐（><）：複数海域へ機動部隊を分散展開し、敵の防衛網を同時に麻痺させる広域制圧ドクトリン'],
    ['us_doc_wolfpack', '群狼作戦（Coordinated Attack Group）', 1943, 60, 'naval_doc', 2, 4, ['us_doc_sub_war_patrol'], [], { maxSubmarines: 3 }, 'レーダー連携による最大3隻までの潜水隊編成・同時集中雷撃を解禁'],
    ['us_doc_sfcp_assault', '統合火力支援班（SFCP）・要塞破砕戦訓', 1943, 70, 'amphib_doc', 2, 6, ['us_doc_amphib_fire'], [], { amphibPrep: { allowedRoles: ['DD', 'CL', 'CA', 'BB', 'APD'], efficiencyMul: 1.48, mineClearProb: 0.45, suppressHours: 6 } }, '上陸戦の戦訓によりトーチカ直接射撃とロケット弾近接制圧を確立'],
    ['us_doc_night_dd_torp', '駆逐戦隊レーダー雷撃戦術（アーレイ・バーク戦訓）', 1943, 65, 'naval_doc', 3, 0, ['us_doc_radar_gunnery'], [], { formationKey: 'echelon', bonus: { torpMul: 1.20, nightHitMul: 1.28 } }, '電探誘導による駆逐戦隊の夜間先制魚雷斉射と高速離脱戦法'],
    ['us_doc_hunter_killer', 'ハンターキラー対潜掃討ドクトリン', 1943, 65, 'naval_doc', 3, 4, ['us_doc_wolfpack'], [], { formationKey: 'double_column', bonus: { aswMul: 1.32 } }, '護衛空母・護衛駆逐艦と哨戒機の連携による潜水艦包囲撃滅戦術'],
    ['us_doc_joint_amphib_45', '海空陸統合上陸作戦（ダウンフォール型作戦計画）', 1945, 85, 'amphib_doc', 4, 6, ['us_doc_sfcp_assault'], [], { amphibPrep: { allowedRoles: ['DD', 'CL', 'CA', 'BB', 'APD', 'CV'], efficiencyMul: 1.65, mineClearProb: 0.65, suppressHours: 8 } }, '艦上機近接航空支援と大規模艦砲射撃を完全同期させた最終強襲上陸体系'],
    ['us_doc_strategic_deterrence', '戦略爆撃・統合核抑止ドクトリン', 1946, 95, 'air_doc', 5, 3, ['us_doc_hunter_killer', 'us_doc_joint_amphib_45'], [], { formationKey: 'ring', bonus: { aaMul: 1.36, capMul: 1.32, gunMul: 1.20 } }, '制海権・制空権・戦略爆撃・核抑止力を統合した戦後米国統合参謀本部ドクトリン'],
    ['us_doc_scout_bombing', '偵察爆撃飛行隊索敵', 1936, 25, 'recon_doc', 0, 1, [], [], { recon: { maxLinesBonus: 1, detectionMul: 1.05 } }, '空母偵察爆撃飛行隊（VS）による扇形索敵を標準化（索敵線上限+1・発見率+5%）'],
    ['us_doc_two_stage_search', '二段索敵・哨戒線', 1941, 40, 'recon_doc', 1, 1, ['us_doc_scout_bombing'], [], { recon: { twoStageSearch: true } }, '総機数を配分し、第一波は遠距離、第二波（約1/3・2時間遅れ）は近距離を索敵する哨戒線で見逃しを減らす'],
    ['us_doc_shadow_contact', '触接・報告統制', 1942, 50, 'recon_doc', 2, 7, ['us_doc_two_stage_search'], [], { recon: { shadowTurnsBonus: 2, detectionMul: 1.06 } }, '触接報告の標準化と交代運用で追尾監視を持続（触接+2時間・発見率+6%）'],
    ['us_doc_radar_picket', 'レーダーピケット早期警戒', 1944, 70, 'recon_doc', 3, 1, ['us_doc_shadow_contact'], [], { recon: { airDefenseDetectBonusNm: 45, scrambleMul: 1.20, lastContactTurns: 9 } }, '前方哨戒艦とレーダー網による早期警戒（防空探知+45nm・迎撃+20%・残像9ターン）']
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

  const getTreeBaseSide = (side = 'JP') => TECH_TREE_DEFS[side] ? side : (['JP', 'IT', 'DE', 'MAN', 'TH'].includes(side) ? 'JP' : 'US');

  function isNodeLockedByExclusion(factionState, node) {
    if (!factionState || !node || !node.mutuallyExclusive?.length) return false;
    const unlocked = new Set([...(factionState.unlockedTechs || []), ...(factionState.unlockedDoctrines || [])]);
    return node.mutuallyExclusive.some((exKey) => unlocked.has(exKey));
  }

  const isWeaponNode = (n) => { const e = n?.effect || {}; return Boolean(e.unlockHulls?.length || e.unlockAir?.length || e.unlockUnits?.length || e.torpedoKey || e.nukeUnlocked || e.modKit) || String(n?.tab || '').startsWith('weapon_'); };
  const WEAPON_TAB_OF = { naval: 'weapon_naval', army: 'weapon_army', air: 'weapon_air', science: 'weapon_naval' };
  function getTreeNodesByTab(side = 'JP', tabKey = 'weapon_naval') {
    const baseSide = getTreeBaseSide(side);
    let list;
    if (tabKey === 'doctrine') list = (DOCTRINE_TREE_DEFS[baseSide] || []).map((n) => ({ ...n, nodeType: 'doctrine' }));
    else if (String(tabKey).startsWith('weapon_')) list = (TECH_TREE_DEFS[baseSide] || []).filter((n) => isWeaponNode(n) && (n.tab === tabKey || WEAPON_TAB_OF[n.tab] === tabKey)).map((n) => ({ ...n, nodeType: 'tech', weapon: true }));
    else list = (TECH_TREE_DEFS[baseSide] || []).filter((n) => n.tab === tabKey && !isWeaponNode(n)).map((n) => ({ ...n, nodeType: 'tech' }));
    return list.sort((a, b) => (a.tier - b.tier) || (a.col - b.col));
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
    zero: ['zero_11', 'zero_21', 'zero_32', 'zero_22', 'zero_52', 'zero_52c', 'zero_62'],
    ki43: ['ki27_97', 'ki43_1', 'ki43_2', 'ki84_1'], shiden: ['n1k1_kyofu', 'n1k2_shiden', 'n1k2_shidenkai'],
    val: ['d3a_96', 'val_11', 'd4y_1'], kate: ['kate_12', 'b6n_2', 'b7a_ryusei'], betty: ['betty_11', 'betty_22'],
    wildcat: ['f4f_3', 'f4f_4', 'fm2'], hellcat: ['f6f_3', 'f6f_hellcat', 'f8f_1'], corsair: ['f4u_1', 'f4u_corsair', 'f4u_4'],
    sbd: ['sbd_3', 'sbd_5', 'sb2c_helldiver'], tbf: ['tbf_1', 'tbm_3', 'ad1'], pby: ['pby_5', 'pbm_3'],
    b17: ['b17_e', 'b17_g'], mustang: ['p51_b', 'p51_mustang'],
    chiha: ['type97_chiha', 'type97_shinhoto', 'type1_chihe', 'type3_chinu', 'type4_chito'],
    sherman: ['m4_sherman', 'm4a3_76'], stuart: ['m3_stuart', 'm5_stuart', 'm24_chaffee']
  };
  const WEAPON_MOD_KITS = {
    jp_mod_zero_armor: { from: 'zero_52', to: 'zero_armor', kind: 'air', label: '零戦 防弾・機銃増強', tradeoff: '防御増／速度・航続減' },
    jp_mod_zero_engine: { from: 'zero_52', to: 'zero_engine', kind: 'air', label: '零戦 エンジン換装', tradeoff: '速度・空戦増／航続減' },
    jp_mod_chiha_long: { from: 'type97_chiha', to: 'type97_longgun', kind: 'ground', label: '九七式中戦車 長砲身換装', tradeoff: '対装甲増／機動性減' },
    us_mod_f4u_rocket: { from: 'f4u_corsair', to: 'f4u_rocket', kind: 'air', label: 'F4U ロケット・爆装強化', tradeoff: '対地・対艦増／速度減' },
    us_mod_b29_inc: { from: 'b29_superfortress', to: 'b29_incendiary', kind: 'air', label: 'B-29 焼夷特化', tradeoff: '爆装増／防御減' },
    us_mod_m4_jumbo: { from: 'm4_sherman', to: 'm4_jumbo', kind: 'ground', label: 'M4 装甲増強', tradeoff: '装甲増／機動性減' }
  };
  // 現地改修: 備蓄・拠点配備の旧型を改修型へ変換（鉄鋼・アルミ消費、1回最大24）
  function applyFieldRefit(state, side, kitKey, maxCount = 24) {
    const kit = WEAPON_MOD_KITS[kitKey];
    if (!state || !kit) return { ok: false, reason: '改修キットが見つかりません。' };
    const f = state.factions?.[side];
    if (!(f?.unlockedTechs || []).includes(kitKey)) return { ok: false, reason: '改修キットが未開発です。' };
    let budget = Math.max(0, Math.min(24, maxCount | 0)), done = 0;
    const pool = state.stockpile;
    const convertBag = (bag) => {
      if (!bag || budget <= 0) return;
      const n = Math.min(budget, bag[kit.from] || 0);
      if (n > 0) { bag[kit.from] -= n; bag[kit.to] = (bag[kit.to] || 0) + n; budget -= n; done += n; }
    };
    if (pool && typeof pool === 'object') { convertBag(kit.kind === 'air' ? pool.aircraft : pool.weapons); }
    (state.bases || []).filter((b) => b.owner === side).forEach((b) => convertBag(kit.kind === 'air' ? b.airUnits : null));
    if (!done) return { ok: false, reason: '改修対象の旧型が備蓄・拠点にありません。' };
    return { ok: true, converted: done, summary: `【現地改修】${kit.label}: ${done}を改修型へ変換（${kit.tradeoff}）` };
  }

  function getMaxResearchSlots(factionState, side = 'JP') {
    const baseSlots = getTreeBaseSide(side) === 'US' ? 3 : 2;
    return Math.min(4, baseSlots + (factionState?.techBonuses?.researchSlotsBonus || 0));
  }

  function ensureFactionProgression(factionState, side = 'JP', eraYear = 1942) {
    if (!factionState || typeof factionState !== 'object') return;
    const baseSide = getTreeBaseSide(side);
    if (!factionState.techBonuses) factionState.techBonuses = {};
    if (!factionState.doctrine) factionState.doctrine = { formationBonuses: {} };
    if (!factionState.doctrine.formationBonuses) factionState.doctrine.formationBonuses = {};

    if (!Array.isArray(factionState.unlockedTechs)) {
      factionState.unlockedTechs = (TECH_TREE_DEFS[baseSide] || [])
        .filter((t) => t.minYear < eraYear && !t.mutuallyExclusive?.length)
        .map((t) => t.key);
    }
    if (!Array.isArray(factionState.unlockedDoctrines)) {
      factionState.unlockedDoctrines = (DOCTRINE_TREE_DEFS[baseSide] || [])
        .filter((d) => d.minYear < eraYear && !d.mutuallyExclusive?.length)
        .map((d) => d.key);
    }
    if (!factionState.techProgress || typeof factionState.techProgress !== 'object') factionState.techProgress = {};
    if (!Array.isArray(factionState.activeResearchKeys)) factionState.activeResearchKeys = [];
    if (typeof factionState.doctrinePoints !== 'number') factionState.doctrinePoints = eraYear >= 1942 ? 30 : 0;
    if (typeof factionState.trainingDoctrinePointsEarned !== 'number') factionState.trainingDoctrinePointsEarned = 0;
    recalculateFactionModifiers(factionState, side);
  }

  function recalculateFactionModifiers(factionState, side = 'JP') {
    if (!factionState) return;
    const baseSide = getTreeBaseSide(side);
    const tb = {
      shipAaMul: 1, shipAswMul: 1, baseAaMul: 1, machineryMul: 1, amphibPrepEffMul: 1,
      buildSpeedMul: 1, industryProdMul: 1, researchSlotsBonus: 0,
      surfaceRadarBonusNm: 0, airRadarBonusNm: 0, sigintBonus: 0, antiSigintBonus: 0,
      groundAttackMul: 1, groundDefenseMul: 1,
      airRangeMul: 1, airEvasionMul: 1, airSurvivabilityMul: 1, bombHitMul: 1, guidedMunitionMul: 1,
      groundModernized: false, subTorpFix: false, nukeUnlocked: false,
      unlockedHulls: [], unlockedUnits: [], unlockedAir: []
    };
    let torpKey = baseSide === 'JP' ? 'type91_mod1' : 'mk13_early';

    const hullSet = new Set();
    const unitSet = new Set();
    const airSet = new Set();

    (TECH_TREE_DEFS[baseSide] || []).forEach((node) => {
      if (!(factionState.unlockedTechs || []).includes(node.key)) return;
      const ef = node.effect || {};
      [
        'shipAaMul', 'shipAswMul', 'baseAaMul', 'machineryMul', 'amphibPrepEffMul',
        'buildSpeedMul', 'industryProdMul', 'surfaceRadarBonusNm', 'airRadarBonusNm',
        'sigintBonus', 'antiSigintBonus', 'groundAttackMul', 'groundDefenseMul',
        'airRangeMul', 'airEvasionMul', 'airSurvivabilityMul', 'bombHitMul', 'guidedMunitionMul'
      ].forEach((k) => {
        if (ef[k]) tb[k] = Math.max(tb[k], ef[k]);
      });
      if (ef.researchSlotsBonus) tb.researchSlotsBonus += ef.researchSlotsBonus;
      if (ef.groundModernized) tb.groundModernized = true;
      if (ef.subTorpFix) tb.subTorpFix = true;
      if (ef.nukeUnlocked) tb.nukeUnlocked = true;
      if (ef.torpedoKey) torpKey = ef.torpedoKey;
      if (Array.isArray(ef.unlockHulls)) ef.unlockHulls.forEach((h) => hullSet.add(h));
      if (Array.isArray(ef.unlockUnits)) ef.unlockUnits.forEach((u) => unitSet.add(u));
      if (Array.isArray(ef.unlockAir)) ef.unlockAir.forEach((a) => airSet.add(a));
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
    let radarProb = baseSide === 'US' ? 0.25 : 0.10, maxSubs = 1;
    const amphibPrep = baseSide === 'US'
      ? { allowedRoles: ['DD', 'CL', 'CA', 'BB'], efficiencyMul: 1.15, mineClearProb: 0.20, suppressHours: 4, nightLandingBonus: 1.0 }
      : { allowedRoles: ['DD', 'CL', 'CA'], efficiencyMul: 0.85, mineClearProb: 0.0, suppressHours: 3, nightLandingBonus: 1.22 };

    (DOCTRINE_TREE_DEFS[baseSide] || []).forEach((node) => {
      if (!(factionState.unlockedDoctrines || []).includes(node.key)) return;
      if (node.formationKey && node.bonus) {
        const cur = fb[node.formationKey] || {}, next = { ...cur };
        Object.entries(node.bonus).forEach(([bk, val]) => { next[bk] = Math.max(cur[bk] || 1, val); });
        fb[node.formationKey] = next;
      }
      if (node.amphibPrep) {
        if (Array.isArray(node.amphibPrep.allowedRoles)) amphibPrep.allowedRoles = Array.from(new Set([...amphibPrep.allowedRoles, ...node.amphibPrep.allowedRoles]));
        ['efficiencyMul', 'mineClearProb', 'suppressHours', 'nightLandingBonus'].forEach((k) => {
          if (typeof node.amphibPrep[k] === 'number') amphibPrep[k] = Math.max(amphibPrep[k], node.amphibPrep[k]);
        });
      }
      applyRecon(node.recon);
      if (typeof node.radarFirstStrikeProb === 'number') radarProb = Math.max(radarProb, node.radarFirstStrikeProb);
      if (typeof node.maxSubmarines === 'number') maxSubs = Math.max(maxSubs, node.maxSubmarines);
      if (Array.isArray(node.unlockHulls)) node.unlockHulls.forEach((h) => hullSet.add(h));
      if (Array.isArray(node.unlockUnits)) node.unlockUnits.forEach((u) => unitSet.add(u));
    });

    tb.unlockedHulls = Array.from(hullSet);
    tb.unlockedUnits = Array.from(unitSet);
    tb.unlockedAir = Array.from(airSet);

    factionState.torpedoKey = factionState.manualTorpedoKey || torpKey;
    factionState.techBonuses = { ...factionState.techBonuses, ...tb, torpedoKey: factionState.torpedoKey };

    amphibPrep.efficiencyMul = Number((amphibPrep.efficiencyMul * (tb.amphibPrepEffMul || 1)).toFixed(2));
    factionState.amphibPrep = amphibPrep;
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

  function isHullUnlocked(factionState, side, hullKey, eraYear = 1942) {
    if (!hullKey) return true;
    const baseSide = getTreeBaseSide(side);
    const reqEntries = [
      ...(TECH_TREE_DEFS[baseSide] || [])
        .filter((n) => Array.isArray(n.effect?.unlockHulls) && n.effect.unlockHulls.includes(hullKey))
        .map((node) => ({ node, isDoctrine: false })),
      ...(DOCTRINE_TREE_DEFS[baseSide] || [])
        .filter((n) => Array.isArray(n.unlockHulls) && n.unlockHulls.includes(hullKey))
        .map((node) => ({ node, isDoctrine: true }))
    ];
    return isItemUnlockedByNodes(reqEntries, factionState, eraYear);
  }

  function isUnitUnlocked(factionState, side, unitKey, eraYear = 1942) {
    if (!unitKey) return true;
    const baseSide = getTreeBaseSide(side);
    const reqEntries = [
      ...(TECH_TREE_DEFS[baseSide] || [])
        .filter((n) => Array.isArray(n.effect?.unlockUnits) && n.effect.unlockUnits.includes(unitKey))
        .map((node) => ({ node, isDoctrine: false })),
      ...(DOCTRINE_TREE_DEFS[baseSide] || [])
        .filter((n) => Array.isArray(n.unlockUnits) && n.unlockUnits.includes(unitKey))
        .map((node) => ({ node, isDoctrine: true }))
    ];
    return isItemUnlockedByNodes(reqEntries, factionState, eraYear);
  }

  function isAircraftUnlocked(factionState, side, airKey, eraYear = 1942) {
    if (!airKey) return true;
    const baseSide = getTreeBaseSide(side);
    const reqEntries = (TECH_TREE_DEFS[baseSide] || [])
      .filter((n) => Array.isArray(n.effect?.unlockAir) && n.effect.unlockAir.includes(airKey))
      .map((node) => ({ node, isDoctrine: false }));
    return isItemUnlockedByNodes(reqEntries, factionState, eraYear);
  }

  const TECH_STAT_META = {
    buildSpeedMul:       { label: '新造艦建艦速度', kind: 'pctMul', group: '造船・工業' },
    industryProdMul:     { label: '全拠点13物資・精製生産量', kind: 'pctMul', group: '造船・工業' },
    machineryMul:        { label: '設営重機・滑走路復旧効率', kind: 'pctMul', group: '造船・工業' },
    shipAaMul:           { label: '全艦艇 対空火力', kind: 'pctMul', group: '海軍戦闘' },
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
        if (sc.role === 'CV') specText = `搭載機 ${sc.airCap}機 / 最大速力 ${sc.maxKt}kt / 対空 ${sc.aa}`;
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

    if (node.nodeType === 'doctrine') {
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
            detail: `対応艦種: ${roleNames}（従来は戦艦・空母の支援砲撃に制限あり）`,
            isUpgrade: true
          });
        }
        const apParts = [];
        if (ap.efficiencyMul) apParts.push(`水際制圧効率 ×${ap.efficiencyMul.toFixed(2)}`);
        if (ap.mineClearProb) apParts.push(`随伴駆逐艦の機雷掃海率 ${Math.round(ap.mineClearProb * 100)}%`);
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
            ? `単艦行動制限を解除し、最大 ${node.maxSubmarines}隻 までの潜水隊（群狼同時雷撃）を編成可能`
            : '単艦広域散開哨戒ドクトリンを確立（上限1隻）',
          isUpgrade: node.maxSubmarines > 1
        });
      }
      const docHulls = Array.from(new Set([...(node.unlockHulls || []), ...(node.unlockUnits || [])]));
      if (docHulls.length) appendHullUnlockDetails(docHulls);
    } else {
      const ef = node.effect || {};
      if (ef.researchSlotsBonus) {
        const curSlots = getMaxResearchSlots(factionState, side);
        badges.push(`[研究] 同時研究枠 +${ef.researchSlotsBonus}`);
        lines.push({
          cat: '研究機関拡張',
          label: `同時並行研究枠 +${ef.researchSlotsBonus}枠`,
          detail: isUnlocked ? `適用済（現在 ${curSlots}/4枠）` : `現在 ${curSlots}枠 → 習得後 ${Math.min(4, curSlots + ef.researchSlotsBonus)}枠（最大4枠）`,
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
      if (ef.groundModernized) {
        badges.push('[陸] 陸軍装備近代化基準達成');
        lines.push({ cat: '陸軍編成刷新', label: '野戦師団の機甲・重砲標準装備化', detail: '地上戦および拠点攻防における近代化師団基準を達成', isUpgrade: true });
      }
      if (ef.nukeUnlocked) {
        badges.push('[核] 原子爆弾実戦配備');
        lines.push({ cat: '戦略決戦兵器', label: '原子爆弾（核兵器）開発完了', detail: '戦略最終段階における決戦兵器能力を解禁', isUpgrade: true });
      }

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

    const exclusiveNames = (node.mutuallyExclusive || [])
      .map((ek) => allNodes.find((x) => x.key === ek)?.name)
      .filter(Boolean);

    const leadsToNames = allNodes
      .filter((x) => Array.isArray(x.prereq) && x.prereq.includes(node.key))
      .map((x) => x.name);

    if (!badges.length && leadsToNames.length) {
      badges.push(`[前提] 後続技術 ${leadsToNames.length}件の前提`);
    }

    return { badges, lines, exclusiveNames, leadsToNames };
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
    if (rd) items.push({ label: '偵察ドクトリン', value: `第${rd.stage || 1}段階 ${rd.stageLabel || '初期索敵'}（索敵線最大${5 + (rd.maxLinesBonus || 0)}線${rd.twoStageSearch ? '・二段索敵可' : ''}${rd.nightRecon ? '・夜間索敵可' : ''}）` });
    if (tb.nukeUnlocked) items.push({ label: '決戦兵器', value: '原子爆弾配備済' });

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

  function setManualTorpedoType(factionState, side, torpKey) {
    if (!factionState) return { ok: false, reason: '陣営データが見つかりません。' };
    const profiles = global.SolomonAircraft?.TORPEDO_PROFILES?.[getTreeBaseSide(side)];
    if (!profiles?.variants?.[torpKey]) return { ok: false, reason: '指定された魚雷種別が見つかりません。' };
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
    if (!n || factionState.unlockedTechs.includes(techKey) || isNodeLockedByExclusion(factionState, n) || eraYear < n.minYear || (n.prereq || []).some((pk) => !factionState.unlockedTechs.includes(pk))) {
      return { ok: false, reason: '年代または前提条件を満たしていないため研究開始できません。' };
    }
    cur.add(techKey);
    factionState.activeResearchKeys = Array.from(cur);
    return { ok: true, activeResearchKeys: factionState.activeResearchKeys };
  }

  // 13物資対応：基地訓練時の燃料減算を内訳（avgas / diesel / heavyOil）へ反映し合算値を同期する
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
    if (!strategicState) return { canTrain: false, reason: '戦略データが初期化されていません。', btnLabel: '訓練不可' };
    const isAllied = global.SolomonLogistics?.isAlliedFaction || ((a, b) => a === b);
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
      const base = (strategicState.bases || []).find((b) => b.id === unitId && (b.owner === side || isAllied(b.owner, side)));
      if (!base) return { canTrain: false, reason: '対象拠点が見つかりません。', btnLabel: '拠点不在' };
      const lastTurn = base.trainedTurn || 0;
      if (lastTurn > 0 && (turn - lastTurn) < TRAIN_COOLDOWN_TURNS) {
        const remT = TRAIN_COOLDOWN_TURNS - (turn - lastTurn);
        return { canTrain: false, reason: `${base.short}は演習後の整備期間中です（あと${remT}ターン／${remT * 3}日後に再実施可能）。`, btnLabel: `整備中(残${remT}T)` };
      }
      const totalAir = Object.values(base.airUnits || {}).reduce((a, c) => a + (c || 0), 0);
      const totalMen = (base.groundUnits || []).filter((u) => u.owner === side || isAllied(u.owner, side)).reduce((a, u) => a + (u.manpower || 0), 0);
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

    const isAllied = global.SolomonLogistics?.isAlliedFaction || ((a, b) => a === b);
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
      const base = (strategicState.bases || []).find((b) => b.id === unitId && (b.owner === side || isAllied(b.owner, side)));
      const totalAir = Object.values(base.airUnits || {}).reduce((a, c) => a + (c || 0), 0);
      const totalMen = (base.groundUnits || []).filter((u) => u.owner === side || isAllied(u.owner, side)).reduce((a, u) => a + (u.manpower || 0), 0);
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

  function scoreAiTechNode(node, baseSide) {
    let score = 100 - (node.tier || 0) * 10;
    const ef = node.effect || {};
    if (ef.researchSlotsBonus) score += 45;
    if (ef.industryProdMul || ef.buildSpeedMul) score += 30;
    if (ef.surfaceRadarBonusNm || ef.airRadarBonusNm) score += 35;
    if (ef.recon) score += 30;
    if (ef.subTorpFix || ef.torpedoKey) score += 32;
    if (Array.isArray(ef.unlockAir) && ef.unlockAir.length) score += 28;
    if (ef.modKit) score += 18; if (String(node.tab || '').startsWith('weapon_')) score += 12;
    if (Array.isArray(ef.unlockHulls) && ef.unlockHulls.length) score += 25;
    if (baseSide === 'US' && node.key === 'us_air_usaaf_priority') score -= 18;
    if (baseSide === 'JP' && node.key === 'jp_doc_wolfpack') score -= 15;
    return score;
  }

  function advanceFactionResearchAndDoctrine(battleState, elapsedDays = 1, isAI = true) {
    const logs = [];
    if (!battleState || elapsedDays <= 0 || battleState.mode !== 'strategic') return logs;
    const eraYear = battleState.eraYear || 1942, playerSide = battleState.playerSide || 'JP';
    const allFactions = global.SolomonLogistics?.ALL_FACTIONS || ['JP', 'US', 'UK', 'NL', 'AU', 'IT', 'DE', 'CN', 'CCP', 'MAN', 'TH'];

    allFactions.forEach((side) => {
      if ((isAI && side === playerSide) || (!isAI && side !== playerSide)) return;
      const fState = battleState.factions?.[side];
      if (!fState) return;
      const baseSide = getTreeBaseSide(side);
      ensureFactionProgression(fState, side, eraYear);

      const maxSlots = getMaxResearchSlots(fState, side);
      const effMul = baseSide === 'US' ? (eraYear >= 1942 ? 1.18 : 1.02) : (eraYear >= 1943 ? 0.92 : 1.05);
      const availNodes = (TECH_TREE_DEFS[baseSide] || []).filter((n) =>
        !(fState.unlockedTechs || []).includes(n.key) &&
        !isNodeLockedByExclusion(fState, n) &&
        eraYear >= n.minYear &&
        (n.prereq || []).every((pk) => (fState.unlockedTechs || []).includes(pk))
      );

      let targetNodes = [];
      if (isAI) {
        targetNodes = availNodes
          .slice()
          .sort((a, b) => scoreAiTechNode(b, baseSide) - scoreAiTechNode(a, baseSide))
          .slice(0, maxSlots);
      } else if (Array.isArray(fState.activeResearchKeys) && fState.activeResearchKeys.length > 0) {
        targetNodes = availNodes.filter((n) => fState.activeResearchKeys.includes(n.key)).slice(0, maxSlots);
      }

      targetNodes.forEach((node) => {
        const curDays = (fState.techProgress[node.key] || 0) + elapsedDays * effMul;
        fState.techProgress[node.key] = Number(curDays.toFixed(1));
        if (curDays >= node.requiredDays) {
          fState.unlockedTechs.push(node.key);
          fState.activeResearchKeys = (fState.activeResearchKeys || []).filter((k) => k !== node.key);
          recalculateFactionModifiers(fState, side);
          if (side === playerSide) logs.push(`【技術開発完了】${node.name}の実用化に成功しました（${node.desc}）！`);
        }
      });

      if (isAI) {
        fState.doctrinePoints = Number(((fState.doctrinePoints || 0) + elapsedDays * 0.28).toFixed(2));
        const nextDoc = (DOCTRINE_TREE_DEFS[baseSide] || []).find((n) =>
          !(fState.unlockedDoctrines || []).includes(n.key) &&
          !isNodeLockedByExclusion(fState, n) &&
          !(baseSide === 'JP' && (n.key === 'jp_doc_wolfpack' || n.key === 'jp_doc_big_gun_decisive')) &&
          eraYear >= n.minYear &&
          (n.prereq || []).every((pk) => (fState.unlockedDoctrines || []).includes(pk)) &&
          (fState.doctrinePoints || 0) >= n.costPts
        );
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
    getTreeBaseSide, isNodeLockedByExclusion, getTreeNodesByTab, getMaxResearchSlots, isWeaponNode, getWeaponStage, WEAPON_LINEAGES, WEAPON_MOD_KITS, applyFieldRefit,
    isHullUnlocked, isUnitUnlocked, isAircraftUnlocked,
    getNodeEffectDetails, getFactionActiveSummary,
    ensureFactionProgression, recalculateFactionModifiers,
    unlockDoctrineByPlayer, setManualTorpedoType, toggleResearchFocus,
    getUnitTrainingStatus, executeUnitTraining, advanceFactionResearchAndDoctrine
  };
})(window);