(function(global) {
  const MIN_SCALE = 1.0, MAX_SCALE = 36.0;
  const view = { scale: 9.0, offsetX: 0, offsetY: 0, initialized: false };
  let lastHitRects = [], landClipCache = { sig: null, path: null };
  const lastContacts = new Map(); // fleetId -> {lat,lon,turn,short,owner}
  const clearLastContacts = () => lastContacts.clear(); // 新規開始・ロード時に前ゲームの残像を持ち越さない

  // 投影範囲: 西66°E(インド) 〜 東246°E(114°W・米西岸), 南38°S 〜 北58°N
  const MIN_LON = 66.0, MAX_LON = 246.0, MIN_LAT = -38.0, MAX_LAT = 58.0;
  const CENTER_LAT = 22.0, CENTER_LON = 156.0, COS_REF = Math.cos((28 * Math.PI) / 180);
  const HOME_FOCUS = { lat: 38.5, lon: 133.5, scale: 9.0 };

  const normalizeLon = (lon) => (lon < -30 ? lon + 360 : lon);
  const getPpd = (w, h) => Math.min(Math.max(120, w - 32) / ((MAX_LON - MIN_LON) * COS_REF), Math.max(120, h - 32) / (MAX_LAT - MIN_LAT));
  const isBoxOffscreen = (p1, p2, w, h, pad = 20) =>
    Math.max(p1.x, p2.x) < -pad || Math.min(p1.x, p2.x) > w + pad || Math.max(p1.y, p2.y) < -pad || Math.min(p1.y, p2.y) > h + pad;

  function geoToWorld(lat, lon, w, h) {
    const ppd = getPpd(w, h);
    return { x: w * 0.5 + (normalizeLon(lon) - CENTER_LON) * COS_REF * ppd, y: h * 0.5 + (CENTER_LAT - lat) * ppd };
  }

  function worldToGeo(wx, wy, w, h) {
    const ppd = getPpd(w, h);
    let lon = CENTER_LON + (wx - w * 0.5) / (COS_REF * ppd);
    if (lon > 180) lon -= 360;
    return { lat: Number((CENTER_LAT - (wy - h * 0.5) / ppd).toFixed(3)), lon: Number(lon.toFixed(3)) };
  }

  function clampView(w, h) {
    const nw = geoToWorld(MAX_LAT, MIN_LON, w, h), se = geoToWorld(MIN_LAT, MAX_LON, w, h);
    const cx = w * 0.5, cy = h * 0.5, padX = view.scale <= 1.05 ? 48 : 24, padY = view.scale <= 1.05 ? 48 : 24;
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
    if (w && h) focusGeo(HOME_FOCUS.lat, HOME_FOCUS.lon, HOME_FOCUS.scale, w, h);
    else { view.scale = HOME_FOCUS.scale; view.initialized = false; }
  }

  const getView = () => ({ ...view });
  const geoToPixel = (lat, lon, w, h) => {
    const wp = geoToWorld(lat, lon, w, h);
    return { x: w * 0.5 + (wp.x - w * 0.5) * view.scale + view.offsetX, y: h * 0.5 + (wp.y - h * 0.5) * view.scale + view.offsetY };
  };
  const pixelToGeo = (sx, sy, w, h) => worldToGeo(w * 0.5 + (sx - w * 0.5 - view.offsetX) / view.scale, h * 0.5 + (sy - h * 0.5 - view.offsetY) / view.scale, w, h);

  const expandCoastPolygon = (rawCoords, seed = 1, coastType = 'smooth') => window.SolomonMapHelpers.expandCoastPolygon(rawCoords, seed, coastType, 'strategic', normalizeLon);

  const BATHYMETRY = [
    ['trench', [[49.5, 157.5], [43.0, 147.5], [35.5, 142.4], [26.5, 143.3], [14.0, 147.4], [11.0, 142.2], [12.5, 140.8], [25.0, 141.5], [34.5, 140.8], [41.5, 145.0], [48.5, 155.5]]],
    ['trench', [[16.5, 125.2], [10.0, 127.3], [3.5, 128.0], [3.5, 126.4], [10.0, 125.7], [16.5, 123.6]]],
    ['trench', [[-6.2, 101.8], [-10.6, 112.0], [-11.3, 120.5], [-9.7, 120.5], [-9.1, 112.0], [-5.2, 100.8]]],
    ['trench', [[51.5, 173.5], [50.6, -172.0], [53.2, -161.5], [54.5, -161.5], [52.1, -172.0], [52.7, 173.5]]],
    ['trench', [[32.0, 134.5], [33.2, 137.5], [34.4, 139.2], [33.8, 139.8], [32.3, 137.8], [31.2, 134.8]]],
    ['shelf', [[40.2, 118.2], [38.2, 124.5], [34.5, 126.8], [30.5, 128.0], [25.2, 122.4], [22.2, 117.8], [21.2, 112.5], [25.0, 119.5], [31.5, 122.2], [36.2, 121.2]]],
    ['shelf', [[10.5, 100.2], [3.0, 104.6], [-3.8, 108.2], [-6.6, 115.6], [-2.0, 117.6], [4.5, 114.2], [8.8, 106.2]]],
    ['shelf', [[-10.2, 131.2], [-9.8, 142.6], [-16.8, 145.8], [-16.8, 137.8], [-12.5, 135.2]]],
    ['shelf', [[43.5, 138.0], [45.8, 141.2], [46.5, 144.2], [44.2, 145.6], [42.2, 143.5], [41.5, 139.5]]],
    ['shelf', [[38.5, 119.0], [37.5, 122.5], [34.0, 126.5], [31.0, 127.5], [28.5, 124.0], [30.5, 121.5], [34.5, 119.5], [37.0, 118.5]]],
    ['shelf', [[13.5, 100.0], [9.0, 102.5], [6.0, 103.5], [7.5, 100.5], [10.5, 99.0]]],
    ['shelf', [[6.0, 98.0], [3.0, 100.5], [1.2, 103.5], [2.5, 104.2], [5.5, 100.0], [6.5, 99.0]]],
    ['shelf', [[-14.0, 143.5], [-18.0, 146.5], [-22.0, 150.5], [-24.5, 153.0], [-22.5, 150.0], [-17.5, 145.0], [-13.5, 142.5]]],
    ['shelf', [[56.0, 162.0], [58.0, 170.0], [57.0, 180.0], [55.0, -172.0], [54.0, -165.0], [56.5, 168.0]]],
    ['shelf', [[-8.0, 131.0], [-10.5, 136.0], [-12.0, 141.5], [-10.0, 142.5], [-8.5, 137.0]]],
    ['shelf', [[22.0, 88.0], [19.0, 85.5], [15.0, 80.5], [10.0, 79.5], [13.0, 80.5], [18.0, 84.5], [21.5, 87.5]]]
  ].map(([type, coords]) => ({ type, coords }));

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
    ['アンダマン・ニコバル諸島', 'minor', 'rias', 16, [[13.5, 92.9], [11.6, 92.7], [9.2, 92.8], [7.0, 93.8], [7.2, 93.6], [11.8, 92.5], [13.4, 92.7]], null],
    ['海南島', 'minor', 'smooth', 17, [[20.0, 110.3], [19.2, 110.6], [18.2, 109.5], [18.9, 108.6], [19.8, 109.2]], null],
    ['台湾', 'medium', 'smooth', 19, [[25.2, 121.5], [24.6, 121.8], [24.0, 121.6], [22.6, 120.9], [21.9, 120.8], [22.7, 120.2], [23.6, 120.1], [24.5, 120.6], [25.0, 121.1]], [[24.8, 121.4], [23.5, 121.0], [22.3, 120.7]]],
    ['澎湖諸島', 'minor', 'atoll', 20, [[23.65, 119.62], [23.52, 119.65], [23.50, 119.52], [23.62, 119.54]], null],
    ['済州島', 'minor', 'smooth', 22, [[33.55, 126.55], [33.42, 126.92], [33.24, 126.62], [33.32, 126.18], [33.48, 126.28]], null],
    ['対馬', 'minor', 'rias', 82, [[34.70, 129.46], [34.35, 129.38], [34.10, 129.22], [34.25, 129.16], [34.62, 129.32]], null],
    ['壱岐・五島列島', 'minor', 'rias', 83, [[33.30, 129.12], [32.95, 129.02], [32.65, 128.72], [32.78, 128.62], [33.18, 128.95]], null],
    ['隠岐諸島', 'minor', 'rias', 84, [[36.35, 133.35], [36.15, 133.32], [36.05, 133.05], [36.25, 133.12]], null],
    ['九州', 'medium', 'rias', 21, [[33.9, 130.9], [33.5, 131.6], [33.1, 131.9], [32.4, 131.6], [31.4, 131.3], [31.0, 130.6], [31.5, 130.6], [31.3, 130.3], [32.1, 130.2], [32.6, 130.4], [32.7, 129.8], [33.2, 129.6], [33.5, 130.2]], [[33.4, 130.8], [32.4, 131.0], [31.5, 130.7]]],
    ['四国', 'minor', 'rias', 23, [[34.3, 134.0], [34.2, 134.6], [33.8, 134.6], [33.3, 134.2], [33.5, 133.5], [33.2, 133.2], [32.8, 132.9], [33.4, 132.4], [33.9, 132.7], [34.0, 133.2], [34.1, 133.6]], [[33.9, 133.9], [33.6, 133.0]]],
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
    ['北海道', 'medium', 'rias', 27, [[45.5, 141.9], [44.8, 142.8], [44.1, 144.2], [44.3, 145.3], [43.4, 145.8], [43.0, 144.8], [42.9, 144.0], [42.0, 143.2], [42.6, 141.6], [42.5, 140.4], [41.8, 140.9], [41.5, 140.1], [42.2, 139.9], [42.8, 140.2], [43.3, 140.4], [43.2, 141.2], [43.9, 141.6], [44.8, 141.7]], [[44.8, 142.3], [43.6, 142.8], [42.6, 142.5]]],
    ['国後・択捉島', 'minor', 'rias', 85, [[45.5, 148.8], [44.8, 147.6], [44.0, 145.8], [43.8, 145.5], [44.5, 146.9], [45.3, 148.5]], null],
    ['千島列島', 'minor', 'rias', 28, [[50.8, 156.4], [50.1, 155.3], [49.2, 154.5], [47.2, 152.3], [46.3, 150.5], [46.5, 150.9], [48.1, 153.2], [50.4, 156.1]], null],
    ['樺太', 'medium', 'smooth', 29, [[54.2, 142.6], [51.5, 143.3], [48.5, 142.7], [46.0, 143.4], [46.6, 142.4], [46.0, 141.9], [49.0, 142.1], [52.5, 141.8]], [[53.0, 142.4], [49.5, 142.5], [46.8, 142.5]]],
    ['種子島・屋久島', 'minor', 'smooth', 86, [[30.7, 131.0], [30.3, 130.9], [30.2, 130.5], [30.5, 130.5]], null],
    ['奄美大島', 'minor', 'rias', 87, [[28.5, 129.7], [28.2, 129.5], [28.1, 129.2], [28.4, 129.3]], null],
    ['沖縄諸島', 'minor', 'rias', 31, [[26.8, 128.3], [26.4, 128.0], [26.1, 127.6], [26.3, 127.6], [26.7, 127.9]], null],
    ['宮古・石垣諸島', 'minor', 'atoll', 88, [[24.8, 125.3], [24.3, 124.2], [24.4, 123.8], [24.7, 124.2], [24.9, 125.2]], null],
    ['父島・小笠原', 'minor', 'atoll', 71, [[27.25, 142.22], [27.05, 142.30], [26.95, 142.15], [27.15, 142.10]], null],
    ['硫黄島', 'minor', 'atoll', 72, [[24.85, 141.34], [24.72, 141.38], [24.70, 141.25], [24.82, 141.26]], null],
    ['サイパン・テニアン', 'minor', 'atoll', 73, [[15.32, 145.82], [14.95, 145.68], [14.92, 145.58], [15.22, 145.68]], null],
    ['グアム島', 'minor', 'atoll', 74, [[13.65, 144.92], [13.28, 144.82], [13.30, 144.65], [13.58, 144.75]], null],
    ['ヤップ・ウルシー環礁', 'minor', 'atoll', 89, [[10.05, 139.75], [9.50, 138.20], [9.45, 138.05], [9.95, 139.60]], null],
    ['パラオ諸島', 'minor', 'atoll', 75, [[7.65, 134.62], [7.25, 134.55], [6.98, 134.25], [7.35, 134.35]], null],
    ['トラック環礁', 'minor', 'atoll', 76, [[7.68, 151.95], [7.35, 152.08], [7.15, 151.75], [7.48, 151.62]], null],
    ['ポナペ島', 'minor', 'atoll', 90, [[7.02, 158.32], [6.82, 158.34], [6.80, 158.12], [6.98, 158.14]], null],
    ['クェゼリン環礁', 'minor', 'atoll', 77, [[9.25, 167.55], [8.70, 167.85], [8.65, 167.55], [9.15, 167.35]], null],
    ['ウェーク島', 'minor', 'atoll', 78, [[19.35, 166.68], [19.24, 166.72], [19.23, 166.58], [19.33, 166.59]], null],
    ['ミッドウェー環礁', 'minor', 'atoll', 79, [[28.28, -177.32], [28.16, -177.30], [28.15, -177.44], [28.26, -177.43]], null],
    ['アッツ・キスカ諸島', 'minor', 'rias', 80, [[53.05, 173.25], [52.80, 173.40], [52.75, 172.95], [52.98, 172.90]], null],
    ['ルソン島', 'medium', 'rias', 33, [[18.5, 120.6], [18.4, 122.2], [17.0, 122.4], [15.8, 121.6], [14.8, 122.0], [14.1, 122.9], [13.2, 123.8], [12.6, 124.0], [13.0, 123.3], [13.8, 121.3], [14.5, 121.0], [14.4, 120.5], [14.8, 120.2], [16.1, 119.8], [16.1, 120.3], [17.6, 120.4]], [[18.0, 121.3], [16.0, 121.2], [14.2, 121.8]]],
    ['ビサヤ諸島', 'minor', 'rias', 35, [[12.5, 124.3], [12.1, 125.5], [10.4, 125.2], [10.1, 124.7], [11.2, 124.4], [11.5, 123.8], [10.3, 123.6], [9.5, 123.2], [10.6, 122.2], [11.6, 122.3]], null],
    ['ミンダナオ島', 'medium', 'rias', 37, [[9.8, 125.5], [8.5, 126.4], [6.4, 126.2], [7.0, 125.6], [5.6, 125.3], [6.3, 124.1], [7.4, 124.2], [7.3, 122.0], [8.2, 122.8], [8.6, 123.6], [8.3, 124.6], [9.0, 124.8]], [[8.8, 125.6], [7.6, 125.0], [7.6, 123.0]]],
    ['パラワン島', 'minor', 'smooth', 39, [[11.4, 119.5], [10.2, 119.2], [8.5, 117.5], [8.7, 117.2], [10.5, 118.9]], null],
    ['スマトラ島', 'major', 'smooth', 41, [[5.6, 95.3], [4.2, 98.2], [1.8, 101.4], [-1.0, 104.3], [-3.2, 105.9], [-5.9, 105.7], [-5.5, 104.5], [-3.8, 102.2], [-1.0, 100.3], [2.0, 98.5], [4.5, 95.8]], [[4.5, 96.5], [0.5, 100.5], [-4.5, 104.5]]],
    ['ジャワ島', 'medium', 'smooth', 43, [[-5.9, 106.0], [-6.2, 108.3], [-6.9, 110.4], [-7.2, 112.8], [-7.8, 114.4], [-8.7, 114.3], [-8.3, 111.5], [-7.7, 109.0], [-7.4, 106.4], [-6.5, 105.6]], [[-6.5, 107.0], [-7.3, 110.5], [-7.9, 113.5]]],
    ['バリ・小スンダ列島', 'minor', 'rias', 45, [[-8.2, 115.0], [-8.5, 118.5], [-8.4, 122.5], [-8.6, 125.5], [-9.2, 124.5], [-8.8, 119.5], [-8.8, 115.2]], null],
    ['ティモール島', 'minor', 'smooth', 91, [[-8.4, 127.2], [-9.2, 126.0], [-10.3, 123.6], [-9.8, 123.5], [-8.8, 125.6], [-8.3, 127.0]], null],
    ['ボルネオ島', 'major', 'rias', 47, [[7.0, 117.1], [5.8, 118.2], [4.2, 117.9], [1.8, 118.8], [0.8, 117.5], [-1.3, 116.8], [-3.8, 116.1], [-3.4, 114.5], [-3.1, 111.5], [-1.5, 109.3], [1.6, 109.6], [2.8, 111.5], [4.5, 114.0], [6.0, 116.1]], [[5.5, 117.0], [2.0, 115.0], [-1.5, 113.5]]],
    ['スラウェシ島', 'medium', 'rias', 49, [[1.7, 125.1], [0.8, 124.5], [0.5, 120.5], [-1.5, 119.3], [-3.5, 119.0], [-5.4, 119.5], [-5.2, 120.3], [-3.2, 120.4], [-4.5, 122.2], [-3.2, 122.5], [-1.5, 121.8], [-0.8, 123.2], [-0.4, 121.5], [0.6, 120.0], [1.2, 121.2], [1.0, 124.0]], null],
    ['ハルマヘラ・セラム島', 'minor', 'rias', 51, [[2.2, 128.0], [1.2, 128.7], [-0.8, 128.2], [-3.4, 130.6], [-3.6, 128.2], [-0.4, 127.4], [1.0, 127.5]], null],
    ['ニューギニア島', 'major', 'rias', 53, [[-0.8, 131.3], [-1.5, 134.1], [-2.5, 134.5], [-2.2, 136.5], [-2.6, 140.7], [-4.2, 144.8], [-6.2, 147.6], [-8.5, 148.5], [-10.3, 150.5], [-10.6, 149.8], [-9.5, 147.2], [-8.0, 144.2], [-8.9, 143.2], [-8.4, 140.8], [-6.5, 138.5], [-4.8, 136.5], [-3.5, 133.5], [-2.2, 132.2], [-1.5, 131.0]], [[-2.0, 133.0], [-4.2, 138.5], [-6.5, 144.5], [-9.5, 148.5]]],
    ['ニューブリテン島', 'minor', 'rias', 55, [[-4.1, 152.2], [-5.2, 152.0], [-6.2, 150.4], [-5.6, 148.4], [-5.4, 149.8], [-4.8, 151.6]], null],
    ['ブーゲンビル・ソロモン諸島', 'minor', 'rias', 92, [[-5.5, 154.7], [-6.8, 155.9], [-8.4, 158.0], [-9.8, 160.8], [-9.3, 159.6], [-7.4, 156.5], [-6.0, 154.9]], null],
    ['ニューヘブリディーズ諸島', 'minor', 'atoll', 81, [[-15.2, 167.2], [-15.8, 167.3], [-16.6, 167.6], [-16.3, 167.1], [-15.4, 166.8]], null],
    ['オーストラリア大陸', 'major', 'smooth', 57, [[-11.5, 130.8], [-12.2, 136.8], [-14.5, 135.8], [-17.5, 140.8], [-11.0, 142.3], [-15.5, 145.3], [-20.5, 148.8], [-25.5, 153.0], [-27.5, 153.3], [-33.9, 151.2], [-37.5, 149.9], [-38.0, 144.8], [-35.0, 136.0], [-32.0, 132.0], [-33.5, 123.5], [-35.0, 117.8], [-32.0, 115.7], [-26.0, 113.5], [-21.8, 114.1], [-18.0, 122.2], [-14.5, 125.5], [-12.5, 130.5]], [[-16.0, 144.5], [-25.0, 150.5], [-34.0, 149.5]]],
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

  // 中国大陸の山脈・高原陰影（秦嶺・太行・南嶺・雲貴高原・横断山脈）
  const CHINA_MOUNTAIN_SPINES = [
    [[34.0, 104.5], [33.9, 108.5], [33.8, 111.8]],
    [[39.8, 114.8], [38.0, 113.8], [36.2, 113.2]],
    [[25.4, 110.5], [25.2, 113.5], [25.6, 116.2]],
    [[28.5, 98.5], [26.2, 99.6], [24.2, 100.8], [23.2, 102.5]],
    [[28.2, 104.2], [26.8, 105.5], [26.2, 107.8]]
  ];

  // 内陸水系（大河・中国大陸河川・日本国内主要河川・湖沼）
  const INLAND_WATERWAYS = [
    ['river', 1.4, [[31.4, 121.5], [32.0, 118.8], [30.6, 114.3], [29.6, 112.8], [30.4, 108.5], [29.5, 106.5], [28.8, 104.5], [27.5, 102.8]]],
    ['river', 1.4, [[37.6, 118.6], [36.2, 116.5], [34.8, 113.6], [34.6, 110.3], [36.5, 110.4], [39.5, 110.8], [40.5, 108.5], [36.2, 104.0]]],
    ['river', 2.4, [[30.6, 114.3], [31.8, 112.2], [32.6, 110.8], [33.1, 107.5]]],
    ['river', 2.6, [[29.4, 113.0], [28.2, 112.9], [26.9, 112.6], [25.5, 111.8]]],
    ['river', 2.8, [[29.8, 116.1], [28.7, 115.9], [27.1, 115.0]]],
    ['river', 1.6, [[22.3, 113.6], [23.1, 113.2], [23.5, 111.2], [23.4, 109.2], [23.8, 107.0]]],
    ['river', 2.4, [[26.5, 98.8], [23.8, 98.8], [20.5, 97.5], [16.5, 97.6]]],
    ['river', 1.6, [[52.8, 140.8], [48.5, 135.0], [47.8, 132.5], [50.2, 127.5], [53.2, 123.5]]],
    ['river', 2.0, [[47.8, 132.5], [45.8, 126.6], [45.2, 124.8], [46.5, 123.8]]],
    ['river', 2.2, [[39.9, 124.3], [40.8, 125.8], [41.5, 127.2], [42.0, 128.1]]],
    ['river', 1.6, [[10.0, 106.4], [11.6, 104.9], [14.5, 105.8], [18.0, 102.6], [21.5, 100.8], [25.2, 99.3]]],
    ['river', 1.8, [[13.5, 100.5], [14.4, 100.5], [15.7, 100.1], [17.5, 99.8]]],
    ['river', 1.8, [[16.5, 96.2], [18.8, 95.2], [21.9, 96.0], [24.2, 97.2]]],
    ['river', 1.6, [[22.0, 88.6], [24.2, 88.2], [25.4, 85.2], [25.4, 81.8], [27.5, 78.5]]],
    ['river', 6.5, [[35.75, 140.82], [35.95, 140.35], [36.15, 139.70], [36.45, 139.10]]],
    ['river', 6.5, [[37.92, 139.06], [37.45, 138.85], [36.85, 138.25], [36.25, 137.95]]],
    ['river', 7.0, [[35.05, 136.75], [35.42, 136.92], [35.85, 137.25]]],
    ['river', 7.0, [[43.25, 141.35], [43.55, 141.90], [43.82, 142.38]]],
    ['lake', 2.2, [[35.42, 136.18], [35.22, 136.24], [35.02, 135.96], [35.25, 135.94]]],
    ['lake', 7.5, [[36.12, 140.48], [35.98, 140.54], [35.95, 140.38], [36.08, 140.36]]],
    ['lake', 3.5, [[45.25, 132.55], [44.65, 132.65], [44.55, 132.05], [45.15, 132.00]]],
    ['lake', 2.0, [[29.4, 113.0], [29.0, 113.1], [28.9, 112.5], [29.3, 112.4]]],
    ['lake', 2.4, [[29.5, 116.3], [28.9, 116.4], [28.8, 115.9], [29.4, 115.9]]],
    ['lake', 3.2, [[31.4, 120.3], [31.0, 120.4], [30.9, 119.9], [31.3, 119.9]]],
    ['lake', 2.0, [[13.2, 103.8], [12.5, 104.4], [12.3, 104.1], [13.0, 103.5]]],
    ['river', 2.2, [[21.0, 107.5], [21.8, 105.8], [22.5, 104.5]]],
    ['river', 2.4, [[-3.5, 114.5], [-2.0, 114.8], [0.0, 114.2]]],
    ['river', 2.4, [[-0.5, 117.5], [0.5, 116.8], [1.5, 116.2]]],
    ['river', 2.6, [[-4.5, 136.5], [-5.5, 138.5], [-7.0, 139.5]]],
    ['river', 2.6, [[-3.8, 143.5], [-4.2, 141.5], [-4.8, 140.0]]],
    ['river', 2.8, [[-35.5, 139.0], [-34.5, 142.5], [-36.0, 146.5]]],
    ['river', 3.0, [[46.2, -123.9], [45.7, -121.5], [46.0, -119.0]]],
    ['river', 3.0, [[38.0, -122.0], [38.5, -121.5], [39.5, -121.8]]],
    ['river', 3.2, [[31.8, -114.8], [34.0, -114.5], [36.0, -114.0]]],
    ['river', 2.6, [[15.5, 94.5], [17.5, 94.8], [19.5, 95.2]]],
    ['river', 3.4, [[35.6, 139.9], [35.8, 139.5], [36.0, 139.2]]],
    ['river', 3.4, [[34.6, 135.5], [34.8, 135.8], [35.0, 136.0]]]
  ].map(([type, minScale, coords]) => ({ type, minScale, coords }));

  // 1935〜1937年時点の主要国境・国内勢力境界線
  const POLITICAL_BORDERS = [
    [2.5, [[42.4, 130.6], [42.0, 128.1], [41.4, 126.5], [40.5, 124.8], [39.9, 124.2]]],
    [2.5, [[42.4, 130.6], [44.8, 131.2], [45.2, 132.5], [47.8, 134.8], [48.5, 135.0], [47.8, 132.5], [50.2, 127.5], [53.2, 123.5], [49.8, 119.5], [49.5, 117.5]]],
    [3.0, [[40.2, 119.8], [41.2, 118.2], [42.2, 116.2], [43.5, 117.5], [45.0, 118.5], [46.5, 119.5], [47.8, 117.0], [49.5, 117.5]]],
    [3.2, [[37.8, 110.2], [37.6, 108.2], [36.2, 107.6], [35.2, 108.8], [35.6, 110.3]]],
    [3.2, [[21.5, 108.0], [22.8, 106.5], [22.5, 103.8], [21.5, 100.8], [20.5, 99.5], [18.5, 97.8], [15.5, 98.5], [11.0, 99.2], [6.5, 100.2], [6.0, 102.0]]],
    [3.5, [[28.0, 97.5], [26.5, 95.5], [24.0, 93.8], [21.5, 92.6], [20.2, 92.8]]],
    [3.5, [[1.8, 109.6], [1.2, 112.5], [2.5, 115.2], [4.2, 117.8]]]
  ].map(([minScale, coords]) => ({ minScale, coords }));

  // 地形質感: [kind, lat, lon, rLat, rLon, rotDeg] 山地=三角記号列、密林=濃緑斑点、砂漠=砂色+砂丘弧
  const TERRAIN_REGIONS = [
    ['mountain', 28.5, 84.0, 2.6, 9.0, -8], ['mountain', 35.5, 78.0, 2.2, 5.0, 18],
    ['mountain', 42.5, 80.0, 2.4, 6.0, 5], ['mountain', 48.5, 90.0, 2.6, 7.0, 0],
    ['mountain', 54.0, 128.0, 3.0, 10.0, -12], ['mountain', 43.5, 132.0, 2.4, 4.5, 35],
    ['mountain', 37.0, 138.0, 2.8, 3.2, 40], ['mountain', 34.2, 131.5, 1.2, 2.6, 20],
    ['mountain', 43.6, 142.6, 1.8, 2.2, 0], ['mountain', 23.6, 121.0, 1.7, 0.9, 8],
    ['mountain', 16.5, 121.2, 2.6, 1.1, 12], ['mountain', 7.8, 124.8, 1.9, 2.4, 0],
    ['mountain', -4.8, 140.5, 2.2, 8.5, -6], ['mountain', -7.2, 146.5, 1.7, 3.4, -18],
    ['mountain', -24.0, 149.5, 5.5, 2.6, 22], ['mountain', -33.5, 148.5, 3.2, 2.2, 28],
    ['mountain', 46.5, -121.8, 3.4, 2.0, 10], ['mountain', 39.5, -120.5, 3.6, 2.2, 14],
    ['mountain', 43.5, 102.5, 2.2, 5.5, 0], ['mountain', 26.5, 102.0, 2.8, 3.4, 24],
    ['mountain', 19.5, 98.8, 2.6, 2.2, 18], ['mountain', 4.5, 102.2, 2.6, 1.6, 32],
    ['mountain', -7.6, 110.5, 1.1, 4.2, 0], ['mountain', 0.8, 101.8, 3.4, 1.8, 38],
    ['jungle', 3.8, 102.0, 2.8, 1.7, 30], ['jungle', 0.5, 101.5, 3.6, 2.4, 38],
    ['jungle', 0.8, 114.0, 3.6, 4.6, 0], ['jungle', -3.2, 102.8, 2.2, 2.6, 34],
    ['jungle', 17.5, 96.5, 3.2, 2.6, 10], ['jungle', 15.5, 104.5, 3.4, 3.4, 0],
    ['jungle', 12.5, 122.3, 3.4, 2.6, 14], ['jungle', -5.2, 141.5, 2.6, 6.0, -8],
    ['jungle', -7.8, 156.5, 1.8, 3.4, -24], ['jungle', -5.8, 150.0, 1.4, 3.0, -14],
    ['jungle', -2.5, 120.5, 2.2, 2.6, 0], ['jungle', 24.5, 92.5, 2.2, 2.8, 0],
    ['desert', 42.5, 105.0, 3.2, 8.0, 0], ['desert', 41.0, 83.0, 2.4, 6.0, 0],
    ['desert', 27.0, 71.0, 2.6, 3.4, 0], ['desert', -24.5, 133.0, 3.8, 7.0, 0],
    ['desert', -28.5, 124.0, 2.8, 5.0, 0], ['desert', 34.5, -115.5, 2.2, 3.0, 0]
  ].map(([kind, lat, lon, rLat, rLon, rot]) => ({ kind, lat, lon, rLat, rLon, rot }));
  // 斑点・記号の決定論的配置（単位円内の固定点列。毎フレーム同じ絵になる）
  const TERRAIN_DOTS = Array.from({ length: 42 }, (_, i) => {
    const a = i * 2.399963, r = Math.sqrt((i + 0.5) / 42) * 0.92;
    return [Math.cos(a) * r, Math.sin(a) * r];
  });

  const LANDMASSES = LANDMASS_ROWS.map(([name, tier, coast, seed, rawCoords, spineCoords]) => {
    const exp = expandCoastPolygon(rawCoords, seed, coast);
    return { name, tier, coords: exp.coords, bbox: exp.bbox, spine: Array.isArray(spineCoords) ? spineCoords.map(([lat, lon]) => [lat, normalizeLon(lon)]) : null };
  });

  const GEO_LABELS = [
    ['NORTH PACIFIC OCEAN', 28.0, 178.0, 13, 'wide'], ['SOUTH PACIFIC OCEAN', -19.0, 176.0, 12, 'wide'], ['INDIAN OCEAN', -8.0, 86.0, 12, 'wide'],
    ['日本海', 39.2, 134.8, 10.5, 'medium'], ['東シナ海', 28.8, 124.8, 10.5, 'medium'], ['南シナ海', 15.5, 114.5, 11, 'medium'],
    ['フィリピン海', 18.5, 134.0, 11, 'medium'], ['珊瑚海', -16.5, 156.5, 10.5, 'medium'], ['ベンガル湾', 15.0, 88.5, 10.5, 'medium'],
    ['アラビア海', 14.5, 69.5, 10.5, 'medium'], ['ベーリング海', 55.8, 178.0, 10, 'medium'], ['オホーツク海', 52.0, 149.0, 10, 'detail'],
    ['黄海', 35.8, 123.5, 9.5, 'detail'], ['瀬戸内海', 34.2, 133.5, 9, 'detail'], ['東京湾', 35.42, 139.88, 8.5, 'detail'],
    ['伊勢湾', 34.72, 136.75, 8.5, 'detail'], ['豊後水道', 33.15, 132.15, 8.5, 'detail'], ['津軽海峡', 41.52, 140.65, 8.5, 'detail'],
    ['朝鮮海峡', 34.45, 129.65, 9, 'detail'], ['渤海湾', 38.85, 119.65, 9, 'detail'], ['ジャワ海', -5.4, 111.5, 9.5, 'detail'],
    ['バンダ海', -5.5, 127.0, 9.5, 'detail'], ['アラフラ海', -10.0, 136.5, 9.5, 'detail'], ['マリアナ海溝', 18.0, 147.8, 9, 'detail'], ['小笠原諸島', 26.8, 143.5, 9, 'detail'],
    ['満州', 45.5, 126.5, 11, 'region'], ['華北', 37.5, 115.0, 10.5, 'region'], ['華中', 31.5, 113.0, 10.5, 'region'],
    ['華南', 24.5, 110.0, 10.5, 'region'], ['朝鮮', 38.0, 127.8, 10, 'region'], ['台湾', 23.7, 121.0, 9.5, 'region'],
    ['仏領インドシナ', 16.5, 104.5, 10, 'region'], ['タイ', 15.0, 101.0, 10, 'region'], ['ビルマ', 21.5, 95.5, 10, 'region'],
    ['マレー', 4.5, 102.0, 10, 'region'], ['蘭領東インド', -1.0, 113.0, 10.5, 'region'], ['フィリピン', 12.5, 122.0, 10, 'region'],
    ['ニューギニア', -4.5, 141.0, 10, 'region'], ['オーストラリア', -25.0, 134.0, 11, 'region'], ['シベリア', 52.0, 128.0, 10.5, 'region'],
    ['モンゴル', 46.5, 105.0, 10.5, 'region'], ['チベット', 32.5, 88.0, 10, 'region'], ['インド', 22.0, 79.0, 11, 'region'],
    ['北海道', 43.6, 142.8, 9.5, 'region'], ['本州', 37.8, 138.8, 9.5, 'region'], ['九州', 32.8, 130.9, 9.5, 'region'],
    ['樺太', 50.0, 142.6, 9.5, 'region'], ['カロリン諸島', 7.5, 152.0, 9.5, 'region'], ['マーシャル諸島', 8.5, 167.0, 9.5, 'region'],
    ['ソロモン諸島', -8.5, 157.5, 9.5, 'region'], ['アリューシャン列島', 52.5, 178.0, 9.5, 'region'], ['ハワイ諸島', 20.5, -157.0, 10, 'region'],
    ['ソロモン海', -10.5, 154.5, 10, 'medium'], ['マリアナ諸島', 16.5, 146.5, 9.5, 'region'],
    ['ビスマルク海', -4.0, 148.5, 9.5, 'medium'], ['セレベス海', 3.5, 122.5, 9.5, 'medium'],
    ['スールー海', 8.5, 120.5, 9.5, 'medium'], ['アンダマン海', 10.5, 96.5, 9.5, 'medium'],
    ['タイ湾', 10.0, 101.5, 9.5, 'medium'], ['トンキン湾', 19.5, 107.5, 9, 'medium'],
    ['タスマン海', -39.0, 160.0, 10, 'medium'], ['チモール海', -11.5, 127.5, 9.5, 'medium'],
    ['沿海州', 45.0, 135.5, 9.5, 'region'], ['山東半島', 37.2, 121.5, 9, 'region'],
    ['遼東半島', 40.3, 122.3, 9, 'region'], ['海南島', 19.2, 109.7, 9, 'region'],
    ['ギルバート諸島', 1.5, 173.0, 9, 'region'], ['ビスマルク諸島', -5.5, 150.5, 9, 'region'],
    ['アドミラルティ諸島', -2.0, 147.0, 8.5, 'region'], ['ミッドウェー', 28.2, -177.4, 9, 'region'],
    ['台湾海峡', 24.5, 119.3, 9, 'strait'], ['マラッカ海峡', 3.2, 100.8, 9, 'strait'],
    ['ルソン海峡', 20.8, 121.3, 9, 'strait'], ['バシー海峡', 20.3, 121.8, 8.5, 'strait'],
    ['スンダ海峡', -6.0, 105.8, 8.5, 'strait'], ['ロンボク海峡', -8.7, 115.7, 8.5, 'strait'],
    ['マカッサル海峡', -1.5, 118.3, 8.5, 'strait'], ['モルッカ海峡', 0.5, 126.5, 8.5, 'strait'],
    ['スリガオ海峡', 10.0, 125.4, 8.5, 'strait'], ['サンベルナルジノ海峡', 12.6, 124.2, 8, 'strait'],
    ['レイテ湾', 10.9, 125.5, 9, 'strait'], ['鉄底海峡', -9.2, 159.9, 8.5, 'strait'],
    ['宗谷海峡', 45.7, 142.0, 8.5, 'strait'], ['間宮海峡', 52.0, 141.8, 8.5, 'strait'],
    ['対馬海峡', 34.6, 129.2, 8.5, 'strait'], ['関門海峡', 33.95, 130.95, 8, 'strait'],
    ['紀伊水道', 33.9, 134.9, 8.5, 'strait'], ['相模湾', 35.1, 139.4, 8.5, 'strait'],
    ['駿河湾', 34.7, 138.6, 8.5, 'strait'], ['鹿島灘', 36.2, 141.1, 8.5, 'strait'],
    ['三陸沖', 39.5, 142.6, 9, 'strait'], ['玄界灘', 33.9, 130.3, 8.5, 'strait'],
    ['千島列島', 50.0, 156.5, 9, 'region'], ['フィジー', -17.8, 178.0, 9, 'region'], ['サモア', -13.8, -171.8, 9, 'region'],
    ['ニューカレドニア', -21.5, 165.5, 9, 'region'], ['ニュージーランド', -41.0, 174.0, 9.5, 'region'], ['エリス諸島', -8.5, 179.2, 8.5, 'region'], ['バス海峡', -39.5, 146.5, 8.5, 'strait'],
    ['グレートバリアリーフ', -18.5, 148.0, 8.5, 'strait'], ['カリフォルニア湾', 27.5, -111.5, 9, 'strait'],
    ['アラスカ湾', 57.5, -148.0, 9.5, 'medium'], ['本土近海（太平洋岸）', 33.0, 141.5, 9, 'strait']
  ].map(([label, lat, lon, size, level]) => ({ label, lat, lon, size, level }));

  function resolveDiplomaticColor(owner, playerSide = 'JP', eraYear = 1935, eraMonth = 1) {
    const logi = global.SolomonLogistics;
    if (!owner || owner === 'NEUTRAL') return '#eab308';
    if (owner === playerSide) return '#3b82f6';
    if (logi?.isAlliedFaction?.(owner, playerSide)) return '#22c55e';
    if (logi?.areFactionsAtWar?.(owner, playerSide, eraYear, eraMonth)) return '#ef4444';
    return '#eab308';
  }

  const getMaxVisibleTier = (scale) => (scale < 3.2 ? 3 : scale < 10.5 ? 2 : 3);
  const tracePath = (ctx, pts, close = true) => { ctx.beginPath(); pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y))); if (close) ctx.closePath(); };

  function isStrategicFleetVisible(fleet, bases, fleets, playerSide, eraYear, eraMonth) {
    const logi = global.SolomonLogistics;
    if (!fleet) return false;
    const isFriendly = (own) => own === playerSide || Boolean(logi?.isAlliedFaction?.(own, playerSide));
    if (isFriendly(fleet.owner)) return true;
    const isWar = Boolean(logi?.areFactionsAtWar?.(fleet.owner, playerSide, eraYear, eraMonth));
    const baseBonus = isWar ? 130 : 90, fleetRange = isWar ? 360 : 280;
    return (bases || []).some((b) => isFriendly(b.owner) && logi.calcNauticalMiles(b.lat, b.lon, fleet.lat, fleet.lon) <= Math.max(260, (b.airbaseLv || 1) * baseBonus))
      || (fleets || []).some((f) => isFriendly(f.owner) && (f.ships || []).some((sh) => !sh.sunk) && logi.calcNauticalMiles(f.lat, f.lon, fleet.lat, fleet.lon) <= fleetRange);
  }

  function reconQuality(fleet, bases, fleets, playerSide, eraYear, eraMonth) {
    const logi = global.SolomonLogistics;
    const isFriendly = (own) => own === playerSide || Boolean(logi?.isAlliedFaction?.(own, playerSide));
    if (isFriendly(fleet.owner)) return 3;
    const isWar = Boolean(logi?.areFactionsAtWar?.(fleet.owner, playerSide, eraYear, eraMonth));
    const baseBonus = isWar ? 130 : 90, fleetRange = isWar ? 360 : 280;
    let best = 99;
    (bases || []).forEach((b) => { if (isFriendly(b.owner)) best = Math.min(best, logi.calcNauticalMiles(b.lat, b.lon, fleet.lat, fleet.lon) / Math.max(260, (b.airbaseLv || 1) * baseBonus)); });
    (fleets || []).forEach((f) => { if (isFriendly(f.owner) && (f.ships || []).some((sh) => !sh.sunk)) best = Math.min(best, logi.calcNauticalMiles(f.lat, f.lon, fleet.lat, fleet.lon) / fleetRange); });
    return best <= 0.45 ? 3 : best <= 0.75 ? 2 : best <= 1 ? 1 : 0;
  }

  function computeFleetScreenNodes(fleets, w, h, posFn) {
    const nodes = fleets.map((f) => { const fp = posFn ? posFn(f) : f; const p = geoToPixel(fp.lat, fp.lon, w, h); return { fleet: f, baseX: p.x, baseY: p.y, x: p.x, y: p.y }; });
    const used = new Array(nodes.length).fill(false);
    for (let i = 0; i < nodes.length; i++) {
      if (used[i]) continue;
      const group = [nodes[i]];
      used[i] = true;
      for (let j = i + 1; j < nodes.length; j++) {
        if (!used[j] && Math.hypot(nodes[j].baseX - nodes[i].baseX, nodes[j].baseY - nodes[i].baseY) < 26) { group.push(nodes[j]); used[j] = true; }
      }
      if (group.length === 1) { group[0].x += 12; group[0].y += 10; }
      else {
        const radius = Math.min(34, 17 + group.length * 2.5);
        group.forEach((nd, k) => { const a = -Math.PI * 0.25 + (k * Math.PI * 2) / group.length; nd.x = nd.baseX + Math.cos(a) * radius; nd.y = nd.baseY + Math.sin(a) * radius; });
      }
    }
    return nodes;
  }

  const LABEL_BOUNDS = { left: 18, right: 12, top: 14, bottom: 18, cornerRight: 52, cornerBottom: 135 };
  const tryPlaceLabel = (ctx, text, x, y, font, w, h, occupied, boxH = 12, padX = 2, topOff = 9) =>
    window.SolomonMapHelpers.tryPlaceLabel(ctx, text, x, y, font, w, h, occupied, boxH, padX, topOff, LABEL_BOUNDS);
  const drawPillBadge = (ctx, text, x, y, font, bg, textColor, borderColor, w, h, occupied, boxH = 13, hitTarget = null) =>
    window.SolomonMapHelpers.drawPillBadge(ctx, text, x, y, font, bg, textColor, borderColor, w, h, occupied, boxH, LABEL_BOUNDS,
      hitTarget ? (rect) => lastHitRects.push({ rect, type: hitTarget.type, item: hitTarget.item }) : null);

  function drawHexagon(ctx, cx, cy, r) {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i - Math.PI / 6;
      const px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function drawBadgeDot(ctx, cx, cy, r, fill, text = '') {
    ctx.fillStyle = fill;
    ctx.strokeStyle = '#040b12';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (text) {
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 7.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(text, cx, cy + 2.6);
      ctx.textAlign = 'left';
    }
  }

  function drawCompassRose(ctx, x, y, r) {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = 'rgba(110, 175, 225, 0.24)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
    ctx.stroke();

    for (let i = 0; i < 16; i++) {
      const a = (Math.PI / 8) * i;
      const inner = i % 4 === 0 ? r * 0.55 : i % 2 === 0 ? r * 0.75 : r * 0.86;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(125, 211, 252, 0.34)';
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.12);
    ctx.lineTo(3.2, -r * 0.35);
    ctx.lineTo(0, -r * 0.45);
    ctx.lineTo(-3.2, -r * 0.35);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(155, 214, 255, 0.58)';
    ctx.font = 'bold 8.5px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('N', 0, -r * 1.22);
    ctx.restore();
  }

  // 拠点ラベル優先度: 選択中・主要拠点・自軍・交戦中・規模の大きい拠点を先に描いて場所を確保する
  function baseLabelPriority(b, playerSide, selId, dockedBaseId) {
    let p = (4 - Math.min(3, b.tier || 2)) * 30;
    if (b.id === selId || b.id === dockedBaseId) p += 200;
    if (b.owner === playerSide) p += 18;
    if (b.groundBattle?.active) p += 60;
    p += Math.min(14, (b.portLv || 0) * 1.6 + (b.airbaseLv || 0) * 1.4);
    p += Math.min(10, Math.log10(Math.max(1, b.population || 0)) * 1.6);
    if (b.isDockyard) p += 6;
    return p;
  }

  // 拠点マーカーの画面配置: 広域ではクラスタ化、通常倍率では近接マーカー（京浜・横須賀等）を
  // 引き出し線つきで散らして重なりを解消する。描画と当たり判定で共用する。
  function computeBaseScreenNodes(bases, w, h, opts = {}) {
    const s = view.scale;
    const items = (bases || []).map((b) => {
      const pos = geoToPixel(b.lat, b.lon, w, h);
      return { base: b, baseX: pos.x, baseY: pos.y, x: pos.x, y: pos.y, cluster: null,
        priority: baseLabelPriority(b, opts.playerSide, opts.selId, opts.dockedBaseId) };
    }).filter((n) => n.baseX > -40 && n.baseX < w + 40 && n.baseY > -40 && n.baseY < h + 40);
    items.sort((a, b) => b.priority - a.priority);
    const used = new Array(items.length).fill(false), nodes = [];
    const groupRadius = s < 3.2 ? 44 : 21;
    for (let i = 0; i < items.length; i++) {
      if (used[i]) continue;
      const group = [items[i]]; used[i] = true;
      for (let j = i + 1; j < items.length; j++) {
        if (!used[j] && Math.hypot(items[j].baseX - items[i].baseX, items[j].baseY - items[i].baseY) < groupRadius) {
          group.push(items[j]); used[j] = true;
        }
      }
      if (s < 3.2 && group.length > 1) {
        const cx = group.reduce((a, n) => a + n.baseX, 0) / group.length;
        const cy = group.reduce((a, n) => a + n.baseY, 0) / group.length;
        nodes.push({ ...group[0], x: cx, y: cy, cluster: group.map((n) => n.base) });
      } else if (group.length > 1) {
        const cx = group.reduce((a, n) => a + n.baseX, 0) / group.length;
        const cy = group.reduce((a, n) => a + n.baseY, 0) / group.length;
        const scatterR = Math.min(30, 11 + group.length * 2.2); // 個数が多いほど円を広げてマーカー重なりを防ぐ
        // 真位置の方位順に並べて等間隔配置し、地理関係（神戸は大阪の西・京都は北東等）を逆転させない
        const byAzimuth = [...group].sort((a, b) => Math.atan2(a.baseY - cy, a.baseX - cx) - Math.atan2(b.baseY - cy, b.baseX - cx));
        const startAngle = Math.atan2(byAzimuth[0].baseY - cy, byAzimuth[0].baseX - cx);
        byAzimuth.forEach((n, k) => {
          const a = startAngle + (k * Math.PI * 2) / group.length;
          n.x = cx + Math.cos(a) * scatterR; n.y = cy + Math.sin(a) * scatterR * 0.86;
        });
        group.forEach((n) => nodes.push(n));
      } else nodes.push(group[0]);
    }
    return nodes.sort((a, b) => b.priority - a.priority);
  }

  const TERRAIN_GLYPH = { mountain: '山', jungle: '林', river: '川', urban: '市', island: '島', plain: '' };
  const BRANCH_GLYPH = { infantry: '歩', artillery: '砲', armor: '機', engineer: '工', recon: '偵', signals: '通', medical: '衛', security: '治', logistics: '輜', coastalArtillery: '沿', antiAir: '空' };

  function drawStrategicMap(ctx, w, h, state) {
    if (!view.initialized) resetView(w, h);
    const logi = global.SolomonLogistics, world = global.SolomonStrategicWorld;
    const bases = state?.bases || [], allFleets = state?.fleets || [], zones = world?.STRATEGIC_SEA_ZONES || [];
    const railways = global.SolomonHistorical?.allRailwayDefs?.(state) || world?.STRATEGIC_RAILWAYS || [], autoConvoys = state?.autoConvoys || [], landConvoys = state?.landConvoys || [];
    const aidRoutes = state?.aidRoutes || {}, aidDefs = world?.AID_CHIANG_ROUTES || [];
    const playerSide = state?.playerSide || 'JP', eraYear = state?.eraYear || 1935, eraMonth = state?.eraMonth || 1;
    const selType = state?.selectedType || 'base', selId = state?.selectedId || null, s = view.scale;

    const visibleFleets = allFleets.filter((f) => isStrategicFleetVisible(f, bases, allFleets, playerSide, eraYear, eraMonth) && (f.ships || []).some((sh) => !sh.sunk));
    const seaFleets = visibleFleets.filter((f) => !f.dockedBaseId);
    const curTurn = state?.currentTurn || 1;
    visibleFleets.forEach((f) => {
      if (f.owner !== playerSide && !logi?.isAlliedFaction?.(f.owner, playerSide) && !f.dockedBaseId) {
        lastContacts.set(f.id, { lat: f.lat, lon: f.lon, turn: curTurn, short: f.short, owner: f.owner });
      }
    });
    const dockedCountByBase = new Map();
    visibleFleets.forEach((f) => { if (f.dockedBaseId) dockedCountByBase.set(f.dockedBaseId, (dockedCountByBase.get(f.dockedBaseId) || 0) + 1); });

    const maxVisibleTier = getMaxVisibleTier(s), occupied = [], deferredLabels = []; // 天候・援蒋・海域名は拠点/艦隊ラベルの後に配置し、選択中拠点を塞がない
    const anim = state?.anim || null;
    const animT = anim ? Math.max(0, Math.min(1, (Date.now() - anim.t0) / (anim.duration || 900))) : 1;
    const animEase = 1 - Math.pow(1 - animT, 3);
    const animPos = (f) => {
      const from = anim?.from?.[f.id];
      if (!from || animT >= 1) return { lat: f.lat, lon: f.lon };
      let dLon = f.lon - from[1]; if (dLon > 180) dLon -= 360; if (dLon < -180) dLon += 360;
      return { lat: from[0] + (f.lat - from[0]) * animEase, lon: from[1] + dLon * animEase };
    };
    lastHitRects = [];
    ctx.clearRect(0, 0, w, h);

    // 1. 海底地形
    ctx.save(); ctx.lineJoin = 'round';
    BATHYMETRY.forEach((f) => {
      const pts = f.coords.map(([lat, lon]) => geoToPixel(lat, lon, w, h));
      tracePath(ctx, pts);
      const tr = f.type === 'trench';
      ctx.fillStyle = tr ? 'rgba(2,7,16,0.62)' : 'rgba(20,148,178,0.13)'; ctx.fill();
      ctx.strokeStyle = tr ? 'rgba(28,76,124,0.32)' : 'rgba(45,212,191,0.22)'; ctx.lineWidth = tr ? 1.0 : 0.85;
      if (tr) ctx.setLineDash([4, 4]); ctx.stroke(); if (tr) ctx.setLineDash([]);
    });
    ctx.restore();

    // 2. 経緯度グリッド
    ctx.save(); ctx.strokeStyle = 'rgba(34,84,128,0.22)'; ctx.lineWidth = 1; ctx.fillStyle = 'rgba(130,182,224,0.58)'; ctx.font = '9px monospace';
    const latStep = s >= 16.0 ? 1 : s >= 7.5 ? 2 : s >= 2.1 ? 5 : s >= 1.2 ? 10 : 15;
    for (let lat = -36; lat <= 56; lat += latStep) {
      const pL = geoToPixel(lat, 66, w, h), pR = geoToPixel(lat, -114, w, h);
      ctx.beginPath(); ctx.moveTo(pL.x, pL.y); ctx.lineTo(pR.x, pR.y); ctx.stroke();
      if (pL.y > 16 && pL.y < h - 18) ctx.fillText(lat === 0 ? '0°' : lat > 0 ? `${lat}°N` : `${Math.abs(lat)}°S`, 5, pL.y - 2);
    }
    const lonStep = s >= 16.0 ? 2 : s >= 7.5 ? 5 : s >= 2.1 ? 10 : s >= 1.2 ? 15 : 30;
    for (let nLon = 70; nLon <= 245; nLon += lonStep) {
      const disp = nLon > 180 ? nLon - 360 : nLon, pT = geoToPixel(58, disp, w, h), pB = geoToPixel(-38, disp, w, h);
      ctx.beginPath(); ctx.moveTo(pT.x, pT.y); ctx.lineTo(pB.x, pB.y); ctx.stroke();
      if (pB.x > 24 && pB.x < w - 55) ctx.fillText(disp === 180 ? '180°' : disp > 0 ? `${disp}°E` : `${Math.abs(disp)}°W`, pB.x - 14, h - 8);
    }
    ctx.restore();

    // 3. 大陸・島嶼ポリゴン＆山脈陰影
    const stride = s >= 6.0 ? 1 : s >= 2.2 ? 2 : 3;
    // 3.0 実海岸線（Natural Earth 50m簡略化）。ある場合は陸地の塗り・輪郭はこちらを使う
    const coast = global.SolomonCoastline;
    if (Array.isArray(coast) && coast.length) {
      ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      const cStride = s >= 3.0 ? 1 : s >= 1.6 ? 2 : 3;
      coast.forEach((ring) => {
        ctx.beginPath();
        let started = false;
        for (let i = 0; i + 1 < ring.length; i += 2 * cStride) {
          const p = geoToPixel(ring[i], ring[i + 1] > 180 ? ring[i + 1] - 360 : ring[i + 1], w, h);
          if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
        }
        ctx.closePath();
        ctx.strokeStyle = 'rgba(45,160,190,0.10)'; ctx.lineWidth = Math.max(4, Math.min(14, 3.2 * Math.sqrt(s))); ctx.stroke();
        ctx.strokeStyle = 'rgba(45,190,170,0.16)'; ctx.lineWidth = Math.max(2, Math.min(7, 1.6 * Math.sqrt(s))); ctx.stroke();
        ctx.fillStyle = '#10281f'; ctx.fill();
        ctx.strokeStyle = 'rgba(94,205,164,0.9)'; ctx.lineWidth = 1.1; ctx.stroke();
      });
      ctx.restore();
    }
    LANDMASSES.forEach((lm) => {
      if (lm.bbox && isBoxOffscreen(geoToPixel(lm.bbox.maxLat + 1, lm.bbox.minLon - 1, w, h), geoToPixel(lm.bbox.minLat - 1, lm.bbox.maxLon + 1, w, h), w, h)) return;
      const pts = [];
      for (let i = 0; i < lm.coords.length; i += stride) pts.push(geoToPixel(lm.coords[i][0], lm.coords[i][1], w, h));
      if (pts.length < 3) return;

      ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      if (!coast) {
        tracePath(ctx, pts);
        ctx.strokeStyle = 'rgba(14,165,233,0.12)'; ctx.lineWidth = Math.max(3.0, Math.min(18, 4.4 * Math.sqrt(s))); ctx.stroke();
        ctx.strokeStyle = 'rgba(45,212,191,0.26)'; ctx.lineWidth = Math.max(1.3, Math.min(8, 2.0 * Math.sqrt(s))); ctx.stroke();
        ctx.fillStyle = '#0e241d'; ctx.fill();
      }

      if (s >= 1.8 || (lm.spine && s >= 0.85)) {
        ctx.save(); ctx.clip();
        if (s >= 1.8 && !coast) {
          tracePath(ctx, pts);
          ctx.strokeStyle = 'rgba(72,168,134,0.18)'; ctx.lineWidth = Math.min(22, 4.8 * Math.sqrt(s)); ctx.stroke();
          if (s >= 8.0) {
            tracePath(ctx, pts);
            ctx.strokeStyle = 'rgba(20,52,40,0.42)'; ctx.lineWidth = Math.min(10, 2.2 * Math.sqrt(s)); ctx.stroke();
          }
        }
        if (lm.spine && s >= 0.85) {
          const sPts = lm.spine.map(([lat, lon]) => geoToPixel(lat, lon, w, h)), baseW = (lm.tier === 'major' ? 14 : 7.5) * Math.sqrt(s);
          [[1.55, 'rgba(20,50,39,0.34)'], [0.88, 'rgba(34,72,55,0.30)'], [0.38, 'rgba(54,102,79,0.26)'], [0.14, 'rgba(92,148,118,0.22)']].forEach(([mul, col]) => {
            tracePath(ctx, sPts, false); ctx.strokeStyle = col; ctx.lineWidth = Math.max(1.5, baseW * mul); ctx.stroke();
          });
        }
        if (lm.name === 'ユーラシア大陸' && s >= 2.2) {
          const mW = 9.5 * Math.sqrt(s);
          CHINA_MOUNTAIN_SPINES.forEach((chain) => {
            const cPts = chain.map(([lat, lon]) => geoToPixel(lat, lon, w, h));
            [[1.35, 'rgba(22,54,42,0.30)'], [0.55, 'rgba(58,108,84,0.24)']].forEach(([mul, col]) => {
              tracePath(ctx, cPts, false); ctx.strokeStyle = col; ctx.lineWidth = Math.max(1.4, mW * mul); ctx.stroke();
            });
          });
        }
        ctx.restore();
      }
      if (!coast) { tracePath(ctx, pts); ctx.strokeStyle = lm.tier === 'major' ? '#52bd97' : '#3d8c72'; ctx.lineWidth = lm.tier === 'major' ? 1.35 : 1.05; ctx.stroke(); }
      ctx.restore();
    });

    // 3.1 地形質感（山地=三角記号、密林=濃緑斑点、砂漠=砂色。陸戦地形の読み取り用）
    // 実海岸線でクリップし、海上に山・密林記号が出ないようにする（Path2Dはビュー単位でキャッシュ）
    if (s >= 1.5) {
      ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      if (Array.isArray(coast) && coast.length && typeof global.Path2D !== 'undefined') {
        const sig = [w, h, s, view.offsetX, view.offsetY].join('|');
        if (landClipCache.sig !== sig) {
          const path = new global.Path2D(), cStride2 = s >= 3.0 ? 1 : s >= 1.6 ? 2 : 3;
          coast.forEach((ring) => {
            let started = false;
            for (let i = 0; i + 1 < ring.length; i += 2 * cStride2) {
              const p = geoToPixel(ring[i], ring[i + 1] > 180 ? ring[i + 1] - 360 : ring[i + 1], w, h);
              if (!started) { path.moveTo(p.x, p.y); started = true; } else path.lineTo(p.x, p.y);
            }
            path.closePath();
          });
          landClipCache = { sig, path };
        }
        ctx.clip(landClipCache.path);
      }
      const ppdT = getPpd(w, h) * s;
      TERRAIN_REGIONS.forEach((tr) => {
        const c = geoToPixel(tr.lat, tr.lon, w, h);
        const rx = tr.rLon * COS_REF * ppdT, ry = tr.rLat * ppdT;
        const rot = (tr.rot || 0) * Math.PI / 180, cosR = Math.cos(rot), sinR = Math.sin(rot);
        const extX = Math.hypot(rx * cosR, ry * sinR), extY = Math.hypot(rx * sinR, ry * cosR); // 回転後の実extentでカリング
        if (c.x + extX < -20 || c.x - extX > w + 20 || c.y + extY < -20 || c.y - extY > h + 20) return;
        const pt = (u, v) => ({ x: c.x + (u * rx) * cosR - (v * ry) * sinR, y: c.y + (u * rx) * sinR + (v * ry) * cosR });
        if (tr.kind === 'desert') {
          ctx.beginPath(); ctx.ellipse(c.x, c.y, rx, ry, rot, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(196,154,82,0.16)'; ctx.fill();
          if (s >= 3) {
            ctx.strokeStyle = 'rgba(214,178,106,0.30)'; ctx.lineWidth = 1;
            TERRAIN_DOTS.forEach(([u, v], i) => {
              if (i % 3) return;
              const q = pt(u, v), d = Math.min(9, Math.max(3, rx * 0.06));
              ctx.beginPath(); ctx.arc(q.x, q.y, d, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
            });
          }
        } else if (tr.kind === 'jungle') {
          ctx.beginPath(); ctx.ellipse(c.x, c.y, rx, ry, rot, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(18,84,46,0.20)'; ctx.fill();
          if (s >= 2.6) {
            ctx.fillStyle = 'rgba(34,140,74,0.38)';
            const dotR = Math.max(1.1, Math.min(3.2, ppdT * 0.055));
            TERRAIN_DOTS.forEach(([u, v]) => { const q = pt(u, v); ctx.beginPath(); ctx.arc(q.x, q.y, dotR, 0, Math.PI * 2); ctx.fill(); });
          }
        } else { // mountain
          ctx.beginPath(); ctx.ellipse(c.x, c.y, rx, ry, rot, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(120,96,64,0.13)'; ctx.fill();
          if (s >= 2.2) {
            const mh = Math.max(3.5, Math.min(9, ppdT * 0.16));
            ctx.strokeStyle = 'rgba(196,164,110,0.55)'; ctx.lineWidth = 1.1;
            TERRAIN_DOTS.forEach(([u, v], i) => {
              if (i % 2) return;
              const q = pt(u, v);
              ctx.beginPath();
              ctx.moveTo(q.x - mh * 0.62, q.y + mh * 0.45);
              ctx.lineTo(q.x, q.y - mh * 0.55);
              ctx.lineTo(q.x + mh * 0.62, q.y + mh * 0.45);
              ctx.stroke();
            });
          }
        }
      });
      ctx.restore();
    }

    // 内陸水系
    ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    INLAND_WATERWAYS.forEach((iw) => {
      if (s < iw.minScale) return;
      const pts = iw.coords.map(([lat, lon]) => geoToPixel(lat, lon, w, h));
      tracePath(ctx, pts, iw.type === 'lake');
      if (iw.type === 'lake') { ctx.fillStyle = 'rgba(18,86,132,0.75)'; ctx.fill(); ctx.strokeStyle = 'rgba(56,189,248,0.50)'; ctx.lineWidth = 0.9; }
      else { ctx.strokeStyle = 'rgba(42,148,208,0.46)'; ctx.lineWidth = Math.max(1.0, Math.min(2.8, 0.72 * Math.sqrt(s))); }
      ctx.stroke();
    });
    ctx.restore();

    // 3.2. 国境線・行政境界線
    ctx.save();
    POLITICAL_BORDERS.forEach((pb) => {
      if (s < pb.minScale) return;
      const pts = pb.coords.map(([lat, lon]) => geoToPixel(lat, lon, w, h));
      tracePath(ctx, pts, false);
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.34)';
      ctx.lineWidth = s >= 12.0 ? 1.5 : 1.1;
      ctx.setLineDash([5, 3, 1.5, 3]);
      ctx.stroke();
    });
    ctx.setLineDash([]);
    ctx.restore();

    // 3.4 季節天候（台風・モンスーン等の海域表示。影響は索敵・航空・上陸へ小さく接続済み）
    {
      const wxZones = global.SolomonWeather?.getSeasonalZones?.(eraMonth) || [];
      if (wxZones.length) {
        ctx.save(); ctx.lineJoin = 'round';
        const ppdW = getPpd(w, h) * s;
        wxZones.forEach((z) => {
          const c = geoToPixel(z.lat, z.lon, w, h);
          // 実影響は強度0.08未満で好天扱いになるため、表示楕円も影響範囲まで縮める
          const shrink = Math.sqrt(Math.max(0.2, 1 - 0.08 / Math.max(0.09, z.intensity)));
          const rx = z.rLon * COS_REF * ppdW * shrink, ry = z.rLat * ppdW * shrink;
          if (c.x + rx < -20 || c.x - rx > w + 20 || c.y + ry < -20 || c.y - ry > h + 20) return;
          const a = 0.05 + 0.10 * z.intensity;
          const col = z.kind === 'typhoon' ? '168,130,255' : z.kind === 'monsoon' ? '56,189,248' : z.kind === 'storm' ? '148,180,220' : '110,200,160';
          ctx.beginPath(); ctx.ellipse(c.x, c.y, rx, ry, 0, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${col},${a.toFixed(3)})`; ctx.fill();
          ctx.strokeStyle = `rgba(${col},${(0.25 + 0.35 * z.intensity).toFixed(3)})`;
          ctx.lineWidth = 1.1; ctx.setLineDash([7, 5]); ctx.stroke(); ctx.setLineDash([]);
          if (z.kind === 'typhoon' && s >= 2.2) {
            // 渦巻き記号
            ctx.strokeStyle = `rgba(${col},0.65)`; ctx.lineWidth = 1.5;
            ctx.beginPath();
            for (let t = 0; t <= Math.PI * 4.2; t += 0.35) {
              const rr = 2 + t * 2.1, px = c.x + Math.cos(t) * rr, py = c.y + Math.sin(t) * rr * 0.72;
              if (t === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
            }
            ctx.stroke();
          }
          if (s >= 2.2 && s < 17) {
            const label = z.kind === 'typhoon' ? '台風シーズン' : z.label.split('（')[0];
            deferredLabels.push(() => {
              ctx.font = 'bold 8.5px sans-serif';
              const tw = ctx.measureText(label).width;
              if (tryPlaceLabel(ctx, label, c.x - tw / 2, c.y + ry * 0.55, 'bold 8.5px sans-serif', w, h, occupied, 11, 2, 8)) {
                ctx.fillStyle = `rgba(${col},0.92)`; ctx.fillText(label, c.x - tw / 2, c.y + ry * 0.55);
              }
            });
          }
        });
        ctx.restore();
      }
    }

    // 3.5 情報レイヤー（勢力圏・航空行動半径）
    const layers = state?.mapLayers || {};
    const pxPerNmLayer = (getPpd(w, h) / 60) * s;
    if (layers.control) {
      ctx.save();
      bases.forEach((b) => {
        if (!b.owner || b.owner === 'NEUTRAL') return;
        const p = geoToPixel(b.lat, b.lon, w, h);
        const rNm = b.tier === 1 ? 420 : b.tier === 2 ? 300 : 200;
        const col = resolveDiplomaticColor(b.owner, playerSide, eraYear, eraMonth);
        ctx.beginPath(); ctx.arc(p.x, p.y, rNm * pxPerNmLayer, 0, Math.PI * 2);
        ctx.fillStyle = col + '22'; ctx.fill();
        ctx.strokeStyle = col + '55'; ctx.lineWidth = 1; ctx.stroke();
      });
      ctx.restore();
    }
    if (layers.airRange) {
      const airTypes = global.SolomonAircraft?.AIRCRAFT_TYPES || {};
      ctx.save();
      bases.forEach((b) => {
        if (b.owner !== playerSide || !b.airUnits) return;
        let maxRange = 0;
        Object.entries(b.airUnits).forEach(([k, n]) => { if (n > 0) maxRange = Math.max(maxRange, airTypes[k]?.rangeNm || 0); });
        if (!maxRange) return;
        const p = geoToPixel(b.lat, b.lon, w, h);
        ctx.beginPath(); ctx.arc(p.x, p.y, (maxRange / 2) * pxPerNmLayer, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(125,211,252,0.55)'; ctx.lineWidth = 1.2; ctx.setLineDash([6, 4]); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(125,211,252,0.05)'; ctx.fill();
      });
      ctx.restore();
    }

    if (layers.seaControl) {
      ctx.save();
      zones.forEach((z) => {
        const p = geoToPixel(z.lat, z.lon, w, h);
        const r = Math.max(14, z.radiusNm * pxPerNmLayer);
        if (p.x + r < -30 || p.x - r > w + 30 || p.y + r < -30 || p.y - r > h + 30) return;
        let friend = 0, enemy = 0;
        seaFleets.filter((f) => f.strategicZoneId === z.id).forEach((f) => {
          const power = (f.ships || []).filter((sh) => !sh.sunk).length;
          if (f.owner === playerSide || logi?.isAlliedFaction?.(f.owner, playerSide)) friend += power;
          else if (logi?.areFactionsAtWar?.(f.owner, playerSide, eraYear, eraMonth)) enemy += power;
        });
        bases.filter((b) => b.zoneId === z.id && (b.airbaseLv || 0) > 0).forEach((b) => {
          if (b.owner === playerSide || logi?.isAlliedFaction?.(b.owner, playerSide)) friend += (b.airbaseLv || 0) * 1.5;
          else if (logi?.areFactionsAtWar?.(b.owner, playerSide, eraYear, eraMonth)) enemy += (b.airbaseLv || 0) * 1.5;
        });
        if (!friend && !enemy) return;
        const ratio = friend / Math.max(1, friend + enemy);
        const col = ratio >= 0.65 ? 'rgba(59,130,246,' : ratio <= 0.35 ? 'rgba(239,68,68,' : 'rgba(245,158,11,';
        const alpha = 0.08 + Math.abs(ratio - 0.5) * 0.35;
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fillStyle = col + alpha.toFixed(2) + ')'; ctx.fill();
        ctx.strokeStyle = col + '0.55)'; ctx.lineWidth = 1.1; ctx.setLineDash([7, 4]); ctx.stroke(); ctx.setLineDash([]);
        if (s >= 4) {
          const label = ratio >= 0.65 ? '制海優勢' : ratio <= 0.35 ? '敵優勢' : '拮抗';
          ctx.font = 'bold 8.5px sans-serif'; ctx.fillStyle = col + '0.95)';
          ctx.fillText(label, p.x - ctx.measureText(label).width / 2, p.y - r + 12);
        }
      });
      ctx.restore();
    }

    if (layers.recon) {
      ctx.save();
      const anyWar = bases.some((b) => logi?.areFactionsAtWar?.(b.owner, playerSide, eraYear, eraMonth));
      const baseBonus = anyWar ? 130 : 90, fleetRange = anyWar ? 360 : 280; // 可視判定（isStrategicFleetVisible）と同半径で描く
      bases.forEach((b) => {
        if (!(b.owner === playerSide || logi?.isAlliedFaction?.(b.owner, playerSide))) return;
        const p = geoToPixel(b.lat, b.lon, w, h);
        const rNm = Math.max(260, (b.airbaseLv || 1) * baseBonus);
        ctx.beginPath(); ctx.arc(p.x, p.y, rNm * pxPerNmLayer, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(250,204,21,0.045)'; ctx.fill();
        ctx.strokeStyle = 'rgba(250,204,21,0.35)'; ctx.lineWidth = 1; ctx.setLineDash([2, 5]); ctx.stroke(); ctx.setLineDash([]);
      });
      seaFleets.filter((f) => f.owner === playerSide || logi?.isAlliedFaction?.(f.owner, playerSide)).forEach((f) => {
        const p = geoToPixel(f.lat, f.lon, w, h);
        ctx.beginPath(); ctx.arc(p.x, p.y, fleetRange * pxPerNmLayer, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(250,204,21,0.28)'; ctx.lineWidth = 1; ctx.setLineDash([2, 5]); ctx.stroke(); ctx.setLineDash([]);
      });
      ctx.restore();
    }


    // 3.5b 索敵・対潜哨戒の扇形表示（常設命令の設定扇形＋出撃中索敵隊の扇形）
    // 常時は薄く、索敵/航空レイヤーON時と選択中は濃く表示する
    {
      const destPoint = (lat, lon, bearingDeg, rangeNm) => {
        const rad = bearingDeg * Math.PI / 180, dLat = rangeNm / 60 * Math.cos(rad);
        const dLon = rangeNm / 60 * Math.sin(rad) / Math.max(0.35, Math.cos(lat * Math.PI / 180));
        return { lat: lat + dLat, lon: lon + dLon };
      };
      const drawSectorFan = (lat, lon, bearingDeg, spreadDeg, rangeNm, rgb, strength, label) => {
        if (!Number.isFinite(bearingDeg) || !(rangeNm > 0)) return;
        const spread = Math.max(0, Math.min(180, Number.isFinite(spreadDeg) ? spreadDeg : 60)); // 0°は単線として描く
        const origin = geoToPixel(lat, lon, w, h);
        const steps = 24, pts = [origin];
        for (let i = 0; i <= steps; i++) {
          const b = bearingDeg - spread / 2 + spread * i / steps;
          const d = destPoint(lat, lon, b, rangeNm);
          pts.push(geoToPixel(d.lat, d.lon, w, h));
        }
        if (pts.every((p) => p.x < -40 || p.x > w + 40 || p.y < -40 || p.y > h + 40)) return;
        ctx.save();
        ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
        pts.slice(1).forEach((p) => ctx.lineTo(p.x, p.y));
        ctx.closePath();
        ctx.fillStyle = `rgba(${rgb},${(0.05 + 0.10 * strength).toFixed(3)})`; ctx.fill();
        ctx.strokeStyle = `rgba(${rgb},${(0.28 + 0.45 * strength).toFixed(3)})`;
        ctx.lineWidth = 1 + strength; ctx.setLineDash([5, 4]); ctx.stroke(); ctx.setLineDash([]);
        // 中心線矢印
        const cd = destPoint(lat, lon, bearingDeg, rangeNm), cp = geoToPixel(cd.lat, cd.lon, w, h);
        ctx.strokeStyle = `rgba(${rgb},${(0.45 + 0.45 * strength).toFixed(3)})`; ctx.lineWidth = 1.4 + strength;
        ctx.beginPath(); ctx.moveTo(origin.x, origin.y); ctx.lineTo(cp.x, cp.y); ctx.stroke();
        const ang = Math.atan2(cp.y - origin.y, cp.x - origin.x);
        ctx.fillStyle = `rgba(${rgb},${(0.6 + 0.4 * strength).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(cp.x, cp.y);
        ctx.lineTo(cp.x - Math.cos(ang - 0.42) * 10, cp.y - Math.sin(ang - 0.42) * 10);
        ctx.lineTo(cp.x - Math.cos(ang + 0.42) * 10, cp.y - Math.sin(ang + 0.42) * 10);
        ctx.closePath(); ctx.fill();
        if (label && strength > 0) {
          ctx.font = 'bold 8.5px sans-serif'; ctx.textAlign = 'center';
          const mx = origin.x + (cp.x - origin.x) * 0.62, my = origin.y + (cp.y - origin.y) * 0.62;
          ctx.fillStyle = `rgba(${rgb},0.95)`; ctx.fillText(label, mx, my - 4);
        }
        ctx.restore();
      };
      const layerBoost = (layers.recon || layers.airRange) ? 1 : 0;
      // 常設命令（自軍のみ。敵の索敵方向は見えないのが正しい）
      [...bases, ...allFleets].forEach((u) => {
        const o = u.airStandingOrder;
        if (!o || u.owner !== playerSide || typeof u.lat !== 'number') return;
        const isSel = u.id === selId;
        const strength = isSel ? 1 : layerBoost ? 0.65 : 0;
        if (o.mission === 'recon' || o.mission === 'asw') {
          const rgb = o.mission === 'recon' ? '149,222,100' : '45,212,191';
          drawSectorFan(u.lat, u.lon, o.bearingDeg, o.spreadDeg, o.rangeNm, rgb, strength,
            `${o.mission === 'recon' ? '索敵' : '対潜'} ${String(Math.round(o.bearingDeg)).padStart(3, '0')}°/${o.rangeNm}nm`);
        } else if (o.mission === 'baseStrike' && (isSel || layerBoost)) {
          const t = bases.find((b) => b.id === o.targetBaseId);
          if (t) {
            const a = geoToPixel(u.lat, u.lon, w, h), b = geoToPixel(t.lat, t.lon, w, h);
            ctx.save(); ctx.strokeStyle = 'rgba(255,120,117,0.65)'; ctx.lineWidth = 1.4; ctx.setLineDash([6, 4]);
            ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.restore();
          }
        }
      });
      // 出撃中の索敵・対潜隊: 発進元から各線の目標点で扇形を復元して表示
      const flightGroups = new Map();
      (state?.airFlights || []).filter((fl) => fl.owner === playerSide && (fl.mission === 'recon' || fl.mission === 'asw')).forEach((fl) => {
        const key = `${fl.originType}:${fl.originId}:${fl.mission}`;
        if (!flightGroups.has(key)) flightGroups.set(key, []);
        flightGroups.get(key).push(fl);
      });
      flightGroups.forEach((group) => {
        const originUnit = [...bases, ...allFleets].find((u) => u.id === group[0].originId);
        if (!originUnit || typeof originUnit.lat !== 'number') return;
        const bearings = group.map((fl) => fl.sectorBearingDeg).filter((v) => Number.isFinite(v));
        if (!bearings.length) return;
        // 方位は円平均（350°と10°の中心は0°）。開き角は中心からの最大偏差で求める
        const sinSum = bearings.reduce((a, b) => a + Math.sin(b * Math.PI / 180), 0);
        const cosSum = bearings.reduce((a, b) => a + Math.cos(b * Math.PI / 180), 0);
        const center = ((Math.atan2(sinSum, cosSum) * 180 / Math.PI) + 360) % 360;
        const maxDev = Math.max(...bearings.map((b) => Math.abs(((b - center + 540) % 360) - 180)));
        const spread = Math.min(180, Math.max(12, maxDev * 2 + 12));
        const rangeNm = Math.max(...group.map((fl) => logi?.calcNauticalMiles?.(originUnit.lat, originUnit.lon, fl.targetLat, fl.targetLon) || 0));
        const rgb = group[0].mission === 'recon' ? '149,222,100' : '45,212,191';
        drawSectorFan(originUnit.lat, originUnit.lon, center, spread, rangeNm, rgb, 0.85, null);
      });
      // 設定中プレビュー（手動扇形索敵／常設命令ドラフト）: 設定変更のたびに即時表示
      const pv = state?.reconPreview;
      if (pv && typeof pv.lat === 'number' && pv.rangeNm > 0) {
        const rgb = pv.mission === 'asw' ? '45,212,191' : '149,222,100';
        const label = `設定中 ${pv.mission === 'asw' ? '対潜' : '索敵'} ${String(Math.round(((pv.bearingDeg % 360) + 360) % 360)).padStart(3, '0')}°/${Math.round(pv.rangeNm)}nm・${pv.lineCount || 1}線`;
        if (pv.twoStage) drawSectorFan(pv.lat, pv.lon, pv.bearingDeg, pv.spreadDeg, Math.max(60, pv.rangeNm / 2), rgb, 0.55, null);
        drawSectorFan(pv.lat, pv.lon, pv.bearingDeg, pv.spreadDeg, pv.rangeNm, rgb, 1.15, label);
        // 索敵線そのもの（戦術画面プレビューと整合）
        const lines = Math.max(1, Math.min(8, pv.lineCount || 1));
        const origin = geoToPixel(pv.lat, pv.lon, w, h);
        ctx.save();
        ctx.strokeStyle = `rgba(${rgb},0.75)`; ctx.lineWidth = 1.1; ctx.setLineDash([3, 3]);
        for (let i = 0; i < lines; i++) {
          const b = lines === 1 ? pv.bearingDeg : pv.bearingDeg - (pv.spreadDeg || 0) / 2 + (pv.spreadDeg || 0) * i / (lines - 1);
          const d = destPoint(pv.lat, pv.lon, b, pv.rangeNm), ep = geoToPixel(d.lat, d.lon, w, h);
          ctx.beginPath(); ctx.moveTo(origin.x, origin.y); ctx.lineTo(ep.x, ep.y); ctx.stroke();
        }
        ctx.setLineDash([]); ctx.restore();
      }
    }

    const drawGeoLink = (b1, b2, strokeStyle, lineWidth, dash) => {
      if (!b1 || !b2) return false;
      const p1 = geoToPixel(b1.lat, b1.lon, w, h), p2 = geoToPixel(b2.lat, b2.lon, w, h);
      if (isBoxOffscreen(p1, p2, w, h)) return false;
      ctx.strokeStyle = strokeStyle; ctx.lineWidth = lineWidth; ctx.setLineDash(dash);
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
      return true;
    };

    const baseMap = new Map(bases.map((b) => [b.id, b]));
    if (layers.supply) {
      ctx.save();
      const partnerBase = { US:'san_francisco', NL:'jakarta', UK:'singapore', AU:'brisbane', MAN:'mukden', FR:'saigon', DE:'singapore', IT:'singapore', TH:'bangkok', SU:'vladivostok', CN:'nanjing', CCP:'yanan' };
      const homePort = bases.find((b) => b.id === 'tokyo') || bases.find((b) => b.owner === playerSide);
      (state?.tradeContracts || []).filter((c) => c.owner === playerSide && c.status === 'active' && c.amountPerTurn > 0).forEach((c) => {
        const src = bases.find((b) => b.id === partnerBase[c.partner]);
        if (!src || !homePort) return;
        const embargo = state?.historical?.embargo?.[c.partner] || 0;
        const col = embargo >= 3 ? 'rgba(239,68,68,0.75)' : embargo > 0 ? 'rgba(245,158,11,0.8)' : 'rgba(74,222,128,0.8)';
        const width = 1 + Math.min(5, c.amountPerTurn / 140);
        drawGeoLink(src, homePort, col, width, embargo >= 4 ? [2, 6] : []);
        const sp = geoToPixel(src.lat, src.lon, w, h), hp = geoToPixel(homePort.lat, homePort.lon, w, h);
        const mx = sp.x + (hp.x - sp.x) * 0.6, my = sp.y + (hp.y - sp.y) * 0.6;
        const ang = Math.atan2(hp.y - sp.y, hp.x - sp.x);
        ctx.fillStyle = col; ctx.beginPath();
        ctx.moveTo(mx + Math.cos(ang) * 14, my + Math.sin(ang) * 14);
        ctx.lineTo(mx + Math.cos(ang + 2.7) * 11, my + Math.sin(ang + 2.7) * 11);
        ctx.lineTo(mx + Math.cos(ang - 2.7) * 11, my + Math.sin(ang - 2.7) * 11);
        ctx.closePath(); ctx.fill();
      });
      autoConvoys.filter((ac) => ac.active && ac.owner === playerSide).forEach((ac) => {
        const fleet = allFleets.find((f) => f.id === ac.fleetId);
        const ships = fleet ? (fleet.ships || []).filter((sh) => !sh.sunk).length : 3;
        drawGeoLink(baseMap.get(ac.fromBaseId), baseMap.get(ac.toBaseId), 'rgba(74,222,128,0.9)', 1.2 + Math.min(4, ships * 0.5), [7, 3]);
      });
      landConvoys.filter((lc) => lc.active && lc.owner === playerSide).forEach((lc) => {
        const nodes = Array.isArray(lc.pathNodeIds) && lc.pathNodeIds.length >= 2 ? lc.pathNodeIds : [lc.fromBaseId, lc.toBaseId];
        const width = 1.2 + Math.min(4, (lc.batchCapacity || 300) / 220);
        for (let i = 0; i < nodes.length - 1; i++) drawGeoLink(baseMap.get(nodes[i]), baseMap.get(nodes[i + 1]), lc.inTransitCargo ? 'rgba(253,224,71,0.95)' : 'rgba(245,158,11,0.85)', width, []);
      });
      ctx.setLineDash([]);
      ctx.restore();
    }


    // 3.5. 鉄道・主要陸路網
    if (maxVisibleTier >= 3 && railways.length) {
      ctx.save();
      railways.filter((rw)=>(rw.openedYear||0)<=(eraYear||1935)).forEach((rw) => {
        const b1 = baseMap.get(rw.from), b2 = baseMap.get(rw.to);
        if (!b1 || !b2) return;
        const pts = [[b1.lat,b1.lon], ...(rw.via||[]), [b2.lat,b2.lon]];
        // 画面外路線は状態照会（railwayCondition/railUsageInfoは全路線走査を伴う）より先に弾く
        const pxPts = pts.map(([lat, lon]) => geoToPixel(lat, lon, w, h));
        if (pxPts.every((q) => q.x < -30 || q.x > w + 30 || q.y < -30 || q.y > h + 30)
          && isBoxOffscreen({ x: Math.min(...pxPts.map((q) => q.x)), y: Math.min(...pxPts.map((q) => q.y)) },
            { x: Math.max(...pxPts.map((q) => q.x)), y: Math.max(...pxPts.map((q) => q.y)) }, w, h, 30)) return;
        const cond = state.historical?.railways?.[rw.id]?.condition ?? global.SolomonHistorical?.railwayCondition?.(state, rw.id) ?? 100;
        const usage = global.SolomonHistorical?.railUsageInfo?.(state, rw, playerSide); const congested = usage && usage.ratio >= 0.85;
        const kind=(state.historical?.railways?.[rw.id]?.kind||rw.kind);
        const dbl=(state.historical?.railways?.[rw.id]?.doubleTrack||rw.doubleTrack);
        const zoomW = s>=22?1.5:s>=12?1.15:0.85;
        for (let i=0;i<pts.length-1;i++) {
          const a={lat:pts[i][0],lon:pts[i][1]}, b={lat:pts[i+1][0],lon:pts[i+1][1]};
          if (kind==='road') {
            drawGeoLink(a, b, cond<=0?'rgba(100,116,139,0.7)':cond<50?'rgba(239,68,68,0.8)':cond<100?'rgba(251,146,60,0.75)':'rgba(148,163,184,0.5)', 1.1*zoomW, [5,4]);
            continue;
          }
          // 鉄道: 暗い縁取り → 本線 → 枕木ティック（複線は太く・ティック密）
          drawGeoLink(a, b, 'rgba(12,18,28,0.85)', (dbl?4.6:3.4)*zoomW, cond<=0?[3,4]:[]);
          const mainCol = cond<=0?'rgba(100,116,139,0.9)':cond<50?'rgba(239,68,68,0.95)':congested?'rgba(250,204,21,0.98)':cond<100?'rgba(251,146,60,0.95)':'rgba(245,158,11,0.92)';
          if (drawGeoLink(a, b, mainCol, (dbl?2.6:1.8)*zoomW, cond<50?[5,3]:[])) {
            drawGeoLink(a, b, 'rgba(254,243,199,0.9)', (dbl?4.2:3.2)*zoomW, dbl?[1.6,4.2]:[1.6,6.5]);
          }
        }
      });
      ctx.setLineDash([]);
      ctx.restore();
    }

    // 3.6. 陸路・鉄道 定期輸送ルート
    if (s >= 2.0 && landConvoys.length) {
      ctx.save();
      landConvoys.forEach((lc) => {
        if (!lc.active || lc.owner !== playerSide) return;
        const nodes = Array.isArray(lc.pathNodeIds) && lc.pathNodeIds.length >= 2 ? lc.pathNodeIds : [lc.fromBaseId, lc.toBaseId];
        const isMoving = Boolean(lc.inTransitCargo);
        const col = isMoving ? 'rgba(253, 224, 71, 0.88)' : 'rgba(251, 191, 36, 0.68)';
        for (let i = 0; i < nodes.length - 1; i++) {
          drawGeoLink(baseMap.get(nodes[i]), baseMap.get(nodes[i + 1]), col, isMoving ? 2.4 : 1.9, [5, 3]);
        }
      });
      ctx.setLineDash([]);
      ctx.restore();
    }

    // 3.7. 援蒋ルート（諜報・偵察により探知済みのルートのみ可視化）
    if (s >= 2.2 && aidDefs.length) {
      ctx.save();
      aidDefs.forEach((def) => {
        const st = aidRoutes[def.id];
        if (!st || !st.discoveredByJP || (!st.active && !st.blocked)) return;
        const nodes = def.pathNodeIds || [];
        const isBlocked = Boolean(st.blocked);
        const strokeCol = isBlocked ? 'rgba(148, 163, 184, 0.36)' : 'rgba(244, 63, 94, 0.78)';
        for (let i = 0; i < nodes.length - 1; i++) {
          drawGeoLink(baseMap.get(nodes[i]), baseMap.get(nodes[i + 1]), strokeCol, isBlocked ? 1.3 : 2.1, isBlocked ? [2, 4] : [6, 3]);
        }
        if (s >= 4.2 && nodes.length >= 2) {
          const midBase = baseMap.get(nodes[Math.floor(nodes.length * 0.5)]);
          if (midBase) {
            const mp = geoToPixel(midBase.lat, midBase.lon, w, h);
            const tag = `[援蒋:${def.short}${isBlocked ? '・遮断' : ''}]`;
            deferredLabels.push(() => drawPillBadge(ctx, tag, mp.x + 6, mp.y - 10, 'bold 8.5px sans-serif',
              isBlocked ? 'rgba(15, 23, 42, 0.82)' : 'rgba(76, 5, 25, 0.88)',
              isBlocked ? '#94a3b8' : '#fda4af',
              isBlocked ? '#475569' : '#f43f5e', w, h, occupied, 11));
          }
        }
      });
      ctx.setLineDash([]);
      ctx.restore();
    }

    // 4. 戦略海域ゾーン
    const pendingSet = new Set((state?.pendingEncounters || []).map((e) => e.zoneId));
    ctx.save();
    zones.forEach((z) => {
      const pos = geoToPixel(z.lat, z.lon, w, h), isPending = pendingSet.has(z.id);
      if (!isPending && s < 2.2) return;
      const r = Math.max(14, z.radiusNm * pxPerNmLayer);
      if (pos.x + r < -30 || pos.x - r > w + 30 || pos.y + r < -30 || pos.y - r > h + 30) return;

      const zFleets = seaFleets.filter((f) => f.strategicZoneId === z.id);
      const hasEnemy = zFleets.some((f) => logi?.areFactionsAtWar?.(f.owner, playerSide, eraYear, eraMonth));
      const hasFriend = zFleets.some((f) => f.owner === playerSide || logi?.isAlliedFaction?.(f.owner, playerSide));

      ctx.strokeStyle = isPending ? '#ef4444' : hasEnemy ? 'rgba(239,68,68,0.28)' : hasFriend ? 'rgba(59,130,246,0.26)' : 'rgba(64,126,178,0.14)';
      ctx.fillStyle = isPending ? 'rgba(239,68,68,0.14)' : 'transparent';
      ctx.lineWidth = isPending ? 2.0 : 0.9; ctx.setLineDash(isPending ? [4, 3] : [3, 4]);
      ctx.beginPath(); ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.setLineDash([]);

      if (isPending || s >= 12.0) {
        const zText = isPending ? `[交戦発生] ${z.name}` : z.name, zFont = isPending ? 'bold 9.5px sans-serif' : '8.5px sans-serif';
        deferredLabels.push(() => {
          ctx.font = zFont; const tw = ctx.measureText(zText).width;
          if (isPending) drawPillBadge(ctx, zText, pos.x - tw * 0.5, pos.y + r + 11, zFont, 'rgba(68,12,16,0.92)', '#ffccc7', '#ef4444', w, h, occupied, 13);
          else if (tryPlaceLabel(ctx, zText, pos.x - tw * 0.5, pos.y + r + 10, zFont, w, h, occupied, 11, 2, 8)) { ctx.fillStyle = 'rgba(155,200,238,0.48)'; ctx.fillText(zText, pos.x - tw * 0.5, pos.y + r + 10); }
        });
      }
    });
    ctx.restore();

    // 5. シーレーン＆自動輸送船団ルート
    const drawnLines = new Set();
    ctx.save();
    bases.forEach((b) => (b.routes || []).forEach((rt) => {
      const dst = baseMap.get(rt.to); if (!dst) return;
      const routeTier = Math.max(b.tier || 2, dst.tier || 2); if (routeTier > maxVisibleTier) return;
      const key = [b.id, dst.id].sort().join('::'); if (drawnLines.has(key)) return; drawnLines.add(key);
      drawGeoLink(b, dst, routeTier === 1 ? 'rgba(92,178,242,0.34)' : routeTier === 2 ? 'rgba(84,154,214,0.24)' : 'rgba(84,154,214,0.18)', routeTier === 1 ? 1.3 : 0.9, routeTier === 1 ? [6, 4] : [3, 4]);
    }));

    autoConvoys.forEach((ac) => {
      if (ac.active && ac.owner === playerSide) drawGeoLink(baseMap.get(ac.fromBaseId), baseMap.get(ac.toBaseId), 'rgba(74, 222, 128, 0.52)', 1.8, [4, 3]);
    });
    ctx.setLineDash([]); ctx.restore();

    // 6. 拠点マーカー（ズーム段階の情報密度: 広域=クラスタ、標準=主要拠点、詳細=施設・守備・兵科）
    const selectedDockedBaseId = selType === 'fleet' ? (allFleets.find((x) => x.id === selId)?.dockedBaseId || null) : null;
    const visibleBases = bases.filter((b) => (selType === 'base' && selId === b.id) || selectedDockedBaseId === b.id || b.groundBattle?.active || (b.tier || 2) <= maxVisibleTier);
    computeBaseScreenNodes(visibleBases, w, h, { playerSide, selId: selType === 'base' ? selId : null, dockedBaseId: selectedDockedBaseId }).forEach((node) => {
      const b = node.base, pos = { x: node.x, y: node.y };
      const bTier = b.tier || 2, isSel = (selType === 'base' && selId === b.id) || selectedDockedBaseId === b.id;
      const col = resolveDiplomaticColor(b.owner, playerSide, eraYear, eraMonth);
      const isInland = b.isPort === false || (b.portLv || 0) <= 0 || Boolean(b.riverPort); // 河川港は内陸拠点の六角形で描く
      const isFriendlyBase = b.owner === playerSide || b.accessOwner === playerSide || Boolean(logi?.isAlliedFaction?.(b.owner, playerSide));
      const dockedCnt = isFriendlyBase ? (dockedCountByBase.get(b.id) || 0) : 0; // 敵の停泊艦隊数は漏らさない
      const shortageStates = isFriendlyBase ? Object.values(b.industryStatus || {}).filter((st) => st?.shortageKey) : [];
      const hasShortage = shortageStates.length > 0;

      ctx.save();
      // 近接マーカーの引き出し線（真位置との対応を示す）
      if (Math.hypot(node.x - node.baseX, node.y - node.baseY) > 3) {
        ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 0.9;
        ctx.beginPath(); ctx.moveTo(node.baseX, node.baseY); ctx.lineTo(pos.x, pos.y); ctx.stroke();
        ctx.fillStyle = col; ctx.beginPath(); ctx.arc(node.baseX, node.baseY, 2, 0, Math.PI * 2); ctx.fill();
      }
      if (node.cluster) {
        const r = 9 + Math.min(6, node.cluster.length);
        if (isSel) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.3; ctx.beginPath(); ctx.arc(pos.x, pos.y, r + 4, 0, Math.PI * 2); ctx.stroke(); }
        ctx.fillStyle = col; ctx.strokeStyle = '#040b12'; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#ffffff'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(String(node.cluster.length), pos.x, pos.y + 3.5); ctx.textAlign = 'left';
        const cLabel = `${b.short}他${node.cluster.length - 1}`;
        ctx.font = 'bold 9.5px sans-serif'; const ctw = ctx.measureText(cLabel).width;
        for (const [lx, ly] of [[pos.x - ctw * 0.5, pos.y + r + 12], [pos.x + r + 4, pos.y + 3.5], [pos.x - ctw * 0.5, pos.y - r - 5]]) {
          if (drawPillBadge(ctx, cLabel, lx, ly, 'bold 9.5px sans-serif', 'rgba(4,12,20,0.88)', '#f8fafc', col, w, h, occupied, 12, { type: 'base', item: b })) break;
        }
        ctx.restore();
        return;
      }
      if (isSel) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.3; ctx.beginPath(); ctx.arc(pos.x, pos.y, 12.5, 0, Math.PI * 2); ctx.stroke(); }
      const radius = (bTier === 1 ? 5.6 : bTier === 2 ? 4.6 : 3.8) + (s >= 16.0 ? 0.8 : 0);
      ctx.fillStyle = col;
      if (b.isDockyard) {
        ctx.beginPath(); ctx.rect(pos.x - radius, pos.y - radius, radius * 2, radius * 2);
        ctx.fill(); ctx.strokeStyle = '#040b12'; ctx.lineWidth = 1.4; ctx.stroke();
        if (s >= 11.0) { ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 0.9; ctx.strokeRect(pos.x - radius + 2.2, pos.y - radius + 2.2, (radius - 2.2) * 2, (radius - 2.2) * 2); }
      } else if (isInland) {
        drawHexagon(ctx, pos.x, pos.y, radius + 0.6);
        ctx.fill(); ctx.strokeStyle = '#040b12'; ctx.lineWidth = 1.4; ctx.stroke();
      } else {
        ctx.beginPath(); ctx.arc(pos.x, pos.y, radius, 0, Math.PI * 2);
        ctx.fill(); ctx.strokeStyle = '#040b12'; ctx.lineWidth = 1.4; ctx.stroke();
        if (s >= 11.0 && (b.portLv || 0) >= 3) { ctx.fillStyle = '#040b12'; ctx.beginPath(); ctx.arc(pos.x, pos.y, 1.8, 0, Math.PI * 2); ctx.fill(); }
      }

      if (dockedCnt > 0) drawBadgeDot(ctx, pos.x + radius + 1.5, pos.y - radius - 1.5, 2.8, '#ffffff');
      if (hasShortage) drawBadgeDot(ctx, pos.x - radius - 2.2, pos.y - radius - 2.2, 4.3, shortageStates.some((st) => st.ratio <= 0) ? '#ef4444' : '#f59e0b', '!');
      if (b.groundBattle?.active) {
        const bt = Math.max(0, Math.min(100, b.groundBattle.breakthrough || 0));
        ctx.fillStyle = 'rgba(4,12,20,0.9)'; ctx.fillRect(pos.x - 11, pos.y + radius + 2, 22, 4.5);
        ctx.fillStyle = bt >= 75 ? '#ef4444' : bt >= 50 ? '#f59e0b' : '#eab308';
        ctx.fillRect(pos.x - 10, pos.y + radius + 3, 20 * bt / 100, 2.5);
        drawBadgeDot(ctx, pos.x + radius + 2.2, pos.y + radius + 2.2, 4.3, '#7f1d1d', '⚔');
      }
      if (s >= 11 && (b.fortLevel || 0) > 0) {
        ctx.fillStyle = '#fbbf24';
        for (let i = 0; i < Math.min(5, b.fortLevel); i++) ctx.fillRect(pos.x - 10 + i * 4.5, pos.y - radius - 7, 3, 3);
      }

      // ラベル表示可否はズーム段階で決める（広域は主要拠点のみ、詳細で全拠点）
      const showLabel = isSel || b.groundBattle?.active || s >= 6.5 || bTier === 1;
      if (showLabel) {
        const warnPrefix = hasShortage && s >= 2.6 ? '[!]' : '';
        const terrainGlyph = s >= 11 ? (TERRAIN_GLYPH[b.battleTerrain] || '') : '';
        const prefixIcon = dockedCnt > 0 && s >= 1.5 ? `[泊${dockedCnt}]` : b.riverPort && maxVisibleTier >= 3 ? '[河]' : isInland && maxVisibleTier >= 3 ? '[工]' : (b.isDockyard && s >= 1.8 ? '[廠]' : '');
        const bLabel = `${warnPrefix}${terrainGlyph ? `[${terrainGlyph}]` : ''}${prefixIcon}${b.short}`;
        const bFont = isSel ? 'bold 10.5px sans-serif' : bTier === 1 ? 'bold 10px sans-serif' : '9.5px sans-serif';
        ctx.font = bFont; const tw = ctx.measureText(bLabel).width;
        for (const [lx, ly] of [[pos.x - tw - radius - 5, pos.y + 3.5], [pos.x - tw * 0.5, pos.y - radius - 5], [pos.x + radius + 5, pos.y + 3.5], [pos.x - tw * 0.5, pos.y + radius + 12], [pos.x + radius + 4, pos.y - radius - 5], [pos.x - tw - radius - 4, pos.y - radius - 5], [pos.x + radius + 4, pos.y + radius + 12], [pos.x - tw - radius - 4, pos.y + radius + 12]]) {
          if (drawPillBadge(ctx, bLabel, lx, ly, bFont, isSel ? 'rgba(12,28,48,0.94)' : 'rgba(4,12,20,0.86)', isSel ? '#ffffff' : hasShortage ? '#fde68a' : bTier === 1 ? '#f8fafc' : '#cbd5e1', isSel ? col : hasShortage ? '#f59e0b' : null, w, h, occupied, 12, { type: 'base', item: b })) break;
        }
      }
      // 詳細ズーム: 施設ピップ・守備兵力（自軍/同盟のみ正確値）・兵科アイコン
      if (s >= 14) {
        const parts = [];
        if ((b.portLv || 0) > 0) parts.push(b.riverPort ? `河港${b.portLv}` : `港${b.portLv}`);
        if ((b.airbaseLv || 0) > 0) parts.push(`空${b.airbaseLv}`);
        if ((b.fortLevel || 0) > 0) parts.push(`要塞${b.fortLevel}`);
        const friendlyUnits = (b.groundUnits || []).filter((u) => u.owner === playerSide || logi?.isAlliedFaction?.(u.owner, playerSide));
        if (isFriendlyBase && friendlyUnits.length) {
          const men = friendlyUnits.reduce((a, u) => a + Math.max(0, u.manpower || 0), 0);
          if (men > 0) parts.push(`守備${men >= 10000 ? `${Math.round(men / 1000)}k` : men}`);
        }
        if (parts.length) {
          const dText = parts.join('・');
          ctx.font = '8.5px sans-serif'; const dtw = ctx.measureText(dText).width;
          if (tryPlaceLabel(ctx, dText, pos.x - dtw / 2, pos.y + radius + 22, '8.5px sans-serif', w, h, occupied, 11, 2, 8)) {
            ctx.fillStyle = 'rgba(190,225,255,0.92)'; ctx.fillText(dText, pos.x - dtw / 2, pos.y + radius + 22);
          }
        }
        if (isFriendlyBase && friendlyUnits.length) {
          const byBranch = {};
          friendlyUnits.forEach((u) => { const g = BRANCH_GLYPH[u.category] || '歩'; byBranch[g] = (byBranch[g] || 0) + Math.max(0, u.manpower || 0); });
          const glyphs = Object.entries(byBranch).sort((a, b2) => b2[1] - a[1]).slice(0, 5).map(([g]) => g);
          glyphs.forEach((g, i) => {
            const gx = pos.x + (i - (glyphs.length - 1) / 2) * 13, gy = pos.y - radius - 15;
            occupied.push({ x: gx - 6, y: gy - 6, w: 12, h: 12 });
            ctx.fillStyle = 'rgba(10,32,54,0.92)'; ctx.strokeStyle = col; ctx.lineWidth = 0.9;
            ctx.beginPath(); ctx.arc(gx, gy, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#e0f2fe'; ctx.font = 'bold 7.5px sans-serif'; ctx.textAlign = 'center';
            ctx.fillText(g, gx, gy + 2.6); ctx.textAlign = 'left';
          });
        }
      }
      ctx.restore();
    });

    // 6.5 最終確認位置（索敵の霧: 接触を失った敵艦隊の残像）
    ctx.save();
    const lastContactMaxAge = state?.factions?.[playerSide]?.reconDoctrine?.lastContactTurns || 5;
    lastContacts.forEach((c, fid) => {
      const age = curTurn - c.turn;
      const srcFleet = allFleets.find((f) => f.id === fid);
      if (!srcFleet || srcFleet.dockedBaseId || !(srcFleet.ships || []).some((sh) => !sh.sunk) || age < 0) { lastContacts.delete(fid); return; }
      if (age <= 0 || age > lastContactMaxAge) { if (age > lastContactMaxAge) lastContacts.delete(fid); return; }
      if (visibleFleets.some((f) => f.id === fid)) return;
      const p = geoToPixel(c.lat, c.lon, w, h);
      if (p.x < -30 || p.x > w + 30 || p.y < -30 || p.y > h + 30) return;
      const alpha = Math.max(0.18, 0.75 - age * 0.12);
      ctx.strokeStyle = `rgba(248,113,113,${alpha})`; ctx.lineWidth = 1.3; ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.arc(p.x, p.y, 9 + age * 3, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = `rgba(248,113,113,${alpha})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2); ctx.fill();
      const label = `最終確認 ${age}T前`;
      ctx.font = '8.5px sans-serif';
      if (tryPlaceLabel(ctx, label, p.x + 10, p.y + 3, '8.5px sans-serif', w, h, occupied, 11, 2, 8)) ctx.fillText(label, p.x + 10, p.y + 3);
    });
    ctx.restore();

    // 7. 外洋艦隊・船団
    seaFleets.forEach((f) => {
      if (!f.waypoints?.length || f.owner !== playerSide) return;
      const pts = [[f.lat, f.lon], ...f.waypoints].map(([lat, lon]) => geoToPixel(lat, lon, w, h)), isSel = selType === 'fleet' && selId === f.id;
      ctx.save(); ctx.strokeStyle = isSel ? '#60a5fa' : 'rgba(96,165,250,0.55)'; ctx.lineWidth = isSel ? 2.2 : 1.3; ctx.setLineDash([5, 3]);
      tracePath(ctx, pts, false); ctx.stroke(); ctx.setLineDash([]);
      pts.slice(1).forEach((p, i) => { const last = i === pts.length - 2; ctx.fillStyle = last ? '#60a5fa' : '#bae6fd'; ctx.beginPath(); ctx.arc(p.x, p.y, last ? 4 : 2.8, 0, Math.PI * 2); ctx.fill(); });
      if (isSel && logi?.calcFleetRouteStats) {
        const rs = logi.calcFleetRouteStats(f, undefined, state?.factions?.[f.owner]), estT = rs.hours > 0 ? Math.max(1, Math.ceil(rs.hours / 72)) : 1, endPt = pts[pts.length - 1];
        drawPillBadge(ctx, `約${estT}T (${rs.nm}nm)`, endPt.x + 7, endPt.y + 3, 'bold 9px sans-serif', 'rgba(10,26,46,0.92)', '#bae6fd', '#60a5fa', w, h, occupied, 12);
      }
      ctx.restore();
    });

    computeFleetScreenNodes(seaFleets, w, h, animPos).forEach(({ fleet: f, baseX, baseY, x: ox, y: oy }) => {
      if (ox < -30 || ox > w + 30 || oy < -30 || oy > h + 30) return;
      const alive = (f.ships || []).filter((sh) => !sh.sunk), isSel = selType === 'fleet' && selId === f.id, col = resolveDiplomaticColor(f.owner, playerSide, eraYear, eraMonth);
      const rq0 = reconQuality(f, bases, allFleets, playerSide, eraYear, eraMonth);
      // 描き分けは接触精度の範囲内のみ（精度1=未確認は固定形、精度2=規模の概数まで、精度3/自軍=艦種構成）
      const roles = rq0 >= 3 ? alive.map((sh) => global.SolomonShips?.SHIP_CLASSES?.[sh.classKey]?.role || 'DD') : [];
      const hasCV = roles.some((r) => ['CV', 'CVL', 'CVE'].includes(r));
      const hasBB = roles.includes('BB');
      const isSubFleet = rq0 >= 3 && (f.type === 'SS' || (roles.length && roles.every((r) => r === 'SS')));
      const isConvoy = rq0 >= 3 && (f.type === 'TP' || (roles.length && roles.filter((r) => r === 'TP').length >= Math.max(1, roles.length / 2)));
      const approxCount = alive.length <= 2 ? 3 : Math.max(5, Math.round(alive.length / 5) * 5);
      const sizeCount = rq0 >= 3 ? alive.length : rq0 === 2 ? approxCount : 4;
      const mR = 5 + Math.min(4.5, Math.sqrt(sizeCount) * 1.15) + (hasBB ? 1 : 0);
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.24)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(baseX, baseY); ctx.lineTo(ox, oy); ctx.stroke();
      if (isSel) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.3; ctx.beginPath(); ctx.arc(ox, oy, mR + 5.5, 0, Math.PI * 2); ctx.stroke(); }
      ctx.fillStyle = col; ctx.strokeStyle = '#040b12'; ctx.lineWidth = 1.4;
      if (isSubFleet) {
        // 潜水艦隊: 細長い船体＋司令塔
        ctx.beginPath(); ctx.ellipse(ox, oy, mR + 2.5, mR * 0.52, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillRect(ox - 1.6, oy - mR * 0.52 - 3.2, 3.2, 3.2); ctx.strokeRect(ox - 1.6, oy - mR * 0.52 - 3.2, 3.2, 3.2);
      } else if (isConvoy) {
        ctx.beginPath(); ctx.rect(ox - mR, oy - mR * 0.78, mR * 2, mR * 1.56); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.lineWidth = 0.9;
        ctx.beginPath(); ctx.moveTo(ox - mR, oy); ctx.lineTo(ox + mR, oy); ctx.stroke();
      } else {
        tracePath(ctx, [{ x: ox, y: oy - mR }, { x: ox + mR, y: oy }, { x: ox, y: oy + mR }, { x: ox - mR, y: oy }]); ctx.fill(); ctx.stroke();
        if (hasCV) {
          // 空母: 飛行甲板の横線＋✈バッジ
          ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.moveTo(ox - mR * 0.85, oy - 1.2); ctx.lineTo(ox + mR * 0.85, oy - 1.2); ctx.stroke();
          drawBadgeDot(ctx, ox + mR + 1.5, oy - mR - 1.5, 5.2, '#0c2a4a', '✈');
        } else if (hasBB) {
          ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(ox, oy, 2.1, 0, Math.PI * 2); ctx.fill();
        }
      }
      if (f.waypoints?.length && (f.owner === playerSide || logi?.isAlliedFaction?.(f.owner, playerSide) || rq0 >= 3)) { // 進路矢印は精度3未満の敵には出さない
        const wp = geoToPixel(f.waypoints[0][0], f.waypoints[0][1], w, h);
        const ang = Math.atan2(wp.y - oy, wp.x - ox);
        ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.moveTo(ox + Math.cos(ang) * 8, oy + Math.sin(ang) * 8);
        ctx.lineTo(ox + Math.cos(ang) * 17, oy + Math.sin(ang) * 17); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(ox + Math.cos(ang) * 21, oy + Math.sin(ang) * 21);
        ctx.lineTo(ox + Math.cos(ang + 2.6) * 15, oy + Math.sin(ang + 2.6) * 15);
        ctx.lineTo(ox + Math.cos(ang - 2.6) * 15, oy + Math.sin(ang - 2.6) * 15);
        ctx.closePath(); ctx.fill();
      }

      const rq = rq0;
      const isWarFleet = Boolean(logi?.areFactionsAtWar?.(f.owner, playerSide, eraYear, eraMonth));
      const fLabel = rq >= 3 ? `${f.type === 'TP' ? (f.tacticalCommand ? '[指揮]' : '[船団]') : f.type === 'SS' ? '[潜]' : ''}${f.short}(${alive.length})`
        : rq === 2 ? `${isWarFleet ? '敵艦隊' : '艦隊'}(${alive.length <= 2 ? '数隻?' : `約${approxCount}隻?`})` : '未確認艦隊';
      const fFont = isSel ? 'bold 10px sans-serif' : '9.5px sans-serif';
      ctx.font = fFont; const tw = ctx.measureText(fLabel).width;
      for (const [lx, ly] of [[ox + 9, oy + 3.5], [ox - tw * 0.5, oy + 16], [ox - tw - 9, oy + 3.5], [ox - tw * 0.5, oy - 11]]) {
        if (drawPillBadge(ctx, fLabel, lx, ly, fFont, isSel ? 'rgba(12,28,48,0.94)' : 'rgba(6,18,30,0.88)', isSel ? '#ffffff' : '#e2e8f0', isSel ? '#ffffff' : col, w, h, occupied, 12, { type: 'fleet', item: f })) break;
      }
      if (f.owner === playerSide && f.waypoints?.length && s >= 7 && logi?.calcFleetRouteStats) {
        const rs = logi.calcFleetRouteStats(f, undefined, state?.factions?.[f.owner]);
        if (!(rs.hours > 0) || !(rs.nm > 0)) { /* 到着済み相当はETAを出さない */ }
        else {
        const etaT = Math.max(1, Math.ceil(rs.hours / 72));
        const endWp = f.waypoints[f.waypoints.length - 1];
        const destBase = bases.map((b) => ({ b, d: logi.calcNauticalMiles(b.lat, b.lon, endWp[0], endWp[1]) }))
          .filter((x) => x.d <= 70).sort((a, b2) => a.d - b2.d)[0]?.b;
        const etaText = destBase ? `→${destBase.short} 約${etaT}T` : `約${etaT}T（${rs.nm}nm）`;
        ctx.font = '8.5px sans-serif'; const etw = ctx.measureText(etaText).width;
        if (tryPlaceLabel(ctx, etaText, ox - etw / 2, oy + mR + 24, '8.5px sans-serif', w, h, occupied, 11, 2, 8)) {
          ctx.fillStyle = 'rgba(147,197,253,0.95)'; ctx.fillText(etaText, ox - etw / 2, oy + mR + 24);
        }
        }
      }
      ctx.restore();
    });

    // 7.5 戦況アニメーション（航跡・交戦パルス）
    if (anim && animT < 1) {
      ctx.save();
      seaFleets.forEach((f) => {
        const from = anim.from?.[f.id]; if (!from) return;
        const a = geoToPixel(from[0], from[1], w, h), cur = animPos(f), b = geoToPixel(cur.lat, cur.lon, w, h);
        if (Math.hypot(b.x - a.x, b.y - a.y) < 4) return;
        ctx.strokeStyle = f.owner === playerSide ? 'rgba(96,165,250,0.55)' : 'rgba(248,113,113,0.55)';
        ctx.lineWidth = 1.6; ctx.setLineDash([2, 4]);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.setLineDash([]);
      });
      (anim.markers || []).forEach((m) => {
        const p = geoToPixel(m.lat, m.lon, w, h);
        [0, 0.35, 0.7].forEach((off) => {
          const t = (animT + off) % 1;
          ctx.strokeStyle = `rgba(239,68,68,${(0.85 * (1 - t)).toFixed(2)})`;
          ctx.lineWidth = 2.2;
          ctx.beginPath(); ctx.arc(p.x, p.y, 6 + t * 34, 0, Math.PI * 2); ctx.stroke();
        });
        ctx.fillStyle = '#ef4444'; ctx.font = 'bold 13px sans-serif';
        ctx.fillText('⚔', p.x - 7, p.y + 5);
        if (m.label) { ctx.font = 'bold 9px sans-serif'; ctx.fillStyle = '#fecaca'; ctx.fillText(m.label, p.x + 12, p.y + 3); }
      });
      ctx.restore();
    }

    // 7.6 天候・援蒋・海域名ラベル（拠点/艦隊ラベルの後に配置）
    ctx.save(); deferredLabels.forEach((fn) => fn()); ctx.restore();

    // 8. 地理ラベル・コンパスローズ・海里スケールバー＆倍率・LOD階層表示
    ctx.save();
    const GEO_PRIORITY = { strait: 0, detail: 1, region: 2, medium: 3, wide: 4 };
    [...GEO_LABELS].sort((a, b) => GEO_PRIORITY[a.level] - GEO_PRIORITY[b.level]).forEach((gl) => {
      if ((gl.level === 'wide' && s >= 4.5) || (gl.level === 'medium' && (s < 1.15 || s >= 17)) || (gl.level === 'detail' && s < 6.5) || (gl.level === 'strait' && s < 8.5) || (gl.level === 'region' && (s < 1.6 || s >= 14))) return;
      const p = geoToPixel(gl.lat, gl.lon, w, h), font = gl.level === 'region' ? `600 ${gl.size}px serif` : `italic bold ${gl.size}px serif`;
      ctx.font = font; const tx = p.x - ctx.measureText(gl.label).width * 0.5;
      if (tryPlaceLabel(ctx, gl.label, tx, p.y, font, w, h, occupied, 13, 3, 10)) {
        ctx.fillStyle = gl.level === 'region' ? 'rgba(190,220,190,0.40)' : 'rgba(126,194,234,0.44)';
        ctx.fillText(gl.label, tx, p.y);
      }
    });
    ctx.restore();

    drawCompassRose(ctx, 36, h - 42, 16);

    // 直近ターンの空襲・交戦地点
    (state?.combatMarkers || []).forEach((mk) => {
      const pos = geoToPixel(mk.lat, mk.lon, w, h);
      ctx.save(); ctx.strokeStyle = 'rgba(248,113,113,0.85)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(pos.x, pos.y, 9, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#fca5a5'; ctx.font = '10px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('⚔', pos.x, pos.y + 3.5);
      if (mk.label) { ctx.font = '8.5px sans-serif'; ctx.fillStyle = 'rgba(254,202,202,0.92)'; ctx.fillText(mk.label, pos.x, pos.y + 20); }
      ctx.restore();
    });

    // 出撃中の航空隊（自軍のみ表示。敵航空隊は索敵でしか分からない）
    (state?.airFlights || []).filter((fl) => fl.owner === playerSide).forEach((fl) => {
      const pos = geoToPixel(fl.lat, fl.lon, w, h);
      if (typeof fl.targetLat === 'number') {
        const tp = geoToPixel(fl.targetLat, fl.targetLon, w, h);
        ctx.save(); ctx.strokeStyle = fl.mission === 'recon' ? 'rgba(149,222,100,0.55)' : fl.mission === 'asw' ? 'rgba(45,212,191,0.6)' : 'rgba(255,120,117,0.6)';
        ctx.setLineDash([4, 4]); ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(pos.x, pos.y); ctx.lineTo(tp.x, tp.y); ctx.stroke(); ctx.restore();
      }
      ctx.save(); ctx.fillStyle = fl.mission === 'recon' ? '#95de64' : fl.mission === 'asw' ? '#2dd4bf' : '#ff7875'; ctx.font = '11px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('✈', pos.x, pos.y + 4);
      ctx.font = '8.5px sans-serif'; ctx.fillStyle = 'rgba(220,240,255,0.9)';
      ctx.fillText(fl.shortName || fl.name, pos.x, pos.y + 14); ctx.restore();
    });

    const pxPerNm = (getPpd(w, h) / 60) * s;
    const chosenNm = [25, 50, 100, 150, 200, 300, 500, 1000].find((nm) => nm * pxPerNm >= 48 && nm * pxPerNm <= 120) || 200;
    const sbW = Math.max(30, Math.min(w * 0.28, chosenNm * pxPerNm));
    const sbX = w - sbW - 56, sbY = h - 30;
    ctx.save();
    ctx.strokeStyle = 'rgba(155, 214, 255, 0.72)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(sbX, sbY); ctx.lineTo(sbX + sbW, sbY);
    ctx.moveTo(sbX, sbY - 3.5); ctx.lineTo(sbX, sbY + 2);
    ctx.moveTo(sbX + sbW, sbY - 3.5); ctx.lineTo(sbX + sbW, sbY + 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(155, 214, 255, 0.85)'; ctx.font = '8.5px monospace';
    ctx.fillText('0', sbX - 2, sbY - 5);
    ctx.fillText(`${chosenNm}nm`, sbX + sbW - 22, sbY - 5);
    ctx.restore();

    const lodLabel = maxVisibleTier === 1 ? '広域（主要拠点）' : maxVisibleTier === 2 ? '標準（主要工業都市・港湾）' : '詳細（全鉱山・内陸拠点・鉄道網）';
    const zoomTag = `倍率 x${s.toFixed(1)} | ${lodLabel}`;
    ctx.font = 'bold 9.5px monospace'; const ztw = ctx.measureText(zoomTag).width;
    ctx.fillStyle = 'rgba(6,18,30,0.85)'; ctx.fillRect(w - ztw - 56, h - 22, ztw + 10, 15);
    ctx.fillStyle = 'rgba(155,214,255,0.88)'; ctx.fillText(zoomTag, w - ztw - 51, h - 11);
  }

  function findHitUnit(cx, cy, w, h, bases, allFleets, playerSide = 'JP', eraYear = 1935, eraMonth = 1, opts = {}) {
    // 描画と同じ可視集合・優先度・散らし配置・アニメーション位置で判定し、距離で統一比較する
    const s = view.scale, maxVisibleTier = getMaxVisibleTier(s);
    const selType = opts.selectedType || 'base', selId = opts.selectedId || null;
    const selectedDockedBaseId = selType === 'fleet' ? ((allFleets || []).find((x) => x.id === selId)?.dockedBaseId || null) : null;
    const anim = opts.anim || null;
    const animT = anim ? Math.max(0, Math.min(1, (Date.now() - anim.t0) / (anim.duration || 900))) : 1;
    const animEase = 1 - Math.pow(1 - animT, 3);
    const animPos = (f) => {
      const from = anim?.from?.[f.id];
      if (!from || animT >= 1) return { lat: f.lat, lon: f.lon };
      let dLon = f.lon - from[1]; if (dLon > 180) dLon -= 360; if (dLon < -180) dLon += 360;
      return { lat: from[0] + (f.lat - from[0]) * animEase, lon: from[1] + dLon * animEase };
    };
    const seaFleets = (allFleets || []).filter((f) => !f.dockedBaseId && isStrategicFleetVisible(f, bases, allFleets, playerSide, eraYear, eraMonth) && (f.ships || []).some((sh) => !sh.sunk));
    let best = null, bestScore = Infinity;
    const consider = (score, hit) => { if (score < bestScore) { bestScore = score; best = hit; } };
    computeFleetScreenNodes(seaFleets, w, h, animPos).forEach(({ fleet, x, y }) => {
      const d = Math.hypot(x - cx, y - cy); if (d < 24) consider(d, { type: 'fleet', item: fleet });
    });
    const visibleBases = (bases || []).filter((b) => (selType === 'base' && selId === b.id) || selectedDockedBaseId === b.id || b.groundBattle?.active || (b.tier || 2) <= maxVisibleTier);
    computeBaseScreenNodes(visibleBases, w, h, { playerSide, selId: selType === 'base' ? selId : null, dockedBaseId: selectedDockedBaseId }).forEach((node) => {
      const d = Math.hypot(node.x - cx, node.y - cy);
      if (d < (node.cluster ? 30 : 24)) {
        consider(d, node.cluster
          ? { type: 'base', item: node.base, cluster: node.cluster, lat: node.cluster.reduce((a, b) => a + b.lat, 0) / node.cluster.length, lon: node.cluster.reduce((a, b) => a + b.lon, 0) / node.cluster.length }
          : { type: 'base', item: node.base });
      }
    });
    // ラベル矩形内タップは、そのラベルの対象を選ぶ（マーカー中心に十分近い場合はマーカー優先）
    lastHitRects.forEach((hr) => {
      if (cx >= hr.rect.x - 2 && cx <= hr.rect.x + hr.rect.w + 2 && cy >= hr.rect.y - 2 && cy <= hr.rect.y + hr.rect.h + 2) {
        consider(8, { type: hr.type, item: hr.item });
      }
    });
    return best;
  }

  global.SolomonStrategicMap = { drawStrategicMap, findHitUnit, setView, resetView, getView, focusGeo, geoToPixel, pixelToGeo, resolveDiplomaticColor, computeBaseScreenNodes, baseLabelPriority, clearLastContacts, GEO_LABELS, TERRAIN_REGIONS };
})(window);