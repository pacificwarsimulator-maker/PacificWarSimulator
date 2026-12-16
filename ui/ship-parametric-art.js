// 艦影パラメータ駆動描画エンジン（識別図譜・艦艇詳細共通）。
//
// 2026-12-16決定: 生成ドット絵は鳳翔では成功したが、高雄型で砲塔の数・高さ・
// 向き、煙突の太さ、艦橋形状など細部の正確さに限界があったため、全艦影を
// パラメータ駆動へ切り替えた。艦級ごとのパラメータ（船体長・乾舷・飛行甲板・
// 艦橋・煙突・マスト・主砲塔の基数/配置/高さ/向き・副砲/高角砲・魚雷・
// 射出機/クレーン・ケースメート砲等）から右舷側面図（艦首右）をSVGで描く。
//
// パラメータの決め方:
//  1. layout（艦種形状）と艦級データ（兵装文字列・浮力・対空・搭載機・
//     魚雷・電探・建造解禁年）から自動導出する（全艦級に適用）。
//  2. 主要艦級は PARAM_OVERRIDES で個別に正確化する（鳳翔・高雄型ほか）。
// 標準仕様: 背景暗色無地、艦は明るい軍艦色、艦底の赤は水面下に隠し
// 水線に薄い帯のみ、甲板上航空機なし、文字・ラベル・国旗なし、消火放水なし。
// 火災表現は炎・煙オーバーレイで、艦艇詳細で火災発生中のみ重ねる。
// 詳細・追加手順は docs/ship-pixel-art.md。
(function (global) {
  'use strict';

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number(v) || 0));
  const esc = (t) => String(t || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;')
    .replace(/</g, '&lt;').replace(/>/g, '&gt;');
  // 艦級キーから決定的な疑似乱数（質感のドット模様・舷窓間隔の個体差用）。
  function seedOf(key) {
    let h = 2166136261;
    const s = String(key || 'unknown');
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h ^= h >>> 13; return ((h >>> 0) % 10000) / 10000; };
  }

  // 主要艦級の個別パラメータ（考証済み）。導出値へ上書きする。
  // turrets: [前部基数, 後部基数] / heights: 前部・後部の高さ段（背負い式）
  const PARAM_OVERRIDES = {
    // 鳳翔: 平甲板・島型艦橋なし・右舷3本倒伏煙突・甲板下艦橋・主檣1本・
    // 14cm単装砲4門ケースメート式（艦首側2・艦尾側2）、全長168.25m
    hosho_cv: { len: 0.82, freeboard: 24, deckRatio: 0.94, bridge: 'underdeck', funnels: 3, funnelStyle: 'folded', funnelW: 34, masts: 1, casemates: [2, 2], hangar: 'closed' },
    ryujo_cv: { len: 0.86, deckRatio: 0.92, bridge: 'underdeck', funnels: 2, funnelStyle: 'side', masts: 1 },
    ryujo_1935_cv: { len: 0.85, deckRatio: 0.9, bridge: 'underdeck', funnels: 2, funnelStyle: 'side', masts: 1 },
    akagi_cv: { len: 0.99, bridge: 'island', islandX: 0.6, islandW: 28, islandH: 26, funnels: 1, funnelStyle: 'side', casemates: [3, 3] },
    akagi_3deck_cv: { len: 0.99, bridge: 'none', deckLevels: 3, funnels: 2, funnelStyle: 'side', turrets: [1, 0], barrels: 2 },
    kaga_cv: { len: 0.98, bridge: 'island', islandX: 0.63, islandW: 30, islandH: 28, funnels: 1, funnelStyle: 'side', casemates: [5, 5] },
    kaga_3deck_cv: { len: 0.98, bridge: 'none', deckLevels: 3, funnels: 2, funnelStyle: 'side', turrets: [1, 0], barrels: 2 },
    shokaku_cv: { len: 0.98, bridge: 'island', islandX: 0.63, islandW: 30, islandH: 28, funnels: 1, funnelStyle: 'side' },
    soryu_cv: { len: 0.94, bridge: 'island', islandX: 0.6, islandW: 28, islandH: 26, funnels: 1, funnelStyle: 'side' },
    hiyo_cv: { len: 0.95, bridge: 'island', islandX: 0.58, islandW: 30, islandH: 27, funnels: 1, funnelStyle: 'side' },
    zuiho_cvl: { len: 0.9, bridge: 'island', islandX: 0.6, islandW: 26, islandH: 24, funnels: 1, funnelStyle: 'side' },
    chitose_cvl: { len: 0.92, bridge: 'underdeck', funnels: 1, funnelStyle: 'side', masts: 1 },
    ryuho_cvl: { len: 0.9, bridge: 'underdeck', funnels: 1, funnelStyle: 'side', masts: 1 },
    taiyo_cve: { bridge: 'underdeck', funnels: 1, funnelStyle: 'side', masts: 1 },
    kaiyo_cve: { bridge: 'underdeck', funnels: 1, funnelStyle: 'side', masts: 1 },
    shinyo_cve: { bridge: 'underdeck', funnels: 1, funnelStyle: 'side', masts: 1 },
    unyo_cve: { bridge: 'underdeck', funnels: 1, funnelStyle: 'side', masts: 1 },
    chuyo_cve: { bridge: 'underdeck', funnels: 1, funnelStyle: 'side', masts: 1 },
    uk_unicorn_cv: { len: 0.9, bridge: 'island', islandX: 0.56, islandW: 34, islandH: 30, funnels: 1, funnelStyle: 'island' },
    super_yamato_bb: { len: 1.0, turrets: [2, 1], heights: [[0, 1], [0]], barrels: 2, funnels: 1, funnelW: 28, bridge: 'pagoda', bridgeH: 70 },
    ise_hybrid_bb: { len: 0.95, turrets: [2, 0], heights: [[0, 1], []], funnels: 2, bridge: 'pagoda', bridgeH: 68, aftDeck: true, catapult: true },
    montana_bb: { len: 1.0, turrets: [2, 2], heights: [[0, 1], [1, 0]], barrels: 3, funnels: 2, bridge: 'tower', bridgeW: 46, bridgeH: 52 },
    arkansas_bb: { turrets: [2, 2], midTurrets: 2, heights: [[0, 1], [1, 0]], barrels: 2, funnels: 2, bridge: 'tower' },
    wyoming_bb: { turrets: [2, 2], midTurrets: 2, heights: [[0, 1], [1, 0]], barrels: 2, funnels: 2, bridge: 'tower' },
    taiho_cv: { len: 0.98, bridge: 'island', islandX: 0.6, islandW: 32, islandH: 30, funnels: 1, funnelStyle: 'island', armoredDeck: true },
    shinano_cv: { len: 1.0, freeboard: 28, bridge: 'island', islandX: 0.58, islandW: 34, islandH: 32, funnels: 1, funnelStyle: 'island', armoredDeck: true },
    unryu_cv: { len: 0.94, bridge: 'island', islandX: 0.6, islandW: 28, islandH: 26, funnels: 1, funnelStyle: 'side' },
    // 高雄型: 20.3cm連装5基（前3: 1番低・2番背負い高・3番艦橋直前、後2）、
    // 煙突2本（前部やや太い）、艦橋は大きく前方寄りだが檣楼状でない、全長203.76m
    takao_ca: { len: 0.97, freeboard: 24, turrets: [3, 2], heights: [[0, 1, 0], [1, 0]], barrels: 2, funnels: 2, funnelWidths: [26, 21], funnelStyle: 'curved1', bridge: 'castle', bridgeX: 0.58, bridgeW: 64, bridgeH: 48, catapult: true, torp: true },
    takao_early_ca: { len: 0.97, freeboard: 24, turrets: [3, 2], heights: [[0, 1, 0], [1, 0]], barrels: 2, funnels: 2, funnelWidths: [26, 21], funnelStyle: 'curved1', bridge: 'castle', bridgeX: 0.58, bridgeW: 64, bridgeH: 48, catapult: true, torp: true },
    myoko_ca: { len: 0.96, turrets: [3, 2], heights: [[0, 1, 0], [1, 0]], funnels: 2, funnelStyle: 'curved1', bridge: 'castle', bridgeX: 0.57 },
    myoko_1935_ca: { len: 0.96, turrets: [3, 2], heights: [[0, 1, 0], [1, 0]], funnels: 2, funnelStyle: 'curved1', bridge: 'castle', bridgeX: 0.57 },
    mogami_ca: { len: 0.97, turrets: [3, 2], heights: [[0, 1, 0], [1, 0]], funnels: 1, funnelW: 29, bridge: 'castle' },
    mogami_cl: { len: 0.97, turrets: [3, 2], heights: [[0, 1, 0], [1, 0]], barrels: 3, funnels: 1, funnelW: 29, bridge: 'castle' },
    tone_ca: { len: 0.97, turrets: [4, 0], heights: [[0, 1, 0, 1], []], funnels: 2, funnelStyle: 'curved1', bridge: 'castle', catapult: true, aftDeck: true },
    aoba_ca: { len: 0.9, turrets: [2, 1], heights: [[0, 1], [0]], funnels: 2, funnelStyle: 'curved1', bridge: 'castle' },
    furutaka_ca: { len: 0.9, turrets: [2, 1], heights: [[0, 1], [0]], funnels: 2, funnelStyle: 'curved1', bridge: 'castle' },
    yamato_bb: { len: 1.0, freeboard: 26, turrets: [2, 1], heights: [[0, 1], [0]], barrels: 3, funnels: 1, funnelW: 27, bridge: 'pagoda', bridgeW: 50, bridgeH: 70 },
    nagato_bb: { len: 0.95, freeboard: 25, turrets: [2, 2], heights: [[0, 1], [1, 0]], barrels: 2, calibre: 41, funnels: 2, funnelWidths: [20, 18], funnelStyle: 'straight', bridge: 'pagoda', bridgeX: 0.57, bridgeW: 48, bridgeH: 68 },
    kongo_bb: { len: 0.97, turrets: [2, 2], heights: [[0, 1], [1, 0]], funnels: 2, bridge: 'pagoda', bridgeH: 72 },
    kongo_1935_bb: { len: 0.96, turrets: [2, 2], heights: [[0, 1], [1, 0]], funnels: 3, bridge: 'pagoda', bridgeH: 68 },
    fuso_bb: { len: 0.94, turrets: [2, 2], midTurrets: 2, heights: [[0, 1], [1, 0]], funnels: 2, bridge: 'pagoda', bridgeH: 82 },
    fuso_1935_bb: { len: 0.94, turrets: [2, 2], midTurrets: 2, heights: [[0, 1], [1, 0]], funnels: 2, bridge: 'pagoda', bridgeH: 78 },
    ise_bb: { len: 0.945, turrets: [2, 2], midTurrets: 2, heights: [[0, 1], [1, 0]], funnels: 2, bridge: 'pagoda', bridgeH: 76 },
    ise_1935_bb: { len: 0.94, turrets: [2, 2], midTurrets: 2, heights: [[0, 1], [1, 0]], funnels: 2, bridge: 'pagoda', bridgeH: 72 },
    kuma_cl: { funnels: 3, turrets: [2, 3], heights: [[0, 1], [1, 0, 0]], barrels: 1 },
    nagara_cl: { funnels: 3, turrets: [2, 3], heights: [[0, 1], [1, 0, 0]], barrels: 1 },
    sendai_cl: { funnels: 4, turrets: [2, 3], heights: [[0, 1], [1, 0, 0]], barrels: 1 },
    tenryu_cl: { funnels: 3, turrets: [2, 2], barrels: 1 },
    worcester_cl: { turrets: [3, 3], heights: [[0, 1, 0], [0, 1, 0]], barrels: 2, funnels: 2, bridge: 'tower' },
    uk_hawkins_ca: { turrets: [3, 3], barrels: 1, funnels: 2, bridge: 'tower' },
    yubari_cl: { funnels: 1, funnelW: 28, funnelStyle: 'curved', turrets: [1, 1], barrels: 2 },
    fubuki_dd: { funnels: 2, turrets: [1, 2], heights: [[0], [1, 0]], torp: true },
    akizuki_dd: { funnels: 1, funnelW: 26, turrets: [2, 2], heights: [[0, 1], [1, 0]], torp: true },
    shimakaze_dd: { funnels: 2, turrets: [1, 2], heights: [[0], [1, 0]], torp: true },
    chitose_cs: { turrets: [2, 0], barrels: 2, funnels: 2, catapult: true, aftDeck: true },
    // ---- 米英蘭仏主要艦（1935年時点の姿を基本、年代区分はカタログ準拠） ----
    // 米空母: 島型艦橋・煙突一体が基本。レキシントンは大型島型と20cm砲塔。
    lexington_cv: { len: 1.0, freeboard: 32, bridge: 'island', islandX: 0.5, funnels: 1, funnelStyle: 'island', casemates: [2, 2] },
    yorktown_cv: { len: 0.98, bridge: 'island', islandX: 0.52, funnels: 1, funnelStyle: 'island' },
    ranger_cv: { len: 0.94, deckRatio: 0.95, bridge: 'island', islandX: 0.56, funnels: 1, funnelStyle: 'island' },
    wasp_cv: { len: 0.93, bridge: 'island', islandX: 0.54, funnels: 1, funnelStyle: 'island' },
    essex_cv: { len: 0.99, bridge: 'island', islandX: 0.52, funnels: 1, funnelStyle: 'island' },
    independence_cvl: { len: 0.9, deckRatio: 0.92, bridge: 'island', islandX: 0.58, funnels: 1, funnelStyle: 'island' },
    casablanca_cve: { len: 0.86, deckRatio: 0.9, bridge: 'island', islandX: 0.6, funnels: 1, funnelStyle: 'straight' },
    langley_cvl: { len: 0.86, deckRatio: 0.9, bridge: 'underdeck', funnels: 2, funnelStyle: 'folded', masts: 1 },
    // 米戦艦: 標準型は前後2基ずつ、新型は前2・後1の三連装。
    pennsylvania_bb: { turrets: [2, 2], heights: [[0, 1], [1, 0]], barrels: 3, funnels: 2, bridge: 'tower', bridgeH: 56 },
    newmexico_bb: { turrets: [2, 2], heights: [[0, 1], [1, 0]], barrels: 3, funnels: 1, funnelW: 26, bridge: 'tower', bridgeH: 56 },
    colorado_bb: { turrets: [2, 2], heights: [[0, 1], [1, 0]], barrels: 2, funnels: 2, bridge: 'tower', bridgeH: 56 },
    tennessee_bb: { turrets: [2, 2], heights: [[0, 1], [1, 0]], barrels: 3, funnels: 1, funnelW: 26, bridge: 'tower', bridgeH: 56 },
    nevada_bb: { turrets: [2, 2], heights: [[0, 1], [1, 0]], barrels: 3, funnels: 1, funnelW: 30, bridge: 'tower' },
    newyork_bb: { turrets: [3, 2], heights: [[0, 1, 0], [1, 0]], barrels: 2, funnels: 2, bridge: 'tower' },
    nc_bb: { turrets: [2, 1], heights: [[0, 1], [0]], barrels: 3, funnels: 2, bridge: 'tower', bridgeW: 46, bridgeH: 54 },
    southdakota_bb: { turrets: [2, 1], heights: [[0, 1], [0]], barrels: 3, funnels: 1, funnelW: 27, bridge: 'tower', bridgeH: 62 },
    iowa_bb: { len: 1.0, turrets: [2, 1], heights: [[0, 1], [0]], barrels: 3, funnels: 2, bridge: 'tower', bridgeH: 62 },
    // 米巡洋艦
    omaha_cl: { turrets: [2, 2], heights: [[0, 1], [1, 0]], barrels: 2, funnels: 2, bridge: 'tower', catapult: true },
    pensacola_ca: { turrets: [2, 2], heights: [[0, 1], [1, 0]], barrels: 3, funnels: 2, bridge: 'tower' },
    northampton_ca: { turrets: [2, 1], heights: [[0, 1], [0]], barrels: 3, funnels: 2, bridge: 'tower' },
    portland_ca: { turrets: [2, 1], heights: [[0, 1], [0]], barrels: 3, funnels: 2, bridge: 'tower' },
    neworleans_ca: { turrets: [2, 1], heights: [[0, 1], [0]], barrels: 3, funnels: 2, bridge: 'tower' },
    wichita_ca: { turrets: [2, 1], heights: [[0, 1], [0]], barrels: 3, funnels: 2, bridge: 'tower' },
    brooklyn_cl: { turrets: [3, 2], heights: [[0, 1, 0], [1, 0]], barrels: 3, funnels: 2, bridge: 'tower' },
    st_louis_cl: { turrets: [3, 2], heights: [[0, 1, 0], [1, 0]], barrels: 3, funnels: 2, bridge: 'tower' },
    cleveland_cl: { turrets: [2, 2], heights: [[0, 1], [1, 0]], barrels: 3, funnels: 2, bridge: 'tower' },
    baltimore_ca: { turrets: [2, 1], heights: [[0, 1], [0]], barrels: 3, funnels: 2, bridge: 'tower' },
    atlanta_cl: { turrets: [3, 3], heights: [[0, 1, 0], [0, 1, 0]], barrels: 2, funnels: 2, bridge: 'tower' },
    // 米駆逐艦・潜水艦
    clemson_dd: { turrets: [2, 2], barrels: 1, funnels: 4, funnelW: 13, bridge: 'tower', torp: true },
    wickes_dd: { turrets: [2, 2], barrels: 1, funnels: 4, funnelW: 13, bridge: 'tower', torp: true },
    farragut_dd: { turrets: [2, 2], barrels: 1, funnels: 2, bridge: 'tower', torp: true },
    mahan_dd: { turrets: [2, 2], barrels: 1, funnels: 2, bridge: 'tower', torp: true },
    gridley_dd: { turrets: [2, 2], barrels: 1, funnels: 1, funnelW: 28, bridge: 'tower', torp: true },
    bagley_dd: { turrets: [2, 2], barrels: 1, funnels: 1, funnelW: 28, bridge: 'tower', torp: true },
    benham_dd: { turrets: [2, 2], barrels: 1, funnels: 1, funnelW: 28, bridge: 'tower', torp: true },
    sims_dd: { turrets: [2, 2], barrels: 1, funnels: 2, bridge: 'tower', torp: true },
    benson_dd: { turrets: [2, 2], barrels: 1, funnels: 2, bridge: 'tower', torp: true },
    gleaves_dd: { turrets: [2, 2], barrels: 1, funnels: 1, funnelW: 28, bridge: 'tower', torp: true },
    fletcher_dd: { turrets: [2, 3], heights: [[0, 1], [1, 0, 0]], barrels: 1, funnels: 2, bridge: 'tower', torp: true },
    allen_sumner_dd: { turrets: [2, 1], heights: [[0, 1], [0]], barrels: 2, funnels: 2, bridge: 'tower', torp: true },
    gearing_dd: { len: 0.92, turrets: [2, 1], heights: [[0, 1], [0]], barrels: 2, funnels: 2, bridge: 'tower', torp: true },
    porter_dd: { turrets: [2, 2], heights: [[0, 1], [1, 0]], barrels: 2, funnels: 2, bridge: 'tower', torp: true },
    gato_ss: { len: 0.9, turrets: [1, 0], barrels: 1, bridge: 'sail' },
    balao_ss: { len: 0.92, turrets: [1, 0], barrels: 1, bridge: 'sail' },
    // 英空母: ハーミーズは世界初の島型艦橋、イラストリアス級は装甲甲板。
    uk_hermes_cv: { len: 0.86, deckRatio: 0.92, bridge: 'island', islandX: 0.52, funnels: 1, funnelStyle: 'island', casemates: [3, 3] },
    uk_eagle_cv: { len: 0.94, bridge: 'island', islandX: 0.5, funnels: 1, funnelStyle: 'island', casemates: [2, 2] },
    uk_illustrious_cv: { len: 0.96, bridge: 'island', islandX: 0.52, funnels: 1, funnelStyle: 'island', armoredDeck: true },
    uk_indomitable_cv: { len: 0.96, bridge: 'island', islandX: 0.52, funnels: 1, funnelStyle: 'island', armoredDeck: true },
    uk_implacable_cv: { len: 0.97, bridge: 'island', islandX: 0.52, funnels: 1, funnelStyle: 'island', armoredDeck: true },
    uk_colossus_cv: { len: 0.9, deckRatio: 0.93, bridge: 'island', islandX: 0.56, funnels: 1, funnelStyle: 'island' },
    // 英戦艦: ネルソンは前方集中、KGVは四連装+連装、QEは改装後煙突1本。
    uk_queen_elizabeth_bb: { turrets: [2, 2], heights: [[0, 1], [1, 0]], barrels: 2, funnels: 1, funnelW: 27, bridge: 'box', bridgeH: 54 },
    uk_revenge_bb: { turrets: [2, 2], heights: [[0, 1], [1, 0]], barrels: 2, funnels: 2, bridge: 'box' },
    uk_renown_bc: { len: 0.98, turrets: [2, 1], heights: [[0, 1], [0]], barrels: 2, funnels: 2, bridge: 'box', bridgeH: 54 },
    uk_nelson_bb: { turrets: [3, 0], heights: [[0, 1, 0], []], barrels: 3, funnels: 2, bridge: 'box', bridgeH: 62, bridgeX: 0.5 },
    uk_king_george_v_bb: { turrets: [2, 1], heights: [[0, 1], [0]], barrels: 4, funnels: 2, bridge: 'box', bridgeH: 56 },
    // 英巡洋艦・駆逐艦
    uk_county_kent_ca: { turrets: [2, 2], heights: [[0, 1], [1, 0]], barrels: 2, funnels: 2, bridge: 'tower' },
    uk_county_london_ca: { turrets: [2, 2], heights: [[0, 1], [1, 0]], barrels: 2, funnels: 2, bridge: 'tower' },
    uk_exeter_ca: { turrets: [2, 1], heights: [[0, 1], [0]], barrels: 2, funnels: 2, bridge: 'tower' },
    uk_leander_cl: { turrets: [2, 2], heights: [[0, 1], [1, 0]], barrels: 2, funnels: 2, bridge: 'tower' },
    uk_arethusa_cl: { turrets: [2, 1], heights: [[0, 1], [0]], barrels: 2, funnels: 2, bridge: 'tower' },
    uk_town_southampton_cl: { turrets: [2, 2], heights: [[0, 1], [1, 0]], barrels: 3, funnels: 2, bridge: 'tower' },
    uk_town_edinburgh_cl: { turrets: [2, 2], heights: [[0, 1], [1, 0]], barrels: 3, funnels: 2, bridge: 'tower' },
    uk_fiji_cl: { turrets: [2, 2], heights: [[0, 1], [1, 0]], barrels: 3, funnels: 2, bridge: 'tower' },
    uk_dido_cl: { turrets: [3, 2], heights: [[0, 1, 0], [1, 0]], barrels: 2, funnels: 1, funnelW: 28, bridge: 'tower' },
    uk_vw_dd: { turrets: [2, 2], barrels: 1, funnels: 2, bridge: 'tower', torp: true },
    uk_tribal_dd: { turrets: [2, 2], heights: [[0, 1], [1, 0]], barrels: 2, funnels: 2, bridge: 'tower', torp: true },
    uk_jkn_dd: { turrets: [2, 1], heights: [[0, 1], [0]], barrels: 2, funnels: 1, funnelW: 28, bridge: 'tower', torp: true },
    uk_cd_dd: { turrets: [2, 2], barrels: 1, funnels: 2, bridge: 'tower', torp: true },
    uk_ef_dd: { turrets: [2, 2], barrels: 1, funnels: 2, bridge: 'tower', torp: true },
    uk_ghi_dd: { turrets: [2, 2], barrels: 1, funnels: 2, bridge: 'tower', torp: true },
    // 蘭: デ・ロイテル/トロンプは煙突1本、ジャワは煙突2本・単装砲。
    de_ruyter: { turrets: [2, 2], heights: [[0, 1], [1, 0]], barrels: 2, funnels: 1, funnelW: 26, bridge: 'tower', catapult: true },
    java_class: { turrets: [3, 3], barrels: 1, funnels: 2, bridge: 'tower' },
    tromp_class: { turrets: [2, 1], heights: [[0, 1], [0]], barrels: 2, funnels: 1, funnelW: 28, bridge: 'tower' },
    admiralen_group1: { turrets: [2, 2], barrels: 1, funnels: 2, bridge: 'tower', torp: true },
    admiralen_group2: { turrets: [2, 2], barrels: 1, funnels: 2, bridge: 'tower', torp: true },
    soerabaia: { turrets: [1, 1], barrels: 1, funnels: 2, bridge: 'box' },
    k_xiv_class: { len: 0.86, turrets: [1, 0], barrels: 1, bridge: 'sail' },
    o21_class: { len: 0.88, turrets: [1, 0], barrels: 1, bridge: 'sail' },
    // 仏: リシュリューは前方集中四連装・煙突1本、ベアルンは島型空母として描く。
    bearn_cv: { kind: 'carrier', len: 0.92, freeboard: 28, deckRatio: 0.92, bridge: 'island', islandX: 0.52, funnels: 1, funnelStyle: 'island', casemates: [2, 2], masts: 1 },
    richelieu_bb: { len: 0.98, turrets: [2, 0], heights: [[0, 1], []], barrels: 4, funnels: 1, funnelW: 28, bridge: 'tower', bridgeH: 64, bridgeX: 0.5 },
    suffren_ca: { turrets: [2, 2], heights: [[0, 1], [1, 0]], barrels: 2, funnels: 2, bridge: 'tower' },
    duquesne_ca: { turrets: [2, 2], heights: [[0, 1], [1, 0]], barrels: 2, funnels: 2, bridge: 'tower' },
    duguay_trouin_cl: { turrets: [2, 2], heights: [[0, 1], [1, 0]], barrels: 2, funnels: 2, bridge: 'tower' },
    la_galissonniere_cl: { turrets: [2, 1], heights: [[0, 1], [0]], barrels: 3, funnels: 2, bridge: 'tower' },
    fantasque_dd: { len: 0.92, turrets: [3, 2], barrels: 1, funnels: 2, bridge: 'tower', torp: true },
    redoutable_ss: { len: 0.9, turrets: [1, 0], barrels: 1, bridge: 'sail' },
    arromanches_cv: { len: 0.9, deckRatio: 0.93, bridge: 'island', islandX: 0.56, funnels: 1, funnelStyle: 'island' }
  };

  const LAYOUT_KIND = {
    cv: 'carrier', cv_us: 'carrier', cvl: 'carrier', cve: 'carrier',
    bb: 'gunship', bb_us: 'gunship', bb_uk: 'gunship', bb_de: 'gunship',
    ca: 'gunship', ca_mogami: 'gunship', ca_furutaka: 'gunship', ca_us: 'gunship',
    ca_us_4t: 'gunship', ca_tone: 'gunship', cl: 'gunship', cl_sendai: 'gunship',
    cl_yubari: 'gunship', cl_aa: 'gunship', cs: 'gunship',
    dd: 'gunship', dd_us: 'gunship', dd_us_1f: 'gunship', pb: 'gunship',
    de: 'gunship', gunboat: 'gunship',
    ss: 'submarine', ss_midget: 'submarine',
    aux: 'auxiliary', tanker: 'auxiliary', transport: 'auxiliary', lsv: 'auxiliary'
  };
  // layout既定値（艦種形状）。turrets=[前,後]、funnelStyle: straight/curved/
  // curved1(第1煙突のみ湾曲)/folded(倒伏)/island(島型一体)
  const LAYOUT_DEFAULTS = {
    cv: { len: 0.98, freeboard: 26, deckRatio: 0.96, bridge: 'island', islandX: 0.62, islandW: 30, islandH: 28, funnels: 1, funnelStyle: 'side', masts: 1 },
    cv_us: { len: 0.98, freeboard: 26, deckRatio: 0.97, bridge: 'island', islandX: 0.55, islandW: 42, islandH: 38, funnels: 1, funnelStyle: 'island', masts: 1 },
    cvl: { len: 0.88, freeboard: 23, deckRatio: 0.93, bridge: 'underdeck', islandW: 28, islandH: 26, funnels: 2, funnelStyle: 'side', masts: 1 },
    cve: { len: 0.86, freeboard: 22, deckRatio: 0.88, bridge: 'island', islandX: 0.58, islandW: 28, islandH: 26, funnels: 1, funnelStyle: 'straight', masts: 1 },
    bb: { len: 0.96, freeboard: 25, turrets: [2, 2], barrels: 2, funnels: 2, bridge: 'pagoda', bridgeW: 48, bridgeH: 68, masts: 2, catapult: true },
    bb_us: { len: 0.96, freeboard: 28, turrets: [2, 1], barrels: 3, funnels: 2, bridge: 'tower', bridgeW: 46, bridgeH: 52, masts: 2, catapult: true },
    bb_uk: { len: 0.95, freeboard: 28, turrets: [2, 1], barrels: 2, funnels: 2, bridge: 'box', bridgeW: 52, bridgeH: 46, masts: 2 },
    bb_de: { len: 0.97, freeboard: 28, turrets: [2, 2], barrels: 2, funnels: 1, funnelW: 28, bridge: 'tower', bridgeW: 46, bridgeH: 54, masts: 2 },
    ca: { len: 0.96, freeboard: 24, turrets: [3, 2], barrels: 2, funnels: 2, funnelStyle: 'curved1', bridge: 'castle', bridgeH: 52, masts: 2, catapult: true, torp: true },
    ca_mogami: { len: 0.97, freeboard: 24, turrets: [3, 2], barrels: 2, funnels: 1, funnelW: 29, bridge: 'castle', bridgeH: 52, masts: 2, catapult: true, torp: true },
    ca_furutaka: { len: 0.9, freeboard: 24, turrets: [2, 1], barrels: 2, funnels: 2, funnelStyle: 'curved1', bridge: 'castle', bridgeH: 50, masts: 2, catapult: true, torp: true },
    ca_us: { len: 0.95, freeboard: 24, turrets: [2, 1], barrels: 3, funnels: 2, bridge: 'tower', bridgeH: 46, masts: 2, catapult: true },
    ca_us_4t: { len: 0.95, freeboard: 24, turrets: [2, 2], barrels: 2, funnels: 2, bridge: 'tower', bridgeH: 46, masts: 2, catapult: true },
    ca_tone: { len: 0.97, freeboard: 24, turrets: [4, 0], barrels: 2, funnels: 2, funnelStyle: 'curved1', bridge: 'castle', bridgeH: 52, masts: 2, catapult: true, aftDeck: true, torp: true },
    cl: { len: 0.9, freeboard: 22, turrets: [2, 2], barrels: 1, funnels: 3, bridge: 'tower', bridgeH: 40, masts: 2, torp: true },
    cl_sendai: { len: 0.9, freeboard: 22, turrets: [2, 2], barrels: 1, funnels: 4, bridge: 'tower', bridgeH: 40, masts: 2, torp: true },
    cl_yubari: { len: 0.82, freeboard: 22, turrets: [1, 1], barrels: 2, funnels: 1, funnelW: 28, funnelStyle: 'curved', bridge: 'tower', bridgeH: 40, masts: 2, torp: true },
    cl_aa: { len: 0.92, freeboard: 23, turrets: [3, 3], barrels: 2, funnels: 2, bridge: 'tower', bridgeH: 44, masts: 2 },
    cs: { len: 0.94, freeboard: 25, turrets: [2, 0], barrels: 2, funnels: 2, bridge: 'tower', bridgeH: 46, masts: 2, catapult: true, aftDeck: true },
    dd: { len: 0.9, freeboard: 19, turrets: [1, 2], barrels: 2, funnels: 2, bridge: 'tower', bridgeH: 36, masts: 2, torp: true },
    dd_us: { len: 0.9, freeboard: 19, turrets: [2, 2], barrels: 1, funnels: 2, bridge: 'tower', bridgeH: 36, masts: 2, torp: true },
    dd_us_1f: { len: 0.9, freeboard: 19, turrets: [2, 2], barrels: 1, funnels: 1, funnelW: 28, bridge: 'tower', bridgeH: 36, masts: 2, torp: true },
    pb: { len: 0.86, freeboard: 19, turrets: [1, 1], barrels: 1, funnels: 2, bridge: 'tower', bridgeH: 34, masts: 1 },
    de: { len: 0.84, freeboard: 19, turrets: [1, 1], barrels: 1, funnels: 1, funnelW: 24, bridge: 'tower', bridgeH: 34, masts: 2 },
    gunboat: { len: 0.8, freeboard: 18, turrets: [1, 1], barrels: 1, funnels: 1, funnelW: 20, bridge: 'tower', bridgeH: 32, masts: 2 },
    ss: { len: 0.92, freeboard: 14, turrets: [1, 0], barrels: 1, funnels: 0, bridge: 'sail', masts: 0 },
    ss_midget: { len: 0.62, freeboard: 12, turrets: [0, 0], barrels: 0, funnels: 0, bridge: 'sail', masts: 0 },
    aux: { len: 0.92, freeboard: 24, turrets: [0, 0], funnels: 1, funnelW: 24, bridge: 'merchant', bridgeH: 36, masts: 2 },
    tanker: { len: 0.95, freeboard: 20, turrets: [0, 0], funnels: 1, funnelW: 22, bridge: 'merchant', bridgeH: 34, masts: 2, tankerDeck: true },
    transport: { len: 0.92, freeboard: 24, turrets: [0, 0], funnels: 1, funnelW: 24, bridge: 'merchant', bridgeH: 36, masts: 2 },
    lsv: { len: 0.92, freeboard: 24, turrets: [0, 1], barrels: 1, funnels: 1, funnelW: 24, bridge: 'tower', bridgeH: 40, masts: 2, aftDeck: true }
  };

  function parseMainArmament(spec) {
    const main = String(spec?.armament?.main || '');
    if (!main || main === 'なし') return null;
    // 「連装×2・単装×1」「三連装×2・連装×2」のような基数表記も拾う。
    // 主砲文字列に副砲が混じる艦（スーラバヤ等）は最大口径の区画だけ数える。
    const segments = main.split('・');
    const segCal = segments.map((seg) => Number((seg.match(/(\d+(?:\.\d+)?)\s*cm/) || [])[1]) || 0);
    const maxCal = Math.max(0, ...segCal);
    const mainText = segments.filter((seg, i) => !maxCal || segCal[i] === maxCal || segCal[i] === 0).join('・');
    const turretGroups = [...mainText.matchAll(/(?:四連装|三連装|連装|単装)(?:砲|両用砲|高角砲)?\s*×\s*(\d+)\s*基?/g)].map((m) => Number(m[1]));
    const turretMatch = turretGroups.length ? [null, turretGroups.reduce((a, b) => a + b, 0)] : null;
    const cmMatch = main.match(/(\d+(?:\.\d+)?)\s*cm/);
    const inchMatch = main.match(/(\d+(?:\.\d+)?)\s*インチ/);
    const calibreMatch = cmMatch || (inchMatch ? [inchMatch[0], String(Number(inchMatch[1]) * 2.54)] : null);
    const barrels = /四連装|4連装/.test(main) ? 4 : /三連装|3連装/.test(main) ? 3 : /連装/.test(main) ? 2 : 1;
    return {
      turrets: turretMatch ? Number(turretMatch[1]) : null,
      calibre: calibreMatch ? Number(calibreMatch[1]) : null,
      barrels,
      allFore: /前方集中/.test(main)
    };
  }

  // 艦級パラメータ導出。spec は SHIP_CLASSES の艦級データ（無ければ layout 既定値）。
  // profile は既存 CLASS_SILHOUETTE_PROFILES（sx/layout のみ利用、add は使わない）。
  function deriveParams(layout, classKey = '', spec = null, profile = null) {
    const lay = (profile && profile.layout) || layout || 'aux';
    const base = LAYOUT_DEFAULTS[lay] || LAYOUT_DEFAULTS.aux;
    const kind = LAYOUT_KIND[lay] || 'auxiliary';
    const year = Number(spec?.build?.minYear) || 1935;
    const p = {
      classKey, layout: lay, kind, year,
      owner: spec?.owner || '',
      len: base.len, freeboard: base.freeboard,
      deckRatio: base.deckRatio || 0, deckLevels: 1, armoredDeck: false,
      bridge: base.bridge || 'tower', bridgeX: base.bridgeX || 0.56,
      bridgeW: base.bridgeW || 46, bridgeH: base.bridgeH || 42,
      islandX: base.islandX || 0.58, islandW: base.islandW || 32, islandH: base.islandH || 30,
      funnels: base.funnels ?? 1, funnelStyle: base.funnelStyle || 'straight',
      funnelW: base.funnelW || 22, funnelWidths: null,
      masts: base.masts ?? 2,
      turrets: (base.turrets || [0, 0]).slice(), midTurrets: 0,
      heights: null, barrels: base.barrels || 2, calibre: 20,
      casemates: [0, 0], aaMounts: 0, torp: !!base.torp,
      catapult: !!base.catapult, aftDeck: !!base.aftDeck, tankerDeck: !!base.tankerDeck,
      hangar: kind === 'carrier' ? 'closed' : '',
      radar: false, seed: seedOf(classKey || lay)
    };
    if (spec) {
      // 船体長・乾舷: 浮力（排水量相当）と艦種から連続的に導出する。
      const buoy = Number(spec.buoyancy) || 40;
      const lenFromBuoy = kind === 'carrier' || kind === 'gunship'
        ? clamp(0.72 + Math.sqrt(buoy) / 52, 0.74, 1.0)
        : clamp(0.7 + Math.sqrt(buoy) / 58, 0.72, 0.98);
      p.len = clamp((p.len * 2 + lenFromBuoy) / 3, 0.68, 1.0);
      p.freeboard = clamp(p.freeboard + (buoy - 60) / 90, 15, 28);
      // 主砲: 兵装文字列の基数・口径・連装数。配置（前/後）は layout 既定を
      // 総基数に合わせて配分し直す（個別上書きがあればそちらが優先）。
      const arm = parseMainArmament(spec);
      if (arm && kind === 'gunship') {
        p.barrels = arm.barrels;
        if (arm.calibre) p.calibre = arm.calibre;
        if (arm.turrets != null && (arm.allFore || arm.turrets !== p.turrets[0] + p.turrets[1])) {
          // 単装砲多数（5500トン型7門・ジャワ10門等）は側面で見える基数へ丸める。
          const total = clamp(arm.turrets, 0, arm.barrels === 1 && arm.turrets > 4 ? 6 : 8);
          const foreShare = arm.allFore || lay === 'ca_tone' || lay === 'cs' ? 1
            : total === 4 ? 0.5
            : (base.turrets[0] + base.turrets[1]) > 0
              ? base.turrets[0] / (base.turrets[0] + base.turrets[1]) : 0.5;
          const fore = clamp(Math.round(total * foreShare), 0, total);
          p.turrets = [fore, total - fore];
        }
      }
      if (arm && kind === 'carrier' && arm.turrets) p.casemates = [Math.ceil(arm.turrets / 2), Math.floor(arm.turrets / 2)];
      p.aaMounts = clamp(Math.round((Number(spec.aa) || 0) / 4), 0, 8);
      if ((Number(spec.torpPower) || 0) > 0 && kind === 'gunship') p.torp = true;
      if ((Number(spec.airCap) || 0) > 0 && kind === 'gunship') p.catapult = true;
      // 電探は年代で絞る（1935年時点の艦に電探を描かない）。
      p.radar = year >= 1941 && ((Number(spec.airRadarNm) || 0) > 0 || (Number(spec.surfaceRadarNm) || 0) > 0);
      // profile.sx は旧シルエットの一意化用ジッタを含むため長さへ強く効かせない。
      if (profile && Number(profile.sx)) p.len = clamp(p.len * (0.97 + 0.03 * Number(profile.sx)), 0.66, 1.0);
    }
    const ov = PARAM_OVERRIDES[classKey];
    if (ov) Object.assign(p, ov);
    if (!p.heights) {
      const foreH = [0, 1, 0, 1, 0, 1, 0, 1];
      const aftH = [1, 0, 1, 0, 1, 0];
      p.heights = [foreH.slice(0, p.turrets[0]), aftH.slice(0, p.turrets[1])];
      // 前部1基のみ・後部1基のみの場合は甲板高さに揃える。
      if (p.turrets[0] === 1) p.heights[0] = [0];
      if (p.turrets[1] === 1) p.heights[1] = [0];
    }
    p.turretTotal = p.turrets[0] + p.turrets[1] + (p.midTurrets || 0);
    return p;
  }

  // ---- 描画部品（viewBox 720x170、水線 y=128、艦首右） ----
  const WL = 128;
  const C = {
    bg: '#04101c', sea: '#0a2e4a', seaHi: '#155e86', hullHi: '#aebfd0', hull: '#8fa5ba',
    hullLo: '#5d748c', deck: '#c8b28a', deckGrey: '#7d92a8', super: '#9db2c6',
    superLo: '#6d849c', dark: '#22303f', line: '#d7e5f2', red: '#8c2f2a',
    flame: '#f97316', flameHi: '#facc15', smoke: '#3f4a56', smokeHi: '#6b7885'
  };
  const r2 = (v) => Math.round(v * 10) / 10;
  const rect = (x, y, w, h, f, s, sw = 1) =>
    `<rect x="${r2(x)}" y="${r2(y)}" width="${r2(Math.max(0, w))}" height="${r2(Math.max(0, h))}" fill="${f}"${s ? ` stroke="${s}" stroke-width="${sw}"` : ''}/>`;
  const poly = (pts, f, s, sw = 1) =>
    `<polygon points="${pts.map(([x, y]) => `${r2(x)},${r2(y)}`).join(' ')}" fill="${f}"${s ? ` stroke="${s}" stroke-width="${sw}"` : ''}/>`;
  const line = (x1, y1, x2, y2, s, sw = 1.4) =>
    `<line x1="${r2(x1)}" y1="${r2(y1)}" x2="${r2(x2)}" y2="${r2(y2)}" stroke="${s}" stroke-width="${sw}"/>`;
  const path = (d, f, s, sw = 1.2) =>
    `<path d="${d}" fill="${f}"${s ? ` stroke="${s}" stroke-width="${sw}"` : ''}/>`;

  function hullSvg(p, x0, x1, deckY) {
    const bowX = x1, sternX = x0;
    const hull = path(
      `M${r2(sternX + 6)},${WL} L${r2(sternX + 10)},${r2(deckY + 4)} `
      + `L${r2(bowX - 46)},${r2(deckY)} Q${r2(bowX - 8)},${r2(deckY + 6)} ${r2(bowX)},${WL} Z`,
      'url(#shipHullGrad)', C.line, 1.4);
    // 艦底の赤は水面下に隠し、水線に薄い帯のみ。
    const redStrip = rect(sternX + 14, WL - 3, (bowX - sternX) - 52, 3, C.red, null);
    const deckLine = line(sternX + 12, deckY + 3, bowX - 40, deckY + 1, 'rgba(215,229,242,0.5)', 1);
    // 舷窓と質感ドット（艦級シードで個体差、決定的）。
    const rnd = seedOf(p.classKey || p.layout);
    let dots = '';
    const portCount = Math.round(14 + p.len * 16);
    for (let i = 0; i < portCount; i++) {
      const px = sternX + 30 + (bowX - sternX - 90) * (i / Math.max(1, portCount - 1));
      dots += `<circle cx="${r2(px)}" cy="${r2(WL - 9)}" r="1.5" fill="rgba(230,240,250,0.65)"/>`;
    }
    for (let i = 0; i < 46; i++) {
      const px = sternX + 18 + rnd() * (bowX - sternX - 70);
      const py = deckY + 6 + rnd() * Math.max(4, WL - deckY - 14);
      dots += rect(px, py, 3, 2, rnd() > 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(20,35,50,0.14)', null);
    }
    return hull + redStrip + deckLine + dots;
  }

  function seaSvg(p) {
    const rnd = seedOf(`${p.classKey || p.layout}-sea`);
    let waves = rect(0, WL, 720, 170 - WL, C.sea, null);
    for (let i = 0; i < 60; i++) {
      const x = rnd() * 700, y = WL + 3 + rnd() * 34, w = 8 + rnd() * 26;
      waves += rect(x, y, w, 2, rnd() > 0.45 ? C.seaHi : 'rgba(125,211,252,0.35)', null);
    }
    return waves + line(0, WL, 720, WL, 'rgba(125,211,252,0.7)', 1.2);
  }

  function turretSvg(cx, baseY, w, h, dir, barrels, calibre) {
    const x = cx - w / 2, y = baseY - h;
    const barb = rect(x + 3, baseY, w - 6, 5, C.superLo, C.line, 0.8);
    const body = poly(dir > 0
      ? [[x, y + 3], [x + w - 6, y], [x + w, y + h], [x, y + h]]
      : [[x + 6, y], [x + w, y + 3], [x + w, y + h], [x, y + h]], C.super, C.line, 1.1);
    const bl = 11 + clamp(calibre, 8, 51) * 0.4;
    let guns = '';
    for (let i = 0; i < Math.max(1, barrels); i++) {
      const gy = y + h * (0.32 + i * 0.2);
      guns += dir > 0
        ? line(x + w - 4, gy, x + w + bl, gy - 2.5, C.line, 2.2)
        : line(x + 4, gy, x - bl, gy - 2.5, C.line, 2.2);
    }
    return barb + body + guns;
  }

  function funnelSvg(cx, baseY, w, h, style) {
    if (style === 'folded') {
      // 倒伏煙突: 短く太い筒を横倒し、排気口は後方（左）。
      const y = baseY - h * 0.42;
      return rect(cx - w / 2, y, w, h * 0.42, C.superLo, C.line, 1.1)
        + `<ellipse cx="${r2(cx - w / 2)}" cy="${r2(y + h * 0.21)}" rx="4.5" ry="${r2(h * 0.21)}" fill="${C.dark}" stroke="${C.line}" stroke-width="1"/>`;
    }
    const x = cx - w / 2, topY = baseY - h;
    if (style === 'curved' || style === 'curved1') {
      return path(`M${r2(x)},${r2(baseY)} Q${r2(x + 2)},${r2((topY + baseY) / 2)} ${r2(x - 5)},${r2(topY)} `
        + `L${r2(x + w - 9)},${r2(topY)} Q${r2(x + w - 2)},${r2((topY + baseY) / 2)} ${r2(x + w)},${r2(baseY)} Z`,
        C.super, C.line, 1.1)
        + rect(x - 5, topY, w - 4, 5, C.dark, null);
    }
    return poly([[x, baseY], [x + 3, topY], [x + w - 3, topY], [x + w, baseY]], C.super, C.line, 1.1)
      + rect(x + 3, topY, w - 6, 5, C.dark, null);
  }

  function mastSvg(cx, baseY, h, radar) {
    let s = line(cx, baseY - h, cx - 11, baseY, C.superLo, 2)
      + line(cx, baseY - h, cx + 8, baseY, C.line, 2.4)
      + line(cx - 15, baseY - h * 0.7, cx + 15, baseY - h * 0.7, C.line, 1.6)
      + line(cx - 11, baseY - h * 0.86, cx + 11, baseY - h * 0.86, C.superLo, 1.4)
      + rect(cx - 8, baseY - h * 0.62, 16, 4, C.superLo, C.line, 0.8);
    if (radar) s += rect(cx - 8, baseY - h - 7, 16, 6, 'rgba(56,189,248,0.30)', '#7dd3fc', 1);
    return s;
  }

  function bridgeSvg(p, cx, baseY) {
    const w = p.bridgeW, h = p.bridgeH, x = cx - w / 2;
    if (p.bridge === 'pagoda') {
      // 檣楼艦橋: 下から上へ段々に細くなる多層プラットフォーム。
      let s = '';
      const tiers = 6;
      for (let i = 0; i < tiers; i++) {
        const tw = w * (1 - i * 0.11);
        const th = h / tiers;
        const ty = baseY - th * (i + 1);
        s += rect(cx - tw / 2, ty, tw, th, i % 2 ? C.super : C.superLo, C.line, 1);
        if (i > 0) s += line(cx - tw / 2 - 3, ty + th, cx + tw / 2 + 3, ty + th, C.line, 1.3);
      }
      s += rect(cx - 13, baseY - h - 7, 26, 7, C.super, C.line, 1)
        + line(cx - 17, baseY - h - 10, cx + 17, baseY - h - 10, C.line, 2.2)
        + line(cx, baseY - h - 10, cx, baseY - h - 18, C.line, 1.8);
      return s;
    }
    if (p.bridge === 'castle') {
      // 高雄型等の城郭型艦橋: 大きく前方へ傾くが檣楼状ではない。
      let s = poly([[x, baseY], [x + 16, baseY - h], [x + w - 4, baseY - h], [x + w + 6, baseY]], C.super, C.line, 1.2);
      for (let i = 1; i <= 3; i++) {
        const ty = baseY - (h * i) / 4;
        s += line(x + 6 + i * 3, ty, x + w + 2 - i, ty, 'rgba(215,229,242,0.5)', 1.1);
      }
      s += rect(x + 20, baseY - h - 9, w - 34, 9, C.superLo, C.line, 1)
        + line(cx + 4, baseY - h - 16, cx + 4, baseY - h - 9, C.line, 2);
      return s;
    }
    if (p.bridge === 'box') {
      return rect(x, baseY - h, w, h, C.super, C.line, 1.2)
        + rect(x + 6, baseY - h - 8, w - 12, 8, C.superLo, C.line, 1)
        + line(x + 4, baseY - h * 0.55, x + w - 4, baseY - h * 0.55, 'rgba(215,229,242,0.5)', 1.1);
    }
    if (p.bridge === 'merchant') {
      return rect(x, baseY - h, w, h, C.super, C.line, 1.2)
        + rect(x + 4, baseY - h - 7, w - 8, 7, C.superLo, C.line, 1)
        + line(x + 5, baseY - h + 9, x + w - 5, baseY - h + 9, C.dark, 2.4);
    }
    // tower（米・軽巡・駆逐艦等）
    let s = poly([[x, baseY], [x + 8, baseY - h + 8], [x + w - 8, baseY - h + 8], [x + w, baseY]], C.super, C.line, 1.2)
      + rect(x + 8, baseY - h, w - 16, 9, C.superLo, C.line, 1)
      + line(x + 6, baseY - h * 0.5, x + w - 6, baseY - h * 0.5, 'rgba(215,229,242,0.5)', 1.1);
    if (p.radar) s += rect(cx - 9, baseY - h - 8, 18, 7, 'rgba(56,189,248,0.30)', '#7dd3fc', 1);
    return s;
  }

  function aaMountsSvg(p, x0, x1, deckY) {
    if (!p.aaMounts) return '';
    const rnd = seedOf(`${p.classKey || p.layout}-aa`);
    let s = '';
    for (let i = 0; i < p.aaMounts; i++) {
      const x = x0 + (x1 - x0) * (0.3 + 0.44 * (p.aaMounts === 1 ? 0.5 : i / (p.aaMounts - 1))) + (rnd() - 0.5) * 8;
      s += poly([[x - 7, deckY - 3], [x - 5, deckY - 11], [x + 6, deckY - 11], [x + 8, deckY - 3]], C.superLo, C.line, 0.9)
        + line(x + 1, deckY - 10, x + 11, deckY - 18, C.line, 1.7)
        + line(x + 3, deckY - 9, x + 13, deckY - 16, C.superLo, 1.4);
    }
    return s;
  }

  function fireOverlaySvg(p, x0, x1, deckY) {
    // 炎・煙オーバーレイ（消火放水なし）。空母は後部格納庫、その他は中央部。
    const fx = p.kind === 'carrier' ? x0 + (x1 - x0) * 0.3 : x0 + (x1 - x0) * 0.46;
    const fy = p.kind === 'carrier' ? deckY - 16 : deckY - 4;
    const rnd = seedOf(`${p.classKey || p.layout}-fire`);
    let s = `<g data-ship-fire-overlay="1">`;
    for (let i = 0; i < 7; i++) {
      const sx = fx - 30 - i * 17, sy = fy - 34 - i * 7, rx = 20 + i * 7, ry = 11 + i * 3;
      s += `<ellipse cx="${r2(sx)}" cy="${r2(sy)}" rx="${r2(rx)}" ry="${r2(ry)}" fill="${i % 2 ? C.smoke : C.smokeHi}" opacity="${0.82 - i * 0.07}"/>`;
    }
    for (let i = 0; i < 9; i++) {
      const bx = fx - 44 + i * 11 + (rnd() - 0.5) * 6;
      const fh = 26 + rnd() * 30;
      s += poly([[bx - 8, fy], [bx, fy - fh], [bx + 8, fy]], i % 2 ? C.flame : '#ea580c', null);
      s += poly([[bx - 4, fy], [bx, fy - fh * 0.62], [bx + 4, fy]], C.flameHi, null);
    }
    s += rect(fx - 52, fy - 3, 104, 5, 'rgba(249,115,22,0.55)', null) + '</g>';
    return s;
  }

  // 右舷下方湾曲煙突（日本空母）: 甲板上に立たず、格納庫側面から下方へ曲がる。
  function sideFunnelSvg(cx, deckY, w = 34) {
    const y = deckY + 9;
    return `<g data-part="side-funnel">`
      + path(`M${r2(cx + w / 2)},${r2(y)} L${r2(cx - w / 2 + 8)},${r2(y)} `
        + `Q${r2(cx - w / 2 - 4)},${r2(y + 4)} ${r2(cx - w / 2 - 6)},${r2(y + 13)} `
        + `L${r2(cx - w / 2 + 12)},${r2(y + 13)} Q${r2(cx - w / 2 + 10)},${r2(y + 7)} ${r2(cx + w / 2)},${r2(y + 7)} Z`,
        C.superLo, C.line, 1.1)
      + `<ellipse cx="${r2(cx - w / 2 + 3)}" cy="${r2(y + 13)}" rx="9" ry="3.2" fill="${C.dark}" stroke="${C.line}" stroke-width="0.9"/></g>`;
  }

  function renderCarrier(p, x0, x1, deckY) {
    const hullTop = deckY + 15;
    let s = hullSvg(p, x0, x1, hullTop);
    const deckLen = (x1 - x0) * p.deckRatio;
    const deckX = x1 - deckLen - 6;
    const deckCol = p.armoredDeck ? C.deckGrey : C.deck;
    // 格納庫壁面（閉鎖式）と飛行甲板。甲板は厚い板にせず薄く、端部に支柱。
    s += rect(deckX + 10, deckY + 4, deckLen - 24, hullTop - deckY - 1, C.superLo, C.line, 1);
    for (let i = 0; i < 10; i++) {
      const x = deckX + 24 + (deckLen - 56) * (i / 9);
      s += rect(x, deckY + 7, 22, 7, 'rgba(20,35,50,0.35)', 'rgba(215,229,242,0.35)', 0.7);
    }
    if (p.deckLevels > 1) {
      s += rect(deckX + 34, deckY + 10, deckLen * 0.6, 3.5, C.deckGrey, C.line, 0.9)
        + rect(deckX + 58, deckY + 17, deckLen * 0.48, 3.5, C.deckGrey, C.line, 0.9);
    }
    s += rect(deckX, deckY, deckLen, 4.5, deckCol, C.line, 1.2)
      + line(deckX + 4, deckY + 4.5, deckX + 22, hullTop, C.superLo, 1.6)
      + line(deckX + deckLen - 4, deckY + 4.5, deckX + deckLen - 26, hullTop, C.superLo, 1.6);
    for (let i = 0; i < 18; i++) {
      const x = deckX + 8 + (deckLen - 16) * (i / 17);
      s += line(x, deckY + 0.8, x, deckY + 3.8, 'rgba(60,45,25,0.35)', 1);
    }
    s += line(x1 - 58, deckY + 2.2, x1 - 14, deckY + 2.2, '#f8fafc', 2);
    // 艦橋・島型・煙突・マスト
    if (p.bridge === 'island') {
      const ix = x0 + (x1 - x0) * p.islandX;
      const iw = p.islandW || 32, ih = p.islandH || 30;
      s += `<g data-part="island">`
        + poly([[ix - iw / 2, deckY], [ix - iw / 2 + 5, deckY - ih], [ix + iw / 2 - 4, deckY - ih], [ix + iw / 2, deckY]], C.super, C.line, 1.2)
        + rect(ix - iw / 2 + 3, deckY - ih + 7, iw - 7, 5, C.dark, null)
        + rect(ix - 9, deckY - ih - 8, 18, 8, C.superLo, C.line, 1)
        + mastSvg(ix + 1, deckY - ih - 6, 26, p.radar) + '</g>';
      if (p.funnelStyle === 'island') {
        s += `<g data-part="island-funnel">${funnelSvg(ix - iw / 2 - 13, deckY, 20, ih + 4, 'straight')}</g>`;
      } else if (p.funnelStyle === 'side') {
        // 甲板上に煙突なし: 右舷下方湾曲煙突のみ（島型の後方）。
        for (let i = 0; i < Math.max(1, p.funnels); i++) s += sideFunnelSvg(ix - 52 - i * 52, deckY, 38);
      } else {
        s += `<g data-part="deck-funnel">${funnelSvg(ix - iw / 2 - 14, deckY, 18, ih, p.funnelStyle)}</g>`;
      }
    } else if (p.bridge === 'underdeck') {
      const bx = x1 - 92;
      s += rect(bx, deckY + 6, 34, 12, C.super, C.line, 1.1)
        + line(bx + 4, deckY + 11, bx + 30, deckY + 11, C.dark, 2.6);
      const n = Math.max(1, p.funnels);
      for (let i = 0; i < n; i++) {
        const fx = x0 + (x1 - x0) * (0.6 - i * 0.14);
        if (p.funnelStyle === 'folded') s += `<g data-part="folded-funnel">${funnelSvg(fx, deckY + 20, p.funnelW || 30, 26, 'folded')}</g>`;
        else s += sideFunnelSvg(fx, deckY, 38);
      }
      if (p.masts) s += mastSvg(x0 + (x1 - x0) * 0.56, deckY, 44, false);
    } else if (p.funnels) {
      for (let i = 0; i < p.funnels; i++) {
        const fx = x0 + (x1 - x0) * (0.44 + i * 0.12);
        s += p.funnelStyle === 'side' ? sideFunnelSvg(fx, deckY, 38)
          : funnelSvg(fx, deckY + 8, 20, 28, p.funnelStyle);
      }
    }
    // ケースメート砲は舷側の小砲口＋砲身（四角い箱にしない）
    const caseGun = (cx, dir) => `<circle cx="${r2(cx)}" cy="${r2(WL - 17)}" r="3.4" fill="${C.dark}" stroke="${C.line}" stroke-width="0.9"/>`
      + line(cx + dir * 3, WL - 17, cx + dir * 20, WL - 18, C.line, 1.9);
    for (let i = 0; i < (p.casemates[0] || 0); i++) s += caseGun(x1 - 62 - i * 26, 1);
    for (let i = 0; i < (p.casemates[1] || 0); i++) s += caseGun(x0 + 58 + i * 26, -1);
    if (p.turrets[0] > 0 && p.deckLevels > 1) {
      s += turretSvg(x1 - 118, deckY + 15, 30, 10, 1, p.barrels, p.calibre);
    }
    s += path(`M${r2(x0 + 54)},${r2(hullTop + 8)} q16,-5 32,0 q-4,6 -16,6 q-12,0 -16,-6 Z`, C.super, C.line, 0.9);
    s += aaMountsSvg(p, x0, x1, deckY + 2);
    return s;
  }

  function renderGunship(p, x0, x1, deckY) {
    let s = hullSvg(p, x0, x1, deckY);
    const span = x1 - x0;
    const bridgeCx = x0 + span * p.bridgeX;
    const turretW = clamp(16 + p.calibre * 0.38, 20, 36);
    const turretH = clamp(7 + p.calibre * 0.17, 9, 15);
    const step = turretW + 10;
    // 前部砲塔（艦首側から1番・2番…、背負い式は高さ段で表現）
    for (let i = 0; i < p.turrets[0]; i++) {
      const cx = x1 - 58 - i * step;
      const lift = (p.heights[0][i] || 0) * 13;
      s += turretSvg(cx, deckY - lift, turretW, turretH, 1, p.barrels, p.calibre);
    }
    // 後部砲塔（艦尾側から末番…、艦橋寄りが背負い式で高い）
    for (let i = 0; i < p.turrets[1]; i++) {
      const cx = x0 + 58 + i * step;
      const lift = (p.heights[1][p.turrets[1] - 1 - i] || 0) * 13;
      s += turretSvg(cx, deckY - lift, turretW, turretH, -1, p.barrels, p.calibre);
    }
    // 中央砲塔（扶桑・伊勢型）
    for (let i = 0; i < (p.midTurrets || 0); i++) {
      s += turretSvg(x0 + span * (0.36 + i * 0.13), deckY - 4, turretW, turretH, i === 0 ? -1 : 1, p.barrels, p.calibre);
    }
    // 艦橋・煙突・マスト（煙突は艦橋後方へ本数分配置）
    const funnelZoneX = bridgeCx - p.bridgeW / 2 - 26;
    for (let i = 0; i < p.funnels; i++) {
      const w = (p.funnelWidths && p.funnelWidths[i]) || p.funnelW || 22;
      const style = p.funnelStyle === 'curved1' && i > 0 ? 'straight' : p.funnelStyle;
      s += funnelSvg(funnelZoneX - i * (w + 18), deckY, Math.min(w, 28), 38 - i * 2, style);
    }
    s += bridgeSvg(p, bridgeCx, deckY);
    if (p.masts >= 1) s += mastSvg(bridgeCx + p.bridgeW / 2 + 16, deckY, 62, p.radar);
    if (p.masts >= 2) s += mastSvg(x0 + span * 0.3, deckY, 56, false);
    if (p.catapult) {
      const cx = p.aftDeck ? x0 + span * 0.2 : x0 + span * 0.32;
      s += line(cx - 26, deckY - 8, cx + 26, deckY - 8, C.line, 2)
        + line(cx, deckY - 8, cx, deckY, C.superLo, 1.6)
        + line(cx + 20, deckY - 8, cx + 34, deckY - 26, C.superLo, 1.6);
    }
    if (p.aftDeck) s += rect(x0 + 26, deckY - 4, span * 0.26, 4, C.deckGrey, C.line, 0.9);
    if (p.torp) {
      const tx = x0 + span * 0.44;
      s += rect(tx - 16, deckY - 7, 32, 6, C.dark, C.line, 0.9)
        + line(tx - 20, deckY - 5, tx + 20, deckY - 5, C.line, 1.8);
    }
    s += aaMountsSvg(p, x0, x1, deckY);
    return s;
  }

  function renderSubmarine(p, x0, x1) {
    const cy = WL - 2;
    let s = path(`M${r2(x0 + 8)},${cy} Q${r2(x0 + 40)},${cy - 17} ${r2(x0 + 110)},${cy - 17} `
      + `L${r2(x1 - 110)},${cy - 17} Q${r2(x1 - 30)},${cy - 15} ${r2(x1)},${cy} `
      + `Q${r2(x1 - 40)},${cy + 13} ${r2(x1 - 120)},${cy + 13} L${r2(x0 + 110)},${cy + 13} `
      + `Q${r2(x0 + 36)},${cy + 11} ${r2(x0 + 8)},${cy} Z`, 'url(#shipHullGrad)', C.line, 1.4);
    const sailX = x0 + (x1 - x0) * 0.52;
    s += poly([[sailX - 26, cy - 16], [sailX - 18, cy - 42], [sailX + 20, cy - 42], [sailX + 28, cy - 16]], C.super, C.line, 1.2)
      + line(sailX, cy - 42, sailX, cy - 58, C.line, 2)
      + line(sailX, cy - 58, sailX + 10, cy - 58, C.line, 2);
    if (p.turrets[0] > 0) s += turretSvg(x1 - 150, cy - 15, 26, 10, 1, 1, 12);
    s += line(x0 + 30, cy - 8, x0 + 52, cy - 20, C.superLo, 2.4)
      + line(x1 - 60, cy + 6, x1 - 34, cy + 16, C.superLo, 2.4);
    return s;
  }

  function renderAuxiliary(p, x0, x1, deckY) {
    let s = hullSvg(p, x0, x1, deckY);
    const span = x1 - x0;
    if (p.tankerDeck) {
      s += rect(x0 + span * 0.18, deckY - 5, span * 0.62, 5, C.superLo, C.line, 0.9)
        + line(x0 + span * 0.18, deckY - 11, x0 + span * 0.8, deckY - 11, C.line, 1.6);
    } else {
      s += rect(x0 + span * 0.1, deckY - 8, span * 0.2, 8, C.superLo, C.line, 0.9)
        + rect(x0 + span * 0.68, deckY - 8, span * 0.2, 8, C.superLo, C.line, 0.9);
    }
    if (p.aftDeck) s += rect(x0 + 24, deckY - 14, span * 0.3, 5, C.deckGrey, C.line, 0.9);
    const bridgeCx = x0 + span * 0.52;
    for (let i = 0; i < p.funnels; i++) {
      s += funnelSvg(bridgeCx - 52 - i * 40, deckY, p.funnelW || 22, 40, p.funnelStyle);
    }
    s += bridgeSvg(p, bridgeCx, deckY);
    if (p.masts >= 1) s += mastSvg(x0 + span * 0.24, deckY, 52, false)
      + line(x0 + span * 0.24, deckY - 44, x0 + span * 0.12, deckY - 8, C.superLo, 1.4);
    if (p.masts >= 2) s += mastSvg(x0 + span * 0.78, deckY, 52, false)
      + line(x0 + span * 0.78, deckY - 44, x0 + span * 0.9, deckY - 8, C.superLo, 1.4);
    if (p.turrets[1] > 0) s += turretSvg(x0 + 56, deckY, 30, 12, -1, p.barrels, p.calibre);
    if (p.turrets[0] > 0) s += turretSvg(x1 - 56, deckY, 30, 12, 1, p.barrels, p.calibre);
    s += aaMountsSvg(p, x0, x1, deckY);
    return s;
  }

  // 描画本体。opts: { fire: boolean, spec, profile, className }
  function renderSvg(layout, classKey = '', opts = {}) {
    const p = deriveParams(layout, classKey, opts.spec || null, opts.profile || null);
    const span = 648 * p.len;
    const x0 = 360 - span / 2, x1 = 360 + span / 2;
    const deckY = p.kind === 'carrier' ? WL - p.freeboard - 16 : WL - p.freeboard;
    let body = '';
    if (p.kind === 'carrier') body = renderCarrier(p, x0, x1, deckY);
    else if (p.kind === 'submarine') body = renderSubmarine(p, x0, x1);
    else if (p.kind === 'auxiliary') body = renderAuxiliary(p, x0, x1, deckY);
    else body = renderGunship(p, x0, x1, deckY);
    const fire = opts.fire ? fireOverlaySvg(p, x0, x1, deckY) : '';
    const label = opts.className ? `${opts.className} ` : '';
    const aria = esc(`${label}パラメータ駆動艦影（右舷側面）${opts.fire ? ' 火災発生中' : ''}`);
    return `<svg class="side-svg ship-parametric-art" viewBox="0 0 720 170" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${aria}" `
      + `data-ship-art="parametric" data-class-key="${esc(classKey)}" data-layout="${esc(p.layout)}" `
      + `data-turrets="${p.turretTotal}" data-turrets-fore="${p.turrets[0]}" data-turrets-aft="${p.turrets[1]}" `
      + `data-funnels="${p.funnels}" data-funnel-style="${esc(p.funnelStyle)}" data-bridge="${esc(p.bridge)}" data-island-x="${p.bridge === 'island' ? p.islandX : ''}" data-island-w="${p.bridge === 'island' ? p.islandW : ''}" `
      + `data-fire="${opts.fire ? 1 : 0}">`
      + '<defs><linearGradient id="shipHullGrad" x1="0" y1="0" x2="0" y2="1">'
      + `<stop offset="0" stop-color="${C.hullHi}"/><stop offset="0.55" stop-color="${C.hull}"/>`
      + `<stop offset="1" stop-color="${C.hullLo}"/></linearGradient></defs>`
      + rect(0, 0, 720, 170, C.bg, null)
      + seaSvg(p) + body + fire + '</svg>';
  }

  global.SolomonShipParametricArt = {
    deriveParams,
    renderSvg,
    overrides: PARAM_OVERRIDES,
    overrideKeys: Object.keys(PARAM_OVERRIDES),
    layoutDefaults: LAYOUT_DEFAULTS
  };
})(window);
