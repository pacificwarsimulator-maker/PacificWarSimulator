(function(global) {
  // === ソロモン海域 拠点・航路データ ===
  const bases = [
    {
      id: 'rabaul',
      name: 'ラバウル',
      short: 'ラバウル',
      owner: 'JP',
      x: 0.20,
      y: 0.14,
      labelSide: 'right',
      fuel: 5000,
      supply: 5000,
      airbaseLv: 5,
      portLv: 5,
      note: '南東方面作戦の主要航空・補給拠点',
      routes: [
        { to: 'buin_shortland', nm: 290, labelOffset: { dx: -36, dy: -4 } }
      ]
    },
    {
      id: 'buin_shortland',
      name: 'ブイン／ショートランド',
      short: 'ブイン/ショートランド',
      owner: 'JP',
      x: 0.34,
      y: 0.28,
      labelSide: 'right',
      fuel: 2400,
      supply: 2200,
      airbaseLv: 2,
      portLv: 4,
      note: 'ブーゲンビル南部の前進基地・泊地',
      routes: [
        { to: 'rabaul', nm: 290 },
        { to: 'new_georgia', nm: 210, labelOffset: { dx: -38, dy: 4 } },
        { to: 'santa_isabel', nm: 250, labelOffset: { dx: 6, dy: -10 } }
      ]
    },
    {
      id: 'santa_isabel',
      name: 'サンタイサベル',
      short: 'サンタイサベル',
      owner: 'NEUTRAL',
      x: 0.62,
      y: 0.34,
      labelSide: 'right',
      fuel: 0,
      supply: 0,
      airbaseLv: 0,
      portLv: 1,
      note: '海戦北方の島嶼（哨戒・索敵ライン周辺）',
      routes: [
        { to: 'buin_shortland', nm: 250 },
        { to: 'tulagi', nm: 135, labelOffset: { dx: 8, dy: 0 } }
      ]
    },
    {
      id: 'new_georgia',
      name: 'ニュージョージア',
      short: 'ニュージョージア',
      owner: 'NEUTRAL',
      x: 0.44,
      y: 0.46,
      labelSide: 'left',
      fuel: 0,
      supply: 0,
      airbaseLv: 0,
      portLv: 1,
      note: 'スロット中間の島嶼（1942年8月時点は未整備）',
      routes: [
        { to: 'buin_shortland', nm: 210 },
        { to: 'guadalcanal', nm: 185, labelOffset: { dx: -38, dy: 8 } }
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
        { to: 'guadalcanal', nm: 25, labelOffset: { dx: 10, dy: 2 } }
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
        { to: 'san_cristobal', nm: 120, labelOffset: { dx: 8, dy: 10 } },
        { to: 'espiritu_santo', nm: 560, labelOffset: { dx: -42, dy: 10 } }
      ]
    },
    {
      id: 'san_cristobal',
      name: 'サンクリストバル',
      short: 'サンクリストバル',
      owner: 'NEUTRAL',
      x: 0.72,
      y: 0.74,
      labelSide: 'left',
      fuel: 0,
      supply: 0,
      airbaseLv: 0,
      portLv: 1,
      note: 'ソロモン諸島南東端の島嶼',
      routes: [
        { to: 'guadalcanal', nm: 120 },
        { to: 'espiritu_santo', nm: 450, labelOffset: { dx: 8, dy: 0 } }
      ]
    },
    {
      id: 'espiritu_santo',
      name: 'エスピリトゥサント',
      short: 'エスピリトゥサント',
      owner: 'US',
      x: 0.78,
      y: 0.90,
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

  const islands = [
    { x: 0.14, y: 0.11, rx: 46, ry: 14, rot: 0.45, name: 'ニューブリテン' },
    { x: 0.30, y: 0.24, rx: 42, ry: 10, rot: 0.65, name: 'ブーゲンビル' },
    { x: 0.63, y: 0.34, rx: 36, ry: 8,  rot: 0.55, name: '' },
    { x: 0.44, y: 0.47, rx: 28, ry: 8,  rot: 0.5,  name: '' },
    { x: 0.59, y: 0.64, rx: 40, ry: 10, rot: -0.25, name: '' },
    { x: 0.73, y: 0.75, rx: 28, ry: 8,  rot: -0.35, name: '' },
    { x: 0.80, y: 0.91, rx: 32, ry: 12, rot: -0.4, name: '' }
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

  function drawMap(ctx, w, h, selectedBaseId) {
    ctx.clearRect(0, 0, w, h);

    // 緯度・経度風の海図グリッド
    ctx.strokeStyle = 'rgba(34, 84, 128, 0.24)';
    ctx.lineWidth = 1;
    const step = 44;
    for (let x = step; x < w; x += step) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    for (let y = step; y < h; y += step) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }

    // 「THE SLOT」水路ラベル
    ctx.save();
    ctx.translate(w * 0.51, h * 0.45);
    ctx.rotate(0.55);
    ctx.fillStyle = 'rgba(130, 185, 230, 0.22)';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText('THE SLOT', -24, 0);
    ctx.restore();

    // 島影の描画
    islands.forEach(function(isl) {
      const ix = isl.x * w;
      const iy = isl.y * h;
      ctx.save();
      ctx.translate(ix, iy);
      ctx.rotate(isl.rot);
      ctx.fillStyle = 'rgba(42, 86, 68, 0.45)';
      ctx.strokeStyle = 'rgba(86, 156, 126, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(0, 0, isl.rx, isl.ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      if (isl.name) {
        ctx.fillStyle = 'rgba(145, 198, 174, 0.55)';
        ctx.font = '10px sans-serif';
        ctx.fillText(isl.name, ix - 28, iy - isl.ry - 4);
      }
    });

    // 航路と距離バッジの描画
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
        ctx.strokeStyle = isConnected ? 'rgba(92, 200, 255, 0.85)' : 'rgba(68, 122, 170, 0.42)';
        ctx.lineWidth = isConnected ? 2 : 1.2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.setLineDash([]);

        const off = r.labelOffset || { dx: 4, dy: -4 };
        const lx = (x1 + x2) / 2 + off.dx;
        const ly = (y1 + y2) / 2 + off.dy;
        const labelText = r.nm + 'nm';

        ctx.font = '10px sans-serif';
        const tw = ctx.measureText(labelText).width;
        ctx.fillStyle = 'rgba(5, 15, 25, 0.82)';
        ctx.fillRect(lx - 2, ly - 10, tw + 4, 13);

        ctx.fillStyle = isConnected ? '#9be7ff' : '#7ea3c4';
        ctx.fillText(labelText, lx, ly);
      });
    });

    // 拠点マーカーと拠点名ラベルの描画
    bases.forEach(function(b) {
      const px = b.x * w;
      const py = b.y * h;
      const isSelected = b.id === selectedBaseId;

      if (isSelected) {
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(px, py, 15, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = ownerColor(b.owner);
      ctx.beginPath();
      ctx.arc(px, py, 7.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#050e17';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.font = isSelected ? 'bold 11.5px sans-serif' : '11px sans-serif';
      const textWidth = ctx.measureText(b.short).width;
      let tx = px + 11;
      let ty = py + 4;

      if (b.labelSide === 'left') {
        tx = px - textWidth - 11;
      } else if (b.labelSide === 'top') {
        tx = px - textWidth / 2;
        ty = py - 14;
      }

      tx = Math.max(6, Math.min(w - textWidth - 6, tx));
      ty = Math.max(14, Math.min(h - 8, ty));

      ctx.fillStyle = 'rgba(4, 12, 20, 0.78)';
      ctx.fillRect(tx - 2, ty - 10, textWidth + 4, 14);

      ctx.fillStyle = isSelected ? '#fff3c4' : '#e8f4ff';
      ctx.fillText(b.short, tx, ty);
    });

    // 海図外周枠
    ctx.strokeStyle = 'rgba(72, 138, 196, 0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(4, 4, w - 8, h - 8);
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
