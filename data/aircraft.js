(function(global) {
  const rngRandom = global.SolomonRng.randomOrFallback;
  // 軍需工場生産・備蓄在庫解体スペック定義ヘルパー: [minYear, lotSize, buildDays, [fuel, ammo, cement], [scrapFuel, scrapAmmo, scrapCement], reqTech?, dev?]
  // dev = 兵器開発ノード生成仕様 [seq, 設計開始年, 開発日数, tier, col, 前提キー, 上書き{key,name,desc,exclusive}?]（data/tech-tree.js が生成）
  const mkAirBuild = (minYear, lotSize, buildDays, cost, scrap, reqTech = null, dev = null) => ({
    minYear, lotSize, buildDays, cost, scrap, ...(reqTech ? { reqTech } : {}), ...(dev ? { dev } : {})
  });

  const mkAir = (name, short, owner, category, flags, speedKt, rangeNm, airCombat, defense, reconPower, reconWidthNm, attackKind, bombPower, penetration, antiShipHit, traitLabel, traits = {}, extra = {}) => ({
    name, short, owner, category,
    isStrike: Boolean(flags & 1), isCapFighter: Boolean(flags & 2), canRecon: Boolean(flags & 4),
    canTorpedo: Boolean(flags & 8), isSeaplane: Boolean(flags & 16), isLarge: Boolean(flags & 32),
    speedKt, rangeNm, airCombat, defense, reconPower, reconWidthNm, attackKind, bombPower, penetration, antiShipHit,
    traitLabel, traits, ...extra
  });

  // flags: 1=isStrike, 2=isCapFighter, 4=canRecon, 8=canTorpedo, 16=isSeaplane, 32=isLarge
  const AIRCRAFT_TYPES = {
    // --- 1935〜1938年世代（日本海軍・陸攻・飛行艇） ---
    a2n_90:          mkAir('九〇式艦上戦闘機', '九〇艦戦', 'JP', 'fighter', 2, 135, 260, 14, 8, 3, 12, 'bomb', 6, 1, 0.12, '複葉艦戦・軽快な格闘戦／7.7mm機銃2挺のみで低速・短航続', { dogfightBonus: 1.12, fragile: true }, { reconFallbackOrder: 14, strafePower: 7, build: mkAirBuild(1935, 12, 18, [80, 90, 110], [25, 30, 40]) }),
    a5m_96:          mkAir('九六式艦上戦闘機', '九六艦戦', 'JP', 'fighter', 2, 165, 360, 21, 11, 3, 13, 'bomb', 8, 1, 0.14, '全金属単葉艦戦・極めて高い格闘戦能力／無線・防弾未装備', { dogfightBonus: 1.16, fragile: true }, { reconFallbackOrder: 12, strafePower: 9, build: mkAirBuild(1936, 12, 21, [100, 115, 140], [35, 40, 50]) }),
    d1a1_94:         mkAir('九四式艦上爆撃機', '九四艦爆', 'JP', 'diveBomber', 1, 130, 310, 5, 8, 4, 14, 'bomb', 34, 7, 0.36, '複葉急降下爆撃機（250kg爆弾1発・低速）', { diveAccuracy: 1.05, lightBombVsHeavyArmor: true, fragile: true }, { reconFallbackOrder: 3, build: mkAirBuild(1935, 12, 18, [85, 95, 115], [25, 30, 40]) }),
    b2m_89:          mkAir('八九式艦上攻撃機', '八九艦攻', 'JP', 'torpedoBomber', 9, 115, 340, 3, 8, 4, 14, 'torpedo', 46, 11, 0.30, '複葉三座の初期艦上攻撃機・低速で脆弱', { torpSpecialist: 1.04, fragile: true }, { reconFallbackOrder: 4, levelBombPower: 42, levelBombPen: 8, levelBombHit: 0.20, build: mkAirBuild(1935, 12, 21, [90, 105, 120], [30, 35, 45]) }),
    g2h_95:          mkAir('九五式陸上攻撃機', '九五陸攻', 'JP', 'levelBomber', 33, 125, 580, 3, 8, 6, 18, 'bomb', 44, 9, 0.20, '初期大型双発攻撃機・長距離爆撃可／鈍重で防弾欠如', { highFireRisk: true, levelBombShipPenalty: 0.65 }, { reconFallbackOrder: 6, build: mkAirBuild(1936, 6, 24, [110, 120, 150], [35, 40, 55]) }),
    g3m_96:          mkAir('九六式陸上攻撃機', '九六陸攻', 'JP', 'levelBomber', 41, 155, 760, 5, 9, 7, 19, 'torpedo', 54, 12, 0.30, '渡洋爆撃の主力双発陸攻・雷撃可／防弾タンク未装備', { highFireRisk: true, levelBombShipPenalty: 0.70 }, { reconFallbackOrder: 5, levelBombPower: 52, levelBombPen: 10, levelBombHit: 0.22, build: mkAirBuild(1936, 6, 27, [140, 155, 190], [45, 50, 70]) }),
    h4h_91:          mkAir('九一式飛行艇', '九一飛行艇', 'JP', 'recon', 52, 100, 720, 2, 9, 16, 26, 'bomb', 18, 3, 0.10, '広域洋上索敵を担う中型双発哨戒飛行艇', { fragile: true }, { reconPriority: 4, build: mkAirBuild(1935, 6, 24, [115, 110, 160], [35, 35, 60]) }),

    // --- 1939〜1944年世代（日本海軍主力） ---
    zero_21:         mkAir('零戦二一型', '零戦', 'JP', 'fighter', 2, 180, 550, 28, 14, 4, 14, 'bomb', 14, 2, 0.18, '格闘戦優位・超長距離／防弾薄弱', { dogfightBonus: 1.18, fragile: true }, { reconFallbackOrder: 11, strafePower: 14, build: mkAirBuild(1940, 12, 24, [130, 150, 185], [45, 50, 70], 'jp_wpn_zero_21', [61,1940,120,5,0,'jp_wpn_zero_11',{'name':'零式艦上戦闘機二一型 開発','desc':'零戦一一型の航続延伸型（二一型）の量産体制を確立'}]) }),
    val_11:          mkAir('九九艦爆一一型', '九九艦爆', 'JP', 'diveBomber', 1, 160, 420, 8, 12, 5, 16, 'bomb', 46, 10, 0.45, '急降下精密爆撃（250kg爆弾・対重装甲やや弱）', { diveAccuracy: 1.14, lightBombVsHeavyArmor: true }, { reconFallbackOrder: 1, build: mkAirBuild(1939, 12, 24, [120, 135, 165], [40, 45, 60], 'jp_wpn_val', [62,1938,540,3,0,'jp_wpn_d3a96',{'name':'九九式艦上爆撃機一一型 開発','desc':'九九艦爆一一型の設計・量産体制を確立'}]) }),
    kate_12:         mkAir('九七艦攻一二型', '九七艦攻', 'JP', 'torpedoBomber', 9, 150, 480, 5, 11, 5, 16, 'torpedo', 58, 13, 0.38, '三人乗りの大きな機体で雷撃と水平爆撃をこなす、空母攻撃隊の要。熟練の搭乗員が操れば頼もしいが、やがて速度と守りの薄さが課題になっていく。', { torpSpecialist: 1.12, fragile: true }, { reconFallbackOrder: 2, levelBombPower: 54, levelBombPen: 10, levelBombHit: 0.25, build: mkAirBuild(1939, 12, 24, [125, 140, 175], [40, 45, 65], 'jp_wpn_kate', [63,1938,540,1,0,'jp_air_1936',{'name':'九七式艦上攻撃機一二型 開発','desc':'九七艦攻一二型の設計・量産体制を確立'}]) }),
    seiran_m6a:      mkAir('晴嵐', '晴嵐', 'JP', 'diveBomber', 25, 195, 640, 11, 13, 9, 20, 'bomb', 68, 15, 0.46, '伊400型潜特型専用・800kg爆弾/魚雷搭載の隠密奇襲水上攻撃機', { diveAccuracy: 1.15, torpSpecialist: 1.08, fragile: true }, { reconFallbackOrder: 2, levelBombPower: 64, levelBombPen: 13, levelBombHit: 0.35, build: mkAirBuild(1944, 6, 30, [145, 160, 200], [45, 50, 75]) }),
    betty_11:        mkAir('一式陸攻一一型', '一式陸攻', 'JP', 'levelBomber', 41, 170, 850, 6, 9, 7, 20, 'torpedo', 60, 13, 0.32, '超長距離雷爆撃／インテグラルタンク防弾欠如', { highFireRisk: true, levelBombShipPenalty: 0.72 }, { reconFallbackOrder: 4, levelBombPower: 58, levelBombPen: 11, levelBombHit: 0.22, build: mkAirBuild(1940, 6, 30, [170, 185, 230], [55, 60, 85], 'jp_wpn_betty', [64,1938,720,3,0,'jp_air_1936',{'name':'一式陸上攻撃機一一型 開発','desc':'一式陸攻一一型の設計・量産体制を確立'}]) }),
    rufe_2:          mkAir('二式水上戦闘機', '二式水戦', 'JP', 'fighter', 16, 160, 380, 22, 13, 5, 15, 'bomb', 12, 2, 0.15, '水上機基地運用可・局地防空／フロート抵抗あり', { fragile: true }, { reconFallbackOrder: 13, strafePower: 11, build: mkAirBuild(1942, 9, 21, [105, 115, 150], [35, 40, 55]) }),
    f1m2_pete:       mkAir('零式水上観測機', '零式水観', 'JP', 'recon', 20, 135, 340, 9, 10, 14, 20, 'bomb', 8, 1, 0.12, '複葉水上観測機・偵察機としては高い空戦機動と薄暮/夜間触接適正', { twilightReconBonus: 1.22, shadowEscapeBonus: 0.78 }, { reconPriority: 5, build: mkAirBuild(1940, 6, 18, [75, 80, 110], [25, 25, 40]) }),
    e14y_glenn:      mkAir('零式小型水上偵察機', '零式小型水偵', 'JP', 'recon', 20, 105, 460, 2, 8, 14, 20, 'bomb', 6, 1, 0.10, '伊号潜水艦格納筒搭載専用・低速だが隠密長距離偵察が可能', { shadowEscapeBonus: 0.85, fragile: true }, { reconPriority: 7, build: mkAirBuild(1940, 4, 18, [55, 55, 75], [18, 18, 25], 'jp_air_seaplane_1939') }),
    jake_0:          mkAir('零式三座水偵', '零式水偵', 'JP', 'recon', 20, 130, 520, 3, 10, 16, 24, 'bomb', 10, 1, 0.12, '3座電信員搭乗・高精度索敵＆触接離脱適正', { shadowEscapeBonus: 0.72 }, { reconPriority: 4, build: mkAirBuild(1940, 6, 18, [80, 85, 115], [25, 30, 40]) }),
    alf_94:          mkAir('九四式水上偵察機', '九四水偵', 'JP', 'recon', 20, 110, 400, 2, 9, 13, 20, 'bomb', 8, 1, 0.10, '低速複葉・双フロート水偵・軽巡搭載可／薄暮視認減衰小', { twilightReconBonus: 1.18 }, { reconPriority: 6, build: mkAirBuild(1935, 6, 15, [60, 60, 80], [20, 20, 30]) }),
    mavis_97:        mkAir('九七式飛行艇', '九七大艇', 'JP', 'recon', 52, 120, 1100, 4, 12, 20, 32, 'bomb', 24, 4, 0.14, '超長距離洋上哨戒／低速・防弾未装備', { fragile: true }, { reconPriority: 2, build: mkAirBuild(1938, 4, 30, [150, 145, 220], [50, 45, 80]) }),
    emily_2:         mkAir('二式飛行艇一一型', '二式大艇', 'JP', 'recon', 52, 155, 1350, 11, 20, 22, 34, 'bomb', 28, 5, 0.16, '世界最高峰の大型飛行艇・20mm旋回機銃多数＆防弾装備', { heavyGunner: true, rugged: true }, { reconPriority: 1, build: mkAirBuild(1942, 4, 33, [185, 180, 260], [60, 60, 95]) }),

    // --- 1944〜1948年世代（日本海軍新鋭機・ジェット・四発重爆） ---
    a7m_reppu:       mkAir('烈風一一型', '烈風', 'JP', 'fighter', 2, 235, 580, 38, 19, 5, 15, 'bomb', 18, 3, 0.22, '2000馬力級「ハ43」搭載の次世代艦戦・格闘戦と防弾重武装を両立（試作のみで量産に至らず）', { dogfightBonus: 1.22, rugged: true }, { reconFallbackOrder: 10, strafePower: 20, build: mkAirBuild(1944, 12, 30, [175, 195, 240], [60, 65, 90], 'jp_wpn_a7m', [69,1942,720,7,0,'jp_wpn_zero_32',{'desc':'烈風の設計・量産体制を確立'}]) }),
    b7a_ryusei:      mkAir('流星改', '流星改', 'JP', 'torpedoBomber', 9, 215, 620, 13, 16, 7, 18, 'torpedo', 68, 15, 0.48, '艦爆・艦攻統合の高速万能攻撃機（800kg爆弾/魚雷搭載）', { diveAccuracy: 1.16, torpSpecialist: 1.15 }, { reconFallbackOrder: 1, levelBombPower: 66, levelBombPen: 15, levelBombHit: 0.44, build: mkAirBuild(1944, 12, 30, [180, 200, 250], [60, 65, 95], 'jp_wpn_b7a', [70,1942,720,7,0,'jp_wpn_b6n',{'desc':'流星の設計・量産体制を確立'}]) }),
    c6n_saiun:       mkAir('彩雲一一型', '彩雲', 'JP', 'recon', 4, 245, 780, 7, 14, 21, 30, 'bomb', 10, 1, 0.12, '「我ニ追イツク敵機ナシ」高速艦上偵察機・触接離脱率極高', { shadowEscapeBonus: 0.45 }, { reconPriority: 1, build: mkAirBuild(1944, 6, 27, [135, 125, 185], [45, 40, 70], 'jp_wpn_c6n', [71,1943,540,7,0,'jp_wpn_d4y2c',{'desc':'彩雲の設計・量産体制を確立'}]) }),
    p1y_ginga:       mkAir('銀河一一型', '銀河', 'JP', 'levelBomber', 41, 220, 920, 10, 14, 8, 22, 'torpedo', 66, 14, 0.40, '急降下爆撃・雷撃兼用の高速双発陸上爆撃機', { diveAccuracy: 1.12, torpSpecialist: 1.10 }, { reconFallbackOrder: 3, levelBombPower: 64, levelBombPen: 14, levelBombHit: 0.36, build: mkAirBuild(1944, 6, 33, [205, 220, 275], [70, 75, 100], 'jp_wpn_p1y', [72,1942,720,7,0,'jp_wpn_ki49',{'name':'陸上爆撃機 銀河 開発','desc':'銀河の設計・量産体制を確立'}]) }),
    kikka_jet:       mkAir('特殊攻撃機「橘花」', '橘花', 'JP', 'diveBomber', 1, 290, 420, 4, 15, 5, 15, 'bomb', 74, 16, 0.50, '双発ターボジェット推進の高速奇襲攻撃機（800kg爆弾搭載・迎撃困難）', { diveAccuracy: 1.18, jetSpeed: true }, { reconFallbackOrder: 4, build: mkAirBuild(1945, 6, 36, [240, 250, 320], [80, 85, 120]) }),
    j8m_shusui:      mkAir('局地戦闘機「秋水」', '秋水', 'JP', 'fighter', 2, 330, 240, 44, 15, 3, 12, 'bomb', 12, 2, 0.18, 'ロケット推進・30mm機関砲装備の超高速迎撃機（短航続・重爆撃墜特化）', { dogfightBonus: 1.28, jetSpeed: true }, { reconFallbackOrder: 15, strafePower: 26, build: mkAirBuild(1945, 6, 36, [230, 245, 310], [75, 80, 115]) }),
    g8n_renzan:      mkAir('四発重爆撃機「連山」', '連山', 'JP', 'levelBomber', 33, 230, 1450, 18, 25, 12, 26, 'bomb', 72, 15, 0.24, '防弾タンク・20mm旋回銃座完備の超長距離四発大型攻撃機', { rugged: true, heavyGunner: true, levelBombShipPenalty: 0.65 }, { reconFallbackOrder: 4, build: mkAirBuild(1946, 4, 42, [280, 300, 380], [95, 100, 140]) }),

    // --- 兵器カタログ網羅追加（日本・派生型/陸軍機） ---
    zero_11: mkAir('零式艦上戦闘機一一型', '零戦一一', 'JP', 'fighter', 2, 178, 520, 27, 13, 4, 14, 'bomb', 14, 2, 0.18, '長距離護衛・格闘戦／防弾未装備の初期量産型', { dogfightBonus: 1.14, fragile: true }, { reconFallbackOrder: 8, strafePower: 13, build: mkAirBuild(1940, 12, 24, [125, 140, 175], [40, 45, 60], 'jp_wpn_zero_11', [55,1937,900,5,3,'jp_air_1936']) }),
    zero_32: mkAir('零式艦上戦闘機三二型', '零戦三二', 'JP', 'fighter', 2, 185, 430, 29, 14, 4, 14, 'bomb', 14, 2, 0.18, '翼端を切り詰め、身軽さと速さを求めた零戦。遠くへ飛ぶ力との交換に、前線は悩まされることになる。', { dogfightBonus: 1.14, fragile: true }, { reconFallbackOrder: 8, strafePower: 14, build: mkAirBuild(1942, 12, 24, [140, 155, 195], [40, 45, 60], 'jp_wpn_zero_32', [57,1941,150,7,5,'jp_wpn_zero_21']) }),
    zero_22: mkAir('零式艦上戦闘機二二型', '零戦二二', 'JP', 'fighter', 2, 184, 540, 29, 15, 4, 14, 'bomb', 14, 2, 0.18, '再び翼を伸ばし、遠い戦場へ届く航続力を取り戻した零戦。ソロモンの空で主力として戦い続けた。', { dogfightBonus: 1.14, fragile: true }, { reconFallbackOrder: 8, strafePower: 14, build: mkAirBuild(1942, 12, 24, [140, 155, 195], [40, 45, 60], 'jp_wpn_zero_22', [56,1942,120,7,4,'jp_wpn_zero_21']) }),
    zero_52: mkAir('零式艦上戦闘機五二型', '零戦五二', 'JP', 'fighter', 2, 195, 500, 31, 16, 4, 14, 'bomb', 16, 2, 0.2, '主翼を切り詰めて速さと降下を取り戻した零戦の改良型。マリアナやフィリピンの空で、新型米機との差に苦しみながら戦った。', { dogfightBonus: 1.14, fragile: true }, { reconFallbackOrder: 8, strafePower: 15, build: mkAirBuild(1943, 12, 24, [145, 165, 205], [40, 45, 60], 'jp_wpn_zero_52', [58,1943,150,7,6,'jp_wpn_zero_22']) }),
    zero_52c: mkAir('零式艦上戦闘機五二丙型', '零戦五二丙', 'JP', 'fighter', 2, 192, 480, 32, 18, 4, 14, 'bomb', 18, 3, 0.2, '防弾ガラスと重い機銃を足し、零戦に最後の粘りを持たせた型。性能の差は開く一方でも、前線の主役であり続けた。', { dogfightBonus: 1.14, fragile: true }, { reconFallbackOrder: 8, strafePower: 16, build: mkAirBuild(1944, 12, 24, [150, 170, 215], [40, 45, 60], 'jp_wpn_zero_52c', [59,1944,120,7,7,'jp_wpn_zero_52']) }),
    zero_62: mkAir('零式艦上戦闘機六二型', '零戦六二', 'JP', 'fighter', 3, 190, 470, 32, 18, 4, 14, 'bomb', 34, 6, 0.28, '爆弾を抱えて飛ぶ零戦の戦闘爆撃型。本土防空と特攻の時代に、戦闘機としての余裕はもう残っていなかった。', { dogfightBonus: 1.14, fragile: true }, { reconFallbackOrder: 8, strafePower: 16, build: mkAirBuild(1945, 12, 24, [160, 180, 225], [40, 45, 60], 'jp_wpn_zero_62', [60,1944,180,7,0,'jp_wpn_zero_52c']) }),
    ki27_97: mkAir('九七式戦闘機', '九七戦', 'JP', 'fighter', 2, 160, 380, 20, 10, 4, 13, 'bomb', 8, 1, 0.12, '軽く、よく回る。格闘戦の巧みさで陸軍航空の顔となった単葉戦闘機である。固定脚と軽い武装は、速度と防弾が問われる時代には物足りなさとなった。', { dogfightBonus: 1.14, fragile: true }, { reconFallbackOrder: 8, strafePower: 10, build: mkAirBuild(1937, 12, 24, [105, 120, 150], [40, 45, 60], 'jp_wpn_ki27', [41,1935,720,2,5,'jp_wpn_ki10']) }),
    ki43_1: mkAir('一式戦闘機 隼一型', '隼一型', 'JP', 'fighter', 3, 175, 520, 25, 12, 4, 14, 'bomb', 20, 4, 0.22, '軽やかな旋回で南方の空を舞った陸軍の隼。火力と防弾の弱さを抱えながら、長く前線に残った。', { dogfightBonus: 1.14, fragile: true }, { reconFallbackOrder: 8, strafePower: 12, build: mkAirBuild(1941, 12, 24, [130, 150, 185], [40, 45, 60], 'jp_wpn_ki43', [42,1938,900,6,6,'jp_wpn_ki27']) }),
    ki43_2: mkAir('一式戦闘機 隼二型', '隼二型', 'JP', 'fighter', 3, 182, 500, 27, 14, 4, 14, 'bomb', 24, 5, 0.24, '発動機を強くし防弾にも手を入れた隼。蝶型フラップの旋回は健在で、ビルマやニューギニアの空で軽快に舞った。', { dogfightBonus: 1.14, fragile: true }, { reconFallbackOrder: 8, strafePower: 13, build: mkAirBuild(1943, 12, 24, [145, 165, 205], [40, 45, 60], 'jp_wpn_ki43_2', [43,1942,180,7,7,'jp_wpn_ki43']) }),
    ki44_2: mkAir('二式単座戦闘機 鍾馗二型', '鍾馗', 'JP', 'fighter', 2, 198, 420, 30, 16, 4, 14, 'bomb', 16, 3, 0.2, '旋回より上昇と一撃を重んじた鍾馗。扱いにくい機体ながら、迎撃の空では鋭い牙を見せた。', { dogfightBonus: 1.14, fragile: true }, { reconFallbackOrder: 8, strafePower: 15, build: mkAirBuild(1942, 12, 24, [140, 155, 195], [40, 45, 60], 'jp_wpn_ki44', [44,1940,720,7,0,'jp_wpn_ki43']) }),
    ki61_1: mkAir('三式戦闘機 飛燕一型', '飛燕', 'JP', 'fighter', 3, 200, 460, 30, 17, 4, 14, 'bomb', 26, 5, 0.24, '液冷発動機の流線型の機首が日本機離れしていた飛燕。連合軍は当初、欧州機と見間違えて呼び名を付けた。', { dogfightBonus: 1.14, fragile: true }, { reconFallbackOrder: 8, strafePower: 15, build: mkAirBuild(1943, 12, 24, [145, 165, 205], [40, 45, 60], 'jp_wpn_ki61', [49,1940,900,7,5,'jp_wpn_ki44']) }),
    ki84_1: mkAir('四式戦闘機 疾風一型', '疾風', 'JP', 'fighter', 3, 215, 500, 35, 19, 4, 14, 'bomb', 30, 6, 0.26, '陸軍最優秀戦闘機・高速重武装防弾', { dogfightBonus: 1.16, rugged: true }, { reconFallbackOrder: 8, strafePower: 17, build: mkAirBuild(1944, 12, 24, [150, 170, 215], [40, 45, 60], 'jp_wpn_ki84', [51,1942,720,7,7,'jp_wpn_ki44']) }),
    ki100_5: mkAir('五式戦闘機', '五式戦', 'JP', 'fighter', 3, 205, 480, 33, 18, 4, 14, 'bomb', 28, 5, 0.25, '液冷の飛燕に空冷発動機を載せ替え、整備の悩みが消えた。生まれ変わった機体は本土防空で手堅く戦った。', { dogfightBonus: 1.16, rugged: true }, { reconFallbackOrder: 8, strafePower: 16, build: mkAirBuild(1945, 12, 24, [160, 180, 225], [40, 45, 60], 'jp_wpn_ki100', [38,1944,180,7,2,'jp_wpn_ki61']) }),
    ki45: mkAir('二式複座戦闘機 屠龍', '屠龍', 'JP', 'fighter', 3, 190, 640, 24, 16, 6, 16, 'bomb', 34, 7, 0.26, '双発の屠龍は護衛戦闘機として生まれ、後に夜の迎撃や対艦攻撃へと居場所を移していった。', { dogfightBonus: 1.14, fragile: true }, { reconFallbackOrder: 8, strafePower: 12, build: mkAirBuild(1942, 12, 24, [140, 155, 195], [40, 45, 60], 'jp_wpn_ki45', [45,1939,900,7,1,'jp_sci_base_eng']) }),
    ki21_2: mkAir('九七式重爆撃機二型', '九七重爆', 'JP', 'levelBomber', 33, 150, 640, 5, 11, 7, 19, 'bomb', 48, 10, 0.2, '南方へ伸びる陸軍の重爆撃機として飛んだ改良型。戦闘機の進歩が、昼の爆撃を次第に危うくした。', { rugged: true }, { reconFallbackOrder: 3, build: mkAirBuild(1940, 6, 24, [185, 200, 255], [55, 60, 80], 'jp_wpn_ki21', [40,1937,540,3,4,'jp_sci_base_eng']) }),
    ki49: mkAir('一〇〇式重爆撃機 呑龍', '呑龍', 'JP', 'levelBomber', 33, 165, 700, 8, 14, 7, 20, 'bomb', 54, 11, 0.22, '防御を固めて後継の座を狙った呑龍。南方やビルマの空で、爆撃と輸送の重荷を背負った。', { highFireRisk: true, levelBombShipPenalty: 0.70 }, { reconFallbackOrder: 3, build: mkAirBuild(1941, 6, 24, [195, 215, 265], [55, 60, 80], 'jp_wpn_ki49', [48,1939,720,6,4,'jp_wpn_ki21']) }),
    ki67: mkAir('四式重爆撃機 飛龍', '飛龍', 'JP', 'levelBomber', 41, 215, 800, 11, 16, 8, 21, 'torpedo', 62, 13, 0.34, '速くて丈夫、雷撃までこなす陸軍最後の重爆。数がそろった頃には、もう戦局を変える力は残っていなかった。', { rugged: true, levelBombShipPenalty: 0.70 }, { reconFallbackOrder: 3, levelBombPower: 58, levelBombPen: 11, levelBombHit: 0.26, build: mkAirBuild(1944, 6, 24, [225, 245, 305], [55, 60, 80], 'jp_wpn_ki67', [50,1942,720,7,6,'jp_wpn_ki49']) }),
    ki48: mkAir('九九式双発軽爆撃機', '九九双軽', 'JP', 'levelBomber', 33, 175, 560, 6, 12, 6, 18, 'bomb', 40, 8, 0.24, '双発ながら小柄な軽爆撃機。中国や南方で地上部隊を助け、飛行場へ鋭く襲いかかった。', { highFireRisk: true, levelBombShipPenalty: 0.70 }, { reconFallbackOrder: 3, build: mkAirBuild(1940, 6, 24, [185, 200, 255], [55, 60, 80], 'jp_wpn_ki48', [47,1938,720,5,3,'jp_sci_base_eng']) }),
    ki46_3: mkAir('一〇〇式司令部偵察機三型', '一〇〇式司偵', 'JP', 'recon', 4, 235, 900, 5, 13, 20, 28, 'bomb', 6, 1, 0.1, '機首を流線型に改め、高く速く飛ぶことに徹した司令部偵察機。武装はほぼ無く、速さと高度だけを頼りに敵地上空へ入った。', { fragile: true }, { reconPriority: 3, build: mkAirBuild(1943, 6, 24, [215, 235, 295], [55, 60, 80], 'jp_wpn_ki46', [46,1942,180,7,2,'jp_wpn_ki46_2']) }),
    d3a_96: mkAir('九六式艦上爆撃機', '九六艦爆', 'JP', 'diveBomber', 1, 145, 380, 6, 10, 5, 15, 'bomb', 40, 8, 0.4, '複葉の翼を張って空母から飛び立つ、急降下爆撃機の改良型。単葉機が姿を現し始めた時代に、空母や陸上基地から爆撃任務をこなす働き者だった。', { fragile: true }, { reconFallbackOrder: 3, build: mkAirBuild(1937, 6, 24, [155, 170, 215], [55, 60, 80], 'jp_wpn_d3a96', [34,1935,540,2,5,'jp_sci_base_eng']) }),
    d4y_1: mkAir('彗星一一型', '彗星', 'JP', 'diveBomber', 1, 210, 520, 10, 13, 6, 16, 'bomb', 52, 11, 0.46, '零戦並みの速さを狙った高速艦上爆撃機、彗星。液冷発動機の不調に悩まされ、実戦投入は遅れがちだった。', { fragile: true }, { reconFallbackOrder: 3, build: mkAirBuild(1943, 6, 24, [215, 235, 295], [55, 60, 80], 'jp_wpn_d4y', [35,1940,900,7,6,'jp_wpn_val']) }),
    b6n_2: mkAir('天山一二型', '天山', 'JP', 'torpedoBomber', 9, 190, 560, 8, 13, 6, 17, 'torpedo', 64, 14, 0.42, '九七艦攻の後継として大型化した天山一二型。魚雷を抱えて速く迫れる一方、空母甲板での取り回しは難しかった。', { fragile: true }, { reconFallbackOrder: 3, levelBombPower: 60, levelBombPen: 12, levelBombHit: 0.26, build: mkAirBuild(1943, 6, 24, [215, 235, 295], [55, 60, 80], 'jp_wpn_b6n', [32,1941,720,7,3,'jp_wpn_kate']) }),
    d4y2_saiun2: mkAir('二式艦上偵察機一一型', '二式艦偵', 'JP', 'recon', 4, 215, 700, 6, 12, 18, 26, 'bomb', 8, 1, 0.1, '彗星の速さを偵察に活かし、写真機を抱えて敵艦隊を探した艦上偵察機。速さで振り切る発想の先駆けである。', { fragile: true }, { reconPriority: 3, build: mkAirBuild(1942, 6, 24, [205, 225, 280], [55, 60, 80], 'jp_wpn_d4y2c', [36,1942,180,7,7,'jp_wpn_d4y']) }),
    e7k_95: mkAir('九五式水上偵察機', '九五水偵', 'JP', 'recon', 20, 120, 420, 3, 9, 14, 21, 'bomb', 8, 1, 0.1, '複葉・単フロート水偵・戦艦/巡洋艦搭載', { fragile: true }, { reconPriority: 3, build: mkAirBuild(1935, 6, 24, [145, 160, 200], [55, 60, 80]) }),
    n1k1_kyofu: mkAir('強風一一型', '強風', 'JP', 'fighter', 16, 190, 420, 28, 16, 5, 15, 'bomb', 14, 2, 0.18, '飛行場の無い前線でも戦えるよう、フロートを付けたまま戦闘機を目指した強風。その設計は後の陸上戦闘機へ受け継がれた。', { dogfightBonus: 1.14, fragile: true }, { reconFallbackOrder: 8, strafePower: 14, build: mkAirBuild(1943, 12, 24, [145, 165, 205], [40, 45, 60], 'jp_wpn_n1k1', [52,1941,720,7,0,'jp_air_1936']) }),
    n1k2_shiden: mkAir('紫電一一型', '紫電', 'JP', 'fighter', 3, 205, 460, 33, 18, 4, 14, 'bomb', 30, 6, 0.26, '水上戦闘機を陸上機に仕立て直し、重い武装で迎撃に回した。脚の弱さに泣かされながらも前線へ出た。', { dogfightBonus: 1.14, fragile: true }, { reconFallbackOrder: 8, strafePower: 16, build: mkAirBuild(1944, 12, 24, [150, 170, 215], [40, 45, 60], 'jp_wpn_n1k2', [53,1943,180,7,1,'jp_wpn_n1k1']) }),
    n1k2_shidenkai: mkAir('紫電改', '紫電改', 'JP', 'fighter', 3, 212, 480, 35, 19, 4, 14, 'bomb', 32, 6, 0.27, '主翼を下げて生まれ変わった紫電の完成形。松山の部隊とともに、本土上空で最後まで戦い抜いた。', { dogfightBonus: 1.16, rugged: true }, { reconFallbackOrder: 8, strafePower: 17, build: mkAirBuild(1945, 12, 24, [160, 180, 225], [40, 45, 60], 'jp_wpn_shidenkai', [54,1944,180,7,2,'jp_wpn_n1k2']) }),
    j2m_raiden: mkAir('雷電二一型', '雷電', 'JP', 'fighter', 2, 205, 380, 32, 17, 4, 14, 'bomb', 16, 3, 0.2, '高く速く登って爆撃機を叩くためだけに作られた迎撃機。視界と整備の悪さに悩まされながら本土を守った。', { dogfightBonus: 1.14, fragile: true }, { reconFallbackOrder: 8, strafePower: 16, build: mkAirBuild(1944, 12, 24, [150, 170, 215], [40, 45, 60], 'jp_wpn_j2m', [37,1940,900,7,1,'jp_air_1936']) }),
    betty_22: mkAir('一式陸攻二二型', '一式陸攻22', 'JP', 'levelBomber', 41, 175, 820, 8, 12, 7, 20, 'torpedo', 62, 13, 0.33, '防弾タンクや銃座を見直し、延命を図った一式陸攻。長い航続は健在でも、護衛の無い雷撃は依然として危険だった。', { rugged: true, levelBombShipPenalty: 0.70 }, { reconFallbackOrder: 3, levelBombPower: 58, levelBombPen: 11, levelBombHit: 0.26, build: mkAirBuild(1943, 6, 24, [215, 235, 295], [55, 60, 80], 'jp_wpn_betty22', [33,1942,180,7,4,'jp_wpn_betty']) }),
    ki102: mkAir('五式双発襲撃機乙型', '五式襲撃乙', 'JP', 'levelBomber', 33, 210, 620, 14, 16, 6, 18, 'bomb', 44, 10, 0.3, '57mm砲搭載の対地襲撃型（乙型）', { highFireRisk: true, levelBombShipPenalty: 0.70 }, { reconFallbackOrder: 3, build: mkAirBuild(1945, 6, 24, [235, 255, 320], [55, 60, 80], 'jp_wpn_ki102', [39,1943,720,7,3,'jp_wpn_ki45']) }),

    // --- 中華民国空軍・連合軍機（1935〜1942年世代） ---
    hawk_2:          mkAir('カーチス・ホークII', 'ホークII', 'CN', 'fighter', 3, 145, 300, 13, 9, 4, 13, 'bomb', 18, 4, 0.20, '1935年時点の中華民国空軍主力複葉戦闘機', { dogfightBonus: 1.05, fragile: true }, { reconFallbackOrder: 10, strafePower: 9, procurement: { mode: 'domestic', owner: 'CN', assemblyOnly: true, supplier: '国内組立（ライセンス）', from: [1935, 1], until: [1938, 12], weight: 2, totalCap: 102 }, build: mkAirBuild(1935, 6, 24, [80, 90, 110], [25, 30, 40]) }),
    p2y_1:           mkAir('コンソリデーテッドP2Y哨戒飛行艇', 'P2Y', 'US', 'recon', 52, 95, 800, 2, 9, 15, 26, 'bomb', 16, 3, 0.10, '1930年代前半の米海軍主力哨戒飛行艇（PBY登場前）', { fragile: true }, { reconPriority: 4, build: mkAirBuild(1935, 4, 26, [120, 115, 170], [40, 40, 60]) }),
    singapore_3:     mkAir('ショート・シンガポールIII飛行艇', 'シンガポールIII', 'UK', 'recon', 52, 90, 750, 2, 9, 14, 25, 'bomb', 14, 3, 0.10, '英空軍第205飛行隊の哨戒飛行艇（セレター駐留）', { fragile: true }, { reconPriority: 4, build: mkAirBuild(1935, 4, 26, [115, 110, 165], [38, 38, 58]) }),
    f4b_4:           mkAir('F4B-4艦上戦闘機', 'F4B', 'US', 'fighter', 2, 140, 280, 15, 9, 3, 12, 'bomb', 8, 1, 0.12, '1930年代前半の米空母主力複葉艦戦', { dogfightBonus: 1.08, fragile: true }, { reconFallbackOrder: 13, strafePower: 8, build: mkAirBuild(1935, 12, 18, [82, 92, 112], [26, 31, 41]) }),
    sbu_1:           mkAir('SBU-1艦上偵察爆撃機', 'SBU', 'US', 'diveBomber', 5, 135, 340, 5, 9, 8, 16, 'bomb', 30, 6, 0.32, '1930年代半ばの米空母偵察・急降下爆撃複葉機', { diveAccuracy: 1.03, fragile: true }, { reconFallbackOrder: 2, strafePower: 6, build: mkAirBuild(1935, 12, 19, [88, 98, 120], [28, 33, 43]) }),
    hawk_3:          mkAir('カーチス・ホークIII', 'ホークIII', 'CN', 'fighter', 3, 155, 320, 16, 10, 4, 13, 'bomb', 24, 5, 0.24, '中華民国空軍の主力複葉戦闘爆撃機・防空と急降下爆撃を兼任', { dogfightBonus: 1.08, diveAccuracy: 1.04 }, { reconFallbackOrder: 9, strafePower: 11, procurement: { mode: 'domestic', owner: 'CN', assemblyOnly: true, supplier: '国内組立（ライセンス）', from: [1936, 1], until: [1938, 12], weight: 2, totalCap: 102 }, build: mkAirBuild(1936, 6, 27, [95, 105, 130], [30, 35, 45]) }),
    // 中華民国空軍 輸入・供与機。supplyOnlyOwners=['CN'] は国内量産不可（援蒋ルート供与のみ）。国内組立のホーク系のみ生産可
    p26_peashooter:  mkAir('ボーイングP-26C（モデル281）', 'P-26C', 'CN', 'fighter', 3, 152, 300, 16, 10, 4, 13, 'bomb', 8, 2, 0.16, '1935年10機輸入した輸出型モデル281（P-26C相当）・中華民国空軍初の単葉戦闘機。米国型P-26とは仕様差があるため別区分', { fragile: true }, { reconFallbackOrder: 10, strafePower: 9, supplyOnlyOwners: ['CN'], procurement: { mode: 'import', supplier: '米国', from: [1935, 1], until: [1936, 12], weight: 1, totalCap: 10 }, build: mkAirBuild(1935, 6, 24, [95, 100, 130], [30, 32, 44]) }),
    cr32_fiat:       mkAir('フィアットCR.32', 'CR.32', 'CN', 'fighter', 3, 150, 330, 15, 10, 4, 13, 'bomb', 14, 2, 0.18, '1934〜36年広東空軍輸入・1936年に中央へ編入', { dogfightBonus: 1.08, fragile: true }, { reconFallbackOrder: 10, strafePower: 9, supplyOnlyOwners: ['CN'], procurement: { mode: 'import', supplier: 'イタリア（広東空軍）', from: [1935, 1], until: [1936, 12], weight: 1, totalCap: 24 }, build: mkAirBuild(1935, 6, 24, [90, 95, 125], [28, 30, 42]) }),
    he66:            mkAir('ハインケルHe66', 'He66', 'CN', 'diveBomber', 1, 140, 360, 6, 9, 5, 14, 'bomb', 30, 6, 0.30, '納入未確認のHe50輸出型軽急降下爆撃機', { diveAccuracy: 1.03, fragile: true }, { reconFallbackOrder: 3, supplyOnlyOwners: ['CN'], procurement: { mode: 'import', supplier: 'ドイツ', from: [1935, 1], until: [1936, 12], weight: 1, totalCap: 12 }, build: mkAirBuild(1935, 6, 24, [95, 105, 135], [30, 35, 46]) }),
    martin_b10:      mkAir('マーティンB-10', 'B-10', 'CN', 'levelBomber', 33, 165, 650, 6, 12, 7, 18, 'bomb', 40, 8, 0.18, '1936年6機輸入・中国空軍の初期双発爆撃機', { fragile: true, levelBombShipPenalty: 0.7 }, { reconFallbackOrder: 5, supplyOnlyOwners: ['CN'], procurement: { mode: 'import', supplier: '米国', from: [1936, 1], until: [1937, 12], weight: 1, totalCap: 9 }, build: mkAirBuild(1936, 3, 30, [140, 150, 200], [46, 50, 68]) }),
    douglas_o2mc:    mkAir('ダグラスO-2MC', 'O-2MC', 'CN', 'recon', 4, 130, 420, 4, 9, 12, 20, 'bomb', 16, 3, 0.14, '1930年代前半の偵察・軽爆撃複葉機', { fragile: true }, { reconPriority: 6, supplyOnlyOwners: ['CN'], procurement: { mode: 'import', supplier: '米国', from: [1935, 1], until: [1936, 12], weight: 1, totalCap: 24 }, build: mkAirBuild(1935, 6, 24, [85, 90, 120], [28, 30, 40]) }),
    i15bis_cn:       mkAir('ポリカルポフI-15bis（ソ連供与）', 'I-15bis', 'CN', 'fighter', 3, 165, 360, 18, 10, 4, 13, 'bomb', 12, 2, 0.18, '1937年〜ソ連志願航空隊・中国空軍の主力複葉戦闘機', { dogfightBonus: 1.12, fragile: true }, { reconFallbackOrder: 11, strafePower: 10, supplyOnlyOwners: ['CN'], supplyFrom: [1937, 11], procurement: { mode: 'aid', supplier: 'ソ連供与', from: [1937, 11], until: [1941, 6], routes: ['aid_northwest'], weight: 3, totalCap: 250 }, build: mkAirBuild(1937, 6, 24, [92, 102, 130], [30, 34, 44]) }),
    i16_cn: mkAir('ポリカルポフI-16（ソ連供与）', 'I-16', 'CN', 'fighter', 3, 185, 400, 19, 10, 4, 13, 'bomb', 12, 2, 0.18, '1937年〜ソ連供与の単葉戦闘機・1938〜40年の防空主力', {"dogfightBonus": 1.06, "fragile": true}, { strafePower: 9, reconFallbackOrder: 11, supplyOnlyOwners: ['CN'], supplyFrom: [1937, 11], procurement: { mode: 'aid', supplier: 'ソ連供与', from: [1937, 11], until: [1941, 6], routes: ['aid_northwest'], weight: 3, totalCap: 300 }, build: mkAirBuild(1937, 6, 24, [104, 116, 148], [34, 38, 50]) }),
    sb2_cn:          mkAir('ツポレフSB-2（ソ連供与）', 'SB-2', 'CN', 'levelBomber', 33, 200, 650, 7, 13, 7, 18, 'bomb', 46, 9, 0.20, '1937年〜ソ連供与の高速双発爆撃機', { fragile: true, levelBombShipPenalty: 0.7 }, { reconFallbackOrder: 5, supplyOnlyOwners: ['CN'], supplyFrom: [1937, 11], procurement: { mode: 'aid', supplier: 'ソ連供与', from: [1937, 11], until: [1941, 6], routes: ['aid_northwest'], weight: 1, totalCap: 180 }, build: mkAirBuild(1937, 3, 30, [150, 165, 215], [50, 55, 72]) }),
    db3_cn:          mkAir('イリューシンDB-3（ソ連供与）', 'DB-3', 'CN', 'levelBomber', 33, 190, 900, 7, 14, 8, 20, 'bomb', 52, 10, 0.20, '1939年〜少数供与の長距離爆撃機', { levelBombShipPenalty: 0.7 }, { reconFallbackOrder: 5, supplyOnlyOwners: ['CN'], supplyFrom: [1939, 1], procurement: { mode: 'aid', supplier: 'ソ連供与', from: [1939, 1], until: [1941, 6], routes: ['aid_northwest'], weight: 1, totalCap: 30 }, build: mkAirBuild(1939, 3, 32, [170, 185, 240], [56, 62, 80]) }),
    i153_cn:        mkAir('ポリカルポフI-153（ソ連供与）', 'I-153', 'CN', 'fighter', 3, 175, 380, 19, 10, 4, 13, 'bomb', 12, 2, 0.18, '1939年〜ソ連供与の複葉戦闘機（引き込み脚）', { dogfightBonus: 1.12, fragile: true }, { reconFallbackOrder: 11, strafePower: 10, supplyOnlyOwners: ['CN'], supplyFrom: [1939, 1], procurement: { mode: 'aid', supplier: 'ソ連供与', from: [1939, 1], until: [1941, 6], routes: ['aid_northwest'], weight: 2, totalCap: 120 }, build: mkAirBuild(1939, 6, 24, [96, 106, 134], [32, 35, 45]) }),
    gladiator_cn:    mkAir('グロスター・グラジエーター', 'グラジエーター', 'CN', 'fighter', 3, 165, 340, 17, 11, 4, 13, 'bomb', 10, 2, 0.16, '1937年10月36機購入・香港経由で搬入された複葉戦闘機（供与ではない）', { dogfightBonus: 1.10, fragile: true }, { reconFallbackOrder: 10, strafePower: 10, supplyOnlyOwners: ['CN'], supplyFrom: [1937, 11], procurement: { mode: 'import', supplier: '英国（香港経由購入）', from: [1937, 11], until: [1938, 6], routes: ['aid_hk_canton'], weight: 2, totalCap: 36 }, build: mkAirBuild(1937, 6, 24, [100, 110, 142], [33, 36, 48]) }),
    p40b_avg:        mkAir('P-40B（AVGフライングタイガース）', 'P-40B', 'CN', 'fighter', 3, 195, 430, 26, 17, 4, 14, 'bomb', 22, 4, 0.22, '1941年12月〜AVGの主力・ビルマ/雲南防空', { rugged: true, dogfightBonus: 1.08 }, { reconFallbackOrder: 8, strafePower: 13, supplyOnlyOwners: ['CN'], supplyFrom: [1941, 12], procurement: { mode: 'aid', supplier: '米供与（AVG）', from: [1941, 12], until: [1942, 7], routes: ['aid_burma_road'], weight: 3, totalCap: 100 }, build: mkAirBuild(1941, 6, 27, [130, 145, 185], [43, 48, 62]) }),
    f2a_buffalo:     mkAir('F2A-3 バッファロー', 'F2A', 'US', 'fighter', 2, 168, 520, 19, 13, 4, 13, 'bomb', 10, 2, 0.14, '初期単葉艦上戦闘機・運動性良好だが重武装化で速度低下', { dogfightBonus: 1.06 }, { reconFallbackOrder: 13, strafePower: 11, build: mkAirBuild(1941, 12, 20, [95, 110, 135], [30, 35, 45]) }),
    tbd_devastator:  mkAir('TBD-1 デバステーター', 'TBD', 'US', 'torpedoBomber', 9, 132, 380, 4, 11, 5, 15, 'torpedo', 48, 11, 0.22, '初期単葉艦上雷撃機・低速で防御弱く初期Mk13魚雷の制約あり', { fragile: true }, { reconFallbackOrder: 4, levelBombPower: 46, levelBombPen: 10, levelBombHit: 0.22, build: mkAirBuild(1937, 12, 22, [110, 125, 155], [35, 40, 55]) }),
    f4f_4:           mkAir('F4F-4 ワイルドキャット', 'F4F', 'US', 'fighter', 2, 175, 420, 27, 18, 4, 14, 'bomb', 12, 2, 0.16, '重武装6挺・頑丈な機体と防弾タンク（サッチウィーブ）', { rugged: true }, { reconFallbackOrder: 12, strafePower: 13, build: mkAirBuild(1942, 12, 22, [130, 150, 190], [45, 50, 70], 'us_wpn_f4f4', [132,1941,150,6,0,'us_wpn_f4f3',{'desc':'F4F-4の量産体制を確立'}]) }),
    p400:            mkAir('P-400 エアラコブラ', 'P-400', 'US', 'fighter', 2, 185, 360, 20, 16, 4, 14, 'bomb', 18, 3, 0.20, '高高度空戦苦手／20mm機関砲による低空掃射・哨戒適正', { strafeBonus: 1.25 }, { reconFallbackOrder: 10, strafePower: 22, build: mkAirBuild(1941, 12, 21, [110, 125, 160], [38, 42, 58]) }),
    sbd_3:           mkAir('SBD-3 ドーントレス', 'SBD', 'US', 'diveBomber', 1, 160, 480, 10, 16, 7, 18, 'bomb', 62, 15, 0.47, '1000lb爆弾の急降下大威力＋後部連装機銃による高い自衛力', { diveAccuracy: 1.12, heavyGunner: true, rugged: true }, { reconFallbackOrder: 1, build: mkAirBuild(1941, 12, 22, [120, 135, 175], [40, 45, 65], 'us_wpn_sbd3', [135,1940,540,5,0,'us_air_monoplane_37',{'desc':'SBD-3の設計・量産体制を確立'}]) }),
    tbf_1:           mkAir('TBF-1 アベンジャー', 'TBF', 'US', 'torpedoBomber', 9, 155, 520, 7, 16, 6, 16, 'torpedo', 52, 11, 0.24, '重装甲・防御銃座装備／初期Mk13魚雷の投下制約あり', { rugged: true, heavyGunner: true }, { reconFallbackOrder: 3, levelBombPower: 52, levelBombPen: 11, levelBombHit: 0.26, build: mkAirBuild(1942, 12, 24, [135, 150, 195], [45, 50, 70], 'us_wpn_tbf', [137,1940,720,5,0,'us_air_monoplane_37',{'name':'TBF アベンジャー 開発','desc':'TBFアベンジャーの設計・量産体制を確立'}]) }),
    b17_e:           mkAir('B-17E フライングフォートレス', 'B-17E', 'US', 'levelBomber', 33, 185, 950, 14, 26, 9, 22, 'bomb', 48, 11, 0.13, '重防御要塞・迎撃耐性極高／高高度水平爆撃のため対艦命中低', { rugged: true, heavyGunner: true, levelBombShipPenalty: 0.55 }, { reconFallbackOrder: 5, build: mkAirBuild(1941, 6, 32, [220, 240, 310], [75, 80, 115], 'us_wpn_b17e', [139,1940,540,5,0,'us_sci_base_eng',{'desc':'B-17Eの量産体制を確立'}]) }),
    os2u_3:          mkAir('OS2U キングフィッシャー', 'OS2U', 'US', 'recon', 20, 115, 360, 2, 10, 14, 22, 'bomb', 8, 1, 0.10, '艦載カタパルト観測機・低速短距離', {}, { reconPriority: 5, build: mkAirBuild(1941, 6, 16, [75, 80, 110], [25, 25, 40]) }),
    pby_5:           mkAir('PBY-5 カタリナ', 'PBY', 'US', 'recon', 52, 110, 1050, 3, 13, 19, 32, 'bomb', 22, 4, 0.12, '超長距離哨戒飛行艇・夜間/薄暮レーダー哨戒適正', { nightReconBonus: 1.35 }, { reconPriority: 3, build: mkAirBuild(1940, 4, 28, [145, 140, 210], [45, 45, 75], null, [138,1939,540,4,0,'us_air_monoplane_37',{'key':'us_wpn_pby','desc':'PBY-5カタリナの量産体制を確立'}]) }),

    // --- 連合軍機（1943〜1948年世代・新鋭艦載機・B-29・ジェット戦闘機） ---
    f6f_hellcat:     mkAir('F6F-5 ヘルキャット', 'F6F-5', 'US', 'fighter', 3, 225, 540, 37, 22, 5, 15, 'bomb', 24, 4, 0.24, '2000馬力級艦上戦闘機・重装甲とロケット/爆弾搭載能力を兼備', { rugged: true, dogfightBonus: 1.16, strafeBonus: 1.15 }, { reconFallbackOrder: 10, strafePower: 20, build: mkAirBuild(1944, 12, 24, [175, 195, 245], [55, 60, 85], 'us_wpn_f6f5', [133,1944,150,7,0,'us_wpn_f6f3',{'desc':'F6F-5の量産体制を確立'}]) }),
    f4u_corsair:     mkAir('F4U-1D コルセア', 'F4U-1D', 'US', 'fighter', 3, 238, 560, 39, 21, 5, 15, 'bomb', 28, 5, 0.26, '高速逆ガル翼艦戦・制空から対艦爆装攻撃までこなす万能機', { rugged: true, dogfightBonus: 1.18, diveAccuracy: 1.06 }, { reconFallbackOrder: 9, strafePower: 22, build: mkAirBuild(1944, 12, 25, [175, 195, 240], [60, 65, 90], 'us_wpn_f4u1d', [134,1943,180,7,0,'us_wpn_f4u1',{'desc':'F4U-1Dの量産体制を確立'}]) }),
    sb2c_helldiver:  mkAir('SB2C-4 ヘルダイバー', 'SB2C', 'US', 'diveBomber', 1, 195, 540, 12, 18, 7, 18, 'bomb', 74, 17, 0.50, '機内爆弾倉に1600lb爆弾搭載可能な大型急降下爆撃機', { diveAccuracy: 1.15, rugged: true, heavyGunner: true }, { reconFallbackOrder: 1, build: mkAirBuild(1944, 12, 25, [160, 175, 225], [55, 60, 85], 'us_wpn_sb2c', [136,1941,720,6,0,'us_wpn_sbd3',{'name':'SB2C ヘルダイバー 開発','desc':'SB2Cヘルダイバーの設計・量産体制を確立'}]) }),
    p51_mustang:     mkAir('P-51D マスタング', 'P-51D', 'US', 'fighter', 2, 255, 820, 41, 19, 5, 16, 'bomb', 20, 3, 0.22, 'ドロップタンク装備の超長距離護衛戦闘機・高高度制空の王者', { dogfightBonus: 1.22, strafeBonus: 1.20 }, { reconFallbackOrder: 8, strafePower: 22, build: mkAirBuild(1944, 12, 24, [180, 200, 250], [60, 68, 90], 'us_wpn_p51d', [141,1944,150,7,0,'us_wpn_p51b',{'desc':'P-51Dの量産体制を確立'}]) }),
    b29_superfortress: mkAir('B-29 スーパーフォートレス', 'B-29', 'US', 'levelBomber', 33, 235, 1650, 20, 30, 14, 28, 'bomb', 82, 16, 0.20, '与圧キャビン・遠隔操作銃座を備えた超大型戦略重爆撃機', { rugged: true, heavyGunner: true, levelBombShipPenalty: 0.62 }, { reconFallbackOrder: 4, build: mkAirBuild(1944, 4, 38, [300, 320, 410], [100, 105, 150], 'us_wpn_b29', [140,1940,900,5,0,'us_wpn_b17e',{'desc':'B-29の設計・量産体制を確立'}]) }),
    p80_shootingstar:mkAir('P-80 シューティングスター', 'P-80', 'US', 'fighter', 2, 325, 520, 45, 20, 5, 15, 'bomb', 22, 4, 0.24, '米陸軍航空軍初の実用ターボジェット戦闘機・圧倒的高速力', { dogfightBonus: 1.24, jetSpeed: true, rugged: true }, { reconFallbackOrder: 11, strafePower: 24, build: mkAirBuild(1945, 6, 32, [235, 250, 315], [80, 85, 115]) }),
    f9f_panther:     mkAir('F9F-2 パンサー', 'F9F', 'US', 'fighter', 3, 335, 560, 48, 23, 6, 16, 'bomb', 30, 5, 0.28, '艦載ジェット戦闘爆撃機の初期型', { dogfightBonus: 1.26, jetSpeed: true, rugged: true }, { reconFallbackOrder: 9, strafePower: 28, build: mkAirBuild(1947, 6, 35, [255, 270, 340], [85, 90, 125]) }),
    f4f_3: mkAir('F4F-3 ワイルドキャット', 'F4F-3', 'US', 'fighter', 2, 178, 440, 26, 17, 4, 14, 'bomb', 10, 2, 0.15, 'ずんぐりした胴体で空母の甲板に並び、太平洋の開戦期に艦隊上空の守りを担った。派手さはないが、被弾しても帰ってくる粘り強さが搭乗員を支えた。', { rugged: true, dogfightBonus: 1.10 }, { reconFallbackOrder: 8, strafePower: 13, build: mkAirBuild(1940, 12, 24, [125, 140, 175], [40, 45, 60], 'us_wpn_f4f3', [116,1939,540,5,1,'us_air_monoplane_37']) }),
    fm2: mkAir('FM-2 ワイルドキャット', 'FM-2', 'US', 'fighter', 2, 182, 430, 27, 18, 4, 14, 'bomb', 12, 2, 0.16, '護衛空母の短い甲板からでも使いやすいよう軽くしたワイルドキャット。船団護衛や対潜哨戒の地味な務めを担い続けた。', { rugged: true, dogfightBonus: 1.10 }, { reconFallbackOrder: 8, strafePower: 13, build: mkAirBuild(1943, 12, 24, [145, 165, 205], [40, 45, 60], 'us_wpn_fm2', [122,1943,180,7,7,'us_wpn_f4f4']) }),
    f6f_3: mkAir('F6F-3 ヘルキャット', 'F6F-3', 'US', 'fighter', 3, 218, 520, 34, 20, 5, 15, 'bomb', 26, 5, 0.24, '零戦と戦うために生まれた艦上戦闘機ヘルキャット。頑丈で着艦も素直で、搭乗員を生きて帰すことに長けていた。', { rugged: true, dogfightBonus: 1.10 }, { reconFallbackOrder: 8, strafePower: 17, build: mkAirBuild(1943, 12, 24, [145, 165, 205], [40, 45, 60], 'us_wpn_f6f3', [119,1941,720,7,4,'us_wpn_f4f4']) }),
    f4u_1: mkAir('F4U-1 コルセア', 'F4U-1', 'US', 'fighter', 3, 215, 560, 35, 20, 5, 15, 'bomb', 28, 5, 0.25, '長い機首の先でプロペラが唸り、離陸した途端に速さで戦場を切り裂いた。着艦の難しさから、まずは陸の飛行場でその力を磨くことになる。', { rugged: true, dogfightBonus: 1.10 }, { reconFallbackOrder: 8, strafePower: 17, build: mkAirBuild(1942, 12, 24, [140, 155, 195], [40, 45, 60], 'us_wpn_f4u1', [117,1940,720,7,2,'us_air_monoplane_37']) }),
    f4u_4: mkAir('F4U-4 コルセア', 'F4U-4', 'US', 'fighter', 3, 248, 580, 38, 21, 5, 15, 'bomb', 34, 7, 0.28, '沖縄戦に投入された発動機強化コルセア後期型', { rugged: true, dogfightBonus: 1.10 }, { reconFallbackOrder: 8, strafePower: 19, build: mkAirBuild(1945, 12, 24, [160, 180, 225], [40, 45, 60], 'us_wpn_f4u4', [118,1944,360,7,3,'us_wpn_f4u1d']) }),
    f8f_1: mkAir('F8F-1 ベアキャット', 'F8F', 'US', 'fighter', 2, 240, 520, 39, 20, 5, 15, 'bomb', 16, 3, 0.2, '小さく軽く、空母から素早く上がって迎撃する熊猫。戦争には間に合わず、戦後の艦隊防空を担った。', { rugged: true, dogfightBonus: 1.10 }, { reconFallbackOrder: 8, strafePower: 19, build: mkAirBuild(1945, 12, 24, [160, 180, 225], [40, 45, 60], 'us_wpn_f8f', [121,1944,720,7,6,'us_wpn_f6f5']) }),
    f7f_1: mkAir('F7F-1 タイガーキャット', 'F7F', 'US', 'fighter', 3, 245, 700, 36, 20, 6, 16, 'bomb', 36, 7, 0.28, '双発の重さで殴る海兵隊の戦闘爆撃機。空母への着艦は難しく、陸上基地から出撃した。', { rugged: true, dogfightBonus: 1.10 }, { reconFallbackOrder: 8, strafePower: 18, build: mkAirBuild(1944, 12, 24, [150, 170, 215], [40, 45, 60], 'us_wpn_f7f', [120,1943,720,7,5,'us_wpn_f6f3']) }),
    sbd_5: mkAir('SBD-5 ドーントレス', 'SBD-5', 'US', 'diveBomber', 5, 165, 460, 11, 17, 9, 18, 'bomb', 64, 12, 0.48, '新型機への交代が進む中でも、操縦の素直さと急降下の正確さで信頼されたドーントレス後期型。空母と陸上基地の双方で使われた。', { rugged: true, heavyGunner: true }, { reconFallbackOrder: 3, build: mkAirBuild(1943, 6, 24, [215, 235, 295], [55, 60, 80], 'us_wpn_sbd5', [130,1943,150,7,7,'us_wpn_sbd3']) }),
    tbm_3: mkAir('TBM-3 アベンジャー', 'TBM-3', 'US', 'torpedoBomber', 9, 175, 540, 10, 17, 7, 18, 'torpedo', 62, 14, 0.42, '発動機を強くしロケットも積めるようになったアベンジャー。対潜哨戒から艦隊攻撃まで何でもこなした。', { rugged: true, heavyGunner: true }, { reconFallbackOrder: 3, levelBombPower: 58, levelBombPen: 12, levelBombHit: 0.26, build: mkAirBuild(1944, 6, 24, [225, 245, 305], [55, 60, 80], 'us_wpn_tbm3', [131,1943,180,7,0,'us_wpn_tbf']) }),
    ad1: mkAir('AD-1 スカイレイダー', 'AD', 'US', 'torpedoBomber', 9, 230, 700, 16, 20, 7, 18, 'torpedo', 70, 15, 0.46, '一人で乗り、爆弾も魚雷も抱えて飛ぶ万能攻撃機。戦後に生まれ、長く艦隊の打撃力を支えた。', { rugged: true, heavyGunner: true }, { reconFallbackOrder: 3, levelBombPower: 66, levelBombPen: 13, levelBombHit: 0.26, build: mkAirBuild(1946, 6, 24, [245, 265, 335], [55, 60, 80], 'us_wpn_ad1', [111,1944,720,7,4,'us_wpn_tbm3']) }),
    pbm_3: mkAir('PBM-3 マリナー', 'PBM', 'US', 'recon', 52, 150, 1250, 9, 18, 21, 32, 'bomb', 30, 6, 0.16, '海面に浮かぶ大きな船体から、夜明けの哨戒へゆっくり滑り出す。長い洋上飛行の合間、乗員は交代で休みながら潜水艦の影を探し続けた。', { rugged: true }, { reconPriority: 3, build: mkAirBuild(1942, 6, 24, [205, 225, 280], [55, 60, 80], 'us_wpn_pbm', [129,1940,720,7,6,'us_wpn_pby']) }),
    pb4y_2: mkAir('PB4Y-2 プライバティア', 'PB4Y', 'US', 'recon', 37, 190, 1300, 12, 19, 20, 30, 'bomb', 40, 8, 0.2, '爆撃機を単尾翼に改めた哨戒機。広い海を長く飛び、潜水艦と船団を見張り続けた。', { rugged: true }, { reconPriority: 3, build: mkAirBuild(1944, 6, 24, [225, 245, 305], [55, 60, 80], 'us_wpn_pb4y', [128,1943,360,7,5,'us_wpn_b24d']) }),
    p40_n: mkAir('P-40N ウォーホーク', 'P-40', 'US', 'fighter', 3, 195, 480, 26, 18, 4, 14, 'bomb', 28, 5, 0.24, '軽量化で息を吹き返したウォーホーク後期型。中国や太平洋の低空で、対地攻撃と迎撃に頑丈な機体を酷使した。', { rugged: true, dogfightBonus: 1.10 }, { owners: ['US','CN'], supplyOnlyOwners: ['CN'], reconFallbackOrder: 8, strafePower: 13, procurement: { mode: 'aid', owner: 'CN', supplier: '米供与（レンドリース）', from: [1943, 1], routes: ['aid_burma_road', 'aid_hump_airlift'], weight: 2, totalCap: 200 }, build: mkAirBuild(1943, 12, 24, [145, 165, 205], [40, 45, 60], 'us_wpn_p40', [124,1943,180,7,1,'us_wpn_p40e']) }),
    p38_j: mkAir('P-38J ライトニング', 'P-38', 'US', 'fighter', 3, 235, 900, 34, 19, 6, 16, 'bomb', 36, 7, 0.28, '山本長官撃墜機の後継となる長距離ライトニング', { rugged: true, dogfightBonus: 1.10 }, { reconFallbackOrder: 8, strafePower: 17, build: mkAirBuild(1943, 12, 24, [145, 165, 205], [40, 45, 60], 'us_wpn_p38', [123,1943,180,7,0,'us_sci_base_eng']) }),
    p47_d: mkAir('P-47D サンダーボルト', 'P-47', 'US', 'fighter', 3, 235, 650, 35, 22, 5, 15, 'bomb', 38, 8, 0.3, '巨大で頑丈な機体にターボ過給器を積んだサンダーボルト。護衛から対地攻撃へ転じ、鉄道や車両を機銃で叩いた。', { rugged: true, dogfightBonus: 1.10 }, { reconFallbackOrder: 8, strafePower: 17, build: mkAirBuild(1943, 12, 24, [145, 165, 205], [40, 45, 60], 'us_wpn_p47', [125,1940,720,7,2,'us_sci_base_eng']) }),
    p51_b: mkAir('P-51B マスタング', 'P-51B', 'US', 'fighter', 3, 240, 850, 36, 19, 5, 15, 'bomb', 28, 5, 0.25, 'マーリン発動機への換装で高空性能と航続が跳ね上がったマスタング。爆撃機の傍らを長く飛び続ける護衛役を担った。', { rugged: true, dogfightBonus: 1.10 }, { owners: ['US','CN'], supplyOnlyOwners: ['CN'], reconFallbackOrder: 8, strafePower: 18, procurement: { mode: 'aid', owner: 'CN', supplier: '米供与（レンドリース）', from: [1944, 11], routes: ['aid_hump_airlift', 'aid_burma_road'], weight: 1, totalCap: 60 }, build: mkAirBuild(1943, 12, 24, [145, 165, 205], [40, 45, 60], 'us_wpn_p51b', [126,1942,720,7,3,'us_sci_base_eng']) }),
    p61: mkAir('P-61 ブラックウィドウ', 'P-61', 'US', 'fighter', 3, 210, 720, 30, 19, 8, 18, 'bomb', 30, 6, 0.24, '電探の目で夜空の敵を探す黒い未亡人。夜間戦闘の主役として、暗闇の戦いを変えた。', { rugged: true, nightReconBonus: 1.25 }, { reconFallbackOrder: 8, strafePower: 15, build: mkAirBuild(1944, 12, 24, [150, 170, 215], [40, 45, 60], 'us_wpn_p61', [127,1942,720,7,4,'us_sci_base_eng']) }),
    a20: mkAir('A-20 ハボック', 'A-20', 'US', 'levelBomber', 33, 210, 620, 10, 16, 6, 18, 'bomb', 44, 9, 0.3, '低く速く敵飛行場へ滑り込み、爆弾を落としてそのまま逃げ去る。軽快な双発機は、戦場の上を何度も往復する働き者として各地で使われた。', { rugged: true, heavyGunner: true }, { reconFallbackOrder: 3, build: mkAirBuild(1942, 6, 24, [205, 225, 280], [55, 60, 80], 'us_wpn_a20', [110,1939,720,7,3,'us_sci_base_eng']) }),
    b25_j: mkAir('B-25J ミッチェル', 'B-25', 'US', 'levelBomber', 33, 205, 760, 12, 17, 7, 20, 'bomb', 52, 11, 0.28, '前方機銃を増やした低空攻撃型も生まれたミッチェル後期型。ニューギニアの海面すれすれを飛んで艦船や飛行場を襲った。', { rugged: true, heavyGunner: true }, { owners: ['US','CN'], supplyOnlyOwners: ['CN'], reconFallbackOrder: 3, procurement: { mode: 'aid', owner: 'CN', supplier: '米供与（レンドリース）', from: [1944, 1], routes: ['aid_hump_airlift', 'aid_burma_road'], weight: 1, totalCap: 120 }, build: mkAirBuild(1943, 6, 24, [215, 235, 295], [55, 60, 80], 'us_wpn_b25', [114,1943,180,7,7,'us_sci_base_eng']) }),
    b26_b: mkAir('B-26B マローダー', 'B-26', 'US', 'levelBomber', 33, 205, 720, 11, 17, 7, 20, 'bomb', 54, 11, 0.28, '細い主翼で空を切り、着陸では速度を落としきれず滑走路の先が近づく。扱いの難しさに慣れた部隊では、速さそのものが身を守る武器になった。', { rugged: true, heavyGunner: true }, { reconFallbackOrder: 3, build: mkAirBuild(1942, 6, 24, [205, 225, 280], [55, 60, 80], 'us_wpn_b26', [115,1939,720,7,0,'us_sci_base_eng']) }),
    b17_g: mkAir('B-17G フライングフォートレス', 'B-17G', 'US', 'levelBomber', 33, 185, 1050, 16, 24, 9, 22, 'bomb', 64, 13, 0.22, '機首下の銃座で正面からの攻撃に備えたフライングフォートレス最終量産型。編隊を組んで互いを援護し合いながら爆撃した。', { rugged: true, heavyGunner: true }, { reconFallbackOrder: 3, build: mkAirBuild(1943, 6, 24, [215, 235, 295], [55, 60, 80], 'us_wpn_b17g', [112,1943,150,7,5,'us_wpn_b17e']) }),
    b24_j: mkAir('B-24J リベレーター', 'B-24', 'US', 'levelBomber', 33, 190, 1250, 14, 21, 10, 24, 'bomb', 68, 13, 0.22, '航続と搭載量に優れ、米国で最も多く造られた四発重爆リベレーター。欧州でも太平洋でも、長距離の爆撃と哨戒を担った。', { rugged: true, heavyGunner: true }, { reconFallbackOrder: 3, build: mkAirBuild(1943, 6, 24, [215, 235, 295], [55, 60, 80], 'us_wpn_b24', [113,1943,150,7,6,'us_wpn_b24d']) }),
    ki51: mkAir('九九式軍偵察機', '九九軍偵', 'JP', 'diveBomber', 5, 165, 450, 8, 11, 10, 20, 'bomb', 28, 6, 0.30, '陸軍直協・近距離偵察と軽爆撃を兼任', { fragile: true }, { reconPriority: 6, build: mkAirBuild(1940, 9, 21, [105, 115, 145], [35, 40, 50], 'jp_wpn_ki51', [65,1938,720,3,0,'jp_sci_base_eng',{'desc':'九九式軍偵察機の設計・量産体制を確立'}]) }),
    ki46_2: mkAir('一〇〇式司令部偵察機二型', '司偵二型', 'JP', 'recon', 4, 225, 850, 5, 12, 19, 27, 'bomb', 6, 1, 0.10, '武器を持たず、カメラと無線だけを抱えて敵地の上空を駆け抜ける。見つかっても逃げ切れる速さが、司令部の目となるための何よりの頼りだった。', { fragile: true }, { reconPriority: 3, build: mkAirBuild(1941, 6, 24, [150, 140, 200], [50, 45, 70], 'jp_wpn_ki46_2', [66,1940,720,5,0,'jp_wpn_ki48',{'desc':'一〇〇式司偵二型の設計・量産体制を確立'}]) }),
    l2d: mkAir('零式輸送機', '零式輸送機', 'JP', 'levelBomber', 32, 155, 850, 2, 10, 8, 20, 'bomb', 0, 1, 0.05, 'DC-3ライセンス生産の軍用輸送機（非武装輸送）', { fragile: true }, { reconFallbackOrder: 9, build: mkAirBuild(1939, 6, 27, [155, 120, 215], [50, 40, 75], 'jp_wpn_l2d', [67,1938,540,3,0,'jp_sci_base_eng',{'desc':'零式輸送機のライセンス生産体制を確立'}]) }),
    ki56: mkAir('一式貨物輸送機', '一式貨物輸送', 'JP', 'levelBomber', 32, 160, 900, 2, 11, 8, 20, 'bomb', 0, 1, 0.05, '貨物室に兵員や物資を積み、南方の島々へ静かに飛び立つ。戦うための機体ではないが、前線へ届く荷物の一つひとつが部隊の息をつないだ。', { fragile: true }, { reconFallbackOrder: 9, build: mkAirBuild(1941, 6, 27, [160, 125, 220], [55, 40, 75], 'jp_wpn_ki56', [68,1939,720,4,0,'jp_sci_base_eng',{'desc':'一式貨物輸送機の設計・量産体制を確立'}]) }),
    c47: mkAir('C-47 スカイトレイン輸送機', 'C-47', 'US', 'levelBomber', 32, 160, 900, 3, 14, 8, 20, 'bomb', 0, 1, 0.05, '空挺・航空輸送の主力輸送機（非武装輸送）', { rugged: true }, { owners: ['US','CN'], supplyOnlyOwners: ['CN'], reconFallbackOrder: 9, procurement: { mode: 'aid', owner: 'CN', supplier: '米供与（レンドリース）', from: [1942, 1], routes: ['aid_hump_airlift', 'aid_burma_road'], weight: 1, totalCap: 60 }, build: mkAirBuild(1942, 9, 24, [170, 130, 230], [55, 45, 80], 'us_wpn_c47', [142,1941,360,6,0,'us_sci_base_eng',{'desc':'C-47輸送機の量産体制を確立'}]) }),
    p40_e: mkAir('P-40E ウォーホーク', 'P-40E', 'US', 'fighter', 3, 200, 450, 29, 18, 4, 14, 'bomb', 24, 5, 0.24, '中国や南太平洋の空に現れ、高度を取ってからの急降下の一撃に賭けた。旋回勝負を避ける戦い方を覚えた搭乗員たちが、劣勢の空を支え続ける。', { rugged: true }, { owners: ['US','CN'], supplyOnlyOwners: ['CN'], reconFallbackOrder: 8, strafePower: 14, procurement: { mode: 'aid', owner: 'CN', supplier: '米供与（レンドリース）', from: [1942, 1], routes: ['aid_burma_road', 'aid_hump_airlift'], weight: 3, totalCap: 300 }, build: mkAirBuild(1942, 12, 22, [135, 150, 190], [45, 50, 65], 'us_wpn_p40e', [143,1941,540,6,0,'us_sci_base_eng',{'desc':'P-40Eの量産体制を確立'}]) }),
    b24_d: mkAir('B-24D リベレーター', 'B-24D', 'US', 'levelBomber', 33, 195, 1300, 13, 20, 10, 24, 'bomb', 64, 13, 0.22, '細長い主翼を広げ、重い爆弾を抱えて遠い目標へ向かう。洋上哨戒から爆撃まで任される万能ぶりが、各地の部隊で重宝される理由となった。', { rugged: true, heavyGunner: true, levelBombShipPenalty: 0.60 }, { reconFallbackOrder: 4, build: mkAirBuild(1942, 6, 32, [245, 260, 340], [80, 85, 115], 'us_wpn_b24d', [144,1940,720,5,0,'us_wpn_b17e',{'desc':'B-24Dの設計・量産体制を確立'}]) }),
    // --- ステップ1: 日本陸軍航空1935年世代・蘭豪仏タイ・ソ連（1935年1月配備機はminYearのみ解禁） ---
    type91_fighter: mkAir('九一式戦闘機','九一戦','JP','fighter',2,155,330,13,8,3,12,'bomb',6,1,0.12,'陸軍パラソル翼単葉戦闘機・格闘戦重視／武装貧弱',{dogfightBonus:1.10,fragile:true},{reconFallbackOrder:14,strafePower:7,build:mkAirBuild(1935,12,18,[78,88,108],[24,29,39])}),
    type92_fighter: mkAir('九二式戦闘機','九二戦','JP','fighter',2,165,350,14,8,3,12,'bomb',6,1,0.12,'高速複葉戦闘機・上昇力良好／7.7mm機銃2挺のみ・離着陸の安定性に癖',{dogfightBonus:1.08,fragile:true},{reconFallbackOrder:14,strafePower:7,build:mkAirBuild(1935,12,18,[80,90,110],[25,30,40])}),
    type88_recon: mkAir('八八式偵察機','八八式偵','JP','recon',5,125,420,4,8,10,18,'bomb',14,3,0.16,'二人乗りの複葉機が低く飛び、地上の部隊へ敵の様子を知らせる。陸軍の偵察と直協を担う地道な働き手だった。',{fragile:true},{reconPriority:6,strafePower:5,build:mkAirBuild(1935,9,18,[75,85,105],[24,28,38])}),
    type92_recon: mkAir('九二式偵察機','九二式偵','JP','recon',4,140,450,4,8,11,19,'bomb',10,2,0.14,'単葉偵察機・高速化を図るも生産数少数',{fragile:true},{reconPriority:6,build:mkAirBuild(1935,9,19,[80,90,112],[26,30,40])}),
    ki3_93_light: mkAir('九三式単発軽爆撃機','九三式単軽','JP','diveBomber',1,135,430,5,9,6,16,'bomb',26,5,0.26,'陸軍単発軽爆・直協爆撃／7.7mm機銃2挺・爆弾最大500kg',{fragile:true},{reconFallbackOrder:4,strafePower:6,build:mkAirBuild(1935,9,20,[88,98,122],[28,32,42])}),
    ki2_93_twinlight: mkAir('九三式双発軽爆撃機','九三式双軽','JP','levelBomber',33,140,560,5,10,7,18,'bomb',36,7,0.20,'開放式風防・固定脚の一型が代表の双発軽爆',{fragile:true,levelBombShipPenalty:0.70},{reconFallbackOrder:4,build:mkAirBuild(1935,6,23,[115,125,160],[36,40,55])}),
    ki1_93_heavy: mkAir('九三式重爆撃機','九三式重爆','JP','levelBomber',33,125,620,4,10,7,18,'bomb',42,8,0.18,'低速で防御の弱い陸軍初期双発重爆撃機',{fragile:true,levelBombShipPenalty:0.65},{reconFallbackOrder:5,build:mkAirBuild(1935,6,25,[130,140,180],[42,46,62])}),
    ki10_95: mkAir('九五式戦闘機','九五戦','JP','fighter',3,175,380,17,9,4,13,'bomb',10,2,0.16,'複葉戦闘機の完成形・格闘戦優秀',{dogfightBonus:1.14,fragile:true},{reconFallbackOrder:11,strafePower:9,build:mkAirBuild(1936,12,20,[92,104,132],[30,35,46],'jp_wpn_ki10',[145,1934,540,1,4,'jp_sci_base_eng',{'name':'九五式戦闘機 開発','desc':'九五式戦闘機の設計・量産体制を確立'}])}),
    fokker_cv: mkAir('フォッカーC.V','C.V','NL','recon',5,120,400,5,8,10,18,'bomb',16,3,0.18,'蘭印陸軍航空の主力偵察・軽爆複葉機',{fragile:true},{reconPriority:6,strafePower:5,build:mkAirBuild(1935,9,19,[80,90,112],[26,30,40])}),
    curtiss_p6_hawk: mkAir('カーチスP-6Eホーク','P-6E','NL','fighter',2,150,300,14,9,3,12,'bomb',6,1,0.12,'複葉の翼を張ったホークは、蘭印陸軍で唯一の戦闘機中隊を任された、小さな航空隊の顔だった。',{dogfightBonus:1.06,fragile:true},{reconFallbackOrder:13,strafePower:8,build:mkAirBuild(1935,9,19,[82,92,114],[27,31,41])}),
    fokker_t4: mkAir('フォッカーT.IV','T.IV','NL','torpedoBomber',25,110,520,3,9,12,20,'torpedo',40,9,0.24,'島と島のあいだに広がる海を、水面を滑走路にして見回る蘭印の双発水上機。港の整備を待たずに飛び立てる身軽さが、植民地の広さを相手にする日々に合っていた。',{fragile:true},{reconPriority:5,levelBombPower:36,levelBombPen:7,levelBombHit:0.18,build:mkAirBuild(1935,6,24,[110,115,155],[36,38,54])}),
    dornier_wal: mkAir('ドルニエDo Jワール','ワール','NL','recon',52,95,700,2,9,14,24,'bomb',14,3,0.10,'船のような胴体で波間に浮かび、島から島へ飛ぶ飛行艇は、広い蘭印の海を見回る目として重宝された。',{fragile:true},{reconPriority:4,build:mkAirBuild(1935,4,26,[112,108,162],[37,36,57])}),
    martin_139_wh: mkAir('グレン・マーチン139WH','139WH','NL','levelBomber',33,160,700,6,11,8,20,'bomb',46,10,0.22,'蘭印防衛の主軸となる双発爆撃機（1936年発注）',{fragile:true,levelBombShipPenalty:0.68},{reconFallbackOrder:4,build:mkAirBuild(1937,6,26,[145,155,200],[47,50,68])}),
    do24k: mkAir('ドルニエDo 24K','Do24K','NL','recon',52,115,1100,4,12,19,30,'bomb',20,4,0.12,'ワールの後継・長距離哨戒飛行艇',{fragile:true},{reconPriority:3,build:mkAirBuild(1938,4,29,[150,145,215],[49,47,75])}),
    bristol_bulldog: mkAir('ブリストル・ブルドッグIIA','ブルドッグ','AU','fighter',2,140,300,13,8,3,12,'bomb',6,1,0.12,'RAAF唯一の単座戦闘機（複葉）',{dogfightBonus:1.08,fragile:true},{reconFallbackOrder:14,strafePower:7,build:mkAirBuild(1935,9,18,[78,88,108],[25,29,39])}),
    westland_wapiti: mkAir('ウェストランド・ワピチ','ワピチ','AU','diveBomber',5,115,420,4,8,9,17,'bomb',20,4,0.20,'RAAFの汎用・軽爆複葉機。豪州本土と北方の哨戒・直協を担う',{fragile:true},{reconPriority:7,strafePower:5,build:mkAirBuild(1935,9,19,[80,90,112],[26,30,40])}),
    hawker_demon: mkAir('ホーカー・デーモン','デーモン','AU','fighter',3,155,380,16,10,4,13,'bomb',14,3,0.18,'ワピチ後継の複座戦闘機（1935年受領開始）',{dogfightBonus:1.08,fragile:true},{reconFallbackOrder:11,strafePower:9,build:mkAirBuild(1936,9,20,[92,104,132],[30,35,46])}),
    seagull_v: mkAir('スーパーマリン・シーガルV','シーガルV','AU','recon',20,110,420,4,9,12,20,'bomb',10,2,0.14,'豪海軍艦載水上偵察機（1935年受領開始）',{fragile:true},{owners:['AU','UK'],reconPriority:5,build:mkAirBuild(1936,6,20,[85,92,122],[28,30,42])}),
    potez_25: mkAir('ポテーズ25TOE','ポテーズ25','FR','recon',5,115,450,4,8,10,18,'bomb',18,4,0.18,'仏印航空の主力偵察・軽爆複葉機',{fragile:true},{reconPriority:6,strafePower:5,build:mkAirBuild(1935,9,19,[80,90,112],[26,30,40])}),
    cams_37: mkAir('CAMS 37飛行艇','CAMS37','FR','recon',52,90,650,2,8,13,23,'bomb',12,3,0.10,'仏印海軍カットライ駐留の哨戒飛行艇',{fragile:true},{reconPriority:5,build:mkAirBuild(1935,4,25,[108,104,155],[35,34,54])}),
    potez_540: mkAir('ポテーズ540','ポテーズ540','FR','levelBomber',33,140,650,5,11,8,19,'bomb',40,8,0.20,'仏双発爆撃機（本土・北アフリカ配備。仏印型は542）',{fragile:true,levelBombShipPenalty:0.68},{reconFallbackOrder:4,build:mkAirBuild(1936,6,25,[132,142,185],[43,46,64])}),
    vought_v93s: mkAir('ヴォートV-93Sコルセア','V-93S','TH','diveBomber',5,140,420,7,9,8,16,'bomb',22,4,0.24,'シャム空軍の攻撃・偵察兼任機（ライセンス生産）',{fragile:true},{reconPriority:7,strafePower:6,build:mkAirBuild(1935,9,19,[84,94,118],[27,31,42])}),
    i15: mkAir('ポリカルポフI-15','I-15','SU','fighter',2,160,350,16,9,3,12,'bomb',8,1,0.14,'複葉の翼を翻して鋭く旋回に入るソ連の戦闘機は、相手の後ろへ回り込む格闘戦で本領を発揮した。',{dogfightBonus:1.12,fragile:true},{reconFallbackOrder:12,strafePower:8,build:mkAirBuild(1935,12,19,[84,94,118],[27,31,42])}),
    i16: mkAir('ポリカルポフI-16','I-16','SU','fighter',3,185,400,19,10,4,13,'bomb',12,2,0.18,'世界初の実用低翼単葉・引込脚戦闘機の一つ・高速だが操縦難',{dogfightBonus:1.06,fragile:true},{reconFallbackOrder:11,strafePower:9,build:mkAirBuild(1936,12,21,[96,108,138],[31,36,48])}),
    // Yak-1／Il-4（2027-01-01）: ソ連戦闘機はI-16終了（1941年）後、爆撃機は
    // TB-3終了（1937年）後に後継が無く生産が止まっていたため追加。
    // 性能は同世代機の並びに置く（Yak-1はP-40B級、Il-4は九七式重爆級）。
    su_yak1: mkAir('ヤコブレフYak-1','Yak-1','SU','fighter',3,210,420,26,14,4,14,'bomb',16,3,0.20,'木と布の軽い機体で鋭く切り返すソ連の新型戦闘機。初期の不調を乗り越えて前線の空を支えた',{dogfightBonus:1.08,fragile:true},{reconFallbackOrder:9,strafePower:11,build:{...mkAirBuild(1941,12,21,[112,124,158],[36,40,52]),maxYear:1944,successorKey:'su_yak9'}}),
    su_yak9: mkAir('ヤコブレフYak-9','Yak-9','SU','fighter',3,220,500,29,15,4,14,'bomb',18,3,0.20,'軽くて扱いやすく、航続距離も伸びたソ連戦闘機の完成形。満洲の空にも姿を見せた',{dogfightBonus:1.08},{reconFallbackOrder:8,strafePower:12,build:mkAirBuild(1943,12,21,[118,130,166],[38,42,54])}),
    su_il4: mkAir('イリューシンIl-4','Il-4','SU','levelBomber',33,165,800,6,12,7,19,'bomb',52,8,0.20,'長距離を飛んで夜の闇に紛れて爆撃するソ連の双発爆撃機。極東でも哨戒と爆撃の要だった',{fragile:true,levelBombShipPenalty:0.65},{reconFallbackOrder:6,build:mkAirBuild(1940,6,25,[132,142,185],[43,46,64])}),
    r5_recon: mkAir('ポリカルポフR-5','R-5','SU','recon',5,120,500,4,8,11,19,'bomb',20,4,0.20,'偵察も連絡も軽い爆撃もこなす複葉機は、ソ連の前線で何でも屋としてあちこちに顔を出した。',{fragile:true},{reconPriority:6,strafePower:5,build:mkAirBuild(1935,9,19,[80,90,112],[26,30,40])}),
    tb3: mkAir('ツポレフTB-3','TB-3','SU','levelBomber',33,115,700,4,12,8,20,'bomb',48,9,0.18,'ソ連四発重爆撃機・低速だが大型爆装',{fragile:true,levelBombShipPenalty:0.62},{reconFallbackOrder:5,build:mkAirBuild(1935,4,28,[150,150,215],[49,49,75])}),
    mbr2: mkAir('ベリエフMBR-2','MBR-2','SU','recon',52,105,700,2,9,14,24,'bomb',14,3,0.10,'凍る海でも夏の黒海でも、船体の底で水を受けて働くソ連の飛行艇。華やかな戦闘より、救助や見張りの地道な出番が似合う機体だった。',{fragile:true},{reconPriority:4,build:mkAirBuild(1935,4,25,[110,106,158],[36,35,55])})


  };

  // === 2026-12-16精査追加: 日米航空機の型式違い・役割欠落（優先度A/B） ===
  // 既存の近縁機を土台に、史実の型式差（速力・航続・武装・防御・役割）を上書きする。
  // build.dev により兵器開発ノードが自動生成され、1935年既存機は設計1934年・前提なしで開始時解禁済みになる。
  const deriveAirVariant = (baseKey, name, short, traitLabel, overrides, buildSpec) => {
    const base = AIRCRAFT_TYPES[baseKey];
    const { buildCostScale = 1, ...rest } = overrides || {};
    const out = { ...base, name, short, traitLabel, traits: { ...(base.traits || {}), ...(rest.traits || {}) } };
    for (const [k, v] of Object.entries(rest)) {
      if (k === 'traits') continue;
      if (v === null) delete out[k]; else out[k] = v;
    }
    delete out.owners; delete out.supplyOnlyOwners; delete out.procurement;
    // 年代絵の切替年は派生型へ継承しない（改装後絵の artRefitMod と同じ）
    if (rest.artEraSwitchYear == null) delete out.artEraSwitchYear;
    const bb = base.build || {};
    const scale = (arr, fallback) => (arr || fallback).map((x) => Math.round(x * buildCostScale));
    out.build = mkAirBuild(buildSpec.minYear, bb.lotSize || 6, bb.buildDays || 24,
      scale(bb.cost, [140, 160, 210]), scale(bb.scrap, [45, 50, 70]), buildSpec.reqTech,
      [buildSpec.seq, buildSpec.designYear, buildSpec.devDays, buildSpec.tier, buildSpec.col, buildSpec.prereq]);
    return out;
  };
  Object.assign(AIRCRAFT_TYPES, {
    a5m4_96: deriveAirVariant('a5m_96',"九六式艦上戦闘機四号","九六艦戦四号","空母の甲板から飛び立つ日本海軍戦闘機が、複葉を脱ぎ捨てた姿。中国大陸の空で腕を磨いた操縦者たちとともに、艦隊上空の番人を務めた。",{"speedKt":175,"rangeNm":420,"airCombat":23,"defense":12},{"seq":275,"minYear":1938,"designYear":1937,"devDays":150,"tier":3,"col":3,"prereq":"jp_air_1936","reqTech":"jp_wpn_a5m4_96"}),
    zero_52a: deriveAirVariant('zero_52',"零式艦上戦闘機五二甲型","零戦五二甲","20mm機銃弾数増・排気管集合化",{"speedKt":198,"rangeNm":490,"airCombat":32,"defense":17,"bombPower":18},{"seq":276,"minYear":1943,"designYear":1943,"devDays":120,"tier":6,"col":4,"prereq":"jp_wpn_zero_52","reqTech":"jp_wpn_zero_52a"}),
    zero_53: deriveAirVariant('zero_52c',"零式艦上戦闘機五三型","零戦五三","水メタノール噴射・少数生産の後期型",{"speedKt":205,"rangeNm":500,"airCombat":33,"defense":18},{"seq":277,"minYear":1945,"designYear":1944,"devDays":180,"tier":7,"col":5,"prereq":"jp_wpn_zero_52c","reqTech":"jp_wpn_zero_53"}),
    ki43_3: deriveAirVariant('ki43_2',"一式戦闘機 隼三型","隼三型","隼の最後の量産型で、発動機と防弾に手が入った。軽さと格闘性能で、終戦まで各地の空に姿があった。",{"speedKt":188,"rangeNm":520,"airCombat":28,"defense":15},{"seq":278,"minYear":1944,"designYear":1943,"devDays":150,"tier":6,"col":6,"prereq":"jp_wpn_ki43_2","reqTech":"jp_wpn_ki43_3"}),
    ki44_1: deriveAirVariant('ki44_2',"二式単座戦闘機 鍾馗一型","鍾馗一型","細身の胴体に大きな発動機を収め、上昇する力で敵を迎え撃つ。軽快な格闘戦に慣れた搭乗員には、着陸の速さも含めて戸惑いの多い機体だった。",{"speedKt":192,"rangeNm":400,"airCombat":28,"defense":15,"bombPower":12},{"seq":279,"minYear":1942,"designYear":1940,"devDays":240,"tier":5,"col":7,"prereq":"jp_wpn_ki43","reqTech":"jp_wpn_ki44_1"}),
    ki44_3: deriveAirVariant('ki44_2',"二式単座戦闘機 鍾馗三型","鍾馗三型","大出力発動機で性能向上を狙った鍾馗の発展型だが、完成は試作機のみ。量産の夢は、迎撃戦闘機の進化の途中で途切れた。",{"speedKt":205,"rangeNm":430,"airCombat":32,"defense":17},{"seq":280,"minYear":1943,"designYear":1942,"devDays":180,"tier":6,"col":0,"prereq":"jp_wpn_ki44","reqTech":"jp_wpn_ki44_3"}),
    ki61_2: deriveAirVariant('ki61_1',"三式戦闘機 飛燕二型","飛燕二型","発動機を強くした飛燕の後期型だが、生産はなかなか進まなかった。B-29迎撃の期待を背負い、少数が前線へ出た。",{"speedKt":210,"rangeNm":480,"airCombat":32,"defense":18},{"seq":281,"minYear":1944,"designYear":1943,"devDays":180,"tier":6,"col":1,"prereq":"jp_wpn_ki61","reqTech":"jp_wpn_ki61_2"}),
    ki84_1b: deriveAirVariant('ki84_1',"四式戦闘機 疾風一型乙","疾風一型乙","20mm機関砲4門へ火力強化した疾風後期型",{"speedKt":214,"airCombat":36,"defense":20,"bombPower":34},{"seq":282,"minYear":1945,"designYear":1944,"devDays":150,"tier":7,"col":2,"prereq":"jp_wpn_ki84","reqTech":"jp_wpn_ki84_1b"}),
    ki100_2: deriveAirVariant('ki100_5',"五式戦闘機二型","五式戦二型","排気タービン装備の高高度迎撃試作型",{"speedKt":212,"rangeNm":520,"airCombat":34,"defense":19},{"seq":283,"minYear":1945,"designYear":1945,"devDays":150,"tier":7,"col":3,"prereq":"jp_wpn_ki100","reqTech":"jp_wpn_ki100_2"}),
    ki45_kai_c: deriveAirVariant('ki45',"二式複座戦闘機 屠龍改丙型","屠龍改丙","機首37mm砲装備の屠龍改丙型",{"speedKt":192,"rangeNm":660,"airCombat":27,"defense":17,"traits":{"nightReconBonus":1.2}},{"seq":284,"minYear":1944,"designYear":1943,"devDays":180,"tier":6,"col":4,"prereq":"jp_wpn_ki45","reqTech":"jp_wpn_ki45_kai_c"}),
    ki21_1: deriveAirVariant('ki21_2',"九七式重爆撃機一型","九七重爆一型","中国大陸の奥深くまで届く爆撃機を、陸軍が初めて本気で求めた答え。双発の大きな翼を広げ、遠くの飛行場や都市へ向かう長旅が任務だった。",{"speedKt":145,"rangeNm":600,"defense":10,"bombPower":44},{"seq":285,"minYear":1938,"designYear":1936,"devDays":300,"tier":1,"col":5,"prereq":"jp_sci_base_eng","reqTech":"jp_wpn_ki21_1"}),
    ki49_2: deriveAirVariant('ki49',"一〇〇式重爆撃機 呑龍二型","呑龍二型","防御を固めた胴体で爆撃航路を進むが、護衛のいない空では迎撃が容赦なく襲う。撃たれ強さだけでは届かない現実を、南方の戦場で突きつけられた。",{"speedKt":170,"rangeNm":720,"airCombat":9,"defense":15,"bombPower":56},{"seq":286,"minYear":1942,"designYear":1941,"devDays":180,"tier":5,"col":6,"prereq":"jp_wpn_ki49","reqTech":"jp_wpn_ki49_2"}),
    ki48_2: deriveAirVariant('ki48',"九九式双発軽爆撃機二型","九九双軽二型","双発の軽快さで前線近くへ入り、歩兵の進撃を空から助けた。搭載量の少なさは否めず、戦局が傾くにつれて無理な任務も増えていく。",{"speedKt":180,"rangeNm":580,"airCombat":7,"defense":13,"bombPower":42},{"seq":287,"minYear":1942,"designYear":1941,"devDays":180,"tier":5,"col":7,"prereq":"jp_wpn_ki48","reqTech":"jp_wpn_ki48_2"}),
    ki46_1: deriveAirVariant('ki46_2',"一〇〇式司令部偵察機一型","司偵一型","武装よりも脚の速さで生き残る、という割り切りのもとに生まれた長距離偵察機。まだ力不足の初期型ながら、細く長い影は新時代の偵察を予感させた。",{"speedKt":210,"rangeNm":800,"reconPower":17},{"seq":288,"minYear":1938,"designYear":1937,"devDays":300,"tier":3,"col":0,"prereq":"jp_sci_base_eng","reqTech":"jp_wpn_ki46_1"}),
    d4y_2: deriveAirVariant('d4y_1',"彗星一二型","彗星一二","発動機を替えて艦上爆撃機として整えた彗星。速さは魅力でも、空母の甲板から飛ぶ機会は限られていた。",{"speedKt":215,"rangeNm":540,"airCombat":11,"defense":14,"bombPower":54},{"seq":289,"minYear":1944,"designYear":1943,"devDays":180,"tier":6,"col":1,"prereq":"jp_wpn_d4y","reqTech":"jp_wpn_d4y_2"}),
    d4y_3: deriveAirVariant('d4y_1',"彗星三三型","彗星三三","空冷発動機に替えて信頼性を取り戻した彗星。陸上基地から出撃し、終盤の海上攻撃を担った。",{"speedKt":214,"rangeNm":520,"airCombat":11,"defense":15,"bombPower":56},{"seq":290,"minYear":1944,"designYear":1944,"devDays":150,"tier":7,"col":2,"prereq":"jp_wpn_d4y_2","reqTech":"jp_wpn_d4y_3"}),
    d4y_4: deriveAirVariant('d4y_1',"彗星四三型","彗星四三","爆装を増やした彗星の最後の型。母艦を失った海軍航空隊の、陸上からの反撃に使われた。",{"speedKt":220,"rangeNm":500,"airCombat":12,"defense":16,"bombPower":58},{"seq":291,"minYear":1945,"designYear":1944,"devDays":150,"tier":7,"col":3,"prereq":"jp_wpn_d4y_3","reqTech":"jp_wpn_d4y_4"}),
    b6n_1: deriveAirVariant('b6n_2',"天山一一型","天山一一","天山の初期型は、搭載発動機の不調に足を引っ張られて実用化が遅れた。換装した一二型へ、主役の座を譲ることになった。",{"speedKt":185,"rangeNm":540,"airCombat":7,"defense":12,"bombPower":60},{"seq":292,"minYear":1943,"designYear":1941,"devDays":300,"tier":5,"col":4,"prereq":"jp_wpn_kate","reqTech":"jp_wpn_b6n_1"}),
    kate_11: deriveAirVariant('kate_12',"九七式艦上攻撃機一号","九七艦攻一号","単葉の主翼に引き込み脚、三人乗りの艦上攻撃機は当時としては目新しい姿だった。空母の攻撃隊を近代化する一歩として、中国方面の空でも試されていく。",{"speedKt":145,"rangeNm":460,"defense":10,"bombPower":54},{"seq":293,"minYear":1937,"designYear":1935,"devDays":240,"tier":1,"col":5,"prereq":"jp_sci_base_eng","reqTech":"jp_wpn_kate_11"}),
    val_22: deriveAirVariant('val_11',"九九式艦上爆撃機二二型","九九艦爆二二","固定脚を下げたまま急降下し、照準を合わせ続ける搭乗員の腕が命中を決めた。古びて見える外見とは裏腹に、艦船にとっては油断できない相手である。",{"speedKt":170,"rangeNm":440,"airCombat":9,"defense":13,"bombPower":48},{"seq":294,"minYear":1942,"designYear":1941,"devDays":180,"tier":5,"col":6,"prereq":"jp_wpn_val","reqTech":"jp_wpn_val_22"}),
    g3m_23: deriveAirVariant('g3m_96',"九六式陸上攻撃機二三型","九六陸攻二三","燃料増量・発動機換装の九六式陸攻最終主力型",{"speedKt":165,"rangeNm":800,"airCombat":6,"defense":10,"bombPower":56},{"seq":295,"minYear":1941,"designYear":1940,"devDays":180,"tier":5,"col":7,"prereq":"jp_air_1936","reqTech":"jp_wpn_g3m_23"}),
    betty_24: deriveAirVariant('betty_22',"一式陸上攻撃機二四型","一式陸攻二四","防御を厚くした一式陸攻の後期型。遠くまで飛べる足はそのままに、帰ってくるための工夫が重ねられた。",{"speedKt":180,"rangeNm":800,"airCombat":9,"defense":13,"bombPower":64},{"seq":296,"minYear":1944,"designYear":1943,"devDays":180,"tier":6,"col":0,"prereq":"jp_wpn_betty22","reqTech":"jp_wpn_betty_24"}),
    h6k5: deriveAirVariant('mavis_97',"九七式飛行艇二三型","九七大艇二三","出力向上した九七式飛行艇の後期哨戒型",{"speedKt":125,"rangeNm":1150,"reconPower":20},{"seq":297,"minYear":1941,"designYear":1940,"devDays":180,"tier":5,"col":1,"prereq":"jp_air_kate_mavis","reqTech":"jp_wpn_h6k5"}),
    h8k2_12: deriveAirVariant('emily_2',"二式飛行艇一二型","二式大艇一二","重武装を備えた二式飛行艇の主力哨戒型。長大な航続で洋上を見張り、米軍からはエミリーと呼ばれて一目置かれた。",{"speedKt":160,"rangeNm":1400,"airCombat":12,"defense":21},{"seq":298,"minYear":1943,"designYear":1942,"devDays":180,"tier":6,"col":2,"prereq":"jp_air_emily","reqTech":"jp_wpn_h8k2_12"}),
    f1m1: deriveAirVariant('f1m2_pete',"零式水上観測機一号","零式水観一号","巡洋艦のカタパルトから射出され、砲弾の落ちる先を見届けるために生まれた試作機。やがて改設計された量産型へと、その役目は引き継がれていく。",{"speedKt":130,"rangeNm":320,"airCombat":8,"defense":9},{"seq":299,"minYear":1940,"designYear":1935,"devDays":240,"tier":1,"col":3,"prereq":"jp_sci_base_eng","reqTech":"jp_wpn_f1m1"}),
    n1k3_j: deriveAirVariant('n1k2_shidenkai',"紫電改三","紫電改三","発動機を替えた紫電改の後継で、試作の域を出なかった。戦争が終わり、その真価は測られずに終わった。",{"speedKt":218,"rangeNm":500,"airCombat":36,"defense":20},{"seq":300,"minYear":1945,"designYear":1944,"devDays":180,"tier":7,"col":4,"prereq":"jp_wpn_shidenkai","reqTech":"jp_wpn_n1k3_j"}),
    j2m2_11: deriveAirVariant('j2m_raiden',"雷電一一型","雷電一一","上昇力と速度で爆撃機を迎え撃つ局地戦闘機、雷電。太い胴体と視界の悪さに搭乗員は苦労しながら本土防空に就いた。",{"speedKt":208,"rangeNm":370,"airCombat":31,"defense":16},{"seq":301,"minYear":1943,"designYear":1942,"devDays":180,"tier":6,"col":5,"prereq":"jp_air_1936","reqTech":"jp_wpn_j2m2_11"}),
    j2m5_33: deriveAirVariant('j2m_raiden',"雷電三三型","雷電三三","高高度性能を磨いた雷電の後期型。B-29の来る空へ登るため、少数が本土防空に回された。",{"speedKt":215,"rangeNm":400,"airCombat":34,"defense":18},{"seq":302,"minYear":1945,"designYear":1944,"devDays":180,"tier":7,"col":6,"prereq":"jp_wpn_j2m","reqTech":"jp_wpn_j2m5_33"}),
    ki36: deriveAirVariant('ki51',"九八式直接協同偵察機","九八陸偵","前線部隊のすぐ近くで偵察し、砲兵の弾着を見届ける直接協同偵察機。短い滑走路や不整地からでも飛び立てた。",{"speedKt":150,"rangeNm":420,"airCombat":6,"defense":10,"bombPower":24,"reconPower":9},{"seq":303,"minYear":1938,"designYear":1937,"devDays":300,"tier":3,"col":7,"prereq":"jp_sci_base_eng","reqTech":"jp_wpn_ki36"}),
    ki30: deriveAirVariant('ki51',"九七式軽爆撃機","九七軽爆","固定脚・頑丈な九七式単発軽爆撃機",{"canRecon":false,"reconPriority":null,"reconFallbackOrder":4,"speedKt":155,"rangeNm":450,"airCombat":6,"defense":11,"bombPower":32},{"seq":304,"minYear":1938,"designYear":1936,"devDays":300,"tier":1,"col":0,"prereq":"jp_sci_base_eng","reqTech":"jp_wpn_ki30"}),
    ki32: deriveAirVariant('ki48',"九八式軽爆撃機","九八軽爆","液冷発動機の九八式単発軽爆撃機",{"category":"diveBomber","isLarge":false,"speedKt":160,"rangeNm":500,"airCombat":5,"defense":11,"bombPower":36,"penetration":6,"buildCostScale":0.65,"traits":{"highFireRisk":false,"levelBombShipPenalty":false}},{"seq":305,"minYear":1938,"designYear":1936,"devDays":300,"tier":1,"col":1,"prereq":"jp_sci_base_eng","reqTech":"jp_wpn_ki32"}),
    ki15: deriveAirVariant('ki46_2',"九七式司令部偵察機","九七司偵","戦闘機に追いつかれない速さだけを武器に、深く敵地へ入り込んで帰るための偵察機。流線型の細い胴体は、陸軍が夢見た「速さの偵察」そのものだった。",{"speedKt":185,"rangeNm":700,"reconPower":15},{"seq":306,"minYear":1937,"designYear":1936,"devDays":300,"tier":1,"col":2,"prereq":"jp_sci_base_eng","reqTech":"jp_wpn_ki15"}),
    ki57: deriveAirVariant('ki56',"一〇〇式輸送機二型","一〇〇式輸送二型","客室のような胴体に兵員を乗せ、陸軍の空輸を担う主力として飛び続けた。護衛のない航路は危険でも、輸送機の不足が休む暇を与えなかった。",{"speedKt":165,"rangeNm":950},{"seq":307,"minYear":1942,"designYear":1940,"devDays":180,"tier":5,"col":3,"prereq":"jp_wpn_ki56","reqTech":"jp_wpn_ki57"}),
    ki54: deriveAirVariant('l2d',"一式双発高等練習機","一式双高練","双発機の操縦を覚える搭乗員を乗せ、練習空域を穏やかに巡る。連絡や輸送にも回され、第一線の陰で航空戦力の土台を静かに支えた。",{"isLarge":false,"speedKt":150,"rangeNm":520,"bombPower":0},{"seq":308,"minYear":1941,"designYear":1939,"devDays":300,"tier":3,"col":4,"prereq":"jp_sci_base_eng","reqTech":"jp_wpn_ki54"}),
    e15k: deriveAirVariant('d4y2_saiun2',"紫雲","紫雲","潜水艦から飛び立つ高速水上偵察機。浮舟を切り離して逃げる仕掛けを持ちながら、実戦の機会は少なかった。",{"category":"recon","isStrike":false,"canRecon":true,"isSeaplane":true,"speedKt":172,"rangeNm":650,"reconPower":18,"bombPower":8},{"seq":309,"minYear":1944,"designYear":1941,"devDays":300,"tier":5,"col":5,"prereq":"jp_air_seaplane_1939","reqTech":"jp_wpn_e15k"}),
    c6n2: deriveAirVariant('c6n_saiun',"彩雲夜間戦闘機型","彩雲夜戦型","高速偵察機彩雲の斜銃装備改造夜戦",{"category":"fighter","isCapFighter":true,"canRecon":false,"reconPriority":null,"reconFallbackOrder":8,"reconPower":10,"reconWidthNm":16,"speedKt":240,"rangeNm":720,"airCombat":15,"defense":15,"traits":{"nightReconBonus":1.2}},{"seq":310,"minYear":1945,"designYear":1944,"devDays":180,"tier":7,"col":6,"prereq":"jp_wpn_c6n","reqTech":"jp_wpn_c6n2"}),
    b7a1: deriveAirVariant('b7a_ryusei',"流星一一型","流星一一","爆撃と雷撃を一機で担う艦上攻撃機の初期型。大型空母の甲板を前提に生まれ、出番を待つ時間が長かった。",{"speedKt":210,"rangeNm":600,"airCombat":12,"defense":15,"bombPower":64},{"seq":311,"minYear":1944,"designYear":1942,"devDays":300,"tier":6,"col":7,"prereq":"jp_wpn_b6n","reqTech":"jp_wpn_b7a1"}),
    p1y2: deriveAirVariant('p1y_ginga',"銀河一六型","銀河一六","夜戦型極光から爆撃機へ戻した銀河一六型",{"speedKt":225,"rangeNm":900,"airCombat":11,"defense":15,"bombPower":68},{"seq":312,"minYear":1945,"designYear":1944,"devDays":180,"tier":7,"col":0,"prereq":"jp_wpn_p1y","reqTech":"jp_wpn_p1y2"}),
    ki102_b: deriveAirVariant('ki102',"五式双発戦闘機甲型","五式双戦甲","排気タービン装備の高高度戦闘機型（37mm砲・少数生産）",{"category":"fighter","speedKt":215,"rangeNm":650,"airCombat":24,"defense":17,"bombPower":20},{"seq":313,"minYear":1945,"designYear":1944,"devDays":180,"tier":7,"col":1,"prereq":"jp_wpn_ki102","reqTech":"jp_wpn_ki102_b"}),
    a7m1: deriveAirVariant('a7m_reppu',"烈風試作型","烈風試作","零戦の後継を目指した烈風の試作機。期待は大きかったが、発動機の不調で量産には届かなかった。",{"speedKt":228,"rangeNm":560,"airCombat":36,"defense":18},{"seq":314,"minYear":1944,"designYear":1942,"devDays":300,"tier":6,"col":2,"prereq":"jp_wpn_zero_32","reqTech":"jp_wpn_a7m1"}),
    g5n: deriveAirVariant('g8n_renzan',"深山","深山","旅客機の血筋を持つ四発機として、遠くを爆撃する切り札を夢見た。重さに苦しんだ機体は爆撃機の座を降り、輸送の役目へ回されることになる。",{"speedKt":168,"rangeNm":1200,"airCombat":10,"defense":20,"bombPower":64},{"seq":315,"minYear":1941,"designYear":1939,"devDays":420,"tier":3,"col":3,"prereq":"jp_sci_base_eng","reqTech":"jp_wpn_g5n"}),
    ki74: deriveAirVariant('ki46_3',"キ74長距離偵察爆撃機","キ74","高く遠くまで飛んで敵地を覗く長距離偵察機。戦争末期に生まれ、その足を活かす場はほとんどなかった。",{"category":"levelBomber","isStrike":true,"canRecon":true,"isLarge":true,"speedKt":230,"rangeNm":1100,"airCombat":8,"defense":14,"bombPower":44,"penetration":9,"antiShipHit":0.2,"reconPower":18},{"seq":316,"minYear":1944,"designYear":1942,"devDays":420,"tier":6,"col":4,"prereq":"jp_wpn_ki46_2","reqTech":"jp_wpn_ki74"}),
    f3f: deriveAirVariant('f4b_4',"F3F艦上戦闘機","F3F","複葉の翼に引き込み脚という、古さと新しさが同居するグラマンの艦上戦闘機。空母の甲板を飾った最後の複葉戦闘機として、単葉の時代への橋渡しをした。",{"speedKt":165,"rangeNm":320,"airCombat":18,"defense":10},{"seq":317,"minYear":1936,"designYear":1935,"devDays":240,"tier":1,"col":5,"prereq":"us_sci_base_eng","reqTech":"us_wpn_f3f"}),
    f2a1: deriveAirVariant('f2a_buffalo',"F2A-1バッファロー","F2A-1","米海軍が複葉艦戦に別れを告げ、初めて甲板に迎えた単葉戦闘機。ずんぐりした胴体に期待を詰め込んだが、空の進歩は容赦なく速かった。",{"speedKt":175,"rangeNm":380,"airCombat":20,"defense":12},{"seq":318,"minYear":1939,"designYear":1937,"devDays":240,"tier":3,"col":6,"prereq":"us_air_monoplane_37","reqTech":"us_wpn_f2a1"}),
    f4f_3a: deriveAirVariant('f4f_3',"F4F-3Aワイルドキャット","F4F-3A","見た目は通常型とほぼ同じでも、心臓部の違いが高空での力の差に表れた。配備先によって評価が分かれ、遠く北アフリカの陸上基地でも飛んだ。",{"speedKt":174,"rangeNm":460,"airCombat":26,"defense":17},{"seq":319,"minYear":1941,"designYear":1940,"devDays":150,"tier":5,"col":7,"prereq":"us_wpn_f4f3","reqTech":"us_wpn_f4f_3a"}),
    f6f_3n: deriveAirVariant('f6f_3',"F6F-3Nヘルキャット夜戦型","F6F-3N","空母夜戦隊向け電探装備ヘルキャット初期型",{"speedKt":215,"rangeNm":500,"airCombat":35,"defense":20,"traits":{"nightReconBonus":1.25}},{"seq":320,"minYear":1944,"designYear":1943,"devDays":180,"tier":6,"col":0,"prereq":"us_wpn_f6f3","reqTech":"us_wpn_f6f_3n"}),
    f6f_5n: deriveAirVariant('f6f_hellcat',"F6F-5Nヘルキャット夜戦型","F6F-5N","電探を翼に付けたヘルキャットの夜戦型。艦隊の夜空に目を持たせ、闇討ちを防いだ。",{"speedKt":222,"rangeNm":520,"airCombat":38,"defense":22,"traits":{"nightReconBonus":1.25}},{"seq":321,"minYear":1945,"designYear":1944,"devDays":180,"tier":7,"col":1,"prereq":"us_wpn_f6f5","reqTech":"us_wpn_f6f_5n"}),
    f4u_2: deriveAirVariant('f4u_1',"F4U-2コルセア夜戦型","F4U-2","右翼電探ポッド装備の少数改修コルセア夜戦型",{"speedKt":220,"rangeNm":540,"airCombat":36,"defense":20,"traits":{"nightReconBonus":1.25}},{"seq":322,"minYear":1944,"designYear":1943,"devDays":180,"tier":6,"col":2,"prereq":"us_wpn_f4u1","reqTech":"us_wpn_f4u_2"}),
    fg1d: deriveAirVariant('f4u_corsair',"FG-1Dコルセア","FG-1D","グッドイヤーが造ったコルセアで、中身は本家と変わらない。量産の担い手として前線へ機を送り続けた。",{},{"seq":323,"minYear":1944,"designYear":1943,"devDays":120,"tier":6,"col":3,"prereq":"us_wpn_f4u1d","reqTech":"us_wpn_fg1d"}),
    f4u_5: deriveAirVariant('f4u_4',"F4U-5コルセア","F4U-5","戦後に磨かれたコルセアの発展型。速さと武装を増し、後の戦争でも近接支援に飛んだ。",{"speedKt":255,"rangeNm":600,"airCombat":40,"defense":22,"bombPower":38},{"seq":324,"minYear":1946,"designYear":1945,"devDays":240,"tier":7,"col":4,"prereq":"us_wpn_f4u4","reqTech":"us_wpn_f4u_5"}),
    sb2c_1: deriveAirVariant('sb2c_helldiver',"SB2C-1ヘルダイバー","SB2C-1","操縦性や信頼性の問題に悩まされたヘルダイバー初期量産型。改良型が本格運用されるまで、産みの苦しみを背負った。",{"speedKt":185,"rangeNm":500,"airCombat":10,"defense":16,"bombPower":68},{"seq":325,"minYear":1943,"designYear":1941,"devDays":300,"tier":5,"col":5,"prereq":"us_wpn_sbd3","reqTech":"us_wpn_sb2c_1"}),
    sb2c_3: deriveAirVariant('sb2c_helldiver',"SB2C-3ヘルダイバー","SB2C-3","発動機と武装を強くしたヘルダイバー。扱いの難しさと付き合いながら、空母攻撃隊の主力になった。",{"speedKt":200,"rangeNm":560,"airCombat":13,"defense":19,"bombPower":76},{"seq":326,"minYear":1944,"designYear":1943,"devDays":180,"tier":6,"col":6,"prereq":"us_wpn_sb2c","reqTech":"us_wpn_sb2c_3"}),
    sb2c_5: deriveAirVariant('sb2c_helldiver',"SB2C-5ヘルダイバー","SB2C-5","後期量産型のヘルダイバーで、燃料も増えた。戦争の終わりまで艦隊の急降下爆撃を担った。",{"speedKt":205,"rangeNm":580,"airCombat":13,"defense":20,"bombPower":78},{"seq":327,"minYear":1945,"designYear":1944,"devDays":150,"tier":7,"col":7,"prereq":"us_wpn_sb2c_3","reqTech":"us_wpn_sb2c_5"}),
    sbd_1: deriveAirVariant('sbd_3',"SBD-1ドーントレス","SBD-1","海兵隊の飛行場で、急降下爆撃の手ほどきを受ける若い搭乗員を乗せた。防弾の備えはまだ乏しく、後に名を上げる後継型への助走期間を過ごす。",{"speedKt":155,"rangeNm":460,"airCombat":9,"defense":15,"bombPower":56},{"seq":328,"minYear":1940,"designYear":1939,"devDays":240,"tier":3,"col":0,"prereq":"us_air_monoplane_37","reqTech":"us_wpn_sbd_1"}),
    sbd_2: deriveAirVariant('sbd_3',"SBD-2ドーントレス","SBD-2","燃料を増やして空母へ乗り込み、後に珊瑚海やミッドウェーで艦隊の打撃を担った。急降下で艦船へ迫る一撃が、後継型への信頼を築いていく。",{"speedKt":158,"rangeNm":470,"airCombat":9,"defense":15,"bombPower":58},{"seq":329,"minYear":1941,"designYear":1940,"devDays":180,"tier":5,"col":1,"prereq":"us_wpn_sbd_1","reqTech":"us_wpn_sbd_2"}),
    sbd_4: deriveAirVariant('sbd_3',"SBD-4ドーントレス","SBD-4","新しい型が次々と現れる中でも、空母や陸上基地から急降下爆撃へ向かい続けた。速さより確実な命中と頑丈さが、搭乗員の信頼を集める理由である。",{"speedKt":162,"rangeNm":475,"airCombat":10,"defense":16,"bombPower":62},{"seq":330,"minYear":1942,"designYear":1942,"devDays":150,"tier":6,"col":2,"prereq":"us_wpn_sbd3","reqTech":"us_wpn_sbd_4"}),
    sbd_6: deriveAirVariant('sbd_5',"SBD-6ドーントレス","SBD-6","ドーントレスの最後の型で、燃料を増やして足を伸ばした。後継機と並んで終戦まで飛び続けた。",{"speedKt":170,"rangeNm":480,"airCombat":12,"defense":18,"bombPower":66},{"seq":331,"minYear":1944,"designYear":1944,"devDays":150,"tier":7,"col":3,"prereq":"us_wpn_sbd5","reqTech":"us_wpn_sbd_6"}),
    tbf_1c: deriveAirVariant('tbf_1',"TBF-1Cアベンジャー","TBF-1C","機首機銃を廃し、両翼に機銃を移したアベンジャー改良型。前方火力が増し、雷撃と爆撃、対潜哨戒を空母部隊で担った。",{"speedKt":160,"rangeNm":530,"airCombat":8,"bombPower":56},{"seq":332,"minYear":1943,"designYear":1942,"devDays":150,"tier":6,"col":4,"prereq":"us_wpn_tbf","reqTech":"us_wpn_tbf_1c"}),
    tbm_1: deriveAirVariant('tbf_1',"TBM-1アベンジャー","TBM-1","グラマンがヘルキャットに集中できるよう、生産を分担して造られたアベンジャー。米国の工業力の分業を物語る一型。",{"speedKt":162,"rangeNm":535,"airCombat":8,"defense":17,"bombPower":58},{"seq":333,"minYear":1943,"designYear":1942,"devDays":150,"tier":6,"col":5,"prereq":"us_wpn_tbf","reqTech":"us_wpn_tbm_1"}),
    pby_5a: deriveAirVariant('pby_5',"PBY-5Aカタリナ水陸両用型","PBY-5A","脚を下ろして滑走路へ、脚を畳んで海面へと降りられる万能ぶりが身上だ。夜の海を低く飛ぶ黒塗りの機体は、敵の補給路を静かに脅かした。",{"speedKt":112,"rangeNm":1000,"airCombat":4,"defense":14,"bombPower":24},{"seq":334,"minYear":1942,"designYear":1941,"devDays":180,"tier":5,"col":6,"prereq":"us_wpn_pby","reqTech":"us_wpn_pby_5a"}),
    pbm_5: deriveAirVariant('pbm_3',"PBM-5マリナー","PBM-5","戦後も哨戒を担ったマリナー後期型",{"speedKt":155,"rangeNm":1300,"airCombat":10,"defense":19,"bombPower":34},{"seq":335,"minYear":1944,"designYear":1943,"devDays":180,"tier":6,"col":7,"prereq":"us_wpn_pbm","reqTech":"us_wpn_pbm_5"}),
    pbj_1: deriveAirVariant('b25_j',"PBJ-1ミッチェル海軍型","PBJ-1","陸軍のミッチェルを海兵隊が引き取った海軍型。低空からの艦船攻撃や地上支援、電探哨戒と、陸軍機らしくない海の仕事をした。",{},{"seq":336,"minYear":1943,"designYear":1943,"devDays":150,"tier":6,"col":0,"prereq":"us_wpn_b25","reqTech":"us_wpn_pbj_1"}),
    pv1: deriveAirVariant('a20',"PV-1ヴェンチュラ哨戒爆撃機","PV-1","旅客機の面影を残す双発機が、海岸線を離れて船団の上空を巡る。潜水艦を探し、見つければ攻撃へ移る地道な哨戒が、補給路を守り続けた。",{"speedKt":215,"rangeNm":700,"airCombat":11,"defense":17,"bombPower":46,"reconPower":10,"canRecon":true},{"seq":337,"minYear":1942,"designYear":1941,"devDays":300,"tier":5,"col":1,"prereq":"us_wpn_a20","reqTech":"us_wpn_pv1"}),
    pv2: deriveAirVariant('a20',"PV-2ハープーン哨戒爆撃機","PV-2","ハープーン哨戒爆撃機の後期型。広い海を見張りながら、船や潜水艦への攻撃もこなした。",{"speedKt":198,"rangeNm":750,"airCombat":12,"defense":18,"bombPower":50,"reconPower":11,"canRecon":true},{"seq":338,"minYear":1945,"designYear":1944,"devDays":240,"tier":7,"col":2,"prereq":"us_wpn_pv1","reqTech":"us_wpn_pv2"}),
    p39: deriveAirVariant('p400',"P-39エアラコブラ","P-39","37mm機関砲装備の陸上戦闘機",{"speedKt":190,"rangeNm":380,"airCombat":22,"defense":17,"bombPower":20},{"seq":339,"minYear":1941,"designYear":1939,"devDays":300,"tier":3,"col":3,"prereq":"us_sci_base_eng","reqTech":"us_wpn_p39"}),
    p63: deriveAirVariant('p400',"P-63キングコブラ","P-63","エアラコブラの発展型で、主翼を変えて性能を磨いた。米軍では練習機となり、供与先で戦った。",{"speedKt":220,"rangeNm":450,"airCombat":30,"defense":19,"bombPower":28},{"seq":340,"minYear":1944,"designYear":1942,"devDays":300,"tier":6,"col":4,"prereq":"us_wpn_p39","reqTech":"us_wpn_p63"}),
    p40_b: mkAir('P-40Bウォーホーク', 'P-40B', 'US', 'fighter', 3, 195, 430, 26, 17, 4, 14, 'bomb', 22, 4, 0.22, '米陸軍航空隊の初期量産型ウォーホーク。真珠湾のウィーラー飛行場にも配備されていた', { rugged: true, dogfightBonus: 1.08 }, { reconFallbackOrder: 8, strafePower: 13, build: mkAirBuild(1941, 12, 22, [130, 145, 185], [43, 48, 62], 'us_wpn_p40_b', [548, 1940, 240, 5, 5, 'us_wpn_p36', { desc: 'P-40Bの量産体制を確立' }]) }),
    p40_c: deriveAirVariant('p40_e',"P-40Cウォーホーク","P-40C","防漏タンク・増槽装備のウォーホーク初期量産型",{"speedKt":185,"rangeNm":420,"airCombat":25,"defense":16,"bombPower":18},{"seq":341,"minYear":1941,"designYear":1940,"devDays":240,"tier":5,"col":5,"prereq":"us_sci_base_eng","reqTech":"us_wpn_p40_c"}),
    p40_k: deriveAirVariant('p40_e',"P-40Kウォーホーク","P-40K","中国・ビルマ戦線の発動機強化ウォーホーク",{"speedKt":195,"rangeNm":460,"airCombat":28,"defense":18,"bombPower":26},{"seq":342,"minYear":1942,"designYear":1942,"devDays":180,"tier":6,"col":6,"prereq":"us_wpn_p40e","reqTech":"us_wpn_p40_k"}),
    p38_h: deriveAirVariant('p38_j',"P-38Hライトニング","P-38H","1943年登場の出力・装備強化ライトニング",{"speedKt":228,"rangeNm":850,"airCombat":32,"defense":18,"bombPower":32},{"seq":343,"minYear":1943,"designYear":1942,"devDays":300,"tier":6,"col":7,"prereq":"us_sci_base_eng","reqTech":"us_wpn_p38_h"}),
    p38_l: deriveAirVariant('p38_j',"P-38Lライトニング","P-38L","ライトニングの後期量産型で、爆装も増えた。双胴の姿のまま、終戦まで各地の空で働いた。",{"speedKt":242,"rangeNm":950,"airCombat":36,"defense":20,"bombPower":40},{"seq":344,"minYear":1944,"designYear":1944,"devDays":180,"tier":7,"col":0,"prereq":"us_wpn_p38","reqTech":"us_wpn_p38_l"}),
    p47_c: deriveAirVariant('p47_d',"P-47Cサンダーボルト","P-47C","ターボ過給器で高高度を狙うサンダーボルト初期型",{"speedKt":228,"rangeNm":600,"airCombat":33,"defense":21,"bombPower":34},{"seq":345,"minYear":1943,"designYear":1942,"devDays":240,"tier":6,"col":1,"prereq":"us_wpn_p47","reqTech":"us_wpn_p47_c"}),
    p47_n: deriveAirVariant('p47_d',"P-47Nサンダーボルト","P-47N","燃料を増やして太平洋の長距離護衛に回ったサンダーボルト。島伝いの長い道のりを爆撃機と飛んだ。",{"speedKt":245,"rangeNm":800,"airCombat":37,"defense":23,"bombPower":42},{"seq":346,"minYear":1945,"designYear":1944,"devDays":240,"tier":7,"col":2,"prereq":"us_wpn_p47","reqTech":"us_wpn_p47_n"}),
    p51_a: deriveAirVariant('p51_b',"P-51Aマスタング","P-51A","アリソン発動機の初期型マスタングは低空では速く、高空では力不足だった。中国やビルマ方面で護衛と地上攻撃に使われた。",{"speedKt":225,"rangeNm":700,"airCombat":30,"defense":18,"bombPower":28},{"seq":347,"minYear":1943,"designYear":1942,"devDays":300,"tier":6,"col":3,"prereq":"us_sci_base_eng","reqTech":"us_wpn_p51_a"}),
    p51_c: deriveAirVariant('p51_b',"P-51Cマスタング","P-51C","ダラス工場で造られたマスタング。英国製発動機の力で、欧州の空に護衛の傘を広げた。",{"speedKt":242,"rangeNm":860,"airCombat":37,"bombPower":28},{"seq":348,"minYear":1944,"designYear":1943,"devDays":150,"tier":6,"col":4,"prereq":"us_wpn_p51b","reqTech":"us_wpn_p51_c"}),
    p51_h: deriveAirVariant('p51_mustang',"P-51Hマスタング","P-51H","軽くして速さを追ったマスタングの後期型。戦争には間に合わず、戦後の防空を担った。",{"speedKt":265,"rangeNm":900,"airCombat":43,"defense":20,"bombPower":24},{"seq":349,"minYear":1945,"designYear":1944,"devDays":240,"tier":7,"col":5,"prereq":"us_wpn_p51d","reqTech":"us_wpn_p51_h"}),
    p59: deriveAirVariant('p80_shootingstar',"P-59エアラコメット","P-59","米国初のジェット戦闘機で、実戦には出なかった。後のジェット時代へつながる実験台だった。",{"speedKt":240,"rangeNm":450,"airCombat":32,"defense":18,"bombPower":20},{"seq":350,"minYear":1944,"designYear":1942,"devDays":420,"tier":6,"col":6,"prereq":"us_sci_base_eng","reqTech":"us_wpn_p59"}),
    a24: deriveAirVariant('sbd_3',"A-24バンシー","A-24","艦上機だった急降下爆撃機を陸軍向けに仕立て直し、陸の飛行場から飛び立った。敵の制空下では損害が重なり、やがて訓練や支援の役目へ回される。",{"speedKt":160,"rangeNm":460,"airCombat":9,"defense":15,"bombPower":56},{"seq":351,"minYear":1941,"designYear":1940,"devDays":180,"tier":5,"col":7,"prereq":"us_wpn_sbd3","reqTech":"us_wpn_a24"}),
    a26: deriveAirVariant('a20',"A-26インベーダー","A-26","速い双発攻撃機として生まれ、爆撃も近接支援もこなした。戦後も長く使われ続けた一機。",{"speedKt":218,"rangeNm":800,"airCombat":14,"defense":19,"bombPower":58},{"seq":352,"minYear":1944,"designYear":1942,"devDays":360,"tier":6,"col":0,"prereq":"us_wpn_a20","reqTech":"us_wpn_a26"}),
    b17_f: deriveAirVariant('b17_e',"B-17Fフライングフォートレス","B-17F","四発の爆音を響かせ、編隊を組んで昼のヨーロッパ上空へ進む。機首方向の防御に弱さを残しながらも、重爆撃の主力として出撃を重ねた。",{"speedKt":185,"rangeNm":1000,"airCombat":15,"defense":25,"bombPower":56},{"seq":353,"minYear":1942,"designYear":1942,"devDays":180,"tier":6,"col":1,"prereq":"us_wpn_b17e","reqTech":"us_wpn_b17_f"}),
    b24_h: deriveAirVariant('b24_j',"B-24Hリベレーター","B-24H","機首に動力銃座を備え、正面からの迎撃への弱さを補ったリベレーター。量産ラインから大量に送り出され欧州で爆撃した。",{"speedKt":192,"rangeNm":1280,"airCombat":15,"defense":22,"bombPower":70},{"seq":354,"minYear":1943,"designYear":1943,"devDays":150,"tier":6,"col":2,"prereq":"us_wpn_b24","reqTech":"us_wpn_b24_h"}),
    b24_m: deriveAirVariant('b24_j',"B-24Mリベレーター","B-24M","軽くしたリベレーターの後期型。大量生産の波に乗り、世界中の戦線へ送り込まれた。",{"speedKt":195,"rangeNm":1300,"airCombat":15,"defense":22,"bombPower":72},{"seq":355,"minYear":1944,"designYear":1944,"devDays":150,"tier":7,"col":3,"prereq":"us_wpn_b24_h","reqTech":"us_wpn_b24_m"}),
    b25_c: deriveAirVariant('b25_j',"B-25Cミッチェル","B-25C","双発の中型爆撃機として、北アフリカから太平洋まで幅広い戦線へ送られた。素直な操縦性と整備のしやすさが、過酷な前線で何より喜ばれる。",{"speedKt":200,"rangeNm":720,"airCombat":10,"defense":16,"bombPower":48},{"seq":356,"minYear":1942,"designYear":1941,"devDays":300,"tier":5,"col":4,"prereq":"us_sci_base_eng","reqTech":"us_wpn_b25_c"}),
    b25_h: deriveAirVariant('b25_j',"B-25Hミッチェル","B-25H","75mm砲・機銃増強の対地攻撃型",{"speedKt":200,"rangeNm":740,"airCombat":14,"defense":17,"bombPower":54,"strafePower":22},{"seq":357,"minYear":1943,"designYear":1943,"devDays":180,"tier":6,"col":5,"prereq":"us_wpn_b25_c","reqTech":"us_wpn_b25_h"}),
    b26_f: deriveAirVariant('b26_b',"B-26Fマローダー","B-26F","主翼の取り付けを変えたマローダーの後期型。低空からの爆撃で、欧州の前線を支え続けた。",{"speedKt":202,"rangeNm":760,"airCombat":12,"defense":18,"bombPower":58},{"seq":358,"minYear":1944,"designYear":1943,"devDays":180,"tier":6,"col":6,"prereq":"us_wpn_b26","reqTech":"us_wpn_b26_f"}),
    b29_a: deriveAirVariant('b29_superfortress',"B-29Aスーパーフォートレス","B-29A","レントン工場で造られたB-29。日本本土への長距離爆撃を担う機体が、次々と前線へ送られた。",{"speedKt":238,"rangeNm":1700,"bombPower":84},{"seq":359,"minYear":1944,"designYear":1944,"devDays":180,"tier":7,"col":7,"prereq":"us_wpn_b29","reqTech":"us_wpn_b29_a"}),
    b29_b: deriveAirVariant('b29_superfortress',"B-29Bスーパーフォートレス","B-29B","軽くして爆装を増やしたB-29の後期型。戦争の最後の局面で、長距離爆撃の主力を務めた。",{"speedKt":245,"rangeNm":1750,"airCombat":18,"defense":28,"bombPower":88},{"seq":360,"minYear":1945,"designYear":1944,"devDays":180,"tier":7,"col":0,"prereq":"us_wpn_b29_a","reqTech":"us_wpn_b29_b"}),
    b32: deriveAirVariant('b29_superfortress',"B-32ドミネーター","B-32","B-29保険型四発重爆・少数生産",{"speedKt":230,"rangeNm":1500,"airCombat":18,"defense":28,"bombPower":80},{"seq":361,"minYear":1945,"designYear":1942,"devDays":540,"tier":6,"col":1,"prereq":"us_wpn_b17e","reqTech":"us_wpn_b32"}),
    c46: deriveAirVariant('c47',"C-46コマンドー輸送機","C-46","C-47より多く運べて高く飛べる大型輸送機コマンドー。ヒマラヤを越える空輸路で、過酷な山岳飛行を支え続けた。",{"speedKt":175,"rangeNm":950,"defense":15},{"seq":362,"minYear":1943,"designYear":1941,"devDays":300,"tier":5,"col":2,"prereq":"us_wpn_c47","reqTech":"us_wpn_c46"}),
    c54: deriveAirVariant('c47',"C-54スカイマスター輸送機","C-54","大西洋と太平洋を結ぶ長距離輸送の要となった四発輸送機。四発の信頼性が、空輸が戦略を左右する時代を切り開いた。",{"speedKt":185,"rangeNm":1800,"defense":16},{"seq":363,"minYear":1943,"designYear":1942,"devDays":360,"tier":6,"col":3,"prereq":"us_wpn_c47","reqTech":"us_wpn_c54"}),
    soc: deriveAirVariant('os2u_3',"SOCシーガル水上偵察機","SOC","戦艦や巡洋艦のカタパルトから射出され、砲弾の落ちる先を見届ける艦載偵察機。ゆったりした複葉の翼が、観測の仕事に落ち着きを与えていた。",{"speedKt":105,"rangeNm":350,"airCombat":3,"defense":9,"reconPower":13},{"seq":364,"minYear":1935,"designYear":1934,"devDays":150,"tier":0,"col":4,"prereq":null,"reqTech":"us_wpn_soc"}),
    so3c: deriveAirVariant('os2u_3',"SO3Cシーミュウ水上偵察機","SO3C","巡洋艦や戦艦に載せる水上偵察機として造られたが、安定性と発動機の不調で評判は芳しくなかった。第一線からは早く退いた。",{"speedKt":120,"rangeNm":380,"airCombat":4,"defense":10,"reconPower":14},{"seq":365,"minYear":1943,"designYear":1941,"devDays":300,"tier":5,"col":5,"prereq":"us_air_monoplane_37","reqTech":"us_wpn_so3c"}),
    sc_seahawk: deriveAirVariant('os2u_3',"SCシーホーク水上偵察機","SC","巡洋艦のカタパルトから飛ぶ水上偵察機の後継。艦隊の目として、着水と回収を繰り返した。",{"speedKt":172,"rangeNm":420,"airCombat":6,"defense":11,"reconPower":15},{"seq":366,"minYear":1944,"designYear":1943,"devDays":300,"tier":6,"col":6,"prereq":"us_air_monoplane_37","reqTech":"us_wpn_sc_seahawk"}),
    j2f_duck: deriveAirVariant('os2u_3',"J2Fダック水陸両用機","J2F","水面にも陸の飛行場にも降りられる、愛嬌のある複葉の水陸両用機。連絡や救助の知らせを受ければ、ためらわず水辺へ向かう便利屋だった。",{"speedKt":110,"rangeNm":400,"airCombat":3,"defense":10,"reconPower":13},{"seq":367,"minYear":1935,"designYear":1934,"devDays":150,"tier":0,"col":7,"prereq":null,"reqTech":"us_wpn_j2f_duck"}),
    p26: deriveAirVariant('f4b_4',"P-26ピーシューター","P-26","複葉機の影を残しながら、金属の翼で新しい時代へ踏み出したアメリカの戦闘機。開放式の操縦席に風を受け、若い飛行士たちが空の変化を感じ取った。",{"artEraSwitchYear":1941,"speedKt":150,"rangeNm":300,"airCombat":16,"defense":10},{"seq":368,"minYear":1935,"designYear":1934,"devDays":150,"tier":0,"col":0,"prereq":null,"reqTech":"us_wpn_p26"}),
    p35: deriveAirVariant('p40_e',"P-35セバスキー","P-35","複葉機に慣れた飛行場へ、つるりとした単葉機が降りてきた頃の主役。脚を収めて風を切り、米陸軍航空隊に新しい時代の手触りを教えた。",{"speedKt":175,"rangeNm":400,"airCombat":20,"defense":13,"bombPower":12},{"seq":369,"minYear":1937,"designYear":1935,"devDays":300,"tier":1,"col":1,"prereq":"us_sci_base_eng","reqTech":"us_wpn_p35"}),
    p36: deriveAirVariant('p40_e',"P-36ホーク","P-36","複葉機の時代を抜け出したアメリカ陸軍が、まず手にした近代戦闘機の一つ。丸い空冷エンジンの鼻先に、やがて世界各地へ散っていくホーク一族の面影がある。",{"speedKt":185,"rangeNm":420,"airCombat":20,"defense":14,"bombPower":16,"penetration":3,"antiShipHit":0.2},{"seq":370,"minYear":1938,"designYear":1936,"devDays":300,"tier":1,"col":2,"prereq":"us_sci_base_eng","reqTech":"us_wpn_p36"}),
    b18: deriveAirVariant('b17_e',"B-18ボーロ双発爆撃機","B-18","DC-2基盤の開戦前主力双発爆撃機",{"speedKt":145,"rangeNm":800,"airCombat":6,"defense":14,"bombPower":44,"traits":{"heavyGunner":false}},{"seq":371,"minYear":1937,"designYear":1935,"devDays":360,"tier":1,"col":3,"prereq":"us_sci_base_eng","reqTech":"us_wpn_b18"}),
    a17: deriveAirVariant('a20',"A-17ノーマッド攻撃機","A-17","固定脚をぶら下げた単発攻撃機で、低空から敵陣へ突っ込む役回りを担った。すでに古めかしい姿ながら、米陸軍航空隊の攻撃任務を担う主力だった。",{"category":"diveBomber","isLarge":false,"speedKt":155,"rangeNm":450,"airCombat":6,"defense":12,"bombPower":30,"penetration":7,"antiShipHit":0.28,"traits":{"heavyGunner":false}},{"seq":372,"minYear":1936,"designYear":1935,"devDays":300,"tier":1,"col":4,"prereq":"us_sci_base_eng","reqTech":"us_wpn_a17"}),
    a4n_95: deriveAirVariant('a2n_90',"九五式艦上戦闘機","九五艦戦","日本海軍最後の複葉艦戦・九〇式の後継機／7.7mm機銃2挺・単葉機には速度で劣る",{"speedKt":150,"rangeNm":380,"airCombat":16,"defense":10,"bombPower":8},{"seq":494,"minYear":1936,"designYear":1934,"devDays":150,"tier":0,"col":6,"prereq":null,"reqTech":"jp_wpn_a4n_95"}),
    b4y_96: deriveAirVariant('b2m_89',"九六式艦上攻撃機","九六艦攻","魚雷を抱えて空母を飛び立つ、複葉艦上攻撃機の集大成。単葉化の波が迫る中で、長年磨かれた艦上攻撃の作法を体現していた。",{"speedKt":125,"rangeNm":520,"defense":10,"bombPower":42,"canTorpedo":true},{"seq":495,"minYear":1936,"designYear":1934,"devDays":240,"tier":0,"col":7,"prereq":"jp_sci_base_eng","reqTech":"jp_wpn_b4y_96"}),
    b5m_97: deriveAirVariant('kate_12',"九七式二号艦上攻撃機","九七艦攻二号","同じ任務に二つの答えが並んだ、過渡期ならではの艦上攻撃機。固定脚の素朴な姿に、単葉化へ踏み出した海軍の迷いと意気込みが同居する。",{"speedKt":140,"rangeNm":460,"defense":11,"bombPower":50},{"seq":496,"minYear":1937,"designYear":1935,"devDays":240,"tier":0,"col":0,"prereq":"jp_wpn_kate_11","reqTech":"jp_wpn_b5m_97"}),
    zero_22a: deriveAirVariant('zero_22',"零式艦上戦闘機二二甲型","零戦二二甲","主翼を長くして航続を取り戻した二二型の甲型。機関砲を長銃身化し、ラバウル方面など長距離の作戦で使われた。",{"speedKt":186,"rangeNm":560,"airCombat":29,"defense":15},{"seq":497,"minYear":1943,"designYear":1942,"devDays":150,"tier":3,"col":1,"prereq":"jp_wpn_zero_22","reqTech":"jp_wpn_zero_22a"}),
    zero_52b: deriveAirVariant('zero_52c',"零式艦上戦闘機五二乙型","零戦五二乙","13.2mm機銃・防弾ガラス装備型",{"speedKt":197,"rangeNm":500,"airCombat":32,"defense":17},{"seq":498,"minYear":1944,"designYear":1943,"devDays":150,"tier":4,"col":2,"prereq":"jp_wpn_zero_52a","reqTech":"jp_wpn_zero_52b"}),
    betty_34: deriveAirVariant('betty_11',"一式陸上攻撃機三四型","一式陸攻三四","防弾と防御火器をさらに厚くした一式陸攻。重くなった機体で、それでも遠い海へ出撃を続けた。",{"speedKt":185,"rangeNm":820,"airCombat":9,"defense":17,"bombPower":58,"levelBombPower":54,"levelBombHit":0.24,"traits":{"highFireRisk":false}},{"seq":499,"minYear":1944,"designYear":1943,"devDays":180,"tier":4,"col":3,"prereq":"jp_wpn_betty22","reqTech":"jp_wpn_betty_34"}),
    j1n_gekko: deriveAirVariant('ki45',"月光一一型甲","月光","斜め上方へ撃つ機関砲で夜の爆撃機を狙った月光。長距離護衛機として生まれながら、夜間戦闘機として名を上げた。",{"speedKt":190,"rangeNm":700,"airCombat":27,"defense":16,"bombPower":20,"traits":{"nightReconBonus":1.25}},{"seq":500,"minYear":1943,"designYear":1938,"devDays":300,"tier":1,"col":4,"prereq":"jp_air_1936","reqTech":"jp_wpn_j1n_gekko"}),
    ki44_2c: deriveAirVariant('ki44_2',"二式単座戦闘機 鍾馗二型丙","鍾馗二型丙","対爆撃機火力を強めた鍾馗二型丙。操縦の難しさから一般部隊には敬遠されがちでも、迎撃の場では頼りにされた。",{"speedKt":202,"airCombat":32,"defense":16,"bombPower":22},{"seq":501,"minYear":1943,"designYear":1942,"devDays":180,"tier":3,"col":5,"prereq":"jp_wpn_ki44","reqTech":"jp_wpn_ki44_2c"}),
    ki61_1d: deriveAirVariant('ki61_1',"三式戦闘機 飛燕一型丁","飛燕一型丁","機関砲を積んだ飛燕の量産型。ニューギニアから本土防空まで、液冷戦闘機の意地を見せ続けた。",{"speedKt":205,"airCombat":31,"defense":17,"bombPower":24},{"seq":502,"minYear":1944,"designYear":1943,"devDays":180,"tier":4,"col":6,"prereq":"jp_wpn_ki61","reqTech":"jp_wpn_ki61_1d"}),
    c5m_98: deriveAirVariant('ki46_2',"九八式陸上偵察機","九八陸偵","陸軍の司令部偵察機を海軍が採用した九八式陸上偵察機。高速を生かして写真偵察や索敵、零戦の航法先導までこなした。",{"category":"recon","isStrike":false,"canRecon":true,"speedKt":185,"rangeNm":650,"reconPower":17,"bombPower":0},{"seq":503,"minYear":1938,"designYear":1936,"devDays":240,"tier":0,"col":7,"prereq":"jp_wpn_ki15","reqTech":"jp_wpn_c5m_98"}),
    ki76: deriveAirVariant('ki51',"三式指揮連絡機","Ki-76","短い滑走でふわりと浮き上がり、前線の上空から砲撃の着弾を見守る。ゆっくり安定して飛べる性質が、連絡と観測の役目にはちょうどよかった。",{"category":"recon","isStrike":false,"canRecon":true,"speedKt":145,"rangeNm":300,"airCombat":4,"defense":9,"reconPower":12,"bombPower":8,"penetration":3,"antiShipHit":0.18},{"seq":504,"minYear":1942,"designYear":1941,"devDays":240,"tier":3,"col":0,"prereq":"jp_wpn_ki51","reqTech":"jp_wpn_ki76"}),
    ki34: deriveAirVariant('l2d',"九七式輸送機","Ki-34","後方輸送・降下訓練中心の九七式輸送機",{"category":"levelBomber","isStrike":false,"isLarge":false,"speedKt":150,"rangeNm":500,"airCombat":3,"defense":10,"bombPower":0},{"seq":505,"minYear":1937,"designYear":1935,"devDays":240,"tier":0,"col":1,"prereq":"jp_sci_base_eng","reqTech":"jp_wpn_ki34"}),
    ki59: deriveAirVariant('ki56',"一式輸送機","Ki-59","連絡・人員輸送向け小型一式輸送機",{"category":"levelBomber","isStrike":false,"isLarge":false,"speedKt":145,"rangeNm":520,"airCombat":3,"defense":10,"bombPower":0},{"seq":506,"minYear":1941,"designYear":1938,"devDays":240,"tier":1,"col":2,"prereq":"jp_sci_base_eng","reqTech":"jp_wpn_ki59"}),
    h8k2l: deriveAirVariant('emily_2',"二式飛行艇輸送型「晴空」","晴空","武装を減らして搭載量を増やした二式飛行艇の輸送型、晴空。大型の船体を生かして要員や貨物を運んだ。",{"category":"levelBomber","isStrike":false,"canRecon":false,"reconPriority":null,"reconFallbackOrder":9,"reconPower":8,"reconWidthNm":20,"penetration":1,"antiShipHit":0.05,"isLarge":true,"speedKt":165,"rangeNm":1100,"airCombat":8,"defense":18,"bombPower":0},{"seq":507,"minYear":1943,"designYear":1942,"devDays":240,"tier":3,"col":3,"prereq":"jp_wpn_h8k2_12","reqTech":"jp_wpn_h8k2l"}),
    e16a_zuiun: deriveAirVariant('jake_0',"瑞雲","瑞雲","水上機でありながら爆撃もこなす瑞雲。カタパルトから飛び立ち、艦隊の目と拳を兼ねようとした。",{"isStrike":true,"speedKt":160,"rangeNm":620,"airCombat":12,"defense":13,"reconPower":16,"bombPower":28,"penetration":8,"antiShipHit":0.3},{"seq":508,"minYear":1944,"designYear":1941,"devDays":300,"tier":3,"col":4,"prereq":"jp_air_seaplane_1939","reqTech":"jp_wpn_e16a_zuiun"}),
    q1w_tokai: deriveAirVariant('ki51',"東海","東海","磁気探知・電探装備の対潜哨戒機",{"category":"recon","isStrike":true,"canRecon":true,"speedKt":140,"rangeNm":520,"airCombat":5,"defense":12,"reconPower":18,"bombPower":30},{"seq":509,"minYear":1945,"designYear":1942,"devDays":300,"tier":3,"col":5,"prereq":"jp_wpn_ki54","reqTech":"jp_wpn_q1w_tokai"}),
    ki100_1b: deriveAirVariant('ki100_5',"五式戦闘機一型乙","五式戦一型乙","後方視界を良くした水滴風防の五式戦。空冷換装の手堅さで、本土防空の頼れる一機になった。",{"speedKt":210,"rangeNm":540,"airCombat":34,"defense":19},{"seq":510,"minYear":1945,"designYear":1944,"devDays":150,"tier":4,"col":6,"prereq":"jp_wpn_ki100","reqTech":"jp_wpn_ki100_1b"}),
    ki84_1c: deriveAirVariant('ki84_1',"四式戦闘機 疾風一型丙","疾風一型丙","30mm機関砲装備の対爆撃機型",{"speedKt":215,"airCombat":37,"defense":20,"bombPower":38},{"seq":511,"minYear":1945,"designYear":1944,"devDays":180,"tier":4,"col":7,"prereq":"jp_wpn_ki84_1b","reqTech":"jp_wpn_ki84_1c"}),
    ohka: deriveAirVariant('kikka_jet',"桜花一一型","桜花","母機から切り離され、搭乗員が操縦して艦へ突入する特殊攻撃機。帰還を前提としない兵器として使われた。",{"category":"diveBomber","speedKt":320,"rangeNm":45,"airCombat":4,"defense":6,"bombPower":110,"penetration":24,"antiShipHit":0.62,"buildCostScale":0.45},{"seq":512,"minYear":1945,"designYear":1944,"devDays":240,"tier":4,"col":0,"prereq":"jp_wpn_betty_24","reqTech":"jp_wpn_ohka"}),
    k11w_shiragiku: deriveAirVariant('alf_94',"白菊","白菊","爆撃手や航法士の卵を乗せ、穏やかな操縦性で訓練飛行を繰り返す。沿岸哨戒や輸送にも回され、派手さのない仕事で海軍を下支えした。",{"category":"recon","canRecon":true,"isSeaplane":false,"speedKt":125,"rangeNm":560,"airCombat":4,"defense":10,"reconPower":13,"bombPower":18,"penetration":5,"antiShipHit":0.2},{"seq":513,"minYear":1942,"designYear":1940,"devDays":240,"tier":2,"col":1,"prereq":"jp_air_seaplane_1939","reqTech":"jp_wpn_k11w_shiragiku"}),
    ka1_autogyro: deriveAirVariant('ki51',"カ号観測機","カ号","オートジャイロ着弾観測・対潜機",{"category":"recon","isStrike":false,"canRecon":true,"speedKt":80,"rangeNm":180,"airCombat":2,"defense":7,"reconPower":11,"bombPower":6,"penetration":2,"antiShipHit":0.15},{"seq":514,"minYear":1941,"designYear":1939,"devDays":240,"tier":2,"col":2,"prereq":"jp_wpn_ki51","reqTech":"jp_wpn_ka1_autogyro"}),
    ki45_kai_d: deriveAirVariant('ki45',"二式複座戦闘機 屠龍改丁型","屠龍改丁","斜銃と大口径砲で夜の爆撃機を狙う屠龍の夜戦型。暗闇の中で本土へ来る敵を待ち続けた。",{"speedKt":192,"airCombat":28,"defense":17,"bombPower":36,"traits":{"nightReconBonus":1.25}},{"seq":515,"minYear":1944,"designYear":1943,"devDays":180,"tier":4,"col":3,"prereq":"jp_wpn_ki45_kai_c","reqTech":"jp_wpn_ki45_kai_d"}),
    sb2u: deriveAirVariant('sbu_1',"SB2Uヴィンディケーター","SB2U","複葉から単葉へ、艦上急降下爆撃機が姿を変えていく過渡期の一機。新しい形への挑戦そのものが、この機体の見どころであり、時代の空気を伝えている。",{"speedKt":150,"rangeNm":420,"defense":11,"bombPower":38,"penetration":11,"antiShipHit":0.4},{"seq":516,"minYear":1937,"designYear":1934,"devDays":240,"tier":0,"col":4,"prereq":"us_sci_base_eng","reqTech":"us_wpn_sb2u"}),
    p40_f: deriveAirVariant('p40_e',"P-40Fウォーホーク","P-40F","英国生まれの発動機を積み、高空での息切れを少しでも補おうとした。主な舞台は北アフリカや地中海で、護衛と地上攻撃に日々を費やす。",{"speedKt":195,"rangeNm":420,"airCombat":26,"defense":16,"bombPower":20},{"seq":517,"minYear":1942,"designYear":1941,"devDays":180,"tier":3,"col":5,"prereq":"us_wpn_p40e","reqTech":"us_wpn_p40_f"}),
    a20_g: deriveAirVariant('a20',"A-20Gハボック","A-20G","機首を固定銃の並ぶ実体機首に改めたハボック攻撃型。低空から銃撃と爆撃を浴びせる、襲撃機としての姿が完成した。",{"speedKt":205,"airCombat":16,"defense":17,"bombPower":46},{"seq":518,"minYear":1943,"designYear":1942,"devDays":180,"tier":3,"col":6,"prereq":"us_wpn_a20","reqTech":"us_wpn_a20_g"}),
    pb2y: deriveAirVariant('pby_5',"PB2Yコロネード","PB2Y","巨大な船体に荷物や要人を乗せ、滑走路のない島々を結んで飛んだ。哨戒機として生まれながら、長距離輸送の便利さが現場で重宝された。",{"speedKt":150,"rangeNm":1100,"airCombat":8,"defense":18,"reconPower":20,"bombPower":54,"penetration":9,"antiShipHit":0.18,"isLarge":true},{"seq":519,"minYear":1941,"designYear":1936,"devDays":360,"tier":0,"col":7,"prereq":"us_sci_base_eng","reqTech":"us_wpn_pb2y"}),
    pb4y_1: deriveAirVariant('b24_d',"PB4Y-1リベレーター","PB4Y-1","四発重爆を海軍が引き取り、電探と対潜装備を積んだ哨戒爆撃型。広い海域を長く飛んで潜水艦と艦船を探した。",{"category":"recon","canRecon":true,"speedKt":185,"rangeNm":1050,"airCombat":10,"defense":19,"reconPower":20,"bombPower":58},{"seq":520,"minYear":1943,"designYear":1942,"devDays":240,"tier":3,"col":0,"prereq":"us_wpn_b24d","reqTech":"us_wpn_pb4y_1"}),
    f4u_1a: deriveAirVariant('f4u_1',"F4U-1Aコルセア","F4U-1A","座席を上げ風防を変えて、前方視界の悪評を改めたコルセア。海兵隊の陸上基地部隊がソロモンで使い倒した。",{"speedKt":225,"airCombat":35,"defense":20},{"seq":521,"minYear":1943,"designYear":1943,"devDays":150,"tier":4,"col":1,"prereq":"us_wpn_f4u1","reqTech":"us_wpn_f4u_1a"}),
    f4u_1c: deriveAirVariant('f4u_corsair',"F4U-1Cコルセア","F4U-1C","機関砲を積んだコルセアの重武装型。対地攻撃で威力を発揮し、少数が前線へ出た。",{"speedKt":224,"airCombat":35,"defense":19,"bombPower":34},{"seq":522,"minYear":1945,"designYear":1944,"devDays":180,"tier":4,"col":2,"prereq":"us_wpn_f4u_1a","reqTech":"us_wpn_f4u_1c"}),
    sbc: deriveAirVariant('sbu_1',"SBCヘルダイバー","SBC","空母の甲板から飛び立ち、敵艦めがけて急降下する複葉爆撃機。その古風な二枚翼は、米海軍航空が転換期にあったことを物語る。",{"speedKt":145,"rangeNm":420,"defense":10,"bombPower":30},{"seq":523,"minYear":1937,"designYear":1933,"devDays":240,"tier":0,"col":3,"prereq":"us_sci_base_eng","reqTech":"us_wpn_sbc"}),
    fm1: deriveAirVariant('fm2',"FM-1ワイルドキャット","FM-1","生産を分担して造られたワイルドキャット。機銃を減らして弾薬を増やし、護衛空母での運用に合わせた仕様だった。",{"speedKt":175,"rangeNm":480,"airCombat":26,"defense":17},{"seq":524,"minYear":1943,"designYear":1942,"devDays":180,"tier":3,"col":4,"prereq":"us_wpn_f4f4","reqTech":"us_wpn_fm1"}),
    f4f_7: deriveAirVariant('f4f_3',"F4F-7ワイルドキャット偵察型","F4F-7","武装を下ろし、代わりに燃料とカメラを詰め込んで敵基地の上空へ向かう。戦闘機の面影を残しながら、持ち帰る写真こそがこの機体の戦果だった。",{"category":"recon","isStrike":false,"isCapFighter":false,"canRecon":true,"speedKt":190,"rangeNm":1000,"airCombat":8,"defense":13,"reconPower":19,"bombPower":0,"penetration":1,"antiShipHit":0.05,"strafePower":0},{"seq":525,"minYear":1942,"designYear":1941,"devDays":240,"tier":3,"col":5,"prereq":"us_wpn_f4f3","reqTech":"us_wpn_f4f_7"}),
    f7f_3: deriveAirVariant('f7f_1',"F7F-3タイガーキャット","F7F-3","タイガーキャットの後期型で、夜戦仕様も生まれた。戦後の海兵隊で長く使われた。",{"speedKt":245,"airCombat":38,"defense":20,"bombPower":42},{"seq":526,"minYear":1945,"designYear":1944,"devDays":240,"tier":4,"col":6,"prereq":"us_wpn_f7f","reqTech":"us_wpn_f7f_3"}),
    f8f_2: deriveAirVariant('f8f_1',"F8F-2ベアキャット","F8F-2","機関砲を積んだベアキャットの後期型。戦後の艦隊防空を担い、曲技飛行でも知られた。",{"speedKt":250,"airCombat":39,"defense":20,"bombPower":34},{"seq":527,"minYear":1948,"designYear":1946,"devDays":300,"tier":5,"col":7,"prereq":"us_wpn_f8f","reqTech":"us_wpn_f8f_2"}),
    p43: deriveAirVariant('p47_d',"P-43ランサー","P-43","ターボ過給器の力を借りて高空へ駆け上がる、意欲的な戦闘機である。防弾の弱さに泣かされながらも、後に名機へつながる骨格を備えていた。",{"speedKt":205,"rangeNm":420,"airCombat":23,"defense":15,"bombPower":16,"penetration":3,"antiShipHit":0.2,"strafePower":14},{"seq":528,"minYear":1941,"designYear":1939,"devDays":300,"tier":2,"col":0,"prereq":"us_sci_base_eng","reqTech":"us_wpn_p43"}),
    p61_b: deriveAirVariant('p61',"P-61Bブラックウィドウ","P-61B","量産が進んだブラックウィドウの後期型。電探の目で夜の敵を追い、迎撃を続けた。",{"speedKt":205,"rangeNm":760,"airCombat":32,"defense":20,"bombPower":34},{"seq":529,"minYear":1944,"designYear":1943,"devDays":240,"tier":4,"col":1,"prereq":"us_wpn_p61","reqTech":"us_wpn_p61_b"}),
    p70: deriveAirVariant('a20',"P-70ナイトホーク","P-70","A-20改修の電探装備つなぎ役夜間戦闘機",{"category":"fighter","isCapFighter":true,"isLarge":false,"speedKt":200,"rangeNm":620,"airCombat":27,"defense":17,"bombPower":24,"penetration":3,"antiShipHit":0.18,"traits":{"nightReconBonus":1.2}},{"seq":530,"minYear":1943,"designYear":1942,"devDays":240,"tier":3,"col":2,"prereq":"us_wpn_a20","reqTech":"us_wpn_p70"}),
    b23: deriveAirVariant('b17_e',"B-23ドラゴン","B-23","B-18後継ながら少数生産の双発爆撃機",{"speedKt":175,"rangeNm":820,"airCombat":9,"defense":17,"bombPower":46},{"seq":531,"minYear":1940,"designYear":1938,"devDays":300,"tier":1,"col":3,"prereq":"us_wpn_b18","reqTech":"us_wpn_b23"}),
    a31: deriveAirVariant('sb2c_helldiver',"A-31ヴェンジャンス","A-31","米陸軍向けの急降下爆撃機ヴェンジャンスは、米国自身はほとんど使わず供与先で戦った。ビルマでは英印軍が対地攻撃に用いた。",{"speedKt":175,"rangeNm":520,"defense":14,"bombPower":42,"penetration":11,"antiShipHit":0.42},{"seq":532,"minYear":1943,"designYear":1940,"devDays":240,"tier":2,"col":4,"prereq":"us_sci_base_eng","reqTech":"us_wpn_a31"}),
    o47: deriveAirVariant('os2u_3',"O-47観測機","O-47","砲兵の目となって前線の上をゆっくり旋回する、観測専用の飛行機。敵を撃つためでなく、味方の砲弾がどこへ落ちたかを見届けるのが仕事だった。",{"isSeaplane":false,"speedKt":145,"rangeNm":480,"airCombat":4,"defense":10,"reconPower":15,"bombPower":8},{"seq":533,"minYear":1938,"designYear":1935,"devDays":240,"tier":0,"col":5,"prereq":"us_sci_base_eng","reqTech":"us_wpn_o47"}),
    f5_recon: deriveAirVariant('p38_j',"F-5ライトニング偵察型","F-5","機首の銃をカメラに替え、双胴の機体で敵地深くへ一気に駆け抜ける。爆撃の前後を撮影する仕事は、速さと高度だけが身を守る綱渡りだった。",{"category":"recon","isStrike":false,"isCapFighter":false,"canRecon":true,"speedKt":230,"rangeNm":900,"airCombat":6,"defense":16,"reconPower":21,"bombPower":0,"penetration":1,"antiShipHit":0.05,"strafePower":0},{"seq":534,"minYear":1942,"designYear":1942,"devDays":240,"tier":3,"col":6,"prereq":"us_sci_base_eng","reqTech":"us_wpn_f5_recon"}),
    f6_recon: deriveAirVariant('p51_mustang',"F-6マスタング偵察型","F-6","武装を下ろしてカメラを積んだマスタング。敵地上空を単独で飛び、写真を持ち帰るのが仕事だった。",{"category":"recon","isStrike":false,"isCapFighter":true,"canRecon":true,"speedKt":240,"rangeNm":820,"airCombat":28,"defense":17,"reconPower":20,"bombPower":12},{"seq":535,"minYear":1944,"designYear":1944,"devDays":240,"tier":4,"col":7,"prereq":"us_wpn_p51d","reqTech":"us_wpn_f6_recon"}),
    c53: deriveAirVariant('c47',"C-53スカイトゥルーパー","C-53","兵員用の座席を並べ、降下地点の上空で静かに隊列を組む。貨物輸送の万能さでは姉妹型に譲るが、空挺部隊を運ぶ役目に徹した。",{"speedKt":165,"rangeNm":760,"bombPower":0},{"seq":536,"minYear":1942,"designYear":1941,"devDays":240,"tier":3,"col":0,"prereq":"us_wpn_c47","reqTech":"us_wpn_c53"}),
    cg4_glider: deriveAirVariant('c47',"CG-4ワコー・グライダー","CG-4","輸送機に引かれて夜空を進み、切り離されれば音もなく戦場へ滑り降りる。着陸の衝撃に耐えた兵士や車両が、そのまま地上戦へ加わっていった。",{"speedKt":90,"rangeNm":300,"airCombat":1,"defense":6,"reconPower":4,"bombPower":0,"buildCostScale":0.35},{"seq":537,"minYear":1942,"designYear":1941,"devDays":240,"tier":3,"col":1,"prereq":"us_wpn_c47","reqTech":"us_wpn_cg4_glider"}),
    r4_heli: deriveAirVariant('os2u_3',"R-4ヘリコプター","R-4","米軍が量産した最初のヘリコプター。ビルマで墜落機の搭乗員を救助し、回転翼機が救難に使えることを示した。",{"category":"recon","isSeaplane":false,"canRecon":true,"speedKt":70,"rangeNm":180,"airCombat":1,"defense":7,"reconPower":12,"bombPower":0,"buildCostScale":0.5},{"seq":538,"minYear":1943,"designYear":1942,"devDays":300,"tier":3,"col":2,"prereq":"us_sci_base_eng","reqTech":"us_wpn_r4_heli"}),
    p82: deriveAirVariant('p51_mustang',"P-82ツインマスタング","P-82","マスタングを二つ並べた双胴戦闘機。長距離護衛と夜戦を目指し、戦後に活躍の場を得た。",{"speedKt":255,"rangeNm":950,"airCombat":38,"defense":20,"bombPower":38},{"seq":539,"minYear":1946,"designYear":1944,"devDays":360,"tier":4,"col":3,"prereq":"us_wpn_p51_h","reqTech":"us_wpn_p82"}),
    f84: deriveAirVariant('p80_shootingstar',"F-84Bサンダージェット","F-84B","初期ジェット戦闘爆撃機で、戦後に生まれた。後の戦争で対地攻撃の主力を務めた。",{"speedKt":330,"rangeNm":560,"airCombat":40,"defense":20,"bombPower":42},{"seq":540,"minYear":1947,"designYear":1944,"devDays":420,"tier":4,"col":4,"prereq":"us_air_p80_jet","reqTech":"us_wpn_f84"}),
    p2v: deriveAirVariant('pb4y_2',"P2Vネプチューン","P2V","陸上から広い海を見張る哨戒機。長距離飛行の記録を作り、戦後の対潜哨戒を担った。",{"category":"recon","canRecon":true,"speedKt":200,"rangeNm":1300,"airCombat":12,"defense":20,"reconPower":22,"bombPower":62,"isLarge":true},{"seq":541,"minYear":1947,"designYear":1944,"devDays":420,"tier":4,"col":5,"prereq":"us_wpn_pb4y","reqTech":"us_wpn_p2v"}),
    b50: deriveAirVariant('b29_superfortress',"B-50スーパーフォートレス","B-50","B-29の発動機を替えて力を増した発展型。戦後の戦略爆撃と空中給油の時代を支えた。",{"speedKt":252,"rangeNm":1750,"airCombat":18,"defense":28,"bombPower":96},{"seq":542,"minYear":1947,"designYear":1944,"devDays":420,"tier":4,"col":6,"prereq":"us_wpn_b29_b","reqTech":"us_wpn_b50"}),
    ad2: deriveAirVariant('ad1',"AD-2スカイレーダー","AD-2","スカイレーダーの後期型で、武装と搭載量が増えた。艦隊の打撃力として長く使われた。",{"speedKt":232,"rangeNm":720,"airCombat":18,"defense":20,"bombPower":72},{"seq":543,"minYear":1948,"designYear":1946,"devDays":300,"tier":5,"col":7,"prereq":"us_wpn_ad1","reqTech":"us_wpn_ad2"}),
    b17_d: deriveAirVariant('b17_e',"B-17Dフライングフォートレス","B-17D","フィリピン配備のフライングフォートレス初期型",{"speedKt":185,"rangeNm":950,"airCombat":9,"defense":17,"bombPower":50},{"seq":544,"minYear":1941,"designYear":1939,"devDays":300,"tier":2,"col":0,"prereq":"us_wpn_b18","reqTech":"us_wpn_b17_d"}),
    a20_c: deriveAirVariant('a20',"A-20Cハボック","A-20C","ガラス張りの機首から目標を見据え、英国やソ連の部隊でも爆撃に飛んだ。後に機首を武装で埋めた型が主流となり、素顔の爆撃機型は影を薄める。",{"speedKt":200,"airCombat":14,"defense":16,"bombPower":42},{"seq":545,"minYear":1942,"designYear":1941,"devDays":240,"tier":3,"col":1,"prereq":"us_wpn_a20","reqTech":"us_wpn_a20_c"})
  });

  // === 英蘭仏 太平洋・東南アジア派遣航空機（2026-12-16追加、minYear=派遣開始年） ===
  Object.assign(AIRCRAFT_TYPES, {
    uk_vildebeest_3: mkAir("ヴィッカース・ヴィルドビーストIII", "ヴィルドビースト", "UK", "torpedoBomber", 9, 105, 420, 5, 9, 7, 17, "torpedo", 46, 11, 0.28, "シンガポール第36・100飛行隊の雷撃複葉機", {"fragile": true}, { reconFallbackOrder: 5, levelBombPower: 46, levelBombPen: 11, levelBombHit: 0.2, build: mkAirBuild(1935, 9, 24, [84, 94, 120], [29, 32, 41]) }),
    uk_vincent: mkAir("ヴィッカース・ヴィンセント", "ヴィンセント", "UK", "diveBomber", 5, 105, 420, 4, 8, 9, 17, "bomb", 20, 4, 0.18, "インド北西辺境の汎用・軽爆複葉機", {"fragile": true}, { reconFallbackOrder: 5, build: mkAirBuild(1935, 9, 24, [84, 94, 120], [29, 32, 41]) }),
    uk_hart_audax: mkAir("ホーカー・ハート／オーダックス", "ハート", "UK", "diveBomber", 5, 130, 360, 6, 9, 9, 17, "bomb", 22, 4, 0.2, "インド駐留の軽爆・陸軍協力複葉機", {"fragile": true}, { reconFallbackOrder: 5, build: mkAirBuild(1935, 9, 24, [84, 94, 120], [29, 32, 41]) }),
    uk_hurricane_1: mkAir("ホーカー・ハリケーンI", "ハリケーンI", "UK", "fighter", 3, 168, 400, 23, 15, 4, 14, "bomb", 18, 4, 0.2, "セイロン防空に投入された初期ハリケーン", {"rugged": true}, { strafePower: 12, reconFallbackOrder: 5, build: mkAirBuild(1942, 12, 24, [124, 142, 178], [43, 48, 60]) }),
    uk_buffalo_1: mkAir("ブリュースター・バッファローI", "バッファローI", "UK", "fighter", 3, 165, 480, 20, 13, 4, 14, "bomb", 16, 3, 0.18, "マレー・シンガポール・ビルマ1941〜42年の主力戦闘機（重く鈍重）", {"fragile": true}, { strafePower: 10, reconFallbackOrder: 5, build: mkAirBuild(1941, 12, 24, [112, 128, 160], [38, 44, 54]) }),
    uk_hurricane_2b: mkAir("ホーカー・ハリケーンIIB熱帯型", "ハリケーンIIB", "UK", "fighter", 3, 172, 420, 24, 16, 4, 14, "bomb", 20, 4, 0.2, "セイロン・ビルマ・インド1942〜44年の主力戦闘機", {"rugged": true}, { strafePower: 12, reconFallbackOrder: 5, build: mkAirBuild(1942, 12, 24, [128, 146, 184], [44, 50, 63]) }),
    uk_hurricane_2c: mkAir("ホーカー・ハリケーンIIC熱帯型", "ハリケーンIIC", "UK", "fighter", 3, 170, 420, 26, 16, 4, 14, "bomb", 24, 5, 0.22, "20mm機関砲4門の戦闘爆撃型。ビルマ1943〜45年の主力", {"rugged": true}, { strafePower: 13, reconFallbackOrder: 5, build: mkAirBuild(1942, 12, 24, [128, 146, 184], [44, 50, 63]) }),
    uk_hurricane_2d: mkAir("ホーカー・ハリケーンIID（対戦車型）", "ハリケーンIID", "UK", "fighter", 1, 165, 400, 18, 15, 4, 14, "bomb", 30, 10, 0.24, "40mmヴィッカースS砲2門の対戦車・対舟艇型。ビルマ1943〜44年", {"rugged": true}, { strafePower: 9, reconFallbackOrder: 5, build: mkAirBuild(1943, 12, 24, [112, 128, 160], [38, 44, 54]) }),
    uk_hurricane_4: mkAir("ホーカー・ハリケーンIV", "ハリケーンIV", "UK", "fighter", 3, 168, 420, 25, 16, 4, 14, "bomb", 30, 6, 0.24, "ロケット弾・爆弾搭載の地上攻撃型。ビルマ1944〜45年", {"rugged": true}, { strafePower: 12, reconFallbackOrder: 5, build: mkAirBuild(1944, 12, 24, [128, 146, 184], [44, 50, 63]) }),
    uk_spitfire_5c: mkAir("スーパーマリン・スピットファイアVc熱帯型", "スピットファイアV", "UK", "fighter", 3, 185, 460, 29, 16, 4, 14, "bomb", 18, 3, 0.2, "インド・ビルマ1943〜44年、カルカッタ防空", {"dogfightBonus": 1.12}, { strafePower: 14, reconFallbackOrder: 5, build: mkAirBuild(1943, 12, 24, [142, 162, 204], [48, 55, 69]) }),
    uk_spitfire_8: mkAir("スーパーマリン・スピットファイアVIII", "スピットファイアVIII", "UK", "fighter", 3, 205, 520, 33, 17, 4, 14, "bomb", 22, 4, 0.22, "ビルマ1944〜45年の制空主力", {"dogfightBonus": 1.14}, { strafePower: 16, reconFallbackOrder: 5, build: mkAirBuild(1944, 12, 24, [156, 178, 224], [53, 61, 76]) }),
    uk_spitfire_14: mkAir("スーパーマリン・スピットファイアXIV", "スピットファイアXIV", "UK", "fighter", 3, 222, 440, 36, 18, 4, 14, "bomb", 24, 5, 0.23, "グリフォン搭載の高速型。ビルマ1945年に投入", {"dogfightBonus": 1.14}, { strafePower: 18, reconFallbackOrder: 5, build: mkAirBuild(1945, 12, 24, [156, 178, 224], [53, 61, 76]) }),
    uk_spitfire_pr11: mkAir("スーパーマリン・スピットファイアPR XI", "スピットファイアPR", "UK", "recon", 4, 208, 900, 2, 13, 19, 26, "bomb", 0, 1, 0.05, "非武装写真偵察型。インド・ビルマ1944〜45年", {"shadowEscapeBonus": 0.6}, { reconPriority: 4, build: mkAirBuild(1943, 9, 22, [96, 106, 136], [33, 36, 46]) }),
    uk_spitfire_fr18: mkAir("スーパーマリン・スピットファイアFR18", "スピットファイアFR18", "UK", "fighter", 3, 218, 520, 35, 18, 5, 15, "bomb", 26, 5, 0.24, "戦後シンガポール配備。マラヤ非常事態1948年にも投入", {"dogfightBonus": 1.14}, { strafePower: 17, reconFallbackOrder: 5, build: mkAirBuild(1947, 12, 24, [156, 178, 224], [53, 61, 76]) }),
    uk_mohawk_4: mkAir("カーチス・モホークIV", "モホーク", "UK", "fighter", 3, 172, 560, 20, 14, 4, 14, "bomb", 16, 3, 0.18, "ビルマ・インド1942〜44年の戦闘機（P-36系）", {}, { strafePower: 11, reconFallbackOrder: 5, build: mkAirBuild(1942, 12, 24, [128, 146, 184], [44, 50, 63]) }),
    uk_thunderbolt_1: mkAir("リパブリック・サンダーボルトI", "サンダーボルトI", "UK", "fighter", 3, 230, 600, 34, 22, 5, 15, "bomb", 36, 8, 0.3, "ビルマ1944〜45年の戦闘爆撃主力（P-47D初期型）", {"rugged": true, "dogfightBonus": 1.1}, { strafePower: 17, reconFallbackOrder: 5, build: mkAirBuild(1944, 12, 24, [142, 162, 204], [48, 55, 69]) }),
    uk_thunderbolt_2: mkAir("リパブリック・サンダーボルトII", "サンダーボルトII", "UK", "fighter", 3, 235, 650, 35, 22, 5, 15, "bomb", 38, 8, 0.3, "ビルマ1945年の戦闘爆撃主力（P-47D後期型）", {"rugged": true, "dogfightBonus": 1.1}, { strafePower: 17, reconFallbackOrder: 5, build: mkAirBuild(1945, 12, 24, [142, 162, 204], [48, 55, 69]) }),
    uk_blenheim_4: mkAir("ブリストル・ブレニムIV", "ブレニムIV", "UK", "levelBomber", 33, 150, 820, 6, 11, 8, 19, "bomb", 36, 7, 0.2, "マレー・ビルマ・インド1941〜43年の軽爆撃機", {"fragile": true, "levelBombShipPenalty": 0.68}, { reconFallbackOrder: 5, build: mkAirBuild(1941, 6, 33, [168, 182, 228], [57, 62, 78]) }),
    uk_blenheim_1: mkAir("ブリストル・ブレニムI", "ブレニムI", "UK", "levelBomber", 33, 148, 760, 6, 11, 8, 19, "bomb", 36, 7, 0.2, "1940年マレー配備の軽爆撃機", {"fragile": true, "levelBombShipPenalty": 0.68}, { reconFallbackOrder: 5, build: mkAirBuild(1940, 6, 33, [164, 178, 222], [56, 60, 76]) }),
    uk_blenheim_5: mkAir("ブリストル・ブレニムV（ビズリー）", "ブレニムV", "UK", "levelBomber", 33, 145, 780, 7, 12, 8, 19, "bomb", 38, 7, 0.2, "ビルマ・インド1943〜44年の地上攻撃型", {"levelBombShipPenalty": 0.68}, { reconFallbackOrder: 5, build: mkAirBuild(1943, 6, 33, [168, 182, 228], [57, 62, 78]) }),
    uk_beaufort_2: mkAir("ブリストル・ボーフォートI（トーラス発動機）", "ボーフォートI", "UK", "torpedoBomber", 41, 150, 900, 7, 13, 9, 20, "torpedo", 52, 12, 0.3, "シンガポール第100飛行隊1941〜42年、インド・セイロン哨戒", {"levelBombShipPenalty": 0.7}, { reconFallbackOrder: 5, levelBombPower: 52, levelBombPen: 12, levelBombHit: 0.21, build: mkAirBuild(1941, 9, 24, [126, 142, 180], [43, 48, 61]) }),
    uk_beaufighter_10: mkAir("ブリストル・ビューファイターVIC／X", "ビューファイター", "UK", "torpedoBomber", 41, 168, 980, 18, 16, 9, 20, "torpedo", 54, 12, 0.32, "20mm機関砲4門。ビルマ・インド・セイロン1942〜45年の対艦・地上攻撃主力", {"rugged": true, "heavyGunner": true}, { reconFallbackOrder: 5, levelBombPower: 54, levelBombPen: 12, levelBombHit: 0.22, build: mkAirBuild(1942, 9, 24, [126, 142, 180], [43, 48, 61]) }),
    uk_hudson_6: mkAir("ロッキード・ハドソンIII／VI", "ハドソン", "UK", "levelBomber", 37, 142, 1050, 7, 13, 12, 23, "bomb", 34, 7, 0.18, "インド・ビルマ・セイロン1941〜44年の哨戒・爆撃機", {"levelBombShipPenalty": 0.66}, { reconFallbackOrder: 5, build: mkAirBuild(1942, 6, 33, [168, 182, 228], [57, 62, 78]) }),
    uk_wellington_14: mkAir("ヴィッカース・ウェリントンXIII／XIV", "ウェリントン", "UK", "levelBomber", 45, 142, 980, 8, 16, 11, 22, "torpedo", 54, 11, 0.26, "インド・セイロン1943〜45年の海上哨戒・雷撃機", {"rugged": true, "levelBombShipPenalty": 0.64}, { reconFallbackOrder: 5, levelBombPower: 54, levelBombPen: 11, levelBombHit: 0.18, build: mkAirBuild(1943, 6, 33, [196, 212, 264], [67, 72, 90]) }),
    uk_liberator_6: mkAir("コンソリデーテッド・リベレーターVI", "リベレーターVI", "UK", "levelBomber", 33, 190, 1250, 14, 21, 10, 24, "bomb", 68, 13, 0.22, "インドからビルマ・タイを爆撃した四発重爆（1944〜45年）", {"rugged": true, "heavyGunner": true}, { reconFallbackOrder: 3, build: mkAirBuild(1944, 6, 33, [228, 246, 306], [78, 84, 104]) }),
    uk_liberator_gr: mkAir("コンソリデーテッド・リベレーターGR V／VI", "リベレーターGR", "UK", "recon", 36, 162, 1350, 12, 20, 18, 30, "bomb", 44, 9, 0.16, "セイロン・インド1943〜45年のインド洋対潜哨戒型", {"rugged": true, "heavyGunner": true}, { reconPriority: 4, build: mkAirBuild(1943, 4, 30, [150, 148, 214], [51, 50, 73]) }),
    uk_sunderland_5: mkAir("ショート・サンダーランドIII／V", "サンダーランド", "UK", "recon", 52, 118, 1050, 9, 17, 19, 31, "bomb", 40, 8, 0.14, "セイロン・インド・シンガポール1942〜45年の哨戒飛行艇", {"rugged": true, "heavyGunner": true}, { reconPriority: 4, build: mkAirBuild(1942, 4, 30, [150, 148, 214], [51, 50, 73]) }),
    uk_catalina_4a: mkAir("コンソリデーテッド・カタリナI／IVA", "カタリナIVA", "UK", "recon", 52, 110, 1050, 3, 13, 19, 32, "bomb", 22, 4, 0.12, "セイロン・インド1942〜45年の哨戒飛行艇（PBY英仕様）", {"nightReconBonus": 1.35}, { reconPriority: 3, build: mkAirBuild(1942, 4, 30, [150, 148, 214], [51, 50, 73]) }),
    uk_mosquito_fb6: mkAir("デ・ハビランド・モスキートFB VI", "モスキートFB", "UK", "levelBomber", 33, 198, 760, 20, 15, 8, 19, "bomb", 52, 11, 0.3, "高速双発戦闘爆撃機。ビルマ1944〜45年（熱帯で接着剤劣化の問題あり）", {"levelBombShipPenalty": 0.72}, { reconFallbackOrder: 5, build: mkAirBuild(1944, 6, 33, [196, 212, 264], [67, 72, 90]) }),
    uk_mosquito_pr: mkAir("デ・ハビランド・モスキートPR XVI／34", "モスキートPR", "UK", "recon", 36, 215, 1250, 2, 13, 20, 28, "bomb", 0, 1, 0.05, "非武装写真偵察型。インド・ビルマ・マラヤ1944〜48年", {"shadowEscapeBonus": 0.5}, { reconPriority: 4, build: mkAirBuild(1944, 4, 30, [150, 148, 214], [51, 50, 73]) }),
    uk_vengeance_2: mkAir("ヴァルティー・ヴェンジェンスI／II", "ヴェンジェンス", "UK", "diveBomber", 1, 152, 500, 7, 14, 6, 16, "bomb", 54, 11, 0.44, "ビルマ1943〜44年の急降下爆撃機", {"diveAccuracy": 1.1, "rugged": true}, { reconFallbackOrder: 5, build: mkAirBuild(1943, 9, 24, [126, 142, 180], [43, 48, 61]) }),
    uk_mitchell_2: mkAir("ノースアメリカン・ミッチェルII", "ミッチェルII", "UK", "levelBomber", 33, 200, 720, 10, 16, 7, 20, "bomb", 48, 11, 0.28, "インド・ビルマで写真偵察に使われたB-25英仕様", {"rugged": true, "heavyGunner": true}, { reconFallbackOrder: 3, build: mkAirBuild(1944, 6, 33, [196, 212, 264], [67, 72, 90]) }),
    uk_lysander_3: mkAir("ウェストランド・ライサンダーII／III", "ライサンダー", "UK", "recon", 5, 118, 380, 4, 9, 11, 18, "bomb", 14, 3, 0.14, "インド・ビルマの陸軍協力・特殊任務機", {"fragile": true}, { reconPriority: 4, build: mkAirBuild(1941, 9, 20, [82, 92, 116], [28, 31, 39]) }),
    uk_dakota_4: mkAir("ダグラス・ダコタIII／IV", "ダコタ", "UK", "levelBomber", 32, 160, 900, 3, 14, 8, 20, "bomb", 0, 1, 0.05, "ビルマ1943〜45年の空輸主力（C-47英仕様・非武装輸送）", {"rugged": true}, { reconFallbackOrder: 9, build: mkAirBuild(1942, 6, 27, [150, 120, 190], [51, 41, 65]) }),
    uk_auster_5: mkAir("テイラー・オースターIII／V", "オースター", "UK", "recon", 4, 82, 220, 1, 7, 10, 16, "bomb", 4, 1, 0.08, "ビルマ1944〜45年の砲兵観測・連絡機", {"fragile": true}, { reconPriority: 4, build: mkAirBuild(1944, 9, 20, [82, 92, 116], [28, 31, 39]) }),
    uk_fulmar_2: mkAir("フェアリー・フルマーI／II", "フルマー", "UK", "fighter", 3, 152, 460, 17, 13, 7, 16, "bomb", 16, 3, 0.18, "ハーミーズ・イラストリアス・インドミタブル1942年セイロン作戦の艦上戦闘・偵察機", {}, { strafePower: 8, reconFallbackOrder: 5, build: mkAirBuild(1942, 12, 24, [112, 128, 160], [38, 44, 54]) }),
    uk_sea_hurricane: mkAir("ホーカー・シーハリケーンIB／IC", "シーハリケーン", "UK", "fighter", 3, 168, 400, 24, 15, 4, 14, "bomb", 20, 4, 0.2, "インドミタブル・イラストリアス1942年の艦上戦闘機", {"rugged": true}, { strafePower: 12, reconFallbackOrder: 5, build: mkAirBuild(1942, 12, 24, [128, 146, 184], [44, 50, 63]) }),
    uk_martlet_4: mkAir("グラマン・マートレットI／II／IV", "マートレット", "UK", "fighter", 3, 172, 460, 25, 17, 4, 14, "bomb", 14, 3, 0.18, "イラストリアス・フォーミダブル・インドミタブル1942〜44年の艦上戦闘機（F4F英仕様）", {"rugged": true}, { strafePower: 12, reconFallbackOrder: 5, build: mkAirBuild(1942, 12, 24, [128, 146, 184], [44, 50, 63]) }),
    uk_wildcat_6: mkAir("グラマン・ワイルドキャットV／VI", "ワイルドキャットVI", "UK", "fighter", 3, 174, 500, 26, 18, 4, 14, "bomb", 20, 4, 0.2, "護衛空母1944〜45年東洋艦隊の艦上戦闘機", {"rugged": true}, { strafePower: 13, reconFallbackOrder: 5, build: mkAirBuild(1944, 12, 24, [128, 146, 184], [44, 50, 63]) }),
    uk_corsair_4: mkAir("ヴォート・コルセアI／II／IV", "コルセアIV", "UK", "fighter", 3, 228, 560, 36, 20, 5, 15, "bomb", 34, 7, 0.27, "英太平洋艦隊1944〜45年の艦上戦闘・攻撃主力", {"rugged": true}, { strafePower: 17, reconFallbackOrder: 5, build: mkAirBuild(1944, 12, 24, [156, 178, 224], [53, 61, 76]) }),
    uk_hellcat_2: mkAir("グラマン・ヘルキャットI／II", "ヘルキャットII", "UK", "fighter", 3, 215, 540, 35, 21, 5, 15, "bomb", 30, 6, 0.26, "東洋・英太平洋艦隊1944〜45年の艦上戦闘主力", {"rugged": true}, { strafePower: 16, reconFallbackOrder: 5, build: mkAirBuild(1944, 12, 24, [156, 178, 224], [53, 61, 76]) }),
    uk_seafire_l3: mkAir("スーパーマリン・シーファイアL Mk III", "シーファイアIII", "UK", "fighter", 3, 188, 340, 30, 16, 4, 14, "bomb", 22, 5, 0.24, "インプラカブル級1945年英太平洋艦隊の艦上戦闘機（低空型・航続短い）", {"dogfightBonus": 1.12, "fragile": true}, { strafePower: 15, reconFallbackOrder: 5, build: mkAirBuild(1945, 12, 24, [142, 162, 204], [48, 55, 69]) }),
    uk_firefly_1: mkAir("フェアリー・ファイアフライI", "ファイアフライ", "UK", "diveBomber", 1, 172, 520, 23, 16, 8, 18, "bomb", 48, 10, 0.34, "20mm機関砲4門の艦上戦闘・攻撃機。英太平洋艦隊1944〜45年", {"rugged": true}, { reconFallbackOrder: 5, build: mkAirBuild(1944, 9, 24, [126, 142, 180], [43, 48, 61]) }),
    uk_swordfish_2: mkAir("フェアリー・ソードフィッシュI／II", "ソードフィッシュ", "UK", "torpedoBomber", 9, 92, 560, 4, 10, 8, 18, "torpedo", 50, 12, 0.3, "複葉雷撃機。ハーミーズ・インドミタブル1942年、護衛空母1944〜45年", {"fragile": true, "torpSpecialist": 1.08}, { reconFallbackOrder: 5, levelBombPower: 50, levelBombPen: 12, levelBombHit: 0.21, build: mkAirBuild(1942, 9, 24, [126, 142, 180], [43, 48, 61]) }),
    uk_albacore_1: mkAir("フェアリー・アルバコア", "アルバコア", "UK", "torpedoBomber", 9, 102, 540, 5, 11, 8, 18, "torpedo", 54, 13, 0.32, "複葉雷撃・急降下爆撃機。1942年セイロン作戦", {"fragile": true, "diveAccuracy": 1.08}, { reconFallbackOrder: 5, levelBombPower: 54, levelBombPen: 13, levelBombHit: 0.22, build: mkAirBuild(1942, 9, 24, [126, 142, 180], [43, 48, 61]) }),
    uk_barracuda_2: mkAir("フェアリー・バラクーダII", "バラクーダ", "UK", "torpedoBomber", 9, 132, 480, 6, 13, 7, 17, "torpedo", 52, 12, 0.34, "東洋艦隊1944年スマトラ攻撃に参加（性能不足で後にアヴェンジャーへ交代）", {"diveAccuracy": 1.1}, { reconFallbackOrder: 5, levelBombPower: 52, levelBombPen: 12, levelBombHit: 0.24, build: mkAirBuild(1944, 9, 24, [126, 142, 180], [43, 48, 61]) }),
    uk_avenger_2: mkAir("グラマン・アヴェンジャーI／II", "アヴェンジャーII", "UK", "torpedoBomber", 9, 158, 560, 8, 17, 7, 17, "torpedo", 54, 12, 0.3, "英太平洋艦隊1945年の雷撃・爆撃主力（TBF英仕様）", {"rugged": true, "heavyGunner": true}, { reconFallbackOrder: 5, levelBombPower: 54, levelBombPen: 12, levelBombHit: 0.21, build: mkAirBuild(1944, 9, 24, [126, 142, 180], [43, 48, 61]) }),
    uk_walrus: mkAir("スーパーマリン・ウォーラス", "ウォーラス", "UK", "recon", 20, 92, 400, 3, 9, 12, 19, "bomb", 10, 2, 0.12, "戦艦・巡洋艦カタパルト機1935〜45年。シンガポール救難にも使用", {"fragile": true}, { reconPriority: 4, build: mkAirBuild(1935, 6, 24, [92, 98, 132], [31, 33, 45]) }),
    uk_osprey: mkAir("ホーカー・オスプレイ／ニムロッド", "オスプレイ", "UK", "fighter", 18, 112, 340, 12, 9, 6, 15, "bomb", 10, 2, 0.14, "ハーミーズ艦載の複葉戦闘・偵察機（車輪／フロート換装可、1935年支那艦隊）", {"fragile": true}, { strafePower: 6, reconFallbackOrder: 5, build: mkAirBuild(1935, 12, 24, [88, 98, 124], [30, 33, 42]) }),
    martin_166_wh3: mkAir("マーティン166 WH-3／3A", "166WH-3", "NL", "levelBomber", 33, 168, 760, 7, 12, 8, 20, "bomb", 50, 11, 0.23, "蘭印防衛の主力爆撃機（139WHの発展型）", {"fragile": true, "levelBombShipPenalty": 0.68}, { reconFallbackOrder: 5, build: mkAirBuild(1939, 6, 33, [196, 212, 264], [67, 72, 90]) }),
    fokker_t4a: mkAir("フォッカーT.IVa", "T.IVa", "NL", "torpedoBomber", 25, 108, 680, 4, 10, 15, 24, "torpedo", 40, 9, 0.24, "T.IV改良型双発フロート水上哨戒機。1941年残存機はほぼa型", {"fragile": true}, { reconPriority: 4, build: mkAirBuild(1936, 4, 30, [150, 148, 214], [51, 50, 73]) }),
    brewster_b339c: mkAir("ブリュースターB-339C バッファロー", "B-339C", "NL", "fighter", 3, 158, 480, 19, 12, 4, 14, "bomb", 14, 3, 0.17, "ML-KNIL主力戦闘機（蘭仕様バッファロー）", {"fragile": true}, { strafePower: 9, reconFallbackOrder: 5, build: mkAirBuild(1940, 12, 24, [112, 128, 160], [38, 44, 54]) }),
    brewster_b339d: mkAir("ブリュースターB-339D バッファロー", "B-339D", "NL", "fighter", 3, 162, 480, 20, 13, 4, 14, "bomb", 16, 3, 0.18, "武装強化型。1941年末ジャワに配備", {"fragile": true}, { strafePower: 10, reconFallbackOrder: 5, build: mkAirBuild(1941, 12, 24, [112, 128, 160], [38, 44, 54]) }),
    curtiss_75a7_hawk: mkAir("カーチス75A-7ホーク", "75A-7ホーク", "NL", "fighter", 3, 172, 500, 22, 13, 4, 14, "bomb", 16, 3, 0.18, "ML-KNIL戦闘機。ボルネオ方面でも交戦", {}, { strafePower: 11, reconFallbackOrder: 5, build: mkAirBuild(1940, 12, 24, [128, 146, 184], [44, 50, 63]) }),
    cw21b_demon: mkAir("カーチス・ライトCW-21Bデーモン", "CW-21B", "NL", "fighter", 3, 176, 420, 23, 10, 4, 14, "bomb", 12, 2, 0.16, "軽量迎撃戦闘機。防弾・防漏タンクなし", {"dogfightBonus": 1.1, "fragile": true}, { strafePower: 11, reconFallbackOrder: 5, build: mkAirBuild(1941, 12, 24, [128, 146, 184], [44, 50, 63]) }),
    pby5_catalina_nl: mkAir("コンソリデーテッド28-5MN カタリナ", "カタリナ（蘭）", "NL", "recon", 52, 110, 1050, 3, 13, 19, 32, "bomb", 22, 4, 0.12, "MLDの哨戒主力飛行艇（蘭PBY-5）", {"nightReconBonus": 1.35}, { reconPriority: 3, build: mkAirBuild(1941, 4, 30, [150, 148, 214], [51, 50, 73]) }),
    fokker_c11w: mkAir("フォッカーC.XI-W", "C.XI-W", "NL", "recon", 20, 112, 420, 5, 9, 13, 20, "bomb", 14, 3, 0.14, "広大な蘭印の海域で、オランダ巡洋艦の目として働く複葉水上機。島々の間を低く飛び、水平線の向こうの船影を探し続けた。", {"fragile": true}, { reconPriority: 4, build: mkAirBuild(1936, 6, 24, [92, 98, 132], [31, 33, 45]) }),
    fokker_c14w: mkAir("フォッカーC.XIV-W", "C.XIV-W", "NL", "recon", 20, 118, 460, 5, 10, 14, 21, "bomb", 16, 3, 0.15, "C.XI-W改良型の巡洋艦搭載偵察水上機", {"fragile": true}, { reconPriority: 4, build: mkAirBuild(1938, 6, 24, [92, 98, 132], [31, 33, 45]) }),
    lockheed_l12: mkAir("ロッキードL-12エレクトラ・ジュニア", "L-12", "NL", "recon", 4, 138, 560, 3, 10, 11, 19, "bomb", 10, 2, 0.12, "ML-KNILの連絡・偵察・訓練機", {"fragile": true}, { reconPriority: 4, build: mkAirBuild(1939, 4, 30, [150, 148, 214], [51, 50, 73]) }),
    lockheed_l18_lodestar: mkAir("ロッキードL-18／C-60ロデスター", "ロデスター", "NL", "levelBomber", 32, 152, 760, 3, 12, 8, 20, "bomb", 6, 2, 0.08, "KNILM／ML-KNIL輸送機。豪州撤退でも使用", {"rugged": true}, { reconFallbackOrder: 5, build: mkAirBuild(1941, 6, 27, [150, 120, 190], [51, 41, 65]) }),
    dc3_c47_nl: mkAir("ダグラスDC-3／C-47", "DC-3（蘭）", "NL", "levelBomber", 32, 160, 900, 3, 14, 8, 20, "bomb", 0, 1, 0.05, "KNILMから徴用された輸送機。戦後もML-KNIL主力輸送", {"rugged": true}, { reconFallbackOrder: 9, build: mkAirBuild(1941, 6, 27, [150, 120, 190], [51, 41, 65]) }),
    p40e_kittyhawk_nl: mkAir("カーチスP-40Eキティホーク（蘭）", "P-40E（蘭）", "NL", "fighter", 3, 200, 450, 29, 18, 4, 14, "bomb", 24, 5, 0.24, "ジャワ到着が遅れ実戦前に破壊された増援機", {"rugged": true}, { strafePower: 14, reconFallbackOrder: 8, build: mkAirBuild(1942, 12, 24, [142, 162, 204], [48, 55, 69]) }),
    p40n_warhawk_nl: mkAir("カーチスP-40Nウォーホーク（蘭）", "P-40N（蘭）", "NL", "fighter", 3, 195, 480, 26, 18, 4, 14, "bomb", 28, 5, 0.24, "豪州拠点120飛行隊の主力。戦後インドネシアでも使用", {"rugged": true, "dogfightBonus": 1.1}, { strafePower: 13, reconFallbackOrder: 8, build: mkAirBuild(1943, 12, 24, [142, 162, 204], [48, 55, 69]) }),
    b25c_mitchell_nl: mkAir("ノースアメリカンB-25Cミッチェル（蘭）", "B-25C（蘭）", "NL", "levelBomber", 33, 200, 720, 10, 16, 7, 20, "bomb", 48, 11, 0.28, "豪州18飛行隊（蘭印軍）の主力爆撃機", {"rugged": true, "heavyGunner": true}, { reconFallbackOrder: 3, build: mkAirBuild(1942, 6, 33, [196, 212, 264], [67, 72, 90]) }),
    b25d_mitchell_nl: mkAir("ノースアメリカンB-25Dミッチェル（蘭）", "B-25D（蘭）", "NL", "levelBomber", 33, 200, 720, 10, 16, 7, 20, "bomb", 48, 11, 0.28, "豪州で編成された蘭人搭乗員中心の飛行隊が使ったミッチェル。豪州北部の基地からティモール方面の船舶や飛行場を攻めた。", {"rugged": true, "heavyGunner": true}, { reconFallbackOrder: 3, build: mkAirBuild(1943, 6, 33, [196, 212, 264], [67, 72, 90]) }),
    b25j_mitchell_nl: mkAir("ノースアメリカンB-25Jミッチェル（蘭）", "B-25J（蘭）", "NL", "levelBomber", 33, 205, 760, 12, 17, 7, 20, "bomb", 52, 11, 0.28, "機首銃強化型。1944年以降・戦後ジャワに配備", {"rugged": true, "heavyGunner": true}, { reconFallbackOrder: 3, build: mkAirBuild(1944, 6, 33, [196, 212, 264], [67, 72, 90]) }),
    p51d_mustang_nl: mkAir("ノースアメリカンP-51Dマスタング（蘭）", "P-51D（蘭）", "NL", "fighter", 2, 255, 820, 41, 19, 5, 16, "bomb", 20, 3, 0.22, "戦後ML-KNILに配備され1947〜48年警察行動に参加", {"dogfightBonus": 1.22, "strafeBonus": 1.2}, { strafePower: 22, reconFallbackOrder: 8, build: mkAirBuild(1946, 12, 24, [156, 178, 224], [53, 61, 76]) }),
    fairey_firefly_fr1: mkAir("フェアリー・ファイアフライFR.1", "ファイアフライFR", "NL", "diveBomber", 1, 172, 520, 23, 16, 8, 18, "bomb", 48, 10, 0.34, "カレル・ドールマン搭載機としてジャワ作戦に参加", {"rugged": true}, { reconFallbackOrder: 5, build: mkAirBuild(1946, 9, 24, [126, 142, 180], [43, 48, 61]) }),
    ms406: mkAir("モラーヌ・ソルニエMS.406", "MS.406", "FR", "fighter", 3, 168, 420, 21, 12, 4, 14, "bomb", 12, 2, 0.16, "1939年から仏印に配備された戦闘機（中国向け接収分は20mm砲欠落機も含む）", {"fragile": true}, { strafePower: 10, reconFallbackOrder: 5, build: mkAirBuild(1939, 12, 24, [128, 146, 184], [44, 50, 63]) }),
    farman_221: mkAir("ファルマンF.221重爆撃機", "F.221", "FR", "levelBomber", 33, 112, 620, 4, 10, 7, 18, "bomb", 44, 9, 0.18, "四発重爆。仏印に4機配備されタイ戦争にも投入", {"fragile": true, "levelBombShipPenalty": 0.62}, { reconFallbackOrder: 5, build: mkAirBuild(1937, 6, 33, [168, 182, 228], [57, 62, 78]) }),
    potez_542: mkAir("ポテーズ542中型爆撃機", "ポテーズ542", "FR", "levelBomber", 33, 122, 640, 5, 11, 8, 19, "bomb", 40, 8, 0.2, "仏印に6機配備された双発爆撃機（540ではなく542が仏印型）", {"fragile": true, "levelBombShipPenalty": 0.66}, { reconFallbackOrder: 5, build: mkAirBuild(1936, 6, 33, [168, 182, 228], [57, 62, 78]) }),
    loire_130: mkAir("ロワール130飛行艇", "ロワール130", "FR", "recon", 52, 96, 580, 3, 9, 14, 22, "bomb", 10, 2, 0.1, "仏印海軍の哨戒飛行艇。コ・チャン海戦の偵察を実施", {"fragile": true}, { reconPriority: 4, build: mkAirBuild(1937, 4, 30, [150, 148, 214], [51, 50, 73]) }),
    potez_631c: mkAir("ポテーズ631C双発戦闘・偵察機", "ポテーズ631C", "FR", "fighter", 3, 162, 520, 18, 12, 8, 17, "bomb", 14, 3, 0.16, "中国向け3機をハイフォンで接収し偵察運用（少数）", {"fragile": true}, { strafePower: 9, reconFallbackOrder: 5, build: mkAirBuild(1940, 3, 24, [112, 128, 160], [38, 44, 54]) }),
    cams_55: mkAir("CAMS 55飛行艇", "CAMS55", "FR", "recon", 52, 88, 660, 2, 8, 13, 22, "bomb", 12, 2, 0.1, "仏印・タヒチに配備された双発哨戒飛行艇", {"fragile": true}, { reconPriority: 4, build: mkAirBuild(1935, 4, 30, [150, 148, 214], [51, 50, 73]) }),
    gl_832: mkAir("グルドゥー・ルシュールGL-832艦載水偵", "GL-832", "FR", "recon", 20, 92, 380, 3, 8, 12, 19, "bomb", 8, 1, 0.1, "ラモット・ピケ等に搭載された艦載水上偵察機", {"fragile": true}, { reconPriority: 4, build: mkAirBuild(1935, 6, 24, [92, 98, 132], [31, 33, 45]) }),
    potez_452: mkAir("ポテーズ452艦載水偵", "ポテーズ452", "FR", "recon", 20, 88, 340, 2, 8, 11, 18, "bomb", 6, 1, 0.08, "ブーガンヴィル級通報艦搭載の小型水上偵察機", {"fragile": true}, { reconPriority: 4, build: mkAirBuild(1935, 6, 24, [92, 98, 132], [31, 33, 45]) }),
    potez_29: mkAir("ポテーズ29輸送・救急機", "ポテーズ29", "FR", "recon", 4, 92, 360, 2, 8, 9, 16, "bomb", 8, 2, 0.1, "各飛行隊に救急機として配属された輸送・連絡機", {"fragile": true}, { reconPriority: 4, build: mkAirBuild(1935, 9, 20, [82, 92, 116], [28, 31, 39]) }),
    spitfire_ix_fr: mkAir("スーパーマリン・スピットファイアMk.VIII／IX（仏軍）", "スピットファイアIX（仏）", "FR", "fighter", 3, 205, 520, 33, 17, 4, 14, "bomb", 22, 4, 0.22, "1945年英供与機で編成されサイゴン・ハノイ等で運用", {"dogfightBonus": 1.14}, { strafePower: 16, reconFallbackOrder: 5, build: mkAirBuild(1945, 12, 24, [156, 178, 224], [53, 61, 76]) }),
    mosquito_fb6_fr: mkAir("デ・ハビランド・モスキートFB Mk.VI（仏軍）", "モスキートFB（仏）", "FR", "levelBomber", 33, 198, 760, 20, 15, 8, 19, "bomb", 52, 11, 0.3, "1947年サイゴンに到着（熱帯で木製構造が劣化し早期帰還）", {"levelBombShipPenalty": 0.72}, { reconFallbackOrder: 5, build: mkAirBuild(1947, 6, 33, [196, 212, 264], [67, 72, 90]) }),
    sbd5_fr: mkAir("ダグラスSBD-5ドーントレス（仏海軍）", "SBD-5（仏）", "FR", "diveBomber", 5, 165, 460, 11, 17, 9, 18, "bomb", 64, 12, 0.48, "ディクスミュード／アロマンシュ搭載の急降下爆撃機", {"rugged": true, "heavyGunner": true}, { reconFallbackOrder: 3, build: mkAirBuild(1947, 9, 24, [146, 164, 206], [50, 56, 70]) }),
    seafire_mk3_fr: mkAir("スーパーマリン・シーファイアMk III（仏海軍）", "シーファイアIII", "FR", "fighter", 3, 196, 360, 30, 16, 4, 14, "bomb", 22, 5, 0.24, "1948年アロマンシュ搭載で仏印派遣", {"fragile": true}, { strafePower: 15, reconFallbackOrder: 5, build: mkAirBuild(1948, 9, 24, [142, 160, 202], [48, 54, 68]) }),
    pby_fr: mkAir("コンソリデーテッドPBYカタリナ（仏海軍）", "PBY（仏）", "FR", "recon", 52, 110, 1050, 3, 13, 19, 32, "bomb", 22, 4, 0.12, "1945年から哨戒・爆撃・輸送に使用", {"nightReconBonus": 1.35}, { reconPriority: 3, build: mkAirBuild(1945, 4, 30, [150, 148, 214], [51, 50, 73]) }),
    c47_fr: mkAir("ダグラスC-47ダコタ（仏軍）", "C-47（仏）", "FR", "levelBomber", 32, 160, 900, 3, 14, 8, 20, "bomb", 0, 1, 0.05, "1945年から輸送に使用された仏印戦の主力輸送機", {"rugged": true}, { reconFallbackOrder: 9, build: mkAirBuild(1945, 6, 33, [168, 182, 228], [57, 62, 78]) }),
    ju52_toucan: mkAir("AAC.1トゥカン（Ju52仏生産型）", "トゥカン", "FR", "levelBomber", 32, 118, 620, 3, 12, 7, 18, "bomb", 8, 2, 0.08, "1946年から仏印で輸送兼応急爆撃に使用", {"rugged": true}, { reconFallbackOrder: 5, build: mkAirBuild(1946, 6, 33, [168, 182, 228], [57, 62, 78]) }),
    ms500: mkAir("モラーヌ500クリケ", "MS.500", "FR", "recon", 4, 82, 300, 1, 7, 10, 16, "bomb", 4, 1, 0.08, "1945年から連絡・観測・救急に使用（Fi156仏生産型）", {"fragile": true}, { reconPriority: 4, build: mkAirBuild(1945, 9, 20, [82, 92, 116], [28, 31, 39]) }),
  });



  const TORPEDO_PROFILES = {
    JP: { defaultKey: 'type91_mod1', variants: {
      type91_mod1: { key: 'type91_mod1', name: '九一式航空魚雷 初期型', short: '九一式初期', powerMul: 0.88, penMul: 0.92, hitMul: 0.94, rangeMul: 0.93, speedMul: 0.95, detail: '1935年時点の標準航空魚雷（浅深度発射の安定性に課題あり）' },
      type91_mod2: { key: 'type91_mod2', name: '九一式航空魚雷 改二', short: '九一式改二', powerMul: 1.00, penMul: 1.00, hitMul: 1.08, rangeMul: 0.92, speedMul: 0.94, detail: '枠板付・浅深度発射可（信頼性・雷速ともに世界最高水準）' },
      type91_mod3: { key: 'type91_mod3', name: '九一式航空魚雷 改三', short: '九一式改三', powerMul: 1.15, penMul: 1.10, hitMul: 1.12, rangeMul: 0.90, speedMul: 0.93, detail: '炸薬増量・強雷速化型（大型艦への破壊力向上）' },
      type91_mod7: { key: 'type91_mod7', name: '九一式航空魚雷 改七', short: '九一式改七', powerMul: 1.32, penMul: 1.25, hitMul: 1.15, rangeMul: 0.88, speedMul: 0.92, detail: '420kg大型炸薬・高速高高度投下対応型' }
    }},
    US: { defaultKey: 'mk13_early', variants: {
      mk13_early:    { key: 'mk13_early', name: 'Mk13航空魚雷（初期型）', short: 'Mk13初期型', powerMul: 0.92, penMul: 0.95, hitMul: 0.68, rangeMul: 0.91, speedMul: 0.93, detail: '投下速度/高度制限が厳しく不発・深度暴走が多発（要改良）' },
      mk13_improved: { key: 'mk13_improved', name: 'Mk13航空魚雷（安定尾翼改良型）', short: 'Mk13改良型', powerMul: 1.05, penMul: 1.05, hitMul: 1.05, rangeMul: 0.91, speedMul: 0.94, detail: '木製安定尾翼・頭部長帽装着により高速投下と命中率が劇的改善' },
      mk13_late:     { key: 'mk13_late', name: 'Mk13航空魚雷（後期型）', short: 'Mk13後期型', powerMul: 1.18, penMul: 1.15, hitMul: 1.14, rangeMul: 0.90, speedMul: 0.94, detail: '信頼性・雷速を極限まで高めた完成型' }
    }}
  };

  const BOMB_PROFILES = {
    JP: {
      ap: { key: 'ap', label: '徹甲爆弾(AP)', detail: '80番5号／25番徹甲（高貫通・戦艦/重巡向け／重量増で脚やや短縮）', powerMul: 0.92, penMul: 1.45, hitMul: 0.90, fireBonus: -0.08, rangeMul: 0.95, speedMul: 0.97 },
      gp: { key: 'gp', label: '通常爆弾(GP)', detail: '80番通常／25番通常（高威力・空母/軽艦艇/基地向け／標準搭載）', powerMul: 1.15, penMul: 0.65, hitMul: 1.05, fireBonus: 0.18, rangeMul: 1.00, speedMul: 1.00 }
    },
    US: {
      ap: { key: 'ap', label: '徹甲爆弾(AP)', detail: '1000lb/500lb AP（高貫通・戦艦/重巡向け／重量増で脚やや短縮）', powerMul: 0.94, penMul: 1.40, hitMul: 0.92, fireBonus: -0.06, rangeMul: 0.95, speedMul: 0.97 },
      gp: { key: 'gp', label: '通常爆弾(GP)', detail: '1000lb/500lb GP（高威力・空母/軽艦艇/基地向け／標準搭載）', powerMul: 1.15, penMul: 0.68, hitMul: 1.05, fireBonus: 0.16, rangeMul: 1.00, speedMul: 1.00 }
    }
  };

  const LIGHT_STRAFE_ROLES = ['DD', 'APD', 'PB', 'TP', 'SS'];
  const isLightStrafeTargetRole = (role) => LIGHT_STRAFE_ROLES.includes(role);
  const getActiveTorpedoSpec = (owner = 'JP', fState = null) => {
    const baseOwner = global.SolomonConstants.SPEC_AXIS_FACTIONS.includes(owner) ? 'JP' : 'US';
    const g = TORPEDO_PROFILES[baseOwner] || TORPEDO_PROFILES.JP;
    return g.variants[fState?.torpedoKey || fState?.techBonuses?.torpedoKey || g.defaultKey] || g.variants[g.defaultKey];
  };


  const isStrikeAircraft = (k) => Boolean(AIRCRAFT_TYPES[k]?.isStrike);
  const isTorpedoCapable = (k) => Boolean(AIRCRAFT_TYPES[k]?.canTorpedo);
  const isDedicatedRecon = (k) => Boolean(AIRCRAFT_TYPES[k]?.canRecon);
  const isCapFighter = (k) => Boolean(AIRCRAFT_TYPES[k]?.isCapFighter);
  const isEscortFighter = (k) => AIRCRAFT_TYPES[k]?.category === 'fighter';
  // 撒布弾（タ弾・三号爆弾、2026-12-26）: 技術 jp_air_cluster_bomb（1943年）＋機体特性。
  // 対象は零戦・キ43・44・84・45・46系の27キー（特性付与はカタログ定義後に明示集合で行う。
  // 派生型への traits 継承で月光・キ74等へ漏らさないため）。効果は日本所有のみ
  // （TH/MAN/IT/DEは日本技術ツリー共有のため所有者で絞る）。
  const isLevelBomber = (k) => AIRCRAFT_TYPES[k]?.category === 'levelBomber' && Boolean(AIRCRAFT_TYPES[k]?.isStrike);
  const hasClusterBombTech = (owner, fState) => owner === 'JP' && (fState?.techBonuses?.clusterBombMul || 1) > 1;
  // 迎撃倍率: 水平爆撃機編隊への損失率だけに掛ける。対象機割合で按分し、
  // 護衛戦闘機がいる場合は増分半減（上方占位困難）。キ46は迎撃機数に数えず
  // extraCluster/extraTotal で割合の分子・分母にだけ算入する。
  function clusterBombMulFor(owner, fState, poolMap, flightSquadrons, extraCluster = 0, extraTotal = 0) {
    if (!hasClusterBombTech(owner, fState)) return 1;
    const sq = flightSquadrons || {};
    if (!Object.entries(sq).some(([k, c]) => c > 0 && isLevelBomber(k))) return 1;
    let cluster = Math.max(0, extraCluster || 0), total = Math.max(0, extraTotal || 0);
    Object.entries(poolMap || {}).forEach(([k, c]) => {
      if (!(c > 0)) return;
      total += c;
      if (AIRCRAFT_TYPES[k]?.traits?.clusterBomb) cluster += c;
    });
    if (total <= 0 || cluster <= 0) return 1;
    const share = Math.min(1, cluster / total);
    const escorted = Object.entries(sq).some(([k, c]) => c > 0 && isEscortFighter(k));
    return 1 + ((fState.techBonuses.clusterBombMul - 1) * share * (escorted ? 0.5 : 1));
  }
  const clusterGroundMulFor = (owner, fState) => (hasClusterBombTech(owner, fState) ? 1.10 : 1);
  const hasStrikeAircraft = (airMap) => Object.entries(airMap || {}).some(([k, v]) => v > 0 && isStrikeAircraft(k));
  const hasFighterAircraft = (airMap) => Object.entries(airMap || {}).some(([k, v]) => v > 0 && isEscortFighter(k));
  const RECON_KEYS_CACHE = {};
  const getReconKeys = (ded) => RECON_KEYS_CACHE[ded ? 'ded' : 'fb'] || (RECON_KEYS_CACHE[ded ? 'ded' : 'fb'] = Object.keys(AIRCRAFT_TYPES).filter((k) => ded ? isDedicatedRecon(k) : !isDedicatedRecon(k)).sort((a, b) => (AIRCRAFT_TYPES[a][ded ? 'reconPriority' : 'reconFallbackOrder'] || 99) - (AIRCRAFT_TYPES[b][ded ? 'reconPriority' : 'reconFallbackOrder'] || 99)));

  // 12物資対応：拠点の航空機燃料（avgas）参照・消費ヘルパー（未定義の戦術マップでは従来の fuel を使用）
  const hasAvgasField = (base) => typeof base?.avgas === 'number';
  const getBaseAvgas = (base) => (hasAvgasField(base) ? base.avgas : (base?.fuel || 0));
  function consumeBaseAvgas(base, amount) {
    if (!base || amount <= 0) return;
    if (hasAvgasField(base)) {
      base.avgas = Math.max(0, base.avgas - amount);
      global.SolomonLogistics?.syncBaseFuelTotal?.(base);
    } else {
      base.fuel = Math.max(0, (base.fuel || 0) - amount);
    }
  }

  function getOrdnanceFlightModifiers(aircraftKey, owner, torpedoMode, bombType, fState = null) {
    const sp = AIRCRAFT_TYPES[aircraftKey];
    if (!sp) return { rangeMul: 1.0, speedMul: 1.0, aaVulnMul: 1.0 };
    const techRangeMul = fState?.techBonuses?.airRangeMul || 1.0;
    const techSurvMul = fState?.techBonuses?.airSurvivabilityMul || 1.0;
    const survAaDiv = Math.max(0.75, 1 / Math.sqrt(techSurvMul));

    if (sp.canTorpedo && torpedoMode === 'torpedo') {
      const t = getActiveTorpedoSpec(owner, fState);
      return { rangeMul: (t.rangeMul || 0.92) * techRangeMul, speedMul: t.speedMul || 0.94, aaVulnMul: 1.12 * survAaDiv };
    }
    if (isStrikeAircraft(aircraftKey)) {
      const b = BOMB_PROFILES[global.SolomonConstants.SPEC_AXIS_FACTIONS.includes(owner) ? 'JP' : 'US']?.[bombType || 'gp'] || BOMB_PROFILES.JP.gp;
      return { rangeMul: (b.rangeMul || 1.0) * techRangeMul, speedMul: b.speedMul || 1.0, aaVulnMul: 0.96 * survAaDiv };
    }
    return { rangeMul: 1.0 * techRangeMul, speedMul: 1.0, aaVulnMul: 1.0 * survAaDiv };
  }

  // 初期搭載は就役・派遣時の航空隊で、艦級の搭載上限（実運用数）とは一致しない。
  // 上限を超える初期搭載は置かない（2026-12-25 判断7）。
  const INITIAL_SHIP_AIR = {
    hosho_cv: { a2n_90: 9, b2m_89: 9 },
    akagi_3deck_cv: { a2n_90: 18, d1a1_94: 18, b2m_89: 24 },
    kaga_3deck_cv: { a2n_90: 18, d1a1_94: 18, b2m_89: 24 },
    akagi_cv: { zero_21: 21, val_11: 18, kate_12: 27 },
    kaga_cv: { zero_21: 18, val_11: 27, kate_12: 27 },
    shokaku_cv: { zero_21: 27, val_11: 27, kate_12: 18 },
    taiho_cv: { a7m_reppu: 27, b7a_ryusei: 27, c6n_saiun: 6 },
    shinano_cv: { a7m_reppu: 24, b7a_ryusei: 21, c6n_saiun: 6 },
    unryu_cv: { zero_21: 24, val_11: 18, kate_12: 18 },
    ryujo_cv: { a2n_90: 18, d1a1_94: 9, b2m_89: 9 },
    chitose_cs: { alf_94: 8, e7k_95: 8 },
    fuso_bb: { e7k_95: 2 }, fuso_1944_bb: { f1m2_pete: 2 }, ise_bb: { e7k_95: 2 },
    kongo_bb: { e7k_95: 3 }, nagato_bb: { e7k_95: 3 }, yamato_bb: { f1m2_pete: 3, jake_0: 3 }, yamato_1944_bb: { f1m2_pete: 3, jake_0: 3 }, super_yamato_bb: { f1m2_pete: 3, jake_0: 3 },
    takao_ca: { alf_94: 3 }, takao_early_ca: { alf_94: 3 }, myoko_ca: { alf_94: 3 }, mogami_ca: { alf_94: 3 }, mogami_cl: { alf_94: 2 },
    tone_ca: { alf_94: 5 }, aoba_ca: { alf_94: 2 }, furutaka_ca: { alf_94: 2 },
    kuma_cl: { alf_94: 1 }, nagara_cl: { alf_94: 1 }, sendai_cl: { alf_94: 1 },
    i_boat_ss: { e14y_glenn: 1 }, i400_ss: { seiran_m6a: 3 },
    lexington_cv: { f4b_4: 18, sbu_1: 18 }, yorktown_cv: { f4b_4: 18, sbu_1: 18 }, wasp_cv: { f4b_4: 18, sbu_1: 18 },
    essex_cv: { f6f_3: 36, sb2c_helldiver: 36, tbf_1: 18 },
    midway_cv: { f6f_hellcat: 36, f4u_corsair: 24, sb2c_helldiver: 24, tbm_3: 16 },
    nc_bb: { os2u_3: 3 }, iowa_bb: { os2u_3: 3 },
    neworleans_ca: {}, portland_ca: {}, pensacola_ca: {}, desmoines_ca: { os2u_3: 4 },
    // 英蘭仏派遣艦艇の艦載機（1935年時点で存在する機種のみ初期艦へ載る）
    uk_hermes_cv: { uk_osprey: 9 }, uk_eagle_cv: { uk_osprey: 9 }, uk_illustrious_cv: { uk_fulmar_2: 15, uk_swordfish_2: 18 },
    uk_indomitable_cv: { uk_sea_hurricane: 12, uk_albacore_1: 12 },
    uk_implacable_cv: { uk_seafire_l3: 24, uk_firefly_1: 12, uk_avenger_2: 18 },
    uk_colossus_cv: { uk_seafire_l3: 12, uk_barracuda_2: 12 }, uk_unicorn_cv: { uk_swordfish_2: 12 },
    uk_attacker_cve: { uk_martlet_4: 12, uk_swordfish_2: 12 }, uk_ruler_cve: { uk_hellcat_2: 12, uk_avenger_2: 12 },
    uk_queen_elizabeth_bb: { uk_walrus: 1 }, uk_warspite_bb: { uk_walrus: 1 }, uk_revenge_bb: { uk_walrus: 1 }, uk_renown_bc: {}, uk_repulse_bc: { uk_walrus: 1 },
    uk_king_george_v_bb: { uk_walrus: 2 }, uk_nelson_bb: { uk_walrus: 1 },
    uk_county_kent_ca: { uk_walrus: 1 }, uk_county_london_ca: { uk_walrus: 1 }, uk_exeter_ca: { uk_walrus: 1 },
    uk_hawkins_ca: { uk_walrus: 1 }, uk_town_southampton_cl: { uk_walrus: 2 }, uk_fiji_cl: { uk_walrus: 1 },
    uk_leander_cl: { uk_walrus: 1 }, uk_arethusa_cl: { uk_walrus: 1 }, uk_swiftsure_cl: {},
    uk_emerald_cl: { uk_walrus: 1 },
    de_ruyter: { fokker_c11w: 1 }, java_class: {}, tromp_class: { fokker_c11w: 1 },
    pelikaan: { fokker_t4: 6 }, karel_doorman_qh1: { fairey_firefly_fr1: 12 },
    duguay_trouin_cl: { gl_832: 2 }, bougainville_aviso: { gl_832: 1 },
    dixmude_cve: { sbd5_fr: 12 }, arromanches_cv: { sbd5_fr: 12, seafire_mk3_fr: 12 }
  };

  // ソロモンショート初期配備（1942年8月24日06:00時点・出撃可能規模。
  // 2027-01-01初期配置同時是正）: R方面航空部隊の編成は8月28日、
  // レカタ前進基地は9月5日設置のため、レカタに組織的水上機配備はなく、
  // ショートランドも編成前の小規模残置に留める（二式水戦の前線運用は
  // 9月4日開始）。エスピリトゥサントのB-17は配属機数未確定で、
  // 出撃可能規模の一桁（6機）とする。2027-01-01ソロモンの残り: ラバウルは
  // 台南空零戦二一24＋二空零戦三二10（ブナ進出分を除く）、九九艦爆はブナ進出
  // 8機を除き4、陸攻はミルネ湾出撃分を除き32、飛行艇は残置規模5。
  // エスピリトゥサントPBYはVP-23配属10、F4FはF4F-3系の稼働12として扱う。
  const INITIAL_BASE_AIR = {
    rabaul: { zero_21: 24, zero_32: 10, val_11: 4, betty_11: 32, emily_2: 2, mavis_97: 3 },
    buin_shortland: { jake_0: 4, f1m2_pete: 4 },
    santa_isabel: {},
    tulagi: { pby_5: 8 },
    // P-400は8月22日に5機到着、残り9機は8月27日到着（2026-12-28再点検）
    guadalcanal: { f4f_4: 19, p400: 5, sbd_3: 12 },
    espiritu_santo: { b17_e: 6, pby_5: 10, f4f_3: 12 }
  };

  let flightSeq = 1;
  const nextFlightId = (originId) => `air_${originId || 'x'}_${Date.now().toString(36)}_${flightSeq++}`;
  const sumSquadrons = (sq) => Object.values(sq || {}).reduce((a, b) => a + b, 0);
  const vulnFactor = (tr, fState = null) => {
    const base = tr?.highFireRisk ? 1.36 : tr?.fragile ? 1.15 : tr?.rugged ? 0.76 : 1.0;
    const survMul = fState?.techBonuses?.airSurvivabilityMul || 1.0;
    return base / survMul;
  };

  function initAirMap(obj, table, key, seed = true) {
    if (!obj) return;
    // seed=false は参照経路用: airUnits 欠落時に初期配備を湧かせない（旧セーブ・参照での機数増殖防止）。
    // 初期配備の付与はシナリオ生成・クローン生成の経路（seed=true）だけに限定する。
    if (!obj.airUnits || typeof obj.airUnits !== 'object') { obj.airUnits = {}; if (seed) Object.entries(table[key] || {}).forEach(([k, cnt]) => { if (cnt > 0) obj.airUnits[k] = cnt; }); }
    if (!obj.ordnanceState) obj.ordnanceState = { mode: 'torpedo', rearmTurnsLeft: 0 };
  }
  // 外国艦が日本艦級を代理使用する場合に日本機（九四式水偵等）が載らないよう所有者で正規化する。
  // 史実に近い艦載水偵がある陣営のみ代替し、飛行艇しかない陣営は無理に載せず除去する。
  const SHIP_SEAPLANE_SUBSTITUTE = { US: 'os2u_3', UK: 'seagull_v', AU: 'seagull_v' };
  function normalizeShipAirForOwner(sh, owner) {
    if (!sh || !owner || !sh.airUnits) return sh;
    Object.entries(sh.airUnits).forEach(([k, cnt]) => {
      if (!(cnt > 0)) { delete sh.airUnits[k]; return; }
      const spec = AIRCRAFT_TYPES[k];
      if (!spec) { delete sh.airUnits[k]; return; }
      const owners = spec.owners || [spec.owner];
      if (owners.includes(owner)) return;
      delete sh.airUnits[k];
      const sub = spec.isSeaplane ? SHIP_SEAPLANE_SUBSTITUTE[owner] : null;
      if (sub) sh.airUnits[sub] = (sh.airUnits[sub] || 0) + cnt;
    });
    // 修理中機も所有者整合を取る（外国機種が修理完了後に湧かないように）
    if (Array.isArray(sh.airRepairQueue)) {
      const kept = [];
      sh.airRepairQueue.forEach((e) => {
        // 他所有機（同盟艦へ着陸した損傷機）は機種所有者が艦隊と違っても
        // 保持する。所有者整合で消すと項目12の所有者保持が崩れる
        // （監査2027-01-01。セーブ読込でも踏んでいた）。
        if (e?.owner && e.owner !== owner) { if (e.count > 0) kept.push(e); return; }
        const spec = AIRCRAFT_TYPES[e?.key];
        if (!spec || !(e.count > 0)) return;
        const owners = spec.owners || [spec.owner];
        if (owners.includes(owner)) { kept.push(e); return; }
        const sub = spec.isSeaplane ? SHIP_SEAPLANE_SUBSTITUTE[owner] : null;
        if (sub) kept.push({ ...e, key: sub });
      });
      if (kept.length) sh.airRepairQueue = kept; else delete sh.airRepairQueue;
    }
    return sh;
  }
  const initShipAirUnits = (sh, owner = null, seed = true) => { initAirMap(sh, INITIAL_SHIP_AIR, sh?.classKey, seed); return normalizeShipAirForOwner(sh, owner || sh?.owner); };
  const initBaseAirUnits = (b, seed = true) => initAirMap(b, INITIAL_BASE_AIR, b?.id, seed);

  function ensureUnitOrdnance(sourceType, unit) {
    if (!unit) return { mode: 'torpedo', rearmTurnsLeft: 0, capRatio: 0.5 };
    if (sourceType === 'base') initBaseAirUnits(unit, false);
    if (!unit.ordnanceState || typeof unit.ordnanceState !== 'object'
      || Array.isArray(unit.ordnanceState)) {
      unit.ordnanceState = { mode: 'torpedo', rearmTurnsLeft: 0 };
    }
    // NaN・範囲外の直掩配分率は初期値へ戻す（再監査2027-01-01。
    // typeof NaN は number のため素通りし留保・迎撃数がNaN化していた）。
    if (!Number.isFinite(unit.ordnanceState.capRatio)) {
      unit.ordnanceState.capRatio = global.SolomonConstants.SPEC_AXIS_FACTIONS.includes(unit.owner) ? 0.5 : 0.6;
    }
    unit.ordnanceState.capRatio = Math.max(0, Math.min(1, unit.ordnanceState.capRatio));
    return unit.ordnanceState;
  }

  function getCapAndEscortAllocation(sourceType, unit, airborneEscortCount = 0) {
    const ord = ensureUnitOrdnance(sourceType, unit), ready = getReadyAirMap(sourceType, unit, false);
    const totalFighters = Object.keys(ready).filter((k) => (ready[k] || 0) > 0 && isEscortFighter(k)).reduce((a, k) => a + ready[k], 0);
    // 直掩留保は「飛行中護衛＋残存戦闘機」の総数基準にする。残存だけで
    // 再計算すると第2波・複数波で直掩分まで護衛へ転用され、空母・基地が
    // 無防備になる（監査2026-12-29）。
    const airborne = Math.max(0, Math.min(200, Math.floor(Number(airborneEscortCount) || 0)));
    const capRatio = Math.max(0, Math.min(1, ord.capRatio));
    const capReserved = Math.round((totalFighters + airborne) * capRatio);
    return { capRatio, capPct: Math.round(capRatio * 100), escortPct: Math.round((1 - capRatio) * 100), totalFighters, airborneEscort: airborne, capReserved, escortAvail: Math.max(0, totalFighters - capReserved) };
  }

  // 同一発進元から飛行中の護衛戦闘機数（直掩留保の総数基準に使う）。
  function countAirborneEscort(flights, sourceType, unitId) {
    return (flights || []).filter((fl) => fl && fl.originType === sourceType && fl.originId === unitId && fl.mission === 'strike')
      .reduce((a, fl) => a + Object.entries(fl.squadrons || {})
        .reduce((x, [k, c]) => x + (c > 0 && isEscortFighter(k) ? c : 0), 0), 0);
  }

  const hasTorpedoCapableAircraft = (sourceType, unit) => Object.entries(getReadyAirMap(sourceType, unit, true)).some(([k, v]) => v > 0 && isTorpedoCapable(k));

  function startOrdnanceConversion(sourceType, unit) {
    const ord = ensureUnitOrdnance(sourceType, unit);
    if (!hasTorpedoCapableAircraft(sourceType, unit)) return { ok: false, reason: '雷爆転換の対象機（艦攻・陸攻・晴嵐）が配備されていません。' };
    if (ord.rearmTurnsLeft > 0) return { ok: false, reason: '現在すでに兵装転換作業中です（次ターン完了）。' };
    if (sourceType === 'base') {
      if ((unit.ammo || 0) < 15) return { ok: false, reason: '基地の弾薬備蓄が不足しているため兵装転換できません（必要弾薬15）。' };
      unit.ammo = Math.max(0, unit.ammo - 15);
    } else if ((unit.ammoPct ?? 100) < 10) return { ok: false, reason: '艦隊の弾薬残量が不足しているため兵装転換できません。' };
    ord.mode = ord.mode === 'torpedo' ? 'bomb' : 'torpedo'; ord.rearmTurnsLeft = 1;
    return { ok: true, nextMode: ord.mode, label: ord.mode === 'torpedo' ? '雷装（航空魚雷）' : '爆装（大型爆弾）' };
  }

  function advanceOrdnanceConversionTurn(fleets, bases, playerSide = 'JP') {
    const logs = [];
    [...(fleets || []), ...(bases || [])].forEach((u) => {
      if (u?.ordnanceState?.rearmTurnsLeft > 0 && --u.ordnanceState.rearmTurnsLeft === 0 && u.owner === playerSide) {
        logs.push(`【兵装転換完了】${u.short}の攻撃機（艦攻・陸攻・晴嵐）が「${u.ordnanceState.mode === 'torpedo' ? '雷装（航空魚雷）' : '爆装（大型爆弾）'}」への転換を完了しました。`);
      }
    });
    return logs;
  }

  function getReadyAirMap(sourceType, unit, includeRearming = false) {
    const out = {};
    if (!unit) return out;
    const isRearming = !includeRearming && ensureUnitOrdnance(sourceType, unit).rearmTurnsLeft > 0;
    if (sourceType === 'base') {
      initBaseAirUnits(unit, false);
      const rwDmg = unit.airType === 'airfield' ? (unit.runwayDamage || 0) : 0;
      if (rwDmg >= 90) return out;
      const foodMul = (unit.food ?? 100) <= 0 ? 0.5 : 1.0;
      if (rwDmg >= 80) {
        let fighterBudget = 8;
        Object.entries(unit.airUnits || {}).forEach(([k, v]) => {
          if (v > 0 && isEscortFighter(k) && fighterBudget > 0) { const avail = Math.min(v, fighterBudget, foodMul < 1.0 ? Math.max(1, Math.floor(v * foodMul)) : v); if (avail > 0) { out[k] = avail; fighterBudget -= avail; } }
        });
        return out;
      }
      Object.entries(unit.airUnits || {}).forEach(([k, v]) => {
        if (v <= 0 || (isRearming && isTorpedoCapable(k))) return;
        if ((unit.runwayLength||9999)<1350 && AIRCRAFT_TYPES[k]?.isLarge) return;
        if (rwDmg >= 50) { if (!AIRCRAFT_TYPES[k]?.isLarge) out[k] = isEscortFighter(k) ? (foodMul < 1.0 ? Math.max(1, Math.floor(v * foodMul)) : v) : Math.max(1, Math.floor(v * 0.5 * foodMul)); return; }
        out[k] = foodMul < 1.0 ? Math.max(1, Math.floor(v * foodMul)) : v;
      });
      const totalReady=Object.values(out).reduce((a,v)=>a+v,0);
      const readiness=global.SolomonHistorical?.airReadiness?.(null,unit.owner,totalReady)??1;
      // 稼働率>1でも在庫を超える稼働機は生まれない（質の補正であり機数の水増しではない）
      Object.keys(out).forEach(k=>{out[k]=Math.min(out[k],Math.max(out[k]>0?1:0,Math.floor(out[k]*readiness)));});
      return out;
    }
    const shipApi = global.SolomonShips;
    (unit.ships || []).forEach((sh) => {
      if (sh.sunk) return;
      initShipAirUnits(sh, unit.owner, false);
      if (shipApi && !shipApi.getShipEffectiveStats(sh).canOperateAircraft) return;
      Object.entries(sh.airUnits || {}).forEach(([k, v]) => { if (v > 0 && !(isRearming && isTorpedoCapable(k))) out[k] = (out[k] || 0) + v; });
    });
    return out;
  }

  function getAirStatusBreakdown(sourceType, unit, parentFleet = null) {
    const loadedMap = {}, readyMap = getReadyAirMap(sourceType, unit, false);
    const shipApi = global.SolomonShips;
    let cap = 0;

    if (!unit) return { cap: 0, loadedMap, loadedTotal: 0, readyMap, readyTotal: 0, repairTotal: 0 };
    let repairTotal = 0;
    const addQueue = (holder) => { (Array.isArray(holder?.airRepairQueue) ? holder.airRepairQueue : []).forEach((e) => { if (e?.key && e.count > 0) { loadedMap[e.key] = (loadedMap[e.key] || 0) + e.count; repairTotal += e.count; } }); }; // 保有=稼働+修理中

    if (sourceType === 'base') {
      initBaseAirUnits(unit, false);
      Object.entries(unit.airUnits || {}).forEach(([k, v]) => { if (v > 0) loadedMap[k] = (loadedMap[k] || 0) + v; });
      addQueue(unit);
      cap = (unit.airbaseLv || 0) * (unit.airType === 'airfield' ? 24 : unit.airType === 'seaplane' ? 12 : 0);
    } else if (sourceType === 'ship') {
      initShipAirUnits(unit, parentFleet?.owner || unit.owner, false);
      Object.entries(unit.airUnits || {}).forEach(([k, v]) => { if (v > 0) loadedMap[k] = (loadedMap[k] || 0) + v; });
      addQueue(unit);
      const st = shipApi ? shipApi.getShipEffectiveStats(unit) : null;
      cap = st ? (st.airCap || 0) : (shipApi?.SHIP_CLASSES[unit.classKey]?.airCap || 0);
      const isRearming = (parentFleet?.ordnanceState?.rearmTurnsLeft || unit?.ordnanceState?.rearmTurnsLeft || 0) > 0;
      if (!st || st.canOperateAircraft) {
        Object.entries(unit.airUnits || {}).forEach(([k, v]) => {
          if (v > 0 && !(isRearming && isTorpedoCapable(k))) readyMap[k] = v;
        }); // 稼働機のみ（修理中機は含めない）
      }
    } else {
      (unit.ships || []).forEach((sh) => {
        if (sh.sunk) return;
        initShipAirUnits(sh, unit.owner, false);
        const st = shipApi ? shipApi.getShipEffectiveStats(sh) : null;
        cap += st ? (st.airCap || 0) : (shipApi?.SHIP_CLASSES[sh.classKey]?.airCap || 0);
        Object.entries(sh.airUnits || {}).forEach(([k, v]) => { if (v > 0) loadedMap[k] = (loadedMap[k] || 0) + v; });
        addQueue(sh);
      });
    }

    return { cap, loadedMap, loadedTotal: sumSquadrons(loadedMap), readyMap, readyTotal: sumSquadrons(readyMap), repairTotal };
  }

  function pickPlanesFromPool(readyMap, poolKeys, count) {
    const temp = { ...readyMap }, picked = [];
    for (let i = 0; i < count; i++) { const k = poolKeys.find((key) => (temp[key] || 0) > 0); if (!k) break; picked.push(k); temp[k] -= 1; }
    return picked;
  }

  function getReconCapability(sourceType, unit, desiredLines = 3, factions = null) {
    const ready = getReadyAirMap(sourceType, unit, false);
    // 全408型を走査せず、実際に在庫のある機種だけを優先順位で並べる（結果は従来と同一）
    const readyKeys = Object.keys(ready).filter((k) => ready[k] > 0);
    const dedKeys = readyKeys.filter((k) => isDedicatedRecon(k))
      .sort((a, b) => (AIRCRAFT_TYPES[a]?.reconPriority || 99) - (AIRCRAFT_TYPES[b]?.reconPriority || 99));
    const fbKeys = readyKeys.filter((k) => !isDedicatedRecon(k))
      .sort((a, b) => (AIRCRAFT_TYPES[a]?.reconFallbackOrder || 99) - (AIRCRAFT_TYPES[b]?.reconFallbackOrder || 99));
    const dedicatedPlanes = dedKeys.reduce((a, k) => a + (ready[k] || 0), 0), fallbackPlanes = fbKeys.reduce((a, k) => a + (ready[k] || 0), 0);
    const useDedicated = dedicatedPlanes > 0, availablePlanes = useDedicated ? dedicatedPlanes : fallbackPlanes;
    // 偵察ドクトリン: 基礎5線＋陣営/解放ボーナス（米艦上機中心・戦訓・哨戒拡充）。
    // 日本の水上偵察機艦隊索敵は、水偵搭載艦を含む艦隊で上限+1。
    const rd = factions?.[unit?.owner]?.reconDoctrine || null;
    const seaplanePlanes = dedKeys.filter((k) => AIRCRAFT_TYPES[k]?.isSeaplane).reduce((a, k) => a + (ready[k] || 0), 0);
    const floatBonus = (sourceType === 'fleet' && rd?.floatplaneSearch && seaplanePlanes > 0) ? 1 : 0;
    const lineCap = Math.min(8, 5 + (rd?.maxLinesBonus || 0) + floatBonus);
    const maxLines = Math.min(lineCap, availablePlanes);
    const picked = pickPlanesFromPool(ready, useDedicated ? dedKeys : fbKeys, Math.max(1, Math.min(maxLines, desiredLines || 1)));
    const techRangeMul = factions?.[unit?.owner]?.techBonuses?.airRangeMul || 1.0;
    return {
      maxLines, lineCap, reconDoctrine: rd, twoStageSearch: Boolean(rd?.twoStageSearch), nightRecon: Boolean(rd?.nightRecon),
      dedicatedPlanes, fallbackPlanes, useDedicated, availablePlanes,
      primaryKey: picked[0] || null, primarySpec: picked[0] ? AIRCRAFT_TYPES[picked[0]] : null,
      maxRangeNm: Math.round((picked.length ? Math.min(...picked.map((k) => AIRCRAFT_TYPES[k]?.rangeNm || 380)) : 380) * techRangeMul),
      reconWidthNm: picked.length ? Math.min(...picked.map((k) => AIRCRAFT_TYPES[k]?.reconWidthNm || 18)) : 18
    };
  }

  // 天候第2段階: 発進元（基地・艦隊）の荒天で出撃効率が落ちる。
  // 索敵線数は減らさない（航空索敵幅の低下と二重計上しない）。
  // 気候の個性（夏季の霧・冬季の極寒）は天候の出撃倍率と掛け算せず
  // 小さい方だけを取る（二重計上回避）。艦隊IDは個性表に無いため無効。
  const sortieMulAt = (unit) => Math.max(0.1, Math.min(1,
    global.SolomonWeather?.getWeatherAt?.(unit?.lat, unit?.lon)?.sortieMul ?? 1,
    global.SolomonLogistics?.getBaseClimateTrait?.(unit)?.sortieMul ?? 1));
  const scaleSortieCap = (cap, mul) => cap > 0 ? Math.max(1, Math.floor(cap * mul)) : cap;

  // 航続距離を意識した攻撃配分（AI戦力発揮第3段階2026-12-29）:
  // 標準編隊は短航続の攻撃機・護衛まで含めた最小航続距離で頭打ちになるため、
  // ラバウル陸攻（850nm）が九九艦爆（420nm）・零戦護衛（550nm）に引きずられ
  // ヘンダーソン（約565nm）へ届かなかった。目標距離（targetRangeNm）が
  // 標準半径を超える場合は、届く機種だけで編隊を組み直す。護衛が届かなければ
  // 護衛なし長距離攻撃になり、代償は既存の迎撃・対空処理で受ける。
  // 長距離護衛: 航続500nm以上の戦闘機（零戦・隼・P-38等、増槽前提の設計）は
  // 護衛任務に限り行動半径×1.15まで護衛できる（史実の零戦ラバウル〜
  // ガダルカナル長距離護衛）。代償として延伸護衛の迎撃対抗力は0.8倍、
  // 長距離編隊の燃料消費は1.35倍。直掩・戦闘機のみ編隊には延伸を適用しない。
  const LONG_ESCORT_MIN_RANGE_NM = 500, LONG_ESCORT_RANGE_MUL = 1.15;
  const isLongEscortFighter = (k) => isEscortFighter(k)
    && (AIRCRAFT_TYPES[k]?.rangeNm || 0) >= LONG_ESCORT_MIN_RANGE_NM;
  function buildStrikeWavePreview(sourceType, unit, strikeOrdnance = null, factions = null) {
    const ord = ensureUnitOrdnance(sourceType, unit), ready = getReadyAirMap(sourceType, unit, false), sq = {};
    const shipApi = global.SolomonShips, isFighterOnly = strikeOrdnance?.waveType === 'fighter_only';
    const bombType = strikeOrdnance?.bombType === 'ap' ? 'ap' : 'gp';
    // 兵装転換後の編成を先読みする評価（AIゲート・常設命令）では、転換先の
    // 兵装で航続を測る。未指定なら現在の兵装どおり（監査2026-12-29）。
    const torpedoMode = strikeOrdnance?.torpedoMode === 'torpedo' ? 'torpedo'
      : strikeOrdnance?.torpedoMode === 'bomb' ? 'bomb'
        : ord.mode === 'torpedo' ? 'torpedo' : 'bomb';
    const fState = factions?.[unit.owner] || null;
    const targetRangeNm = Number.isFinite(strikeOrdnance?.targetRangeNm) && strikeOrdnance.targetRangeNm > 0
      ? strikeOrdnance.targetRangeNm : 0;
    // 機種ごとの実効行動半径。増槽延伸は目標距離を指定した長距離編隊の
    // 組み直しでのみ効かせる。標準編隊（目標未指定）の行動半径へ常時混ぜると、
    // 護衛が律速する編隊で延伸分が「標準」扱いになり、燃料増・対抗力低下・
    // AIゲートを迂回してしまう（監査2026-12-29）。
    const effRangeOf = (k) => Math.round((AIRCRAFT_TYPES[k]?.rangeNm || 380)
      * getOrdnanceFlightModifiers(k, unit.owner, torpedoMode, bombType, fState).rangeMul
      * (!isFighterOnly && targetRangeNm && isLongEscortFighter(k) ? LONG_ESCORT_RANGE_MUL : 1));
    const rawRangeOf = (k) => Math.round((AIRCRAFT_TYPES[k]?.rangeNm || 380)
      * getOrdnanceFlightModifiers(k, unit.owner, torpedoMode, bombType, fState).rangeMul);
    const reachesTarget = (k) => !targetRangeNm || effRangeOf(k) >= targetRangeNm;

    // 攻撃枠と護衛枠で同じ残量を共有する。戦闘爆撃機（攻撃・護衛の両該当機種）を
    // 両枠へ二重割当すると発進機数が在庫を超え、帰還のたびに機体が増殖するため。
    const remaining = { ...ready };
    const allocateGroup = (pred, capLimit) => {
      let total = 0;
      const keys = Object.keys(remaining).filter((k) => (remaining[k] || 0) > 0 && pred(k)).sort((a, b) => remaining[a] - remaining[b]);
      keys.forEach((k, idx) => { const t = Math.min(remaining[k], Math.ceil((capLimit - total) / (keys.length - idx))); if (t > 0) { sq[k] = (sq[k] || 0) + t; remaining[k] -= t; total += t; } });
      return total;
    };

    const sortieMul = sortieMulAt(unit);
    let strikeCount = 0, fCount = 0;
    if (isFighterOnly) {
      strikeCount = fCount = allocateGroup(isEscortFighter,
        scaleSortieCap(Math.min(24, getCapAndEscortAllocation(sourceType, unit, strikeOrdnance?.airborneEscortCount).escortAvail), sortieMul));
    } else {
      // 出撃枠（第5段階2026-12-29）: 空母の1波は搭載機の約4割強を
      // 出せた（翔鶴・瑞鶴第1波54機）。従来×0.34・最大48機では
      // 大型空母2隻編成の波が痩せていたため×0.42・最大60機へ。
      const rawCap = sourceType === 'fleet' ? Math.round((unit.ships || []).filter((sh) => !sh.sunk).reduce((a, sh) => { const st = shipApi?.getShipEffectiveStats(sh); return a + (st?.canOperateAircraft ? Math.max(0, st.airCap || 0) : 0); }, 0) * 0.42) : (unit.airbaseLv || 1) * 6;
      const maxStrikeCap = sourceType === 'fleet' ? (unit.type === 'SS' ? Math.max(3, rawCap) : Math.max(12, Math.min(60, rawCap))) : Math.max(12, Math.min(30, rawCap));
      strikeCount = allocateGroup((k) => isStrikeAircraft(k) && reachesTarget(k), scaleSortieCap(maxStrikeCap, sortieMul));
      fCount = strikeCount > 0 ? allocateGroup((k) => isEscortFighter(k) && reachesTarget(k),
        scaleSortieCap(Math.min(24, getCapAndEscortAllocation(sourceType, unit, strikeOrdnance?.airborneEscortCount).escortAvail), sortieMul)) : 0;
    }

    const keys = Object.keys(sq);
    const minSpeed = keys.length ? Math.min(...keys.map((k) => Math.round((AIRCRAFT_TYPES[k]?.speedKt || 140) * getOrdnanceFlightModifiers(k, unit.owner, torpedoMode, bombType, fState).speedMul))) : 0;
    const rawMinRange = keys.length ? Math.min(...keys.map(effRangeOf)) : 0;
    // 脆弱な攻撃機（防弾・防漏なし）の機数。AIが護衛なし長距離攻撃を
    // 避ける判断材料（史実では迎撃されると壊滅的損耗）。
    const fragileStrikeCount = Object.entries(sq).reduce((a, [k, c]) => {
      const tr = AIRCRAFT_TYPES[k]?.traits || {};
      return a + (c > 0 && isStrikeAircraft(k) && (tr.fragile || tr.highFireRisk) ? c : 0);
    }, 0);
    // 延伸護衛を使っているか（目標が護衛の素の行動半径を超える場合）。
    const escortExtended = Boolean(targetRangeNm) && Object.entries(sq)
      .some(([k, c]) => c > 0 && isLongEscortFighter(k) && rawRangeOf(k) < targetRangeNm);
    return { sq, strikeCount, fCount, isFighterOnly, bombType, torpedoMode, fState, minSpeed, sortieMul, targetRangeNm, fragileStrikeCount, escortExtended, minRange: isFighterOnly ? Math.round(rawMinRange * 0.85) : rawMinRange };
  }

  function getStrikeCapability(sourceType, unit, strikeOrdnance = null, factions = null) {
    if (!unit) return { canStrike: false, isFighterOnly: false, maxRangeNm: 0, longRangeNm: 0, speedKt: 0, totalPlanes: 0, strikeCount: 0, escortCount: 0, summary: '' };
    const w = buildStrikeWavePreview(sourceType, unit, strikeOrdnance, factions);
    // 長距離半径: 届く攻撃機だけで組み直した場合に、少なくとも4機
    // （在庫がそれ未満なら全機）で届く最大距離。1機だけの遠方目標へ
    // AIが飛びつかないための下限で、目標選定の上限に使う。
    let longRangeNm = w.minRange, longWave = null, absoluteRangeNm = w.minRange;
    if (!w.isFighterOnly && w.strikeCount > 0 && !strikeOrdnance?.targetRangeNm) {
      const ready = getReadyAirMap(sourceType, unit, false);
      const ord = ensureUnitOrdnance(sourceType, unit);
      const bombType = strikeOrdnance?.bombType === 'ap' ? 'ap' : 'gp';
      const torpedoMode = strikeOrdnance?.torpedoMode === 'torpedo' ? 'torpedo'
        : strikeOrdnance?.torpedoMode === 'bomb' ? 'bomb'
          : ord.mode === 'torpedo' ? 'torpedo' : 'bomb';
      const fState = factions?.[unit.owner] || null;
      const strikeRanges = [];
      Object.entries(ready).forEach(([k, c]) => {
        if (!(c > 0) || !isStrikeAircraft(k)) return;
        const r = Math.round((AIRCRAFT_TYPES[k]?.rangeNm || 380)
          * getOrdnanceFlightModifiers(k, unit.owner, torpedoMode, bombType, fState).rangeMul);
        for (let i = 0; i < c; i++) strikeRanges.push(r);
      });
      strikeRanges.sort((a, b) => b - a);
      if (strikeRanges.length) {
        absoluteRangeNm = Math.max(w.minRange, strikeRanges[0]);
        longRangeNm = Math.max(w.minRange, strikeRanges[Math.min(4, strikeRanges.length) - 1]);
        if (longRangeNm > w.minRange) {
          longWave = buildStrikeWavePreview(sourceType, unit,
            { ...(strikeOrdnance || {}), targetRangeNm: longRangeNm }, factions);
          if (!longWave.strikeCount) { longRangeNm = w.minRange; longWave = null; }
        }
      }
    }
    return { canStrike: w.strikeCount > 0, isFighterOnly: w.isFighterOnly, maxRangeNm: w.minRange, longRangeNm, absoluteRangeNm, longRangeSummary: longWave?.strikeCount ? formatAirSummary(longWave.sq) : '', longRangeStrikeCount: longWave?.strikeCount || 0, longRangeEscortCount: longWave?.fCount || 0, longRangeFragileStrikeCount: longWave?.fragileStrikeCount || 0, speedKt: w.minSpeed, totalPlanes: sumSquadrons(w.sq), strikeCount: w.strikeCount, escortCount: w.fCount, fragileStrikeCount: w.fragileStrikeCount, sortieMul: w.sortieMul, summary: w.strikeCount > 0 ? formatAirSummary(w.sq) : '' };
  }

  const formatAirSummary = (airMap) => { const e = Object.entries(airMap || {}).filter(([, c]) => c > 0); return e.length ? e.map(([k, c]) => `${AIRCRAFT_TYPES[k]?.short || k} ${c}機`).join('・') : '稼働機なし'; };
  const activeAirKeys = (fl) => Object.keys(fl?.squadrons || {}).filter((k) => fl.squadrons[k] > 0);
  const getFlightReconPower = (fl) => { const ks = activeAirKeys(fl); return ks.length ? Math.max(...ks.map((k) => AIRCRAFT_TYPES[k]?.reconPower || 4)) : 4; };
  const getFlightReconWidthNm = (fl, phase = 'day') => {
    const ks = activeAirKeys(fl), baseW = ks.length ? Math.max(...ks.map((k) => AIRCRAFT_TYPES[k]?.reconWidthNm || 18)) : 18;
    const traitMul = ks.length ? Math.max(...ks.map((k) => { const tr = AIRCRAFT_TYPES[k]?.traits || {}; return phase === 'night' ? (tr.nightReconBonus || 1.0) : phase === 'twilight' ? (tr.twilightReconBonus || tr.nightReconBonus || 1.0) : 1.0; })) : 1.0;
    const wxMul = global.SolomonWeather?.getWeatherAt?.(fl?.lat, fl?.lon)?.airMul ?? 1; // 台風・モンスーン下では索敵幅が狭まる
    return Math.max(8, Math.round(baseW * (phase === 'night' ? 0.35 : phase === 'twilight' ? 0.70 : 1.0) * traitMul * wxMul));
  };

  function formatStrikeOrdnanceLabel(squadrons, owner, torpedoMode, bombType, fState = null, waveType = 'standard') {
    if (waveType === 'fighter_only') return '低空機銃掃射・制空戦';
    const keys = activeAirKeys({ squadrons }), baseOwner = global.SolomonConstants.SPEC_AXIS_FACTIONS.includes(owner) ? 'JP' : 'US';
    const bombSpec = BOMB_PROFILES[baseOwner]?.[bombType || 'gp'] || BOMB_PROFILES.JP.gp;
    if (keys.some(isTorpedoCapable) && torpedoMode === 'torpedo') {
      const torpSpec = getActiveTorpedoSpec(owner, fState);
      return keys.some((k) => isStrikeAircraft(k) && !isTorpedoCapable(k)) ? `${torpSpec.short}＋${bombSpec.label}` : torpSpec.name;
    }
    return bombSpec.label;
  }

  // === 艦載機・空戦帰還機の損傷第2段階（案A2） ===
  // 損傷帰還機は編隊の damagedSquadrons に載せて帰投し、着陸先の
  // 修理キューへ入る。攻撃力・直掩には数えない。
  const damagedSumOf = (fl) => sumSquadrons(fl?.damagedSquadrons);
  // 機数配分（参加機・損失判定）を在庫比の最大剰余法で割り当てる。
  // 機種順の貪欲割り当てで先頭機種へ損失が集中しないようにする。
  function allocateAirCountByWeight(total, weights) {
    const out = {};
    const entries = Object.entries(weights || {}).filter(([, v]) => v > 0);
    const weightTotal = entries.reduce((a, [, v]) => a + v, 0);
    let remaining = Math.max(0, Math.floor(Number(total)) || 0);
    if (!remaining || !weightTotal) return out;
    const ranked = entries.map(([k, v]) => {
      const exact = remaining * v / weightTotal;
      return { k, base: Math.min(v, Math.floor(exact)), frac: exact - Math.floor(exact), cap: v };
    });
    ranked.forEach((r) => { if (r.base > 0) out[r.k] = r.base; remaining -= r.base; });
    ranked.sort((a, b) => b.frac - a.frac);
    for (const r of ranked) {
      if (remaining <= 0) break;
      const add = Math.min(remaining, r.cap - (out[r.k] || 0));
      if (add > 0) { out[r.k] = (out[r.k] || 0) + add; remaining -= add; }
    }
    return out;
  }
  const isFriendlyToPlayer = (owner, playerSide) => Boolean(playerSide)
    && (owner === playerSide || global.SolomonLogistics?.isAlliedFaction?.(owner, playerSide));
  // 自軍・同盟は撃破・廃棄・損傷を正確表示。敵は概数＋損傷の有無までで
  // 廃棄機数は足さない（真値漏れ防止。2026-12-28 廃棄枠）。
  // 主語から述語までを一括で整形する（2026-12-28 戦況報告精査）。
  // 従来は「数機・損傷機もある模様」へ後から「撃墜と報告」を接いだため
  // 「模様撃墜」と文がねじれ、ゼロ件でも「なし撃墜」「0機喪失」になった。
  // 自軍・同盟は正確な内訳、敵は概数申告＋損傷の有無まで（廃棄は足さない）。
  function formatAirLossClause(subject, killed, damaged, friendly, scrapped = 0, claimOpts = null, _enemyVerb = '撃墜') {
    const k = Math.max(0, Math.floor(Number(killed)) || 0);
    const d = Math.max(0, Math.floor(Number(damaged)) || 0);
    const s = Math.max(0, Math.floor(Number(scrapped)) || 0);
    if (friendly) {
      if (!k && !d && !s) return `${subject}に損失はなかった`;
      const parts = [];
      if (k) parts.push(`${k}機を喪失`);
      if (s) parts.push(`廃棄${s}機`);
      if (d) parts.push(`損傷${d}機`);
      return `${subject}は${parts.join('・')}`;
    }
    if (!k && !d && !s) return `${subject}の損失は確認されなかった`;
    if (!k) return `${subject}に損傷機もある模様（喪失は未確認）`;
    const claim = global.SolomonLogistics?.approxAirLossText?.(k, claimOpts) || '数機';
    return `${subject}は${claim}を喪失したと推定${d + s > 0 ? '。損傷機もある模様' : ''}`;
  }
  function addDamagedToFlight(flight, damagedByKey) {
    if (!flight) return 0;
    if (!flight.damagedSquadrons || typeof flight.damagedSquadrons !== 'object') flight.damagedSquadrons = {};
    let total = 0;
    Object.entries(damagedByKey || {}).forEach(([k, v]) => {
      if (!Object.hasOwn(AIRCRAFT_TYPES, k)) return;
      const rawN = Number(v);
      const n = Number.isFinite(rawN) ? Math.min(2000, Math.max(0, Math.floor(rawN))) : 0;
      if (n > 0) { flight.damagedSquadrons[k] = Math.min(2000, (flight.damagedSquadrons[k] || 0) + n); total += n; }
    });
    return total;
  }
  // 直掩・防空側の損失（機数）を撃破／損傷へ分け、損傷機は発進元の
  // 修理キューへ移す。艦隊では搭載機数の多い艦から均して差し引く
  // （consumeAirFromSource の艦順バイアスを引き継がない）。
  function applyAirCombatDamageToSource(sourceType, unit, lossMap, participantMap = null) {
    const logistics = global.SolomonLogistics, shipApi = global.SolomonShips;
    const result = { killed: 0, damaged: 0, scrapped: 0, killedByKey: {}, damagedByKey: {}, scrappedByKey: {} };
    if (!unit || !logistics?.splitAirCombatLossCount) return result;
    Object.entries(lossMap || {}).forEach(([k, lossRaw]) => {
      const loss = Math.max(0, Math.floor(Number(lossRaw)) || 0);
      if (!loss || !Object.hasOwn(AIRCRAFT_TYPES, k)) return;
      const participantsRaw = participantMap ? Number(participantMap[k]) : NaN;
      if (sourceType === 'base') {
        initBaseAirUnits(unit, false);
        const avail = Math.max(0, Math.floor(Number(unit.airUnits[k])) || 0);
        const participants = Number.isFinite(participantsRaw) ? Math.max(0, Math.floor(participantsRaw)) : avail;
        const split = logistics.splitAirCombatLossCount(loss, avail, rngRandom, participants);
        // キューへ入れられなかった損傷機は稼働機へ残し、無言で消さない。
        const enq = split.damaged > 0
          ? logistics.enqueueAirRepairDamage(unit, { [k]: split.damaged }, 'base', rngRandom, { owner: unit.owner })
          : { damaged: 0 };
        const actualDamaged = enq.damaged || 0;
        const actualScrapped = enq.scrapped || 0;
        const total = split.killed + actualDamaged + actualScrapped;
        if (total > 0) unit.airUnits[k] = Math.max(0, avail - total);
        result.killed += split.killed; result.damaged += actualDamaged; result.scrapped += actualScrapped;
        if (split.killed) result.killedByKey[k] = split.killed;
        if (actualDamaged) result.damagedByKey[k] = actualDamaged;
        if (actualScrapped) result.scrappedByKey[k] = actualScrapped;
        return;
      }
      const ships = (unit.ships || []).filter((sh) => !sh.sunk && (!shipApi || shipApi.getShipEffectiveStats(sh).canOperateAircraft));
      ships.forEach((sh) => initShipAirUnits(sh, unit.owner, false));
      const avail = ships.reduce((a, sh) => a + Math.max(0, Math.floor(Number(sh.airUnits?.[k])) || 0), 0);
      const participants = Number.isFinite(participantsRaw) ? Math.max(0, Math.floor(participantsRaw)) : avail;
      const split = logistics.splitAirCombatLossCount(loss, avail, rngRandom, participants);
      let actualDamaged = 0, actualScrapped = 0;
      // 損傷機は搭載機数の多い艦から均してキューへ。廃棄判定（15%）に
      // 当たった機は帰還したが修理不能として保有から外す。1艦でキュー上限に
      // 当たったら同機種を持つ他艦を試し、それでも入らなければ稼働機へ残す。
      for (let i = 0; i < split.damaged; i++) {
        // キューに空きのある艦だけを候補にする。満杯艦で拒否されるたびに
        // 重症度を再抽選すると廃棄抽選が複数回になる（監査2026-12-28）。
        const candidates = ships.filter((x) => (x.airUnits?.[k] || 0) > 0
          && (logistics.airRepairQueueCount?.(x) || 0) < (logistics.shipAirRepairQueueMaxTotal?.(x) ?? Infinity))
          .sort((a, b) => (b.airUnits[k] || 0) - (a.airUnits[k] || 0));
        let placed = false;
        for (const sh of candidates) {
          const enq = logistics.enqueueAirRepairDamage(sh, { [k]: 1 }, 'ship', rngRandom, { owner: unit.owner, holderOwner: unit.owner });
          if ((enq.damaged || 0) > 0) { sh.airUnits[k] -= 1; actualDamaged++; placed = true; break; }
          if ((enq.scrapped || 0) > 0) { sh.airUnits[k] -= 1; actualScrapped++; placed = true; break; }
        }
        if (!placed) break;
      }
      let killedLeft = split.killed;
      while (killedLeft > 0) {
        const sh = ships.filter((x) => (x.airUnits?.[k] || 0) > 0)
          .sort((a, b) => (b.airUnits[k] || 0) - (a.airUnits[k] || 0))[0];
        if (!sh) break;
        sh.airUnits[k] -= 1; killedLeft--;
      }
      const actualKilled = split.killed - killedLeft;
      result.killed += actualKilled; result.damaged += actualDamaged; result.scrapped += actualScrapped;
      if (actualKilled) result.killedByKey[k] = actualKilled;
      if (actualDamaged) result.damagedByKey[k] = actualDamaged;
      if (actualScrapped) result.scrappedByKey[k] = actualScrapped;
    });
    return result;
  }
  // 損傷帰還機の着陸。収容空きは保有（稼働＋修理中）基準で数え、
  // 入り切らない分は damagedMap に残す（呼び出し側が退避先を探す）。
  function returnDamagedAirToSource(sourceType, unit, damagedMap, out = null, ownerOverride = null) {
    const logistics = global.SolomonLogistics, shipApi = global.SolomonShips;
    if (!unit || !damagedMap) return false;
    if (sourceType === 'base') {
      if ((unit.airbaseLv || 0) <= 0 || !['airfield', 'seaplane'].includes(unit.airType)) return false;
      const rwDmg = unit.airType === 'airfield' ? (unit.runwayDamage || 0) : 0;
      if (rwDmg >= 90) return false;
      initBaseAirUnits(unit, false);
      const cap = (unit.airbaseLv || 0) * (unit.airType === 'airfield' ? 24 : 12);
      let room = Math.max(0, cap - (logistics?.baseAirHeldCount ? logistics.baseAirHeldCount(unit)
        : Object.values(unit.airUnits || {}).reduce((a, c) => a + Math.max(0, c || 0), 0)));
      let allLanded = true;
      Object.entries(damagedMap).forEach(([k, cntRaw]) => {
        const cnt = Number.isFinite(Number(cntRaw)) ? Math.min(2000, Math.max(0, Math.floor(Number(cntRaw)))) : 0;
        if (!Object.hasOwn(AIRCRAFT_TYPES, k)) { damagedMap[k] = 0; return; }
        if (cnt <= 0) { damagedMap[k] = 0; return; }
        // 1機ずつ判定し、廃棄で空いた収容枠を次の機へ再利用する
        // （一括 take=min(cnt,room) だと廃棄分だけ残機が着陸機会を
        // 失う。監査2026-12-28）。room=0 では着陸自体ができない。
        let landed = 0;
        while (landed < cnt && room > 0) {
          const enq = logistics?.enqueueAirRepairDamage(unit, { [k]: 1 }, 'base', rngRandom, { owner: ownerOverride || unit.owner });
          const got = (enq?.damaged || 0) + (enq?.scrapped || 0);
          if (!got) break; // キュー上限等の拒否分は残す
          if (out && enq?.scrapped) out.scrapped = (out.scrapped || 0) + enq.scrapped;
          room -= (enq?.damaged || 0); // 廃棄機は保有に残らないため収容枠を消費しない
          landed += got;
        }
        damagedMap[k] = cnt - landed;
        if (damagedMap[k] > 0) allLanded = false;
      });
      return allLanded;
    }
    if (unit.type === 'SS' && unit.subDepth !== 'surface') return false;
    const activeShips = (unit.ships || []).filter((sh) => !sh.sunk && (!shipApi || shipApi.getShipEffectiveStats(sh).canOperateAircraft));
    if (!activeShips.length) return false;
    const cvList = activeShips.filter((sh) => global.SolomonConstants.CARRIER_ROLES.includes(shipApi?.SHIP_CLASSES[sh.classKey]?.role));
    const seaList = activeShips.filter((sh) => {
      const role = shipApi?.SHIP_CLASSES[sh.classKey]?.role;
      return shipApi?.SHIP_ROLE_DEFS ? Boolean(shipApi.SHIP_ROLE_DEFS[role]?.canOperateSeaplanes) : ['BB', 'CA', 'CL', 'CS', 'AV', 'SS'].includes(role);
    });
    const roomOf = (sh) => {
      const cap = shipApi?.shipAirCap ? shipApi.shipAirCap(sh) : (shipApi?.SHIP_CLASSES[sh.classKey]?.airCap || 0);
      const held = logistics?.shipAirHeldCount ? logistics.shipAirHeldCount(sh)
        : Object.values(sh.airUnits || {}).reduce((a, c) => a + Math.max(0, c || 0), 0);
      return Math.max(0, cap - held);
    };
    let allLanded = true;
    Object.entries(damagedMap).forEach(([k, cntRaw]) => {
      const cnt = Number.isFinite(Number(cntRaw)) ? Math.min(2000, Math.max(0, Math.floor(Number(cntRaw)))) : 0;
      if (!Object.hasOwn(AIRCRAFT_TYPES, k) || cnt <= 0) { damagedMap[k] = 0; return; }
      const destList = AIRCRAFT_TYPES[k]?.isSeaplane ? seaList : cvList;
      let rem = cnt;
      while (rem > 0) {
        const candidates = destList.filter((x) => roomOf(x) > 0
          && (logistics?.airRepairQueueCount?.(x) || 0) < (logistics?.shipAirRepairQueueMaxTotal?.(x) ?? Infinity))
          .sort((a, b) => roomOf(b) - roomOf(a));
        let placed = false;
        for (const sh of candidates) {
          initShipAirUnits(sh, unit.owner, false);
          const enq = logistics?.enqueueAirRepairDamage(sh, { [k]: 1 }, 'ship', rngRandom, { owner: ownerOverride || unit.owner, holderOwner: unit.owner });
          // 廃棄機も着陸扱い（帰還したが修理不能）。保有からは外れる。
          if ((enq?.damaged || 0) > 0 || (enq?.scrapped || 0) > 0) {
            if (out && enq?.scrapped) out.scrapped = (out.scrapped || 0) + enq.scrapped;
            placed = true; break;
          }
        }
        if (!placed) break;
        rem--;
      }
      damagedMap[k] = rem;
      if (rem > 0) allLanded = false;
    });
    return allLanded;
  }

  // 実際に差し引けた機数を返す。発進側はこの実数で編隊を切り詰め、
  // 在庫不足分が無から生まれる（保存則破れ）経路を塞ぐ。
  function consumeAirFromSource(sourceType, unit, reqMap) {
    const taken = {};
    if (sourceType === 'base') {
      initBaseAirUnits(unit, false);
      Object.entries(reqMap).forEach(([k, need]) => {
        const take = Math.min(Math.max(0, need || 0), Math.max(0, unit.airUnits[k] || 0));
        unit.airUnits[k] = Math.max(0, (unit.airUnits[k] || 0) - take);
        if (take > 0) taken[k] = take;
      });
      return taken;
    }
    const shipApi = global.SolomonShips;
    Object.entries(reqMap).forEach(([k, need]) => {
      let rem = Math.max(0, need || 0);
      (unit.ships || []).forEach((sh) => {
        if (rem <= 0 || sh.sunk || (shipApi && !shipApi.getShipEffectiveStats(sh).canOperateAircraft)) return;
        initShipAirUnits(sh, unit.owner, false);
        const take = Math.min(sh.airUnits[k] || 0, rem);
        if (take > 0) { sh.airUnits[k] -= take; rem -= take; }
      });
      const got = Math.max(0, need || 0) - rem;
      if (got > 0) taken[k] = got;
    });
    return taken;
  }

  function returnAirToSource(sourceType, unit, squadrons) {
    if (!unit) return false;
    if (sourceType === 'base') {
      if ((unit.airbaseLv || 0) <= 0 || !['airfield', 'seaplane'].includes(unit.airType)) return false;
      const rwDmg = unit.airType === 'airfield' ? (unit.runwayDamage || 0) : 0;
      if (rwDmg >= 90 || (rwDmg >= 80 && !activeAirKeys({ squadrons }).every(isEscortFighter))) return false;
      initBaseAirUnits(unit, false);
      // 収容空きは保有（稼働＋修理中）基準（第2段階で既存不整合を是正）
      let room = Math.max(0, (unit.airbaseLv || 0) * (unit.airType === 'airfield' ? 24 : 12)
        - (global.SolomonLogistics?.baseAirHeldCount ? global.SolomonLogistics.baseAirHeldCount(unit)
          : Object.values(unit.airUnits || {}).reduce((a, c) => a + Math.max(0, c || 0), 0)));
      let allLanded = true;
      Object.entries(squadrons || {}).forEach(([k, cnt]) => {
        if (cnt <= 0) return;
        const take = Math.min(cnt, room);
        if (take > 0) { unit.airUnits[k] = (unit.airUnits[k] || 0) + take; room -= take; }
        squadrons[k] = cnt - take;
        if (squadrons[k] > 0) allLanded = false;
      });
      return allLanded;
    }
    const shipApi = global.SolomonShips;
    if (unit.type === 'SS' && unit.subDepth !== 'surface') return false;
    const activeShips = (unit.ships || []).filter((sh) => !sh.sunk && (!shipApi || shipApi.getShipEffectiveStats(sh).canOperateAircraft));
    if (!activeShips.length) return false;
    const cvList = activeShips.filter((sh) => global.SolomonConstants.CARRIER_ROLES.includes(shipApi?.SHIP_CLASSES[sh.classKey]?.role));
    const seaList = activeShips.filter((sh) => {
      const role = shipApi?.SHIP_CLASSES[sh.classKey]?.role;
      return shipApi?.SHIP_ROLE_DEFS ? Boolean(shipApi.SHIP_ROLE_DEFS[role]?.canOperateSeaplanes) : ['BB', 'CA', 'CL', 'CS', 'AV', 'SS'].includes(role);
    });
    let allLanded = true;
    Object.entries(squadrons || {}).forEach(([k, cnt]) => {
      if (cnt <= 0) return;
      const destList = AIRCRAFT_TYPES[k]?.isSeaplane ? seaList : cvList;
      if (!destList.length) { allLanded = false; return; }
      let rem = cnt;
      destList.forEach((sh) => {
        if (rem <= 0) return;
        initShipAirUnits(sh, unit.owner, false);
        const cap = shipApi?.shipAirCap ? shipApi.shipAirCap(sh) : (shipApi?.SHIP_CLASSES[sh.classKey]?.airCap || 0);
        const room = Math.max(0, cap - (global.SolomonLogistics?.shipAirHeldCount ? global.SolomonLogistics.shipAirHeldCount(sh) : Object.values(sh.airUnits || {}).reduce((a, c) => a + Math.max(0, c || 0), 0))); // 修理中機も保有に数える
        const take = Math.min(rem, room);
        if (take > 0) { sh.airUnits[k] = (sh.airUnits[k] || 0) + take; rem -= take; }
      });
      squadrons[k] = rem;
      if (rem > 0) allLanded = false;
    });
    return allLanded;
  }

  function computeReconSectorLines(originLat, originLon, bearingDeg, rangeNm, spreadDeg, lineCount) {
    const logistics = global.SolomonLogistics;
    if (!logistics?.calcDestinationPoint) return [];
    const n = Math.max(1, Math.min(8, Math.floor(lineCount || 1))), spread = Math.max(0, Math.min(180, Number(spreadDeg) || 0));
    const center = (((Number.isFinite(Number(bearingDeg)) && bearingDeg != null ? Number(bearingDeg) : 90) % 360) + 360) % 360, dist = Math.max(40, Number(rangeNm) || 250), stepDeg = n > 1 ? spread / (n - 1) : 0;
    return Array.from({ length: n }, (_, i) => {
      const deg = (center + (n === 1 ? 0 : (-spread * 0.5 + stepDeg * i)) + 360) % 360;
      const turnPt = logistics.calcDestinationPoint(originLat, originLon, deg, dist);
      const crossPt = logistics.calcDestinationPoint(turnPt[0], turnPt[1], (deg + (i < n - 1 ? 90 : -90) + 360) % 360, n > 1 ? Math.min(35, Math.round(dist * ((stepDeg * Math.PI) / 180) * 0.32)) : 20);
      return { lineIndex: i + 1, bearingDeg: Math.round(deg), turnLat: turnPt[0], turnLon: turnPt[1], crossLat: crossPt[0], crossLon: crossPt[1] };
    });
  }

  function validateLaunchSource(sourceType, sourceUnit, phase, allowNightRecon = false) {
    if (!sourceUnit) return '発進元ユニットが見つかりません。';
    if (phase === 'night' && !allowNightRecon) return '夜間のため航空機を発進できません。';
    if (sourceType === 'fleet' && sourceUnit.type === 'SS' && sourceUnit.subDepth !== 'surface') return `${sourceUnit.short}は潜航中のため搭載機を発進できません（先に「水上航行」へ浮上してください）。`;
    if (sourceType === 'fleet' && sourceUnit.withdrawDest) return `${sourceUnit.short}は帰投指令中のため発進できません。`;
    if (sourceType === 'fleet' && sourceUnit.radioSilence !== false) return `${sourceUnit.short}は「無線封止中」のため発進できません（先に無線封止を解除してください）。`;
    if (sourceType === 'base') {
      const airSpec = global.SolomonLogistics?.getBaseAirSpec(sourceUnit);
      if (!airSpec?.canLaunch || (sourceUnit.airbaseLv || 0) <= 0) return `${sourceUnit.short}からは航空機を発進できません。`;
      if (sourceUnit.airType === 'airfield' && (sourceUnit.runwayDamage || 0) >= 90) return `${sourceUnit.short}は滑走路使用不能（被害${sourceUnit.runwayDamage}%）のため発進不能です。`;
    }
    return null;
  }

  // 帰投会合予定（真値漏れ是正第1段階2027-01-01）: 発進時の発進元位置と
  // 予定針路・速力だけを保持し、帰投時はこの予定会合点へ向かう。
  // 発進元の真位置を毎時追尾しない（無線封止でなければ誘導更新するが誤差付き）。
  function returnPlanFields(sourceType, sourceUnit) {
    const logistics = global.SolomonLogistics;
    let courseDeg = null, speedKt = 0;
    if (sourceType === 'fleet' && sourceUnit.waypoints?.length && logistics) {
      courseDeg = logistics.calcBearingDeg(sourceUnit.lat, sourceUnit.lon,
        sourceUnit.waypoints[0][0], sourceUnit.waypoints[0][1]);
      speedKt = logistics.getFleetMovementSpec?.(sourceUnit)?.speedKt || 0;
    }
    return { returnLat: sourceUnit.lat, returnLon: sourceUnit.lon,
      returnCourseDeg: courseDeg, returnSpeedKt: speedKt, ageHours: 0 };
  }

  function launchReconSector(sourceType, sourceUnit, params, phase = 'day', factions = null) {
    const rd0 = factions?.[sourceUnit?.owner]?.reconDoctrine || null;
    const err = validateLaunchSource(sourceType, sourceUnit, phase, Boolean(rd0?.nightRecon));
    if (err) return { ok: false, reason: err };
    const cap = getReconCapability(sourceType, sourceUnit, params?.lineCount || 3, factions);
    if (cap.maxLines <= 0) return { ok: false, reason: '発進可能な偵察機がありません。' };

    const reqLines = Math.max(1, Math.min(cap.maxLines, Math.floor(params?.lineCount || 3)));
    if (sourceType === 'base' && getBaseAvgas(sourceUnit) < reqLines * 6) {
      return { ok: false, reason: `${sourceUnit.short}の${hasAvgasField(sourceUnit) ? '航空機燃料' : '燃料'}が不足しています（必要${reqLines * 6}）。` };
    }
    const pickedAll = pickPlanesFromPool(getReadyAirMap(sourceType, sourceUnit, false), getReconKeys(cap.useDedicated), reqLines);
    if (!pickedAll.length) return { ok: false, reason: '発進可能な偵察機がありません。' };
    // 在庫から実差し引きし、不足分は発進させない（保存則）。二段分割は実発進分で行う。
    const totalConsume = {};
    pickedAll.forEach((k) => { totalConsume[k] = (totalConsume[k] || 0) + 1; });
    const takenRecon = consumeAirFromSource(sourceType, sourceUnit, totalConsume);
    const takenLeft = { ...takenRecon };
    const pickedActual = pickedAll.filter((k) => (takenLeft[k] || 0) > 0 && (takenLeft[k]--, true));
    if (!pickedActual.length) return { ok: false, reason: '発進可能な偵察機がありません。' };
    pickedAll.length = 0; pickedAll.push(...pickedActual);
    Object.keys(totalConsume).forEach((k) => { totalConsume[k] = takenRecon[k] || 0; if (!totalConsume[k]) delete totalConsume[k]; });
    // 二段索敵: 総機数は設定線数の中で配分する。第一波（約2/3）は設定扇形で遠距離索敵、
    // 第二波（約1/3・最低1機、2時間遅れ）は進出距離を約半分に短縮した近距離索敵で、
    // 近距離の見落としを埋める。1機しか出せない場合は分割せず通常索敵になる。
    const wantTwoStage = Boolean(params?.twoStage && cap.twoStageSearch && pickedAll.length >= 2);
    const secondCount = wantTwoStage ? Math.max(1, Math.floor(pickedAll.length / 3)) : 0;
    const picked = pickedAll.slice(0, pickedAll.length - secondCount);
    const secondPicked = pickedAll.slice(pickedAll.length - secondCount);

    const techRangeMul = factions?.[sourceUnit.owner]?.techBonuses?.airRangeMul || 1.0;
    const actualLines = picked.length, totalLines = pickedAll.length, minRange = Math.round(Math.min(...pickedAll.map((k) => AIRCRAFT_TYPES[k]?.rangeNm || 380)) * techRangeMul);
    const rangeNm = Math.max(40, Math.min(minRange, Math.round(params?.rangeNm || 250)));
    const secondRangeNm = secondPicked.length ? Math.max(60, Math.round(rangeNm * 0.5)) : 0;
    const bearingDeg = (((Number.isFinite(Number(params?.bearingDeg)) && params?.bearingDeg != null ? Number(params.bearingDeg) : 90) % 360) + 360) % 360, spreadDeg = totalLines === 1 ? 0 : Math.max(10, Math.min(180, Number(params?.spreadDeg) || 60));
    const sectorLines = computeReconSectorLines(sourceUnit.lat, sourceUnit.lon, bearingDeg, rangeNm, spreadDeg, actualLines);
    if (sourceType === 'base') consumeBaseAvgas(sourceUnit, totalLines * 6);

    const flights = sectorLines.map((ln, idx) => {
      const k = picked[idx], sp = AIRCRAFT_TYPES[k];
      return { id: nextFlightId(sourceUnit.id), name: `${sourceUnit.short}索敵${ln.lineIndex}番線`, shortName: `${sourceUnit.short}索敵${ln.lineIndex}`, owner: sourceUnit.owner, mission: 'recon', status: 'outbound', shadowTurns: 0, lineIndex: ln.lineIndex, totalLines: actualLines, sectorBearingDeg: ln.bearingDeg, originType: sourceType, originId: sourceUnit.id, prevLat: sourceUnit.lat, prevLon: sourceUnit.lon, lat: sourceUnit.lat, lon: sourceUnit.lon, targetLat: ln.turnLat, targetLon: ln.turnLon, crossLat: ln.crossLat, crossLon: ln.crossLon, targetFleetId: null, targetBaseId: null, targetShort: '', speedKt: sp?.speedKt || 130, maxRangeNm: Math.round((sp?.rangeNm || 450) * techRangeMul), flownNm: 0, squadrons: { [k]: 1 }, knownBy: { [sourceUnit.owner]: true }, ...returnPlanFields(sourceType, sourceUnit) };
    });
    if (secondPicked.length) {
      const secondLines = computeReconSectorLines(sourceUnit.lat, sourceUnit.lon, bearingDeg, secondRangeNm, secondPicked.length === 1 ? 0 : spreadDeg, secondPicked.length);
      secondLines.forEach((ln, idx) => {
        const k = secondPicked[idx], sp = AIRCRAFT_TYPES[k];
        flights.push({ id: nextFlightId(sourceUnit.id), name: `${sourceUnit.short}索敵${ln.lineIndex}番線(二段)`, shortName: `${sourceUnit.short}索敵${ln.lineIndex}二段`, owner: sourceUnit.owner, mission: 'recon', status: 'outbound', shadowTurns: 0, lineIndex: ln.lineIndex, totalLines: actualLines, sectorBearingDeg: ln.bearingDeg, originType: sourceType, originId: sourceUnit.id, prevLat: sourceUnit.lat, prevLon: sourceUnit.lon, lat: sourceUnit.lat, lon: sourceUnit.lon, targetLat: ln.turnLat, targetLon: ln.turnLon, crossLat: ln.crossLat, crossLon: ln.crossLon, targetFleetId: null, targetBaseId: null, targetShort: '', speedKt: sp?.speedKt || 130, maxRangeNm: Math.round((sp?.rangeNm || 450) * techRangeMul), flownNm: 0, squadrons: { [k]: 1 }, delayTurns: 2, twoStageWave: 2, sectorRangeNm: secondRangeNm, knownBy: { [sourceUnit.owner]: true }, ...returnPlanFields(sourceType, sourceUnit) });
      });
    }
    return { ok: true, flights, actualLines, totalLines, secondWaveLines: secondPicked.length, secondRangeNm, bearingDeg: Math.round(bearingDeg), spreadDeg: Math.round(spreadDeg), rangeNm, summary: formatAirSummary(totalConsume) };
  }


  // === 豪州・英印・タイ専用航空機（2026-12-16） ===
  // minYear は各軍への配備開始年。輸入・供与機も所有陣営のカタログとして扱い、
  // 生産は既存の工場・輸入補充経路に接続する（reqTech なし・年代解禁）。
  Object.assign(AIRCRAFT_TYPES, {
    au_anson: mkAir('アブロ・アンソン（RAAF）','アンソン','AU','recon',4,135,650,4,10,13,21,'bomb',18,4,0.16,'RAAFの洋上哨戒・訓練機。沿岸哨戒の基盤',{fragile:true},{reconPriority:5,build:mkAirBuild(1936,6,22,[105,100,150],[35,33,52])}),
    au_wirraway: mkAir('CACウィラウェイ','ウィラウェイ','AU','diveBomber',5,165,500,8,11,8,17,'bomb',24,5,0.24,'豪州国産の汎用・急降下爆撃機。1942年ラバウル防空にも投入',{fragile:true},{reconPriority:6,strafePower:8,build:mkAirBuild(1939,9,21,[100,105,140],[33,35,48])}),
    au_hudson: mkAir('ロッキード・ハドソンI／III／VI（RAAF）','ハドソン','AU', 'levelBomber', 37, 142, 1050, 7, 13, 12, 23, 'bomb', 34, 7, 0.18,'RAAFの洋上哨戒・爆撃機。マレー・蘭印・ニューギニアで作戦', {"levelBombShipPenalty": 0.66}, { reconFallbackOrder:5, build:mkAirBuild(1940,6,26,[150,155,205],[49,51,70]) }),
    au_beaufort: mkAir('ブリストル・ボーフォート（豪州生産）','ボーフォート','AU','torpedoBomber',9,160,800,8,14,8,20,'torpedo',52,12,0.32,'豪州で生産された雷撃・爆撃機。ニューギニアの対艦・対地攻撃を担う',{rugged:true,levelBombShipPenalty:0.7},{reconFallbackOrder:3,levelBombPower:52,levelBombPen:12,levelBombHit:0.21,build:mkAirBuild(1942,6,26,[155,160,215],[51,53,74])}),
    au_catalina: mkAir('PBYカタリナ（RAAF）','カタリナ','AU', 'recon', 52, 110, 1050, 3, 13, 19, 32, 'bomb', 22, 4, 0.12,'RAAFの長距離哨戒・機雷敷設飛行艇', {"nightReconBonus": 1.35}, { reconPriority:3, build:mkAirBuild(1941,4,28,[145,140,210],[45,45,75]) }),
    au_kittyhawk: mkAir('P-40キティホーク（RAAF）','キティホーク','AU', 'fighter', 3, 195, 480, 26, 18, 4, 14, 'bomb', 28, 5, 0.24,'RAAF戦闘機隊の主力。ニューギニア・北豪州防空と対地支援', {"rugged": true, "dogfightBonus": 1.1}, { strafePower: 13, reconFallbackOrder:8, build:mkAirBuild(1943,12,22,[135,150,190],[45,50,65]) }),
    au_beaufighter: mkAir('ブリストル・ビューファイター（RAAF）','ビューファイター','AU', 'torpedoBomber', 41, 168, 980, 18, 16, 9, 20, 'torpedo', 54, 12, 0.32,'RAAFの重戦闘・対艦攻撃機。ビスマルク海海戦で低空攻撃を実施', {"rugged": true, "heavyGunner": true}, { levelBombPower: 54, levelBombPen: 12, levelBombHit: 0.22, reconFallbackOrder:5, build:mkAirBuild(1942,6,26,[175,185,240],[57,61,82]) }),
    au_boomerang: mkAir('CACブーメラン','ブーメラン','AU','fighter',3,175,450,24,15,4,14,'bomb',16,3,0.18,'豪州国産戦闘機。陸軍直協・対地支援で活躍',{dogfightBonus:1.08},{reconFallbackOrder:8,strafePower:14,build:mkAirBuild(1943,12,22,[125,140,180],[42,46,62])}),
    au_spitfire: mkAir('スピットファイアVc/VIII（RAAF）','スピットファイア','AU', 'fighter', 3, 195, 490, 31, 17, 4, 14, 'bomb', 20, 4, 0.21,'ダーウィン防空と太平洋作戦のRAAF主力戦闘機', {"dogfightBonus": 1.13}, { strafePower: 15, reconFallbackOrder:8, build:mkAirBuild(1943,12,22,[150,165,210],[49,54,72]) }),
    au_b24: mkAir('B-24リベレーター（RAAF）','B-24','AU','levelBomber',33,190,1250,14,21,10,24,'bomb',68,13,0.22,'RAAF重爆撃隊の主力。蘭印・ニューギニア方面を長距離爆撃',{rugged:true,heavyGunner:true},{reconFallbackOrder: 3,build:mkAirBuild(1944,6,32,[245,260,340],[80,85,115])}),
    au_mosquito: mkAir('モスキートFB VI（RAAF）','モスキート','AU', 'levelBomber', 33, 198, 760, 20, 15, 8, 19, 'bomb', 52, 11, 0.3,'英国製FB VIを装備したRAAF高速戦闘爆撃機', {"levelBombShipPenalty": 0.72}, { reconFallbackOrder:5, build:mkAirBuild(1944,6,26,[185,195,250],[61,64,86]) }),
    in_wapiti: mkAir('ウェストランド・ワピチ（インド空軍）','ワピチ','UK','diveBomber',5,115,420,4,8,9,17,'bomb',20,4,0.20,'インド空軍（IAF）創設期の主力汎用機。北西辺境の直協を担う',{fragile:true},{reconPriority:7,strafePower:5,build:mkAirBuild(1935,9,19,[80,90,112],[26,30,40])}),
    in_lysander: mkAir('ウェストランド・ライサンダー（IAF）','ライサンダー','UK', 'recon', 5, 118, 380, 4, 9, 11, 18, 'bomb', 14, 3, 0.14,'IAFの陸軍直協・偵察機。ビルマ戦初期に投入', {"fragile": true}, { reconPriority:4, build:mkAirBuild(1941,6,21,[100,105,140],[33,35,48]) }),
    in_hurricane: mkAir('ホーカー・ハリケーン（IAF）','ハリケーン','UK', 'fighter', 3, 172, 420, 24, 16, 4, 14, 'bomb', 20, 4, 0.2,'IAF戦闘機隊の主力。ビルマ・アッサム防空と対地支援', {"rugged": true}, { strafePower: 12, reconFallbackOrder: 5, build:mkAirBuild(1942,12,22,[135,150,190],[45,50,65]) }),
    in_vengeance: mkAir('ヴァルティー・ヴェンジェンス（IAF）','ヴェンジェンス','UK', 'diveBomber', 1, 152, 500, 7, 14, 6, 16, 'bomb', 54, 11, 0.44,'IAF急降下爆撃隊の主力。ビルマの日本軍陣地を攻撃', {"diveAccuracy": 1.1, "rugged": true}, { reconFallbackOrder: 5, build:mkAirBuild(1943,6,24,[145,155,200],[48,51,68]) }),
    in_spitfire: mkAir('スピットファイアVIII/XIV（IAF）','スピットファイア','UK', 'fighter', 3, 214, 480, 35, 18, 4, 14, 'bomb', 23, 4, 0.22,'IAF後期の主力戦闘機。インパール・ビルマ反攻を支援', {"dogfightBonus": 1.14}, { strafePower: 17, reconFallbackOrder:8, build:mkAirBuild(1945,12,22,[160,175,225],[53,57,77]) }),
    th_hawk_2: mkAir('カーチス・ホークII（タイ）','ホークII','TH','fighter',3,145,300,13,9,4,13,'bomb',18,4,0.20,'タイ空軍の複葉戦闘機。バンコクとチェンマイの空を守る初期の主力',{dogfightBonus:1.05,fragile:true},{supplyOnlyOwners:['TH'],reconFallbackOrder:10,strafePower:9,build:mkAirBuild(1935,6,24,[80,90,110],[25,30,40])}),
    th_hawk_3: mkAir('カーチス・ホークIII（タイ）','ホークIII','TH','fighter',3,155,320,16,10,4,13,'bomb',24,5,0.24,'タイ空軍の主力複葉戦闘爆撃機。ライセンス生産も実施',{dogfightBonus:1.08,diveAccuracy:1.04},{reconFallbackOrder:9,strafePower:11,build:mkAirBuild(1936,6,27,[95,105,130],[30,35,45])}),
    th_martin_139: mkAir('マーチン139WSM（タイ）','マーチン139','TH','levelBomber',33,160,700,6,11,8,20,'bomb',46,10,0.22,'タイ空軍の双発爆撃機。仏タイ紛争で爆撃を実施',{fragile:true,levelBombShipPenalty:0.68},{reconFallbackOrder:4,build:mkAirBuild(1937,6,26,[145,155,200],[47,50,68])}),
    th_hawk_75n: mkAir('カーチス・ホーク75N（タイ）','ホーク75N','TH','fighter',3,168,450,21,14,4,14,'bomb',14,3,0.18,'タイ空軍の単葉戦闘機。仏タイ紛争・1941年12月の防空を担う',{dogfightBonus:1.08},{reconFallbackOrder:9,strafePower:12,build:mkAirBuild(1939,9,22,[115,125,160],[38,41,55])}),
    th_ki30: mkAir('九七式軽爆撃機（タイ供与）','九七式軽爆','TH', 'diveBomber', 1, 155, 450, 6, 11, 10, 20, 'bomb', 32, 6, 0.3,'日本から供与されたタイ空軍の軽爆撃機', {"fragile": true}, { reconFallbackOrder:4, procurement:{mode:'aid',supplier:'JP',routes:['aid_thai_japan'],from:[1940,9]}, build:mkAirBuild(1940,9,22,[115,125,160],[38,41,55]) }),
    th_ki21: mkAir('九七式重爆撃機一型（タイ供与）','九七式重爆一型','TH', 'levelBomber', 33, 145, 600, 5, 10, 7, 19, 'bomb', 44, 10, 0.2,'日本から供与されたタイ空軍の双発重爆撃機（供与機は一型）', {"rugged": true}, { reconFallbackOrder: 3, procurement:{mode:'aid',supplier:'JP',routes:['aid_thai_japan'],from:[1941,6]}, build:mkAirBuild(1941,6,27,[170,180,235],[56,59,80]) }),
    th_ki27: mkAir('九七式戦闘機（タイ供与）','九七戦','TH', 'fighter', 2, 160, 380, 20, 10, 4, 13, 'bomb', 8, 1, 0.12,'日泰同盟後に供与されたタイ空軍戦闘機', {"dogfightBonus": 1.14, "fragile": true}, { strafePower: 10, reconFallbackOrder: 8, procurement:{mode:'aid',supplier:'JP',routes:['aid_thai_japan'],from:[1942,1]}, build:mkAirBuild(1942,12,20,[105,115,145],[35,38,50]) }),
    th_ki43: mkAir('一式戦闘機・隼（タイ供与）','隼','TH', 'fighter', 3, 182, 500, 27, 14, 4, 14, 'bomb', 24, 5, 0.24,'日泰同盟後に供与されたタイ空軍の主力戦闘機', {"dogfightBonus": 1.14, "fragile": true}, { strafePower: 13, reconFallbackOrder: 8, procurement:{mode:'aid',supplier:'JP',routes:['aid_thai_japan'],from:[1943,1]}, build:mkAirBuild(1943,12,21,[125,140,175],[41,46,60]) }),
    // === 満州国軍航空（2026-12-26実装。1937年飛行隊発足まで存在しない）===
    // 性能は日本原機同値、国差は解禁年・lot・工期・コスト・上限。供与機は
    // procurement.mode:'aid' + supplier:'JP' で自動供与・輸入補充の対象になる。
    man_type91_fighter: mkAir('九一式戦闘機（満州国軍）','九一戦','MAN','fighter',2,155,330,13,8,3,12,'bomb',6,1,0.12,'1937年飛行隊発足時の初期戦闘機。日本供与の旧式機で防空・訓練を担った',{dogfightBonus:1.10,fragile:true},{reconFallbackOrder:14,strafePower:7,procurement:{mode:'aid',supplier:'JP',routes:['aid_manchukuo_japan'],from:[1937,2]},build:mkAirBuild(1937,6,24,[39,44,54],[12,15,20])}),
    man_type88_light_bomber: mkAir('八八式軽爆撃機（満州国軍）','八八式軽爆','MAN','diveBomber',1,125,420,4,8,10,18,'bomb',20,4,0.20,'飛行隊発足時の初期軽爆撃機。偵察・直協爆撃を兼ねた複葉機',{fragile:true},{reconFallbackOrder:4,strafePower:5,procurement:{mode:'aid',supplier:'JP',routes:['aid_manchukuo_japan'],from:[1937,2]},build:mkAirBuild(1937,6,24,[38,43,53],[12,14,19])}),
    man_ki32: mkAir('九八式軽爆撃機（満州国軍）','九八軽爆','MAN','diveBomber',1,160,500,5,11,6,18,'bomb',36,6,0.24,'1940年以降の爆撃主力。日本供与の単発軽爆撃機',{}, {reconFallbackOrder:3,procurement:{mode:'aid',supplier:'JP',routes:['aid_manchukuo_japan'],from:[1940,1]},build:mkAirBuild(1940,4,30,[80,87,111],[24,26,35])}),
    man_ki27: mkAir('九七式戦闘機（満州国軍）','九七戦','MAN','fighter',2,160,380,20,10,4,13,'bomb',8,1,0.12,'1942年9月に日本から供与された戦闘機。満州国軍航空の主力となった',{dogfightBonus:1.14,fragile:true},{reconFallbackOrder:8,strafePower:10,procurement:{mode:'aid',supplier:'JP',routes:['aid_manchukuo_japan'],from:[1942,9]},build:mkAirBuild(1942,9,27,[53,60,75],[20,23,30])}),
    man_ki43: mkAir('一式戦闘機・隼（満州国軍）','隼','MAN','fighter',3,182,500,27,14,4,14,'bomb',24,5,0.24,'1945年に数機だけ供与された最新鋭戦闘機',{dogfightBonus:1.14,fragile:true},{reconFallbackOrder:8,strafePower:13,procurement:{mode:'aid',supplier:'JP',routes:['aid_manchukuo_japan'],from:[1945,1]},build:mkAirBuild(1945,2,30,[24,28,34],[7,8,10])})
  });

  // 撒布弾対象機27キーへ特性を明示付与（派生継承による誤付与を避ける）。
  const CLUSTER_BOMB_KEYS = [
    'zero_11', 'zero_21', 'zero_22', 'zero_22a', 'zero_32', 'zero_52', 'zero_52a', 'zero_52b', 'zero_52c', 'zero_53', 'zero_62',
    'ki43_1', 'ki43_2', 'ki43_3', 'ki44_1', 'ki44_2', 'ki44_2c', 'ki44_3',
    'ki84_1', 'ki84_1b', 'ki84_1c', 'ki45', 'ki45_kai_c', 'ki45_kai_d',
    'ki46_1', 'ki46_2', 'ki46_3'
  ];
  CLUSTER_BOMB_KEYS.forEach((k) => { if (AIRCRAFT_TYPES[k]) AIRCRAFT_TYPES[k].traits = { ...(AIRCRAFT_TYPES[k].traits || {}), clusterBomb: true }; });

  // 原爆封印フラグ: 技術ツリーの研究ノードは残すが、生産・配備・実戦使用・AI使用は全経路で無効化する。
  // 将来解禁する場合はこの定数を false にするだけでよい（既存の同盟1回・戦略爆撃機条件が復活する）。
  const ATOMIC_BOMB_SEALED = true;
  const STRATEGIC_BOMBER_KEYS = new Set(['b17_e', 'b17_g', 'b24_d', 'b24_j', 'au_b24', 'b29_superfortress', 'g8n_renzan']);
  const isStrategicBomber = (key) => STRATEGIC_BOMBER_KEYS.has(key);
  const atomicAllianceMembers = (owner) => (global.SolomonConstants.ATOMIC_USE_GROUP_AXIS.includes(owner)
    ? global.SolomonConstants.ATOMIC_USE_GROUP_AXIS : global.SolomonConstants.ATOMIC_USE_GROUP_ALLIED);
  function isAtomicStrikeAvailable(factions, owner) {
    if (ATOMIC_BOMB_SEALED) return false;
    if (!factions?.[owner]?.techBonuses?.nukeUnlocked) return false;
    return !atomicAllianceMembers(owner).some((m) => factions[m]?.nukeUsed);
  }

  function launchAirMission(sourceType, sourceUnit, mission, targetLat, targetLon, targetFleetId = null, phase = 'day', sectorParams = null, strikeOrdnance = null, factions = null, targetShort = '', targetBaseId = null) {
    if (mission === 'recon') {
      const l = global.SolomonLogistics;
      return launchReconSector(sourceType, sourceUnit, { bearingDeg: sectorParams?.bearingDeg ?? (l ? l.calcBearingDeg(sourceUnit.lat, sourceUnit.lon, targetLat, targetLon) : 90), rangeNm: sectorParams?.rangeNm ?? (l ? l.calcNauticalMiles(sourceUnit.lat, sourceUnit.lon, targetLat, targetLon) : 250), spreadDeg: sectorParams?.spreadDeg ?? 60, lineCount: sectorParams?.lineCount ?? 3, twoStage: Boolean(sectorParams?.twoStage) }, phase, factions);
    }
    const err = validateLaunchSource(sourceType, sourceUnit, phase);
    if (err) return { ok: false, reason: err };

    const ord = ensureUnitOrdnance(sourceType, sourceUnit), waveType = strikeOrdnance?.waveType === 'fighter_only' ? 'fighter_only' : 'standard';
    // 実発進は現在の兵装で測る。評価用の兵装先読み指定は受け付けない（監査2026-12-29）
    const launchOrdnance = strikeOrdnance ? { ...strikeOrdnance, torpedoMode: undefined } : strikeOrdnance;
    const dist = global.SolomonLogistics?.calcNauticalMiles(sourceUnit.lat, sourceUnit.lon, targetLat, targetLon) || 0;
    let wave = buildStrikeWavePreview(sourceType, sourceUnit, launchOrdnance, factions);
    // 航続距離を意識した攻撃配分（第3段階2026-12-29）: 目標が標準編隊の
    // 行動半径を超える場合は、届く機種だけで組み直す（護衛なし長距離攻撃・
    // 増槽長距離護衛を含む）。近距離目標では従来の標準編隊を維持する。
    let longRange = false, bestRangeNm = wave.minRange;
    if (waveType !== 'fighter_only' && wave.strikeCount > 0 && dist > wave.minRange) {
      const longWave = buildStrikeWavePreview(sourceType, sourceUnit,
        { ...(launchOrdnance || {}), targetRangeNm: dist }, factions);
      bestRangeNm = Math.max(bestRangeNm, longWave.minRange || 0);
      if (longWave.strikeCount > 0 && dist <= longWave.minRange) { wave = longWave; longRange = true; }
    }
    const { sq, strikeCount, fCount, bombType, torpedoMode, fState, minSpeed, minRange } = wave;
    if (!strikeCount) return { ok: false, reason: waveType === 'fighter_only' ? '発進可能な戦闘機がありません（直掩配分を100%未満にするか稼働戦闘機を配備してください）。' : (ord.rearmTurnsLeft > 0 ? '艦攻・陸攻が兵装転換作業中のため発進可能な攻撃機がありません。' : '発進可能な攻撃機（艦爆・艦攻・陸攻・重爆・晴嵐・橘花）がありません。') };

    const useAtomicBomb = Boolean(strikeOrdnance?.useAtomicBomb);
    if (useAtomicBomb) {
      if (!targetBaseId) return { ok: false, reason: '原子爆弾は敵拠点を目標に指定した場合のみ使用できます。' };
      if (sourceType !== 'base') return { ok: false, reason: '原子爆弾は基地配備の戦略爆撃機からのみ投下できます。' };
      if (!Object.entries(sq).some(([k, c]) => c > 0 && isStrategicBomber(k))) return { ok: false, reason: '原子爆弾の搭載には戦略爆撃機（B-17/B-24/B-29/連山等）が必要です。' };
      if (!isAtomicStrikeAvailable(factions, sourceUnit.owner)) return { ok: false, reason: ATOMIC_BOMB_SEALED ? '原子爆弾は現在封印中です（技術ツリーの研究のみ可能で、生産・配備・実戦使用はできません）。' : '原子爆弾は未配備か、同盟単位で使用済みです。' };
    }
    if (dist > minRange) return { ok: false, reason: `目標まで${Math.round(dist)}nmあり、届く機種だけで組んでも行動半径(${bestRangeNm}nm)を超えています。` };

    // 在庫と編成が食い違う異常状態で資源だけ消費して失敗しない（監査2026-12-29）
    const readyNow = getReadyAirMap(sourceType, sourceUnit, false);
    if (Object.entries(sq).some(([k, c]) => c > (readyNow[k] || 0))) {
      return { ok: false, reason: '発進可能な航空機がありません。' };
    }
    // 長距離編隊は増槽・長距離巡航の分だけ燃料消費が増える（第3段階）。
    const fuelCost = Math.max(8, Math.round(sumSquadrons(sq) * (waveType === 'fighter_only' ? 2.5 : 3.5) * (longRange ? 1.35 : 1)));
    // 撒布弾の代償: 技術取得後の対象機出撃は弾薬消費増（基地+0.5/機、艦隊はammoPct追加減算）。
    const clusterCount = hasClusterBombTech(sourceUnit.owner, fState)
      ? Object.entries(sq).reduce((a, [k, c]) => a + (c > 0 && AIRCRAFT_TYPES[k]?.traits?.clusterBomb ? c : 0), 0) : 0;
    const ammoCost = (waveType === 'fighter_only' ? Math.max(6, Math.round(fCount * 1.5)) : Math.max(12, Math.round(strikeCount * 4 + fCount)))
      + Math.ceil(clusterCount * 0.5);
    if (sourceType === 'base') {
      const availAvgas = getBaseAvgas(sourceUnit);
      if (availAvgas < fuelCost) return { ok: false, reason: `${sourceUnit.short}の${hasAvgasField(sourceUnit) ? '航空機燃料' : '燃料'}不足（必要${fuelCost} / 現在${availAvgas}）。` };
      if ((sourceUnit.ammo || 0) < ammoCost) return { ok: false, reason: `${sourceUnit.short}の弾薬不足（必要弾薬${ammoCost} / 現在${sourceUnit.ammo}）。` };
      consumeBaseAvgas(sourceUnit, fuelCost);
      sourceUnit.ammo = Math.max(0, sourceUnit.ammo - ammoCost);
    } else if ((sourceUnit.ammoPct ?? 100) < (waveType === 'fighter_only' ? 8 : 15)) return { ok: false, reason: `${sourceUnit.short}の航空弾薬が欠乏しています（泊地補給が必要）。` };
    // 艦隊側も長距離・護衛機数の代償を弾薬・燃料相当として受ける（監査2026-12-29）
    else sourceUnit.ammoPct = Math.max(0, (sourceUnit.ammoPct ?? 100) - Math.min(22, Math.max(2, Math.round((strikeCount * (waveType === 'fighter_only' ? 0.25 : 0.6) + fCount * 0.1) * (longRange ? 1.35 : 1))) + Math.min(4, Math.ceil(clusterCount * 0.15))));

    const takenStrike = consumeAirFromSource(sourceType, sourceUnit, sq);
    Object.keys(sq).forEach((k) => { sq[k] = takenStrike[k] || 0; if (!sq[k]) delete sq[k]; });
    if (!sumSquadrons(sq)) return { ok: false, reason: '発進可能な航空機がありません。' };
    // 発進刻印は経路を問わず一元化する（手動・常設命令・AI）。AIの
    // 第2波・長距離間隔判断が他経路の発進を知らない欠陥の修正
    // （監査2026-12-29）。時刻は呼び出し側の時刻系（nowHour）で刻む。
    if (Number.isFinite(strikeOrdnance?.nowHour)) {
      sourceUnit.aiLastStrikeTurn = strikeOrdnance.nowHour;
      if (longRange && sourceType === 'base') sourceUnit.aiLastLongBaseStrikeTurn = strikeOrdnance.nowHour;
      if (targetBaseId && sourceType === 'base') sourceUnit.aiLastBaseStrikeTurn = strikeOrdnance.nowHour;
    }
    const flight = { id: nextFlightId(sourceUnit.id), name: waveType === 'fighter_only' ? `${sourceUnit.short}戦闘機隊` : `${sourceUnit.short}攻撃隊`, shortName: waveType === 'fighter_only' ? `${sourceUnit.short}戦隊` : `${sourceUnit.short}攻撃`, owner: sourceUnit.owner, mission: 'strike', waveType, status: 'outbound', shadowTurns: 0, originType: sourceType, originId: sourceUnit.id, prevLat: sourceUnit.lat, prevLon: sourceUnit.lon, lat: sourceUnit.lat, lon: sourceUnit.lon, targetLat, targetLon, targetFleetId, targetBaseId, baseStrikeMode: strikeOrdnance?.baseTargetMode === 'troops' ? 'troops' : 'airfield', targetShort: targetShort || '', atomicStrike: useAtomicBomb, speedKt: minSpeed, maxRangeNm: minRange, flownNm: 0, squadrons: sq, torpedoMode, bombType, knownBy: { [sourceUnit.owner]: true }, ...returnPlanFields(sourceType, sourceUnit),
      // 長距離編隊の刻印（第3段階）: 延伸護衛は滞空が短く迎撃対抗力が落ちる。
      ...(longRange ? { longRange: true, escortExtended: Boolean(wave.escortExtended), escortPowerMul: wave.escortExtended ? 0.8 : 1 } : {}) };
    // 護衛が素の航続で届く長距離編隊まで「増槽護衛」と表示しない（監査2026-12-29）
    const longNote = longRange ? (fCount <= 0 ? '（長距離編隊・護衛なし）'
      : wave.escortExtended ? '（長距離編隊・増槽護衛）' : '（長距離編隊）') : '';
    return { ok: true, flight, flights: [flight], totalPlanes: sumSquadrons(sq), summary: `${formatAirSummary(sq)}${longNote} [${formatStrikeOrdnanceLabel(sq, sourceUnit.owner, torpedoMode, bombType, fState, waveType)}]` };
  }

  function resolveCapInterception(flight, targetType, targetUnit, radarRangeNm, capMul, phase, intelCatalog, radarLabel, attFact = null, defFact = null, turn = null, playerSide = null, eraYear = null) {
    if (phase === 'night') return null;
    const logistics = global.SolomonLogistics;
    const capReady = getReadyAirMap(targetType, targetUnit, false), targetOrd = ensureUnitOrdnance(targetType, targetUnit);
    const capFighters = Object.keys(capReady).filter((k) => (capReady[k] || 0) > 0 && (targetType === 'fleet' ? isCapFighter(k) : isEscortFighter(k)));
    const rawCapAvail = capFighters.reduce((a, k) => a + capReady[k], 0);
    const capPool = scaleSortieCap(Math.round(rawCapAvail * Math.max(0, Math.min(1, targetOrd.capRatio))), sortieMulAt(targetUnit)); // 天候第2段階: 直掩発進も荒天で細る
    const usedThisTurn = (turn != null && targetUnit.capUsedTurn === turn) ? (targetUnit.capUsedCount || 0) : 0;
    const capCount = Math.min(24, Math.max(0, capPool - usedThisTurn));
    if (capCount <= 0) return null;
    if (turn != null) { targetUnit.capUsedTurn = turn; targetUnit.capUsedCount = usedThisTurn + capCount; }

    capFighters.forEach((k) => logistics?.recordCatalogIntel?.(intelCatalog, flight.owner, 'aircraft', k, 2, `${targetUnit.short}上空で迎撃戦闘機として交戦を確認`));
    const radarEffNm = radarRangeNm * (logistics?.warningRadarEraMul?.(eraYear) ?? 1);
    const radarBonus = radarEffNm >= 50 ? 1.28 : radarEffNm > 0 ? 1.12 : 1.0;
    const attEvasionMul = attFact?.techBonuses?.airEvasionMul || 1.0;
    const defEvasionMul = defFact?.techBonuses?.airEvasionMul || 1.0;
    // 延伸護衛（増槽長距離護衛）は滞空が短く対抗力が落ちる（第3段階）。
    // 改竄セーブ対策: 長距離刻印がある便だけ、正規値の範囲0.8〜1に丸める（監査2026-12-29）。
    const escortPowerMul = (flight.escortExtended === true || flight.longRange === true)
      ? Math.max(0.8, Math.min(1, Number.isFinite(flight.escortPowerMul) ? flight.escortPowerMul : 1)) : 1;
    const escortPower = Object.entries(flight.squadrons).reduce((a, [k, c]) => { const sp = AIRCRAFT_TYPES[k]; return (!sp || c <= 0) ? a : a + (isEscortFighter(k) ? c * sp.airCombat * (sp.traits?.dogfightBonus || 1.0) * attEvasionMul * escortPowerMul : c * sp.airCombat * 0.45 * (sp.traits?.heavyGunner ? 1.45 : 1.0)); }, 0);
    const capPower = capCount * 26 * capFighters.reduce((m, k) => Math.max(m, AIRCRAFT_TYPES[k]?.traits?.dogfightBonus || 1.0), 1.0) * radarBonus * capMul * defEvasionMul;
    const attRate = Math.min(0.48, ((capPower / Math.max(80, capPower + escortPower)) * 0.43) / Math.sqrt(attEvasionMul));
    // 撒布弾: 水平爆撃機への損失率だけ強化（護衛・急降下・雷撃・格闘戦には効かせない）。
    const ki46Ready = CLUSTER_BOMB_KEYS.filter((k) => k.startsWith('ki46')).reduce((a, k) => a + (capReady[k] || 0), 0);
    const capPoolMap = Object.fromEntries(capFighters.map((k) => [k, capReady[k] || 0]));
    const clusterMul = clusterBombMulFor(targetUnit.owner, defFact, capPoolMap, flight.squadrons, ki46Ready, ki46Ready);
    const capPowerLb = capPower * clusterMul;
    const attRateLb = clusterMul > 1 ? Math.min(0.48, ((capPowerLb / Math.max(80, capPowerLb + escortPower)) * 0.43) / Math.sqrt(attEvasionMul)) : attRate;
    // 床関数だと護衛戦力が小さいと直掩側が常時無傷になるため確率的丸め。
    const capLossExact = ((escortPower / Math.max(100, capPower + escortPower)) * capCount * 0.45 * (capFighters.some((k) => AIRCRAFT_TYPES[k]?.traits?.rugged) ? 0.78 : 1.0)) / (defFact?.techBonuses?.airSurvivabilityMul || 1.0);
    const capLoss = Math.min(capCount, Math.floor(capLossExact) + (capLossExact % 1 > 0 && rngRandom() < capLossExact % 1 ? 1 : 0));

    let lostTotal = 0, damagedTotal = 0;
    Object.keys(flight.squadrons).forEach((k) => {
      const cur = flight.squadrons[k] || 0;
      if (cur <= 0) return;
      const rate = (isLevelBomber(k) ? attRateLb : attRate) * vulnFactor(AIRCRAFT_TYPES[k]?.traits, attFact) * (0.7 + rngRandom() * 0.6);
      const split = logistics?.splitAirCombatLoss ? logistics.splitAirCombatLoss(cur, rate, rngRandom)
        : { killed: Math.min(cur, Math.round(cur * rate)), damaged: 0 };
      flight.squadrons[k] = cur - split.killed - split.damaged;
      lostTotal += split.killed; damagedTotal += split.damaged;
      if (split.damaged > 0) addDamagedToFlight(flight, { [k]: split.damaged });
      if (split.killed >= 2) logistics?.recordCatalogIntel?.(intelCatalog, targetUnit.owner, 'aircraft', k, 3, '防空空戦での撃墜戦果により機体防御・弱点を解明');
    });

    let capKilled = 0, capDamaged = 0, capScrapped = 0;
    if (capLoss > 0 && capFighters.length > 0) {
      const readyWeights = Object.fromEntries(capFighters.map((k) => [k, capReady[k] || 0]));
      const participantMap = allocateAirCountByWeight(capCount, readyWeights);
      const lossMap = allocateAirCountByWeight(capLoss, participantMap);
      Object.entries(lossMap).forEach(([k, lost]) => { if (lost >= 2) logistics?.recordCatalogIntel?.(intelCatalog, flight.owner, 'aircraft', k, 3, '護衛隊との空戦戦果により敵迎撃戦闘機の空戦特性を解明'); });
      const capSplit = applyAirCombatDamageToSource(targetType, targetUnit, lossMap, participantMap);
      capKilled = capSplit.killed; capDamaged = capSplit.damaged; capScrapped = capSplit.scrapped || 0;
    }
    const attFriendly = isFriendlyToPlayer(flight.owner, playerSide);
    const defFriendly = isFriendlyToPlayer(targetUnit.owner, playerSide);
    const attLabel = `${attFriendly ? '自軍' : '敵'}${flight.waveType === 'fighter_only' ? '攻撃戦闘機隊' : '攻撃隊'}`;
    const defLabel = `${defFriendly ? '自軍' : '敵'}直掩機`;
    const capHead = `・${radarRangeNm >= 35 ? `${radarLabel}警戒下の` : ''}${targetType === 'fleet' && !defFriendly ? '敵艦隊' : targetUnit.short}の直掩戦闘機が迎撃した。`;
    if (!lostTotal && !damagedTotal && !capKilled && !capDamaged && !capScrapped) return `${capHead}双方に損失は確認されなかった。`;
    return `${capHead}${formatAirLossClause(attLabel, lostTotal, damagedTotal, attFriendly, 0, { observer: targetUnit.owner, eraYear, turn, key: targetUnit.id, kind: 'claimAir' })}。${formatAirLossClause(defLabel, capKilled, capDamaged, defFriendly, capScrapped, { observer: flight.owner, eraYear, turn, key: targetUnit.id, kind: 'claimAirDef' }, '撃墜')}。`;
  }

  function applyAaAttrit(flight, aaPower, aaDivisor, maxRate, attFact = null, intelCatalog = null, ownerForIntel = null, intelNote = '', includeAllFighters = false) {
    const logistics = global.SolomonLogistics;
    let shotDown = 0, damagedDown = 0;
    Object.keys(flight.squadrons).forEach((k) => {
      const cur = flight.squadrons[k] || 0, sp = AIRCRAFT_TYPES[k], tr = sp?.traits || {};
      if (cur <= 0 || (!includeAllFighters && isEscortFighter(k) && !tr.strafeBonus)) return;
      const ordMul = attFact ? getOrdnanceFlightModifiers(k, flight.owner, flight.torpedoMode, flight.bombType, attFact).aaVulnMul : 1.0;
      const jetMul = tr.jetSpeed ? 0.72 : 1.0;
      const rate = Math.min(maxRate, (aaPower / aaDivisor) * Math.max(0.45, 16 / Math.max(8, sp?.defense || 12)) * vulnFactor(tr, attFact) * ordMul * jetMul * (includeAllFighters && isEscortFighter(k) ? 1.35 : 1.0)) * (0.6 + rngRandom() * 0.8);
      const split = logistics?.splitAirCombatLoss ? logistics.splitAirCombatLoss(cur, rate, rngRandom)
        : { killed: Math.min(cur, Math.round(cur * rate)), damaged: 0 };
      flight.squadrons[k] = cur - split.killed - split.damaged; shotDown += split.killed; damagedDown += split.damaged;
      if (split.damaged > 0) addDamagedToFlight(flight, { [k]: split.damaged });
      if (split.killed >= 2 && ownerForIntel && intelNote) logistics?.recordCatalogIntel?.(intelCatalog, ownerForIntel, 'aircraft', k, 3, intelNote);
    });
    return { killed: shotDown, damaged: damagedDown };
  }

  function applyFighterStrafeToShip(ship, strafePow, pen, logs, reportFriendly = true) {
    const shipApi = global.SolomonShips;
    if (!shipApi || !ship || ship.sunk) return;
    if (!ship.parts?.length) shipApi.ensureShipState(ship);
    if (['DD', 'APD'].includes(shipApi.SHIP_CLASSES[ship.classKey]?.role || 'DD')) {
      const upperParts = (ship.parts || []).filter((p) => (shipApi.PART_TYPES[p.type]?.zone || 'upper') === 'upper' && p.hp > 0);
      const target = upperParts[Math.floor(rngRandom() * upperParts.length)];
      if (!target) return;
      { const beforeHp = target.hp; target.hp = Math.max(0, target.hp - Math.min(18, Math.max(4, Math.round(strafePow * (0.45 + rngRandom() * 0.35))))); shipApi.recordShipDamage?.(ship, 'strafe', 1, beforeHp - target.hp); }
      if (reportFriendly) logs.push(`${ship.name}の上部構造に機銃掃射が命中した！`);
      if (rngRandom() < (target.type === 'torpedo' ? 0.14 : 0.12)) { target.fire = Math.min(2, target.fire + 1); if (reportFriendly) logs.push(`・掃射により${ship.name}で火災発生を確認！`); }
      return;
    }
    shipApi.applyHitToShip(ship, { kind: 'shell', category: 'strafe', penetration: pen, power: Math.min(16, strafePow), fireBonus: 0.06, reportFriendly }).forEach((m) => logs.push(m));
  }

  function burnBaseSupplies(base, totalPower, bunkerMit, supScale, logs) {
    // 工業・資源の個性: 製鉄所・精油所・油田の集積は燃え広がりやすい
    totalPower *= global.SolomonLogistics?.getBaseIndustryTrait?.(base)?.burnMul || 1;
    if (hasAvgasField(base)) {
      let burnFuelTotal = 0;
      global.SolomonConstants.FUEL_KEYS.forEach((fk) => {
        const v = Math.min(base[fk] || 0, Math.round(totalPower * 0.12 * bunkerMit * supScale));
        if (v > 0) { base[fk] = Math.max(0, base[fk] - v); burnFuelTotal += v; }
      });
      global.SolomonLogistics?.syncBaseFuelTotal?.(base);
      const burnAmmo = Math.min(base.ammo || 0, Math.round(totalPower * 0.26 * bunkerMit * supScale));
      const burnFood = Math.min(base.food || 0, Math.round(totalPower * 0.20 * bunkerMit * supScale));
      base.ammo = Math.max(0, (base.ammo || 0) - burnAmmo);
      base.food = Math.max(0, (base.food || 0) - burnFood);
      if (burnFuelTotal + burnAmmo + burnFood > 0) {
        logs.push('・露出した燃料・弾薬集積所が銃爆撃で引火炎上（焼失量は未確認）。');
      }
      return burnFuelTotal + burnAmmo + burnFood > 0;
    }

    const [burnFuel, burnAmmo, burnFood] = [0.32, 0.26, 0.20].map((r, i) => {
      const k = ['fuel', 'ammo', 'food'][i], v = Math.min(base[k] || 0, Math.round(totalPower * r * bunkerMit * supScale));
      base[k] = Math.max(0, (base[k] || 0) - v); return v;
    });
    if (burnFuel + burnAmmo + burnFood > 0) logs.push('・露出した燃料・弾薬集積所が銃爆撃で引火炎上（焼失量は未確認）。');
    return burnFuel + burnAmmo + burnFood > 0;
  }

  function resolveBaseAirStrike(flight, targetBase, originUnit, phase = 'day', factions = null, intelCatalog = null, turn = 1, eraYear = null, intelTurn = null, playerSide = null) {
    const logs = [], logistics = global.SolomonLogistics;
    if (!targetBase || targetBase.owner === flight.owner || logistics?.isAlliedFaction?.(flight.owner, targetBase.owner)) return [`${isFriendlyToPlayer(flight.owner, playerSide) ? flight.name : '敵攻撃隊'}が目標地点へ到達しましたが、攻撃対象の敵拠点が存在しません。`];

    const isFighterSweep = flight.waveType === 'fighter_only', attFact = factions?.[flight.owner] || null, defFact = factions?.[targetBase.owner] || null;
    const defSpec = logistics?.summarizeBaseDefense ? logistics.summarizeBaseDefense(targetBase, defFact) : { aaPower: 20, bunkerBonus: 0, radarRangeNm: 0 };
    const bearing = logistics?.bearingToCompass ? logistics.bearingToCompass(logistics.calcBearingDeg(targetBase.lat, targetBase.lon, originUnit ? originUnit.lat : flight.lat, originUnit ? originUnit.lon : flight.lon)) : '不明';
    const hasAirFac = ['airfield', 'seaplane'].includes(targetBase.airType) && (targetBase.airbaseLv || 0) > 0;
    const mode = (flight.baseStrikeMode === 'troops' || !hasAirFac) ? 'troops' : 'airfield';

    const attFriendlyBase = isFriendlyToPlayer(flight.owner, playerSide);
    const defFriendlyBase = isFriendlyToPlayer(targetBase.owner, playerSide);
    const flightLabelBase = attFriendlyBase ? flight.name : `敵${isFighterSweep ? '戦闘機隊' : '攻撃隊'}`;
    const flightSummaryBase = attFriendlyBase ? formatAirSummary(flight.squadrons)
      : `推定${logistics?.approxAirLossText?.(sumSquadrons(flight.squadrons)) || '多数'}`;
    logs.push(isFighterSweep ? `【拠点低空銃撃・制空掃討】${bearing}方向より${flightLabelBase}（${flightSummaryBase}）が${targetBase.name}へ超低空で突入した！` : `【拠点空襲】${bearing}方向より${flightLabelBase}（${flightSummaryBase}）が${targetBase.name}上空へ突入した！`);
    activeAirKeys(flight).forEach((k) => logistics?.recordCatalogIntel?.(intelCatalog, targetBase.owner, 'aircraft', k, 2, `${targetBase.short}防空戦時の目撃報告により飛来機種を確認`));

    const capMsg = resolveCapInterception(flight, 'base', targetBase, defSpec.radarRangeNm || 0, 1.0, phase, intelCatalog, '防空電探', attFact, defFact, turn, playerSide, eraYear);
    if (capMsg) logs.push(capMsg);

    // 護衛戦闘機も掃射に寄与するため（2026-12-26）、標準編隊でも対空砲火の対象に含める。
    const aaResult = applyAaAttrit(flight, defSpec.aaPower || 15, isFighterSweep ? 270 : 340, isFighterSweep ? 0.50 : 0.42, attFact, intelCatalog, targetBase.owner, `${targetBase.short}基地防空砲火での撃墜戦果から機体防御・弱点を解明`, true);
    const aaShotDown = aaResult.killed, aaDamaged = aaResult.damaged;
    if (aaShotDown > 0 || aaDamaged > 0) {
      targetBase.ammo = Math.max(0, (targetBase.ammo || 0) - Math.min(targetBase.ammo || 0, Math.max(4, (aaShotDown + aaDamaged) * 3)));
      const attFriendly = isFriendlyToPlayer(flight.owner, playerSide);
      logs.push(`・${targetBase.short}の対空砲火を受けた。${formatAirLossClause(`${attFriendly ? '自軍' : '敵'}${isFighterSweep ? '低空銃撃機' : '攻撃隊'}`, aaShotDown, aaDamaged, attFriendly, 0, { observer: targetBase.owner, eraYear, turn, key: targetBase.id, kind: 'claimAirAa' })}。`);
      (targetBase.groundUnits || []).forEach((u) => Object.entries(u.equipment || {}).forEach(([wk, cnt]) => { if (cnt > 0 && logistics?.GROUND_WEAPON_TYPES?.[wk]?.category === 'antiAir') logistics?.recordCatalogIntel?.(intelCatalog, flight.owner, 'weapons', wk, 2, `${targetBase.short}空襲時の対空弾幕を受け高射火器を確認`); }));
    }

    const baseOwner = global.SolomonConstants.SPEC_AXIS_FACTIONS.includes(flight.owner) ? 'JP' : 'US';
    const bombSpec = BOMB_PROFILES[baseOwner]?.[flight.bombType || 'gp'] || BOMB_PROFILES.JP.gp;
    const techBombMul = (attFact?.techBonuses?.bombHitMul || 1.0) * (attFact?.techBonuses?.guidedMunitionMul || 1.0);
    let totalBombPower = 0, strafePower = 0;
    Object.entries(flight.squadrons).forEach(([k, cnt]) => {
      const sp = AIRCRAFT_TYPES[k], tr = sp?.traits || {};
      if (cnt <= 0 || !sp) return;
      if (isEscortFighter(k)) {
        // 護衛戦闘機の掃射寄与（2026-12-26）: 標準編隊でも制空確保後・帰路の
        // 飛行場掃射として係数0.35で寄与する。掃射特性持ちは0.65、戦闘機のみ
        // 編隊は1.15。係数は最大の1つだけ適用し、撒布弾（タ弾）取得時の対象機は
        // 寄与×1.10を1回だけ掛ける（二重計上しない）。対艦には効かせない。
        const clusterActive = Boolean(tr.clusterBomb) && hasClusterBombTech(flight.owner, attFact);
        const coef = isFighterSweep ? 1.15 : (tr.strafeBonus ? 0.65 : 0.35);
        strafePower += cnt * (sp.strafePower || sp.bombPower || 12) * (tr.strafeBonus || 1.0) * coef * (clusterActive ? clusterGroundMulFor(flight.owner, attFact) : 1);
        return;
      }
      totalBombPower += cnt * (sp.levelBombPower ?? sp.bombPower) * (bombSpec.powerMul || 1.0) * techBombMul * (sp.category === 'diveBomber' ? 1.15 : sp.category === 'levelBomber' ? 0.95 : 0.90) * (0.82 + rngRandom() * 0.36);
    });

    let totalGroundStrike = totalBombPower + strafePower;
    if (totalGroundStrike <= 0) {
      logistics?.recordBaseIntelSnapshot?.(targetBase, flight.owner, { turn, intelTurn: intelTurn ?? turn, eraYear: eraYear ?? undefined, reconDoctrine: factions?.[flight.owner]?.reconDoctrine || null, sigintBonus: factions?.[flight.owner]?.techBonuses?.sigintBonus || 0, phase, spotterName: flight.shortName || flight.name, detailLevel: 1, isCombatReport: true, combatReportText: `上空突入するも迎撃により襲撃未遂（${capMsg ? '直掩機迎撃' : '対空砲火'}確認）` });
      logs.push(`・${flightLabelBase}は迎撃により有効な地上攻撃を実施できず離脱しました。`);
      return logs;
    }

    // 原子爆弾（決戦兵器）: 専用命令（atomicStrike）＋戦略爆撃機＋同盟単位で1回のみ。
    const hasStrategicBomber = Object.entries(flight.squadrons).some(([k, cnt]) => cnt > 0 && isStrategicBomber(k));
    if (flight.atomicStrike && hasStrategicBomber && totalBombPower > 0 && isAtomicStrikeAvailable(factions, flight.owner)) {
      atomicAllianceMembers(flight.owner).forEach((m) => { if (factions?.[m]) factions[m].nukeUsed = true; });
      totalBombPower *= 8; totalGroundStrike = totalBombPower + strafePower;
      logs.push(`【決戦兵器】${targetBase.name}上空で原子爆弾が炸裂！施設・守備・駐機に甚大な被害（原子爆弾は同盟単位で消費済み）。`);
    }
    const bunkerMit = 1 - Math.min(isFighterSweep ? 0.82 : 0.60, (defSpec.bunkerBonus || 0) * (isFighterSweep ? 1.15 : 0.80));
    // 地形の個性: 洞窟・稜線は守備・集積への爆撃被害を和らげるが、露出した
    // 滑走路と駐機は守らない（軽減側は滑走路・駐機へ掛けない。集中による
    // 増大側は滑走路・駐機にも効く）。
    const traitShellingMul = logistics?.getBaseTerrainTrait?.(targetBase)?.shellingMul || 1;
    totalGroundStrike *= traitShellingMul;
    totalBombPower *= Math.max(1, traitShellingMul);
    let rwAdd = 0;
    if (isFighterSweep) { if (targetBase.airType === 'airfield' && (targetBase.airbaseLv || 0) > 0) logs.push('・機銃掃射のため、滑走路本体への大きな破壊は確認されなかった（駐機場・露出した施設へ銃撃が集中）。'); }
    else if (targetBase.airType === 'airfield' && (targetBase.airbaseLv || 0) > 0) {
      rwAdd = Math.min(55, Math.max(1, Math.round((totalBombPower / 24) * bunkerMit * (mode === 'airfield' ? 1.0 : 0.25))));
      targetBase.runwayDamage = Math.min(100, (targetBase.runwayDamage || 0) + rwAdd);
      logs.push(defFriendlyBase ? `・爆弾が滑走路・誘導路へ着弾し、${targetBase.short}の滑走路は「${logistics?.runwayDamageBandLabel?.(targetBase.runwayDamage) || '損傷'}」の状態になった。` : `・爆弾が滑走路・誘導路へ着弾した模様で、${targetBase.short}の滑走路は「${logistics?.runwayDamageBandLabel?.(targetBase.runwayDamage) || '損傷'}」と推定される。`);
    } else if (targetBase.airType === 'seaplane' && (targetBase.airbaseLv || 0) > 0) logs.push(`・${targetBase.short}は水上機基地のため、爆弾・銃撃は水上機係留施設・桟橋周辺へ着弾した${defFriendlyBase ? '' : '模様'}。`);

    // 駐機被害は案A分割型（2026-12-27）: 現行撃破率pを撃破0.65p・損傷1.05pへ分け、
    // 損傷機は修理キューへ移す（修理中機は影響率0.4で再判定）。上限は第5段階
    // （2026-12-29）に0.30→0.38へ。史実の大規模砲撃・空襲では駐機の
    // 約半数が破壊・損傷しており、従来上限では頭打ちだった。除数2400は維持。
    const parkedProb = Math.min(0.38, (((totalGroundStrike / Math.min(1, traitShellingMul)) * (isFighterSweep ? 1.45 : 1.0)) / 2400) * (1 - (defSpec.bunkerBonus || 0)) * (mode === 'airfield' ? 1.15 : 0.45));
    const parkedDmg = logistics?.applyParkedAirDamage
      ? logistics.applyParkedAirDamage(targetBase, parkedProb, rngRandom)
      : { destroyed: 0, damaged: 0, light: 0, heavy: 0, parkedBefore: 0, destroyedByKey: {}, damagedByKey: {} };
    const destroyedPlanes = parkedDmg.destroyed, damagedPlanes = parkedDmg.damaged, scrappedPlanes = parkedDmg.scrapped || 0, worsenedPlanes = parkedDmg.queueWorsened || 0, parkedBefore = parkedDmg.parkedBefore;
    const destroyedDetail = Object.entries(parkedDmg.destroyedByKey).map(([k, v]) => `${AIRCRAFT_TYPES[k]?.short || k} ${v}機`);
    const damagedDetail = Object.entries(parkedDmg.damagedByKey).map(([k, v]) => `${AIRCRAFT_TYPES[k]?.short || k} ${v}機`);
    const scrappedDetail = Object.entries(parkedDmg.scrappedByKey || {}).map(([k, v]) => `${AIRCRAFT_TYPES[k]?.short || k} ${v}機`);
    Object.keys(parkedDmg.destroyedByKey).forEach((k) => logistics?.recordCatalogIntel?.(intelCatalog, flight.owner, 'aircraft', k, 2, `${targetBase.short}空襲時の地上炎上撃破報告により駐留機種を確認`));
    // 駐機被害の報告（2026-12-26）: 撃破ゼロでも1行出す。攻撃側には駐機の有無を
    // 漏らさない同一文面とし、防御側がプレイヤー（同盟含む）の場合は自軍損害として
    // 正確な機数・内訳を出す。攻撃側の戦果は概数表示を維持する。
    const defenderIsPlayerSide = Boolean(playerSide) && (targetBase.owner === playerSide || logistics?.isAlliedFaction?.(targetBase.owner, playerSide));
    const damagedNote = damagedPlanes > 0
      ? `損傷機${damagedPlanes}機（${damagedDetail.join('、')}${parkedDmg.light > 0 ? `・小破${parkedDmg.light}機` : ''}${parkedDmg.heavy > 0 ? `・中破${parkedDmg.heavy}機` : ''}）`
      : '';
    if (destroyedPlanes > 0) {
      logs.push(defenderIsPlayerSide
        ? `・駐機場への${isFighterSweep ? '低空機銃掃射' : '爆撃・機銃掃射'}により自軍駐機${destroyedPlanes}機（${destroyedDetail.join('、')}）を地上で喪失しました。`
        : `・駐機場への${isFighterSweep ? '低空機銃掃射' : '爆撃・機銃掃射'}により敵駐機${logistics?.approxAirLossText?.(destroyedPlanes, { observer: flight.owner, eraYear, turn, key: targetBase.id, kind: 'claimAir' }) || '数機'}を地上撃破と報告（機種内訳は未確認）！`);
      if (damagedPlanes > 0 || scrappedPlanes > 0 || worsenedPlanes > 0) logs.push(defenderIsPlayerSide
        ? `・${damagedPlanes > 0 ? `${damagedNote}は修理へ回りました。` : ''}${worsenedPlanes > 0 ? `修理中の機${worsenedPlanes}機の損傷が悪化しました。` : ''}${scrappedPlanes > 0 ? `廃棄${scrappedPlanes}機（${scrappedDetail.join('、')}・修理不能）となりました。` : ''}`
        : '・損傷を与えた機体もある模様（機数・修理状況は未確認）。');
    } else if (damagedPlanes > 0 || scrappedPlanes > 0 || worsenedPlanes > 0) {
      logs.push(defenderIsPlayerSide
        ? `・駐機場への${isFighterSweep ? '低空機銃掃射' : '爆撃・機銃掃射'}により自軍駐機の撃破はなかったが、${damagedPlanes > 0 ? `${damagedNote}が修理へ回りました。` : ''}${worsenedPlanes > 0 ? `修理中の機${worsenedPlanes}機の損傷が悪化しました。` : ''}${scrappedPlanes > 0 ? `廃棄${scrappedPlanes}機（${scrappedDetail.join('、')}・修理不能）となりました。` : ''}`
        : `・駐機場への${isFighterSweep ? '低空機銃掃射' : '爆撃・機銃掃射'}による撃破は確認されず、損傷を与えた機体もある模様（機数・修理状況は未確認）。`);
    } else if (defenderIsPlayerSide) {
      logs.push(parkedBefore > 0
        ? `・駐機場への${isFighterSweep ? '低空機銃掃射' : '爆撃・機銃掃射'}を受けましたが、駐機被害はありませんでした（駐機${parkedBefore}機は無事）。`
        : `・駐機場への${isFighterSweep ? '低空機銃掃射' : '爆撃・機銃掃射'}を受けましたが、駐機機がなく駐機被害はありませんでした。`);
    } else {
      logs.push(`・駐機場への${isFighterSweep ? '低空機銃掃射' : '爆撃・機銃掃射'}による駐機被害は確認されず（駐機の有無・被害の有無は未確認）。`);
    }

    let totalCas = 0, destroyedEq = 0;
    if (Array.isArray(targetBase.groundUnits) && targetBase.groundUnits.length > 0) {
      const troopMul = mode === 'troops' ? 1.55 : 0.55;
      const casRate = isFighterSweep ? Math.min(0.055, (totalGroundStrike / 7500) * troopMul * bunkerMit) : Math.min(0.28, (totalGroundStrike / 3200) * troopMul * bunkerMit);
      const orgDrop = isFighterSweep ? Math.min(18, Math.max(2, Math.round((totalGroundStrike / 38) * troopMul * bunkerMit))) : Math.min(24, Math.max(2, Math.round((totalGroundStrike / 65) * troopMul * bunkerMit)));
      const weaponTypes = logistics?.GROUND_WEAPON_TYPES || {}, validCats = isFighterSweep ? ['antiAir', 'infantryWeapon'] : ['coastalArtillery', 'antiAir', 'infantryWeapon', 'artillery'];
      targetBase.groundUnits.forEach((u) => {
        if ((u.manpower || 0) <= 0 || u.marching) return; // 行軍中は拠点空襲の対象外
        // 自軍・同盟軍・非交戦第三国は敵損害にしない（拠点所有者と交戦中の部隊のみ）
        if (u.owner === flight.owner || logistics?.isAlliedFaction?.(flight.owner, u.owner)) return;
        if (u.owner !== targetBase.owner && !(logistics?.areFactionsAtWar?.(flight.owner, u.owner))) return;
        const lostMen = Math.min(u.manpower, Math.max(1, Math.round(u.manpower * casRate * (0.75 + rngRandom() * 0.5))));
        u.manpower = Math.max(0, u.manpower - lostMen); u.orgPct = Math.max(10, (u.orgPct ?? 100) - orgDrop); totalCas += lostMen; global.SolomonHistorical?.applyEquipmentAttrition?.(u, lostMen / Math.max(1, u.manpower + lostMen));
        Object.entries(u.equipment || {}).forEach(([wk, cnt]) => { if (cnt > 0 && validCats.includes(weaponTypes[wk]?.category)) { let lw = 0; for (let i = 0; i < cnt; i++) if (rngRandom() < casRate * 1.1) lw++; if (lw > 0) { u.equipment[wk] = Math.max(0, cnt - lw); destroyedEq += lw; } } });
      });
      targetBase.groundUnits = targetBase.groundUnits.filter((u) => (u.manpower || 0) > 0 || u.marching);
    }
    if (totalCas > 0) logs.push(defFriendlyBase
      ? `・地上施設・陣地への${isFighterSweep ? '機銃掃射' : '爆撃'}により、自軍守備部隊に${totalCas.toLocaleString()}名の損害が出た${destroyedEq > 0 ? '（軽火器・機銃の破損もあり）' : ''}。`
      : `・地上施設・陣地への${isFighterSweep ? '機銃掃射' : '爆撃'}により、敵守備部隊に${logistics?.approxMenText?.(totalCas, { observer: flight.owner, eraYear, turn, key: targetBase.id, kind: 'claimMen' }) || '多数'}の損害を与えたと推定${destroyedEq > 0 ? '（火器の破損も推定）' : ''}。`);

    const burnedSup = burnBaseSupplies(targetBase, totalGroundStrike, bunkerMit, isFighterSweep ? 0.35 : 1.0, logs);
    const strikeNotes = [rwAdd > 0 ? `滑走路は${logistics?.runwayDamageBandLabel?.(targetBase.runwayDamage) || '損傷'}と推定` : '', destroyedPlanes > 0 ? `地上駐機${logistics?.approxAirLossText?.(destroyedPlanes, { observer: flight.owner, eraYear, turn, key: targetBase.id, kind: 'claimAir' }) || '数機'}撃破と報告${damagedPlanes + scrappedPlanes + worsenedPlanes > 0 ? '・損傷機もある模様' : ''}` : damagedPlanes + scrappedPlanes + worsenedPlanes > 0 ? '地上駐機の撃破は確認されず・損傷機もある模様' : '駐機被害は確認されず', totalCas > 0 ? `地上部隊へ${isFighterSweep ? '機銃掃射' : '爆撃'}損害確認` : '', burnedSup ? '集積所炎上確認' : '', (aaShotDown > 0 || aaDamaged > 0) ? '対空砲火確認' : ''].filter(Boolean);
    logistics?.recordBaseIntelSnapshot?.(targetBase, flight.owner, { turn, intelTurn: intelTurn ?? turn, eraYear: eraYear ?? undefined, reconDoctrine: factions?.[flight.owner]?.reconDoctrine || null, sigintBonus: factions?.[flight.owner]?.techBonuses?.sigintBonus || 0, phase, spotterName: flight.shortName || flight.name, detailLevel: 2, isCombatReport: true, runwayDamageKnown: rwAdd > 0 ? targetBase.runwayDamage : null, combatReportText: strikeNotes.length ? strikeNotes.join('・') : `${isFighterSweep ? '銃撃' : '爆撃'}実施（地上被害詳細不明）` });

    if (sumSquadrons(flight.squadrons) > 0) logs.push(`・襲撃終了後、残存機は${bearing}方向へ離脱しました。`);
    return logs;
  }

  function resolveAirStrike(flight, targetFleet, originUnit, phase = 'day', factions = null, intelCatalog = null, turn = null, playerSide = null, eraYear = null) {
    const logs = [], shipApi = global.SolomonShips, logistics = global.SolomonLogistics;
    const targetShips = (targetFleet?.ships || []).filter((sh) => !sh.sunk);
    if (!targetShips.length) return [`${isFriendlyToPlayer(flight.owner, playerSide) ? flight.name : '敵攻撃隊'}が目標海域に到達しましたが、敵艦隊はすでに存在しません。`];

    const isFighterSweep = flight.waveType === 'fighter_only', attFact = factions?.[flight.owner] || null, defFact = factions?.[targetFleet.owner] || null;
    const baseOwner = global.SolomonConstants.SPEC_AXIS_FACTIONS.includes(flight.owner) ? 'JP' : 'US';
    const bombSpec = BOMB_PROFILES[baseOwner]?.[flight.bombType || 'gp'] || BOMB_PROFILES.JP.gp, torpSpec = getActiveTorpedoSpec(flight.owner, attFact);
    const ordLabel = formatStrikeOrdnanceLabel(flight.squadrons, flight.owner, flight.torpedoMode, flight.bombType, attFact, flight.waveType);
    const fleetRearming = (targetFleet?.ordnanceState?.rearmTurnsLeft || 0) > 0;
    const form = shipApi?.getFormationSpec ? shipApi.getFormationSpec(targetFleet.formation, defFact?.doctrine) : { name: '複縦陣', capMul: 1.0, evasionMul: 1.0 };
    const bearing = logistics?.bearingToCompass ? logistics.bearingToCompass(logistics.calcBearingDeg(targetFleet.lat, targetFleet.lon, originUnit ? originUnit.lat : flight.lat, originUnit ? originUnit.lon : flight.lon)) : '不明';
    const attFriendly = isFriendlyToPlayer(flight.owner, playerSide);
    const flightSummary = attFriendly ? formatAirSummary(flight.squadrons)
      : `推定${logistics?.approxAirLossText?.(sumSquadrons(flight.squadrons)) || '多数'}`;
    const defFriendlyFleet = isFriendlyToPlayer(targetFleet.owner, playerSide);
    logs.push(`【${isFighterSweep ? '低空銃撃襲撃' : '空襲発生'}】${bearing}方向より${attFriendly ? flight.name : `敵${isFighterSweep ? '戦闘機隊' : '攻撃隊'}`}（${flightSummary} / ${ordLabel}）が${defFriendlyFleet ? targetFleet.name : '敵艦隊'}${defFriendlyFleet ? `（${form.name}）` : ''}へ突入した！`);

    activeAirKeys(flight).forEach((k) => logistics?.recordCatalogIntel?.(intelCatalog, targetFleet.owner, 'aircraft', k, 2, '空襲迎撃時の目撃報告により飛来機種・兵装を確認'));
    targetShips.forEach((sh) => logistics?.recordCatalogIntel?.(intelCatalog, flight.owner, 'ships', sh.classKey, 2, '攻撃隊の突入時報告により艦型・対空陣形を確認'));

    const defSum = shipApi ? shipApi.summarizeFleetShips(targetFleet, defFact) : { totalAa: 40, maxAirRadarNm: 0 };
    const capMsg = resolveCapInterception(flight, 'fleet', targetFleet, defSum.maxAirRadarNm || 0, form.capMul || 1.0, phase, intelCatalog, '対空電探', attFact, defFact, turn, playerSide, eraYear);
    if (capMsg) logs.push(capMsg);

    const aaResult = applyAaAttrit(flight, defSum.totalAa || 30, isFighterSweep ? 300 : 380, isFighterSweep ? 0.52 : 0.45, attFact, intelCatalog, targetFleet.owner, '艦隊対空砲火での撃墜戦果から防御・炎上耐性を解明', isFighterSweep);
    if (aaResult.killed > 0 || aaResult.damaged > 0) { targetFleet.ammoPct = Math.max(0, (targetFleet.ammoPct ?? 100) - Math.min(8, Math.ceil((aaResult.killed + aaResult.damaged) * 0.8))); logs.push(`・${defFriendlyFleet ? targetFleet.short : '敵艦隊'}${defFriendlyFleet ? `（${form.name}）` : ''}の対空砲火を受けた。${formatAirLossClause(`${attFriendly ? '自軍' : '敵'}${isFighterSweep ? '戦闘機隊' : '攻撃隊'}`, aaResult.killed, aaResult.damaged, attFriendly, 0, { observer: targetFleet.owner, eraYear, turn, key: targetFleet.id, kind: 'claimAirAa' })}。`); } // 敵損害は概数＋損傷の有無まで（第2段階）

    const weightedTargets = [], strafeTargets = [];
    targetShips.forEach((sh) => {
      const role = shipApi?.SHIP_CLASSES[sh.classKey]?.role || 'DD';
      const w = global.SolomonConstants.CARRIER_ROLES.includes(role) ? 6 : role === 'BB' ? 4 : ['CA', 'CS', 'AV', 'TP'].includes(role) ? 3 : 1;
      for (let i = 0; i < w; i++) weightedTargets.push(sh);
      if (isLightStrafeTargetRole(role)) { const sw = ['TP', 'PB', 'APD'].includes(role) ? 5 : 3; for (let i = 0; i < sw; i++) strafeTargets.push(sh); }
    });

    const hitDivisor = Math.max(0.75, (form.evasionMul || 1.0) * (targetFleet.zigzag ? 1.12 : 1.0));
    const techBombHitMul = (attFact?.techBonuses?.bombHitMul || 1.0) * (attFact?.techBonuses?.guidedMunitionMul || 1.0);
    let totalHits = 0, totalStrafeHits = 0, tpHits = 0, airSunkSeen = 0;
    const deckClaim = { destroyed: 0, damaged: 0 };
    Object.entries(flight.squadrons).forEach(([k, cnt]) => {
      const sp = AIRCRAFT_TYPES[k], tr = sp?.traits || {}, isStrafe = isEscortFighter(k) && (isFighterSweep || Boolean(tr.strafeBonus));
      if (cnt <= 0 || !sp || (isEscortFighter(k) && !isStrafe)) return;

      if (isStrafe) {
        if (!strafeTargets.length) return;
        let unitStrafeHits = 0;
        for (let i = 0; i < cnt; i++) {
          if (rngRandom() < (sp.antiShipHit * (tr.strafeBonus || 1.15)) / hitDivisor) {
            unitStrafeHits++; totalStrafeHits++;
            const victim = strafeTargets[Math.floor(rngRandom() * strafeTargets.length)];
            if (victim && !victim.sunk) { if (shipApi?.SHIP_CLASSES[victim.classKey]?.role === 'TP') tpHits++; applyFighterStrafeToShip(victim, sp.strafePower || sp.bombPower || 12, sp.penetration, logs, defFriendlyFleet); }
          }
        }
        if (unitStrafeHits > 0) { logs.push(attFriendly ? `・${sp.short}隊が低空から駆逐艦・輸送船等の軽装甲目標へ機銃掃射を実施した（${logistics?.approxCountText?.(unitStrafeHits, { observer: playerSide, key: targetFleet.id, kind: 'claimStrafe' }, '機') || '数機'}が有効掃射と報告）。` : '・敵戦闘機隊が低空から駆逐艦・輸送船等の軽装甲目標へ機銃掃射を実施した模様。'); if (tr.strafeBonus) logistics?.recordCatalogIntel?.(intelCatalog, targetFleet.owner, 'aircraft', k, 3, '大口径機銃による低空掃射攻撃を確認'); }
        return;
      }

      const useTorp = sp.canTorpedo && flight.torpedoMode === 'torpedo', kind = useTorp ? 'torpedo' : 'bomb';
      const baseHit = useTorp ? (sp.antiShipHit * torpSpec.hitMul * (tr.torpSpecialist || 1.0)) : ((sp.levelBombHit ?? sp.antiShipHit) * bombSpec.hitMul * techBombHitMul * (tr.diveAccuracy || 1.0) * (tr.levelBombShipPenalty || 1.0));
      const basePow = useTorp ? Math.round(sp.bombPower * torpSpec.powerMul) : Math.round((sp.levelBombPower ?? sp.bombPower) * bombSpec.powerMul);
      const basePen = useTorp ? Math.max(1, Math.round(sp.penetration * torpSpec.penMul)) : Math.max(1, Math.round((sp.levelBombPen ?? sp.penetration) * bombSpec.penMul));

      for (let i = 0; i < cnt; i++) {
        if (rngRandom() < (baseHit / hitDivisor)) {
          totalHits++;
          const victim = weightedTargets[Math.floor(rngRandom() * weightedTargets.length)];
          if (victim && !victim.sunk && shipApi?.applyHitToShip) {
            const victimRole = shipApi.SHIP_CLASSES[victim.classKey]?.role;
            if (victimRole === 'TP') tpHits++;
            const effPen = (!useTorp && tr.lightBombVsHeavyArmor && (victimRole === 'BB' || victimRole === 'CA')) ? Math.max(1, Math.round(basePen * 0.78)) : basePen;
            const victimHasTorpPlanes = global.SolomonConstants.CARRIER_ROLES.includes(victimRole) && Object.entries(victim.airUnits || {}).some(([tk, tv]) => tv > 0 && isTorpedoCapable(tk));
            const wasSunkAir = victim.sunk;
            shipApi.applyHitToShip(victim, { kind, penetration: effPen, power: basePow, fireBonus: useTorp ? 0 : bombSpec.fireBonus, isRearming: fleetRearming && victimHasTorpPlanes, reportFriendly: defFriendlyFleet, claimSink: deckClaim }).forEach((m) => logs.push(m));
            if (!wasSunkAir && victim.sunk) airSunkSeen++;
            if (victim.sunk) logistics?.recordCatalogIntel?.(intelCatalog, flight.owner, 'ships', victim.classKey, 3, '航空攻撃による撃沈戦果を通じ防空・装甲弱点を解明');
          }
        }
      }
    });

    if ((deckClaim.destroyed > 0 || deckClaim.damaged > 0) && !defFriendlyFleet) {
      logs.push(deckClaim.destroyed > 0
        ? `・敵艦隊の格納火災により搭載機${logistics?.approxAirLossText?.(deckClaim.destroyed, { observer: flight.owner, eraYear, turn, key: targetFleet.id, kind: 'claimDeckFire' }) || '数機'}が炎上したと報告${deckClaim.damaged > 0 ? '。損傷機もある模様' : ''}。`
        : '・敵艦隊の格納火災で搭載機の炎上は確認されなかったが、損傷機もある模様。');
    }
    if (totalHits > 0 && !defFriendlyFleet) logs.push(`・${attFriendly ? flight.name : '敵攻撃隊'}の爆弾・魚雷${logistics?.approxCountText?.(totalHits, { observer: playerSide, key: targetFleet.id, kind: 'claimAirHit' }, '発') || '数発'}が敵艦隊へ命中した模様${airSunkSeen > 0 ? '（沈没した艦もある模様）' : ''}。`);
    if (tpHits > 0) shipApi?.applyConvoyCargoLoss?.(targetFleet, tpHits * (isFighterSweep ? 0.08 : 0.16), logs, defFriendlyFleet);
    if (!totalHits && !totalStrafeHits) logs.push(isFighterSweep && !strafeTargets.length ? `・${attFriendly ? flight.name : '敵戦闘機隊'}は軽装甲目標が見当たらず、機銃掃射による有効打を与えられなかった。` : `・${attFriendly ? flight.name : '敵攻撃隊'}の攻撃はすべて回避され、有効弾はなかった。`);
    if (sumSquadrons(flight.squadrons) > 0) logs.push(`・攻撃終了後、残存機は${bearing}方向へ退避しました。`);
    return logs;
  }

  function processAirFlightsTurn(airFlights, fleets, bases, phase = 'day', playerSide = 'JP', factions = null, intelCatalog = null, turn = 1, eraYear = 1942, intelTurnBase = null, watchSensors = null) {
    const logistics = global.SolomonLogistics, shipApi = global.SolomonShips, logs = [], remaining = [], combatMarkers = [];
    const isWarTarget = (owner, other) => Boolean(logistics?.areFactionsAtWar?.(owner, other));
    const findRescueBase = (fl, extraNm = 0) => (bases || [])
      .filter((b) => {
        if (b.owner !== fl.owner || (b.airbaseLv || 0) <= 0 || !['airfield', 'seaplane', 'emergency'].includes(b.airType)) return false;
        const rwDmg = b.airType === 'airfield' ? (b.runwayDamage || 0) : 0;
        return rwDmg < 90 && !(rwDmg >= 80 && !activeAirKeys(fl).every(isEscortFighter));
      })
      .map((b) => ({ base: b, d: logistics.calcNauticalMiles(fl.lat, fl.lon, b.lat, b.lon) }))
      .filter((x) => x.d <= (logistics.getBaseAirSpec(x.base)?.rangeNm || 60) + extraNm)
      .sort((a, b) => a.d - b.d)[0]?.base;

    // 帰投先の会合点（推定）。基地は固定位置、艦隊は発進時の予定針路で
    // 進めた会合点。無線封止でなければ誘導で更新されるが誤差付きで、
    // 真位置そのものは目的地にしない（真値漏れ是正第1段階2027-01-01）。
    const returnDestOf = (fl, origin) => {
      if (!origin) return [fl.targetLat, fl.targetLon];
      if (fl.originType !== 'fleet') return [origin.lat, origin.lon];
      if (origin.radioSilence === false) {
        const offset = logistics.estimateFleetPositionOffset
          ? logistics.estimateFleetPositionOffset(fl.id || 'flight', fl.owner, 0, 3, { eraYear })
          : { bearingDeg: 0, distNm: 6 };
        return logistics.applyFleetPositionOffset
          ? logistics.applyFleetPositionOffset(origin.lat, origin.lon, offset)
          : [origin.lat, origin.lon];
      }
      if (!Number.isFinite(fl.returnLat) || !Number.isFinite(fl.returnLon)) {
        // 旧セーブの飛行隊は現在の発進元位置・針路を一度だけ予定として固定する
        Object.assign(fl, returnPlanFields('fleet', origin));
        fl.ageHours = Math.max(0, Math.round((fl.flownNm || 0)
          / Math.max(1, fl.speedKt || 130)));
      }
      const age = Math.max(0, Number(fl.ageHours) || 0);
      if (Number.isFinite(fl.returnCourseDeg) && (fl.returnSpeedKt || 0) > 0) {
        return logistics.calcDestinationPoint(fl.returnLat, fl.returnLon,
          fl.returnCourseDeg, fl.returnSpeedKt * age);
      }
      return [fl.returnLat, fl.returnLon];
    };
    const tryStartShadowing = (fl, origin, radiusNm, msg) => {
      if (phase === 'night') return false;
      const target = (fleets || []).filter((f) => isWarTarget(fl.owner, f.owner) && f.type !== 'SS' && (f.ships || []).some((s) => !s.sunk)).map((f) => ({ f, d: logistics.calcNauticalMiles(fl.lat, fl.lon, f.lat, f.lon) })).filter((x) => x.d <= radiusNm).sort((a, b) => a.d - b.d)[0]?.f;
      const [retLat, retLon] = returnDestOf(fl, origin);
      const retDist = origin ? logistics.calcNauticalMiles(fl.lat, fl.lon, retLat, retLon) : 120;
      if (!target || fl.flownNm + retDist + fl.speedKt * 0.7 > (fl.maxRangeNm || 400) * 2.15) return false;
      // 触接機の記録・表示位置は推定位置（接触記録の誤差と揃える）。
      // 真位置へ吸着させない（真値漏れ是正第1段階2027-01-01）。
      const intel = target.intel?.[fl.owner];
      const offset = (intel?.posEstimated
        && Number.isFinite(intel.posErrBearingDeg) && Number.isFinite(intel.posErrNm))
        ? { bearingDeg: intel.posErrBearingDeg, distNm: intel.posErrNm }
        : (logistics.estimateFleetPositionOffset
          ? logistics.estimateFleetPositionOffset(target.id || 'fleet', fl.owner,
            global.SolomonConstants.strategicTurnFromHourTurn(turn), 3,
            { eraYear, reconDoctrine: factions?.[fl.owner]?.reconDoctrine || null })
          : { bearingDeg: 0, distNm: 6 });
      fl.status = 'shadowing'; fl.targetFleetId = target.id; fl.targetShort = '敵艦隊';
      fl.shadowErrBearingDeg = offset.bearingDeg; fl.shadowErrNm = offset.distNm;
      [fl.lat, fl.lon] = logistics.applyFleetPositionOffset
        ? logistics.applyFleetPositionOffset(target.lat, target.lon, offset)
        : [target.lat, target.lon];
      activeAirKeys(fl).forEach((k) => logistics?.recordCatalogIntel?.(intelCatalog, target.owner, 'aircraft', k, 2, '艦隊上空での触接追尾時に機種を確認'));
      if (fl.owner === playerSide) logs.push(msg);
      return true;
    };

    // 拠点航空偵察の対象は飛行経路の近傍のみ。緯度経度差で先に弾き、
    // 全拠点×全飛行隊×毎時の線分距離計算を避ける
    const enemyBasesByOwner = new Map();
    const checkAirBaseRecon = (fl) => {
      if (phase === 'night') return;
      if (!enemyBasesByOwner.has(fl.owner)) {
        enemyBasesByOwner.set(fl.owner, (bases || []).filter((b) => isWarTarget(fl.owner, b.owner) && (!logistics?.isBaseKnownTo || logistics.isBaseKnownTo(b, fl.owner))));
      }
      const segLatPad = 25 / 59 + Math.abs(fl.lat - (fl.prevLat ?? fl.lat));
      const segLonPad = 25 / 20 + Math.abs(((fl.lon - (fl.prevLon ?? fl.lon) + 540) % 360) - 180);
      enemyBasesByOwner.get(fl.owner).forEach((eb) => {
        if (Math.abs(eb.lat - fl.lat) > segLatPad) return;
        if (Math.abs(((eb.lon - fl.lon + 540) % 360) - 180) > segLonPad) return;
        const d = logistics.calcPointToSegmentNm(eb.lat, eb.lon, fl.prevLat, fl.prevLon, fl.lat, fl.lon);
        if (d > 25) return;
        const isCloseRecon = phase === 'day' && d <= 10, lv = isCloseRecon ? 2 : 1;
        if (!fl.reconBaseIds) fl.reconBaseIds = [];
        if ((fl.reconBaseIds.includes(eb.id) && lv <= 1) || (lv >= 2 && fl.reconBaseIds.includes(`${eb.id}_lv2`))) return;
        fl.reconBaseIds.push(eb.id); if (lv >= 2) fl.reconBaseIds.push(`${eb.id}_lv2`);

        const snap = logistics?.recordBaseIntelSnapshot?.(eb, fl.owner, { turn, intelTurn: intelTurnBase ?? global.SolomonConstants.strategicTurnFromHourTurn(turn), phase, spotterName: fl.shortName || fl.name, detailLevel: lv, isCombatReport: false, eraYear, reconDoctrine: factions?.[fl.owner]?.reconDoctrine || null, sigintBonus: factions?.[fl.owner]?.techBonuses?.sigintBonus || 0 });
        if (fl.owner === playerSide && snap) {
          const airSummary = snap.estAirCount === 0 ? '駐機影なし' : snap.confirmedAirKeys?.length ? `駐機約${snap.estAirCount}機（${snap.confirmedAirKeys.map((k) => AIRCRAFT_TYPES[k]?.short || k).join('・')}等）` : `駐機約${snap.estAirCount}機（機種不明）`;
          logs.push(`【拠点航空偵察】${fl.shortName || fl.name}が${eb.short}上空を${isCloseRecon ? '低空で精密に偵察した' : '遠距離から偵察した'}（${snap.runwayStatus}と推定／${airSummary}${lv >= 2 && snap.observedDefenses?.length ? `／防空設備: ${snap.observedDefenses.join('・')}` : ''}）。`);
        }
      });
    };

    const checkAirAswPatrol = (fl) => {
      if (phase === 'night' || !activeAirKeys(fl).some((k) => ['recon', 'diveBomber', 'torpedoBomber'].includes(AIRCRAFT_TYPES[k]?.category))) return;
      (fleets || []).filter((f) => isWarTarget(fl.owner, f.owner) && f.type === 'SS' && (f.ships || []).some((s) => !s.sunk)).forEach((subF) => {
        if (subF.subDepth === 'deep') return;
        const aswRange = fl.mission === 'asw' ? 28 : 16;
        if (Math.abs(subF.lat - fl.lat) > aswRange / 59 + Math.abs(fl.lat - (fl.prevLat ?? fl.lat))) return;
        const d = logistics.calcPointToSegmentNm(subF.lat, subF.lon, fl.prevLat, fl.prevLon, fl.lat, fl.lon);
        if (d > (fl.mission === 'asw' ? 28 : 16)) return;
        const aliveSubs = (subF.ships || []).filter((s) => !s.sunk), subSh = aliveSubs[Math.floor(rngRandom() * aliveSubs.length)];
        const stealthDiv = Math.max(0.85, shipApi?.SHIP_CLASSES[subSh?.classKey]?.stealthBonus || 1.0);
        if (rngRandom() > Math.min(0.95, ((subF.subDepth === 'surface' ? 0.78 : 0.42) * (fl.mission === 'asw' ? 1.35 : 1.0)) / stealthDiv)) return;

        logistics?.registerFleetSighting?.(fl.owner, subF, fl.shortName || fl.name, d, 18, 'flight', turn, phase, false, false, false, intelCatalog, null, { eraYear, closeVisual: true });
        if (subSh) logistics?.recordCatalogIntel?.(intelCatalog, fl.owner, 'ships', subSh.classKey, 2, `${fl.shortName || fl.name}による対潜哨戒発見で艦型を確認`);
        if (!fl.aswAttackedIds) fl.aswAttackedIds = [];
        if (fl.aswAttackedIds.includes(subF.id)) return;
        fl.aswAttackedIds.push(subF.id);

        const isPlayerSide = fl.owner === playerSide || subF.owner === playerSide;
        const subFriendlyP = subF.owner === playerSide || logistics?.isAlliedFaction?.(subF.owner, playerSide);
        if (isPlayerSide) logs.push(`【対潜哨戒攻撃】${fl.owner === playerSide || logistics?.isAlliedFaction?.(fl.owner, playerSide) ? (fl.shortName || fl.name) : '敵哨戒機'}が${subF.subDepth === 'surface' ? '浮上航行中' : '潜望鏡深度'}の${subFriendlyP ? subF.short : '敵潜水艦'}を発見し、対潜爆弾を投下した！`);
        if (subSh && rngRandom() < (subF.subDepth === 'surface' ? 0.46 : 0.30) / stealthDiv) {
          const hitLogs = shipApi?.applyHitToShip ? shipApi.applyHitToShip(subSh, { kind: 'depthCharge', penetration: 10, power: 34, reportFriendly: subF.owner === playerSide || logistics?.isAlliedFaction?.(subF.owner, playerSide) }) : [];
          if (isPlayerSide) { logs.push(...hitLogs); if (!subFriendlyP) logs.push(`・対潜爆弾が敵潜水艦の至近で炸裂し、損傷を与えた模様${subSh.sunk ? '（沈没した模様）' : ''}。`); combatMarkers.push({ lat: fl.lat, lon: fl.lon, label: `対潜爆撃:${subFriendlyP ? subF.short : '敵潜水艦'}`, kind: 'asw' }); }
          if (subSh.sunk) logistics?.recordCatalogIntel?.(intelCatalog, fl.owner, 'ships', subSh.classKey, 3, '対潜哨戒機による爆撃撃沈で敵潜の弱点を解明');
        } else if (isPlayerSide) logs.push(subF.owner === playerSide || logistics?.isAlliedFaction?.(subF.owner, playerSide) ? `・対潜爆弾は至近で水柱を上げ、${subF.short}は深々度へ退避した。` : `・対潜爆弾は至近で水柱を上げたが、命中は確認されなかった。`);

        if ((subF.ships || []).some((s) => !s.sunk)) { subF.suppressedTurns = Math.max(subF.suppressedTurns || 0, 2); if ((subF.batteryPct ?? 100) > 10) { subF.subDepth = 'deep'; subF.batteryPct = Math.max(0, (subF.batteryPct ?? 100) - 6); } }
      });
    };

    const fleetById = new Map((fleets || []).map((f) => [f.id, f]));
    const baseById = new Map((bases || []).map((b) => [b.id, b]));
    (airFlights || []).forEach((fl) => {
      if (sumSquadrons(fl.squadrons) + damagedSumOf(fl) <= 0) { if (fl.owner === playerSide) logs.push(`【未帰還】${fl.name}は全機未帰還となりました。`); return; }
      if (sumSquadrons(fl.squadrons) <= 0 && damagedSumOf(fl) > 0 && fl.status !== 'returning') fl.status = 'returning'; // 全機損傷なら攻撃を中止して帰投
      if ((fl.delayTurns || 0) > 0) {
        fl.delayTurns -= 1;
        // 発進待ちは母艦上。会合予定と現在位置を発進元へ合わせ直す
        const waitOrigin = fl.originType === 'fleet' ? fleetById.get(fl.originId) : baseById.get(fl.originId);
        if (waitOrigin) {
          fl.lat = waitOrigin.lat; fl.lon = waitOrigin.lon;
          Object.assign(fl, returnPlanFields(fl.originType, waitOrigin));
        }
        remaining.push(fl); return;
      } // 二段索敵第二波の発進待ち
      fl.ageHours = (Number(fl.ageHours) || 0) + 1;
      fl.prevLat = fl.lat; fl.prevLon = fl.lon;
      const isPlayer = fl.owner === playerSide;
      const origin = fl.originType === 'fleet'
        ? (() => { const f = fleetById.get(fl.originId); return f && (f.ships || []).some((s) => !s.sunk) ? f : undefined; })()
        : (() => { const b = baseById.get(fl.originId); return b && b.owner === fl.owner ? b : undefined; })();

      if (fl.status === 'shadowing') {
        const target = (fleets || []).find((f) => f.id === fl.targetFleetId && (f.ships || []).some((s) => !s.sunk));
        fl.shadowTurns = (fl.shadowTurns || 0) + 1; fl.flownNm = (fl.flownNm || 0) + Math.round(fl.speedKt * 0.65);
        const [shRetLat, shRetLon] = returnDestOf(fl, origin);
        const fuelLow = fl.flownNm + (origin ? logistics.calcNauticalMiles(fl.lat, fl.lon, shRetLat, shRetLon) : 120) > (fl.maxRangeNm || 400) * 2.10;
        if (!target || (phase === 'night' && !factions?.[fl.owner]?.reconDoctrine?.nightRecon) || fuelLow || fl.shadowTurns > 2 + (factions?.[fl.owner]?.reconDoctrine?.shadowTurnsBonus || 0)) { fl.status = 'returning'; if (isPlayer) logs.push(`・${fl.name}は${fuelLow ? '燃料限界のため' : '日没/予定時間到達により'}触接を終了し帰投を開始。`); }
        else {
          // 触接継続中も推定位置だけを記録・表示する（誤差は開始時に固定）
          if (!Number.isFinite(fl.shadowErrBearingDeg) || !Number.isFinite(fl.shadowErrNm)) {
            const offset = logistics.estimateFleetPositionOffset
              ? logistics.estimateFleetPositionOffset(target.id || 'fleet', fl.owner, 0, 3, { eraYear })
              : { bearingDeg: 0, distNm: 6 };
            fl.shadowErrBearingDeg = offset.bearingDeg; fl.shadowErrNm = offset.distNm;
          }
          [fl.lat, fl.lon] = logistics.applyFleetPositionOffset
            ? logistics.applyFleetPositionOffset(target.lat, target.lon,
              { bearingDeg: fl.shadowErrBearingDeg, distNm: fl.shadowErrNm })
            : [target.lat, target.lon];
          const capReady = getReadyAirMap('fleet', target, false), airRadarNm = shipApi ? (shipApi.summarizeFleetShips(target).maxAirRadarNm || 0) : 0;
          const k0 = activeAirKeys(fl)[0], tr0 = k0 ? (AIRCRAFT_TYPES[k0]?.traits || {}) : {};
          const escapeMul = (tr0.shadowEscapeBonus || 1.0) * (tr0.heavyGunner ? 0.72 : 1.0) * (tr0.rugged ? 0.80 : 1.0) * (factions?.[fl.owner]?.reconDoctrine?.shadowEscapeMul || 1);
          if (Object.entries(capReady).some(([k, v]) => v > 0 && isCapFighter(k)) && rngRandom() < (airRadarNm >= 50 ? 0.46 : airRadarNm > 0 ? 0.34 : 0.18) * escapeMul) {
            if (k0) { fl.squadrons[k0] -= 1; logistics?.recordCatalogIntel?.(intelCatalog, target.owner, 'aircraft', k0, 3, '触接機の撃墜により長距離偵察機の性能を解明'); }
            if (sumSquadrons(fl.squadrons) <= 0) { if (isPlayer) logs.push(`【未帰還】触接中の${fl.name}は敵直掩戦闘機に撃墜され消息を絶ちました！`); return; }
            fl.status = 'returning'; if (isPlayer) logs.push(`・${fl.name}は敵直衛戦闘機の追撃を受け被弾、触接を打ち切り離脱！`);
          } else if (isPlayer) logs.push(`【触接継続】${fl.name}が敵艦隊の上空で追尾監視を継続中（位置・針路を打電中）。`);
          remaining.push(fl); return;
        }
      }

      let destLat = fl.targetLat, destLon = fl.targetLon, targetBase = null;
      if (fl.status === 'outbound' && fl.targetFleetId) {
        const cand = (fleets || []).find((f) => f.id === fl.targetFleetId && isWarTarget(fl.owner, f.owner) && (f.ships || []).some((s) => !s.sunk));
        // 追尾は接触記録の推定位置だけ。真位置への毎時追尾や真距離での
        // 吸着はしない（真値漏れ是正第1段階2027-01-01）。
        const candIntel = cand?.intel?.[fl.owner];
        if (cand && candIntel?.visible
          && Number.isFinite(candIntel.lastLat) && Number.isFinite(candIntel.lastLon)) {
          destLat = fl.targetLat = candIntel.lastLat;
          destLon = fl.targetLon = candIntel.lastLon;
        }
      } else if (fl.status === 'outbound' && fl.targetBaseId) {
        const candB = (bases || []).find((b) => b.id === fl.targetBaseId && isWarTarget(fl.owner, b.owner));
        if (candB) { targetBase = candB; destLat = fl.targetLat = candB.lat; destLon = fl.targetLon = candB.lon; }
      } else if (fl.status === 'crossleg') { destLat = fl.crossLat; destLon = fl.crossLon; }
      else if (fl.status === 'returning' && origin) { [destLat, destLon] = returnDestOf(fl, origin); }

      const dist = logistics.calcNauticalMiles(fl.lat, fl.lon, destLat, destLon), stepNm = fl.speedKt;
      fl.flownNm = (fl.flownNm || 0) + Math.min(dist, stepNm);

      if (fl.flownNm > (fl.maxRangeNm || 400) * 2.25) {
        const left = sumSquadrons(fl.squadrons) + damagedSumOf(fl), rb = findRescueBase(fl, 0);
        if (rb) {
          // 損傷機は divert が難しいため収容枠を先に使う（監査2026-12-27）
          const scrapOutF = { scrapped: 0 };
          const recoveredDamaged = fl.damagedSquadrons ? returnDamagedAirToSource('base', rb, fl.damagedSquadrons, scrapOutF, fl.owner) : true;
          const recoveredHealthy = returnAirToSource('base', rb, fl.squadrons); // 不時着場に着陸した機はその基地に残る（発進元へ瞬間移動しない）
          const recovered = recoveredHealthy && recoveredDamaged;
          // 部分帰還分も帰還として数えるが、廃棄機は永久損失として除く
          // （常設命令の損耗統計。監査2026-12-28）
          fl.returnedCount = (fl.returnedCount || 0) + Math.max(0, left - sumSquadrons(fl.squadrons) - damagedSumOf(fl) - scrapOutF.scrapped);
          if (isPlayer) logs.push(recovered ? `【不時着回収】${fl.name}（${left}機${scrapOutF.scrapped > 0 ? `・うち廃棄${scrapOutF.scrapped}機（修理不能）` : ''}）は燃料限界のため${rb.short}（${logistics.getBaseAirSpec(rb).label}）へ不時着し、同基地に収容されました。` : `【燃料枯渇】${fl.name}（${left}機）は${rb.short}へ不時着するも収容先を失い機体放棄となりました。`);
        } else if (isPlayer) logs.push(`【燃料枯渇】${fl.name}（${left}機）は燃料切れにより海上不時着（全損）しました。`);
        return;
      }

      if (dist <= stepNm) {
        fl.lat = destLat; fl.lon = destLon;
        if (fl.status === 'outbound') {
          if (fl.mission === 'recon' || fl.mission === 'asw') {
            if (typeof fl.crossLat === 'number' && typeof fl.crossLon === 'number') fl.status = 'crossleg';
            else { if (isPlayer) logs.push(`・${fl.name}が折り返し地点に到達し帰投を開始。`); fl.status = 'returning'; }
          } else {
            // 終末捜索（真値漏れ是正第1段階2027-01-01）: 到着点30nm内の
            // 艦隊を無条件に発見しない。距離・昼夜・規模・天候で発見判定を
            // 通した場合だけ攻撃する（未発見艦隊の無条件拾いを止める）。
            const terminalCand = !fl.targetBaseId
              ? (fleets || []).filter((f) => isWarTarget(fl.owner, f.owner) && !(f.type === 'SS' && f.subDepth !== 'surface') && (f.ships || []).some((s) => !s.sunk))
                .map((f) => ({ f, d: logistics.calcNauticalMiles(fl.lat, fl.lon, f.lat, f.lon) }))
                .filter((x) => x.d <= 30).sort((a, b) => a.d - b.d)[0] : null;
            let strikeFleet = null;
            if (terminalCand) {
              const aliveN = (terminalCand.f.ships || []).filter((sh) => !sh.sunk).length;
              const sizeMul = aliveN >= 12 ? 1 : aliveN >= 5 ? 0.9 : aliveN >= 2 ? 0.8 : 0.65;
              const phaseMul = phase === 'night' ? 0.45 : phase === 'twilight' ? 0.75 : 1;
              const wxMul = Math.max(0.3, Math.min(1,
                global.SolomonWeather?.getWeatherAt?.(fl.lat, fl.lon)?.reconMul ?? 1));
              const findP = Math.max(0.08, Math.min(0.97,
                (0.96 - terminalCand.d / 30 * 0.42) * sizeMul * phaseMul * wxMul));
              if (rngRandom() < findP) strikeFleet = terminalCand.f;
            }
            const strikeBase = !strikeFleet ? (targetBase || (bases || []).filter((b) => isWarTarget(fl.owner, b.owner) && logistics.calcNauticalMiles(fl.lat, fl.lon, b.lat, b.lon) <= 22).sort((a, b) => logistics.calcNauticalMiles(fl.lat, fl.lon, a.lat, a.lon) - logistics.calcNauticalMiles(fl.lat, fl.lon, b.lat, b.lon))[0]) : null;

            if (strikeFleet) {
              logistics?.registerFleetSighting?.(fl.owner, strikeFleet, fl.shortName || fl.name, 5, 30, 'flight', turn, phase, false, false, false, intelCatalog, null, { eraYear, closeVisual: true });
              const sLogs = resolveAirStrike(fl, strikeFleet, origin, phase, factions, intelCatalog, turn, playerSide, eraYear);
              if (isPlayer || strikeFleet.owner === playerSide || logistics?.isAlliedFaction?.(fl.owner, playerSide) || logistics?.isAlliedFaction?.(strikeFleet.owner, playerSide)) { logs.push(...sLogs); combatMarkers.push({ lat: fl.lat, lon: fl.lon, label: `${fl.waveType === 'fighter_only' ? '銃撃' : '空襲'}:${strikeFleet.owner === playerSide || logistics?.isAlliedFaction?.(strikeFleet.owner, playerSide) ? strikeFleet.short : '敵艦隊'}`, kind: 'airstrike' }); }
            } else if (strikeBase) {
              if (strikeBase.knownBy) strikeBase.knownBy[fl.owner] = true;
              const bLogs = resolveBaseAirStrike(fl, strikeBase, origin, phase, factions, intelCatalog, turn, eraYear, intelTurnBase ?? global.SolomonConstants.strategicTurnFromHourTurn(turn), playerSide);
              if (isPlayer || strikeBase.owner === playerSide || logistics?.isAlliedFaction?.(fl.owner, playerSide) || logistics?.isAlliedFaction?.(strikeBase.owner, playerSide)) { logs.push(...bLogs); combatMarkers.push({ lat: strikeBase.lat, lon: strikeBase.lon, label: `${fl.waveType === 'fighter_only' ? '拠点銃撃' : '拠点空襲'}:${strikeBase.short}`, kind: 'airstrike' }); }
            } else if (isPlayer) logs.push(`・${fl.name}が目標海域を捜索したが、敵艦隊を確認できず帰投した。`);
            fl.status = 'returning';
          }
          if (sumSquadrons(fl.squadrons) + damagedSumOf(fl) <= 0) { if (isPlayer) logs.push(`【全機喪失】${fl.name}は全機喪失により帰還機なし。`); return; }
        } else if (fl.status === 'crossleg') {
          if (!tryStartShadowing(fl, origin, 28, `【触接開始】${fl.name}が敵艦隊に接近し、上空で触接（追尾監視）を開始！`)) fl.status = 'returning';
        } else {
          const left = sumSquadrons(fl.squadrons) + damagedSumOf(fl), damagedLeft = damagedSumOf(fl);
          // 会合点で発進元を見つけられるか（真値漏れ是正第1段階2027-01-01）。
          // 基地は固定位置のため常に対象。艦隊は捜索圏内でのみ収容できる。
          const originSearchNm = phase === 'night' ? 30 : 45;
          const originInReach = !origin || fl.originType !== 'fleet'
            || logistics.calcNauticalMiles(fl.lat, fl.lon, origin.lat, origin.lon) <= originSearchNm;
          if (origin && fl.originType === 'fleet' && !originInReach
            && (fl.returnSearchHours || 0) < 3
            && fl.flownNm < (fl.maxRangeNm || 400) * 2.0) {
            fl.returnSearchHours = (fl.returnSearchHours || 0) + 1;
            if (isPlayer) logs.push(`・${fl.name}は会合予定海域で${origin.short}を見つけられず、捜索を続けています。`);
            remaining.push(fl); return;
          }
          if (origin && fl.originType === 'fleet' && !originInReach && isPlayer) {
            logs.push(`・${fl.name}は帰投先の${origin.short}を見つけられませんでした。`);
          }
          if (origin && origin.type === 'SS' && origin.subDepth !== 'surface' && (origin.suppressedTurns || 0) <= 0) { origin.subDepth = 'surface'; if (isPlayer) logs.push(`・${origin.short}が帰投機の収容作業のため一時浮上しました。`); }
          const scrapOut = { scrapped: 0 };
          const originRecoveredDamaged = origin && originInReach && fl.damagedSquadrons ? returnDamagedAirToSource(fl.originType, origin, fl.damagedSquadrons, scrapOut, fl.owner) : damagedLeft <= 0;
          const originRecoveredHealthy = origin && originInReach ? returnAirToSource(fl.originType, origin, fl.squadrons) : false;
          const originRecovered = originRecoveredHealthy && originRecoveredDamaged;
          // 廃棄機は機体永久損失として常設命令の損耗統計へ数える（搭乗員は帰還済み）
          fl.returnedCount = (fl.returnedCount || 0) + Math.max(0, left - sumSquadrons(fl.squadrons) - damagedSumOf(fl) - scrapOut.scrapped);
          if (originRecovered) { if (isPlayer) logs.push(`【帰還】${fl.name}（残存${left}機${damagedLeft - scrapOut.scrapped > 0 ? `・うち損傷${damagedLeft - scrapOut.scrapped}機は修理へ` : ''}${scrapOut.scrapped > 0 ? `・廃棄${scrapOut.scrapped}機（修理不能）` : ''}）が${origin.short}へ帰還しました。`); return; }
          const rb = findRescueBase(fl, 60);
          const leftAfterOrigin = sumSquadrons(fl.squadrons) + damagedSumOf(fl);
          const scrapOut2 = { scrapped: 0 };
          const recoveredDamaged = rb && rb.airType !== 'emergency' && fl.damagedSquadrons ? returnDamagedAirToSource('base', rb, fl.damagedSquadrons, scrapOut2, fl.owner) : damagedSumOf(fl) <= 0;
          const recoveredHealthy = rb && rb.airType !== 'emergency' ? returnAirToSource('base', rb, fl.squadrons) : false;
          const recovered = recoveredHealthy && recoveredDamaged;
          fl.returnedCount = (fl.returnedCount || 0) + Math.max(0, leftAfterOrigin - sumSquadrons(fl.squadrons) - damagedSumOf(fl) - scrapOut2.scrapped);
          const landedAfterOrigin = leftAfterOrigin - sumSquadrons(fl.squadrons) - damagedSumOf(fl);
          const stillOut = sumSquadrons(fl.squadrons) + damagedSumOf(fl);
          if (isPlayer) logs.push(recovered ? `【退避帰還】${fl.name}（${left}機${scrapOut.scrapped + scrapOut2.scrapped > 0 ? `・うち廃棄${scrapOut.scrapped + scrapOut2.scrapped}機（修理不能）` : ''}）は帰投先発着不能のため${rb.short}（${logistics.getBaseAirSpec(rb).label}）へ退避着陸しました。` : landedAfterOrigin > 0 ? `【一部帰還】${fl.name}は${rb ? `${rb.short}へ` : ''}${landedAfterOrigin}機が着陸しましたが、残り${stillOut}機は収容先がなく海上不時着しました。` : `【未帰還】${fl.name}（${left}機）は帰投先発着不能のうえ収容可能な航空基地がなく海上不時着しました。`);
          return;
        }
      } else { const r = stepNm / Math.max(1, dist); fl.lat += (destLat - fl.lat) * r; fl.lon = global.SolomonConstants.interpLon(fl.lon, destLon, r); }

      checkAirBaseRecon(fl); checkAirAswPatrol(fl);
      if (fl.mission === 'recon' && (fl.status === 'outbound' || fl.status === 'crossleg')) tryStartShadowing(fl, origin, 25, `【触接開始】${fl.name}が敵艦隊上空へ肉薄し、触接（追尾監視）を開始！`);
      remaining.push(fl);
    });

    (logistics?.checkWatchtowerDetections?.(remaining, bases, phase, eraYear, turn, `air:${playerSide}`, watchSensors) || []).forEach((rep) => { if (rep.reporterOwner === playerSide || logistics?.isAlliedFaction?.(rep.reporterOwner, playerSide)) logs.push(`【監視哨通報】${rep.watchtowerName}が敵編隊（推定約${rep.estCount ?? '不明'}機）の通過を探知したとの通報が届いた（距離約${rep.distanceNm}nm / ${rep.headingText}${rep.delayHours > 0 ? ` / 通報遅延${rep.delayHours <= 1 ? '約1時間以内' : rep.delayHours <= 3 ? '数時間' : '半日以上'}` : ''}）。警報：${rep.alertLabel || '警報不成立'}${rep.defendedBaseName ? `（${rep.defendedBaseName}方面）` : ''}。${rep.alertReason || ''}`); });
    return { flights: remaining, logs, combatMarkers };
  }

  global.SolomonAircraft = {
    AIRCRAFT_TYPES, TORPEDO_PROFILES, BOMB_PROFILES, getActiveTorpedoSpec, isDedicatedRecon, hasStrikeAircraft, hasFighterAircraft,
    initShipAirUnits, initBaseAirUnits, ensureUnitOrdnance, getCapAndEscortAllocation, countAirborneEscort, hasTorpedoCapableAircraft,
    startOrdnanceConversion, advanceOrdnanceConversionTurn,
    getReadyAirMap, getAirStatusBreakdown, getReconCapability, getStrikeCapability,
    formatAirSummary, getFlightReconPower, getFlightReconWidthNm,
    ATOMIC_BOMB_SEALED, returnAirToSource, computeReconSectorLines, launchReconSector, launchAirMission, isStrategicBomber, isAtomicStrikeAvailable, processAirFlightsTurn, resolveAirStrike, resolveBaseAirStrike, consumeAirFromSource, applyAirCombatDamageToSource, returnDamagedAirToSource, addDamagedToFlight,
    CLUSTER_BOMB_KEYS, formatAirLossClause, isLevelBomber, hasClusterBombTech, clusterBombMulFor, clusterGroundMulFor, vulnFactor, allocateAirCountByWeight
  };
})(window);