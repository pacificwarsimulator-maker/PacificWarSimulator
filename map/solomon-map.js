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

  // === 高密度ポリゴン島嶼データ（実地形の輪郭・湾・半島を反映した [緯度, 経度] 配列） ===
  const islandPolygons = [
    {
      name: 'ニューブリテン',
      labelAt: [-5.72, 150.15],
      coords: [
        // 北西端〜北岸（ビスマルク海側）
        [-5.72, 148.35], [-5.58, 148.55], [-5.48, 148.85], [-5.46, 149.18],
        [-5.44, 149.52], [-5.36, 149.85], [-5.22, 150.15], [-5.08, 150.45],
        [-5.02, 150.78], [-4.95, 151.08], [-4.76, 151.32], [-4.54, 151.52],
        // ガゼレ半島・ラバウル周辺
        [-4.34, 151.72], [-4.16, 151.94], [-4.08, 152.14], [-4.16, 152.32],
        [-4.34, 152.38], [-4.52, 152.34], [-4.68, 152.22],
        // 南東岸〜南岸（ソロモン海・ジャシンタ湾側）
        [-4.85, 152.12], [-5.02, 152.04], [-5.18, 152.02], [-5.35, 151.96],
        [-5.52, 151.84], [-5.68, 151.68], [-5.84, 151.52], [-6.02, 151.34],
        [-6.18, 151.14], [-6.32, 150.92], [-6.38, 150.66], [-6.34, 150.38],
        [-6.26, 150.10], [-6.22, 149.80], [-6.18, 149.48], [-6.12, 149.15],
        [-6.02, 148.84], [-5.88, 148.56]
      ]
    },
    {
      name: 'ニューアイルランド',
      labelAt: [-3.52, 152.62],
      coords: [
        [-2.58, 150.80], [-2.72, 150.98], [-2.92, 151.22], [-3.14, 151.48],
        [-3.36, 151.76], [-3.58, 152.04], [-3.82, 152.32], [-4.06, 152.58],
        [-4.30, 152.82], [-4.54, 153.02], [-4.76, 153.16], [-4.94, 153.22],
        [-5.02, 153.10], [-4.92, 152.94], [-4.72, 152.76], [-4.48, 152.56],
        [-4.22, 152.34], [-3.96, 152.10], [-3.70, 151.84], [-3.44, 151.56],
        [-3.18, 151.28], [-2.92, 151.02], [-2.70, 150.82]
      ]
    },
    {
      name: 'ブーゲンビル',
      labelAt: [-5.78, 154.05],
      coords: [
        // 北西端（ブカ海峡側）
        [-4.88, 154.62], [-5.02, 154.68], [-5.18, 154.76], [-5.36, 154.86],
        [-5.54, 154.98], [-5.72, 155.12], [-5.90, 155.26], [-6.08, 155.42],
        [-6.26, 155.58], [-6.44, 155.74], [-6.62, 155.88], [-6.80, 155.98],
        [-6.96, 156.02], [-7.04, 155.92], [-6.98, 155.76], [-6.86, 155.58],
        // 南西岸（ブイン〜ショートランド方面）
        [-6.72, 155.42], [-6.54, 155.26], [-6.34, 155.10], [-6.12, 154.94],
        [-5.90, 154.78], [-5.68, 154.64], [-5.46, 154.52], [-5.24, 154.46],
        [-5.02, 154.48]
      ]
    },
    {
      name: 'チョイスル',
      labelAt: [-6.78, 157.32],
      coords: [
        [-6.58, 156.38], [-6.68, 156.56], [-6.80, 156.78], [-6.92, 157.02],
        [-7.04, 157.26], [-7.18, 157.50], [-7.34, 157.72], [-7.52, 157.90],
        [-7.68, 158.02], [-7.74, 157.94], [-7.66, 157.76], [-7.50, 157.54],
        [-7.32, 157.30], [-7.14, 157.04], [-6.96, 156.78], [-6.78, 156.52],
        [-6.64, 156.34]
      ]
    },
    {
      name: 'ニュージョージア',
      labelAt: [-8.08, 156.55],
      coords: [
        // コロンバンガラ〜ニュージョージア〜バングヌ島群
        [-7.80, 156.82], [-7.88, 156.98], [-7.96, 157.14], [-8.02, 157.32],
        [-8.08, 157.50], [-8.16, 157.68], [-8.28, 157.86], [-8.42, 158.04],
        [-8.58, 158.20], [-8.74, 158.32], [-8.84, 158.26], [-8.80, 158.10],
        [-8.68, 157.92], [-8.54, 157.74], [-8.38, 157.56], [-8.22, 157.36],
        [-8.08, 157.16], [-7.94, 156.96], [-7.84, 156.78]
      ]
    },
    {
      name: 'サンタイサベル',
      labelAt: [-7.48, 159.18],
      coords: [
        [-7.28, 158.12], [-7.40, 158.32], [-7.54, 158.54], [-7.68, 158.78],
        [-7.84, 159.02], [-8.00, 159.26], [-8.16, 159.50], [-8.34, 159.72],
        [-8.52, 159.90], [-8.68, 160.02], [-8.74, 159.92], [-8.64, 159.74],
        [-8.48, 159.52], [-8.30, 159.28], [-8.12, 159.04], [-7.92, 158.78],
        [-7.72, 158.52], [-7.52, 158.26], [-7.34, 158.04]
      ]
    },
    {
      name: 'マライタ',
      labelAt: [-8.58, 161.28],
      coords: [
        [-8.28, 160.52], [-8.42, 160.66], [-8.58, 160.82], [-8.76, 160.98],
        [-8.94, 161.14], [-9.14, 161.30], [-9.34, 161.46], [-9.54, 161.60],
        [-9.74, 161.72], [-9.88, 161.76], [-9.92, 161.64], [-9.80, 161.50],
        [-9.60, 161.34], [-9.38, 161.18], [-9.16, 161.02], [-8.94, 160.86],
        [-8.72, 160.70], [-8.50, 160.54], [-8.34, 160.42]
      ]
    },
    {
      name: 'ガダルカナル',
      labelAt: [-10.02, 159.52],
      coords: [
        // 西端〜ルンガ・ヘンダーソン北岸〜南岸
        [-9.26, 159.52], [-9.28, 159.72], [-9.31, 159.92], [-9.35, 160.12],
        [-9.40, 160.32], [-9.46, 160.52], [-9.54, 160.70], [-9.66, 160.84],
        [-9.80, 160.92], [-9.94, 160.90], [-10.02, 160.78], [-10.00, 160.58],
        [-9.96, 160.36], [-9.92, 160.14], [-9.88, 159.92], [-9.82, 159.72],
        [-9.72, 159.54], [-9.54, 159.42], [-9.36, 159.42]
      ]
    },
    {
      name: 'サンクリストバル',
      labelAt: [-10.98, 162.12],
      coords: [
        [-10.20, 161.22], [-10.32, 161.42], [-10.46, 161.64], [-10.60, 161.86],
        [-10.74, 162.08], [-10.88, 162.28], [-11.00, 162.44], [-11.06, 162.36],
        [-10.98, 162.18], [-10.84, 161.96], [-10.68, 161.74], [-10.52, 161.52],
        [-10.36, 161.30], [-10.24, 161.16]
      ]
    },
    {
      name: 'エスピリトゥサント',
      labelAt: [-15.16, 167.48],
      coords: [
        [-14.62, 166.64], [-14.72, 166.78], [-14.84, 166.94], [-14.96, 167.10],
        [-15.10, 167.24], [-15.26, 167.32], [-15.44, 167.34], [-15.62, 167.30],
        [-15.76, 167.22], [-15.80, 167.06], [-15.68, 166.94], [-15.48, 166.86],
        [-15.26, 166.78], [-15.04, 166.68], [-14.84, 166.58], [-14.68, 166.54]
      ]
    }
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

  // ポリゴン各頂点から法線方向へオフセットした輪郭パスを生成
  function traceOffsetPolygonPath(ctx, pts, offsetPx) {
    if (!pts || pts.length < 3) return;
    const n = pts.length;
    const shifted = [];

    for (let i = 0; i < n; i++) {
      const prev = pts[(i - 1 + n) % n];
      const curr = pts[i];
      const next = pts[(i + 1) % n];

      const e1x = curr.x - prev.x;
      const e1y = curr.y - prev.y;
      const len1 = Math.hypot(e1x, e1y) || 1;
      const n1x = e1y / len1;
      const n1y = -e1x / len1;

      const e2x = next.x - curr.x;
      const e2y = next.y - curr.y;
      const len2 = Math.hypot(e2x, e2y) || 1;
      const n2x = e2y / len2;
      const n2y = -e2x / len2;

      let nx = (n1x + n2x) * 0.5;
      let ny = (n1y + n2y) * 0.5;
      const nLen = Math.hypot(nx, ny) || 1;
      nx /= nLen;
      ny /= nLen;

      shifted.push({
        x: curr.x + nx * offsetPx,
        y: curr.y + ny * offsetPx
      });
    }

    ctx.beginPath();
    shifted.forEach(function(p, idx) {
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
  }

  // 等深線（200m深浅瀬・50m沿岸浅瀬・海岸線・陸地稜線）を描画
  function drawIslandPolygon(ctx, isl, w, h) {
    const pts = isl.coords.map(function(c) {
      return geoToPixel(c[0], c[1], w, h);
    });

    const anyInside = pts.some(function(p) {
      return isInsideView(p.x, p.y, w, h, 40);
    });
    if (!anyInside) return;

    const shallowOuter = Math.max(2.5, 4.2 * Math.sqrt(viewState.scale));
    const shallowInner = Math.max(1.2, 1.8 * Math.sqrt(viewState.scale));
    const ridgeInner = -Math.max(1.2, 2.2 * Math.sqrt(viewState.scale));

    ctx.save();
    // 1. 外側等深線（深浅瀬帯）
    traceOffsetPolygonPath(ctx, pts, shallowOuter);
    ctx.fillStyle = 'rgba(24, 78, 112, 0.16)';
    ctx.strokeStyle = 'rgba(74, 152, 192, 0.24)';
    ctx.lineWidth = 0.8;
    ctx.fill();
    ctx.stroke();

    // 2. 内側等深線（沿岸浅瀬帯）
    traceOffsetPolygonPath(ctx, pts, shallowInner);
    ctx.fillStyle = 'rgba(42, 118, 134, 0.24)';
    ctx.strokeStyle = 'rgba(104, 186, 194, 0.38)';
    ctx.lineWidth = 0.9;
    ctx.fill();
    ctx.stroke();

    // 3. 海岸線・島本体ポリゴン
    traceOffsetPolygonPath(ctx, pts, 0);
    ctx.fillStyle = 'rgba(38, 86, 66, 0.72)';
    ctx.strokeStyle = 'rgba(124, 202, 162, 0.80)';
    ctx.lineWidth = 1.25;
    ctx.fill();
    ctx.stroke();

    // 4. 島内陸部の稜線・等高線アクセント
    traceOffsetPolygonPath(ctx, pts, ridgeInner);
    ctx.strokeStyle = 'rgba(156, 224, 186, 0.22)';
    ctx.lineWidth = 0.7;
    ctx.stroke();
    ctx.restore();

    if (isl.name && isl.labelAt) {
      const lp = geoToPixel(isl.labelAt[0], isl.labelAt[1], w, h);
      if (lp.x >= 28 && lp.x <= w - 45 && lp.y >= 16 && lp.y <= h - 24) {
        ctx.fillStyle = 'rgba(172, 222, 198, 0.72)';
        ctx.font = '10px sans-serif';
        ctx.fillText(isl.name, lp.x, lp.y);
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

    const slotPos = geoToPixel(-7.8, 158.1, w, h);
    if (isInsideView(slotPos.x, slotPos.y, w, h, 40)) {
      ctx.save();
      ctx.translate(slotPos.x, slotPos.y);
      ctx.rotate(0.55);
      ctx.fillStyle = 'rgba(130, 185, 230, 0.25)';
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText('THE SLOT', -22, 0);
      ctx.restore();
    }

    const solSea = geoToPixel(-6.2, 161.2, w, h);
    if (isInsideView(solSea.x, solSea.y, w, h, 50)) {
      ctx.fillStyle = 'rgba(110, 165, 210, 0.20)';
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText('SOLOMON SEA', solSea.x, solSea.y);
    }

    const corSea = geoToPixel(-13.2, 153.2, w, h);
    if (isInsideView(corSea.x, corSea.y, w, h, 50)) {
      ctx.fillStyle = 'rgba(110, 165, 210, 0.20)';
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText('CORAL SEA', corSea.x, corSea.y);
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

    islandPolygons.forEach(function(isl) {
      drawIslandPolygon(ctx, isl, w, h);
    });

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
