(function(global) {
  const cui = global.SolomonCommonUI || {};
  const $ = cui.$ || ((id) => document.getElementById(id));
  const bindAll = cui.bindAll || ((root, attr, fn) => root?.querySelectorAll(`[${attr}]`).forEach((b) => { b.onclick = (e) => fn(b.getAttribute(attr), b, e); }));
  const escHtml = cui.escapeHtml || global.escapeHtmlCommon || ((v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));

  let catalogState = { sideMode: 'own', category: 'ships', subFilter: 'all', query: '' };

  const ARMOR_PROFILES = {
      yamato_bb: '舷側410mm・甲板200mm・砲塔前盾650mm・バーベット560mm・司令塔500mm',
      yamato_1944_bb: '舷側410mm・甲板200mm・砲塔前盾650mm・バーベット560mm・司令塔500mm',
      yamato_1945_bb: '舷側410mm・甲板200mm・砲塔前盾650mm・バーベット560mm・司令塔500mm',
      super_yamato_bb: '舷側460mm（想定）・甲板230mm・砲塔前盾700mm',
      nagato_bb: '舷側305mm・甲板127mm・砲塔前盾356mm・バーベット305mm',
      fuso_bb: '舷側305mm・甲板51〜114mm・砲塔前盾280mm',
      fuso_1944_bb: '舷側305mm・甲板51〜114mm・砲塔前盾280mm',
      ise_bb: '舷側305mm・甲板55〜122mm・砲塔前盾280mm',
      kongo_bb: '舷側203mm・甲板38〜120mm・砲塔前盾229mm',
      kongo_1935_bb: '舷側203mm・甲板38〜70mm・砲塔前盾229mm',
      akagi_cv: '舷側152mm・甲板57mm（巡洋戦艦由来）',
      akagi_3deck_cv: '舷側152mm・甲板57mm',
      kaga_cv: '舷側152mm・甲板38mm',
      kaga_3deck_cv: '舷側152mm・甲板38mm',
      shokaku_cv: '舷側46〜165mm・甲板65mm',
      taiho_cv: '飛行甲板75mm（装甲甲板）・舷側55〜152mm',
      shinano_cv: '舷側160mm・飛行甲板75mm（大和型船体）',
      hosho_cv: '装甲ほぼなし（船体構造材のみ）',
      hosho_1944_cv: '装甲ほぼなし（船体構造材のみ）',
      ryujo_cv: '舷側13mm程度・甲板25mm',
      takao_ca: '舷側102mm・甲板35mm・砲塔25mm',
      myoko_ca: '舷側102mm・甲板35mm',
      mogami_ca: '舷側100mm・甲板35〜60mm',
      mogami_cl: '舷側100mm・甲板35〜60mm',
      tone_ca: '舷側100mm・甲板31〜65mm',
      aoba_ca: '舷側76mm・甲板35mm',
      furutaka_ca: '舷側76mm・甲板35mm',
      kuma_cl: '舷側64mm・甲板29mm',
      nagara_cl: '舷側64mm・甲板29mm',
      sendai_cl: '舷側64mm・甲板29mm',
      tenryu_cl: '舷側51mm・甲板25mm',
      yubari_cl: '舷側38mm・甲板25mm（傾斜装甲）',
      lexington_cv: '舷側178mm・甲板51mm（巡洋戦艦由来）',
      yorktown_cv: '舷側102mm・甲板38mm',
      essex_cv: '舷側64〜102mm・甲板38mm',
      nc_bb: '舷側305mm・甲板140〜184mm・砲塔前盾406mm',
      iowa_bb: '舷側307mm・甲板152mm・砲塔前盾495mm',
      midway_cv: '舷側193mm・飛行甲板87mm（装甲甲板）',
      uk_queen_elizabeth_bb: "舷側330mm・甲板76〜127mm・砲塔前盾330mm",
      uk_warspite_bb: "舷側330mm・甲板76〜127mm・砲塔前盾330mm",
      uk_revenge_bb: "舷側330mm・甲板51〜102mm・砲塔前盾330mm",
      uk_renown_bc: "舷側229mm（大改装後）・甲板51〜102mm",
      uk_repulse_bc: "舷側152mm・甲板51〜102mm",
      uk_king_george_v_bb: "舷側348mm・甲板124〜152mm・砲塔前盾324mm",
      uk_nelson_bb: "舷側356mm・甲板159mm・砲塔前盾406mm",
      uk_hermes_cv: "舷側76mm・甲板25mm",
      uk_eagle_cv: "舷側114mm・甲板38mm", uk_colossus_cv: "舷側なし・甲板25mm", uk_unicorn_cv: "舷側なし・甲板51mm",
      uk_attacker_cve: "舷側なし・甲板なし", uk_ruler_cve: "舷側なし・甲板なし", uk_roberts_monitor: "舷側330mm・甲板102mm",
      karel_doorman_qh1: "舷側なし・甲板なし", dixmude_cve: "舷側なし・甲板なし", arromanches_cv: "舷側なし・甲板25mm",
      uk_illustrious_cv: "飛行甲板76mm（装甲甲板）・舷側114mm",
      uk_indomitable_cv: "飛行甲板76mm（装甲甲板）・舷側114mm",
      uk_implacable_cv: "飛行甲板76mm（装甲甲板）・舷側114mm",
      uk_county_kent_ca: "舷側25〜114mm・甲板38mm",
      uk_county_london_ca: "舷側89mm・甲板38mm",
      uk_exeter_ca: "舷側76mm・甲板51mm",
      uk_hawkins_ca: "舷側51〜76mm・甲板38mm",
      uk_town_southampton_cl: "舷側114mm・甲板51mm",
      uk_town_edinburgh_cl: "舷側114mm・甲板51mm",
      uk_fiji_cl: "舷側89mm・甲板51mm",
      uk_dido_cl: "舷側76mm・甲板25mm",
      uk_leander_cl: "舷側76mm・甲板51mm",
      uk_arethusa_cl: "舷側76mm・甲板51mm",
      uk_swiftsure_cl: "舷側89mm・甲板51mm",
      uk_emerald_cl: "舷側76mm・甲板25mm",
      uk_danae_cl: "舷側76mm・甲板25mm",
      uk_c_class_cl: "舷側76mm・甲板25mm",
      de_ruyter: "舷側50mm・甲板30mm",
      java_class: "舷側75mm・甲板25mm",
      tromp_class: "舷側15〜25mm",
      soerabaia: "舷側150mm・甲板50mm",
      duguay_trouin_cl: "舷側20mm・甲板20mm（軽防御）",
      suffren_ca: "舷側60mm・甲板30mm",
      richelieu_bb: "舷側327mm・甲板150〜170mm・砲塔前盾430mm",
      la_galissonniere_cl: "舷側105mm・甲板38mm",
      duquesne_ca: "舷側30mm・甲板30mm（軽防御）"
    };
  const SILHOUETTE_HINTS = {
    cv: '識別点: 右舷小型艦橋・甲板上に煙突なし（右舷下方湾曲煙突）・前部白線標識',
    cv_us: '識別点: 右舷の大型アイランドと一体化した直立煙突',
    cvl: '識別点: 小型飛行甲板・右舷下方湾曲煙突（島型艦橋の有無は艦級による）',
    cs: '識別点: 艦首側に12.7cm連装高角砲2基・中央に集合煙突・後部に大型水上機作業甲板',
    bb: '識別点: 高い檣楼（パゴダ）型艦橋・直立煙突・連装主砲塔と光学測距儀',
    bb_us: '識別点: 塔型艦橋・直立煙突・三連装主砲塔（標準型は前2・後2）',
    bb_uk: '識別点: 箱型の重厚なクイーン・アンズ・マンション型艦橋・直立煙突',
    bb_de: '識別点: 凌波性の高いクリッパー艦首・大型塔型前檣・太い集合1本煙突・前2後2連装主砲',
    ca: '識別点: 前部3基・後部2基の計5砲塔・大型城郭型艦橋・誘導煙突（湾曲第1煙突）',
    ca_mogami: '識別点: 前部3基・後部2基の計5砲塔・大型の集合1本煙突・塔型艦橋',
    ca_furutaka: '識別点: 前部2基・後部1基の計3砲塔・塔型艦橋・誘導煙突・中央カタパルト',
    ca_us: '識別点: 艦橋直後に立つ三脚前檣・直立2本煙突・中央格納庫・三連装砲（前2・後1）',
    ca_us_4t: '識別点: 前部2基・後部2基の計4砲塔背負い式・艦橋後方の三脚前檣・直立2本煙突',
    ca_tone: '識別点: 全主砲4基を艦首側に集中配置・後部は水上機作業甲板とカタパルト',
    cl: '識別点: 細長い船体・単装または連装主砲・煙突2〜3本',
    cl_sendai: '識別点: 匙型艦首・5500トン型唯一の特徴的な4本煙突・中央滑走台',
    cl_yubari: '識別点: 3000トン級小型船体・傾斜した大型集合1本煙突・前後背負い式14cm連装砲',
    cl_aa: '識別点: 前後背負い式の連装両用砲塔・直立煙突',
    dd: '識別点: 低乾舷船体・煙突1〜2本・中央の魚雷発射管と次発装填装置',
    dd_us: '識別点: 平甲板/船首楼船体・直立2本煙突・単装両用砲塔',
    dd_us_1f: '識別点: 船首楼船体・太い直立1本煙突・中央重雷装発射管',
    pb: '識別点: 旧式駆逐艦改造の2本煙突・艦尾に大発動艇搭載用の傾斜スロープ',
    aux: '識別点: 船首楼・中央機関室・船尾楼の三島型船体と前後の荷役デリックポスト',
    ss: '識別点: 細長い葉巻型耐圧船体・中央司令塔と潜望鏡・前後潜舵・甲板砲',
    ss_midget: '識別点: 極小の紡錘形耐圧殻・小型司令塔・艦首魚雷発射管/吸着爆雷',
    tanker: '識別点: 低い乾舷と長い船体・船体中央の艦橋・船尾寄りの機関室煙突・甲板上の配管と歩廊',
    transport: '識別点: 三島型船体・前後の荷役デリックと船倉ハッチ・中央の艦橋と煙突',
    lsv: '識別点: 後部飛行甲板／艦尾スロープ・中央煙突・艦首側の艦橋と高角砲',
    gunboat: '識別点: 小型船体・単装砲前後各1基・細い煙突1本と小型艦橋',
    de: '識別点: 駆逐艦より小型・単装両用砲・煙突1本・艦尾の爆雷投射機',
    cve: '識別点: 商船型船体に短い飛行甲板・右舷の小型アイランドと煙突'
  };

  // 艦影は艦級ごとの側面図（ui/ship-parametric-art.js）。
  // 2026-12-16決定: 生成ドット絵は細部（砲塔の数・高さ・向き、煙突の太さ、
  // 艦橋形状）の正確さに限界があったため全面切り替え。識別図譜は通常絵のみ、
  // 艦艇詳細は火災発生中に炎・煙オーバーレイへ差し替わる。
  // エンジン未読み込み時は従来シルエット（buildLegacySilhouette）へ倒す。
  // 詳細は docs/ship-pixel-art.md。
  const SHIP_PARAMETRIC_ART = global.SolomonShipParametricArt || null;
  // 艦級固有の識別点（layout共通文より優先）。鳳翔は煙突3本で、cvl共通文の2本とは異なる。
  const CLASS_SILHOUETTE_HINTS = {
    hosho_cv: '識別点: 飛行甲板上に島型艦橋なし（平甲板型）・甲板前端下の艦橋・右舷3本の倒伏煙突・主檣1本',
    hosho_1944_cv: '識別点: 船体より前後へ張り出す180.8m飛行甲板・島型艦橋なし・甲板前端下の艦橋・右舷3本の倒伏煙突・25mm機銃群と電探',
    nagato_bb: '識別点: 高い檣楼型艦橋・直立2本煙突・41cm連装主砲塔（前2・後2）',
    yamato_bb: '識別点: 檣楼型艦橋・太い煙突1本・46cm三連装主砲塔（前2・後1）・両舷に副砲塔',
    yamato_1944_bb: '識別点: 檣楼型艦橋・太い煙突1本・46cm三連装主砲塔（前2・後1）・両舷副砲撤去跡に高角砲と機銃群',
    yamato_1945_bb: '識別点: 檣楼型艦橋・太い煙突1本・46cm三連装主砲塔（前2・後1）・甲板を埋める25mm機銃群',
    super_yamato_bb: '識別点: 檣楼型艦橋・煙突1本・51cm連装主砲塔（前2・後1）',
    kongo_bb: '識別点: 檣楼型艦橋・直立2本煙突・36cm連装主砲塔（前2・後2）',
    kongo_1935_bb: '識別点: 檣楼型艦橋・直立3本煙突・36cm連装主砲塔（前2・後2）',
    fuso_bb: '識別点: 非常に高い檣楼型艦橋・煙突1本・36cm連装6基（中央砲塔あり）',
    fuso_1944_bb: '識別点: 非常に高い檣楼型艦橋・煙突1本・36cm連装6基（中央砲塔あり）・25mm機銃群と電探',
    ise_bb: '識別点: 檣楼型艦橋・煙突1本・36cm連装6基（中央砲塔あり）',
    ise_hybrid_bb: '識別点: 檣楼型艦橋・36cm連装4基（前2・中央2、後部2基撤去）・後部飛行甲板と射出機',
    mogami_aviation_ca: '識別点: 前部20.3cm連装3基のみ・集合1本煙突・後部水上機甲板',
    maya_aa_ca: '識別点: 20.3cm連装4砲塔（3番撤去、前2・後2）・大型城郭型艦橋・高角砲増備',
    kirov_ca: '識別点: 18cm三連装3基（前2・後1）・煙突2本',
    ninghai_cl: '識別点: 14cm連装砲前後2基ずつ・煙突1本・射出機',
    uk_roberts_monitor: '識別点: 艦首側38cm連装1基のみ・浅喫水のモニター船体',
    kaga_cv: '識別点: 右舷小型艦橋・甲板上に煙突なし（右舷下方湾曲煙突）・前部白線標識',
    akagi_cv: '識別点: 左舷小型艦橋・甲板上に煙突なし（右舷下方湾曲煙突）',
    akagi_3deck_cv: '識別点: 三段飛行甲板・島型艦橋なし・右舷に大小2本の煙突（前部は下方湾曲）',
    kaga_3deck_cv: '識別点: 三段飛行甲板・島型艦橋なし・両舷の長い排煙路（艦尾排煙）',
    shokaku_cv: '識別点: 右舷小型艦橋・甲板上に煙突なし（右舷下方湾曲煙突）',
    soryu_cv: '識別点: 右舷小型艦橋・甲板上に煙突なし（右舷下方湾曲煙突）',
    taiho_cv: '識別点: 装甲飛行甲板・右舷艦橋と一体型煙突',
    shinano_cv: '識別点: 装甲飛行甲板・右舷艦橋と一体型煙突・大和型船体',
    ryujo_cv: '識別点: 平甲板型・甲板前端下の艦橋・右舷2本の下方湾曲煙突',
    chitose_cvl: '識別点: 平甲板型・島型艦橋なし・右舷下方湾曲煙突',
    ryuho_cvl: '識別点: 平甲板型・島型艦橋なし・右舷下方湾曲煙突',
    takao_ca: '識別点: 前部3基・後部2基の20.3cm連装5砲塔・大型城郭型艦橋・煙突2本（前部が太い）',
    mogami_ca: '識別点: 前部3基・後部2基の計5砲塔・集合1本煙突・城郭型艦橋',
    tone_ca: '識別点: 20.3cm連装4基を艦首側に集中・後部は水上機作業甲板',
    lexington_cv: '識別点: 大型アイランド・一体型煙突・20cm砲塔',
    uk_nelson_bb: '識別点: 40.6cm三連装3基を前方集中・箱型艦橋・煙突2本',
    richelieu_bb: '識別点: 38cm四連装2基を前方集中・煙突1本',
    uk_king_george_v_bb: '識別点: 35.6cm四連装・連装砲塔（前2・後1）・煙突2本',
    uk_queen_elizabeth_bb: '識別点: 箱型艦橋・改装後煙突1本・38.1cm連装（前2・後2）・11.4cm両用砲',
    uk_warspite_bb: '識別点: 箱型艦橋・煙突1本・38.1cm連装（前2・後2）・舷側15.2cm副砲',
    uk_renown_bc: '識別点: 箱型艦橋・煙突2本・38.1cm連装（前2・後1）・11.4cm両用砲',
    uk_repulse_bc: '識別点: 旧式艦橋・煙突2本・38.1cm連装（前2・後1）・10.2cm高角砲',
    clemson_dd: '識別点: 煙突4本の平甲板型駆逐艦・単装砲',
    atlanta_cl: '識別点: 12.7cm連装両用砲塔を前後背負い式に多数配置・煙突2本',
    uk_dido_cl: '識別点: 13.3cm連装両用砲塔・煙突1本',
    jp_requisitioned_tp: '識別点: 中型三島型貨物船・前後の荷役デリック・中央の艦橋と煙突1本',
    us_requisitioned_tp: '識別点: 大型三島型貨物船・長い船倉ハッチ・中央の艦橋と煙突1本',
    uk_requisitioned_tp: '識別点: 大型定期貨物船・前後の荷役デリック・中央の艦橋と煙突1本',
    nl_requisitioned_tp: '識別点: 中小型貨客船・旅客甲板の上部構造・中央の艦橋と煙突1本',
    au_requisitioned_tp: '識別点: 中小型沿岸貨物船・前後の船倉ハッチ・煙突1本',
    it_requisitioned_tp: '識別点: 中型貨客船・やや大きな上部構造・中央の艦橋と煙突1本',
    de_requisitioned_tp: '識別点: 中大型定期貨物船・整った三島型船体・煙突1本',
    cn_requisitioned_tp: '識別点: 小型沿岸貨物船・低い乾舷・煙突1本',
    ccp_requisitioned_tp: '識別点: 極小型河川・沿岸船・低い上部構造・小さな煙突1本',
    man_requisitioned_tp: '識別点: 中小型貨客船・前後の荷役デリック・煙突1本',
    th_requisitioned_tp: '識別点: 小型沿岸船・低い乾舷と小さな艦橋・煙突1本',
    fr_requisitioned_tp: '識別点: 中型遠洋貨客船・大きな上部構造・煙突1本',
    su_requisitioned_tp: '識別点: 中小型貨物船・やや旧式の三島型船体・煙突1本',
    uk_empire_tp: '識別点: 標準型トランプ船・三島型船体・中央の艦橋と煙突1本・前後の荷役デリック',
    uk_hmt_liner_tp: '識別点: 大型客船の長い旅客甲板・煙突2本・高い乾舷',
    uk_india_coastal_tp: '識別点: 小型沿岸貨客船・低い乾舷・中央の艦橋と煙突1本・前後の船倉ハッチ',
    uk_glen_lsi: '識別点: 高速貨物船型船体・艦側ダビットに吊る上陸用舟艇・中央煙突',
    uk_lst2: '識別点: 低い船体・艦首の大きな扉・艦尾寄りの艦橋と煙突',
    uk_lci_l: '識別点: 小型で低い船体・艦首両舷の歩兵用スロープ・主砲なし',
    uk_dale_tanker: '識別点: 長いタンカー船体・中央の艦橋・船尾寄りの機関室煙突・甲板上の配管'
  };

  // 艦級ごとの艦影プロファイル（識別図譜・艦艇詳細で共通）。
  // sx: 船体長の相対スケール / layout: 形状の差し替え /
  // add: 追加・消去する艤装 [種別, ...座標]。cover は背景色で既存艤装を消す。
  // 未登録艦級は layout の標準形状（フォールバック）で描く。
  const CLASS_SILHOUETTE_PROFILES = {
    // 戦艦（日本）: 大和型=前2後1・煙突1本、扶桑/伊勢=連装6基、金剛=4基
    yamato_bb: { add: [['cover', 72, 16, 30, 12], ['cover', 118, 11, 28, 17], ['funnel', 148, 10, 28, 32], ['rect', 194, 1, 24, 8], ['single', 84, 22, 14, 4, -1, 10]] },
    super_yamato_bb: { add: [['cover', 72, 16, 30, 12], ['cover', 118, 11, 28, 17], ['funnel', 146, 9, 28, 36], ['rect', 192, 0, 28, 9], ['single', 84, 22, 14, 4, -1, 10]] },
    nagato_bb: { sx: 0.95 },
    fuso_bb: { sx: 0.94, add: [['turret', 100, 21, 18, 5, -1, 13], ['turret', 220, 21, 18, 5, 1, 13]] },
    fuso_1944_bb: { sx: 0.94, add: [['turret', 100, 21, 18, 5, -1, 13], ['turret', 220, 21, 18, 5, 1, 13]] },
    fuso_1935_bb: { sx: 0.94, add: [['turret', 100, 21, 18, 5, -1, 13], ['turret', 220, 21, 18, 5, 1, 13], ['mast', 206, 2, 10, 4]] },
    ise_bb: { sx: 0.945, add: [['turret', 100, 21, 18, 5, -1, 13], ['turret', 220, 21, 18, 5, 1, 13]] },
    ise_1935_bb: { sx: 0.935, add: [['turret', 100, 21, 18, 5, -1, 13], ['turret', 220, 21, 18, 5, 1, 13]] },
    kongo_bb: { sx: 0.97, add: [['cover', 196, 2, 18, 7], ['rect', 198, 5, 14, 5]] },
    kongo_1935_bb: { sx: 0.96, add: [['funnel', 98, 15, 28, 17], ['cover', 196, 2, 18, 7], ['rect', 198, 5, 14, 5]] },
    // 戦艦（米国）: 標準型=前2後2・煙突1本、新世代=前2後1
    pennsylvania_bb: { sx: 0.9, add: [['cover', 156, 9, 26, 19], ['turret', 80, 19, 24, 6, -1, 18]] },
    newmexico_bb: { sx: 0.9, add: [['cover', 156, 9, 26, 19], ['turret', 80, 19, 24, 6, -1, 18], ['mast', 206, 1, 8, 4]] },
    colorado_bb: { sx: 0.905, add: [['cover', 156, 9, 26, 19], ['turret', 80, 19, 24, 6, -1, 18]] },
    nc_bb: { sx: 0.96 },
    southdakota_bb: { sx: 0.92, add: [['cover', 124, 10, 28, 18]] },
    iowa_bb: { add: [['line', 300, 25, 348, 34]] },
    montana_bb: { add: [['turret', 80, 19, 24, 6, -1, 18]] },
    // 空母
    akagi_cv: { sx: 0.98 }, kaga_cv: { sx: 0.97, add: [['line', 248, 16, 262, 24]] },
    akagi_3deck_cv: { sx: 0.98, add: [['deck', 52, 12, 190, 3], ['deck', 70, 16, 210, 3]] },
    kaga_3deck_cv: { sx: 0.97, add: [['deck', 52, 12, 190, 3], ['deck', 70, 16, 210, 3]] },
    shokaku_cv: { sx: 0.97 },
    taiho_cv: { sx: 0.97, add: [['deck', 20, 17.5, 322, 2.6], ['rect', 224, 8, 22, 12]] },
    shinano_cv: { add: [['deck', 20, 17.5, 322, 2.6], ['rect', 222, 7, 26, 13]] },
    soryu_cv: { sx: 0.9 }, unryu_cv: { sx: 0.93 },
    zuiho_cvl: { sx: 0.88, add: [['rect', 228, 13, 14, 7]] },
    taiyo_cve: { layout: 'cve', sx: 0.92 },
    hosho_cv: { sx: 0.78 }, hosho_1944_cv: { sx: 0.84 }, ryujo_cv: { sx: 0.85 },
    ryujo_1935_cv: { sx: 0.83, add: [['rect', 292, 15, 18, 5]] },
    lexington_cv: { add: [['rect', 206, 5, 30, 15]] },
    yorktown_cv: { sx: 0.95 }, wasp_cv: { sx: 0.88 }, essex_cv: { sx: 0.97 },
    midway_cv: { add: [['deck', 18, 17.5, 326, 2.6]] },
    ranger_cv: { sx: 0.92, add: [['cover', 204, 4, 36, 8], ['rect', 214, 10, 16, 10]] },
    independence_cvl: { sx: 0.885 }, casablanca_cve: { layout: 'cve', sx: 0.85 }, bogue_cve: { layout: 'cve', sx: 0.8 },
    // 重巡・軽巡
    takao_ca: { sx: 0.97 }, takao_early_ca: { sx: 0.96, add: [['mast', 198, 2, 9, 4]] },
    myoko_ca: { sx: 0.96 }, myoko_1935_ca: { sx: 0.95, add: [['mast', 198, 2, 9, 4]] },
    mogami_ca: { sx: 0.97, add: [['turret', 224, 21, 17, 4.8, -1, 12]] },
    mogami_cl: { sx: 0.965, add: [['turret', 226, 21.5, 14, 4.2, -1, 11]] },
    tone_ca: { sx: 0.97, add: [['turret', 226, 21, 16, 4.5, 1, 12]] },
    aoba_ca: { sx: 0.9 }, furutaka_ca: { sx: 0.88 }, kirov_ca: { sx: 0.92 },
    neworleans_ca: { sx: 0.945 }, portland_ca: { sx: 0.94 }, northampton_ca: { sx: 0.935 },
    wichita_ca: { sx: 0.93, add: [['cover', 152, 11, 24, 18]] },
    baltimore_ca: { sx: 0.97 }, desmoines_ca: { sx: 0.98 }, pensacola_ca: { sx: 0.93 },
    kuma_cl: { sx: 0.88 }, nagara_cl: { sx: 0.87 }, sendai_cl: { sx: 0.88 }, yubari_cl: { sx: 0.8 },
    agano_cl: { sx: 0.92, add: [['cover', 114, 15, 20, 15], ['turret', 252, 22, 14, 4.5, 1, 12]] },
    oyodo_cl: { sx: 0.93, add: [['cover', 48, 22, 24, 8], ['rect', 44, 23, 52, 5], ['turret', 252, 22, 14, 4.5, 1, 12]] },
    tenryu_cl: { sx: 0.84, add: [['single', 238, 22.5, 13, 4, 1, 11]] },
    omaha_cl: { sx: 0.9, add: [['funnel', 96, 18, 30, 12]] },
    brooklyn_cl: { sx: 0.95, add: [['cover', 136, 14, 22, 16], ['turret', 76, 22, 15, 4.5, -1, 12], ['turret', 252, 22, 15, 4.5, 1, 12]] },
    cleveland_cl: { sx: 0.96, add: [['cover', 136, 14, 22, 16], ['turret', 252, 22, 15, 4.5, 1, 12]] },
    atlanta_cl: { sx: 0.9 }, svetlana_cl: { sx: 0.85 }, ninghai_cl: { sx: 0.8 },
    yatsen_cl: { sx: 0.72 }, yingswei_cl: { sx: 0.7 }, haiyung_cl: { sx: 0.685 }, haichi_cl: { sx: 0.68 },
    chitose_cs: { sx: 0.95 },
    av_kamikawa: { sx: 0.92, add: [['cover', 222, 15, 96, 14], ['deck', 36, 23, 110, 3]] },
    // 駆逐艦・護衛艦・哨戒艇
    akizuki_dd: { sx: 0.95, add: [['turret', 84, 22, 15, 4.5, -1, 11], ['turret', 240, 19.5, 15, 4.5, 1, 11]] },
    shimakaze_dd: { sx: 0.97, add: [['torp', 96, 30, 15]] },
    yugumo_dd: { sx: 0.935 }, kagero_dd: { sx: 0.93 }, asashio_dd: { sx: 0.92 },
    shiratsuyu_dd: { sx: 0.9 }, hatsuharu_dd: { sx: 0.88 }, fubuki_dd: { sx: 0.91 },
    mutsuki_dd: { sx: 0.85 }, kamikaze_dd: { sx: 0.82 },
    matsu_dd: { sx: 0.8, add: [['cover', 120, 24, 24, 7]] },
    fletcher_dd: { sx: 0.93 }, benson_dd: { sx: 0.905 }, gleaves_dd: { sx: 0.9 },
    porter_dd: { sx: 0.92 }, mahan_dd: { sx: 0.885 }, sims_dd: { sx: 0.88 },
    clemson_dd: { sx: 0.84, add: [['sfunnel', 104, 17, 30, 11], ['sfunnel', 122, 17, 30, 11]] },
    novik_dd: { sx: 0.8 }, leningrad_dd: { sx: 0.925 },
    allen_sumner_dd: { sx: 0.95 }, gearing_dd: { sx: 0.96 },
    farragut_dd: { sx: 0.87 }, gridley_dd: { sx: 0.885 }, benham_dd: { sx: 0.88 }, bagley_dd: { sx: 0.89 },
    kaibokan_de: { layout: 'de', sx: 0.78 }, buckley_de: { layout: 'de', sx: 0.855 }, cannon_de: { layout: 'de', sx: 0.85 },
    pb_patrol: { sx: 0.85 }, apd_us: { sx: 0.88, add: [['line', 60, 31, 44, 26], ['line', 84, 31, 68, 26]] },
    // 潜水艦
    kaidai_ss: { sx: 0.95 }, i_boat_ss: { sx: 0.97 }, i_boat_c_ss: { sx: 0.98, add: [['rect', 214, 22, 34, 6]] },
    ro_boat_ss: { sx: 0.85 }, ro35_ss: { sx: 0.8 },
    i400_ss: { add: [['rect', 196, 19, 84, 9], ['rect', 158, 12, 48, 6]] },
    i201_ss: { sx: 0.82, add: [['cover', 118, 22, 30, 8]] },
    gato_ss: { sx: 0.93 }, balao_ss: { sx: 0.94 }, sargo_ss: { sx: 0.9 }, tench_ss: { sx: 0.955 },
    s_boat_ss: { sx: 0.795 }, shchuka_ss: { sx: 0.845 }, leninets_ss: { sx: 0.88, add: [['rect', 84, 25, 44, 4]] },
    nautilus_ssn: { add: [['cover', 118, 22, 30, 8], ['rect', 164, 12, 34, 7]] },
    kohyoteki_ss: { sx: 0.95 }, koryu_ss: { sx: 0.9 }, maiale_ss: { sx: 0.7 },
    maruyu_ss: { sx: 0.85, add: [['rect', 96, 23, 52, 5]] },
    // 補助艦艇・輸送船・タンカー
    ao_high_speed: { layout: 'tanker', sx: 0.97 }, ao_tl1: { layout: 'tanker', sx: 0.92 },
    ao_tl2: { layout: 'tanker', sx: 0.88 }, t2_tanker_ao: { layout: 'tanker' },
    jp_requisitioned_tp: { layout: 'transport', sx: 0.9 }, us_requisitioned_tp: { layout: 'transport', sx: 0.96 },
    uk_requisitioned_tp: { layout: 'transport', sx: 0.95 }, nl_requisitioned_tp: { layout: 'transport', sx: 0.88 },
    au_requisitioned_tp: { layout: 'transport', sx: 0.84 }, it_requisitioned_tp: { layout: 'transport', sx: 0.92 },
    de_requisitioned_tp: { layout: 'transport', sx: 0.94 }, cn_requisitioned_tp: { layout: 'transport', sx: 0.76 },
    ccp_requisitioned_tp: { layout: 'transport', sx: 0.66 }, man_requisitioned_tp: { layout: 'transport', sx: 0.86 },
    th_requisitioned_tp: { layout: 'transport', sx: 0.72 }, fr_requisitioned_tp: { layout: 'transport', sx: 0.92 },
    su_requisitioned_tp: { layout: 'transport', sx: 0.85 },
    uk_empire_tp: { layout: 'transport', sx: 0.94 }, uk_hmt_liner_tp: { layout: 'transport', sx: 1.0 },
    uk_india_coastal_tp: { layout: 'transport', sx: 0.78 },
    tp_transport: { layout: 'transport' }, tp_high_speed_cargo: { layout: 'transport', sx: 0.95 },
    tp_1a_standard: { layout: 'transport', sx: 0.9 }, tp_2a_standard: { layout: 'transport', sx: 0.85 },
    tp_aa_escort_ship: { layout: 'transport', sx: 0.92, add: [['single', 56, 21, 13, 4, -1, 11], ['single', 292, 21, 13, 4, 1, 11]] },
    liberty_tp: { layout: 'transport', sx: 0.93 },
    lst_2: { layout: 'transport', sx: 0.82, add: [['line', 322, 27, 344, 37]] },
    mamiya_af: { sx: 0.9 }, irako_af: { sx: 0.85 },
    akashi_ar: { sx: 0.95, add: [['line', 120, 26, 96, 10], ['line', 96, 10, 96, 20]] },
    asahi_ar: { sx: 0.88 },
    aux_cruiser: { sx: 0.95, add: [['single', 52, 20, 14, 4.5, -1, 12], ['single', 296, 20, 14, 4.5, 1, 12]] },
    lsv_shinshumaru: { layout: 'lsv', sx: 0.92 }, lsv_akitsumaru: { layout: 'lsv', sx: 0.95 },
    lsv_nigitsumaru: { layout: 'lsv', sx: 0.9 }, lsv_kumanomaru: { layout: 'lsv', sx: 0.94 },
    aux_gunboat: { layout: 'gunboat', sx: 0.9 }, aux_subchaser: { layout: 'gunboat', sx: 0.72 }, su_patrol_ship: { layout: 'gunboat', sx: 0.88 }, chuyou_pb: { layout: 'gunboat', sx: 0.8 },
    jiangyuan_pb: { layout: 'gunboat', sx: 0.75 }, yongjian_pb: { layout: 'gunboat', sx: 0.78 },
    zhongshan_pb: { layout: 'gunboat', sx: 0.72 }, hupeng_tb: { layout: 'gunboat', sx: 0.7 }
,
    hiyo_cv: {"sx":0.72,"add":[["line",40,34,52,34]]},
    chitose_cvl: {"sx":0.808,"add":[["line",41,34,53,34]]},
    ryuho_cvl: {"sx":0.896,"add":[["line",42,34,54,34]]},
    kaiyo_cve: {"layout":"cve","sx":0.984,"add":[["line",43,34,55,34]]},
    shinyo_cve: {"layout":"cve","sx":0.753,"add":[["line",44,34,56,34]]},
    unyo_cve: {"layout":"cve","sx":0.841,"add":[["line",45,34,57,34]]},
    chuyo_cve: {"layout":"cve","sx":0.929,"add":[["line",46,34,58,34]]},
    mizuho_cs: {"sx":1.017,"add":[["line",47,34,59,34]]},
    nisshin_cs: {"sx":0.786,"add":[["line",48,34,60,34]]},
    akitsushima_av: {"sx":0.874,"add":[["line",49,34,61,34]]},
    katori_cl: {"sx":0.962,"add":[["line",50,34,62,34]]},
    ise_hybrid_bb: {"sx":0.731,"add":[["line",51,34,63,34]]},
    mogami_aviation_ca: {"sx":0.819,"add":[["line",52,34,64,34]]},
    minekaze_dd: {"sx":0.907,"add":[["line",53,34,65,34]]},
    wakatake_dd: {"sx":0.995,"add":[["line",54,34,66,34]]},
    fuyutsuki_dd: {"sx":0.764,"add":[["line",55,34,67,34]]},
    tachibana_dd: {"sx":0.852,"add":[["line",56,34,68,34]]},
    shimushu_de: {"layout":"de","sx":0.94,"add":[["line",57,34,69,34]]},
    etorofu_de: {"layout":"de","sx":1.028,"add":[["line",58,34,70,34]]},
    mikura_de: {"layout":"de","sx":0.797,"add":[["line",59,34,71,34]]},
    hiburi_de: {"layout":"de","sx":0.885,"add":[["line",60,34,72,34]]},
    ukuru_de: {"layout":"de","sx":0.973,"add":[["line",61,34,73,34]]},
    i121_ss: {"sx":0.742,"add":[["line",62,34,74,34]]},
    ro100_ss: {"sx":0.83,"add":[["line",63,34,75,34]]},
    i351_ss: {"sx":0.918,"add":[["line",64,34,76,34]]},
    i361_ss: {"sx":1.006,"add":[["line",65,34,77,34]]},
    kaiten_ss: {"sx":0.775,"add":[["line",66,34,78,34]]},
    kairyu_ss: {"sx":0.863,"add":[["line",67,34,79,34]]},
    hayasui_ao: {"layout":"tanker","sx":0.951,"add":[["line",68,34,80,34]]},
    kamoi_ao: {"layout":"tanker","sx":0.72,"add":[["line",69,34,81,34]]},
    shiretoko_ao: {"layout":"tanker","sx":0.808,"add":[["line",70,34,82,34]]},
    notoro_ao: {"layout":"tanker","sx":0.896,"add":[["line",71,34,83,34]]},
    jingei_as: {"sx":0.984,"add":[["line",72,34,84,34]]},
    taigei_as: {"sx":0.753,"add":[["line",73,34,85,34]]},
    kashino_af: {"sx":0.929,"add":[["line",75,34,87,34]]},
    nevada_bb: {"sx":1.017,"add":[["line",76,34,88,34]]},
    newyork_bb: {"sx":0.786,"add":[["line",77,34,89,34]]},
    arkansas_bb: {"sx":0.874,"add":[["line",78,34,90,34]]},
    alaska_ca: {"sx":0.962,"add":[["line",79,34,91,34]]},
    oregon_city_ca: {"sx":0.731,"add":[["line",80,34,92,34]]},
    st_louis_cl: {"sx":0.819,"add":[["line",81,34,93,34]]},
    fargo_cl: {"sx":0.907,"add":[["line",82,34,94,34]]},
    worcester_cl: {"sx":0.995,"add":[["line",83,34,95,34]]},
    juneau_cl: {"sx":0.764,"add":[["line",84,34,96,34]]},
    oakland_cl: {"sx":0.852,"add":[["line",85,34,97,34]]},
    edsall_de: {"layout":"de","sx":0.94,"add":[["line",86,34,98,34]]},
    rudderow_de: {"layout":"de","sx":1.028,"add":[["line",87,34,99,34]]},
    john_butler_de: {"layout":"de","sx":0.797,"add":[["line",88,34,100,34]]},
    tambor_ss: {"sx":0.885,"add":[["line",89,34,101,34]]},
    gar_ss: {"sx":0.973,"add":[["line",90,34,102,34]]},
    mackerel_ss: {"sx":0.742,"add":[["line",91,34,103,34]]},
    narwhal_ss: {"sx":0.83,"add":[["line",92,34,104,34]]},
    dolphin_ss: {"sx":0.918,"add":[["line",93,34,105,34]]},
    langley_cvl: {"sx":1.006,"add":[["line",94,34,106,34]]},
    saipan_cvl: {"sx":0.775,"add":[["line",95,34,107,34]]},
    commencement_bay_cve: {"layout":"cve","sx":0.863,"add":[["line",96,34,108,34]]},
    sangamon_cve: {"layout":"cve","sx":0.951,"add":[["line",97,34,109,34]]},
    charger_cve: {"layout":"cve","sx":0.72,"add":[["line",98,34,110,34]]},
    cimarron_ao: {"layout":"tanker","sx":0.808,"add":[["line",99,34,111,34]]},
    dixie_ad: {"sx":0.896,"add":[["line",100,34,112,34]]},
    fulton_as: {"sx":0.984,"add":[["line",101,34,113,34]]},
    vestal_ar: {"sx":0.753,"add":[["line",102,34,114,34]]},
    lci_tp: {"layout":"transport","sx":0.841,"add":[["line",103,34,115,34]]},
    lsm_tp: {"layout":"transport","sx":0.929,"add":[["line",104,34,116,34]]},
    lsd_tp: {"layout":"transport","sx":1.017,"add":[["line",105,34,117,34]]},
    apa_tp: {"layout":"transport","sx":0.786,"add":[["line",106,34,118,34]]},
    aka_tp: {"layout":"transport","sx":0.874,"add":[["line",107,34,119,34]]},
    pt_boat: {"layout":"gunboat","sx":0.962,"add":[["line",108,34,120,34]]},
    subchaser_pc: {"layout":"gunboat","sx":0.731,"add":[["line",109,34,121,34]]},
    admirable_minesweeper: {"layout":"gunboat","sx":0.819,"add":[["line",110,34,122,34]]},
    akatsuki_dd: {"sx":0.72,"add":[["line",20,34,32,34]]},
    momi_dd: {"sx":0.78,"add":[["line",33,34,45,34]]},
    chidori_tb: {"layout":"gunboat","sx":0.84,"add":[["line",46,34,58,34]]},
    otori_tb: {"layout":"gunboat","sx":0.9,"add":[["line",59,34,71,34]]},
    maya_aa_ca: {"sx":0.96,"add":[["line",72,34,84,34]]},
    kitakami_torpedo_cl: {"sx":1.02,"add":[["line",85,34,97,34]]},
    isuzu_aa_cl: {"sx":0.77,"add":[["line",98,34,110,34]]},
    transport_no1: {"layout":"transport","sx":0.83,"add":[["line",111,34,123,34]]},
    transport_no2: {"layout":"transport","sx":0.89,"add":[["line",124,34,136,34]]},
    subchaser_no13: {"layout":"gunboat","sx":0.95,"add":[["line",137,34,149,34]]},
    minesweeper_w19: {"layout":"gunboat","sx":1.01,"add":[["line",150,34,162,34]]},
    minelayer_okijima: {"sx":0.76,"add":[["line",163,34,175,34]]},
    minelayer_tsugaru: {"sx":0.82,"add":[["line",26,34,38,34]]},
    junseisen1_ss: {"sx":0.88,"add":[["line",39,34,51,34]]},
    junseisen2_ss: {"sx":0.94,"add":[["line",52,34,64,34]]},
    kaidai6_ss: {"sx":1.0,"add":[["line",173,34,185,34]]},
    kaidai7_ss: {"sx":0.75,"add":[["line",78,34,90,34]]},
    kaichu3_ss: {"sx":0.81,"add":[["line",91,34,103,34]]},
    l_type_ss: {"sx":0.87,"add":[["line",104,34,116,34]]},
    shimane_maru_cve: {"layout":"cve","sx":0.93,"add":[["line",117,34,129,34]]},
    yamashio_maru_cve: {"layout":"cve","sx":0.99,"add":[["line",130,34,142,34]]},
    armored_cruiser: {"sx":0.74,"add":[["line",143,34,155,34]]},
    seta_gunboat: {"layout":"gunboat","sx":0.8,"add":[["line",156,34,168,34]]},
    type1_torpedo_boat: {"layout":"gunboat","sx":0.86,"add":[["line",169,34,181,34]]},
    shinyo_boat: {"layout":"gunboat","sx":0.92,"add":[["line",32,34,44,34]]},
    wyoming_bb: {"sx":0.98,"add":[["line",45,34,57,34]]},
    tennessee_bb: {"sx":0.73,"add":[["line",58,34,70,34]]},
    summers_dd: {"sx":0.79,"add":[["line",71,34,83,34]]},
    wickes_dd: {"sx":0.85,"add":[["line",84,34,96,34]]},
    evarts_de: {"sx":0.91,"add":[["line",97,34,109,34]]},
    tacoma_pf: {"sx":0.97,"add":[["line",110,34,122,34]]},
    pce_subchaser: {"layout":"gunboat","sx":0.72,"add":[["line",123,34,135,34]]},
    sc_subchaser: {"layout":"gunboat","sx":0.78,"add":[["line",136,34,148,34]]},
    curtis_av: {"sx":0.84,"add":[["line",149,34,161,34]]},
    barnegat_avp: {"sx":0.9,"add":[["line",162,34,174,34]]},
    victory_tp: {"layout":"transport","sx":0.96,"add":[["line",25,34,37,34]]},
    sacramento_gunboat: {"layout":"gunboat","sx":1.02,"add":[["line",38,34,50,34]]},
    bird_minesweeper: {"layout":"gunboat","sx":0.77,"add":[["line",51,34,63,34]]},
    porpoise_ss: {"sx":0.83,"add":[["line",64,34,76,34]]},
    salmon_ss: {"sx":0.89,"add":[["line",77,34,89,34]]},
    barracuda_ss: {"sx":0.95,"add":[["line",90,34,102,34]]},
    vulcan_ar: {"sx":1.01,"add":[["line",103,34,115,34]]},
    mount_mckinley_agc: {"sx":0.76,"add":[["line",116,34,128,34]]},
    lct_tp: {"layout":"transport","sx":0.82,"add":[["line",129,34,141,34]]},
    casa_grande_lsd: {"sx":0.88,"add":[["line",142,34,154,34]]},
    long_island_cve: {"layout":"cve","sx":0.94,"add":[["line",155,34,167,34]]},
    neches_ao: {"sx":1.0,"add":[["line",168,34,180,34]]},
    holland_as: {"sx":0.75,"add":[["line",31,34,43,34]]},
    dobbin_ad: {"sx":0.81,"add":[["line",44,34,56,34]]},
    wright_av: {"sx":0.87,"add":[["line",57,34,69,34]]},
    // 英蘭仏派遣艦艇（2026-12-16追加）
    uk_queen_elizabeth_bb: {"sx": 0.72, "add": [["cover", 128, 10, 34, 18], ["sfunnel", 138, 12, 28, 20], ["line", 18, 34, 30, 34]]},
    uk_warspite_bb: {"sx": 0.72, "add": [["cover", 128, 10, 34, 18], ["sfunnel", 138, 12, 28, 20], ["line", 18, 34, 30, 34]]},
    uk_revenge_bb: {"sx": 0.7237, "add": [["cover", 128, 10, 34, 18], ["sfunnel", 140, 13, 28, 18], ["line", 19, 34, 31, 34]]},
    uk_renown_bc: {"sx": 0.7274, "add": [["turret", 96, 21, 20, 5, -1, 16], ["line", 20, 34, 32, 34]]},
    uk_repulse_bc: {"sx": 0.7274, "add": [["turret", 96, 21, 20, 5, -1, 16], ["line", 20, 34, 32, 34]]},
    uk_king_george_v_bb: {"sx": 0.7311, "add": [["rect", 188, 6, 30, 6], ["line", 21, 34, 33, 34]]},
    uk_nelson_bb: {"sx": 0.7348, "add": [["cover", 52, 18, 26, 10], ["turret", 84, 19, 24, 6, -1, 18], ["cover", 156, 10, 30, 18], ["sfunnel", 166, 12, 28, 20], ["line", 22, 34, 34, 34]]},
    uk_hermes_cv: {"layout": "cvl", "sx": 0.7385, "add": [["rect", 210, 12, 26, 8], ["line", 23, 34, 35, 34]]},
    uk_eagle_cv: {"sx": 0.7361, "add": [["deck", 20, 17.5, 300, 2.6], ["rect", 232, 9, 20, 11], ["line", 17, 34, 29, 34]]},
    uk_shoreham_sloop: {"layout": "aux", "sx": 0.7199, "add": [["single", 96, 24, 12, 4, -1, 10], ["line", 15, 34, 27, 34]]},
    o21_class: {"layout": "ss", "sx": 0.7162, "add": [["line", 13, 34, 25, 34]]},
    zwaardvisch_class: {"layout": "ss", "sx": 0.7125, "add": [["rect", 150, 14, 16, 8], ["line", 11, 34, 23, 34]]},
    uk_illustrious_cv: {"sx": 0.7422, "add": [["deck", 20, 17.5, 322, 2.6], ["rect", 224, 8, 24, 12], ["line", 24, 34, 36, 34]]},
    uk_indomitable_cv: {"sx": 0.7459, "add": [["deck", 20, 17.5, 322, 2.6], ["rect", 222, 7, 28, 13], ["line", 25, 34, 37, 34]]},
    uk_implacable_cv: {"sx": 0.7496, "add": [["deck", 20, 17.5, 322, 2.6], ["rect", 226, 6, 26, 14], ["line", 26, 34, 38, 34]]},
    uk_colossus_cv: {"layout": "cvl", "sx": 0.7533, "add": [["rect", 228, 11, 22, 9], ["line", 27, 34, 39, 34]]},
    uk_unicorn_cv: {"layout": "cvl", "sx": 0.757, "add": [["rect", 224, 10, 28, 10], ["line", 28, 34, 40, 34]]},
    uk_attacker_cve: {"layout": "cve", "sx": 0.7607, "add": [["line", 29, 34, 41, 34]]},
    uk_ruler_cve: {"layout": "cve", "sx": 0.7644, "add": [["rect", 236, 10, 18, 10], ["line", 30, 34, 42, 34]]},
    uk_roberts_monitor: {"sx": 0.7681, "add": [["cover", 52, 18, 30, 10], ["cover", 240, 15, 60, 13], ["line", 31, 34, 43, 34]]},
    uk_county_kent_ca: {"sx": 0.7718, "add": [["cover", 126, 12, 40, 17], ["sfunnel", 134, 14, 29, 16], ["sfunnel", 160, 14, 29, 16], ["line", 32, 34, 44, 34]]},
    uk_county_london_ca: {"sx": 0.7755, "add": [["cover", 126, 12, 40, 17], ["sfunnel", 136, 13, 29, 18], ["sfunnel", 162, 13, 29, 18], ["line", 33, 34, 45, 34]]},
    uk_exeter_ca: {"sx": 0.7792, "add": [["cover", 254, 16, 26, 12], ["line", 34, 34, 46, 34]]},
    uk_hawkins_ca: {"sx": 0.7829, "add": [["single", 104, 24, 14, 4, -1, 11], ["single", 228, 24, 14, 4, 1, 11], ["line", 35, 34, 47, 34]]},
    uk_town_southampton_cl: {"layout": "ca_us", "sx": 0.7866, "add": [["line", 36, 34, 48, 34]]},
    uk_town_edinburgh_cl: {"layout": "ca_us", "sx": 0.7903, "add": [["rect", 196, 6, 26, 6], ["line", 37, 34, 49, 34]]},
    uk_fiji_cl: {"layout": "ca_us", "sx": 0.794, "add": [["mast", 214, 2, 12, 4], ["line", 38, 34, 50, 34]]},
    uk_dido_cl: {"layout": "cl_aa", "sx": 0.7977, "add": [["line", 39, 34, 51, 34]]},
    uk_leander_cl: {"layout": "ca_us", "sx": 0.8014, "add": [["cover", 254, 16, 26, 12], ["line", 40, 34, 52, 34]]},
    uk_arethusa_cl: {"layout": "ca_us", "sx": 0.8051, "add": [["cover", 72, 18, 26, 11], ["cover", 254, 16, 26, 12], ["line", 41, 34, 53, 34]]},
    uk_swiftsure_cl: {"layout": "ca_us", "sx": 0.8088, "add": [["cover", 72, 18, 26, 11], ["line", 42, 34, 54, 34]]},
    uk_emerald_cl: {"sx": 0.8125, "add": [["torp", 118, 30, 15], ["torp", 196, 30, 15], ["line", 43, 34, 55, 34]]},
    uk_danae_cl: {"sx": 0.8162, "add": [["torp", 120, 30, 14], ["torp", 192, 30, 14], ["line", 44, 34, 56, 34]]},
    uk_c_class_cl: {"sx": 0.8199, "add": [["cover", 118, 16, 22, 14], ["sfunnel", 124, 18, 30, 13], ["line", 45, 34, 57, 34]]},
    uk_abdiel_ml: {"layout": "dd_us_1f", "sx": 0.8236, "add": [["rect", 40, 24, 44, 5], ["line", 46, 34, 58, 34]]},
    uk_vw_dd: {"layout": "dd_us", "sx": 0.8273, "add": [["line", 47, 34, 59, 34]]},
    uk_cd_dd: {"layout": "dd_us", "sx": 0.831, "add": [["mast", 214, 4, 14, 4], ["line", 48, 34, 60, 34]]},
    uk_ef_dd: {"layout": "dd_us", "sx": 0.8347, "add": [["rect", 200, 10, 20, 5], ["line", 49, 34, 61, 34]]},
    uk_ghi_dd: {"layout": "dd_us", "sx": 0.8384, "add": [["torp", 150, 30, 16], ["line", 50, 34, 62, 34]]},
    uk_tribal_dd: {"layout": "dd_us", "sx": 0.8421, "add": [["turret", 250, 20, 16, 5, 1, 13], ["line", 51, 34, 63, 34]]},
    uk_jkn_dd: {"layout": "dd_us_1f", "sx": 0.8458, "add": [["line", 52, 34, 64, 34]]},
    uk_op_dd: {"layout": "dd_us_1f", "sx": 0.8495, "add": [["mast", 216, 3, 14, 4], ["line", 53, 34, 65, 34]]},
    uk_qr_dd: {"layout": "dd_us_1f", "sx": 0.8532, "add": [["rect", 202, 9, 18, 5], ["line", 54, 34, 66, 34]]},
    uk_stuvwz_dd: {"layout": "dd_us_1f", "sx": 0.8569, "add": [["radar", 216, 4, 7, 4], ["line", 55, 34, 67, 34]]},
    uk_c_dd_1943: {"layout": "dd_us_1f", "sx": 0.8606, "add": [["sfunnel", 150, 15, 30, 20], ["line", 56, 34, 68, 34]]},
    uk_black_swan_sloop: {"layout": "de", "sx": 0.8643, "add": [["line", 57, 34, 69, 34]]},
    uk_river_ff: {"layout": "de", "sx": 0.868, "add": [["mast", 208, 4, 15, 4], ["line", 58, 34, 70, 34]]},
    uk_loch_ff: {"layout": "de", "sx": 0.8717, "add": [["rect", 196, 11, 22, 5], ["line", 59, 34, 71, 34]]},
    uk_flower_corvette: {"layout": "de", "sx": 0.8754, "add": [["cover", 276, 20, 18, 10], ["line", 60, 34, 72, 34]]},
    uk_algerine_ms: {"layout": "gunboat", "sx": 0.8791, "add": [["line", 61, 34, 73, 34]]},
    uk_insect_gunboat: {"layout": "gunboat", "sx": 0.8828, "add": [["single", 84, 25, 15, 4, -1, 12], ["single", 276, 25, 15, 4, 1, 12], ["line", 62, 34, 74, 34]]},
    uk_dragonfly_gunboat: {"layout": "gunboat", "sx": 0.8865, "add": [["mast", 184, 6, 24, 4], ["line", 63, 34, 75, 34]]},
    uk_odin_ss: {"layout": "ss", "sx": 0.8902, "add": [["line", 64, 34, 76, 34]]},
    uk_parthian_ss: {"layout": "ss", "sx": 0.8939, "add": [["mast", 196, 4, 17, 3], ["line", 65, 34, 77, 34]]},
    uk_porpoise_ss: {"layout": "ss", "sx": 0.8976, "add": [["rect", 120, 24, 36, 4], ["line", 66, 34, 78, 34]]},
    uk_s_ss: {"layout": "ss", "sx": 0.9013, "add": [["cover", 126, 23, 16, 6], ["line", 67, 34, 79, 34]]},
    uk_t_ss: {"layout": "ss", "sx": 0.905, "add": [["rect", 158, 14, 44, 5], ["line", 68, 34, 80, 34]]},
    uk_u_ss: {"layout": "ss", "sx": 0.9087, "add": [["cover", 126, 23, 16, 6], ["mast", 190, 6, 17, 3], ["line", 69, 34, 81, 34]]},
    uk_xe_midget: {"layout": "ss_midget", "sx": 0.9124, "add": [["line", 70, 34, 82, 34]]},
    uk_amc: {"layout": "transport", "sx": 0.9161, "add": [["single", 86, 23, 15, 4, -1, 12], ["single", 268, 23, 15, 4, 1, 12], ["line", 71, 34, 83, 34]]},
    uk_glen_lsi: {"layout": "lsv", "sx": 0.9198, "add": [["line", 72, 34, 84, 34]]},
    uk_lst2: {"layout": "transport", "sx": 0.9235, "add": [["rect", 60, 22, 120, 4], ["line", 73, 34, 85, 34]]},
    uk_lci_l: {"layout": "gunboat", "sx": 0.9272, "add": [["rect", 120, 24, 90, 4], ["line", 74, 34, 86, 34]]},
    uk_sub_depot: {"layout": "aux", "sx": 0.9309, "add": [["rect", 150, 16, 60, 8], ["line", 75, 34, 87, 34]]},
    uk_dale_tanker: {"layout": "tanker", "sx": 0.9346, "add": [["line", 76, 34, 88, 34]]},
    de_ruyter: {"layout": "ca_us", "sx": 0.9383, "add": [["cover", 254, 16, 26, 12], ["rect", 196, 7, 28, 7], ["line", 77, 34, 89, 34]]},
    java_class: {"sx": 0.942, "add": [["single", 100, 24, 14, 4, -1, 11], ["single", 232, 24, 14, 4, 1, 11], ["line", 18, 34, 30, 34]]},
    tromp_class: {"layout": "dd_us", "sx": 0.9457, "add": [["turret", 252, 20, 16, 5, 1, 13], ["line", 19, 34, 31, 34]]},
    admiralen_group1: {"layout": "dd_us", "sx": 0.9494, "add": [["rect", 42, 25, 36, 4], ["line", 20, 34, 32, 34]]},
    admiralen_group2: {"layout": "dd_us", "sx": 0.9531, "add": [["mast", 216, 3, 14, 4], ["line", 21, 34, 33, 34]]},
    k_xi_class: {"layout": "ss", "sx": 0.9568, "add": [["line", 22, 34, 34, 34]]},
    k_xiv_class: {"layout": "ss", "sx": 0.9605, "add": [["mast", 194, 4, 17, 3], ["line", 23, 34, 35, 34]]},
    o16: {"layout": "ss", "sx": 0.9642, "add": [["rect", 160, 15, 40, 4], ["line", 24, 34, 36, 34]]},
    o19_class: {"layout": "ss", "sx": 0.9679, "add": [["rect", 116, 24, 44, 4], ["line", 25, 34, 37, 34]]},
    soerabaia: {"sx": 0.9716, "add": [["cover", 128, 10, 34, 18], ["sfunnel", 140, 14, 28, 16], ["line", 26, 34, 38, 34]]},
    soemba: {"layout": "gunboat", "sx": 0.9753, "add": [["single", 96, 25, 15, 4, -1, 12], ["line", 27, 34, 39, 34]]},
    willem_van_der_zaan: {"layout": "gunboat", "sx": 0.979, "add": [["rect", 44, 24, 48, 4], ["line", 28, 34, 40, 34]]},
    prins_van_oranje_class: {"layout": "gunboat", "sx": 0.9827, "add": [["rect", 48, 24, 42, 4], ["mast", 190, 6, 24, 4], ["line", 29, 34, 41, 34]]},
    jan_van_amstel_class: {"layout": "gunboat", "sx": 0.9864, "add": [["cover", 276, 20, 18, 10], ["line", 30, 34, 42, 34]]},
    tm_mtb: {"layout": "gunboat", "sx": 0.9901, "add": [["cover", 84, 22, 20, 8], ["cover", 276, 20, 18, 10], ["line", 31, 34, 43, 34]]},
    pelikaan: {"layout": "aux", "sx": 0.9938, "add": [["rect", 96, 20, 70, 5], ["line", 32, 34, 44, 34]]},
    karel_doorman_qh1: {"layout": "cve", "sx": 0.9975, "add": [["rect", 232, 9, 22, 11], ["line", 33, 34, 45, 34]]},
    n_class_destroyer_nl: {"layout": "dd_us_1f", "sx": 1.0012, "add": [["rect", 200, 9, 20, 5], ["line", 34, 34, 46, 34]]},
    ternate_class: {"layout": "de", "sx": 1.0049, "add": [["mast", 206, 5, 15, 4], ["line", 35, 34, 47, 34]]},
    duguay_trouin_cl: {"layout": "ca_us", "sx": 1.0086, "add": [["torp", 122, 30, 15], ["torp", 196, 30, 15], ["line", 36, 34, 48, 34]]},
    bougainville_aviso: {"layout": "gunboat", "sx": 0.72, "add": [["single", 92, 25, 15, 4, -1, 12], ["rect", 44, 24, 36, 4], ["line", 37, 34, 49, 34]]},
    tahure_aviso: {"layout": "gunboat", "sx": 0.7237, "add": [["single", 92, 25, 15, 4, -1, 12], ["line", 38, 34, 50, 34]]},
    marne_aviso: {"layout": "gunboat", "sx": 0.7274, "add": [["mast", 188, 5, 24, 4], ["line", 39, 34, 51, 34]]},
    redoutable_ss: {"layout": "ss", "sx": 0.7311, "add": [["rect", 156, 14, 46, 5], ["line", 40, 34, 52, 34]]},
    suffren_ca: {"layout": "ca_us", "sx": 0.7348, "add": [["cover", 126, 12, 40, 17], ["sfunnel", 138, 13, 29, 18], ["line", 41, 34, 53, 34]]},
    fantasque_dd: {"layout": "dd_us", "sx": 0.7385, "add": [["single", 238, 23, 14, 4, 1, 12], ["line", 42, 34, 54, 34]]},
    richelieu_bb: {"sx": 0.7422, "add": [["cover", 52, 18, 30, 10], ["turret", 92, 19, 26, 6, -1, 19], ["cover", 128, 10, 34, 18], ["sfunnel", 140, 11, 28, 22], ["line", 43, 34, 55, 34]]},
    la_galissonniere_cl: {"layout": "ca_us", "sx": 0.7459, "add": [["cover", 72, 18, 26, 11], ["line", 44, 34, 56, 34]]},
    dixmude_cve: {"layout": "cve", "sx": 0.7496, "add": [["line", 45, 34, 57, 34]]},
    arromanches_cv: {"layout": "cvl", "sx": 0.7533, "add": [["rect", 226, 10, 24, 10], ["line", 46, 34, 58, 34]]},
    francis_garnier_gunboat: {"layout": "gunboat", "sx": 0.757, "add": [["rect", 130, 20, 70, 6], ["line", 47, 34, 59, 34]]},
    argus_gunboat: {"layout": "gunboat", "sx": 0.7607, "add": [["cover", 84, 22, 20, 8], ["line", 48, 34, 60, 34]]},
    elan_aviso: {"layout": "gunboat", "sx": 0.7644, "add": [["mast", 186, 4, 24, 4], ["line", 49, 34, 61, 34]]},
    cap_des_palmes_amc: {"layout": "transport", "sx": 0.7681, "add": [["single", 92, 23, 15, 4, -1, 12], ["line", 50, 34, 62, 34]]},
    bearn_cv: {"layout": "cvl", "sx": 0.7718, "add": [["rect", 216, 9, 30, 11], ["line", 51, 34, 63, 34]]},
    duquesne_ca: {"layout": "ca_us", "sx": 0.7755, "add": [["cover", 126, 12, 40, 17], ["sfunnel", 136, 12, 29, 19], ["sfunnel", 162, 12, 29, 19], ["line", 52, 34, 64, 34]]}
  };
  const silhouetteLayoutFor = (layout, classKey = '') =>
    CLASS_SILHOUETTE_PROFILES[classKey]?.layout || layout || 'aux';

  // 識別図譜・艦艇詳細の艦影表示: 艦級ごとの側面図SVGを同期描画する。
  // 画像の遅延読み込みがないため、検索再描画でも点滅しない。
  // 区画表示・諸元・傾斜図・ダメコンは呼び出し側で従来どおり併記する。
  function parametricArt(layout, classKey = '', opts = {}) {
    const engine = global.SolomonShipParametricArt;
    if (!engine || typeof engine.renderSvg !== 'function') return null;
    const spec = global.SolomonShips?.SHIP_CLASSES?.[classKey] || null;
    const profile = CLASS_SILHOUETTE_PROFILES[classKey] || null;
    try {
      return engine.renderSvg(layout, classKey, { ...opts, spec, profile });
    } catch (err) { return null; } // 例外時は旧シルエットへ倒す
  }
  // 共通入口: layout変換（CS→cs）とprofile付与を全経路で共有する。
  // 兵器図鑑もここを通し、識別図譜と姿が食い違わないようにする。
  function buildShipArt(layout, classKey = '', opts = {}) {
    const spec = global.SolomonShips?.SHIP_CLASSES?.[classKey] || null;
    const lay = spec?.role === 'CS' ? 'cs' : (layout || spec?.layout || 'dd');
    return parametricArt(lay, classKey, opts) || buildLegacySilhouette(lay, classKey, opts);
  }
  function buildShipCatalogArt(layout, classKey = '', className = '', opts = {}) {
    // 識別図譜の艦影SVGは通常絵のみ（火災・被弾・大破表現は出さない）。
    // 表示年代（opts.year）で電探の有無を切り替え、一覧描画は軽量モード。
    // 契約固定: 軽量・通常絵・改装なし（optsで上書きさせない）。
    // 登録イラストの表示は buildCatalogEntryArt 側で差し替え、
    // このSVGは未登録・敵Lv1・Lv2・読み込み失敗時のフォールバックになる。
    return buildShipArt(layout, classKey, {
      fire: false, damageStage: 0, className,
      year: opts.year, refits: [], detail: 'light'
    });
  }
  // 識別図譜エントリの絵（案A、2026-12-27確定）: 登録ありは通常絵を
  // 全幅表示する（艦艇はSVGと差し替え、航空機・陸上は諸元の上）。
  // 敵Lv1・Lv2は諸元の伏せ方と釣り合わせるため呼び出し側が
  // allowArt=false にし、現行表示（艦艇SVG／航空機・陸上は無画像）の
  // ままにする。自軍・同盟軍・敵Lv3のみ allowArt=true。
  // 火災絵・潜行絵・改装後絵は使わない（通常絵のみ）。
  // 読み込み失敗時は艦艇だけ隠してあるSVGへ戻し、航空機・陸上は
  // 絵ごと消す。寸法属性で縦横比を予約し、高さ上限はCSS側で掛ける。
  function buildCatalogEntryArt(kind, key, name = '', opts = {}) {
    const fallbackHtml = opts.fallbackHtml || '';
    if (!opts.allowArt) return fallbackHtml;
    const artManifest = global.SolomonWeaponArtManifest;
    // 年代絵がある兵器は現在のゲーム年で通常絵と切り替える
    // （切替年はカタログ定義 artEraSwitchYear。異常年は通常絵）。
    const artVariant = artManifest?.normalVariantForYear?.(
      kind, key, opts.year, opts.artEraSwitchYear) || 'normal';
    const artPath = artManifest?.path?.(kind, key, artVariant) || null;
    if (!artPath) return fallbackHtml;
    const alt = String(name || key).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const artSize = artManifest?.size?.(kind, key, artVariant);
    const sizeAttrs = artSize ? ` width="${artSize[0]}" height="${artSize[1]}"` : '';
    // 年代絵の読み込みに失敗したら通常絵へ落とし、それも失敗したら
    // フォールバック表示へ戻す（艦艇詳細と揃える）。
    const normalPath = artVariant === 'era'
      ? artManifest?.path?.(kind, key, 'normal') : null;
    const eraFallback = normalPath
      ? `if(!this.dataset.artFallback){this.dataset.artFallback='1';`
        + `this.alt='${alt.replace(/'/g, "\\'")}のイラスト';`
        + `var c=this.parentNode.querySelector('.cat-art-caption');`
        + `if(c)c.textContent='登録イラスト（通常絵）';this.src='${normalPath}';}else{`
      : '';
    const eraFallbackEnd = normalPath ? '}' : '';
    return `<span class="cat-art-wrap cat-art-${kind}"><img class="cat-art-img" src="${artPath}"${sizeAttrs}`
      + ` alt="${alt}のイラスト${artVariant === 'era' ? '（当時の姿）' : ''}" loading="lazy" decoding="async"`
      + ` onerror="${eraFallback}var p=this.parentNode;p.style.display='none';var n=p.nextElementSibling;`
      + `if(n&&n.classList.contains('cat-art-fallback'))n.style.display='block';${eraFallbackEnd}"`
      + ` onload="if(!this.naturalWidth)this.onerror();">`
      + `<span class="cat-art-caption">登録イラスト（${artVariant === 'era' ? '当時の姿' : '通常絵'}）</span></span>`
      + (fallbackHtml
        ? `<span class="cat-art-fallback" style="display:none">${fallbackHtml}</span>` : '');
  }
  // 火災判定はダメージモデルの区画火災（parts[].fire、Lv1〜2）で見る。
  // 延焼・鎮火はターン処理が fire を増減させるため、詳細を開き直すたびに追随する。
  const isShipOnFire = (ship) => (ship?.parts || []).some((part) => (part?.fire || 0) > 0);
  // 被弾・大破判定はエンジン側 assessDamage に一本化（閾値は
  // DAMAGE_THRESHOLDS）。stats があれば浮力・傾斜・トリムの実値を使う。
  function assessShipDamage(ship, stats = null) {
    if (!SHIP_PARAMETRIC_ART || typeof SHIP_PARAMETRIC_ART.assessDamage !== 'function') {
      return { stage: 0, damageRatio: 0, floodSum: 0, listDeg: 0, trimDeg: 0, buoyancyRatio: null };
    }
    const spec = global.SolomonShips?.SHIP_CLASSES?.[ship?.classKey] || null;
    return SHIP_PARAMETRIC_ART.assessDamage(ship, spec, stats);
  }
  // 艦艇詳細の側面表示: 通常／被弾／大破に火災を重ねて表示する。
  // 回復・消火すれば開き直した時点で通常絵へ戻る。横傾斜の横断面図は
  // 呼び出し側で併記し、側面ではトリムと沈下だけを表す。
  function buildShipDetailArt(layout, ship, className = '', stats = null, opts = {}) {
    const classKey = ship?.classKey || '';
    const dmg = assessShipDamage(ship, stats);
    const sinkRatio = dmg.buoyancyRatio != null ? 1 - dmg.buoyancyRatio : dmg.floodSum / 10;
    // 現在年代（opts.year）と施工済み改装で電探の有無を切り替える。
    // 改装状態は艦オブジェクトの mods/refits/fieldMods から取る。
    const refits = global.SolomonShips?.getShipAppliedMods?.(ship)
      || [...(ship?.mods || []), ...(ship?.refits || []), ...(ship?.fieldMods || [])];
    // 個別艦の電探装備（翔鶴1942年の21号等）を絵へ反映する。
    const radarFitted = ((ship?.equipment?.airRadar?.rangeNm ?? ship?.airRadarNm ?? 0) > 0)
      || ((ship?.equipment?.surfaceRadar?.rangeNm ?? ship?.surfaceRadarNm ?? 0) > 0);
    const svg = buildShipArt(layout, classKey, {
      fire: isShipOnFire(ship), damageStage: dmg.stage,
      trimDeg: dmg.trimDeg, sinkRatio, className,
      year: opts.year, refits, radarFitted, detail: 'full'
    });
    // 登録済みイラストがあれば側面図を差し替える。表示優先順位は
    // 潜行絵（潜航中）＞火災絵（あれば）＞改装後絵＞通常絵。
    // 火災絵は区画火災あり
    // または大破（stage 2）のときだけ。潜水艦は火災絵を持たず、潜航中
    // （潜望鏡深度／深々度かつ港外）は潜行絵のまま火災・大破を
    // 区画バッジ・傾斜図で読む。被弾のみは状態の絵のまま。
    // 改装後絵は艦級定義 artRefitMod の改装が施工済みの艦だけ
    // （間宮は aa_1944。図鑑は単艦状態を持たないため改装前通常絵のみ）。
    // 深度は艦隊単位（opts.subDepth / opts.dockedBaseId）で受け取る。
    // 読み込み失敗時は候補を順に落とし、最後は隠してある現行SVGへ戻す。
    const artManifest = global.SolomonWeaponArtManifest;
    const spec = global.SolomonShips?.SHIP_CLASSES?.[classKey] || null;
    const isSub = stats?.isSub ?? (spec?.role === 'SS');
    const isSubmerged = isSub && !opts.dockedBaseId
      && (opts.subDepth === 'periscope' || opts.subDepth === 'deep');
    const useFire = isShipOnFire(ship) || dmg.stage === 2;
    // artRefitMod は単一キーか複数キーの配列（どれか施工済みで切替）。
    // 神州丸は aa_defense／aa_1944 のどちらでも機銃台座のある姿になる。
    const isRefitArt = Boolean(spec?.artRefitMod
      && [].concat(spec.artRefitMod).some((mk) => refits.includes(mk)));
    // 潜航中は火災・大破でも改装後でも潜行絵を最優先する
    // （火災・大破は区画バッジ・傾斜図で読む。2026-12-24監査で
    // 火災時の候補順が潜行絵より火災絵・改装後火災絵を先にしていた
    // 潜在欠陥を是正。読み込み失敗時の落とし先には残す）。
    const artCandidates = (useFire
      ? (isSubmerged
        ? (isRefitArt ? ['submerged', 'refit_fire', 'fire', 'refit', 'normal']
          : ['submerged', 'fire', 'normal'])
        : isRefitArt ? ['refit_fire', 'fire', 'refit', 'normal'] : ['fire', 'normal'])
      : isSubmerged ? (isRefitArt ? ['submerged', 'refit', 'normal'] : ['submerged', 'normal'])
        : isRefitArt ? ['refit', 'normal'] : ['normal'])
      .flatMap((variant) => (variant === 'normal'
        && artManifest?.normalVariantForYear?.('ship', classKey, opts.year, spec?.artEraSwitchYear) === 'era'
        ? ['era', 'normal'] : [variant]))
      .map((variant) => [variant, artManifest?.path?.('ship', classKey, variant) || null])
      .filter(([, path]) => path);
    if (!artCandidates.length) return svg;
    const [artVariant, artPath] = artCandidates[0];
    const alt = String(className || classKey).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    const altSuffix = { fire: '（火災・大破）', refit_fire: '（改装後・火災・大破）',
      submerged: '（潜航中）', refit: '（改装後）', era: '（当時の姿）', normal: '' };
    // altは実際に表示する絵に合わせる。読み込み失敗時は候補を順に落とし
    // （火災絵・潜行絵・改装後絵だけが欠けた場合に絵ごと消えないように）、
    // 最後も失敗したら隠してある現行SVGへ戻す（図鑑側と揃える）。
    // なお内包WebPだけの破損は外側SVGの固有幅が
    // naturalWidth になるためここでは検知できない。内包データの整合は
    // 生成ツールの検証で担保する。
    let fail = `this.style.display='none';var n=this.nextElementSibling;if(n)n.style.display='block';`;
    for (let i = artCandidates.length - 1; i >= 1; i--) {
      const [variant, path] = artCandidates[i];
      const flag = i === 1 ? 'artFallback' : `artFallback${i}`;
      fail = `if(!this.dataset.${flag}){this.dataset.${flag}='1';`
        + `this.alt='${alt.replace(/'/g, "\\'")}のイラスト${altSuffix[variant] || ''}';this.src='${path}';}else{${fail}}`;
    }
    const artSize = artManifest?.size?.('ship', classKey, artVariant);
    const sizeAttrs = artSize ? ` width="${artSize[0]}" height="${artSize[1]}"` : '';
    return `<span class="ship-detail-art-wrap"><img class="ship-detail-art-img" src="${artPath}"${sizeAttrs}`
      + ` alt="${alt}のイラスト${altSuffix[artVariant] || ''}" loading="lazy" decoding="async"`
      + ` onerror="${fail}" onload="if(!this.naturalWidth)this.onerror();">`
      + `<span class="ship-detail-art-fallback" style="display:none">${svg}</span></span>`;
  }
  // 汎用側面表示（パラメータ駆動、エンジン欠落時のみ従来シルエット）。
  function buildSideSilhouetteOnly(layout, classKey = '', opts = {}) {
    // 汎用表示は一覧想定で軽量モード既定（年代・改装は opts で渡せる）。
    return buildShipArt(layout, classKey, { detail: 'light', ...opts });
  }

  // 従来シルエット描画（フォールバック専用）。通常経路では使わない。
  // 年代判定を迂回しないよう電探は一切描かない（data-radar="0"）。
  // 表示年代は data-year に残すだけにする。
  let legacySeq = 0;
  function buildLegacySilhouette(layout, classKey = '', opts = {}) {
    const profile = CLASS_SILHOUETTE_PROFILES[classKey] || {};
    layout = silhouetteLayoutFor(layout, classKey);
    const r = (x, y, w, h, f = '#52657a', s = '#cbd5e1', rx = 0.8) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${f}" stroke="${s}" stroke-width="0.9"/>`;
    const p = (pts, f = '#475569', s = '#94a3b8', sw = 1) => `<polygon points="${pts}" fill="${f}" stroke="${s}" stroke-width="${sw}"/>`;
    const path = (d, f = '#475569', s = '#94a3b8', sw = 1.1) => `<path d="${d}" fill="${f}" stroke="${s}" stroke-width="${sw}"/>`;
    const l = (x1, y1, x2, y2, s = '#cbd5e1', sw = 1) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${s}" stroke-width="${sw}"/>`;
    const turret = (x, y, w, h, dir, bx = 16, sw = 1.3, barbH = 0) => (barbH > 0 ? r(x + 2, y + h, w - 4, barbH, '#3b4c5e', '#7c93ab', 0) : '') + p(dir < 0 ? `${x + 3},${y} ${x + w},${y} ${x + w},${y + h} ${x},${y + h}` : `${x},${y} ${x + w - 3},${y} ${x + w},${y + h} ${x},${y + h}`, '#64748b', '#e2e8f0', 0.9) + (dir < 0 ? l(x - bx, y + h * 0.45, x + 2, y + h * 0.35, '#e2e8f0', sw) + l(x - bx * 0.92, y + h * 0.65, x + 2, y + h * 0.55, '#94a3b8', sw * 0.85) : l(x + w - 2, y + h * 0.35, x + w + bx, y + h * 0.45, '#e2e8f0', sw) + l(x + w - 2, y + h * 0.55, x + w + bx * 0.92, y + h * 0.65, '#94a3b8', sw * 0.85));
    const singleTurret = (x, y, w, h, dir, bx = 12, sw = 1.1, barbH = 0) => (barbH > 0 ? r(x + 2, y + h, w - 4, barbH, '#3b4c5e', '#7c93ab', 0) : '') + p(dir < 0 ? `${x + 2},${y} ${x + w},${y} ${x + w},${y + h} ${x},${y + h}` : `${x},${y} ${x + w - 2},${y} ${x + w},${y + h} ${x},${y + h}`, '#64748b', '#e2e8f0', 0.85) + (dir < 0 ? l(x - bx, y + h * 0.5, x + 2, y + h * 0.42, '#e2e8f0', sw) : l(x + w - 2, y + h * 0.42, x + w + bx, y + h * 0.5, '#e2e8f0', sw));
    const funnel = (x, topY, baseY, w) => p(`${x},${baseY} ${x + 5},${topY} ${x + w - 1},${topY} ${x + w},${baseY}`, '#475569', '#94a3b8', 0.95) + p(`${x + 5},${topY} ${x + 5.4},${topY + 2.2} ${x + w - 0.6},${topY + 2.2} ${x + w - 1},${topY}`, '#1e293b', 'none');
    const straightFunnel = (x, topY, baseY, w) => p(`${x},${baseY} ${x + 1.5},${topY} ${x + w - 1.5},${topY} ${x + w},${baseY}`, '#475569', '#94a3b8', 0.95) + r(x + 1.5, topY, w - 3, 2, '#1e293b', 'none', 0);
    const curvedFunnel = (x, topY, baseY, w) => path(`M${x},${baseY} Q${x + 1},${(topY + baseY) * 0.5} ${x - 3},${topY} L${x + w - 6},${topY} Q${x + w - 2},${(topY + baseY) * 0.5} ${x + w},${baseY} Z`, '#475569', '#94a3b8', 0.95) + p(`${x - 3},${topY} ${x - 2.5},${topY + 2.2} ${x + w - 5.5},${topY + 2.2} ${x + w - 6},${topY}`, '#1e293b', 'none');
    const mast = (x, topY, baseY, sp = 5) => l(x, topY, x - sp, baseY, '#94a3b8', 0.9) + l(x, topY, x + sp * 0.7, baseY, '#cbd5e1', 1.1) + l(x - sp * 0.8, topY + (baseY - topY) * 0.35, x + sp * 0.8, topY + (baseY - topY) * 0.35, '#cbd5e1', 0.9) + l(x - sp * 0.5, topY + (baseY - topY) * 0.16, x + sp * 0.5, topY + (baseY - topY) * 0.16, '#94a3b8', 0.8);
    const radar = () => ''; // フォールバックでは電探を描かない（年代迂回防止）
    const pagoda = (x, topY, baseY, w) => p(`${x},${baseY} ${x + 4},${topY + 6} ${x + w - 3},${topY + 6} ${x + w},${baseY}`, '#475569', '#cbd5e1', 1.0) + r(x + 3, topY + 3, w - 6, 4, '#64748b', '#e2e8f0', 0.5) + r(x + 6, topY, w - 12, 3, '#94a3b8', '#f8fafc', 0.5) + l(x + w * 0.5 - 4.5, topY - 1.5, x + w * 0.5 + 4.5, topY - 1.5, '#f8fafc', 1.2) + l(x + 2, topY + 8, x + w - 1, topY + 8, '#94a3b8', 0.7) + l(x + 1, topY + 12, x + w, topY + 12, '#94a3b8', 0.7);
    const towerBridge = (x, topY, baseY, w) => path(`M${x},${baseY} L${x + 3},${topY + 5} L${x + w - 3},${topY + 5} L${x + w},${baseY} Z`, '#475569', '#cbd5e1', 1.0) + r(x + 2, topY + 2, w - 4, 3.5, '#64748b', '#e2e8f0', 0.4) + r(x + 5, topY - 1, w - 10, 3, '#94a3b8', '#f8fafc', 0.4) + l(x + w * 0.5, topY - 6, x + w * 0.5, topY - 1, '#e2e8f0', 1.0) + radar(x + w * 0.5, topY - 6, 7, 4);
    // 航空機シルエットは描かない方針のため、カタパルトは軌条のみ描く
    const catapult = (x, y) => l(x - 8, y, x + 10, y, '#94a3b8', 1.1) + l(x, y, x, y + 3, '#64748b', 1.0) + l(x + 8, y, x + 8, y + 2.5, '#64748b', 0.8);
    const torpTube = (x, y, w = 13) => r(x, y - 3.5, w, 3.5, '#334155', '#94a3b8', 0.5) + l(x - 3, y - 2.2, x + w + 2, y - 2.2, '#e2e8f0', 1.1);
    const hull = (sx, dy, stX, stY, bdx, btx, spoonBow = false) => {
      const bowCurve = spoonBow ? `Q${bdx + 3},${stY + 4.5} ${btx},37` : `Q${bdx + 7},${stY + 3} ${btx},37`;
      return path(stX ? `M${sx},37 L${sx + 4},${dy} L${stX},${dy} L${stX + 4},${stY} L${bdx},${stY} ${bowCurve} Z` : `M${sx},37 L${sx + 5},${dy} L${bdx},${dy} Q${bdx + 7},${dy + 3} ${btx},37 Z`, '#475569', '#94a3b8', 1.1);
    };

    const isSub = layout === 'ss' || layout === 'ss_midget';
    const base = isSub
      ? `<line x1="4" y1="34" x2="356" y2="34" stroke="#38bdf8" stroke-width="1.1" stroke-dasharray="4 2" opacity="0.75"/><rect x="4" y="34" width="352" height="14" fill="rgba(14,116,144,0.16)"/><rect x="24" y="40" width="318" height="1.6" fill="#883947" opacity="0.8"/>`
      : `<line x1="4" y1="37" x2="356" y2="37" stroke="#38bdf8" stroke-width="1.1" stroke-dasharray="4 2" opacity="0.75"/>` + path('M22,37 L27,40.5 L333,40.5 Q340,39 345,37 Z', '#451a22', '#883947', 1) + r(17, 39, 5, 4, '#64748b', '#94a3b8', 0.5) + `<circle cx="25" cy="42" r="2.2" fill="#cbd5e1"/>`;

    const shapes = {
      cv: () => path('M26,37 L34,24 L328,24 Q337,30 346,37 Z', '#334155', '#94a3b8', 1.1) + r(20, 20, 322, 3.8, '#64748b', '#e2e8f0', 0.5) + l(302, 20.6, 336, 20.6, '#f8fafc', 1.1) + path('M224,20 L227,11 L245,11 L248,20 Z', '#475569', '#cbd5e1', 1) + mast(236, 2, 11, 3.5),
      cv_us: () => path('M24,37 L32,24 L330,24 Q339,30 347,37 Z', '#334155', '#94a3b8', 1.1) + r(18, 20, 326, 3.8, '#64748b', '#e2e8f0', 0.5) + path('M178,20 L182,7 L204,7 L207,20 Z', '#475569', '#94a3b8', 1) + path('M207,20 L210,10 L234,10 L238,20 Z', '#475569', '#cbd5e1', 1) + mast(222, 2, 10, 3.5) + radar(222, 2, 7, 4),
      cvl: () => path('M30,37 L38,24 L322,24 Q332,30 344,37 Z', '#334155', '#94a3b8', 1.1) + r(32, 20, 296, 3.8, '#64748b', '#e2e8f0', 0.5) + r(304, 23.8, 16, 4.8, '#475569', '#cbd5e1', 0.5),
      cs: () => hull(24, 28, 224, 25, 334, 348) + r(36, 23.5, 114, 4.5, '#1e3a5f', '#38bdf8', 0.5) + catapult(104, 22.2) + funnel(166, 13, 28, 22) + towerBridge(202, 12, 28, 28) + turret(254, 18.5, 16, 4.5, 1, 12, 1.1, 2) + turret(282, 20.5, 16, 4.5, 1, 12, 1.1),
      bb: () => hull(21, 28, 225, 25, 334, 349) + mast(106, 6, 28, 6) + catapult(108, 21.5) + turret(46, 22, 23, 5.5, -1, 18, 1.5) + turret(76, 19, 22, 6, -1, 18, 1.5, 3) + funnel(122, 14, 28, 22) + funnel(154, 12, 28, 24) + pagoda(188, 6, 28, 32) + turret(238, 17, 22, 6, 1, 18, 1.5, 3) + turret(270, 20, 23, 5.5, 1, 18, 1.5),
      bb_us: () => hull(21, 28, 226, 25, 336, 349) + mast(112, 7, 28, 5) + radar(112, 7, 6, 3.5) + turret(52, 21.5, 25, 6, -1, 20, 1.6) + funnel(128, 13, 28, 20) + funnel(160, 12, 28, 20) + towerBridge(192, 5, 28, 28) + turret(242, 17, 24, 6, 1, 20, 1.6, 3) + turret(276, 20, 25, 6, 1, 20, 1.6),
      bb_uk: () => hull(22, 28, 222, 26, 336, 349) + mast(106, 7, 28, 5) + turret(52, 22, 24, 5.8, -1, 19, 1.5) + straightFunnel(128, 13, 28, 16) + straightFunnel(158, 13, 28, 16) + r(184, 9, 34, 19, '#475569', '#cbd5e1', 0.6) + radar(218, 3, 7, 4) + turret(240, 18, 24, 5.8, 1, 19, 1.5, 3) + turret(274, 20.5, 25, 5.8, 1, 19, 1.5),
      bb_de: () => hull(22, 28, 226, 25, 338, 352) + mast(110, 7, 28, 5) + turret(46, 22, 22, 5.5, -1, 18, 1.5) + turret(76, 19.5, 22, 5.5, -1, 18, 1.5, 2.5) + funnel(142, 11, 28, 28) + towerBridge(186, 6, 28, 32) + turret(238, 17.5, 22, 5.5, 1, 18, 1.5, 2.5) + turret(270, 20, 22, 5.5, 1, 18, 1.5),
      ca: () => hull(23, 29, 214, 26, 336, 349) + mast(102, 8, 29, 5) + catapult(100, 22.5) + turret(44, 23, 18, 4.8, -1, 15, 1.3) + turret(70, 20.5, 18, 4.8, -1, 15, 1.3, 2.5) + torpTube(118, 29, 13) + curvedFunnel(128, 15, 29, 21) + funnel(158, 15, 29, 17) + pagoda(184, 9, 29, 28) + turret(226, 21.2, 18, 4.8, -1, 12, 1.2) + turret(254, 18.5, 18, 4.8, 1, 15, 1.3, 2.5) + turret(284, 21.2, 18, 4.8, 1, 15, 1.3),
      ca_mogami: () => hull(23, 29, 214, 26, 336, 349) + mast(102, 8, 29, 5) + turret(44, 23, 18, 4.8, -1, 15, 1.3) + turret(70, 20.5, 18, 4.8, -1, 15, 1.3, 2.5) + curvedFunnel(136, 14, 29, 32) + pagoda(184, 9, 29, 28) + turret(254, 18.5, 18, 4.8, 1, 15, 1.3, 2.5) + turret(284, 21.2, 18, 4.8, 1, 15, 1.3),
      ca_furutaka: () => hull(23, 29, 228, 26, 335, 349) + turret(54, 23, 20, 5, -1, 16, 1.3) + curvedFunnel(130, 15, 29, 22) + funnel(160, 15, 29, 18) + pagoda(188, 9, 29, 28) + turret(242, 19, 20, 5, 1, 16, 1.3, 2.5) + turret(272, 21, 20, 5, 1, 16, 1.3),
      ca_us: () => hull(23, 29, 232, 26, 336, 349) + mast(106, 8, 29, 5) + turret(56, 23, 22, 5.2, -1, 17, 1.4) + funnel(126, 14, 29, 17) + funnel(156, 14, 29, 17) + towerBridge(200, 8, 29, 26) + turret(246, 19, 21, 5.2, 1, 17, 1.4, 2.5) + turret(278, 21, 22, 5.2, 1, 17, 1.4),
      ca_us_4t: () => hull(23, 29, 232, 26, 336, 349) + turret(46, 23, 20, 5, -1, 16, 1.3) + turret(74, 20, 20, 5, -1, 16, 1.3, 3) + funnel(128, 14, 29, 17) + funnel(156, 14, 29, 17) + towerBridge(200, 8, 29, 26) + turret(246, 19, 21, 5.2, 1, 17, 1.4, 2.5) + turret(278, 21, 22, 5.2, 1, 17, 1.4),
      ca_tone: () => hull(23, 29, 210, 26, 335, 349) + catapult(52, 24.2) + catapult(86, 24.2) + curvedFunnel(134, 15, 29, 22) + funnel(164, 15, 29, 18) + pagoda(190, 9, 29, 28) + turret(250, 21, 17, 4.5, 1, 14, 1.2) + turret(272, 18.5, 17, 5, 1, 15, 1.2, 2.5) + turret(294, 21, 17, 4.5, 1, 15, 1.2),
      cl: () => hull(25, 30, 245, 27, 336, 349, true) + turret(54, 25, 14, 4.5, -1, 13, 1.1) + funnel(118, 18, 30, 14) + funnel(140, 17, 30, 14) + funnel(162, 17, 30, 14) + towerBridge(196, 12, 30, 26) + turret(284, 22, 14, 4.5, 1, 13, 1.1),
      cl_sendai: () => hull(25, 30, 245, 27, 336, 349, true) + turret(52, 25, 14, 4.5, -1, 13, 1.1) + funnel(110, 18, 30, 11) + funnel(128, 17, 30, 12) + funnel(147, 17, 30, 12) + funnel(166, 18, 30, 11) + towerBridge(198, 12, 30, 26) + turret(284, 22, 14, 4.5, 1, 13, 1.1),
      cl_yubari: () => hull(34, 30, 248, 27, 332, 345) + turret(58, 25, 15, 4.5, -1, 13, 1.1) + curvedFunnel(146, 15, 30, 28) + towerBridge(192, 13, 30, 26) + turret(276, 22.5, 15, 4.5, 1, 13, 1.1),
      cl_aa: () => hull(23, 29, 232, 26, 335, 349) + turret(44, 24, 15, 4.5, -1, 11, 1.1) + turret(64, 21, 15, 4.5, -1, 11, 1.1, 3) + funnel(130, 16, 29, 18) + funnel(160, 16, 29, 18) + towerBridge(194, 11, 29, 28) + turret(262, 18, 15, 4.5, 1, 11, 1.1, 3) + turret(282, 21, 15, 4.5, 1, 11, 1.1),
      dd: () => hull(27, 30, 252, 27, 334, 347) + turret(60, 25, 16, 4.5, -1, 13, 1.1) + torpTube(124, 30, 15) + funnel(164, 18, 30, 18) + towerBridge(206, 14, 30, 26) + turret(272, 22, 16, 4.5, 1, 14, 1.1),
      dd_us: () => hull(27, 30, 246, 27, 335, 347) + singleTurret(54, 25.5, 14, 4.5, -1, 12, 1.1) + torpTube(126, 30, 14) + straightFunnel(146, 17, 30, 14) + straightFunnel(174, 17, 30, 14) + towerBridge(204, 14, 30, 24) + singleTurret(280, 22.5, 14, 4.5, 1, 12, 1.1),
      dd_us_1f: () => hull(27, 30, 246, 27, 335, 347) + singleTurret(56, 25.5, 14, 4.5, -1, 12, 1.1) + torpTube(130, 30, 15) + straightFunnel(158, 16, 30, 22) + towerBridge(204, 14, 30, 24) + singleTurret(280, 22.5, 14, 4.5, 1, 12, 1.1),
      pb: () => hull(27, 31, 224, 27, 336, 347) + turret(92, 26, 13, 4.5, -1, 11, 1.1) + funnel(144, 20, 31, 15) + funnel(176, 19, 31, 15) + towerBridge(232, 14, 27, 24) + turret(282, 22, 13, 4.5, 1, 13, 1.1),
      aux: () => hull(28, 27, null, null, 330, 344) + r(74, 22, 52, 5, '#334155', '#64748b', 0.3) + towerBridge(164, 14, 27, 34) + mast(148, 8, 27, 4) + mast(222, 8, 27, 4) + r(240, 22, 52, 5, '#334155', '#64748b', 0.3),
      ss: () => path('M24,33 Q34,29 66,29 L298,29 Q332,29 342,34 Q332,41 298,41 L66,41 Q34,41 24,35 Z', '#334155', '#94a3b8', 1.15) + path('M156,29 L162,17 L204,17 L210,29 Z', '#475569', '#cbd5e1', 1.0) + l(180, 5, 180, 13, '#e2e8f0', 1.1) + singleTurret(126, 25, 13, 4, -1, 10, 1.0),
      ss_midget: () => path('M72,34 Q92,26 180,26 Q268,26 292,34 Q268,42 180,42 Q92,42 72,34 Z', '#334155', '#94a3b8', 1.15) + path('M166,26 L170,18 L194,18 L198,26 Z', '#475569', '#cbd5e1', 1.0) + l(182, 12, 182, 18, '#e2e8f0', 1.0),
      tanker: () => hull(24, 29, null, null, 332, 346) + r(92, 25.5, 228, 2.5, '#334155', '#64748b', 0.3) + l(92, 23.5, 320, 23.5, '#94a3b8', 0.8) + funnel(50, 16, 29, 16) + towerBridge(150, 16, 29, 28) + mast(108, 10, 26, 4) + mast(262, 10, 26, 4) + l(262, 12, 292, 25, '#94a3b8', 0.8),
      transport: () => hull(28, 27, null, null, 330, 344) + r(66, 22.5, 46, 4.5, '#334155', '#64748b', 0.3) + r(240, 22.5, 46, 4.5, '#334155', '#64748b', 0.3) + mast(126, 9, 27, 4) + l(126, 11, 100, 22, '#94a3b8', 0.9) + mast(228, 9, 27, 4) + l(228, 11, 254, 22, '#94a3b8', 0.9) + funnel(146, 14, 27, 16) + towerBridge(168, 15, 27, 30),
      lsv: () => hull(26, 29, 238, 26, 334, 347) + r(30, 21, 112, 3.2, '#64748b', '#e2e8f0', 0.5) + l(30, 24.2, 44, 29, '#94a3b8', 0.9) + funnel(160, 15, 29, 18) + towerBridge(196, 13, 29, 26) + singleTurret(282, 22, 14, 4.5, 1, 12, 1.1),
      gunboat: () => hull(42, 30, 248, 27, 330, 343) + singleTurret(76, 25.5, 13, 4.5, -1, 11, 1.1) + funnel(150, 19, 30, 15) + towerBridge(188, 16, 30, 24) + mast(176, 8, 24, 3.5) + singleTurret(278, 22.5, 13, 4.5, 1, 11, 1.1),
      de: () => hull(34, 30, 248, 27, 332, 345) + singleTurret(64, 25.5, 13, 4.5, -1, 11, 1.1) + torpTube(122, 30, 12) + straightFunnel(158, 18, 30, 17) + towerBridge(200, 15, 30, 24) + singleTurret(276, 22.5, 13, 4.5, 1, 11, 1.1),
      cve: () => path('M30,37 L38,25 L324,25 Q334,30 344,37 Z', '#334155', '#94a3b8', 1.1) + r(34, 20.5, 290, 3.6, '#64748b', '#e2e8f0', 0.5) + r(236, 13, 16, 7.5, '#475569', '#cbd5e1', 0.5) + straightFunnel(256, 14, 20.5, 12) + mast(244, 5, 13, 3)
    };
    // 細部: 舷窓・甲板線・艤装・波
    const noLegacyDetails = isSub || ['cv', 'cv_us', 'cvl', 'cve', 'tanker', 'ss_midget'].includes(layout);
    const portholes = noLegacyDetails ? '' : Array.from({ length: 26 }, (_, i) => `<circle cx="${44 + i * 11}" cy="33.5" r="0.85" fill="rgba(226,232,240,0.55)"/>`).join('');
    const deckLine = isSub ? '' : `<line x1="30" y1="30.5" x2="336" y2="30.5" stroke="rgba(148,163,184,0.35)" stroke-width="0.7"/>`;
    const wake = isSub ? '' : `<path d="M348,38 Q356,40 358,44 M20,38 Q10,40 4,44" fill="none" stroke="rgba(125,211,252,0.5)" stroke-width="1.1"/>`;
    const rigging = isSub ? '' : `<line x1="106" y1="8" x2="210" y2="12" stroke="rgba(203,213,225,0.28)" stroke-width="0.6"/><line x1="210" y1="12" x2="322" y2="26" stroke="rgba(203,213,225,0.22)" stroke-width="0.6"/>`;
    const boats = noLegacyDetails ? '' : `<path d="M138,26.5 q7,-2.4 14,0 q-2,2.6 -7,2.6 q-5,0 -7,-2.6 Z" fill="#64748b" stroke="#cbd5e1" stroke-width="0.6"/>`;
    // 艦級プロファイルの艤装追加・消去（cover は背景色で消す）
    const featureSvg = (f) => {
      const [kind, a, b, c, d, e, g] = f;
      switch (kind) {
        case 'cover': return r(a, b, c, d, '#081c30', 'none', 0);
        case 'rect': return r(a, b, c, d, '#52657a', '#cbd5e1', 0.5);
        case 'deck': return r(a, b, c, d, '#64748b', '#e2e8f0', 0.4);
        case 'turret': return turret(a, b, c, d, e, g || 14, 1.2);
        case 'single': return singleTurret(a, b, c, d, e, g || 11, 1.1);
        case 'funnel': return funnel(a, b, c, d);
        case 'sfunnel': return straightFunnel(a, b, c, d);
        case 'cfunnel': return curvedFunnel(a, b, c, d);
        case 'mast': return mast(a, b, c, d || 4);
        case 'radar': return radar(a, b, c || 6, d || 4);
        case 'torp': return torpTube(a, b, c || 13);
        case 'line': return l(a, b, c, d, '#94a3b8', 0.9);
        default: return '';
      }
    };
    const details = portholes + deckLine + wake + rigging + boats;
    const profileSvg = (profile.add || []).map(featureSvg).join('');
    const sx = Math.min(1, Math.max(0.6, Number(profile.sx) || 1));
    // グラデーションIDは艦級・形状ごとに一意化する（同一ページで衝突させない）。
    legacySeq += 1;
    const gradId = `legacyHull-${String(classKey || layout).replace(/[^A-Za-z0-9_-]/g, '')}-${layout}-${legacySeq}`;
    const hullSvg = (shapes[layout] || shapes.aux)().replaceAll('fill="#475569"', `fill="url(#${gradId})"`);
    const scaled = sx === 1 ? hullSvg + details + profileSvg
      : `<g transform="translate(180 0) scale(${sx} 1) translate(-180 0)">${hullSvg}${details}${profileSvg}</g>`;
    const year = Number(opts.year) || 1935;
    return `<svg class="side-svg" viewBox="0 0 360 50" preserveAspectRatio="none" role="img" aria-label="艦艇側面図" data-legacy-silhouette="1" data-year="${year}" data-radar="0"><defs><linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5b7186"/><stop offset="0.55" stop-color="#475569"/><stop offset="1" stop-color="#2e3d4e"/></linearGradient></defs>${base}${scaled}</svg>`;
  }


  function buildShipListSvg(layout, st = {}, classKey = '') {
    layout = silhouetteLayoutFor(layout, classKey);
    const listDeg = Number(st.listDeg) || 0, absList = Math.abs(listDeg);
    const sinkY = (st.maxBuoyancy > 0 ? Math.max(0, Math.min(1, 1 - (st.remainingBuoyancy / st.maxBuoyancy))) : 0) * 9;
    const isCv = ['cv', 'cv_us', 'cvl', 'cve'].includes(layout);
    const isHeavy = ['bb', 'bb_us', 'bb_uk', 'bb_de', 'ca', 'ca_mogami', 'ca_furutaka', 'ca_us', 'ca_us_4t', 'ca_tone', 'cs', 'tanker', 'transport', 'lsv'].includes(layout);
    const isSub = ['ss', 'ss_midget'].includes(layout);
    const hullColor = absList >= 20 ? '#ff4d4f' : absList >= 12 ? '#faad14' : '#38bdf8';
    const crossHull = isSub
      ? `<circle cx="38" cy="33" r="6.5" fill="#334155" stroke="#cbd5e1" stroke-width="1"/><rect x="36" y="21" width="4" height="6" fill="#475569" stroke="#cbd5e1" stroke-width="0.8"/>`
      : isCv
        ? `<path d="M27,27 L29,34 L47,34 L49,27 Z" fill="#475569" stroke="#cbd5e1" stroke-width="0.9"/><rect x="22" y="24" width="32" height="3" fill="#64748b" stroke="#e2e8f0" stroke-width="0.8"/>`
        : isHeavy
          ? `<path d="M26,27 L29,34 L47,34 L50,27 Z" fill="#475569" stroke="#cbd5e1" stroke-width="0.9"/><rect x="31" y="23" width="14" height="4" fill="#64748b" stroke="#e2e8f0" stroke-width="0.8"/><polygon points="34,23 36,15 40,15 42,23" fill="#475569" stroke="#cbd5e1" stroke-width="0.8"/>`
          : `<path d="M29,28 L31,34 L45,34 L47,28 Z" fill="#475569" stroke="#cbd5e1" stroke-width="0.9"/><rect x="33" y="24" width="10" height="4" fill="#64748b" stroke="#e2e8f0" stroke-width="0.8"/>`;
    const listSvg = `<svg class="list-svg" viewBox="0 0 76 50"><line x1="38" y1="7" x2="38" y2="41" stroke="rgba(148,163,184,0.28)" stroke-width="0.8" stroke-dasharray="2 2"/><g transform="translate(0, ${sinkY.toFixed(1)}) rotate(${listDeg}, 38, 34)">${crossHull}</g><rect x="2" y="34" width="72" height="14" fill="rgba(14,116,144,0.22)"/><line x1="2" y1="34" x2="74" y2="34" stroke="#38bdf8" stroke-width="1"/><text x="38" y="46" text-anchor="middle" font-size="8.5" font-weight="bold" fill="${hullColor}">${listDeg === 0 ? '水平 0°' : `${listDeg > 0 ? '右' : '左'}${absList}°`}</text></svg>`;
    return listSvg;
  }

  function openShipDetailModal(fleet, ship, battleState) {
    const api = global.SolomonLogistics, shipApi = global.SolomonShips, airApi = global.SolomonAircraft;
    const playerSide = battleState.playerSide || 'JP';
    const isOwn = fleet?.owner === playerSide;
    // 艦詳細（区画・予備浮力・魚雷残数等）は自軍艦だけ。同盟艦も概況のみで
    // 開けない（戦略画面の同盟艦隊詳細と同基準。監査2027-01-01）
    if (!shipApi || !ship || !isOwn) return;
    const st = shipApi.getShipEffectiveStats(ship, battleState.factions?.[fleet.owner] || null);
    $('modal-ship-title').textContent = `${st.name}（${st.className} / ${api.ownerLabel(fleet.owner)}）`;
    const renderPart = (p) => {
      const [cls, tag] = p.hp <= 0 ? [' dead', '破壊'] : p.fire > 0 ? [' fire', `火災Lv${p.fire}`] : p.submerged ? [' flood', '水没'] : p.flood > 0 ? [' flood', `浸水Lv${p.flood}`] : p.hp < 100 ? [' warn', `${p.hp}%`] : ['', `${p.hp}%`];
      const sb = p.side === 'port' ? '<span class="side-tag port">左</span>' : p.side === 'starboard' ? '<span class="side-tag starboard">右</span>' : '';
      return `<div class="part-badge${cls}" title="装甲約${p.armor * 14}mm">${sb}${p.label} [${tag}]</div>`;
    };
    const byZP = (z, pos) => (ship.parts || []).filter((p) => (shipApi.PART_TYPES[p.type]?.zone || 'upper') === z && p.pos === pos).map(renderPart).join('') || '<div style="font-size:9px;color:#4e6d8c;text-align:center;">—</div>';
    const arm = st.armament, fmtGun = (tot, act, lbl, msg = '大傾斜射撃不能') => (!lbl || lbl === 'なし')? 'なし': tot > 0? (st.gunBlockedByList ? `<span class="warn-text">${msg}</span>` : `${lbl}（${act}/${tot}群稼働）`) : lbl;
    const airBd = airApi?.getAirStatusBreakdown ? airApi.getAirStatusBreakdown('ship', ship, fleet) : { cap: 0, loadedTotal: 0, readyTotal: 0 };

    $('modal-ship-body').innerHTML =
      `<div class="hull-diagram"><div class="diagram-axis"><span>◀ 艦尾（後部）</span><span>上部構造・兵装</span><span>艦首（前部） ▶</span></div><div class="zone-grid"><div class="zone-col"><div class="zone-col-label">後部</div>${byZP('upper', 'aft')}</div><div class="zone-col"><div class="zone-col-label">中部</div>${byZP('upper', 'mid')}</div><div class="zone-col"><div class="zone-col-label">前部</div>${byZP('upper', 'fore')}</div></div>` +
      `<div class="ship-silhouette-wrap">${buildShipDetailArt(st.role === 'CS' ? 'cs' : st.layout, ship, st.className || '', st, { year: battleState.eraYear, subDepth: fleet?.subDepth, dockedBaseId: fleet?.dockedBaseId || null })}${buildShipListSvg(st.role === 'CS' ? 'cs' : st.layout, st, ship.classKey || '')}</div><div class="hull-caption">予備浮力: <b>${st.remainingBuoyancy}/${st.maxBuoyancy}</b>（0で沈没）</div>` +
      `<div class="zone-grid"><div class="zone-col">${byZP('lower', 'aft')}</div><div class="zone-col">${byZP('lower', 'mid')}</div><div class="zone-col">${byZP('lower', 'fore')}</div></div></div>` +
      `<div class="spec-grid"><div><b>状態:</b> <span class="${st.severity >= 2 ? 'warn-text' : 'ok-text'}">${st.condition}</span></div><div><b>速力:</b> ${st.isSub ? `水上${st.maxKt}kt / 潜航${st.subCruiseKt}kt` : `${st.maxKt}kt`}</div>` +
      `<div><b>船体傾斜:</b> ${st.listDeg === 0 ? '0°' : `${st.listDeg > 0 ? '右' : '左'}${st.absList}°`}</div><div><b>電力/電池:</b> ${Math.round(st.powerRatio * 100)}%</div>` +
      `<div class="spec-full"><b>主砲:</b> ${fmtGun(st.totalMainGuns, st.activeMainGuns, arm.main)}</div><div class="spec-full"><b>高角砲・副砲:</b> ${fmtGun(st.totalSecGuns, st.activeSecGuns, arm.aaGun)}</div>` +
      `<div class="spec-full"><b>魚雷:</b> ${st.isSub ? `${arm.torp}（残${ship.torpCount ?? 0}本）` : fmtGun(st.totalTorps, st.activeTorps, arm.torp, '発射不能')}</div>` +
      `<div><b>対空:</b> ${st.aa} / <b>対潜:</b> ${st.asw} / <b>輸送:</b> ${st.cargo}</div><div class="spec-full"><b>搭載機:</b> ${airBd.cap > 0 ? `稼働 ${airBd.readyTotal}/${airBd.loadedTotal}機（上限${airBd.cap}）` : 'なし'}</div></div>` +
      (isOwn
        ? `<div style="margin-top:6px;"><b>損害管制（ダメコン）優先度${(battleState.currentTurn || 1) >= (battleState.maxTurn || 72) ? '（作戦終了後は変更不可）' : ''}:</b> ${[['balance', 'バランス'], ['fire', '消火優先'], ['flood', '止水優先'], ['repair', '応急修理優先']].map(([k, label]) => { const over = (battleState.currentTurn || 1) >= (battleState.maxTurn || 72); return `<button class="dc-btn" data-dc="${k}"${over ? ' disabled' : ''} style="margin:2px;padding:4px 8px;border-radius:6px;border:1px solid #38bdf8;background:${(ship.dcPriority || 'balance') === k ? '#0369a1' : 'transparent'};color:#e0f2fe;cursor:${over ? 'not-allowed' : 'pointer'};opacity:${over ? '0.5' : '1'};">${label}</button>`; }).join('')}<div style="font-size:10px;color:#8fb7d9;">優先した作業は速くなり、他は遅くなります。</div></div>`
        : '');
    if (isOwn) document.querySelectorAll('.dc-btn').forEach((btn) => btn.addEventListener('click', () => { if ((battleState.currentTurn || 1) >= (battleState.maxTurn || global.SolomonConstants.TACTICAL_MAX_TURN)) return; ship.dcPriority = btn.dataset.dc; openShipDetailModal(fleet, ship, battleState); }));
    $('ship-modal').classList.add('open'); cui.syncManagedModals?.();
  }

  const CATALOG_SUBTABS = {
    ships: [['all', 'すべて'], ['CV', '空母'], ['BB', '戦艦'], ['CA', '重巡'], ['CL', '軽巡'], ['DD', '駆逐'], ['SS', '潜水艦'], ['AUX', '水母・補助']],
    aircraft: [['all', 'すべて'], ['fighter', '戦闘機'], ['diveBomber', '艦爆'], ['torpedoBomber', '艦攻'], ['levelBomber', '陸攻・重爆'], ['recon', '偵察・飛行艇']],
    weapons: [['all', 'すべて'], ['armor', '戦車'], ['artillery', '野戦砲'], ['coastalArtillery', '沿岸砲'], ['antiAir', '高射砲'], ['infantryWeapon', '歩兵火器'], ['landingCraft', '舟艇・重機'], ['logistics', '輜重・輸送']]
  };

  // 開発済み・初期配備済み兵器のみ識別図譜に表示（未開発兵器は除外）
  function isDevelopedForCatalog(catKind, key, spec, ownerSide, gameState) {
    const eraYear = gameState?.eraYear || 1935;
    const fState = gameState?.factions?.[ownerSide] || null;
    const treeApi = global.SolomonTechTree;
    const build = spec?.build;

    // catalogYear は建造解禁年と掲載年がずれる既存艦（イーグル等）の識別図譜掲載年
    if ((spec?.catalogYear || build?.catalogYear || build?.minYear || 1935) > eraYear) return false;
    // 解禁判定は SolomonTechTree.isItemUnlocked に一本化。識別図譜は従来どおり
    // 陣営状態が無い場合は reqTech 未達とみなさない（strictReqTech: false）。
    if (treeApi?.isItemUnlocked) {
      const kind = catKind === 'ships' ? 'ship' : catKind === 'aircraft' ? 'air' : 'ground';
      if (!treeApi.isItemUnlocked(fState, ownerSide, kind, key, eraYear, { strictReqTech: false })) return false;
    }
    return true;
  }

  function renderCatalogModal(gameState) {
    const api = global.SolomonLogistics, shipApi = global.SolomonShips, airApi = global.SolomonAircraft;
    const groundTypes = global.SolomonGround?.GROUND_WEAPON_TYPES || api.GROUND_WEAPON_TYPES || {};
    const body = $('catalog-body'); if (!body || !shipApi || !airApi) return;
    const ps = gameState?.playerSide || 'JP';
    const allied = api.getAlliedOwners ? api.getAlliedOwners(ps) : [];
    // 敵タブは交戦中だけでなく敵対・中立の外国も含む（識別済みのみ表示されるため、
    // 開戦前に識別したソ連・蘭豪仏タイ装備も図譜で確認できる）
    const enemy = (api.ALL_FACTIONS || []).filter((o) => o !== ps && !allied.includes(o));
    const mode = ['own', 'ally', 'enemy'].includes(catalogState.sideMode) ? catalogState.sideMode : 'own';
    const isOwn = mode === 'own', isAlly = mode === 'ally', isFr = isOwn || isAlly;
    const cat = gameState?.intelCatalog?.[ps] || { ships: {}, aircraft: {}, weapons: {} }, roleDefs = shipApi.SHIP_ROLE_DEFS || {};

    const getMatchingOwners = (o) => {
      const list = Array.isArray(o?.owners) ? o.owners : (o?.owner === 'BOTH' ? api.ALL_FACTIONS : [o?.owner]);
      return isOwn ? list.filter((x) => x === ps) : isAlly ? list.filter((x) => allied.includes(x)) : list.filter((x) => enemy.includes(x));
    };

    const canShowEntry = (catKind, key, spec) => {
      const owners = getMatchingOwners(spec);
      if (!owners.length) return false;
      if (isFr) {
        return owners.some((ow) => isDevelopedForCatalog(catKind, key, spec, ow, gameState));
      }
      // 敵軍兵器は識別済み（lv >= 1）のもののみ表示し、未知の敵兵器は非表示。
      // 開戦前情報に将来艦級が残っていても、建造解禁年より前は図譜へ出さない。
      return (cat[catKind]?.[key]?.lv || 0) >= 1
        && (spec?.catalogYear || spec?.build?.catalogYear || spec?.build?.minYear || 1935) <= (gameState?.eraYear || 1935);
    };

    // 調達ラベルは陣営文脈で出し分ける: 自軍タブで他国の供与表示を出さず、敵タブでは供給元を伏せる
    const procLabel = (sp) => {
      const pr = sp?.procurement; if (!pr) return '';
      const owners = getMatchingOwners(sp);
      const procOwner = pr.owner || (owners.includes('CN') ? 'CN' : owners.includes('CCP') ? 'CCP' : null);
      if (!procOwner || !owners.includes(procOwner)) return '';
      const modeLabel = {domestic:'国内生産',import:'輸入購入',aid:'外国供与',capture:'鹵獲'}[pr.mode] || pr.mode;
      const supplier = isOwn || isAlly ? `（${pr.supplier || ''}）` : '（供給元不明）';
      return `<div class="spec-full" style="color:#fde68a;">調達: ${modeLabel}${supplier}</div>`;
    };
    const lvBadge = (lv) => isOwn
      ? `<span class="intel-pill lv3">自軍公式諸元</span>`
      : isAlly
        ? `<span class="intel-pill lv3" style="border-color:#4ade80;color:#bbf7d0;">同盟軍公式諸元</span>`
        : `<span class="intel-pill ${lv >= 2 ? `lv${lv}` : ''}">${['', 'Lv1 視認確認', 'Lv2 交戦・精密識別', 'Lv3 戦訓解明'][lv] || 'Lv1 視認確認'}</span>`;

    // 識別図譜の開示量（真値漏れ4〜6）: 敵lv1は帯、lv2は固定ハッシュの
    // 決定的誤差込み概数、lv3・自軍・同盟だけ正確値。図譜は累積知識のため
    // 誤差はターン・年代で引き直さず observer|分類|キー|項目 で固定する。
    const estNum = (catKind, key, field, value, lv) => {
      const v = Number(value) || 0;
      if (isFr || lv >= 3) return `${v}`;
      const noise = api.intelEstimateNoise
        ? api.intelEstimateNoise(key, ps, 1, `catalog:${catKind}:${field}`) : 0;
      // 小さい整数（8以下）は概数でも真値がほぼ割れるため帯表示にする。
      // 0は「なし」と断定せず「なし〜小」の幅で出す（監査2026-12-26）。
      if (v <= 8) {
        const est = v * (1 + noise * 0.5);
        return est < 0.5 ? 'なし〜小' : est < 2.5 ? '1〜3程度'
          : est < 5.5 ? '3〜6程度' : '6〜9程度';
      }
      const est = v * (1 + noise * 0.25);
      return `約${Math.max(0, Math.round(est))}`;
    };
    // lv1帯は固定ハッシュで隣帯へずれる場合がある（帯境界の真値漏れ防止）
    const bandShift = (key, field) => {
      const draw = api.intelEstimateDraw
        ? api.intelEstimateDraw(key, ps, 1, `catalogBand:${field}`) : 0.5;
      return draw < 0.125 ? -1 : draw > 0.875 ? 1 : 0;
    };
    const speedBand = (kt, key = '', field = 'speed') =>
      `約${Math.max(0, (Math.floor((Number(kt) || 0) / 10) + bandShift(key, field)) * 10)}kt台`;
    const airCapBand = (n, key = '') => {
      const bands = ['なし', '小', '中', '大'];
      const idx = !(n > 0) ? 0 : n >= 60 ? 3 : n >= 25 ? 2 : 1;
      return bands[Math.max(0, Math.min(3, idx + bandShift(key, 'airCap')))];
    };
    const rangeBand = (nm, key = '') =>
      `約${Math.max(0, (Math.round((Number(nm) || 0) / 100) + bandShift(key, 'range')) * 100)}nm級`;
    // lv2兵装文字列は口径級だけの推定表記にし、正確な門数・基数を出さない
    const estArm = (text, lv) => {
      if (isFr || lv >= 3) return text || 'なし';
      if (!text || /^(なし|未装備)/.test(String(text))) return 'なし〜小と推定';
      const cal = Math.max(0, ...[...String(text).replace(/（[^）]*）/g, '').matchAll(/(\d+(?:\.\d+)?)cm/g)]
        .map((m) => Number(m[1]) || 0));
      return cal > 0 ? `${Math.max(5, Math.floor(cal / 5) * 5)}cm級と推定（門数未確認）`
        : '装備ありと推定（詳細未確認）';
    };
    // 識別点ヒントの正確な口径・門数はlv3未満では伏せる
    const estHint = (text, lv) => (!text ? ''
      : (isFr || lv >= 3) ? text : String(text).replace(/\d+(?:\.\d+)?/g, '○').replace(/[一二三四五六七八九十]+(?=連装|段|基|門|挺)/g, '○'));
    const estTrait = (text, lv) => (!text ? '' : (isFr || lv >= 3) ? text
      : String(text).replace(/\d+(?:\.\d+)?/g, '○').replace(/[一二三四五六七八九十]+(?=連装|段|基|門|挺)/g, '○'));
    const ownerNames = (sp) => getMatchingOwners(sp).map((o) => api.ownerLabel?.(o) || o).join('・');
    const subTabs = CATALOG_SUBTABS[catalogState.category] || [];
    if (!subTabs.some(([k]) => k === catalogState.subFilter)) catalogState.subFilter = 'all';
    const subFilterHtml = `<div class="cat-subtabs">${subTabs.map(([rk, rl]) => `<button type="button" class="cat-subtab ${catalogState.subFilter === rk ? 'active' : ''}" data-cat-sub="${rk}">${rl}</button>`).join('')}</div>`;
    const sf = catalogState.subFilter;
    // 検索は生成前に絞り込む（全件の艦影・区画を生成してから捨てない）。
    const q = (catalogState.query || '').trim();
    // 未開示noteで検索できないよう、艦艇は表示条件（lv>=3）と揃える。
    const matchesQuery = (sp, extra = '', includeNote = true, includeTrait = true) => !q
      || `${sp?.name || ''} ${includeNote ? (sp?.note || '') : ''} ${includeTrait ? (sp?.traitLabel || '') : ''} ${extra}`.includes(q);

    let listHtml = '';
    if (catalogState.category === 'ships') {
      // 改装前後の時期艦級は両方掲載する。改装後が表示可能になった時点で
      // 改装前を消すと、改装を見送った艦・完了が遅い艦（山城・那智等）の
      // 実際の姿が識別図譜で確認できなくなるため（最上CL→CA・大和→信濃と同形）。
      listHtml = Object.keys(shipApi.SHIP_CLASSES || {}).filter((ck) => {
        const sc = shipApi.SHIP_CLASSES[ck];
        if (!canShowEntry('ships', ck, sc)) return false;
        return (sf === 'all' || (roleDefs[sc?.role]?.catalogGroup || 'AUX') === sf)
          && matchesQuery(sc, roleDefs[sc?.role]?.name || '', isFr || (cat.ships?.[ck]?.lv || 1) >= 3, isFr || (cat.ships?.[ck]?.lv || 1) >= 2);
      }).map((ck) => {
        const sc = shipApi.SHIP_CLASSES[ck], lay = sc.role === 'CS' ? 'cs' : (sc.layout || 'dd'), lv = isFr ? 3 : (cat.ships?.[ck]?.lv || 1), arm = sc.armament || {};
        // 案A: 自軍・同盟軍・敵Lv3だけ登録イラスト通常絵、敵Lv1・Lv2と
        // 未登録は現行SVG艦影（読み込み失敗時もSVGへ戻す）。
        const artHtml = buildCatalogEntryArt('ship', ck, sc.name, {
          allowArt: isFr || lv >= 3, year: gameState?.eraYear,
          artEraSwitchYear: sc.artEraSwitchYear,
          fallbackHtml: buildShipCatalogArt(lay, ck, sc.name, { year: gameState?.eraYear || 1935 })
        });
        return `<div class="cat-entry"><div class="cat-entry-head"><b>${sc.name}（${ownerNames(sc)}／${sc.role === 'LSV' && sc.owner !== 'JP' ? '揚陸艦' : (roleDefs[sc.role]?.name || sc.role)}／${(sc.catalogYear || sc.build?.catalogYear || sc.build?.minYear || 1935) <= 1935 ? '1935年以前掲載' : `${sc.catalogYear || sc.build?.catalogYear || sc.build?.minYear}年掲載`}）</b>${lvBadge(lv)}</div><div class="cat-sil-box">${artHtml}${(CLASS_SILHOUETTE_HINTS[ck] || SILHOUETTE_HINTS[silhouetteLayoutFor(lay, ck)]) ? `<div class="cat-sil-hint">${estHint(CLASS_SILHOUETTE_HINTS[ck] || SILHOUETTE_HINTS[silhouetteLayoutFor(lay, ck)], lv)}</div>` : ''}</div><div class="spec-grid">${lv >= 2 ? `<div><b>速力:</b> 経済${estNum('ships', ck, 'ecoKt', sc.ecoKt, lv)}/巡航${estNum('ships', ck, 'cruiseKt', sc.cruiseKt, lv)}/最大${estNum('ships', ck, 'maxKt', sc.maxKt, lv)}kt</div><div><b>搭載機:</b> ${estNum('ships', ck, 'airCap', sc.airCap, lv)}${lv >= 3 || isFr || sc.airCap > 8 ? '機' : ''}</div>` : `<div><b>最大速力:</b> ${speedBand(sc.maxKt, ck)}</div><div><b>搭載規模:</b> ${airCapBand(sc.airCap, ck)}</div>`}${lv >= 2 ? `<div><b>対空:</b> ${estNum('ships', ck, 'aa', sc.aa, lv)} / <b>対潜:</b> ${estNum('ships', ck, 'asw', shipApi.aswValueInYear ? shipApi.aswValueInYear(ck, gameState?.eraYear || 1935, []) : sc.asw, lv)}</div><div><b>輸送:</b> ${estNum('ships', ck, 'cargo', sc.cargo, lv)} / <b>水雷防御:</b> ${lv >= 3 || isFr ? `Lv${sc.torpedoDefense}` : `Lv${estNum('ships', ck, 'torpedoDefense', sc.torpedoDefense, lv)}`}</div>${ARMOR_PROFILES[ck] ? `<div class="spec-full"><b>装甲:</b> ${lv >= 3 ? ARMOR_PROFILES[ck] : '装甲あり（厚さは未確認）'}</div>` : '<div class="spec-full"><b>装甲:</b> 厚さは未確認</div>'}<div><b>砲撃力:</b> ${estNum('ships', ck, 'gunPower', sc.gunPower, lv)}</div><div><b>電探:</b> ${(() => { const rf = shipApi.radarFromYear ? shipApi.radarFromYear(ck, []) : null; const has = rf != null && rf <= (gameState?.eraYear || 1935); return lv >= 3 || isFr ? (has ? `水上${sc.surfaceRadarNm || 0}nm・対空${sc.airRadarNm || 0}nm` : 'なし') : (has ? '装備ありと推定' : 'なし〜小と推定'); })()}</div><div class="spec-full"><b>主砲:</b> ${estArm(arm.main, lv)}</div><div class="spec-full"><b>高角砲・副砲:</b> ${estArm(arm.aaGun, lv)} / <b>機銃:</b> ${estArm(arm.mg, lv)}</div><div class="spec-full"><b>魚雷:</b> ${estArm(arm.torp, lv)} / <b>爆雷:</b> ${estArm(arm.depthCharge, lv)}</div>` : ''}${lv >= 3 && sc.note ? `<div class="spec-full" style="color:#a5c4e0;">${sc.note}</div>` : ''}</div>${lv >= 2 ? (() => { const parts = shipApi.createShipParts ? shipApi.createShipParts(ck) : []; const byZP = (z, pos) => parts.filter((p) => (shipApi.PART_TYPES[p.type]?.zone || 'upper') === z && p.pos === pos).map((p) => `<div class="part-badge" title="${lv >= 3 ? `装甲約${p.armor * 14}mm` : '装甲の厚さは未確認'}">${p.side === 'port' ? '<span class="side-tag port">左</span>' : p.side === 'starboard' ? '<span class="side-tag starboard">右</span>' : ''}${(() => { let lab = p.label; if ((gameState?.eraYear || 1935) < 1941) lab = lab.replace(/(20|25|28)mm(連装|三連装|四連装)?(機銃群|対空機銃|機銃)?/g, '対空機銃'); if (lv < 3) lab = lab.replace(/\d+(?:\.\d+)?(cm|mm)?/g, '○').replace(/[一二三四五六七八九十]+(?=連装|段|基|門|挺)/g, '○'); return lab; })()} <span style="color:#8fb7d9;">${lv >= 3 ? `装甲約${p.armor * 14}mm` : `装甲区分:${p.armor >= 10 ? '厚' : p.armor >= 5 ? '中' : '薄'}`}</span></div>`).join('') || '<div style="font-size:9px;color:#4e6d8c;text-align:center;">—</div>'; return `<div class="hull-diagram" style="margin-top:4px;"><div class="diagram-axis"><span>◀ 艦尾（後部）</span><span>上部構造・兵装</span><span>艦首（前部） ▶</span></div><div class="zone-grid"><div class="zone-col"><div class="zone-col-label">後部</div>${byZP('upper', 'aft')}</div><div class="zone-col"><div class="zone-col-label">中部</div>${byZP('upper', 'mid')}</div><div class="zone-col"><div class="zone-col-label">前部</div>${byZP('upper', 'fore')}</div></div><div class="zone-grid"><div class="zone-col">${byZP('lower', 'aft')}</div><div class="zone-col">${byZP('lower', 'mid')}</div><div class="zone-col">${byZP('lower', 'fore')}</div></div></div>`; })() : ''}</div>`;
      }).join('');
    } else if (catalogState.category === 'aircraft') {
      listHtml = Object.entries(airApi.AIRCRAFT_TYPES || {}).filter(([ak, sp]) => canShowEntry('aircraft', ak, sp) && (sf === 'all' || sp.category === sf) && matchesQuery(sp, '', isFr || (cat.aircraft?.[ak]?.lv || 1) >= 3, isFr || (cat.aircraft?.[ak]?.lv || 1) >= 2)).map(([ak, sp]) => {
        const lv = isFr ? 3 : (cat.aircraft?.[ak]?.lv || 1);
        const artHtml = buildCatalogEntryArt('air', ak, sp.name, { allowArt: isFr || lv >= 3, year: gameState?.eraYear, artEraSwitchYear: sp.artEraSwitchYear });
        return `<div class="cat-entry"><div class="cat-entry-head"><b>${sp.name}（${ownerNames(sp)}）</b>${lvBadge(lv)}</div>${artHtml}<div class="cat-sil-hint">${lv >= 2 ? estTrait(sp.traitLabel || '', lv) : ''}</div>${procLabel(sp)}<div class="spec-grid">${lv >= 2 ? `<div><b>速度:</b> ${estNum('aircraft', ak, 'speedKt', sp.speedKt, lv)}kt</div><div><b>行動半径:</b> ${estNum('aircraft', ak, 'rangeNm', sp.rangeNm, lv)}nm</div>` : `<div><b>速度:</b> ${speedBand(sp.speedKt, ak)}</div><div><b>行動半径:</b> ${rangeBand(sp.rangeNm, ak)}</div>`}${lv >= 2 ? `<div><b>空戦:</b> ${estNum('aircraft', ak, 'airCombat', sp.airCombat, lv)} / <b>防御:</b> ${estNum('aircraft', ak, 'defense', sp.defense, lv)}</div><div><b>攻撃:</b> ${estNum('aircraft', ak, 'bombPower', sp.bombPower, lv)} / <b>貫通:</b> ${estNum('aircraft', ak, 'penetration', sp.penetration, lv)}</div><div><b>索敵:</b> ${estNum('aircraft', ak, 'reconPower', sp.reconPower, lv)}（幅${estNum('aircraft', ak, 'reconWidthNm', sp.reconWidthNm, lv)}nm）</div><div><b>対艦命中:</b> ${lv >= 3 || isFr ? `${Math.round((sp.antiShipHit || 0) * 100)}%` : (() => { const n = api.intelEstimateNoise ? api.intelEstimateNoise(ak, ps, 1, 'catalog:aircraft:antiShipHit') : 0; const est = (sp.antiShipHit || 0) * (1 + n * 0.25); return est < 0.10 ? '低めと推定' : est < 0.20 ? '中程度と推定' : est < 0.35 ? '高めと推定' : '非常に高いと推定'; })()}</div>` : ''}</div></div>`;
      }).join('');
    } else {
      listHtml = Object.entries(groundTypes).filter(([wk, sp]) => canShowEntry('weapons', wk, sp) && (sf === 'all' || (sf === 'landingCraft' ? ['landingCraft', 'heavyMachinery'].includes(sp.category) : sp.category === sf)) && matchesQuery(sp, '', isFr || (cat.weapons?.[wk]?.lv || 1) >= 3, isFr || (cat.weapons?.[wk]?.lv || 1) >= 2)).map(([wk, sp]) => {
        const lv = isFr ? 3 : (cat.weapons?.[wk]?.lv || 1);
        const specBits = [['対人火力', sp.softAttack], ['対装甲火力', sp.hardAttack], ['防御', sp.defense], ['装甲', sp.armor], ['対空', sp.airAttack], ['沿岸火力', sp.coastalAttack], ['設営力', sp.buildPower], ['重量', sp.cargoWeight]].filter(([, v]) => v != null).map(([k, v]) => `<div><b>${k}:</b> ${estNum('weapons', wk, k, v, lv)}</div>`).join('');
        const artHtml = buildCatalogEntryArt('ground', wk, sp.name, { allowArt: isFr || lv >= 3, year: gameState?.eraYear, artEraSwitchYear: sp.artEraSwitchYear });
        return `<div class="cat-entry"><div class="cat-entry-head"><b>${sp.name}（${ownerNames(sp)}）</b>${lvBadge(lv)}</div>${artHtml}<div class="spec-grid">${lv >= 2 ? specBits : ''}${procLabel(sp)}${lv >= 3 ? `<div class="spec-full" style="color:#a5c4e0;">${sp.note || ''}</div>` : ''}</div></div>`;
      }).join('');
    }

    const emptyMsg = isFr
      ? 'この分類で開発済み・配備済みの兵器はありません（開発完了後に掲載されます）。'
      : 'この分類で識別済みの敵兵器はありません（偵察・交戦での識別後に掲載されます）。';

    body.innerHTML = `<div class="cat-sticky-nav"><div style="padding:4px 2px;"><input id="cat-search" type="search" placeholder="名称で検索（例: 大和、零戦）" value="${q.replace(/"/g, '&quot;')}" style="width:100%;background:#0f263d;border:1px solid #356d9c;color:#e2f2ff;border-radius:4px;padding:6px 8px;font-size:12px;"></div>` + `<div class="cat-tabs"><button type="button" class="cat-tab ${isOwn ? 'active' : ''}" data-cat-side="own">自軍（${api.ownerLabel(ps)}）</button><button type="button" class="cat-tab ally-tab ${isAlly ? 'active' : ''}" data-cat-side="ally">同盟軍</button><button type="button" class="cat-tab enemy-tab ${mode === 'enemy' ? 'active' : ''}" data-cat-side="enemy">敵軍（識別済）</button></div>` +
      (catalogState.category === 'ships'
        ? `<div style="font-size:10px;color:#8fb7d9;padding:0 2px 4px;">登録イラストがある艦艇は通常絵を表示します（年代で塗装が変わるものは現在の年の姿になります）。未登録・敵Lv1・Lv2の艦影は${Number.isInteger(gameState?.eraYear) ? gameState.eraYear : 1935}年時点の姿です（電探などの装備は年代で変わります）。</div>` : '')
      + `<div class="cat-tabs"><button type="button" class="cat-tab ${catalogState.category === 'ships' ? 'active' : ''}" data-cat-grp="ships">艦艇・潜水艦</button><button type="button" class="cat-tab ${catalogState.category === 'aircraft' ? 'active' : ''}" data-cat-grp="aircraft">航空機</button><button type="button" class="cat-tab ${catalogState.category === 'weapons' ? 'active' : ''}" data-cat-grp="weapons">陸上兵器</button></div>${subFilterHtml}</div>${listHtml || `<div style="padding:14px;text-align:center;color:#8fb7d9;font-size:10.5px;">${emptyMsg}</div>`}`;
    const searchEl = $('cat-search');
    if (searchEl) { let composing = false; searchEl.addEventListener('compositionstart', () => { composing = true; }); searchEl.addEventListener('compositionend', () => { composing = false; searchEl.dispatchEvent(new Event('input')); }); searchEl.oninput = () => { if (composing) return; catalogState.query = searchEl.value; const pos = searchEl.selectionStart; renderCatalogModal(gameState); const el2 = $('cat-search'); if (el2) { el2.focus(); el2.setSelectionRange(pos, pos); } }; }
    bindAll(body, 'data-cat-side', (v) => { catalogState.sideMode = v; renderCatalogModal(gameState); });
    bindAll(body, 'data-cat-grp', (v) => { catalogState.category = v; catalogState.subFilter = 'all'; renderCatalogModal(gameState); });
    bindAll(body, 'data-cat-sub', (v) => { catalogState.subFilter = v; renderCatalogModal(gameState); });
    $('catalog-modal').classList.add('open'); cui.syncManagedModals?.();
  }

  function openOutcomeModal(battleState, isFinal, isStrategicCampaignBattle, onReturnStrategic) {
    const api = global.SolomonLogistics;
    if (!$('outcome-modal') || !api.evaluateScenarioOutcome) return;
    const res = api.evaluateScenarioOutcome(battleState, { isFinal });
    // 改竄セーブ対策（表示側）: 参加陣営は実在陣営の重複なし一覧へ絞り、
    // 集計キー（AXIS/ALLIES）混入による二重計上と異常値表示を防ぐ。
    const safeNum = (v) => (Number.isFinite(v) ? v : 0);
    const cleanOwners = (owners) => (Array.isArray(owners)
      ? [...new Set(owners.filter((o) => (api.ALL_FACTIONS || []).includes(o)))] : []);
    const sideAOwners = cleanOwners(res.sideAOwners), sideBOwners = cleanOwners(res.sideBOwners);
    const mergeStats = (owners, fallback) => {
      if (!owners.length) return fallback;
      const out = { sunk: [], heavyDamaged: [], withdrawn: [], active: [], basePts: 0, shipLossPts: 0, airLossPts: 0, airLostCount: 0, groundLossPts: 0, groundLostMen: 0, missionPts: 0, reinforcementPts: 0, runwayPts: 0, landingPenaltyPts: 0 };
      owners.forEach((o) => {
        const st = res.stats[o]; if (!st) return;
        ['sunk', 'heavyDamaged', 'withdrawn', 'active'].forEach((k) => out[k].push(...(Array.isArray(st[k]) ? st[k] : [])));
        ['basePts', 'shipLossPts', 'airLossPts', 'airLostCount', 'groundLossPts', 'groundLostMen', 'missionPts', 'reinforcementPts', 'runwayPts', 'landingPenaltyPts']
          .forEach((k) => { out[k] += safeNum(st[k]); });
      });
      return out;
    };
    const axis = mergeStats(sideAOwners, res.stats.AXIS || res.stats.JP), allies = mergeStats(sideBOwners, res.stats.ALLIES || res.stats.US);
    const sideName = (owners, fb) => owners.length ? owners.map((o) => api.ownerLabel?.(o) || '他国').join('・') : fb;
    const netA = sideAOwners.length ? res.sideANet : res.axisNet, netB = sideBOwners.length ? res.sideBNet : res.alliesNet;
    const esc = global.escapeHtmlCommon
      || ((v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
    const fmt = (arr) => (Array.isArray(arr) && arr.length ? arr.map((x) => esc(x)).join('・') : 'なし');
    const pt1 = (v) => Math.round(safeNum(v) * 10) / 10;
    // 正確表示は自軍参加側だけ。参加陣営一覧が無いソロモン判定では
    // 日本側・米側本人だけを自軍とし、同盟のみ・中立・未知の視点では
    // どちらの陣営も自軍扱いしない（監査2027-01-01）。
    const playerSide = battleState?.playerSide || 'JP';
    const isOwnSideOf = (owners, cls) => (owners.length
      ? owners.includes(playerSide)
      : playerSide === (cls === 'owner-jp' ? 'JP' : 'US'));
    // 最終判定の切り分け（真値漏れ是正第2段階2027-01-01）: 短編の最終
    // 画面だけ敵側の正確表示を可とし、戦略画面へ帰還する海戦では最終
    // 画面でも敵側を集約・概数にする（帰還後の作戦へ真値を持ち込まない）。
    const enemyExactFinal = isFinal && !isStrategicCampaignBattle;
    const approxShipsText = (n) => !(n > 0) ? 'なし（推定）' : n <= 3 ? '数隻（推定）' : n <= 6 ? '5隻前後（推定）' : '多数（推定）';
    const approxNetText = (v) => `約${Math.round(safeNum(v) / 50) * 50}pt（推定）`;
    const safeTurn = Number.isFinite(battleState?.currentTurn) ? Math.max(1, Math.floor(battleState.currentTurn)) : 1;
    const safeMaxTurn = Number.isFinite(battleState?.maxTurn) && battleState.maxTurn > 0
      ? Math.floor(battleState.maxTurn) : global.SolomonConstants.TACTICAL_MAX_TURN;
    $('outcome-modal-title').textContent = isFinal ? '【作戦終了】戦果・勝敗判定' : `現時点の戦果・損耗状況（T${safeTurn}/${safeMaxTurn}）`;
    $('outcome-modal-body').innerHTML =
      `<div class="cat-entry" style="border-color:#ffd166;background:rgba(32,24,6,0.88);text-align:center;"><div style="font-size:10.5px;color:#ffd599;">${isFinal ? '最終総合評価' : '現況評価（72時間経過で最終判定）'}</div><div style="font-size:15px;font-weight:bold;color:#fff3c4;margin:4px 0;">${isFinal ? esc(res.verdict) : '作戦中（最終判定は作戦期間終了後）'}</div>` +
      `<div style="font-size:10.5px;color:#cbe6ff;">戦果指数: ${isFinal ? (() => { const netText = (net, isOwn) => enemyExactFinal || isOwn ? `${pt1(net)}pt` : approxNetText(net); return `<b class="owner-jp">${sideName(sideAOwners, '枢軸陣営')} ${netText(netA, isOwnSideOf(sideAOwners, 'owner-jp'))}</b> ／ <b class="owner-us">${sideName(sideBOwners, '連合陣営')} ${netText(netB, isOwnSideOf(sideBOwners, 'owner-us'))}</b>`; })() : '作戦中は推定のみ（正確な指数は作戦終了後に判明）'}${res.hasTheaterBases ? ` ｜ ヘンダーソン支配: <b>${esc(api.ownerLabel(res.hendersonOwner))}</b>` : ' ｜ 外洋遭遇戦'}</div>` +
      (enemyExactFinal ? `<div style="font-size:9.5px;color:#9bc5e8;margin-top:3px;">短編シナリオの講評として、作戦終了後に限り両軍の正確な損耗内訳を表示します。</div>` : '') +
      (res.hasTheaterBases ? `<div style="font-size:9.5px;color:#9bc5e8;margin-top:3px;">指数＝拠点点−艦艇・航空機・地上部隊の損失点＋任務点（増援揚陸・滑走路被害）−揚陸失敗減点（終了時のみ、揚陸できなかった割合に応じて最大10pt。本シナリオでは日本側のみで、米側に揚陸任務はありません）。指数差±55で戦術的勝敗、±140で決定的勝敗。</div>` : '') +
      `${isStrategicCampaignBattle ? `<div style="margin-top:8px;"><button type="button" class="recon-launch-btn" style="width:100%;padding:8px;font-size:11.5px;background:#8c5308;border-color:#ffd166;" id="btn-outcome-return-strat">戦果を確定して戦略司令部へ帰還する ▶</button></div>` : ''}` +
      `${isFinal && !isStrategicCampaignBattle ? `<div style="margin-top:8px;"><button type="button" class="recon-launch-btn" style="width:100%;padding:8px;font-size:11.5px;" id="btn-outcome-replay">もう一度プレイ ▶</button></div>` : ''}</div>` +
      [[sideName(sideAOwners, '枢軸陣営（日・伊・独・満・タイ）'), 'owner-jp', netA, axis, sideAOwners], [sideName(sideBOwners, '連合陣営（米・英・蘭・豪・仏・中・中共）'), 'owner-us', netB, allies, sideBOwners]].map(([lbl, cls, net, st, owners]) => {
        const isOwnSide = isOwnSideOf(owners, cls);
        if (!isFinal && !isOwnSide) return `<div class="cat-entry"><div class="cat-entry-head"><b class="${cls}">${lbl}</b><span>作戦中は推定のみ</span></div><div class="spec-grid"><div class="spec-full">自軍以外の正確な損耗・稼働隻数は作戦終了後に判明します。</div></div></div>`;
        if (isFinal && !enemyExactFinal && !isOwnSide) return `<div class="cat-entry"><div class="cat-entry-head"><b class="${cls}">${lbl} 戦力・損耗内訳（推定）</b><span>戦果指数 ${approxNetText(net)}</span></div><div class="spec-grid"><div><b>撃沈喪失:</b> ${approxShipsText(st.sunk.length)}</div><div><b>大破・航行困難:</b> ${approxShipsText(st.heavyDamaged.length)}</div><div class="spec-full">戦略画面へ帰還するため、自軍以外の艦名・正確な損耗は表示しません（同盟のみの損害は概況）。詳細は作戦報告の推定集計を参照してください。</div></div></div>`;
        // 作戦中は任務点合計・滑走路被害点・揚陸失敗減点を伏せる（敵飛行場の被害率が正確に逆算できる真値漏れ防止。減点自体も終了時にのみ付く）。
        // 増援揚陸点は自軍実績のため表示可。最終判定でのみ全内訳を表示する。
        const airLost = Math.max(0, Math.round(safeNum(st.airLostCount)));
        const groundLost = Math.max(0, Math.round(safeNum(st.groundLostMen)));
        const breakdown = res.hasTheaterBases
          ? (isFinal && (enemyExactFinal || isOwnSide)
            ? `<div class="spec-full"><b>指数内訳:</b> 拠点 ${pt1(st.basePts)}pt − 艦艇損失 ${pt1(st.shipLossPts)}pt（大破は45%評価） − 航空機損失 ${pt1(st.airLossPts)}pt（約${airLost}機、修理中・損傷機は半分評価） − 地上損失 ${pt1(st.groundLossPts)}pt（約${groundLost.toLocaleString()}名） ＋ 任務 ${pt1(st.missionPts)}pt（増援揚陸 ${pt1(st.reinforcementPts)}pt・滑走路被害 ${pt1(st.runwayPts)}pt） − 揚陸失敗減点 ${pt1(st.landingPenaltyPts)}pt</div>`
            : `<div class="spec-full"><b>自軍内訳:</b> 拠点 ${pt1(st.basePts)}pt − 艦艇損失 ${pt1(st.shipLossPts)}pt（大破は45%評価） − 航空機損失 ${pt1(st.airLossPts)}pt（約${airLost}機、修理中・損傷機は半分評価） − 地上損失 ${pt1(st.groundLossPts)}pt（約${groundLost.toLocaleString()}名） ＋ 増援揚陸 ${pt1(st.reinforcementPts)}pt（${cls === 'owner-jp' ? '滑走路被害の任務点と揚陸失敗減点は作戦終了後に判明' : '滑走路被害の任務点は作戦終了後に判明。米側に揚陸失敗減点はありません'}）</div>`)
          : '';
        return `<div class="cat-entry"><div class="cat-entry-head"><b class="${cls}">${lbl} 戦力・損耗内訳</b><span>${isFinal ? `戦果指数 ${pt1(net)}pt` : '自軍の実績'}</span></div><div class="spec-grid"><div><b>撃沈喪失:</b> ${st.sunk.length}隻</div><div><b>大破・航行困難:</b> ${st.heavyDamaged.length}隻</div><div><b>戦域離脱・生還:</b> ${st.withdrawn.length}隻</div><div><b>戦域内稼働:</b> ${st.active.length}隻</div>${breakdown}<div class="spec-full"><b>撃沈艦:</b> ${fmt(st.sunk)}</div><div class="spec-full"><b>戦域離脱（生還艦）:</b> ${fmt(st.withdrawn)}</div></div></div>`;
      }).join('');
    if ($('btn-outcome-return-strat') && onReturnStrategic) $('btn-outcome-return-strat').onclick = onReturnStrategic;
    if ($('btn-outcome-replay')) $('btn-outcome-replay').onclick = async () => {
      if (!await global.confirmDialog?.('最初からもう一度プレイしますか？現在の戦闘の途中保存は削除されます。')) return;
      const setRes = cui.sessionStorageSet?.('pacificwar_short_scenario_start', '1');
      if (setRes && !setRes.ok) {
        await global.noticeDialog?.(`新しい戦闘を開始できませんでした。${setRes.reason}`);
        return;
      }
      global.__pwsTacticalSaveToken = null; // 途中保存で終了済み戦闘を復活させない
      await cui.removeStoredPayload?.('pacificwar_tactical_handoff');
      global.location.href = './index.html';
    };
    $('outcome-modal').classList.add('open'); cui.syncManagedModals?.();
  }

  function openFleetSplitModal(fleet, battleState, addLog, selectFleet) {
    const shipApi = global.SolomonShips;
    const alive = (fleet?.ships || []).filter((sh) => !sh.sunk);
    if (alive.length < 2 || !shipApi) return;
    const fState = battleState.factions?.[fleet.owner] || null;
    $('split-modal-title').textContent = `${fleet.short} - 艦隊分離（分遣隊編制）`;
    $('split-modal-body').innerHTML = `<div style="margin-bottom:6px;color:#b7d2eb;font-size:10.5px;">分遣隊へ編入する艦艇を選択してください（本隊にも最低1隻残す必要があります）。</div>` +
      alive.map((sh, idx) => { const st = shipApi.getShipEffectiveStats(sh, fState); const sc = shipApi.SHIP_CLASSES?.[sh.classKey]; const riverine = sc?.riverine ? ` <span style="color:#7dd3fc;font-size:9.5px;">[河川艦艇・沿岸${window.SolomonLogistics.shipCoastalMaxNm(sc)}nm]</span>` : ''; return `<label class="split-check-row"><span><input type="checkbox" class="split-ship-cb" value="${idx}"> <b>${escHtml(st.name)}</b> <span style="font-size:9.5px;color:#8fb7d9;">(${escHtml(st.className)} / ${st.maxKt}kt)</span>${riverine}</span><span class="${st.severity >= 2 ? 'warn-text' : 'ok-text'}" style="font-size:10px;">${st.condition}</span></label>`; }).join('') +
      ((fleet.troopLoad || []).length ? `<div style="margin:8px 0 4px;color:#b7d2eb;font-size:10.5px;">分遣隊へ移す積載部隊（貨物・機材は隻数比で按分）:</div>` + fleet.troopLoad.map((u) => `<label class="split-check-row"><span><input type="checkbox" class="split-troop-cb" value="${escHtml(u.id)}"> <b>${escHtml(u.name)}</b> <span style="font-size:9.5px;color:#8fb7d9;">(${u.manpower}名)</span></span></label>`).join('') : '') +
      `<div class="recon-row" style="margin-top:8px;"><button type="button" class="recon-launch-btn" id="exec-fleet-split"${(battleState.currentTurn || 1) >= (battleState.maxTurn || 72) || fleet.withdrawDest ? ' disabled' : ''}>選択した艦艇を分遣隊として分離${fleet.withdrawDest ? '（帰投中不可）' : (battleState.currentTurn || 1) >= (battleState.maxTurn || 72) ? '（作戦終了）' : ''}</button></div>`;
    $('exec-fleet-split').onclick = () => {
      if ((battleState.currentTurn || 1) >= (battleState.maxTurn || global.SolomonConstants.TACTICAL_MAX_TURN) || fleet.withdrawDest) return;
      const checked = Array.from($('split-modal-body').querySelectorAll('.split-ship-cb:checked')).map((el) => Number(el.value));
      const troopIds = Array.from($('split-modal-body').querySelectorAll('.split-troop-cb:checked')).map((el) => el.value);
      const res = shipApi.splitFleet(fleet, checked, battleState, (fleet.troopLoad || []).length ? { troopIds } : null);
      if (!res.ok) return addLog(`【警告】艦隊分離不可: ${res.reason}`);
      $('split-modal').classList.remove('open'); cui.syncManagedModals?.();
      addLog(`【艦隊分離】${fleet.short}から「${res.newFleet.name}」（${res.detachedNames.join('・')}）を分派しました。`);
      selectFleet(res.newFleet);
    };
    $('split-modal').classList.add('open'); cui.syncManagedModals?.();
  }

  global.SolomonTacticalUI = {
    buildSideSilhouetteOnly,
    buildShipArt,
    buildShipCatalogArt,
    buildCatalogEntryArt,
    buildShipDetailArt,
    buildShipListSvg,
    isShipOnFire,
    assessShipDamage,
    buildLegacySilhouette,
    silhouetteLayoutFor,
    openShipDetailModal,
    renderCatalogModal,
    openOutcomeModal,
    openFleetSplitModal
  };
})(window);