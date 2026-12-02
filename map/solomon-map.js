(function(global) {
  const CENTER_LAT = -8.55;
  const CENTER_LON = 158.45;
  const COS_CENTER_LAT = Math.cos((CENTER_LAT * Math.PI) / 180);
  const SPAN_LON = 11.4;
  const MIN_SCALE = 0.42;
  const MAX_SCALE = 12.0;
  const BOUNDS = { minLat: -16.8, maxLat: -2.2, minLon: 147.8, maxLon: 168.8 };

  const view = { scale: 1.0, offsetX: 0, offsetY: 0 };

  const getPpd = (w, h) => Math.min(Math.max(120, w - 36) / (SPAN_LON * COS_CENTER_LAT), Math.max(120, h - 36) / 7.8);

  function geoToWorld(lat, lon, w, h) {
    const ppd = getPpd(w, h);
    return { x: w * 0.5 + (lon - CENTER_LON) * COS_CENTER_LAT * ppd, y: h * 0.5 + (CENTER_LAT - lat) * ppd };
  }

  function worldToGeo(wx, wy, w, h) {
    const ppd = getPpd(w, h);
    return { lat: CENTER_LAT - (wy - h * 0.5) / ppd, lon: CENTER_LON + (wx - w * 0.5) / (COS_CENTER_LAT * ppd) };
  }

  function clampView(w, h) {
    const nw = geoToWorld(BOUNDS.maxLat, BOUNDS.minLon, w, h);
    const se = geoToWorld(BOUNDS.minLat, BOUNDS.maxLon, w, h);
    const cx = w * 0.5, cy = h * 0.5;
    const padX = view.scale < 0.75 ? cx * 0.35 : 0;
    const padY = view.scale < 0.75 ? cy * 0.35 : 0;
    const minX = Math.min(0, -(se.x - cx) * view.scale + padX);
    const maxX = Math.max(0, -(nw.x - cx) * view.scale - padX);
    const minY = Math.min(0, -(se.y - cy) * view.scale + padY);
    const maxY = Math.max(0, -(nw.y - cy) * view.scale - padY);
    view.offsetX = Math.max(minX, Math.min(maxX, view.offsetX));
    view.offsetY = Math.max(minY, Math.min(maxY, view.offsetY));
  }

  function setView(scale, ox, oy, w, h) {
    view.scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, Number(scale) || 1.0));
    if (typeof ox === 'number') view.offsetX = ox;
    if (typeof oy === 'number') view.offsetY = oy;
    if (w && h) clampView(w, h);
  }

  function resetView() { view.scale = 1.0; view.offsetX = 0; view.offsetY = 0; }
  function getView() { return { ...view }; }

  function worldToScreen(wx, wy, w, h) {
    const cx = w * 0.5, cy = h * 0.5;
    return { x: cx + (wx - cx) * view.scale + view.offsetX, y: cy + (wy - cy) * view.scale + view.offsetY };
  }

  function screenToWorld(sx, sy, w, h) {
    const cx = w * 0.5, cy = h * 0.5;
    return { x: cx + (sx - cx - view.offsetX) / view.scale, y: cy + (sy - cy - view.offsetY) / view.scale };
  }

  function geoToPixel(lat, lon, w, h) {
    const wp = geoToWorld(lat, lon, w, h);
    return worldToScreen(wp.x, wp.y, w, h);
  }

  function pixelToGeo(sx, sy, w, h) {
    const wp = screenToWorld(sx, sy, w, h);
    return worldToGeo(wp.x, wp.y, w, h);
  }

  function focusGeo(lat, lon, targetScale, w, h) {
    view.scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, targetScale || view.scale));
    const wp = geoToWorld(lat, lon, w, h);
    view.offsetX = -(wp.x - w * 0.5) * view.scale;
    view.offsetY = -(wp.y - h * 0.5) * view.scale;
    clampView(w, h);
  }

  const isInsideView = (x, y, w, h, m = 32) => x >= -m && x <= w + m && y >= -m && y <= h + m;
  const resolveOwnerColor = (o) => global.SolomonLogistics?.ownerColor(o) || (o === 'JP' ? '#ff6b6b' : o === 'US' ? '#5ca8ff' : '#93a8bd');
  const isUnitVisible = (unit, side = 'JP') => !unit?.knownBy || Boolean(unit.knownBy[side]);

  function expandCoastPolygon(baseCoords, seed, coastType = 'smooth') {
    const n = baseCoords.length;
    if (n < 3) return { coords: baseCoords, bbox: null };
    const sub = coastType === 'rias' ? 8 : 6;
    const tension = coastType === 'rias' ? 0.36 : 0.42;
    const ampScale = coastType === 'rias' ? 0.0024 : 0.0007;
    const dense = [];
    let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;

    for (let i = 0; i < n; i++) {
      const p0 = baseCoords[(i - 1 + n) % n], p1 = baseCoords[i];
      const p2 = baseCoords[(i + 1) % n], p3 = baseCoords[(i + 2) % n];
      const dLat = p2[0] - p0[0], dLon = p2[1] - p0[1];
      const len = Math.hypot(dLat, dLon) || 0.01;
      const nLat = -dLon / len, nLon = dLat / len;
      const m1Lat = tension * dLat, m1Lon = tension * dLon;
      const m2Lat = tension * (p3[0] - p1[0]), m2Lon = tension * (p3[1] - p1[1]);

      for (let s = 0; s < sub; s++) {
        const t = s / sub, t2 = t * t, t3 = t2 * t;
        const h00 = 2 * t3 - 3 * t2 + 1, h10 = t3 - 2 * t2 + t, h01 = -2 * t3 + 3 * t2, h11 = t3 - t2;
        const gIdx = i * sub + s;
        const hash = Math.sin(gIdx * 91.3 + seed * 271.9) * 43758.5453123;
        const jitter = (hash - Math.floor(hash)) * 2 - 1;
        const amp = Math.min(ampScale, len * 0.004) * Math.sin(Math.PI * t);

        const lat = h00 * p1[0] + h10 * m1Lat + h01 * p2[0] + h11 * m2Lat + nLat * jitter * amp;
        const lon = h00 * p1[1] + h10 * m1Lon + h01 * p2[1] + h11 * m2Lon + nLon * jitter * amp;
        dense.push([lat, lon]);
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
        if (lon < minLon) minLon = lon;
        if (lon > maxLon) maxLon = lon;
      }
    }
    return { coords: dense, bbox: { minLat, maxLat, minLon, maxLon } };
  }

  const BATHYMETRY = [
    ['trench', [[-6.45,148.40],[-6.65,150.20],[-6.40,152.10],[-5.60,153.50],[-6.35,154.35],[-7.35,155.30],[-8.55,156.55],[-9.65,158.40],[-10.65,160.35],[-11.45,162.40],[-12.10,162.10],[-11.20,160.05],[-10.15,158.10],[-8.95,156.10],[-7.65,154.75],[-6.65,153.75],[-6.05,153.20],[-6.85,151.90],[-7.10,150.00],[-6.85,148.20]]],
    ['shelf', [[-7.42,156.40],[-7.55,156.92],[-7.80,157.34],[-7.94,157.86],[-8.28,158.24],[-8.82,158.36],[-8.98,158.08],[-8.90,157.40],[-8.68,157.10],[-8.28,156.92],[-8.02,156.42],[-7.65,156.30]]],
    ['shelf', [[-7.16,157.50],[-7.22,158.18],[-7.52,158.46],[-7.76,158.14],[-7.62,157.56]]],
    ['shelf', [[-8.86,159.86],[-8.94,160.50],[-9.28,160.54],[-9.48,160.22],[-9.35,159.70],[-9.05,159.74]]],
    ['shelf', [[-12.22,159.95],[-12.35,160.38],[-12.68,160.58],[-12.78,160.32],[-12.48,159.92]]],
    ['shelf', [[-4.82,158.95],[-4.95,159.85],[-5.45,160.15],[-5.68,159.65],[-5.42,159.05]]],
    ['shelf', [[-8.28,162.72],[-8.34,163.02],[-8.52,162.98],[-8.48,162.70]]]
  ].map(([type, coords]) => ({ type, coords }));

  const ISLAND_ROWS = [
    ['ニューブリテン島', 'major', 'rias', 11,
      [[-5.58,148.32],[-5.45,148.46],[-5.42,148.74],[-5.52,149.04],[-5.56,149.36],[-5.50,149.68],[-5.36,149.88],[-5.14,149.98],[-4.98,150.02],[-4.95,150.12],[-5.12,150.14],[-5.36,150.08],[-5.52,150.24],[-5.54,150.52],[-5.44,150.82],[-5.26,151.04],[-5.04,151.22],[-4.94,151.42],[-4.82,151.60],[-4.62,151.72],[-4.42,151.84],[-4.24,151.96],[-4.12,152.10],[-4.14,152.18],[-4.22,152.15],[-4.21,152.26],[-4.26,152.38],[-4.42,152.40],[-4.64,152.32],[-4.86,152.16],[-5.04,152.04],[-5.18,152.06],[-5.34,152.00],[-5.56,151.86],[-5.80,151.60],[-6.04,151.24],[-6.20,150.86],[-6.28,150.44],[-6.26,149.98],[-6.18,149.52],[-6.10,149.06],[-5.98,148.66],[-5.78,148.40]],
      [-5.82, 150.45], [[-5.62,148.55],[-5.68,149.35],[-5.80,150.25],[-5.64,151.12],[-5.12,151.72],[-4.56,152.14]]],
    ['ラボンガイ島', 'medium', 'smooth', 19, [[-2.42,149.95],[-2.36,150.22],[-2.44,150.46],[-2.62,150.48],[-2.68,150.22],[-2.58,149.98]]],
    ['ニューアイルランド島', 'major', 'smooth', 23,
      [[-2.56,150.78],[-2.74,151.02],[-2.96,151.26],[-3.20,151.52],[-3.46,151.80],[-3.72,152.08],[-3.98,152.36],[-4.24,152.64],[-4.50,152.88],[-4.74,153.04],[-4.85,152.94],[-4.76,152.76],[-4.54,152.62],[-4.32,152.56],[-4.12,152.46],[-3.92,152.28],[-3.68,151.98],[-3.42,151.66],[-3.16,151.34],[-2.90,151.04],[-2.66,150.80]],
      [-3.65, 152.22], [[-2.75,150.95],[-3.35,151.62],[-3.98,152.28],[-4.62,152.86]]],
    ['デューク・オブ・ヨーク諸島', 'minor', 'rias', 27, [[-4.12,152.42],[-4.14,152.50],[-4.22,152.49],[-4.20,152.41]]],
    ['ブカ島', 'medium', 'smooth', 31, [[-5.00,154.54],[-5.12,154.68],[-5.28,154.70],[-5.42,154.60],[-5.36,154.48],[-5.18,154.46]]],
    ['ブーゲンビル島', 'major', 'rias', 41,
      [[-5.45,154.60],[-5.54,154.82],[-5.68,155.04],[-5.84,155.24],[-6.02,155.44],[-6.18,155.62],[-6.36,155.78],[-6.54,155.94],[-6.74,155.98],[-6.86,155.90],[-6.90,155.74],[-6.82,155.52],[-6.70,155.34],[-6.54,155.20],[-6.42,155.20],[-6.32,155.12],[-6.26,154.96],[-6.12,154.88],[-5.94,154.78],[-5.76,154.66],[-5.58,154.54]],
      [-6.12, 155.18], [[-5.62,154.78],[-6.02,155.16],[-6.42,155.52],[-6.72,155.78]]],
    ['ファウロ島', 'minor', 'rias', 45, [[-6.86,156.02],[-6.90,156.14],[-6.98,156.12],[-6.95,156.00]]],
    ['ショートランド諸島', 'minor', 'rias', 47, [[-6.98,155.68],[-7.01,155.88],[-7.11,155.92],[-7.13,155.74],[-7.05,155.64]]],
    ['トレジャリー諸島', 'minor', 'smooth', 49, [[-7.34,155.52],[-7.36,155.62],[-7.42,155.60],[-7.40,155.50]]],
    ['チョイセル島', 'major', 'rias', 53,
      [[-6.60,156.40],[-6.72,156.66],[-6.86,156.92],[-7.02,157.18],[-7.18,157.44],[-7.34,157.68],[-7.48,157.84],[-7.55,157.74],[-7.44,157.52],[-7.28,157.24],[-7.12,156.96],[-6.96,156.70],[-6.80,156.46],[-6.66,156.38]],
      [-6.98, 156.95], [[-6.72,156.55],[-7.05,157.05],[-7.38,157.58]]],
    ['ワジーナ島', 'minor', 'rias', 55, [[-7.41,157.68],[-7.44,157.82],[-7.51,157.80],[-7.49,157.66]]],
    ['ベララベラ島', 'medium', 'rias', 59, [[-7.52,156.52],[-7.60,156.68],[-7.74,156.78],[-7.92,156.74],[-7.92,156.58],[-7.78,156.48],[-7.62,156.44]], null, [[-7.62,156.56],[-7.84,156.68]]],
    ['ラノンガ島', 'minor', 'smooth', 63, [[-7.96,156.52],[-8.04,156.58],[-8.14,156.56],[-8.08,156.49]]],
    ['シンボ島', 'minor', 'smooth', 65, [[-8.25,156.50],[-8.26,156.55],[-8.31,156.54],[-8.30,156.49]], null, null, true],
    ['コロンバンガラ島', 'medium', 'smooth', 67, [[-7.88,157.02],[-7.91,157.15],[-8.02,157.19],[-8.09,157.08],[-8.04,156.96],[-7.94,156.95]], null, null, true],
    ['ニュージョージア島', 'major', 'rias', 73,
      [[-8.04,157.26],[-8.00,157.42],[-8.06,157.60],[-8.14,157.78],[-8.24,157.94],[-8.38,158.02],[-8.48,157.94],[-8.44,157.78],[-8.38,157.64],[-8.36,157.46],[-8.34,157.26],[-8.24,157.17],[-8.14,157.18]],
      [-8.22, 157.64], [[-8.12,157.32],[-8.24,157.64],[-8.38,157.88]]],
    ['レンドバ島', 'minor', 'smooth', 79, [[-8.42,157.26],[-8.46,157.38],[-8.60,157.36],[-8.65,157.24],[-8.54,157.20]], null, [[-8.46,157.30],[-8.60,157.28]]],
    ['テテバレ島', 'minor', 'smooth', 81, [[-8.67,157.46],[-8.71,157.68],[-8.79,157.66],[-8.76,157.45]]],
    ['バングヌ島', 'minor', 'rias', 83, [[-8.55,157.92],[-8.61,158.08],[-8.75,158.06],[-8.74,157.90]], null, [[-8.60,157.96],[-8.72,158.00]]],
    ['ガトカエ島', 'minor', 'smooth', 82, [[-8.73,158.05],[-8.77,158.20],[-8.86,158.18],[-8.84,158.04]]],
    ['サンタイサベル島', 'major', 'rias', 89,
      [[-7.30,158.10],[-7.42,158.34],[-7.58,158.60],[-7.74,158.86],[-7.92,159.14],[-8.12,159.42],[-8.32,159.66],[-8.48,159.84],[-8.56,159.74],[-8.46,159.54],[-8.36,159.44],[-8.24,159.22],[-8.06,158.94],[-7.88,158.66],[-7.68,158.38],[-7.48,158.14],[-7.36,158.04]],
      [-7.92, 158.88], [[-7.42,158.22],[-7.85,158.85],[-8.32,159.52]]],
    ['ラッセル諸島', 'minor', 'rias', 97, [[-9.01,159.10],[-9.03,159.26],[-9.13,159.27],[-9.14,159.12],[-9.08,159.08]]],
    ['サボ島', 'minor', 'smooth', 101, [[-9.11,159.80],[-9.11,159.85],[-9.16,159.85],[-9.16,159.80]], null, null, true],
    ['フロリダ諸島', 'medium', 'rias', 103,
      [[-8.97,160.02],[-8.99,160.18],[-9.04,160.34],[-9.12,160.40],[-9.18,160.34],[-9.14,160.22],[-9.11,160.12],[-9.08,160.02],[-9.03,159.98]],
      null, [[-9.02,160.08],[-9.10,160.28]]],
    ['ガダルカナル島', 'major', 'smooth', 107,
      [[-9.24,159.58],[-9.32,159.74],[-9.38,159.92],[-9.39,160.06],[-9.42,160.22],[-9.43,160.40],[-9.52,160.58],[-9.64,160.78],[-9.76,160.86],[-9.88,160.82],[-9.92,160.64],[-9.88,160.38],[-9.84,160.10],[-9.78,159.82],[-9.68,159.62],[-9.52,159.54],[-9.36,159.54]],
      [-9.66, 160.08], [[-9.46,159.72],[-9.68,160.08],[-9.78,160.56]]],
    ['マライタ島', 'major', 'smooth', 109,
      [[-8.32,160.55],[-8.48,160.72],[-8.68,160.90],[-8.90,161.10],[-9.12,161.28],[-9.34,161.46],[-9.52,161.58],[-9.60,161.52],[-9.50,161.36],[-9.32,161.18],[-9.10,160.98],[-8.88,160.80],[-8.64,160.62],[-8.42,160.48]],
      [-8.95, 160.98], [[-8.48,160.66],[-8.95,161.04],[-9.44,161.42]]],
    ['マラマシケ島', 'minor', 'smooth', 111, [[-9.58,161.46],[-9.66,161.58],[-9.78,161.56],[-9.74,161.42],[-9.64,161.42]]],
    ['サンクリストバル島', 'major', 'smooth', 113,
      [[-10.18,161.26],[-10.28,161.48],[-10.42,161.74],[-10.56,162.00],[-10.70,162.22],[-10.84,162.36],[-10.94,162.24],[-10.82,162.00],[-10.68,161.74],[-10.52,161.48],[-10.34,161.28],[-10.22,161.18]],
      [-10.58, 161.78], [[-10.30,161.40],[-10.58,161.82],[-10.82,162.20]]],
    ['ウルワ島', 'minor', 'smooth', 117, [[-9.76,161.92],[-9.78,162.00],[-9.84,161.99],[-9.82,161.91]]],
    ['レンネル島', 'medium', 'smooth', 127,
      [[-11.52,159.95],[-11.58,160.22],[-11.66,160.48],[-11.78,160.52],[-11.82,160.30],[-11.72,160.04],[-11.60,159.90]],
      [-11.65, 160.25], null, [-11.74, 160.42]],
    ['ベローナ島', 'minor', 'smooth', 129, [[-11.27,159.75],[-11.29,159.84],[-11.33,159.83],[-11.31,159.74]]],
    ['エスピリトゥサント島', 'major', 'rias', 131,
      [[-14.64,166.62],[-14.88,166.74],[-15.14,166.82],[-15.16,166.92],[-14.92,166.98],[-14.68,167.04],[-14.84,167.16],[-15.08,167.22],[-15.34,167.22],[-15.56,167.16],[-15.66,166.98],[-15.54,166.80],[-15.32,166.70],[-15.08,166.60],[-14.84,166.56]],
      [-15.22, 166.95], [[-14.78,166.68],[-15.22,166.84],[-15.52,167.02]]],
    ['アオバ島', 'minor', 'smooth', 133, [[-15.34,167.72],[-15.32,167.92],[-15.42,167.94],[-15.44,167.74]]],
    ['マエウォ島', 'minor', 'smooth', 134, [[-14.96,168.08],[-15.16,168.12],[-15.36,168.14],[-15.36,168.04],[-15.14,168.02]]],
    ['マレクラ島', 'major', 'rias', 135,
      [[-15.86,167.18],[-15.96,167.38],[-16.12,167.56],[-16.30,167.74],[-16.48,167.82],[-16.58,167.70],[-16.52,167.50],[-16.38,167.32],[-16.20,167.18],[-16.02,167.12]],
      [-16.25, 167.45], [[-15.95,167.25],[-16.28,167.48],[-16.52,167.70]]],
    ['オントンジャワ環礁', 'minor', 'rias', 137, [[-5.02,159.22],[-5.06,159.58],[-5.32,159.72],[-5.45,159.48],[-5.26,159.16]]],
    ['スチュワート諸島', 'minor', 'smooth', 139, [[-8.36,162.82],[-8.38,162.92],[-8.45,162.90],[-8.43,162.80]]]
  ];

  const ISLANDS = ISLAND_ROWS.map(([name, tier, coast, seed, rawCoords, labelAt, spine, caldera]) => {
    const exp = expandCoastPolygon(rawCoords, seed || 1, coast || 'smooth');
    return {
      name, tier, labelAt, spine,
      isCaldera: Boolean(caldera),
      calderaAt: Array.isArray(caldera) ? caldera : null,
      coords: exp.coords,
      bbox: exp.bbox
    };
  });

  const SEA_LABELS = [
    ['鉄底海峡', -9.24, 159.94, 9, 'detail', false],
    ['ニュージョージア海峡 (THE SLOT)', -7.90, 158.05, 10, 'medium', false],
    ['インディスペンサブル海峡', -9.15, 160.75, 9, 'detail', false],
    ['セントジョージ海峡', -4.55, 152.52, 8.5, 'detail', false],
    ['ブーゲンビル海峡', -6.78, 156.18, 8.5, 'detail', false],
    ['SOLOMON SEA', -8.60, 154.60, 11, 'wide', false],
    ['CORAL SEA', -13.20, 155.20, 11, 'wide', false],
    ['NEW BRITAIN TRENCH', -6.68, 150.40, 8.5, 'medium', false],
    ['オントンジャワ環礁', -5.18, 159.45, 8.5, 'medium', true],
    ['スチュワート諸島', -8.38, 162.86, 8.5, 'detail', true],
    ['エスペランス岬', -9.24, 159.58, 8.5, 'detail', true],
    ['ルンガ岬', -9.39, 160.05, 8.5, 'detail', true],
    ['タイボ岬', -9.43, 160.40, 8.5, 'detail', true]
  ].map(([ja, lat, lon, size, level, landmark]) => ({ ja, lat, lon, size, level, landmark }));

  const isNearAnchorage = (lat, lon) => (global.SolomonLogistics?.bases || []).some((b) => Math.hypot(lat - b.lat, lon - b.lon) <= 0.06);

  function isPointInPolygon(lat, lon, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const yi = poly[i][0], xi = poly[i][1], yj = poly[j][0], xj = poly[j][1];
      if (((yi > lat) !== (yj > lat)) && (lon < ((xj - xi) * (lat - yi)) / ((yj - yi) || 1e-12) + xi)) inside = !inside;
    }
    return inside;
  }

  function getIntersection(aLat, aLon, bLat, bLon, cLat, cLon, dLat, dLon) {
    const rLat = bLat - aLat, rLon = bLon - aLon, sLat = dLat - cLat, sLon = dLon - cLon;
    const denom = rLon * sLat - rLat * sLon;
    if (Math.abs(denom) < 1e-12) return null;
    const qpLat = cLat - aLat, qpLon = cLon - aLon;
    const t = (qpLon * sLat - qpLat * sLon) / denom;
    const u = (qpLon * rLat - qpLat * rLon) / denom;
    return (t >= 0 && t <= 1 && u >= 0 && u <= 1) ? [aLat + t * rLat, aLon + t * rLon] : null;
  }

  function isPointOnLand(lat, lon) {
    if (isNearAnchorage(lat, lon)) return null;
    for (const isl of ISLANDS) {
      const b = isl.bbox;
      if (b && (lat < b.minLat || lat > b.maxLat || lon < b.minLon || lon > b.maxLon)) continue;
      if (isPointInPolygon(lat, lon, isl.coords)) return isl.name;
    }
    return null;
  }

  function checkRouteLandCollision(pts) {
    if (!pts || pts.length < 2) return { hasCollision: false, islandName: null };
    for (let s = 0; s < pts.length - 1; s++) {
      const p1 = pts[s], p2 = pts[s + 1];
      const endIsl = isPointOnLand(p2[0], p2[1]);
      if (endIsl) return { hasCollision: true, islandName: endIsl };

      const minLat = Math.min(p1[0], p2[0]), maxLat = Math.max(p1[0], p2[0]);
      const minLon = Math.min(p1[1], p2[1]), maxLon = Math.max(p1[1], p2[1]);

      for (const isl of ISLANDS) {
        const b = isl.bbox;
        if (b && (maxLat < b.minLat || minLat > b.maxLat || maxLon < b.minLon || minLon > b.maxLon)) continue;
        const poly = isl.coords;
        for (let i = 0; i < poly.length; i++) {
          const hit = getIntersection(p1[0], p1[1], p2[0], p2[1], poly[i][0], poly[i][1], poly[(i + 1) % poly.length][0], poly[(i + 1) % poly.length][1]);
          if (hit && !isNearAnchorage(hit[0], hit[1])) return { hasCollision: true, islandName: isl.name };
        }
      }
    }
    return { hasCollision: false, islandName: null };
  }

  // 陸地接触を自動回避する中継点リストを生成（湾曲島・多島海対応）
  function buildAvoidanceWaypoints(startPt, targetPt) {
    if (isPointOnLand(targetPt[0], targetPt[1])) {
      return { waypoints: [], avoidedIslands: [], blockedByLand: true };
    }

    const avoidedSet = new Set();
    let path = [startPt, targetPt];

    for (let iter = 0; iter < 10; iter++) {
      let replaced = false;

      for (let s = 0; s < path.length - 1; s++) {
        const p1 = path[s], p2 = path[s + 1];
        const minLat = Math.min(p1[0], p2[0]), maxLat = Math.max(p1[0], p2[0]);
        const minLon = Math.min(p1[1], p2[1]), maxLon = Math.max(p1[1], p2[1]);

        let hitIsland = null;
        for (const isl of ISLANDS) {
          const b = isl.bbox;
          if (b && (maxLat < b.minLat || minLat > b.maxLat || maxLon < b.minLon || minLon > b.maxLon)) continue;
          const poly = isl.coords;
          for (let i = 0; i < poly.length; i++) {
            const hit = getIntersection(
              p1[0], p1[1], p2[0], p2[1],
              poly[i][0], poly[i][1], poly[(i + 1) % poly.length][0], poly[(i + 1) % poly.length][1]
            );
            if (hit && !isNearAnchorage(hit[0], hit[1])) {
              hitIsland = isl;
              break;
            }
          }
          if (hitIsland) break;
        }

        if (hitIsland) {
          const poly = hitIsland.coords;
          const n = poly.length;
          let bestWp = null;
          let bestCost = Infinity;
          const step = Math.max(1, Math.floor(n / 32));

          for (let i = 0; i < n; i += step) {
            const prev = poly[(i - 1 + n) % n];
            const curr = poly[i];
            const next = poly[(i + 1) % n];

            // 前後頂点の接線から垂直法線（両側）を生成し、海側になる方向を採用
            const tLat = next[0] - prev[0];
            const tLon = next[1] - prev[1];
            const tLen = Math.hypot(tLat, tLon) || 0.01;
            const n1 = [-tLon / tLen, tLat / tLen];
            const n2 = [tLon / tLen, -tLat / tLen];

            for (const norm of [n1, n2]) {
              const candLat = Number((curr[0] + norm[0] * 0.085).toFixed(3));
              const candLon = Number((curr[1] + norm[1] * 0.085).toFixed(3));

              if (isPointOnLand(candLat, candLon)) continue;
              if (Math.hypot(candLat - p1[0], candLon - p1[1]) < 0.03 || Math.hypot(candLat - p2[0], candLon - p2[1]) < 0.03) continue;

              const cost = Math.hypot(candLat - p1[0], candLon - p1[1]) + Math.hypot(p2[0] - candLat, p2[1] - candLon);
              if (cost < bestCost) {
                bestCost = cost;
                bestWp = [candLat, candLon];
              }
            }
          }

          if (bestWp) {
            path.splice(s + 1, 0, bestWp);
            avoidedSet.add(hitIsland.name);
            replaced = true;
            break;
          }
        }
      }
      if (!replaced) break;
    }

    return {
      waypoints: path.slice(1),
      avoidedIslands: Array.from(avoidedSet),
      blockedByLand: false
    };
  }

  function tracePoly(ctx, pts) {
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
  }

  function tryPlaceLabel(ctx, text, x, y, font, w, h, occupied, boxH = 12, padX = 2, topOff = 9) {
    ctx.font = font;
    const tw = ctx.measureText(text).width;
    const rect = { x: x - padX, y: y - topOff, w: tw + padX * 2, h: boxH };
    if (rect.x < 28 || rect.x + rect.w > w - 10 || rect.y < 36 || rect.y + rect.h > h - 22) return null;
    if (rect.x + rect.w > w - 54 && rect.y + rect.h > h - 128) return null;
    if (occupied.some((e) => !(rect.x + rect.w + 3 < e.x || e.x + e.w + 3 < rect.x || rect.y + rect.h + 2 < e.y || e.y + e.h + 2 < rect.y))) return null;
    occupied.push(rect);
    return rect;
  }

  function drawPillBadge(ctx, text, x, y, font, bg, textColor, borderColor, w, h, occupied, boxH = 13) {
    const rect = tryPlaceLabel(ctx, text, x, y, font, w, h, occupied, boxH, 3, 9);
    if (!rect) return;
    ctx.fillStyle = bg;
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    if (borderColor) {
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 1;
      ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);
    }
    ctx.fillStyle = textColor;
    ctx.fillText(text, x, y);
  }

  function drawBackgroundAndTerrain(ctx, w, h) {
    ctx.save();
    ctx.lineJoin = 'round';
    for (const f of BATHYMETRY) {
      const pts = f.coords.map((c) => geoToPixel(c[0], c[1], w, h));
      tracePoly(ctx, pts);
      if (f.type === 'trench') {
        ctx.fillStyle = 'rgba(2, 7, 15, 0.56)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(26, 72, 118, 0.28)';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        ctx.fillStyle = 'rgba(20, 148, 178, 0.13)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(45, 212, 191, 0.22)';
        ctx.lineWidth = 0.9;
        ctx.stroke();
      }
    }
    ctx.restore();

    ctx.strokeStyle = 'rgba(34, 84, 128, 0.24)';
    ctx.lineWidth = 1;
    ctx.fillStyle = 'rgba(130, 182, 224, 0.62)';
    ctx.font = '9px monospace';
    const latStep = view.scale >= 2.2 ? 1 : 2;
    for (let lat = 0; lat >= -20; lat -= latStep) {
      const pL = geoToPixel(lat, 142, w, h), pR = geoToPixel(lat, 176, w, h);
      ctx.beginPath(); ctx.moveTo(pL.x, pL.y); ctx.lineTo(pR.x, pR.y); ctx.stroke();
      if (pL.y >= 38 && pL.y <= h - 20) ctx.fillText(lat === 0 ? '0°' : `${Math.abs(lat)}°S`, 5, pL.y + 3);
    }
    const lonStep = view.scale >= 2.2 ? 2 : 4;
    for (let lon = 144; lon <= 174; lon += lonStep) {
      const pT = geoToPixel(1, lon, w, h), pB = geoToPixel(-21, lon, w, h);
      ctx.beginPath(); ctx.moveTo(pT.x, pT.y); ctx.lineTo(pB.x, pB.y); ctx.stroke();
      if (pB.x >= 26 && pB.x <= w - 56) ctx.fillText(`${lon}°E`, pB.x - 14, h - 10);
    }

    const rose = geoToPixel(-11.2, 155.2, w, h);
    if (isInsideView(rose.x, rose.y, w, h, 30)) {
      const r = Math.max(14, Math.min(26, 15 * Math.sqrt(view.scale)));
      ctx.save();
      ctx.strokeStyle = 'rgba(110, 175, 225, 0.24)';
      ctx.beginPath();
      ctx.arc(rose.x, rose.y, r, 0, Math.PI * 2);
      ctx.moveTo(rose.x - r * 1.2, rose.y); ctx.lineTo(rose.x + r * 1.2, rose.y);
      ctx.moveTo(rose.x, rose.y - r * 1.2); ctx.lineTo(rose.x, rose.y + r * 1.2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(130, 195, 240, 0.42)';
      ctx.font = 'bold 8px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('N', rose.x, rose.y - r * 1.3);
      ctx.restore();
    }

    const pxPerNm = (getPpd(w, h) / 60) * view.scale;
    const chosenNm = [10, 25, 50, 100, 150, 200, 300].find((nm) => nm * pxPerNm >= 54 && nm * pxPerNm <= 135) || 100;
    const sx = 24, sy = h - 34, sw = Math.max(28, Math.min(w * 0.35, chosenNm * pxPerNm));
    ctx.strokeStyle = 'rgba(155, 214, 255, 0.78)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(sx, sy); ctx.lineTo(sx + sw, sy);
    ctx.moveTo(sx, sy - 4); ctx.lineTo(sx, sy + 2);
    ctx.moveTo(sx + sw, sy - 4); ctx.lineTo(sx + sw, sy + 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(155, 214, 255, 0.85)';
    ctx.fillText('0', sx - 2, sy - 6);
    ctx.fillText(`${chosenNm}nm`, sx + sw - 14, sy - 6);
    ctx.fillText(`x${view.scale.toFixed(1)}`, w - 42, 46);
    ctx.strokeStyle = 'rgba(72, 138, 196, 0.38)';
    ctx.lineWidth = 1;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    const stride = view.scale >= 1.5 ? 1 : 2;
    for (const isl of ISLANDS) {
      if (view.scale < 0.75 && isl.tier === 'minor') continue;
      const b = isl.bbox;
      if (b) {
        const p1 = geoToPixel(b.maxLat + 0.3, b.minLon - 0.3, w, h), p2 = geoToPixel(b.minLat - 0.3, b.maxLon + 0.3, w, h);
        if (Math.max(p1.x, p2.x) < 0 || Math.min(p1.x, p2.x) > w || Math.max(p1.y, p2.y) < 0 || Math.min(p1.y, p2.y) > h) continue;
      }
      const pts = [];
      for (let i = 0; i < isl.coords.length; i += stride) pts.push(geoToPixel(isl.coords[i][0], isl.coords[i][1], w, h));
      if (pts.length < 3) continue;

      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      tracePoly(ctx, pts);
      ctx.strokeStyle = 'rgba(14, 165, 233, 0.14)';
      ctx.lineWidth = Math.max(3, Math.min(18, 6 * Math.sqrt(view.scale)));
      ctx.stroke();
      ctx.strokeStyle = 'rgba(45, 212, 191, 0.24)';
      ctx.lineWidth = Math.max(1.5, Math.min(9, 2.8 * Math.sqrt(view.scale)));
      ctx.stroke();
      ctx.fillStyle = '#10261f';
      ctx.fill();

      if (isl.spine && view.scale >= 0.8) {
        ctx.save();
        ctx.clip();
        const sPts = isl.spine.map((sp) => geoToPixel(sp[0], sp[1], w, h));
        const baseW = (isl.tier === 'major' ? 14 : 8) * Math.sqrt(view.scale);
        [[1.45, 'rgba(25,58,45,0.58)'], [0.85, 'rgba(38,78,60,0.52)'], [0.36, 'rgba(58,108,84,0.45)']].forEach(([mul, col]) => {
          ctx.beginPath();
          sPts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
          ctx.strokeStyle = col;
          ctx.lineWidth = Math.max(2, baseW * mul);
          ctx.stroke();
        });
        ctx.restore();
      }

      tracePoly(ctx, pts);
      ctx.strokeStyle = isl.tier === 'major' ? '#4fb28f' : '#39846b';
      ctx.lineWidth = isl.tier === 'major' ? 1.35 : 1.05;
      ctx.stroke();

      if (isl.isCaldera && view.scale >= 1.2) {
        const cal = isl.calderaAt ? geoToPixel(isl.calderaAt[0], isl.calderaAt[1], w, h) : {
          x: pts.reduce((a, p) => a + p.x, 0) / pts.length,
          y: pts.reduce((a, p) => a + p.y, 0) / pts.length
        };
        ctx.beginPath();
        ctx.arc(cal.x, cal.y, Math.max(2, Math.min(14, 2.2 * view.scale)), 0, Math.PI * 2);
        ctx.fillStyle = isl.name === 'レンネル島' ? 'rgba(14, 116, 144, 0.62)' : 'rgba(13, 26, 21, 0.85)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(79, 178, 143, 0.45)';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawRangeRing(ctx, center, radius, stroke, fill, dash) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.1;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function drawMap(ctx, w, h, state) {
    const logistics = global.SolomonLogistics;
    const playerSide = state?.playerSide || 'JP';
    const baseList = (state?.bases || logistics?.bases || []).filter((b) => isUnitVisible(b, playerSide));
    const fleets = (state?.fleets || []).filter((f) => isUnitVisible(f, playerSide));
    const selType = state?.selectedType || 'base';
    const selId = state?.selectedId || null;
    const phase = state?.phase || 'day';

    ctx.clearRect(0, 0, w, h);
    if (phase !== 'day') {
      ctx.fillStyle = phase === 'night' ? 'rgba(1, 4, 11, 0.52)' : 'rgba(24, 12, 36, 0.24)';
      ctx.fillRect(0, 0, w, h);
    }

    const occupied = [];
    drawBackgroundAndTerrain(ctx, w, h);

    const selUnit = selType === 'fleet' ? fleets.find((f) => f.id === selId) : baseList.find((b) => b.id === selId);
    const pxPerNm = (getPpd(w, h) / 60) * view.scale;
    const ringLabels = [];

    if (selUnit) {
      const c = geoToPixel(selUnit.lat, selUnit.lon, w, h);
      ctx.save();
      if (selType === 'fleet') {
        const kt = logistics?.getFleetMovementSpec(selUnit).speedKt || 20;
        const nm12 = kt * 12, nm24 = kt * 24;
        drawRangeRing(ctx, c, nm12 * pxPerNm, 'rgba(100, 210, 255, 0.34)', null, [4, 4]);
        drawRangeRing(ctx, c, nm24 * pxPerNm, 'rgba(100, 210, 255, 0.18)', null, [2, 4]);
        ringLabels.push([`12h(${nm12}nm)`, c, nm12 * pxPerNm, 'rgba(140, 224, 255, 0.78)']);
        ringLabels.push([`24h(${nm24}nm)`, c, nm24 * pxPerNm, 'rgba(140, 224, 255, 0.65)']);
        if (selUnit.owner === playerSide && logistics?.getEffectiveReconRange) {
          const reconNm = logistics.getEffectiveReconRange('fleet', selUnit, phase);
          drawRangeRing(ctx, c, reconNm * pxPerNm, 'rgba(129, 199, 132, 0.34)', 'rgba(129, 199, 132, 0.03)', [5, 3]);
          ringLabels.push([`索敵圏(${reconNm}nm)`, c, reconNm * pxPerNm, 'rgba(165, 214, 167, 0.82)']);
        }
      } else {
        const airSpec = logistics?.getBaseAirSpec(selUnit);
        if (airSpec && airSpec.rangeNm > 0) {
          drawRangeRing(ctx, c, airSpec.rangeNm * pxPerNm, airSpec.ringStroke, airSpec.ringFill, airSpec.ringDash);
          ringLabels.push([`${airSpec.ringLabel}(${airSpec.rangeNm}nm)`, c, airSpec.rangeNm * pxPerNm, airSpec.ringText]);
        }
      }
      ctx.restore();
    }

    const selFleetId = selType === 'fleet' ? selId : null;
    fleets.forEach((f) => {
      const pos = geoToPixel(f.lat, f.lon, w, h);
      if (!isInsideView(pos.x, pos.y, w, h, 36)) return;
      const isSel = f.id === selFleetId;
      const col = resolveOwnerColor(f.owner);

      ctx.save();
      if (isSel) {
        ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.arc(pos.x, pos.y, 15, 0, Math.PI * 2); ctx.stroke();
      }
      const r = 8.5;
      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y - r); ctx.lineTo(pos.x + r, pos.y);
      ctx.lineTo(pos.x, pos.y + r); ctx.lineTo(pos.x - r, pos.y);
      ctx.closePath();
      ctx.fillStyle = col; ctx.fill();
      ctx.strokeStyle = '#040b12'; ctx.lineWidth = 1.6; ctx.stroke();

      ctx.fillStyle = '#05101a'; ctx.font = 'bold 7.5px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(f.type, pos.x, pos.y + 2.5);
      ctx.textAlign = 'left';

      const font = isSel ? 'bold 10.5px sans-serif' : '10px sans-serif';
      ctx.font = font;
      const tw = ctx.measureText(f.short).width;
      drawPillBadge(ctx, f.short, pos.x - tw * 0.5, pos.y - 14 - (isSel ? 4 : 0), font,
        isSel ? 'rgba(32, 24, 6, 0.92)' : 'rgba(6, 18, 30, 0.86)',
        isSel ? '#fff3c4' : '#eef7ff', isSel ? '#ffd166' : col, w, h, occupied);
      ctx.restore();
    });

    baseList.forEach((b) => {
      const pos = geoToPixel(b.lat, b.lon, w, h);
      if (!isInsideView(pos.x, pos.y, w, h, 32)) return;
      const isSel = selType === 'base' && b.id === selId;
      const airSpec = logistics?.getBaseAirSpec(b);

      ctx.save();
      if (isSel) {
        ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.arc(pos.x, pos.y, 14, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.fillStyle = resolveOwnerColor(b.owner);
      ctx.beginPath(); ctx.arc(pos.x, pos.y, 6.8, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#050e17'; ctx.lineWidth = 1.5; ctx.stroke();

      if (view.scale >= 1.6) {
        ctx.font = 'bold 8.5px sans-serif';
        if (airSpec && airSpec.lv > 0) {
          ctx.fillStyle = airSpec.ringText;
          ctx.fillText(`${airSpec.shortIcon}${airSpec.lv}`, pos.x - 18, pos.y - 10);
        }
        if (b.portLv > 0) { ctx.fillStyle = '#80deea'; ctx.fillText(`⚓${b.portLv}`, pos.x + 6, pos.y + 15); }
      }

      const font = isSel ? 'bold 11px sans-serif' : '10.5px sans-serif';
      ctx.font = font;
      const tw = ctx.measureText(b.short).width;
      const pad = Math.min(8, Math.max(0, (view.scale - 1.0) * 1.2));
      let tx = b.labelSide === 'left' ? pos.x - tw - 11 - pad : pos.x + 11 + pad;
      let ty = pos.y + 4;
      if (isSel) { tx = pos.x - tw * 0.5; ty = pos.y - 21 - pad * 0.5; }

      drawPillBadge(ctx, b.short, tx, ty, font,
        isSel ? 'rgba(24, 20, 8, 0.92)' : 'rgba(4, 12, 20, 0.80)',
        isSel ? '#fff3c4' : '#d6e9fa', isSel ? 'rgba(255, 209, 102, 0.75)' : null, w, h, occupied);
      ctx.restore();
    });

    fleets.forEach((f) => {
      if (!f.waypoints || f.waypoints.length === 0) return;
      const isSel = f.id === selFleetId;
      const sPts = [[f.lat, f.lon], ...f.waypoints].map((gp) => geoToPixel(gp[0], gp[1], w, h));
      const isBad = Boolean(f.collisionIsland);

      ctx.save();
      ctx.strokeStyle = isBad ? '#ff4d4f' : f.owner === 'JP' ? (isSel ? '#ff9f43' : 'rgba(255,107,107,0.55)') : (isSel ? '#54a0ff' : 'rgba(92,168,255,0.55)');
      ctx.lineWidth = isSel ? 2.4 : 1.5;
      ctx.setLineDash(isBad ? [4, 3] : [6, 4]);
      ctx.beginPath();
      sPts.forEach((sp, i) => (i === 0 ? ctx.moveTo(sp.x, sp.y) : ctx.lineTo(sp.x, sp.y)));
      ctx.stroke();
      ctx.setLineDash([]);

      for (let i = 1; i < sPts.length; i++) {
        ctx.fillStyle = isBad ? '#ff4d4f' : '#ffd166';
        ctx.beginPath(); ctx.arc(sPts[i].x, sPts[i].y, isSel ? 4.2 : 3.0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#050e17'; ctx.lineWidth = 1; ctx.stroke();
        if (isSel) { ctx.fillStyle = '#fff'; ctx.font = 'bold 8.5px sans-serif'; ctx.fillText(String(i), sPts[i].x + 6, sPts[i].y - 4); }
      }

      if (isSel && logistics) {
        const st = logistics.calcFleetRouteStats(f);
        const last = sPts[sPts.length - 1];
        const text = isBad ? `⚠ 陸地接触(${f.collisionIsland})` : `${st.nm}nm / ${st.hours}h / 燃料-${st.fuelCost}${st.outOfFuel ? '(不足!)' : ''}`;
        const font = 'bold 10px sans-serif';
        ctx.font = font;
        const tw = ctx.measureText(text).width;
        const bx = Math.max(8, Math.min(w - tw - 16, last.x - tw * 0.5));
        const by = Math.max(38, Math.min(h - 24, last.y + 18));
        occupied.push({ x: bx - 4, y: by - 10, w: tw + 8, h: 15 });
        const alert = isBad || st.outOfFuel;
        ctx.fillStyle = alert ? 'rgba(68, 12, 16, 0.94)' : 'rgba(8, 26, 44, 0.92)';
        ctx.fillRect(bx - 4, by - 10, tw + 8, 15);
        ctx.strokeStyle = alert ? '#ff4d4f' : '#64d2ff';
        ctx.strokeRect(bx - 4, by - 10, tw + 8, 15);
        ctx.fillStyle = alert ? '#ffd6d6' : '#d8f4ff';
        ctx.fillText(text, bx, by + 1);
      }
      ctx.restore();
    });

    ctx.save();
    for (const [text, c, rad, col] of ringLabels) {
      const cands = [{ x: c.x + 6, y: c.y - rad - 3 }, { x: c.x + 6, y: c.y + rad + 11 }, { x: c.x + rad * 0.72, y: c.y + rad * 0.72 }];
      for (const pt of cands) {
        if (tryPlaceLabel(ctx, text, pt.x, pt.y, '9px monospace', w, h, occupied, 11, 2, 8)) {
          ctx.fillStyle = col;
          ctx.fillText(text, pt.x, pt.y);
          break;
        }
      }
    }
    ctx.restore();

    ISLANDS.forEach((isl) => {
      if (!isl.labelAt || (isl.tier !== 'major' && !(isl.tier === 'medium' && view.scale >= 1.1))) return;
      const lp = geoToPixel(isl.labelAt[0], isl.labelAt[1], w, h);
      const font = isl.tier === 'major' ? '9.5px sans-serif' : '8.5px sans-serif';
      ctx.font = font;
      const tw = ctx.measureText(isl.name).width;
      if (tryPlaceLabel(ctx, isl.name, lp.x - tw * 0.5, lp.y, font, w, h, occupied)) {
        ctx.fillStyle = 'rgba(176, 224, 202, 0.72)';
        ctx.fillText(isl.name, lp.x - tw * 0.5, lp.y);
      }
    });

    SEA_LABELS.forEach((lbl) => {
      const vis = (lbl.level === 'wide' && view.scale < 2.2) || (lbl.level === 'medium' && view.scale >= 0.85) || (lbl.level === 'detail' && view.scale >= 1.35);
      if (!vis) return;
      const sp = geoToPixel(lbl.lat, lbl.lon, w, h);
      const font = lbl.landmark ? 'bold 8.5px sans-serif' : `bold ${Math.max(8.5, lbl.size - 1)}px sans-serif`;
      ctx.font = font;
      const tw = ctx.measureText(lbl.ja).width;
      if (lbl.landmark) {
        drawPillBadge(ctx, lbl.ja, sp.x - tw * 0.5, sp.y, font, 'rgba(4, 12, 20, 0.78)', 'rgba(176, 232, 208, 0.92)', null, w, h, occupied);
      } else if (tryPlaceLabel(ctx, lbl.ja, sp.x - tw * 0.5, sp.y, font, w, h, occupied, 13, 3, 10)) {
        ctx.fillStyle = 'rgba(126, 194, 234, 0.42)';
        ctx.fillText(lbl.ja, sp.x - tw * 0.5, sp.y);
      }
    });
  }

  function findHitUnit(cx, cy, w, h, basesArg, fleetsArg, playerSide = 'JP') {
    const rad = Math.min(32, Math.max(22, 24 + (view.scale - 1.0) * 1.1));
    const search = (list, type) => {
      let best = null, minD = rad;
      (list || []).filter((item) => isUnitVisible(item, playerSide)).forEach((item) => {
        const pos = geoToPixel(item.lat, item.lon, w, h);
        if (!isInsideView(pos.x, pos.y, w, h, 32)) return;
        const d = Math.hypot(pos.x - cx, pos.y - cy);
        if (d < minD) { minD = d; best = { type, item }; }
      });
      return best;
    };
    return search(fleetsArg, 'fleet') || search(basesArg || global.SolomonLogistics?.bases, 'base');
  }

  global.SolomonMap = { drawMap, findHitUnit, setView, resetView, getView, focusGeo, screenToWorld, worldToScreen, geoToPixel, pixelToGeo, isPointOnLand, checkRouteLandCollision, buildAvoidanceWaypoints };
})(window);