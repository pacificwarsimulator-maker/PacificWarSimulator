(function(global) {
  // === 地図投影基準（中心緯度 9.5°S における等距離・実海里準拠投影） ===
  const CENTER_LAT = -9.5;
  const CENTER_LON = 158.6;
  const COS_CENTER_LAT = Math.cos((CENTER_LAT * Math.PI) / 180);
  const SPAN_LON = 20.6;

  // ビュー状態（拡大率・パンオフセット）
  const viewState = {
    scale: 1.0,
    offsetX: 0,
    offsetY: 0
  };

  function setView(nextScale, nextOffsetX, nextOffsetY, baseW, baseH) {
    const clampedScale = Math.max(0.7, Math.min(5.0, Number(nextScale) || 1.0));
    viewState.scale = clampedScale;

    if (typeof nextOffsetX === 'number') {
      viewState.offsetX = nextOffsetX;
    }
    if (typeof nextOffsetY === 'number') {
      viewState.offsetY = nextOffsetY;
    }

    if (baseW && baseH) {
      clampView(baseW, baseH);
    }
  }

  function clampView(baseW, baseH) {
    const maxPanX = baseW * Math.max(0.55, viewState.scale * 0.90);
    const maxPanY = baseH * Math.max(0.55, viewState.scale * 0.90);
    viewState.offsetX = Math.max(-maxPanX, Math.min(maxPanX, viewState.offsetX));
    viewState.offsetY = Math.max(-maxPanY, Math.min(maxPanY, viewState.offsetY));
  }

  function resetView() {
    viewState.scale = 1.0;
    viewState.offsetX = 0;
    viewState.offsetY = 0;
  }

  function getView() {
    return {
      scale: viewState.scale,
      offsetX: viewState.offsetX,
      offsetY: viewState.offsetY
    };
  }

  function getBasePixelsPerDeg(w, h) {
    const availW = Math.max(120, w - 36);
    const availH = Math.max(120, h - 36);
    const byWidth = availW / (SPAN_LON * COS_CENTER_LAT);
    const byHeight = availH / 13.8;
    return Math.min(byWidth, byHeight);
  }

  function geoToWorld(lat, lon, w, h) {
    const ppd = getBasePixelsPerDeg(w, h);
    const dxDeg = (lon - CENTER_LON) * COS_CENTER_LAT;
    const dyDeg = CENTER_LAT - lat;

    return {
      x: w * 0.5 + dxDeg * ppd,
      y: h * 0.5 + dyDeg * ppd
    };
  }

  function worldToScreen(wx, wy, w, h) {
    const cx = w * 0.5;
    const cy = h * 0.5;
    return {
      x: cx + (wx - cx) * viewState.scale + viewState.offsetX,
      y: cy + (wy - cy) * viewState.scale + viewState.offsetY
    };
  }

  function screenToWorld(sx, sy, w, h) {
    const cx = w * 0.5;
    const cy = h * 0.5;
    return {
      x: cx + (sx - cx - viewState.offsetX) / viewState.scale,
      y: cy + (sy - cy - viewState.offsetY) / viewState.scale
    };
  }

  function geoToPixel(lat, lon, w, h) {
    const wp = geoToWorld(lat, lon, w, h);
    return worldToScreen(wp.x, wp.y, w, h);
  }

  function calcNauticalMiles(lat1, lon1, lat2, lon2) {
    const toRad = Math.PI / 180;
    const dLat = (lat2 - lat1) * toRad;
    const dLon = (lon2 - lon1) * toRad;
    const a =
      Math.sin(dLat * 0.5) * Math.sin(dLat * 0.5) +
      Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) *
      Math.sin(dLon * 0.5) * Math.sin(dLon * 0.5);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const earthRadiusNm = 3440.065;
    return Math.round(earthRadiusNm * c);
  }

  function isInsideView(x, y, w, h, margin) {
    const m = (typeof margin === 'number') ? margin : 24;
    return x >= -m && x <= w + m && y >= -m && y <= h + m;
  }

  // === ソロモン海域 拠点データ（実測緯度・経度） ===
  const rawBases = [
    {
      id: 'rabaul',
      name: 'ラバウル',
      short: 'ラバウル',
      owner: 'JP',
      lat: -4.20,
      lon: 152.17,
      labelSide: 'right',
      fuel: 5000,
      supply: 5000,
      airbaseLv: 5,
      portLv: 5,
      note: 'ニューブリテン島北東端・シンプソン湾の主要航空・補給拠点',
      routeTargets: [
        { to: 'buin_shortland', labelOffset: { dx: -44, dy: 4 } }
      ]
    },
    {
      id: 'buin_shortland',
      name: 'ブイン／ショートランド',
      short: 'ブイン/ショートランド',
      owner: 'JP',
      lat: -6.85,
      lon: 155.78,
      labelSide: 'right',
      fuel: 2400,
      supply: 2200,
      airbaseLv: 2,
      portLv: 4,
      note: 'ブーゲンビル南端〜ショートランド諸島の前進泊地',
      routeTargets: [
        { to: 'rabaul' },
        { to: 'new_georgia', labelOffset: { dx: -44, dy: 8 } },
        { to: 'santa_isabel', labelOffset: { dx: 6, dy: -10 } }
      ]
    },
    {
      id: 'santa_isabel',
      name: 'サンタイサベル（レカタ湾）',
      short: 'サンタイサベル',
      owner: 'NEUTRAL',
      lat: -7.95,
      lon: 158.92,
      labelSide: 'right',
      fuel: 0,
      supply: 0,
      airbaseLv: 0,
      portLv: 1,
      note: 'サンタイサベル島北東岸レカタ湾周辺',
      routeTargets: [
        { to: 'buin_shortland' },
        { to: 'tulagi', labelOffset: { dx: 10, dy: -4 } }
      ]
    },
    {
      id: 'new_georgia',
      name: 'ニュージョージア（ムンダ）',
      short: 'ニュージョージア',
      owner: 'NEUTRAL',
      lat: -8.33,
      lon: 157.26,
      labelSide: 'left',
      fuel: 0,
      supply: 0,
      airbaseLv: 0,
      portLv: 1,
      note: 'ニュージョージア島南西端ムンダ（1942年8月時点は飛行場未建設）',
      routeTargets: [
        { to: 'buin_shortland' },
        { to: 'guadalcanal', labelOffset: { dx: -46, dy: 8 } }
      ]
    },
    {
      id: 'tulagi',
      name: 'ツラギ（ガブツ）',
      short: 'ツラギ',
      owner: 'US',
      lat: -9.10,
      lon: 160.15,
      labelSide: 'right',
      fuel: 900,
      supply: 1000,
      airbaseLv: 1,
      portLv: 3,
      note: 'フロリダ諸島南岸・鉄底海峡北側の泊地・水上機基地',
      routeTargets: [
        { to: 'santa_isabel' },
        { to: 'guadalcanal', labelOffset: { dx: 14, dy: -4 } }
      ]
    },
    {
      id: 'guadalcanal',
      name: 'ガダルカナル（ルンガ／ヘンダーソン）',
      short: 'ガダルカナル',
      owner: 'US',
      lat: -9.43,
      lon: 160.05,
      labelSide: 'left',
      fuel: 1500,
      supply: 1600,
      airbaseLv: 3,
      portLv: 2,
      note: 'ルンガ岬周辺のヘンダーソン飛行場をめぐる主戦場',
      routeTargets: [
        { to: 'new_georgia' },
        { to: 'tulagi' },
        { to: 'san_cristobal', labelOffset: { dx: 10, dy: -4 } },
        { to: 'espiritu_santo', labelOffset: { dx: -44, dy: 8 } }
      ]
    },
    {
      id: 'san_cristobal',
      name: 'サンクリストバル（キラキラ）',
      short: 'サンクリストバル',
      owner: 'NEUTRAL',
      lat: -10.45,
      lon: 161.92,
      labelSide: 'right',
      fuel: 0,
      supply: 0,
      airbaseLv: 0,
      portLv: 1,
      note: 'ソロモン諸島南東端・サンクリストバル島',
      routeTargets: [
        { to: 'guadalcanal' },
        { to: 'espiritu_santo', labelOffset: { dx: 10, dy: 0 } }
      ]
    },
    {
      id: 'espiritu_santo',
      name: 'エスピリトゥサント（ルガンビル）',
      short: 'エスピリトゥサント',
      owner: 'US',
      lat: -15.52,
      lon: 167.18,
      labelSide: 'left',
      fuel: 4800,
      supply: 4800,
      airbaseLv: 4,
      portLv: 4,
      note: 'ニューヘブリディーズ諸島・連合軍の南方後方補給拠点',
      routeTargets: [
        { to: 'guadalcanal' },
        { to: 'san_cristobal' }
      ]
    }
  ];

  const bases = rawBases.map(function(b) {
    const routes = b.routeTargets.map(function(rt) {
      const target = rawBases.find(function(x) { return x.id === rt.to; });
      const nm = target ? calcNauticalMiles(b.lat, b.lon, target.lat, target.lon) : 0;
      return {
        to: rt.to,
        nm: nm,
        labelOffset: rt.labelOffset
      };
    });
    const cleanBase = Object.assign({}, b, { routes: routes });
    delete cleanBase.routeTargets;
    return cleanBase;
  });

  function hashNoise(idx, seed) {
    const x = Math.sin(idx * 127.1 + seed * 311.7) * 43758.5453123;
    return (x - Math.floor(x)) * 2 - 1;
  }

  // 制御点列を Catmull-Rom スプライン＋ごく控えめな海岸線ディテールで補間
  function expandCoastPolygon(baseCoords, seed, subdivisions) {
    const n = baseCoords.length;
    if (n < 3) return { coords: baseCoords, bbox: null };

    const steps = subdivisions || 24;
    const dense = [];
    let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;

    for (let i = 0; i < n; i++) {
      const p0 = baseCoords[(i - 1 + n) % n];
      const p1 = baseCoords[i];
      const p2 = baseCoords[(i + 1) % n];
      const p3 = baseCoords[(i + 2) % n];

      const dLat = p2[0] - p0[0];
      const dLon = p2[1] - p0[1];
      const segLen = Math.hypot(dLat, dLon) || 0.01;
      const nLat = -dLon / segLen;
      const nLon = dLat / segLen;

      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        const t2 = t * t;
        const t3 = t2 * t;

        const baseLat = 0.5 * (
          (2 * p1[0]) +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3
        );
        const baseLon = 0.5 * (
          (2 * p1[1]) +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3
        );

        const gIdx = i * steps + s;
        const wave =
          Math.sin(gIdx * 0.55 + seed) * 0.60 +
          hashNoise(gIdx, seed) * 0.40;
        const amp = Math.min(0.012, segLen * 0.016) * Math.sin(Math.PI * t);

        const lat = baseLat + nLat * wave * amp;
        const lon = baseLon + nLon * wave * amp;
        dense.push([lat, lon]);

        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
        if (lon < minLon) minLon = lon;
        if (lon > maxLon) maxLon = lon;
      }
    }

    return {
      coords: dense,
      bbox: { minLat: minLat, maxLat: maxLat, minLon: minLon, maxLon: maxLon }
    };
  }

  // === 実地図（緯度・経度・半島・湾入・列島配列）に忠実な制御点データ ===
  const RAW_ISLAND_SPECS = [
    {
      name: 'ニューブリテン島',
      tier: 'major',
      hasRidges: true,
      seed: 11,
      labelAt: [-5.68, 150.55],
      coords: [
        // 西端（ダンピア海峡・グロスター岬）〜北岸西〜ウィローメズ半島〜キンベ湾〜ガゼレ半島〜ラバウル
        [-5.58, 148.32], [-5.44, 148.58], [-5.40, 148.92], [-5.48, 149.28],
        [-5.44, 149.68], [-5.28, 149.96], [-5.02, 150.06], [-5.06, 150.16],
        [-5.36, 150.15], [-5.48, 150.42], [-5.44, 150.78], [-5.24, 151.08],
        [-4.96, 151.30], [-4.84, 151.56], [-4.58, 151.74], [-4.32, 151.88],
        [-4.16, 152.04], [-4.13, 152.18], [-4.22, 152.21], [-4.20, 152.34],
        [-4.40, 152.42], [-4.66, 152.32], [-4.90, 152.12],
        // 南岸（ワイド湾〜南東岸〜ガスマタ〜アラウェ〜南西岸）
        [-5.12, 152.04], [-5.36, 151.96], [-5.62, 151.74], [-5.88, 151.44],
        [-6.10, 151.08], [-6.24, 150.68], [-6.26, 150.25], [-6.20, 149.80],
        [-6.14, 149.35], [-6.08, 148.92], [-5.88, 148.54]
      ]
    },
    {
      name: 'ニューアイルランド島',
      tier: 'major',
      hasRidges: true,
      seed: 23,
      labelAt: [-3.68, 152.28],
      coords: [
        [-2.58, 150.80], [-2.84, 151.08], [-3.12, 151.38], [-3.40, 151.70],
        [-3.68, 152.02], [-3.96, 152.32], [-4.24, 152.62], [-4.52, 152.88],
        [-4.78, 153.04], [-4.86, 152.92], [-4.64, 152.68], [-4.36, 152.42],
        [-4.08, 152.14], [-3.80, 151.84], [-3.52, 151.54], [-3.24, 151.24],
        [-2.94, 150.98], [-2.68, 150.82]
      ]
    },
    {
      name: 'ブカ島',
      tier: 'minor',
      hasRidges: false,
      seed: 31,
      coords: [
        [-5.02, 154.56], [-5.16, 154.68], [-5.34, 154.68], [-5.41, 154.56],
        [-5.26, 154.48], [-5.08, 154.50]
      ]
    },
    {
      name: 'ブーゲンビル島',
      tier: 'major',
      hasRidges: true,
      seed: 41,
      labelAt: [-6.08, 155.12],
      coords: [
        [-5.45, 154.62], [-5.56, 154.82], [-5.72, 155.04], [-5.90, 155.26],
        [-6.08, 155.48], [-6.26, 155.68], [-6.44, 155.86], [-6.64, 155.96],
        [-6.84, 155.96], [-6.92, 155.84], [-6.82, 155.58], [-6.64, 155.34],
        [-6.46, 155.14], [-6.28, 155.02], [-6.10, 154.92], [-5.92, 154.78],
        [-5.74, 154.66], [-5.56, 154.58]
      ]
    },
    {
      name: 'ショートランド諸島',
      tier: 'minor',
      hasRidges: false,
      seed: 47,
      coords: [
        [-6.98, 155.72], [-7.03, 155.92], [-7.12, 155.94], [-7.13, 155.76], [-7.05, 155.68]
      ]
    },
    {
      name: 'チョイセル島',
      tier: 'major',
      hasRidges: true,
      seed: 53,
      labelAt: [-6.96, 156.92],
      coords: [
        [-6.62, 156.42], [-6.76, 156.68], [-6.90, 156.94], [-7.04, 157.20],
        [-7.20, 157.46], [-7.36, 157.70], [-7.50, 157.84], [-7.56, 157.74],
        [-7.42, 157.48], [-7.24, 157.20], [-7.06, 156.90], [-6.88, 156.62],
        [-6.70, 156.44]
      ]
    },
    {
      name: 'ベララベラ島',
      tier: 'medium',
      hasRidges: true,
      seed: 59,
      coords: [
        [-7.56, 156.52], [-7.66, 156.68], [-7.82, 156.78], [-7.94, 156.72],
        [-7.88, 156.54], [-7.70, 156.46]
      ]
    },
    {
      name: 'コロンバンガラ島',
      tier: 'medium',
      hasRidges: true,
      isCaldera: true,
      seed: 67,
      coords: [
        [-7.89, 157.02], [-7.92, 157.14], [-8.03, 157.16], [-8.07, 157.04], [-7.98, 156.97]
      ]
    },
    {
      name: 'ニュージョージア島',
      tier: 'major',
      hasRidges: true,
      seed: 73,
      labelAt: [-8.18, 157.58],
      coords: [
        [-8.04, 157.28], [-8.02, 157.48], [-8.08, 157.68], [-8.18, 157.86],
        [-8.34, 157.96], [-8.48, 157.90], [-8.46, 157.70], [-8.36, 157.48],
        [-8.32, 157.26], [-8.22, 157.18], [-8.12, 157.22]
      ]
    },
    {
      name: 'レンドバ島',
      tier: 'minor',
      hasRidges: true,
      seed: 79,
      coords: [
        [-8.44, 157.26], [-8.48, 157.38], [-8.62, 157.36], [-8.64, 157.22], [-8.52, 157.20]
      ]
    },
    {
      name: 'バングヌ島',
      tier: 'minor',
      hasRidges: true,
      seed: 83,
      coords: [
        [-8.56, 157.92], [-8.62, 158.08], [-8.76, 158.06], [-8.74, 157.90]
      ]
    },
    {
      name: 'サンタイサベル島',
      tier: 'major',
      hasRidges: true,
      seed: 89,
      labelAt: [-7.92, 158.85],
      coords: [
        [-7.34, 158.14], [-7.48, 158.40], [-7.64, 158.66], [-7.80, 158.94],
        [-7.98, 159.20], [-8.16, 159.46], [-8.36, 159.70], [-8.52, 159.84],
        [-8.60, 159.70], [-8.42, 159.44], [-8.22, 159.16], [-8.02, 158.86],
        [-7.82, 158.56], [-7.62, 158.30], [-7.42, 158.08]
      ]
    },
    {
      name: 'ラッセル諸島',
      tier: 'minor',
      hasRidges: false,
      seed: 97,
      coords: [
        [-9.02, 159.12], [-9.04, 159.26], [-9.14, 159.26], [-9.14, 159.10]
      ]
    },
    {
      name: 'サボ島',
      tier: 'minor',
      hasRidges: true,
      isCaldera: true,
      seed: 101,
      coords: [
        [-9.11, 159.80], [-9.11, 159.85], [-9.16, 159.85], [-9.16, 159.80]
      ]
    },
    {
      name: 'フロリダ諸島',
      tier: 'medium',
      hasRidges: false,
      seed: 103,
      coords: [
        [-8.98, 160.05], [-9.02, 160.24], [-9.12, 160.38], [-9.18, 160.30],
        [-9.12, 160.12], [-9.04, 160.00]
      ]
    },
    {
      name: 'ガダルカナル島',
      tier: 'major',
      hasRidges: true,
      seed: 107,
      labelAt: [-9.66, 160.05],
      coords: [
        [-9.25, 159.62], [-9.35, 159.84], [-9.40, 160.06], [-9.42, 160.24],
        [-9.43, 160.38], [-9.55, 160.58], [-9.70, 160.78], [-9.82, 160.84],
        [-9.92, 160.70], [-9.88, 160.44], [-9.84, 160.16], [-9.80, 159.88],
        [-9.72, 159.66], [-9.56, 159.56], [-9.38, 159.56]
      ]
    },
    {
      name: 'マライタ島',
      tier: 'major',
      hasRidges: true,
      seed: 109,
      labelAt: [-8.95, 160.98],
      coords: [
        [-8.34, 160.56], [-8.54, 160.76], [-8.74, 160.94], [-8.96, 161.14],
        [-9.18, 161.32], [-9.40, 161.50], [-9.62, 161.62], [-9.74, 161.64],
        [-9.70, 161.46], [-9.50, 161.30], [-9.28, 161.12], [-9.04, 160.92],
        [-8.80, 160.72], [-8.56, 160.54], [-8.40, 160.46]
      ]
    },
    {
      name: 'サンクリストバル島',
      tier: 'major',
      hasRidges: true,
      seed: 113,
      labelAt: [-10.58, 161.78],
      coords: [
        [-10.18, 161.26], [-10.32, 161.52], [-10.46, 161.78], [-10.60, 162.04],
        [-10.74, 162.26], [-10.86, 162.36], [-10.94, 162.22], [-10.80, 161.98],
        [-10.66, 161.72], [-10.50, 161.46], [-10.32, 161.26], [-10.22, 161.18]
      ]
    },
    {
      name: 'レンネル島',
      tier: 'medium',
      hasRidges: true,
      isCaldera: true,
      seed: 127,
      labelAt: [-11.65, 160.25],
      coords: [
        [-11.52, 159.95], [-11.58, 160.22], [-11.66, 160.48], [-11.78, 160.52],
        [-11.82, 160.30], [-11.72, 160.04], [-11.60, 159.90]
      ]
    },
    {
      name: 'エスピリトゥサント島',
      tier: 'major',
      hasRidges: true,
      seed: 131,
      labelAt: [-15.18, 166.95],
      coords: [
        [-14.64, 166.64], [-14.88, 166.76], [-15.12, 166.84], [-14.95, 166.96],
        [-14.68, 167.04], [-14.85, 167.16], [-15.10, 167.22], [-15.36, 167.22],
        [-15.56, 167.16], [-15.66, 166.98], [-15.54, 166.80], [-15.32, 166.70],
        [-15.08, 166.62], [-14.84, 166.58]
      ]
    }
  ];

  const ISLAND_FEATURES = RAW_ISLAND_SPECS.map(function(spec) {
    const expanded = expandCoastPolygon(spec.coords, spec.seed || 1, 24);
    return {
      name: spec.name,
      tier: spec.tier,
      hasRidges: !!spec.hasRidges,
      isCaldera: !!spec.isCaldera,
      labelAt: spec.labelAt,
      coords: expanded.coords,
      bbox: expanded.bbox
    };
  });

  const SEA_AND_TACTICAL_LABELS = [
    { ja: '鉄底海峡', lat: -9.24, lon: 159.94, size: 9, level: 'detail', isLandmark: false },
    { ja: 'ニュージョージア海峡 (THE SLOT)', lat: -7.90, lon: 158.05, size: 10, level: 'medium', isLandmark: false },
    { ja: 'インディスペンサブル海峡', lat: -9.15, lon: 160.75, size: 9, level: 'detail', isLandmark: false },
    { ja: 'SOLOMON SEA', lat: -8.60, lon: 154.60, size: 11, level: 'wide', isLandmark: false },
    { ja: 'CORAL SEA', lat: -13.20, lon: 155.20, size: 11, level: 'wide', isLandmark: false },
    { ja: 'エスペランス岬', lat: -9.25, lon: 159.62, size: 8.5, level: 'detail', isLandmark: true },
    { ja: 'ルンガ岬', lat: -9.40, lon: 160.04, size: 8.5, level: 'detail', isLandmark: true },
    { ja: 'タイボ岬', lat: -9.43, lon: 160.36, size: 8.5, level: 'detail', isLandmark: true }
  ];

  function getBaseById(id) {
    return bases.find(function(b) { return b.id === id; });
  }

  function ownerLabel(owner) {
    if (owner === 'JP') return '日本軍';
    if (owner === 'US') return '米軍';
    return '未占領／中立';
  }

  function ownerColor(owner) {
    if (owner === 'JP') return '#ff6b6b';
    if (owner === 'US') return '#5ca8ff';
    return '#93a8bd';
  }

  function isBboxNearView(bbox, w, h) {
    if (!bbox) return true;
    const p1 = geoToPixel(bbox.maxLat + 0.3, bbox.minLon - 0.3, w, h);
    const p2 = geoToPixel(bbox.minLat - 0.3, bbox.maxLon + 0.3, w, h);
    const minX = Math.min(p1.x, p2.x);
    const maxX = Math.max(p1.x, p2.x);
    const minY = Math.min(p1.y, p2.y);
    const maxY = Math.max(p1.y, p2.y);
    return !(maxX < 0 || minX > w || maxY < 0 || minY > h);
  }

  function traceScreenPoly(ctx, pts, cx, cy, scaleRatio, stride) {
    if (!pts || pts.length < 3) return;
    const step = stride || 1;
    ctx.beginPath();
    let started = false;
    for (let i = 0; i < pts.length; i += step) {
      const p = pts[i];
      const x = (typeof cx === 'number' && typeof scaleRatio === 'number')
        ? cx + (p.x - cx) * scaleRatio
        : p.x;
      const y = (typeof cy === 'number' && typeof scaleRatio === 'number')
        ? cy + (p.y - cy) * scaleRatio
        : p.y;
      if (!started) {
        ctx.moveTo(x, y);
        started = true;
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.closePath();
  }

  function drawIslandFeature(ctx, isl, w, h, occupiedRects) {
    if (viewState.scale < 1.15 && isl.tier === 'minor') return;
    if (!isBboxNearView(isl.bbox, w, h)) return;

    const stride = viewState.scale >= 2.2 ? 1 : 2;
    const pts = [];
    for (let i = 0; i < isl.coords.length; i += stride) {
      pts.push(geoToPixel(isl.coords[i][0], isl.coords[i][1], w, h));
    }
    if (pts.length < 3) return;

    const shelfOuter = Math.max(4.0, 8.5 * Math.sqrt(viewState.scale));
    const reefOuter = Math.max(2.0, 4.0 * Math.sqrt(viewState.scale));

    let sumX = 0, sumY = 0;
    for (let i = 0; i < pts.length; i++) {
      sumX += pts[i].x;
      sumY += pts[i].y;
    }
    const cenX = sumX / pts.length;
    const cenY = sumY / pts.length;

    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    traceScreenPoly(ctx, pts);
    ctx.strokeStyle = 'rgba(14, 165, 233, 0.13)';
    ctx.lineWidth = shelfOuter;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(45, 212, 191, 0.22)';
    ctx.lineWidth = reefOuter;
    ctx.stroke();

    traceScreenPoly(ctx, pts);
    ctx.fillStyle = '#0f231d';
    ctx.fill();
    ctx.strokeStyle = isl.tier === 'major' ? '#48a484' : '#357a63';
    ctx.lineWidth = isl.tier === 'major' ? 1.35 : 1.05;
    ctx.stroke();

    if (isl.hasRidges && viewState.scale >= 1.2) {
      const ridgeAlpha = Math.min(1, (viewState.scale - 1.2) / 0.8);
      [0.62, 0.32].forEach(function(r, idx) {
        traceScreenPoly(ctx, pts, cenX, cenY, r);
        ctx.fillStyle = idx === 0
          ? 'rgba(24, 54, 43, ' + (0.45 * ridgeAlpha) + ')'
          : 'rgba(36, 72, 58, ' + (0.36 * ridgeAlpha) + ')';
        ctx.fill();
        ctx.strokeStyle = 'rgba(74, 150, 120, ' + (0.30 * ridgeAlpha) + ')';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      });

      if (isl.isCaldera && viewState.scale >= 1.7) {
        ctx.beginPath();
        ctx.arc(cenX, cenY, Math.max(2.0, 2.2 * viewState.scale), 0, Math.PI * 2);
        ctx.fillStyle = isl.name === 'レンネル島' ? 'rgba(14, 116, 144, 0.55)' : 'rgba(15, 29, 24, 0.80)';
        ctx.fill();
      }
    }
    ctx.restore();

    const showIslandLabel =
      (isl.tier === 'major' && isl.labelAt) ||
      (isl.tier === 'medium' && isl.labelAt && viewState.scale >= 1.45);

    if (showIslandLabel && isl.name) {
      const lp = geoToPixel(isl.labelAt[0], isl.labelAt[1], w, h);
      ctx.save();
      ctx.font = isl.tier === 'major' ? '9.5px sans-serif' : '8.5px sans-serif';
      const tw = ctx.measureText(isl.name).width;
      const rect = { x: lp.x - tw * 0.5 - 2, y: lp.y - 9, w: tw + 4, h: 12 };
      if (canPlaceRect(rect, w, h, occupiedRects)) {
        occupiedRects.push(rect);
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(164, 214, 192, 0.72)';
        ctx.fillText(isl.name, lp.x, lp.y);
      }
      ctx.restore();
    }
  }

  function rectsOverlap(a, b) {
    return !(
      a.x + a.w + 3 < b.x ||
      b.x + b.w + 3 < a.x ||
      a.y + a.h + 2 < b.y ||
      b.y + b.h + 2 < a.y
    );
  }

  function canPlaceRect(rect, w, h, occupiedRects) {
    if (rect.x < 28 || rect.x + rect.w > w - 10 || rect.y < 14 || rect.y + rect.h > h - 22) {
      return false;
    }
    if (rect.x + rect.w > w - 54 && rect.y + rect.h > h - 128) {
      return false;
    }
    return !occupiedRects.some(function(ex) { return rectsOverlap(rect, ex); });
  }

  function getDynamicScaleSpec(w, h) {
    const ppd = getBasePixelsPerDeg(w, h);
    const pxPerNm = (ppd / 60) * viewState.scale;

    const candidates = [25, 50, 100, 150, 200, 300];
    let chosenNm = 150;
    for (let i = 0; i < candidates.length; i++) {
      const px = candidates[i] * pxPerNm;
      if (px >= 54 && px <= 135) {
        chosenNm = candidates[i];
        break;
      }
    }
    return { nm: chosenNm, px: chosenNm * pxPerNm };
  }

  function drawChartFrameAndLabels(ctx, w, h, occupiedRects) {
    ctx.strokeStyle = 'rgba(34, 84, 128, 0.25)';
    ctx.lineWidth = 1;
    ctx.fillStyle = 'rgba(130, 182, 224, 0.58)';
    ctx.font = '9px monospace';

    for (let lat = -4; lat >= -16; lat -= 2) {
      const pLeft = geoToPixel(lat, 145.0, w, h);
      const pRight = geoToPixel(lat, 172.0, w, h);
      ctx.beginPath();
      ctx.moveTo(pLeft.x, pLeft.y);
      ctx.lineTo(pRight.x, pRight.y);
      ctx.stroke();
      if (pLeft.y >= 14 && pLeft.y <= h - 20) {
        ctx.fillText(Math.abs(lat) + '°S', 5, pLeft.y + 3);
      }
    }

    for (let lon = 150; lon <= 168; lon += 4) {
      const pTop = geoToPixel(-2.0, lon, w, h);
      const pBot = geoToPixel(-18.0, lon, w, h);
      ctx.beginPath();
      ctx.moveTo(pTop.x, pTop.y);
      ctx.lineTo(pBot.x, pBot.y);
      ctx.stroke();
      if (pBot.x >= 26 && pBot.x <= w - 56) {
        ctx.fillText(lon + '°E', pBot.x - 14, h - 10);
      }
    }

    for (const lbl of SEA_AND_TACTICAL_LABELS) {
      const visible =
        lbl.level === 'wide' ||
        (lbl.level === 'medium' && viewState.scale >= 1.3) ||
        (lbl.level === 'detail' && viewState.scale >= 2.0);
      if (!visible) continue;

      const sp = geoToPixel(lbl.lat, lbl.lon, w, h);
      ctx.save();
      ctx.font = lbl.isLandmark ? '8.5px sans-serif' : 'bold ' + Math.max(8.5, lbl.size - 1) + 'px sans-serif';
      const tw = ctx.measureText(lbl.ja).width;
      const rect = { x: sp.x - tw * 0.5 - 2, y: sp.y - 9, w: tw + 4, h: 12 };
      if (canPlaceRect(rect, w, h, occupiedRects)) {
        occupiedRects.push(rect);
        ctx.textAlign = 'center';
        ctx.fillStyle = lbl.isLandmark ? 'rgba(146, 206, 182, 0.72)' : 'rgba(116, 184, 224, 0.34)';
        ctx.fillText(lbl.ja, sp.x, sp.y);
      }
      ctx.restore();
    }

    const scaleSpec = getDynamicScaleSpec(w, h);
    const sStartX = 24;
    const sStartY = h - 34;
    const scaleW = Math.max(28, Math.min(w * 0.35, scaleSpec.px));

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
    ctx.fillText(scaleSpec.nm + 'nm', sStartX + scaleW - 14, sStartY - 6);

    ctx.fillStyle = 'rgba(155, 214, 255, 0.75)';
    ctx.fillText('x' + viewState.scale.toFixed(1), w - 38, 18);

    ctx.strokeStyle = 'rgba(72, 138, 196, 0.38)';
    ctx.lineWidth = 1;
    ctx.strokeRect(4, 4, w - 8, h - 8);
  }

  function drawFacilityIndicators(ctx, b, px, py) {
    if (b.airbaseLv > 0) {
      ctx.fillStyle = '#ffe082';
      ctx.font = 'bold 9px sans-serif';
      ctx.fillText('✈' + b.airbaseLv, px - 18, py - 11);
    }
    if (b.portLv > 0) {
      ctx.fillStyle = '#80deea';
      ctx.font = 'bold 9px sans-serif';
      ctx.fillText('⚓' + b.portLv, px + 6, py + 17);
    }
  }

  function drawMap(ctx, w, h, selectedBaseId) {
    ctx.clearRect(0, 0, w, h);

    const occupiedRects = [];

    const baseDrawList = [];
    bases.forEach(function(b) {
      const pos = geoToPixel(b.lat, b.lon, w, h);
      if (!isInsideView(pos.x, pos.y, w, h, 24)) return;
      const isSelected = b.id === selectedBaseId;
      ctx.font = isSelected ? 'bold 11.5px sans-serif' : '11px sans-serif';
      const textWidth = ctx.measureText(b.short).width;
      let tx = pos.x + 12;
      let ty = pos.y + 4;
      if (b.labelSide === 'left') {
        tx = pos.x - textWidth - 12;
      } else if (b.labelSide === 'top') {
        tx = pos.x - textWidth / 2;
        ty = pos.y - 15;
      }
      const rect = { x: tx - 2, y: ty - 10, w: textWidth + 4, h: 14 };
      const showLabel = canPlaceRect(rect, w, h, occupiedRects);
      if (showLabel) {
        occupiedRects.push(rect);
      }
      baseDrawList.push({
        base: b,
        px: pos.x,
        py: pos.y,
        isSelected: isSelected,
        tx: tx,
        ty: ty,
        textWidth: textWidth,
        showLabel: showLabel
      });
    });

    drawChartFrameAndLabels(ctx, w, h, occupiedRects);

    ISLAND_FEATURES.forEach(function(isl) {
      drawIslandFeature(ctx, isl, w, h, occupiedRects);
    });

    const drawnPairs = new Set();
    bases.forEach(function(b) {
      const p1 = geoToPixel(b.lat, b.lon, w, h);
      b.routes.forEach(function(r) {
        const target = getBaseById(r.to);
        if (!target) return;
        const pairKey = [b.id, target.id].sort().join('--');
        if (drawnPairs.has(pairKey)) return;
        drawnPairs.add(pairKey);

        const p2 = geoToPixel(target.lat, target.lon, w, h);
        const isConnected = (b.id === selectedBaseId || target.id === selectedBaseId);

        ctx.strokeStyle = isConnected ? '#64d2ff' : 'rgba(68, 122, 170, 0.38)';
        ctx.lineWidth = isConnected ? 2.4 : 1.2;
        ctx.setLineDash(isConnected ? [7, 3] : [5, 4]);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
        ctx.setLineDash([]);

        const segLen = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        if (segLen < 34) return;

        const off = r.labelOffset || { dx: 4, dy: -4 };
        const lx = (p1.x + p2.x) / 2 + off.dx;
        const ly = (p1.y + p2.y) / 2 + off.dy;
        const labelText = r.nm + 'nm';
        ctx.font = isConnected ? 'bold 10px sans-serif' : '10px sans-serif';
        const tw = ctx.measureText(labelText).width;
        const rect = { x: lx - 2, y: ly - 10, w: tw + 4, h: 13 };
        if (!canPlaceRect(rect, w, h, occupiedRects)) return;
        occupiedRects.push(rect);

        ctx.fillStyle = isConnected ? 'rgba(10, 32, 52, 0.92)' : 'rgba(5, 15, 25, 0.78)';
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);

        ctx.fillStyle = isConnected ? '#b8efff' : '#7ea3c4';
        ctx.fillText(labelText, lx, ly);
      });
    });

    baseDrawList.forEach(function(item) {
      const b = item.base;
      const px = item.px;
      const py = item.py;

      if (item.isSelected) {
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(px, py, 15, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255, 209, 102, 0.45)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(px, py, 20, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = ownerColor(b.owner);
      ctx.beginPath();
      ctx.arc(px, py, 7.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#050e17';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      drawFacilityIndicators(ctx, b, px, py);

      if (!item.showLabel) return;
      ctx.font = item.isSelected ? 'bold 11.5px sans-serif' : '11px sans-serif';
      ctx.fillStyle = 'rgba(4, 12, 20, 0.82)';
      ctx.fillRect(item.tx - 2, item.ty - 10, item.textWidth + 4, 14);

      ctx.fillStyle = item.isSelected ? '#fff3c4' : '#e8f4ff';
      ctx.fillText(b.short, item.tx, item.ty);
    });
  }

  function findHitBase(clickX, clickY, width, height) {
    let hitBase = null;
    let minDist = 26;

    bases.forEach(function(b) {
      const pos = geoToPixel(b.lat, b.lon, width, height);
      if (!isInsideView(pos.x, pos.y, width, height, 24)) return;
      const dx = pos.x - clickX;
      const dy = pos.y - clickY;
      const dist = Math.hypot(dx, dy);
      if (dist < minDist) {
        minDist = dist;
        hitBase = b;
      }
    });

    return hitBase;
  }

  global.SolomonMap = {
    bases: bases,
    getBaseById: getBaseById,
    ownerLabel: ownerLabel,
    drawMap: drawMap,
    findHitBase: findHitBase,
    setView: setView,
    resetView: resetView,
    getView: getView,
    screenToWorld: screenToWorld,
    worldToScreen: worldToScreen
  };
})(window);
