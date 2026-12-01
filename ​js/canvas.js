/* ============================================================================
   SOLOMON CIC — 第二次ソロモン海戦 戦術シミュレーション v3.7.0
   戦術海図Canvas描画・タッチ/マウス入力・起動処理（js/canvas.js）
   ============================================================================ */

let canvasEl = null;
let canvasCtx = null;
let isDraggingMap = false;
let dragMoved = false;
let lastPointerPx = { x: 0, y: 0 };

function getCanvasScale() {
  if (!canvasEl) return 1;
  const minDim = Math.min(canvasEl.clientWidth || 600, canvasEl.clientHeight || 500);
  // 基準：約 420 NM 範囲がビューポートに収まるスケール
  return (minDim / 420) * (gameState.camera.zoom || 1);
}

function worldToScreen(wx, wy) {
  const cx = (canvasEl?.clientWidth || 600) / 2;
  const cy = (canvasEl?.clientHeight || 500) / 2;
  const scale = getCanvasScale();
  return {
    x: cx + (wx - gameState.camera.x) * scale,
    y: cy + (wy - gameState.camera.y) * scale
  };
}

function screenToWorld(sx, sy) {
  const cx = (canvasEl?.clientWidth || 600) / 2;
  const cy = (canvasEl?.clientHeight || 500) / 2;
  const scale = getCanvasScale();
  return {
    x: gameState.camera.x + (sx - cx) / scale,
    y: gameState.camera.y + (sy - cy) / scale
  };
}

function resizeCanvasToStage() {
  const stage = document.getElementById("center-stage");
  if (!canvasEl || !stage) return;
  const rect = stage.getBoundingClientRect();
  const w = Math.max(200, Math.floor(rect.width));
  const h = Math.max(200, Math.floor(rect.height));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  canvasEl.width = Math.floor(w * dpr);
  canvasEl.height = Math.floor(h * dpr);
  canvasEl.style.width = `${w}px`;
  canvasEl.style.height = `${h}px`;

  if (canvasCtx) {
    canvasCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
}

function focusEnemyOnMap(enemyId) {
  const etf = findIjnTf(enemyId);
  if (!etf) return;
  if (etf.detectionLevel === 0) {
    showToast(`${etf.code} はまだ未探知です`);
    return;
  }
  gameState.camera.x = etf.x;
  gameState.camera.y = etf.y;
  closeMobileDrawers();
  showToast(`${etf.code} 付近へ海図を移動しました`);
  renderAll();
}

function drawGrid(ctx, w, h) {
  if (!gameState.camera.showGrid) return;
  const step = MAP_BOUNDS.gridStepNM;
  ctx.save();
  ctx.strokeStyle = "rgba(56, 189, 248, 0.11)";
  ctx.lineWidth = 1;
  ctx.font = "10px monospace";
  ctx.fillStyle = "rgba(121, 150, 181, 0.65)";

  const topLeft = screenToWorld(0, 0);
  const botRight = screenToWorld(w, h);

  const startX = Math.floor(topLeft.x / step) * step;
  const endX = Math.ceil(botRight.x / step) * step;
  for (let gx = startX; gx <= endX; gx += step) {
    const p = worldToScreen(gx, 0);
    ctx.beginPath();
    ctx.moveTo(p.x, 0);
    ctx.lineTo(p.x, h);
    ctx.stroke();
    ctx.fillText(gx >= 0 ? `${gx}E` : `${Math.abs(gx)}W`, p.x + 3, 14);
  }

  const startY = Math.floor(topLeft.y / step) * step;
  const endY = Math.ceil(botRight.y / step) * step;
  for (let gy = startY; gy <= endY; gy += step) {
    const p = worldToScreen(0, gy);
    ctx.beginPath();
    ctx.moveTo(0, p.y);
    ctx.lineTo(w, p.y);
    ctx.stroke();
    ctx.fillText(gy >= 0 ? `${gy}S` : `${Math.abs(gy)}N`, 6, p.y - 3);
  }
  ctx.restore();
}

function drawLandmasses(ctx) {
  for (const land of LANDMASSES) {
    if (!Array.isArray(land.polygon) || land.polygon.length < 3) continue;
    ctx.save();
    ctx.beginPath();
    land.polygon.forEach((pt, idx) => {
      const sp = worldToScreen(pt.x, pt.y);
      if (idx === 0) ctx.moveTo(sp.x, sp.y);
      else ctx.lineTo(sp.x, sp.y);
    });
    ctx.closePath();

    ctx.fillStyle = land.side === "USN" ? "rgba(16, 185, 129, 0.22)" : "rgba(100, 116, 139, 0.28)";
    ctx.strokeStyle = land.side === "USN" ? "rgba(16, 185, 129, 0.72)" : "rgba(148, 163, 184, 0.55)";
    ctx.lineWidth = 1.5;
    ctx.fill();
    ctx.stroke();

    // 中心ラベル
    const avgX = land.polygon.reduce((s, p) => s + p.x, 0) / land.polygon.length;
    const avgY = land.polygon.reduce((s, p) => s + p.y, 0) / land.polygon.length;
    const lp = worldToScreen(avgX, avgY);
    ctx.font = "bold 11px sans-serif";
    ctx.fillStyle = "#d1fae5";
    ctx.textAlign = "center";
    ctx.fillText(land.name, lp.x, lp.y - 4);

    if (land.airfield) {
      const ap = worldToScreen(land.airfield.x, land.airfield.y);
      ctx.beginPath();
      ctx.arc(ap.x, ap.y, 4, 0, Math.PI * 2);
      ctx.fillStyle = "#34d399";
      ctx.fill();
      ctx.font = "9px monospace";
      ctx.fillText("AF", ap.x, ap.y + 12);
    }
    ctx.restore();
  }
}

function drawScoutAndCombatTraces(ctx) {
  const scale = getCanvasScale();

  // 索敵線
  for (const sv of gameState.scoutVectors || []) {
    const a = worldToScreen(sv.fromX, sv.fromY);
    const b = worldToScreen(sv.toX, sv.toY);
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = "rgba(56, 189, 248, 0.45)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.restore();
  }

  // 交戦・空爆トレース
  for (const tr of gameState.combatTraces || []) {
    const a = worldToScreen(tr.fromX, tr.fromY);
    const b = worldToScreen(tr.toX, tr.toY);
    ctx.save();
    ctx.strokeStyle = tr.type === "AIR_IJN" ? "rgba(251, 113, 133, 0.85)" : "rgba(245, 158, 11, 0.88)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    // 着弾マーカー
    ctx.beginPath();
    ctx.arc(b.x, b.y, Math.max(5, 3.5 * Math.sqrt(scale)), 0, Math.PI * 2);
    ctx.strokeStyle = "#fca5a5";
    ctx.stroke();
    ctx.restore();
  }
}

function drawUsnTaskForces(ctx) {
  const activeTf = getActiveUsnTf();
  const scale = getCanvasScale();

  for (const tf of gameState.usnTaskForces) {
    const alive = tf.ships.filter((s) => s.hp > 0);
    if (alive.length === 0) continue;

    const pos = worldToScreen(tf.x, tf.y);
    const isActive = activeTf && activeTf.id === tf.id;

    // 行動圏・航空半径
    if (gameState.camera.showRanges && isActive) {
      const hasCv = alive.some((s) => s.cls === "CV" || s.cls === "CVL");
      const radiusNM = hasCv ? 185 : 35;
      ctx.save();
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, radiusNM * scale, 0, Math.PI * 2);
      ctx.strokeStyle = hasCv ? "rgba(56, 189, 248, 0.28)" : "rgba(16, 185, 129, 0.35)";
      ctx.lineWidth = 1.2;
      ctx.setLineDash([6, 4]);
      ctx.stroke();
      ctx.restore();
    }

    // ウェイポイント線
    if (tf.waypoint) {
      const wp = worldToScreen(tf.waypoint.x, tf.waypoint.y);
      ctx.save();
      ctx.strokeStyle = "#f59e0b";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 3]);
      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y);
      ctx.lineTo(wp.x, wp.y);
      ctx.stroke();
      ctx.setLineDash([]);

      // WP ダイヤ
      ctx.beginPath();
      ctx.moveTo(wp.x, wp.y - 6);
      ctx.lineTo(wp.x + 6, wp.y);
      ctx.lineTo(wp.x, wp.y + 6);
      ctx.lineTo(wp.x - 6, wp.y);
      ctx.closePath();
      ctx.fillStyle = "#f59e0b";
      ctx.fill();
      ctx.restore();
    }

    // 艦隊マーカー（青系）
    ctx.save();
    if (isActive) {
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 15, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(56, 189, 248, 0.75)";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(pos.x, pos.y, 8, 0, Math.PI * 2);
    ctx.fillStyle = "#0284c7";
    ctx.strokeStyle = "#7dd3fc";
    ctx.lineWidth = 2;
    ctx.fill();
    ctx.stroke();

    ctx.font = "bold 11px monospace";
    ctx.fillStyle = "#e0f2fe";
    ctx.textAlign = "center";
    ctx.fillText(tf.code, pos.x, pos.y - 13);
    ctx.restore();
  }
}

function drawIjnTaskForces(ctx) {
  for (const etf of gameState.ijnTaskForces) {
    const alive = etf.ships.filter((s) => s.hp > 0);
    if (alive.length === 0) continue;
    if (etf.detectionLevel === 0) continue; // 未探知は非表示

    const pos = worldToScreen(etf.x, etf.y);
    const isConf = etf.detectionLevel === 2;

    ctx.save();
    if (!isConf) {
      // 推定位置：破線サークル
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 14, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(251, 113, 133, 0.75)";
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 敵菱形マーカー
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y - 8);
    ctx.lineTo(pos.x + 8, pos.y);
    ctx.lineTo(pos.x, pos.y + 8);
    ctx.lineTo(pos.x - 8, pos.y);
    ctx.closePath();
    ctx.fillStyle = isConf ? "#e11d48" : "rgba(225, 29, 72, 0.45)";
    ctx.strokeStyle = "#fda4af";
    ctx.lineWidth = 1.8;
    ctx.fill();
    ctx.stroke();

    ctx.font = "bold 11px monospace";
    ctx.fillStyle = "#fecdd3";
    ctx.textAlign = "center";
    ctx.fillText(`${etf.code}${isConf ? "" : "?"}`, pos.x, pos.y + 20);
    ctx.restore();
  }
}

function renderCanvasOnly() {
  if (!canvasEl || !canvasCtx) return;
  const w = canvasEl.clientWidth || 600;
  const h = canvasEl.clientHeight || 500;

  canvasCtx.clearRect(0, 0, w, h);
  canvasCtx.fillStyle = "#040c18";
  canvasCtx.fillRect(0, 0, w, h);

  drawGrid(canvasCtx, w, h);
  drawLandmasses(canvasCtx);
  drawScoutAndCombatTraces(canvasCtx);
  drawUsnTaskForces(canvasCtx);
  drawIjnTaskForces(canvasCtx);

  canvasEl.classList.toggle("plotting", Boolean(gameState.commandMode.plotMoveTfId));
}

function getPointerLocalPos(evt) {
  const rect = canvasEl.getBoundingClientRect();
  const clientX = evt.touches && evt.touches[0] ? evt.touches[0].clientX : evt.clientX;
  const clientY = evt.touches && evt.touches[0] ? evt.touches[0].clientY : evt.clientY;
  return {
    x: clientX - rect.left,
    y: clientY - rect.top
  };
}

function handleCanvasPointerDown(evt) {
  if (!canvasEl) return;
  const pos = getPointerLocalPos(evt);
  isDraggingMap = true;
  dragMoved = false;
  lastPointerPx = pos;
  canvasEl.classList.add("dragging");
}

function handleCanvasPointerMove(evt) {
  if (!canvasEl) return;
  const pos = getPointerLocalPos(evt);
  if (!isDraggingMap) return;

  const dxPx = pos.x - lastPointerPx.x;
  const dyPx = pos.y - lastPointerPx.y;
  if (Math.hypot(dxPx, dyPx) > 4) {
    dragMoved = true;
  }
  lastPointerPx = pos;

  const scale = getCanvasScale();
  gameState.camera.x = Math.max(MAP_BOUNDS.minX, Math.min(MAP_BOUNDS.maxX, gameState.camera.x - dxPx / scale));
  gameState.camera.y = Math.max(MAP_BOUNDS.minY, Math.min(MAP_BOUNDS.maxY, gameState.camera.y - dyPx / scale));

  updateHudPills();
  renderCanvasOnly();
}

function handleCanvasPointerUp(evt) {
  if (!canvasEl) return;
  const wasDrag = dragMoved;
  isDraggingMap = false;
  dragMoved = false;
  canvasEl.classList.remove("dragging");

  if (wasDrag) return;

  const rect = canvasEl.getBoundingClientRect();
  const srcEvt = evt.changedTouches && evt.changedTouches[0] ? evt.changedTouches[0] : evt;
  const localX = (srcEvt.clientX || rect.left) - rect.left;
  const localY = (srcEvt.clientY || rect.top) - rect.top;
  const worldPos = screenToWorld(localX, localY);

  // 針路プロット中ならウェイポイント設定
  if (gameState.commandMode.plotMoveTfId) {
    applyWaypointToTf(gameState.commandMode.plotMoveTfId, worldPos);
    return;
  }

  // 最寄りの味方TFを選択
  let bestTf = null;
  let bestDist = 22;
  for (const tf of gameState.usnTaskForces) {
    const sp = worldToScreen(tf.x, tf.y);
    const d = Math.hypot(sp.x - localX, sp.y - localY);
    if (d < bestDist) {
      bestDist = d;
      bestTf = tf;
    }
  }
  if (bestTf) {
    setActiveUsnTf(bestTf.id);
    showToast(`${bestTf.code} を選択しました`);
  }
}

function initCanvasAndEvents() {
  canvasEl = document.getElementById("tactical-canvas");
  if (!canvasEl) return;
  canvasCtx = canvasEl.getContext("2d");

  resizeCanvasToStage();

  canvasEl.addEventListener("pointerdown", handleCanvasPointerDown);
  window.addEventListener("pointermove", handleCanvasPointerMove);
  window.addEventListener("pointerup", handleCanvasPointerUp);

  canvasEl.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      gameState.camera.zoom = Math.max(0.55, Math.min(2.6, +(gameState.camera.zoom * factor).toFixed(2)));
      updateHudPills();
      renderCanvasOnly();
    },
    { passive: false }
  );

  window.addEventListener("resize", () => {
    resizeCanvasToStage();
    renderCanvasOnly();
  });
}

/* アプリ起動エントリポイント */
(function bootSolomonCic() {
  function start() {
    buildShellDom();
    initCanvasAndEvents();
    renderAll();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
