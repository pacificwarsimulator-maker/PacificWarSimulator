(function(global) {
  const cui = global.SolomonCommonUI || {};
  const $ = cui.$ || ((id) => document.getElementById(id));
  const bindAll = cui.bindAll || ((root, attr, fn) => root?.querySelectorAll(`[${attr}]`).forEach((b) => { b.onclick = (e) => fn(b.getAttribute(attr), b, e); }));

  let catalogState = { sideMode: 'own', category: 'ships', subFilter: 'all', query: '' };

  const SILHOUETTE_HINTS = {
    cv: '識別点: 右舷小型艦橋・甲板上に煙突なし（右舷下方湾曲煙突）・前部白線標識',
    cv_us: '識別点: 右舷アイランドと一体化した大型直立煙突・頂部にCXAM対空レーダー',
    cvl: '識別点: 飛行甲板上に島型艦橋なし（平甲板型）・甲板前端下の艦橋と右舷2本湾曲煙突',
    cs: '識別点: 艦首側に12.7cm連装高角砲2基・中央に集合煙突・後部に大型水上機作業甲板',
    bb: '識別点: 高いパゴダ型艦橋・直立2本煙突・連装主砲塔（前2・後2）と光学測距儀',
    bb_us: '識別点: 塔型艦橋（タワーマスト）頂部に大型レーダー・三連装主砲塔（前2・後1）',
    bb_uk: '識別点: 箱型の重厚なクイーン・アンズ・マンション型艦橋・直立2本煙突・前2後1主砲',
    bb_de: '識別点: 凌波性の高いクリッパー艦首・大型塔型前檣・太い集合1本煙突・前2後2連装主砲',
    ca: '識別点: 前部3基・後部2基の計5砲塔・大型塔型艦橋・誘導煙突（湾曲第1煙突）',
    ca_mogami: '識別点: 前部3基・後部2基の計5砲塔・大型の集合1本煙突・塔型艦橋',
    ca_furutaka: '識別点: 前部2基・後部1基の計3砲塔・塔型艦橋・誘導煙突・中央カタパルト',
    ca_us: '識別点: 艦橋直後に立つ三脚前檣・直立2本煙突・中央格納庫・三連装砲（前2・後1）',
    ca_us_4t: '識別点: 前部2基・後部2基の計4砲塔背負い式・艦橋後方の三脚前檣・直立2本煙突',
    ca_tone: '識別点: 全主砲4基を艦首側に集中配置・後部は水上機作業甲板とカタパルト',
    cl: '識別点: 匙型艦首（スプーンバウ）・特徴的な3本煙突・中央水上機滑走台',
    cl_sendai: '識別点: 匙型艦首・5500トン型唯一の特徴的な4本煙突・中央滑走台',
    cl_yubari: '識別点: 3000トン級小型船体・傾斜した大型集合1本煙突・前後背負い式14cm連装砲',
    cl_aa: '識別点: 前後背負い式6基の12.7cm連装両用砲塔・直立2本煙突と対空電探',
    dd: '識別点: 低乾舷船体・湾曲煙突・中央の魚雷発射管と次発装填装置・艦尾爆雷軌条',
    dd_us: '識別点: 平甲板/船首楼船体・直立2本煙突・前檣頂部の対空電探・単装両用砲塔',
    dd_us_1f: '識別点: 船首楼船体・太い直立1本煙突・前檣頂部の対空電探・中央重雷装発射管',
    pb: '識別点: 旧式駆逐艦改造の2本煙突・艦尾に大発動艇搭載用の傾斜スロープ',
    aux: '識別点: 船首楼・中央機関室・船尾楼の三島型船体と前後の荷役デリックポスト',
    ss: '識別点: 細長い葉巻型耐圧船体・中央司令塔と潜望鏡・前後潜舵・甲板砲',
    ss_midget: '識別点: 極小の紡錘形耐圧殻・小型司令塔・艦首魚雷発射管/吸着爆雷'
  };

  function buildSideSilhouetteOnly(layout, classKey = '') {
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
    const radar = (x, y, w = 6, h = 4) => r(x - w * 0.5, y - h, w, h, 'rgba(56,189,248,0.22)', '#7dd3fc', 0.2) + l(x - w * 0.5, y - h * 0.5, x + w * 0.5, y - h * 0.5, '#7dd3fc', 0.5) + l(x, y - h, x, y + 1, '#e2e8f0', 0.8);
    const pagoda = (x, topY, baseY, w) => p(`${x},${baseY} ${x + 4},${topY + 6} ${x + w - 3},${topY + 6} ${x + w},${baseY}`, '#475569', '#cbd5e1', 1.0) + r(x + 3, topY + 3, w - 6, 4, '#64748b', '#e2e8f0', 0.5) + r(x + 6, topY, w - 12, 3, '#94a3b8', '#f8fafc', 0.5) + l(x + w * 0.5 - 4.5, topY - 1.5, x + w * 0.5 + 4.5, topY - 1.5, '#f8fafc', 1.2) + l(x + 2, topY + 8, x + w - 1, topY + 8, '#94a3b8', 0.7) + l(x + 1, topY + 12, x + w, topY + 12, '#94a3b8', 0.7);
    const towerBridge = (x, topY, baseY, w) => path(`M${x},${baseY} L${x + 3},${topY + 5} L${x + w - 3},${topY + 5} L${x + w},${baseY} Z`, '#475569', '#cbd5e1', 1.0) + r(x + 2, topY + 2, w - 4, 3.5, '#64748b', '#e2e8f0', 0.4) + r(x + 5, topY - 1, w - 10, 3, '#94a3b8', '#f8fafc', 0.4) + l(x + w * 0.5, topY - 6, x + w * 0.5, topY - 1, '#e2e8f0', 1.0) + radar(x + w * 0.5, topY - 6, 7, 4);
    const parkedPlane = (x, y) => path(`M${x},${y} L${x + 8},${y} L${x + 10},${y - 2} L${x + 11},${y} L${x + 13},${y} L${x + 13},${y - 2.5} L${x + 12},${y} L${x + 3},${y} L${x + 1},${y - 3} Z`, '#cbd5e1', '#f8fafc', 0.6);
    const catapultPlane = (x, y) => l(x - 6, y, x + 8, y, '#94a3b8', 1.1) + l(x, y, x, y + 3, '#64748b', 1.0) + parkedPlane(x - 4, y - 0.6);
    const torpTube = (x, y, w = 13) => r(x, y - 3.5, w, 3.5, '#334155', '#94a3b8', 0.5) + l(x - 3, y - 2.2, x + w + 2, y - 2.2, '#e2e8f0', 1.1);
    const hull = (sx, dy, stX, stY, bdx, btx, spoonBow = false) => {
      const bowCurve = spoonBow ? `Q${bdx + 3},${stY + 4.5} ${btx},37` : `Q${bdx + 7},${stY + 3} ${btx},37`;
      return path(stX ? `M${sx},37 L${sx + 4},${dy} L${stX},${dy} L${stX + 4},${stY} L${bdx},${stY} ${bowCurve} Z` : `M${sx},37 L${sx + 5},${dy} L${bdx},${dy} Q${bdx + 7},${dy + 3} ${btx},37 Z`, '#475569', '#94a3b8', 1.1);
    };

    const isSub = layout === 'ss' || layout === 'ss_midget';
    const base = isSub
      ? `<line x1="4" y1="34" x2="356" y2="34" stroke="#38bdf8" stroke-width="1.1" stroke-dasharray="4 2" opacity="0.75"/><rect x="4" y="34" width="352" height="14" fill="rgba(14,116,144,0.16)"/><text x="6" y="10" font-size="7.5" fill="#94a3b8">◀ 艦尾</text><text x="326" y="10" font-size="7.5" fill="#94a3b8">艦首 ▶</text>`
      : `<line x1="4" y1="37" x2="356" y2="37" stroke="#38bdf8" stroke-width="1.1" stroke-dasharray="4 2" opacity="0.75"/>` + path('M22,37 L27,46 L333,46 Q340,42 345,37 Z', '#451a22', '#883947', 1) + r(17, 39, 5, 6, '#64748b', '#94a3b8', 0.5) + `<circle cx="25" cy="42" r="2.2" fill="#cbd5e1"/><text x="6" y="10" font-size="7.5" fill="#94a3b8">◀ 艦尾</text><text x="326" y="10" font-size="7.5" fill="#94a3b8">艦首 ▶</text>`;

    const shapes = {
      cv: () => path('M26,37 L34,24 L328,24 Q337,30 346,37 Z', '#334155', '#94a3b8', 1.1) + r(20, 20, 322, 3.8, '#64748b', '#e2e8f0', 0.5) + l(302, 20.6, 336, 20.6, '#f8fafc', 1.1) + path('M224,20 L227,11 L245,11 L248,20 Z', '#475569', '#cbd5e1', 1) + mast(236, 2, 11, 3.5) + parkedPlane(46, 19.6) + parkedPlane(66, 19.6),
      cv_us: () => path('M24,37 L32,24 L330,24 Q339,30 347,37 Z', '#334155', '#94a3b8', 1.1) + r(18, 20, 326, 3.8, '#64748b', '#e2e8f0', 0.5) + path('M178,20 L182,7 L204,7 L207,20 Z', '#475569', '#94a3b8', 1) + path('M207,20 L210,10 L234,10 L238,20 Z', '#475569', '#cbd5e1', 1) + mast(222, 2, 10, 3.5) + radar(222, 2, 7, 4) + parkedPlane(44, 19.6) + parkedPlane(64, 19.6),
      cvl: () => path('M30,37 L38,24 L322,24 Q332,30 344,37 Z', '#334155', '#94a3b8', 1.1) + r(32, 20, 296, 3.8, '#64748b', '#e2e8f0', 0.5) + r(304, 23.8, 16, 4.8, '#475569', '#cbd5e1', 0.5) + parkedPlane(56, 19.6) + parkedPlane(78, 19.6),
      cs: () => hull(24, 28, 224, 25, 334, 348) + r(36, 23.5, 114, 4.5, '#1e3a5f', '#38bdf8', 0.5) + parkedPlane(44, 23) + catapultPlane(104, 22.2) + funnel(166, 13, 28, 22) + towerBridge(202, 12, 28, 28) + turret(254, 18.5, 16, 4.5, 1, 12, 1.1, 2) + turret(282, 20.5, 16, 4.5, 1, 12, 1.1),
      bb: () => hull(21, 28, 225, 25, 334, 349) + mast(106, 6, 28, 6) + catapultPlane(108, 21.5) + turret(46, 22, 23, 5.5, -1, 18, 1.5) + turret(76, 19, 22, 6, -1, 18, 1.5, 3) + funnel(122, 14, 28, 22) + funnel(154, 12, 28, 24) + pagoda(188, 6, 28, 32) + turret(238, 17, 22, 6, 1, 18, 1.5, 3) + turret(270, 20, 23, 5.5, 1, 18, 1.5),
      bb_us: () => hull(21, 28, 226, 25, 336, 349) + mast(112, 7, 28, 5) + radar(112, 7, 6, 3.5) + turret(52, 21.5, 25, 6, -1, 20, 1.6) + funnel(128, 13, 28, 20) + funnel(160, 12, 28, 20) + towerBridge(192, 5, 28, 28) + turret(242, 17, 24, 6, 1, 20, 1.6, 3) + turret(276, 20, 25, 6, 1, 20, 1.6),
      bb_uk: () => hull(22, 28, 222, 26, 336, 349) + mast(106, 7, 28, 5) + turret(52, 22, 24, 5.8, -1, 19, 1.5) + straightFunnel(128, 13, 28, 16) + straightFunnel(158, 13, 28, 16) + r(184, 9, 34, 19, '#475569', '#cbd5e1', 0.6) + radar(218, 3, 7, 4) + turret(240, 18, 24, 5.8, 1, 19, 1.5, 3) + turret(274, 20.5, 25, 5.8, 1, 19, 1.5),
      bb_de: () => hull(22, 28, 226, 25, 338, 352) + mast(110, 7, 28, 5) + turret(46, 22, 22, 5.5, -1, 18, 1.5) + turret(76, 19.5, 22, 5.5, -1, 18, 1.5, 2.5) + funnel(142, 11, 28, 28) + towerBridge(186, 6, 28, 32) + turret(238, 17.5, 22, 5.5, 1, 18, 1.5, 2.5) + turret(270, 20, 22, 5.5, 1, 18, 1.5),
      ca: () => hull(23, 29, 214, 26, 336, 349) + mast(102, 8, 29, 5) + catapultPlane(100, 22.5) + turret(44, 23, 18, 4.8, -1, 15, 1.3) + turret(70, 20.5, 18, 4.8, -1, 15, 1.3, 2.5) + torpTube(118, 29, 13) + curvedFunnel(128, 15, 29, 21) + funnel(158, 15, 29, 17) + pagoda(184, 9, 29, 28) + turret(226, 21.2, 18, 4.8, -1, 12, 1.2) + turret(254, 18.5, 18, 4.8, 1, 15, 1.3, 2.5) + turret(284, 21.2, 18, 4.8, 1, 15, 1.3),
      ca_mogami: () => hull(23, 29, 214, 26, 336, 349) + mast(102, 8, 29, 5) + turret(44, 23, 18, 4.8, -1, 15, 1.3) + turret(70, 20.5, 18, 4.8, -1, 15, 1.3, 2.5) + curvedFunnel(136, 14, 29, 32) + pagoda(184, 9, 29, 28) + turret(254, 18.5, 18, 4.8, 1, 15, 1.3, 2.5) + turret(284, 21.2, 18, 4.8, 1, 15, 1.3),
      ca_furutaka: () => hull(23, 29, 228, 26, 335, 349) + turret(54, 23, 20, 5, -1, 16, 1.3) + curvedFunnel(130, 15, 29, 22) + funnel(160, 15, 29, 18) + pagoda(188, 9, 29, 28) + turret(242, 19, 20, 5, 1, 16, 1.3, 2.5) + turret(272, 21, 20, 5, 1, 16, 1.3),
      ca_us: () => hull(23, 29, 232, 26, 336, 349) + mast(106, 8, 29, 5) + turret(56, 23, 22, 5.2, -1, 17, 1.4) + funnel(126, 14, 29, 17) + funnel(156, 14, 29, 17) + towerBridge(200, 8, 29, 26) + turret(246, 19, 21, 5.2, 1, 17, 1.4, 2.5) + turret(278, 21, 22, 5.2, 1, 17, 1.4),
      ca_us_4t: () => hull(23, 29, 232, 26, 336, 349) + turret(46, 23, 20, 5, -1, 16, 1.3) + turret(74, 20, 20, 5, -1, 16, 1.3, 3) + funnel(128, 14, 29, 17) + funnel(156, 14, 29, 17) + towerBridge(200, 8, 29, 26) + turret(246, 19, 21, 5.2, 1, 17, 1.4, 2.5) + turret(278, 21, 22, 5.2, 1, 17, 1.4),
      ca_tone: () => hull(23, 29, 210, 26, 335, 349) + catapultPlane(52, 24.2) + catapultPlane(86, 24.2) + curvedFunnel(134, 15, 29, 22) + funnel(164, 15, 29, 18) + pagoda(190, 9, 29, 28) + turret(250, 21, 17, 4.5, 1, 14, 1.2) + turret(272, 18.5, 17, 5, 1, 15, 1.2, 2.5) + turret(294, 21, 17, 4.5, 1, 15, 1.2),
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
      ss_midget: () => path('M72,34 Q92,26 180,26 Q268,26 292,34 Q268,42 180,42 Q92,42 72,34 Z', '#334155', '#94a3b8', 1.15) + path('M166,26 L170,18 L194,18 L198,26 Z', '#475569', '#cbd5e1', 1.0) + l(182, 12, 182, 18, '#e2e8f0', 1.0)
    };
    // 細部: 舷窓・甲板線・艤装・波
    const portholes = isSub ? '' : Array.from({ length: 26 }, (_, i) => `<circle cx="${44 + i * 11}" cy="33.5" r="0.85" fill="rgba(226,232,240,0.55)"/>`).join('');
    const deckLine = isSub ? '' : `<line x1="30" y1="30.5" x2="336" y2="30.5" stroke="rgba(148,163,184,0.35)" stroke-width="0.7"/>`;
    const wake = isSub ? '' : `<path d="M348,38 Q356,40 358,44 M20,38 Q10,40 4,44" fill="none" stroke="rgba(125,211,252,0.5)" stroke-width="1.1"/>`;
    const rigging = isSub ? '' : `<line x1="106" y1="8" x2="210" y2="12" stroke="rgba(203,213,225,0.28)" stroke-width="0.6"/><line x1="210" y1="12" x2="322" y2="26" stroke="rgba(203,213,225,0.22)" stroke-width="0.6"/>`;
    const boats = isSub ? '' : `<path d="M138,26.5 q7,-2.4 14,0 q-2,2.6 -7,2.6 q-5,0 -7,-2.6 Z" fill="#64748b" stroke="#cbd5e1" stroke-width="0.6"/>`;
    const flag = '';
    const ARMOR_PROFILES = {
      yamato_bb: '舷側410mm・甲板200mm・砲塔前盾650mm・バーベット560mm・司令塔500mm',
      super_yamato_bb: '舷側460mm（想定）・甲板230mm・砲塔前盾700mm',
      nagato_bb: '舷側305mm・甲板127mm・砲塔前盾356mm・バーベット305mm',
      fuso_bb: '舷側305mm・甲板51〜114mm・砲塔前盾280mm',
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
      midway_cv: '舷側193mm・飛行甲板87mm（装甲甲板）'
    };
    const CLASS_FEATURES = {
      yamato_bb: '<rect x="196" y="4" width="26" height="7" fill="#64748b" stroke="#f8fafc"/><text x="196" y="3" font-size="6.5" fill="#fde68a">塔型艦橋・46cm三連装</text>',
      super_yamato_bb: '<rect x="196" y="4" width="26" height="7" fill="#64748b" stroke="#f8fafc"/><text x="188" y="3" font-size="6.5" fill="#fde68a">51cm連装・長10cm高角砲群</text>',
      fuso_bb: '<text x="120" y="6" font-size="6.5" fill="#fde68a">主砲塔6基・複雑なパゴダ</text>',
      ise_bb: '<text x="120" y="6" font-size="6.5" fill="#fde68a">主砲塔6基（中央2基は煙突前後）</text>',
      nagato_bb: '<text x="120" y="6" font-size="6.5" fill="#fde68a">41cm連装4基・一本煙突</text>',
      kongo_bb: '<text x="120" y="6" font-size="6.5" fill="#fde68a">高速戦艦・パゴダ型艦橋</text>',
      kongo_1935_bb: '<text x="112" y="6" font-size="6.5" fill="#fde68a">第一次改装後・二本煙突</text>',
      shokaku_cv: '<text x="206" y="6" font-size="6.5" fill="#fde68a">右舷小型艦橋（前寄り）</text>',
      akagi_cv: '<text x="196" y="6" font-size="6.5" fill="#fde68a">左舷艦橋・湾曲煙突</text>',
      akagi_3deck_cv: '<rect x="70" y="14" width="190" height="2.6" fill="#94a3b8"/><rect x="120" y="19" width="150" height="2.6" fill="#94a3b8"/><text x="188" y="6" font-size="6.5" fill="#fde68a">三段甲板・中段20cm砲</text>',
      kaga_cv: '<text x="196" y="6" font-size="6.5" fill="#fde68a">右舷艦橋・大搭載機数</text>',
      kaga_3deck_cv: '<rect x="70" y="14" width="190" height="2.6" fill="#94a3b8"/><rect x="120" y="19" width="150" height="2.6" fill="#94a3b8"/><text x="188" y="6" font-size="6.5" fill="#fde68a">三段甲板時代</text>',
      taiho_cv: '<text x="196" y="6" font-size="6.5" fill="#fde68a">装甲飛行甲板・密閉格納庫</text>',
      shinano_cv: '<text x="188" y="6" font-size="6.5" fill="#fde68a">大和型船体・超大型</text>',
      hosho_cv: '<text x="196" y="6" font-size="6.5" fill="#fde68a">平甲板・小型</text>',
      ryujo_cv: '<text x="188" y="6" font-size="6.5" fill="#fde68a">二段格納庫・平甲板</text>',
      tone_ca: '<text x="120" y="6" font-size="6.5" fill="#fde68a">全主砲前部集中・後部水上機甲板</text>',
      mogami_ca: '<text x="128" y="6" font-size="6.5" fill="#fde68a">集合一本煙突</text>',
      mogami_cl: '<text x="120" y="6" font-size="6.5" fill="#fde68a">15.5cm三連装5基・集合煙突</text>',
      takao_ca: '<text x="128" y="6" font-size="6.5" fill="#fde68a">大型城郭型艦橋</text>',
      sendai_cl: '<text x="140" y="8" font-size="6.5" fill="#fde68a">4本煙突</text>',
      yubari_cl: '<text x="128" y="6" font-size="6.5" fill="#fde68a">大型集合煙突・小型船体</text>',
      akizuki_dd: '<text x="140" y="8" font-size="6.5" fill="#fde68a">長10cm連装4基・防空駆逐艦</text>',
      i400_ss: '<text x="140" y="8" font-size="6.5" fill="#fde68a">大型格納筒・晴嵐搭載</text>',
      kohyoteki_ss: '<text x="150" y="12" font-size="6.5" fill="#fde68a">甲標的・極小</text>',
      lexington_cv: '<text x="180" y="6" font-size="6.5" fill="#fde68a">大型アイランド・8インチ砲</text>',
      essex_cv: '<text x="188" y="6" font-size="6.5" fill="#fde68a">大型直立煙突・CXAM</text>',
      iowa_bb: '<text x="128" y="6" font-size="6.5" fill="#fde68a">高速戦艦・16インチ三連装</text>',
      atlanta_cl: '<text x="120" y="6" font-size="6.5" fill="#fde68a">5インチ連装6基・防空巡</text>'
    };
    const details = portholes + deckLine + wake + rigging + boats + flag + (CLASS_FEATURES[classKey] || '');
    return `<svg class="side-svg" viewBox="0 0 360 50" preserveAspectRatio="none"><defs><linearGradient id="hullGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5b7186"/><stop offset="0.55" stop-color="#475569"/><stop offset="1" stop-color="#2e3d4e"/></linearGradient></defs>${base}${(shapes[layout] || shapes.aux)().replaceAll("fill=\"#475569\"", 'fill="url(#hullGrad)"')}${details}</svg>`;
  }

  function buildAircraftSilhouetteSvg(sp) {
    const cat = sp.category || 'fighter';
    const twin = ['levelBomber', 'recon'].includes(cat) || sp.isLarge;
    const wingSpan = twin ? 150 : cat === 'fighter' ? 104 : 122;
    const bodyLen = twin ? 118 : 92;
    const cx = 180, noseY = 14, tailY = noseY + bodyLen;
    const wingY = noseY + bodyLen * 0.42;
    const engines = twin
      ? `<ellipse cx="${cx - wingSpan * 0.26}" cy="${wingY + 4}" rx="7" ry="16" fill="#475569" stroke="#cbd5e1"/><ellipse cx="${cx + wingSpan * 0.26}" cy="${wingY + 4}" rx="7" ry="16" fill="#475569" stroke="#cbd5e1"/>`
      : `<circle cx="${cx}" cy="${noseY + 4}" r="6" fill="#334155" stroke="#e2e8f0"/>`;
    const float = sp.isSeaplane ? `<ellipse cx="${cx - 16}" cy="${wingY + 22}" rx="4" ry="20" fill="#334155" stroke="#7dd3fc"/><ellipse cx="${cx + 16}" cy="${wingY + 22}" rx="4" ry="20" fill="#334155" stroke="#7dd3fc"/>` : '';
    const torp = sp.canTorpedo ? `<rect x="${cx - 3}" y="${wingY + 8}" width="6" height="34" rx="3" fill="#7c2d12" stroke="#fdba74"/>` : '';
    return `<svg class="side-svg" viewBox="0 0 360 150" preserveAspectRatio="xMidYMid meet">` +
      `<polygon points="${cx - wingSpan / 2},${wingY + 16} ${cx - 8},${wingY - 6} ${cx + 8},${wingY - 6} ${cx + wingSpan / 2},${wingY + 16} ${cx + wingSpan / 2 - 10},${wingY + 22} ${cx},${wingY + 12} ${cx - wingSpan / 2 + 10},${wingY + 22}" fill="#475569" stroke="#cbd5e1"/>` +
      `<polygon points="${cx - 34},${tailY - 4} ${cx},${tailY - 16} ${cx + 34},${tailY - 4} ${cx + 30},${tailY + 2} ${cx - 30},${tailY + 2}" fill="#475569" stroke="#cbd5e1"/>` +
      `<path d="M${cx},${noseY} Q${cx + 9},${noseY + 22} ${cx + 7},${tailY - 18} L${cx + 3},${tailY} L${cx - 3},${tailY} L${cx - 7},${tailY - 18} Q${cx - 9},${noseY + 22} ${cx},${noseY} Z" fill="#52657a" stroke="#e2e8f0"/>` +
      engines + float + torp +
      `<ellipse cx="${cx}" cy="${noseY + bodyLen * 0.34}" rx="5" ry="11" fill="rgba(56,189,248,0.35)" stroke="#7dd3fc"/>` +
      `<text x="8" y="14" font-size="8" fill="#94a3b8">上面図</text></svg>`;
  }

  function buildShipSilhouetteSvg(layout, st = {}) {
    const listDeg = Number(st.listDeg) || 0, absList = Math.abs(listDeg);
    const sinkY = (st.maxBuoyancy > 0 ? Math.max(0, Math.min(1, 1 - (st.remainingBuoyancy / st.maxBuoyancy))) : 0) * 9;
    const isCv = ['cv', 'cv_us', 'cvl'].includes(layout);
    const isHeavy = ['bb', 'bb_us', 'bb_uk', 'bb_de', 'ca', 'ca_mogami', 'ca_furutaka', 'ca_us', 'ca_us_4t', 'ca_tone', 'cs'].includes(layout);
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
    return `${buildSideSilhouetteOnly(layout)}${listSvg}`;
  }

  function openShipDetailModal(fleet, ship, battleState) {
    const api = global.SolomonLogistics, shipApi = global.SolomonShips, airApi = global.SolomonAircraft;
    if (!shipApi || !ship || fleet.owner !== (battleState.playerSide || 'JP')) return;
    const st = shipApi.getShipEffectiveStats(ship, battleState.factions?.[fleet.owner] || null);
    $('modal-ship-title').textContent = `${st.name}（${st.className} / ${api.ownerLabel(fleet.owner)}）`;
    const renderPart = (p) => {
      const [cls, tag] = p.hp <= 0 ? [' dead', '破壊'] : p.fire > 0 ? [' fire', `火災Lv${p.fire}`] : p.submerged ? [' flood', '水没'] : p.flood > 0 ? [' flood', `浸水Lv${p.flood}`] : p.hp < 100 ? [' warn', `${p.hp}%`] : ['', `${p.hp}%`];
      const sb = p.side === 'port' ? '<span class="side-tag port">左</span>' : p.side === 'starboard' ? '<span class="side-tag starboard">右</span>' : '';
      return `<div class="part-badge${cls}" title="装甲:${p.armor}">${sb}${p.label} [${tag}]</div>`;
    };
    const byZP = (z, pos) => (ship.parts || []).filter((p) => (shipApi.PART_TYPES[p.type]?.zone || 'upper') === z && p.pos === pos).map(renderPart).join('') || '<div style="font-size:9px;color:#4e6d8c;text-align:center;">—</div>';
    const arm = st.armament, fmtGun = (tot, act, lbl, msg = '大傾斜射撃不能') => tot > 0 ? (st.gunBlockedByList ? `<span class="warn-text">${msg}</span>` : `${lbl}（${act}/${tot}群稼働）`) : lbl;
    const airBd = airApi?.getAirStatusBreakdown ? airApi.getAirStatusBreakdown('ship', ship, fleet) : { cap: 0, loadedTotal: 0, readyTotal: 0 };

    $('modal-ship-body').innerHTML =
      `<div class="hull-diagram"><div class="diagram-axis"><span>◀ 艦尾（後部）</span><span>上部構造・兵装</span><span>艦首（前部） ▶</span></div><div class="zone-grid"><div class="zone-col"><div class="zone-col-label">後部</div>${byZP('upper', 'aft')}</div><div class="zone-col"><div class="zone-col-label">中部</div>${byZP('upper', 'mid')}</div><div class="zone-col"><div class="zone-col-label">前部</div>${byZP('upper', 'fore')}</div></div>` +
      `<div class="ship-silhouette-wrap">${buildShipSilhouetteSvg(st.role === 'CS' ? 'cs' : st.layout, st)}</div><div class="hull-caption">予備浮力: <b>${st.remainingBuoyancy}/${st.maxBuoyancy}</b></div>` +
      `<div class="zone-grid"><div class="zone-col">${byZP('lower', 'aft')}</div><div class="zone-col">${byZP('lower', 'mid')}</div><div class="zone-col">${byZP('lower', 'fore')}</div></div></div>` +
      `<div class="spec-grid"><div><b>状態:</b> <span class="${st.severity >= 2 ? 'warn-text' : 'ok-text'}">${st.condition}</span></div><div><b>速力:</b> ${st.isSub ? `水上${st.maxKt}kt / 潜航${st.subCruiseKt}kt` : `${st.maxKt}kt`}</div>` +
      `<div><b>船体傾斜:</b> ${st.listDeg === 0 ? '0°' : `${st.listDeg > 0 ? '右' : '左'}${st.absList}°`}</div><div><b>電力/電池:</b> ${Math.round(st.powerRatio * 100)}%</div>` +
      `<div class="spec-full"><b>主砲:</b> ${fmtGun(st.totalMainGuns, st.activeMainGuns, arm.main)}</div><div class="spec-full"><b>高角砲・副砲:</b> ${fmtGun(st.totalSecGuns, st.activeSecGuns, arm.aaGun)}</div>` +
      `<div class="spec-full"><b>魚雷:</b> ${st.isSub ? `${arm.torp}（残${ship.torpCount ?? 0}本）` : fmtGun(st.totalTorps, st.activeTorps, arm.torp, '発射不能')}</div>` +
      `<div><b>対空:</b> ${st.aa} / <b>対潜:</b> ${st.asw} / <b>輸送:</b> ${st.cargo}</div><div class="spec-full"><b>搭載機:</b> ${airBd.cap > 0 ? `稼働 ${airBd.readyTotal}/${airBd.loadedTotal}機（定数${airBd.cap}）` : 'なし'}</div></div>` +
      `<div style="margin-top:6px;"><b>ダメコン優先度:</b> ${[['balance', 'バランス'], ['fire', '消火優先'], ['flood', '止水優先'], ['repair', '応急修理優先']].map(([k, label]) => `<button class="dc-btn" data-dc="${k}" style="margin:2px;padding:4px 8px;border-radius:6px;border:1px solid #38bdf8;background:${(ship.dcPriority || 'balance') === k ? '#0369a1' : 'transparent'};color:#e0f2fe;cursor:pointer;">${label}</button>`).join('')}<div style="font-size:10px;color:#8fb7d9;">優先した作業は速くなり、他は遅くなります。応急修理は損傷区画を毎ターン回復します。</div></div>`;
    document.querySelectorAll('.dc-btn').forEach((btn) => btn.addEventListener('click', () => { ship.dcPriority = btn.dataset.dc; openShipDetailModal(fleet, ship, battleState); }));
    $('ship-modal').classList.add('open');
  }

  const CATALOG_SUBTABS = {
    ships: [['all', 'すべて'], ['CV', '空母'], ['BB', '戦艦'], ['CA', '重巡'], ['CL', '軽巡'], ['DD', '駆逐'], ['SS', '潜水艦'], ['AUX', '水母・補助']],
    aircraft: [['all', 'すべて'], ['fighter', '戦闘機'], ['diveBomber', '艦爆'], ['torpedoBomber', '艦攻'], ['levelBomber', '陸攻・重爆'], ['recon', '偵察・飛行艇']],
    weapons: [['all', 'すべて'], ['armor', '戦車'], ['artillery', '野戦砲'], ['coastalArtillery', '沿岸砲'], ['antiAir', '高射砲'], ['infantryWeapon', '歩兵火器'], ['landingCraft', '舟艇・重機']]
  };

  // 開発済み・初期配備済み兵器のみ識別図譜に表示（未開発兵器は除外）
  function isDevelopedForCatalog(catKind, key, spec, ownerSide, gameState) {
    const eraYear = gameState?.eraYear || 1942;
    const fState = gameState?.factions?.[ownerSide] || null;
    const treeApi = global.SolomonTechTree;
    const build = spec?.build;

    if (build) {
      if ((build.minYear || 1935) > eraYear) return false;
      if (build.reqTech && fState && Array.isArray(fState.unlockedTechs) && !fState.unlockedTechs.includes(build.reqTech)) {
        return false;
      }
    }

    if (treeApi) {
      if (catKind === 'ships') {
        if (treeApi.isHullUnlocked && !treeApi.isHullUnlocked(fState, ownerSide, key, eraYear)) return false;
        if (treeApi.isUnitUnlocked && !treeApi.isUnitUnlocked(fState, ownerSide, key, eraYear)) return false;
      } else if (catKind === 'aircraft') {
        if (treeApi.isAircraftUnlocked && !treeApi.isAircraftUnlocked(fState, ownerSide, key, eraYear)) return false;
      }
    }
    return true;
  }

  function renderCatalogModal(gameState) {
    const api = global.SolomonLogistics, shipApi = global.SolomonShips, airApi = global.SolomonAircraft;
    const groundTypes = global.SolomonGround?.GROUND_WEAPON_TYPES || api.GROUND_WEAPON_TYPES || {};
    const body = $('catalog-body'); if (!body || !shipApi || !airApi) return;
    const ps = gameState?.playerSide || 'JP';
    const allied = api.getAlliedOwners ? api.getAlliedOwners(ps) : [], enemy = api.getEnemyOwners ? api.getEnemyOwners(ps) : [];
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
      // 敵軍兵器は識別済み（lv >= 1）のもののみ表示し、未知の敵兵器は非表示
      return (cat[catKind]?.[key]?.lv || 0) >= 1;
    };

    const lvBadge = (lv) => isOwn
      ? `<span class="intel-pill lv3">自軍公式諸元</span>`
      : isAlly
        ? `<span class="intel-pill lv3" style="border-color:#4ade80;color:#bbf7d0;">同盟軍公式諸元</span>`
        : `<span class="intel-pill ${lv >= 2 ? `lv${lv}` : ''}">${['', 'Lv1 視認確認', 'Lv2 交戦・精密識別', 'Lv3 戦訓解明'][lv] || 'Lv1 視認確認'}</span>`;

    const subTabs = CATALOG_SUBTABS[catalogState.category] || [];
    if (!subTabs.some(([k]) => k === catalogState.subFilter)) catalogState.subFilter = 'all';
    const subFilterHtml = `<div class="cat-subtabs">${subTabs.map(([rk, rl]) => `<button type="button" class="cat-subtab ${catalogState.subFilter === rk ? 'active' : ''}" data-cat-sub="${rk}">${rl}</button>`).join('')}</div>`;
    const sf = catalogState.subFilter;

    let listHtml = '';
    if (catalogState.category === 'ships') {
      listHtml = Object.keys(shipApi.SHIP_CLASSES || {}).filter((ck) => {
        const sc = shipApi.SHIP_CLASSES[ck];
        return canShowEntry('ships', ck, sc) && (sf === 'all' || (roleDefs[sc?.role]?.catalogGroup || 'AUX') === sf);
      }).map((ck) => {
        const sc = shipApi.SHIP_CLASSES[ck], lay = sc.role === 'CS' ? 'cs' : (sc.layout || 'dd'), lv = isFr ? 3 : (cat.ships?.[ck]?.lv || 1), arm = sc.armament || {};
        return `<div class="cat-entry"><div class="cat-entry-head"><b>${sc.name} (${roleDefs[sc.role]?.name || sc.role})</b>${lvBadge(lv)}</div><div class="cat-sil-box">${buildSideSilhouetteOnly(lay, ck)}${SILHOUETTE_HINTS[lay] ? `<div class="cat-sil-hint">${SILHOUETTE_HINTS[lay]}</div>` : ''}</div><div class="spec-grid"><div><b>速力:</b> 経済${sc.ecoKt}/巡航${sc.cruiseKt}/最大${sc.maxKt}kt</div><div><b>搭載機:</b> ${sc.airCap}機</div>${lv >= 2 ? `<div><b>対空:</b> ${sc.aa} / <b>対潜:</b> ${sc.asw}</div><div><b>輸送:</b> ${sc.cargo} / <b>水雷防御:</b> Lv${sc.torpedoDefense}</div>${ARMOR_PROFILES[ck] ? `<div class="spec-full"><b>装甲:</b> ${ARMOR_PROFILES[ck]}</div>` : ''}<div class="spec-full"><b>主砲:</b> ${arm.main || 'なし'}</div><div class="spec-full"><b>高角砲・副砲:</b> ${arm.aaGun || 'なし'} / <b>機銃:</b> ${arm.mg || 'なし'}</div><div class="spec-full"><b>魚雷:</b> ${arm.torp || 'なし'} / <b>爆雷:</b> ${arm.depthCharge || 'なし'}</div>` : ''}${lv >= 3 && sc.note ? `<div class="spec-full" style="color:#a5c4e0;">${sc.note}</div>` : ''}</div>${lv >= 2 ? (() => { const parts = shipApi.createShipParts ? shipApi.createShipParts(ck) : []; const byZP = (z, pos) => parts.filter((p) => (shipApi.PART_TYPES[p.type]?.zone || 'upper') === z && p.pos === pos).map((p) => `<div class="part-badge" title="装甲:${p.armor}">${p.side === 'port' ? '<span class="side-tag port">左</span>' : p.side === 'starboard' ? '<span class="side-tag starboard">右</span>' : ''}${p.label} <span style="color:#8fb7d9;">装甲約${p.armor * 14}mm</span></div>`).join('') || '<div style="font-size:9px;color:#4e6d8c;text-align:center;">—</div>'; return `<div class="hull-diagram" style="margin-top:4px;"><div class="diagram-axis"><span>◀ 艦尾（後部）</span><span>上部構造・兵装</span><span>艦首（前部） ▶</span></div><div class="zone-grid"><div class="zone-col"><div class="zone-col-label">後部</div>${byZP('upper', 'aft')}</div><div class="zone-col"><div class="zone-col-label">中部</div>${byZP('upper', 'mid')}</div><div class="zone-col"><div class="zone-col-label">前部</div>${byZP('upper', 'fore')}</div></div><div class="zone-grid"><div class="zone-col">${byZP('lower', 'aft')}</div><div class="zone-col">${byZP('lower', 'mid')}</div><div class="zone-col">${byZP('lower', 'fore')}</div></div></div>`; })() : ''}</div>`;
      }).join('');
    } else if (catalogState.category === 'aircraft') {
      listHtml = Object.entries(airApi.AIRCRAFT_TYPES || {}).filter(([ak, sp]) => canShowEntry('aircraft', ak, sp) && (sf === 'all' || sp.category === sf)).map(([ak, sp]) => {
        const lv = isFr ? 3 : (cat.aircraft?.[ak]?.lv || 1);
        return `<div class="cat-entry"><div class="cat-entry-head"><b>${sp.name}</b>${lvBadge(lv)}</div><div class="cat-sil-hint">${sp.traitLabel || ''}</div><div class="spec-grid"><div><b>速度:</b> ${sp.speedKt}kt</div><div><b>航続:</b> ${sp.rangeNm}nm（半径${Math.round(sp.rangeNm / 2)}nm）</div>${lv >= 2 ? `<div><b>空戦:</b> ${sp.airCombat} / <b>防御:</b> ${sp.defense}</div><div><b>攻撃:</b> ${sp.bombPower} / <b>貫通:</b> ${sp.penetration}</div><div><b>索敵:</b> ${sp.reconPower}（幅${sp.reconWidthNm}nm）</div><div><b>対艦命中:</b> ${Math.round((sp.antiShipHit || 0) * 100)}%</div>` : ''}</div></div>`;
      }).join('');
    } else {
      listHtml = Object.entries(groundTypes).filter(([wk, sp]) => canShowEntry('weapons', wk, sp) && (sf === 'all' || (sf === 'landingCraft' ? ['landingCraft', 'heavyMachinery'].includes(sp.category) : sp.category === sf))).map(([wk, sp]) => {
        const lv = isFr ? 3 : (cat.weapons?.[wk]?.lv || 1);
        const specBits = [['火力', sp.firePower], ['貫通', sp.penetration], ['射程', sp.rangeKm ? sp.rangeKm + 'km' : null], ['防御', sp.armor], ['対空', sp.aaPower], ['設営力', sp.buildPower], ['重量', sp.cargoWeight]].filter(([, v]) => v != null).map(([k, v]) => `<div><b>${k}:</b> ${v}</div>`).join('');
        return `<div class="cat-entry"><div class="cat-entry-head"><b>${sp.name}</b>${lvBadge(lv)}</div><div class="spec-grid">${lv >= 2 ? specBits : ''}<div class="spec-full" style="color:#a5c4e0;">${sp.note || ''}</div></div></div>`;
      }).join('');
    }

    const emptyMsg = isFr
      ? '該当カテゴリーの開発済み・配備済み兵器はありません（技術・戦訓ツリーでの開発完了後に掲載されます）。'
      : '該当カテゴリーで識別済みの敵兵器はありません（偵察・交戦での識別後に掲載されます）。';

    const q = (catalogState.query || '').trim();
    if (q) {
      const tmp = document.createElement('div'); tmp.innerHTML = listHtml;
      listHtml = Array.from(tmp.children).filter((el) => el.textContent.includes(q)).map((el) => el.outerHTML).join('');
    }
    body.innerHTML = `<div class="cat-sticky-nav"><div style="padding:4px 2px;"><input id="cat-search" type="search" placeholder="名称で検索（例: 大和、零戦）" value="${q.replace(/"/g, '&quot;')}" style="width:100%;background:#0f263d;border:1px solid #356d9c;color:#e2f2ff;border-radius:4px;padding:6px 8px;font-size:12px;"></div>` + `<div class="cat-tabs"><button type="button" class="cat-tab ${isOwn ? 'active' : ''}" data-cat-side="own">自軍（${api.ownerLabel(ps)}）</button><button type="button" class="cat-tab ally-tab ${isAlly ? 'active' : ''}" data-cat-side="ally">同盟軍</button><button type="button" class="cat-tab enemy-tab ${mode === 'enemy' ? 'active' : ''}" data-cat-side="enemy">敵軍（識別済）</button></div>` +
      `<div class="cat-tabs"><button type="button" class="cat-tab ${catalogState.category === 'ships' ? 'active' : ''}" data-cat-grp="ships">艦艇・潜水艦</button><button type="button" class="cat-tab ${catalogState.category === 'aircraft' ? 'active' : ''}" data-cat-grp="aircraft">航空機</button><button type="button" class="cat-tab ${catalogState.category === 'weapons' ? 'active' : ''}" data-cat-grp="weapons">陸上火砲</button></div>${subFilterHtml}</div>${listHtml || `<div style="padding:14px;text-align:center;color:#8fb7d9;font-size:10.5px;">${emptyMsg}</div>`}`;
    const searchEl = $('cat-search');
    if (searchEl) searchEl.oninput = () => { catalogState.query = searchEl.value; const pos = searchEl.selectionStart; renderCatalogModal(gameState); const el2 = $('cat-search'); if (el2) { el2.focus(); el2.setSelectionRange(pos, pos); } };
    bindAll(body, 'data-cat-side', (v) => { catalogState.sideMode = v; renderCatalogModal(gameState); });
    bindAll(body, 'data-cat-grp', (v) => { catalogState.category = v; catalogState.subFilter = 'all'; renderCatalogModal(gameState); });
    bindAll(body, 'data-cat-sub', (v) => { catalogState.subFilter = v; renderCatalogModal(gameState); });
    $('catalog-modal').classList.add('open');
  }

  function openOutcomeModal(battleState, isFinal, isStrategicCampaignBattle, onReturnStrategic) {
    const api = global.SolomonLogistics;
    if (!$('outcome-modal') || !api.evaluateScenarioOutcome) return;
    const res = api.evaluateScenarioOutcome(battleState), axis = res.stats.AXIS || res.stats.JP, allies = res.stats.ALLIES || res.stats.US;
    const fmt = (arr) => arr.length ? arr.join('・') : 'なし';
    $('outcome-modal-title').textContent = isFinal ? '【作戦終了】戦果・勝敗判定' : `現時点の戦果・損耗状況（T${battleState.currentTurn}/${battleState.maxTurn}）`;
    $('outcome-modal-body').innerHTML =
      `<div class="cat-entry" style="border-color:#ffd166;background:rgba(32,24,6,0.88);text-align:center;"><div style="font-size:10.5px;color:#ffd599;">${isFinal ? '最終総合評価' : '現況評価（72時間経過で最終判定）'}</div><div style="font-size:15px;font-weight:bold;color:#fff3c4;margin:4px 0;">${res.verdict}</div>` +
      `<div style="font-size:10.5px;color:#cbe6ff;">戦果指数: <b class="owner-jp">枢軸陣営 ${res.axisNet}pt</b> ／ <b class="owner-us">連合陣営 ${res.alliesNet}pt</b>${res.hasTheaterBases ? ` ｜ ヘンダーソン支配: <b>${api.ownerLabel(res.hendersonOwner)}</b>` : ' ｜ 外洋遭遇戦'}</div>` +
      `${isStrategicCampaignBattle ? `<div style="margin-top:8px;"><button type="button" class="recon-launch-btn" style="width:100%;padding:8px;font-size:11.5px;background:#8c5308;border-color:#ffd166;" id="btn-outcome-return-strat">戦果を確定して戦略司令部へ帰還する ▶</button></div>` : ''}</div>` +
      [['枢軸陣営（日・伊・独・満・タイ）', 'owner-jp', res.axisNet, axis], ['連合陣営（米・英・蘭・豪・中・中共）', 'owner-us', res.alliesNet, allies]].map(([lbl, cls, net, st]) =>
        `<div class="cat-entry"><div class="cat-entry-head"><b class="${cls}">${lbl} 戦力・損耗内訳</b><span>戦果指数 ${net}pt</span></div><div class="spec-grid"><div><b>撃沈喪失:</b> ${st.sunk.length}隻</div><div><b>大破・航行困難:</b> ${st.heavyDamaged.length}隻</div><div><b>戦域離脱・生還:</b> ${st.withdrawn.length}隻</div><div><b>戦域内稼働:</b> ${st.active.length}隻</div><div class="spec-full"><b>撃沈艦:</b> ${fmt(st.sunk)}</div><div class="spec-full"><b>戦域離脱（生還艦）:</b> ${fmt(st.withdrawn)}</div></div></div>`
      ).join('');
    if ($('btn-outcome-return-strat') && onReturnStrategic) $('btn-outcome-return-strat').onclick = onReturnStrategic;
    $('outcome-modal').classList.add('open');
  }

  function openFleetSplitModal(fleet, battleState, addLog, selectFleet) {
    const shipApi = global.SolomonShips;
    const alive = (fleet?.ships || []).filter((sh) => !sh.sunk);
    if (alive.length < 2 || !shipApi) return;
    const fState = battleState.factions?.[fleet.owner] || null;
    $('split-modal-title').textContent = `${fleet.short} - 艦隊分離（分遣隊編制）`;
    $('split-modal-body').innerHTML = `<div style="margin-bottom:6px;color:#b7d2eb;font-size:10.5px;">分遣隊へ編入する艦艇を選択してください（本隊にも最低1隻残す必要があります）。</div>` +
      alive.map((sh, idx) => { const st = shipApi.getShipEffectiveStats(sh, fState); return `<label class="split-check-row"><span><input type="checkbox" class="split-ship-cb" value="${idx}"> <b>${st.name}</b> <span style="font-size:9.5px;color:#8fb7d9;">(${st.className} / ${st.maxKt}kt)</span></span><span class="${st.severity >= 2 ? 'warn-text' : 'ok-text'}" style="font-size:10px;">${st.condition}</span></label>`; }).join('') +
      `<div class="recon-row" style="margin-top:8px;"><button type="button" class="recon-launch-btn" id="exec-fleet-split">選択した艦艇を分遣隊として分離</button></div>`;
    $('exec-fleet-split').onclick = () => {
      const checked = Array.from($('split-modal-body').querySelectorAll('.split-ship-cb:checked')).map((el) => Number(el.value));
      const res = shipApi.splitFleet(fleet, checked, battleState);
      if (!res.ok) return addLog(`【警告】艦隊分離不可: ${res.reason}`);
      $('split-modal').classList.remove('open');
      addLog(`【艦隊分離】${fleet.short}から「${res.newFleet.name}」（${res.detachedNames.join('・')}）を分派しました。`);
      selectFleet(res.newFleet);
    };
    $('split-modal').classList.add('open');
  }

  global.SolomonTacticalUI = {
    openShipDetailModal,
    renderCatalogModal,
    openOutcomeModal,
    openFleetSplitModal
  };
})(window);