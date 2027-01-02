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

  // 海岸線（ステップ1c・2026-12-30精密化、ステップ1d・2026-12-31東ずれ補正）。
  // 本人が提示した参考地図（ナショナルジオグラフィック真珠湾配置図。画像自体は
  // 取り込まず配置の参照のみ）をもとに、西岸→バーバーズポイント→エワ平原→
  // 主水道西岸→西入り江（West Loch）→ワイピオ半島→中入り江（Middle Loch）→
  // パールシティ側半島→東入り江（East Loch、アイエア湾の入り込み）→
  // クアフア半島→南東入り江（Southeast Loch）→工廠側岸線の段差→
  // 主水道東岸→ヒッカム半島→キーイ礁湖→ホノルル港→ワイキキの弧を
  // 一筆書きする167点（ステップ1の77点から増強）。
  // 1d補正: 参考図の圧縮歪みで入り江・半島が実地形より東へずれていたため、
  // 西入り江約1.1〜1.3海里・ワイピオ半島約1.2海里・中入り江約1.1海里・
  // パールシティ半島約0.9海里＋先端を北へ・東入り江約0.8〜0.9海里・
  // 南東入り江東端約1.1海里・工廠側岸線約0.5〜0.7海里を西へ戻し、
  // 主水道・湾口・南岸・フォード島・バトルシップ・ロウは不変とした。
  // クアフア半島西岸の南側は戦艦列東側の係留へ岸が迫るため補正を弱め、
  // 主水道との接続部では補正量を0へ漸減させる。入り江内の模式係留・
  // 工廠側係留・施設アンカー・小島・入り江名も同じ補正で移した
  // （詳細は docs/pearl-harbor-coastline-1d-implementation-2026-12-31.md）。
  // 監査2026-12-31: 南東入り江東端で補正後の点列が折り返して自己交差
  // していたため、東端から南岸へ一本の岸線として引き直した。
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
      [21.33, -157.978], [21.335, -157.977], [21.34, -157.976], [21.344, -157.9782],
      [21.348, -157.9804], [21.351, -157.9814], [21.354, -157.9826], [21.359, -157.9859],
      [21.364, -157.9903], [21.371, -157.9955], [21.378, -158.0009], [21.386, -158.0038],
      [21.39, -158.0058], [21.394, -158.0033], [21.401, -158.0043], [21.408, -158.0048],
      [21.414, -158.0043], [21.42, -158.0053], [21.425, -158.0048], [21.43, -158.0038],
      [21.433, -158.0013], [21.4355, -157.9979], [21.434, -157.994], [21.4315, -157.9925],
      [21.428, -157.9935], [21.42, -157.995], [21.413, -157.9955], [21.405, -157.9955],
      [21.398, -157.995], [21.39, -157.9935], [21.383, -157.9887], [21.377, -157.985],
      [21.375, -157.9823], [21.3745, -157.9793], [21.3755, -157.9785], [21.378, -157.9778],
      [21.38, -157.9777], [21.385, -157.9777], [21.392, -157.9777], [21.399, -157.9762],
      [21.405, -157.9747], [21.41, -157.9732], [21.415, -157.9717], [21.418, -157.9702],
      [21.419, -157.9687], [21.417, -157.9649], [21.413, -157.9635], [21.408, -157.9651],
      [21.402, -157.9656], [21.396, -157.9661], [21.393, -157.9676], [21.39, -157.9661],
      [21.384, -157.9651], [21.378, -157.9641], [21.375, -157.9636], [21.3783, -157.9629],
      [21.3804, -157.9613], [21.3783, -157.959], [21.378, -157.9582], [21.382, -157.9552],
      [21.388, -157.9537], [21.391, -157.9552], [21.394, -157.9522], [21.398, -157.9502],
      [21.401, -157.9492], [21.4022, -157.9467], [21.4007, -157.9442], [21.3992, -157.942],
      [21.398, -157.9402], [21.394, -157.9387], [21.39, -157.9377], [21.386, -157.9402],
      [21.383, -157.9427], [21.38, -157.9452], [21.374, -157.9467], [21.369, -157.9427],
      [21.366, -157.9406], [21.362, -157.9373], [21.359, -157.9352], [21.3578, -157.9315],
      [21.3569, -157.9326], [21.3563, -157.9337], [21.3559, -157.9346], [21.3554, -157.9352],
      [21.3548, -157.9355], [21.3544, -157.9355], [21.354, -157.9354], [21.353, -157.9379],
      [21.352, -157.9403], [21.3518, -157.9427], [21.3505, -157.9452], [21.349, -157.9462],
      [21.3495, -157.9482], [21.348, -157.9483], [21.3485, -157.9489], [21.3472, -157.9488],
      [21.3478, -157.9496], [21.3462, -157.9507], [21.345, -157.9528], [21.3415, -157.9559],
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
  // 1dでモクヌイ島・モクイキ島を西へ0.15海里移したが、フォード島へ
  // ほぼ接触したため監査2026-12-31で1cの実位置へ戻した（小島は
  // バトルシップ・ロウ同様に不変として扱う）。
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
    // 滑走路長は1941年時点の実寸寄り（監査2026-12-30: ヒッカム主滑走路
    // 7,048ft≒1.16nm、フォード島5,400ft≒0.89nm。ヒッカム中心は主滑走路の
    // 両端が陸側に収まるよう北東へ0.13nm寄せた）。
    { id: 'ewa', name: 'エワ海兵隊航空基地', service: 'USMC', lat: 21.322, lon: -158.049, runwayHeadingDeg: 55, runwayNm: 0.82, labelPriority: 1 },
    { id: 'ford_island_nas', name: 'フォード島海軍航空基地', service: 'USN', lat: 21.366, lon: -157.962, runwayHeadingDeg: 40, runwayNm: 0.89, labelPriority: 1 },
    { id: 'hickam', name: 'ヒッカム陸軍飛行場', service: 'USAAF', lat: 21.319, lon: -157.920, runwayHeadingDeg: 60, runwayNm: 1.16, labelPriority: 1 },
    { id: 'wheeler', name: 'ホイーラー陸軍飛行場', chipName: 'ホイーラー', service: 'USAAF', lat: 21.483, lon: -158.039, runwayHeadingDeg: 68, runwayNm: 0.95, labelPriority: 1 }
  ].map((a) => Object.freeze(a)));

  // 係留アンカー。torpedoReachable は二重係留の外側・単独係留だけ true。
  // 内側艦は隣艦に遮蔽され魚雷不可、乾ドック艦も魚雷不可（次段階の個別目標用）。
  // catalogKey は兵器図鑑カタログへの接続用（2026-12-31）。解決（hp/armor/aa）は
  // 従来どおり SHIP_PROFILE で行い、得点・損失には影響しない。正確な対応艦級が
  // 無い艦は誤った艦級へ寄せず catalogKey なし（C案追加分を含む未接続28隻。
  // 理由は docs/pearl-harbor-moored-ships-plan-c-implementation-2026-12-31.md）。
  const MOORINGS = Object.freeze([
    { id: 'california', name: 'カリフォルニア', kind: 'battleship', catalogKey: 'tennessee_bb', lat: 21.3595, lon: -157.9545, headingDeg: 215, berth: 'single', torpedoReachable: true },
    { id: 'maryland', name: 'メリーランド', kind: 'battleship', catalogKey: 'colorado_bb', lat: 21.3618, lon: -157.9528, headingDeg: 215, berth: 'inner', pairId: 'oklahoma', torpedoReachable: false },
    { id: 'oklahoma', name: 'オクラホマ', kind: 'battleship', catalogKey: 'nevada_bb', lat: 21.3618, lon: -157.9502, headingDeg: 215, berth: 'outer', pairId: 'maryland', torpedoReachable: true },
    { id: 'tennessee', name: 'テネシー', kind: 'battleship', catalogKey: 'tennessee_bb', lat: 21.3632, lon: -157.9515, headingDeg: 215, berth: 'inner', pairId: 'west_virginia', torpedoReachable: false },
    { id: 'west_virginia', name: 'ウェストバージニア', kind: 'battleship', catalogKey: 'colorado_bb', lat: 21.3632, lon: -157.9489, headingDeg: 215, berth: 'outer', pairId: 'tennessee', torpedoReachable: true },
    { id: 'arizona', name: 'アリゾナ', kind: 'battleship', catalogKey: 'pennsylvania_bb', lat: 21.3652, lon: -157.9502, headingDeg: 215, berth: 'inner', pairId: 'vestal', torpedoReachable: false },
    { id: 'vestal', name: 'ヴェスタル', labelName: 'ヴェスタル（工作艦）', kind: 'repair_ship', catalogKey: 'vestal_ar', lat: 21.3652, lon: -157.9478, headingDeg: 215, berth: 'alongside', pairId: 'arizona', torpedoReachable: true },
    { id: 'nevada', name: 'ネバダ', kind: 'battleship', catalogKey: 'nevada_bb', lat: 21.3672, lon: -157.9485, headingDeg: 215, berth: 'single', torpedoReachable: true, canAttemptSortie: true },
    { id: 'pennsylvania', name: 'ペンシルベニア', kind: 'battleship', catalogKey: 'pennsylvania_bb', lat: 21.3502, lon: -157.9515, headingDeg: 80, berth: 'drydock', torpedoReachable: false },
    { id: 'utah', name: 'ユタ', labelName: 'ユタ（標的艦）', kind: 'target_ship', catalogKey: 'utah_target', lat: 21.3700, lon: -157.9660, headingDeg: 55, berth: 'single', torpedoReachable: true, nearlyDefenseless: true },
    // 巡洋艦8隻（重巡2隻は工廠整備中、軽巡6隻）。魚雷が届いたのは史実で被雷した
    // ヘレナ（1010ドック）とローリー（フォード島北西岸）だけで、他は入れ子・工廠側で届かない。
    { id: 'helena', name: 'ヘレナ', kind: 'light_cruiser', catalogKey: 'st_louis_cl', lat: 21.354, lon: -157.9525, headingDeg: 80, berth: 'dock', torpedoReachable: true },
    { id: 'raleigh', name: 'ローリー', kind: 'light_cruiser', catalogKey: 'omaha_cl', lat: 21.3715, lon: -157.9628, headingDeg: 55, berth: 'single', torpedoReachable: true },
    { id: 'detroit', name: 'デトロイト', kind: 'light_cruiser', catalogKey: 'omaha_cl', lat: 21.3728, lon: -157.9655, headingDeg: 55, berth: 'single', torpedoReachable: true },
    { id: 'phoenix', name: 'フェニックス', kind: 'light_cruiser', catalogKey: 'brooklyn_cl', lat: 21.3658, lon: -157.9438, headingDeg: 200, berth: 'single', torpedoReachable: false },
    { id: 'honolulu', name: 'ホノルル', labelName: 'ホノルル（軽巡）', kind: 'light_cruiser', catalogKey: 'brooklyn_cl', lat: 21.3552, lon: -157.9505, headingDeg: 80, berth: 'dock', torpedoReachable: false },
    { id: 'st_louis', name: 'セントルイス', kind: 'light_cruiser', catalogKey: 'st_louis_cl', lat: 21.3578, lon: -157.9485, headingDeg: 190, berth: 'alongside', torpedoReachable: false },
    { id: 'new_orleans', name: 'ニューオーリンズ', kind: 'heavy_cruiser', catalogKey: 'neworleans_ca', lat: 21.3518, lon: -157.9479, headingDeg: 80, berth: 'shipyard', torpedoReachable: false },
    { id: 'san_francisco', name: 'サンフランシスコ', kind: 'heavy_cruiser', catalogKey: 'neworleans_ca', lat: 21.3498, lon: -157.9495, headingDeg: 80, berth: 'shipyard', torpedoReachable: false },
    // 駆逐艦は代表6隻（港内約30隻のうち史実で大破した艦と水道側の艦）。
    // カシン・ダウンズはペンシルベニアと同じ乾ドック、ショーは浮きドック。
    { id: 'cassin', name: 'カシン', kind: 'destroyer', catalogKey: 'mahan_dd', lat: 21.3494, lon: -157.9523, headingDeg: 80, berth: 'drydock', torpedoReachable: false },
    { id: 'downes', name: 'ダウンズ', kind: 'destroyer', catalogKey: 'mahan_dd', lat: 21.351, lon: -157.9523, headingDeg: 80, berth: 'drydock', torpedoReachable: false },
    { id: 'shaw', name: 'ショー', kind: 'destroyer', catalogKey: 'mahan_dd', lat: 21.3588, lon: -157.9465, headingDeg: 190, berth: 'floating_dock', torpedoReachable: false },
    { id: 'bagley', name: 'バグレイ', kind: 'destroyer', catalogKey: 'bagley_dd', lat: 21.3608, lon: -157.9475, headingDeg: 190, berth: 'nest', torpedoReachable: false },
    { id: 'patterson', name: 'パターソン', kind: 'destroyer', catalogKey: 'bagley_dd', lat: 21.3622, lon: -157.9412, headingDeg: 215, berth: 'nest', torpedoReachable: false },
    { id: 'henley', name: 'ヘンリー', kind: 'destroyer', catalogKey: 'bagley_dd', lat: 21.3565, lon: -157.9448, headingDeg: 200, berth: 'nest', torpedoReachable: false },
    // 主力艦以外も攻撃可能にする追加艦（ブラッシュアップ・2026-12-30本人が指示）。
    // 参考図の destroyers / destroyer minelayers / minesweepers 表記に対応する
    // 東入り江・中入り江・南東入り江の入れ子係留と補助艦。艦名は1941年12月7日に
    // 港内にいた実在艦で、位置は入り江ごとの模式配置（実測の係留位置ではない）。
    // 入れ子・岸壁・桟橋内側は魚雷不可、外側・単独のみ魚雷可。係留区域は
    // 監査2026-12-30で史実の入れ子（X-2/X-8/X-14・中入り江D-3等）へ寄せた。
    // 港外哨戒のウォードは入れない。病院船ソレースはC案で
    // nonTarget の表示艦として末尾へ追加した（攻撃対象外）。
    { id: 'dewey', name: 'デューイ', kind: 'destroyer', catalogKey: 'farragut_dd', lat: 21.3815, lon: -157.9497, headingDeg: 200, berth: 'nest', torpedoReachable: false },
    { id: 'phelps', name: 'フェルプス', kind: 'destroyer', catalogKey: 'porter_dd', lat: 21.3803, lon: -157.949, headingDeg: 200, berth: 'nest', torpedoReachable: false },
    { id: 'macdonough', name: 'マクドノー', kind: 'destroyer', catalogKey: 'farragut_dd', lat: 21.3791, lon: -157.9483, headingDeg: 200, berth: 'nest', torpedoReachable: false },
    { id: 'worden', name: 'ウォーデン', kind: 'destroyer', catalogKey: 'farragut_dd', lat: 21.3779, lon: -157.9476, headingDeg: 200, berth: 'nest', torpedoReachable: false },
    { id: 'hull', name: 'ハル', kind: 'destroyer', catalogKey: 'porter_dd', lat: 21.3767, lon: -157.9469, headingDeg: 200, berth: 'nest', torpedoReachable: false },
    { id: 'dobbin', name: 'ドビン', kind: 'destroyer_tender', catalogKey: 'dobbin_ad', lat: 21.3828, lon: -157.9507, headingDeg: 200, berth: 'nest', torpedoReachable: false },
    { id: 'farragut', name: 'ファラガット', kind: 'destroyer', catalogKey: 'farragut_dd', lat: 21.3805, lon: -157.9527, headingDeg: 200, berth: 'nest', torpedoReachable: false },
    { id: 'dale', name: 'デール', kind: 'destroyer', catalogKey: 'farragut_dd', lat: 21.3793, lon: -157.952, headingDeg: 200, berth: 'nest', torpedoReachable: false },
    { id: 'aylwin', name: 'エイルウィン', kind: 'destroyer', catalogKey: 'farragut_dd', lat: 21.3781, lon: -157.9513, headingDeg: 200, berth: 'nest', torpedoReachable: false },
    { id: 'monaghan', name: 'モナハン', kind: 'destroyer', catalogKey: 'farragut_dd', lat: 21.3769, lon: -157.9506, headingDeg: 200, berth: 'nest', torpedoReachable: false },
    { id: 'selfridge', name: 'セルフリッジ', kind: 'destroyer', catalogKey: 'porter_dd', lat: 21.392, lon: -157.9517, headingDeg: 200, berth: 'nest', torpedoReachable: false },
    { id: 'case', name: 'ケース', kind: 'destroyer', catalogKey: 'mahan_dd', lat: 21.3908, lon: -157.951, headingDeg: 200, berth: 'nest', torpedoReachable: false },
    { id: 'tucker', name: 'タッカー', kind: 'destroyer', catalogKey: 'mahan_dd', lat: 21.3896, lon: -157.9503, headingDeg: 200, berth: 'nest', torpedoReachable: false },
    { id: 'reid', name: 'リード', kind: 'destroyer', catalogKey: 'mahan_dd', lat: 21.3884, lon: -157.9496, headingDeg: 200, berth: 'nest', torpedoReachable: false },
    { id: 'conyngham', name: 'コニンガム', kind: 'destroyer', catalogKey: 'mahan_dd', lat: 21.3872, lon: -157.9489, headingDeg: 200, berth: 'nest', torpedoReachable: false },
    { id: 'allen', name: 'アレン', kind: 'destroyer', lat: 21.3685, lon: -157.9464, headingDeg: 200, berth: 'nest', torpedoReachable: false },
    { id: 'chew', name: 'チュー', kind: 'destroyer', catalogKey: 'wickes_dd', lat: 21.3673, lon: -157.9457, headingDeg: 200, berth: 'nest', torpedoReachable: false },
    { id: 'gamble', name: 'ギャンブル', kind: 'minelayer', catalogKey: 'gamble_dm', lat: 21.3876, lon: -157.9708, headingDeg: 190, berth: 'nest', torpedoReachable: false },
    { id: 'ramsay', name: 'ラムゼイ', kind: 'minelayer', catalogKey: 'gamble_dm', lat: 21.3912, lon: -157.9729, headingDeg: 190, berth: 'nest', torpedoReachable: false },
    { id: 'breese', name: 'ブリーズ', kind: 'minelayer', catalogKey: 'gamble_dm', lat: 21.39, lon: -157.9722, headingDeg: 190, berth: 'nest', torpedoReachable: false },
    { id: 'tracy', name: 'トレイシー', kind: 'minelayer', catalogKey: 'gamble_dm', lat: 21.352, lon: -157.9435, headingDeg: 80, berth: 'shipyard', torpedoReachable: false, aaOverride: 0.03 },
    { id: 'bobolink', name: 'ボボリンク', kind: 'minesweeper', catalogKey: 'bird_minesweeper', lat: 21.352, lon: -157.9558, headingDeg: 215, berth: 'nest', torpedoReachable: false },
    { id: 'rail', name: 'レイル', kind: 'minesweeper', catalogKey: 'bird_minesweeper', lat: 21.3508, lon: -157.9551, headingDeg: 215, berth: 'nest', torpedoReachable: false },
    { id: 'tern', name: 'ターン', kind: 'minesweeper', catalogKey: 'bird_minesweeper', lat: 21.3565, lon: -157.9499, headingDeg: 80, berth: 'nest', torpedoReachable: false },
    { id: 'narwhal', name: 'ナーウォール', kind: 'submarine', catalogKey: 'narwhal_ss', lat: 21.3615, lon: -157.9436, headingDeg: 80, berth: 'nest', torpedoReachable: false },
    { id: 'dolphin', name: 'ドルフィン', kind: 'submarine', catalogKey: 'dolphin_ss', lat: 21.3603, lon: -157.9431, headingDeg: 80, berth: 'nest', torpedoReachable: false },
    { id: 'cachalot', name: 'カシャロット', kind: 'submarine', lat: 21.3532, lon: -157.9435, headingDeg: 80, berth: 'shipyard', torpedoReachable: false },
    { id: 'tautog', name: 'トートグ', kind: 'submarine', catalogKey: 'tambor_ss', lat: 21.3579, lon: -157.9421, headingDeg: 80, berth: 'nest', torpedoReachable: false },
    // オグララはヘレナの外側に横付けし、魚雷は同艦の下を抜けてヘレナへ当たった
    { id: 'oglala', name: 'オグララ', kind: 'minelayer', catalogKey: 'oglala_cm', lat: 21.354, lon: -157.95, headingDeg: 80, berth: 'alongside', torpedoReachable: true },
    { id: 'curtiss', name: 'カーティス', kind: 'seaplane_tender', catalogKey: 'curtis_av', lat: 21.3785, lon: -157.9548, headingDeg: 200, berth: 'single', torpedoReachable: true },
    { id: 'tangier', name: 'タンジャー', kind: 'seaplane_tender', lat: 21.3685, lon: -157.9675, headingDeg: 230, berth: 'single', torpedoReachable: true },
    // ネオショーはF-4（カリフォルニアとメリーランド／オクラホマの間、
    // ガソリン桟橋。精査2026-12-31でカリフォルニア南西から移設）
    { id: 'neosho', name: 'ネオショー', kind: 'oiler', catalogKey: 'cimarron_ao', lat: 21.3607, lon: -157.9537, headingDeg: 215, berth: 'single', torpedoReachable: true },
    { id: 'medusa', name: 'メデューサ', kind: 'repair_ship', lat: 21.3773, lon: -157.955, headingDeg: 200, berth: 'nest', torpedoReachable: false },
    { id: 'rigel', name: 'ライジェル', kind: 'repair_ship', lat: 21.3528, lon: -157.9455, headingDeg: 80, berth: 'shipyard', torpedoReachable: false, aaOverride: 0.03 },
    { id: 'whitney', name: 'ホイットニー', kind: 'destroyer_tender', lat: 21.3932, lon: -157.9502, headingDeg: 200, berth: 'nest', torpedoReachable: false },
    { id: 'pelias', name: 'ペリアス', kind: 'submarine_tender', catalogKey: 'fulton_as', lat: 21.3635, lon: -157.9437, headingDeg: 80, berth: 'nest', torpedoReachable: false },
    { id: 'pyro', name: 'パイロ', labelName: 'パイロ（弾薬艦）', kind: 'auxiliary', kindLabel: '弾薬艦', lat: 21.372, lon: -157.9938, headingDeg: 190, berth: 'nest', torpedoReachable: false },
    { id: 'ramapo', name: 'ラマポ', kind: 'oiler', lat: 21.354, lon: -157.9447, headingDeg: 80, berth: 'nest', torpedoReachable: false },
    { id: 'castor', name: 'キャスター', labelName: 'キャスター（補給艦）', kind: 'auxiliary', kindLabel: '補給艦', lat: 21.3697, lon: -157.9456, headingDeg: 200, berth: 'nest', torpedoReachable: false },
    { id: 'argonne', name: 'アルゴンヌ', labelName: 'アルゴンヌ（補助艦）', kind: 'auxiliary', lat: 21.3565, lon: -157.9512, headingDeg: 80, berth: 'dock', torpedoReachable: false },
    { id: 'sacramento', name: 'サクラメント', kind: 'gunboat', catalogKey: 'sacramento_gunboat', lat: 21.3515, lon: -157.9462, headingDeg: 80, berth: 'shipyard', torpedoReachable: false },
    // 在泊艦艇C案（2026-12-31本人が確定）: 不足31隻を末尾追加して96隻。
    // 座標・泊地は試作データ ships-plan-c.json が正本。沿岸掃海艇4隻は
    // ビショップ・ポイント、サナディンは工廠側B-6の南の模式配置。
    // 追加艦は全て入れ子・岸壁・桟橋内側のため魚雷不可（魚雷可13隻のまま）。
    // ソレースは nonTarget（攻撃対象外の表示艦、対空0）、スワンは
    // マリン鉄道上（陸上）のため onMarineRailway（油膜・重油火災対象外）。
    // カタログ接続は正確に接続できる14隻だけ、未接続17隻は寄せない（監査2026-12-31で是正）。
    { id: 'schley', name: 'シュライ', kind: 'destroyer', catalogKey: 'wickes_dd', lat: 21.3496, lon: -157.9544, headingDeg: 215, berth: 'nest', torpedoReachable: false, aaOverride: 0.03 }, // ウィックス級。B-20整備中で無武装（監査2026-12-31）
    { id: 'cummings', name: 'カミングス', kind: 'destroyer', catalogKey: 'mahan_dd', lat: 21.3528, lon: -157.9402, headingDeg: 80, berth: 'shipyard', torpedoReachable: false },
    { id: 'blue', name: 'ブルー', kind: 'destroyer', catalogKey: 'bagley_dd', lat: 21.3642, lon: -157.9452, headingDeg: 200, berth: 'nest', torpedoReachable: false },
    { id: 'helm', name: 'ヘルム', kind: 'destroyer', catalogKey: 'bagley_dd', lat: 21.372, lon: -157.978, headingDeg: 270, berth: 'single', torpedoReachable: false }, // 07:26にX-7を離れ07:55西入り江水道へ転針中（監査2026-12-31。静止目標として模式配置）
    { id: 'mugford', name: 'マグフォード', kind: 'destroyer', catalogKey: 'bagley_dd', lat: 21.3515, lon: -157.9452, headingDeg: 80, berth: 'shipyard', torpedoReachable: false },
    { id: 'ralph_talbot', name: 'ラルフ・タルボット', kind: 'destroyer', catalogKey: 'bagley_dd', lat: 21.3602, lon: -157.9428, headingDeg: 200, berth: 'nest', torpedoReachable: false },
    { id: 'jarvis', name: 'ジャーヴィス', kind: 'destroyer', catalogKey: 'bagley_dd', lat: 21.35, lon: -157.9458, headingDeg: 80, berth: 'shipyard', torpedoReachable: false },
    { id: 'montgomery', name: 'モンゴメリー', kind: 'minelayer', kindLabel: '駆逐艦型敷設艦', catalogKey: 'gamble_dm', lat: 21.3888, lon: -157.9715, headingDeg: 190, berth: 'nest', torpedoReachable: false },
    { id: 'preble', name: 'プリーブル', kind: 'minelayer', kindLabel: '駆逐艦型敷設艦', catalogKey: 'gamble_dm', lat: 21.3536, lon: -157.941, headingDeg: 80, berth: 'shipyard', torpedoReachable: false, aaOverride: 0.03 },
    { id: 'sicard', name: 'シカード', kind: 'minelayer', kindLabel: '駆逐艦型敷設艦', catalogKey: 'gamble_dm', lat: 21.3544, lon: -157.9419, headingDeg: 80, berth: 'shipyard', torpedoReachable: false, aaOverride: 0.03 },
    { id: 'pruitt', name: 'プルーイット', kind: 'minelayer', kindLabel: '駆逐艦型敷設艦', catalogKey: 'gamble_dm', lat: 21.3552, lon: -157.9428, headingDeg: 80, berth: 'shipyard', torpedoReachable: false, aaOverride: 0.03 },
    { id: 'zane', name: 'ゼイン', kind: 'minelayer', kindLabel: '高速掃海艦', lat: 21.3828, lon: -157.9681, headingDeg: 190, berth: 'nest', torpedoReachable: false },
    { id: 'wasmuth', name: 'ワスムス', kind: 'minelayer', kindLabel: '高速掃海艦', lat: 21.384, lon: -157.9688, headingDeg: 190, berth: 'nest', torpedoReachable: false },
    { id: 'trever', name: 'トレヴァー', kind: 'minelayer', kindLabel: '高速掃海艦', lat: 21.3852, lon: -157.9695, headingDeg: 190, berth: 'nest', torpedoReachable: false },
    { id: 'perry', name: 'ペリー', kind: 'minelayer', kindLabel: '高速掃海艦', lat: 21.3816, lon: -157.9674, headingDeg: 190, berth: 'nest', torpedoReachable: false },
    { id: 'turkey', name: 'ターキー', kind: 'minesweeper', catalogKey: 'bird_minesweeper', lat: 21.3532, lon: -157.9565, headingDeg: 215, berth: 'nest', torpedoReachable: false },
    { id: 'grebe', name: 'グリーブ', kind: 'minesweeper', catalogKey: 'bird_minesweeper', lat: 21.3484, lon: -157.9537, headingDeg: 215, berth: 'nest', torpedoReachable: false, aaOverride: 0.03 },
    { id: 'vireo', name: 'ヴィリオ', kind: 'minesweeper', catalogKey: 'bird_minesweeper', lat: 21.3544, lon: -157.9572, headingDeg: 215, berth: 'nest', torpedoReachable: false },
    { id: 'cockatoo', name: 'カカトゥー', kind: 'minesweeper', kindLabel: '沿岸掃海艇', lat: 21.3286, lon: -157.9704, headingDeg: 180, berth: 'nest', torpedoReachable: false, aaOverride: 0.05, scoreOverride: [3, 1.5, 0.08] },
    { id: 'crossbill', name: 'クロスビル', kind: 'minesweeper', kindLabel: '沿岸掃海艇', lat: 21.3308, lon: -157.9692, headingDeg: 0, berth: 'nest', torpedoReachable: false, aaOverride: 0.05, scoreOverride: [3, 1.5, 0.08] },
    { id: 'condor', name: 'コンドル', kind: 'minesweeper', kindLabel: '沿岸掃海艇', lat: 21.3308, lon: -157.9704, headingDeg: 0, berth: 'nest', torpedoReachable: false, aaOverride: 0.05, scoreOverride: [3, 1.5, 0.08] },
    { id: 'reedbird', name: 'リードバード', kind: 'minesweeper', kindLabel: '沿岸掃海艇', lat: 21.3286, lon: -157.9692, headingDeg: 180, berth: 'nest', torpedoReachable: false, aaOverride: 0.05, scoreOverride: [3, 1.5, 0.08] },
    { id: 'avocet', name: 'アヴォセット', kind: 'seaplane_tender', kindLabel: '小型水上機母艦', lat: 21.355, lon: -157.9575, headingDeg: 215, berth: 'nest', torpedoReachable: false, aaOverride: 0.22, scoreOverride: [6, 3, 0.12] },
    { id: 'swan', name: 'スワン', kind: 'seaplane_tender', kindLabel: '小型水上機母艦', lat: 21.3475, lon: -157.9498, headingDeg: 80, berth: 'marine_railway', torpedoReachable: false, onMarineRailway: true, aaOverride: 0.22, scoreOverride: [6, 3, 0.12] },
    { id: 'hulbert', name: 'ハルバート', kind: 'seaplane_tender', kindLabel: '駆逐艦型水上機母艦', lat: 21.364, lon: -157.943, headingDeg: 80, berth: 'nest', torpedoReachable: false, aaOverride: 0.15, scoreOverride: [8, 4, 0.15] },
    { id: 'thornton', name: 'ソーントン', kind: 'seaplane_tender', kindLabel: '駆逐艦型水上機母艦', lat: 21.3652, lon: -157.9422, headingDeg: 80, berth: 'nest', torpedoReachable: false, aaOverride: 0.15, scoreOverride: [8, 4, 0.15] },
    { id: 'widgeon', name: 'ウィジョン', kind: 'auxiliary', kindLabel: '潜水艦救難艦', lat: 21.3608, lon: -157.9418, headingDeg: 80, berth: 'nest', torpedoReachable: false, aaOverride: 0.08, scoreOverride: [6, 3, 0.12] },
    { id: 'solace', name: 'ソレース', labelName: 'ソレース（対象外）', kind: 'hospital_ship', lat: 21.3745, lon: -157.9475, headingDeg: 200, berth: 'nest', torpedoReachable: false, nonTarget: true, aaOverride: 0 },
    { id: 'ontario', name: 'オンタリオ', kind: 'auxiliary', kindLabel: '曳船', lat: 21.3522, lon: -157.94, headingDeg: 80, berth: 'shipyard', torpedoReachable: false, aaOverride: 0.03, scoreOverride: [6, 3, 0.12] },
    { id: 'sanadin', name: 'サナディン', kind: 'auxiliary', kindLabel: '曳船', lat: 21.3496, lon: -157.9468, headingDeg: 80, berth: 'shipyard', torpedoReachable: false, aaOverride: 0.05, scoreOverride: [6, 3, 0.12] },
    { id: 'sumner', name: 'サムナー', kind: 'auxiliary', kindLabel: '測量艦', lat: 21.3594, lon: -157.9405, headingDeg: 80, berth: 'nest', torpedoReachable: false }
  ].map((m) => Object.freeze(m)));

  // 施設目標（第3波の主目標候補。史実では攻撃されなかった燃料・修理基盤）。
  const FACILITIES = Object.freeze([
    { id: 'oil_storage', name: '燃料タンク群', kind: 'facility', lat: 21.349, lon: -157.9437, labelPriority: 2 },
    { id: 'drydock_yard', name: '乾ドック・海軍工廠', kind: 'facility', lat: 21.349, lon: -157.9469, labelPriority: 2 },
    { id: 'submarine_base_facility', name: '潜水艦基地', kind: 'facility', lat: 21.3525, lon: -157.9385, labelPriority: 3 }
  ].map((f) => Object.freeze(f)));

  // 飛行場・施設の描画レイアウト（ステップ2・2026-12-30精密化）。
  // 駐機場・格納庫・建物群は飛行場ごとの性格を示す模式配置で、実在の
  // 建物配置図の再現ではない。機影は模式数（実機数と1対1ではない）。
  // apronSide: 滑走路方位の右側が+1、左側が-1。
  // 機影模式数は実機数の相対比に寄せた（監査2026-12-30: ホイーラー139→36、
  // ヒッカム63→24、フォード島70→21、エワ49→12。LOD簡略でも相対差が残る）。
  // extraRunwaysは1941年の複数滑走路（ホイーラー三角形・エワX字・
  // ヒッカム三角形）の描画のみ。ヒッカムは史実でも主滑走路（北東―南西
  // 7,048ft）の北西側に飛行線・格納庫列があり、3本の滑走路が三角形を
  // 形作っていた（NPSヒッカム・フィールド史跡記録）。副滑走路は
  // 4,025〜4,725ft級（約0.66〜0.78海里）で、主滑走路の北西側へ
  // 三角形の2辺として描く（南東側はキーイ礁湖の水面で描けない。
  // 1d補正でも南岸は不変のため北西側配置とした。描画のみで
  // 陸／水判定・戦闘解決には触れない）。
  const AIRFIELD_LAYOUTS = Object.freeze({
    wheeler: Object.freeze({ apronSide: -1, hangars: 5, rows: 3, cols: 12, planeScale: 1, barracks: true,
      extraRunways: Object.freeze([{ headingDeg: 8, lengthNm: 0.8, cx: 0, cy: -0.08 },
        { headingDeg: 128, lengthNm: 0.8, cx: 0, cy: -0.08 }]) }),
    hickam: Object.freeze({ apronSide: -1, hangars: 5, rows: 3, cols: 8, planeScale: 1.25, barracks: true,
      extraRunways: Object.freeze([{ headingDeg: 98, lengthNm: 0.66, cx: 0.29, cy: -0.30 },
        { headingDeg: 22, lengthNm: 0.78, cx: -0.29, cy: -0.30 }]) }),
    ewa: Object.freeze({ apronSide: 1, hangars: 3, rows: 2, cols: 6, planeScale: 0.9, barracks: false,
      extraRunways: Object.freeze([{ headingDeg: 125, lengthNm: 0.75, cx: 0, cy: 0 }]) }),
    // フォード島の水上機施設は島南西半分に集中（駐機場を短く南西へ寄せる）
    ford_island_nas: Object.freeze({ apronSide: 1, hangars: 4, rows: 3, cols: 7, planeScale: 1.2,
      barracks: false, apronCx: -0.13, apronWScale: 0.72 })
  });
  // 状態反映は真値漏れ防止のため粗い段階だけを地図へ渡す（日本側から
  // 米軍の正確な残存機数・損傷値が読めない形）。割合は1/8刻み（監査2026-12-30:
  // 1/4刻みでは1機の損傷でも1/4焼けたように見えたため細分。真値は読めない）、
  // 弾痕・炎上は0〜3個へ丸める。
  const coarseRatio = (ratio) => {
    if (!Number.isFinite(ratio) || ratio <= 0) return 0;
    if (ratio >= 0.9375) return 1;
    return Math.max(0.125, Math.round(ratio * 8) / 8);
  };
  const coarseCount3 = (ratio) => {
    if (!Number.isFinite(ratio) || ratio <= 0) return 0;
    return ratio < 0.25 ? 1 : ratio < 0.6 ? 2 : 3;
  };
  function coarseAirfieldState(field) {
    if (!field) return { burnedRatio: 0, damagedRatio: 0, airborneRatio: 0, craters: 0 };
    // 文字列数値・Infinityでも被害なしと誤読させない（監査2026-12-31）
    const num = (v) => {
      const parsed = Number(v);
      return Number.isNaN(parsed) || parsed <= 0 ? 0 : Math.min(parsed, 999);
    };
    const initial = num(field.initialParked)
      || (num(field.parked) + num(field.destroyed) + num(field.damagedAircraft)
        + num(field.scrambled));
    const ratio = (v) => (initial > 0 ? num(v) / initial : 0);
    return {
      // 破壊（焼けた機影）と損傷（灰色の機影・煙なし）と発進（機影が減る）を分ける
      burnedRatio: coarseRatio(ratio(field.destroyed)),
      damagedRatio: coarseRatio(ratio(field.damagedAircraft)),
      airborneRatio: coarseRatio(ratio(field.scrambled)),
      craters: coarseCount3(num(field.runwayDamage) / 100)
    };
  }
  function coarseFacilityState(facility) {
    if (!facility) return { burning: 0 };
    const ratio = Number.isFinite(facility.maxHp) && facility.maxHp > 0
      ? (Number.isFinite(facility.damage) ? facility.damage : 0) / facility.maxHp : 0;
    return { burning: ratio < 0.03 ? 0 : coarseCount3(ratio) };
  }

  // 艦の煙・炎・油膜も粗い段階のみ（5d）。火災・損傷の正確な値は渡さない。
  // 煙は火災主体（掃射等の軽損傷や消火後には出さない）、炎は火災時のみ、
  // 油膜は魚雷命中・浸水・大損傷時のみ。沈没・転覆艦は油膜を濃くし、
  // 火災が消えていても残り煙を一段だけ残す。脱出艦は演出なし。
  // 乾ドック内艦には水面の油膜を出さない。現在位置は損傷ドット等で
  // 既に表示されている範囲のみ添える（ネバダ出港時に煙が係留位置へ残らない）。
  function coarseShipState(ship) {
    if (!ship) return { smoke: 0, oil: 0, flame: 0 };
    const num = (v) => (Number.isFinite(v) && v > 0 ? v : 0);
    const damageRatio = Number.isFinite(ship.maxHp) && ship.maxHp > 0
      ? num(ship.damage) / ship.maxHp : num(ship.damage) / 100;
    const lost = ['sunk', 'capsized'].includes(ship.status);
    const escaped = ship.status === 'escaped';
    // 病院船（nonTarget）は煙・炎・油膜の演出を出さない。マリン鉄道上の
    // スワンは陸上のため油膜を出さない（乾ドック艦と同じ扱い。C案）
    const nonTarget = ship.nonTarget === true;
    const onRailway = ship.onMarineRailway === true
      || ship.berth === 'marine_railway';
    const fire = nonTarget ? 0 : num(ship.fire);
    let smoke = escaped || nonTarget ? 0 : coarseCount3(fire / 100);
    if (!escaped && !nonTarget && lost && smoke < 1) smoke = 1;
    const oilBase = Math.max(num(ship.flooding) / 100, damageRatio * 0.8);
    const oil = escaped || nonTarget || onRailway || ship.berth === 'drydock' ? 0
      : Math.max(oilBase < 0.08 ? 0 : coarseCount3(oilBase),
        num(ship.torpedoHits) > 0 ? 1 : 0, lost ? 2 : 0);
    // 炎も煙と同じ粗い3段階（小火災・大火災・全艦炎上。火災ビジュアル改善）
    const out = { smoke: Math.min(3, smoke), oil: Math.min(3, oil),
      flame: escaped || nonTarget ? 0 : coarseCount3(fire / 100), departed: escaped ? 1 : 0,
      // 出港中かどうかは戦況報告で既に知らされる粗い情報。艦首方位も
      // 艦影の向きとして見える範囲だけを渡す（正確な損傷値は渡さない）
      underway: ship.status === 'sortieing' ? 1 : 0,
      // 戦闘不能（沈没・転覆・使用不能）は粗い1bitだけ渡す（△印を消す用）
      combatDisabled: ['sunk', 'capsized', 'disabled'].includes(ship.status) ? 1 : 0 };
    if (Number.isFinite(ship.lat) && Number.isFinite(ship.lon)) {
      out.lat = ship.lat; out.lon = ship.lon;
    }
    if (Number.isFinite(ship.headingDeg)) {
      out.headingDeg = ((ship.headingDeg % 360) + 360) % 360;
    }
    return out;
  }

  // 対空砲火の粗い段階（5d）。攻撃解決はターン内で完結し中隊に
  // 'attacking' 状態は無いため、そのターンに攻撃する進入中中隊と
  // 直前ターンに攻撃した中隊の数で決める。即応度で上限を抑える。
  // 07:45の接近ターン・波間・終了後は0（最初の攻撃ターンから出る）。
  function coarseAaLevel(input) {
    if (!input || input.phase !== 'air' || input.finished
      || !Number.isFinite(input.turn) || !Array.isArray(input.units)) return 0;
    const active = input.units.filter((u) => u && (
      (u.status === 'approaching' && u.attackTurn === input.turn)
      || (!input.aaSilencedPrevious && u.ordnanceUsed === true
        && u.attackTurn === input.turn - 1))).length;
    if (active === 0) return 0;
    const aaFactor = Number.isFinite(input.aaFactor)
      ? Math.max(0, Math.min(1, input.aaFactor)) : 0;
    const byReadiness = aaFactor < 0.2 ? 1 : aaFactor < 0.5 ? 2 : 3;
    const byActive = active <= 1 ? 1 : active <= 3 ? 2 : 3;
    return Math.min(byReadiness, byActive);
  }
  // 時刻の光（5d）: 1941-12-07 ハワイ時間(UTC-10:30)ホノルルの概算。
  // 市民薄明開始約06:02・日の出約06:26・太陽方位は東南東約114度から南へ回る。
  // dimは全面の薄暗さ、warmは太陽側の暖色の濃さ（どちらも薄く・ラベル可読域）。
  const LIGHT_ANCHORS = Object.freeze([
    [360, -6.5, 112, 0.16, 0.04], [390, -0.1, 114, 0.085, 0.15],
    [465, 15.3, 122, 0.02, 0.09], [475, 17.3, 124, 0.013, 0.08],
    [530, 27.0, 132, 0.004, 0.045], [600, 38.2, 146, 0, 0.022],
    [780, 43.2, 201, 0, 0.01]
  ]);
  function lightAtMinute(minute) {
    const m = minute === Infinity ? LIGHT_ANCHORS[LIGHT_ANCHORS.length - 1][0]
      : minute === -Infinity ? LIGHT_ANCHORS[0][0]
        : Number.isFinite(minute)
          ? Math.max(LIGHT_ANCHORS[0][0],
            Math.min(LIGHT_ANCHORS[LIGHT_ANCHORS.length - 1][0], minute))
          : 465;
    let i = 0;
    while (i < LIGHT_ANCHORS.length - 2 && m > LIGHT_ANCHORS[i + 1][0]) i++;
    const a = LIGHT_ANCHORS[i]; const b = LIGHT_ANCHORS[i + 1];
    const t = b[0] > a[0] ? (m - a[0]) / (b[0] - a[0]) : 0;
    const mix = (j) => a[j] + (b[j] - a[j]) * t;
    return { minute: m, elevationDeg: mix(1), azimuthDeg: mix(2),
      dim: mix(3), warm: mix(4) };
  }

  // マップ外の飛行場目標（実座標は表示範囲外。地図には方向ラベルだけ出す）。
  // カネオヘはPBY 36機、ベローズ・ハレイワはホイーラーからの派遣分。
  const OFF_MAP_AIRFIELDS = Object.freeze([
    { id: 'kaneohe', name: 'カネオヘ湾海軍航空基地（マップ外）', chipName: 'カネオヘ湾', service: 'USN', lat: 21.451, lon: -157.768, edge: 'east' },
    { id: 'bellows', name: 'ベローズ陸軍補助飛行場（マップ外）', chipName: 'ベローズ（補助）', service: 'USAAF', lat: 21.358, lon: -157.712, edge: 'east' },
    { id: 'haleiwa', name: 'ハレイワ陸軍補助飛行場（マップ外）', chipName: 'ハレイワ（補助）', service: 'USAAF', lat: 21.592, lon: -158.103, edge: 'northwest' }
  ].map((a) => Object.freeze(a)));

  const FEATURES = Object.freeze([
    { id: 'pearl_harbor', name: '真珠湾', kind: 'harbor', lat: 21.345, lon: -157.963, labelPriority: 0 },
    { id: 'battleship_row', name: 'バトルシップ・ロウ', kind: 'mooring_area', lat: 21.362, lon: -157.9455, labelPriority: 2 },
    { id: 'carrier_row', name: 'キャリア・ロウ', kind: 'mooring_area', lat: 21.3695, lon: -157.9685, labelPriority: 2 },
    { id: 'west_loch', name: '西入り江', kind: 'loch', lat: 21.395, lon: -158.0004, labelPriority: 2 },
    { id: 'middle_loch', name: '中入り江', kind: 'loch', lat: 21.392, lon: -157.9737, labelPriority: 2 },
    { id: 'east_loch', name: '東入り江', kind: 'loch', lat: 21.39, lon: -157.9452, labelPriority: 2 },
    { id: 'southeast_loch', name: '南東入り江', kind: 'loch', lat: 21.3565, lon: -157.9361, labelPriority: 2 },
    { id: 'dock_1010', name: '1010ドック桟橋', kind: 'dock', lat: 21.3525, lon: -157.9535, labelPriority: 2 },
    { id: 'harbor_entrance', name: '真珠湾口', kind: 'channel', lat: 21.323, lon: -157.968, labelPriority: 2 },
    { id: 'honolulu_city', name: 'ホノルル', kind: 'city', lat: 21.310, lon: -157.858, labelPriority: 1 },
    { id: 'pearl_city', name: 'パールシティ', kind: 'city', lat: 21.4, lon: -157.9602, labelPriority: 3 },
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
  // セーフエリア（横画面のノッチ等）。UI側が drawMap / layoutLabels の
  // opts.safeInsets {left,right,bottom} で渡す。無い場合は0扱いで従来どおり。
  // 改竄値（NaN・負数・巨大値）でも描画が落ちたり画面外へ逃げたりしない
  // よう、有限でない値・負数は0、左右は120px・下は80px（画面の3割）で切る。
  function normalizeSafeInsets(safeInsets, w, h) {
    const src = safeInsets && typeof safeInsets === 'object' ? safeInsets : {};
    const width = Number.isFinite(w) && w > 0 ? w : 0;
    const height = Number.isFinite(h) && h > 0 ? h : 0;
    const cap = (value, limit) => (Number.isFinite(value)
      ? Math.max(0, Math.min(limit, value)) : 0);
    return {
      left: cap(src.left, Math.min(120, width * 0.3)),
      right: cap(src.right, Math.min(120, width * 0.3)),
      bottom: cap(src.bottom, Math.min(80, height * 0.3))
    };
  }
  // ネバダの出港航路（シナリオ側のウェイポイントと同値。表示専用で
  // 戦闘解決には使わない）。出港中の艦首方位を航路方向へ合わせるために持つ。
  const NEVADA_SORTIE_ROUTE = Object.freeze([
    [21.358, -157.9535], [21.352, -157.958], [21.348, -157.963],
    [21.330, -157.972], [21.315, -157.976], [21.300, -157.977]
  ].map((p) => Object.freeze(p)));
  const bearingDeg = (aLat, aLon, bLat, bLon) => {
    const east = (bLon - aLon) * Math.cos((((aLat + bLat) / 2) * Math.PI) / 180);
    const north = bLat - aLat;
    return ((Math.atan2(east, north) * 180) / Math.PI + 360) % 360;
  };
  // 現在位置に最も近い航路区間の方向（座礁で航路脇へ寄っても航路の向きを保つ）
  function sortieRouteHeadingDeg(mooring, lat, lon) {
    const points = [[mooring.lat, mooring.lon], ...NEVADA_SORTIE_ROUTE];
    const toNm = ([pLat, pLon]) => ({
      x: (pLon - mooring.lon) * 60 * COS_CENTER_LAT,
      y: (pLat - mooring.lat) * 60
    });
    const here = toNm([lat, lon]);
    let best = null;
    for (let i = 0; i < points.length - 1; i++) {
      const a = toNm(points[i]); const b = toNm(points[i + 1]);
      const dx = b.x - a.x; const dy = b.y - a.y;
      const len2 = dx * dx + dy * dy;
      const t = len2 > 0
        ? Math.max(0, Math.min(1, ((here.x - a.x) * dx + (here.y - a.y) * dy) / len2))
        : 0;
      const dist = Math.hypot(here.x - (a.x + dx * t), here.y - (a.y + dy * t));
      if (!best || dist < best.dist) {
        best = { dist, headingDeg: bearingDeg(
          points[i][0], points[i][1], points[i + 1][0], points[i + 1][1]) };
      }
    }
    return best ? best.headingDeg : mooring.headingDeg;
  }
  // 艦の表示状態の正本。shipStates の現在位置（lat/lon）を艦影・艦名
  // ラベル・ラベル障害物・当たり判定・煙/油膜/炎まで一貫して使うための
  // 集約で、係留位置に残る表示を作らない。範囲外・非有限の現在位置は
  // 係留位置へ倒す。離岸済み（departed）は呼び出し側で非表示にする。
  // 係留位置から実際に動いた出港可能艦は艦首方位を航路方向へ合わせる
  // （係留方位215度のまま南下すると航路と大きくずれるため。係留中・
  // 出港命令直後でまだ動いていない艦は従来どおり係留方位）。
  function shipDisplayState(mooring, shipState) {
    if (!mooring) return null;
    const st = shipState && typeof shipState === 'object' ? shipState : null;
    let lat = mooring.lat; let lon = mooring.lon;
    if (st && Number.isFinite(st.lat) && Number.isFinite(st.lon)
      && st.lat >= BOUNDS.minLat - 0.1 && st.lat <= BOUNDS.maxLat + 0.1
      && st.lon >= BOUNDS.minLon - 0.1 && st.lon <= BOUNDS.maxLon + 0.1) {
      lat = st.lat; lon = st.lon;
    }
    const movedNm = distanceNm(mooring.lat, mooring.lon, lat, lon);
    let headingDeg = st && Number.isFinite(st.headingDeg)
      ? ((st.headingDeg % 360) + 360) % 360 : mooring.headingDeg;
    const underway = Boolean(st && (st.underway || st.status === 'sortieing'));
    if (mooring.canAttemptSortie && movedNm > 0.03) {
      headingDeg = sortieRouteHeadingDeg(mooring, lat, lon);
    }
    return { lat, lon, headingDeg, movedNm, underway,
      departed: Boolean(st && st.departed),
      combatDisabled: Boolean(st && st.combatDisabled) };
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
  // パン制限（UI改善項目11）: 地図範囲の矩形が画面と一定量以上重なる
  // 範囲へoffsetをclampし、地図を画面外へ完全に飛ばせない形にする。
  // 初期表示（initialPhase付き）は中心維持の対象のためそのまま返す。
  const VIEW_MIN_OVERLAP_PX = 64;
  function clampView(view, w, h) {
    const v = resolveView(view, w, h);
    if (!v || v.initialPhase || !Number.isFinite(w) || !Number.isFinite(h)
      || w <= 0 || h <= 0) return v;
    const scale = viewScale(v);
    const base = { scale, offsetX: 0, offsetY: 0 };
    const nw = geoToPixel(BOUNDS.maxLat, BOUNDS.minLon, w, h, base);
    const se = geoToPixel(BOUNDS.minLat, BOUNDS.maxLon, w, h, base);
    const overlapX = Math.min(VIEW_MIN_OVERLAP_PX, w / 2);
    const overlapY = Math.min(VIEW_MIN_OVERLAP_PX, h / 2);
    return {
      scale,
      offsetX: clamp(Number.isFinite(v.offsetX) ? v.offsetX : 0,
        overlapX - se.x, w - overlapX - nw.x),
      offsetY: clamp(Number.isFinite(v.offsetY) ? v.offsetY : 0,
        overlapY - se.y, h - overlapY - nw.y)
    };
  }
  // アンカー固定ズーム（ピンチ／ホイール・2026-12-31）: アンカー点
  // （ピンチ中点／カーソル位置）の地理座標を保ったまま拡縮する。
  // 投影は画面中心基準のため、アンカーの中心からのずれとoffsetを
  // 倍率比で換算する。倍率限界0.50／16.00とパン制限（clampView）は
  // 既存どおりで、限界・端ではアンカー固定より制限を優先する。
  function zoomViewAt(view, w, h, factor, anchorX, anchorY) {
    const v = resolveView(view, w, h);
    const oldScale = viewScale(v);
    // 異常factor（0・負・非有限）は無操作、積の溢れは上限へ寄せる
    // （監査2026-12-31。clampの非有限フォールバックで下限へ飛ばない）
    const safeFactor = Number.isFinite(factor) && factor > 0 ? factor : 1;
    const scaled = oldScale * safeFactor;
    const newScale = scaled === Infinity ? 16 : clamp(scaled, 0.5, 16);
    const ratio = newScale / oldScale;
    const width = Number.isFinite(w) && w > 0 ? w : 900;
    const height = Number.isFinite(h) && h > 0 ? h : 640;
    const ax = Number.isFinite(anchorX) ? anchorX : width / 2;
    const ay = Number.isFinite(anchorY) ? anchorY : height / 2;
    const offsetX = Number.isFinite(v.offsetX) ? v.offsetX : 0;
    const offsetY = Number.isFinite(v.offsetY) ? v.offsetY : 0;
    return clampView({
      scale: newScale,
      offsetX: (ax - width / 2) - ((ax - width / 2) - offsetX) * ratio,
      offsetY: (ay - height / 2) - ((ay - height / 2) - offsetY) * ratio
    }, w, h);
  }
  // 中心固定ズーム（UI改善項目11）: アンカーを画面中心に置いた
  // zoomViewAt と同じで、表示中心の地理座標が保たれる（offset不変だと
  // 中心が地図中心へ引き戻されて対象が逃げる）。
  function zoomView(view, w, h, factor) {
    return zoomViewAt(view, w, h, factor,
      (Number.isFinite(w) && w > 0 ? w : 900) / 2,
      (Number.isFinite(h) && h > 0 ? h : 640) / 2);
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
  // options: {showMoorings, showAirfields, departedShipIds, shipStates}。
  // shipStates を渡すと出港中の艦（ネバダ）は現在位置・艦首方位で判定し、
  // 係留位置の当たり判定を残さない。離岸済み艦はどちらで渡されても外す。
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
      // 艦は現在位置・艦首方位で判定する（出港中のネバダを係留位置で拾わない）
      const shipDisplay = a.anchorKind === 'mooring'
        ? shipDisplayState(a, opts.shipStates ? opts.shipStates[a.id] : null)
        : null;
      // 離岸済み艦（ネオショー）は係留位置の当たり判定を残さない
      if (a.anchorKind === 'mooring' && ((Array.isArray(opts.departedShipIds)
        && opts.departedShipIds.includes(a.id))
        || (shipDisplay && shipDisplay.departed))) continue;
      if (a.anchorKind === 'airfield' && opts.showAirfields === false) continue;
      const anchorLat = shipDisplay ? shipDisplay.lat : a.lat;
      const anchorLon = shipDisplay ? shipDisplay.lon : a.lon;
      const p = geoToPixel(anchorLat, anchorLon, w, h, view);
      // 艦影・滑走路は描画形状（線分）までの距離で判定し、艦首・滑走路端の
      // クリックが隣の艦・地点へ吸われないようにする
      let d = Math.hypot(p.x - x, p.y - y);
      if (a.anchorKind === 'mooring') {
        d = segmentDistancePx(x, y, p.x, p.y, shipDisplay.headingDeg,
          (clamp(0.16 * p.pxPerNm, 8, 64) * shipKindScale(a.kind)) / 2);
      } else if (a.anchorKind === 'airfield' || a.anchorKind === 'facility') {
        // 描画が広がった分、駐機場・施設の描画範囲も拾えるようにする
        // （監査2026-12-30。アンカー・戦闘解決は不変）
        const heading = a.anchorKind === 'airfield' ? a.runwayHeadingDeg
          : (a.id === 'submarine_base_facility' ? 35 : 80);
        const geo = pixelToGeo(x, y, w, h, view);
        const east = (geo.lon - a.lon) * 60 * COS_CENTER_LAT;
        const north = (geo.lat - a.lat) * 60;
        const rad = (heading * Math.PI) / 180;
        const lx = east * Math.sin(rad) + north * Math.cos(rad);
        const ly = east * Math.cos(rad) - north * Math.sin(rad);
        const rectDist = (cx, cy, rw, rh) => Math.hypot(
          Math.max(0, Math.abs(lx - cx) - rw / 2),
          Math.max(0, Math.abs(ly - cy) - rh / 2)) * p.pxPerNm;
        if (a.anchorKind === 'airfield') {
          const layout = AIRFIELD_LAYOUTS[a.id] || {};
          const apronW = Math.min(a.runwayNm, 0.95) * 0.82 * (layout.apronWScale || 1);
          const apronH = a.id === 'ford_island_nas' ? 0.13 : 0.16;
          d = Math.min(
            segmentDistancePx(x, y, p.x, p.y, a.runwayHeadingDeg,
              Math.max(7, (a.runwayNm * p.pxPerNm) / 2)),
            rectDist(layout.apronCx || 0,
              (layout.apronSide || 1) * (0.055 + apronH / 2), apronW, apronH + 0.11));
        } else {
          const bounds = a.id === 'oil_storage' ? [0.03, 0.03, 0.25, 0.17]
            : a.id === 'drydock_yard' ? [0, 0.08, 0.45, 0.3] : [-0.01, 0, 0.32, 0.38];
          d = Math.min(d, rectDist(bounds[0], bounds[1], bounds[2], bounds[3]));
        }
      }
      if (d <= radius && (!best || rank(a) < rank(best)
        || (rank(a) === rank(best) && d < best.distancePx))) {
        // 返す座標・方位も現在位置に合わせ、呼び出し側が係留位置へ戻らない形にする
        best = { ...a, lat: anchorLat, lon: anchorLon,
          ...(shipDisplay ? { headingDeg: shipDisplay.headingDeg } : {}),
          distancePx: d, x: p.x, y: p.y };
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
  // 局所座標（x=方位方向、y=方位の右側、海里）→緯度経度
  function localGeo(lat, lon, headingDeg, xNm, yNm) {
    const rad = (headingDeg * Math.PI) / 180;
    const east = xNm * Math.sin(rad) + yNm * Math.cos(rad);
    const north = xNm * Math.cos(rad) - yNm * Math.sin(rad);
    return [lat + north / 60, lon + east / (60 * COS_CENTER_LAT)];
  }
  // 局所矩形（中心cx,cy・幅wNm・高さhNm）を地理座標経由で描く（施設用）
  function localRect(ctx, w, h, view, lat, lon, headingDeg, cx, cy, wNm, hNm, fill, stroke) {
    ctx.beginPath();
    [[-wNm / 2, -hNm / 2], [wNm / 2, -hNm / 2], [wNm / 2, hNm / 2], [-wNm / 2, hNm / 2]]
      .forEach(([dx, dy], i) => {
        const [gLat, gLon] = localGeo(lat, lon, headingDeg, cx + dx, cy + dy);
        const p = geoToPixel(gLat, gLon, w, h, view);
        if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      });
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 0.8; ctx.stroke(); }
  }
  // LOD 4段階（ディテールアップ5a〜5c）: 〜28簡略、28〜70水深・航路・
  // 街路・鉄道、70〜140艦の甲板・機種シルエット・施設細部、140〜砲塔・
  // 対空砲座・係船柱などの最細部。初期表示の読みやすさは変えない。
  const lodDetail = (pxPerNm) => (pxPerNm >= 140 ? 3 : pxPerNm >= 70 ? 2
    : pxPerNm >= 28 ? 1 : 0);

  // 状態値の正規化（Infinityは最大側へ倒す。描画側でも粗化を強制し、
  // 生の割合が渡されても1/8刻みより細かく読めない形にする。監査2026-12-30）
  const clampState = (v, lo, hi) => (Number.isFinite(v)
    ? Math.max(lo, Math.min(hi, v)) : (v === Infinity ? hi : lo));
  const coarseDrawRatio = (v) => coarseRatio(clampState(v, 0, 1));
  // count個をtotal個へ均等に散らす決定的配分（先頭行への集中を避ける）
  const spreadPick = (idx, count, total) => count > 0 && total > 0
    && Math.floor(((idx + 1) * count) / total) > Math.floor((idx * count) / total);

  // 飛行場描画（ステップ2）: 駐機場・誘導路・滑走路・格納庫・兵舎・
  // 密集駐機の機影・水上機斜路。stateは粗い段階のみ。
  function drawAirfield(ctx, w, h, view, af, opts) {
    const p = geoToPixel(af.lat, af.lon, w, h, view);
    const px = p.pxPerNm;
    const detail = lodDetail(px);
    const layout = AIRFIELD_LAYOUTS[af.id]
      || { apronSide: 1, hangars: 2, rows: 2, cols: 8, planeScale: 1, barracks: false };
    const side = layout.apronSide;
    const rn = af.runwayNm;
    const apronCx = layout.apronCx || 0;
    const apronW = Math.min(rn, 0.95) * 0.82 * (layout.apronWScale || 1);
    const apronH = af.id === 'ford_island_nas' ? 0.13 : 0.16;
    const state = (opts.airfieldStates && opts.airfieldStates[af.id]) || {};
    const burnedRatio = coarseDrawRatio(state.burnedRatio);
    const damagedRatio = coarseDrawRatio(state.damagedRatio);
    const airborneRatio = coarseDrawRatio(state.airborneRatio);
    const craters = Math.round(clampState(state.craters, 0, 3));
    const rad = ((af.runwayHeadingDeg - 90) * Math.PI) / 180;
    const smoke = [];
    // 副滑走路（ホイーラー三角形・エワX字。描画のみ）
    if (layout.extraRunways) {
      ctx.save();
      ctx.strokeStyle = '#3d454e';
      ctx.lineCap = 'butt';
      for (const extra of layout.extraRunways) {
        const [cLat, cLon] = localGeo(af.lat, af.lon, af.runwayHeadingDeg, extra.cx, extra.cy);
        const [aLat, aLon] = localGeo(cLat, cLon, extra.headingDeg, -extra.lengthNm / 2, 0);
        const [bLat, bLon] = localGeo(cLat, cLon, extra.headingDeg, extra.lengthNm / 2, 0);
        const pa = geoToPixel(aLat, aLon, w, h, view);
        const pb = geoToPixel(bLat, bLon, w, h, view);
        ctx.lineWidth = clamp(0.032 * px, 2.5, 12);
        ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
      }
      ctx.restore();
    }
    ctx.save();
    ctx.translate(p.x, p.y); ctx.rotate(rad);
    const rectNm = (cx, cy, wNm, hNm, fill, stroke) => {
      ctx.beginPath();
      ctx.rect((cx - wNm / 2) * px, (cy - hNm / 2) * px, wNm * px, hNm * px);
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 0.8; ctx.stroke(); }
    };
    // 駐機場（コンクリート）
    rectNm(apronCx, side * (0.055 + apronH / 2), apronW, apronH,
      'rgba(122,134,140,0.85)',
      opts.selectedId === af.id ? '#ffd166' : 'rgba(30,40,46,0.65)');
    if (detail >= 2) {
      // 細部: 駐機場の区画線
      ctx.save();
      ctx.strokeStyle = 'rgba(220,228,236,0.28)'; ctx.lineWidth = 1; // コンクリート目地（駐機スポット線にしない。監査2026-12-30）
      for (let i = 1; i < 4; i++) {
        const cx = apronCx - apronW / 2 + (apronW * i) / 4;
        ctx.beginPath();
        ctx.moveTo(cx * px, side * 0.06 * px);
        ctx.lineTo(cx * px, side * (0.05 + apronH) * px);
        ctx.stroke();
      }
      ctx.restore();
    }
    // 平行誘導路＋連絡誘導路
    if (detail >= 1) {
      rectNm(apronCx, side * 0.045, apronW * 1.05, 0.018, 'rgba(96,108,112,0.9)');
      for (const cx of [-apronW * 0.32, 0, apronW * 0.32]) {
        rectNm(apronCx + cx, side * 0.028, 0.016, 0.055, 'rgba(96,108,112,0.9)');
      }
    }
    // 滑走路（舗装＋中心線＋滑走路端標示）。幅は初期表示で読めるよう誇張し上限を設ける
    const halfPx = Math.max(7, (rn * px) / 2);
    const rwWidth = clamp(0.038 * px, 2.5, 15);
    ctx.fillStyle = '#343c44';
    ctx.fillRect(-halfPx, -rwWidth / 2, halfPx * 2, rwWidth);
    ctx.strokeStyle = opts.selectedId === af.id ? '#ffd166' : 'rgba(10,20,30,0.8)';
    ctx.lineWidth = opts.selectedId === af.id ? 1.6 : 0.8;
    ctx.strokeRect(-halfPx, -rwWidth / 2, halfPx * 2, rwWidth);
    ctx.save();
    ctx.strokeStyle = opts.selectedId === af.id ? '#ffd166' : '#d7dee6';
    ctx.lineWidth = Math.max(1, rwWidth * 0.14);
    if (detail >= 1 && ctx.setLineDash) ctx.setLineDash([6, 5]);
    ctx.beginPath(); ctx.moveTo(-halfPx, 0); ctx.lineTo(halfPx, 0); ctx.stroke();
    ctx.restore();
    if (detail >= 1) {
      ctx.fillStyle = '#ebf0f5';
      for (const ex of [-rn / 2 + 0.02, rn / 2 - 0.02]) {
        for (const off of [-0.012, 0, 0.012]) {
          ctx.fillRect((ex - 0.015) * px, off * px - Math.max(0.7, rwWidth * 0.08),
            0.03 * px, Math.max(1.4, rwWidth * 0.16));
        }
      }
    }
    // 接地帯標示は戦後の計器滑走路標示のため描かない（監査2026-12-30。
    // 1941年は滑走路端の白帯程度に留める）
    // 格納庫列（駐機場の奥側、屋根線付き）
    const hangarW = (apronW * 0.72) / layout.hangars;
    for (let i = 0; i < layout.hangars; i++) {
      const cx = apronCx - apronW * 0.36 + hangarW * (i + 0.5);
      const cy = side * (0.055 + apronH - 0.028);
      rectNm(cx, cy, hangarW * 0.82, 0.05, 'rgba(146,102,84,0.94)', 'rgba(40,30,24,0.85)');
      ctx.strokeStyle = '#ac8068';
      ctx.lineWidth = Math.max(1, 0.008 * px);
      ctx.beginPath();
      ctx.moveTo((cx - hangarW * 0.41) * px, cy * px);
      ctx.lineTo((cx + hangarW * 0.41) * px, cy * px);
      ctx.stroke();
      if (detail >= 2) {
        // 細部: 格納庫の扉の分割線（最細部では扉を3分割し屋根の棟も出す）
        const doorDivs = detail >= 3 ? [-0.27, 0, 0.27] : [0];
        ctx.beginPath();
        for (const fx of doorDivs) {
          // 扉は駐機場側の面だけ（屋根を横切る区画線にしない。監査2026-12-30）
          ctx.moveTo((cx + hangarW * fx) * px, (cy - side * 0.025) * px);
          ctx.lineTo((cx + hangarW * fx) * px, cy * px);
        }
        ctx.stroke();
      }
    }
    // 兵舎（ホイーラー・ヒッカム。史実は単一の大建造物）
    if (layout.barracks && detail >= 1) {
      rectNm(apronCx, side * (0.055 + apronH + 0.028), apronW * 0.62, 0.03,
        'rgba(150,112,92,0.88)', 'rgba(40,30,24,0.8)');
      if (detail >= 2) {
        ctx.save();
        ctx.strokeStyle = 'rgba(40,30,24,0.7)'; ctx.lineWidth = 1;
        for (let i = 1; i < 6; i++) {
          const cx = apronCx - apronW * 0.31 + (apronW * 0.62 * i) / 6;
          ctx.beginPath();
          ctx.moveTo(cx * px, side * (0.055 + apronH + 0.013) * px);
          ctx.lineTo(cx * px, side * (0.055 + apronH + 0.043) * px);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
    // 密集駐機の機影列（模式数。破壊・損傷・発進を粗く・均等に散らして反映）
    let rows = layout.rows; let cols = layout.cols;
    if (detail === 0) { rows = Math.max(1, rows - 1); cols = Math.max(3, Math.floor(cols / 2)); }
    const total = rows * cols;
    const kinds = new Array(total).fill('ok');
    const assign = (count, kind) => {
      const free = kinds.map((k, i) => (k === 'ok' ? i : -1)).filter((i) => i >= 0);
      free.forEach((pos, i) => { if (spreadPick(i, count, free.length)) kinds[pos] = kind; });
    };
    assign(Math.round(total * airborneRatio), 'airborne');
    assign(Math.round(total * burnedRatio), 'burned');
    assign(Math.round(total * damagedRatio), 'damaged');
    // 最小サイズは初期表示で駐機場を越えない値（監査2026-12-30）
    const planeSize = clamp(0.02 * px, 1.4, 14) * layout.planeScale;
    let idx = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const kind = kinds[idx++];
        if (kind === 'airborne') continue;
        const cx = apronCx - apronW * 0.4
          + (cols > 1 ? (apronW * 0.8 * c) / (cols - 1) : apronW * 0.4);
        const cy = side * (0.085 + r * 0.038);
        const x = cx * px; const y = cy * px;
        const s = planeSize;
        // 上面シルエット（機首は方位の右側。主翼・尾翼・胴体）
        ctx.fillStyle = kind === 'burned' ? '#282c30'
          : kind === 'damaged' ? '#9a8a6a' : '#d8e2ec';
        const poly = (pts) => {
          ctx.beginPath();
          pts.forEach(([u, v], i) => {
            if (i === 0) ctx.moveTo(x + v, y + u); else ctx.lineTo(x + v, y + u);
          });
          ctx.closePath(); ctx.fill();
        };
        poly([[s * 0.18, -s], [s * 0.42, -s], [s * 0.42, s], [s * 0.18, s]]);
        poly([[-s * 0.85, -s * 0.42], [-s * 0.62, -s * 0.42], [-s * 0.62, s * 0.42], [-s * 0.85, s * 0.42]]);
        poly([[s, 0], [s * 0.2, s * 0.2], [-s * 0.9, s * 0.14], [-s * 0.9, -s * 0.14], [s * 0.2, -s * 0.2]]);
        if (detail >= 2 && s >= 1.8) {
          // 機種シルエット（5c。模式数で実機数と1対1ではない）:
          // ホイーラー=P-40中心、ヒッカム=B-17/B-18、フォード島=PBY、エワ=海兵隊機
          ctx.save();
          ctx.fillStyle = kind === 'burned' ? '#3a3f44' : 'rgba(40,60,80,0.85)';
          const dot = (u, v, r) => {
            ctx.beginPath(); ctx.arc(x + v, y + u, r, 0, Math.PI * 2); ctx.fill();
          };
          // 機種の混成（監査2026-12-30）: ヒッカムはB-17約1/5・残り双発B-18等、
          // フォード島はPBY約半数・残り実用機。模式数のまま割合だけ史実へ寄せる
          const planeIdx = idx - 1;
          if (af.id === 'hickam' && planeIdx % 5 === 0) {
            // 4発重爆: 主翼上の発動機4基
            for (const v of [-s * 0.72, -s * 0.3, s * 0.3, s * 0.72]) dot(s * 0.3, v, s * 0.13);
          } else if (af.id === 'hickam') {
            // 双発爆撃機: 発動機2基
            dot(s * 0.3, -s * 0.38, s * 0.13); dot(s * 0.3, s * 0.38, s * 0.13);
          } else if (af.id === 'ford_island_nas' && planeIdx % 2 === 0) {
            // PBY: 高翼＋艇体＋両翼の発動機
            dot(s * 0.3, -s * 0.38, s * 0.13); dot(s * 0.3, s * 0.38, s * 0.13);
            ctx.beginPath();
            if (typeof ctx.ellipse === 'function') {
              ctx.ellipse(x, y + s * 0.05, s * 0.16, s * 0.85, 0, 0, Math.PI * 2);
            } else ctx.arc(x, y, s * 0.2, 0, Math.PI * 2);
            ctx.fill();
          } else {
            // 単発戦闘機: 機首の発動機と風防
            dot(s * 0.72, 0, s * 0.15); dot(s * 0.05, 0, s * 0.12);
          }
          ctx.restore();
        }
        if (kind === 'burned' && detail >= 1) {
          smoke.push([p.x + x * Math.cos(rad) - y * Math.sin(rad),
            p.y + x * Math.sin(rad) + y * Math.cos(rad)]);
        }
      }
    }
    // 滑走路の弾痕（粗い個数のみ）
    const craterPos = [[-0.3, 0], [0.05, 0.01], [0.32, -0.01]];
    for (let i = 0; i < craters; i++) {
      const [fx, fy] = craterPos[i];
      const r = Math.max(2.5, 0.02 * px);
      ctx.beginPath();
      ctx.ellipse(fx * rn * px, fy * px, r, r * 0.6, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(25,25,28,0.92)'; ctx.fill();
      ctx.strokeStyle = 'rgba(200,180,150,0.8)'; ctx.lineWidth = 0.8; ctx.stroke();
    }
    // フォード島の水上機斜路（島南端から南西の水面へ。監査2026-12-30で
    // 水面に届く向き・長さへ是正。東岸はバトルシップ・ロウのため出さない）
    if (af.id === 'ford_island_nas' && detail >= 1) {
      ctx.strokeStyle = 'rgba(150,162,168,0.95)';
      ctx.lineWidth = Math.max(2, 0.02 * px);
      for (const cy of [0.02, 0.08, 0.14]) {
        ctx.beginPath();
        ctx.moveTo(-0.32 * px, cy * px);
        ctx.lineTo(-0.68 * px, (cy + 0.02) * px);
        ctx.stroke();
        if (detail >= 2) {
          // 水上機の係留ブイ（斜路の先の水面）
          ctx.save();
          ctx.beginPath(); ctx.arc(-0.78 * px, (cy + 0.03) * px,
            Math.max(1.6, 0.012 * px), 0, Math.PI * 2);
          ctx.fillStyle = '#e8e4da'; ctx.fill(); // 係留ブイは白（黄色特殊標識は現代IALA。監査2026-12-30）
          ctx.strokeStyle = 'rgba(40,30,10,0.8)'; ctx.lineWidth = 0.8; ctx.stroke();
          ctx.restore();
        }
      }
    }
    ctx.restore();
    // 炎のみ（煙は5dの南西へ流れるプルームへ一本化。監査2026-12-30）
    for (const [x, y] of smoke) {
      ctx.save();
      ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,140,60,0.88)'; ctx.fill();
      ctx.restore();
    }
    // ラベルはステップ3の決定的配置（layoutLabels）でまとめて描く
  }

  // 施設描画（ステップ2）: 燃料タンク群・乾ドック／工廠・潜水艦基地。
  // stateは粗い炎上基数のみ（facilityStates[id].burning、全3施設）。
  // phase='base'は構造物（係留艦より前に描き、艦を隠さない）、
  // phase='overlay'は選択枠・ラベル（係留艦より後）。
  function drawFacilities(ctx, w, h, view, opts, phase) {
    const byId = Object.fromEntries(FACILITIES.map((f) => [f.id, f]));
    const anchorPx = geoToPixel(byId.oil_storage.lat, byId.oil_storage.lon, w, h, view);
    const px = anchorPx.pxPerNm;
    const detail = lodDetail(px);
    const building = 'rgba(150,112,92,0.92)';
    const buildingStroke = 'rgba(40,30,24,0.82)';
    const concrete = 'rgba(150,162,168,0.92)';
    const burningOf = (id) => Math.round(clampState(
      opts.facilityStates && opts.facilityStates[id]
        ? opts.facilityStates[id].burning : 0, 0, 3));
    const flame = (x, y, radius) => {
      // 炎のみ（煙は5dプルームへ一本化。監査2026-12-30）
      ctx.save();
      ctx.beginPath(); ctx.arc(x, y, radius * 0.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,140,60,0.9)'; ctx.fill();
      ctx.restore();
    };
    if (phase !== 'overlay') {
      // 燃料タンク群（防油堤内の円形地上タンク列。地下燃料庫は1941年未完成で描かない。
      // 群全体を南東へ寄せ、防油堤の四隅が陸側に収まる形にした。監査2026-12-30）
      const oil = byId.oil_storage;
      localRect(ctx, w, h, view, oil.lat, oil.lon, 80, 0.03, 0.03, 0.25, 0.17,
        'rgba(120,118,96,0.6)', 'rgba(60,58,44,0.8)');
      const cols = detail >= 1 ? 5 : 4;
      const rows = detail >= 1 ? 3 : 2;
      const burning = burningOf('oil_storage');
      let k = 0;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const [gLat, gLon] = localGeo(oil.lat, oil.lon, 80,
            0.03 - ((cols - 1) * 0.047) / 2 + c * 0.047,
            0.03 - ((rows - 1) * 0.047) / 2 + r * 0.047);
          const p = geoToPixel(gLat, gLon, w, h, view);
          // 最小半径は初期表示で防油堤を越えない値（監査2026-12-30）
          const radius = clamp(0.021 * px, 1.6, 10);
          ctx.save();
          ctx.beginPath(); ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
          ctx.fillStyle = '#c4ccd2'; ctx.fill();
          ctx.strokeStyle = '#283038'; ctx.lineWidth = Math.max(1, radius * 0.18); ctx.stroke();
          ctx.beginPath(); ctx.arc(p.x, p.y, radius * 0.55, 0, Math.PI * 2);
          ctx.strokeStyle = '#828c94'; ctx.lineWidth = 1; ctx.stroke();
          ctx.restore();
          if (spreadPick(k, burning, rows * cols)) flame(p.x, p.y, radius);
          k++;
        }
      }
      if (detail >= 2) {
        // 防油堤の内側の段（5b）
        localRect(ctx, w, h, view, oil.lat, oil.lon, 80, 0.03, 0.03, 0.225, 0.15,
          null, 'rgba(70,66,50,0.85)');
      }
      if (detail >= 2) {
        // 細部: タンク列をつなぐ配管
        ctx.save();
        ctx.strokeStyle = 'rgba(90,98,104,0.9)'; ctx.lineWidth = 1.4;
        for (let r = 0; r < rows; r++) {
          const yOff = 0.03 - ((rows - 1) * 0.047) / 2 + r * 0.047;
          const [aLat, aLon] = localGeo(oil.lat, oil.lon, 80, -0.064, yOff);
          const [bLat, bLon] = localGeo(oil.lat, oil.lon, 80, 0.124, yOff);
          const pa = geoToPixel(aLat, aLon, w, h, view);
          const pb = geoToPixel(bLat, bLon, w, h, view);
          ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
        }
        if (detail >= 3) {
          // 最細部: 配管の縦幹線と弁の点
          const [aLat, aLon] = localGeo(oil.lat, oil.lon, 80, 0.03, -0.045);
          const [bLat, bLon] = localGeo(oil.lat, oil.lon, 80, 0.03, 0.105);
          const pa = geoToPixel(aLat, aLon, w, h, view);
          const pb = geoToPixel(bLat, bLon, w, h, view);
          ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
          ctx.fillStyle = '#5a6268';
          for (let i = 0; i < 3; i++) {
            ctx.beginPath();
            ctx.arc(pa.x + ((pb.x - pa.x) * i) / 2, pa.y + ((pb.y - pa.y) * i) / 2,
              1.8, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }
      // 乾ドック・海軍工廠（ドックは排水済みの底面として描き、ペンシルベニアと
      // 両側のカシン／ダウンズの中心を含む幅にした。1010ドック桟橋は
      // ヘレナ南舷に接する位置。監査2026-12-30・2026-12-31）
      const yard = byId.drydock_yard;
      const [dockLat, dockLon] = localGeo(21.3502, -157.9505, 80, -0.03, 0);
      localRect(ctx, w, h, view, dockLat, dockLon, 80, 0, 0, 0.24, 0.13, '#5d4f3d', concrete);
      localRect(ctx, w, h, view, 21.3538, -157.9525, 80, 0, 0, 0.2, 0.03, concrete);
      if (detail >= 2) {
        // 乾ドックのケーソン（入口を閉める扉。5b）
        const [cLat, cLon] = localGeo(dockLat, dockLon, 80, 0.115, 0);
        localRect(ctx, w, h, view, cLat, cLon, 80, 0, 0, 0.018, 0.135,
          '#8a6f4d', 'rgba(40,30,20,0.85)');
        // ドック側壁の段
        localRect(ctx, w, h, view, dockLat, dockLon, 80, 0, 0, 0.225, 0.11,
          null, 'rgba(230,220,190,0.5)');
      }
      // 建物群はドックの南側（陸側）。方位80度の右側が南になる
      const yardBuildings = [[-0.02, 0.09, 0.16, 0.05], [0.06, 0.08, 0.1, 0.05],
        [0.02, 0.16, 0.2, 0.05], [0.08, 0.15, 0.09, 0.045], [-0.1, 0.15, 0.1, 0.045]];
      yardBuildings.forEach(([dx, dy, bw, bh], i) => {
        if (detail === 0 && i > 2) return;
        const [gLat, gLon] = localGeo(yard.lat, yard.lon, 80, dx, dy);
        localRect(ctx, w, h, view, gLat, gLon, 80, 0, 0, bw, bh, building, buildingStroke);
        if (detail >= 2) {
          // 細部: 建物の窓列
          const p = geoToPixel(gLat, gLon, w, h, view);
          ctx.save(); ctx.fillStyle = 'rgba(240,230,200,0.85)';
          for (let n = -1; n <= 1; n++) {
            ctx.fillRect(p.x + n * bw * px * 0.28 - 1.5, p.y - 1.5, 3, 3);
          }
          ctx.restore();
        }
        if (spreadPick(i, burningOf('drydock_yard'), yardBuildings.length)) {
          const p = geoToPixel(gLat, gLon, w, h, view);
          flame(p.x, p.y, clamp(0.03 * px, 4, 12));
        }
      });
      if (detail >= 1) {
        // クレーンは工廠建物の陸側に基部を置く（監査2026-12-30）
        ctx.save();
        ctx.strokeStyle = '#dcc896'; ctx.lineWidth = 2;
        for (const [dx, dy] of [[-0.02, 0.09], [0.06, 0.08]]) {
          const [gLat, gLon] = localGeo(yard.lat, yard.lon, 80, dx, dy);
          const p = geoToPixel(gLat, gLon, w, h, view);
          ctx.beginPath();
          ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + 0.05 * px, p.y - 0.05 * px);
          ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - 0.035 * px);
          if (detail >= 3) {
            // 最細部: クレーンの控え索と吊り荷
            ctx.moveTo(p.x, p.y - 0.035 * px);
            ctx.lineTo(p.x + 0.05 * px, p.y - 0.05 * px);
            ctx.moveTo(p.x + 0.045 * px, p.y - 0.048 * px);
            ctx.lineTo(p.x + 0.045 * px, p.y - 0.02 * px);
          }
          ctx.stroke();
          // 吊り荷は常時ぶら下げない（日曜朝の静止画。監査2026-12-30）
        }
        ctx.restore();
      }
      // 潜水艦基地（南東入り江南岸から北へ出す桟橋＋建物群。桟橋は
      // 根元が陸側・先端が水側に届き、建物は陸側に収まる
      // （監査2026-12-31: 旧アンカーでは桟橋3本とも陸上だった））
      const sub = byId.submarine_base_facility;
      const pierPos = [[-0.04, -0.05], [0, -0.05], [0.04, -0.05]];
      for (let i = 0; i < (detail >= 1 ? 3 : 2); i++) {
        const [gLat, gLon] = localGeo(sub.lat, sub.lon, 90, pierPos[i][0], pierPos[i][1]);
        localRect(ctx, w, h, view, gLat, gLon, 90, 0, 0, 0.018, 0.2,
          concrete, 'rgba(30,40,46,0.7)');
        if (detail >= 2) {
          // 細部: 桟橋の係船柱（最細部では桟橋沿いに並べる）と舷梯
          ctx.save();
          ctx.fillStyle = '#283038';
          const bollards = detail >= 3 ? [-0.09, -0.06, 0, 0.06] : [-0.09];
          for (const off of bollards) {
            const [tLat, tLon] = localGeo(sub.lat, sub.lon, 90,
              pierPos[i][0], pierPos[i][1] + off);
            const p = geoToPixel(tLat, tLon, w, h, view);
            ctx.beginPath(); ctx.arc(p.x, p.y, Math.min(2, Math.max(1, 0.008 * px)), 0, Math.PI * 2); ctx.fill();
          }
          const [g1Lat, g1Lon] = localGeo(sub.lat, sub.lon, 90,
            pierPos[i][0] + 0.01, pierPos[i][1]);
          const [g2Lat, g2Lon] = localGeo(sub.lat, sub.lon, 90,
            pierPos[i][0] + 0.045, pierPos[i][1] + 0.02);
          const gp1 = geoToPixel(g1Lat, g1Lon, w, h, view);
          const gp2 = geoToPixel(g2Lat, g2Lon, w, h, view);
          ctx.strokeStyle = 'rgba(230,220,190,0.85)'; ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.moveTo(gp1.x, gp1.y); ctx.lineTo(gp2.x, gp2.y); ctx.stroke();
          ctx.restore();
        }
      }
      const subBuildings = [[-0.04, 0.05], [0.02, 0.06], [0.07, 0.04]];
      subBuildings.forEach(([dx, dy], i) => {
        const [gLat, gLon] = localGeo(sub.lat, sub.lon, 90, dx, dy);
        localRect(ctx, w, h, view, gLat, gLon, 90, 0, 0, 0.11, 0.04, building, buildingStroke);
        if (spreadPick(i, burningOf('submarine_base_facility'), subBuildings.length)) {
          const p = geoToPixel(gLat, gLon, w, h, view);
          flame(p.x, p.y, clamp(0.03 * px, 4, 12));
        }
      });
    }
    if (phase === 'overlay' || phase === undefined) {
      // 選択ハイライトのみ（ラベルはステップ3の決定的配置で描く）
      for (const f of FACILITIES) {
        const p = geoToPixel(f.lat, f.lon, w, h, view);
        if (opts.selectedId === f.id) {
          ctx.save();
          ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2;
          const selW = clamp(0.3 * px, 28, 96);
          const selH = clamp(0.22 * px, 22, 72);
          ctx.strokeRect(p.x - selW / 2, p.y - selH / 2, selW, selH);
          ctx.restore();
        }
      }
    }
  }

  // 艦種別の艦影スケール（ブラッシュアップで追加した小型艦・補助艦を含む）
  const shipKindScale = (kind) => (kind === 'destroyer' ? 0.55
    : kind === 'submarine' ? 0.5
    : kind === 'minesweeper' ? 0.45
    : kind === 'minelayer' || kind === 'gunboat' ? 0.5
    : kind === 'light_cruiser' || kind === 'heavy_cruiser' ? 0.85
    : kind === 'repair_ship' ? 0.85
    : kind === 'auxiliary' ? 0.7
    : kind === 'destroyer_tender' || kind === 'submarine_tender'
      || kind === 'seaplane_tender' || kind === 'oiler'
      || kind === 'hospital_ship' ? 0.85 : 1);
  // 艦名LODの艦種区分: 戦艦70・巡洋艦と大型補助艦110・小型艦170px/nm以上
  const shipLabelMinPx = (kind) => (kind === 'battleship' ? 70
    : ['heavy_cruiser', 'light_cruiser', 'repair_ship', 'target_ship',
      'destroyer_tender', 'submarine_tender', 'seaplane_tender', 'oiler',
      'hospital_ship'].includes(kind)
      ? 110 : 170);

  // ラベル配置（ステップ3・2026-12-30）。優先度順に候補位置から衝突しない
  // 位置を選ぶ決定的配置（乱数なし）。目標ラベル（飛行場・施設・艦名・
  // 画面端チップ）は半透明ピル＋引き出し線、地名はピルなしで弱く出す。
  // フォード島は飛行場名へ一本化し、二重表示しない。施設名は初期表示でも
  // 常時（全体表示20px/nm未満では隠す）、都市・地形は初期表示で隠し
  // 45px/nm以上で復帰、艦名は70px/nm以上で戦艦のみ・110以上で全艦を
  // 左右列へ寄せ最小間隔を確保する。マップ外目標と画面外飛行場は
  // 方向矢印付き画面端チップ（カネオヘとベローズは分けて出す）。
  // options.labelObstacles: UI側マーカー等の障害物矩形 [{x,y,w,h}]（左上基準）
  // または円 [{x,y,r}]（中心基準）。損傷ドット・中隊マーカー等を渡す。
  // options.safeInsets {left,right,bottom} は画面端クランプと縮尺・
  // ボタン列の予約位置へ反映する（無い場合は0扱いで従来どおり）。
  // options.shipStates の現在位置は艦影障害物・艦名アンカーの正本にする。
  const labelTextWidth = (text, size) => [...String(text)].reduce(
    (sum, ch) => sum + (ch.codePointAt(0) > 0x2000 ? size : size * 0.58), 0);
  function labelRect(cx, cy, text, size, pill) {
    const width = labelTextWidth(text, size) + (pill ? 14 : 6);
    const height = size + (pill ? 8 : 4);
    return { x: cx - width / 2, y: cy - height / 2, w: width, h: height };
  }
  const rectOverlapArea = (a, b, pad) => {
    const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) + (pad || 0) * 2;
    const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) + (pad || 0) * 2;
    return ox > 0 && oy > 0 ? ox * oy : 0;
  };
  function layoutLabels(w, h, view, options) {
    const opts = options || {};
    if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0
      || opts.showLabels === false) return [];
    const pxPerNm = geoToPixel(CENTER.lat, CENTER.lon, w, h, view).pxPerNm;
    const selectedId = opts.selectedId || null;
    const safe = normalizeSafeInsets(opts.safeInsets, w, h);
    // 障害物: 方位・縮尺・ズームボタン領域、進入矢印、艦影・飛行場・施設の
    // 描画範囲、UI側マーカー（labelObstacles）
    const barNm = pxPerNm * 2 <= Math.max(40, w - safe.left - safe.right - 90)
      ? 2 : 0.5;
    const obstacles = [
      { x: w - 38, y: 6, w: 32, h: 46, reserve: true },
      // 位置図・凡例（ブラッシュアップ。全体＋初期表示のみ描くため同条件で予約）
      ...(insetLegendRect(w, h, pxPerNm)
        ? [{ ...insetLegendRect(w, h, pxPerNm), reserve: true }] : []),
      // 縮尺バーはセーフエリア分だけ内側へ寄せて描くため予約も追随する
      { x: 8 + safe.left, y: h - 40 - safe.bottom,
        w: Math.max(118, pxPerNm * barNm + 24), h: 32, reserve: true },
      // 右下のボタン列（倍率表示＋＋/−＋戦艦列へ拡大＋初期表示＋全体で
      // 幅約305px）。項目11で倍率・初期表示が増えた分まで予約し、
      // ラベルがボタン列の下へ描かれない形にする（監査2026-12-31）。
      // DOM側ボタン列はセーフエリアで内側へ寄るため予約も同じだけずらす
      { x: w - 332 - safe.right, y: h - 52 - safe.bottom, w: 324, h: 44, reserve: true }
    ];
    if (pxPerNm >= 20 && pxPerNm < 70) {
      const sp = geoToPixel(21.340, -157.950, w, h, view);
      if (sp.x > 0 && sp.x < w && sp.y > 0 && sp.y < h) {
        obstacles.push({ x: sp.x - 76, y: sp.y - 9, w: 152, h: 18, reserve: true });
      }
    }
    for (const e of ENTRY_POINTS.filter((x) => x.side === 'JP')) {
      const p = geoToPixel(e.lat, e.lon, w, h, view);
      if (p.x > -30 && p.x < w + 30 && p.y > -30 && p.y < h + 30) {
        obstacles.push({ x: p.x - 15, y: p.y - 15, w: 30, h: 30 });
      }
    }
    if (opts.showMoorings !== false) {
      for (const m of MOORINGS) {
        // 艦影障害物は現在位置・艦首方位に合わせ、離岸済み艦は残さない
        const display = shipDisplayState(m,
          opts.shipStates ? opts.shipStates[m.id] : null);
        if (display.departed) continue;
        const p = geoToPixel(display.lat, display.lon, w, h, view);
        const kindScale = shipKindScale(m.kind);
        const len = clamp(0.16 * pxPerNm, 8, 64) * kindScale;
        const wid = Math.max(2.6, len * 0.22);
        const rad = ((display.headingDeg - 90) * Math.PI) / 180;
        const hx = (Math.abs(Math.cos(rad)) * len + Math.abs(Math.sin(rad)) * wid) / 2;
        const hy = (Math.abs(Math.sin(rad)) * len + Math.abs(Math.cos(rad)) * wid) / 2;
        obstacles.push({ x: p.x - hx, y: p.y - hy, w: hx * 2, h: hy * 2 });
        // 魚雷△印（艦首側）がラベルピルの下に隠れないよう障害物に加える
        if (m.torpedoReachable && !display.combatDisabled) {
          const bowRad = (display.headingDeg * Math.PI) / 180;
          const tx = p.x + Math.sin(bowRad) * (len / 2 + 7);
          const ty = p.y - Math.cos(bowRad) * (len / 2 + 7);
          obstacles.push({ x: tx - 6, y: ty - 6, w: 12, h: 12 });
        }
      }
    }
    for (const af of AIRFIELDS) {
      const p = geoToPixel(af.lat, af.lon, w, h, view);
      const halfW = Math.max(10, (af.runwayNm * pxPerNm) / 2);
      const halfH = Math.max(8, 0.14 * pxPerNm);
      obstacles.push({ x: p.x - halfW, y: p.y - halfH, w: halfW * 2, h: halfH * 2 });
    }
    for (const f of FACILITIES) {
      const p = geoToPixel(f.lat, f.lon, w, h, view);
      const halfW = Math.max(9, 0.16 * pxPerNm);
      const halfH = Math.max(7, 0.12 * pxPerNm);
      obstacles.push({ x: p.x - halfW, y: p.y - halfH, w: halfW * 2, h: halfH * 2 });
    }
    for (const o of (Array.isArray(opts.labelObstacles) ? opts.labelObstacles : [])) {
      if (!o || !Number.isFinite(o.x) || !Number.isFinite(o.y)) continue;
      if (Number.isFinite(o.r)) obstacles.push({ x: o.x - o.r, y: o.y - o.r, w: o.r * 2, h: o.r * 2, reserve: true });
      else if (Number.isFinite(o.w) && Number.isFinite(o.h)) obstacles.push({ ...o, reserve: true });
    }

    const defs = [];
    const onScreen = (p, margin) => p.x >= -margin && p.x <= w + margin
      && p.y >= -margin && p.y <= h + margin;
    const addDef = (def) => {
      if (def.id === selectedId) {
        def.priority -= 60;
        // 目標（飛行場・施設・画面端チップ）の選択表示。地名には付けない
        if (['airfield', 'facility', 'edge_chip'].includes(def.kind)) {
          def.selected = true;
          def.text = `▶${def.text}`;
        }
      }
      defs.push(def);
    };
    // 地点（真珠湾＞バトルシップ・ロウ＞湾口・ホノルル＞都市・地形）
    for (const f of FEATURES) {
      const p = geoToPixel(f.lat, f.lon, w, h, view);
      if (!onScreen(p, f.id === selectedId ? 60 : 10)) continue;
      let priority; let droppable = false; let dropThreshold = 0;
      if (f.id === 'pearl_harbor') {
        // 字間表記 P E A R L H A R B O R を出す倍率では日本語名を重ねない
        if (pxPerNm >= 20 && pxPerNm < 70 && f.id !== selectedId) continue;
        priority = pxPerNm >= 70 ? 56 : 10; droppable = pxPerNm >= 70 || h < 260; dropThreshold = h < 260 ? 120 : 60; }
      else if (f.kind === 'loch') {
        // 入り江名（ブラッシュアップ）: 初期表示で出し、全体表示と拡大時は落とし可
        if (pxPerNm < 20 && f.id !== selectedId) continue;
        priority = 38; droppable = true; dropThreshold = 90;
      } else if (f.id === 'carrier_row') {
        // キャリア・ロウは拡大時のみ（バトルシップ・ロウと対）
        if (pxPerNm < 70 && f.id !== selectedId) continue;
        priority = 56; droppable = true; dropThreshold = 60;
      }
      else if (f.id === 'battleship_row') {
        if (pxPerNm < 15 && f.id !== selectedId) continue;
        // 初期表示域では戦艦7隻の集約ラベルとして出し、個別艦名は拡大時へ誘導する
        // （戦艦8隻の艦名は密集して初期表示に入らない。UI改善項目5）
        // 選択目標が常時表示される形でも、初期表示の集約ラベル（個別艦名への
        // 誘導）は残す。選択艦名は最優先で置かれ、集約側が候補で避ける
        priority = pxPerNm >= 70 ? 56 : 17;
        droppable = true; dropThreshold = h < 260 ? 120 : 60;
      } else if (f.id === 'dock_1010') {
        if (pxPerNm < 55 && f.id !== selectedId) continue;
        // 55px/nm以上では原則表示し、拡大時（艦名優先）のみ落とし可。
        // ヘレナ選択時は係留場所名として落とさない（監査2026-12-30）
        priority = 28; droppable = selectedId !== 'helena'; dropThreshold = pxPerNm >= 70 ? 80 : 220;
      } else if (f.id === 'harbor_entrance') {
        if (pxPerNm < 20 && f.id !== selectedId) continue;
        priority = 40; droppable = true; dropThreshold = 120;
      } else if (f.id === 'honolulu_city') { priority = 40; droppable = true; dropThreshold = 120; }
      else {
        // 都市・地形は全体表示と45px/nm以上で出し、初期表示では隠す（選択時は出す）
        if (pxPerNm >= 20 && pxPerNm < 45 && f.id !== selectedId) continue;
        priority = 50; droppable = true; dropThreshold = 30;
      }
      addDef({ id: f.id,
        text: f.id === 'battleship_row' && pxPerNm < 70
          ? 'バトルシップ・ロウ（戦艦7隻）' : f.name,
        kind: 'feature', featureKind: f.kind,
        anchor: p, size: f.id === 'pearl_harbor' ? 15 : 11, pill: false,
        priority, droppable, dropThreshold });
    }
    // 飛行場（画面外は画面端チップ。拡大時はフォード島名を艦名より後へ）
    for (const af of AIRFIELDS) {
      const p = geoToPixel(af.lat, af.lon, w, h, view);
      if (p.x < 0 || p.x > w || p.y < 0 || p.y > h) {
        if (pxPerNm < 70 || af.id === selectedId) {
          addDef({ id: af.id, text: `${af.chipName || af.name}（画面外）`, kind: 'edge_chip',
            anchor: p, lat: af.lat, lon: af.lon, size: 9, pill: true, priority: 18, droppable: false });
        }
        continue;
      }
      const zoomedFord = af.id === 'ford_island_nas' && pxPerNm >= 70;
      addDef({ id: af.id, text: af.name, kind: 'airfield', anchor: p,
        size: [...af.name].length > 8 ? 10 : 11,
        pill: true, priority: zoomedFord ? 56 : 20, droppable: zoomedFord });
    }
    // 施設（初期表示でも常時。全体表示20px/nm未満では隠す）
    for (const f of FACILITIES) {
      const p = geoToPixel(f.lat, f.lon, w, h, view);
      if (pxPerNm < 20 && f.id !== selectedId) continue;
      if (p.x < 0 || p.x > w || p.y < 0 || p.y > h) {
        if (pxPerNm < 70 || f.id === selectedId) {
          addDef({ id: f.id, text: `${f.name}（画面外）`, kind: 'edge_chip',
            anchor: p, lat: f.lat, lon: f.lon, size: 9, pill: true, priority: 18, droppable: false });
        }
        continue;
      }
      addDef({ id: f.id, text: f.name, kind: 'facility', anchor: p, size: 10,
        pill: true, priority: 30,
        // 選択艦名と重なる場合だけ落とす（通常時は施設名を常時出す）
        droppable: f.id !== selectedId
          && (pxPerNm >= 70 || MOORINGS.some((m) => m.id === selectedId)),
        dropThreshold: 30 });
    }
    // マップ外目標（分けて画面端チップ。拡大時は艦名優先で隠す）。
    // パンでアンカーが画面内へ入ったら通常ラベルにし、矢印を出さない。
    // チップには真珠湾からの概算距離を添える（監査2026-12-30）
    for (const af of OFF_MAP_AIRFIELDS) {
      const p = geoToPixel(af.lat, af.lon, w, h, view);
      const dist = Math.round(distanceNm(21.362, -157.953, af.lat, af.lon));
      if (p.x >= 0 && p.x <= w && p.y >= 0 && p.y <= h) {
        addDef({ id: af.id, text: af.name, kind: 'airfield', anchor: p, size: 10,
          pill: true, priority: 20, droppable: false });
      } else if (pxPerNm < 70 || af.id === selectedId) {
        // 画面端チップは短い地名＋距離（正式名は目標一覧で示す）。
        // 距離表示がマップ外の目印になるため「（マップ外）」は文面から外す
        const chipName = af.chipName || af.name;
        addDef({ id: af.id, text: `${chipName} 約${dist}海里`, kind: 'edge_chip',
          anchor: p, lat: af.lat, lon: af.lon, size: 9, pill: true, priority: 18, droppable: false });
      }
    }
    // 艦名（戦艦70・巡洋艦と大型補助艦110・駆逐艦以下の小型艦170px/nm以上。
    // 追加艦で艦数が増えたため段階化し、選択艦は倍率によらず出す）
    const shipDefs = [];
    if (opts.showMoorings !== false) {
      for (const m of MOORINGS) {
        // 艦名アンカーは現在位置に合わせ、離岸済み艦は係留位置に残さない。
        // 列の左右・地理グループも現在位置の経度で決める
        const display = shipDisplayState(m,
          opts.shipStates ? opts.shipStates[m.id] : null);
        if (display.departed) continue;
        const selected = m.id === selectedId;
        // ペンシルベニアは乾ドック側で戦艦列から離れているため、初期表示域でも
        // 単独表示を試みる（重なる場合は落として集約ラベルだけにする）
        const aggregateSolo = !selected && m.id === 'pennsylvania'
          && pxPerNm >= 20 && pxPerNm < 70;
        if (!selected && !aggregateSolo && pxPerNm < shipLabelMinPx(m.kind)) continue;
        const p = geoToPixel(display.lat, display.lon, w, h, view);
        if (!onScreen(p, 6)) {
          if (selected) {
            addDef({ id: m.id, text: `${m.labelName || m.name}（画面外）`, kind: 'edge_chip',
              anchor: p, lat: display.lat, lon: display.lon, size: 9, pill: true, priority: 18, droppable: false });
          }
          continue;
        }
        shipDefs.push({ id: m.id, selected,
          text: `${selected ? '▶' : ''}${m.labelName || m.name}`, kind: 'ship', shipKind: m.kind,
          anchor: { ...p, lon: display.lon }, size: 10,
          pill: true, priority: selected ? 1 : 26, droppable: false, aggregateSolo,
          side: (display.movedNm <= 0.03 && m.berth === 'inner')
            || display.lon < -157.953 ? -1 : 1 });
      }
    }

    const placed = [];
    const placedRects = () => placed.map((l) => l.rect);
    // 画面端クランプはセーフエリアの内側まで（左右・下）。ラベルが
    // セーフエリア内の幅より広い場合は左端を優先し、はみ出しは許容する
    const clampRect = (rect) => ({
      ...rect,
      x: clamp(rect.x, 4 + safe.left,
        Math.max(4 + safe.left, w - safe.right - rect.w - 4)),
      y: clamp(rect.y, 4,
        Math.max(4, h - safe.bottom - rect.h - 4))
    });
    const scoreRect = (rect, anchor, index, def) => {
      // ラベル同士の重なりを最優先で避け、アイコン障害物は次点、
      // アンカーからの距離で遠くへ逃げる配置を抑える
      let labelOverlap = 0;
      for (const other of placedRects()) labelOverlap += rectOverlapArea(rect, other, 2);
      let obstacleOverlap = 0; let reserveOverlap = 0;
      for (const other of obstacles) {
        const area = rectOverlapArea(rect, other, 1);
        if (other.reserve) reserveOverlap += area; else obstacleOverlap += area;
      }
      // 集約ラベルは先に置くため、後から置く入り江名・施設名の場所を
      // 塞がない候補を優先する（塞ぐと入り江名が落ち、施設名と重なる）
      let laterLabelPenalty = 0;
      if (def && def.id === 'battleship_row' && pxPerNm < 70) {
        const laterAnchors = [
          ...FEATURES.filter((f) => f.kind === 'loch')
            .map((f) => ({ ...geoToPixel(f.lat, f.lon, w, h, view), w: 56, h: 18 })),
          ...FACILITIES.map((f) => ({ ...geoToPixel(f.lat, f.lon, w, h, view), w: 84, h: 20 }))
        ];
        for (const a of laterAnchors) {
          laterLabelPenalty += rectOverlapArea(rect,
            { x: a.x - a.w / 2, y: a.y - a.h / 2, w: a.w, h: a.h }, 2) * 30;
        }
      }
      const effX = clamp(anchor.x, safe.left, Math.max(safe.left, w - safe.right));
      const effY = clamp(anchor.y, 0, Math.max(0, h - safe.bottom));
      const dist = Math.hypot(rect.x + rect.w / 2 - effX, rect.y + rect.h / 2 - effY);
      // 予約領域（UIチップ・ボタン等）は後に描かれてラベルを覆うため強く避け、
      // ラベル同士の重なりはそれ以上に避ける（集約ラベル追加で競合が増えたため
      // 重みを上げ、横スマホ初期表示の重なり0を保つ。UI改善項目5）
      return { labelOverlap, reserveOverlap,
        score: reserveOverlap * 120 + labelOverlap * 1200 + obstacleOverlap
          + laterLabelPenalty + dist * 1.0 + index * 0.6 };
    };
    const candidatesFor = (def) => {
      const { anchor, text, size, pill } = def;
      const rect0 = labelRect(anchor.x, anchor.y, text, size, pill);
      const dx = rect0.w / 2 + 14; const dy = rect0.h / 2 + 12;
      if (def.kind === 'edge_chip') {
        // 画面端へ寄せ、端に沿うずれと内側2段目の候補を持つ
        // （上端にチップが3件並ぶ序盤でも重ならない形）
        const cx = clamp(anchor.x, safe.left + rect0.w / 2 + 4,
          Math.max(safe.left + rect0.w / 2 + 4,
            w - safe.right - rect0.w / 2 - 4));
        const cy = clamp(anchor.y, rect0.h / 2 + 4,
          Math.max(rect0.h / 2 + 4, h - safe.bottom - rect0.h / 2 - 4));
        const shifts = [0, 20, -20, 40, -40, 60, -60, 85, -85, 110, -110, 140, -140];
        const inwardX = anchor.x > w ? -rect0.w - 6 : anchor.x < 0 ? rect0.w + 6 : 0;
        const inwardY = anchor.y > h ? -24 : anchor.y < 0 ? 24 : 0;
        const vertical = anchor.x < 0 || anchor.x > w;
        const along = shifts.map((s) => (vertical ? [cx, cy + s] : [cx + s, cy]));
        const secondRow = shifts.map((s) => (vertical
          ? [cx + inwardX, cy + s] : [cx + s, cy + inwardY]));
        const thirdRow = shifts.map((s) => (vertical
          ? [cx + inwardX * 2, cy + s] : [cx + s, cy + inwardY * 2]));
        // 序盤初期表示でUIチップ＋選択艦名と競合しても逃げ場があるよう
        // 内側4・5段目まで持つ（監査2026-12-30）
        const fourthRow = shifts.map((s) => (vertical
          ? [cx + inwardX * 3, cy + s] : [cx + s, cy + inwardY * 3]));
        const fifthRow = shifts.map((s) => (vertical
          ? [cx + inwardX * 4, cy + s] : [cx + s, cy + inwardY * 4]));
        return [...along, ...secondRow, ...thirdRow, ...fourthRow, ...fifthRow];
      }
      if (def.kind === 'feature') {
        // バトルシップ・ロウは東側の水面上に置き、フォード島上へ乗せない
        if (def.id === 'battleship_row' || def.id === 'carrier_row') {
          const side = def.id === 'battleship_row' ? 1 : -1;
          const east = [[dx, 0], [dx, -dy], [dx, dy], [dx * 0.7, -dy], [dx * 0.7, dy],
            [dx * 1.5, 0], [0, -dy * 1.9], [0, dy * 1.9]];
          // 集約ラベル（初期表示域）は幅が広く、東側が位置図・画面端チップ・
          // UIチップと競合する局面があるため、西・南側の逃げ場も持つ
          const aggregate = def.id === 'battleship_row' && pxPerNm < 70
            ? [[-dx, 0], [-dx, dy], [-dx, -dy], [-dx * 0.5, dy * 1.9],
              [dx * 0.5, dy * 1.9], [0, dy * 2.8], [0, -dy * 2.8],
              [-dx, dy * 1.9], [-dx * 0.5, -dy * 1.9]]
            : [];
          return [...east, ...aggregate]
            .map(([ox, oy]) => [anchor.x + side * ox, anchor.y + oy]);
        }
        const base = [[0, 0], [0, -dy], [0, dy], [-dx, 0], [dx, 0],
          [-dx * 0.7, -dy], [dx * 0.7, -dy], [-dx * 0.7, dy], [dx * 0.7, dy]];
        // 入り江名は飛行場名（所属表記で長くなった）と競合しやすいため
        // 逃げ場を広げる（項目16・17）
        if (def.featureKind === 'loch') {
          base.push([0, -dy * 1.9], [0, dy * 1.9], [-dx * 1.5, 0], [dx * 1.5, 0],
            [-dx * 1.2, -dy * 1.6], [dx * 1.2, -dy * 1.6],
            [-dx * 1.2, dy * 1.6], [dx * 1.2, dy * 1.6],
            [0, -dy * 2.8], [0, dy * 2.8]);
        }
        return base.map(([ox, oy]) => [anchor.x + ox, anchor.y + oy]);
      }
      return [[0, -dy], [0, dy], [dx, 0], [-dx, 0],
        [dx * 0.7, -dy], [-dx * 0.7, -dy], [dx * 0.7, dy], [-dx * 0.7, dy],
        [0, -dy * 1.9], [0, dy * 1.9], [dx * 1.5, 0], [-dx * 1.5, 0],
        [dx, -dy * 1.9], [-dx, -dy * 1.9], [dx, dy * 1.9], [-dx, dy * 1.9],
        [0, -dy * 2.8], [0, dy * 2.8], [dx * 1.5, -dy], [dx * 1.5, dy],
        [-dx * 1.5, -dy], [-dx * 1.5, dy], [0, -dy * 3.7], [0, dy * 3.7],
        [dx * 0.35, dy * 2.8], [-dx * 0.35, dy * 2.8],
        [dx * 0.35, -dy * 2.8], [-dx * 0.35, -dy * 2.8],
        [dx * 2.2, 0], [-dx * 2.2, 0], [0, dy * 4.6], [0, -dy * 4.6],
        [dx * 0.5, dy * 1.4], [-dx * 0.5, dy * 1.4],
        [dx * 0.5, -dy * 1.4], [-dx * 0.5, -dy * 1.4],
        [dx * 1.1, dy * 1.4], [-dx * 1.1, dy * 1.4],
        [dx * 1.1, -dy * 1.4], [-dx * 1.1, -dy * 1.4]]
        .map(([ox, oy]) => [anchor.x + ox, anchor.y + oy]);
    };
    const arrowFor = (def) => {
      // 矢印は真珠湾から見た実方位で固定する（表示中心・チップ位置に依存させない。
      // ベローズは真東→、カネオヘは北東↗、ハレイワは北西↖。監査2026-12-30）
      if (!Number.isFinite(def.lat) || !Number.isFinite(def.lon)) return '→';
      const dx = (def.lon + 157.953) * Math.cos((21.362 * Math.PI) / 180);
      const dy = def.lat - 21.362;
      const bearing = (Math.atan2(dx, dy) * 180) / Math.PI;
      const arrows = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
      return arrows[Math.round(((bearing + 360) % 360) / 45) % 8];
    };
    const fitSize = (text, size, pill) => {
      // 小さいキャンバスでもラベル幅がセーフエリア内の幅を超えないよう縮める
      let fitted = size;
      const available = Math.max(40, w - safe.left - safe.right - 8);
      while (fitted > 7.5 && labelRect(0, 0, text, fitted, pill).w > available) fitted -= 0.5;
      return fitted;
    };
    const placeDef = (def) => {
      const size = fitSize(def.text, def.size, def.pill);
      // 画面端チップは矢印1文字分の幅を先に確保し、配置後に実方向の矢印を付ける。
      // 「（画面外）」「（マップ外）」の区別は文面に残す（監査2026-12-30）
      const probeText = def.kind === 'edge_chip' ? `${def.text} →` : def.text;
      let best = null;
      candidatesFor({ ...def, text: probeText, size }).forEach(([cx, cy], index) => {
        const rect = clampRect(labelRect(cx, cy, probeText, size, def.pill));
        const scored = scoreRect(rect, def.anchor, index, def);
        if (!best || scored.score < best.score) best = { rect, ...scored };
      });
      if (def.droppable && (best.labelOverlap > (def.dropThreshold || 0)
        || best.reserveOverlap > (def.dropThreshold || 0))) return;
      // 入り江名は目標ラベル（施設・飛行場・艦名）と少しでも重なれば落とす
      // （地名同士の小さな接触では落とさず、表示数を保つ。監査2026-12-30）
      if (def.featureKind === 'loch' && placed.some((l) => (l.kind !== 'feature'
        || l.featureKind === 'loch' || l.id === 'battleship_row')
        && rectOverlapArea(best.rect, l.rect, 0) > 0)) return;
      // 選択対象のラベルとは少しでも重なる落とし可ラベルを出さない
      // （縦画面の縮小位置図予約で配置が寄り、入り江名が選択艦名に
      // かかる場合があった。ディテールアップ2026-12-30）
      if (def.kind === 'feature' && def.droppable
        && placed.some((l) => l.kind !== 'feature'
          && rectOverlapArea(best.rect, l.rect, 0) > 0)) return;
      if (def.droppable && selectedId && def.id !== selectedId) {
        const selPlaced = placed.find((l) => l.id === selectedId);
        if (selPlaced && rectOverlapArea(best.rect, selPlaced.rect, 0) > 0) return;
      }
      let text = def.text;
      if (def.kind === 'edge_chip') {
        const cx = best.rect.x + best.rect.w / 2;
        const arrow = arrowFor(def);
        text = def.anchor.x >= cx ? `${def.text} ${arrow}` : `${arrow} ${def.text}`;
      }
      placed.push({ id: def.id, text, kind: def.kind, featureKind: def.featureKind,
        selected: def.selected === true,
        size, pill: def.pill, anchor: def.anchor, rect: best.rect,
        x: best.rect.x + best.rect.w / 2, y: best.rect.y + best.rect.h / 2 });
    };
    const placeShips = (mode) => {
      // 艦名は係留側（内側・西側は左、外側・東側は右）の列へ寄せる。
      // 列は地理グループ（フォード島西岸／戦艦列／工廠側）ごとに分け、
      // 全艦を画面全高へ分散させない。配置済みラベルと予約領域
      // （UIチップ・ズームボタン等）との重なりは逃がし候補で避ける。
      // 初期表示域のペンシルベニア単独表示（solo）は全ラベル配置後に置き、
      // 施設名等と重なる場合は落とす
      const targets = mode === 'selected'
        ? shipDefs.filter((d) => d.id === selectedId)
        : mode === 'solo'
          ? shipDefs.filter((d) => d.aggregateSolo)
          : shipDefs.filter((d) => d.id !== selectedId && !d.aggregateSolo);
      if (mode === 'solo') {
        // 列配置ではなく艦まわりの汎用候補から、重ならない位置だけを探す
        for (const def of targets) {
          const size = fitSize(def.text, Math.min(def.size, 9.5), true);
          let best = null;
          candidatesFor({ ...def, size }).forEach(([cx, cy], index) => {
            const rect = clampRect(labelRect(cx, cy, def.text, size, true));
            const scored = scoreRect(rect, def.anchor, index, def);
            if (!best || scored.score < best.score) best = { rect, ...scored };
          });
          if (!best || best.labelOverlap > 0 || best.reserveOverlap > 0) continue;
          placed.push({ id: def.id, text: def.text, kind: 'ship', size, pill: true,
            selected: def.selected === true,
            anchor: def.anchor, rect: best.rect,
            x: best.rect.x + best.rect.w / 2, y: best.rect.y + best.rect.h / 2 });
        }
        return;
      }
      // 地理グループ閾値は1dで西へ移った東入り江係留に合わせる
      // （監査2026-12-31: 旧閾値では中央グループへ38隻が寄っていた）
      const groupKey = (d) => `${d.side}:${d.anchor.lon > -157.950 ? 'E'
        : d.anchor.lon < -157.960 ? 'W' : 'C'}`;
      const groups = new Map();
      for (const def of targets) {
        const key = groupKey(def);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(def);
      }
      for (const group of groups.values()) {
        group.sort((a, b) => a.anchor.y - b.anchor.y || (a.id < b.id ? -1 : 1));
        const gap = Math.max(13, Math.min(19,
          group.length > 1 ? (h - safe.bottom - 16) / (group.length - 1) : 19));
        const items = group.map((def) => {
          const size = fitSize(def.text, Math.min(def.size, 9.5), true);
          const rect0 = labelRect(def.anchor.x, def.anchor.y, def.text, size, true);
          const cx = def.anchor.x + def.side * (rect0.w / 2 + 17);
          const rect = clampRect(labelRect(cx, def.anchor.y, def.text, size, true));
          return { def, size, rect, cy: def.anchor.y };
        });
        for (let i = 1; i < items.length; i++) {
          items[i].cy = Math.max(items[i].cy, items[i - 1].cy + gap);
        }
        if (items.length) {
          const maxCy = h - safe.bottom - 4 - items[items.length - 1].rect.h / 2;
          items[items.length - 1].cy = Math.min(items[items.length - 1].cy, maxCy);
          for (let i = items.length - 2; i >= 0; i--) {
            items[i].cy = Math.min(items[i].cy, items[i + 1].cy - gap);
          }
          const minCy = 4 + items[0].rect.h / 2;
          if (items[0].cy < minCy) {
            items[0].cy = minCy;
            for (let i = 1; i < items.length; i++) {
              items[i].cy = Math.max(items[i].cy, items[i - 1].cy + gap);
            }
          }
        }
        for (const item of items) {
          const minCy = 4 + item.rect.h / 2;
          const maxCy = h - safe.bottom - 4 - item.rect.h / 2;
          item.cy = clamp(item.cy, minCy, Math.max(minCy, maxCy));
          let best = null;
          const shifts = [[0, 0], [0, -gap], [0, gap], [0, -gap * 2], [0, gap * 2],
            [-item.def.side * 30, 0], [-item.def.side * 30, -gap],
            [-item.def.side * 30, gap], [item.def.side * 30, 0],
            [0, -gap * 3], [0, gap * 3], [-item.def.side * 60, 0],
            [0, -gap * 4], [0, gap * 4], [-item.def.side * 60, -gap],
            [-item.def.side * 60, gap], [-item.def.side * 90, 0],
            [-item.def.side * 90, -gap * 2], [-item.def.side * 90, gap * 2],
            [0, -gap * 5], [0, gap * 5]];
          shifts.forEach(([sx, sy], index) => {
            const rect = clampRect({ ...item.rect,
              x: item.rect.x + sx, y: item.cy + sy - item.rect.h / 2 });
            const scored = scoreRect(rect, item.def.anchor, index);
            if (!best || scored.score < best.score) best = { rect, ...scored };
          });
          // 艦数が増えたため、どう置いても重なる艦名は戦艦・選択艦を除き落とす。
          // 初期表示域のペンシルベニア単独表示は、少しでも重なれば落とす
          if (item.def.aggregateSolo
            && (best.labelOverlap > 0 || best.reserveOverlap > 0)) continue;
          if (best.labelOverlap > 60 && item.def.shipKind !== 'battleship'
            && item.def.id !== selectedId) continue;
          placed.push({ id: item.def.id, text: item.def.text, kind: 'ship',
            selected: item.def.selected === true,
            size: item.size, pill: true, anchor: item.def.anchor, rect: best.rect,
            x: best.rect.x + best.rect.w / 2, y: best.rect.y + best.rect.h / 2 });
        }
      }
    };

    const ordered = [...defs].sort((a, b) => a.priority - b.priority
      || (a.id < b.id ? -1 : 1));
    // 選択艦名は最優先で置き、画面端チップ等に覆われないようにする
    if (selectedId) placeShips('selected');
    let shipsPlaced = false;
    for (const def of ordered) {
      if (!shipsPlaced && shipDefs.length && def.priority > 26) {
        placeShips('normal'); shipsPlaced = true;
      }
      placeDef(def);
    }
    if (!shipsPlaced && shipDefs.length) placeShips('normal');
    placeShips('solo');
    return placed;
  }
  function drawPlacedLabels(ctx, labels) {
    for (const label of labels) {
      const { rect, anchor } = label;
      const nearX = clamp(anchor.x, rect.x, rect.x + rect.w);
      const nearY = clamp(anchor.y, rect.y, rect.y + rect.h);
      if (label.kind !== 'edge_chip'
        && Math.hypot(anchor.x - nearX, anchor.y - nearY) > 6) {
        ctx.save();
        ctx.strokeStyle = 'rgba(232,244,255,0.55)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(anchor.x, anchor.y); ctx.lineTo(nearX, nearY);
        ctx.stroke();
        ctx.restore();
      }
      if (label.pill) {
        ctx.save();
        // 施設（第3波の主目標候補）は飛行場と色を分ける（監査2026-12-30）
        ctx.fillStyle = label.selected ? 'rgba(74,52,8,0.92)'
          : label.kind === 'edge_chip' ? 'rgba(11,29,48,0.88)'
          : label.kind === 'facility' ? 'rgba(56,36,10,0.82)' : 'rgba(11,29,48,0.72)';
        ctx.strokeStyle = label.selected ? '#ffd166'
          : label.kind === 'facility'
          ? 'rgba(245,158,11,0.75)' : 'rgba(125,211,252,0.5)';
        ctx.lineWidth = label.selected ? 2.2 : 0.8;
        const r = Math.min(7, rect.h / 2);
        ctx.beginPath();
        ctx.moveTo(rect.x + r, rect.y);
        ctx.lineTo(rect.x + rect.w - r, rect.y);
        ctx.arc(rect.x + rect.w - r, rect.y + r, r, -Math.PI / 2, 0);
        ctx.lineTo(rect.x + rect.w, rect.y + rect.h - r);
        ctx.arc(rect.x + rect.w - r, rect.y + rect.h - r, r, 0, Math.PI / 2);
        ctx.lineTo(rect.x + r, rect.y + rect.h);
        ctx.arc(rect.x + r, rect.y + rect.h - r, r, Math.PI / 2, Math.PI);
        ctx.lineTo(rect.x, rect.y + r);
        ctx.arc(rect.x + r, rect.y + r, r, Math.PI, Math.PI * 1.5);
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.restore();
      }
      const color = label.selected ? '#ffe9a8'
        : label.kind === 'facility' ? '#ffcf87'
        : label.kind === 'airfield' || label.kind === 'edge_chip' ? '#ffe9a8'
        : label.featureKind === 'terrain' ? '#cfe3c2' : '#e8f4ff';
      drawLabel(ctx, label.text, label.x, label.y, color, label.size);
    }
  }


  // ブラッシュアップ（推し案A・暗色適応、2026-12-30本人が確定）。
  // 参考図の要素（浅瀬の縁・植生/市街/畑/山地/道路・入り江名・位置図と凡例・
  // 濃紺の艦影）を暗色UIのまま取り入れる。質感は決定的配置の見た目のみで、
  // 陸/水判定・当たり判定・戦闘解決・セーブ形式には触れない。
  const seededRand = (seed) => {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  // 植生・畑は初期化時に固定配置する（パン／ズームで模様が泳がない。
  // 画面外点の乱数消費で列がずれる欠陥の修正。監査2026-12-30）
  const VEGETATION_POINTS = (() => {
    const rng = seededRand(7); const pts = [];
    for (let i = 0; i < 340; i++) {
      const lat = BOUNDS.minLat + rng() * (BOUNDS.maxLat - BOUNDS.minLat);
      const lon = BOUNDS.minLon + rng() * (BOUNDS.maxLon - BOUNDS.minLon);
      const r = 2 + rng() * 7;
      // 乾燥したエワ平原とフォード島・飛行場周辺は薄くする
      if (lon < -158.02 && lat < 21.36 && i % 3 !== 0) continue;
      if (AIRFIELDS.some((a) => Math.abs(a.lat - lat) < 0.012
        && Math.abs(a.lon - lon) < 0.016)) continue;
      pts.push({ lat, lon, r, tone: i % 3 });
    }
    return Object.freeze(pts);
  })();
  const FIELD_PATCHES = (() => {
    const rng = seededRand(21); const patches = [];
    for (let i = 0; i < 26; i++) {
      // 中央平原（ワイパフ〜ワヒアワ）とエワ平原の畑。山麓・市街を避ける
      const ewaSide = i >= 20;
      const lat = ewaSide ? 21.325 + rng() * 0.045 : 21.405 + rng() * 0.07;
      const lon = ewaSide ? -158.075 + rng() * 0.045 : -158.025 + rng() * 0.075;
      patches.push({ lat, lon, fw: 0.25 + rng() * 0.35, fh: 0.12 + rng() * 0.18 });
    }
    return Object.freeze(patches);
  })();
  const URBAN_PATCHES = Object.freeze([
    [21.310, -157.858, 1.5, 0.55], [21.400, -157.9602, 0.45, 0.26],
    [21.384, -157.925, 0.42, 0.24], [21.386, -158.009, 0.4, 0.22],
    [21.345, -157.9422, 0.85, 0.5], [21.319, -157.920, 0.55, 0.3],
    [21.502, -158.023, 0.45, 0.26], [21.322, -158.049, 0.4, 0.24]
  ]);
  const ROAD_LINES = Object.freeze([
    // 入り江の奥より北を回る回廊（監査2026-12-31: 旧経路は中・西入り江を
    // 横切り、陸地クリップで岸で途切れていた。全区間が陸側）
    [[21.310, -157.845], [21.330, -157.885], [21.355, -157.915], [21.384, -157.925],
      [21.408, -157.942], [21.418, -157.958], [21.424, -157.972], [21.438, -157.985],
      [21.440, -158.005], [21.425, -158.016], [21.405, -158.016], [21.386, -158.009]],
    [[21.386, -158.009], [21.360, -158.030], [21.322, -158.049]],
    // ワヒアワ方面への支線
    [[21.438, -157.985], [21.460, -158.005], [21.502, -158.023]]
  ]);
  // オアフ鉄道（1941年時点で存在。道路回廊の内陸側を模式的に通す。
  // 本線ホノルル→ワイパフ→エワ方面とワヒアワ支線。全区間が陸側）
  const RAIL_LINES = Object.freeze([
    [[21.318, -157.858], [21.340, -157.890], [21.362, -157.918],
      [21.390, -157.930], [21.412, -157.950], [21.422, -157.966],
      [21.430, -157.978], [21.442, -157.990], [21.444, -158.008],
      [21.430, -158.020], [21.410, -158.020], [21.390, -158.012],
      [21.370, -158.035], [21.345, -158.055], [21.322, -158.070]],
    [[21.442, -157.990], [21.460, -158.010], [21.502, -158.023]]
  ]);
  const RIDGE_LINES = Object.freeze([
    [[21.52, -157.83], [21.47, -157.855], [21.42, -157.87], [21.38, -157.86], [21.35, -157.835]],
    [[21.52, -158.105], [21.48, -158.10], [21.44, -158.105], [21.40, -158.095], [21.36, -158.10]]
  ]);
  function drawLandTexture(ctx, w, h, view, pxPerNm) {
    ctx.save();
    ctx.beginPath();
    tracePolygon(ctx, LAND_POLYGON, w, h, view);
    tracePolygon(ctx, FORD_POLYGON, w, h, view);
    for (const polygon of ISLAND_POLYGONS) tracePolygon(ctx, polygon, w, h, view);
    if (typeof ctx.clip === 'function') ctx.clip();
    for (const pt of VEGETATION_POINTS) {
      const p = geoToPixel(pt.lat, pt.lon, w, h, view);
      if (p.x < -12 || p.x > w + 12 || p.y < -12 || p.y > h + 12) continue;
      ctx.fillStyle = ['rgba(255,255,220,0.05)', 'rgba(20,50,25,0.10)',
        'rgba(140,170,90,0.07)'][pt.tone];
      ctx.beginPath();
      if (typeof ctx.ellipse === 'function') ctx.ellipse(p.x, p.y, pt.r, pt.r * 0.6, 0, 0, Math.PI * 2);
      else ctx.arc(p.x, p.y, pt.r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const [lat, lon, rx, ry] of URBAN_PATCHES) {
      const p = geoToPixel(lat, lon, w, h, view);
      ctx.fillStyle = 'rgba(150,138,104,0.22)';
      ctx.beginPath();
      if (typeof ctx.ellipse === 'function') {
        ctx.ellipse(p.x, p.y, rx * pxPerNm, ry * pxPerNm, 0, 0, Math.PI * 2);
      } else ctx.arc(p.x, p.y, rx * pxPerNm, 0, Math.PI * 2);
      ctx.fill();
    }
    if (pxPerNm >= 28) {
      // 市街の街路格子（5a。市街パッチ内だけに切り取る模式配置）
      URBAN_PATCHES.forEach(([lat, lon, rx, ry], patchIdx) => {
        // 工廠・ヒッカム・エワの基地パッチには市街格子を入れない（監査2026-12-30）
        if ([4, 5, 7].includes(patchIdx)) return;
        const p = geoToPixel(lat, lon, w, h, view);
        const ew = rx * pxPerNm; const eh = ry * pxPerNm;
        if (ew < 18) return;
        ctx.save();
        ctx.beginPath();
        if (typeof ctx.ellipse === 'function') {
          ctx.ellipse(p.x, p.y, ew, eh, 0, 0, Math.PI * 2);
        } else ctx.arc(p.x, p.y, ew, 0, Math.PI * 2);
        if (typeof ctx.clip === 'function') ctx.clip();
        // ホノルルはマウカ〜マカイ方向の斜め格子（約40度。監査2026-12-30）
        if (patchIdx === 0 && typeof ctx.translate === 'function') {
          ctx.translate(p.x, p.y); ctx.rotate((-40 * Math.PI) / 180);
          ctx.translate(-p.x, -p.y);
        }
        ctx.strokeStyle = 'rgba(232,224,196,0.28)'; ctx.lineWidth = 0.9;
        const step = Math.max(7, 0.09 * pxPerNm);
        const ext = ew + eh;
        ctx.beginPath();
        for (let gx = p.x - ext; gx <= p.x + ext; gx += step) {
          ctx.moveTo(gx, p.y - ext); ctx.lineTo(gx, p.y + ext);
        }
        for (let gy = p.y - ext; gy <= p.y + ext; gy += step) {
          ctx.moveTo(p.x - ext, gy); ctx.lineTo(p.x + ext, gy);
        }
        ctx.stroke();
        ctx.restore();
      });
    }
    for (const patch of FIELD_PATCHES) {
      const p = geoToPixel(patch.lat, patch.lon, w, h, view);
      const fw = patch.fw * pxPerNm; const fh = patch.fh * pxPerNm;
      ctx.fillStyle = 'rgba(112,132,70,0.30)';
      ctx.fillRect(p.x, p.y, fw, fh);
      ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = 0.7;
      ctx.strokeRect(p.x, p.y, fw, fh);
      if (pxPerNm >= 28) {
        // 畑の畝（5a。決定的な等間隔線）
        ctx.save();
        ctx.strokeStyle = 'rgba(60,84,40,0.45)'; ctx.lineWidth = 0.8;
        const step = Math.max(4, 0.05 * pxPerNm);
        ctx.beginPath();
        for (let fx = step; fx < fw; fx += step) {
          ctx.moveTo(p.x + fx, p.y); ctx.lineTo(p.x + fx, p.y + fh);
        }
        ctx.stroke();
        ctx.restore();
      }
    }
    if (pxPerNm >= 28) {
      // 等高線状の山地陰影（5a。稜線を両側へずらした平行線で段を示す）
      for (const line of RIDGE_LINES) {
        for (const off of [-0.022, -0.011, 0.011, 0.022]) { // 平原・市街へ入り込まない幅（監査2026-12-30）
          ctx.save();
          ctx.strokeStyle = `rgba(30,52,34,${0.34 - Math.abs(off) * 3})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          line.forEach(([lat, lon], i) => {
            const p = geoToPixel(lat, lon + off, w, h, view);
            if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
          });
          ctx.stroke();
          ctx.restore();
        }
      }
    }
    ctx.strokeStyle = 'rgba(38,62,40,0.75)';
    ctx.lineWidth = Math.max(1.4, pxPerNm * 0.035);
    for (const line of RIDGE_LINES) {
      ctx.beginPath();
      line.forEach(([lat, lon], i) => {
        const p = geoToPixel(lat, lon, w, h, view);
        if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      });
      ctx.stroke();
      ctx.save();
      ctx.strokeStyle = 'rgba(38,62,40,0.38)'; ctx.lineWidth = 1;
      for (const [lat, lon] of line) {
        const p = geoToPixel(lat, lon, w, h, view);
        for (const side of [-1, 1]) {
          for (let t = 1; t <= 3; t++) {
            ctx.beginPath();
            ctx.moveTo(p.x + side * t * 6, p.y + t * 3);
            ctx.lineTo(p.x + side * (t * 6 + 10), p.y + t * 3 + 8);
            ctx.stroke();
          }
        }
      }
      ctx.restore();
    }
    ctx.strokeStyle = 'rgba(220,210,180,0.30)';
    ctx.lineWidth = Math.max(1, pxPerNm * 0.02);
    for (const line of ROAD_LINES) {
      ctx.beginPath();
      line.forEach(([lat, lon], i) => {
        const p = geoToPixel(lat, lon, w, h, view);
        if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      });
      ctx.stroke();
    }
    if (pxPerNm >= 28) {
      const railLines = RAIL_LINES;
      ctx.save();
      ctx.strokeStyle = 'rgba(24,24,28,0.85)';
      ctx.lineWidth = Math.max(1.2, pxPerNm * 0.016);
      for (const rail of railLines) {
        ctx.beginPath();
        rail.forEach(([lat, lon], i) => {
          const p = geoToPixel(lat, lon, w, h, view);
          if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
        });
        ctx.stroke();
      }
      // 枕木の刻み
      ctx.strokeStyle = 'rgba(220,210,180,0.55)'; ctx.lineWidth = 1;
      ctx.beginPath();
      for (const rail of railLines) for (let i = 0; i < rail.length - 1; i++) {
        const pa = geoToPixel(rail[i][0], rail[i][1], w, h, view);
        const pb = geoToPixel(rail[i + 1][0], rail[i + 1][1], w, h, view);
        const segLen = Math.hypot(pb.x - pa.x, pb.y - pa.y);
        const steps = Math.max(1, Math.floor(segLen / Math.max(6, 0.07 * pxPerNm)));
        const nx = segLen > 0 ? -(pb.y - pa.y) / segLen : 0;
        const ny = segLen > 0 ? (pb.x - pa.x) / segLen : 0;
        for (let t = 1; t < steps; t++) {
          const cx = pa.x + ((pb.x - pa.x) * t) / steps;
          const cy = pa.y + ((pb.y - pa.y) * t) / steps;
          ctx.moveTo(cx - nx * 2.5, cy - ny * 2.5);
          ctx.lineTo(cx + nx * 2.5, cy + ny * 2.5);
        }
      }
      ctx.stroke();
      ctx.restore();
    }
    if (pxPerNm >= 20) {
      const bRng = seededRand(11);
      const clusters = [[21.347, -157.9458, 22, 0.09], [21.353, -157.933, 10, 0.05],
        [21.363, -157.963, 12, 0.06], [21.319, -157.918, 10, 0.07],
        [21.483, -158.037, 8, 0.06]];
      ctx.fillStyle = 'rgba(146,104,84,0.85)';
      for (const [lat, lon, n, spread] of clusters) {
        for (let i = 0; i < n; i++) {
          const gLat = lat + (bRng() + bRng() - 1) * spread * 0.6;
          const gLon = lon + (bRng() + bRng() - 1) * spread;
          const p = geoToPixel(gLat, gLon, w, h, view);
          const bw = Math.max(2.5, (0.02 + bRng() * 0.035) * pxPerNm);
          ctx.fillRect(p.x - bw / 2, p.y - bw * 0.3, bw, bw * 0.6);
        }
      }
    }
    ctx.restore();
  }
  // オアフ島位置図と凡例の矩形（全体＋初期表示のみ。縦画面では縮小版を出す。
  // ラベル配置の予約・クリック遮断と同条件にするため共通化）
  function insetLegendRect(w, h, pxPerNm) {
    if (!Number.isFinite(w) || !Number.isFinite(h) || !Number.isFinite(pxPerNm)
      || pxPerNm >= 45 || w < 300 || h < 260) return null;
    const compact = w < 520;
    // 項目12（2026-12-31）: 判読できない注記2行を外してwikiへ寄せ、
    // 地図の占有を下げる。クリック遮断・ラベル予約も同じ矩形に追随する
    const bw = compact ? 86 : 102; // 監査2026-12-31: 「病院船（対象外）」が収まる幅
    const bh = compact ? 66 : 102;
    return { x: w - bw - 8, y: 54, w: bw, h: bh, compact };
  }
  // オアフ島位置図と凡例（全体＋初期表示のみ。拡大時は画面を占有するため隠す）
  function drawInsetLegend(ctx, w, h, pxPerNm) {
    const rect = insetLegendRect(w, h, pxPerNm);
    if (!rect) return;
    const bw = rect.w; const bh = rect.h; const x0 = rect.x; const y0 = rect.y;
    const islandH = rect.compact ? 10 : 20;
    ctx.save();
    ctx.fillStyle = 'rgba(8,26,44,0.82)';
    ctx.strokeStyle = 'rgba(125,211,252,0.55)'; ctx.lineWidth = 1;
    ctx.fillRect(x0, y0, bw, bh);
    ctx.strokeRect(x0, y0, bw, bh);
    const island = [[0.08, 0.42], [0.2, 0.22], [0.42, 0.1], [0.68, 0.14], [0.9, 0.34],
      [0.94, 0.52], [0.78, 0.68], [0.55, 0.74], [0.3, 0.68], [0.12, 0.56]];
    ctx.beginPath();
    island.forEach(([fx, fy], i) => {
      const x = x0 + 8 + fx * (bw - 16); const y = y0 + 8 + fy * islandH;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fillStyle = 'rgba(86,118,74,0.95)'; ctx.fill();
    ctx.strokeStyle = '#d8c696'; ctx.stroke();
    const mx = x0 + 8 + 0.52 * (bw - 16); const my = y0 + 8 + 0.7 * islandH;
    ctx.fillStyle = '#ffd166';
    ctx.beginPath(); ctx.arc(mx, my, 3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e8f4ff';
    ctx.font = `bold ${rect.compact ? 8 : 9}px sans-serif`;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('オアフ島・真珠湾', x0 + (rect.compact ? 6 : 8),
      y0 + islandH + (rect.compact ? 9 : 12));
    // 項目17: 魚雷が届く艦の△印と赤い進入矢印の意味を凡例で示す
    const rows = [['#1c2c3e', '大型艦'], ['#1c2c3e', '小型・補助艦'],
      ['#f4f6f8', '病院船（対象外）'],
      ['#ffe9a8', '飛行場・施設'],
      ['#7dd3fc', rect.compact ? '△魚雷可' : '△魚雷が届く艦'],
      ['#ff8a7a', rect.compact ? '→進入方向' : '赤矢印=進入方向']];
    rows.forEach(([color, text], i) => {
      const y = y0 + islandH + (rect.compact ? 15 : 22) + i * (rect.compact ? 7.2 : 10);
      ctx.fillStyle = color;
      if (i < 3) {
        ctx.fillRect(x0 + (rect.compact ? 6 : 8), y - 2,
          rect.compact ? (i === 0 ? 13 : 9) : (i === 0 ? 18 : 12), 4);
        if (i === 2) {
          // 病院船は白い船体＋赤十字（地図上の描画と同じ印）
          ctx.fillStyle = '#d92b2b';
          const cx = x0 + (rect.compact ? 10.5 : 14);
          ctx.fillRect(cx - 1, y - 3, 2, 6);
          ctx.fillRect(cx - 3, y - 1, 6, 2);
        }
      } else if (i === 4) {
        // 魚雷が届く艦の△印（地図上の印と同じ形）
        const tx = x0 + (rect.compact ? 11 : 14);
        ctx.beginPath(); ctx.moveTo(tx, y - 4); ctx.lineTo(tx - 4, y + 3);
        ctx.lineTo(tx + 4, y + 3); ctx.closePath(); ctx.strokeStyle = color;
        ctx.lineWidth = 1.4; ctx.stroke();
      } else if (i === 5) {
        // 日本軍攻撃隊の進入矢印（地図上の赤矢印と同じ形）
        const ax = x0 + (rect.compact ? 6 : 8);
        ctx.strokeStyle = color; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(ax, y);
        ctx.lineTo(ax + (rect.compact ? 10 : 14), y); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(ax + (rect.compact ? 13 : 18), y);
        ctx.lineTo(ax + (rect.compact ? 8 : 12), y - 3.5);
        ctx.lineTo(ax + (rect.compact ? 8 : 12), y + 3.5);
        ctx.closePath(); ctx.fill();
      } else {
        ctx.beginPath(); ctx.arc(x0 + (rect.compact ? 8 : 11), y, 3, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffcf87';
        ctx.beginPath(); ctx.arc(x0 + (rect.compact ? 15 : 19), y, 3, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = '#dbe7f2'; ctx.font = `${rect.compact ? 8 : 9}px sans-serif`;
      ctx.fillText(text, x0 + (rect.compact ? 22 : 30), y);
    });
    ctx.restore();
  }

  // 水面の細部（5a）: 水深の段・浚渫航路・航路標識ブイ。
  // 航路は湾口→主水道→工廠側の模式線で、判定には使わない。
  const CHANNEL_LINES = Object.freeze([
    [[21.252, -157.982], [21.295, -157.976], [21.323, -157.968],
      [21.340, -157.960], [21.352, -157.953], [21.356, -157.9499]],
    [[21.352, -157.953], [21.354, -157.9499], [21.357, -157.9436]],
    // フォード島西岸の水域を通す（従来は島の陸上を横切った。監査2026-12-30）
    [[21.340, -157.960], [21.348, -157.968], [21.358, -157.970],
      [21.372, -157.968]]
  ]);
  function drawWaterDetail(ctx, w, h, view, pxPerNm) {
    const detail = lodDetail(pxPerNm);
    if (detail < 1) return;
    ctx.save();
    // 水深の段: 海岸沿いの浅瀬帯の内側にもう一段淡い帯を重ねる
    ctx.strokeStyle = 'rgba(90,170,200,0.16)';
    ctx.lineWidth = clamp(0.22 * pxPerNm, 6, 34);
    for (const line of [COAST_POLYLINE, FORD_POLYGON, ...ISLAND_POLYGONS]) {
      ctx.beginPath();
      line.forEach(([lat, lon], i) => {
        const p = geoToPixel(lat, lon, w, h, view);
        if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      });
      ctx.closePath();
      ctx.stroke();
    }
    // 浚渫航路（深い水路を濃色で示す）
    ctx.strokeStyle = 'rgba(6,38,66,0.55)';
    ctx.lineWidth = clamp(0.09 * pxPerNm, 3, 16);
    ctx.lineCap = 'round';
    for (const line of CHANNEL_LINES) {
      ctx.beginPath();
      line.forEach(([lat, lon], i) => {
        const p = geoToPixel(lat, lon, w, h, view);
        if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      });
      ctx.stroke();
    }
    if (detail >= 2) {
      // 航路の縁の破線
      ctx.strokeStyle = 'rgba(170,215,240,0.35)';
      ctx.lineWidth = 1;
      if (ctx.setLineDash) ctx.setLineDash([5, 5]);
      // 両縁へオフセットして引く（中心線をなぞらない。監査2026-12-30）
      for (const line of CHANNEL_LINES) {
        const pts = line.map(([lat, lon]) => geoToPixel(lat, lon, w, h, view));
        for (const sideSign of [-1, 1]) {
          ctx.beginPath();
          pts.forEach((p, i) => {
            const q = pts[Math.min(i + 1, pts.length - 1)];
            const r = pts[Math.max(i - 1, 0)];
            const segLen = Math.hypot(q.x - r.x, q.y - r.y) || 1;
            const nx = (-(q.y - r.y) / segLen) * sideSign
              * clamp(0.045 * pxPerNm, 2, 8);
            const ny = ((q.x - r.x) / segLen) * sideSign
              * clamp(0.045 * pxPerNm, 2, 8);
            if (i === 0) ctx.moveTo(p.x + nx, p.y + ny);
            else ctx.lineTo(p.x + nx, p.y + ny);
          });
          ctx.stroke();
        }
      }
      if (ctx.setLineDash) ctx.setLineDash([]);
    }
    // 航路標識ブイ（航路沿いに左右交互。模式配置）
    let buoyIndex = 0;
    for (const line of CHANNEL_LINES) {
      for (let i = 0; i < line.length - 1; i++) {
        const pa = geoToPixel(line[i][0], line[i][1], w, h, view);
        const pb = geoToPixel(line[i + 1][0], line[i + 1][1], w, h, view);
        const segLen = Math.hypot(pb.x - pa.x, pb.y - pa.y);
        const steps = Math.max(1, Math.floor(segLen / Math.max(26, 0.55 * pxPerNm)));
        const nx = segLen > 0 ? -(pb.y - pa.y) / segLen : 0;
        const ny = segLen > 0 ? (pb.x - pa.x) / segLen : 0;
        for (let t = 1; t <= steps; t++) {
          const side = buoyIndex % 2 === 0 ? 1 : -1;
          const off = clamp(0.045 * pxPerNm, 3, 12) * side;
          const cx = pa.x + ((pb.x - pa.x) * t) / (steps + 1) + nx * off;
          const cy = pa.y + ((pb.y - pa.y) * t) / (steps + 1) + ny * off;
          if (cx < -6 || cx > w + 6 || cy < -6 || cy > h + 6) { buoyIndex++; continue; }
          ctx.beginPath();
          ctx.arc(cx, cy, detail >= 2 ? 2.6 : 1.9, 0, Math.PI * 2);
          // 1941年の米国側方標識は入港時右舷=赤・左舷=黒（緑は1980年代のIALA転換後。監査2026-12-30）
          ctx.fillStyle = side > 0 ? '#e05252' : '#20242a';
          ctx.fill();
          ctx.strokeStyle = side > 0 ? 'rgba(8,24,40,0.8)' : 'rgba(230,238,246,0.9)'; ctx.lineWidth = 0.7; ctx.stroke();
          buoyIndex++;
        }
      }
    }
    ctx.restore();
  }


  // 光と空気（5d・推し案「薄く・粗く・隠さない」2026-12-30本人が確定）。
  // 煙・炎・油膜・対空砲火・水柱・雲は演出で、損傷の正確な位置・量、
  // 対空砲の基数、残存戦力は示さない。入力は粗い段階のみ
  // （shipStates/airfieldStates/facilityStatesの0〜3・1/8刻み、
  // atmosphere={minute, aaLevel 0〜3}）。決定的生成で再描画でも泳がず、
  // ラベル配置の障害物には入れない（ラベルは煙・光より手前に描く）。
  const CLOUD_PATCHES = Object.freeze([
    [21.475, -157.875, 0.85], [21.435, -157.895, 0.65], [21.395, -157.865, 0.5],
    [21.475, -158.085, 0.7], [21.425, -158.095, 0.55], [21.505, -157.965, 0.6]
  ]);
  function drawClouds(ctx, w, h, view, pxPerNm, minute) {
    // 雲影は太陽方位の反対側へ落とす（朝は北西、第3波の午後は北北東）。
    // 雲そのものは山地にかかる地形性雲として位置・量を固定する模式。
    const light = lightAtMinute(minute);
    const rad = (light.azimuthDeg * Math.PI) / 180;
    const shadowDx = -Math.sin(rad); const shadowDy = Math.cos(rad);
    ctx.save();
    for (const [lat, lon, scale] of CLOUD_PATCHES) {
      const p = geoToPixel(lat, lon, w, h, view);
      const rx = clamp(0.55 * scale * pxPerNm, 14, 130);
      const ry = rx * 0.32;
      const marginX = rx * 1.4; const marginY = ry * 2.2;
      if (p.x < -marginX || p.x > w + marginX
        || p.y < -marginY || p.y > h + marginY) continue;
      ctx.fillStyle = 'rgba(8,18,30,0.16)';
      ctx.beginPath();
      if (typeof ctx.ellipse === 'function') {
        ctx.ellipse(p.x + shadowDx * rx * 0.28, p.y + shadowDy * ry * 0.7,
          rx, ry, -0.18, 0, Math.PI * 2);
      } else {
        ctx.arc(p.x + shadowDx * rx * 0.28, p.y + shadowDy * ry * 0.7,
          ry, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.fillStyle = 'rgba(225,238,248,0.13)';
      for (const [dx, dy, r] of [[-0.45, 0.1, 0.55], [0, -0.12, 0.75], [0.45, 0.08, 0.5]]) {
        ctx.beginPath();
        if (typeof ctx.ellipse === 'function') {
          ctx.ellipse(p.x + dx * rx, p.y + dy * ry, rx * r, ry * r * 1.5, -0.1, 0, Math.PI * 2);
        } else ctx.arc(p.x + dx * rx, p.y + dy * ry, ry * r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
  // 黒煙v2（火災ビジュアル改善2026-12-31・試作v2を本人が確定）:
  // もこもこした塊（不規則な大小の円22個以上）の重なり。外縁は灰色、
  // 芯はほぼ黒、根元はほぼ不透明、末端は灰色にほぐれて離れた薄い
  // 残り煙を置く。煙柱は立ち上がりながら北東貿易風で南西へ倒れる
  // （高さの画面上投影と合成するため画面上は左上へ立ち上がる）。
  // levelは0〜3の粗い段階のみ。ぼかしは使わず半透明の重なりで濃淡を作る。
  // 決定的な疑似乱数（源ごとのシード）で毎回同じ形にし、ゲームの
  // 乱数列は消費しない。lengthScaleは初期表示の上限（強い順4本まで
  // 全長、残り55%）による短縮率。
  function smokeLengthScales(levels, capActive, fullCount, restScale) {
    const scales = (Array.isArray(levels) ? levels : []).map(() => 1);
    if (!capActive) return scales;
    const full = Number.isFinite(fullCount) ? Math.max(0, fullCount) : 4;
    const rest = Number.isFinite(restScale)
      ? clampState(restScale, 0.3, 1) : 0.55;
    const order = scales.map((_, i) => i)
      .filter((i) => Math.round(clampState(levels[i], 0, 3)) > 0)
      .sort((a, b) => (clampState(levels[b], 0, 3)
        - clampState(levels[a], 0, 3)) || (a - b));
    order.forEach((idx, rank) => { if (rank >= full) scales[idx] = rest; });
    return scales;
  }
  function drawSmokePlume(ctx, x, y, pxPerNm, level, seed, lengthScale) {
    const lv = Math.round(clampState(level, 0, 3));
    if (lv <= 0) return;
    const scale = clampState(lengthScale == null ? 1 : lengthScale, 0.3, 1);
    const rng = seededRand(seed);
    const length = Math.min(215,
      clamp(1.05 * pxPerNm, 32, 175) * (0.55 + lv * 0.3)) * scale;
    const clusters = Math.max(3,
      Math.round((3 + lv * 2) * (scale < 1 ? 0.75 : 1)));
    // 軸方向: 上への投影＋南西への倒れ
    const dirX = -0.72; const dirY = -0.69;
    ctx.save();
    for (let i = 0; i < clusters; i++) {
      const t = clusters > 1 ? i / (clusters - 1) : 0;
      const cx = x + dirX * length * t + (rng() - 0.5) * length * 0.06;
      const cy = y + dirY * length * t + (rng() - 0.5) * length * 0.05;
      // 項目12: 初期表示域では塊の半径だけ0.8倍にし、隣艦・目標群を
      // 覆いにくくする。濃度（不透明度）と塊の形は確定水準のまま
      const widthScale = pxPerNm < 45 ? 0.8 : 1;
      const r = length * (0.17 + t * 0.2) * (0.8 + lv * 0.12) * widthScale;
      // 根元ほぼ黒・不透明度0.98 → 末端灰色・0.52へほぐれる
      const coreShade = Math.round(6 + t * 34);
      const coreAlpha = 0.98 - t * 0.46;
      const lobes = 24;
      for (let k = 0; k < lobes; k++) {
        const ang = rng() * Math.PI * 2;
        const dist = Math.sqrt(rng()) * r * 0.78;
        const lx = cx + Math.cos(ang) * dist;
        const ly = cy + Math.sin(ang) * dist * 0.82;
        const lr = r * (0.3 + rng() * 0.42);
        const outer = dist > r * 0.5;
        const shade = outer ? coreShade + 30 : coreShade;
        const alpha = outer ? coreAlpha * 0.55 : coreAlpha;
        ctx.beginPath();
        ctx.arc(lx, ly, lr, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${shade},${shade + 3},${shade + 9},${alpha.toFixed(3)})`;
        ctx.fill();
      }
      // 上縁の薄い受光（雲・綿に見えないよう薄く少なく）
      ctx.strokeStyle = 'rgba(175,198,220,0.16)';
      ctx.lineWidth = Math.max(1, r * 0.07);
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.92, Math.PI * 1.05, Math.PI * 1.55);
      ctx.stroke();
      // 根元付近の下縁に炎の照り返し
      if (t < 0.3) {
        ctx.strokeStyle = 'rgba(255,130,50,0.35)';
        ctx.lineWidth = Math.max(1, r * 0.09);
        ctx.beginPath();
        ctx.arc(cx, cy, r * 0.88, Math.PI * 0.15, Math.PI * 0.6);
        ctx.stroke();
      }
    }
    // 末端の離れた薄い残り煙
    for (let i = 0; i < 3; i++) {
      const t = 1.12 + i * 0.16;
      const cx = x + dirX * length * t + (rng() - 0.5) * length * 0.14;
      const cy = y + dirY * length * t + (rng() - 0.5) * length * 0.08;
      const r = length * (0.2 - i * 0.035) * (pxPerNm < 45 ? 0.8 : 1);
      for (let k = 0; k < 8; k++) {
        const ang = rng() * Math.PI * 2;
        const dist = Math.sqrt(rng()) * r * 0.7;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(ang) * dist, cy + Math.sin(ang) * dist * 0.8,
          r * (0.32 + rng() * 0.35), 0, Math.PI * 2);
        ctx.fillStyle = `rgba(72,78,88,${(0.3 - i * 0.07).toFixed(3)})`;
        ctx.fill();
      }
    }
    ctx.restore();
  }
  // 炎の舌（火災ビジュアル改善）: 艦体上部に艦影の向きへ沿って複数点。
  // 段階1小火災・2大火災・3全艦炎上で点数と高さを変える。黄〜橙の
  // 舌形で、損傷の橙×印（直線）・沈没赤◆印と形で区別する。
  // 損傷印はUI側で炎より後に描かれる。決定的生成で泳がない。
  function drawFlameTongues(ctx, x, y, headingDeg, span, stage, pxPerNm, seed) {
    const lv = Math.round(clampState(stage, 0, 3));
    if (lv <= 0) return;
    const rng = seededRand(seed);
    const count = [0, 4, 7, 11][lv];
    const height = clamp(0.3 * pxPerNm, 7, 36) * (0.65 + lv * 0.32);
    const width = Math.max(span, 10 + lv * 6);
    // 根元の並びだけ艦影の向き（headingDeg）に沿わせ、舌そのものは
    // 画面上へ立てる。座標系ごと回転すると南西向きの艦（係留艦の
    // 過半）で炎が横・下向きになるため回転は使わない（監査2026-12-31）。
    const rad = ((Number.isFinite(headingDeg) ? headingDeg : 0)
      * Math.PI) / 180;
    const axisX = Math.sin(rad); const axisY = -Math.cos(rad);
    ctx.save();
    for (let i = 0; i < count; i++) {
      const fx = count > 1 ? -0.42 + (0.84 * i) / (count - 1) : 0;
      const along = fx * width + (rng() - 0.5) * width * 0.05;
      const bx = x + axisX * along;
      const by = y + axisY * along;
      const h = height * (0.65 + rng() * 0.6);
      const bw = Math.max(2.2, width / count) * (0.55 + rng() * 0.3);
      // 北東貿易風で風下（南西＝画面左）へわずかに倒れる舌
      const lean = -h * 0.16;
      const tongue = (scaleW, scaleH, style) => {
        ctx.beginPath();
        ctx.moveTo(bx - bw * scaleW, by);
        if (typeof ctx.quadraticCurveTo === 'function') {
          ctx.quadraticCurveTo(bx - bw * scaleW * 0.4,
            by - h * scaleH * 0.55, bx + lean * scaleH, by - h * scaleH);
          ctx.quadraticCurveTo(bx + bw * scaleW * 0.55,
            by - h * scaleH * 0.5, bx + bw * scaleW, by);
        } else {
          ctx.lineTo(bx + lean * scaleH, by - h * scaleH);
          ctx.lineTo(bx + bw * scaleW, by);
        }
        ctx.closePath();
        ctx.fillStyle = style;
        ctx.fill();
      };
      tongue(1, 1, 'rgba(234,88,12,0.92)');
      tongue(0.62, 0.78, 'rgba(249,115,22,0.95)');
      tongue(0.32, 0.5, 'rgba(253,224,71,0.95)');
    }
    ctx.restore();
  }
  // 二重係留ペア間の油火災の段階。表示の有無は、戦況報告で既に
  // 知らされる油火災の有無（oilFire 0/1）だけで決める。粗い段階
  // （油膜・炎・煙）は大きさにだけ使う。粗い段階だけから推測すると
  // 継続被害・照準悪化が起きていないペアにも油火災が見え、実状態と
  // 食い違うため（監査2026-12-31）。継続被害の真値条件は渡さない。
  function pairOilFireLevel(a, b) {
    if (!a || !b || a.departed || b.departed) return 0;
    const oil = Math.max(clampState(a.oil, 0, 3), clampState(b.oil, 0, 3));
    const flame = Math.max(clampState(a.flame, 0, 3),
      clampState(b.flame, 0, 3));
    const smoke = Math.max(clampState(a.smoke, 0, 3),
      clampState(b.smoke, 0, 3));
    const flagged = clampState(a.oilFire, 0, 1) > 0
      || clampState(b.oilFire, 0, 1) > 0;
    if (!flagged) return 0;
    return Math.max(1, Math.min(3, Math.round(Math.max(flame, smoke, oil - 1))));
  }
  // 大爆発の表示判定（火災ビジュアル改善）: 既存イベント記録
  // state.events の発火時clockと現在時刻の差で決める。攻撃解決は
  // ターン内で完結して時計が次ターン（+5分）へ進むため、表示時点
  // では差0〜5分のときだけ「爆発したターン」として出す。次ターン
  // 以降は黒煙と油火災へ減衰する。旧セーブ等でclockが読めない
  // 場合は出さない側へ倒す。返すのは艦ごとの粗い大きさ段階のみ。
  const EXPLOSION_EVENTS = Object.freeze({
    arizona_magazine: Object.freeze({ shipId: 'arizona', level: 3 }),
    shaw_explosion: Object.freeze({ shipId: 'shaw', level: 2 }),
    neosho_fire: Object.freeze({ shipId: 'neosho', level: 2 }),
    oglala_oil_fire: Object.freeze({ shipId: 'oglala', level: 2 }),
    pyro_magazine: Object.freeze({ shipId: 'pyro', level: 2 }),
    castor_lighter_explosion: Object.freeze({ shipId: 'castor', level: 2 }),
    curtiss_avgas_fire: Object.freeze({ shipId: 'curtiss', level: 2 }),
    dobbin_storage_fire: Object.freeze({ shipId: 'dobbin', level: 2 })
  });
  function coarseExplosionStates(events, minute) {
    const out = {};
    if (!events || typeof events !== 'object' || Array.isArray(events)
      || !Number.isFinite(minute) || minute < 0 || minute >= 24 * 60) {
      return out;
    }
    for (const [eventId, spec] of Object.entries(EXPLOSION_EVENTS)) {
      const record = events[eventId];
      const match = record && typeof record.clock === 'string'
        ? /^(\d{1,2}):(\d{2})$/.exec(record.clock.trim()) : null;
      if (!match) continue;
      // 改竄値（'8:99'・'24:00'等）は出さない側へ倒す（監査2026-12-31）
      if (Number(match[1]) > 23 || Number(match[2]) > 59) continue;
      const eventMinute = Number(match[1]) * 60 + Number(match[2]);
      const elapsed = minute - eventMinute;
      if (elapsed >= 0 && elapsed <= 5) out[spec.shipId] = spec.level;
    }
    return out;
  }
  // 大爆発の瞬間（静止画）: 火球＋閃光＋水柱＋衝撃の輪。
  // 爆発ターンだけ出し、アニメーションは入れない。
  function drawExplosion(ctx, x, y, pxPerNm, level, seed) {
    const lv = Math.round(clampState(level, 0, 3));
    if (lv <= 0) return;
    const rng = seededRand(seed);
    const r = clamp(0.34 * pxPerNm, 13, 62) * (0.7 + lv * 0.22);
    ctx.save();
    // 衝撃の輪
    ctx.strokeStyle = 'rgba(255,220,170,0.5)';
    ctx.lineWidth = Math.max(1, r * 0.05);
    ctx.beginPath(); ctx.arc(x, y - r * 0.35, r * 1.55, 0, Math.PI * 2);
    ctx.stroke();
    // 水柱（両脇）
    for (const side of [-1, 1]) {
      const sx = x + side * r * 1.15;
      const sh = r * (1.5 + rng() * 0.4);
      ctx.fillStyle = 'rgba(225,242,252,0.6)';
      ctx.beginPath();
      ctx.moveTo(sx - r * 0.22, y);
      ctx.lineTo(sx, y - sh);
      ctx.lineTo(sx + r * 0.22, y);
      ctx.closePath(); ctx.fill();
      ctx.beginPath();
      if (typeof ctx.ellipse === 'function') {
        ctx.ellipse(sx, y, r * 0.4, r * 0.12, 0, 0, Math.PI * 2);
      } else ctx.arc(sx, y, r * 0.25, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(225,242,252,0.45)'; ctx.fill();
    }
    // 火球（外側の暗い橙→橙→黄→白い芯）
    const ball = (radius, style) => {
      ctx.beginPath();
      ctx.arc(x, y - r * 0.35, radius, 0, Math.PI * 2);
      ctx.fillStyle = style; ctx.fill();
    };
    ball(r, 'rgba(154,52,18,0.9)');
    ball(r * 0.78, 'rgba(234,88,12,0.95)');
    ball(r * 0.55, 'rgba(251,191,36,0.97)');
    ball(r * 0.32, 'rgba(255,251,235,0.98)');
    // 閃光の放射線
    ctx.strokeStyle = 'rgba(255,214,140,0.75)';
    ctx.lineWidth = Math.max(1, r * 0.045);
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2 + rng() * 0.2;
      const inner = r * 1.05;
      const outer = r * (1.35 + rng() * 0.35);
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(ang) * inner, y - r * 0.35 + Math.sin(ang) * inner);
      ctx.lineTo(x + Math.cos(ang) * outer, y - r * 0.35 + Math.sin(ang) * outer);
      ctx.stroke();
    }
    ctx.restore();
  }
  // 損傷機の墜落（A案）: 発火ターンだけ、煙を引く機体の軌跡と
  // 小さな火球・黒煙を目標上に描く。艦名ラベルより下に描くため
  // ラベルは隠れない。渡されるのは粗い情報（目標座標・機種）だけ。
  function drawCrashAttacks(ctx, w, h, view, pxPerNm, opts) {
    if (!ctx || !opts || !Array.isArray(opts.crashAttacks)) return;
    for (const crash of opts.crashAttacks.slice(0, 2)) {
      if (!crash || !Number.isFinite(crash.lat) || !Number.isFinite(crash.lon)
        || crash.lat < BOUNDS.minLat - 0.1 || crash.lat > BOUNDS.maxLat + 0.1
        || crash.lon < BOUNDS.minLon - 0.1 || crash.lon > BOUNDS.maxLon + 0.1) {
        continue;
      }
      const p = geoToPixel(crash.lat, crash.lon, w, h, view);
      if (p.x < -160 || p.x > w + 160 || p.y < -160 || p.y > h + 160) continue;
      // 軌跡は北西側から目標へ吸い込まれる模式（進入方向の断定はしない）
      const reach = clamp(1.5 * pxPerNm, 38, 96);
      const sx = p.x - reach; const sy = p.y - reach * 0.72;
      const cx = p.x - reach * 0.42; const cy = p.y - reach * 0.62;
      const pointAt = (t) => ({
        x: (1 - t) * (1 - t) * sx + 2 * (1 - t) * t * cx + t * t * p.x,
        y: (1 - t) * (1 - t) * sy + 2 * (1 - t) * t * cy + t * t * p.y
      });
      ctx.save();
      // 煙の軌跡（後方ほど薄く細く、目標へ近づくほど濃く太く）
      for (let i = 0; i <= 14; i++) {
        const t = i / 14;
        const q = pointAt(t);
        const r = clamp(0.05 * pxPerNm, 2.2, 9) * (0.45 + t * 0.9);
        ctx.beginPath();
        ctx.arc(q.x, q.y, r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(28,30,36,${(0.16 + t * 0.5).toFixed(3)})`;
        ctx.fill();
      }
      // 煙を引く機体（軌跡の途中、目標方向へ機首を向ける）
      const plane = pointAt(0.62);
      const ahead = pointAt(0.72);
      const headingDeg = ((Math.atan2(ahead.x - plane.x, -(ahead.y - plane.y))
        * 180) / Math.PI + 360) % 360;
      drawAircraft(ctx, plane.x, plane.y, {
        aircraftKey: Object.hasOwn(AIRCRAFT_TYPES, crash.aircraftKey)
          ? crash.aircraftKey : 'zero_21',
        wingspanPx: clamp(0.42 * pxPerNm, 18, 38),
        headingDeg, altitude: 0.12, damaged: 1,
        // 墜落機の影も時刻連動（取れなければ従来の西北西）
        minute: minuteFromOpts(opts)
      });
      // 小さな火球と黒煙（大爆発より一段小さい）
      const r = clamp(0.2 * pxPerNm, 8, 30);
      const ball = (radius, style, dy) => {
        ctx.beginPath();
        ctx.arc(p.x, p.y + dy, radius, 0, Math.PI * 2);
        ctx.fillStyle = style; ctx.fill();
      };
      ball(r * 1.25, 'rgba(24,26,32,0.55)', -r * 0.9);
      ball(r, 'rgba(154,52,18,0.9)', -r * 0.25);
      ball(r * 0.68, 'rgba(234,88,12,0.95)', -r * 0.25);
      ball(r * 0.4, 'rgba(251,191,36,0.97)', -r * 0.25);
      ctx.restore();
    }
  }
  // 重油流出（火災ビジュアル改善）: 黒い広がり＋縁の虹色薄膜の弧。
  // 風下（南西）へ細長く伸びる。陸地・フォード島・小島を除いた
  // 水面へクリップし、岸壁や島の上に乗せない。艦影より前に描く。
  function shipStatePixel(m, st, w, h, view) {
    // 艦影・ラベルと同じ shipDisplayState を正本にし、煙・油膜・炎・
    // 大爆発の源が艦影とずれない形にする
    const display = shipDisplayState(m, st);
    return geoToPixel(display.lat, display.lon, w, h, view);
  }
  function drawOilSlicks(ctx, w, h, view, opts) {
    if (!opts.shipStates) return;
    ctx.save();
    if (typeof ctx.clip === 'function' && typeof ctx.rect === 'function') {
      ctx.beginPath();
      ctx.rect(0, 0, w, h);
      tracePolygon(ctx, LAND_POLYGON, w, h, view);
      tracePolygon(ctx, FORD_POLYGON, w, h, view);
      for (const island of ISLAND_POLYGONS) tracePolygon(ctx, island, w, h, view);
      ctx.clip('evenodd');
    }
    const slickEllipse = (cx, cy, rx, ry, style) => {
      ctx.fillStyle = style;
      ctx.beginPath();
      if (typeof ctx.ellipse === 'function') {
        ctx.ellipse(cx, cy, rx, ry, -0.5, 0, Math.PI * 2);
      } else ctx.arc(cx, cy, rx * 0.6, 0, Math.PI * 2);
      ctx.fill();
    };
    for (const m of MOORINGS) {
      if (m.nonTarget || m.onMarineRailway) continue;
      const st = opts.shipStates[m.id];
      const lv = st ? Math.round(clampState(st.oil, 0, 3)) : 0;
      if (lv <= 0 || (st && st.departed)) continue;
      const p = shipStatePixel(m, st, w, h, view);
      const rx = clamp(0.17 * p.pxPerNm, 8, 56) * (0.55 + lv * 0.32);
      if (p.x < -rx * 2.4 || p.x > w + rx * 2.4
        || p.y < -rx || p.y > h + rx * 1.6) continue;
      const cx = p.x - rx * 0.3; const cy = p.y + rx * 0.22;
      // 風下（南西）へ伸びる尾
      slickEllipse(cx - rx * 0.85, cy + rx * 0.42, rx * 0.72, rx * 0.26,
        'rgba(10,10,16,0.34)');
      // 黒い広がりと濃い芯
      slickEllipse(cx, cy, rx, rx * 0.44, 'rgba(8,8,14,0.58)');
      slickEllipse(cx + rx * 0.12, cy - rx * 0.06, rx * 0.62, rx * 0.27,
        'rgba(4,4,8,0.62)');
      // 縁の虹色薄膜（細く薄い弧。派手にしない）
      const sheen = ['rgba(150,130,220,0.30)', 'rgba(90,190,220,0.26)',
        'rgba(220,170,90,0.24)'];
      sheen.forEach((style, i) => {
        ctx.strokeStyle = style;
        ctx.lineWidth = Math.max(0.8, rx * 0.03);
        ctx.beginPath();
        const rr = rx * (0.98 + i * 0.13);
        if (typeof ctx.ellipse === 'function') {
          ctx.ellipse(cx, cy, rr, rr * 0.44, -0.5,
            Math.PI * (0.55 + i * 0.22), Math.PI * (1.5 + i * 0.22));
        } else {
          ctx.arc(cx, cy, rr * 0.6, Math.PI * 0.6, Math.PI * 1.5);
        }
        ctx.stroke();
      });
    }
    ctx.restore();
  }
  // 煙・炎・大爆発の源は艦・飛行場・施設の粗い段階から。施設は損傷
  // した場合のみ煙が出る（第1・第2波で施設を狙えばその時点で燃える。
  // 既定目標には含まれない）。描画順は煙→炎→大爆発で、炎と艦名
  // ラベル（最前面）を煙に埋めない。シードは源の並びで固定し、
  // 状態オブジェクトの有無で模様が変わらない。
  function drawSmokeSources(ctx, w, h, view, pxPerNm, opts) {
    // 黒煙は源から左上へ最大約260px（残り煙含む）、大爆発の輪は
    // 半径約130px届くため、右・下の画面外マージンはその分取る。
    // 狭いとパン・ズームで煙の先端や輪が突然現れる（監査2026-12-31）。
    const onScreen = (p) => p.x > -230 && p.x < w + 270
      && p.y > -160 && p.y < h + 260;
    const sources = [];
    MOORINGS.forEach((m, i) => {
      if (m.nonTarget) return;
      const st = opts.shipStates ? opts.shipStates[m.id] : null;
      if (!st || st.departed) return;
      const lv = Math.round(clampState(st.smoke, 0, 3));
      const flame = Math.round(clampState(st.flame, 0, 3));
      if (lv <= 0 && flame <= 0) return;
      const p = shipStatePixel(m, st, w, h, view);
      if (!onScreen(p)) return;
      const len = clamp(0.16 * p.pxPerNm, 8, 64) * shipKindScale(m.kind);
      sources.push({ x: p.x, y: p.y, level: lv, flame,
        // 炎の根元の並びも出港中の艦首方位に合わせる
        headingDeg: shipDisplayState(m, st).headingDeg,
        span: len, seed: 4100 + i * 17 });
    });
    AIRFIELDS.forEach((af, i) => {
      const st = opts.airfieldStates ? opts.airfieldStates[af.id] || {} : {};
      const ratio = coarseDrawRatio(st.burnedRatio);
      if (ratio <= 0) return;
      // 根元は駐機場側へ寄せる（焼けた機影の位置に合わせる模式）
      const layout = AIRFIELD_LAYOUTS[af.id] || {};
      const [rootLat, rootLon] = localGeo(af.lat, af.lon,
        af.runwayHeadingDeg || 0, layout.apronCx || 0,
        (layout.apronSide || 1) * 0.09);
      const p = geoToPixel(rootLat, rootLon, w, h, view);
      if (!onScreen(p)) return;
      const lv = Math.max(1, Math.round(ratio * 3));
      sources.push({ x: p.x, y: p.y, level: lv, flame: lv,
        headingDeg: af.runwayHeadingDeg || 0,
        span: clamp(0.3 * pxPerNm, 14, 70),
        seed: 4100 + (MOORINGS.length + i) * 17 });
    });
    FACILITIES.forEach((f, i) => {
      const st = opts.facilityStates ? opts.facilityStates[f.id] || {} : {};
      const lv = Math.round(clampState(st.burning, 0, 3));
      if (lv <= 0) return;
      const p = geoToPixel(f.lat, f.lon, w, h, view);
      if (!onScreen(p)) return;
      sources.push({ x: p.x, y: p.y, level: lv, flame: lv,
        headingDeg: 80, span: clamp(0.22 * pxPerNm, 12, 54),
        seed: 4100 + (MOORINGS.length + AIRFIELDS.length + i) * 17 });
    });
    // 初期表示相当の倍率では濃い煙柱の上限を効かせる（強い順4本
    // まで全長、残り55%）。拡大時は画面内の源が限られるため全長。
    // 項目12: 初期表示域（45px/海里未満）は全長3本・残り45%まで
    // 絞り、多数炎上時の累積で目標群が埋まらないようにする
    // 上限の強い順は画面内（煙柱が届く範囲）の源だけで競わせる。
    // 画面外の強い煙が上限を消費すると画面内の煙が全部短縮側になり、
    // 効き方が不均一になる（監査2026-12-31）。範囲外は短縮側の長さ
    const capVisible = sources.map((s) => s.x > -60 && s.x < w + 120
      && s.y > -60 && s.y < h + 100);
    const capLevels = sources.map((s, i) => (capVisible[i] ? s.level : 0));
    const scales = pxPerNm < 45
      ? smokeLengthScales(capLevels, true, 3, 0.45)
      : smokeLengthScales(capLevels, pxPerNm < 100);
    const restScale = pxPerNm < 45 ? 0.45 : pxPerNm < 100 ? 0.55 : 1;
    sources.forEach((s, i) => { if (!capVisible[i]) scales[i] = restScale; });
    sources.forEach((s, i) => {
      if (s.level > 0) {
        drawSmokePlume(ctx, s.x, s.y, pxPerNm, s.level, s.seed, scales[i]);
      }
    });
    // 二重係留ペア間の油火災は艦間の水面に炎を立てる（煙より手前）
    if (opts.shipStates) {
      const seenPairs = new Set();
      for (const m of MOORINGS) {
        // オグララ・ヘレナはpairId無しだが、大火災イベント発火時だけ
        // 両艦間の海面火災を描く（oilFireフラグが無い既定経路では出ない）
        const mateId = m.pairId || (m.id === 'oglala' ? 'helena' : null);
        if (!mateId || m.berth === 'drydock') continue;
        const key = [m.id, mateId].sort().join(':');
        if (seenPairs.has(key)) continue;
        seenPairs.add(key);
        const mate = MOORINGS.find((x) => x.id === mateId);
        if (!mate || mate.berth === 'drydock') continue;
        const a = opts.shipStates[m.id];
        const b = opts.shipStates[mate.id];
        const lv = pairOilFireLevel(a, b);
        if (lv <= 0) continue;
        const pa = shipStatePixel(m, a, w, h, view);
        const pb = shipStatePixel(mate, b, w, h, view);
        const mx = (pa.x + pb.x) / 2; const my = (pa.y + pb.y) / 2;
        if (!onScreen({ x: mx, y: my })) continue;
        const dist = Math.hypot(pb.x - pa.x, pb.y - pa.y);
        // 燃える油面の暗い橋渡し
        ctx.save();
        ctx.fillStyle = 'rgba(8,8,14,0.5)';
        ctx.beginPath();
        if (typeof ctx.ellipse === 'function') {
          ctx.ellipse(mx, my, Math.max(9, dist * 0.62),
            Math.max(4, dist * 0.2),
            Math.atan2(pb.y - pa.y, pb.x - pa.x), 0, Math.PI * 2);
        } else ctx.arc(mx, my, Math.max(6, dist * 0.4), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        drawFlameTongues(ctx, mx, my, shipDisplayState(m, a).headingDeg,
          clamp(dist * 1.1, 12, 44), lv, pxPerNm,
          7300 + MOORINGS.indexOf(m) * 31);
      }
    }
    sources.forEach((s) => {
      if (s.flame > 0) {
        drawFlameTongues(ctx, s.x, s.y, s.headingDeg, s.span, s.flame,
          pxPerNm, s.seed + 999);
      }
    });
    // 大爆発は爆発ターンだけ（opts.explosions は艦ごとの粗い段階）
    if (opts.explosions) {
      MOORINGS.forEach((m, i) => {
        if (m.nonTarget) return;
        const lv = Math.round(clampState(opts.explosions[m.id], 0, 3));
        if (lv <= 0) return;
        const st = opts.shipStates ? opts.shipStates[m.id] : null;
        if (st && st.departed) return;
        const p = shipStatePixel(m, st, w, h, view);
        if (onScreen(p)) drawExplosion(ctx, p.x, p.y, pxPerNm, lv, 9100 + i * 13);
      });
    }
  }
  // 対空砲火・曳光・水柱（演出）: 攻撃が集中する時間帯だけ粗い段階で出す。
  // 甲標的序盤（07:45前）はaaLevelが渡されても出さない。位置は決定的な模式配置で、
  // 砲の基数・命中位置・残存戦力は示さない。
  const AA_BURST_SPOTS = Object.freeze([
    [21.362, -157.942], [21.352, -157.955], [21.372, -157.965],
    [21.345, -157.9457], [21.338, -157.960], [21.382, -157.955],
    [21.455, -158.012], [21.332, -157.925], [21.315, -158.055],
    [21.360, -158.002], [21.395, -157.972], [21.330, -157.975]
  ]);
  const SPLASH_SPOTS = Object.freeze([
    [21.348, -157.958], [21.358, -157.946], [21.342, -157.960],
    [21.368, -157.946], [21.328, -157.965], [21.355, -157.968]
  ]);
  function drawAntiAir(ctx, w, h, view, pxPerNm, opts) {
    const atmo = opts.atmosphere || {};
    // 時刻が不明・範囲外なら出さない側へ倒す（甲標的序盤・終了後・改竄値）
    if (!Number.isFinite(atmo.minute) || atmo.minute < 465 || atmo.minute > 810) return;
    const lv = Math.round(clampState(atmo.aaLevel, 0, 3));
    if (lv <= 0) return;
    const rng = seededRand(5200 + lv * 131);
    ctx.save();
    // 曳光: 地上・艦上から斜め上へ短い光跡（模式）
    ctx.strokeStyle = 'rgba(255,214,140,0.55)'; ctx.lineWidth = 1.1;
    const tracers = lv * 7;
    for (let i = 0; i < tracers; i++) {
      const spot = AA_BURST_SPOTS[Math.floor(rng() * AA_BURST_SPOTS.length)];
      const p = geoToPixel(spot[0] + (rng() - 0.5) * 0.012,
        spot[1] + (rng() - 0.5) * 0.014, w, h, view);
      const len = clamp(0.09 * pxPerNm, 7, 30) * (0.6 + rng() * 0.7);
      const ang = -Math.PI / 2 + (rng() - 0.5) * 0.9;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + Math.cos(ang) * len, p.y + Math.sin(ang) * len);
      ctx.stroke();
    }
    // 破裂: 小さな星形の閃光
    const bursts = lv * 6;
    for (let i = 0; i < bursts; i++) {
      const spot = AA_BURST_SPOTS[Math.floor(rng() * AA_BURST_SPOTS.length)];
      const p = geoToPixel(spot[0] + (rng() - 0.5) * 0.02,
        spot[1] + (rng() - 0.5) * 0.024, w, h, view);
      const r = clamp(0.035 * pxPerNm, 2.4, 9) * (0.6 + rng() * 0.8);
      ctx.strokeStyle = 'rgba(255,226,170,0.8)'; ctx.lineWidth = 1;
      for (let k = 0; k < 4; k++) {
        const ang = (k * Math.PI) / 4 + rng() * 0.4;
        ctx.beginPath();
        ctx.moveTo(p.x - Math.cos(ang) * r, p.y - Math.sin(ang) * r);
        ctx.lineTo(p.x + Math.cos(ang) * r, p.y + Math.sin(ang) * r);
        ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1, r * 0.28), 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,240,210,0.85)'; ctx.fill();
    }
    // 水柱: 港内水面の白い柱（模式）
    const splashes = lv * 3;
    for (let i = 0; i < splashes; i++) {
      const spot = SPLASH_SPOTS[Math.floor(rng() * SPLASH_SPOTS.length)];
      let lat = spot[0] + (rng() - 0.5) * 0.004;
      let lon = spot[1] + (rng() - 0.5) * 0.005;
      if (isLand(lat, lon)) { lat = spot[0]; lon = spot[1]; }
      const p = geoToPixel(lat, lon, w, h, view);
      const sh = clamp(0.11 * pxPerNm, 7, 34) * (0.6 + rng() * 0.7);
      ctx.fillStyle = 'rgba(235,246,252,0.55)';
      ctx.beginPath();
      ctx.moveTo(p.x - sh * 0.16, p.y);
      ctx.lineTo(p.x, p.y - sh);
      ctx.lineTo(p.x + sh * 0.16, p.y);
      ctx.closePath(); ctx.fill();
      ctx.beginPath();
      if (typeof ctx.ellipse === 'function') {
        ctx.ellipse(p.x, p.y, sh * 0.3, sh * 0.09, 0, 0, Math.PI * 2);
      } else ctx.arc(p.x, p.y, sh * 0.18, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(235,246,252,0.4)'; ctx.fill();
    }
    ctx.restore();
  }
  // 時刻の光: 全体の薄暗さ＋太陽側（東〜南東→南）の暖色。ラベルより前に描き、
  // ラベル・位置図・縮尺は光の影響を受けず読める形にする。
  function drawLightOverlay(ctx, w, h, opts) {
    if (!opts.atmosphere) return;
    const light = lightAtMinute(opts.atmosphere.minute);
    ctx.save();
    if (light.dim > 0.001) {
      ctx.fillStyle = `rgba(10,20,45,${light.dim.toFixed(3)})`;
      ctx.fillRect(0, 0, w, h);
    }
    if (light.warm > 0.001 && typeof ctx.createLinearGradient === 'function') {
      const rad = (light.azimuthDeg * Math.PI) / 180;
      const sx = Math.sin(rad); const sy = -Math.cos(rad);
      const grad = ctx.createLinearGradient(
        w / 2 + sx * w * 0.55, h / 2 + sy * h * 0.55, w / 2, h / 2);
      grad.addColorStop(0, `rgba(255,168,84,${light.warm.toFixed(3)})`);
      grad.addColorStop(1, 'rgba(255,168,84,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();
  }

  // 日本軍航空機ビジュアル（A案・2026-12-31本人が試作v4〜v6で確定）。
  // 機種シルエットはパラメータ駆動で、生成画像に依存しない。零戦は21型の
  // 翼形（前縁ほぼ直線・後縁湾曲・丸い翼端）、九九式艦爆は逆ガル翼＋固定脚、
  // 九七式艦攻は低翼の大きな翼＋太い胴体。塗装は1941年の明灰緑色基調で、
  // 日の丸は白縁なし、濃緑色・黄色識別帯・赤い尾翼は使わない。
  // 記録: docs/pearl-harbor-aircraft-visuals-implementation-2026-12-31.md
  const AIRCRAFT_TYPES = Object.freeze({
    zero_21: Object.freeze({ kind: 'zero', lengthRatio: 0.755, bodyHalf: 0.052,
      wingY: -0.02, rootChord: 0.30, tipChord: 0.09, canopy: [-0.16, 0.02],
      canopyParts: 3, tailSpan: 0.30 }),
    val_11: Object.freeze({ kind: 'val', lengthRatio: 0.71, bodyHalf: 0.062,
      wingY: 0.0, rootChord: 0.33, tipChord: 0.10, canopy: [-0.14, 0.16],
      canopyParts: 5, tailSpan: 0.32, fixedGear: true, gull: true }),
    kate_12: Object.freeze({ kind: 'kate', lengthRatio: 0.66, bodyHalf: 0.068,
      wingY: 0.02, rootChord: 0.31, tipChord: 0.10, canopy: [-0.15, 0.15],
      canopyParts: 3, tailSpan: 0.34 })
  });
  const aircraftTypeOf = (key) => AIRCRAFT_TYPES[key] || AIRCRAFT_TYPES.zero_21;
  // 細部の省略段階（翼幅px）。試作の26/44/72px段階を、実画面の翼幅上限
  // （編隊40px・代表機42px）で到達できるよう28/38pxへ寄せた（監査2026-12-31。
  // 旧34/58pxでは排気煤・ヒンジ線が実画面で一度も出なかった）
  const aircraftDetailStage = (wingspanPx) => (!Number.isFinite(wingspanPx)
    || wingspanPx < 28 ? 0 : wingspanPx < 38 ? 1 : 2);
  // 編隊LOD: 初期表示は代表機＋小隊点列、拡大・進入・攻撃で9機編隊。
  // 選択中中隊は倍率によらず編隊で出す（自分の命令対象を見失わないため）
  function aircraftFormationLod(pxPerNm, status, selected) {
    if (selected || status === 'attacking') return 'formation';
    if (!Number.isFinite(pxPerNm)) return 'representative';
    if (pxPerNm >= 55) return 'formation';
    if (status === 'approaching' && pxPerNm >= 38) return 'formation';
    return 'representative';
  }
  // 3機小隊×3の決定的配置。間隔は翼幅の約0.92倍（試作v3の目安。
  // 0.82倍では同列の翼端が重なった。監査2026-12-31）。
  // 残機数に応じて後ろの小隊から間引く
  function aircraftFormationOffsets(count, wingspanPx) {
    const n = Math.max(0, Math.min(9, Math.floor(count) || 0));
    const span = Number.isFinite(wingspanPx) && wingspanPx > 0 ? wingspanPx : 24;
    const dx = span * 0.92; const dy = span * 0.62;
    // 後列内側は左右へ分ける（旧配置は中央に2機が完全一致して8機に見えた）
    const slots = [
      [0, -dy], [-dx, 0], [dx, 0],
      [-dx, dy], [-dx * 2, dy * 2], [-dx, dy * 2],
      [dx, dy], [dx, dy * 2], [dx * 2, dy * 2]
    ];
    // 小隊の中心3機を先に残し、間引きで編隊の骨格が崩れない順序にする
    const order = [0, 1, 2, 3, 6, 4, 8, 5, 7];
    return order.slice(0, n).map((i) => ({ x: slots[i][0], y: slots[i][1], slot: i }));
  }
  // 描画optsから時刻（分）を取り出す。minute / clockMinute /
  // atmosphere.minute / clock文字列（'13:05'）のいずれでも受ける。
  // 取れない・改竄値の場合は null（影は従来の西北西へ倒す）。
  function minuteFromOpts(opts) {
    if (!opts || typeof opts !== 'object') return null;
    const candidates = [opts.minute, opts.clockMinute,
      opts.atmosphere ? opts.atmosphere.minute : undefined];
    for (const value of candidates) {
      if (Number.isFinite(value) && value >= 0 && value < 24 * 60) return value;
    }
    const match = typeof opts.clock === 'string'
      ? /^(\d{1,2}):(\d{2})$/.exec(opts.clock.trim()) : null;
    if (match && Number(match[1]) <= 23 && Number(match[2]) <= 59) {
      return Number(match[1]) * 60 + Number(match[2]);
    }
    return null;
  }
  // 航空機の影方向（画面座標の単位ベクトル×従来の長さ係数）。
  // 雲影と同じ lightAtMinute の太陽方位の反対側へ落とすため、朝
  // （07:45〜10:00）は西北西〜北西、第3波の午後（13:00〜）は太陽が
  // 南西〜西へ回る分だけ北東側（北北東〜北東）へ移る。時刻が取れない
  // 場合は従来の西北西固定（-0.88,-0.38）。
  function aircraftShadowVector(opts) {
    const minute = minuteFromOpts(opts);
    if (minute == null) return { x: -0.88, y: -0.38 };
    const rad = (lightAtMinute(minute).azimuthDeg * Math.PI) / 180;
    const scale = Math.hypot(0.88, 0.38);
    return { x: -Math.sin(rad) * scale, y: Math.cos(rad) * scale };
  }
  // 1機の上面シルエット。機首は上（-y）で、headingDegへ回転して使う。
  // altitude 0〜1で影のずれ（時刻連動・薄め）と大きさを変える
  function drawAircraft(ctx, x, y, options) {
    if (!ctx || !Number.isFinite(x) || !Number.isFinite(y)) return;
    const opts = options || {};
    const type = aircraftTypeOf(opts.aircraftKey);
    const span = clamp(opts.wingspanPx, 8, 160);
    const len = span * type.lengthRatio;
    const heading = Number.isFinite(opts.headingDeg) ? opts.headingDeg : 180;
    const altitude = clamp(opts.altitude, 0, 1);
    const stage = aircraftDetailStage(span);
    const half = span / 2;
    const noseY = -len / 2; const tailY = len / 2;
    const wingY = type.wingY * span;
    const rootLead = wingY - type.rootChord * span * 0.55;
    const rootTrail = wingY + type.rootChord * span * 0.45;
    const tipLead = wingY - type.tipChord * span * 0.4
      + (type.kind === 'zero' ? span * 0.015 : span * 0.03);
    const tipTrail = tipLead + type.tipChord * span;
    const bodyHalf = type.bodyHalf * span;
    const traceWing = (side) => {
      ctx.beginPath();
      ctx.moveTo(side * bodyHalf * 0.6, rootLead);
      if (type.gull) {
        // 逆ガル翼の折れ（翼幅の約35%）を平面形にもわずかに出す
        ctx.quadraticCurveTo(side * half * 0.36, rootLead + span * 0.035,
          side * half * 0.72, tipLead - span * 0.01);
      } else if (type.kind === 'zero') {
        // 21型: 前縁はほぼ直線
        ctx.lineTo(side * half * 0.86, tipLead - span * 0.012);
      } else {
        ctx.quadraticCurveTo(side * half * 0.55, rootLead + span * 0.01,
          side * half * 0.88, tipLead - span * 0.01);
      }
      // 丸い翼端から後縁へ。後縁は翼端へ向けて大きく湾曲する
      ctx.quadraticCurveTo(side * half, tipLead + span * 0.02,
        side * half * 0.97, tipTrail);
      ctx.quadraticCurveTo(side * half * 0.55, rootTrail - span * 0.015,
        side * bodyHalf * 0.7, rootTrail);
      ctx.closePath();
    };
    const traceBody = () => {
      ctx.beginPath();
      ctx.moveTo(0, noseY);
      ctx.quadraticCurveTo(bodyHalf, noseY + len * 0.1, bodyHalf, wingY);
      ctx.quadraticCurveTo(bodyHalf * 0.82, len * 0.28, bodyHalf * 0.34, tailY);
      ctx.lineTo(-bodyHalf * 0.34, tailY);
      ctx.quadraticCurveTo(-bodyHalf * 0.82, len * 0.28, -bodyHalf, wingY);
      ctx.quadraticCurveTo(-bodyHalf, noseY + len * 0.1, 0, noseY);
      ctx.closePath();
    };
    const paintPlane = (shadow) => {
      const base = shadow ? 'rgba(8,18,30,0.30)' : '#c3c9b4';
      const dark = shadow ? 'rgba(8,18,30,0.30)' : '#9aa48c';
      const outline = shadow ? 'rgba(8,18,30,0)' : 'rgba(24,34,28,0.85)';
      // 水平尾翼（円盤状にしないよう前縁に後退角）
      const tailHalf = type.tailSpan * span / 2;
      ctx.fillStyle = base; ctx.strokeStyle = outline;
      ctx.lineWidth = Math.max(0.7, span * 0.014);
      ctx.beginPath();
      ctx.moveTo(-bodyHalf * 0.5, tailY - len * 0.16);
      ctx.lineTo(-tailHalf, tailY - len * 0.05);
      ctx.quadraticCurveTo(-tailHalf, tailY + len * 0.015, -tailHalf * 0.82, tailY + len * 0.02);
      ctx.lineTo(bodyHalf * 0.5, tailY + len * 0.02);
      ctx.lineTo(tailHalf * 0.82, tailY + len * 0.02);
      ctx.quadraticCurveTo(tailHalf, tailY + len * 0.015, tailHalf, tailY - len * 0.05);
      ctx.lineTo(bodyHalf * 0.5, tailY - len * 0.16);
      ctx.closePath(); ctx.fill(); if (!shadow) ctx.stroke();
      // 主翼
      for (const side of [-1, 1]) {
        traceWing(side);
        ctx.fillStyle = base; ctx.fill();
        if (!shadow) ctx.stroke();
        if (!shadow && type.gull) {
          // 逆ガル内翼をわずかに暗くして折れを読ませる
          ctx.save();
          traceWing(side); ctx.clip();
          ctx.fillStyle = 'rgba(70,84,66,0.35)';
          ctx.fillRect(side > 0 ? 0 : -half * 0.38, rootLead - span * 0.05,
            half * 0.38, type.rootChord * span + span * 0.1);
          ctx.restore();
        }
        if (!shadow && stage >= 1) {
          // 前縁ハイライトと後縁の陰（翼の厚み）
          ctx.save();
          traceWing(side); ctx.clip();
          ctx.strokeStyle = 'rgba(255,255,244,0.55)';
          ctx.lineWidth = Math.max(0.8, span * 0.02);
          ctx.beginPath();
          ctx.moveTo(side * bodyHalf, rootLead + 1);
          ctx.lineTo(side * half * 0.9, tipLead);
          ctx.stroke();
          ctx.strokeStyle = 'rgba(60,72,58,0.45)';
          ctx.beginPath();
          ctx.moveTo(side * bodyHalf, rootTrail - 1);
          ctx.quadraticCurveTo(side * half * 0.55, rootTrail - span * 0.02,
            side * half * 0.95, tipTrail);
          ctx.stroke();
          ctx.restore();
        }
        if (!shadow) {
          // 日の丸（白縁なし・翼端寄り。小さい表示では輪郭優先で縮める）
          const r = Math.max(1.4, span * (stage === 0 ? 0.04 : 0.048));
          ctx.beginPath();
          ctx.arc(side * half * 0.72, (tipLead + tipTrail) / 2 + span * 0.012,
            r, 0, Math.PI * 2);
          ctx.fillStyle = '#c1272d'; ctx.fill();
        }
        if (!shadow && stage >= 2) {
          // ヒンジ線（72px級以上）
          ctx.strokeStyle = 'rgba(70,84,66,0.6)';
          ctx.lineWidth = Math.max(0.6, span * 0.01);
          ctx.beginPath();
          ctx.moveTo(side * half * 0.34, rootTrail - span * 0.035);
          ctx.lineTo(side * half * 0.92, tipTrail - span * 0.012);
          ctx.stroke();
        }
      }
      // 固定脚スパッツ（九九式艦爆。輪郭と陰影は一段弱める）
      if (!shadow && type.fixedGear) {
        for (const side of [-1, 1]) {
          ctx.save();
          ctx.translate(side * half * 0.34, wingY + span * 0.015);
          ctx.fillStyle = dark;
          ctx.strokeStyle = 'rgba(24,34,28,0.55)';
          ctx.lineWidth = Math.max(0.6, span * 0.012);
          ctx.beginPath();
          if (typeof ctx.ellipse === 'function') {
            ctx.ellipse(0, 0, span * 0.035, span * 0.11, 0, 0, Math.PI * 2);
          } else ctx.arc(0, 0, span * 0.05, 0, Math.PI * 2);
          ctx.fill(); ctx.stroke();
          ctx.restore();
        }
      }
      // 胴体下の魚雷／翼下爆弾（九七式艦攻。魚雷は胴体幅との比を抑える）
      if (!shadow && type.kind === 'kate' && opts.loadout === 'torpedo') {
        ctx.fillStyle = '#7d8a7a';
        ctx.strokeStyle = 'rgba(24,34,28,0.6)';
        ctx.lineWidth = Math.max(0.6, span * 0.012);
        const tw = Math.max(1.6, bodyHalf * 0.72);
        ctx.beginPath();
        ctx.moveTo(-tw / 2, noseY + len * 0.22);
        ctx.lineTo(tw / 2, noseY + len * 0.22);
        ctx.lineTo(tw / 2, tailY - len * 0.08);
        ctx.lineTo(0, tailY - len * 0.02);
        ctx.lineTo(-tw / 2, tailY - len * 0.08);
        ctx.closePath(); ctx.fill(); ctx.stroke();
      } else if (!shadow && type.kind === 'kate' && stage >= 1) {
        ctx.fillStyle = '#6d7a68';
        for (const side of [-1, 1]) {
          ctx.beginPath();
          if (typeof ctx.ellipse === 'function') {
            ctx.ellipse(side * half * 0.3, wingY + span * 0.02,
              span * 0.028, span * 0.075, 0, 0, Math.PI * 2);
          } else ctx.arc(side * half * 0.3, wingY, span * 0.04, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      // 胴体（断面の陰影で背の盛り上がり。帯は強すぎない濃さ）
      traceBody();
      ctx.fillStyle = base; ctx.fill();
      if (!shadow) {
        ctx.stroke();
        ctx.save();
        traceBody(); ctx.clip();
        ctx.fillStyle = 'rgba(255,255,244,0.20)';
        ctx.fillRect(-bodyHalf * 0.42, noseY, bodyHalf * 0.84, len);
        ctx.fillStyle = 'rgba(60,72,58,0.28)';
        ctx.fillRect(-bodyHalf, noseY, bodyHalf * 0.4, len);
        ctx.fillRect(bodyHalf * 0.6, noseY, bodyHalf * 0.4, len);
        if (stage >= 2) {
          // 排気煤（72px級以上）
          ctx.fillStyle = 'rgba(40,42,38,0.35)';
          for (const side of [-1, 1]) {
            ctx.beginPath();
            ctx.moveTo(side * bodyHalf * 0.7, noseY + len * 0.16);
            ctx.lineTo(side * bodyHalf * 1.05, noseY + len * 0.34);
            ctx.lineTo(side * bodyHalf * 0.55, noseY + len * 0.34);
            ctx.closePath(); ctx.fill();
          }
        }
        ctx.restore();
      }
      if (shadow) return;
      // カウリング（黒）とスピナー。開口部の点は顔に見えないよう入れない
      ctx.fillStyle = '#20262a';
      ctx.beginPath();
      if (typeof ctx.ellipse === 'function') {
        ctx.ellipse(0, noseY + len * 0.055, bodyHalf * 0.92, len * 0.065,
          0, 0, Math.PI * 2);
      } else ctx.arc(0, noseY + len * 0.055, bodyHalf * 0.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#d7dcc9';
      ctx.beginPath();
      ctx.moveTo(0, noseY - span * 0.035);
      ctx.lineTo(bodyHalf * 0.34, noseY + len * 0.045);
      ctx.lineTo(-bodyHalf * 0.34, noseY + len * 0.045);
      ctx.closePath(); ctx.fill();
      // 風防（分割と反射。44px級以上で分割線）
      const canopyTop = type.canopy[0] * span;
      const canopyBottom = type.canopy[1] * span;
      const canopyHalf = bodyHalf * 0.72;
      ctx.fillStyle = 'rgba(84,124,150,0.9)';
      ctx.strokeStyle = 'rgba(24,34,28,0.8)';
      ctx.lineWidth = Math.max(0.6, span * 0.012);
      ctx.beginPath();
      ctx.moveTo(0, canopyTop);
      ctx.quadraticCurveTo(canopyHalf, canopyTop + span * 0.03,
        canopyHalf, canopyBottom - span * 0.03);
      ctx.quadraticCurveTo(canopyHalf * 0.7, canopyBottom, 0, canopyBottom);
      ctx.quadraticCurveTo(-canopyHalf * 0.7, canopyBottom,
        -canopyHalf, canopyBottom - span * 0.03);
      ctx.quadraticCurveTo(-canopyHalf, canopyTop + span * 0.03, 0, canopyTop);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      if (stage >= 1) {
        ctx.strokeStyle = 'rgba(24,34,28,0.65)';
        for (let i = 1; i < type.canopyParts; i++) {
          const cy = canopyTop + (canopyBottom - canopyTop) * (i / type.canopyParts);
          ctx.beginPath();
          ctx.moveTo(-canopyHalf * 0.92, cy); ctx.lineTo(canopyHalf * 0.92, cy);
          ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(255,255,255,0.65)';
        ctx.lineWidth = Math.max(0.8, span * 0.018);
        ctx.beginPath();
        ctx.moveTo(-canopyHalf * 0.45, canopyBottom - span * 0.02);
        ctx.lineTo(canopyHalf * 0.25, canopyTop + span * 0.035);
        ctx.stroke();
      }
    };
    ctx.save();
    ctx.translate(x, y);
    // 影は画面座標で太陽方位の反対側・薄め（朝は西北西、第3波の午後は
    // 北東側。雲影と同方位）。機首方向で回転させると南進時に影が南東へ
    // 落ちるため、回転前に画面座標でずらす（監査2026-12-31）。
    // 高度が高いほど離れて薄い
    const shadowOff = span * (0.1 + altitude * 0.42);
    const shadowVec = aircraftShadowVector(opts);
    ctx.save();
    ctx.translate(shadowOff * shadowVec.x, shadowOff * shadowVec.y);
    ctx.rotate((heading * Math.PI) / 180);
    ctx.globalAlpha = 0.55 - altitude * 0.25;
    paintPlane(true);
    ctx.restore();
    ctx.rotate((heading * Math.PI) / 180);
    // プロペラ回転面（44px級以上。半透明の円盤＋かすかな翼影）
    if (stage >= 1) {
      ctx.save();
      ctx.strokeStyle = 'rgba(30,36,40,0.35)';
      ctx.lineWidth = Math.max(1, span * 0.03);
      ctx.beginPath();
      if (typeof ctx.ellipse === 'function') {
        ctx.ellipse(0, noseY - span * 0.01, span * 0.21, span * 0.028,
          0, 0, Math.PI * 2);
      } else ctx.arc(0, noseY, span * 0.1, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    paintPlane(false);
    if (opts.damaged) {
      // 損傷機は後方へ薄い煙を引く（自軍表示。真値の新規開示ではない）
      ctx.save();
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc((i % 2 ? 1 : -1) * span * 0.02, tailY + span * (0.05 + i * 0.09),
          span * (0.045 + i * 0.03), 0, Math.PI * 2);
        ctx.fillStyle = `rgba(52,58,64,${0.42 - i * 0.11})`;
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
  }
  // 中隊表示。formationは9機編隊、representativeは代表機＋小隊点列。
  // 戻り値は当たり判定・ラベル障害物用の半径px
  function drawAircraftUnit(ctx, x, y, options) {
    if (!ctx || !Number.isFinite(x) || !Number.isFinite(y)) return 0;
    const opts = options || {};
    const count = Math.max(0, Math.min(9, Math.floor(opts.aircraft) || 0));
    if (count <= 0) return 0;
    const heading = Number.isFinite(opts.headingDeg) ? opts.headingDeg : 180;
    const rad = (heading * Math.PI) / 180;
    const rotate = (ox, oy) => ({
      x: x + ox * Math.cos(rad) - oy * Math.sin(rad),
      y: y + ox * Math.sin(rad) + oy * Math.cos(rad)
    });
    if (opts.lod === 'formation') {
      const span = clamp(opts.wingspanPx, 16, 56);
      const offsets = aircraftFormationOffsets(count, span);
      const damaged = Math.max(0, Math.min(count, Math.floor(opts.damaged) || 0));
      // 後方の機から描き、編隊長機を手前にする
      [...offsets].reverse().forEach((off, revIndex) => {
        const index = offsets.length - 1 - revIndex;
        const p = rotate(off.x, off.y);
        drawAircraft(ctx, p.x, p.y, { ...opts, wingspanPx: span,
          damaged: index >= count - damaged });
      });
      if (opts.selected) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255,209,102,0.95)';
        ctx.lineWidth = 1.8;
        ctx.setLineDash?.([5, 4]);
        // 後列両端の機体中心は約2.22翼幅先にあるため、編隊全体を
        // 囲える2.35翼幅にする（占有半径・当たり判定と同値）
        ctx.beginPath();
        ctx.arc(x, y, span * 2.35, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (opts.waveColor) {
        ctx.save();
        ctx.fillStyle = opts.waveColor;
        ctx.strokeStyle = 'rgba(8,20,34,0.9)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(x, y, 3.2, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
        ctx.restore();
      }
      return span * 2.35;
    }
    const span = clamp(opts.wingspanPx, 16, 64);
    drawAircraft(ctx, x, y, { ...opts, wingspanPx: span,
      damaged: (Math.floor(opts.damaged) || 0) > 0 });
    // 小隊点列（残機の目安。代表機の後方へ小隊ごとに並べる）
    const flights = Math.ceil(count / 3);
    ctx.save();
    for (let f = 0; f < flights; f++) {
      const inFlight = Math.min(3, count - f * 3);
      for (let i = 0; i < inFlight; i++) {
        if (f === 0 && i === 0) continue; // 代表機そのもの
        const p = rotate((i - 1) * span * 0.34, span * (0.52 + f * 0.3));
        ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.6, span * 0.055), 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(232,244,255,0.9)';
        ctx.strokeStyle = 'rgba(8,20,34,0.85)';
        ctx.lineWidth = 0.8;
        ctx.fill(); ctx.stroke();
      }
    }
    ctx.restore();
    if (opts.selected) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,209,102,0.95)';
      ctx.lineWidth = 1.8;
      ctx.setLineDash?.([5, 4]);
      // 小隊点列の端（後方1.12翼幅・左右0.34翼幅、中心まで約1.17翼幅
      // ＋点の半径）まで囲える1.28翼幅にする
      ctx.beginPath(); ctx.arc(x, y, span * 1.28, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    } else if (opts.waveColor) {
      // 代表機表示でも波の色が分かるよう機首脇へ色点を置く（監査2026-12-31）
      const p = rotate(-span * 0.34, -span * 0.34);
      ctx.save();
      ctx.fillStyle = opts.waveColor;
      ctx.strokeStyle = 'rgba(8,20,34,0.9)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(p.x, p.y, 3.2, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    return span * 1.28;
  }

  // 実描画の翼幅と占有半径（ラベル障害物・当たり判定を実描画へ合わせる正本）
  function aircraftWingspanPx(pxPerNm, status, selected) {
    const lod = aircraftFormationLod(pxPerNm, status, selected);
    const px = Number.isFinite(pxPerNm) ? pxPerNm : 0;
    return lod === 'formation' ? clamp(px * 0.36, 18, 40)
      : clamp(px * 0.62, 22, 42);
  }
  function aircraftUnitRadius(pxPerNm, status, selected) {
    const span = aircraftWingspanPx(pxPerNm, status, selected);
    return aircraftFormationLod(pxPerNm, status, selected) === 'formation'
      ? span * 2.35 : span * 1.28;
  }

  // options: {view, showMoorings=true, showLabels=true, showEntryArrows=true, selectedId,
  //   airfieldStates, facilityStates, shipStates, explosions, atmosphere, labelObstacles,
  //   safeInsets={left,right,bottom}}
  //   （状態は粗い段階のみ。atmosphere={minute, aaLevel 0〜3}。
  //   safeInsetsは縮尺バーの左下位置とラベル配置の画面端クランプへ反映し、
  //   無い場合は0扱いで従来どおり。placedLabelsを渡す場合はlayoutLabels側へも
  //   同じsafeInsetsを渡すこと）
  function drawMap(ctx, w, h, options) {
    if (!ctx || !Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return;
    const opts = options || {};
    const view = opts.view || createView();
    ctx.save();
    // 海
    const sea = ctx.createLinearGradient(0, 0, 0, h);
    sea.addColorStop(0, '#0a3454'); sea.addColorStop(1, '#104a6e');
    ctx.fillStyle = sea;
    ctx.fillRect(0, 0, w, h);
    const pxPerNm0 = geoToPixel(CENTER.lat, CENTER.lon, w, h, view).pxPerNm;
    // 海岸沿いの浅瀬の縁（ブラッシュアップ。陸より前に太い半透明で描く）
    ctx.save();
    ctx.strokeStyle = 'rgba(70,150,180,0.35)';
    ctx.lineWidth = clamp(0.10 * pxPerNm0, 3, 18);
    ctx.beginPath();
    COAST_POLYLINE.forEach(([lat, lon], i) => {
      const p = geoToPixel(lat, lon, w, h, view);
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
    ctx.restore();
    // 水面の細部（5a）は陸より前に描き、陸側へのはみ出しを陸の塗りで消す
    // （水深段の陸側半分・航路の陸上部分が乗らない。監査2026-12-30）
    drawWaterDetail(ctx, w, h, view, pxPerNm0);
    // 陸（海岸線1本の補間済みポリゴン。入り江は海岸線自体が枝分かれする）
    ctx.beginPath(); tracePolygon(ctx, LAND_POLYGON, w, h, view);
    ctx.fillStyle = '#42603a'; ctx.fill();
    ctx.beginPath();
    COAST_POLYLINE.forEach(([lat, lon], i) => {
      const p = geoToPixel(lat, lon, w, h, view);
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    });
    ctx.strokeStyle = '#d8c696'; ctx.lineWidth = 1.4; ctx.stroke();
    // フォード島
    ctx.beginPath(); tracePolygon(ctx, FORD_POLYGON, w, h, view);
    ctx.fillStyle = '#506e42'; ctx.fill();
    ctx.strokeStyle = '#d8c696'; ctx.lineWidth = 1.2; ctx.stroke();
    // 小島（モクヌイ島ほか・キーイ礁湖）
    for (const polygon of ISLAND_POLYGONS) {
      ctx.beginPath(); tracePolygon(ctx, polygon, w, h, view);
      ctx.fillStyle = '#506e42'; ctx.fill();
      ctx.strokeStyle = '#d8c696'; ctx.lineWidth = 1; ctx.stroke();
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
    // 陸の質感（ブラッシュアップ: 植生・市街・畑・山地・道路・建物群）
    drawLandTexture(ctx, w, h, view, pxPerNm0);
    // 山地の雲・雲影（5d・模式。目標・ラベルより下に置く）
    drawClouds(ctx, w, h, view, pxPerNm0,
      opts.atmosphere ? opts.atmosphere.minute : undefined);
    // 飛行場（ステップ2: 駐機場・誘導路・格納庫・密集駐機まで描く）
    for (const af of AIRFIELDS) drawAirfield(ctx, w, h, view, af, opts);
    // 施設の構造物は係留艦より前に描く（ドック底面が艦を隠さない。監査2026-12-30）
    drawFacilities(ctx, w, h, view, opts, 'base');
    // 油膜は水面の演出として艦影より前に描く（5d）
    drawOilSlicks(ctx, w, h, view, opts);
    // 係留艦（ブラッシュアップ: 濃紺シルエット＋拡大時に砲塔・艦橋。
    // 選択は金色、内側艦はやや淡くする。アリゾナの常時赤色強調はしない）
    if (opts.showMoorings !== false) {
      for (const m of MOORINGS) {
        // 艦影は現在位置・艦首方位で描き（出港中のネバダを係留位置に
        // 残さない）、離岸済み艦（ネオショー）は表示しない
        const display = shipDisplayState(m,
          opts.shipStates ? opts.shipStates[m.id] : null);
        if (display.departed) continue;
        const p = geoToPixel(display.lat, display.lon, w, h, view);
        const len = clamp(0.16 * p.pxPerNm, 8, 64) * shipKindScale(m.kind);
        const wid = Math.max(2.4, len * 0.24);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(((display.headingDeg - 90) * Math.PI) / 180);
        ctx.fillStyle = opts.selectedId === m.id ? '#ffd166'
          : m.nonTarget ? '#f4f6f8'
            : m.berth === 'inner' ? 'rgba(38,58,82,0.88)' : '#1c2c3e';
        ctx.beginPath();
        ctx.moveTo(-len / 2, -wid / 2); ctx.lineTo(-len * 0.18, -wid / 2);
        ctx.lineTo(len * 0.28, -wid * 0.42); ctx.lineTo(len / 2, 0);
        ctx.lineTo(len * 0.28, wid * 0.42); ctx.lineTo(-len * 0.18, wid / 2);
        ctx.lineTo(-len / 2, wid / 2); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(190,220,240,0.75)'; ctx.lineWidth = 0.8; ctx.stroke();
        const shipDetail = lodDetail(p.pxPerNm);
        if (shipDetail >= 2 && len >= 10) {
          // 甲板（5b）: 船体内側の淡い甲板面と中心線
          ctx.save();
          ctx.fillStyle = opts.selectedId === m.id
            ? 'rgba(120,90,20,0.55)' : 'rgba(120,150,180,0.38)';
          ctx.beginPath();
          ctx.moveTo(-len * 0.44, -wid * 0.34); ctx.lineTo(len * 0.2, -wid * 0.3);
          ctx.lineTo(len * 0.42, 0); ctx.lineTo(len * 0.2, wid * 0.3);
          ctx.lineTo(-len * 0.44, wid * 0.34); ctx.closePath(); ctx.fill();
          ctx.strokeStyle = 'rgba(220,235,250,0.5)'; ctx.lineWidth = 0.8;
          ctx.beginPath(); ctx.moveTo(-len * 0.46, 0); ctx.lineTo(len * 0.46, 0); ctx.stroke();
          // 煙突（潜水艦はセイルで示すため除く）
          if (m.kind !== 'submarine') {
            ctx.fillStyle = 'rgba(16,26,40,0.9)';
            // 煙突本数は艦種・艦級寄り（監査2026-12-30）: ネバダ級・
            // ペンシルベニア級戦艦と補助艦の大半は1本、オマハ級軽巡は4本、
            // 駆逐艦は2本、テネシー級・コロラド級戦艦と重巡は2本
            const funnels = (m.kind === 'light_cruiser'
              && ['raleigh', 'detroit'].includes(m.id)) ? [-0.24, -0.08, 0.08, 0.24]
              : m.kind === 'destroyer' ? [-0.1, 0.12]
              : (m.kind === 'battleship'
                && ['tennessee', 'maryland', 'west_virginia'].includes(m.id))
                || m.kind === 'heavy_cruiser' ? [-0.08, 0.1] : [0.02];
            for (const fx of funnels) {
              ctx.beginPath();
              if (typeof ctx.ellipse === 'function') {
                ctx.ellipse(len * fx, 0, len * 0.045, wid * 0.3, 0, 0, Math.PI * 2);
              } else ctx.arc(len * fx, 0, wid * 0.3, 0, Math.PI * 2);
              ctx.fill();
              ctx.strokeStyle = 'rgba(190,220,240,0.7)'; ctx.stroke();
            }
          }
          // マスト（平面図では短い十字。潜水艦には出さない。監査2026-12-30）
          if (m.kind !== 'submarine') {
            ctx.strokeStyle = 'rgba(220,235,250,0.75)'; ctx.lineWidth = 1;
            for (const fx of [-0.3, 0.3]) {
              ctx.beginPath();
              ctx.moveTo(len * fx, -wid * 0.2); ctx.lineTo(len * fx, wid * 0.2);
              ctx.stroke();
              ctx.beginPath(); ctx.arc(len * fx, 0, 1.1, 0, Math.PI * 2);
              ctx.fillStyle = 'rgba(220,235,250,0.85)'; ctx.fill();
            }
          }
          // 横付け・入れ子の舷梯（隣艦・岸への渡り板を模式的に示す。
          // 現在位置が係留位置から動いた艦には出さない）
          if (display.movedNm <= 0.03
            && ['alongside', 'inner', 'outer', 'nest', 'dock'].includes(m.berth)) {
            ctx.strokeStyle = 'rgba(230,220,190,0.8)'; ctx.lineWidth = 1.3;
            ctx.beginPath();
            ctx.moveTo(-len * 0.05, wid * 0.5);
            ctx.lineTo(-len * 0.05, wid * 0.5 + Math.max(3, wid * 0.55));
            ctx.stroke();
          }
          ctx.restore();
        }
        if (shipDetail >= 3 && len >= 15 && m.kind !== 'submarine'
          && !m.nonTarget) {
          // 最細部: 対空砲座（舷側の小円）と艦首の錨鎖孔（病院船には出さない）
          ctx.save();
          ctx.fillStyle = 'rgba(220,235,250,0.85)';
          // 対空砲座は艦種別（1941年12月時点の軽い対空兵装に合わせ、
          // 小型艦・補助艦まで戦艦並みにしない。監査2026-12-30）
          const aaFx = ['battleship', 'target_ship'].includes(m.kind)
            ? [-0.38, -0.16, 0.16, 0.36]
            : ['heavy_cruiser', 'light_cruiser'].includes(m.kind)
              ? [-0.3, 0.3] : [-0.1];
          for (const fx of aaFx) {
            for (const sy of [-0.38, 0.38]) {
              ctx.beginPath();
              ctx.arc(len * fx, wid * sy,
                Math.min(2.2, Math.max(1, wid * 0.1)), 0, Math.PI * 2);
              ctx.fill();
            }
          }
          ctx.restore();
        }
        if (len > 20) {
          ctx.fillStyle = 'rgba(190,220,240,0.8)';
          if (['battleship', 'heavy_cruiser', 'light_cruiser', 'target_ship'].includes(m.kind)) {
            // 砲塔は戦艦・巡洋艦・標的艦のみ（補助艦を戦艦に見せない）
            // 砲塔基数は艦種寄り（重巡3・軽巡は艦により。監査2026-12-30）
            const turretFx = m.kind === 'heavy_cruiser' ? [-0.32, -0.18, 0.3]
              : m.kind === 'light_cruiser' && m.id === 'honolulu'
                ? [-0.38, -0.24, 0, 0.24, 0.38]
              : m.kind === 'light_cruiser' ? [-0.3, 0.3]
              : [-0.34, -0.2, 0.22, 0.34];
            for (const fx of turretFx) {
              ctx.beginPath();
              ctx.arc(len * fx, 0, wid * 0.3, 0, Math.PI * 2); ctx.fill();
              // ユタは主砲撤去済み（砲塔構造のみ残存）のため砲身を出さない（監査2026-12-30）
                if (lodDetail(p.pxPerNm) >= 3 && m.id !== 'utah') {
                // 砲身（艦首・艦尾方向へ短く）
                ctx.save();
                ctx.strokeStyle = 'rgba(220,235,250,0.85)'; ctx.lineWidth = 1.1;
                const dir = fx > 0 ? 1 : -1;
                for (const off of [-wid * 0.13, wid * 0.13]) {
                  ctx.beginPath();
                  ctx.moveTo(len * fx, off);
                  ctx.lineTo(len * fx + dir * len * 0.09, off);
                  ctx.stroke();
                }
                ctx.restore();
              }
            }
            ctx.fillRect(-wid * 0.28, -wid * 0.28, wid * 0.56, wid * 0.56);
          } else if (m.kind === 'submarine') {
            ctx.fillRect(-len * 0.06, -wid * 0.32, len * 0.12, wid * 0.64); // セイル
          } else {
            // 母艦・給油艦・工作艦等は艦橋とクレーン／上部構造物で示す
            ctx.fillRect(-len * 0.18, -wid * 0.34, len * 0.16, wid * 0.68);
            // クレーン斜線は母艦・給油艦・工作艦等の補助艦のみ
            // （駆逐艦・掃海艇等をクレーン付きに見せない。監査2026-12-30）
            if (['destroyer_tender', 'submarine_tender', 'seaplane_tender',
              'oiler', 'repair_ship', 'auxiliary'].includes(m.kind)) {
              ctx.strokeStyle = 'rgba(190,220,240,0.8)'; ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.moveTo(len * 0.08, 0); ctx.lineTo(len * 0.3, -wid * 0.5);
              ctx.stroke();
            }
          }
        }
        if (m.nonTarget) {
          // 病院船の赤十字（白い船体の中央。選択時も対象外と分かる形）
          const arm = Math.max(2.2, Math.min(6, wid * 0.42));
          const thick = Math.max(1.2, arm * 0.42);
          ctx.fillStyle = '#d92b2b';
          ctx.fillRect(-thick / 2, -arm, thick, arm * 2);
          ctx.fillRect(-arm, -thick / 2, arm * 2, thick);
        }
        ctx.restore();
        if (m.torpedoReachable && !display.departed && !display.combatDisabled) {
          // 魚雷が届く艦の△印（戦闘不能・離脱済みには出さない）。艦首側へ置き、艦名ラベル（舷側の列）と
          // 重ならない形にする。凡例「△魚雷が届く艦」と同じ形・色
          const bowRad = (display.headingDeg * Math.PI) / 180;
          const tx = p.x + Math.sin(bowRad) * (len / 2 + 7);
          const ty = p.y - Math.cos(bowRad) * (len / 2 + 7);
          ctx.save();
          ctx.strokeStyle = '#7dd3fc'; ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(tx, ty - 4.5); ctx.lineTo(tx - 4.5, ty + 3.5);
          ctx.lineTo(tx + 4.5, ty + 3.5); ctx.closePath(); ctx.stroke();
          ctx.restore();
        }
      }
    }
    // 施設の選択枠は係留艦より後（ラベルは最後にまとめて描く）
    drawFacilities(ctx, w, h, view, opts, 'overlay');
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
    // 選択ハイライト（項目17）: 目標のアンカーへ四隅の括弧を描き、
    // 艦影・滑走路の金色塗りだけに頼らず形でも選択中と分かる形にする。
    // ラベル側の▶記号＋金色太枠と対になる。地点・進入点は従来の金色円
    if (opts.selectedId) {
      const sel = allAnchors().find((a) => a.id === opts.selectedId);
      if (sel) {
        let selLat = sel.lat; let selLon = sel.lon;
        let selDeparted = false;
        if (sel.anchorKind === 'mooring') {
          const display = shipDisplayState(sel,
            opts.shipStates ? opts.shipStates[sel.id] : null);
          selLat = display.lat; selLon = display.lon;
          selDeparted = display.departed;
        }
        // 離脱済み艦はラベルも出ないため括弧だけ残さない（監査2026-12-31）
        if (!selDeparted) {
        const p = geoToPixel(selLat, selLon, w, h, view);
        ctx.save();
        ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2.2;
        if (['mooring', 'airfield', 'facility'].includes(sel.anchorKind)) {
          const half = sel.anchorKind === 'mooring'
            ? clamp(0.08 * p.pxPerNm, 13, 38)
            : sel.anchorKind === 'airfield' ? 26 : 20;
          const arm = Math.min(9, half * 0.55);
          for (const sx of [-1, 1]) {
            for (const sy of [-1, 1]) {
              ctx.beginPath();
              ctx.moveTo(p.x + sx * half, p.y + sy * half - sy * arm);
              ctx.lineTo(p.x + sx * half, p.y + sy * half);
              ctx.lineTo(p.x + sx * half - sx * arm, p.y + sy * half);
              ctx.stroke();
            }
          }
        } else {
          ctx.beginPath(); ctx.arc(p.x, p.y, 9, 0, Math.PI * 2); ctx.stroke();
        }
        ctx.restore();
        }
      }
    }
    // 煙柱・対空砲火・水柱と時刻の光（5d）。ラベルはこの後に描き、
    // 煙・光で艦名・目標ラベルが隠れない形にする
    drawSmokeSources(ctx, w, h, view, pxPerNm0, opts);
    drawAntiAir(ctx, w, h, view, pxPerNm0, opts);
    drawLightOverlay(ctx, w, h, opts);
    // 損傷機の墜落（発火ターンだけ。艦名ラベルより下に描く）
    drawCrashAttacks(ctx, w, h, view, pxPerNm0, opts);
    // 日本軍航空機（A案）: 煙より手前、艦名ラベルより下に描く。
    // UI側は機種・兵装・状態・残機・損傷・方向・高度の粗い情報だけを渡す
    if (Array.isArray(opts.aircraftUnits)) {
      for (const unit of opts.aircraftUnits) {
        if (!unit || !Number.isFinite(unit.lat) || !Number.isFinite(unit.lon)) continue;
        const p = geoToPixel(unit.lat, unit.lon, w, h, view);
        // 編隊占有半径（最大約94px）より広く取り、画面端で突然消えない形にする
        if (p.x < -120 || p.x > w + 120 || p.y < -120 || p.y > h + 120) continue;
        const lod = aircraftFormationLod(pxPerNm0, unit.status, unit.selected);
        const wingspanPx = aircraftWingspanPx(pxPerNm0, unit.status, unit.selected);
        // 影方向の時刻連動用に、描画optsの時刻（atmosphere.minute等）を
        // 中隊へ渡す。中隊側に時刻があればそちらを優先する
        const unitMinute = minuteFromOpts(unit);
        drawAircraftUnit(ctx, p.x, p.y, { ...unit, lod, wingspanPx,
          minute: unitMinute != null ? unitMinute : minuteFromOpts(opts) });
      }
    }
    // ラベル（ステップ3: 決定的配置。進入矢印・選択枠より後に描き覆われない）
    drawPlacedLabels(ctx, Array.isArray(opts.placedLabels)
      ? opts.placedLabels : layoutLabels(w, h, view, opts));
    // 水面の字間表記（参考図の PEARL HARBOR。初期表示〜中倍率のみ）
    if (pxPerNm0 >= 20 && pxPerNm0 < 70 && opts.showLabels !== false) {
      const p = geoToPixel(21.340, -157.950, w, h, view);
      if (p.x > 0 && p.x < w && p.y > 0 && p.y < h) {
        ctx.save();
        ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(170,215,240,0.55)';
        ctx.fillText('P E A R L   H A R B O R', p.x, p.y);
        ctx.restore();
      }
    }
    drawInsetLegend(ctx, w, h, pxPerNm0);
    // 縮尺（2nm）と方位。縮尺バーはセーフエリア分だけ左下から内側へ
    // 寄せ、ノッチ・ホームインジケータの下に隠れない形にする
    const safe = normalizeSafeInsets(opts.safeInsets, w, h);
    const pxPerNm = geoToPixel(CENTER.lat, CENTER.lon, w, h, view).pxPerNm;
    const barNm = pxPerNm * 2 <= Math.max(40, w - safe.left - safe.right - 90)
      ? 2 : 0.5;
    const barX = 16 + safe.left;
    const barY = h - 18 - safe.bottom;
    ctx.save();
    ctx.strokeStyle = '#e8f4ff'; ctx.fillStyle = '#e8f4ff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(barX, barY);
    ctx.lineTo(barX + pxPerNm * barNm, barY); ctx.stroke();
    ctx.font = '11px sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
    ctx.fillText(barNm === 2 ? '2海里' : '0.5海里', barX, barY - 4);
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
    AIRFIELDS, AIRFIELD_LAYOUTS, MOORINGS, FACILITIES, OFF_MAP_AIRFIELDS, FEATURES, ENTRY_POINTS,
    coarseAirfieldState, coarseFacilityState, coarseShipState, coarseAaLevel,
    AIRCRAFT_TYPES, aircraftDetailStage, aircraftFormationLod,
    aircraftFormationOffsets, aircraftWingspanPx, aircraftUnitRadius,
    drawAircraft, drawAircraftUnit,
    smokeLengthScales, pairOilFireLevel, coarseExplosionStates, drawCrashAttacks,
    lightAtMinute,
    shipKindScale, shipLabelMinPx, shipDisplayState, normalizeSafeInsets,
    lodDetail, insetLegendRect, CHANNEL_LINES, SPLASH_SPOTS, ROAD_LINES, RAIL_LINES,
    isInBounds, distanceNm, spanNm, createView, INITIAL_VIEWS, initialView, resolveView,
    clampView, zoomView, zoomViewAt, VIEW_MIN_OVERLAP_PX,
    geoToPixel, pixelToGeo,
    allAnchors, featureAtPixel, layoutLabels, drawMap
  });
})(typeof window !== 'undefined' ? window : globalThis);
