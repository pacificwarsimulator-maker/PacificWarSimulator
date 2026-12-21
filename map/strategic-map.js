(function(global) {
  const MIN_SCALE = 1.0, MAX_SCALE = 48.0, DETAIL_SCALE = 10.5;
  const view = { scale: DETAIL_SCALE, offsetX: 0, offsetY: 0, initialized: false };
  let lastHitRects = [];
  const landClipCache = new Map(), seaClipCache = new Map(); // sig→Path2D（背景余白用と通常用を共存させる）
  const terrainShapeCache = new Map(); // 地形リージョン番号→不規則輪郭の調和波（決定的・毎回同じ形）
  const seaLinkCache = new Map(); // 拠点ペア→海路ウェイポイント列（描画用、生成はフレーム予算で漸進）
  let landLinkState = null; // 陸路リンクの辺マップ・経路キャッシュ（路線定義が変わるまで保持）
  let seaLinkRedrawScheduled = false;
  const lastContacts = new Map(); // fleetId -> {lat,lon,turn,short,owner}
  const clearLastContacts = () => lastContacts.clear(); // 新規開始・ロード時に前ゲームの残像を持ち越さない

  // 投影範囲: 西66°E(インド) 〜 東246°E(114°W・米西岸), 南46°S(タスマニア・NZ南島) 〜 北58°N
  const MIN_LON = 66.0, MAX_LON = 246.0, MIN_LAT = -46.0, MAX_LAT = 58.0;
  const CENTER_LAT = 22.0, CENTER_LON = 156.0, COS_REF = Math.cos((28 * Math.PI) / 180);
  const HOME_FOCUS = { lat: 38.5, lon: 133.5, scale: DETAIL_SCALE };

  const normalizeLon = (lon) => (lon < -30 ? lon + 360 : lon);
  const isBoxOffscreen = (p1, p2, w, h, pad = 20) =>
    Math.max(p1.x, p2.x) < -pad || Math.min(p1.x, p2.x) > w + pad || Math.max(p1.y, p2.y) < -pad || Math.min(p1.y, p2.y) > h + pad;

  // 投影は map-helpers のファクトリへ一本化（計算式・丸め・clamp は従来と同一）
  const { getPpd, setView, focusGeo, getView, geoToPixel, pixelToGeo } =
    global.SolomonMapHelpers.createProjection({
      view, minScale: MIN_SCALE, maxScale: MAX_SCALE, margin: 32,
      spanLon: () => MAX_LON - MIN_LON, spanLat: () => MAX_LAT - MIN_LAT,
      centerLat: () => CENTER_LAT, centerLon: () => CENTER_LON, cosRef: () => COS_REF,
      bounds: () => ({ minLat: MIN_LAT, maxLat: MAX_LAT, minLon: MIN_LON, maxLon: MAX_LON }),
      pad: (v) => { const p = v.scale <= 1.05 ? 48 : 24; return [p, p]; },
      adjustInputLon: (lon) => normalizeLon(lon),
      adjustOutputLon: (lon) => (lon > 180 ? lon - 360 : lon),
      roundGeo: true,
      onViewChange: () => { view.initialized = true; lastHitRects = []; } // 表示位置が変わったら旧ラベル矩形の当たり判定を無効化する
    });

  function resetView(w, h) {
    if (w && h) focusGeo(HOME_FOCUS.lat, HOME_FOCUS.lon, HOME_FOCUS.scale, w, h);
    else { view.scale = HOME_FOCUS.scale; view.initialized = false; }
  }

  const expandCoastPolygon = (rawCoords, seed = 1, coastType = 'smooth') => window.SolomonMapHelpers.expandCoastPolygon(rawCoords, seed, coastType, 'strategic', normalizeLon);

  // 実海岸線Path2D（ビュー単位キャッシュ）。地形質感・勢力圏は陸地へ、海域・浅海は海へクリップし地理と矛盾させない
  let coastBboxCache = null; // リング毎bbox（画面外カリング用。海岸線データ差し替え時のみ再計算）
  function coastRingBboxes(coast) {
    if (coastBboxCache?.src === coast) return coastBboxCache.boxes;
    const boxes = coast.map((ring) => {
      let minLat = 90, maxLat = -90, minLon = 999, maxLon = -999;
      for (let i = 0; i + 1 < ring.length; i += 2) {
        const lon = ring[i + 1] > 180 ? ring[i + 1] - 360 : ring[i + 1];
        if (ring[i] < minLat) minLat = ring[i]; if (ring[i] > maxLat) maxLat = ring[i];
        if (lon < minLon) minLon = lon; if (lon > maxLon) maxLon = lon;
      }
      return { minLat, maxLat, minLon, maxLon };
    });
    coastBboxCache = { src: coast, boxes };
    return boxes;
  }
  const ringOnScreen = (box, w, h, pad = 30) => !isBoxOffscreen(
    geoToPixel(box.maxLat, box.minLon, w, h), geoToPixel(box.minLat, box.maxLon, w, h), w, h, pad);
  // 小さいリングは間引きで退化（3点未満）させない
  const ringStride = (ring, base) => Math.max(1, Math.min(base, Math.floor((ring.length / 2 - 1) / 2) || 1));
  function getLandClipPath(w, h, pad = 60) {
    const coast = global.SolomonCoastline;
    if (!Array.isArray(coast) || !coast.length || typeof global.Path2D === 'undefined') return null;
    const sig = [w, h, view.scale, view.offsetX, view.offsetY, pad].join('|');
    if (!landClipCache.has(sig)) {
      const path = new global.Path2D(), cStride = view.scale >= 3.0 ? 1 : view.scale >= 1.6 ? 2 : 3;
      const boxes = coastRingBboxes(coast);
      coast.forEach((ring, ri) => {
        if (!ringOnScreen(boxes[ri], w, h, pad)) return; // 画面外リングはクリップPathへ入れない
        let started = false;
        for (let i = 0; i + 1 < ring.length; i += 2 * ringStride(ring, cStride)) {
          const q = geoToPixel(ring[i], ring[i + 1] > 180 ? ring[i + 1] - 360 : ring[i + 1], w, h);
          if (!started) { path.moveTo(q.x, q.y); started = true; } else path.lineTo(q.x, q.y);
        }
        path.closePath();
      });
      if (landClipCache.size > 4) landClipCache.clear();
      landClipCache.set(sig, path);
    }
    return landClipCache.get(sig);
  }
  function clipToLand(ctx, w, h, pad) { const p = getLandClipPath(w, h, pad); if (p) ctx.clip(p); return Boolean(p); }
  function clipToSea(ctx, w, h, pad = 60) {
    const land = getLandClipPath(w, h, pad);
    if (!land) return false;
    const sig = [w, h, view.scale, view.offsetX, view.offsetY, pad].join('|');
    if (!seaClipCache.has(sig)) {
      const path = new global.Path2D();
      path.rect(-pad - 40, -pad - 40, w + (pad + 40) * 2, h + (pad + 40) * 2);
      if (typeof path.addPath === 'function') path.addPath(land);
      if (seaClipCache.size > 4) seaClipCache.clear();
      seaClipCache.set(sig, path);
    }
    ctx.clip(seaClipCache.get(sig), 'evenodd');
    return true;
  }

  const { BATHYMETRY, LANDMASS_ROWS, CHINA_MOUNTAIN_SPINES, INLAND_WATERWAYS, effectiveWaterwayMinScale,
    POLITICAL_BORDERS, TERRAIN_REGIONS, TERRAIN_DOTS, GEO_LABELS } = global.SolomonGeoData;

  const LANDMASSES = LANDMASS_ROWS.map(([name, tier, coast, seed, rawCoords, spineCoords]) => {
    const exp = expandCoastPolygon(rawCoords, seed, coast);
    return { name, tier, coords: exp.coords, bbox: exp.bbox, spine: Array.isArray(spineCoords) ? spineCoords.map(([lat, lon]) => [lat, normalizeLon(lon)]) : null };
  });


  function resolveDiplomaticColor(owner, playerSide = 'JP', eraYear = 1935, eraMonth = 1) {
    const logi = global.SolomonLogistics;
    if (!owner || owner === 'NEUTRAL') return '#eab308';
    if (owner === playerSide) return '#3b82f6';
    if (logi?.isAlliedFaction?.(owner, playerSide)) return '#22c55e';
    if (logi?.areFactionsAtWar?.(owner, playerSide, eraYear, eraMonth)) return '#ef4444';
    return '#eab308';
  }

  const getMaxVisibleTier = (scale) => (scale < 3.2 ? 3 : scale < DETAIL_SCALE ? 2 : 3);
  const tracePath = (ctx, pts, close = true) => { ctx.beginPath(); pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y))); if (close) ctx.closePath(); };

  // 索敵距離比の一本化: 1以下で可視、閾値で接触精度。定数は情報レイヤー描画と共有する。
  const RECON_RANGE = { baseMin: 260, baseBonusWar: 130, baseBonusPeace: 90, fleetWar: 360, fleetPeace: 280 };
  function strategicReconRatio(fleet, bases, fleets, playerSide, eraYear, eraMonth) {
    const logi = global.SolomonLogistics;
    const isFriendly = (own) => own === playerSide || Boolean(logi?.isAlliedFaction?.(own, playerSide));
    if (!fleet || isFriendly(fleet.owner)) return 0;
    const isWar = Boolean(logi?.areFactionsAtWar?.(fleet.owner, playerSide, eraYear, eraMonth));
    const baseBonus = isWar ? RECON_RANGE.baseBonusWar : RECON_RANGE.baseBonusPeace;
    const fleetRange = isWar ? RECON_RANGE.fleetWar : RECON_RANGE.fleetPeace;
    let best = 99;
    (bases || []).forEach((b) => { if (isFriendly(b.owner)) best = Math.min(best, logi.calcNauticalMiles(b.lat, b.lon, fleet.lat, fleet.lon) / Math.max(RECON_RANGE.baseMin, (b.airbaseLv || 1) * baseBonus)); });
    (fleets || []).forEach((f) => { if (isFriendly(f.owner) && (f.ships || []).some((sh) => !sh.sunk)) best = Math.min(best, logi.calcNauticalMiles(f.lat, f.lon, fleet.lat, fleet.lon) / fleetRange); });
    return best;
  }
  const isStrategicFleetVisible = (fleet, bases, fleets, playerSide, eraYear, eraMonth) =>
    Boolean(fleet) && strategicReconRatio(fleet, bases, fleets, playerSide, eraYear, eraMonth) <= 1;
  function reconQuality(fleet, bases, fleets, playerSide, eraYear, eraMonth) {
    const best = strategicReconRatio(fleet, bases, fleets, playerSide, eraYear, eraMonth);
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

  // ラベル配置の外周は画面端近くまで使い、上部ボタン・凡例・ズーム等の実在する重なりだけを
  // occupied へ登録して避ける（上端44pxを全幅で空けると画面端拠点のラベルが脱落する）。
  const LABEL_BOUNDS = { left: 3, right: 3, top: 5, bottom: 5, cornerRight: 56, cornerBottom: 126 };
  function registerMapOverlayOccupied(occupied, w, h, s) {
    const layerW = Math.min(212, Math.max(0, w - 156));
    occupied.push(
      { x: 0, y: 0, w: 78, h: 42, ownerTag: 'mapOverlay' },
      { x: w - 78, y: 0, w: 78, h: 42, ownerTag: 'mapOverlay' },
      { x: (w - layerW) / 2, y: 0, w: layerW, h: 42, ownerTag: 'mapOverlay' },
      { x: 14, y: h - 68, w: 44, h: 44, ownerTag: 'mapOverlay' } // コンパス（左下）
    );
    // 地形凡例は2段の小型表示（コンパスの右へ置き、コンパスを塗り潰さない）
    if (s >= DETAIL_SCALE && w >= 360) occupied.push({ x: 58, y: h - 40, w: 124, h: 34, ownerTag: 'mapOverlay' });
    // スケールバー・倍率表示（右下、ズームボタンの左）も後段描画でラベルを覆うため先行登録する
    occupied.push({ x: Math.max(0, w - 208), y: h - 44, w: 152, h: 42, ownerTag: 'mapOverlay' });
  }
  const tryPlaceLabel = (ctx, text, x, y, font, w, h, occupied, boxH = 12, padX = 2, topOff = 9, ownerTag = null) =>
    window.SolomonMapHelpers.tryPlaceLabel(ctx, text, x, y, font, w, h, occupied, boxH, padX, topOff, LABEL_BOUNDS, ownerTag);
  // B案質感刷新第2段階: 戦略マップのラベルはピル型バッジをやめ、文字＋暗い縁取り（ハロー）を基本にする。
  // 配置矩形・当たり判定は従来と同一。旧ピルの枠色（選択・原料不足・交戦等）は文字下のアクセント線で残す。
  const drawHaloLabel = (ctx, text, x, y, font, textColor, accentColor, w, h, occupied, boxH = 13, hitTarget = null, ownerTag = null) =>
    window.SolomonMapHelpers.drawHaloLabel(ctx, text, x, y, font, textColor, accentColor, w, h, occupied, boxH, LABEL_BOUNDS,
      hitTarget ? (rect) => lastHitRects.push({ rect, type: hitTarget.type, item: hitTarget.item, cluster: hitTarget.cluster || null, lat: hitTarget.lat, lon: hitTarget.lon }) : null, ownerTag);
  const fillHaloText = (ctx, text, x, y, fillStyle) => window.SolomonMapHelpers.fillHaloText(ctx, text, x, y, fillStyle);

  function drawHexagon(ctx, cx, cy, r) {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i - Math.PI / 6;
      const px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  // マーカー輪郭: 暗い下縁の上に白い輪を重ねる（B案試作）。現在のパスへ2回ストロークする。
  function strokeMarker(ctx) {
    ctx.strokeStyle = 'rgba(4,11,18,0.9)'; ctx.lineWidth = 2.6; ctx.stroke();
    ctx.strokeStyle = 'rgba(240,250,255,0.92)'; ctx.lineWidth = 1.15; ctx.stroke();
  }

  function drawBadgeDot(ctx, cx, cy, r, fill, text = '', textColor = '#ffffff') {
    ctx.fillStyle = fill;
    ctx.strokeStyle = '#040b12';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (text) {
      ctx.fillStyle = textColor;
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

  // 原料不足バッジ判定のキャッシュ: パン中の再描画ごとに全友好拠点の産業シミュレーションを
  // 回さない。ターン＋判定入力（在庫・施設・損傷・負担・技術倍率等）の署名が変われば再計算する。
  const shortageCache = new WeakMap();
  const shortageCacheStats = { hits: 0, misses: 0 };
  const SHORTAGE_STOCK_KEYS = ['crudeOil', 'heavyOil', 'diesel', 'avgas', 'ironOre', 'scrapIron', 'iron', 'bauxite', 'aluminum', 'cement', 'coal', 'ammo', 'food', 'water', 'machineTools'];
  function shortageStatesOf(b, logi, factions, turn) {
    // ターン処理が焼き付けた industryStatus はその後の貿易・占領・工事完了・同ターン内操作で
    // 古くなるため、署名キャッシュ側へ一本化する（詳細パネルの鮮度と一致させる）。
    if (!logi?.simulateBaseIndustry) return [];
    const techMul = global.SolomonTechTree?.industryProdMulOf?.(factions, b.owner);
    const sig = JSON.stringify([turn, b.owner, b.groundBattle?.active ? 1 : 0, b.allyBurdenFactor || 1,
      b.industry || {}, b.industryDamage || {}, b.prodPerTurn || {}, b.innateCementProd ?? null,
      b.maxStock || {}, b.portLv || 0, b.airbaseLv || 0, b.population || 0, b.tier || 2, b.isDockyard ? 1 : 0,
      Number.isFinite(techMul) ? techMul : 1, SHORTAGE_STOCK_KEYS.map((k) => b[k] || 0)]);
    const cached = shortageCache.get(b);
    if (cached && cached.sig === sig) { shortageCacheStats.hits++; return cached.states; }
    shortageCacheStats.misses++;
    const states = Object.values(logi.simulateBaseIndustry(b, factions).industryStatus || {})
      .filter((st) => st?.shortageKey);
    shortageCache.set(b, { sig, states });
    return states;
  }

  // 拠点マーカーの画面配置: 広域ではクラスタ化、通常倍率では近接マーカー（京浜・横須賀等）を
  // 引き出し線つきで散らして重なりを解消する。描画と当たり判定で共用する。
  function computeBaseScreenNodes(bases, w, h, opts = {}) {
    const s = view.scale;
    const items = (bases || []).map((b) => {
      const pos = geoToPixel(b.lat, b.lon, w, h);
      return { base: b, baseX: pos.x, baseY: pos.y, x: pos.x, y: pos.y, cluster: null,
        priority: baseLabelPriority(b, opts.playerSide, opts.selId, opts.dockedBaseId)
          // 画面端の拠点は候補が画面外へ出やすいため、ラベル配置の優先度を少し上げる
          + ((pos.x < 56 || pos.x > w - 56 || pos.y < 64 || pos.y > h - 64) ? 14 : 0) };
    }).filter((n) => n.baseX > -40 && n.baseX < w + 40 && n.baseY > -40 && n.baseY < h + 40);
    items.sort((a, b) => b.priority - a.priority);
    const used = new Array(items.length).fill(false), nodes = [];
    const groupRadius = s < 3.2 ? 44 : 21;
    // 鎖状連結の肥大化防止: 最大構成員数と種拠点からの半径に上限を置く。
    // 広域では上限12だと上限到達クラスタが隣同士に並びラベルが脱落するため、
    // 構成員上限を上げたうえで近いクラスタ同士を後段で統合する（下の統合パス）。
    const maxGroupMembers = s < 3.2 ? 18 : 12;
    const maxSeedDist = s < 3.2 ? 76 : 34;
    for (let i = 0; i < items.length; i++) {
      if (used[i]) continue;
      const group = [items[i]]; used[i] = true;
      for (let qi = 0; qi < group.length && group.length < maxGroupMembers; qi++) {
        for (let j = 0; j < items.length && group.length < maxGroupMembers; j++) {
          if (!used[j]
            && Math.hypot(items[j].baseX - group[qi].baseX, items[j].baseY - group[qi].baseY) < groupRadius
            && Math.hypot(items[j].baseX - items[i].baseX, items[j].baseY - items[i].baseY) <= maxSeedDist) {
            group.push(items[j]); used[j] = true;
          }
        }
      }
      group.sort((a, b) => b.priority - a.priority); // 代表は優先度順の先頭に戻す
      if (s < 3.2 && group.length > 1) {
        // 代表は長い正式名が消えないよう加点で選び直す。ただし構成内にtier1がある場合は
        // tier3の長い名前が主要拠点を押しのけないよう加点しない（監査で副作用を確認）。
        const hasTier1 = group.some((n) => (n.base.tier || 2) === 1);
        const repBonus = (n) => (hasTier1 && (n.base.tier || 2) > 1 ? 0 : Math.min(80, (n.base.short || '').length * 9));
        group.sort((a, b) => (b.priority + repBonus(b)) - (a.priority + repBonus(a)));
        // 選択中・停泊先を含むクラスタはその拠点の真位置を中心にし、当たり判定と表示を一致させる
        const selNode = group.find((n) => n.base.id === opts.selId || n.base.id === opts.dockedBaseId);
        const cx = selNode ? selNode.baseX : group.reduce((a, n) => a + n.baseX, 0) / group.length;
        const cy = selNode ? selNode.baseY : group.reduce((a, n) => a + n.baseY, 0) / group.length;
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
          n.x = cx + Math.cos(a) * scatterR; n.y = cy + Math.sin(a) * scatterR * 0.86; n.labelAngle = a;
        });
        group.forEach((n) => nodes.push(n));
      } else nodes.push(group[0]);
    }
    if (s < 3.2) {
      // 近いクラスタ・単独拠点の統合: 中心間64px未満で、統合後の構成員が28件以内、
      // かつ全構成員が新中心から100px以内に収まる場合だけまとめる（地理的に離れた
      // クラスタを無理に1つへ寄せてタップ拡大時に構成員が画面外へ消える事態を防ぐ）。
      let merged = true;
      while (merged) {
        merged = false;
        outer: for (let i = 0; i < nodes.length; i++) {
          for (let j = i + 1; j < nodes.length; j++) {
            const a = nodes[i], b = nodes[j];
            const aMembers = a.cluster || [a.base], bMembers = b.cluster || [b.base];
            if (aMembers.length + bMembers.length > 28) continue;
            if (Math.hypot(a.x - b.x, a.y - b.y) >= 64) continue;
            const members = [...aMembers, ...bMembers];
            const selMember = members.find((m) => m.id === opts.selId || m.id === opts.dockedBaseId);
            const cx = selMember ? geoToPixel(selMember.lat, selMember.lon, w, h).x
              : members.reduce((sum, m) => sum + geoToPixel(m.lat, m.lon, w, h).x, 0) / members.length;
            const cy = selMember ? geoToPixel(selMember.lat, selMember.lon, w, h).y
              : members.reduce((sum, m) => sum + geoToPixel(m.lat, m.lon, w, h).y, 0) / members.length;
            if (members.some((m) => { const q = geoToPixel(m.lat, m.lon, w, h); return Math.hypot(q.x - cx, q.y - cy) > 100; })) continue;
            const rep = a.priority >= b.priority ? a : b;
            // 長い正式名の拠点（エスピリトゥサント等）が統合で代表名から消えないよう、
            // 代表は優先度に長い名前の加点をして選び直す
            const repBase = members.reduce((best, m) => {
              const hasTier1 = members.some((x) => (x.tier || 2) === 1);
              const score = baseLabelPriority(m, opts.playerSide, opts.selId, opts.dockedBaseId)
                + (hasTier1 && (m.tier || 2) > 1 ? 0 : Math.min(80, (m.short || '').length * 9));
              return !best || score > best.score ? { base: m, score } : best;
            }, null).base;
            nodes.splice(j, 1);
            const repPos = geoToPixel(repBase.lat, repBase.lon, w, h);
            nodes[i] = { ...rep, base: repBase, baseX: repPos.x, baseY: repPos.y,
              priority: baseLabelPriority(repBase, opts.playerSide, opts.selId, opts.dockedBaseId),
              x: cx, y: cy, cluster: members };
            merged = true;
            break outer;
          }
        }
      }
    }
    return nodes.sort((a, b) => b.priority - a.priority);
  }

  // クラスタ中心（緯度経度）: 経度は円平均にする。単純平均だと日付変更線をまたぐ
  // クラスタ（スバ・ダッチハーバー等）のタップ拡大先が地球の反対側へ飛ぶ。
  function clusterCenterGeo(cluster) {
    const lat = cluster.reduce((a, b) => a + b.lat, 0) / cluster.length;
    let sx = 0, sy = 0;
    cluster.forEach((b) => { const r = b.lon * Math.PI / 180; sx += Math.cos(r); sy += Math.sin(r); });
    const lon = Math.hypot(sx, sy) < 1e-9 ? cluster[0].lon : Math.atan2(sy, sx) * 180 / Math.PI;
    return { lat, lon };
  }

  // 地形はラベル接頭辞でなくマーカー左下の小さな色点で示し、拠点名を最優先で読めるようにする
  const TERRAIN_DOT = { mountain: '#c9a86a', jungle: '#2fae5f', river: '#38a8e4', urban: '#c4b5d9', island: '#e7d08a', plain: '#a8b878' };
  const BRANCH_GLYPH = { infantry: '歩', artillery: '砲', armor: '機', engineer: '工', recon: '偵', signals: '通', medical: '衛', security: '治', logistics: '輜', coastalArtillery: '沿', antiAir: '空', heavyMachinery: '重', landingCraft: '艇' };

  const INLAND_ZONE_IDS = new Set(['zone_manchuria', 'zone_china_inland']);
  const GEO_LABELS_SORTED = [...GEO_LABELS].sort((a, b) => ({ strait: 0, detail: 1, region: 2, medium: 3, wide: 4 }[a.level] - { strait: 0, detail: 1, region: 2, medium: 3, wide: 4 }[b.level]));
  // 戦況アニメーション位置（描画と当たり判定で共用し、タップずれを構造的に防ぐ）
  function makeAnimPos(anim) {
    const animT = anim ? Math.max(0, Math.min(1, (Date.now() - anim.t0) / (anim.duration || 900))) : 1;
    const animEase = 1 - Math.pow(1 - animT, 3);
    const pos = (f) => {
      const from = anim?.from?.[f.id];
      if (!from || animT >= 1) return { lat: f.lat, lon: f.lon };
      let dLon = f.lon - from[1]; if (dLon > 180) dLon -= 360; if (dLon < -180) dLon += 360;
      return { lat: from[0] + (f.lat - from[0]) * animEase, lon: from[1] + dLon * animEase };
    };
    return { animT, animPos: pos };
  }
  function visibleBaseList(bases, selType, selId, selectedDockedBaseId, maxVisibleTier) {
    return (bases || []).filter((b) => (selType === 'base' && selId === b.id) || selectedDockedBaseId === b.id || b.groundBattle?.active || (b.tier || 2) <= maxVisibleTier);
  }

  // drawStrategicMap のレイヤー分割: 各層は env（共有状態）を受け取り、登録順（occupied/deferredLabels）と
  // 描画順序は従来のセクション順を厳守する。描画コール列ハッシュのゴールデンで不変を確認する。
  function makeLinkHelpers(env) {
    const { ctx, w, h, railways, baseMap } = env;
    const drawGeoLink = (b1, b2, strokeStyle, lineWidth, dash) => {
      if (!b1 || !b2) return false;
      const p1 = geoToPixel(b1.lat, b1.lon, w, h), p2 = geoToPixel(b2.lat, b2.lon, w, h);
      if (isBoxOffscreen(p1, p2, w, h)) return false;
      ctx.strokeStyle = strokeStyle; ctx.lineWidth = lineWidth; ctx.setLineDash(dash);
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
      return true;
    };

    // 折れ線描画（海路ウェイポイント・鉄道via列用）。直線で陸海を横切る絵を出さない
    const drawGeoPolyline = (pts, strokeStyle, lineWidth, dash) => {
      if (!pts || pts.length < 2) return false;
      const px = pts.map(([lat, lon]) => geoToPixel(lat, lon, w, h));
      const xs = px.map((q) => q.x), ys = px.map((q) => q.y);
      if (isBoxOffscreen({ x: Math.min(...xs), y: Math.min(...ys) }, { x: Math.max(...xs), y: Math.max(...ys) }, w, h)) return false;
      ctx.strokeStyle = strokeStyle; ctx.lineWidth = lineWidth; ctx.setLineDash(dash);
      ctx.beginPath(); px.forEach((q, i) => (i === 0 ? ctx.moveTo(q.x, q.y) : ctx.lineTo(q.x, q.y))); ctx.stroke();
      return true;
    };
    // 海路リンク: buildSeaWaypoints結果をペア単位でキャッシュ。シーレーン全438ペアの生成は
    // 合計約2.8秒かかるため、1フレーム10ms予算で漸進生成し、残りは再描画を予約する。
    // 貿易・船団など少数で重要なリンクは immediate で即時生成する。
    let seaGenStart = null;
    const seaLinkPts = (b1, b2, immediate) => {
      if (!b1 || !b2 || !b1.id || !b2.id) return null;
      const key = [b1.id, b2.id].sort().join('::');
      const hit = seaLinkCache.get(key);
      if (hit) return hit.from === b1.id ? hit.pts : hit.pts.slice().reverse();
      if (!immediate) {
        const now = Date.now();
        if (seaGenStart === null) seaGenStart = now;
        if (now - seaGenStart > 10) { env.seaLinkPending = true; return null; }
      }
      const wp = global.SolomonSeaRoute?.buildSeaWaypoints?.([b1.lat, b1.lon], [b2.lat, b2.lon]);
      const pts = wp && wp.length ? [[b1.lat, b1.lon], ...wp] : [[b1.lat, b1.lon], [b2.lat, b2.lon]];
      if (seaLinkCache.size > 1200) seaLinkCache.clear();
      seaLinkCache.set(key, { from: b1.id, pts });
      return pts;
    };
    const drawSeaLink = (b1, b2, strokeStyle, lineWidth, dash, immediate) => {
      const pts = seaLinkPts(b1, b2, immediate);
      if (!pts) return false; // 生成待ちは直線で代用せず、再描画で折れ線が出る
      return drawGeoPolyline(pts, strokeStyle, lineWidth, dash);
    };
    // 陸路リンク: 鉄道・公路のvia列を辿る。直接辺が無ければ鉄道網BFSで経路を組み立てる
    // 路線定義と拠点座標は静的なため、辺マップ・隣接・経路キャッシュはモジュール単位で保持する
    const railSig = `${railways.length}:${railways[0]?.id || ''}:${railways[railways.length - 1]?.id || ''}`;
    if (!landLinkState || landLinkState.sig !== railSig) {
      const railEdgeMap = new Map(), railAdj = new Map();
      railways.forEach((rw) => {
        railEdgeMap.set([rw.from, rw.to].sort().join('::'), rw);
        if (!railAdj.has(rw.from)) railAdj.set(rw.from, []);
        if (!railAdj.has(rw.to)) railAdj.set(rw.to, []);
        railAdj.get(rw.from).push(rw.to); railAdj.get(rw.to).push(rw.from);
      });
      landLinkState = { sig: railSig, railEdgeMap, railAdj, cache: new Map() };
    }
    const { railEdgeMap, railAdj } = landLinkState;
    const landLinkCache = landLinkState.cache;
    const landLinkPts = (b1, b2) => {
      if (!b1 || !b2 || !b1.id || !b2.id) return null;
      const key = b1.id + '::' + b2.id;
      if (landLinkCache.has(key)) return landLinkCache.get(key);
      let nodeIds = null;
      if (railEdgeMap.has([b1.id, b2.id].sort().join('::'))) nodeIds = [b1.id, b2.id];
      else {
        const prev = new Map([[b1.id, null]]), queue = [b1.id];
        while (queue.length && !prev.has(b2.id)) {
          const cur = queue.shift();
          (railAdj.get(cur) || []).forEach((nx) => { if (!prev.has(nx)) { prev.set(nx, cur); queue.push(nx); } });
        }
        if (prev.has(b2.id)) { nodeIds = []; let k = b2.id; while (k) { nodeIds.push(k); k = prev.get(k); } nodeIds.reverse(); }
      }
      let pts = null;
      if (nodeIds) {
        pts = [];
        for (let i = 0; i < nodeIds.length - 1; i++) {
          const a = baseMap.get(nodeIds[i]), b = baseMap.get(nodeIds[i + 1]);
          const rw = railEdgeMap.get([nodeIds[i], nodeIds[i + 1]].sort().join('::'));
          if (!a || !b || !rw) { pts = null; break; }
          const via = rw.from === nodeIds[i] ? (rw.via || []) : (rw.via || []).slice().reverse();
          const seg = [[a.lat, a.lon], ...via, [b.lat, b.lon]];
          pts.push(...(i === 0 ? seg : seg.slice(1)));
        }
      }
      landLinkCache.set(key, pts);
      return pts;
    };
    const drawLandLink = (b1, b2, strokeStyle, lineWidth, dash) => {
      const pts = landLinkPts(b1, b2);
      return pts ? drawGeoPolyline(pts, strokeStyle, lineWidth, dash) : drawGeoLink(b1, b2, strokeStyle, lineWidth, dash);
    };
    return { drawGeoLink, drawGeoPolyline, drawSeaLink, drawLandLink, seaLinkPts };
  }

  // 緯度に錨付けした縦グラデーション（パンで背景画像が動いても地理と一緒に動く）
  function latitudeGradient(ctx, w, h, stops) {
    const yTop = geoToPixel(58, 156, w, h).y, yBot = geoToPixel(-46, 156, w, h).y;
    const g = ctx.createLinearGradient(0, yTop, 0, yBot);
    stops.forEach(([t, col]) => g.addColorStop(t, col));
    return g;
  }
  const SEA_STOPS = [[0, '#071a2e'], [0.28, '#0a2a47'], [0.52, '#0c3552'], [0.72, '#0a2c49'], [1, '#061626']];
  const LAND_STOPS = [[0, '#2c3d2c'], [0.24, '#27452c'], [0.44, '#1f4d30'], [0.62, '#1a5233'], [0.8, '#245233'], [1, '#3d4f30']];

  function drawLayerSeaAndGrid(env) {
    const { ctx, w, h, s } = env;
    const pad = env.bgPad || 0;
    // 0. 海の緯度グラデーション（CSS背景の平坦な海を置き換える。熱帯ほど明るく高緯度ほど深い色。
    // 実測水深ではなく緯度による明暗で、深度の段差は下の等深線バンドが模式的に担う）
    ctx.save();
    ctx.fillStyle = latitudeGradient(ctx, w, h, SEA_STOPS);
    ctx.fillRect(-pad, -pad, w + pad * 2, h + pad * 2);
    ctx.restore();
    // 1. 海底地形（陸棚・海溝）。輪郭の外側へ等深線バンドを重ね、深度の段差として読めるようにする
    ctx.save(); ctx.lineJoin = 'round'; clipToSea(ctx, w, h, pad + 60); // 浅海・海溝は海域だけに描く
    const bandBase = Math.max(2.5, Math.min(9, 2.4 * Math.sqrt(s)));
    BATHYMETRY.forEach((f) => {
      const pts = f.coords.map(([lat, lon]) => geoToPixel(lat, lon, w, h));
      const tr = f.type === 'trench';
      tracePath(ctx, pts);
      [[3.4, tr ? 'rgba(10,40,78,0.20)' : 'rgba(34,150,180,0.07)'],
       [2.1, tr ? 'rgba(8,32,66,0.24)' : 'rgba(38,168,196,0.09)'],
       [1.15, tr ? 'rgba(4,20,46,0.30)' : 'rgba(52,190,210,0.11)']].forEach(([mul, col]) => {
        ctx.strokeStyle = col; ctx.lineWidth = bandBase * mul; ctx.stroke();
      });
      ctx.fillStyle = tr ? 'rgba(2,7,16,0.55)' : 'rgba(24,158,186,0.13)'; ctx.fill();
      ctx.strokeStyle = tr ? 'rgba(70,130,190,0.45)' : 'rgba(64,205,220,0.34)'; ctx.lineWidth = tr ? 1.0 : 0.85;
      if (tr) ctx.setLineDash([4, 4]); ctx.stroke(); if (tr) ctx.setLineDash([]);
    });
    ctx.restore();

    // 2. 経緯度グリッド（線は静的背景、目盛り文字は画面端固定のため動的層で描く）
    ctx.save(); ctx.strokeStyle = 'rgba(70,130,180,0.20)'; ctx.lineWidth = 1;
    const latStep = s >= 16.0 ? 1 : s >= 7.5 ? 2 : s >= 2.1 ? 5 : s >= 1.2 ? 10 : 15;
    for (let lat = -36; lat <= 56; lat += latStep) {
      const pL = geoToPixel(lat, 66, w, h), pR = geoToPixel(lat, -114, w, h);
      ctx.beginPath(); ctx.moveTo(pL.x, pL.y); ctx.lineTo(pR.x, pR.y); ctx.stroke();
    }
    const lonStep = s >= 16.0 ? 2 : s >= 7.5 ? 5 : s >= 2.1 ? 10 : s >= 1.2 ? 15 : 30;
    for (let nLon = 70; nLon <= 245; nLon += lonStep) {
      const disp = nLon > 180 ? nLon - 360 : nLon, pT = geoToPixel(58, disp, w, h), pB = geoToPixel(-38, disp, w, h);
      ctx.beginPath(); ctx.moveTo(pT.x, pT.y); ctx.lineTo(pB.x, pB.y); ctx.stroke();
    }
    ctx.restore();
  }

  function drawGridLabels(env) {
    const { ctx, w, h, s } = env;
    ctx.save(); ctx.fillStyle = 'rgba(130,182,224,0.58)'; ctx.font = '9px monospace';
    const latStep = s >= 16.0 ? 1 : s >= 7.5 ? 2 : s >= 2.1 ? 5 : s >= 1.2 ? 10 : 15;
    for (let lat = -36; lat <= 56; lat += latStep) {
      const pL = geoToPixel(lat, 66, w, h);
      if (pL.y > 16 && pL.y < h - 18) ctx.fillText(lat === 0 ? '0°' : lat > 0 ? `${lat}°N` : `${Math.abs(lat)}°S`, 5, pL.y - 2);
    }
    const lonStep = s >= 16.0 ? 2 : s >= 7.5 ? 5 : s >= 2.1 ? 10 : s >= 1.2 ? 15 : 30;
    for (let nLon = 70; nLon <= 245; nLon += lonStep) {
      const disp = nLon > 180 ? nLon - 360 : nLon, pB = geoToPixel(-38, disp, w, h);
      if (pB.x > 24 && pB.x < w - 55) ctx.fillText(disp === 180 ? '180°' : disp > 0 ? `${disp}°E` : `${Math.abs(disp)}°W`, pB.x - 14, h - 8);
    }
    ctx.restore();
  }

  function drawLayerLand(env) {
    const { ctx, w, h, s } = env;
    const pad = env.bgPad || 0;
    const landFill = latitudeGradient(ctx, w, h, LAND_STOPS); // 緯度で陸色を変える（寒冷=淡いオリーブ、熱帯=濃緑）
    // 3. 大陸・島嶼ポリゴン＆山脈陰影
    const stride = s >= 6.0 ? 1 : s >= 2.2 ? 2 : 3;
    // 3.0 実海岸線（Natural Earth 50m簡略化）。ある場合は陸地の塗り・輪郭はこちらを使う
    const coast = global.SolomonCoastline;
    if (Array.isArray(coast) && coast.length) {
      ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      const cStride = s >= 3.0 ? 1 : s >= 1.6 ? 2 : 3;
      const coastBoxes = coastRingBboxes(coast);
      // 全リングを1パスへまとめてから帯→塗り→輪郭の順で描く（監査2026-12-21）。
      // リング毎に帯と塗りを繰り返すと、後から描く島の浅海帯が先に塗った本土の陸地へ
      // 漏れるうえ、広域では数百リング×7回のストロークで再構築（ピンチ）が重くなる。
      ctx.beginPath();
      coast.forEach((ring, ri) => {
        if (!ringOnScreen(coastBoxes[ri], w, h, 40 + pad)) return; // 画面外リング（本土表示で約9割）は描かない
        let started = false;
        for (let i = 0; i + 1 < ring.length; i += 2 * ringStride(ring, cStride)) {
          const p = geoToPixel(ring[i], ring[i + 1] > 180 ? ring[i + 1] - 360 : ring[i + 1], w, h);
          if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
        }
        ctx.closePath();
      });
      // 沿岸の浅海帯（疑似等深線）: 海側へ段々に薄くなるバンド。海クリップで陸側へ漏らさず、
      // クリップが使えない環境でも直後の全リング一括塗りが陸側半分を覆う
      const shallow = Math.max(3, Math.min(10, 2.4 * Math.sqrt(s)));
      ctx.save(); clipToSea(ctx, w, h, pad + 60);
      [[3.6, 'rgba(38,140,190,0.06)'], [2.4, 'rgba(42,165,205,0.08)'],
       [1.45, 'rgba(52,190,215,0.11)'], [0.75, 'rgba(90,220,225,0.16)']].forEach(([mul, col]) => {
        ctx.strokeStyle = col; ctx.lineWidth = shallow * mul; ctx.stroke();
      });
      ctx.restore(); // 現在パスは save/restore の対象外なので、そのまま塗り・輪郭へ使える
      ctx.fillStyle = landFill; ctx.fill();
      ctx.strokeStyle = 'rgba(6,24,18,0.55)'; ctx.lineWidth = 2.2; ctx.stroke(); // 海岸の落ち影
      ctx.strokeStyle = 'rgba(120,220,180,0.95)'; ctx.lineWidth = 1.1; ctx.stroke();
      ctx.restore();
    }
    LANDMASSES.forEach((lm) => {
      if (lm.bbox && isBoxOffscreen(geoToPixel(lm.bbox.maxLat + 1, lm.bbox.minLon - 1, w, h), geoToPixel(lm.bbox.minLat - 1, lm.bbox.maxLon + 1, w, h), w, h, 20 + pad)) return;
      const pts = [];
      for (let i = 0; i < lm.coords.length; i += stride) pts.push(geoToPixel(lm.coords[i][0], lm.coords[i][1], w, h));
      if (pts.length < 3) return;

      ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      if (!coast) {
        tracePath(ctx, pts);
        ctx.strokeStyle = 'rgba(14,165,233,0.12)'; ctx.lineWidth = Math.max(3.0, Math.min(18, 4.4 * Math.sqrt(s))); ctx.stroke();
        ctx.strokeStyle = 'rgba(45,212,191,0.26)'; ctx.lineWidth = Math.max(1.3, Math.min(8, 2.0 * Math.sqrt(s))); ctx.stroke();
        ctx.fillStyle = landFill; ctx.fill();
      }

      if (s >= 1.8 || lm.spine) {
        ctx.save();
        // 実海岸線がある場合は海岸線Pathでクリップ（引数なしclipは直前の無関係なパスを使うため陰影が消えていた）
        if (coast) clipToLand(ctx, w, h, pad + 60); else { tracePath(ctx, pts); ctx.clip(); }
        if (s >= 1.8 && !coast) {
          tracePath(ctx, pts);
          ctx.strokeStyle = 'rgba(72,168,134,0.18)'; ctx.lineWidth = Math.min(22, 4.8 * Math.sqrt(s)); ctx.stroke();
          if (s >= 8.0) {
            tracePath(ctx, pts);
            ctx.strokeStyle = 'rgba(20,52,40,0.42)'; ctx.lineWidth = Math.min(10, 2.2 * Math.sqrt(s)); ctx.stroke();
          }
        }
        if (lm.spine) {
          const sPts = lm.spine.map(([lat, lon]) => geoToPixel(lat, lon, w, h)), baseW = (lm.tier === 'major' ? 14 : 7.5) * Math.sqrt(s);
          [[1.55, 'rgba(16,42,32,0.42)'], [0.88, 'rgba(30,66,50,0.38)'], [0.38, 'rgba(58,110,84,0.34)'], [0.14, 'rgba(110,168,132,0.30)']].forEach(([mul, col]) => {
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

    // 3.1 地形質感（山地=三角記号、密林=樹冠斑点、砂漠=砂色+砂丘弧、平野=淡い斑点。陸戦地形の読み取り用）
    // B案質感刷新第2段階（脱・楕円）: リージョン輪郭は決定的な疑似乱数（調和波2/3/5/8）で
    // 不規則化し、縁は縮小コピーの重ね塗りでぼかす。記号は境界までの距離で密度・大きさ・
    // 濃さに勾配をつけ、位置も決定的にずらして水玉・格子感を消す。毎回同じ絵になる。
    // 実海岸線でクリップし、海上に山・密林記号が出ないようにする（Path2Dはビュー単位でキャッシュ）
    if (s >= 1.5) {
      ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      clipToLand(ctx, w, h, pad + 60);
      const ppdT = getPpd(w, h) * s;
      const hash01 = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453123; return v - Math.floor(v); };
      // 輪郭の調和波はリージョン毎に固定（背景キャッシュ再構築でも形が変わらない）
      const shapeOf = (ri) => {
        if (!terrainShapeCache.has(ri)) {
          terrainShapeCache.set(ri, [2, 3, 5, 8].map((k, j) => [k,
            hash01(ri * 17 + j, 3.7) * 2 - 1, hash01(ri * 17 + j, 9.3) * Math.PI * 2]));
        }
        return terrainShapeCache.get(ri);
      };
      const FEATHER = { // [縮小率, 濃さ] の重ね塗り。中心ほど濃く縁は消える（旧楕円の単色塗りと同程度の総量）
        desert: ['196,154,82', [[1, 0.07], [0.84, 0.09], [0.66, 0.11], [0.46, 0.13]]],
        jungle: ['10,70,38', [[1, 0.09], [0.84, 0.10], [0.66, 0.11], [0.46, 0.12]]],
        plain: ['150,168,96', [[1, 0.025], [0.84, 0.03], [0.66, 0.035], [0.46, 0.04]]],
        mountain: ['128,102,66', [[1, 0.045], [0.84, 0.055], [0.66, 0.06], [0.46, 0.07]]]
      };
      TERRAIN_REGIONS.forEach((tr, ri) => {
        const c = geoToPixel(tr.lat, tr.lon, w, h);
        const rx = tr.rLon * COS_REF * ppdT, ry = tr.rLat * ppdT;
        const rot = (tr.rot || 0) * Math.PI / 180, cosR = Math.cos(rot), sinR = Math.sin(rot);
        // 不規則輪郭は最大1.2倍まで膨らむため、カリングのextentもその分広げる
        const extX = Math.hypot(rx * cosR, ry * sinR) * 1.22, extY = Math.hypot(rx * sinR, ry * cosR) * 1.22;
        if (c.x + extX < -20 - pad || c.x - extX > w + 20 + pad || c.y + extY < -20 - pad || c.y - extY > h + 20 + pad) return;
        const pt = (u, v) => ({ x: c.x + (u * rx) * cosR - (v * ry) * sinR, y: c.y + (u * rx) * sinR + (v * ry) * cosR });
        const harm = shapeOf(ri);
        const boundary = (th) => Math.max(0.66, Math.min(1.2,
          1 + 0.34 * harm.reduce((a, [k, amp, ph]) => a + amp * Math.sin(k * th + ph), 0) / 2.2));
        const [rgb, layers] = FEATHER[tr.kind] || FEATHER.mountain;
        layers.forEach(([shrink, alpha]) => {
          ctx.beginPath();
          for (let i = 0; i < 56; i++) {
            const th = i / 56 * Math.PI * 2, f = boundary(th) * shrink;
            const q = pt(Math.cos(th) * f, Math.sin(th) * f);
            if (i === 0) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y);
          }
          ctx.closePath();
          ctx.fillStyle = `rgba(${rgb},${alpha})`; ctx.fill();
        });
        const symbolGate = tr.kind === 'jungle' ? 2.6 : tr.kind === 'mountain' ? 2.2 : tr.kind === 'plain' ? 3.2 : 3.0;
        if (s < symbolGate) return;
        // 記号配置: 固定点列を決定的にずらし、不規則境界の内側へ収める。
        // edge=境界までの相対距離（0=縁、1=中心）。縁ほど間引き・小さく・薄くする密度勾配。
        const placeDots = (scaleIn, draw) => {
          TERRAIN_DOTS.forEach(([u0, v0], i) => {
            let u = (u0 + (hash01(ri * 131 + i, 7.1) - 0.5) * 0.1) * scaleIn;
            let v = (v0 + (hash01(ri * 131 + i, 13.9) - 0.5) * 0.1) * scaleIn;
            const r = Math.hypot(u, v), bf = boundary(Math.atan2(v, u));
            if (r > bf * 0.97) { const k = bf * 0.97 / (r || 1); u *= k; v *= k; }
            const edge = Math.max(0, Math.min(1, 1 - Math.hypot(u, v) / bf));
            const keepP = 0.22 + 0.78 * Math.min(1, edge * 1.7);
            if (hash01(i * 3 + ri, 21.3) > keepP) return; // 縁ほど記号を間引く
            const vary = 0.8 + 0.4 * hash01(ri * 57 + i, 5.5);
            draw(pt(u, v), edge, vary, i);
          });
        };
        if (tr.kind === 'desert') {
          ctx.lineWidth = 1;
          placeDots(1, (q, edge, vary, i) => {
            if (i % 3) return;
            const d = Math.min(9, Math.max(3, rx * 0.06)) * (0.7 + 0.5 * edge) * vary;
            const a0 = Math.PI * (1.02 + 0.14 * hash01(i, ri + 31));
            ctx.strokeStyle = `rgba(232,196,128,${(0.14 + 0.30 * edge).toFixed(3)})`;
            ctx.beginPath(); ctx.arc(q.x, q.y, d, a0, a0 + Math.PI * 0.82); ctx.stroke();
          });
        } else if (tr.kind === 'jungle') {
          const dotR = Math.max(1.5, Math.min(3.8, ppdT * 0.07));
          const canopy = (q, edge, vary, i) => {
            if (s < 3.4 && i % 2) return; // 広域では間引いて水玉感と描画量を抑える
            const r = dotR * (0.72 + 0.6 * edge) * vary;
            const a = 0.22 + 0.45 * edge;
            // 樹冠の重なり: 暗い下地＋ずらした小円＋明るい上面で、単独の水玉に見せない
            ctx.fillStyle = `rgba(13,74,40,${a.toFixed(3)})`;
            ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.arc(q.x + r * 0.72, q.y + r * 0.3, r * 0.66, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.arc(q.x - r * 0.62, q.y + r * 0.42, r * 0.58, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = `rgba(64,190,104,${(a * 0.85).toFixed(3)})`;
            ctx.beginPath(); ctx.arc(q.x - r * 0.22, q.y - r * 0.3, r * 0.62, 0, Math.PI * 2); ctx.fill();
          };
          placeDots(1, canopy);
          if (s >= 4) placeDots(0.66, canopy); // 中心部だけ密度を足す（密度勾配）
        } else if (tr.kind === 'plain') {
          placeDots(1, (q, edge, vary, i) => {
            if (i % 3) return;
            ctx.fillStyle = `rgba(186,204,130,${(0.10 + 0.3 * edge).toFixed(3)})`;
            ctx.beginPath(); ctx.arc(q.x, q.y, 1.15 * (0.7 + 0.5 * edge) * vary, 0, Math.PI * 2); ctx.fill();
          });
        } else { // mountain: 稜線方向（リージョン回転）に合わせた三角記号＋斜面の影ハッチ
          const mh0 = Math.max(3.5, Math.min(9, ppdT * 0.16));
          const off = (dx, dy) => [dx * cosR - dy * sinR, dx * sinR + dy * cosR];
          ctx.lineWidth = 1.1;
          placeDots(1, (q, edge, vary, i) => {
            if (s < 6 && i % 2) return; // 広域では間引き、詳細では全記号で密度を出す
            const mh = mh0 * (0.68 + 0.52 * edge) * vary;
            const [lx, ly] = off(-mh * 0.62, mh * 0.45), [tx, ty] = off(0, -mh * 0.55), [rx2, ry2] = off(mh * 0.62, mh * 0.45);
            ctx.strokeStyle = `rgba(226,196,148,${(0.24 + 0.5 * edge).toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(q.x + lx, q.y + ly); ctx.lineTo(q.x + tx, q.y + ty); ctx.lineTo(q.x + rx2, q.y + ry2);
            ctx.stroke();
            const [sx, sy] = off(mh * 0.3, mh * 0.45); // 右斜面の影（B案試作のハッチ）
            ctx.strokeStyle = `rgba(90,74,52,${(0.14 + 0.3 * edge).toFixed(3)})`;
            ctx.beginPath(); ctx.moveTo(q.x + tx, q.y + ty); ctx.lineTo(q.x + sx, q.y + sy); ctx.stroke();
          });
        }
      });
      ctx.restore();
    }

    // 内陸水系: 陸地クリップ内で湖→河川の順に描き、海クリップ内でも同じ絵を描き直す。
    // ラグーン湖（アレクサンドリーナ・チルカ等）や河口デルタは海岸線データで海扱いのため、
    // 陸側だけでは欠け、海側だけでは陸上部が二重になる。2パスを排他クリップにすることで
    // 全体がちょうど1回だけ描かれる（濃さの段差・二重線・海上への線漏れを同時に防ぐ）。
    // 河川は事前平滑化した流路を弧長10区間に分け、上流細く下流太く描く。
    {
      const zoomW = Math.min(1.6, 0.45 + 0.28 * Math.sqrt(s));
      // 縮小時は河川を段階的に省略する（広域クラスタ表示 s<3.2 と整合）。
      // 大河は s>=2.0、主要河川は s>=2.8、支流は s>=3.6、小河川は s>=4.8 から表示。
      // 湖は大きな湖だけ広域でも残し、小さな湖は縮小時に省略する。
      const fadeOf = (iw) => { const ms = effectiveWaterwayMinScale(iw); return Math.max(0, Math.min(1, (s - ms * 0.8) / (0.45 * ms + 0.2))); };
      const drawLake = (iw, fade) => {
        const pts = iw.smooth.map(([lat, lon]) => geoToPixel(lat, lon, w, h));
        tracePath(ctx, pts, true);
        if (iw.dry) { // 乾季塩湖は淡い塩盤色＋破線岸
          ctx.fillStyle = `rgba(196,204,182,${(0.34 * fade).toFixed(3)})`; ctx.fill();
          ctx.strokeStyle = `rgba(170,190,178,${(0.55 * fade).toFixed(3)})`; ctx.lineWidth = 0.9; ctx.setLineDash([4, 3]); ctx.stroke(); ctx.setLineDash([]);
        } else { // 海と同系色＋岸線ストローク＋内側の明るい縁
          ctx.fillStyle = `rgba(13,84,134,${(0.85 * fade).toFixed(3)})`; ctx.fill();
          ctx.strokeStyle = `rgba(94,205,230,${(0.75 * fade).toFixed(3)})`; ctx.lineWidth = Math.max(0.8, 0.55 * zoomW); ctx.stroke();
          tracePath(ctx, pts, true);
          ctx.strokeStyle = `rgba(165,232,250,${(0.28 * fade).toFixed(3)})`; ctx.lineWidth = Math.max(1.6, 1.5 * zoomW); ctx.stroke();
        }
      };
      const drawRiver = (iw, fade) => {
        const pts = iw.smooth.map(([lat, lon]) => geoToPixel(lat, lon, w, h));
        const wDown = (0.7 + 0.55 * (iw.weight || 1)) * zoomW, wUp = Math.max(0.45, wDown * 0.32);
        const alpha = (0.52 + 0.14 * Math.min(1, (iw.weight || 1) / 3)) * fade * (iw.dry ? 0.45 : 1);
        tracePath(ctx, pts, false); // 水面のにじみ（下地の太い薄線）
        ctx.strokeStyle = `rgba(56,168,228,${(alpha * 0.20).toFixed(3)})`; ctx.lineWidth = wDown * 2.0; ctx.stroke();
        // 弧長で10区間に分け、境界点だけを共有して太さを補間する（重なり二重描き・階段段差なし）
        const cum = [0];
        for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
        const total = cum[cum.length - 1] || 1, bands = 10;
        const pointAt = (d) => {
          let i = 1; while (i < cum.length - 1 && cum[i] < d) i++;
          const seg = (cum[i] - cum[i - 1]) || 1, t = Math.max(0, Math.min(1, (d - cum[i - 1]) / seg));
          return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t, idx: i };
        };
        for (let b = 0; b < bands; b++) {
          const d0 = total * b / bands, d1 = total * (b + 1) / bands;
          const p0 = pointAt(d0), p1 = pointAt(d1);
          const bandPts = [{ x: p0.x, y: p0.y }];
          for (let i = p0.idx; i < p1.idx; i++) bandPts.push(pts[i]);
          bandPts.push({ x: p1.x, y: p1.y });
          const t = Math.pow((b + 0.5) / bands, 0.75); // 下流ほど太く（合流・河口側で最大）
          tracePath(ctx, bandPts, false);
          ctx.strokeStyle = `rgba(72,182,238,${alpha.toFixed(3)})`;
          ctx.lineWidth = wUp + (wDown - wUp) * t;
          ctx.stroke();
        }
      };
      const visible = INLAND_WATERWAYS.filter((iw) => {
        if (s < effectiveWaterwayMinScale(iw) * 0.8) return false;
        // 事前計算bbox（緯度経度）→画面bboxで投影前にカリングする
        const nw = geoToPixel(iw.bbox.maxLat, iw.bbox.minLon, w, h);
        const se = geoToPixel(iw.bbox.minLat, iw.bbox.maxLon, w, h);
        return !isBoxOffscreen(nw, se, w, h, 50 + pad);
      });
      const drawPass = () => {
        visible.filter((iw) => iw.type === 'lake').forEach((iw) => drawLake(iw, fadeOf(iw)));
        visible.filter((iw) => iw.type === 'river').forEach((iw) => drawRiver(iw, fadeOf(iw)));
      };
      ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      const landOk = clipToLand(ctx, w, h, pad + 60);
      drawPass();
      ctx.restore();
      if (landOk) { // 海側パス（ラグーン湖・河口デルタの海判定部分だけが塗られる）
        ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        if (clipToSea(ctx, w, h, pad + 60)) drawPass();
        ctx.restore();
      }
    }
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

  }

  function drawLayerWeather(env) {
    const { ctx, w, h, eraMonth, s, occupied, deferredLabels } = env;
    // 3.4 季節天候（台風・モンスーン等の海域表示。月で変わるため静的背景には含めない）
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
              for (const [lx, ly] of [[c.x - tw / 2, c.y], [c.x - tw / 2, c.y - ry * 0.35], [c.x - tw / 2, c.y + ry * 0.35], [c.x + rx * 0.4 - tw / 2, c.y], [c.x - rx * 0.4 - tw / 2, c.y], [c.x - tw / 2, c.y + ry * 0.55]]) {
                if (tryPlaceLabel(ctx, label, lx, ly, 'bold 8.5px sans-serif', w, h, occupied, 11, 2, 8)) {
                  fillHaloText(ctx, label, lx, ly, `rgba(${col},0.92)`);
                  break;
                }
              }
            });
          }
        });
        ctx.restore();
      }
    }

  }

  function drawLayerInfoAndRecon(env) {
    const { ctx, w, h, state, logi, bases, allFleets, zones, playerSide, eraYear, eraMonth, selId, s, seaFleets, layers, pxPerNmLayer, occupied } = env;
    // 3.5 情報レイヤー（勢力圏・航空行動半径）
    if (layers.control) {
      ctx.save(); clipToLand(ctx, w, h); // 勢力圏は陸地だけに塗り、海と陸地色を混同させない
      bases.forEach((b) => {
        if (!b.owner || b.owner === 'NEUTRAL') return;
        const p = geoToPixel(b.lat, b.lon, w, h);
        const rNm = b.tier === 1 ? 420 : b.tier === 2 ? 300 : 200;
        if (p.x + rNm * pxPerNmLayer < -20 || p.x - rNm * pxPerNmLayer > w + 20 || p.y + rNm * pxPerNmLayer < -20 || p.y - rNm * pxPerNmLayer > h + 20) return;
        const col = resolveDiplomaticColor(b.owner, playerSide, eraYear, eraMonth);
        ctx.beginPath(); ctx.arc(p.x, p.y, rNm * pxPerNmLayer, 0, Math.PI * 2);
        ctx.fillStyle = col + '38'; ctx.fill();
        ctx.strokeStyle = col + '8c'; ctx.lineWidth = 1.1; ctx.stroke();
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
        if (p.x + (maxRange / 2) * pxPerNmLayer < -20 || p.x - (maxRange / 2) * pxPerNmLayer > w + 20 || p.y + (maxRange / 2) * pxPerNmLayer < -20 || p.y - (maxRange / 2) * pxPerNmLayer > h + 20) return;
        ctx.beginPath(); ctx.arc(p.x, p.y, (maxRange / 2) * pxPerNmLayer, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(125,211,252,0.55)'; ctx.lineWidth = 1.2; ctx.setLineDash([6, 4]); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(125,211,252,0.05)'; ctx.fill();
      });
      ctx.restore();
    }

    if (layers.seaControl) {
      // 勢力計算を先行させ、無勢力ゾーンではクリップ自体を走らせない。
      // 海ゾーンは1回の海クリップで一括、内陸戦区は例外として別パス。ラベルはクリップ外で描く。
      const seaEntries = [], inlandEntries = [];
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
        const entry = { z, p, r, ratio, inland: INLAND_ZONE_IDS.has(z.id) };
        (entry.inland ? inlandEntries : seaEntries).push(entry);
      });
      const drawSeaEntry = ({ p, r, ratio, inland }) => {
        const col = ratio >= 0.65 ? 'rgba(59,130,246,' : ratio <= 0.35 ? 'rgba(239,68,68,' : 'rgba(245,158,11,';
        const alpha = (0.08 + Math.abs(ratio - 0.5) * 0.35) * (inland ? 0.45 : 1);
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fillStyle = col + alpha.toFixed(2) + ')'; ctx.fill();
        ctx.strokeStyle = col + '0.55)'; ctx.lineWidth = 1.1; ctx.setLineDash([7, 4]); ctx.stroke(); ctx.setLineDash([]);
      };
      if (seaEntries.length) { ctx.save(); clipToSea(ctx, w, h); seaEntries.forEach(drawSeaEntry); ctx.restore(); }
      inlandEntries.forEach(drawSeaEntry);
      if (s >= 4) [...seaEntries, ...inlandEntries].forEach(({ p, r, ratio, inland }) => {
        const label = inland
          ? (ratio >= 0.65 ? '優勢' : ratio <= 0.35 ? '敵優勢' : '拮抗')
          : (ratio >= 0.65 ? '制海優勢' : ratio <= 0.35 ? '敵優勢' : '拮抗');
        const col = ratio >= 0.65 ? 'rgba(59,130,246,' : ratio <= 0.35 ? 'rgba(239,68,68,' : 'rgba(245,158,11,';
        ctx.font = 'bold 8.5px sans-serif'; ctx.fillStyle = col + '0.95)';
        const lx = p.x - ctx.measureText(label).width / 2;
        if (tryPlaceLabel(ctx, label, lx, p.y - r + 12, ctx.font, w, h, occupied, 11, 2, 8)) fillHaloText(ctx, label, lx, p.y - r + 12, ctx.fillStyle);
      });
    }

    if (layers.recon) {
      ctx.save();
      // 可視判定は対象艦隊の所有者毎に交戦半径が変わる。平時半径を濃く、交戦相手への拡大分を薄い外輪で描き過大表示を防ぐ
      const anyWar = bases.some((b) => logi?.areFactionsAtWar?.(b.owner, playerSide, eraYear, eraMonth));
      const drawReconCircle = (p, rNm, alpha) => {
        if (p.x + rNm * pxPerNmLayer < -20 || p.x - rNm * pxPerNmLayer > w + 20 || p.y + rNm * pxPerNmLayer < -20 || p.y - rNm * pxPerNmLayer > h + 20) return;
        ctx.beginPath(); ctx.arc(p.x, p.y, rNm * pxPerNmLayer, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(250,204,21,${alpha * 0.13})`; ctx.fill();
        ctx.strokeStyle = `rgba(250,204,21,${alpha})`; ctx.lineWidth = 1; ctx.setLineDash([2, 5]); ctx.stroke(); ctx.setLineDash([]);
      };
      bases.forEach((b) => {
        if (!(b.owner === playerSide || logi?.isAlliedFaction?.(b.owner, playerSide))) return;
        const p = geoToPixel(b.lat, b.lon, w, h);
        if (anyWar) drawReconCircle(p, Math.max(RECON_RANGE.baseMin, (b.airbaseLv || 1) * RECON_RANGE.baseBonusWar), 0.16); // 交戦相手のみ届く外輪
        drawReconCircle(p, Math.max(RECON_RANGE.baseMin, (b.airbaseLv || 1) * RECON_RANGE.baseBonusPeace), 0.35);
      });
      seaFleets.filter((f) => f.owner === playerSide || logi?.isAlliedFaction?.(f.owner, playerSide)).forEach((f) => {
        const p = geoToPixel(f.lat, f.lon, w, h);
        if (anyWar) drawReconCircle(p, RECON_RANGE.fleetWar, 0.13);
        drawReconCircle(p, RECON_RANGE.fleetPeace, 0.28);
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
        // bbox判定（全点が方向を問わず画面外、では隅を横切る扇形が消える）
        const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
        if (isBoxOffscreen({ x: Math.min(...xs), y: Math.min(...ys) }, { x: Math.max(...xs), y: Math.max(...ys) }, w, h, 40)) return;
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
          ctx.fillStyle = `rgba(${rgb},0.95)`;
          const lx = mx - ctx.measureText(label).width / 2;
          if (tryPlaceLabel(ctx, label, lx, my - 4, ctx.font, w, h, occupied, 11, 2, 8)) fillHaloText(ctx, label, mx, my - 4, ctx.fillStyle);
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

  }

  function drawLayerSupplyRailAid(env) {
    const { ctx, w, h, state, bases, allFleets, railways, autoConvoys, landConvoys, aidRoutes, aidDefs, playerSide, eraYear, s, occupied, deferredLabels, layers, baseMap, drawGeoLink, drawGeoPolyline, drawSeaLink, drawLandLink, seaLinkPts } = env;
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
        const pts = seaLinkPts(src, homePort, true);
        drawGeoPolyline(pts, col, width, embargo >= 4 ? [2, 6] : []);
        // 矢印は航路折れ線の全長60%地点に、その区間の向きで置く
        const px = pts.map(([lat, lon]) => geoToPixel(lat, lon, w, h));
        const segLens = px.slice(1).map((q, i) => Math.hypot(q.x - px[i].x, q.y - px[i].y));
        const totalLen = segLens.reduce((a, v) => a + v, 0) || 1;
        let acc = 0, mx = px[px.length - 1].x, my = px[px.length - 1].y, ang = 0;
        for (let i = 0; i < segLens.length; i++) {
          if (acc + segLens[i] >= totalLen * 0.6) {
            const t = segLens[i] ? (totalLen * 0.6 - acc) / segLens[i] : 0;
            mx = px[i].x + (px[i + 1].x - px[i].x) * t; my = px[i].y + (px[i + 1].y - px[i].y) * t;
            ang = Math.atan2(px[i + 1].y - px[i].y, px[i + 1].x - px[i].x);
            break;
          }
          acc += segLens[i];
        }
        ctx.fillStyle = col; ctx.beginPath();
        ctx.moveTo(mx + Math.cos(ang) * 14, my + Math.sin(ang) * 14);
        ctx.lineTo(mx + Math.cos(ang + 2.7) * 11, my + Math.sin(ang + 2.7) * 11);
        ctx.lineTo(mx + Math.cos(ang - 2.7) * 11, my + Math.sin(ang - 2.7) * 11);
        ctx.closePath(); ctx.fill();
      });
      autoConvoys.filter((ac) => ac.active && ac.owner === playerSide).forEach((ac) => {
        const fleet = allFleets.find((f) => f.id === ac.fleetId);
        const ships = fleet ? (fleet.ships || []).filter((sh) => !sh.sunk).length : 3;
        drawSeaLink(baseMap.get(ac.fromBaseId), baseMap.get(ac.toBaseId), 'rgba(74,222,128,0.9)', 1.2 + Math.min(4, ships * 0.5), [7, 3], true);
      });
      landConvoys.filter((lc) => lc.active && lc.owner === playerSide).forEach((lc) => {
        const nodes = Array.isArray(lc.pathNodeIds) && lc.pathNodeIds.length >= 2 ? lc.pathNodeIds : [lc.fromBaseId, lc.toBaseId];
        const width = 1.2 + Math.min(4, (lc.batchCapacity || 300) / 220);
        for (let i = 0; i < nodes.length - 1; i++) drawLandLink(baseMap.get(nodes[i]), baseMap.get(nodes[i + 1]), lc.inTransitCargo ? 'rgba(253,224,71,0.95)' : 'rgba(245,158,11,0.85)', width, []);
      });
      ctx.setLineDash([]);
      ctx.restore();
    }


    // 3.5. 鉄道・主要陸路網（広域クラスタ表示では消し、標準倍率以上で出す。ズームアウトで現れる逆転を防ぐ）
    if (s >= 3.2 && railways.length) {
      ctx.save();
      railways.filter((rw)=>(rw.openedYear||0)<=(eraYear||1935)).forEach((rw) => {
        const b1 = baseMap.get(rw.from), b2 = baseMap.get(rw.to);
        if (!b1 || !b2) return;
        const pts = [[b1.lat,b1.lon], ...(rw.via||[]), [b2.lat,b2.lon]];
        // 画面外路線は状態照会（railwayCondition/railUsageInfoは全路線走査を伴う）より先に弾く
        const pxPts = pts.map(([lat, lon]) => geoToPixel(lat, lon, w, h));
        if (isBoxOffscreen({ x: Math.min(...pxPts.map((q) => q.x)), y: Math.min(...pxPts.map((q) => q.y)) },
            { x: Math.max(...pxPts.map((q) => q.x)), y: Math.max(...pxPts.map((q) => q.y)) }, w, h, 30)) return;
        const cond = state?.historical?.railways?.[rw.id]?.condition ?? global.SolomonHistorical?.railwayCondition?.(state, rw.id) ?? 100;
        const usage = global.SolomonHistorical?.railUsageInfo?.(state, rw, playerSide); const congested = usage && usage.ratio >= 0.85;
        const kind=(state?.historical?.railways?.[rw.id]?.kind||rw.kind);
        const isFerry = rw.chokepoint === 'ferry' || /連絡船|渡船|水運/.test(rw.name || ''); // 水運・渡船も水色系破線で公路・鉄道と分ける
        const dbl=(state?.historical?.railways?.[rw.id]?.doubleTrack||rw.doubleTrack);
        const zoomW = s>=22?0.72:s>=14?0.85:s>=8?1.0:0.9; // 詳細ズームほど細くし、地理・拠点名を主役に戻す
        for (let i=0;i<pts.length-1;i++) {
          const a={lat:pts[i][0],lon:pts[i][1]}, b={lat:pts[i+1][0],lon:pts[i+1][1]};
          if (kind==='road') {
            // 連絡船・渡船は水色系破線で公路と分ける。隘路は太い黄色の下敷きで別チャネル表示
            if (congested && cond > 0) drawGeoLink(a, b, 'rgba(250,204,21,0.55)', 3.4*zoomW, []);
            drawGeoLink(a, b, cond<=0?'rgba(100,116,139,0.6)':cond<50?'rgba(239,68,68,0.75)':cond<100?'rgba(251,146,60,0.65)':isFerry?'rgba(56,189,248,0.65)':'rgba(148,163,184,0.42)', 1.0*zoomW, isFerry?[2,3]:[5,4]);
            continue;
          }
          // 鉄道: 隘路の下敷き（黄色）→ 暗い縁取り → 本線（破損色）→ 枕木ティック（複線は太く・ティック密）
          // 隘路と破損が複合しても両方読めるよう、隘路は色でなく下敷きで示す
          if (congested && cond > 0) drawGeoLink(a, b, 'rgba(250,204,21,0.6)', (dbl?5.2:4.4)*zoomW, []);
          drawGeoLink(a, b, 'rgba(12,18,28,0.7)', (dbl?3.2:2.4)*zoomW, cond<=0?[3,4]:[]);
          // 渡船区間を持つ鉄道（ラングーン—モールメイン等）は水色系破線で渡船と分かるようにする
          const mainCol = cond<=0?'rgba(100,116,139,0.8)':cond<50?'rgba(239,68,68,0.9)':cond<100?'rgba(251,146,60,0.85)':isFerry?'rgba(56,189,248,0.8)':'rgba(217,164,65,0.78)';
          if (drawGeoLink(a, b, mainCol, (dbl?1.9:1.35)*zoomW, cond<50?[5,3]:isFerry?[2,3]:[]) && s >= 5 && cond >= 50 && !isFerry) {
            drawGeoLink(a, b, 'rgba(254,243,199,0.5)', (dbl?2.8:2.2)*zoomW, dbl?[1.2,5]:[1.2,7.5]);
          }
        }
      });
      ctx.setLineDash([]);
      ctx.restore();
    }

    // 3.6. 陸路・鉄道 定期輸送ルート（補給レイヤーON時はそちらの太線と重複させない）
    if (s >= 2.0 && landConvoys.length && !layers.supply) {
      ctx.save();
      landConvoys.forEach((lc) => {
        if (!lc.active || lc.owner !== playerSide) return;
        const nodes = Array.isArray(lc.pathNodeIds) && lc.pathNodeIds.length >= 2 ? lc.pathNodeIds : [lc.fromBaseId, lc.toBaseId];
        const isMoving = Boolean(lc.inTransitCargo);
        const col = isMoving ? 'rgba(253, 224, 71, 0.88)' : 'rgba(251, 191, 36, 0.68)';
        for (let i = 0; i < nodes.length - 1; i++) {
          drawLandLink(baseMap.get(nodes[i]), baseMap.get(nodes[i + 1]), col, isMoving ? 2.4 : 1.9, [5, 3]);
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
          drawLandLink(baseMap.get(nodes[i]), baseMap.get(nodes[i + 1]), strokeCol, isBlocked ? 1.3 : 2.1, isBlocked ? [2, 4] : [6, 3]);
        }
        if (s >= 4.2 && nodes.length >= 2) {
          const midBase = baseMap.get(nodes[Math.floor(nodes.length * 0.5)]);
          if (midBase) {
            const mp = geoToPixel(midBase.lat, midBase.lon, w, h);
            const tag = `[援蒋:${def.short}${isBlocked ? '・遮断' : ''}]`;
            deferredLabels.push(() => drawHaloLabel(ctx, tag, mp.x + 6, mp.y - 10, 'bold 8.5px sans-serif',
              isBlocked ? '#94a3b8' : '#fda4af',
              isBlocked ? '#475569' : '#f43f5e', w, h, occupied, 11));
          }
        }
      });
      ctx.setLineDash([]);
      ctx.restore();
    }

  }

  function drawLayerZonesAndSeaLanes(env) {
    const { ctx, w, h, state, logi, bases, zones, autoConvoys, playerSide, eraYear, eraMonth, s, seaFleets, maxVisibleTier, occupied, deferredLabels, layers, pxPerNmLayer, baseMap, drawSeaLink } = env;
    // 4. 戦略海域ゾーン（表示円は海岸線で海側へクリップ。内陸戦区と交戦発生表示は例外）
    const pendingSet = new Set((state?.pendingEncounters || []).map((e) => e.zoneId));
    const zoneEntries = [];
    zones.forEach((z) => {
      const pos = geoToPixel(z.lat, z.lon, w, h), isPending = pendingSet.has(z.id);
      if (!isPending && s < 2.2) return;
      const r = Math.max(14, z.radiusNm * pxPerNmLayer);
      if (pos.x + r < -30 || pos.x - r > w + 30 || pos.y + r < -30 || pos.y - r > h + 30) return;

      const zFleets = seaFleets.filter((f) => f.strategicZoneId === z.id);
      const hasEnemy = zFleets.some((f) => logi?.areFactionsAtWar?.(f.owner, playerSide, eraYear, eraMonth));
      const hasFriend = zFleets.some((f) => f.owner === playerSide || logi?.isAlliedFaction?.(f.owner, playerSide));

      zoneEntries.push({ z, pos, r, isPending, hasEnemy, hasFriend, clipped: !isPending && !INLAND_ZONE_IDS.has(z.id) });
    });
    const drawZoneEntry = ({ pos, r, isPending, hasEnemy, hasFriend }) => {
      ctx.strokeStyle = isPending ? '#ef4444' : hasEnemy ? 'rgba(239,68,68,0.22)' : hasFriend ? 'rgba(59,130,246,0.20)' : 'rgba(64,126,178,0.10)';
      ctx.fillStyle = isPending ? 'rgba(239,68,68,0.14)' : 'transparent';
      ctx.lineWidth = isPending ? 2.0 : 0.9; ctx.setLineDash(isPending ? [4, 3] : [3, 4]);
      ctx.beginPath(); ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
    };
    // 海クリップは1回だけ張って一括描画し、内陸・交戦の例外はクリップ外で描く
    if (zoneEntries.some((e) => e.clipped)) { ctx.save(); clipToSea(ctx, w, h); zoneEntries.filter((e) => e.clipped).forEach(drawZoneEntry); ctx.restore(); }
    zoneEntries.filter((e) => !e.clipped).forEach(drawZoneEntry);
    zoneEntries.forEach(({ z, pos, r, isPending }) => {

      if (isPending || s >= 12.0) {
        const zText = isPending ? `[交戦発生] ${z.name}` : z.name, zFont = isPending ? 'bold 9.5px sans-serif' : '8.5px sans-serif';
        const placeZoneLabel = () => {
          ctx.font = zFont; const tw = ctx.measureText(zText).width;
          // 円の下端単一候補では高倍率で画面外へ出て幾何的に表示不能になるため、円内・画面端クランプ候補を持つ
          const clampX = (x) => Math.max(20, Math.min(w - tw - 14, x));
          const clampY = (y) => Math.max(56, Math.min(h - 26, y));
          const cands = isPending
            ? [[clampX(pos.x - tw * 0.5), clampY(pos.y - 14)], [clampX(pos.x - tw * 0.5), clampY(pos.y + 20)],
               [clampX(pos.x + 14), clampY(pos.y + 3)], [clampX(pos.x - tw - 14), clampY(pos.y + 3)],
               [clampX(pos.x - tw * 0.5), clampY(pos.y + r + 11)], [clampX(pos.x - tw * 0.5), clampY(pos.y - r - 6)]]
            : [[clampX(pos.x - tw * 0.5), clampY(pos.y - Math.min(r * 0.55, 54))],
               [clampX(pos.x - tw * 0.5), clampY(pos.y + Math.min(r * 0.55, 54))],
               [clampX(pos.x - tw * 0.5), clampY(pos.y + 3)],
               [clampX(pos.x - tw * 0.5), clampY(pos.y + r + 10)],
               [clampX(pos.x - tw * 0.5), clampY(pos.y - r - 6)]];
          for (const [lx, ly] of cands) {
            if (isPending) {
              if (drawHaloLabel(ctx, zText, lx, ly, zFont, '#ffccc7', '#ef4444', w, h, occupied, 13)) return;
            } else if (tryPlaceLabel(ctx, zText, lx, ly, zFont, w, h, occupied, 11, 2, 8)) {
              fillHaloText(ctx, zText, lx, ly, 'rgba(170,212,242,0.62)'); return;
            }
          }
        };
        placeZoneLabel.prio = isPending ? 0 : 2; // 交戦発生は他の遅延ラベルより先に確保する
        deferredLabels.push(placeZoneLabel);
      }
    });

    // 5. シーレーン＆自動輸送船団ルート
    const drawnLines = new Set();
    ctx.save();
    bases.forEach((b) => (b.routes || []).forEach((rt) => {
      const dst = baseMap.get(rt.to); if (!dst) return;
      const routeTier = Math.max(b.tier || 2, dst.tier || 2); if (routeTier > maxVisibleTier) return;
      const key = [b.id, dst.id].sort().join('::'); if (drawnLines.has(key)) return; drawnLines.add(key);
      drawSeaLink(b, dst, routeTier === 1 ? 'rgba(92,178,242,0.34)' : routeTier === 2 ? 'rgba(84,154,214,0.24)' : 'rgba(84,154,214,0.18)', routeTier === 1 ? 1.3 : 0.9, routeTier === 1 ? [6, 4] : [3, 4], false);
    }));

    if (!layers.supply) autoConvoys.forEach((ac) => { // 補給レイヤーON時はそちらの太線と重複させない
      if (ac.active && ac.owner === playerSide) drawSeaLink(baseMap.get(ac.fromBaseId), baseMap.get(ac.toBaseId), 'rgba(74, 222, 128, 0.52)', 1.8, [4, 3], true);
    });
    ctx.setLineDash([]); ctx.restore();

  }

  function drawLayerBases(env) {
    const { ctx, w, h, logi, bases, allFleets, playerSide, eraYear, eraMonth, selType, selId, s, dockedCountByBase, maxVisibleTier, occupied, state, curTurn } = env;
    // 6. 拠点マーカー（ズーム段階の情報密度: 広域=クラスタ、標準=主要拠点、詳細=施設・守備・兵科）
    const selectedDockedBaseId = selType === 'fleet' ? (allFleets.find((x) => x.id === selId)?.dockedBaseId || null) : null;
    const visibleBases = visibleBaseList(bases, selType, selId, selectedDockedBaseId, maxVisibleTier);
    const baseNodes = computeBaseScreenNodes(visibleBases, w, h, { playerSide, selId: selType === 'base' ? selId : null, dockedBaseId: selectedDockedBaseId });
    // マーカーを先行登録し、後から描く拠点のマーカーが先行ラベル・詳細文を上書きしないようにする
    baseNodes.forEach((node) => {
      const mr = node.cluster ? 9 + Math.min(6, node.cluster.length) : 7;
      occupied.push({ x: node.x - mr, y: node.y - mr, w: mr * 2, h: mr * 2, ownerTag: `baseMarker:${node.base.id}` });
    });
    const deferredBaseDetails = [], leaderLines = []; // 詳細文は全拠点ラベルの配置後に描く（主要拠点の詳細文が他拠点名を塞がないように）。引き出し線も全ラベル後にまとめて描く
    baseNodes.forEach((node) => {
      const b = node.base, pos = { x: node.x, y: node.y };
      const bTier = b.tier || 2, isSel = (selType === 'base' && selId === b.id) || selectedDockedBaseId === b.id;
      const col = resolveDiplomaticColor(b.owner, playerSide, eraYear, eraMonth);
      const isInland = b.isPort === false || (b.portLv || 0) <= 0 || Boolean(b.riverPort); // 河川港は内陸拠点の六角形で描く
      const isFriendlyBase = b.owner === playerSide || Boolean(logi?.isAlliedFaction?.(b.owner, playerSide)); // 使用権だけでは不足・停泊を開示しない
      const dockedCnt = isFriendlyBase ? (dockedCountByBase.get(b.id) || 0) : 0; // 敵の停泊艦隊数は漏らさない
      const shortageStates = isFriendlyBase ? shortageStatesOf(b, logi, state?.factions, curTurn) : [];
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
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2); ctx.fill(); strokeMarker(ctx);
        ctx.fillStyle = '#ffffff'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(String(node.cluster.length), pos.x, pos.y + 3.5); ctx.textAlign = 'left';
        // クラスタ内訳の警告を集約バッジで出す（交戦・原料不足・停泊が広域で消えないように）
        const cFriendly = (cb) => cb.owner === playerSide || Boolean(logi?.isAlliedFaction?.(cb.owner, playerSide));
        if (node.cluster.some((cb) => cb.groundBattle?.active)) drawBadgeDot(ctx, pos.x + r - 1, pos.y + r - 1, 4.6, '#7f1d1d', '⚔');
        if (node.cluster.some((cb) => cFriendly(cb) && (cb.id === b.id ? hasShortage : shortageStatesOf(cb, logi, state?.factions, curTurn).length))) drawBadgeDot(ctx, pos.x - r + 1, pos.y - r + 1, 4.3, '#f59e0b', '!');
        const cDocked = node.cluster.reduce((a, cb) => a + (cFriendly(cb) ? (dockedCountByBase.get(cb.id) || 0) : 0), 0);
        if (cDocked > 0) drawBadgeDot(ctx, pos.x + r - 1, pos.y - r + 1, 4.6, '#ffffff', String(cDocked), '#0b2239');
        const cLabel = `${b.short}他${node.cluster.length - 1}拠点`;
        const { lat: cLat, lon: cLon } = clusterCenterGeo(node.cluster);
        const cTag = { tag: `baseLabel:${b.id}`, exempt: [`baseMarker:${b.id}`] };
        let cPlaced = false;
        for (const [cFont, cBoxH] of [['bold 9.5px sans-serif', 12], ['8.5px sans-serif', 11], ['8px sans-serif', 10]]) {
          ctx.font = cFont; const ctw = ctx.measureText(cLabel).width;
          const cCands = [];
          for (const d of [0, 14, 28, 42, 56, 72]) {
            cCands.push([pos.x - ctw * 0.5, pos.y + r + 12 + d], [pos.x - ctw * 0.5, pos.y - r - 5 - d],
              [pos.x + r + 4 + d, pos.y + 3.5], [pos.x - ctw - r - 4 - d, pos.y + 3.5],
              [pos.x + r + 3 + d * 0.8, pos.y - r - 5 - d * 0.7], [pos.x - ctw - r - 3 - d * 0.8, pos.y - r - 5 - d * 0.7],
              [pos.x + r + 3 + d * 0.8, pos.y + r + 12 + d * 0.7], [pos.x - ctw - r - 3 - d * 0.8, pos.y + r + 12 + d * 0.7]);
          }
          for (const [lx, ly] of cCands) {
            if (drawHaloLabel(ctx, cLabel, lx, ly, cFont, '#f8fafc', col, w, h, occupied, cBoxH, { type: 'base', item: b, cluster: node.cluster, lat: cLat, lon: cLon }, cTag)) { cPlaced = true; break; }
          }
          if (cPlaced) break;
        }
        ctx.restore();
        return;
      }
      if (isSel) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.3; ctx.beginPath(); ctx.arc(pos.x, pos.y, 12.5, 0, Math.PI * 2); ctx.stroke(); }
      const radius = (bTier === 1 ? 5.6 : bTier === 2 ? 4.6 : 3.8) + (s >= 16.0 ? 0.8 : 0);
      ctx.fillStyle = col;
      if (b.isDockyard) {
        ctx.beginPath(); ctx.rect(pos.x - radius, pos.y - radius, radius * 2, radius * 2);
        ctx.fill(); strokeMarker(ctx);
        if (s >= DETAIL_SCALE) { ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 0.9; ctx.strokeRect(pos.x - radius + 2.2, pos.y - radius + 2.2, (radius - 2.2) * 2, (radius - 2.2) * 2); }
      } else if (isInland) {
        drawHexagon(ctx, pos.x, pos.y, radius + 0.6);
        ctx.fill(); strokeMarker(ctx);
      } else {
        ctx.beginPath(); ctx.arc(pos.x, pos.y, radius, 0, Math.PI * 2);
        ctx.fill(); strokeMarker(ctx);
        // 敵港湾Lvの閾値は漏らさない（友好拠点のみ中心点）
        if (s >= DETAIL_SCALE && isFriendlyBase && (b.portLv || 0) >= 3) { ctx.fillStyle = '#040b12'; ctx.beginPath(); ctx.arc(pos.x, pos.y, 1.8, 0, Math.PI * 2); ctx.fill(); }
      }

      if (dockedCnt > 0) {
        drawBadgeDot(ctx, pos.x + radius + 2.5, pos.y - radius - 2.5, s >= DETAIL_SCALE ? 4.6 : 2.8, '#ffffff', s >= DETAIL_SCALE ? String(dockedCnt) : '', '#0b2239');
      }
      if (s >= DETAIL_SCALE && TERRAIN_DOT[b.battleTerrain]) {
        ctx.fillStyle = TERRAIN_DOT[b.battleTerrain]; ctx.strokeStyle = '#040b12'; ctx.lineWidth = 0.9;
        ctx.beginPath(); ctx.arc(pos.x - radius - 1.5, pos.y + radius + 1.5, 2.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      if (hasShortage) drawBadgeDot(ctx, pos.x - radius - 2.2, pos.y - radius - 2.2, 4.3, shortageStates.some((st) => st.ratio <= 0) ? '#ef4444' : '#f59e0b', '!');
      if (b.groundBattle?.active) {
        // 突破度の正確値は自軍・同盟が関与する戦闘だけ。自軍が関与しない交戦は⚔バッジのみ
        const battleInvolved = isFriendlyBase || (b.groundUnits || []).some((u) => !u.marching && (u.manpower || 0) > 0
          && (u.owner === playerSide || logi?.isAlliedFaction?.(u.owner, playerSide)));
        if (battleInvolved) {
          const bt = Math.max(0, Math.min(100, b.groundBattle.breakthrough || 0));
          ctx.fillStyle = 'rgba(4,12,20,0.9)'; ctx.fillRect(pos.x - 11, pos.y + radius + 2, 22, 4.5);
          ctx.fillStyle = bt >= 75 ? '#ef4444' : bt >= 50 ? '#f59e0b' : '#eab308';
          ctx.fillRect(pos.x - 10, pos.y + radius + 3, 20 * bt / 100, 2.5);
        }
        drawBadgeDot(ctx, pos.x + radius + 2.2, pos.y + radius + 2.2, 4.3, '#7f1d1d', '⚔');
      }
      if (s >= DETAIL_SCALE && isFriendlyBase && (b.fortLevel || 0) > 0) { // 敵要塞Lvの正確値は地図に出さない（詳細パネルの概算表示と整合）
        ctx.fillStyle = '#fbbf24';
        for (let i = 0; i < Math.min(5, b.fortLevel); i++) ctx.fillRect(pos.x - 10 + i * 4.5, pos.y - radius - 7, 3, 3);
      }

      // ラベル表示可否はズーム段階で決める（広域は主要拠点のみ、詳細で全拠点）
      const showLabel = (pos.x >= -4 && pos.x <= w + 4 && pos.y >= -4 && pos.y <= h + 4) // マーカーが画面外のラベルは占有を取らせない
        && (isSel || b.groundBattle?.active || s >= 6.5 || bTier === 1);
      if (showLabel) {
        // 拠点名のみ（地形=色点、停泊=白バッジ数、河川港/内陸/造船廠=マーカー形状で区別済み）
        const bLabel = b.short;
        const bFont = isSel ? 'bold 10.5px sans-serif' : bTier === 1 ? 'bold 10px sans-serif' : bTier >= 3 ? '8.5px sans-serif' : '9.5px sans-serif'; // tier3は最初から小さい文字で過密地・画面端の脱落を減らす
        ctx.font = bFont; const tw = ctx.measureText(bLabel).width;
        const labelCands = [[pos.x - tw - radius - 5, pos.y + 3.5], [pos.x - tw * 0.5, pos.y - radius - 5], [pos.x + radius + 5, pos.y + 3.5], [pos.x - tw * 0.5, pos.y + radius + 12], [pos.x + radius + 4, pos.y - radius - 5], [pos.x - tw - radius - 4, pos.y - radius - 5], [pos.x + radius + 4, pos.y + radius + 12], [pos.x - tw - radius - 4, pos.y + radius + 12],
          // 第2候補列: 近接拠点に囲まれ第1候補列が全滅する拠点（興南・京都・熊本等）の脱落防止。
          // 第1候補列で置ける拠点の配置は変えない（到達するのは全滅時のみ）。
          [pos.x - tw * 0.5, pos.y - radius - 19], [pos.x - tw * 0.5, pos.y + radius + 26], [pos.x + radius + 18, pos.y + 3.5], [pos.x - tw - radius - 18, pos.y + 3.5],
          [pos.x + radius + 14, pos.y - radius - 16], [pos.x - tw - radius - 14, pos.y - radius - 16], [pos.x + radius + 14, pos.y + radius + 24], [pos.x - tw - radius - 14, pos.y + radius + 24],
          [pos.x - tw * 0.5, pos.y - radius - 33], [pos.x - tw * 0.5, pos.y + radius + 40]];
        // 第3候補列: 横画面の実地図幅（約400px）でも中心拠点のラベルが脱落しないよう、さらに外側へ逃がす
        for (const d of [34, 50, 66]) {
          labelCands.push([pos.x - tw * 0.5, pos.y - radius - d], [pos.x - tw * 0.5, pos.y + radius + d + 7],
            [pos.x + radius + d, pos.y + 3.5], [pos.x - tw - radius - d, pos.y + 3.5],
            [pos.x + radius + d * 0.8, pos.y - radius - d * 0.7], [pos.x - tw - radius - d * 0.8, pos.y - radius - d * 0.7],
            [pos.x + radius + d * 0.8, pos.y + radius + d * 0.7 + 7], [pos.x - tw - radius - d * 0.8, pos.y + radius + d * 0.7 + 7]);
        }
        // 画面端の拠点は、中心を画面内へ寄せた候補と端寄せ候補を最後に試す
        // （マーカーが端にあると通常候補が全て画面外・上部ボタン下へ出て脱落するため）
        const clampX = Math.max(6, Math.min(w - tw - 6, pos.x - tw * 0.5));
        labelCands.push([clampX, pos.y + radius + 12], [clampX, pos.y - radius - 5],
          [6, pos.y + 3.5], [w - tw - 6, pos.y + 3.5], [clampX, 54], [clampX, h - 34],
          [6, pos.y + radius + 12], [w - tw - 6, pos.y + radius + 12],
          [6, pos.y - radius - 5], [w - tw - 6, pos.y - radius - 5]);
        // 散らした拠点はグループ重心から外向きの候補を優先し、左寄せ積層を避ける
        if (typeof node.labelAngle === 'number') {
          const ox = Math.cos(node.labelAngle), oy = Math.sin(node.labelAngle);
          const outward = (a, b2) => ((b2[0] + tw / 2 - pos.x) * ox + (b2[1] - pos.y) * oy) - ((a[0] + tw / 2 - pos.x) * ox + (a[1] - pos.y) * oy);
          // 候補列の順序（近い列優先）は保ち、各列内だけ外向き方位で並べ替える
          for (const [from, to] of [[0, 8], [8, 18], [18, labelCands.length - 10]]) {
            labelCands.splice(from, to - from, ...labelCands.slice(from, to).sort(outward));
          }
        }
        let labelPlaced = false;
        for (let ci = 0; ci < labelCands.length; ci++) {
          const [lx, ly] = labelCands[ci];
          if (drawHaloLabel(ctx, bLabel, lx, ly, bFont, isSel ? '#ffffff' : hasShortage ? '#fde68a' : bTier === 1 ? '#f8fafc' : '#e2e8f0', isSel ? col : hasShortage ? '#f59e0b' : null, w, h, occupied, bTier >= 3 && !isSel ? 11 : 12, { type: 'base', item: b }, { tag: `baseLabel:${b.id}`, exempt: [`baseMarker:${b.id}`] })) {
            if (ci >= 8) { // 遠方候補は引き出し線でマーカーとの対応を示す（全ラベル後にまとめて描く）
              const tx = Math.max(lx, Math.min(lx + tw, pos.x)), ty = Math.max(ly - 9, Math.min(ly + 3, pos.y));
              leaderLines.push([pos.x, pos.y, tx, ty]);
            }
            labelPlaced = true;
            break;
          }
        }
        if (!labelPlaced) {
          // 最終手段: 小さい文字で再試行する（脱落より読める小さいラベルを優先。tier1・選択中も対象）
          const smallFont = (isSel || bTier === 1) ? 'bold 9px sans-serif' : '8.5px sans-serif';
          ctx.font = smallFont; const stw = ctx.measureText(bLabel).width;
          const smallCands = [];
          for (const d of [12, 26, 40, 56, 72]) {
            smallCands.push([pos.x - stw * 0.5, pos.y - radius - d], [pos.x - stw * 0.5, pos.y + radius + d + 7],
              [pos.x + radius + d, pos.y + 3.5], [pos.x - stw - radius - d, pos.y + 3.5],
              [pos.x + radius + d * 0.8, pos.y - radius - d * 0.7], [pos.x - stw - radius - d * 0.8, pos.y - radius - d * 0.7],
              [pos.x + radius + d * 0.8, pos.y + radius + d * 0.7 + 7], [pos.x - stw - radius - d * 0.8, pos.y + radius + d * 0.7 + 7]);
          }
          for (const [lx, ly] of smallCands) {
            if (drawHaloLabel(ctx, bLabel, lx, ly, smallFont, isSel ? '#ffffff' : hasShortage ? '#fde68a' : '#e2e8f0', isSel ? col : hasShortage ? '#f59e0b' : null, w, h, occupied, 11, { type: 'base', item: b }, { tag: `baseLabel:${b.id}`, exempt: [`baseMarker:${b.id}`] })) {
              const tx = Math.max(lx, Math.min(lx + stw, pos.x)), ty = Math.max(ly - 8, Math.min(ly + 3, pos.y));
              leaderLines.push([pos.x, pos.y, tx, ty]);
              break;
            }
          }
        }
      }
      // 詳細表示の段階分け: 選択中・交戦中・主要拠点のみ施設+守備の全文。
      // それ以外は超詳細ズームでも港/空の簡略表示だけにし、文字の氾濫を防ぐ（敵の正確値は出さない）
      deferredBaseDetails.push({ prio: (isSel || b.groundBattle?.active) ? 0 : bTier === 1 ? 1 : 2, draw: () => {
        ctx.save();
      const detailFull = isSel || Boolean(b.groundBattle?.active) || bTier === 1;
      // 選択中・交戦中は初期倍率（詳細表示開始）でも詳細を出す。主要拠点の全文は14以上、簡略は20以上
      const detailThreshold = (isSel || b.groundBattle?.active) ? DETAIL_SCALE : 14;
      if (s >= detailThreshold && (detailFull || s >= 20)) {
        const parts = [];
        if (isFriendlyBase) {
          if ((b.portLv || 0) > 0) parts.push(b.riverPort ? `河川港${b.portLv}` : `港${b.portLv}`);
          if ((b.airbaseLv || 0) > 0) parts.push(`空${b.airbaseLv}`);
          if (detailFull && (b.fortLevel || 0) > 0) parts.push(`要塞${b.fortLevel}`);
        } else if (detailFull) {
          const scaleScore = (b.portLv || 0) + (b.airbaseLv || 0); // 要塞Lvは規模区分に滲ませない
          parts.push(`施設${scaleScore >= 7 ? '大' : scaleScore >= 4 ? '中' : '小'}規模`); // 敵施設は概算のみ
        }
        const friendlyUnits = (b.groundUnits || []).filter((u) => !u.marching && (u.manpower || 0) > 0 && (u.owner === playerSide || logi?.isAlliedFaction?.(u.owner, playerSide))); // 行軍中・0名は守備に数えない
        if (detailFull && isFriendlyBase && friendlyUnits.length) {
          const men = friendlyUnits.reduce((a, u) => a + Math.max(0, u.manpower || 0), 0);
          if (men > 0) parts.push(`守備${men >= 10000 ? `約${(men / 10000).toFixed(1)}万` : `${men}名`}`);
        }
        if (parts.length) {
          const dText = parts.join('・');
          ctx.font = '8.5px sans-serif'; const dtw = ctx.measureText(dText).width;
          // 詳細文は自ラベルと衝突させる（マーカーだけ免除）。候補は上下左右＋遠方まで持たせ脱落を減らす
          const detailCands = [];
          for (const d of [22, 36, 50]) {
            detailCands.push([pos.x - dtw / 2, pos.y + radius + d], [pos.x - dtw / 2, pos.y - radius - d + 6],
              [pos.x + radius + 6 + (d - 22), pos.y + 3.5], [pos.x - dtw - radius - 6 - (d - 22), pos.y + 3.5],
              [pos.x + radius + 5 + (d - 22) * 0.8, pos.y + radius + d * 0.7], [pos.x - dtw - radius - 5 - (d - 22) * 0.8, pos.y + radius + d * 0.7],
              [pos.x + radius + 5 + (d - 22) * 0.8, pos.y - radius - d * 0.7 + 6], [pos.x - dtw - radius - 5 - (d - 22) * 0.8, pos.y - radius - d * 0.7 + 6]);
          }
          for (const [lx, ly] of detailCands) {
            if (tryPlaceLabel(ctx, dText, lx, ly, '8.5px sans-serif', w, h, occupied, 11, 2, 8, { tag: `baseDetail:${b.id}`, exempt: [`baseMarker:${b.id}`] })) {
              fillHaloText(ctx, dText, lx, ly, 'rgba(190,225,255,0.92)');
              break;
            }
          }
        }
        // 兵科アイコンは選択中・交戦中のみ（関西圏等の過密解消）
        if ((isSel || b.groundBattle?.active) && friendlyUnits.length) { // 敵拠点で交戦中でも自軍攻撃部隊の兵科は出す
          const byBranch = {};
          friendlyUnits.forEach((u) => { const g = BRANCH_GLYPH[u.category] || '他'; byBranch[g] = (byBranch[g] || 0) + Math.max(0, u.manpower || 0); });
          const glyphs = Object.entries(byBranch).sort((a, b2) => b2[1] - a[1]).slice(0, 5).map(([g]) => g);
          const iconW = glyphs.length * 13;
          const iconRowY = [pos.y - radius - 15, pos.y + radius + 38, pos.y - radius - 28, pos.y + radius + 52, pos.y - radius - 42].find((gy) => {
            const rect = { x: pos.x - iconW / 2, y: gy - 6, w: iconW, h: 12 };
            return rect.x >= LABEL_BOUNDS.left && rect.x + rect.w <= w - LABEL_BOUNDS.right && rect.y >= LABEL_BOUNDS.top && rect.y + rect.h <= h - LABEL_BOUNDS.bottom
              && !occupied.some((e) => e.ownerTag !== `baseMarker:${b.id}` && !(rect.x + rect.w + 3 < e.x || e.x + e.w + 3 < rect.x || rect.y + rect.h + 2 < e.y || e.y + e.h + 2 < rect.y));
          });
          if (iconRowY !== undefined) glyphs.forEach((g, i) => {
            const gx = pos.x + (i - (glyphs.length - 1) / 2) * 13, gy = iconRowY;
            occupied.push({ x: gx - 6, y: gy - 6, w: 12, h: 12, ownerTag: `baseGlyph:${b.id}` });
            ctx.fillStyle = 'rgba(10,32,54,0.92)'; ctx.strokeStyle = col; ctx.lineWidth = 0.9;
            ctx.beginPath(); ctx.arc(gx, gy, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#e0f2fe'; ctx.font = 'bold 7.5px sans-serif'; ctx.textAlign = 'center';
            ctx.fillText(g, gx, gy + 2.6); ctx.textAlign = 'left';
          });
        }
      }
        ctx.restore();
      } });
      ctx.restore();
    });
    if (leaderLines.length) {
      ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,0.38)'; ctx.lineWidth = 0.9;
      leaderLines.forEach(([x1, y1, x2, y2]) => { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); });
      ctx.restore();
    }
    deferredBaseDetails.sort((a, b2) => a.prio - b2.prio).forEach((d) => d.draw());

  }

  function drawLayerGhostsAndFleets(env) {
    const { ctx, w, h, state, logi, bases, allFleets, playerSide, eraYear, eraMonth, selType, selId, s, visibleFleets, seaFleets, curTurn, occupied, animPos } = env;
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
      const label = `最終確認 ${age}ターン前`;
      ctx.font = '8.5px sans-serif';
      if (tryPlaceLabel(ctx, label, p.x + 10, p.y + 3, '8.5px sans-serif', w, h, occupied, 11, 2, 8)) fillHaloText(ctx, label, p.x + 10, p.y + 3, ctx.fillStyle);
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
        drawHaloLabel(ctx, `約${estT}ターン (${rs.nm}nm)`, endPt.x + 7, endPt.y + 3, 'bold 9px sans-serif', '#bae6fd', '#60a5fa', w, h, occupied, 12);
      }
      ctx.restore();
    });

    const fleetNodes = computeFleetScreenNodes(seaFleets, w, h, animPos);
    fleetNodes.forEach(({ fleet: f, x, y }) => { // 艦隊マーカーを先行登録し、拠点・他艦隊ラベルに覆われないようにする
      if (x >= -30 && x <= w + 30 && y >= -30 && y <= h + 30) occupied.push({ x: x - 11, y: y - 11, w: 22, h: 22, ownerTag: `fleetMarker:${f.id}` });
    });
    fleetNodes.sort((a, b2) => ((selType === 'fleet' && selId === b2.fleet.id) ? 1 : 0) - ((selType === 'fleet' && selId === a.fleet.id) ? 1 : 0));
    fleetNodes.forEach(({ fleet: f, baseX, baseY, x: ox, y: oy }) => {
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
      ctx.fillStyle = col;
      if (isSubFleet) {
        // 潜水艦隊: 細長い船体＋司令塔
        ctx.beginPath(); ctx.ellipse(ox, oy, mR + 2.5, mR * 0.52, 0, 0, Math.PI * 2); ctx.fill(); strokeMarker(ctx);
        ctx.fillRect(ox - 1.6, oy - mR * 0.52 - 3.2, 3.2, 3.2); ctx.strokeStyle = '#040b12'; ctx.lineWidth = 1.1; ctx.strokeRect(ox - 1.6, oy - mR * 0.52 - 3.2, 3.2, 3.2);
      } else if (isConvoy) {
        ctx.beginPath(); ctx.rect(ox - mR, oy - mR * 0.78, mR * 2, mR * 1.56); ctx.fill(); strokeMarker(ctx);
        ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.lineWidth = 0.9;
        ctx.beginPath(); ctx.moveTo(ox - mR, oy); ctx.lineTo(ox + mR, oy); ctx.stroke();
      } else {
        tracePath(ctx, [{ x: ox, y: oy - mR }, { x: ox + mR, y: oy }, { x: ox, y: oy + mR }, { x: ox - mR, y: oy }]); ctx.fill(); strokeMarker(ctx);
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

      const isWarFleet = Boolean(logi?.areFactionsAtWar?.(f.owner, playerSide, eraYear, eraMonth));
      const fLabel = rq0 >= 3 ? `${f.type === 'TP' ? (f.tacticalCommand ? '[指揮]' : '[船団]') : f.type === 'SS' ? '[潜]' : ''}${f.short}(${alive.length})`
        : rq0 === 2 ? `${isWarFleet ? '敵艦隊' : '艦隊'}(${alive.length <= 2 ? '数隻?' : `約${approxCount}隻?`})` : '未確認艦隊';
      const fFont = isSel ? 'bold 10px sans-serif' : '9.5px sans-serif';
      ctx.font = fFont; const tw = ctx.measureText(fLabel).width;
      const fCands = [];
      for (const d of [0, 16, 32, 48]) {
        fCands.push([ox + 12 + d, oy + 3.5], [ox - tw * 0.5, oy + 19 + d], [ox - tw - 12 - d, oy + 3.5], [ox - tw * 0.5, oy - 14 - d],
          [ox + 11 + d * 0.8, oy - 13 - d * 0.7], [ox - tw - 11 - d * 0.8, oy - 13 - d * 0.7],
          [ox + 11 + d * 0.8, oy + 18 + d * 0.7], [ox - tw - 11 - d * 0.8, oy + 18 + d * 0.7]);
      }
      for (let ci = 0; ci < fCands.length; ci++) {
        const [lx, ly] = fCands[ci];
        if (drawHaloLabel(ctx, fLabel, lx, ly, fFont, isSel ? '#ffffff' : '#e2e8f0', isSel ? '#ffffff' : col, w, h, occupied, 12, { type: 'fleet', item: f }, { tag: `fleetLabel:${f.id}`, exempt: [`fleetMarker:${f.id}`] })) {
          if (ci >= 8) { // 遠方候補は引き出し線で対応を示す
            const tx = Math.max(lx, Math.min(lx + tw, ox)), ty = Math.max(ly - 9, Math.min(ly + 3, oy));
            ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,0.38)'; ctx.lineWidth = 0.9;
            ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(tx, ty); ctx.stroke(); ctx.restore();
          }
          break;
        }
      }
      if (f.owner === playerSide && f.waypoints?.length && s >= 7 && logi?.calcFleetRouteStats) {
        const rs = logi.calcFleetRouteStats(f, undefined, state?.factions?.[f.owner]);
        if (!(rs.hours > 0) || !(rs.nm > 0)) { /* 到着済み相当はETAを出さない */ }
        else {
        const etaT = Math.max(1, Math.ceil(rs.hours / 72));
        const endWp = f.waypoints[f.waypoints.length - 1];
        const destBase = bases.map((b) => ({ b, d: logi.calcNauticalMiles(b.lat, b.lon, endWp[0], endWp[1]) }))
          .filter((x) => x.d <= 70).sort((a, b2) => a.d - b2.d)[0]?.b;
        const etaText = destBase ? `→${destBase.short} 約${etaT}ターン` : `約${etaT}ターン（${rs.nm}nm）`;
        ctx.font = '8.5px sans-serif'; const etw = ctx.measureText(etaText).width;
        for (const [lx, ly] of [[ox - etw / 2, oy + mR + 24], [ox - etw / 2, oy - mR - 18], [ox + mR + 8, oy + mR + 16], [ox - etw - mR - 8, oy + mR + 16], [ox - etw / 2, oy + mR + 38]]) {
          if (tryPlaceLabel(ctx, etaText, lx, ly, '8.5px sans-serif', w, h, occupied, 11, 2, 8, { tag: `fleetEta:${f.id}`, exempt: [`fleetMarker:${f.id}`] })) {
            fillHaloText(ctx, etaText, lx, ly, 'rgba(147,197,253,0.95)');
            break;
          }
        }
        }
      }
      ctx.restore();
    });

  }

  function drawLayerAnimationAndLabels(env) {
    const { ctx, w, h, state, playerSide, s, seaFleets, occupied, deferredLabels, anim, animT, animPos } = env;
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
        occupied.push({ x: p.x - 9, y: p.y - 9, w: 18, h: 18, ownerTag: 'animMarker' });
        if (m.label) {
          ctx.font = 'bold 9px sans-serif'; const mtw = ctx.measureText(m.label).width;
          for (const [lx, ly] of [[p.x + 12, p.y + 3], [p.x - mtw * 0.5, p.y + 20], [p.x - mtw - 12, p.y + 3], [p.x - mtw * 0.5, p.y - 14]]) {
            if (tryPlaceLabel(ctx, m.label, lx, ly, 'bold 9px sans-serif', w, h, occupied, 11, 2, 8, { tag: 'animLabel', exempt: ['animMarker'] })) {
              fillHaloText(ctx, m.label, lx, ly, '#fecaca');
              break;
            }
          }
        }
      });
      ctx.restore();
    }

    // 7.6 天候・援蒋・海域名ラベル（拠点/艦隊ラベルの後に配置）
    ctx.save(); deferredLabels.sort((a, b2) => (a.prio ?? 1) - (b2.prio ?? 1)).forEach((fn) => fn()); ctx.restore();

    // 8. 地理ラベル・コンパスローズ・海里スケールバー＆倍率・LOD階層表示
    ctx.save();
    GEO_LABELS_SORTED.forEach((gl) => {
      if ((gl.level === 'wide' && s >= 4.5) || (gl.level === 'medium' && (s < 1.15 || s >= 17)) || (gl.level === 'detail' && s < 6.5) || (gl.level === 'strait' && s < 8.5) || (gl.level === 'region' && (s < 1.6 || s >= 14))) return;
      const p = geoToPixel(gl.lat, gl.lon, w, h), font = gl.level === 'region' ? `600 ${gl.size}px serif` : `italic bold ${gl.size}px serif`;
      ctx.font = font; const gtw = ctx.measureText(gl.label).width, tx = p.x - gtw * 0.5;
      // 単一候補では拠点ラベル・マーカー占有で全滅するため、小オフセット候補を持つ
      for (const [dx, dy] of [[0, 0], [0, -16], [0, 18], [26, 0], [-26, 0], [0, -32], [0, 36], [52, -14], [-52, -14], [52, 18], [-52, 18]]) {
        if (tryPlaceLabel(ctx, gl.label, tx + dx, p.y + dy, font, w, h, occupied, 13, 3, 10)) {
          fillHaloText(ctx, gl.label, tx + dx, p.y + dy,
            gl.level === 'region' ? 'rgba(205,232,200,0.55)' : 'rgba(150,210,240,0.58)');
          break;
        }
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
      ctx.fillText('⚔', pos.x, pos.y + 3.5); ctx.textAlign = 'left';
      occupied.push({ x: pos.x - 10, y: pos.y - 10, w: 20, h: 20, ownerTag: 'combatMarker' });
      if (mk.label) {
        ctx.font = '8.5px sans-serif'; const mtw = ctx.measureText(mk.label).width;
        for (const [lx, ly] of [[pos.x - mtw / 2, pos.y + 20], [pos.x - mtw / 2, pos.y - 14], [pos.x + 12, pos.y + 3], [pos.x - mtw - 12, pos.y + 3], [pos.x - mtw / 2, pos.y + 34]]) {
          if (tryPlaceLabel(ctx, mk.label, lx, ly, '8.5px sans-serif', w, h, occupied, 11, 2, 8, { tag: 'combatLabel', exempt: ['combatMarker'] })) {
            fillHaloText(ctx, mk.label, lx, ly, 'rgba(254,202,202,0.92)');
            break;
          }
        }
      }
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
      ctx.fillText('✈', pos.x, pos.y + 4); ctx.textAlign = 'left';
      occupied.push({ x: pos.x - 8, y: pos.y - 8, w: 16, h: 16, ownerTag: 'airFlightMarker' });
      const flLabel = fl.shortName || fl.name;
      ctx.font = '8.5px sans-serif'; const ftw = ctx.measureText(flLabel).width;
      for (const [lx, ly] of [[pos.x - ftw / 2, pos.y + 16], [pos.x - ftw / 2, pos.y - 12], [pos.x + 10, pos.y + 3], [pos.x - ftw - 10, pos.y + 3], [pos.x - ftw / 2, pos.y + 30]]) {
        if (tryPlaceLabel(ctx, flLabel, lx, ly, '8.5px sans-serif', w, h, occupied, 11, 2, 8, { tag: 'airFlightLabel', exempt: ['airFlightMarker'] })) {
          fillHaloText(ctx, flLabel, lx, ly, 'rgba(220,240,255,0.9)');
          break;
        }
      }
      ctx.restore();
    });

    if (s >= DETAIL_SCALE && w >= 360) { // 地形色点の凡例（詳細ズームのみ、左下。横画面スマホの実地図幅でも出す）
      const legend = [['山地', TERRAIN_DOT.mountain], ['密林', TERRAIN_DOT.jungle], ['河川', TERRAIN_DOT.river], ['市街', TERRAIN_DOT.urban], ['島嶼', TERRAIN_DOT.island], ['平原', TERRAIN_DOT.plain]];
      ctx.save(); ctx.font = '8.5px sans-serif';
      ctx.fillStyle = 'rgba(6,18,30,0.78)'; ctx.fillRect(58, h - 38, 120, 30); // コンパス（中心36）の右へ置く
      legend.forEach(([name, col], i) => {
        const lx = 66 + (i % 3) * 38, ly = h - 28 + Math.floor(i / 3) * 14;
        ctx.fillStyle = col; ctx.beginPath(); ctx.arc(lx, ly - 3, 3, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(203,225,245,0.9)'; ctx.fillText(name, lx + 6, ly);
      });
      ctx.restore();
    }
    const { nm: chosenNm, widthPx: sbW } = scaleBarSpec(w, h);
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

    const lodLabel = w < 560
      ? (s < 3.2 ? '広域' : s < DETAIL_SCALE ? '標準' : '詳細')
      : (s < 3.2 ? '広域（近接拠点をまとめて表示）' : s < DETAIL_SCALE ? '標準（主要工業都市・港湾・鉄道網）' : '詳細（全拠点・鉄道網）');
    const zoomTag = `倍率 x${s.toFixed(1)} | ${lodLabel}`;
    ctx.font = 'bold 9.5px monospace'; const ztw = ctx.measureText(zoomTag).width;
    ctx.fillStyle = 'rgba(6,18,30,0.85)'; ctx.fillRect(w - ztw - 56, h - 22, ztw + 10, 15);
    ctx.fillStyle = 'rgba(155,214,255,0.88)'; ctx.fillText(zoomTag, w - ztw - 51, h - 11);
    // シーレーン折れ線の漸進生成が残っていれば次フレームで続きを描く
    if (env.seaLinkPending && typeof state?.onNeedRedraw === 'function' && !seaLinkRedrawScheduled) {
      seaLinkRedrawScheduled = true;
      state.onNeedRedraw(() => { seaLinkRedrawScheduled = false; });
    }
  }

  // 静的背景キャッシュ（B案質感刷新 第1段階）: 海・陸・地形・水系・国境は状態で変わらないため
  // 余白付きオフスクリーンへ事前描画し、パン中は余白の範囲で画像移動だけにする。
  // 倍率・画面サイズ・DPRが変わるか、余白を超えてパンしたら作り直す。
  // 実canvasが無い環境（スモークの記録型ctx等）では従来どおり直接描く。
  const BG_PAD = 144;
  let bgCache = null;
  const bgCacheStats = { builds: 0, hits: 0, fallbacks: 0 };
  function drawStaticBackground(env) {
    drawLayerSeaAndGrid(env);
    drawLayerLand(env);
  }
  function drawBackground(env) {
    const { ctx, w, h } = env;
    const doc = global.document;
    const dprRaw = typeof ctx.getTransform === 'function' ? ctx.getTransform()?.a : 1;
    const dpr = Number.isFinite(dprRaw) && dprRaw > 0.4 ? Math.min(dprRaw, 3) : 1;
    if (!doc || typeof doc.createElement !== 'function' || typeof global.HTMLCanvasElement === 'undefined') {
      bgCacheStats.fallbacks++;
      drawStaticBackground(env);
      return;
    }
    const dx = view.offsetX - (bgCache?.offsetX ?? 0), dy = view.offsetY - (bgCache?.offsetY ?? 0);
    // 静的層の入力は倍率・画面サイズ・DPRと海岸線データだけ（月・情報レイヤーは動的層）。
    // 海岸線が差し替わった場合に古い絵を持ち越さないよう、データ同一性も鍵に含める
    const reusable = bgCache && bgCache.w === w && bgCache.h === h && bgCache.scale === view.scale
      && bgCache.dpr === dpr && bgCache.coast === global.SolomonCoastline
      && Math.abs(dx) <= BG_PAD && Math.abs(dy) <= BG_PAD;
    if (!reusable) {
      const canvas = doc.createElement('canvas');
      const bgCtx = (canvas instanceof global.HTMLCanvasElement && typeof canvas.getContext === 'function')
        ? canvas.getContext('2d') : null;
      if (!bgCtx || typeof bgCtx.setTransform !== 'function') {
        // オフスクリーン取得失敗（メモリ不足等）で描画全体を落とさず直接描画へ戻す
        bgCacheStats.fallbacks++;
        drawStaticBackground(env);
        return;
      }
      canvas.width = Math.round((w + BG_PAD * 2) * dpr);
      canvas.height = Math.round((h + BG_PAD * 2) * dpr);
      bgCtx.setTransform(dpr, 0, 0, dpr, BG_PAD * dpr, BG_PAD * dpr);
      drawStaticBackground({ ...env, ctx: bgCtx, bgPad: BG_PAD });
      // 描き終えてから差し替える（途中で失敗した半端な絵を再利用しない）
      bgCache = { canvas, w, h, scale: view.scale, dpr, coast: global.SolomonCoastline, offsetX: view.offsetX, offsetY: view.offsetY };
      bgCacheStats.builds++;
    } else bgCacheStats.hits++;
    // 配置位置をデバイスピクセル格子へ寄せ、等倍転写の再標本化ぼけを防ぐ（ずれは0.5px未満）
    const snap = (v) => Math.round(v * dpr) / dpr;
    ctx.drawImage(bgCache.canvas, snap((view.offsetX - bgCache.offsetX) - BG_PAD),
      snap((view.offsetY - bgCache.offsetY) - BG_PAD), w + BG_PAD * 2, h + BG_PAD * 2);
  }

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

    const maxVisibleTier = getMaxVisibleTier(s), occupied = [], deferredLabels = []; registerMapOverlayOccupied(occupied, w, h, s); // 天候・援蒋・海域名は拠点/艦隊ラベルの後に配置し、選択中拠点を塞がない
    const anim = state?.anim || null;
    const { animT, animPos } = makeAnimPos(anim);
    lastHitRects = [];
    ctx.clearRect(0, 0, w, h);

    const layers = state?.mapLayers || {};
    const pxPerNmLayer = (getPpd(w, h) / 60) * s;
    const baseMap = new Map(bases.map((b) => [b.id, b]));
    const env = { ctx, w, h, state, logi, world, bases, allFleets, zones, railways, autoConvoys, landConvoys,
      aidRoutes, aidDefs, playerSide, eraYear, eraMonth, selType, selId, s, visibleFleets, seaFleets, curTurn,
      dockedCountByBase, maxVisibleTier, occupied, deferredLabels, anim, animT, animPos, layers, pxPerNmLayer,
      baseMap, seaLinkPending: false };
    Object.assign(env, makeLinkHelpers(env));
    drawBackground(env);
    drawGridLabels(env);
    drawLayerWeather(env);
    drawLayerInfoAndRecon(env);
    drawLayerSupplyRailAid(env);
    drawLayerZonesAndSeaLanes(env);
    drawLayerBases(env);
    drawLayerGhostsAndFleets(env);
    drawLayerAnimationAndLabels(env);
  }

  function findHitUnit(cx, cy, w, h, bases, allFleets, playerSide = 'JP', eraYear = 1935, eraMonth = 1, opts = {}) {
    // 描画と同じ可視集合・優先度・散らし配置・アニメーション位置で判定し、距離で統一比較する
    const s = view.scale, maxVisibleTier = getMaxVisibleTier(s);
    const selType = opts.selectedType || 'base', selId = opts.selectedId || null;
    const selectedDockedBaseId = selType === 'fleet' ? ((allFleets || []).find((x) => x.id === selId)?.dockedBaseId || null) : null;
    const { animPos } = makeAnimPos(opts.anim || null);
    const seaFleets = (allFleets || []).filter((f) => !f.dockedBaseId && isStrategicFleetVisible(f, bases, allFleets, playerSide, eraYear, eraMonth) && (f.ships || []).some((sh) => !sh.sunk));
    let best = null, bestScore = Infinity;
    const consider = (score, hit) => { if (score < bestScore) { bestScore = score; best = hit; } };
    computeFleetScreenNodes(seaFleets, w, h, animPos).forEach(({ fleet, x, y }) => {
      const d = Math.hypot(x - cx, y - cy); if (d < 24) consider(d, { type: 'fleet', item: fleet });
    });
    const visibleBases = visibleBaseList(bases, selType, selId, selectedDockedBaseId, maxVisibleTier);
    const baseNodes = computeBaseScreenNodes(visibleBases, w, h, { playerSide, selId: selType === 'base' ? selId : null, dockedBaseId: selectedDockedBaseId });
    baseNodes.forEach((node) => {
      const d = Math.hypot(node.x - cx, node.y - cy);
      if (d < (node.cluster ? 30 : 24)) {
        consider(d, node.cluster
          ? { type: 'base', item: node.base, cluster: node.cluster, ...clusterCenterGeo(node.cluster) }
          : { type: 'base', item: node.base });
      }
    });
    // ラベル矩形内タップは、そのラベルの対象を選ぶ（マーカー中心に十分近い場合はマーカー優先）
    lastHitRects.forEach((hr) => {
      if (cx >= hr.rect.x - 2 && cx <= hr.rect.x + hr.rect.w + 2 && cy >= hr.rect.y - 2 && cy <= hr.rect.y + hr.rect.h + 2) {
        consider(8, { type: hr.type, item: hr.item, cluster: hr.cluster || undefined, lat: hr.lat, lon: hr.lon });
      }
    });
    return best;
  }

  // スケールバーは画面中心緯度での東西方向実距離に合わせる（投影のCOS_REFと緯度補正）。
  // ラベル距離と実幅がずれるクランプはしない。
  function scaleBarSpec(w, h) {
    const centerLat = pixelToGeo(w / 2, h / 2, w, h).lat;
    const cosLat = Math.max(0.2, Math.cos(centerLat * Math.PI / 180));
    const pxPerNm = getPpd(w, h) * view.scale * COS_REF / (60 * cosLat);
    const candidates = [10, 15, 25, 50, 100, 150, 200, 300, 500, 1000, 1500];
    const nm = candidates.slice().sort((a, b) => Math.abs(a * pxPerNm - 80) - Math.abs(b * pxPerNm - 80))[0];
    return { nm, widthPx: nm * pxPerNm, pxPerNm, centerLat };
  }

  global.SolomonStrategicMap = { drawStrategicMap, findHitUnit, setView, resetView, getView, focusGeo, geoToPixel, pixelToGeo, resolveDiplomaticColor, computeBaseScreenNodes, clearLastContacts, GEO_LABELS, TERRAIN_REGIONS, INLAND_WATERWAYS, effectiveWaterwayMinScale, scaleBarSpec, strategicReconRatio, isStrategicFleetVisible, reconQuality, getShortageBadgeCacheStats: () => ({ ...shortageCacheStats }), getBackgroundCacheStats: () => ({ ...bgCacheStats }), MIN_SCALE, MAX_SCALE, DETAIL_SCALE, HOME_SCALE: HOME_FOCUS.scale };
})(window);