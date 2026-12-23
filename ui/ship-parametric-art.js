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
// 標準仕様（2026-12-18 第3版、試作 ship-visual-preview/v3.html をユーザーが
// 「かなり良くなりました」と確定）: 洋上背景（空・海のグラデーションと
// 水平線の光）、海面反射（艦影の上下反転＋フェード、詳細モードは波の
// 歪み付き）、陰影・質感（船体グラデーション＋上下・左右の陰影、錆・
// 舷窓・外板線）、接地感（船体下の影・舷側の白波・艦首波・航跡）、
// 輪郭の精密化（シアー＝艦首・艦尾の反り、艦橋の段差、煙突の傾斜）、
// 細部の描き込み控えめ（手すり・測距儀・探照灯・艦載艇・クレーン・
// アンカー・爆雷軌条等、史実にないものは描かない）。右舷・艦首右、
// 艦は明るい軍艦色を維持、艦底の赤は水面下に隠し水線に薄い帯のみ、
// 甲板上航空機なし、文字・ラベル・国旗なし、消火放水なし。
// 一覧描画（識別図譜）は軽量モード（歪みフィルタなし・細部間引き）、
// 艦艇詳細・兵器図鑑は詳細モード。opts.detail: 'light' | 'full'。
// 電探は年代・改装で切り替える（RADAR_TABLE 参照）: 陣営×艦種別に
// 実用化・普及年を持ち、1935年は全艦描かない。対潜・電探強化改装は
// 年代・陣営・艦種・改装可否を検証した場合のみ前倒しし、対空改装
// （aa_1943/aa_1944）だけでは電探にならない。opts.year は表示年代
// （識別図譜=表示中の年代、艦艇詳細=現在年代）、opts.refits は施工済み
// 改装キー配列。未指定時は艦級の掲載年（catalogYear/minYear）で判定する。
// 火災表現は炎・煙オーバーレイで、艦艇詳細で火災発生中のみ重ねる。
// 被弾・大破表現も艦艇詳細のみ。判定は assessDamage（閾値は
// DAMAGE_THRESHOLDS に一箇所集約、実プレイで調整可能）。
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

  // 被弾・大破の判定閾値（2026-12-16承認の推し案）。
  // 根拠: 区画平均HPの損傷率10%は小破〜中破の境目として目に見える被弾、
  // 50%は戦闘力半減級の大破。浸水・傾斜は既存 condition 判定
  // （大破: 傾斜15度以上・予備浮力28%以下、射撃不能: 傾斜12度以上）に
  // 寄せ、絵が状態表示と食い違わない範囲で大破条件に加える。
  const DAMAGE_THRESHOLDS = {
    hitDamageRatio: 0.10,      // 被弾: 区画平均損傷率10%以上
    heavyDamageRatio: 0.50,    // 大破: 区画平均損傷率50%以上
    heavyListDeg: 12,          // 大破: 傾斜12度以上（主砲射撃不能の境目）
    heavyBuoyancyRatio: 0.35,  // 大破: 予備浮力35%以下（沈没間際28%の手前）
    heavyFloodSum: 6,          // 大破: 浸水Lv合計6以上（浮力不明時の代替）
    hitFloodSum: 3             // 被弾: 浸水Lv合計3以上（損傷率が低くても）
  };
  // ship: {parts:[{hp,fire,flood}], listDeg, counterFloodCount}
  // spec: 艦級データ（buoyancy）。stats: getShipEffectiveStats の結果（任意）。
  // 戻り値 {stage:0通常|1被弾|2大破, damageRatio, floodSum, listDeg, trimDeg, buoyancyRatio}
  function assessDamage(ship, spec, stats) {
    const parts = (ship && ship.parts) || [];
    const finite = (v, fallback = 0) => (Number.isFinite(Number(v)) && v != null && v !== '' ? Number(v) : fallback);
    const hpOf = (part) => (part && Number.isFinite(Number(part.hp)) && part.hp != null ? clamp(part.hp, 0, 100) : 100);
    const damageRatio = parts.length
      ? Math.round((1 - parts.reduce((a, part) => a + hpOf(part), 0) / (parts.length * 100)) * 10000) / 10000 : 0;
    const floodSum = parts.reduce((a, part) => a + Math.max(0, finite(part && part.flood)), 0);
    const listDeg = finite(stats && stats.listDeg != null ? stats.listDeg : ship && ship.listDeg);
    // 浮力の代替計算は getShipEffectiveStats と同じ既定値（buoyancy欠落時35）に寄せる。
    const specBuoyancy = spec && Number(spec.buoyancy) > 0 ? Number(spec.buoyancy) : 35;
    let trimDeg = finite(stats && stats.trimDeg);
    if (!(stats && stats.trimDeg != null)) {
      // stats欠落経路でも前後浸水の偏りからトリムを代替計算する（ships.jsと同じ式）。
      let fore = 0, aft = 0;
      parts.forEach((part) => {
        const f = Math.max(0, finite(part && part.flood)) * 13;
        if (part && part.pos === 'fore') fore += f;
        else if (part && part.pos === 'aft') aft += f;
      });
      trimDeg = Math.round(((fore - aft) / Math.max(15, specBuoyancy)) * 18 * 10) / 10;
    }
    let buoyancyRatio = null;
    if (stats && Number(stats.maxBuoyancy) > 0 && Number.isFinite(Number(stats.remainingBuoyancy))) {
      buoyancyRatio = clamp(Number(stats.remainingBuoyancy) / Number(stats.maxBuoyancy), 0, 1);
    } else if (spec || floodSum > 0 || (ship && ship.counterFloodCount)) {
      const lost = floodSum * 13 + Math.max(0, finite(ship && ship.counterFloodCount)) * specBuoyancy * 0.14;
      buoyancyRatio = clamp(1 - lost / specBuoyancy, 0, 1);
    }
    const t = DAMAGE_THRESHOLDS;
    let stage = 0;
    if (damageRatio >= t.heavyDamageRatio || Math.abs(listDeg) >= t.heavyListDeg
      || (buoyancyRatio != null && buoyancyRatio <= t.heavyBuoyancyRatio)
      || floodSum >= t.heavyFloodSum) stage = 2;
    else if (damageRatio >= t.hitDamageRatio || floodSum >= t.hitFloodSum) stage = 1;
    // 状態表示（condition/severity）と絵を食い違わせない: 大破（severity3以上）は
    // 火災・機関全滅・舵故障だけでも大破絵、中破（severity2）は最低でも被弾絵にする。
    // severityの算出自体は ships.js 側が正本で、ここでは再実装しない。
    const severity = finite(stats && stats.severity, -1);
    if (severity >= 3) stage = 2;
    else if (severity === 2 && stage < 1) stage = 1;
    return { stage, damageRatio, floodSum, listDeg, trimDeg, buoyancyRatio };
  }

  // 主要艦級の個別パラメータ（考証済み）。導出値へ上書きする。
  // turrets: [前部基数, 後部基数] / heights: 前部・後部の高さ段（背負い式）
  const PARAM_OVERRIDES = {
    // 豪州・RIN・タイ専用艦級（2026-12-16）
    au_county_ca: { len: 0.94, turrets: [2, 2], heights: [[0, 1], [1, 0]], barrels: 2, funnels: 2, bridge: 'tower', catapult: true, torp: true },
    au_leander_cl: { len: 0.88, turrets: [2, 2], heights: [[0, 1], [1, 0]], barrels: 2, funnels: 2, bridge: 'tower', catapult: true, torp: true },
    au_vw_dd: { len: 0.72, turrets: [2, 2], barrels: 1, funnels: 2, bridge: 'low', torp: true },
    au_albatross_av: { len: 0.82, freeboard: 26, turrets: [1, 1], barrels: 1, funnels: 1, bridge: 'tower', catapult: true },
    au_grimsby_sloop: { len: 0.68, turrets: [1, 1], barrels: 1, funnels: 1, bridge: 'low' },
    au_bathurst_corvette: { len: 0.62, turrets: [1, 0], barrels: 1, funnels: 1, bridge: 'low' },
    au_n_dd: { len: 0.78, turrets: [2, 2], barrels: 1, funnels: 1, bridge: 'tower', torp: true },
    au_tribal_dd: { len: 0.8, turrets: [2, 2], heights: [[0, 1], [1, 0]], barrels: 2, funnels: 1, bridge: 'tower', torp: true },
    rin_sloop: { len: 0.66, turrets: [1, 1], barrels: 1, funnels: 1, bridge: 'low' },
    rin_bangor_ms: { len: 0.6, turrets: [1, 0], barrels: 1, funnels: 1, bridge: 'low' },
    rin_bathurst_corvette: { len: 0.62, turrets: [1, 0], barrels: 1, funnels: 1, bridge: 'low', masts: 2 },
    rin_river_ff: { len: 0.7, turrets: [1, 1], barrels: 1, funnels: 1, bridge: 'tower' },
    th_rattanakosin_gunboat: { len: 0.64, turrets: [1, 1], barrels: 1, funnels: 1, bridge: 'low', torp: true },
    th_phra_ruang_dd: { len: 0.7, turrets: [2, 1], barrels: 1, funnels: 2, bridge: 'low', torp: true },
    th_maeklong_sloop: { len: 0.66, turrets: [1, 1], barrels: 1, funnels: 1, bridge: 'tower', torp: true },
    th_thonburi_cds: { len: 0.72, freeboard: 22, turrets: [1, 1], barrels: 2, funnels: 1, funnelW: 24, bridge: 'tower' },
    th_trad_tb: { len: 0.58, turrets: [1, 0], barrels: 1, funnels: 1, bridge: 'low', torp: true },
    th_matchanu_ss: { len: 0.56, turrets: [1, 0], barrels: 1, funnels: 0, bridge: 'low', torp: true },
    // 鳳翔: 平甲板・島型艦橋なし・右舷3本倒伏煙突・甲板下艦橋・主檣1本・
    // 14cm単装砲4門ケースメート式（艦首側2・艦尾側2）、全長168.25m
    hosho_cv: { len: 0.82, freeboard: 24, deckRatio: 0.94, bridge: 'underdeck', funnels: 3, funnelStyle: 'folded', funnelW: 34, masts: 1, casemates: [2, 2], hangar: 'closed' },
    // 鳳翔1944年延長後: 船体全長168.25mに対し飛行甲板180.8m。14cm砲ケースメートは撤去済み、25mm機銃群と電探を描く。
    hosho_1944_cv: { len: 0.84, freeboard: 24, deckRatio: 1.0, bridge: 'underdeck', funnels: 3, funnelStyle: 'folded', funnelW: 34, masts: 1, casemates: [0, 0], aaMounts: 4, hangar: 'closed' },
    ryujo_cv: { len: 0.86, deckRatio: 0.92, bridge: 'underdeck', funnels: 2, funnelStyle: 'side', masts: 1 },
    ryujo_1935_cv: { len: 0.85, deckRatio: 0.9, bridge: 'underdeck', funnels: 2, funnelStyle: 'side', masts: 1 },
    akagi_cv: { len: 0.99, bridge: 'island', islandX: 0.6, islandW: 28, islandH: 26, funnels: 1, funnelStyle: 'side', casemates: [3, 3] },
    akagi_3deck_cv: { len: 0.99, bridge: 'none', deckLevels: 3, deckRatio: 0.73, funnels: 2, funnelStyle: 'side', turrets: [1, 0], barrels: 2, casemates: [0, 3] },
    kaga_cv: { len: 0.98, bridge: 'island', islandX: 0.63, islandW: 30, islandH: 28, funnels: 1, funnelStyle: 'side', casemates: [5, 5] },
    // 加賀は煙突でなく両舷の長い排煙路で艦尾排煙。上段甲板は全長の約72%。
    kaga_3deck_cv: { len: 0.98, bridge: 'none', deckLevels: 3, deckRatio: 0.72, funnels: 0, exhaustDuct: true, turrets: [1, 0], barrels: 2, casemates: [0, 3] },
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
    ise_hybrid_bb: { len: 0.95, turrets: [2, 0], midTurrets: 2, heights: [[0, 1], []], barrels: 2, calibre: 36, funnels: 1, bridge: 'pagoda', bridgeH: 68, aftDeck: true, catapult: true }, // 5・6番砲塔撤去、1〜4番残存・後部飛行甲板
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
    // 改装前（2026-12-23改装第2段階）: 青葉は連装3基、古鷹は単装6基（射出機は装備済み）
    aoba_early_ca: { len: 0.9, turrets: [2, 1], heights: [[0, 1], [0]], barrels: 2, funnels: 2, funnelStyle: 'curved1', bridge: 'castle' },
    furutaka_early_ca: { len: 0.9, turrets: [3, 3], heights: [[0, 1, 0], [0, 1, 0]], barrels: 1, funnels: 2, funnelStyle: 'curved1', bridge: 'castle' },
    // 大和型3時期: ①副砲4基・機銃少なめ、②両舷副砲撤去・高角砲／機銃増備、
    // ③機銃さらに増設。水偵はほぼ降ろされていたが射出機は残っていた。
    yamato_bb: { len: 1.0, freeboard: 26, turrets: [2, 1], heights: [[0, 1], [0]], barrels: 3, funnels: 1, funnelW: 27, bridge: 'pagoda', bridgeW: 50, bridgeH: 70, aaMounts: 4 },
    yamato_1944_bb: { len: 1.0, freeboard: 26, turrets: [2, 1], heights: [[0, 1], [0]], barrels: 3, funnels: 1, funnelW: 27, bridge: 'pagoda', bridgeW: 50, bridgeH: 70, aaMounts: 7 },
    yamato_1945_bb: { len: 1.0, freeboard: 26, turrets: [2, 1], heights: [[0, 1], [0]], barrels: 3, funnels: 1, funnelW: 27, bridge: 'pagoda', bridgeW: 50, bridgeH: 70, aaMounts: 8, catapult: true },
    nagato_bb: { len: 0.95, freeboard: 25, turrets: [2, 2], heights: [[0, 1], [1, 0]], barrels: 2, calibre: 41, funnels: 2, funnelWidths: [20, 18], funnelStyle: 'straight', bridge: 'pagoda', bridgeX: 0.57, bridgeW: 48, bridgeH: 68 },
    nagato_1935_bb: { len: 0.95, freeboard: 25, turrets: [2, 2], heights: [[0, 1], [1, 0]], barrels: 2, calibre: 41, funnels: 2, funnelWidths: [20, 18], funnelStyle: 'straight', bridge: 'pagoda', bridgeX: 0.57, bridgeW: 48, bridgeH: 60 },
    nagato_1944_bb: { len: 0.95, freeboard: 25, turrets: [2, 2], heights: [[0, 1], [1, 0]], barrels: 2, calibre: 41, funnels: 2, funnelWidths: [20, 18], funnelStyle: 'straight', bridge: 'pagoda', bridgeX: 0.57, bridgeW: 48, bridgeH: 68, aaMounts: 7 },
    kongo_bb: { len: 0.97, turrets: [2, 2], heights: [[0, 1], [1, 0]], funnels: 2, bridge: 'pagoda', bridgeH: 72 },
    kongo_1944_bb: { len: 0.97, turrets: [2, 2], heights: [[0, 1], [1, 0]], funnels: 2, bridge: 'pagoda', bridgeH: 72, aaMounts: 7 },
    kongo_1935_bb: { len: 0.96, turrets: [2, 2], heights: [[0, 1], [1, 0]], funnels: 3, bridge: 'pagoda', bridgeH: 68 },
    fuso_bb: { len: 0.94, turrets: [2, 2], midTurrets: 2, heights: [[0, 1], [1, 0]], funnels: 1, bridge: 'pagoda', bridgeH: 82 },
    fuso_1944_bb: { len: 0.94, turrets: [2, 2], midTurrets: 2, heights: [[0, 1], [1, 0]], funnels: 1, bridge: 'pagoda', bridgeH: 82, aaMounts: 7 },
    fuso_1935_bb: { len: 0.94, turrets: [2, 2], midTurrets: 2, heights: [[0, 1], [1, 0]], funnels: 1, bridge: 'pagoda', bridgeH: 78 },
    ise_bb: { len: 0.945, turrets: [2, 2], midTurrets: 2, heights: [[0, 1], [1, 0]], funnels: 1, bridge: 'pagoda', bridgeH: 76 },
    ise_1935_bb: { len: 0.94, turrets: [2, 2], midTurrets: 2, heights: [[0, 1], [1, 0]], funnels: 2, bridge: 'pagoda', bridgeH: 72 },
    kuma_cl: { funnels: 3, turrets: [2, 3], heights: [[0, 1], [1, 0, 0]], barrels: 1 },
    tama_aa_cl: { funnels: 3, turrets: [2, 2], heights: [[0, 1], [1, 0]], barrels: 1, aaMounts: 5 },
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
    arromanches_cv: { len: 0.9, deckRatio: 0.93, bridge: 'island', islandX: 0.56, funnels: 1, funnelStyle: 'island' },
    // ---- 残り全艦級の個別上書き（補助・小艦艇・中国・ソ連含む229艦級） ----
    yugumo_dd: { len: 0.88, freeboard: 18, bridge: 'tower', bridgeH: 36, funnels: 2, turrets: [1, 2], barrels: 2, calibre: 12.7, torp: true, masts: 2, heights: [[0], [1, 0]] }, // 夕雲型駆逐艦
    kagero_dd: { len: 0.876, freeboard: 18, bridge: 'tower', bridgeH: 36, funnels: 2, turrets: [1, 2], barrels: 2, calibre: 12.7, torp: true, masts: 2, heights: [[0], [1, 0]] }, // 陽炎型駆逐艦
    asashio_dd: { len: 0.874, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 2, turrets: [1, 2], barrels: 2, calibre: 12.7, torp: true, masts: 2, heights: [[0], [1, 0]] }, // 朝潮型駆逐艦
    shiratsuyu_dd: { len: 0.871, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 2, turrets: [1, 2], barrels: 2, calibre: 12.7, torp: true, masts: 2, heights: [[0], [1, 0]] }, // 白露型駆逐艦
    hatsuharu_dd: { len: 0.871, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 2, turrets: [1, 2], barrels: 2, calibre: 12.7, torp: true, masts: 2, heights: [[0], [1, 0]] }, // 初春型駆逐艦
    mutsuki_dd: { len: 0.861, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 2, turrets: [2, 2], barrels: 1, calibre: 12, torp: true, masts: 2, heights: [[0, 1], [1, 0]] }, // 睦月型駆逐艦
    kamikaze_dd: { len: 0.871, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 2, turrets: [2, 2], barrels: 1, calibre: 12, torp: true, masts: 2, heights: [[0, 1], [1, 0]] }, // 神風型駆逐艦
    pb_patrol: { len: 0.868, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [1, 1], barrels: 1, calibre: 12, masts: 2, heights: [[0], [0]] }, // 第一号型哨戒艇
    aux_gunboat: { len: 0.869, freeboard: 17, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [1, 0], barrels: 1, calibre: 12, heights: [[0], []] }, // 特設砲艦（艦首12cm単装砲1門）
    aux_subchaser: { len: 0.78, freeboard: 14, bridge: 'merchant', funnels: 1, funnelW: 16, masts: 1, turrets: [1, 0], barrels: 1, calibre: 8, heights: [[0], []] }, // 特設駆潜艇
    su_patrol_ship: { len: 0.86, freeboard: 16, bridge: 'merchant', funnels: 1, funnelW: 20, masts: 2, turrets: [1, 1], barrels: 1, calibre: 10.2, heights: [[0], [0]] }, // 国境警備哨戒艦
    ao_high_speed: { len: 0.902, freeboard: 19, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, tankerDeck: true, turrets: [1, 1], barrels: 1, heights: [[0], [0]] }, // 高速タンカー（川崎型）
    ao_tl1: { len: 0.9, freeboard: 19, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, tankerDeck: true, turrets: [1, 1], barrels: 1, heights: [[0], [0]] }, // TL1型タンカー（1TL戦時標準）
    ao_tl2: { len: 0.89, freeboard: 19, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, tankerDeck: true, turrets: [1, 1], barrels: 1, heights: [[0], [0]] }, // TL2型タンカー（2TL戦時標準）
    jp_requisitioned_tp: { len: 0.85, freeboard: 19, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [0, 0], barrels: 1, heights: [[], []] }, // 日本徴用輸送船
    us_requisitioned_tp: { len: 0.89, freeboard: 20, bridge: 'merchant', funnels: 1, funnelW: 25, masts: 2, turrets: [0, 0], barrels: 1, heights: [[], []] }, // 米国徴用輸送船
    uk_requisitioned_tp: { len: 0.885, freeboard: 20, bridge: 'merchant', funnels: 1, funnelW: 24, masts: 2, turrets: [0, 0], barrels: 1, heights: [[], []] }, // 英国徴用輸送船
    nl_requisitioned_tp: { len: 0.83, freeboard: 19, bridge: 'merchant', funnels: 1, funnelW: 21, masts: 2, turrets: [0, 0], barrels: 1, heights: [[], []] }, // 蘭印徴用輸送船
    au_requisitioned_tp: { len: 0.8, freeboard: 18, bridge: 'merchant', funnels: 1, funnelW: 21, masts: 2, turrets: [0, 0], barrels: 1, heights: [[], []] }, // 豪州徴用輸送船
    it_requisitioned_tp: { len: 0.86, freeboard: 20, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [0, 0], barrels: 1, heights: [[], []] }, // イタリア徴用輸送船
    de_requisitioned_tp: { len: 0.875, freeboard: 19, bridge: 'merchant', funnels: 1, funnelW: 22, masts: 2, turrets: [0, 0], barrels: 1, heights: [[], []] }, // ドイツ徴用輸送船
    cn_requisitioned_tp: { len: 0.74, freeboard: 17, bridge: 'merchant', funnels: 1, funnelW: 19, masts: 2, turrets: [0, 0], barrels: 1, heights: [[], []] }, // 中華民国徴用輸送船
    ccp_requisitioned_tp: { len: 0.66, freeboard: 15, bridge: 'merchant', funnels: 1, funnelW: 17, masts: 1, turrets: [0, 0], barrels: 1, heights: [[], []] }, // 中国共産党軍徴用輸送船
    man_requisitioned_tp: { len: 0.82, freeboard: 18, bridge: 'merchant', funnels: 1, funnelW: 21, masts: 2, turrets: [0, 0], barrels: 1, heights: [[], []] }, // 満州国徴用輸送船
    th_requisitioned_tp: { len: 0.71, freeboard: 16, bridge: 'merchant', funnels: 1, funnelW: 18, masts: 1, turrets: [0, 0], barrels: 1, heights: [[], []] }, // タイ徴用輸送船
    fr_requisitioned_tp: { len: 0.865, freeboard: 20, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [0, 0], barrels: 1, heights: [[], []] }, // 仏印徴用輸送船
    su_requisitioned_tp: { len: 0.81, freeboard: 18, bridge: 'merchant', funnels: 1, funnelW: 22, masts: 2, turrets: [0, 0], barrels: 1, heights: [[], []] }, // ソ連徴用輸送船
    tp_transport: { len: 0.894, freeboard: 19, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [0, 0], barrels: 1, heights: [[], []] }, // 特設輸送船
    tp_high_speed_cargo: { len: 0.892, freeboard: 19, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [1, 1], barrels: 1, heights: [[0], [0]] }, // 高速貨物船（崎戸丸・畿内丸級）
    tp_1a_standard: { len: 0.895, freeboard: 19, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [1, 0], barrels: 1, heights: [[0], []] }, // 1A型輸送船（1A戦時標準）
    tp_2a_standard: { len: 0.895, freeboard: 18, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [1, 0], barrels: 1, heights: [[0], []] }, // 2A型輸送船（2A戦時標準）
    tp_aa_escort_ship: { len: 0.896, freeboard: 19, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [1, 1], barrels: 2, heights: [[0], [0]] }, // 防空基幹船（高角砲・機銃増備船）
    lsv_shinshumaru: { len: 0.909, freeboard: 19, bridge: 'tower', funnels: 1, funnelW: 23, masts: 2, aftDeck: true, turrets: [1, 0], barrels: 1, heights: [[0], []] }, // 陸軍特殊船 神州丸
    lsv_akitsumaru: { len: 0.91, freeboard: 20, bridge: 'tower', funnels: 1, funnelW: 23, masts: 2, aftDeck: true, turrets: [1, 0], barrels: 1, deckRatio: 0.5, heights: [[0], []] }, // 陸軍特殊船 あきつ丸
    lsv_nigitsumaru: { len: 0.905, freeboard: 20, bridge: 'tower', funnels: 1, funnelW: 23, masts: 2, aftDeck: true, turrets: [1, 0], barrels: 1, heights: [[0], []] }, // 陸軍特殊船 にぎつ丸
    lsv_kumanomaru: { len: 0.907, freeboard: 20, bridge: 'tower', funnels: 1, funnelW: 23, masts: 2, aftDeck: true, turrets: [1, 0], barrels: 1, heights: [[0], []] }, // 陸軍特殊船 熊野丸
    av_kamikawa: { len: 0.909, freeboard: 19, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, catapult: true, aftDeck: true, turrets: [1, 1], barrels: 1, heights: [[0], [0]] }, // 特設水上機母艦（神川丸級）
    aux_cruiser: { len: 0.903, freeboard: 19, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [2, 2], barrels: 1, catapult: true, heights: [[0, 1], [1, 0]] }, // 特設巡洋艦（報国丸・愛国丸級）
    akashi_ar: { len: 0.907, freeboard: 20, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [1, 1], barrels: 2, calibre: 12.7, heights: [[0], [0]] }, // 工作艦 明石（制式工作艦）
    asahi_ar: { len: 0.88, freeboard: 21, bridge: 'box', funnels: 1, funnelW: 23, masts: 2, turrets: [0, 0], barrels: 0, heights: [[], []] }, // 工作艦時代: 主砲・副砲撤去済み、煙突1本 // 工作艦 朝日（旧式戦艦改造・追加建造不可）
    mamiya_af: { len: 0.904, freeboard: 20, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [1, 1], barrels: 1, heights: [[0], [0]] }, // 給糧艦 間宮
    irako_af: { len: 0.899, freeboard: 19, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [1, 1], barrels: 1, heights: [[0], [0]] }, // 給糧艦 伊良湖
    kaidai_ss: { len: 0.856, freeboard: 18, bridge: 'sail', turrets: [1, 0], barrels: 1, heights: [[0], []] }, // 海大型大型潜水艦（伊号海大1〜5型）
    i_boat_ss: { len: 0.854, freeboard: 18, bridge: 'sail', turrets: [1, 0], barrels: 1, heights: [[0], []] }, // 伊号大型潜水艦（巡潜甲・乙型）
    i_boat_c_ss: { len: 0.852, freeboard: 18, bridge: 'sail', turrets: [1, 0], barrels: 1, heights: [[0], []] }, // 伊号大型潜水艦（巡潜丙型・甲標的母潜）
    ro_boat_ss: { len: 0.836, freeboard: 17, bridge: 'sail', turrets: [1, 0], barrels: 1, heights: [[0], []] }, // 呂号中型潜水艦（海中・呂百型）
    i400_ss: { len: 0.879, freeboard: 19, bridge: 'sail', turrets: [0, 1], barrels: 1, catapult: true, heights: [[], [0]] }, // 伊400型潜水艦（潜特型）
    i201_ss: { len: 0.859, freeboard: 18, bridge: 'sail', turrets: [0, 0], barrels: 0, heights: [[], []] }, // 伊201型潜水艦（潜高型）
    maruyu_ss: { len: 0.68, freeboard: 17, bridge: 'sail', turrets: [0, 0], barrels: 0, heights: [[], []] }, // 三式潜航輸送艇（まるゆ）
    kohyoteki_ss: { len: 0.68, freeboard: 16, bridge: 'sail', turrets: [0, 0], barrels: 0, heights: [[], []] }, // 甲標的（特殊潜航艇）
    koryu_ss: { len: 0.68, freeboard: 16, bridge: 'sail', turrets: [0, 0], barrels: 0, heights: [[], []] }, // 蛟龍（特殊潜航艇・丁型）
    agano_cl: { len: 0.949, freeboard: 20, bridge: 'tower', bridgeH: 52, funnels: 1, funnelStyle: 'curved1', turrets: [2, 1], barrels: 2, calibre: 15.2, torp: true, catapult: true, masts: 2, heights: [[0, 1], [0]], funnelW: 28 }, // 阿賀野型軽巡洋艦
    oyodo_cl: { len: 0.948, freeboard: 20, bridge: 'tower', bridgeH: 52, funnels: 1, funnelStyle: 'curved1', turrets: [2, 0], barrels: 2, calibre: 15.5, catapult: true, masts: 2, heights: [[0, 1], []], funnelW: 28, aftDeck: true }, // 大淀型軽巡洋艦
    matsu_dd: { len: 0.868, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 2, turrets: [1, 1], barrels: 2, calibre: 12.7, torp: true, masts: 2, heights: [[0], [0]] }, // 松型駆逐艦
    kaibokan_de: { len: 0.865, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [1, 1], barrels: 1, calibre: 12, masts: 2, heights: [[0], [0]] }, // 海防艦（丙・丁型）
    ro35_ss: { len: 0.843, freeboard: 17, bridge: 'sail', turrets: [0, 0], barrels: 0, heights: [[], []] }, // 呂三五型潜水艦
    mizuho_cs: { len: 0.912, freeboard: 20, bridge: 'tower', bridgeH: 36, funnels: 2, turrets: [2, 0], barrels: 2, calibre: 12.7, masts: 2, catapult: true, aftDeck: true, heights: [[0, 1], []] }, // 瑞穂型水上機母艦
    nisshin_cs: { len: 0.913, freeboard: 20, bridge: 'tower', bridgeH: 36, funnels: 2, turrets: [2, 0], barrels: 2, calibre: 12.7, masts: 2, catapult: true, aftDeck: true, heights: [[0, 1], []] }, // 日進型水上機母艦
    akitsushima_av: { len: 0.895, freeboard: 19, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, catapult: true, aftDeck: true, turrets: [1, 1], barrels: 2, heights: [[0], [0]] }, // 秋津洲型飛行艇母艦
    katori_cl: { len: 0.932, freeboard: 19, bridge: 'tower', bridgeH: 52, funnels: 1, funnelStyle: 'curved1', turrets: [1, 1], barrels: 2, calibre: 14, torp: true, catapult: true, masts: 2, heights: [[0], [0]] }, // 香取型練習巡洋艦
    katori_asw_cl: { len: 0.932, freeboard: 19, bridge: 'tower', bridgeH: 52, funnels: 1, funnelStyle: 'curved1', turrets: [1, 1], barrels: 2, calibre: 14, torp: false, catapult: true, masts: 2, heights: [[0], [0]] }, // 香取型対潜掃討艦（魚雷撤去・カタパルト残存）
    mogami_aviation_ca: { len: 0.969, freeboard: 22, bridge: 'castle', bridgeH: 52, funnels: 1, funnelStyle: 'curved1', turrets: [3, 0], barrels: 2, calibre: 20.3, torp: true, catapult: true, masts: 2, heights: [[0, 1, 0], []], funnelW: 29, aftDeck: true }, // 最上型航空巡洋艦（改装型）
    minekaze_dd: { len: 0.866, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 2, turrets: [2, 2], barrels: 1, calibre: 12, torp: true, masts: 2, heights: [[0, 1], [1, 0]] }, // 峯風型駆逐艦
    wakatake_dd: { len: 0.871, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 2, turrets: [1, 2], barrels: 1, calibre: 12, torp: true, masts: 2, heights: [[0], [1, 0]] }, // 若竹型駆逐艦
    fuyutsuki_dd: { len: 0.887, freeboard: 18, bridge: 'tower', bridgeH: 36, funnels: 2, turrets: [2, 2], barrels: 2, calibre: 10, torp: true, masts: 2, heights: [[0, 1], [1, 0]] }, // 冬月型駆逐艦
    tachibana_dd: { len: 0.872, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 2, turrets: [1, 1], barrels: 2, calibre: 12.7, torp: true, masts: 2, heights: [[0], [0]] }, // 橘型駆逐艦
    shimushu_de: { len: 0.866, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [2, 1], barrels: 1, calibre: 12, masts: 2, heights: [[0, 1], [0]] }, // 占守型海防艦
    etorofu_de: { len: 0.861, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [2, 1], barrels: 1, calibre: 12, masts: 2, heights: [[0, 1], [0]] }, // 択捉型海防艦
    mikura_de: { len: 0.864, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [2, 1], barrels: 1, calibre: 12, masts: 2, heights: [[0, 1], [0]] }, // 御蔵型海防艦
    hiburi_de: { len: 0.859, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [1, 1], barrels: 1, calibre: 12, masts: 2, heights: [[0], [0]] }, // 日振型海防艦
    ukuru_de: { len: 0.862, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [1, 1], barrels: 1, calibre: 12, masts: 2, heights: [[0], [0]] }, // 鵜来型海防艦
    i121_ss: { len: 0.85, freeboard: 18, bridge: 'sail', turrets: [1, 0], barrels: 1, heights: [[0], []] }, // 伊121型機雷敷設潜水艦
    ro100_ss: { len: 0.836, freeboard: 17, bridge: 'sail', turrets: [0, 0], barrels: 0, heights: [[], []] }, // 呂百型潜水艦
    i351_ss: { len: 0.872, freeboard: 18, bridge: 'sail', turrets: [0, 0], barrels: 0, heights: [[], []] }, // 伊351型輸送潜水艦
    i361_ss: { len: 0.849, freeboard: 18, bridge: 'sail', turrets: [1, 0], barrels: 1, heights: [[0], []] }, // 伊361型輸送潜水艦
    kaiten_ss: { len: 0.68, freeboard: 16, bridge: 'sail', turrets: [0, 0], barrels: 0, heights: [[], []] }, // 回天（人間魚雷）
    kairyu_ss: { len: 0.68, freeboard: 16, bridge: 'sail', turrets: [0, 0], barrels: 0, heights: [[], []] }, // 海龍（特殊潜航艇）
    hayasui_ao: { len: 0.908, freeboard: 19, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, tankerDeck: true, turrets: [1, 1], barrels: 1, heights: [[0], [0]] }, // 速吸型給油艦
    kamoi_ao: { len: 0.9, freeboard: 19, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, tankerDeck: true, turrets: [1, 1], barrels: 1, heights: [[0], [0]] }, // 神威型給油艦
    shiretoko_ao: { len: 0.906, freeboard: 19, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, tankerDeck: true, turrets: [1, 1], barrels: 1, heights: [[0], [0]] }, // 知床型給油艦
    notoro_ao: { len: 0.906, freeboard: 19, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, tankerDeck: true, turrets: [1, 1], barrels: 1, heights: [[0], [0]] }, // 能登呂型給油艦
    jingei_as: { len: 0.9, freeboard: 19, bridge: 'merchant', funnels: 2, funnelW: 23, masts: 2, turrets: [2, 2], barrels: 1, heights: [[0, 1], [1, 0]] }, // 迅鯨型潜水母艦
    taigei_as: { len: 0.909, freeboard: 20, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 1, turrets: [1, 1], barrels: 2, heights: [[0], [0]] }, // 大鯨型潜水母艦
    kashino_af: { len: 0.902, freeboard: 20, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [0, 1], barrels: 1, heights: [[], [0]] }, // 樫野型運送艦
    akatsuki_dd: { len: 0.868, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 2, turrets: [1, 2], barrels: 2, calibre: 12.7, torp: true, masts: 2, heights: [[0], [1, 0]] }, // 暁型駆逐艦
    momi_dd: { len: 0.858, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 2, turrets: [1, 2], barrels: 1, calibre: 12, torp: true, masts: 2, heights: [[0], [1, 0]] }, // 樅型駆逐艦
    chidori_tb: { len: 0.848, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [2, 1], barrels: 1, calibre: 12, torp: true, masts: 2, heights: [[0, 1], [0]] }, // 千鳥型水雷艇
    otori_tb: { len: 0.864, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [2, 1], barrels: 1, calibre: 12, torp: true, masts: 2, heights: [[0, 1], [0]] }, // 鴻型水雷艇
    maya_aa_ca: { len: 0.965, freeboard: 23, bridge: 'castle', bridgeH: 48, funnels: 2, funnelStyle: 'curved1', turrets: [2, 2], barrels: 2, calibre: 20.3, torp: true, catapult: true, masts: 2, heights: [[0, 1], [1, 0]], funnelWidths: [26, 21], bridgeX: 0.58, bridgeW: 64 }, // 摩耶型防空重巡洋艦
    kitakami_torpedo_cl: { len: 0.935, freeboard: 19, bridge: 'tower', bridgeH: 52, funnels: 3, funnelStyle: 'curved1', turrets: [1, 1], barrels: 1, calibre: 14, torp: true, masts: 2, heights: [[0], [0]] }, // 北上型重雷装巡洋艦
    isuzu_aa_cl: { len: 0.939, freeboard: 19, bridge: 'tower', bridgeH: 52, funnels: 3, funnelStyle: 'curved1', turrets: [2, 1], barrels: 2, calibre: 12.7, torp: true, masts: 2, heights: [[0, 1], [0]] }, // 五十鈴型防空軽巡洋艦
    transport_no1: { len: 0.879, freeboard: 18, bridge: 'tower', funnels: 1, funnelW: 23, masts: 2, aftDeck: true, turrets: [1, 0], barrels: 1, heights: [[0], []] }, // 一等輸送艦（第一号型）
    transport_no2: { len: 0.873, freeboard: 17, bridge: 'tower', funnels: 1, funnelW: 23, masts: 2, aftDeck: true, turrets: [1, 0], barrels: 1, heights: [[0], []] }, // 二等輸送艦（第百一号型）
    subchaser_no13: { len: 0.849, freeboard: 17, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [1, 0], barrels: 1, heights: [[0], []] }, // 第十三号型駆潜艇
    minesweeper_w19: { len: 0.853, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [2, 1], barrels: 1, calibre: 12, masts: 2, heights: [[0, 1], [0]] }, // 第十九号型掃海艇
    minelayer_okijima: { len: 0.895, freeboard: 19, bridge: 'tower', funnels: 1, funnelW: 23, masts: 2, turrets: [1, 1], barrels: 2, aftDeck: true, heights: [[0], [0]] }, // 沖島型敷設艦
    minelayer_tsugaru: { len: 0.9, freeboard: 19, bridge: 'tower', funnels: 1, funnelW: 23, masts: 2, turrets: [1, 1], barrels: 2, aftDeck: true, heights: [[0], [0]] }, // 津軽型敷設艦
    junseisen1_ss: { len: 0.871, freeboard: 18, bridge: 'sail', turrets: [1, 0], barrels: 1, heights: [[0], []] }, // 巡潜1型潜水艦
    junseisen2_ss: { len: 0.871, freeboard: 19, bridge: 'sail', turrets: [1, 0], barrels: 1, heights: [[0], []] }, // 巡潜2型・3型潜水艦
    kaidai6_ss: { len: 0.854, freeboard: 18, bridge: 'sail', turrets: [1, 0], barrels: 1, heights: [[0], []] }, // 海大6型潜水艦
    kaidai7_ss: { len: 0.858, freeboard: 18, bridge: 'sail', turrets: [1, 0], barrels: 1, heights: [[0], []] }, // 海大7型潜水艦
    kaichu3_ss: { len: 0.833, freeboard: 17, bridge: 'sail', turrets: [1, 0], barrels: 1, heights: [[0], []] }, // 海中3型・4型潜水艦
    l_type_ss: { len: 0.841, freeboard: 17, bridge: 'sail', turrets: [1, 0], barrels: 1, heights: [[0], []] }, // L型潜水艦
    shimane_maru_cve: { len: 0.909, freeboard: 21, kind: 'carrier', bridge: 'underdeck', funnels: 1, funnelStyle: 'side', masts: 1, deckRatio: 0.85 }, // 島根丸型護衛空母
    yamashio_maru_cve: { len: 0.921, freeboard: 21, kind: 'carrier', bridge: 'underdeck', funnels: 1, funnelStyle: 'side', masts: 1, deckRatio: 0.85 }, // 山汐丸型護衛空母
    armored_cruiser: { len: 0.951, freeboard: 20, bridge: 'box', bridgeH: 52, funnels: 2, funnelStyle: 'curved1', turrets: [1, 1], barrels: 2, calibre: 20.3, torp: true, masts: 2, casemates: [4, 4], heights: [[0], [0]] }, // 装甲巡洋艦（出雲型等）
    seta_gunboat: { len: 0.844, freeboard: 16, bridge: 'merchant', funnels: 2, funnelW: 18, masts: 2, turrets: [1, 1], barrels: 1, calibre: 8, heights: [[0], [0]] }, // 勢多型河川砲艦
    // 河川艦艇（2026-12-22追加）: 乾舷低く平甲板、主砲は前後単装が基本
    ataka_gunboat: { len: 0.848, freeboard: 15, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [1, 1], barrels: 1, calibre: 12, calibreAft: 8, heights: [[0], [0]] }, // 安宅型河川砲艦（艦首12cm・艦尾8cm高角砲、1934年改装後。中央の8cm高角砲は省略）
    uji_gunboat: { len: 0.85, freeboard: 16, bridge: 'tower', bridgeH: 34, funnels: 1, masts: 2, turrets: [1, 1], barrels: 2, barrelsAft: 1, calibre: 12, heights: [[0], [0]] }, // 宇治型河川砲艦（橋立型）
    fushimi_gunboat: { len: 0.83, freeboard: 14, bridge: 'merchant', funnels: 1, funnelW: 20, masts: 2, turrets: [1, 0], barrels: 1, calibre: 8, heights: [[0], []] }, // 伏見型河川砲艦
    luzon_gunboat: { len: 0.845, freeboard: 15, bridge: 'merchant', funnels: 1, funnelW: 22, masts: 2, turrets: [1, 1], barrels: 1, calibre: 7.6, heights: [[0], [0]] }, // ルソン級河川砲艦
    panay_gunboat: { len: 0.842, freeboard: 15, bridge: 'merchant', funnels: 1, funnelW: 22, masts: 2, turrets: [1, 1], barrels: 1, calibre: 7.6, heights: [[0], [0]] }, // パナイ級河川砲艦
    guam_gunboat: { len: 0.84, freeboard: 14, bridge: 'merchant', funnels: 1, funnelW: 21, masts: 2, turrets: [1, 1], barrels: 1, calibre: 7.6, heights: [[0], [0]] }, // グアム級河川砲艦
    uk_falcon_gunboat: { len: 0.841, freeboard: 14, bridge: 'tower', bridgeH: 34, funnels: 1, masts: 2, turrets: [1, 1], barrels: 1, calibre: 9.4, heights: [[0], [0]] }, // ファルコン級河川砲艦
    doudart_gunboat: { len: 0.836, freeboard: 14, bridge: 'merchant', funnels: 1, funnelW: 20, masts: 2, turrets: [1, 0], barrels: 1, calibre: 7.5, heights: [[0], []] }, // ドゥダール・ド・ラグレ級河川砲艦
    yongsui_gunboat: { len: 0.847, freeboard: 15, bridge: 'merchant', funnels: 1, funnelW: 22, masts: 2, turrets: [1, 1], barrels: 1, calibre: 15, heights: [[0], [0]] }, // 永綏級河川砲艦
    minsheng_gunboat: { len: 0.844, freeboard: 14, bridge: 'merchant', funnels: 1, funnelW: 21, masts: 2, turrets: [1, 1], barrels: 1, calibre: 12, heights: [[0], [0]] }, // 民生級河川砲艦
    shkval_monitor: { len: 0.852, freeboard: 13, bridge: 'tower', bridgeH: 32, funnels: 1, masts: 2, turrets: [2, 2], barrels: 1, calibre: 13, heights: [[0, 1], [1, 0]] }, // シュクヴァル級河川モニター
    bka1124_gunboat: { len: 0.824, freeboard: 12, bridge: 'merchant', funnels: 0, masts: 1, turrets: [1, 1], barrels: 1, calibre: 7.6, heights: [[0], [0]] }, // 1124型装甲砲艇
    type1_torpedo_boat: { len: 0.838, freeboard: 16, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [1, 1], barrels: 1, torp: true, masts: 2, heights: [[0], [0]] }, // 一号型魚雷艇
    shinyo_boat: { len: 0.838, freeboard: 16, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [1, 1], barrels: 1, torp: true, masts: 2, heights: [[0], [0]] }, // 震洋（特攻艇）
    midway_cv: { len: 0.977, freeboard: 29, kind: 'carrier', bridge: 'island', islandX: 0.52, funnels: 1, funnelStyle: 'island', deckRatio: 0.97, armoredDeck: true }, // ミッドウェイ級大型装甲空母
    desmoines_ca: { len: 0.974, freeboard: 24, bridge: 'tower', bridgeH: 52, funnels: 2, turrets: [2, 1], barrels: 3, calibre: 20.3, catapult: true, masts: 2, heights: [[0, 1], [0]] }, // デモイン級重巡（自動装填砲）
    buckley_de: { len: 0.866, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 2, turrets: [1, 2], barrels: 1, calibre: 7.6, torp: true, masts: 2, heights: [[0], [1, 0]] }, // バックレイ級護衛駆逐艦(DE)
    apd_us: { len: 0.872, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 2, turrets: [2, 2], barrels: 1, calibre: 10.2, masts: 2, heights: [[0, 1], [1, 0]] }, // 高速輸送艦(APD)
    liberty_tp: { len: 0.891, freeboard: 19, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [1, 0], barrels: 1, heights: [[0], []] }, // リバティ船（EC2戦時標準貨物船）
    t2_tanker_ao: { len: 0.907, freeboard: 19, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, tankerDeck: true, turrets: [1, 1], barrels: 1, heights: [[0], [0]] }, // T2タンカー（戦時標準高速油槽船）
    nautilus_ssn: { len: 0.875, freeboard: 19, bridge: 'sail', turrets: [0, 0], barrels: 0, heights: [[], []] }, // ノーチラス級原子力潜水艦
    s_boat_ss: { len: 0.842, freeboard: 17, bridge: 'sail', turrets: [1, 0], barrels: 1, heights: [[0], []] }, // S級潜水艦（Sボート）
    maiale_ss: { len: 0.68, freeboard: 16, bridge: 'sail', turrets: [0, 0], barrels: 0, heights: [[], []] }, // マイアーレ（人間魚雷SLC）
    svetlana_cl: { len: 0.931, freeboard: 19, bridge: 'tower', bridgeH: 52, funnels: 2, turrets: [3, 3], barrels: 1, calibre: 13, torp: true, catapult: true, masts: 2, heights: [[0, 1, 0], [1, 0, 1]] }, // スヴェトラーナ級軽巡
    kirov_ca: { len: 0.945, freeboard: 20, bridge: 'tower', bridgeH: 52, funnels: 2, turrets: [2, 1], barrels: 3, calibre: 18, torp: true, catapult: true, masts: 2, heights: [[0, 1], [0]] }, // キーロフ級重巡
    novik_dd: { len: 0.853, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 4, turrets: [2, 2], barrels: 1, calibre: 10.2, torp: true, masts: 2, funnelW: 13, heights: [[0, 1], [1, 0]] }, // ノヴィーク級駆逐艦
    leningrad_dd: { len: 0.871, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 2, turrets: [2, 1], barrels: 1, calibre: 13, torp: true, masts: 2, heights: [[0, 1], [0]] }, // レニングラード級駆逐艦
    shchuka_ss: { len: 0.827, freeboard: 17, bridge: 'sail', turrets: [1, 0], barrels: 1, heights: [[0], []] }, // シチュカ級潜水艦
    leninets_ss: { len: 0.829, freeboard: 17, bridge: 'sail', turrets: [1, 0], barrels: 1, heights: [[0], []] }, // レーニネツ級潜水艦
    ninghai_cl: { len: 0.908, freeboard: 17, bridge: 'tower', bridgeH: 52, funnels: 1, turrets: [2, 2], barrels: 2, calibre: 14, catapult: true, masts: 2, heights: [[0, 1], [1, 0]] }, // 寧海級軽巡
    yatsen_cl: { len: 0.894, freeboard: 17, bridge: 'tower', bridgeH: 52, funnels: 1, turrets: [1, 1], barrels: 1, calibre: 15.2, masts: 2, heights: [[0], [0]] }, // 逸仙級軽巡
    yingswei_cl: { len: 0.905, freeboard: 17, bridge: 'tower', bridgeH: 52, funnels: 2, turrets: [2, 2], barrels: 1, calibre: 15.2, masts: 2, heights: [[0, 1], [1, 0]] }, // 応瑞級練習巡洋艦
    haiyung_cl: { len: 0.899, freeboard: 17, bridge: 'box', bridgeH: 52, funnels: 2, turrets: [2, 2], barrels: 1, calibre: 15.2, masts: 2, casemates: [2, 2], heights: [[0, 1], [1, 0]] }, // 海容級防護巡洋艦
    haichi_cl: { len: 0.919, freeboard: 18, bridge: 'box', bridgeH: 52, funnels: 2, turrets: [2, 2], barrels: 1, calibre: 20.3, masts: 2, casemates: [2, 2], heights: [[0, 1], [1, 0]] }, // 海圻級防護巡洋艦
    chuyou_pb: { len: 0.852, freeboard: 16, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [1, 1], barrels: 1, heights: [[0], [0]] }, // 楚泰級河川砲艦
    jiangyuan_pb: { len: 0.846, freeboard: 16, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [1, 1], barrels: 1, heights: [[0], [0]] }, // 江元級河川砲艦
    yongjian_pb: { len: 0.853, freeboard: 16, bridge: 'tower', funnels: 1, funnelW: 23, masts: 2, turrets: [1, 1], barrels: 1, heights: [[0], [0]] }, // 永健級砲艦
    zhongshan_pb: { len: 0.856, freeboard: 16, bridge: 'tower', funnels: 1, funnelW: 23, masts: 2, turrets: [1, 1], barrels: 1, heights: [[0], [0]] }, // 中山級砲艦
    hupeng_tb: { len: 0.835, freeboard: 16, bridge: 'tower', funnels: 1, funnelW: 23, masts: 2, turrets: [1, 0], barrels: 1, torp: true, heights: [[0], []] }, // 湖鵬級魚雷艇
    sargo_ss: { len: 0.854, freeboard: 18, bridge: 'sail', turrets: [0, 0], barrels: 0, heights: [[], []] }, // サルゴ級潜水艦
    tench_ss: { len: 0.858, freeboard: 18, bridge: 'sail', turrets: [0, 0], barrels: 0, heights: [[], []] }, // テンチ級潜水艦
    bogue_cve: { len: 0.897, freeboard: 20, kind: 'carrier', bridge: 'island', islandX: 0.55, funnels: 1, funnelStyle: 'island', deckRatio: 0.9, casemates: [1, 1] }, // ボーグ級護衛空母
    cannon_de: { len: 0.875, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 2, turrets: [1, 2], barrels: 1, calibre: 7.6, torp: true, masts: 2, heights: [[0], [1, 0]] }, // キャノン級護衛駆逐艦(DE)
    lst_2: { len: 0.905, freeboard: 19, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [0, 0], barrels: 1, heights: [[], []] }, // LST-2型戦車揚陸艦
    alaska_ca: { len: 0.977, freeboard: 25, bridge: 'tower', bridgeH: 52, funnels: 2, turrets: [2, 1], barrels: 3, calibre: 30.5, catapult: true, masts: 2, heights: [[0, 1], [0]] }, // アラスカ級大型巡洋艦
    oregon_city_ca: { len: 0.973, freeboard: 23, bridge: 'tower', bridgeH: 52, funnels: 2, turrets: [2, 1], barrels: 3, calibre: 20.3, catapult: true, masts: 2, heights: [[0, 1], [0]] }, // オレゴン・シティ級重巡洋艦
    fargo_cl: { len: 0.964, freeboard: 22, bridge: 'tower', bridgeH: 52, funnels: 2, turrets: [2, 2], barrels: 3, calibre: 15.2, catapult: true, masts: 2, heights: [[0, 1], [1, 0]] }, // ファーゴ級軽巡洋艦
    juneau_cl: { len: 0.941, freeboard: 20, bridge: 'tower', bridgeH: 52, funnels: 2, turrets: [3, 3], barrels: 2, calibre: 12.7, masts: 2, heights: [[0, 1, 0], [0, 1, 0]] }, // ジュノー級防空軽巡洋艦
    oakland_cl: { len: 0.939, freeboard: 20, bridge: 'tower', bridgeH: 52, funnels: 2, turrets: [3, 3], barrels: 2, calibre: 12.7, masts: 2, heights: [[0, 1, 0], [0, 1, 0]] }, // オークランド級防空軽巡洋艦
    edsall_de: { len: 0.873, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [2, 1], barrels: 1, calibre: 7.6, torp: true, masts: 2, heights: [[0, 1], [0]] }, // エドサル級護衛駆逐艦
    rudderow_de: { len: 0.863, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [1, 1], barrels: 1, calibre: 12.7, torp: true, masts: 2, heights: [[0], [0]] }, // ラッダロウ級護衛駆逐艦
    john_butler_de: { len: 0.874, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [1, 1], barrels: 1, calibre: 12.7, torp: true, masts: 2, heights: [[0], [0]] }, // ジョン・C・バトラー級護衛駆逐艦
    tambor_ss: { len: 0.851, freeboard: 18, bridge: 'sail', turrets: [0, 0], barrels: 0, heights: [[], []] }, // タンバー級潜水艦
    gar_ss: { len: 0.85, freeboard: 18, bridge: 'sail', turrets: [0, 0], barrels: 0, heights: [[], []] }, // ガー級潜水艦
    mackerel_ss: { len: 0.832, freeboard: 17, bridge: 'sail', turrets: [1, 0], barrels: 1, heights: [[0], []] }, // マッケレル級潜水艦
    narwhal_ss: { len: 0.863, freeboard: 18, bridge: 'sail', turrets: [1, 1], barrels: 1, heights: [[0], [0]] }, // ナーウォル級潜水艦
    dolphin_ss: { len: 0.854, freeboard: 18, bridge: 'sail', turrets: [1, 0], barrels: 1, heights: [[0], []] }, // ドルフィン級潜水艦
    saipan_cvl: { len: 0.924, freeboard: 22, kind: 'carrier', bridge: 'island', islandX: 0.55, funnels: 1, funnelStyle: 'island', deckRatio: 0.93 }, // サイパン級軽空母
    commencement_bay_cve: { len: 0.918, freeboard: 21, kind: 'carrier', bridge: 'island', islandX: 0.55, funnels: 1, funnelStyle: 'island', deckRatio: 0.9 }, // コメンスメント・ベイ級護衛空母
    sangamon_cve: { len: 0.909, freeboard: 21, kind: 'carrier', bridge: 'island', islandX: 0.55, funnels: 1, funnelStyle: 'island', deckRatio: 0.9, casemates: [1, 1] }, // サンガモン級護衛空母
    charger_cve: { len: 0.907, freeboard: 20, kind: 'carrier', bridge: 'island', islandX: 0.55, funnels: 1, funnelStyle: 'island', deckRatio: 0.9, casemates: [1, 1] }, // チャージャー級護衛空母
    cimarron_ao: { len: 0.9, freeboard: 19, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, tankerDeck: true, turrets: [1, 1], barrels: 1, heights: [[0], [0]] }, // シマロン級給油艦
    dixie_ad: { len: 0.897, freeboard: 19, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [1, 1], barrels: 2, heights: [[0], [0]] }, // ディキシー級駆逐艦母艦
    fulton_as: { len: 0.895, freeboard: 19, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [1, 0], barrels: 1, heights: [[0], []] }, // フルトン級潜水艦母艦
    vestal_ar: { len: 0.898, freeboard: 19, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [1, 0], barrels: 1, heights: [[0], []] }, // ヴェスタル級工作艦
    lci_tp: { len: 0.861, freeboard: 17, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [0, 0], barrels: 1, heights: [[], []] }, // LCI歩兵揚陸艇
    lsm_tp: { len: 0.871, freeboard: 17, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [0, 0], barrels: 1, heights: [[], []] }, // LSM中型揚陸艦
    lsd_tp: { len: 0.908, freeboard: 20, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [1, 0], barrels: 1, heights: [[0], []] }, // アシュランド級ドック型揚陸艦
    apa_tp: { len: 0.891, freeboard: 19, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [1, 0], barrels: 1, heights: [[0], []] }, // ベイフィールド級攻撃輸送艦
    aka_tp: { len: 0.895, freeboard: 19, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [1, 0], barrels: 1, heights: [[0], []] }, // アンドロメダ級攻撃貨物艦
    pt_boat: { len: 0.848, freeboard: 16, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [1, 1], barrels: 1, torp: true, masts: 2, heights: [[0], [0]] }, // PTボート魚雷艇
    subchaser_pc: { len: 0.851, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [1, 0], barrels: 1, calibre: 7.6, masts: 2, heights: [[0], []] }, // PC級駆潜艇
    admirable_minesweeper: { len: 0.859, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [1, 0], barrels: 1, calibre: 7.6, masts: 2, heights: [[0], []] }, // アドミラブル級掃海艇
    summers_dd: { len: 0.878, freeboard: 18, bridge: 'tower', bridgeH: 36, funnels: 2, turrets: [2, 1], barrels: 2, calibre: 12.7, torp: true, masts: 2, heights: [[0, 1], [0]] }, // サマーズ級嚮導駆逐艦
    evarts_de: { len: 0.861, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [2, 1], barrels: 1, calibre: 7.6, masts: 2, heights: [[0, 1], [0]] }, // エヴァーツ級護衛駆逐艦
    tacoma_pf: { len: 0.863, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [2, 1], barrels: 1, calibre: 7.6, masts: 2, heights: [[0, 1], [0]] }, // タコマ級フリゲート
    pce_subchaser: { len: 0.857, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [1, 0], barrels: 1, calibre: 7.6, masts: 2, heights: [[0], []] }, // PCE級護衛駆潜艇
    sc_subchaser: { len: 0.839, freeboard: 16, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [1, 1], barrels: 1, masts: 2, heights: [[0], [0]] }, // SC級駆潜艇
    curtis_av: { len: 0.917, freeboard: 20, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, catapult: true, aftDeck: true, turrets: [1, 0], barrels: 1, heights: [[0], []] }, // カーティス級水上機母艦
    barnegat_avp: { len: 0.876, freeboard: 17, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, catapult: true, aftDeck: true, turrets: [1, 1], barrels: 1, heights: [[0], [0]] }, // バーネガット級水上機母艦
    victory_tp: { len: 0.894, freeboard: 19, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [1, 0], barrels: 1, heights: [[0], []] }, // ビクトリー船
    sacramento_gunboat: { len: 0.859, freeboard: 17, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [2, 1], barrels: 1, heights: [[0, 1], [0]] }, // サクラメント級砲艦
    bird_minesweeper: { len: 0.858, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [1, 1], barrels: 1, calibre: 7.6, masts: 2, heights: [[0], [0]] }, // バード級掃海艇
    porpoise_ss: { len: 0.856, freeboard: 18, bridge: 'sail', turrets: [0, 0], barrels: 0, heights: [[], []] }, // ポーパス級潜水艦
    salmon_ss: { len: 0.859, freeboard: 18, bridge: 'sail', turrets: [0, 0], barrels: 0, heights: [[], []] }, // サルモン級潜水艦
    barracuda_ss: { len: 0.868, freeboard: 18, bridge: 'sail', turrets: [1, 0], barrels: 1, heights: [[0], []] }, // バラキューダ級潜水艦
    vulcan_ar: { len: 0.91, freeboard: 20, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [1, 0], barrels: 1, heights: [[0], []] }, // バルカン級工作艦
    mount_mckinley_agc: { len: 0.901, freeboard: 20, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [1, 0], barrels: 1, heights: [[0], []] }, // マウント・マッキンリー級指揮艦
    lct_tp: { len: 0.854, freeboard: 17, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [0, 0], barrels: 1, heights: [[], []] }, // LCT戦車揚陸艇
    casa_grande_lsd: { len: 0.915, freeboard: 20, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [1, 0], barrels: 1, heights: [[0], []] }, // カサ・グランデ級ドック型揚陸艦
    long_island_cve: { len: 0.894, freeboard: 20, kind: 'carrier', bridge: 'island', islandX: 0.55, funnels: 1, funnelStyle: 'island', deckRatio: 0.9, casemates: [1, 1] }, // ロングアイランド級護衛空母
    neches_ao: { len: 0.902, freeboard: 19, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, tankerDeck: true, turrets: [1, 1], barrels: 1, heights: [[0], [0]] }, // カナワハ級給油艦（ネチェス）
    holland_as: { len: 0.899, freeboard: 19, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [1, 0], barrels: 1, heights: [[0], []] }, // ホーランド級潜水艦母艦
    dobbin_ad: { len: 0.904, freeboard: 19, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [1, 0], barrels: 1, heights: [[0], []] }, // ドビン級駆逐艦母艦
    wright_av: { len: 0.904, freeboard: 20, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, catapult: true, aftDeck: true, turrets: [1, 0], barrels: 1, heights: [[0], []] }, // ライト型水上機母艦
    uk_attacker_cve: { len: 0.906, freeboard: 20, kind: 'carrier', bridge: 'island', islandX: 0.55, funnels: 1, funnelStyle: 'island', deckRatio: 0.9, casemates: [1, 1] }, // アタッカー級護衛空母
    uk_ruler_cve: { len: 0.911, freeboard: 20, kind: 'carrier', bridge: 'island', islandX: 0.55, funnels: 1, funnelStyle: 'island', deckRatio: 0.9, casemates: [1, 0] }, // ルーラー級護衛空母
    uk_roberts_monitor: { len: 0.9, freeboard: 19, bridge: 'box', bridgeH: 40, funnels: 1, turrets: [1, 0], barrels: 2, calibre: 38, masts: 1, heights: [[0], []], funnelW: 26 }, // ロバーツ級モニター
    uk_swiftsure_cl: { len: 0.96, freeboard: 21, bridge: 'tower', bridgeH: 52, funnels: 2, turrets: [2, 2], barrels: 3, calibre: 15.2, torp: true, masts: 2, heights: [[0, 1], [1, 0]] }, // スウィフトシュア級軽巡
    uk_emerald_cl: { len: 0.949, freeboard: 20, bridge: 'tower', bridgeH: 52, funnels: 2, turrets: [3, 3], barrels: 1, calibre: 15.2, torp: true, masts: 2, heights: [[0, 1, 0], [1, 0, 1]] }, // エメラルド級軽巡
    uk_danae_cl: { len: 0.928, freeboard: 19, bridge: 'tower', bridgeH: 52, funnels: 2, turrets: [3, 3], barrels: 1, calibre: 15.2, torp: true, masts: 2, heights: [[0, 1, 0], [1, 0, 1]] }, // デイナイ級軽巡
    uk_c_class_cl: { len: 0.922, freeboard: 18, bridge: 'tower', bridgeH: 52, funnels: 2, turrets: [2, 2], barrels: 1, calibre: 15.2, torp: true, masts: 2, heights: [[0, 1], [1, 0]] }, // C級軽巡（カレドン型他）
    uk_abdiel_ml: { len: 0.877, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 2, funnelW: 28, turrets: [1, 1], barrels: 2, calibre: 10.2, masts: 2, aftDeck: true, torp: false, heights: [[0], [0]] }, // アブディール級高速敷設艦
    uk_op_dd: { len: 0.871, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 1, funnelW: 28, turrets: [2, 2], barrels: 1, calibre: 12, torp: true, masts: 2, heights: [[0, 1], [1, 0]] }, // O/P級駆逐艦
    uk_qr_dd: { len: 0.878, freeboard: 18, bridge: 'tower', bridgeH: 36, funnels: 1, funnelW: 28, turrets: [2, 2], barrels: 1, calibre: 12, torp: true, masts: 2, heights: [[0, 1], [1, 0]] }, // Q/R級駆逐艦
    uk_stuvwz_dd: { len: 0.881, freeboard: 18, bridge: 'tower', bridgeH: 36, funnels: 1, funnelW: 28, turrets: [2, 2], barrels: 1, calibre: 12, torp: true, masts: 2, heights: [[0, 1], [1, 0]] }, // S/T/U/V/W/Z級駆逐艦（戦時急造）
    uk_c_dd_1943: { len: 0.874, freeboard: 18, bridge: 'tower', bridgeH: 36, funnels: 1, funnelW: 28, turrets: [2, 2], barrels: 1, calibre: 11.4, torp: true, masts: 2, heights: [[0, 1], [1, 0]] }, // C級駆逐艦（1943年型）
    uk_black_swan_sloop: { len: 0.862, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [2, 1], barrels: 2, calibre: 10.2, masts: 2, heights: [[0, 1], [0]] }, // ブラック・スワン級スループ
    uk_river_ff: { len: 0.87, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [1, 0], barrels: 1, calibre: 10.2, masts: 2, heights: [[0], []] }, // リヴァー級フリゲート
    uk_loch_ff: { len: 0.865, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [1, 0], barrels: 2, calibre: 10.2, masts: 2, heights: [[0], []] }, // ロッホ級フリゲート
    uk_flower_corvette: { len: 0.858, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [1, 0], barrels: 1, calibre: 10.2, masts: 2, heights: [[0], []] }, // フラワー級コルベット
    uk_algerine_ms: { len: 0.86, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [1, 0], barrels: 1, calibre: 10.2, masts: 2, heights: [[0], []] }, // アルジェリン級掃海艇
    uk_insect_gunboat: { len: 0.846, freeboard: 16, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [1, 1], barrels: 1, calibre: 15.2, masts: 2, heights: [[0], [0]] }, // インセクト級砲艦
    uk_shoreham_sloop: { len: 0.859, freeboard: 17, bridge: 'tower', funnels: 1, funnelW: 23, masts: 2, turrets: [1, 1], barrels: 1, heights: [[0], [0]] }, // ショアハム級スループ
    uk_dragonfly_gunboat: { len: 0.849, freeboard: 16, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [1, 0], barrels: 1, calibre: 10.2, masts: 2, heights: [[0], []] }, // ドラゴンフライ級砲艦
    uk_odin_ss: { len: 0.856, freeboard: 18, bridge: 'sail', turrets: [1, 0], barrels: 1, heights: [[0], []] }, // オーディン級潜水艦
    uk_parthian_ss: { len: 0.858, freeboard: 18, bridge: 'sail', turrets: [1, 0], barrels: 1, heights: [[0], []] }, // パーシアン級潜水艦
    uk_porpoise_ss: { len: 0.817, freeboard: 16, bridge: 'sail', turrets: [1, 0], barrels: 1, heights: [[0], []] }, // ポーパス級敷設潜水艦
    uk_s_ss: { len: 0.811, freeboard: 16, bridge: 'sail', turrets: [1, 0], barrels: 1, heights: [[0], []] }, // S級潜水艦
    uk_t_ss: { len: 0.809, freeboard: 16, bridge: 'sail', turrets: [1, 0], barrels: 1, heights: [[0], []] }, // T級潜水艦
    uk_u_ss: { len: 0.806, freeboard: 16, bridge: 'sail', turrets: [1, 0], barrels: 1, heights: [[0], []] }, // U級潜水艦
    uk_xe_midget: { len: 0.68, freeboard: 18, bridge: 'sail', turrets: [0, 0], barrels: 0, heights: [[], []] }, // XE型特殊潜航艇
    uk_amc: { len: 0.912, freeboard: 20, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [4, 4], barrels: 1, heights: [[0, 1, 0, 1], [1, 0, 1, 0]] }, // 特設巡洋艦（武装商船）
    uk_empire_tp: { len: 0.885, freeboard: 20, bridge: 'merchant', funnels: 1, funnelW: 24, masts: 2, turrets: [1, 0], barrels: 1, heights: [[0], []] }, // Empire型標準貨物船
    uk_hmt_liner_tp: { len: 0.94, freeboard: 24, bridge: 'merchant', funnels: 2, funnelW: 22, masts: 2, turrets: [1, 0], barrels: 1, heights: [[0], []] }, // 徴用兵員輸送船（客船）
    uk_glen_lsi: { len: 0.902, freeboard: 20, bridge: 'tower', funnels: 1, funnelW: 23, masts: 2, aftDeck: true, turrets: [1, 1], barrels: 1, heights: [[0], [0]] }, // グレン級歩兵揚陸艦
    uk_lst2: { len: 0.881, freeboard: 18, bridge: 'tower', funnels: 1, funnelW: 23, masts: 2, aftDeck: true, turrets: [0, 0], barrels: 1, heights: [[], []] }, // LST（2）型戦車揚陸艦
    uk_lci_l: { len: 0.847, freeboard: 16, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [0, 0], barrels: 1, heights: [[], []] }, // LCI（L）型歩兵揚陸艇
    uk_sub_depot: { len: 0.902, freeboard: 19, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [1, 1], barrels: 1, heights: [[0], [0]] }, // 潜水母艦（メイドストーン型）
    uk_dale_tanker: { len: 0.893, freeboard: 19, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, tankerDeck: true, turrets: [1, 1], barrels: 1, heights: [[0], [0]] }, // デール級艦隊給油艦
    k_xi_class: { len: 0.837, freeboard: 17, bridge: 'sail', turrets: [1, 0], barrels: 1, heights: [[0], []] }, // K XI級潜水艦
    o16: { len: 0.837, freeboard: 17, bridge: 'sail', turrets: [1, 0], barrels: 1, heights: [[0], []] }, // 潜水艦O 16
    o19_class: { len: 0.854, freeboard: 18, bridge: 'sail', turrets: [1, 0], barrels: 1, heights: [[0], []] }, // O 19級敷設潜水艦
    zwaardvisch_class: { len: 0.856, freeboard: 18, bridge: 'sail', turrets: [1, 0], barrels: 1, heights: [[0], []] }, // ズワールトフィス級潜水艦（英T級供与）
    soemba: { len: 0.869, freeboard: 18, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [2, 1], barrels: 1, calibre: 15, masts: 2, heights: [[0, 1], [0]] }, // 砲艦スンバ
    willem_van_der_zaan: { len: 0.883, freeboard: 18, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [1, 1], barrels: 1, calibre: 7.5, masts: 2, aftDeck: true, heights: [[0], [0]] }, // 敷設艦ウィレム・ファン・デル・ザーン
    prins_van_oranje_class: { len: 0.87, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [1, 1], barrels: 1, calibre: 7.5, masts: 2, aftDeck: true, heights: [[0], [0]] }, // プリンス・ファン・オラニエ級敷設艦
    jan_van_amstel_class: { len: 0.851, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [1, 0], barrels: 1, calibre: 7.6, masts: 2, heights: [[0], []] }, // ヤン・ファン・アムステル級掃海艇
    tm_mtb: { len: 0.834, freeboard: 16, bridge: 'tower', bridgeH: 36, funnels: 0, turrets: [0, 0], barrels: 0, torp: true, masts: 1, heights: [[], []] }, // TM型魚雷艇
    pelikaan: { len: 0.874, freeboard: 17, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, catapult: true, aftDeck: true, turrets: [1, 1], barrels: 1, heights: [[0], [0]] }, // 水上機母艦ペリカーン
    karel_doorman_qh1: { len: 0.917, freeboard: 21, kind: 'carrier', bridge: 'island', islandX: 0.58, funnels: 1, funnelStyle: 'straight', deckRatio: 0.88, casemates: [1, 0] }, // 護衛空母カレル・ドールマン
    n_class_destroyer_nl: { len: 0.879, freeboard: 18, bridge: 'tower', bridgeH: 36, funnels: 1, funnelW: 28, turrets: [2, 1], barrels: 2, calibre: 12, torp: true, masts: 2, heights: [[0, 1], [0]] }, // N級駆逐艦（英供与）
    ternate_class: { len: 0.865, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [1, 0], barrels: 1, calibre: 10.2, masts: 2, heights: [[0], []] }, // テルナーテ級コルベット
    bougainville_aviso: { len: 0.881, freeboard: 18, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [1, 1], barrels: 2, calibre: 13.86, masts: 2, heights: [[0], [0]] }, // ブーガンヴィル級植民地通報艦
    tahure_aviso: { len: 0.853, freeboard: 17, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [1, 1], barrels: 1, calibre: 13.86, masts: 2, heights: [[0], [0]] }, // アラス級通報艦（タユール）
    marne_aviso: { len: 0.848, freeboard: 16, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [1, 1], barrels: 1, calibre: 10, masts: 2, heights: [[0], [0]] }, // マルヌ級通報艦（マルヌ）
    dixmude_cve: { len: 0.896, freeboard: 20, kind: 'carrier', bridge: 'island', islandX: 0.58, funnels: 1, funnelStyle: 'straight', deckRatio: 0.88, casemates: [1, 0] }, // 護衛空母ディクスミュード
    francis_garnier_gunboat: { len: 0.848, freeboard: 16, bridge: 'merchant', bridgeH: 36, funnels: 1, turrets: [1, 1], barrels: 1, calibre: 10, masts: 2, heights: [[0], [0]] }, // 河川砲艦フランシス・ガルニエ
    argus_gunboat: { len: 0.835, freeboard: 16, bridge: 'merchant', bridgeH: 36, funnels: 1, turrets: [1, 1], barrels: 1, calibre: 7.5, masts: 2, heights: [[0], [0]] }, // 河川砲艦アルギュス級
    elan_aviso: { len: 0.855, freeboard: 16, bridge: 'tower', bridgeH: 36, funnels: 1, turrets: [1, 0], barrels: 1, calibre: 10, masts: 2, heights: [[0], []] }, // エラン級掃海通報艦
    cap_des_palmes_amc: { len: 0.884, freeboard: 18, bridge: 'merchant', funnels: 1, funnelW: 23, masts: 2, turrets: [2, 2], barrels: 1, heights: [[0, 1], [1, 0]] }, // 特設巡洋艦カップ・デ・パルム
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
  //
  // 電探の陣営×艦種別判定（2026-12-18監査反映・歴史考証）:
  // 1935年は全艦なし。範囲で示される普及過程（例: 日本駆逐1943-44）は
  // 「電探性能値を持つ新鋭艦級が先行年、一般艦級が後年」で表す。
  //  日本: 主力/空母/巡1943、駆逐1943（性能値あり）-44（一般）、
  //        護衛1944、潜水1944、航空母艦（水母）1943、補助1943（性能値あり）-44
  //  米国: 主力/空母/巡1940（CXAM）、護衛空母1942、駆逐1941（性能値あり）-42、
  //        護衛1943（哨戒艇は性能値あり1942）、潜水1942（SJ）、補助1943
  //  英国: 主力/空母/巡1940（Type79/279）、駆逐・護衛1941（Type271等）、
  //        護衛空母1942、潜水1943、補助1943
  //  豪州: 英米供与で1942（全艦種）
  //  蘭印: 原則なし。亡命艦のみ駆逐1942・護衛/潜水/護衛空母1943。
  //        デ・ロイテル/ジャワ/スーラバヤ/アドミラーレン級等、1942年2月時点で
  //        蘭印にあって無装備のまま失われた艦級は RADAR_NEVER で明示除外。
  //        トロンプは亡命後に装備したものとして1943年例外。
  //  仏: リシュリュー1941例外（SADIR）、他は1943（自由仏・米改装後）。
  //  ソ連: 主力/巡1943、駆逐・潜水1944（一般普及は1943-44）。
  //  伊: 1942（EC3。カタログ掲載は特殊潜航艇のみで、それは除外）。
  //  タイ・中国: なし。
  // 補助艦・哨戒艇は原則として電探性能値を持つ艦級のみ（米工作/潜水母艦は
  // 1943年以降の艦隊補助艦として例外）。性能値があっても年代・陣営・艦種の
  // 表を上回って早出ししない。性能値0でも表の艦種は後付けとして描く。
  const RADAR_TABLE = {
    JP: { capital: 1943, carrier: 1943, escortCarrier: 1943, cruiser: 1943, destroyer: 1944, escort: 1944, submarine: 1944, aviation: 1943, auxiliary: 1944 },
    US: { capital: 1940, carrier: 1940, escortCarrier: 1942, cruiser: 1940, destroyer: 1942, escort: 1943, submarine: 1942, aviation: 1942, auxiliary: 1943 },
    UK: { capital: 1940, carrier: 1940, escortCarrier: 1942, cruiser: 1940, destroyer: 1941, escort: 1941, submarine: 1943, aviation: 1942, auxiliary: 1943 },
    AU: { capital: 1942, carrier: 1942, escortCarrier: 1942, cruiser: 1942, destroyer: 1942, escort: 1942, submarine: null, aviation: 1942, auxiliary: 1942 },
    NL: { capital: null, carrier: null, escortCarrier: 1943, cruiser: null, destroyer: 1942, escort: 1943, submarine: 1943, aviation: null, auxiliary: null },
    FR: { capital: 1943, carrier: 1943, escortCarrier: 1943, cruiser: 1943, destroyer: 1943, escort: 1943, submarine: 1943, aviation: 1943, auxiliary: 1943 },
    SU: { capital: 1943, carrier: null, escortCarrier: null, cruiser: 1943, destroyer: 1944, escort: 1944, submarine: 1944, aviation: null, auxiliary: null },
    IT: { capital: 1942, carrier: 1942, escortCarrier: 1942, cruiser: 1942, destroyer: 1942, escort: 1942, submarine: 1942, aviation: 1942, auxiliary: 1943 },
    TH: { capital: null, carrier: null, escortCarrier: null, cruiser: null, destroyer: null, escort: null, submarine: null, aviation: null, auxiliary: null },
    CN: { capital: null, carrier: null, escortCarrier: null, cruiser: null, destroyer: null, escort: null, submarine: null, aviation: null, auxiliary: null }
  };
  // 艦級例外（表より優先）。null は電探を描かない。
  const RADAR_CLASS_YEAR = { richelieu_bb: 1941, tromp_class: 1943, pt_boat: 1943,
    // 大和型新造時は電探未装備（1944年改装後艦級で初めて描く）。
    yamato_bb: null, yamato_1944_bb: 1944, yamato_1945_bb: 1945,
    // 扶桑型対空強化は1944年の姿として電探を描く（②は1943年の21号装備に合わせ年代の表で1943年から。①改装前は描かない）。
    fuso_1935_bb: null, fuso_1944_bb: 1944,
    nagato_1935_bb: null, nagato_1944_bb: 1944, kongo_1944_bb: 1944,
    aoba_early_ca: null, furutaka_early_ca: null, tama_aa_cl: 1943,
    // 香取型対潜掃討艦は1944年改装で22号電探を装備した姿として描く。
    katori_asw_cl: 1944,
    // 鳳翔延長後は最終時の電探1基を1944年形態として描く（型式・装備時期は抽象化）。
    hosho_1944_cv: 1944 };
  // role上はDDでも護衛駆逐艦として電探年代を扱う艦級。
  const RADAR_CATEGORY_OVERRIDE = { buckley_de: 'escort', cannon_de: 'escort' };
  const RADAR_NEVER = new Set([
    // 蘭印で1942年2月時点で無装備のまま失われた艦級
    'de_ruyter', 'java_class', 'soerabaia', 'admiralen_group1', 'admiralen_group2',
    'prins_van_oranje_class',
    // 特殊潜航艇・特攻艇・魚雷艇・河川砲艦（電探アンテナを描かない）
    'maruyu_ss', 'kohyoteki_ss', 'koryu_ss', 'kaiten_ss', 'kairyu_ss',
    'maiale_ss', 'uk_xe_midget', 'shinyo_boat', 'type1_torpedo_boat', 'chidori_tb', 'otori_tb',
    'tm_mtb', 'seta_gunboat', 'sacramento_gunboat',
    'ataka_gunboat', 'uji_gunboat', 'fushimi_gunboat', 'luzon_gunboat', 'panay_gunboat', 'guam_gunboat',
    'uk_falcon_gunboat', 'doudart_gunboat', 'yongsui_gunboat', 'minsheng_gunboat', 'shkval_monitor', 'bka1124_gunboat'
  ]);
  // 対潜・電探強化改装（asw_upgrade、minYear1942）で電探を前倒しできる
  // 下限年（陣営別）。対空改装 aa_1943/aa_1944 は電探の根拠にしない。
  const RADAR_ASW_REFIT_FLOOR = { JP: 1943, US: 1942, UK: 1942, AU: 1942, NL: 1943, FR: 1943 };
  // 後方互換: 主力艦の実用化年だけを抜いた旧API。
  const RADAR_FROM_YEAR = Object.fromEntries(
    Object.entries(RADAR_TABLE).map(([k, v]) => [k, v.capital]).filter(([, v]) => v != null));

  function radarCategoryOf(role, lay, kind) {
    switch (role) {
      case 'BB': return 'capital';
      case 'CV': case 'CVL': return 'carrier';
      case 'CVE': return 'escortCarrier';
      case 'CA': case 'CL': return 'cruiser';
      case 'DD': return 'destroyer';
      case 'DE': case 'PB': case 'APD': return 'escort';
      case 'SS': return 'submarine';
      case 'CS': case 'AV': return 'aviation';
      case 'AO': case 'TP': case 'LSV': case 'AMC': case 'AR': case 'AF': case 'AS':
        return 'auxiliary';
      default: break;
    }
    if (kind === 'carrier') return 'carrier';
    if (kind === 'submarine') return 'submarine';
    if (kind === 'auxiliary') return 'auxiliary';
    if (lay.startsWith('bb')) return 'capital';
    if (lay.startsWith('ca') || lay.startsWith('cl') || lay === 'cs') return 'cruiser';
    return 'destroyer';
  }

  // 電探判定の正本。戻り値 {radar, fromYear, category, eligible}。
  // fromYear はその艦級に電探アンテナが出る最初の表示年（null=出ない）。
  function judgeRadar(p, spec, year, refits, radarFitted = false) {
    const category = RADAR_CATEGORY_OVERRIDE[p.classKey] || radarCategoryOf(p.role, p.layout, p.kind);
    const capable = !!spec && ((Number(spec.airRadarNm) || 0) > 0
      || (Number(spec.surfaceRadarNm) || 0) > 0);
    let fromYear = null;
    let eligible = false;
    if (spec && !RADAR_NEVER.has(p.classKey) && p.layout !== 'ss_midget') {
      const table = RADAR_TABLE[p.owner];
      fromYear = p.classKey in RADAR_CLASS_YEAR
        ? RADAR_CLASS_YEAR[p.classKey]
        : (table ? table[category] : null);
      if (fromYear != null) {
        eligible = true;
        // 補助艦・哨戒艇は性能値を持つ艦級のみ（米工作/潜水母艦を除く）。
        if (category === 'auxiliary' && !capable
          && !(p.owner === 'US' && (p.role === 'AR' || p.role === 'AS'))) eligible = false;
        if (p.role === 'PB' && !capable) eligible = false;
        // 普及範囲の先行組: 性能値を持つ新鋭艦級は1年早く出る。
        if (eligible && capable && (
          (p.owner === 'JP' && (category === 'destroyer' || category === 'auxiliary'))
          || (p.owner === 'US' && category === 'destroyer')
          || (p.owner === 'US' && p.role === 'PB'))) fromYear -= 1;
      }
    }
    let radar = eligible && fromYear != null && year >= fromYear;
    // 個別艦に電探装備が明示されている場合（翔鶴1942年の21号等）は、
    // 艦級表の一般普及年より前でも実装備として描く。1935年には出さない。
    if (!radar && radarFitted && spec && !RADAR_NEVER.has(p.classKey)
      && p.layout !== 'ss_midget' && year >= 1940) {
      radar = true; eligible = true; if (fromYear == null || year < fromYear) fromYear = year;
    }
    // 改装による前倒し: asw_upgrade のみ。年代（改装解禁1942年と陣営別
    // 下限）、陣営（表にない/下限なしは不可）、艦種（主力・空母・潜水艦は
    // 対象外で表どおり）、改装可否（艦級の refitOptions にあること）を
    // すべて検証する。aa_1943/aa_1944 だけでは電探にならない。
    if (!radar && spec && refits.includes('asw_upgrade') && year >= 1942
      && !RADAR_NEVER.has(p.classKey) && p.layout !== 'ss_midget'
      && (spec.refitOptions || []).includes('asw_upgrade')) {
      const floor = RADAR_ASW_REFIT_FLOOR[p.owner];
      const refitCategoryOk = ['cruiser', 'destroyer', 'escort', 'aviation'].includes(category)
        || (category === 'auxiliary' && capable);
      // 蘭印巡洋艦のように表で対象外の艦種は、例外艦級以外は改装でも出さない。
      const tableOk = fromYear != null || p.classKey in RADAR_CLASS_YEAR
        || (category === 'escort' && p.role === 'PB');
      if (floor != null && year >= floor && refitCategoryOk && tableOk) {
        // 日本の補助艦は改装でも1944年から（一般普及の後年側）。
        if (!(p.owner === 'JP' && category === 'auxiliary' && year < 1944)) {
          radar = true;
          eligible = true;
          if (fromYear == null || year < fromYear) fromYear = year;
        }
      }
    }
    return { radar, fromYear: eligible ? fromYear : null, category, eligible };
  }

  function deriveParams(layout, classKey = '', spec = null, profile = null, opts = {}) {
    const lay = (profile && profile.layout) || layout || 'aux';
    const base = LAYOUT_DEFAULTS[lay] || LAYOUT_DEFAULTS.aux;
    const kind = LAYOUT_KIND[lay] || 'auxiliary';
    // 表示年代: opts.year（識別図譜の表示年代／艦艇詳細の現在年代）を優先し、
    // 無ければ識別図譜掲載年（catalogYear、無ければ建造解禁年 minYear）。
    const year = Number(opts.year) || Number(spec?.catalogYear || spec?.build?.catalogYear || spec?.build?.minYear) || 1935;
    const refits = Array.isArray(opts.refits) ? opts.refits : [];
    const p = {
      classKey, layout: lay, kind, year,
      owner: spec?.owner || opts.owner || '', role: spec?.role || opts.role || '',
      len: base.len, freeboard: base.freeboard,
      deckRatio: base.deckRatio || 0, deckLevels: 1, armoredDeck: false,
      bridge: base.bridge || 'tower', bridgeX: base.bridgeX || 0.56,
      bridgeW: base.bridgeW || 46, bridgeH: base.bridgeH || 42,
      islandX: base.islandX || 0.58, islandW: base.islandW || 32, islandH: base.islandH || 30,
      funnels: base.funnels ?? 1, funnelStyle: base.funnelStyle || 'straight',
      funnelW: base.funnelW || 22, funnelWidths: null,
      masts: base.masts ?? 2,
      turrets: (base.turrets || [0, 0]).slice(), midTurrets: 0,
      heights: null, barrels: base.barrels || 2, barrelsAft: base.barrelsAft || null, calibre: 20, calibreAft: base.calibreAft || null,
      casemates: [0, 0], exhaustDuct: false, aaMounts: 0, torp: !!base.torp,
      catapult: !!base.catapult, aftDeck: !!base.aftDeck, tankerDeck: !!base.tankerDeck,
      hangar: kind === 'carrier' ? 'closed' : '',
      radar: false, radarFromYear: null, radarCategory: '', radarEligible: false, refits,
      detail: opts.detail === 'light' ? 'light' : 'full',
      asw: 0, sheer: 0, seed: seedOf(classKey || lay)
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
      // 対空砲座は年代で段階化する（表示年代の姿と食い違わせない）。
      // 対空改装施工済みなら最終形態。1935-40年は控えめ、41-42年は中間。
      if (!refits.includes('aa_1943') && !refits.includes('aa_1944')) {
        if (year <= 1940) p.aaMounts = Math.min(p.aaMounts, 2);
        else if (year <= 1942) p.aaMounts = Math.min(p.aaMounts, 4);
      }
      p.buoyancy = buoy;
      // torpPower 0は魚雷なし。layout既定の魚雷描画を消す（香取型対潜掃討艦・米巡洋艦等。監査2026-12-23）。
      if (kind === 'gunship') p.torp = (Number(spec.torpPower) || 0) > 0;
      if ((Number(spec.airCap) || 0) > 0 && kind === 'gunship') p.catapult = true;
      p.asw = Number(spec.asw) || 0;
      // profile.sx は旧シルエットの一意化用ジッタを含むため長さへ強く効かせない。
      if (profile && Number(profile.sx)) p.len = clamp(p.len * (0.97 + 0.03 * Number(profile.sx)), 0.66, 1.0);
    }
    const ov = PARAM_OVERRIDES[classKey];
    if (ov) Object.assign(p, ov);
    // 電探は個別上書き（kind等）確定後に陣営×艦種表で判定する。
    // 小艇・護衛補助艦の細部除外判定（特攻艇等に大型艦の細部を付けない）。
    p.smallCraft = p.layout === 'ss_midget' || RADAR_NEVER.has(classKey)
      || (p.role === 'PB' && (Number(spec?.buoyancy) || 99) <= 12);
    p.escortAux = p.kind === 'auxiliary' && ['PB', 'DE', 'APD'].includes(p.role);
    const judged = judgeRadar(p, spec, year, refits, !!opts.radarFitted);
    p.radar = judged.radar;
    p.radarFromYear = judged.fromYear;
    p.radarCategory = judged.category;
    p.radarEligible = judged.eligible;
    if (!p.heights) {
      const foreH = [0, 1, 0, 1, 0, 1, 0, 1];
      const aftH = [1, 0, 1, 0, 1, 0];
      p.heights = [foreH.slice(0, p.turrets[0]), aftH.slice(0, p.turrets[1])];
      // 前部1基のみ・後部1基のみの場合は甲板高さに揃える。
      if (p.turrets[0] === 1) p.heights[0] = [0];
      if (p.turrets[1] === 1) p.heights[1] = [0];
    }
    p.turretTotal = p.turrets[0] + p.turrets[1] + (p.midTurrets || 0);
    // シアー（甲板の反り）: 駆逐・軽巡は艦首が高く、空母・補助艦は平坦。
    // PARAM_OVERRIDES の sheer 指定があればそちらを優先する。
    if (!ov || ov.sheer == null) {
      p.sheer = kind === 'submarine' ? 0
        : kind === 'carrier' ? 2
        : kind === 'auxiliary' ? 3.5
        : lay.startsWith('dd') || lay === 'de' || lay === 'pb' ? 7
        : lay.startsWith('cl') || lay === 'cs' ? 6
        : lay.startsWith('ca') ? 5 : 4;
    }
    return p;
  }

  // ---- 描画部品（viewBox 720x170、水線 y=128、艦首右） ----
  const WL = 128;
  // 描画中のSVG固有ID接尾辞。同一ページに多数の艦影が並ぶため、グラデーション・
  // マスク・反射用 <use> の参照が他艦の定義を指さないよう艦級・年代・状態から
  // 決定的に作る（同じ条件では常に同じ絵・同じIDになる）。
  let artUid = 'ship';
  let artDetail = 'full'; // 描画中のモード（部品の簡略化判定用）
  const gid = (name) => `${name}-${artUid}`;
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

  // 船体（シアー付き）＋陰影・質感＋手すり・舷窓・アンカー等の細部。
  // deckY は中央部の甲板高さ。艦首は sheer 分、艦尾はその約半分だけ反り上がる。
  function hullSvg(p, x0, x1, deckY) {
    const bowX = x1, sternX = x0, span = bowX - sternX;
    const sheer = p.sheer || 0;
    const bowDeckY = deckY - sheer, sternDeckY = deckY - sheer * 0.45;
    const hullD = `M${r2(sternX + 6)},${WL} L${r2(sternX + 10)},${r2(sternDeckY + 4)} `
      + `C${r2(sternX + span * 0.3)},${r2(deckY + 1.5)} ${r2(bowX - span * 0.32)},${r2(deckY + 1)} `
      + `${r2(bowX - 46)},${r2(bowDeckY)} Q${r2(bowX - 8)},${r2(bowDeckY + 6)} ${r2(bowX)},${WL} Z`;
    let s = path(hullD, `url(#${gid('hullGrad')})`, C.line, 1.4);
    const rnd = seedOf(p.classKey || p.layout);
    const full = p.detail !== 'light';
    // 陰影: 上下・左右グラデーションを船体形でクリップして重ねる（詳細のみ。
    // 軽量モードは clipPath/mask/filter/use を使わない予算のため省略）。
    if (full) {
      s += `<clipPath id="${gid('hullClip')}"><path d="${hullD}"/></clipPath>`
        + `<g clip-path="url(#${gid('hullClip')})">`
        + rect(sternX, deckY - sheer - 2, span, WL - deckY + sheer + 2, `url(#${gid('vLight')})`, null)
        + rect(sternX, deckY - sheer - 2, span, WL - deckY + sheer + 2, `url(#${gid('vSide')})`, null);
    }
    // 外板の横線（シアーに沿わせる。軽量は1本）と質感ドット（詳細のみ）。
    for (const [off, alpha] of (full ? [[7, 0.20], [13, 0.12]] : [[8, 0.16]])) {
      s += path(`M${r2(sternX + 14)},${r2(sternDeckY + off)} C${r2(sternX + span * 0.3)},${r2(deckY + off)} `
        + `${r2(bowX - span * 0.32)},${r2(deckY + off - 1)} ${r2(bowX - 52)},${r2(bowDeckY + off)}`,
        'none', `rgba(38,54,70,${alpha})`, 0.9);
    }
    const dotN = full ? 34 : 0;
    for (let i = 0; i < dotN; i++) {
      const px = sternX + 18 + rnd() * (span - 70);
      const py = deckY + 5 + rnd() * Math.max(4, WL - deckY - 13);
      s += rect(px, py, 3, 2, rnd() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(20,35,50,0.12)', null);
    }
    // 錆の筋（詳細モードのみ、艦首・中央に数本だけ）。
    if (full) {
      for (let i = 0; i < 4; i++) {
        const px = sternX + span * (0.55 + rnd() * 0.38);
        s += rect(px, deckY + 4, 2.2, 6 + rnd() * 7, `url(#${gid('rust')})`, null);
      }
    }
    if (full) s += '</g>';
    // 艦底の赤は水面下に隠し、水線に薄い帯のみ。
    s += rect(sternX + 14, WL - 3, span - 52, 3, C.red, null)
      + line(sternX + 12, sternDeckY + 3, bowX - 44, bowDeckY + 2, 'rgba(230,240,248,0.55)', 1);
    // 舷窓: 大型艦は2列、小型艦・軽量モードは1列。空母の飛行甲板下と
    // 油槽船（タンク区画が舷側を占める）には舷窓列を描かない。
    const noPortholes = p.kind === 'carrier' || p.kind === 'submarine' || p.smallCraft
      || p.tankerDeck || p.role === 'AO' || p.layout === 'tanker';
    if (!noPortholes && !full) {
      // 軽量: 破線1本で舷窓列を表す（要素予算）。
      s += `<line x1="${r2(sternX + 34)}" y1="${WL - 9}" x2="${r2(bowX - 62)}" y2="${WL - 9}" `
        + 'stroke="rgba(20,34,48,0.75)" stroke-width="3" stroke-dasharray="0.1 15" stroke-linecap="round"/>';
    } else if (!noPortholes) {
      const rows = p.freeboard >= 23 ? [WL - 9, WL - 16] : [WL - 9];
      const portCount = Math.round(13 + p.len * 13);
      for (const py of rows) {
        for (let i = 0; i < portCount; i++) {
          const px = sternX + 32 + (span - 96) * (i / Math.max(1, portCount - 1));
          s += `<circle cx="${r2(px)}" cy="${r2(py)}" r="1.5" fill="rgba(20,34,48,0.75)" stroke="rgba(230,240,248,0.35)" stroke-width="0.5"/>`;
        }
      }
    }
    // アンカーとホースパイプ（艦首舷側）。
    if (full && p.kind !== 'submarine' && !p.smallCraft) {
      const ax = bowX - 30, ay = bowDeckY + 9;
      s += `<circle cx="${r2(ax)}" cy="${r2(ay)}" r="3" fill="${C.dark}"/>`
        + line(ax, ay, ax - 2, ay + 9, C.dark, 1.6)
        + line(ax - 6, ay + 7, ax + 2, ay + 7, C.dark, 1.4);
    }
    // 手すり: 甲板縁の線＋支柱（空母は飛行甲板側で描くため船体では省略）。
    if (p.kind !== 'carrier' && p.kind !== 'submarine' && !p.smallCraft) {
      s += path(`M${r2(sternX + 16)},${r2(sternDeckY - 2)} C${r2(sternX + span * 0.3)},${r2(deckY - 3.5)} `
        + `${r2(bowX - span * 0.32)},${r2(deckY - 4)} ${r2(bowX - 50)},${r2(bowDeckY - 3)}`,
        'none', 'rgba(230,240,248,0.5)', 0.8);
      if (full) {
        const n = Math.floor(span / 38);
        for (let i = 0; i <= n; i++) {
          const t = i / Math.max(1, n);
          const px = sternX + 20 + (span - 76) * t;
          const py = deckY - 3.5 - sheer * Math.max(0, (t - 0.72) / 0.28) * 0.8
            - sheer * 0.4 * Math.max(0, (0.16 - t) / 0.16);
          s += line(px, py, px, py + 4, 'rgba(230,240,248,0.4)', 0.7);
        }
      }
    }
    return s;
  }

  // 洋上背景: 空・海グラデーション、水平線の光、海面のきらめき。
  function backgroundSvg(p) {
    const rnd = seedOf(`${p.classKey || p.layout}-sea`);
    let s = rect(0, 0, 720, WL, `url(#${gid('sky')})`, null)
      + rect(0, WL, 720, 170 - WL, `url(#${gid('sea')})`, null)
      + rect(0, WL - 2, 720, 2.5, 'rgba(190,225,245,0.45)', null);
    const n = p.detail === 'light' ? 6 : 44;
    for (let i = 0; i < n; i++) {
      const w = 7 + rnd() * 26, x = rnd() * (720 - w), y = WL + 3 + rnd() * 35;
      s += rect(x, y, w, 1.6, rnd() > 0.45 ? 'rgba(160,210,240,0.35)' : 'rgba(125,211,252,0.22)', null);
    }
    return s;
  }

  // 接地感: 船体下の影、舷側の白波、艦首波、艦尾の航跡。
  function groundingSvg(p, x0, x1, stage = 0) {
    const rnd = seedOf(`${p.classKey || p.layout}-wake`);
    const span = x1 - x0;
    let s = `<ellipse cx="360" cy="${WL + 5}" rx="${r2(span * 0.52)}" ry="6" fill="rgba(4,20,36,0.45)"/>`;
    // 潜水艦には艦首波・泡沫・航跡を描かない。損傷時は航跡・艦首波を消す
    // （速力を落として漂う姿と食い違わせない）。
    if (p.kind === 'submarine') return s;
    const foamN = stage > 0 ? 0 : (p.detail === 'light' ? 5 : 24);
    for (let i = 0; i < foamN; i++) {
      const x = x0 + 14 + rnd() * (span - 28);
      const y = WL + 1 + rnd() * 4;
      s += rect(x, y, 6 + rnd() * 16, 1.5, 'rgba(235,248,255,0.5)', null);
    }
    if (stage > 0) return s;
    // 艦首波（右）と航跡（左へ薄く伸ばす）。
    s += path(`M${r2(x1 - 6)},${WL + 1} Q${r2(x1 + 16)},${WL + 3} ${r2(x1 + 30)},${WL + 8} `
      + `Q${r2(x1 + 8)},${WL + 6} ${r2(x1 - 14)},${WL + 4} Z`, 'rgba(235,248,255,0.35)', null)
      + path(`M${r2(x0 + 10)},${WL + 2} L${r2(Math.max(4, x0 - 52))},${WL + 9} `
      + `L${r2(Math.max(4, x0 - 40))},${WL + 13} L${r2(x0 + 16)},${WL + 5} Z`, 'rgba(200,230,250,0.20)', null);
    return s;
  }

  // 艦載艇（控えめに1〜2隻）。甲板上航空機は描かない。
  function boatSvg(cx, cy, scale = 1) {
    // cy は艇の上端。艇底が甲板架台に接地するよう、呼び出し側は
    // deckY-6 前後を渡す。ダビット2本で浮いて見えないようにする。
    const w = 30 * scale, h = 6 * scale;
    return line(cx - w / 2 + 2, cy + h, cx - w / 2 + 2, cy - 3, C.superLo, 1.2)
      + line(cx + w / 2 - 2, cy + h, cx + w / 2 - 2, cy - 3, C.superLo, 1.2)
      + path(`M${r2(cx - w / 2)},${r2(cy)} q${r2(w * 0.16)},${r2(h)} ${r2(w * 0.5)},${r2(h)} `
      + `q${r2(w * 0.34)},0 ${r2(w / 2)},${r2(-h)} Z`, C.super, C.line, 0.9)
      + line(cx - w / 2 + 3, cy + 0.5, cx + w / 2 - 3, cy + 0.5, 'rgba(38,54,70,0.5)', 0.9);
  }

  // supportY はバーベットが接地する甲板（船体内へ少し入れる）。背負い式で
  // baseY が甲板より13px高くても、バーベット円筒を甲板まで伸ばして浮かせない。
  function turretSvg(cx, baseY, w, h, dir, barrels, calibre, supportY = baseY + 5) {
    const x = cx - w / 2, y = baseY - h;
    const footY = Math.max(supportY, baseY + 3);
    const light = artDetail === 'light';
    const barb = poly([[x + 4, baseY - 2], [x + w - 4, baseY - 2],
      [x + w - 6, footY], [x + 6, footY]], C.superLo, C.line, 0.9)
      + (light ? '' : line(x + 3, baseY, x + w - 3, baseY, C.line, 1.2));
    const body = poly(dir > 0
      ? [[x, y + 3], [x + w - 6, y], [x + w, y + h], [x, y + h]]
      : [[x + 6, y], [x + w, y + 3], [x + w, y + h], [x, y + h]], C.super, C.line, 1.1)
      // 屋根の照りと後面の影、測距儀（詳細のみ。大口径砲塔のみ控えめに）。
      + (light ? '' : line(x + 3, y + 1.5, x + w - 3, y + 1.5, 'rgba(235,248,255,0.65)', 1.2)
        + rect(dir > 0 ? x + 1 : x + w - 5, y + 3, 4, h - 4, 'rgba(38,54,70,0.28)', null)
        + (calibre >= 20 ? rect(cx - 7, y - 3.5, 14, 3.5, C.superLo, C.line, 0.8) : ''));
    const bl = 11 + clamp(calibre, 8, 51) * 0.4;
    let guns = '';
    for (let i = 0; i < Math.max(1, barrels); i++) {
      const gy = y + h * (0.32 + i * 0.2);
      guns += dir > 0
        ? line(x + w - 4, gy, x + w + bl, gy - 2.5, C.line, 2.2)
        : line(x + 4, gy, x - bl, gy - 2.5, C.line, 2.2);
    }
    return `<g data-part="turret" data-base-y="${r2(baseY)}" data-support-y="${r2(footY)}">`
      + barb + body + guns + '</g>';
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
    // 後方へわずかに傾く煙突（輪郭の精密化）。左面に影、右面に照り。
    const rake = Math.min(6, h * 0.14);
    return poly([[x, baseY], [x + 3 - rake, topY], [x + w - 3 - rake, topY], [x + w, baseY]], C.super, C.line, 1.1)
      + poly([[x + 1, baseY], [x + 3 - rake, topY + 5], [x + w * 0.38 - rake, topY + 5], [x + w * 0.38, baseY]],
        'rgba(38,54,70,0.25)', null)
      + line(x + w - 4 - rake, topY + 5, x + w - 2, baseY - 2, 'rgba(235,248,255,0.5)', 1.1)
      + rect(x + 3 - rake, topY, w - 6, 5, C.dark, null);
  }

  // 電探アンテナは前檣（空母は島型/甲板檣、補助艦は前檣、潜水艦はセイル）に
  // 一箇所だけ描く。艦橋頂部には描かない（二重描画・不可視の防止）。
  function radarSvg(cx, topY) {
    const plate = rect(cx - 9, topY, 18, 7, 'rgba(56,189,248,0.28)', '#7dd3fc', 1);
    if (artDetail === 'light') return `<g data-part="radar">${plate}</g>`;
    return `<g data-part="radar">${plate}`
      + line(cx - 9, topY + 3.5, cx + 9, topY + 3.5, 'rgba(125,211,252,0.7)', 0.8)
      + line(cx - 3, topY, cx - 3, topY + 7, 'rgba(125,211,252,0.7)', 0.8)
      + line(cx + 3, topY, cx + 3, topY + 7, 'rgba(125,211,252,0.7)', 0.8) + '</g>';
  }
  function mastSvg(cx, baseY, h, radar) {
    let s = line(cx, baseY - h, cx - 11, baseY, C.superLo, 2)
      + line(cx, baseY - h, cx + 8, baseY, C.line, 2.4)
      + line(cx - 15, baseY - h * 0.7, cx + 15, baseY - h * 0.7, C.line, 1.6);
    if (artDetail !== 'light') {
      s += line(cx - 11, baseY - h * 0.86, cx + 11, baseY - h * 0.86, C.superLo, 1.4)
        + rect(cx - 8, baseY - h * 0.62, 16, 4, C.superLo, C.line, 0.8);
    }
    if (radar) s += radarSvg(cx, baseY - h - 7);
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
        if (i > 0 && artDetail !== 'light') s += line(cx - tw / 2 - 3, ty + th, cx + tw / 2 + 3, ty + th, C.line, 1.3);
      }
      s += rect(cx - 13, baseY - h - 7, 26, 7, C.super, C.line, 1)
        + line(cx - 10, baseY - h - 3.5, cx + 10, baseY - h - 3.5, C.dark, 2)
        + line(cx - 17, baseY - h - 10, cx + 17, baseY - h - 10, C.line, 2.2)
        + line(cx, baseY - h - 10, cx, baseY - h - 18, C.line, 1.8);
      return s;
    }
    if (p.bridge === 'castle') {
      // 高雄型等の城郭型艦橋: 大きく前方へ傾くが檣楼状ではない。
      let s = poly([[x, baseY], [x + 16, baseY - h], [x + w - 4, baseY - h], [x + w + 6, baseY]], C.super, C.line, 1.2);
      if (artDetail !== 'light') for (let i = 1; i <= 3; i++) {
        const ty = baseY - (h * i) / 4;
        s += line(x + 6 + i * 3, ty, x + w + 2 - i, ty, 'rgba(215,229,242,0.5)', 1.1);
      }
      s += poly([[x + 1, baseY], [x + 16, baseY - h + 1], [x + w * 0.4, baseY - h + 1], [x + w * 0.34, baseY]],
          'rgba(38,54,70,0.22)', null)
        + rect(x + 20, baseY - h - 9, w - 34, 9, C.superLo, C.line, 1)
        + line(x + 23, baseY - h - 4.5, x + w - 17, baseY - h - 4.5, C.dark, 2)
        + line(cx + 4, baseY - h - 16, cx + 4, baseY - h - 9, C.line, 2);
      return s;
    }
    if (p.bridge === 'box') {
      return rect(x, baseY - h, w, h, C.super, C.line, 1.2)
        + rect(x + 6, baseY - h - 8, w - 12, 8, C.superLo, C.line, 1)
        + line(x + 4, baseY - h * 0.55, x + w - 4, baseY - h * 0.55, 'rgba(215,229,242,0.5)', 1.1);
    }
    if (p.bridge === 'merchant') {
      let s = rect(x, baseY - h, w, h, C.super, C.line, 1.2)
        + rect(x, baseY - h, w * 0.34, h, 'rgba(38,54,70,0.22)', null)
        + rect(x + 4, baseY - h - 7, w - 8, 7, C.superLo, C.line, 1)
        + line(x + 5, baseY - h + 9, x + w - 5, baseY - h + 9, C.dark, 2.4);
      return s;
    }
    if (p.bridge === 'low') {
      // 小型艦の低い艦橋（護衛艦・哨戒艇等）。塔型・射撃指揮所にしない。
      const lh = Math.min(h, 30);
      return poly([[x, baseY], [x + 6, baseY - lh], [x + w - 6, baseY - lh], [x + w, baseY]], C.super, C.line, 1.1)
        + rect(x + 7, baseY - lh - 6, w - 14, 6, C.superLo, C.line, 0.9)
        + line(x + 9, baseY - lh - 3, x + w - 9, baseY - lh - 3, C.dark, 1.8);
    }
    // tower（米・軽巡・駆逐艦等）: 射撃指揮所（測距儀付き）を頂部に置く。
    // 電探は前檣側に一箇所だけ描く（艦橋と檣で二重にしない）。
    const s = poly([[x, baseY], [x + 8, baseY - h + 8], [x + w - 8, baseY - h + 8], [x + w, baseY]], C.super, C.line, 1.2)
      + poly([[x + 1, baseY], [x + 8, baseY - h + 9], [x + w * 0.34, baseY - h + 9], [x + w * 0.34, baseY]],
        'rgba(38,54,70,0.22)', null)
      + rect(x + 8, baseY - h, w - 16, 9, C.superLo, C.line, 1)
      + line(x + 10, baseY - h + 4.5, x + w - 10, baseY - h + 4.5, C.dark, 2.2)
      + line(x + 6, baseY - h * 0.5, x + w - 6, baseY - h * 0.5, 'rgba(215,229,242,0.5)', 1.1)
      + rect(cx - 8, baseY - h - 6, 16, 6, C.super, C.line, 0.9)
      + line(cx - 11, baseY - h - 4, cx + 11, baseY - h - 4, C.line, 1.6);
    return s;
  }

  function aaMountsSvg(p, x0, x1, deckY) {
    if (!p.aaMounts || p.kind === 'submarine') return '';
    const light = artDetail === 'light';
    const n = light ? Math.min(p.aaMounts, p.role === 'BB' ? 6 : 4) : p.aaMounts; // 軽量描画でも対空強化戦艦（aaMounts 7〜8）を通常戦艦（4以下）と見分けられる上限（巡洋艦は要素予算のため4）
    const rnd = seedOf(`${p.classKey || p.layout}-aa`);
    let s = '';
    for (let i = 0; i < n; i++) {
      const x = x0 + (x1 - x0) * (0.3 + 0.44 * (n === 1 ? 0.5 : i / (n - 1))) + (rnd() - 0.5) * 8;
      s += poly([[x - 7, deckY + 1], [x - 5, deckY - 11], [x + 6, deckY - 11], [x + 8, deckY + 1]], C.superLo, C.line, 0.9)
        + line(x + 1, deckY - 10, x + 11, deckY - 18, C.line, 1.7)
        + (light ? '' : line(x + 3, deckY - 9, x + 13, deckY - 16, C.superLo, 1.4));
    }
    return s;
  }

  // part: 'hull'（破孔等、海面反射に含める）| 'smoke'（煙、反射に含めない）
  function damageOverlaySvg(p, x0, x1, deckY, stage, part = 'hull') {
    // 被弾=弾痕・破孔・薄い煙 / 大破=破孔増・甲板貫通孔・濃い煙。
    // 甲板崩壊・煙突垂れ下がり・消火放水は描かない（非現実的として不採用）。
    // 配置は艦級キーで決定的（同じ艦級・同じ段階は常に同じ絵）。
    if (!stage) return '';
    const rnd = seedOf(`${p.classKey || p.layout}-damage${stage}`);
    const span = x1 - x0;
    if (part === 'smoke') {
      // 薄い煙（火災オーバーレイとは別）。反射へ含めないため別グループ。
      let smoke = `<g data-ship-damage-smoke="${stage}">`;
      const smokeN = p.detail === 'light' ? 2 : (stage === 2 ? 5 : 3);
      const sx0 = x0 + span * (p.kind === 'carrier' ? 0.34 : 0.46);
      for (let i = 0; i < smokeN; i++) {
        const rx = 15 + i * 6, ry = 7 + i * 2.4;
        const cx = clamp(sx0 - 16 - i * 22, rx + 2, 720 - rx - 2);
        const cy = Math.max(deckY - 26 - i * 8, ry + 2);
        smoke += `<ellipse cx="${r2(cx)}" cy="${r2(cy)}" rx="${r2(rx)}" ry="${r2(ry)}" fill="${C.smokeHi}" opacity="${0.34 - i * 0.05}"/>`;
      }
      return smoke + '</g>';
    }
    let s = `<g data-ship-damage-overlay="${stage}">`;
    const holes = p.detail === 'light' ? (stage === 2 ? 6 : 3) : (stage === 2 ? 16 : 7);
    for (let i = 0; i < holes; i++) {
      const hx = x0 + span * (0.1 + rnd() * 0.8);
      const hy = deckY + 4 + rnd() * Math.max(6, WL - deckY - 10);
      const r = (stage === 2 ? 3.4 : 2.4) + rnd() * 3.2;
      s += `<ellipse cx="${r2(hx)}" cy="${r2(hy)}" rx="${r2(r * 1.5)}" ry="${r2(r)}" fill="#141c26" stroke="rgba(215,229,242,0.55)" stroke-width="0.9"/>`
        + line(hx - r * 1.8, hy + r * 0.6, hx + r * 1.8, hy - r * 0.5, 'rgba(20,28,38,0.7)', 1.4);
    }
    // 上部構造の弾痕
    for (let i = 0; i < (p.detail === 'light' ? 2 : (stage === 2 ? 8 : 3)); i++) {
      const hx = x0 + span * (0.28 + rnd() * 0.44);
      const hy = deckY - 6 - rnd() * 30;
      s += `<circle cx="${r2(hx)}" cy="${r2(hy)}" r="${r2(1.8 + rnd() * 2.2)}" fill="#141c26" opacity="0.85"/>`;
    }
    if (stage === 2) {
      // 甲板貫通孔（空母は飛行甲板、その他は上甲板）。崩壊はさせない。
      const dx = p.kind === 'carrier' ? x0 + span * 0.34 : x0 + span * 0.46;
      s += `<ellipse cx="${r2(dx)}" cy="${r2(deckY + 2)}" rx="26" ry="4.6" fill="#0d141d" stroke="rgba(215,229,242,0.6)" stroke-width="1"/>`
        + line(dx - 30, deckY + 1, dx - 12, deckY - 3, 'rgba(20,28,38,0.8)', 1.6)
        + line(dx + 12, deckY + 3, dx + 32, deckY, 'rgba(20,28,38,0.8)', 1.6);
    }
    return s + '</g>';
  }

  function fireOverlaySvg(p, x0, x1, deckY) {
    // 炎・煙オーバーレイ（消火放水なし）。空母は後部格納庫、その他は中央部。
    const fx = p.kind === 'carrier' ? x0 + (x1 - x0) * 0.3 : x0 + (x1 - x0) * 0.46;
    const fy = p.kind === 'carrier' ? deckY - 16 : deckY - 4;
    const rnd = seedOf(`${p.classKey || p.layout}-fire`);
    let s = `<g data-ship-fire-overlay="1">`;
    for (let i = 0; i < (p.detail === 'light' ? 3 : 7); i++) {
      const rx = 20 + i * 7, ry = 11 + i * 3;
      // 煙がviewBox上端・左端で切れないよう中心を内側へ寄せる（空母は甲板が高い）。
      const sx = clamp(fx - 30 - i * 17, rx + 2, 720 - rx - 2);
      const sy = Math.max(fy - 34 - i * 7, ry + 2);
      s += `<ellipse cx="${r2(sx)}" cy="${r2(sy)}" rx="${r2(rx)}" ry="${r2(ry)}" fill="${i % 2 ? C.smoke : C.smokeHi}" opacity="${0.82 - i * 0.07}"/>`;
    }
    for (let i = 0; i < (p.detail === 'light' ? 4 : 9); i++) {
      const bx = fx - 44 + i * (p.detail === 'light' ? 24 : 11) + (rnd() - 0.5) * 6;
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
    // 三段甲板は上段が艦尾側から始まり艦首側が短い（下段が艦首へ出る）。
    const deckX = p.deckLevels > 1 ? x0 + 6 : x1 - deckLen - 6;
    const deckCol = p.armoredDeck ? C.deckGrey : C.deck;
    // 格納庫壁面（閉鎖式）と飛行甲板。甲板は厚い板にせず薄く、端部に支柱。
    s += rect(deckX + 10, deckY + 4, deckLen - 24, hullTop - deckY - 1, C.superLo, C.line, 1);
    if (p.detail === 'light') {
      // 軽量: 格納庫開口部を破線1本で表す。
      s += `<line x1="${r2(deckX + 26)}" y1="${r2(deckY + 10.5)}" x2="${r2(deckX + deckLen - 30)}" y2="${r2(deckY + 10.5)}" `
        + 'stroke="rgba(20,35,50,0.4)" stroke-width="7" stroke-dasharray="22 14"/>';
    } else {
      for (let i = 0; i < 10; i++) {
        const x = deckX + 24 + (deckLen - 56) * (i / 9);
        s += rect(x, deckY + 7, 22, 7, 'rgba(20,35,50,0.35)', 'rgba(215,229,242,0.35)', 0.7)
          + line(x + 7, deckY + 7, x + 7, deckY + 14, 'rgba(215,229,242,0.3)', 0.7)
          + line(x + 15, deckY + 7, x + 15, deckY + 14, 'rgba(215,229,242,0.3)', 0.7);
      }
    }
    // 飛行甲板下の陰影と甲板縁の手すり線。
    s += rect(deckX + 6, deckY + 4.5, deckLen - 12, 3, 'rgba(8,24,40,0.35)', null)
      + line(deckX + 2, deckY - 2, deckX + deckLen - 2, deckY - 2, 'rgba(230,240,248,0.4)', 0.8);
    if (p.deckLevels > 1) {
      const span = x1 - x0;
      s += rect(x1 - span * 0.34, deckY + 10, span * 0.34 - 8, 3.5, C.deckGrey, C.line, 0.9)
        + rect(x1 - span * 0.24, deckY + 17, span * 0.24 - 6, 3.5, C.deckGrey, C.line, 0.9);
    }
    s += rect(deckX, deckY, deckLen, 4.5, deckCol, C.line, 1.2)
      + line(deckX + 4, deckY + 4.5, deckX + 22, hullTop, C.superLo, 1.6)
      + line(deckX + deckLen - 4, deckY + 4.5, deckX + deckLen - 26, hullTop, C.superLo, 1.6);
    if (p.detail !== 'light') for (let i = 0; i < 18; i++) {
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
      if (p.masts || p.radar) s += mastSvg(x0 + (x1 - x0) * 0.56, deckY, 44, p.radar);
    } else {
      // 島型なし（三段甲板等）: 島型細部は描かず、甲板檣だけ置く。
      // 電探はこの檣に描く（判定ありなのに不可視にしない）。
      if (p.masts || p.radar) s += mastSvg(x0 + (x1 - x0) * 0.56, deckY, 44, p.radar);
      for (let i = 0; i < p.funnels; i++) {
        const fx = x0 + (x1 - x0) * (0.44 + i * 0.12);
        s += p.funnelStyle === 'side' ? sideFunnelSvg(fx, deckY, 38)
          : funnelSvg(fx, deckY + 8, 20, 28, p.funnelStyle);
      }
    }
    if (p.exhaustDuct) {
      // 両舷排煙路（加賀）: 舷側を艦尾まで走る太いダクトと艦尾の排煙口。
      const ductY = deckY + 9;
      s += `<g data-part="exhaust-duct">`
        + rect(x0 + 20, ductY, (x1 - x0) * 0.52, 9, C.superLo, C.line, 1.1)
        + path(`M${r2(x0 + 24)},${r2(ductY + 9)} L${r2(x0 + 12)},${r2(ductY + 16)} L${r2(x0 + 30)},${r2(ductY + 16)} L${r2(x0 + 36)},${r2(ductY + 9)} Z`, C.superLo, C.line, 1.1)
        + `<ellipse cx="${r2(x0 + 21)}" cy="${r2(ductY + 16)}" rx="9" ry="3.2" fill="${C.dark}" stroke="${C.line}" stroke-width="0.9"/></g>`;
    }
    // ケースメート砲は舷側の小砲口＋砲身（四角い箱にしない）
    const caseGun = (cx, dir) => `<circle cx="${r2(cx)}" cy="${r2(WL - 17)}" r="3.4" fill="${C.dark}" stroke="${C.line}" stroke-width="0.9"/>`
      + line(cx + dir * 3, WL - 17, cx + dir * 20, WL - 18, C.line, 1.9);
    for (let i = 0; i < (p.casemates[0] || 0); i++) s += caseGun(x1 - 62 - i * 26, 1);
    for (let i = 0; i < (p.casemates[1] || 0); i++) s += caseGun(x0 + 58 + i * 26, -1);
    if (p.turrets[0] > 0 && p.deckLevels > 1) {
      s += turretSvg(x1 - 118, deckY + 15, 30, 10, 1, p.barrels, p.calibre, deckY + 19);
    }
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
      s += turretSvg(cx, deckY - lift, turretW, turretH, 1, p.barrels, p.calibre, deckY + 3);
    }
    // 後部砲塔（艦尾側から末番…、艦橋寄りが背負い式で高い）
    for (let i = 0; i < p.turrets[1]; i++) {
      const cx = x0 + 58 + i * step;
      const lift = (p.heights[1][p.turrets[1] - 1 - i] || 0) * 13;
      s += turretSvg(cx, deckY - lift, turretW, turretH, -1, p.barrelsAft || p.barrels, p.calibre, deckY + 3);
    }
    // 中央砲塔（扶桑・伊勢型）
    for (let i = 0; i < (p.midTurrets || 0); i++) {
      s += turretSvg(x0 + span * (0.36 + i * 0.13), deckY - 4, turretW, turretH, i === 0 ? -1 : 1, p.barrels, p.calibre, deckY + 3);
    }
    // 艦橋・煙突・マスト（煙突は艦橋後方へ本数分配置）
    const funnelZoneX = bridgeCx - p.bridgeW / 2 - 26;
    for (let i = 0; i < p.funnels; i++) {
      const w = (p.funnelWidths && p.funnelWidths[i]) || p.funnelW || 22;
      const style = p.funnelStyle === 'curved1' && i > 0 ? 'straight' : p.funnelStyle;
      s += funnelSvg(funnelZoneX - i * (w + 18), deckY, Math.min(w, 28), 38 - i * 2, style);
    }
    s += bridgeSvg(p, bridgeCx, deckY);
    // 小艇（哨戒艇・砲艦・護衛艦）は檣を比例して低くする。
    const mastH = (p.layout === 'pb' || p.layout === 'gunboat') ? 44
      : p.layout === 'de' ? 50 : 62;
    if (p.masts >= 1) s += mastSvg(bridgeCx + p.bridgeW / 2 + 16, deckY, mastH, p.radar);
    if (p.masts >= 2) s += mastSvg(x0 + span * 0.3, deckY, mastH - 6, false);
    if (!p.masts && p.radar) s += mastSvg(bridgeCx + p.bridgeW / 2 + 16, deckY, mastH, true);
    if (p.catapult) {
      const cx = p.aftDeck ? x0 + span * 0.2 : x0 + span * 0.32;
      s += line(cx - 26, deckY - 8, cx + 26, deckY - 8, C.line, 2)
        + line(cx - 22, deckY - 8, cx - 22, deckY + 1, C.superLo, 1.6)
        + line(cx, deckY - 8, cx, deckY + 1, C.superLo, 1.6)
        + line(cx + 22, deckY - 8, cx + 22, deckY + 1, C.superLo, 1.6)
        + line(cx + 20, deckY - 8, cx + 34, deckY - 26, C.superLo, 1.6);
    }
    if (p.aftDeck) s += rect(x0 + 26, deckY - 4, span * 0.26, 4, C.deckGrey, C.line, 0.9);
    if (p.torp) {
      const tx = x0 + span * 0.44;
      s += rect(tx - 13, deckY - 2, 6, 4, C.superLo, C.line, 0.8)
        + rect(tx + 7, deckY - 2, 6, 4, C.superLo, C.line, 0.8)
        + rect(tx - 16, deckY - 8, 32, 7, C.dark, C.line, 0.9)
        + line(tx - 20, deckY - 5, tx + 20, deckY - 5, C.line, 1.8);
    }
    if (p.detail !== 'light' && !p.smallCraft) {
      // 艦載艇（煙突後方の甲板上、艇底を甲板へ接地）と探照灯。
      if (p.calibre >= 12 && p.role !== 'PB') s += boatSvg(x0 + span * 0.36, deckY - 6, 0.9);
      const slx = bridgeCx - p.bridgeW / 2 - 12;
      s += line(slx, deckY, slx, deckY - 12, C.superLo, 2)
        + `<circle cx="${r2(slx)}" cy="${r2(deckY - 15)}" r="4" fill="${C.super}" stroke="${C.line}" stroke-width="0.9"/>`
        + `<circle cx="${r2(slx + 1)}" cy="${r2(deckY - 15)}" r="2" fill="rgba(254,240,180,0.85)"/>`;
    }
    // 爆雷投下軌条（駆逐・護衛・哨戒の艦尾。防空巡等には付けない）。
    if (p.asw > 0 && (['DD', 'DE', 'PB', 'APD'].includes(p.role) || (p.role === 'CL' && p.asw >= 14)) && !p.smallCraft && p.year >= 1941) { // 対潜巡洋艦（香取型対潜掃討艦・五十鈴型）も艦尾軌条を描く
      s += line(x0 + 18, deckY - 5, x0 + 44, deckY - 5, C.line, 1.6)
        + line(x0 + 20, deckY - 5, x0 + 20, deckY + 1, C.superLo, 1.3)
        + line(x0 + 42, deckY - 5, x0 + 42, deckY + 1, C.superLo, 1.3)
        + `<circle cx="${r2(x0 + 26)}" cy="${r2(deckY - 8)}" r="2.6" fill="${C.dark}" stroke="${C.line}" stroke-width="0.7"/>`
        + `<circle cx="${r2(x0 + 34)}" cy="${r2(deckY - 8)}" r="2.6" fill="${C.dark}" stroke="${C.line}" stroke-width="0.7"/>`;
    }
    s += aaMountsSvg(p, x0, x1, deckY);
    return s;
  }

  function renderSubmarine(p, x0, x1) {
    // 潜水艦には舷窓・手すり・シアー・艦首波・泡沫・反射を描かない
    // （反射・接地は renderSvg/groundingSvg 側で除外）。
    // 特殊潜航艇は船体・セイル・潜望鏡を比例して小さくし、甲板細部を省く。
    const midget = p.layout === 'ss_midget';
    const cy = WL - 2;
    const halfH = midget ? 10 : 17;
    const botH = midget ? 8 : 13;
    let s = path(`M${r2(x0 + 8)},${cy} Q${r2(x0 + 40)},${cy - halfH} ${r2(x0 + 110)},${cy - halfH} `
      + `L${r2(x1 - 110)},${cy - halfH} Q${r2(x1 - 30)},${cy - halfH + 2} ${r2(x1)},${cy} `
      + `Q${r2(x1 - 40)},${cy + botH} ${r2(x1 - 120)},${cy + botH} L${r2(x0 + 110)},${cy + botH} `
      + `Q${r2(x0 + 36)},${cy + botH - 2} ${r2(x0 + 8)},${cy} Z`, `url(#${gid('hullGrad')})`, C.line, 1.4);
    const sailX = x0 + (x1 - x0) * 0.52;
    const sailW = midget ? 30 : 54;
    const sailH = midget ? 16 : 26;
    const sailTop = cy - halfH + 1 - sailH;
    s += poly([[sailX - sailW / 2, cy - halfH + 1], [sailX - sailW / 2 + 8, sailTop],
        [sailX + sailW / 2 - 6, sailTop], [sailX + sailW / 2, cy - halfH + 1]], C.super, C.line, 1.2)
      + line(sailX, sailTop, sailX, sailTop - (midget ? 9 : 16), C.line, 2)
      + line(sailX, sailTop - (midget ? 9 : 16), sailX + (midget ? 6 : 10), sailTop - (midget ? 9 : 16), C.line, 2);
    if (!midget) {
      // 甲板ケーシング線と排水孔（控えめ）。
      s += line(x0 + 70, cy - 14, x1 - 90, cy - 14, 'rgba(230,240,248,0.45)', 1);
      if (p.detail !== 'light') {
        for (let i = 0; i < 12; i++) {
          const px = x0 + 80 + (x1 - x0 - 180) * (i / 11);
          s += rect(px, cy - 8, 7, 2.4, 'rgba(20,34,48,0.6)', null);
        }
        s += line(sailX + 12, sailTop, sailX + 12, sailTop - 12, C.line, 1.8)
          + line(sailX + 12, sailTop - 12, sailX + 20, sailTop - 12, C.line, 1.8);
      }
    }
    if (p.radar) s += radarSvg(sailX, sailTop - 24);
    if (p.turrets[0] > 0 && !midget) s += turretSvg(x1 - 150, cy - 15, 26, 10, 1, 1, 12, cy - 11);
    s += line(x0 + 30, cy - 8, x0 + 52, cy - 8 - halfH + 5, C.superLo, 2.4)
      + line(x1 - 60, cy + 6, x1 - 34, cy + botH + 3, C.superLo, 2.4);
    return s;
  }

  function renderAuxiliary(p, x0, x1, deckY) {
    let s = hullSvg(p, x0, x1, deckY);
    const span = x1 - x0;
    if (p.tankerDeck) {
      s += rect(x0 + span * 0.18, deckY - 5, span * 0.62, 6, C.superLo, C.line, 0.9)
        + line(x0 + span * 0.18, deckY - 11, x0 + span * 0.8, deckY - 11, C.line, 1.6)
        + line(x0 + span * 0.24, deckY - 11, x0 + span * 0.24, deckY - 5, C.superLo, 1.4)
        + line(x0 + span * 0.5, deckY - 11, x0 + span * 0.5, deckY - 5, C.superLo, 1.4)
        + line(x0 + span * 0.76, deckY - 11, x0 + span * 0.76, deckY - 5, C.superLo, 1.4);
    } else if (!p.escortAux) {
      s += rect(x0 + span * 0.1, deckY - 8, span * 0.2, 8, C.superLo, C.line, 0.9)
        + rect(x0 + span * 0.68, deckY - 8, span * 0.2, 8, C.superLo, C.line, 0.9);
    }
    if (p.aftDeck) {
      s += rect(x0 + 30, deckY - 9, 5, 10, C.superLo, C.line, 0.8)
        + rect(x0 + 24 + span * 0.15, deckY - 9, 5, 10, C.superLo, C.line, 0.8)
        + rect(x0 + 19 + span * 0.3, deckY - 9, 5, 10, C.superLo, C.line, 0.8)
        + rect(x0 + 24, deckY - 14, span * 0.3, 5, C.deckGrey, C.line, 0.9);
    }
    const bridgeCx = x0 + span * 0.52;
    for (let i = 0; i < p.funnels; i++) {
      s += funnelSvg(bridgeCx - 52 - i * 40, deckY, p.funnelW || 22, 40, p.funnelStyle);
    }
    s += bridgeSvg(p, bridgeCx, deckY);
    // 電探は前檣（檣1本の艦はその檣）に一箇所だけ描く。
    const auxMastH = p.escortAux ? 44 : 52;
    if (p.masts >= 1) s += mastSvg(x0 + span * 0.24, deckY, auxMastH, p.masts < 2 && p.radar)
      + line(x0 + span * 0.24, deckY - 44, x0 + span * 0.12, deckY - 8, C.superLo, 1.4);
    if (p.masts >= 2) s += mastSvg(x0 + span * 0.78, deckY, auxMastH, p.radar)
      + line(x0 + span * 0.78, deckY - 44, x0 + span * 0.9, deckY - 8, C.superLo, 1.4);
    if (!p.masts && p.radar) s += mastSvg(x0 + span * 0.78, deckY, auxMastH, true);
    if (p.detail !== 'light' && !p.tankerDeck && !p.escortAux && p.role !== 'LSV') {
      // 荷役ブーム（キングポスト＋斜めブーム、檣と重ねない）と艦載艇。
      for (const bx of [x0 + span * 0.16, x0 + span * 0.66]) {
        s += line(bx, deckY - 8, bx, deckY - 34, C.superLo, 2.2)
          + line(bx, deckY - 32, bx + 30, deckY - 12, C.line, 1.5)
          + line(bx + 30, deckY - 12, bx + 30, deckY - 6, 'rgba(230,240,248,0.6)', 0.9);
      }
      s += boatSvg(x0 + span * 0.64, deckY - 6, 0.85);
    }
    if (p.escortAux && p.asw > 0 && p.year >= 1941) {
      s += line(x0 + 18, deckY - 5, x0 + 44, deckY - 5, C.line, 1.6)
        + `<circle cx="${r2(x0 + 26)}" cy="${r2(deckY - 8)}" r="2.6" fill="${C.dark}" stroke="${C.line}" stroke-width="0.7"/>`
        + `<circle cx="${r2(x0 + 34)}" cy="${r2(deckY - 8)}" r="2.6" fill="${C.dark}" stroke="${C.line}" stroke-width="0.7"/>`;
    }
    if (p.turrets[1] > 0) s += turretSvg(x0 + 56, deckY, 30, 12, -1, p.barrelsAft || p.barrels, p.calibreAft || p.calibre, deckY + 3);
    if (p.turrets[0] > 0) s += turretSvg(x1 - 56, deckY, 30, 12, 1, p.barrels, p.calibre, deckY + 3);
    s += aaMountsSvg(p, x0, x1, deckY);
    return s;
  }

  // 軽量モード予算（識別図譜一覧・検索再生成用）: filter/mask/use/clipPath
  // 禁止、要素数・バイト数上限。スモークで全390艦級を検証する。
  const LIGHT_BUDGET = {
    maxBytes: 12500, maxElements: 140, // ブルックリン級等15cm三連装5基の軽量+大破+火災実測12,276Bに合わせ2026-12-18是正（旧12,000は既存超過）
    forbidden: ['<filter', '<mask', '<use', '<clipPath', 'feTurbulence']
  };
  // 文字列キャッシュ: 同条件の再描画（検索入力のたびの一覧再生成等）は
  // テンプレート再利用で済ませ、IDだけ毎回一意化する。
  const artCache = new Map();
  let artRenderSeq = 0;
  function renderSvg(layout, classKey = '', opts = {}) {
    const spec = opts.spec || null;
    // 壊れた入力（refitsが文字列等）でも例外にしない。
    const refits = Array.isArray(opts.refits) ? opts.refits : [];
    opts = { ...opts, refits };
    const key = [layout, classKey, opts.year || '', opts.detail || '',
      opts.damageStage || 0, opts.fire ? 1 : 0,
      Math.round((Number(opts.trimDeg) || 0) * 10) / 10,
      Math.round((Number(opts.sinkRatio) || 0) * 100) / 100,
      refits.join(','), opts.radarFitted ? 1 : 0, opts.className || '',
      opts.owner || '', opts.role || '',
      spec ? [spec.owner, spec.role, spec.layout, spec.buoyancy, spec.aa,
        spec.asw, spec.airCap, spec.torpPower, spec.airRadarNm,
        spec.surfaceRadarNm, spec.armament?.main || '',
        (spec.refitOptions || []).join(','),
        spec.catalogYear || spec.build?.catalogYear || '', spec.build?.minYear || ''].join('|') : '',
      opts.profile ? `${opts.profile.layout || ''}|${opts.profile.sx || ''}` : ''
    ].join('::');
    let template = artCache.get(key);
    if (template != null) { artCache.delete(key); artCache.set(key, template); } // LRU
    if (template == null) {
      template = renderSvgInner(layout, classKey, opts);
      if (artCache.size >= 700) artCache.delete(artCache.keys().next().value);
      artCache.set(key, template);
    }
    // ID一意性: 同じ艦影を同一ページに複数並べても定義が衝突しないよう、
    // 描画ごとに連番を付ける（絵そのものは決定的）。
    artRenderSeq += 1;
    return template.split('__UID__').join(`u${artRenderSeq.toString(36)}`);
  }

  // 描画本体（第3版）。opts: { fire, damageStage:0|1|2, trimDeg, sinkRatio,
  // spec, profile, className, year（表示年代）, refits（施工済み改装キー配列）,
  // detail:'light'（一覧用・予算内）|'full'（詳細・図鑑用） }
  function renderSvgInner(layout, classKey = '', opts = {}) {
    const p = deriveParams(layout, classKey, opts.spec || null, opts.profile || null, opts);
    artDetail = p.detail;
    const span = 648 * p.len;
    const x0 = 360 - span / 2, x1 = 360 + span / 2;
    const deckY = p.kind === 'carrier' ? WL - p.freeboard - 16 : WL - p.freeboard;
    const stage = clamp(Math.round(Number(opts.damageStage) || 0), 0, 2);
    artUid = '__UID__';
    let body = '';
    if (p.kind === 'carrier') body = renderCarrier(p, x0, x1, deckY);
    else if (p.kind === 'submarine') body = renderSubmarine(p, x0, x1);
    else if (p.kind === 'auxiliary') body = renderAuxiliary(p, x0, x1, deckY);
    else body = renderGunship(p, x0, x1, deckY);
    const damage = damageOverlaySvg(p, x0, x1, deckY, stage, 'hull');
    const damageSmoke = damageOverlaySvg(p, x0, x1, deckY, stage, 'smoke');
    const fire = opts.fire ? fireOverlaySvg(p, x0, x1, deckY) : '';
    // 大破時の姿勢: トリム（艦首/艦尾沈下）を側面の傾き、浸水を沈下で表す。
    // 横傾斜（list）は横断面図が担うため、側面では回転させない（二重表現回避）。
    // 回転は最大3度・沈下は最大9pxに抑え、甲板崩壊のような誇張はしない。
    let posture = '', pitch = 0, sink = 0;
    if (stage === 2) {
      // トリム・浸水が無い大破（損傷率のみ等）で傾き・沈下を捏造しない。
      pitch = clamp(Number.isFinite(Number(opts.trimDeg)) ? Number(opts.trimDeg) : 0, -3, 3);
      sink = clamp((Number.isFinite(Number(opts.sinkRatio)) ? Number(opts.sinkRatio) : 0) * 14, 0, 9);
      if (pitch !== 0 || sink !== 0) {
        posture = ` transform="translate(0 ${r2(sink)}) rotate(${r2(pitch)} 360 ${WL})"`;
      }
    }
    const label = opts.className ? `${opts.className} ` : '';
    const stateLabel = `${stage === 2 ? ' 大破' : stage === 1 ? ' 被弾' : ''}${opts.fire ? ' 火災発生中' : ''}`;
    const aria = esc(`${label}側面図（右舷側面）${stateLabel}`);
    const full = p.detail !== 'light';
    // defs: 軽量は空・海・船体の3グラデーションのみ。詳細は陰影・錆・
    // 反射フェード用マスクと、水線下帯（y=128..170）に限定した歪み
    // フィルタ領域（反射のラスタ範囲を海面だけに絞る）。
    let defs = '<defs>'
      + `<linearGradient id="${gid('sky')}" x1="0" y1="0" x2="0" y2="1">`
      + '<stop offset="0" stop-color="#07182b"/><stop offset="0.62" stop-color="#0e2f4c"/>'
      + '<stop offset="0.92" stop-color="#2a6488"/><stop offset="1" stop-color="#7fb2c9"/></linearGradient>'
      + `<linearGradient id="${gid('sea')}" x1="0" y1="0" x2="0" y2="1">`
      + '<stop offset="0" stop-color="#2e7ba6"/><stop offset="0.25" stop-color="#17557e"/>'
      + '<stop offset="1" stop-color="#082a45"/></linearGradient>'
      + `<linearGradient id="${gid('hullGrad')}" x1="0" y1="0" x2="0" y2="1">`
      + '<stop offset="0" stop-color="#bccddd"/><stop offset="0.5" stop-color="#93aabd"/>'
      + '<stop offset="1" stop-color="#6d869e"/></linearGradient>';
    if (full) {
      defs += `<linearGradient id="${gid('vLight')}" x1="0" y1="0" x2="0" y2="1">`
        + '<stop offset="0" stop-color="rgba(255,255,255,0.18)"/><stop offset="0.38" stop-color="rgba(255,255,255,0.02)"/>'
        + '<stop offset="0.72" stop-color="rgba(16,34,52,0.05)"/><stop offset="1" stop-color="rgba(8,24,40,0.22)"/></linearGradient>'
        + `<linearGradient id="${gid('vSide')}" x1="0" y1="0" x2="1" y2="0">`
        + '<stop offset="0" stop-color="rgba(10,28,46,0.15)"/><stop offset="0.3" stop-color="rgba(10,28,46,0.02)"/>'
        + '<stop offset="0.68" stop-color="rgba(255,255,255,0.02)"/><stop offset="1" stop-color="rgba(255,255,255,0.12)"/></linearGradient>'
        + `<linearGradient id="${gid('rust')}" x1="0" y1="0" x2="0" y2="1">`
        + '<stop offset="0" stop-color="rgba(146,84,48,0.5)"/><stop offset="1" stop-color="rgba(146,84,48,0)"/></linearGradient>'
        + `<linearGradient id="${gid('reflFade')}" x1="0" y1="0" x2="0" y2="1">`
        + '<stop offset="0" stop-color="#fff" stop-opacity="0.8"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>'
        + `<mask id="${gid('reflMask')}"><rect x="0" y="${WL}" width="720" height="${170 - WL}" fill="url(#${gid('reflFade')})"/></mask>`
        + `<filter id="${gid('wobble')}" filterUnits="userSpaceOnUse" x="0" y="${WL}" width="720" height="${170 - WL}">`
        + '<feTurbulence type="fractalNoise" baseFrequency="0.012 0.11" numOctaves="2" seed="7" result="n"/>'
        + '<feDisplacementMap in="SourceGraphic" in2="n" scale="5"/></filter>';
    }
    defs += '</defs>';
    // 海面反射: 潜水艦には描かない。炎・煙は反射に含めないため、艦影
    // グループ（船体＋破孔）だけを反転し、炎煙はグループ外に置く。
    // 大破の傾き・沈下は艦影グループの姿勢変換ごと反転するので追随する。
    const shipGroup = `<g id="${gid('ship')}"${posture}>${body}${damage}</g>`;
    let reflection = '';
    if (p.kind !== 'submarine' && full) {
      reflection = `<g data-part="sea-reflection" mask="url(#${gid('reflMask')})"`
        + ` filter="url(#${gid('wobble')})" opacity="0.20">`
        + `<use href="#${gid('ship')}" transform="translate(0 ${2 * WL}) scale(1 -1)"/></g>`;
    } else if (p.kind !== 'submarine') {
      // 軽量: use/mask/filter を使わず、船体の映り込みを薄い台形2枚で表す。
      // 姿勢は傾きを反転して連動させる。
      const reflPosture = (pitch || sink) ? ` transform="translate(0 ${r2(-sink)}) rotate(${r2(-pitch)} 360 ${WL})"` : '';
      reflection = `<g data-part="sea-reflection"${reflPosture}>`
        + path(`M${r2(x0 + 24)},${WL + 1} L${r2(x1 - 44)},${WL + 1} L${r2(x1 - 86)},${WL + 17} `
          + `L${r2(x0 + 64)},${WL + 17} Z`, 'rgba(150,185,210,0.14)', null)
        + rect(360 - span * 0.16, WL + 2, span * 0.32, 9, 'rgba(150,185,210,0.10)', null)
        + '</g>';
    }
    return `<svg class="side-svg ship-parametric-art" viewBox="0 0 720 170" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${aria}" `
      + `data-ship-art="parametric" data-visual="v3" data-class-key="${esc(classKey)}" data-layout="${esc(p.layout)}" `
      + `data-year="${p.year}" data-radar="${p.radar ? 1 : 0}" data-art-detail="${p.detail}" `
      + `data-turrets="${p.turretTotal}" data-turrets-fore="${p.turrets[0]}" data-turrets-aft="${p.turrets[1]}" `
      + `data-funnels="${p.funnels}" data-funnel-style="${esc(p.funnelStyle)}" data-bridge="${esc(p.bridge)}" data-island-x="${p.bridge === 'island' ? p.islandX : ''}" data-island-w="${p.bridge === 'island' ? p.islandW : ''}" `
      + `data-fire="${opts.fire ? 1 : 0}" data-damage="${stage}">`
      + defs + backgroundSvg(p) + reflection + groundingSvg(p, x0, x1, stage)
      + shipGroup + (posture ? `<g${posture}>${damageSmoke}${fire}</g>` : damageSmoke + fire) + '</svg>';
  }

  global.SolomonShipParametricArt = {
    deriveParams,
    renderSvg,
    assessDamage,
    overrideKeys: Object.keys(PARAM_OVERRIDES),
    radarFromYear: RADAR_FROM_YEAR,
    lightBudget: LIGHT_BUDGET
  };
})(window);
