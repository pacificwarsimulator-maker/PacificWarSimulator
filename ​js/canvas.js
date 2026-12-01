// === [MODULE 6: TACTICAL CANVAS RENDERER, TOUCH INPUT & BOOT (v3.7.0)] ===
class LabelPlacementManager {
  constructor(w, h) { this.w = w; this.h = h; this.placedRects = []; this.renderQueue = []; }
  submit(item) { this.renderQueue.push(item); }
  _intersects(a, b, m) { return !(a.x + a.w + m < b.x || b.x + b.w + m < a.x || a.y + a.h + m < b.y || b.y + b.h + m < a.y); }
  _inView(r) { return r.x >= 4 && r.y >= 34 && r.x + r.w <= this.w - 4 && r.y + r.h <= this.h - 4; }
  resolveAndDraw(ctx) {
    this.renderQueue.sort((a, b) => a.priority - b.priority);
    const offsets = [[0,0],[0,-18],[0,18],[18,-12],[-18,-12],[18,14],[-18,14],[28,0],[-28,0],[0,-32],[0,32],[34,-22],[-34,-22],[34,24],[-34,24]];
    for (const item of this.renderQueue) {
      if (item.alpha !== undefined && item.alpha <= 0.03) continue;
      ctx.save(); ctx.font = item.font; let boxW = ctx.measureText(item.text).width + 6, boxH = 13;
      if (item.subText) { ctx.font = item.subFont || '8px monospace'; boxW = Math.max(boxW, ctx.measureText(item.subText).width + 6); boxH += 10; }
      ctx.restore();
      const align = item.align || 'center', bx = item.baseOffsetX || 0, by = item.baseOffsetY || 0, margin = item.margin ?? 3; let chosenRect = null, chosenShift = [0, 0];
      for (const [sx, sy] of offsets) { const cx = item.anchorX + bx + sx, cy = item.anchorY + by + sy, rect = { x: align === 'center' ? cx - boxW * 0.5 : cx, y: cy - 10, w: boxW, h: boxH }; if (!item.forceShow && !this._inView(rect)) continue; if (!this.placedRects.some(ex => this._intersects(rect, ex, margin))) { chosenRect = rect; chosenShift = [sx, sy]; break; } }
      if (!chosenRect) { if (!item.forceShow) continue; const cx = item.anchorX + bx, cy = item.anchorY + by; chosenRect = { x: align === 'center' ? cx - boxW * 0.5 : cx, y: cy - 10, w: boxW, h: boxH }; }
      this.placedRects.push(chosenRect); ctx.save(); if (item.alpha !== undefined) ctx.globalAlpha = item.alpha;
      if (Math.hypot(chosenShift[0], chosenShift[1]) >= 10 || item.showDot) { ctx.strokeStyle = item.leaderColor || 'rgba(148,163,184,0.5)'; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.moveTo(item.anchorX, item.anchorY); ctx.lineTo(align === 'center' ? chosenRect.x + chosenRect.w * 0.5 : chosenRect.x, chosenRect.y + chosenRect.h * 0.5); ctx.stroke(); ctx.fillStyle = item.dotColor || item.color; ctx.beginPath(); ctx.arc(item.anchorX, item.anchorY, 1.8, 0, Math.PI * 2); ctx.fill(); }
      const dx = align === 'center' ? chosenRect.x + chosenRect.w * 0.5 : chosenRect.x + 2, dy = chosenRect.y + 10; ctx.textAlign = align; ctx.font = item.font;
      if (!item.skipOutline) { ctx.strokeStyle = 'rgba(4,11,20,0.84)'; ctx.lineWidth = 2.6; ctx.lineJoin = 'round'; ctx.strokeText(item.text, dx, dy); }
      ctx.fillStyle = item.color; ctx.fillText(item.text, dx, dy);
      if (item.subText) { ctx.font = item.subFont || '8px monospace'; if (!item.skipOutline) { ctx.lineWidth = 2.0; ctx.strokeText(item.subText, dx, dy + 10); } ctx.fillStyle = item.subColor || 'rgba(148,163,184,0.6)'; ctx.fillText(item.subText, dx, dy + 10); }
      ctx.restore();
    }
  }
}
const canvas = document.getElementById('tactical-canvas'), ctx = canvas.getContext('2d');
let drawRafId = null, cachedBlindSpotPattern = null, isInteracting = false;
const terrainCache = { canvas: null, ctx: null, scale: null, dpr: 1, wx0: 0, wy0: 0, wx1: 0, wy1: 0 };
function scheduleDrawMap() { if (drawRafId === null) drawRafId = requestAnimationFrame(() => { drawRafId = null; drawMap(); }); }
function getCanvasLogicalSize() { const r = canvas.getBoundingClientRect(); return { w: r.width > 10 ? r.width : Math.max(320, window.innerWidth - 300), h: r.height > 10 ? r.height : Math.max(200, window.innerHeight - 80) }; }
function worldToScreen(wx, wy) { const { w, h } = getCanvasLogicalSize(); return { x: w / 2 + (wx - gameState.camera.x) * gameState.camera.scale, y: h / 2 + (wy - gameState.camera.y) * gameState.camera.scale }; }
function screenToWorld(sx, sy) { const { w, h } = getCanvasLogicalSize(); return { x: gameState.camera.x + (sx - w / 2) / gameState.camera.scale, y: gameState.camera.y + (sy - h / 2) / gameState.camera.scale }; }
function resizeCanvas() { const { w, h } = getCanvasLogicalSize(), dpr = window.devicePixelRatio || 1; canvas.width = Math.floor(w * dpr); canvas.height = Math.floor(h * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); drawMap(); }
function createHatchPattern() { if (cachedBlindSpotPattern) return cachedBlindSpotPattern; const p = document.createElement('canvas'); p.width = 12; p.height = 12; const c = p.getContext('2d'); c.strokeStyle = 'rgba(248,113,113,0.36)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(0, 12); c.lineTo(12, 0); c.stroke(); return (cachedBlindSpotPattern = ctx.createPattern(p, 'repeat')); }
const smoothAlpha = (v, a, b) => v <= a ? 0 : (v >= b ? 1 : ((v - a) / (b - a)) ** 2 * (3 - 2 * ((v - a) / (b - a))));
function drawWorldPoly(targetCtx, pts, close = true) { targetCtx.beginPath(); pts.forEach((pt, i) => { const s = worldToScreen(pt.x ?? pt[0], pt.y ?? pt[1]); i === 0 ? targetCtx.moveTo(s.x, s.y) : targetCtx.lineTo(s.x, s.y); }); if (close) targetCtx.closePath(); }
function drawMap() {
  try {
    const { w, h } = getCanvasLogicalSize(); if (w <= 0 || h <= 0) return;
    const tod = getTimeOfDayInfo(gameState.hour), labelMgr = new LabelPlacementManager(w, h); labelMgr.skipOutline = isInteracting;
    const pair = { dawn: ['#040b14','#071422'], day: ['#050e19','#081829'], dusk: ['#070d18','#0c1626'], night: ['#02060c','#040a13'] }[tod.key] || ['#050e19','#081829'];
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, 40, w * 0.5, h * 0.5, Math.max(w, h) * 0.75); grad.addColorStop(0, pair[1]); grad.addColorStop(1, pair[0]);
    ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h); drawGrid(w, h); drawSolomonNauticalChart(labelMgr, w, h); drawSquallCells(labelMgr); drawRetreatZones(labelMgr, w, h); drawStrategicBases(labelMgr); drawLungaLandingZone(labelMgr);
    const selectedTf = getActiveTaskForces('allied').find(t => t.id === gameState.selectedTfId);
    if (selectedTf && isReconOverlayActive(selectedTf)) drawReconPlanPreview(selectedTf);
    if (isBaseReconOverlayActive()) drawBaseReconPlanPreview();
    drawActiveReconMissions(tod); drawActiveStrikeMissions(labelMgr); drawEnemyReconMissions(); drawMiaMarkers(labelMgr); drawLkpAndAou(labelMgr); drawTaskForces(labelMgr);
    labelMgr.resolveAndDraw(ctx); drawRuler(); drawMapScaleAndCompass(w, h);
  } catch (err) { console.error('Map render error:', err); }
}
function drawGrid(w, h) {
  if (!gameState.layers.grid) return;
  const tl = screenToWorld(0, 0), br = screenToWorld(w, h), step = 50;
  ctx.save(); ctx.strokeStyle = 'rgba(56,189,248,0.045)'; ctx.lineWidth = 1; ctx.font = '9px monospace'; ctx.fillStyle = 'rgba(110,140,170,0.34)';
  for (let gx = Math.floor(tl.x / step) * step; gx <= br.x; gx += step) { const sx = worldToScreen(gx, 0).x; ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx, h); ctx.stroke(); ctx.fillText(`${gx >= 0 ? gx + 'E' : Math.abs(gx) + 'W'}`, sx + 3, h - 8); }
  for (let gy = Math.floor(tl.y / step) * step; gy <= br.y; gy += step) { const sy = worldToScreen(0, gy).y; ctx.beginPath(); ctx.moveTo(0, sy); ctx.lineTo(w, sy); ctx.stroke(); ctx.fillText(`${gy >= 0 ? gy + 'S' : Math.abs(gy) + 'N'}`, 6, sy - 3); }
  ctx.restore();
}
function rebuildTerrainCache(viewMinX, viewMaxX, viewMinY, viewMaxY, scale, dpr) {
  const pad = Math.max(180, 240 / scale); let wx0 = Math.max(-420, Math.floor(viewMinX - pad)), wx1 = Math.min(230, Math.ceil(viewMaxX + pad)), wy0 = Math.max(-310, Math.floor(viewMinY - pad)), wy1 = Math.min(220, Math.ceil(viewMaxY + pad));
  const maxTexPx = 4096, maxWorldW = maxTexPx / (scale * dpr), maxWorldH = maxTexPx / (scale * dpr);
  if (wx1 - wx0 > maxWorldW) { const cx = (viewMinX + viewMaxX) * 0.5; wx0 = Math.floor(cx - maxWorldW * 0.5); wx1 = Math.ceil(cx + maxWorldW * 0.5); }
  if (wy1 - wy0 > maxWorldH) { const cy = (viewMinY + viewMaxY) * 0.5; wy0 = Math.floor(cy - maxWorldH * 0.5); wy1 = Math.ceil(cy + maxWorldH * 0.5); }
  const logW = Math.max(1, wx1 - wx0) * scale, logH = Math.max(1, wy1 - wy0) * scale;
  if (!terrainCache.canvas) { terrainCache.canvas = document.createElement('canvas'); terrainCache.ctx = terrainCache.canvas.getContext('2d'); }
  Object.assign(terrainCache, { scale, dpr, wx0, wy0, wx1, wy1 }); terrainCache.canvas.width = Math.max(1, Math.ceil(logW * dpr)); terrainCache.canvas.height = Math.max(1, Math.ceil(logH * dpr));
  const tctx = terrainCache.ctx; tctx.setTransform(dpr, 0, 0, dpr, 0, 0); tctx.clearRect(0, 0, logW, logH);
  const lod = getLodTier(scale), shelfAlpha = scale < 1.15 ? 0.045 : 0.07, reefAlpha = scale < 1.15 ? 0.09 : (scale < 1.85 ? 0.13 : 0.18), ridgeAlpha = smoothAlpha(scale, 0.85, 1.45), bboxPad = 24;
  const visibleIslands = SOLOMON_ISLANDS.filter(isl => !(isl.bbox.maxX + bboxPad < wx0 || isl.bbox.minX - bboxPad > wx1 || isl.bbox.maxY + bboxPad < wy0 || isl.bbox.minY - bboxPad > wy1));
  const traceCachePoly = (pts, cx = 0, cy = 0, r = 1) => { tctx.beginPath(); pts.forEach((pt, i) => { const sx = (cx + (pt[0] - cx) * r - wx0) * scale, sy = (cy + (pt[1] - cy) * r - wy0) * scale; i === 0 ? tctx.moveTo(sx, sy) : tctx.lineTo(sx, sy); }); tctx.closePath(); };
  tctx.save(); tctx.lineJoin = 'round'; tctx.lineCap = 'round';
  for (const isl of visibleIslands) { if (lod.key === 'wide' && isl.tier === 'minor') continue; traceCachePoly(isl.pts); tctx.strokeStyle = `rgba(14,165,233,${shelfAlpha})`; tctx.lineWidth = Math.max(7, 18 * scale); tctx.stroke(); tctx.strokeStyle = `rgba(45,212,191,${reefAlpha})`; tctx.lineWidth = Math.max(3, 7.5 * scale); tctx.stroke(); }
  tctx.restore();
  for (const isl of visibleIslands) {
    tctx.save(); tctx.lineJoin = 'round'; traceCachePoly(isl.pts); tctx.fillStyle = '#0e1d19'; tctx.fill(); tctx.strokeStyle = lod.key === 'wide' ? '#265344' : '#306956'; tctx.lineWidth = lod.key === 'wide' ? 1.1 : 1.35; tctx.stroke();
    if (isl.hasRidges && ridgeAlpha > 0.05) { [0.64, 0.34].forEach((r, tier) => { traceCachePoly(isl.pts, isl.centroid.x, isl.centroid.y, r); tctx.fillStyle = tier === 0 ? `rgba(24,50,41,${0.46 * ridgeAlpha})` : `rgba(36,68,55,${0.38 * ridgeAlpha})`; tctx.fill(); tctx.strokeStyle = `rgba(64,130,102,${0.32 * ridgeAlpha})`; tctx.lineWidth = 0.8; tctx.stroke(); }); if (isl.isCaldera && scale >= 1.35) { tctx.beginPath(); tctx.arc((isl.centroid.x - wx0) * scale, (isl.centroid.y - wy0) * scale, Math.max(2.2, 2.4 * scale), 0, Math.PI * 2); tctx.fillStyle = isl.name === 'レンネル島' ? 'rgba(14,116,144,0.52)' : 'rgba(15,29,24,0.78)'; tctx.fill(); } }
    tctx.restore();
  }
}
function drawSolomonNauticalChart(labelMgr, w, h) {
  if (!gameState.layers.chartTerrain) return;
  const scale = gameState.camera.scale, dpr = window.devicePixelRatio || 1, tl = screenToWorld(0, 0), br = screenToWorld(w, h), viewMinX = tl.x, viewMaxX = br.x, viewMinY = tl.y, viewMaxY = br.y;
  if (!(terrainCache.canvas && terrainCache.scale === scale && terrainCache.dpr === dpr && viewMinX >= terrainCache.wx0 && viewMaxX <= terrainCache.wx1 && viewMinY >= terrainCache.wy0 && viewMaxY <= terrainCache.wy1)) rebuildTerrainCache(viewMinX, viewMaxX, viewMinY, viewMaxY, scale, dpr);
  const sp0 = worldToScreen(terrainCache.wx0, terrainCache.wy0); ctx.drawImage(terrainCache.canvas, sp0.x, sp0.y, (terrainCache.wx1 - terrainCache.wx0) * scale, (terrainCache.wy1 - terrainCache.wy0) * scale);
  const labelPad = 45;
  for (const isl of SOLOMON_ISLANDS) {
    if (isl.bbox.maxX + labelPad < viewMinX || isl.bbox.minX - labelPad > viewMaxX || isl.bbox.maxY + labelPad < viewMinY || isl.bbox.minY - labelPad > viewMaxY) continue;
    const alpha = isl.tier === 'major' ? 0.76 : (isl.tier === 'medium' ? smoothAlpha(scale, 1.12, 1.30) * 0.74 : smoothAlpha(scale, 1.80, 2.00) * 0.74);
    if (alpha > 0.05) { const sc = worldToScreen(isl.centroid.x, isl.centroid.y); labelMgr.submit({ priority: isl.tier === 'major' ? 40 : (isl.tier === 'medium' ? 50 : 55), anchorX: sc.x, anchorY: sc.y, text: isl.name, subText: smoothAlpha(scale, 1.82, 2.02) > 0.1 ? isl.enName : null, font: isl.tier === 'major' ? 'bold 10px sans-serif' : 'bold 9px sans-serif', subFont: '7.5px monospace', color: 'rgba(156,198,182,0.82)', subColor: 'rgba(112,162,144,0.48)', alpha, align: 'center', margin: 4, skipOutline: isInteracting }); }
  }
  for (const lbl of SEA_AND_TACTICAL_LABELS) {
    if (lbl.x + labelPad < viewMinX || lbl.x - labelPad > viewMaxX || lbl.y + labelPad < viewMinY || lbl.y - labelPad > viewMaxY) continue;
    const alpha = lbl.level === 'medium' ? smoothAlpha(scale, 1.15, 1.35) * 0.38 : smoothAlpha(scale, 1.85, 2.05) * 0.60; if (alpha <= 0.04) continue;
    const sp = worldToScreen(lbl.x, lbl.y); labelMgr.submit({ priority: lbl.isLandmark ? 62 : 66, anchorX: sp.x, anchorY: sp.y, text: lbl.ja, subText: scale >= 1.85 ? lbl.en : null, font: lbl.isLandmark ? '9px sans-serif' : `bold ${Math.max(8, lbl.size - 1)}px sans-serif`, subFont: 'italic 7.5px monospace', color: lbl.isLandmark ? 'rgba(142,204,178,0.78)' : 'rgba(98,172,212,0.65)', subColor: 'rgba(56,189,248,0.45)', alpha, align: 'center', showDot: !!lbl.isLandmark, margin: 5, skipOutline: isInteracting });
  }
}
function drawSquallCells(labelMgr) {
  if (!gameState.layers.chartTerrain) return; const scale = gameState.camera.scale;
  for (const sq of gameState.squalls) { const sp = worldToScreen(sq.x, sq.y), rPx = Math.max(14, sq.radiusNm * scale); ctx.save(); const g = ctx.createRadialGradient(sp.x, sp.y, rPx * 0.15, sp.x, sp.y, rPx); g.addColorStop(0, 'rgba(148,163,184,0.22)'); g.addColorStop(0.7, 'rgba(100,116,139,0.14)'); g.addColorStop(1, 'rgba(71,85,105,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sp.x, sp.y, rPx, 0, Math.PI * 2); ctx.fill(); ctx.setLineDash([4, 4]); ctx.strokeStyle = 'rgba(148,163,184,0.34)'; ctx.lineWidth = 1.1; ctx.stroke(); ctx.restore(); if (scale >= 0.95) labelMgr.submit({ priority: 46, anchorX: sp.x, anchorY: sp.y, text: `⛈️ ${sq.name}`, font: '9px sans-serif', color: 'rgba(186,230,253,0.68)', margin: 4, skipOutline: isInteracting }); }
}
function drawRetreatZones(labelMgr, w, h) {
  if (!gameState.layers.bases) return;
  const truk = RETREAT_ZONES.allied[1], yLine = worldToScreen(0, truk.maxY).y;
  if (yLine > -40 && yLine < h + 40) { ctx.save(); ctx.fillStyle = 'rgba(56,189,248,0.06)'; ctx.fillRect(0, 0, w, Math.max(0, yLine)); ctx.setLineDash([8, 5]); ctx.strokeStyle = 'rgba(56,189,248,0.6)'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(0, yLine); ctx.lineTo(w, yLine); ctx.stroke(); ctx.restore(); const lp = worldToScreen(truk.focusX, truk.maxY); labelMgr.submit({ priority: 28, anchorX: lp.x, anchorY: lp.y, baseOffsetX: 0, baseOffsetY: -6, align: 'center', text: '🏳️ 北方トラック諸島帰投ライン（以北で離脱可）', font: 'bold 9px sans-serif', color: '#7dd3fc', margin: 4, skipOutline: isInteracting }); }
  const efate = RETREAT_ZONES.enemy[0], spSe = worldToScreen(efate.minX, efate.minY);
  if (spSe.x < w + 40 && spSe.y < h + 40) { ctx.save(); ctx.fillStyle = 'rgba(251,146,60,0.06)'; ctx.fillRect(Math.max(0, spSe.x), Math.max(0, spSe.y), Math.max(0, w - spSe.x), Math.max(0, h - spSe.y)); ctx.setLineDash([8, 5]); ctx.strokeStyle = 'rgba(251,146,60,0.55)'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(spSe.x, h); ctx.lineTo(spSe.x, spSe.y); ctx.lineTo(w, spSe.y); ctx.stroke(); ctx.restore(); labelMgr.submit({ priority: 29, anchorX: spSe.x, anchorY: spSe.y, baseOffsetX: 8, baseOffsetY: 12, align: 'left', text: '🏳️ 敵南東撤退海域（エファテ方面）', font: 'bold 8.5px sans-serif', color: '#fdba74', margin: 4, skipOutline: isInteracting }); }
}
function drawStrategicBases(labelMgr) {
  if (!gameState.layers.bases) return;
  const scale = gameState.camera.scale, lod = getLodTier(scale), isStrike = gameState.mapMode === 'airstrike';
  for (const base of getAllBases()) {
    const sp = worldToScreen(base.x, base.y), isAllied = base.side === 'allied', isSel = gameState.selectedBaseId === base.id, isOutpost = base.kind === 'outpost', hi = isStrike || isSel;
    const hIntel = base.id === 'BASE_HENDERSON' ? getHendersonIntelView(base) : null, tIntel = base.id === 'BASE_TULAGI' ? getTulagiIntelView(base) : null;
    const suppressed = base.id === 'BASE_HENDERSON' ? !!(hIntel?.isKnown && hIntel.suppressedKnown) : (base.id === 'BASE_TULAGI' ? !!(tIntel?.isKnown && tIntel.suppressedKnown) : (isStrikeableEnemyBase(base) && !isBaseOperational(base)));
    const color = suppressed ? '#34d399' : (isOutpost ? '#7dd3fc' : (isAllied ? '#38bdf8' : '#fb923c')), rPx = base.radiusNm * scale;
    ctx.save(); ctx.beginPath(); ctx.arc(sp.x, sp.y, rPx, 0, Math.PI * 2);
    if (isOutpost) { ctx.fillStyle = isSel ? 'rgba(125,211,252,0.10)' : 'rgba(125,211,252,0.03)'; ctx.fill(); ctx.setLineDash([3, 4]); ctx.strokeStyle = isSel ? 'rgba(125,211,252,0.75)' : 'rgba(125,211,252,0.28)'; ctx.lineWidth = isSel ? 1.4 : 1.0; ctx.stroke(); if (isSel) { ctx.setLineDash([]); ctx.fillStyle = 'rgba(125,211,252,0.88)'; ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(`${base.shortName} ${base.ringLabel}`, sp.x, sp.y - rPx - 4); } }
    else if (hi) { ctx.fillStyle = isAllied ? 'rgba(56,189,248,0.06)' : (suppressed ? 'rgba(52,211,153,0.05)' : 'rgba(251,146,60,0.07)'); ctx.fill(); ctx.setLineDash([7, 5]); ctx.strokeStyle = isAllied ? 'rgba(56,189,248,0.58)' : (suppressed ? 'rgba(52,211,153,0.45)' : 'rgba(251,146,60,0.62)'); ctx.lineWidth = isSel ? 1.8 : 1.4; ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = isAllied ? 'rgba(125,211,252,0.88)' : 'rgba(253,186,116,0.90)'; ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(`${base.name} ${base.ringLabel}${suppressed ? ' [制圧中]' : ''}`, sp.x, sp.y - rPx - 4); if (base.id === 'BASE_HENDERSON' && (base.airGroup?.fb || 0) > 0 && !suppressed) { ctx.beginPath(); ctx.arc(sp.x, sp.y, CARRIER_AIRCRAFT_CATALOG['P-400'].rangeNm * scale, 0, Math.PI * 2); ctx.setLineDash([3, 4]); ctx.strokeStyle = 'rgba(248,113,113,0.55)'; ctx.lineWidth = 1.1; ctx.stroke(); ctx.setLineDash([]); } }
    else { ctx.setLineDash([4, 8]); ctx.strokeStyle = isAllied ? 'rgba(56,189,248,0.07)' : 'rgba(251,146,60,0.08)'; ctx.lineWidth = 0.9; ctx.stroke(); }
    ctx.restore();
    if (base.canRefuel) { ctx.save(); ctx.beginPath(); ctx.arc(sp.x, sp.y, 18 * scale, 0, Math.PI * 2); ctx.setLineDash([3, 3]); ctx.strokeStyle = 'rgba(52,211,153,0.5)'; ctx.lineWidth = 1.2; ctx.stroke(); ctx.restore(); }
    if (isAllied && base.strikeTargetId) { const tb = getBaseById(base.strikeTargetId), tc = gameState.contacts[base.strikeTargetId], tTf = getActiveTaskForces().find(t => t.id === base.strikeTargetId), tx = tb ? tb.x : (tc ? (tc.isLive && tTf ? tTf.x : tc.lkpX) : null), ty = tb ? tb.y : (tc ? (tc.isLive && tTf ? tTf.y : tc.lkpY) : null); if (tx !== null && ty !== null) { const tp = worldToScreen(tx, ty); ctx.save(); ctx.setLineDash([6, 3]); ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(sp.x, sp.y); ctx.lineTo(tp.x, tp.y); ctx.stroke(); ctx.restore(); } }
    if (isSel) { ctx.save(); ctx.beginPath(); ctx.arc(sp.x, sp.y, isOutpost ? 10 : 13, 0, Math.PI * 2); ctx.strokeStyle = color; ctx.lineWidth = 1.8; ctx.stroke(); ctx.restore(); }
    ctx.save(); ctx.translate(sp.x, sp.y); ctx.fillStyle = '#071322'; ctx.strokeStyle = color; ctx.lineWidth = isOutpost ? 1.5 : (hi ? 2.0 : 1.6);
    if (base.kind === 'airfield') { ctx.beginPath(); ctx.arc(0, 0, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-4, -2); ctx.lineTo(4, 2); ctx.moveTo(-2, 4); ctx.lineTo(2, -4); ctx.stroke(); }
    else if (base.kind === 'seaplane') { ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(7, 0); ctx.lineTo(0, 7); ctx.lineTo(-7, 0); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    else if (isOutpost) { ctx.beginPath(); ctx.moveTo(0, -5.5); ctx.lineTo(5, 4); ctx.lineTo(-5, 4); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = color; ctx.beginPath(); ctx.arc(0, 1, 1.1, 0, Math.PI * 2); ctx.fill(); }
    else { ctx.fillRect(-5, -5, 10, 10); ctx.strokeRect(-5, -5, 10, 10); }
    ctx.restore();
    const supTag = base.id === 'BASE_HENDERSON' ? (!hIntel.isKnown ? ' [未偵察]' : (hIntel.isStale ? ` [${hIntel.runwayHp}%・要再偵察]` : (suppressed ? ' [制圧]' : ` [${hIntel.runwayHp}%]`))) : (base.id === 'BASE_TULAGI' ? (!tIntel.isKnown ? ' [未偵察]' : (tIntel.isStale ? ` [斜${tIntel.rampHp}%/燃${tIntel.fuelHp}%・要再偵察]` : (suppressed ? ' [制圧]' : ` [斜${tIntel.rampHp}%/燃${tIntel.fuelHp}%]`))) : (isStrikeableEnemyBase(base) ? (suppressed ? ' [制圧]' : (base.hp < 100 ? ` [${base.hp}%]` : '')) : ''));
    const baseLabelTxt = isOutpost ? (isSel ? `▲${base.name} (${base.radiusNm}nm)` : `▲${base.shortName}`) : ((lod.key === 'wide' && !hi) ? `★${base.shortName}${supTag}` : `★${base.name} (${base.radiusNm}nm)${supTag}`);
    labelMgr.submit({ priority: isSel ? 15 : (isOutpost ? 36 : 30), forceShow: isSel || suppressed, anchorX: sp.x, anchorY: sp.y, baseOffsetX: isOutpost ? 8 : 10, baseOffsetY: -2, align: 'left', text: baseLabelTxt, font: isOutpost ? '8.5px sans-serif' : 'bold 9px sans-serif', color, margin: 4, skipOutline: isInteracting });
  }
}
function drawLungaLandingZone(labelMgr) {
  if (!gameState.layers.bases) return;
  const sp = worldToScreen(LUNGA_LANDING_ZONE.x, LUNGA_LANDING_ZONE.y), rPx = Math.max(10, LUNGA_LANDING_ZONE.radiusNm * gameState.camera.scale), succeeded = gameState.landingStatus === 'succeeded', color = succeeded ? '#34d399' : '#a7f3d0';
  ctx.save(); ctx.beginPath(); ctx.arc(sp.x, sp.y, rPx, 0, Math.PI * 2); ctx.fillStyle = succeeded ? 'rgba(52,211,153,0.14)' : 'rgba(52,211,153,0.06)'; ctx.fill(); ctx.setLineDash([4, 3]); ctx.strokeStyle = 'rgba(52,211,153,0.75)'; ctx.lineWidth = 1.3; ctx.stroke(); ctx.setLineDash([]); ctx.strokeStyle = color; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(sp.x - 4, sp.y + 4); ctx.lineTo(sp.x, sp.y - 5); ctx.lineTo(sp.x + 4, sp.y + 4); ctx.closePath(); ctx.stroke(); ctx.restore();
  labelMgr.submit({ priority: 26, anchorX: sp.x, anchorY: sp.y, baseOffsetX: 10, baseOffsetY: 6, align: 'left', text: succeeded ? '⚓ ルンガ揚陸完了' : '⚓ ルンガ揚陸泊地(15nm)', font: 'bold 8.5px sans-serif', color, margin: 4, skipOutline: isInteracting });
}
function drawReconPlanPreview(tf) {
  if (!gameState.layers.tracksRecon) return;
  const wedge = generateWedgeReconRoutes(tf), scale = gameState.camera.scale;
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(56,189,248,0.14)'; ctx.lineWidth = Math.max(4, wedge.visWidth * 2 * scale); for (const ray of wedge.rays) { drawWorldPoly(ctx, ray.points.slice(0, 3), false); ctx.stroke(); } ctx.restore();
  const hatch = createHatchPattern();
  for (const bz of wedge.blindZones) { ctx.save(); drawWorldPoly(ctx, bz.poly, true); ctx.fillStyle = hatch; ctx.fill(); ctx.setLineDash([4, 4]); ctx.strokeStyle = 'rgba(248,113,113,0.75)'; ctx.lineWidth = 1.2; ctx.stroke(); const lp = worldToScreen(bz.labelPos.x, bz.labelPos.y); ctx.fillStyle = '#fca5a5'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('死角', lp.x, lp.y); ctx.restore(); }
  ctx.save(); ctx.setLineDash([5, 4]); ctx.strokeStyle = 'rgba(125,211,252,0.75)'; ctx.lineWidth = 1.2; for (const ray of wedge.rays) { drawWorldPoly(ctx, ray.points, false); ctx.stroke(); } ctx.restore();
}
function drawBaseReconPlanPreview() {
  if (!gameState.layers.tracksRecon) return;
  const rBase = getBaseById(gameState.selectedReconBaseId); if (!rBase?.reconPlan) return;
  const wedge = generateBaseWedgeReconRoutes(rBase), scale = gameState.camera.scale, o = worldToScreen(rBase.x, rBase.y), radPx = wedge.radiusNm * scale;
  ctx.save(); ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.arc(o.x, o.y, radPx, degToRad(wedge.centerBearing - wedge.fan / 2 - 90), degToRad(wedge.centerBearing + wedge.fan / 2 - 90)); ctx.closePath();
  ctx.fillStyle = 'rgba(56,189,248,0.08)'; ctx.fill(); ctx.setLineDash([4, 4]); ctx.strokeStyle = 'rgba(56,189,248,0.45)'; ctx.lineWidth = 1.1; ctx.stroke();
  const cv = bearingToVec(wedge.centerBearing), cEnd = worldToScreen(rBase.x + cv.dx * wedge.radiusNm, rBase.y + cv.dy * wedge.radiusNm);
  ctx.setLineDash([]); ctx.strokeStyle = 'rgba(52,211,153,0.85)'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.lineTo(cEnd.x, cEnd.y); ctx.stroke();
  ctx.fillStyle = '#6ee7b7'; ctx.font = 'bold 9.5px monospace'; ctx.fillText(`🔭${rBase.shortName} ${wedge.centerBearing}°/${wedge.radiusNm}nm`, cEnd.x + 6, cEnd.y + 3);
  if (wedge.rays.length > 0) { ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(56,189,248,0.13)'; ctx.lineWidth = Math.max(4, wedge.visWidth * 2 * scale); for (const ray of wedge.rays) { drawWorldPoly(ctx, ray.points.slice(0, 3), false); ctx.stroke(); } ctx.setLineDash([5, 4]); ctx.strokeStyle = 'rgba(125,211,252,0.85)'; ctx.lineWidth = 1.3; for (const ray of wedge.rays) { drawWorldPoly(ctx, ray.points, false); ctx.stroke(); } }
  ctx.restore();
}
function drawPlaneGlyph(ctx, x, y, headingDeg, color, isPair) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(degToRad(headingDeg)); ctx.fillStyle = color;
  const drawOne = (ox, oy, sc) => { ctx.save(); ctx.translate(ox, oy); ctx.scale(sc, sc); ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(6, 3); ctx.lineTo(1, 2); ctx.lineTo(1, 6); ctx.lineTo(-1, 6); ctx.lineTo(-1, 2); ctx.lineTo(-6, 3); ctx.closePath(); ctx.fill(); ctx.restore(); };
  if (isPair) { drawOne(-3.5, -1, 0.85); drawOne(4.5, 2.5, 0.85); } else drawOne(0, 0, 1.0);
  ctx.restore();
}
function drawActiveStrikeMissions(labelMgr) {
  const showTracks = gameState.layers.tracksRecon;
  for (const sm of gameState.activeStrikeMissions) {
    const isAllied = sm.side === 'allied';
    if (!isAllied && gameState.fogOfWar && !getActiveTaskForces('allied').some(a => calcDist(a.x, a.y, sm.pos.x, sm.pos.y) <= (hasSharedRadar(a) ? 55 : 28))) continue;
    const recDest = sm.mode === 'outbound' ? null : resolveStrikeRecoveryDestination(sm), sp = worldToScreen(sm.pos.x, sm.pos.y), dest = sm.mode === 'outbound' ? { x: sm.aimX, y: sm.aimY } : recDest, dp = worldToScreen(dest.x, dest.y);
    const remNm = Math.round(calcDist(sm.pos.x, sm.pos.y, dest.x, dest.y)), etaH = Math.max(1, Math.ceil(remNm / Math.max(1, sm.cruiseKt || 160))), totPlanes = getStrikeMissionPlaneCount(sm), isAltRtb = recDest && ['divert_cv','ditch_escort','lost'].includes(recDest.kind), col = isAllied ? (sm.mode === 'outbound' || isAltRtb ? '#fbbf24' : '#38bdf8') : '#f87171';
    if (showTracks) { if (sm.trail?.length > 1) { ctx.save(); ctx.strokeStyle = isAllied ? 'rgba(251,191,36,0.65)' : 'rgba(248,113,113,0.65)'; ctx.lineWidth = 1.8; drawWorldPoly(ctx, sm.trail, false); ctx.stroke(); ctx.restore(); } ctx.save(); ctx.setLineDash([5, 4]); ctx.strokeStyle = isAllied ? (isAltRtb ? 'rgba(251,191,36,0.75)' : 'rgba(251,191,36,0.55)') : 'rgba(248,113,113,0.55)'; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.moveTo(sp.x, sp.y); ctx.lineTo(dp.x, dp.y); ctx.stroke(); ctx.restore(); }
    drawPlaneGlyph(ctx, sp.x, sp.y, sm.heading, col, true);
    const labelTxt = isAllied ? (sm.mode === 'outbound' ? `⚔️ 攻撃隊(${totPlanes}機) 残${etaH}h${sm.guidanceMode === 'shadow' ? '[📡誘導]' : ''}` : `↩ 攻撃隊帰投(${totPlanes}機) 残${etaH}h${getStrikeReturnLabel(sm, recDest, true)}`) : `⚠️ 敵大編隊(${totPlanes}機)`;
    labelMgr.submit({ priority: 14, forceShow: true, anchorX: sp.x, anchorY: sp.y, baseOffsetX: 11, baseOffsetY: -6, align: 'left', text: labelTxt, font: 'bold 9.5px sans-serif', color: col, margin: 4, skipOutline: isInteracting });
  }
}
function drawActiveReconMissions(tod) {
  const legLabels = ['進出', '横行', '帰投'], showTracks = gameState.layers.tracksRecon;
  for (const m of gameState.activeReconMissions) {
    const isShadowing = m.mode === 'shadow', isPair = getMissionUnitCount(m) === 2;
    if (showTracks && m.trail.length > 1) { ctx.save(); ctx.strokeStyle = isShadowing ? 'rgba(251,191,36,0.65)' : 'rgba(56,189,248,0.55)'; ctx.lineWidth = 1.5; drawWorldPoly(ctx, m.trail, false); ctx.stroke(); ctx.restore(); }
    const res = resolveMotherFleet(m), dynEnd = res.base ? { x: res.base.x, y: res.base.y } : ((res.tf && res.isAlive) ? { x: res.tf.x, y: res.tf.y } : m.route[3]), sp = worldToScreen(m.pos.x, m.pos.y);
    if (showTracks) { const remPts = isShadowing ? [m.pos, dynEnd] : (m.legIndex === 0 ? [m.pos, m.route[1], m.route[2], dynEnd] : (m.legIndex === 1 ? [m.pos, m.route[2], dynEnd] : [m.pos, dynEnd])); ctx.save(); ctx.setLineDash([3, 3]); ctx.strokeStyle = isShadowing ? 'rgba(251,191,36,0.4)' : 'rgba(148,163,184,0.45)'; ctx.lineWidth = 1; drawWorldPoly(ctx, remPts, false); ctx.stroke(); ctx.restore(); }
    if (isShadowing) { const fuel = evaluateMissionFuelState(m), lowFuel = fuel.marginHours < 1.2, ox = sp.x + 11, oy = sp.y - 11; ctx.save(); ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.arc(sp.x, sp.y, 19, 0, Math.PI * 2); ctx.strokeStyle = lowFuel ? 'rgba(248,113,113,0.92)' : 'rgba(251,191,36,0.9)'; ctx.lineWidth = 1.6; ctx.stroke(); ctx.restore(); drawPlaneGlyph(ctx, ox, oy, m.heading, lowFuel ? '#fca5a5' : '#fbbf24', isPair); ctx.fillStyle = lowFuel ? '#fca5a5' : '#fde68a'; ctx.font = 'bold 9px sans-serif'; ctx.fillText(`触接T${m.shadowTurns || 1}(残${fuel.remHours.toFixed(1)}h)`, ox + 7, oy + 3); }
    else { const isBingoRtb = m.mode === 'rtb' && m.bingoRtb, visPx = getMissionSegmentVisWidth(m, tod) * gameState.camera.scale; ctx.beginPath(); ctx.arc(sp.x, sp.y, visPx, 0, Math.PI * 2); ctx.fillStyle = isDawnSearchActive(m, gameState.hour) ? 'rgba(167,139,250,0.12)' : 'rgba(56,189,248,0.08)'; ctx.fill(); ctx.strokeStyle = isDawnSearchActive(m, gameState.hour) ? 'rgba(167,139,250,0.45)' : 'rgba(56,189,248,0.35)'; ctx.lineWidth = 1; ctx.stroke(); drawPlaneGlyph(ctx, sp.x, sp.y, m.heading, isBingoRtb ? '#fca5a5' : (isDawnSearchActive(m, gameState.hour) ? '#ddd6fe' : '#7dd3fc'), isPair); ctx.fillStyle = isBingoRtb ? '#fca5a5' : '#bae6fd'; ctx.font = isBingoRtb ? 'bold 9px sans-serif' : '9px sans-serif'; ctx.fillText(isBingoRtb ? `${m.lineNo ? `#${m.lineNo}` : ''}帰投[燃料限界]` : `${m.lineNo ? `#${m.lineNo}` : ''}${legLabels[m.legIndex]}${isPair ? '(2機)' : ''}`, sp.x + 9, sp.y + 3); }
  }
}
function drawEnemyReconMissions() {
  for (const em of gameState.enemyReconMissions) {
    if (gameState.fogOfWar && !em.spottedByAllied) continue;
    const sp = worldToScreen(em.pos.x, em.pos.y), isPair = getMissionUnitCount(em) === 2;
    drawPlaneGlyph(ctx, sp.x, sp.y, em.heading, em.isNightTulagiPby ? '#f87171' : '#fb923c', isPair);
    ctx.fillStyle = em.isNightTulagiPby ? '#fca5a5' : '#fdba74'; ctx.font = 'bold 9px sans-serif';
    ctx.fillText(em.isNightTulagiPby ? `敵夜間哨戒(PBY${isPair ? '×2' : ''})` : `敵偵察(${em.planeType}${isPair ? '×2' : ''})`, sp.x + 9, sp.y + 3);
  }
}
function drawMiaMarkers(labelMgr) {
  if (!gameState.layers.tracksRecon) return;
  for (const m of (gameState.miaMarkers || [])) {
    const sp = worldToScreen(m.x, m.y);
    ctx.save(); ctx.setLineDash([3, 3]); ctx.strokeStyle = 'rgba(248,113,113,0.55)'; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.arc(sp.x, sp.y, 12, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]); ctx.strokeStyle = '#f87171'; ctx.lineWidth = 2.0; ctx.beginPath(); ctx.moveTo(sp.x - 5, sp.y - 5); ctx.lineTo(sp.x + 5, sp.y + 5); ctx.moveTo(sp.x + 5, sp.y - 5); ctx.lineTo(sp.x - 5, sp.y + 5); ctx.stroke(); ctx.restore();
    labelMgr.submit({ priority: 18, anchorX: sp.x, anchorY: sp.y, baseOffsetX: 9, baseOffsetY: 3, align: 'left', text: `✖ 未帰還 ${m.lineTag}(${m.clock})`, font: 'bold 9px sans-serif', color: '#fca5a5', margin: 4, skipOutline: isInteracting });
  }
}
function drawLkpAndAou(labelMgr) {
  for (const c of Object.values(gameState.contacts)) {
    if (c.isLive) continue;
    const sp = worldToScreen(c.lkpX, c.lkpY), aouPx = Math.max(12, c.aouRadiusNm * gameState.camera.scale), v = bearingToVec(c.estHeading);
    ctx.save(); ctx.setLineDash([5, 5]); ctx.beginPath(); ctx.arc(sp.x, sp.y, aouPx, 0, Math.PI * 2); ctx.fillStyle = 'rgba(251,191,36,0.08)'; ctx.fill(); ctx.strokeStyle = 'rgba(251,191,36,0.75)'; ctx.lineWidth = 1.4; ctx.stroke(); ctx.restore();
    ctx.strokeStyle = 'rgba(251,191,36,0.7)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(sp.x, sp.y); ctx.lineTo(sp.x + v.dx * 22, sp.y + v.dy * 22); ctx.stroke();
    ctx.save(); ctx.globalAlpha = 0.72; ctx.fillStyle = '#fbbf24'; ctx.beginPath(); ctx.arc(sp.x, sp.y, 7, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    labelMgr.submit({ priority: 12, forceShow: true, anchorX: sp.x, anchorY: sp.y, baseOffsetX: 11, baseOffsetY: -4, align: 'left', text: `最終視認(${c.lastSeenClock}) 推定圏:${c.aouRadiusNm}nm`, font: 'bold 10px sans-serif', color: '#fde68a', margin: 4, skipOutline: isInteracting });
  }
}
function drawTaskForces(labelMgr) {
  for (const tf of getActiveTaskForces()) {
    const isAllied = tf.side === 'allied', contact = !isAllied ? gameState.contacts[tf.id] : null;
    if (!isAllied && gameState.fogOfWar && (!contact || !contact.isLive)) continue;
    const sp = worldToScreen(tf.x, tf.y), isSel = tf.id === gameState.selectedTfId, isSpotted = isAllied && (gameState.alliedSpottedTimers[tf.id] || 0) > 0;
    if (isAllied && tf.waypoint && gameState.layers.tracksRecon) {
      const wp = worldToScreen(tf.waypoint.x, tf.waypoint.y); ctx.save(); ctx.setLineDash([4, 4]); ctx.strokeStyle = '#34d399'; ctx.lineWidth = 1.5; drawWorldPoly(ctx, tf.detourWaypoint ? [tf, tf.detourWaypoint, tf.waypoint] : [tf, tf.waypoint], false); ctx.stroke(); ctx.restore();
      if (tf.detourWaypoint) { const dp = worldToScreen(tf.detourWaypoint.x, tf.detourWaypoint.y); ctx.fillStyle = '#fbbf24'; ctx.beginPath(); ctx.arc(dp.x, dp.y, 3, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillStyle = '#34d399'; ctx.beginPath(); ctx.arc(wp.x, wp.y, 4, 0, Math.PI * 2); ctx.fill();
    }
    if (isAllied && tf.strikeTargetId) { const tb = getBaseById(tf.strikeTargetId), tc = gameState.contacts[tf.strikeTargetId], tTf = getActiveTaskForces().find(t => t.id === tf.strikeTargetId); if (tb || tc || tTf) { const tp = tb ? worldToScreen(tb.x, tb.y) : worldToScreen(tc ? (tc.isLive && tTf ? tTf.x : tc.lkpX) : tTf.x, tc ? (tc.isLive && tTf ? tTf.y : tc.lkpY) : tTf.y); ctx.save(); ctx.setLineDash([6, 3]); ctx.strokeStyle = '#f87171'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(sp.x, sp.y); ctx.lineTo(tp.x, tp.y); ctx.stroke(); ctx.restore(); } }
    if (isSpotted) { ctx.save(); ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.arc(sp.x, sp.y, 21, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(248,113,113,0.9)'; ctx.lineWidth = 1.6; ctx.stroke(); ctx.restore(); }
    if (isSel) { ctx.beginPath(); ctx.arc(sp.x, sp.y, 16, 0, Math.PI * 2); ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 2; ctx.stroke(); }
    const hv = bearingToVec(tf.heading); ctx.strokeStyle = isAllied ? '#38bdf8' : '#f87171'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(sp.x, sp.y); ctx.lineTo(sp.x + hv.dx * 22, sp.y + hv.dy * 22); ctx.stroke();
    ctx.fillStyle = isAllied ? '#0ea5e9' : '#ef4444'; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.4; ctx.beginPath();
    if (isAllied) { ctx.moveTo(sp.x, sp.y - 9); ctx.lineTo(sp.x + 9, sp.y); ctx.lineTo(sp.x, sp.y + 9); ctx.lineTo(sp.x - 9, sp.y); } else { ctx.moveTo(sp.x - 9, sp.y - 7); ctx.lineTo(sp.x + 9, sp.y - 7); ctx.lineTo(sp.x, sp.y + 9); }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    if (!isAllied && contact && contact.isLive && contact.level === 1 && gameState.fogOfWar) { ctx.save(); ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.arc(sp.x, sp.y, 18 * gameState.camera.scale, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(248,113,113,0.75)'; ctx.lineWidth = 1.2; ctx.stroke(); ctx.restore(); }
    const fuelSum = isAllied ? getTaskForceFuelSummary(tf) : null, fatSum = isAllied ? getTaskForceFatigueSummary(tf) : null, retZ = isAllied ? getTaskForceRetreatZone(tf) : null, sqZ = getSquallAt(tf.x, tf.y), cvS = isAllied ? getTaskForceCarrierSummary(tf) : null;
    const fuelTag = isAllied && fuelSum.minFuel <= 25 ? ` [⛽${fuelSum.minFuel}%]` : '', ammoTag = isAllied && fuelSum.lowAmmoCount > 0 ? ` [📦残弾少]` : '', fatTag = isAllied && fatSum.highCount > 0 ? ` [😓疲労${fatSum.maxFatigue}%]` : '';
    const retTag = retZ ? (fuelSum && fuelSum.canResupplyNow ? ' [⛽📦補給中/離脱可]' : ' [🏳️離脱可]') : '', sqTag = sqZ ? ' [⛈️雲中]' : '', recTag = isAllied && cvS && cvS.recoveringCvCount > 0 ? ' [🛬収容中]' : '';
    const label = isAllied ? `${tf.name} (${getTaskForceSpeed(tf)}kt)${isSpotted ? ' [露見]' : ''}${recTag}${sqTag}${fuelTag}${ammoTag}${fatTag}${retTag}` : (gameState.fogOfWar && contact ? `敵接触 Lv.${contact.level}${contact.isShadowed ? ' [触接]' : ''}${sqTag}` : `${tf.name}${sqTag}`);
    labelMgr.submit({ priority: !isAllied ? 10 : (isSel ? 11 : 20), forceShow: true, anchorX: sp.x, anchorY: sp.y, baseOffsetX: 13, baseOffsetY: 4, align: 'left', text: label, font: 'bold 11px sans-serif', color: isAllied ? (retZ ? (fuelSum && fuelSum.canResupplyNow ? '#fde68a' : '#6ee7b7') : (isSpotted || (fuelSum && fuelSum.emptyCount > 0) || (fatSum && fatSum.critCount > 0) ? '#fca5a5' : (recTag ? '#fdba74' : '#e0f2fe'))) : '#fecaca', margin: 5, skipOutline: isInteracting });
  }
}
function drawRuler() {
  if (!gameState.rulerStart || !gameState.rulerEnd) return;
  const s1 = worldToScreen(gameState.rulerStart.x, gameState.rulerStart.y), s2 = worldToScreen(gameState.rulerEnd.x, gameState.rulerEnd.y), dist = Math.round(calcDist(gameState.rulerStart.x, gameState.rulerStart.y, gameState.rulerEnd.x, gameState.rulerEnd.y)), brg = Math.round(calcBearing(gameState.rulerStart.x, gameState.rulerStart.y, gameState.rulerEnd.x, gameState.rulerEnd.y));
  ctx.save(); ctx.strokeStyle = '#c084fc'; ctx.lineWidth = 2; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(s1.x, s1.y); ctx.lineTo(s2.x, s2.y); ctx.stroke(); ctx.restore();
  ctx.fillStyle = '#e9d5ff'; ctx.font = 'bold 11px monospace'; ctx.fillText(`${dist} nm / ${brg}°`, (s1.x + s2.x) / 2 + 6, (s1.y + s2.y) / 2 - 6);
}
function drawMapScaleAndCompass(w, h) {
  if (gameState.layers.grid) { const barPx = 50 * gameState.camera.scale, x0 = 12, y0 = h - 22; ctx.strokeStyle = 'rgba(148,163,184,0.7)'; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(x0, y0 - 4); ctx.lineTo(x0, y0); ctx.lineTo(x0 + barPx, y0); ctx.lineTo(x0 + barPx, y0 - 4); ctx.stroke(); ctx.fillStyle = 'rgba(203,213,225,0.8)'; ctx.font = '10px monospace'; ctx.fillText('50 nm', x0 + 4, y0 - 6); }
  const cx = w - 26, cy = 54; ctx.save(); ctx.strokeStyle = 'rgba(148,163,184,0.5)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(cx, cy, 13, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#f87171'; ctx.beginPath(); ctx.moveTo(cx, cy - 11); ctx.lineTo(cx + 3, cy); ctx.lineTo(cx - 3, cy); ctx.closePath(); ctx.fill(); ctx.fillStyle = '#e2e8f0'; ctx.font = 'bold 8px monospace'; ctx.textAlign = 'center'; ctx.fillText('N', cx, cy - 14); ctx.restore();
}
let pointerCache = [], isDraggingMap = false, wasMultiTouch = false, dragStartScreen = null, dragStartCam = null, pinchStartDist = 0, pinchStartScale = 1, movedDistance = 0, wheelInteractTimer = null;
function setInteractionState(active) { const prev = isInteracting; isInteracting = active; if (prev && !active) scheduleDrawMap(); }
canvas.addEventListener('pointerdown', e => {
  try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
  pointerCache.push(e); movedDistance = 0;
  if (pointerCache.length === 1) { wasMultiTouch = false; isDraggingMap = true; dragStartScreen = { x: e.clientX, y: e.clientY }; dragStartCam = { x: gameState.camera.x, y: gameState.camera.y }; if (gameState.mapMode === 'ruler') { const r = canvas.getBoundingClientRect(), w = screenToWorld(e.clientX - r.left, e.clientY - r.top); gameState.rulerStart = w; gameState.rulerEnd = w; } }
  else if (pointerCache.length >= 2) { wasMultiTouch = true; isDraggingMap = false; setInteractionState(true); pinchStartDist = Math.hypot(pointerCache[0].clientX - pointerCache[1].clientX, pointerCache[0].clientY - pointerCache[1].clientY); pinchStartScale = gameState.camera.scale; }
});
canvas.addEventListener('pointermove', e => {
  const idx = pointerCache.findIndex(p => p.pointerId === e.pointerId); if (idx !== -1) pointerCache[idx] = e;
  if (pointerCache.length === 2 && pinchStartDist > 0) { wasMultiTouch = true; setInteractionState(true); const cur = Math.hypot(pointerCache[0].clientX - pointerCache[1].clientX, pointerCache[0].clientY - pointerCache[1].clientY); gameState.camera.scale = Math.max(0.45, Math.min(5.0, pinchStartScale * (cur / pinchStartDist))); updateZoomHud(); scheduleDrawMap(); return; }
  if (!wasMultiTouch && pointerCache.length === 1 && isDraggingMap && dragStartScreen) {
    const dx = e.clientX - dragStartScreen.x, dy = e.clientY - dragStartScreen.y; movedDistance = Math.hypot(dx, dy);
    if (gameState.mapMode === 'ruler') { const r = canvas.getBoundingClientRect(); gameState.rulerEnd = screenToWorld(e.clientX - r.left, e.clientY - r.top); scheduleDrawMap(); }
    else if (movedDistance > 5) { setInteractionState(true); gameState.camera.x = dragStartCam.x - dx / gameState.camera.scale; gameState.camera.y = dragStartCam.y - dy / gameState.camera.scale; scheduleDrawMap(); }
  }
});
canvas.addEventListener('pointerup', e => { const tap = !wasMultiTouch && pointerCache.length === 1 && movedDistance <= 6; pointerCache = pointerCache.filter(p => p.pointerId !== e.pointerId); if (!pointerCache.length) { isDraggingMap = false; wasMultiTouch = false; setInteractionState(false); } if (tap) { const r = canvas.getBoundingClientRect(); handleMapTap(e.clientX - r.left, e.clientY - r.top); } });
canvas.addEventListener('pointercancel', e => { pointerCache = pointerCache.filter(p => p.pointerId !== e.pointerId); if (!pointerCache.length) { isDraggingMap = false; wasMultiTouch = false; setInteractionState(false); } });
canvas.addEventListener('wheel', e => { e.preventDefault(); setInteractionState(true); zoomMap(e.deltaY < 0 ? 1.15 : 0.87); clearTimeout(wheelInteractTimer); wheelInteractTimer = setTimeout(() => setInteractionState(false), 120); }, { passive: false });
function handleMapTap(sx, sy) {
  const wPt = screenToWorld(sx, sy), selectedTf = getActiveTaskForces('allied').find(t => t.id === gameState.selectedTfId);
  if (gameState.mapMode === 'select') {
    let nearestTf = null, minD = 26; for (const tf of getActiveTaskForces('allied')) { const sp = worldToScreen(tf.x, tf.y), d = Math.hypot(sp.x - sx, sp.y - sy); if (d < minD) { minD = d; nearestTf = tf; } }
    if (nearestTf) { selectTaskForce(nearestTf.id); showToast(`${nearestTf.name} を選択`); return; }
    if (gameState.layers.bases) { let nearestBase = null, minB = 24; for (const b of getAllBases()) { const sp = worldToScreen(b.x, b.y), d = Math.hypot(sp.x - sx, sp.y - sy); if (d < minB) { minB = d; nearestBase = b; } } if (nearestBase) { gameState.selectedBaseId === nearestBase.id ? hideBaseInfoChip() : showBaseInfoChip(nearestBase.id); return; } }
    if (gameState.selectedBaseId) hideBaseInfoChip();
  } else if (gameState.mapMode === 'waypoint') { if (selectedTf) { setTaskForceWaypoint(selectedTf, wPt.x, wPt.y); renderLeftPanel(); scheduleDrawMap(); } }
  else if (gameState.mapMode === 'airstrike') {
    let hitId = null, minD = 32; for (const c of Object.values(gameState.contacts)) { const tTf = getActiveTaskForces('enemy').find(t => t.id === c.enemyId), sp = worldToScreen(c.isLive && tTf ? tTf.x : c.lkpX, c.isLive && tTf ? tTf.y : c.lkpY), d = Math.hypot(sp.x - sx, sp.y - sy); if (d < minD) { minD = d; hitId = c.enemyId; } }
    if (hitId) { assignAirStrikeTarget(hitId); return; }
    if (gameState.layers.bases) {
      let nearestBase = null, minB = 24; for (const b of getAllBases()) { const sp = worldToScreen(b.x, b.y), d = Math.hypot(sp.x - sx, sp.y - sy); if (d < minB) { minB = d; nearestBase = b; } }
      if (nearestBase) { if (isStrikeableEnemyBase(nearestBase) && selectedTf) { if (getAliveShips(selectedTf).some(s => isCarrierShip(s))) { assignAirStrikeTarget(nearestBase.id); return; } showToast(`⚓ ${selectedTf.name}は空母未搭載です（艦砲射撃は「航路移動」で基地16nm以内へ接近）`); showBaseInfoChip(nearestBase.id); return; } showBaseInfoChip(nearestBase.id); return; }
    }
    showToast('攻撃目標となる敵接触（最終視認地点）または敵基地（ヘンダーソン／ツラギ）をタップしてください');
  }
}
function initGame() {
  initLayerMenuDom(); gameState.turn = SOLOMON_SCENARIO_PAYLOAD.turn; gameState.hour = SOLOMON_SCENARIO_PAYLOAD.hour; gameState.fogOfWar = SOLOMON_SCENARIO_PAYLOAD.fogOfWar;
  gameState.layers = { chartTerrain: true, bases: true, tracksRecon: true, grid: true }; gameState.layerMenuOpen = false; closeLayerMenu();
  gameState.bases = createInitialBases(); gameState.squalls = createInitialSqualls(); gameState.taskForces = SOLOMON_SCENARIO_PAYLOAD.taskForces.map(mkTaskForce);
  for (const tf of gameState.taskForces) if (tf.waypoint) { const blocked = getNavBlockedIsland(tf.x, tf.y, tf.waypoint.x, tf.waypoint.y); if (blocked) { tf.detourWaypoint = findIslandDetourPoint(tf.x, tf.y, tf.waypoint.x, tf.waypoint.y, blocked); if (tf.detourWaypoint) tf.heading = Math.round(calcBearing(tf.x, tf.y, tf.detourWaypoint.x, tf.detourWaypoint.y)); } }
  Object.assign(gameState, { selectedTfId: 'TF_IJN_1', selectedBaseId: null, selectedReconBaseId: 'BASE_REKATA', baseReconOpen: false, shipDetailTarget: null, shipDetailTab: 'compartments', activeReconMissions: [], activeStrikeMissions: [], delayedReconQueue: [], miaMarkers: [], enemyReconMissions: [], alliedSpottedTimers: {}, waspSpawned: false, landingStatus: 'in_progress', landingTurn: null, operationEnded: false, contacts: {}, logs: [] });
  closeShipDetailModal(); hideBaseInfoChip();
  addLog('司令', '🌅 T1 8/24 05:00 第二次ソロモン海戦・薄明開始！レカタ湾・ショートランドの十一航戦水偵や艦載索敵機でヘンダーソン飛行場・ツラギ水上機基地を偵察・制圧し、8/25 23:00までに輸送船団をルンガ沖へ揚陸成功させよ！');
  renderAll();
}
if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => resizeCanvas()).observe(document.getElementById('map-container'));
window.addEventListener('resize', resizeCanvas); window.addEventListener('orientationchange', () => setTimeout(resizeCanvas, 150));
function bootCicApp() { initGame(); updateModeHintBanner(); resizeCanvas(); requestAnimationFrame(resizeCanvas); }
if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', bootCicApp); else bootCicApp();
