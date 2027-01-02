(function(global) {
  // 既定はソロモン固定表示。setTacticalArea で接触点中心の動的生成マップ（約1,600×1,100nm）へ切り替える。
  let CENTER_LAT = -8.55, CENTER_LON = 158.45, COS_CENTER_LAT = Math.cos((CENTER_LAT * Math.PI) / 180);
  let SPAN_LON = 11.4, SPAN_LAT = 7.8;
  const MIN_SCALE = 0.42, MAX_SCALE = 12.0;
  let BOUNDS = { minLat: -16.8, maxLat: -2.2, minLon: 147.8, maxLon: 168.8 };
  let dynamicArea = false;
  function setTacticalArea(centerLat, centerLon) {
    if (typeof centerLat !== 'number' || typeof centerLon !== 'number') return;
    CENTER_LAT = centerLat; CENTER_LON = ((centerLon + 540) % 360) - 180;
    COS_CENTER_LAT = Math.max(0.35, Math.cos((CENTER_LAT * Math.PI) / 180));
    SPAN_LAT = 1100 / 60; SPAN_LON = 1600 / 60 / COS_CENTER_LAT;
    BOUNDS = { minLat: CENTER_LAT - SPAN_LAT * 0.85, maxLat: CENTER_LAT + SPAN_LAT * 0.85, minLon: CENTER_LON - SPAN_LON * 0.85, maxLon: CENTER_LON + SPAN_LON * 0.85 };
    dynamicArea = true; resetView();
  }
  const getTacticalSpanNm = () => dynamicArea ? { widthNm: 1600, heightNm: 1100 } : { widthNm: Math.round(SPAN_LON * COS_CENTER_LAT * 60), heightNm: Math.round(SPAN_LAT * 60) };
  const view = { scale: 1.0, offsetX: 0, offsetY: 0 };
  let fogCanvas = null, fogCtx = null;

  const toPairs = (arr) => { const out = []; for (let i = 0; i < arr.length; i += 2) out.push([arr[i], arr[i + 1]]); return out; };
  // 経度は -180〜180 表現に正規化し、中心経度に近い表現へ寄せて日付変更線跨ぎでも連続に扱う
  const normalizeLon = (lon) => ((lon + 540) % 360) - 180;
  const lonNear = (lon, ref) => lon + 360 * Math.round((ref - lon) / 360);
  // 投影は map-helpers のファクトリへ一本化（動的中心は getter で追随、計算式は従来と同一）
  const { getPpd, setView, focusGeo, getView,
    geoToPixel, pixelToGeo } =
    global.SolomonMapHelpers.createProjection({
      view, minScale: MIN_SCALE, maxScale: MAX_SCALE, margin: 36,
      spanLon: () => SPAN_LON, spanLat: () => SPAN_LAT,
      centerLat: () => CENTER_LAT, centerLon: () => CENTER_LON, cosRef: () => COS_CENTER_LAT,
      bounds: () => BOUNDS,
      pad: (v, w, h) => (v.scale < 0.75 ? [w * 0.5 * 0.35, h * 0.5 * 0.35] : [0, 0]),
      adjustInputLon: (lon, centerLon) => lonNear(lon, centerLon),
      adjustOutputLon: (lon) => normalizeLon(lon),
      roundGeo: false
    });
  const resetView = () => { view.scale = 1.0; view.offsetX = 0; view.offsetY = 0; };

  const isInsideView = (x, y, w, h, m = 32) => x >= -m && x <= w + m && y >= -m && y <= h + m;
  const resolveOwnerColor = (o) => global.SolomonLogistics?.ownerColor(o) || (o === 'JP' ? '#ff6b6b' : o === 'US' ? '#5ca8ff' : o === 'IT' ? '#4ade80' : '#93a8bd');

  function getFleetDisplayInfo(fleet, playerSide = 'JP') {
    if (!fleet) return null;
    if (fleet.owner === playerSide || global.SolomonLogistics?.isAlliedFaction?.(fleet.owner, playerSide)) return { mode: 'friendly', lat: fleet.lat, lon: fleet.lon, detailLevel: 3, intel: fleet.intel?.[playerSide] || null };
    const intel = fleet.intel?.[playerSide];
    if (!intel) return null;
    // 可視時も接触記録の推定位置で描く（真位置で描かない。
    // 真値漏れ是正第1段階2027-01-01）。推定位置が無い記録は描かない。
    if (intel.visible && typeof intel.lastLat === 'number'
      && typeof intel.lastLon === 'number') {
      return { mode: 'visible', lat: intel.lastLat, lon: intel.lastLon, detailLevel: intel.detailLevel || 1, intel };
    }
    if (intel.everSpotted && typeof intel.lastLat === 'number') return { mode: 'ghost', lat: intel.lastLat, lon: intel.lastLon, detailLevel: intel.detailLevel || 1, intel };
    return null;
  }

  const expandCoastPolygon = (baseCoords, seed, coastType = 'smooth') => window.SolomonMapHelpers.expandCoastPolygon(baseCoords, seed, coastType, 'solomon');

  const BATHYMETRY = [
    ['trench', [-6.45,148.40,-6.65,150.20,-6.40,152.10,-5.60,153.50,-6.35,154.35,-7.35,155.30,-8.55,156.55,-9.65,158.40,-10.65,160.35,-11.45,162.40,-12.10,162.10,-11.20,160.05,-10.15,158.10,-8.95,156.10,-7.65,154.75,-6.65,153.75,-6.05,153.20,-6.85,151.90,-7.10,150.00,-6.85,148.20]],
    ['shelf', [-7.42,156.40,-7.55,156.92,-7.80,157.34,-7.94,157.86,-8.28,158.24,-8.82,158.36,-8.98,158.08,-8.90,157.40,-8.68,157.10,-8.28,156.92,-8.02,156.42,-7.65,156.30]],
    ['shelf', [-7.16,157.50,-7.22,158.18,-7.52,158.46,-7.76,158.14,-7.62,157.56]],
    ['shelf', [-8.86,159.86,-8.94,160.50,-9.28,160.54,-9.48,160.22,-9.35,159.70,-9.05,159.74]],
    ['shelf', [-12.22,159.95,-12.35,160.38,-12.68,160.58,-12.78,160.32,-12.48,159.92]],
    ['shelf', [-4.82,158.95,-4.95,159.85,-5.45,160.15,-5.68,159.65,-5.42,159.05]],
    ['shelf', [-8.28,162.72,-8.34,163.02,-8.52,162.98,-8.48,162.70]]
  ].map(([type, flat]) => ({ type, coords: toPairs(flat) }));

  const ISLAND_ROWS = [
    ['ニューブリテン島', 'major', 'rias', 11, [-5.58,148.32,-5.46,148.42,-5.42,148.62,-5.48,148.85,-5.55,149.10,-5.58,149.38,-5.52,149.64,-5.40,149.84,-5.22,149.94,-5.02,149.98,-4.92,150.03,-4.95,150.12,-5.14,150.14,-5.36,150.08,-5.50,150.20,-5.54,150.42,-5.48,150.68,-5.36,150.92,-5.20,151.12,-5.02,151.28,-4.92,151.45,-4.82,151.62,-4.65,151.74,-4.45,151.84,-4.26,151.96,-4.13,152.08,-4.14,152.16,-4.22,152.14,-4.24,152.21,-4.20,152.27,-4.27,152.39,-4.42,152.41,-4.62,152.34,-4.82,152.20,-4.98,152.06,-5.12,152.05,-5.26,152.02,-5.44,151.92,-5.64,151.74,-5.84,151.50,-6.04,151.20,-6.20,150.84,-6.28,150.44,-6.26,150.00,-6.18,149.54,-6.10,149.08,-5.98,148.68,-5.80,148.42], [-5.82,150.45], [-5.62,148.55,-5.68,149.35,-5.80,150.25,-5.64,151.12,-5.12,151.72,-4.48,152.18]],
    ['ラボンガイ島', 'medium', 'smooth', 19, [-2.42,149.95,-2.35,150.14,-2.39,150.36,-2.48,150.48,-2.62,150.46,-2.68,150.24,-2.60,150.02]],
    ['ニューアイルランド島', 'major', 'smooth', 23, [-2.56,150.78,-2.72,150.98,-2.92,151.20,-3.14,151.44,-3.38,151.70,-3.64,151.98,-3.90,152.26,-4.16,152.54,-4.42,152.80,-4.66,152.98,-4.84,153.02,-4.86,152.88,-4.72,152.72,-4.52,152.60,-4.32,152.56,-4.12,152.46,-3.94,152.30,-3.72,152.02,-3.46,151.70,-3.20,151.38,-2.94,151.08,-2.68,150.82], [-3.65,152.22], [-2.75,150.95,-3.35,151.62,-3.98,152.28,-4.62,152.86]],
    ['デューク・オブ・ヨーク諸島', 'minor', 'rias', 27, [-4.12,152.42,-4.14,152.50,-4.22,152.49,-4.20,152.41]],
    ['ブカ島', 'medium', 'smooth', 31, [-5.00,154.54,-5.08,154.66,-5.22,154.70,-5.38,154.66,-5.42,154.56,-5.32,154.47,-5.16,154.46]],
    ['ブーゲンビル島', 'major', 'rias', 41, [-5.45,154.58,-5.52,154.76,-5.64,154.96,-5.78,155.16,-5.94,155.34,-6.10,155.52,-6.26,155.68,-6.44,155.84,-6.62,155.96,-6.78,155.98,-6.88,155.88,-6.90,155.72,-6.82,155.54,-6.70,155.36,-6.56,155.22,-6.44,155.22,-6.34,155.14,-6.28,154.98,-6.16,154.90,-6.00,154.82,-5.82,154.70,-5.62,154.56], [-6.12,155.18], [-5.62,154.78,-6.02,155.16,-6.42,155.52,-6.72,155.78]],
    ['ファウロ島', 'minor', 'rias', 45, [-6.86,156.02,-6.90,156.14,-6.98,156.12,-6.95,156.00]],
    ['ショートランド諸島', 'minor', 'rias', 47, [-6.98,155.68,-7.01,155.88,-7.11,155.92,-7.13,155.74,-7.05,155.64]],
    ['トレジャリー諸島', 'minor', 'smooth', 49, [-7.34,155.52,-7.36,155.62,-7.42,155.60,-7.40,155.50]],
    ['チョイセル島', 'major', 'rias', 53, [-6.60,156.40,-6.70,156.60,-6.82,156.82,-6.96,157.06,-7.10,157.30,-7.24,157.52,-7.38,157.72,-7.48,157.84,-7.55,157.74,-7.46,157.54,-7.32,157.28,-7.18,157.02,-7.02,156.76,-6.86,156.52,-6.68,156.38], [-6.98,156.95], [-6.72,156.55,-7.05,157.05,-7.38,157.58]],
    ['ワジーナ島', 'minor', 'rias', 55, [-7.41,157.68,-7.44,157.82,-7.51,157.80,-7.49,157.66]],
    ['ベララベラ島', 'medium', 'rias', 59, [-7.52,156.52,-7.58,156.66,-7.70,156.76,-7.84,156.78,-7.94,156.70,-7.92,156.56,-7.78,156.47,-7.62,156.44], null, [-7.62,156.56,-7.84,156.68]],
    ['ラノンガ島', 'minor', 'smooth', 63, [-7.96,156.52,-8.04,156.58,-8.14,156.56,-8.08,156.49]],
    ['シンボ島', 'minor', 'smooth', 65, [-8.25,156.50,-8.26,156.55,-8.31,156.54,-8.30,156.49], null, null, true],
    ['コロンバンガラ島', 'medium', 'smooth', 67, [-7.88,157.02,-7.91,157.15,-8.02,157.19,-8.09,157.08,-8.04,156.96,-7.94,156.95], null, null, true],
    ['ニュージョージア島', 'major', 'rias', 73, [-8.04,157.24,-8.00,157.38,-8.04,157.54,-8.10,157.70,-8.18,157.86,-8.28,157.98,-8.40,158.02,-8.48,157.94,-8.44,157.80,-8.38,157.66,-8.36,157.50,-8.35,157.34,-8.32,157.22,-8.24,157.17,-8.14,157.18], [-8.22,157.64], [-8.12,157.32,-8.24,157.64,-8.38,157.88]],
    ['レンドバ島', 'minor', 'smooth', 79, [-8.42,157.26,-8.46,157.38,-8.60,157.36,-8.65,157.24,-8.54,157.20], null, [-8.46,157.30,-8.60,157.28]],
    ['テテバレ島', 'minor', 'smooth', 81, [-8.67,157.46,-8.71,157.68,-8.79,157.66,-8.76,157.45]],
    ['バングヌ島', 'minor', 'rias', 83, [-8.55,157.92,-8.61,158.08,-8.75,158.06,-8.74,157.90], null, [-8.60,157.96,-8.72,158.00]],
    ['ガトカエ島', 'minor', 'smooth', 82, [-8.73,158.05,-8.77,158.20,-8.86,158.18,-8.84,158.04]],
    ['サンタイサベル島', 'major', 'rias', 89, [-7.30,158.10,-7.40,158.30,-7.54,158.54,-7.68,158.78,-7.84,159.02,-8.02,159.26,-8.20,159.50,-8.36,159.70,-8.48,159.84,-8.56,159.74,-8.48,159.56,-8.38,159.46,-8.28,159.28,-8.14,159.04,-7.96,158.78,-7.78,158.52,-7.58,158.26,-7.42,158.08,-7.34,158.04], [-7.92,158.88], [-7.42,158.22,-7.85,158.85,-8.32,159.52]],
    ['ラッセル諸島', 'minor', 'rias', 97, [-9.01,159.10,-9.03,159.26,-9.13,159.27,-9.14,159.12,-9.08,159.08]],
    ['サボ島', 'minor', 'smooth', 101, [-9.11,159.80,-9.11,159.85,-9.16,159.85,-9.16,159.80], null, null, true],
    ['フロリダ諸島', 'medium', 'rias', 103, [-8.97,160.02,-8.99,160.16,-9.03,160.30,-9.10,160.40,-9.18,160.34,-9.14,160.22,-9.11,160.12,-9.08,160.02,-9.03,159.98], null, [-9.02,160.08,-9.10,160.28]],
    ['ガダルカナル島', 'major', 'smooth', 107, [-9.24,159.58,-9.30,159.70,-9.36,159.84,-9.39,159.98,-9.39,160.06,-9.42,160.18,-9.42,160.32,-9.44,160.42,-9.52,160.58,-9.62,160.74,-9.74,160.86,-9.86,160.84,-9.92,160.68,-9.89,160.46,-9.85,160.22,-9.80,159.96,-9.72,159.72,-9.60,159.56,-9.42,159.53,-9.30,159.54], [-9.66,160.08], [-9.46,159.72,-9.68,160.08,-9.78,160.56]],
    ['マライタ島', 'major', 'smooth', 109, [-8.32,160.55,-8.46,160.70,-8.64,160.86,-8.84,161.04,-9.04,161.22,-9.24,161.38,-9.44,161.52,-9.56,161.58,-9.60,161.50,-9.50,161.34,-9.32,161.16,-9.12,160.98,-8.90,160.80,-8.68,160.64,-8.44,160.48], [-8.95,160.98], [-8.48,160.66,-8.95,161.04,-9.44,161.42]],
    ['マラマシケ島', 'minor', 'smooth', 111, [-9.58,161.46,-9.66,161.58,-9.78,161.56,-9.74,161.42,-9.64,161.42]],
    ['サンクリストバル島', 'major', 'smooth', 113, [-10.18,161.26,-10.26,161.44,-10.38,161.66,-10.50,161.88,-10.64,162.10,-10.78,162.28,-10.88,162.36,-10.94,162.22,-10.84,162.00,-10.70,161.76,-10.54,161.50,-10.36,161.30,-10.22,161.18], [-10.58,161.78], [-10.30,161.40,-10.58,161.82,-10.82,162.20]],
    ['ウルワ島', 'minor', 'smooth', 117, [-9.76,161.92,-9.78,162.00,-9.84,161.99,-9.82,161.91]],
    ['レンネル島', 'medium', 'smooth', 127, [-11.52,159.95,-11.58,160.22,-11.66,160.48,-11.78,160.52,-11.82,160.30,-11.72,160.04,-11.60,159.90], [-11.65,160.25], null, [-11.74,160.42]],
    ['ベローナ島', 'minor', 'smooth', 129, [-11.27,159.75,-11.29,159.84,-11.33,159.83,-11.31,159.74]],
    ['エスピリトゥサント島', 'major', 'rias', 131, [-14.64,166.62,-14.86,166.72,-15.10,166.80,-15.16,166.90,-14.94,166.96,-14.70,167.03,-14.84,167.15,-15.06,167.22,-15.32,167.22,-15.54,167.16,-15.66,166.98,-15.56,166.80,-15.34,166.70,-15.10,166.60,-14.84,166.56], [-15.22,166.95], [-14.78,166.68,-15.22,166.84,-15.52,167.02]],
    ['アオバ島', 'minor', 'smooth', 133, [-15.34,167.72,-15.32,167.92,-15.42,167.94,-15.44,167.74]],
    ['マエウォ島', 'minor', 'smooth', 134, [-14.96,168.08,-15.16,168.12,-15.36,168.14,-15.36,168.04,-15.14,168.02]],
    ['マレクラ島', 'major', 'rias', 135, [-15.86,167.18,-15.96,167.38,-16.12,167.56,-16.30,167.74,-16.48,167.82,-16.58,167.70,-16.52,167.50,-16.38,167.32,-16.20,167.18,-16.02,167.12], [-16.25,167.45], [-15.95,167.25,-16.28,167.48,-16.52,167.70]],
    ['オントンジャワ環礁', 'minor', 'rias', 137, [-5.02,159.22,-5.06,159.58,-5.32,159.72,-5.45,159.48,-5.26,159.16]],
    ['スチュワート諸島', 'minor', 'smooth', 139, [-8.36,162.82,-8.38,162.92,-8.45,162.90,-8.43,162.80]]
  ];

  const ISLANDS = ISLAND_ROWS.map(([name, tier, coast, seed, flatCoords, labelAt, spineFlat, caldera]) => {
    const exp = expandCoastPolygon(toPairs(flatCoords), seed || 1, coast || 'smooth');
    return { name, tier, labelAt, spine: Array.isArray(spineFlat) ? toPairs(spineFlat) : null, isCaldera: Boolean(caldera), calderaAt: Array.isArray(caldera) ? caldera : null, coords: exp.coords, bbox: exp.bbox };
  });

  const SEA_LABELS = [
    ['鉄底海峡', -9.24, 159.94, 9, 'detail', false], ['ニュージョージア海峡 (THE SLOT)', -7.90, 158.05, 10, 'medium', false],
    ['インディスペンサブル海峡', -9.15, 160.75, 9, 'detail', false], ['セントジョージ海峡', -4.55, 152.52, 8.5, 'detail', false],
    ['ブーゲンビル海峡', -6.78, 156.18, 8.5, 'detail', false], ['SOLOMON SEA', -8.60, 154.60, 11, 'wide', false],
    ['CORAL SEA', -13.20, 155.20, 11, 'wide', false], ['NEW BRITAIN TRENCH', -6.68, 150.40, 8.5, 'medium', false],
    ['オントンジャワ環礁', -5.18, 159.45, 8.5, 'medium', true], ['スチュワート諸島', -8.38, 162.86, 8.5, 'detail', true],
    ['エスペランス岬', -9.24, 159.58, 8.5, 'detail', true], ['ルンガ岬', -9.39, 160.05, 8.5, 'detail', true]
  ].map(([ja, lat, lon, size, level, landmark]) => ({ ja, lat, lon, size, level, landmark }));

  const isNearAnchorage = (lat, lon, baseList) => (baseList || global.SolomonLogistics?.bases || []).some((b) => Math.hypot(lat - b.lat, ((lon - b.lon + 540) % 360) - 180) <= 0.06);
  const inBbox = (b, minLat, maxLat, minLon, maxLon) => !b || !(maxLat < b.minLat || minLat > b.maxLat || maxLon < b.minLon || minLon > b.maxLon);

  function isPointInPolygon(lat, lon, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const yi = poly[i][0], xi = poly[i][1], yj = poly[j][0], xj = poly[j][1];
      if (((yi > lat) !== (yj > lat)) && (lon < ((xj - xi) * (lat - yi)) / ((yj - yi) || 1e-12) + xi)) inside = !inside;
    }
    return inside;
  }

  function getIntersection(aLat, aLon, bLat, bLon, cLat, cLon, dLat, dLon) {
    const rLat = bLat - aLat, rLon = bLon - aLon, sLat = dLat - cLat, sLon = dLon - cLon, denom = rLon * sLat - rLat * sLon;
    if (Math.abs(denom) < 1e-12) return null;
    const qpLat = cLat - aLat, qpLon = cLon - aLon, t = (qpLon * sLat - qpLat * sLon) / denom, u = (qpLon * rLat - qpLat * rLon) / denom;
    return (t >= 0 && t <= 1 && u >= 0 && u <= 1) ? [aLat + t * rLat, aLon + t * rLon] : null;
  }

  let coastRings = null, shiftedCache = { centerLon: null, rings: null };
  function getCoastRings() {
    if (coastRings) return coastRings;
    // 海岸線データは東経202〜330等の表現を含む。リング内連続性を保って展開し、
    // リング全体を -180〜180 近傍へ寄せる（日付変更線を跨ぐリングは 180 超の座標を保持する）
    coastRings = (global.SolomonCoastline || []).concat(global.SolomonCoastlineHoles || []).map((flat, idx) => {
      const raw = toPairs(flat), coords = [];
      raw.forEach(([la, lo], i) => { coords.push([la, i === 0 ? lo : lonNear(lo, coords[i - 1][1])]); });
      let minLon = Math.min(...coords.map((c) => c[1])), maxLon = Math.max(...coords.map((c) => c[1]));
      const shift = 360 * Math.round((0 - (minLon + maxLon) / 2) / 360);
      if (shift) coords.forEach((c) => { c[1] += shift; });
      let minLat = Infinity, maxLat = -Infinity; minLon = Infinity; maxLon = -Infinity;
      coords.forEach(([la, lo]) => { minLat = Math.min(minLat, la); maxLat = Math.max(maxLat, la); minLon = Math.min(minLon, lo); maxLon = Math.max(maxLon, lo); });
      return { name: '陸地', coords, bbox: { minLat, maxLat, minLon, maxLon }, isHole: idx >= (global.SolomonCoastline || []).length };
    });
    return coastRings;
  }
  // 動的マップでは各リングを中心経度に近い表現（±360）へ寄せ、bbox と整合させる
  function landPolygons() {
    if (!dynamicArea || !global.SolomonCoastline) return ISLANDS;
    if (shiftedCache.centerLon === CENTER_LON && shiftedCache.rings) return shiftedCache.rings;
    const rings = getCoastRings().map((ring) => {
      const center = (ring.bbox.minLon + ring.bbox.maxLon) / 2;
      const shift = 360 * Math.round((CENTER_LON - center) / 360);
      if (!shift) return ring;
      return { name: ring.name, coords: ring.coords.map(([la, lo]) => [la, lo + shift]), isHole: ring.isHole,
        bbox: { ...ring.bbox, minLon: ring.bbox.minLon + shift, maxLon: ring.bbox.maxLon + shift } };
    });
    shiftedCache = { centerLon: CENTER_LON, rings };
    return rings;
  }
  const pointNearCenter = (lat, lon) => dynamicArea ? [lat, lonNear(lon, CENTER_LON)] : [lat, lon];

  function isPointOnLand(lat, lon, baseList = null) {
    if (isNearAnchorage(lat, lon, baseList)) return null;
    const [pLat, pLon] = pointNearCenter(lat, lon);
    const polys = landPolygons();
    if (polys.some((isl) => isl.isHole && inBbox(isl.bbox, pLat, pLat, pLon, pLon) && isPointInPolygon(pLat, pLon, isl.coords))) return null;
    return polys.find((isl) => !isl.isHole && inBbox(isl.bbox, pLat, pLat, pLon, pLon) && isPointInPolygon(pLat, pLon, isl.coords))?.name || null;
  }

  function findSegmentHitIsland(p1raw, p2raw, baseList = null) {
    const p1 = pointNearCenter(p1raw[0], p1raw[1]), p2 = pointNearCenter(p2raw[0], p2raw[1]);
    const minLat = Math.min(p1[0], p2[0]), maxLat = Math.max(p1[0], p2[0]), minLon = Math.min(p1[1], p2[1]), maxLon = Math.max(p1[1], p2[1]);
    for (const isl of landPolygons()) {
      if (!inBbox(isl.bbox, minLat, maxLat, minLon, maxLon)) continue;
      const poly = isl.coords;
      for (let i = 0; i < poly.length; i++) {
        const hit = getIntersection(p1[0], p1[1], p2[0], p2[1], poly[i][0], poly[i][1], poly[(i + 1) % poly.length][0], poly[(i + 1) % poly.length][1]);
        if (hit && !isNearAnchorage(hit[0], hit[1], baseList)) return isl;
      }
    }
    return null;
  }

  function checkRouteLandCollision(pts, baseList = null) {
    if (!pts || pts.length < 2) return { hasCollision: false, islandName: null };
    for (let s = 0; s < pts.length - 1; s++) {
      const endIsl = isPointOnLand(pts[s + 1][0], pts[s + 1][1], baseList);
      if (endIsl) return { hasCollision: true, islandName: endIsl };
      const hitIsl = findSegmentHitIsland(pts[s], pts[s + 1], baseList);
      if (hitIsl) return { hasCollision: true, islandName: hitIsl.name };
    }
    return { hasCollision: false, islandName: null };
  }

  function buildAvoidanceWaypoints(startPt, targetPt, baseList = null) {
    if (isPointOnLand(targetPt[0], targetPt[1], baseList)) return { waypoints: [], avoidedIslands: [], blockedByLand: true, hasCollision: true, collisionIsland: null };
    const avoidedSet = new Set(), path = [startPt, targetPt];
    const lonDiff = (a, b) => ((a - b + 540) % 360) - 180;
    // 候補は距離だけでなく、挿入後の2区間に残る衝突数で評価する。
    // 従来は最短候補だけを10回まで挿入していたため、島を跨ぐ長距離
    // 指定では衝突が残ったまま受け付けられていた（2027-01-02実測:
    // 初期艦隊×拠点200組中142組で衝突残存）。
    for (let iter = 0; iter < 32; iter++) {
      let replaced = false;
      for (let s = 0; s < path.length - 1; s++) {
        const p1 = path[s], p2 = path[s + 1], hitIsland = findSegmentHitIsland(p1, p2, baseList);
        if (!hitIsland) continue;
        const poly = hitIsland.coords, n = poly.length, step = Math.max(1, Math.floor(n / 40));
        let bestWp = null, bestScore = Infinity;
        const consider = (cLat, cLon) => {
          if (isPointOnLand(cLat, cLon, baseList) || Math.hypot(cLat - p1[0], lonDiff(cLon, p1[1])) < 0.03 || Math.hypot(cLat - p2[0], lonDiff(cLon, p2[1])) < 0.03) return;
          const cand = [cLat, cLon];
          const residual = (findSegmentHitIsland(p1, cand, baseList) ? 1 : 0)
            + (findSegmentHitIsland(cand, p2, baseList) ? 1 : 0);
          const cost = Math.hypot(cLat - p1[0], lonDiff(cLon, p1[1])) + Math.hypot(p2[0] - cLat, lonDiff(p2[1], cLon));
          const score = residual * 100 + cost;
          if (score < bestScore) { bestScore = score; bestWp = cand; }
        };
        for (let i = 0; i < n; i += step) {
          const prev = poly[(i - 1 + n) % n], curr = poly[i], next = poly[(i + 1) % n];
          const tLat = next[0] - prev[0], tLon = next[1] - prev[1], tLen = Math.hypot(tLat, tLon) || 0.01;
          for (const norm of [[-tLon / tLen, tLat / tLen], [tLon / tLen, -tLat / tLen]]) {
            for (const off of [0.06, 0.11]) {
              consider(Number((curr[0] + norm[0] * off).toFixed(3)),
                Number(normalizeLon(curr[1] + norm[1] * off).toFixed(3)));
            }
          }
        }
        if (bestWp) { path.splice(s + 1, 0, bestWp); avoidedSet.add(hitIsland.name); replaced = true; break; }
      }
      if (!replaced) break;
    }
    const collision = checkRouteLandCollision(path, baseList);
    return { waypoints: path.slice(1), avoidedIslands: Array.from(avoidedSet), blockedByLand: false,
      hasCollision: collision.hasCollision, collisionIsland: collision.islandName };
  }

  const tracePoly = (ctx, pts) => { ctx.beginPath(); pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y))); ctx.closePath(); };

  // 戦略側作法へ統一（2026-12-24）: 境界は画面端近くまで使い、ボタン・ズーム・
  // スケールバー・倍率表示・経緯度目盛りの実占有だけを登録して避ける
  const LABEL_BOUNDS = { left: 3, right: 3, top: 5, bottom: 5, cornerRight: 0, cornerBottom: 0 };
  // スケールバー仕様（描画と占有登録で共用し、登録漏れ・ずれを防ぐ）
  function scaleBarSpec(w, h) {
    const pxPerNm = (getPpd(w, h) / 60) * view.scale;
    const chosenNm = [10, 25, 50, 100, 150, 200, 300].find((nm) => nm * pxPerNm >= 54 && nm * pxPerNm <= 135) || 100;
    return { chosenNm, sx: 24, sy: h - 34, sw: Math.max(28, Math.min(w * 0.35, chosenNm * pxPerNm)) };
  }
  function drawScaleBar(ctx, w, h) {
    const { chosenNm, sx, sy, sw } = scaleBarSpec(w, h);
    ctx.strokeStyle = 'rgba(155, 214, 255, 0.78)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + sw, sy); ctx.moveTo(sx, sy - 4); ctx.lineTo(sx, sy + 2); ctx.moveTo(sx + sw, sy - 4); ctx.lineTo(sx + sw, sy + 2); ctx.stroke();
    ctx.fillStyle = 'rgba(155, 214, 255, 0.85)';
    ctx.fillText('0', sx - 2, sy - 6); ctx.fillText(`${chosenNm}nm`, sx + sw - 14, sy - 6); ctx.fillText(`x${view.scale.toFixed(1)}`, w - 42, 46);
  }
  // 経緯度目盛りの実占有矩形（描画条件と同一に計算する。9px等幅で1文字約5.4px）
  function gridLabelRects(w, h) {
    const rects = [];
    const latStep = view.scale >= 2.2 ? 1 : 2, lonStep = view.scale >= 2.2 ? 2 : 4;
    const latRect = (lat, pL, text) => { if (pL.y >= 38 && pL.y <= h - 20) rects.push({ x: 3, y: pL.y - 6, w: text.length * 5.4 + 4, h: 12 }); };
    const lonRect = (pB, text) => { if (pB.x >= 26 && pB.x <= w - 56) rects.push({ x: pB.x - 16, y: h - 20, w: text.length * 5.4 + 4, h: 12 }); };
    if (dynamicArea) {
      for (let lat = Math.ceil(BOUNDS.minLat / latStep) * latStep; lat <= BOUNDS.maxLat; lat += latStep) {
        latRect(lat, geoToPixel(lat, BOUNDS.minLon, w, h), lat === 0 ? '0°' : `${Math.abs(lat)}°${lat > 0 ? 'N' : 'S'}`);
      }
      for (let lon = Math.ceil(BOUNDS.minLon / lonStep) * lonStep; lon <= BOUNDS.maxLon; lon += lonStep) {
        const nl = Math.round(normalizeLon(lon));
        lonRect(geoToPixel(BOUNDS.minLat, lon, w, h), nl === 0 ? '0°' : `${Math.abs(nl)}°${nl > 0 ? 'E' : 'W'}`);
      }
    } else {
      for (let lat = 0; lat >= -20; lat -= latStep) {
        latRect(lat, geoToPixel(lat, 142, w, h), lat === 0 ? '0°' : `${Math.abs(lat)}°S`);
      }
      for (let lon = 144; lon <= 174; lon += lonStep) {
        lonRect(geoToPixel(-21, lon, w, h), `${lon}°E`);
      }
    }
    return rects;
  }
  function registerTacticalOverlayOccupied(occupied, w, h) {
    const bar = scaleBarSpec(w, h);
    // セーフエリア分だけボタン・ズームが内側へ寄るため占有も広げる（監査2026-12-24）
    const sa = window.SolomonMapHelpers.safeAreaInsets ? window.SolomonMapHelpers.safeAreaInsets() : { left: 0, right: 0, bottom: 0 };
    occupied.push(
      { x: 0, y: 0, w: 64 + sa.left, h: 39 }, // 情報ボタン（top7px・高さ32px・実幅約62px）
      { x: w - 64 - sa.right, y: 0, w: 64 + sa.right, h: 39 }, // 戦況ボタン
      { x: w - 48, y: 38, w: 48, h: 12 }, // 倍率表示 x1.0（右上ボタンの直下）
      { x: w - 50 - sa.right, y: h - 140 - sa.bottom, w: 50 + sa.right, h: 140 + sa.bottom }, // ズーム（40pxボタン3個＋gap）
      { x: 20, y: h - 48, w: bar.sw + 20, h: 24 }, // スケールバー（文字「100nm」の右端・上端まで覆う。監査2026-12-24）
      ...gridLabelRects(w, h)
    );
  }
  // ownerTag/exempt配線（横画面残り2026-12-26）: アイコン占有を登録しても自ラベルが
  // 自アイコンに当たって消えないよう、戦略側と同じ免除を渡せるようにする。
  const tryPlaceLabel = (ctx, text, x, y, font, w, h, occupied, boxH = 12, padX = 2, topOff = 9, ownerTag = null) =>
    window.SolomonMapHelpers.tryPlaceLabel(ctx, text, x, y, font, w, h, occupied, boxH, padX, topOff, LABEL_BOUNDS, ownerTag);
  const drawPillBadge = (ctx, text, x, y, font, bg, textColor, borderColor, w, h, occupied, boxH = 13, ownerTag = null) =>
    window.SolomonMapHelpers.drawPillBadge(ctx, text, x, y, font, bg, textColor, borderColor, w, h, occupied, boxH, LABEL_BOUNDS, null, ownerTag);

  function drawDynamicTerrain(ctx, w, h) {
    // 実海岸線（Natural Earth 50m）を接触点中心で切り出して描く
    ctx.save(); ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(34, 84, 128, 0.24)'; ctx.lineWidth = 1; ctx.fillStyle = 'rgba(130, 182, 224, 0.62)'; ctx.font = '9px monospace';
    const latStep = view.scale >= 2.2 ? 1 : 2, lonStep = view.scale >= 2.2 ? 2 : 4;
    for (let lat = Math.ceil(BOUNDS.minLat / latStep) * latStep; lat <= BOUNDS.maxLat; lat += latStep) {
      const pL = geoToPixel(lat, BOUNDS.minLon, w, h), pR = geoToPixel(lat, BOUNDS.maxLon, w, h);
      ctx.beginPath(); ctx.moveTo(pL.x, pL.y); ctx.lineTo(pR.x, pR.y); ctx.stroke();
      if (pL.y >= 38 && pL.y <= h - 20) ctx.fillText(lat === 0 ? '0°' : `${Math.abs(lat)}°${lat > 0 ? 'N' : 'S'}`, 5, pL.y + 3);
    }
    for (let lon = Math.ceil(BOUNDS.minLon / lonStep) * lonStep; lon <= BOUNDS.maxLon; lon += lonStep) {
      const pT = geoToPixel(BOUNDS.maxLat, lon, w, h), pB = geoToPixel(BOUNDS.minLat, lon, w, h);
      ctx.beginPath(); ctx.moveTo(pT.x, pT.y); ctx.lineTo(pB.x, pB.y); ctx.stroke();
      if (pB.x >= 26 && pB.x <= w - 56) { const nl = Math.round(normalizeLon(lon)); ctx.fillText(nl === 0 ? '0°' : `${Math.abs(nl)}°${nl > 0 ? 'E' : 'W'}`, pB.x - 14, h - 10); }
    }
    drawScaleBar(ctx, w, h);
    ctx.strokeStyle = 'rgba(72, 138, 196, 0.38)'; ctx.lineWidth = 1; ctx.strokeRect(4, 4, w - 8, h - 8);
    const stride = view.scale >= 1.5 ? 1 : 2;
    // 沿岸グローは全陸地を塗る前に一括で引く。島ごとにグロー→塗りを繰り返すと、
    // 後から描く島のグローが先に塗った隣接陸地の上へ漏れる（戦略マップ第1段階監査と同種）。
    const rings = [];
    for (const ring of landPolygons()) {
      if (!inBbox(ring.bbox, BOUNDS.minLat, BOUNDS.maxLat, BOUNDS.minLon, BOUNDS.maxLon)) continue;
      const pts = [], geos = [];
      for (let i = 0; i < ring.coords.length; i += stride) {
        pts.push(geoToPixel(ring.coords[i][0], ring.coords[i][1], w, h));
        geos.push(ring.coords[i]);
      }
      if (pts.length >= 3) rings.push({ pts, geos });
    }
    ctx.beginPath();
    rings.forEach(({ pts }) => { pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y))); ctx.closePath(); });
    ctx.strokeStyle = 'rgba(14, 165, 233, 0.14)'; ctx.lineWidth = Math.max(3, Math.min(18, 6.2 * Math.sqrt(view.scale))); ctx.stroke();
    ctx.fillStyle = '#0f251e'; ctx.fill();
    rings.forEach(({ pts, geos }) => {
      // 継ぎ目（経度-30°/329.99°、中心近傍表現では±360°ずれ得る）と南極底辺の
      // 直線区間は輪郭に描かない（全球化の継ぎ目線対策。塗りは全区間を含む）
      const isSeamPt = ([la, lo]) => la < -89.9
        || Math.abs(((lo + 30) % 360 + 360) % 360) < 0.02
        || Math.abs(((lo - 329.99) % 360 + 360) % 360) < 0.02
        || Math.abs(((lo - 180) % 360 + 360) % 360) < 0.02; // 180°は原典の分割線
      ctx.beginPath();
      pts.forEach((p, i) => {
        if (i === 0 || (isSeamPt(geos[i]) && isSeamPt(geos[i - 1]))) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.strokeStyle = '#4fb28f'; ctx.lineWidth = 1.2; ctx.stroke();
    });
    ctx.restore();
  }

  function drawBackgroundAndTerrain(ctx, w, h) {
    if (dynamicArea) { drawDynamicTerrain(ctx, w, h); return; }
    ctx.save(); ctx.lineJoin = 'round';
    BATHYMETRY.forEach((f) => {
      tracePoly(ctx, f.coords.map((c) => geoToPixel(c[0], c[1], w, h)));
      const isTrench = f.type === 'trench';
      ctx.fillStyle = isTrench ? 'rgba(2, 7, 15, 0.56)' : 'rgba(20, 148, 178, 0.13)'; ctx.fill();
      ctx.strokeStyle = isTrench ? 'rgba(26, 72, 118, 0.28)' : 'rgba(45, 212, 191, 0.22)'; ctx.lineWidth = isTrench ? 1 : 0.9;
      if (isTrench) ctx.setLineDash([4, 4]);
      ctx.stroke();
      if (isTrench) ctx.setLineDash([]);
    });
    ctx.restore();

    ctx.strokeStyle = 'rgba(34, 84, 128, 0.24)'; ctx.lineWidth = 1; ctx.fillStyle = 'rgba(130, 182, 224, 0.62)'; ctx.font = '9px monospace';
    for (let lat = 0; lat >= -20; lat -= (view.scale >= 2.2 ? 1 : 2)) {
      const pL = geoToPixel(lat, 142, w, h), pR = geoToPixel(lat, 176, w, h);
      ctx.beginPath(); ctx.moveTo(pL.x, pL.y); ctx.lineTo(pR.x, pR.y); ctx.stroke();
      if (pL.y >= 38 && pL.y <= h - 20) ctx.fillText(lat === 0 ? '0°' : `${Math.abs(lat)}°S`, 5, pL.y + 3);
    }
    for (let lon = 144; lon <= 174; lon += (view.scale >= 2.2 ? 2 : 4)) {
      const pT = geoToPixel(1, lon, w, h), pB = geoToPixel(-21, lon, w, h);
      ctx.beginPath(); ctx.moveTo(pT.x, pT.y); ctx.lineTo(pB.x, pB.y); ctx.stroke();
      if (pB.x >= 26 && pB.x <= w - 56) ctx.fillText(`${lon}°E`, pB.x - 14, h - 10);
    }

    const rose = geoToPixel(-11.2, 155.2, w, h);
    if (isInsideView(rose.x, rose.y, w, h, 30)) {
      const r = Math.max(14, Math.min(26, 15 * Math.sqrt(view.scale)));
      ctx.save(); ctx.strokeStyle = 'rgba(110, 175, 225, 0.24)';
      ctx.beginPath(); ctx.arc(rose.x, rose.y, r, 0, Math.PI * 2);
      ctx.moveTo(rose.x - r * 1.2, rose.y); ctx.lineTo(rose.x + r * 1.2, rose.y);
      ctx.moveTo(rose.x, rose.y - r * 1.2); ctx.lineTo(rose.x, rose.y + r * 1.2); ctx.stroke();
      ctx.fillStyle = 'rgba(130, 195, 240, 0.42)'; ctx.font = 'bold 8px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('N', rose.x, rose.y - r * 1.3); ctx.restore();
    }

    drawScaleBar(ctx, w, h);
    ctx.strokeStyle = 'rgba(72, 138, 196, 0.38)'; ctx.lineWidth = 1; ctx.strokeRect(4, 4, w - 8, h - 8);

    const stride = view.scale >= 1.5 ? 1 : 2;
    // 沿岸グローは全島を塗る前に一括で引く（島ごとの繰り返しだと隣の陸地へ漏れる）。
    const visibleIslands = [];
    for (const isl of ISLANDS) {
      if (view.scale < 0.75 && isl.tier === 'minor') continue;
      if (isl.bbox) {
        const p1 = geoToPixel(isl.bbox.maxLat + 0.3, isl.bbox.minLon - 0.3, w, h), p2 = geoToPixel(isl.bbox.minLat - 0.3, isl.bbox.maxLon + 0.3, w, h);
        if (Math.max(p1.x, p2.x) < 0 || Math.min(p1.x, p2.x) > w || Math.max(p1.y, p2.y) < 0 || Math.min(p1.y, p2.y) > h) continue;
      }
      const pts = [];
      for (let i = 0; i < isl.coords.length; i += stride) pts.push(geoToPixel(isl.coords[i][0], isl.coords[i][1], w, h));
      if (pts.length >= 3) visibleIslands.push({ isl, pts });
    }
    ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath();
    visibleIslands.forEach(({ pts }) => { pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y))); ctx.closePath(); });
    ctx.strokeStyle = 'rgba(14, 165, 233, 0.14)'; ctx.lineWidth = Math.max(3, Math.min(18, 6.2 * Math.sqrt(view.scale))); ctx.stroke();
    ctx.strokeStyle = 'rgba(45, 212, 191, 0.25)'; ctx.lineWidth = Math.max(1.5, Math.min(9, 2.8 * Math.sqrt(view.scale))); ctx.stroke();
    ctx.fillStyle = '#0f251e'; ctx.fill();
    ctx.restore();
    for (const { isl, pts } of visibleIslands) {
      ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      if (isl.spine && view.scale >= 0.75) {
        tracePoly(ctx, pts);
        ctx.save(); ctx.clip();
        const sPts = isl.spine.map((sp) => geoToPixel(sp[0], sp[1], w, h)), baseW = (isl.tier === 'major' ? 15 : 8.5) * Math.sqrt(view.scale);
        [[1.55, 'rgba(22,54,42,0.62)'], [0.92, 'rgba(36,76,58,0.55)'], [0.42, 'rgba(56,106,82,0.48)'], [0.16, 'rgba(84,138,110,0.40)']].forEach(([mul, col]) => {
          ctx.beginPath(); sPts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
          ctx.strokeStyle = col; ctx.lineWidth = Math.max(1.5, baseW * mul); ctx.stroke();
        });
        ctx.restore();
      }

      tracePoly(ctx, pts);
      ctx.strokeStyle = isl.tier === 'major' ? '#4fb28f' : '#39846b'; ctx.lineWidth = isl.tier === 'major' ? 1.35 : 1.05; ctx.stroke();

      if (isl.isCaldera && view.scale >= 1.2) {
        const cal = isl.calderaAt ? geoToPixel(isl.calderaAt[0], isl.calderaAt[1], w, h) : { x: pts.reduce((a, p) => a + p.x, 0) / pts.length, y: pts.reduce((a, p) => a + p.y, 0) / pts.length };
        ctx.beginPath(); ctx.arc(cal.x, cal.y, Math.max(2, Math.min(14, 2.2 * view.scale)), 0, Math.PI * 2);
        ctx.fillStyle = isl.name === 'レンネル島' ? 'rgba(14, 116, 144, 0.62)' : 'rgba(13, 26, 21, 0.85)'; ctx.fill();
        ctx.strokeStyle = 'rgba(79, 178, 143, 0.45)'; ctx.lineWidth = 0.8; ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawLandRoutes(ctx, w, h, baseList, playerSide) {
    const logistics = global.SolomonLogistics;
    if (!baseList?.length || view.scale < 0.8) return;
    const drawnPairs = new Set();
    ctx.save();
    baseList.forEach((b) => {
      if (logistics?.isBaseKnownTo && !logistics.isBaseKnownTo(b, playerSide)) return;
      (b.landRoutes || []).forEach((lr) => {
        const dst = baseList.find((x) => x.id === lr.to);
        if (!dst || (logistics?.isBaseKnownTo && !logistics.isBaseKnownTo(dst, playerSide))) return;
        const pairKey = [b.id, dst.id].sort().join('::');
        if (drawnPairs.has(pairKey)) return;
        drawnPairs.add(pairKey);

        const p1 = geoToPixel(b.lat, b.lon, w, h), p2 = geoToPixel(dst.lat, dst.lon, w, h);
        if (!isInsideView(p1.x, p1.y, w, h, 40) && !isInsideView(p2.x, p2.y, w, h, 40)) return;
        const isJungle = lr.terrain === 'jungle', isRoad = lr.terrain === 'road';
        ctx.strokeStyle = isJungle ? 'rgba(217, 119, 6, 0.72)' : isRoad ? 'rgba(250, 204, 21, 0.78)' : 'rgba(214, 158, 46, 0.75)';
        ctx.lineWidth = Math.max(1.4, Math.min(3.2, 1.5 * Math.sqrt(view.scale)));
        ctx.setLineDash(isJungle ? [2, 3] : isRoad ? [] : [5, 3]);
        ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
      });
    });
    ctx.setLineDash([]);
    ctx.restore();
  }

  // 離脱海域: 円は地形直後、ラベルは艦隊・拠点ラベルの後段（監査2026-12-24:
  // 情報ラベルが場所を先取りして単一候補の艦隊名・拠点名を消していた）
  function drawWithdrawalZones(ctx, w, h, pxPerNm, zones, playerSide, occupied, mode = 'circle') {
    const zList = Array.isArray(zones) && zones.length ? zones : (global.SolomonLogistics?.DEFAULT_WITHDRAWAL_ZONES || []);
    if (!zList.length) return;
    ctx.save();
    zList.forEach((z) => {
      const pos = geoToPixel(z.lat, z.lon, w, h);
      const r = Math.max(10, (z.radiusNm || 32) * pxPerNm);
      if (!isInsideView(pos.x, pos.y, w, h, r + 40)) return;
      const isOwn = z.owner === playerSide;
      const col = resolveOwnerColor(z.owner);

      if (mode === 'circle') {
      ctx.strokeStyle = isOwn ? col : 'rgba(148, 163, 184, 0.45)';
      ctx.fillStyle = isOwn ? (z.owner === 'JP' ? 'rgba(255, 107, 107, 0.08)' : 'rgba(92, 168, 255, 0.08)') : 'rgba(148, 163, 184, 0.03)';
      ctx.lineWidth = isOwn ? 1.8 : 1.1;
      ctx.setLineDash([6, 4]);
      ctx.beginPath(); ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.setLineDash([]);
      return;
      }
      const label = `[離脱海域:${z.short}]`;
      ctx.font = 'bold 9.5px sans-serif';
      const tw = ctx.measureText(label).width;
      const lx = Math.max(6, Math.min(w - tw - 6, pos.x - tw * 0.5));
      // 候補探索（監査2026-12-26）: 中心固定だと同位置のアイコン占有で消えた
      for (const ly of [pos.y + 3, pos.y + r + 14, pos.y - r - 6, pos.y + 20, pos.y - 14]) {
        if (drawPillBadge(ctx, label, lx, Math.max(14, Math.min(h - 14, ly)), 'bold 9.5px sans-serif',
          isOwn ? 'rgba(10, 24, 40, 0.90)' : 'rgba(12, 18, 28, 0.76)',
          isOwn ? '#fff3c4' : '#94a3b8',
          isOwn ? col : 'rgba(148, 163, 184, 0.5)', w, h, occupied, 13)) break;
      }
    });
    ctx.restore();
  }

  function drawFogOfWarOverlay(ctx, w, h, pxPerNm, friendlyFleets, friendlyBases, friendlyFlights, phase) {
    const logistics = global.SolomonLogistics, airApi = global.SolomonAircraft;
    if (!logistics) return;
    if (!fogCanvas) { fogCanvas = document.createElement('canvas'); fogCtx = fogCanvas.getContext('2d'); }
    const iw = Math.max(1, Math.floor(w)), ih = Math.max(1, Math.floor(h));
    if (fogCanvas.width !== iw || fogCanvas.height !== ih) { fogCanvas.width = iw; fogCanvas.height = ih; }

    fogCtx.save();
    fogCtx.globalCompositeOperation = 'source-over';
    fogCtx.clearRect(0, 0, iw, ih);
    fogCtx.fillStyle = phase === 'night' ? 'rgba(1, 4, 12, 0.50)' : 'rgba(2, 7, 16, 0.40)';
    fogCtx.fillRect(0, 0, iw, ih);
    fogCtx.globalCompositeOperation = 'destination-out';

    const punchSoftCircle = (lat, lon, rangeNm) => {
      if (rangeNm <= 0) return;
      const p = geoToPixel(lat, lon, w, h), r = rangeNm * pxPerNm;
      if (p.x + r < 0 || p.x - r > iw || p.y + r < 0 || p.y - r > ih || r < 2) return;
      const grad = fogCtx.createRadialGradient(p.x, p.y, r * 0.72, p.x, p.y, r);
      grad.addColorStop(0, 'rgba(0,0,0,1)'); grad.addColorStop(0.65, 'rgba(0,0,0,0.72)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
      fogCtx.fillStyle = grad; fogCtx.beginPath(); fogCtx.arc(p.x, p.y, r, 0, Math.PI * 2); fogCtx.fill();
    };

    (friendlyBases || []).forEach((b) => punchSoftCircle(b.lat, b.lon, logistics.getEffectiveReconRange('base', b, phase)));
    (friendlyFleets || []).forEach((f) => punchSoftCircle(f.lat, f.lon, logistics.getEffectiveReconRange('fleet', f, phase)));
    (friendlyFlights || []).forEach((fl) => {
      const wNm = airApi?.getFlightReconWidthNm ? airApi.getFlightReconWidthNm(fl, phase) : (phase === 'night' ? 10 : 24), r = wNm * pxPerNm;
      if (r >= 2 && typeof fl.prevLat === 'number' && (fl.prevLat !== fl.lat || fl.prevLon !== fl.lon)) {
        const p1 = geoToPixel(fl.prevLat, fl.prevLon, w, h), p2 = geoToPixel(fl.lat, fl.lon, w, h);
        fogCtx.lineCap = 'round'; fogCtx.strokeStyle = 'rgba(0,0,0,0.55)'; fogCtx.lineWidth = r * 1.7;
        fogCtx.beginPath(); fogCtx.moveTo(p1.x, p1.y); fogCtx.lineTo(p2.x, p2.y); fogCtx.stroke();
      }
      punchSoftCircle(fl.lat, fl.lon, wNm);
    });
    fogCtx.restore();
    ctx.drawImage(fogCanvas, 0, 0, w, h);
  }

  function drawReconSectorPreview(ctx, w, h, pxPerNm, sourceUnit, preview, reconWidthNm, occupied = null) {
    const logistics = global.SolomonLogistics, airApi = global.SolomonAircraft;
    if (!logistics || !airApi || !sourceUnit || !preview) return;
    const lines = airApi.computeReconSectorLines(sourceUnit.lat, sourceUnit.lon, preview.bearingDeg, preview.rangeNm, preview.spreadDeg, preview.lineCount);
    if (!lines.length) return;

    const originPt = geoToPixel(sourceUnit.lat, sourceUnit.lon, w, h), halfSpread = (preview.spreadDeg || 0) * 0.5;
    ctx.save();
    if (preview.spreadDeg > 0) {
      const lPt = logistics.calcDestinationPoint(sourceUnit.lat, sourceUnit.lon, preview.bearingDeg - halfSpread, preview.rangeNm);
      const rPt = logistics.calcDestinationPoint(sourceUnit.lat, sourceUnit.lon, preview.bearingDeg + halfSpread, preview.rangeNm);
      const lPx = geoToPixel(lPt[0], lPt[1], w, h), rPx = geoToPixel(rPt[0], rPt[1], w, h);
      ctx.strokeStyle = 'rgba(255, 209, 102, 0.35)'; ctx.lineWidth = 1; ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(originPt.x, originPt.y); ctx.lineTo(lPx.x, lPx.y); ctx.moveTo(originPt.x, originPt.y); ctx.lineTo(rPx.x, rPx.y); ctx.stroke(); ctx.setLineDash([]);
    }

    const bandWidthPx = Math.max(4, (reconWidthNm || 24) * 2 * pxPerNm);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const projLines = lines.map((ln) => ({ ln, tPx: geoToPixel(ln.turnLat, ln.turnLon, w, h), cPx: geoToPixel(ln.crossLat, ln.crossLon, w, h) }));

    projLines.forEach(({ tPx, cPx }) => {
      ctx.strokeStyle = 'rgba(82, 196, 26, 0.14)'; ctx.lineWidth = bandWidthPx;
      ctx.beginPath(); ctx.moveTo(originPt.x, originPt.y); ctx.lineTo(tPx.x, tPx.y); ctx.lineTo(cPx.x, cPx.y); ctx.stroke();
    });
    projLines.forEach(({ ln, tPx, cPx }) => {
      ctx.strokeStyle = 'rgba(149, 222, 100, 0.90)'; ctx.lineWidth = 1.6; ctx.setLineDash([5, 3]);
      ctx.beginPath(); ctx.moveTo(originPt.x, originPt.y); ctx.lineTo(tPx.x, tPx.y); ctx.lineTo(cPx.x, cPx.y); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = '#b7eb8f'; ctx.beginPath(); ctx.arc(tPx.x, tPx.y, 3.2, 0, Math.PI * 2); ctx.fill();
      ctx.font = 'bold 9px monospace'; ctx.fillStyle = '#d9f7be';
      const lineLabel = `#${ln.lineIndex}(${String(ln.bearingDeg).padStart(3, '0')}°)`;
      ctx.fillText(lineLabel, tPx.x + 5, tPx.y - 3);
      // 転回点と線番号を占有登録し、後段の艦隊・拠点ラベルが上に乗らないようにする
      // （横画面残り2026-12-26。帯・線自体は登録しない）
      if (occupied) occupied.push(
        { x: tPx.x - 4, y: tPx.y - 4, w: 8, h: 8, ownerTag: 'reconPreview' },
        { x: tPx.x + 4, y: tPx.y - 12, w: ctx.measureText(lineLabel).width + 2, h: 12, ownerTag: 'reconPreview' });
    });
    ctx.restore();
  }

  function drawRangeRing(ctx, center, radius, stroke, fill, dash, label, labelColor, ringLabels) {
    if (radius <= 0) return;
    ctx.strokeStyle = stroke; ctx.lineWidth = 1.25; ctx.setLineDash(dash);
    ctx.beginPath(); ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    ctx.stroke(); ctx.setLineDash([]);
    if (label && ringLabels) ringLabels.push([label, center, radius, labelColor || stroke]);
  }

  function isFlightVisible(fl, fleets, baseList, playerSide, phase = 'day', ctx = {}) {
    if (fl.owner === playerSide
      || global.SolomonLogistics?.isAlliedFaction?.(fl.owner, playerSide)) return true;
    const logistics = global.SolomonLogistics;
    if (!logistics?.perceivedAirThreat) return false;
    // 敵航空隊は探知判定を通った場合だけ表示する（監査2026-12-28）。
    // センサー圏はAI警戒・緊急発進と同じ警戒圏ヘルパーを使う
    // （旧表示圏は基地180nm・艦隊24nmで年代・電探が反映されなかった）
    const eraYear = Number.isFinite(ctx.eraYear) ? ctx.eraYear : 1942;
    const friendly = (owner) => owner === playerSide
      || logistics.isAlliedFaction?.(owner, playerSide);
    const warnOpts = (unit) => ({ eraYear, phase,
      factionState: ctx.factions?.[unit.owner] || null,
      patrolAir: logistics.hasPatrolAirNear?.(ctx.airFlights, unit.owner, unit) });
    const sensors = [
      ...(baseList || []).filter((b) => friendly(b.owner) && (b.airbaseLv || 0) > 0
        && ['airfield', 'seaplane', 'watchtower'].includes(b.airType))
        .map((b) => ({ unit: b, nm: logistics.airWarningRangeNm?.('base', b, warnOpts(b)) || 0 })),
      ...(fleets || []).filter((f) => friendly(f.owner))
        .map((f) => ({ unit: f, nm: logistics.airWarningRangeNm?.('fleet', f, warnOpts(f)) || 0 }))
    ];
    return sensors.some(({ unit, nm }) => nm > 0
      && logistics.perceivedAirThreat(fl, playerSide, unit,
        { phase, eraYear, sensorNm: nm,
          reconDoctrine: ctx.factions?.[unit.owner]?.reconDoctrine }).detected);
  }

  function drawMap(ctx, w, h, state) {
    const logistics = global.SolomonLogistics, playerSide = state?.playerSide || 'JP', factionState = state?.factionState || null;
    // 戦術ターンは時間刻みのため、地上戦・拠点推定には戦略ターンを渡す。
    // 戦略ターンが取れない場合は非表示側へ倒す（fail-closed。監査2026-12-26）。
    const stratTurn = global.SolomonConstants.strategicTurnFromHourBase(state?.timeBaseHour, Number.MAX_SAFE_INTEGER);
    const baseList = state?.bases || logistics?.bases || [], allFleets = state?.fleets || [];
    const friendlyFleets = allFleets.filter((f) => f.owner === playerSide), friendlyBases = baseList.filter((b) => b.owner === playerSide);
    const friendlyFlights = (state?.airFlights || []).filter((fl) => fl.owner === playerSide);
    const selType = state?.selectedType || 'base', selId = state?.selectedId || null, phase = state?.phase || 'day';
    const airFlights = (state?.airFlights || []).filter((fl) => isFlightVisible(fl, allFleets, baseList, playerSide, phase, { eraYear: state?.eraYear, factions: state?.factions, airFlights: state?.airFlights }));
    const combatMarkers = Array.isArray(state?.combatMarkers) ? state.combatMarkers : [];
    const pxPerNm = (getPpd(w, h) / 60) * view.scale, occupied = [], ringLabels = [];
    registerTacticalOverlayOccupied(occupied, w, h);

    ctx.clearRect(0, 0, w, h);
    if (phase !== 'day') { ctx.fillStyle = phase === 'night' ? 'rgba(1, 4, 11, 0.42)' : 'rgba(24, 12, 36, 0.20)'; ctx.fillRect(0, 0, w, h); }

    drawBackgroundAndTerrain(ctx, w, h);
    drawLandRoutes(ctx, w, h, baseList, playerSide);
    drawFogOfWarOverlay(ctx, w, h, pxPerNm, friendlyFleets, friendlyBases, friendlyFlights, phase);
    drawWithdrawalZones(ctx, w, h, pxPerNm, state?.withdrawalZones, playerSide, occupied, 'circle');

    const selFleetObj = selType === 'fleet' ? allFleets.find((f) => f.id === selId) : null;
    const selFleetDisp = selFleetObj ? getFleetDisplayInfo(selFleetObj, playerSide) : null;
    const selBaseObj = selType === 'base' ? baseList.find((b) => b.id === selId) : null;

    if (selFleetObj && selFleetDisp) {
      const c = geoToPixel(selFleetDisp.lat, selFleetDisp.lon, w, h);
      ctx.save();
      if (selFleetObj.owner === playerSide) {
        const kt = logistics?.getFleetMovementSpec(selFleetObj, factionState).speedKt || 20;
        drawRangeRing(ctx, c, kt * 12 * pxPerNm, 'rgba(100, 210, 255, 0.34)', null, [4, 4], `12h(${kt * 12}nm)`, 'rgba(140, 224, 255, 0.78)', ringLabels);
        drawRangeRing(ctx, c, kt * 24 * pxPerNm, 'rgba(100, 210, 255, 0.18)', null, [2, 4], `24h(${kt * 24}nm)`, 'rgba(140, 224, 255, 0.65)', ringLabels);
        const sens = logistics?.getFleetSensors ? logistics.getFleetSensors(selFleetObj, phase, factionState) : null;
        if (sens) drawRangeRing(ctx, c, sens.surfaceEffNm * pxPerNm, 'rgba(129, 199, 132, 0.35)', 'rgba(129, 199, 132, 0.04)', [3, 3]);
        if (selFleetObj.type === 'SS') {
          const hasTorps = (global.SolomonShips?.summarizeFleetShips?.(selFleetObj, factionState)?.totalTorpCount || 0) > 0;
          const torpRange = hasTorps ? (selFleetObj.subDepth === 'surface' ? 8 : selFleetObj.subDepth === 'periscope' ? 6 : 0) : 0;
          drawRangeRing(ctx, c, torpRange * pxPerNm, 'rgba(255, 107, 107, 0.72)', 'rgba(255, 107, 107, 0.08)', [3, 2], `雷撃射程(${torpRange}nm)`, 'rgba(255, 163, 158, 0.90)', ringLabels);
        } else if (selFleetObj.aswSweepMode && sens?.sonarNm > 0) {
          drawRangeRing(ctx, c, sens.sonarNm * pxPerNm, 'rgba(77, 208, 225, 0.72)', 'rgba(77, 208, 225, 0.08)', [2, 2], `対潜掃討ソナー(${sens.sonarNm}nm)`, 'rgba(128, 222, 234, 0.92)', ringLabels);
        }
      } else if (selFleetDisp.mode === 'ghost') {
        const estRadius = Math.min(220, Math.max(1, (state?.currentTurn || 1) - (selFleetDisp.intel?.lastTurn || 1)) * (selFleetDisp.intel?.estSpeedKt || 20));
        drawRangeRing(ctx, c, estRadius * pxPerNm, 'rgba(255, 183, 77, 0.35)', 'rgba(255, 183, 77, 0.04)', [3, 4], `推定移動圏(${estRadius}nm)`, 'rgba(255, 204, 128, 0.82)', ringLabels);
      }
      ctx.restore();
    } else if (selBaseObj && (!logistics?.isBaseKnownTo || logistics.isBaseKnownTo(selBaseObj, playerSide))) {
      // 敵拠点の行動半径リングは推定飛行場規模由来にする（真Lvで描かない）
      const selFriendly = selBaseObj.owner === playerSide
        || logistics?.isAlliedFaction?.(selBaseObj.owner, playerSide);
      // 敵拠点リングは鮮度内の偵察記録がある場合だけ、真の施設種別を
      // 保持しない合成オブジェクトで汎用表示する（2026-12-28）
      const snapRing = selFriendly ? null : selBaseObj.intel?.[playerSide];
      const ringAge = snapRing?.everInspected && stratTurn != null
        ? logistics?.intelAgeTurns?.(snapRing.lastTurn, stratTurn) : Infinity;
      const estAirLv = ringAge <= 5 ? snapRing.estAirbaseLv : null;
      const airSpec = selFriendly ? logistics?.getBaseAirSpec(selBaseObj)
        : (estAirLv > 0 ? logistics?.getBaseAirSpec({ airType: 'airfield',
            airbaseLv: Math.round(estAirLv), maxAirbaseLv: Math.round(estAirLv),
            runwayDamage: 0 }) : null);
      if (airSpec?.rangeNm > 0) {
        ctx.save();
        // 正確な行動半径は自軍拠点だけ。同盟拠点は概数に丸める（監査2027-01-01）
        const ringOwn = selBaseObj.owner === playerSide;
        const ringNm = ringOwn ? airSpec.rangeNm
          : Math.max(10, Math.round(airSpec.rangeNm / 10) * 10);
        drawRangeRing(ctx, geoToPixel(selBaseObj.lat, selBaseObj.lon, w, h), ringNm * pxPerNm, airSpec.ringStroke, airSpec.ringFill, airSpec.ringDash, ringOwn ? `${airSpec.ringLabel}(${airSpec.rangeNm}nm)` : `航空施設の行動半径（${selFriendly ? '概況' : '推定'}・約${ringNm}nm）`, airSpec.ringText, ringLabels);
        ctx.restore();
      }
    }

    if (state?.strikePreview && state?.strikeSource && state.strikePreview.maxRangeNm > 0) {
      ctx.save();
      const strikeCenter = geoToPixel(state.strikeSource.lat, state.strikeSource.lon, w, h);
      // 長距離半径の輪も描く。標準半径だけだと、届く長距離目標が
      // 圏外に見えて手動発進の判断を誤る（監査2026-12-29）
      if (state.strikePreview.longRangeNm > state.strikePreview.maxRangeNm) {
        drawRangeRing(ctx, strikeCenter, state.strikePreview.longRangeNm * pxPerNm, 'rgba(255, 183, 77, 0.55)', 'rgba(255, 183, 77, 0.04)', [2, 5], `長距離編隊の上限(${state.strikePreview.longRangeNm}nm)`, 'rgba(255, 204, 128, 0.92)', ringLabels);
      }
      drawRangeRing(ctx, strikeCenter, state.strikePreview.maxRangeNm * pxPerNm, 'rgba(255, 120, 117, 0.62)', 'rgba(255, 120, 117, 0.06)', [6, 4], `攻撃行動半径(${state.strikePreview.maxRangeNm}nm)`, 'rgba(255, 163, 158, 0.92)', ringLabels);
      ctx.restore();
    }
    if (state?.reconPreview && state?.reconSource) drawReconSectorPreview(ctx, w, h, pxPerNm, state.reconSource, state.reconPreview, state.reconWidthNm || 24, occupied);

    const selFleetId = selType === 'fleet' ? selId : null;
    // アイコン占有の事前登録（横画面残り2026-12-26）: 後段描画のアイコン・番号が
    // 先行ラベルを塗り潰さないよう、艦隊・拠点アイコンと選択中waypoint点・番号を
    // ラベル配置前に登録する。自ラベルは ownerTag 免除で自アイコンを避けなくてよい。
    allFleets.forEach((f) => {
      const disp = getFleetDisplayInfo(f, playerSide);
      if (!disp) return;
      const pos = geoToPixel(disp.lat, disp.lon, w, h);
      if (!isInsideView(pos.x, pos.y, w, h, 36)) return;
      const isSelF = f.id === selFleetId;
      const half = isSelF ? 16 : 10;
      occupied.push({ x: pos.x - half, y: pos.y - half, w: half * 2, h: half * 2, ownerTag: `fleetMarker:${f.id}` });
    });
    baseList.forEach((b) => {
      if (logistics?.isBaseKnownTo && !logistics.isBaseKnownTo(b, playerSide)) return;
      const pos = geoToPixel(b.lat, b.lon, w, h);
      if (!isInsideView(pos.x, pos.y, w, h, 32)) return;
      const isSelB = selType === 'base' && b.id === selId;
      const half = isSelB ? 16 : logistics?.groundBattleViewForObserver?.(b, playerSide, stratTurn)?.visible ? 13 : 8;
      occupied.push({ x: pos.x - half, y: pos.y - half, w: half * 2, h: half * 2, ownerTag: `baseMarker:${b.id}` });
      if (view.scale >= 1.6 && b.owner === playerSide) {
        const airSpec = logistics?.getBaseAirSpec(b);
        ctx.font = 'bold 8.5px sans-serif';
        if (airSpec?.lv > 0) occupied.push({ x: pos.x - 23, y: pos.y - 19, w: ctx.measureText(`${airSpec.shortIcon}${airSpec.lv}`).width + 2, h: 11, ownerTag: `baseDecor:${b.id}` });
        if (b.portLv > 0) occupied.push({ x: pos.x + 5, y: pos.y + 6, w: ctx.measureText(`[泊${b.portLv}]`).width + 2, h: 11, ownerTag: `baseDecor:${b.id}` });
      }
    });
    // 交戦マーカー円・航空機アイコンも占有登録（2027-01-01、横画面残り）。
    // 自ラベルは ownerTag 免除で自アイコンを避けなくてよい。
    combatMarkers.forEach((cm) => {
      const pos = geoToPixel(cm.lat, cm.lon, w, h);
      if (!isInsideView(pos.x, pos.y, w, h, 36)) return;
      occupied.push({ x: pos.x - 18, y: pos.y - 18, w: 36, h: 36, ownerTag: 'combatMarker' });
    });
    airFlights.forEach((fl) => {
      const pos = geoToPixel(fl.lat, fl.lon, w, h);
      if (!isInsideView(pos.x, pos.y, w, h, 24)) return;
      occupied.push({ x: pos.x - 8, y: pos.y - 8, w: 16, h: 16, ownerTag: `flightMarker:${fl.id}` });
    });
    friendlyFleets.forEach((f) => {
      if (!f.waypoints?.length || f.id !== selFleetId) return;
      f.waypoints.forEach((gp, i) => {
        const sp = geoToPixel(gp[0], gp[1], w, h);
        ctx.font = 'bold 8.5px sans-serif';
        occupied.push(
          { x: sp.x - 5, y: sp.y - 5, w: 10, h: 10, ownerTag: 'waypoint' },
          { x: sp.x + 5, y: sp.y - 13, w: ctx.measureText(String(i + 1)).width + 2, h: 11, ownerTag: 'waypoint' });
      });
    });
    allFleets.forEach((f) => {
      const disp = getFleetDisplayInfo(f, playerSide);
      if (!disp) return;
      const pos = geoToPixel(disp.lat, disp.lon, w, h);
      if (!isInsideView(pos.x, pos.y, w, h, 36)) return;
      const isSel = f.id === selFleetId, isGhost = disp.mode === 'ghost', col = resolveOwnerColor(f.owner);
      // 敵の艦種は推定の範囲内だけ（精度1では潜水艦とも分からない。2026-12-26）
      const isOwnFleet = f.owner === playerSide
        || global.SolomonLogistics?.isAlliedFaction?.(f.owner, playerSide);
      const estTop = disp.intel?.estimatedTopCategory || null;
      const isSub = isOwnFleet ? f.type === 'SS'
        : disp.detailLevel >= 2 && (estTop === 'SS'
          || (disp.intel?.estimatedRoles || '').includes('潜水'));
      const isSubmerged = isOwnFleet && f.type === 'SS' && f.subDepth !== 'surface', r = isSub ? 7.5 : 8.5;

      ctx.save();
      if (isGhost) ctx.globalAlpha = 0.68; else if (isSubmerged) ctx.globalAlpha = 0.78;
      if (isSel) { ctx.strokeStyle = isGhost ? '#ffb74d' : '#ffd166'; ctx.lineWidth = 2.4; if (isGhost || isSubmerged) ctx.setLineDash([3, 2]); ctx.beginPath(); ctx.arc(pos.x, pos.y, 15, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]); }
      if (!isOwnFleet && disp.detailLevel >= 2 && typeof disp.intel?.headingDeg === 'number') {
        const rad = ((disp.intel.headingDeg - 90) * Math.PI) / 180;
        ctx.strokeStyle = isGhost ? 'rgba(255, 183, 77, 0.7)' : 'rgba(255, 224, 130, 0.85)'; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(pos.x, pos.y); ctx.lineTo(pos.x + Math.cos(rad) * 20, pos.y + Math.sin(rad) * 20); ctx.stroke();
      }

      ctx.beginPath();
      if (isSub) ctx.ellipse(pos.x, pos.y, r + 2.5, r * 0.68, 0, 0, Math.PI * 2);
      else { ctx.moveTo(pos.x, pos.y - r); ctx.lineTo(pos.x + r, pos.y); ctx.lineTo(pos.x, pos.y + r); ctx.lineTo(pos.x - r, pos.y); ctx.closePath(); }
      if (isGhost || isSubmerged) { ctx.fillStyle = 'rgba(10, 26, 44, 0.88)'; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 1.6; ctx.setLineDash([2, 2]); ctx.stroke(); ctx.setLineDash([]); }
      else { ctx.fillStyle = col; ctx.fill(); ctx.strokeStyle = '#040b12'; ctx.lineWidth = 1.6; ctx.stroke(); }

      ctx.fillStyle = (isGhost || isSubmerged) ? col : '#05101a';
      ctx.font = isSub ? 'bold 7px sans-serif' : 'bold 7.5px sans-serif'; ctx.textAlign = 'center';
      const typeMark = isOwnFleet ? (f.type === 'SS' ? (f.subDepth === 'deep' ? '深' : 'SS') : f.type)
        : disp.detailLevel >= 2
          ? ({ CV: '空', BB: '戦', CA: '巡', DD: '駆', AUX: '補', SS: '潜' }[estTop] || '?') : '?';
      ctx.fillText(typeMark, pos.x, pos.y + 2.5);
      ctx.textAlign = 'left';

      const subPrefix = f.type === 'SS' && f.owner === playerSide ? (f.subDepth === 'deep' ? '[深]' : f.subDepth === 'periscope' ? '[潜]' : '[浮]') : '';
      const statusTags = f.owner === playerSide ? `${subPrefix}${(f.type !== 'SS' || f.subDepth === 'surface') && f.radioSilence === false ? '[電]' : ''}${f.aswSweepMode ? '[掃]' : ''}` : '';
      const estN = disp.intel?.estimatedCount > 0 ? disp.intel.estimatedCount : null;
      const baseLabel = isOwnFleet ? `${statusTags}${f.short}`
        : disp.detailLevel >= 3
          ? `${f.short}（${disp.intel?.closeVisual && estN ? `${estN}隻` : `約${estN || '?'}隻?`}）`
          : disp.detailLevel === 2
            ? `敵艦隊（${disp.intel?.estimatedTopLabel ? `${disp.intel.estimatedTopLabel}?・` : ''}約${estN || '?'}隻）`
            : `未確認艦隊（規模：${disp.intel?.estimatedSizeBand || '不明'}）`;
      const badgeLabel = isGhost ? `※${baseLabel}(T${disp.intel?.lastTurn || '?'})` : baseLabel, font = isSel ? 'bold 10.5px sans-serif' : '10px sans-serif';
      ctx.font = font;
      // 候補探索（横画面残り2026-12-26）: アイコン占有登録で単一候補が塞がれても
      // 脱落に変換しないよう上下左右を試す。自アイコンは免除。
      const btw = ctx.measureText(badgeLabel).width;
      const fleetCands = [
        [pos.x - btw * 0.5, pos.y - 14 - (isSel ? 4 : 0)],
        [pos.x - btw * 0.5, pos.y + 22 + (isSel ? 4 : 0)],
        [pos.x + 13 + (isSel ? 5 : 0), pos.y + 3.5],
        [pos.x - btw - 13 - (isSel ? 5 : 0), pos.y + 3.5],
        [pos.x + 13 + (isSel ? 5 : 0), pos.y - 14 - (isSel ? 4 : 0)],
        [pos.x - btw - 13 - (isSel ? 5 : 0), pos.y - 14 - (isSel ? 4 : 0)],
        [pos.x + 13 + (isSel ? 5 : 0), pos.y + 22 + (isSel ? 4 : 0)],
        [pos.x - btw - 13 - (isSel ? 5 : 0), pos.y + 22 + (isSel ? 4 : 0)],
        [Math.max(6, Math.min(w - btw - 6, pos.x - btw * 0.5)), Math.max(14, Math.min(h - 8, pos.y + 22 + (isSel ? 4 : 0)))],
        [Math.max(6, Math.min(w - btw - 6, pos.x - btw * 0.5)), Math.max(14, Math.min(h - 8, pos.y - 14 - (isSel ? 4 : 0)))]];
      for (const [lx, ly] of fleetCands) {
        if (drawPillBadge(ctx, badgeLabel, lx, ly, font,
          isSel ? 'rgba(32, 24, 6, 0.92)' : isGhost ? 'rgba(18, 22, 32, 0.84)' : 'rgba(6, 18, 30, 0.86)',
          isSel ? '#fff3c4' : isGhost ? '#ffd599' : '#eef7ff', isSel ? '#ffd166' : col, w, h, occupied, 13,
          { tag: `fleetLabel:${f.id}`, exempt: [`fleetMarker:${f.id}`] })) break;
      }
      ctx.restore();
    });

    baseList.forEach((b) => {
      if (logistics?.isBaseKnownTo && !logistics.isBaseKnownTo(b, playerSide)) return;
      const pos = geoToPixel(b.lat, b.lon, w, h);
      if (!isInsideView(pos.x, pos.y, w, h, 32)) return;
      const isSel = selType === 'base' && b.id === selId, airSpec = logistics?.getBaseAirSpec(b);
      const gbSol = logistics?.groundBattleViewForObserver?.(b, playerSide, stratTurn);
      const isGroundBattle = Boolean(gbSol?.visible);
      const isSuppressed = (b.prepSuppressTurns || 0) > 0 && Boolean(gbSol?.involved);
      ctx.save();
      if (isGroundBattle) {
        ctx.strokeStyle = '#ff9f43'; ctx.lineWidth = 2.0; ctx.setLineDash([3, 2]);
        ctx.beginPath(); ctx.arc(pos.x, pos.y, 11.5, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
      }
      if (isSel) { ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.arc(pos.x, pos.y, 14.5, 0, Math.PI * 2); ctx.stroke(); }

      ctx.fillStyle = resolveOwnerColor(b.owner);
      ctx.beginPath();
      if (b.canLand === false) {
        ctx.rect(pos.x - 6, pos.y - 6, 12, 12);
      } else {
        ctx.arc(pos.x, pos.y, 6.8, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.strokeStyle = '#050e17'; ctx.lineWidth = 1.5; ctx.stroke();

      if (view.scale >= 1.6 && b.owner === playerSide) {
        ctx.font = 'bold 8.5px sans-serif';
        if (airSpec?.lv > 0) { ctx.fillStyle = airSpec.ringText; ctx.fillText(`${airSpec.shortIcon}${airSpec.lv}`, pos.x - 22, pos.y - 10); }
        if (b.portLv > 0) { ctx.fillStyle = '#80deea'; ctx.fillText(`[泊${b.portLv}]`, pos.x + 6, pos.y + 15); }
      }
      const statusPrefix = `${isGroundBattle ? '[地上戦]' : ''}${isSuppressed ? '[制圧]' : ''}`;
      const labelText = `${statusPrefix}${b.short}`;
      const font = isSel ? 'bold 11px sans-serif' : '10.5px sans-serif';
      ctx.font = font;
      const tw = ctx.measureText(labelText).width, pad = Math.min(8, Math.max(0, (view.scale - 1.0) * 1.2));
      // 候補探索（横画面残り2026-12-26）: 従来位置を先頭に、反対側・上下を試す。
      // 自アイコン・自装飾は免除（装飾は自ラベルで覆ってもよい従来の見え方を保つ）。
      const primaryX = isSel ? pos.x - tw * 0.5 : (b.labelSide === 'left' ? pos.x - tw - 11 - pad : pos.x + 11 + pad);
      const primaryY = isSel ? pos.y - 21 - pad * 0.5 : pos.y + 4;
      const baseCands = [
        [primaryX, primaryY],
        [b.labelSide === 'left' ? pos.x + 11 + pad : pos.x - tw - 11 - pad, pos.y + 4],
        [pos.x - tw * 0.5, pos.y - 16 - pad * 0.5],
        [pos.x - tw * 0.5, pos.y + 24 + pad * 0.5],
        [pos.x + 11 + pad, pos.y - 16 - pad * 0.5],
        [pos.x - tw - 11 - pad, pos.y - 16 - pad * 0.5],
        [pos.x + 11 + pad, pos.y + 24 + pad * 0.5],
        [pos.x - tw - 11 - pad, pos.y + 24 + pad * 0.5],
        // 画面端の拠点（エスピリトゥサント等）: マーカーが下端・右端に
        // 寄ると従来候補は画面外か経緯度ラベル占有と衝突して全滅した。
        // さらに上／画面内へクランプした候補を末尾に足す（通常時の
        // 見え方は先行候補で決まるため変わらない。2026-12-28再点検）。
        [pos.x - tw * 0.5, pos.y - 32 - pad * 0.5],
        [pos.x + 11 + pad, pos.y - 32 - pad * 0.5],
        [pos.x - tw - 11 - pad, pos.y - 32 - pad * 0.5],
        [Math.max(6, Math.min(w - tw - 6, pos.x - tw * 0.5)), h - 16],
        [Math.max(6, Math.min(w - tw - 6, pos.x - tw * 0.5)), 16],
        [Math.max(6, Math.min(w - tw - 6, pos.x - tw * 0.5)), Math.max(14, Math.min(h - 8, pos.y + 24 + pad * 0.5))]];
      for (const [lx, ly] of baseCands) {
        if (drawPillBadge(ctx, labelText, lx, ly, font,
          isGroundBattle ? 'rgba(62, 24, 10, 0.92)' : isSel ? 'rgba(24, 20, 8, 0.92)' : 'rgba(4, 12, 20, 0.80)',
          isGroundBattle ? '#ffd591' : isSel ? '#fff3c4' : '#d6e9fa',
          isGroundBattle ? '#ff9f43' : isSel ? 'rgba(255, 209, 102, 0.75)' : null, w, h, occupied, 13,
          { tag: `baseLabel:${b.id}`, exempt: [`baseMarker:${b.id}`, `baseDecor:${b.id}`] })) break;
      }
      ctx.restore();
    });

    drawWithdrawalZones(ctx, w, h, pxPerNm, state?.withdrawalZones, playerSide, occupied, 'label');
    friendlyFleets.forEach((f) => {
      if (!f.waypoints?.length) return;
      const isSel = f.id === selFleetId, isBad = Boolean(f.collisionIsland), sPts = [[f.lat, f.lon], ...f.waypoints].map((gp) => geoToPixel(gp[0], gp[1], w, h));
      ctx.save();
      ctx.strokeStyle = isBad ? '#ff4d4f' : (isSel ? '#ff9f43' : 'rgba(255,107,107,0.55)'); ctx.lineWidth = isSel ? 2.4 : 1.5; ctx.setLineDash(isBad ? [4, 3] : [6, 4]);
      ctx.beginPath(); sPts.forEach((sp, i) => (i === 0 ? ctx.moveTo(sp.x, sp.y) : ctx.lineTo(sp.x, sp.y))); ctx.stroke(); ctx.setLineDash([]);

      for (let i = 1; i < sPts.length; i++) {
        ctx.fillStyle = isBad ? '#ff4d4f' : '#ffd166'; ctx.beginPath(); ctx.arc(sPts[i].x, sPts[i].y, isSel ? 4.2 : 3.0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#050e17'; ctx.lineWidth = 1; ctx.stroke();
        if (isSel) { ctx.fillStyle = '#fff'; ctx.font = 'bold 8.5px sans-serif'; ctx.fillText(String(i), sPts[i].x + 6, sPts[i].y - 4); }
      }
      if (isSel && logistics) {
        const st = logistics.calcFleetRouteStats(f, undefined, factionState), last = sPts[sPts.length - 1], alert = isBad || st.outOfFuel;
        const text = isBad ? `警告:陸地接触(${f.collisionIsland})` : `${st.nm}nm / ${st.hours}h / 燃料-${st.fuelCost}${st.outOfFuel ? '(不足)' : ''}`;
        ctx.font = 'bold 10px sans-serif';
        const tw = ctx.measureText(text).width, bx = Math.max(8, Math.min(w - tw - 16, last.x - tw * 0.5)), by = Math.max(14, Math.min(h - 14, last.y + 18));
        occupied.push({ x: bx - 4, y: by - 10, w: tw + 8, h: 15 });
        ctx.fillStyle = alert ? 'rgba(68, 12, 16, 0.94)' : 'rgba(8, 26, 44, 0.92)'; ctx.fillRect(bx - 4, by - 10, tw + 8, 15);
        ctx.strokeStyle = alert ? '#ff4d4f' : '#64d2ff'; ctx.strokeRect(bx - 4, by - 10, tw + 8, 15);
        ctx.fillStyle = alert ? '#ffd6d6' : '#d8f4ff'; ctx.fillText(text, bx, by + 1);
      }
      ctx.restore();
    });

    combatMarkers.forEach((cm) => {
      const pos = geoToPixel(cm.lat, cm.lon, w, h);
      if (!isInsideView(pos.x, pos.y, w, h, 36)) return;
      const isAsw = cm.kind === 'asw', isGround = cm.kind === 'ground' || cm.kind === 'amphib';
      ctx.save();
      ctx.strokeStyle = isAsw ? 'rgba(64, 169, 255, 0.92)' : isGround ? 'rgba(255, 159, 67, 0.92)' : 'rgba(255, 77, 79, 0.88)';
      ctx.fillStyle = isAsw ? 'rgba(24, 144, 255, 0.25)' : isGround ? 'rgba(255, 159, 67, 0.25)' : 'rgba(255, 169, 64, 0.28)';
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(pos.x, pos.y, 13, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(pos.x, pos.y, 18, 0, Math.PI * 2); ctx.setLineDash([3, 3]); ctx.stroke(); ctx.setLineDash([]);
      // 候補探索（監査2026-12-26）: 同位置アイコン占有で単一候補が消えた退行の修正
      ctx.font = 'bold 9.5px sans-serif';
      const cmLabel = `※${cm.label || '交戦発生'}`, cmTw = ctx.measureText(cmLabel).width;
      const cmCands = [[pos.x + 12, pos.y + 12], [pos.x + 12, pos.y + 26], [pos.x - cmTw - 12, pos.y + 12],
        [pos.x - cmTw * 0.5, pos.y + 30], [pos.x - cmTw * 0.5, pos.y - 22], [pos.x + 12, pos.y - 12], [pos.x - cmTw - 12, pos.y - 12]];
      for (const [lx, ly] of cmCands) {
        if (drawPillBadge(ctx, cmLabel, lx, ly, 'bold 9.5px sans-serif',
          isAsw ? 'rgba(10, 34, 58, 0.94)' : isGround ? 'rgba(58, 28, 10, 0.94)' : 'rgba(68, 12, 16, 0.94)',
          isAsw ? '#bae7ff' : isGround ? '#ffd591' : '#ffd6d6',
          isAsw ? '#40a9ff' : isGround ? '#ff9f43' : '#ff4d4f', w, h, occupied, 13, 'combatMarker')) break;
      }
      ctx.restore();
    });

    airFlights.forEach((fl) => {
      const pos = geoToPixel(fl.lat, fl.lon, w, h), col = fl.owner === 'JP' ? '#ff9f43' : '#48dbfb', totalPlanes = Object.values(fl.squadrons || {}).reduce((a, b) => a + b, 0);
      ctx.save();
      if (fl.owner === playerSide && ['outbound', 'crossleg', 'shadowing'].includes(fl.status)) {
        const dst = geoToPixel(fl.status === 'crossleg' ? fl.crossLat : fl.targetLat, fl.status === 'crossleg' ? fl.crossLon : fl.targetLon, w, h);
        ctx.strokeStyle = fl.mission === 'strike' ? 'rgba(255, 107, 107, 0.5)' : 'rgba(129, 199, 132, 0.55)';
        ctx.lineWidth = 1.2; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(pos.x, pos.y); ctx.lineTo(dst.x, dst.y); ctx.stroke(); ctx.setLineDash([]);
      }
      if (!isInsideView(pos.x, pos.y, w, h, 24)) { ctx.restore(); return; }
      ctx.fillStyle = col; ctx.strokeStyle = '#040b12'; ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.moveTo(pos.x, pos.y - 6.5); ctx.lineTo(pos.x + 5.5, pos.y + 4.5); ctx.lineTo(pos.x, pos.y + 2); ctx.lineTo(pos.x - 5.5, pos.y + 4.5); ctx.closePath(); ctx.fill(); ctx.stroke();
      const targetTag = fl.owner === playerSide && fl.mission === 'strike' && fl.status === 'outbound' && fl.targetShort ? `→${fl.targetShort}` : '';
      const flOwn = fl.owner === playerSide || global.SolomonLogistics?.isAlliedFaction?.(fl.owner, playerSide);
      const flEst = flOwn ? totalPlanes
        : (global.SolomonLogistics?.airCountWithError
          ? global.SolomonLogistics.airCountWithError(totalPlanes, 0.6,
            global.SolomonLogistics.intelEstimateNoise?.(fl.id, playerSide, 0, 'flightPlanes'),
            global.SolomonLogistics.intelEstimateDraw?.(fl.id, playerSide, 0, 'flightPlanesFalse'))
          : totalPlanes);
      const flLabel = flOwn ? `${fl.shortName || fl.name}${targetTag}${fl.status === 'shadowing' ? '[触接]' : ''}(${totalPlanes})`
        : `敵航空隊(約${flEst}機と推定)`;
      ctx.font = 'bold 9px sans-serif';
      const flTw = ctx.measureText(flLabel).width;
      for (const [lx, ly] of [[pos.x + 8, pos.y + 3], [pos.x + 8, pos.y + 17], [pos.x - flTw - 8, pos.y + 3], [pos.x - flTw * 0.5, pos.y + 20], [pos.x - flTw * 0.5, pos.y - 12]]) {
        if (drawPillBadge(ctx, flLabel, lx, ly, 'bold 9px sans-serif', 'rgba(10, 22, 36, 0.88)', '#fff3c4', col, w, h, occupied, 12, `flightMarker:${fl.id}`)) break;
      }
      ctx.restore();
    });

    ctx.save();
    for (const [text, c, rad, col] of ringLabels) {
      for (const pt of [{ x: c.x + 6, y: c.y - rad - 3 }, { x: c.x + 6, y: c.y + rad + 11 }, { x: c.x + rad * 0.72, y: c.y + rad * 0.72 }]) {
        if (tryPlaceLabel(ctx, text, pt.x, pt.y, '9px monospace', w, h, occupied, 11, 2, 8)) { ctx.fillStyle = col; ctx.fillText(text, pt.x, pt.y); break; }
      }
    }
    ctx.restore();

    ISLANDS.forEach((isl) => {
      if (!isl.labelAt || (isl.tier !== 'major' && !(isl.tier === 'medium' && view.scale >= 1.1))) return;
      const lp = geoToPixel(isl.labelAt[0], isl.labelAt[1], w, h), font = isl.tier === 'major' ? '9.5px sans-serif' : '8.5px sans-serif';
      ctx.font = font; const tx = lp.x - ctx.measureText(isl.name).width * 0.5;
      if (tryPlaceLabel(ctx, isl.name, tx, lp.y, font, w, h, occupied)) { ctx.fillStyle = 'rgba(176, 224, 202, 0.72)'; ctx.fillText(isl.name, tx, lp.y); }
    });

    SEA_LABELS.forEach((lbl) => {
      if (!((lbl.level === 'wide' && view.scale < 2.2) || (lbl.level === 'medium' && view.scale >= 0.85) || (lbl.level === 'detail' && view.scale >= 1.35))) return;
      const sp = geoToPixel(lbl.lat, lbl.lon, w, h), font = lbl.landmark ? 'bold 8.5px sans-serif' : `bold ${Math.max(8.5, lbl.size - 1)}px sans-serif`;
      ctx.font = font; const tx = sp.x - ctx.measureText(lbl.ja).width * 0.5;
      if (lbl.landmark) drawPillBadge(ctx, lbl.ja, tx, sp.y, font, 'rgba(4, 12, 20, 0.78)', 'rgba(176, 232, 208, 0.92)', null, w, h, occupied);
      else if (tryPlaceLabel(ctx, lbl.ja, tx, sp.y, font, w, h, occupied, 13, 3, 10)) { ctx.fillStyle = 'rgba(126, 194, 234, 0.42)'; ctx.fillText(lbl.ja, tx, sp.y); }
    });
  }

  function findHitUnit(cx, cy, w, h, basesArg, fleetsArg, playerSide = 'JP', includeGhosts = true) {
    const rad = Math.min(32, Math.max(22, 24 + (view.scale - 1.0) * 1.1));
    let best = null, minD = rad;
    (fleetsArg || []).forEach((item) => {
      const disp = getFleetDisplayInfo(item, playerSide);
      if (!disp || (disp.mode === 'ghost' && !includeGhosts)) return;
      const pos = geoToPixel(disp.lat, disp.lon, w, h);
      if (!isInsideView(pos.x, pos.y, w, h, 32)) return;
      const d = Math.hypot(pos.x - cx, pos.y - cy);
      if (d < minD) { minD = d; best = { type: 'fleet', item, displayMode: disp.mode, displayLat: disp.lat, displayLon: disp.lon }; }
    });
    if (best) return best;

    (basesArg || global.SolomonLogistics?.bases || []).forEach((item) => {
      if (global.SolomonLogistics?.isBaseKnownTo && !global.SolomonLogistics.isBaseKnownTo(item, playerSide)) return;
      const pos = geoToPixel(item.lat, item.lon, w, h);
      if (!isInsideView(pos.x, pos.y, w, h, 32)) return;
      const d = Math.hypot(pos.x - cx, pos.y - cy);
      if (d < minD) { minD = d; best = { type: 'base', item }; }
    });
    return best;
  }

  global.SolomonMap = { drawMap, findHitUnit, getFleetDisplayInfo, setView, resetView, getView, focusGeo, geoToPixel, pixelToGeo, isPointOnLand, checkRouteLandCollision, buildAvoidanceWaypoints, setTacticalArea, getTacticalSpanNm };
})(window);