(function (global) {
  'use strict';
  // 真珠湾攻撃ショートシナリオ（1941年12月7日）詳細マップ基盤。
  // 範囲は西エワ飛行場・東ヒッカム飛行場〜ホノルル・北ホイーラー飛行場・
  // 南真珠湾口沖。海岸線はゲーム用の簡略化で、係留・飛行場の相対位置と
  // 二重係留の内外、乾ドック、ユタの無抵抗標的という史実の骨格を優先する。
  // 戦闘解決（5分ターン換算・飛行中隊行動・係留艦個別目標）は次段階で、
  // 本モジュールは地理データ・投影・描画・当たり判定だけを持つ。
  const BOUNDS = Object.freeze({ minLat: 21.235, maxLat: 21.525, minLon: -158.105, maxLon: -157.815 });
  const CENTER = Object.freeze({ lat: (BOUNDS.minLat + BOUNDS.maxLat) / 2, lon: (BOUNDS.minLon + BOUNDS.maxLon) / 2 });
  const COS_CENTER_LAT = Math.cos((CENTER.lat * Math.PI) / 180);
  const SCENARIO = Object.freeze({
    id: 'short_1941_12_07_pearl_harbor', title: '1941年12月7日 — 真珠湾攻撃',
    startYear: 1941, startMonth: 12, startDay: 7, turnMinutes: 5,
    attackMinutes: 110, attackTurns: 22,
    // 甲標的序盤（06:00〜07:45、21ターン）→航空（07:45〜10:00、27ターン）
    prologueTurns: 21, prologueStartClock: '06:00', midgetBoats: 5,
    fullTurns: 27, startClock: '07:45', endClock: '10:00',
    japaneseUnit: Object.freeze({ operateAircraft: 9, displayAircraft: 3 }),
    waves: Object.freeze([
      Object.freeze({ id: 'wave1', name: '第1波', aircraft: 183, torpedoAircraft: 40 }),
      Object.freeze({ id: 'wave2', name: '第2波', aircraft: 167, torpedoAircraft: 0 })
    ]),
    // 第3波は史実では実施されなかった条件付き選択肢（再武装後に午後の攻撃）。
    thirdWave: Object.freeze({ optional: true, historical: false, maxAircraft: 81 })
  });

  // 海岸線（ステップ1c・2026-12-30精密化）。本人が提示した参考地図
  // （ナショナルジオグラフィック真珠湾配置図。画像自体は取り込まず配置の
  // 参照のみ）をもとに、西岸→バーバーズポイント→エワ平原→主水道西岸→
  // 西入り江（West Loch）→ワイピオ半島→中入り江（Middle Loch）→
  // パールシティ側半島→東入り江（East Loch、アイエア湾の入り込み）→
  // クアフア半島→南東入り江（Southeast Loch）→工廠側岸線の段差→
  // 主水道東岸→ヒッカム半島→キーイ礁湖→ホノルル港→ワイキキの弧を
  // 一筆書きする167点（ステップ1の77点から増強）。
  // 座標はゲーム用概略値で、入り江幅は初期表示倍率で読めるようやや誇張している。
  // 描画・陸／水判定では制御点を通るCatmull-Rom補間済み点列を使う
  // （Chaikinの角落としは入り江の奥が膨らむため使わない）。
  const COASTLINE = Object.freeze([
      [21.38, -158.105], [21.371, -158.104], [21.362, -158.102], [21.354, -158.1],
      [21.345, -158.096], [21.338, -158.092], [21.33, -158.087], [21.324, -158.083],
      [21.317, -158.079], [21.311, -158.075], [21.306, -158.073], [21.301, -158.07],
      [21.2985, -158.066], [21.298, -158.061], [21.299, -158.056], [21.301, -158.05],
      [21.304, -158.044], [21.306, -158.038], [21.309, -158.031], [21.311, -158.024],
      [21.313, -158.016], [21.3145, -158.008], [21.316, -158.001], [21.317, -157.995],
      [21.318, -157.989], [21.319, -157.982], [21.32, -157.9785], [21.325, -157.9785],
      [21.33, -157.978], [21.335, -157.977], [21.34, -157.976], [21.344, -157.975],
      [21.348, -157.974], [21.351, -157.9725], [21.354, -157.9715], [21.359, -157.972],
      [21.364, -157.9735], [21.371, -157.976], [21.378, -157.9785], [21.386, -157.9805],
      [21.39, -157.9825], [21.394, -157.98], [21.401, -157.981], [21.408, -157.9815],
      [21.414, -157.981], [21.42, -157.982], [21.425, -157.9815], [21.43, -157.9805],
      [21.433, -157.978], [21.4355, -157.9755], [21.434, -157.9725], [21.4315, -157.971],
      [21.428, -157.972], [21.42, -157.9735], [21.413, -157.974], [21.405, -157.974],
      [21.398, -157.9735], [21.39, -157.972], [21.383, -157.969], [21.377, -157.9665],
      [21.375, -157.965], [21.3745, -157.9632], [21.3755, -157.9615], [21.378, -157.9595],
      [21.380, -157.958], [21.385, -157.958], [21.392, -157.958], [21.399, -157.9565],
      [21.405, -157.955], [21.41, -157.9535], [21.415, -157.952], [21.418, -157.9505],
      [21.419, -157.949], [21.417, -157.947], [21.413, -157.9465], [21.408, -157.949],
      [21.402, -157.9495], [21.396, -157.95], [21.393, -157.9515], [21.39, -157.95],
      [21.384, -157.949], [21.378, -157.948], [21.375, -157.9475], [21.3725, -157.9468],
      [21.3712, -157.9452], [21.3725, -157.9438], [21.3755, -157.943], [21.382, -157.94],
      [21.388, -157.9385], [21.391, -157.94], [21.394, -157.937], [21.398, -157.935],
      [21.401, -157.934], [21.403, -157.9315], [21.402, -157.929], [21.4, -157.9268],
      [21.398, -157.925], [21.394, -157.9235], [21.39, -157.9225], [21.386, -157.925],
      [21.383, -157.9275], [21.38, -157.93], [21.374, -157.9315], [21.369, -157.932],
      [21.366, -157.9325], [21.362, -157.931], [21.359, -157.9298], [21.3578, -157.927],
      [21.3595, -157.9245], [21.361, -157.921], [21.3615, -157.9175], [21.3595, -157.9148],
      [21.357, -157.9142], [21.355, -157.916], [21.354, -157.92], [21.353, -157.924],
      [21.352, -157.928], [21.3518, -157.932], [21.3505, -157.9345], [21.349, -157.9355],
      [21.3495, -157.9375], [21.348, -157.9385], [21.3485, -157.9405], [21.3472, -157.9418],
      [21.3478, -157.944], [21.3462, -157.9465], [21.345, -157.95], [21.3415, -157.9545],
      [21.338, -157.958], [21.334, -157.9605], [21.328, -157.963], [21.324, -157.965],
      [21.32, -157.967], [21.317, -157.96], [21.315, -157.95], [21.314, -157.943],
      [21.313, -157.936], [21.3135, -157.929], [21.314, -157.922], [21.317, -157.917],
      [21.32, -157.913], [21.324, -157.909], [21.327, -157.905], [21.329, -157.9],
      [21.329, -157.896], [21.327, -157.892], [21.324, -157.889], [21.319, -157.884],
      [21.315, -157.88], [21.31, -157.878], [21.308, -157.876], [21.311, -157.872],
      [21.312, -157.868], [21.31, -157.864], [21.307, -157.86], [21.304, -157.855],
      [21.3, -157.85], [21.296, -157.845], [21.298, -157.841], [21.295, -157.838],
      [21.29, -157.836], [21.284, -157.833], [21.279, -157.829], [21.274, -157.824],
      [21.27, -157.82], [21.266, -157.816], [21.264, -157.815],
  ].map((p) => Object.freeze(p)));
  // フォード島（ステップ1cで拡大・整形した21点。北東―南西に長く太い台形で、
  // 東岸直線にバトルシップ・ロウ、西岸直線にキャリア・ロウ／ユタが寄り、
  // 北端は尖り、南端は哨戒・水上機格納庫側へ張り出す。係留アンカーは
  // 動かさず、岸がアンカーへ寄る形で水側を保つ）。
  const FORD_ISLAND = Object.freeze({ id: 'ford_island', name: 'フォード島', coords: Object.freeze([
      [21.3742, -157.9592], [21.3738, -157.9568], [21.372, -157.9542], [21.3695, -157.9532],
      [21.367, -157.9532], [21.3645, -157.954], [21.362, -157.955], [21.3595, -157.9562],
      [21.357, -157.9575], [21.355, -157.9588], [21.3535, -157.9605], [21.353, -157.963],
      [21.3545, -157.9655], [21.3565, -157.9672], [21.3595, -157.9678], [21.3625, -157.9676],
      [21.3655, -157.9668], [21.368, -157.9652], [21.3695, -157.9638], [21.371, -157.9618],
      [21.3728, -157.9602],
  ].map((p) => Object.freeze(p))) });
  // 小島（ステップ1cで追加、監査で実位置へ移設。東入り江のモクヌイ島・
  // モクイキ島とキーイ礁湖南縁のモクオエオ島・モカウエア島。1941年時点で
  // 存在し、形状は概略値。描画と陸／水判定の両方へ入れる）。
  const ISLANDS = Object.freeze([
    { id: 'mokunui', name: 'モクヌイ島', coords: Object.freeze([
      [21.3687, -157.9494], [21.3684, -157.9488], [21.3678, -157.9489],
      [21.3676, -157.9496], [21.3680, -157.9500],
    ].map((p) => Object.freeze(p))) },
    { id: 'mokuiki', name: 'モクイキ島', coords: Object.freeze([
      [21.3687, -157.9477], [21.3684, -157.9471], [21.3678, -157.9472],
      [21.3676, -157.9479], [21.3680, -157.9483],
    ].map((p) => Object.freeze(p))) },
    { id: 'mokuoeo', name: 'モクオエオ島', coords: Object.freeze([
      [21.3096, -157.9028], [21.3093, -157.9021], [21.3087, -157.9022],
      [21.3085, -157.9030], [21.3089, -157.9035],
    ].map((p) => Object.freeze(p))) },
    { id: 'mokauea', name: 'モカウエア島', coords: Object.freeze([
      [21.3087, -157.8921], [21.3084, -157.8914], [21.3078, -157.8915],
      [21.3076, -157.8923], [21.3080, -157.8928],
    ].map((p) => Object.freeze(p))) }
  ].map((isle) => Object.freeze(isle)));
  // 南岸沖の礁縁線（ステップ1b推し「あり」をステップ1cで採用。見た目のみで、
  // 陸／水判定には使わない）。
  const REEF_LINES = Object.freeze([
    Object.freeze([
      [21.296, -158.072], [21.291, -158.06], [21.292, -158.045], [21.296, -158.028],
      [21.301, -158.01], [21.306, -157.992], [21.31, -157.984],
    ].map((p) => Object.freeze(p))),
    Object.freeze([
      [21.309, -157.958], [21.305, -157.94], [21.304, -157.922], [21.306, -157.905],
      [21.3, -157.888], [21.296, -157.872], [21.292, -157.855], [21.285, -157.84],
      [21.272, -157.828], [21.26, -157.819],
    ].map((p) => Object.freeze(p)))
  ]);
  // Catmull-Rom補間（制御点を通る）。1区間を8分割する。
  function smoothPoints(points) {
    if (points.length < 3) return points.slice();
    const ext = [points[0], ...points, points[points.length - 1]];
    const out = [];
    for (let i = 0; i < ext.length - 3; i++) {
      const [p0, p1, p2, p3] = [ext[i], ext[i + 1], ext[i + 2], ext[i + 3]];
      for (let j = 0; j < 8; j++) {
        const t = j / 8; const t2 = t * t; const t3 = t2 * t;
        out.push([0, 1].map((k) => 0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * t
          + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2
          + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3)));
      }
    }
    out.push(points[points.length - 1]);
    return out;
  }
  // 補間済み陸地ポリゴン（表示範囲の北辺で閉じる）とフォード島。
  // 描画と陸／水判定で共用し、初期化時に1回だけ計算する。
  // 補間済み海岸線（描画のストロークはこの部分だけ。閉じ辺を海岸として描かない）。
  const COAST_POLYLINE = Object.freeze(smoothPoints(COASTLINE)
    .map((p) => Object.freeze(p)));
  // 閉じ辺は表示範囲の外へ逃がし、パン・ズームアウトでも陸が矩形に終わらない
  // ようにする（北・東西の陸地は範囲外へ続くため）。
  const LAND_POLYGON = Object.freeze([
    [BOUNDS.maxLat + 0.3, BOUNDS.minLon - 0.3], [21.42, BOUNDS.minLon - 0.3],
    ...COAST_POLYLINE,
    [21.40, BOUNDS.maxLon + 0.3], [BOUNDS.maxLat + 0.3, BOUNDS.maxLon + 0.3]
  ].map((p) => Object.freeze(p)));
  const FORD_POLYGON = Object.freeze(
    smoothPoints([...FORD_ISLAND.coords, FORD_ISLAND.coords[0]]).slice(0, -1)
      .map((p) => Object.freeze(p)));
  const ISLAND_POLYGONS = Object.freeze(ISLANDS.map((isle) => Object.freeze(
    smoothPoints([...isle.coords, isle.coords[0]]).slice(0, -1)
      .map((p) => Object.freeze(p)))));
  // 礁縁線の補間済み点列（描画のみ）。
  const REEF_POLYLINES = Object.freeze(REEF_LINES.map((line) => Object.freeze(
    smoothPoints(line).map((p) => Object.freeze(p)))));
  function pointInPolygon(lat, lon, polygon) {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const [latI, lonI] = polygon[i];
      const [latJ, lonJ] = polygon[j];
      if ((latI > lat) !== (latJ > lat)
        && lon < ((lonJ - lonI) * (lat - latI)) / (latJ - latI) + lonI) {
        inside = !inside;
      }
    }
    return inside;
  }
  // 陸／水判定（補間済みポリゴン基準）。飛行場・施設は陸側、係留艦は水側、
  // 甲標的の侵入・離脱経路は水域内、をスモーク回帰で固定する。
  // 表示範囲内専用で、範囲外・岸線上の判定は保証しない（NaN等は水側）。
  function isLand(lat, lon) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
    return pointInPolygon(lat, lon, LAND_POLYGON)
      || pointInPolygon(lat, lon, FORD_POLYGON)
      || ISLAND_POLYGONS.some((polygon) => pointInPolygon(lat, lon, polygon));
  }

  const AIRFIELDS = Object.freeze([
    { id: 'ewa', name: 'エワ飛行場', service: 'USMC', lat: 21.322, lon: -158.049, runwayHeadingDeg: 90, runwayNm: 0.9, labelPriority: 1 },
    { id: 'ford_island_nas', name: 'フォード島海軍航空基地', service: 'USN', lat: 21.366, lon: -157.962, runwayHeadingDeg: 40, runwayNm: 0.65, labelPriority: 1 },
    { id: 'hickam', name: 'ヒッカム飛行場', service: 'USAAC', lat: 21.318, lon: -157.922, runwayHeadingDeg: 60, runwayNm: 0.9, labelPriority: 1 },
    { id: 'wheeler', name: 'ホイーラー飛行場', service: 'USAAC', lat: 21.483, lon: -158.039, runwayHeadingDeg: 68, runwayNm: 0.95, labelPriority: 1 }
  ].map((a) => Object.freeze(a)));

  // 係留アンカー。torpedoReachable は二重係留の外側・単独係留だけ true。
  // 内側艦は隣艦に遮蔽され魚雷不可、乾ドック艦も魚雷不可（次段階の個別目標用）。
  const MOORINGS = Object.freeze([
    { id: 'california', name: 'カリフォルニア', kind: 'battleship', lat: 21.3595, lon: -157.9545, headingDeg: 215, berth: 'single', torpedoReachable: true },
    { id: 'maryland', name: 'メリーランド', kind: 'battleship', lat: 21.3618, lon: -157.9528, headingDeg: 215, berth: 'inner', pairId: 'oklahoma', torpedoReachable: false },
    { id: 'oklahoma', name: 'オクラホマ', kind: 'battleship', lat: 21.3618, lon: -157.9502, headingDeg: 215, berth: 'outer', pairId: 'maryland', torpedoReachable: true },
    { id: 'tennessee', name: 'テネシー', kind: 'battleship', lat: 21.3632, lon: -157.9515, headingDeg: 215, berth: 'inner', pairId: 'west_virginia', torpedoReachable: false },
    { id: 'west_virginia', name: 'ウェストバージニア', kind: 'battleship', lat: 21.3632, lon: -157.9489, headingDeg: 215, berth: 'outer', pairId: 'tennessee', torpedoReachable: true },
    { id: 'arizona', name: 'アリゾナ', kind: 'battleship', lat: 21.3652, lon: -157.9502, headingDeg: 215, berth: 'inner', pairId: 'vestal', torpedoReachable: false },
    { id: 'vestal', name: 'ヴェスタル', kind: 'repair_ship', lat: 21.3652, lon: -157.9478, headingDeg: 215, berth: 'alongside', pairId: 'arizona', torpedoReachable: true },
    { id: 'nevada', name: 'ネバダ', kind: 'battleship', lat: 21.3672, lon: -157.9485, headingDeg: 215, berth: 'single', torpedoReachable: true, canAttemptSortie: true },
    { id: 'pennsylvania', name: 'ペンシルベニア', kind: 'battleship', lat: 21.3502, lon: -157.9408, headingDeg: 80, berth: 'drydock', torpedoReachable: false },
    { id: 'utah', name: 'ユタ', kind: 'target_ship', lat: 21.3700, lon: -157.9660, headingDeg: 55, berth: 'single', torpedoReachable: true, nearlyDefenseless: true },
    // 巡洋艦8隻（重巡2隻は工廠整備中、軽巡6隻）。魚雷が届いたのは史実で被雷した
    // ヘレナ（1010ドック）とローリー（フォード島北西岸）だけで、他は入れ子・工廠側で届かない。
    { id: 'helena', name: 'ヘレナ', kind: 'light_cruiser', lat: 21.3540, lon: -157.9418, headingDeg: 80, berth: 'dock', torpedoReachable: true },
    { id: 'raleigh', name: 'ローリー', kind: 'light_cruiser', lat: 21.3715, lon: -157.9628, headingDeg: 55, berth: 'single', torpedoReachable: true },
    { id: 'detroit', name: 'デトロイト', kind: 'light_cruiser', lat: 21.3728, lon: -157.9655, headingDeg: 55, berth: 'nest', torpedoReachable: false },
    { id: 'phoenix', name: 'フェニックス', kind: 'light_cruiser', lat: 21.3658, lon: -157.9438, headingDeg: 200, berth: 'nest', torpedoReachable: false },
    { id: 'honolulu', name: 'ホノルル', kind: 'light_cruiser', lat: 21.3552, lon: -157.9398, headingDeg: 80, berth: 'dock', torpedoReachable: false },
    { id: 'st_louis', name: 'セントルイス', kind: 'light_cruiser', lat: 21.3578, lon: -157.9378, headingDeg: 190, berth: 'nest', torpedoReachable: false },
    { id: 'new_orleans', name: 'ニューオーリンズ', kind: 'heavy_cruiser', lat: 21.3518, lon: -157.9372, headingDeg: 80, berth: 'shipyard', torpedoReachable: false },
    { id: 'san_francisco', name: 'サンフランシスコ', kind: 'heavy_cruiser', lat: 21.3498, lon: -157.9388, headingDeg: 80, berth: 'shipyard', torpedoReachable: false },
    // 駆逐艦は代表6隻（港内約30隻のうち史実で大破した艦と水道側の艦）。
    // カシン・ダウンズはペンシルベニアと同じ乾ドック、ショーは浮きドック。
    { id: 'cassin', name: 'カシン', kind: 'destroyer', lat: 21.3494, lon: -157.9416, headingDeg: 80, berth: 'drydock', torpedoReachable: false },
    { id: 'downes', name: 'ダウンズ', kind: 'destroyer', lat: 21.3510, lon: -157.9416, headingDeg: 80, berth: 'drydock', torpedoReachable: false },
    { id: 'shaw', name: 'ショー', kind: 'destroyer', lat: 21.3588, lon: -157.9358, headingDeg: 190, berth: 'floating_dock', torpedoReachable: false },
    { id: 'bagley', name: 'バグレイ', kind: 'destroyer', lat: 21.3608, lon: -157.9368, headingDeg: 190, berth: 'nest', torpedoReachable: false },
    { id: 'patterson', name: 'パターソン', kind: 'destroyer', lat: 21.3622, lon: -157.9412, headingDeg: 215, berth: 'nest', torpedoReachable: false },
    { id: 'henley', name: 'ヘンリー', kind: 'destroyer', lat: 21.3565, lon: -157.9448, headingDeg: 200, berth: 'nest', torpedoReachable: false }
  ].map((m) => Object.freeze(m)));

  // 施設目標（第3波の主目標候補。史実では攻撃されなかった燃料・修理基盤）。
  const FACILITIES = Object.freeze([
    { id: 'oil_storage', name: '燃料タンク群', kind: 'facility', lat: 21.3490, lon: -157.9330, labelPriority: 2 },
    { id: 'drydock_yard', name: '乾ドック・海軍工廠', kind: 'facility', lat: 21.3490, lon: -157.9362, labelPriority: 2 },
    { id: 'submarine_base_facility', name: '潜水艦基地', kind: 'facility', lat: 21.3580, lon: -157.9280, labelPriority: 3 }
  ].map((f) => Object.freeze(f)));

  // マップ外の飛行場目標（実座標は表示範囲外。地図には方向ラベルだけ出す）。
  // カネオヘはPBY 36機、ベローズ・ハレイワはホイーラーからの派遣分。
  const OFF_MAP_AIRFIELDS = Object.freeze([
    { id: 'kaneohe', name: 'カネオヘ海軍航空基地（マップ外）', service: 'USN', lat: 21.451, lon: -157.768, edge: 'east' },
    { id: 'bellows', name: 'ベローズ飛行場（マップ外）', service: 'USAAC', lat: 21.358, lon: -157.712, edge: 'east' },
    { id: 'haleiwa', name: 'ハレイワ飛行場（マップ外）', service: 'USAAC', lat: 21.592, lon: -158.103, edge: 'northwest' }
  ].map((a) => Object.freeze(a)));

  const FEATURES = Object.freeze([
    { id: 'pearl_harbor', name: '真珠湾', kind: 'harbor', lat: 21.345, lon: -157.963, labelPriority: 0 },
    { id: 'battleship_row', name: 'バトルシップ・ロウ', kind: 'mooring_area', lat: 21.362, lon: -157.9455, labelPriority: 2 },
    { id: 'dock_1010', name: '1010ドック', kind: 'dock', lat: 21.3525, lon: -157.9428, labelPriority: 2 },
    { id: 'harbor_entrance', name: '真珠湾口', kind: 'channel', lat: 21.323, lon: -157.968, labelPriority: 2 },
    { id: 'honolulu_city', name: 'ホノルル', kind: 'city', lat: 21.310, lon: -157.858, labelPriority: 1 },
    { id: 'pearl_city', name: 'パールシティ', kind: 'city', lat: 21.400, lon: -157.970, labelPriority: 3 },
    { id: 'aiea', name: 'アイエア', kind: 'city', lat: 21.384, lon: -157.925, labelPriority: 3 },
    { id: 'waipahu', name: 'ワイパフ', kind: 'city', lat: 21.386, lon: -158.009, labelPriority: 3 },
    { id: 'wahiawa', name: 'ワヒアワ', kind: 'city', lat: 21.502, lon: -158.023, labelPriority: 3 },
    { id: 'koolau_range', name: 'コオラウ山脈', kind: 'terrain', lat: 21.445, lon: -157.885, labelPriority: 3 },
    { id: 'waianae_range', name: 'ワイアナエ山脈', kind: 'terrain', lat: 21.455, lon: -158.085, labelPriority: 3 }
  ].map((f) => Object.freeze(f)));

  // 日本軍航空部隊（中隊9機単位）の進入・離脱アンカー。母艦はマップ外（北方）。
  const ENTRY_POINTS = Object.freeze([
    { id: 'jp_north_approach', name: '日本軍攻撃隊 進入（北方）', side: 'JP', lat: 21.520, lon: -157.985, headingDeg: 180 },
    { id: 'jp_west_approach', name: '日本軍攻撃隊 進入（西方）', side: 'JP', lat: 21.430, lon: -158.100, headingDeg: 105 },
    { id: 'jp_northeast_approach', name: '日本軍攻撃隊 進入（北東・第2波）', side: 'JP', lat: 21.520, lon: -157.870, headingDeg: 195 },
    { id: 'jp_north_exit', name: '日本軍攻撃隊 離脱（北方・母艦へ）', side: 'JP', lat: 21.520, lon: -158.030, headingDeg: 0 },
    { id: 'us_harbor_sortie', name: '米艦艇 出港航路（真珠湾口）', side: 'US', lat: 21.300, lon: -157.977, headingDeg: 180 }
  ].map((e) => Object.freeze(e)));

  const clamp = (v, lo, hi) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo);
  const viewScale = (view) => (view && Number.isFinite(view.scale) ? clamp(view.scale, 0.5, 16) : 1);
  const isInBounds = (lat, lon) => lat >= BOUNDS.minLat && lat <= BOUNDS.maxLat
    && lon >= BOUNDS.minLon && lon <= BOUNDS.maxLon;
  function distanceNm(aLat, aLon, bLat, bLon) {
    const dLat = (bLat - aLat) * 60;
    const dLon = (bLon - aLon) * 60 * Math.cos((((aLat + bLat) / 2) * Math.PI) / 180);
    return Math.hypot(dLat, dLon);
  }
  const spanNm = () => ({
    widthNm: (BOUNDS.maxLon - BOUNDS.minLon) * 60 * COS_CENTER_LAT,
    heightNm: (BOUNDS.maxLat - BOUNDS.minLat) * 60
  });
  // view: {scale, offsetX, offsetY}。scale=1 で範囲全体が余白付きで収まる。
  function createView() { return { scale: 1, offsetX: 0, offsetY: 0 }; }
  function fitScale(w, h) {
    const s = spanNm();
    return Math.min(Math.max(1, w - 48) / s.widthNm, Math.max(1, h - 48) / s.heightNm);
  }
  // 初期表示（B案・フェーズ別、2026-12-30本人が確定）。全体表示（1.00倍）は
  // 引きが強すぎるため、序盤は湾口〜フォード島、航空フェーズは全飛行場と
  // 係留艦が画面内に入る倍率・中心から始める。「全体」ボタンは createView()。
  const INITIAL_VIEWS = Object.freeze({
    midget: Object.freeze({ scale: 1.75, lat: 21.312, lon: -157.970 }),
    air: Object.freeze({ scale: 1.45, lat: 21.386, lon: -157.965 })
  });
  // サイズとフェーズから初期viewを計算する。offsetは地図サイズ依存のため、
  // 中心座標（centerLat/centerLon）と initialPhase を持たせ、リサイズ後も
  // resolveView で実サイズに合わせて中心を維持できる形にする。
  // 手動パン・ズーム時は呼び出し側が initialPhase を外し、以後は通常のview。
  function initialView(w, h, phase) {
    const spec = INITIAL_VIEWS[phase];
    if (!spec) return createView();
    const view = {
      scale: spec.scale, offsetX: 0, offsetY: 0,
      initialPhase: phase, centerLat: spec.lat, centerLon: spec.lon
    };
    return resolveView(view, w, h);
  }
  function resolveView(view, w, h) {
    if (!view || !INITIAL_VIEWS[view.initialPhase]
      || !Number.isFinite(view.centerLat) || !Number.isFinite(view.centerLon)
      || !Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
      return view || createView();
    }
    const pxPerNm = fitScale(w, h) * viewScale(view);
    return {
      ...view,
      offsetX: -(view.centerLon - CENTER.lon) * 60 * COS_CENTER_LAT * pxPerNm,
      offsetY: (view.centerLat - CENTER.lat) * 60 * pxPerNm
    };
  }
  function geoToPixel(lat, lon, w, h, view) {
    const v = resolveView(view, w, h);
    const pxPerNm = fitScale(w, h) * viewScale(v);
    return {
      x: w / 2 + (lon - CENTER.lon) * 60 * COS_CENTER_LAT * pxPerNm + (Number.isFinite(v.offsetX) ? v.offsetX : 0),
      y: h / 2 - (lat - CENTER.lat) * 60 * pxPerNm + (Number.isFinite(v.offsetY) ? v.offsetY : 0),
      pxPerNm
    };
  }
  function pixelToGeo(x, y, w, h, view) {
    const v = resolveView(view, w, h);
    const pxPerNm = fitScale(w, h) * viewScale(v);
    return {
      lat: CENTER.lat - (y - h / 2 - (Number.isFinite(v.offsetY) ? v.offsetY : 0)) / (60 * pxPerNm),
      lon: CENTER.lon + (x - w / 2 - (Number.isFinite(v.offsetX) ? v.offsetX : 0)) / (60 * COS_CENTER_LAT * pxPerNm)
    };
  }
  function allAnchors() {
    return [
      ...AIRFIELDS.map((a) => ({ ...a, anchorKind: 'airfield' })),
      ...MOORINGS.map((m) => ({ ...m, anchorKind: 'mooring' })),
      ...FACILITIES.map((f) => ({ ...f, anchorKind: 'facility' })),
      ...FEATURES.map((f) => ({ ...f, anchorKind: 'feature' })),
      ...ENTRY_POINTS.map((e) => ({ ...e, anchorKind: 'entry' }))
    ];
  }
  function segmentDistancePx(x, y, cx, cy, headingDeg, halfLen) {
    const rad = ((headingDeg - 90) * Math.PI) / 180;
    const dx = Math.cos(rad); const dy = Math.sin(rad);
    const t = clamp((x - cx) * dx + (y - cy) * dy, -halfLen, halfLen);
    return Math.hypot(x - (cx + dx * t), y - (cy + dy * t));
  }
  // options: {showMoorings, showAirfields} で非表示種別を当たり判定から外せる
  function featureAtPixel(x, y, w, h, view, radiusPx, options) {
    const radius = Number.isFinite(radiusPx) ? radiusPx : 18;
    if (!Number.isFinite(x) || !Number.isFinite(y) || radius < 0) return null;
    if (x < 0 || x > w || y < 0 || y > h) return null;
    const opts = options || {};
    // 係留艦・飛行場（操作対象）を地点・進入点より優先する。
    // 全体表示では二重係留の内外が数pxしか離れないため、最近傍だけでは
    // ラベル点（バトルシップ・ロウ等）に吸われて艦を選べない。
    const rank = (a) => (['mooring', 'airfield', 'facility'].includes(a.anchorKind) ? 0 : 1);
    let best = null;
    for (const a of allAnchors()) {
      if (a.anchorKind === 'mooring' && opts.showMoorings === false) continue;
      if (a.anchorKind === 'airfield' && opts.showAirfields === false) continue;
      const p = geoToPixel(a.lat, a.lon, w, h, view);
      // 艦影・滑走路は描画形状（線分）までの距離で判定し、艦首・滑走路端の
      // クリックが隣の艦・地点へ吸われないようにする
      let d = Math.hypot(p.x - x, p.y - y);
      if (a.anchorKind === 'mooring') {
        d = segmentDistancePx(x, y, p.x, p.y, a.headingDeg, clamp(0.14 * p.pxPerNm, 9, 30) / 2);
      } else if (a.anchorKind === 'airfield') {
        d = segmentDistancePx(x, y, p.x, p.y, a.runwayHeadingDeg,
          Math.max(7, (a.runwayNm * p.pxPerNm) / 2));
      }
      if (d <= radius && (!best || rank(a) < rank(best)
        || (rank(a) === rank(best) && d < best.distancePx))) {
        best = { ...a, distancePx: d, x: p.x, y: p.y };
      }
    }
    return best;
  }

  function tracePolygon(ctx, coords, w, h, view) {
    coords.forEach(([lat, lon], i) => {
      const p = geoToPixel(lat, lon, w, h, view);
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
  }
  function drawLabel(ctx, text, x, y, color, size, align) {
    ctx.save();
    ctx.font = `bold ${size || 11}px sans-serif`;
    ctx.textAlign = align || 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(4,18,32,0.85)';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color || '#e8f4ff';
    ctx.fillText(text, x, y);
    ctx.restore();
  }
  // options: {view, showMoorings=true, showLabels=true, showEntryArrows=true, selectedId}
  function drawMap(ctx, w, h, options) {
    if (!ctx || !Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return;
    const opts = options || {};
    const view = opts.view || createView();
    ctx.save();
    // 海
    const sea = ctx.createLinearGradient(0, 0, 0, h);
    sea.addColorStop(0, '#0d3a5c'); sea.addColorStop(1, '#082a47');
    ctx.fillStyle = sea;
    ctx.fillRect(0, 0, w, h);
    // 陸（海岸線1本の補間済みポリゴン。入り江は海岸線自体が枝分かれする）
    ctx.beginPath(); tracePolygon(ctx, LAND_POLYGON, w, h, view);
    ctx.fillStyle = '#49683f'; ctx.fill();
    ctx.beginPath();
    COAST_POLYLINE.forEach(([lat, lon], i) => {
      const p = geoToPixel(lat, lon, w, h, view);
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    });
    ctx.strokeStyle = '#c9b98a'; ctx.lineWidth = 1.4; ctx.stroke();
    // フォード島
    ctx.beginPath(); tracePolygon(ctx, FORD_POLYGON, w, h, view);
    ctx.fillStyle = '#55744a'; ctx.fill();
    ctx.strokeStyle = '#c9b98a'; ctx.lineWidth = 1.2; ctx.stroke();
    // 小島（モクヌイ島ほか・キーイ礁湖）
    for (const polygon of ISLAND_POLYGONS) {
      ctx.beginPath(); tracePolygon(ctx, polygon, w, h, view);
      ctx.fillStyle = '#55744a'; ctx.fill();
      ctx.strokeStyle = '#c9b98a'; ctx.lineWidth = 1; ctx.stroke();
    }
    // 南岸沖の礁縁線（見た目のみ）
    ctx.save();
    ctx.strokeStyle = 'rgba(120,200,220,0.55)'; ctx.lineWidth = 1.6;
    for (const line of REEF_POLYLINES) {
      ctx.beginPath();
      line.forEach(([lat, lon], i) => {
        const p = geoToPixel(lat, lon, w, h, view);
        if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      });
      ctx.stroke();
    }
    ctx.restore();
    // 飛行場（滑走路）
    for (const af of AIRFIELDS) {
      const p = geoToPixel(af.lat, af.lon, w, h, view);
      const half = Math.max(7, (af.runwayNm * p.pxPerNm) / 2);
      const rad = ((af.runwayHeadingDeg - 90) * Math.PI) / 180;
      ctx.save();
      ctx.translate(p.x, p.y); ctx.rotate(rad);
      ctx.fillStyle = opts.selectedId === af.id ? '#ffd166' : '#d7dee6';
      ctx.fillRect(-half, -2.2, half * 2, 4.4);
      ctx.strokeStyle = 'rgba(10,20,30,0.8)'; ctx.lineWidth = 0.8;
      ctx.strokeRect(-half, -2.2, half * 2, 4.4);
      ctx.restore();
      if (opts.showLabels !== false) drawLabel(ctx, af.name, p.x, p.y - 13, '#ffe9a8', 11);
    }
    // 係留艦（艦影は簡略シルエット。内側艦は淡く、外側・単独は濃く）
    if (opts.showMoorings !== false) {
      for (const m of MOORINGS) {
        const p = geoToPixel(m.lat, m.lon, w, h, view);
        const kindScale = m.kind === 'destroyer' ? 0.55
          : m.kind === 'light_cruiser' || m.kind === 'heavy_cruiser' ? 0.78 : 1;
        const len = clamp(0.14 * p.pxPerNm, 9, 30) * kindScale;
        const wid = Math.max(2.6, len * 0.22);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(((m.headingDeg - 90) * Math.PI) / 180);
        ctx.fillStyle = opts.selectedId === m.id ? '#ffd166'
          : m.berth === 'inner' ? 'rgba(190,205,220,0.72)' : '#dbe7f2';
        ctx.beginPath();
        ctx.moveTo(-len / 2, -wid / 2); ctx.lineTo(len * 0.32, -wid / 2);
        ctx.lineTo(len / 2, 0); ctx.lineTo(len * 0.32, wid / 2);
        ctx.lineTo(-len / 2, wid / 2); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(8,20,34,0.85)'; ctx.lineWidth = 0.8; ctx.stroke();
        ctx.restore();
        if (opts.showLabels !== false && p.pxPerNm >= 110) {
          const innerSide = m.berth === 'inner';
          drawLabel(ctx, m.name, p.x + (innerSide ? -14 : 14), p.y, '#e8f4ff', 10,
            innerSide ? 'right' : 'left');
        }
      }
    }
    // 施設目標（燃料タンク群・工廠・潜水艦基地）
    for (const f of FACILITIES) {
      const p = geoToPixel(f.lat, f.lon, w, h, view);
      ctx.save();
      ctx.fillStyle = opts.selectedId === f.id ? '#ffd166' : '#c9a86a';
      ctx.strokeStyle = 'rgba(8,20,34,0.9)'; ctx.lineWidth = 0.8;
      ctx.fillRect(p.x - 5, p.y - 4, 10, 8);
      ctx.strokeRect(p.x - 5, p.y - 4, 10, 8);
      ctx.restore();
      if (opts.showLabels !== false && p.pxPerNm >= 55) {
        drawLabel(ctx, f.name, p.x + 9, p.y, '#ffe9a8', 10, 'left');
      }
    }
    // マップ外目標の方向ラベル（カネオヘ等は範囲外のため端に示す）
    if (opts.showLabels !== false) {
      drawLabel(ctx, 'カネオヘ・ベローズ（マップ外）→', w - 8, 52, '#ffe9a8', 10, 'right');
      drawLabel(ctx, '← ハレイワ（マップ外）', 8, 52, '#ffe9a8', 10, 'left');
    }
    // 地点ラベル（優先度と倍率で間引く）
    if (opts.showLabels !== false) {
      for (const f of FEATURES) {
        if (f.labelPriority >= 3 && geoToPixel(f.lat, f.lon, w, h, view).pxPerNm < 35) continue;
        if (f.labelPriority === 2 && geoToPixel(f.lat, f.lon, w, h, view).pxPerNm < 27) continue;
        const p = geoToPixel(f.lat, f.lon, w, h, view);
        if (p.x < -40 || p.x > w + 40 || p.y < -20 || p.y > h + 20) continue;
        drawLabel(ctx, f.name, p.x, p.y, f.kind === 'terrain' ? '#cfe3c2' : '#e8f4ff',
          f.labelPriority === 0 ? 15 : 11);
      }
      const ford = geoToPixel(21.366, -157.966, w, h, view);
      if (ford.pxPerNm >= 22) drawLabel(ctx, 'フォード島', ford.x, ford.y + 16, '#e8f4ff', 11);
    }
    // 進入矢印（日本軍航空部隊）
    if (opts.showEntryArrows !== false) {
      for (const e of ENTRY_POINTS.filter((x) => x.side === 'JP')) {
        const p = geoToPixel(e.lat, e.lon, w, h, view);
        const rad = ((e.headingDeg - 90) * Math.PI) / 180;
        const len = 26;
        ctx.save();
        ctx.strokeStyle = '#ff8a7a'; ctx.fillStyle = '#ff8a7a'; ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(p.x - Math.cos(rad) * len, p.y - Math.sin(rad) * len);
        ctx.lineTo(p.x, p.y); ctx.stroke();
        ctx.translate(p.x, p.y); ctx.rotate(rad);
        ctx.beginPath(); ctx.moveTo(7, 0); ctx.lineTo(-4, -4.5); ctx.lineTo(-4, 4.5);
        ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    }
    // 選択ハイライト（地点・進入点。飛行場・係留艦は塗り色で表示済み）
    if (opts.selectedId) {
      const sel = allAnchors().find((a) => a.id === opts.selectedId
        && a.anchorKind !== 'mooring' && a.anchorKind !== 'airfield' && a.anchorKind !== 'facility');
      if (sel) {
        const p = geoToPixel(sel.lat, sel.lon, w, h, view);
        ctx.save();
        ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(p.x, p.y, 9, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
    }
    // 縮尺（2nm）と方位
    const pxPerNm = geoToPixel(CENTER.lat, CENTER.lon, w, h, view).pxPerNm;
    const barNm = pxPerNm * 2 <= Math.max(40, w - 90) ? 2 : 0.5;
    ctx.save();
    ctx.strokeStyle = '#e8f4ff'; ctx.fillStyle = '#e8f4ff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(16, h - 18); ctx.lineTo(16 + pxPerNm * barNm, h - 18); ctx.stroke();
    ctx.font = '11px sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
    ctx.fillText(barNm === 2 ? '2海里' : '0.5海里', 16, h - 22);
    ctx.textAlign = 'center';
    ctx.fillText('N', w - 22, 30);
    ctx.beginPath(); ctx.moveTo(w - 22, 34); ctx.lineTo(w - 27, 48); ctx.lineTo(w - 17, 48);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.restore();
  }

  global.SolomonPearlHarborMap = Object.freeze({
    BOUNDS, CENTER, SCENARIO, COASTLINE, LAND_POLYGON, FORD_ISLAND, FORD_POLYGON,
    ISLANDS, ISLAND_POLYGONS, REEF_LINES, REEF_POLYLINES, COAST_POLYLINE, isLand,
    AIRFIELDS, MOORINGS, FACILITIES, OFF_MAP_AIRFIELDS, FEATURES, ENTRY_POINTS,
    isInBounds, distanceNm, spanNm, createView, INITIAL_VIEWS, initialView, resolveView,
    geoToPixel, pixelToGeo,
    allAnchors, featureAtPixel, drawMap
  });
})(typeof window !== 'undefined' ? window : globalThis);
