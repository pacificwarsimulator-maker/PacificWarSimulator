(function(global) {
  const MIN_SCALE = 0.65, MAX_SCALE = 6.5;
  const view = { scale: 1.0, offsetX: 0, offsetY: 0 };

  // 太平洋・東アジア・インド洋〜地中海連絡域の広域投影（lon: 15°E 〜 215°E [145°W]）
  const MIN_LON = 12.0, MAX_LON = 212.0;
  const MIN_LAT = -36.0, MAX_LAT = 50.0;

  const normalizeLon = (lon) => (lon < -30 ? lon + 360 : lon);

  function geoToWorld(lat, lon, w, h) {
    const nLon = normalizeLon(lon);
    const padX = 24, padY = 24;
    const usableW = Math.max(120, w - padX * 2);
    const usableH = Math.max(120, h - padY * 2);
    const x = padX + ((nLon - MIN_LON) / (MAX_LON - MIN_LON)) * usableW;
    const y = padY + ((MAX_LAT - lat) / (MAX_LAT - MIN_LAT)) * usableH;
    return { x, y };
  }

  function worldToGeo(wx, wy, w, h) {
    const padX = 24, padY = 24;
    const usableW = Math.max(120, w - padX * 2);
    const usableH = Math.max(120, h - padY * 2);
    let lon = MIN_LON + ((wx - padX) / usableW) * (MAX_LON - MIN_LON);
    if (lon > 180) lon -= 360;
    const lat = MAX_LAT - ((wy - padY) / usableH) * (MAX_LAT - MIN_LAT);
    return { lat: Number(lat.toFixed(3)), lon: Number(lon.toFixed(3)) };
  }

  function clampView(w, h) {
    const maxOx = w * 0.45 * view.scale;
    const maxOy = h * 0.45 * view.scale;
    view.offsetX = Math.max(-maxOx, Math.min(maxOx, view.offsetX));
    view.offsetY = Math.max(-maxOy, Math.min(maxOy, view.offsetY));
  }

  function setView(scale, ox, oy, w, h) {
    view.scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, Number(scale) || 1.0));
    if (typeof ox === 'number') view.offsetX = ox;
    if (typeof oy === 'number') view.offsetY = oy;
    if (w && h) clampView(w, h);
  }

  const resetView = () => { view.scale = 1.0; view.offsetX = 0; view.offsetY = 0; };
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

  function focusGeo(lat, lon, targetScale, w, h) {
    view.scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, targetScale || view.scale));
    const wp = geoToWorld(lat, lon, w, h);
    view.offsetX = -(wp.x - w * 0.5) * view.scale;
    view.offsetY = -(wp.y - h * 0.5) * view.scale;
    clampView(w, h);
  }

  // 概略大陸・主要島嶼シルエット（広域戦略海図用）
  const MACRO_LANDMASSES = [
    // ユーラシア大陸東岸（インド〜東南アジア〜中国〜沿海州）
    [[38, 15], [30, 32], [12, 44], [25, 67], [8, 77], [22, 88], [16, 97], [1.3, 103.8], [13.5, 100.5], [10, 105], [21, 108], [23, 114], [31, 121.8], [35, 120], [39, 118], [40, 124], [35, 129], [43, 132], [50, 140], [50, 15]],
    // 日本列島（本州・九州・四国・北海道）
    [[31.5, 130.5], [34.2, 132.5], [35.3, 139.8], [41.3, 141.2], [43.5, 145.0], [42.0, 140.2], [37.5, 137.0], [33.5, 130.0]],
    // 台湾
    [[22.0, 120.7], [25.1, 121.6], [24.2, 120.4]],
    // フィリピン諸島
    [[18.2, 120.6], [14.6, 121.0], [10.5, 122.5], [6.5, 125.5], [8.5, 123.0], [13.5, 120.5]],
    // スマトラ・ジャワ・ボルネオ・セレベス
    [[5.5, 95.3], [-5.8, 105.5], [-6.2, 106.5], [-7.5, 113.5], [-8.4, 115.5], [-6.5, 111.0], [-4.5, 105.0], [2.0, 101.5]],
    [[6.5, 116.5], [1.5, 118.5], [-3.5, 116.0], [-2.8, 110.5], [2.0, 109.5]],
    [[1.2, 120.5], [-4.5, 122.5], [-5.2, 119.5], [-1.0, 119.5]],
    // ニューギニア島
    [[-1.2, 131.5], [-4.5, 145.0], [-9.8, 148.5], [-8.5, 141.0], [-5.0, 136.0]],
    // オーストラリア大陸
    [[-12.0, 131.0], [-11.5, 142.2], [-27.5, 153.2], [-35.5, 150.2], [-35.0, 117.5], [-22.0, 114.2], [-14.5, 126.5]],
    // ハワイ諸島（オアフ・ハワイ）
    [[21.5, -158.1], [21.2, -157.7], [20.7, -156.4], [19.5, -155.2], [19.9, -155.9]]
  ];

  const resolveOwnerColor = (o) => global.SolomonLogistics?.ownerColor(o) || '#93a8bd';

  function drawStrategicMap(ctx, w, h, state) {
    const logistics = global.SolomonLogistics;
    const world = global.SolomonStrategicWorld;
    const bases = state?.bases || [];
    const fleets = state?.fleets || [];
    const zones = world?.STRATEGIC_SEA_ZONES || [];
    const playerSide = state?.playerSide || 'JP';
    const selType = state?.selectedType || 'base';
    const selId = state?.selectedId || null;

    ctx.clearRect(0, 0, w, h);

    // 緯度経度グリッド
    ctx.save();
    ctx.strokeStyle = 'rgba(34, 84, 128, 0.22)';
    ctx.lineWidth = 1;
    ctx.fillStyle = 'rgba(130, 182, 224, 0.52)';
    ctx.font = '9px monospace';

    for (let lat = -30; lat <= 45; lat += 15) {
      const pL = geoToPixel(lat, 15, w, h), pR = geoToPixel(lat, -150, w, h);
      ctx.beginPath(); ctx.moveTo(pL.x, pL.y); ctx.lineTo(pR.x, pR.y); ctx.stroke();
      if (pL.y > 16 && pL.y < h - 16) ctx.fillText(lat === 0 ? '0°' : lat > 0 ? `${lat}°N` : `${Math.abs(lat)}°S`, 6, pL.y - 2);
    }
    [30, 60, 90, 120, 150, 180, -150].forEach((lon) => {
      const pT = geoToPixel(48, lon, w, h), pB = geoToPixel(-34, lon, w, h);
      ctx.beginPath(); ctx.moveTo(pT.x, pT.y); ctx.lineTo(pB.x, pB.y); ctx.stroke();
      if (pB.x > 20 && pB.x < w - 30) ctx.fillText(lon === 180 ? '180°' : lon > 0 ? `${lon}°E` : `${Math.abs(lon)}°W`, pB.x - 14, h - 8);
    });
    ctx.restore();

    // 大陸・島嶼シルエット描画
    ctx.save();
    MACRO_LANDMASSES.forEach((poly) => {
      const pts = poly.map(([lat, lon]) => geoToPixel(lat, lon, w, h));
      ctx.beginPath();
      pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
      ctx.fillStyle = '#0f2720';
      ctx.fill();
      ctx.strokeStyle = '#3b8c70';
      ctx.lineWidth = 1.1;
      ctx.stroke();
    });
    ctx.restore();

    // 海域ゾーン（制海権サークル・交戦警告表示）
    const pendingSet = new Set((state?.pendingEncounters || []).map((e) => e.zoneId));
    ctx.save();
    zones.forEach((z) => {
      const pos = geoToPixel(z.lat, z.lon, w, h);
      const r = Math.max(16, (z.radiusNm / 60) * 4.2 * view.scale);
      const zFleets = fleets.filter((f) => f.strategicZoneId === z.id && (f.ships || []).some((sh) => !sh.sunk));
      const hasAxis = zFleets.some((f) => logistics?.getAllianceKey(f.owner) === 'AXIS');
      const hasAllies = zFleets.some((f) => logistics?.getAllianceKey(f.owner) === 'ALLIES');
      const isPending = pendingSet.has(z.id);

      ctx.strokeStyle = isPending ? '#ff4d4f' : (hasAxis && hasAllies) ? '#faad14' : hasAxis ? 'rgba(255,107,107,0.32)' : hasAllies ? 'rgba(92,168,255,0.32)' : 'rgba(64,126,178,0.18)';
      ctx.fillStyle = isPending ? 'rgba(255, 77, 79, 0.14)' : hasAxis && !hasAllies ? 'rgba(255,107,107,0.04)' : hasAllies && !hasAxis ? 'rgba(92,168,255,0.04)' : 'transparent';
      ctx.lineWidth = isPending ? 2.0 : 1.0;
      ctx.setLineDash(isPending ? [4, 3] : [3, 4]);
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);

      if (view.scale >= 1.15 || isPending) {
        ctx.font = isPending ? 'bold 9.5px sans-serif' : '8.5px sans-serif';
        ctx.fillStyle = isPending ? '#ffccc7' : 'rgba(155, 200, 238, 0.55)';
        ctx.textAlign = 'center';
        ctx.fillText(isPending ? `⚔交戦発生: ${z.name}` : z.name, pos.x, pos.y + r + 10);
        ctx.textAlign = 'left';
      }
    });
    ctx.restore();

    // 戦略シーレーン（拠点間連絡航路）
    const baseMap = new Map(bases.map((b) => [b.id, b]));
    const drawnLines = new Set();
    ctx.save();
    ctx.strokeStyle = 'rgba(84, 154, 214, 0.24)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    bases.forEach((b) => {
      (b.routes || []).forEach((rt) => {
        const dst = baseMap.get(rt.to);
        if (!dst) return;
        const key = [b.id, dst.id].sort().join('::');
        if (drawnLines.has(key)) return;
        drawnLines.add(key);
        const p1 = geoToPixel(b.lat, b.lon, w, h), p2 = geoToPixel(dst.lat, dst.lon, w, h);
        ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
      });
    });
    ctx.setLineDash([]);
    ctx.restore();

    // 拠点描画
    bases.forEach((b) => {
      const pos = geoToPixel(b.lat, b.lon, w, h);
      const isSel = selType === 'base' && selId === b.id;
      const col = resolveOwnerColor(b.owner);
      ctx.save();
      if (isSel) {
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.arc(pos.x, pos.y, 12, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.fillStyle = col;
      ctx.beginPath();
      if (b.isDockyard) {
        ctx.rect(pos.x - 5.5, pos.y - 5.5, 11, 11);
      } else {
        ctx.arc(pos.x, pos.y, 5.2, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.strokeStyle = '#040b12';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.font = isSel ? 'bold 10.5px sans-serif' : '9.5px sans-serif';
      const label = `${b.isDockyard ? '⚓' : ''}${b.short}`;
      ctx.fillStyle = isSel ? '#fff3c4' : '#d8ebfa';
      ctx.fillText(label, pos.x + 8, pos.y + 3);
      ctx.restore();
    });

    // 艦隊・輸送船団の予定針路描画
    fleets.forEach((f) => {
      if (!f.waypoints?.length || f.owner !== playerSide) return;
      const pts = [[f.lat, f.lon], ...f.waypoints].map(([lat, lon]) => geoToPixel(lat, lon, w, h));
      ctx.save();
      ctx.strokeStyle = selType === 'fleet' && selId === f.id ? '#ff9f43' : 'rgba(255,159,67,0.45)';
      ctx.lineWidth = selType === 'fleet' && selId === f.id ? 2.0 : 1.2;
      ctx.setLineDash([5, 3]);
      ctx.beginPath();
      pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    });

    // 艦隊・輸送船団アイコン描画
    fleets.forEach((f, idx) => {
      const alive = (f.ships || []).filter((sh) => !sh.sunk);
      if (!alive.length) return;
      // 同一拠点停泊時の重なり防止オフセット
      const angle = (idx % 6) * (Math.PI / 3);
      const pos = geoToPixel(f.lat, f.lon, w, h);
      const ox = pos.x + Math.cos(angle) * 10;
      const oy = pos.y - 10 + Math.sin(angle) * 6;
      const isSel = selType === 'fleet' && selId === f.id;
      const col = resolveOwnerColor(f.owner);

      ctx.save();
      if (isSel) {
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.arc(ox, oy, 11, 0, Math.PI * 2); ctx.stroke();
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
      ctx.font = isSel ? 'bold 10px sans-serif' : '9px sans-serif';
      ctx.fillStyle = isSel ? '#fff3c4' : '#ffe8c2';
      ctx.fillText(`${flagTag}${f.short}(${alive.length})`, ox + 8, oy + 3);
      ctx.restore();
    });

    // スケール表示
    ctx.fillStyle = 'rgba(155, 214, 255, 0.78)';
    ctx.font = '9.5px monospace';
    ctx.fillText(`広域戦略海図 | x${view.scale.toFixed(1)} | 1ターン=3日`, w - 185, h - 8);
  }

  function findHitUnit(cx, cy, w, h, bases, fleets) {
    let best = null, minD = 22;
    (fleets || []).forEach((f, idx) => {
      if (!(f.ships || []).some((sh) => !sh.sunk)) return;
      const angle = (idx % 6) * (Math.PI / 3);
      const pos = geoToPixel(f.lat, f.lon, w, h);
      const ox = pos.x + Math.cos(angle) * 10;
      const oy = pos.y - 10 + Math.sin(angle) * 6;
      const d = Math.hypot(ox - cx, oy - cy);
      if (d < minD) { minD = d; best = { type: 'fleet', item: f }; }
    });
    if (best) return best;

    (bases || []).forEach((b) => {
      const pos = geoToPixel(b.lat, b.lon, w, h);
      const d = Math.hypot(pos.x - cx, pos.y - cy);
      if (d < minD) { minD = d; best = { type: 'base', item: b }; }
    });
    return best;
  }

  global.SolomonStrategicMap = {
    drawStrategicMap,
    findHitUnit,
    setView,
    resetView,
    getView,
    focusGeo,
    geoToPixel,
    pixelToGeo
  };
})(window);
