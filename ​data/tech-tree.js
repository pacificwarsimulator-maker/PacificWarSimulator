(function(global) {
  const TREE_TABS = [
    { key: 'naval',    label: '⚓ 海軍技術開発ツリー',   short: '海軍技術', kind: 'tech',     cols: 6, desc: '艦型設計・大型艦建造・艦載電探・水中聴音機・航空魚雷の開発' },
    { key: 'army',     label: '🛡 陸軍技術開発ツリー',   short: '陸軍技術', kind: 'tech',     cols: 5, desc: '戦車・野戦重砲・要塞沿岸砲・高射砲・上陸用舟艇の近代化' },
    { key: 'air',      label: '✈ 航空機技術開発ツリー', short: '航空機',   kind: 'tech',     cols: 6, desc: '艦上戦闘機・艦爆・艦攻・陸上攻撃機・大型飛行艇の世代更新' },
    { key: 'science',  label: '🔬 科学技術ツリー',       short: '科学技術', kind: 'tech',     cols: 5, desc: '基礎電子工学・レーダー・暗号解読・工作機械・研究枠拡張・特殊兵器' },
    { key: 'doctrine', label: '📜 戦訓ツリー',           short: '戦訓',     kind: 'doctrine', cols: 6, desc: '訓練（演練）・実戦・歴史イベントで得た戦訓ポイントによるドクトリン確立' }
  ];

  const mkTech = (key, name, minYear, requiredDays, tab, tier, col, prereq, mutuallyExclusive, effect, desc) => ({
    key, name, minYear, requiredDays, tab, tier, col,
    prereq: prereq || [], mutuallyExclusive: mutuallyExclusive || [], effect: effect || {}, desc
  });

  const mkDoc = (key, name, minYear, costPts, branch, tier, col, prereq, mutuallyExclusive, extra, desc) => ({
    key, name, minYear, costPts, tab: 'doctrine', branch: branch || 'naval_doc', tier, col,
    prereq: prereq || [], mutuallyExclusive: mutuallyExclusive || [], ...extra, desc
  });

  // =========================================================================
  // 1. 技術開発ツリー定義（naval / army / air / science の4系統）
  // =========================================================================
  const TECH_TREE_DEFS = {
    JP: [
      // ---------------------------------------------------------------------
      // [海軍技術開発ツリー] tab: 'naval' (col: 0〜5, tier: 0〜5)
      // ---------------------------------------------------------------------
      mkTech('jp_nav_treaty_exit', '条約脱退建艦研究・艦政本部拡張', 1935, 140, 'naval', 0, 2, [], [], { researchSlotsBonus: 1, buildSpeedMul: 1.06 }, '軍縮条約失効に備えた大型艦艇設計基盤の拡充（研究枠+1・建艦速度+6%）'),

      mkTech('jp_nav_hull_strength', '艦体強度・復原性改善（第四艦隊教訓）', 1936, 150, 'naval', 1, 0, ['jp_nav_treaty_exit'], [], { buildSpeedMul: 1.08 }, '電気溶接見直しと船体補強による荒天耐性・造船効率向上'),
      mkTech('jp_yamato_design', '大和型超弩級戦艦基本設計', 1937, 210, 'naval', 1, 2, ['jp_nav_treaty_exit'], ['jp_nav_cv_mass_plan'], { unlockHull: 'yamato_plan' }, '排他分岐（><）：46cm砲搭載の超大型戦艦建造計画を承認する大艦巨砲路線'),
      mkTech('jp_nav_cv_mass_plan', '大型正規空母量産・航空優先建艦', 1937, 210, 'naval', 1, 3, ['jp_nav_treaty_exit'], ['jp_yamato_design'], { buildSpeedMul: 1.14 }, '排他分岐（><）：翔鶴型・雲龍型など正規空母の建造を最優先する機動部隊路線'),
      mkTech('jp_nav_oxygen_torp', '九三式酸素魚雷（艦載61cm）量産', 1936, 165, 'naval', 1, 5, ['jp_nav_treaty_exit'], [], {}, '無航跡・長射程の重雷装水雷戦隊戦力を確立'),

      mkTech('jp_asw_sonar93', '九三式水中聴音機・探信儀', 1938, 195, 'naval', 2, 0, ['jp_nav_hull_strength'], [], { shipAswMul: 1.22 }, '駆逐艦・軽巡の潜水艦探知能力を向上'),
      mkTech('jp_torp_mod2', '九一式航空魚雷 改二', 1938, 195, 'naval', 2, 4, ['jp_nav_oxygen_torp'], [], { torpedoKey: 'type91_mod2' }, '安定枠板と浅深度航走機構の完成'),

      mkTech('jp_nav_akizuki_plan', '乙型（秋月型）防空駆逐艦設計', 1940, 210, 'naval', 3, 1, ['jp_asw_sonar93'], [], { shipAaMul: 1.12 }, '長10cm連装高角砲搭載の艦隊防空駆逐艦を実用化'),
      mkTech('jp_midget_sub', '特殊潜航艇（甲標的）実戦化', 1940, 200, 'naval', 3, 3, ['jp_nav_oxygen_torp'], [], { unlockUnit: 'kohyoteki_ss' }, '母潜・基地発進による泊地隠密奇襲が可能'),
      mkTech('jp_torp_mod3', '九一式航空魚雷 改三（炸薬増量）', 1941, 240, 'naval', 3, 4, ['jp_torp_mod2'], [], { torpedoKey: 'type91_mod3' }, '大型艦の装甲帯突破力を強化'),

      mkTech('jp_nav_type3_dc', '三式爆雷・対潜迫撃砲整備', 1942, 225, 'naval', 4, 0, ['jp_asw_sonar93'], [], { shipAswMul: 1.34 }, '深深度潜航する米新鋭潜水艦への爆雷攻撃力を強化'),
      mkTech('jp_i400_seiran', '伊400型潜特型（水中空母）建造計画', 1943, 300, 'naval', 4, 3, ['jp_midget_sub'], [], { unlockUnit: 'i400_ss' }, '特殊攻撃機「晴嵐」3機搭載の超大型潜水艦'),
      mkTech('jp_torp_mod7', '九一式航空魚雷 改七（高高度投下）', 1944, 285, 'naval', 4, 4, ['jp_torp_mod3'], [], { torpedoKey: 'type91_mod7' }, '420kg大型炸薬・高速高高度雷撃対応型'),

      // ---------------------------------------------------------------------
      // [陸軍技術開発ツリー] tab: 'army' (col: 0〜4, tier: 0〜4)
      // ---------------------------------------------------------------------
      mkTech('jp_arm_inf_1936', '歩兵装備刷新・九二式重機関銃増備', 1935, 135, 'army', 0, 2, [], [], { amphibPrepEffMul: 1.05 }, '歩兵連隊の重機関銃・歩兵砲配備を標準化'),

      mkTech('jp_army_1937', '九七式中戦車（チハ）＆九六式15cm榴弾砲', 1937, 180, 'army', 1, 1, ['jp_arm_inf_1936'], [], { groundModernized: true }, '大陸戦線および陣地突破に向けた機甲・重砲火力刷新'),
      mkTech('jp_arm_landing_1937', '大発動艇量産・特種船（神州丸）運用', 1937, 175, 'army', 1, 3, ['jp_arm_inf_1936'], [], { amphibPrepEffMul: 1.10 }, '敵前強襲上陸と泊地揚陸能力を強化'),

      mkTech('jp_arm_heavy_armor', '一式中戦車・重砲兵旅団強化路線', 1940, 220, 'army', 2, 0, ['jp_army_1937'], ['jp_arm_amphib_special'], { amphibPrepEffMul: 1.14 }, '排他分岐（><）：大陸・要塞攻略を重視した重戦車・重砲火力路線'),
      mkTech('jp_arm_amphib_special', '特二式内火艇（カミ車）・海軍陸戦隊装備刷新', 1940, 220, 'army', 2, 2, ['jp_arm_landing_1937'], ['jp_arm_heavy_armor'], { amphibPrepEffMul: 1.22 }, '排他分岐（><）：島嶼強襲上陸と水陸両用戦車を重視する南方作戦路線'),
      mkTech('jp_arm_aa_1940', '八九式12.7cm高角砲・基地防空網拡充', 1940, 200, 'army', 2, 4, ['jp_arm_inf_1936'], [], { baseAaMul: 1.16 }, '重要拠点の対空砲台・高射砲陣地を強化'),

      mkTech('jp_maruyu_transport', '三式潜航輸送艇（まるゆ）陸軍独自建造', 1943, 210, 'army', 3, 2, ['jp_arm_amphib_special'], [], { unlockUnit: 'maruyu_ss' }, '制海権喪失下の孤島へ隠密潜航輸送（モグラ輸送）を実施'),
      mkTech('jp_arm_fortress_1943', '島嶼洞窟要塞・水際重砲陣地化技術', 1943, 240, 'army', 3, 4, ['jp_arm_aa_1940'], [], { baseAaMul: 1.26 }, '艦砲射撃に耐える地下掩体壕と水際防御網を構築'),

      // ---------------------------------------------------------------------
      // [航空機技術開発ツリー] tab: 'air' (col: 0〜5, tier: 0〜5)
      // ---------------------------------------------------------------------
      mkTech('jp_air_1936', '全金属単葉機実用化（九六艦戦・九六陸攻）', 1936, 150, 'air', 0, 2, [], [], { unlockAir: ['a5m_96', 'g3m_96'] }, '複葉機時代を終わらせる単葉艦上戦闘機と渡洋爆撃陸攻の制式採用'),

      mkTech('jp_air_1938', '新世代艦載機＆大型飛行艇（九七艦攻・九九艦爆・九七大艇）', 1938, 210, 'air', 1, 2, ['jp_air_1936'], [], { unlockAir: ['kate_12', 'val_11', 'mavis_97'] }, '機動部隊の主力となる艦上攻撃機・急降下爆撃機・長距離飛行艇を確立'),
      mkTech('jp_air_seaplane_1939', '水上観測機・三座水偵（零式水観・零式水偵）', 1939, 185, 'air', 1, 4, ['jp_air_1936'], [], { unlockAir: ['jake_0', 'f1m2_pete', 'rufe_2'] }, '艦隊索敵と前線水上機基地防空を担う高性能水上機群'),

      mkTech('jp_air_1940', '零戦二一型＆一式陸攻一一型実用化', 1940, 240, 'air', 2, 2, ['jp_air_1938'], [], { unlockAir: ['zero_21', 'betty_11'] }, '超長距離制空戦闘機と高速陸上攻撃機の戦列配備'),
      mkTech('jp_air_emily', '二式大型飛行艇実用化', 1941, 225, 'air', 2, 4, ['jp_air_seaplane_1939'], [], { unlockAir: ['emily_2'] }, '重武装・防弾タンクを備えた超長距離偵察飛行艇'),

      mkTech('jp_air_range_agile', '軽量高機動・超長距離翼内タンク路線', 1942, 240, 'air', 3, 1, ['jp_air_1940'], ['jp_air_armor_heavy'], {}, '排他分岐（><）：格闘戦性能と航続距離を極限まで追求する伝統的航空設計'),
      mkTech('jp_air_armor_heavy', '防弾鋼板・自動防漏タンク標準装備路線', 1942, 240, 'air', 3, 3, ['jp_air_1940'], ['jp_air_range_agile'], {}, '排他分岐（><）：被弾生残性と急降下耐性を重視する重防御航空設計'),
      mkTech('jp_air_seiran_tech', '特殊攻撃機「晴嵐」開発', 1943, 250, 'air', 3, 5, ['jp_air_emily'], [], { unlockAir: ['seiran_m6a'] }, '潜水艦格納筒収容・800kg爆弾/魚雷搭載の奇襲水上攻撃機'),

      // ---------------------------------------------------------------------
      // [科学技術ツリー] tab: 'science' (col: 0〜4, tier: 0〜4)
      // ---------------------------------------------------------------------
      mkTech('jp_sci_base_eng', '基礎工学・航空研究所拡充', 1935, 150, 'science', 0, 2, [], [], { researchSlotsBonus: 1 }, '官民研究機関の統合により同時並行研究能力を強化（研究枠+1）'),

      mkTech('jp_25mm_aa_net', '九六式25mm機銃量産・光学測距儀改良', 1936, 165, 'science', 1, 0, ['jp_sci_base_eng'], [], { shipAaMul: 1.08, baseAaMul: 1.08 }, '艦艇・基地の対空火器管制と連装・三連装機銃量産'),
      mkTech('jp_sci_industry_1', '工作機械国産化・重工業生産拡充', 1937, 195, 'science', 1, 2, ['jp_sci_base_eng'], [], { industryProdMul: 1.12, machineryMul: 1.15 }, '全拠点の軍需生産・設営重機効率を向上（資源生産+12%）'),
      mkTech('jp_sci_crypto_1', '暗号通信網・無線方位測定局整備', 1937, 180, 'science', 1, 4, ['jp_sci_base_eng'], [], { sigintBonus: 0.12 }, '短波無線傍受と交差方位測定による敵艦隊探知精度を向上'),

      mkTech('jp_radar_mark21', '二一号対空電探・二二号水上電探実用化', 1941, 260, 'science', 2, 0, ['jp_25mm_aa_net'], [], { shipAaMul: 1.15, shipAswMul: 1.08, surfaceRadarBonusNm: 14, airRadarBonusNm: 35 }, '艦載レーダーの戦列配備（全戦闘艦へ電探測距能力を付与）'),
      mkTech('jp_sci_synth_fuel', '人造石油・資源増産プラント計画', 1941, 250, 'science', 2, 1, ['jp_sci_industry_1'], ['jp_sci_total_mobilization'], { industryProdMul: 1.24 }, '排他分岐（><）：長期持久戦に備え燃料・資材生産を底上げ（資源生産+24%）'),
      mkTech('jp_sci_total_mobilization', '戦時総動員・特別研究機関設立', 1941, 250, 'science', 2, 3, ['jp_sci_industry_1'], ['jp_sci_synth_fuel'], { researchSlotsBonus: 1, buildSpeedMul: 1.15 }, '排他分岐（><）：研究リソースを集中投入し新兵器開発を加速（研究枠+1・建艦+15%）'),

      mkTech('jp_12cm_rocket_aa', '12cm噴進砲・三式焼霰弾対空網', 1943, 270, 'science', 3, 0, ['jp_radar_mark21'], [], { shipAaMul: 1.28, baseAaMul: 1.24, amphibPrepEffMul: 1.15 }, '艦隊防空火力および対地ロケット弾幕の濃密化')
    ],

    US: [
      mkTech('us_sci_base_eng', 'MIT・海軍研究所(NRL)産学連携拡張', 1935, 150, 'science', 0, 2, [], [], { researchSlotsBonus: 1 }, '大規模研究開発体制の確立（研究枠+1）'),
      mkTech('us_5in38_fcs', '5インチ38口径両用砲＆Mk37射撃盤', 1938, 210, 'naval', 1, 1, [], [], { shipAaMul: 1.14, baseAaMul: 1.10, amphibPrepEffMul: 1.12 }, '高精度対空・対地レーダー連動射撃指揮装置の配備'),
      mkTech('us_mk13_improved', 'Mk13航空魚雷 安定尾翼・長帽改良', 1942, 210, 'naval', 2, 4, [], [], { torpedoKey: 'mk13_improved' }, '高速・高高度投下時の不発と深度暴走を解消'),
      mkTech('us_mk14_torp_fix', 'Mk14潜水艦魚雷 磁気信管・深度改良', 1943, 220, 'naval', 3, 4, ['us_mk13_improved'], [], { subTorpFix: true }, '潜水艦用Mk14魚雷の早期爆発・深度過深不具合を解消'),
      mkTech('us_hedgehog_asw', 'ヘッジホッグ前方投射対潜弾＆対潜電探', 1943, 240, 'naval', 3, 0, ['us_cxam_sg_radar'], [], { shipAswMul: 1.35 }, '深々度潜水艦への集中対潜弾投射'),
      mkTech('us_mk13_late', 'Mk13航空魚雷 後期完成型', 1944, 260, 'naval', 4, 4, ['us_mk13_improved'], [], { torpedoKey: 'mk13_late' }, '信頼性と雷速を極限まで高めた後期型'),

      mkTech('us_seabees_heavy', '海軍建設大隊（シービーズ）重機工兵', 1941, 180, 'army', 1, 2, [], [], { machineryMul: 1.35, amphibPrepEffMul: 1.15 }, 'ブルドーザー・グレーダーによる滑走路急速設営・復旧'),
      mkTech('us_bofors_oerlikon', 'ボフォース40mm＆エリコン20mm大量配備', 1942, 220, 'army', 2, 1, ['us_5in38_fcs'], [], { shipAaMul: 1.32, baseAaMul: 1.25 }, '近接防空火網の飛躍的強化'),

      mkTech('us_air_f6f_sb2c', '新型艦載機（ヘルキャット・ヘルダイバー）', 1943, 250, 'air', 2, 2, [], [], {}, '2000馬力級エンジン搭載の新世代艦上機群'),

      mkTech('us_cxam_sg_radar', 'CXAM対空電探＆SGマイクロ波水上電探', 1941, 250, 'science', 1, 0, ['us_sci_base_eng'], [], { shipAaMul: 1.20, shipAswMul: 1.12, surfaceRadarBonusNm: 18, airRadarBonusNm: 55 }, '夜間・悪天候下での精密水上測距と早期警戒を実現'),
      mkTech('us_sci_mass_prod', 'リバティ船・戦時標準型大量生産体制', 1941, 220, 'science', 1, 2, ['us_sci_base_eng'], [], { industryProdMul: 1.25, buildSpeedMul: 1.25 }, 'ブロック工法と大量生産による圧倒的物量供給'),
      mkTech('us_vt_fuze', 'VT信管（近接信管）実用配備', 1943, 290, 'science', 3, 0, ['us_cxam_sg_radar', 'us_bofors_oerlikon'], [], { shipAaMul: 1.52, baseAaMul: 1.38 }, '対空砲弾の自動近接起爆により迎撃効率が劇的向上')
    ]
  };

  // =========================================================================
  // 2. 戦訓（ドクトリン）ツリー定義（tab: 'doctrine', col: 0〜5, tier: 0〜4）
  //    col 0〜1: 海軍砲雷撃・機動部隊戦訓 / col 2〜3: 潜水艦・護衛戦訓 / col 4〜5: 陸軍・水陸両用戦訓
  // =========================================================================
  const DOCTRINE_TREE_DEFS = {
    JP: [
      // Tier 0: 1935年〜 基礎戦訓
      mkDoc('jp_doc_night_torp', '夜間水雷強襲・梯形陣突撃戦術', 1935, 30, 'naval_doc', 0, 0, [], [], { formationKey: 'echelon', bonus: { torpMul: 1.12, nightHitMul: 1.12 }, amphibPrep: { nightLandingBonus: 1.20 } }, '夜間梯形陣での魚雷一斉射撃と夜襲練度を強化'),
      mkDoc('jp_doc_sub_screen', '潜水艦散開線哨戒・漸減邀撃', 1936, 30, 'naval_doc', 0, 2, [], [], { maxSubmarines: 1 }, '単艦広域散開による敵主力艦隊の早期捕捉と一撃離脱雷撃'),
      mkDoc('jp_doc_night_infiltration', '夜襲浸透戦術・夜間強襲揚陸訓練', 1935, 25, 'amphib_doc', 0, 4, [], [], { amphibPrep: { nightLandingBonus: 1.32, efficiencyMul: 1.08 } }, '月明・闇夜を利用した奇襲上陸と陸軍歩兵の夜襲白兵戦練度を向上'),

      // Tier 1: 1938〜1939年 排他分岐（大艦巨砲決戦 vs 航空主兵・機動部隊集中）
      mkDoc('jp_doc_big_gun_decisive', '艦隊決戦・大艦巨砲集中砲撃戦訓', 1938, 45, 'naval_doc', 1, 0, ['jp_doc_night_torp'], ['jp_doc_carrier_mass'], { formationKey: 'line_ahead', bonus: { gunMul: 1.16, nightHitMul: 1.10 } }, '排他分岐（><）：戦艦主砲による昼夜艦隊決戦の砲撃命中・威力を極限強化'),
      mkDoc('jp_doc_carrier_mass', '航空艦隊集中運用・アウトレンジ戦法', 1939, 45, 'air_doc', 1, 1, ['jp_doc_night_torp'], ['jp_doc_big_gun_decisive'], { formationKey: 'double_column', bonus: { capMul: 1.08, evasionMul: 1.06 } }, '排他分岐（><）：複数空母の攻撃隊同時発進と機動部隊運用を体系化'),
      mkDoc('jp_doc_china_landing', '大陸渡洋爆撃・敵前強襲上陸戦訓', 1938, 40, 'amphib_doc', 1, 4, ['jp_doc_night_infiltration'], [], { amphibPrep: { efficiencyMul: 1.14, suppressHours: 4 } }, '日中戦争の実戦経験に基づく上陸船団護衛と対地爆撃協同'),

      // Tier 2: 1942年〜 中期戦訓・排他分岐
      mkDoc('jp_doc_ring_aa', '輪型陣対空防御・直掩管制改善', 1942, 65, 'air_doc', 2, 1, ['jp_doc_carrier_mass'], [], { formationKey: 'ring', bonus: { aaMul: 1.15, capMul: 1.12 } }, '空母戦の戦訓から輪型陣防空・直掩機誘導を改善'),
      mkDoc('jp_doc_sub_attrition', '艦隊決戦漸減・大型艦狙撃ドクトリン', 1942, 55, 'naval_doc', 2, 2, ['jp_doc_sub_screen'], ['jp_doc_wolfpack'], { formationKey: 'dispersed', bonus: { evasionMul: 1.06 } }, '排他分岐（><）：空母・戦艦など主力艦への単艦隠密雷撃精度を重視'),
      mkDoc('jp_doc_wolfpack', '通商破壊・潜水艦群狼戦術（ウルフパック）', 1942, 60, 'naval_doc', 2, 3, ['jp_doc_sub_screen'], ['jp_doc_sub_attrition'], { maxSubmarines: 3 }, '排他分岐（><）：最大3隻までの潜水隊編成と船団包囲雷撃を解禁'),
      mkDoc('jp_doc_amphib_support', '逆上陸支援射撃・戦艦対地砲撃戦訓', 1942, 55, 'amphib_doc', 2, 4, ['jp_doc_china_landing'], [], { amphibPrep: { allowedRoles: ['DD', 'CL', 'CA', 'BB'], efficiencyMul: 1.20, suppressHours: 4 } }, '飛行場・水際陣地砲撃の戦訓により、戦艦を含む支援砲撃と水際制圧を体系化'),

      // Tier 3: 1943年〜 後期戦訓
      mkDoc('jp_doc_asw_convoy', '海上護衛総司令部・対潜掃討戦訓', 1943, 75, 'naval_doc', 3, 2, ['jp_doc_ring_aa'], [], { formationKey: 'dispersed', bonus: { aswMul: 1.26, evasionMul: 1.08 } }, '通商破壊戦の戦訓に基づく船団散開・対潜制圧ドクトリン'),
      mkDoc('jp_doc_island_fortress', '島嶼縦深陣地・水際撃滅防衛戦訓', 1943, 65, 'amphib_doc', 3, 4, ['jp_doc_amphib_support'], [], { amphibPrep: { efficiencyMul: 1.26, suppressHours: 5 } }, 'ガダルカナル以降の戦訓に基づく洞窟陣地構築と統合火力支援の確立')
    ],

    US: [
      mkDoc('us_doc_fdo_ring', 'FDO戦闘機管制・輪型陣防空ドクトリン', 1941, 35, 'air_doc', 0, 1, [], [], { formationKey: 'ring', bonus: { aaMul: 1.16, capMul: 1.18 } }, 'レーダー誘導による直掩戦闘機管制と空母輪型陣の確立'),
      mkDoc('us_doc_amphib_fire', '海兵隊水陸両用・事前艦砲支援ドクトリン', 1941, 40, 'amphib_doc', 0, 4, [], [], { amphibPrep: { allowedRoles: ['DD', 'CL', 'CA', 'BB'], efficiencyMul: 1.22, mineClearProb: 0.25, suppressHours: 5 } }, '観測機連携による戦艦・巡洋艦の事前準備砲撃と駆逐艦の機雷掃海を標準化'),
      mkDoc('us_doc_radar_gunnery', 'SG水上電探夜間先制射撃ドクトリン', 1942, 55, 'naval_doc', 1, 0, ['us_doc_fdo_ring'], [], { formationKey: 'line_ahead', bonus: { gunMul: 1.12, nightHitMul: 1.22 }, radarFirstStrikeProb: 0.58 }, '夜戦の戦訓を反映し、電探測距による夜間先制砲撃を徹底'),
      mkDoc('us_doc_wolfpack', '群狼作戦（Coordinated Attack Group）', 1943, 60, 'naval_doc', 1, 2, [], [], { maxSubmarines: 3 }, 'レーダー連携による最大3隻までの潜水隊編成・同時集中雷撃を解禁'),
      mkDoc('us_doc_sfcp_assault', '統合火力支援班（SFCP）・要塞破砕戦訓', 1943, 70, 'amphib_doc', 1, 4, ['us_doc_amphib_fire'], [], { amphibPrep: { allowedRoles: ['DD', 'CL', 'CA', 'BB', 'APD'], efficiencyMul: 1.48, mineClearProb: 0.45, suppressHours: 6 } }, '上陸戦の戦訓によりトーチカ直接射撃とロケット弾近接制圧を確立'),
      mkDoc('us_doc_taskforce_multi', '高速空母任務部隊（TF38/58型）輪型統合', 1943, 75, 'air_doc', 2, 1, ['us_doc_fdo_ring'], [], { formationKey: 'ring', bonus: { aaMul: 1.28, capMul: 1.25, evasionMul: 1.08 } }, '複数空母群の相互防空傘と集中打撃ドクトリン'),
      mkDoc('us_doc_hunter_killer', 'ハンターキラー対潜掃討ドクトリン', 1943, 65, 'naval_doc', 2, 2, ['us_doc_wolfpack'], [], { formationKey: 'double_column', bonus: { aswMul: 1.30 } }, '護衛駆逐艦と哨戒機の連携による潜水艦包囲撃滅戦術')
    ]
  };

  // =========================================================================
  // 3. 共通ヘルパー＆状態計算ロジック
  // =========================================================================
  const getTreeBaseSide = (side = 'JP') => {
    if (TECH_TREE_DEFS[side]) return side;
    return ['JP', 'IT', 'DE', 'MAN', 'TH'].includes(side) ? 'JP' : 'US';
  };

  function isNodeLockedByExclusion(factionState, node) {
    if (!factionState || !node || !Array.isArray(node.mutuallyExclusive) || !node.mutuallyExclusive.length) return false;
    const unlocked = new Set([...(factionState.unlockedTechs || []), ...(factionState.unlockedDoctrines || [])]);
    return node.mutuallyExclusive.some((exKey) => unlocked.has(exKey));
  }

  function getTreeNodesByTab(side = 'JP', tabKey = 'naval', branchFilter = 'all') {
    const baseSide = getTreeBaseSide(side);
    if (tabKey === 'doctrine') {
      return (DOCTRINE_TREE_DEFS[baseSide] || [])
        .filter((n) => branchFilter === 'all' || (n.branch || 'naval_doc') === branchFilter)
        .map((n) => ({ ...n, nodeType: 'doctrine' }))
        .sort((a, b) => (a.tier - b.tier) || (a.col - b.col));
    }
    return (TECH_TREE_DEFS[baseSide] || [])
      .filter((n) => (n.tab || 'naval') === tabKey)
      .map((n) => ({ ...n, nodeType: 'tech' }))
      .sort((a, b) => (a.tier - b.tier) || (a.col - b.col));
  }

  function getMaxResearchSlots(factionState, side = 'JP') {
    const baseSlots = getTreeBaseSide(side) === 'US' ? 3 : 2;
    const bonus = factionState?.techBonuses?.researchSlotsBonus || 0;
    return Math.min(4, baseSlots + bonus);
  }

  function ensureFactionProgression(factionState, side = 'JP', eraYear = 1942) {
    if (!factionState || typeof factionState !== 'object') return;
    const baseSide = getTreeBaseSide(side);
    if (!factionState.techBonuses) factionState.techBonuses = {};
    if (!factionState.doctrine) factionState.doctrine = { formationBonuses: {} };
    if (!factionState.doctrine.formationBonuses) factionState.doctrine.formationBonuses = {};

    if (!Array.isArray(factionState.unlockedTechs)) {
      const initTechs = [];
      (TECH_TREE_DEFS[baseSide] || []).forEach((t) => {
        if (t.minYear < eraYear && !(t.mutuallyExclusive || []).some((ex) => initTechs.includes(ex))) {
          initTechs.push(t.key);
        }
      });
      factionState.unlockedTechs = initTechs;
    }

    if (!Array.isArray(factionState.unlockedDoctrines)) {
      const initDocs = [];
      (DOCTRINE_TREE_DEFS[baseSide] || []).forEach((d) => {
        if (d.minYear < eraYear && d.key !== 'jp_doc_wolfpack' && d.key !== 'jp_doc_big_gun_decisive' && !(d.mutuallyExclusive || []).some((ex) => initDocs.includes(ex))) {
          initDocs.push(d.key);
        }
      });
      factionState.unlockedDoctrines = initDocs;
    }

    if (!factionState.techProgress || typeof factionState.techProgress !== 'object') factionState.techProgress = {};
    if (!Array.isArray(factionState.activeResearchKeys)) factionState.activeResearchKeys = [];
    if (typeof factionState.doctrinePoints !== 'number') factionState.doctrinePoints = eraYear >= 1942 ? 25 : 0;
    recalculateFactionModifiers(factionState, side);
  }

  function recalculateFactionModifiers(factionState, side = 'JP') {
    if (!factionState) return;
    const baseSide = getTreeBaseSide(side);
    const tb = {
      shipAaMul: 1,
      shipAswMul: 1,
      baseAaMul: 1,
      machineryMul: 1,
      amphibPrepEffMul: 1,
      buildSpeedMul: 1,
      industryProdMul: 1,
      researchSlotsBonus: 0,
      surfaceRadarBonusNm: 0,
      airRadarBonusNm: 0,
      sigintBonus: 0,
      subTorpFix: false
    };
    let torpKey = baseSide === 'JP' ? 'type91_mod1' : 'mk13_early';

    (TECH_TREE_DEFS[baseSide] || []).forEach((node) => {
      if (!(factionState.unlockedTechs || []).includes(node.key)) return;
      const ef = node.effect || {};
      ['shipAaMul', 'shipAswMul', 'baseAaMul', 'machineryMul', 'amphibPrepEffMul', 'buildSpeedMul', 'industryProdMul'].forEach((k) => {
        if (ef[k]) tb[k] = Math.max(tb[k], ef[k]);
      });
      ['surfaceRadarBonusNm', 'airRadarBonusNm', 'sigintBonus'].forEach((k) => {
        if (ef[k]) tb[k] = Math.max(tb[k], ef[k]);
      });
      if (ef.researchSlotsBonus) tb.researchSlotsBonus += ef.researchSlotsBonus;
      if (ef.subTorpFix) tb.subTorpFix = true;
      if (ef.torpedoKey) torpKey = ef.torpedoKey;
    });

    factionState.torpedoKey = factionState.manualTorpedoKey || torpKey;
    factionState.techBonuses = { ...factionState.techBonuses, ...tb, torpedoKey: factionState.torpedoKey };

    const fb = {};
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
      if (typeof node.radarFirstStrikeProb === 'number') radarProb = Math.max(radarProb, node.radarFirstStrikeProb);
      if (typeof node.maxSubmarines === 'number') maxSubs = Math.max(maxSubs, node.maxSubmarines);
    });

    amphibPrep.efficiencyMul = Number((amphibPrep.efficiencyMul * (tb.amphibPrepEffMul || 1)).toFixed(2));
    factionState.amphibPrep = amphibPrep;
    factionState.doctrine = { ...(factionState.doctrine || {}), formationBonuses: fb, radarFirstStrikeProb: radarProb, maxSubmarines: maxSubs, amphibPrep };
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

  function setResearchFocus(factionState, side, techKeys = [], eraYear = 1942) {
    if (!factionState) return { ok: false, reason: '陣営データが見つかりません。' };
    const baseSide = getTreeBaseSide(side);
    ensureFactionProgression(factionState, side, eraYear);
    const maxSlots = getMaxResearchSlots(factionState, side);
    const valid = (techKeys || []).filter((k) => {
      const n = (TECH_TREE_DEFS[baseSide] || []).find((t) => t.key === k);
      return n && !factionState.unlockedTechs.includes(k) && !isNodeLockedByExclusion(factionState, n) && eraYear >= n.minYear && (n.prereq || []).every((pk) => factionState.unlockedTechs.includes(pk));
    }).slice(0, maxSlots);
    factionState.activeResearchKeys = valid;
    return { ok: true, activeResearchKeys: valid, maxSlots };
  }

  function executeUnitTraining(strategicState, sourceType, unitId) {
    if (!strategicState) return { ok: false, reason: '戦略データが初期化されていません。' };
    const logi = global.SolomonLogistics;
    const isAllied = logi?.isAlliedFaction || ((a, b) => a === b);
    const turn = strategicState.currentTurn || 1;
    const side = strategicState.playerSide || 'JP';
    const fState = strategicState.factions?.[side];
    if (!fState) return { ok: false, reason: '陣営データが見つかりません。' };
    ensureFactionProgression(fState, side, strategicState.eraYear || 1935);

    if (sourceType === 'fleet') {
      const fleet = (strategicState.fleets || []).find((f) => f.id === unitId && f.owner === side);
      if (!fleet) return { ok: false, reason: '対象艦隊が見つかりません。' };
      const alive = (fleet.ships || []).filter((sh) => !sh.sunk);
      if (!alive.length) return { ok: false, reason: '稼働艦が存在しないため訓練を実施できません。' };
      if ((fleet.trainedTurn || 0) >= turn) return { ok: false, reason: `${fleet.short}は今ターンすでに訓練（演練）を実施済みです（次ターン実行可）。` };
      if (alive.some((sh) => sh.refitJob || sh.repairJob)) return { ok: false, reason: '改装・修理入渠中の艦艇が含まれるため演練に出動できません。' };

      const fuelCost = Math.max(35, alive.length * 18);
      const ammoPctCost = Math.min(12, Math.max(4, Math.round(alive.length * 1.1)));
      if ((fleet.fuel || 0) < fuelCost) return { ok: false, reason: `訓練に必要な燃料が不足しています（必要: ${fuelCost} / 現在: ${Math.round(fleet.fuel || 0)}）。` };
      if ((fleet.ammoPct ?? 100) < ammoPctCost + 10) return { ok: false, reason: `演習弾薬が不足しています（現在弾薬: ${fleet.ammoPct ?? 100}%）。` };

      fleet.fuel = Math.max(0, Math.round((fleet.fuel || 0) - fuelCost));
      fleet.ammoPct = Math.max(0, (fleet.ammoPct ?? 100) - ammoPctCost);
      fleet.trainedTurn = turn;
      fleet.trainingCount = (fleet.trainingCount || 0) + 1;

      const gainedPts = Math.min(5, Math.max(2, Math.round(1.5 + alive.length * 0.45)));
      fState.doctrinePoints = Number(((fState.doctrinePoints || 0) + gainedPts).toFixed(2));
      return {
        ok: true,
        gainedPts,
        totalPts: Math.floor(fState.doctrinePoints),
        summary: `【艦隊演練実施】${fleet.short}（${alive.length}隻）が砲雷撃・艦隊運動演練を実施（燃料-${fuelCost}・弾薬-${ammoPctCost}%／戦訓ポイント +${gainedPts}pt 獲得）。`
      };
    }

    if (sourceType === 'base') {
      const base = (strategicState.bases || []).find((b) => b.id === unitId && (b.owner === side || isAllied(b.owner, side)));
      if (!base) return { ok: false, reason: '対象拠点が見つかりません。' };
      if ((base.trainedTurn || 0) >= turn) return { ok: false, reason: `${base.short}は今ターンすでに基地訓練を実施済みです（次ターン実行可）。` };

      const totalAir = Object.values(base.airUnits || {}).reduce((a, c) => a + (c || 0), 0);
      const totalMen = (base.groundUnits || []).filter((u) => u.owner === side || isAllied(u.owner, side)).reduce((a, u) => a + (u.manpower || 0), 0);
      if (totalAir <= 0 && totalMen < 300) return { ok: false, reason: `${base.short}には訓練可能な航空隊または十分な駐留地上部隊がいません。` };

      const fuelCost = Math.max(30, Math.round(totalAir * 2.2 + totalMen * 0.015));
      const ammoCost = Math.max(25, Math.round(totalAir * 2.5 + totalMen * 0.02));
      if ((base.fuel || 0) < fuelCost || (base.ammo || 0) < ammoCost) {
        return { ok: false, reason: `${base.short}の訓練用備蓄が不足しています（必要: 燃料${fuelCost}・弾薬${ammoCost}）。` };
      }

      base.fuel = Math.max(0, base.fuel - fuelCost);
      base.ammo = Math.max(0, base.ammo - ammoCost);
      base.trainedTurn = turn;
      base.trainingCount = (base.trainingCount || 0) + 1;

      const gainedPts = Math.min(4, Math.max(2, Math.round(1.5 + totalAir * 0.06 + totalMen * 0.0006)));
      fState.doctrinePoints = Number(((fState.doctrinePoints || 0) + gainedPts).toFixed(2));
      const drillLabel = totalAir > 0 && totalMen >= 300 ? '航空隊爆撃演習・地上部隊水際演練' : totalAir > 0 ? '基地航空隊 雷爆撃・編隊訓練' : '駐留部隊 陣地防御・上陸演練';
      return {
        ok: true,
        gainedPts,
        totalPts: Math.floor(fState.doctrinePoints),
        summary: `【基地訓練実施】${base.short}にて${drillLabel}を実施（燃料-${fuelCost}・弾薬-${ammoCost}／戦訓ポイント +${gainedPts}pt 獲得）。`
      };
    }

    return { ok: false, reason: '不明な訓練対象種別です。' };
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
      const effMul = baseSide === 'US' ? (eraYear >= 1942 ? 1.15 : 1.0) : (eraYear >= 1943 ? 0.92 : 1.05);
      const availNodes = (TECH_TREE_DEFS[baseSide] || []).filter((n) =>
        !(fState.unlockedTechs || []).includes(n.key) &&
        !isNodeLockedByExclusion(fState, n) &&
        eraYear >= n.minYear &&
        (n.prereq || []).every((pk) => (fState.unlockedTechs || []).includes(pk))
      );

      let targetNodes = availNodes.slice(0, maxSlots);
      if (!isAI && Array.isArray(fState.activeResearchKeys) && fState.activeResearchKeys.length > 0) {
        const picked = availNodes.filter((n) => fState.activeResearchKeys.includes(n.key)).slice(0, maxSlots);
        if (picked.length) targetNodes = picked;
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
        fState.doctrinePoints = Number(((fState.doctrinePoints || 0) + elapsedDays * 0.25).toFixed(2));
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
    TREE_TABS,
    TECH_TREE_DEFS,
    DOCTRINE_TREE_DEFS,
    getTreeBaseSide,
    isNodeLockedByExclusion,
    getTreeNodesByTab,
    getMaxResearchSlots,
    ensureFactionProgression,
    recalculateFactionModifiers,
    unlockDoctrineByPlayer,
    setManualTorpedoType,
    setResearchFocus,
    executeUnitTraining,
    advanceFactionResearchAndDoctrine
  };
})(window);
