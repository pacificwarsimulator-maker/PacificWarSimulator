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

  // === 高密度海岸線ポリゴン（湾・半島・島影の特徴を反映した [緯度, 経度] 配列） ===
  const islandPolygons = [
    {
      name: 'ニューブリテン',
      labelAt: [-5.75, 149.85],
      coords: [
        [-5.62, 148.32], [-5.52, 148.56], [-5.48, 148.82], [-5.52, 149.08],
        [-5.46, 149.34], [-5.36, 149.60], [-5.24, 149.86], [-5.14, 150.12],
        [-5.08, 150.38], [-5.04, 150.64], [-4.96, 150.90], [-4.82, 151.14],
        [-4.64, 151.36], [-4.44, 151.56], [-4.26, 151.78], [-4.12, 152.00],
        [-4.06, 152.18], [-4.14, 152.34], [-4.30, 152.40], [-4.48, 152.36],
        [-4.64, 152.24], [-4.80, 152.14], [-4.98, 152.10], [-5.16, 152.08],
        [-5.34, 152.00], [-5.50, 151.86], [-5.66, 151.68], [-5.82, 151.50],
        [-5.98, 151.32], [-6.14, 151.14], [-6.28, 150.94], [-6.36, 150.70],
        [-6.34, 150.44], [-6.28, 150.18], [-6.24, 149.92], [-6.22, 149.66],
        [-6.20, 149.40], [-6.16, 149.14], [-6.08, 148.88], [-5.96, 148.62],
        [-5.80, 148.42]
      ]
    },
    {
      name: 'ニューアイルランド',
      labelAt: [-3.48, 152.48],
      coords: [
        [-2.56, 150.78], [-2.68, 150.94], [-2.84, 151.14], [-3.02, 151.36],
        [-3.22, 151.60], [-3.42, 151.84], [-3.64, 152.10], [-3.86, 152.36],
        [-4.08, 152.62], [-4.30, 152.86], [-4.52, 153.06], [-4.74, 153.20],
        [-4.94, 153.24], [-5.02, 153.12], [-4.94, 152.96], [-4.76, 152.78],
        [-4.54, 152.58], [-4.30, 152.36], [-4.04, 152.12], [-3.78, 151.86],
        [-3.52, 151.58], [-3.26, 151.30], [-3.00, 151.04], [-2.76, 150.84]
      ]
    },
    {
      name: 'ブーゲンビル',
      labelAt: [-5.78, 153.85],
      coords: [
        [-4.86, 154.60], [-4.98, 154.66], [-5.12, 154.74], [-5.28, 154.82],
        [-5.46, 154.92], [-5.64, 155.04], [-5.82, 155.18], [-6.00, 155.34],
        [-6.18, 155.50], [-6.36, 155.66], [-6.54, 155.82], [-6.72, 155.94],
        [-6.88, 156.02], [-7.02, 155.98], [-7.04, 155.84], [-6.94, 155.66],
        [-6.80, 155.48], [-6.62, 155.30], [-6.42, 155.14], [-6.20, 154.98],
        [-5.98, 154.82], [-5.76, 154.68], [-5.54, 154.56], [-5.32, 154.50],
        [-5.08, 154.50]
      ]
    },
    {
      name: 'チョイスル',
      labelAt: [-6.76, 157.28],
      coords: [
        [-6.56, 156.40], [-6.66, 156.56], [-6.76, 156.74], [-6.88, 156.94],
        [-7.00, 157.16], [-7.12, 157.38], [-7.26, 157.60], [-7.42, 157.80],
        [-7.58, 157.96], [-7.72, 158.04], [-7.76, 157.94], [-7.68, 157.76],
        [-7.54, 157.56], [-7.38, 157.34], [-7.22, 157.10], [-7.06, 156.86],
        [-6.88, 156.62], [-6.70, 156.42]
      ]
    },
    {
      name: 'ニュージョージア',
      labelAt: [-8.06, 156.42],
      coords: [
        [-7.78, 156.82], [-7.86, 156.96], [-7.94, 157.10], [-8.00, 157.26],
        [-8.06, 157.42], [-8.12, 157.58], [-8.22, 157.74], [-8.34, 157.90],
        [-8.48, 158.06], [-8.62, 158.20], [-8.76, 158.30], [-8.86, 158.26],
        [-8.82, 158.12], [-8.72, 157.96], [-8.58, 157.78], [-8.44, 157.60],
        [-8.28, 157.42], [-8.14, 157.22], [-8.00, 157.02], [-7.88, 156.84]
      ]
    },
    {
      name: 'サンタイサベル',
      labelAt: [-7.46, 159.14],
      coords: [
        [-7.26, 158.12], [-7.38, 158.30], [-7.50, 158.50], [-7.64, 158.72],
        [-7.78, 158.94], [-7.94, 159.18], [-8.10, 159.42], [-8.26, 159.64],
        [-8.44, 159.84], [-8.60, 159.98], [-8.72, 160.04], [-8.76, 159.92],
        [-8.66, 159.74], [-8.52, 159.54], [-8.34, 159.30], [-8.16, 159.06],
        [-7.98, 158.80], [-7.78, 158.54], [-7.58, 158.28], [-7.38, 158.06]
      ]
    },
    {
      name: 'マライタ',
      labelAt: [-8.56, 161.26],
      coords: [
        [-8.26, 160.52], [-8.40, 160.66], [-8.56, 160.80], [-8.72, 160.96],
        [-8.90, 161.12], [-9.08, 161.28], [-9.28, 161.44], [-9.48, 161.58],
        [-9.68, 161.70], [-9.84, 161.76], [-9.92, 161.66], [-9.82, 161.52],
        [-9.64, 161.36], [-9.44, 161.20], [-9.22, 161.04], [-9.00, 160.88],
        [-8.78, 160.72], [-8.56, 160.56], [-8.36, 160.42]
      ]
    },
    {
      name: 'ガダルカナル',
      labelAt: [-10.08, 159.48],
      coords: [
        [-9.24, 159.52], [-9.27, 159.70], [-9.30, 159.88], [-9.33, 160.06],
        [-9.38, 160.24], [-9.43, 160.42], [-9.50, 160.60], [-9.60, 160.76],
        [-9.72, 160.88], [-9.86, 160.94], [-9.98, 160.90], [-10.04, 160.76],
        [-10.02, 160.56], [-9.98, 160.36], [-9.94, 160.16], [-9.90, 159.96],
        [-9.84, 159.76], [-9.76, 159.58], [-9.60, 159.44], [-9.40, 159.42]
      ]
    },
    {
      name: 'サンクリストバル',
      labelAt: [-10.98, 162.10],
      coords: [
        [-10.18, 161.22], [-10.30, 161.40], [-10.42, 161.60], [-10.56, 161.80],
        [-10.70, 162.00], [-10.84, 162.20], [-10.96, 162.38], [-11.04, 162.42],
        [-11.06, 162.28], [-10.96, 162.10], [-10.82, 161.90], [-10.66, 161.68],
        [-10.50, 161.46], [-10.34, 161.26], [-10.22, 161.16]
      ]
    },
    {
      name: 'エスピリトゥサント',
      labelAt: [-15.16, 167.46],
      coords: [
        [-14.62, 166.64], [-14.70, 166.76], [-14.80, 166.90], [-14.92, 167.04],
        [-15.04, 167.18], [-15.18, 167.28], [-15.34, 167.34], [-15.52, 167.34],
        [-15.68, 167.28], [-15.78, 167.18], [-15.80, 167.02], [-15.68, 166.90],
        [-15.50, 166.82], [-15.30, 166.76], [-15.10, 166.68], [-14.90, 166.60],
        [-14.72, 166.54]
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
    traceOffsetPolygonPath(ctx, pts, shallowOuter);
    ctx.fillStyle = 'rgba(24, 78, 112, 0.16)';
    ctx.strokeStyle = 'rgba(74, 152, 192, 0.24)';
    ctx.lineWidth = 0.8;
    ctx.fill();
    ctx.stroke();

    traceOffsetPolygonPath(ctx, pts, shallowInner);
    ctx.fillStyle = 'rgba(42, 118, 134, 0.24)';
    ctx.strokeStyle = 'rgba(104, 186, 194, 0.38)';
    ctx.lineWidth = 0.9;
    ctx.fill();
    ctx.stroke();

    traceOffsetPolygonPath(ctx, pts, 0);
    ctx.fillStyle = 'rgba(38, 86, 66, 0.72)';
    ctx.strokeStyle = 'rgba(124, 202, 162, 0.80)';
    ctx.lineWidth = 1.25;
    ctx.fill();
    ctx.stroke();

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
