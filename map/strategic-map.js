(function(global) {
  const MIN_SCALE = 0.55, MAX_SCALE = 18.0;
  const view = { scale: 3.4, offsetX: 0, offsetY: 0, initialized: false };
  let lastHitRects = [];

  // 投影範囲: 西はインド(66°E) 〜 東はアメリカ西海岸(114°W = 246°E)、南は38°S 〜 北は58°N
  const MIN_LON = 66.0, MAX_LON = 246.0;
  const MIN_LAT = -38.0, MAX_LAT = 58.0;
  const CENTER_LAT = 22.0, CENTER_LON = 156.0;
  const COS_REF = Math.cos((28 * Math.PI) / 180);
  // 初期表示中心: 日本列島〜朝鮮半島・東シナ海周辺を拡大基準で表示
  const HOME_FOCUS = { lat: 33.8, lon: 135.2, scale: 3.4 };

  const normalizeLon = (lon) => (lon < -30 ? lon + 360 : lon);

  function getPpd(w, h) {
    const lonSpan = (MAX_LON - MIN_LON) * COS_REF;
    const latSpan = MAX_LAT - MIN_LAT;
    return Math.min(Math.max(120, w - 32) / lonSpan, Math.max(120, h - 32) / latSpan);
  }

  function geoToWorld(lat, lon, w, h) {
    const nLon = normalizeLon(lon);
    const ppd = getPpd(w, h);
    return {
      x: w * 0.5 + (nLon - CENTER_LON) * COS_REF * ppd,
      y: h * 0.5 + (CENTER_LAT - lat) * ppd
    };
  }

  function worldToGeo(wx, wy, w, h) {
    const ppd = getPpd(w, h);
    let lon = CENTER_LON + (wx - w * 0.5) / (COS_REF * ppd);
    if (lon > 180) lon -= 360;
    const lat = CENTER_LAT - (wy - h * 0.5) / ppd;
    return { lat: Number(lat.toFixed(3)), lon: Number(lon.toFixed(3)) };
  }

  function clampView(w, h) {
    const nw = geoToWorld(MAX_LAT, MIN_LON, w, h), se = geoToWorld(MIN_LAT, MAX_LON, w, h);
    const cx = w * 0.5, cy = h * 0.5;
    const padX = view.scale < 0.85 ? cx * 0.35 : 24;
    const padY = view.scale < 0.85 ? cy * 0.35 : 24;
    view.offsetX = Math.max(Math.min(0, -(se.x - cx) * view.scale + padX), Math.min(Math.max(0, -(nw.x - cx) * view.scale - padX), view.offsetX));
    view.offsetY = Math.max(Math.min(0, -(se.y - cy) * view.scale + padY), Math.min(Math.max(0, -(nw.y - cy) * view.scale - padY), view.offsetY));
  }

  function setView(scale, ox, oy, w, h) {
    view.scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, Number(scale) || 1.0));
    if (typeof ox === 'number') view.offsetX = ox;
    if (typeof oy === 'number') view.offsetY = oy;
    view.initialized = true;
    if (w && h) clampView(w, h);
  }

  function focusGeo(lat, lon, targetScale, w, h) {
    view.scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, targetScale || view.scale));
    const wp = geoToWorld(lat, lon, w, h);
    view.offsetX = -(wp.x - w * 0.5) * view.scale;
    view.offsetY = -(wp.y - h * 0.5) * view.scale;
    view.initialized = true;
    clampView(w, h);
  }

  function resetView(w, h) {
    if (w && h) {
      focusGeo(HOME_FOCUS.lat, HOME_FOCUS.lon, HOME_FOCUS.scale, w, h);
    } else {
      view.scale = HOME_FOCUS.scale;
      view.initialized = false;
    }
  }

  const getView = () => ({ ...view });
  const worldToScreen = (wx, wy, w, h) => ({
    x: w * 0.5 + (wx - w * 0.5) * view.scale + view.offsetX,
    y: h * 0.5 + (wy - h * 0.5) * view.scale + view.offsetY
  });
  const screenToWorld = (sx, sy, w, h) => ({
    x: w * 0.5 + (sx - w * 0.5 - view.offsetX) / view.scale,
    y: h * 0.5 + (sy - h * 0.5 - view.offsetY) / view.scale
  });
  const geoToPixel = (lat, lon, w, h) => {
    const wp = geoToWorld(lat, lon, w, h);
    return worldToScreen(wp.x, wp.y, w, h);
  };
  const pixelToGeo = (sx, sy, w, h) => {
    const wp = screenToWorld(sx, sy, w, h);
    return worldToGeo(wp.x, wp.y, w, h);
  };

  // 決定論的マルチオクターブ海岸線ディテール生成
  function expandCoastPolygon(rawCoords, seed = 1, coastType = 'smooth') {
    const pts = rawCoords.map(([lat, lon]) => [lat, normalizeLon(lon)]);
    const n = pts.length;
    if (n < 3) return { coords: pts, bbox: null };
    const isRias = coastType === 'rias';
    const isAtoll = coastType === 'atoll';
    const sub = isRias ? 10 : isAtoll ? 6 : 7;
    const tension = isRias ? 0.34 : isAtoll ? 0.48 : 0.42;
    const ampMax = isRias ? 0.14 : isAtoll ? 0.015 : 0.055;
    const dense = [];
    let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;

    const hashNoise = (a, b) => {
      const v = Math.sin(a * 127.1 + b * 311.7 + seed * 74.7) * 43758.5453123;
      return (v - Math.floor(v)) * 2 - 1;
    };

    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      const dLat = p2[0] - p0[0], dLon = p2[1] - p0[1];
      const len = Math.hypot(dLat, dLon) || 0.01;
      const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
      const nLat = -dLon / len, nLon = dLat / len;
      const m1Lat = tension * dLat, m1Lon = tension * dLon;
      const m2Lat = tension * (p3[0] - p1[0]), m2Lon = tension * (p3[1] - p1[1]);

      for (let s = 0; s < sub; s++) {
        const t = s / sub, t2 = t * t, t3 = t2 * t, idx = i * sub + s;
        const n1 = hashNoise(idx, 1.3), n2 = hashNoise(idx * 2.1, 4.7), n3 = hashNoise(idx * 4.3, 9.1);
        const multiWave = n1 * 0.58 + n2 * 0.28 + n3 * 0.14;
        const amp = Math.min(ampMax, segLen * 0.11) * Math.sin(Math.PI * t) * multiWave;
        const lat = (2 * t3 - 3 * t2 + 1) * p1[0] + (t3 - 2 * t2 + t) * m1Lat + (-2 * t3 + 3 * t2) * p2[0] + (t3 - t2) * m2Lat + nLat * amp;
        const lon = (2 * t3 - 3 * t2 + 1) * p1[1] + (t3 - 2 * t2 + t) * m1Lon + (-2 * t3 + 3 * t2) * p2[1] + (t3 - t2) * m2Lon + nLon * amp;
        dense.push([lat, lon]);
        minLat = Math.min(minLat, lat); maxLat = Math.max(maxLat, lat);
        minLon = Math.min(minLon, lon); maxLon = Math.max(maxLon, lon);
      }
    }
    return { coords: dense, bbox: { minLat, maxLat, minLon, maxLon } };
  }

  // 海底地形
  const BATHYMETRY = [
    { type: 'trench', coords: [[49.5, 157.5], [43.0, 147.5], [35.5, 142.4], [26.5, 143.3], [14.0, 147.4], [11.0, 142.2], [12.5, 140.8], [25.0, 141.5], [34.5, 140.8], [41.5, 145.0], [48.5, 155.5]] },
    { type: 'trench', coords: [[16.5, 125.2], [10.0, 127.3], [3.5, 128.0], [3.5, 126.4], [10.0, 125.7], [16.5, 123.6]] },
    { type: 'trench', coords: [[-6.2, 101.8], [-10.6, 112.0], [-11.3, 120.5], [-9.7, 120.5], [-9.1, 112.0], [-5.2, 100.8]] },
    { type: 'trench', coords: [[51.5, 173.5], [50.6, -172.0], [53.2, -161.5], [54.5, -161.5], [52.1, -172.0], [52.7, 173.5]] },
    { type: 'shelf', coords: [[40.2, 118.2], [38.2, 124.5], [34.5, 126.8], [30.5, 128.0], [25.2, 122.4], [22.2, 117.8], [21.2, 112.5], [25.0, 119.5], [31.5, 122.2], [36.2, 121.2]] },
    { type: 'shelf', coords: [[10.5, 100.2], [3.0, 104.6], [-3.8, 108.2], [-6.6, 115.6], [-2.0, 117.6], [4.5, 114.2], [8.8, 106.2]] },
    { type: 'shelf', coords: [[-10.2, 131.2], [-9.8, 142.6], [-16.8, 145.8], [-16.8, 137.8], [-12.5, 135.2]] }
  ];

  // 高精細・大陸＆島嶼ポリゴン
  const LANDMASS_ROWS = [
    ['ユーラシア大陸', 'major', 'rias', 11, [
      [58.0, 66.0], [25.0, 67.0], [23.2, 68.6], [22.3, 69.0], [21.6, 69.6], [20.7, 70.9], [22.2, 72.6], [20.5, 72.8],
      [18.9, 72.8], [16.9, 73.3], [15.4, 73.8], [12.9, 74.8], [10.0, 76.2], [8.1, 77.5], [9.3, 79.3], [10.8, 79.8],
      [13.1, 80.3], [15.8, 80.9], [16.5, 82.2], [18.3, 84.1], [20.3, 86.7], [21.8, 88.5], [22.3, 91.8], [20.1, 92.9],
      [16.8, 94.3], [16.4, 96.2], [16.2, 97.6], [14.0, 98.1], [12.5, 98.5], [9.8, 98.4], [7.9, 98.3], [6.4, 100.1],
      [5.4, 100.3], [3.0, 101.3], [1.3, 103.8], [2.5, 104.0], [4.8, 103.4], [6.2, 102.3], [7.8, 100.4], [9.2, 99.3],
      [11.8, 99.8], [13.4, 100.6], [12.6, 101.8], [11.5, 103.0], [10.4, 104.4], [8.7, 104.8], [9.6, 106.4], [10.3, 107.0],
      [11.9, 109.2], [13.8, 109.3], [16.1, 108.2], [17.5, 106.6], [18.5, 105.7], [20.2, 106.5], [20.8, 106.8], [21.5, 108.5],
      [21.4, 109.8], [20.3, 110.3], [21.4, 111.2], [22.1, 113.5], [22.3, 114.2], [22.7, 115.5], [23.3, 116.7], [24.5, 118.1],
      [25.4, 119.5], [26.1, 119.6], [27.3, 120.6], [28.0, 121.2], [29.8, 122.1], [30.4, 121.2], [31.4, 121.6], [32.6, 120.9],
      [33.5, 120.2], [34.5, 119.8], [35.1, 119.3], [36.1, 120.4], [36.8, 122.3], [37.5, 122.6], [37.8, 120.8], [37.2, 119.8],
      [37.3, 119.0], [38.3, 117.9], [39.0, 117.8], [39.5, 119.2], [40.0, 119.8], [40.8, 121.2], [40.2, 122.1], [39.8, 122.2],
      [38.9, 121.6], [39.4, 122.9], [39.9, 124.2], [39.5, 125.6], [38.7, 125.2], [37.9, 125.3], [37.6, 126.3], [37.4, 126.6],
      [36.5, 126.3], [35.5, 126.4], [34.4, 126.5], [34.7, 127.8], [35.1, 129.0], [36.0, 129.5], [37.1, 129.3], [37.8, 128.9],
      [38.7, 128.2], [39.2, 127.5], [40.1, 128.4], [40.7, 129.2], [41.8, 129.9], [42.3, 130.7], [43.1, 131.9], [42.8, 133.5],
      [43.8, 135.2], [44.8, 136.4], [46.2, 138.0], [47.5, 139.0], [49.5, 140.4], [51.5, 140.8], [53.5, 138.5], [54.5, 135.5],
      [56.2, 137.8], [58.0, 140.0], [58.0, 155.0], [54.0, 155.8], [51.0, 156.7], [53.0, 159.5], [55.2, 161.8], [56.5, 162.5], [58.0, 162.0]
    ], [[28.0, 85.0], [31.0, 102.0], [35.0, 112.0], [42.0, 124.0], [48.0, 135.0]]],
    ['セイロン島', 'medium', 'smooth', 15, [[9.8, 80.1], [8.6, 81.2], [6.9, 81.8], [5.9, 80.5], [6.9, 79.8], [8.5, 79.9]], null],
    ['海南島', 'minor', 'smooth', 17, [[20.0, 110.3], [19.2, 110.6], [18.2, 109.5], [18.9, 108.6], [19.8, 109.2]], null],
    ['台湾', 'medium', 'smooth', 19, [[25.2, 121.5], [24.6, 121.8], [24.0, 121.6], [22.6, 120.9], [21.9, 120.8], [22.7, 120.2], [23.6, 120.1], [24.5, 120.6], [25.0, 121.1]], [[24.8, 121.4], [23.5, 121.0], [22.3, 120.7]]],
    ['九州', 'medium', 'rias', 21, [
      [33.9, 130.9], [33.5, 131.6], [33.1, 131.9], [32.4, 131.6], [31.4, 131.3], [31.0, 130.6],
      [31.5, 130.6], [31.3, 130.3], [32.1, 130.2], [32.6, 130.4], [32.7, 129.8], [33.2, 129.6], [33.5, 130.2]
    ], [[33.4, 130.8], [32.4, 131.0], [31.5, 130.7]]],
    ['四国', 'minor', 'rias', 23, [
      [34.3, 134.0], [34.2, 134.6], [33.8, 134.6], [33.3, 134.2], [33.5, 133.5], [33.2, 133.2],
      [32.8, 132.9], [33.4, 132.4], [33.9, 132.7], [34.0, 133.2], [34.1, 133.6]
    ], null],
    ['淡路島', 'minor', 'smooth', 24, [[34.6, 135.0], [34.4, 134.9], [34.2, 134.7], [34.5, 134.8]], null],
    ['佐渡島', 'minor', 'smooth', 26, [[38.3, 138.5], [38.0, 138.5], [37.8, 138.2], [38.1, 138.3]], null],
    ['本州', 'major', 'rias', 25, [
      [41.5, 140.9], [41.2, 141.3], [40.8, 141.4], [40.2, 141.8], [39.5, 142.0], [38.9, 141.7], [38.3, 141.0],
      [37.8, 140.9], [37.0, 141.0], [36.2, 140.6], [35.7, 140.8], [35.0, 139.9], [35.5, 139.8], [35.2, 139.6],
      [35.1, 139.1], [34.6, 138.9], [35.0, 138.6], [34.6, 138.2], [34.6, 137.1], [34.9, 136.8], [34.4, 136.8],
      [33.5, 135.8], [33.8, 135.1], [34.3, 135.1], [34.7, 135.4], [34.6, 134.8], [34.5, 133.8], [34.3, 132.5],
      [34.0, 131.8], [33.9, 130.9], [34.4, 131.2], [34.9, 132.1], [35.4, 132.7], [35.5, 133.4], [35.5, 134.4],
      [35.6, 135.3], [35.7, 136.0], [36.3, 136.3], [37.4, 136.8], [37.3, 137.3], [36.8, 137.0], [37.2, 138.2],
      [37.9, 139.0], [39.1, 139.9], [39.9, 139.8], [40.0, 140.1], [40.8, 140.3], [41.2, 140.4]
    ], [[41.0, 140.8], [39.2, 140.8], [37.2, 139.5], [36.0, 137.6], [35.3, 135.8], [34.9, 133.2], [34.2, 131.5]]],
    ['北海道', 'medium', 'rias', 27, [
      [45.5, 141.9], [44.8, 142.8], [44.1, 144.2], [44.3, 145.3], [43.4, 145.8], [43.0, 144.8], [42.9, 144.0],
      [42.0, 143.2], [42.6, 141.6], [42.5, 140.4], [41.8, 140.9], [41.5, 140.1], [42.2, 139.9], [42.8, 140.2],
      [43.3, 140.4], [43.2, 141.2], [43.9, 141.6], [44.8, 141.7]
    ], [[44.8, 142.3], [43.6, 142.8], [42.6, 142.5]]],
    ['千島列島', 'minor', 'rias', 28, [[50.8, 156.4], [50.1, 155.3], [49.2, 154.5], [47.2, 152.3], [45.4, 148.5], [44.4, 146.5], [44.0, 145.8], [44.5, 146.9], [45.6, 149.2], [48.1, 153.2], [50.4, 156.1]], null],
    ['樺太', 'medium', 'smooth', 29, [[54.2, 142.6], [51.5, 143.3], [48.5, 142.7], [46.0, 143.4], [46.6, 142.4], [46.0, 141.9], [49.0, 142.1], [52.5, 141.8]], [[53.0, 142.4], [49.5, 142.5], [46.8, 142.5]]],
    ['沖縄諸島', 'minor', 'rias', 31, [[26.8, 128.3], [26.4, 128.0], [26.1, 127.6], [26.3, 127.6], [26.7, 127.9]], null],
    ['父島・小笠原', 'minor', 'atoll', 71, [[27.25, 142.22], [27.05, 142.30], [26.95, 142.15], [27.15, 142.10]], null],
    ['硫黄島', 'minor', 'atoll', 72, [[24.85, 141.34], [24.72, 141.38], [24.70, 141.25], [24.82, 141.26]], null],
    ['マリアナ諸島', 'minor', 'atoll', 73, [[15.32, 145.82], [15.05, 145.78], [14.92, 145.60], [15.20, 145.66]], null],
    ['グアム島', 'minor', 'atoll', 74, [[13.65, 144.92], [13.28, 144.82], [13.30, 144.65], [13.58, 144.75]], null],
    ['パラオ諸島', 'minor', 'atoll', 75, [[7.65, 134.62], [7.25, 134.55], [6.98, 134.25], [7.35, 134.35]], null],
    ['トラック環礁', 'minor', 'atoll', 76, [[7.68, 151.95], [7.35, 152.08], [7.15, 151.75], [7.48, 151.62]], null],
    ['クェゼリン環礁', 'minor', 'atoll', 77, [[9.25, 167.55], [8.70, 167.85], [8.65, 167.55], [9.15, 167.35]], null],
    ['ウェーク島', 'minor', 'atoll', 78, [[19.35, 166.68], [19.24, 166.72], [19.23, 166.58], [19.33, 166.59]], null],
    ['ミッドウェー環礁', 'minor', 'atoll', 79, [[28.28, -177.32], [28.16, -177.30], [28.15, -177.44], [28.26, -177.43]], null],
    ['アッツ・キスカ諸島', 'minor', 'rias', 80, [[53.05, 173.25], [52.80, 173.40], [52.75, 172.95], [52.98, 172.90]], null],
    ['ルソン島', 'medium', 'rias', 33, [
      [18.5, 120.6], [18.4, 122.2], [17.0, 122.4], [15.8, 121.6], [14.8, 122.0], [14.1, 122.9], [13.2, 123.8],
      [12.6, 124.0], [13.0, 123.3], [13.8, 121.3], [14.5, 121.0], [14.4, 120.5], [14.8, 120.2], [16.1, 119.8],
      [16.1, 120.3], [17.6, 120.4]
    ], [[18.0, 121.3], [16.0, 121.2], [14.2, 121.8]]],
    ['ビサヤ諸島', 'minor', 'rias', 35, [[12.5, 124.3], [12.1, 125.5], [10.4, 125.2], [10.1, 124.7], [11.2, 124.4], [11.5, 123.8], [10.3, 123.6], [9.5, 123.2], [10.6, 122.2], [11.6, 122.3]], null],
    ['ミンダナオ島', 'medium', 'rias', 37, [[9.8, 125.5], [8.5, 126.4], [6.4, 126.2], [7.0, 125.6], [5.6, 125.3], [6.3, 124.1], [7.4, 124.2], [7.3, 122.0], [8.2, 122.8], [8.6, 123.6], [8.3, 124.6], [9.0, 124.8]], [[8.8, 125.6], [7.6, 125.0], [7.6, 123.0]]],
    ['パラワン島', 'minor', 'smooth', 39, [[11.4, 119.5], [10.2, 119.2], [8.5, 117.5], [8.7, 117.2], [10.5, 118.9]], null],
    ['スマトラ島', 'major', 'smooth', 41, [[5.6, 95.3], [4.2, 98.2], [1.8, 101.4], [-1.0, 104.3], [-3.2, 105.9], [-5.9, 105.7], [-5.5, 104.5], [-3.8, 102.2], [-1.0, 100.3], [2.0, 98.5], [4.5, 95.8]], [[4.5, 96.5], [0.5, 100.5], [-4.5, 104.5]]],
    ['ジャワ島', 'medium', 'smooth', 43, [[-5.9, 106.0], [-6.2, 108.3], [-6.9, 110.4], [-7.2, 112.8], [-7.8, 114.4], [-8.7, 114.3], [-8.3, 111.5], [-7.7, 109.0], [-7.4, 106.4], [-6.5, 105.6]], [[-6.5, 107.0], [-7.3, 110.5], [-7.9, 113.5]]],
    ['小スンダ列島', 'minor', 'rias', 45, [[-8.2, 115.0], [-8.5, 118.5], [-8.4, 122.5], [-8.6, 127.0], [-10.2, 123.6], [-9.6, 119.5], [-8.8, 115.2]], null],
    ['ボルネオ島', 'major', 'rias', 47, [[7.0, 117.1], [5.8, 118.2], [4.2, 117.9], [1.8, 118.8], [0.8, 117.5], [-1.3, 116.8], [-3.8, 116.1], [-3.4, 114.5], [-3.1, 111.5], [-1.5, 109.3], [1.6, 109.6], [2.8, 111.5], [4.5, 114.0], [6.0, 116.1]], [[5.5, 117.0], [2.0, 115.0], [-1.5, 113.5]]],
    ['スラウェシ島', 'medium', 'rias', 49, [[1.7, 125.1], [0.8, 124.5], [0.5, 120.5], [-1.5, 119.3], [-3.5, 119.0], [-5.4, 119.5], [-5.2, 120.3], [-3.2, 120.4], [-4.5, 122.2], [-3.2, 122.5], [-1.5, 121.8], [-0.8, 123.2], [-0.4, 121.5], [0.6, 120.0], [1.2, 121.2], [1.0, 124.0]], null],
    ['ハルマヘラ島', 'minor', 'rias', 51, [[2.2, 128.0], [1.2, 128.7], [0.3, 127.9], [-0.8, 128.2], [-0.4, 127.4], [1.0, 127.5]], null],
    ['ニューギニア島', 'major', 'rias', 53, [
      [-0.8, 131.3], [-1.5, 134.1], [-2.5, 134.5], [-2.2, 136.5], [-2.6, 140.7], [-4.2, 144.8], [-6.2, 147.6],
      [-8.5, 148.5], [-10.3, 150.5], [-10.6, 149.8], [-9.5, 147.2], [-8.0, 144.2], [-8.9, 143.2], [-8.4, 140.8],
      [-6.5, 138.5], [-4.8, 136.5], [-3.5, 133.5], [-2.2, 132.2], [-1.5, 131.0]
    ], [[-2.0, 133.0], [-4.2, 138.5], [-6.5, 144.5], [-9.5, 148.5]]],
    ['ビスマルク・ソロモン諸島', 'minor', 'rias', 55, [[-4.2, 152.2], [-5.8, 151.5], [-6.2, 149.0], [-5.4, 149.5], [-4.5, 151.8], [-6.2, 155.5], [-8.5, 158.0], [-9.6, 160.3], [-9.2, 159.6], [-7.2, 156.2]], null],
    ['ニューヘブリディーズ諸島', 'minor', 'atoll', 81, [[-15.2, 167.2], [-15.8, 167.3], [-16.6, 167.6], [-16.3, 167.1], [-15.4, 166.8]], null],
    ['オーストラリア大陸', 'major', 'smooth', 57, [
      [-11.5, 130.8], [-12.2, 136.8], [-14.5, 135.8], [-17.5, 140.8], [-11.0, 142.3], [-15.5, 145.3], [-20.5, 148.8],
      [-25.5, 153.0], [-27.5, 153.3], [-33.9, 151.2], [-37.5, 149.9], [-38.0, 144.8], [-35.0, 136.0], [-32.0, 132.0],
      [-33.5, 123.5], [-35.0, 117.8], [-32.0, 115.7], [-26.0, 113.5], [-21.8, 114.1], [-18.0, 122.2], [-14.5, 125.5], [-12.5, 130.5]
    ], [[-16.0, 144.5], [-25.0, 150.5], [-34.0, 149.5]]],
    ['ハワイ諸島', 'minor', 'smooth', 59, [[21.6, -158.2], [21.3, -157.7], [20.9, -156.4], [20.1, -155.8], [19.5, -154.9], [19.0, -155.7], [19.8, -156.1], [20.7, -156.9], [21.3, -158.1]], null],
    ['アリューシャン・アラスカ', 'minor', 'rias', 61, [[58.0, -156.0], [56.5, -158.5], [54.8, -163.5], [53.9, -166.5], [52.2, -174.0], [51.8, 177.0], [52.8, 173.1], [53.2, 173.5], [52.4, 178.0], [54.2, -166.0], [56.0, -160.0], [58.0, -157.5]], null],
    ['アメリカ西海岸', 'major', 'rias', 63, [
      [58.0, -136.0], [55.5, -132.5], [54.2, -130.3], [52.0, -128.4], [50.5, -127.8], [49.2, -125.8], [48.4, -124.7],
      [48.0, -122.4], [47.2, -122.5], [47.6, -124.4], [46.2, -124.0], [44.6, -124.1], [42.8, -124.5], [40.4, -124.4],
      [38.9, -123.7], [37.9, -122.6], [37.6, -122.2], [37.4, -122.4], [36.6, -121.9], [35.4, -120.9], [34.4, -120.5],
      [34.0, -118.8], [33.7, -118.2], [32.7, -117.2], [31.5, -116.6], [29.5, -115.2], [28.0, -114.2], [26.2, -112.5],
      [24.5, -111.8], [23.0, -110.0], [23.5, -109.4], [25.5, -110.8], [28.5, -112.2], [31.2, -114.2], [58.0, -114.0]
    ], [[55.0, -128.0], [47.5, -121.5], [41.0, -122.2], [37.5, -120.0], [34.0, -117.2]]]
  ];

  // 内陸の主要河川・湖沼
  const INLAND_WATERWAYS = [
    { type: 'river', minScale: 1.4, coords: [[31.4, 121.5], [32.0, 118.8], [30.6, 114.3], [29.6, 112.8], [30.4, 108.5], [29.5, 106.5], [28.8, 104.5]] },
    { type: 'river', minScale: 1.4, coords: [[37.6, 118.6], [36.2, 116.5], [34.8, 113.6], [34.6, 110.3], [36.5, 110.4], [39.5, 110.8], [40.5, 108.5]] },
    { type: 'river', minScale: 1.6, coords: [[10.0, 106.4], [11.6, 104.9], [14.5, 105.8], [18.0, 102.6], [21.5, 100.8]] },
    { type: 'river', minScale: 1.8, coords: [[13.5, 100.5], [14.4, 100.5], [15.7, 100.1], [17.5, 99.8]] },
    { type: 'river', minScale: 1.8, coords: [[16.5, 96.2], [18.8, 95.2], [21.9, 96.0], [24.2, 97.2]] },
    { type: 'river', minScale: 1.6, coords: [[22.0, 88.6], [24.2, 88.2], [25.4, 85.2], [25.4, 81.8], [27.5, 78.5]] },
    { type: 'lake', minScale: 2.2, coords: [[35.42, 136.18], [35.22, 136.24], [35.02, 135.96], [35.25, 135.94]] },
    { type: 'lake', minScale: 2.0, coords: [[29.4, 113.0], [29.0, 113.1], [28.9, 112.5], [29.3, 112.4]] },
    { type: 'lake', minScale: 2.0, coords: [[13.2, 103.8], [12.5, 104.4], [12.3, 104.1], [13.0, 103.5]] }
  ];

  const LANDMASSES = LANDMASS_ROWS.map(([name, tier, coast, seed, rawCoords, spineCoords]) => {
    const exp = expandCoastPolygon(rawCoords, seed, coast);
    return {
      name,
      tier,
      coords: exp.coords,
      bbox: exp.bbox,
      spine: Array.isArray(spineCoords) ? spineCoords.map(([lat, lon]) => [lat, normalizeLon(lon)]) : null
    };
  });

  const GEO_LABELS = [
    ['NORTH PACIFIC OCEAN', 28.0, 178.0, 13, 'wide'],
    ['SOUTH PACIFIC OCEAN', -19.0, 176.0, 12, 'wide'],
    ['INDIAN OCEAN', -8.0, 86.0, 12, 'wide'],
    ['日本海', 39.2, 134.8, 10.5, 'medium'],
    ['東シナ海', 28.8, 124.8, 10.5, 'medium'],
    ['南シナ海', 15.5, 114.5, 11, 'medium'],
    ['フィリピン海', 18.5, 134.0, 11, 'medium'],
    ['珊瑚海', -16.5, 156.5, 10.5, 'medium'],
    ['ベンガル湾', 15.0, 88.5, 10.5, 'medium'],
    ['アラビア海', 14.5, 69.5, 10.5, 'medium'],
    ['ベーリング海', 55.8, 178.0, 10, 'medium'],
    ['オホーツク海', 52.0, 149.0, 10, 'detail'],
    ['黄海', 35.8, 123.5, 9.5, 'detail'],
    ['瀬戸内海', 34.2, 133.5, 9, 'detail'],
    ['ジャワ海', -5.4, 111.5, 9.5, 'detail'],
    ['バンダ海', -5.5, 127.0, 9.5, 'detail'],
    ['アラフラ海', -10.0, 136.5, 9.5, 'detail'],
    ['マリアナ海溝', 18.0, 147.8, 9, 'detail'],
    ['小笠原諸島', 26.8, 143.5, 9, 'detail']
  ].map(([label, lat, lon, size, level]) => ({ label, lat, lon, size, level }));

  // 外交関係ベースのカラー決定（自国=青、同盟=緑、交戦国/敵=赤、中立・非交戦国=黄）
  function resolveDiplomaticColor(owner, playerSide = 'JP', eraYear = 1935, eraMonth = 1) {
    const logistics = global.SolomonLogistics;
    if (!owner || owner === 'NEUTRAL') return '#eab308';
    if (owner === playerSide) return '#3b82f6';
    if (logistics?.isAlliedFaction?.(owner, playerSide)) return '#22c55e';
    if (logistics?.areFactionsAtWar?.(owner, playerSide, eraYear, eraMonth)) return '#ef4444';
    return '#eab308';
  }

  const tracePoly = (ctx, pts) => { ctx.beginPath(); pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y))); ctx.closePath(); };

  // 他国（非交戦・敵国）艦隊は自国・同盟国の索敵圏内に入った場合のみ表示（戦場の霧）
  function isStrategicFleetVisible(fleet, bases, fleets, playerSide, eraYear, eraMonth) {
    const logistics = global.SolomonLogistics;
    if (!fleet) return false;
    if (fleet.owner === playerSide || logistics?.isAlliedFaction?.(fleet.owner, playerSide)) return true;
    const isWar = Boolean(logistics?.areFactionsAtWar?.(fleet.owner, playerSide, eraYear, eraMonth));
    const baseDetectBonus = isWar ? 130 : 90;
    const fleetDetectRange = isWar ? 360 : 280;
    return (bases || []).some((b) => (b.owner === playerSide || logistics?.isAlliedFaction?.(b.owner, playerSide))
      && logistics.calcNauticalMiles(b.lat, b.lon, fleet.lat, fleet.lon) <= Math.max(260, (b.airbaseLv || 1) * baseDetectBonus))
      || (fleets || []).some((f) => (f.owner === playerSide || logistics?.isAlliedFaction?.(f.owner, playerSide))
        && (f.ships || []).some((sh) => !sh.sunk)
        && logistics.calcNauticalMiles(f.lat, f.lon, fleet.lat, fleet.lon) <= fleetDetectRange);
  }

  // 外洋行動中艦隊のクラスタリング配置
  function computeFleetScreenNodes(fleets, w, h) {
    const nodes = fleets.map((f) => {
      const pos = geoToPixel(f.lat, f.lon, w, h);
      return { fleet: f, baseX: pos.x, baseY: pos.y, x: pos.x, y: pos.y };
    });
    const used = new Array(nodes.length).fill(false);
    for (let i = 0; i < nodes.length; i++) {
      if (used[i]) continue;
      const group = [nodes[i]];
      used[i] = true;
      for (let j = i + 1; j < nodes.length; j++) {
        if (!used[j] && Math.hypot(nodes[j].baseX - nodes[i].baseX, nodes[j].baseY - nodes[i].baseY) < 26) {
          group.push(nodes[j]);
          used[j] = true;
        }
      }
      if (group.length === 1) {
        group[0].x += 12;
        group[0].y += 10;
      } else {
        const radius = Math.min(34, 17 + group.length * 2.5);
        group.forEach((nd, k) => {
          const ang = -Math.PI * 0.25 + (k * Math.PI * 2) / group.length;
          nd.x = nd.baseX + Math.cos(ang) * radius;
          nd.y = nd.baseY + Math.sin(ang) * radius;
        });
      }
    }
    return nodes;
  }

  function tryPlaceLabel(ctx, text, x, y, font, w, h, occupied, boxH = 12, padX = 2, topOff = 9) {
    ctx.font = font;
    const rect = { x: x - padX, y: y - topOff, w: ctx.measureText(text).width + padX * 2, h: boxH };
    if (rect.x < 18 || rect.x + rect.w > w - 12 || rect.y < 14 || rect.y + rect.h > h - 18) return null;
    if (rect.x + rect.w > w - 52 && rect.y + rect.h > h - 118) return null;
    if (occupied.some((e) => !(rect.x + rect.w + 3 < e.x || e.x + e.w + 3 < rect.x || rect.y + rect.h + 2 < e.y || e.y + e.h + 2 < rect.y))) return null;
    occupied.push(rect);
    return rect;
  }

  function drawPillBadge(ctx, text, x, y, font, bg, textColor, borderColor, w, h, occupied, boxH = 13, hitTarget = null) {
    const rect = tryPlaceLabel(ctx, text, x, y, font, w, h, occupied, boxH, 3, 9);
    if (!rect) return false;
    ctx.fillStyle = bg; ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    if (borderColor) { ctx.strokeStyle = borderColor; ctx.lineWidth = 1; ctx.strokeRect(rect.x, rect.y, rect.w, rect.h); }
    ctx.fillStyle = textColor; ctx.fillText(text, x, y);
    if (hitTarget) lastHitRects.push({ rect, type: hitTarget.type, item: hitTarget.item });
    return true;
  }

  function drawStrategicMap(ctx, w, h, state) {
    if (!view.initialized) resetView(w, h);

    const logistics = global.SolomonLogistics;
    const world = global.SolomonStrategicWorld;
    const bases = state?.bases || [];
    const allFleets = state?.fleets || [];
    const zones = world?.STRATEGIC_SEA_ZONES || [];
    const playerSide = state?.playerSide || 'JP';
    const eraYear = state?.eraYear || 1935, eraMonth = state?.eraMonth || 1;
    const selType = state?.selectedType || 'base', selId = state?.selectedId || null;
    const s = view.scale;

    const visibleFleets = allFleets.filter((f) => isStrategicFleetVisible(f, bases, allFleets, playerSide, eraYear, eraMonth) && (f.ships || []).some((sh) => !sh.sunk));
    const seaFleets = visibleFleets.filter((f) => !f.dockedBaseId);
    const dockedCountByBase = new Map();
    visibleFleets.forEach((f) => {
      if (f.dockedBaseId) dockedCountByBase.set(f.dockedBaseId, (dockedCountByBase.get(f.dockedBaseId) || 0) + 1);
    });

    const maxVisibleTier = s < 1.35 ? 1 : s < 2.25 ? 2 : 3;
    const occupied = [];
    lastHitRects = [];

    ctx.clearRect(0, 0, w, h);

    // 1. 海底地形（海溝・大陸棚）
    ctx.save();
    ctx.lineJoin = 'round';
    BATHYMETRY.forEach((f) => {
      tracePoly(ctx, f.coords.map(([lat, lon]) => geoToPixel(lat, lon, w, h)));
      const isTrench = f.type === 'trench';
      ctx.fillStyle = isTrench ? 'rgba(2, 8, 18, 0.58)' : 'rgba(20, 148, 178, 0.12)';
      ctx.fill();
      ctx.strokeStyle = isTrench ? 'rgba(28, 76, 124, 0.30)' : 'rgba(45, 212, 191, 0.20)';
      ctx.lineWidth = isTrench ? 1 : 0.8;
      if (isTrench) ctx.setLineDash([4, 4]);
      ctx.stroke();
      if (isTrench) ctx.setLineDash([]);
    });
    ctx.restore();

    // 2. 経緯度グリッド線
    ctx.save();
    ctx.strokeStyle = 'rgba(34, 84, 128, 0.22)';
    ctx.lineWidth = 1;
    ctx.fillStyle = 'rgba(130, 182, 224, 0.56)';
    ctx.font = '9px monospace';
    const latStep = s >= 4.5 ? 2 : s >= 2.1 ? 5 : s >= 1.2 ? 10 : 15;
    for (let lat = -36; lat <= 56; lat += latStep) {
      const pL = geoToPixel(lat, 66, w, h), pR = geoToPixel(lat, -114, w, h);
      ctx.beginPath(); ctx.moveTo(pL.x, pL.y); ctx.lineTo(pR.x, pR.y); ctx.stroke();
      if (pL.y > 16 && pL.y < h - 18) ctx.fillText(lat === 0 ? '0°' : lat > 0 ? `${lat}°N` : `${Math.abs(lat)}°S`, 5, pL.y - 2);
    }
    const lonStep = s >= 4.5 ? 5 : s >= 2.1 ? 10 : s >= 1.2 ? 15 : 30;
    for (let nLon = 70; nLon <= 245; nLon += lonStep) {
      const dispLon = nLon > 180 ? nLon - 360 : nLon;
      const pT = geoToPixel(58, dispLon, w, h), pB = geoToPixel(-38, dispLon, w, h);
      ctx.beginPath(); ctx.moveTo(pT.x, pT.y); ctx.lineTo(pB.x, pB.y); ctx.stroke();
      if (pB.x > 24 && pB.x < w - 55) {
        const lbl = dispLon === 180 ? '180°' : dispLon > 0 ? `${dispLon}°E` : `${Math.abs(dispLon)}°W`;
        ctx.fillText(lbl, pB.x - 14, h - 8);
      }
    }
    ctx.restore();

    // 3. 大陸・島嶼ポリゴン＆多段標高陰影
    const stride = s >= 2.6 ? 1 : s >= 1.3 ? 2 : 3;
    LANDMASSES.forEach((lm) => {
      if (lm.bbox) {
        const p1 = geoToPixel(lm.bbox.maxLat + 1, lm.bbox.minLon - 1, w, h);
        const p2 = geoToPixel(lm.bbox.minLat - 1, lm.bbox.maxLon + 1, w, h);
        if (Math.max(p1.x, p2.x) < -20 || Math.min(p1.x, p2.x) > w + 20 || Math.max(p1.y, p2.y) < -20 || Math.min(p1.y, p2.y) > h + 20) return;
      }
      const pts = [];
      for (let i = 0; i < lm.coords.length; i += stride) pts.push(geoToPixel(lm.coords[i][0], lm.coords[i][1], w, h));
      if (pts.length < 3) return;

      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      tracePoly(ctx, pts);
      ctx.strokeStyle = 'rgba(14, 165, 233, 0.14)';
      ctx.lineWidth = Math.max(2.5, Math.min(14, 3.8 * Math.sqrt(s)));
      ctx.stroke();
      ctx.strokeStyle = 'rgba(45, 212, 191, 0.25)';
      ctx.lineWidth = Math.max(1.2, Math.min(7, 1.8 * Math.sqrt(s)));
      ctx.stroke();
      ctx.fillStyle = '#0e241d';
      ctx.fill();

      if (s >= 1.8) {
        ctx.save();
        ctx.clip();
        tracePoly(ctx, pts);
        ctx.strokeStyle = 'rgba(72, 168, 134, 0.16)';
        ctx.lineWidth = Math.min(18, 4.2 * Math.sqrt(s));
        ctx.stroke();
        ctx.restore();
      }

      if (lm.spine && s >= 0.85) {
        ctx.save();
        ctx.clip();
        const sPts = lm.spine.map(([lat, lon]) => geoToPixel(lat, lon, w, h));
        const baseW = (lm.tier === 'major' ? 14 : 7) * Math.sqrt(s);
        [[1.5, 'rgba(20,50,39,0.58)'], [0.85, 'rgba(34,72,55,0.52)'], [0.35, 'rgba(54,102,79,0.45)'], [0.14, 'rgba(82,136,108,0.36)']].forEach(([mul, col]) => {
          ctx.beginPath();
          sPts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
          ctx.strokeStyle = col;
          ctx.lineWidth = Math.max(1.5, baseW * mul);
          ctx.stroke();
        });
        ctx.restore();
      }

      tracePoly(ctx, pts);
      ctx.strokeStyle = lm.tier === 'major' ? '#4db38f' : '#3a846b';
      ctx.lineWidth = lm.tier === 'major' ? 1.3 : 1.05;
      ctx.stroke();
      ctx.restore();
    });

    // 3.5 主要河川・内陸湖沼
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    INLAND_WATERWAYS.forEach((iw) => {
      if (s < iw.minScale) return;
      const pts = iw.coords.map(([lat, lon]) => geoToPixel(lat, lon, w, h));
      if (iw.type === 'lake') {
        tracePoly(ctx, pts);
        ctx.fillStyle = 'rgba(18, 86, 132, 0.72)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
        ctx.lineWidth = 0.9;
        ctx.stroke();
      } else {
        ctx.beginPath();
        pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.strokeStyle = 'rgba(42, 138, 194, 0.42)';
        ctx.lineWidth = Math.max(1.0, Math.min(2.6, 0.75 * Math.sqrt(s)));
        ctx.stroke();
      }
    });
    ctx.restore();

    // 4. 戦略海域ゾーン（交戦発生時または高倍率時）
    const pendingSet = new Set((state?.pendingEncounters || []).map((e) => e.zoneId));
    ctx.save();
    zones.forEach((z) => {
      const pos = geoToPixel(z.lat, z.lon, w, h);
      const isPending = pendingSet.has(z.id);
      if (!isPending && s < 2.2) return;
      const r = Math.max(14, (z.radiusNm / 60) * 3.8 * s);
      if (pos.x + r < -30 || pos.x - r > w + 30 || pos.y + r < -30 || pos.y - r > h + 30) return;

      const zFleets = seaFleets.filter((f) => f.strategicZoneId === z.id);
      const hasEnemy = zFleets.some((f) => logistics?.areFactionsAtWar?.(f.owner, playerSide, eraYear, eraMonth));
      const hasFriend = zFleets.some((f) => f.owner === playerSide || logistics?.isAlliedFaction?.(f.owner, playerSide));

      ctx.strokeStyle = isPending ? '#ef4444' : hasEnemy ? 'rgba(239,68,68,0.28)' : hasFriend ? 'rgba(59,130,246,0.26)' : 'rgba(64,126,178,0.14)';
      ctx.fillStyle = isPending ? 'rgba(239, 68, 68, 0.14)' : 'transparent';
      ctx.lineWidth = isPending ? 2.0 : 0.9;
      ctx.setLineDash(isPending ? [4, 3] : [3, 4]);
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);

      if (isPending || s >= 3.6) {
        const zText = isPending ? `⚔交戦発生: ${z.name}` : z.name;
        const zFont = isPending ? 'bold 9.5px sans-serif' : '8.5px sans-serif';
        ctx.font = zFont;
        const tw = ctx.measureText(zText).width;
        if (isPending) {
          drawPillBadge(ctx, zText, pos.x - tw * 0.5, pos.y + r + 11, zFont, 'rgba(68, 12, 16, 0.92)', '#ffccc7', '#ef4444', w, h, occupied, 13);
        } else if (tryPlaceLabel(ctx, zText, pos.x - tw * 0.5, pos.y + r + 10, zFont, w, h, occupied, 11, 2, 8)) {
          ctx.fillStyle = 'rgba(155, 200, 238, 0.48)';
          ctx.fillText(zText, pos.x - tw * 0.5, pos.y + r + 10);
        }
      }
    });
    ctx.restore();

    // 5. 拠点間シーレーン
    const baseMap = new Map(bases.map((b) => [b.id, b]));
    const drawnLines = new Set();
    ctx.save();
    bases.forEach((b) => {
      const tierA = b.tier || 2;
      (b.routes || []).forEach((rt) => {
        const dst = baseMap.get(rt.to);
        if (!dst) return;
        const routeTier = Math.max(tierA, dst.tier || 2);
        if (routeTier > maxVisibleTier) return;

        const key = [b.id, dst.id].sort().join('::');
        if (drawnLines.has(key)) return;
        drawnLines.add(key);

        const p1 = geoToPixel(b.lat, b.lon, w, h), p2 = geoToPixel(dst.lat, dst.lon, w, h);
        if (Math.max(p1.x, p2.x) < -20 || Math.min(p1.x, p2.x) > w + 20 || Math.max(p1.y, p2.y) < -20 || Math.min(p1.y, p2.y) > h + 20) return;

        ctx.strokeStyle = routeTier === 1 ? 'rgba(92, 178, 242, 0.34)' : routeTier === 2 ? 'rgba(84, 154, 214, 0.24)' : 'rgba(84, 154, 214, 0.18)';
        ctx.lineWidth = routeTier === 1 ? 1.3 : 0.9;
        ctx.setLineDash(routeTier === 1 ? [6, 4] : [3, 4]);
        ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
      });
    });
    ctx.setLineDash([]);
    ctx.restore();

    // 6. 拠点・都市マーカー（自国=青、同盟=緑、敵=赤、中立・非交戦=黄）
    const selectedDockedBaseId = selType === 'fleet' ? (allFleets.find((x) => x.id === selId)?.dockedBaseId || null) : null;
    const sortedBases = [...bases].sort((a, b) => {
      const aSel = (selType === 'base' && selId === a.id) || selectedDockedBaseId === a.id ? 0 : 1;
      const bSel = (selType === 'base' && selId === b.id) || selectedDockedBaseId === b.id ? 0 : 1;
      if (aSel !== bSel) return aSel - bSel;
      return (a.tier || 2) - (b.tier || 2);
    });

    sortedBases.forEach((b) => {
      const bTier = b.tier || 2;
      const isSel = (selType === 'base' && selId === b.id) || selectedDockedBaseId === b.id;
      if (!isSel && bTier > maxVisibleTier) return;

      const pos = geoToPixel(b.lat, b.lon, w, h);
      if (pos.x < -30 || pos.x > w + 30 || pos.y < -30 || pos.y > h + 30) return;
      const col = resolveDiplomaticColor(b.owner, playerSide, eraYear, eraMonth);
      const dockedCnt = dockedCountByBase.get(b.id) || 0;

      ctx.save();
      if (isSel) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.3;
        ctx.beginPath(); ctx.arc(pos.x, pos.y, 12, 0, Math.PI * 2); ctx.stroke();
      }
      const radius = bTier === 1 ? 5.6 : bTier === 2 ? 4.5 : 3.6;
      ctx.fillStyle = col;
      ctx.beginPath();
      if (b.isDockyard) ctx.rect(pos.x - radius, pos.y - radius, radius * 2, radius * 2);
      else ctx.arc(pos.x, pos.y, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#040b12';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      if (dockedCnt > 0) {
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#040b12';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(pos.x + radius + 1.5, pos.y - radius - 1.5, 2.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      const dockTag = dockedCnt > 0 && s >= 1.5 ? `⚓${dockedCnt}` : (b.isDockyard && s >= 1.8 ? '⚓' : '');
      const bLabel = `${dockTag}${b.short}`;
      const bFont = isSel ? 'bold 10.5px sans-serif' : bTier === 1 ? 'bold 10px sans-serif' : '9.5px sans-serif';
      ctx.font = bFont;
      const tw = ctx.measureText(bLabel).width;
      const cands = [
        [pos.x - tw - radius - 5, pos.y + 3.5],
        [pos.x - tw * 0.5, pos.y - radius - 5],
        [pos.x + radius + 5, pos.y + 3.5],
        [pos.x - tw * 0.5, pos.y + radius + 12]
      ];
      for (const [lx, ly] of cands) {
        if (drawPillBadge(ctx, bLabel, lx, ly, bFont,
          isSel ? 'rgba(12, 28, 48, 0.94)' : 'rgba(4, 12, 20, 0.84)',
          isSel ? '#ffffff' : bTier === 1 ? '#f8fafc' : '#cbd5e1',
          isSel ? col : null, w, h, occupied, 12, { type: 'base', item: b })) break;
      }
      ctx.restore();
    });

    // 7. 外洋行動中艦隊・船団の移動予定航路＆アイコン描画
    seaFleets.forEach((f) => {
      if (!f.waypoints?.length || f.owner !== playerSide) return;
      const pts = [[f.lat, f.lon], ...f.waypoints].map(([lat, lon]) => geoToPixel(lat, lon, w, h));
      const isSel = selType === 'fleet' && selId === f.id;
      ctx.save();
      ctx.strokeStyle = isSel ? '#60a5fa' : 'rgba(96,165,250,0.55)';
      ctx.lineWidth = isSel ? 2.2 : 1.3;
      ctx.setLineDash([5, 3]);
      ctx.beginPath();
      pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
      ctx.setLineDash([]);
      pts.slice(1).forEach((p, i) => {
        const isLast = i === pts.length - 2;
        ctx.fillStyle = isLast ? '#60a5fa' : '#bae6fd';
        ctx.beginPath(); ctx.arc(p.x, p.y, isLast ? 4 : 2.8, 0, Math.PI * 2); ctx.fill();
      });

      if (isSel && logistics?.calcFleetRouteStats) {
        const rs = logistics.calcFleetRouteStats(f, undefined, state?.factions?.[f.owner]);
        const estT = rs.hours > 0 ? Math.max(1, Math.ceil(rs.hours / 72)) : 1;
        const endPt = pts[pts.length - 1];
        drawPillBadge(ctx, `約${estT}T (${rs.nm}nm)`, endPt.x + 7, endPt.y + 3, 'bold 9px sans-serif', 'rgba(10, 26, 46, 0.92)', '#bae6fd', '#60a5fa', w, h, occupied, 12);
      }
      ctx.restore();
    });

    const fleetNodes = computeFleetScreenNodes(seaFleets, w, h);
    fleetNodes.forEach(({ fleet: f, baseX, baseY, x: ox, y: oy }) => {
      if (ox < -30 || ox > w + 30 || oy < -30 || oy > h + 30) return;
      const alive = (f.ships || []).filter((sh) => !sh.sunk);
      const isSel = selType === 'fleet' && selId === f.id;
      const col = resolveDiplomaticColor(f.owner, playerSide, eraYear, eraMonth);

      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
      ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(baseX, baseY); ctx.lineTo(ox, oy); ctx.stroke();

      if (isSel) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.3;
        ctx.beginPath(); ctx.arc(ox, oy, 11.5, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.fillStyle = col;
      ctx.strokeStyle = '#040b12';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(ox, oy - 6); ctx.lineTo(ox + 6, oy); ctx.lineTo(ox, oy + 6); ctx.lineTo(ox - 6, oy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      const flagTag = f.type === 'TP' ? (f.tacticalCommand ? '[指揮]' : '[船団]') : f.type === 'SS' ? '[潜]' : '';
      const fLabel = `${flagTag}${f.short}(${alive.length})`;
      const fFont = isSel ? 'bold 10px sans-serif' : '9.5px sans-serif';
      ctx.font = fFont;
      const tw = ctx.measureText(fLabel).width;
      const cands = [
        [ox + 9, oy + 3.5],
        [ox - tw * 0.5, oy + 16],
        [ox - tw - 9, oy + 3.5],
        [ox - tw * 0.5, oy - 11]
      ];
      for (const [lx, ly] of cands) {
        if (drawPillBadge(ctx, fLabel, lx, ly, fFont,
          isSel ? 'rgba(12, 28, 48, 0.94)' : 'rgba(6, 18, 30, 0.88)',
          isSel ? '#ffffff' : '#e2e8f0',
          isSel ? '#ffffff' : col, w, h, occupied, 12, { type: 'fleet', item: f })) break;
      }
      ctx.restore();
    });

    // 8. 海洋・地理ラベル
    ctx.save();
    GEO_LABELS.forEach((gl) => {
      if ((gl.level === 'wide' && s >= 2.6) || (gl.level === 'medium' && s < 1.15) || (gl.level === 'detail' && s < 2.2)) return;
      const p = geoToPixel(gl.lat, gl.lon, w, h);
      const font = `bold ${gl.size}px sans-serif`;
      ctx.font = font;
      const tx = p.x - ctx.measureText(gl.label).width * 0.5;
      if (tryPlaceLabel(ctx, gl.label, tx, p.y, font, w, h, occupied, 13, 3, 10)) {
        ctx.fillStyle = 'rgba(126, 194, 234, 0.42)';
        ctx.fillText(gl.label, tx, p.y);
      }
    });
    ctx.restore();

    const zoomTag = `倍率 x${s.toFixed(1)} | ${maxVisibleTier === 1 ? '主要拠点表示' : maxVisibleTier === 2 ? '中規模拠点表示' : '全拠点詳細表示'}`;
    ctx.font = 'bold 9.5px monospace';
    const ztw = ctx.measureText(zoomTag).width;
    ctx.fillStyle = 'rgba(6, 18, 30, 0.85)';
    ctx.fillRect(w - ztw - 56, h - 22, ztw + 10, 15);
    ctx.fillStyle = 'rgba(155, 214, 255, 0.88)';
    ctx.fillText(zoomTag, w - ztw - 51, h - 11);
  }

  function findHitUnit(cx, cy, w, h, bases, allFleets, playerSide = 'JP', eraYear = 1935, eraMonth = 1) {
    const s = view.scale;
    const maxVisibleTier = s < 1.35 ? 1 : s < 2.25 ? 2 : 3;
    const seaFleets = (allFleets || []).filter((f) => !f.dockedBaseId && isStrategicFleetVisible(f, bases, allFleets, playerSide, eraYear, eraMonth) && (f.ships || []).some((sh) => !sh.sunk));
    const fleetNodes = computeFleetScreenNodes(seaFleets, w, h);
    let best = null, minD = 24;

    fleetNodes.forEach(({ fleet, x, y }) => {
      const d = Math.hypot(x - cx, y - cy);
      if (d < minD) { minD = d; best = { type: 'fleet', item: fleet }; }
    });
    if (best) return best;

    const hitFleetLabel = lastHitRects.find((hr) => hr.type === 'fleet' && cx >= hr.rect.x - 2 && cx <= hr.rect.x + hr.rect.w + 2 && cy >= hr.rect.y - 2 && cy <= hr.rect.y + hr.rect.h + 2);
    if (hitFleetLabel) return { type: 'fleet', item: hitFleetLabel.item };

    (bases || []).forEach((b) => {
      if ((b.tier || 2) > maxVisibleTier) return;
      const pos = geoToPixel(b.lat, b.lon, w, h);
      const d = Math.hypot(pos.x - cx, pos.y - cy);
      if (d < minD) { minD = d; best = { type: 'base', item: b }; }
    });
    if (best) return best;

    const hitBaseLabel = lastHitRects.find((hr) => hr.type === 'base' && cx >= hr.rect.x - 2 && cx <= hr.rect.x + hr.rect.w + 2 && cy >= hr.rect.y - 2 && cy <= hr.rect.y + hr.rect.h + 2);
    if (hitBaseLabel) return { type: 'base', item: hitBaseLabel.item };

    return null;
  }

  global.SolomonStrategicMap = {
    drawStrategicMap,
    findHitUnit,
    setView,
    resetView,
    getView,
    focusGeo,
    geoToPixel,
    pixelToGeo,
    resolveDiplomaticColor
  };
})(window);