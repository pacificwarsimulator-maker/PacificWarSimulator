(function(global) {
  const shipApi = global.SolomonShips;
  if (!shipApi) return;
  const { mkClass, mkBuild, registerShipClasses, AUX_LABELS } = shipApi;

  const BASE_JP_CA = mkClass('JP', '', 'CA', 'ca', [16, 22, 31], [14, 2, 0, 0], [84, 2, 3], [0, 0], [44, 16, 62], ['aa_1944'], '',
    { main: '20.3cm連装砲×5基(10門)', aaGun: '12.7cm連装高角砲×4基(8門)', mg: '25mm連装機銃×4基(8挺)', torp: '61cm四連装魚雷×4基(16門)', depthCharge: 'なし' },
    { mg1: '1・2番20.3cm連装砲', mg2: '3番20.3cm連装砲', mg3: '後部20.3cm連装砲', sec_p: '12.7cm連装高角砲・25mm機銃', sec_s: '12.7cm連装高角砲・25mm機銃', torp: '61cm四連装魚雷' });
  const BASE_JP_CL5500 = mkClass('JP', '', 'CL', 'cl', [16, 22, 31], [10, 6, 1, 0], [46, 1, 1], [0, 0], [23, 7, 55], ['aa_1944', 'asw_upgrade'], '',
    { main: '14cm単装砲×7基(7門)', aaGun: '8cm単装高角砲×2基(2門)', mg: '25mm連装×2・13mm機銃', torp: '61cm連装魚雷×4基(8門)', depthCharge: '投射機×1・爆雷18個' },
    { mg1: '前部14cm単装砲', mg2: '後部14cm単装砲', sec_p: '8cm高角砲・25mm機銃', sec_s: '8cm高角砲・25mm機銃', torp1: '前部61cm連装魚雷', torp2: '後部61cm連装魚雷' });
  const BASE_JP_DD = mkClass('JP', '', 'DD', 'dd', [16, 22, 31], [8, 10, 1, 0], [24, 0, 0], [0, 0], [17, 5, 58], ['aa_1944', 'asw_upgrade'], '',
    { main: '12.7cm連装砲×3基(6門)', aaGun: 'なし(主砲両用限定的)', mg: '25mm連装機銃×2基(4挺)', torp: '61cm四連装魚雷×2基(8門)', depthCharge: '投射機×2・爆雷36個' },
    { mg1: '前部12.7cm連装砲', mg2: '後部12.7cm連装砲', sec_f: '前部25mm連装機銃', sec_a: '後部25mm連装機銃', torp1: '1番61cm四連装魚雷', torp2: '2番61cm四連装魚雷' });

  const LSV_LABELS = { brg: '艦橋・指揮所', sec_p: '左舷高角・機銃', sec_s: '右舷高角・機銃', hng_a: '格納甲板・大発ウェルドック', hull_p: '左舷船体', hull_s: '右舷船体', eng1: '機関室' };

  const JP_SHIP_CLASSES = {
    // === 空母・水母 ===
    hosho_cv: mkClass('JP', '鳳翔型軽空母', 'CV', 'cvl', [14, 18, 23], [6, 1, 0, 0], [48, 1, 21], [0, 0], [8, 3, 0], ['aa_1943'], '世界で初めて最初から航空母艦として設計・竣工した日本海軍最初の空母。低速ながら艦上機運用とパイロット育成の中核を担う。', { main: '14cm単装砲×4基(4門)', aaGun: '8cm単装高角砲×2基(2門)', mg: '13mm機銃×2', torp: 'なし', depthCharge: 'なし' }, { sec_p: '14cm単装砲・8cm高角砲', sec_s: '14cm単装砲・8cm高角砲' }, { build: mkBuild(1935, 140, [300, 220, 420], '新造軽空母') }),
    akagi_3deck_cv: mkClass('JP', '赤城型空母（三段甲板時代）', 'CV', 'cv', [15, 20, 28], [10, 1, 0, 0], [104, 2, 60], [0, 0], [22, 8, 0], ['cv_flush_deck', 'aa_1944'], '巡洋戦艦から改装された三段飛行甲板時代の大型空母。中段甲板に20cm連装砲塔を備えるが、一段全通甲板への近代化大改装を予定。', { main: '20cm連装砲×2・単装×6(10門)', aaGun: '12cm連装高角砲×6基(12門)', mg: '13mm機銃多数', torp: 'なし', depthCharge: 'なし' }, { sec_fp: '20cm砲・12cm高角砲', sec_fs: '20cm砲・12cm高角砲', sec_ap: '12cm連装高角砲', sec_as: '12cm連装高角砲' }),
    kaga_3deck_cv: mkClass('JP', '加賀型空母（三段甲板時代）', 'CV', 'cv', [14, 18, 25], [10, 1, 0, 0], [108, 2, 60], [0, 0], [22, 8, 0], ['cv_flush_deck', 'aa_1944'], '戦艦から改装された三段飛行甲板時代の大型空母。1934〜35年にかけて一段全通甲板・大搭載機数への近代化大改装を実施。', { main: '20cm連装砲×2・単装×6(10門)', aaGun: '12cm連装高角砲×6基(12門)', mg: '13mm機銃多数', torp: 'なし', depthCharge: 'なし' }, { sec_fp: '20cm砲・12cm高角砲', sec_fs: '20cm砲・12cm高角砲', sec_ap: '12cm連装高角砲', sec_as: '12cm連装高角砲' }),
    akagi_cv: mkClass('JP', '赤城型正規空母（近代化改装後）', 'CV', 'cv', [16, 21, 31], [15, 2, 0, 0], [110, 3, 66], [0, 0], [14, 6, 0], ['aa_1944'], '一段全通甲板への近代化大改装を完了した第一航空戦隊旗艦。高速力と精鋭艦上機隊を擁する機動部隊の象徴。', { main: '20cm単装副砲×6門', aaGun: '12cm連装高角砲×6基(12門)', mg: '25mm連装機銃×14基(28挺)', torp: 'なし', depthCharge: 'なし' }, { sec_fp: '12cm連装高角砲・25mm機銃', sec_fs: '12cm連装高角砲・25mm機銃', sec_ap: '20cm副砲・25mm機銃', sec_as: '20cm副砲・25mm機銃' }),
    kaga_cv: mkClass('JP', '加賀型正規空母（近代化改装後）', 'CV', 'cv', [15, 20, 28], [16, 2, 0, 0], [116, 3, 75], [0, 0], [16, 6, 0], ['aa_1944'], '一段全通甲板化と機関換装により日本空母最大級の搭載機数を獲得した大型正規空母。', { main: '20cm単装副砲×10門', aaGun: '12.7cm連装高角砲×8基(16門)', mg: '25mm連装機銃×11基(22挺)', torp: 'なし', depthCharge: 'なし' }, { sec_fp: '12.7cm連装高角砲', sec_fs: '12.7cm連装高角砲', sec_ap: '20cm副砲・25mm機銃', sec_as: '20cm副砲・25mm機銃' }),
    shokaku_cv: mkClass('JP', '翔鶴型正規空母', 'CV', 'cv', [16, 22, 34], [16, 2, 0, 0], [112, 3, 72], [0, 0], [10, 4, 0], ['aa_1944'], '日本海軍機動部隊の中核を成す大型正規空母。高速力・大搭載機数・高い防御力を兼備する。', { main: 'なし', aaGun: '12.7cm連装高角砲×8基(16門)', mg: '25mm三連装機銃×10基(30挺)', torp: 'なし', depthCharge: 'なし' }, { sec_fp: '12.7cm連装高角砲', sec_fs: '12.7cm連装高角砲', sec_ap: '12.7cm連装高角砲・25mm機銃', sec_as: '12.7cm連装高角砲・25mm機銃' }, { build: mkBuild(1937, 270, [600, 450, 900], '新造正規空母') }),
    taiho_cv: mkClass('JP', '大鳳型装甲空母', 'CV', 'cv', [16, 22, 33], [24, 3, 0, 0], [126, 4, 60], [14, 45], [14, 5, 0], ['aa_1944'], '1000lb爆弾の急降下爆撃に耐える装甲飛行甲板と密閉式格納庫を備えた日本海軍初の重防御装甲空母。', { main: 'なし', aaGun: '10cm連装高角砲×6基(12門)', mg: '25mm三連装機銃×17基(51挺)', torp: 'なし', depthCharge: 'なし' }, { sec_fp: '10cm連装高角砲', sec_fs: '10cm連装高角砲', sec_ap: '10cm連装高角砲・25mm機銃', sec_as: '10cm連装高角砲・25mm機銃' }, { build: mkBuild(1941, 310, [720, 540, 1100], '大鳳型装甲空母') }),
    shinano_cv: mkClass('JP', '信濃型（大和型改装）超大型装甲空母', 'CV', 'cv', [15, 20, 27], [30, 3, 2, 0], [168, 5, 51], [16, 50], [18, 6, 0], ['aa_1944'], '大和型船体を転用した排水量6万トン超の超大型装甲空母。重厚な装甲甲板と圧倒的な水雷防御・対空火力を誇る。', { main: 'なし', aaGun: '12.7cm連装高角砲×8基(16門)', mg: '25mm三連装機銃×35基(105挺)', torp: 'なし', depthCharge: 'なし' }, { sec_fp: '12.7cm連装高角砲', sec_fs: '12.7cm連装高角砲', sec_ap: '25mm三連装機銃群', sec_as: '25mm三連装機銃群' }, { build: mkBuild(1943, 360, [950, 720, 1450], '信濃型超大型空母') }),
    unryu_cv: mkClass('JP', '雲龍型戦時急造空母', 'CV', 'cv', [16, 22, 30], [18, 2, 0, 0], [94, 2, 60], [12, 35], [12, 4, 0], ['aa_1944'], '飛龍型をベースに生産性を高めた戦時標準型正規空母。新型艦上機「烈風」「流星」の運用に対応。', { main: 'なし', aaGun: '12.7cm連装高角砲×6基(12門)', mg: '25mm三連装機銃×16基(48挺)', torp: 'なし', depthCharge: 'なし' }, { sec_fp: '12.7cm連装高角砲', sec_fs: '12.7cm連装高角砲', sec_ap: '25mm三連装機銃', sec_as: '25mm三連装機銃' }, { build: mkBuild(1942, 220, [500, 380, 760], '雲龍型戦時空母') }),
    ryujo_cv: mkClass('JP', '龍驤型軽空母', 'CV', 'cvl', [15, 20, 27], [10, 2, 0, 0], [62, 1, 36], [0, 0], [6, 3, 0], ['aa_1943'], '二段格納庫による高い機数収容力を持つ平甲板型軽空母。艦橋は飛行甲板前端下に配置。', { main: 'なし', aaGun: '12.7cm連装高角砲×4基(8門)', mg: '25mm連装×4・13mm機銃', torp: 'なし', depthCharge: 'なし' }, { sec_p: '12.7cm連装高角砲・25mm機銃', sec_s: '12.7cm連装高角砲・25mm機銃' }, { build: mkBuild(1935, 180, [380, 280, 550], '新造軽空母') }),
    chitose_cs: mkClass('JP', '千歳型水上機母艦', 'CS', 'ca_tone', [15, 20, 26], [12, 2, 6, 4], [58, 1, 20], [0, 0], [14, 4, 0], ['aa_1944'], '多数の水上偵察機・観測機と大発動艇を搭載できる大型水上機母艦。前線での航空偵察支援や高速輸送任務に活躍する。', { main: '12.7cm連装高角砲×2基(4門)', aaGun: '主砲兼対空両用(4門)', mg: '25mm連装機銃×6基(12挺)', torp: 'なし', depthCharge: 'なし' }, { mg1: '1番12.7cm連装高角砲', mg2: '2番12.7cm連装高角砲', sec_p: '25mm連装機銃', sec_s: '25mm連装機銃' }, { build: mkBuild(1936, 165, [320, 240, 480], '新造水上機母艦', 'jp_nav_treaty_exit') }),

    // === 戦艦 ===
    fuso_bb: mkClass('JP', '扶桑型戦艦', 'BB', 'bb', [13, 18, 24], [14, 0, 0, 0], [148, 3, 2], [0, 0], [82, 28, 0], ['aa_1944'], '36cm連装砲塔6基12門を艦体中心線上に並べた超弩級戦艦。重厚な砲力を持つが速力は22ノット台に留まる。', { main: '36cm連装砲×6基(12門)', aaGun: '15cm単装副砲×14・12.7cm高角砲×4基(8門)', mg: '25mm連装機銃×8基(16挺)', torp: 'なし', depthCharge: 'なし' }, { mg1: '1・2番36cm連装砲', mg2: '3・4番36cm連装砲', mg3: '5番36cm連装砲', mg4: '6番36cm連装砲', sec_p: '15cm副砲・12.7cm高角砲', sec_s: '15cm副砲・12.7cm高角砲' }, { build: mkBuild(1938, 270, [740, 650, 1120], '新造旧式戦艦') }),
    ise_bb: mkClass('JP', '伊勢型戦艦', 'BB', 'bb', [14, 19, 25], [15, 0, 0, 0], [152, 3, 2], [0, 0], [84, 28, 0], ['aa_1944'], '扶桑型の主砲配置と防御を改善した36cm砲12門戦艦。主力戦艦部隊の一翼を担う。', { main: '36cm連装砲×6基(12門)', aaGun: '14cm単装副砲×16・12.7cm高角砲×4基(8門)', mg: '25mm連装機銃×10基(20挺)', torp: 'なし', depthCharge: 'なし' }, { mg1: '1・2番36cm連装砲', mg2: '3・4番36cm連装砲', mg3: '5番36cm連装砲', mg4: '6番36cm連装砲', sec_p: '14cm副砲・12.7cm高角砲', sec_s: '14cm副砲・12.7cm高角砲' }, { build: mkBuild(1937, 280, [760, 670, 1150], '新造戦艦') }),
    kongo_1935_bb: mkClass('JP', '金剛型戦艦（第一次改装後）', 'BB', 'bb', [14, 19, 25], [14, 0, 0, 0], [136, 3, 2], [0, 0], [72, 28, 0], ['bb_fast_refit', 'aa_1944'], '防御強化の第一次近代化改装を終えた状態。第二次改装（機関換装）を実施することで30ノット級の高速戦艦へ進化する。', { main: '36cm連装砲×4基(8門)', aaGun: '15cm単装副砲×16・12.7cm高角砲×4基(8門)', mg: '13mm機銃多数', torp: 'なし', depthCharge: 'なし' }, { mg1: '1番36cm連装砲', mg2: '2番36cm連装砲', mg3: '3番36cm連装砲', mg4: '4番36cm連装砲', sec_p: '15cm副砲・12.7cm高角砲', sec_s: '15cm副砲・12.7cm高角砲' }),
    kongo_bb: mkClass('JP', '金剛型高速戦艦', 'BB', 'bb', [16, 21, 30], [18, 0, 0, 0], [142, 3, 3], [0, 0], [72, 28, 0], ['aa_1944'], '空母機動部隊に随伴可能な唯一の戦艦群。高いパゴダ型艦橋と30ノット級の高速力を誇る。', { main: '36cm連装砲×4基(8門)', aaGun: '15cm単装副砲×14・12.7cm高角砲×4基(8門)', mg: '25mm連装機銃×10基(20挺)', torp: 'なし', depthCharge: 'なし' }, { mg1: '1番36cm連装砲', mg2: '2番36cm連装砲', mg3: '3番36cm連装砲', mg4: '4番36cm連装砲', sec_p: '15cm副砲・12.7cm高角砲', sec_s: '15cm副砲・12.7cm高角砲' }, { build: mkBuild(1937, 300, [800, 700, 1200], '新造高速戦艦', 'jp_nav_hull_strength') }),
    nagato_bb: mkClass('JP', '長門型戦艦', 'BB', 'bb', [14, 19, 26], [18, 0, 0, 0], [162, 4, 3], [0, 0], [86, 34, 0], ['aa_1944'], '41cm連装砲8門と重装甲を備えた主力戦艦。艦隊決戦における砲撃戦の要。', { main: '41cm連装砲×4基(8門)', aaGun: '14cm単装副砲×18・12.7cm高角砲×4基(8門)', mg: '25mm連装機銃×10基(20挺)', torp: 'なし', depthCharge: 'なし' }, { mg1: '1番41cm連装砲', mg2: '2番41cm連装砲', mg3: '3番41cm連装砲', mg4: '4番41cm連装砲', sec_p: '14cm副砲・12.7cm高角砲', sec_s: '14cm副砲・12.7cm高角砲' }, { build: mkBuild(1935, 330, [900, 800, 1350], '新造主力戦艦') }),
    yamato_bb: mkClass('JP', '大和型超弩級戦艦', 'BB', 'bb', [15, 20, 27], [28, 0, 0, 0], [220, 5, 6], [16, 45], [124, 46, 0], ['aa_1944'], '46cm三連装砲3基9門と舷側410mmの重装甲を備えた史上最大の超弩級戦艦。圧倒的な打撃力と生残性を誇る。', { main: '46cm三連装砲×3基(9門)', aaGun: '15.5cm三連装副砲×2・12.7cm高角砲×6基(12門)', mg: '25mm三連装機銃×12基(36挺)', torp: 'なし', depthCharge: 'なし' }, { mg1: '1番46cm三連装砲', mg2: '2番46cm三連装砲', mg3: '3番46cm三連装砲', mg4: '15.5cm三連装副砲', sec_p: '12.7cm高角砲・25mm機銃', sec_s: '12.7cm高角砲・25mm機銃' }, { build: mkBuild(1937, 420, [1300, 1150, 1950], '大和型超弩級戦艦') }),
    super_yamato_bb: mkClass('JP', '超大和型戦艦（改大和型）', 'BB', 'bb', [15, 20, 26], [38, 0, 0, 0], [248, 6, 6], [22, 60], [148, 54, 0], [], '九四式51cm連装砲3基6門と長10cm連装高角砲群を搭載した究極の決戦戦艦。あらゆる艦艇をアウトレンジから撃破する。', { main: '51cm連装砲×3基(6門)', aaGun: '10cm連装高角砲×10基(20門)', mg: '25mm三連装機銃×24基(72挺)', torp: 'なし', depthCharge: 'なし' }, { mg1: '1番51cm連装砲', mg2: '2番51cm連装砲', mg3: '3番51cm連装砲', mg4: '後部高射指揮所', sec_p: '10cm連装高角砲群', sec_s: '10cm連装高角砲群' }, { build: mkBuild(1946, 480, [1600, 1400, 2400], '超大和型戦艦') }),

    // === 重巡・軽巡 ===
    takao_ca: { ...BASE_JP_CA, name: '高雄型重巡（高雄・愛宕）', note: '開戦前に近代化改装を実施した高雄型1・2番艦。大型城郭型艦橋と12.7cm連装高角砲8門・61cm四連装魚雷4基16門を備える。', build: mkBuild(1938, 210, [470, 390, 640], '新造高雄型重巡') },
    takao_early_ca: { ...BASE_JP_CA, name: '高雄型重巡（改装前）', aa: 12, torpPower: 48, refitOptions: ['takao_modernize'], note: '近代化改装未実施の高雄型3・4番艦。12cm単装高角砲4基と61cm連装魚雷4基8門の竣工時兵装でソロモン戦線へ投入。', armament: { ...BASE_JP_CA.armament, aaGun: '12cm単装高角砲×4基(4門)', torp: '61cm連装魚雷×4基(8門)' }, weaponLabels: { ...BASE_JP_CA.weaponLabels, sec_p: '12cm単装高角砲・25mm機銃', sec_s: '12cm単装高角砲・25mm機銃', torp: '61cm連装魚雷' } },
    myoko_ca: { ...BASE_JP_CA, name: '妙高型重巡', note: '条約型一万トン重巡の完成形。1939〜41年の第二次改装により20.3cm連装砲5基10門と61cm四連装魚雷4基16門の重兵装を備える。', build: mkBuild(1938, 200, [450, 370, 620], '新造妙高型重巡') },
    // 年代別艦級（改装前仕様・新造不可。改装プリセットで改装後艦級へ移行）
    fuso_1935_bb: mkClass('JP', '扶桑型戦艦（改装前）', 'BB', 'bb', [12, 17, 23], [8, 0, 0, 0], [148, 3, 1], [0, 0], [82, 28, 0], ['fuso_aa_refit'], '第一次改装を終えた段階の扶桑型。25mm機銃未装備で対空火力は限定的。', { main: '36cm連装砲×6基(12門)', aaGun: '15cm単装副砲×14・8cm単装高角砲×4基', mg: '13mm機銃', torp: 'なし', depthCharge: 'なし' }, { mg1: '1・2番36cm連装砲', mg2: '3・4番36cm連装砲', mg3: '5番36cm連装砲', mg4: '6番36cm連装砲', sec_p: '15cm副砲・8cm高角砲', sec_s: '15cm副砲・8cm高角砲' }),
    ise_1935_bb: mkClass('JP', '伊勢型戦艦（改装前）', 'BB', 'bb', [13, 18, 23], [8, 0, 0, 0], [152, 3, 1], [0, 0], [84, 28, 0], ['ise_modernize'], '近代化大改装前の伊勢型。機関・対空兵装とも旧式で、改装により高速化と対空強化が図られる。', { main: '36cm連装砲×6基(12門)', aaGun: '14cm単装副砲×16・8cm単装高角砲×4基', mg: '13mm機銃', torp: 'なし', depthCharge: 'なし' }, { mg1: '1・2番36cm連装砲', mg2: '3・4番36cm連装砲', mg3: '5番36cm連装砲', mg4: '6番36cm連装砲', sec_p: '14cm副砲・8cm高角砲', sec_s: '14cm副砲・8cm高角砲' }),
    myoko_1935_ca: { ...BASE_JP_CA, name: '妙高型重巡（改装前）', aa: 9, torpPower: 48, gunPower: 40, refitOptions: ['myoko_2nd_refit'], note: '竣工時仕様の妙高型。20cm砲・61cm連装魚雷4基8門で、第二次改装により20.3cm砲と四連装魚雷へ換装される。', armament: { ...BASE_JP_CA.armament, aaGun: '12cm単装高角砲×4基(4門)', torp: '61cm連装魚雷×4基(8門)' }, weaponLabels: { ...BASE_JP_CA.weaponLabels, sec_p: '12cm単装高角砲・13mm機銃', sec_s: '12cm単装高角砲・13mm機銃', torp: '61cm連装魚雷' } },
    ryujo_1935_cv: mkClass('JP', '龍驤型軽空母（補強前）', 'CV', 'cvl', [15, 20, 27], [6, 1, 0, 0], [58, 1, 32], [0, 0], [6, 3, 0], ['ryujo_reinforce'], '竣工時の龍驤。格納庫増設と船体補強の改装前で搭載機数と対空火力が限られる。', { main: 'なし', aaGun: '12.7cm連装高角砲×4基(8門)', mg: '13mm機銃', torp: 'なし', depthCharge: 'なし' }, { sec_p: '12.7cm連装高角砲・13mm機銃', sec_s: '12.7cm連装高角砲・13mm機銃' }),
    mogami_cl: { ...BASE_JP_CA, name: '最上型軽巡（15.5cm砲・条約型）', role: 'CL', layout: 'ca_mogami', buoyancy: 78, gunPower: 36, gunPen: 11, torpPower: 54, refitOptions: ['ca_20cm_refit', 'aa_1944'], note: 'ロンドン軍縮条約の枠内で15.5cm三連装砲5基15門を搭載した大型軽巡。有事には20.3cm連装砲へ換装し重巡化できる設計。', armament: { ...BASE_JP_CA.armament, main: '15.5cm三連装砲×5基(15門)', torp: '61cm三連装魚雷×4基(12門)' }, weaponLabels: { ...BASE_JP_CA.weaponLabels, mg1: '1・2番15.5cm三連装砲', mg2: '3番15.5cm三連装砲', mg3: '後部15.5cm三連装砲', torp: '61cm三連装魚雷' }, build: mkBuild(1935, 180, [420, 350, 630], '新造大型軽巡') },
    mogami_ca: { ...BASE_JP_CA, name: '最上型重巡', layout: 'ca_mogami', buoyancy: 80, torpPower: 54, note: '当初15.5cm三連装砲搭載の軽巡として建造後、20.3cm砲へ換装。大型の集合1本煙突が識別点。', armament: { ...BASE_JP_CA.armament, torp: '61cm三連装魚雷×4基(12門)' }, weaponLabels: { ...BASE_JP_CA.weaponLabels, torp: '61cm三連装魚雷' }, build: mkBuild(1937, 195, [450, 380, 630], '新造重巡', 'jp_nav_treaty_exit') },
    tone_ca: { ...BASE_JP_CA, name: '利根型航空重巡', layout: 'ca_tone', asw: 4, airCap: 5, gunPower: 38, note: '全主砲4基を艦首側に集中し、後部を水上機作業甲板とした索敵重視の航空重巡。61cm四連装魚雷4基16門を搭載。', armament: { main: '20.3cm連装砲×4基(8門)', aaGun: '12.7cm連装高角砲×4基(8門)', mg: '25mm連装機銃×6基(12挺)', torp: '61cm四連装魚雷×4基(16門)', depthCharge: '投射機×1・爆雷12個' }, weaponLabels: { mg1: '1・2番20.3cm連装砲', mg2: '3・4番20.3cm連装砲', sec_p: '12.7cm連装高角砲・25mm機銃', sec_s: '12.7cm連装高角砲・25mm機銃', torp: '61cm四連装魚雷' }, build: mkBuild(1937, 210, [480, 400, 630], '新造航空重巡', 'jp_nav_treaty_exit') },
    aoba_ca: { ...BASE_JP_CA, name: '青葉型重巡', layout: 'ca_furutaka', cruiseKt: 21, maxKt: 33, aa: 12, buoyancy: 68, torpedoDefense: 1, airCap: 2, gunPower: 30, gunPen: 15, torpPower: 50, note: '古鷹型の改良型として最初から20.3cm連装砲3基（前2・後1）とカタパルトを搭載して竣工。', armament: { main: '20.3cm連装砲×3基(6門)', aaGun: '12cm単装高角砲×4基(4門)', mg: '25mm連装機銃×4基(8挺)', torp: '61cm四連装魚雷×2基(8門)', depthCharge: 'なし' }, weaponLabels: { mg1: '前部20.3cm連装砲', mg2: '2番20.3cm連装砲', mg3: '後部20.3cm連装砲', sec_p: '12cm単装高角砲・25mm機銃', sec_s: '12cm単装高角砲・25mm機銃', torp: '61cm四連装魚雷' }, build: mkBuild(1935, 175, [390, 320, 560], '新造青葉型重巡') },
    furutaka_ca: { ...BASE_JP_CA, name: '古鷹型重巡', layout: 'ca_furutaka', cruiseKt: 21, maxKt: 30, aa: 10, buoyancy: 68, torpedoDefense: 1, airCap: 2, gunPower: 30, gunPen: 15, torpPower: 50, note: '日本初の重巡洋艦。近代化改装により単装砲6基から20.3cm連装砲3基（前2・後1）へ換装。', armament: { main: '20.3cm連装砲×3基(6門)', aaGun: '12cm単装高角砲×4基(4門)', mg: '25mm連装×2・13mm機銃', torp: '61cm四連装魚雷×2基(8門)', depthCharge: 'なし' }, weaponLabels: { mg1: '前部20.3cm連装砲', mg2: '2番20.3cm連装砲', mg3: '後部20.3cm連装砲', sec_p: '12cm単装高角砲・機銃', sec_s: '12cm単装高角砲・機銃', torp: '61cm四連装魚雷' }, build: mkBuild(1935, 170, [380, 310, 540], '新造古鷹型重巡') },
    kuma_cl: { ...BASE_JP_CL5500, name: '球磨型軽巡', aa: 9, torpPower: 52, note: '日本海軍5500トン型軽巡の第一世代。53cm連装魚雷4基8門と14cm単装砲7門を備え、水雷戦隊旗艦や警備任務を担う。', armament: { ...BASE_JP_CL5500.armament, torp: '53cm連装魚雷×4基(8門)' }, weaponLabels: { ...BASE_JP_CL5500.weaponLabels, torp1: '前部53cm連装魚雷', torp2: '後部53cm連装魚雷' }, build: mkBuild(1935, 130, [260, 220, 648], '新造球磨型軽巡') },
    nagara_cl: { ...BASE_JP_CL5500, name: '長良型軽巡', note: '5500トン型軽巡の改良型。61cm魚雷発射管を装備し水雷戦隊旗艦として運用される。', build: mkBuild(1935, 135, [270, 230, 410], '新造長良型軽巡') },
    sendai_cl: { ...BASE_JP_CL5500, name: '川内型軽巡', layout: 'cl_sendai', note: '重油専焼缶と石炭混焼缶の併用により4本煙突を持つ5500トン型軽巡の最終発展型。', build: mkBuild(1935, 140, [280, 240, 630], '新造川内型軽巡') },
    tenryu_cl: mkClass('JP', '天龍型軽巡', 'CL', 'dd', [16, 21, 29], [8, 6, 1, 0], [36, 0, 0], [0, 0], [15, 6, 44], ['asw_upgrade'], '日本海軍初の軽巡洋艦。大型駆逐艦を拡大した軽快な船体で夜戦部隊を率いる。', { main: '14cm単装砲×4基(4門)', aaGun: '8cm単装高角砲×1基(1門)', mg: '25mm連装機銃×2基(4挺)', torp: '53cm三連装魚雷×2基(6門)', depthCharge: '投射機×1・爆雷18個' }, { mg1: '前部14cm単装砲', mg2: '後部14cm単装砲', sec_f: '前部25mm連装機銃', sec_a: '後部25mm連装機銃', torp1: '1番53cm三連装魚雷', torp2: '2番53cm三連装魚雷' }, { build: mkBuild(1935, 115, [220, 190, 340], '新造天龍型軽巡') }),
    yubari_cl: mkClass('JP', '夕張型軽巡', 'CL', 'cl_yubari', [16, 21, 29], [10, 6, 1, 0], [34, 0, 0], [0, 0], [17, 6, 46], ['aa_1944'], '3000トン級の小型船体に5500トン型並みの兵装を凝縮した実験的軽巡。大型集合煙突が特徴。', { main: '14cm連装砲×2基(4門)', aaGun: '12cm単装高角砲×1基(1門)', mg: '25mm連装機銃×2基(4挺)', torp: '61cm連装魚雷×2基(4門)', depthCharge: '投射機×1・爆雷18個' }, { mg1: '前部14cm連装砲', mg2: '後部14cm連装砲', sec_f: '12cm単装高角砲', sec_a: '25mm連装機銃', torp1: '1番61cm連装魚雷', torp2: '2番61cm連装魚雷' }, { build: mkBuild(1935, 115, [225, 195, 345], '新造夕張型軽巡') }),

    // === 駆逐艦・哨戒艇 ===
    akizuki_dd: mkClass('JP', '秋月型駆逐艦', 'DD', 'dd', [16, 22, 33], [22, 12, 1, 0], [29, 0, 0], [0, 25], [19, 5, 52], ['aa_1944', 'asw_upgrade'], '長10cm連装高角砲4基8門と九四式高射装置を備えた防空駆逐艦。機動部隊の直衛に特化し、次発装填装置付の四連装魚雷発射管も備える。', { main: '10cm連装高角砲×4基(8門)', aaGun: '主砲兼対空両用(8門)', mg: '25mm連装機銃×2基(4挺)', torp: '61cm四連装魚雷×1基(4門・次発装填付)', depthCharge: '投射機×2・爆雷54個' }, { mg1: '前部10cm連装高角砲', mg2: '後部10cm連装高角砲', sec_f: '前部25mm連装機銃', sec_a: '後部25mm連装機銃', torp1: '61cm四連装発射管', torp2: '次発装填装置' }, { build: mkBuild(1940, 135, [240, 220, 360], '秋月型防空駆逐艦') }),
    yugumo_dd: { ...BASE_JP_DD, name: '夕雲型駆逐艦', aa: 10, asw: 11, buoyancy: 25, note: '仰角75度のD型砲塔と艦橋構造を洗練させた艦隊型駆逐艦の最新鋭。', armament: { ...BASE_JP_DD.armament, main: '12.7cm連装砲(D型)×3基(6門)', aaGun: '主砲兼対空(仰角75°・限定的)' }, weaponLabels: { ...BASE_JP_DD.weaponLabels, mg1: '前部12.7cm連装砲(D型)', mg2: '後部12.7cm連装砲(D型)' }, build: mkBuild(1940, 120, [210, 190, 320], '新造艦隊駆逐艦', 'jp_nav_torp_reload') },
    kagero_dd: { ...BASE_JP_DD, name: '陽炎型駆逐艦', note: '無条約時代に建造された理想の艦隊型駆逐艦。次発装填装置付きの酸素魚雷16本を搭載。', build: mkBuild(1938, 120, [200, 180, 630], '新造駆逐艦', 'jp_nav_torp_reload') },
    asashio_dd: { ...BASE_JP_DD, name: '朝潮型駆逐艦', maxKt: 30, buoyancy: 23, note: 'ロンドン軍縮条約脱退後に建造された艦隊型駆逐艦の原型。12.7cm連装砲6門と次発装填装置付61cm四連装魚雷2基を備える。', build: mkBuild(1937, 115, [190, 170, 290], '新造朝潮型駆逐艦', 'jp_nav_treaty_exit') },
    shiratsuyu_dd: { ...BASE_JP_DD, name: '白露型駆逐艦', maxKt: 30, buoyancy: 22, gunPower: 15, note: '初春型の復原力問題を改善し、初めて61cm四連装魚雷発射管を採用した駆逐艦。', armament: { main: '12.7cm連装×2・単装×1(5門)', aaGun: 'なし', mg: '13mm連装機銃×2基(4挺)', torp: '61cm四連装魚雷×2基(8門)', depthCharge: '投射機×2・爆雷36個' }, weaponLabels: { ...BASE_JP_DD.weaponLabels, mg2: '後部12.7cm連装・単装砲', sec_f: '前部13mm連装機銃', sec_a: '後部13mm連装機銃' }, build: mkBuild(1935, 110, [180, 160, 270], '新造白露型駆逐艦') },
    hatsuharu_dd: { ...BASE_JP_DD, name: '初春型駆逐艦', maxKt: 30, buoyancy: 21, gunPower: 15, torpPower: 50, note: 'ロンドン条約の排水量制限下で重武装を追求した駆逐艦。12.7cm砲5門と61cm三連装魚雷2基を備える。', armament: { main: '12.7cm連装×2・単装×1(5門)', aaGun: 'なし', mg: '13mm単装機銃×2挺', torp: '61cm三連装魚雷×2基(6門)', depthCharge: '投射機×2・爆雷18個' }, weaponLabels: { ...BASE_JP_DD.weaponLabels, mg2: '後部12.7cm連装・単装砲', sec_f: '前部13mm機銃', sec_a: '後部13mm機銃', torp1: '1番61cm三連装魚雷', torp2: '2番61cm三連装魚雷' }, build: mkBuild(1935, 105, [170, 150, 255], '新造初春型駆逐艦') },
    fubuki_dd: { ...BASE_JP_DD, name: '吹雪型駆逐艦（特型）', maxKt: 34, aa: 7, buoyancy: 22, torpPower: 54, note: '密閉式12.7cm連装砲塔3基6門と61cm三連装魚雷発射管3基9門を初めて装備し、世界の駆逐艦設計に衝撃を与えた特型駆逐艦。', armament: { main: '12.7cm連装砲×3基(6門)', aaGun: 'なし', mg: '13mm機銃×2挺', torp: '61cm三連装魚雷×3基(9門)', depthCharge: '投射機×2・爆雷18個' }, weaponLabels: { ...BASE_JP_DD.weaponLabels, sec_f: '前部13mm機銃', sec_a: '後部13mm機銃', torp1: '1・2番61cm三連装魚雷', torp2: '3番61cm三連装魚雷' }, build: mkBuild(1935, 105, [175, 155, 260], '新造吹雪型駆逐艦') },
    mutsuki_dd: { ...BASE_JP_DD, name: '睦月型駆逐艦', ecoKt: 15, cruiseKt: 21, maxKt: 29, aa: 6, asw: 8, cargo: 2, buoyancy: 19, gunPower: 12, gunPen: 4, torpPower: 48, refitOptions: ['apd_transport', 'asw_upgrade'], note: '初めて61cm魚雷を搭載した旧式駆逐艦。ソロモン戦線では高速輸送（鼠輸送）にも活躍。', armament: { main: '12cm単装砲×4基(4門)', aaGun: 'なし', mg: '7.7mm・13mm機銃×2', torp: '61cm三連装魚雷×2基(6門)', depthCharge: '投射機×2・爆雷18個' }, weaponLabels: { mg1: '前部12cm単装砲', mg2: '後部12cm単装砲', sec_f: '前部対空機銃', sec_a: '後部13mm対空機銃', torp1: '1番61cm三連装魚雷', torp2: '2番61cm三連装魚雷' }, build: mkBuild(1935, 90, [145, 125, 215], '新造睦月型駆逐艦') },
    kamikaze_dd: { ...BASE_JP_DD, name: '神風型駆逐艦', ecoKt: 15, cruiseKt: 21, maxKt: 29, aa: 6, asw: 8, cargo: 2, buoyancy: 19, gunPower: 12, gunPen: 4, torpPower: 42, refitOptions: ['apd_transport', 'asw_upgrade'], note: '大正末期建造の旧式駆逐艦。前線護衛や小規模輸送任務に従事する。', armament: { main: '12cm単装砲×4基(4門)', aaGun: 'なし', mg: '7.7mm・13mm機銃×2', torp: '53cm連装魚雷×3基(6門)', depthCharge: '投射機×2・爆雷18個' }, weaponLabels: { mg1: '前部12cm単装砲', mg2: '後部12cm単装砲', sec_f: '前部対空機銃', sec_a: '後部13mm対空機銃', torp1: '前部53cm連装魚雷', torp2: '後部53cm連装魚雷' }, build: mkBuild(1935, 85, [135, 115, 200], '新造神風型駆逐艦') },
    pb_patrol: mkClass('JP', '第一号型哨戒艇', 'PB', 'pb', [11, 15, 18], [6, 11, 4, 2], [18, 0, 0], [0, 0], [8, 4, 0], ['asw_upgrade'], '旧式駆逐艦（峯風型等）を改造し、艦尾に大発動艇2隻搭載用の傾斜スロープを設けた強行輸送・哨戒艇。', { main: '12cm単装砲×2基(2門)', aaGun: 'なし', mg: '25mm連装機銃×3基(6挺)', torp: 'なし', depthCharge: '投射機×2・爆雷36個' }, { mg1: '1番12cm単装砲', mg2: '2番12cm単装砲', sec_m: '25mm連装機銃' }, { build: mkBuild(1940, 60, [100, 90, 160], '新造哨戒艇', 'jp_asw_sonar93') }),
    aux_gunboat: mkClass('JP', '特設砲艦・特設駆潜艇', 'PB', 'aux', [11, 14, 16], [6, 9, 4, 1], [22, 0, 0], [0, 0], [10, 4, 0], ['asw_upgrade'], '徴用捕鯨船や貨客船に12cm砲・爆雷を搭載した特設護衛艦艇。船団護衛や哨戒に投入される。', { main: '12cm単装砲×2基(2門)', aaGun: 'なし', mg: '25mm連装機銃×2基(4挺)', torp: 'なし', depthCharge: '爆雷投射機×2・爆雷24個' }, { sec_m: '12cm砲・25mm機銃' }),

    // === 1. 油槽船・タンカー群（洋上補給・燃料輸送対応） ===
    ao_high_speed: mkClass('JP', '高速タンカー（神国丸・東亜丸級）', 'AO', 'aux', [13, 17, 19], [4, 2, 16, 0], [44, 0, 0], [0, 0], [4, 2, 0], ['aa_defense'],
      '1万トン級・19ノットを発揮する優秀民間タンカーを徴用した特設油槽船。機動部隊に随伴して洋上給油を実施可能。',
      { main: '12cm単装砲×2門', aaGun: 'なし', mg: '25mm連装機銃×2基(4挺)', torp: 'なし', depthCharge: '爆雷投射機×1' }, AUX_LABELS,
      { fuelCargoCap: 1400, build: mkBuild(1935, 60, [130, 50, 190], '高速油槽船') }),
    ao_tl1: mkClass('JP', 'TL1型タンカー（1TL戦時標準）', 'AO', 'aux', [11, 15, 17], [4, 2, 18, 0], [42, 0, 0], [0, 0], [4, 2, 0], ['aa_defense'],
      '技術ツリー「基礎工業力強化 II」で解禁される1万トン級戦時標準油槽船。工期が短縮され大量の重油・原油を輸送・洋上給油できる。',
      { main: '12cm単装砲×2門', aaGun: 'なし', mg: '25mm連装機銃×2基(4挺)', torp: 'なし', depthCharge: '爆雷投射機×1' }, AUX_LABELS,
      { fuelCargoCap: 1600, build: mkBuild(1941, 48, [115, 45, 165], '1TL型油槽船', 'jp_ind_basic_2') }),
    ao_tl2: mkClass('JP', 'TL2型タンカー（2TL戦時標準）', 'AO', 'aux', [10, 13, 15], [4, 2, 18, 0], [38, 0, 0], [0, 0], [3, 2, 0], ['aa_defense'],
      '戦訓ツリー「海上護衛総司令部」で解禁される戦時急造油槽船。ブロック工法と直線船型により極めて短い工期で量産可能。',
      { main: '12cm単装砲×1門', aaGun: 'なし', mg: '25mm三連装機銃×2基(6挺)', torp: 'なし', depthCharge: '爆雷投射機×1' }, AUX_LABELS,
      { fuelCargoCap: 1650, build: mkBuild(1943, 33, [95, 40, 135], '2TL型急造油槽船') }),

    // === 2. 輸送船・貨物船・防空基幹船群 ===
    tp_transport: mkClass('JP', '特設輸送船', 'TP', 'aux', [10, 13, 16], [2, 0, 12, 2], [36, 0, 0], [0, 0], [2, 1, 0], ['aa_defense'],
      '徴用商船を改装した標準的な輸送船。物資・兵員を搭載できるが、防御力・対空火力は低い。',
      { main: 'なし', aaGun: 'なし', mg: '自衛用7.7mm単装機銃×2', torp: 'なし', depthCharge: 'なし' }, AUX_LABELS,
      { build: mkBuild(1935, 45, [90, 40, 150], '特設輸送船') }),
    tp_high_speed_cargo: mkClass('JP', '高速貨物船（崎戸丸・畿内丸級）', 'TP', 'aux', [13, 16, 18], [4, 2, 15, 2], [40, 0, 0], [0, 0], [4, 2, 0], ['aa_defense'],
      'ニューヨーク航路等で活躍した優秀高速ディーゼル貨物船を徴用。高い速力と積載量で前線への緊急輸送を担う。',
      { main: '12cm単装砲×2門', aaGun: 'なし', mg: '25mm連装機銃×2基(4挺)', torp: 'なし', depthCharge: 'なし' }, AUX_LABELS,
      { build: mkBuild(1935, 57, [120, 50, 180], '高速貨物船') }),
    tp_1a_standard: mkClass('JP', '1A型輸送船（1A戦時標準）', 'TP', 'aux', [10, 13, 15], [3, 1, 16, 2], [38, 0, 0], [0, 0], [3, 1, 0], ['aa_defense'],
      '技術ツリー「基礎工業力強化 II」で解禁される大型戦時標準貨物船。高速貨物船よりやや低速だが、工期が短縮され積載容量に優れる。',
      { main: '12cm単装砲×1門', aaGun: 'なし', mg: '25mm連装機銃×2基(4挺)', torp: 'なし', depthCharge: 'なし' }, AUX_LABELS,
      { build: mkBuild(1941, 45, [100, 40, 155], '1A型標準貨物船', 'jp_ind_basic_2') }),
    tp_2a_standard: mkClass('JP', '2A型輸送船（2A戦時標準）', 'TP', 'aux', [9, 11, 13], [4, 2, 15, 2], [34, 0, 0], [0, 0], [3, 1, 0], ['aa_defense'],
      '戦訓ツリー「海上護衛総司令部」で解禁される戦時急造貨物船。曲線部を極限まで減らした簡易設計により最短工期で大量建造できる。',
      { main: '12cm単装砲×1門', aaGun: 'なし', mg: '25mm三連装機銃×2基(6挺)', torp: 'なし', depthCharge: '爆雷投射機×1' }, AUX_LABELS,
      { build: mkBuild(1943, 30, [80, 35, 120], '2A型急造貨物船') }),
    tp_aa_escort_ship: mkClass('JP', '防空基幹船（高角砲・機銃増備船）', 'TP', 'aux', [10, 13, 15], [22, 8, 8, 1], [40, 0, 0], [12, 25], [10, 4, 0], ['asw_upgrade'],
      '戦訓ツリー「海上護衛総司令部」で解禁。輸送力を抑えた代わりに12.7cm連装高角砲・25mm三連装機銃群・対空電探を搭載し、船団防空と護衛指揮を担う。',
      { main: '12.7cm連装高角砲×2基(4門)', aaGun: '12.7cm連装高角砲×2基(4門)', mg: '25mm三連装機銃×8基(24挺)', torp: 'なし', depthCharge: '爆雷投射機×2・爆雷24個' }, AUX_LABELS,
      { isConvoyEscortCapable: true, build: mkBuild(1943, 54, [130, 120, 190], '防空基幹船') }),

    // === 3. 陸軍特殊船（揚陸母船）群 ===
    lsv_shinshumaru: mkClass('JP', '陸軍特殊船 神州丸', 'LSV', 'lsv', [12, 16, 19], [10, 4, 14, 12], [46, 1, 4], [0, 0], [8, 3, 0], ['aa_1944'],
      '大発動艇（大発）を艦尾ハッチから連続発進させる世界初のドック型揚陸母船のパイオニア。強襲上陸時の揚陸速度と生残性を大幅に高める。',
      { main: '8cm高角砲×2門', aaGun: '8cm高角砲×2門', mg: '20mm高射機関砲×6門', torp: 'なし', depthCharge: 'なし' }, LSV_LABELS,
      { build: mkBuild(1937, 90, [190, 120, 280], '神州丸級特殊船', 'jp_arm_landing_1937') }),
    lsv_akitsumaru: mkClass('JP', '陸軍特殊船 あきつ丸', 'LSV', 'lsv', [13, 17, 20], [12, 6, 14, 14], [48, 1, 8], [0, 0], [8, 3, 0], ['aa_1944'],
      '全通飛行甲板と艦尾大発格納庫を兼備した陸軍の航空・揚陸母船。直掩機・対潜哨戒機を運用しつつ多数の大発・特二式内火艇を揚陸する。',
      { main: '7.5cm野戦高射砲×2門', aaGun: '7.5cm高射砲×2門', mg: '20mm機関砲×10門', torp: 'なし', depthCharge: '爆雷投射機×2' }, LSV_LABELS,
      { build: mkBuild(1940, 105, [220, 140, 320], 'あきつ丸級特殊船', 'jp_arm_amphib_special') }),
    lsv_nigitsumaru: mkClass('JP', '陸軍特殊船 にぎつ丸', 'LSV', 'lsv', [13, 17, 20], [12, 6, 16, 14], [48, 1, 6], [0, 0], [8, 3, 0], ['aa_1944'],
      'あきつ丸の同型姉妹船（丙型特殊船）。部隊・戦車・大発動艇の大量収容と強襲上陸支援に特化した陸軍主力揚陸母船。',
      { main: '7.5cm野戦高射砲×2門', aaGun: '7.5cm高射砲×2門', mg: '20mm機関砲×10門', torp: 'なし', depthCharge: '爆雷投射機×2' }, LSV_LABELS,
      { build: mkBuild(1942, 102, [215, 135, 310], 'にぎつ丸級特殊船', 'jp_arm_amphib_special') }),
    lsv_kumanomaru: mkClass('JP', '陸軍特殊船 熊野丸', 'LSV', 'lsv', [13, 16, 19], [16, 8, 15, 16], [52, 1, 12], [12, 25], [10, 3, 0], ['aa_1944'],
      '護衛空母と同等の広大な全通飛行甲板と煙突の右舷配置を備えた大型陸軍特殊船（M丙型）。船団の対潜直衛と大発大量揚陸を両立する。',
      { main: '8cm高角砲×2門', aaGun: '8cm高角砲×2門', mg: '25mm三連装機銃×6基(18挺)', torp: 'なし', depthCharge: '爆雷投射機×2' }, LSV_LABELS,
      { build: mkBuild(1944, 114, [240, 150, 350], '熊野丸級特殊船', 'jp_nav_escort_kaibokan') }),

    // === 4. 特設水上機母艦・特設巡洋艦・工作艦・給糧艦 ===
    av_kamikawa: mkClass('JP', '特設水上機母艦（神川丸級）', 'AV', 'ca_tone', [13, 17, 20], [10, 6, 8, 2], [46, 1, 14], [0, 0], [10, 4, 0], ['aa_1944'],
      '高速優秀貨物船を改装した特設水上機母艦（川型）。零式水偵・二式水戦などを十数機搭載し、前線での水上機基地設営・哨戒・船団護衛に従事。',
      { main: '12cm単装砲×2門', aaGun: '8cm高角砲×2門', mg: '25mm連装機銃×4基(8挺)', torp: 'なし', depthCharge: '爆雷投射機×1' },
      { mg1: '前部12cm砲', mg2: '後部12cm砲', sec_p: '8cm高角砲・25mm機銃', sec_s: '8cm高角砲・25mm機銃' },
      { build: mkBuild(1935, 75, [160, 110, 240], '特設水上機母艦') }),
    aux_cruiser: mkClass('JP', '特設巡洋艦（報国丸・愛国丸級）', 'AMC', 'aux', [14, 18, 21], [10, 6, 10, 2], [44, 0, 2], [0, 0], [18, 7, 34], ['aa_defense', 'asw_upgrade'],
      '新造優秀貨客船を武装化した仮装巡洋艦。14cm砲・53cm魚雷・水上偵察機を備え、通商破壊戦や輸送船団の護衛指揮艦として活躍する。',
      { main: '14cm単装砲×4基(4門)', aaGun: '8cm単装高角砲×2基(2門)', mg: '25mm連装機銃×2基(4挺)', torp: '53cm連装魚雷×2基(4門)', depthCharge: '爆雷投射機×1・爆雷12個' }, AUX_LABELS,
      { isConvoyEscortCapable: true, build: mkBuild(1939, 84, [180, 150, 270], '特設巡洋艦') }),
    akashi_ar: mkClass('JP', '工作艦 明石（制式工作艦）', 'AR', 'aux', [12, 16, 19], [10, 2, 10, 2], [54, 1, 0], [0, 0], [6, 2, 0], ['aa_1944'],
      '最新鋭の工作機械・鋳造・光学修理設備を搭載した海軍唯一の専用工作艦（追加建造可）。造船工廠のない前線泊地（港Lv2〜3）で損傷艦の修理と兵装改装を可能にする。',
      { main: '12.7cm連装高角砲×2基(4門)', aaGun: '12.7cm連装高角砲×2基(4門)', mg: '25mm連装機銃×2基(4挺)', torp: 'なし', depthCharge: 'なし' }, AUX_LABELS,
      { repairBonus: 1.35, build: mkBuild(1937, 135, [280, 160, 420], '明石型工作艦', 'jp_nav_hull_strength') }),
    asahi_ar: mkClass('JP', '工作艦 朝日（旧式戦艦改造・追加建造不可）', 'AR', 'aux', [11, 14, 17], [8, 2, 8, 2], [68, 2, 0], [0, 0], [6, 2, 0], ['aa_1944'],
      '日露戦争の日本海海戦を戦った旧式戦艦を工作艦へ改造した特務艦（1隻限定・追加建造不可）。前線泊地での艦艇修理・整備支援に従事する。',
      { main: '8cm高角砲×2門', aaGun: '8cm高角砲×2門', mg: '25mm連装機銃×2基(4挺)', torp: 'なし', depthCharge: 'なし' }, AUX_LABELS,
      { repairBonus: 1.15 }),
    mamiya_af: mkClass('JP', '給糧艦 間宮', 'AF', 'aux', [11, 13, 14], [6, 0, 14, 2], [48, 1, 0], [0, 0], [6, 2, 0], ['aa_defense'],
      '大型冷凍庫・精米・製菓工場まで備えた連合艦隊の象徴的給糧艦。随伴艦隊および停泊泊地の糧食・真水消費を軽減し艦隊士気を維持する。',
      { main: '14cm単装砲×2門', aaGun: '8cm高角砲×2門', mg: '25mm連装機銃×2基(4挺)', torp: 'なし', depthCharge: 'なし' }, AUX_LABELS,
      { supplySaveMul: 0.75, build: mkBuild(1935, 75, [150, 80, 230], '間宮型給糧艦') }),
    irako_af: mkClass('JP', '給糧艦 伊良湖', 'AF', 'aux', [12, 15, 17], [8, 2, 15, 2], [46, 1, 0], [0, 0], [8, 3, 0], ['aa_1944'],
      '間宮に続いて建造された新鋭大型給糧艦。艦隊随伴可能な速力と大容量冷蔵設備を備え、遠征機動部隊の長期作戦を支える。',
      { main: '12cm高角砲×4門', aaGun: '12cm高角砲×4門', mg: '25mm連装機銃×2基(4挺)', torp: 'なし', depthCharge: 'なし' }, AUX_LABELS,
      { supplySaveMul: 0.72, build: mkBuild(1940, 81, [165, 95, 250], '伊良湖型給糧艦') }),

    // === 5. 潜水艦・特殊潜航艇 ===
    kaidai_ss: mkClass('JP', '海大型大型潜水艦（伊号海大1〜5型）', 'SS', 'ss', [12, 15, 20], [3, 0, 1, 0], [25, 0, 0], [0, 0], [7, 3, 62], ['asw_upgrade'], '艦隊随伴を目的として建造された日本海軍の主力大型潜水艦。高い水上速力と長大な航続力を誇る。', { main: '12cm単装甲板砲×1門', aaGun: 'なし', mg: '13mm機銃×1挺', torp: '53cm前後魚雷発射管×6〜8門（魚雷14〜16本）', depthCharge: 'なし' }, { mg1: '12cm単装甲板砲', torp: '53cm前後魚雷発射管' }, { subCruiseKt: 7, subDeepKt: 3, torpCount: 16, batteryMax: 95, midgetCap: 0, stealthBonus: 1.02, deepDiveBonus: 0.98, build: mkBuild(1935, 125, [200, 180, 290], '海大型大型潜水艦') }),
    i_boat_ss: mkClass('JP', '伊号大型潜水艦（巡潜甲・乙型）', 'SS', 'ss', [12, 16, 22], [4, 0, 2, 0], [28, 0, 1], [0, 0], [8, 4, 68], ['asw_upgrade'], '長大な航続力と九五式酸素魚雷を備える日本海軍主力大型潜水艦。艦首格納筒に零式小型水偵1機を搭載し広域索敵・雷撃を担う。', { main: '14cm単装甲板砲×1門', aaGun: 'なし', mg: '25mm連装機銃×1基(2挺)', torp: '53cm艦首魚雷発射管×6門（九五式魚雷17本）', depthCharge: 'なし' }, { mg1: '14cm単装甲板砲', torp: '53cm艦首魚雷発射管(6門)' }, { subCruiseKt: 7, subDeepKt: 3, torpCount: 17, batteryMax: 100, midgetCap: 0, stealthBonus: 1.0, deepDiveBonus: 1.0, build: mkBuild(1938, 135, [220, 200, 320], '伊号潜水艦', 'jp_nav_treaty_exit') }),
    i_boat_c_ss: mkClass('JP', '伊号大型潜水艦（巡潜丙型・甲標的母潜）', 'SS', 'ss', [12, 16, 22], [4, 0, 2, 0], [29, 0, 0], [0, 0], [8, 4, 68], ['asw_upgrade'], '水偵格納筒を廃して艦首魚雷発射管を8門へ増強し、後部甲板に特殊潜航艇（甲標的）1隻を搭載する雷撃・奇襲特化型。', { main: '14cm単装甲板砲×1門', aaGun: 'なし', mg: '25mm連装機銃×1基(2挺)', torp: '53cm艦首魚雷発射管×8門（九五式魚雷20本）', depthCharge: 'なし' }, { mg1: '14cm単装甲板砲', torp: '53cm艦首魚雷発射管(8門)' }, { subCruiseKt: 7, subDeepKt: 3, torpCount: 20, batteryMax: 100, midgetCap: 1, stealthBonus: 0.98, deepDiveBonus: 1.0, build: mkBuild(1940, 140, [230, 220, 330], '伊号丙型母潜', 'jp_midget_sub') }),
    ro_boat_ss: mkClass('JP', '呂号中型潜水艦（海中・呂百型）', 'SS', 'ss', [11, 14, 19], [3, 0, 1, 0], [20, 0, 0], [0, 0], [5, 3, 55], [], '小型で小回りが利き、沿岸・海峡での待ち伏せ雷撃や局地防衛に適した中型潜水艦。', { main: '8cm単装高角砲×1門', aaGun: 'なし', mg: '25mm単装機銃×1挺', torp: '53cm艦首魚雷発射管×4門（魚雷10本）', depthCharge: 'なし' }, { mg1: '8cm単装高角砲', torp: '53cm艦首魚雷発射管(4門)' }, { subCruiseKt: 7, subDeepKt: 3, torpCount: 10, batteryMax: 90, stealthBonus: 1.15, deepDiveBonus: 1.0, build: mkBuild(1935, 95, [150, 130, 220], '呂号中型潜水艦') }),
    i400_ss: mkClass('JP', '伊400型潜水艦（潜特型）', 'SS', 'ss', [13, 16, 19], [8, 0, 4, 0], [44, 0, 3], [14, 25], [9, 4, 68], [], '地球一周半の航続力と大型水密格納筒を備えた水中空母。特殊攻撃機「晴嵐」3機を搭載し隠密奇襲を行う。', { main: '14cm単装甲板砲×1門', aaGun: 'なし', mg: '25mm三連装×3・単装×1(10挺)', torp: '53cm艦首魚雷発射管×8門（魚雷20本）', depthCharge: 'なし' }, { mg1: '14cm単装甲板砲', torp: '53cm艦首魚雷発射管(8門)' }, { subCruiseKt: 7, subDeepKt: 3, torpCount: 20, batteryMax: 120, stealthBonus: 0.88, deepDiveBonus: 1.05, build: mkBuild(1943, 210, [360, 300, 520], '伊400型潜特型') }),
    i201_ss: mkClass('JP', '伊201型潜水艦（潜高型）', 'SS', 'ss', [12, 15, 16], [4, 0, 1, 0], [28, 0, 0], [14, 20], [4, 2, 70], [], '流線型船体と大容量蓄電池により水中速力19ノットを発揮する水中高速潜水艦。爆雷回避能力に極めて優れる。', { main: 'なし', aaGun: 'なし', mg: '25mm連装機銃×2基(4挺)', torp: '53cm艦首魚雷発射管×4門（魚雷10本）', depthCharge: 'なし' }, { torp: '53cm艦首魚雷発射管(4門)' }, { subCruiseKt: 13, subDeepKt: 6, torpCount: 10, batteryMax: 145, stealthBonus: 1.25, deepDiveBonus: 1.32, build: mkBuild(1945, 145, [240, 210, 340], '伊201型潜高型') }),
    maruyu_ss: mkClass('JP', '三式潜航輸送艇（まるゆ）', 'SS', 'ss_midget', [7, 9, 10], [1, 0, 4, 0], [14, 0, 0], [0, 0], [0, 0, 0], [], '陸軍が独自開発した隠密輸送専用の小型潜水艇。武装を持たないが極小の船体と低騒音で封鎖海域を潜航突破し物資を揚陸する。', { main: 'なし', aaGun: 'なし', mg: '自衛用7.7mm機銃×1', torp: 'なし（輸送専用）', depthCharge: 'なし' }, { torp: '前部物資格納区画' }, { isCargoSub: true, subCruiseKt: 5, subDeepKt: 3, torpCount: 0, batteryMax: 85, stealthBonus: 1.38, deepDiveBonus: 1.0, build: mkBuild(1943, 45, [70, 30, 110], 'まるゆ輸送艇') }),
    kohyoteki_ss: mkClass('JP', '甲標的（特殊潜航艇）', 'SS', 'ss_midget', [8, 12, 19], [0, 0, 0, 0], [9, 0, 0], [0, 0], [0, 0, 48], [], '母潜や前線基地から発進する2人乗り特殊潜航艇。電池容量が極めて短い反面、ソナーに映りにくく泊地・海峡への隠密奇襲に威力を発揮。', { main: 'なし', aaGun: 'なし', mg: 'なし', torp: '45cm艦首魚雷発射管×2門（九七式魚雷2本）', depthCharge: 'なし' }, { torp: '45cm魚雷発射管(2門)' }, { isMidget: true, subCruiseKt: 12, subDeepKt: 4, torpCount: 2, batteryMax: 42, stealthBonus: 1.48, deepDiveBonus: 0.90, build: mkBuild(1940, 36, [55, 65, 90], '甲標的特殊潜航艇') }),
    koryu_ss: mkClass('JP', '蛟龍（特殊潜航艇・丁型）', 'SS', 'ss_midget', [9, 12, 16], [0, 0, 0, 0], [11, 0, 0], [0, 0], [0, 0, 50], [], 'ディーゼル発電機による自己充電と1,000海里の航続力を備えた量産型特殊潜航艇。母艦なしで沿岸拠点から単独出撃可能。', { main: 'なし', aaGun: 'なし', mg: 'なし', torp: '45cm艦首魚雷発射管×2門（魚雷2本）', depthCharge: 'なし' }, { torp: '45cm魚雷発射管(2門)' }, { isMidget: true, canRecharge: true, subCruiseKt: 10, subDeepKt: 4, torpCount: 2, batteryMax: 85, stealthBonus: 1.38, deepDiveBonus: 1.0, build: mkBuild(1945, 48, [70, 80, 110], '蛟龍特殊潜航艇') }),
    soryu_cv: mkClass('JP', '蒼龍型空母', 'CV', 'cv', [16, 22, 34], [14, 2, 0, 0], [92, 2, 60], [0, 40], [12, 4, 0], ['aa_1943', 'aa_1944'], '高速中型正規空母', { main: 'なし', aaGun: '12.7cm連装高角砲×6基(12門)', mg: '25mm連装機銃×14基(28挺)', torp: 'なし', depthCharge: 'なし' }, { sec_fp: '12.7cm連装高角砲', sec_fs: '12.7cm連装高角砲', sec_ap: '25mm機銃', sec_as: '25mm機銃' }, { build: mkBuild(1935, 360, [620, 480, 920], '蒼龍型空母', 'jp_wpn_soryu', [9,1934,540,0,0,null,{'key':'jp_wpn_soryu','desc':'蒼龍型空母の設計・建造体制を確立（起工可能年は1935年）'}]) }),
    zuiho_cvl: mkClass('JP', '瑞鳳型軽空母', 'CVL', 'cv', [15, 21, 28], [12, 2, 0, 0], [64, 1, 32], [0, 35], [10, 3, 0], ['aa_1943', 'aa_1944'], '潜水母艦から改装の軽空母', { main: 'なし', aaGun: '12.7cm連装高角砲×4基(8門)', mg: '25mm連装機銃×8基(16挺)', torp: 'なし', depthCharge: 'なし' }, { sec_fp: '12.7cm連装高角砲', sec_fs: '12.7cm連装高角砲', sec_ap: '25mm機銃', sec_as: '25mm機銃' }, { build: mkBuild(1940, 180, [420, 340, 640], '瑞鳳型軽空母', 'jp_wpn_zuiho', [8,1938,540,4,0,'jp_nav_hull_strength']) }),
    taiyo_cve: mkClass('JP', '大鷹型護衛空母', 'CVE', 'cv', [13, 17, 21], [12, 6, 0, 0], [58, 1, 30], [0, 30], [8, 3, 0], ['aa_1944'], '船団護衛・航空機輸送', { main: 'なし', aaGun: '高角砲・25mm機銃', mg: '25mm機銃', torp: 'なし', depthCharge: 'なし' }, {}, { build: mkBuild(1940, 150, [330, 270, 510], '大鷹型護衛空母', 'jp_wpn_taiyo', [7,1940,360,6,7,'jp_nav_hull_strength']) }),
    agano_cl: mkClass('JP', '阿賀野型軽巡洋艦', 'CL', 'cl', [16, 22, 35], [16, 8, 2, 2], [52, 1, 3], [12, 40], [30, 9, 58], ['aa_1943', 'aa_1944', 'asw_upgrade'], '水雷戦隊旗艦', { main: '15.2cm連装砲', aaGun: '高角砲・25mm機銃', mg: '25mm機銃', torp: '魚雷発射管', depthCharge: '爆雷' }, {}, { build: mkBuild(1940, 170, [380, 320, 560], '阿賀野型軽巡洋艦', 'jp_wpn_agano', [1,1939,720,6,1,'jp_nav_hull_strength']) }),
    oyodo_cl: mkClass('JP', '大淀型軽巡洋艦', 'CL', 'cl', [16, 22, 35], [20, 6, 2, 2], [58, 1, 6], [14, 45], [30, 9, 0], ['aa_1943', 'aa_1944', 'asw_upgrade'], '潜水艦隊旗艦・水偵6機', { main: '15.5cm三連装砲×2基(6門)', aaGun: '10cm連装高角砲×4基(8門)', mg: '25mm三連装機銃×6基(18挺)', torp: 'なし', depthCharge: '爆雷投射機' }, { mg1: '前部15.5cm三連装砲', mg2: '後部15.5cm三連装砲', sec_p: '10cm連装高角砲', sec_s: '10cm連装高角砲' }, { build: mkBuild(1941, 190, [430, 360, 630], '大淀型軽巡洋艦', 'jp_wpn_oyodo', [4,1940,720,7,4,'jp_nav_hull_strength']) }),
    shimakaze_dd: mkClass('JP', '島風型駆逐艦', 'DD', 'dd', [16, 22, 40], [14, 10, 1, 2], [26, 0, 0], [10, 35], [18, 6, 72], ['aa_1943', 'aa_1944', 'asw_upgrade'], '40ノット超・五連装魚雷3基', { main: '12.7cm連装高角砲', aaGun: '高角砲・25mm機銃', mg: '25mm機銃', torp: '魚雷発射管', depthCharge: '爆雷' }, {}, { build: mkBuild(1941, 120, [260, 230, 390], '島風型駆逐艦', 'jp_wpn_shimakaze', [6,1940,630,7,6,'jp_nav_torp_reload']) }),
    matsu_dd: mkClass('JP', '松型駆逐艦', 'DD', 'dd', [14, 19, 27], [16, 12, 1, 2], [20, 0, 0], [8, 30], [12, 4, 48], ['aa_1943', 'aa_1944', 'asw_upgrade'], '量産型護衛駆逐艦', { main: '12.7cm連装高角砲', aaGun: '高角砲・25mm機銃', mg: '25mm機銃', torp: '魚雷発射管', depthCharge: '爆雷' }, {}, { build: mkBuild(1943, 80, [170, 150, 260], '松型駆逐艦', 'jp_wpn_matsu', [3,1942,540,7,3,'jp_nav_type3_dc']) }),
    kaibokan_de: mkClass('JP', '海防艦（丙・丁型）', 'DE', 'dd', [11, 15, 16], [10, 16, 1, 2], [18, 0, 0], [8, 25], [8, 3, 0], ['aa_1944', 'asw_upgrade'], '船団護衛専用', { main: '12cm単装高角砲×2門', aaGun: '主砲兼対空両用', mg: '25mm連装機銃×3基', torp: 'なし', depthCharge: '爆雷投射機・爆雷120個' }, { mg1: '前部12cm高角砲', mg2: '後部12cm高角砲', sec_m: '25mm機銃・爆雷投射機' }, { build: mkBuild(1944, 70, [140, 120, 220], '海防艦（丙・丁型）', 'jp_wpn_kaibokan', [2,1943,360,7,2,'jp_nav_escort_kaibokan']) }),
    ro35_ss: mkClass('JP', '呂三五型潜水艦', 'SS', 'ss', [11, 14, 19], [3, 0, 1, 0], [20, 0, 0], [0, 0], [5, 3, 56], ['aa_1944'], '中型潜水艦', { main: '14cm単装甲板砲', aaGun: '高角砲・25mm機銃', mg: '25mm機銃', torp: '魚雷発射管', depthCharge: 'なし' }, {}, { build: mkBuild(1941, 95, [170, 150, 250], '呂三五型潜水艦', 'jp_wpn_ro35', [5,1941,540,7,5,'jp_nav_oxygen_torp']) })
  };


  // === 2026-12-16精査追加: 日米艦艇の艦級・改装型・補助艦艇（優先度A/B） ===
  // 近縁艦級を土台に役割・速力・搭載機・火力・対潜等の差を上書きする。
  // build.dev により兵器開発ノードが自動生成され、1935年在籍艦は設計1934年・前提なしで開始時解禁済みになる。
  const deriveShipVariant = (baseKey, name, note, overrides, buildSpec) => {
    const base = JP_SHIP_CLASSES[baseKey];
    const { buildCostScale = 1, buildDays, ...rest } = overrides || {};
    const out = { ...base, name, note,
      armament: { ...(base.armament || {}) }, weaponLabels: { ...(base.weaponLabels || {}) },
      refitOptions: [...(base.refitOptions || [])] };
    for (const [k, v] of Object.entries(rest)) {
      if (v === null) delete out[k]; else out[k] = v;
    }
    const bb = base.build || {};
    out.build = mkBuild(buildSpec.minYear, buildDays || bb.buildDays || 120,
      (bb.cost || [200, 180, 320]).map((x) => Math.round(x * buildCostScale)), name, buildSpec.reqTech,
      [buildSpec.seq, buildSpec.designYear, buildSpec.devDays, buildSpec.tier, buildSpec.col, buildSpec.prereq]);
    return out;
  };
  Object.assign(JP_SHIP_CLASSES, {
    hiyo_cv: deriveShipVariant('soryu_cv',"飛鷹型空母","客船改装の高速空母",{"maxKt":26,"aa":16,"buoyancy":88,"airCap":53},{"seq":373,"minYear":1942,"designYear":1940,"devDays":420,"tier":5,"col":5,"prereq":"jp_nav_hull_strength","reqTech":"jp_wpn_hiyo_cv"}),
    chitose_cvl: deriveShipVariant('zuiho_cvl',"千歳型軽空母（空母改装型）","水上機母艦から改装した軽空母",{"airCap":30,"maxKt":28},{"seq":374,"minYear":1944,"designYear":1943,"devDays":300,"tier":6,"col":6,"prereq":"jp_wpn_zuiho","reqTech":"jp_wpn_chitose_cvl"}),
    ryuho_cvl: deriveShipVariant('zuiho_cvl',"龍鳳型軽空母","潜水母艦大鯨から改装した軽空母",{"airCap":31,"maxKt":26,"buoyancy":60},{"seq":375,"minYear":1942,"designYear":1941,"devDays":360,"tier":5,"col":7,"prereq":"jp_nav_hull_strength","reqTech":"jp_wpn_ryuho_cvl"}),
    kaiyo_cve: deriveShipVariant('taiyo_cve',"海鷹型護衛空母","客船改装の護衛空母",{"airCap":24,"maxKt":23},{"seq":376,"minYear":1943,"designYear":1942,"devDays":240,"tier":6,"col":0,"prereq":"jp_wpn_taiyo","reqTech":"jp_wpn_kaiyo_cve"}),
    shinyo_cve: deriveShipVariant('taiyo_cve',"神鷹型護衛空母","ドイツ客船シャルンホルスト改装",{"airCap":33,"maxKt":22},{"seq":377,"minYear":1943,"designYear":1942,"devDays":240,"tier":6,"col":1,"prereq":"jp_wpn_taiyo","reqTech":"jp_wpn_shinyo_cve"}),
    unyo_cve: deriveShipVariant('taiyo_cve',"雲鷹型護衛空母","客船改装の護衛空母",{"airCap":30,"maxKt":21},{"seq":378,"minYear":1942,"designYear":1941,"devDays":240,"tier":5,"col":2,"prereq":"jp_wpn_taiyo","reqTech":"jp_wpn_unyo_cve"}),
    chuyo_cve: deriveShipVariant('taiyo_cve',"沖鷹型護衛空母","客船改装の護衛空母",{"airCap":30,"maxKt":21},{"seq":379,"minYear":1942,"designYear":1942,"devDays":240,"tier":6,"col":3,"prereq":"jp_wpn_taiyo","reqTech":"jp_wpn_chuyo_cve"}),
    mizuho_cs: deriveShipVariant('chitose_cs',"瑞穂型水上機母艦","大型水上機母艦",{"airCap":24,"cargo":8},{"seq":380,"minYear":1939,"designYear":1937,"devDays":360,"tier":3,"col":4,"prereq":"jp_nav_treaty_exit","reqTech":"jp_wpn_mizuho_cs"}),
    nisshin_cs: deriveShipVariant('chitose_cs',"日進型水上機母艦","甲標的・大発搭載可能な水上機母艦",{"airCap":20,"cargo":12,"landingCraftCap":8},{"seq":381,"minYear":1942,"designYear":1940,"devDays":360,"tier":5,"col":5,"prereq":"jp_nav_treaty_exit","reqTech":"jp_wpn_nisshin_cs"}),
    akitsushima_av: deriveShipVariant('av_kamikawa',"秋津洲型飛行艇母艦","大型飛行艇支援艦",{"role":"AV","airCap":8,"cargo":10},{"seq":382,"minYear":1942,"designYear":1940,"devDays":360,"tier":5,"col":6,"prereq":"jp_nav_hull_strength","reqTech":"jp_wpn_akitsushima_av"}),
    katori_cl: deriveShipVariant('kuma_cl',"香取型練習巡洋艦","練習巡洋艦・旗艦設備",{"maxKt":18,"aa":10,"gunPower":18,"torpPower":0,"airCap":1},{"seq":383,"minYear":1940,"designYear":1938,"devDays":360,"tier":3,"col":7,"prereq":"jp_nav_hull_strength","reqTech":"jp_wpn_katori_cl"}),
    ise_hybrid_bb: deriveShipVariant('ise_bb',"伊勢型航空戦艦（改装型）","後部砲塔撤去・飛行甲板増設型",{"airCap":22,"gunPower":64,"aa":24},{"seq":384,"minYear":1943,"designYear":1942,"devDays":360,"tier":6,"col":0,"prereq":"jp_nav_hull_strength","reqTech":"jp_wpn_ise_hybrid_bb"}),
    mogami_aviation_ca: deriveShipVariant('mogami_ca',"最上型航空巡洋艦（改装型）","後部砲塔撤去・水上機運用強化型",{"airCap":11,"gunPower":36,"aa":20},{"seq":385,"minYear":1943,"designYear":1942,"devDays":300,"tier":6,"col":1,"prereq":"jp_nav_treaty_exit","reqTech":"jp_wpn_mogami_aviation_ca"}),
    minekaze_dd: deriveShipVariant('kamikaze_dd',"峯風型駆逐艦","一等駆逐艦",{"maxKt":34,"gunPower":14,"torpPower":42,"buoyancy":20},{"seq":386,"minYear":1935,"designYear":1934,"devDays":150,"tier":0,"col":2,"prereq":null,"reqTech":"jp_wpn_minekaze_dd"}),
    wakatake_dd: deriveShipVariant('kamikaze_dd',"若竹型駆逐艦","二等駆逐艦",{"maxKt":30,"gunPower":12,"torpPower":36,"buoyancy":18},{"seq":387,"minYear":1935,"designYear":1934,"devDays":150,"tier":0,"col":3,"prereq":null,"reqTech":"jp_wpn_wakatake_dd"}),
    fuyutsuki_dd: deriveShipVariant('akizuki_dd',"冬月型駆逐艦","秋月型の後期型",{"aa":20},{"seq":388,"minYear":1944,"designYear":1943,"devDays":300,"tier":6,"col":4,"prereq":"jp_nav_akizuki_plan","reqTech":"jp_wpn_fuyutsuki_dd"}),
    tachibana_dd: deriveShipVariant('matsu_dd',"橘型駆逐艦","松型改良の量産駆逐艦",{"aa":18,"asw":14},{"seq":389,"minYear":1945,"designYear":1944,"devDays":240,"tier":7,"col":5,"prereq":"jp_wpn_matsu","reqTech":"jp_wpn_tachibana_dd"}),
    shimushu_de: deriveShipVariant('kaibokan_de',"占守型海防艦","初期型海防艦",{"role":"DE","maxKt":20,"asw":14,"gunPower":10},{"seq":390,"minYear":1940,"designYear":1938,"devDays":300,"tier":3,"col":6,"prereq":"jp_asw_sonar93","reqTech":"jp_wpn_shimushu_de"}),
    etorofu_de: deriveShipVariant('kaibokan_de',"択捉型海防艦","海防艦",{"role":"DE","maxKt":20,"asw":16},{"seq":391,"minYear":1943,"designYear":1941,"devDays":300,"tier":5,"col":7,"prereq":"jp_nav_escort_kaibokan","reqTech":"jp_wpn_etorofu_de"}),
    mikura_de: deriveShipVariant('kaibokan_de',"御蔵型海防艦","海防艦",{"role":"DE","maxKt":20,"asw":17},{"seq":392,"minYear":1943,"designYear":1942,"devDays":300,"tier":6,"col":0,"prereq":"jp_nav_escort_kaibokan","reqTech":"jp_wpn_mikura_de"}),
    hiburi_de: deriveShipVariant('kaibokan_de',"日振型海防艦","海防艦",{"role":"DE","maxKt":20,"asw":18},{"seq":393,"minYear":1944,"designYear":1943,"devDays":240,"tier":6,"col":1,"prereq":"jp_wpn_kaibokan","reqTech":"jp_wpn_hiburi_de"}),
    ukuru_de: deriveShipVariant('kaibokan_de',"鵜来型海防艦","量産型海防艦",{"role":"DE","maxKt":20,"asw":18,"aa":12},{"seq":394,"minYear":1944,"designYear":1943,"devDays":240,"tier":6,"col":2,"prereq":"jp_wpn_kaibokan","reqTech":"jp_wpn_ukuru_de"}),
    i121_ss: deriveShipVariant('kaidai_ss',"伊121型機雷敷設潜水艦","機雷敷設潜水艦",{"cargo":4,"torpPower":50,"torpCount":12},{"seq":395,"minYear":1935,"designYear":1934,"devDays":180,"tier":0,"col":3,"prereq":null,"reqTech":"jp_wpn_i121_ss"}),
    ro100_ss: deriveShipVariant('ro35_ss',"呂百型潜水艦","小型潜水艦",{"maxKt":15,"torpPower":48,"stealthBonus":1.2},{"seq":396,"minYear":1943,"designYear":1942,"devDays":300,"tier":6,"col":4,"prereq":"jp_wpn_ro35","reqTech":"jp_wpn_ro100_ss"}),
    i351_ss: deriveShipVariant('i_boat_ss',"伊351型輸送潜水艦","航空燃料輸送潜水艦",{"cargo":10,"torpPower":40,"airCap":0,"isCargoSub":true},{"seq":397,"minYear":1945,"designYear":1943,"devDays":420,"tier":6,"col":5,"prereq":"jp_nav_oxygen_torp","reqTech":"jp_wpn_i351_ss"}),
    i361_ss: deriveShipVariant('i_boat_c_ss',"伊361型輸送潜水艦","回天搭載・輸送潜水艦",{"cargo":6,"midgetCap":5,"torpPower":36},{"seq":398,"minYear":1944,"designYear":1943,"devDays":360,"tier":6,"col":6,"prereq":"jp_midget_sub","reqTech":"jp_wpn_i361_ss"}),
    kaiten_ss: deriveShipVariant('kohyoteki_ss',"回天（人間魚雷）","特殊攻撃兵器",{"maxKt":30,"torpPower":55,"batteryMax":60},{"seq":399,"minYear":1944,"designYear":1944,"devDays":240,"tier":7,"col":7,"prereq":"jp_midget_sub","reqTech":"jp_wpn_kaiten_ss"}),
    kairyu_ss: deriveShipVariant('koryu_ss',"海龍（特殊潜航艇）","小型特殊潜航艇",{"maxKt":16,"torpPower":46},{"seq":400,"minYear":1945,"designYear":1945,"devDays":240,"tier":7,"col":0,"prereq":"jp_nav_koryu_midget","reqTech":"jp_wpn_kairyu_ss"}),
    hayasui_ao: deriveShipVariant('ao_high_speed',"速吸型給油艦","艦隊給油艦",{"cargo":18,"airCap":0,"aa":14},{"seq":401,"minYear":1944,"designYear":1943,"devDays":360,"tier":6,"col":1,"prereq":"jp_ind_basic_2","reqTech":"jp_wpn_hayasui_ao"}),
    kamoi_ao: deriveShipVariant('ao_high_speed',"神威型給油艦","給油艦",{"maxKt":15,"cargo":16},{"seq":402,"minYear":1935,"designYear":1934,"devDays":180,"tier":0,"col":2,"prereq":null,"reqTech":"jp_wpn_kamoi_ao"}),
    shiretoko_ao: deriveShipVariant('ao_high_speed',"知床型給油艦","給油艦",{"maxKt":14,"cargo":15},{"seq":403,"minYear":1935,"designYear":1934,"devDays":180,"tier":0,"col":3,"prereq":null,"reqTech":"jp_wpn_shiretoko_ao"}),
    notoro_ao: deriveShipVariant('ao_high_speed',"能登呂型給油艦","給油艦・水上機母艦兼用",{"maxKt":12,"cargo":14},{"seq":404,"minYear":1935,"designYear":1934,"devDays":180,"tier":0,"col":4,"prereq":null,"reqTech":"jp_wpn_notoro_ao"}),
    jingei_as: deriveShipVariant('mamiya_af',"迅鯨型潜水母艦","潜水母艦",{"role":"AS","cargo":12,"supplySaveMul":null},{"seq":405,"minYear":1935,"designYear":1934,"devDays":180,"tier":0,"col":5,"prereq":null,"reqTech":"jp_wpn_jingei_as"}),
    taigei_as: deriveShipVariant('mamiya_af',"大鯨型潜水母艦","潜水母艦",{"role":"AS","cargo":12,"supplySaveMul":null},{"seq":406,"minYear":1935,"designYear":1934,"devDays":180,"tier":0,"col":6,"prereq":null,"reqTech":"jp_wpn_taigei_as"}),
    chogei_as: deriveShipVariant('mamiya_af',"長鯨型潜水母艦","潜水母艦",{"role":"AS","cargo":12,"supplySaveMul":null},{"seq":407,"minYear":1935,"designYear":1934,"devDays":180,"tier":0,"col":7,"prereq":null,"reqTech":"jp_wpn_chogei_as"}),
    kashino_af: deriveShipVariant('mamiya_af',"樫野型運送艦","弾薬運送艦",{"cargo":16},{"seq":408,"minYear":1940,"designYear":1938,"devDays":360,"tier":3,"col":0,"prereq":"jp_nav_hull_strength","reqTech":"jp_wpn_kashino_af"})
  });

  registerShipClasses(JP_SHIP_CLASSES);
})(window);