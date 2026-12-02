(function(global) {
  // === 地図投影範囲（実際の緯度・経度ベース） ===
  // 経度: 149.8°E 〜 168.5°E / 緯度: 3.5°S 〜 16.5°S
  const MAP_BOUNDS = {
    minLon: 149.8,
    maxLon: 168.5,
    minLat: -3.5,
    maxLat: -16.5
  };

  // ビュー状態（拡大率・パンオフセット）
  const viewState = {
    scale: 1.0,
    offsetX: 0,
    offsetY: 0
  };

  function setView(nextScale, nextOffsetX, nextOffsetY, baseW, baseH) {
    const clampedScale = Math.max(0.7, Math.min(4.5, Number(nextScale) || 1.0));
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
    const maxPanX = baseW * Math.max(0.5, viewState.scale * 0.85);
    const maxPanY = baseH * Math.max(0.5, viewState.scale * 0.85);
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

  // 横向き（w > h）時に縦方向の過大な引き伸ばしを抑える描画領域計算
  function getPlotRect(w, h) {
    const padL = 30;
    const padR = 14;
    const padT = 16;
    const padB = 28;
    const availW = Math.max(80, w - padL - padR);
    const availH = Math.max(80, h - padT - padB);

    if (w > h * 1.15) {
      const targetH = Math.min(availH, availW * 0.68);
      const offsetY = (availH - targetH) * 0.5;
      return {
        left: padL,
        top: padT + offsetY,
        width: availW,
        height: targetH
      };
    }

    return {
      left: padL,
      top: padT,
      width: availW,
      height: availH
    };
  }

  // 緯度・経度 -> ワールド基準ピクセル座標（scale=1, offset=0 のときの座標）
  function geoToWorld(lat, lon, w, h) {
    const plot = getPlotRect(w, h);
    const u = (lon - MAP_BOUNDS.minLon) / (MAP_BOUNDS.maxLon - MAP_BOUNDS.minLon);
    const v = (lat - MAP_BOUNDS.minLat) / (MAP_BOUNDS.maxLat - MAP_BOUNDS.minLat);

    return {
      x: plot.left + u * plot.width,
      y: plot.top + v * plot.height
    };
  }

  // ワールド基準座標 -> 現在の画面(Canvas)ピクセル座標
  function worldToScreen(wx, wy, w, h) {
    const cx = w * 0.5;
    const cy = h * 0.5;
    return {
      x: cx + (wx - cx) * viewState.scale + viewState.offsetX,
      y: cy + (wy - cy) * viewState.scale + viewState.offsetY
    };
  }

  // 画面(Canvas)ピクセル座標 -> ワールド基準座標
  function screenToWorld(sx, sy, w, h) {
    const cx = w * 0.5;
    const cy = h * 0.5;
    return {
      x: cx + (sx - cx - viewState.offsetX) / viewState.scale,
      y: cy + (sy - cy - viewState.offsetY) / viewState.scale
    };
  }

  // 緯度・経度 -> 現在の画面(Canvas)ピクセル座標
  function geoToPixel(lat, lon, w, h) {
    const wp = geoToWorld(lat, lon, w, h);
    return worldToScreen(wp.x, wp.y, w, h);
  }

  // 画面表示範囲内かどうかの判定（マージン付き）
  function isInsideView(x, y, w, h, margin) {
    const m = (typeof margin === 'number') ? margin : 24;
    return x >= -m && x <= w + m && y >= -m && y <= h + m;
  }

  // === ソロモン海域 拠点・航路データ（実緯度・経度） ===
  const bases = [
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
      note: '南東方面作戦の主要航空・補給拠点',
      routes: [
        { to: 'buin_shortland', nm: 290, labelOffset: { dx: -44, dy: 4 } }
      ]
    },
    {
      id: 'buin_shortland',
      name: 'ブイン／ショートランド',
      short: 'ブイン/ショートランド',
      owner: 'JP',
      lat: -6.85,
      lon: 155.75,
      labelSide: 'right',
      fuel: 2400,
      supply: 2200,
      airbaseLv: 2,
      portLv: 4,
      note: 'ブーゲンビル南部の前進基地・泊地',
      routes: [
        { to: 'rabaul', nm: 290 },
        { to: 'new_georgia', nm: 210, labelOffset: { dx: -44, dy: 8 } },
        { to: 'santa_isabel', nm: 250, labelOffset: { dx: 6, dy: -10 } }
      ]
    },
    {
      id: 'santa_isabel',
      name: 'サンタイサベル',
      short: 'サンタイサベル',
      owner: 'NEUTRAL',
      lat: -8.05,
      lon: 159.10,
      labelSide: 'right',
      fuel: 0,
      supply: 0,
      airbaseLv: 0,
      portLv: 1,
      note: '海戦北方の島嶼（哨戒・索敵ライン周辺）',
      routes: [
        { to: 'buin_shortland', nm: 250 },
        { to: 'tulagi', nm: 135, labelOffset: { dx: 10, dy: -4 } }
      ]
    },
    {
      id: 'new_georgia',
      name: 'ニュージョージア',
      short: 'ニュージョージア',
      owner: 'NEUTRAL',
      lat: -8.32,
      lon: 157.30,
      labelSide: 'left',
      fuel: 0,
      supply: 0,
      airbaseLv: 0,
      portLv: 1,
      note: 'スロット中間の島嶼（1942年8月時点は未整備）',
      routes: [
        { to: 'buin_shortland', nm: 210 },
        { to: 'guadalcanal', nm: 185, labelOffset: { dx: -46, dy: 8 } }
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
      note: 'ガダルカナル対岸の泊地・水上機基地',
      routes: [
        { to: 'santa_isabel', nm: 135 },
        { to: 'guadalcanal', nm: 25, labelOffset: { dx: 14, dy: -4 } }
      ]
    },
    {
      id: 'guadalcanal',
      name: 'ガダルカナル（ルンガ／ヘンダーソン）',
      short: 'ガダルカナル',
      owner: 'US',
      lat: -9.43,
      lon: 160.03,
      labelSide: 'left',
      fuel: 1500,
      supply: 1600,
      airbaseLv: 3,
      portLv: 2,
      note: '飛行場をめぐる攻防の主戦場',
      routes: [
        { to: 'new_georgia', nm: 185 },
        { to: 'tulagi', nm: 25 },
        { to: 'san_cristobal', nm: 120, labelOffset: { dx: 10, dy: -4 } },
        { to: 'espiritu_santo', nm: 560, labelOffset: { dx: -44, dy: 8 } }
      ]
    },
    {
      id: 'san_cristobal',
      name: 'サンクリストバル',
      short: 'サンクリストバル',
      owner: 'NEUTRAL',
      lat: -10.55,
      lon: 161.80,
      labelSide: 'right',
      fuel: 0,
      supply: 0,
      airbaseLv: 0,
      portLv: 1,
      note: 'ソロモン諸島南東端の島嶼',
      routes: [
        { to: 'guadalcanal', nm: 120 },
        { to: 'espiritu_santo', nm: 450, labelOffset: { dx: 10, dy: 0 } }
      ]
    },
    {
      id: 'espiritu_santo',
      name: 'エスピリトゥサント',
      short: 'エスピリトゥサント',
      owner: 'US',
      lat: -15.50,
      lon: 167.15,
      labelSide: 'left',
      fuel: 4800,
      supply: 4800,
      airbaseLv: 4,
      portLv: 4,
      note: '連合軍の南方前進・後方補給拠点',
      routes: [
        { to: 'guadalcanal', nm: 560 },
        { to: 'san_cristobal', nm: 450 }
      ]
    }
  ];

  // === SOLOMON CIC v3.7.0 ベース：フラクタル細分化＋実緯度経度 島嶼データ ===
  // フォーマット: 島名|英名|階層(0:major,1:medium,2:minor)|フラグ(1:遮蔽,2:稜線,4:カルデラ)|細分化段数|粗さ|基準緯度,基準経度,dLat,dLon,...
  const ISLANDS_RAW = [
    'ニューブリテン島|NEW BRITAIN|0|3|2|0.20|-5.75,149.85,0.25,0.35,0.30,0.45,0.35,0.40,0.45,0.35,0.40,0.28,0.22,0.18,-0.15,0.12,-0.45,0.02,-0.65,-0.25,-0.55,-0.65,-0.35,-0.85,-0.15,-0.75,0.05,-0.55,-0.15,-0.45,-0.45,-0.65,-0.35,-0.95',
    'ニューアイルランド島|NEW IRELAND|0|3|2|0.18|-2.70,150.85,-0.32,0.32,-0.38,0.38,-0.42,0.42,-0.38,0.36,-0.30,0.28,-0.22,0.18,-0.12,-0.12,0.12,-0.16,0.28,-0.26,0.36,-0.34,0.42,-0.38,0.38,-0.34,0.32,-0.28',
    'ブーゲンビル島|BOUGAINVILLE|0|3|3|0.24|-4.92,154.68,-0.28,0.14,-0.34,0.18,-0.36,0.22,-0.32,0.24,-0.28,0.22,-0.26,0.18,-0.24,0.16,-0.18,0.10,-0.06,0.02,0.14,-0.14,0.28,-0.22,0.34,-0.24,0.36,-0.22,0.32,-0.18,0.28,-0.16,0.24,-0.14,0.18,-0.10',
    'ショートランド諸島|SHORTLAND IS.|1|0|2|0.26|-6.85,155.55,-0.12,0.16,-0.10,0.22,0.06,0.18,0.14,0.04,0.10,-0.16,-0.06,-0.22',
    'チョイセル島|CHOISEUL|0|3|3|0.24|-6.58,156.42,-0.18,0.24,-0.20,0.28,-0.18,0.32,-0.14,0.28,-0.10,0.22,0.08,0.16,0.22,0.06,0.26,-0.14,0.22,-0.26,0.14,-0.28,0.06,-0.24,-0.08,-0.18,-0.18,-0.12',
    'ベララベラ島|VELLA LAVELLA|1|3|3|0.25|-7.55,156.45,-0.14,0.16,-0.12,0.20,0.08,0.18,0.18,0.08,0.14,-0.14,-0.08,-0.20',
    'コロンバンガラ島|KOLOMBANGARA|1|7|2|0.14|-7.95,157.02,-0.08,0.12,0.04,0.14,0.12,0.06,0.08,-0.10,-0.04,-0.14,-0.12,-0.06',
    'ニュージョージア島|NEW GEORGIA|0|3|3|0.26|-8.05,157.28,-0.12,0.22,-0.10,0.28,-0.06,0.32,0.08,0.28,0.18,0.16,0.22,-0.08,0.18,-0.24,0.06,-0.32,-0.08,-0.28,-0.16,-0.18',
    'レンドバ島|RENDOVA|1|3|2|0.22|-8.45,157.25,-0.10,0.16,0.06,0.18,0.14,0.06,0.10,-0.14,-0.06,-0.18',
    'バングヌ諸島|VANGUNU I.|2|3|3|0.25|-8.58,157.88,-0.08,0.16,0.06,0.16,0.12,0.06,0.08,-0.12,-0.06,-0.16',
    'サンタイサベル島|SANTA ISABEL|0|3|3|0.23|-7.35,158.25,-0.16,0.24,-0.18,0.28,-0.16,0.32,-0.12,0.28,0.08,0.22,0.22,0.14,0.28,-0.08,0.24,-0.22,0.14,-0.28,0.06,-0.24,-0.08,-0.18',
    'ラッセル諸島|RUSSELL IS.|1|0|2|0.26|-9.05,159.15,-0.06,0.14,0.05,0.14,0.08,0.04,0.04,-0.12,-0.05,-0.14',
    'サボ島|SAVO I.|2|7|2|0.16|-9.12,159.82,-0.04,0.06,0.03,0.06,0.04,-0.04,-0.03,-0.06',
    'フロリダ諸島|FLORIDA IS.|1|1|2|0.24|-9.02,160.05,-0.06,0.14,0.05,0.14,0.07,0.04,0.03,-0.12,-0.05,-0.14',
    'ガダルカナル島|GUADALCANAL|0|3|3|0.22|-9.32,159.65,-0.06,0.24,-0.05,0.28,-0.06,0.32,-0.08,0.28,-0.14,0.22,-0.24,0.16,-0.32,0.04,-0.34,-0.16,-0.26,-0.28,-0.12,-0.26,-0.04,-0.14',
    'マライタ島|MALAITA|0|3|3|0.24|-8.35,160.62,-0.16,0.18,-0.22,0.20,-0.26,0.22,-0.24,0.20,-0.18,0.14,0.12,0.08,0.26,-0.06,0.24,-0.18,0.14,-0.22,0.04,-0.18,-0.08,-0.12',
    'サンクリストバル島|SAN CRISTOBAL|0|3|3|0.24|-10.22,161.32,-0.12,0.22,-0.14,0.26,-0.12,0.28,-0.08,0.24,0.08,0.18,0.18,0.08,0.22,-0.12,0.18,-0.22,0.08,-0.24,-0.06,-0.20',
    'レンネル島|RENNELL I.|0|7|2|0.18|-11.55,160.15,-0.08,0.24,-0.06,0.28,-0.04,0.28,0.06,0.22,0.12,0.08,0.12,-0.14,0.08,-0.24,-0.04,-0.26,-0.10,-0.18',
    'エスピリトゥサント島|ESPIRITU SANTO|0|3|3|0.22|-14.68,166.72,-0.14,0.18,-0.18,0.22,-0.22,0.20,-0.26,0.14,-0.28,0.04,-0.26,-0.12,-0.18,-0.22,-0.08,-0.24,0.06,-0.20,0.14,-0.12'
  ].join('\n');

  // === 海域・海峡・水道ラベル（実緯度・経度） ===
  const LABELS_RAW = [
    '鉄底海峡|IRONBOTTOM SOUND|-9.22,159.92|10|medium|0',
    'ニュージョージア海峡|THE SLOT|-7.85,158.15|11|medium|0',
    'インディスペンサブル海峡|INDISPENSABLE STRAIT|-9.15,160.75|10|medium|0',
    'ソロモン海|SOLOMON SEA|-8.80,155.40|12|medium|0',
    'サンゴ海|CORAL SEA|-13.20,155.20|12|medium|0',
    'エスペランス岬|C. ESPERANCE|-9.25,159.68|9|detail|1',
    'ルンガ岬|LUNGA PT.|-9.38,160.02|9|detail|1',
    'タイボ岬|TAIVU PT.|-9.42,160.35|9|detail|1',
    'クラ湾|KULA GULF|-8.05,157.15|9|detail|0',
    'ベラ湾|VELLA GULF|-7.75,156.75|9|detail|0',
    'シーラーク水道|SEALARK CHANNEL|-9.28,160.08|9|detail|0'
  ].join('\n');

  function seededNoise2D(x1, y1, x2, y2, pass) {
    const s = Math.sin(x1 * 12.9898 + y1 * 78.233 + x2 * 37.719 + y2 * 91.137 + pass * 19.31) * 43758.5453;
    return (s - Math.floor(s)) * 2 - 1;
  }

  function buildFractalIsland(raw) {
    const [name, enName, tierIdx, flags, fractalDepth, roughness, deltaStr] = raw;
    const deltaArr = deltaStr.split(',').map(Number);
    const tier = ['major', 'medium', 'minor'][tierIdx] || 'medium';
    // [lat, lon] の相対デルタから頂点配列を生成
    const coarsePts = [[deltaArr[0], deltaArr[1]]];
    for (let i = 2; i < deltaArr.length; i += 2) {
      const prev = coarsePts[coarsePts.length - 1];
      coarsePts.push([
        Math.round((prev[0] + deltaArr[i]) * 1000) / 1000,
        Math.round((prev[1] + deltaArr[i + 1]) * 1000) / 1000
      ]);
    }

    let pts = coarsePts.map(function(p) { return [p[0], p[1]]; });
    const depth = Math.min(3, Math.max(1, fractalDepth || 2));
    const rough = roughness || 0.22;

    for (let pass = 0; pass < depth; pass++) {
      const nextPts = [];
      const scale = rough * Math.pow(0.56, pass);
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        nextPts.push(a);
        const dLat = b[0] - a[0];
        const dLon = b[1] - a[1];
        const len = Math.hypot(dLat, dLon);
        if (len > 0.08) {
          const disp = seededNoise2D(a[0], a[1], b[0], b[1], pass) * len * scale;
          const midLat = (a[0] + b[0]) * 0.5 + (-dLon / len) * disp;
          const midLon = (a[1] + b[1]) * 0.5 + (dLat / len) * disp;
          nextPts.push([
            Math.round(midLat * 1000) / 1000,
            Math.round(midLon * 1000) / 1000
          ]);
        }
      }
      pts = nextPts;
    }

    let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
    let sumLat = 0, sumLon = 0;
    for (const p of pts) {
      if (p[0] > minLat) minLat = p[0]; // 南緯なので最大値が北端
      if (p[0] < maxLat) maxLat = p[0]; // 南緯なので最小値が南端
      if (p[1] < minLon) minLon = p[1];
      if (p[1] > maxLon) maxLon = p[1];
      sumLat += p[0];
      sumLon += p[1];
    }

    return {
      name: name,
      enName: enName,
      tier: tier,
      blockLos: !!(flags & 1),
      hasRidges: !!(flags & 2),
      isCaldera: !!(flags & 4),
      pts: pts,
      bbox: { minLat: minLat, maxLat: maxLat, minLon: minLon, maxLon: maxLon },
      centroid: { lat: sumLat / pts.length, lon: sumLon / pts.length }
    };
  }

  const SOLOMON_ISLANDS = ISLANDS_RAW.split('\n').map(function(line) {
    const p = line.split('|');
    return buildFractalIsland([p[0], p[1], +p[2], +p[3], +p[4], +p[5], p[6]]);
  });

  const SEA_AND_TACTICAL_LABELS = LABELS_RAW.split('\n').map(function(line) {
    const [ja, en, coordStr, size, level, isL] = line.split('|');
    const [latStr, lonStr] = coordStr.split(',');
    return {
      ja: ja,
      en: en,
      lat: +latStr,
      lon: +lonStr,
      size: +size,
      level: level,
      isLandmark: isL === '1'
    };
  });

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

  function traceScreenPoly(ctx, pts, cx, cy, scaleRatio) {
    if (!pts || pts.length < 3) return;
    ctx.beginPath();
    pts.forEach(function(p, idx) {
      const x = (typeof cx === 'number' && typeof scaleRatio === 'number')
        ? cx + (p.x - cx) * scaleRatio
        : p.x;
      const y = (typeof cy === 'number' && typeof scaleRatio === 'number')
        ? cy + (p.y - cy) * scaleRatio
        : p.y;
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
  }

  // 多層等深線（大陸棚・浅瀬帯・海岸線・内陸稜線・カルデラ）を描画
  function drawIslandPolygon(ctx, isl, w, h) {
    if (viewState.scale < 1.05 && isl.tier === 'minor') return;

    const pts = isl.pts.map(function(c) {
      return geoToPixel(c[0], c[1], w, h);
    });

    const anyInside = pts.some(function(p) {
      return isInsideView(p.x, p.y, w, h, 48);
    });
    if (!anyInside) return;

    const shelfOuter = Math.max(4.5, 9.5 * Math.sqrt(viewState.scale));
    const reefOuter = Math.max(2.2, 4.4 * Math.sqrt(viewState.scale));

    let sumX = 0, sumY = 0;
    pts.forEach(function(p) { sumX += p.x; sumY += p.y; });
    const cenX = sumX / pts.length;
    const cenY = sumY / pts.length;

    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // 1. 大陸棚・深浅瀬帯（外側等深線）
    traceScreenPoly(ctx, pts);
    ctx.strokeStyle = 'rgba(14, 165, 233, 0.14)';
    ctx.lineWidth = shelfOuter;
    ctx.stroke();

    // 2. 沿岸浅瀬・珊瑚礁帯（内側等深線）
    ctx.strokeStyle = 'rgba(45, 212, 191, 0.24)';
    ctx.lineWidth = reefOuter;
    ctx.stroke();

    // 3. 海岸線・島本体ポリゴン
    traceScreenPoly(ctx, pts);
    ctx.fillStyle = '#0f211c';
    ctx.fill();
    ctx.strokeStyle = isl.tier === 'major' ? '#469e80' : '#33755f';
    ctx.lineWidth = isl.tier === 'major' ? 1.4 : 1.05;
    ctx.stroke();

    // 4. 島内陸部の等高線・稜線（拡大時に段階表示）
    if (isl.hasRidges && viewState.scale >= 1.15) {
      const ridgeAlpha = Math.min(1, (viewState.scale - 1.15) / 0.8);
      [0.64, 0.34].forEach(function(r, idx) {
        traceScreenPoly(ctx, pts, cenX, cenY, r);
        ctx.fillStyle = idx === 0
          ? 'rgba(24, 52, 42, ' + (0.45 * ridgeAlpha) + ')'
          : 'rgba(35, 70, 56, ' + (0.36 * ridgeAlpha) + ')';
        ctx.fill();
        ctx.strokeStyle = 'rgba(72, 146, 116, ' + (0.32 * ridgeAlpha) + ')';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      });

      if (isl.isCaldera && viewState.scale >= 1.6) {
        ctx.beginPath();
        ctx.arc(cenX, cenY, Math.max(2.2, 2.5 * viewState.scale), 0, Math.PI * 2);
        ctx.fillStyle = isl.name === 'レンネル島' ? 'rgba(14, 116, 144, 0.55)' : 'rgba(15, 29, 24, 0.80)';
        ctx.fill();
      }
    }
    ctx.restore();

    // 島名ラベル（重なり・画面端切れを抑制）
    const showIslandLabel =
      isl.tier === 'major' ||
      (isl.tier === 'medium' && viewState.scale >= 1.35) ||
      (isl.tier === 'minor' && viewState.scale >= 2.0);

    if (showIslandLabel && isl.name) {
      const lp = geoToPixel(isl.centroid.lat, isl.centroid.lon, w, h);
      if (lp.x >= 28 && lp.x <= w - 50 && lp.y >= 16 && lp.y <= h - 24) {
        ctx.save();
        ctx.font = isl.tier === 'major' ? 'bold 9.5px sans-serif' : '8.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(164, 214, 192, 0.72)';
        ctx.fillText(isl.name, lp.x, lp.y);
        ctx.restore();
      }
    }
  }

  // ズーム倍率に応じてスケールバーの海里表記を自動切替
  function getDynamicScaleSpec(w, h) {
    const degPer150nm = 2.53;
    const world150 = Math.abs(
      geoToWorld(-15.0, 151.0 + degPer150nm, w, h).x - geoToWorld(-15.0, 151.0, w, h).x
    );
    const px150 = world150 * viewState.scale;

    if (px150 > 130) {
      return { nm: 50, px: px150 * (50 / 150) };
    }
    if (px150 < 48) {
      return { nm: 150, px: px150 };
    }
    return { nm: 150, px: px150 };
  }

  function drawChartFrameAndLabels(ctx, w, h) {
    ctx.strokeStyle = 'rgba(34, 84, 128, 0.25)';
    ctx.lineWidth = 1;
    ctx.fillStyle = 'rgba(130, 182, 224, 0.58)';
    ctx.font = '9px monospace';

    for (let lat = -4; lat >= -16; lat -= 2) {
      const pLeft = geoToPixel(lat, MAP_BOUNDS.minLon, w, h);
      const pRight = geoToPixel(lat, MAP_BOUNDS.maxLon, w, h);
      ctx.beginPath();
      ctx.moveTo(pLeft.x, pLeft.y);
      ctx.lineTo(pRight.x, pRight.y);
      ctx.stroke();
      if (pLeft.y >= 12 && pLeft.y <= h - 18) {
        ctx.fillText(Math.abs(lat) + '°S', 5, pLeft.y + 3);
      }
    }

    for (let lon = 152; lon <= 168; lon += 4) {
      const pTop = geoToPixel(MAP_BOUNDS.minLat, lon, w, h);
      const pBot = geoToPixel(MAP_BOUNDS.maxLat, lon, w, h);
      ctx.beginPath();
      ctx.moveTo(pTop.x, pTop.y);
      ctx.lineTo(pBot.x, pBot.y);
      ctx.stroke();
      if (pBot.x >= 20 && pBot.x <= w - 20) {
        ctx.fillText(lon + '°E', pBot.x - 14, h - 10);
      }
    }

    // 海域・水路・海峡・岬ラベル（ズーム倍率に応じて段階表示）
    for (const lbl of SEA_AND_TACTICAL_LABELS) {
      const visible =
        (lbl.level === 'medium' && viewState.scale >= 1.25) ||
        (lbl.level === 'detail' && viewState.scale >= 1.9);
      if (!visible) continue;

      const sp = geoToPixel(lbl.lat, lbl.lon, w, h);
      if (sp.x < 32 || sp.x > w - 55 || sp.y < 18 || sp.y > h - 26) continue;

      ctx.save();
      ctx.textAlign = 'center';
      ctx.font = lbl.isLandmark ? '8.5px sans-serif' : 'bold ' + Math.max(8, lbl.size - 1) + 'px sans-serif';
      ctx.fillStyle = lbl.isLandmark ? 'rgba(146, 206, 182, 0.72)' : 'rgba(116, 184, 224, 0.42)';
      ctx.fillText(lbl.ja, sp.x, sp.y);
      ctx.restore();
    }

    // 距離スケールバー
    const scaleSpec = getDynamicScaleSpec(w, h);
    const sStartX = 22;
    const sStartY = h - 34;
    const scaleW = Math.max(24, Math.min(w * 0.35, scaleSpec.px));

    ctx.strokeStyle = 'rgba(155, 214, 255, 0.75)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(sStartX, sStartY);
    ctx.lineTo(sStartX + scaleW, sStartY);
    ctx.moveTo(sStartX, sStartY - 4);
    ctx.lineTo(sStartX, sStartY + 2);
    ctx.moveTo(sStartX + scaleW, sStartY - 4);
    ctx.lineTo(sStartX + scaleW, sStartY + 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(155, 214, 255, 0.80)';
    ctx.font = '9px monospace';
    ctx.fillText('0', sStartX - 2, sStartY - 6);
    ctx.fillText(scaleSpec.nm + 'nm', sStartX + scaleW - 14, sStartY - 6);

    // 現在ズーム率表示（右上）
    ctx.fillStyle = 'rgba(155, 214, 255, 0.72)';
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

    drawChartFrameAndLabels(ctx, w, h);

    islandPolygonsFallback(ctx, w, h);

    // 航路と距離バッジ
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

        const off = r.labelOffset || { dx: 4, dy: -4 };
        const lx = (p1.x + p2.x) / 2 + off.dx;
        const ly = (p1.y + p2.y) / 2 + off.dy;
        if (!isInsideView(lx, ly, w, h, 8)) return;

        const labelText = r.nm + 'nm';
        ctx.font = isConnected ? 'bold 10px sans-serif' : '10px sans-serif';
        const tw = ctx.measureText(labelText).width;
        if (lx < 26 || lx + tw > w - 42 || ly < 14 || ly > h - 22) return;

        ctx.fillStyle = isConnected ? 'rgba(10, 32, 52, 0.92)' : 'rgba(5, 15, 25, 0.78)';
        ctx.fillRect(lx - 2, ly - 10, tw + 4, 13);

        ctx.fillStyle = isConnected ? '#b8efff' : '#7ea3c4';
        ctx.fillText(labelText, lx, ly);
      });
    });

    // 拠点マーカー・施設インジケータ・拠点名ラベル
    bases.forEach(function(b) {
      const pos = geoToPixel(b.lat, b.lon, w, h);
      const px = pos.x;
      const py = pos.y;
      if (!isInsideView(px, py, w, h, 24)) return;

      const isSelected = b.id === selectedBaseId;

      if (isSelected) {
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

      ctx.font = isSelected ? 'bold 11.5px sans-serif' : '11px sans-serif';
      const textWidth = ctx.measureText(b.short).width;
      let tx = px + 12;
      let ty = py + 4;

      if (b.labelSide === 'left') {
        tx = px - textWidth - 12;
      } else if (b.labelSide === 'top') {
        tx = px - textWidth / 2;
        ty = py - 15;
      }

      if (tx < 26 || tx + textWidth > w - 42 || ty < 14 || ty > h - 22) return;

      ctx.fillStyle = 'rgba(4, 12, 20, 0.80)';
      ctx.fillRect(tx - 2, ty - 10, textWidth + 4, 14);

      ctx.fillStyle = isSelected ? '#fff3c4' : '#e8f4ff';
      ctx.fillText(b.short, tx, ty);
    });
  }

  function islandPolygonsFallback(ctx, w, h) {
    SOLOMON_ISLANDS.forEach(function(isl) {
      drawIslandPolygon(ctx, isl, w, h);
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
