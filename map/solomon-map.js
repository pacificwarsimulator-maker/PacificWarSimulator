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
    const maxPanX = baseW * Math.max(0.5, viewState.scale * 0.8);
    const maxPanY = baseH * Math.max(0.5, viewState.scale * 0.8);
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

  // === 主要島嶼ポリゴン（多頂点 [緯度, 経度] 座標配列） ===
  const islandPolygons = [
    {
      name: 'ニューブリテン',
      labelAt: [-5.15, 150.05],
      coords: [
        [-5.78, 149.55], [-5.52, 149.92], [-5.30, 150.32], [-5.08, 150.72],
        [-4.85, 151.08], [-4.60, 151.45], [-4.32, 151.82], [-4.14, 152.15],
        [-4.12, 152.36], [-4.28, 152.42], [-4.52, 152.32], [-4.76, 152.12],
        [-4.98, 151.90], [-5.22, 151.68], [-5.48, 151.45], [-5.75, 151.18],
        [-6.02, 150.88], [-6.22, 150.52], [-6.28, 150.10], [-6.12, 149.72]
      ]
    },
    {
      name: '', // ニューアイルランド南部
      coords: [
        [-3.40, 152.02], [-3.68, 152.25], [-3.98, 152.48], [-4.28, 152.68],
        [-4.58, 152.86], [-4.84, 152.98], [-4.89, 152.82], [-4.65, 152.65],
        [-4.36, 152.45], [-4.05, 152.22], [-3.75, 152.00], [-3.48, 151.85]
      ]
    },
    {
      name: 'ブーゲンビル',
      labelAt: [-5.50, 153.80],
      coords: [
        [-5.02, 154.55], [-5.25, 154.72], [-5.50, 154.88], [-5.76, 155.05],
        [-6.02, 155.25], [-6.28, 155.46], [-6.54, 155.68], [-6.78, 155.86],
        [-6.96, 155.92], [-6.94, 155.70], [-6.76, 155.50], [-6.52, 155.30],
        [-6.24, 155.08], [-5.94, 154.88], [-5.64, 154.68], [-5.35, 154.48],
        [-5.12, 154.32]
      ]
    },
    {
      name: '', // チョイスル島
      coords: [
        [-6.58, 156.32], [-6.78, 156.62], [-6.98, 156.95], [-7.18, 157.28],
        [-7.38, 157.60], [-7.58, 157.86], [-7.66, 157.92], [-7.65, 157.78],
        [-7.48, 157.52], [-7.28, 157.20], [-7.06, 156.86], [-6.84, 156.52],
        [-6.66, 156.22]
      ]
    },
    {
      name: '', // ニュージョージア諸島（コロンバンガラ・ニュージョージア・バングヌ）
      coords: [
        [-7.84, 156.82], [-7.96, 157.05], [-8.08, 157.30], [-8.20, 157.56],
        [-8.34, 157.82], [-8.52, 158.08], [-8.68, 158.26], [-8.76, 158.18],
        [-8.64, 157.96], [-8.46, 157.70], [-8.28, 157.42], [-8.12, 157.14],
        [-7.96, 156.88], [-7.88, 156.70]
      ]
    },
    {
      name: '', // サンタイサベル島
      coords: [
        [-7.26, 158.04], [-7.46, 158.32], [-7.68, 158.62], [-7.90, 158.92],
        [-8.12, 159.22], [-8.34, 159.52], [-8.54, 159.78], [-8.66, 159.86],
        [-8.66, 159.72], [-8.48, 159.48], [-8.26, 159.18], [-8.02, 158.86],
        [-7.78, 158.54], [-7.54, 158.22], [-7.34, 157.94]
      ]
    },
    {
      name: '', // マライタ島
      coords: [
        [-8.26, 160.48], [-8.48, 160.66], [-8.72, 160.86], [-8.96, 161.06],
        [-9.20, 161.26], [-9.44, 161.44], [-9.68, 161.60], [-9.81, 161.64],
        [-9.82, 161.50], [-9.62, 161.34], [-9.38, 161.16], [-9.12, 160.96],
        [-8.86, 160.76], [-8.60, 160.56], [-8.34, 160.36]
      ]
    },
    {
      name: '', // ガダルカナル島
      coords: [
        [-9.24, 159.52], [-9.31, 159.82], [-9.37, 160.12], [-9.44, 160.38],
        [-9.56, 160.62], [-9.74, 160.84], [-9.92, 160.82], [-9.96, 160.64],
        [-9.90, 160.38], [-9.84, 160.10], [-9.78, 159.82], [-9.70, 159.58],
        [-9.52, 159.44], [-9.36, 159.46]
      ]
    },
    {
      name: '', // サンクリストバル島（マキラ島）
      coords: [
        [-10.18, 161.24], [-10.34, 161.50], [-10.50, 161.78], [-10.66, 162.05],
        [-10.82, 162.30], [-10.96, 162.44], [-11.02, 162.32], [-10.88, 162.10],
        [-10.70, 161.84], [-10.52, 161.58], [-10.34, 161.32], [-10.22, 161.16]
      ]
    },
    {
      name: '', // エスピリトゥサント島
      coords: [
        [-14.62, 166.62], [-14.76, 166.82], [-14.90, 167.04], [-15.04, 167.22],
        [-15.20, 167.26], [-15.38, 167.25], [-15.56, 167.24], [-15.70, 167.18],
        [-15.74, 166.98], [-15.58, 166.88], [-15.36, 166.82], [-15.14, 166.72],
        [-14.94, 166.58], [-14.74, 166.54]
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

  // 多頂点ポリゴンをそのまま lineTo で描画するヘルパー
  function tracePolygonPath(ctx, pts, scaleAroundCenter) {
    if (!pts || pts.length < 3) return;
    let cx = 0, cy = 0;
    pts.forEach(function(p) { cx += p.x; cy += p.y; });
    cx /= pts.length;
    cy /= pts.length;

    ctx.beginPath();
    pts.forEach(function(p, idx) {
      const x = cx + (p.x - cx) * scaleAroundCenter;
      const y = cy + (p.y - cy) * scaleAroundCenter;
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
  }

  function drawIslandPolygon(ctx, isl, w, h) {
    const pts = isl.coords.map(function(c) {
      return geoToPixel(c[0], c[1], w, h);
    });

    ctx.save();
    // 沿岸浅瀬（外側の淡い縁取り）
    tracePolygonPath(ctx, pts, 1.15);
    ctx.fillStyle = 'rgba(56, 136, 152, 0.15)';
    ctx.fill();

    // 島本体ポリゴン（多頂点・直線輪郭）
    tracePolygonPath(ctx, pts, 1.0);
    ctx.fillStyle = 'rgba(40, 86, 66, 0.58)';
    ctx.strokeStyle = 'rgba(96, 172, 138, 0.65)';
    ctx.lineWidth = 1.15;
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    if (isl.name && isl.labelAt) {
      const lp = geoToPixel(isl.labelAt[0], isl.labelAt[1], w, h);
      ctx.fillStyle = 'rgba(155, 208, 184, 0.68)';
      ctx.font = '10px sans-serif';
      ctx.fillText(isl.name, lp.x, lp.y);
    }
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
      ctx.fillText(Math.abs(lat) + '°S', 5, pLeft.y + 3);
    }

    for (let lon = 152; lon <= 168; lon += 4) {
      const pTop = geoToPixel(MAP_BOUNDS.minLat, lon, w, h);
      const pBot = geoToPixel(MAP_BOUNDS.maxLat, lon, w, h);
      ctx.beginPath();
      ctx.moveTo(pTop.x, pTop.y);
      ctx.lineTo(pBot.x, pBot.y);
      ctx.stroke();
      ctx.fillText(lon + '°E', pBot.x - 14, h - 10);
    }

    const slotPos = geoToPixel(-7.8, 158.1, w, h);
    ctx.save();
    ctx.translate(slotPos.x, slotPos.y);
    ctx.rotate(0.55);
    ctx.fillStyle = 'rgba(130, 185, 230, 0.24)';
    ctx.font = 'bold 10px sans-serif';
    ctx.fillText('THE SLOT', -22, 0);
    ctx.restore();

    const solSea = geoToPixel(-6.2, 161.2, w, h);
    ctx.fillStyle = 'rgba(110, 165, 210, 0.18)';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText('SOLOMON SEA', solSea.x, solSea.y);

    const corSea = geoToPixel(-13.2, 153.2, w, h);
    ctx.fillText('CORAL SEA', corSea.x, corSea.y);

    // 距離スケールバー（画面左下に固定表示・現在の倍率を反映）
    const sStartX = 22;
    const sStartY = h - 34;
    const base150nmWorld = geoToWorld(-15.0, 151.0 + 2.53, w, h).x - geoToWorld(-15.0, 151.0, w, h).x;
    const scaleW = Math.max(24, base150nmWorld * viewState.scale);

    ctx.strokeStyle = 'rgba(155, 214, 255, 0.72)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(sStartX, sStartY);
    ctx.lineTo(sStartX + scaleW, sStartY);
    ctx.moveTo(sStartX, sStartY - 4);
    ctx.lineTo(sStartX, sStartY + 2);
    ctx.moveTo(sStartX + scaleW, sStartY - 4);
    ctx.lineTo(sStartX + scaleW, sStartY + 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(155, 214, 255, 0.78)';
    ctx.font = '9px monospace';
    ctx.fillText('0', sStartX - 2, sStartY - 6);
    ctx.fillText('150nm', sStartX + scaleW - 14, sStartY - 6);

    // 現在ズーム率表示（右上）
    ctx.fillStyle = 'rgba(155, 214, 255, 0.65)';
    ctx.fillText('x' + viewState.scale.toFixed(1), w - 36, 18);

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
        const labelText = r.nm + 'nm';

        ctx.font = isConnected ? 'bold 10px sans-serif' : '10px sans-serif';
        const tw = ctx.measureText(labelText).width;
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

      tx = Math.max(6, Math.min(w - textWidth - 6, tx));
      ty = Math.max(14, Math.min(h - 8, ty));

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
