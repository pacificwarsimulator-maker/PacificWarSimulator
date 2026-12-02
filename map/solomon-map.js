(function(global) {
  // === ソロモン海域 拠点・航路データ ===
  const bases = [
    {
      id: 'rabaul',
      name: 'ラバウル',
      short: 'ラバウル',
      owner: 'JP',
      x: 0.20,
      y: 0.16,
      labelSide: 'right',
      fuel: 5000,
      supply: 5000,
      airbaseLv: 5,
      portLv: 5,
      note: '南東方面作戦の主要航空・補給拠点',
      routes: [
        { to: 'buin_shortland', nm: 290, labelOffset: { dx: -44, dy: -2 } }
      ]
    },
    {
      id: 'buin_shortland',
      name: 'ブイン／ショートランド',
      short: 'ブイン/ショートランド',
      owner: 'JP',
      x: 0.34,
      y: 0.30,
      labelSide: 'right',
      fuel: 2400,
      supply: 2200,
      airbaseLv: 2,
      portLv: 4,
      note: 'ブーゲンビル南部の前進基地・泊地',
      routes: [
        { to: 'rabaul', nm: 290 },
        { to: 'new_georgia', nm: 210, labelOffset: { dx: -42, dy: 4 } },
        { to: 'santa_isabel', nm: 250, labelOffset: { dx: 8, dy: -10 } }
      ]
    },
    {
      id: 'santa_isabel',
      name: 'サンタイサベル',
      short: 'サンタイサベル',
      owner: 'NEUTRAL',
      x: 0.62,
      y: 0.35,
      labelSide: 'right',
      fuel: 0,
      supply: 0,
      airbaseLv: 0,
      portLv: 1,
      note: '海戦北方の島嶼（哨戒・索敵ライン周辺）',
      routes: [
        { to: 'buin_shortland', nm: 250 },
        { to: 'tulagi', nm: 135, labelOffset: { dx: 10, dy: 0 } }
      ]
    },
    {
      id: 'new_georgia',
      name: 'ニュージョージア',
      short: 'ニュージョージア',
      owner: 'NEUTRAL',
      x: 0.44,
      y: 0.47,
      labelSide: 'left',
      fuel: 0,
      supply: 0,
      airbaseLv: 0,
      portLv: 1,
      note: 'スロット中間の島嶼（1942年8月時点は未整備）',
      routes: [
        { to: 'buin_shortland', nm: 210 },
        { to: 'guadalcanal', nm: 185, labelOffset: { dx: -42, dy: 8 } }
      ]
    },
    {
      id: 'tulagi',
      name: 'ツラギ（ガブツ）',
      short: 'ツラギ',
      owner: 'US',
      x: 0.68,
      y: 0.50,
      labelSide: 'right',
      fuel: 900,
      supply: 1000,
      airbaseLv: 1,
      portLv: 3,
      note: 'ガダルカナル対岸の泊地・水上機基地',
      routes: [
        { to: 'santa_isabel', nm: 135 },
        { to: 'guadalcanal', nm: 25, labelOffset: { dx: 12, dy: 2 } }
      ]
    },
    {
      id: 'guadalcanal',
      name: 'ガダルカナル（ルンガ／ヘンダーソン）',
      short: 'ガダルカナル',
      owner: 'US',
      x: 0.58,
      y: 0.63,
      labelSide: 'left',
      fuel: 1500,
      supply: 1600,
      airbaseLv: 3,
      portLv: 2,
      note: '飛行場をめぐる攻防の主戦場',
      routes: [
        { to: 'new_georgia', nm: 185 },
        { to: 'tulagi', nm: 25 },
        { to: 'san_cristobal', nm: 120, labelOffset: { dx: 10, dy: 10 } },
        { to: 'espiritu_santo', nm: 560, labelOffset: { dx: -44, dy: 10 } }
      ]
    },
    {
      id: 'san_cristobal',
      name: 'サンクリストバル',
      short: 'サンクリストバル',
      owner: 'NEUTRAL',
      x: 0.72,
      y: 0.73,
      labelSide: 'left',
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
      x: 0.78,
      y: 0.88,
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

  // 島影ポリゴン（中心x, yと相対頂点リスト）
  const islandPolygons = [
    {
      x: 0.14, y: 0.12, name: 'ニューブリテン', labelOffset: { dx: -44, dy: -22 },
      pts: [[-48, -16], [-10, -20], [26, -6], [44, 8], [28, 16], [-18, 6], [-52, -4]]
    },
    {
      x: 0.29, y: 0.25, name: 'ブーゲンビル', labelOffset: { dx: -56, dy: -16 },
      pts: [[-28, -22], [-6, -14], [18, 8], [24, 24], [8, 22], [-14, 2], [-32, -14]]
    },
    {
      x: 0.63, y: 0.35, name: '',
      pts: [[-28, -14], [4, -6], [30, 8], [22, 14], [-8, 2], [-30, -8]]
    },
    {
      x: 0.44, y: 0.48, name: '',
      pts: [[-22, -10], [6, -4], [24, 8], [16, 13], [-8, 3], [-24, -5]]
    },
    {
      x: 0.59, y: 0.64, name: '',
      pts: [[-38, 6], [-10, -4], [24, -10], [42, -6], [32, 4], [-4, 10], [-36, 12]]
    },
    {
      x: 0.73, y: 0.74, name: '',
      pts: [[-22, 6], [4, -4], [24, -10], [26, -3], [4, 5], [-20, 11]]
    },
    {
      x: 0.80, y: 0.89, name: '',
      pts: [[-20, -14], [6, -18], [24, -4], [18, 16], [-4, 18], [-22, 4]]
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

  function drawIslandPolygon(ctx, isl, w, h) {
    const cx = isl.x * w;
    const cy = isl.y * h;

    // 沿岸浅瀬（外側の淡い縁取り）
    ctx.save();
    ctx.translate(cx, cy);
    ctx.beginPath();
    isl.pts.forEach(function(pt, idx) {
      const px = pt[0] * 1.18;
      const py = pt[1] * 1.18;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.fillStyle = 'rgba(56, 136, 152, 0.14)';
    ctx.fill();

    // 島本体ポリゴン
    ctx.beginPath();
    isl.pts.forEach(function(pt, idx) {
      if (idx === 0) ctx.moveTo(pt[0], pt[1]);
      else ctx.lineTo(pt[0], pt[1]);
    });
    ctx.closePath();
    ctx.fillStyle = 'rgba(40, 86, 66, 0.52)';
    ctx.strokeStyle = 'rgba(96, 172, 138, 0.55)';
    ctx.lineWidth = 1.1;
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    if (isl.name) {
      const off = isl.labelOffset || { dx: -24, dy: -16 };
      ctx.fillStyle = 'rgba(155, 208, 184, 0.62)';
      ctx.font = '10px sans-serif';
      ctx.fillText(isl.name, cx + off.dx, cy + off.dy);
    }
  }

  function drawChartFrameAndLabels(ctx, w, h) {
    // 緯度・経度風の海図グリッド
    ctx.strokeStyle = 'rgba(34, 84, 128, 0.24)';
    ctx.lineWidth = 1;
    const step = 44;
    for (let x = step; x < w - 12; x += step) {
      ctx.beginPath(); ctx.moveTo(x, 14); ctx.lineTo(x, h - 18); ctx.stroke();
    }
    for (let y = step; y < h - 18; y += step) {
      ctx.beginPath(); ctx.moveTo(14, y); ctx.lineTo(w - 12, y); ctx.stroke();
    }

    // 緯度・経度目盛りラベル（5°S〜12°S / 150°E〜166°E）
    ctx.fillStyle = 'rgba(130, 182, 224, 0.55)';
    ctx.font = '9px monospace';
    const lats = ['5°S', '7°S', '9°S', '11°S', '12°S'];
    lats.forEach(function(lat, i) {
      const ratio = i / (lats.length - 1);
      const yPos = 22 + ratio * (h - 56);
      ctx.fillText(lat, 6, yPos);
    });

    const lons = ['150°E', '155°E', '160°E', '166°E'];
    lons.forEach(function(lon, i) {
      const ratio = i / (lons.length - 1);
      const xPos = 24 + ratio * (w - 72);
      ctx.fillText(lon, xPos, h - 22);
    });

    // 海域・水路名ガイド
    ctx.save();
    ctx.translate(w * 0.51, h * 0.45);
    ctx.rotate(0.55);
    ctx.fillStyle = 'rgba(130, 185, 230, 0.24)';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText('THE SLOT', -24, 0);
    ctx.restore();

    ctx.fillStyle = 'rgba(110, 165, 210, 0.18)';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText('SOLOMON SEA', w * 0.46, h * 0.22);
    ctx.fillText('CORAL SEA', w * 0.14, h * 0.78);

    // 距離スケールバー（左下付近）
    const scaleX = 22;
    const scaleY = h - 42;
    const scaleW = 54;
    ctx.strokeStyle = 'rgba(155, 214, 255, 0.65)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(scaleX, scaleY);
    ctx.lineTo(scaleX + scaleW, scaleY);
    ctx.moveTo(scaleX, scaleY - 4);
    ctx.lineTo(scaleX, scaleY + 2);
    ctx.moveTo(scaleX + scaleW, scaleY - 4);
    ctx.lineTo(scaleX + scaleW, scaleY + 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(155, 214, 255, 0.72)';
    ctx.font = '9px monospace';
    ctx.fillText('0', scaleX - 2, scaleY - 6);
    ctx.fillText('150nm', scaleX + scaleW - 14, scaleY - 6);

    // 海図外周枠
    ctx.strokeStyle = 'rgba(72, 138, 196, 0.38)';
    ctx.lineWidth = 1;
    ctx.strokeRect(4, 4, w - 8, h - 8);
  }

  function drawFacilityIndicators(ctx, b, px, py) {
    // 飛行場Lvインジケータ（上側に小さな飛行場バー／翼マーク）
    if (b.airbaseLv > 0) {
      ctx.fillStyle = '#ffe082';
      ctx.font = 'bold 9px sans-serif';
      ctx.fillText('✈' + b.airbaseLv, px - 18, py - 11);
    }
    // 泊地Lvインジケータ（下側に泊地マーク）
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

    // 航路と距離バッジの描画（選択拠点の航路を強調）
    const drawnPairs = new Set();
    bases.forEach(function(b) {
      b.routes.forEach(function(r) {
        const target = getBaseById(r.to);
        if (!target) return;
        const pairKey = [b.id, target.id].sort().join('--');
        if (drawnPairs.has(pairKey)) return;
        drawnPairs.add(pairKey);

        const x1 = b.x * w;
        const y1 = b.y * h;
        const x2 = target.x * w;
        const y2 = target.y * h;

        const isConnected = (b.id === selectedBaseId || target.id === selectedBaseId);
        ctx.strokeStyle = isConnected ? '#64d2ff' : 'rgba(68, 122, 170, 0.38)';
        ctx.lineWidth = isConnected ? 2.4 : 1.2;
        ctx.setLineDash(isConnected ? [7, 3] : [5, 4]);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.setLineDash([]);

        const off = r.labelOffset || { dx: 4, dy: -4 };
        const lx = (x1 + x2) / 2 + off.dx;
        const ly = (y1 + y2) / 2 + off.dy;
        const labelText = r.nm + 'nm';

        ctx.font = isConnected ? 'bold 10px sans-serif' : '10px sans-serif';
        const tw = ctx.measureText(labelText).width;
        ctx.fillStyle = isConnected ? 'rgba(10, 32, 52, 0.92)' : 'rgba(5, 15, 25, 0.78)';
        ctx.fillRect(lx - 2, ly - 10, tw + 4, 13);

        ctx.fillStyle = isConnected ? '#b8efff' : '#7ea3c4';
        ctx.fillText(labelText, lx, ly);
      });
    });

    // 拠点マーカー・施設インジケータ・拠点名ラベルの描画
    bases.forEach(function(b) {
      const px = b.x * w;
      const py = b.y * h;
      const isSelected = b.id === selectedBaseId;

      if (isSelected) {
        // 二重選択リング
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
      const dx = b.x * width - clickX;
      const dy = b.y * height - clickY;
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
    findHitBase: findHitBase
  };
})(window);
