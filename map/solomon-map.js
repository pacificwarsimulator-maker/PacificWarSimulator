(function(global) {
  const CENTER_LAT = -8.55;
  const CENTER_LON = 158.45;
  const COS_CENTER_LAT = Math.cos((CENTER_LAT * Math.PI) / 180);
  const SPAN_LON = 11.4;
  const MIN_MAP_SCALE = 0.42;
  const MAX_MAP_SCALE = 12.0;

  const viewState = { scale: 1.0, offsetX: 0, offsetY: 0 };

  function clampView(baseW, baseH) {
    const maxPanX = baseW * 0.5 * Math.max(0.25, viewState.scale - 0.25);
    const maxPanY = baseH * 0.5 * Math.max(0.25, viewState.scale - 0.25);
    viewState.offsetX = Math.max(-maxPanX, Math.min(maxPanX, viewState.offsetX));
    viewState.offsetY = Math.max(-maxPanY, Math.min(maxPanY, viewState.offsetY));
  }

  function setView(nextScale, nextOffsetX, nextOffsetY, baseW, baseH) {
    viewState.scale = Math.max(MIN_MAP_SCALE, Math.min(MAX_MAP_SCALE, Number(nextScale) || 1.0));
    if (typeof nextOffsetX === 'number') viewState.offsetX = nextOffsetX;
    if (typeof nextOffsetY === 'number') viewState.offsetY = nextOffsetY;
    if (baseW && baseH) clampView(baseW, baseH);
  }

  function resetView() {
    viewState.scale = 1.0;
    viewState.offsetX = 0;
    viewState.offsetY = 0;
  }

  function getView() {
    return { scale: viewState.scale, offsetX: viewState.offsetX, offsetY: viewState.offsetY };
  }

  function getBasePixelsPerDeg(w, h) {
    return Math.min(
      Math.max(120, w - 36) / (SPAN_LON * COS_CENTER_LAT),
      Math.max(120, h - 36) / 7.8
    );
  }

  function geoToWorld(lat, lon, w, h) {
    const ppd = getBasePixelsPerDeg(w, h);
    return {
      x: w * 0.5 + (lon - CENTER_LON) * COS_CENTER_LAT * ppd,
      y: h * 0.5 + (CENTER_LAT - lat) * ppd
    };
  }

  function worldToGeo(wx, wy, w, h) {
    const ppd = getBasePixelsPerDeg(w, h);
    return {
      lat: CENTER_LAT - (wy - h * 0.5) / ppd,
      lon: CENTER_LON + (wx - w * 0.5) / (COS_CENTER_LAT * ppd)
    };
  }

  function worldToScreen(wx, wy, w, h) {
    const cx = w * 0.5, cy = h * 0.5;
    return {
      x: cx + (wx - cx) * viewState.scale + viewState.offsetX,
      y: cy + (wy - cy) * viewState.scale + viewState.offsetY
    };
  }

  function screenToWorld(sx, sy, w, h) {
    const cx = w * 0.5, cy = h * 0.5;
    return {
      x: cx + (sx - cx - viewState.offsetX) / viewState.scale,
      y: cy + (sy - cy - viewState.offsetY) / viewState.scale
    };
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
    const nextScale = Math.max(MIN_MAP_SCALE, Math.min(MAX_MAP_SCALE, targetScale || viewState.scale));
    viewState.scale = nextScale;
    const wp = geoToWorld(lat, lon, w, h);
    const cx = w * 0.5, cy = h * 0.5;
    viewState.offsetX = -(wp.x - cx) * nextScale;
    viewState.offsetY = -(wp.y - cy) * nextScale;
    clampView(w, h);
  }

  function isInsideView(x, y, w, h, margin = 32) {
    return x >= -margin && x <= w + margin && y >= -margin && y <= h + margin;
  }

  function resolveOwnerColor(owner) {
    if (global.SolomonLogistics && typeof global.SolomonLogistics.ownerColor === 'function') {
      return global.SolomonLogistics.ownerColor(owner);
    }
    return owner === 'JP' ? '#ff6b6b' : owner === 'US' ? '#5ca8ff' : '#93a8bd';
  }

  function hashNoise(idx, seed) {
    const x = Math.sin(idx * 127.1 + seed * 311.7) * 43758.5453123;
    return (x - Math.floor(x)) * 2 - 1;
  }

  function expandCoastPolygon(baseCoords, seed, subdivisions = 12, tension = 0.45) {
    const n = baseCoords.length;
    if (n < 3) return { coords: baseCoords, bbox: null };

    const dense = [];
    let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;

    for (let i = 0; i < n; i++) {
      const p0 = baseCoords[(i - 1 + n) % n];
      const p1 = baseCoords[i];
      const p2 = baseCoords[(i + 1) % n];
      const p3 = baseCoords[(i + 2) % n];

      const dLat = p2[0] - p0[0], dLon = p2[1] - p0[1];
      const segLen = Math.hypot(dLat, dLon) || 0.01;
      const nLat = -dLon / segLen, nLon = dLat / segLen;

      const m1Lat = tension * (p2[0] - p0[0]);
      const m1Lon = tension * (p2[1] - p0[1]);
      const m2Lat = tension * (p3[0] - p1[0]);
      const m2Lon = tension * (p3[1] - p1[1]);

      for (let s = 0; s < subdivisions; s++) {
        const t = s / subdivisions, t2 = t * t, t3 = t2 * t;
        const h00 = 2 * t3 - 3 * t2 + 1;
        const h10 = t3 - 2 * t2 + t;
        const h01 = -2 * t3 + 3 * t2;
        const h11 = t3 - t2;

        const baseLat = h00 * p1[0] + h10 * m1Lat + h01 * p2[0] + h11 * m2Lat;
        const baseLon = h00 * p1[1] + h10 * m1Lon + h01 * p2[1] + h11 * m2Lon;

        const gIdx = i * subdivisions + s;
        const wave = Math.sin(gIdx * 0.68 + seed) * 0.6 + hashNoise(gIdx, seed) * 0.4;
        const amp = Math.min(0.0042, segLen * 0.007) * Math.sin(Math.PI * t);

        const lat = baseLat + nLat * wave * amp;
        const lon = baseLon + nLon * wave * amp;
        dense.push([lat, lon]);
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
        if (lon < minLon) minLon = lon;
        if (lon > maxLon) maxLon = lon;
      }
    }

    return { coords: dense, bbox: { minLat, maxLat, minLon, maxLon } };
  }

  const BATHYMETRY_FEATURES = [
    {
      type: 'trench',
      coords: [
        [-6.45, 148.40], [-6.65, 150.20], [-6.40, 152.10], [-5.60, 153.50], [-6.35, 154.35],
        [-7.35, 155.30], [-8.55, 156.55], [-9.65, 158.40], [-10.65, 160.35], [-11.45, 162.40],
        [-12.10, 162.10], [-11.20, 160.05], [-10.15, 158.10], [-8.95, 156.10], [-7.65, 154.75],
        [-6.65, 153.75], [-6.05, 153.20], [-6.85, 151.90], [-7.10, 150.00], [-6.85, 148.20]
      ]
    },
    {
      type: 'shelf',
      coords: [
        [-7.45, 156.42], [-7.58, 156.92], [-7.82, 157.32], [-7.95, 157.82], [-8.28, 158.18],
        [-8.78, 158.32], [-8.95, 158.08], [-8.88, 157.42], [-8.68, 157.12], [-8.28, 156.95],
        [-8.02, 156.45], [-7.65, 156.32]
      ]
    },
    {
      type: 'shelf',
      coords: [
        [-7.18, 157.52], [-7.24, 158.15], [-7.52, 158.42], [-7.75, 158.12], [-7.62, 157.58]
      ]
    },
    {
      type: 'shelf',
      coords: [
        [-8.88, 159.88], [-8.95, 160.48], [-9.28, 160.52], [-9.48, 160.22], [-9.35, 159.72], [-9.06, 159.75]
      ]
    },
    {
      type: 'shelf',
      coords: [
        [-12.22, 159.95], [-12.35, 160.38], [-12.68, 160.58], [-12.78, 160.32], [-12.48, 159.92]
      ]
    }
  ];

  const RAW_ISLAND_SPECS = [
    {
      name: 'ニューブリテン島', tier: 'major', seed: 11, labelAt: [-5.78, 150.45],
      spine: [[-5.65, 148.55], [-5.68, 149.35], [-5.78, 150.25], [-5.62, 151.15], [-5.08, 151.78], [-4.52, 152.12]],
      coords: [
        [-5.62, 148.30], [-5.46, 148.52], [-5.42, 148.85], [-5.52, 149.18], [-5.54, 149.55], [-5.45, 149.85],
        [-5.25, 149.98], [-5.00, 150.03], [-4.96, 150.14], [-5.18, 150.15], [-5.45, 150.12], [-5.56, 150.32],
        [-5.52, 150.65], [-5.38, 150.95], [-5.12, 151.15], [-4.95, 151.32], [-4.86, 151.55], [-4.65, 151.68],
        [-4.40, 151.82], [-4.22, 151.96], [-4.12, 152.12], [-4.16, 152.20], [-4.24, 152.16], [-4.22, 152.34],
        [-4.38, 152.40], [-4.62, 152.32], [-4.85, 152.16], [-5.05, 152.06], [-5.28, 152.02], [-5.52, 151.88],
        [-5.78, 151.62], [-6.02, 151.28], [-6.20, 150.90], [-6.28, 150.48], [-6.25, 150.02], [-6.18, 149.55],
        [-6.12, 149.10], [-6.02, 148.70], [-5.84, 148.42]
      ]
    },
    {
      name: 'ニューアイルランド島', tier: 'major', seed: 23, labelAt: [-3.65, 152.22],
      spine: [[-2.75, 150.95], [-3.35, 151.62], [-3.98, 152.28], [-4.62, 152.86]],
      coords: [
        [-2.55, 150.78], [-2.78, 151.05], [-3.05, 151.34], [-3.32, 151.64], [-3.60, 151.95], [-3.88, 152.26],
        [-4.16, 152.58], [-4.45, 152.86], [-4.72, 153.04], [-4.86, 152.94], [-4.78, 152.76], [-4.54, 152.62],
        [-4.26, 152.54], [-3.98, 152.36], [-3.70, 152.02], [-3.42, 151.68], [-3.14, 151.34], [-2.86, 151.02],
        [-2.64, 150.80]
      ]
    },
    {
      name: 'デューク・オブ・ヨーク諸島', tier: 'minor', seed: 27,
      coords: [[-4.13, 152.43], [-4.15, 152.50], [-4.22, 152.49], [-4.20, 152.42]]
    },
    {
      name: 'ブカ島', tier: 'minor', seed: 31,
      coords: [[-5.01, 154.55], [-5.14, 154.68], [-5.32, 154.69], [-5.41, 154.58], [-5.34, 154.48], [-5.16, 154.47]]
    },
    {
      name: 'ブーゲンビル島', tier: 'major', seed: 41, labelAt: [-6.12, 155.15],
      spine: [[-5.62, 154.76], [-6.02, 155.15], [-6.42, 155.52], [-6.72, 155.78]],
      coords: [
        [-5.44, 154.60], [-5.54, 154.82], [-5.68, 155.02], [-5.84, 155.22], [-6.02, 155.44], [-6.18, 155.62],
        [-6.36, 155.78], [-6.54, 155.94], [-6.74, 155.98], [-6.88, 155.92], [-6.91, 155.76], [-6.84, 155.54],
        [-6.72, 155.34], [-6.56, 155.18], [-6.42, 155.16], [-6.32, 155.08], [-6.26, 154.96], [-6.12, 154.88],
        [-5.94, 154.78], [-5.76, 154.65], [-5.58, 154.54]
      ]
    },
    {
      name: 'ショートランド諸島', tier: 'minor', seed: 47,
      coords: [[-6.99, 155.70], [-7.02, 155.88], [-7.11, 155.92], [-7.13, 155.76], [-7.06, 155.66]]
    },
    {
      name: 'チョイセル島', tier: 'major', seed: 53, labelAt: [-6.98, 156.95],
      spine: [[-6.72, 156.55], [-7.05, 157.05], [-7.38, 157.58]],
      coords: [
        [-6.60, 156.40], [-6.74, 156.66], [-6.88, 156.92], [-7.04, 157.18], [-7.20, 157.44], [-7.36, 157.68],
        [-7.50, 157.84], [-7.56, 157.74], [-7.44, 157.52], [-7.28, 157.24], [-7.12, 156.96], [-6.95, 156.70],
        [-6.78, 156.46], [-6.66, 156.38]
      ]
    },
    {
      name: 'ワジーナ島', tier: 'minor', seed: 55,
      coords: [[-7.41, 157.68], [-7.44, 157.82], [-7.51, 157.80], [-7.49, 157.66]]
    },
    {
      name: 'ベララベラ島', tier: 'medium', seed: 59,
      spine: [[-7.62, 156.56], [-7.84, 156.68]],
      coords: [
        [-7.52, 156.52], [-7.62, 156.68], [-7.78, 156.78], [-7.94, 156.74], [-7.92, 156.58],
        [-7.78, 156.48], [-7.62, 156.44]
      ]
    },
    {
      name: 'ラノンガ島', tier: 'minor', seed: 63,
      coords: [[-7.96, 156.52], [-8.04, 156.58], [-8.14, 156.56], [-8.08, 156.49]]
    },
    {
      name: 'コロンバンガラ島', tier: 'medium', isCaldera: true, seed: 67,
      coords: [
        [-7.88, 157.02], [-7.91, 157.14], [-8.02, 157.18], [-8.08, 157.08], [-8.04, 156.97], [-7.94, 156.96]
      ]
    },
    {
      name: 'ニュージョージア島', tier: 'major', seed: 73, labelAt: [-8.22, 157.62],
      spine: [[-8.12, 157.32], [-8.24, 157.64], [-8.38, 157.88]],
      coords: [
        [-8.03, 157.26], [-8.00, 157.44], [-8.06, 157.62], [-8.14, 157.80], [-8.26, 157.96], [-8.42, 158.02],
        [-8.50, 157.92], [-8.44, 157.76], [-8.36, 157.62], [-8.34, 157.44], [-8.33, 157.25], [-8.24, 157.16],
        [-8.14, 157.18]
      ]
    },
    {
      name: 'レンドバ島', tier: 'minor', seed: 79,
      spine: [[-8.46, 157.30], [-8.60, 157.28]],
      coords: [[-8.42, 157.26], [-8.46, 157.38], [-8.60, 157.36], [-8.65, 157.24], [-8.54, 157.20]]
    },
    {
      name: 'テテバレ島', tier: 'minor', seed: 81,
      coords: [[-8.67, 157.46], [-8.71, 157.68], [-8.79, 157.66], [-8.76, 157.45]]
    },
    {
      name: 'バングヌ島', tier: 'minor', seed: 83,
      spine: [[-8.60, 157.96], [-8.72, 158.00]],
      coords: [[-8.55, 157.92], [-8.61, 158.08], [-8.75, 158.06], [-8.74, 157.90]]
    },
    {
      name: 'ガトカエ島', tier: 'minor', seed: 82,
      coords: [[-8.73, 158.05], [-8.77, 158.20], [-8.86, 158.18], [-8.84, 158.04]]
    },
    {
      name: 'サンタイサベル島', tier: 'major', seed: 89, labelAt: [-7.92, 158.88],
      spine: [[-7.42, 158.22], [-7.85, 158.85], [-8.32, 159.52]],
      coords: [
        [-7.30, 158.10], [-7.42, 158.34], [-7.58, 158.60], [-7.75, 158.88], [-7.94, 159.16], [-8.14, 159.44],
        [-8.34, 159.68], [-8.50, 159.84], [-8.58, 159.74], [-8.46, 159.54], [-8.38, 159.46], [-8.28, 159.26],
        [-8.08, 158.96], [-7.88, 158.66], [-7.68, 158.38], [-7.48, 158.14], [-7.36, 158.04]
      ]
    },
    {
      name: 'ラッセル諸島', tier: 'minor', seed: 97,
      coords: [[-9.01, 159.10], [-9.03, 159.26], [-9.13, 159.27], [-9.14, 159.12], [-9.08, 159.08]]
    },
    {
      name: 'サボ島', tier: 'minor', isCaldera: true, seed: 101,
      coords: [[-9.11, 159.80], [-9.11, 159.85], [-9.16, 159.85], [-9.16, 159.80]]
    },
    {
      name: 'フロリダ諸島', tier: 'medium', seed: 103,
      spine: [[-9.02, 160.08], [-9.10, 160.28]],
      coords: [
        [-8.97, 160.02], [-9.00, 160.22], [-9.08, 160.38], [-9.17, 160.36], [-9.14, 160.22],
        [-9.11, 160.12], [-9.06, 159.98]
      ]
    },
    {
      name: 'ガダルカナル島', tier: 'major', seed: 107, labelAt: [-9.66, 160.05],
      spine: [[-9.46, 159.72], [-9.68, 160.08], [-9.78, 160.56]],
      coords: [
        [-9.24, 159.58], [-9.32, 159.76], [-9.39, 159.96], [-9.39, 160.06], [-9.42, 160.22], [-9.43, 160.40],
        [-9.52, 160.58], [-9.66, 160.78], [-9.78, 160.86], [-9.88, 160.82], [-9.92, 160.64], [-9.88, 160.38],
        [-9.84, 160.10], [-9.78, 159.82], [-9.68, 159.62], [-9.52, 159.54], [-9.36, 159.54]
      ]
    },
    {
      name: 'マライタ島', tier: 'major', seed: 109, labelAt: [-8.95, 160.98],
      spine: [[-8.48, 160.66], [-8.95, 161.04], [-9.44, 161.42]],
      coords: [
        [-8.32, 160.55], [-8.50, 160.74], [-8.70, 160.92], [-8.92, 161.12], [-9.14, 161.30], [-9.36, 161.48],
        [-9.56, 161.60], [-9.64, 161.56], [-9.54, 161.38], [-9.34, 161.20], [-9.12, 161.00], [-8.88, 160.80],
        [-8.64, 160.62], [-8.42, 160.48]
      ]
    },
    {
      name: 'マラマシケ島', tier: 'minor', seed: 111,
      coords: [[-9.58, 161.46], [-9.66, 161.58], [-9.78, 161.56], [-9.74, 161.42], [-9.64, 161.42]]
    },
    {
      name: 'サンクリストバル島', tier: 'major', seed: 113, labelAt: [-10.58, 161.78],
      spine: [[-10.30, 161.40], [-10.58, 161.82], [-10.82, 162.20]],
      coords: [
        [-10.18, 161.26], [-10.30, 161.50], [-10.44, 161.76], [-10.58, 162.02], [-10.72, 162.24], [-10.84, 162.36],
        [-10.94, 162.24], [-10.82, 162.00], [-10.68, 161.74], [-10.52, 161.48], [-10.34, 161.28], [-10.22, 161.18]
      ]
    },
    {
      name: 'レンネル島', tier: 'medium', isCaldera: true, calderaAt: [-11.74, 160.42], seed: 127, labelAt: [-11.65, 160.25],
      coords: [
        [-11.52, 159.95], [-11.58, 160.22], [-11.66, 160.48], [-11.78, 160.52], [-11.82, 160.30],
        [-11.72, 160.04], [-11.60, 159.90]
      ]
    },
    {
      name: 'ベローナ島', tier: 'minor', seed: 129,
      coords: [[-11.27, 159.75], [-11.29, 159.84], [-11.33, 159.83], [-11.31, 159.74]]
    },
    {
      name: 'エスピリトゥサント島', tier: 'major', seed: 131, labelAt: [-15.18, 166.95],
      spine: [[-14.78, 166.70], [-15.22, 166.84], [-15.52, 167.02]],
      coords: [
        [-14.64, 166.64], [-14.88, 166.76], [-15.12, 166.84], [-14.95, 166.96], [-14.68, 167.04], [-14.85, 167.16],
        [-15.10, 167.22], [-15.36, 167.22], [-15.56, 167.16], [-15.66, 166.98], [-15.54, 166.80], [-15.32, 166.70],
        [-15.08, 166.62], [-14.84, 166.58]
      ]
    }
  ];

  const ISLAND_FEATURES = RAW_ISLAND_SPECS.map((spec) => {
    const expanded = expandCoastPolygon(spec.coords, spec.seed || 1, 12, 0.45);
    return {
      name: spec.name,
      tier: spec.tier,
      spine: spec.spine || null,
      isCaldera: !!spec.isCaldera,
      calderaAt: spec.calderaAt || null,
      labelAt: spec.labelAt,
      coords: expanded.coords,
      bbox: expanded.bbox
    };
  });

  function isPointInPolygon(lat, lon, polyCoords) {
    let inside = false;
    for (let i = 0, j = polyCoords.length - 1; i < polyCoords.length; j = i++) {
      const yi = polyCoords[i][0], xi = polyCoords[i][1];
      const yj = polyCoords[j][0], xj = polyCoords[j][1];
      const intersect = ((yi > lat) !== (yj > lat)) &&
        (lon < ((xj - xi) * (lat - yi)) / ((yj - yi) || 1e-12) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function segmentsIntersect(aLat, aLon, bLat, bLon, cLat, cLon, dLat, dLon) {
    const ccw = (p1Lat, p1Lon, p2Lat, p2Lon, p3Lat, p3Lon) =>
      (p3Lat - p1Lat) * (p2Lon - p1Lon) > (p2Lat - p1Lat) * (p3Lon - p1Lon);
    return (
      ccw(aLat, aLon, cLat, cLon, dLat, dLon) !== ccw(bLat, bLon, cLat, cLon, dLat, dLon) &&
      ccw(aLat, aLon, bLat, bLon, cLat, cLon) !== ccw(aLat, aLon, bLat, bLon, dLat, dLon)
    );
  }

  function isPointOnLand(lat, lon) {
    for (const isl of ISLAND_FEATURES) {
      const b = isl.bbox;
      if (b && (lat < b.minLat || lat > b.maxLat || lon < b.minLon || lon > b.maxLon)) continue;
      if (isPointInPolygon(lat, lon, isl.coords)) return isl.name;
    }
    return null;
  }

  function checkRouteLandCollision(geoPoints) {
    if (!geoPoints || geoPoints.length < 2) return { hasCollision: false, islandName: null, segmentIndex: -1 };
    for (let s = 0; s < geoPoints.length - 1; s++) {
      const p1 = geoPoints[s];
      const p2 = geoPoints[s + 1];
      const segMinLat = Math.min(p1[0], p2[0]);
      const segMaxLat = Math.max(p1[0], p2[0]);
      const segMinLon = Math.min(p1[1], p2[1]);
      const segMaxLon = Math.max(p1[1], p2[1]);

      const endIsland = isPointOnLand(p2[0], p2[1]);
      if (endIsland) return { hasCollision: true, islandName: endIsland, segmentIndex: s };

      for (const isl of ISLAND_FEATURES) {
        const b = isl.bbox;
        if (b && (segMaxLat < b.minLat || segMinLat > b.maxLat || segMaxLon < b.minLon || segMinLon > b.maxLon)) continue;
        const poly = isl.coords;
        for (let i = 0; i < poly.length; i++) {
          const c1 = poly[i];
          const c2 = poly[(i + 1) % poly.length];
          if (segmentsIntersect(p1[0], p1[1], p2[0], p2[1], c1[0], c1[1], c2[0], c2[1])) {
            return { hasCollision: true, islandName: isl.name, segmentIndex: s };
          }
        }
      }
    }
    return { hasCollision: false, islandName: null, segmentIndex: -1 };
  }

  const SEA_AND_TACTICAL_LABELS = [
    { ja: '鉄底海峡', lat: -9.24, lon: 159.94, size: 9, level: 'detail', isLandmark: false },
    { ja: 'ニュージョージア海峡 (THE SLOT)', lat: -7.90, lon: 158.05, size: 10, level: 'medium', isLandmark: false },
    { ja: 'インディスペンサブル海峡', lat: -9.15, lon: 160.75, size: 9, level: 'detail', isLandmark: false },
    { ja: 'セントジョージ海峡', lat: -4.55, lon: 152.52, size: 8.5, level: 'detail', isLandmark: false },
    { ja: 'ブーゲンビル海峡', lat: -6.78, lon: 156.18, size: 8.5, level: 'detail', isLandmark: false },
    { ja: 'SOLOMON SEA', lat: -8.60, lon: 154.60, size: 11, level: 'wide', isLandmark: false },
    { ja: 'CORAL SEA', lat: -13.20, lon: 155.20, size: 11, level: 'wide', isLandmark: false },
    { ja: 'NEW BRITAIN TRENCH', lat: -6.68, lon: 150.40, size: 8.5, level: 'medium', isLandmark: false },
    { ja: 'エスペランス岬', lat: -9.24, lon: 159.58, size: 8.5, level: 'detail', isLandmark: true },
    { ja: 'ルンガ岬', lat: -9.39, lon: 160.05, size: 8.5, level: 'detail', isLandmark: true },
    { ja: 'タイボ岬', lat: -9.43, lon: 160.40, size: 8.5, level: 'detail', isLandmark: true }
  ];

  function isBboxNearView(bbox, w, h) {
    if (!bbox) return true;
    const p1 = geoToPixel(bbox.maxLat + 0.3, bbox.minLon - 0.3, w, h);
    const p2 = geoToPixel(bbox.minLat - 0.3, bbox.maxLon + 0.3, w, h);
    return !(
      Math.max(p1.x, p2.x) < 0 || Math.min(p1.x, p2.x) > w ||
      Math.max(p1.y, p2.y) < 0 || Math.min(p1.y, p2.y) > h
    );
  }

  function traceScreenPoly(ctx, pts, stride = 1) {
    if (!pts || pts.length < 3) return;
    ctx.beginPath();
    for (let i = 0; i < pts.length; i += stride) {
      const p = pts[i];
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
  }

  function canPlaceRect(rect, w, h, occupiedRects) {
    const topSafeMargin = w < 480 ? 64 : 36;
    if (rect.x < 28 || rect.x + rect.w > w - 10 || rect.y < topSafeMargin || rect.y + rect.h > h - 22) return false;
    if (rect.x + rect.w > w - 54 && rect.y + rect.h > h - 128) return false;
    return !occupiedRects.some((ex) => !(
      rect.x + rect.w + 3 < ex.x || ex.x + ex.w + 3 < rect.x ||
      rect.y + rect.h + 2 < ex.y || ex.y + ex.h + 2 < rect.y
    ));
  }

  function tryPlaceLabel(ctx, text, x, y, font, w, h, occupiedRects, boxH = 12, padX = 2, topOff = 9) {
    ctx.font = font;
    const tw = ctx.measureText(text).width;
    const rect = { x: x - padX, y: y - topOff, w: tw + padX * 2, h: boxH };
    if (!canPlaceRect(rect, w, h, occupiedRects)) return null;
    occupiedRects.push(rect);
    return rect;
  }

  function drawBathymetry(ctx, w, h) {
    ctx.save();
    ctx.lineJoin = 'round';
    for (const feat of BATHYMETRY_FEATURES) {
      const pts = feat.coords.map((c) => geoToPixel(c[0], c[1], w, h));
      if (pts.length < 3) continue;
      traceScreenPoly(ctx, pts);
      if (feat.type === 'trench') {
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
  }

  function drawIslandFeature(ctx, isl, w, h, occupiedRects) {
    if (viewState.scale < 0.75 && isl.tier === 'minor') return;
    if (!isBboxNearView(isl.bbox, w, h)) return;

    const stride = viewState.scale >= 1.5 ? 1 : 2;
    const pts = [];
    for (let i = 0; i < isl.coords.length; i += stride) {
      pts.push(geoToPixel(isl.coords[i][0], isl.coords[i][1], w, h));
    }
    if (pts.length < 3) return;

    const cenX = pts.reduce((acc, p) => acc + p.x, 0) / pts.length;
    const cenY = pts.reduce((acc, p) => acc + p.y, 0) / pts.length;

    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    traceScreenPoly(ctx, pts);
    ctx.strokeStyle = 'rgba(14, 165, 233, 0.14)';
    ctx.lineWidth = Math.max(3.0, Math.min(18.0, 6.0 * Math.sqrt(viewState.scale)));
    ctx.stroke();

    ctx.strokeStyle = 'rgba(45, 212, 191, 0.24)';
    ctx.lineWidth = Math.max(1.5, Math.min(9.0, 2.8 * Math.sqrt(viewState.scale)));
    ctx.stroke();

    traceScreenPoly(ctx, pts);
    ctx.fillStyle = '#10261f';
    ctx.fill();

    if (isl.spine && isl.spine.length >= 2 && viewState.scale >= 0.8) {
      ctx.save();
      traceScreenPoly(ctx, pts);
      ctx.clip();

      const spinePts = isl.spine.map((sp) => geoToPixel(sp[0], sp[1], w, h));
      const baseW = (isl.tier === 'major' ? 14 : 8) * Math.sqrt(viewState.scale);

      [
        { widthMul: 1.45, color: 'rgba(25, 58, 45, 0.58)' },
        { widthMul: 0.85, color: 'rgba(38, 78, 60, 0.52)' },
        { widthMul: 0.36, color: 'rgba(58, 108, 84, 0.45)' }
      ].forEach((layer) => {
        ctx.beginPath();
        spinePts.forEach((p, idx) => {
          if (idx === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
        ctx.strokeStyle = layer.color;
        ctx.lineWidth = Math.max(2, baseW * layer.widthMul);
        ctx.stroke();
      });
      ctx.restore();
    }

    traceScreenPoly(ctx, pts);
    ctx.strokeStyle = isl.tier === 'major' ? '#4fb28f' : '#39846b';
    ctx.lineWidth = isl.tier === 'major' ? 1.35 : 1.05;
    ctx.stroke();

    if (isl.isCaldera && viewState.scale >= 1.2) {
      const calPos = isl.calderaAt ? geoToPixel(isl.calderaAt[0], isl.calderaAt[1], w, h) : { x: cenX, y: cenY };
      ctx.beginPath();
      ctx.arc(calPos.x, calPos.y, Math.max(2.0, Math.min(14.0, 2.2 * viewState.scale)), 0, Math.PI * 2);
      ctx.fillStyle = isl.name === 'レンネル島' ? 'rgba(14, 116, 144, 0.62)' : 'rgba(13, 26, 21, 0.85)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(79, 178, 143, 0.45)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
    ctx.restore();

    const showLabel = isl.labelAt && (isl.tier === 'major' || (isl.tier === 'medium' && viewState.scale >= 1.1));
    if (showLabel && isl.name) {
      const lp = geoToPixel(isl.labelAt[0], isl.labelAt[1], w, h);
      ctx.save();
      const font = isl.tier === 'major' ? '9.5px sans-serif' : '8.5px sans-serif';
      ctx.font = font;
      const tw = ctx.measureText(isl.name).width;
      if (tryPlaceLabel(ctx, isl.name, lp.x - tw * 0.5, lp.y, font, w, h, occupiedRects)) {
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(176, 224, 202, 0.72)';
        ctx.fillText(isl.name, lp.x, lp.y);
      }
      ctx.restore();
    }
  }

  function drawChartFrameAndLabels(ctx, w, h) {
    ctx.strokeStyle = 'rgba(34, 84, 128, 0.24)';
    ctx.lineWidth = 1;
    ctx.fillStyle = 'rgba(130, 182, 224, 0.62)';
    ctx.font = '9px monospace';

    const topLabelLimit = w < 480 ? 68 : 38;
    const latStep = viewState.scale >= 2.2 ? 1 : 2;
    for (let lat = 0; lat >= -20; lat -= latStep) {
      const pLeft = geoToPixel(lat, 142.0, w, h);
      const pRight = geoToPixel(lat, 176.0, w, h);
      ctx.beginPath();
      ctx.moveTo(pLeft.x, pLeft.y);
      ctx.lineTo(pRight.x, pRight.y);
      ctx.stroke();
      if (pLeft.y >= topLabelLimit && pLeft.y <= h - 20) {
        const label = lat === 0 ? '0°' : `${Math.abs(lat)}°S`;
        ctx.fillText(label, 5, pLeft.y + 3);
      }
    }

    const lonStep = viewState.scale >= 2.2 ? 2 : 4;
    for (let lon = 144; lon <= 174; lon += lonStep) {
      const pTop = geoToPixel(1.0, lon, w, h);
      const pBot = geoToPixel(-21.0, lon, w, h);
      ctx.beginPath();
      ctx.moveTo(pTop.x, pTop.y);
      ctx.lineTo(pBot.x, pBot.y);
      ctx.stroke();
      if (pBot.x >= 26 && pBot.x <= w - 56) ctx.fillText(`${lon}°E`, pBot.x - 14, h - 10);
    }

    const rosePos = geoToPixel(-11.2, 155.2, w, h);
    if (isInsideView(rosePos.x, rosePos.y, w, h, 30)) {
      const r = Math.max(14, Math.min(26, 15 * Math.sqrt(viewState.scale)));
      ctx.save();
      ctx.strokeStyle = 'rgba(110, 175, 225, 0.24)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(rosePos.x, rosePos.y, r, 0, Math.PI * 2);
      ctx.moveTo(rosePos.x - r * 1.2, rosePos.y);
      ctx.lineTo(rosePos.x + r * 1.2, rosePos.y);
      ctx.moveTo(rosePos.x, rosePos.y - r * 1.2);
      ctx.lineTo(rosePos.x, rosePos.y + r * 1.2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(130, 195, 240, 0.42)';
      ctx.font = 'bold 8px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('N', rosePos.x, rosePos.y - r * 1.3);
      ctx.restore();
    }

    const pxPerNm = (getBasePixelsPerDeg(w, h) / 60) * viewState.scale;
    const chosenNm = [10, 25, 50, 100, 150, 200, 300].find((nm) => nm * pxPerNm >= 54 && nm * pxPerNm <= 135) || 100;
    const sStartX = 24, sStartY = h - 34;
    const scaleW = Math.max(28, Math.min(w * 0.35, chosenNm * pxPerNm));

    ctx.strokeStyle = 'rgba(155, 214, 255, 0.78)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(sStartX, sStartY);
    ctx.lineTo(sStartX + scaleW, sStartY);
    ctx.moveTo(sStartX, sStartY - 4);
    ctx.lineTo(sStartX, sStartY + 2);
    ctx.moveTo(sStartX + scaleW, sStartY - 4);
    ctx.lineTo(sStartX + scaleW, sStartY + 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(155, 214, 255, 0.85)';
    ctx.font = '9px monospace';
    ctx.fillText('0', sStartX - 2, sStartY - 6);
    ctx.fillText(`${chosenNm}nm`, sStartX + scaleW - 14, sStartY - 6);

    ctx.fillStyle = 'rgba(155, 214, 255, 0.75)';
    ctx.fillText(`x${viewState.scale.toFixed(1)}`, w - 42, w < 480 ? 74 : 46);

    ctx.strokeStyle = 'rgba(72, 138, 196, 0.38)';
    ctx.lineWidth = 1;
    ctx.strokeRect(4, 4, w - 8, h - 8);
  }

  function drawTacticalAndSeaLabels(ctx, w, h, occupiedRects) {
    for (const lbl of SEA_AND_TACTICAL_LABELS) {
      const visible =
        (lbl.level === 'wide' && viewState.scale < 2.2) ||
        (lbl.level === 'medium' && viewState.scale >= 0.85) ||
        (lbl.level === 'detail' && viewState.scale >= 1.35);
      if (!visible) continue;

      const sp = geoToPixel(lbl.lat, lbl.lon, w, h);
      ctx.save();
      const font = lbl.isLandmark ? 'bold 8.5px sans-serif' : `bold ${Math.max(8.5, lbl.size - 1)}px sans-serif`;
      ctx.font = font;
      const tw = ctx.measureText(lbl.ja).width;
      const rect = tryPlaceLabel(ctx, lbl.ja, sp.x - tw * 0.5, sp.y, font, w, h, occupiedRects, 13, 3, 10);
      if (rect) {
        ctx.textAlign = 'center';
        if (lbl.isLandmark) {
          ctx.fillStyle = 'rgba(4, 12, 20, 0.78)';
          ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
          ctx.fillStyle = 'rgba(176, 232, 208, 0.92)';
        } else {
          ctx.fillStyle = 'rgba(126, 194, 234, 0.42)';
        }
        ctx.fillText(lbl.ja, sp.x, sp.y);
      }
      ctx.restore();
    }
  }

  function placeRingLabel(ctx, text, center, radius, font, color, w, h, occupiedRects) {
    ctx.font = font;
    const candidates = [
      { x: center.x + 6, y: center.y - radius - 3 },
      { x: center.x + 6, y: center.y + radius + 11 },
      { x: center.x + radius * 0.72, y: center.y + radius * 0.72 }
    ];
    for (const pt of candidates) {
      if (tryPlaceLabel(ctx, text, pt.x, pt.y, font, w, h, occupiedRects, 11, 2, 8)) {
        ctx.fillStyle = color;
        ctx.fillText(text, pt.x, pt.y);
        return;
      }
    }
  }

  function drawRangeCircles(ctx, w, h, selectedUnit, unitType, occupiedRects) {
    if (!selectedUnit) return;
    const center = geoToPixel(selectedUnit.lat, selectedUnit.lon, w, h);
    const pxPerNm = (getBasePixelsPerDeg(w, h) / 60) * viewState.scale;
    const font = '9px monospace';

    ctx.save();
    if (unitType === 'fleet') {
      const nm12h = selectedUnit.speedKt * 12;
      const nm24h = selectedUnit.speedKt * 24;
      const r12 = nm12h * pxPerNm;
      const r24 = nm24h * pxPerNm;

      ctx.strokeStyle = 'rgba(100, 210, 255, 0.34)';
      ctx.lineWidth = 1.1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(center.x, center.y, r12, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(100, 210, 255, 0.18)';
      ctx.setLineDash([2, 4]);
      ctx.beginPath();
      ctx.arc(center.x, center.y, r24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      placeRingLabel(ctx, `12h(${nm12h}nm)`, center, r12, font, 'rgba(140, 224, 255, 0.78)', w, h, occupiedRects);
      placeRingLabel(ctx, `24h(${nm24h}nm)`, center, r24, font, 'rgba(140, 224, 255, 0.65)', w, h, occupiedRects);
    } else if (unitType === 'base' && selectedUnit.airbaseLv > 0) {
      const airRangeNm = selectedUnit.airbaseLv * 85;
      const rAir = airRangeNm * pxPerNm;
      ctx.strokeStyle = 'rgba(255, 224, 130, 0.28)';
      ctx.fillStyle = 'rgba(255, 224, 130, 0.04)';
      ctx.lineWidth = 1.1;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(center.x, center.y, rAir, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);

      placeRingLabel(ctx, `航空行動圏(${airRangeNm}nm)`, center, rAir, font, 'rgba(255, 224, 130, 0.82)', w, h, occupiedRects);
    }
    ctx.restore();
  }

  // キャッシュ済みの fleet.collisionIsland を参照し、毎フレームのポリゴン交差計算を回避
  function drawFleetRoutes(ctx, w, h, fleets, selectedFleetId) {
    (fleets || []).forEach((fleet) => {
      if (!fleet.waypoints || fleet.waypoints.length === 0) return;
      const isSelected = fleet.id === selectedFleetId;
      const geoPts = [[fleet.lat, fleet.lon], ...fleet.waypoints];
      const screenPts = geoPts.map((gp) => geoToPixel(gp[0], gp[1], w, h));
      const isInvalid = Boolean(fleet.collisionIsland);

      const baseColor = isInvalid
        ? '#ff4d4f'
        : fleet.owner === 'JP'
          ? (isSelected ? '#ff9f43' : 'rgba(255, 107, 107, 0.55)')
          : (isSelected ? '#54a0ff' : 'rgba(92, 168, 255, 0.55)');

      ctx.save();
      ctx.strokeStyle = baseColor;
      ctx.lineWidth = isSelected ? 2.4 : 1.5;
      ctx.setLineDash(isInvalid ? [4, 3] : [6, 4]);
      ctx.beginPath();
      screenPts.forEach((sp, idx) => {
        if (idx === 0) ctx.moveTo(sp.x, sp.y);
        else ctx.lineTo(sp.x, sp.y);
      });
      ctx.stroke();
      ctx.setLineDash([]);

      for (let i = 1; i < screenPts.length; i++) {
        const wp = screenPts[i];
        ctx.fillStyle = isInvalid ? '#ff4d4f' : '#ffd166';
        ctx.beginPath();
        ctx.arc(wp.x, wp.y, isSelected ? 4.2 : 3.0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#050e17';
        ctx.lineWidth = 1;
        ctx.stroke();

        if (isSelected) {
          ctx.fillStyle = '#fff';
          ctx.font = 'bold 8.5px sans-serif';
          ctx.fillText(String(i), wp.x + 6, wp.y - 4);
        }
      }

      if (isSelected && global.SolomonLogistics) {
        const stats = global.SolomonLogistics.calcFleetRouteStats(fleet);
        const lastPt = screenPts[screenPts.length - 1];
        const previewText = isInvalid
          ? `⚠ 陸地接触(${fleet.collisionIsland})`
          : `${stats.nm}nm / ${stats.hours}h / 燃料-${stats.fuelCost}${stats.outOfFuel ? '(不足!)' : ''}`;

        const font = 'bold 10px sans-serif';
        ctx.font = font;
        const tw = ctx.measureText(previewText).width;
        const topSafe = w < 480 ? 68 : 38;
        const boxX = Math.max(8, Math.min(w - tw - 16, lastPt.x - tw * 0.5));
        const boxY = Math.max(topSafe, Math.min(h - 24, lastPt.y + 18));

        ctx.fillStyle = isInvalid || stats.outOfFuel ? 'rgba(68, 12, 16, 0.94)' : 'rgba(8, 26, 44, 0.92)';
        ctx.fillRect(boxX - 4, boxY - 10, tw + 8, 15);
        ctx.strokeStyle = isInvalid || stats.outOfFuel ? '#ff4d4f' : '#64d2ff';
        ctx.lineWidth = 1;
        ctx.strokeRect(boxX - 4, boxY - 10, tw + 8, 15);

        ctx.fillStyle = isInvalid || stats.outOfFuel ? '#ffd6d6' : '#d8f4ff';
        ctx.fillText(previewText, boxX, boxY + 1);
      }
      ctx.restore();
    });
  }

  function drawFleetUnits(ctx, w, h, fleets, selectedFleetId, occupiedRects) {
    (fleets || []).forEach((fleet) => {
      const pos = geoToPixel(fleet.lat, fleet.lon, w, h);
      if (!isInsideView(pos.x, pos.y, w, h, 36)) return;
      const { x: px, y: py } = pos;
      const isSelected = fleet.id === selectedFleetId;
      const color = resolveOwnerColor(fleet.owner);

      ctx.save();
      if (isSelected) {
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(px, py, 15, 0, Math.PI * 2);
        ctx.stroke();
      }

      const r = 8.5;
      ctx.beginPath();
      ctx.moveTo(px, py - r);
      ctx.lineTo(px + r, py);
      ctx.lineTo(px, py + r);
      ctx.lineTo(px - r, py);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = '#040b12';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.fillStyle = '#05101a';
      ctx.font = 'bold 7.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(fleet.type, px, py + 2.5);
      ctx.textAlign = 'left';

      const font = isSelected ? 'bold 10.5px sans-serif' : '10px sans-serif';
      ctx.font = font;
      const tw = ctx.measureText(fleet.short).width;
      const tx = px - tw * 0.5;
      const ty = py - 14 - (isSelected ? 4 : 0);
      const rect = tryPlaceLabel(ctx, fleet.short, tx, ty, font, w, h, occupiedRects, 13, 3, 9);
      if (rect) {
        ctx.fillStyle = isSelected ? 'rgba(32, 24, 6, 0.92)' : 'rgba(6, 18, 30, 0.86)';
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
        ctx.strokeStyle = isSelected ? '#ffd166' : color;
        ctx.lineWidth = 0.9;
        ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);
        ctx.fillStyle = isSelected ? '#fff3c4' : '#eef7ff';
        ctx.fillText(fleet.short, tx, ty);
      }
      ctx.restore();
    });
  }

  function drawMap(ctx, w, h, state) {
    const baseList = Array.isArray(state?.bases) ? state.bases : (global.SolomonLogistics?.bases || []);
    const fleets = Array.isArray(state?.fleets) ? state.fleets : [];
    const selectedType = state?.selectedType || 'base';
    const selectedId = state?.selectedId || null;
    const phase = state?.phase || 'day';

    ctx.clearRect(0, 0, w, h);

    if (phase === 'night') {
      ctx.fillStyle = 'rgba(1, 4, 11, 0.52)';
      ctx.fillRect(0, 0, w, h);
    } else if (phase === 'twilight') {
      ctx.fillStyle = 'rgba(24, 12, 36, 0.24)';
      ctx.fillRect(0, 0, w, h);
    }

    const occupiedRects = [];

    drawBathymetry(ctx, w, h);
    drawChartFrameAndLabels(ctx, w, h);
    ISLAND_FEATURES.forEach((isl) => drawIslandFeature(ctx, isl, w, h, occupiedRects));
    drawTacticalAndSeaLabels(ctx, w, h, occupiedRects);

    const selectedUnit = selectedType === 'fleet'
      ? fleets.find((f) => f.id === selectedId)
      : baseList.find((b) => b.id === selectedId);
    drawRangeCircles(ctx, w, h, selectedUnit, selectedType, occupiedRects);

    baseList.forEach((b) => {
      const pos = geoToPixel(b.lat, b.lon, w, h);
      if (!isInsideView(pos.x, pos.y, w, h, 32)) return;

      const { x: px, y: py } = pos;
      const isSelected = selectedType === 'base' && b.id === selectedId;

      if (isSelected) {
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(px, py, 14, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = resolveOwnerColor(b.owner);
      ctx.beginPath();
      ctx.arc(px, py, 6.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#050e17';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      if (viewState.scale >= 1.6) {
        ctx.font = 'bold 8.5px sans-serif';
        if (b.airbaseLv > 0) {
          ctx.fillStyle = '#ffe082';
          ctx.fillText(`✈${b.airbaseLv}`, px - 16, py - 10);
        }
        if (b.portLv > 0) {
          ctx.fillStyle = '#80deea';
          ctx.fillText(`⚓${b.portLv}`, px + 6, py + 15);
        }
      }

      const font = isSelected ? 'bold 11px sans-serif' : '10.5px sans-serif';
      ctx.font = font;
      const textWidth = ctx.measureText(b.short).width;
      const zoomPad = Math.min(8, Math.max(0, (viewState.scale - 1.0) * 1.2));

      let tx = px + 11 + zoomPad;
      let ty = py + 4;
      if (b.labelSide === 'left') {
        tx = px - textWidth - 11 - zoomPad;
      } else if (b.labelSide === 'top') {
        tx = px - textWidth * 0.5;
        ty = py - 14 - zoomPad;
      }

      if (isSelected) {
        tx = px - textWidth * 0.5;
        ty = py - 21 - zoomPad * 0.5;
      }

      const rect = tryPlaceLabel(ctx, b.short, tx, ty, font, w, h, occupiedRects, 13, 3, 9);
      if (!rect) return;

      ctx.fillStyle = isSelected ? 'rgba(24, 20, 8, 0.92)' : 'rgba(4, 12, 20, 0.80)';
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);

      if (isSelected) {
        ctx.strokeStyle = 'rgba(255, 209, 102, 0.75)';
        ctx.lineWidth = 1;
        ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);
      }

      ctx.fillStyle = isSelected ? '#fff3c4' : '#d6e9fa';
      ctx.fillText(b.short, tx, ty);
    });

    const selectedFleetId = selectedType === 'fleet' ? selectedId : null;
    drawFleetRoutes(ctx, w, h, fleets, selectedFleetId);
    drawFleetUnits(ctx, w, h, fleets, selectedFleetId, occupiedRects);
  }

  function findHitUnit(clickX, clickY, width, height, basesArg, fleetsArg) {
    const baseList = Array.isArray(basesArg) ? basesArg : (global.SolomonLogistics?.bases || []);
    const fleetList = Array.isArray(fleetsArg) ? fleetsArg : [];
    const hitRadius = Math.min(32, Math.max(22, 24 + (viewState.scale - 1.0) * 1.1));

    let bestHit = null;
    let minDist = hitRadius;

    fleetList.forEach((f) => {
      const pos = geoToPixel(f.lat, f.lon, width, height);
      if (!isInsideView(pos.x, pos.y, width, height, 32)) return;
      const dist = Math.hypot(pos.x - clickX, pos.y - clickY);
      if (dist < minDist) {
        minDist = dist;
        bestHit = { type: 'fleet', item: f };
      }
    });

    if (!bestHit) {
      minDist = hitRadius;
      baseList.forEach((b) => {
        const pos = geoToPixel(b.lat, b.lon, width, height);
        if (!isInsideView(pos.x, pos.y, width, height, 32)) return;
        const dist = Math.hypot(pos.x - clickX, pos.y - clickY);
        if (dist < minDist) {
          minDist = dist;
          bestHit = { type: 'base', item: b };
        }
      });
    }

    return bestHit;
  }

  global.SolomonMap = {
    drawMap,
    findHitUnit,
    setView,
    resetView,
    getView,
    focusGeo,
    screenToWorld,
    worldToScreen,
    geoToPixel,
    pixelToGeo,
    isPointOnLand,
    checkRouteLandCollision
  };
})(window);